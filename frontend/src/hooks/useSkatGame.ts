import { useCallback, useEffect, useState } from 'react';
import { skatApi } from '../api/gameApi';
import type { SkatConfig, SkatHint } from '../types/card';
import { useCardSelection } from './useCardSelection';
import { useGameApi } from './useGameApi';
import { useGameConfig } from './useGameConfig';
import { useHintRequest } from './useHintRequest';

/** Default Skat game configuration. */
export const DEFAULT_SKAT_CONFIG: SkatConfig = {
  cpuDifficulty: 1,
  targetScore: 500,
};

/** CPU difficulty options for Skat. */
export const CPU_DIFFICULTY_OPTIONS = [
  { value: 0, label: 'Easy' },
  { value: 1, label: 'Normal' },
  { value: 2, label: 'Hard' },
] as const;

/** Available target-score options. */
export const TARGET_SCORE_OPTIONS = [100, 250, 500, 1000] as const;

/** Hook that manages Skat game state and player actions. */
export function useSkatGame() {
  const { selected: selectedCardIndices, toggle: toggleCard, clear: clearSelection } = useCardSelection();
  const { config: skatConfig, handleConfigChange } = useGameConfig<SkatConfig>(DEFAULT_SKAT_CONFIG);
  const [hint, setHint] = useState<SkatHint | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);

  const onSuccess = useCallback(() => {
    clearSelection();
    setHint(null);
  }, [clearSelection]);

  const { state, loading, error, exec: dispatch, retry } = useGameApi(skatApi.exec, { onSuccess });

  /** Resets the game, applying the current config (CPU difficulty, target score). */
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback((): Parameters<typeof skatApi.exec> => ['reset', { config: skatConfig }], [skatConfig]);
  const reset = useCallback(() => {
    dispatch(...resetArgs());
  }, [dispatch, resetArgs]);

  // Fetch a fresh game on mount using the initial (default) config.
  // biome-ignore lint/correctness/useExhaustiveDependencies: run reset once on mount with the initial config.
  useEffect(() => {
    reset();
  }, []);

  const handleBid = useCallback(
    (accept: boolean) => {
      dispatch('bid', { accept });
    },
    [dispatch],
  );

  const handlePickSkat = useCallback(
    (pickup: boolean) => {
      dispatch('pickskat', { pickup });
    },
    [dispatch],
  );

  const handleDiscard = useCallback(() => {
    if (selectedCardIndices.length !== 2) return;
    dispatch('discard', { discardA: selectedCardIndices[0], discardB: selectedCardIndices[1] });
  }, [dispatch, selectedCardIndices]);

  const handleDeclareGame = useCallback(
    (gameType: number, trumpSuit?: number) => {
      dispatch('game', { gameType, trumpSuit });
    },
    [dispatch],
  );

  const handlePlay = useCallback(() => {
    if (selectedCardIndices.length !== 1) return;
    dispatch('play', { cardIndex: selectedCardIndices[0] });
  }, [dispatch, selectedCardIndices]);

  const handleNextTrick = useCallback(() => {
    dispatch('next');
  }, [dispatch]);

  const handleNextRound = useCallback(() => {
    dispatch('nextround');
  }, [dispatch]);

  const handleHint = useHintRequest({
    fetchHint: () => skatApi.exec('hint'),
    selectHint: (res) => res.hint,
    setHint,
    setHintError,
    setHintLoading,
  });

  return {
    state,
    loading,
    error,
    hint,
    hintError,
    hintLoading,
    dispatch,
    skatConfig,
    reset,
    selectedCardIndices,
    toggleCard,
    clearSelection,
    handleConfigChange,
    handleBid,
    handlePickSkat,
    handleDiscard,
    handleDeclareGame,
    handlePlay,
    handleNextTrick,
    handleNextRound,
    handleHint,
    retry,
    resetArgs,
  };
}
