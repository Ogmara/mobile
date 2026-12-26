/**
 * Klever blockchain API client — fetches account balances and info.
 *
 * Uses the Klever API (api.testnet.klever.org or api.mainnet.klever.org)
 * to query on-chain data. URL is configurable via settings.
 *
 * Per memory: never hardcode URLs, always user-configured.
 * Default for a new install: mainnet (networkChoice.ts).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNetworkChoice } from './networkChoice';

export type KleverNetwork = 'testnet' | 'mainnet';

/** The one place for Klever's hosts; `api.klever.org` and `node.klever.org` do not exist. */
export const KLEVER_HOSTS: Record<KleverNetwork, { api: string; node: string }> = {
  testnet: { api: 'https://api.testnet.klever.org', node: 'https://node.testnet.klever.org' },
  mainnet: { api: 'https://api.mainnet.klever.org', node: 'https://node.mainnet.klever.org' },
};

const choice = createNetworkChoice({
  getItem: (k) => AsyncStorage.getItem(k),
  setItem: (k, v) => AsyncStorage.setItem(k, v),
  noWallet: async () => (await import('./vault')).vaultDefinitelyEmpty(),
});

/** The saved network, or null when the storage FAILED (not the same as "never set"). */
function readSavedNetwork(): Promise<KleverNetwork | null> {
  return choice.read().catch(() => null);
}

/** The saved Klever network (what the next app start will use). */
export async function getSavedKleverNetwork(): Promise<KleverNetwork> {
  return (await readSavedNetwork()) ?? 'testnet';
}

/**
 * This session's configured network, read once (mobile 0.62.0): a change in
 * Debug is saved and applies on the next start, so the client, socket, peers,
 * post-quantum gate and Klever API never mix two networks within one session
 * (its vault and key state belong to the network it started on).
 */
let sessionNetwork: Promise<KleverNetwork> | null = null;

/**
 * Get the Klever network this session runs on. Only a SUCCESSFUL read is
 * fixed for the session; a failed one answers testnet for that call and is
 * retried on the next (0.62.1).
 */
export function getKleverNetwork(): Promise<KleverNetwork> {
  if (sessionNetwork) {
    choice.settle();
    return sessionNetwork;
  }
  const p = readSavedNetwork().then((n) => {
    if (n === null) {
      if (sessionNetwork === p) sessionNetwork = null;
      return 'testnet' as const;
    }
    return n;
  });
  sessionNetwork = p;
  return p;
}

/**
 * {@link getKleverNetwork}, but null when the saved value could not be read
 * (never the testnet fallback): for state recorded per network, where a guess
 * would guard the wrong one.
 */
export async function getKnownKleverNetwork(): Promise<KleverNetwork | null> {
  const p = getKleverNetwork();
  const n = await p;
  return sessionNetwork === p ? n : null;
}

/** Save the Klever network (testnet or mainnet); it applies on the next app start. */
export async function setKleverNetwork(network: KleverNetwork): Promise<void> {
  await choice.save(network);
}

/** Get the Klever API base URL for the current network. */
export async function getKleverApiUrl(): Promise<string> {
  const network = await getKleverNetwork();
  return KLEVER_HOSTS[network].api;
}

/** A staking/freeze bucket for an asset. */
export interface StakeBucket {
  /** Bucket id (hex) — referenced by unfreeze/delegate/undelegate. */
  id: string;
  /** Frozen amount (atomic). */
  balance: number;
  /** Validator owner address this bucket is delegated to, or '' if undelegated. */
  delegation: string;
  /** Validator display name, if known. */
  validatorName?: string;
  /** 4294967295 (max u32) while still staked; a real epoch once unfrozen (withdrawable later). */
  unstakedEpoch: number;
}

/** Token balance entry from the Klever API. */
export interface TokenBalance {
  assetId: string;
  assetName?: string;
  balance: number;
  precision: number;
  frozenBalance?: number;
  unfrozenBalance?: number;
  buckets?: StakeBucket[];
  /** Whether this asset supports staking (account.assets[x].stakingType). */
  stakingType?: number;
}

