import { describe, expect, it } from 'vitest';
import { humanNetPayout } from './humanNetPayout';

describe('humanNetPayout', () => {
  it.each([
    { payouts: [12, -3], isHumanBanker: false, expected: 9 },
    { payouts: [12, -3], isHumanBanker: true, expected: -9 },
    { payouts: [4, -4], isHumanBanker: false, expected: 0 },
    { payouts: [], isHumanBanker: true, expected: 0 },
  ])('returns $expected for payouts $payouts and banker=$isHumanBanker', ({ payouts, isHumanBanker, expected }) => {
    expect(humanNetPayout(payouts, isHumanBanker)).toBe(expected);
  });
});
