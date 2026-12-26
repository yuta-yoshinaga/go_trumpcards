import { useEffect, useMemo, useRef, useState } from 'react';
import { texasholdembonusApi } from '../api/gameApi';
import { ActionLogPanel } from '../components/ActionLogPanel';
import { ActionShortcutsPanel } from '../components/ActionShortcutsPanel';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { ChipBetInput } from '../components/common/ChipBetInput';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { AnimatedCardBack } from '../components/motion/AnimatedCardBack';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { outcomeFromTexasHoldemBonusResult, useTexasHoldemBonusStats } from '../hooks/useTexasHoldemBonusStats';
import { btnDanger, btnPrimary, btnSecondary, btnSuccess, btnWarning } from '../styles/buttonStyles';
import { highlightCardStyle, placeholderCardStyle } from '../styles/cardStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { TexasHoldemBonusResponse } from '../types/card';
import { isMaskedCard } from '../types/card';
import { TexasHoldemBonusPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseTexasholdembonusCommand, TEXASHOLDEMBONUS_HELP } from '../utils/cli/commands/texasholdembonusCommands';
import { formatTexasholdembonusState } from '../utils/cli/formatters/texasholdembonusFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { formatSignedDelta } from '../utils/formatSignedDelta';
import { hintCheckboxItem } from '../utils/settingsItems';
import {
  TEXASHOLDEMBONUS_FLOP_MULTIPLIER,
  TEXASHOLDEMBONUS_RAISE_MULTIPLIER,
  texasHoldemBonusBetCost,
} from '../utils/texasHoldemBonusBet';

const INITIAL_ANTE_AMOUNT = 100;
const FLOP_BET_COST_MULTIPLIER = 1 + TEXASHOLDEMBONUS_FLOP_MULTIPLIER;

/** Texas Hold'em Bonus Poker tutorial step definitions. */
const THB_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="thb-bet-controls"]',
    messageKey: 'tutorial.betControls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="thb-pre-flop-buttons"]',
    messageKey: 'tutorial.preFlopButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="thb-post-flop-buttons"]',
    messageKey: 'tutorial.postFlopButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="thb-results"]',
    messageKey: 'tutorial.results',
    placement: 'bottom',
    advanceOn: 'next',
  },
];

/** Hand rank display name lookup. */
const HAND_RANK_KEYS: Record<number, string> = {
  0: 'handRank.0',
  1: 'handRank.1',
  2: 'handRank.2',
  3: 'handRank.3',
  4: 'handRank.4',
  5: 'handRank.5',
  6: 'handRank.6',
  7: 'handRank.7',
  8: 'handRank.8',
  9: 'handRank.9',
};

