/**
 * E2E key-recovery vault wiring (P3, protocol §2.5) — mobile port of desktop
 * `keyVault.ts`. Persists this wallet's symmetric content keys (DM `conv_key`s and
 * channel epoch `channel_key`s) to the node, sealed under a backup key derived from
 * the wallet's signature of `VAULT_SIGN_CLAIM`, so a fresh device / reinstall can
 * restore full message history. The node stores the blob opaquely (it never holds
 * the backup key).
 *
 * Wallet PRIVATE keys are NEVER placed in the vault — only symmetric content keys.
 *
 * Flow (state machine in lib/keyVaultCore.ts `createVaultController`, same rules as
 * web 0.84.0 / desktop 1.84.0):
 *  - **Backup:** whenever a content key is cached, `scheduleBackup` debounces a
 *    publish (one LWW record per wallet) — but only once restore is `done` for this
 *    account, so a publish never overwrites a vault this session hasn't read (or
 *    confirmed verifiably empty: a 404 AND no per-wallet `keyVaultSeen` marker).
 *  - **Restore:** a decrypt-miss triggers a session-once background pull → open →
 *    merge into the in-memory caches.
 *  - **Blocked:** a vault our own key can't open, or a 404 for a vault this device has
 *    seen before, pauses backups until the user presses Retry or confirms "Replace
 *    backup" (Settings → Encryption & Key Backup).
 *
 * Vault v2 (mobile 0.62.0, clients §8.5.1; engine in keyVaultV2Core.ts, the
 * same as web 0.88.0): a random vault root key opened by slots — the wallet's
 * signature (the SAME signature as v1, so no extra prompt) and an optional
 * recovery code. v2 is restored before v1 and published (and read back)
 * before v1; it publishes on its own while v1 is blocked. Its per-wallet
 * markers live in AsyncStorage and are loaded into memory before every v2
 * entry point (the engine reads them synchronously).
 */
import {
  deriveVaultKeksFromSig,
  addressToPubkey,
  sealKeyVault,
  openKeyVault,
  VAULT_SIGN_CLAIM,
  ChannelKeyringError,
  type VaultKeyring,
  type OgmaraClient,
  type KeyVaultResponse,
  type KeyVaultSyncData,
} from '@ogmara/sdk';
import { walletAddress, getSigner, e2eAvailable, getCryptoClient } from './cryptoEnv';
import { captureAccountContext } from './accountContext';
import { scopedGetForStrict, scopedSetFor, getScopeGeneration } from './walletScope';
import {
  BackupKeyCache,
  createVaultController,
  makeEnsureBackupKey,
  stampAccount,
  usable,
  KeyringReadError,
  type AccountStamp,
  type BackupNowResult,
  type BackupPauseReason,
  type PublishOutcome,
  type RestoreNowResult,
  type VaultStatus,
} from './keyVaultCore';
import {
  setKeyringChangeListener,
  setVaultRestoreRequester,
  exportConvKeysForVault,
  importConvKeysFromVault,
} from './dmCrypto';
import {
  prepareChannelKeyExport,
  importChannelKeysFromVault,
  channelKeysHeld,
  previewChannelKeyPrune,
  applyChannelKeyPrune,
} from './channelCrypto';
import type { PruneLevel, PrunePlan } from './channelKeyCore';
import { e2elog } from './e2eDebug';
import { createV2Engine, type V2ActionResult, type V2Status } from './keyVaultV2Core';
import { confirmV2AbsentOnPeers } from './keyVaultV2Peers';
import { nodePqState } from './pqNode';
import { getKnownKleverNetwork } from './klever';
import { loadSeen, storeSeen } from './vaultMarkerStore';
import {
  MARKER_SEEN, MARKER_V2_CODE_INVALID, MARKER_V2_NUDGE, MARKER_V2_RECOVERY, MARKER_V2_SEEN,
} from './vaultMarkers';
import { showAlert } from '../components/AlertHost';
import i18n from '../i18n/init';

