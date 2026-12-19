import { describe, expect, it } from 'vitest';
import { fakeAddress, fakeKey } from '../../e2e/world.mjs';
import { commentRef, decisionCommentKey, type CommentRecord } from './commentRecords';
import {
  ADDRESS_LOOKBACK_MS,
  NEST_LEVELS,
  ROUND_SLACK_MS,
  ancestorsOf,
  branchReplies,
  branchSize,
  buildThreads,
  byActivity,
  inTimeOrder,
  repliesByComment,
  replyTree,
  threadActivity,
  treeOrder,
  treeParents,
  commentRowsFor,
  commentTarget,
  decisionCommentTarget,
  missingParents,
  nominationCommentTarget,
  resolveHides,
  searchKeys,
  targetId,
  targetSince,
  type CommentBody,
  type CommentRow,
  type NominationForComments,
} from './commentThread';
import type { EarlierRound } from '../rules/nomination';
import type { QdnRow } from './types';

const DAY = 86_400_000;
const NOW = 1_791_830_000_000;
const NOMINEE = fakeAddress('thread-nominee');
const SIG = fakeKey('thread-decision', 64);
const OLD_SIG = fakeKey('thread-old-decision', 64);
const DKEY = decisionCommentKey(SIG);
const ident = (key: string, id: string) => `qmp-comment-${key}-${id}`;

function nomination(overrides: Partial<NominationForComments> = {}): NominationForComments {
  return {
    nominee: NOMINEE,
    state: 'waiting',
    publishedAt: NOW - 2 * DAY,
    nomination: { publishedAt: NOW - 2 * DAY },
    decision: null,
    latestInvite: null,
    ...overrides,
  };
}

describe('comment targets', () => {
  it('a waiting nomination: its nominee’s address, from 30 days before it was published', () => {
    expect(nominationCommentTarget(nomination())).toEqual({
      postKey: NOMINEE,
      keys: [{ key: NOMINEE, since: NOW - 2 * DAY - ADDRESS_LOOKBACK_MS }],
    });
  });

  it('never reaches back past an earlier round’s invite', () => {
    const target = nominationCommentTarget(
      nomination({ latestInvite: { signature: OLD_SIG, timestamp: NOW - 20 * DAY } })
    );
    expect(target.keys).toEqual([{ key: NOMINEE, since: NOW - 20 * DAY }]);
  });

  // Simon, 2026-11-20: "make sure there are no more mistakes like this": a round that lapsed
  // has no invite to stop at, so a re-nomination within 30 days read its comments too.
  it('nor into an earlier round that lapsed, while it still counted', () => {
    const target = nominationCommentTarget(nomination({ earlierRoundEnd: NOW - 10 * DAY }));
    expect(target.keys).toEqual([{ key: NOMINEE, since: NOW - 10 * DAY }]);
  });

  it('once signing: posts under the decision, still reads the comments from before', () => {
    const target = nominationCommentTarget(
      nomination({ state: 'signing', decision: { signature: SIG, createdAt: NOW - DAY } })
    );
    expect(target).toEqual({
      postKey: DKEY,
      keys: [
        { key: DKEY, since: NOW - DAY - ROUND_SLACK_MS },
        { key: NOMINEE, since: NOW - 2 * DAY - ADDRESS_LOOKBACK_MS },
      ],
    });
    // The decision's own card reads the same keys.
    expect(
      decisionCommentTarget(
        { signature: SIG, kind: 'invite', subject: NOMINEE, createdAt: NOW - DAY },
        nomination({ state: 'signing', decision: { signature: SIG, createdAt: NOW - DAY } })
      )
    ).toEqual(target);
  });

  it('a decided nomination stays under the invite that decided it', () => {
    const target = nominationCommentTarget(
      nomination({
        state: 'expired',
        latestInvite: { signature: OLD_SIG, timestamp: NOW - 12 * DAY },
      })
    );
    expect(target.postKey).toBe(decisionCommentKey(OLD_SIG));
    expect(target.keys.map((k) => k.key)).toEqual([decisionCommentKey(OLD_SIG), NOMINEE]);
  });

  it('a lapsed nomination with an older invite stays on the address', () => {
    const target = nominationCommentTarget(
      nomination({
        state: 'lapsed',
        latestInvite: { signature: OLD_SIG, timestamp: NOW - 90 * DAY },
      })
    );
    expect(target.postKey).toBe(NOMINEE);
  });

  it('a nomination made on chain only has no address comments', () => {
    const target = nominationCommentTarget(
      nomination({
        state: 'signing',
        nomination: null,
        decision: { signature: SIG, createdAt: NOW - DAY },
      })
    );
    expect(target.keys.map((k) => k.key)).toEqual([DKEY]);
  });

  it('other decisions: their own key only', () => {
    const kick = decisionCommentTarget(
      { signature: SIG, kind: 'kick', subject: NOMINEE, createdAt: NOW },
      nomination()
    );
    expect(kick.keys).toEqual([{ key: DKEY, since: NOW - ROUND_SLACK_MS }]);
    // An invite whose nomination is someone else's: no address key.
    const invite = decisionCommentTarget(
      { signature: SIG, kind: 'invite', subject: fakeAddress('other'), createdAt: NOW },
      nomination()
    );
    expect(invite.keys).toHaveLength(1);
  });

  it('from a key kind and a value; ids and the earliest time', () => {
    expect(commentTarget('decision', SIG)).toEqual({
      postKey: DKEY,
      keys: [{ key: DKEY, since: null }],
    });
    expect(commentTarget('nomination', NOMINEE, 5).keys).toEqual([{ key: NOMINEE, since: 5 }]);
    expect(targetSince(commentTarget('decision', SIG))).toBeNull();
    const signing = nominationCommentTarget(
      nomination({ state: 'signing', decision: { signature: SIG, createdAt: NOW - DAY } })
    );
    expect(targetSince(signing)).toBe(NOW - 2 * DAY - ADDRESS_LOOKBACK_MS);
    expect(targetId(signing)).toContain(`${DKEY}@`);
    expect(targetId(signing)).not.toBe(targetId(nominationCommentTarget(nomination())));
  });
});

