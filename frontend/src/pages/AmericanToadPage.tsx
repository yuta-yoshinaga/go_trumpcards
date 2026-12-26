import { useCallback, useId, useMemo, useRef } from 'react';
import type { americanToadApi } from '../api/gameApi';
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
import { useAmericanToadGame } from '../hooks/useAmericanToadGame';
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
import type { AmericanToadMoveZone, AmericanToadResponse } from '../types/card';
import { AMERICANTOAD_MAX_PASSES } from '../types/games/americantoad';
import { AmericanToadPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { americanToadLegalTargetKey } from '../utils/americanToadLegalTargetKey';
import { cardAlt } from '../utils/cardAlt';
import { AMERICANTOAD_HELP, parseAmericanToadCommand } from '../utils/cli/commands/americantoadCommands';
import { formatAmericanToadState } from '../utils/cli/formatters/americantoadFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

const FOUNDATION_SUITS = ['♠', '♣', '♥', '♦', '♠', '♣', '♥', '♦'] as const;
const TABLEAU_COLS = 8;
const TOTAL_CARDS = 104;

const AT_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="at-reserve"]', messageKey: 'tutorial.reserve', placement: 'bottom', advanceOn: 'next' },
  {
    target: '[data-tutorial="at-foundation"]',
    messageKey: 'tutorial.foundation',
    placement: 'bottom',
    advanceOn: 'next',
  },
  { target: '[data-tutorial="at-tableau"]', messageKey: 'tutorial.tableau', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="at-tableau"]', messageKey: 'tutorial.emptyColumn', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="at-stock"]', messageKey: 'tutorial.stock', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="at-controls"]', messageKey: 'tutorial.controls', placement: 'top', advanceOn: 'next' },
];

/** Renders the American Toad page: a 20-card reserve, eight columns and eight foundations. */
export const AmericanToadPage = withTutorial(AmericanToadPageContent, 'americantoad', AT_TUTORIAL_STEPS);

function formatHintZone(t: (key: string, opts?: Record<string, unknown>) => string, zone: string, idx: number): string {
  if (zone === 'foundation') return t('frontendHint.foundation', { idx });
  if (zone === 'reserve') return t('frontendHint.reserve');
  if (zone === 'waste') return t('frontendHint.waste');
  if (zone === 'stock') return t('frontendHint.stock');
  return t('frontendHint.tableau', { col: idx });
}

