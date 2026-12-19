/**
 * Comment threads, pure (data/comments.ts reads, components/comments shows):
 *
 * - which keys belong to a decision or a nomination (a nomination's comments
 *   from before its first signature stay with it once Minter Admins sign);
 * - which QDN search rows are its comments;
 * - which Minter Admin hides count (the newest valid one per comment);
 * - the threads a viewer sees: newest first, each with its replies (oldest
 *   first), deleted comments as "Deleted" in their place, hidden and muted
 *   ones collapsed, and the viewer's own just-published ones straight away;
 *   and a thread as a tree, each reply under the one it answers;
 * - the orders a viewer picks from (Minter Admins, 2026-12-19: "Sort by
 *   newest replies or highlight them", "Date and time order would be great,
 *   even if the replies are to older messages"): threads by their latest
 *   activity, or every comment and reply on its own by time, newest or
 *   oldest first; and, for each comment, the replies that answer it;
 * - a nomination's comments from the nominee's earlier nominations, each
 *   with the round it was written in (Simon, 2026-11-24: "I want the old
 *   comments to stay … with the note next to the old comments, that the
 *   comment is from previous nomination").
 */
import type { Decision } from '../rules/decision';
import type { EarlierRound, NominationState } from '../rules/nomination';
import {
  commentRef,
  decisionCommentKey,
  nominationCommentKey,
  parseCommentIdentifier,
  type CommentKeyKind,
  type CommentRecord,
  type HideRecord,
} from './commentRecords';
import { parseAdminCommentIdentifier } from './adminNoteRecords';
import { imagesWord, isImageOnlyText, sameImages, type CommentImage } from './commentImages';
import type { QdnRow, TxRow } from './types';

/** Allowance for clock differences between a transaction and a QDN row. */
export const ROUND_SLACK_MS = 10 * 60_000;
/**
 * Comments under a nominee's address count for a nomination from this long
 * before it was last published (a republish restarts its waiting window), and
 * never from before an earlier round's invite, nor while an earlier round
 * that lapsed still counted (Simon, 2026-11-20: "make sure there are no more
 * mistakes like this").
 */
export const ADDRESS_LOOKBACK_MS = 30 * 86_400_000;

export interface CommentKeySpan {
  key: string;
  /** Comments under this key posted before this time (ms) belong to something earlier. */
  since: number | null;
}

/** A nominee's earlier nominations, whose comments a nomination keeps (folded, marked). */
export interface EarlierComments {
  /** Their address: its comments from before this nomination's span are from those. */
  nominee: string;
  /** Oldest first (data/nominations.ts → Nomination.earlierRounds). */
  rounds: EarlierRound[];
}

export interface CommentTarget {
  /** Where new comments go. */
  postKey: string;
  /** Every key whose comments belong here. */
  keys: CommentKeySpan[];
  /** A nomination's earlier rounds: their comments are listed too, each marked with its round. */
  earlier?: EarlierComments;
}

/**
 * Where an earlier round's comments are: under the nominee's address from
 * the first round's start, and under each decided round's invite.
 */
export function earlierSpans(target: CommentTarget): CommentKeySpan[] {
  const earlier = target.earlier;
  if (!earlier?.rounds.length) return [];
  return [
    {
      key: nominationCommentKey(earlier.nominee),
      since: earlier.rounds[0].startedAt - ROUND_SLACK_MS,
    },
    ...earlier.rounds.flatMap((round) =>
      round.invite
        ? [
            {
              key: decisionCommentKey(round.invite.signature),
              since: round.invite.at - ROUND_SLACK_MS,
            },
          ]
        : []
    ),
  ];
}

/** Every key to search for the target's comments, this round's and earlier ones', each once. */
export function searchKeys(target: CommentTarget): string[] {
  return [...new Set([...target.keys, ...earlierSpans(target)].map((span) => span.key))];
}

