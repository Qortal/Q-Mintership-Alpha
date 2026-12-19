/**
 * Above a list of comments: how many are new since the viewer last opened
 * them, with Next new to go through them one by one, and the order (Minter
 * Admins, 2026-12-19: "Sort by newest replies or highlight them", "Date and
 * time order would be great, even if the replies are to older messages"):
 * Threads (the one with the latest comment or reply first), Newest or Oldest
 * (every comment and reply by its own time).
 */
import { Box, Button, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import type { CommentOrder } from '../../data/commentThread';
import { formatCount } from '../../utils/format';

const ORDER_LABEL: Record<CommentOrder, { text: string; spoken: string }> = {
  activity: { text: 'Threads', spoken: 'Threads, latest activity first' },
  newest: { text: 'Newest', spoken: 'Newest first, every comment and reply' },
  oldest: { text: 'Oldest', spoken: 'Oldest first, every comment and reply' },
};

export function CommentsToolbar({
  order,
  onOrder,
  newCount,
  newAt,
  onNextNew,
}: {
  order: CommentOrder;
  onOrder: (order: CommentOrder) => void;
  /** Comments new since the viewer last opened these. */
  newCount: number;
  /** Which new one Next new last went to (0-based), or -1. */
  newAt: number;
  onNextNew: () => void;
}) {
  const next = newAt + 1 < newCount ? newAt + 2 : 1;
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: 1.5,
        rowGap: 1,
        minWidth: 0,
      }}
    >
      {newCount > 0 ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1 }}>
          <Typography
            variant="body2"
            sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontWeight: 600 }}
          >
            <Box
              component="span"
              aria-hidden
              sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main' }}
            />
            {formatCount(newCount)} new since you last looked
          </Typography>
          <Button
            size="small"
            onClick={onNextNew}
            endIcon={<KeyboardArrowDownIcon />}
            aria-label={`Next new comment, ${next} of ${formatCount(newCount)}`}
            sx={{ minHeight: 44 }}
          >
            Next new
          </Button>
        </Box>
      ) : (
        <span />
      )}
      <ToggleButtonGroup
        exclusive
        size="small"
        value={order}
        onChange={(_, value: CommentOrder | null) => {
          if (value) onOrder(value);
        }}
        aria-label="Order of the comments"
        sx={{ ml: 'auto' }}
      >
        {(Object.keys(ORDER_LABEL) as CommentOrder[]).map((value) => (
          <ToggleButton
            key={value}
            value={value}
            aria-label={ORDER_LABEL[value].spoken}
            sx={{ minHeight: 44, px: 1.5, textTransform: 'none', fontWeight: 600 }}
          >
            {ORDER_LABEL[value].text}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
}
