/**
 * A comment's "Read more" (Simon, 2026-12-17: it "sometimes shows yet there
 * is nothing new to reveal"). jsdom has no layout, so the text's full height
 * and its line height are set here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommentText } from './CommentText';

const LINE = 24;
let textHeight = 0;

beforeEach(() => {
  textHeight = 0;
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return this.tagName === 'P' ? textHeight : 0;
  });
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const style = computed(el, pseudo);
    return new Proxy(style, {
      get(target, key) {
        if (key === 'lineHeight') return `${LINE}px`;
        const value = target[key as keyof CSSStyleDeclaration];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  });
});

afterEach(() => vi.restoreAllMocks());

function renderComment(text: string, lines: number) {
  textHeight = lines * LINE;
  return render(
    <ul>
      <li data-comment="qmp-comment-test-1">
        <CommentText text={text} />
      </li>
    </ul>
  );
}

const LONG = 'Long enough for the old 420-character rule to fold it. '.repeat(10);

describe('CommentText', () => {
  it('shows a text whole, with no Read more, when it fits on the screen in a few lines', () => {
    // Over 420 characters, the old rule's limit, but eight lines at this width.
    renderComment(LONG, 8);
    expect(screen.getByText(LONG.trim())).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Read more' })).not.toBeInTheDocument();
  });

  it('folds a text that takes nine lines or more, and Read more and Show less open and fold it', async () => {
    const user = userEvent.setup();
    renderComment('Short words.\n'.repeat(3), 9);
    const more = screen.getByRole('button', { name: 'Read more' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);
    const less = screen.getByRole('button', { name: 'Show less' });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    await user.click(less);
    expect(screen.getByRole('button', { name: 'Read more' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

});
