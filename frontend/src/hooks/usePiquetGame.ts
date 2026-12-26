import { useCallback, useEffect } from 'react';
import { piquetApi } from '../api/gameApi';
import type { PiquetConfig } from '../types/card';
import { useGameApi } from './useGameApi';
import { useGameConfig } from './useGameConfig';

/** Default Piquet game configuration. */
export const DEFAULT_PIQUET_CONFIG: PiquetConfig = {
  dealsPerPartie: 6,
};

/** Hook that manages Piquet game state and player actions. */
export function usePiquetGame() {
  const { config: piquetConfig, handleConfigChange } = useGameConfig<PiquetConfig>(DEFAULT_PIQUET_CONFIG);

  const { state, loading, error, exec: rawExec, retry } = useGameApi(piquetApi.exec);

  const gameExec = useCallback((...args: Parameters<typeof rawExec>) => rawExec(...args), [rawExec]);

  useEffect(() => {
    gameExec('reset', undefined, undefined, DEFAULT_PIQUET_CONFIG);
  }, [gameExec]);

  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof piquetApi.exec> => ['reset', undefined, undefined, piquetConfig],
    [piquetConfig],
  );
  const handleReset = useCallback(() => {
    gameExec(...resetArgs());
  }, [gameExec, resetArgs]);

  const handleExchangeElder = useCallback(
    (discardIndices: number[]) => {
      gameExec('e', undefined, discardIndices);
    },
    [gameExec],
  );

  const handleExchangeYounger = useCallback(
    (discardIndices: number[]) => {
      gameExec('y', undefined, discardIndices);
    },
    [gameExec],
  );

  const handleResolveDeclaration = useCallback(() => {
    gameExec('d');
  }, [gameExec]);

  const handlePlay = useCallback(
    (cardIndex: number) => {
      gameExec('p', cardIndex);
    },
    [gameExec],
  );

  const handleNextDeal = useCallback(() => {
    gameExec('nd');
  }, [gameExec]);

  const handleHint = useCallback(() => {
    gameExec('h');
  }, [gameExec]);

  return {
    state,
    loading,
    error,
    exec: rawExec,
    piquetConfig,
    handleConfigChange,
    handleReset,
    handleExchangeElder,
    handleExchangeYounger,
    handleResolveDeclaration,
    handlePlay,
    handleNextDeal,
    handleHint,
    retry,
    resetArgs,
  };
}
