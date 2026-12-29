/**
 * `encryptFile` / `decryptMedia` of the SDK, in short steps.
 *
 * The encryption runs in JavaScript and takes about half a second per MB on a
 * phone. The SDK does it in one go, and the app would not react meanwhile. These
 * give the same bytes (XChaCha20-Poly1305 with the SDK's `MEDIA_AAD`, spec 04 §9.1),
 * but let the app breathe every few milliseconds.
 */
import { xchacha20 } from '@noble/ciphers/chacha.js';
import { poly1305 } from '@noble/ciphers/_poly1305.js';
import { equalBytes } from '@noble/ciphers/utils.js';
import { MEDIA_AAD, randomFileKey, type EncryptedFile } from '@ogmara/sdk';

const TAG = 16;
const BLOCK = 64;
/** Bytes per step, a multiple of the cipher's block size. */
const STEP = 512 * BLOCK;
/** Longest stretch of work before other code gets a turn. */
const MAX_BUSY_MS = 12;

/** Waits for other code, if this one has run long enough. */
function breather(): () => Promise<void> {
  let since = Date.now();
  return async () => {
    if (Date.now() - since < MAX_BUSY_MS) return;
    await new Promise<void>((r) => setTimeout(r, 0));
    since = Date.now();
  };
}

/** XOR `data` with the key stream, from block 1 on (block 0 is the key of the tag). */
async function xor(key: Uint8Array, nonce: Uint8Array, data: Uint8Array, out: Uint8Array, pause: () => Promise<void>) {
  for (let at = 0; at < data.length; at += STEP) {
    const end = Math.min(at + STEP, data.length);
    xchacha20(key, nonce, data.subarray(at, end), out.subarray(at, end), 1 + at / BLOCK);
    await pause();
  }
}

/** The Poly1305 tag over `MEDIA_AAD` and the ciphertext (RFC 8439 §2.8). */
async function tagOf(key: Uint8Array, nonce: Uint8Array, cipher: Uint8Array, pause: () => Promise<void>) {
  const tagKey = xchacha20(key, nonce, new Uint8Array(32));
  const mac = poly1305.create(tagKey);
  const pad = (n: number) => { if (n % 16) mac.update(new Uint8Array(16 - (n % 16))); };
  mac.update(MEDIA_AAD);
  pad(MEDIA_AAD.length);
  for (let at = 0; at < cipher.length; at += STEP) {
    mac.update(cipher.subarray(at, at + STEP));
    await pause();
  }
  pad(cipher.length);
  const lengths = new DataView(new ArrayBuffer(16));
  lengths.setUint32(0, MEDIA_AAD.length, true);
  lengths.setUint32(8, cipher.length, true); // the upper halves stay 0: files are far below 4 GiB
  mac.update(new Uint8Array(lengths.buffer));
  const tag = mac.digest();
  tagKey.fill(0);
  return tag;
}

/** Like the SDK's `encryptFile`: fresh key and nonce, returns `ciphertext || tag`. */
export async function encryptFileInSteps(plain: Uint8Array): Promise<EncryptedFile> {
  const key = randomFileKey(); // throws without a secure random source
  const nonce = crypto.getRandomValues(new Uint8Array(24));
  const pause = breather();
  const out = new Uint8Array(plain.length + TAG);
  const cipher = out.subarray(0, plain.length);
  await xor(key, nonce, plain, cipher, pause);
  out.set(await tagOf(key, nonce, cipher, pause), plain.length);
  return { cipher: out, key, nonce };
}

/** Like the SDK's `decryptMedia`. Throws, before decrypting anything, when the file was changed. */
export async function decryptMediaInSteps(
  file: Uint8Array, key: Uint8Array, nonce: Uint8Array,
): Promise<Uint8Array> {
  if (key.length !== 32 || nonce.length !== 24 || file.length < TAG) throw new Error('invalid encrypted file');
  const pause = breather();
  const cipher = file.subarray(0, file.length - TAG);
  if (!equalBytes(file.subarray(file.length - TAG), await tagOf(key, nonce, cipher, pause))) {
    throw new Error('invalid tag');
  }
  const plain = new Uint8Array(cipher.length);
  await xor(key, nonce, cipher, plain, pause);
  return plain;
}
