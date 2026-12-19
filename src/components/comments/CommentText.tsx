/**
 * A comment's text: plain text only (never HTML or markdown; React escapes
 * it), line breaks kept, and its links live where they are written
 * (LinkedText): a `qortal://` link opens in a new Hub tab, a web link is
 * copied. A long one shows its first six lines with "Read more", but
 * only when that hides at least three lines at the width it has now:
 * measured, so the button never opens a text that is already all shown.
 * "Show less" brings the comment's start back on screen when it was
 * scrolled past while reading the whole text (Simon, 2026-12-17: it
 * "sometimes shows yet there is nothing new to reveal", and did not work
 * well once the text was open).
 */
import { useId, useState } from 'react';
import { flushSync } from 'react-dom';
import { Box, Button, Typography } from '@mui/material';
import { useLineCount } from '../../hooks/useLineCount';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { LinkedText } from '../common/LinkedText';

/** Lines a long comment shows before "Read more". */
const FOLDED_LINES = 6;
/** Fold only when this many lines or more go behind the button (it takes about two itself). */
const MIN_HIDDEN_LINES = 3;

export function CommentText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const id = useId();
  const reduced = useReducedMotion();
  const long = useLineCount(node, text) >= FOLDED_LINES + MIN_HIDDEN_LINES;

  const toggle = () => {
    if (!open) {
      setOpen(true);
      return;
    }
    // Folded now, so the page below is where it will stay.
    flushSync(() => setOpen(false));
    if (node) backOnScreen(node, reduced);
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, minWidth: 0 }}>
      <Typography
        ref={setNode}
        id={id}
        component="p"
        sx={{
          m: 0,
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          // Lines that still read well where the card is wide (Full window).
          maxWidth: '90ch',
          ...(long && !open
            ? {
                display: '-webkit-box',
                WebkitLineClamp: FOLDED_LINES,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }
            : {}),
        }}
      >
        <LinkedText text={text} />
      </Typography>
      {long ? (
        <Button
          size="small"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={id}
          sx={{ alignSelf: 'flex-start', minHeight: 44 }}
        >
          {open ? 'Show less' : 'Read more'}
        </Button>
      ) : null}
    </Box>
  );
}

/**
 * After "Show less": when the comment now starts above the screen, scroll
 * back to its start, just under the sticky header (html's
 * scroll-padding-top, index.css). A comment on screen stays where it is.
 */
function backOnScreen(textNode: HTMLElement, reduced: boolean): void {
  const comment = textNode.closest<HTMLElement>('[data-comment]') ?? textNode;
  const visibleTop = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  if (comment.getBoundingClientRect().top >= visibleTop) return;
  comment.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
}
