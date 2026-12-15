/**
 * One Minter Admin poll: the question and its details, who asked (and who
 * shared it, when the viewer reads a share's copy), when it ends, who voted
 * each of its answers in columns (as a decision's answers: Yes, No and
 * Neutral unless the asker gave their own, two to six, each green, red or
 * neutral), the viewer's own vote, "Share with N Minter Admins added
 * since", Copy link and the encrypted comments. While it is open, each
 * column's heading is the button to vote that answer or change to it (each
 * one Hub step; the viewer's own answer stays a heading), as a decision's
 * Approve and Reject are. Advisory only: there is no pass or fail.
 */
import { lazy, Suspense, useId, useState, type ReactNode } from 'react';
import { Box, Button, Chip, Typography } from '@mui/material';
import ChatBubbleOutlineOutlinedIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import CheckCircleOutlineOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import RemoveCircleOutlineOutlinedIcon from '@mui/icons-material/RemoveCircleOutlineOutlined';
import { CopyLinkButton } from '../../components/common/CopyLinkButton';
import { PersonInline } from '../../components/common/Person';
import {
  PeopleColumns,
  type ColumnAction,
  type ColumnTone,
} from '../../components/decision/AnswerColumns';
import { Card, ToneChip } from '../../components/common/Section';
import { ListSkeleton } from '../../components/common/states';
import { ExpandChevron } from '../../components/common/ExpandChevron';
import { SmoothReveal } from '../../components/common/SmoothReveal';
import { DoneChip } from '../../components/decision/DecisionParts';
import {
  pollAnswers,
  type AnswerTone,
  type PollAnswer,
  type PollVote,
} from '../../data/adminPollRecords';
import { adminPollPath } from '../../routes/paths';
import type { PendingShare, PendingVote } from '../../state/adminPolls';
import { usePendingPollWrites } from '../../state/adminPolls';
import { formatCount, formatRelative, plural } from '../../utils/format';
import type { PollAuthor } from '../../writes/adminPolls';
import { NeedsName } from './NeedsName';
import {
  ADVISORY,
  CLOSING_TEXT,
  MY_LATE_TEXT,
  adminPollCardId,
  endBlockText,
  endText,
  myVoteView,
  notVotedText,
  shareLabel,
  unlistedText,
  unreadText,
  voteClosing,
  type ShownPoll,
} from './adminPollUi';
import { FramedText } from '../../components/common/FramedText';

const AdminPollComments = lazy(() => import('./AdminPollComments'));

export interface AdminPollCardProps {
  view: ShownPoll;
  now: number;
  /** The signed-in Minter Admin. */
  author: PollAuthor;
  /** How many Minter Admins can sign now (what a write is encrypted to). */
  admins: number;
  pendingVote?: PendingVote;
  pendingShare?: PendingShare;
  onVote: (view: ShownPoll, vote: PollVote) => void;
  onShare: (view: ShownPoll) => void;
  /** Start with the comments open (the poll's own page). */
  commentsOpen?: boolean;
  /** Copy link on the card (not on the poll's own page, where the header has it). */
  copyLink?: boolean;
}

