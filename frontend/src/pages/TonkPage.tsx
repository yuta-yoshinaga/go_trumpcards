import { useCallback, useMemo } from 'react';
import type { tonkApi } from '../api/gameApi';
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
import { TonkOnDealCelebration } from '../components/TonkOnDealCelebration';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCardKeyboardNav } from '../hooks/useCardKeyboardNav';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { CPU_DIFFICULTY_OPTIONS, POINT_LIMIT_OPTIONS, useTonkGame } from '../hooks/useTonkGame';
import { btnPrimary, btnSuccess, btnWarning } from '../styles/buttonStyles';
import { focusRingCard, playableCardStyle, selectedCardStyle } from '../styles/cardStyles';
import { lgCardAreaConstraint, lgTwoColGrid } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { TonkResponse } from '../types/card';
import { TonkPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseTonkCommand, TONK_HELP } from '../utils/cli/commands/tonkCommands';
import { formatTonkState } from '../utils/cli/formatters/tonkFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { calcTonkDeadwoodValue } from '../utils/hints/tonkHint';
import { playerName } from '../utils/playerUtils';
import { hintCheckboxItem } from '../utils/settingsItems';
import { tonkMeldIndices } from '../utils/tonkMeldIndices';

const TONK_PHASE_KEYS: Readonly<Record<number, string>> = {
  [TonkPhase.DRAW]: 'draw',
  [TonkPhase.DISCARD]: 'discard',
  [TonkPhase.ROUND_END]: 'roundEnd',
  [TonkPhase.GAME_END]: 'gameEnd',
};

/** Tonk tutorial step definitions. */
const TONK_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="tonk-draw-area"]', messageKey: 'tutorial.drawArea', placement: 'top', advanceOn: 'next' },
  {
    target: '[data-tutorial="tonk-player-hand"]',
    messageKey: 'tutorial.playerHand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="tonk-discard-button"]',
    messageKey: 'tutorial.discardButton',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="tonk-knock-button"]',
    messageKey: 'tutorial.knockButton',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="tonk-score-table"]',
    messageKey: 'tutorial.scoreTable',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="tonk-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Tonk game page with draw, discard, and knock phases. */
