import { useEffect, useMemo, useRef, useState } from 'react';
import type { nainjauneApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardFan } from '../components/CardFan';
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
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useNainJauneGame } from '../hooks/useNainJauneGame';
import { btnPrimary, btnSecondary } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { NainJauneResponse } from '../types/card';
import { NainJaunePhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { NAINJAUNE_HELP, parseNainJauneCommand } from '../utils/cli/commands/nainjauneCommands';
import { formatNainJauneState } from '../utils/cli/formatters/nainjauneFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

const NJ_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="nj-rule"]', messageKey: 'tutorial.noSuit', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="nj-board"]', messageKey: 'tutorial.exactCard', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="nj-board"]', messageKey: 'tutorial.carryOver', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="nj-hand"]', messageKey: 'tutorial.points', placement: 'top', advanceOn: 'next' },
];

/** Renders the Le Nain Jaune page: five boxes, a suitless run, points at the end. */
export const NainJaunePage = withTutorial(NainJaunePageContent, 'nainjaune', NJ_TUTORIAL_STEPS);

function NainJaunePageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('nainjaune');
  const game = useNainJauneGame();
  const { state, loading, error, retry } = game;

  const [handIdx, setHandIdx] = useState<number | null>(null);
  const [showPlayedHistory, setShowPlayedHistory] = useState(false);

  // CPU の手番は無言で進むので、**手番が自分に回ってきたこと自体**が
  // スクリーンリーダー利用者に伝わらない (Zheng で確立した liveMsg と同じ形)。
  const [liveMsg, setLiveMsg] = useState('');
  const prevAnnounceRef = useRef<{ turn: boolean; dealOver: boolean; awards: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: react to each state update; reads the t snapshot deliberately.
  useEffect(() => {
    if (!state) return;
    const turn = state.currentPlayerIdx === 0 && !state.gameEndFlag;
    const dealOver = state.dealWinner >= 0;
    const awards = state.awards.length;
    const prev = prevAnnounceRef.current;
    prevAnnounceRef.current = { turn, dealOver, awards };
    if (!prev) return;
    if (dealOver && !prev.dealOver) {
      setLiveMsg(t('announceDealEnd'));
    } else if (awards > prev.awards) {
      const newAwards = state.awards.slice(prev.awards);
      const awardLines = newAwards.map((award) =>
        award.player === 0
          ? t('awardLineYou', { box: t(`box.${award.box}`), chips: award.chips })
          : t('awardLine', { player: award.player, box: t(`box.${award.box}`), chips: award.chips }),
      );
      setLiveMsg(awardLines.join(t('listSeparator')));
    } else if (turn && !prev.turn) {
      setLiveMsg(t('announceYourTurn'));
    }
  }, [state]);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('nainjaune');
  const cliConfig: CliGameConfig<NainJauneResponse, Parameters<typeof nainjauneApi.exec>> = useMemo(
    () => ({
      gameName: 'nainjaune',
      parseCommand: parseNainJauneCommand,
      formatResponse: formatNainJauneState,
      helpText: NAINJAUNE_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(game.exec, cliConfig, state, { addInput, addOutput, addError, clearLog });
  const { cardWidth } = useCardDimensions();
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('nainjaune', state);

  if (!state) {
    return <GameSkeleton gameKey="nainjaune" layout={{ kind: 'tableau', topRow: 3, tableau: 4 }} />;
  }

  const ended = state.phase === NainJaunePhase.GAME_END;
  const dealOver = state.phase === NainJaunePhase.DEAL_END;
  const playing = state.phase === NainJaunePhase.PLAY;
  const human = state.players.find((p) => p.isHuman);
  const opponents = state.players.filter((p) => !p.isHuman);
  const finalStandings = ended
    ? [...state.players]
        .sort((a, b) => b.chips - a.chips || a.id - b.id)
        .map((player, _index, players) => ({
          player,
          rank: players.findIndex((candidate) => candidate.chips === player.chips) + 1,
        }))
    : [];
  const isHumanTurn = !ended && playing && state.currentPlayerIdx === 0;

  const phaseName = ended ? t('phase.end') : dealOver ? t('phase.dealEnd') : t('phase.play');

  return (
    <GamePageShell
      title={tc('nav.nainjaune')}
      gameThemeBg={gameTheme.nainjaune.bg}
      phaseName={phaseName}
      gamePath="/nainjaune"
      gameEndFlag={ended}
      winShow={ended && state.winnerIdx >= 0 && state.players[state.winnerIdx].isHuman}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span className="text-sm text-ds-text-muted">
            {t('deal', { n: state.dealNo + 1, target: state.targetDeals })}
            {' · '}
            {t('talon', { n: state.talonCount })}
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
          <div className="flex-1 overflow-y-auto pt-3 px-2 sm:px-4 lg:px-8">
            {/* Permanent, not tutorial-only: the run ignoring suit and paying in
                points are what a player coming from Pope Joan gets wrong. */}
            <details className="mb-3 text-center text-xs text-ds-warning font-medium" data-testid="nj-rule-details">
              <summary className="cursor-pointer">{t('rulesSummary')}</summary>
              <div className="mt-1" data-tutorial="nj-rule">
                {t('ruleLine')}
              </div>
            </details>

            {/* **5 区画は毎回すべて出す。**取る札もスートまで見せる。 */}
            <div className="mb-4" data-tutorial="nj-board">
              <div className="text-game-text-muted text-xs mb-1 text-center">
                {t('board')}
                <details className="inline-block ml-1">
                  <summary className="cursor-pointer">ⓘ</summary>
                  <span className="block">{t('boardExplanation')}</span>
                </details>
              </div>
              <div className="flex gap-2 justify-center flex-wrap">
                {state.boxes.map((box) => (
                  <div
                    key={`box-${box.name}`}
                    data-testid="nainjaune-box"
                    className="rounded px-2 py-1 text-xs ring-1 ring-ds-border text-center"
                  >
                    <div className="text-ds-text-muted">{t(`box.${box.name}`)}</div>
                    {box.card && (
                      <div className="flex justify-center my-1">
                        <AnimatedCard card={box.card} width={Math.round(cardWidth * 0.55)} draggable={false} />
                      </div>
                    )}
                    <div className="font-medium">{box.chips}</div>
                  </div>
                ))}
              </div>
            </div>

            {state.awards.length > 0 && (
              <div className="text-center text-xs mb-3" data-testid="nainjaune-awards">
                {state.awards.map((a) => (
                  <div key={`award-${a.box}-${a.player.toString()}`}>
                    {/* 席 0 は「あなた」と呼ぶ ── 手札セクションが既にそうしているのに、
                        獲得通知と出し切り通知だけが「席0が」と出ていた (#6521)。 */}
                    {a.player === 0
                      ? t('awardLineYou', { box: t(`box.${a.box}`), chips: a.chips })
                      : t('awardLine', { player: a.player, box: t(`box.${a.box}`), chips: a.chips })}
                  </div>
                ))}
              </div>
            )}

            {ended && (
              <section className="mb-4 text-center" aria-labelledby="nainjaune-final-standings-title">
                <h2 id="nainjaune-final-standings-title" className="text-sm font-semibold mb-2">
                  {t('finalStandings')}
                </h2>
                <ol className="mx-auto max-w-md space-y-1 tabular-nums" data-testid="nainjaune-final-standings">
                  {finalStandings.map(({ player, rank }) => (
                    <li key={player.id} className="rounded px-3 py-1 ring-1 ring-ds-border text-sm">
                      {t('finalStandingRow', {
                        rank: t('rankLabel', { rank }),
                        name: player.isHuman ? t('you') : `CPU${player.id.toString()}`,
                        chips: player.chips,
                      })}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {state.playedPile.length > 0 && (
              <div className="text-center mb-3">
                <div className="text-game-text-muted text-xs mb-1">
                  {t('played')}
                  {state.runRank === 0 && <span data-testid="nainjaune-run-stopped"> · {t('runStopped')}</span>}
                </div>
                {state.playedPile.length > 10 && (
                  <>
                    <button
                      type="button"
                      className={`${btnSecondary} min-h-11 mb-2`}
                      aria-expanded={showPlayedHistory}
                      onClick={() => setShowPlayedHistory((shown) => !shown)}
                    >
                      {t(showPlayedHistory ? 'playedHistory.hide' : 'playedHistory.show')}
                    </button>
                    {showPlayedHistory && (
                      <div className="flex gap-1 justify-center flex-wrap" data-testid="nainjaune-played-history">
                        {state.playedPile.slice(0, -10).map((card, i) => (
                          <AnimatedCard
                            key={`past-pile-${i.toString()}`}
                            card={card}
                            width={Math.round(cardWidth * 0.7)}
                            draggable={false}
                          />
                        ))}
                      </div>
                    )}
                  </>
                )}
                <div className="flex gap-1 justify-center flex-wrap" data-testid="nainjaune-played-recent">
                  {state.playedPile.slice(-10).map((card, i) => (
                    <AnimatedCard
                      key={`pile-${i.toString()}`}
                      card={card}
                      width={Math.round(cardWidth * 0.7)}
                      draggable={false}
                    />
                  ))}
                </div>
              </div>
            )}

            <CpuAccordion playerCount={opponents.length}>
              <div className="flex justify-center gap-4 mb-3 flex-wrap">
                {opponents.map((o) => (
                  <div key={`opp-${o.id.toString()}`} className="text-center">
                    <div className="text-game-text-muted text-xs mb-1">
                      {/* 点も出す。支払いは枚数ではなく点数。 */}
                      {t('seat', { name: `CPU${o.id.toString()}`, chips: o.chips, n: o.cardCount, pts: o.points })}
                    </div>
                    <div
                      className={`flex justify-center ${o.hidden ? 'flex-nowrap' : 'gap-1 flex-wrap'}`}
                      role="img"
                      aria-label={t('opponentHandAriaLabel', { name: `CPU${o.id.toString()}`, n: o.cardCount })}
                    >
                      {o.hidden
                        ? Array.from({ length: o.cardCount }, (_, i) => (
                            <CardBack
                              key={`opp-${o.id.toString()}-c${i.toString()}`}
                              width={18}
                              className={i > 0 ? '-ml-3' : undefined}
                            />
                          ))
                        : o.cards.map((card, i) => (
                            <AnimatedCard
                              key={`opp-${o.id.toString()}-c${i.toString()}`}
                              card={card}
                              width={cardWidth}
                              draggable={false}
                            />
                          ))}
                    </div>
                  </div>
                ))}
              </div>
            </CpuAccordion>

            {dealOver && state.dealWinner >= 0 && (
              <div className="text-center text-sm mb-3" data-testid="nainjaune-deal-result">
                {state.dealWinner === 0 ? t('dealResultYou') : t('dealResult', { n: state.dealWinner })}
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />
            <ErrorAlert message={error} onRetry={retry} />
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <ActionLogSection
              isEndPhase={ended}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          {/* Polite live region: turn arrival, compartment payouts, deal end. */}
          <span className="sr-only" role="status" aria-live="polite" data-testid="nainjaune-turn-announce">
            {liveMsg}
          </span>
          <GameFooter
            className={`${gameTheme.nainjaune.footer} px-4 py-2.5`}
            actions={
              <div className="flex gap-2 items-center flex-wrap">
                {isHumanTurn && (
                  <button
                    type="button"
                    className={`${btnPrimary} min-h-11`}
                    disabled={handIdx === null}
                    onClick={() => {
                      if (handIdx !== null) {
                        game.handlePlay(handIdx);
                        setHandIdx(null);
                      }
                    }}
                  >
                    {t('play')}
                  </button>
                )}
                {dealOver && !ended && (
                  <button type="button" className={`${btnPrimary} min-h-11`} onClick={game.handleNextDeal}>
                    {t('nextDeal')}
                  </button>
                )}
                <GameResetButton
                  isGameEnd={ended}
                  onReset={game.handleReset}
                  requestConfirm={requestConfirm}
                  loading={loading}
                  dataTutorial="nj-reset-button"
                />
              </div>
            }
          >
            <div className="text-center" data-tutorial="nj-hand">
              <div className="text-game-text-muted text-xs mb-1">
                {t('yourHand')}
                {' · '}
                {t('yourChips', { n: human?.chips ?? 0 })}
                {' · '}
                {t('yourPoints', { n: human?.points ?? 0 })}
              </div>
              <CardFan itemWidth={cardWidth + 6}>
                {(human?.cards ?? []).map((card, i) => {
                  // **並びに従う義務がある。**出せない札を押せてしまうと、
                  // サーバに弾かれて初めて分かる (#4935)。空リストは「情報が
                  // 無い」なので制限しない。
                  const restricting = isHumanTurn && (state.validPlays?.length ?? 0) > 0;
                  const canPlay = !restricting || state.validPlays.includes(i);
                  return (
                    <button
                      key={`hand-${i.toString()}`}
                      type="button"
                      data-hint-action="play"
                      data-unplayable={restricting && !canPlay ? 'true' : undefined}
                      aria-pressed={handIdx === i}
                      disabled={!isHumanTurn || (restricting && !canPlay)}
                      aria-disabled={!isHumanTurn || !canPlay}
                      onClick={() => isHumanTurn && canPlay && setHandIdx(handIdx === i ? null : i)}
                      className={[
                        'rounded transition-transform',
                        restricting && !canPlay ? 'opacity-40' : '',
                        isHumanTurn ? 'hover:-translate-y-2' : 'opacity-60',
                        handIdx === i ? 'ring-2 ring-ds-accent -translate-y-2' : '',
                        frontendHintEnabled && state.hint?.cardIndex === i ? 'ring-2 ring-ds-warning' : '',
                      ].join(' ')}
                    >
                      <AnimatedCard card={card} width={cardWidth} draggable={false} />
                    </button>
                  );
                })}
              </CardFan>
              {isHumanTurn && (
                <div className="text-[10px] text-ds-text-muted mt-1">
                  {/* 止まっているかどうかで出せる札がまるで違う。 */}
                  {state.runRank === 0 ? t('selectLead') : t('selectFollow', { rank: state.runRank + 1 })}
                </div>
              )}
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
