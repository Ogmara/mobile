/** How large an uploaded file may be. */

/** Files up to this size work on nodes that don't publish their limit (before l2-node 0.166.0): 10 MiB per request. */
const OLD_NODE_BYTES = 10 * 1024 * 1024 - 16 * 1024;
/** More than this at once can exceed what Android gives an app, whatever the node allows. */
const APP_BYTES = 64 * 1024 * 1024;
/** What encryption adds to a file. */
const TAG_BYTES = 16;

/** The file is larger than `maxBytes`, the most the node (or this app) takes; unset when only the node knows. */
export class FileTooLargeError extends Error {
  readonly maxBytes?: number;
  constructor(maxBytes?: number) {
    super('FILE_TOO_LARGE');
    this.name = 'FileTooLargeError';
    this.maxBytes = maxBytes;
  }
}

/** Largest file for a node whose `/health` answer is `health`. */
export function uploadLimit(health: unknown): number {
  const h = (health ?? {}) as { max_upload_bytes?: unknown };
  const max = h.max_upload_bytes;
  if (typeof max !== 'number' || !Number.isFinite(max) || max < 0) return OLD_NODE_BYTES;
  return Math.min(Math.max(0, max - TAG_BYTES), APP_BYTES);
}
