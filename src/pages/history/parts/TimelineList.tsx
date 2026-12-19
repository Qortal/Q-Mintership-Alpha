/**
 * MINTER events as a list, grouped by month: what happened (or was only
 * proposed), to whom, when, and which Minter Admin proposed it. Proposals
 * that didn't happen carry a chip saying so. Every decision links to its own
 * page (/decisions/<signature>): open ones to sign or follow, decided ones
 * to see how they ended and whose answers counted. Joins and leaves need no
 * decision, so they have no link. Core's answer leaves the invitee out of a
 * cancelled invite: its row reads it from the transaction's bytes once it
 * comes near the screen (hooks/useDecisionSubject.ts), so a long list or an
 * opened line of many reads only what is seen.
 *
 * With `groupAlike` (the Explorer's Mintership tab), events of one kind
 * that ended the same way the same day are one line ("Made a Minter Admin ·
 * 12 accounts") that opens to each of them (alikeEvents.ts).
 *
 * With `polls` (History, for Minter Admins), the closed Minter Admin polls
 * are rows among the events, by when voting ended, each linking to its page.
 */
import { Fragment, useId, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, ButtonBase, Link, Typography, type ChipProps } from '@mui/material';
import { alpha, styled, useTheme } from '@mui/material/styles';
import type { SvgIconComponent } from '@mui/icons-material';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import HourglassEmptyOutlinedIcon from '@mui/icons-material/HourglassEmptyOutlined';
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined';
import LockOpenOutlinedIcon from '@mui/icons-material/LockOpenOutlined';
import LoginOutlinedIcon from '@mui/icons-material/LoginOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import PersonRemoveOutlinedIcon from '@mui/icons-material/PersonRemoveOutlined';
import PollOutlinedIcon from '@mui/icons-material/PollOutlined';
import RemoveModeratorOutlinedIcon from '@mui/icons-material/RemoveModeratorOutlined';
import { primarySoft } from '../../../hub-theme';
import { OUTCOME_LABEL, type TimelineEvent, type TimelineKind } from '../../../data/timeline';
import { PersonChip, PersonInline } from '../../../components/common/Person';
import { ExpandChevron } from '../../../components/common/ExpandChevron';
import { SmoothReveal } from '../../../components/common/SmoothReveal';
import { CARD_MAX, flowColumns, SECTION_COLUMN } from '../../../components/layout/flowColumns';
import { alikeEvents } from './alikeEvents';
import { ToneChip } from '../../../components/common/Section';
import { useDecisionSubject } from '../../../hooks/useDecisionSubject';
import { useDisplayName } from '../../../hooks/useDisplayName';
import { useInView } from '../../../hooks/useInView';
import { adminPollPath, decisionPath, nominationPath } from '../../../routes/paths';
import { formatCount, formatDate, formatRelative } from '../../../utils/format';

const ICON: Record<TimelineKind, SvgIconComponent> = {
  invite: PersonAddAlt1OutlinedIcon,
  join: LoginOutlinedIcon,
  leave: LogoutOutlinedIcon,
  kick: PersonRemoveOutlinedIcon,
  ban: BlockOutlinedIcon,
  cancelBan: LockOpenOutlinedIcon,
  addAdmin: AdminPanelSettingsOutlinedIcon,
  removeAdmin: RemoveModeratorOutlinedIcon,
  cancelInvite: CancelOutlinedIcon,
  other: HowToRegOutlinedIcon,
};

const OUTCOME_CHIP: Record<
  Exclude<TimelineEvent['outcome'], 'done'>,
  { color: ChipProps['color']; variant: ChipProps['variant'] }
> = {
  pending: { color: 'primary', variant: 'filled' },
  expired: { color: 'default', variant: 'outlined' },
  rejected: { color: 'error', variant: 'outlined' },
};

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

/** A card whose rows bring their own padding (lists of events and comments). */
export const ListCard = styled('div')(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: theme.shape.borderRadius,
  overflow: 'hidden',
  minWidth: 0,
}));

