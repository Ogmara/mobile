/**
 * Klever transaction builder — build, sign, and broadcast Klever
 * blockchain transactions directly from the mobile app.
 *
 * Ported from desktop/src/lib/klever.ts. Uses the vault's WalletSigner
 * for Ed25519 signing. No browser extension or K5 wallet needed.
 *
 * On-chain operations: user registration, channel creation, tipping,
 * token transfers, device delegation, governance voting, key rotation.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { addressToPubkey } from '@ogmara/sdk';
import { publicKeyArg } from './contractKeyArg';
import { activeKeySpelling, isUnrevokedDelegation, waitForTransaction } from './contractTx';
import { vaultGetSigner } from './vault';
import { getKleverNetwork, KLEVER_HOSTS } from './klever';
import { encodeTransferNote } from './transferNote';
import { findChannel, readChannelType, registerChannel } from './channelOnChain';
import { createTxGuard, type ChainTx } from './txGuard';
import i18n from '../i18n/init';
import type { KleverNetwork } from './klever';

// --- Network Configuration ---

const PROVIDERS = KLEVER_HOSTS;
type KleverProvider = (typeof KLEVER_HOSTS)[KleverNetwork];

/**
 * The canonical Ogmara KApp address per network, PINNED in the app.
 *
 * Never taken on the connected node's word. The node is user-chosen and anyone
 * may run one, so trusting it to name the contract lets a hostile operator
 * point `register` at a contract they control — and that call now carries a
 * real KLV payment, so the fee would go to them with no refund.
 */
const PINNED_CONTRACTS: Record<string, string> = {
  testnet: 'klv1qqqqqqqqqqqqqpgq0ja2j7xwz843ryfsk9vlz6xzsaak590h6pgq7nwr02',
  mainnet: 'klv1qqqqqqqqqqqqqpgq8c9yag9vuc2pe64fwvqsq9e8ul8w5zuglf5qfgh7z3',
};

/**
 * Resolve the pinned contract for the CURRENT network, every time it is
 * needed.
 *
 * Deliberately not a cached module variable. A cached value would (a) stay
 * empty for the whole session if the one `networkStats()` call that set it
 * happened to fail — disabling every on-chain action even though the correct
 * address is compiled in — and (b) go stale across a node switch, so a user
 * moving from a mainnet node to a testnet one could sign a payable call
 * against the wrong network's contract.
 */
async function resolveContractAddress(): Promise<string> {
  return PINNED_CONTRACTS[await getKleverNetwork()] || '';
}

/**
 * Record the contract address the connected node reports.
 *
 * ADVISORY ONLY: a mismatch against the pin for the node's network is refused.
 * The node does not get to choose where the user's money goes. Async because
 * the network itself is resolved asynchronously on mobile.
 */
export function setContractAddress(address: string): void {
  // Purely advisory now: the address actually used is always resolved from
  // the pin for the current network (see `resolveContractAddress`). This only
  // reports a node that disagrees, which is worth surfacing but must never
  // change where the user's money goes — nor disable on-chain actions when
  // the node is simply unreachable.
  if (!address) return;
  if (!Object.values(PINNED_CONTRACTS).includes(address)) {
    console.warn('[Klever SC] node reported a non-pinned contract address; ignoring it.');
  }
}

/** Ogmara's own Klever block explorer (kleverchain.org). */
const EXPLORER_BASE = 'https://kleverchain.org';

/** `&network=testnet` on testnet so deep links resolve to the right chain; '' on mainnet. */
async function explorerNetParam(): Promise<string> {
  return (await getKleverNetwork()) === 'testnet' ? '&network=testnet' : '';
}

/** Explorer base URL. */
export async function getExplorerUrl(): Promise<string> {
  return EXPLORER_BASE;
}

/** Deep link to inspect a transaction by hash. */
export async function getExplorerTxUrl(txHash: string): Promise<string> {
  return `${EXPLORER_BASE}/transactions?hash=${encodeURIComponent(txHash)}${await explorerNetParam()}`;
}

/** Deep link to an address's wallet/details page. */
export async function getExplorerAddressUrl(address: string): Promise<string> {
  return `${EXPLORER_BASE}/wallet?address=${encodeURIComponent(address)}${await explorerNetParam()}`;
}

/** Deep link to an address's staking overview. */
export async function getExplorerStakingUrl(address: string): Promise<string> {
  return `${EXPLORER_BASE}/staking?address=${encodeURIComponent(address)}${await explorerNetParam()}`;
}

