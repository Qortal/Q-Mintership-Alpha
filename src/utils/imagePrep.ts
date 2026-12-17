/**
 * A picture someone adds to a comment, made ready to publish, on their own
 * device (nothing leaves it until Hub publishes):
 *
 * - decoded and turned the right way up (a phone photo's rotation),
 * - at most 2560 px on its longer side, so screenshots stay sharp and
 *   photos stay small,
 * - drawn again, which drops everything but the pixels: a phone photo's
 *   location, camera and date never get published,
 * - saved as PNG when that is small (screenshots, diagrams: no blur on
 *   text), otherwise as WebP (JPEG where WebP can't be made), smaller in
 *   steps until it is under 4 MB.
 *
 * A GIF under 3 MB is kept as it is, so it still moves. SVG is refused (it
 * can carry scripts), and so is anything the browser can't read (HEIC on
 * most computers): the message says what to do instead.
 */
import type { ImageMimeType } from '../data/commentImages';

/** The longer side of a published picture, in pixels. */
export const IMAGE_SIDE_MAX = 2560;
/** A published picture's size, in bytes (QDN takes 10 MB; Hub sends it as base64). */
export const IMAGE_BYTES_MAX = 4 * 1024 * 1024;
/** A PNG this small is kept as PNG; a bigger one is a photo, saved as WebP. */
export const PNG_KEEP_MAX = 1.5 * 1024 * 1024;
/** A GIF this small is published as it is (it keeps moving). */
export const GIF_KEEP_MAX = 3 * 1024 * 1024;
/** Files bigger than this aren't read at all. */
export const SOURCE_BYTES_MAX = 50 * 1024 * 1024;

export interface PreparedImage {
  /** The bytes to publish, as base64. */
  data64: string;
  width: number;
  height: number;
  mimeType: ImageMimeType;
  bytes: number;
  /** A local `blob:` URL of the same bytes, to show it before QDN has it. */
  previewUrl: string;
}

export class ImagePrepError extends Error {}

/** "1.4 MB", "820 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** `width` × `height` scaled down (never up) to fit `max` on the longer side, in whole pixels. */
export function fitWithin(
  width: number,
  height: number,
  max: number
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

const READABLE = /^image\/(png|jpe?g|webp|gif|bmp|avif|x-icon|vnd\.microsoft\.icon)$/i;
const NAMED = /\.(png|jpe?g|webp|gif|bmp|avif|ico)$/i;

/** Why `file` can't be added (in plain words), or null when it may be. */
export function fileProblem(file: Pick<File, 'name' | 'type' | 'size'>): string | null {
  const what = file.name || 'This file';
  if (/svg/i.test(file.type) || /\.svg$/i.test(file.name))
    return `${what}: SVG pictures can’t be added. Save it as PNG first.`;
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name))
    return `${what}: HEIC photos can’t be read here. Save it as JPEG or PNG first.`;
  if (!READABLE.test(file.type) && !(file.type === '' && NAMED.test(file.name)))
    return `${what} isn’t a picture. Add a PNG, JPEG, WebP or GIF.`;
  if (file.size > SOURCE_BYTES_MAX) return `${what} is over 50 MB.`;
  return null;
}

/** The format to try first for a picture drawn again. */
export function firstFormat(sourceType: string): 'image/png' | 'image/webp' {
  return /png|gif|bmp|icon/i.test(sourceType) ? 'image/png' : 'image/webp';
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Fall through to an <img>, which reads a few more kinds.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function sizeOf(source: ImageBitmap | HTMLImageElement): { width: number; height: number } {
  return 'naturalWidth' in source
    ? { width: source.naturalWidth, height: source.naturalHeight }
    : { width: source.width, height: source.height };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function draw(
  source: ImageBitmap | HTMLImageElement,
  width: number,
  height: number,
  opaque: boolean
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImagePrepError('This browser can’t prepare pictures.');
  if (opaque) {
    // JPEG has no transparency: white behind it, not black.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the picture.'));
    reader.readAsDataURL(blob);
  });
}

async function ready(
  blob: Blob,
  width: number,
  height: number,
  mimeType: ImageMimeType
): Promise<PreparedImage> {
  return {
    data64: await base64Of(blob),
    width,
    height,
    mimeType,
    bytes: blob.size,
    previewUrl: URL.createObjectURL(blob),
  };
}

/** Make `file` ready to publish (see the top of this file). Throws ImagePrepError in plain words. */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const problem = fileProblem(file);
  if (problem) throw new ImagePrepError(problem);
  const what = file.name || 'This picture';
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    throw new ImagePrepError(`${what} couldn’t be read as a picture.`);
  }
  try {
    const natural = sizeOf(source);
    if (!natural.width || !natural.height)
      throw new ImagePrepError(`${what} couldn’t be read as a picture.`);
    const isGif = /gif/i.test(file.type) || /\.gif$/i.test(file.name);
    if (isGif && file.size <= GIF_KEEP_MAX && Math.max(natural.width, natural.height) <= 4096) {
      return await ready(file, natural.width, natural.height, 'image/gif');
    }
    const { width, height } = fitWithin(natural.width, natural.height, IMAGE_SIDE_MAX);
    if (firstFormat(file.type) === 'image/png') {
      const png = await toBlob(draw(source, width, height, false), 'image/png');
      if (png && png.size <= PNG_KEEP_MAX) return await ready(png, width, height, 'image/png');
    }
    // Smaller in steps: lower quality first, then fewer pixels.
    for (const [quality, scale] of [
      [0.92, 1],
      [0.85, 1],
      [0.85, 0.75],
      [0.8, 0.6],
      [0.75, 0.45],
    ] as const) {
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      const webp = await toBlob(draw(source, w, h, false), 'image/webp', quality);
      const blob =
        webp && webp.type === 'image/webp'
          ? webp
          : await toBlob(draw(source, w, h, true), 'image/jpeg', quality);
      if (!blob) break;
      if (blob.size <= IMAGE_BYTES_MAX)
        return await ready(blob, w, h, blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg');
    }
    throw new ImagePrepError(`${what} is too big to add, even made smaller.`);
  } finally {
    if ('close' in source) source.close();
  }
}
