/**
 * A kick of someone who asked to join and isn't a member declines their
 * join request: titled "Decline a join request" on its card, in Sign
 * several and on its own page, waiting or decided (rules/decline.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderPage } from '../../test/render';
import { mockQortalRequest, qortalCallsFor } from '../../test/setup';
import { base58Decode, base58Encode } from '../../qortal/base58';
import { DECLINED, addDecline, fakeAddress, type World } from '../../../e2e/world.mjs';
import { shortAddress } from '../../utils/format';
import { proposePath } from '../../routes/paths';
import DecisionPage from './DecisionPage';
import DecisionsPage from './DecisionsPage';
import ProposePage from './propose/ProposePage';
import { SUBMIT_LABEL } from './propose/proposePageWords';

afterEach(() => vi.useRealTimers());

const T = { timeout: 4000 };
const jr2 = shortAddress(fakeAddress('jr-2'));

function openDecision(pick: (made: ReturnType<typeof addDecline>) => string) {
  let path = '';
  return renderPage(<DecisionPage />, {
    persona: 'admin',
    route: '/decisions/:signature',
    get path() {
      return path;
    },
    setup: (world: World) => {
      path = `/decisions/${pick(addDecline(world))}`;
    },
  });
}

describe('Declines in Decisions', () => {
  it('titles a waiting decline on its card and in Approve several; a member’s kick keeps its title', async () => {
    const user = userEvent.setup();
    await renderPage(<DecisionsPage />, {
      persona: 'admin',
      path: '/decisions?show=decisions',
      route: '/decisions',
      setup: (world) => void addDecline(world),
    });
    const card = await screen.findByRole('article', { name: `Decline a join request, ${jr2}` }, T);
    expect(within(card).getByText('Asked to join, but no node online for months')).toBeVisible();
    expect(
      within(card).getByRole('button', { name: /^Approve: Decline a join request/ })
    ).toBeVisible();
    expect(screen.getByRole('article', { name: 'Kick, Kai Target' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Approve several' }));
    await user.click(
      screen.getByRole('checkbox', { name: `Select to approve: Decline a join request, ${jr2}` })
    );
    await user.click(screen.getByRole('button', { name: 'Approve 1' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve several' });
    expect(dialog).toHaveTextContent(`Decline a join request: ${jr2}`);
  }, 20_000);

  it('its own page says so while it waits', async () => {
    await openDecision((made) => made.waiting.signature);
    expect(
      await screen.findByRole('article', { name: `Decline a join request, ${jr2}` }, T)
    ).toBeInTheDocument();
    expect(await screen.findByText(`Decline a join request: ${jr2}`, {}, T)).toBeInTheDocument();
  });

  it('and once it was approved', async () => {
    await openDecision((made) => made.declined.kick);
    expect(
      await screen.findByText(`Decline a join request: ${DECLINED.name}`, {}, T)
    ).toBeInTheDocument();
    const card = await screen.findByRole('article', { name: /^Decline a join request/ }, T);
    expect(within(card).getByText('Approved', { selector: '.MuiChip-label' })).toBeVisible();
    expect(screen.queryByText(/^Kick(:|$)/)).toBeNull();
  });
});

describe('+ Propose → Decline a join request', () => {
  it('proposes it and signs it: the same kick, worded as declining, two Hub steps', async () => {
    const user = userEvent.setup();
    const { world, address, publicKey } = await renderPage(<ProposePage />, {
      persona: 'admin',
      path: proposePath('decline'),
      route: '/propose/:kind',
      setup: (w) => void addDecline(w),
    });
    const jr1 = fakeAddress('jr-1');
    const signature = base58Encode(new Uint8Array(64).fill(7));
    mockQortalRequest('KICK_FROM_GROUP', (req: Record<string, unknown>) => {
      const tx = {
        type: 'GROUP_KICK',
        timestamp: Date.now(),
        reference: base58Encode(new Uint8Array(64).fill(1)),
        signature,
        txGroupId: 694,
        groupId: 694,
        approvalStatus: 'PENDING',
        creatorAddress: address,
        adminPublicKey: publicKey,
        member: req.qortalAddress,
        reason: req.reason,
      };
      world.pending.push(tx);
      return tx;
    });
    mockQortalRequest('SIGN_TRANSACTION', () => ({ type: 'GROUP_APPROVAL', signature: 'OWN' }));

    await screen.findByRole('heading', { level: 1, name: 'Decline a join request' }, T);
    const form = document.body;
    // Who asked to join (Simon, 2026-10-18: Ready to mint, renamed and moved here).
    const list = await within(form).findByRole(
      'list',
      { name: 'Requested to join MINTER Group' },
      T
    );
    // A decline already waiting: said on its row, with no second Decline.
    const waiting = (
      await within(list).findByRole('link', { name: `${jr2}: open their page` }, T)
    ).closest('li') as HTMLElement;
    expect(
      within(waiting).getByRole('link', {
        name: `A decline is waiting for Minter Admins’ approvals: open the decision about ${jr2}`,
      })
    ).toBeVisible();
    expect(within(waiting).queryByRole('button', { name: /^Decline/ })).toBeNull();

    await user.click(
      await within(list).findByRole(
        'button',
        { name: `Decline ${shortAddress(jr1)}’s join request` },
        T
      )
    );
    expect(await within(form).findByText('Nothing stops this proposal.', {}, T)).toBeVisible();
    expect(within(form).queryByRole('list', { name: 'Requested to join MINTER Group' })).toBeNull();
    expect(screen.getByRole('region', { name: 'What happens next' })).toHaveTextContent(
      /Once it passes their join request is gone\. They can send a new join request later\./
    );
    // Change goes back to the list, and the same row picks them again.
    await user.click(within(form).getByRole('button', { name: 'Change: pick someone else' }));
    await user.click(
      await within(
        await within(form).findByRole('list', { name: 'Requested to join MINTER Group' }, T)
      ).findByRole('button', { name: `Decline ${shortAddress(jr1)}’s join request` }, T)
    );
    expect(await within(form).findByText('Nothing stops this proposal.', {}, T)).toBeVisible();
    // The reason is required, and everyone sees it.
    expect(within(form).getByText(/^Shown to everyone, the account included\./)).toBeVisible();
    await user.type(within(form).getByRole('textbox', { name: 'Reason' }), 'No node running');
    await user.click(
      screen.getByRole('button', { name: SUBMIT_LABEL.decline.named(shortAddress(jr1)) })
    );

    const hub = await screen.findByRole(
      'dialog',
      { name: `Decline a join request: ${shortAddress(jr1)}` },
      T
    );
    expect(within(hub).getByText('Step 1 of 2: Propose it')).toBeVisible();
    expect(within(hub).getByText('Step 2 of 2: Approve it')).toBeVisible();
    expect(within(hub).getByText(/Fees in total: 0.02 QORT/)).toBeInTheDocument();
    expect(
      within(hub).getByText(
        /^This proposes declining their join request: once it passes, their request is gone, and they can send a new one later\. It happens only if 8 Minter Admins approve within/
      )
    ).toBeVisible();
    // Hub calls it a kick: the step says why, and names an account, never a member.
    expect(
      within(hub).getByText(
        'Hub asks you to allow kicking this account from MINTER, which is how a join request is declined.'
      )
    ).toBeVisible();
    expect(within(hub).getByText('The account that asked to join.')).toBeVisible();
    expect(
      within(hub).getByText(
        'This only proposes declining the request. It happens if enough Minter Admins approve.'
      )
    ).toBeVisible();
    expect(hub).not.toHaveTextContent(/this member|The member\.|proposes the kick/);
    await user.click(within(hub).getByRole('button', { name: 'Continue to Hub' }));
    expect(await within(hub).findByText('Proposed and approved', {}, T)).toBeVisible();
    expect(qortalCallsFor('KICK_FROM_GROUP')).toEqual([
      {
        action: 'KICK_FROM_GROUP',
        groupId: 694,
        qortalAddress: jr1,
        reason: 'No node running',
        txGroupId: 694,
      },
    ]);
    const bytes = base58Decode(String(qortalCallsFor('SIGN_TRANSACTION')[0].unsignedBytes));
    expect(base58Encode(bytes.slice(112, 176))).toBe(signature);
  }, 30_000);
});
