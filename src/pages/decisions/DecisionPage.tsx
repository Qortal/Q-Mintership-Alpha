/**
 * One decision (/decisions/<signature>): its unique, shareable link. While
 * it waits, the Decisions queue's own card (Sign for Minter Admins); once
 * decided, how it ended and who signed. Old /decisions?d=<signature> links
 * land here too (DecisionsPage), and the shell reports the path to Hub, so
 * Hub's own Copy link gives the same link.
 *
 * Reads: the transaction by its signature (data/decisionLink.ts); while it
 * waits, the Decisions queue (shared and cached), the subject's membership
 * and, for an invite, that person's nomination; once decided, its own
 * signatures and the admins' names.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useTheme, type Theme } from '@mui/material/styles';
import { visuallyHidden } from '@mui/utils';
import TravelExploreOutlinedIcon from '@mui/icons-material/TravelExploreOutlined';
import { CopyLinkButton } from '../../components/common/CopyLinkButton';
import { PersonChip } from '../../components/common/Person';
import { Card, Section, ToneChip } from '../../components/common/Section';
import { CardSkeleton, EmptyState, ErrorState } from '../../components/common/states';
import { PageBody, WIDE_PAGE, ITEM_PAGE } from '../../components/layout/PageBody';
import { PageHeader } from '../../components/layout/PageHeader';
import { loadDecisionLink, type DecisionLink } from '../../data/decisionLink';
import { nominationBehind } from '../../data/nominations';
import { waitingWindowBlocks } from '../../rules/timing';
import { getMembership } from '../../data/group';
import {
  useAdmins,
  useChainNow,
  useGroupInfo,
  useDecisions,
  useMembers,
  useNominationsFor,
} from '../../hooks/useData';
import { useDisplayName } from '../../hooks/useDisplayName';
import { useFullExplorer } from '../../hooks/useFullExplorer';
import { useQuery } from '../../hooks/useQuery';
import {
  PATHS,
  decisionPath,
  explorerComparePath,
  nominationPath,
  personPath,
} from '../../routes/paths';
import {
  decisionKind,
  decisionSubject,
  decisionTitle,
  otherTransactionLabel,
  type Decision,
} from '../../rules/decision';
import { OUTCOME_LABEL } from '../../rules/outcome';
import { useSession } from '../../state/session';
import type { TxRow } from '../../data/types';
import type { Signer } from '../../writes/runner';
import { DecidedCard } from './DecidedCard';
import { DecisionCard, type NominationsState, type SubjectFacts } from './DecisionCard';
import { SignDialog } from './SignDialog';
import { CommentsSection } from '../../components/comments/CommentsSection';
import { commentTarget } from '../../data/commentThread';
import { RejectDialog, type RejectMode } from './RejectDialog';
import type { LabelOf } from './targetShiftUi';
import type { ShiftScenario } from '../../rules/targetShift';
import { decisionCardId } from './decisionUi';
import { decisionGroup } from './decisionGroups';
import { SECTION_ICON, sectionAccent } from './sectionAccents';
import { impactIn, riskIn, useShift } from './useShift';
import type { ConsideringRequest } from '../../components/decision/considering';
import { ConsideringDialog } from '../../components/decision/ConsideringDialog';
import { peekQuery } from '../../data/query';
import { signerOf } from '../../state/session';
import { displayName } from '../../utils/format';
import { withMarkedName } from '../../components/common/markedText';

/** The card's section heading (Section id "decision-card"), waiting or decided. */
const CARD_HEADING_ID = 'decision-card-title';

/** A Section's `title`, `accent` and `icon`. */
interface KindPanel {
  title: string;
  accent: string;
  icon: ReactNode;
}

/**
 * The card's section as Decisions' By type draws a section of one card, so
 * a shared link shows at a glance what it is (Simon, 2026-12-16: "the red
 * Kick background, just like it shows in decisions, and for other options
 * too"): named after the card's title ("it should say Kick"), in its kind's
 * colour, with its icon. Waiting or decided alike: the card's chip says
 * which (Collecting approvals, Approved, Expired…).
 */
function kindPanel(theme: Theme, tx: TxRow, decline = false): KindPanel {
  const kind = decisionKind(tx);
  const key = decisionGroup({ kind, decline });
  const Icon = SECTION_ICON[key];
  return {
    title: decisionTitle({
      kind,
      subject: decisionSubject(tx),
      creatorAddress: tx.creatorAddress ?? null,
      decline,
    }),
    accent: sectionAccent(theme, key),
    icon: <Icon />,
  };
}