export type { BackupNowResult, RestoreNowResult, VaultStatus, PublishOutcome, BackupPauseReason, PruneLevel, PrunePlan };
export type { V2ActionResult, V2Status, AccountStamp };

// Per-wallet backup-key cache: never hands one wallet's key (cached OR still
// being derived) to another wallet's caller; `clear()` invalidates in-flight
// derivations too. See keyVaultCore.ts for the bug this replaces.
const backupKeys = new BackupKeyCache();

/**
 * The backup key FOR `wallet`: derived only while `wallet` is the crypto-env
 * identity and the signer is that wallet's own key (signer.address === wallet),
 * signing with exactly the signer that was checked.
 */
const ensureBackupKey = makeEnsureBackupKey(backupKeys, {
  e2eAvailable,
  walletAddress,
  signer: getSigner,
  // One signature → the v1 backup key (bit-identical to `deriveVaultBackupKey`)
  // AND the v2 SIG-slot KEK.
  derive: async (signer) => {
    const k = deriveVaultKeksFromSig(await signer.signKleverMessage(new TextEncoder().encode(VAULT_SIGN_CLAIM)));
    return { key: k.v1Bk, v2Kek: k.v2SigKek };
  },
  log: e2elog,
});

/**
 * The keyring to seal. The channel part is the SDK keyring's export
 * (sdk-js 0.68.0): it refuses — `ChannelKeyringError` — rather than shrink
 * the backup (`vault_too_large`, `opaque_overflow`) or export for another
 * account (`stale`); those become {@link KeyringReadError}, which the
 * controller surfaces as "backup paused" (never as backed up).
 */
/** Commit handles of prepared (not yet published) exports, by the keyring object handed to the seal. */
const pendingCommits = new WeakMap<VaultKeyring, () => boolean>();

function currentKeyring(): VaultKeyring {
  let prepared: ReturnType<typeof prepareChannelKeyExport>;
  try {
    prepared = prepareChannelKeyExport();
  } catch (e) {
    if (e instanceof ChannelKeyringError) throw new KeyringReadError(e.code);
    throw e;
  }
  const kr: VaultKeyring = { conv: exportConvKeysForVault(), chan: prepared.chan };
  pendingCommits.set(kr, prepared.commit);
  return kr;
}

/** The publish of `kr` succeeded: commit its channel-key export. False when the keyring refused it (stale). */
function commitKeyring(kr: VaultKeyring): boolean {
  const c = pendingCommits.get(kr);
  pendingCommits.delete(kr);
  if (!c) return false;
  const ok = c();
  if (!ok) e2elog('keyvault: export commit refused (account changed)');
  return ok;
}

/** Anything to back up? Cheap: never builds the channel export (it marks keys persisted). */
const hasKeys = (): boolean => channelKeysHeld() || Object.keys(exportConvKeysForVault()).length > 0;

const isEmptyKeyring = (kr: VaultKeyring): boolean =>
  Object.keys(kr.conv).length === 0 && Object.keys(kr.chan).length === 0;

/** `null` on a storage error: the restore stays retryable instead of guessing "empty". */
async function seenMarker(wallet: string): Promise<boolean | null> {
  return loadSeen(MARKER_SEEN, wallet);
}

/** Explicit-address write: lands in `wallet`'s namespace even if a switch follows. */
function markSeen(wallet: string): void {
  void storeSeen(MARKER_SEEN, wallet);
}

const listeners = new Set<() => void>();
function notify(): void {
  for (const l of listeners) {
    try { l(); } catch { /* a bad listener must not break the vault */ }
  }
}

// --- vault v2 markers (per wallet and network, vaultMarkers.ts: sign-out wipes them) ---
//
// MARKER_V2_NUDGE: '' = never migrated, 'pending' = show the recovery-code
// nudge, 'done' = dismissed. MARKER_V2_CODE_INVALID: '1' = our recovery code's
// slot vanished from the v2 header and the user has not dismissed the notice
// yet. Persisted (spec audit W1): the engine clears its own marker when it
// detects this, so a session-only flag was lost on a restart or switch before
// the user opened Settings.