function EventIcon({ event }: { event: TimelineEvent }) {
  const theme = useTheme();
  const Icon =
    event.outcome === 'pending' ? HourglassEmptyOutlinedIcon : (ICON[event.kind] ?? ICON.other);
  const tone =
    event.tone === 'good'
      ? theme.palette.success.main
      : event.tone === 'bad'
        ? theme.palette.error.main
        : null;
  return (
    <Box
      aria-hidden
      sx={{
        width: 36,
        height: 36,
        flexShrink: 0,
        borderRadius: '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: tone ? alpha(tone, 0.14) : primarySoft(theme),
        color: tone ?? theme.palette.primary.main,
      }}
    >
      <Icon sx={{ fontSize: 20 }} />
    </Box>
  );
}

/** "12 Oct 2026", "expired 12 Oct 2026" or "rejected 12 Oct 2026": when it was decided. */
function decidedOn(event: TimelineEvent): string {
  const date = formatDate(event.at);
  if (event.outcome === 'expired') return `expired ${date}`;
  if (event.outcome === 'rejected') return `rejected ${date}`;
  return date;
}

function when(event: TimelineEvent, nowMs: number): string {
  if (event.outcome === 'pending') return `Proposed ${formatRelative(event.proposedAt, nowMs)}`;
  const decided = decidedOn(event);
  return decided.charAt(0).toUpperCase() + decided.slice(1);
}

/** A link under the event, with a 44 px tap target that doesn't widen the row's gaps. */
const ROW_LINK_SX = {
  alignSelf: 'flex-start',
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
  my: -1,
} as const;

/**
 * A decided event's link to its decision's page. Its name says which one
 * ("Open the decision: Approved for MINTER, Ada, 3 Oct 2026"), as a list
 * can hold several of the same kind; it starts with the words on screen.
 */
function DecidedLink({ event, subject }: { event: TimelineEvent; subject: string | null }) {
  const who = useDisplayName(subject ?? '', subject ? undefined : null);
  const what = [event.title, subject ? who.label : null, decidedOn(event)]
    .filter(Boolean)
    .join(', ');
  return (
    <Link
      component={RouterLink}
      to={decisionPath(event.signature)}
      variant="body2"
      aria-label={`Open the decision: ${what}`}
      sx={ROW_LINK_SX}
    >
      Open the decision
    </Link>
  );
}