export const TonkPage = withTutorial(TonkPageContent, 'tonk', TONK_TUTORIAL_STEPS);
/** Inner content of the Tonk page, wrapped by TutorialProvider. */
function TonkPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('tonk');
  const {
    state,
    loading,
    error,
    exec: gameExec,
    retry,
    tonkConfig,
    selectedCardIndices,
    toggleCard,
    clearSelection,
    handleConfigChange,
    handleDrawStock,
    handleDrawDiscard,
    handleDiscard,
    handleKnock,
    handleNextRound,
  } = useTonkGame();
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('tonk', state);
  const { cardWidth } = useCardDimensions();
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('tonk');
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof tonkApi.exec> => [
      'reset',
      undefined,
      {
        cpuDifficulty: tonkConfig.cpuDifficulty,
        pointLimit: tonkConfig.pointLimit,
      },
    ],
    [tonkConfig.cpuDifficulty, tonkConfig.pointLimit],
  );
  const cliConfig: CliGameConfig<TonkResponse, Parameters<typeof tonkApi.exec>> = useMemo(
    () => ({
      gameName: 'tonk',
      parseCommand: parseTonkCommand,
      formatResponse: formatTonkState,
      helpText: TONK_HELP,
      localCommand: hintLocalCommand(frontendHint),
      resetArgs,
    }),
    [frontendHint, resetArgs],
  );
  const { handleCommand } = useCliGame(gameExec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const isDiscardPhaseForKbd = state?.phase === TonkPhase.DISCARD;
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

  const phaseNames = usePhaseNames('tonk', TONK_PHASE_KEYS);

  const handleManualReset = useCallback(() => {
    hideActionLog();
    void gameExec(...resetArgs());
  }, [gameExec, hideActionLog, resetArgs]);

  if (!state)
    return (
      <GameSkeleton
        gameKey="tonk"
        layout={{ kind: 'trick-taking', opponents: 1, centerCard: true, footerHandSize: 5 }}
      />
    );

  const humanPlayer = state.players.find((p) => p.isHuman);
  const isDrawPhase = state.phase === TonkPhase.DRAW;
  const isDiscardPhase = state.phase === TonkPhase.DISCARD;
  const isRoundEnd = state.phase === TonkPhase.ROUND_END;
  const isGameEnd = state.phase === TonkPhase.GAME_END || state.gameEndFlag;
  const isHumanTurn = (isDrawPhase || isDiscardPhase) && state.players[state.currentPlayerIdx]?.isHuman === true;
  const knocker = state.knockerIdx >= 0 ? state.players[state.knockerIdx] : undefined;
  const opponent = state.knockerIdx >= 0 ? state.players[1 - state.knockerIdx] : undefined;
  const knockerName = knocker ? playerName(knocker.id, knocker.isHuman) : '';
  const opponentName = opponent ? playerName(opponent.id, opponent.isHuman) : '';
  const knockerDeadwoodScore = calcTonkDeadwoodValue(state.knockerDeadwood);
  const opponentDeadwoodScore = calcTonkDeadwoodValue(state.opponentDeadwood);
  const discardCandidateValues =
    humanPlayer && isDiscardPhase && isHumanTurn
      ? humanPlayer.cards.map((_, idx) =>
          calcTonkDeadwoodValue(humanPlayer.cards.filter((__, cardIdx) => cardIdx !== idx)),
        )
      : [];
  const bestDiscardCandidateValue = discardCandidateValues.length > 0 ? Math.min(...discardCandidateValues) : -1;

  // When exactly one card is selected to discard, highlight which of the remaining
  // four cards already form a meld (set or run) so the player can knock with confidence.
  const meldHighlight = (() => {
    if (!humanPlayer || !isDiscardPhase || !isHumanTurn || selectedCardIndices.length !== 1) {
      return new Set<number>();
    }
    const discardIdx = selectedCardIndices[0];
    const remaining = humanPlayer.cards.map((card, idx) => ({ card, idx })).filter((x) => x.idx !== discardIdx);
    const meldedPositions = tonkMeldIndices(remaining.map((x) => x.card));
    const result = new Set<number>();
    for (const pos of meldedPositions) result.add(remaining[pos].idx);
    return result;
  })();
  // Undercut early-warning: if any opponent has 2 or fewer cards, calling Knock is
  // disproportionately risky (they're likely about to go out themselves, flipping the
  // result). We add a warning ring + ⚠️ glyph + tooltip so the player notices the
  // trap before committing. See issue #1939.
  const minOpponentCards = state.players
    .filter((p) => !p.isHuman)
    .reduce((m, p) => Math.min(m, p.cardCount), Number.POSITIVE_INFINITY);
  // 閾値はサーバから。画面に 2 を書くと、変えたとき CUI と警告の出る局面がずれる (#5582)。
  const undercutRisk = Number.isFinite(minOpponentCards) && minOpponentCards <= state.undercutRiskMax;
  const knockBtnClass = undercutRisk ? `${btnPrimary} ring-2 ring-ds-warning motion-safe:animate-pulse` : btnPrimary;
  const knockLegal = state.bestDeadwood >= 0 && state.bestDeadwood <= state.knockThreshold;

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
              value: tonkConfig.cpuDifficulty,
              options: CPU_DIFFICULTY_OPTIONS.map((o) => ({
                value: o.value,
                label: t(`settings.${o.label.toLowerCase()}`),
              })),
              onSelect: (v) => handleConfigChange('cpuDifficulty', v),
            },
            {
              type: 'select',
              id: 'pointLimit',
              label: t('settings.pointLimit'),
              value: tonkConfig.pointLimit,
              options: POINT_LIMIT_OPTIONS.map((v) => ({ value: v, label: String(v) })),
              onSelect: (v) => handleConfigChange('pointLimit', v),
            },
            hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
          ],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.tonk')}
      gameThemeBg={gameTheme.tonk.bg}
      phaseName={phaseNames[state.phase] ?? ''}
      isHumanTurn={isHumanTurn}
      gamePath="/tonk"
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
            <div className="text-ds-text-primary text-center mb-2">
              <span className="mr-4">{t('round', { n: state.roundNumber })}</span>
              <span>{t('drawPile', { count: state.drawPileCount })}</span>
            </div>

            <div className={lgTwoColGrid}>
              <div>
                {state.discardTop &&
                  (() => {
                    // The discard pile top card doubles as a draw target: on the human's
                    // draw turn, clicking it draws from the discard pile (same action as the
                    // footer "draw from discard" button). Outside that phase it stays inert
                    // but focusable-disabled so it never traps keyboard/tap focus.
                    const canDrawDiscard = isDrawPhase && isHumanTurn;
                    return (
                      <div className="my-3 p-3 rounded bg-black/40 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleDrawDiscard}
                          disabled={!canDrawDiscard || loading}
                          aria-label={t('drawDiscardCardLabel', { card: cardAlt(state.discardTop) })}
                          data-testid="tonk-discard-pile"
                          className={`transition-transform ${focusRingCard} ${
                            canDrawDiscard
                              ? 'cursor-pointer ring-2 ring-ds-info motion-safe:hover:scale-105'
                              : 'cursor-default'
                          }`}
                          style={{ background: 'none', padding: 0, border: 'none' }}
                        >
                          <AnimatedCard card={state.discardTop} width={cardWidth} />
                        </button>
                        <div className="text-ds-text-muted text-sm">
                          <div>{t('discardTop')}</div>
                        </div>
                      </div>
                    );
                  })()}

                {state.knockerMelds.length > 0 && (
                  <div className="my-3 p-2 rounded bg-black/30">
                    <div className="text-ds-text-muted text-sm mb-1">{t('knockerMelds', { name: knockerName })}</div>
                    {state.knockerMelds.map((meld, meldIdx) => (
                      <div key={`meld-${meldIdx}`} className="flex flex-wrap gap-1 mb-1">
                        {meld.cards.map((card, cardIdx) => (
                          <AnimatedCard
                            key={`meld-${meldIdx}-${card.design}-${card.value}-${cardIdx}`}
                            card={card}
                            width={cardWidth * 0.7}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {/* ラウンドの点差はアンダーカット判定（両者のデッドウッド比較）から
                    来るのに、比較の相手側が画面に出ていなかった。 */}
                {(state.knockerDeadwood.length > 0 || (isRoundEnd && state.knockerIdx >= 0)) && (
                  <div className="my-3 p-2 rounded bg-black/30" data-testid="tonk-knocker-deadwood">
                    <div className="text-ds-text-muted text-sm mb-1">
                      {t('knockerDeadwood', { name: knockerName })} —{' '}
                      {t('deadwood.score', { value: knockerDeadwoodScore })}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {state.knockerDeadwood.map((card, cardIdx) => (
                        <AnimatedCard
                          key={`kdw-${card.design}-${card.value}-${cardIdx}`}
                          card={card}
                          width={cardWidth * 0.7}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {state.opponentMelds.length > 0 && (
                  <div className="my-3 p-2 rounded bg-black/30" data-testid="tonk-opponent-melds">
                    <div className="text-ds-text-muted text-sm mb-1">{t('opponentMelds', { name: opponentName })}</div>
                    {state.opponentMelds.map((meld, meldIdx) => (
                      <div key={`opp-meld-${meldIdx}`} className="flex flex-wrap gap-1 mb-1">
                        {meld.cards.map((card, cardIdx) => (
                          <AnimatedCard
                            key={`opp-meld-${meldIdx}-${card.design}-${card.value}-${cardIdx}`}
                            card={card}
                            width={cardWidth * 0.7}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {(state.opponentDeadwood.length > 0 || (isRoundEnd && state.knockerIdx >= 0)) && (
                  <div className="my-3 p-2 rounded bg-black/30" data-testid="tonk-opponent-deadwood">
                    <div className="text-ds-text-muted text-sm mb-1">
                      {t('opponentDeadwood', { name: opponentName })} —{' '}
                      {t('deadwood.score', { value: opponentDeadwoodScore })}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {state.opponentDeadwood.map((card, cardIdx) => (
                        <AnimatedCard
                          key={`odw-${card.design}-${card.value}-${cardIdx}`}
                          card={card}
                          width={cardWidth * 0.7}
                        />
                      ))}
                    </div>
                  </div>
                )}
                {isRoundEnd && state.isUndercut && (
                  <div
                    className="my-3 rounded px-3 py-2 text-center text-sm font-semibold bg-ds-error text-white"
                    role="status"
                    data-testid="tonk-undercut-result"
                  >
                    {t('result.undercut')}
                  </div>
                )}
              </div>

              <div>
                {state.players
                  .filter((p) => !p.isHuman)
                  .map((p) => (
                    <div key={p.id} className="mb-2 p-2 rounded bg-black/30">
                      <div className="text-ds-text-muted text-sm">
                        {playerName(p.id, p.isHuman)}: {t('cards', { count: p.cardCount })} |{' '}
                        {t('cumulativeScore', { score: p.cumulativeScore })} |{' '}
                        {t('roundScore', { score: p.roundScore })}
                      </div>
                      {(isRoundEnd || isGameEnd) && p.cards.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {p.cards.map((card, idx) => (
                            <AnimatedCard
                              key={`cpu-${card.design}-${card.value}-${idx}`}
                              card={card}
                              width={cardWidth * 0.8}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}

                <div className="my-3 p-2 rounded bg-black/30" data-tutorial="tonk-score-table">
                  <div className="text-ds-text-muted text-sm mb-1">{t('scores')}</div>
                  <table className="w-full text-sm text-ds-text-muted">
                    <thead>
                      <tr>
                        <th scope="col" className="text-left">
                          {t('scoresPlayer')}
                        </th>
                        <th scope="col">{t('scoresRound')}</th>
                        <th scope="col">{t('scoresTotal')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.players.map((p) => (
                        <tr key={p.id} className={p.isHuman ? 'text-ds-accent' : ''}>
                          <td>{playerName(p.id, p.isHuman)}</td>
                          <td className="text-center">{p.roundScore}</td>
                          <td className="text-center">{p.cumulativeScore}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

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

          <GameFooter className={`${gameTheme.tonk.footer} px-4 py-2.5`}>
            {humanPlayer && (
              <div className="flex flex-wrap gap-1 mb-2" data-tutorial="tonk-player-hand">
                {humanPlayer.cards.map((card, idx) => {
                  const isCardSelected = selectedCardIndices.includes(idx);
                  const isMeldCard = !isCardSelected && meldHighlight.has(idx);
                  const candidateValue = discardCandidateValues[idx];
                  const candidateKnockable = candidateValue <= state.knockThreshold;
                  return (
                    <div key={`${card.design}-${card.value}-${idx}`} className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleCard(idx)}
                        aria-label={cardAlt(card)}
                        aria-describedby={
                          [
                            isMeldCard ? `tonk-meld-description-${idx.toString()}` : undefined,
                            candidateValue !== undefined ? `tonk-discard-candidate-${idx.toString()}` : undefined,
                          ]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        aria-pressed={isCardSelected}
                        data-meld={isMeldCard ? 'true' : undefined}
                        data-testid={`tonk-hand-${idx.toString()}`}
                        className={`transition-transform ${focusRingCard}`}
                        style={{
                          background: 'none',
                          padding: 0,
                          borderRadius: 8,
                          // Selection wins; otherwise green-highlight cards that already form a meld.
                          ...(isCardSelected
                            ? selectedCardStyle(true)
                            : isMeldCard
                              ? playableCardStyle(true)
                              : selectedCardStyle(false)),
                          boxSizing: 'border-box',
                        }}
                      >
                        <AnimatedCard card={card} width={cardWidth} />
                      </button>
                      {isMeldCard && (
                        <span id={`tonk-meld-description-${idx.toString()}`} className="sr-only">
                          {t('meldCardDescription')}
                        </span>
                      )}
                      {candidateValue !== undefined && (
                        <span
                          id={`tonk-discard-candidate-${idx.toString()}`}
                          className={`text-xs text-center ${
                            candidateKnockable ? 'text-ds-success' : 'text-ds-text-muted'
                          } ${candidateValue === bestDiscardCandidateValue ? 'font-bold' : ''}`}
                          data-testid={`tonk-discard-candidate-${idx.toString()}`}
                          data-best={candidateValue === bestDiscardCandidateValue ? 'true' : undefined}
                          data-knockable={candidateKnockable ? 'true' : undefined}
                        >
                          {t('deadwood.score', { value: candidateValue })}
                          <br />
                          {candidateKnockable
                            ? t('deadwood.knockable')
                            : t('deadwood.notKnockable', { threshold: state.knockThreshold })}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <ErrorAlert message={error} onRetry={retry} />

            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <div className="flex gap-2 items-center flex-wrap">
              {isDrawPhase && isHumanTurn && (
                <div className="flex flex-col gap-2" data-tutorial="tonk-draw-area">
                  <p className="text-sm text-ds-text-muted" role="status" aria-live="polite">
                    {state.drawPileCount === 0 ? t('emptyStockDrawInfo') : ''}
                  </p>
                  <div className="flex gap-2">
                    {state.drawPileCount === 0 ? (
                      <button type="button" className={btnWarning} onClick={handleDrawStock} disabled={loading}>
                        {t('endRoundDrawButton')}
                      </button>
                    ) : (
                      <button type="button" className={btnPrimary} onClick={handleDrawStock} disabled={loading}>
                        {t('drawStockButton')}
                      </button>
                    )}
                    <button
                      type="button"
                      className={btnPrimary}
                      onClick={handleDrawDiscard}
                      disabled={loading || !state.discardTop}
                    >
                      {t('drawDiscardButton')}
                    </button>
                  </div>
                </div>
              )}
              {isDiscardPhase && isHumanTurn && (
                <>
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={handleDiscard}
                    disabled={loading || selectedCardIndices.length !== 1}
                    data-tutorial="tonk-discard-button"
                  >
                    {t('discardButton')}
                  </button>
                  {/* **CUI は毎ターン「ノック可能/不可」を出しているのに、Web は
                      プレイヤーの手計算に任せていた。**ノックボタンは1枚選択されて
                      いれば常に活性化するので、押すまで合法か分からなかった。
                      -1 は「まだ聞くべき場面でない」印なので出さない。 */}
                  {state.bestDeadwood >= 0 && (
                    <span
                      className={`self-center text-xs ${
                        state.bestDeadwood <= state.knockThreshold ? 'text-ds-success' : 'text-ds-text-muted'
                      }`}
                      role="status"
                      aria-live="polite"
                      id="tonk-deadwood"
                      data-testid="tonk-deadwood"
                      data-knockable={state.bestDeadwood <= state.knockThreshold ? 'true' : undefined}
                    >
                      {t('deadwood.current', { value: state.bestDeadwood })}{' '}
                      {state.bestDeadwood <= state.knockThreshold
                        ? t('deadwood.knockable')
                        : t('deadwood.notKnockable', { threshold: state.knockThreshold })}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`${knockBtnClass} aria-disabled:opacity-50 aria-disabled:cursor-not-allowed`}
                    onClick={() => {
                      if (knockLegal && selectedCardIndices.length === 1) handleKnock();
                    }}
                    disabled={loading}
                    aria-disabled={!knockLegal || selectedCardIndices.length !== 1 || undefined}
                    aria-describedby={!knockLegal && state.bestDeadwood >= 0 ? 'tonk-deadwood' : undefined}
                    data-tutorial="tonk-knock-button"
                    data-undercut-risk={undercutRisk ? 'true' : undefined}
                    title={undercutRisk ? t('knockUndercutWarning') : undefined}
                  >
                    {t('knockButton')}
                    {undercutRisk && (
                      <span className="ml-1" aria-hidden="true">
                        ⚠️
                      </span>
                    )}
                  </button>
                  {undercutRisk && (
                    <div
                      className="text-ds-warning text-xs w-full text-center"
                      role="status"
                      data-testid="tonk-undercut-warning"
                    >
                      <span aria-hidden="true">⚠️ </span>
                      {t('knockUndercutWarning')}
                    </div>
                  )}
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
                dataTutorial="tonk-reset-button"
              />
            </div>
            <CardNavShortcutsPanel data-testid="tonk-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
      {(() => {
        // Tonk-on-deal sets winnerIdx >= 0; guard defensively so we never index
        // players[-1] (which would surface as "CPU 0 wins" via playerName).
        const winner =
          state && state.winnerIdx >= 0 && state.winnerIdx < state.players.length
            ? state.players[state.winnerIdx]
            : undefined;
        return (
          <TonkOnDealCelebration
            show={!!state?.isTonk && (isRoundEnd || isGameEnd) && winner !== undefined}
            winnerCards={winner?.cards ?? []}
            winnerName={winner ? playerName(winner.id, winner.isHuman) : undefined}
          />
        );
      })()}
    </GamePageShell>
  );
}
