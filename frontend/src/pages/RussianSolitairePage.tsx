import { useCallback, useId, useMemo, useState } from 'react';
import { type RussianSolitaireMoveZone, russianSolitaireApi } from '../api/gameApi';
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
import { useBreakpoint, useCardDimensions, useWindowWidth } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useGiveUpConfirm } from '../hooks/useGiveUpConfirm';
import { useLocalStorageToggle } from '../hooks/useLocalStorageToggle';
import { useMountReset } from '../hooks/useMountReset';
import { useSolitaireDragDrop } from '../hooks/useSolitaireDragDrop';
import { btnDanger, btnOutline, btnSuccess, focusRingWhite } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { RussianSolitaireResponse } from '../types/card';
import { RussianSolitairePhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseRussianSolitaireCommand, RS_HELP } from '../utils/cli/commands/russiansolitaireCommands';
import type { CliGameConfig } from '../utils/cli/types';
import { isRequestedHint } from '../utils/hintRequest';
import { hintCheckboxItem } from '../utils/settingsItems';
import { isTableauAllFaceUp } from '../utils/solitaireUtils';

const FOUNDATION_SUITS = ['♠', '♣', '♥', '♦'] as const;
const noop = () => {};

/** Russian Solitaire tutorial step definitions. */
const RS_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="rs-foundation"]',
    messageKey: 'tutorial.foundation',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="rs-tableau"]',
    messageKey: 'tutorial.tableau',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="rs-controls"]',
    messageKey: 'tutorial.controls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="rs-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Format Russian Solitaire state for CLI display. */
function formatRussianSolitaireState(state: RussianSolitaireResponse): string {
  const lines: string[] = [];
  lines.push('Foundation:');
  for (let i = 0; i < state.foundation.length; i++) {
    const pile = state.foundation[i];
    const top = pile.length > 0 ? `${pile[pile.length - 1].design}-${pile[pile.length - 1].value}` : 'empty';
    lines.push(`  ${FOUNDATION_SUITS[i]}: ${top} (${pile.length})`);
  }
  lines.push('');
  lines.push('Tableau:');
  for (let col = 0; col < state.tableau.length; col++) {
    const cards = state.tableau[col]
      .map((tc, i) => (tc.faceUp && tc.card ? `[${i}]${tc.card.design}-${tc.card.value}` : `[${i}]??`))
      .join(' ');
    lines.push(`  ${col}: ${cards || '(empty)'}`);
  }
  lines.push('');
  lines.push(`Moves: ${state.moveCount}  Phase: ${state.phase}`);
  return lines.join('\n');
}

