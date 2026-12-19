/**
 * Decisions by type, for "By type" on the Decisions page: each kind of
 * change in a section of its own, in a fixed order (new minters first),
 * each keeping the queue's order (most urgent first). A section says what
 * its cards do (Simon, 2026-12-15), so kicks and bans have one each, and a
 * kick that declines a join request is its own type; making, removing,
 * becoming a Minter Admin and stepping down share one. Pure, so the order
 * and the names are pinned by tests.
 */
import { decisionTitle, type Decision, type DecisionPhase } from '../../rules/decision';

export type DecisionGroup =
  'invite' | 'decline' | 'kick' | 'ban' | 'liftBan' | 'cancelInvite' | 'admins' | 'other';

export const DECISION_GROUPS: ReadonlyArray<{ key: DecisionGroup; label: string }> = [
  { key: 'invite', label: 'Add to MINTER' },
  { key: 'decline', label: 'Decline a join request' },
  { key: 'kick', label: 'Kick' },
  { key: 'ban', label: 'Ban' },
  { key: 'liftBan', label: 'Lift a ban' },
  { key: 'cancelInvite', label: 'Cancel an approved invite' },
  { key: 'admins', label: 'Minter Admin changes' },
  { key: 'other', label: 'Other group changes' },
];

export function decisionGroup(d: Pick<Decision, 'kind' | 'decline'>): DecisionGroup {
  switch (d.kind) {
    case 'invite':
      return 'invite';
    case 'kick':
      return d.decline ? 'decline' : 'kick';
    case 'ban':
      return 'ban';
    case 'cancelBan':
      return 'liftBan';
    case 'cancelInvite':
      return 'cancelInvite';
    case 'addAdmin':
    case 'removeAdmin':
      return 'admins';
    default:
      return 'other';
  }
}

/** The groups that have decisions, in DECISION_GROUPS order, each in the given order. */
export function groupDecisions<D extends Pick<Decision, 'kind' | 'decline'>>(
  decisions: readonly D[]
): Array<{ key: DecisionGroup; label: string; decisions: D[] }> {
  return DECISION_GROUPS.map((g) => ({
    ...g,
    decisions: decisions.filter((d) => decisionGroup(d) === g.key),
  })).filter((g) => g.decisions.length > 0);
}

/** What a section's header says once for all its cards. */
export interface SectionHeading {
  /** The section's name: its cards' title when they share one, else its type's. */
  label: string;
  /** Its cards share the title it is named with, so they leave theirs out. */
  sharedTitle: boolean;
  /** The phase its cards are all in, shown by the name instead of on them; null if they differ. */
  phase: DecisionPhase | null;
}

/**
 * A section's header, saying what its cards share so they don't repeat it
 * (Simon, 2026-12-15: "the Kick collecting approvals is enough and it can be
 * in this top panel"): one Kick card's section reads "Kick · Collecting
 * approvals". Cards with different titles keep theirs, under the type's
 * name, and cards in different phases keep their own chips. Early and open
 * read the same (Collecting approvals), so a mix of them shares open's chip.
 */
export function sectionHeading(group: {
  label: string;
  decisions: ReadonlyArray<
    Pick<Decision, 'kind' | 'subject' | 'creatorAddress' | 'decline' | 'phase'>
  >;
}): SectionHeading {
  const titles = new Set(group.decisions.map((d) => decisionTitle(d)));
  const phases = new Set(group.decisions.map((d) => d.phase));
  if (phases.size === 2 && phases.has('early') && phases.has('open')) phases.delete('early');
  const title = titles.size === 1 ? titles.values().next().value : undefined;
  const phase = phases.size === 1 ? phases.values().next().value : undefined;
  return {
    label: title ?? group.label,
    sharedTitle: title !== undefined,
    phase: phase ?? null,
  };
}

/** The DOM id of a group's section, for the jump links. */
export function decisionGroupId(key: DecisionGroup): string {
  return `collecting-${key}`;
}