function AmericanToadPageContent() {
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
  } = useGamePageSetup('americantoad');
  const game = useAmericanToadGame();
  const { state, loading, error, retry, hintError, selectedSource, hint, isAutoCompleting } = game;

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('americantoad', state);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('americantoad');
  const cliConfig: CliGameConfig<AmericanToadResponse, Parameters<typeof americanToadApi.exec>> = useMemo(
    () => ({
      gameName: 'americantoad',
      parseCommand: parseAmericanToadCommand,
      formatResponse: formatAmericanToadState,
      helpText: AMERICANTOAD_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(game.exec, cliConfig, state, { addInput, addOutput, addError, clearLog });
  const { cardHeight, cardOverlap, cardWidth, isMobile } = useCardDimensions();
  const isLargeDesktop = useBreakpoint() === 'largeDesktop';
  const windowWidth = useWindowWidth();
  const tableauCardRefs = useRef(new Map<string, HTMLButtonElement>());

  const focusTableauCard = (col: number, cardIndex: number) => {
    tableauCardRefs.current.get(`${col}:${cardIndex}`)?.focus();
  };

  const dims = useMemo(() => {
    if (!isMobile) return { cw: cardWidth, ch: cardHeight, co: cardOverlap };
    const padX = 16;
    const gapPx = 4;
    const colW = Math.floor((windowWidth - padX - (TABLEAU_COLS - 1) * gapPx) / TABLEAU_COLS);
    const cw = Math.min(Math.max(colW, 30), cardWidth);
    const ch = Math.round(cw * 1.5);
    const co = Math.round(cw * 0.32);
    return { cw, ch, co };
  }, [isMobile, windowWidth, cardWidth, cardHeight, cardOverlap]);

  const topCardWidth = isLargeDesktop ? DESKTOP_COMPACT_CARD_WIDTH : dims.cw;
  const topCardHeight = isLargeDesktop ? Math.round(topCardWidth * 1.5) : dims.ch;

  const isPlayingForKbd = state?.phase === AmericanToadPhase.PLAYING;

  const dispatchMove = useCallback(
    (source: AmericanToadMoveZone, target: AmericanToadMoveZone) => {
      void game.exec('move', source, target);
    },
    [game],
  );
  const dnd = useSolitaireDragDrop<AmericanToadMoveZone>({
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
      { key: 'd', action: game.handleDraw, label: 'draw' },
      { key: 'h', action: game.handleHint, label: 'hint' },
      { key: 'a', action: game.handleAutoComplete, label: 'autoComplete' },
      { key: 'g', action: confirmGiveUpAction, label: 'giveUp' },
      { key: 'z', action: game.handleUndo, label: 'undo' },
    ],
    [game, confirmGiveUpAction],
  );

  useActionKeyboardNav({ bindings: actionBindings, enabled: !!isPlayingForKbd && !loading });

  // **フックは早期 return より前に。**移動先プレビューは選択状態しか見ないので、
  // state が null の初回描画でも安全に呼べる。
  const preview = useDestinationPreview<AmericanToadMoveZone>(selectedSource);

  if (!state) {
    return <GameSkeleton gameKey="americantoad" layout={{ kind: 'tableau', topRow: 8, tableau: TABLEAU_COLS }} />;
  }

  const isPlaying = state.phase === AmericanToadPhase.PLAYING;
  const isGameClear = state.phase === AmericanToadPhase.GAME_CLEAR;
  const isGameOver = state.phase === AmericanToadPhase.GAME_OVER;
  const isEnded = isGameClear || isGameOver;
  const foundationCount = isGameOver ? state.foundation.reduce((sum, pile) => sum + pile.length, 0) : 0;
  const autoCompleteReady = state.foundation.some((pile) => pile.length > 0);
  // While the reserve holds cards, an empty column belongs to it and refills
  // automatically — the player cannot put anything there by hand.
  const reserveHolds = state.reserve.length > 0;
  const reserveTop = reserveHolds ? state.reserve[state.reserve.length - 1] : null;
  // The stock button doubles as the redeal once the stock runs out.
  const stockActs = state.stockCount > 0 || state.canRedeal;
  const firstCard = state.tableau.findIndex((column) => column.length > 0);

  // **選択後は押すまで正誤が分からず、クリック→サーバーエラーのループになる
  // (#5559)。**8列 + 8組札 + リザーブ + 捨て札と候補が多く、組札は同スート
  // 2つずつという構造なので、なおさら分かりにくい。
  //
  // hover / フォーカス中の札にも**まったく同じ計算**を当てる ── 判定を二重に
  // 持たないので、プレビューと選択後の表示が食い違わない。
  const previewSource = preview.source;
  const previewKey = americanToadLegalTargetKey(previewSource);
  const legalTargets = previewKey ? state.legalTargets[previewKey] : undefined;
  /** Ring for a legal destination: softer while it is only a hover preview. */
  const targetRing = preview.isPreview ? ' rounded ring-2 ring-ds-success/70' : ' rounded ring-2 ring-ds-success';

  const isSourceSelected = (zone: string, col?: number, cardIndex?: number) =>
    selectedSource !== null &&
    selectedSource.zone === zone &&
    selectedSource.col === col &&
    selectedSource.cardIndex === cardIndex;

  const renderTableauColumn = (colIdx: number) => {
    const col = state.tableau[colIdx] ?? [];
    const tableauColZone: AmericanToadMoveZone = { zone: 'tableau', col: colIdx };
    return (
      <div
        key={`col-${colIdx.toString()}`}
        className={`flex-1 min-w-0${legalTargets?.tableau.includes(colIdx) ? targetRing : ''}`}
        data-legal-target={legalTargets?.tableau.includes(colIdx) ? 'true' : undefined}
        data-preview-target={legalTargets?.tableau.includes(colIdx) && preview.isPreview ? 'true' : undefined}
      >
        <div className="text-center text-xs text-ds-text-muted mb-0.5" aria-hidden="true">
          #{colIdx}
          {col.length === 0 && reserveHolds ? ` · ${t('reservedColumnLabel')}` : ''}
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
                onClick={() => selectedSource && game.handleSelectTarget(tableauColZone)}
                disabled={!isPlaying || loading || reserveHolds}
                aria-disabled={!selectedSource || undefined}
                aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                aria-label={
                  reserveHolds
                    ? t('reservedColumnAriaLabel', { col: colIdx })
                    : t('emptyColumnAriaLabel', { col: colIdx })
                }
                style={{ height: dims.ch }}
                className={`w-full rounded border-2 border-dashed border-white/20 text-game-text-muted text-xs flex items-center justify-center bg-transparent ${focusRingWhite}`}
              >
                <span className="flex flex-col items-center">
                  <span>{reserveHolds ? t('reserve') : t('waste')}</span>
                  <span className="text-xs leading-tight">
                    {t(reserveHolds ? 'reservedColumnDescription' : 'emptyColumnDescription')}
                  </span>
                </span>
              </button>
            ) : (
              col.map((tc2, cardIdx) => {
                // Any card can head a run, so every card is a potential source.
                const cardZone: AmericanToadMoveZone = { zone: 'tableau', col: colIdx, cardIndex: cardIdx };
                const isSelected = isSourceSelected('tableau', colIdx, cardIdx);
                return (
                  <div
                    key={`tc-${colIdx.toString()}-${cardIdx.toString()}`}
                    className="absolute left-0 right-0"
                    style={{ top: cardIdx * dims.co }}
                  >
                    {tc2.card ? (
                      <button
                        type="button"
                        ref={(element) => {
                          const key = `${colIdx}:${cardIdx}`;
                          if (element) tableauCardRefs.current.set(key, element);
                          else tableauCardRefs.current.delete(key);
                        }}
                        tabIndex={colIdx === firstCard && cardIdx === 0 ? 0 : -1}
                        onKeyDown={(event) => {
                          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
                          event.preventDefault();
                          const columns = state.tableau;
                          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                            const delta = event.key === 'ArrowUp' ? -1 : 1;
                            focusTableauCard(colIdx, Math.max(0, Math.min(col.length - 1, cardIdx + delta)));
                            return;
                          }
                          for (let step = 1; step < TABLEAU_COLS; step += 1) {
                            const nextCol =
                              (colIdx + (event.key === 'ArrowRight' ? step : TABLEAU_COLS - step)) % TABLEAU_COLS;
                            if (columns[nextCol] && columns[nextCol].length > 0) {
                              focusTableauCard(nextCol, Math.min(cardIdx, columns[nextCol].length - 1));
                              return;
                            }
                          }
                        }}
                        onClick={() => {
                          if (selectedSource) {
                            game.handleSelectTarget(tableauColZone);
                          } else {
                            game.handleSelectSource(cardZone);
                          }
                        }}
                        disabled={!isPlaying || loading}
                        aria-label={t('cardPosAria', { card: cardAlt(tc2.card), col: colIdx, pos: cardIdx + 1 })}
                        aria-pressed={isSelected}
                        draggable={isPlaying && !loading}
                        onDragStart={dnd.handleDragStart(cardZone)}
                        onDragEnd={dnd.handleDragEnd}
                        {...preview.previewProps(cardZone)}
                        className={`p-0 border-0 bg-transparent w-full rounded cursor-pointer ${focusRingWhite} ${isSelected ? 'ring-2 ring-ds-warning' : ''} ${dnd.isDragSource(cardZone) ? 'opacity-50' : ''}`}
                      >
                        <AnimatedCard
                          card={tc2.card}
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

  const wasteTop = state.waste.length > 0 ? state.waste[state.waste.length - 1] : null;
  const wasteZone: AmericanToadMoveZone = { zone: 'waste' };
  const reserveZone: AmericanToadMoveZone = { zone: 'reserve' };

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.americantoad')}
      gameThemeBg={gameTheme.americantoad.bg}
      phaseName={isGameClear ? t('phase.gameClear') : isGameOver ? t('phase.gameOver') : t('phase.playing')}
      gamePath="/americantoad"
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
            {t('baseRankLabel')}: {state.baseRank}
          </span>
          <span className="text-sm text-ds-text-muted">
            {t('moveCount')}: {state.moveCount}
          </span>
          <span className="text-sm text-ds-text-muted">
            {t('passCount', { current: state.passesUsed + 1, max: AMERICANTOAD_MAX_PASSES })}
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
            <div
              className={
                isLargeDesktop
                  ? 'flex flex-wrap justify-center items-start gap-2'
                  : 'flex flex-wrap justify-center items-start gap-3 sm:gap-6 mb-3'
              }
              data-testid={isLargeDesktop ? 'at-top-row' : undefined}
            >
              <div className="text-center" data-tutorial="at-reserve">
                <div className="text-game-text-muted text-xs mb-1">{t('reserve')}</div>
                {reserveTop ? (
                  <button
                    type="button"
                    onClick={() => game.handleSelectSource(reserveZone)}
                    disabled={!isPlaying || loading}
                    aria-label={t('reserveAriaLabel', { card: cardAlt(reserveTop), count: state.reserve.length })}
                    aria-pressed={isSourceSelected('reserve', undefined, undefined)}
                    draggable={isPlaying && !loading}
                    onDragStart={dnd.handleDragStart(reserveZone)}
                    onDragEnd={dnd.handleDragEnd}
                    {...preview.previewProps(reserveZone)}
                    className={`p-0 border-0 bg-transparent cursor-pointer rounded ${focusRingWhite} ${isSourceSelected('reserve', undefined, undefined) ? 'ring-2 ring-ds-warning' : ''}`}
                  >
                    <AnimatedCard card={reserveTop} width={topCardWidth} draggable={false} />
                  </button>
                ) : (
                  <div
                    role="img"
                    aria-label={t('emptyReserveAriaLabel')}
                    style={{ width: topCardWidth, height: topCardHeight }}
                    className="rounded border-2 border-dashed border-white/20 text-game-text-muted text-xs flex items-center justify-center"
                  >
                    {t('empty')}
                  </div>
                )}
                <div className="text-game-text-muted text-xs mt-1">{state.reserve.length}</div>
              </div>

              <div className="flex flex-wrap justify-center gap-1 sm:gap-2" data-tutorial="at-foundation">
                {state.foundation.map((pile, idx) => {
                  const foundationZone: AmericanToadMoveZone = { zone: 'foundation', col: idx };
                  return (
                    <div
                      key={`f-${idx.toString()}`}
                      className={`text-center${legalTargets?.foundation.includes(idx) ? targetRing : ''}`}
                      data-legal-target={legalTargets?.foundation.includes(idx) ? 'true' : undefined}
                      data-preview-target={
                        legalTargets?.foundation.includes(idx) && preview.isPreview ? 'true' : undefined
                      }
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
                            onClick={() => selectedSource && game.handleSelectTarget(foundationZone)}
                            disabled={!isPlaying || loading || isAutoCompleting}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('foundationAriaLabel', {
                              suit: FOUNDATION_SUITS[idx],
                              idx,
                              count: pile.length,
                            })}
                            className={`p-0 border-0 bg-transparent cursor-pointer rounded ${focusRingWhite}`}
                          >
                            <AnimatedCard
                              card={pile[pile.length - 1]}
                              width={topCardWidth}
                              draggable={false}
                              dealDelay={isAutoCompleting ? idx * 0.1 : 0}
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => selectedSource && game.handleSelectTarget(foundationZone)}
                            disabled={!isPlaying || loading}
                            aria-disabled={!selectedSource || undefined}
                            aria-describedby={!selectedSource ? selectSourceHintId : undefined}
                            aria-label={t('emptyFoundationAriaLabel', { suit: FOUNDATION_SUITS[idx], idx })}
                            style={{ width: topCardWidth, height: topCardHeight }}
                            className={`rounded border-2 border-dashed border-white/30 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite}`}
                          >
                            {state.baseRank}
                          </button>
                        )}
                      </DropZone>
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2 items-start" data-tutorial="at-stock">
                <div className="text-center">
                  <div className="text-game-text-muted text-xs mb-1">{state.canRedeal ? t('redeal') : t('stock')}</div>
                  <button
                    type="button"
                    onClick={game.handleDraw}
                    disabled={!isPlaying || loading || isAutoCompleting || !stockActs}
                    aria-label={
                      state.canRedeal
                        ? t('redealAriaLabel')
                        : state.stockCount === 0
                          ? t('emptyStockAriaLabel')
                          : t('stockAriaLabel', { count: state.stockCount })
                    }
                    style={{ width: topCardWidth, height: topCardHeight }}
                    className={`rounded border-2 border-white/30 bg-white/10 text-game-text-muted text-xs flex items-center justify-center ${focusRingWhite} ${state.canRedeal ? 'ring-2 ring-ds-warning' : ''}`}
                  >
                    {state.canRedeal ? '↻' : state.stockCount}
                  </button>
                </div>
                <div className="text-center">
                  <div className="text-game-text-muted text-xs mb-1">
                    {t('waste')}
                    {wasteTop && (
                      <span id="american-toad-waste-count" className="ml-1">
                        {t('wasteCount', { count: state.waste.length })}
                      </span>
                    )}
                  </div>
                  {wasteTop ? (
                    <button
                      type="button"
                      onClick={() => game.handleSelectSource(wasteZone)}
                      disabled={!isPlaying || loading}
                      aria-label={t('wasteCardAriaLabel', { card: cardAlt(wasteTop) })}
                      aria-describedby="american-toad-waste-count"
                      aria-pressed={isSourceSelected('waste', undefined, undefined)}
                      draggable={isPlaying && !loading}
                      onDragStart={dnd.handleDragStart(wasteZone)}
                      onDragEnd={dnd.handleDragEnd}
                      className={`p-0 border-0 bg-transparent cursor-pointer rounded ${focusRingWhite} ${isSourceSelected('waste', undefined, undefined) ? 'ring-2 ring-ds-warning' : ''}`}
                    >
                      <AnimatedCard card={wasteTop} width={topCardWidth} draggable={false} />
                    </button>
                  ) : (
                    <div
                      role="img"
                      aria-label={t('emptyWasteAriaLabel')}
                      style={{ width: topCardWidth, height: topCardHeight }}
                      className="rounded border-2 border-dashed border-white/20 text-game-text-muted text-xs flex items-center justify-center"
                    >
                      {t('empty')}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* One redeal only, and it is easy to spend by reflex. */}
            {isPlaying && state.canRedeal && (
              <p className="text-ds-warning text-sm text-center mb-2">{t('redealAvailable')}</p>
            )}

            <div className="flex gap-1 sm:gap-2 items-start" data-tutorial="at-tableau">
              {Array.from({ length: TABLEAU_COLS }, (_, i) => i).map(renderTableauColumn)}
            </div>

            {/*
              ライブ領域は**常設**。hint がある間だけ現れる内側の div に付けると、
              領域と中身が同じコミットで DOM に入るので変化として扱われず、読み上げ
              られないことがある (#5955)。
            */}
            <div data-tutorial="at-hint-display" data-testid="at-hint-live" role="status" aria-live="polite">
              {hint && (
                <div className="text-ds-warning text-sm mb-2 mt-3">
                  {t('hintAvailable')}: {formatHintZone(t, hint.fromZone, hint.fromIdx)} →{' '}
                  {formatHintZone(t, hint.toZone, hint.toIdx)}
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
              <p data-testid="at-gameover-summary" className="text-ds-text-muted text-sm text-center mt-1">
                {t('gameOverSummary', {
                  count: foundationCount,
                  percent: Math.round((foundationCount / TOTAL_CARDS) * 100),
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

          <GameFooter className={`${gameTheme.americantoad.footer} px-4 py-2.5`}>
            <ErrorAlert message={error ?? hintError} onRetry={retry} />
            <div className="flex gap-2 items-center flex-wrap">
              {isPlaying && (
                <div data-tutorial="at-controls">
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={game.handleDraw}
                    disabled={loading || isAutoCompleting || !stockActs}
                  >
                    {state.canRedeal ? t('redeal') : t('draw')}
                  </button>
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
                dataTutorial="at-reset-button"
              />
            </div>
            <ActionShortcutsPanel bindings={actionBindings} data-testid="americantoad-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
