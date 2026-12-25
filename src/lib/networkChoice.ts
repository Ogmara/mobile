/**
 * Which Klever network an install runs on, and which nodes belong to it.
 *
 * Pure (storage passed in): node --test src/lib/networkChoice.test.ts
 */
export type Network = 'mainnet' | 'testnet';

export const NETWORK_KEY = 'ogmara.klever_network';

/**
 * Rows only an install that was already used has. Before mobile 0.64.0 the
 * default was testnet and was never written down, so such an install without a
 * saved network ran on testnet and stays there: its wallet, channels and keys
 * belong to it. The oldest versions wrote none of these, so a wallet counts too.
 */
const USED_BEFORE = ['ogmara.node_url', 'ogmara.known_nodes', 'ogmara.wallet_address', 'ogmara.wallet_source'];

export interface NetworkDeps {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  /** Whether this device holds no wallet. Throws when it can't tell. */
  noWallet(): Promise<boolean>;
}

/**
 * The saved network. When none was ever saved: testnet for an install that was
 * used before, mainnet for a new one; saved at once, because later the two can't
 * be told apart. A decision that could not be saved holds for this app run and
 * is saved with a later `read`, so the rows this run writes never turn a new
 * install into a used one. `read` throws when it can't tell.
 */
export function createNetworkChoice(d: NetworkDeps) {
  let unsaved: Network | null = null;
  let reading: Promise<Network> | null = null;

  async function look(): Promise<Network> {
    let network = unsaved;
    if (network === null) {
      const saved = await d.getItem(NETWORK_KEY);
      if (saved === 'mainnet' || saved === 'testnet') return saved;
      network = saved === null ? 'mainnet' : 'testnet'; // any other value read as testnet before 0.64.0
      for (const k of USED_BEFORE) {
        if (network === 'mainnet' && (await d.getItem(k)) !== null) network = 'testnet';
      }
      if (network === 'mainnet' && !(await d.noWallet())) network = 'testnet';
      unsaved = network;
    }
    try {
      await d.setItem(NETWORK_KEY, network);
      unsaved = null;
    } catch {
      /* kept in memory, tried again on the next read */
    }
    return network;
  }

  /** One look at a time. */
  function read(): Promise<Network> {
    reading ??= look().finally(() => { reading = null; });
    return reading;
  }

  return {
    read,
    /** Try again to save a decision that could not be saved. */
    settle: (): void => { if (unsaved !== null) void read().catch(() => {}); },
    /** The user's choice. */
    async save(network: Network): Promise<void> {
      await reading?.catch(() => {}); // a running look must not write over it
      unsaved = network; // and one that starts meanwhile writes the same
      await d.setItem(NETWORK_KEY, network);
      unsaved = null;
    },
  };
}

const asNetwork = (n: unknown): Network | null => (n === 'mainnet' || n === 'testnet' ? n : null);

/** Whether a node's `/health` names ANOTHER network than ours (an older node names none). */
export const isOtherNetwork = (reported: unknown, ours: Network): boolean => {
  const n = asNetwork(reported);
  return n !== null && n !== ours;
};

/** What each node URL last reported, for nodes that can't be reached now. */
export type NodeNetworks = Record<string, Network>;

export function parseNodeNetworks(raw: string | null): NodeNetworks {
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, Network] => asNetwork(e[1]) !== null));
  } catch {
    return {};
  }
}

/**
 * Drop the nodes of another network. `reported`: what the nodes that answered
 * named just now; the others are judged by their last report, and one that never
 * reported stays (it can't be told). `networks` = the record to keep, only for
 * the URLs in this list.
 */
export function nodesOfNetwork<N extends { url: string }>(
  nodes: readonly N[], reported: ReadonlyMap<string, unknown>, last: NodeNetworks, ours: Network,
): { nodes: N[]; networks: NodeNetworks } {
  const networks: NodeNetworks = {};
  for (const { url } of nodes) {
    const n = asNetwork(reported.get(url)) ?? last[url];
    if (n) networks[url] = n;
  }
  return { nodes: nodes.filter((n) => !isOtherNetwork(networks[n.url], ours)), networks };
}

/** Taps on the version in Settings that open the debug page, as on Android. */
export const DEBUG_TAPS = 10;
const TAP_GAP_MS = 1500;

/** Counts quick taps; returns true on the {@link DEBUG_TAPS}th in a row, then starts again. */
export function createTapCounter(now: () => number = Date.now): () => boolean {
  let count = 0;
  let last = 0;
  return () => {
    const t = now();
    count = t >= last && t - last <= TAP_GAP_MS ? count + 1 : 1;
    last = t;
    if (count < DEBUG_TAPS) return false;
    count = 0;
    return true;
  };
}
