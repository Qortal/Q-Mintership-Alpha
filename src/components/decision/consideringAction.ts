/**
 * The admin's own Considering on a decision card, where it is the
 * Considering column's heading (AnswerColumns): what ConsideringControls
 * shows elsewhere, as that heading's button.
 */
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
    /** As ConsideringControls' `canStart`. */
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
