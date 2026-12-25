/**
 * Device encryption keys (E2E P0, protocol §2.4) — mobile port.
 *
 * Each install holds an X25519 *encryption* keypair. The wallet authorizes the
 * binding (built-in wallet signs with the embedded vault key), and the binding lets
 * other users wrap message keys to this device. There is no separate device *signing*
 * key (the wallet signs directly), so we mint a stable random `device_id` as the
 * device's public identifier.
 *
 * Mobile differences vs desktop:
 *  - The enc private key lives in `expo-secure-store` under the `ogmara.e2e.*`
 *    namespace (kept clear of the wallet vault's `ogmara.vault.*` keys).
 *  - `getSetting`/`setSetting` are async (AsyncStorage), so `getOrCreateDeviceId`
 *    is async here.
 *  - The wallet signer/address/client come from `cryptoEnv`, not `auth`.
 */
import {
  generateDeviceEncKeypair,
  encPublicKeyHex,
  buildDeviceEncBinding,
  buildDeviceEncRevoke,
  verifyEncKeyBinding,
  verifyEncKeyKem,
  kemPublicKeyHex,
  xwingRandomSeed,
  type WalletSignFn,
  type DeviceEncKeyRecord,
} from '@ogmara/sdk';
import * as SecureStore from 'expo-secure-store';
import { getWalletScope, scopedGetFor, scopedSetFor } from './walletScope';
import { isValidAddress, SS, MAX_RETIRED_SLOTS, e2eKeysFor } from './vaultAccounts';
import { nodePqState } from './pqNode';
import { ENC_KEY_REVOCATIONS_FULL, ENC_KEY_REVOKED, nodeErrorCode } from './pqPolicy';
import { otherKnownNodes, peerClient } from './keyVaultV2Peers';
import { getKleverNetwork } from './klever';
import { getSetting, setSetting } from './settings';
import { walletAddress, signClaim, getCryptoClient, e2eAvailable, getSigner } from './cryptoEnv';
import { e2elog, withRetry, isRateLimit } from './e2eDebug';
import { RebindBackoff, nodeReportsBinding, selectStaleOwnRows } from './deviceEncCore';

/**
 * Per-wallet AsyncStorage row (NEW key, `::<wallet>` scoped, wiped on sign-out)
 * holding the own-device re-bind backoff (deviceEncCore `RebindBackoff`).
 * Not vault / SecureStore data.
 */
const REBIND_BACKOFF_BASE = 'ogmara.e2e.rebindBackoff';

/**
 * The device's X25519 private key, PER ACCOUNT.
 *
 * Sharing one keypair across accounts would be protocol-legal but wrong on two
 * counts. It would publish the SAME `enc_pub` for every wallet on this device,
 * proving to the node and to every peer that they are the same person —
 * defeating the point of holding separate accounts. And a shared private key
 * means a ciphertext wrapped to account A is decryptable with the key account
 * B holds, so "one account can never read another's keys" would rest on
 * argument rather than construction.
 *
 * Note `.` as the separator: SecureStore validates keys against
 * `/^[\w.-]+$/` and THROWS on `:`, so the `::` used for AsyncStorage scopes
 * cannot be used here.
 */
const ENC_PRIV_KEY_BASE = 'ogmara.e2e.enc_private_key';

/**
 * Resolve this account's key slot.
 *
 * Falls back to the legacy device-global slot only when no wallet is active —
 * never as a substitute for a missing per-account key, which would hand one
 * account another's identity.
 */
function encPrivKey(): string {
  const addr = getWalletScope();
  // Validate before interpolating: SecureStore rejects anything outside
  // `/^[\w.-]+$/` by THROWING, and the scope ultimately originates from
  // unencrypted AsyncStorage and from the K5 handshake. An unchecked value
  // containing a colon would make every device-enc read and write throw,
  // permanently breaking encryption binding for that account.
  return addr && isValidAddress(addr) ? `${ENC_PRIV_KEY_BASE}.${addr}` : ENC_PRIV_KEY_BASE;
}

const bytesToHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

function hexToBytes(h: string): Uint8Array {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * Stable per-install device identifier (32-byte hex). Public, persisted once.
 *
 * ACCEPTED SPEC DEVIATION (protocol §2.4): §2.4 defines `device_id` as the device's
 * Ed25519 *signing* key. The built-in-wallet model has no separate device signing key
 * (it signs with the wallet key directly), so we mint a random stable per-install
 * `device_id` instead — the node only checks it is 32-byte hex.
 */
export async function getOrCreateDeviceId(): Promise<string> {
  let id = await getSetting('deviceId');
  if (!id) {
    id = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
    await setSetting('deviceId', id);
  }
  return id;
}

type EncKp = { privateKey: Uint8Array; publicKeyHex: string };
/** One enc-key load/creation in flight per slot (no two callers ever mint different keys). */
const encCreating = new Map<string, Promise<EncKp>>();
const SECURE_OPTS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/**
 * Load or create the device X25519 encryption keypair, persisting the secret —
 * single-flight per slot (mobile 0.62.0): a rotation can empty the slot
 * mid-session and many `deviceCtx()` callers (one per decrypt) run at once.
 * Each caller gets its own copy.
 */
export async function getOrCreateEncKeypair(): Promise<EncKp> {
  const slot = encPrivKey();
  const addr = getWalletScope();
  // Never load / mint while a rotation of this account is moving the slots.
  const rot = addr ? rotating.get(addr) : undefined;
  if (rot) await rot.catch(() => undefined);
  let p = encCreating.get(slot);
  if (!p) {
    p = loadOrCreateEncKeypair(slot).finally(() => {
      if (encCreating.get(slot) === p) encCreating.delete(slot);
    });
    encCreating.set(slot, p);
  }
  const kp = await p;
  return { privateKey: kp.privateKey.slice(), publicKeyHex: kp.publicKeyHex };
}

async function loadOrCreateEncKeypair(slot: string): Promise<EncKp> {
  // A read that THROWS aborts: minting over a key we could not read would
  // orphan every wrap to it (same rule as the KEM seed).
  const stored = await SecureStore.getItemAsync(slot);
  if (stored) {
    const privateKey = hexToBytes(stored);
    return { privateKey, publicKeyHex: encPublicKeyHex(privateKey) };
  }
  // Reading the device-global legacy slot is fine — it is the pre-0.47 key and
  // the migration's retained copy. CREATING into it is not: with no account
  // scoped there is no account to own the key, and minting one there would
  // hand a shared identity to whichever account is activated next. Refuse
  // instead; the caller re-runs once an account is active.
  if (slot === ENC_PRIV_KEY_BASE) {
    throw new Error('No account is active — refusing to create a device encryption key');
  }
  // The slot was captured for an account that may no longer be active.
  // Also the active WALLET: account removal tears the session down (wallet
  // null) while the scope still points at the account being wiped, and a
  // mint then would write key material back after `e2eKeysFor` deleted it.
  const w = walletAddress();
  if (encPrivKey() !== slot || !w || slot !== SS.encPrivFor(w)) {
    throw new Error('The active account changed — refusing to create a device encryption key');
  }
  const kp = generateDeviceEncKeypair();
  await SecureStore.setItemAsync(slot, bytesToHex(kp.privateKey), SECURE_OPTS);
  // Read back and adopt what is stored (verify-then-commit).
  const back = await SecureStore.getItemAsync(slot).catch(() => null);
  if (!back) throw new Error('device encryption key did not persist');
  if (back !== bytesToHex(kp.privateKey)) {
    kp.privateKey.fill(0);
    const privateKey = hexToBytes(back);
    return { privateKey, publicKeyHex: encPublicKeyHex(privateKey) };
  }
  return kp;
}

// --- Device KEM key (X-Wing, post-quantum — protocol §2.4, clients §8.2) ---

/** This account's device KEM key (X-Wing seed + its public key). */
export interface DeviceKem {
  seed: Uint8Array;
  kemPubHex: string;
}

const kemMemo = new Map<string, DeviceKem>();
const kemCreating = new Map<string, Promise<DeviceKem>>();

/** Account switch / sign-out: wipe the in-memory KEM seeds (clients §8.2). */
export function clearDeviceKemCache(): void {
  for (const k of kemMemo.values()) k.seed.fill(0);
  kemMemo.clear();
  kemCreating.clear();
}

/**
 * Load or create THIS ACCOUNT's device KEM key (mobile 0.62.0): a random
 * X-Wing seed in SecureStore (`ogmara.e2e.kem_seed.<address>`), never
 * device-global, never derived from the wallet key, never in the key vault,
 * read back before first use, deleted only with the account's enc key. The
 * returned `seed` is a copy: the caller may wipe it.
 */
export async function getOrCreateKemSeed(): Promise<DeviceKem> {
  const addr = getWalletScope();
  if (!addr || !isValidAddress(addr)) throw new Error('No account is active — refusing to create a device KEM key');
  const rot = rotating.get(addr);
  if (rot) await rot.catch(() => undefined);
  const slot = SS.kemSeedFor(addr);
  const copy = (k: DeviceKem): DeviceKem => ({ seed: k.seed.slice(), kemPubHex: k.kemPubHex });
  const memo = kemMemo.get(slot);
  if (memo) return copy(memo);
  let p = kemCreating.get(slot);
  if (!p) {
    p = (async (): Promise<DeviceKem> => {
      // A read that THROWS aborts (never "absent"): creating a seed over one we
      // could not read would orphan every hybrid wrap to it (audit N2).
      const read = async () => {
        const v = await SecureStore.getItemAsync(slot);
        return v && /^[0-9a-f]{64}$/.test(v) ? hexToBytes(v) : null;
      };
      let seed = await read();
      if (!seed) {
        // Scope AND active wallet (see loadOrCreateEncKeypair: account removal).
        if (getWalletScope() !== addr || walletAddress() !== addr) {
          throw new Error('The active account changed — refusing to create a device KEM key');
        }
        const fresh = xwingRandomSeed();
        await SecureStore.setItemAsync(slot, bytesToHex(fresh), SECURE_OPTS);
        seed = await read();
        if (!seed) throw new Error('device KEM key did not persist');
        fresh.fill(0); // `seed` is what is stored (adopted if another writer won)
      }
      return { seed, kemPubHex: kemPublicKeyHex(seed) };
    })().finally(() => {
      if (kemCreating.get(slot) === p) kemCreating.delete(slot);
    });
    kemCreating.set(slot, p);
  }
  const k = await p;
  if (getWalletScope() === addr) kemMemo.set(slot, k);
  return copy(k);
}

/** The persisted "device keys rotated" time, per account. */
const ROTATED_BASE = 'ogmara.e2e.keysRotatedAt';
const ROTATE_MIN_GAP_MS = 24 * 3_600_000;
const MAX_CONFIRM_PEERS = 3;
/** One rotation per account at a time. */
const rotating = new Map<string, Promise<'rotated' | 'changed' | 'skipped'>>();
/** Bumped on every completed rotation: caches of the device keys (dmCrypto `deviceCtx`) key on it. */
let keysRotation = 0;
export function deviceKeysRotation(): number {
  return keysRotation;
}

/**
 * Does ANOTHER known node (history only, configured network, `pq_kem_v1`)
 * also refuse `envelope` (our binding) as revoked? One node's answer is never
 * enough to rotate (protocol §2.4). A peer that accepts it, or can't be
 * asked, is no confirmation.
 */
async function revokeConfirmedByPeer(wallet: string, envelope: Uint8Array): Promise<boolean> {
  const signer = getSigner();
  if (!signer) return false;
  const network = await getKleverNetwork();
  for (const u of (await otherKnownNodes()).slice(0, MAX_CONFIRM_PEERS)) {
    if (walletAddress() !== wallet) return false;
    try {
      const c = await peerClient(u, signer);
      const h = await c.health();
      if (h.network !== network || !(Array.isArray(h.features) && h.features.includes('pq_kem_v1'))) continue;
      await c.publishEncKeyEnvelope(wallet, envelope);
      return false; // the peer took our binding: not revoked there
    } catch (e) {
      if (nodeErrorCode(e) === ENC_KEY_REVOKED) return true;
    }
  }
  return false;
}

/**
 * Mint a NEW enc key and KEM seed: after a revoke confirmed by a second node,
 * or when our own row carries ANOTHER wallet-signed KEM key for our enc_pub
 * (a lost seed). Compare-and-swap on the judged key, append-only numbered
 * archives (never overwritten), read back before the live slots go; at most
 * once per account per day (latch after the effect); a full archive stops
 * automatic rotation.
 */
function rotateDeviceKeys(wallet: string, why: string, judgedEncHex: string): Promise<'rotated' | 'changed' | 'skipped'> {
  const prev = rotating.get(wallet);
  if (prev) return prev.then(() => 'changed' as const, () => 'changed' as const);
  const p = rotateLocked(wallet, why, judgedEncHex).finally(() => {
    if (rotating.get(wallet) === p) rotating.delete(wallet);
  });
  rotating.set(wallet, p);
  return p;
}

async function rotateLocked(wallet: string, why: string, judgedEncHex: string): Promise<'rotated' | 'changed' | 'skipped'> {
  if (walletAddress() !== wallet || getWalletScope() !== wallet || !isValidAddress(wallet)) return 'skipped';
  const last = Number((await scopedGetFor(wallet, ROTATED_BASE)) ?? 0);
  const now = Date.now();
  if (Number.isFinite(last) && last > 0 && now - last < ROTATE_MIN_GAP_MS) {
    e2elog('binding: device-key rotation already ran recently (skipped)', { why });
    return 'skipped';
  }
  if ((await SecureStore.getItemAsync(SS.encPrivFor(wallet)).catch(() => null)) !== judgedEncHex) {
    e2elog('binding: device keys were already rotated', { why });
    return 'changed';
  }
  // Archive probe without `.catch`: an unreadable slot aborts the rotation
  // rather than being reused (append-only, never overwritten; audit N2).
  let n = -1;
  for (let i = 0; i < MAX_RETIRED_SLOTS; i++) {
    const e = await SecureStore.getItemAsync(SS.encPrivRetiredFor(wallet, i));
    const k = await SecureStore.getItemAsync(SS.kemSeedRetiredFor(wallet, i));
    if (!e && !k) {
      n = i;
      break;
    }
  }
  if (n < 0) {
    e2elog('binding: retired-key archive full — not rotating automatically', { why });
    return 'skipped';
  }
  // Re-checked before every write: an account removed meanwhile must not get
  // its key material written back after `e2eKeysFor` deleted it (audit N3).
  const stillOurs = () => walletAddress() === wallet && getWalletScope() === wallet;
  const live: string[] = [];
  for (const [from, to] of [
    [SS.encPrivFor(wallet), SS.encPrivRetiredFor(wallet, n)],
    [SS.kemSeedFor(wallet), SS.kemSeedRetiredFor(wallet, n)],
  ] as const) {
    const v = await SecureStore.getItemAsync(from);
    if (!v) continue;
    if (!stillOurs()) return 'skipped';
    await SecureStore.setItemAsync(to, v, SECURE_OPTS);
    if ((await SecureStore.getItemAsync(to)) !== v) throw new Error('retired device key did not persist');
    live.push(from);
  }
  if (!stillOurs()) return 'skipped';
  for (const k of live) await SecureStore.deleteItemAsync(k);
  await scopedSetFor(wallet, ROTATED_BASE, String(now));
  kemMemo.get(SS.kemSeedFor(wallet))?.seed.fill(0);
  kemMemo.delete(SS.kemSeedFor(wallet));
  kemCreating.delete(SS.kemSeedFor(wallet));
  encCreating.delete(SS.encPrivFor(wallet));
  keysRotation++;
  e2elog('binding: new device keys minted', { why });
  return 'rotated';
}

/** This account's archived (rotated) device secrets, for an unwrap fallback. */
export async function retiredDeviceKeys(wallet: string): Promise<{ encPrivs: Uint8Array[]; kemSeeds: Uint8Array[] }> {
  const encPrivs: Uint8Array[] = [];
  const kemSeeds: Uint8Array[] = [];
  if (!isValidAddress(wallet)) return { encPrivs, kemSeeds };
  const ok = (v: string | null) => (v && /^[0-9a-f]{64}$/i.test(v) ? hexToBytes(v) : null);
  for (let n = 0; n < MAX_RETIRED_SLOTS; n++) {
    const e = ok(await SecureStore.getItemAsync(SS.encPrivRetiredFor(wallet, n)).catch(() => null));
    const k = ok(await SecureStore.getItemAsync(SS.kemSeedRetiredFor(wallet, n)).catch(() => null));
    if (!e && !k) break;
    if (e) encPrivs.push(e);
    if (k) kemSeeds.push(k);
  }
  return { encPrivs, kemSeeds };
}

/**
 * Revoke any of MY OWN previously-published enc keys for `deviceId` whose `enc_pub`
 * differs from my current one. The node keys `device_enc_keys` by `enc_pub`, so a
 * regenerated enc key would otherwise leave the stale enc_pub active — and since
 * channel_keys envelopes are keyed by `device_id` (first-write-wins), a stale wrapping
 * could win and make messages undecryptable. Best-effort.
 */
async function revokeStaleEncKeys(
  wallet: string,
  deviceId: string,
  currentEncPub: string,
  sign: WalletSignFn,
): Promise<void> {
  const client = getCryptoClient();
  if (!client) return;
  try {
    const { keys } = await client.getEncKeys(wallet);
    if (walletAddress() !== wallet) return;
    const network = await client.getNetwork();
    if (walletAddress() !== wallet) return;
    // 0.58.0 (D): revoke ONLY rows whose wallet-signed binding verifies for
    // OUR device id (the signature covers device_id + wallet). A node serving
    // another device's row — or a fabricated unbound one — under our device
    // id must not be able to make this device revoke it.
    const stale = await selectStaleOwnRows(keys, deviceId, currentEncPub,
      async (row) => (await verifyEncKeyBinding(row as DeviceEncKeyRecord, wallet, network)).status);
    for (const k of stale) {
      if (walletAddress() !== wallet) return;
      const revoke = await buildDeviceEncRevoke({
        walletAddress: wallet,
        encPubHex: k.enc_pub,
        walletSign: sign,
        network,
      });
      await withRetry(() => {
        if (walletAddress() !== wallet) return Promise.reject(new Error('account changed before revoke publish'));
        return client.publishEncKeyEnvelope(wallet, revoke);
      }, 'revoke stale enc-key');
      e2elog('revoked stale enc_pub', { deviceId, staleEncPub: k.enc_pub });
    }
  } catch (e) {
    if (nodeErrorCode(e) === ENC_KEY_REVOCATIONS_FULL) {
      e2elog('stale enc_pub NOT revoked: the wallet has too many revoked keys (enc_key_revocations_full)');
      return;
    }
    e2elog('stale enc-key revoke skipped', { err: (e as Error)?.message });
  }
}

/** Load the re-bind backoff of `wallet` (a read error → empty: worst case one extra attempt). */
async function loadRebindBackoff(wallet: string): Promise<RebindBackoff> {
  return RebindBackoff.fromJson(await scopedGetFor(wallet, REBIND_BACKOFF_BASE));
}

/** One binding run per wallet at a time (it is fired un-awaited from several connect paths). */
const bindingInflight = new Map<string, Promise<void>>();

/**
 * Called after every binding run settles (connect, account switch, node
 * switch) — channelCrypto registers its "resume persisted epoch
 * establishments" here (a hook, because channelCrypto already imports this
 * module through dmCrypto).
 */
let bindingSettledHook: (() => void) | null = null;
export function setBindingSettledHook(fn: (() => void) | null): void {
  bindingSettledHook = fn;
}

/**
 * Ensure this device's encryption key is bound to the wallet on the node.
 * Idempotent: skips when the registry already has THIS device_id bound to our CURRENT
 * enc_pub AND the local marker is set. Best-effort — a failure leaves the marker unset
 * so the next login retries. On a key change, supersedes the old enc_pub (revoke).
 *
 * No-op for non-built-in (K5) wallets — see {@link e2eAvailable}.
 */
export async function ensureDeviceEncBinding(): Promise<void> {
  if (!e2eAvailable()) return;
  const wallet = walletAddress();
  if (!wallet) return;
  const running = bindingInflight.get(wallet);
  if (running) return running;
  const p = ensureDeviceEncBindingFor(wallet)
    .finally(() => {
      if (bindingInflight.get(wallet) === p) bindingInflight.delete(wallet);
      try { bindingSettledHook?.(); } catch { /* never break binding */ }
    });
  bindingInflight.set(wallet, p);
  return p;
}

/** {@link ensureDeviceEncBinding} on the node just connected to: a run still going belongs to the previous one. */
export async function rebindDeviceEnc(): Promise<void> {
  const running = bindingInflight.get(walletAddress() ?? '');
  if (running) await running.catch(() => {});
  return ensureDeviceEncBinding();
}

async function ensureDeviceEncBindingFor(wallet: string, afterRotation = false): Promise<void> {
  const client = getCryptoClient();
  if (!client) return;

  const kp = await getOrCreateEncKeypair();
  // The keypair is resolved from the CURRENT scope, which may have changed
  // while that await was outstanding — this function is fired un-awaited on
  // connect, and an account switch can land in the middle. Publishing then
  // binds the NEW account's enc_pub to the OLD account's wallet and
  // `revokeStaleEncKeys` below revokes the old account's real key, making
  // every envelope already wrapped to it permanently undecryptable.
  if (walletAddress() !== wallet) return;
  // Post-quantum (mobile 0.62.0, clients §8.2): on a node that takes v2
  // bindings (`pq_kem_v1`) our row must carry OUR verified X-Wing key. An
  // unreadable `/health` decides nothing (a v1 binding there would downgrade).
  const pqState = await nodePqState();
  if (walletAddress() !== wallet) return;
  if (!pqState.reachable) {
    e2elog('binding: node /health unavailable — binding check postponed');
    return;
  }
  const kem = pqState.pqKem ? await getOrCreateKemSeed() : null;
  kem?.seed.fill(0); // only the public key is needed below
  if (walletAddress() !== wallet) return;
  const marker = kem
    ? `v3:${wallet}:${kp.publicKeyHex}:${kem.kemPubHex.slice(0, 32)}`
    : `v2:${wallet}:${kp.publicKeyHex}`;
  // A v3 marker also covers a node without `pq_kem_v1`.
  const markerOk = async () => {
    const stored = (await getSetting('encKeyBound')) ?? '';
    return stored === marker || (!kem && stored.startsWith(`v3:${wallet}:${kp.publicKeyHex}:`));
  };
  const deviceId = await getOrCreateDeviceId();

  // Registry-verified (not just the local marker): confirm the node actually has THIS
  // device_id bound to our CURRENT enc_pub; only skip when registry agrees AND marker set.
  let registryOk = false;
  /** Our row exists with our CURRENT enc_pub but the node serves it `bound: false`. */
  let ownRowUnbound = false;
  /** Our bound row lacks OUR verified KEM key on a `pq_kem_v1` node. */
  let needsKem = false;
  /** Our enc_pub carries ANOTHER wallet-signed KEM key (a lost seed). */
  let kemConflict = false;
  try {
    const { keys } = await client.getEncKeys(wallet);
    const mine = keys.find((k) => (k.device_id ?? '').toLowerCase() === deviceId.toLowerCase()
      && (k.enc_pub ?? '').toLowerCase() === kp.publicKeyHex.toLowerCase())
      ?? keys.find((k) => (k.device_id ?? '').toLowerCase() === deviceId.toLowerCase());
    // 0.58.0 (B2): a row served `bound: false` (stored before l2-node 0.142.0,
    // no wallet signature retained) is NOT ok — private channels no longer
    // wrap keys to unbound rows, so re-publish the binding (a newer ts
    // re-binds). `bound` absent = an older node that doesn't report it: ok.
    const encMatches = !!mine && (mine.enc_pub ?? '').toLowerCase() === kp.publicKeyHex.toLowerCase();
    ownRowUnbound = encMatches && (mine as { bound?: boolean }).bound === false;
    if (encMatches && !ownRowUnbound && kem) {
      const v = await verifyEncKeyKem(mine as DeviceEncKeyRecord, wallet, await client.getNetwork());
      if (walletAddress() !== wallet) return;
      const served = v.status === 'bound' ? bytesToHex(v.kemPub) : null;
      if (served === kem.kemPubHex) needsKem = false;
      else if (served) kemConflict = true;
      else needsKem = true;
    }
    registryOk = encMatches && !ownRowUnbound && !needsKem;
    e2elog('binding check', {
      wallet, deviceId, localEncPub: kp.publicKeyHex,
      registryEncPub: mine?.enc_pub ?? null, registryOk,
      registryBound: (mine as { bound?: boolean } | undefined)?.bound ?? null,
      markerSet: await markerOk(), pq: pqState.pqKem, needsKem, kemConflict,
    });
  } catch {
    if (await markerOk()) return;
  }
  if (kemConflict) {
    // A different kem_pub is never published for one enc_pub (clients §8.2):
    // our seed was lost — rotate the whole device key (bounded, archived).
    e2elog('binding: our enc_pub carries another KEM key — rotating the device key', { deviceId });
    if (!afterRotation && (await rotateDeviceKeys(wallet, 'kem_conflict', bytesToHex(kp.privateKey))) !== 'skipped') {
      return ensureDeviceEncBindingFor(wallet, true);
    }
    return;
  }
  const backoffKey = RebindBackoff.key(wallet, deviceId, kp.publicKeyHex);
  if (registryOk) {
    // Bound now: forget any re-bind backoff for this key (best-effort).
    const b = await loadRebindBackoff(wallet);
    if (b.has(backoffKey)) {
      b.clear(backoffKey);
      await scopedSetFor(wallet, REBIND_BACKOFF_BASE, b.toJson());
    }
  }
  if (registryOk && (await markerOk())) return;
  if (walletAddress() !== wallet) return;

  // 0.58.0 (D): RE-binding an own row the node serves `bound: false` is
  // rate-limited — never against a node older than 0.142.0 (it cannot store
  // a bound row, so every attempt would only spend the wallet's 10/h
  // DeviceEnc budget), and otherwise at most once per 1 h → 4 h → 24 h per
  // (wallet, device, enc_pub), 1 h after a 429. First-time binding (no row /
  // a different enc_pub) is not affected.
  let backoff: RebindBackoff | null = null;
  // A re-bind of a listed row (unbound, or bound without our KEM key): same
  // node gate and backoff (10 DeviceEnc envelopes per wallet per hour).
  if (ownRowUnbound || needsKem) {
    let reports = false;
    try {
      reports = nodeReportsBinding(await client.health());
    } catch {
      reports = false; // unknown node version → treat as old (fail closed)
    }
    if (walletAddress() !== wallet) return;
    if (!reports) {
      e2elog('re-bind skipped: node does not store wallet-bound rows (< 0.142.0)', { deviceId });
      return;
    }
    backoff = await loadRebindBackoff(wallet);
    if (walletAddress() !== wallet) return;
    const now = Date.now();
    if (!backoff.allowed(backoffKey, now)) {
      e2elog('re-bind skipped: backoff', { deviceId, waitMs: backoff.remainingMs(backoffKey, now) });
      return;
    }
    // Recorded BEFORE publishing: a crash or kill mid-publish must not let the
    // next launch retry immediately.
    backoff.record(backoffKey, now);
    await scopedSetFor(wallet, REBIND_BACKOFF_BASE, backoff.toJson());
    if (walletAddress() !== wallet) return;
  }

  const sign: WalletSignFn = (claim) => signClaim(claim);
  const envelope = await buildDeviceEncBinding({
    walletAddress: wallet,
    encPubHex: kp.publicKeyHex,
    deviceIdHex: deviceId,
    walletSign: sign,
    network: await client.getNetwork(),
    // v2 claim (one signature, D5): binds the KEM key to this enc_pub + device.
    kemPubHex: kem?.kemPubHex,
  });
  // Account re-check INSIDE the retry: a switch during a backoff sleep (or
  // while the wallet signed) must not publish this binding.
  try {
    await withRetry(() => {
      if (walletAddress() !== wallet) return Promise.reject(new Error('account changed before binding publish'));
      return client.publishEncKeyEnvelope(wallet, envelope);
    }, 'publish binding');
  } catch (e) {
    if (backoff && isRateLimit(e)) {
      backoff.record(backoffKey, Date.now(), true);
      await scopedSetFor(wallet, REBIND_BACKOFF_BASE, backoff.toJson());
    }
    if (nodeErrorCode(e) === ENC_KEY_REVOKED && !afterRotation && walletAddress() === wallet) {
      // Our key was revoked: bind a NEW one — only when a second node confirms.
      if (await revokeConfirmedByPeer(wallet, envelope)) {
        if ((await rotateDeviceKeys(wallet, 'enc_key_revoked', bytesToHex(kp.privateKey))) !== 'skipped') {
          return ensureDeviceEncBindingFor(wallet, true);
        }
      } else {
        e2elog('binding: node says our enc key is revoked, no other node confirms — not rotating', { deviceId });
      }
    }
    throw e;
  }
  e2elog('published binding', { deviceId, encPub: kp.publicKeyHex, v2: !!kem });
  // Re-check once more before the DESTRUCTIVE step: revocation is not
  // reversible, and the publish above may itself have taken a while.
  if (walletAddress() !== wallet) return;
  // Retire any stale enc_pub AFTER the new key is registered (never a zero-key window).
  await revokeStaleEncKeys(wallet, deviceId, kp.publicKeyHex, sign);
  await setSetting('encKeyBound', marker);
}

/** Wipe the device encryption key + binding markers (on wallet disconnect). */
/**
 * Destroy THIS account's device encryption identity.
 *
 * Scoped deliberately: before multi-account this wiped the single shared key,
 * which with per-account keys would have broken E2E for every other account on
 * the device when one was removed.
 */
export async function wipeDeviceEncKey(): Promise<void> {
  const addr = getWalletScope();
  // mobile 0.62.0: the KEM seed and the archived rotated keys go WITH the enc key.
  if (addr && isValidAddress(addr)) {
    for (const k of e2eKeysFor(addr)) await SecureStore.deleteItemAsync(k).catch(() => {});
  } else {
    await SecureStore.deleteItemAsync(encPrivKey()).catch(() => {});
  }
  clearDeviceKemCache();
  await setSetting('encKeyBound', '');
  await setSetting('deviceId', '');
}