/** A target from a key kind and a decision's signature or a nominee's address. */
export function commentTarget(
  kind: CommentKeyKind,
  value: string,
  since: number | null = null
): CommentTarget {
  const key = kind === 'decision' ? decisionCommentKey(value) : nominationCommentKey(value);
  return { postKey: key, keys: [{ key, since }] };
}

/** One stable string per target (store keys). */
export function targetId(target: CommentTarget): string {
  const own = target.keys.map((k) => `${k.key}@${k.since ?? ''}`).join('+');
  const earlier = target.earlier?.rounds.length
    ? `~${target.earlier.rounds.map((r) => `${r.startedAt}/${r.endedAt}/${r.outcome}`).join(',')}`
    : '';
  return own + earlier;
}

/** What a nomination needs here (data/nominations.ts → Nomination). */
export interface NominationForComments {
  nominee: string;
  state: NominationState;
  publishedAt: number;
  nomination: { publishedAt: number } | null;
  decision: Pick<Decision, 'signature' | 'createdAt'> | null;
  latestInvite: Pick<TxRow, 'signature' | 'timestamp'> | null;
  /** When an earlier round's records stopped counting (data/nominations.ts). */
  earlierRoundEnd?: number | null;
  /** The nominee's rounds before this one (data/nominations.ts): their comments stay, marked. */
  earlierRounds?: EarlierRound[];
}

/** The nomination's earlier rounds as a target's `earlier`, when it has any. */
function earlierOf(n: NominationForComments): Pick<CommentTarget, 'earlier'> {
  return n.earlierRounds?.length
    ? { earlier: { nominee: n.nominee, rounds: n.earlierRounds } }
    : {};
}

const DECIDED: ReadonlySet<NominationState> = new Set([
  'approved',
  'joined',
  'expired',
  'rejected',
]);

/** The nominee's address span: this round's comments from before its first signature. */
function addressSpan(
  n: NominationForComments,
  invite: { timestamp: number } | null
): CommentKeySpan {
  const published = n.nomination?.publishedAt ?? n.publishedAt;
  const earlierInvite =
    n.latestInvite && (!invite || n.latestInvite.timestamp < invite.timestamp - ROUND_SLACK_MS)
      ? n.latestInvite.timestamp
      : null;
  return {
    key: nominationCommentKey(n.nominee),
    // Never from an earlier round: its invite, or, for one that lapsed, when it stopped counting.
    since: Math.max(
      published - ADDRESS_LOOKBACK_MS,
      earlierInvite ?? Number.NEGATIVE_INFINITY,
      n.earlierRoundEnd ?? Number.NEGATIVE_INFINITY
    ),
  };
}

/**
 * A nomination's comments: under its decision once a Minter Admin signed
 * (or under the invite that decided it), with the ones from before.
 */
export function nominationCommentTarget(n: NominationForComments): CommentTarget {
  const hasRecord = Boolean(n.nomination);
  const invite = n.decision
    ? { signature: n.decision.signature, timestamp: n.decision.createdAt }
    : n.latestInvite && DECIDED.has(n.state)
      ? n.latestInvite
      : null;
  if (!invite) {
    const span = addressSpan(n, null);
    return { postKey: span.key, keys: [span], ...earlierOf(n) };
  }
  const key = decisionCommentKey(invite.signature);
  const keys: CommentKeySpan[] = [{ key, since: invite.timestamp - ROUND_SLACK_MS }];
  if (hasRecord) keys.push(addressSpan(n, invite));
  return { postKey: key, keys, ...earlierOf(n) };
}

/** A decision's comments; an invite's include its nomination's from before the first signature. */
export function decisionCommentTarget(
  d: Pick<Decision, 'signature' | 'kind' | 'subject' | 'createdAt'>,
  nomination?: NominationForComments | null
): CommentTarget {
  const key = decisionCommentKey(d.signature);
  const keys: CommentKeySpan[] = [{ key, since: d.createdAt - ROUND_SLACK_MS }];
  if (d.kind === 'invite' && nomination?.nomination && nomination.nominee === d.subject) {
    keys.push(addressSpan(nomination, { timestamp: d.createdAt }));
  }
  const mine = d.kind === 'invite' && nomination && nomination.nominee === d.subject;
  return { postKey: key, keys, ...(mine ? earlierOf(nomination) : {}) };
}

