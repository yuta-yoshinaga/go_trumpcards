import { describe, expect, it } from 'vitest';
import { bettingOptions } from './bettingOptions';

describe('bettingOptions', () => {
  it('uses only positive fixed amounts and explicit all-in restrictions', () => {
    expect(bettingOptions()).toEqual({ betOpen: false, fixedAmount: undefined, allInDisabled: false });
    expect(bettingOptions({ fixedBetAmount: 0 })).toEqual({
      betOpen: false,
      fixedAmount: undefined,
      allInDisabled: false,
    });
    expect(bettingOptions({ fixedBetAmount: 40, allInAllowed: false })).toEqual({
      betOpen: false,
      fixedAmount: 40,
      allInDisabled: true,
    });
  });

  it.each([
    [0, false],
    [20, true],
    [undefined, false],
  ])('sets betOpen for lastBet %s', (lastBet, betOpen) => {
    expect(bettingOptions({ lastBet }).betOpen).toBe(betOpen);
  });
});
