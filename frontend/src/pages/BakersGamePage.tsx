import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { bakersgameApi, FreeCellMoveZone } from '../api/gameApi';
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
import { useBakersGameGame } from '../hooks/useBakersGameGame';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useGiveUpConfirm } from '../hooks/useGiveUpConfirm';
import { useSolitaireDragDrop } from '../hooks/useSolitaireDragDrop';
import { btnDanger, btnPrimary, btnSuccess, focusRingWhite } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, FreeCellResponse } from '../types/card';
import { FreeCellPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { FREECELL_HELP, parseFreecellCommand } from '../utils/cli/commands/freecellCommands';
import { formatFreecellState } from '../utils/cli/formatters/freecellFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

const FOUNDATION_SUITS = ['♠', '♣', '♥', '♦'] as const;
const BOARD_REGION_SELECTOR =
  '[data-tutorial="fc-free-cells"], [data-tutorial="fc-foundation"], [data-tutorial="fc-tableau"]';
const BOARD_BUTTON_SELECTOR =
  '[data-tutorial="fc-free-cells"] button:not(:disabled), [data-tutorial="fc-foundation"] button:not(:disabled), [data-tutorial="fc-tableau"] button:not(:disabled)';
const BOARD_KEY_DIRECTIONS = {
  ArrowLeft: { x: -1, y: 0, crossX: 0, crossY: 1 },
  ArrowRight: { x: 1, y: 0, crossX: 0, crossY: 1 },
  ArrowUp: { x: 0, y: -1, crossX: 1, crossY: 0 },
  ArrowDown: { x: 0, y: 1, crossX: 1, crossY: 0 },
} as const;

/** Baker's Game tutorial step definitions. */
const BG_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="fc-free-cells"]',
    messageKey: 'tutorial.freeCells',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="fc-foundation"]',
    messageKey: 'tutorial.foundation',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="fc-tableau"]',
    messageKey: 'tutorial.tableau',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="fc-controls"]',
    messageKey: 'tutorial.controls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="fc-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Baker's Game solitaire page (FreeCell with same-suit stacking). */
