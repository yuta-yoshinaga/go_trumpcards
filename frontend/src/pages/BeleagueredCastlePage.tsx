import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { BeleagueredCastleMoveZone, beleagueredCastleApi } from '../api/gameApi';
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
import { StalemateEscapeButton } from '../components/StalemateEscapeButton';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import { useBeleagueredCastleGame } from '../hooks/useBeleagueredCastleGame';
import { useBreakpoint, useCardDimensions, useWindowWidth } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useDestinationPreview } from '../hooks/useDestinationPreview';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useSolitaireDragDrop } from '../hooks/useSolitaireDragDrop';
import { btnDanger, btnPrimary, btnSuccess, focusRingWhite } from '../styles/buttonStyles';
import { DESKTOP_COMPACT_CARD_WIDTH } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { BeleagueredCastleResponse } from '../types/card';
import { BeleagueredCastlePhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { BELEAGUEREDCASTLE_HELP, parseBeleagueredCastleCommand } from '../utils/cli/commands/beleagueredcastleCommands';
import { formatBeleagueredCastleState } from '../utils/cli/formatters/beleagueredcastleFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

const FOUNDATION_SUITS = ['♠', '♣', '♥', '♦'] as const;
const SUIT_I18N_KEYS = ['common.suit.spade', 'common.suit.club', 'common.suit.heart', 'common.suit.diamond'] as const;

const BC_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="bc-foundation"]',
    messageKey: 'tutorial.foundation',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="bc-tableau"]',
    messageKey: 'tutorial.tableau',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="bc-tableau"]',
    messageKey: 'tutorial.moves',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="bc-controls"]',
    messageKey: 'tutorial.controls',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Beleaguered Castle solitaire game page with 8 tableau columns and 4 foundations. */
export const BeleagueredCastlePage = withTutorial(BeleagueredCastlePageContent, 'beleagueredcastle', BC_TUTORIAL_STEPS);

function formatHintZone(t: (key: string, opts?: Record<string, unknown>) => string, zone: string, col: number): string {
  if (zone === 'foundation') return t('frontendHint.foundation');
  return t('frontendHint.tableau', { col });
}

