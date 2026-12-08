/**
 * MINTER's on-chain story as plain events: who was added, removed, banned or
 * made an admin, who joined or left, and when. Built from confirmed group
 * transactions: one address's history (person pages) or a block window for
 * the whole group (History).
 *
 * Only APPROVED transactions (and NOT_REQUIRED ones from before group
 * approval) happened. The rest are proposals that are still collecting
 * signatures, expired, or were rejected, and read as such.
 *
 * Whether a JOIN_GROUP made someone a member or only asked to join, and
 * whether an approved invite added them at once, depends on what came
 * before; this is worked out from the transactions in hand in chain order:
 * block by block, a block's own transactions before what the Minter Admins'
 * signatures apply in it. So is whether a kick declined a join request
 * ("Join request declined", rules/decline.ts) or removed a member. History's
 * windows also mark each kick, each JOIN_GROUP with no approved invite before
 * it in the window, and each approved invite with no JOIN_GROUP of its
 * invitee before it in the window, from the person's own history
 * (withOwnHistoryMarks): the window rarely holds a kicked person's join
 * request, and may not hold the invite that let a joiner in or the join
 * request an invite answered. A view that reaches back before group approval
 * began reads every window from MINTER's start instead, and those rows tell
 * nearly every story themselves (loadWholeHistory).
 */
import {
  decisionKind,
  decisionSubject,
  decisionTitle,
  isOwnAdminChange,
  type DecisionKind,
} from '../rules/decision';
import {
  DECLINED_TITLE,
  isAddedIn,
  isDeclineIn,
  isJoinIn,
  joinRequestStory,
  type JoinRequestStory,
} from '../rules/decline';
import type { TargetStep } from '../rules/targetShift';
import { formatDuration, plural } from '../utils/format';
import { getBlockAtTime } from './chain';
import { mapLimit } from './qdn';
import { fetchQuery } from './query';
import {
  getAddressHistory,
  getApprovalStart,
  getDecisionsInRange,
  getGroupTxsInRange,
  isMinterTx,
} from './txs';
import { APPROVAL_GATED_TYPES, type TxRow } from './types';

export type TimelineOutcome = 'done' | 'pending' | 'expired' | 'rejected';
export type TimelineKind = DecisionKind | 'join' | 'leave';
export type TimelineTone = 'good' | 'bad' | 'neutral';

export interface TimelineEvent {
  signature: string;
  kind: TimelineKind;
  outcome: TimelineOutcome;
  /** Who it is about (null for a cancelled invite: Core's answer leaves the invitee out). */
  subject: string | null;
  /** Who proposed it (the Minter Admin), or who joined or left. */
  creator: string | null;
  proposedAt: number;
  proposedHeight: number | null;
  /** When it took effect or was decided (ms), estimated from block heights; the proposal time while pending. */
  at: number;
  atHeight: number | null;
  title: string;
  /** "Permanent", "For 3 days", "Not enough signatures in time", … */
  detail: string | null;
  reason: string | null;
  tone: TimelineTone;
  /** A kick that declined (or, not applied, proposed to decline) a join request. */
  decline: boolean;
  /** A JOIN_GROUP that only asked to join: no invite was waiting and they weren't a member. */
  joinRequest: boolean;
  /** This event made the subject a MINTER member. */
  becameMember: boolean;
  /** This event ended the subject's membership. */
  endedMembership: boolean;
  tx: TxRow;
}

export interface TimelineContext {
  msPerBlock: number;
  /** MINTER's maximumBlockDelay (10,080): when an unapproved proposal expires. */
  maximumBlockDelay: number;
}

const GOOD: ReadonlySet<TimelineKind> = new Set(['invite', 'join', 'addAdmin', 'cancelBan']);
const BAD: ReadonlySet<TimelineKind> = new Set(['kick', 'ban', 'leave', 'removeAdmin']);

const DONE_TITLE: Record<Exclude<TimelineKind, 'invite' | 'join'>, string> = {
  cancelInvite: 'Approved invite cancelled',
  kick: 'Removed from MINTER',
  ban: 'Banned from MINTER',
  cancelBan: 'Ban lifted',
  addAdmin: 'Made a Minter Admin',
  removeAdmin: 'No longer a Minter Admin',
  leave: 'Left MINTER',
  other: 'Group change',
};

