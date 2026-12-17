/**
 * Pictures in comments (Simon, 2026-12-17: Minter Admins want to add an
 * image to a comment, viewed full screen and zoomed in): how a thread shows
 * them, the viewer, the Minter Admins' encrypted ones, and adding one.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addAdminNotes, addComments, type World } from '../../../e2e/world.mjs';
import { renderPage } from '../../test/render';
import { serveAdminPolls } from '../../test/adminPolls';
import { mockQortalRequest, qortalCallsFor } from '../../test/setup';
import { ADDR, NOW } from '../../test/world';
import { commentTarget, decisionCommentTarget } from '../../data/commentThread';
import { resetLocalImages } from '../../data/commentImageReads';
import { resetOptimisticComments } from '../../state/comments';
import type { PreparedImage } from '../../utils/imagePrep';
import { CommentsSection } from './CommentsSection';

vi.mock('../../utils/imagePrep', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/imagePrep')>();
  return {
    ...actual,
    // jsdom can't decode pictures: "prepared" as the browser would, from the name.
    prepareImage: vi.fn(async (file: File): Promise<PreparedImage> => {
      if (file.name.endsWith('.svg'))
        throw new actual.ImagePrepError(`${file.name}: SVG pictures can’t be added. Save it as PNG first.`);
      return {
        data64: btoa(`bytes of ${file.name}`),
        width: 1280,
        height: 720,
        mimeType: 'image/webp',
        bytes: 200 * 1024,
        previewUrl: `blob:preview-${file.name}`,
      };
    }),
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetOptimisticComments();
  resetLocalImages();
});

const DAY = 86_400_000;
const T = { timeout: 4000 };
const LABEL = 'the nomination of Wren Waiting';

function decode(data64: unknown): unknown {
  const bytes = Uint8Array.from(atob(String(data64)), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function showNomination(persona: string) {
  let ids: Record<string, string> = {};
  await renderPage(
    <CommentsSection
      target={commentTarget('nomination', ADDR.nominatedWaiting, NOW - 40 * DAY)}
      label={LABEL}
      defaultOpen
    />,
    { persona, setup: (world) => (ids = addComments(world).ids) }
  );
  const panel = await screen.findByRole('region', { name: `Comments on ${LABEL}` }, T);
  return { ids, panel };
}

async function showDecision(persona: string, more?: (world: World) => void) {
  let notes: ReturnType<typeof addAdminNotes> | null = null;
  let target: ReturnType<typeof decisionCommentTarget> | null = null;
  const label = 'Add to MINTER, bob+builder';
  await renderPage(<Probe />, {
    persona,
    setup: (world) => {
      addComments(world);
      notes = addAdminNotes(world);
      more?.(world);
      serveAdminPolls(world, persona);
      const signing = world.pending.find(
        (t: { type: string; invitee?: string }) =>
          t.type === 'GROUP_INVITE' && t.invitee === ADDR.nominatedSigning
      );
      target = decisionCommentTarget({
        signature: signing.signature,
        kind: 'invite',
        subject: ADDR.nominatedSigning,
        createdAt: signing.timestamp,
      });
    },
  });
  const panel = await screen.findByRole('region', { name: `Comments on ${label}` }, T);
  return { panel, notes: notes as unknown as ReturnType<typeof addAdminNotes> };

  function Probe() {
    return target ? <CommentsSection target={target} label={label} defaultOpen /> : null;
  }
}

const commentLi = (identifier: string) =>
  document.querySelector<HTMLElement>(`[data-comment="${identifier}"]`)!;

describe('pictures in a thread', () => {
  it('shows a comment’s pictures under its text, read from QDN as IMAGE', async () => {
    const { ids } = await showNomination('nominator');
    await waitFor(() => expect(commentLi(ids.answer)).not.toBeNull(), T);
    const answer = commentLi(ids.answer);
    expect(within(answer).getByText(/runs on a small home server/)).toBeVisible();
    const group = within(answer).getByRole('group', { name: '2 images' });
    const pictures = within(group).getAllByRole('img');
    expect(pictures.map((p) => p.getAttribute('alt'))).toEqual([
      'Image 1 of 2 from Wren Waiting',
      'Image 2 of 2 from Wren Waiting',
    ]);
    expect(pictures[0].getAttribute('src')).toContain(
      `/arbitrary/IMAGE/Wren%20Waiting/${ids.answerImage}`
    );
    expect(
      within(group).getByRole('button', { name: 'Open image 2 of 2 in full screen' })
    ).toBeVisible();
  });

  it('opens full screen, moves between the pictures, zooms, and gives focus back on close', async () => {
    const user = userEvent.setup();
    const { ids } = await showNomination('nominator');
    await waitFor(() => expect(commentLi(ids.answer)).not.toBeNull(), T);
    const tile = within(commentLi(ids.answer)).getByRole('button', {
      name: 'Open image 1 of 2 in full screen',
    });
    // A stage of 1000 × 600 (jsdom lays nothing out).
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    await user.click(tile);
    const viewer = await screen.findByRole('dialog', {
      name: 'Image 1 of 2 in Wren Waiting’s comment',
    });
    expect(within(viewer).getByRole('button', { name: 'Close' })).toHaveFocus();
    fireEvent.load(within(viewer).getByRole('img', { name: 'Image 1 of 2 from Wren Waiting' }));
    // 1200 × 800 fitted in 1000 × 600: 900 × 600, 75%.
    const zoom = within(viewer).getByRole('button', { name: 'Zoom 75%. Fit to the screen' });
    expect(zoom).toBeDisabled();
    await user.click(within(viewer).getByRole('button', { name: 'Zoom in' }));
    expect(within(viewer).getByRole('button', { name: /^Zoom 113%/ })).toBeEnabled();
    await user.keyboard('0');
    expect(within(viewer).getByRole('button', { name: /^Zoom 75%/ })).toBeVisible();

    await user.click(within(viewer).getByRole('button', { name: 'Next image' }));
    expect(
      await screen.findByRole('dialog', { name: 'Image 2 of 2 in Wren Waiting’s comment' })
    ).toBeVisible();
    expect(within(viewer).queryByRole('button', { name: 'Next image' })).toBeNull();
    await user.keyboard('{ArrowLeft}');
    expect(
      await screen.findByRole('dialog', { name: 'Image 1 of 2 in Wren Waiting’s comment' })
    ).toBeVisible();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(tile).toHaveFocus());
  });

  it('says when the node blocks the publisher, instead of waiting for peers', async () => {
    const { ids } = await showNomination('nominator');
    await waitFor(() => expect(commentLi(ids.answer)).not.toBeNull(), T);
    const group = within(commentLi(ids.answer)).getByRole('group', { name: '2 images' });
    const { mockFetchRoute } = await import('../../test/setup');
    mockFetchRoute(/^\/arbitrary\/resource\/status\/IMAGE\//, () =>
      Response.json({ status: 'BLOCKED', id: 'BLOCKED', title: 'Blocked' })
    );
    fireEvent.error(within(group).getAllByRole('img')[0]);
    expect(await within(group).findByText('Blocked on your node', {}, T)).toBeVisible();
  });
});

describe('the Minter Admins’ pictures', () => {
  it('are decrypted by Hub for a Minter Admin and shown from this device', async () => {
    const { notes } = await showDecision('admin');
    await waitFor(() => expect(commentLi(notes.ids.concern)).not.toBeNull(), T);
    const concern = commentLi(notes.ids.concern);
    const picture = await within(concern).findByRole('img', { name: /^Image from / }, T);
    await waitFor(() => expect(picture.getAttribute('src')).toMatch(/^blob:/), T);
    expect(
      qortalCallsFor('DECRYPT_DATA').some((c) =>
        String(atob(String(c.encryptedData))).startsWith('qortalGroupEncryptedData')
      )
    ).toBe(true);
  });

  it('say so when a picture wasn’t encrypted to this Minter Admin', async () => {
    const { notes } = await showDecision('admin', (world) => {
      const image = world.privateImages[0];
      image.readers = image.readers.filter((a: string) => a !== ADDR.admin);
    });
    await waitFor(() => expect(commentLi(notes.ids.concern)).not.toBeNull(), T);
    expect(
      await within(commentLi(notes.ids.concern)).findByText('Not encrypted to you', {}, T)
    ).toBeVisible();
  });
});

describe('adding pictures to a comment', () => {
  const file = (name: string, type = 'image/png') => new File(['x'], name, { type });
  const pick = (panel: HTMLElement) =>
    panel.querySelector<HTMLInputElement>('input[type="file"]')!;
  const said = (panel: HTMLElement) =>
    within(panel)
      .getAllByRole('status')
      .map((s) => s.textContent);

  it('posts a picture with no text: the picture first, then the comment, one Hub request', async () => {
    const user = userEvent.setup();
    const { panel } = await showNomination('nominator');
    await user.upload(pick(panel), file('node-status.png'));
    const list = await within(panel).findByRole('list', { name: 'Images in this comment' });
    expect(
      await within(list).findByRole('button', { name: 'Look at Image 1: node-status.png' })
    ).toBeVisible();
    expect(within(panel).getByText('1 of 4 images · 200 KB to publish')).toBeVisible();
    expect(said(panel)).toContain('Image added: node-status.png.');

    await user.click(within(panel).getByRole('button', { name: 'Post' }));
    const dialog = await screen.findByRole('dialog', { name: 'Post your comment' });
    expect(
      within(dialog).getByText(/With a new image \(200 KB\), published with it, a fee for each\./)
    ).toBeVisible();
    expect(within(dialog).getByText('Fee: 0.02 QORT (2 × 0.01 QORT)')).toBeVisible();

    mockQortalRequest('PUBLISH_MULTIPLE_QDN_RESOURCES', (r: Record<string, unknown>) =>
      (r.resources as Array<{ identifier: string }>).map((x, i) => ({
        type: 'ARBITRARY',
        signature: `S${i}`,
        identifier: x.identifier,
      }))
    );
    await user.click(within(dialog).getByRole('button', { name: 'Continue to Hub' }));
    expect(await within(dialog).findByText('Comment published')).toBeVisible();
    expect(qortalCallsFor('PUBLISH_QDN_RESOURCE')).toEqual([]);
    const [call] = qortalCallsFor('PUBLISH_MULTIPLE_QDN_RESOURCES');
    const resources = call.resources as Array<Record<string, unknown>>;
    expect(resources).toHaveLength(2);
    expect(resources[0]).toMatchObject({
      name: 'Nora Nominator',
      service: 'IMAGE',
      data64: btoa('bytes of node-status.png'),
      filename: 'image-1.webp',
    });
    expect(String(resources[0].identifier)).toMatch(
      new RegExp(`^qmp-image-${ADDR.nominatedWaiting}-[a-z0-9]{6}-[a-z0-9]{3}$`)
    );
    expect(resources[1]).toMatchObject({ name: 'Nora Nominator', service: 'JSON' });
    expect(decode(resources[1].data64)).toEqual({
      v: 1,
      key: ADDR.nominatedWaiting,
      text: '[Image]',
      images: [
        { identifier: resources[0].identifier, width: 1280, height: 720, mimeType: 'image/webp' },
      ],
    });

    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    // Shown at once from this device; the stand-in text isn't.
    const mine = await waitFor(() => {
      const li = commentLi(String(resources[1].identifier));
      expect(li).not.toBeNull();
      return li;
    });
    expect(within(mine).queryByText('[Image]')).toBeNull();
    // (Found once the closing dialog has given the page back to assistive tech.)
    expect(await within(mine).findByRole('img', { name: 'Image from Nora Nominator' })).toHaveAttribute(
      'src',
      'blob:preview-node-status.png'
    );
    expect(within(panel).queryByRole('list', { name: 'Images in this comment' })).toBeNull();
  });

  it('takes a pasted screenshot, says why a file can’t be added, and won’t post until it’s removed', async () => {
    const user = userEvent.setup();
    const { panel } = await showNomination('nominator');
    const box = within(panel).getByRole('textbox', { name: 'Write a comment' });
    fireEvent.paste(box, {
      clipboardData: {
        files: [file('image.png')],
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => file('image.png') }],
        types: ['Files'],
        getData: () => '',
      },
    });
    expect(
      await within(panel).findByRole('button', { name: 'Look at Image 1: image.png' })
    ).toBeVisible();

    await user.upload(pick(panel), file('logo.svg', 'image/svg+xml'));
    const why = 'logo.svg: SVG pictures can’t be added. Save it as PNG first.';
    await waitFor(() => expect(said(panel)).toContain(why));
    expect(within(panel).getAllByText(why)[0]).toBeVisible();
    await user.type(box, 'Here is my node.');
    await user.click(within(panel).getByRole('button', { name: 'Post' }));
    expect(within(panel).getByText('Remove the image that couldn’t be added first.')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(within(panel).getByRole('button', { name: 'Remove Image 2: logo.svg' }));
    expect(said(panel)).toContain('Image removed.');
    await user.click(within(panel).getByRole('button', { name: 'Post' }));
    expect(await screen.findByRole('dialog', { name: 'Post your comment' })).toBeVisible();
  });

  it('an edit keeps the pictures left in, and publishes the comment alone', async () => {
    const user = userEvent.setup();
    const { ids } = await showNomination('nominatedWaiting');
    const li = await waitFor(() => commentLi(ids.answer) ?? Promise.reject(new Error('not yet')), T);
    mockQortalRequest('PUBLISH_QDN_RESOURCE', (r: Record<string, unknown>) => ({
      type: 'ARBITRARY',
      signature: 'S',
      identifier: r.identifier,
    }));
    await user.click(
      within(li).getByRole('button', { name: 'Comment by Wren Waiting: more actions' })
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const list = await within(li).findByRole('list', { name: 'Images in this comment' });
    expect(within(list).getAllByRole('button', { name: /^Look at / })).toHaveLength(2);
    await user.click(within(list).getByRole('button', { name: 'Remove Image 1' }));
    expect(within(li).getByText('1 of 4 images')).toBeVisible();
    await user.click(within(li).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save your edit' });
    expect(within(dialog).getByText('It keeps its image.')).toBeVisible();
    expect(within(dialog).getByText('Fee: 0.01 QORT')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Continue to Hub' }));
    await within(dialog).findByText('Edit published');
    expect(qortalCallsFor('PUBLISH_MULTIPLE_QDN_RESOURCES')).toEqual([]);
    const [edit] = qortalCallsFor('PUBLISH_QDN_RESOURCE');
    expect(edit).toMatchObject({ name: 'Wren Waiting', identifier: ids.answer });
    expect(decode(edit.data64)).toEqual({
      v: 1,
      key: ADDR.nominatedWaiting,
      text: 'Yes: it runs on a small home server and has been online since spring.',
      replyTo: ids.online,
      edited: true,
      images: [{ identifier: ids.answerImage2, width: 1200, height: 800, mimeType: 'image/png' }],
    });
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    const edited = commentLi(ids.answer);
    expect(await within(edited).findByRole('img', { name: 'Image from Wren Waiting' }, T)).toHaveAttribute(
      'src',
      expect.stringContaining(ids.answerImage2)
    );
  });

  it('adds at most 4, and says how many were left out', async () => {
    const user = userEvent.setup();
    const { panel } = await showNomination('nominator');
    await user.upload(
      pick(panel),
      ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => file(`${n}.png`))
    );
    expect(
      await within(panel).findByRole('button', { name: 'Look at Image 4: d.png' })
    ).toBeVisible();
    expect(within(panel).queryByRole('button', { name: /e\.png/ })).toBeNull();
    expect(within(panel).getByText(/^4 of 4 images/)).toBeVisible();
    expect(
      within(panel).getByText('Only 4 images fit in a comment: 2 left out.')
    ).toBeVisible();
    expect(within(panel).getByRole('button', { name: 'Add image' })).toBeDisabled();
  });
});
