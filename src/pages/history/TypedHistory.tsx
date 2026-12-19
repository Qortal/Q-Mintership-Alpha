/**
 * History → On chain, one type of decision: that type over the period, one
 * search by type (data/historySearch.ts; what came before group approval, a
 * few weeks of blocks a search), newest first, 20 at a time. The
 * search starts a signing window before the period, so a proposal decided
 * inside it is there too, and the events are cut at the period's start by
 * when they were decided. Kicks and declined join
 * requests are both GROUP_KICK: they are told apart from each person's own
 * history a batch at a time, as the list needs more, and so are approved
 * invites that added someone at once. Events History's newest window already
 * has are taken from it, with their target changes.
 */
import { useEffect, useMemo, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { blockAtTimeKey, getBlockAtTime } from '../../data/chain';
import {
  MARK_BATCH,
  loadMarks,
  loadTypedHistory,
  marksKey,
  typedHistoryKey,
  type MarkedKind,
} from '../../data/historySearch';
import {
  buildTimeline,
  isAppliedInvite,
  withDeclineMarks,
  withInviteMarks,
  type HistoryAnchor,
  type TimelineContext,
  type TimelineEvent,
} from '../../data/timeline';
import type { GroupTxType, TxRow } from '../../data/types';
import { useQuery } from '../../hooks/useQuery';
import {
  EmptyState,
  ErrorState,
  ListSkeleton,
  TruncatedNote,
} from '../../components/common/states';
import { formatCount, plural } from '../../utils/format';
import { historyFilterLabel, matchesHistoryFilter, type HistoryFilter } from './historyFilters';
import { TimelineList } from './parts/TimelineList';

/** Events shown at first, and added by each "Show more". */
export const TYPED_PAGE = 20;

export function TypedHistory({
  anchor,
  filter,
  types,
  startMs,
  scope,
  ctx,
  known,
  nowMs,
  longer,
  earliest,
  isNew,
  proposerOf,
  onLonger,
}: {
  anchor: HistoryAnchor;
  filter: HistoryFilter;
  types: readonly GroupTxType[];
  /** The period's start (ms). */
  startMs: number;
  /** "in the last 60 days", "since 3 Jan 2026", … */
  scope: string;
  ctx: TimelineContext;
  /** Events History's windows already hold (with their target changes). */
  known: readonly TimelineEvent[];
  nowMs: number;
  /** New since this Minter Admin last looked: marked so (ChainHistory). */
  isNew?: (event: TimelineEvent) => boolean;
  /** An invite's nominator, when it answered a nomination (TimelineList). */
  proposerOf?: (event: TimelineEvent) => string | null;
  /** "Show the last 60 days": the next longer period, offered when this one is empty (none after a year). */
  longer: string | null;
  /** MINTER's creation: a period that starts there (Scan all History) has nothing earlier. */
  earliest?: number;
  onLonger: () => void;
}) {
  const label = historyFilterLabel(filter);
  const [shown, setShown] = useState(TYPED_PAGE);

  const startBlock = useQuery(blockAtTimeKey(startMs), () => getBlockAtTime(startMs));
  const fromHeight = startBlock.data
    ? Math.max(1, startBlock.data.height + 1 - ctx.maximumBlockDelay)
    : null;
  const rowsQ = useQuery(
    fromHeight === null ? null : typedHistoryKey(types, fromHeight, anchor.height),
    (force) => loadTypedHistory(types, fromHeight as number, anchor.height, { force })
  );

  // Kicks, and approved invites: told apart a batch at a time, newest first.
  const kind: MarkedKind | null =
    filter === 'declined' || filter === 'removal' ? 'kick' : filter === 'invite' ? 'invite' : null;
  const toMark = useMemo<TxRow[]>(
    () =>
      kind && rowsQ.data
        ? rowsQ.data.rows.filter((tx) =>
            kind === 'kick' ? tx.type === 'GROUP_KICK' : isAppliedInvite(tx)
          )
        : [],
    [kind, rowsQ.data]
  );
  const [batches, setBatches] = useState(1);
  const marksQ = useQuery(kind && rowsQ.data ? marksKey(kind, toMark, batches) : null, () =>
    loadMarks(kind as MarkedKind, toMark, batches)
  );
  // Keep what is marked on screen while the next batch is read.
  const [marked, setMarked] = useState<{ marks: Map<string, boolean>; batches: number } | null>(
    null
  );
  useEffect(() => {
    if (marksQ.data) setMarked({ marks: marksQ.data, batches });
  }, [marksQ.data, batches]);
  const checked = kind && marked ? Math.min(toMark.length, marked.batches * MARK_BATCH) : 0;
  const moreToCheck = kind !== null && checked < toMark.length;

  const events = useMemo<TimelineEvent[] | null>(() => {
    if (!rowsQ.data) return null;
    let rows = rowsQ.data.rows;
    if (kind) {
      if (!marked) return null;
      if (kind === 'kick') rows = withDeclineMarks(toMark.slice(0, checked), marked.marks);
      else {
        // Every invite newer than the newest approved one not checked yet.
        const next = toMark[checked];
        rows = withInviteMarks(next ? rows.slice(0, rows.indexOf(next)) : rows, marked.marks);
      }
    }
    const fromWindows = new Map(known.map((e) => [e.signature, e]));
    return buildTimeline(rows, ctx)
      .filter((e) => e.outcome !== 'pending')
      .map((e) => fromWindows.get(e.signature) ?? e)
      .filter((e) => matchesHistoryFilter(e, filter))
      .filter((e) => e.at >= startMs);
  }, [rowsQ.data, kind, marked, toMark, checked, known, ctx, filter, startMs]);

  // Mark more while the list has fewer than it shows.
  const marking = kind !== null && marksQ.fetching;
  useEffect(() => {
    if (events && events.length < shown && moreToCheck && !marking && marked?.batches === batches)
      setBatches((b) => b + 1);
  }, [events, shown, moreToCheck, marking, marked, batches]);

  const error = startBlock.error ?? rowsQ.error ?? marksQ.error;
  if (!events && (startBlock.isError || rowsQ.isError || marksQ.isError)) {
    return (
      <ErrorState
        title={`Couldn't search MINTER's history for ${label.toLowerCase()}.`}
        error={error}
        onRetry={() =>
          void (startBlock.isError
            ? startBlock.refetch()
            : rowsQ.isError
              ? rowsQ.refetch()
              : marksQ.refetch())
        }
      />
    );
  }
  if (!events) {
    return <ListSkeleton count={3} label={`Searching MINTER's history: ${label}`} />;
  }
  if (!events.length && !moreToCheck) {
    return (
      <EmptyState
        title={`Nothing under “${label}” ${scope}.`}
        description={
          longer || startMs <= (earliest ?? 0)
            ? undefined
            : 'Pick an earlier date in When to search further back.'
        }
        actionLabel={longer ?? undefined}
        onAction={longer ? onLonger : undefined}
      />
    );
  }

  return (
    <>
      {events.length ? (
        <TimelineList
          events={events.slice(0, shown)}
          showSubject
          nowMs={nowMs}
          label={`MINTER events: ${label}, newest first`}
          isNew={isNew}
          proposerOf={proposerOf}
        />
      ) : null}
      {rowsQ.data?.truncated ? <TruncatedNote what={`these ${label.toLowerCase()}`} /> : null}
      {marksQ.isError ? (
        <ErrorState
          compact
          title={`Couldn't check older ${kind === 'invite' ? 'invites' : 'kicks'}.`}
          error={marksQ.error}
          onRetry={() => void marksQ.refetch()}
        />
      ) : null}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 200px' }}>
          {moreToCheck
            ? `${plural(events.length, 'event')} so far: checked the newest ${formatCount(checked)} of ${plural(toMark.length, kind === 'invite' ? 'approved invite' : 'kick')} ${scope}.`
            : `${plural(events.length, 'event')} ${scope}.`}
        </Typography>
        {events.length > shown || moreToCheck ? (
          <Button
            variant="outlined"
            onClick={() => setShown((n) => n + TYPED_PAGE)}
            disabled={marking && events.length <= shown}
            sx={{ minHeight: 44 }}
          >
            {marking && events.length <= shown ? 'Checking…' : 'Show more'}
          </Button>
        ) : longer ? (
          <Button variant="outlined" onClick={onLonger} sx={{ minHeight: 44 }}>
            {longer}
          </Button>
        ) : null}
      </Box>
    </>
  );
}