export const OUTCOME_LABEL: Record<Exclude<TimelineOutcome, 'done'>, string> = {
  pending: 'Collecting approvals',
  expired: 'Expired',
  rejected: 'Rejected',
};

function outcomeOf(tx: TxRow): TimelineOutcome | null {
  switch (tx.approvalStatus) {
    case 'PENDING':
      return 'pending';
    case 'EXPIRED':
      return 'expired';
    case 'REJECTED':
      return 'rejected';
    case 'INVALID':
      return null;
    default:
      return 'done';
  }
}

function kindOf(tx: TxRow): TimelineKind | null {
  if (tx.type === 'JOIN_GROUP') return 'join';
  if (tx.type === 'LEAVE_GROUP') return 'leave';
  if (tx.type === 'GROUP_APPROVAL' || tx.type === 'UPDATE_GROUP') return null;
  return decisionKind(tx);
}

/** "Permanent" or "For 3 days": how long a ban lasts (0 seconds = permanent). */
export function banLength(seconds: number): string {
  return seconds > 0 ? `For ${formatDuration(seconds * 1000)}` : 'Permanent';
}

function effectHeight(tx: TxRow, outcome: TimelineOutcome, maxDelay: number): number | null {
  const confirmed = typeof tx.blockHeight === 'number' ? tx.blockHeight : null;
  if (outcome === 'done')
    return typeof tx.approvalHeight === 'number' ? tx.approvalHeight : confirmed;
  if (outcome === 'expired') return confirmed === null ? null : confirmed + maxDelay + 1;
  if (outcome === 'rejected')
    return typeof tx.approvalHeight === 'number' ? tx.approvalHeight : null;
  return null;
}

interface PersonState {
  member: boolean;
  invite: boolean;
  request: boolean;
}

/** An event before the walk in chain order words it. */
type BaseEvent = Omit<
  TimelineEvent,
  'title' | 'decline' | 'joinRequest' | 'becameMember' | 'endedMembership'
>;

/** 1 for what the Minter Admins' signatures decided (or their running out), applied after a block's own transactions. */
function bySignatures(e: BaseEvent): 0 | 1 {
  return typeof e.tx.approvalHeight === 'number' || e.outcome === 'expired' ? 1 : 0;
}

/**
 * Chain order: by the block each event took effect in (or was decided or
 * proposed in), a block's own transactions before what the signatures apply
 * in it (as rules/decline.ts walks one account's history), then by time. A
 * decided event's time is estimated from block heights, so the time alone
 * orders only events without a block height.
 */
function chainOrder(a: BaseEvent, b: BaseEvent): number {
  const aHeight = a.atHeight ?? a.proposedHeight;
  const bHeight = b.atHeight ?? b.proposedHeight;
  if (aHeight === null || bHeight === null) return a.at - b.at;
  return aHeight - bHeight || bySignatures(a) - bySignatures(b) || a.proposedAt - b.proposedAt;
}

/**
 * Events from confirmed MINTER group transactions, newest first. Rows that
 * aren't about MINTER, approvals and duplicates are left out.
 */