function qdnRow(name: string, identifier: string, created: number, updated?: number): QdnRow {
  return {
    name,
    service: 'JSON',
    identifier,
    created,
    ...(updated ? { updated } : {}),
    latestSignature: `sig:${name}:${identifier}:${updated ?? created}`,
  };
}

describe('commentRowsFor', () => {
  const target = nominationCommentTarget(
    nomination({ state: 'signing', decision: { signature: SIG, createdAt: NOW - DAY } })
  );

  it('keeps this target’s comments, newest first, each once', () => {
    const rows = commentRowsFor(target, [
      qdnRow('Ada', ident(NOMINEE, 'aaaaaa'), NOW - 3 * DAY),
      qdnRow('Bob', ident(DKEY, 'bbbbbb'), NOW - 2 * 3_600_000),
      qdnRow('Bob', ident(DKEY, 'bbbbbb'), NOW - 2 * 3_600_000, NOW - 3_600_000),
      qdnRow('Cy', ident(DKEY, 'cccccc'), NOW - 3_600_000),
      // Another decision, a malformed identifier, a hide record, a nameless row.
      qdnRow('Dee', ident(decisionCommentKey(OLD_SIG), 'dddddd'), NOW),
      qdnRow('Dee', `qmp-comment-${DKEY}-x`, NOW),
      qdnRow('Dee', `qmp-hide-${DKEY}-eeeeee`, NOW),
      qdnRow('', ident(DKEY, 'ffffff'), NOW),
      // Too old for this round.
      qdnRow('Old', ident(NOMINEE, 'oooooo'), NOW - 2 * DAY - ADDRESS_LOOKBACK_MS - 1),
    ]);
    expect(rows.map((r) => [r.name, r.identifier.slice(-6)])).toEqual([
      ['Cy', 'cccccc'],
      ['Bob', 'bbbbbb'],
      ['Ada', 'aaaaaa'],
    ]);
    expect(rows[1]).toMatchObject({
      ref: commentRef('Bob', ident(DKEY, 'bbbbbb')),
      key: DKEY,
      postedAt: NOW - 2 * 3_600_000,
      updatedAt: NOW - 3_600_000,
      version: `sig:Bob:${ident(DKEY, 'bbbbbb')}:${NOW - 3_600_000}`,
    });
  });

  it('two names with one identifier are two comments', () => {
    const rows = commentRowsFor(target, [
      qdnRow('Ada', ident(DKEY, 'same11'), NOW - 10),
      qdnRow('Bob', ident(DKEY, 'same11'), NOW - 5),
    ]);
    expect(rows).toHaveLength(2);
  });
});

