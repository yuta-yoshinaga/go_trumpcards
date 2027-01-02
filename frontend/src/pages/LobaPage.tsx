import { useEffect, useMemo, useState } from 'react';
import type { lobaApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardBack } from '../components/CardImage';
import { CpuAccordion } from '../components/CpuAccordion';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { LandscapeBanner } from '../components/LandscapeBanner';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { RoundScoreAnnouncement } from '../components/RoundScoreAnnouncement';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useBreakpoint, useCardDimensions, useDenseLargeDesktopCardSize } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useLobaGame } from '../hooks/useLobaGame';
import { btnPrimary, btnSecondary } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { LobaResponse } from '../types/card';
import { LobaPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { LOBA_HELP, parseLobaCommand } from '../utils/cli/commands/lobaCommands';
import { formatLobaState } from '../utils/cli/formatters/lobaFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { findPlayerName, playerName } from '../utils/playerUtils';
import { hintCheckboxItem } from '../utils/settingsItems';

const OPPONENT_CARD_WIDTH_RATIO = 0.55;
const MOBILE_DISCARD_CARD_WIDTH_RATIO = 0.55;
const MOBILE_MELD_CARD_WIDTH_RATIO = 0.45;
const DESKTOP_MELD_CARD_WIDTH_RATIO = 0.7;

const LB_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="lb-rule"]', messageKey: 'tutorial.pierna', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="lb-rule"]', messageKey: 'tutorial.joker', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="lb-melds"]', messageKey: 'tutorial.deck', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="lb-seats"]', messageKey: 'tutorial.score', placement: 'bottom', advanceOn: 'next' },
];

/** Renders the Loba page: 108 cards, melds needing three suits, out at 101. */
export const LobaPage = withTutorial(LobaPageContent, 'loba', LB_TUTORIAL_STEPS);

function LobaPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('loba');
  const game = useLobaGame();
  const { state, loading, error, retry } = game;

  // Which hand cards are selected. A meld is several cards at once, so
  // selection has to be explicit rather than click-to-play.
  const [selected, setSelected] = useState<number[]>([]);
  const [meldTarget, setMeldTarget] = useState<number | null>(null);

  useEffect(() => {
    const drawnIndex = game.drawnDiscardIndex;
    if (drawnIndex !== null)
      setSelected((previous) => (previous.includes(drawnIndex) ? previous : [...previous, drawnIndex]));
  }, [game.drawnDiscardIndex]);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('loba');
  const cliConfig: CliGameConfig<LobaResponse, Parameters<typeof lobaApi.exec>> = useMemo(
    () => ({
      gameName: 'loba',
      parseCommand: parseLobaCommand,
      formatResponse: formatLobaState,
      helpText: LOBA_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(game.exec, cliConfig, state, { addInput, addOutput, addError, clearLog });
  const { cardWidth, isMobile } = useCardDimensions();
  const denseCardSize = useDenseLargeDesktopCardSize();
  const isLargeDesktop = useBreakpoint() === 'largeDesktop';
  const handCardWidth = isLargeDesktop ? denseCardSize.width : cardWidth;
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('loba', state);

  if (!state) {
    return <GameSkeleton gameKey="loba" layout={{ kind: 'tableau', topRow: 3, tableau: 4 }} />;
  }

  const ended = state.phase === LobaPhase.GAME_END;
  const drawing = state.phase === LobaPhase.DRAW;
  const acting = state.phase === LobaPhase.ACT;
  const roundOver = state.phase === LobaPhase.ROUND_END;
  const human = state.players.find((p) => p.isHuman);
  const opponents = state.players.filter((p) => !p.isHuman);
  const isHumanTurn = !ended && state.currentPlayerIdx === 0;

  const toggleCard = (i: number) => {
    setSelected((prev) => (prev.includes(i) ? prev.filter((n) => n !== i) : [...prev, i]));
  };

  const meldKindName = (kind: number) => (kind === 0 ? t('pierna') : t('escalera'));

  // CUI は hintDraw / hintMeld で「どちらから引くか」「どの札でメルドするか」を
  // 明示しているのに、Web は捨て札 1 枚のリングしか使っておらず、ロバの核心の
  // 2 アクションが不可視だった (#4882)。
  // 判定が `frontendHintEnabled` だけなのは、このゲームの hint がゲーム追加時
  // (#4414) から Output に乗る常時表示で、`isRequestedHint` を通すと恒久的に
  // false になるため。check-hint-gate の ALLOWED に登録済み。
  const hintMeldIndices = new Set(frontendHintEnabled && acting ? (state.hint?.cardIndices ?? []) : []);
  const hintDrawStock = frontendHintEnabled && drawing ? state.hint?.drawStock : undefined;

  const phaseName = ended
    ? t('phase.end')
    : roundOver
      ? t('phase.roundEnd')
      : drawing
        ? t('phase.draw')
        : t('phase.act');

  return (
    <GamePageShell
      title={tc('nav.loba')}
      gameThemeBg={gameTheme.loba.bg}
      phaseName={phaseName}
      gamePath="/loba"
      gameEndFlag={ended}
      winShow={ended && state.winnerIdx >= 0 && state.players[state.winnerIdx].isHuman}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span className="text-sm text-ds-text-muted">
            {t('round')}: {state.roundNo + 1} / {t('stock')}: {state.stockCount} /{' '}
            {t('knockOut', { n: state.knockOut })}
          </span>
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
    >
      {!cliEnabled && <LandscapeBanner message={t('landscapeBanner')} />}

      <SettingsPanel
        title={tc('settings.title')}
        groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
      />

      {cliEnabled ? (
        <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
      ) : (
        <>
          <div
            className={`flex-1 overflow-y-auto pt-3 px-2 sm:px-4 lg:px-8 ${isLargeDesktop ? 'grid grid-cols-2 grid-rows-[auto_auto_auto_auto_auto_auto_auto] items-start gap-x-4' : ''}`}
          >
            {/* Permanent, not tutorial-only: "three different suits" and "jokers
                only in runs" are the two rules a player gets wrong. */}
            <div
              className={`flex flex-wrap items-start gap-2 sm:block min-w-0 ${isLargeDesktop ? 'col-start-1 row-start-1' : ''}`}
            >
              <details
                className="mb-2 p-2 rounded bg-ds-surface flex-1 open:basis-full sm:flex-none"
                data-testid="lb-rule-details"
              >
                <summary className="cursor-pointer select-none text-center text-xs text-ds-warning font-medium">
                  {t('rulesLabel')}
                </summary>
                <p className="mt-2 text-center text-xs text-ds-warning" data-tutorial="lb-rule">
                  {t('ruleLine')}
                </p>
              </details>

              <CpuAccordion
                playerCount={opponents.length}
                openOnDesktop={false}
                dataTutorial="lb-seats"
                className="mb-3 flex-1 open:basis-full sm:flex-none"
              >
                <div className="flex flex-wrap gap-2 sm:grid sm:grid-cols-3 sm:justify-items-center sm:gap-4 mb-3">
                  {opponents.map((o) => (
                    <div key={`opp-${o.id.toString()}`} className="flex-1 text-center">
                      <div className="text-game-text-muted text-xs mb-1">
                        {t('opponentHand', { name: playerName(o.id, false), n: o.cardCount })}
                        {' · '}
                        {t('score', { n: o.score })}
                        {o.eliminated && ` · ${t('eliminated')}`}
                      </div>
                      <div
                        className="flex gap-1 justify-center flex-wrap"
                        role="img"
                        aria-label={t('opponentHandAriaLabel', { name: playerName(o.id, false), n: o.cardCount })}
                      >
                        {Array.from({ length: o.cardCount }, (_, i) => (
                          <CardBack
                            key={`opp-${o.id.toString()}-c${i.toString()}`}
                            width={Math.round(cardWidth * OPPONENT_CARD_WIDTH_RATIO)}
                            className={i > 0 ? '-ml-5' : undefined}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </CpuAccordion>
            </div>

            <div className={`text-center mb-1 sm:mb-3 ${isLargeDesktop ? 'col-start-1 row-start-2' : ''}`}>
              <div className="text-game-text-muted text-xs mb-0 sm:mb-1">{t('discard')}</div>
              {state.discardTop ? (
                <div className="flex justify-center">
                  <AnimatedCard
                    card={state.discardTop}
                    width={isMobile ? Math.round(cardWidth * MOBILE_DISCARD_CARD_WIDTH_RATIO) : cardWidth}
                    draggable={false}
                  />
                </div>
              ) : (
                <span className="text-game-text-muted text-xs">—</span>
              )}
            </div>

            <div
              className={`mb-4 min-w-0 ${isLargeDesktop ? 'col-start-2 row-start-1 row-span-2' : ''}`}
              data-tutorial="lb-melds"
            >
              <div className="text-game-text-muted text-xs mb-1 text-center">{t('melds')}</div>
              {state.melds.length === 0 ? (
                <div className="text-center text-game-text-muted text-xs">{t('noMelds')}</div>
              ) : (
                <div
                  className={`flex gap-1 items-center justify-center flex-wrap ${isLargeDesktop ? '' : 'sm:flex-col'}`}
                >
                  {state.melds.map((m, i) => (
                    <button
                      key={`meld-${i.toString()}`}
                      type="button"
                      data-testid="loba-meld"
                      aria-pressed={meldTarget === i}
                      onClick={() => setMeldTarget(meldTarget === i ? null : i)}
                      className={[
                        'flex items-center gap-1 rounded px-2 py-1 min-h-11',
                        meldTarget === i ? 'ring-2 ring-ds-accent' : '',
                      ].join(' ')}
                    >
                      <span className="text-[10px] text-ds-text-muted">
                        {meldKindName(m.kind)} · {findPlayerName(state.players, m.owner)}
                      </span>
                      {m.cards.map((card, j) => (
                        <AnimatedCard
                          key={`meld-${i.toString()}-c${j.toString()}`}
                          card={card}
                          width={Math.round(
                            cardWidth * (isMobile ? MOBILE_MELD_CARD_WIDTH_RATIO : DESKTOP_MELD_CARD_WIDTH_RATIO),
                          )}
                          wrapperClassName={j > 0 ? '-ml-3' : undefined}
                          draggable={false}
                        />
                      ))}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {roundOver && state.roundWinner >= 0 && (
              <div
                className={`text-center text-sm mb-3 ${isLargeDesktop ? 'col-span-2 row-start-3' : ''}`}
                data-testid="loba-round-result"
              >
                {state.roundClean
                  ? t('roundWinnerClean', { name: findPlayerName(state.players, state.roundWinner) })
                  : t('roundWinner', { name: findPlayerName(state.players, state.roundWinner) })}
              </div>
            )}

            <div className={`text-center ${isLargeDesktop ? 'col-span-2 row-start-4' : ''}`} data-tutorial="lb-hand">
              <div className="text-game-text-muted text-xs mb-1">
                {t('yourHand')}
                {' · '}
                {t('score', { n: human?.score ?? 0 })}
                {selected.length > 0 && ` · ${t('selected', { n: selected.length })}`}
              </div>
              <div className="flex gap-1 justify-center flex-wrap">
                {(human?.cards ?? []).map((card, i) => (
                  <button
                    key={`hand-${i.toString()}`}
                    type="button"
                    data-hint-action="discard"
                    aria-pressed={selected.includes(i)}
                    aria-disabled={!isHumanTurn || !acting}
                    onClick={() => isHumanTurn && acting && toggleCard(i)}
                    className={[
                      'rounded transition-transform',
                      isHumanTurn && acting ? 'hover:-translate-y-2' : 'opacity-60',
                      selected.includes(i) ? 'ring-2 ring-ds-accent -translate-y-2' : '',
                      frontendHintEnabled && state.hint?.cardIndex === i ? 'ring-2 ring-ds-warning' : '',
                      hintMeldIndices.has(i) ? 'ring-2 ring-ds-warning' : '',
                    ].join(' ')}
                  >
                    <AnimatedCard card={card} width={handCardWidth} draggable={false} />
                  </button>
                ))}
              </div>
              {acting && isHumanTurn && <div className="text-[10px] text-ds-text-muted mt-1">{t('selectHint')}</div>}
              {/* Lay off needs a meld picked too, and that half lived only in the
                  button's disabled condition (#5574). Added, not substituted: one
                  selected card is also what a discard looks like. Unmelded players
                  see the prerequisite; melded players see the target hint only until
                  a target is selected. Once all requirements are met, stay silent so
                  the enabled button is not made to sound unavailable. */}
              {acting &&
                isHumanTurn &&
                selected.length === 1 &&
                state.melds.length > 0 &&
                (!human?.hasMelded || meldTarget === null) && (
                  <div className="text-[10px] text-ds-text-muted mt-1" data-testid="loba-layoff-hint">
                    {human?.hasMelded ? t('layOffTargetHint') : t('layOffRequiresMeld')}
                  </div>
                )}
              <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />
            </div>

            <div className={isLargeDesktop ? 'col-span-2 row-start-5' : ''}>
              <GameMessageBox
                message={state.message}
                messageCode={state.messageCode}
                messageParams={state.messageParams}
              />
            </div>

            <div className={isLargeDesktop ? 'col-span-2 row-start-6' : ''}>
              <RoundScoreAnnouncement
                active={roundOver || ended}
                entries={state.players.map((p) => ({
                  name: playerName(p.id, p.isHuman),
                  roundScore: p.roundScore,
                  cumulativeScore: p.score,
                }))}
              />
            </div>

            <div className={isLargeDesktop ? 'col-span-2 row-start-7' : ''}>
              <ActionLogSection
                isEndPhase={ended}
                availableDuringPlay
                actionLog={actionLog}
                showActionLog={showActionLog}
                hideActionLog={hideActionLog}
              />
            </div>
          </div>

          <GameFooter className={`${gameTheme.loba.footer} px-4 py-2.5`}>
            <ErrorAlert message={error} onRetry={retry} />
            <div className="flex gap-2 items-center flex-wrap">
              {drawing && isHumanTurn && (
                <>
                  <button
                    type="button"
                    data-hint-action="draw"
                    className={[btnPrimary, 'min-h-11', hintDrawStock === true ? 'ring-2 ring-ds-warning' : ''].join(
                      ' ',
                    )}
                    data-hint-draw={hintDrawStock === true ? 'true' : undefined}
                    onClick={game.handleDrawStock}
                  >
                    {t('drawStock')}
                  </button>
                  <button
                    type="button"
                    className={[btnSecondary, 'min-h-11', hintDrawStock === false ? 'ring-2 ring-ds-warning' : ''].join(
                      ' ',
                    )}
                    data-hint-draw={hintDrawStock === false ? 'true' : undefined}
                    onClick={game.handleDrawDiscard}
                    disabled={!state.discardTop}
                  >
                    {t('drawDiscard')}
                  </button>
                </>
              )}
              {acting && isHumanTurn && (
                <>
                  <button
                    type="button"
                    data-hint-action="meld"
                    className={`${btnPrimary} min-h-11`}
                    disabled={selected.length < 3}
                    onClick={async () => {
                      if (await game.handleMeld(selected)) setSelected([]);
                    }}
                  >
                    {t('meld')}
                  </button>
                  <button
                    type="button"
                    className={`${btnSecondary} min-h-11`}
                    disabled={selected.length !== 1 || meldTarget === null || !human?.hasMelded}
                    onClick={async () => {
                      if (selected.length === 1 && meldTarget !== null) {
                        if (await game.handleLayOff(selected[0], meldTarget)) {
                          setSelected([]);
                          setMeldTarget(null);
                        }
                      }
                    }}
                  >
                    {t('layOff')}
                  </button>
                  <button
                    type="button"
                    className={`${btnSecondary} min-h-11`}
                    disabled={selected.length !== 1}
                    onClick={() => {
                      if (selected.length === 1) {
                        game.handleDiscard(selected[0]);
                        setSelected([]);
                      }
                    }}
                  >
                    {t('discardBtn')}
                  </button>
                </>
              )}
              {roundOver && !ended && (
                <button type="button" className={`${btnPrimary} min-h-11`} onClick={game.handleNextRound}>
                  {t('nextRound')}
                </button>
              )}
              <GameResetButton
                isGameEnd={ended}
                onReset={game.handleReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="lb-reset-button"
              />
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
