import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { SomersetMoveZone, somersetApi } from '../api/gameApi';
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
import { useBreakpoint, useCardDimensions, useWindowWidth } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useDestinationPreview } from '../hooks/useDestinationPreview';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useSolitaireDragDrop } from '../hooks/useSolitaireDragDrop';
import { useSomersetGame } from '../hooks/useSomersetGame';
import { somersetWinRate, useSomersetStats } from '../hooks/useSomersetStats';
import { btnDanger, btnPrimary, btnSuccess, focusRingWhite } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { SomersetResponse } from '../types/card';
import { SomersetPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseSomersetCommand, SOMERSET_HELP } from '../utils/cli/commands/somersetCommands';
import { formatSomersetState } from '../utils/cli/formatters/somersetFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

const FOUNDATION_SUITS = ['♠', '♣', '♥', '♦'] as const;

const BC_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="somerset-foundation"]',
    messageKey: 'tutorial.foundation',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="somerset-tableau"]',
    messageKey: 'tutorial.tableau',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="somerset-tableau"]',
    messageKey: 'tutorial.moves',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="somerset-controls"]',
    messageKey: 'tutorial.controls',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Somerset solitaire game page with 10 tableau columns and 4 foundations. */
export const SomersetPage = withTutorial(SomersetPageContent, 'somerset', BC_TUTORIAL_STEPS);

function formatHintZone(t: (key: string, opts?: Record<string, unknown>) => string, zone: string, col: number): string {
  if (zone === 'foundation') return t('frontendHint.foundation');
  return t('frontendHint.tableau', { col });
}

