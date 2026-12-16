/**
 * Who answered, side by side: a column of Minter Admins per answer under
 * its count, so the answers read at a glance instead of one list under
 * another. On phones each person is a small avatar centred beside their
 * name (which wraps onto two lines), so three columns still fit and the
 * people sit close one under another. PeopleColumns draws any set of columns (a Minter Admin
 * poll's Yes, No and Neutral); AnswerColumns is a decision's Approved,
 * Rejected and (while it collects answers) Considering.
 *
 * An answer still on its way shows in its column, faded, with "confirming…"
 * (until then the one it replaces, if any, still counts in the other); a
 * rejection from an admin who had approved first says so; a Considering
 * note shows under its name. An admin who answered and then marked it
 * again shows once, under their answer, "reconsidering" (answerPeople.ts).
 * The signed-in person's own entry has a green tick beside their name (Simon, 2026-10-18: "when user already approved or
 * voted please show a green tick next to his name"). With `phoneLimit`, a phone shows that many
 * people per column ("+5 more" under the rest) and one Show all for them.
 *
 * Where the viewer can answer, a column's heading is the button for it
 * (Simon, 2026-12-15: "change the titles of each column … to be buttons
 * instead of at the bottom"): Approve, Reject and Considering on a decision,
 * each of a Minter Admin poll's answers. It keeps the column's icon, colour
 * and count; the heading itself stays for screen readers. Considering is a
 * toggle, filled while the viewer is considering, with No longer considering
 * as a small button of its own beside it (a struck-through circle).
 */
import { useId, useState, type ReactNode } from 'react';
import { Box, Button, IconButton, Tooltip, Typography } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import CheckCircleOutlineOutlinedIcon from '@mui/icons-material/CheckCircleOutlineOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import DoDisturbAltOutlinedIcon from '@mui/icons-material/DoDisturbAltOutlined';
import { PersonChip } from '../common/Person';
import { useSession } from '../../state/session';
import { visuallyHidden } from '@mui/utils';
import { usePhoneLayout } from '../../hooks/usePhoneLayout';
import { formatCount, plural } from '../../utils/format';
import { readableTone } from '../../utils/readable';

export interface AnswerPerson {
  address: string;
  /** A name the caller already has; omit to look it up. */
  name?: string | null;
  /** On its way into a block: it doesn't count yet. */
  confirming?: boolean;
  /** A rejection sent after this admin's own approval. */
  hadApproved?: boolean;
  /** An approval after their own rejection. */
  hadRejected?: boolean;
  /** Marked as considering again after this answer, which still counts (answerPeople.ts). */
  reconsidering?: boolean;
  /** A Considering note. */
  note?: string | null;
}

export type ColumnTone = 'success' | 'error' | 'neutral';

const TONE_COLOR: Record<ColumnTone, string> = {
  success: 'success.main',
  error: 'error.main',
  neutral: 'text.secondary',
};

function toneColour(theme: Theme, tone: ColumnTone): string {
  if (tone === 'success') return theme.palette.success.main;
  if (tone === 'error') return theme.palette.error.main;
  return theme.palette.text.secondary;
}

/** A column's heading as the viewer's button for that answer. */
export interface ColumnAction {
  /** What it says before the count: "Approve", "Reject", "Considering", a poll's answer. */
  text: string;
  /** Its name for screen readers, with what it is about: "Approve: Add to MINTER, bob". */
  label: string;
  onClick?: () => void;
  /** Shown but not pressable: "Approving…" while Hub's dialog is up. */
  disabled?: boolean;
  /**
   * A toggle (Considering): true while the viewer is in this column, filled,
   * and pressing takes them out of it; false while they aren't.
   */
  on?: boolean;
  /** Its own icon instead of the column's, in a tone: Reconsidering's circular arrow. */
  icon?: { node: ReactNode; tone: 'warning' | 'success' };
  /** A small button of its own beside it: No longer considering. */
  stop?: { label: string; tip: string; onClick?: () => void; disabled?: boolean };
  /** A smaller line under the text: "publishing…". */
  note?: string;
}

export type AnswerColumnKey = 'approved' | 'rejected' | 'considering';