/** Deep link to an address's transaction history & reconciliation. */
export async function getExplorerReconciliationUrl(address: string): Promise<string> {
  return `${EXPLORER_BASE}/reconciliation?address=${encodeURIComponent(address)}${await explorerNetParam()}`;
}

/** Deep link to a smart contract's invocation history. */
export async function getExplorerContractUrl(scAddress: string): Promise<string> {
  return `${EXPLORER_BASE}/contracts?address=${encodeURIComponent(scAddress)}${await explorerNetParam()}`;
}

// --- Helpers ---

const FETCH_TIMEOUT = 15_000;

function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  // Not cleared: it bounds reading the body too. Aborting a finished request does nothing.
  setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  return fetch(url, { ...init, signal: controller.signal });
}

/** Minimum 2 seconds between TX submissions. */
let lastTxTime = 0;
function checkTxRateLimit(): void {
  const now = Date.now();
  if (now - lastTxTime < 2000) {
    throw new Error('Please wait a moment before sending another transaction');
  }
  lastTxTime = now;
}

/** One transaction at a time: a second one would get the same nonce. */
let txInFlight = false;

function stringToHex(str: string): string {
  return Array.from(new TextEncoder().encode(str))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function numberToHex(n: number): string {
  if (n === 0) return '00';
  const hex = n.toString(16);
  return hex.length % 2 === 0 ? hex : '0' + hex;
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) throw new Error('Invalid hex string');
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

/** Parse Klever node error responses into user-friendly messages. */
export function parseKleverError(rawText: string, status: number): string {
  const lower = rawText.toLowerCase();

  if (lower.includes('insufficient') || lower.includes('balance') || lower.includes('not enough')) {
    return 'Insufficient KLV balance for this transaction';
  }
  if (lower.includes('nil address') || lower.includes('getexistingaccount') || status === 404) {
    return 'Account not found on-chain. Send KLV to this address first.';
  }
  if (lower.includes('nonce')) {
    return 'Nonce mismatch — try again in a few seconds';
  }
  if (lower.includes('signature')) {
    return 'Signature verification failed';
  }
  try {
    const parsed = JSON.parse(rawText);
    const msg = parsed?.error || parsed?.data?.error || parsed?.message;
    if (msg) return String(msg).slice(0, 200);
  } catch { /* not JSON */ }
  return rawText.slice(0, 200) || `Transaction failed (HTTP ${status})`;
}

// --- Nonce Tracking ---

const nonceCache: Record<string, { nonce: number; ts: number }> = {};

async function getAccountNonce(address: string, provider: KleverProvider): Promise<number> {
  const resp = await fetchWithTimeout(`${provider.api}/v1.0/address/${address}`);
  if (resp.status === 404) return 0;
  if (!resp.ok) throw new Error(`Failed to fetch nonce (HTTP ${resp.status})`);
  const rawBody = await resp.text();
  let data: any;
  try { data = JSON.parse(rawBody); } catch { data = null; }
  const apiNonce: number = data?.data?.account?.nonce ?? data?.data?.account?.Nonce ?? 0;

  const cached = nonceCache[address];
  if (cached && cached.ts > Date.now() - 30_000) {
    return Math.max(apiNonce, cached.nonce + 1);
  }
  return apiNonce;
}

function recordUsedNonce(address: string, nonce: number): void {
  nonceCache[address] = { nonce, ts: Date.now() };
}

// --- Core TX Builder ---

/** Looks a transaction up by hash; null only when the chain index says it does not have it. */
async function lookupTx(txHash: string): Promise<ChainTx | null> {
  const resp = await fetchWithTimeout(`${PROVIDERS[await getKleverNetwork()].api}/v1.0/transaction/${txHash}`);
  if (resp.status === 404) return null;
  const tx = resp.ok ? (await resp.json())?.data?.transaction : null;
  if (!tx) throw new Error(`transaction lookup failed (HTTP ${resp.status})`);
  return tx;
}

const txGuard = createTxGuard({
  lookup: lookupTx,
  unknownText: () => i18n.t('tx_unknown'),
  earlierText: () => i18n.t('tx_earlier_done'),
  store: AsyncStorage,
});

function requireSigner() {
  const signer = vaultGetSigner();
  if (!signer) throw new Error('Wallet not available — unlock your vault first');
  return signer;
}

/**
 * Build, sign, and broadcast a transaction via the Klever node API.
 *
 * Flow:
 * 1. POST contract payload to /transaction/send → get unsigned TX
 * 2. Get TX hash via /transaction/decode
 * 3. Ed25519 sign the hash bytes
 * 4. POST signed TX to /transaction/broadcast
 *
 * @returns Transaction hash
 */
export async function buildSignBroadcast(
  contracts: Array<{ type: number; payload: Record<string, unknown> }>,
  data?: string[],
): Promise<string> {
  if (txInFlight) throw new Error('A transaction is already in progress');
  checkTxRateLimit();
  txInFlight = true;
  try {
    return await broadcastImpl(contracts, data);
  } finally {
    txInFlight = false;
  }
}

async function broadcastImpl(
  contracts: Array<{ type: number; payload: Record<string, unknown> }>,
  data?: string[],
): Promise<string> {
  const signer = requireSigner();
  const network = await getKleverNetwork();
  const provider = PROVIDERS[network];

  // Step 1: Get unsigned TX
  const kleverContracts = contracts.map((c) => ({
    ...c.payload,
    contractType: c.type,
  }));
  const senderAddr = signer.walletAddress || signer.address;
  const guardKey = `${provider.api}|${senderAddr}`;
  const usedNonce = await txGuard.nonceFor(guardKey, () => getAccountNonce(senderAddr, provider));
  const sendBody: Record<string, unknown> = {
    type: contracts[0].type,
    sender: senderAddr,
    nonce: usedNonce,
    contracts: kleverContracts,
  };
  if (data && data.length > 0) {
    sendBody.data = data;
  }

  const sendResp = await fetchWithTimeout(`${provider.node}/transaction/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sendBody),
  });
  const sendText = await sendResp.text().catch(() => '');
  let sendData: any;
  try { sendData = JSON.parse(sendText); } catch { sendData = null; }

  const rawTx = sendData?.data?.result;
  // A refused call comes back as HTTP 400 WITH a transaction that has no fees.
  // Signing that one only hides the contract's reason behind a fee error.
  if (!sendResp.ok || (!rawTx?.RawData && !rawTx?.rawData)) {
    if (!sendResp.ok || sendData?.error) {
      // Only the reason: the transaction next to it contains words like "Nonce".
      const reason = sendData?.error ? JSON.stringify({ error: sendData.error }) : sendText;
      throw new Error(parseKleverError(reason, sendResp.status));
    }
    throw new Error('Node did not return a transaction to sign');
  }

  // Step 2: Get TX hash
  let txHash = sendData?.data?.txHash || '';
  if (!txHash) {
    const decodeResp = await fetchWithTimeout(`${provider.node}/transaction/decode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rawTx),
    });
    if (decodeResp.ok) {
      const decodeData = await decodeResp.json();
      txHash = decodeData?.data?.tx?.hash || '';
    }
  }
  if (!txHash) {
    throw new Error('Could not obtain TX hash for signing');
  }

  // Step 3: Sign with Ed25519
  const hashRawBytes = hexToBytes(txHash);
  const sigBytes = await signer.signRawHash(hashRawBytes);
  const sigBase64 = btoa(String.fromCharCode(...sigBytes));

  // Step 4: Broadcast
  rawTx.Signature = [sigBase64];
  // The answer can get lost although the transaction was accepted: see txGuard.ts.
  const broadcastHash = await txGuard.broadcast(
    guardKey,
    usedNonce,
    txHash,
    async () => {
      const resp = await fetchWithTimeout(`${provider.node}/transaction/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tx: rawTx }),
      });
      return { ok: resp.ok, status: resp.status, text: await resp.text() };
    },
    (text, status) => new Error(parseKleverError(text, status)),
  );

  // Track the nonce we used so consecutive TXs don't collide
  recordUsedNonce(senderAddr, usedNonce);
  return broadcastHash;
}

// --- Smart Contract Invocations ---

async function invokeContract(params: {
  functionName: string;
  args: string[];
  value?: number;
}): Promise<string> {
  // Always the pin for the network we are actually on — never a node-supplied
  // or cached value.
  const scAddress = await resolveContractAddress();
  if (!scAddress) {
    throw new Error('Smart contract address not configured');
  }
  const callData = [params.functionName, ...params.args].join('@');
  const payload: Record<string, unknown> = {
    scType: 0,
    address: scAddress,
    // MUST be a JSON number. The Klever node refuses a string at JSON decode
    // ("cannot unmarshal string into Go struct field
    // SmartContractRequest.callValue of type int64") — verified against live
    // testnet on BOTH the extension and direct-RPC signing paths. An empty
    // `{}` is correct when no value is attached, which is why this went
    // unnoticed: no payable SC call had ever shipped.
    callValue: params.value ? { KLV: params.value } : {},
  };
  return buildSignBroadcast(
    [{ type: 63, payload }],
    [btoa(callData)],
  );
}

// --- On-Chain Operations ---

/** Options for {@link registerUser}. */
export interface RegisterOptions {
  /**
   * On-chain registration fee in atomic units, read live from
   * `GET /api/v1/registration/info`. Never hard-code it — the fee is
   * node-governance controlled and changes with no app release.
   */
  feeAtomic?: number;
  /**
   * The node operator's wallet (`operator_address`), credited a share of the
   * fee. Omit when the node reports `null`; the contract then routes the whole
   * fee to the treasury.
   */
  viaNode?: string;
}

/**
 * Register ("verify") a wallet on the Ogmara smart contract.
 *
 * Costs the Klever network fee (~11 KLV) PLUS the on-chain registration fee,
 * if governance has set one.
 */
export async function registerUser(
  publicKeyHex: string,
  opts: RegisterOptions = {},
): Promise<string> {
  const args = [stringToHex(publicKeyHex)];
  // `via_node` is an OptionalValue tail argument, encoded by PRESENCE.
  // The SDK's decoder verifies the bech32 checksum, so a malformed operator
  // address fails here rather than silently crediting the wrong account.
  if (opts.viaNode) {
    args.push(
      Array.from(addressToPubkey(opts.viaNode))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join(''),
    );
  }
  return invokeContract({
    functionName: 'register',
    args,
    value: opts.feeAtomic || undefined,
  });
}

/** Asks a view of the contract with one argument. Network and contract are read once, at the start. */
async function contractView(): Promise<(funcName: string, argHex: string) => Promise<any>> {
  const provider = PROVIDERS[await getKleverNetwork()];
  const scAddress = await resolveContractAddress();
  return async (funcName: string, argHex: string) => {
    const resp = await fetchWithTimeout(`${provider.node}/vm/hex`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scAddress, funcName, args: [argHex] }),
    });
    return resp.json();
  };
}

/** Who registered a channel slug, for the form's live check; null = nobody. Throws without a clear answer. */
export async function lookupChannelSlug(slug: string, wallet: string): Promise<{ id: number; mine: boolean } | null> {
  const found = await findChannel(stringToHex(slug), await contractView());
  return found && { id: found.id, mine: found.creator === Array.from(addressToPubkey(wallet), (b) => b.toString(16).padStart(2, '0')).join('') };
}

export interface RegisteredChannel {
  id: number;
  /** Set when this wallet had registered the name before, and nothing was paid now. */
  registeredType?: 0 | 1;
}

/**
 * Register a public channel on chain (~4.8 KLV) and return its ID; null when
 * the account changed before anything was paid. See channelOnChain.ts.
 */
export async function registerChannelOnChain(
  slug: string,
  channelType: number,
  wallet: string,
  sameAccount: () => boolean,
  onWaiting: () => void,
): Promise<RegisteredChannel | null> {
  const view = await contractView();
  let paid = false;
  const id = await registerChannel({
    owner: Array.from(addressToPubkey(wallet), (b) => b.toString(16).padStart(2, '0')).join(''),
    find: () => findChannel(stringToHex(slug), view),
    sameAccount,
    create: () => {
      paid = true;
      return invokeContract({
        functionName: 'createChannel',
        args: [stringToHex(slug), numberToHex(channelType)],
      });
    },
    wait: waitForTxResult,
    takenText: () => i18n.t('channel_name_taken'),
    pendingText: () => i18n.t('channel_not_confirmed'),
    onWaiting,
  });
  if (id === null || paid) return id === null ? null : { id };
  return { id, registeredType: readChannelType(await view('getChannelInfo', numberToHex(id))) };
}

/** Send a KLV tip. Amount in atomic units. */
export async function sendTip(
  recipient: string,
  amount: number,
  note?: string,
): Promise<string> {
  const txData = note ? [encodeTransferNote(note)] : undefined;
  return buildSignBroadcast(
    [{ type: 0, payload: { receiver: recipient, amount, kda: 'KLV' } }],
    txData,
  );
}

/** Send a token transfer (KLV or KDA). Amount in atomic units. */
export async function sendTransfer(
  recipient: string,
  assetId: string,
  amount: number,
): Promise<string> {
  return buildSignBroadcast([{
    type: 0,
    payload: { receiver: recipient, amount, kda: assetId },
  }]);
}

// --- Staking / delegation / rewards (native Klever contracts) ---
// Contract types: Freeze=4, Unfreeze=5, Delegate=6, Undelegate=7, Withdraw=8, Claim=9.
// The node simulates on /transaction/send and rejects invalid payloads (see
// feedback_klever_tx_api). Amounts are atomic units; bucket ids are hex strings.

/** Freeze (stake) an amount of an asset → creates a bucket. */
export async function freezeAsset(assetId: string, amount: number): Promise<string> {
  return buildSignBroadcast([{ type: 4, payload: { amount, kda: assetId } }]);
}

/** Unfreeze (unstake) a bucket. Must be undelegated first. Funds become withdrawable after maturity. */
export async function unfreezeBucket(assetId: string, bucketId: string): Promise<string> {
  return buildSignBroadcast([{ type: 5, payload: { bucketID: bucketId, kda: assetId } }]);
}

/** Delegate a (KLV) bucket to a validator owner address.
 *  NOTE: the Klever API uses `receiver` for the address field (same as Transfer),
 *  not `toAddress` — passing `toAddress` yields "could not create reward address". */
export async function delegateBucket(bucketId: string, validatorAddress: string): Promise<string> {
  return buildSignBroadcast([{ type: 6, payload: { bucketID: bucketId, receiver: validatorAddress } }]);
}

/** Undelegate a bucket from its validator. */
export async function undelegateBucket(bucketId: string): Promise<string> {
  return buildSignBroadcast([{ type: 7, payload: { bucketID: bucketId } }]);
}

/** Withdraw matured unfrozen funds for an asset. */
export async function withdrawAsset(assetId: string): Promise<string> {
  return buildSignBroadcast([{ type: 8, payload: { kda: assetId } }]);
}

/** Claim staking/delegation rewards for an asset (claimType 0 = staking). */
export async function claimRewards(assetId: string): Promise<string> {
  return buildSignBroadcast([{ type: 9, payload: { claimType: 0, id: assetId } }]);
}

/** Whether `wallet` has an unrevoked on-chain delegation under exactly this spelling. */
async function hasUnrevokedDelegation(wallet: string, key: string): Promise<boolean> {
  const provider = PROVIDERS[await getKleverNetwork()];
  const walletHex = Array.from(addressToPubkey(wallet), (b) => b.toString(16).padStart(2, '0')).join('');
  const resp = await fetchWithTimeout(`${provider.node}/vm/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scAddress: await resolveContractAddress(),
      funcName: 'getDelegation',
      args: [walletHex, publicKeyArg(key)],
    }),
  });
  if (!resp.ok) throw new Error(`vm/query HTTP ${resp.status}`);
  const body = await resp.json();
  // "Delegation not found" is a contract error, without return data.
  return isUnrevokedDelegation(body?.data?.data?.returnData?.[0]);
}

