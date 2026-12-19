import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COMMENTS_SEEN_MAX,
  commentsSeenKey,
  markCommentsSeen,
  readCommentsSeen,
  resetCommentsSeen,
} from './commentsSeen';

const NOW = 1_791_830_000_000;
const ADDRESS = 'QSeenTestAddress';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetCommentsSeen();
});

const stored = () =>
  JSON.parse(window.localStorage.getItem(commentsSeenKey(ADDRESS)) ?? 'null') as {
    v: number;
    since: number;
    seen: Record<string, number>;
  } | null;

describe('commentsSeen', () => {
  it('begins now: nothing older is new, on any thread', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    expect(readCommentsSeen(ADDRESS, ['key-a'])).toBe(NOW);
    expect(stored()).toEqual({ v: 1, since: NOW, seen: {} });
    vi.setSystemTime(NOW + 60_000);
    // The start stays where it began.
    expect(readCommentsSeen(ADDRESS, ['key-b'])).toBe(NOW);
  });

  it('moves forward only, per thread, and a thread reads the newest of its keys', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    markCommentsSeen(ADDRESS, 'address-key', NOW + 5_000);
    markCommentsSeen(ADDRESS, 'address-key', NOW + 1_000);
    expect(readCommentsSeen(ADDRESS, ['address-key'])).toBe(NOW + 5_000);
    // A nomination's comments moved under its decision once a Minter Admin signed.
    expect(readCommentsSeen(ADDRESS, ['decision-key', 'address-key'])).toBe(NOW + 5_000);
    expect(readCommentsSeen(ADDRESS, ['other'])).toBe(NOW);
    // Never before the start.
    markCommentsSeen(ADDRESS, 'old', NOW - 1_000);
    expect(stored()?.seen).toEqual({ 'address-key': NOW + 5_000 });
  });

  it(`keeps at most ${COMMENTS_SEEN_MAX} threads, dropping the least recent`, () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    for (let i = 1; i <= COMMENTS_SEEN_MAX + 2; i++) markCommentsSeen(ADDRESS, `k${i}`, NOW + i);
    const seen = stored()!.seen;
    expect(Object.keys(seen)).toHaveLength(COMMENTS_SEEN_MAX);
    expect(seen.k1).toBeUndefined();
    expect(seen.k2).toBeUndefined();
    expect(seen[`k${COMMENTS_SEEN_MAX + 2}`]).toBe(NOW + COMMENTS_SEEN_MAX + 2);
  });

  it('ignores what isn’t its own shape, and starts again', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    window.localStorage.setItem(commentsSeenKey(ADDRESS), '{"v":2,"since":5}');
    expect(readCommentsSeen(ADDRESS, ['k'])).toBe(NOW);
    window.localStorage.setItem(
      commentsSeenKey(ADDRESS),
      JSON.stringify({ v: 1, since: NOW - 10, seen: { k: 'soon', j: NOW - 5 } })
    );
    expect(readCommentsSeen(ADDRESS, ['k'])).toBe(NOW - 10);
    expect(readCommentsSeen(ADDRESS, ['j'])).toBe(NOW - 5);
  });

  it('without storage, lasts the page', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readCommentsSeen(ADDRESS, ['k'])).toBe(NOW);
    markCommentsSeen(ADDRESS, 'k', NOW + 9);
    expect(readCommentsSeen(ADDRESS, ['k'])).toBe(NOW + 9);
  });
});
