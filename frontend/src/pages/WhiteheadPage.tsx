import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { WhiteheadMoveZone, whiteheadApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { ActionShortcutsPanel } from '../components/ActionShortcutsPanel';
import { AutoCompleteReadyBadge } from '../components/AutoCompleteReadyBadge';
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
import { useCardDimensions, useWindowWidth } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useGiveUpConfirm } from '../hooks/useGiveUpConfirm';
import { useSolitaireDragDrop } from '../hooks/useSolitaireDragDrop';
import { useWhiteheadGame } from '../hooks/useWhiteheadGame';
import { useWhiteheadStats, whiteheadWinRate } from '../hooks/useWhiteheadStats';
import { useWhiteheadTimer } from '../hooks/useWhiteheadTimer';
import { btnDanger, btnPrimary, btnSuccess, focusRingWhite } from '../styles/buttonStyles';
import { HINT_FROM_RING, HINT_TO_RING } from '../styles/cardStyles';
import { gameTheme } from '../styles/gameTheme';
import type { WhiteheadResponse } from '../types/card';
import { WhiteheadPhase, WhiteheadScoringMode, WhiteheadVegas } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseWhiteheadCommand, WHITEHEAD_HELP } from '../utils/cli/commands/whiteheadCommands';
import { formatWhiteheadState } from '../utils/cli/formatters/whiteheadFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';
import { isTableauAllFaceUp } from '../utils/solitaireUtils';

const FOUNDATION_SUITS = ['♠', '♣', '♥', '♦'] as const;

/** Translate known Whitehead hint zones and preserve unknown identifiers. */
function whiteheadZoneLabel(t: (key: string) => string, zone: string): string {
  return zone === 'stock' || zone === 'waste' || zone === 'foundation' || zone === 'tableau' ? t(zone) : zone;
}

/** Whitehead tutorial step definitions. */
const KL_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="kl-stock-waste"]',
    messageKey: 'tutorial.stockWaste',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="kl-foundation"]',
    messageKey: 'tutorial.foundation',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="kl-tableau"]',
    messageKey: 'tutorial.tableau',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="kl-controls"]',
    messageKey: 'tutorial.controls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="kl-hint-display"]',
    messageKey: 'tutorial.hintDisplay',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="kl-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Whitehead solitaire game page with tableau, stock/waste, and foundation. */
export const WhiteheadPage = withTutorial(WhiteheadPageContent, 'whitehead', KL_TUTORIAL_STEPS);
/** Inner content of the Whitehead page, wrapped by TutorialProvider. */
/** Interpolation values for the Vegas formula text, kept next to the constants. */
const VEGAS_FORMULA_VALUES = { buyIn: WhiteheadVegas.BUY_IN, perCard: WhiteheadVegas.PER_CARD };