/** The earliest time any of the target's comments can have, earlier rounds' too (null: any time). */
export function targetSince(target: CommentTarget): number | null {
  let earliest = Number.POSITIVE_INFINITY;
  for (const span of [...target.keys, ...earlierSpans(target)]) {
    if (span.since === null) return null;
    earliest = Math.min(earliest, span.since);
  }
  return Number.isFinite(earliest) ? earliest : null;
}

export interface CommentRow {
  ref: string;
  name: string;
  identifier: string;
  key: string;
  /** When it was first published (the QDN row's `created`, ms). */
  postedAt: number;
  /** Its newest version (ms). */
  updatedAt: number;
  /** What the body cache is keyed by: the latest signature, or the newest time. */
  version: string | number;
  /** A comment for the Minter Admins only, encrypted to them (data/adminNoteRecords.ts). */
  adminOnly?: true;
  /** From the nominee's earlier nomination: the round it was written in. */
  earlier?: EarlierRound;
}

/**
 * Which earlier round a comment under `key` posted at `postedAt` belongs to,
 * or null when it is none of them: under a decided round's invite, that
 * round; under the nominee's address, the last round begun before it.
 */
function earlierRoundOf(target: CommentTarget, key: string, postedAt: number): EarlierRound | null {
  const earlier = target.earlier;
  if (!earlier?.rounds.length) return null;
  const rounds = earlier.rounds;
  for (const round of rounds)
    if (round.invite && decisionCommentKey(round.invite.signature) === key)
      return postedAt >= round.invite.at - ROUND_SLACK_MS ? round : null;
  if (key !== nominationCommentKey(earlier.nominee)) return null;
  if (postedAt < rounds[0].startedAt - ROUND_SLACK_MS) return null;
  let found = rounds[0];
  for (const round of rounds) if (round.startedAt - ROUND_SLACK_MS <= postedAt) found = round;
  return found;
}

/**
 * The search rows that are this target's comments, each once, newest first:
 * public ones, or with `adminOnly` the Minter Admins' own (`qmp-macomment-`).
 * Those from the nominee's earlier nominations (`target.earlier`) carry
 * their round in `earlier`.
 */
export function commentRowsFor(
  target: CommentTarget,
  rows: readonly QdnRow[],
  options: { adminOnly?: boolean } = {}
): CommentRow[] {
  const spans = new Map(target.keys.map((span) => [span.key, span]));
  const byRef = new Map<string, CommentRow>();
  const parse = options.adminOnly ? parseAdminCommentIdentifier : parseCommentIdentifier;
  for (const row of rows) {
    const parsed = parse(row.identifier);
    if (!parsed || typeof row.name !== 'string' || !row.name) continue;
    const span = spans.get(parsed.key);
    const current = Boolean(span && (span.since === null || row.created >= span.since));
    const earlier = current ? null : earlierRoundOf(target, parsed.key, row.created);
    if (!current && !earlier) continue;
    const updatedAt = row.updated ?? row.created;
    const ref = commentRef(row.name, row.identifier);
    const existing = byRef.get(ref);
    if (existing && existing.updatedAt >= updatedAt) continue;
    byRef.set(ref, {
      ref,
      name: row.name,
      identifier: row.identifier,
      key: parsed.key,
      postedAt: row.created,
      updatedAt,
      version: row.latestSignature ?? updatedAt,
      ...(options.adminOnly ? { adminOnly: true as const } : {}),
      ...(earlier ? { earlier } : {}),
    });
  }
  return [...byRef.values()].sort(
    (a, b) => b.postedAt - a.postedAt || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)
  );
}

