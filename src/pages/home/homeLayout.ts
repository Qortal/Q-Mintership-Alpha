/**
 * Home's two columns in Full window on a wide screen (HomeColumns.tsx): whether Home has
 * them, its blocks, and the side column's container name.
 */
import type { ReactNode } from 'react';
import { useMediaQuery } from '@mui/material';
import { useAtomValue } from 'jotai';
import { HOME_COLUMNS_QUERY } from '../../components/layout/flowColumns';
import { pageWidthAtom } from '../../state/settings';

/** One block of Home: a section, or a few that belong together. */
export interface HomePart {
  key: string;
  /** In the side column when Home has two. */
  side?: boolean;
  node: ReactNode;
}

/** The side column's container name, for what lays itself out by its width (LiveStats). */
export const HOME_SIDE = 'home-side';

/** Styles for a block in the side column, 560 px or narrower. */
export const IN_HOME_SIDE = `@container ${HOME_SIDE} (max-width: 560px)`;

/** Two columns: Full window, in a window at least 1,260 px wide (flowColumns.ts). */
export function useHomeColumns(): boolean {
  const full = useAtomValue(pageWidthAtom) === 'full';
  const wide = useMediaQuery(HOME_COLUMNS_QUERY, { noSsr: true });
  return full && wide;
}
