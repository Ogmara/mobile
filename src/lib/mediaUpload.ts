/**
 * Authenticated media upload (`POST /api/v1/media/upload`).
 *
 * Builds the multipart body in JS (see `multipart.ts`) because Expo SDK 58's
 * global fetch rejects React Native `{ uri, type, name }` FormData parts.
 */
import { File } from 'expo-file-system';
import { stripMediaMetadata } from '@ogmara/sdk';
import { buildMultipart } from './multipart';
import { FileTooLargeError, uploadLimit } from './uploadLimit';

/** Minimal client surface needed to sign the upload request. */
export interface UploadClient {
  authHeaders(method: string, path: string): Promise<Record<string, string>>;
  nodeUrl?: string;
}

/** What to upload: the bytes themselves, or a local `file://` uri to read them from. */
export interface UploadSource {
  /** Local file uri (e.g. from the image picker). Read fully into memory. */
  uri?: string;
  /** In-memory bytes (used for encrypted blobs that never exist on disk). */
  bytes?: Uint8Array;
  mimeType: string;
  fileName: string;
  /** Refuse anything larger, besides the node's own limit. Checked before the read when a size is known, and again on the bytes. */
  maxBytes?: number;
  /** The picker's reported size, used when the file system cannot report one (it returns 0 then). */
  sizeHint?: number;
  /** Extra text fields, e.g. `{ encrypted: '1' }`. */
  fields?: Record<string, string>;
}

/** Last known limit of each node, for when its `/health` does not answer. */
const lastLimit = new Map<string, number>();

/**
 * Largest file the node takes, as its owner set it. Asked for each upload: the
 * owner can change it, and the user can change the node.
 *
 * @throws Error `NODE_UNREACHABLE` when the node does not answer and never did.
 */
export async function nodeUploadLimit(client: UploadClient): Promise<number> {
  const url = client.nodeUrl || '';
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 5000);
  try {
    const resp = await fetch(`${url}/api/v1/health`, { signal: stop.signal });
    if (!resp.ok) throw new Error(`health ${resp.status}`);
    const max = uploadLimit(await resp.json());
    lastLimit.set(url, max);
    return max;
  } catch {
    // Not the limit of old nodes: the user would read a wrong number.
    const known = lastLimit.get(url);
    if (known === undefined) throw new Error('NODE_UNREACHABLE');
    return known;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Read a picked file into memory.
 *
 * `sizeHint` is what the picker reports. For photos that is the size of the original,
 * while `uri` is a smaller copy, so it only counts when the file system knows nothing.
 *
 * @throws FileTooLargeError before reading, if the size is known.
 */
export async function readLocalFile(uri: string, sizeHint: number | undefined, max: number): Promise<Uint8Array> {
  const file = new File(uri);
  // The file system reports 0 (never null) when it cannot tell the size.
  if ((file.size || sizeHint || 0) > max) throw new FileTooLargeError(max);
  const bytes = await file.bytes();
  if (bytes.length > max) throw new FileTooLargeError(max);
  return bytes;
}

/** The node's upload response. Callers still validate `cid` (a node may omit it). */
export interface UploadResult {
  cid: string;
  size: number;
  /** Present when the node generated a thumbnail. */
  thumbnail_cid?: string;
  [k: string]: unknown;
}

/**
 * Upload one file and return the node's JSON response.
 *
 * Photos and videos lose their private data (place, time, device) first, so the
 * returned `size` can be smaller than the picked file. Encrypted blobs were cleaned
 * before encryption (`encryptAndUploadFile`).
 *
 * @throws MediaMetadataError when a photo or video can't be cleaned; nothing is sent.
 * @throws FileTooLargeError when the file is over the node's limit or `maxBytes`, or the node says so.
 * @throws Error `Upload failed (<status>): <text>` on a non-2xx response.
 */
export async function uploadMedia(
  client: UploadClient,
  src: UploadSource,
  signed: boolean = true,
): Promise<UploadResult> {
  let bytes: Uint8Array;
  if (src.bytes) {
    bytes = src.bytes; // the caller checked the size before encrypting
  } else {
    if (!src.uri) throw new Error('nothing to upload');
    const max = Math.min(await nodeUploadLimit(client), src.maxBytes ?? Infinity);
    bytes = await readLocalFile(src.uri, src.sizeHint, max);
  }
  if (!src.fields?.encrypted) bytes = stripMediaMetadata(bytes);
  const { body, contentType } = buildMultipart([
    { name: 'file', filename: src.fileName, type: src.mimeType, bytes },
    ...Object.entries(src.fields ?? {}).map(([name, value]) => ({ name, value })),
  ]);
  const headers = signed ? await client.authHeaders('POST', '/api/v1/media/upload') : {};
  const resp = await fetch(`${client.nodeUrl || ''}/api/v1/media/upload`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': contentType },
    // Expo's fetch takes a Uint8Array body; the DOM lib's BodyInit type omits it.
    body: body as unknown as BodyInit,
  });
  // Usually the web server in front of the node, with a smaller limit than the node's.
  if (resp.status === 413) throw new FileTooLargeError();
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`Upload failed (${resp.status}): ${text.slice(0, 150)}`);
  }
  return (await resp.json()) as UploadResult;
}
