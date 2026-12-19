import type { ComponentProps } from 'react';
import { useAtomValue } from 'jotai';
import { styled } from '@mui/material/styles';
import { pageWidthAtom } from '../../state/settings';
import { FULL_WINDOW_MEDIA } from './flowColumns';

const Column = styled('div', {
  shouldForwardProp: (prop) =>
    prop !== '$maxWidth' && prop !== '$full' && prop !== '$columns' && prop !== '$fullMax',
})<{ $maxWidth?: number; $full?: boolean; $columns?: number; $fullMax?: number }>(
  ({ theme, $maxWidth = 760, $full = false, $columns, $fullMax }) => ({
    width: '100%',
    maxWidth: $maxWidth,
    ...($full ? { [FULL_WINDOW_MEDIA]: { maxWidth: $fullMax ?? 'none' } } : null),
    margin: '0 auto',
    padding: theme.spacing(2),
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2.5),
    // Columns filled top to bottom, each block whole: no holes beside a short one.
    ...($columns
      ? {
          display: 'block',
          columnWidth: $columns,
          columnGap: theme.spacing(3),
          '& > *': { breakInside: 'avoid' },
          '& > :not(:last-child)': { marginBottom: theme.spacing(2.5) },
        }
      : null),
    [theme.breakpoints.down('sm')]: {
      padding: theme.spacing(1.5),
      gap: theme.spacing(2),
      ...($columns ? { '& > :not(:last-child)': { marginBottom: theme.spacing(2) } } : null),
    },
  })
);

/**
 * How wide the pages whose cards carry long text and columns may grow on a
 * desktop or in Hub: Decisions, Nominations (and a decision's, a
 * nomination's or a poll's own page) and Activity.
 */
export const WIDE_PAGE = 960;

/**
 * A page about one thing (a decision, a nomination, a poll, a comment, a transaction) in
 * Full window: wider than the comfortable column, but its one card never stretches across
 * a big screen, where its answer columns and comments would sit far apart.
 */
export const ITEM_PAGE = 1280;

/**
 * Pages of facts, tables and charts in Full window (the Explorer, Minter Admin activity):
 * room for their grids and charts, while a table's row can still be read across.
 */
export const DATA_PAGE = 1680;

/**
 * Home in Full window: its main column and the one beside it. On a 4K screen at 100 % or an
 * ultrawide it stops here and centres, so the hero's aside stays near its text and a card of
 * steps isn't mostly empty (crowetic, 2026-12-19); up to a 2560 px window it spans it.
 */
export const HOME_PAGE = 2400;

/** A form's width, in Full window too: a field across a 4K screen is no easier to fill in. */
const FORM_PAGE = 680;

type PageBodyProps = Omit<ComponentProps<typeof Column>, '$full'> & {
  /** A form (Propose, Ask the Minter Admins, Propose nomination): 680 px, whatever Page width says. */
  $form?: boolean;
};

/**
 * The content column under a PageHeader: centred, 760 px for lists, wider
 * when asked (WIDE_PAGE). With Page width set to Full window (Settings →
 * Appearance) it spans the window, up to `$fullMax` when given (ITEM_PAGE,
 * DATA_PAGE, HOME_PAGE), forms and a phone held sideways aside (FULL_WINDOW_MEDIA).
 * `$columns`: its blocks in columns at least that wide, when two fit (Settings).
 * Its blocks fade in and rise 4 px as they arrive: the page as it opens, and
 * data as it replaces a skeleton (index.css → .qmp-reveal; its padding holds
 * the rise, so the page never grows a scrollbar for it).
 */
export function PageBody({ className, $form = false, $maxWidth, ...rest }: PageBodyProps) {
  const full = useAtomValue(pageWidthAtom) === 'full' && !$form;
  return (
    <Column
      className={className ? `qmp-reveal ${className}` : 'qmp-reveal'}
      $maxWidth={$form ? FORM_PAGE : $maxWidth}
      $full={full}
      {...rest}
    />
  );
}
