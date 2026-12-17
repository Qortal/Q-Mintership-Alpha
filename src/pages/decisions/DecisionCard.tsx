/**
 * One decision in full, for the Minter Admins and everyone following along,
 * top to bottom: what it is and to whom (with k of n), who proposed it and
 * when, the subject's profile (and the nomination behind an invite), the
 * time left to approve, who approved, who rejected and who is considering it
 * in three columns (AnswerColumns) with the tie rule once anyone rejects. A
 * Minter Admin answers in the columns' headings, which are their buttons:
 * Approve and Reject, Reject once they approved, Approve once they rejected,
 * and, until they answer, their own Considering (filled while they are, with
 * No longer considering beside it). Under the columns, "You approved ✓" or
 * "You rejected", each "(confirming…)" until it is in a block, with No longer
 * reconsidering beside it for an admin whose Considering came after their
 * answer (an earlier version, or another app, published it). An admin change
 * says what it does to the target; a decision a waiting admin change would
 * tip over carries a "Target may drop to …" chip. An invite, a kick, a
 * ban and a new Minter Admin show the community's Yes and No beside Copy
 * link, and offer them to anyone who isn't a Minter Admin (nor the account
 * it is about) under the columns. Its public comments sit behind a
 * "Comments (n)" toggle, each marked with its writer's answer or vote.
 * Minter Admins also see its proposer's note for the Minter Admins under
 * the reason (AdminNote), and the comments for the Minter Admins only.
 *
 * A double (rules/double.ts) says so with a chip and a note, offers no
 * Considering and stays out of Approve several.
 */
