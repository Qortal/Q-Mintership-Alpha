/**
 * A comment's text: plain text only (never HTML or markdown; React escapes
 * it), line breaks kept, and its `qortal://` links as buttons that open in
 * a new Hub tab. A long one shows its first six lines with "Read more", but
 * only when that hides at least three lines at the width it has now:
 * measured, so the button never opens a text that is already all shown
 * (Simon, 2026-12-17: it "sometimes shows yet there is nothing new to
 * reveal").
 */
import { useId, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { commentLinks } from '../../data/commentRecords';
import { useLineCount } from '../../hooks/useLineCount';
import { QortalLinks } from '../common/QortalLinks';

/** Lines a long comment shows before "Read more". */
const FOLDED_LINES = 6;
/** Fold only when this many lines or more go behind the button (it takes about two itself). */
const MIN_HIDDEN_LINES = 3;

export function CommentText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const id = useId();
  const long = useLineCount(node, text) >= FOLDED_LINES + MIN_HIDDEN_LINES;
  const links = commentLinks(text);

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
        {text}
      </Typography>
      {long ? (
        <Button
          size="small"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={id}
          sx={{ alignSelf: 'flex-start', minHeight: 44 }}
        >
          {open ? 'Show less' : 'Read more'}
        </Button>
      ) : null}
      <QortalLinks links={links} />
    </Box>
  );
}