export default function DecisionPage() {
  const { signature: param = '' } = useParams();
  const signature = param.trim();
  const link = useQuery(signature ? `decisionlink:${signature}` : null, (force) =>
    loadDecisionLink(signature, { force })
  );
  const data = link.data;
  const subject = data && data.kind !== 'unknown' ? decisionSubject(data.tx) : null;
  const titleFacts =
    data && data.kind !== 'unknown' && data.kind !== 'other'
      ? {
          kind: decisionKind(data.tx),
          subject,
          creatorAddress: data.tx.creatorAddress ?? null,
          decline: data.kind !== 'unusual' && data.decline,
        }
      : null;
  const who = useDisplayName(subject ?? '', subject ? undefined : null);
  const { refetch } = link;
  const reread = useCallback(() => void refetch(), [refetch]);

  // Decided while the page is open: the card swaps for how it ended. Say so,
  // and when focus went with the old card, put it on the section's heading.
  const [said, setSaid] = useState('');
  const prevKind = useRef(data?.kind);
  useEffect(() => {
    const before = prevKind.current;
    prevKind.current = data?.kind;
    if (before !== 'pending' || data?.kind !== 'decided') return;
    setSaid(`This decision has ended: ${OUTCOME_LABEL[data.outcome]}.`);
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) {
      const heading = document.getElementById(CARD_HEADING_ID);
      if (heading) {
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
        heading.focus();
      }
    }
  }, [data]);

  return (
    <>
      <PageHeader
        title="Decision"
        subtitle={
          titleFacts
            ? withMarkedName(
                `${decisionTitle(titleFacts)}${subject ? `: ${who.label}` : ''}`,
                subject ? who.label : null
              )
            : 'One MINTER decision'
        }
        back={PATHS.decisions}
        actions={
          signature ? <CopyLinkButton path={decisionPath(signature)} what="this decision" /> : null
        }
      />
      <PageBody $maxWidth={WIDE_PAGE} $fullMax={ITEM_PAGE}>
        <Box role="status" className="qmp-visually-hidden">
          {said}
        </Box>
        {!signature ? (
          <Unknown />
        ) : link.isError && !data ? (
          <ErrorState
            title="Couldn’t load this decision."
            error={link.error}
            onRetry={() => void link.refetch()}
          />
        ) : !data ? (
          <CardSkeleton lines={4} ring />
        ) : (
          <LinkView
            link={data}
            signature={signature}
            linkLoadedAt={link.updatedAt}
            linkError={link.isError}
            reread={reread}
          />
        )}
      </PageBody>
    </>
  );
}

function Unknown() {
  const navigate = useNavigate();
  return (
    <EmptyState
      title="No decision with this signature"
      description="Your node doesn’t know this transaction. The link may be cut short, or the transaction hasn’t reached your node yet."
      actionLabel="All decisions"
      onAction={() => navigate(PATHS.decisions)}
    />
  );
}

function NotShownHere({ tx }: { tx: TxRow }) {
  const navigate = useNavigate();
  return (
    <EmptyState
      title="This isn’t a MINTER decision"
      description={`It is a transaction of another kind (${otherTransactionLabel(tx).toLowerCase()}), so there is nothing to follow here.`}
      actionLabel="All decisions"
      onAction={() => navigate(PATHS.decisions)}
    />
  );
}

function AdminsOnly() {
  const navigate = useNavigate();
  return (
    <EmptyState
      title="This one is listed for Minter Admins only"
      actionLabel="All decisions"
      onAction={() => navigate(PATHS.decisions)}
    />
  );
}

/** A Sign dialog's decision, with what it does to the target as the queue was when it opened. */
interface SignTarget {
  decision: Decision;
  impact: ShiftScenario | null;
  labelOf: LabelOf;
}

/** The waiting card's dialogs, opened from PendingView and kept by LinkView. */
interface DialogOpeners {
  sign: (target: SignTarget) => void;
  reject: (decision: Decision, mode: RejectMode) => void;
  consider: (request: ConsideringRequest) => void;
}

/** After a dialog, focus goes back to the card, or its section's heading once it has changed. */
function cardOrHeading(signature: string): () => HTMLElement | null {
  return () => {
    const card = document.getElementById(decisionCardId(signature));
    return card?.isConnected ? card : document.getElementById(CARD_HEADING_ID);
  };
}