export function buildTimeline(rows: TxRow[], ctx: TimelineContext): TimelineEvent[] {
  const seen = new Set<string>();
  const base: BaseEvent[] = [];
  for (const tx of rows) {
    if (!tx || seen.has(tx.signature) || !isMinterTx(tx)) continue;
    const kind = kindOf(tx);
    // Joins and leaves need no approval; anything else waits for the admins.
    const outcome =
      kind === 'join' || kind === 'leave'
        ? tx.approvalStatus === 'INVALID'
          ? null
          : 'done'
        : outcomeOf(tx);
    if (!kind || !outcome) continue;
    seen.add(tx.signature);
    const proposedHeight = typeof tx.blockHeight === 'number' ? tx.blockHeight : null;
    const atHeight = effectHeight(tx, outcome, ctx.maximumBlockDelay);
    const at =
      atHeight !== null && proposedHeight !== null
        ? tx.timestamp + Math.max(0, atHeight - proposedHeight) * ctx.msPerBlock
        : tx.timestamp;
    const reason = typeof tx.reason === 'string' && tx.reason.trim() ? tx.reason.trim() : null;
    let detail: string | null = null;
    if (kind === 'ban' && outcome === 'done') detail = banLength(Number(tx.timeToLive ?? 0));
    if (kind === 'invite' && outcome === 'expired')
      detail = 'Not enough approvals in time. They can be nominated again.';
    if (outcome === 'rejected')
      detail =
        kind === 'invite'
          ? 'Enough Minter Admins rejected it. They can be nominated again.'
          : 'Enough Minter Admins rejected it.';
    base.push({
      signature: tx.signature,
      kind,
      outcome,
      subject:
        kind === 'join' || kind === 'leave' ? (tx.creatorAddress ?? null) : decisionSubject(tx),
      creator: tx.creatorAddress ?? null,
      proposedAt: tx.timestamp,
      proposedHeight,
      at,
      atHeight,
      detail,
      reason,
      tone:
        outcome === 'done'
          ? GOOD.has(kind)
            ? 'good'
            : BAD.has(kind)
              ? 'bad'
              : 'neutral'
          : 'neutral',
      tx,
    });
  }

  // Walk forward in chain order to tell joins from join requests.
  const chronological = [...base].sort(chainOrder);
  const states = new Map<string, PersonState>();
  const stateOf = (address: string) => {
    let s = states.get(address);
    if (!s) {
      s = { member: false, invite: false, request: false };
      states.set(address, s);
    }
    return s;
  };
  const events: TimelineEvent[] = chronological.map((e) => {
    let title: string;
    let joinRequest = false;
    let becameMember = false;
    let endedMembership = false;
    const s = e.subject ? stateOf(e.subject) : null;
    // A kick of someone who asked to join and isn't a member declines their join request.
    const marked = e.tx.declinesJoinRequest;
    const decline =
      e.kind === 'kick' &&
      (typeof marked === 'boolean' ? marked : Boolean(s?.request && !s.member));
    const own = {
      kind: e.kind as DecisionKind,
      subject: e.subject,
      creatorAddress: e.creator,
      decline,
    };
    // NOT_REQUIRED: it needed no approval, so its title doesn't say approved.
    const noApproval = e.tx.approvalStatus === 'NOT_REQUIRED';
    if (e.outcome !== 'done') {
      title = e.kind === 'invite' ? 'Nominated for MINTER' : `Proposed: ${decisionTitle(own)}`;
    } else if (decline) {
      title = DECLINED_TITLE;
      if (s) s.request = false;
    } else if (e.kind === 'removeAdmin' && isOwnAdminChange(own)) {
      title = 'Stepped down as Minter Admin';
    } else if (e.kind === 'invite') {
      // Marked from the invitee's own history (History's windows), which holds what came before these rows.
      const marked = e.tx.addsAtOnce;
      if (typeof marked === 'boolean' ? marked : s?.request) {
        title = noApproval ? 'Invited and added to MINTER' : 'Approved and added to MINTER';
        becameMember = !s?.member;
        if (s) Object.assign(s, { member: true, request: false, invite: false });
      } else {
        title = noApproval ? 'Invited to MINTER' : 'Approved for MINTER';
        if (s) s.invite = true;
      }
    } else if (e.kind === 'join') {
      // Marked from the joiner's own history (History's windows), which holds what came before these rows.
      const marked = e.tx.makesMember;
      if (typeof marked === 'boolean' ? marked : s?.invite || s?.member) {
        title = 'Joined MINTER';
        becameMember = !s?.member;
        if (s) Object.assign(s, { member: true, invite: false, request: false });
      } else {
        title = 'Asked to join MINTER';
        joinRequest = true;
        if (s) s.request = true;
      }
    } else {
      title = noApproval && e.kind === 'cancelInvite' ? 'Invite cancelled' : DONE_TITLE[e.kind];
      // Whatever let a member in was used, even when these rows don't show it.
      if (s && (e.kind === 'kick' || e.kind === 'ban')) {
        endedMembership = s.member || e.kind === 'kick';
        Object.assign(s, { member: false, request: false, invite: false });
      }
      if (s && e.kind === 'leave') {
        endedMembership = true;
        Object.assign(s, { member: false, invite: false });
      }
      // As in rules/decline.ts: a cancelled invite can't let them in.
      if (s && e.kind === 'cancelInvite') s.invite = false;
    }
    return {
      ...e,
      title,
      tone: joinRequest || decline ? 'neutral' : e.tone,
      decline,
      joinRequest,
      becameMember,
      endedMembership,
    };
  });
  return events.sort(
    (a, b) =>
      b.at - a.at || (b.atHeight ?? b.proposedHeight ?? 0) - (a.atHeight ?? a.proposedHeight ?? 0)
  );
}