/** Renders the Texas Hold'em Bonus Poker game page with betting, action, and result display. */
export const TexasHoldemBonusPage = withTutorial(TexasHoldemBonusPageContent, 'texasholdembonus', THB_TUTORIAL_STEPS);
/** Inner content of the Texas Hold'em Bonus Poker page, wrapped by TutorialProvider. */
function TexasHoldemBonusPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('texasholdembonus');

  const [anteAmount, setAnteAmount] = useState(INITIAL_ANTE_AMOUNT);
  const [bonusAmount, setBonusAmount] = useState(0);

  const { cardWidth } = useCardDimensions();
  const { state, loading, error, exec: execApi, retry } = useGameApi(texasholdembonusApi.exec);
  const chips = state?.chips;
  // anteAmount changes are already capped by ChipBetInput; only chip balance changes need reconciliation.
  // biome-ignore lint/correctness/useExhaustiveDependencies: anteAmount is intentionally excluded.
  useEffect(() => {
    if (chips == null) return;
    const maxAnte = Math.floor(chips / FLOP_BET_COST_MULTIPLIER / 10) * 10;
    const nextAnte = Math.min(anteAmount, maxAnte);
    setAnteAmount((current) =>
      current < 10 && maxAnte >= 10 ? Math.min(INITIAL_ANTE_AMOUNT, maxAnte) : Math.min(current, maxAnte),
    );
    setBonusAmount((current) => Math.min(current, Math.max(0, chips - FLOP_BET_COST_MULTIPLIER * nextAnte)));
  }, [chips]);
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('texasholdembonus', state);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('texasholdembonus');
  const cliConfig: CliGameConfig<TexasHoldemBonusResponse, Parameters<typeof texasholdembonusApi.exec>> = useMemo(
    () => ({
      gameName: 'texasholdembonus',
      parseCommand: parseTexasholdembonusCommand,
      formatResponse: formatTexasholdembonusState,
      helpText: TEXASHOLDEMBONUS_HELP,
      localCommand: hintLocalCommand(frontendHint),
    }),
    [frontendHint],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(execApi);

  const isBetPhase = state?.phase === TexasHoldemBonusPhase.BET;
  const isPreFlopPhase = state?.phase === TexasHoldemBonusPhase.PRE_FLOP;
  const isFlopPhase = state?.phase === TexasHoldemBonusPhase.FLOP;
  const isTurnPhase = state?.phase === TexasHoldemBonusPhase.TURN;
  const isPostFlopPhase = isFlopPhase || isTurnPhase;
  const isEndPhase = state?.phase === TexasHoldemBonusPhase.END;
  const playerBestSet = new Set((state?.playerBest ?? []).map(({ design, value }) => `${design}:${value}`));
  const dealerBestSet = new Set((state?.dealerBest ?? []).map(({ design, value }) => `${design}:${value}`));
  const { tally, recordRound, clearHistory } = useTexasHoldemBonusStats();
  const recordedRef = useRef(false);
  const net = state ? state.totalPayout - (state.anteBet + state.bonusBet + state.totalPlayBet) : 0;
  useEffect(() => {
    if (isEndPhase) {
      if (!recordedRef.current) {
        recordedRef.current = true;
        recordRound({ outcome: outcomeFromTexasHoldemBonusResult(state.result), net });
      }
    } else {
      recordedRef.current = false;
    }
  }, [isEndPhase, state, net, recordRound]);

  const actionBindings = useMemo(
    () => [
      { key: 'b', action: () => execApi('bet', anteAmount, bonusAmount), enabled: isBetPhase, label: 'bet' },
      { key: 'p', action: () => execApi('play'), enabled: isPreFlopPhase, label: 'play' },
      { key: 'f', action: () => execApi('fold'), enabled: isPreFlopPhase, label: 'fold' },
      { key: 'c', action: () => execApi('check'), enabled: isPostFlopPhase, label: 'check' },
      { key: 'a', action: () => execApi('raise'), enabled: isPostFlopPhase, label: 'raise' },
      { key: 'r', action: () => execApi('reset'), enabled: isEndPhase, label: 'reset' },
    ],
    [execApi, anteAmount, bonusAmount, isBetPhase, isPreFlopPhase, isPostFlopPhase, isEndPhase],
  );

  useActionKeyboardNav({
    bindings: actionBindings,
    enabled: !!state && !loading,
  });

  if (!state) return <GameSkeleton gameKey="texasholdembonus" layout={{ kind: 'casino-table', sections: [2, 5, 2] }} />;

  const anteMax = Math.floor(Math.max(0, state.chips - bonusAmount) / FLOP_BET_COST_MULTIPLIER / 10) * 10;
  const bonusMax = Math.max(0, state.chips - FLOP_BET_COST_MULTIPLIER * anteAmount);
  const canBet = anteAmount >= 10 && anteAmount <= anteMax && bonusAmount <= bonusMax;
  const handleBet = () => {
    if (loading || !canBet) return;
    return execApi('bet', anteAmount, bonusAmount);
  };
  const handlePlay = () => execApi('play');
  const handleFold = () => execApi('fold');
  const handleCheck = () => execApi('check');
  const handleRaise = () => execApi('raise');
  const handleReset = () => execApi('reset');

  // Actual chips the Play (2× ante) and Raise (1× ante) bets will cost, shown on
  // the button labels so the player sees the cost before committing.
  const playCost = texasHoldemBonusBetCost(state.anteBet, TEXASHOLDEMBONUS_FLOP_MULTIPLIER);
  const raiseCost = texasHoldemBonusBetCost(state.anteBet, TEXASHOLDEMBONUS_RAISE_MULTIPLIER);
  const maximumInvestment =
    anteAmount +
    bonusAmount +
    texasHoldemBonusBetCost(anteAmount, TEXASHOLDEMBONUS_FLOP_MULTIPLIER) +
    2 * texasHoldemBonusBetCost(anteAmount, TEXASHOLDEMBONUS_RAISE_MULTIPLIER);

  const phaseName = isBetPhase
    ? t('phase.bet')
    : isPreFlopPhase
      ? t('phase.preFlop')
      : isFlopPhase
        ? t('phase.flop')
        : isTurnPhase
          ? t('phase.turn')
          : t('phase.end');

  const settingsPanel = (
    <SettingsPanel
      title={t('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.texasholdembonus')}
      gameThemeBg={gameTheme.texasholdembonus.bg}
      phaseName={phaseName}
      gamePath="/texasholdembonus"
      gameEndFlag={isEndPhase}
      winShow={isEndPhase && state.result > 0}
      lossShow={isEndPhase && state.result < 0}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span>
            {t('label.chips')}: {state.chips}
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
          <div
            data-testid="card-area"
            className={[`overflow-y-auto pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`, !isBetPhase && 'flex-1']
              .filter(Boolean)
              .join(' ')}
          >
            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            {tally.hands > 0 && (
              <div
                data-testid="thb-session-stats"
                className="mx-auto mb-3 max-w-sm rounded-lg bg-black/30 px-4 py-2 text-center text-sm"
              >
                <div className="font-bold text-ds-text-primary mb-1">{t('session.title')}</div>
                <div className="flex items-center justify-center gap-3 text-ds-text-muted">
                  <span data-testid="thb-session-tally">
                    {t('session.tally', { wins: tally.wins, losses: tally.losses, pushes: tally.pushes })}
                  </span>
                  <span>{t('session.hands', { hands: tally.hands })}</span>
                  <span data-testid="thb-session-net" className="font-bold">
                    {t('session.net')}: {formatSignedDelta(tally.net)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-center gap-3 text-xs text-ds-text-muted">
                  <span>{t('session.note')}</span>
                  <button
                    type="button"
                    className="underline"
                    onClick={clearHistory}
                    disabled={loading}
                    data-testid="thb-session-clear"
                  >
                    {t('session.clear')}
                  </button>
                </div>
              </div>
            )}

            <label className="flex items-center gap-1 text-ds-text-primary text-xs justify-center mb-2 cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={frontendHintEnabled}
                onChange={(e) => setFrontendHintEnabled(e.target.checked)}
              />
              {tc('hint.toggle', { ns: 'tutorial' })}
            </label>

            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            {isBetPhase && (
              <div className="flex flex-col items-center justify-center py-4 gap-4">
                <p className="text-ds-text-muted text-lg">{t('betGuide')}</p>
                <details className="bg-black/30 rounded-lg w-full max-w-sm">
                  <summary className="cursor-pointer select-none px-4 py-2 text-ds-text-primary font-bold text-sm">
                    {t('payoutRef.title')}
                  </summary>
                  <div className="px-4 pb-3 text-ds-text-muted text-sm space-y-2">
                    <p className="text-ds-info" data-testid="payout-intro">
                      {t('payoutIntro')}
                    </p>
                    <div>
                      <div className="font-bold text-ds-text-primary mb-1">{t('payoutRef.anteHeader')}</div>
                      <ul className="space-y-0.5">
                        {(
                          [
                            'anteRoyalFlush',
                            'anteStraightFlush',
                            'anteFourOfAKind',
                            'anteFullHouse',
                            'anteFlush',
                            'anteStraight',
                          ] as const
                        ).map((key) => (
                          <li key={key}>{t(`payoutRef.${key}`)}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-bold text-ds-text-primary mb-1">{t('payoutRef.bonusHeader')}</div>
                      <ul className="space-y-0.5">
                        {(
                          [
                            'bonusAA',
                            'bonusAKSuited',
                            'bonusAQAJSuited',
                            'bonusAKOff',
                            'bonusKKQQJJ',
                            'bonusAQAJOff',
                            'bonusMediumPair',
                          ] as const
                        ).map((key) => (
                          <li key={key}>{t(`payoutRef.${key}`)}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </details>
              </div>
            )}

            {state.community.length > 0 && (
              <div className="mb-4">
                <div className="text-ds-text-primary font-bold text-center mb-1">
                  <span aria-hidden="true">🃏</span> {t('board')}
                </div>
                <div className="flex justify-center gap-2 flex-wrap">
                  {state.community.map((card, i) => {
                    const key = `${card.design}:${card.value}`;
                    const inPlayerBest = isEndPhase && playerBestSet.has(key);
                    const inDealerBest = isEndPhase && dealerBestSet.has(key);
                    const inBest = inPlayerBest || inDealerBest;
                    return (
                      <div
                        key={`c-${card.design}-${card.value}-${i}`}
                        className={
                          inBest
                            ? `-translate-y-1 ring-2 ${inDealerBest && !inPlayerBest ? 'ring-ds-error' : 'ring-ds-warning'}`
                            : ''
                        }
                        data-best5={inBest || undefined}
                        data-player-best5={inPlayerBest || undefined}
                        data-dealer-best5={inDealerBest || undefined}
                      >
                        <AnimatedCard
                          card={card}
                          width={cardWidth}
                          style={
                            inDealerBest && !inPlayerBest
                              ? { ...placeholderCardStyle, border: '3px solid var(--color-ds-error)' }
                              : inBest
                                ? highlightCardStyle()
                                : placeholderCardStyle
                          }
                        />
                        {inPlayerBest && (
                          <span className="sr-only">{t('playerBestCardUsedAria', { card: cardAlt(card) })}</span>
                        )}
                        {inDealerBest && (
                          <span className="sr-only">{t('dealerBestCardUsedAria', { card: cardAlt(card) })}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {state.dealerHand.length > 0 && (
              <div className="mb-4">
                <div className="text-ds-error-text font-bold text-center mb-1">
                  <span aria-hidden="true">🔴</span> {t('dealer')}
                  {isEndPhase && HAND_RANK_KEYS[state.dealerHandRank] && (
                    <span className="ml-2 text-sm">({t(HAND_RANK_KEYS[state.dealerHandRank])})</span>
                  )}
                </div>
                <div className="flex justify-center gap-2 flex-wrap">
                  {state.dealerHand.map((card, i) =>
                    isMaskedCard(card) ? (
                      // role="img" + aria-label makes AT announce "hidden card"
                      // instead of the generic card-back alt on the inner image.
                      <span key={`d-back-${i}`} role="img" aria-label={t('hiddenCard')} className="inline-flex">
                        <AnimatedCardBack width={cardWidth} />
                      </span>
                    ) : (
                      <div
                        key={`d-${card.design}-${card.value}-${i}`}
                        className={
                          isEndPhase && dealerBestSet.has(`${card.design}:${card.value}`)
                            ? '-translate-y-1 ring-2 ring-ds-error'
                            : ''
                        }
                        data-best5={(isEndPhase && dealerBestSet.has(`${card.design}:${card.value}`)) || undefined}
                        data-dealer-best5={
                          (isEndPhase && dealerBestSet.has(`${card.design}:${card.value}`)) || undefined
                        }
                      >
                        <AnimatedCard
                          card={card}
                          width={cardWidth}
                          style={
                            isEndPhase && dealerBestSet.has(`${card.design}:${card.value}`)
                              ? { ...placeholderCardStyle, border: '3px solid var(--color-ds-error)' }
                              : placeholderCardStyle
                          }
                        />
                        {isEndPhase && dealerBestSet.has(`${card.design}:${card.value}`) && (
                          <span className="sr-only">{t('dealerBestCardUsedAria', { card: cardAlt(card) })}</span>
                        )}
                      </div>
                    ),
                  )}
                </div>
              </div>
            )}

            {state.playerHand.length > 0 && (
              <div className="mb-4" data-tutorial="thb-results">
                <div className="text-ds-warning font-bold text-center mb-1">
                  <span aria-hidden="true">🟡</span> {t('player')}
                  {isEndPhase && HAND_RANK_KEYS[state.playerHandRank] && (
                    <span className="ml-2 text-sm">({t(HAND_RANK_KEYS[state.playerHandRank])})</span>
                  )}
                </div>
                <div className="flex justify-center gap-2 flex-wrap">
                  {state.playerHand.map((card, i) => {
                    const inBest = isEndPhase && playerBestSet.has(`${card.design}:${card.value}`);
                    return (
                      <div
                        key={`p-${card.design}-${card.value}-${i}`}
                        className={inBest ? '-translate-y-1 ring-2 ring-ds-warning' : ''}
                        data-best5={inBest || undefined}
                        data-player-best5={inBest || undefined}
                      >
                        <AnimatedCard
                          card={card}
                          width={cardWidth}
                          style={inBest ? highlightCardStyle() : placeholderCardStyle}
                        />
                        {inBest && (
                          <span className="sr-only">{t('playerBestCardUsedAria', { card: cardAlt(card) })}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {isEndPhase && (
              <div className="text-ds-text-primary text-center text-sm mb-2" data-testid="payout-breakdown">
                {state.antePayout !== 0 && (
                  <div>
                    {t('payout.ante')}: {state.antePayout}
                  </div>
                )}
                {state.playPayout !== 0 && (
                  <div>
                    {t('payout.play')}: {state.playPayout}
                  </div>
                )}
                {state.bonusPayout !== 0 && (
                  <div>
                    {t('payout.bonus')}: {state.bonusPayout}
                  </div>
                )}
                <div className="font-bold mt-1">
                  {t('payout.total')}: {state.totalPayout}
                </div>
                <div
                  className={`font-bold ${net > 0 ? 'text-ds-success' : net < 0 ? 'text-ds-error-text' : 'text-ds-text-muted'}`}
                  data-testid="hand-net"
                >
                  {t('payout.net')}: {formatSignedDelta(net)}
                </div>
              </div>
            )}

            {actionLog && <ActionLogPanel entries={actionLog} onClose={hideActionLog} />}
          </div>

          <GameFooter className={`${gameTheme.texasholdembonus.footer} px-4 pt-3`}>
            <ErrorAlert message={error} onRetry={retry} />
            {isBetPhase && (
              <div className="flex flex-col items-center gap-2 pb-2" data-tutorial="thb-bet-controls">
                <p className="text-ds-text-primary text-sm tabular-nums" data-testid="thb-bet-summary">
                  {t('betSummary', {
                    total: anteAmount + bonusAmount,
                    remaining: state.chips - anteAmount - bonusAmount,
                  })}
                </p>
                <p className="text-ds-text-muted text-sm tabular-nums" data-testid="thb-maximum-investment">
                  {state.chips >= maximumInvestment
                    ? t('maximumInvestment', { total: maximumInvestment, remaining: state.chips - maximumInvestment })
                    : t('maximumInvestmentShort', { total: maximumInvestment, short: maximumInvestment - state.chips })}
                </p>
                <ChipBetInput
                  id="texasholdembonus-ante-amount"
                  label={t('label.ante')}
                  value={anteAmount}
                  onChange={setAnteAmount}
                  min={10}
                  max={anteMax}
                  step={10}
                  disabled={loading}
                  showSteppers
                />
                <ChipBetInput
                  id="texasholdembonus-bonus-amount"
                  label={t('label.bonus')}
                  value={bonusAmount}
                  onChange={setBonusAmount}
                  min={0}
                  max={bonusMax}
                  step={10}
                  disabled={loading}
                  showSteppers
                />
                <button
                  type="button"
                  className={`${btnPrimary} aria-disabled:opacity-40 aria-disabled:cursor-not-allowed`}
                  onClick={handleBet}
                  aria-disabled={loading || !canBet}
                >
                  {t('button.bet')}
                </button>
              </div>
            )}
            {isPreFlopPhase && (
              <div className="flex justify-center gap-2 pb-2" data-tutorial="thb-pre-flop-buttons">
                <button
                  type="button"
                  className={btnSuccess}
                  onClick={handlePlay}
                  disabled={loading}
                  data-testid="thb-play-button"
                >
                  {t('button.play', { cost: playCost })}
                </button>
                <button type="button" className={btnDanger} onClick={handleFold} disabled={loading}>
                  {t('button.fold')}
                </button>
              </div>
            )}
            {isPostFlopPhase && (
              <div className="flex justify-center gap-2 pb-2" data-tutorial="thb-post-flop-buttons">
                <button type="button" className={btnSecondary} onClick={handleCheck} disabled={loading}>
                  {t('button.check')}
                </button>
                <button
                  type="button"
                  className={btnWarning}
                  onClick={handleRaise}
                  disabled={loading}
                  data-testid="thb-raise-button"
                >
                  {t('button.raise', { cost: raiseCost })}
                </button>
              </div>
            )}
            {isEndPhase && (
              <div className="flex justify-center gap-2 pb-2">
                <GameResetButton
                  isGameEnd={isEndPhase}
                  onReset={handleReset}
                  requestConfirm={requestConfirm}
                  loading={loading}
                />
                <button type="button" className={btnSecondary} onClick={showActionLog} disabled={loading}>
                  {tc('actionLog.view')}
                </button>
              </div>
            )}
            <ActionShortcutsPanel bindings={actionBindings} data-testid="texas-holdem-bonus-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
