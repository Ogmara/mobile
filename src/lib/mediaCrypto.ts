/**
 * Encrypted media (P5, spec 04 §9) — mobile.
 *
 * Closes the mobile attachment gap: in an encrypted DM / private channel / public
 * encrypted channel, the FILE BYTES are encrypted with a fresh per-file key BEFORE
 * the IPFS upload, so the node only ever stores opaque ciphertext. The per-file key
 * + nonce ride inside the message ciphertext as a {@link MediaDescriptor}; only a
 * stripped `{ cid, size }` reaches the wire (handled by the SDK encrypted builders).
 *
 * Hermes/RN constraints (no `crypto.subtle`):
 * - Read file bytes from the picked asset's `uri`. ImagePicker's `base64` exists for
 *   photos only, never for videos.
 * - Encryption is pure JS (@noble) and slow on Hermes, so it runs in steps (`mediaCipher.ts`).
 * - Upload: the cipher bytes are posted as a hand-built multipart body with an
 *   `encrypted=1` field (`mediaUpload.ts` / `multipart.ts`; SDK 58's fetch rejects
 *   RN FormData parts).
 * - Render: fetch the ciphertext (retrying a 404/network error — a freshly-uploaded
 *   cross-node CID can take a few seconds to become fetchable), `decryptMedia`, and
 *   persist the plaintext to a TTL-bounded disk cache (`mediaDiskCache.ts`) so a cold
 *   app restart doesn't re-fetch/re-decrypt every attachment in a revisited
 *   conversation. Also cached in-memory for the current session (faster, and covers
 *   the case where disk write/read has some latency).
 */

import { encryptThumbnail, stripMediaMetadata, type MediaDescriptor } from '@ogmara/sdk';
import { getCryptoClient } from './cryptoEnv';
import { decryptMediaInSteps, encryptFileInSteps } from './mediaCipher';
import { nodeUploadLimit, readLocalFile, uploadMedia, type UploadClient } from './mediaUpload';
import { isVideo, videoPreview } from './videoPreview';
import { e2elog } from './e2eDebug';
import { getCachedMediaUri, putCachedMedia, clearDiskCache } from './mediaDiskCache';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
// Reverse lookup table (char code → 6-bit value) so the codecs stay O(n) on large files.
const B64_REV = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

/** Hermes-safe base64 → bytes (avoids relying on a working global `atob`). */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outLen = (clean.length / 4) * 3 - pad;
  const out = new Uint8Array(Math.max(0, outLen));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_REV[clean.charCodeAt(i)] & 0x3f;
    const c1 = B64_REV[clean.charCodeAt(i + 1)] & 0x3f;
    const cc2 = B64_REV[clean.charCodeAt(i + 2)];
    const cc3 = B64_REV[clean.charCodeAt(i + 3)];
    const c2 = cc2 < 0 ? 0 : cc2;
    const c3 = cc3 < 0 ? 0 : cc3;
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (o < outLen) out[o++] = (n >> 16) & 0xff;
    if (o < outLen) out[o++] = (n >> 8) & 0xff;
    if (o < outLen) out[o++] = n & 0xff;
  }
  return out;
}