export function AdminPollCard({
  view,
  now,
  author,
  admins,
  pendingVote,
  pendingShare,
  onVote,
  onShare,
  commentsOpen = false,
  copyLink = true,
}: AdminPollCardProps) {
  const { poll } = view;
  const title = `Minter Admin poll: ${poll.question}`;
  const mine = myVoteView(view, pendingVote);
  const sharing = pendingShare && pendingShare.status !== 'failed';
  // Votes the viewer can't read are votes all the same.
  const voted = view.votes.length + view.unread.length;
  const unlisted = view.votes.filter((v) => v.unlisted).length;
  // In the last minutes no vote is started: it could land after the end.
  const closing = voteClosing(view, now);
  // Votes and shares are published under a name: without one, say so instead.
  const nameless = !author.name;
  const voting = view.open && !view.publishing && !closing && !nameless;
  const myRow =
    Boolean(mine.label) ||
    !view.open ||
    (closing && !view.publishing) ||
    (nameless && (view.open || view.missing.length > 0) && !view.publishing) ||
    mine.failed;

  return (
    <Card
      as="article"
      id={adminPollCardId(view.id)}
      tabIndex={-1}
      aria-label={title}
      sx={(theme) => ({
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        outline: 'none',
        scrollMarginTop: 'calc(var(--qmp-header-offset, 0px) + 16px)',
        '&:focus-visible': { boxShadow: `0 0 0 2px ${theme.palette.primary.main}` },
      })}
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
        <ToneChip
          size="small"
          label={view.open ? 'Open' : 'Closed'}
          color={view.open ? 'primary' : 'default'}
          variant={view.open ? 'filled' : 'outlined'}
        />
        <Chip
          size="small"
          variant="outlined"
          icon={<LockOutlinedIcon aria-hidden />}
          label="Minter Admins only"
        />
        {view.publishing ? <Chip size="small" variant="outlined" label="Publishing…" /> : null}
      </Box>

      <Typography component="h3" sx={{ fontWeight: 700, fontSize: 16, overflowWrap: 'anywhere' }}>
        {poll.question}
      </Typography>
      <Typography component="div" variant="body2" color="text.secondary">
        Asked by <PersonInline address={view.publisher.address} name={view.publisher.name} />{' '}
        {formatRelative(view.postedAt, now)}
        {view.sharedBy ? (
          <>
            {' '}
            · Shared by <PersonInline address={view.sharedBy.address} name={view.sharedBy.name} />:
            you read their copy.
          </>
        ) : null}
      </Typography>
      {poll.details ? <FramedText text={poll.details} /> : null}

      <Typography
        variant="body2"
        sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, overflowWrap: 'anywhere' }}
      >
        <ScheduleOutlinedIcon aria-hidden sx={{ fontSize: 18, mt: '1px' }} />
        <span>
          {endText(poll, now)} ({endBlockText(poll)})
        </span>
      </Typography>

      <VoteColumns
        view={view}
        voting={
          voting
            ? {
                current: mine.vote,
                sending: mine.sending ? (pendingVote?.vote ?? null) : null,
                onVote: (vote) => onVote(view, vote),
              }
            : null
        }
      />
      {view.unread.length ? (
        <Typography variant="body2" color="text.secondary">
          {unreadText(view.unread.length)}
        </Typography>
      ) : null}
      {unlisted ? (
        <Typography variant="body2" color="text.secondary">
          {unlistedText(unlisted)}
        </Typography>
      ) : null}
      {view.open && !view.publishing ? (
        <Typography variant="body2" color="text.secondary">
          {notVotedText(voted, admins) ?? 'Every Minter Admin has voted.'}
        </Typography>
      ) : null}
      {!view.open && view.late.length ? (
        <Typography variant="body2" color="text.secondary">
          {view.late.length === 1
            ? '1 vote came after the end and doesn’t count.'
            : `${formatCount(view.late.length)} votes came after the end and don’t count.`}
        </Typography>
      ) : null}
      <Typography variant="body2" color="text.secondary">
        {ADVISORY}
      </Typography>

      {myRow ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          {mine.label ? (
            <DoneChip label={mine.label} settled={mine.settled} />
          ) : !view.open ? (
            <Typography variant="body2" color="text.secondary">
              {view.myLate ? MY_LATE_TEXT : 'You didn’t vote.'}
            </Typography>
          ) : null}
          {closing && !view.publishing ? (
            <Typography variant="body2" color="text.secondary" sx={{ flexBasis: '100%' }}>
              {CLOSING_TEXT}
            </Typography>
          ) : nameless && (view.open || view.missing.length) && !view.publishing ? (
            <NeedsName
              address={author.address}
              title="Voting and sharing need a registered name"
              text="Votes and shared copies are published on QDN under a name, so the Minter Admins can see whose they are."
            />
          ) : null}
          {mine.failed ? (
            <Typography variant="body2" sx={{ flexBasis: '100%' }}>
              Your last vote hasn’t shown up yet. Wait a minute before voting again.
            </Typography>
          ) : null}
        </Box>
      ) : null}

      {view.missing.length && !view.publishing && !nameless ? (
        <Box>
          {sharing ? (
            <DoneChip label="Shared ✓ (confirming…)" settled={false} />
          ) : (
            <Button
              variant="outlined"
              startIcon={<ShareOutlinedIcon />}
              onClick={() => onShare(view)}
              aria-label={`${shareLabel(view.missing.length)}: ${poll.question}`}
              sx={{ minHeight: 44, textAlign: 'left' }}
            >
              {shareLabel(view.missing.length)}
            </Button>
          )}
        </Box>
      ) : null}

      {copyLink && !view.publishing ? (
        <Box sx={{ display: 'flex', mt: -0.5, ml: -1 }}>
          <CopyLinkButton
            variant="text"
            path={adminPollPath(view.id)}
            what={`the poll ${poll.question}`}
          />
        </Box>
      ) : null}

      {view.publishing ? null : (
        <PollComments
          view={view}
          author={author}
          admins={admins}
          label={poll.question}
          defaultOpen={commentsOpen}
        />
      )}
    </Card>
  );
}