export type CommentBody =
  /** `from`: shown from that Minter Admin's copy (a poll's share), not read directly. */
  | { status: 'ok'; record: CommentRecord; from?: string }
  /** Couldn't be read from QDN; `fetching` while the node still asks its peers. */
  | { status: 'unavailable'; fetching?: boolean }
  /** Not a valid comment: never shown. */
  | { status: 'invalid' };

/**
 * The rows to read next for replies whose comment isn't read yet: for each
 * missing identifier, the first one published with it.
 */
export function missingParents(
  rows: readonly CommentRow[],
  bodies: ReadonlyMap<string, CommentBody>
): CommentRow[] {
  const wanted = new Set<string>();
  for (const body of bodies.values()) {
    if (body.status === 'ok' && body.record.replyTo) wanted.add(body.record.replyTo);
  }
  const first = new Map<string, CommentRow>();
  for (const row of rows) {
    if (!wanted.has(row.identifier)) continue;
    const current = first.get(row.identifier);
    if (!current || row.postedAt < current.postedAt) first.set(row.identifier, row);
  }
  return [...first.values()].filter((row) => !bodies.has(row.ref));
}

export interface HideRow {
  /** Who published the hide record. */
  name: string;
  updatedAt: number;
  record: HideRecord;
}

/**
 * Which comments are hidden: per comment, the newest hide record whose
 * publisher `isAdminName` accepts. Ties go to hidden.
 */
export function resolveHides(
  rows: readonly HideRow[],
  isAdminName: (name: string) => boolean
): Map<string, boolean> {
  const newest = new Map<string, { at: number; hidden: boolean }>();
  for (const row of rows) {
    if (!isAdminName(row.name)) continue;
    const ref = commentRef(row.record.commentName, row.record.commentIdentifier);
    const current = newest.get(ref);
    if (
      !current ||
      row.updatedAt > current.at ||
      (row.updatedAt === current.at && row.record.hidden)
    ) {
      newest.set(ref, { at: row.updatedAt, hidden: row.record.hidden });
    }
  }
  return new Map([...newest].map(([ref, v]) => [ref, v.hidden]));
}

/** A comment the viewer just published (or edited, or deleted), until QDN shows it. */
export interface OptimisticComment {
  ref: string;
  name: string;
  identifier: string;
  key: string;
  record: CommentRecord;
  at: number;
  /** One for the Minter Admins only. */
  adminOnly?: true;
}

export interface CommentView {
  ref: string;
  name: string;
  identifier: string;
  key: string;
  postedAt: number;
  /** When it was last edited (ms), or null. */
  editedAt: number | null;
  /** 'unavailable': its row is listed but its body couldn't be read. */
  status: 'shown' | 'unavailable';
  /** Unavailable for now: the node is still fetching it from peers. */
  fetching: boolean;
  /** Its words; empty for pictures alone (data/commentImages.ts: the stand-in isn't shown). */
  text: string;
  /** Its pictures, in order (none when deleted). */
  images?: CommentImage[];
  deleted: boolean;
  edited: boolean;
  replyTo: string | null;
  /** For a reply: whose comment it answers (threads are one level deep, so it may be another reply). */
  replyToName: string | null;
  /** For a reply: the `ref` of the comment it answers, to go to it. */
  replyToRef: string | null;
  /** For a reply: the start of the text it answers; null when that is deleted, hidden, muted or unread. */
  replyToExcerpt: string | null;
  /** For a reply: when the comment it answers was posted (ms). */
  replyToAt: number | null;
  hidden: boolean;
  muted: boolean;
  /** Published from here, not on QDN yet (or this version isn't). */
  pending: boolean;
  /** Shown from this Minter Admin's copy (a poll's share): the viewer can't read it directly. */
  from?: string;
  /** For the Minter Admins only, encrypted to them: marked as such, never hidden for everyone. */
  adminOnly?: true;
  /** From the nominee's earlier nomination: the round it was written in. */
  earlier?: EarlierRound;
}

export interface CommentThread {
  comment: CommentView;
  replies: CommentView[];
}

