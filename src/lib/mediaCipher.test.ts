import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptFile, decryptMedia, aeadEncrypt, MEDIA_AAD } from '@ogmara/sdk';
import { encryptFileInSteps, decryptMediaInSteps } from './mediaCipher.ts';

const STEP = 32768;
const SIZES = [0, 1, 15, 16, 17, 63, 64, 65, STEP - 1, STEP, STEP + 1, 3 * STEP + 77, 1_000_003];

function bytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = (i * 31 + (i >> 8)) & 255;
  return b;
}

test('gives exactly the bytes of the SDK, both ways', async () => {
  for (const n of SIZES) {
    const plain = bytes(n);
    const mine = await encryptFileInSteps(plain);
    assert.deepEqual(mine.cipher, aeadEncrypt(mine.key, mine.nonce, plain, MEDIA_AAD), `encrypt ${n}`);
    assert.deepEqual(decryptMedia(mine.cipher, mine.key, mine.nonce), plain, `SDK reads ${n}`);
    const theirs = encryptFile(plain);
    assert.deepEqual(await decryptMediaInSteps(theirs.cipher, theirs.key, theirs.nonce), plain, `decrypt ${n}`);
    assert.deepEqual(plain, bytes(n), 'the input stays as it is');
  }
});

test('refuses changed files, wrong keys and stubs', async () => {
  const f = await encryptFileInSteps(bytes(STEP * 2 + 5));
  for (const at of [0, STEP, f.cipher.length - 17, f.cipher.length - 1]) {
    const bad = f.cipher.slice();
    bad[at] ^= 1;
    await assert.rejects(decryptMediaInSteps(bad, f.key, f.nonce), /invalid tag/);
  }
  await assert.rejects(decryptMediaInSteps(f.cipher.subarray(0, -1), f.key, f.nonce), /invalid tag/);
  await assert.rejects(decryptMediaInSteps(f.cipher, new Uint8Array(32), f.nonce), /invalid tag/);
  await assert.rejects(decryptMediaInSteps(new Uint8Array(15), f.key, f.nonce), /invalid/);
});

test('every file gets its own key and nonce', async () => {
  const [a, b] = [await encryptFileInSteps(bytes(10)), await encryptFileInSteps(bytes(10))];
  assert.notDeepEqual(a.key, b.key);
  assert.notDeepEqual(a.nonce, b.nonce);
});

test('other code gets its turn during a large file', async () => {
  let turns = 0;
  const timer = setInterval(() => { turns++; }, 1);
  const f = await encryptFileInSteps(bytes(20_000_000));
  await decryptMediaInSteps(f.cipher, f.key, f.nonce);
  clearInterval(timer);
  assert.ok(turns > 3, `${turns} turns`);
});
