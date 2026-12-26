import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { montecarloApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useBreakpoint, useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { isRejectedAction, useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useGiveUpConfirm } from '../hooks/useGiveUpConfirm';
import { useMountReset } from '../hooks/useMountReset';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { useSound } from '../providers/SoundProvider';
import { btnDanger, btnOutline, btnPrimary, focusRingWhite } from '../styles/buttonStyles';
import { DESKTOP_COMPACT_CARD_WIDTH } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { MonteCarloResponse } from '../types/card';
import { MonteCarloPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { MONTECARLO_HELP, parseMonteCarloCommand } from '../utils/cli/commands/montecarloCommands';
import { formatMonteCarloState } from '../utils/cli/formatters/montecarloFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import type { MonteCarloCellPos } from '../utils/monteCarloRules';
import { canMonteCarloDeal, canMonteCarloUndo, isMonteCarloAdjacent } from '../utils/monteCarloRules';
import { hintCheckboxItem } from '../utils/settingsItems';

const SIZE = 5;

const MC_PHASE_KEYS: Readonly<Record<number, string>> = {
  [MonteCarloPhase.PLAYING]: 'playing',
  [MonteCarloPhase.GAME_CLEAR]: 'gameClear',
  [MonteCarloPhase.GAME_OVER]: 'gameOver',
};

/** Monte Carlo Solitaire tutorial step definitions. */
const MC_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="mc-board"]',
    messageKey: 'tutorial.board',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="mc-board"]',
    messageKey: 'tutorial.remove',
    placement: 'top',
    advanceOn: 'next',
  },
  { target: '[data-tutorial="mc-deal"]', messageKey: 'tutorial.deal', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="mc-controls"]', messageKey: 'tutorial.controls', placement: 'top', advanceOn: 'next' },
];

/** Renders the Monte Carlo Solitaire game page. */
export const MonteCarloPage = withTutorial(MonteCarloPageContent, 'montecarlo', MC_TUTORIAL_STEPS);

