import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { threethirteenApi } from '../api/gameApi';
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
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCardKeyboardNav } from '../hooks/useCardKeyboardNav';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { CPU_DIFFICULTY_OPTIONS, PLAYER_COUNT_OPTIONS, useThreeThirteenGame } from '../hooks/useThreeThirteenGame';
import { badgeWarningColors } from '../styles/badgeStyles';
import { btnPrimary, btnSuccess } from '../styles/buttonStyles';
import { focusRingCard, selectedCardStyle } from '../styles/cardStyles';
import { lgCardAreaConstraint, lgTwoColGrid } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, ThreeThirteenResponse } from '../types/card';
import { ThreeThirteenPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseThreeThirteenCommand, THREETHIRTEEN_HELP } from '../utils/cli/commands/threethirteenCommands';
import { formatThreeThirteenState } from '../utils/cli/formatters/threethirteenFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { findDrawnCard } from '../utils/findDrawnCard';
import { playerName } from '../utils/playerUtils';
import { hintCheckboxItem } from '../utils/settingsItems';
import { bestThreeThirteenDeadwoodValue, bestThreeThirteenDiscardValue } from '../utils/threethirteenDeadwood';

const THREETHIRTEEN_PHASE_KEYS: Readonly<Record<number, string>> = {
  [ThreeThirteenPhase.DRAW]: 'draw',
  [ThreeThirteenPhase.DISCARD]: 'discard',
  [ThreeThirteenPhase.ROUND_END]: 'roundEnd',
  [ThreeThirteenPhase.GAME_END]: 'gameEnd',
};

/** Three Thirteen tutorial step definitions. */
const TT_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="tt-draw-area"]', messageKey: 'tutorial.drawArea', placement: 'top', advanceOn: 'next' },
  {
    target: '[data-tutorial="tt-player-hand"]',
    messageKey: 'tutorial.playerHand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="tt-discard-button"]',
    messageKey: 'tutorial.discardButton',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="tt-knock-button"]',
    messageKey: 'tutorial.knockButton',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="tt-score-table"]',
    messageKey: 'tutorial.scoreTable',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="tt-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Three Thirteen game page with draw, discard, and knock phases. */
