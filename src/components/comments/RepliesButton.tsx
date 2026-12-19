/**
 * "N replies" under a comment that has answers. It opens and closes in
 * place, never as a menu (Simon, 2026-12-19: "hide or expand the replies not
 * show them as popup"): in a thread it hides or shows the comment's branch
 * (CommentTree, replyFolds.ts); in a list by time, where the replies are
 * elsewhere, it shows them right under the comment as short lines (who,
 * when, how each begins), each going to the full reply (commentNav.ts).
 */
import { Box, Button, ButtonBase, Typography } from '@mui/material';
import { visuallyHidden } from '@mui/utils';
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined';
import { excerptOf, type CommentView } from '../../data/commentThread';
import { accentWash } from '../../hub-theme';
import { formatCount, formatDateTime, formatRelative, plural } from '../../utils/format';
import { ExpandChevron } from '../common/ExpandChevron';
import { MarkedName } from '../common/MarkedName';

export function RepliesButton({
  name,
  count,
  open,
  onToggle,
  controls,
  newCount = 0,
}: {
  /** Whose comment it is under. */
  name: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  /** The id of what it shows. */
  controls: string;
  /** New replies among them, said while they are hidden. */
  newCount?: number;
}) {
  const text = plural(count, 'reply', 'replies');
  const fresh = !open && newCount > 0 ? `${formatCount(newCount)} new` : '';
  return (
    <Button
      size="small"
      startIcon={<ForumOutlinedIcon />}
      endIcon={<ExpandChevron open={open} />}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      aria-label={`${text} to ${name}${fresh ? `, ${fresh}` : ''}`}
      onClick={onToggle}
      sx={{ minHeight: 44 }}
    >
      {text}
      {fresh ? ` · ${fresh}` : ''}
    </Button>
  );
}

function ReplyLine({ reply, now }: { reply: CommentView; now: number }) {
  const excerpt = excerptOf(reply);
  return (
    <>
      <Typography
        variant="body2"
        component="span"
        sx={{ fontWeight: 600, color: 'text.primary', overflowWrap: 'anywhere' }}
      >
        <MarkedName name={reply.name} />
        <Box
          component="span"
          sx={{ color: 'text.secondary', fontWeight: 400 }}
          title={formatDateTime(reply.postedAt)}
        >
          {` · ${formatRelative(reply.postedAt, now)}`}
        </Box>
      </Typography>
      {excerpt ? (
        <Typography
          variant="body2"
          component="span"
          sx={{
            overflowWrap: 'anywhere',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {excerpt}
        </Typography>
      ) : null}
    </>
  );
}

/** The replies to a comment as short lines under it; each goes to the full reply. */
export function ReplyLinks({
  id,
  name,
  replies,
  now,
  onGo,
}: {
  id: string;
  name: string;
  replies: readonly CommentView[];
  now: number;
  onGo: (reply: CommentView) => void;
}) {
  return (
    <Box
      component="ul"
      id={id}
      aria-label={`Replies to ${name}`}
      sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}
    >
      {replies.map((reply) => (
        <li key={reply.ref}>
          <ButtonBase
            onClick={() => onGo(reply)}
            sx={(theme) => ({
              width: '100%',
              minHeight: 44,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              justifyContent: 'center',
              textAlign: 'left',
              px: 1.25,
              py: 0.5,
              borderLeft: 3,
              borderColor: accentWash(theme, 0.55),
              borderRadius: `0 ${theme.shape.borderRadius}px ${theme.shape.borderRadius}px 0`,
              color: 'text.secondary',
              '&:hover': { bgcolor: accentWash(theme, 0.08) },
              '&.Mui-focusVisible': {
                outline: `2px solid ${theme.palette.primary.main}`,
                outlineOffset: 2,
              },
            })}
          >
            <ReplyLine reply={reply} now={now} />
            <Box component="span" sx={visuallyHidden}>
              (go to this reply)
            </Box>
          </ButtonBase>
        </li>
      ))}
    </Box>
  );
}
