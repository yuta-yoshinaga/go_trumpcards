import { useCallback } from 'react';
import { type BeziqueConfigInput, beziqueApi } from '../api/gameApi';
import { useCardSelection } from './useCardSelection';
import { useGameApi } from './useGameApi';
import { useGameConfig } from './useGameConfig';
import { useResetConfigArgs } from './useResetConfigArgs';

const BEZIQUE_RESET_LEADING = ['reset'] as const;

/** Default Bezique game configuration. */
export const DEFAULT_BEZIQUE_CONFIG: Required<BeziqueConfigInput> = {
  targetScore: 1000,
};

/** Available target-score options for Bezique (first player to reach wins). */
export const TARGET_SCORE_OPTIONS = [500, 1000, 1500] as const;

/**
 * Hook that manages Bezique game state, the play action, meld declaration /
 * skip during the Meld phase, and deal advancement.
 *
 * Bezique is a 2-player ancestor of Pinochle played with a 64-card deck. While
 * the stock remains (phase 1), the trick winner may declare one meld for points
 * or skip; both then draw. When the stock empties, phase 2 is strict must-follow
 * with no melds and a +10 last-trick bonus. Scores accumulate across deals to a
 * target (default 1000); the higher total wins.
 */
export function useBeziqueGame() {
  const { selected: selectedCardIndices, toggle: toggleCard, clear: clearSelection } = useCardSelection();
  const { config, setConfig, handleConfigChange } = useGameConfig<Required<BeziqueConfigInput>>(DEFAULT_BEZIQUE_CONFIG);

  const onSuccess = useCallback(() => {
    clearSelection();
  }, [clearSelection]);

  const { state, loading, error, exec, retry } = useGameApi(beziqueApi.exec, { onSuccess });

  const { resetArgs, onResetArgs } = useResetConfigArgs<
    Parameters<typeof beziqueApi.exec>,
    Required<BeziqueConfigInput>
  >({
    leading: BEZIQUE_RESET_LEADING,
    config,
    setConfig,
    wrap: true,
  });

  /** Resets the game, applying the current config. */
  const reset = useCallback(() => {
    void exec(...resetArgs());
  }, [exec, resetArgs]);

  /** Plays the single currently-selected card in the Play phase. */
  const handlePlay = useCallback(() => {
    if (selectedCardIndices.length !== 1) return;
    void exec('play', { cardIndex: selectedCardIndices[0] });
  }, [exec, selectedCardIndices]);

  /** Declares the meld at the given index during the Meld phase. */
  const handleMeld = useCallback(
    (meldIndex: number) => {
      void exec('meld', { meldIndex });
    },
    [exec],
  );

  /** Skips declaring a meld during the Meld phase. */
  const handleSkipMeld = useCallback(() => {
    void exec('skip');
  }, [exec]);

  /** Advances to the next deal after a round (deal) ends. */
  const handleNextRound = useCallback(() => {
    void exec('next');
  }, [exec]);

  return {
    state,
    loading,
    error,
    exec,
    retry,
    beziqueConfig: config,
    handleConfigChange,
    selectedCardIndices,
    toggleCard,
    clearSelection,
    reset,
    resetArgs,
    onResetArgs,
    handlePlay,
    handleMeld,
    handleSkipMeld,
    handleNextRound,
  };
}