// Simon, 2026-11-24: igorcoin nominated Stone Golem again, and the comments of the nomination
// that lapsed showed as the new one's. They stay, each marked with the round it was written in.
describe('comments from the nominee’s earlier nominations', () => {
  const lapsed: EarlierRound = {
    startedAt: NOW - 40 * DAY,
    endedAt: NOW - 33 * DAY,
    outcome: 'lapsed',
    invite: null,
  };
  const rejected: EarlierRound = {
    startedAt: NOW - 20 * DAY,
    endedAt: NOW - 15 * DAY,
    outcome: 'rejected',
    invite: { signature: OLD_SIG, at: NOW - 19 * DAY },
  };
  const OLD_KEY = decisionCommentKey(OLD_SIG);
  const target = nominationCommentTarget(
    nomination({
      latestInvite: { signature: OLD_SIG, timestamp: NOW - 19 * DAY },
      earlierRoundEnd: NOW - 33 * DAY,
      earlierRounds: [lapsed, rejected],
    })
  );

  it('the target reads their keys too, each once, and from the first round’s start', () => {
    expect(target.keys).toEqual([{ key: NOMINEE, since: NOW - 19 * DAY }]);
    expect(searchKeys(target)).toEqual([NOMINEE, OLD_KEY]);
    expect(targetSince(target)).toBe(NOW - 40 * DAY - ROUND_SLACK_MS);
    // Its store keys change with its earlier rounds.
    const without = nominationCommentTarget(
      nomination({ latestInvite: { signature: OLD_SIG, timestamp: NOW - 19 * DAY } })
    );
    expect(targetId(target)).not.toBe(targetId(without));
  });

  it('marks each earlier comment with its round: under the address by time, under an invite by key', () => {
    const rows = commentRowsFor(target, [
      qdnRow('Now', ident(NOMINEE, 'nnnnnn'), NOW - DAY),
      qdnRow('Signing', ident(OLD_KEY, 'ssssss'), NOW - 18 * DAY),
      qdnRow('Before', ident(NOMINEE, 'bbbbbb'), NOW - 19.5 * DAY),
      qdnRow('Lapsed', ident(NOMINEE, 'llllll'), NOW - 38 * DAY),
      // Before any round they know of: none of theirs.
      qdnRow('Older', ident(NOMINEE, 'oooooo'), NOW - 50 * DAY),
    ]);
    expect(rows.map((r) => [r.name, r.earlier?.outcome ?? null])).toEqual([
      ['Now', null],
      ['Signing', 'rejected'],
      ['Before', 'rejected'],
      ['Lapsed', 'lapsed'],
    ]);
  });

  it('a decision’s target for an invite takes its nomination’s earlier rounds', () => {
    const d = { signature: SIG, kind: 'invite' as const, subject: NOMINEE, createdAt: NOW - DAY };
    const withRounds = decisionCommentTarget(d, nomination({ earlierRounds: [lapsed] }));
    expect(withRounds.earlier).toEqual({ nominee: NOMINEE, rounds: [lapsed] });
    expect(decisionCommentTarget(d, nomination()).earlier).toBeUndefined();
  });

  it('none for a first nomination', () => {
    expect(nominationCommentTarget(nomination({ earlierRounds: [] })).earlier).toBeUndefined();
  });
});

function row(name: string, id: string, postedAt: number, updatedAt = postedAt): CommentRow {
  const identifier = ident(DKEY, id);
  return {
    ref: commentRef(name, identifier),
    name,
    identifier,
    key: DKEY,
    postedAt,
    updatedAt,
    version: updatedAt,
  };
}

function ok(text: string, extra: Partial<CommentRecord> = {}): CommentBody {
  return { status: 'ok', record: { v: 1, key: DKEY, text, ...extra } };
}