/** "Target 9 → 8 signatures (21 → 20 admin seats)": what an approved admin change did to the target. */
export function targetStepDetail(step: TargetStep): string {
  return step.neededBefore !== step.neededAfter
    ? `Target ${step.neededBefore} → ${plural(step.neededAfter, 'approval')} (${step.countBefore} → ${step.countAfter} admin seats)`
    : `Admin seats ${step.countBefore} → ${step.countAfter}; the target stayed at ${plural(step.neededAfter, 'approval')}`;
}

/**
 * Approved admin changes say what they did to the target (from
 * rules/targetShift.ts targetSteps); other events are left as they are.
 */
export function withTargetSteps(events: TimelineEvent[], steps: TargetStep[]): TimelineEvent[] {
  if (!steps.length) return events;
  const bySignature = new Map(steps.map((step) => [step.signature, step]));
  return events.map((event) => {
    const step = bySignature.get(event.signature);
    if (!step || event.outcome !== 'done') return event;
    if (event.kind !== 'addAdmin' && event.kind !== 'removeAdmin') return event;
    return { ...event, detail: targetStepDetail(step) };
  });
}

/**
 * One address's own history rows, with the invitee filled in on cancelled
 * invites: Core's answer leaves it out, but a cancellation in someone's
 * history that they didn't create is about them.
 */
export function withOwnSubject(rows: TxRow[], address: string): TxRow[] {
  return rows.map((tx) =>
    tx.type === 'CANCEL_GROUP_INVITE' && !tx.invitee && tx.creatorAddress !== address
      ? { ...tx, invitee: address }
      : tx
  );
}

/** Events about one person (their own joins and leaves included), newest first. */
export function eventsAbout(events: TimelineEvent[], address: string): TimelineEvent[] {
  return events.filter((e) => e.subject === address);
}

/** What a Minter Admin proposed for others, newest first. */
export function proposalsBy(events: TimelineEvent[], address: string): TimelineEvent[] {
  return events.filter(
    (e) => e.creator === address && e.subject !== address && e.kind !== 'join' && e.kind !== 'leave'
  );
}

/**
 * When the person's current membership started, from their events (null
 * when it began before the history in hand, or they aren't a member).
 */
export function memberSince(events: TimelineEvent[], address: string): number | null {
  for (const e of eventsAbout(events, address)) {
    if (e.endedMembership) return null;
    if (e.becameMember) return e.at;
  }
  return null;
}

// ---- the whole group, by window ------------------------------------------

export const HISTORY_WINDOW_DAYS = 30;
const WINDOW_MS = HISTORY_WINDOW_DAYS * 86_400_000;
/**
 * Windows History reads at most (about three years): MINTER began in
 * September 2024, and History stops at its creation before this.
 */
export const HISTORY_MAX_WINDOWS = 36;

export interface HistoryAnchor {
  height: number;
  timestamp: number;
}

export interface HistoryWindow {
  index: number;
  startHeight: number;
  endHeight: number;
  startMs: number;
  endMs: number;
  rows: TxRow[];
  truncated: boolean;
}

/** How long a window stays cached: the newest moves with the chain. */
const windowTtl = (index: number) => (index === 0 ? 2 * 60_000 : 30 * 60_000);

/**
 * MINTER's group transactions in window `index` (0 = the last 30 days before
 * `anchor`, 1 = the 30 days before that, …), as read (key
 * `timelineraw:<anchor height>:<index>`): decisions with txGroupId 694 and
 * MINTER joins and leaves. A window from before group approval began
 * (getApprovalStart) reads its decisions by type over every group, as they
 * carry txGroupId 0.
 */