/** Hermes-safe bytes → base64 (for `data:` render URIs). */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    out += B64[b0 >> 2];
    out += B64[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += i + 1 < len ? B64[((b1 & 0x0f) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < len ? B64[b2 & 0x3f] : '=';
  }
  return out;
}

/** A picked asset's bytes + metadata, normalized for encryption. */
export interface PickedFile {
  /** Local file from the picker. */
  uri: string;
  /** Size the picker reports, see `readLocalFile`. */
  sizeHint?: number;
  /** Real MIME (e.g. `image/png`) — hidden from the node once encrypted. */
  mime: string;
  /** Original filename — hidden from the node once encrypted. */
  name: string;
}

/**
 * Encrypt `file` with a fresh per-file key and upload the OPAQUE cipher to IPFS via
 * the node (`encrypted=1`). Returns a {@link MediaDescriptor} carrying the cid +
 * per-file key/nonce; pass it via `media` on an encrypted send.
 *
 * Throws if the file exceeds the node's limit, no signer-bound client
 * is available, or the upload fails.
 */
export async function encryptAndUploadFile(file: PickedFile): Promise<MediaDescriptor> {
  const client = getCryptoClient();
  if (!client) throw new Error('crypto client unavailable');

  // Private photo data (place, time, device) goes first: every recipient can
  // decrypt the file, and the node can't clean it.
  const max = await nodeUploadLimit(client as unknown as UploadClient);
  const bytes = stripMediaMetadata(await readLocalFile(file.uri, file.sizeHint, max));
  const { cipher, key, nonce } = await encryptFileInSteps(bytes);

  // Multipart body is built in JS (multipart.ts): Expo SDK 58's global fetch
  // rejects RN `{ uri, type, name }` FormData parts, and there is no on-disk
  // file for the cipher anyway. The filename is irrelevant for an encrypted
  // blob (the real name lives in the descriptor).
  const json = await uploadMedia(
    client as unknown as UploadClient,
    { bytes: cipher, mimeType: 'application/octet-stream', fileName: 'blob.bin', fields: { encrypted: '1' } },
  );
  if (!json?.cid) throw new Error('Upload returned no cid');

  const descriptor: MediaDescriptor = {
    cid: String(json.cid),
    size: bytes.length, // plaintext size (UI hint)
    mime: file.mime,
    name: file.name,
    key,
    nonce,
  };
  if (isVideo(file.mime)) {
    // Best effort: without it, receivers see the name only.
    try {
      const preview = await videoPreview(file.uri);
      if (preview) {
        const sealed = encryptThumbnail(preview, key);
        const up = await uploadMedia(client as unknown as UploadClient,
          { bytes: sealed.cipher, mimeType: 'application/octet-stream', fileName: 'blob.bin', fields: { encrypted: '1' } });
        if (up?.cid) {
          descriptor.tcid = String(up.cid);
          descriptor.tnonce = sealed.nonce;
        }
      }
    } catch (e) {
      e2elog('video preview not sent', { err: (e as Error)?.message });
    }
  }
  return descriptor;
}

/** The preview of `m` as an attachment of its own for `loadDecryptedMedia`, if it has one. */
export function previewOf(m: MediaDescriptor): MediaDescriptor | null {
  return m.tcid && m.tnonce ? { cid: m.tcid, size: 0, mime: 'image/jpeg', key: m.key, nonce: m.tnonce } : null;
}

/** A resolved encrypted attachment, ready for `<Image>` / a file chip. */
export interface DecryptedMedia {
  /** `data:<mime>;base64,...` (freshly decrypted) or `file://...` (served from
   *  the on-disk cache) URI of the DECRYPTED bytes. */
  uri: string;
  mime: string;
  name?: string;
}

// Cache by cid + full key/nonce fingerprint (NOT cid alone — a CID is an
// attacker-chooseable content-addressed pointer, so two messages could
// reference the same CID with different descriptor keys; a CID-only cache
// would let one context's plaintext leak into another's — see the matching
// comment in web/desktop's mediaCrypto.ts). Bounded LRU-ish in-memory; the
// disk cache (mediaDiskCache.ts) is unbounded but TTL-expiring.
const mediaCache = new Map<string, DecryptedMedia>();
const MAX_MEDIA_CACHE = 64;
/** Raised by `clearMediaCache`, so that running loads don't write after it. */
let generation = 0;
const inflight = new Map<string, Promise<DecryptedMedia | null>>();

function bytesToHex(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
  return s;
}

const keyTag = (m: MediaDescriptor): string =>
  `${m.cid}:${bytesToHex(m.key)}:${bytesToHex(m.nonce)}`;

// A freshly-uploaded cross-node CID can 404 for a few seconds while it
// propagates to the node the receiving client is talking to. Retry a
// 404/network error on a flat poll (mirrors the equivalent web/desktop fix)
// instead of failing permanently on the first attempt.
//
// Budget sized against the NODE's own worst case, not just typical bitswap
// latency: l2-node's cross-node media fallback (spec 03-l2-node §3.3.1) dials
// up to `peer_fallback_fanout` (default 3) candidates at 5s connect / 30s
// total each — up to ~90s server-side before it even reports a miss. A 45s
// client budget (2026-08) could give up before the node's own fallback had a
// realistic chance to land, forcing a manual reload/remount to try again
// (was reported live on desktop: an image failed here, then decoded fine
// after switching channels and back — same CID, same key, just needed more
// time). Also feeds the disk-cache TTL check no differently — a cache miss
// still goes through this same retry loop.
const MEDIA_FETCH_RETRY_MS = 5000;
const MEDIA_FETCH_MAX_WAIT_MS = 180000;

// The node's per-IP media limiter caps concurrent in-flight ciphertext GETs
// per client to 4 by default (l2-node `api/media_limiter.rs`). RN's fetch has
// no implicit per-origin concurrency cap the way a browser tab does, so a
// message list with many encrypted images/thumbnails can burst past the
// server's cap and get `429 too many concurrent media requests` back. Cap
// comfortably under the default so opening a heavy channel never trips it
// (found live on desktop, 2026-08 — same underlying client/server mismatch
// applies here; applying the same defensive cap for consistency).
const MAX_CONCURRENT_MEDIA_FETCHES = 3;
let activeMediaFetches = 0;
const mediaFetchWaiters: Array<() => void> = [];

function acquireMediaFetchSlot(): Promise<() => void> {
  return new Promise((resolve) => {
    const attempt = () => {
      if (activeMediaFetches < MAX_CONCURRENT_MEDIA_FETCHES) {
        activeMediaFetches++;
        resolve(() => {
          activeMediaFetches--;
          const next = mediaFetchWaiters.shift();
          if (next) next();
        });
      } else {
        mediaFetchWaiters.push(attempt);
      }
    };
    attempt();
  });
}

/** Parse a `Retry-After` header (seconds, per the node's 429 response) into
 *  ms, falling back to the flat retry interval if absent/malformed. */
function retryAfterMs(resp: Response): number {
  const header = resp.headers.get('retry-after');
  const secs = header ? Number(header) : NaN;
  return Number.isFinite(secs) && secs > 0 ? secs * 1000 : MEDIA_FETCH_RETRY_MS;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Fetch the ciphertext at `url`, retrying a 404, 429, or network error until
 *  it resolves or `MEDIA_FETCH_MAX_WAIT_MS` elapses. Other error statuses
 *  fail immediately (not transient). Concurrency is capped at
 *  `MAX_CONCURRENT_MEDIA_FETCHES` so a burst of attachments queues instead
 *  of self-triggering the node's per-IP rate limit. */
async function fetchCipherWithRetry(url: string): Promise<Uint8Array> {
  const start = Date.now();
  for (;;) {
    const release = await acquireMediaFetchSlot();
    let resp: Response;
    try {
      resp = await fetch(url);
    } catch (err) {
      release();
      if (Date.now() - start >= MEDIA_FETCH_MAX_WAIT_MS) throw err;
      await sleep(MEDIA_FETCH_RETRY_MS);
      continue;
    }
    if (resp.ok) {
      release();
      return new Uint8Array(await resp.arrayBuffer());
    }
    const retryable = resp.status === 404 || resp.status === 429;
    const remaining = MEDIA_FETCH_MAX_WAIT_MS - (Date.now() - start);
    release();
    if (!retryable || remaining <= 0) {
      throw new Error(`media fetch ${resp.status}`);
    }
    // Clamp to the remaining budget — a node-supplied `Retry-After` (429) is
    // untrusted input; without this an oversized value could stall this one
    // attachment well past the documented wait budget (audit finding, 2026-08).
    const wait = Math.min(resp.status === 429 ? retryAfterMs(resp) : MEDIA_FETCH_RETRY_MS, remaining);
    await sleep(wait);
  }
}

/**
 * Fetch the encrypted blob for `m.cid`, decrypt it, and return a URI of the
 * plaintext (disk-cached across app restarts, in-memory-cached for the
 * session). Returns `null` on fetch/decrypt failure (caller shows a
 * "🔒 encrypted attachment" fallback). `mediaBaseUrl` ends with `/api/v1/media/`.
 */
export async function loadDecryptedMedia(
  m: MediaDescriptor,
  mediaBaseUrl: string,
): Promise<DecryptedMedia | null> {
  const tag = keyTag(m);
  const cached = mediaCache.get(tag);
  if (cached) return cached;
  const pending = inflight.get(tag);
  if (pending) return pending;

  const mine = generation;
  const job = (async (): Promise<DecryptedMedia | null> => {
    try {
      const diskUri = getCachedMediaUri(tag);
      const result: DecryptedMedia = diskUri
        ? { uri: diskUri, mime: m.mime, name: m.name }
        : await (async () => {
            const buf = await fetchCipherWithRetry(`${mediaBaseUrl}${m.cid}`);
            const plain = await decryptMediaInSteps(buf, m.key, m.nonce);
            // Logged out or switched wallet meanwhile: leave nothing of the old one behind.
            if (generation !== mine) throw new Error('account changed');
            const fileUri = putCachedMedia(tag, plain);
            return { uri: fileUri, mime: m.mime, name: m.name };
          })();
      if (generation !== mine) return null;
      if (mediaCache.size >= MAX_MEDIA_CACHE) {
        const first = mediaCache.keys().next().value;
        if (first) mediaCache.delete(first);
      }
      mediaCache.set(tag, result);
      return result;
    } catch (e) {
      e2elog('media decrypt failed', { cid: m.cid, err: (e as Error)?.message });
      return null;
    } finally {
      if (generation === mine) inflight.delete(tag);
    }
  })();
  inflight.set(tag, job);
  return job;
}

/** Drop cached decrypted media, in-memory AND on disk (logout / wallet switch —
 *  a different identity shouldn't inherit another wallet's decrypted plaintext). */
export function clearMediaCache(): void {
  generation++;
  mediaCache.clear();
  inflight.clear();
  clearDiskCache();
}