function BeleagueredCastlePageContent() {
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
  } = useGamePageSetup('beleagueredcastle');
  const game = useBeleagueredCastleGame();
  const { state, loading, error, retry, hintError, selectedSource, hint, isAutoCompleting } = game;
  const previousMoveCount = useRef<number | null>(null);
  const [announcedMoveCount, setAnnouncedMoveCount] = useState<number | null>(null);

  useEffect(() => {
    if (state === null) return;
    if (previousMoveCount.current !== null && previousMoveCount.current !== state.moveCount) {
      setAnnouncedMoveCount(state.moveCount);
    }
    previousMoveCount.current = state.moveCount;
  }, [state]);

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('beleagueredcastle', state);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } =
    useCliMode('beleagueredcastle');
  const cliConfig: CliGameConfig<BeleagueredCastleResponse, Parameters<typeof beleagueredCastleApi.exec>> = useMemo(
    () => ({
      gameName: 'beleagueredcastle',
      parseCommand: parseBeleagueredCastleCommand,
      formatResponse: formatBeleagueredCastleState,
      helpText: BELEAGUEREDCASTLE_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(game.exec, cliConfig, state, {
    addInput,
    addOutput,
    addError,
    clearLog,
  });
  const { cardHeight, cardOverlap, cardWidth, isMobile } = useCardDimensions();
  const breakpoint = useBreakpoint();
  const windowWidth = useWindowWidth();

  const dims = useMemo(() => {
    if (!isMobile) return { cw: cardWidth, ch: cardHeight, co: cardOverlap };
    const padX = 16;
    const gapPx = 4;
    // Layout has 9 visual columns: 4 left tableau + 1 foundation strip + 4 right tableau.
    const totalCols = 9;
    const colW = Math.floor((windowWidth - padX - (totalCols - 1) * gapPx) / totalCols);
    const cw = Math.min(Math.max(colW, 30), cardWidth);
    const ch = Math.round(cw * 1.5);
    const co = Math.round(cw * 0.32);
    return { cw, ch, co };
  }, [isMobile, windowWidth, cardWidth, cardHeight, cardOverlap]);

  const isPlayingForKbd = state?.phase === BeleagueredCastlePhase.PLAYING;
  const compact = breakpoint === 'largeDesktop';
  const foundationCardWidth = compact ? DESKTOP_COMPACT_CARD_WIDTH : dims.cw;
  const foundationCardHeight = compact ? Math.round(DESKTOP_COMPACT_CARD_WIDTH * 1.5) : dims.ch;

  const dispatchMove = useCallback(
    (source: BeleagueredCastleMoveZone, target: BeleagueredCastleMoveZone) => {
      void game.exec('move', source, target);
    },
    [game],
  );
  const dnd = useSolitaireDragDrop<BeleagueredCastleMoveZone>({
    onMove: dispatchMove,
    isPlaying: !!isPlayingForKbd,
    disabled: loading,
  });

  const handleManualReset = useCallback(() => {
    hideActionLog();
    game.handleReset();
  }, [game, hideActionLog]);

  // Give-up is irreversible, so route both the button and the `g` key through
  // the confirm dialog — matching reset's guard (issue #2099).
  const confirmGiveUpAction = useCallback(
    () => requestGiveUpConfirm(game.handleGiveUp),
    [requestGiveUpConfirm, game.handleGiveUp],
  );

  const actionBindings = useMemo(
    () => [
      { key: 'h', action: game.handleHint, label: 'hint' },
      { key: 'a', action: game.handleAutoComplete, label: 'autoComplete' },
      { key: 'g', action: confirmGiveUpAction, label: 'giveUp' },
      { key: 'z', action: game.handleUndo, label: 'undo' },
    ],
    [game, confirmGiveUpAction],
  );

  useActionKeyboardNav({
    bindings: actionBindings,
    enabled: !!isPlayingForKbd && !loading,
  });

  // **フックは早期 return より前。** 下に置くと state が来た描画でだけ
  // フック数が増え、React が "Rendered more hooks" で落ちる。
  const preview = useDestinationPreview<BeleagueredCastleMoveZone>(selectedSource);

  if (!state) return <GameSkeleton gameKey="beleagueredcastle" layout={{ kind: 'tableau', topRow: 4, tableau: 8 }} />;

  const isPlaying = state.phase === BeleagueredCastlePhase.PLAYING;
  const isGameClear = state.phase === BeleagueredCastlePhase.GAME_CLEAR;
  const isGameOver = state.phase === BeleagueredCastlePhase.GAME_OVER;
  const isEnded = isGameClear || isGameOver;
  // How many of the 52 cards reached a foundation — only needed on game over, so skip the
  // reduce during normal (frequently re-rendered) play.
  const foundationCount = isGameOver ? state.foundation.reduce((sum, pile) => sum + pile.length, 0) : 0;
  // Auto-complete becomes useful once a foundation has built past its ace, so
  // pulse the button only then (mirrors Crescent / Spiderette).
  const autoCompleteReady = state.foundation.some((pile) => pile.length > 1);

  // 選択時に合法な移動先をリング表示している。
  //
  // **枠を出すだけで、押せなくはしない。**押せなくすると E2E の
  // 「最初の列をクリック」が別の列を掴んでしまう。
  // **選ぶ前に行き先が見える (#4454)。** hover / フォーカス中の札にも、選択後と
  // まったく同じ計算を当てる ── 判定を二重に持たないので食い違わない。
  const previewSource = preview.source;
  // The server computes targets with BeleagueredCastle.go canPlaceOn* (ADR-0045).
  const previewTargetData =
    previewSource?.zone === 'tableau' && previewSource.col !== undefined
      ? state.legalTargets[`tableau-${previewSource.col}`]
      : undefined;
  const legalTargets = {
    tableau: new Set(previewTargetData?.tableau ?? []),
    foundation: new Set(previewTargetData?.foundation ?? []),
  };
  // **読み上げは選択中の札について数える。** legalTargets は preview.source
  // (ホバーまたは**フォーカス**で動く) の札のもので、キーボードで札を辿ると
  // 選択とずれる。「選択中のカードを置ける場所」と言いながら別の札の数を
  // 読み上げることになるので、ここだけ選択元から数え直す。
  const selectedTargetData =
    selectedSource?.zone === 'tableau' && selectedSource.col !== undefined
      ? state.legalTargets[`tableau-${selectedSource.col}`]
      : undefined;
  const selectedTargets = {
    tableau: new Set(selectedTargetData?.tableau ?? []),
    foundation: new Set(selectedTargetData?.foundation ?? []),
  };
  const legalTargetCount = selectedTargets.tableau.size + selectedTargets.foundation.size;
  const selectedDestinations = [
    ...[...selectedTargets.foundation].map((idx) => t('destinationFoundation', { suit: tc(SUIT_I18N_KEYS[idx]) })),
    ...[...selectedTargets.tableau].map((col) => t('destinationTableau', { col })),
  ];
  /** Ring for a legal destination: softer while it is only a hover preview. */
  const targetRing = preview.isPreview ? ' rounded ring-2 ring-ds-success/70' : ' rounded ring-2 ring-ds-success';

  const isSourceSelected = (zone: string, col?: number, cardIndex?: number) =>
    selectedSource !== null &&
    selectedSource.zone === zone &&
    selectedSource.col === col &&
    selectedSource.cardIndex === cardIndex;

  const renderTableauColumn = (colIdx: number) => {
    const col = state.tableau[colIdx];
    const tableauColZone: BeleagueredCastleMoveZone = { zone: 'tableau', col: colIdx };
    return (
      <div
        key={`col-${colIdx.toString()}`}
        className={`flex-1 min-w-0${legalTargets.tableau.has(colIdx) ? targetRing : ''}`}
        data-legal-target={legalTargets.tableau.has(colIdx) ? 'true' : undefined}
        data-preview-target={legalTargets.tableau.has(colIdx) && preview.isPreview ? 'true' : undefined}
      >
        <div className="text-center text-xs text-ds-text-muted mb-0.5" aria-hidden="true">
          #{colIdx}
        </div>
        <DropZone
          isDropTarget={dnd.isDropTarget(tableauColZone)}
          onDragOver={dnd.handleDragOver(tableauColZone)}
          onDrop={dnd.handleDrop(tableauColZone)}
          onDragLeave={dnd.handleDragLeave}
          className="relative block"
        >
          <div className="relative" style={{ minHeight: dims.ch }}>
            {col.length === 0 ? (
              <button
                type="button"
                onClick={() => game.handleSelectTarget(tableauColZone)}
                disabled={!isPlaying || loading}
                aria-label={t('emptyColumnAriaLabel', { col: colIdx })}
                style={{ height: dims.ch }}
                className={`w-full rounded border-2 border-dashed border-white/20 text-game-text-muted text-xs flex items-center justify-center bg-transparent ${focusRingWhite}`}
              >
                {t('empty')}
              </button>
            ) : (
              col.map((tc, cardIdx) => {
                const cardZone: BeleagueredCastleMoveZone = {
                  zone: 'tableau',
                  col: colIdx,
                  cardIndex: cardIdx,
                };
                const isTop = cardIdx === col.length - 1;
                return (
                  <div
                    key={`tc-${colIdx.toString()}-${cardIdx.toString()}`}
                    className="absolute left-0 right-0"
                    style={{ top: cardIdx * dims.co }}
                  >
                    {tc.card ? (
                      <button
                        type="button"
                        // **動かせる札だけがプレビューを持つ。** 埋もれた札に出しても、
                        // その札は選べないので嘘になる。
                        {...(isTop ? preview.previewProps(cardZone) : {})}
                        onClick={() => {
                          if (selectedSource) {
                            game.handleSelectTarget(tableauColZone);
                          } else if (isTop) {
                            game.handleSelectSource(cardZone);
                          }
                        }}
                        disabled={!isPlaying || loading || (!isTop && !selectedSource)}
                        aria-label={t('tableauCardAriaLabel', {
                          card: cardAlt(tc.card),
                          col: colIdx,
                          pos: cardIdx,
                        })}
                        aria-pressed={isSourceSelected('tableau', colIdx, cardIdx)}
                        draggable={isPlaying && !loading && isTop}
                        onDragStart={dnd.handleDragStart(cardZone)}
                        onDragEnd={dnd.handleDragEnd}
                        className={`p-0 border-0 bg-transparent w-full rounded ${focusRingWhite} ${isTop ? 'cursor-pointer' : 'cursor-default'} ${isSourceSelected('tableau', colIdx, cardIdx) ? 'ring-2 ring-ds-warning' : ''} ${dnd.isDragSource(cardZone) ? 'opacity-50' : ''}`}
                      >
                        <AnimatedCard
                          card={tc.card}
                          width={dims.cw}
                          draggable={false}
                          style={{ width: '100%' }}
                          wrapperClassName="block w-full"
                        />
                      </button>
                    ) : null}
                  </div>
                );
              })
            )}
            {col.length > 0 && <div style={{ height: (col.length - 1) * dims.co + dims.ch }} />}
          </div>
        </DropZone>
      </div>
    );
  };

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
      title={tc('nav.beleagueredcastle')}
      gameThemeBg={gameTheme.beleagueredcastle.bg}
      phaseName={isGameClear ? t('phase.gameClear') : isGameOver ? t('phase.gameOver') : t('phase.playing')}
      gamePath="/beleagueredcastle"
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
          <span className="text-sm text-ds-text-muted">
            {t('moveCount')}: {state.moveCount}
          </span>
          <span className="sr-only" role="status" aria-live="polite" data-testid="bc-move-count-status">
            {announcedMoveCount === null ? '' : t('moveCountAnnouncement', { count: announcedMoveCount })}
          </span>
          <span className="sr-only" role="status" aria-live="polite" data-testid="bc-selection-status">
            {isPlaying && selectedSource !== null
              ? legalTargetCount > 0
                ? t('selectionMoves', { destinations: selectedDestinations.join(t('listSeparator')) })
                : t('selectionNoMoves')
              : ''}
          </span>
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
    >
      {!cliEnabled && <LandscapeBanner message={t('landscapeBanner')} />}
      <span id={selectSourceHintId} className="sr-only">
        {tc('label.selectSourceFirst')}
      </span>

      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto pt-3 px-2 sm:px-4 lg:px-8">
            <div className="flex gap-2 sm:gap-3 items-start">
              <div className="flex-1 flex gap-1 sm:gap-2" data-tutorial="bc-tableau">
                {[0, 1, 2, 3].map(renderTableauColumn)}
              </div>

              {/* Foundations stay in one column below lg; at lg+ they use a 2x2 grid to fit the 800px desktop play area (#11923). */}
              <div
                className="flex flex-col items-center gap-1 sm:gap-2 mb-3 lg:grid lg:grid-cols-2 lg:self-start"
                data-tutorial="bc-foundation"
              >
                {state.foundation.map((pile, idx) => {
                  const foundationZone: BeleagueredCastleMoveZone = { zone: 'foundation', col: idx };
                  return (
                    <div
                      key={`f-${idx.toString()}`}
                      className={`text-center${legalTargets.foundation.has(idx) ? targetRing : ''}`}
                      data-legal-target={legalTargets.foundation.has(idx) ? 'true' : undefined}
                      data-preview-target={legalTargets.foundation.has(idx) && preview.isPreview ? 'true' : undefined}
                    >
                      <div
                        className={`text-game-text-muted text-xs${compact ? ' mb-0 flex h-5 items-center gap-1' : ' mb-1'}`}
                      >
                        {FOUNDATION_SUITS[idx]}
                        {compact && (
                          <span
                            data-testid={`bc-foundation-progress-${idx.toString()}`}
                            className={`tabular-nums ${pile.length === 13 ? 'text-ds-success' : 'text-game-text-muted'}`}
                          >
                            {pile.length === 13 && <span aria-hidden="true">✓ </span>}
                            {t('foundationProgress', { count: pile.length })}
                          </span>
                        )}
                      </div>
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
                              game.handleSelectTarget(foundationZone);
                            }}
                            disabled={!isPlaying || loading || isAutoCompleting}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('foundationAriaLabel', {
                              suit: FOUNDATION_SUITS[idx],
                              count: pile.length,
                            })}
                            className={`p-0 border-0 bg-transparent cursor-pointer rounded ${focusRingWhite}`}
                          >
                            <AnimatedCard
                              card={pile[pile.length - 1]}
                              width={foundationCardWidth}
                              draggable={false}
                              dealDelay={isAutoCompleting ? idx * 0.15 : 0}
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (!selectedSource) return;
                              game.handleSelectTarget(foundationZone);
                            }}
                            disabled={!isPlaying || loading}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('emptyFoundationAriaLabel', { suit: FOUNDATION_SUITS[idx] })}
                            style={{ width: foundationCardWidth, height: foundationCardHeight }}
                            className={`rounded border-2 border-dashed border-white/30 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite}`}
                          >
                            A
                          </button>
                        )}
                      </DropZone>
                      {!compact && (
                        <div
                          data-testid={`bc-foundation-progress-${idx.toString()}`}
                          className={`text-xs mt-1 tabular-nums ${pile.length === 13 ? 'text-ds-success' : 'text-game-text-muted'}`}
                        >
                          {pile.length === 13 && <span aria-hidden="true">✓ </span>}
                          {t('foundationProgress', { count: pile.length })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex-1 flex gap-1 sm:gap-2">{[4, 5, 6, 7].map(renderTableauColumn)}</div>
            </div>

            {/*
              ライブ領域は**常設**。hint がある間だけ現れる内側の div に付けると、
              領域と中身が同じコミットで現れるので変化として扱われず、読み上げられない
              ことがある (#5596)。
            */}
            <div data-tutorial="bc-hint-display" data-testid="bc-hint-live" role="status" aria-live="polite">
              {hint && (
                <div className="text-ds-warning text-sm mb-2 mt-3">
                  {t('hintAvailable')}: {formatHintZone(t, 'tableau', hint.fromCol)} →{' '}
                  {formatHintZone(t, hint.toZone, hint.toCol)}
                </div>
              )}
            </div>
            <div className="flex justify-center">
              <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />
            </div>

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            {isGameOver && (
              <p data-testid="bc-gameover-summary" className="text-ds-text-muted text-sm text-center mt-1">
                {t('gameOverSummary', {
                  count: foundationCount,
                  percent: Math.round((foundationCount / 52) * 100),
                })}
              </p>
            )}

            <ActionLogSection
              isEndPhase={isEnded}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          {settingsPanel}

          <GameFooter className={`${gameTheme.beleagueredcastle.footer} px-4 py-2.5`}>
            <ErrorAlert message={error ?? hintError} onRetry={retry} />
            <div className="flex gap-2 items-center flex-wrap">
              {isPlaying && (
                <div data-tutorial="bc-controls">
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={game.handleUndo}
                    disabled={loading || isAutoCompleting || !state.canUndo}
                  >
                    {t('undo')}
                  </button>
                  {state.isStalemate && (
                    <StalemateEscapeButton
                      undoToEscape={state.undoToEscape ?? 0}
                      onEscape={game.handleUndoEscape}
                      disabled={loading || isAutoCompleting}
                    />
                  )}
                  <button
                    type="button"
                    className={btnSuccess}
                    onClick={game.handleHint}
                    disabled={loading || isAutoCompleting}
                  >
                    {t('hint')}
                  </button>
                  <button
                    type="button"
                    className={`${btnSuccess}${autoCompleteReady && !loading && !isAutoCompleting ? ' animate-pulse ring-2 ring-ds-success' : ''}`}
                    onClick={game.handleAutoComplete}
                    disabled={loading || isAutoCompleting || !autoCompleteReady}
                    data-testid="autocomplete-button"
                    title={autoCompleteReady ? undefined : t('autoCompleteNotReady')}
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
                dataTutorial="bc-reset-button"
              />
            </div>
            <ActionShortcutsPanel bindings={actionBindings} data-testid="beleaguered-castle-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
