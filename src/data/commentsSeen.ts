/**
 * Which comments an account has seen on this device, per thread, for the
 * "New" marks in a thread and the "3 new" beside its closed toggle (Minter
 * Admins, 2026-12-19: "Sort by newest replies or highlight them"):
 * localStorage `qmintership-comments-seen-<address>`,
 * `{ v: 1, since, seen: { <key>: ms } }`, where `key` is a thread's comment
 * key (CommentTarget.postKey when it was open) and `ms` the newest comment it
 * listed then. A thread is read under all its keys, the newest time winning,
 * so a nomination's comments stay seen once a Minter Admin's signature moves
 * them under the decision. `since` is when this device began keeping it: a thread not
 * opened since counts from then, so nothing older is ever new. Only ever
 * moves forward; at most 500 threads (the least recent are dropped). Without
 * storage (a private window) it lasts the page.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from '../constants/plus';

export function commentsSeenKey(address: string): string {
  return `${STORAGE_PREFIX}comments-seen-${address}`;
}

/** Threads kept per account. */
export const COMMENTS_SEEN_MAX = 500;

interface SeenState {
  since: number;
  seen: Record<string, number>;
}

const listeners = new Set<() => void>();
/** Only when storage can't be used. */
const memory = new Map<string, SeenState>();
/** The last state parsed per account, while its stored text is the same. */
const parsed = new Map<string, { raw: string; state: SeenState }>();

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function parse(raw: string): SeenState | null {
  try {
    const value = JSON.parse(raw) as { v?: unknown; since?: unknown; seen?: unknown };
    if (value.v !== 1 || !validTime(value.since)) return null;
    const seen: Record<string, number> = {};
    if (value.seen && typeof value.seen === 'object')
      for (const [key, at] of Object.entries(value.seen as Record<string, unknown>))
        if (key && validTime(at)) seen[key] = at;
    return { since: value.since, seen };
  } catch {
    return null;
  }
}

/**
 * The account's state, begun now when there is none: read from storage when
 * it can be (and written there when begun), else from this page's memory.
 */
function stateOf(address: string): SeenState {
  const storageKey = commentsSeenKey(address);
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(storageKey);
  } catch {
    const kept = memory.get(address) ?? { since: Date.now(), seen: {} };
    memory.set(address, kept);
    return kept;
  }
  if (raw) {
    const cached = parsed.get(address);
    if (cached?.raw === raw) return cached.state;
    const state = parse(raw);
    if (state) {
      parsed.set(address, { raw, state });
      return state;
    }
  }
  const state: SeenState = { since: Date.now(), seen: {} };
  write(address, state);
  return state;
}

function write(address: string, state: SeenState): void {
  const raw = JSON.stringify({ v: 1, since: state.since, seen: state.seen });
  try {
    window.localStorage.setItem(commentsSeenKey(address), raw);
    parsed.set(address, { raw, state });
  } catch {
    memory.set(address, state);
  }
}

/** Comments under `keys` posted after this time (ms) are new to `address`. */
export function readCommentsSeen(address: string, keys: readonly string[]): number {
  const state = stateOf(address);
  let at = state.since;
  for (const key of keys) at = Math.max(at, state.seen[key] ?? 0);
  return at;
}

/** `address` saw the comments on `key` up to `at` (the newest one listed). */
export function markCommentsSeen(address: string, key: string, at: number): void {
  if (!address || !key || !validTime(at)) return;
  const state = stateOf(address);
  if ((state.seen[key] ?? state.since) >= at) return;
  let entries = Object.entries({ ...state.seen, [key]: at });
  if (entries.length > COMMENTS_SEEN_MAX)
    entries = entries.sort((a, b) => b[1] - a[1]).slice(0, COMMENTS_SEEN_MAX);
  write(address, { since: state.since, seen: Object.fromEntries(entries) });
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React: when `address` last saw the comments under `keys` (null: nobody signed in). */
export function useCommentsSeen(address: string | null, keys: readonly string[]): number | null {
  const joined = keys.join('+');
  const read = useCallback(
    () => (address ? readCommentsSeen(address, joined.split('+')) : null),
    [address, joined]
  );
  return useSyncExternalStore(subscribe, read, () => null);
}

/** Tests: forget what this page kept. */
export function resetCommentsSeen(): void {
  memory.clear();
  parsed.clear();
}
