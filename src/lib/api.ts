/**
 * SDK client singleton + decentralized node discovery.
 *
 * There is NO hardcoded seed node. The bootstrap seed comes from on-chain SC
 * discovery (`discoverNodesViaSc` → getActiveNodes/getNodeMetadata on the Klever
 * KApp), unioned with peers advertised by the current node and the user's
 * previously-used nodes. `findBestNode()` finds the best-ping node; nodeSession.ts
 * decides which node the app uses. Mirrors desktop `src/lib/api.ts`.
 */

import {
  OgmaraClient,
  discoverAndPingNodes,
  discoverNodesViaSc,
  checkNodeIdentity,
  pingNode,
  validateNodeUrl,
  type NodeWithPing,
  type ScNetwork,
} from '@ogmara/sdk';
import { getSetting, setSetting } from './settings';
import { getKleverNetwork, getKnownKleverNetwork } from './klever';
import { isOtherNetwork, nodesOfNetwork, parseNodeNetworks } from './networkChoice';
import {
  FIRST_PING_TIMEOUT_MS, pingAgain, QUICK_LIMIT_MS, quickPick, rememberNodes, SEARCH_LIMIT_MS, SOURCE_LIMIT_MS,
  startCandidates, withLimit,
} from './nodeLatency';
import { savedAfter, savedForStart, type SavedNode } from './nodeSession';
import { pingOlderNodes, recentEndpoints } from './registryNodes';

let client: OgmaraClient | null = null;

/** Get or create the shared SDK client instance (no hardcoded default node). */
export async function getClient(): Promise<OgmaraClient> {
  if (client) return client;
  const nodeUrl = (await getSetting('nodeUrl')) || '';
  client = await newNodeClient(nodeUrl);
  return client;
}

/** Reset the client (e.g., when node URL changes). */
export function resetClient(): void {
  client = null;
}

/** The current node URL, or '' if none selected yet (fresh install before bootstrap). */
export async function getCurrentNodeUrl(): Promise<string> {
  return (await getSetting('nodeUrl')) || '';
}

/**
 * Network the cold-boot SC node discovery targets: the user's CONFIGURED
 * network (the explicit setting, 0.62.0). It is never taken from a node any
 * more — a node could otherwise steer discovery (and the post-quantum gate)
 * onto another network.
 */
async function discoveryNetwork(): Promise<ScNetwork> {
  return getKleverNetwork();
}

/** The URL each client was created for (for per-node records), by instance. */
const clientUrls = new WeakMap<OgmaraClient, string>();

/** The node URL `client` was created for by {@link newNodeClient}, or null. */
export function clientNodeUrl(client: OgmaraClient): string | null {
  return clientUrls.get(client) ?? null;
}

/**
 * A client for `nodeUrl` bound to the CONFIGURED network (`expectedNetwork`,
 * 0.62.0): a node reporting another network is refused before anything is
 * signed for it.
 */
export async function newNodeClient(nodeUrl: string, timeout = 15000): Promise<OgmaraClient> {
  const c = new OgmaraClient({ nodeUrl, timeout, expectedNetwork: await getKleverNetwork() });
  clientUrls.set(c, nodeUrl.replace(/\/+$/, ''));
  return c;
}

// ── Known-node memory (picker history) ─────────────────────────────────

/** URLs the user has successfully switched to in the past. */
export async function getKnownNodes(): Promise<string[]> {
  return urlList('knownNodes');
}

async function urlList(key: 'knownNodes' | 'fastNodes'): Promise<string[]> {
  const raw = await getSetting(key);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((u) => typeof u === 'string') : [];
  } catch {
    return [];
  }
}

/** Record a URL in the picker's known-node memory (idempotent). */
export async function recordKnownNode(url: string): Promise<void> {
  if (!url) return;
  const known = await getKnownNodes();
  if (known.includes(url)) return;
  known.push(url);
  await setSetting('knownNodes', JSON.stringify(known));
}

export async function removeKnownNode(url: string): Promise<void> {
  const known = await getKnownNodes();
  const next = known.filter((u) => u !== url);
  if (next.length !== known.length) await setSetting('knownNodes', JSON.stringify(next));
  // Removed by the user: it must not come back as a remembered node or favourite.
  const fast = await urlList('fastNodes');
  if (fast.includes(url)) await setSetting('fastNodes', JSON.stringify(fast.filter((u) => u !== url)));
  if ((await getSetting('favoriteNode')) === url) await setSetting('favoriteNode', '');
}

// ── Discovery ──────────────────────────────────────────────────────────

