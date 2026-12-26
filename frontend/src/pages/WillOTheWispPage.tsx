import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { WillOTheWispMoveZone, willothewispApi } from '../api/games/willothewisp';
import { ActionLogSection } from '../components/ActionLogSection';
import { ActionShortcutsPanel } from '../components/ActionShortcutsPanel';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { DropZone } from '../components/DropZone';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { LandscapeBanner } from '../components/LandscapeBanner';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { AnimatedCardBack } from '../components/motion/AnimatedCardBack';
import { StalemateEscapeButton } from '../components/StalemateEscapeButton';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useGiveUpConfirm } from '../hooks/useGiveUpConfirm';
import { useResponsiveTableau } from '../hooks/useResponsiveTableau';
import { useSolitaireDragDrop } from '../hooks/useSolitaireDragDrop';
import { useWillOTheWispGame } from '../hooks/useWillOTheWispGame';
import { btnDanger, btnPrimary, btnSuccess, focusRingWhite } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { WillOTheWispResponse } from '../types/games/willothewisp';
import { WillOTheWispPhase } from '../types/games/willothewisp';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseWillOTheWispCommand, WILLOTHEWISP_HELP } from '../utils/cli/commands/willothewispCommands';
import { formatWillOTheWispState } from '../utils/cli/formatters/willothewispFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';
import { isTableauAllFaceUp } from '../utils/solitaireUtils';

const WILLOTHEWISP_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="willothewisp-stock-pile"]',
    messageKey: 'tutorial.stockPile',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="willothewisp-tableau"]',
    messageKey: 'tutorial.tableau',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="willothewisp-completed-suits"]',
    messageKey: 'tutorial.completedSuits',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="willothewisp-controls"]',
    messageKey: 'tutorial.controls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="willothewisp-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

const TOTAL_FOUNDATIONS = 4;
const TABLEAU_COLS = 7;

/** Renders the WillOTheWisp game page (Klondike setup + Spider rules with a single deck). */
export const WillOTheWispPage = withTutorial(WillOTheWispPageContent, 'willothewisp', WILLOTHEWISP_TUTORIAL_STEPS);

