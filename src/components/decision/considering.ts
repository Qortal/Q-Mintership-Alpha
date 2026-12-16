/**
 * Considering ("I've looked at this, not sure yet") on the cards: the
 * admin's own button is the Considering column's heading (AnswerColumns),
 * on a decision and on a nomination waiting for its first approval. It
 * changes nothing on chain: a small QDN record under the admin's name, 0.01
 * QORT per update, stated before Hub opens. The dialog that publishes it is
 * ConsideringDialog.tsx, apart so these light parts don't bring the write
 * code along.
 */
import { createElement } from 'react';
import ReplayOutlinedIcon from '@mui/icons-material/ReplayOutlined';
import type { ConsideringTarget } from '../../data/records';
import type { MyConsideringState } from '../../rules/considering';
import type { ColumnAction } from './AnswerColumns';

/** The answer on chain an admin is reconsidering: it still counts while they do. */
export type Reconsidered = 'approved' | 'rejected';

/**
 * The admin's own Considering as the Considering column's heading: Considering
 * (or Reconsidering, with a circular arrow) to start; filled while they are,
 * with No longer considering as its own button beside it (Simon, 2026-12-16,
 * from a Minter Admin's feedback: "1 for considering and 1 for no longer
 * considering"); Publishing… while Hub's dialog is up. Null when there's
 * nothing for them to press.
 */
export function consideringColumnAction(
  mine: MyConsideringState | null,
  {
    label,
    canStart,
    again = null,
    onSet,
    onClear,
  }: {
    /** Names the card for screen readers. */
    label: string;
    /**
     * Considering can be started: the admin hasn't answered, or their latest
     * answer is in a block and can still count or still be withdrawn.
     */
    canStart: boolean;
    /** The answer they gave and may reconsider: "Reconsidering". */
    again?: Reconsidered | null;
    onSet: () => void;
    onClear: () => void;
  }
): ColumnAction | null {
  if (!mine) return null;
  if (mine.sending) return { text: 'Publishing…', label: 'Publishing…', disabled: true };
  const word = again ? 'Reconsidering' : 'Considering';
  const icon = again
    ? { node: createElement(ReplayOutlinedIcon, { 'aria-hidden': true }), tone: 'warning' as const }
    : undefined;
  if (mine.considering)
    return {
      text: word,
      label: `${word}: ${label}`,
      onClick: onClear,
      disabled: mine.busy,
      on: true,
      icon,
      note: mine.settled ? undefined : 'publishing…',
      stop: {
        label: `No longer considering: ${label}`,
        tip: 'No longer considering',
        onClick: onClear,
        disabled: mine.busy,
      },
    };
  if (!canStart) return null;
  return {
    text: word,
    label: `${word}: ${label}`,
    onClick: onSet,
    disabled: mine.busy,
    on: false,
    icon,
  };
}

export interface ConsideringRequest {
  target: ConsideringTarget;
  mode: 'set' | 'clear';
  /** What it is about, e.g. "Add to MINTER: bob+builder". */
  label: string;
  /** The name in `label`, as it shows there (crossed out when MarkedName says so). */
  name?: string | null;
  /** It is about a nominee: a waiting nomination or an invite. */
  nominee?: boolean;
  /** The admin's latest answer, which they are reconsidering (it still counts meanwhile). */
  again?: Reconsidered | null;
}
