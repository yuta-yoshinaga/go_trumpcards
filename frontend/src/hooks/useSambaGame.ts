import { useCallback, useEffect, useState } from 'react';
import { sambaApi } from '../api/gameApi';
import type { SambaConfig } from '../types/card';
import { useCardSelection } from './useCardSelection';
import { useGameApi } from './useGameApi';
import { useGameConfig } from './useGameConfig';
import { useResetConfigArgs } from './useResetConfigArgs';

const SAMBA_RESET_LEADING = ['reset', undefined] as const;

/** Default Samba game configuration. */
export const DEFAULT_SAMBA_CONFIG: SambaConfig = {
  cpuDifficulty: 1,
  pointLimit: 10000,
};

/** CPU difficulty level options for Samba. */
export const CPU_DIFFICULTY_OPTIONS = [
  { value: 0, label: 'Easy' },
  { value: 1, label: 'Normal' },
  { value: 2, label: 'Hard' },
] as const;

/** Available point limit options for Samba (Samba is played to a higher target than Canasta). */
export const POINT_LIMIT_OPTIONS = [5000, 7500, 10000, 15000] as const;

/** Hook that manages Samba game state and player actions. */
export function useSambaGame() {
  const { selected: selectedCardIndices, toggle: toggleCard, clear: clearSelection } = useCardSelection();
  const [meldGroups, setMeldGroups] = useState<number[][]>([]);
  const { config: sambaConfig, setConfig, handleConfigChange } = useGameConfig<SambaConfig>(DEFAULT_SAMBA_CONFIG);

  const { resetArgs, onResetArgs } = useResetConfigArgs<Parameters<typeof sambaApi.exec>, SambaConfig>({
    leading: SAMBA_RESET_LEADING,
    config: sambaConfig,
    setConfig,
  });

  const onSuccess = useCallback(() => {
    clearSelection();
    setMeldGroups([]);
  }, [clearSelection]);
  const { state, loading, error, exec: rawExec, retry } = useGameApi(sambaApi.exec, { onSuccess });

  const gameExec = useCallback((...args: Parameters<typeof rawExec>) => rawExec(...args), [rawExec]);

  useEffect(() => {
    gameExec('reset', undefined, DEFAULT_SAMBA_CONFIG);
  }, [gameExec]);

  const handleDrawStock = useCallback(() => {
    gameExec('drawstock');
  }, [gameExec]);

  const handleDrawDiscard = useCallback(() => {
    if (selectedCardIndices.length !== 2) return;
    gameExec('drawdiscard', undefined, undefined, selectedCardIndices);
  }, [gameExec, selectedCardIndices]);

  const handleMeldSelected = useCallback(() => {
    if (meldGroups.length === 0) {
      if (selectedCardIndices.length < 3) return;
      gameExec('meld', undefined, undefined, undefined, [selectedCardIndices]);
      return;
    }
    if (selectedCardIndices.length >= 3) return;
    gameExec('meld', undefined, undefined, undefined, meldGroups);
  }, [gameExec, meldGroups, selectedCardIndices]);

  const handleAddMeldGroup = useCallback(() => {
    if (selectedCardIndices.length < 3) return;
    setMeldGroups((groups) => [...groups, selectedCardIndices]);
    clearSelection();
  }, [clearSelection, selectedCardIndices]);

  const handleRemoveMeldGroup = useCallback((groupIndex: number) => {
    setMeldGroups((groups) => groups.filter((_, index) => index !== groupIndex));
  }, []);

  const handleSkipMeld = useCallback(() => {
    gameExec('skipmeld');
  }, [gameExec]);

  const handleDiscard = useCallback(() => {
    if (selectedCardIndices.length !== 1) return;
    gameExec('discard', selectedCardIndices[0]);
  }, [gameExec, selectedCardIndices]);

  const handleGoOut = useCallback(() => {
    gameExec('goout');
  }, [gameExec]);

  const handleNextRound = useCallback(() => {
    gameExec('nextround');
  }, [gameExec]);

  return {
    state,
    loading,
    error,
    gameExec,
    sambaConfig,
    resetArgs,
    onResetArgs,
    handleConfigChange,
    selectedCardIndices,
    meldGroups,
    toggleCard,
    clearSelection,
    handleDrawStock,
    handleDrawDiscard,
    handleMeldSelected,
    handleAddMeldGroup,
    handleRemoveMeldGroup,
    handleSkipMeld,
    handleDiscard,
    handleGoOut,
    handleNextRound,
    retry,
  };
}
