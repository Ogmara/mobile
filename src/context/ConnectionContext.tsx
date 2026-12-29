/**
 * Connection context — manages L2 node connection state and wallet auth.
 *
 * Provides the SDK client, WebSocket subscription, connection status,
 * and wallet signer to all screens. Handles node failover and reconnection.
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import i18n from 'i18next';
import { AppState, type AppStateStatus } from 'react-native';
import { NodeMismatchError, OgmaraClient, WsSubscription, subscribe, buildDeviceClaim, type WsEvent } from '@ogmara/sdk';
import type { WalletSigner } from '@ogmara/sdk';
import { getSetting, setSetting } from '../lib/settings';
import { chooseNode } from '../lib/nodeLatency';
import {
  findBestNode, getAvailableNodes, missedFavorite, newNodeClient, rememberedNode, savedNodeUrl, saveNode,
} from '../lib/api';
import { createNodeSession, type NodeHealth } from '../lib/nodeSession';
import {
  vaultInit,
  vaultStore,
  vaultGenerate,
  vaultGetSigner,
  vaultActivate,
  vaultAddAccount,
  vaultRemoveAccount,
  vaultListAccounts,
} from '../lib/vault';
import type { AccountEntry } from '../lib/vaultAccounts';
import { debugLog } from '../lib/debug';
import {
  getWalletScope,
  setWalletScope,
  wipeWalletScope,
  runWalletScopeMigrationOnce,
  runWalletSwitchResets,
  scopedSetFor,
  scopedGetFor,
} from '../lib/walletScope';
import { markUnreadBaselinePending } from '../lib/unreadBaseline';
import { setCryptoEnv, setCryptoClient, clearCryptoEnv } from '../lib/cryptoEnv';
import { setContractAddress } from '../lib/kleverTx';
import { getKleverNetwork, getKnownKleverNetwork } from '../lib/klever';
import { isOtherNetwork } from '../lib/networkChoice';
import { vaultMarkersReady } from '../lib/vaultMarkerStore';
import { ensureDeviceEncBinding, rebindDeviceEnc, wipeDeviceEncKey } from '../lib/deviceEnc';
// Side-effect import: registers the key-vault backup/restore listeners (P3) into the
// dm/channel crypto caches at app start.
import '../lib/keyVault';

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'reconnecting';

type WalletSource = 'builtin' | 'k5-delegation' | null;

interface ConnectionContextValue {
  client: OgmaraClient | null;
  status: ConnectionStatus;
  nodeUrl: string;
  signer: WalletSigner | null;
  address: string | null;
  /** The wallet address (on-chain identity). Same as address for built-in wallets. */
  walletAddress: string | null;
  walletSource: WalletSource;
  displayName: string | null;
  /** Re-read the active account's display name into the header. */
  refreshProfile: () => Promise<void>;
  peers: number;
  /** The user's choice of a node: saved, and never replaced by an automatic one
   *  while it works. False when it was refused because it is on another network. */
  connectToNode: (url: string) => Promise<boolean>;
  /** Store a private key in the vault and activate the wallet. */
  setWallet: (privateKeyHex: string) => Promise<void>;
  /** Remove the active account, which must be `shown` (the one on screen), from
   *  this device. Unrecoverable. Throws when nothing was removed. */
  disconnectWallet: (shown: string) => Promise<void>;
  /** Generate a new random wallet in the vault. */
  generateWallet: () => Promise<void>;
  /** Every account held on this device. */
  accounts: AccountEntry[];
  /** Reload the account list (after add or remove). Renaming is not
   *  implemented — `AccountEntry.label` is reserved but never written, so the
   *  list falls back to each account's display name. */
  refreshAccounts: () => Promise<void>;
  /** Switch to another held account. Keeps both accounts' data. */
  switchAccount: (address: string) => Promise<void>;
  /** Create a new account additively and switch to it. */
  createAccount: () => Promise<string>;
  /** Import a key as a new account and switch to it. */
  addAccount: (privateKeyHex: string) => Promise<string>;
  /** Permanently remove an account and its local data. Unrecoverable. */
  removeAccount: (address: string) => Promise<void>;
  /**
   * Register a device key under an external wallet (K5).
   * Requires the wallet signature over the device claim string.
   */
  registerExternalWallet: (
    externalAddress: string,
    walletSignatureHex: string,
    timestamp: number,
  ) => Promise<void>;
  /** Subscribe to a WebSocket event handler. Returns unsubscribe function. */
  onWsEvent: (handler: (event: WsEvent) => void) => () => void;
}

