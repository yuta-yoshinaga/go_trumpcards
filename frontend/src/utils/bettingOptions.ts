/** Uses server-provided betting restrictions without inferring game rules. */
export function bettingOptions(state?: { fixedBetAmount?: number; allInAllowed?: boolean } | null) {
  return {
    fixedAmount: state?.fixedBetAmount && state.fixedBetAmount > 0 ? state.fixedBetAmount : undefined,
    allInDisabled: state?.allInAllowed === false,
  };
}
