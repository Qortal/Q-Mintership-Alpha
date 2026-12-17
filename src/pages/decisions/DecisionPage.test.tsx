/**
 * One decision's own page (/decisions/<signature>), its shareable link:
 * waiting (the queue's card, Sign for Minter Admins) and decided (how it
 * ended, who signed), plus old /decisions?d= links.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { alpha } from '@mui/material/styles';
import { HubThemeProvider, createAppTheme, readHostMode, readStoredUiTheme } from '../../hub-theme';
import { THEME_STORAGE_KEY, themeConfig } from '../../theme/qplus-theme';
import { renderPage } from '../../test/render';
import { fetchCalls } from '../../test/setup';
import { ADDR, TIP, addOtherPending, type InstalledWorld } from '../../test/world';
import { invalidate } from '../../data/query';
import { addDecidedSignatures, addDecline } from '../../../e2e/world.mjs';
import DecisionPage from './DecisionPage';
import DecisionsPage from './DecisionsPage';
import { sectionAccent, type SectionAccent } from './sectionAccents';

afterEach(() => vi.useRealTimers());

const T = { timeout: 4000 };
/** How a card keeps a title the page's header already says: for screen readers only. */
const SCREEN_READERS_ONLY = { position: 'absolute', width: '1px', height: '1px' };

type World = InstalledWorld['world'];

function open(persona: string, pick: (world: World) => string, setup?: (world: World) => void) {
  let path = '';
  return renderPage(<DecisionPage />, {
    persona,
    route: '/decisions/:signature',
    get path() {
      return path;
    },
    setup: (world) => {
      setup?.(world);
      path = `/decisions/${pick(world)}`;
    },
  });
}

const pendingOf = (type: string) => (world: World) =>
  world.pending.find((t: { type: string }) => t.type === type).signature as string;

