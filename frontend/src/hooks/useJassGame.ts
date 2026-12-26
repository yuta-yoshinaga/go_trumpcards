import { useCallback } from 'react';
import { jassApi } from '../api/gameApi';
import type { JassConfig } from '../types/card';
import { useResetConfigArgs } from './useResetConfigArgs';
import { useTrickGameBase } from './useTrickGameBase';

const JASS_RESET_LEADING = ['reset', undefined, undefined] as const;

/** Default Jass (Schieber) game configuration. */
export const DEFAULT_JASS_CONFIG: JassConfig = {
  cpuDifficulty: 1,
  targetScore: 1000,
  lastTrickBonus: 5,
  enableWeis: true,
};

/** CPU difficulty level options for Jass. */
export const CPU_DIFFICULTY_OPTIONS = [
  { value: 0, label: 'Easy' },
  { value: 1, label: 'Normal' },
  { value: 2, label: 'Hard' },
] as const;

/** Available target-score options for Jass. */
export const TARGET_SCORE_OPTIONS = [500, 1000, 1500, 2500] as const;

/** Hook that manages Jass (Schieber) game state and player actions. */
export function useJassGame() {
  const { exec, config, setConfig, ...rest } = useTrickGameBase({
    apiFn: jassApi.exec,
    defaultConfig: DEFAULT_JASS_CONFIG,
    getHint: (state) => state.hint ?? null,
  });

  const { resetArgs, onResetArgs } = useResetConfigArgs<Parameters<typeof jassApi.exec>, typeof config>({
    leading: JASS_RESET_LEADING,
    config,
    setConfig,
  });

  const handleCallTrump = useCallback(
    (suit: number) => {
      void (exec as unknown as (command: string, s?: number) => Promise<void>)('calltrump', suit);
    },
    [exec],
  );

  const handleSchieben = useCallback(() => {
    void (exec as unknown as (command: string) => Promise<void>)('schieben');
  }, [exec]);

  return { ...rest, exec, resetArgs, onResetArgs, jassConfig: config, handleCallTrump, handleSchieben };
}
