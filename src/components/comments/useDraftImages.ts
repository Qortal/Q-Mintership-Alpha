/**
 * The pictures of a comment being written: ones it already has (an edit)
 * and new ones, each made ready on this device as it is added
 * (utils/imagePrep.ts), in the order they were added. At most 4.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { COMMENT_IMAGES_MAX, type CommentImage } from '../../data/commentImages';
import { prepareImage, type PreparedImage } from '../../utils/imagePrep';
import type { ImageInput } from '../../writes/commentImages';

export type DraftImage =
  | { key: string; kind: 'kept'; image: CommentImage }
  | { key: string; kind: 'adding'; fileName: string }
  | { key: string; kind: 'added'; fileName: string; prepared: PreparedImage }
  | { key: string; kind: 'failed'; fileName: string; error: string };

export interface DraftImages {
  items: DraftImage[];
  /** Pictures that count: kept, added and still being made ready. */
  count: number;
  /** Some are still being made ready. */
  busy: boolean;
  /** Bytes of the new ones. */
  bytes: number;
  /** The last thing to say: "Image added", or why one couldn't be. */
  said: string;
  /** Shown under the pictures until the next change: how many didn't fit. */
  note: string;
  add: (files: readonly File[]) => void;
  remove: (key: string) => void;
  /** Start again: with an edit's pictures, or none. */
  reset: (kept?: readonly CommentImage[]) => void;
  /** For the write, in order; null while some are being made ready or one failed. */
  inputs: () => ImageInput[] | null;
}

let nextKey = 0;

export function useDraftImages(): DraftImages {
  const [items, setItems] = useState<DraftImage[]>([]);
  const [said, setSaid] = useState('');
  const [note, setNote] = useState('');
  // The list as it is now, for work that ends later (a picture made ready, or removed meanwhile).
  const current = useRef<DraftImage[]>([]);
  const commit = useCallback((next: DraftImage[]) => {
    current.current = next;
    setItems(next);
  }, []);
  const update = useCallback(
    (key: string, next: DraftImage) => {
      if (!current.current.some((i) => i.key === key)) return false;
      commit(current.current.map((i) => (i.key === key ? next : i)));
      return true;
    },
    [commit]
  );

  const add = useCallback(
    (files: readonly File[]) => {
      if (!files.length) return;
      const counted = current.current.filter((i) => i.kind !== 'failed').length;
      const room = Math.max(0, COMMENT_IMAGES_MAX - counted);
      const leftOut =
        files.length <= room
          ? ''
          : room
            ? `Only ${COMMENT_IMAGES_MAX} images fit in a comment: ${files.length - room} left out.`
            : `A comment can have ${COMMENT_IMAGES_MAX} images at most.`;
      setNote(leftOut);
      if (leftOut) setSaid(leftOut);
      const adding = files.slice(0, room).map((file) => ({
        file,
        item: { key: `img${++nextKey}`, kind: 'adding', fileName: file.name } as DraftImage,
      }));
      if (!adding.length) return;
      commit([...current.current, ...adding.map((a) => a.item)]);
      for (const { file, item } of adding) {
        const { key } = item;
        void prepareImage(file).then(
          (prepared) => {
            if (update(key, { key, kind: 'added', fileName: file.name, prepared }))
              setSaid(`Image added: ${file.name || 'pasted picture'}.`);
            else URL.revokeObjectURL(prepared.previewUrl);
          },
          (error: unknown) => {
            const message = error instanceof Error ? error.message : String(error);
            if (update(key, { key, kind: 'failed', fileName: file.name, error: message }))
              setSaid(message);
          }
        );
      }
    },
    [commit, update]
  );

  const remove = useCallback(
    (key: string) => {
      const gone = current.current.find((i) => i.key === key);
      if (!gone) return;
      if (gone.kind === 'added') URL.revokeObjectURL(gone.prepared.previewUrl);
      commit(current.current.filter((i) => i.key !== key));
      setSaid('Image removed.');
      setNote('');
    },
    [commit]
  );

  const reset = useCallback(
    (kept: readonly CommentImage[] = []) => {
      commit(kept.map((image): DraftImage => ({ key: `img${++nextKey}`, kind: 'kept', image })));
      setSaid('');
      setNote('');
    },
    [commit]
  );

  return useMemo(
    () => ({
      items,
      count: items.filter((i) => i.kind !== 'failed').length,
      busy: items.some((i) => i.kind === 'adding'),
      bytes: items.reduce((n, i) => n + (i.kind === 'added' ? i.prepared.bytes : 0), 0),
      said,
      note,
      add,
      remove,
      reset,
      inputs: () => {
        const list: ImageInput[] = [];
        for (const i of items) {
          if (i.kind === 'kept') list.push({ kept: i.image });
          else if (i.kind === 'added') list.push({ added: i.prepared });
          else return null;
        }
        return list;
      },
    }),
    [items, said, note, add, remove, reset]
  );
}

/** Why the pictures can't go yet, or null. */
export function draftImagesProblem(draft: DraftImages): string | null {
  if (draft.busy) return 'Wait a moment: the images are still being prepared.';
  if (draft.items.some((i) => i.kind === 'failed'))
    return 'Remove the image that couldn’t be added first.';
  return null;
}