function loadWindowRows(
  anchor: HistoryAnchor,
  index: number,
  options: { force?: boolean }
): Promise<HistoryWindow> {
  return fetchQuery(
    `timelineraw:${anchor.height}:${index}`,
    async () => {
      const endMs = anchor.timestamp - index * WINDOW_MS;
      const startMs = endMs - WINDOW_MS;
      const [startBlock, endBlock, approval] = await Promise.all([
        getBlockAtTime(startMs),
        index === 0 ? Promise.resolve({ height: anchor.height }) : getBlockAtTime(endMs),
        getApprovalStart(anchor.height),
      ]);
      const startHeight = Math.max(1, startBlock.height + 1);
      const endHeight = Math.min(anchor.height, endBlock.height);
      if (endHeight < startHeight)
        return { index, startHeight, endHeight, startMs, endMs, rows: [], truncated: false };
      const early = !approval || startHeight < approval.height;
      const [decisions, joins] = await Promise.all([
        (early ? getGroupTxsInRange : getDecisionsInRange)(
          APPROVAL_GATED_TYPES,
          startHeight,
          endHeight,
          options
        ),
        getGroupTxsInRange(['JOIN_GROUP', 'LEAVE_GROUP'], startHeight, endHeight, options),
      ]);
      return {
        index,
        startHeight,
        endHeight,
        startMs,
        endMs,
        rows: [...decisions.rows, ...joins.rows],
        truncated: decisions.truncated || joins.truncated,
      };
    },
    { ttlMs: windowTtl(index), force: options.force }
  );
}

/**
 * MINTER's group transactions in window `index` (loadWindowRows), with
 * kicks, joins and invites marked from the person's own history
 * (withOwnHistoryMarks; key `timeline:<anchor height>:<index>`).
 */
export function loadHistoryWindow(
  anchor: HistoryAnchor,
  index: number,
  options: { force?: boolean } = {}
): Promise<HistoryWindow> {
  return fetchQuery(
    `timeline:${anchor.height}:${index}`,
    async () => {
      const window = await loadWindowRows(anchor, index, options);
      return { ...window, rows: await withOwnHistoryMarks(window.rows) };
    },
    { ttlMs: windowTtl(index), force: options.force }
  );
}

/** One person's MINTER story from their own history, and whether that history was read whole. */
interface OwnStory {
  story: JoinRequestStory;
  whole: boolean;
}

/**
 * Each person's MINTER story from their own history (the cached read their
 * page makes, four at a time). People whose history can't be read are left
 * out: their rows are read from the rows in hand alone.
 */
async function ownStories(addresses: readonly string[]): Promise<Map<string, OwnStory>> {
  const stories = new Map<string, OwnStory>();
  await mapLimit([...new Set(addresses)], 4, async (address) => {
    try {
      const history = await getAddressHistory(address);
      stories.set(address, {
        story: joinRequestStory(address, history.rows),
        whole: !history.truncated,
      });
    } catch {
      // Unread.
    }
  });
  return stories;
}

/** The MINTER kicks among `rows`, but those about `skip`. */
function kicksIn(rows: readonly TxRow[], skip?: string): TxRow[] {
  return rows.filter((tx) => tx.type === 'GROUP_KICK' && tx.member && tx.member !== skip);
}

/** Whether each kick declined a join request, by signature, where its person's story was read. */
function kickMarks(
  kicks: readonly TxRow[],
  stories: ReadonlyMap<string, OwnStory>
): Map<string, boolean> {
  const marks = new Map<string, boolean>();
  for (const tx of kicks) {
    const own = stories.get(tx.member as string);
    if (own) marks.set(tx.signature, isDeclineIn(own.story, tx));
  }
  return marks;
}

/**
 * Whether each MINTER kick among `rows` declined (or, not applied, proposed
 * to decline) a join request, by signature, from the kicked person's own
 * MINTER history (the cached read their page makes, four at a time). Kicks
 * whose person's history can't be read, or about `skip`, are left out.
 */