function LinkView({
  link,
  signature,
  linkLoadedAt,
  linkError,
  reread,
}: {
  link: DecisionLink;
  signature: string;
  linkLoadedAt: number;
  linkError: boolean;
  reread: () => void;
}) {
  const session = useSession();
  const admins = useAdmins();
  const chain = useChainNow();
  const group = useGroupInfo();
  const theme = useTheme();
  // A decided invite: the nomination it answered, whose nominator proposed it (DecidedCard).
  const decidedInvite = link.kind === 'decided' && link.tx.type === 'GROUP_INVITE';
  const invitee = decidedInvite ? decisionSubject(link.tx) : null;
  const inviteeNominations = useNominationsFor(invitee);
  const answered =
    decidedInvite && group.data && chain.data
      ? nominationBehind(
          inviteeNominations.data,
          invitee,
          link.tx.timestamp,
          waitingWindowBlocks(group.data) * chain.data.msPerBlock
        )
      : null;
  // The dialogs live here, not with the waiting card: a decision decided while
  // one is open swaps the card out, and the dialog (maybe mid-way) stays.
  const [signTarget, setSignTarget] = useState<SignTarget | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{ decision: Decision; mode: RejectMode } | null>(
    null
  );
  const [considerRequest, setConsiderRequest] = useState<ConsideringRequest | null>(null);
  const openers: DialogOpeners = useMemo(
    () => ({
      sign: setSignTarget,
      reject: (decision, mode) => setRejectTarget({ decision, mode }),
      consider: setConsiderRequest,
    }),
    []
  );
  const ready = session.status === 'ready';
  // Stable while the account is the same, so dialogs don't re-run their checks on every render.
  const signer: Signer | null = useMemo(
    () => (ready ? { address: session.address, publicKey: session.publicKey } : null),
    [ready, session.address, session.publicKey]
  );
  const returnFocus = cardOrHeading(signature);
  const dialogs = (
    <>
      <SignDialog
        decision={signTarget?.decision ?? null}
        signer={signer}
        onClose={() => setSignTarget(null)}
        impact={signTarget?.impact ?? null}
        labelOf={signTarget?.labelOf}
        returnFocus={returnFocus}
      />
      <RejectDialog
        decision={rejectTarget?.decision ?? null}
        mode={rejectTarget?.mode ?? 'reject'}
        signer={signer}
        onClose={() => setRejectTarget(null)}
        returnFocus={returnFocus}
      />
      <ConsideringDialog
        request={considerRequest}
        signer={signerOf(session)}
        onClose={() => setConsiderRequest(null)}
        returnFocus={returnFocus}
      />
    </>
  );
  const viewerIsAdmin = Boolean(
    session.status === 'ready' && admins.data?.admins.some((a) => a.member === session.address)
  );

  let content: ReactNode;
  if (link.kind === 'unknown') content = <Unknown />;
  else if (link.kind === 'other') content = <NotShownHere tx={link.tx} />;
  else if (link.kind === 'unusual') {
    // Listed for Minter Admins only, as in the queue.
    content =
      !admins.data && admins.isLoading ? (
        <CardSkeleton lines={2} />
      ) : !viewerIsAdmin ? (
        <AdminsOnly />
      ) : (
        <Section id="decision-card" {...kindPanel(theme, link.tx)}>
          <UnusualView tx={link.tx} />
        </Section>
      );
  } else if (link.kind === 'pending')
    content = (
      <PendingView
        tx={link.tx}
        decline={link.decline}
        signature={signature}
        since={linkLoadedAt}
        linkError={linkError}
        reread={reread}
        open={openers}
        panel={kindPanel(theme, link.tx, link.decline)}
      />
    );
  else {
    const adminNames = new Map<string, string | null>(
      (admins.data?.admins ?? []).map((a) => [a.member, a.primaryName ?? null])
    );
    content = (
      <>
        <Section id="decision-card" {...kindPanel(theme, link.tx, link.decline)}>
          {chain.data ? (
            <DecidedCard
              link={link}
              now={chain.data}
              adminNames={adminNames}
              nomination={answered}
            />
          ) : (
            <CardSkeleton lines={4} />
          )}
        </Section>
        <MoreLinks tx={link.tx} nominator={answered?.publisher.address ?? null} />
        <Section title="Comments" id="decision-comments">
          <CommentsSection
            target={commentTarget('decision', signature, link.tx.timestamp - 60_000)}
            label="this decision"
            defaultOpen
            variant="plain"
          />
        </Section>
      </>
    );
  }
  return (
    <>
      {content}
      {dialogs}
    </>
  );
}