describe('missingParents', () => {
  it('asks for the first comment published with each identifier a reply answers', () => {
    const parent = row('Ada', 'parent', 100);
    const copy = row('Copycat', 'parent', 200);
    const reply = row('Bob', 'reply1', 300);
    const bodies = new Map<string, CommentBody>([
      [reply.ref, ok('Agreed', { replyTo: parent.identifier })],
    ]);
    expect(missingParents([reply, copy, parent], bodies)).toEqual([parent]);
    bodies.set(parent.ref, ok('Original'));
    expect(missingParents([reply, copy, parent], bodies)).toEqual([]);
  });
});

describe('resolveHides', () => {
  const comment = ident(DKEY, 'spam11');
  const hide = (name: string, updatedAt: number, hidden: boolean) => ({
    name,
    updatedAt,
    record: { v: 1 as const, commentName: 'Spam', commentIdentifier: comment, hidden },
  });
  const admins = new Set(['Avery Admin', 'Admin B']);

  it('counts Minter Admins only, and the newest record wins', () => {
    const ref = commentRef('Spam', comment);
    expect(resolveHides([hide('Avery Admin', 10, true)], (n) => admins.has(n)).get(ref)).toBe(true);
    expect(resolveHides([hide('Leo Learner', 10, true)], (n) => admins.has(n)).has(ref)).toBe(
      false
    );
    const shownAgain = resolveHides(
      [hide('Avery Admin', 10, true), hide('Admin B', 20, false), hide('Leo Learner', 30, true)],
      (n) => admins.has(n)
    );
    expect(shownAgain.get(ref)).toBe(false);
    // A tie hides.
    expect(
      resolveHides([hide('Admin B', 10, false), hide('Avery Admin', 10, true)], (n) =>
        admins.has(n)
      ).get(ref)
    ).toBe(true);
  });
});

