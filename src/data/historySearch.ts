/**
 * History's search by type: one kind of MINTER decision across all of
 * MINTER's history, or from a block on. Decisions carry txGroupId 694, so
 * Core finds them by type alone, newest first, 100 a page (getDecisionsInRange,
 * cached). Joins and leaves carry txGroupId 0 and are only found by reading
 * every group's joins in a block window, so they stay in History's 30-day
 * windows (data/timeline.ts).
 *
 * A kick declined a join request or removed a member, and an approved invite
 * either added someone at once (they had asked to join) or waited for them to
 * join; which one is read from the person's own history (declineMarks,
 * inviteMarks), so kicks and approved invites are marked in batches, newest
 * first, each batch kept for the session.
 */
import { fetchQuery } from './query';
import { getDecisionsInRange } from './txs';
import { declineMarks, inviteMarks } from './timeline';
import type { GroupTxType, TxRow } from './types';
import type { PagedResult } from './core';

/** Rows marked per batch: each person's history is one read. */
export const MARK_BATCH = 20;

/** What a batch marks: kicks (declined a join request?) or approved invites (added at once?). */
export type MarkedKind = 'kick' | 'invite';

const MARK: Record<MarkedKind, (batch: readonly TxRow[]) => Promise<Map<string, boolean>>> = {
  kick: (batch) => declineMarks(batch),
  invite: (batch) => inviteMarks(batch),
};

export function typedHistoryKey(
  types: readonly GroupTxType[],
  startHeight: number,
  endHeight: number
): string {
  return `historytype:${types.join(',')}:${startHeight}:${endHeight}`;
}

/**
 * Confirmed MINTER decisions of `types` from `startHeight` to `endHeight`
 * (1 for all of MINTER's history), newest first (key typedHistoryKey).
 */
export function loadTypedHistory(
  types: readonly GroupTxType[],
  startHeight: number,
  endHeight: number,
  options: { force?: boolean } = {}
): Promise<PagedResult<TxRow>> {
  return fetchQuery(
    typedHistoryKey(types, startHeight, endHeight),
    () => getDecisionsInRange(types, startHeight, endHeight, { force: options.force }),
    { ttlMs: 5 * 60_000, force: options.force }
  );
}

/** The marks for one batch, kept for the session (key `<kind>marks:<first>:<last>:<count>`). */
function loadBatch(kind: MarkedKind, batch: readonly TxRow[]): Promise<Map<string, boolean>> {
  const first = batch[0]?.signature ?? '';
  const last = batch[batch.length - 1]?.signature ?? '';
  return fetchQuery(`${kind}marks:${first}:${last}:${batch.length}`, () => MARK[kind](batch), {
    ttlMs: 30 * 60_000,
  });
}

export function marksKey(kind: MarkedKind, rows: readonly TxRow[], batches: number): string {
  return `${kind}marks-upto:${rows[0]?.signature ?? ''}:${rows.length}:${batches}`;
}

/**
 * Marks for the newest `batches` × MARK_BATCH rows among `rows` (newest
 * first, all of one kind; key marksKey). Batches already marked come from
 * the cache, so asking for one more reads only the new one.
 */
export function loadMarks(
  kind: MarkedKind,
  rows: readonly TxRow[],
  batches: number
): Promise<Map<string, boolean>> {
  return fetchQuery(
    marksKey(kind, rows, batches),
    async () => {
      const parts: Array<Promise<Map<string, boolean>>> = [];
      for (let i = 0; i < batches && i * MARK_BATCH < rows.length; i++)
        parts.push(loadBatch(kind, rows.slice(i * MARK_BATCH, (i + 1) * MARK_BATCH)));
      const marks = new Map<string, boolean>();
      for (const part of await Promise.all(parts)) for (const [k, v] of part) marks.set(k, v);
      return marks;
    },
    { ttlMs: 30 * 60_000 }
  );
}
