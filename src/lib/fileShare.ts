/**
 * fileShare — "download" for non-image attachments (PDFs, docs, etc.) on mobile.
 *
 * There's no Files-app write access without either `expo-media-library`
 * (images/video/audio only) or a native "save as" picker (SAF, more
 * involved). The pragmatic middle ground — and the one Android/iOS both
 * support out of the box — is writing the bytes to a cache file and handing
 * it to the native share sheet, where "Save to Files" / "Save to Drive" /
 * any other target is just one more tap.
 */
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { base64ToBytes } from './mediaCrypto';
import { sanitizeFilename } from './sanitize';

const KEEP_MS = 60 * 60 * 1000;

/**
 * Where files wait for the app they are shared with. Inside `media-cache`, because
 * that is wiped on logout and wallet switch (`clearDiskCache`), and they can be
 * decrypted. Files of earlier shares are removed after an hour.
 */
function shareDir(): Directory {
  const dir = new Directory(Paths.cache, 'media-cache', 'shared');
  if (!dir.exists) dir.create({ intermediates: true });
  for (const f of dir.list()) {
    try {
      if (f instanceof File && Date.now() - (f.info().modificationTime ?? Date.now()) > KEEP_MS) f.delete();
    } catch { /* best-effort */ }
  }
  return dir;
}

/** Write `uri` (a `data:`, `file:` or `http(s)` URL) to a cache file named
 *  `filename` (attacker-controlled — a peer's `MediaDescriptor.name`/attachment
 *  `filename` — sanitized before use as a path segment) and open the native
 *  share sheet on it. Swallows failures (bad fetch, sanitized-to-empty name,
 *  sharing unavailable) rather than rejecting, since callers fire this from a
 *  bare `onPress` with no `.catch`.
 *
 * The temp cache file is deliberately NOT deleted after sharing: `shareAsync`
 * typically resolves once the OS share sheet/Intent is dispatched, not once
 * the receiving app has finished reading the file — deleting immediately
 * would race a slower receiving app. It's cleaned up on the OS's normal
 * cache-eviction schedule instead. */
export async function shareFileFromUri(uri: string, filename: string, mimeType?: string): Promise<void> {
  try {
    const safeName = sanitizeFilename(filename);
    let localUri = uri;
    if (uri.startsWith('data:')) {
      const commaIdx = uri.indexOf(',');
      const bytes = base64ToBytes(uri.slice(commaIdx + 1));
      const file = new File(shareDir(), safeName);
      file.writeSync(bytes);
      localUri = file.uri;
    } else if (uri.startsWith('http')) {
      const resp = await fetch(uri);
      const bytes = new Uint8Array(await resp.arrayBuffer());
      const file = new File(shareDir(), safeName);
      file.writeSync(bytes);
      localUri = file.uri;
    } else {
      // A decrypted file is cached under a hash. Other apps need its name to open it.
      const file = new File(shareDir(), safeName);
      if (file.exists) file.delete();
      new File(uri).copySync(file);
      localUri = file.uri;
    }
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(localUri, mimeType ? { mimeType } : undefined);
    }
  } catch {
    // Best-effort — no UI feedback path from here (fire-and-forget onPress).
  }
}