function WhiteheadPageContent() {
  const selectSourceHintId = useId();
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
  } = useGamePageSetup('whitehead');
  const {
    state,
    loading,
    error,
    exec,
    retry,
    hintError,
    selectedSource,
    hint,
    handleDraw,
    handleReset,
    handleResetWithConfig,
    handleGiveUp,
    handleHint,
    handleAutoComplete,
    handleUndo,
    handleUndoEscape,
    handleSelectSource,
    handleSelectTarget,
    isAutoCompleting,
  } = useWhiteheadGame();

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('whitehead');
  const resetArgs = useCallback(
    (): Parameters<typeof whiteheadApi.exec> => [
      'reset',
      undefined,
      undefined,
      { drawCount: state?.drawCount, scoringMode: state?.scoringMode },
    ],
    [state?.drawCount, state?.scoringMode],
  );
  const whiteheadCliConfig: CliGameConfig<WhiteheadResponse, Parameters<typeof whiteheadApi.exec>> = useMemo(
    () => ({
      gameName: 'whitehead',
      parseCommand: parseWhiteheadCommand,
      resetArgs,
      formatResponse: formatWhiteheadState,
      helpText: WHITEHEAD_HELP,
    }),
    [resetArgs],
  );
  const { handleCommand } = useCliGame(exec, whiteheadCliConfig, state, { addInput, addOutput, addError, clearLog });

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('whitehead', state);
  const { cardHeight, cardOverlap, cardWidth, isMobile } = useCardDimensions();
  const windowWidth = useWindowWidth();

  // Responsive card dimensions for Whitehead's 7-column layout on mobile
  const kl = useMemo(() => {
    if (!isMobile) return { cw: cardWidth, ch: cardHeight, co: cardOverlap, wasteFan: 15 };
    const padX = 16; // px-2 each side on mobile
    const gapPx = 4; // gap-1
    const cols = 7;
    const colW = Math.floor((windowWidth - padX - (cols - 1) * gapPx) / cols);
    const cw = Math.min(Math.max(colW, 28), cardWidth);
    const ch = Math.round(cw * 1.5);
    const co = Math.round(cw * 0.48);
    const wasteFan = Math.round(cw * 0.3);
    return { cw, ch, co, wasteFan };
  }, [isMobile, windowWidth, cardWidth, cardHeight, cardOverlap]);

  const isPlayingForKbd = state?.phase === WhiteheadPhase.PLAYING;
  const { elapsedSeconds, resetTimer, timeBonus } = useWhiteheadTimer(isPlayingForKbd);

  // Per-variant (drawCount × scoringMode) play statistics persisted in localStorage (#3031).
  const { getStat, recordResult } = useWhiteheadStats();
  // Badge shown on the clear screen when a game beats a stored personal best.
  const [bestUpdate, setBestUpdate] = useState<{ newBestTime: boolean; newFewestMoves: boolean } | null>(null);
  // Guard so a completed game is recorded exactly once (phase stays ended across re-renders).
  const recordedRef = useRef(false);
  const currentPhase = state?.phase;
  const currentDraw = state?.drawCount;
  const currentScoring = state?.scoringMode;
  const currentMoves = state?.moveCount;
  useEffect(() => {
    const ended = currentPhase === WhiteheadPhase.GAME_CLEAR || currentPhase === WhiteheadPhase.GAME_OVER;
    if (!ended) {
      recordedRef.current = false;
      return;
    }
    if (recordedRef.current) return;
    recordedRef.current = true;
    const won = currentPhase === WhiteheadPhase.GAME_CLEAR;
    const update = recordResult({
      drawCount: currentDraw ?? 1,
      scoringMode: currentScoring ?? 0,
      won,
      timeSeconds: elapsedSeconds,
      moves: currentMoves ?? 0,
    });
    setBestUpdate(won ? update : null);
  }, [currentPhase, currentDraw, currentScoring, currentMoves, elapsedSeconds, recordResult]);

  // Drag-and-drop: dispatches the same move command as click-based selection.
  const dispatchMove = useCallback(
    (source: WhiteheadMoveZone, target: WhiteheadMoveZone) => {
      void exec('move', source, target);
    },
    [exec],
  );
  const dnd = useSolitaireDragDrop<WhiteheadMoveZone>({
    onMove: dispatchMove,
    isPlaying: !!isPlayingForKbd,
    disabled: loading,
  });

  const handleManualReset = useCallback(() => {
    hideActionLog();
    resetTimer();
    handleReset();
  }, [handleReset, hideActionLog, resetTimer]);

  // Give-up is irreversible, so route both the button and the `g` key through
  // the confirm dialog — matching reset's guard (issue #2099).
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);

  const actionBindings = useMemo(
    () => [
      { key: 'd', action: handleDraw, label: 'draw' },
      { key: 'h', action: handleHint, label: 'hint' },
      { key: 'a', action: handleAutoComplete, label: 'autoComplete' },
      { key: 'g', action: confirmGiveUpAction, label: 'giveUp' },
      { key: 'z', action: handleUndo, label: 'undo' },
    ],
    [handleDraw, handleHint, handleAutoComplete, confirmGiveUpAction, handleUndo],
  );

  useActionKeyboardNav({
    bindings: actionBindings,
    // Mirror the give-up button's disabled condition (loading || isAutoCompleting):
    // a `g` keypress mid-auto-complete must not open the confirm dialog (#2099 review).
    enabled: !!isPlayingForKbd && !loading && !isAutoCompleting,
  });

  if (!state) return <GameSkeleton gameKey="whitehead" layout={{ kind: 'tableau', topRow: 6, tableau: 7 }} />;

  const isPlaying = state.phase === WhiteheadPhase.PLAYING;
  const isGameClear = state.phase === WhiteheadPhase.GAME_CLEAR;
  const isGameOver = state.phase === WhiteheadPhase.GAME_OVER;
  const isEnded = isGameClear || isGameOver;
  const foundationCount = state.foundation.reduce((sum, pile) => sum + pile.length, 0);
  const isVegas = state.scoringMode === WhiteheadScoringMode.VEGAS;
  const currentStat = getStat(state.drawCount, state.scoringMode);

  const isSourceSelected = (zone: string, col?: number, cardIndex?: number) =>
    selectedSource !== null &&
    selectedSource.zone === zone &&
    selectedSource.col === col &&
    selectedSource.cardIndex === cardIndex;

  // Ring highlight tying the hint to the real board cards, mirroring CruelPage:
  // blue on the source, green on the destination. `hint` is fetched via the hint
  // command and clears on the next move, so the rings clear when acted upon.
  const isHintFromWaste = hint !== null && hint.fromZone === 'waste';
  const isHintFromTableau = (col: number, cardIdx: number) =>
    hint !== null && hint.fromZone === 'tableau' && hint.fromCol === col && hint.cardIndex === cardIdx;
  const isHintTo = (zone: string, col: number) => hint !== null && hint.toZone === zone && hint.toCol === col;

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Waste display: in 3-card mode show up to 3 fanned cards, only top clickable
  const wasteDisplay = state.drawCount === 3 ? state.waste.slice(-3) : state.waste.slice(-1);
  // Mirrors the backend's Whitehead.AllFaceUp() guard: stock must be empty AND every tableau card face-up.
  // (Waste cards are always face-up and AutoComplete pops them, so no waste check is needed.)
  const autoCompleteReady = state.stockCount === 0 && isTableauAllFaceUp(state.tableau);

  const drawOptions = [1, 3].map((value) => ({ value, label: t(`drawMode${value}`) }));
  const scoringOptions = [
    { value: 0, label: t('scoringNone') },
    { value: 1, label: t('scoringVegas') },
  ];
  // Changing the draw mode resets the game; confirm before discarding progress (#2179).
  const changeDrawMode = (value: string) => {
    const n = Number(value);
    const apply = () => {
      handleResetWithConfig({ drawCount: n, scoringMode: state.scoringMode });
      resetTimer();
    };
    if (isEnded || state.moveCount === 0) apply();
    else requestConfirm(apply);
  };
  const changeScoringMode = (value: string) => {
    const n = Number(value);
    const apply = () => {
      handleResetWithConfig({ drawCount: state.drawCount, scoringMode: n });
      resetTimer();
    };
    if (isEnded || state.moveCount === 0) apply();
    else requestConfirm(apply);
  };

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[
        {
          items: [
            hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
            ...(cliEnabled
              ? [
                  {
                    type: 'select' as const,
                    id: 'cli-draw-mode-select',
                    label: t('drawMode'),
                    value: state.drawCount,
                    options: drawOptions,
                    onSelect: changeDrawMode,
                  },
                  {
                    type: 'select' as const,
                    id: 'cli-scoring-mode-select',
                    label: t('scoringMode'),
                    value: state.scoringMode,
                    options: scoringOptions,
                    onSelect: changeScoringMode,
                  },
                ]
              : []),
          ],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.whitehead')}
      gameThemeBg={gameTheme.whitehead.bg}
      phaseName={isGameClear ? t('phase.gameClear') : isGameOver ? t('phase.gameOver') : t('phase.playing')}
      gamePath="/whitehead"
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
          {isVegas && (
            <span className="ml-3" title={t('vegasFormula', VEGAS_FORMULA_VALUES)} data-testid="kl-vegas-score">
              {t('score')}: {state.score}
            </span>
          )}
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
      headerEnd={
        <>
          <span className="ml-3">
            {t('timer')}: {formatTime(elapsedSeconds)}
          </span>
          {isGameClear && (
            <span className="ml-3">
              {t('timeBonus')}: {timeBonus(elapsedSeconds)}
            </span>
          )}
        </>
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

          {/* Scrollable area */}
          <div className="flex-1 overflow-y-auto pt-3 px-2 sm:px-4 lg:px-8">
            <span id={selectSourceHintId} className="sr-only">
              {tc('label.selectSourceFirst')}
            </span>
            {/* Foundation + Stock/Waste row */}
            <div className="flex gap-1 sm:gap-2 mb-3 items-start">
              {/* Stock + Waste */}
              <div className="flex gap-1 sm:gap-2" data-tutorial="kl-stock-waste">
                <div className="text-center">
                  <div className="text-game-text-muted text-xs mb-1">
                    {t('stock')} ({state.stockCount})
                  </div>
                  {state.stockCount > 0 ? (
                    <AnimatedCardBack
                      width={kl.cw}
                      onClick={isPlaying ? handleDraw : undefined}
                      ariaLabel={t('draw')}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={handleDraw}
                      disabled={!isPlaying || loading}
                      style={{ width: kl.cw, height: kl.ch }}
                      className={`rounded border-2 border-dashed border-white/30 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite}`}
                    >
                      {t('draw')}
                    </button>
                  )}
                </div>

                {/* Waste */}
                <div className="text-center">
                  <div className="text-game-text-muted text-xs mb-1">{t('waste')}</div>
                  {wasteDisplay.length > 0 ? (
                    <div className="relative" style={{ width: kl.cw + (wasteDisplay.length - 1) * kl.wasteFan }}>
                      {wasteDisplay.map((card, idx) => {
                        const isTop = idx === wasteDisplay.length - 1;
                        return (
                          <div
                            key={`waste-${idx.toString()}`}
                            className="absolute top-0"
                            style={{ left: idx * kl.wasteFan }}
                          >
                            {isTop ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (selectedSource) return;
                                  handleSelectSource({ zone: 'waste' });
                                }}
                                disabled={!isPlaying || loading}
                                aria-label={cardAlt(card)}
                                aria-pressed={isSourceSelected('waste')}
                                draggable={isPlaying && !loading}
                                onDragStart={dnd.handleDragStart({ zone: 'waste' })}
                                onDragEnd={dnd.handleDragEnd}
                                className={`p-0 border-0 bg-transparent cursor-pointer rounded ${focusRingWhite} ${isSourceSelected('waste') ? 'ring-2 ring-ds-warning' : isHintFromWaste ? HINT_FROM_RING : ''} ${dnd.isDragSource({ zone: 'waste' }) ? 'opacity-50' : ''}`}
                              >
                                <AnimatedCard card={card} width={kl.cw} draggable={false} />
                              </button>
                            ) : (
                              <AnimatedCard card={card} width={kl.cw} />
                            )}
                          </div>
                        );
                      })}
                      <div style={{ height: kl.ch, width: kl.cw + (wasteDisplay.length - 1) * kl.wasteFan }} />
                    </div>
                  ) : (
                    <div
                      style={{ width: kl.cw, height: kl.ch }}
                      className="rounded border border-white/20 flex items-center justify-center text-game-text-muted text-xs"
                    >
                      {t('empty')}
                    </div>
                  )}
                </div>
              </div>

              <div className="w-2 sm:w-4" />

              {/* Foundation piles */}
              <div className="flex flex-col items-center gap-1" data-tutorial="kl-foundation">
                <div className="text-game-text-muted text-xs">
                  {t('foundationProgress', { count: foundationCount, total: state.totalCardCount })}
                </div>
                <div className="flex gap-1 sm:gap-2">
                  {state.foundation.map((pile, idx) => {
                    const foundationZone: WhiteheadMoveZone = { zone: 'foundation', col: idx };
                    return (
                      <div
                        key={`f-${idx.toString()}`}
                        className={`text-center rounded ${isHintTo('foundation', idx) ? HINT_TO_RING : ''}`}
                      >
                        <div className="text-game-text-muted text-xs mb-1">{FOUNDATION_SUITS[idx]}</div>
                        <DropZone
                          isDropTarget={dnd.isDropTarget(foundationZone)}
                          onDragOver={dnd.handleDragOver(foundationZone)}
                          onDrop={dnd.handleDrop(foundationZone)}
                          onDragLeave={dnd.handleDragLeave}
                        >
                          {pile.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (!selectedSource) return;
                                handleSelectTarget(foundationZone);
                              }}
                              disabled={!isPlaying || loading || isAutoCompleting}
                              aria-disabled={!selectedSource || undefined}
                              aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                              aria-label={t('foundationAriaLabel', {
                                suit: FOUNDATION_SUITS[idx],
                                count: pile.length,
                                placed: foundationCount,
                                total: state.totalCardCount,
                              })}
                              className={`p-0 border-0 bg-transparent cursor-pointer rounded ${focusRingWhite}`}
                            >
                              <AnimatedCard
                                card={pile[pile.length - 1]}
                                width={kl.cw}
                                draggable={false}
                                dealDelay={isAutoCompleting ? idx * 0.15 : 0}
                              />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (!selectedSource) return;
                                handleSelectTarget(foundationZone);
                              }}
                              disabled={!isPlaying || loading}
                              aria-disabled={!selectedSource || undefined}
                              aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                              aria-label={t('emptyFoundationAriaLabel', {
                                suit: FOUNDATION_SUITS[idx],
                                placed: foundationCount,
                                total: state.totalCardCount,
                              })}
                              style={{ width: kl.cw, height: kl.ch }}
                              className={`rounded border-2 border-dashed border-white/30 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite}`}
                            >
                              A
                            </button>
                          )}
                        </DropZone>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Tableau */}
            <div className="flex gap-1 sm:gap-2 mb-3" data-tutorial="kl-tableau">
              {state.tableau.map((col, colIdx) => {
                const tableauColZone: WhiteheadMoveZone = { zone: 'tableau', col: colIdx };
                return (
                  <div
                    key={`col-${colIdx.toString()}`}
                    className={`flex-1 min-w-0 rounded ${isHintTo('tableau', colIdx) ? HINT_TO_RING : ''}`}
                  >
                    <DropZone
                      isDropTarget={dnd.isDropTarget(tableauColZone)}
                      onDragOver={dnd.handleDragOver(tableauColZone)}
                      onDrop={dnd.handleDrop(tableauColZone)}
                      onDragLeave={dnd.handleDragLeave}
                      className="relative block"
                    >
                      <div className="relative" style={{ minHeight: kl.ch }}>
                        {col.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (!selectedSource) return;
                              handleSelectTarget(tableauColZone);
                            }}
                            disabled={!isPlaying || loading}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('emptyColumnAriaLabel', { col: colIdx })}
                            style={{ height: kl.ch }}
                            className={`w-full rounded border-2 border-dashed border-white/20 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite}`}
                          >
                            K
                          </button>
                        ) : (
                          col.map((tc, cardIdx) => {
                            const cardZone: WhiteheadMoveZone = {
                              zone: 'tableau',
                              col: colIdx,
                              cardIndex: cardIdx,
                            };
                            return (
                              <div
                                key={`tc-${colIdx.toString()}-${cardIdx.toString()}`}
                                className="absolute left-0 right-0"
                                style={{ top: cardIdx * kl.co }}
                              >
                                {tc.faceUp && tc.card ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (selectedSource) {
                                        handleSelectTarget(tableauColZone);
                                      } else {
                                        handleSelectSource(cardZone);
                                      }
                                    }}
                                    disabled={!isPlaying || loading}
                                    aria-label={cardAlt(tc.card)}
                                    aria-pressed={isSourceSelected('tableau', colIdx, cardIdx)}
                                    draggable={isPlaying && !loading}
                                    onDragStart={dnd.handleDragStart(cardZone)}
                                    onDragEnd={dnd.handleDragEnd}
                                    className={`p-0 border-0 bg-transparent cursor-pointer w-full rounded ${focusRingWhite} ${isSourceSelected('tableau', colIdx, cardIdx) ? 'ring-2 ring-ds-warning' : isHintFromTableau(colIdx, cardIdx) ? HINT_FROM_RING : ''} ${dnd.isDragSource(cardZone) ? 'opacity-50' : ''}`}
                                  >
                                    <AnimatedCard
                                      card={tc.card}
                                      width={kl.cw}
                                      draggable={false}
                                      style={{ width: '100%' }}
                                      wrapperClassName="block w-full"
                                    />
                                  </button>
                                ) : (
                                  <AnimatedCardBack width={kl.cw} className="w-full" />
                                )}
                              </div>
                            );
                          })
                        )}
                        {col.length > 0 && <div style={{ height: (col.length - 1) * kl.co + kl.ch }} />}
                      </div>
                    </DropZone>
                  </div>
                );
              })}
            </div>

            {/* Hint display */}
            {/*
              ライブ領域は**常設**。hint がある間だけ現れる内側の div に付けると、
              領域と中身が同じコミットで DOM に入るので変化として扱われず、読み上げ
              られないことがある (#5955)。
            */}
            <div data-tutorial="kl-hint-display" data-testid="kl-hint-live" role="status" aria-live="polite">
              {hint &&
                (() => {
                  const fromCard =
                    hint.fromCol >= 0
                      ? (state.tableau[hint.fromCol]?.[hint.cardIndex]?.card ?? null)
                      : (state.waste.at(-1) ?? null);
                  return (
                    <div className="text-ds-warning text-sm mb-2 flex items-center justify-center gap-1.5 flex-wrap">
                      <span>{t('hintAvailable')}:</span>
                      {fromCard && (
                        <span data-testid="kl-hint-card">
                          <AnimatedCard card={fromCard} width={Math.round(kl.cw * 0.5)} />
                        </span>
                      )}
                      <span>
                        {whiteheadZoneLabel(t, hint.fromZone)}
                        {hint.fromCol >= 0 ? ` ${hint.fromCol}` : ''} → {whiteheadZoneLabel(t, hint.toZone)}
                        {hint.toCol >= 0 ? ` ${hint.toCol}` : ''}
                      </span>
                    </div>
                  );
                })()}
            </div>
            <div className="flex justify-center">
              <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />
            </div>

            {/* Score display on game clear */}
            {isGameClear && isVegas && (
              <div className="text-ds-warning text-lg mb-2">
                {t('totalScore')}: {state.score + timeBonus(elapsedSeconds)}
              </div>
            )}

            {/* Message */}
            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            {isGameOver && (
              <p data-testid="whitehead-gameover-summary" className="text-ds-text-muted text-sm text-center mt-1">
                {t('gameOverSummary', {
                  count: foundationCount,
                  total: state.totalCardCount,
                  percent: Math.round((foundationCount / state.totalCardCount) * 100),
                })}
              </p>
            )}

            {/* Personal-best badge on the clear screen (#3031). */}
            {isGameClear && bestUpdate && (bestUpdate.newBestTime || bestUpdate.newFewestMoves) && (
              <div
                data-testid="kl-best-badge"
                role="status"
                className="text-center text-ds-success font-semibold text-sm mb-2"
              >
                {t('stats.newBest')}
              </div>
            )}

            {/* Action log */}
            <ActionLogSection
              isEndPhase={isEnded}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          {/* Settings */}
          {settingsPanel}

          {/* Footer */}
          <GameFooter className={`${gameTheme.whitehead.footer} px-4 py-2.5`}>
            <ErrorAlert message={error ?? hintError} onRetry={retry} />
            <div className="flex gap-2 items-center flex-wrap">
              {isPlaying && (
                <div data-tutorial="kl-controls">
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={handleDraw}
                    disabled={loading || isAutoCompleting}
                  >
                    {t('draw')}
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
                    className={`${btnSuccess}${autoCompleteReady && !loading && !isAutoCompleting ? ' animate-pulse ring-2 ring-ds-success' : ''}`}
                    onClick={handleAutoComplete}
                    disabled={loading || isAutoCompleting || !autoCompleteReady}
                    data-testid="autocomplete-button"
                    title={autoCompleteReady ? undefined : t('autoCompleteNotReady')}
                  >
                    {t('autoComplete')}
                  </button>
                  <AutoCompleteReadyBadge ready={autoCompleteReady} />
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
              {/* Draw mode toggle */}
              <label htmlFor="draw-mode-select" className="text-sm text-ds-text-muted">
                {t('drawMode')}
              </label>
              <select
                id="draw-mode-select"
                value={state.drawCount}
                onChange={(e) => changeDrawMode(e.target.value)}
                className="bg-ds-surface-elevated text-ds-text-primary text-sm rounded px-2 py-1"
                aria-label={t('drawMode')}
              >
                {drawOptions.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {/* Scoring mode toggle */}
              <label htmlFor="scoring-mode-select" className="text-sm text-ds-text-muted">
                {t('scoringMode')}
              </label>
              <select
                id="scoring-mode-select"
                value={state.scoringMode}
                onChange={(e) => changeScoringMode(e.target.value)}
                className="bg-ds-surface-elevated text-ds-text-primary text-sm rounded px-2 py-1"
                aria-label={t('scoringMode')}
              >
                {scoringOptions.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {/* **Vegas を選んだプレイヤーは計算式を知る手段が無かった。** ヘッダーには
                  生の数字しか出ず、チュートリアルにもスコアリングの説明が無い (#5493)。
                  数字は WhiteheadVegas から取る -- domain 側の定数と突き合わせる Go の
                  テストがあるので、片方だけ変えると落ちる。 */}
              {isVegas && (
                <div data-testid="kl-vegas-formula" className="w-full text-game-text-muted text-xs">
                  {t('vegasFormula', VEGAS_FORMULA_VALUES)}
                </div>
              )}
              {/* Per-variant stats: win rate + best time / fewest moves (#3031). */}
              <div data-testid="kl-stats-panel" className="w-full text-game-text-muted text-xs">
                {t('stats.winRate', { rate: whiteheadWinRate(currentStat) })} ({currentStat.wins}/{currentStat.plays})
                {currentStat.bestTimeSeconds !== null && (
                  <> · {t('stats.bestTime', { time: formatTime(currentStat.bestTimeSeconds) })}</>
                )}
                {currentStat.fewestMoves !== null && (
                  <> · {t('stats.fewestMoves', { moves: currentStat.fewestMoves })}</>
                )}
              </div>
              <GameResetButton
                isGameEnd={isEnded}
                onReset={handleManualReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="kl-reset-button"
              />
            </div>
            <ActionShortcutsPanel bindings={actionBindings} data-testid="whitehead-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
