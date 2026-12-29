/**
 * A small picture of a video, sent along with it: the node makes none (spec 04 §3.2),
 * and for encrypted videos it couldn't. Receivers see it before they load the video.
 */
import { createVideoPlayer } from 'expo-video';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { stripMediaMetadata } from '@ogmara/sdk';
import { uploadMedia, type UploadClient, type UploadResult, type UploadSource } from './mediaUpload';

/** Largest side in pixels: sharp enough for a chat bubble, some 20-40 KB. */
const MAX_SIDE = 480;
/** The first frame is often black. */
const AT_SECONDS = 0.5;
/** A video is sent without a preview rather than late. */
const LIMIT_MS = 10_000;

export const isVideo = (mime: string): boolean => mime.startsWith('video/');

async function frameOf(uri: string): Promise<Uint8Array> {
  const player = createVideoPlayer(uri);
  let picture: File | null = null;
  try {
    const [frame] = await player.generateThumbnailsAsync(AT_SECONDS, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE });
    const image = await ImageManipulator.manipulate(frame).renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.6 });
    picture = new File(saved.uri);
    return stripMediaMetadata(await picture.bytes());
  } finally {
    player.release();
    try { picture?.delete(); } catch { /* best-effort */ }
  }
}

/** JPEG of an early frame of the local video `uri`, or null if none can be made. Never throws. */
export async function videoPreview(uri: string): Promise<Uint8Array | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => { timer = setTimeout(() => r(null), LIMIT_MS); });
  try {
    return await Promise.race([frameOf(uri).catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** `uploadMedia`, for a video with its preview (`thumbnail_cid` in the result). Not for encrypted files. */
export async function uploadWithPreview(
  client: UploadClient, src: UploadSource & { uri: string }, signed: boolean = true,
): Promise<UploadResult> {
  const result = await uploadMedia(client, src, signed);
  if (!isVideo(src.mimeType) || result.thumbnail_cid) return result;
  const bytes = await videoPreview(src.uri);
  if (!bytes) return result;
  const preview = await uploadMedia(client, { bytes, mimeType: 'image/jpeg', fileName: 'preview.jpg' }, signed)
    .catch(() => null);
  return preview?.cid ? { ...result, thumbnail_cid: preview.cid } : result;
}
