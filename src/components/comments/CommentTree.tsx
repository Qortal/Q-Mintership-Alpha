/**
 * A thread as a tree (Simon, 2026-12-19: a comment's replies button should
 * "hide or expand the replies not show them as popup"): each reply sits under
 * the comment or reply it answers, indented, NEST_LEVELS deep; replies deeper
 * than that follow the last indented one in time order, each quoting what it
 * answers. Every comment with replies has "N replies" (all of its branch),
 * which hides or shows that branch; all show at first (replyFolds.ts). The
 * list makes each comment (`item`), so the same tree serves public comments,
 * earlier nominations' and a poll's.
 */
import { useId, type ReactNode } from 'react';
import {
  NEST_LEVELS,
  branchReplies,
  branchSize,
  type CommentView,
  type ReplyNode,
} from '../../data/commentThread';
import { CommentReplies } from './CommentReplies';
import type { ReplyFold, ReplyFolds } from './replyFolds';

/** One comment of the tree, for the list to make. */
export interface TreeItem {
  comment: CommentView;
  /** 0: the thread's first comment. */
  level: number;
  /** Not right under what it answers: quote it. */
  quote: boolean;
  /** Its "N replies", when it has any. */
  fold: ReplyFold | null;
  /** Its replies, while they show. */
  children: ReactNode;
}

export function CommentTree({
  node,
  folds,
  item,
  isNew,
}: {
  node: ReplyNode;
  folds: ReplyFolds;
  item: (args: TreeItem) => ReactNode;
  isNew?: (ref: string) => boolean;
}) {
  const id = useId();
  const branch = (n: ReplyNode, level: number, path: string, quote: boolean): ReactNode => {
    const c = n.comment;
    const count = branchSize(n);
    if (!count) return item({ comment: c, level, quote, fold: null, children: null });
    const open = folds.isOpen(c.ref);
    const controls = `${id}-${path}`;
    const deepest = level >= NEST_LEVELS;
    const children = !open ? null : deepest ? (
      <CommentReplies id={controls} name={c.name} flat>
        {branchReplies(n).map((r) =>
          item({ comment: r, level: level + 1, quote: true, fold: null, children: null })
        )}
      </CommentReplies>
    ) : (
      <CommentReplies id={controls} name={c.name} level={level + 1}>
        {n.replies.map((r, i) => branch(r, level + 1, `${path}-${i}`, false))}
      </CommentReplies>
    );
    const newCount = open || !isNew ? 0 : branchReplies(n).filter((r) => isNew(r.ref)).length;
    return item({
      comment: c,
      level,
      quote,
      fold: { count, open, onToggle: () => folds.toggle(c.ref), controls, newCount },
      children,
    });
  };
  return branch(node, 0, '0', true);
}