/**
 * Revoke a device delegation, under the spelling the key was delegated with
 * (see `activeKeySpelling`).
 */
export async function revokeDevice(devicePubKeyHex: string): Promise<string> {
  const activeWallet = () => {
    const signer = requireSigner();
    return signer.walletAddress || signer.address;
  };
  const wallet = activeWallet();
  const key = await activeKeySpelling(devicePubKeyHex, (k) => hasUnrevokedDelegation(wallet, k));
  // The lookup takes a moment; never sign with an account switched to meanwhile.
  if (activeWallet() !== wallet) throw new Error('The active wallet changed; nothing was sent');
  return invokeContract({
    functionName: 'revokeDevice',
    args: [publicKeyArg(key)],
  });
}

/**
 * Wait for a transaction's on-chain result: `true` = succeeded, `false` = no
 * result yet after about 40 seconds. Throws with the reason if it failed.
 * A broadcast alone does not mean the contract accepted the call.
 */
export async function waitForTxResult(txHash: string): Promise<boolean> {
  const provider = PROVIDERS[await getKleverNetwork()];
  return waitForTransaction(async () => {
    const resp = await fetchWithTimeout(`${provider.api}/v1.0/transaction/${txHash}`);
    return resp.ok ? ((await resp.json())?.data?.transaction ?? null) : null;
  });
}

/** Vote on a governance proposal. */
export async function voteOnProposal(proposalId: number, support: boolean): Promise<string> {
  return invokeContract({
    functionName: 'vote',
    args: [numberToHex(proposalId), support ? '01' : '00'],
  });
}

/** Rotate the user's public key on-chain. */
export async function updatePublicKey(newPublicKeyHex: string): Promise<string> {
  return invokeContract({
    functionName: 'updatePublicKey',
    args: [publicKeyArg(newPublicKeyHex.toLowerCase())],
  });
}