interface V2Markers { seen: boolean; recovery: string | null; nudge: string; codeInvalid: boolean }
/** Loaded per wallet before any v2 entry point; a wallet not loaded reads as "can't tell". */
const v2Markers = new Map<string, V2Markers>();

/** Load `wallet`'s markers once. A storage error leaves them unloaded (seen = can't tell = set). */
async function loadV2Markers(wallet: string | null): Promise<void> {
  if (!wallet || v2Markers.has(wallet)) return;
  // A load finishing after a switch / sign-out must not refill the cleared
  // cache with the old account's markers (audit N1).
  const gen = getScopeGeneration();
  try {
    const seen = await loadSeen(MARKER_V2_SEEN, wallet); // takes over the older rows first
    const net = await getKnownKleverNetwork();
    if (seen === null || !net) return; // can't tell: retried on the next entry point
    const [recovery, nudge, codeInvalid] = await Promise.all([
      scopedGetForStrict(wallet, `${MARKER_V2_RECOVERY}.${net}`),
      scopedGetForStrict(wallet, `${MARKER_V2_NUDGE}.${net}`),
      scopedGetForStrict(wallet, `${MARKER_V2_CODE_INVALID}.${net}`),
    ]);
    if (gen !== getScopeGeneration()) return;
    if (!v2Markers.has(wallet)) {
      v2Markers.set(wallet, { seen, recovery: recovery || null, nudge: nudge ?? '', codeInvalid: codeInvalid === '1' });
    }
  } catch {
    /* stays unloaded: retried on the next entry point */
  }
}

/**
 * Update the loaded copy and persist under `wallet`'s namespace — only while
 * `wallet` is the active account: a late write for a signed-out / removed
 * account would leave `::<addr>` entries behind (spec audit N7).
 */
function setV2Marker(
  wallet: string, field: Exclude<keyof V2Markers, 'seen'>,
  base: typeof MARKER_V2_RECOVERY | typeof MARKER_V2_NUDGE | typeof MARKER_V2_CODE_INVALID, value: string,
): void {
  if (walletAddress() !== wallet) return;
  const m = v2Markers.get(wallet);
  if (m) {
    if (field === 'recovery') m.recovery = value || null;
    else if (field === 'codeInvalid') m.codeInvalid = value === '1';
    else m.nudge = value;
  }
  const gen = getScopeGeneration();
  void getKnownKleverNetwork().then((net) => {
    // Re-checked: the network read may resolve after a sign-out wiped the rows.
    if (net && gen === getScopeGeneration()) return scopedSetFor(wallet, `${base}.${net}`, value);
    return undefined;
  }).catch(() => undefined);
}

const v2Account = { currentWallet: walletAddress, generation: getScopeGeneration };