export function sameComment(a: CommentRecord, b: CommentRecord): boolean {
  return (
    a.text === b.text &&
    sameImages(a.images, b.images) &&
    Boolean(a.deleted) === Boolean(b.deleted) &&
    (a.replyTo ?? null) === (b.replyTo ?? null)
  );
}

export interface BuildThreadsInput {
  /** The rows whose bodies were read (a page of them, plus the comments their replies answer). */
  rows: readonly CommentRow[];
  bodies: ReadonlyMap<string, CommentBody>;
  hides: ReadonlyMap<string, boolean>;
  muted: ReadonlySet<string>;
  /** Only those whose key belongs to the target. */
  optimistic?: readonly OptimisticComment[];
  optimisticHides?: ReadonlyMap<string, boolean>;
}

const MAX_DEPTH = 20;

/** Characters of the answered comment a reply quotes (the quote shows two lines at most). */
export const REPLY_EXCERPT_CHARS = 140;

/** The start of a comment, on one line, for a reply's quote; nothing it wouldn't show itself. */
export function excerptOf(v: CommentView): string | null {
  if (v.status !== 'shown' || v.deleted || v.hidden || v.muted) return null;
  const text = v.text.replace(/\s+/g, ' ').trim();
  if (!text) return v.images?.length ? imagesWord(v.images.length) : null;
  return text.length > REPLY_EXCERPT_CHARS
    ? `${text.slice(0, REPLY_EXCERPT_CHARS).trimEnd()}…`
    : text;
}

/** A comment's words as shown: none when deleted, or when it is pictures alone. */
function textOf(record: CommentRecord | null): string {
  if (!record || record.deleted) return '';
  return isImageOnlyText(record.text, record.images?.length ?? 0) ? '' : record.text;
}

export function buildThreads(input: BuildThreadsInput): CommentThread[] {
  const pending = new Map((input.optimistic ?? []).map((o) => [o.ref, o]));
  const views: CommentView[] = [];
  const view = (
    base: Pick<
      CommentView,
      'ref' | 'name' | 'identifier' | 'key' | 'postedAt' | 'adminOnly' | 'earlier'
    >,
    record: CommentRecord | null,
    extra: { editedAt: number | null; pending: boolean; fetching?: boolean; from?: string }
  ): CommentView => ({
    ...base,
    editedAt: extra.editedAt,
    status: record ? 'shown' : 'unavailable',
    fetching: !record && Boolean(extra.fetching),
    text: textOf(record),
    ...(record?.images?.length && !record.deleted ? { images: record.images } : {}),
    deleted: Boolean(record?.deleted),
    edited: Boolean(record?.edited) && !record?.deleted,
    replyTo: record?.replyTo ?? null,
    replyToName: null,
    replyToRef: null,
    replyToExcerpt: null,
    replyToAt: null,
    hidden: input.optimisticHides?.get(base.ref) ?? input.hides.get(base.ref) ?? false,
    muted: input.muted.has(base.name),
    pending: extra.pending,
    ...(extra.from && !extra.pending ? { from: extra.from } : {}),
    ...(base.adminOnly ? { adminOnly: true as const } : {}),
    ...(base.earlier ? { earlier: base.earlier } : {}),
  });

  const listed = new Set<string>();
  for (const row of input.rows) {
    const body = input.bodies.get(row.ref);
    if (!body || body.status === 'invalid' || listed.has(row.ref)) continue;
    listed.add(row.ref);
    const loaded = body.status === 'ok' ? body.record : null;
    const mine = pending.get(row.ref);
    const newer = mine && (!loaded || !sameComment(mine.record, loaded)) ? mine : null;
    const record = newer?.record ?? loaded;
    views.push(
      view(row, record, {
        editedAt: newer ? newer.at : row.updatedAt > row.postedAt + 60_000 ? row.updatedAt : null,
        pending: Boolean(newer),
        fetching: body.status === 'unavailable' && body.fetching,
        from: body.status === 'ok' ? body.from : undefined,
      })
    );
  }
  for (const mine of pending.values()) {
    if (listed.has(mine.ref)) continue;
    views.push(
      view({ ...mine, postedAt: mine.at }, mine.record, { editedAt: null, pending: true })
    );
  }

  // A reply goes under the first comment published with the identifier it answers.
  const byIdentifier = new Map<string, CommentView>();
  for (const v of views) {
    const current = byIdentifier.get(v.identifier);
    if (!current || v.postedAt < current.postedAt) byIdentifier.set(v.identifier, v);
  }
  const rootOf = (v: CommentView): CommentView | null => {
    const first = v.replyTo ? byIdentifier.get(v.replyTo) : undefined;
    if (!first || first === v) return null;
    let parent: CommentView = first;
    const seen = new Set<CommentView>([v]);
    for (let depth = 0; depth < MAX_DEPTH; depth++) {
      seen.add(parent);
      const next: CommentView | undefined = parent.replyTo
        ? byIdentifier.get(parent.replyTo)
        : undefined;
      if (!next || seen.has(next)) return parent;
      parent = next;
    }
    return parent;
  };

  const threads = new Map<CommentView, CommentView[]>();
  const replies: Array<[CommentView, CommentView]> = [];
  for (const v of views) {
    const root = rootOf(v);
    if (root) replies.push([root, v]);
    else threads.set(v, []);
  }
  for (const [root, reply] of replies) {
    const list = threads.get(root);
    if (!list) {
      // Its root is itself in a loop of replies: show it on its own.
      threads.set(reply, []);
      continue;
    }
    const direct = reply.replyTo ? byIdentifier.get(reply.replyTo) : undefined;
    list.push(
      direct
        ? {
            ...reply,
            replyToName: direct.name,
            replyToRef: direct.ref,
            replyToExcerpt: excerptOf(direct),
            replyToAt: direct.postedAt,
          }
        : reply
    );
  }
  return [...threads]
    .map(([comment, list]) => ({
      comment,
      replies: list.sort((a, b) => a.postedAt - b.postedAt),
    }))
    .sort((a, b) => b.comment.postedAt - a.comment.postedAt);
}

