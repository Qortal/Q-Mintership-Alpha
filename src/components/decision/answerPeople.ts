/**
 * A decision's answers as its columns show them (AnswerColumns): each Minter
 * Admin's latest confirmed answer, then the ones still on their way
 * ("confirming…"), with an answer that replaced the admin's own other one
 * marked (had approved first, had rejected first), and Considering beside
 * them, each admin once.
 * Shared by the decision and nomination cards, so both say the same.
 */
import type { ConsideringPerson } from '../../rules/considering';
import type { SignerDecision, Tally } from '../../rules/tally';
import type { AnswerPerson } from './AnswerColumns';

type Known = SignerDecision & { address: string };

function known(rows: readonly SignerDecision[]): Known[] {
  return rows.filter((x): x is Known => Boolean(x.address));
}

/**
 * Who approved and who rejected, from a tally. `nameOf` gives a name the
 * caller already has (null: none), or undefined to let the chip look it up.
 */
export function tallyPeople(
  tally: Pick<Tally, 'approvals' | 'rejections' | 'inFlight'> | null | undefined,
  nameOf: (address: string) => string | null | undefined = () => undefined
): { approved: AnswerPerson[]; rejected: AnswerPerson[] } {
  if (!tally) return { approved: [], rejected: [] };
  const person = (address: string): AnswerPerson => ({ address, name: nameOf(address) });
  return {
    approved: [
      ...known(tally.approvals).map((x) => ({
        ...person(x.address),
        hadRejected: Boolean(x.hadRejected),
      })),
      ...known(tally.inFlight.filter((x) => x.approval)).map((x) => ({
        ...person(x.address),
        confirming: true,
        hadRejected: tally.rejections.some((r) => r.address === x.address),
      })),
    ],
    rejected: [
      ...known(tally.rejections).map((x) => ({ ...person(x.address), hadApproved: x.withdrew })),
      ...known(tally.inFlight.filter((x) => !x.approval)).map((x) => ({
        ...person(x.address),
        confirming: true,
        hadApproved: tally.approvals.some((a) => a.address === x.address),
      })),
    ],
  };
}

/**
 * The answer columns with Considering beside them, each admin once. One who
 * answered and then marked it again (a Considering record after the answer,
 * from earlier versions' Reconsidering or another app) stays under their answer,
 * which still counts, marked "reconsidering" with their note; Considering keeps
 * the admins who haven't answered (Simon, 2026-12-15: an admin who rejected and
 * then reconsidered showed under both Rejected and Considering).
 */
export function withConsidering(
  answers: { approved: AnswerPerson[]; rejected: AnswerPerson[] },
  considering: readonly ConsideringPerson[]
): { approved: AnswerPerson[]; rejected: AnswerPerson[]; considering: AnswerPerson[] } {
  const answered = new Set([...answers.approved, ...answers.rejected].map((p) => p.address));
  const again = new Map(
    considering.filter((p) => answered.has(p.address)).map((p) => [p.address, p])
  );
  const mark = (p: AnswerPerson): AnswerPerson => {
    const c = again.get(p.address);
    return c ? { ...p, reconsidering: true, note: c.note } : p;
  };
  return {
    approved: answers.approved.map(mark),
    rejected: answers.rejected.map(mark),
    considering: considering
      .filter((p) => !answered.has(p.address))
      .map((p) => ({ address: p.address, name: p.name, note: p.note })),
  };
}
