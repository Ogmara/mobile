/** What to tell the user when a file could not be sent. */
import { MEDIA_METADATA_ERROR_CODE } from '@ogmara/sdk';

type Translate = (key: string, values?: Record<string, unknown>) => string;

/** True when a photo or video was not sent because its private data could not be removed. */
export function isMetadataError(e: unknown): boolean {
  return (e as { code?: unknown } | null | undefined)?.code === MEDIA_METADATA_ERROR_CODE;
}

/** The text for a failed upload (`encryptAndUploadFile`, `uploadMedia`). */
export function uploadErrorText(e: unknown, t: Translate): string {
  if (isMetadataError(e)) return t('media_metadata_failed');
  const msg = e instanceof Error ? e.message : '';
  if (msg === 'FILE_TOO_LARGE') {
    const max = (e as { maxBytes?: number }).maxBytes;
    if (max === undefined) return t('media_refused_too_large');
    if (max <= 0) return t('news_upload_unavailable'); // the owner takes no files
    return t('media_too_large', { max: Math.max(1, Math.round(max / (1024 * 1024))) });
  }
  if (msg === 'NODE_UNREACHABLE') return t('error_network');
  if (msg.startsWith('Upload failed (404)')) return t('news_upload_unavailable');
  return msg.slice(0, 150);
}