import { useId, useState } from 'react';
import { Box, Button, Checkbox, Skeleton, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { visuallyHidden } from '@mui/utils';
import CheckCircleOutlineOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined';
import DoDisturbAltOutlinedIcon from '@mui/icons-material/DoDisturbAltOutlined';
import { READY_LABEL } from '../../constants/words';
import type { ChainNow } from '../../data/chain';
import { effectiveBlocksMinted } from '../../data/accounts';
import type { Nomination } from '../../data/nominations';
import { decisionCommentTarget } from '../../data/commentThread';
import { decisionTitle, isOwnAdminChange, type Decision } from '../../rules/decision';
import { useAccount } from '../../hooks/useData';
import { useDisplayName } from '../../hooks/useDisplayName';
import { PersonChip, PersonInline } from '../../components/common/Person';
import { CommentsSection } from '../../components/comments/CommentsSection';
import { AdminNote } from '../../components/decision/AdminNote';
import { decisionNoteTarget } from '../../data/adminNotes';
import { AnswerChip, SigningClock } from '../../components/decision/DecisionParts';
import { AnswerColumns, type ColumnAction } from '../../components/decision/AnswerColumns';
import { tallyPeople, withConsidering } from '../../components/decision/answerPeople';
import {
  consideringColumnAction,
  type ConsideringRequest,
  type Reconsidered,
} from '../../components/decision/considering';
import { answerBadges, withCommunityBadges } from '../../components/comments/answerBadges';
import { CommunitySummary, CommunityVoteControls } from '../../components/community/CommunityVotes';
import { useCommunityVoter, useCommunityVotes } from '../../hooks/useCommunityVotes';
import { VOTING_PHASES, decisionVoteKind, type VoteTopic } from '../../rules/communityVotes';
import { useConsideringFor } from '../../hooks/useConsidering';
import { CopyLinkButton } from '../../components/common/CopyLinkButton';
import { NominationText } from '../../components/nomination/NominationText';
import { decisionPath } from '../../routes/paths';
import { ProgressRing } from '../../components/common/ProgressRing';
import { Card, DecisionPhaseChip } from '../../components/common/Section';
import { primarySoft } from '../../hub-theme';
import { readableTone } from '../../utils/readable';
import type { MyConsideringState } from '../../rules/considering';
import { formatBlock, formatCount, formatDate, formatRelative } from '../../utils/format';
import { usePendingAnswers } from '../../writes/optimistic';
import type { DecisionRisk, ShiftScenario } from '../../rules/targetShift';
import { DoubleChip, DoubleNote } from './DoubleParts';
import { doubleLeftOutText } from './doubleUi';
import { TargetImpact } from './TargetImpact';
import { TargetRiskChip, TargetRiskNote } from './TargetRiskChip';
import type { LabelOf } from './targetShiftUi';
import {
  answerView,
  banEndLine,
  banLengthText,
  canReject,
  canSign,
  canWithdraw,
  decisionCardId,
  phaseLine,
  type AnswerIntent,
} from './decisionUi';
import { loadStaleInviteDetails, loadStaleInvites, staleDetailsKey } from '../../data/staleInvites';
import { useInView } from '../../hooks/useInView';
import { useQuery } from '../../hooks/useQuery';

/** Phases in which a decision still collects answers (Considering shows then). */
const COLLECTING_PHASES: ReadonlySet<Decision['phase']> = new Set([
  'open',
  'early',
  'unconfirmed',
  'thresholdMet',
  'rejectedMet',
]);

const SENDING_TEXT: Record<AnswerIntent, string> = {
  sign: 'Approving…',
  reject: 'Rejecting…',
  withdraw: 'Rejecting…',
};

export interface SubjectFacts {
  isMember: boolean;
  isAdmin: boolean;
  /** When they joined MINTER (ms), from the member list. */
  joined?: number;
  /** Their primary name when the member list has it (undefined: look it up). */
  name?: string | null;
}

export type NominationsState = 'loaded' | 'loading' | 'error';

export interface DecisionCardProps {
  decision: Decision;
  now: ChainNow;
  myPublicKey: string | null;
  /** The signed-in account (for the admin's own Considering). */
  myAddress?: string | null;
  /** Minter Admins get Sign and the bulk checkbox; everyone else reads. */
  canAct: boolean;
  /** The nomination behind an invite, when there is one. */
  nomination: Nomination | null;
  /**
   * Whether the nominations are in: until then (or after a failed read) an
   * invite without one is not called record-less. Default 'loaded'.
   */
  nominationsState?: NominationsState;
  /** Read the nominations again (after a failed read). */
  onRetryNominations?: () => void;
  /** Admin addresses → primary names, for the signers. */
  adminNames: Map<string, string | null>;
  /** The subject's MINTER standing, or null while unknown. */
  subjectFacts: SubjectFacts | null;
  selecting?: boolean;
  selected?: boolean;
  onToggleSelect?: (signature: string) => void;
  onSign?: (decision: Decision) => void;
  /** Reject (admins who haven't answered). */
  onReject?: (decision: Decision) => void;
  /** Withdraw my signature (admins whose signature is in a block). */
  onWithdraw?: (decision: Decision) => void;
  /** Considering, or No longer considering (admins). */
  onConsider?: (request: ConsideringRequest) => void;
  highlighted?: boolean;
  /** An admin change: what it does to the target if it passes. */
  impact?: ShiftScenario | null;
  /** A waiting admin change would tip this decision over (the chip). */
  risk?: DecisionRisk | null;
  /** Decisions' labels by signature, for the two above. */
  labelOf?: LabelOf;
  /** A "Copy link" to the decision's own page (default; its page has one in the header). */
  copyLink?: boolean;
  /** Its comments start open (on the decision's own page). */
  commentsOpen?: boolean;
  /**
   * Its kind's colour (sectionAccents.ts), where it isn't in a section of its
   * kind (Most urgent first, Too late to approve): an outline and a soft left
   * edge in it, as By type's sections give their cards.
   */
  accent?: string;
  /**
   * Its title is said above it: by its section's header (By type, when all
   * its cards share it: decisionGroups.ts → sectionHeading) or its own page's
   * header. The card doesn't show it again; it stays the card's heading for
   * screen readers.
   */
  titleAbove?: boolean;
  /** Its section's header shows its phase chip, so the card doesn't. */
  phaseAbove?: boolean;
}

export function DecisionCard(props: DecisionCardProps) {
  const {
    decision: d,
    now,
    myPublicKey,
    myAddress,
    canAct,
    nomination,
    nominationsState = 'loaded',
    onRetryNominations,
    adminNames,
    subjectFacts,
    selecting,
    selected,
    onToggleSelect,
    onSign,
    onReject,
    onWithdraw,
    onConsider,
    highlighted,
    impact,
    risk,
    labelOf,
    copyLink = true,
    commentsOpen = false,
    accent,
    titleAbove = false,
    phaseAbove = false,
  } = props;
  const [riskOpen, setRiskOpen] = useState(false);
  const riskId = useId();
  const pendingAnswers = usePendingAnswers(d.signature);
  const view = answerView(d, myPublicKey, pendingAnswers);
  const signable = canAct && canSign(d, view);
  const rejectable = canAct && canReject(d, view);
  const withdrawable = canAct && canWithdraw(d, view, now);
  const double = d.double ?? null;
  const tally = d.tally;
  const confirming = tally ? tally.inFlight.filter((x) => x.approval) : [];
  const title = decisionTitle(d);
  const subject = useDisplayName(
    d.subject ?? '',
    d.subject ? (nomination?.nomineeName ?? subjectFacts?.name) : null
  );
  const fullTitle = d.subject ? `${title}, ${subject.label}` : title;
  const line = phaseLine(d, now);
  // Considering is shown while it collects signatures; an invite's nomination carries over.
  const considering = useConsideringFor(
    {
      pendingSignature: d.signature,
      nomineeAddress: d.kind === 'invite' ? d.subject : null,
      since: nomination?.publishedAt ?? d.createdAt,
    },
    tally,
    { enabled: COLLECTING_PHASES.has(d.phase), myAddress: canAct ? myAddress : null }
  );
  const collecting = COLLECTING_PHASES.has(d.phase);
  // The community's votes on an invite's nominee, or on a kick, ban or new Minter
  // Admin (from when it was proposed): read while it collects answers, cast (by anyone
  // who isn't a Minter Admin) while approvals can still count.
  const [node, setNode] = useState<HTMLElement | null>(null);
  const nearScreen = useInView(node);
  const proposalVotes = decisionVoteKind(d);
  const voteTopic: VoteTopic | null = d.kind === 'invite' ? 'nomination' : proposalVotes;
  const voteNominee = voteTopic && d.subject && collecting ? d.subject : null;
  const voter = useCommunityVoter(
    voteNominee && !canAct && VOTING_PHASES.has(d.phase) ? voteNominee : null
  );
  const votes = useCommunityVotes(
    voteNominee && voteTopic
      ? {
          topic: voteTopic,
          nominee: voteNominee,
          since:
            voteTopic === 'nomination' ? (nomination?.publishedAt ?? d.createdAt) : d.createdAt,
        }
      : null,
    { nearScreen, myAddress: voter?.address }
  );
  // A proposal's votes say what they are on: its title with the name.
  const voteHeading = proposalVotes ? `${title}: ${subject.label}` : undefined;
  const voted = votes.tally.yes.length + votes.tally.no.length > 0;
  const {
    approved: approvedPeople,
    rejected: rejectedPeople,
    considering: consideringPeople,
  } = withConsidering(
    tallyPeople(tally, (address) =>
      adminNames.has(address) ? adminNames.get(address) : undefined
    ),
    considering.people
  );
  const answered = approvedPeople.length + rejectedPeople.length + consideringPeople.length > 0;
  // Considering is for before an answer: once the admin approves or rejects, its heading is a
  // plain one, as everyone else's (Simon, 2026-12-17: Reconsidering after an answer was
  // confusing). A record of theirs from after the answer (published by an earlier version or
  // another app) still shows under that answer, "reconsidering", which still counts: they can
  // say they no longer are, beside their own answer under the columns.
  const reconsidered: Reconsidered | null =
    canAct && collecting && myAddress
      ? approvedPeople.some((p) => p.address === myAddress && p.reconsidering)
        ? 'approved'
        : rejectedPeople.some((p) => p.address === myAddress && p.reconsidering)
          ? 'rejected'
          : null
      : null;
  const badges = answerBadges(approvedPeople, rejectedPeople, considering.people);
  const consider = (mode: ConsideringRequest['mode']) =>
    considering.publishTarget &&
    onConsider?.({
      target: considering.publishTarget,
      mode,
      label: d.subject ? `${title}: ${subject.label}` : title,
      name: d.subject ? subject.label : null,
      // Only an invite has a nominee who reads it too.
      nominee: d.kind === 'invite',
      again: mode === 'clear' ? reconsidered : null,
    });
  // The admin's answers, as the columns' headings (instead of buttons under them).
  const approveAction: ColumnAction | null = !canAct
    ? null
    : view.sending === 'sign'
      ? { text: SENDING_TEXT.sign, label: SENDING_TEXT.sign, disabled: true }
      : signable
        ? { text: 'Approve', label: `Approve: ${fullTitle}`, onClick: () => onSign?.(d) }
        : null;
  const rejectAction: ColumnAction | null = !canAct
    ? null
    : view.sending === 'reject' || view.sending === 'withdraw'
      ? { text: SENDING_TEXT.reject, label: SENDING_TEXT.reject, disabled: true }
      : rejectable || withdrawable
        ? {
            text: 'Reject',
            label: `Reject: ${fullTitle}`,
            // After their own approval, a rejection withdraws it.
            onClick: () => (rejectable ? onReject?.(d) : onWithdraw?.(d)),
          }
        : null;
  const consideringAction =
    canAct && collecting && view.shown === 'none'
      ? consideringColumnAction(considering.mine, {
          label: fullTitle,
          // Never on a double.
          canStart: rejectable && !double,
          onSet: () => consider('set'),
          onClear: () => consider('clear'),
        })
      : null;
  const acting = Boolean(approveAction || rejectAction || consideringAction);
  const notes = canAct
    ? {
        replaces: signable && view.shown === 'rejected',
        leftOut: Boolean(selecting && double && (signable || rejectable) && view.shown === 'none'),
        failed: view.failed && (signable || rejectable || withdrawable),
      }
    : null;
  const answerRow = Boolean(
    notes && (view.label || reconsidered || notes.replaces || notes.leftOut || notes.failed)
  );

  return (
    <Card
      ref={setNode}
      as="article"
      id={decisionCardId(d.signature)}
      tabIndex={-1}
      aria-label={fullTitle}
      sx={(theme) => ({
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        outline: 'none',
        scrollMarginTop: 'calc(var(--qmp-header-offset, 0px) + 16px)',
        transition: 'box-shadow 300ms ease, background-color 300ms ease',
        ...(accent
          ? {
              borderColor: alpha(accent, theme.palette.mode === 'dark' ? 0.5 : 0.45),
              borderLeft: `3px solid ${alpha(accent, 0.6)}`,
              backgroundColor: alpha(accent, theme.palette.mode === 'dark' ? 0.05 : 0.035),
            }
          : {}),
        ...(highlighted
          ? {
              boxShadow: `0 0 0 2px ${theme.palette.primary.main}`,
              backgroundColor: primarySoft(theme),
            }
          : {}),
        '&:focus-visible': { boxShadow: `0 0 0 2px ${theme.palette.primary.main}` },
      })}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        {selecting && signable && view.shown === 'none' && !double ? (
          <Checkbox
            checked={Boolean(selected)}
            onChange={() => onToggleSelect?.(d.signature)}
            slotProps={{ input: { 'aria-label': `Select to approve: ${fullTitle}` } }}
            sx={{ width: 44, height: 44, ml: -1, mt: -0.5, flexShrink: 0 }}
          />
        ) : null}
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          {titleAbove ? (
            <Typography component="h3" sx={visuallyHidden}>
              {title}
            </Typography>
          ) : null}
          {!titleAbove || !phaseAbove || double || (risk && labelOf) ? (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
              {titleAbove ? null : (
                <Typography component="h3" sx={{ fontWeight: 700, fontSize: 16 }}>
                  {title}
                </Typography>
              )}
              {phaseAbove ? null : <DecisionPhaseChip phase={d.phase} />}
              {double ? <DoubleChip decision={d} double={double} /> : null}
              {risk && labelOf ? (
                <TargetRiskChip
                  risk={risk}
                  open={riskOpen}
                  onToggle={() => setRiskOpen((v) => !v)}
                  controls={riskId}
                />
              ) : null}
            </Box>
          ) : null}
          {d.subject ? (
            <PersonChip
              address={d.subject}
              name={nomination?.nomineeName ?? subjectFacts?.name}
              size={40}
              secondary={<SubjectLine address={d.subject} facts={subjectFacts} kind={d.kind} />}
            />
          ) : (
            <Typography variant="body2" color="text.secondary">
              Core doesn’t say for whom: its answer leaves the invitee out.
            </Typography>
          )}
        </Box>
        {tally ? (
          <ProgressRing
            value={tally.approvalCount}
            target={tally.needed}
            pending={confirming.length}
            size={56}
          />
        ) : null}
      </Box>

      {/* An invite from a nomination says "Nominated by" instead (its first approver is
          in Approved); one proposed directly on chain says who proposed it. */}
      {d.creatorAddress && !(d.kind === 'invite' && nomination?.nomination) ? (
        <Typography component="div" variant="body2" color="text.secondary">
          {isOwnAdminChange(d) ? (
            'Their own proposal, '
          ) : (
            <>
              Proposed by{' '}
              <PersonInline
                address={d.creatorAddress}
                name={adminNames.get(d.creatorAddress)}
              />{' '}
            </>
          )}
          <span title={d.blockHeight ? `Proposed in ${formatBlock(d.blockHeight)}` : undefined}>
            {formatRelative(d.createdAt, now.timestamp)}
          </span>
          .
        </Typography>
      ) : null}

      {risk && labelOf && riskOpen ? (
        <TargetRiskNote
          id={riskId}
          risk={risk}
          labelOf={labelOf}
          advice={canAct}
          withdraw={withdrawable}
        />
      ) : null}

      {double ? (
        <DoubleNote decision={d} double={double} name={subject.label} now={now} advice={canAct} />
      ) : null}

      <KindDetails
        decision={d}
        nomination={nomination}
        nominationsState={nominationsState}
        onRetryNominations={onRetryNominations}
        now={now}
      />

      <AdminNote
        target={decisionNoteTarget(d, nomination)}
        near={nearScreen}
        label={fullTitle}
        addable={collecting}
      />

      {impact && labelOf ? (
        <TargetImpact scenario={impact} labelOf={labelOf} lead="If this passes" advice={canAct} />
      ) : null}

      {d.window && (d.phase === 'open' || d.phase === 'early') ? (
        <SigningClock now={now} height={d.window.lastUsefulSignatureHeight} detailVisible />
      ) : null}

      {(tally && answered) || acting ? (
        <AnswerColumns
          approved={approvedPeople}
          rejected={rejectedPeople}
          considering={collecting ? consideringPeople : null}
          actions={{
            approved: approveAction,
            rejected: rejectAction,
            considering: consideringAction,
          }}
        />
      ) : tally && collecting ? (
        <Typography variant="body2" color="text.secondary">
          No Minter Admin has answered yet.
        </Typography>
      ) : null}
      {tally && rejectedPeople.length ? (
        <Typography variant="body2" color="text.secondary">
          Rejections: {tally.rejectionCount} of the {tally.needed} that would end it. If approvals
          and rejections both reach {tally.needed}, it passes: Core counts approvals first.
        </Typography>
      ) : null}

      {line ? (
        <Typography variant="body2" color="text.secondary">
          {line}
        </Typography>
      ) : null}

      {notes && answerRow ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <AnswerChip view={view} />
          {reconsidered && considering.mine ? (
            <NoLongerReconsidering
              mine={considering.mine}
              label={fullTitle}
              onClick={() => consider('clear')}
            />
          ) : null}
          {notes.replaces ? (
            <Typography variant="body2" color="text.secondary" sx={{ flexBasis: '100%' }}>
              You rejected this. Approving replaces your rejection: only your latest answer counts.
            </Typography>
          ) : null}
          {notes.leftOut && double ? (
            <Typography variant="body2" color="text.secondary" sx={{ flexBasis: '100%' }}>
              {doubleLeftOutText({ kind: d.kind, double })}.
            </Typography>
          ) : null}
          {notes.failed ? (
            <Typography variant="body2" sx={{ flexBasis: '100%' }}>
              Your last try hasn’t shown up yet. Wait a minute before trying again.
            </Typography>
          ) : null}
        </Box>
      ) : null}

      {voter && votes.mine ? (
        // Under the columns, where a Minter Admin's own answer shows.
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 1,
          }}
        >
          <CommunityVoteControls
            topic={voteTopic ?? undefined}
            nominee={voteNominee as string}
            label={subject.label}
            heading={voteHeading}
            mine={votes.mine}
            signer={voter}
          />
        </Box>
      ) : null}

      {copyLink || voted ? (
        <Box
          sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mt: -0.5, ml: -1 }}
        >
          {copyLink ? (
            <CopyLinkButton
              variant="text"
              path={decisionPath(d.signature)}
              what={`the decision ${fullTitle}`}
            />
          ) : null}
          <CommunitySummary tally={votes.tally} label={subject.label} heading={voteHeading} />
        </Box>
      ) : null}

      <CommentsSection
        target={decisionCommentTarget(d, nomination)}
        label={fullTitle}
        defaultOpen={commentsOpen}
        answers={withCommunityBadges(badges, votes.tally)}
      />
    </Card>
  );
}