/**
 * Discover available nodes with ping times, sorted by latency. UNION of three
 * decentralized sources, deduped by hostname, current node first:
 *  1. `discoverAndPingNodes` — the current node + peers it advertises (skipped on a
 *     fresh install with no current node).
 *  2. `discoverNodesViaSc` — the ON-CHAIN registry (getActiveNodes → getNodeMetadata →
 *     derived HTTPS endpoint). The decentralized seed that replaced the dead hardcoded
 *     `DEFAULT_NODE_URL`. Best-effort: a Klever RPC hiccup just yields no SC seeds.
 *  3. known nodes — every URL the user has switched to before.
 *
 * Nodes of the other Klever network are left out (0.64.0): the known nodes outlive
 * a network change, and a node still connected from before advertises its own peers.
 *
 * `allowPrivateHosts` is enabled so a user can connect to their own L2 node on the LAN.
 */
export function getAvailableNodes(): Promise<NodeWithPing[]> {
  return withLimit(searchNodes(), SEARCH_LIMIT_MS, []);
}

async function searchNodes(): Promise<NodeWithPing[]> {
  const currentUrl = await getCurrentNodeUrl();
  const opts = { allowPrivateHosts: true };

  const [discovered, scNodes] = await Promise.all([
    currentAndPeers(currentUrl),
    withLimit(discoverNodesViaSc(await discoveryNetwork()), SOURCE_LIMIT_MS, []),
  ]);
  const discoveredUrls = new Set(discovered.map((n) => n.url));

  const nowSecs = Math.floor(Date.now() / 1000);
  const scUrls = recentEndpoints(scNodes, nowSecs);

  const extras: string[] = [];
  const pushExtra = (url: string) => {
    if (!url || discoveredUrls.has(url) || url === currentUrl || extras.includes(url)) return;
    extras.push(url);
  };
  for (const url of scUrls) pushExtra(url);
  for (const url of await getKnownNodes()) pushExtra(url);

  const ping = (url: string, timeoutMs = FIRST_PING_TIMEOUT_MS) => pingNode(url, timeoutMs, opts);
  const extraPings: NodeWithPing[] = await Promise.all(extras.map(async (url) => ({ url, ping: await ping(url) })));
  // No node that anchored lately answers: the older ones may still work.
  const older = await pingOlderNodes(scNodes, [...discovered, ...extraPings], ping, async (url) => {
    const h = await withLimit(new OgmaraClient({ nodeUrl: url, timeout: 5000 }).checkedHealth(), 6500, null);
    return h !== null && !isOtherNetwork(h.network, await getKleverNetwork());
  }, nowSecs);

  // Hostname-level dedup: keep the current URL, else the lowest ping per host.
  const merged = await onThisNetwork(
    [...discovered, ...extraPings, ...older], currentUrl, new Set([...extras, ...older.map((n) => n.url)]),
  );
  const byHost = new Map<string, NodeWithPing>();
  for (const n of await pingAgain(merged, ping)) {
    let host: string;
    try { host = new URL(n.url).hostname; } catch { host = n.url; }
    const existing = byHost.get(host);
    if (!existing) { byHost.set(host, n); continue; }
    if (n.url === currentUrl) { byHost.set(host, n); continue; }
    if (existing.url === currentUrl) continue;
    if (n.ping < existing.ping) byHost.set(host, n);
  }

  // Sort: reachable first, then by latency.
  const sorted = [...byHost.values()].sort((a, b) => {
    if (a.ping === Infinity && b.ping !== Infinity) return 1;
    if (a.ping !== Infinity && b.ping === Infinity) return -1;
    return a.ping - b.ping;
  });
  const found = sorted.filter((n) => n.ping !== Infinity).map((n) => n.url);
  if (found.length > 0) {
    await setSetting('fastNodes', JSON.stringify(rememberNodes(found, await urlList('fastNodes')))).catch(() => {});
  }
  return sorted;
}

/**
 * The fastest of the nodes remembered from earlier sessions, for a start that would
 * use `saved`. Null when the user chose `saved`, or when none answers in time.
 */
export async function rememberedNode(saved: string): Promise<string | null> {
  const network = await getKnownKleverNetwork();
  const urls = startCandidates(saved, await urlList('fastNodes'), await getKnownNodes())
    .filter((u) => validateNodeUrl(u, { allowPrivateHosts: true }));
  const ask = (limitMs: number) => async (url: string) => {
    const h = await new OgmaraClient({ nodeUrl: url, timeout: limitMs }).health();
    // Not remembered any longer when it names the ID of another node. Doesn't hold up
    // the start: nodeSession checks it before it is used. The favourite stays saved.
    if (h.node_id && h.network) {
      void checkNodeIdentity(url, h.node_id, h.network).then(async ({ status }) => {
        if (status !== 'mismatch') return;
        for (const key of ['knownNodes', 'fastNodes'] as const) {
          await setSetting(key, JSON.stringify((await urlList(key)).filter((u) => u !== url)));
        }
      }).catch(() => {});
    }
    return network !== null && !isOtherNetwork(h.network, network);
  };
  if ((await getSetting('nodePinned')) !== '1') return quickPick(urls, saved, ask(QUICK_LIMIT_MS));
  // The user's favourite gets longer, and wins whatever its latency. The others are
  // asked meanwhile, so a dead favourite costs one wait and not a search on top.
  const others = quickPick(urls.filter((u) => u !== saved), '', ask(QUICK_LIMIT_MS));
  return (await quickPick([saved], saved, ask(FIRST_PING_TIMEOUT_MS), FIRST_PING_TIMEOUT_MS)) ? null : others;
}

