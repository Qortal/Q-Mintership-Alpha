/**
 * Considering ("I've looked at this, not sure yet") on the cards: the
 * admin's own button is the Considering column's heading (AnswerColumns),
 * on a decision and on a nomination waiting for its first approval. It
 * changes nothing on chain: a small QDN record under the admin's name, 0.01
 * QORT per update, stated before Hub opens. The dialog that publishes it is
 * ConsideringDialog.tsx, apart so these light parts don't bring the write
 * code along.
 */
import type { ConsideringTarget } from '../../data/records';
import type { MyConsideringState } from '../../rules/considering';
import type { ColumnAction } from './AnswerColumns';

/**
 * The admin's own Considering as the Considering column's heading: Considering
 * (or Reconsidering) to start, filled while they are, where pressing it says
 * they no longer are; Publishing… while Hub's dialog is up. Null when there's
 * nothing for them to press.
 */
export function consideringColumnAction(
  mine: MyConsideringState | null,
  {
    label,
    canStart,
    again = false,
    onSet,
    onClear,
  }: {
    /** Names the card for screen readers. */
    label: string;
    /**
     * Considering can be started: the admin hasn't answered, or their latest
     * answer is a rejection in a block, and it can still count.
     */
    canStart: boolean;
    /** Their latest answer is a rejection: "Reconsidering". */
    again?: boolean;
    onSet: () => void;
    onClear: () => void;
  }
): ColumnAction | null {
  if (!mine) return null;
  if (mine.sending) return { text: 'Publishing…', label: 'Publishing…', disabled: true };
  if (mine.considering)
    return {
      text: 'Considering',
      label: `No longer considering: ${label}`,
      onClick: onClear,
      disabled: mine.busy,
      on: true,
      note: mine.settled ? undefined : 'publishing…',
    };
  if (!canStart) return null;
  const word = again ? 'Reconsidering' : 'Considering';
  return { text: word, label: `${word}: ${label}`, onClick: onSet, disabled: mine.busy };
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
  /** The admin's latest answer is a rejection: they are reconsidering it. */
  again?: boolean;
}