export async function declineMarks(
  rows: readonly TxRow[],
  skip?: string
): Promise<Map<string, boolean>> {
  const kicks = kicksIn(rows, skip);
  return kickMarks(kicks, await ownStories(kicks.map((tx) => tx.member as string)));
}

/** An applied MINTER invite, with the block it took effect in. */
interface AppliedInvite {
  tx: TxRow;
  invitee: string;
  height: number;
}

/** An applied MINTER invite: APPROVED, or NOT_REQUIRED from before group approval. */
export function isAppliedInvite(tx: TxRow): boolean {
  return (
    tx.type === 'GROUP_INVITE' &&
    Boolean(tx.invitee) &&
    isMinterTx(tx) &&
    (tx.approvalStatus === 'APPROVED' || tx.approvalStatus === 'NOT_REQUIRED')
  );
}

/** The applied MINTER invites among `rows`. */
function appliedInvites(rows: readonly TxRow[]): AppliedInvite[] {
  const invites: AppliedInvite[] = [];
  for (const tx of rows) {
    if (!isAppliedInvite(tx) || !tx.invitee) continue;
    const height = typeof tx.approvalHeight === 'number' ? tx.approvalHeight : tx.blockHeight;
    if (typeof height === 'number') invites.push({ tx, invitee: tx.invitee, height });
  }
  return invites;
}

/** A MINTER JOIN_GROUP with its creator and block. */
type MinterJoin = TxRow & { creatorAddress: string; blockHeight: number };

/** The MINTER JOIN_GROUPs among `rows`. */
function minterJoins(rows: readonly TxRow[]): MinterJoin[] {
  return rows.filter(
    (tx): tx is MinterJoin =>
      tx.type === 'JOIN_GROUP' &&
      isMinterTx(tx) &&
      typeof tx.creatorAddress === 'string' &&
      typeof tx.blockHeight === 'number'
  );
}

/** The lowest height for each address. */
function earliest(entries: Iterable<[string, number]>): Map<string, number> {
  const first = new Map<string, number>();
  for (const [address, height] of entries)
    first.set(address, Math.min(height, first.get(address) ?? Infinity));
  return first;
}

/**
 * The blocks of the applied MINTER cancelled invites among `rows` that
 * don't say whose invite they cancelled (Core's answer leaves the invitee
 * out).
 */
function unnamedCancels(rows: readonly TxRow[]): number[] {
  return rows
    .filter(
      (tx) =>
        tx.type === 'CANCEL_GROUP_INVITE' &&
        !tx.invitee &&
        isMinterTx(tx) &&
        (tx.approvalStatus === 'APPROVED' || tx.approvalStatus === 'NOT_REQUIRED') &&
        typeof tx.blockHeight === 'number'
    )
    .map((tx) => tx.blockHeight as number);
}

/**
 * Each MINTER JOIN_GROUP among `rows`, with the block its creator's latest
 * applied invite before it in `rows` took effect in (null for none), and
 * whether a cancelled invite that doesn't say whose it was (it may have been
 * theirs) lies between the two.
 */
function joinsAndInvites(
  rows: readonly TxRow[]
): Array<{ tx: MinterJoin; invitedAt: number | null; cancelled: boolean }> {
  const invitedAt = new Map<string, number[]>();
  for (const i of appliedInvites(rows))
    invitedAt.set(i.invitee, [...(invitedAt.get(i.invitee) ?? []), i.height]);
  const cancels = unnamedCancels(rows);
  return minterJoins(rows).map((tx) => {
    const before = (invitedAt.get(tx.creatorAddress) ?? []).filter((h) => h < tx.blockHeight);
    const latest = before.length ? Math.max(...before) : null;
    return {
      tx,
      invitedAt: latest,
      cancelled: latest !== null && cancels.some((h) => h >= latest && h < tx.blockHeight),
    };
  });
}

/**
 * The MINTER JOIN_GROUPs among `rows` the rows alone can't explain: those
 * with no applied invite for their creator before them in `rows` (the rows
 * would take each for a join request, whatever came before them), and those
 * whose latest such invite is followed, before the join, by a cancelled
 * invite that doesn't say whose it was (it may have been theirs).
 */
