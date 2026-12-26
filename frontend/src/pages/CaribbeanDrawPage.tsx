import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { caribbeandrawApi } from '../api/gameApi';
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
import { outcomeFromResult, useCaribbeanDrawStats } from '../hooks/useCaribbeanDrawStats';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { btnDanger, btnPrimary, btnSecondary, btnSuccess, btnWarning, focusRingAccent } from '../styles/buttonStyles';
import { selectedCardStyle } from '../styles/cardStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { CaribbeanDrawResponse } from '../types/card';
import { isMaskedCard } from '../types/card';
import { CaribbeanDrawPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { CARIBBEANDRAW_HELP, parseCaribbeandrawCommand } from '../utils/cli/commands/caribbeandrawCommands';
import { formatCaribbeandrawState } from '../utils/cli/formatters/caribbeandrawFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { formatSignedDelta } from '../utils/formatSignedDelta';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Most cards that may be exchanged in one draw (sync: internal/domain/CaribbeanDraw.go). */
const MAX_EXCHANGE = 2;

/** Caribbean Draw Poker tutorial step definitions. */
const CD_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="cd-bet-controls"]',
    messageKey: 'tutorial.betControls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="cd-draw-controls"]',
    messageKey: 'tutorial.drawControls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="cd-action-buttons"]',
    messageKey: 'tutorial.actionButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="cd-results"]',
    messageKey: 'tutorial.results',
    placement: 'bottom',
    advanceOn: 'next',
  },
];

/** Hand rank display name lookup (5-card poker ranks). */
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