/**
 * How a list of comments is ordered: threads, the one with the newest
 * comment or reply first (`activity`), or every comment and reply on its own
 * by when it was posted (`newest`, `oldest`), each reply quoting what it
 * answers.
 */
export type CommentOrder = 'activity' | 'newest' | 'oldest';

export const COMMENT_ORDERS: readonly CommentOrder[] = ['activity', 'newest', 'oldest'];

/** Whether a comment counts as activity: hidden ones and muted names' don't. */
function counts(v: CommentView): boolean {
  return !v.hidden && !v.muted;
}

/** When a thread last had a comment or reply that counts (its first comment's time when none). */
export function threadActivity(thread: CommentThread): number {
  let latest = thread.comment.postedAt;
  for (const r of thread.replies) if (counts(r) && r.postedAt > latest) latest = r.postedAt;
  return latest;
}

/**
 * Threads by their latest activity, newest first. `ranks` (a thread's first
 * comment's ref → its place) keeps the order a viewer already sees: those
 * keep their places, and threads not ranked yet (new ones) go first.
 */
export function byActivity(
  threads: readonly CommentThread[],
  ranks?: ReadonlyMap<string, number>
): CommentThread[] {
  const activity = new Map(threads.map((t) => [t, threadActivity(t)]));
  return [...threads].sort((a, b) => {
    const ra = ranks?.get(a.comment.ref);
    const rb = ranks?.get(b.comment.ref);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return 1;
    if (rb !== undefined) return -1;
    return activity.get(b)! - activity.get(a)! || b.comment.postedAt - a.comment.postedAt;
  });
}

/** Every comment and reply on its own, by when it was posted. */
export function inTimeOrder(
  threads: readonly CommentThread[],
  order: 'newest' | 'oldest'
): CommentView[] {
  const all = threads.flatMap((t) => [t.comment, ...t.replies]);
  const sign = order === 'newest' ? -1 : 1;
  return all.sort(
    (a, b) => sign * (a.postedAt - b.postedAt) || (a.ref < b.ref ? -sign : a.ref > b.ref ? sign : 0)
  );
}

