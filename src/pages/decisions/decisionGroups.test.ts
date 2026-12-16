import { describe, expect, it } from 'vitest';
import { decisionGroup, groupDecisions, sectionHeading } from './decisionGroups';
import type { Decision } from '../../rules/decision';

type Kind = Decision['kind'];
const d = (kind: Kind, decline?: boolean, id: string = kind) => ({ kind, decline, id });

/** A decision as a section's header reads it: its title's parts and its phase. */
const card = (
  kind: Kind,
  phase: Decision['phase'] = 'open',
  more: Partial<Pick<Decision, 'subject' | 'creatorAddress' | 'decline'>> = {}
) => ({ kind, phase, subject: 'Qsubject', creatorAddress: 'Qadmin', ...more });

describe('decisions by type', () => {
  it('puts each kind in its group: kicks, bans and declined join requests apart', () => {
    expect(decisionGroup(d('invite'))).toBe('invite');
    expect(decisionGroup(d('kick'))).toBe('kick');
    expect(decisionGroup(d('ban'))).toBe('ban');
    expect(decisionGroup(d('kick', true))).toBe('decline');
    expect(decisionGroup(d('cancelBan'))).toBe('liftBan');
    expect(decisionGroup(d('cancelInvite'))).toBe('cancelInvite');
    expect(decisionGroup(d('addAdmin'))).toBe('admins');
    expect(decisionGroup(d('removeAdmin'))).toBe('admins');
    expect(decisionGroup(d('other'))).toBe('other');
  });

  it('lists only the groups that have decisions, new minters first, each in the queue’s order', () => {
    const queue = [
      d('cancelInvite', undefined, 'c1'),
      d('invite', undefined, 'i1'),
      d('ban', undefined, 'b1'),
      d('invite', undefined, 'i2'),
      d('kick', undefined, 'k1'),
      d('cancelInvite', undefined, 'c2'),
    ];
    expect(groupDecisions(queue).map((g) => [g.label, g.decisions.map((x) => x.id)])).toEqual([
      ['Add to MINTER', ['i1', 'i2']],
      ['Kick', ['k1']],
      ['Ban', ['b1']],
      ['Cancel an approved invite', ['c1', 'c2']],
    ]);
    expect(groupDecisions([])).toEqual([]);
  });
});

describe('a section’s header', () => {
  it('says "Kick · Collecting approvals" once for its kick, which then says neither', () => {
    expect(sectionHeading({ label: 'Kick', decisions: [card('kick')] })).toEqual({
      label: 'Kick',
      sharedTitle: true,
      phase: 'open',
    });
    expect(
      sectionHeading({ label: 'Ban', decisions: [card('ban', 'early'), card('ban', 'early')] })
    ).toEqual({ label: 'Ban', sharedTitle: true, phase: 'early' });
  });

  it('leaves each card its phase when they are in different ones', () => {
    expect(
      sectionHeading({
        label: 'Kick',
        decisions: [card('kick', 'open'), card('kick', 'thresholdMet')],
      })
    ).toEqual({ label: 'Kick', sharedTitle: true, phase: null });
    // Early and open both read Collecting approvals: said once, with open's chip.
    expect(
      sectionHeading({ label: 'Ban', decisions: [card('ban', 'early'), card('ban', 'open')] })
    ).toEqual({ label: 'Ban', sharedTitle: true, phase: 'open' });
  });

  it('keeps its type’s name over cards with different titles, and names it as one card does', () => {
    const admins = 'Minter Admin changes';
    expect(
      sectionHeading({ label: admins, decisions: [card('addAdmin'), card('removeAdmin')] })
    ).toEqual({ label: admins, sharedTitle: false, phase: 'open' });
    // Their own proposal: the card is "Become a Minter Admin", and so is its section.
    expect(
      sectionHeading({
        label: admins,
        decisions: [card('addAdmin', 'open', { creatorAddress: 'Qsubject' })],
      })
    ).toEqual({ label: 'Become a Minter Admin', sharedTitle: true, phase: 'open' });
    expect(
      sectionHeading({
        label: 'Decline a join request',
        decisions: [card('kick', 'open', { decline: true })],
      }).label
    ).toBe('Decline a join request');
  });
});
