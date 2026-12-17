/**
 * A comment's "Read more" (Simon, 2026-12-17: it "sometimes shows yet there
 * is nothing new to reveal", and did not work well once the text was open).
 * jsdom has no layout, so the text's full height, its line height, where the
 * comment sits and the header's room are set here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommentText } from './CommentText';

const LINE = 24;
const HEADER_ROOM = 64;
let textHeight = 0;
let commentTop = 0;
const scrollIntoView = vi.fn();

beforeEach(() => {
  textHeight = 0;
  commentTop = 100;
  scrollIntoView.mockClear();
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
        if (key === 'scrollPaddingTop') return `${HEADER_ROOM}px`;
        const value = target[key as keyof CSSStyleDeclaration];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element
  ) {
    const top = this.hasAttribute('data-comment') ? commentTop : 0;
    return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top } as DOMRect;
  });
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: scrollIntoView,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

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

  it('Show less goes back to the start of a comment that was scrolled past', async () => {
    const user = userEvent.setup();
    renderComment(LONG, 30);
    await user.click(screen.getByRole('button', { name: 'Read more' }));
    commentTop = -500;
    await user.click(screen.getByRole('button', { name: 'Show less' }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toHaveAttribute('data-comment', 'qmp-comment-test-1');
    expect(scrollIntoView.mock.calls[0][0]).toMatchObject({ block: 'start' });
  });

  it('Show less leaves the page where it is while the comment starts on screen', async () => {
    const user = userEvent.setup();
    renderComment(LONG, 30);
    await user.click(screen.getByRole('button', { name: 'Read more' }));
    // Under the header's room: its start is hidden behind the header.
    commentTop = HEADER_ROOM - 10;
    await user.click(screen.getByRole('button', { name: 'Show less' }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    scrollIntoView.mockClear();
    commentTop = HEADER_ROOM + 20;
    await user.click(screen.getByRole('button', { name: 'Read more' }));
    await user.click(screen.getByRole('button', { name: 'Show less' }));
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
