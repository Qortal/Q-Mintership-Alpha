/**
 * Home: the status engine's answer for whoever is signed in (plan item C).
 * One hero per status (outside Hub, signed out, newcomer, nominated,
 * approved, former member, member, nominator, Minter Admin), then only the
 * sections that status needs, so a newcomer's Home costs a handful of reads
 * and an admin's loads the decisions and nominations it shows. In Full
 * window on a wide screen, in two columns (HomeColumns.tsx).
 */
import { useNavigate } from 'react-router-dom';
import { IconButton, Tooltip } from '@mui/material';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import { HOME_PAGE, PageBody } from '../../components/layout/PageBody';
import { PageHeader } from '../../components/layout/PageHeader';
import { useNavHas } from '../../components/layout/useNavHas';
import { NominationCard } from '../../components/nomination/NominationCard';
import { RefreshButton } from '../../components/common/RefreshButton';
import { Section } from '../../components/common/Section';
import { ErrorState, HeroSkeleton } from '../../components/common/states';
import { invalidate } from '../../data/query';
import { useChainNow, useMyStatus } from '../../hooks/useData';
import type { MyStatus } from '../../rules/status';
import type { ChainNow } from '../../data/chain';
import { useSession } from '../../state/session';
import { PATHS } from '../../routes/paths';
import { displayName } from '../../utils/format';
import { AdminRoleAction } from '../decisions/AdminRoleAction';
import { AdminActivity, AdminWaiting } from './AdminSection';
import { HomeParts } from './HomeColumns';
import { useHomeColumns, type HomePart } from './homeLayout';
import { HowItWorks } from './HowItWorks';
import { MintingGuide, MintingLinks } from './MintingGuide';
import { LiveStats } from './LiveStats';
import { MintingCard, MyNominations, SupportNominations } from './MemberSection';
import { AdminHero } from './heroes/AdminHero';
import { AnonymousHero } from './heroes/AnonymousHero';
import { ApprovedHero } from './heroes/ApprovedHero';
import { FormerHero } from './heroes/FormerHero';
import { LearnerHero, NominatorHero } from './heroes/MemberHero';
import { NewcomerHero } from './heroes/NewcomerHero';
import { NominatedHero } from './heroes/NominatedHero';
import { useNeededSignatures, type NeededSignatures } from './homeData';
import { SinceLastVisit } from './SinceLastVisit';
import { useBecameMinter } from './welcome';

/** What the Refresh button reloads (only the keys Home shows; immutable blocks stay). */
const REFRESH_PREFIXES = [
  'status:',
  'decisions:',
  'nominations:',
  'membership:',
  'joinrequest:',
  'invite:',
  'history:',
  'balance:',
  'pending:',
  'unconfirmed:',
  'approvals:',
  'qdnsearch:',
  'comments:',
  'macomments:',
  'adminnotes:',
  'chain:now',
  'chain:tip',
  'group:info',
  'group:admins',
  'group:invites',
  'group:joinrequests',
  'group:bans',
];

function subtitleFor(status: MyStatus | undefined, sessionStatus: string): string {
  if (sessionStatus === 'outside') return 'Open in Qortal Hub or GO to sign in';
  if (!status) return 'Checking your MINTER status…';
  if (status.kind === 'outsideHub') return 'Open in Qortal Hub or GO to sign in';
  if (status.kind === 'signedOut') return 'Not signed in';
  const role = status.isAdmin ? ' · Minter Admin' : status.isMember ? ' · MINTER member' : '';
  return `${displayName(status.name, status.address)} · Level ${status.level}${role}`;
}

/**
 * Each status's sections, in the order one column shows them; `side` ones go to the side
 * column when Home has two (HomeColumns.tsx).
 */
