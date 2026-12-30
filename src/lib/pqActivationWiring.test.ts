/**
 * Post-quantum activation rotation wiring (mobile 0.63.0, protocol §8.1.6):
 * a send rotates at once, the cover pass staggers, a DM never sends under a
 * pre-activation key. Source checks — the rules themselves are the SDK's
 * `keyPredatesPqActivation` / `pqRotationStaggerMs` (sdk-js 0.75.0 tests).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const cc = src('./channelCrypto.ts');
const dm = src('./dmCrypto.ts');

function fnBody(text: string, decl: string): string {
  const i = text.indexOf(decl);
  assert.ok(i >= 0, `missing ${decl}`);
  let depth = 0;
  // The body's brace ends the signature line (a return type may contain `{ … }`).
  for (let j = text.indexOf(' {\n', i) + 1; j < text.length; j++) {
    if (text[j] === '{') depth++;
    else if (text[j] === '}' && --depth === 0) return text.slice(i, j + 1);
  }
  return text.slice(i);
}

test('send: a pre-activation key on a rotating channel rotates to epoch + 1 before anything is returned', () => {
  const send = fnBody(cc, 'export async function ensureChannelKeyForSend');
  assert.match(send, /predatesPqActivation\(rot, network, keyStore\.info\(scopeHex, k\.epoch, k\.key\)\?\.pair\?\.keyTs\)[\s\S]*?rotateChannelKey\(channelId, ep \+ 1\)[\s\S]*?return 'rekeying';[\s\S]*?switch \(plan\.do\)/);
});

test('predicate: only rotating channels, only after the activation, judged by key_ts', () => {
  const pred = fnBody(cc, 'function predatesPqActivation');
  assert.match(pred, /if \(!rot \|\| !pqRequiredAt\(network, Date\.now\(\)\)\) return false;/);
  assert.match(pred, /keyPredatesPqActivation\(network, keyTs\)/);
});

test('cover: staggered rotation instead of covering; re-checked after the wait; timers cleared with the account', () => {
  assert.match(cc, /if \(predatesPqActivation\(rot, await getKleverNetwork\(\), pair\.keyTs\)\) \{\s*schedulePqRotation\(acct, channelId, scope\);\s*return;/);
  const sched = fnBody(cc, 'function schedulePqRotation');
  assert.match(sched, /pqRotationStaggerMs\(scope, acct\.account\)/);
  assert.match(sched, /predatesPqActivation\(rot, await getKleverNetwork\(\), keyTs\)\) await rotateChannelKey/);
  assert.match(fnBody(cc, 'export function clearChannelKeyCache'), /pqRotationTimers\.clear\(\)/);
});

test('DM: a pre-activation own key is never used for sending', () => {
  const send = fnBody(dm, 'export async function ensureConvKeyForSend');
  assert.match(send, /pqRequiredAt\(network, Date\.now\(\)\) && keyPredatesPqActivation\(network, keyTs\)[\s\S]*?return false;/);
});

test('dm: a fresh own epoch is never picked from a partial view (fail closed)', () => {
  const own = fnBody(dm, 'async function latestOwnEpoch');
  // Device list failure and any slot read failure abort the mint.
  assert.match(own, /catch \(e\) \{[\s\S]*?throw new Error\(/);
  assert.doesNotMatch(own, /catch \{\s*return/);
  // THIS device's slot is read raw (epoch counts even if it does not unwrap here).
  assert.match(own, /\[ctx\.deviceId\.toLowerCase\(\), \.\.\.devices\]/);
  assert.match(own, /withRetry\(\(\) => getClient\(\)\.getKeyEnvelope\(/);
  // The new epoch is above locally known own epochs too.
  const send = fnBody(dm, 'export async function ensureConvKeyForSend');
  assert.match(fnBody(dm, 'async function establishFresh'), /Math\.max\(mine, theirs, local, floor\) \+ 1/);
  assert.match(send, /typeof fetched === 'string' \? 0 : fetched\.epoch/);
  // The node's max over ALL own devices joins the max; only an old node (404) is skipped.
  assert.match(own, /\.concat\(ownMaxOnNode\(convIdHex\)\)/);
  const nodeMax = fnBody(dm, 'async function ownMaxOnNode');
  assert.match(nodeMax, /if \(e instanceof KeyMaxEpochUnsupportedError\) return 0;\s*throw e;/);
  // A device that already holds a key never adopts a node-served newer one.
  assert.match(send, /if \(!cached && typeof fetched !== 'string' && \(await usableForSend\(fetched\)\)\)/);
  // Send-key provenance (round-5 W1): only sendable keys are sent under or covered.
  assert.match(fnBody(dm, 'function cachedLatest'), /if \(sendOnly && !sendable\.has\(k\)\) continue;/);
  assert.match(send, /const cached = cachedLatest\(convIdHex, ctx\.wallet, true\);/);
  assert.match(send, /const fetched: FetchResult = cached \? 'missing' : await fetchConvKey\(/);
  assert.match(send, /usableForSend\(fetched\)\)\) \{\s*if \(ctxCurrent\(ctx\)\) sendable\.add\(/);
  assert.match(fnBody(dm, 'export async function coverPeerDevices'), /cachedLatest\(convIdHex, ctx\.wallet, true\)/);
  // A fetch never replaces a sendable key's bytes; a minted key becomes sendable only after the read-back.
  const fetchFn = fnBody(dm, 'async function fetchConvKeyUncached(');
  assert.match(fetchFn, /heldSend && !bytesEq\(heldSend, key\)[\s\S]*?return \{ key: heldSend, epoch: ep \};[\s\S]*?cacheConvKey\(/);
  assert.match(fnBody(dm, 'async function establishMyKey'), /const confirmed = await fetchConvKey(Uncached)?\([^\n]*\n[^\n]*\n\s*if \(ctxCurrent\(ctx\)\) sendable\.add\(/);
  // Round 6: a held send key at the minted epoch wins over ours (FWW winner adopted
  // concurrently); the read-back only adopts the epoch it asked for; fetches refuse
  // another or an unsafe epoch; the incoming-DM cover never fetches a key to wrap.
  const est = fnBody(dm, 'async function establishMyKey');
  assert.match(est, /if \(heldSend\) \{\s*convKey\.fill\(0\);[\s\S]*?return \{ key: heldSend, epoch \};\s*\}\s*if \(convKeys\.has\(/);
  assert.match(est, /confirmed\.epoch === epoch && !bytesEq\(confirmed\.key, convKey\)/);
  assert.match(fnBody(dm, 'async function fetchConvKeyUncached('), /!Number\.isSafeInteger\(ep\) \|\| ep <= 0 \|\| ep > MAX_DM_EPOCH \|\| env\.epoch !== ep \|\| \(epoch !== undefined && ep !== epoch\)\) \{\s*[^\n]*\n\s*return 'corrupt';/);
  assert.doesNotMatch(fnBody(dm, 'export async function coverPeerDevices'), /fetchConvKey/);
  // Round 7: pin the exact guards (neutered conditions must fail).
  assert.match(est, /const heldSend = sendable\.has\(cacheKey\(convIdHex, epoch, ctx\.wallet\)\) \? convKeys\.get\(cacheKey\(convIdHex, epoch, ctx\.wallet\)\)/);
  assert.doesNotMatch(fnBody(dm, 'export async function coverPeerDevices'), /cachedLatest\(convIdHex, ctx\.wallet\)/);
  assert.match(est, /await fetchConvKeyUncached\(ctx, conversationId, convIdHex, ctx\.wallet, epoch\)/);
  // Round 8: a fresh epoch is above EVERY own key held (decrypt-only too), in send and re-key.
  assert.match(fnBody(dm, 'async function establishFresh'), /const local = cachedLatest\(convIdHex, ctx\.wallet\)\?\.epoch \?\? 0;/);
  // Round 10: exact ceiling, exact start guard, cachedLatest bound.
  assert.match(dm, /const MAX_DM_EPOCH = 2 \*\* 32;/);
  assert.match(est, /const heldAtStart = convKeys\.get\(cacheKey\(convIdHex, epoch, ctx\.wallet\)\);\s*if \(heldAtStart\) \{\s*if \(sendable\.has\(cacheKey\(convIdHex, epoch, ctx\.wallet\)\)\) return \{ key: heldAtStart, epoch \};\s*throw new Error\('DM epoch already held locally — retry'\);/);
  assert.match(fnBody(dm, 'function cachedLatest'), /epoch <= 0 \|\| epoch > MAX_DM_EPOCH\) continue;/);
  // The unused re-key export is gone (it bypassed the establish dedupe).
  assert.doesNotMatch(dm, /reKeyConversation/);
  // Round 9: epoch ceiling and never minting over a key held at that epoch.
  assert.match(est, /epoch > MAX_DM_EPOCH\) \{\s*throw new Error\('DM epoch space exhausted'\);[\s\S]*?const heldAtStart = convKeys\.get\([\s\S]*?throw new Error\('DM epoch already held locally — retry'\);[\s\S]*?const targets = await getConvTargets/);
  assert.match(est, /return \{ key: heldSend, epoch \};\s*\}\s*if \(convKeys\.has\(cacheKey\(convIdHex, epoch, ctx\.wallet\)\)\) \{\s*[^\n]*\n\s*convKey\.fill\(0\);\s*throw new Error\('DM epoch already held locally — retry'\);\s*\}\s*cacheConvKey\(/);
  assert.match(fetchFn, /ep <= 0 \|\| ep > MAX_DM_EPOCH \|\| env\.epoch !== ep/);
  assert.match(fnBody(dm, 'function cachedLatest'), /if \(!Number\.isSafeInteger\(epoch\) \|\| epoch <= 0 \|\| epoch > MAX_DM_EPOCH\) continue;/);
  // Round 11: the send's establish clears only its own dedupe entry.
  assert.match(send, /if \(establishing\.get\(convIdHex\) === started\) establishing\.delete\(convIdHex\);/);
  assert.doesNotMatch(dm, /\.finally\(\(\) => establishing\.delete\(convIdHex\)\)/);
  // Vault-restored keys stay decrypt-only.
  assert.doesNotMatch(fnBody(dm, 'export function importConvKeysFromVault'), /sendable/);
});