export function joinsToCheck(rows: readonly TxRow[]): TxRow[] {
  return joinsAndInvites(rows)
    .filter((j) => j.invitedAt === null || j.cancelled)
    .map((j) => j.tx);
}

/**
 * The MINTER JOIN_GROUPs among `rows` whose creator's latest applied invite
 * before them in `rows` is followed, before the join, by a cancelled invite
 * that doesn't say whose it was: rows from MINTER's start explain any other.
 */
export function joinsAfterUnnamedCancels(rows: readonly TxRow[]): TxRow[] {
  return joinsAndInvites(rows)
    .filter((j) => j.cancelled)
    .map((j) => j.tx);
}

/**
 * The applied MINTER invites among `rows` with no MINTER JOIN_GROUP of
 * their invitee in `rows` at or before the block they took effect in: the
 * rows alone take each for an invite that waits for them, whatever came
 * before them.
 */
export function invitesToCheck(rows: readonly TxRow[]): TxRow[] {
  const joinedAt = earliest(
    minterJoins(rows).map((tx): [string, number] => [tx.creatorAddress, tx.blockHeight])
  );
  return appliedInvites(rows)
    .filter((i) => !((joinedAt.get(i.invitee) ?? Infinity) <= i.height))
    .map((i) => i.tx);
}

/** A mark buildTimeline reads from a row, set from the person's own history. */
type RowMark = 'declinesJoinRequest' | 'makesMember' | 'addsAtOnce';

/** The rows with `key` set on each marked row. */
function withMarks(rows: TxRow[], key: RowMark, marks: ReadonlyMap<string, boolean>): TxRow[] {
  if (!marks.size) return rows;
  return rows.map((tx) =>
    marks.has(tx.signature) ? { ...tx, [key]: marks.get(tx.signature) } : tx
  );
}

/** The rows with each marked JOIN_GROUP's `makesMember` set (buildTimeline reads it). */
export function withJoinMarks(rows: TxRow[], marks: ReadonlyMap<string, boolean>): TxRow[] {
  return withMarks(rows, 'makesMember', marks);
}

/**
 * declineMarks for the kicks in an account's own history that are about
 * others (the ones a Minter Admin proposed), key `declinemarks:<address>`.
 */
export function loadDeclineMarks(
  address: string,
  rows: readonly TxRow[],
  options: { force?: boolean } = {}
): Promise<Map<string, boolean>> {
  return fetchQuery(`declinemarks:${address}`, () => declineMarks(rows, address), {
    ttlMs: 2 * 60_000,
    force: options.force,
  });
}

/** The rows with each marked kick's `declinesJoinRequest` set (buildTimeline reads it). */
export function withDeclineMarks(rows: TxRow[], marks: ReadonlyMap<string, boolean>): TxRow[] {
  return withMarks(rows, 'declinesJoinRequest', marks);
}

/** Marks read from each person's story where their history was read whole, by signature. */
function wholeStoryMarks(
  txs: readonly TxRow[],
  stories: ReadonlyMap<string, OwnStory>,
  person: (tx: TxRow) => string,
  read: (story: JoinRequestStory, tx: TxRow) => boolean | undefined
): Map<string, boolean> {
  const marks = new Map<string, boolean>();
  for (const tx of txs) {
    const own = stories.get(person(tx));
    const mark = own?.whole ? read(own.story, tx) : undefined;
    if (mark !== undefined) marks.set(tx.signature, mark);
  }
  return marks;
}

const inviteeOf = (tx: TxRow) => tx.invitee as string;

/**
 * Whether each applied MINTER invite among `rows` added its invitee at once
 * (they had asked to join), by signature, from the invitee's own MINTER
 * history (the cached read their page makes, four at a time). Invites whose
 * invitee's history can't be read whole are left out.
 */
export async function inviteMarks(rows: readonly TxRow[]): Promise<Map<string, boolean>> {
  const invites = appliedInvites(rows).map((i) => i.tx);
  const stories = await ownStories(invites.map(inviteeOf));
  return wholeStoryMarks(invites, stories, inviteeOf, isAddedIn);
}

