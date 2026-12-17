import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockQortalRequest, qortalCallsFor } from '../../test/setup';
import { CommentText } from '../comments/CommentText';

/** What the links' status regions say now. */
const said = () =>
  screen
    .getAllByRole('status')
    .map((el) => el.textContent)
    .join('');

const TEXT =
  'Guide: qortal://WEBSITE/WrenNodeGuide, and the forum post https://example.com/post?id=7. Thanks';

describe('LinkedText, in a comment', () => {
  it('keeps the whole text in one paragraph, its links inline', () => {
    render(<CommentText text={TEXT} />);
    const p = screen.getByText(
      (_, el) => el?.tagName === 'P' && el.textContent?.includes('Guide:') === true
    );
    // Nothing added to the words: selecting and copying the text gives what was written.
    expect(p.textContent).toBe(TEXT);
    // No button row under the text any more: the links are in it.
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('opens a qortal:// link in a new Hub tab', async () => {
    const user = userEvent.setup();
    mockQortalRequest('OPEN_NEW_TAB', true);
    render(<CommentText text={TEXT} />);
    const link = screen.getByRole('link', { name: /qortal:\/\/WEBSITE\/WrenNodeGuide/ });
    expect(link).toHaveAccessibleName('qortal://WEBSITE/WrenNodeGuide (opens in a new tab)');
    await user.click(link);
    expect(qortalCallsFor('OPEN_NEW_TAB')).toEqual([
      { action: 'OPEN_NEW_TAB', qortalLink: 'qortal://WEBSITE/WrenNodeGuide' },
    ]);
  });

  it('copies a web link, and says where to paste it', async () => {
    const user = userEvent.setup();
    render(<CommentText text={TEXT} />);
    const link = screen.getByRole('link', { name: /example\.com/ });
    expect(link).toHaveAccessibleName('https://example.com/post?id=7 (copies the link)');
    await user.click(link);
    expect(await navigator.clipboard.readText()).toBe('https://example.com/post?id=7');
    await waitFor(() => expect(said()).toBe('Copied: paste it in your browser.'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Copied: paste it in your browser');
    expect(qortalCallsFor('OPEN_NEW_TAB')).toEqual([]);
  });

  it('copies a qortal:// link Hub can’t open, and says so', async () => {
    const user = userEvent.setup();
    mockQortalRequest('OPEN_NEW_TAB', () => {
      throw new Error('Unsupported link');
    });
    render(<CommentText text="Join qortal://use-group/action-join/groupid-694 please" />);
    await user.click(screen.getByRole('link', { name: /use-group/ }));
    expect(await navigator.clipboard.readText()).toBe(
      'qortal://use-group/action-join/groupid-694'
    );
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Hub can’t open this link here. Copied instead.'
      )
    );
  });

  it('gives a www. link an https address, and copies it as written', async () => {
    const user = userEvent.setup();
    render(<CommentText text="see www.qortal.org." />);
    const link = screen.getByRole('link', { name: /www\.qortal\.org/ });
    expect(link).toHaveAttribute('href', 'https://www.qortal.org');
    await user.click(link);
    expect(await navigator.clipboard.readText()).toBe('www.qortal.org');
  });
});