export interface AnswerColumnsProps {
  approved: AnswerPerson[];
  rejected: AnswerPerson[];
  /** Who is considering it; null leaves the column out (a decided decision). */
  considering: AnswerPerson[] | null;
  /** Said by an empty column: "None yet" while it collects answers, "None" once decided. */
  emptyText?: string;
  /** The columns' headings: h4 under a decision card's h3 title (default), h3 on a nomination card. */
  headingLevel?: 'h3' | 'h4';
  /** On phones, at most this many people per column, with Show all for the rest. */
  phoneLimit?: number;
  /** What the columns are about, for Show all's name: "the answers on bob+builder". */
  label?: string;
  /** The viewer's buttons, in the columns' headings (a Minter Admin who can answer). */
  actions?: Partial<Record<AnswerColumnKey, ColumnAction | null>>;
}

export function AnswerColumns({
  approved,
  rejected,
  considering,
  emptyText = 'None yet',
  headingLevel,
  phoneLimit,
  label,
  actions,
}: AnswerColumnsProps) {
  return (
    <PeopleColumns
      headingLevel={headingLevel}
      phoneLimit={phoneLimit}
      label={label}
      columns={[
        {
          key: 'approved',
          title: 'Approved',
          listLabel: (n) => `Approved by ${plural(n, 'Minter Admin')}`,
          icon: <CheckCircleOutlineOutlinedIcon aria-hidden />,
          tone: 'success',
          people: approved,
          emptyText,
          action: actions?.approved,
        },
        {
          key: 'rejected',
          title: 'Rejected',
          listLabel: (n) => `Rejected by ${plural(n, 'Minter Admin')}`,
          icon: <CancelOutlinedIcon aria-hidden />,
          tone: 'error',
          people: rejected,
          emptyText,
          action: actions?.rejected,
        },
        ...(considering
          ? [
              {
                key: 'considering',
                title: 'Considering',
                listLabel: (n: number) => `Considering: ${plural(n, 'Minter Admin')}`,
                icon: <VisibilityOutlinedIcon aria-hidden />,
                tone: 'neutral' as const,
                people: considering,
                emptyText: 'Nobody',
                action: actions?.considering,
              },
            ]
          : []),
      ]}
    />
  );
}

export interface PeopleColumn {
  key: string;
  title: string;
  /** The list's name for screen readers, from the count that counts. */
  listLabel: (count: number) => string;
  icon: ReactNode;
  tone: ColumnTone;
  people: AnswerPerson[];
  /** Said when the column has nobody. */
  emptyText: string;
  /** The count in the heading, when it isn't the people who count here. */
  count?: number;
  /** The heading is the viewer's button for this answer. */
  action?: ColumnAction | null;
}

/** Columns of people side by side, each under its title and count. */
export function PeopleColumns(props: PeopleColumnsProps) {
  // Only a capped set asks for the screen size: every decision card renders columns.
  return props.phoneLimit ? <CappedColumns {...props} /> : <ColumnsGrid {...props} limit={null} />;
}

interface PeopleColumnsProps {
  columns: PeopleColumn[];
  /** The columns' headings: h4 under a card's h3 title, h3 where the card has none or in a dialog (under its h2). */
  headingLevel?: 'h3' | 'h4';
  /** On phones, at most this many people per column, with Show all for the rest. */
  phoneLimit?: number;
  /** What the columns are about, for Show all's name. */
  label?: string;
}

function CappedColumns({ phoneLimit, label, ...props }: PeopleColumnsProps) {
  const phone = usePhoneLayout();
  const [all, setAll] = useState(false);
  const id = useId();
  const long = Boolean(
    phone && phoneLimit && props.columns.some((c) => c.people.length > phoneLimit)
  );
  const words = all ? 'Show fewer' : 'Show all';
  return (
    <>
      <ColumnsGrid {...props} id={id} limit={long && !all ? (phoneLimit as number) : null} />
      {long ? (
        <Button
          size="small"
          onClick={() => setAll((v) => !v)}
          aria-expanded={all}
          aria-controls={id}
          aria-label={label ? `${words}: ${label}` : undefined}
          sx={{ alignSelf: 'flex-start', minHeight: 44, mt: -1, ml: -0.75 }}
        >
          {words}
        </Button>
      ) : null}
    </>
  );
}

