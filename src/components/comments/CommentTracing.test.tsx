/**
 * Following a long thread (Minter Admins, 2026-12-19, of a kick with over 70
 * replies: "Sort by newest replies or highlight them", "Date and time order
 * would be great, even if the replies are to older messages"). Writing a
 * reply under the comment it answers: CommentsSection.test.tsx.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addComments } from '../../../e2e/world.mjs';
import { renderPage } from '../../test/render';
import { ADDR, NOW } from '../../test/world';
import { commentTarget } from '../../data/commentThread';
import { commentsSeenKey, resetCommentsSeen } from '../../data/commentsSeen';
import { resetOptimisticComments } from '../../state/comments';
import { CommentsSection } from './CommentsSection';
import { COMMENT_ORDER_KEY } from './useCommentOrder';

afterEach(() => {
  vi.useRealTimers();
  resetOptimisticComments();
  resetCommentsSeen();
});

const DAY = 86_400_000;
const HOUR = 3_600_000;
const LABEL = 'the nomination of Wren Waiting';
const T = { timeout: 4000 };

async function show(persona: string, options: { open?: boolean } = {}) {
  let ids: Record<string, string> = {};
  await renderPage(
    <CommentsSection
      target={commentTarget('nomination', ADDR.nominatedWaiting, NOW - 40 * DAY)}
      label={LABEL}
      defaultOpen={options.open}
    />,
    { persona, setup: (world) => (ids = addComments(world).ids) }
  );
  return ids;
}

const region = () => screen.findByRole('region', { name: `Comments on ${LABEL}` }, T);
const commentLi = (identifier: string) =>
  document.querySelector<HTMLElement>(`[data-comment="${identifier}"]`)!;
/** The list's own items, top to bottom, by identifier. */
const topLevel = (list: HTMLElement) =>
  [...list.children].map((li) => (li as HTMLElement).dataset.comment);

describe('the order of the comments', () => {
  it('threads by latest activity, or every comment and reply by time; kept on this device', async () => {
    const user = userEvent.setup();
    const ids = await show('learner', { open: true });
    const panel = await region();
    const threads = await within(panel).findByRole(
      'list',
      { name: `Comments on ${LABEL}, threads with the latest activity first` },
      T
    );
    await within(panel).findByText(/Wren helped me set up my node/, { selector: 'p' }, T);
    // Member 7's thread had replies 18 hours ago, so it is above Lou Left's, which is newer.
    expect(topLevel(threads)).toEqual([ids.spam, ids.helped, ids.online, ids.deleted]);
    const order = within(panel).getByRole('group', { name: 'Order of the comments' });
    expect(
      within(order).getByRole('button', { name: 'Threads, latest activity first' })
    ).toHaveAttribute('aria-pressed', 'true');

    await user.click(
      within(order).getByRole('button', { name: 'Newest first, every comment and reply' })
    );
    const newest = within(panel).getByRole('list', { name: `Comments on ${LABEL}, newest first` });
    const newestOrder = topLevel(newest);
    expect(newestOrder).toEqual([
      ids.spam,
      ids.thanks,
      ids.sameHere,
      ids.helped,
      ids.answer,
      ids.online,
      ids.civil,
      ids.deleted,
    ]);
    // A reply out of its thread says what it answers, and when that was written.
    expect(
      within(commentLi(ids.answer)).getByRole('button', { name: /^Replying to Lou Left/ })
    ).toHaveTextContent('Replying to Lou Left · 1 day 6 hours ago');
    expect(window.localStorage.getItem(COMMENT_ORDER_KEY)).toBe('newest');

    await user.click(
      within(order).getByRole('button', { name: 'Oldest first, every comment and reply' })
    );
    const oldest = within(panel).getByRole('list', { name: `Comments on ${LABEL}, oldest first` });
    expect(topLevel(oldest)).toEqual([...newestOrder].reverse());
    expect(window.localStorage.getItem(COMMENT_ORDER_KEY)).toBe('oldest');
  });

  it('starts in the order chosen last time', async () => {
    window.localStorage.setItem(COMMENT_ORDER_KEY, 'oldest');
    await show('learner', { open: true });
    const panel = await region();
    expect(
      await within(panel).findByRole('list', { name: `Comments on ${LABEL}, oldest first` }, T)
    ).toBeInTheDocument();
  });
});

