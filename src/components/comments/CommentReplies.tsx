/**
 * The replies under a comment, set apart so they read as answers to it:
 * indented past its avatar (a little on phones), on a light tint, with an
 * accent rail down the side. A reply's own replies are a list like it (rail,
 * no second tint), inside that reply (CommentTree), down to NEST_LEVELS; past
 * that (`flat`) they
 * follow it without indent, each quoting what it answers (CommentItem's
 * ReplyQuote). The reply being written goes in `ReplyComposerBox`, right
 * under the comment it answers: lined up with the replies under a top-level
 * comment, or within a reply.
 */
import type { ReactNode } from 'react';
import { Box } from '@mui/material';
import { accentWash } from '../../hub-theme';

/** Past the parent's 28 px avatar and its gap, so replies hang from its text. */
const INDENT = { xs: 0.5, sm: 4.75 };
/** Under a reply: past its 24 px avatar. */
const NESTED_INDENT = { xs: 0.5, sm: 4 };

export function CommentReplies({
  name,
  children,
  id,
  level = 1,
  flat = false,
}: {
  name: string;
  children: ReactNode;
  id?: string;
  /** 1: under a top-level comment; 2 and on: under a reply. */
  level?: number;
  /** Past the levels shown indented: under the reply, without indent. */
  flat?: boolean;
}) {
  return (
    <Box
      component="ul"
      id={id}
      aria-label={`Replies to ${name}`}
      sx={(theme) => ({
        listStyle: 'none',
        m: 0,
        mt: 1,
        p: 0,
        ...(flat
          ? { '& > li': { borderTop: 1, borderColor: 'divider' } }
          : {
              ml: level > 1 ? NESTED_INDENT : INDENT,
              pl: { xs: 1.25, sm: 1.75 },
              // Inside a reply, the list it is in already keeps the right edge.
              pr: level > 1 ? 0 : { xs: 0.75, sm: 1.25 },
              borderLeft: 3,
              borderColor: accentWash(theme, 0.55),
              // One tint, under a top-level comment: stacked, they would dim the text.
              bgcolor: level > 1 ? 'transparent' : accentWash(theme, 0.05),
              borderRadius: `0 ${theme.shape.borderRadius}px ${theme.shape.borderRadius}px 0`,
              '& > li + li': { borderTop: 1, borderColor: 'divider' },
            }),
      })}
    >
      {children}
    </Box>
  );
}

export function ReplyComposerBox({
  children,
  nested = false,
}: {
  children: ReactNode;
  /** Under a reply, already among the replies: no indent of its own. */
  nested?: boolean;
}) {
  return (
    <Box sx={nested ? { pt: 1 } : { ml: INDENT, pl: { xs: 1.25, sm: 1.75 }, pt: 1 }}>
      {children}
    </Box>
  );
}