describe('buildThreads', () => {
  const none = new Map<string, boolean>();
  const muted = new Set<string>();

  it('newest first, replies one level deep and oldest first, each reply says whom it answers', () => {
    const a = row('Ada', 'aaaaaa', 100);
    const b = row('Bob', 'bbbbbb', 200);
    const r1 = row('Cy', 'rrrrr1', 300);
    const r2 = row('Dee', 'rrrrr2', 400);
    const bodies = new Map<string, CommentBody>([
      [a.ref, ok('First')],
      [b.ref, ok('Second')],
      [r1.ref, ok('Reply to Ada', { replyTo: a.identifier })],
      [r2.ref, ok('Reply to Cy', { replyTo: r1.identifier })],
    ]);
    const threads = buildThreads({ rows: [r2, r1, b, a], bodies, hides: none, muted });
    expect(threads.map((t) => t.comment.name)).toEqual(['Bob', 'Ada']);
    expect(
      threads[1].replies.map((r) => [r.name, r.replyToName, r.replyToRef, r.replyToExcerpt])
    ).toEqual([
      ['Cy', 'Ada', a.ref, 'First'],
      ['Dee', 'Cy', r1.ref, 'Reply to Ada'],
    ]);
    expect(threads[1].comment.replyToName).toBeNull();
  });

  it('a reply quotes the start of what it answers, on one line, and nothing it wouldn’t show', () => {
    const long = row('Ada', 'aaaaaa', 100);
    const hidden = row('Bob', 'bbbbbb', 200);
    const gone = row('Eve', 'eeeeee', 250);
    const loud = row('Loud', 'llllll', 260);
    const replies = [
      row('Cy', 'rrrrr1', 300),
      row('Cy', 'rrrrr2', 400),
      row('Cy', 'rrrrr3', 500),
      row('Cy', 'rrrrr4', 600),
    ];
    const text = `Line one\n\n  line   two ${'x'.repeat(200)}`;
    const bodies = new Map<string, CommentBody>([
      [long.ref, ok(text)],
      [hidden.ref, ok('Cheap QORT here')],
      [gone.ref, ok('', { deleted: true })],
      [loud.ref, ok('LOUD')],
      [replies[0].ref, ok('a', { replyTo: long.identifier })],
      [replies[1].ref, ok('b', { replyTo: hidden.identifier })],
      [replies[2].ref, ok('c', { replyTo: gone.identifier })],
      [replies[3].ref, ok('d', { replyTo: loud.identifier })],
    ]);
    const threads = buildThreads({
      rows: [...replies, long, hidden, gone, loud],
      bodies,
      hides: new Map([[hidden.ref, true]]),
      muted: new Set(['Loud']),
    });
    const quote = (name: string) =>
      threads.find((t) => t.comment.name === name)?.replies[0]?.replyToExcerpt;
    const first = quote('Ada');
    expect(first).toBe(`Line one line two ${'x'.repeat(140 - 'Line one line two '.length)}…`);
    expect(quote('Bob')).toBeNull();
    expect(quote('Eve')).toBeNull();
    expect(quote('Loud')).toBeNull();
  });

  it('a deleted comment keeps its place and its replies; an invalid one is left out', () => {
    const a = row('Ada', 'aaaaaa', 100, 500_000);
    const r = row('Bob', 'rrrrrr', 200);
    const bad = row('Eve', 'eeeeee', 300);
    const lost = row('Lou', 'llllll', 400);
    const threads = buildThreads({
      rows: [lost, bad, r, a],
      bodies: new Map<string, CommentBody>([
        [a.ref, ok('', { deleted: true })],
        [r.ref, ok('Still readable', { replyTo: a.identifier })],
        [bad.ref, { status: 'invalid' }],
        [lost.ref, { status: 'unavailable' }],
      ]),
      hides: none,
      muted,
    });
    expect(threads.map((t) => [t.comment.name, t.comment.status])).toEqual([
      ['Lou', 'unavailable'],
      ['Ada', 'shown'],
    ]);
    expect(threads[1].comment).toMatchObject({ deleted: true, text: '', edited: false });
    expect(threads[1].replies[0].text).toBe('Still readable');
  });

  it('marks edits, hidden comments and muted names', () => {
    const a = row('Ada', 'aaaaaa', 100_000, 500_000);
    const b = row('Spam', 'bbbbbb', 200_000);
    const threads = buildThreads({
      rows: [b, a],
      bodies: new Map<string, CommentBody>([
        [a.ref, ok('Edited text', { edited: true })],
        [b.ref, ok('Buy now')],
      ]),
      hides: new Map([[b.ref, true]]),
      muted: new Set(['Ada']),
    });
    expect(threads[0].comment).toMatchObject({ name: 'Spam', hidden: true, muted: false });
    expect(threads[1].comment).toMatchObject({
      name: 'Ada',
      edited: true,
      editedAt: 500_000,
      muted: true,
      hidden: false,
    });
  });

  it('a reply whose comment isn’t read stands on its own', () => {
    const r = row('Bob', 'rrrrrr', 200);
    const threads = buildThreads({
      rows: [r],
      bodies: new Map([[r.ref, ok('Orphan', { replyTo: ident(DKEY, 'gone11') })]]),
      hides: none,
      muted,
    });
    expect(threads).toHaveLength(1);
    expect(threads[0].replies).toEqual([]);
  });

  it('a reply goes under the first comment with that identifier, not a later copy', () => {
    const original = row('Ada', 'same11', 100);
    const copy = row('Copycat', 'same11', 150);
    const r = row('Bob', 'rrrrrr', 200);
    const threads = buildThreads({
      rows: [r, copy, original],
      bodies: new Map<string, CommentBody>([
        [original.ref, ok('Original')],
        [copy.ref, ok('Copy')],
        [r.ref, ok('Reply', { replyTo: original.identifier })],
      ]),
      hides: none,
      muted,
    });
    expect(threads.map((t) => [t.comment.name, t.replies.length])).toEqual([
      ['Copycat', 0],
      ['Ada', 1],
    ]);
  });

  it('survives replies that answer each other', () => {
    const a = row('Ada', 'aaaaaa', 100);
    const b = row('Bob', 'bbbbbb', 200);
    const threads = buildThreads({
      rows: [b, a],
      bodies: new Map<string, CommentBody>([
        [a.ref, ok('A', { replyTo: b.identifier })],
        [b.ref, ok('B', { replyTo: a.identifier })],
      ]),
      hides: none,
      muted,
    });
    expect(
      threads
        .flatMap((t) => [t.comment, ...t.replies])
        .map((v) => v.name)
        .sort()
    ).toEqual(['Ada', 'Bob']);
  });

  it('shows what the viewer just published, edited, deleted or hid, until QDN has it', () => {
    const a = row('Ada', 'aaaaaa', 100);
    const mineNew = {
      ref: commentRef('Me', ident(DKEY, 'mine11')),
      name: 'Me',
      identifier: ident(DKEY, 'mine11'),
      key: DKEY,
      record: { v: 1 as const, key: DKEY, text: 'Just posted', replyTo: a.identifier },
      at: 1_000,
    };
    const editA = {
      ref: a.ref,
      name: 'Ada',
      identifier: a.identifier,
      key: DKEY,
      record: { v: 1 as const, key: DKEY, text: 'New words', edited: true as const },
      at: 900,
    };
    const threads = buildThreads({
      rows: [a],
      bodies: new Map([[a.ref, ok('Old words')]]),
      hides: none,
      muted,
      optimistic: [mineNew, editA],
      optimisticHides: new Map([[a.ref, true]]),
    });
    expect(threads).toHaveLength(1);
    expect(threads[0].comment).toMatchObject({
      text: 'New words',
      pending: true,
      edited: true,
      editedAt: 900,
      hidden: true,
    });
    expect(threads[0].replies[0]).toMatchObject({ text: 'Just posted', pending: true });

    // Once QDN has the same version, it isn't pending any more.
    const settled = buildThreads({
      rows: [a],
      bodies: new Map([[a.ref, ok('New words', { edited: true })]]),
      hides: none,
      muted,
      optimistic: [editA],
    });
    expect(settled[0].comment.pending).toBe(false);
  });
});