describe('replies and what they answer lead to each other', () => {
  // Simon, 2026-12-19: "I want this button to hide or expand the replies not show them as popup".
  it('in threads, a comment’s replies button hides or shows its branch', async () => {
    const user = userEvent.setup();
    const ids = await show('learner', { open: true });
    await region();
    const member7 = await waitFor(() => commentLi(ids.helped) ?? Promise.reject(new Error('…')));
    // Nora answered Member 7, and Zoë answered Nora: two in Member 7's branch.
    const fold = within(member7).getByRole('button', { name: '2 replies to Member 7' });
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    const nora = commentLi(ids.sameHere);
    const toNora = within(nora).getByRole('button', { name: '1 reply to Nora Nominator' });
    await user.click(toNora);
    expect(toNora).toHaveAttribute('aria-expanded', 'false');
    expect(commentLi(ids.thanks)).toBeNull();
    expect(nora).toBeInTheDocument();
    await user.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(fold).toHaveFocus();
    expect(commentLi(ids.sameHere)).toBeNull();
    expect(within(member7).queryByRole('list', { name: 'Replies to Member 7' })).toBeNull();
    // Shown again as they were: Nora's own replies still hidden.
    await user.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(fold).toHaveAttribute(
      'aria-controls',
      within(member7).getByRole('list', { name: 'Replies to Member 7' }).id
    );
    expect(commentLi(ids.sameHere)).toBeInTheDocument();
    expect(commentLi(ids.thanks)).toBeNull();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('in time order, a comment’s replies show under it, each going to the reply; Back returns', async () => {
    window.localStorage.setItem(COMMENT_ORDER_KEY, 'newest');
    const user = userEvent.setup();
    const ids = await show('learner', { open: true });
    await region();
    const member7 = await waitFor(() => commentLi(ids.helped) ?? Promise.reject(new Error('…')));
    const button = within(member7).getByRole('button', { name: '1 reply to Member 7' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const list = within(member7).getByRole('list', { name: 'Replies to Member 7' });
    expect(button).toHaveAttribute('aria-controls', list.id);
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(within(list).getByRole('button', { name: /Nora Nominator/ }));
    const nora = commentLi(ids.sameHere);
    await waitFor(() => expect(nora).toHaveFocus());
    expect(nora).toHaveAttribute('data-flash', 'true');
    await user.click(within(nora).getByRole('button', { name: 'Back to Member 7’s comment' }));
    expect(commentLi(ids.helped)).toHaveFocus();
    expect(within(nora).queryByRole('button', { name: /^Back to/ })).toBeNull();
  });

  it('in time order, a quote goes to what it answers anywhere in the list, and back', async () => {
    window.localStorage.setItem(COMMENT_ORDER_KEY, 'newest');
    const user = userEvent.setup();
    const ids = await show('learner', { open: true });
    await region();
    const zoe = await waitFor(() => commentLi(ids.thanks) ?? Promise.reject(new Error('…')));
    await user.click(within(zoe).getByRole('button', { name: /^Replying to Nora Nominator/ }));
    const nora = commentLi(ids.sameHere);
    expect(nora).toHaveFocus();
    await user.click(within(nora).getByRole('button', { name: 'Back to Zoë Newcomer’s reply' }));
    expect(commentLi(ids.thanks)).toHaveFocus();
  });
});

describe('new since the last visit', () => {
  it('marks what is new, goes through it, and counts it as seen once shown', async () => {
    const user = userEvent.setup();
    // Last opened 21 hours ago: Nora's and Zoë's replies came since, and the spam a Minter
    // Admin hid (the closed count can't know that one is hidden).
    const seen = NOW - 21 * HOUR;
    window.localStorage.setItem(
      commentsSeenKey(ADDR.learner),
      JSON.stringify({ v: 1, since: seen - DAY, seen: { [ADDR.nominatedWaiting]: seen } })
    );
    const ids = await show('learner');
    const toggle = await screen.findByRole('button', { name: /^Comments \(8\), 3 new: / }, T);
    expect(toggle).toHaveTextContent('Comments (8)3 new');
    await user.click(toggle);
    const panel = await region();
    expect(await within(panel).findByText('2 new since you last looked', {}, T)).toBeVisible();
    expect(
      [...panel.querySelectorAll<HTMLElement>('[data-new="true"]')].map((li) => li.dataset.comment)
    ).toEqual([ids.sameHere, ids.thanks]);
    expect(within(commentLi(ids.thanks)).getByText('New')).toBeVisible();
    // Member 7's comment is older (its thread holds the new replies).
    expect(commentLi(ids.helped)).not.toHaveAttribute('data-new');

    const next = within(panel).getByRole('button', { name: 'Next new comment, 1 of 2' });
    await user.click(next);
    expect(commentLi(ids.sameHere)).toHaveFocus();
    await user.click(within(panel).getByRole('button', { name: 'Next new comment, 2 of 2' }));
    expect(commentLi(ids.thanks)).toHaveFocus();
    await user.click(within(panel).getByRole('button', { name: 'Next new comment, 1 of 2' }));
    expect(commentLi(ids.sameHere)).toHaveFocus();

    // Seen now, up to the newest comment listed; the marks stay while it is open.
    await waitFor(() =>
      expect(
        JSON.parse(window.localStorage.getItem(commentsSeenKey(ADDR.learner))!).seen[
          ADDR.nominatedWaiting
        ]
      ).toBe(NOW - 10 * HOUR)
    );
    expect(screen.getByRole('button', { name: /^Comments \(8\): / })).toBeInTheDocument();
    expect(within(commentLi(ids.thanks)).getByText('New')).toBeVisible();

    // Hidden with its replies button, a branch says what is new in it; Next new shows it again.
    const fold = within(commentLi(ids.helped)).getByRole('button', {
      name: '2 replies to Member 7',
    });
    await user.click(fold);
    expect(fold).toHaveAccessibleName('2 replies to Member 7, 2 new');
    expect(fold).toHaveTextContent('2 replies · 2 new');
    expect(commentLi(ids.thanks)).toBeNull();
    await user.click(within(panel).getByRole('button', { name: 'Next new comment, 2 of 2' }));
    await waitFor(() => expect(commentLi(ids.thanks)).toHaveFocus());
    expect(fold).toHaveAttribute('aria-expanded', 'true');
  });

  it('nothing is new the first time, or in your own comments', async () => {
    const ids = await show('nominator', { open: true });
    const panel = await region();
    await within(panel).findByText(/Wren helped me set up my node/, { selector: 'p' }, T);
    expect(panel.querySelector('[data-new]')).toBeNull();
    expect(within(panel).queryByText(/new since you last looked/)).toBeNull();
    expect(commentLi(ids.sameHere)).toBeInTheDocument();
  });
});