function statusParts({
  status,
  needed,
  publicKey,
  welcome,
  columns,
  now,
}: {
  status: MyStatus;
  needed: NeededSignatures;
  publicKey: string;
  /** They just became a minter: welcome them, with the small celebration. */
  welcome: boolean;
  columns: boolean;
  now: ChainNow | undefined;
}): HomePart[] {
  switch (status.kind) {
    case 'outsideHub':
    case 'signedOut':
      return [
        {
          key: 'hero',
          node: <AnonymousHero outside={status.kind === 'outsideHub'} needed={needed.needed} />,
        },
        { key: 'guide', side: true, node: <MintingGuide outside={status.kind === 'outsideHub'} /> },
        { key: 'stats', side: true, node: <LiveStats needed={needed} /> },
        { key: 'how', node: <HowItWorks needed={needed.needed} /> },
      ];
    case 'admin':
      return [
        {
          key: 'hero',
          node: <AdminHero status={status} publicKey={publicKey} needed={needed} />,
        },
        { key: 'waiting', node: <AdminWaiting publicKey={publicKey} columns={columns} /> },
        { key: 'activity', side: true, node: <AdminActivity publicKey={publicKey} /> },
        { key: 'minting', side: true, node: <MintingCard status={status} /> },
        { key: 'mine', node: <MyNominations status={status} columns={columns} /> },
        { key: 'support', side: true, node: <SupportNominations status={status} /> },
        { key: 'links', side: true, node: <MintingLinks /> },
      ];
    case 'memberNominator':
      return [
        {
          key: 'hero',
          node: <NominatorHero status={status} needed={needed.needed} welcome={welcome} />,
        },
        { key: 'minting', side: true, node: <MintingCard status={status} /> },
        { key: 'mine', node: <MyNominations status={status} columns={columns} /> },
        { key: 'support', side: true, node: <SupportNominations status={status} /> },
        { key: 'role', side: true, node: <AdminRoleAction status={status} layout="section" /> },
        { key: 'links', side: true, node: <MintingLinks /> },
      ];
    case 'member':
      return [
        { key: 'hero', node: <LearnerHero status={status} welcome={welcome} /> },
        { key: 'role', side: true, node: <AdminRoleAction status={status} layout="section" /> },
        { key: 'links', side: true, node: <MintingLinks /> },
      ];
    case 'nominated':
      if (!status.nomination) break;
      return [
        {
          key: 'hero',
          node: (
            <NominatedHero status={status} nomination={status.nomination} needed={needed.needed} />
          ),
        },
        { key: 'guide', side: true, node: <MintingGuide /> },
        {
          key: 'nomination',
          node: now ? (
            <Section title="Your nomination" id="home-nomination">
              <NominationCard
                nomination={status.nomination}
                now={now}
                hideNominee
                comments
                forNominee
              />
            </Section>
          ) : null,
        },
      ];
    case 'approvedInvite':
      return [
        { key: 'hero', node: <ApprovedHero status={status} /> },
        { key: 'guide', side: true, node: <MintingGuide /> },
      ];
    case 'formerKicked':
    case 'formerBanned':
    case 'formerLeft':
      return [
        { key: 'hero', node: <FormerHero status={status} needed={needed.needed} /> },
        { key: 'how', node: <HowItWorks needed={needed.needed} /> },
        { key: 'links', side: true, node: <MintingLinks /> },
      ];
    case 'newcomer':
      break;
  }
  return [
    { key: 'hero', node: <NewcomerHero status={status} needed={needed.needed} /> },
    { key: 'how', node: <HowItWorks needed={needed.needed} /> },
    { key: 'links', side: true, node: <MintingLinks /> },
  ];
}

function StatusView({
  status,
  needed,
  publicKey,
  welcome,
  columns,
}: {
  status: MyStatus;
  needed: NeededSignatures;
  publicKey: string;
  welcome: boolean;
  columns: boolean;
}) {
  const now = useChainNow();
  const parts = statusParts({ status, needed, publicKey, welcome, columns, now: now.data });
  return (
    <HomeParts
      columns={columns}
      parts={[
        // What changed since the last visit comes first, above the hero.
        { key: 'since', node: <SinceLastVisit status={status} welcome={welcome} /> },
        ...parts,
      ]}
    />
  );
}

/**
 * Settings, where the nav on screen has no Settings (the phone bar, where
 * Explorer took its place). Named exactly "Settings".
 */
function SettingsGear() {
  const navigate = useNavigate();
  return (
    <Tooltip title="Settings">
      <IconButton
        aria-label="Settings"
        onClick={() => navigate(PATHS.settings)}
        sx={{ width: 44, height: 44 }}
      >
        <SettingsOutlinedIcon />
      </IconButton>
    </Tooltip>
  );
}

export default function HomePage() {
  const session = useSession();
  const settingsInNav = useNavHas('settings');
  const my = useMyStatus();
  const needed = useNeededSignatures();
  const status = my.status;
  const welcome = useBecameMinter(status);
  const columns = useHomeColumns();

  // Mounted sections reload what they show; the rest reloads when next read.
  const refresh = () => {
    for (const prefix of REFRESH_PREFIXES) invalidate(prefix);
  };

  return (
    <>
      <PageHeader
        title="Home"
        subtitle={subtitleFor(status, session.status)}
        actions={
          <>
            <RefreshButton onClick={refresh} fetching={my.fetching} pressWhileFetching />
            {settingsInNav ? null : <SettingsGear />}
          </>
        }
      />
      <PageBody $fullMax={HOME_PAGE}>
        {status && my.isError ? (
          <ErrorState
            compact
            title="Couldn't refresh your MINTER status."
            error={my.error}
            onRetry={() => void my.refetch()}
          />
        ) : null}
        {status ? (
          <StatusView
            status={status}
            needed={needed}
            publicKey={session.publicKey}
            welcome={welcome}
            columns={columns}
          />
        ) : my.isError ? (
          <ErrorState
            title="Couldn't load your MINTER status."
            error={my.error}
            onRetry={() => void my.refetch()}
          />
        ) : (
          // In the main column when there are two, where the hero will be.
          <HomeParts columns={columns} parts={[{ key: 'hero', node: <HeroSkeleton /> }]} />
        )}
      </PageBody>
    </>
  );
}
