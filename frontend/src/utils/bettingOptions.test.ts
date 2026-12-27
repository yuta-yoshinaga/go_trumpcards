import { describe, expect, it } from 'vitest';
import { bettingOptions } from './bettingOptions';

describe('bettingOptions', () => {
  it('uses only positive fixed amounts and explicit all-in restrictions', () => {
    expect(bettingOptions()).toEqual({ fixedAmount: undefined, allInDisabled: false });
    expect(bettingOptions({ fixedBetAmount: 0 })).toEqual({ fixedAmount: undefined, allInDisabled: false });
    expect(bettingOptions({ fixedBetAmount: 40, allInAllowed: false })).toEqual({
      fixedAmount: 40,
      allInDisabled: true,
    });
  });
});