/** Renders the Caribbean Draw Poker game page with betting, draw, action, and result display. */
export const CaribbeanDrawPage = withTutorial(CaribbeanDrawPageContent, 'caribbeandraw', CD_TUTORIAL_STEPS);
/** Inner content of the Caribbean Draw Poker page, wrapped by TutorialProvider. */
function CaribbeanDrawPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('caribbeandraw');

  const [anteAmount, setAnteAmount] = useState(100);
  const [jackpotAmount, setJackpotAmount] = useState(0);
  // Positions (0-based, as the API wants them) the player has picked to exchange.
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);

  const { cardWidth } = useCardDimensions();
  const { state, loading, error, exec: execApi, retry } = useGameApi(caribbeandrawApi.exec);
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('caribbeandraw', state);
  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('caribbeandraw');
  const cliConfig: CliGameConfig<CaribbeanDrawResponse, Parameters<typeof caribbeandrawApi.exec>> = useMemo(
    () => ({
      gameName: 'caribbeandraw',
      parseCommand: parseCaribbeandrawCommand,
      formatResponse: formatCaribbeandrawState,
      helpText: CARIBBEANDRAW_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(execApi);

  const isBetPhase = state?.phase === CaribbeanDrawPhase.BET;
  const isDrawPhase = state?.phase === CaribbeanDrawPhase.DRAW;
  const isActionPhase = state?.phase === CaribbeanDrawPhase.ACTION;
  const isEndPhase = state?.phase === CaribbeanDrawPhase.END;
  const totalBetAmount = anteAmount + jackpotAmount;
  const chipShortfall = Math.max(0, totalBetAmount - (state?.chips ?? 0));
  const betUnaffordable = chipShortfall > 0;
  // The exchange fee equals the ante (CaribbeanDrawExchangeCostRatio = 1). It is
  // charged the moment the draw is confirmed, so the player has to see it first.
  const drawFee = state?.anteBet ?? 0;

  // Drop the picks whenever the draw phase ends, so a stale selection cannot be
  // replayed against the next hand's cards.
  const currentPhase = state?.phase;
  useEffect(() => {
    if (currentPhase !== CaribbeanDrawPhase.DRAW) setSelectedIndices([]);
  }, [currentPhase]);

  const toggleCard = useCallback((index: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(index)) return prev.filter((i) => i !== index);
      // The cap is the rule, not a nicety: the backend rejects a third index
      // outright, which would cost the player a round-trip to be told no.
      if (prev.length >= MAX_EXCHANGE) return prev;
      return [...prev, index];
    });
  }, []);

  // Session stats persisted in localStorage; survive game resets, cleared only
  // by the explicit clear button (or a page reload).
  const { tally, recordRound, clearHistory } = useCaribbeanDrawStats();
  // Record each finished round exactly once. The guard keys on the END-phase
  // episode: it flips true when the round resolves and resets whenever the phase
  // leaves END (a new round begins), so re-renders at END never double-count.
  const recordedRef = useRef(false);
  const phase = state?.phase;
  const result = state?.result;
  // **交換手数料も引く。** 1 ラウンドで卓から出ていくのは ante + jackpot +
  // playBet + drawCost の 4 つで、戻ってくるのは totalPayout だけ。drawCost は
  // 配当ではないので totalPayout に含まれず、ここで引き忘れると引いたラウンド
  // だけセッション収支が手数料ぶん多く出る。
  const net =
    state === null ? 0 : state.totalPayout - (state.anteBet + state.jackpotBet + state.playBet + state.drawCost);
  useEffect(() => {
    if (phase === CaribbeanDrawPhase.END) {
      if (!recordedRef.current && result !== undefined) {
        recordedRef.current = true;
        recordRound({ outcome: outcomeFromResult(result), net });
      }
    } else {
      recordedRef.current = false;
    }
  }, [phase, result, net, recordRound]);

  const actionBindings = useMemo(
    () => [
      {
        key: 'b',
        action: () => execApi('bet', anteAmount, jackpotAmount),
        enabled: isBetPhase && !betUnaffordable,
        label: 'bet',
      },
      {
        key: 'd',
        action: () => execApi('draw', undefined, undefined, selectedIndices),
        enabled: isDrawPhase && selectedIndices.length > 0,
        label: 'exchange',
      },
      {
        key: 's',
        action: () => execApi('draw', undefined, undefined, []),
        enabled: isDrawPhase,
        label: 'standPat',
      },
      { key: 'p', action: () => execApi('play'), enabled: isActionPhase, label: 'play' },
      { key: 'f', action: () => execApi('fold'), enabled: isActionPhase, label: 'fold' },
      { key: 'r', action: () => execApi('reset'), enabled: isEndPhase, label: 'reset' },
    ],
    [
      execApi,
      anteAmount,
      jackpotAmount,
      selectedIndices,
      isBetPhase,
      isDrawPhase,
      isActionPhase,
      isEndPhase,
      betUnaffordable,
    ],
  );

  useActionKeyboardNav({
    bindings: actionBindings,
    enabled: !!state && !loading,
  });

  if (!state) return <GameSkeleton gameKey="caribbeandraw" layout={{ kind: 'casino-table', sections: [5, 5] }} />;

  const handleBet = () => {
    if (loading || betUnaffordable) return;
    execApi('bet', anteAmount, jackpotAmount);
  };

  const handleDraw = () => {
    execApi('draw', undefined, undefined, selectedIndices);
  };

  const handleStandPat = () => {
    execApi('draw', undefined, undefined, []);
  };

  const handlePlay = () => {
    execApi('play');
  };

  const handleFold = () => {
    execApi('fold');
  };

  const handleReset = () => {
    execApi('reset');
  };

  const phaseName = isBetPhase
    ? t('phase.bet')
    : isDrawPhase
      ? t('phase.draw', { max: MAX_EXCHANGE })
      : isActionPhase
        ? t('phase.action')
        : t('phase.end');

  const settingsPanel = (
    <SettingsPanel
      title={t('settings.title')}
      groups={[
        {
          items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.caribbeandraw')}
      gameThemeBg={gameTheme.caribbeandraw.bg}
      phaseName={phaseName}
      gamePath="/caribbeandraw"
      isHumanTurn={isBetPhase || isDrawPhase || isActionPhase}
      gameEndFlag={isEndPhase || isBetPhase}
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
                data-testid="cd-session-stats"
                className="mx-auto mb-3 max-w-sm rounded-lg bg-black/30 px-4 py-2 text-center text-sm"
              >
                <div className="font-bold text-ds-text-primary mb-1">{t('session.title')}</div>
                <div className="flex items-center justify-center gap-3 text-ds-text-muted">
                  <span data-testid="cd-session-tally">
                    {t('session.tally', {
                      wins: tally.wins,
                      losses: tally.losses,
                      pushes: tally.pushes,
                    })}
                  </span>
                  <span>{t('session.hands', { hands: tally.hands })}</span>
                  <span
                    data-testid="cd-session-net"
                    className={
                      tally.net > 0
                        ? 'font-bold text-ds-success'
                        : tally.net < 0
                          ? 'font-bold text-ds-error-text'
                          : 'font-bold text-ds-text-muted'
                    }
                  >
                    {t('session.net')}: {formatSignedDelta(tally.net)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-center gap-3 text-xs text-ds-text-muted">
                  <span>{t('session.note')}</span>
                  <button
                    type="button"
                    className="underline hover:text-ds-text-primary"
                    onClick={clearHistory}
                    disabled={loading}
                    data-testid="cd-session-clear"
                  >
                    {t('session.clear')}
                  </button>
                </div>
              </div>
            )}

            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            {isBetPhase && (
              <div className="flex flex-col items-center justify-center py-4 gap-4">
                <p className="text-ds-text-muted text-lg">{t('betGuide')}</p>
                <details className="bg-black/30 rounded-lg w-full max-w-sm">
                  <summary className="cursor-pointer select-none px-4 py-2 text-ds-text-primary font-bold text-sm">
                    {t('payoutRef.title')}
                  </summary>
                  <div className="px-4 pb-3 text-ds-text-muted text-sm space-y-2">
                    <div>
                      <div className="font-bold text-ds-text-primary mb-1">{t('payoutRef.playHeader')}</div>
                      <ul className="space-y-0.5">
                        {(
                          [
                            'payRoyalFlush',
                            'payStraightFlush',
                            'payFourOfAKind',
                            'payFullHouse',
                            'payFlush',
                            'payStraight',
                            'payThreeOfAKind',
                            'payTwoPair',
                            'payPair',
                          ] as const
                        ).map((key) => (
                          <li key={key}>{t(`payoutRef.${key}`)}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-bold text-ds-text-primary mb-1">{t('payoutRef.jackpotHeader')}</div>
                      <ul className="space-y-0.5">
                        {(
                          [
                            'jackpotRoyalFlush',
                            'jackpotStraightFlush',
                            'jackpotFourOfAKind',
                            'jackpotFullHouse',
                            'jackpotFlush',
                          ] as const
                        ).map((key) => (
                          <li key={key}>{t(`payoutRef.${key}`)}</li>
                        ))}
                      </ul>
                    </div>
                    <p>{t('payoutRef.qualifyNote')}</p>
                  </div>
                </details>
              </div>
            )}

            {isDrawPhase && (
              <div className="mx-auto mb-3 max-w-sm text-center text-sm" data-testid="cd-draw-guide">
                <p className="text-ds-text-primary">{t('draw.guide', { max: MAX_EXCHANGE })}</p>
                {/* The fee is charged on confirm, so it belongs here rather than
                    in the payout breakdown the player only reaches afterwards. */}
                <p className="text-ds-warning" data-testid="cd-draw-fee">
                  {t('draw.fee', { cost: drawFee })}
                </p>
                <p className="text-ds-text-muted" data-testid="cd-draw-selected">
                  {t('draw.selected', { count: selectedIndices.length, max: MAX_EXCHANGE })}
                </p>
              </div>
            )}

            {state.playerHand.length > 0 && (
              <div className="mb-4" data-tutorial="cd-results">
                <div className="text-ds-warning font-bold text-center mb-1">
                  <span aria-hidden="true">🟡</span> {t('player')}
                  {/* The rank is known from the deal onwards, and during the draw
                      it is the whole basis for deciding what to throw away. */}
                  {!isBetPhase && HAND_RANK_KEYS[state.playerHandRank] && (
                    <span className="ml-2 text-sm">({t(HAND_RANK_KEYS[state.playerHandRank])})</span>
                  )}
                </div>
                <div className="flex justify-center gap-2 flex-wrap">
                  {state.playerHand.map((card, i) => {
                    const isSelected = selectedIndices.includes(i);
                    if (!isDrawPhase) {
                      return <AnimatedCard key={`p-${card.design}-${card.value}-${i}`} card={card} width={cardWidth} />;
                    }
                    return (
                      <button
                        key={`p-${card.design}-${card.value}-${i}`}
                        type="button"
                        data-testid={`cd-player-card-${i}`}
                        aria-label={`${cardAlt(card)}${isSelected ? ` ${t('draw.cardSelected')}` : ''}`}
                        aria-pressed={isSelected}
                        onClick={() => toggleCard(i)}
                        disabled={loading}
                        className={`${focusRingAccent} rounded transition-transform`}
                        style={{
                          background: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          borderRadius: 8,
                          ...selectedCardStyle(isSelected),
                          boxSizing: 'border-box',
                        }}
                      >
                        <AnimatedCard card={card} width={cardWidth} />
                      </button>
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
                  {isEndPhase && (
                    <span className="ml-2 text-xs">
                      {state.dealerQualified ? t('dealerQualified') : t('dealerNotQualified')}
                    </span>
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
                      <AnimatedCard key={`d-${card.design}-${card.value}-${i}`} card={card} width={cardWidth} />
                    ),
                  )}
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
                {state.jackpotPayout !== 0 && (
                  <div>
                    {t('payout.jackpot')}: {state.jackpotPayout}
                  </div>
                )}
                {/* A cost, never folded into totalPayout — without its own line the
                    chip count drops by an amount the breakdown cannot account for. */}
                {state.drawCost > 0 && (
                  <div data-testid="cd-draw-cost">
                    {t('payout.draw')}: -{state.drawCost}
                  </div>
                )}
                <div className="font-bold mt-1">
                  {t('payout.total')}: {state.totalPayout}
                </div>
              </div>
            )}

            {actionLog && <ActionLogPanel entries={actionLog} onClose={hideActionLog} />}
          </div>

          <GameFooter className={`${gameTheme.caribbeandraw.footer} px-4 pt-3`}>
            <ErrorAlert message={error} onRetry={retry} />
            {settingsPanel}
            {isBetPhase && (
              <div className="flex flex-col items-center gap-2 pb-2" data-tutorial="cd-bet-controls">
                <ChipBetInput
                  id="caribbeandraw-ante-amount"
                  label={t('label.ante')}
                  value={anteAmount}
                  onChange={setAnteAmount}
                  min={10}
                  max={state.chips}
                  step={10}
                  disabled={loading}
                  showSteppers
                />
                <ChipBetInput
                  id="caribbeandraw-jackpot-amount"
                  label={t('label.jackpot')}
                  value={jackpotAmount}
                  onChange={setJackpotAmount}
                  min={0}
                  max={state.chips}
                  step={10}
                  disabled={loading}
                  showSteppers
                />
                <div
                  data-testid="cd-bet-total-preview"
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                  className={`text-sm text-center ${betUnaffordable ? 'text-ds-error-text font-bold' : 'text-ds-text-primary'}`}
                >
                  <p>{t('betPreview.required', { amount: totalBetAmount })}</p>
                  {betUnaffordable && <p>{t('betPreview.shortfall', { amount: chipShortfall })}</p>}
                </div>
                {betUnaffordable && (
                  <p id="cd-bet-error" role="alert" className="text-ds-error-text text-xs">
                    {t('betError')}
                  </p>
                )}
                <details data-testid="jackpot-help" className="text-xs text-ds-text-muted max-w-xs">
                  <summary className="cursor-pointer text-ds-info">{t('jackpotHelpTitle')}</summary>
                  <p className="pt-1">{t('jackpotHelp')}</p>
                </details>
                <button
                  type="button"
                  className={`${btnPrimary} aria-disabled:opacity-70 aria-disabled:cursor-not-allowed aria-disabled:saturate-50`}
                  onClick={handleBet}
                  disabled={loading}
                  aria-disabled={betUnaffordable || undefined}
                  aria-describedby={betUnaffordable ? 'cd-bet-error' : undefined}
                >
                  {t('button.bet')}
                </button>
              </div>
            )}
            {isDrawPhase && (
              <div className="flex flex-col items-center gap-2 pb-2" data-tutorial="cd-draw-controls">
                <p id="cd-draw-description" className="text-sm text-ds-text-muted">
                  {selectedIndices.length === 0
                    ? t('draw.selectionRequired', { max: MAX_EXCHANGE })
                    : t('draw.selectionReady', { count: selectedIndices.length, max: MAX_EXCHANGE })}
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    className={btnWarning}
                    onClick={handleDraw}
                    disabled={loading || selectedIndices.length === 0}
                    aria-describedby="cd-draw-description"
                    data-testid="cd-draw-button"
                  >
                    {t('button.draw', { cost: drawFee })}
                  </button>
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={handleStandPat}
                    disabled={loading}
                    data-testid="cd-stand-pat-button"
                  >
                    {t('button.standPat')}
                  </button>
                </div>
              </div>
            )}
            {isActionPhase && (
              <div className="flex justify-center gap-2 pb-2" data-tutorial="cd-action-buttons">
                <button type="button" className={btnSuccess} onClick={handlePlay} disabled={loading}>
                  {t('button.play')}
                </button>
                <button type="button" className={btnDanger} onClick={handleFold} disabled={loading}>
                  {t('button.fold')}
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
            <ActionShortcutsPanel bindings={actionBindings} data-testid="caribbean-draw-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
