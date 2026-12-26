import { useCallback } from 'react';
import { heartsApi } from '../api/gameApi';
import type { HeartsConfig } from '../types/card';
import { useResetConfigArgs } from './useResetConfigArgs';
import { useTrickGameBase } from './useTrickGameBase';

const HEARTS_RESET_LEADING = ['reset', undefined, undefined] as const;

/** Default Hearts game configuration. */
export const DEFAULT_HEARTS_CONFIG: HeartsConfig = {
  cpuDifficulty: 1,
  pointLimit: 100,
  omnibusJD: false,
};

/** CPU difficulty level options for Hearts. */
export const CPU_DIFFICULTY_OPTIONS = [
  { value: 0, label: 'Easy' },
  { value: 1, label: 'Normal' },
  { value: 2, label: 'Hard' },
] as const;

/** Available point limit options for Hearts. */
export const POINT_LIMIT_OPTIONS = [50, 100, 150, 200] as const;

/** Hook that manages Hearts game state and player actions. */
export function useHeartsGame() {
  const { exec, selectedCardIndices, config, setConfig, ...rest } = useTrickGameBase({
    apiFn: heartsApi.exec,
    defaultConfig: DEFAULT_HEARTS_CONFIG,
    getHint: (state) => state.hint ?? null,
  });

  const { resetArgs, onResetArgs } = useResetConfigArgs<Parameters<typeof heartsApi.exec>, typeof config>({
    leading: HEARTS_RESET_LEADING,
    config,
    setConfig,
  });

  const handlePass = useCallback(() => {
    exec('pass', selectedCardIndices);
  }, [exec, selectedCardIndices]);

  return { ...rest, exec, resetArgs, onResetArgs, heartsConfig: config, selectedCardIndices, handlePass };
}
