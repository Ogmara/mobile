/**
 * Vault v2 first-mint confirmation on OTHER nodes (mobile 0.62.0, mirrors web
 * 0.88.0 `keyVaultV2Peers.ts`; clients §8.5.1 "Confirmation", D34).
 *
 * `n` = how many other nodes in the user's node history last reported
 * `key_vault_v2` in `/health` ON THE CONFIGURED NETWORK (persisted per network
 * and URL in `kv2Nodes`, a node of the other network never counts; one that
 * can't be reached now still counts and answers nothing). Only the user's
 * known-node history is asked (never node-advertised URLs), on the
 * CONFIGURED network, at most {@link MAX_PEERS}. Only a 404 whose body
 * carries `dm_sync_head` confirms; a 200 is a vault to adopt (or block on).
 */
import { OgmaraClient, type Health, type KeyVaultV2Response, type WalletSigner } from '@ogmara/sdk';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCurrentNodeUrl, getKnownNodes } from './api';
import { getSigner } from './cryptoEnv';
import { getKleverNetwork } from './klever';
import type { PeerAnswer } from './keyVaultV2Core';
import { lookOfFailure, surveyKv2Nodes } from './kv2Survey';
import { noteKv2Node } from './vaultMarkers';

const KV2_NODES_KEY = 'ogmara.kv2Nodes';
const MAX_PEERS = 3;
const PEER_TIMEOUT_MS = 10_000;
/** Body cap for a peer's v2 answer: a 2 MiB vault as a JSON byte array, plus the header. */
const PEER_V2_BODY_MAX_BYTES = 10 * 1024 * 1024;

const norm = (u: string) => u.replace(/\/+$/, '').toLowerCase();
const hostOf = (u: string): string => {
  try {
    return new URL(u).host.toLowerCase();
  } catch {
    return u;
  }
};

/**
 * The recorded `key_vault_v2` nodes. A failed READ throws (auditor W-A): as
 * "empty" it would be written back over the record (losing every other node)
 * and lower the D34 confirmation count `n`, possibly to 0. Only an absent or
 * unparseable value reads as empty.
 */
async function readKv2(): Promise<Record<string, number>> {
  const raw = await AsyncStorage.getItem(KV2_NODES_KEY);
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, number> = {};
    for (const [k, t] of Object.entries(v as Record<string, unknown>)) if (typeof t === 'number') out[k] = t;
    return out;
  } catch {
    return {};
  }
}

/**
 * Serialises the read-modify-write below: AsyncStorage is async, and
 * `confirmV2AbsentOnPeers` notes several nodes at once — unserialised, the
 * last write wins and drops the others, which lowers the D34 confirmation
 * count `n` (audit W1).
 */
let kv2Chain: Promise<void> = Promise.resolve();

/** Record what `url`'s `/health` said about `key_vault_v2` (install-scoped). */
export function noteNodeVaultV2(url: string, health: Pick<Health, 'features' | 'network'> | null): Promise<void> {
  const run = kv2Chain.then(() => noteNodeVaultV2Now(url, health));
  kv2Chain = run.catch(() => undefined);
  return run;
}

async function noteNodeVaultV2Now(url: string, health: Pick<Health, 'features' | 'network'> | null): Promise<void> {
  if (!url || !health) return;
  const has = Array.isArray(health.features) && health.features.includes('key_vault_v2');
  const next = noteKv2Node(await readKv2(), norm(url), health.network, has, Date.now());
  if (next) await AsyncStorage.setItem(KV2_NODES_KEY, JSON.stringify(next));
}

/**
 * A signer-bound client for a PEER node (read / single publish only):
 * `expectedNetwork` = the configured network; the shared signer's network
 * resolver stays the home client's (see channelCrypto `peersFor`); a
 * proof-of-work challenge fails the call instead of grinding on the JS thread.
 */
export async function peerClient(url: string, signer: WalletSigner): Promise<OgmaraClient> {
  const c = new OgmaraClient({ nodeUrl: url, timeout: PEER_TIMEOUT_MS, expectedNetwork: await getKleverNetwork() });
  const prevProvider = signer.networkProvider;
  c.withSigner(signer);
  signer.networkProvider = prevProvider;
  (c as unknown as { ensurePowSolved: () => Promise<never> }).ensurePowSolved = async () => {
    throw new Error('peer proof-of-work not solved');
  };
  return c;
}

/**
 * The other known nodes (history only, the current node excluded), one per
 * host. The first-mint survey passes `norm`: it needs every URL (the first one
 * of a host may be dead) and tells nodes apart by their `node_id`.
 */
export async function otherKnownNodes(key: (u: string) => string = hostOf): Promise<string[]> {
  const home = key(await getCurrentNodeUrl());
  const seen = new Set<string>([home]);
  const out: string[] = [];
  for (const u of await getKnownNodes()) {
    const h = key(u);
    if (seen.has(h) || !/^https?:\/\//i.test(u)) continue;
    seen.add(h);
    out.push(u.replace(/\/+$/, ''));
  }
  return out;
}

/** One authenticated v2 read on a peer, classified (capped body; any failure = no confirmation). */
async function askPeer(url: string, signer: WalletSigner): Promise<PeerAnswer> {
  try {
    const c = await peerClient(url, signer);
    const path = '/api/v1/key-vault-v2';
    const headers = await c.authHeaders('GET', path);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), PEER_TIMEOUT_MS);
    let resp: Response;
    let text: string;
    try {
      resp = await fetch(`${url}${path}`, { headers: { ...headers }, redirect: 'error', signal: ctl.signal });
      const len = Number(resp.headers.get('content-length') ?? '0');
      if (len > PEER_V2_BODY_MAX_BYTES) return { kind: 'deny' };
      text = await resp.text();
    } finally {
      clearTimeout(timer);
    }
    if (text.length > PEER_V2_BODY_MAX_BYTES) return { kind: 'deny' };
    const body = JSON.parse(text) as unknown;
    if (!body || typeof body !== 'object') return { kind: 'deny' };
    if (resp.status === 404) {
      const b = body as { error?: unknown; dm_sync_head?: unknown };
      return b.error === 'not_found' && 'dm_sync_head' in b ? { kind: 'confirm' } : { kind: 'deny' };
    }
    if (resp.status === 200) return { kind: 'vault', vault: body as KeyVaultV2Response };
    return { kind: 'deny' };
  } catch {
    return { kind: 'deny' };
  }
}

/**
 * The D34 confirmation: refresh the feature record of the other known
 * nodes, then ask up to {@link MAX_PEERS} (plus as many second URLs) of those that reported `key_vault_v2`.
 */
export async function confirmV2AbsentOnPeers(): Promise<{ n: number; answers: PeerAnswer[] }> {
  const signer = getSigner();
  return surveyKv2Nodes<PeerAnswer>(await otherKnownNodes(norm), MAX_PEERS, {
    network: await getKleverNetwork(),
    norm,
    record: readKv2,
    homeId: async () => (await new OgmaraClient({ nodeUrl: await getCurrentNodeUrl(), timeout: PEER_TIMEOUT_MS }).health()).node_id ?? null,
    look: async (u) => {
      let h: Health;
      try {
        h = await new OgmaraClient({ nodeUrl: u, timeout: PEER_TIMEOUT_MS }).health();
      } catch (e) {
        return lookOfFailure(e);
      }
      try {
        await noteNodeVaultV2(u, h);
        return { id: h.node_id ?? null };
      } catch {
        return 'unknown'; // it answered but could not be recorded (storage full)
      }
    },
    ask: async (u) => (signer ? askPeer(u, signer) : { kind: 'deny' }),
  });
}