function ColumnsGrid({
  columns,
  headingLevel = 'h4',
  id,
  limit,
}: Pick<PeopleColumnsProps, 'columns' | 'headingLevel'> & { id?: string; limit: number | null }) {
  // A button is taller than a heading: the others match it, so the lists start level.
  const tall = columns.some((c) => c.action);
  // A poll's four to six answers take two rows (two or three a row) where six
  // side by side would cut their words and names; four fit side by side on wide screens.
  const n = columns.length;
  const narrow = n === 4 ? 2 : Math.min(n, 3);
  const wide = n <= 4 ? n : 3;
  return (
    <Box
      id={id}
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: `repeat(${narrow}, minmax(0, 1fr))`,
          md: `repeat(${wide}, minmax(0, 1fr))`,
        },
        columnGap: { xs: 1, sm: 2 },
        rowGap: 2,
      }}
    >
      {columns.map(({ key, ...column }) => (
        <Column key={key} {...column} headingLevel={headingLevel} limit={limit} tall={tall} />
      ))}
    </Box>
  );
}

function Column({
  title,
  listLabel,
  icon,
  tone,
  people,
  emptyText,
  count,
  headingLevel,
  limit,
  action,
  tall,
}: Omit<PeopleColumn, 'key'> & {
  headingLevel: 'h3' | 'h4';
  limit: number | null;
  tall: boolean;
}) {
  const headingId = useId();
  const session = useSession();
  const me = session.status === 'ready' ? session.address : null;
  const counted = count ?? people.filter((p) => !p.confirming).length;
  const coming = people.filter((p) => p.confirming).length;
  const shown = limit === null ? people : people.slice(0, limit);
  const more = people.length - shown.length;
  return (
    <Box
      role="group"
      aria-labelledby={headingId}
      sx={{ minWidth: 0, borderTop: 3, borderColor: TONE_COLOR[tone], pt: 0.75 }}
    >
      <Typography
        component={headingLevel}
        id={headingId}
        sx={
          action
            ? visuallyHidden
            : {
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                columnGap: 0.5,
                fontWeight: 700,
                fontSize: 14,
                lineHeight: 1.4,
                '& svg': { fontSize: 18, color: TONE_COLOR[tone] },
                // Level with a button beside it: its height, and its text's inset.
                ...(tall ? { minHeight: 44, px: { xs: '7px', sm: '9px' } } : {}),
              }
        }
      >
        {icon}
        <span>{title}</span>
        <Box component="span" sx={{ color: 'text.secondary' }}>
          {/* In brackets beside buttons, as theirs are. */}
          {tall && !action ? `(${counted})` : counted}
        </Box>
        {coming ? (
          <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>
            (+{coming} confirming)
          </Box>
        ) : null}
      </Typography>
      {action ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          <Box sx={{ flex: '1 1 6.5rem', minWidth: 0, display: 'flex' }}>
            <ColumnButton action={action} icon={icon} tone={tone} count={counted} coming={coming} />
          </Box>
          {action.stop ? <StopButton stop={action.stop} /> : null}
        </Box>
      ) : null}
      {people.length ? (
        <>
          <Box
            component="ul"
            aria-label={listLabel(counted)}
            sx={{
              listStyle: 'none',
              m: 0,
              mt: 0.5,
              p: 0,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {shown.map((p) => (
              <Box
                component="li"
                key={`${p.address}${p.confirming ? ':confirming' : ''}`}
                sx={{ minWidth: 0, opacity: p.confirming ? 0.7 : 1 }}
              >
                <PersonChip
                  address={p.address}
                  name={p.name}
                  size={28}
                  compactOnPhone
                  secondary={personNote(p)}
                  mark={p.address === me ? <YouTick /> : null}
                />
              </Box>
            ))}
          </Box>
          {more ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              +{formatCount(more)} more
            </Typography>
          ) : null}
        </>
      ) : (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {emptyText}
        </Typography>
      )}
    </Box>
  );
}

/**
 * The heading as a button: the column's icon, the action and the count, in
 * the column's colour. Its name for screen readers is the action's label
 * (and its note). The count and the note show in brackets, as "Comments (3)"
 * does: the words it shows are then its name's (WCAG 2.5.3, label in name),
 * and the heading and the list say the count.
 */