/** Renders the Russian Solitaire game page. */
export const RussianSolitairePage = withTutorial(RussianSolitairePageContent, 'russiansolitaire', RS_TUTORIAL_STEPS);
/** Inner content of the Russian Solitaire page. */
function RussianSolitairePageContent() {
  const selectSourceHintId = useId();
  const autoCompleteStatusId = useId();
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
  } = useGamePageSetup('russiansolitaire');
  const {
    state,
    setState,
    loading,
    error,
    exec: apiExec,
    retry,
  } = useGameApi<RussianSolitaireResponse, Parameters<typeof russianSolitaireApi.exec>>((...args) =>
    russianSolitaireApi.exec(...args),
  );

  useMountReset(apiExec);

  const [selectedSource, setSelectedSource] = useState<RussianSolitaireMoveZone | null>(null);
  /**
   * The tableau coordinate the mouse is currently over. Russian Solitaire
   * lets a player grab any face-up card AND drag every card above it as a
   * loose block, so on hover we glow every card from `cardIdx` to the column's
   * tail to make the moving block visually unambiguous.
   */
  const [hoveredBlock, setHoveredBlock] = useState<{ col: number; cardIdx: number } | null>(null);

  // The face-down rule is a one-time onboarding note: show it until the player
  // dismisses it, then keep it hidden across resets and future visits so it no
  // longer permanently occupies the space above the tableau (issue #3155).
  const [rulesDismissed, setRulesDismissed] = useLocalStorageToggle('russiansolitaire-rules-dismissed', false);

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('russiansolitaire', state);

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('russiansolitaire');
  const russianSolitaireCliConfig: CliGameConfig<
    RussianSolitaireResponse,
    Parameters<typeof russianSolitaireApi.exec>
  > = useMemo(
    () => ({
      gameName: 'russiansolitaire',
      parseCommand: parseRussianSolitaireCommand,
      formatResponse: formatRussianSolitaireState,
      helpText: RS_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(apiExec, russianSolitaireCliConfig, state, {
    addInput,
    addOutput,
    addError,
    clearLog,
  });

  const { cardHeight, cardOverlap, cardWidth, isMobile } = useCardDimensions();
  const breakpoint = useBreakpoint();
  const isLargeDesktop = breakpoint === 'largeDesktop';
  const windowWidth = useWindowWidth();

  // Responsive card dimensions
  const rs = useMemo(() => {
    // 7 steps at 28px save 42px, covering the 19px overflow plus 20px clearance.
    if (!isMobile) return { cw: cardWidth, ch: cardHeight, co: breakpoint === 'largeDesktop' ? 28 : cardOverlap };
    const padX = 16;
    const gapPx = 4;
    const cols = 7;
    const colW = Math.floor((windowWidth - padX - (cols - 1) * gapPx) / cols);
    const cw = Math.min(Math.max(colW, 28), cardWidth);
    const ch = Math.round(cw * 1.5);
    const co = Math.round(cw * 0.48);
    return { cw, ch, co };
  }, [isMobile, windowWidth, cardWidth, cardHeight, cardOverlap, breakpoint]);

  // Drag-and-drop
  const dispatchMove = useCallback(
    (source: RussianSolitaireMoveZone, target: RussianSolitaireMoveZone) => {
      void apiExec('move', source, target);
    },
    [apiExec],
  );
  const dnd = useSolitaireDragDrop<RussianSolitaireMoveZone>({
    onMove: dispatchMove,
    isPlaying: state?.phase === RussianSolitairePhase.PLAYING,
    disabled: loading,
  });

  // Action handlers
  const handleManualReset = useCallback(() => {
    void apiExec('reset');
  }, [apiExec]);

  const handleGiveUp = useCallback(() => {
    void apiExec('giveup');
  }, [apiExec]);

  // Give-up is irreversible, so route both the button and the `g` key through
  // the confirm dialog — matching reset's guard (issue #2099).
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);

  const handleHint = useCallback(async () => {
    const res = await russianSolitaireApi.exec('hint');
    setState((prev) => (prev ? { ...prev, hint: res.hint } : prev));
  }, [setState]);

  const handleAutoComplete = useCallback(() => {
    if (loading || !state || !isTableauAllFaceUp(state.tableau)) return;
    void apiExec('autocomplete');
  }, [apiExec, loading, state]);

  const handleUndo = useCallback(() => {
    void apiExec('undo');
  }, [apiExec]);

  const handleUndoEscape = useCallback(
    (n: number) => {
      void apiExec('undo_n', undefined, undefined, n);
    },
    [apiExec],
  );

  const handleSelectSource = useCallback(
    (zone: string, col: number, cardIndex: number) => {
      if (
        selectedSource &&
        selectedSource.zone === zone &&
        selectedSource.col === col &&
        selectedSource.cardIndex === cardIndex
      ) {
        setSelectedSource(null);
        return;
      }
      setSelectedSource({ zone, col, cardIndex });
    },
    [selectedSource],
  );

  const handleSelectTarget = useCallback(
    (zone: string, col: number, isLegalTarget: boolean) => {
      if (!selectedSource || !isLegalTarget) return;
      void apiExec('move', selectedSource, { zone, col });
      setSelectedSource(null);
    },
    [apiExec, selectedSource],
  );

  const isPlayingForKbd = state?.phase === RussianSolitairePhase.PLAYING;

  const actionBindings = useMemo(
    () => [
      { key: 'h', action: handleHint, label: 'hint' },
      { key: 'a', action: handleAutoComplete, label: 'autoComplete' },
      { key: 'g', action: confirmGiveUpAction, label: 'giveUp' },
      { key: 'z', action: handleUndo, label: 'undo' },
    ],
    [handleHint, handleAutoComplete, confirmGiveUpAction, handleUndo],
  );

  useActionKeyboardNav({
    bindings: actionBindings,
    enabled: !!isPlayingForKbd && !loading,
  });

  if (error) return <ErrorAlert message={error} onRetry={retry} />;

  if (!state) return <GameSkeleton gameKey="russiansolitaire" layout={{ kind: 'tableau', topRow: 6, tableau: 7 }} />;

  const isPlaying = state.phase === RussianSolitairePhase.PLAYING;
  const isGameClear = state.phase === RussianSolitairePhase.GAME_CLEAR;
  const isGameOver = state.phase === RussianSolitairePhase.GAME_OVER;
  const isEnded = isGameClear || isGameOver;
  const autoCompleteReady = isTableauAllFaceUp(state.tableau);
  // **押していない人にヒントを見せない。**#4483 以降 `Output()` が毎回
  // ヒントを載せるので、`state.hint` を直接読むと常時ハイライトになる (#4605)。
  // **門番はここ。**以降 `requestedHint` を見る箇所で再チェックしない ——
  // 二重に書くと、ゲートされていない別の変数に貼り付けても安全に見えてしまう
  // (#4608 のレビュー指摘)。
  const requestedHint = isRequestedHint(state) ? state.hint : undefined;
  const hintDest = requestedHint
    ? requestedHint.toZone === 'foundation'
      ? t('foundation')
      : `${t('tableau')} ${requestedHint.toCol}`
    : '';
  const hintCard = requestedHint ? state.tableau[requestedHint.fromCol]?.[requestedHint.cardIndex]?.card : null;
  const hintCardName = hintCard ? cardAlt(hintCard) : '';

  const isSourceSelected = (zone: string, col?: number, cardIndex?: number) =>
    selectedSource !== null &&
    selectedSource.zone === zone &&
    selectedSource.col === col &&
    selectedSource.cardIndex === cardIndex;
  const targetKey =
    selectedSource?.zone === 'tableau' && selectedSource.col !== undefined && selectedSource.cardIndex !== undefined
      ? `tableau-${selectedSource.col}-${selectedSource.cardIndex}`
      : null;
  const sourceTargets = targetKey ? state.legalTargets[targetKey] : undefined;
  const legalTargets = {
    tableau: new Set(sourceTargets?.tableau ?? []),
    foundation: new Set(sourceTargets?.foundation ?? []),
  };

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title', { ns: 'common' })}
      groups={[
        {
          items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.russiansolitaire')}
      gameThemeBg={gameTheme.russiansolitaire.bg}
      phaseName={isGameClear ? t('phase.gameClear') : isGameOver ? t('phase.gameOver') : t('phase.playing')}
      gamePath="/russiansolitaire"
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
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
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
          {settingsPanel}
          <LandscapeBanner message={t('landscapeBanner')} />

          <div className="flex-1 overflow-y-auto pt-3 px-2 sm:px-4 lg:px-8">
            <span id={selectSourceHintId} className="sr-only">
              {tc('label.selectSourceFirst')}
            </span>
            {/* Foundation row */}
            <div className="flex gap-1 sm:gap-2 mb-3 items-start justify-center" data-tutorial="rs-foundation">
              {state.foundation.map((pile, i) => {
                const topCard = pile.length > 0 ? pile[pile.length - 1] : null;
                const isTarget = selectedSource !== null;
                const isLegalTarget = legalTargets.foundation.has(i);
                return (
                  <DropZone
                    key={i}
                    onDrop={dnd.handleDrop({ zone: 'foundation', col: i })}
                    onDragOver={dnd.handleDragOver({ zone: 'foundation', col: i })}
                    onDragLeave={dnd.handleDragLeave}
                    isDropTarget={dnd.isDropTarget({ zone: 'foundation', col: i })}
                  >
                    <button
                      type="button"
                      className={`${focusRingWhite} rounded-lg transition-colors ${
                        isLegalTarget
                          ? 'ring-2 ring-ds-success'
                          : isTarget
                            ? 'hover:ring-2 hover:ring-ds-warning cursor-pointer'
                            : ''
                      }`}
                      onClick={() => isTarget && handleSelectTarget('foundation', i, isLegalTarget)}
                      disabled={!isPlaying}
                      aria-disabled={!isTarget || undefined}
                      aria-describedby={!isTarget ? selectSourceHintId : undefined}
                      aria-label={
                        topCard
                          ? t('foundationAriaLabel', {
                              suit: FOUNDATION_SUITS[i],
                              count: pile.length,
                            })
                          : t('emptyFoundationAriaLabel', {
                              suit: FOUNDATION_SUITS[i],
                            })
                      }
                      style={{ width: rs.cw, height: rs.ch }}
                    >
                      {topCard ? (
                        <AnimatedCard card={topCard} width={rs.cw} />
                      ) : (
                        <div
                          className="border-2 border-dashed border-game-border rounded-lg flex items-center justify-center text-game-text-muted"
                          style={{ width: rs.cw, height: rs.ch }}
                        >
                          {FOUNDATION_SUITS[i]}
                        </div>
                      )}
                    </button>
                  </DropZone>
                );
              })}
            </div>

            {/* Tableau */}
            {!rulesDismissed && (
              <div className="flex items-center justify-center gap-1 mb-1" data-testid="rs-facedown-rule" role="note">
                {/* Yukon との唯一の違いである「同スート降順」を伝える。裏向きは動かせない
                    という汎用ルールしか出ていなかった (#4789)。testid は既存のまま。 */}
                <p className="text-game-text-muted text-xs text-center">{t('tableauRule')}</p>
                <button
                  type="button"
                  onClick={() => setRulesDismissed(true)}
                  aria-label={t('dismissRule')}
                  className={`shrink-0 px-2 py-1 text-game-text-muted hover:text-game-text text-sm leading-none ${focusRingWhite} rounded`}
                >
                  ×
                </button>
              </div>
            )}
            <div className="flex gap-1 sm:gap-2 justify-center" data-tutorial="rs-tableau">
              {state.tableau.map((col, colIdx) => (
                <div key={colIdx} className="flex flex-col items-center" style={{ width: rs.cw }}>
                  <div className="text-game-text-muted text-xs mb-1">{colIdx}</div>
                  {col.length === 0 ? (
                    <DropZone
                      onDrop={dnd.handleDrop({ zone: 'tableau', col: colIdx })}
                      onDragOver={dnd.handleDragOver({ zone: 'tableau', col: colIdx })}
                      onDragLeave={dnd.handleDragLeave}
                      isDropTarget={dnd.isDropTarget({ zone: 'tableau', col: colIdx })}
                    >
                      <button
                        type="button"
                        className={`border-2 border-dashed border-game-border rounded-lg flex items-center justify-center text-game-text-muted ${focusRingWhite} ${
                          selectedSource ? 'hover:ring-2 hover:ring-ds-warning cursor-pointer' : ''
                        }`}
                        style={{ width: rs.cw, height: rs.ch }}
                        onClick={() =>
                          selectedSource && handleSelectTarget('tableau', colIdx, legalTargets.tableau.has(colIdx))
                        }
                        disabled={!isPlaying}
                        aria-disabled={!selectedSource || undefined}
                        aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                        aria-label={`${t('empty')} ${t('tableau')} ${colIdx}`}
                      >
                        {t('empty')}
                      </button>
                    </DropZone>
                  ) : (
                    <div className="relative" style={{ width: rs.cw, height: rs.ch + (col.length - 1) * rs.co }}>
                      {col.map((tc, cardIdx) => {
                        const isSelected = isSourceSelected('tableau', colIdx, cardIdx);
                        const zone: RussianSolitaireMoveZone = { zone: 'tableau', col: colIdx, cardIndex: cardIdx };
                        const isDragSrc = dnd.isDragSource(zone);
                        const isLast = cardIdx === col.length - 1;
                        const isLegalTarget = legalTargets.tableau.has(colIdx) && isLast;

                        // Hint highlight (announced via the card aria-labels, no visible text panel)
                        const hintFrom =
                          requestedHint && requestedHint.fromCol === colIdx && requestedHint.cardIndex === cardIdx;
                        const hintTo =
                          requestedHint &&
                          requestedHint.toZone === 'tableau' &&
                          requestedHint.toCol === colIdx &&
                          isLast;
                        const hintAria = hintFrom
                          ? ` ${t('hintFromAria', { dest: hintDest })}`
                          : hintTo
                            ? ` ${t('hintToAria')}`
                            : '';

                        return (
                          <div key={cardIdx} className="absolute" style={{ top: cardIdx * rs.co, zIndex: cardIdx }}>
                            <DropZone
                              onDrop={isLast ? dnd.handleDrop(zone) : noop}
                              onDragOver={isLast ? dnd.handleDragOver(zone) : noop}
                              onDragLeave={isLast ? dnd.handleDragLeave : undefined}
                              isDropTarget={isLast && dnd.isDropTarget({ zone: 'tableau', col: colIdx })}
                            >
                              {tc.faceUp ? (
                                (() => {
                                  const inHoverBlock =
                                    (hoveredBlock?.col === colIdx && cardIdx >= hoveredBlock.cardIdx) ||
                                    (selectedSource?.zone === 'tableau' &&
                                      selectedSource.col === colIdx &&
                                      selectedSource.cardIndex !== undefined &&
                                      cardIdx >= selectedSource.cardIndex);
                                  return (
                                    <button
                                      type="button"
                                      draggable={isPlaying}
                                      onDragStart={dnd.handleDragStart(zone)}
                                      onDragEnd={dnd.handleDragEnd}
                                      onMouseEnter={() => setHoveredBlock({ col: colIdx, cardIdx })}
                                      onMouseLeave={() => setHoveredBlock(null)}
                                      onFocus={() => setHoveredBlock({ col: colIdx, cardIdx })}
                                      onBlur={() => setHoveredBlock(null)}
                                      data-block-member={inHoverBlock || undefined}
                                      aria-pressed={isSelected}
                                      className={`${focusRingWhite} rounded-lg transition-all ${
                                        isSelected ? 'ring-2 ring-ds-warning -translate-y-1' : ''
                                      } ${isDragSrc ? 'opacity-50' : ''} ${
                                        hintFrom ? 'ring-2 ring-ds-info motion-safe:animate-pulse' : ''
                                      } ${hintTo ? 'ring-2 ring-ds-success motion-safe:animate-pulse' : ''} ${
                                        inHoverBlock && !isSelected ? 'ring-2 ring-ds-accent/70' : ''
                                      } ${isLegalTarget ? 'ring-2 ring-ds-success' : ''}`}
                                      onClick={() => {
                                        // Clicking the selected card again deselects it, which
                                        // `handleSelectSource` implements by toggling. That has to be checked
                                        // BEFORE the isLast branch: a selected card that is also last in its
                                        // column would otherwise be treated as a move target and dispatch a move
                                        // onto its own column, which the server rejects — so the player got a
                                        // rejection message instead of a deselect. Found by #4439.
                                        if (selectedSource && !isSelected && isLast) {
                                          handleSelectTarget('tableau', colIdx, legalTargets.tableau.has(colIdx));
                                        } else {
                                          handleSelectSource('tableau', colIdx, cardIdx);
                                        }
                                      }}
                                      disabled={!isPlaying}
                                      // 上に乗る札は全部まとめて動く。画面はリングで
                                      // 示していたが、読み上げには枚数が乗っていな
                                      // かった (#5534)。末尾の1枚だけのときは言わない
                                      // -- 「1枚まとめて」は情報にならない。
                                      aria-label={`${tc.card ? cardAlt(tc.card) : ''}${
                                        col.length - cardIdx > 1
                                          ? ` ${t('blockMoveLabel', { n: col.length - cardIdx })}`
                                          : ''
                                      }${hintAria}`}
                                    >
                                      {tc.card && <AnimatedCard card={tc.card} width={rs.cw} />}
                                    </button>
                                  );
                                })()
                              ) : (
                                <div
                                  role="img"
                                  aria-label={t('faceDownCardLabel', { col: colIdx, pos: cardIdx + 1 })}
                                  title={t('faceDownRule')}
                                >
                                  <AnimatedCardBack width={rs.cw} />
                                </div>
                              )}
                            </DropZone>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Bottom controls */}
          <div data-tutorial="rs-controls">
            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            {error && <ErrorAlert message={error} onRetry={retry} />}

            {/* Visually hidden so the hint costs no footer space, but still announced to AT. */}
            {requestedHint && (
              <div className="sr-only" role="status" aria-live="polite">
                {t('hintAnnouncement', { card: hintCardName, dest: hintDest })}
              </div>
            )}
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <ActionLogSection
              isEndPhase={isEnded}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />

            <GameFooter>
              <GameResetButton
                isGameEnd={isEnded}
                onReset={handleManualReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="rs-reset-button"
              />

              {isPlaying && (
                <>
                  <button type="button" className={btnOutline} onClick={handleHint} disabled={loading}>
                    {t('hint')}
                  </button>
                  <button
                    type="button"
                    className={`${btnSuccess}${autoCompleteReady && !loading ? ' animate-pulse ring-2 ring-ds-success' : ''}${!autoCompleteReady || loading ? ' aria-disabled:opacity-70 aria-disabled:cursor-not-allowed aria-disabled:saturate-50' : ''}`}
                    onClick={handleAutoComplete}
                    aria-disabled={loading || !autoCompleteReady || undefined}
                    aria-describedby={autoCompleteStatusId}
                    data-testid="autocomplete-button"
                  >
                    {t('autoComplete')}
                  </button>
                  {isLargeDesktop ? (
                    <span id={autoCompleteStatusId} className="text-ds-text-muted text-xs self-center">
                      {autoCompleteReady ? t('autoCompleteReady') : t('autoCompleteNotReady')}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className={btnOutline}
                    onClick={handleUndo}
                    disabled={loading || !state.canUndo}
                  >
                    {t('undo')}
                  </button>
                  <button type="button" className={btnDanger} onClick={confirmGiveUpAction} disabled={loading}>
                    {t('giveup')}
                  </button>
                  {state.isStalemate && (
                    <StalemateEscapeButton
                      undoToEscape={state.undoToEscape ?? -1}
                      onEscape={handleUndoEscape}
                      disabled={loading}
                    />
                  )}
                  {!isLargeDesktop && (
                    <div className="w-full">
                      <span id={autoCompleteStatusId} className="text-ds-text-muted text-xs">
                        {autoCompleteReady ? t('autoCompleteReady') : t('autoCompleteNotReady')}
                      </span>
                    </div>
                  )}
                </>
              )}
              <ActionShortcutsPanel bindings={actionBindings} data-testid="russian-solitaire-kbd-shortcuts" />
            </GameFooter>
          </div>
        </>
      )}
    </GamePageShell>
  );
}
