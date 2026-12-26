import { trappolaApi } from '../api/gameApi';
import type { TrappolaConfig } from '../types/card';
import { useResetConfigArgs } from './useResetConfigArgs';
import { useTrickGameBase } from './useTrickGameBase';

const TRAPPOLA_RESET_LEADING = ['reset', undefined, undefined] as const;

/** Default Trappola game configuration. */
export const DEFAULT_TRAPPOLA_CONFIG: TrappolaConfig = {
  cpuDifficulty: 1,
  targetPoints: 21,
};

/** CPU difficulty level options for Trappola. */
export const CPU_DIFFICULTY_OPTIONS = [
  { value: 0, label: 'Easy' },
  { value: 1, label: 'Normal' },
  { value: 2, label: 'Hard' },
] as const;

/** Available target-point options for Trappola. */
export const TARGET_POINTS_OPTIONS = [11, 21, 31, 41] as const;

/** Hook that manages Trappola game state and player actions. */
export function useTrappolaGame() {
  const { config, setConfig, ...rest } = useTrickGameBase({
    apiFn: trappolaApi.exec,
    defaultConfig: DEFAULT_TRAPPOLA_CONFIG,
    getHint: (state) => state.hint ?? null,
  });

  const { resetArgs, onResetArgs } = useResetConfigArgs<Parameters<typeof trappolaApi.exec>, typeof config>({
    leading: TRAPPOLA_RESET_LEADING,
    config,
    setConfig,
  });

  return { ...rest, resetArgs, onResetArgs, trappolaConfig: config };
}
