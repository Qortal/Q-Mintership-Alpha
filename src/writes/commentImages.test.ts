import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADDR, installWorld } from '../test/world';
import { mockQortalRequest, qortalCallsFor } from '../test/setup';
import { localImageUrl, resetLocalImages } from '../data/commentImageReads';
import type { PreparedImage } from '../utils/imagePrep';
import {
  publishCommentWithImagesRequest,
  publishEncryptedWithImagesRequest,
  type ImageResource,
} from './hubActions';
import { nameImages } from './commentImages';
import { editComment, postComment } from './comments';
import { runWrite } from './runner';

afterEach(() => {
  vi.useRealTimers();
  resetLocalImages();
});

const KEY = '3Wd9fT2kVwXyZ8sJ1mN4pQrStUvWxYzAbCdEfGhJ';
const COMMENT = `qmp-comment-${KEY}-abc123`;
const IMG: ImageResource = {
  identifier: `qmp-image-${KEY}-abc123-a01`,
  data64: 'iVBORw0KGgo=',
  mimeType: 'image/png',
};

const decode = (data64: unknown) => JSON.parse(atob(String(data64)));

function prepared(n: number): PreparedImage {
  return {
    data64: btoa(`picture ${n}`),
    width: 800 + n,
    height: 600,
    mimeType: 'image/webp',
    bytes: 1000 * n,
    previewUrl: `blob:local-${n}`,
  };
}

describe('Hub payloads with pictures (pinned)', () => {
  it('a public comment: the pictures as IMAGE first, then the comment as JSON', () => {
    const record = { v: 1 as const, key: KEY, text: 'See this', images: [] };
    const request = publishCommentWithImagesRequest('Ada', COMMENT, record, [IMG], '~qmpre1~');
    expect(request).toEqual({
      action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
      resources: [
        {
          name: 'Ada',
          service: 'IMAGE',
          identifier: IMG.identifier,
          data64: IMG.data64,
          filename: 'image-1.png',
        },
        {
          name: 'Ada',
          service: 'JSON',
          identifier: COMMENT,
          data64: expect.any(String),
          description: '~qmpre1~',
        },
      ],
    });
    // No pictures: the single publish, as before.
    expect(publishCommentWithImagesRequest('Ada', COMMENT, record, []).action).toBe(
      'PUBLISH_QDN_RESOURCE'
    );
  });

  it('a Minter Admins’ comment: IMAGE_PRIVATE and DOCUMENT_PRIVATE, all encrypted to the keys', () => {
    const ma = `qmp-macomment-${KEY}-abc123`;
    const image = { ...IMG, identifier: `qmp-maimage-${KEY}-abc123-a01` };
    const record = { v: 1 as const, key: KEY, text: '[Image]' };
    expect(publishEncryptedWithImagesRequest('Ada', ma, record, [image], ['k1', 'k2', 'k1'])).toEqual(
      {
        action: 'PUBLISH_MULTIPLE_QDN_RESOURCES',
        resources: [
          {
            name: 'Ada',
            service: 'IMAGE_PRIVATE',
            identifier: image.identifier,
            data64: image.data64,
            filename: 'image-1.png',
          },
          { name: 'Ada', service: 'DOCUMENT_PRIVATE', identifier: ma, data64: expect.any(String) },
        ],
        encrypt: true,
        publicKeys: ['k1', 'k2'],
      }
    );
  });
});

describe('naming a comment’s pictures', () => {
  it('keeps an edit’s pictures as they are and names the new ones after the comment', () => {
    const kept = {
      identifier: `qmp-image-${KEY}-abc123-k01`,
      width: 10,
      height: 10,
      mimeType: 'image/png' as const,
    };
    const named = nameImages(COMMENT, [{ added: prepared(1) }, { kept }]);
    expect(named.images[1]).toEqual(kept);
    expect(named.images[0]).toMatchObject({ width: 801, height: 600, mimeType: 'image/webp' });
    expect(named.images[0].identifier).toMatch(new RegExp(`^qmp-image-${KEY}-abc123-[a-z0-9]{3}$`));
    expect(named.uploads).toEqual([
      { identifier: named.images[0].identifier, data64: btoa('picture 1'), mimeType: 'image/webp' },
    ]);
    expect(() =>
      nameImages(COMMENT, [{ kept: { ...kept, identifier: `qmp-image-${KEY}-zzz999-k01` } }])
    ).toThrow('That image belongs to another comment.');
    expect(() => nameImages(COMMENT, Array.from({ length: 5 }, (_, i) => ({ added: prepared(i) })))).toThrow(
      'Add at most 4 images.'
    );
  });
});