// Minter Admins, 2026-12-19: "Sort by newest replies or highlight them", "Date and time order
// would be great, even if the replies are to older messages".
describe('ordering comments', () => {
  const none = new Map<string, boolean>();
  // Ada's thread is the oldest but has the newest reply; Bob's has none; Cy's newest reply is
  // from a muted name, Dee's is hidden: neither counts as activity.
  const ada = row('Ada', 'aaaaaa', 100);
  const bob = row('Bob', 'bbbbbb', 300);
  const cy = row('Cy', 'cccccc', 200);
  const dee = row('Dee', 'dddddd', 250);
  const r1 = row('Eve', 'rrrrr1', 400);
  const r2 = row('Fay', 'rrrrr2', 900);
  const r3 = row('Loud', 'rrrrr3', 800);
  const r4 = row('Gus', 'rrrrr4', 700);
  const r5 = row('Hal', 'rrrrr5', 350);
  const bodies = new Map<string, CommentBody>([
    [ada.ref, ok('Ada')],
    [bob.ref, ok('Bob')],
    [cy.ref, ok('Cy')],
    [dee.ref, ok('Dee')],
    [r1.ref, ok('Eve to Ada', { replyTo: ada.identifier })],
    [r2.ref, ok('Fay to Eve', { replyTo: r1.identifier })],
    [r3.ref, ok('Loud to Cy', { replyTo: cy.identifier })],
    [r4.ref, ok('Gus to Dee', { replyTo: dee.identifier })],
    [r5.ref, ok('Hal to Dee', { replyTo: dee.identifier })],
  ]);
  const threads = buildThreads({
    rows: [r2, r3, r4, r1, r5, bob, dee, cy, ada],
    bodies,
    hides: new Map([[r4.ref, true]]),
    muted: new Set(['Loud']),
  });
  const names = (list: { comment: { name: string } }[]) => list.map((t) => t.comment.name);

  it('threads by their latest comment or reply anyone sees', () => {
    expect(names(threads)).toEqual(['Bob', 'Dee', 'Cy', 'Ada']);
    expect(threads.map(threadActivity)).toEqual([300, 350, 200, 900]);
    expect(names(byActivity(threads))).toEqual(['Ada', 'Dee', 'Bob', 'Cy']);
  });

  it('keeps the places already shown; threads not placed yet go first', () => {
    const ranks = new Map([
      [ada.ref, 2],
      [bob.ref, 0],
      [cy.ref, 1],
    ]);
    expect(names(byActivity(threads, ranks))).toEqual(['Dee', 'Bob', 'Cy', 'Ada']);
  });

  it('every comment and reply on its own, newest or oldest first', () => {
    expect(inTimeOrder(threads, 'newest').map((v) => v.name)).toEqual([
      'Fay',
      'Loud',
      'Gus',
      'Eve',
      'Hal',
      'Bob',
      'Dee',
      'Cy',
      'Ada',
    ]);
    expect(inTimeOrder(threads, 'oldest').map((v) => v.name)).toEqual([
      'Ada',
      'Cy',
      'Dee',
      'Bob',
      'Hal',
      'Eve',
      'Gus',
      'Loud',
      'Fay',
    ]);
    // A reply out of its thread still says what it answers, and when that was posted.
    const fay = inTimeOrder(threads, 'newest')[0];
    expect([fay.replyToName, fay.replyToRef, fay.replyToExcerpt, fay.replyToAt]).toEqual([
      'Eve',
      r1.ref,
      'Eve to Ada',
      400,
    ]);
  });

  it('each comment’s direct replies, oldest first', () => {
    const map = repliesByComment(threads);
    expect(map.get(ada.ref)?.map((v) => v.name)).toEqual(['Eve']);
    expect(map.get(r1.ref)?.map((v) => v.name)).toEqual(['Fay']);
    expect(map.get(dee.ref)?.map((v) => v.name)).toEqual(['Hal', 'Gus']);
    expect(map.has(bob.ref)).toBe(false);
    expect(buildThreads({ rows: [], bodies, hides: none, muted: new Set() })).toEqual([]);
  });
});