/** For the current node's peer list and the pings of its peers. */
const PEERS_LIMIT_MS = 12_000;

/**
 * The current node and the peers it lists. A dead one is asked only once: the SDK
 * would wait for its ping and then for its peer list.
 */
async function currentAndPeers(currentUrl: string): Promise<NodeWithPing[]> {
  if (!currentUrl) return [];
  const ping = await pingNode(currentUrl, FIRST_PING_TIMEOUT_MS, { allowPrivateHosts: true });
  const known = { url: currentUrl, ping };
  if (ping === Infinity) return [known];
  return withLimit<NodeWithPing[]>(discoverAndPingNodes(currentUrl, { allowPrivateHosts: true }), PEERS_LIMIT_MS, [known]);
}

/** Only the nodes of the configured network, by what their `/health` names now or named last. */
async function onThisNetwork(
  nodes: NodeWithPing[], currentUrl: string, ownSources: ReadonlySet<string>,
): Promise<NodeWithPing[]> {
  const network = await getKleverNetwork();
  const reported = new Map<string, unknown>();
  const urls = new Set(nodes.filter((n) => n.ping !== Infinity).map((n) => n.url));
  await Promise.all([...urls].map(async (url) => {
    const h = await withLimit(new OgmaraClient({ nodeUrl: url, timeout: 5000 }).health(), 5000, null);
    if (h) reported.set(url, h.network); // else it went away since the ping: its last report counts
  }));
  const last = parseNodeNetworks(await getSetting('nodeNetworks').catch(() => null));
  const r = nodesOfNetwork(nodes, reported, last, network);
  await setSetting('nodeNetworks', JSON.stringify(r.networks)).catch(() => {});
  if (!isOtherNetwork(r.networks[currentUrl], network)) return r.nodes;
  // The current node is on the other network, so the peers only it told us about are too.
  return r.nodes.filter((n) => n.ping !== Infinity || ownSources.has(n.url));
}

/**
 * The user's favourite when it answers, else the reachable node of the configured
 * network with the lowest ping (SC registry, peers, known nodes), or null. Nothing is saved here: nodeSession.ts decides.
 */
export async function findBestNode(): Promise<string | null> {
  const search = getAvailableNodes();
  const favorite = await missedFavorite('').catch(() => null);
  if (favorite) return favorite;
  const best = (await search)[0]; // already sorted by ping
  return best && best.ping !== Infinity ? best.url : null;
}

async function readSavedNode(): Promise<SavedNode> {
  return {
    url: await getCurrentNodeUrl(),
    pinned: (await getSetting('nodePinned')) === '1',
    favorite: (await getSetting('favoriteNode')) || '',
  };
}

async function writeSavedNode(n: SavedNode): Promise<void> {
  await setSetting('favoriteNode', n.favorite);
  await setSetting('nodeUrl', n.url);
  await setSetting('nodePinned', n.pinned ? '1' : '');
}

/**
 * The node to start with: the user's favourite, else the one used last; '' when
 * there is none or it last named another network. A favourite the app had to leave
 * is the saved node again from here on, as other modules read `nodeUrl`.
 */
export async function savedNodeUrl(): Promise<string> {
  const saved = await readSavedNode();
  const last = parseNodeNetworks(await getSetting('nodeNetworks').catch(() => null));
  const ours = await getKnownKleverNetwork();
  const start = savedForStart(saved, (u) => ours !== null && isOtherNetwork(last[u], ours));
  if (start.url && start.url !== saved.url) {
    await writeSavedNode(start).catch(() => {});
    resetClient();
  }
  return start.url;
}

/** The user's favourite when the app uses another node and it answers again, else null. */
export async function missedFavorite(url: string): Promise<string | null> {
  const s = await readSavedNode();
  const favorite = s.favorite || (s.pinned ? s.url : '');
  if (!favorite || favorite === url) return null;
  const h = await withLimit(
    new OgmaraClient({ nodeUrl: favorite, timeout: FIRST_PING_TIMEOUT_MS }).checkedHealth(), FIRST_PING_TIMEOUT_MS + 1500, null,
  );
  return h !== null && !isOtherNetwork(h.network, await getKleverNetwork()) ? favorite : null;
}

/**
 * Save the node in use ('' = none). Skipped while the network is not known: a
 * saved node marks an install as used before, which would turn a new install
 * into a testnet one for good (networkChoice.ts).
 */
export async function saveNode(url: string, pinned?: boolean): Promise<void> {
  resetClient();
  if ((await getKnownKleverNetwork()) === null) return;
  await writeSavedNode(savedAfter(await readSavedNode(), url, pinned));
  resetClient(); // again: one created meanwhile still has the old node
  await recordKnownNode(url);
}