/**
 * Beside the admin's own answer when their Considering came after it: takes it
 * back (a cleared record). Publishing… while Hub's dialog is up, then
 * "(publishing…)" until QDN has it.
 */
function NoLongerReconsidering({
  mine,
  label,
  onClick,
}: {
  mine: MyConsideringState;
  /** Names the card for screen readers. */
  label: string;
  onClick: () => void;
}) {
  const text = mine.sending ? 'Publishing…' : 'No longer reconsidering';
  const note = !mine.sending && mine.busy ? 'publishing…' : null;
  return (
    <Button
      variant="outlined"
      color="inherit"
      onClick={onClick}
      disabled={mine.busy}
      startIcon={<DoDisturbAltOutlinedIcon aria-hidden />}
      aria-label={`${text}: ${label}${note ? ` (${note})` : ''}`}
      sx={(theme) => ({
        minHeight: 44,
        borderColor: alpha(theme.palette.error.main, 0.5),
        '& .MuiButton-startIcon svg': { color: readableTone(theme, 'error') },
      })}
    >
      {text}
      {note ? (
        <Box component="span" sx={{ ml: 0.5, fontWeight: 400 }}>
          ({note})
        </Box>
      ) : null}
    </Button>
  );
}

function SubjectLine({
  address,
  facts,
  kind,
}: {
  address: string;
  facts: SubjectFacts | null;
  kind: Decision['kind'];
}) {
  const account = useAccount(address);
  const parts: string[] = [];
  if (account.data) {
    parts.push(`Level ${account.data.level}`);
    parts.push(`${formatCount(effectiveBlocksMinted(account.data))} blocks minted`);
  }
  if (facts) {
    if (facts.isAdmin) parts.push('Minter Admin');
    else if (facts.isMember)
      parts.push(facts.joined ? `in MINTER since ${formatDate(facts.joined)}` : 'in MINTER');
    else if (kind !== 'cancelBan') parts.push('not in MINTER');
  }
  return <>{parts.length ? parts.join(' · ') : 'Loading their profile…'}</>;
}