const v2 = createV2Engine({
  ...v2Account,
  log: e2elog,
  // An unreachable `/health` is "ask again later", never "unsupported".
  supported: async () => {
    const st = await nodePqState();
    if (!st.reachable) throw new Error('node /health unavailable');
    return st.vaultV2;
  },
  ensureKeys: async () => {
    const w = walletAddress();
    if (!w) return null;
    const owned = await ensureBackupKey(w);
    if (!usable(owned, w) || !owned.v2Kek || !owned.v2Kek.some((b) => b !== 0) || walletAddress() !== w) return null;
    return { wallet: w, sigKek: owned.v2Kek, walletPubkey: addressToPubkey(w) };
  },
  fetch: async () => {
    const client = getCryptoClient();
    if (!client) throw new Error('no client');
    const r = await client.getKeyVaultV2();
    return r.status === 'found' ? r : { status: 'not_found' };
  },
  publish: async (data) => {
    const client = getCryptoClient();
    if (!client) throw new Error('no client');
    await client.syncKeyVaultV2(data);
    e2elog('keyvault v2: published', { bytes: data.encrypted_vault.length });
  },
  importKeys: (keyring) => ({
    conv: importConvKeysFromVault(keyring.conv),
    chan: importChannelKeysFromVault(keyring.chan),
  }),
  snapshot: currentKeyring,
  seenMarker: (wallet) => v2Markers.get(wallet)?.seen ?? null,
  markSeen: (wallet) => {
    if (walletAddress() !== wallet) return; // as in setV2Marker (spec audit N7)
    const m = v2Markers.get(wallet);
    if (m?.seen === true) return;
    if (m) m.seen = true;
    void storeSeen(MARKER_V2_SEEN, wallet);
  },
  recoveryMarker: (wallet) => v2Markers.get(wallet)?.recovery ?? null,
  setRecoveryMarker: (wallet, idHex) => setV2Marker(wallet, 'recovery', MARKER_V2_RECOVERY, idHex ?? ''),
  onRecoveryCodeInvalid: (wallet) => {
    if (walletAddress() !== wallet) return;
    const first = v2Markers.get(wallet)?.codeInvalid !== true;
    setV2Marker(wallet, 'codeInvalid', MARKER_V2_CODE_INVALID, '1');
    notify();
    // Never silently (clients §8.5.1): tell the user now, wherever they are;
    // the notice also stays in Settings until dismissed.
    if (first) showAlert(i18n.t('recovery_title'), i18n.t('keyvault_v2_code_invalid_body'));
  },
  confirmAbsent: confirmV2AbsentOnPeers,
  requestPublish: () => controller.scheduleBackup(),
  onMigrated: (wallet) => {
    // Only a wallet whose markers are loaded, so a stored 'done' is never overwritten.
    if (v2Markers.get(wallet)?.nudge === '') setV2Marker(wallet, 'nudge', MARKER_V2_NUDGE, 'pending');
  },
  onStateChange: notify,
  now: Date.now,
});

/** The engine's hooks, with the markers loaded first (the engine reads them synchronously). */
const v2Hooks = {
  ...v2.hooks,
  restore: async () => {
    await loadV2Markers(walletAddress());
    await v2.hooks.restore();
  },
  publish: async () => {
    await loadV2Markers(walletAddress());
    return v2.hooks.publish();
  },
};

const controller = createVaultController<OgmaraClient | null, KeyVaultResponse, KeyVaultSyncData, VaultKeyring>({
  capture: captureAccountContext,
  getKey: ensureBackupKey,
  fetch: async (client) => {
    if (!client) throw new Error('no client');
    return client.getKeyVault(); // null only on a true 404
  },
  open: openKeyVault,
  importKeys: (keyring) => {
    const conv = importConvKeysFromVault(keyring.conv);
    const chan = importChannelKeysFromVault(keyring.chan);
    e2elog('keyvault: restored', { conv, chan });
    return Object.keys(keyring.conv).length + Object.keys(keyring.chan).length;
  },
  seenMarker,
  markSeen,
  readKeyring: currentKeyring,
  isEmpty: isEmptyKeyring,
  hasKeys,
  committed: commitKeyring,
  // Re-open + import the remote vault before EVERY seal (one LWW record per
  // wallet: never overwrite keys another device backed up since our restore).
  refreshBeforeSeal: true,
  seal: sealKeyVault,
  send: async (client, sealed) => {
    if (!client) throw new Error('no client');
    await client.syncKeyVault(sealed);
    e2elog('keyvault: backup published', { bytes: sealed.encrypted_vault.length });
  },
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  onStateChange: notify,
  log: e2elog,
  v2: v2Hooks,
  v2Stamp: () => stampAccount(v2Account),
});

/** Forget the cached backup key + session state (on wallet disconnect/switch).
 *  Cancels any pending/armed backup so it can't fire under a NEW wallet. */
export function clearKeyVaultSession(): void {
  backupKeys.clear();
  controller.clearSession();
  v2.clearSession();
  v2Markers.clear();
  notify();
}

/** Pull + decrypt the vault and merge restored keys into the in-memory caches.
 *  Session-once, coalesced and idempotent; safe to call from a decrypt-miss render
 *  path. A transient failure stays retryable; `blocked` waits for the user. */