// Simon, 2026-12-19: a comment's replies button should "hide or expand the replies".
describe('a thread as a tree', () => {
  // Ada ← Bea ← Cal ← Dot ← Eli ← Fin, with Hob also answering Bea and Gil answering Ada.
  const rows = {
    ada: row('Ada', 'treeaa', 100),
    bea: row('Bea', 'treebb', 200),
    cal: row('Cal', 'treecc', 300),
    hob: row('Hob', 'treehh', 350),
    dot: row('Dot', 'treedd', 400),
    eli: row('Eli', 'treeee', 500),
    fin: row('Fin', 'treeff', 600),
    gil: row('Gil', 'treegg', 700),
  };
  const answers: Record<string, keyof typeof rows> = {
    bea: 'ada',
    cal: 'bea',
    hob: 'bea',
    dot: 'cal',
    eli: 'dot',
    fin: 'eli',
    gil: 'ada',
  };
  const bodies = new Map<string, CommentBody>(
    Object.entries(rows).map(([key, r]) => [
      r.ref,
      ok(key, answers[key] ? { replyTo: rows[answers[key]].identifier } : {}),
    ])
  );
  const [thread] = buildThreads({
    rows: Object.values(rows).reverse(),
    bodies,
    hides: new Map(),
    muted: new Set(),
  });
  const tree = replyTree(thread);
  const name = (v: { name: string }) => v.name;

  it('puts each reply under the one it answers, oldest first', () => {
    expect(tree.comment.name).toBe('Ada');
    expect(tree.replies.map((n) => n.comment.name)).toEqual(['Bea', 'Gil']);
    expect(tree.replies[0].replies.map((n) => n.comment.name)).toEqual(['Cal', 'Hob']);
    expect(branchSize(tree)).toBe(7);
    expect(branchSize(tree.replies[0])).toBe(5);
    expect(branchReplies(tree.replies[0]).map(name)).toEqual(['Cal', 'Hob', 'Dot', 'Eli', 'Fin']);
  });

  it('shows NEST_LEVELS levels indented; deeper replies follow the last, by time', () => {
    expect(NEST_LEVELS).toBe(3);
    // Dot is the third level: Eli and Fin follow it.
    expect(treeOrder(tree).map(name)).toEqual([
      'Ada',
      'Bea',
      'Cal',
      'Dot',
      'Eli',
      'Fin',
      'Hob',
      'Gil',
    ]);
  });

  it('knows what each reply sits under, up to the first comment', () => {
    const parents = treeParents([tree]);
    expect(ancestorsOf(parents, rows.fin.ref)).toEqual(
      [rows.eli, rows.dot, rows.cal, rows.bea, rows.ada].map((r) => r.ref)
    );
    expect(ancestorsOf(parents, rows.ada.ref)).toEqual([]);
  });

  it('puts a reply whose comment isn’t in the thread under the first comment', () => {
    const lost = { ...thread.replies[0], ref: 'lost', replyToRef: 'gone' };
    expect(replyTree({ ...thread, replies: [lost] }).replies.map((n) => n.comment.ref)).toEqual([
      'lost',
    ]);
  });
});