function KindDetails({
  decision: d,
  nomination: n,
  nominationsState,
  onRetryNominations,
  now,
}: {
  decision: Decision;
  nomination: Nomination | null;
  nominationsState: NominationsState;
  onRetryNominations?: () => void;
  now: ChainNow;
}) {
  if (d.kind === 'invite')
    return (
      <InviteDetails
        nomination={n}
        nominationsState={nominationsState}
        onRetryNominations={onRetryNominations}
        now={now}
        // Whether they accepted only matters while it can still be approved.
        showAccepted={d.phase !== 'tooLate' && d.phase !== 'expired'}
      />
    );
  if (d.kind === 'cancelInvite' && d.subject) return <CancelInviteDetails invitee={d.subject} />;
  if (d.kind === 'kick' || d.kind === 'ban') {
    const banEnd = banEndLine(d, now);
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        {d.kind === 'ban' ? (
          <Typography variant="body2">
            <Box component="span" sx={{ fontWeight: 700 }}>
              Length:
            </Box>{' '}
            {banLengthText(d.banSeconds)}
          </Typography>
        ) : null}
        {banEnd ? (
          <Typography variant="body2" color="text.secondary">
            {banEnd}
          </Typography>
        ) : null}
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          <Box component="span" sx={{ fontWeight: 700 }}>
            Reason:
          </Box>{' '}
          {d.reason?.trim() ? d.reason : 'No reason given.'}
        </Typography>
      </Box>
    );
  }
  return null;
}