/** Inner content of the Monte Carlo Solitaire page. */
function MonteCarloPageContent() {
  const {
    t,
    tc,
    actionLog,
    showActionLog,
    hideActionLog,
    confirmOpen,
    requestConfirm,
    confirmReset,
    cancelReset,
    giveUpConfirmOpen,
    requestGiveUpConfirm,
    confirmGiveUp,
    cancelGiveUp,
  } = useGamePageSetup('montecarlo');
  const { cardWidth } = useCardDimensions();
  const isLargeDesktop = useBreakpoint() === 'largeDesktop';
  const effectiveCardWidth = isLargeDesktop ? DESKTOP_COMPACT_CARD_WIDTH : cardWidth;
  const { playSound } = useSound();
  const pendingPairToast = useRef(false);
  const {
    state,
    loading,
    error,
    exec: execApi,
    retry,
  } = useGameApi(montecarloApi.exec, {
    // Wait for the server's successful response before showing the removal toast.
    // Local pair validation alone cannot confirm that the pair was removed.
    onSuccess: (response, args) => {
      if (args[0] === 'remove') {
        if (pendingPairToast.current && !isRejectedAction(response)) flashPairRemoved();
        pendingPairToast.current = false;
      }
    },
  });
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('montecarlo', state);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('montecarlo');
  const cliConfig: CliGameConfig<MonteCarloResponse, Parameters<typeof montecarloApi.exec>> = useMemo(
    () => ({
      gameName: 'montecarlo',
      parseCommand: (input: string) => parseMonteCarloCommand(input, state),
      formatResponse: formatMonteCarloState,
      helpText: MONTECARLO_HELP,
    }),
    [state],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(execApi);
  const phaseNames = usePhaseNames('montecarlo', MC_PHASE_KEYS);

  const [selected, setSelected] = useState<MonteCarloCellPos | null>(null);
  const [pairRemoved, setPairRemoved] = useState(false);
  const [pairAnnouncement, setPairAnnouncement] = useState('');
  const pairToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear the success toast timer on unmount to avoid setting state after teardown.
  useEffect(() => () => clearTimeout(pairToastTimer.current ?? undefined), []);

  const flashPairRemoved = useCallback(() => {
    setPairAnnouncement(t('pairRemoved'));
    setPairRemoved(true);
    clearTimeout(pairToastTimer.current ?? undefined);
    // Clearing the announcement too lets the next removal re-announce the same text.
    pairToastTimer.current = setTimeout(() => {
      setPairRemoved(false);
      setPairAnnouncement('');
    }, 1000);
  }, [t]);

  const isPlaying = state?.phase === MonteCarloPhase.PLAYING;
  const isGameClear = state?.phase === MonteCarloPhase.GAME_CLEAR;
  const isGameOver = state?.phase === MonteCarloPhase.GAME_OVER;
  const gameEnded = isGameClear || isGameOver;

  const focusNextAction = useCallback(() => {
    const remainingCard = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid^="mc-cell-"]')).find(
      (button) => !button.disabled && button.querySelector('img'),
    );
    const fallback = document.querySelector<HTMLButtonElement>(
      '[data-testid="mc-deal-button"]:not(:disabled), [data-testid="mc-undo-button"]:not(:disabled), [data-tutorial="mc-controls"] button:not(:disabled)',
    );
    (remainingCard ?? fallback)?.focus();
  }, []);

  const handleCellClick = useCallback(
    (row: number, col: number) => {
      if (!state || !isPlaying) return;
      const cell = state.board[row]?.[col];
      if (!cell?.card) {
        // Empty cell — clear any selection but do not call the API.
        setSelected(null);
        return;
      }
      if (!selected) {
        setSelected({ row, col });
        return;
      }
      if (selected.row === row && selected.col === col) {
        setSelected(null);
        return;
      }
      // Two cells chosen. Send the remove request (server validates adjacency + rank).
      const firstCard = state.board[selected.row]?.[selected.col]?.card;
      const isValidPair =
        firstCard != null && firstCard.value === cell.card.value && isMonteCarloAdjacent(selected, { row, col });
      pendingPairToast.current = isValidPair;
      void execApi('remove', selected.row, selected.col, row, col).then(() => setTimeout(focusNextAction, 0));
      setSelected(null);
    },
    [execApi, focusNextAction, isPlaying, selected, state],
  );

  const handleDeal = useCallback(() => {
    void execApi('deal');
    setSelected(null);
    playSound('shuffle');
  }, [execApi, playSound]);

  const handleUndo = useCallback(() => {
    void execApi('undo');
    setSelected(null);
  }, [execApi]);

  const handleGiveUp = useCallback(() => {
    void execApi('giveup');
    setSelected(null);
  }, [execApi]);

  // Give-up is irreversible, so route both the button and the `g` key through
  // the confirm dialog — matching reset's guard (issue #2099).
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);

  const handleManualReset = useCallback(() => {
    hideActionLog();
    void execApi('reset');
    setSelected(null);
  }, [execApi, hideActionLog]);

  const dealHintActive = frontendHintEnabled && frontendHint?.targetAction === 'deal';

  // Server count of removable (adjacent, same-rank) pairs; 0 means it's time to Deal.
  const removablePairs = state ? state.removablePairs : 0;
  // **山札が尽きたら「配る」は押せない (#4796)。**姉妹の Wasp / Spiderette は
  // stockCount === 0 を明示的にガードしている。ドメインも「隣接ペアなし かつ
  // 山札0 かつ 圧縮の余地なし」で手詰まりと判定するので、この状態は実際に起きる。
  const canDeal = canMonteCarloDeal(state);
  const canUndo = canMonteCarloUndo(state);
  // **山札が0なら警告リングも点けない。**無効な操作を「押せ」と誘導することに
  // なるため。
  const noRemovablePairs = isPlaying && removablePairs === 0 && canDeal;

  return (
    <GamePageShell
      title={tc('nav.montecarlo')}
      gameThemeBg={gameTheme.montecarlo.bg}
      phaseName={state ? phaseNames[state.phase] : ''}
      gamePath="/montecarlo"
      gameEndFlag={!state || gameEnded}
      winShow={isGameClear}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      giveUpConfirmOpen={giveUpConfirmOpen}
      confirmGiveUp={confirmGiveUp}
      cancelGiveUp={cancelGiveUp}
      headerExtra={
        <>
          {state && (
            <span className="font-mono text-xs">
              {t('label.stockCount')}: {state.stockCount} | {t('label.removedCount')}: {state.removedCount}/52 |{' '}
              {t('label.dealCount')}: {state.dealCount}
            </span>
          )}
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
    >
      <div role="status" aria-live="polite" data-testid="mc-pair-announcement" className="sr-only">
        {pairAnnouncement}
      </div>
      {!state ? (
        <>
          <GameSkeleton
            gameKey="montecarlo"
            layout={{ kind: 'card-grid', count: 25, cols: 'repeat(5, minmax(0, 1fr))' }}
          />
          {error && (
            <div className="px-4 py-2">
              <ErrorAlert message={error} onRetry={retry} />
            </div>
          )}
        </>
      ) : cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          <SettingsPanel
            title={tc('settings.title', { ns: 'common' })}
            groups={[
              {
                items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)],
              },
            ]}
          />
        </>
      ) : (
        <>
          <SettingsPanel
            title={tc('settings.title', { ns: 'common' })}
            groups={[
              {
                items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)],
              },
            ]}
          />

          <div className="flex-1 overflow-y-auto pt-3 px-4 lg:px-8">
            <div className="flex justify-center mb-3" data-testid="mc-board-wrapper" data-tutorial="mc-board">
              <div
                className="grid gap-1"
                style={{
                  gridTemplateColumns: isLargeDesktop
                    ? `repeat(${SIZE}, ${effectiveCardWidth}px)`
                    : `repeat(${SIZE}, minmax(0, 1fr))`,
                }}
                data-testid="mc-board"
              >
                {(() => {
                  // Compute once per render — depends only on `selected`, not on (rowIdx, colIdx).
                  const selectedValue = selected ? state.board[selected.row]?.[selected.col]?.card?.value : undefined;
                  return state.board.map((row, rowIdx) =>
                    row.map((cell, colIdx) => {
                      const filled = !!cell.card;
                      const isSelected = selected?.row === rowIdx && selected?.col === colIdx;
                      const isAdjOfSelected =
                        filled && selected !== null && isMonteCarloAdjacent(selected, { row: rowIdx, col: colIdx });
                      // `isAdjOfSelected` already requires `filled`, so `cell.card` is non-null here.
                      const isMatchingPair =
                        isAdjOfSelected && selectedValue !== undefined && cell.card?.value === selectedValue;
                      // Once a first card is picked, dim every filled card that is neither the
                      // selection itself nor a legal (adjacent + same-rank) target, so the
                      // removable pairs stand out.
                      const dimmed = selected !== null && filled && !isSelected && !isMatchingPair;
                      const cellAction = `remove-${selected?.row ?? -1}-${selected?.col ?? -1}-${rowIdx}-${colIdx}`;
                      const isHintTarget =
                        frontendHintEnabled &&
                        frontendHint?.targetAction.startsWith('remove-') &&
                        (frontendHint.targetAction === cellAction ||
                          frontendHint.targetAction ===
                            `remove-${rowIdx}-${colIdx}-${selected?.row ?? -1}-${selected?.col ?? -1}` ||
                          // Highlight the suggested first cell when nothing is selected yet.
                          (selected === null &&
                            (frontendHint.targetAction.split('-').slice(1, 3).join('-') === `${rowIdx}-${colIdx}` ||
                              frontendHint.targetAction.split('-').slice(3, 5).join('-') === `${rowIdx}-${colIdx}`)));
                      return (
                        <button
                          type="button"
                          key={`mc-${rowIdx}-${colIdx}`}
                          data-testid={`mc-cell-${rowIdx}-${colIdx}`}
                          data-hint-action={`mc-cell-${rowIdx}-${colIdx}`}
                          aria-label={
                            cell.card
                              ? `${cardAlt(cell.card)}${isMatchingPair ? ` (${t('label.matchingCandidate')})` : ''}${
                                  dimmed ? ` (${t('label.notAValidTarget')})` : ''
                                } (${t('label.cellPosition', { row: rowIdx, col: colIdx })})`
                              : `${t('label.empty')} (${t('label.cellPosition', { row: rowIdx, col: colIdx })})`
                          }
                          onClick={() => handleCellClick(rowIdx, colIdx)}
                          disabled={!isPlaying || loading || !filled || dimmed}
                          aria-pressed={filled ? isSelected : undefined}
                          data-pair-match={isMatchingPair ? 'true' : undefined}
                          data-dimmed={dimmed ? 'true' : undefined}
                          className={`p-0 border-0 bg-transparent rounded transition ${focusRingWhite} ${
                            filled ? 'cursor-pointer' : ''
                          } ${isSelected ? 'ring-2 ring-ds-accent' : ''} ${
                            isMatchingPair ? 'ring-2 ring-ds-success animate-pulse -translate-y-1' : ''
                          } ${dimmed ? 'opacity-40' : ''} ${isHintTarget ? 'ring-2 ring-ds-warning' : ''}`}
                        >
                          {cell.card ? (
                            <AnimatedCard card={cell.card} width={effectiveCardWidth} />
                          ) : (
                            <div
                              style={{ width: effectiveCardWidth, height: Math.round(effectiveCardWidth * 1.5) }}
                              className="rounded border-2 border-dashed border-white/30"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    }),
                  );
                })()}
              </div>
            </div>

            <div
              className="text-center text-ds-text-muted text-sm mb-2"
              data-testid="mc-prompt"
              role="status"
              aria-live="polite"
            >
              {selected === null ? t('label.selectFirst') : t('label.selectSecond')}
            </div>

            <div
              className={`text-center text-sm font-mono mb-2 ${
                noRemovablePairs ? 'text-ds-warning font-semibold' : 'text-ds-text-muted'
              }`}
              data-testid="mc-removable-count"
              data-removable-zero={noRemovablePairs ? 'true' : undefined}
              role="status"
              aria-live="polite"
            >
              {t('label.removablePairs', { n: removablePairs })}
            </div>

            {pairRemoved && (
              <div
                data-testid="mc-pair-toast"
                aria-hidden="true"
                className="mb-2 text-center text-ds-success text-sm font-medium"
              >
                {t('pairRemoved')}
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            <ActionLogSection
              isEndPhase={gameEnded}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          <GameFooter className={`${gameTheme.montecarlo.footer} px-4 py-2.5`}>
            <ErrorAlert message={error} onRetry={retry} />
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />
            <div className="flex gap-2 items-center flex-wrap" data-tutorial="mc-controls">
              {isPlaying && (
                <>
                  <button
                    type="button"
                    data-testid="mc-deal-button"
                    data-tutorial="mc-deal"
                    className={`${btnPrimary} ${dealHintActive || noRemovablePairs ? 'ring-2 ring-ds-warning' : ''}`}
                    onClick={handleDeal}
                    disabled={loading || !canDeal}
                  >
                    {t('button.deal')}
                  </button>
                  <button
                    type="button"
                    data-testid="mc-undo-button"
                    className={btnOutline}
                    onClick={handleUndo}
                    disabled={loading || !canUndo}
                  >
                    {t('button.undo')}
                  </button>
                  <button type="button" className={btnDanger} onClick={confirmGiveUpAction} disabled={loading}>
                    {t('button.giveup')}
                  </button>
                </>
              )}
              <GameResetButton
                isGameEnd={gameEnded}
                onReset={handleManualReset}
                requestConfirm={requestConfirm}
                loading={loading}
              />
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}

/** Re-export the response type for tests that mock the API. */
export type { MonteCarloResponse };
/** Re-export for testing the inner content directly. */
export { MonteCarloPageContent };