describe('A decision’s own page: still waiting', () => {
  it('shows the queue’s card with Sign to a Minter Admin, and a link to copy', async () => {
    await open('admin', pendingOf('GROUP_KICK'));
    const card = await screen.findByRole('article', { name: 'Kick, Kai Target' }, T);
    expect(within(card).getByText('Not minting for 6 months')).toBeVisible();
    expect(within(card).getByRole('button', { name: /^Approve: Kick/ })).toBeVisible();
    // The header copies the link; the card on its own page doesn't repeat it.
    expect(screen.getByRole('button', { name: 'Copy a link to this decision' })).toBeVisible();
    expect(within(card).queryByRole('button', { name: /^Copy link/ })).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Decision' })).toBeInTheDocument();
    // The header names it, so the card doesn't again; it keeps its phase.
    expect(await screen.findByText('Kick: Kai Target', {}, T)).toBeVisible();
    expect(within(card).getByRole('heading', { level: 3, name: 'Kick' })).toHaveStyle(
      SCREEN_READERS_ONLY
    );
    expect(within(card).getByText('Collecting approvals')).toBeVisible();
    expect(screen.getByRole('link', { name: 'All decisions' })).toHaveAttribute(
      'href',
      '/decisions'
    );
  });

  it('offers what the queue offers a Minter Admin: Reject and Considering, each with its dialog', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    await open('admin', pendingOf('GROUP_KICK'));
    const card = await screen.findByRole('article', { name: 'Kick, Kai Target' }, T);
    await user.click(within(card).getByRole('button', { name: /^Reject: Kick/ }));
    const reject = await screen.findByRole('dialog', {}, T);
    expect(reject).toHaveTextContent(/rejection/i);
    await user.click(within(reject).getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Considering, as on the queue's card.
    await user.click(await within(card).findByRole('button', { name: /^Considering: Kick/ }, T));
    expect(await screen.findByRole('dialog', { name: 'Mark as considering' }, T)).toBeVisible();
  });

  it('shows an admin who is considering it “No longer considering”', async () => {
    await open('admin', pendingOf('GROUP_KICK'), (world) => {
      const kick = world.pending.find((t: { type: string }) => t.type === 'GROUP_KICK');
      world.records.push({
        name: 'Avery Admin',
        identifier: `qmp-considering-${kick.signature.slice(0, 40)}`,
        created: Date.now() - 60_000,
        body: { v: 1, pendingSignature: kick.signature },
      });
    });
    const card = await screen.findByRole('article', { name: 'Kick, Kai Target' }, T);
    expect(
      await within(card).findByRole('button', { name: /^No longer considering: / }, T)
    ).toBeVisible();
  });

  it('says how it ended when it is decided while open, and keeps focus on the page', async () => {
    const { world } = await open('admin', pendingOf('GROUP_KICK'));
    const card = await screen.findByRole('article', { name: 'Kick, Kai Target' }, T);
    act(() => card.focus());
    expect(card).toHaveFocus();
    // Core approves it: the queue no longer lists it, and its transaction says so.
    const at = world.pending.findIndex((t: { type: string }) => t.type === 'GROUP_KICK');
    const [kick] = world.pending.splice(at, 1);
    world.decided.push({ ...kick, approvalStatus: 'APPROVED', approvalHeight: TIP });
    vi.setSystemTime(Date.now() + 60_000);
    act(() => {
      invalidate('pending:');
      invalidate('decisions:');
    });
    await waitFor(
      () =>
        expect(
          screen
            .getAllByRole('status')
            .some((el) => el.textContent === 'This decision has ended: Approved.')
        ).toBe(true),
      T
    );
    // Its section is still named after it, now over how it ended.
    expect(screen.getByRole('heading', { level: 2, name: 'Kick' })).toHaveFocus();
    expect(screen.queryByText(/doesn’t list it yet/)).toBeNull();
  });

  it('keeps an open dialog through the swap when it is decided meanwhile', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    const { world } = await open('admin', pendingOf('GROUP_KICK'));
    const card = await screen.findByRole('article', { name: 'Kick, Kai Target' }, T);
    await user.click(within(card).getByRole('button', { name: /^Reject: Kick/ }));
    const dialog = await screen.findByRole('dialog', {}, T);
    const at = world.pending.findIndex((t: { type: string }) => t.type === 'GROUP_KICK');
    const [kick] = world.pending.splice(at, 1);
    world.decided.push({ ...kick, approvalStatus: 'APPROVED', approvalHeight: TIP });
    vi.setSystemTime(Date.now() + 60_000);
    act(() => {
      invalidate('pending:');
      invalidate('decisions:');
    });
    await waitFor(
      () =>
        expect(
          screen
            .getAllByRole('status', { hidden: true })
            .some((el) => el.textContent === 'This decision has ended: Approved.')
        ).toBe(true),
      T
    );
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBe(dialog);
  });

  it('is read-only for everyone else, and an invite links to its nomination', async () => {
    await open(
      'nominator',
      (world) =>
        world.pending.find(
          (t: { type: string; invitee?: string }) =>
            t.type === 'GROUP_INVITE' && t.invitee === ADDR.nominatedSigning
        ).signature
    );
    const card = await screen.findByRole('article', { name: /^Add to MINTER, bob\+builder/ }, T);
    expect(within(card).queryByRole('button', { name: /^Approve/ })).toBeNull();
    expect(await within(card).findByText(/Nominated by/, {}, T)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the nomination' })).toHaveAttribute(
      'href',
      `/nominations/${ADDR.nominatedSigning}`
    );
  });

  const bobsInvite = (world: World) =>
    world.pending.find(
      (t: { type: string; invitee?: string }) =>
        t.type === 'GROUP_INVITE' && t.invitee === ADDR.nominatedSigning
    ).signature;

  it('opens the person’s Minter Profile, and an invite’s nominee beside their nominator', async () => {
    await open('nominator', bobsInvite);
    await screen.findByRole('article', { name: /^Add to MINTER, bob\+builder/ }, T);
    expect(screen.getByRole('link', { name: 'Open Minter Profile: bob+builder' })).toHaveAttribute(
      'href',
      `/explorer/account/${ADDR.nominatedSigning}/mintership`
    );
    expect(
      await screen.findByRole('link', { name: 'Compare nominee and nominator' }, T)
    ).toHaveAttribute('href', `/explorer/compare/${ADDR.nominatedSigning}/${ADDR.nominator}`);
  });

  it('has no Compare for a viewer who doesn’t see the Explorer’s detailed parts', async () => {
    await open('learner', bobsInvite);
    await screen.findByRole('article', { name: /^Add to MINTER, bob\+builder/ }, T);
    expect(screen.getByRole('link', { name: 'Open Minter Profile: bob+builder' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Compare nominee and nominator' })).toBeNull();
  });

  it('shows an admin change proposed in another app like any decision', async () => {
    await open('admin', pendingOf('ADD_GROUP_ADMIN'));
    const card = await screen.findByRole(
      'article',
      { name: 'Become a Minter Admin, Pia Promote' },
      T
    );
    expect(within(card).getByRole('button', { name: /^Approve: / })).toBeVisible();
  });
});

describe('A decision’s own page: decided', () => {
  it('says how it ended, when, and who signed', async () => {
    await open('learner', (world) => addDecidedSignatures(world));
    const card = await screen.findByRole('article', { name: 'Add to MINTER, Nora Nominator' }, T);
    expect(within(card).getByText('Approved', { selector: '.MuiChip-label' })).toBeVisible();
    // The header names it, so the card doesn't again.
    expect(screen.getByText('Add to MINTER: Nora Nominator')).toBeVisible();
    expect(within(card).getByRole('heading', { level: 3, name: 'Add to MINTER' })).toHaveStyle(
      SCREEN_READERS_ONLY
    );
    expect(
      within(card).getByText('Enough Minter Admins approved, and Core applied it.')
    ).toBeVisible();
    expect(within(card).getByText(/^Decided in block 2,301,400, /)).toBeVisible();
    expect(
      await within(card).findByRole('list', { name: 'Approved by 8 Minter Admins' }, T)
    ).toBeVisible();
    // Nobody rejected it; a decided card has no Considering column.
    expect(within(card).getByRole('heading', { name: /^Rejected/ })).toHaveTextContent('Rejected0');
    expect(within(card).queryByRole('heading', { name: /^Considering/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open the nomination' })).toHaveAttribute(
      'href',
      `/nominations/${ADDR.nominator}`
    );
    // Its own blocks only, up to the one before its decision block (the last
    // whose signatures counted): one bounded search, never the whole history.
    const searches = fetchCalls.filter((p) => p.includes('txType=GROUP_APPROVAL'));
    expect(searches.some((p) => /startBlock=2299990&blockLimit=1410/.test(p))).toBe(true);
    expect(fetchCalls.some((p) => /limit=0(&|$)/.test(p))).toBe(false);
  });

  it('says an expired nomination can be nominated again', async () => {
    await open(
      'learner',
      (world) =>
        world.decided.find((t: { approvalStatus: string }) => t.approvalStatus === 'EXPIRED')
          .signature
    );
    const card = await screen.findByRole('article', { name: /^Add to MINTER, / }, T);
    expect(within(card).getByText('Expired')).toBeVisible();
    expect(
      within(card).getByText('Not enough approvals in time. They can be nominated again.')
    ).toBeVisible();
    expect(within(card).getByText(/^Expired in block /)).toBeVisible();
  });

  // Simon, 2026-10-26: "it should say proposed by iffi": the nominator proposed it, and the
  // Minter Admin whose invite answered the nomination gave the first approval.
  it('credits an invite that answered a nomination to its nominator, with the first approval', async () => {
    await open(
      'admin',
      (world) =>
        world.decided.find(
          (t: { type: string; invitee?: string }) =>
            t.type === 'GROUP_INVITE' && t.invitee === ADDR.expired
        ).signature
    );
    const card = await screen.findByRole('article', { name: /^Add to MINTER, / }, T);
    const line = await within(card).findByText(/^Proposed by/, {}, T);
    await waitFor(() => expect(line).toHaveTextContent(/^Proposed by\s*N?Nora Nominator, /), T);
    expect(line).toHaveTextContent(/\. First approval by\s*A?Admin F, block [\d,]+\.$/);
    // Compare the nominee with the nominator who proposed them.
    expect(
      await screen.findByRole('link', { name: 'Compare nominee and nominator' }, T)
    ).toBeVisible();
  });

  it('still names the Minter Admin for an invite that answered no nomination', async () => {
    await open('learner', (world) => addDecidedSignatures(world));
    const card = await screen.findByRole('article', { name: 'Add to MINTER, Nora Nominator' }, T);
    expect(within(card).getByText(/^Proposed by/)).toHaveTextContent(/^Proposed by\s*A?Admin A, /);
    expect(within(card).queryByText(/First approval by/)).toBeNull();
  });

  it('words a removal that was applied, with its reason', async () => {
    await open(
      'learner',
      (world) => world.decided.find((t: { type: string }) => t.type === 'GROUP_KICK').signature
    );
    const card = await screen.findByRole('article', { name: /^Kick, Kit Kicked/ }, T);
    expect(within(card).getByText('Kicked by Minter Admins')).toBeVisible();
    expect(within(card).getByText('Approved', { selector: '.MuiChip-label' })).toBeVisible();
    // The person concerned, their Minter Profile; no nominator to compare on a removal.
    expect(screen.getByRole('link', { name: 'Open Minter Profile: Kit Kicked' })).toHaveAttribute(
      'href',
      `/explorer/account/${ADDR.kicked}/mintership`
    );
    expect(screen.queryByRole('link', { name: 'Compare nominee and nominator' })).toBeNull();
  });
});

// Simon, 2026-12-16: a shared link shows what it is, "the red Kick background, just like it shows
// in decisions, and for other options too", named after it ("it should say Kick"), with every
// kind's title right ("make sure other titles will be correct as well").
describe('A decision’s own page: named and coloured by its kind', () => {
  const declineOf = (ended: boolean) => (world: World) => {
    const decline = addDecline(world);
    return ended ? decline.declined.kick : decline.waiting.signature;
  };
  const stepDown = (world: World) => {
    const remove = world.pending.find((t: { type: string }) => t.type === 'REMOVE_GROUP_ADMIN');
    remove.creatorAddress = remove.admin;
    return remove.signature as string;
  };
  const decidedOf = (type: string) => (world: World) =>
    world.decided.find((t: { type: string }) => t.type === type).signature as string;
  const KINDS: Array<[string, string, (world: World) => string, SectionAccent, string]> = [
    ['a kick', 'Kick', pendingOf('GROUP_KICK'), 'kick', 'PersonRemoveOutlinedIcon'],
    ['a ban', 'Ban', pendingOf('GROUP_BAN'), 'ban', 'BlockOutlinedIcon'],
    [
      'an invite',
      'Add to MINTER',
      pendingOf('GROUP_INVITE'),
      'invite',
      'PersonAddAlt1OutlinedIcon',
    ],
    ['a decline', 'Decline a join request', declineOf(false), 'decline', 'PersonOffOutlinedIcon'],
    [
      'a lifted ban',
      'Lift a ban',
      pendingOf('CANCEL_GROUP_BAN'),
      'liftBan',
      'LockOpenOutlinedIcon',
    ],
    [
      'a cancelled invite',
      'Cancel an approved invite',
      pendingOf('CANCEL_GROUP_INVITE'),
      'cancelInvite',
      'CancelOutlinedIcon',
    ],
    [
      'an admin’s own addition',
      'Become a Minter Admin',
      pendingOf('ADD_GROUP_ADMIN'),
      'admins',
      'AdminPanelSettingsOutlinedIcon',
    ],
    [
      'an admin removal',
      'Remove a Minter Admin',
      pendingOf('REMOVE_GROUP_ADMIN'),
      'admins',
      'AdminPanelSettingsOutlinedIcon',
    ],
    [
      'a step down',
      'Step down as Minter Admin',
      stepDown,
      'admins',
      'AdminPanelSettingsOutlinedIcon',
    ],
    [
      'a decided invite',
      'Add to MINTER',
      addDecidedSignatures,
      'invite',
      'PersonAddAlt1OutlinedIcon',
    ],
    ['a decided kick', 'Kick', decidedOf('GROUP_KICK'), 'kick', 'PersonRemoveOutlinedIcon'],
    ['a decided ban', 'Ban', decidedOf('GROUP_BAN'), 'ban', 'BlockOutlinedIcon'],
    [
      'a decided decline',
      'Decline a join request',
      declineOf(true),
      'decline',
      'PersonOffOutlinedIcon',
    ],
    [
      'an unusual route',
      'Become a Minter Admin',
      (world) => world.unusual.signature as string,
      'admins',
      'AdminPanelSettingsOutlinedIcon',
    ],
  ];
  it.each(KINDS)('names %s’s section, in its colour and icon', async (...kind) => {
    const [, title, pick, key, icon] = kind;
    await open('admin', pick);
    const section = await screen.findByRole('region', { name: title }, T);
    // The same title as the page's header ("Kick: Kai Target"), and as Decisions' By type.
    expect(screen.getByText(new RegExp(`^${title}: `))).toBeVisible();
    const theme = createAppTheme(readStoredUiTheme(THEME_STORAGE_KEY), readHostMode(), themeConfig);
    expect(getComputedStyle(section).borderLeftColor).toBe(alpha(sectionAccent(theme, key), 0.6));
    const header = section.firstElementChild as HTMLElement;
    expect(within(header).getByTestId(icon)).toBeInTheDocument();
    // Waiting or ended, the card says which.
    expect(screen.queryByText(/^(Not decided yet|Decided)$/)).toBeNull();
  });
});

describe('A decision’s own page: links that aren’t a MINTER decision', () => {
  it('says so for a signature the node doesn’t know', async () => {
    await open('learner', () => 'NotARealSignature');
    expect(await screen.findByText('No decision with this signature', {}, T)).toBeVisible();
  });

  it('says so for another kind of transaction', async () => {
    await open('admin', (world) => addOtherPending(world)[1]);
    expect(await screen.findByText('This isn’t a MINTER decision', {}, T)).toBeVisible();
    expect(screen.getByText(/another kind \(register name\)/)).toBeVisible();
  });

  it('shows the unusual approval route to Minter Admins only, with its neutral label', async () => {
    const pick = (world: World) => world.unusual.signature as string;
    const first = await open('admin', pick);
    expect(await screen.findByText('Unusual approval route.', {}, T)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull();
    // Named by the header only; the card's title is for screen readers.
    expect(screen.getByRole('heading', { level: 3, name: 'Become a Minter Admin' })).toHaveStyle(
      SCREEN_READERS_ONLY
    );
    first.unmount();
    await open('learner', pick);
    expect(
      await screen.findByText('This one is listed for Minter Admins only', {}, T)
    ).toBeVisible();
    expect(screen.queryByText('Unusual approval route.')).toBeNull();
  });
});

describe('Old /decisions?d=<signature> links', () => {
  function Probe() {
    const { signature } = useParams();
    return <p>Decision page for {signature}</p>;
  }

  function at(path: string) {
    render(
      <HubThemeProvider storageKey={THEME_STORAGE_KEY} config={themeConfig}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/decisions" element={<DecisionsPage />} />
            <Route path="/decisions/:signature" element={<Probe />} />
          </Routes>
        </MemoryRouter>
      </HubThemeProvider>
    );
  }

  it('open the decision’s own page', async () => {
    at('/decisions?d=Abc123');
    expect(await screen.findByText('Decision page for Abc123')).toBeInTheDocument();
  });

  it('still work when Hub appended its own query to the value', async () => {
    at('/decisions?d=Abc123?theme=dark&lang=en');
    expect(await screen.findByText('Decision page for Abc123')).toBeInTheDocument();
  });
});