/**
 * Which invite a cancellation is about: who sent it, when the Minter Admins
 * approved it, and that it was never used (they haven't joined). Read once
 * the card nears the screen: the shared list of stored invites, then that
 * invitee's history for the approval (cached, as in the stale-invite list).
 */
function CancelInviteDetails({ invitee }: { invitee: string }) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const near = useInView(node);
  const list = useQuery(near ? 'staleinvites:list' : null, (force) => loadStaleInvites({ force }));
  const row =
    [...(list.data?.rows ?? []), ...(list.data?.memberRows ?? [])].find(
      (r) => r.invitee === invitee
    ) ?? null;
  const details = useQuery(near && row ? staleDetailsKey([row]) : null, (force) =>
    loadStaleInviteDetails(row ? [row] : [], { force })
  );
  const approved = details.data?.[0];
  const member = Boolean(list.data?.memberRows.some((r) => r.invitee === invitee));
  return (
    <Typography ref={setNode} component="div" variant="body2" color="text.secondary">
      {!list.data ? (
        list.isError ? (
          'Couldn’t read the invite it cancels on your node.'
        ) : (
          'Looking up the invite it cancels…'
        )
      ) : !row ? (
        'There is no stored invite for them any more.'
      ) : (
        <>
          Cancels the invite <PersonInline address={row.inviter} /> sent
          {approved?.approvedAt
            ? `, approved on ${formatDate(approved.approvedAt)}${
                approved.approvedHeight ? ` (${formatBlock(approved.approvedHeight)})` : ''
              }`
            : ''}
          {member ? '. They are in MINTER already.' : '. They never pressed Join.'}
        </>
      )}
    </Typography>
  );
}

