import { useCallback, useEffect, useMemo, useState } from 'react';
import { briscolaApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardNavShortcutsPanel } from '../components/CardNavShortcutsPanel';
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
import { RotatedTrumpStock } from '../components/RotatedTrumpStock';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { TrickDisplay } from '../components/TrickDisplay';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCardKeyboardNav } from '../hooks/useCardKeyboardNav';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { btnSuccess } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { BriscolaResponse } from '../types/card';
import { BriscolaPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { BRISCOLA_HELP, parseBriscolaCommand } from '../utils/cli/commands/briscolaCommands';
import { formatBriscolaState } from '../utils/cli/formatters/briscolaFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { isRequestedHint } from '../utils/hintRequest';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Tutorial steps for the Briscola page. */
const BRISCOLA_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="briscola-trump"]', messageKey: 'tutorial.trump', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="briscola-trick"]', messageKey: 'tutorial.trick', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="briscola-hand"]', messageKey: 'tutorial.hand', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="briscola-score"]', messageKey: 'tutorial.score', placement: 'bottom', advanceOn: 'next' },
];

/** Suit labels for display. */
const SUIT_LABELS: Record<number, string> = { 1: '♠', 2: '♣', 3: '♥', 4: '♦' };

/** Return the Briscola scoring value for a card. */
function briscolaCardPoints(value: number): number {
  const points: Record<number, number> = { 1: 11, 3: 10, 11: 2, 12: 3, 13: 4 };
  return points[value] ?? 0;
}

/**
 * Inner content for the Briscola page (wrapped by `withTutorial` below).
 *
 * Renders the 2-player Italian trick-taking game with a face-up trump card,
 * no must-follow rule, and per-card point values (A=11, 3=10, K=4, Q=3, J=2).
 * Players hold 3 cards, replenished from the stock after each trick; the game
 * ends when all 40 cards have been played and the player with more than 60
 * points wins.
 */
function BriscolaPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('briscola');
  const {
    state,
    loading,
    error,
    exec: dispatch,
    retry,
  } = useGameApi<BriscolaResponse, Parameters<typeof briscolaApi.exec>>(briscolaApi.exec);
  const { cardWidth, isMobile } = useCardDimensions();
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('briscola');
  const cliConfig: CliGameConfig<BriscolaResponse, Parameters<typeof briscolaApi.exec>> = useMemo(
    () => ({
      gameName: 'briscola',
      parseCommand: (input: string) => parseBriscolaCommand(input, state),
      formatResponse: formatBriscolaState,
      helpText: BRISCOLA_HELP,
    }),
    [state],
  );
  const { handleCommand } = useCliGame(dispatch, cliConfig, state, { addInput, addOutput, addError, clearLog });

  // Initial reset on mount.
  useMountReset(dispatch);

  const handleReset = useCallback(() => {
    hideActionLog();
    void dispatch('reset');
  }, [dispatch, hideActionLog]);

  const handlePlay = useCallback(
    (idx: number) => {
      void dispatch('play', idx);
    },
    [dispatch],
  );

  const handleNext = useCallback(() => {
    void dispatch('next');
  }, [dispatch]);

  const handleHint = useCallback(() => {
    void dispatch('hint');
  }, [dispatch]);

  // Keyboard hand selection: number keys highlight a card, Enter plays it,
  // Escape clears. Mouse/touch still plays a card directly on click.
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const isHumanTurnForKbd =
    state?.phase === BriscolaPhase.PLAY && state.players[state.currentPlayerIdx]?.isHuman === true;
  const humanCardCountForKbd = state?.players.find((p) => p.isHuman)?.cards?.length ?? 0;
  // Drop any stale highlight when the turn or trick moves on.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the highlight whenever the turn/phase changes.
  useEffect(() => {
    setSelectedIdx(null);
  }, [state?.currentPlayerIdx, state?.phase]);
  const toggleSelect = useCallback((idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  }, []);
  const clearSelect = useCallback(() => setSelectedIdx(null), []);
  const confirmPlay = useCallback(() => {
    if (selectedIdx !== null) {
      handlePlay(selectedIdx);
      setSelectedIdx(null);
    }
  }, [selectedIdx, handlePlay]);
  useCardKeyboardNav({
    cardCount: humanCardCountForKbd,
    onToggle: toggleSelect,
    onConfirm: confirmPlay,
    onClear: clearSelect,
    enabled: !!isHumanTurnForKbd && !loading && !actionLog,
  });

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('briscola', state);

  if (!state) {
    return <GameSkeleton gameKey="briscola" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 3 }} />;
  }

  const trumpLabel = (
    <span className="text-ds-text-muted text-sm" data-testid="briscola-trump-label">
      {state.trumpSuit > 0 ? t('header.trump', { suit: SUIT_LABELS[state.trumpSuit] }) : t('header.trumpNone')}
    </span>
  );

  const human = state.players.find((p) => p.isHuman);
  const cpu = state.players.find((p) => !p.isHuman);
  const isPlayPhase = state.phase === BriscolaPhase.PLAY;
  const isTrickEnd = state.phase === BriscolaPhase.TRICK_END;
  const isGameEnd = state.phase === BriscolaPhase.GAME_END || state.gameEndFlag;
  const isHumanTurn = isPlayPhase && state.players[state.currentPlayerIdx]?.isHuman === true;

  // 要求済みのサーバーヒント (hint コマンドの結果)。要求していなければ null。
  // 下の FrontendHintTooltip とは排他 -- どちらも同じ state.hint を出すので、
  // 要求したときは具体的なバナーだけを残す。
  // (真偽値ではなく値にしているのは、null チェックで state.hint を絞るため。)
  const serverHint = state.hint && isRequestedHint(state) ? state.hint : null;
  const suggestedCard = serverHint?.cardIndex !== undefined ? human?.cards[serverHint.cardIndex] : undefined;

  const phaseName = isGameEnd ? t('phase.gameEnd') : isTrickEnd ? t('phase.trickEnd') : t('phase.play');

  const resultBanner = (() => {
    if (!isGameEnd) return null;
    const p0 = state.players[0]?.points ?? 0;
    const p1 = state.players[1]?.points ?? 0;
    const params = { p0: String(p0), p1: String(p1) };
    if (state.winnerIdx === 0) return t('result.youWin', params);
    if (state.winnerIdx === 1) return t('result.cpuWin', params);
    return t('result.tie', params);
  })();

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.briscola')}
      gameThemeBg={gameTheme.briscola.bg}
      phaseName={phaseName}
      isHumanTurn={isHumanTurn}
      gamePath="/briscola"
      gameEndFlag={!!state.gameEndFlag}
      winShow={isGameEnd && state.winnerIdx === 0}
      loading={loading}
      confirmOpen={confirmOpen}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
    >
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto pt-3 px-4 lg:px-8">
            <div className="text-ds-text-primary text-center mb-3" data-tutorial="briscola-score">
              <span className="mr-4">
                {t('header.trick')}: {state.trickNumber}
              </span>
              <span className="mr-4">
                {t('header.stock')}: {state.stockRemaining}
              </span>
              <span>
                {t('header.points')} — {t('header.you')}: {human?.points ?? 0} / {t('header.cpu')}: {cpu?.points ?? 0}
              </span>
            </div>
            <section aria-label={t('header.scoreProgress')} className="flex justify-center gap-6 mb-4">
              {state.players.map(({ isHuman: playerIsHuman, points }) => {
                const label = playerIsHuman ? t('header.you') : t('header.cpu');
                return (
                  <div key={label} className="flex items-center gap-2">
                    <span className="text-ds-text-muted text-sm">{label}</span>
                    <progress
                      aria-label={t('header.scoreProgressLabel', { player: label, points, target: 61 })}
                      className="w-24 accent-ds-accent"
                      max={61}
                      value={Math.min(points, 61)}
                    />
                  </div>
                );
              })}
            </section>

            {/* CPU info + trump card */}
            <div className="flex flex-wrap items-start gap-4 mb-4">
              <div className="p-2 rounded bg-black/30 text-ds-text-muted text-sm">
                {t('header.cpu')}: {cpu?.cardCount ?? 0} / {t('header.tricks')}: {cpu?.trickCount ?? 0}
              </div>
              <div
                className="flex items-center gap-2 rounded bg-black/30 p-2"
                data-testid="briscola-stock"
                data-tutorial="briscola-trump"
              >
                {state.trumpCard ? (
                  <RotatedTrumpStock
                    label={trumpLabel}
                    trumpCard={<AnimatedCard card={state.trumpCard} width={Math.round(cardWidth * 0.7)} />}
                    stockRemaining={state.stockRemaining}
                    cardWidth={cardWidth}
                    deckTestId="briscola-stock-deck"
                  />
                ) : (
                  trumpLabel
                )}
              </div>
            </div>

            {/* Current trick */}
            <TrickDisplay
              currentTrick={state.currentTrick}
              players={state.players}
              cardWidth={cardWidth}
              label={t('currentTrick')}
              dataTutorial="briscola-trick"
            />

            {/* Result banner */}
            {resultBanner && (
              <div className="text-center text-xl my-4 text-ds-accent font-semibold" role="status">
                {resultBanner}
              </div>
            )}

            {isMobile && (
              <GameMessageBox
                message={state.message}
                messageCode={state.messageCode}
                messageParams={state.messageParams}
              />
            )}
            <ErrorAlert message={error} onRetry={retry} />

            {/* Server hint text (populated by the hint command). */}
            {serverHint && (
              <p className="mt-3 text-sm text-ds-accent" data-testid="briscola-hint">
                {t('hint.available')}: {t(`hint.${serverHint.reason}`)}
                {serverHint.cardIndex !== undefined &&
                  suggestedCard &&
                  ` ${t('hint.card', { index: serverHint.cardIndex, name: cardAlt(suggestedCard) })}`}
              </p>
            )}
          </div>

          <GameFooter
            message={
              isMobile ? undefined : (
                <GameMessageBox
                  message={state.message}
                  messageCode={state.messageCode}
                  messageParams={state.messageParams}
                />
              )
            }
            className={`${gameTheme.briscola.footer} px-4 py-2.5`}
            actions={
              <div className="flex flex-wrap gap-2">
                {isTrickEnd && (
                  <button type="button" className={btnSuccess} onClick={handleNext} disabled={loading}>
                    {t('actions.next')}
                  </button>
                )}
                {isHumanTurn && (
                  <button type="button" className={btnSuccess} onClick={handleHint} disabled={loading}>
                    {t('actions.hint')}
                  </button>
                )}
                {/* 決着後は失うものが無いので確認を挟まない ── 共通ボタンに任せる (#5608)。 */}
                <GameResetButton
                  isGameEnd={isGameEnd}
                  onReset={handleReset}
                  requestConfirm={requestConfirm}
                  loading={loading}
                />
              </div>
            }
          >
            {human && human.cards.length > 0 && (
              <div data-tutorial="briscola-hand">
                <div className="text-ds-text-muted text-sm mb-1">
                  {t('header.you')}: {human.cardCount} / {t('header.tricks')}: {human.trickCount}
                </div>
                <div className="flex flex-wrap gap-2">
                  {human.cards.map((card, idx) => (
                    <button
                      key={`${card.design}-${card.value}-${idx}`}
                      type="button"
                      onClick={() => handlePlay(idx)}
                      disabled={loading || !isHumanTurn}
                      aria-label={t('actions.playCardAria', {
                        card: cardAlt(card),
                        points: briscolaCardPoints(card.value),
                      })}
                      aria-pressed={selectedIdx === idx}
                      className={`rounded disabled:opacity-50 ${
                        selectedIdx === idx ? 'ring-2 ring-ds-accent -translate-y-1 transition-transform' : ''
                      }`}
                    >
                      <AnimatedCard card={card} width={cardWidth} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </GameFooter>

          {/*
           * Single hint surface: the server hint (requested with the `hint` command and
           * evaluated against the real game state) and the frontend heuristic tooltip are
           * mutually exclusive. When the player has explicitly asked the backend, that
           * answer supersedes the local approximation so the two can never contradict
           * each other on screen (#4753 -- CassinoPage.tsx uses the same pattern).
           */}
          {!serverHint && <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />}

          {settingsPanel}

          <ActionLogSection
            isEndPhase={isGameEnd}
            availableDuringPlay
            actionLog={actionLog}
            showActionLog={showActionLog}
            hideActionLog={hideActionLog}
          />
          {/* Keep the keyboard help after the action log so it remains last on the page. */}
          <CardNavShortcutsPanel data-testid="briscola-kbd-shortcuts" />
        </>
      )}
    </GamePageShell>
  );
}

/** Briscola page wrapped with TutorialProvider. */
export const BriscolaPage = withTutorial(BriscolaPageContent, 'briscola', BRISCOLA_TUTORIAL_STEPS);