const ConnectionContext = createContext<ConnectionContextValue>({
  client: null,
  status: 'disconnected',
  nodeUrl: '',
  signer: null,
  address: null,
  walletAddress: null,
  walletSource: null,
  displayName: null,
  refreshProfile: async () => {},
  peers: 0,
  connectToNode: async () => false,
  setWallet: async () => {},
  disconnectWallet: async () => {},
  generateWallet: async () => {},
  accounts: [],
  refreshAccounts: async () => {},
  switchAccount: async () => {},
  createAccount: async () => '',
  addAccount: async () => '',
  removeAccount: async () => {},
  registerExternalWallet: async () => {},
  onWsEvent: () => () => {},
});

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [client, setClient] = useState<OgmaraClient | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [nodeUrl, setNodeUrl] = useState<string>('');
  const [signer, setSignerState] = useState<WalletSigner | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletSource, setWalletSource] = useState<WalletSource>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [peers, setPeers] = useState(0);
  const [accounts, setAccounts] = useState<AccountEntry[]>([]);
  /** Set below; `connectToNode` and `switchAccount` are both defined before
   *  the resolver itself and would otherwise capture it undefined. */
  const resolveDisplayNameRef = useRef<((addr: string, c?: OgmaraClient | null) => Promise<void>) | null>(null);

  const wsRef = useRef<WsSubscription | null>(null);
  /** Bumped by every connect / close: a connect that resolves late never reopens a socket. */
  const wsSeqRef = useRef(0);
  const eventHandlersRef = useRef<Set<(event: WsEvent) => void>>(new Set());
  const signerRef = useRef<WalletSigner | null>(null);
  /** Mirrors `walletAddress` for async guards — state would be captured stale
   *  inside a callback that must survive an account switch. */
  const walletAddressRef = useRef<string | null>(null);
  /** The client in use, set by `applyNode` only. The node can change during any
   *  await, so wallet actions attach the signer to this one, never to `client`. */
  const clientRef = useRef<OgmaraClient | null>(null);
  /** Decides which node the app uses (nodeSession.ts); created once. */
  const sessionRef = useRef<ReturnType<typeof newSession> | null>(null);
  sessionRef.current ??= newSession();
  const session = sessionRef.current;

  // Initialize client on mount
  useEffect(() => {
    initClient();
    return () => {
      wsSeqRef.current++;
      wsRef.current?.close();
    };
  }, []);

  // Pause/resume WebSocket on app background/foreground
  useEffect(() => {
    const handleAppState = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        session.reconnect();
      } else if (nextState === 'background') {
        wsSeqRef.current++; // a connect still reading the network must not reopen it
        wsRef.current?.close();
        wsRef.current = null;
      }
    };
    const sub = AppState.addEventListener('change', handleAppState);
    return () => sub.remove();
  }, []);

  /** Whether `reported` names another network than ours (null while ours can't be read). */
  async function onOtherNetwork(reported: unknown): Promise<boolean | null> {
    const ours = await getKnownKleverNetwork();
    return ours === null ? null : isOtherNetwork(reported, ours);
  }

  function newSession() {
    return createNodeSession<OgmaraClient>({
      newClient: newNodeClient,
      health: (c) => c.checkedHealth(),
      otherNetwork: onOtherNetwork,
      savedUrl: savedNodeUrl,
      remembered: rememberedNode,
      favorite: missedFavorite,
      save: saveNode,
      discover: findBestNode,
      faster: fasterNode,
      use: applyNode,
      online: nodeOnline,
      openSocket: connectWs,
      closeSocket: () => {
        wsSeqRef.current++; // also one still being opened
        wsRef.current?.close();
        wsRef.current = null;
      },
      status: setStatus,
    });
  }

  /** Point the app and the crypto libs at a node (null = none). */
  function applyNode(url: string, c: OgmaraClient | null): void {
    debugLog('info', `Node: ${url || '(none)'}`);
    setNodeUrl(url);
    if (c && signerRef.current) c.withSigner(signerRef.current);
    clientRef.current = c;
    setClient(c);
    setCryptoClient(c);
    void import('../lib/channelCrypto').then((m) => m.noteNodeChanged()).catch(() => undefined);
    // Device-enc bindings are per node: publish on this one too, so peers can wrap
    // keys to this device here. Idempotent and registry-verified.
    if (c && signerRef.current) void rebindDeviceEnc().catch((e) => debugLog('warn', 'enc binding failed', e));
  }

  /** The node answered on our network. */
  function nodeOnline(url: string, c: OgmaraClient, health: NodeHealth): void {
    setPeers(health.peers);
    setStatus('connected');
    debugLog('info', `Node connected, ${health.peers} peers`);
    connectWs(url);

    // Every on-chain action (register, createChannel, device delegation,
    // governance votes) invokes the KApp contract, and invokeContract() throws
    // "Smart contract address not configured" until this is set. Non-fatal: an
    // unreachable stats endpoint only leaves on-chain actions disabled.
    c.networkStats().then((stats: any) => {
      if (stats?.contract_address) {
        setContractAddress(stats.contract_address);
        debugLog('info', `SC address set: ${String(stats.contract_address).slice(0, 12)}...`);
      } else {
        debugLog('warn', 'Node reported no contract_address; on-chain actions unavailable');
      }
    }).catch((e: unknown) => {
      debugLog('warn', 'networkStats failed; on-chain actions unavailable', e);
    });

    const addr = signerRef.current?.walletAddress || signerRef.current?.address;
    if (addr) {
      // Only when no name is saved. The shared resolver writes scoped and
      // re-checks the active account.
      void getSetting('displayName').catch(() => null)
        .then((name) => (name ? undefined : resolveDisplayNameRef.current?.(addr, c)));
    }
  }

  /** A node clearly faster than `url` (nodeLatency.ts), unless the user chose `url`.
   *  Keeps the app fast without blocking the start. */
  async function fasterNode(url: string): Promise<string | null> {
    if ((await getSetting('nodePinned')) === '1') return null;
    const best = chooseNode(await getAvailableNodes(), url);
    return best === url ? null : best;
  }

  async function initClient() {
    let restoring = true;
    /** Account actions are allowed from here on. Once only: later the lock may be someone's. */
    const restored = () => {
      if (restoring) accountActionRef.current = false;
      restoring = false;
    };
    try {
      // Claim the pre-namespacing global keys for whoever owned them, once,
      // BEFORE any wallet is restored or created this session. Doing it later
      // would let a freshly created wallet inherit the previous account's data.
      await runWalletScopeMigrationOnce();
      // Key-vault markers became per network; the older rows belong to the
      // network this session starts on.
      await vaultMarkersReady();
      await session.start(async (c) => {
        // Wallet errors shouldn't prevent the app start.
        await restoreWallet(c).catch((e) => debugLog('warn', 'Wallet restore failed', e));
        restored();
        // Only NOW is the per-wallet scope set, so the display name is readable.
        const savedName = await getSetting('displayName').catch(() => null);
        if (savedName) setDisplayName(savedName);
        // Populate the account picker once the scope is known.
        void refreshAccounts();
      });
    } catch (e) {
      debugLog('error', 'Client init failed', e);
      setStatus('disconnected');
    } finally {
      restored();
    }
  }

  function connectWs(nodeUrl: string) {
    // A search can finish in the background; coming back opens the socket.
    if (AppState.currentState === 'background') return;
    // The socket refuses a node on another network than the configured one
    // (0.62.0). Reading it is async: only the latest call opens a socket.
    const seq = ++wsSeqRef.current;
    void getKleverNetwork().then((expectedNetwork) => {
      if (seq !== wsSeqRef.current) return;
      openWs(nodeUrl, expectedNetwork);
    });
  }

  function openWs(nodeUrl: string, expectedNetwork: string) {
    try {
      wsRef.current?.close();
      wsRef.current = subscribe({
        nodeUrl,
        expectedNetwork,
        signer: signerRef.current ?? undefined,
        autoReconnect: true,
        reconnectDelay: 1000,
        maxReconnectDelay: 30000,
        onError: (e) => {
          debugLog('warn', 'WebSocket refused', e);
          if (e instanceof NodeMismatchError) session.nodeRefused(nodeUrl);
        },
        onEvent: (event) => {
          eventHandlersRef.current.forEach((handler) => handler(event));
        },
        onStateChange: (connected) => {
          if (connected) {
            setStatus('connected');
          } else if (!session.confirmed()) {
            // Only show 'reconnecting' if the node was never confirmed healthy
            setStatus('reconnecting');
          }
        },
      });
      debugLog('info', 'WebSocket subscription started');
    } catch (e) {
      debugLog('error', 'WebSocket subscribe failed', e);
    }
  }

  async function restoreWallet(c: OgmaraClient | null) {
    const addr = await vaultInit();
    if (addr) {
      const s = vaultGetSigner();
      signerRef.current = s;
      setSignerState(s);
      setAddress(addr);
      if (s) c?.withSigner(s);

      // Restore wallet source and external address if previously set
      const savedSource = await getSetting('walletSource');
      const savedWallet = await getSetting('walletAddress');
      const isK5 = savedSource === 'k5-delegation' && !!savedWallet;
      const wAddr = isK5 ? (savedWallet as string) : addr;
      const src: WalletSource = isK5 ? 'k5-delegation' : 'builtin';
      // Point per-wallet storage at this account BEFORE anything reads it —
      // profile, channels, topic groups and mutes all resolve through it, and
      // an unscoped read returns nothing rather than the previous account's
      // data. Then adopt any pre-namespacing values into this wallet, once.
      setWalletScope(wAddr);
      if (isK5) {
        setWalletSource('k5-delegation');
        setWalletAddress(savedWallet);
        if (s) s.walletAddress = savedWallet as string;
      } else {
        setWalletSource('builtin');
        setWalletAddress(addr);
      }
      // E2E: expose the live signer/client to the crypto libs and publish this
      // device's enc-key binding (P0). Best-effort + idempotent; no-op for K5.
      setCryptoEnv({ signer: s, walletAddress: wAddr, client: c, walletSource: src });
      void ensureDeviceEncBinding().catch((e) => debugLog('warn', 'enc binding failed', e));
    }
  }

  /** An explicit choice of the user; automatic ones never override it. */
  const connectToNode = useCallback((url: string) => session.pick(url), []);

  /**
   * One account action at a time. They all move the vault's active account, the
   * storage scope and the signer over several awaits, so a second one in between
   * could wipe the wrong account. Refused, not queued: a queued "disconnect"
   * would hit whichever account is active by then.
   */
  const accountActionRef = useRef(true); // taken until the start has restored the wallet
  const exclusive = useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
    if (accountActionRef.current) throw new Error(i18n.t('wallet_action_refused'));
    accountActionRef.current = true;
    try {
      return await action();
    } finally {
      accountActionRef.current = false;
    }
  }, []);

  /** A failed save must not stop the action half way; the vault decides the next start. */
  const saveWalletSetting = async (source: string, addr: string): Promise<void> => {
    await setSetting('walletSource', source).catch(() => {});
    await setSetting('walletAddress', addr).catch(() => {});
  };

  const setWallet = useCallback((privateKeyHex: string) => exclusive(async () => {
    const addr = await vaultStore(privateKeyHex);
    const s = vaultGetSigner();
    // Re-point per-wallet storage before any read for the new account.
    setWalletScope(addr);
    signerRef.current = s;
    setSignerState(s);
    setAddress(addr);
    setWalletAddress(addr);
    setWalletSource('builtin');
    await saveWalletSetting('builtin', addr);
    if (s) clientRef.current?.withSigner(s);
    setCryptoEnv({ signer: s, walletAddress: addr, client: clientRef.current, walletSource: 'builtin' });
    void ensureDeviceEncBinding().catch((e) => debugLog('warn', 'enc binding failed', e));
    session.reconnect();
  }), []);

  /**
   * Drop every trace of the current account from memory.
   *
   * AWAITED, not fire-and-forget: `clearKeyVaultSession` also cancels the
   * debounced key-vault backup, and an armed timer surviving a switch would
   * seal account A's keyring under account B's backup key. The same applies to
   * the settings-sync uploads cancelled by the scope resets.
   */
  const refreshAccounts = useCallback(async () => {
    setAccounts(await vaultListAccounts().catch(() => [] as AccountEntry[]));
  }, []);

  const tearDownAccountSession = useCallback(async () => {
    // Close the socket first. `setWalletAddress` remounts the whole tree, so a
    // socket left open would deliver the PREVIOUS account's frames into the
    // new account's freshly mounted screens.
    wsSeqRef.current++;
    wsRef.current?.close();
    wsRef.current = null;
    clearCryptoEnv();
    await Promise.all([
      import('../lib/dmCrypto').then(({ clearDmKeyCache }) => clearDmKeyCache()),
      import('../lib/channelCrypto').then(({ clearChannelKeyCache }) => clearChannelKeyCache()),
      import('../lib/keyVault').then(({ clearKeyVaultSession }) => clearKeyVaultSession()),
      import('../lib/mediaCrypto').then(({ clearMediaCache }) => clearMediaCache()),
    ]).catch(() => {});
  }, []);

  /**
   * Switch to another account already held on this device.
   *
   * Explicitly does NOT wipe: that is what makes this different from signing
   * out. Each account's preferences, channels and topic follows stay on disk
   * under its own namespace and come back when it is selected again.
   *
   * Ordering is load-bearing. The scope flip and `setCryptoEnv` must land in
   * the SAME synchronous block, because anything reading between them would
   * see one account's scope with another account's signer.
   */
  const switchTo = useCallback(async (addr: string) => {
    if (!addr || addr === walletAddressRef.current) return;

    // A K5 entry's indexed address is the local DEVICE key, while the identity
    // and all stored data live under the EXTERNAL wallet. Activating it as a
    // built-in wallet would persist the device address as the wallet address,
    // destroy the delegation, and orphan every `::<external>` namespace.
    // Refuse rather than corrupt it.
    const entry = (await vaultListAccounts().catch(() => [] as AccountEntry[]))
      .find((e: AccountEntry) => e.a === addr);
    if (entry?.source === 'k5-delegation') throw new Error('K5_NOT_SWITCHABLE');

    // Cancel any armed settings/key-vault upload BEFORE activating: activation
    // moves the vault's active account, and a timer firing between that and
    // the scope flip would encrypt the old account's data with the new
    // account's key.
    runWalletSwitchResets();

    // Load the key BEFORE tearing anything down. Tearing down first and then
    // failing to activate left cryptoEnv cleared and every key cache dropped
    // while the scope still pointed at the old account — E2E dead for the rest
    // of the session, recoverable only by restarting.
    const loaded = await vaultActivate(addr);
    if (!loaded) throw new Error('That account could not be unlocked on this device');
    await tearDownAccountSession();
    const s = vaultGetSigner();

    // Scope, signer and cryptoEnv land together. `setWalletAddress` remounts
    // the whole tree (App.tsx keys on it), so an await between the scope flip
    // and `withSigner` would let remounted screens fetch — signed as the
    // PREVIOUS account — while the UI already shows the new one.
    setWalletScope(loaded);          // synchronous; also resets the caches
    signerRef.current = s;
    if (s) clientRef.current?.withSigner(s);
    setCryptoEnv({ signer: s, walletAddress: loaded, client: clientRef.current, walletSource: 'builtin' });
    setSignerState(s);
    setAddress(loaded);
    setWalletAddress(loaded);
    // Eagerly, not via the render-time mirror: `resolveDisplayName` is fired
    // below and its guard must already see the NEW account.
    walletAddressRef.current = loaded;
    setWalletSource('builtin');
    // Persistence trails; it does not gate correctness of the live session.
    await saveWalletSetting('builtin', loaded);

    // The display name is per-account, so re-read it under the new scope —
    // and fall back to the node, which is the only source for an account that
    // was imported rather than created here.
    setDisplayName(await getSetting('displayName').catch(() => null));
    void resolveDisplayNameRef.current?.(loaded);
    void ensureDeviceEncBinding().catch((e) => debugLog('warn', 'enc binding failed', e));
    session.reconnect();
    void refreshAccounts();
  }, [tearDownAccountSession, refreshAccounts]);

  const switchAccount = useCallback((addr: string) => exclusive(() => switchTo(addr)), [switchTo]);

  /**
   * Hold `hex` as a further account and switch to it. When the switch fails, the
   * vault goes back to the account still on screen: it signs transactions with
   * its own active account.
   */
  const addAndSwitch = useCallback(async (hex: string, fresh: boolean) => {
    const before = signerRef.current?.address;
    const addr = await vaultAddAccount(hex);
    // Written BEFORE the switch remounts the tree: ChatScreen consumes it on
    // its first channel list. Never for an import (lib/unreadBaseline.ts).
    if (fresh) await markUnreadBaselinePending(addr).catch(() => {});
    try {
      await switchTo(addr);
    } catch (e) {
      if (before && signerRef.current?.address === before) await vaultActivate(before).catch(() => null);
      throw e;
    }
    return addr;
  }, [switchTo]);

  /** Add an account from an existing key and switch to it. */
  const addAccount = useCallback(
    (privateKeyHex: string) => exclusive(() => addAndSwitch(privateKeyHex, false)),
    [addAndSwitch],
  );

  /**
   * Create a brand-new account ADDITIVELY and switch to it.
   *
   * Deliberately not `generateWallet`, which is the single-wallet onboarding
   * path: it overwrites the legacy anchor and — critically — skips
   * `tearDownAccountSession`, so the previous account's DM/channel key caches
   * and any armed key-vault backup would survive into the new account. The
   * next backup would then seal the PREVIOUS account's keyring under the NEW
   * account's key and upload it to the node.
   */
  const createAccount = useCallback(async () => {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    return exclusive(() => addAndSwitch(hex, true));
  }, [addAndSwitch]);

  /**
   * Permanently remove one account with its keys and local data; every other
   * account stays. The active one hands over to the next held account.
   *
   * Destructive and unrecoverable without a key backup: the caller is
   * responsible for the export gate.
   */
  const removeHeld = useCallback(async (addr: string) => {
    const held = await vaultListAccounts();
    // Compared with the live signer, never with state from this closure (up to
    // 0.63.2 that was null after a normal start, and null wiped every account).
    if (signerRef.current?.address !== addr) {
      await wipeWalletScope(addr);
      const kept = await vaultRemoveAccount(addr).then(() => false, () => true);
      await refreshAccounts();
      if (kept) throw new Error(i18n.t('wallet_key_not_deleted'));
      return;
    }

    // Stop its session first: an armed backup or settings upload firing after
    // the removal would seal its data under the next account's key.
    runWalletSwitchResets();
    await tearDownAccountSession();
    // Order matters. If the process dies mid-way, wiping prefs FIRST leaves a
    // still-usable wallet with reset preferences; wiping key material first
    // would leave an unreachable account's data behind. Key material goes last.
    // `wipeDeviceEncKey` WRITES empty markers, so it must precede the scope wipe
    // or it recreates the breadcrumbs the wipe just removed, and the recovery
    // scan would resurrect the address.
    const scope = getWalletScope();
    if (scope === addr || !held.some((e) => e.a === scope)) {
      await wipeDeviceEncKey().catch(() => {});
      await wipeWalletScope();
    }
    if (scope !== addr) await wipeWalletScope(addr); // K5: the scope is the external wallet
    // Reported at the end: the session is already stopped, so finish leaving it.
    const kept = await vaultRemoveAccount(addr).then(() => false, () => true);
    setWalletScope(null);
    await wipeWalletScope(addr); // rows a still mounted screen wrote meanwhile
    await wipeDeviceEncKey().catch(() => {}); // the old device-global key too
    signerRef.current = null;
    walletAddressRef.current = null; // eagerly: `switchTo` below compares with it
    setSignerState(null);
    setAddress(null);
    setWalletAddress(null);
    setWalletSource(null);
    setDisplayName(null); // the header shows it
    for (const k of ['walletSource', 'walletAddress', 'deviceRegistered'] as const) {
      await setSetting(k, '').catch(() => {});
    }

    // K5 rows can't be switched to.
    for (const next of held.filter((e) => e.a !== addr && e.source !== 'k5-delegation')) {
      await switchTo(next.a).catch((e) => debugLog('warn', 'Could not switch to the next account', e));
      if (signerRef.current) break;
    }
    if (!signerRef.current) {
      // Signed out: a client without the removed account's signer.
      await session.renewClient().catch(() => {});
      session.reconnect();
      await refreshAccounts();
    }
    if (kept) throw new Error(i18n.t('wallet_key_not_deleted'));
  }, [switchTo, tearDownAccountSession, refreshAccounts]);

  const removeAccount = useCallback((addr: string) => exclusive(() => removeHeld(addr)), [removeHeld]);

  /** `shown` is the account the user confirmed; refused when it is not active any more. */
  const disconnectWallet = useCallback((shown: string) => exclusive(async () => {
    if (!shown || signerRef.current?.address !== shown) throw new Error(i18n.t('wallet_action_refused'));
    await removeHeld(shown);
  }), [removeHeld]);

  const generateWallet = useCallback(() => exclusive(async () => {
    const addr = await vaultGenerate();
    // Brand-new key, so no read cursors exist on the node: arm the one-shot
    // unread baseline (lib/unreadBaseline.ts) before the state updates below
    // remount ChatScreen. Not set by `setWallet` (import) or restore.
    await markUnreadBaselinePending(addr).catch(() => {});
    const s = vaultGetSigner();
    // A brand-new account starts with an empty namespace — nothing to migrate.
    setWalletScope(addr);
    signerRef.current = s;
    setSignerState(s);
    setAddress(addr);
    setWalletAddress(addr);
    setWalletSource('builtin');
    await saveWalletSetting('builtin', addr);
    if (s) clientRef.current?.withSigner(s);
    setCryptoEnv({ signer: s, walletAddress: addr, client: clientRef.current, walletSource: 'builtin' });
    void ensureDeviceEncBinding().catch((e) => debugLog('warn', 'enc binding failed', e));
    session.reconnect();
  }), []);

  const registerExternalWallet = useCallback(async (
    externalAddress: string,
    walletSignatureHex: string,
    timestamp: number,
  ) => {
    const s = signerRef.current;
    if (!s || !client) throw new Error('Signer required');

    // Point per-wallet storage at the EXTERNAL address, before the first
    // per-wallet write below. Without this the live session keeps writing
    // under the built-in device address while `restoreWallet` scopes to the
    // external one — so everything configured in this session would vanish on
    // the next launch (unreachable, not deleted) and be left behind forever by
    // a later disconnect, which wipes only the external address's namespace.
    setWalletScope(externalAddress);

    // Check cache to avoid re-registration (use ogd1 device address for consistency)
    const deviceAddr = s.deviceAddress;
    const cacheKey = `${externalAddress}:${deviceAddr}`;
    const cached = await getSetting('deviceRegistered');
    if (cached !== cacheKey) {
      await client.registerDevice(walletSignatureHex, externalAddress, timestamp);
      await setSetting('deviceRegistered', cacheKey);
    }

    s.walletAddress = externalAddress;
    setWalletAddress(externalAddress);
    setWalletSource('k5-delegation');
    await setSetting('walletSource', 'k5-delegation');
    await setSetting('walletAddress', externalAddress);
    // Expose to crypto libs for completeness. E2E is gated off for K5 (the device key
    // can't sign wallet-bound claims), so binding/encryption no-op and DMs stay plaintext.
    setCryptoEnv({ signer: s, walletAddress: externalAddress, client: clientRef.current, walletSource: 'k5-delegation' });
  }, [client]);

  /**
   * Resolve `addr`'s display name and put it in the header.
   *
   * Local setting first; if the account has none — the usual case for a wallet
   * IMPORTED onto this device, which has a profile on the node but no local
   * state yet — ask the node and persist the answer. Without this an imported
   * account showed blank in the header and "Unnamed" on the Accounts list,
   * even though every other client displayed its name correctly.
   *
   * Writes go through `scopedSetFor(addr, ...)`, never `setSetting`, and the
   * result is applied only while `addr` is still active: the fetch is a network
   * round-trip and an account switch can land in the middle, which would
   * otherwise file one account's name under another's namespace.
   */
  const resolveDisplayName = useCallback(async (addr: string, c?: OgmaraClient | null) => {
    if (!addr) return;
    const local = await scopedGetFor(addr, 'ogmara.display_name').catch(() => null);
    if (local) {
      if (walletAddressRef.current === addr) setDisplayName(local);
      return;
    }
    const client_ = c ?? clientRef.current;
    if (!client_) return;
    try {
      const resp: any = await client_.getUserProfile(addr);
      const name = resp?.user?.display_name;
      if (!name) return;
      await scopedSetFor(addr, 'ogmara.display_name', name);
      if (walletAddressRef.current === addr) setDisplayName(name);
    } catch {
      // No profile on this node, or it is unreachable. Not an error: a brand
      // new account legitimately has no name yet.
    }
  }, []);

  // These three are assigned during render, NOT in effects. An effect runs
  // only after the commit, so a guard reading `walletAddressRef` during the
  // switch that just set the address would still see the PREVIOUS one and
  // discard the result it was meant to admit.
  walletAddressRef.current = walletAddress;
  // Assigned during render for a second reason: `initClient`'s effect is declared
  // above this one and therefore runs first, so an effect-based assignment
  // would leave the ref null for the whole startup connect and silently skip
  // the boot-time name lookup.
  resolveDisplayNameRef.current = resolveDisplayName;

  /**
   * Re-read the active account's display name.
   *
   * The header renders it, and it is written by the profile editor rather than
   * by this context — without a way to pull it back in, a rename showed up
   * only after the next app launch.
   */
  const refreshProfile = useCallback(async () => {
    const local = await getSetting('displayName').catch(() => null);
    setDisplayName(local);
    if (!local && walletAddressRef.current) {
      await resolveDisplayName(walletAddressRef.current);
    }
  }, [resolveDisplayName]);

  const onWsEvent = useCallback((handler: (event: WsEvent) => void) => {
    eventHandlersRef.current.add(handler);
    return () => {
      eventHandlersRef.current.delete(handler);
    };
  }, []);

  return (
    <ConnectionContext.Provider
      value={{
        client, status, nodeUrl, signer, address, walletAddress, walletSource,
        displayName, peers, connectToNode, setWallet, disconnectWallet, generateWallet,
        registerExternalWallet, onWsEvent, refreshProfile,
        accounts, refreshAccounts, switchAccount, createAccount, addAccount, removeAccount,
      }}
    >
      {children}
    </ConnectionContext.Provider>
  );
}

/** Access connection state and SDK client. */
export function useConnection() {
  return useContext(ConnectionContext);
}
