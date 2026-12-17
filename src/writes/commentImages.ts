/**
 * The pictures of a comment being posted or edited (data/commentImages.ts):
 * ones it already has (an edit keeps them as they are, nothing published
 * again) and new ones, made ready on this device (utils/imagePrep.ts),
 * which get their identifiers here and are published with the comment.
 */
import {
  COMMENT_IMAGES_MAX,
  imagesOf,
  newImageIdentifier,
  type CommentImage,
} from '../data/commentImages';
import { rememberLocalImage } from '../data/commentImageReads';
import type { PreparedImage } from '../utils/imagePrep';
import type { ImageResource } from './hubActions';
import type { WriteOutcome } from './runner';

export type ImageInput = { kept: CommentImage } | { added: PreparedImage };

export interface NamedImages {
  /** What the comment lists, in order. */
  images: CommentImage[];
  /** What is published with it: the new ones. */
  uploads: ImageResource[];
  /** Each new one's local copy, by identifier. */
  previews: Array<[string, string]>;
}

/** Name the pictures of the comment `commentIdentifier`. Throws in plain words. */
export function nameImages(
  commentIdentifier: string,
  inputs: readonly ImageInput[] = []
): NamedImages {
  if (inputs.length > COMMENT_IMAGES_MAX)
    throw new Error(`Add at most ${COMMENT_IMAGES_MAX} images.`);
  const of = imagesOf(commentIdentifier);
  if (!of) throw new Error('Not a comment.');
  const taken = inputs.flatMap((input) => ('kept' in input ? [input.kept.identifier] : []));
  const named: NamedImages = { images: [], uploads: [], previews: [] };
  for (const input of inputs) {
    if ('kept' in input) {
      if (!input.kept.identifier.startsWith(of.prefix))
        throw new Error('That image belongs to another comment.');
      named.images.push({ ...input.kept });
      continue;
    }
    const { data64, width, height, mimeType, previewUrl } = input.added;
    const identifier = newImageIdentifier(commentIdentifier, taken);
    taken.push(identifier);
    named.images.push({ identifier, width, height, mimeType });
    named.uploads.push({ identifier, data64, mimeType });
    named.previews.push([identifier, previewUrl]);
  }
  return named;
}

/** Once Hub has sent them: new pictures show from their local copies until QDN has them. */
export function rememberPreviews(
  named: Pick<NamedImages, 'previews'>,
  outcome?: WriteOutcome
): void {
  // One Hub couldn't publish isn't shown from this device either: as others see it.
  const missed = new Set(outcome?.status === 'sent' ? (outcome.unpublished ?? []) : []);
  for (const [identifier, url] of named.previews)
    if (!missed.has(identifier)) rememberLocalImage(identifier, url);
}
