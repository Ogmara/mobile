/**
 * The post-quantum wrap policy bound to the live client (rules: pqPolicy.ts;
 * mobile 0.62.0, mirrors web 0.88.0 `pqNode.ts`).
 *
 * `/health` is read per client (a node switch makes a new client) and per
 * CONFIGURED network (the explicit Klever network setting), and kept for
 * {@link STATE_TTL_MS}. A failed read is never cached and reads as
 * "unavailable" — nothing is wrapped then (fail closed).
 */
import { pqRequiredAt, verifyEncKeyKem, type DeviceEncKeyRecord, type OgmaraClient } from '@ogmara/sdk';
import { getCryptoClient } from './cryptoEnv';
import { getKleverNetwork } from './klever';
import { clientNodeUrl } from './api';
import { noteNodeVaultV2 } from './keyVaultV2Peers';
import {
  PqNodeMismatchError,
  PqNodeNeedsUpdateError,
  PqNodeUnavailableError,
  createKemVerdictCache,
  kemPubFromVerdict,
  nodePqStateOf,
  type NodePqState,
} from './pqPolicy';

const STATE_TTL_MS = 60_000;
const UNREACHABLE: NodePqState = { pqKem: false, vaultV2: false, activationMatches: false, reachable: false };

const cache = new WeakMap<OgmaraClient, { network: string; at: number; state: NodePqState }>();

/** The connected node's PQ capabilities, judged for the CONFIGURED network. */
export async function nodePqState(): Promise<NodePqState> {
  const client = getCryptoClient();
  if (!client) return UNREACHABLE;
  const network = await getKleverNetwork();
  const now = Date.now();
  const hit = cache.get(client);
  if (hit && hit.network === network && now - hit.at < STATE_TTL_MS) return hit.state;
  const health = await client.health().catch(() => null);
  const state = nodePqStateOf(health, network);
  if (health) {
    cache.set(client, { network, at: now, state });
    const url = clientNodeUrl(client);
    if (url && health.network === network) await noteNodeVaultV2(url, health).catch(() => undefined);
  }
  return state;
}

/** The gate for one wrap, decided NOW for the configured network. */
export interface WrapGate {
  /** No classic wrap may be built (activation reached on the configured network). */
  pqRequired: boolean;
  /** The node accepts hybrid wraps: wrap v2 to every device with a verified KEM key. */
  hybrid: boolean;
}

/**
 * The wrap gate on the connected node. Throws PqNodeUnavailableError (no
 * `/health`), PqNodeNeedsUpdateError (gate on, node without `pq_kem_v1`) or
 * PqNodeMismatchError (activation value differs): nothing is wrapped then.
 */
export async function wrapGate(): Promise<WrapGate> {
  const state = await nodePqState();
  if (!state.reachable) throw new PqNodeUnavailableError();
  const pqRequired = pqRequiredAt(await getKleverNetwork(), Date.now());
  if (pqRequired && !state.pqKem) throw new PqNodeNeedsUpdateError();
  if (!state.activationMatches) throw new PqNodeMismatchError();
  return { pqRequired, hybrid: state.pqKem };
}

// 2048 (default 512): a channel with more member devices than the memo holds
// would re-verify every row on every throttled cover pass (audit N6).
const kemVerdicts = createKemVerdictCache(verifyEncKeyKem, 2048);

/**
 * The verified X-Wing key of one directory row of `wallet`, or `undefined`
 * (no usable KEM key: classic while the gate is off, "needs update" after).
 */
export async function rowKemPub(row: DeviceEncKeyRecord, wallet: string, network: string): Promise<Uint8Array | undefined> {
  return kemPubFromVerdict(row, await kemVerdicts.get(row, wallet, network));
}

/** Account switch / sign-out: drop the memoized verdicts. */
export function clearPqCaches(): void {
  kemVerdicts.clear();
}
