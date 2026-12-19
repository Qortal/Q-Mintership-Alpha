/**
 * Which branches of a list's threads are hidden (CommentTree): every one is
 * shown at first, and a comment's "N replies" hides or shows its own. Kept
 * while the list is open, not saved.
 */
import { useMemo, useState } from 'react';

/** A comment's replies button: how many replies its branch holds, and whether they show. */
export interface ReplyFold {
  count: number;
  open: boolean;
  onToggle: () => void;
  /** The id of the list it shows. */
  controls: string;
  /** New replies in it, said on the button while they are hidden. */
  newCount: number;
}

export interface ReplyFolds {
  isOpen: (ref: string) => boolean;
  toggle: (ref: string) => void;
  /** Shows the branches of `refs`; true when one was hidden (it shows after the next render). */
  reveal: (refs: readonly string[]) => boolean;
}

export function useReplyFolds(): ReplyFolds {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  return useMemo(
    () => ({
      isOpen: (ref: string) => !hidden.has(ref),
      toggle: (ref: string) =>
        setHidden((prev) => {
          const next = new Set(prev);
          if (!next.delete(ref)) next.add(ref);
          return next;
        }),
      reveal: (refs: readonly string[]) => {
        if (!refs.some((ref) => hidden.has(ref))) return false;
        setHidden((prev) => new Set([...prev].filter((ref) => !refs.includes(ref))));
        return true;
      },
    }),
    [hidden]
  );
}