function UnusualView({ tx }: { tx: TxRow }) {
  const subject = decisionSubject(tx);
  return (
    <Card sx={{ display: 'flex', flexDirection: 'column', gap: 1, borderColor: 'warning.main' }}>
      {/* The page's header names it: the card's title is for screen readers. */}
      <Typography component="h3" sx={visuallyHidden}>
        {decisionTitle({
          kind: decisionKind(tx),
          subject,
          creatorAddress: tx.creatorAddress ?? null,
        })}
      </Typography>
      {subject ? <PersonChip address={subject} size={32} /> : null}
      <Alert severity="warning" role="note">
        <strong>Unusual approval route.</strong> This one can’t be approved here. Check it with the
        other Minter Admins.
      </Alert>
    </Card>
  );
}

/**
 * Where to go from here, named as everywhere in the app: the nomination
 * behind an invite, the person's Minter Profile (in the Explorer; for an
 * invite whose nominator is known, both side by side in Compare), and the
 * whole queue.
 */
function MoreLinks({ tx, nominator = null }: { tx: TxRow; nominator?: string | null }) {
  const subject = decisionSubject(tx);
  const who = useDisplayName(subject ?? '', subject ? undefined : null);
  const invite = tx.type === 'GROUP_INVITE';
  // Compare is for viewers who see the Explorer's detailed parts (rules/explorer/access.ts).
  const full = useFullExplorer() === true;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
      {invite && subject ? (
        <Button component={RouterLink} to={nominationPath(subject)} sx={{ minHeight: 44 }}>
          Open the nomination
        </Button>
      ) : null}
      {subject ? (
        <Button
          component={RouterLink}
          to={personPath(subject)}
          aria-label={`Open Minter Profile: ${who.label}`}
          startIcon={<TravelExploreOutlinedIcon />}
          sx={{ minHeight: 44 }}
        >
          Open Minter Profile
        </Button>
      ) : null}
      {full && invite && subject && nominator && nominator !== subject ? (
        <Button
          component={RouterLink}
          to={explorerComparePath([subject, nominator])}
          sx={{ minHeight: 44 }}
        >
          Compare nominee and nominator
        </Button>
      ) : null}
      <Button component={RouterLink} to={PATHS.decisions} sx={{ minHeight: 44 }}>
        All decisions
      </Button>
    </Box>
  );
}