export function tryRestoreKeyVault(): void {
  controller.tryRestore();
}

/**
 * Settings → "Back up keys now". Waits for (or runs) this session's restore first
 * and NEVER publishes unless it finished `done`; then waits for any in-flight
 * publish and runs exactly one, reporting the real outcome.
 */
export function backupNow(): Promise<BackupNowResult> {
  return controller.backupNow();
}

/** Settings → "Restore": (re)fetch + merge with an honest result. */
export function restoreKeyVaultNow(): Promise<RestoreNowResult> {
  return controller.restoreNow();
}

/** User Retry while blocked: run restore again. */
export function retryKeyVault(): void {
  controller.retry();
  if (v2.status().kind === 'blocked') v2.retry();
}

/** The account a "Replace backup" confirmation is FOR. Capture it BEFORE the
 *  confirm opens and pass it to {@link replaceKeyVault}; `null` when no account
 *  is fully active (nothing can be confirmed for it). */
export type KeyVaultAccount = ReturnType<typeof captureAccountContext>;
export function keyVaultAccount(): KeyVaultAccount | null {
  const ctx = captureAccountContext();
  return ctx.account ? ctx : null;
}

/** User-confirmed "Replace backup" (behind a confirm): overwrite an unreadable /
 *  missing remote vault with this device's keyring. Only acts while `blocked`,
 *  and only for `forAccount` — the account the user confirmed for: if another
 *  account is active by now (a switch while the confirm was open) it returns
 *  'stale' and publishes nothing. A node switch alone (same account) is fine. */
export function replaceKeyVault(forAccount: KeyVaultAccount | null): Promise<PublishOutcome> {
  if (forAccount === null) return Promise.resolve('stale');
  return controller.replace(forAccount);
}

/**
 * Settings → "Free up backup space" while the backup is paused as
 * `vault_too_large`: the next prune ladder level (from `from` on) whose DRY
 * RUN would remove something, with per-class counts — nothing removed.
 * null = nothing removable at any remaining level.
 */
export function previewKeyPrune(from?: PruneLevel): PrunePlan | null {
  return previewChannelKeyPrune(from);
}

/**
 * After the user CONFIRMED `plan` (captured for `forAccount` before the
 * confirm opened): prune exactly that level / scope, then run one backup
 * (restore gate, pre-seal re-open + import — the SDK remembers pruned keys
 * for the session, so the re-import does not bring them back — honest
 * result). 'stale' when the account changed meanwhile, 'changed' when a
 * fresh dry run would remove MORE than the confirmed plan (nothing removed:
 * re-confirm with the new counts).
 */
export async function pruneKeysAndBackup(
  forAccount: KeyVaultAccount | null, plan: PrunePlan,
): Promise<{ removed: number; backup: BackupNowResult } | 'stale' | 'changed'> {
  if (!forAccount || !forAccount.account || !forAccount.accountStillValid()) return 'stale';
  // B1: never remove more than the user confirmed — a fresh dry run that grew
  // (keys arrived while the dialog was open) returns 'changed', nothing removed.
  const r = applyChannelKeyPrune(plan);
  if (r === 'changed') return 'changed';
  if (!r) return 'stale';
  e2elog('keyvault: user-confirmed prune', { level: plan.level, removed: r.removedCount });
  return { removed: r.removedCount, backup: await controller.backupNow() };
}

/** Current vault status for the active account (Settings E2E section). */
export function getKeyVaultStatus(): VaultStatus {
  return controller.status();
}

