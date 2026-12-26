import { useCallback } from 'react';
import { callBreakApi } from '../api/gameApi';
import type { CallBreakConfig } from '../types/card';
import { useResetConfigArgs } from './useResetConfigArgs';
import { useTrickGameBase } from './useTrickGameBase';

const CALLBREAK_RESET_LEADING = ['reset', undefined, undefined] as const;

/** Default Call Break game configuration (5 fixed rounds, Normal CPU). */
export const DEFAULT_CALLBREAK_CONFIG: CallBreakConfig = {
  cpuDifficulty: 1,
  maxRounds: 5,
};

/** CPU difficulty level options for Call Break. */
export const CALLBREAK_CPU_DIFFICULTY_OPTIONS = [
  { value: 0, label: 'Easy' },
  { value: 1, label: 'Normal' },
  { value: 2, label: 'Hard' },
] as const;

/** Total-round options for Call Break (default 5 = standard rule). */
export const CALLBREAK_MAX_ROUNDS_OPTIONS = [3, 5, 7, 10] as const;

/** Hook that manages Call Break game state, bidding, and player actions. */
export function useCallBreakGame() {
  const { exec, config, setConfig, ...rest } = useTrickGameBase({
    apiFn: callBreakApi.exec,
    defaultConfig: DEFAULT_CALLBREAK_CONFIG,
    getHint: (state) => state.hint ?? null,
  });

  const { resetArgs, onResetArgs } = useResetConfigArgs<Parameters<typeof callBreakApi.exec>, typeof config>({
    leading: CALLBREAK_RESET_LEADING,
    config,
    setConfig,
  });

  const handleBid = useCallback(
    (bid: number) => {
      exec('bid', bid);
    },
    [exec],
  );

  return { ...rest, exec, resetArgs, onResetArgs, callBreakConfig: config, handleBid };
}
