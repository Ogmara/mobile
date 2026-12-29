/**
 * Privacy guard: photo metadata (place, time, device) must be removed before a
 * file is encrypted, because neither the node nor the SDK can do it afterwards.
 * The removal itself is tested in sdk-js (`mediaMetadata.test.ts`).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

test('encrypted uploads encrypt the cleaned bytes', () => {
  const src = read('./mediaCrypto.ts');
  assert.match(src, /const bytes = stripMediaMetadata\([^;]+;\s+const \{ cipher, key, nonce \} = await encryptFileInSteps\(bytes\);/);
  assert.equal(src.match(/encryptFile\w*\(/g)?.length, 1, 'a second encrypt call needs the same treatment');
});

// The picker's `base64` is empty for videos, so relying on it made every encrypted video fail (until 0.66.0).
test('encrypted uploads read the file itself, not the base64 text of the picker', () => {
  assert.match(read('./mediaCrypto.ts'), /stripMediaMetadata\(await readLocalFile\(file\.uri, file\.sizeHint, max\)\)/);
  for (const screen of ['ChannelMessagesScreen', 'DmConversationScreen']) {
    assert.doesNotMatch(read(`../screens/${screen}.tsx`), /asset\.base64|base64:/);
  }
});

// The reported size belongs to the original photo, not to the smaller copy that is sent.
test('screens leave the size check to the file that is sent', () => {
  for (const screen of ['ChannelMessagesScreen', 'DmConversationScreen', 'ComposePostScreen']) {
    assert.doesNotMatch(read(`../screens/${screen}.tsx`), /fileSize\)? >/);
  }
});

test('plain uploads send the cleaned bytes', () => {
  const src = read('./mediaUpload.ts');
  assert.match(src, /if \(!src\.fields\?\.encrypted\) bytes = stripMediaMetadata\(bytes\);\s+const \{ body, contentType \} = buildMultipart/);
});

// Decrypting a large file takes a while. After a logout its result must not reach the disk.
test('a load that outlives a logout writes nothing', () => {
  const src = read('./mediaCrypto.ts');
  assert.match(src, /if \(generation !== mine\) throw [^\n]+\n\s+const fileUri = putCachedMedia/);
  assert.match(src, /export function clearMediaCache\(\): void \{\n\s+generation\+\+;/);
});