const TONE_COLUMN: Record<AnswerTone, ColumnTone> = {
  green: 'success',
  red: 'error',
  neutral: 'neutral',
};
const TONE_ICON: Record<AnswerTone, ReactNode> = {
  green: <CheckCircleOutlineOutlinedIcon aria-hidden />,
  red: <CancelOutlinedIcon aria-hidden />,
  neutral: <RemoveCircleOutlineOutlinedIcon aria-hidden />,
};

/** The viewer's voting, in the columns' headings. */
interface Voting {
  /** Their counted vote (or the one confirming): that column stays a heading. */
  current: PollVote | null;
  /** The answer Hub is sending now: every heading waits, this one says so. */
  sending: PollVote | null;
  onVote: (vote: PollVote) => void;
}

/**
 * Its answers side by side, each with its count and who voted it (as on
 * decisions); while the viewer can vote, each heading is the button for it.
 */
function VoteColumns({ view, voting }: { view: ShownPoll; voting: Voting | null }) {
  const { question } = view.poll;
  const action = (a: PollAnswer): ColumnAction | null => {
    if (!voting || a.id === voting.current) return null;
    const verb = voting.current ? 'Change your vote to' : 'Vote';
    // While Hub's dialog is up for one answer, none of the others can start.
    if (voting.sending)
      return {
        text: a.label,
        label: `${verb} ${a.label}: ${question}`,
        disabled: true,
        note: a.id === voting.sending ? 'voting…' : undefined,
      };
    return {
      text: a.label,
      label: `${verb} ${a.label}: ${question}`,
      onClick: () => voting.onVote(a.id),
    };
  };
  return (
    <PeopleColumns
      columns={pollAnswers(view.poll).map((a) => ({
        key: a.id,
        title: a.label,
        listLabel: (n: number) => `Voted ${a.label}: ${plural(n, 'Minter Admin')}`,
        icon: TONE_ICON[a.tone],
        tone: TONE_COLUMN[a.tone],
        people: view.votes
          .filter((x) => x.vote === a.id)
          .map((x) => ({ address: x.address, name: x.name })),
        count: view.counts[a.id] ?? 0,
        emptyText: view.open ? 'No one yet' : 'No one',
        action: action(a),
      }))}
    />
  );
}

/** "Comments (n)": opens the encrypted thread smoothly (its code loads on demand). */
function PollComments({
  view,
  author,
  admins,
  label,
  defaultOpen,
}: {
  view: ShownPoll;
  author: PollAuthor;
  admins: number;
  label: string;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const pending = usePendingPollWrites().comments;
  const listed = new Set(view.commentRows.map((r) => r.ref));
  for (const c of view.shareComments) listed.add(`${c.name}\n${c.identifier}`);
  const count =
    listed.size +
    Object.values(pending).filter((p) => p.pollId === view.id && !listed.has(p.ref)).length;
  const text = `Comments (${formatCount(count)})`;
  return (
    <Box sx={{ minWidth: 0, borderTop: 1, borderColor: 'divider', pt: 0.5 }}>
      <Button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${text}: ${label}`}
        startIcon={<ChatBubbleOutlineOutlinedIcon />}
        endIcon={<ExpandChevron open={open} />}
        sx={{ minHeight: 44, ml: -1 }}
      >
        {text}
      </Button>
      <SmoothReveal open={open}>
        <Suspense fallback={<ListSkeleton count={1} label="Loading comments" />}>
          <AdminPollComments
            id={panelId}
            view={view}
            author={author}
            admins={admins}
            label={label}
          />
        </Suspense>
      </SmoothReveal>
    </Box>
  );
}
