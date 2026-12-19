/**
 * Side by side when there is room: as many columns as fit, each at least `min` px wide;
 * one column (a plain list) when there isn't. The comfortable column (PageBody) always has
 * room for one, so only Full window on a wide screen shows columns, and phones never do.
 * `cards`: never more columns than that many cards, even where the row is spanned by a
 * title (a Section's), so no column stands empty beside them; with `max`, the grid grows
 * no wider than that many cards of `max` px (a lone card keeps a card's width).
 */
export function flowColumns(min: number, { cards, max }: { cards?: number; max?: number } = {}) {
  const n = cards && cards > 0 ? cards : 0;
  const least = n
    ? `max(min(100%, ${min}px), calc((100% - ${(n - 1) * PANEL_CARD_GAP}px) / ${n}))`
    : `min(100%, ${min}px)`;
  return {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fill, minmax(${least}, 1fr))`,
    ...(n && max ? { maxWidth: n * max + (n - 1) * PANEL_CARD_GAP } : null),
    alignItems: 'start',
    // Taller than its rows (stretched by what holds it): the rows stay on top.
    alignContent: 'start',
    '& > *': { minWidth: 0 },
  } as const;
}

/** How narrow a decision or nomination card may get beside another (its three answer columns). */
export const CARD_COLUMN = 640;
/** How narrow a page's section may get beside another: Home's and Settings' sections, History's months. */
export const SECTION_COLUMN = 560;

/** The widest a card grows in a panel that shares its row (panelFlex), or a month of History. */
export const CARD_MAX = 960;
/** The gap between a panel's cards (Section with an accent). */
const PANEL_CARD_GAP = 10;
/** A panel's padding and edges around its cards (Section with an accent, from sm up). */
const PANEL_EDGES = 28;
/** The gap between panels in a row, and between rows (sm up). */
const PANEL_GAP = 20;
const PANEL_FLOW = 'panel-flow';

/**
 * Cards of different heights in up to `cards` columns at least `min` px wide, each column
 * filled from the top, so a short card leaves no hole beside a tall one (crowetic,
 * 2026-12-19); none wider than `max`. Reading order runs down a column, then the next. Only
 * for cards that don't open in place: a card that grows can move the ones after it to the
 * next column.
 */
export function stackColumns(min: number, { cards, max }: { cards: number; max: number }) {
  const n = Math.max(1, cards);
  return {
    columnWidth: `${min}px`,
    columnCount: n,
    columnGap: `${STACK_GAP}px`,
    maxWidth: n * max + (n - 1) * STACK_GAP,
    '& > *': { breakInside: 'avoid' },
    '& > :not(:last-child)': { marginBottom: `${STACK_GAP}px` },
  } as const;
}
/** Between stacked cards, down a column and across. */
const STACK_GAP = 12;

/**
 * Panels side by side, each sized by panelFlex (Decisions' sections), in DOM order: a row
 * ends where the next panel doesn't fit. Each panel is as tall as its own cards, as cards in
 * a grid are: a card's comments open in place, and a panel stretched to a long open thread
 * beside it would stand as an empty frame.
 */
export const panelRow = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-start',
  gap: { xs: 2, sm: `${PANEL_GAP}px` },
  containerType: 'inline-size',
  containerName: PANEL_FLOW,
} as const;

/**
 * A section panel in a panelRow (Decisions' kinds): as wide as its cards side by side,
 * or the row when that is narrower, and growing by its share of the row's spare room. So
 * in Full window small sections share a row instead of each taking a band of the page
 * (crowetic, 2026-12-19: "the full width setting … is still super wonky"); in the
 * comfortable column, where two never fit, each still takes the row. Where two fit, one
 * left alone at the end of a row grows no wider than its cards may (CARD_MAX each).
 */
export function panelFlex(cards: number) {
  const n = Math.max(1, cards);
  const width = (card: number) => n * card + (n - 1) * PANEL_CARD_GAP + PANEL_EDGES;
  return {
    flex: `${n} 1 min(100%, ${width(CARD_COLUMN)}px)`,
    minWidth: 0,
    [`@container ${PANEL_FLOW} (min-width: ${2 * (CARD_COLUMN + PANEL_EDGES) + PANEL_GAP}px)`]: {
      maxWidth: width(CARD_MAX),
    },
  } as const;
}

/**
 * Where Full window applies: any frame but a phone held sideways (under 500 px tall,
 * utils/hubFrame.ts → SHORT_FRAME_MEDIA), which keeps its layout. Under 600 px wide the
 * page already spans the screen.
 */
export const FULL_WINDOW_MEDIA = '@media (min-height: 501px)';

/**
 * Home's two columns in Full window (pages/home/HomeColumns.tsx): from this window width the
 * side column (320–460 px) leaves the main one at least 660 px, the comfortable column's
 * width, beside the 220 px rail.
 */
export const HOME_COLUMNS_QUERY = '(min-width: 1260px) and (min-height: 501px)';
