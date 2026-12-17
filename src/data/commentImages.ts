/**
 * Images in a comment (Simon, 2026-12-17: the Minter Admins asked for it).
 * Additive QDN data, published with the comment in one Hub dialog
 * (PUBLISH_MULTIPLE_QDN_RESOURCES), under the same name:
 *
 * Image        service IMAGE, identifier `qmp-image-<key>-<id>-<r>`: a
 *              picture in the public comment `qmp-comment-<key>-<id>`.
 * Admin image  service IMAGE_PRIVATE, identifier `qmp-maimage-<key>-<id>-<r>`:
 *              a picture in the comment for the Minter Admins
 *              `qmp-macomment-<key>-<id>`, encrypted to the same keys.
 *
 * The comment lists its pictures, in order (at most 4):
 *   images: [{ identifier, width, height, mimeType }]
 * `r` is 3 random letters or digits, new for each picture, so an edit that
 * adds one never reuses an identifier (and no cached copy of an older one
 * shows instead). A picture is read from the comment's publisher (its QDN
 * search row), never from anything in the body.
 *
 * Earlier versions (Q-Mintership 4.0.1, Q-Mintership+ 1.0.9) skip a comment
 * with no words, so a comment of pictures alone carries "[Image]" or
 * "[2 images]" as its text: they show those words, this version shows the
 * pictures instead. Edits and deletions keep working the same way.
 */

export const COMMENT_IMAGES_MAX = 4;
export const IMAGE_SERVICE = 'IMAGE';
export const ADMIN_IMAGE_SERVICE = 'IMAGE_PRIVATE';
export const IMAGE_PREFIX = 'qmp-image-';
export const ADMIN_IMAGE_PREFIX = 'qmp-maimage-';

export const IMAGE_MIME_TYPES = ['image/webp', 'image/png', 'image/jpeg', 'image/gif'] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

/** Pictures are at most this wide or tall, in pixels, as listed in a comment. */
const SIDE_MAX = 20_000;

export interface CommentImage {
  identifier: string;
  /** Pixels, so the space is kept before it loads. */
  width: number;
  height: number;
  mimeType: ImageMimeType;
}

const B58 = '1-9A-HJ-NP-Za-km-z';
const KEY_PART = `[${B58}]{34}|[${B58}]{40}`;
const COMMENT_ID_RE = new RegExp(`^(qmp-comment-|qmp-macomment-)(${KEY_PART})-([A-Za-z0-9]{6})$`);
const SUFFIX_RE = /^[a-z0-9]{3}$/;
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** For a comment's identifier: whether it is for the Minter Admins, and its pictures' prefix. */
export function imagesOf(
  commentIdentifier: string
): { prefix: string; service: string; adminOnly: boolean } | null {
  const m = COMMENT_ID_RE.exec(commentIdentifier);
  if (!m) return null;
  const adminOnly = m[1] === 'qmp-macomment-';
  return {
    prefix: `${adminOnly ? ADMIN_IMAGE_PREFIX : IMAGE_PREFIX}${m[2]}-${m[3]}-`,
    service: adminOnly ? ADMIN_IMAGE_SERVICE : IMAGE_SERVICE,
    adminOnly,
  };
}

function randomSuffix(random: (bytes: Uint8Array) => Uint8Array): string {
  let out = '';
  while (out.length < 3) {
    for (const byte of random(new Uint8Array(6))) {
      // 252 = 7 × 36: bytes above it are skipped, so every character is as likely.
      if (byte < 252 && out.length < 3) out += ALPHABET[byte % ALPHABET.length];
    }
  }
  return out;
}

/** A new picture's identifier in the comment `commentIdentifier`, unlike any in `taken`. */
export function newImageIdentifier(
  commentIdentifier: string,
  taken: readonly string[] = [],
  random: (bytes: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b)
): string {
  const of = imagesOf(commentIdentifier);
  if (!of) throw new Error('Not a comment.');
  for (;;) {
    const identifier = `${of.prefix}${randomSuffix(random)}`;
    if (!taken.includes(identifier)) return identifier;
  }
}

function isSide(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= SIDE_MAX;
}

function isMimeType(value: unknown): value is ImageMimeType {
  return (IMAGE_MIME_TYPES as readonly unknown[]).includes(value);
}

/** One listed picture, checked against the comment it is in; null when it isn't one of its own. */
export function parseCommentImage(value: unknown, commentIdentifier: string): CommentImage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const of = imagesOf(commentIdentifier);
  if (!of || typeof v.identifier !== 'string') return null;
  if (!v.identifier.startsWith(of.prefix) || !SUFFIX_RE.test(v.identifier.slice(of.prefix.length)))
    return null;
  if (!isSide(v.width) || !isSide(v.height) || !isMimeType(v.mimeType)) return null;
  return { identifier: v.identifier, width: v.width, height: v.height, mimeType: v.mimeType };
}

/**
 * A comment body's `images`, read leniently: a picture that isn't valid is
 * left out, the comment still shows. Undefined when there are none.
 */
export function parseCommentImages(
  value: unknown,
  commentIdentifier: string
): CommentImage[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const images: CommentImage[] = [];
  for (const item of value.slice(0, COMMENT_IMAGES_MAX)) {
    const image = parseCommentImage(item, commentIdentifier);
    if (image && !images.some((i) => i.identifier === image.identifier)) images.push(image);
  }
  return images.length ? images : undefined;
}

/** What a comment of pictures alone says, for versions that don't show pictures. */
export function imageOnlyText(count: number): string {
  return count === 1 ? '[Image]' : `[${count} images]`;
}

/** True when `text` is only that stand-in, so it isn't shown beside the pictures. */
export function isImageOnlyText(text: string, count: number): boolean {
  return count > 0 && /^\[(Image|\d images)\]$/.test(text.trim());
}

/** "Image" or "3 images", for a reply's quote of a comment of pictures alone. */
export function imagesWord(count: number): string {
  return count === 1 ? 'Image' : `${count} images`;
}

/** True when two lists name the same pictures in the same order. */
export function sameImages(
  a: readonly CommentImage[] | undefined,
  b: readonly CommentImage[] | undefined
): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((image, i) => image.identifier === y[i].identifier);
}

/** A file name for Hub's dialog: `image-1.webp`. */
export function imageFilename(index: number, mimeType: ImageMimeType): string {
  const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType.slice('image/'.length);
  return `image-${index + 1}.${ext}`;
}