/** Still collecting signatures: the queue's own card, live, with Sign for Minter Admins. */
function PendingView({
  tx,
  decline = false,
  signature,
  since,
  linkError,
  reread,
  open,
  panel,
}: {
  tx: TxRow;
  /** A kick that declines a join request (data/decisionLink.ts). */
  decline?: boolean;
  signature: string;
  /** When the link was read: a queue read after it that no longer lists it means it was decided. */
  since: number;
  /** Reading the decision again (to see how it ended) failed. */
  linkError: boolean;
  reread: () => void;
  open: DialogOpeners;
  /** The card's section in its kind's colour (kindPanel). */
  panel: KindPanel;
}) {
  const session = useSession();
  const queue = useDecisions();
  const subject = decisionSubject(tx);
  const isInvite = tx.type === 'GROUP_INVITE';
  const nominations = useNominationsFor(isInvite ? subject : null);
  const membership = useQuery(subject ? `membership:${subject}` : null, (force) =>
    getMembership(subject as string, { force })
  );
  const ready = session.status === 'ready';
  const signer: Signer | null = useMemo(
    () => (ready ? { address: session.address, publicKey: session.publicKey } : null),
    [ready, session.address, session.publicKey]
  );

  const data = queue.data;
  // The member list (the shared, cached read) only matters to a waiting addition.
  const membersQ = useMembers(Boolean(data?.decisions.some((d) => d.kind === 'addAdmin')));
  // An admin change's impact, and the chip on a decision an admin change would tip over.
  const shift = useShift(data, membersQ.data);
  const decision = data?.decisions.find((d) => d.signature === signature) ?? null;
  const gone = Boolean(data && !decision && data.loadedAt > since);
  // The queue no longer lists it: read it again, to show how it ended (again
  // with each newer queue read, so a failed read doesn't leave it stuck).
  const queueLoadedAt = data?.loadedAt;
  useEffect(() => {
    if (gone) reread();
  }, [gone, queueLoadedAt, reread]);

  if (!data) {
    if (queue.isError)
      return (
        <ErrorState
          title="Couldn’t load the decisions."
          error={queue.error}
          onRetry={() => void queue.refetch()}
        />
      );
    return <CardSkeleton lines={4} ring />;
  }
  if (!decision)
    return (
      <Section id="decision-card" {...panel}>
        {!gone ? (
          <NotInQueue tx={tx} decline={decline} />
        ) : linkError ? (
          <ErrorState
            compact
            title="It’s no longer waiting, but how it ended couldn’t be read."
            onRetry={reread}
          />
        ) : (
          <Card role="status">
            <Typography variant="body2" color="text.secondary">
              No longer waiting. Checking how it ended…
            </Typography>
          </Card>
        )}
      </Section>
    );

  const isAdmin = Boolean(signer && data.admins.admins.some((a) => a.member === signer.address));
  const adminNames = new Map<string, string | null>(
    data.admins.admins.map((a) => [a.member, a.primaryName ?? null])
  );
  const labelOf: LabelOf = (sig) => {
    const d = data.decisions.find((x) => x.signature === sig);
    if (!d) return 'A waiting decision';
    if (!d.subject) return `${decisionTitle(d)} (Core doesn’t say for whom)`;
    const name = adminNames.get(d.subject) ?? peekQuery<string | null>(`name:${d.subject}`) ?? null;
    return `${decisionTitle(d)}: ${displayName(name, d.subject)}`;
  };
  const list = nominations.data ?? [];
  const nomination = isInvite
    ? (list.find((n) => n.decision?.signature === signature) ??
      list.find((n) => n.state === 'signing') ??
      null)
    : null;
  const nominationsState: NominationsState = !isInvite
    ? 'loaded'
    : nominations.data
      ? 'loaded'
      : nominations.isError
        ? 'error'
        : 'loading';
  const facts: SubjectFacts | null = subject
    ? adminNames.has(subject)
      ? { isMember: true, isAdmin: true, name: adminNames.get(subject) }
      : membership.data
        ? { isMember: membership.data.isMember, isAdmin: membership.data.isAdmin }
        : null
    : null;

  return (
    <>
      <Section id="decision-card" {...panel}>
        <DecisionCard
          decision={decision}
          now={data.now}
          myPublicKey={signer?.publicKey ?? null}
          myAddress={signer?.address ?? null}
          canAct={isAdmin}
          nomination={nomination}
          nominationsState={nominationsState}
          onRetryNominations={() => void nominations.refetch()}
          adminNames={adminNames}
          subjectFacts={facts}
          onSign={(d) => open.sign({ decision: d, impact: impactIn(shift, d), labelOf })}
          onReject={(d) => open.reject(d, 'reject')}
          onWithdraw={(d) => open.reject(d, 'withdraw')}
          onConsider={open.consider}
          impact={impactIn(shift, decision)}
          risk={riskIn(shift, decision)}
          labelOf={labelOf}
          // The header names it ("Kick: <name>") and copies its link, so the card repeats
          // neither (Simon, 2026-12-16).
          titleAbove
          copyLink={false}
          commentsOpen
        />
      </Section>
      <MoreLinks
        tx={tx}
        nominator={
          nomination?.decision?.signature === signature
            ? (nomination.nomination?.publisher.address ?? null)
            : null
        }
      />
    </>
  );
}

/** Waiting, but the node's queue doesn't list it yet (it was sent a moment ago). */
function NotInQueue({ tx, decline }: { tx: TxRow; decline: boolean }) {
  const subject = decisionSubject(tx);
  return (
    <Card sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      {/* The page's header names it: the card's title is for screen readers. */}
      <Typography component="h3" sx={visuallyHidden}>
        {decisionTitle({
          kind: decisionKind(tx),
          subject,
          creatorAddress: tx.creatorAddress ?? null,
          decline,
        })}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
        <ToneChip size="small" color="primary" label={OUTCOME_LABEL.pending} />
      </Box>
      {subject ? <PersonChip address={subject} size={40} /> : null}
      <Typography variant="body2" color="text.secondary">
        Your node’s queue doesn’t list it yet, so its approvals and clock aren’t shown. It usually
        appears within a minute or two.
      </Typography>
    </Card>
  );
}