describe('posting a comment with pictures', () => {
  it('sends one Hub request for all, and shows the pictures from this device until QDN has them', async () => {
    installWorld('nominator');
    mockQortalRequest('PUBLISH_MULTIPLE_QDN_RESOURCES', (request: Record<string, unknown>) =>
      (request.resources as Array<{ identifier: string }>).map((r, i) => ({
        type: 'ARBITRARY',
        signature: `S${i}`,
        identifier: r.identifier,
      }))
    );
    const author = { address: ADDR.nominator, publicKey: 'pk', name: 'Nora Nominator' };
    const write = await postComment(author, {
      key: ADDR.nominatedWaiting,
      text: '',
      images: [{ added: prepared(1) }, { added: prepared(2) }],
    });
    expect(write.outcome).toMatchObject({ status: 'sent', signature: 'S2' });
    const [call] = qortalCallsFor('PUBLISH_MULTIPLE_QDN_RESOURCES');
    const resources = call.resources as Array<Record<string, unknown>>;
    expect(resources.map((r) => r.service)).toEqual(['IMAGE', 'IMAGE', 'JSON']);
    const record = decode(resources[2].data64);
    expect(record).toEqual({
      v: 1,
      key: ADDR.nominatedWaiting,
      text: '[2 images]',
      images: [
        { identifier: resources[0].identifier, width: 801, height: 600, mimeType: 'image/webp' },
        { identifier: resources[1].identifier, width: 802, height: 600, mimeType: 'image/webp' },
      ],
    });
    expect(localImageUrl(String(resources[0].identifier))).toBe('blob:local-1');
  });

  it('when Hub couldn’t publish a picture, says which, and doesn’t show it from this device', async () => {
    installWorld('nominator');
    mockQortalRequest('PUBLISH_MULTIPLE_QDN_RESOURCES', (request: Record<string, unknown>) => ({
      message: 'Some resources failed to publish.',
      error: {
        unsuccessfulPublishes: [
          {
            identifier: (request.resources as Array<{ identifier: string }>)[1].identifier,
            reason: 'Too big',
          },
        ],
      },
    }));
    const author = { address: ADDR.nominator, publicKey: 'pk', name: 'Nora Nominator' };
    const write = await postComment(author, {
      key: ADDR.nominatedWaiting,
      text: 'Two',
      images: [{ added: prepared(1) }, { added: prepared(2) }],
    });
    const resources = qortalCallsFor('PUBLISH_MULTIPLE_QDN_RESOURCES')[0].resources as Array<{
      identifier: string;
    }>;
    expect(write.outcome).toMatchObject({
      status: 'sent',
      unpublished: [resources[1].identifier],
    });
    expect(localImageUrl(resources[0].identifier)).toBe('blob:local-1');
    expect(localImageUrl(resources[1].identifier)).toBeFalsy();
  });

  it('an edit that only keeps its pictures publishes the comment alone', async () => {
    installWorld('nominator');
    mockQortalRequest('PUBLISH_QDN_RESOURCE', { type: 'ARBITRARY', signature: 'S9' });
    const identifier = `qmp-comment-${ADDR.nominatedWaiting}-abc123`;
    const kept = {
      identifier: `qmp-image-${ADDR.nominatedWaiting}-abc123-k01`,
      width: 10,
      height: 10,
      mimeType: 'image/png' as const,
    };
    const write = await editComment(
      { address: ADDR.nominator, publicKey: 'pk' },
      { name: 'Nora Nominator', identifier, key: ADDR.nominatedWaiting },
      'Now with words',
      undefined,
      [{ kept }]
    );
    expect(write.outcome.status).toBe('sent');
    expect(qortalCallsFor('PUBLISH_MULTIPLE_QDN_RESOURCES')).toHaveLength(0);
    expect(decode(qortalCallsFor('PUBLISH_QDN_RESOURCE')[0].data64)).toEqual({
      v: 1,
      key: ADDR.nominatedWaiting,
      text: 'Now with words',
      edited: true,
      images: [kept],
    });
  });
});

describe('runWrite: a multiple publish', () => {
  const request = () =>
    publishCommentWithImagesRequest(
      'Nora Nominator',
      `qmp-comment-${ADDR.nominatedWaiting}-abc123`,
      { v: 1, key: ADDR.nominatedWaiting, text: 'x' },
      [IMG, { ...IMG, identifier: `${IMG.identifier.slice(0, -3)}a02` }]
    );

  it('needs a fee for each file', async () => {
    const { world, address, publicKey } = installWorld('nominator');
    world.accounts.get(address).balance = 0.025;
    const outcome = await runWrite({ request: request(), signer: { address, publicKey }, match: () => true });
    expect(outcome).toEqual({
      status: 'blocked',
      reason: 'This needs 0.03 QORT for 3 fees and your confirmed balance is 0.025 QORT.',
    });
    expect(qortalCallsFor('PUBLISH_MULTIPLE_QDN_RESOURCES')).toHaveLength(0);
  });

  it('counts each file against Core’s 25 unconfirmed', async () => {
    const { world, address, publicKey } = installWorld('nominator');
    for (let i = 0; i < 23; i++)
      world.pending.push({
        type: 'ARBITRARY',
        timestamp: Date.now(),
        signature: `U${i}`,
        txGroupId: 0,
        creatorAddress: address,
        adminPublicKey: publicKey,
      });
    const outcome = await runWrite({ request: request(), signer: { address, publicKey }, match: () => true });
    expect(outcome).toEqual({
      status: 'blocked',
      reason: expect.stringMatching(/^This makes 3 transactions and you already have 23 waiting/),
    });
  });

  it('is sent when only a picture failed, and says which', async () => {
    const { address, publicKey } = installWorld('nominator');
    mockQortalRequest('PUBLISH_MULTIPLE_QDN_RESOURCES', {
      message: 'Some resources failed to publish.',
      error: { unsuccessfulPublishes: [{ identifier: IMG.identifier, reason: 'Too big' }] },
    });
    const outcome = await runWrite({ request: request(), signer: { address, publicKey }, match: () => true });
    expect(outcome).toEqual({
      status: 'sent',
      tx: null,
      signature: null,
      recovered: false,
      unpublished: [IMG.identifier],
    });
  });

  it('fails when the comment itself didn’t publish', async () => {
    const { address, publicKey } = installWorld('nominator');
    mockQortalRequest('PUBLISH_MULTIPLE_QDN_RESOURCES', {
      error: {
        unsuccessfulPublishes: [
          { identifier: `qmp-comment-${ADDR.nominatedWaiting}-abc123`, reason: 'Core said no' },
        ],
      },
    });
    const outcome = await runWrite({ request: request(), signer: { address, publicKey }, match: () => true });
    expect(outcome).toEqual({ status: 'failed', message: 'Hub could not publish it: Core said no' });
  });
});
