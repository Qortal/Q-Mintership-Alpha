/**
 * Reading a comment's pictures (data/commentImages.ts), always from the
 * comment's publisher:
 *
 * - public ones (IMAGE) are an `<img>` of Core's own URL, so the browser
 *   streams and caches them, and Core fetches one from peers when it is
 *   asked for it; the screen retries while it does (components/comments/
 *   useCommentImage.ts);
 * - the Minter Admins' (IMAGE_PRIVATE) are read as base64, decrypted by
 *   Hub's DECRYPT_DATA (no dialog), and shown from a `blob:` URL kept for
 *   the session. Only Hub's own "unable to decrypt" makes one locked: it
 *   wasn't encrypted to this viewer (a Minter Admin who joined later).
 *
 * A picture published from this device shows from its local copy until QDN
 * has it (localImageUrl).
 */
import { qortal, coreUrl } from '../qortal/client';
import { isHubNotDecryptable } from '../utils/hubErrors';
import { ADMIN_IMAGE_SERVICE, IMAGE_SERVICE, type CommentImage } from './commentImages';
import { seg } from './core';
import { fetchQdnText, qdnStatus, QdnBlockedError, QdnDeletedError } from './qdn';
import { fetchQuery } from './query';

/** `blob:` URLs of pictures published from here, by identifier, until the page closes. */
const local = new Map<string, string>();

export function rememberLocalImage(identifier: string, url: string): void {
  local.set(identifier, url);
}

export function localImageUrl(identifier: string): string | undefined {
  return local.get(identifier);
}

/** Tests start with none. */
export function resetLocalImages(): void {
  local.clear();
}

/** Core's URL of a public picture. */
export function publicImageUrl(name: string, identifier: string): string {
  return coreUrl(`/arbitrary/${IMAGE_SERVICE}/${seg(name)}/${seg(identifier)}`);
}

/** Why a public picture didn't load, from Core's status for it. */
export async function publicImageMiss(
  name: string,
  identifier: string
): Promise<'blocked' | 'fetching'> {
  return (await qdnStatus(IMAGE_SERVICE, name, identifier)) === 'BLOCKED' ? 'blocked' : 'fetching';
}

export type PrivateImageRead =
  | { status: 'ok'; url: string }
  | { status: 'locked' }
  | { status: 'blocked' }
  | { status: 'unavailable' };

function blobOf(base64: string, mimeType: string): Blob {
  const binary = atob(base64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

/**
 * A picture for the Minter Admins, decrypted with `viewer`'s key, kept for
 * the session. Never throws: what went wrong is the status. One that isn't
 * there (or Hub couldn't decrypt for now) isn't kept, so a Retry reads again.
 */
export async function readPrivateImage(
  viewer: string,
  name: string,
  image: CommentImage
): Promise<PrivateImageRead> {
  const mine = localImageUrl(image.identifier);
  if (mine) return { status: 'ok', url: mine };
  try {
    return await fetchQuery<PrivateImageRead>(
      `commentimage:${viewer}:${name}:${image.identifier}`,
      async () => {
        const encrypted = await fetchQdnText(ADMIN_IMAGE_SERVICE, name, image.identifier, {
          encoding: 'base64',
        });
        let plain: unknown;
        try {
          plain = await qortal({ action: 'DECRYPT_DATA', encryptedData: encrypted.trim() });
        } catch (error) {
          if (isHubNotDecryptable(error)) return { status: 'locked' };
          throw error;
        }
        return {
          status: 'ok',
          url: URL.createObjectURL(blobOf(String(plain), image.mimeType)),
        };
      },
      { ttlMs: Number.POSITIVE_INFINITY }
    );
  } catch (error) {
    if (error instanceof QdnBlockedError) return { status: 'blocked' };
    if (error instanceof QdnDeletedError) return { status: 'unavailable' };
    return { status: 'unavailable' };
  }
}
