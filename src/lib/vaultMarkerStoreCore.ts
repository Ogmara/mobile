/**
 * Async side of the per-network vault markers (rules: vaultMarkers.ts).
 *
 * Every read goes through `ready()`: the older per-wallet rows are taken over
 * once per install, in one batch, under the network this session runs on (a
 * change in Debug applies on the next start). Run at boot, and again on demand
 * while it failed.
 *
 * Pure (storage passed in): node --test src/lib/vaultMarkerStoreCore.test.ts
 */
import {
  MARKER_BASES, markerKey, migrateVaultMarkers, readSeen, type MarkerStorage, type SeenBase, type VaultNetwork,
} from './vaultMarkers.ts';

export interface AsyncMarkerStorage {
  getAllKeys(): Promise<readonly string[]>;
  multiGet(keys: string[]): Promise<readonly (readonly [string, string | null])[]>;
  /** All rows or none. */
  multiSet(rows: [string, string][]): Promise<void>;
}

/** Rows naming the networks this install used private channels on (evidence for the take-over). */
const EVIDENCE_PREFIX = 'ogmara.pchan.';

export function createVaultMarkerStore(deps: {
  storage: AsyncMarkerStorage;
  /** This session's network; null = the saved value could not be read. */
  network(): Promise<VaultNetwork | null>;
}) {
  const { storage } = deps;

  async function takeOver(): Promise<void> {
    const network = await deps.network();
    if (!network) throw new Error('saved network unreadable');
    const all = await storage.getAllKeys();
    if (!all.some((k) => MARKER_BASES.some((b) => k.startsWith(`${b}::`)))) return;
    const keys = all.filter((k) => k.startsWith(EVIDENCE_PREFIX) || MARKER_BASES.some((b) => k.startsWith(b)));
    const rows = new Map<string, string>();
    for (const [k, v] of await storage.multiGet(keys)) if (v !== null) rows.set(k, v);
    const names = [...rows.keys()];
    const changed = new Map<string, string>();
    const view: MarkerStorage = {
      length: names.length,
      key: (i) => names[i] ?? null,
      getItem: (k) => rows.get(k) ?? null,
      setItem: (k, v) => { rows.set(k, v); changed.set(k, v); },
      removeItem: (k) => { rows.delete(k); changed.delete(k); },
    };
    migrateVaultMarkers(view, network);
    if (changed.size) await storage.multiSet([...changed]);
  }

  let done: Promise<boolean> | null = null;
  /** Resolves true once the older rows are taken over; a failure is retried on the next call. */
  function ready(): Promise<boolean> {
    if (done) return done;
    const p: Promise<boolean> = takeOver().then(() => true, () => {
      if (done === p) done = null;
      return false;
    });
    done = p;
    return p;
  }

  /** Whether this device has seen `wallet`'s vault on this session's network; null = can't tell. */
  async function loadSeen(base: SeenBase, wallet: string): Promise<boolean | null> {
    if (!(await ready())) return null;
    const network = await deps.network();
    if (!network) return null;
    try {
      const rows = new Map(await storage.multiGet([
        markerKey(base, network, wallet), `${base}::${wallet}`, `${base}.taken::${wallet}`,
      ]));
      return readSeen({
        length: 0, key: () => null, setItem: () => undefined, removeItem: () => undefined,
        getItem: (k) => rows.get(k) ?? null,
      }, base, network, wallet);
    } catch {
      return null;
    }
  }

  /**
   * Record a seen vault under `wallet`, also when an account switch follows
   * (dropping it would let a later 404 pass as an empty vault). With the
   * network unreadable it is recorded for both: that can only pause a backup.
   */
  async function storeSeen(base: SeenBase, wallet: string): Promise<void> {
    const network = await deps.network();
    const nets: readonly VaultNetwork[] = network ? [network] : ['mainnet', 'testnet'];
    await storage.multiSet(nets.map((n): [string, string] => [markerKey(base, n, wallet), wallet])).catch(() => undefined);
  }

  return { ready, loadSeen, storeSeen };
}