export const ThreeThirteenPage = withTutorial(ThreeThirteenPageContent, 'threethirteen', TT_TUTORIAL_STEPS);
/** Inner content of the Three Thirteen page, wrapped by TutorialProvider. */
function ThreeThirteenPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('threethirteen');
  const {
    state,
    loading,
    error,
    exec: gameExec,
    retry,
    threeThirteenConfig,
    selectedCardIndices,
    toggleCard,
    clearSelection,
    handleConfigChange,
    handleDrawStock,
    handleDrawDiscard,
    handleDiscard,
    handleKnock,
    handleNextRound,
  } = useThreeThirteenGame();
  const pendingDrawRef = useRef<{ source: 'stock' | 'discard'; oldCards: Card[]; discardCard?: Card } | null>(null);
  const drawAnnouncementTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [drawAnnouncement, setDrawAnnouncement] = useState('');
  const { cardWidth } = useCardDimensions();
  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('threethirteen');

  // **フックは早期 return より上。**`if (!state)` の下に置くと、初回レンダー
  // だけフック数が変わってページが骨組みのまま固まる (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('threethirteen', state);
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof threethirteenApi.exec> => [
      'reset',
      undefined,
      {
        cpuDifficulty: threeThirteenConfig.cpuDifficulty,
        playerCount: threeThirteenConfig.playerCount,
      },
    ],
    [threeThirteenConfig.cpuDifficulty, threeThirteenConfig.playerCount],
  );
  const cliConfig: CliGameConfig<ThreeThirteenResponse, Parameters<typeof threethirteenApi.exec>> = useMemo(
    () => ({
      gameName: 'threethirteen',
      parseCommand: parseThreeThirteenCommand,
      formatResponse: formatThreeThirteenState,
      helpText: THREETHIRTEEN_HELP,
      localCommand: hintLocalCommand(frontendHint),
      resetArgs,
    }),
    [frontendHint, resetArgs],
  );
  const { handleCommand } = useCliGame(gameExec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const isDiscardPhaseForKbd = state?.phase === ThreeThirteenPhase.DISCARD;
  const isHumanTurnForKbd = isDiscardPhaseForKbd && state?.players[state.currentPlayerIdx]?.isHuman === true;
  const humanCardCountForKbd = state?.players.find((p) => p.isHuman)?.cards?.length ?? 0;

  const confirmAction = useCallback(() => {
    if (isDiscardPhaseForKbd) {
      handleDiscard();
    }
  }, [isDiscardPhaseForKbd, handleDiscard]);

  useCardKeyboardNav({
    cardCount: humanCardCountForKbd,
    onToggle: toggleCard,
    onConfirm: confirmAction,
    onClear: clearSelection,
    enabled: !!isHumanTurnForKbd && !loading,
  });

  const phaseNames = usePhaseNames('threethirteen', THREETHIRTEEN_PHASE_KEYS);

  const beginDraw = useCallback(
    (source: 'stock' | 'discard') => {
      const cards = state?.players.find((player) => player.isHuman)?.cards ?? [];
      pendingDrawRef.current = {
        source,
        oldCards: cards,
        ...(source === 'discard' && state?.discardTop ? { discardCard: state.discardTop } : {}),
      };
      if (source === 'stock') handleDrawStock();
      else handleDrawDiscard();
    },
    [handleDrawDiscard, handleDrawStock, state],
  );

  useEffect(() => {
    const pending = pendingDrawRef.current;
    if (!pending || state?.phase !== ThreeThirteenPhase.DISCARD) return;
    const cards = state.players.find((player) => player.isHuman)?.cards ?? [];
    const drawn = pending.source === 'discard' ? pending.discardCard : findDrawnCard(pending.oldCards, cards);
    pendingDrawRef.current = null;
    if (!drawn) return;
    setDrawAnnouncement(
      t('drawResultAnnouncement', {
        source: t(pending.source === 'stock' ? 'drawStockSource' : 'drawDiscardSource'),
        card: cardAlt(drawn),
      }),
    );
    if (drawAnnouncementTimerRef.current) clearTimeout(drawAnnouncementTimerRef.current);
    drawAnnouncementTimerRef.current = setTimeout(() => setDrawAnnouncement(''), 4000);
  }, [state, t]);

  useEffect(
    () => () => {
      if (drawAnnouncementTimerRef.current) clearTimeout(drawAnnouncementTimerRef.current);
    },
    [],
  );

  const handleManualReset = useCallback(() => {
    hideActionLog();
    void gameExec(...resetArgs());
  }, [gameExec, hideActionLog, resetArgs]);

  // Predicted post-discard deadwood, so the player can weigh a discard before
  // committing. When one card is selected we project that exact discard;
  // otherwise we show the best value reachable across every single discard.
  // Wild-rank cards (state.wildRank) are matched into melds, so this mirrors the
  // server's own scoring. Computed unconditionally (before the early return) to
  // keep hook order stable; only surfaced during the DISCARD phase.
  const predictedDeadwood = useMemo<number | null>(() => {
    if (!state || state.phase !== ThreeThirteenPhase.DISCARD) return null;
    const human = state.players.find((p) => p.isHuman);
    if (!human || human.cards.length === 0) return null;
    const cards = human.cards;
    if (selectedCardIndices.length === 1) {
      return bestThreeThirteenDeadwoodValue(
        cards.filter((_, i) => i !== selectedCardIndices[0]),
        state.wildRank,
      );
    }
    return bestThreeThirteenDiscardValue(cards, state.wildRank);
  }, [state, selectedCardIndices]);

  if (!state)
    return (
      <GameSkeleton
        gameKey="threethirteen"
        layout={{ kind: 'trick-taking', opponents: 1, centerCard: true, trickArea: true, footerHandSize: 7 }}
      />
    );

  const humanPlayer = state.players.find((p) => p.isHuman);
  const isDrawPhase = state.phase === ThreeThirteenPhase.DRAW;
  const isDiscardPhase = state.phase === ThreeThirteenPhase.DISCARD;
  const isRoundEnd = state.phase === ThreeThirteenPhase.ROUND_END;
  const isGameEnd = state.phase === ThreeThirteenPhase.GAME_END || state.gameEndFlag;
  const isHumanTurn = (isDrawPhase || isDiscardPhase) && state.players[state.currentPlayerIdx]?.isHuman === true;

  // The wild rank changes each round; flag matching cards so players don't have to cross-check the header.
  const isWildCard = (card: Card): boolean => card.value === state.wildRank;
  const wildBadge = (card: Card) =>
    isWildCard(card) ? (
      <span
        aria-hidden="true"
        className="absolute top-0.5 right-0.5 px-1 rounded bg-ds-accent text-ds-text-on-accent text-[8px] font-extrabold tracking-wider shadow-md pointer-events-none"
        data-testid="tt-wild-badge"
      >
        {t('wildBadge')}
      </span>
    ) : null;

  // Prefer the projected post-discard deadwood (predictedDeadwood) during the
  // discard phase; fall back to the server's current-hand value otherwise.
  const humanDeadwood = predictedDeadwood ?? humanPlayer?.deadwood ?? null;

  // Three Thirteen のノックは **デッドウッドが 0 でなければ拒否される**
  // (`TestThreeThirteen_KnockRejectedWithDeadwood`) のに、ボタンは選択枚数しか
  // 見ておらず、成立の見込みが無くても同じ見た目で押せた (#6463)。
  //
  // **選択枚数まで条件に含める。**`predictedDeadwood` は札を選んでいないとき
  // 「どれか 1 枚捨てたときに届く最良値」を返すので、0 でも *今の* 選択で
  // ノックが通るとは限らない。ボタン自体が 1 枚選択を要求しているので、
  // 「この捨て札で上がれる」と読める条件に揃える。
  const canKnockNow = isDiscardPhase && isHumanTurn && selectedCardIndices.length === 1 && predictedDeadwood === 0;

  const settingsPanel = (
    <SettingsPanel
      title={t('settings.title')}
      groups={[
        {
          items: [
            {
              type: 'select',
              id: 'cpuDifficulty',
              label: t('settings.cpuDifficulty'),
              value: threeThirteenConfig.cpuDifficulty,
              options: CPU_DIFFICULTY_OPTIONS.map((o) => ({
                value: o.value,
                label: t(`settings.${o.label.toLowerCase()}`),
              })),
              onSelect: (v) => handleConfigChange('cpuDifficulty', v),
            },
            {
              type: 'select',
              id: 'playerCount',
              label: t('settings.playerCount'),
              value: threeThirteenConfig.playerCount,
              options: PLAYER_COUNT_OPTIONS.map((v) => ({ value: v, label: String(v) })),
              onSelect: (v) => handleConfigChange('playerCount', v),
            },
            hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
          ],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.threethirteen')}
      gameThemeBg={gameTheme.threethirteen.bg}
      phaseName={phaseNames[state.phase]}
      isHumanTurn={isHumanTurn}
      gamePath="/threethirteen"
      gameEndFlag={isGameEnd}
      winShow={isGameEnd && state.winnerIdx >= 0 && state.players[state.winnerIdx].isHuman}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
    >
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          {settingsPanel}

          <div className={`flex-1 overflow-y-auto pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`}>
            <div className="text-ds-text-primary text-center mb-2" data-testid="threethirteen-round-banner">
              <span className="mr-4">
                {t('round', { n: state.round, max: state.maxRound })}
                {state.round === state.maxRound && (
                  <span
                    className={`ml-2 inline-flex items-center rounded px-1.5 py-0.5 text-xs ${badgeWarningColors}`}
                    data-testid="threethirteen-final-round-badge"
                  >
                    {t('finalRound')}
                  </span>
                )}
              </span>
              <span className="mr-4 font-bold text-ds-accent">{t('wildRank', { rank: state.wildRank })}</span>
              <span className="mr-4">{t('dealCount', { count: state.dealCount })}</span>
              <span className="whitespace-nowrap">{t('drawPile', { count: state.drawPileCount })}</span>
            </div>

            <div className={lgTwoColGrid}>
              {/* Left: game play area */}
              <div>
                {/* Discard pile top */}
                {state.discardTop && (
                  <div className="my-3 p-3 rounded bg-black/40 flex items-center gap-3" data-tutorial="tt-draw-area">
                    <div
                      className={`relative inline-block rounded ${isWildCard(state.discardTop) ? 'ring-2 ring-ds-accent' : ''}`}
                    >
                      <AnimatedCard card={state.discardTop} width={cardWidth} />
                      {wildBadge(state.discardTop)}
                    </div>
                    <div className="text-ds-text-muted text-sm">
                      <div>{t('discardTop')}</div>
                      {isWildCard(state.discardTop) && (
                        <div className="text-ds-accent font-semibold">{t('wildAria')}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Right: info sidebar */}
              <div>
                {/* CPU players */}
                {state.players
                  .filter((p) => !p.isHuman)
                  .map((p) => (
                    <div key={p.id} className="mb-2 p-2 rounded bg-black/30">
                      <div className="text-ds-text-muted text-sm">
                        {playerName(p.id, p.isHuman)}: {t('cards', { count: p.cardCount })} |{' '}
                        {t('cumulativeScore', { score: p.cumulativeScore })} |{' '}
                        {t('roundScore', { score: p.roundScore })}
                        {state.knockerIdx === p.id && (
                          <span
                            data-testid={`threethirteen-knocker-${p.id}`}
                            className="ml-2 text-ds-warning font-semibold"
                          >
                            {t('knockedBadge')}
                          </span>
                        )}
                      </div>
                      {/* Show CPU cards during round end / game end */}
                      {(isRoundEnd || isGameEnd) && p.cards.length > 0 && (
                        <div className="mt-1 flex flex-col gap-1">
                          {p.melds.map((meld, meldIdx) => (
                            <div
                              key={`cpu-${p.id}-meld-${meldIdx}`}
                              className="flex flex-wrap gap-1 rounded border border-ds-border p-1"
                            >
                              <span className="w-full text-xs text-ds-text-muted">{t('meld')}</span>
                              {meld.map((idx) => (
                                <AnimatedCard
                                  key={`cpu-${p.id}-meld-${meldIdx}-${idx}`}
                                  card={p.cards[idx]}
                                  width={cardWidth * 0.8}
                                />
                              ))}
                            </div>
                          ))}
                          {p.deadwoodIndices.length > 0 && (
                            <div className="flex flex-wrap gap-1 rounded border border-ds-warning p-1">
                              <span className="w-full text-xs text-ds-warning">{t('deadwoodCards')}</span>
                              {p.deadwoodIndices.map((idx) => (
                                <AnimatedCard
                                  key={`cpu-${p.id}-deadwood-${idx}`}
                                  card={p.cards[idx]}
                                  width={cardWidth * 0.8}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}

                {/* Score table */}
                <div
                  className="my-3 p-2 rounded bg-black/30"
                  data-tutorial="tt-score-table"
                  data-testid="threethirteen-score-table"
                >
                  <div className="text-ds-text-muted text-sm mb-1">{t('scores')}</div>
                  <table className="w-full text-sm text-ds-text-muted">
                    <thead>
                      <tr>
                        <th scope="col" className="text-left">
                          {t('scoresPlayer')}
                        </th>
                        {state.roundScoreHistory.map((_, idx) => (
                          <th scope="col" key={`history-${idx}`}>
                            {t('scoresHistoryRound', { round: idx + 1 })}
                          </th>
                        ))}
                        <th scope="col">{t('scoresRound')}</th>
                        {(isRoundEnd || isGameEnd) && <th scope="col">{t('scoresDeadwood')}</th>}
                        <th scope="col">{t('scoresTotal')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.players.map((p) => (
                        <tr key={p.id} className={p.isHuman ? 'text-ds-accent' : ''}>
                          <td>{playerName(p.id, p.isHuman)}</td>
                          {state.roundScoreHistory.map((scores, idx) => (
                            <td className="text-center" key={`history-${idx}`}>
                              {scores[p.id] ?? 0}
                            </td>
                          ))}
                          <td className="text-center">{p.roundScore}</td>
                          {(isRoundEnd || isGameEnd) && <td className="text-center">{p.deadwood}</td>}
                          <td className="text-center">{p.cumulativeScore}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {state.knockerIdx >= 0 && !isGameEnd && !isRoundEnd && (
              <div
                data-testid="threethirteen-knock-banner"
                role="status"
                className={`my-3 rounded-lg border border-ds-warning px-3 py-2 text-center text-sm font-medium ${badgeWarningColors}`}
              >
                {t(isHumanTurn ? 'knockBannerLastTurn' : 'knockBannerActive', {
                  knocker: playerName(state.knockerIdx, state.players[state.knockerIdx].isHuman),
                })}
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            <ActionLogSection
              isEndPhase={isGameEnd}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          <GameFooter className={`${gameTheme.threethirteen.footer} px-4 py-2.5`}>
            {/* 強調はパルスと数字の色だけなので、支援技術には何も届かない。領域は
                **常設**にして中身だけ差し替える ── 中身が変わったときにだけ
                読み上げられるので、成立したまま選択を変えなければ繰り返さない。 */}
            <div
              className="sr-only"
              role="status"
              aria-live="polite"
              aria-atomic="true"
              data-testid="threethirteen-knock-live"
            >
              {drawAnnouncement || (canKnockNow && t('knockReadyAnnouncement'))}
            </div>
            {isDiscardPhase && humanDeadwood != null && (
              <div
                data-testid="threethirteen-deadwood-indicator"
                className={`text-xs font-bold mb-1 ${canKnockNow ? 'text-ds-success' : 'text-ds-text-muted'}`}
              >
                {t('deadwoodLabel', { score: humanDeadwood })}
              </div>
            )}
            {humanPlayer && (
              <div className="flex flex-wrap gap-1 mb-2" data-tutorial="tt-player-hand">
                {humanPlayer.cards.map((card, idx) => (
                  <button
                    type="button"
                    key={`${card.design}-${card.value}-${idx}`}
                    onClick={() => toggleCard(idx)}
                    aria-label={`${cardAlt(card)}${isWildCard(card) ? ` ${t('wildAria')}` : ''}`}
                    aria-pressed={selectedCardIndices.includes(idx)}
                    className={`relative transition-transform ${focusRingCard} ${
                      isWildCard(card) ? 'ring-2 ring-ds-accent' : ''
                    }`}
                    style={{
                      background: 'none',
                      padding: 0,
                      borderRadius: 8,
                      ...selectedCardStyle(selectedCardIndices.includes(idx)),
                      boxSizing: 'border-box',
                    }}
                  >
                    <AnimatedCard card={card} width={cardWidth} />
                    {wildBadge(card)}
                  </button>
                ))}
              </div>
            )}

            <ErrorAlert message={error} onRetry={retry} />

            <div className="flex gap-2 items-center flex-wrap">
              {isDrawPhase && isHumanTurn && (
                <div className="flex gap-2">
                  <button type="button" className={btnPrimary} onClick={() => beginDraw('stock')} disabled={loading}>
                    {t('drawStockButton')}
                  </button>
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={() => beginDraw('discard')}
                    disabled={loading || !state.discardTop}
                  >
                    {t('drawDiscardButton')}
                  </button>
                </div>
              )}
              <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

              {isDiscardPhase && isHumanTurn && (
                <>
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={handleDiscard}
                    disabled={loading || selectedCardIndices.length !== 1}
                    data-tutorial="tt-discard-button"
                  >
                    {t('discardButton')}
                  </button>
                  <button
                    type="button"
                    className={`${btnPrimary} ${canKnockNow ? 'motion-safe:animate-pulse ring-2 ring-ds-success' : ''}`}
                    onClick={handleKnock}
                    disabled={loading || selectedCardIndices.length !== 1}
                    data-tutorial="tt-knock-button"
                    data-testid="threethirteen-knock-button"
                  >
                    {t('knockButton')}
                  </button>
                </>
              )}
              {isRoundEnd && (
                <button type="button" className={btnSuccess} onClick={handleNextRound} disabled={loading}>
                  {t('nextRound')}
                </button>
              )}
              <GameResetButton
                isGameEnd={!!isGameEnd}
                onReset={handleManualReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="tt-reset-button"
              />
            </div>
            <CardNavShortcutsPanel data-testid="three-thirteen-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
