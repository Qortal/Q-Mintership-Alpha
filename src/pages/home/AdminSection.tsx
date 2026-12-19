/**
 * Under a Minter Admin's hero: the three most urgent decisions waiting for
 * their signature and nominations still waiting for a first signature
 * (AdminWaiting), and their activity (AdminActivity: signed k of the open
 * decisions, approved invites nobody used, Unusual approval route).
 * Everything links to Decisions. Apart, so Home in Full window can put the
 * activity in its side column (HomeColumns.tsx); both read the same cached
 * decisions.
 */
import { lazy, Suspense, useSyncExternalStore } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Typography } from '@mui/material';
import { DecisionRow } from '../../components/decision/DecisionRow';
import { Card, Section, StatTile } from '../../components/common/Section';
import { flowColumns } from '../../components/layout/flowColumns';
import { PersonChip } from '../../components/common/Person';
import {
  EmptyState,
  ErrorState,
  ListSkeleton,
  TruncatedNote,
} from '../../components/common/states';
import { adminPollsKey } from '../../data/adminPollKeys';
import { getQueryState, subscribeQuery } from '../../data/query';
import { useDecisions, useNominations } from '../../hooks/useData';
import { decisionPath } from '../../routes/paths';
import { useSession } from '../../state/session';
import { formatCount, formatRelative } from '../../utils/format';
import {
  adminSummary,
  useSendingRejection,
  useSendingSignature,
  useUnusedInvites,
} from './homeData';
import { withMarkedName } from '../../components/common/markedText';

const TOP = 3;

const PollsWaiting = lazy(() => import('./PollsWaiting'));

/**
 * "N Minter Admin polls are waiting for your vote", once Decisions has read
 * them this session: until then nothing is read, decrypted or loaded for it.
 */
function PollsWaitingLine() {
  const session = useSession();
  const address = session.status === 'ready' ? session.address : '';
  const key = address ? adminPollsKey(address) : '__idle__';
  const read = useSyncExternalStore(
    (listener) => subscribeQuery(key, listener),
    () => getQueryState(key).data !== undefined
  );
  if (!address || !read) return null;
  return (
    <Suspense fallback={null}>
      <PollsWaiting address={address} />
    </Suspense>
  );
}

/** The open decisions as this admin's answers stand, with the ones on their way from this device. */
function useAdminSummary(publicKey: string) {
  const decisions = useDecisions(true);
  const sending = useSendingSignature();
  const rejecting = useSendingRejection();
  const data = decisions.data;
  return {
    decisions,
    data,
    summary: data ? adminSummary(data, publicKey, sending, rejecting) : null,
  };
}

/**
 * Waiting for your answer, the polls line, and nominations waiting for a first approval.
 * `columns`: Home in Full window on a wide screen, where the decisions sit side by side.
 */
export function AdminWaiting({
  publicKey,
  columns = false,
}: {
  publicKey: string;
  columns?: boolean;
}) {
  const { decisions, data, summary } = useAdminSummary(publicKey);
  const nominations = useNominations(true);
  const firstSignature = nominations.data?.open.filter((n) => n.state === 'waiting') ?? [];

  return (
    <>
      <Section
        title="Waiting for your answer"
        id="home-waiting"
        action={
          summary && summary.waiting.length > TOP ? (
            <Button component={RouterLink} to={decisionPath()} sx={{ minHeight: 44 }}>
              See all {summary.waiting.length}
            </Button>
          ) : undefined
        }
      >
        {!data ? (
          decisions.isError ? (
            <ErrorState
              compact
              title="Couldn't load the decisions."
              error={decisions.error}
              onRetry={() => void decisions.refetch()}
            />
          ) : (
            <ListSkeleton count={TOP} ring label="Loading the decisions" />
          )
        ) : summary && summary.waiting.length ? (
          <Box
            sx={
              columns
                ? {
                    ...flowColumns(360, { cards: Math.min(summary.waiting.length, TOP), max: 900 }),
                    alignItems: 'stretch',
                    gap: 1,
                  }
                : { display: 'flex', flexDirection: 'column', gap: 1 }
            }
          >
            {summary.waiting.slice(0, TOP).map((d) => (
              <DecisionRow key={d.signature} decision={d} now={data.now} myPublicKey={publicKey} />
            ))}
          </Box>
        ) : (
          <EmptyState
            title="Nothing is waiting for your answer"
            description="New nominations and proposals show up here as they arrive."
          />
        )}
        {data?.truncated ? <TruncatedNote what="the decisions" /> : null}
      </Section>

      <PollsWaitingLine />

      {firstSignature.length ? (
        <Section title="Waiting for a first approval" id="home-first">
          {/* As wide as a nomination card at most, so Review stays near the name it opens. */}
          <Card
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
              ...(columns ? { maxWidth: 900 } : null),
            }}
          >
            <Typography variant="body2" color="text.secondary">
              The first Minter Admin who approves creates the invite and starts the clock.
            </Typography>
            {firstSignature.slice(0, TOP).map((n) => {
              const by = n.nomination?.publisher;
              return (
                <Box
                  key={n.nominee}
                  sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}
                >
                  <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
                    <PersonChip
                      address={n.nominee}
                      name={n.nomineeName ?? undefined}
                      secondary={
                        by
                          ? withMarkedName(
                              `Nominated by ${by.name} ${formatRelative(n.publishedAt)}`,
                              by.name
                            )
                          : `Nominated ${formatRelative(n.publishedAt)}`
                      }
                    />
                  </Box>
                  <Button
                    component={RouterLink}
                    to={decisionPath()}
                    variant="outlined"
                    aria-label={`Review the nomination of ${n.nomineeName ?? n.nominee}`}
                    sx={{ minHeight: 44 }}
                  >
                    Review
                  </Button>
                </Box>
              );
            })}
            {firstSignature.length > TOP ? (
              <Typography variant="body2" color="text.secondary">
                And {firstSignature.length - TOP} more in Decisions.
              </Typography>
            ) : null}
          </Card>
        </Section>
      ) : null}
    </>
  );
}

/** Your activity: open decisions you approved, approved invites nobody used, Unusual approval route. */
export function AdminActivity({ publicKey }: { publicKey: string }) {
  const { summary } = useAdminSummary(publicKey);
  const unused = useUnusedInvites(true);

  return (
    <Section title="Your activity" id="home-activity">
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 1.5,
        }}
      >
        <StatTile
          value={
            !summary
              ? '…'
              : summary.open.length
                ? `${summary.signed} of ${summary.open.length}`
                : 'None'
          }
          label={
            summary && !summary.open.length
              ? 'Open decisions right now'
              : "Open decisions you've approved"
          }
        />
        <StatTile
          value={unused.count !== null ? formatCount(unused.count) : unused.error ? '–' : '…'}
          label="Approved invites not used"
          hint={
            unused.error && unused.count === null
              ? "Couldn't load"
              : // Their list is + Propose → Cancel an approved invite's (Simon, 2026-10-18).
                'Old ones: Propose → Cancel an approved invite'
          }
        />
      </Box>
      {summary && summary.unusual > 0 ? (
        <Alert
          severity="warning"
          action={
            <Button
              component={RouterLink}
              to={decisionPath()}
              color="inherit"
              sx={{ minHeight: 44 }}
            >
              Open
            </Button>
          }
        >
          <strong>Unusual approval route</strong> ({summary.unusual}). Check it with the other
          Minter Admins.
        </Alert>
      ) : null}
      {unused.truncated ? <TruncatedNote what="the member list" /> : null}
    </Section>
  );
}
