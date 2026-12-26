import { useCallback, useEffect } from 'react';
import { baccaratbanqueApi } from '../api/gameApi';
import { useGameApi } from './useGameApi';
import { useGameConfig } from './useGameConfig';
import { useResetConfigArgs } from './useResetConfigArgs';

const BACCARAT_BANQUE_RESET_LEADING = ['reset'] as const;

/** Default Baccarat Banque settings. */
export const DEFAULT_BACCARAT_BANQUE_CONFIG = { cpuDifficulty: 1, startChips: 1000, betAmount: 50 };

/** Available CPU difficulty levels for Baccarat Banque. */
export const BACCARAT_BANQUE_DIFFICULTY_OPTIONS = [0, 1, 2] as const;

/** Available starting chip amounts for Baccarat Banque. */
export const BACCARAT_BANQUE_START_CHIPS_OPTIONS = [500, 1000, 5000] as const;

/** Available per-tableau bet amounts for Baccarat Banque. */
export const BACCARAT_BANQUE_BET_AMOUNT_OPTIONS = [10, 50, 100, 500] as const;

/** Manages Baccarat Banque state and settings. */
export function useBaccaratBanqueGame() {
  const { config, setConfig, handleConfigChange } = useGameConfig(DEFAULT_BACCARAT_BANQUE_CONFIG);
  const game = useGameApi(baccaratbanqueApi.exec);
  useEffect(() => {
    void game.exec('reset');
  }, [game.exec]);
  const { resetArgs, onResetArgs } = useResetConfigArgs<Parameters<typeof baccaratbanqueApi.exec>, typeof config>({
    leading: BACCARAT_BANQUE_RESET_LEADING,
    config,
    setConfig,
  });
  const handleResetWithConfig = useCallback(() => {
    void game.exec(...resetArgs());
  }, [game.exec, resetArgs]);
  return { ...game, config, handleConfigChange, handleResetWithConfig, resetArgs, onResetArgs };
}
