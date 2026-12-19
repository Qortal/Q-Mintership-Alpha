/**
 * Under a comment that has answers: "2 replies", which lists them (who, when,
 * how each begins) and goes to the one picked (commentNav.ts), wherever it is
 * in the list. A menu on wider layouts and a bottom sheet on phones, as the
 * comment's More actions.
 */
import { useId, useState } from 'react';
import {
  Box,
  Button,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  Menu,
  MenuItem,
  Typography,
} from '@mui/material';
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined';
import CloseIcon from '@mui/icons-material/Close';
import { excerptOf, type CommentView } from '../../data/commentThread';
import { usePhoneLayout } from '../../hooks/usePhoneLayout';
import { formatDateTime, formatRelative, plural } from '../../utils/format';
import { ExpandChevron } from '../common/ExpandChevron';
import { MarkedName } from '../common/MarkedName';

function ReplyLine({ reply, now }: { reply: CommentView; now: number }) {
  const excerpt = excerptOf(reply);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0 }}>
      <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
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
          color="text.secondary"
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
    </Box>
  );
}

export function RepliesMenu({
  comment,
  replies,
  now,
  onGo,
}: {
  comment: CommentView;
  replies: readonly CommentView[];
  now: number;
  onGo: (reply: CommentView) => void;
}) {
  const phone = usePhoneLayout();
  const menuId = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [sheet, setSheet] = useState(false);
  const count = plural(replies.length, 'reply', 'replies');
  const heading = `${count} to ${comment.name}`;
  // Once the menu has let go of focus (it gives it back to this button), go.
  const go = (reply: CommentView) => {
    setAnchor(null);
    setSheet(false);
    window.setTimeout(() => onGo(reply), 0);
  };
  const open = Boolean(anchor) || sheet;
  return (
    <>
      <Button
        size="small"
        startIcon={<ForumOutlinedIcon />}
        endIcon={<ExpandChevron open={open} />}
        aria-haspopup={phone ? 'dialog' : 'menu'}
        aria-expanded={open}
        aria-controls={anchor ? menuId : undefined}
        aria-label={`${heading}: pick one to go to it`}
        onClick={(e) => (phone ? setSheet(true) : setAnchor(e.currentTarget))}
        sx={{ minHeight: 44 }}
      >
        {count}
      </Button>
      {!phone ? (
        <Menu
          id={menuId}
          container={() => document.querySelector('main')}
          anchorEl={anchor}
          open={Boolean(anchor)}
          onClose={() => setAnchor(null)}
          slotProps={{
            list: { 'aria-label': heading },
            paper: { sx: { maxWidth: 'min(440px, calc(100vw - 32px))', maxHeight: 400 } },
          }}
        >
          {replies.map((reply) => (
            <MenuItem
              key={reply.ref}
              onClick={() => go(reply)}
              sx={{ minHeight: 44, py: 1, whiteSpace: 'normal' }}
            >
              <ReplyLine reply={reply} now={now} />
            </MenuItem>
          ))}
        </Menu>
      ) : null}
      {phone && sheet ? (
        <Drawer
          anchor="bottom"
          open
          onClose={() => setSheet(false)}
          slotProps={{
            paper: {
              'aria-label': heading,
              sx: {
                borderTopLeftRadius: 12,
                borderTopRightRadius: 12,
                pb: 'var(--qp-safe-bottom)',
                maxHeight: 'calc(var(--qmp-app-height, 100dvh) - 48px)',
              },
            },
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', px: 2, pt: 1 }}>
            <Typography component="h2" sx={{ fontWeight: 700, flex: 1, overflowWrap: 'anywhere' }}>
              {count} to <MarkedName name={comment.name} />
            </Typography>
            <IconButton
              aria-label="Close"
              onClick={() => setSheet(false)}
              sx={{ width: 44, height: 44 }}
            >
              <CloseIcon />
            </IconButton>
          </Box>
          <List component="div">
            {replies.map((reply) => (
              <ListItemButton key={reply.ref} onClick={() => go(reply)} sx={{ minHeight: 52 }}>
                <ReplyLine reply={reply} now={now} />
              </ListItemButton>
            ))}
          </List>
        </Drawer>
      ) : null}
    </>
  );
}
