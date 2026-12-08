/**
 * History's timeline, as the Explorer groups it: a cancelled invite's
 * invitee is read from its bytes only once its row comes near the screen.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderPage } from '../../../test/render';
import { fetchCallsFor } from '../../../test/setup';
import type { TimelineEvent } from '../../../data/timeline';
import type { TxRow } from '../../../data/types';
import { TimelineList } from './TimelineList';

/** IntersectionObservers the test moves: nothing comes near the screen until it says so. */
function heldObservers() {
  const made: Array<{ callback: IntersectionObserverCallback; targets: Element[] }> = [];
  class Held {
    targets: Element[] = [];
    constructor(public callback: IntersectionObserverCallback) {
      made.push(this);
    }
    observe(target: Element) {
      this.targets.push(target);
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal('IntersectionObserver', Held);
  return made;
}

afterEach(() => vi.unstubAllGlobals());

const ADMIN = 'QaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaB';
const AT = 1_790_100_000_000;

/** An approved cancellation whose invitee Core's answer leaves out. */
function cancellation(i: number): TimelineEvent {
  const signature = `cancelled${i}`;
  return {
    signature,
    kind: 'cancelInvite',
    outcome: 'done',
    subject: null,
    creator: ADMIN,
    proposedAt: AT - 600_000,
    proposedHeight: 2_700_000,
    at: AT,
    atHeight: 2_700_010,
    title: 'Approved invite cancelled',
    detail: null,
    reason: null,
    tone: 'neutral',
    decline: false,
    joinRequest: false,
    becameMember: false,
    endedMembership: false,
    tx: { signature, type: 'CANCEL_GROUP_INVITE', timestamp: AT - 600_000 } as TxRow,
  };
}

describe('History’s timeline: cancelled invites', () => {
  it('reads whose invite a cancellation took away only once its row comes near the screen', async () => {
    const observers = heldObservers();
    await renderPage(
      <TimelineList
        groupAlike
        showSubject
        events={Array.from({ length: 30 }, (_, i) => cancellation(i))}
        nowMs={AT + 86_400_000}
        label="Events"
      />,
      { persona: 'learner', path: '/explorer' }
    );
    const reads = () => fetchCallsFor(/^\/transactions\/signature\/cancelled\d+\/raw$/);
    // The same day's 30 cancellations are one line: opening it shows them all.
    await userEvent.click(screen.getByRole('button', { name: /^Approved invite cancelled/ }));
    const rows = within(
      screen.getByRole('list', { name: 'Approved invite cancelled: 30' })
    ).getAllByRole('listitem');
    expect(rows).toHaveLength(30);
    expect(reads()).toEqual([]);
    // The first row comes near the screen: its bytes, and only its, are read.
    const first = observers.find((o) => o.targets.includes(rows[0]));
    expect(first).toBeTruthy();
    act(() =>
      first?.callback(
        [{ isIntersecting: true, target: rows[0] } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver
      )
    );
    await waitFor(() => expect(reads()).toEqual(['/transactions/signature/cancelled0/raw']));
  });
});