function ColumnButton({
  action,
  icon,
  tone,
  count,
  coming,
}: {
  action: ColumnAction;
  icon: ReactNode;
  tone: ColumnTone;
  count: number;
  coming: number;
}) {
  // The grey of a count is too faint on a filled button.
  const quiet = action.on ? 'text.primary' : 'text.secondary';
  return (
    <Button
      variant="outlined"
      color="inherit"
      fullWidth
      onClick={action.onClick}
      disabled={action.disabled}
      aria-pressed={action.on}
      aria-label={action.note ? `${action.label} (${action.note})` : action.label}
      sx={(theme) => {
        const c = toneColour(theme, tone);
        return {
          minHeight: 44,
          px: { xs: 0.75, sm: 1 },
          py: 0.5,
          justifyContent: 'flex-start',
          textAlign: 'left',
          fontWeight: 700,
          fontSize: { xs: 13, sm: 14 },
          lineHeight: 1.4,
          // Three columns on a phone: a long word breaks at a hyphen, not anywhere.
          hyphens: 'auto',
          borderColor: alpha(c, action.on ? 0.9 : 0.5),
          bgcolor: alpha(c, action.on ? 0.22 : 0.08),
          '&:hover': { borderColor: c, bgcolor: alpha(c, action.on ? 0.3 : 0.16) },
          '& svg': {
            fontSize: 18,
            color: action.icon ? readableTone(theme, action.icon.tone) : c,
          },
          // On phones the colour says which column it is: the words get the room.
          '& .qmp-column-icon': { display: { xs: 'none', sm: 'flex' } },
        };
      }}
    >
      {/* The icon stays at the start; a long answer wraps beside it. */}
      <Box
        component="span"
        sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, minWidth: 0 }}
      >
        <Box component="span" className="qmp-column-icon" sx={{ flexShrink: 0, mt: '1px' }}>
          {action.icon?.node ?? icon}
        </Box>
        <Box
          component="span"
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            columnGap: 0.5,
            minWidth: 0,
          }}
        >
          <Box component="span" sx={{ overflowWrap: 'break-word', minWidth: 0, maxWidth: '100%' }}>
            {action.text}
          </Box>
          {/* Its own line on phones, so the buttons in a row are the same height. */}
          <Box component="span" sx={{ color: quiet, flexBasis: { xs: '100%', sm: 'auto' } }}>
            ({count})
          </Box>
          {coming ? (
            <Box component="span" sx={{ color: quiet, fontWeight: 400 }}>
              (+{coming} confirming)
            </Box>
          ) : null}
          {action.note ? (
            <Box
              component="span"
              sx={{ flexBasis: '100%', fontSize: 12, fontWeight: 400, color: quiet }}
            >
              ({action.note})
            </Box>
          ) : null}
        </Box>
      </Box>
    </Button>
  );
}

/**
 * No longer considering, beside the filled Considering: a struck-through
 * circle in red, named for screen readers, its words on hover and focus.
 */
function StopButton({ stop }: { stop: NonNullable<ColumnAction['stop']> }) {
  const button = (
    <IconButton
      onClick={stop.onClick}
      disabled={stop.disabled}
      aria-label={stop.label}
      sx={(theme) => ({
        width: 44,
        height: 44,
        flexShrink: 0,
        borderRadius: 1,
        border: 1,
        borderColor: alpha(theme.palette.error.main, 0.5),
        color: readableTone(theme, 'error'),
        '& svg': { fontSize: 20 },
      })}
    >
      <DoDisturbAltOutlinedIcon aria-hidden />
    </IconButton>
  );
  // A disabled button gets no pointer events: the tip needs a wrapper then.
  return (
    <Tooltip title={stop.tip}>
      {stop.disabled ? <span style={{ display: 'inline-flex' }}>{button}</span> : button}
    </Tooltip>
  );
}

/** Beside the viewer's own name: they have answered. */
function YouTick() {
  return (
    <>
      <CheckCircleIcon aria-hidden sx={{ fontSize: 16, color: 'success.main', flexShrink: 0 }} />
      <Box component="span" sx={visuallyHidden}>
        (you answered)
      </Box>
    </>
  );
}

function personNote(p: AnswerPerson): ReactNode {
  const parts: string[] = [];
  if (p.confirming) parts.push('confirming…');
  if (p.hadApproved) parts.push('approved first');
  if (p.hadRejected) parts.push('rejected first');
  if (p.reconsidering) parts.push('reconsidering');
  if (!parts.length && !p.note) return undefined;
  return (
    <>
      {/* A side note under the name, smaller than the name (Simon, 2026-10-17). It
          wraps as the name does: "reconsidering" is wider than a phone's column. */}
      {parts.length ? (
        <Box
          component="span"
          sx={{ display: 'block', fontSize: 12, lineHeight: 1.4, overflowWrap: 'anywhere' }}
        >
          {parts.join(' · ')}
        </Box>
      ) : null}
      {p.note ? (
        <Box
          component="span"
          sx={{ display: 'block', overflowWrap: 'anywhere', fontStyle: 'italic' }}
        >
          “{p.note}”
        </Box>
      ) : null}
    </>
  );
}
