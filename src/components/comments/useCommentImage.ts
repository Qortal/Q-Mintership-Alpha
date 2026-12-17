/**
 * One of a comment's pictures, as the screen shows it (data/commentImageReads.ts):
 * its `src` once there is one, and what to say meanwhile.
 *
 * A public picture is an `<img>` of Core's URL: when it fails, Core is
 * usually still fetching it from peers, so it is asked again after 2, 4, 8
 * and 16 s (a new URL each time, so the browser doesn't keep the miss), then
 * it says so and offers Retry. A publisher this node blocks fails at once.
 */
import { useCallback, useEffect, useState } from 'react';
import type { CommentImage } from '../../data/commentImages';
import {
  localImageUrl,
  publicImageMiss,
  publicImageUrl,
  readPrivateImage,
} from '../../data/commentImageReads';

export type CommentImageStatus =
  | 'loading'
  | 'shown'
  | 'fetching'
  | 'blocked'
  | 'locked'
  | 'unavailable';

export interface CommentImageState {
  status: CommentImageStatus;
  /** What the `<img>` shows: set while loading a public one, and once shown. */
  src: string | null;
  /** For the `<img>`: it loaded, or it didn't. */
  onLoad: () => void;
  onError: () => void;
  /** Try again now (after 'unavailable'). */
  retry: () => void;
}

let retryDelays = [2_000, 4_000, 8_000, 16_000];

/** Tests shorten the waits. */
export function setImageRetryDelays(delays: number[]): void {
  retryDelays = delays;
}

export function useCommentImage(
  image: CommentImage,
  options: { name: string; adminOnly: boolean; viewer: string }
): CommentImageState {
  const { name, adminOnly, viewer } = options;
  // `attempt` makes each try's URL new; `misses` counts the waits so far.
  const [attempt, setAttempt] = useState(0);
  const [misses, setMisses] = useState(0);
  const [status, setStatus] = useState<CommentImageStatus>('loading');
  const [privateSrc, setPrivateSrc] = useState<string | null>(null);
  // Another picture (the viewer's next one): start again.
  const [forId, setForId] = useState(image.identifier);
  if (forId !== image.identifier) {
    setForId(image.identifier);
    setAttempt(0);
    setMisses(0);
    setStatus('loading');
    setPrivateSrc(null);
  }
  const mine = localImageUrl(image.identifier);

  // The Minter Admins' pictures: read and decrypted, once per attempt.
  useEffect(() => {
    if (!adminOnly) return;
    let live = true;
    void readPrivateImage(viewer, name, image).then((read) => {
      if (!live) return;
      if (read.status === 'ok') setPrivateSrc(read.url);
      setStatus(read.status === 'ok' ? 'shown' : read.status);
    });
    return () => {
      live = false;
    };
  }, [adminOnly, viewer, name, image, attempt]);

  const onError = useCallback(() => {
    if (adminOnly) return;
    void publicImageMiss(name, image.identifier).then((why) => {
      if (why === 'blocked') setStatus('blocked');
      else setStatus(misses >= retryDelays.length ? 'unavailable' : 'fetching');
    });
  }, [adminOnly, name, image.identifier, misses]);

  // While Core fetches it: ask again after the next wait.
  useEffect(() => {
    if (status !== 'fetching') return;
    const timer = setTimeout(() => {
      setMisses((n) => n + 1);
      setAttempt((n) => n + 1);
      setStatus('loading');
    }, retryDelays[misses] ?? 0);
    return () => clearTimeout(timer);
  }, [status, misses]);

  const onLoad = useCallback(() => setStatus('shown'), []);
  const retry = useCallback(() => {
    setStatus('loading');
    setMisses(0);
    setAttempt((n) => n + 1);
  }, []);

  const publicSrc =
    mine ?? `${publicImageUrl(name, image.identifier)}${attempt ? `?retry=${attempt}` : ''}`;
  return { status, src: adminOnly ? privateSrc : publicSrc, onLoad, onError, retry };
}
