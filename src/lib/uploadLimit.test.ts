import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FileTooLargeError, uploadLimit } from './uploadLimit.ts';
import { uploadErrorText } from './uploadError.ts';

const MIB = 1024 * 1024;

test('the limit of the node owner counts, up to what the app can handle', () => {
  assert.equal(uploadLimit({ max_upload_bytes: 50 * MIB }), 50 * MIB - 16);
  assert.equal(uploadLimit({ max_upload_bytes: 5 * MIB }), 5 * MIB - 16);
  assert.equal(uploadLimit({ max_upload_bytes: 1024 * MIB }), 64 * MIB);
  assert.equal(uploadLimit({ max_upload_bytes: 0 }), 0);
});

test('nodes that do not publish a limit take 10 MiB per request', () => {
  for (const h of [null, undefined, {}, { max_upload_bytes: null }, { max_upload_bytes: '50' }, { max_upload_bytes: -1 }, { max_upload_bytes: NaN }]) {
    assert.equal(uploadLimit(h), 10 * MIB - 16 * 1024);
  }
});

test('the message names the limit', () => {
  const t = (key: string, v?: Record<string, unknown>) => (v ? `${key} ${v.max}` : key);
  assert.equal(uploadErrorText(new FileTooLargeError(uploadLimit({ max_upload_bytes: 50 * MIB })), t), 'media_too_large 50');
  assert.equal(uploadErrorText(new FileTooLargeError(uploadLimit(null)), t), 'media_too_large 10');
  assert.equal(uploadErrorText(new FileTooLargeError(0), t), 'news_upload_unavailable');
  assert.equal(uploadErrorText(new Error('NODE_UNREACHABLE'), t), 'error_network');
  assert.equal(uploadErrorText(new FileTooLargeError(), t), 'media_refused_too_large');
  assert.equal(uploadErrorText(new Error('Upload failed (404): x'), t), 'news_upload_unavailable');
  assert.equal(uploadErrorText(new Error('cannot read /cache/404.jpg'), t), 'cannot read /cache/404.jpg');
});

test('the texts exist in all languages', () => {
  for (const l of ['de', 'en', 'es', 'ja', 'pt', 'ru', 'zh']) {
    const s = JSON.parse(readFileSync(new URL(`../i18n/locales/${l}.json`, import.meta.url), 'utf8'));
    assert.match(s.media_too_large, /\{\{max\}\}/, l);
    assert.ok(s.media_refused_too_large && s.media_tap_to_share, l);
  }
});