/** Subscribe to status changes; returns the unsubscribe function. */
export function subscribeKeyVaultStatus(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// --- Vault v2 (mobile 0.62.0, clients §8.5.1) ---------------------------------------

/** What the v2 vault needs from the user, separate from the v1 status, or null. */
export type KeyVaultV2Issue = 'v2-unreadable' | 'v2-missing' | 'v2-needs-update' | 'v2-code-invalid';

/** The v2 vault state of the active account (subscribe with {@link subscribeKeyVaultStatus}). */
export function keyVaultV2Status(): V2Status {
  return v2.status();
}

/** The v2 issue to show for the active account, or null. */
export function keyVaultV2Issue(): KeyVaultV2Issue | null {
  const s = v2.status();
  if (s.kind === 'blocked') {
    return s.reason === 'unreadable' ? 'v2-unreadable' : s.reason === 'missing' ? 'v2-missing' : 'v2-needs-update';
  }
  const w = walletAddress();
  return w && v2Markers.get(w)?.codeInvalid ? 'v2-code-invalid' : null;
}

/** The account a v2 confirmation is FOR: capture it BEFORE the first confirm opens. */
export function keyVaultV2Account(): AccountStamp | null {
  return stampAccount(v2Account);
}

/**
 * "Create recovery code": add a RECOVERY_CODE slot for `codeBytes` (20 bytes
 * from `generateRecoveryCode`, shown once and retyped by the user).
 * `needs_mint_confirm`: no v2 vault could be confirmed — ask the user to accept
 * the warning, then call again with `confirmUnverifiedMint`. `done` only after
 * the node served the vault back with the slot opening.
 */
export async function createKeyVaultRecoveryCode(codeBytes: Uint8Array, confirmUnverifiedMint: boolean): Promise<V2ActionResult> {
  const w = walletAddress(); // the account this call is for (auditor N-1)
  await loadV2Markers(w);
  const out = await v2.createRecoveryCode(codeBytes, confirmUnverifiedMint);
  if (out === 'done' && w) setV2Marker(w, 'codeInvalid', MARKER_V2_CODE_INVALID, '');
  notify();
  return out;
}

/** "Restore with recovery code" (on `v2-unreadable`). */
export async function restoreKeyVaultWithRecoveryCode(codeBytes: Uint8Array): Promise<V2ActionResult> {
  await loadV2Markers(walletAddress());
  const out = await v2.restoreWithRecoveryCode(codeBytes);
  notify();
  return out;
}

/**
 * v2 Replace, after TWO separate confirmations (the UI shows both): mints a
 * new vault root key; every key only the old v2 backup held and every older
 * recovery code stop working. Only from `v2-unreadable` / `v2-missing`, and
 * only for `forAccount`. `adopted`: another node still had the vault.
 */
export async function replaceKeyVaultV2(forAccount: AccountStamp | null): Promise<V2ActionResult> {
  if (!forAccount) return 'stale';
  await loadV2Markers(forAccount.wallet);
  const out = await v2.replace(forAccount);
  notify();
  return out;
}

/** Whether to show the one-time recovery-code nudge: pending, a v2 vault is held and no code of ours exists. */
export function keyVaultRecoveryNudge(): boolean {
  const w = walletAddress();
  if (!w || v2Markers.get(w)?.nudge !== 'pending') return false;
  const s = v2.status();
  return s.kind === 'held' && !s.hasRecoverySlot;
}

/** Dismiss the nudge for good (also when the user follows it). */
export function dismissKeyVaultRecoveryNudge(): void {
  const w = walletAddress();
  if (w) setV2Marker(w, 'nudge', MARKER_V2_NUDGE, 'done');
  notify();
}

/** Dismiss the "recovery code no longer valid" notice. */
export function dismissKeyVaultCodeNotice(): void {
  const w = walletAddress();
  if (w) setV2Marker(w, 'codeInvalid', MARKER_V2_CODE_INVALID, '');
  notify();
}

/** Run the session restore now (Settings opens it: the v2 state then reflects the node). */
export function ensureKeyVaultRestored(): void {
  controller.tryRestore();
  // v1 may already be `done` while v2 is still idle (its `/health` read failed earlier).
  if (v2.status().kind === 'idle') void v2Hooks.restore();
}

// Register into the crypto caches at module load (imported for side effects).
setKeyringChangeListener(() => controller.scheduleBackup());
setVaultRestoreRequester(tryRestoreKeyVault);