function SomersetPageContent() {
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
  } = useGamePageSetup('somerset');
  const game = useSomersetGame();
  const { state, loading, error, retry, hintError, selectedSource, hint, isAutoCompleting } = game;
  const hintedCard = hint && state ? (state.tableau[hint.fromCol]?.[hint.cardIndex]?.card ?? null) : null;

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('somerset', state);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('somerset');
  const cliConfig: CliGameConfig<SomersetResponse, Parameters<typeof somersetApi.exec>> = useMemo(
    () => ({
      gameName: 'somerset',
      parseCommand: parseSomersetCommand,
      formatResponse: formatSomersetState,
      helpText: SOMERSET_HELP,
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
  const isLargeDesktop = useBreakpoint() === 'largeDesktop';
  const windowWidth = useWindowWidth();

  // 盤が来る前は 0。その場合 dims は骨組みにしか使われないので、下の clamp で吸収される。
  const tableauColCnt = state?.tableau.length ?? 0;

  const dims = useMemo(() => {
    if (!isMobile) return { cw: cardWidth, ch: cardHeight, co: cardOverlap };
    const padX = 16;
    const gapPx = 4;
    // **桁割りも盤から数える。** タブロー全列 + 中央の組札帯。ここだけ定数のままだと、
    // 列を増やしても幅は 8 列ぶんのまま計算され、携帯で溢れる。
    const totalCols = tableauColCnt + 1;
    const colW = Math.floor((windowWidth - padX - (totalCols - 1) * gapPx) / totalCols);
    const cw = Math.min(Math.max(colW, 30), cardWidth);
    const ch = Math.round(cw * 1.5);
    const co = Math.round(cw * 0.32);
    return { cw, ch, co };
  }, [isMobile, windowWidth, cardWidth, cardHeight, cardOverlap, tableauColCnt]);

  const isPlayingForKbd = state?.phase === SomersetPhase.PLAYING;
  const { stats, recordResult } = useSomersetStats();
  const [bestUpdate, setBestUpdate] = useState(false);
  const recordedRef = useRef(false);
  const currentPhase = state?.phase;
  const currentMoves = state?.moveCount;
  useEffect(() => {
    const ended = currentPhase === SomersetPhase.GAME_CLEAR || currentPhase === SomersetPhase.GAME_OVER;
    if (!ended) {
      recordedRef.current = false;
      return;
    }
    if (recordedRef.current) return;
    recordedRef.current = true;
    const won = currentPhase === SomersetPhase.GAME_CLEAR;
    const update = recordResult({ won, moves: currentMoves ?? 0 });
    setBestUpdate(won ? update : false);
  }, [currentPhase, currentMoves, recordResult]);

  const dispatchMove = useCallback(
    (source: SomersetMoveZone, target: SomersetMoveZone) => {
      void game.exec('move', source, target);
    },
    [game],
  );
  const dnd = useSolitaireDragDrop<SomersetMoveZone>({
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
    enabled: !!isPlayingForKbd && !loading && actionLog === null,
  });

  // **フックは早期 return より前。** 下に置くと state が来た描画でだけ
  // フック数が増え、React が "Rendered more hooks" で落ちる。
  const preview = useDestinationPreview<SomersetMoveZone>(selectedSource);

  if (!state) return <GameSkeleton gameKey="somerset" layout={{ kind: 'tableau', topRow: 4, tableau: 10 }} />;

  const isPlaying = state.phase === SomersetPhase.PLAYING;
  const isGameClear = state.phase === SomersetPhase.GAME_CLEAR;
  const isGameOver = state.phase === SomersetPhase.GAME_OVER;
  const isEnded = isGameClear || isGameOver;
  const foundationCount = state.foundation.reduce((sum, pile) => sum + pile.length, 0);
  // Auto-complete becomes useful once a foundation has built past its ace, so
  // pulse the button only then (mirrors Crescent / Spiderette).
  const autoCompleteReady = state.foundation.some((pile) => pile.length > 1);

  // **列数はサーバが返す盤から数える。** 添字を書き並べると、ドメインが列を増やした
  // ときに画面からだけ列が消える (この issue がまさにそれ)。
  const tableauCols = state.tableau.map((_, i) => i);
  const leftCols = tableauCols.slice(0, Math.ceil(tableauCols.length / 2));
  const rightCols = tableauCols.slice(Math.ceil(tableauCols.length / 2));

  // 選択時に合法な移動先をリング表示している。
  //
  // **枠を出すだけで、押せなくはしない。**押せなくすると E2E の
  // 「最初の列をクリック」が別の列を掴んでしまう。
  // **選ぶ前に行き先が見える (#4454)。** hover / フォーカス中の札にも、選択後と
  // まったく同じサーバー由来の集合を選択・hover に当てる。
  const previewSource = preview.source;
  const legalForSource =
    previewSource?.zone === 'tableau' && previewSource.col !== undefined
      ? state.legalTargets[`tableau-${previewSource.col}`]
      : undefined;
  // The server computes targets through Somerset.go canPlaceOn* (ADR-0045).
  const legalTargets = {
    tableau: new Set(legalForSource?.tableau ?? []),
    foundation: new Set(legalForSource?.foundation ?? []),
  };
  /** Ring for a legal destination: softer while it is only a hover preview. */
  const targetRing = preview.isPreview ? ' rounded ring-2 ring-ds-success/70' : ' rounded ring-2 ring-ds-success';

  const isSourceSelected = (zone: string, col?: number, cardIndex?: number) =>
    selectedSource !== null &&
    selectedSource.zone === zone &&
    selectedSource.col === col &&
    selectedSource.cardIndex === cardIndex;

  const renderTableauColumn = (colIdx: number) => {
    const col = state.tableau[colIdx];
    const tableauColZone: SomersetMoveZone = { zone: 'tableau', col: colIdx };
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
                aria-disabled={!selectedSource || undefined}
                aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                aria-label={t('emptyColumnAriaLabel', { col: colIdx })}
                style={{ height: dims.ch }}
                className={`w-full rounded border-2 border-dashed border-white/20 text-game-text-muted text-xs flex items-center justify-center bg-transparent ${focusRingWhite}`}
              >
                {t('empty')}
              </button>
            ) : (
              col.map((tc, cardIdx) => {
                const cardZone: SomersetMoveZone = {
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
                        aria-label={t('cardAriaLabel', {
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

  const messageBox = (
    <GameMessageBox message={state.message} messageCode={state.messageCode} messageParams={state.messageParams} />
  );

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
      title={tc('nav.somerset')}
      gameThemeBg={gameTheme.somerset.bg}
      phaseName={isGameClear ? t('phase.gameClear') : isGameOver ? t('phase.gameOver') : t('phase.playing')}
      gamePath="/somerset"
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
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
    >
      {!cliEnabled && <LandscapeBanner message={t('landscapeBanner')} />}

      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto pt-3 px-2 sm:px-4 lg:px-8">
            <span id={selectSourceHintId} className="sr-only">
              {tc('label.selectSourceFirst')}
            </span>
            <div className="flex gap-2 sm:gap-3 items-start">
              <div className="flex-1 flex gap-1 sm:gap-2" data-tutorial="somerset-tableau">
                {leftCols.map(renderTableauColumn)}
              </div>

              <div
                className={`${isLargeDesktop ? 'grid grid-cols-2 items-center' : 'flex flex-col items-center'} gap-1 sm:gap-2 mb-3`}
                data-tutorial="somerset-foundation"
                data-testid="somerset-foundations"
              >
                <div className={`text-ds-text-muted text-xs${isLargeDesktop ? ' col-span-2' : ''}`}>
                  {t('foundationProgress', { count: foundationCount, total: state.totalCardCount })}
                </div>
                {state.foundation.map((pile, idx) => {
                  const foundationZone: SomersetMoveZone = { zone: 'foundation', col: idx };
                  return (
                    <div
                      key={`f-${idx.toString()}`}
                      className={`text-center${legalTargets.foundation.has(idx) ? targetRing : ''}`}
                      data-legal-target={legalTargets.foundation.has(idx) ? 'true' : undefined}
                      data-preview-target={legalTargets.foundation.has(idx) && preview.isPreview ? 'true' : undefined}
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
                            onClick={() => game.handleSelectTarget(foundationZone)}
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
                              width={dims.cw}
                              draggable={false}
                              dealDelay={isAutoCompleting ? idx * 0.15 : 0}
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => game.handleSelectTarget(foundationZone)}
                            disabled={!isPlaying || loading}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('emptyFoundationAriaLabel', {
                              suit: FOUNDATION_SUITS[idx],
                              placed: foundationCount,
                              total: state.totalCardCount,
                            })}
                            style={{ width: dims.cw, height: dims.ch }}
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

              <div className="flex-1 flex gap-1 sm:gap-2">{rightCols.map(renderTableauColumn)}</div>
            </div>

            {/*
              ライブ領域は**常設**。hint がある間だけ現れる内側の div に付けると、
              領域と中身が同じコミットで現れるので変化として扱われず、読み上げられない
              ことがある (#5596)。
            */}
            <div
              data-tutorial="somerset-hint-display"
              data-testid="somerset-hint-live"
              role="status"
              aria-live="polite"
            >
              {hint && hintedCard && (
                <div className="text-ds-warning text-sm mb-2 mt-3">
                  {t('hintMove', {
                    card: cardAlt(hintedCard),
                    from: formatHintZone(t, 'tableau', hint.fromCol),
                    to: formatHintZone(t, hint.toZone, hint.toCol),
                  })}
                </div>
              )}
            </div>
            <div className="flex justify-center">
              <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />
            </div>

            {isGameOver && (
              <p data-testid="somerset-gameover-summary" className="text-ds-text-muted text-sm text-center mt-1">
                {t('gameOverSummary', {
                  count: foundationCount,
                  total: state.totalCardCount,
                  percent: Math.round((foundationCount / state.totalCardCount) * 100),
                })}
              </p>
            )}

            {isMobile && messageBox}
            <ActionLogSection
              isEndPhase={isEnded}
              availableDuringPlay
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />

            {isGameClear && bestUpdate && (
              <div
                data-testid="somerset-best-badge"
                role="status"
                className="text-center text-ds-success font-semibold text-sm mb-2"
              >
                {t('stats.newBest')}
              </div>
            )}
          </div>

          {settingsPanel}

          <GameFooter className={`${gameTheme.somerset.footer} px-4 py-2.5`} message={!isMobile && messageBox}>
            <ErrorAlert message={error ?? hintError} onRetry={retry} />
            <div className="flex gap-2 items-center flex-wrap">
              <div data-testid="somerset-stats-panel" className="w-full text-game-text-muted text-xs">
                {t('stats.winRate', { rate: somersetWinRate(stats) })} ({stats.wins}/{stats.plays})
                {stats.fewestMoves !== null && <> · {t('stats.fewestMoves', { moves: stats.fewestMoves })}</>}
              </div>
              {isPlaying && (
                <div data-tutorial="somerset-controls">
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
                dataTutorial="somerset-reset-button"
              />
            </div>
            <ActionShortcutsPanel bindings={actionBindings} data-testid="somerset-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
