/**
 * Going between comments and their replies within one list (CommentsPanel,
 * a poll's comments), so a long thread can be followed both ways (Minter
 * Admins, 2026-12-19, of a kick with over 70 replies: "its hard to follow
 * them"): a reply's quote goes to the comment it answers, a comment's
 * "N replies" to any of them, and the comment gone to offers Back to where
 * the viewer was. Each go is goToComment's: scrolled to the middle, focused,
 * briefly highlighted.
 */
import { createContext, useCallback, useContext, useMemo, useState, type RefObject } from 'react';
import type { CommentView } from '../../data/commentThread';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { goToComment } from './commentLinkState';

/** After a go: the comment gone to (`at`) offers Back to `to`, named by `label`. */
export interface CommentBack {
  at: string;
  to: string;
  /** "Back to Zoë’s reply". */
  label: string;
}

export interface CommentNav {
  /** Go to the comment `ref` if this list shows it; `from` is where its Back returns. */
  goTo: (ref: string, from?: { ref: string; label: string }) => boolean;
  /** The replies that answer `ref` directly, oldest first. */
  repliesOf: (ref: string) => readonly CommentView[];
  back: CommentBack | null;
  goBack: () => void;
}

export const CommentNavContext = createContext<CommentNav | null>(null);

/** The list's going, or null outside one (then a quote goes within its own thread). */
export function useCommentNav(): CommentNav | null {
  return useContext(CommentNavContext);
}

/** The element of the comment `ref` inside `scope`. */
export function findComment(scope: ParentNode | null, ref: string): HTMLElement | null {
  if (!scope) return null;
  for (const el of scope.querySelectorAll<HTMLElement>('[data-comment-ref]'))
    if (el.dataset.commentRef === ref) return el;
  return null;
}

const NO_REPLIES: readonly CommentView[] = [];

/** A list's going: within `scope`, with each comment's direct replies. */
export function useCommentNavValue(
  scope: RefObject<HTMLElement | null>,
  replies: ReadonlyMap<string, readonly CommentView[]>
): CommentNav {
  const reduced = useReducedMotion();
  const [back, setBack] = useState<CommentBack | null>(null);
  const goTo = useCallback(
    (ref: string, from?: { ref: string; label: string }) => {
      const target = findComment(scope.current, ref);
      if (!target) return false;
      setBack(from ? { at: ref, to: from.ref, label: from.label } : null);
      goToComment(target, reduced);
      return true;
    },
    [scope, reduced]
  );
  const goBack = useCallback(() => {
    if (!back) return;
    setBack(null);
    const target = findComment(scope.current, back.to);
    if (target) goToComment(target, reduced);
  }, [back, scope, reduced]);
  return useMemo(
    () => ({ goTo, goBack, back, repliesOf: (ref: string) => replies.get(ref) ?? NO_REPLIES }),
    [goTo, goBack, back, replies]
  );
}
