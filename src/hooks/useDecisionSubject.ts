/**
 * Who a MINTER decision is about. Core's JSON leaves the invitee out of a
 * cancelled invite, so for those the transaction's raw bytes are read once
 * (key `txraw:<signature>`, kept for the session, shared with the
 * Decisions queue), only for a row on screen: History's events and the
 * Explorer's decisions and answers. `enabled` false holds the read (a row
 * not near the screen yet).
 */
import { getCancelInviteTarget } from '../data/txs';
import { useQuery } from './useQuery';

/** A decision or a History event: its kind, who it is about when known, and its signature. */
export interface DecisionSubjectOf {
  kind: string;
  subject: string | null;
  signature: string;
}

export function useDecisionSubject(decision: DecisionSubjectOf, enabled = true): string | null {
  const missing = decision.kind === 'cancelInvite' && !decision.subject;
  const target = useQuery(missing && enabled ? `txraw:${decision.signature}` : null, () =>
    getCancelInviteTarget(decision.signature)
  );
  return decision.subject ?? target.data?.invitee ?? null;
}
