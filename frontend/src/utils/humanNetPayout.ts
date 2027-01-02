/** Returns the human's net payout from seat payouts, reversing the total for a human banker. */
export function humanNetPayout(payouts: number[], isHumanBanker: boolean): number {
  const total = payouts.reduce((sum, payout) => sum + payout, 0);
  return total === 0 ? 0 : isHumanBanker ? -total : total;
}