/** For each comment (by ref), the replies that answer it directly, oldest first. */
export function repliesByComment(threads: readonly CommentThread[]): Map<string, CommentView[]> {
  const map = new Map<string, CommentView[]>();
  for (const t of threads)
    for (const r of t.replies) {
      if (!r.replyToRef) continue;
      const list = map.get(r.replyToRef);
      if (list) list.push(r);
      else map.set(r.replyToRef, [r]);
    }
  for (const list of map.values()) list.sort((a, b) => a.postedAt - b.postedAt);
  return map;
}

/**
 * A comment with the replies that answer it, each with its own (Simon,
 * 2026-12-19: a comment's replies button should "hide or expand the
 * replies"): the thread's first comment at the top, oldest first at each
 * level.
 */
export interface ReplyNode {
  comment: CommentView;
  replies: ReplyNode[];
}

/**
 * Levels of replies shown indented under what they answer; replies deeper
 * than that are listed at the last level, oldest first, each quoting what it
 * answers (narrow screens keep their width).
 */
export const NEST_LEVELS = 3;

/** A thread as a tree: each reply under the comment or reply it answers (else under the first). */
export function replyTree(thread: CommentThread): ReplyNode {
  const root: ReplyNode = { comment: thread.comment, replies: [] };
  const nodes = new Map<string, ReplyNode>([[thread.comment.ref, root]]);
  const parentRef = new Map<string, string>();
  for (const r of thread.replies) {
    nodes.set(r.ref, { comment: r, replies: [] });
    if (r.replyToRef && r.replyToRef !== r.ref) parentRef.set(r.ref, r.replyToRef);
  }
  // A parent that would lead back to the reply itself (never from buildThreads): the first comment.
  const parentOf = (ref: string): ReplyNode => {
    const parent = parentRef.get(ref);
    const node = parent ? nodes.get(parent) : undefined;
    if (!node) return root;
    for (let at: string | undefined = parent, depth = 0; at; at = parentRef.get(at), depth++)
      if (at === ref || depth > thread.replies.length) return root;
    return node;
  };
  for (const r of thread.replies) parentOf(r.ref).replies.push(nodes.get(r.ref)!);
  return root;
}

/** How many replies a branch holds, at every level. */
export function branchSize(node: ReplyNode): number {
  let size = 0;
  for (const r of node.replies) size += 1 + branchSize(r);
  return size;
}

/** Every reply in a branch, at every level, oldest first. */
export function branchReplies(node: ReplyNode): CommentView[] {
  const all: CommentView[] = [];
  const walk = (n: ReplyNode) => {
    for (const r of n.replies) {
      all.push(r.comment);
      walk(r);
    }
  };
  walk(node);
  return all.sort((a, b) => a.postedAt - b.postedAt);
}

/** A thread's comments in the order its tree shows them (`level`: the node's own). */
export function treeOrder(node: ReplyNode, level = 0): CommentView[] {
  if (level >= NEST_LEVELS) return [node.comment, ...branchReplies(node)];
  return [node.comment, ...node.replies.flatMap((r) => treeOrder(r, level + 1))];
}

/** Each reply's ref → the ref of the comment or reply it sits under. */
export function treeParents(trees: Iterable<ReplyNode>): Map<string, string> {
  const parents = new Map<string, string>();
  const walk = (n: ReplyNode) => {
    for (const r of n.replies) {
      parents.set(r.comment.ref, n.comment.ref);
      walk(r);
    }
  };
  for (const tree of trees) walk(tree);
  return parents;
}

/** What `ref` sits under, nearest first. */
export function ancestorsOf(parents: ReadonlyMap<string, string>, ref: string): string[] {
  const chain: string[] = [];
  for (let at = parents.get(ref); at && !chain.includes(at); at = parents.get(at)) chain.push(at);
  return chain;
}