/** The rows with each marked invite's `addsAtOnce` set (buildTimeline reads it). */
export function withInviteMarks(rows: TxRow[], marks: ReadonlyMap<string, boolean>): TxRow[] {
  return withMarks(rows, 'addsAtOnce', marks);
}

/**
 * `rows` with every kick marked (declineMarks), and every JOIN_GROUP and
 * approved invite the rows can't explain (joinsToCheck, invitesToCheck)
 * marked from the person's own history, for History's windows: each
 * person's history is read once. Joins and invites are marked only from a
 * history read whole.
 */
export async function withOwnHistoryMarks(rows: TxRow[]): Promise<TxRow[]> {
  const kicks = kicksIn(rows);
  const joins = joinsToCheck(rows);
  const invites = invitesToCheck(rows);
  const stories = await ownStories([
    ...kicks.map((tx) => tx.member as string),
    ...joins.map((tx) => tx.creatorAddress as string),
    ...invites.map(inviteeOf),
  ]);
  const declines = withMarks(rows, 'declinesJoinRequest', kickMarks(kicks, stories));
  const joined = withMarks(
    declines,
    'makesMember',
    wholeStoryMarks(joins, stories, (tx) => tx.creatorAddress as string, isJoinIn)
  );
  return withInviteMarks(joined, wholeStoryMarks(invites, stories, inviteeOf, isAddedIn));
}

/**
 * The newest `count` windows together (key `timelines:<anchor height>:<count>`),
 * three at a time, so a year's worth doesn't ask the node for everything at
 * once. Each window is cached on its own, so "Load older" or a longer period
 * fetches only the new ones, and a refresh reloads only the newest.
 */
export function loadHistoryWindows(
  anchor: HistoryAnchor,
  count: number,
  options: { force?: boolean } = {}
): Promise<HistoryWindow[]> {
  return fetchQuery(
    `timelines:${anchor.height}:${count}`,
    () =>
      mapLimit(
        Array.from({ length: Math.max(1, count) }, (_, i) => i),
        3,
        (i) => loadHistoryWindow(anchor, i, { force: Boolean(options.force) && i === 0 })
      ),
    { ttlMs: 2 * 60_000, force: options.force }
  );
}

/** A proposal that didn't happen: it expired, or was rejected. */
const didntHappen = (tx: TxRow) =>
  tx.approvalStatus === 'EXPIRED' || tx.approvalStatus === 'REJECTED';

/**
 * All of MINTER's history, the `count` windows back to its start (they must
 * reach it), for a view that reaches back before group approval began (key
 * `timelines:<anchor height>:<count>:whole`), three windows at a time. Rows
 * from MINTER's start tell each person's story in chain order, so only what
 * they can't tell is marked from the person's own history: a kick that
 * expired or was rejected (a proposal is read as the story stood when it was
 * made) and a join after a cancelled invite that doesn't say whose it was.
 */
export function loadWholeHistory(
  anchor: HistoryAnchor,
  count: number,
  options: { force?: boolean } = {}
): Promise<HistoryWindow[]> {
  return fetchQuery(
    `timelines:${anchor.height}:${count}:whole`,
    async () => {
      const windows = await mapLimit(
        Array.from({ length: Math.max(1, count) }, (_, i) => i),
        3,
        (i) => loadWindowRows(anchor, i, { force: Boolean(options.force) && i === 0 })
      );
      const rows = windows.flatMap((w) => w.rows);
      const kicks = kicksIn(rows).filter(didntHappen);
      const joins = joinsAfterUnnamedCancels(rows);
      if (!kicks.length && !joins.length) return windows;
      const joiner = (tx: TxRow) => tx.creatorAddress as string;
      const stories = await ownStories([
        ...kicks.map((tx) => tx.member as string),
        ...joins.map(joiner),
      ]);
      const declines = kickMarks(kicks, stories);
      const joined = wholeStoryMarks(joins, stories, joiner, isJoinIn);
      return windows.map((w) => ({
        ...w,
        rows: withMarks(withMarks(w.rows, 'declinesJoinRequest', declines), 'makesMember', joined),
      }));
    },
    { ttlMs: 2 * 60_000, force: options.force }
  );
}