function TimelineItem({
  event,
  showSubject,
  showProposer,
  nowMs,
  fresh = false,
  proposerOf,
}: {
  event: TimelineEvent;
  showSubject: boolean;
  showProposer: boolean;
  nowMs: number;
  /** New since the reader last looked: tinted, with an edge and a "New" chip. */
  fresh?: boolean;
  /** Who proposed it when not its creator: an invite's nominator (TimelineListProps). */
  proposerOf?: (event: TimelineEvent) => string | null;
}) {
  // A cancelled invite's invitee, from its bytes once the row comes near the screen.
  const [node, setNode] = useState<HTMLLIElement | null>(null);
  const near = useInView(event.kind === 'cancelInvite' && !event.subject ? node : null);
  const subject = useDecisionSubject(event, near);
  const by = proposerOf?.(event) ?? event.creator;
  const proposer =
    showProposer && by && event.kind !== 'join' && event.kind !== 'leave' ? by : null;
  const chip = event.outcome === 'done' ? null : OUTCOME_CHIP[event.outcome];
  return (
    <Box
      component="li"
      ref={setNode}
      data-new={fresh ? '' : undefined}
      sx={(theme) => ({
        display: 'flex',
        gap: 1.5,
        py: 1.5,
        px: { xs: 1.5, sm: 2 },
        '& + &': { borderTop: 1, borderColor: 'divider' },
        ...(fresh
          ? {
              bgcolor: alpha(
                theme.palette.primary.main,
                theme.palette.mode === 'dark' ? 0.14 : 0.08
              ),
              boxShadow: `inset 4px 0 0 ${theme.palette.primary.main}`,
              // Outlined chips keep the card's own background, so their words keep their contrast.
              '& .MuiChip-outlined': { bgcolor: 'background.paper' },
            }
          : {}),
      })}
    >
      <EventIcon event={event} />
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{event.title}</Typography>
          {fresh ? <ToneChip size="small" label="New" color="primary" variant="filled" /> : null}
          {chip ? (
            <ToneChip
              size="small"
              label={OUTCOME_LABEL[event.outcome as keyof typeof OUTCOME_LABEL]}
              color={chip.color}
              variant={chip.variant}
            />
          ) : null}
        </Box>
        {showSubject && subject ? <PersonChip address={subject} size={28} /> : null}
        <Typography component="div" variant="body2" color="text.secondary">
          {when(event, nowMs)}
          {proposer && proposer !== subject ? (
            <>
              {event.outcome === 'pending' ? ' by ' : ' · proposed by '}
              <PersonInline address={proposer} />
            </>
          ) : null}
        </Typography>
        {event.detail || event.reason ? (
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            {[event.detail, event.reason ? `Reason: “${event.reason}”` : null]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
        ) : null}
        {event.outcome === 'pending' ? (
          <Link
            component={RouterLink}
            to={decisionPath(event.signature)}
            variant="body2"
            sx={ROW_LINK_SX}
          >
            See it in Decisions
          </Link>
        ) : event.kind !== 'join' && event.kind !== 'leave' ? (
          <DecidedLink event={event} subject={subject} />
        ) : null}
      </Box>
    </Box>
  );
}

/** Events of one kind that ended the same way the same day: one line, opening to each. */
function TimelineGroup({
  events,
  showSubject,
  showProposer,
  nowMs,
  proposerOf,
}: {
  events: TimelineEvent[];
  showSubject: boolean;
  showProposer: boolean;
  nowMs: number;
  proposerOf?: (event: TimelineEvent) => string | null;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const first = events[0];
  const chip = first.outcome === 'done' ? null : OUTCOME_CHIP[first.outcome];
  const subjects = [
    ...new Set(events.map((e) => e.subject).filter((s): s is string => Boolean(s))),
  ];
  const named = subjects.slice(0, 3);
  const many = showSubject && subjects.length > 1;
  return (
    <Box component="li">
      <ButtonBase
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        sx={{
          width: '100%',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'flex-start',
          gap: 1.5,
          py: 1.5,
          px: { xs: 1.5, sm: 2 },
          textAlign: 'left',
          '&:hover': { bgcolor: 'action.hover' },
          '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main', outlineOffset: -2 },
        }}
      >
        <EventIcon event={first} />
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
              {first.title}
            </Typography>
            <Box
              component="span"
              sx={(theme) => ({
                ...theme.typography.body2,
                fontWeight: 700,
                px: 0.75,
                py: 0.25,
                borderRadius: 999,
                bgcolor: primarySoft(theme),
                whiteSpace: 'nowrap',
              })}
            >
              {many
                ? `${formatCount(subjects.length)} accounts`
                : `${formatCount(events.length)} times`}
            </Box>
            {chip ? (
              <ToneChip
                size="small"
                label={OUTCOME_LABEL[first.outcome as keyof typeof OUTCOME_LABEL]}
                color={chip.color}
                variant={chip.variant}
              />
            ) : null}
          </Box>
          {many ? (
            <Typography component="div" variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {named.map((address, i) => (
                <Fragment key={address}>
                  {i > 0
                    ? i === named.length - 1 && subjects.length === named.length
                      ? ' and '
                      : ', '
                    : null}
                  <PersonInline address={address} />
                </Fragment>
              ))}
              {subjects.length > named.length
                ? ` and ${formatCount(subjects.length - named.length)} more`
                : null}
            </Typography>
          ) : null}
          <Typography variant="body2" color="text.secondary">
            {when(first, nowMs)}
          </Typography>
        </Box>
        <ExpandChevron open={open} />
      </ButtonBase>
      <SmoothReveal open={open}>
        <Box
          component="ul"
          id={panelId}
          aria-label={`${first.title}: ${formatCount(events.length)}`}
          sx={{
            listStyle: 'none',
            m: 0,
            p: 0,
            ml: { xs: 2, sm: 4 },
            borderLeft: 2,
            borderTop: 1,
            borderColor: 'divider',
          }}
        >
          {events.map((event) => (
            <TimelineItem
              key={event.signature}
              event={event}
              showSubject={showSubject}
              showProposer={showProposer}
              nowMs={nowMs}
              proposerOf={proposerOf}
            />
          ))}
        </Box>
      </SmoothReveal>
    </Box>
  );
}

/** A closed Minter Admin poll as History's timeline shows it (parts/ClosedPolls.tsx). */
export interface TimelinePoll {
  id: string;
  question: string;
  /** When voting ended (ms). */
  at: number;
  /** The Minter Admin who asked. */
  askedBy: string;
  /** "Yes 3 · No 1 · Neutral 1", in the poll's own answers' words. */
  result: string;
  /** "You voted Neutral", "Your vote came after the end", or null. */
  mine: string | null;
}

/**
 * A closed Minter Admin poll among the events: the question, when voting
 * ended and who asked, the result and the viewer's vote, and its own page.
 */
function PollItem({ poll }: { poll: TimelinePoll }) {
  const theme = useTheme();
  return (
    <Box
      component="li"
      sx={{
        display: 'flex',
        gap: 1.5,
        py: 1.5,
        px: { xs: 1.5, sm: 2 },
        '& + &': { borderTop: 1, borderColor: 'divider' },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 36,
          height: 36,
          flexShrink: 0,
          borderRadius: '50%',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: primarySoft(theme),
          color: theme.palette.primary.main,
        }}
      >
        <PollOutlinedIcon sx={{ fontSize: 20 }} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <Typography sx={{ fontWeight: 600 }}>Minter Admin poll</Typography>
          <ToneChip
            size="small"
            variant="outlined"
            icon={<LockOutlinedIcon />}
            label="Minter Admins only"
          />
        </Box>
        <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{poll.question}</Typography>
        <Typography component="div" variant="body2" color="text.secondary">
          Closed {formatDate(poll.at)} · asked by <PersonInline address={poll.askedBy} />
        </Typography>
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          {poll.mine ? `${poll.result} · ${poll.mine}` : poll.result}
        </Typography>
        <Link
          component={RouterLink}
          to={adminPollPath(poll.id)}
          variant="body2"
          aria-label={`Open the poll: ${poll.question}`}
          sx={ROW_LINK_SX}
        >
          Open the poll
        </Link>
      </Box>
    </Box>
  );
}

/**
 * A nomination no Minter Admin signed in time, as History's
 * timeline shows it (ChainHistory; rules/nomination.ts lapsedRounds).
 */
export interface TimelineLapsed {
  nominee: string;
  /** Who nominated, the first first, then any others in the round. */
  nominators: string[];
  /** When it was nominated (its first record, ms). */
  nominatedAt: number;
  /** When its wait ran out (ms). */
  at: number;
}

/**
 * A lapsed nomination among the events, shaped like an invite's row: who it
 * was for, when it lapsed and who nominated them, and the nomination's page.
 */
function LapsedItem({ lapsed }: { lapsed: TimelineLapsed }) {
  const theme = useTheme();
  const [first, ...others] = lapsed.nominators;
  return (
    <Box
      component="li"
      sx={{
        display: 'flex',
        gap: 1.5,
        py: 1.5,
        px: { xs: 1.5, sm: 2 },
        '& + &': { borderTop: 1, borderColor: 'divider' },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 36,
          height: 36,
          flexShrink: 0,
          borderRadius: '50%',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: primarySoft(theme),
          color: theme.palette.primary.main,
        }}
      >
        <PersonAddAlt1OutlinedIcon sx={{ fontSize: 20 }} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <Typography sx={{ fontWeight: 600 }}>Nominated for MINTER</Typography>
          <ToneChip size="small" label="Lapsed" color="default" variant="outlined" />
        </Box>
        <PersonChip address={lapsed.nominee} size={28} />
        <Typography component="div" variant="body2" color="text.secondary">
          Lapsed {formatDate(lapsed.at)}
          {first ? (
            <>
              {' · nominated by '}
              <PersonInline address={first} />
              {others.length ? ` and ${formatCount(others.length)} more` : ''}
            </>
          ) : null}
          {` on ${formatDate(lapsed.nominatedAt)}`}
        </Typography>
        <Typography variant="body2">
          No Minter Admin signed it within the waiting window.
        </Typography>
        <Link
          component={RouterLink}
          to={nominationPath(lapsed.nominee)}
          variant="body2"
          sx={ROW_LINK_SX}
        >
          Open the nomination
        </Link>
      </Box>
    </Box>
  );
}

export interface TimelineListProps {
  events: TimelineEvent[];
  /** Closed Minter Admin polls among the events, by when voting ended (History). */
  polls?: readonly TimelinePoll[];
  /** Nominations that lapsed, among the events, by when their wait ran out (History). */
  lapsed?: readonly TimelineLapsed[];
  /** Show who each event is about (History); a person page leaves it out. */
  showSubject?: boolean;
  /** Show which Minter Admin proposed each (default true; off on an admin's own list). */
  showProposer?: boolean;
  nowMs: number;
  /** A label for the list, read by screen readers. */
  label: string;
  /** Events of one kind that ended the same way the same day as one line (the Explorer). */
  groupAlike?: boolean;
  /** New since this person last looked (a Minter Admin's History): marked so. */
  isNew?: (event: TimelineEvent) => boolean;
  /**
   * Who proposed an event when that isn't its transaction's creator: a MINTER
   * invite that answered a nomination was proposed by its nominator, and its
   * creator gave the first approval (data/nominations.ts inviteProposers).
   */
  proposerOf?: (event: TimelineEvent) => string | null;
}

/** Events newest first, under a small month heading each. */
export function TimelineList({
  events,
  polls = [],
  lapsed = [],
  showSubject = false,
  showProposer = true,
  nowMs,
  label,
  groupAlike = false,
  isNew,
  proposerOf,
}: TimelineListProps) {
  const items: Array<{
    at: number;
    event?: TimelineEvent;
    poll?: TimelinePoll;
    lapsed?: TimelineLapsed;
  }> = [
    ...events.map((event) => ({ at: event.at, event })),
    ...polls.map((poll) => ({ at: poll.at, poll })),
    ...lapsed.map((row) => ({ at: row.at, lapsed: row })),
  ];
  // Newest first; events keep their own order among themselves.
  if (polls.length || lapsed.length) items.sort((a, b) => b.at - a.at);
  const months: Array<{ month: string; items: typeof items }> = [];
  for (const item of items) {
    const month = MONTH.format(new Date(item.at));
    const last = months[months.length - 1];
    if (last && last.month === month) last.items.push(item);
    else months.push({ month, items: [item] });
  }
  const row = (event: TimelineEvent) => (
    <TimelineItem
      key={event.signature}
      event={event}
      showSubject={showSubject}
      showProposer={showProposer}
      nowMs={nowMs}
      fresh={Boolean(isNew?.(event))}
      proposerOf={proposerOf}
    />
  );
  return (
    // A month under another; side by side in Full window on a big screen, newest first, and
    // never more columns than months, so two months share the row (crowetic, 2026-12-19).
    <Box
      aria-label={label}
      role="group"
      sx={{ ...flowColumns(SECTION_COLUMN, { cards: months.length, max: CARD_MAX }), gap: 1 }}
    >
      {months.map(({ month, items: list }) => (
        <Box key={month} sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ fontWeight: 700, px: 0.5, mt: 0.5 }}
          >
            {month}
          </Typography>
          <ListCard>
            <Box
              component="ul"
              sx={{
                listStyle: 'none',
                m: 0,
                p: 0,
                '& > li + li': { borderTop: 1, borderColor: 'divider' },
              }}
            >
              {groupAlike
                ? alikeEvents(list.flatMap((item) => (item.event ? [item.event] : []))).map(
                    (run) =>
                      run.length > 1 ? (
                        <TimelineGroup
                          key={run[0].signature}
                          events={run}
                          showSubject={showSubject}
                          showProposer={showProposer}
                          nowMs={nowMs}
                          proposerOf={proposerOf}
                        />
                      ) : (
                        row(run[0])
                      )
                  )
                : list.map((item) =>
                    item.poll ? (
                      <PollItem key={`poll-${item.poll.id}`} poll={item.poll} />
                    ) : item.lapsed ? (
                      <LapsedItem
                        key={`lapsed-${item.lapsed.nominee}-${item.lapsed.nominatedAt}`}
                        lapsed={item.lapsed}
                      />
                    ) : (
                      row(item.event as TimelineEvent)
                    )
                  )}
            </Box>
          </ListCard>
        </Box>
      ))}
    </Box>
  );
}
