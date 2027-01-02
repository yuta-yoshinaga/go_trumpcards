import { useMemo } from 'react';
import type { mushiApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardBackFan } from '../components/CardBackFan';
import { CardBack, CardImage } from '../components/CardImage';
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
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import {
  useBreakpoint,
  useCardDimensions,
  useDenseLargeDesktopCardSize,
  useIsMobile,
} from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMushiGame } from '../hooks/useMushiGame';
import { btnPrimary } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { MushiCard, MushiResponse } from '../types/card';
import { MushiPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { MUSHI_HELP, parseMushiCommand } from '../utils/cli/commands/mushiCommands';
import { formatMushiState } from '../utils/cli/formatters/mushiFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

const MUSHI_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="mushi-field"]', messageKey: 'tutorial.field', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="mushi-hand"]', messageKey: 'tutorial.match', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="mushi-hand"]', messageKey: 'tutorial.wild', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="mushi-captured"]', messageKey: 'tutorial.captured', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="mushi-controls"]', messageKey: 'tutorial.controls', placement: 'top', advanceOn: 'next' },
];

/** Renders the Mushi page: 40-card hanafuda with no koi-koi stop. */
export const MushiPage = withTutorial(MushiPageContent, 'mushi', MUSHI_TUTORIAL_STEPS);

function MushiPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('mushi');
  const game = useMushiGame();
  const { state, loading, error, retry } = game;

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('mushi');
  const cliConfig: CliGameConfig<MushiResponse, Parameters<typeof mushiApi.exec>> = useMemo(
    () => ({
      gameName: 'mushi',
      parseCommand: parseMushiCommand,
      formatResponse: formatMushiState,
      helpText: MUSHI_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(game.exec, cliConfig, state, { addInput, addOutput, addError, clearLog });
  const { cardWidth } = useCardDimensions();
  const denseCardSize = useDenseLargeDesktopCardSize();
  const isLargeDesktop = useBreakpoint() === 'largeDesktop';
  const boardCardWidth = isLargeDesktop ? denseCardSize.width : cardWidth;
  const isMobile = useIsMobile();
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('mushi', state);

  if (!state) {
    if (error) {
      return (
        <div className={`flex-1 flex flex-col min-h-0 ${gameTheme.mushi.bg}`}>
          <ErrorAlert message={error} onRetry={retry} />
        </div>
      );
    }
    return <GameSkeleton gameKey="mushi" layout={{ kind: 'tableau', topRow: 4, tableau: 4 }} />;
  }

  const ended = state.phase === MushiPhase.GAME_END;
  const roundOver = state.phase === MushiPhase.ROUND_END;
  const choosing = state.phase === MushiPhase.SELECT || state.phase === MushiPhase.WILD_SELECT;
  const human = state.players.find((p) => p.isHuman);
  const opponents = state.players.filter((p) => !p.isHuman);
  const isHumanTurn = !ended && !roundOver && state.currentPlayerIdx === 0;

  // Selectability comes from the server, which already applies the wild's
  // "not another willow" rule. Re-deriving it here would be a second copy of
  // a rule that has one owner.
  const selectable = new Set(state.selectableIndices);

  /** One card. Hanafuda has no PNG art, so the category label carries the identity. */
  const renderCard = (card: MushiCard, key: string, extra?: string) => (
    <div key={key} className={`text-center ${extra ?? ''}`}>
      <AnimatedCard card={card} width={boardCardWidth} draggable={false} />
      {card.points > 0 && <div className="text-ds-warning text-[10px] mt-0.5 font-bold">{card.points}</div>}
      <div className="text-game-text-muted text-[10px] mt-0.5">
        {t(`category.${card.category}`)}
        {/* ★ は記号なので、読み上げても「星」としか言われずワイルドだと伝わらない。
            role="img" + aria-label で語にする (#6365)。 */}
        {card.isWild && (
          <span className="text-ds-warning ml-0.5" role="img" aria-label={t('wildAriaLabel')}>
            ★
          </span>
        )}
      </div>
    </div>
  );

  return (
    <GamePageShell
      title={tc('nav.mushi')}
      gameThemeBg={gameTheme.mushi.bg}
      phaseName={ended ? t('phase.end') : roundOver ? t('phase.roundEnd') : t('phase.play')}
      gamePath="/mushi"
      gameEndFlag={ended}
      winShow={ended && state.winnerIdx >= 0 && state.players[state.winnerIdx].isHuman}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span className="text-sm text-ds-text-muted">
            {t('round', { n: state.roundNumber, total: state.targetRounds })} / {t('stock')}: {state.stockCount}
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
            className={`flex-1 overflow-y-auto pt-3 px-2 sm:px-4 lg:px-8 ${isLargeDesktop ? 'grid grid-cols-2 grid-rows-[auto_auto_auto_auto_auto] items-start gap-x-4' : ''}`}
          >
            <div
              className={`flex justify-center gap-6 mb-3 text-sm ${isLargeDesktop ? 'col-start-1 row-start-1' : ''}`}
            >
              <span>
                {t('you')}: <span className="font-bold text-ds-warning">{human?.score ?? 0}</span>
                <span className="text-game-text-muted ml-1">({human?.capturedPoints ?? 0} pt)</span>
              </span>
              {opponents.map((o) => (
                <span key={`sc-${o.id.toString()}`}>
                  {t('opponent')}: <span className="font-bold">{o.score}</span>
                  <span className="text-game-text-muted ml-1">({o.capturedPoints} pt)</span>
                </span>
              ))}
            </div>

            {/* Opponent hand: backs only. The server withholds the cards. */}
            <div
              className={`flex justify-center gap-4 mb-3 min-w-0 ${isLargeDesktop ? 'col-start-1 row-start-2' : ''}`}
            >
              {opponents.map((o) => {
                const revealed = ended && o.cards.length > 0;
                return (
                  <div key={`opp-${o.id.toString()}`} className="text-center">
                    <div className="text-game-text-muted text-xs mb-1">{t('opponentHand', { n: o.cardCount })}</div>
                    {revealed ? (
                      <fieldset
                        className="m-0 flex gap-1 justify-center border-0 p-0"
                        aria-label={t('opponentHandRevealedAriaLabel', { n: o.cardCount })}
                      >
                        {o.cards.map((card, i) => (
                          <CardImage
                            key={`opp-${o.id.toString()}-c${i.toString()}`}
                            card={card}
                            width={boardCardWidth}
                            ariaLabel={cardAlt(card)}
                          />
                        ))}
                      </fieldset>
                    ) : (
                      <div
                        className="flex gap-1 justify-center"
                        role="img"
                        aria-label={t('opponentHandAriaLabel', { n: o.cardCount })}
                      >
                        {isMobile ? (
                          Array.from({ length: o.cardCount }, (_, i) => (
                            <CardBack key={`opp-${o.id.toString()}-c${i.toString()}`} width={boardCardWidth} />
                          ))
                        ) : (
                          <CardBackFan count={o.cardCount} width={Math.round(boardCardWidth * 0.45)} />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div
              className={`text-center mb-4 min-w-0 ${isLargeDesktop ? 'col-start-1 row-start-3' : ''}`}
              data-tutorial="mushi-field"
            >
              <div className="text-game-text-muted text-xs mb-1">
                {choosing && state.pendingCard
                  ? t('choosePrompt', { card: t(`category.${state.pendingCard.category}`) })
                  : t('field')}
              </div>
              {/* The wild's one exception decides most mistakes, and lived only in
                  the first-visit tutorial. Sjavs/Loba/ChineseTen all keep their
                  trickiest rule permanently on screen. */}
              <div className="text-ds-text-muted text-[11px] mb-1 text-center" data-testid="mushi-wild-rule">
                {t('wildRule')}
              </div>
              <div className="flex gap-1 justify-center flex-wrap">
                {state.field.map((card, i) => {
                  const canTake = choosing && isHumanTurn && selectable.has(i);
                  return (
                    <div key={`field-${i.toString()}`}>
                      <button
                        type="button"
                        data-hint-action="select"
                        // Kept focusable while it cannot act so the reason is
                        // announced rather than the control leaving the tab order.
                        aria-disabled={!canTake}
                        aria-describedby={choosing ? `mushi-field-choice-${i.toString()}` : undefined}
                        onClick={() => canTake && game.handleSelect(i)}
                        className={[
                          'rounded transition-transform',
                          canTake ? 'ring-2 ring-ds-accent hover:-translate-y-1' : '',
                          choosing && !canTake ? 'opacity-50' : '',
                        ].join(' ')}
                      >
                        {renderCard(card, `field-c${i.toString()}`)}
                      </button>
                      {choosing && (
                        <span id={`mushi-field-choice-${i.toString()}`} className="sr-only">
                          {t(canTake ? 'fieldSelectable' : 'fieldNotSelectable')}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Captured cards are PUBLIC for both seats -- reading what the
                opponent is collecting is the game. */}
            <div
              className={`mb-4 min-w-0 ${isLargeDesktop ? 'col-start-2 row-start-1 row-span-3' : ''}`}
              data-tutorial="mushi-captured"
            >
              {state.players.map((p) => (
                <div key={`cap-${p.id.toString()}`} className="mb-2">
                  <div className="text-game-text-muted text-xs mb-0.5">
                    {p.isHuman ? t('yourCaptured') : t('opponentCaptured')} ({p.capturedPoints} pt)
                  </div>
                  <div className="flex gap-2 justify-center flex-wrap">
                    {p.captured.length === 0 ? (
                      <span className="text-game-text-muted text-xs">—</span>
                    ) : (
                      Object.entries(
                        p.captured.reduce<Record<number, MushiCard[]>>((groups, card) => {
                          const monthCards = groups[card.month] ?? [];
                          monthCards.push(card);
                          groups[card.month] = monthCards;
                          return groups;
                        }, {}),
                      )
                        .sort(([monthA], [monthB]) => Number(monthA) - Number(monthB))
                        .map(([month, cards]) => (
                          <div
                            key={`cap-${p.id.toString()}-month-${month.toString()}`}
                            className="border-l-2 border-ds-border pl-2"
                          >
                            <div className="text-game-text-muted text-xs mb-1">
                              {t('capturedMonth', { month, count: cards.length })}
                            </div>
                            <div className="flex gap-0.5 justify-center flex-wrap">
                              {cards.map((card, i) =>
                                renderCard(card, `cap-${p.id.toString()}-${month.toString()}-${i.toString()}`),
                              )}
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className={isLargeDesktop ? 'col-span-2 row-start-4' : ''}>
              <GameMessageBox
                message={state.message}
                messageCode={state.messageCode}
                messageParams={state.messageParams}
              />
            </div>

            <div className={isLargeDesktop ? 'col-span-2 row-start-5' : ''}>
              <ActionLogSection
                isEndPhase={ended}
                actionLog={actionLog}
                showActionLog={showActionLog}
                hideActionLog={hideActionLog}
              />
            </div>
          </div>

          <GameFooter
            className={`${gameTheme.mushi.footer} px-4 py-2.5`}
            actions={
              <div className="flex gap-2 items-center flex-wrap" data-tutorial="mushi-controls">
                {roundOver && !ended && (
                  <>
                    <span className="text-sm text-ds-text-muted">
                      {t('roundResult', { delta: human?.roundResult ?? 0 })}
                    </span>
                    <button type="button" className={btnPrimary} onClick={game.handleNextRound} disabled={loading}>
                      {t('nextRound')}
                    </button>
                  </>
                )}

                <GameResetButton
                  isGameEnd={ended}
                  onReset={game.handleReset}
                  requestConfirm={requestConfirm}
                  loading={loading}
                  dataTutorial="mushi-reset-button"
                />
              </div>
            }
          >
            <ErrorAlert message={error} onRetry={retry} />
            <div className="text-center" data-tutorial="mushi-hand">
              <div className="text-game-text-muted text-xs mb-1">{t('yourHand')}</div>
              <div className="flex gap-1 justify-center flex-wrap">
                {(human?.cards ?? []).map((card, i) => (
                  <button
                    key={`hand-${i.toString()}`}
                    type="button"
                    data-hint-action="play"
                    disabled={!isHumanTurn || choosing}
                    onClick={() => game.handlePlay(i)}
                    className={[
                      'rounded transition-transform',
                      isHumanTurn && !choosing ? 'hover:-translate-y-2' : 'opacity-60',
                      frontendHintEnabled && state.hint?.cardIndex === i ? 'ring-2 ring-ds-warning' : '',
                    ].join(' ')}
                  >
                    {renderCard(card, `hand-c${i.toString()}`)}
                  </button>
                ))}
              </div>
              <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