function WillOTheWispPageContent() {
  const selectSourceHintId = useId();
  const emptyColumnTargetHintId = useId();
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
  } = useGamePageSetup('willothewisp');
  const game = useWillOTheWispGame();
  const {
    state,
    loading,
    error,
    retry,
    hintError,
    selectedSource,
    hint,
    handleDeal,
    handleReset,
    handleGiveUp,
    handleHint,
    handleAutoComplete,
    handleUndo,
    handleUndoEscape,
    handleSelectSource,
    handleSelectTarget: handleSelectTargetFromHook,
    isAutoCompleting,
  } = game;
  const runCmd = game.exec;

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('willothewisp', state);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('willothewisp');
  const cliConfig: CliGameConfig<WillOTheWispResponse, Parameters<typeof willothewispApi.exec>> = useMemo(
    () => ({
      gameName: 'willothewisp',
      parseCommand: parseWillOTheWispCommand,
      formatResponse: formatWillOTheWispState,
      helpText: WILLOTHEWISP_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(runCmd, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const tableau = useResponsiveTableau(TABLEAU_COLS, { padX: 32, gapPx: 2 });
  const isPlayingForKbd = state?.phase === WillOTheWispPhase.PLAYING;
  const handleAutoCompleteGuarded = useCallback(() => {
    if (state && state.stockCount === 0 && isTableauAllFaceUp(state.tableau)) handleAutoComplete();
  }, [handleAutoComplete, state]);

  const [emptyDealAttemptKey, setEmptyDealAttemptKey] = useState(0);
  const pendingEmptyTargetFocus = useRef<number | null>(null);
  const hasEmptyColumn = useMemo(() => state?.tableau.some((col) => col.length === 0) ?? false, [state?.tableau]);
  const dealBlockedByEmpty = hasEmptyColumn && (state?.stockCount ?? 0) > 0;
  const handleDealGuarded = useCallback(() => {
    if (dealBlockedByEmpty) {
      setEmptyDealAttemptKey((k) => k + 1);
      return;
    }
    setEmptyDealAttemptKey(0);
    handleDeal();
  }, [dealBlockedByEmpty, handleDeal]);

  const dispatchMove = useCallback(
    (source: WillOTheWispMoveZone, target: WillOTheWispMoveZone) => {
      const colIdx = target.col as number;
      if ((state as WillOTheWispResponse).tableau[colIdx].length === 0) {
        pendingEmptyTargetFocus.current = colIdx;
      }
      void runCmd('move', source, target);
    },
    [runCmd, state],
  );
  const dnd = useSolitaireDragDrop<WillOTheWispMoveZone>({
    onMove: dispatchMove,
    isPlaying: !!isPlayingForKbd,
    disabled: loading,
  });

  const handleSelectTarget = useCallback(
    (zone: WillOTheWispMoveZone) => {
      const colIdx = zone.col as number;
      if ((state as WillOTheWispResponse).tableau[colIdx].length === 0) {
        pendingEmptyTargetFocus.current = colIdx;
      }
      handleSelectTargetFromHook(zone);
    },
    [handleSelectTargetFromHook, state],
  );

  useEffect(() => {
    const colIdx = pendingEmptyTargetFocus.current;
    if (colIdx === null || loading || !state) return;
    pendingEmptyTargetFocus.current = null;
    const target = state.tableau[colIdx];
    const testId =
      target.length > 0
        ? `willothewisp-card-${colIdx.toString()}-${(target.length - 1).toString()}`
        : `willothewisp-empty-col-${colIdx.toString()}`;
    document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)?.focus();
  }, [loading, state]);

  const handleManualReset = useCallback(() => {
    hideActionLog();
    handleReset();
  }, [handleReset, hideActionLog]);

  // Give-up is irreversible, so route both the button and the `g` key through
  // the confirm dialog — matching reset's guard (issue #2099).
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);

  const actionBindings = useMemo(
    () => [
      { key: 'd', action: handleDealGuarded, label: 'deal' },
      { key: 'h', action: handleHint, label: 'hint' },
      { key: 'a', action: handleAutoCompleteGuarded, label: 'autoComplete' },
      { key: 'g', action: confirmGiveUpAction, label: 'giveUp' },
      { key: 'z', action: handleUndo, label: 'undo' },
    ],
    [handleDealGuarded, handleHint, handleAutoCompleteGuarded, confirmGiveUpAction, handleUndo],
  );

  useActionKeyboardNav({ bindings: actionBindings, enabled: !!isPlayingForKbd && !loading });

  // Score breakdown popover: title-tooltips are unreachable on touch (#6389).
  const [scoreOpen, setScoreOpen] = useState(false);
  const scoreRef = useRef<HTMLSpanElement>(null);

  // Dismiss the score popover on Escape or a click/tap outside its wrapper.
  useEffect(() => {
    if (!scoreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setScoreOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      if (scoreRef.current && !scoreRef.current.contains(e.target as Node)) setScoreOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [scoreOpen]);

  if (!state)
    return <GameSkeleton gameKey="willothewisp" layout={{ kind: 'tableau', topRow: 1, tableau: TABLEAU_COLS }} />;

  const scoreRuleText = t('scoreRule', {
    start: state.scoring.start,
    penalty: state.scoring.movePenalty,
    bonus: state.scoring.suitBonus,
  });

  const isPlaying = state.phase === WillOTheWispPhase.PLAYING;
  const isGameClear = state.phase === WillOTheWispPhase.GAME_CLEAR;
  const isGameOver = state.phase === WillOTheWispPhase.GAME_OVER;
  const isEnded = isGameClear || isGameOver;

  const isSourceSelected = (col?: number, cardIndex?: number) =>
    selectedSource !== null &&
    selectedSource.zone === 'tableau' &&
    selectedSource.col === col &&
    selectedSource.cardIndex === cardIndex;

  // Visual hint highlighting: ring the suggested source card and target column.
  const isHintSource = (col: number, cardIndex: number) =>
    hint != null && hint.fromCol === col && hint.cardIndex === cardIndex;
  const isHintTargetCol = (col: number) => hint != null && hint.toCol === col;

  // A partial final deal (1–6 cards) still counts as one deal opportunity,
  // so round up rather than down (#1676 review).
  const dealsRemaining = Math.ceil(state.stockCount / TABLEAU_COLS);
  const autoCompleteReady = state.stockCount === 0 && isTableauAllFaceUp(state.tableau);
  const autoCompleteReason = autoCompleteReady
    ? ''
    : state.stockCount > 0
      ? t('autoCompleteStockRemaining')
      : t('autoCompleteFaceDownCards');

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[
        {
          items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.willothewisp')}
      gameThemeBg={gameTheme.willothewisp.bg}
      phaseName={isGameClear ? t('phase.gameClear') : isGameOver ? t('phase.gameOver') : t('phase.playing')}
      gamePath="/willothewisp"
      gameEndFlag={isEnded}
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
          <span>
            {t('moveCount')}: {state.moveCount}
          </span>
          {/* **数字が動く理由を推測させない** (#5593, #6389)。内訳ポップオーバーは
              タッチ端末でも到達可能。数字はサーバから。 */}
          <span className="relative inline-flex ml-3" ref={scoreRef}>
            <button
              type="button"
              data-testid="willothewisp-score"
              className="normal-case inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded px-2 py-0.5 text-xs text-ds-text-primary hover:text-ds-accent focus:outline-none focus:ring-1 focus:ring-ds-accent"
              aria-expanded={scoreOpen}
              aria-haspopup="true"
              onClick={() => setScoreOpen((o) => !o)}
              title={scoreRuleText}
            >
              {t('score')}: {state.score}
            </button>
            {scoreOpen && (
              /* aria-label is the region's *name*, so it must not repeat the body —
                 a screen reader would read the same sentence twice. */
              <section
                data-testid="willothewisp-score-popover"
                aria-label={t('score')}
                className="absolute top-full left-0 z-10 mt-1 w-max max-w-[16rem] rounded-lg bg-ds-surface border border-ds-accent/40 p-2 text-[11px] text-ds-text-primary shadow-lg"
              >
                {scoreRuleText}
              </section>
            )}
          </span>
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
      headerEnd={
        <span className="ml-3" data-tutorial="willothewisp-completed-suits">
          {t('completed')}: {state.completedSuits}/{TOTAL_FOUNDATIONS}
        </span>
      }
    >
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          <LandscapeBanner message={t('landscapeBanner')} />

          <div className="flex-1 overflow-y-auto pt-3 px-4 lg:px-8">
            <div className="flex gap-2 mb-3 items-start">
              <div className="text-center" data-tutorial="willothewisp-stock-pile">
                <div className="text-game-text-muted text-xs mb-1">
                  {t('stock')} ({state.stockCount})
                </div>
                {state.stockCount > 0 ? (
                  <AnimatedCardBack
                    width={tableau.cw}
                    onClick={isPlaying ? handleDealGuarded : undefined}
                    disabled={loading || isAutoCompleting}
                    ariaLabel={t('deal')}
                    ariaDescribedBy={dealBlockedByEmpty ? 'willothewisp-deal-blocked-reason' : undefined}
                  />
                ) : (
                  <div
                    style={{ width: tableau.cw, height: tableau.ch }}
                    className="rounded border border-white/20 flex items-center justify-center text-game-text-muted text-xs"
                  >
                    {t('empty')}
                  </div>
                )}
                {state.stockCount > 0 && (
                  <div className="text-game-text-muted text-xs mt-1">
                    {t('dealsRemaining', { count: dealsRemaining })}
                  </div>
                )}
                {dealBlockedByEmpty && (
                  <div id="willothewisp-deal-blocked-reason" className="text-ds-warning text-xs mt-1 max-w-32">
                    {t('cannotDealEmptyColExists')}
                  </div>
                )}
              </div>
            </div>

            <div className="relative">
              <span id={selectSourceHintId} className="sr-only">
                {tc('label.selectSourceFirst')}
              </span>
              <div className="flex gap-0.5 sm:gap-1 mb-3" data-tutorial="willothewisp-tableau">
                {state.tableau.map((col, colIdx) => {
                  const tableauColZone: WillOTheWispMoveZone = { zone: 'tableau', col: colIdx };
                  return (
                    <div
                      key={`col-${colIdx.toString()}`}
                      data-testid={`willothewisp-col-${colIdx.toString()}`}
                      className={
                        isHintTargetCol(colIdx)
                          ? 'flex-1 min-w-0 rounded ring-1 ring-ds-success animate-pulse'
                          : 'flex-1 min-w-0'
                      }
                    >
                      <DropZone
                        isDropTarget={dnd.isDropTarget(tableauColZone)}
                        onDragOver={dnd.handleDragOver(tableauColZone)}
                        onDrop={dnd.handleDrop(tableauColZone)}
                        onDragLeave={dnd.handleDragLeave}
                        className="relative block"
                      >
                        <div className="relative" style={{ minHeight: tableau.ch }}>
                          {col.length === 0 ? (
                            <>
                              <span id={`${emptyColumnTargetHintId}-${colIdx.toString()}`} className="sr-only">
                                {t('emptyColumnTarget', { column: colIdx })}
                              </span>
                              <button
                                key={`empty-${colIdx.toString()}-${emptyDealAttemptKey.toString()}`}
                                type="button"
                                onClick={() => {
                                  if (!selectedSource) return;
                                  handleSelectTarget(tableauColZone);
                                }}
                                disabled={!isPlaying || loading}
                                aria-disabled={!selectedSource || undefined}
                                aria-describedby={
                                  selectedSource
                                    ? `${emptyColumnTargetHintId}-${colIdx.toString()}`
                                    : selectSourceHintId
                                }
                                style={{ height: tableau.ch }}
                                data-testid={`willothewisp-empty-col-${colIdx.toString()}`}
                                className={`w-full rounded border-2 border-dashed border-white/20 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite}${emptyDealAttemptKey > 0 ? ' animate-shake border-ds-warning text-ds-warning' : ''}`}
                              >
                                {t('empty')}
                              </button>
                            </>
                          ) : (
                            col.map((tc, cardIdx) => {
                              const cardZone: WillOTheWispMoveZone = {
                                zone: 'tableau',
                                col: colIdx,
                                cardIndex: cardIdx,
                              };
                              return (
                                <div
                                  key={`tc-${colIdx.toString()}-${cardIdx.toString()}`}
                                  className="absolute left-0 right-0"
                                  style={{ top: cardIdx * tableau.co }}
                                >
                                  {tc.faceUp && tc.card ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (selectedSource) {
                                          if (selectedSource.col !== colIdx) {
                                            handleSelectTarget(tableauColZone);
                                          } else {
                                            handleSelectSource(cardZone);
                                          }
                                        } else {
                                          handleSelectSource(cardZone);
                                        }
                                      }}
                                      disabled={!isPlaying || loading}
                                      aria-label={t('tableauCardColumn', { card: cardAlt(tc.card), column: colIdx })}
                                      aria-pressed={isSourceSelected(colIdx, cardIdx)}
                                      draggable={isPlaying && !loading}
                                      onDragStart={dnd.handleDragStart(cardZone)}
                                      onDragEnd={dnd.handleDragEnd}
                                      data-testid={`willothewisp-card-${colIdx.toString()}-${cardIdx.toString()}`}
                                      className={`p-0 border-0 bg-transparent cursor-pointer w-full rounded ${focusRingWhite} ${isSourceSelected(colIdx, cardIdx) ? 'ring-2 ring-ds-warning' : isHintSource(colIdx, cardIdx) ? 'ring-2 ring-ds-info animate-pulse' : ''} ${dnd.isDragSource(cardZone) ? 'opacity-50' : ''}`}
                                    >
                                      <AnimatedCard
                                        card={tc.card}
                                        width={tableau.cw}
                                        draggable={false}
                                        style={{ width: '100%' }}
                                      />
                                    </button>
                                  ) : (
                                    <AnimatedCardBack width={tableau.cw} style={{ width: '100%' }} />
                                  )}
                                </div>
                              );
                            })
                          )}
                          {col.length > 0 && <div style={{ height: (col.length - 1) * tableau.co + tableau.ch }} />}
                        </div>
                      </DropZone>
                    </div>
                  );
                })}
              </div>
            </div>

            {/*
              ライブ領域は**常設**。hint がある間だけ現れる内側の div に付けると、
              領域と中身が同じコミットで DOM に入るので変化として扱われず、読み上げ
              られないことがある (#5955)。
            */}
            <div data-testid="willothewisp-hint-live" role="status" aria-live="polite">
              {hint && (
                <div className="text-ds-warning text-sm mb-2">
                  {t('hintAvailable')}: {t('tableau')} {hint.fromCol} [{hint.cardIndex}] → {t('tableau')} {hint.toCol}
                </div>
              )}
            </div>
            <div className="flex justify-center">
              <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />
            </div>

            {/* Announce the empty-column deal guard for screen readers; the key
            forces a remount on each blocked attempt so it re-announces, mirroring
            the visual shake animation. */}
            {emptyDealAttemptKey > 0 && (
              <div
                key={`deal-warn-${emptyDealAttemptKey.toString()}`}
                className="sr-only"
                role="status"
                aria-live="assertive"
              >
                {t('cannotDealEmptyColExists')}
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            <ActionLogSection
              isEndPhase={isEnded}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          {settingsPanel}

          <GameFooter className={`${gameTheme.willothewisp.footer} px-4 py-2.5`}>
            <ErrorAlert message={error ?? hintError} onRetry={retry} />
            <div className="flex gap-2 items-center flex-wrap">
              {isPlaying && (
                <div data-tutorial="willothewisp-controls">
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={handleDealGuarded}
                    disabled={loading || isAutoCompleting}
                    title={dealBlockedByEmpty ? t('cannotDealEmptyColExists') : undefined}
                  >
                    {t('deal')}
                  </button>
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={handleUndo}
                    disabled={loading || isAutoCompleting || !state.canUndo}
                  >
                    {t('undo')}
                  </button>
                  {state.isStalemate && (
                    <StalemateEscapeButton
                      undoToEscape={state.undoToEscape ?? 0}
                      onEscape={handleUndoEscape}
                      disabled={loading || isAutoCompleting}
                    />
                  )}
                  <button
                    type="button"
                    className={btnSuccess}
                    onClick={handleHint}
                    disabled={loading || isAutoCompleting}
                  >
                    {t('hint')}
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoCompleteGuarded}
                    disabled={loading || isAutoCompleting}
                    aria-disabled={!autoCompleteReady || undefined}
                    aria-describedby={!autoCompleteReady ? 'willothewisp-autocomplete-reason' : undefined}
                    data-testid="autocomplete-button"
                    className={`${btnSuccess}${autoCompleteReady && !loading && !isAutoCompleting ? ' animate-pulse ring-2 ring-ds-success' : ''}${!autoCompleteReady ? ' aria-disabled:opacity-50 aria-disabled:cursor-not-allowed' : ''}`}
                  >
                    {t('autoComplete')}
                  </button>
                  <button
                    type="button"
                    className={btnDanger}
                    onClick={confirmGiveUpAction}
                    disabled={loading || isAutoCompleting}
                  >
                    {t('giveup')}
                  </button>
                </div>
              )}
              <GameResetButton
                isGameEnd={isEnded}
                onReset={handleManualReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="willothewisp-reset-button"
              />
            </div>
            <div id="willothewisp-autocomplete-reason" className="sr-only" role="status" aria-live="polite">
              {autoCompleteReason}
            </div>
            <ActionShortcutsPanel bindings={actionBindings} data-testid="willothewisp-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
