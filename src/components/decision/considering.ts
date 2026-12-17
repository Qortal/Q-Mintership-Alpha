/**
 * Considering ("I've looked at this, not sure yet") on the cards: the
 * admin's own button is the Considering column's heading (AnswerColumns),
 * on a decision and on a nomination waiting for its first approval, until
 * they answer. It changes nothing on chain: a small QDN record under the
 * admin's name, 0.01 QORT per update, stated before Hub opens. The dialog
 * that publishes it is ConsideringDialog.tsx, apart so these light parts
 * don't bring the write code along.
 */
import type { ConsideringTarget } from '../../data/records';
import type { MyConsideringState } from '../../rules/considering';
import type { ColumnAction } from './AnswerColumns';

/** The answer on chain an admin is reconsidering: it still counts while they do. */
export type Reconsidered = 'approved' | 'rejected';

/**
 * The admin's own Considering as the Considering column's heading: Considering
 * to start; filled while they are, with No longer considering as its own
 * button beside it (Simon, 2026-12-16, from a Minter Admin's feedback: "1 for
 * considering and 1 for no longer considering"); Publishing… while Hub's
 * dialog is up. Null when there's nothing for them to press. Only for an admin
 * who hasn't answered: after Approve or Reject the caller leaves it out (Simon,
 * 2026-12-17: Reconsidering after an answer was confusing).
 */
export function consideringColumnAction(
  mine: MyConsideringState | null,
  {
    label,
    canStart,
    onSet,
    onClear,
  }: {
    /** Names the card for screen readers. */
    label: string;
    /** Considering can be started: the admin can still answer and hasn't. */
    canStart: boolean;
    onSet: () => void;
    onClear: () => void;
  }
): ColumnAction | null {
  if (!mine) return null;
  if (mine.sending) return { text: 'Publishing…', label: 'Publishing…', disabled: true };
  if (mine.considering)
    return {
      text: 'Considering',
      label: `Considering: ${label}`,
      onClick: onClear,
      disabled: mine.busy,
      on: true,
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
    text: 'Considering',
    label: `Considering: ${label}`,
    onClick: onSet,
    disabled: mine.busy,
    on: false,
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
  /**
   * With 'clear': the answer they were reconsidering, a record published after
   * it (by an earlier version or another app). It still counts.
   */
  again?: Reconsidered | null;
}