/** Claimable rewards for an asset (from the allowance endpoint). */
export interface AssetRewards {
  /** Claimable staking/delegation rewards (atomic). */
  stakingRewards: number;
  /** Claimable allowance/KDA-pool rewards (atomic). */
  allowance: number;
}

/** A validator available for KLV delegation. */
export interface Validator {
  /** Owner address — the delegation target. */
  address: string;
  name: string;
  /** Commission in basis points (10000 = 100%). */
  commission: number;
  totalStake: number;
  canDelegate: boolean;
  logo?: string;
}

const STAKE_EPOCH_MAX = 4294967295;
/** True when a bucket is still actively staked (not yet unfrozen). */
export function isBucketStaked(b: StakeBucket): boolean {
  return b.unstakedEpoch >= STAKE_EPOCH_MAX;
}

/** Account data from the Klever API. */
export interface KleverAccount {
  address: string;
  balance: number;
  frozenBalance: number;
  assets: Record<string, TokenBalance>;
  nonce: number;
}

/**
 * The account's balances could not be loaded (timeout, HTTP error, a reply
 * without an account). Never shown as "no tokens" (mobile 0.62.0).
 */
export class AccountLoadError extends Error {
  constructor(reason: string) {
    super(`couldn't load account: ${reason}`);
    this.name = 'AccountLoadError';
  }
}

/**
 * Fetch account data (balances, nonce) from the Klever API.
 *
 * Endpoint: GET /v1.0/address/{address}
 * An address the chain has never seen (404 `not_found`) is a real, empty
 * account. Any other failure is retried once, then thrown as
 * {@link AccountLoadError} — a failed load is never an empty wallet.
 */
export async function fetchAccountData(address: string): Promise<KleverAccount> {
  try {
    return await fetchAccountDataOnce(address);
  } catch {
    return fetchAccountDataOnce(address);
  }
}

async function fetchAccountDataOnce(address: string): Promise<KleverAccount> {
  const apiUrl = await getKleverApiUrl();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  let resp: Response;
  let json: any;
  try {
    resp = await fetch(`${apiUrl}/v1.0/address/${address}`, {
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
    });
    json = await resp.json().catch(() => null);
  } catch (e) {
    throw new AccountLoadError(e instanceof Error && e.name === 'AbortError' ? 'timeout' : 'network');
  } finally {
    clearTimeout(timeoutId);
  }

  // Never on chain yet: no balances, which is the truth for a new account.
  if (resp.status === 404 && json?.code === 'not_found') {
    return { address, balance: 0, frozenBalance: 0, assets: {}, nonce: 0 };
  }
  if (!resp.ok) throw new AccountLoadError(`HTTP ${resp.status}`);

  const account = json?.data?.account;
  if (!account) throw new AccountLoadError('no account in reply');

  // Parse token balances
  const assets: Record<string, TokenBalance> = {};
  if (account.assets) {
    for (const [assetId, assetData] of Object.entries(account.assets)) {
      const data = assetData as Record<string, unknown>;
      const rawBuckets = Array.isArray(data.buckets) ? (data.buckets as Record<string, unknown>[]) : [];
      const buckets: StakeBucket[] = rawBuckets.map((b) => ({
        id: (b.id as string) || '',
        balance: (b.balance as number) || 0,
        delegation: (b.delegation as string) || '',
        validatorName: (b.validatorName as string) || undefined,
        unstakedEpoch: (b.unstakedEpoch as number) ?? STAKE_EPOCH_MAX,
      })).filter((b) => b.id);
      assets[assetId] = {
        assetId,
        assetName: (data.assetName as string) || assetId,
        balance: (data.balance as number) || 0,
        // Use the API's precision verbatim. NEVER default to 6: many KDAs use 0
        // (e.g. FLIPPY), and `|| 6` would both wrongly default AND turn a real 0
        // into 6, mis-scaling balances by 10^6. Absent → 0 (per project rule).
        precision: data.precision == null ? 0 : (Number.isFinite(Number(data.precision)) ? Number(data.precision) : 0),
        frozenBalance: (data.frozenBalance as number) || 0,
        unfrozenBalance: (data.unfrozenBalance as number) || 0,
        buckets,
        stakingType: (data.stakingType as number) || 0,
      };
    }
  }

  return {
    address: account.address || address,
    balance: account.balance || 0,
    frozenBalance: account.frozenBalance || 0,
    assets,
    nonce: account.nonce || 0,
  };
}

