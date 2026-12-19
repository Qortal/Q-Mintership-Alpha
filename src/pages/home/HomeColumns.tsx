/**
 * Home in Full window on a wide screen (crowetic, 2026-12-19: "the full width setting on
 * Q-Mintership is still super wonky"): two columns, each a stack, so a short section never
 * leaves a hole beside a tall one and the page reads down each column. The main column has
 * what is about you and waits for you (the hero, decisions waiting for your answer, your
 * nominations); the side column what you check or look up (your minting, your activity,
 * nominations you could support, links). Narrower, or in the comfortable column, Home is
 * one column in its usual order.
 */
import { Fragment } from 'react';
import { Box } from '@mui/material';
import { HOME_SIDE, type HomePart } from './homeLayout';

/** The side column: under a third of the page, 320 to 460 px. */
const SIDE_COLUMN = 'clamp(320px, 28%, 460px)';

const STACK = { display: 'flex', flexDirection: 'column', gap: 2.5, minWidth: 0 } as const;

function list(parts: HomePart[]) {
  return parts.map((p) => <Fragment key={p.key}>{p.node}</Fragment>);
}

/**
 * Home's blocks, as one list or in the two columns. Each column's blocks rise in as the
 * page's do (index.css → .qmp-reveal); the columns themselves stay still (.qmp-columns).
 */
export function HomeParts({ parts, columns }: { parts: HomePart[]; columns: boolean }) {
  if (!columns) return <>{list(parts)}</>;
  return (
    <Box
      className="qmp-columns"
      sx={{
        display: 'grid',
        gridTemplateColumns: `minmax(0, 1fr) ${SIDE_COLUMN}`,
        columnGap: 3,
        alignItems: 'start',
      }}
    >
      <Box className="qmp-reveal" data-column="main" sx={STACK}>
        {list(parts.filter((p) => !p.side))}
      </Box>
      <Box
        className="qmp-reveal"
        data-column="side"
        sx={{ ...STACK, containerType: 'inline-size', containerName: HOME_SIDE }}
      >
        {list(parts.filter((p) => p.side))}
      </Box>
    </Box>
  );
}