function InviteDetails({
  nomination: n,
  nominationsState,
  onRetryNominations,
  now,
  showAccepted,
}: {
  nomination: Nomination | null;
  nominationsState: NominationsState;
  onRetryNominations?: () => void;
  now: ChainNow;
  showAccepted: boolean;
}) {
  const record = n?.nomination;
  const supporters = n?.supporters.map((s) => s.publisher) ?? [];
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      {record ? (
        <>
          <Typography component="div" variant="body2" color="text.secondary">
            Nominated by{' '}
            <PersonInline address={record.publisher.address} name={record.publisher.name} />{' '}
            {formatRelative(record.publishedAt, now.timestamp)}
            {supporters.length ? (
              <>
                , also supported by{' '}
                {supporters.map((p, i) => (
                  <span key={p.address}>
                    {i > 0 ? (i === supporters.length - 1 ? ' and ' : ', ') : ''}
                    <PersonInline address={p.address} name={p.name} />
                  </span>
                ))}
              </>
            ) : null}
            .
          </Typography>
          <NominationText entry={record} />
        </>
      ) : nominationsState === 'loading' ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Skeleton variant="text" width={160} aria-hidden />
          <Typography variant="body2" color="text.secondary">
            Looking up its nomination…
          </Typography>
        </Box>
      ) : nominationsState === 'error' ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Couldn’t load the nomination behind this invite.
          </Typography>
          {onRetryNominations ? (
            <Button size="small" onClick={onRetryNominations} sx={{ minHeight: 44 }}>
              Retry
            </Button>
          ) : null}
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          Proposed directly on chain, without a nomination record.
        </Typography>
      )}
      {n && showAccepted ? (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}
        >
          {n.hasJoinRequest ? (
            <CheckCircleOutlineOutlinedIcon
              aria-hidden
              sx={{ fontSize: 18, color: 'success.main' }}
            />
          ) : null}
          <span>
            {n.hasJoinRequest
              ? `${READY_LABEL}: approval makes them a member at once.`
              : 'Hasn’t accepted yet: after approval they still need to press Join now.'}
          </span>
        </Typography>
      ) : null}
    </Box>
  );
}
