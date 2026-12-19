/**
 * How a viewer orders comments (data/commentThread.ts → CommentOrder): their
 * own choice, kept on this device for every thread (localStorage
 * `<prefix>comment-order`). Threads by latest activity unless chosen
 * otherwise; when storage can't be read or written, that.
 */
import { useState } from 'react';
import { STORAGE_PREFIX } from '../../constants/plus';
import { COMMENT_ORDERS, type CommentOrder } from '../../data/commentThread';

export const COMMENT_ORDER_KEY = `${STORAGE_PREFIX}comment-order`;

/** How a list in this order is described to screen readers: "Comments on X, <this>". */
export const ORDER_DESCRIPTION: Record<CommentOrder, string> = {
  activity: 'threads with the latest activity first',
  newest: 'newest first',
  oldest: 'oldest first',
};

function stored(): CommentOrder {
  try {
    const value = window.localStorage.getItem(COMMENT_ORDER_KEY);
    return COMMENT_ORDERS.find((order) => order === value) ?? 'activity';
  } catch {
    return 'activity';
  }
}

export function useCommentOrder(): [CommentOrder, (order: CommentOrder) => void] {
  const [order, setOrder] = useState<CommentOrder>(stored);
  const choose = (next: CommentOrder) => {
    setOrder(next);
    try {
      window.localStorage.setItem(COMMENT_ORDER_KEY, next);
    } catch {
      // Kept for this visit only.
    }
  };
  return [order, choose];
}
