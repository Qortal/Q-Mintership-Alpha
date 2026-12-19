import { describe, expect, it } from 'vitest';
import {
  COMMENT_IMAGES_MAX,
  imageFilename,
  imageOnlyText,
  imagesOf,
  isImageOnlyText,
  newImageIdentifier,
  parseCommentImages,
  sameImages,
} from './commentImages';
import {
  buildComment,
  commentTextProblems,
  parseComment,
  publishedCommentText,
} from './commentRecords';
import { buildAdminComment, parseAdminComment } from './adminNoteRecords';

const DKEY = '3Wd9fT2kVwXyZ8sJ1mN4pQrStUvWxYzAbCdEfGhJ';
const COMMENT = `qmp-comment-${DKEY}-abc123`;
const MA_COMMENT = `qmp-macomment-${DKEY}-abc123`;
const img = (suffix: string, extra: Record<string, unknown> = {}) => ({
  identifier: `qmp-image-${DKEY}-abc123-${suffix}`,
  width: 1280,
  height: 720,
  mimeType: 'image/png',
  ...extra,
});

describe('comment images: identifiers', () => {
  it('names a public comment’s pictures qmp-image-, and the Minter Admins’ qmp-maimage-', () => {
    expect(imagesOf(COMMENT)).toEqual({
      prefix: `qmp-image-${DKEY}-abc123-`,
      service: 'IMAGE',
      adminOnly: false,
    });
    expect(imagesOf(MA_COMMENT)).toEqual({
      prefix: `qmp-maimage-${DKEY}-abc123-`,
      service: 'IMAGE_PRIVATE',
      adminOnly: true,
    });
    expect(imagesOf(`qmp-hide-${DKEY}-abc123`)).toBeNull();
  });

  it('makes new ones fit in QDN’s 64 characters, never one already taken', () => {
    const fixed = (bytes: Uint8Array) => bytes.fill(0);
    const first = newImageIdentifier(COMMENT, [], fixed);
    expect(first).toBe(`qmp-image-${DKEY}-abc123-aaa`);
    let n = 0;
    const counting = (bytes: Uint8Array) => bytes.fill(n++ < 1 ? 0 : 1);
    expect(newImageIdentifier(COMMENT, [first], counting)).toBe(`qmp-image-${DKEY}-abc123-bbb`);
    expect(newImageIdentifier(MA_COMMENT).length).toBeLessThanOrEqual(64);
    expect(() => newImageIdentifier('qmp-comment-nope')).toThrow('Not a comment.');
  });

  it('files them for Hub’s dialog by type', () => {
    expect(imageFilename(0, 'image/jpeg')).toBe('image-1.jpg');
    expect(imageFilename(2, 'image/webp')).toBe('image-3.webp');
  });
});

describe('comment images: reading', () => {
  it('keeps the valid ones of this comment, in order, reading the first 4', () => {
    const list = [
      img('a01'),
      img('a02', { mimeType: 'image/svg+xml' }),
      img('a01'),
      img('a05'),
      img('a07'),
    ];
    expect(parseCommentImages(list, COMMENT)?.map((i) => i.identifier.slice(-3))).toEqual([
      'a01',
      'a05',
    ]);
    const bad = [
      img('a03', { width: 0 }),
      { ...img('a04'), identifier: `qmp-image-${DKEY}-zzz999-a04` },
      img('a06', { height: 1.5 }),
      img('a08', { mimeType: 'text/html' }),
    ];
    expect(parseCommentImages(bad, COMMENT)).toBeUndefined();
    expect(parseCommentImages('x', COMMENT)).toBeUndefined();
    expect(parseCommentImages([img('BAD')], COMMENT)).toBeUndefined();
  });

  it('never takes a public picture for a Minter Admins’ comment, or the other way', () => {
    expect(parseCommentImages([img('a01')], MA_COMMENT)).toBeUndefined();
    const ma = { ...img('a01'), identifier: `qmp-maimage-${DKEY}-abc123-a01` };
    expect(parseCommentImages([ma], MA_COMMENT)).toHaveLength(1);
  });

  it('keeps a comment whose pictures are all invalid, without them', () => {
    expect(
      parseComment({ v: 1, key: DKEY, text: 'Look', images: [img('a01', { width: -1 })] }, COMMENT)
    ).toEqual({ v: 1, key: DKEY, text: 'Look' });
    expect(parseComment({ v: 1, key: DKEY, text: 'Look', images: [img('a01')] }, COMMENT)).toEqual({
      v: 1,
      key: DKEY,
      text: 'Look',
      images: [img('a01')],
    });
  });

  it('reads the pictures of a Minter Admins’ comment too', () => {
    const ma = { ...img('a01'), identifier: `qmp-maimage-${DKEY}-abc123-a01` };
    expect(
      parseAdminComment({ v: 1, key: DKEY, text: '[Image]', images: [ma] }, MA_COMMENT)
    ).toEqual({ v: 1, key: DKEY, text: '[Image]', images: [ma] });
  });
});

describe('comment images: pictures alone', () => {
  it('publish words that earlier versions show, and that this one hides', () => {
    expect(imageOnlyText(1)).toBe('[Image]');
    expect(imageOnlyText(3)).toBe('[3 images]');
    expect(publishedCommentText('  ', 2)).toBe('[2 images]');
    expect(publishedCommentText(' Hi ', 2)).toBe('Hi');
    expect(isImageOnlyText('[Image]', 1)).toBe(true);
    expect(isImageOnlyText('[2 images]', 2)).toBe(true);
    expect(isImageOnlyText('[Image]', 0)).toBe(false);
    expect(isImageOnlyText('[Image] and words', 1)).toBe(false);
  });

  it('may have no words when it has a picture, and at most 4 pictures', () => {
    expect(commentTextProblems('', 1)).toEqual([]);
    expect(commentTextProblems('', 0)).toEqual(['Write something first.']);
    expect(commentTextProblems('Hi', COMMENT_IMAGES_MAX + 1)).toEqual(['Add at most 4 images.']);
    const record = buildComment({ key: DKEY, text: '', images: [img('a01') as never] });
    expect(record).toEqual({ v: 1, key: DKEY, text: '[Image]', images: [img('a01')] });
    expect(
      buildAdminComment({
        key: DKEY,
        text: 'See these',
        images: [img('a01'), img('a02')] as never,
      }).text
    ).toBe('See these');
  });

  it('tells two lists apart by their pictures and order', () => {
    const a = [img('a01'), img('a02')] as never[];
    expect(sameImages(a, [img('a01'), img('a02')] as never[])).toBe(true);
    expect(sameImages(a, [img('a02'), img('a01')] as never[])).toBe(false);
    expect(sameImages(undefined, [])).toBe(true);
  });
});