export const BakersGamePage = withTutorial(BakersGamePageContent, 'bakersgame', BG_TUTORIAL_STEPS);
/** Inner content of the Baker's Game page, wrapped by TutorialProvider. */
function BakersGamePageContent() {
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
  } = useGamePageSetup('bakersgame');
  const {
    state,
    loading,
    error,
    exec,
    retry,
    hintError,
    selectedSource,
    hint,
    handleReset,
    handleGiveUp,
    handleHint,
    handleAutoComplete,
    handleUndo,
    handleUndoEscape,
    handleSelectSource,
    handleSelectTarget,
    handleAutoMove,
    isAutoCompleting,
  } = useBakersGameGame();
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('bakersgame', state);
  const { cardHeight, cardOverlap, cardWidth } = useCardDimensions();
  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('bakersgame');
  const cliConfig: CliGameConfig<FreeCellResponse, Parameters<typeof bakersgameApi.exec>> = useMemo(
    () => ({
      gameName: 'bakersgame',
      parseCommand: parseFreecellCommand,
      formatResponse: formatFreecellState,
      helpText: FREECELL_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(exec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const isPlayingForKbd = state?.phase === FreeCellPhase.PLAYING;

  const dispatchMove = useCallback(
    (source: FreeCellMoveZone, target: FreeCellMoveZone) => {
      void exec('move', source, target);
    },
    [exec],
  );
  const dnd = useSolitaireDragDrop<FreeCellMoveZone>({
    onMove: dispatchMove,
    isPlaying: !!isPlayingForKbd,
    disabled: loading,
  });

  // Double-click / double-tap shortcut: auto-send an exposed card (a tableau
  // top card or a free-cell card) to its foundation, falling back to an empty
  // free cell, when a legal target exists; otherwise do nothing (no error,
  // selection untouched). Disabled while auto-completing.
  const handleAutoMoveShortcut = useCallback(
    (source: FreeCellMoveZone) => {
      if (!state || isAutoCompleting) return;
      const sourceKey =
        source.zone === 'tableau' && source.col !== undefined
          ? `tableau-${source.col}-${state.tableau[source.col].length - 1}`
          : `freecell-${source.cell}`;
      const foundationTarget = state.legalTargets[sourceKey]?.foundation[0];
      const target: FreeCellMoveZone | null =
        foundationTarget !== undefined
          ? { zone: 'foundation', col: foundationTarget }
          : (() => {
              const emptyCell = state.freeCells.indexOf(null);
              return emptyCell === -1 ? null : { zone: 'freecell', cell: emptyCell };
            })();
      if (!target) return;
      handleAutoMove(source, target);
    },
    [state, isAutoCompleting, handleAutoMove],
  );

  const handleManualReset = useCallback(() => {
    hideActionLog();
    handleReset();
  }, [handleReset, hideActionLog]);

  // Give-up is irreversible, so route both the button and the `g` key through
  // the confirm dialog — matching reset's guard (issue #2099).
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);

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

  const [hoveredStack, setHoveredStack] = useState<{ col: number; cardIdx: number } | null>(null);
  const handleBoardKeyDown = useCallback((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !(event.key in BOARD_KEY_DIRECTIONS)
    )
      return;
    const current = event.target;
    if (!(current instanceof HTMLButtonElement) || !current.closest(BOARD_REGION_SELECTOR)) return;

    const direction = BOARD_KEY_DIRECTIONS[event.key as keyof typeof BOARD_KEY_DIRECTIONS];
    const currentRect = current.getBoundingClientRect();
    const currentX = currentRect.left + currentRect.width / 2;
    const currentY = currentRect.top + currentRect.height / 2;
    const candidates = Array.from(document.querySelectorAll<HTMLButtonElement>(BOARD_BUTTON_SELECTOR))
      .filter((button) => button !== current)
      .map((button) => {
        const rect = button.getBoundingClientRect();
        const dx = rect.left + rect.width / 2 - currentX;
        const dy = rect.top + rect.height / 2 - currentY;
        const primary = dx * direction.x + dy * direction.y;
        const secondary = Math.abs(dx * direction.crossX + dy * direction.crossY);
        return { button, primary, secondary };
      })
      .filter(({ primary }) => primary > 0)
      .sort((a, b) => a.primary + 2 * a.secondary - (b.primary + 2 * b.secondary) || a.primary - b.primary);

    if (candidates[0]) {
      event.preventDefault();
      candidates[0].button.focus();
    }
  }, []);

  useEffect(() => {
    window.addEventListener('keydown', handleBoardKeyDown);
    return () => window.removeEventListener('keydown', handleBoardKeyDown);
  }, [handleBoardKeyDown]);

  if (!state) return <GameSkeleton gameKey="bakersgame" layout={{ kind: 'tableau', topRow: 8, tableau: 8 }} />;

  const foundationTotal = state.foundation.reduce((sum, pile) => sum + pile.length, 0);
  const isPlaying = state.phase === FreeCellPhase.PLAYING;
  const isGameClear = state.phase === FreeCellPhase.GAME_CLEAR;
  const isGameOver = state.phase === FreeCellPhase.GAME_OVER;
  const isEnded = isGameClear || isGameOver;

  // Supermove limit: **上限はドメインが決める。**ここで一般式
  // ((1 + freeCells) * 2^emptyCols) を持つと、空き列自身を経由地に使えない
  // ぶんの差が抜け、空き列宛ての束を「動かせる」と見せてサーバーに弾かれる
  // (#5975)。Baker's Game は FreeCell と同じレスポンスを使う。
  const supermoveLimit = state.maxMovableCards;
  const emptyColLimit = state.maxMovableCardsToEmptyColumn;
  const emptyFreeCells = state.freeCells.filter((cell) => cell === null).length;
  const emptyTableauColumns = state.tableau.filter((column) => column.length === 0).length;
  const filledFreeCells = state.freeCells.length - emptyFreeCells;
  const additionalColumnLimit = state.tableau.filter((column) => column.length > 0).length - 1;

  const getAdditionalSlots = (stackSize: number) => {
    // Match the supermove capacity model and find the smallest combination of
    // newly freed cells and columns that can carry this stack.
    for (let total = 1; total <= filledFreeCells + additionalColumnLimit; total += 1) {
      for (let columns = 0; columns <= total; columns += 1) {
        const cells = total - columns;
        if (cells > filledFreeCells || columns > additionalColumnLimit) continue;
        if ((emptyFreeCells + cells + 1) * 2 ** (emptyTableauColumns + columns) >= stackSize) {
          return { cells, columns };
        }
      }
    }
    return null;
  };

  // 選択中の束の枚数。空き列が受け取れるかはこれと emptyColLimit で決まる。
  const selectedStackSize =
    selectedSource?.zone === 'tableau' && selectedSource.col !== undefined && selectedSource.cardIndex !== undefined
      ? (state.tableau[selectedSource.col]?.length ?? 0) - selectedSource.cardIndex
      : 0;

  // 空き列だけ上限が低い。3 箇所 (印・ツールチップ・読み上げ名) が同じ判定を
  // 見ていないと、片方だけ「置ける」と言うことになる。
  const emptyColBlocked = selectedStackSize > emptyColLimit;

  const isSourceSelected = (zone: string, col?: number, cell?: number, cardIndex?: number) =>
    selectedSource !== null &&
    selectedSource.zone === zone &&
    selectedSource.col === col &&
    selectedSource.cell === cell &&
    selectedSource.cardIndex === cardIndex;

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
      title={tc('nav.bakersgame')}
      gameThemeBg={gameTheme.bakersgame.bg}
      phaseName={isGameClear ? t('phase.gameClear') : isGameOver ? t('phase.gameOver') : t('phase.playing')}
      gamePath="/bakersgame"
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
          <span
            data-testid="bg-foundation-total"
            className={foundationTotal === 52 ? 'text-ds-success tabular-nums' : 'tabular-nums'}
          >
            {t('foundationProgress', { count: foundationTotal })}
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
          <LandscapeBanner message={t('landscapeBanner')} />

          <div className="flex-1 overflow-y-auto pt-3 px-4 lg:px-8">
            <span id={selectSourceHintId} className="sr-only">
              {tc('label.selectSourceFirst')}
            </span>

            {/* Free cells + Foundation row */}
            <div className="flex gap-2 mb-3 items-start flex-wrap">
              {/* Free cells */}
              <div className="flex gap-2" data-tutorial="fc-free-cells">
                {state.freeCells.map((card: Card | null, idx: number) => {
                  const freeCellZone: FreeCellMoveZone = { zone: 'freecell', cell: idx };
                  return (
                    <div key={`fc-${idx.toString()}`} className="text-center">
                      <div className="text-game-text-muted text-xs mb-1">
                        <span className="hidden sm:inline">
                          {t('freecell')} {idx}
                        </span>
                        <span className="sm:hidden">
                          {t('freecellShort')}
                          {idx}
                        </span>
                      </div>
                      <DropZone
                        isDropTarget={dnd.isDropTarget(freeCellZone)}
                        onDragOver={dnd.handleDragOver(freeCellZone)}
                        onDrop={dnd.handleDrop(freeCellZone)}
                        onDragLeave={dnd.handleDragLeave}
                      >
                        {card ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              // The second click of a double-click also fires
                              // onClick (detail === 2); ignore it so onDoubleClick
                              // owns the auto-move and selection stays put.
                              if (e.detail >= 2) return;
                              handleSelectSource(freeCellZone);
                            }}
                            onDoubleClick={() => handleAutoMoveShortcut(freeCellZone)}
                            disabled={!isPlaying || loading}
                            aria-label={cardAlt(card)}
                            aria-pressed={isSourceSelected('freecell', undefined, idx)}
                            draggable={isPlaying && !loading}
                            onDragStart={dnd.handleDragStart(freeCellZone)}
                            onDragEnd={dnd.handleDragEnd}
                            className={[
                              'p-0 border-0 bg-transparent cursor-pointer rounded',
                              focusRingWhite,
                              isSourceSelected('freecell', undefined, idx) && 'ring-2 ring-ds-warning',
                              dnd.isDragSource(freeCellZone) && 'opacity-50',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            <AnimatedCard card={card} width={cardWidth} draggable={false} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSelectTarget(freeCellZone)}
                            disabled={!isPlaying || loading}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('emptyFreecellAriaLabel', { idx: String(idx) })}
                            style={{ width: cardWidth, height: cardHeight }}
                            className={`rounded border-2 border-dashed border-white/30 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite}`}
                          >
                            {t('empty')}
                          </button>
                        )}
                      </DropZone>
                    </div>
                  );
                })}
              </div>

              <div className="w-4" />

              {/* Foundation piles */}
              <div className="flex gap-2" data-tutorial="fc-foundation">
                {state.foundation.map((pile: Card[], idx: number) => {
                  const foundationZone: FreeCellMoveZone = { zone: 'foundation', col: idx };
                  return (
                    <div key={`f-${idx.toString()}`} className="text-center">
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
                            onClick={() => handleSelectTarget(foundationZone)}
                            disabled={!isPlaying || loading || isAutoCompleting}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('foundationAriaLabel', {
                              suit: FOUNDATION_SUITS[idx],
                              cardCount: String(pile.length),
                            })}
                            className={`p-0 border-0 bg-transparent cursor-pointer rounded ${focusRingWhite}`}
                          >
                            <AnimatedCard
                              card={pile[pile.length - 1]}
                              width={cardWidth}
                              draggable={false}
                              dealDelay={isAutoCompleting ? idx * 0.15 : 0}
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSelectTarget(foundationZone)}
                            disabled={!isPlaying || loading}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('emptyFoundationAriaLabel', { suit: FOUNDATION_SUITS[idx] })}
                            style={{ width: cardWidth, height: cardHeight }}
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
              <span data-testid="bg-doubleclick-hint" className="text-game-text-muted text-xs self-center">
                {t('doubleClickHint')}
              </span>
            </div>

            {/* Tableau */}
            <div className="relative">
              {/* The same-suit restriction is this game's whole point of difference
                  from Free Cell, and it was only ever stated in the tutorial (#4816). */}
              <div className="mb-0.5 text-center text-xs text-ds-text-muted" data-testid="bg-tableau-rule">
                {t('tableauRule')}
              </div>
              <div className="flex gap-0.5 sm:gap-2 mb-3" data-tutorial="fc-tableau">
                {state.tableau.map((col: (Card | null)[], colIdx: number) => {
                  const tableauColZone: FreeCellMoveZone = { zone: 'tableau', col: colIdx };
                  return (
                    <div key={`col-${colIdx.toString()}`} className="flex-1 min-w-0">
                      <DropZone
                        isDropTarget={dnd.isDropTarget(tableauColZone)}
                        onDragOver={dnd.handleDragOver(tableauColZone)}
                        onDrop={dnd.handleDrop(tableauColZone)}
                        onDragLeave={dnd.handleDragLeave}
                        className="relative block"
                      >
                        <div className="relative" style={{ minHeight: cardHeight }}>
                          {col.length === 0 ? (
                            <button
                              type="button"
                              onClick={() => handleSelectTarget(tableauColZone)}
                              disabled={!isPlaying || loading}
                              aria-disabled={!selectedSource || undefined}
                              aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                              style={{ height: cardHeight }}
                              data-testid={`bg-empty-col-${colIdx.toString()}`}
                              // 空き列だけ上限が低い。選んだ束が超えているなら、
                              // クリックする前に分かるようにする (#5975)。
                              data-empty-col-blocked={emptyColBlocked ? 'true' : undefined}
                              title={
                                emptyColBlocked
                                  ? t('emptyColLimitTooltip', { limit: emptyColLimit, size: selectedStackSize })
                                  : undefined
                              }
                              className={`w-full rounded border-2 border-dashed border-white/20 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite} ${
                                emptyColBlocked ? 'opacity-50' : ''
                              }`}
                              // **理由は名前に載せる。**ボタンは disabled ではないので、
                              // `title` だけだと押せそうに見えたまま、超過している唯一の
                              // 手掛かりが支援技術に届かない。移動元の札は #5820 で
                              // 同じ形にしてある (#6432)。
                              aria-label={
                                emptyColBlocked
                                  ? `${t('emptyTableauColumnAriaLabel', { idx: String(colIdx) })} — ${t('emptyColLimitTooltip', { limit: emptyColLimit, size: selectedStackSize })}`
                                  : t('emptyTableauColumnAriaLabel', { idx: String(colIdx) })
                              }
                            >
                              {t('emptyTableauColumnLabel')}
                            </button>
                          ) : (
                            col.map((card: Card | null, cardIdx: number) => {
                              const cardZone: FreeCellMoveZone = {
                                zone: 'tableau',
                                col: colIdx,
                                cardIndex: cardIdx,
                              };
                              const stackSize = col.length - cardIdx;
                              const exceedsSupermove = stackSize > supermoveLimit;
                              const additionalSlots = exceedsSupermove ? getAdditionalSlots(stackSize) : null;
                              const additionalSlotsKey = additionalSlots
                                ? additionalSlots.cells === 0
                                  ? 'additionalSlotsColumnsOnly'
                                  : additionalSlots.columns === 0
                                    ? 'additionalSlotsCellsOnly'
                                    : 'additionalSlotsTooltip'
                                : null;
                              const limitTooltip = exceedsSupermove
                                ? additionalSlots
                                  ? t('supermoveLimitTooltip', { limit: supermoveLimit }) +
                                    ` — ${t(additionalSlotsKey as string, additionalSlots)}`
                                  : t('supermoveLimitTooltip', { limit: supermoveLimit })
                                : undefined;
                              const isInHoveredBlock =
                                hoveredStack !== null &&
                                hoveredStack.col === colIdx &&
                                cardIdx >= hoveredStack.cardIdx &&
                                col.length - hoveredStack.cardIdx <= supermoveLimit;
                              return (
                                <div
                                  key={`tc-${colIdx.toString()}-${cardIdx.toString()}`}
                                  className="absolute left-0 right-0"
                                  style={{ top: cardIdx * cardOverlap }}
                                >
                                  {card ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        // The second click of a double-click also
                                        // fires onClick (detail === 2); ignore it so
                                        // onDoubleClick owns the auto-move without
                                        // issuing a stray self-target move.
                                        if (e.detail >= 2) return;
                                        if (selectedSource) {
                                          handleSelectTarget(tableauColZone);
                                        } else {
                                          handleSelectSource(cardZone);
                                        }
                                      }}
                                      onDoubleClick={
                                        // Only the exposed top card of a column can auto-move.
                                        cardIdx === col.length - 1 ? () => handleAutoMoveShortcut(cardZone) : undefined
                                      }
                                      disabled={!isPlaying || loading}
                                      // 上限超過は title とリングだけで示していたので、
                                      // ホバーできる人にしか届かない。draggable も落として
                                      // いるのに、動かせない理由が読み上げに出ない (#5820)。
                                      aria-label={
                                        exceedsSupermove
                                          ? `${t('tableauCardAriaLabel', { card: cardAlt(card), col: colIdx, pos: cardIdx })} — ${limitTooltip}`
                                          : t('tableauCardAriaLabel', {
                                              card: cardAlt(card),
                                              col: colIdx,
                                              pos: cardIdx,
                                            })
                                      }
                                      aria-pressed={isSourceSelected('tableau', colIdx, undefined, cardIdx)}
                                      draggable={isPlaying && !loading && !exceedsSupermove}
                                      onDragStart={dnd.handleDragStart(cardZone)}
                                      onDragEnd={dnd.handleDragEnd}
                                      onMouseEnter={() => setHoveredStack({ col: colIdx, cardIdx })}
                                      onMouseLeave={() => setHoveredStack(null)}
                                      onFocus={() => setHoveredStack({ col: colIdx, cardIdx })}
                                      onBlur={() => setHoveredStack(null)}
                                      title={limitTooltip}
                                      data-supermove-blocked={exceedsSupermove ? 'true' : undefined}
                                      data-supermove-block={isInHoveredBlock ? 'true' : undefined}
                                      className={[
                                        'p-0 border-0 bg-transparent cursor-pointer w-full rounded',
                                        focusRingWhite,
                                        isSourceSelected('tableau', colIdx, undefined, cardIdx) &&
                                          'ring-2 ring-ds-warning',
                                        dnd.isDragSource(cardZone) && 'opacity-50',
                                        exceedsSupermove && 'opacity-60 ring-1 ring-ds-error',
                                        isInHoveredBlock && 'ring-2 ring-ds-success',
                                      ]
                                        .filter(Boolean)
                                        .join(' ')}
                                    >
                                      <AnimatedCard
                                        card={card}
                                        width={cardWidth}
                                        draggable={false}
                                        style={{ width: '100%' }}
                                      />
                                    </button>
                                  ) : (
                                    <div style={{ width: cardWidth, height: cardHeight }} />
                                  )}
                                </div>
                              );
                            })
                          )}
                          {col.length > 0 && <div style={{ height: (col.length - 1) * cardOverlap + cardHeight }} />}
                        </div>
                      </DropZone>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Hint display */}
            {/*
              ライブ領域は**常設**。hint がある間だけ現れる内側の div に付けると、
              領域と中身が同じコミットで DOM に入るので変化として扱われず、読み上げ
              られないことがある (#5955)。
            */}
            <div data-testid="bakersgame-hint-live" role="status" aria-live="polite">
              {hint && (
                <div className="text-ds-warning text-sm mb-2">
                  {/* Zone identifiers (tableau/freecell/foundation) double as i18n
                      keys, so they localize instead of showing raw English. */}
                  {t('hintAvailable')}: {t(hint.fromZone)}
                  {hint.fromCol >= 0 ? ` ${hint.fromCol}` : ''}
                  {hint.fromZone === 'tableau' && hint.cardIndex >= 0
                    ? ` ${t('hintCardPosition', { index: hint.cardIndex })}`
                    : ''}{' '}
                  → {t(hint.toZone)}
                  {hint.toCol >= 0 ? ` ${hint.toCol}` : ''}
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

            <ActionLogSection
              isEndPhase={isEnded}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          {/* Settings */}
          {settingsPanel}

          <GameFooter className={`${gameTheme.bakersgame.footer} px-4 py-2.5`}>
            <ErrorAlert message={error ?? hintError} onRetry={retry} />
            <div className="flex gap-2 items-center flex-wrap">
              {isPlaying && (
                <span
                  data-testid="bg-movable-count"
                  aria-live="polite"
                  className="text-ds-text-primary text-xs font-medium bg-ds-surface-elevated rounded px-2 py-1"
                >
                  {t('movableCount', { count: supermoveLimit })}
                  {emptyColLimit > 0 && <> {t('supermoveToEmpty', { limit: emptyColLimit })}</>}
                </span>
              )}
              {isPlaying && (
                <div data-tutorial="fc-controls">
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
                    className={btnSuccess}
                    onClick={handleAutoComplete}
                    disabled={loading || isAutoCompleting}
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
                dataTutorial="fc-reset-button"
              />
            </div>
            <ActionShortcutsPanel bindings={actionBindings} data-testid="bakers-game-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
