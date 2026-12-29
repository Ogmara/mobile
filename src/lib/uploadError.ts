/** Recognises uploads that were stopped to protect the user. */
import { MEDIA_METADATA_ERROR_CODE } from '@ogmara/sdk';

/** True when a photo or video was not sent because its private data could not be removed. */
export function isMetadataError(e: unknown): boolean {
  return (e as { code?: unknown } | null | undefined)?.code === MEDIA_METADATA_ERROR_CODE;
}