/** Asset metadata (logo + authoritative precision/ticker) from the Klever assets API. */
export interface AssetMeta {
  assetId: string;
  ticker: string;
  name: string;
  precision: number;
  /** Logo image URL, or '' if none. */
  logo: string;
}

const assetMetaCache: Record<string, AssetMeta | null> = {};

/** Fetch asset metadata (logo, precision, ticker) from `/v1.0/assets/{id}`. Cached;
 *  best-effort (returns null on failure). The Klever account endpoint carries no logo,
 *  and bitcoin.me only lists traded tokens, so this is the authoritative source for both
 *  a token's logo and its precision. */
export async function fetchAssetMeta(assetId: string): Promise<AssetMeta | null> {
  if (assetId in assetMetaCache) return assetMetaCache[assetId];
  try {
    const apiUrl = await getKleverApiUrl();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const resp = await fetch(`${apiUrl}/v1.0/assets/${encodeURIComponent(assetId)}`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!resp.ok) { assetMetaCache[assetId] = null; return null; }
    const a = (await resp.json())?.data?.asset ?? {};
    const meta: AssetMeta = {
      assetId,
      ticker: (a.ticker as string) || assetId.split('-')[0],
      name: (a.name as string) || assetId,
      precision: a.precision == null ? 0 : (Number.isFinite(Number(a.precision)) ? Number(a.precision) : 0),
      logo: (a.logo as string) || '',
    };
    assetMetaCache[assetId] = meta;
    return meta;
  } catch {
    assetMetaCache[assetId] = null;
    return null;
  }
}

/** Fetch claimable rewards for an asset (staking + allowance). Best-effort. */
export async function fetchAssetRewards(address: string, assetId: string): Promise<AssetRewards> {
  try {
    const apiUrl = await getKleverApiUrl();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const resp = await fetch(`${apiUrl}/v1.0/address/${address}/allowance?asset=${encodeURIComponent(assetId)}`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!resp.ok) return { stakingRewards: 0, allowance: 0 };
    const json = await resp.json();
    const r = json?.data?.result ?? {};
    return {
      stakingRewards: Number(r.stakingRewards) || 0,
      allowance: Number(r.allowance) || 0,
    };
  } catch {
    return { stakingRewards: 0, allowance: 0 };
  }
}

/** Fetch validators available for KLV delegation (delegatable, sorted by stake). Best-effort. */
export async function fetchValidators(): Promise<Validator[]> {
  try {
    const apiUrl = await getKleverApiUrl();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    const resp = await fetch(`${apiUrl}/v1.0/validator/list?limit=100`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!resp.ok) return [];
    const json = await resp.json();
    const list: Record<string, unknown>[] = json?.data?.validators ?? [];
    return list
      .map((v) => ({
        address: (v.ownerAddress as string) || '',
        name: (v.name as string) || ((v.ownerAddress as string) || '').slice(0, 14) + '…',
        commission: Number(v.commission) || 0,
        totalStake: Number(v.totalStake) || 0,
        canDelegate: v.canDelegate !== false,
        logo: (v.logo as string) || undefined,
      }))
      .filter((v) => v.address && v.canDelegate)
      .sort((a, b) => b.totalStake - a.totalStake);
  } catch {
    return [];
  }
}

/** Format a token amount with its precision using string-based decimal shifting. */
export function formatTokenAmount(amount: number, precision: number): string {
  if (precision === 0) return amount.toString();
  const str = amount.toString().padStart(precision + 1, '0');
  const intPart = str.slice(0, str.length - precision) || '0';
  const decPart = str.slice(str.length - precision);
  // Trim trailing zeros but keep at least 2 decimal places
  const trimmed = decPart.replace(/0+$/, '').padEnd(2, '0');
  return `${intPart}.${trimmed}`;
}
