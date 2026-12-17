import { describe, expect, it } from 'vitest';
import type { ConsideringPerson } from '../../rules/considering';
import { withConsidering } from './answerPeople';

const person = (address: string, note: string | null = null): ConsideringPerson => ({
  address,
  name: `Admin ${address}`,
  note,
  publishedAt: 1,
});

describe('Considering beside the answers', () => {
  it('shows an admin who answered and then reconsidered once, under their answer', () => {
    const columns = withConsidering(
      {
        approved: [{ address: 'QA' }, { address: 'QB', confirming: true }],
        rejected: [{ address: 'QR', hadApproved: true }],
      },
      [person('QR', 'Looking again.'), person('QB'), person('QC', 'Reading the thread.')]
    );
    expect(columns.rejected).toEqual([
      { address: 'QR', hadApproved: true, reconsidering: true, note: 'Looking again.' },
    ]);
    expect(columns.approved).toEqual([
      { address: 'QA' },
      { address: 'QB', confirming: true, reconsidering: true, note: null },
    ]);
    expect(columns.considering).toEqual([
      { address: 'QC', name: 'Admin QC', note: 'Reading the thread.' },
    ]);
  });

  it('keeps everyone in Considering while nobody has answered', () => {
    const columns = withConsidering({ approved: [], rejected: [] }, [person('QA'), person('QB')]);
    expect(columns.considering.map((p) => p.address)).toEqual(['QA', 'QB']);
    expect(columns.approved).toEqual([]);
    expect(columns.rejected).toEqual([]);
  });
});
