import { madrassoApi } from '../api/gameApi';
import type { MadrassoConfig } from '../types/card';
import { useResetConfigArgs } from './useResetConfigArgs';
import { useTrickGameBase } from './useTrickGameBase';

const MADRASSO_RESET_LEADING = ['reset', undefined, undefined] as const;

/** Default Madrasso game configuration. */
export const DEFAULT_MADRASSO_CONFIG: MadrassoConfig = {
  cpuDifficulty: 1,
  targetPoints: 21,
};

/** CPU difficulty level options for Madrasso. */
export const CPU_DIFFICULTY_OPTIONS = [
  { value: 0, label: 'Easy' },
  { value: 1, label: 'Normal' },
  { value: 2, label: 'Hard' },
] as const;

/** Available target-point options for Madrasso. */
export const TARGET_POINTS_OPTIONS = [11, 21, 31, 41] as const;

/** Hook that manages Madrasso game state and player actions. */
export function useMadrassoGame() {
  const { config, setConfig, ...rest } = useTrickGameBase({
    apiFn: madrassoApi.exec,
    defaultConfig: DEFAULT_MADRASSO_CONFIG,
    getHint: (state) => state.hint ?? null,
  });

  const { resetArgs, onResetArgs } = useResetConfigArgs<Parameters<typeof madrassoApi.exec>, typeof config>({
    leading: MADRASSO_RESET_LEADING,
    config,
    setConfig,
  });

  return { ...rest, resetArgs, onResetArgs, madrassoConfig: config };
}
