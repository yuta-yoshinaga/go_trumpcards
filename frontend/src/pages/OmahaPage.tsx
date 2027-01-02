import { useMemo, useState } from 'react';
import { omahaApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { ActionShortcutsPanel } from '../components/ActionShortcutsPanel';
import { BettingControls } from '../components/BettingControls';
import { CpuAccordion } from '../components/CpuAccordion';
import { CpuActionLog } from '../components/CpuActionLog';
import { CpuActionToast } from '../components/CpuActionToast';
import { CpuPlayerCard } from '../components/CpuPlayerCard';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { EquityDisplay } from '../components/EquityDisplay';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { HudStats } from '../components/HudStats';
import { HintTooltip } from '../components/hint/HintTooltip';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { AnimatedCardBack } from '../components/motion/AnimatedCardBack';
import { PokerTableLayout } from '../components/PokerTableLayout';
import { RoundResults } from '../components/RoundResults';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCommunityCardAnnouncement } from '../hooks/useCommunityCardAnnouncement';
import { useCommunityPokerGame } from '../hooks/useCommunityPokerGame';
import { badgeInfoColors } from '../styles/badgeStyles';
import { btnPrimary, btnSecondary } from '../styles/buttonStyles';
import { highlightCardStyle, placeholderCardStyle } from '../styles/cardStyles';
import { handNameBadgeClass } from '../styles/gameConstants';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import { OmahaPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { bettingOptions } from '../utils/bettingOptions';
import { cardAlt } from '../utils/cardAlt';
import { OMAHA_HELP, parseOmahaCommand } from '../utils/cli/commands/omahaCommands';
import { formatOmahaState } from '../utils/cli/formatters/omahaFormatter';
import { omahaLivePreviewKey } from '../utils/livePokerPreview';
import { findPlayerName } from '../utils/playerUtils';

/** Omaha Hold'em tutorial step definitions. */
const OH_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="oh-community-cards"]',
    messageKey: 'tutorial.communityCards',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="oh-player-hand"]',
    messageKey: 'tutorial.playerHand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="oh-combination-rule"]',
    messageKey: 'tutorial.combinationRule',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="oh-action-buttons"]',
    messageKey: 'tutorial.actionButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="oh-pot-display"]',
    messageKey: 'tutorial.potDisplay',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="oh-cpu-area"]',
    messageKey: 'tutorial.cpuArea',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="oh-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

const OMAHA_PHASE_KEYS: Readonly<Record<number, string>> = {
  [OmahaPhase.PRE_FLOP]: 'preFlop',
  [OmahaPhase.FLOP]: 'flop',
  [OmahaPhase.TURN]: 'turn',
  [OmahaPhase.RIVER]: 'river',
  [OmahaPhase.SHOWDOWN]: 'showdown',
  [OmahaPhase.END]: 'end',
  [OmahaPhase.REBUY]: 'rebuy',
};

/** Renders the Omaha Hold'em game page with community cards, betting, and showdown. */
export const OmahaPage = withTutorial(OmahaPageContent, 'omaha', OH_TUTORIAL_STEPS);
/** Inner content of the Omaha Hold'em page, wrapped by TutorialProvider. */
function OmahaPageContent() {
  // 1 = pot limit, the default the server uses for the Omaha family.
  const [bettingLimit, setBettingLimit] = useState(1);
  const [tournamentMode, setTournamentMode] = useState(false);
  const omahaResetConfig = useMemo(() => ({ bettingLimit, tournamentMode }), [bettingLimit, tournamentMode]);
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
    phaseNames,
    cardWidth,
    isMobile,
    isLargeDesktop,
    state,
    loading,
    error,
    execApi,
    retry,
    betAmount,
    setBetAmount,
    learningMode,
    setLearningMode,
    cpuMetaAI,
    setCpuMetaAI,
    hint,
    hintEnabled,
    setHintEnabled,
    getElapsed,
    cliEnabled,
    toggleCli,
    logEntries,
    handleCommand,
    handleManualReset,
    phase,
    isActive,
    isShowdown,
    humanPlayer,
    canAct,
    hasOutstandingBet,
    minRaise,
    isMuckPhase,
    isRebuyPhase,
    isAddonPhase,
    humanRebuyCount,
    cpuPlayers,
    actionBindings,
  } = useCommunityPokerGame({
    game: 'omaha',
    exec: omahaApi.exec,
    phaseKeys: OMAHA_PHASE_KEYS,
    cli: { parseCommand: parseOmahaCommand, formatResponse: formatOmahaState, helpText: OMAHA_HELP },
    resetConfig: omahaResetConfig,
  });
  const communityCardsAnnouncement = useCommunityCardAnnouncement(state?.communityCards ?? [], t);

  // Highlight the human's current best 5 cards under Omaha's must-use-exactly-2-hole + 3-board rule.
  // Other cards are dimmed and labeled only at showdown.
  const liveBest5 = useMemo(() => {
    const empty = { holeSet: new Set<number>(), boardSet: new Set<number>() };
    if (!humanPlayer || humanPlayer.folded) return empty;
    return {
      holeSet: new Set(humanPlayer.liveBestHandHoleIndices ?? []),
      boardSet: new Set(humanPlayer.liveBestHandBoardIndices ?? []),
    };
  }, [humanPlayer]);
  // During play (flop..river), preview the human's current best hand name under
  // Omaha's must-use-exactly-2-hole + 3-board rule. Returns null pre-flop (fewer
  // than 3 board cards) or at showdown (where the winning hand is already shown).
  const liveBestHandKey = useMemo(
    () => omahaLivePreviewKey(humanPlayer, state?.communityCards ?? [], { isActive, isShowdown }),
    [isActive, isShowdown, humanPlayer, state?.communityCards],
  );

  if (!state)
    return (
      <GameSkeleton
        gameKey="omaha"
        layout={{ kind: 'community-poker', community: 5, opponents: 3, opponentCards: 4, footerHandSize: 4 }}
      />
    );

  const settingsControls = (
    <details className="mb-1" open={learningMode || undefined}>
      <summary className="cursor-pointer select-none text-ds-text-primary text-sm font-bold py-1">
        {tc('settings.title')}
      </summary>
      <div className="flex flex-col gap-2 py-1">
        <div className="flex items-center gap-2" data-testid="learning-mode-toggle">
          <label
            htmlFor="learningModeCheckbox"
            className="text-ds-text-primary text-sm cursor-pointer flex items-center gap-2 min-h-[44px]"
          >
            {t('learning.toggle')}
            <input
              id="learningModeCheckbox"
              type="checkbox"
              checked={learningMode}
              onChange={(e) => setLearningMode(e.target.checked)}
            />
          </label>
        </div>
        {learningMode && state?.equity && state.potOdds != null && (
          <EquityDisplay equity={state.equity} potOdds={state.potOdds} />
        )}
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-ds-text-primary text-sm flex items-center gap-1 min-h-[44px]">
            <input type="checkbox" checked={tournamentMode} onChange={(e) => setTournamentMode(e.target.checked)} />
            {t('settings.tournamentMode')}
          </label>
          <label className="text-ds-text-primary text-sm flex items-center gap-1 min-h-[44px]">
            <input type="checkbox" checked={hintEnabled} onChange={(e) => setHintEnabled(e.target.checked)} />
            {tc('hint.toggle', { ns: 'tutorial' })}
          </label>
          <label className="text-ds-text-primary text-sm flex items-center gap-1 min-h-[44px]">
            <input type="checkbox" checked={cpuMetaAI} onChange={(e) => setCpuMetaAI(e.target.checked)} />
            {t('settings.cpuMetaAI')}
          </label>
          <label className="text-ds-text-primary text-sm flex items-center gap-1 min-h-[44px] whitespace-nowrap">
            {tc('betting.bettingLimit')}
            <select
              id="omahaBettingLimit"
              className="bg-ds-surface text-ds-text-primary border border-ds-border rounded px-1 py-0.5"
              value={bettingLimit}
              onChange={(e) => setBettingLimit(Number(e.target.value))}
            >
              <option value={0}>{tc('betting.fixed')}</option>
              <option value={1}>{tc('betting.potLimit')}</option>
              <option value={2}>{tc('betting.noLimit')}</option>
            </select>
          </label>
        </div>
      </div>
    </details>
  );

  return (
    <GamePageShell
      title={tc('nav.omaha')}
      gameThemeBg={gameTheme.omaha.bg}
      phaseName={phaseNames[phase] ?? t('phase.init')}
      isHumanTurn={canAct}
      gamePath="/omaha"
      winShow={
        humanPlayer !== undefined &&
        phase === OmahaPhase.END &&
        state.roundResults.some((result) => result.playerIdx === humanPlayer.id && result.wonAmount > 0)
      }
      gameEndFlag={phase === OmahaPhase.END}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span data-tutorial="oh-pot-display">
            {tc('label.pot')} <strong>{state?.pot ?? 0}</strong>
          </span>
          <span>
            {tc('label.blinds')}{' '}
            <strong>
              {state?.smallBlind ?? 0}/{state?.bigBlind ?? 0}
            </strong>
          </span>
          <span>
            {tc('label.dealer')} <strong>{findPlayerName(state.players, state.dealerIdx)}</strong>
          </span>
          {state?.tournamentMode && (
            <span>{t('handNumber', { count: state.handCount, level: state.blindLevelHands })}</span>
          )}
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
    >
      <div aria-live="polite" aria-atomic="true" className="sr-only" data-testid="community-cards-announcement">
        {communityCardsAnnouncement}
      </div>
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          <div className="px-4 pt-2">{settingsControls}</div>
        </>
      ) : (
        <>
          {/* Scrollable: community cards + CPU players */}
          <div className={`relative flex-1 overflow-y-auto pt-4 px-5 lg:px-8 ${lgCardAreaConstraint}`}>
            {/* Community cards + CPU players (poker table layout on desktop, accordion on mobile) */}
            {(() => {
              const communityCardsContent = (
                <>
                  <div className="text-ds-text-primary text-lg mb-1.5">{t('communityCards')}</div>
                  <div className="flex flex-wrap gap-2">
                    {state?.communityCards?.length
                      ? state.communityCards.map((card, idx) => {
                          const inBest = liveBest5.boardSet.has(idx);
                          const dim = isShowdown && liveBest5.boardSet.size > 0 && !inBest;
                          return (
                            <div
                              key={`${card.design}-${card.value}`}
                              className={`transition-all ${
                                inBest ? '-translate-y-1 ring-2 ring-ds-success motion-safe:animate-pulse' : ''
                              } ${dim ? 'opacity-50' : ''}`}
                              data-best5-board={inBest || undefined}
                              data-testid={inBest ? `omaha-live-besthand-board-${idx}` : undefined}
                            >
                              <AnimatedCard
                                card={card}
                                width={cardWidth}
                                style={inBest ? highlightCardStyle() : placeholderCardStyle}
                              />
                              {inBest && <span className="sr-only">{t('cardUsedAria', { card: cardAlt(card) })}</span>}
                            </div>
                          );
                        })
                      : Array.from({ length: 5 }).map((_, i) => <AnimatedCardBack key={i} width={cardWidth} />)}
                  </div>
                </>
              );
              const cpuPlayerCards = cpuPlayers.map((player) => (
                <CpuPlayerCard
                  key={player.id}
                  player={player}
                  showCards={isShowdown}
                  faceDownCount={4}
                  compactFaceDown={isLargeDesktop}
                  showHandName={isShowdown}
                  extraInfo={
                    player.totalHands > 0 ? (
                      <HudStats
                        namespace="omaha"
                        vpip={player.vpip}
                        pfr={player.pfr}
                        threeBet={player.threeBet}
                        af={player.af}
                      />
                    ) : undefined
                  }
                />
              ));

              if (isLargeDesktop) {
                return (
                  <PokerTableLayout
                    communityCardsTutorial="oh-community-cards"
                    cpuAreaTutorial="oh-cpu-area"
                    communityCards={communityCardsContent}
                    cpuPlayers={cpuPlayerCards}
                  />
                );
              }

              return (
                <>
                  <div
                    className={`mb-4 ${isMobile ? 'sticky top-0 z-10 bg-game-bg-green-poker pb-1 shadow-sm' : ''}`}
                    data-tutorial="oh-community-cards"
                  >
                    {communityCardsContent}
                  </div>
                  <CpuAccordion playerCount={cpuPlayers.length} dataTutorial="oh-cpu-area">
                    {cpuPlayerCards}
                  </CpuAccordion>
                </>
              );
            })()}

            {/* CPU actions: toast on mobile, inline log on desktop */}
            {isMobile ? <CpuActionToast actions={state?.cpuActions} /> : <CpuActionLog actions={state?.cpuActions} />}

            {/* Round results */}
            {isShowdown && <RoundResults results={state?.roundResults} players={state?.players ?? []} />}
            {isShowdown && (state?.potAwards?.length ?? 0) > 1 && (
              <div className="mb-3 text-sm">
                {state?.potAwards?.map((award, index) => {
                  const names = (ids: number[], payouts: number[]) =>
                    ids
                      .map((id, i) => `${findPlayerName(state?.players ?? [], id)} +${payouts[i]}`)
                      .join(t('listSeparator'));
                  const eligible = award.eligible
                    .map((id) => findPlayerName(state?.players ?? [], id))
                    .join(t('listSeparator'));
                  return (
                    <p key={`${index}-${award.amount}`}>
                      {index === 0 ? t('potAwards.mainPot') : t('potAwards.sidePot', { n: index })} {award.amount}:{' '}
                      {t('potAwards.eligible')} [{eligible}] → {t('potAwards.winners')}{' '}
                      {names(award.hiWinners, award.hiPayouts)}
                      {award.loWinners.length > 0 &&
                        ` (${t('potAwards.low')}: ${names(award.loWinners, award.loPayouts)})`}
                    </p>
                  );
                })}
              </div>
            )}

            {/* Action log */}
            <ActionLogSection
              isEndPhase={!!state?.gameEndFlag}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />

            <ErrorAlert message={error} onRetry={retry} />

            {/* Hint */}
            {hintEnabled && hint && <HintTooltip reason={t(hint.reason)} confidence={hint.confidence} />}

            {/* Settings + Reset */}
            {settingsControls}
            <GameResetButton
              isGameEnd={phase === OmahaPhase.SHOWDOWN || phase === OmahaPhase.END}
              onReset={handleManualReset}
              requestConfirm={requestConfirm}
              loading={loading}
              dataTutorial="oh-reset-button"
              className="min-w-[90px]"
            />
            <ActionShortcutsPanel bindings={actionBindings} data-testid="omaha-kbd-shortcuts" />
          </div>

          {/* Sticky footer: player hand + buttons */}
          <GameFooter
            className={`${gameTheme.omaha.footer} px-5 py-3`}
            actions={
              <>
                {/* Muck/Show controls */}
                {isMuckPhase && (
                  <div className="mb-2 text-center" data-testid="muck-controls">
                    <div className="flex justify-center gap-2">
                      <button
                        type="button"
                        className={`${btnPrimary} min-w-[90px]`}
                        disabled={loading}
                        onClick={() => execApi('muck')}
                      >
                        {t('muck.muck')}
                      </button>
                      <button
                        type="button"
                        className={`${btnSecondary} min-w-[90px]`}
                        disabled={loading}
                        onClick={() => execApi('show')}
                      >
                        {t('muck.show')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Rebuy/Addon controls */}
                {isRebuyPhase && (
                  <div className="mb-2 text-center" data-testid="rebuy-controls">
                    <p className="text-ds-text-primary mb-2">
                      {t('rebuy.prompt', {
                        chips: state?.rebuyChips,
                        used: humanRebuyCount,
                        max: state?.rebuyMaxCount,
                      })}
                    </p>
                    <div className="flex justify-center gap-2">
                      <button
                        type="button"
                        className={`${btnPrimary} min-w-[90px]`}
                        disabled={loading}
                        onClick={() => execApi('rebuy')}
                      >
                        {t('rebuy.accept')}
                      </button>
                      <button
                        type="button"
                        className={`${btnSecondary} min-w-[90px]`}
                        disabled={loading}
                        onClick={() => execApi('skiprebuy')}
                      >
                        {t('rebuy.skip')}
                      </button>
                    </div>
                  </div>
                )}
                {isAddonPhase && (
                  <div className="mb-2 text-center" data-testid="addon-controls">
                    <p className="text-ds-text-primary mb-2">{t('addon.prompt', { chips: state?.addonChips })}</p>
                    <div className="flex justify-center gap-2">
                      <button
                        type="button"
                        className={`${btnPrimary} min-w-[90px]`}
                        disabled={loading}
                        onClick={() => execApi('addon')}
                      >
                        {t('addon.accept')}
                      </button>
                      <button
                        type="button"
                        className={`${btnSecondary} min-w-[90px]`}
                        disabled={loading}
                        onClick={() => execApi('skipaddon')}
                      >
                        {t('addon.skip')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Betting controls */}
                {canAct && (
                  <div data-tutorial="oh-action-buttons">
                    <BettingControls
                      {...bettingOptions(state)}
                      inputId="omahaBetAmount"
                      betAmount={betAmount}
                      onBetAmountChange={setBetAmount}
                      minRaise={minRaise}
                      maxBetAmount={state?.maxBetAmount}
                      potSize={state?.pot}
                      hasOutstandingBet={hasOutstandingBet}
                      loading={loading}
                      onCall={() => execApi('call', undefined, undefined, getElapsed())}
                      onRaise={() =>
                        execApi('raise', bettingOptions(state).fixedAmount ?? betAmount, undefined, getElapsed())
                      }
                      onBet={() =>
                        execApi('bet', bettingOptions(state).fixedAmount ?? betAmount, undefined, getElapsed())
                      }
                      onCheck={() => execApi('check', undefined, undefined, getElapsed())}
                      onFold={() => execApi('fold', undefined, undefined, getElapsed())}
                      onAllIn={() => execApi('allin', undefined, undefined, getElapsed())}
                    />
                  </div>
                )}
              </>
            }
          >
            {/* Human player */}
            {humanPlayer && (
              <div className="mb-2" data-tutorial="oh-player-hand">
                <div className="text-ds-text-primary text-lg mb-1">
                  {t('yourHand')}
                  <span className="ml-3 text-xs">
                    {tc('betting.chips')} {humanPlayer.chips}
                  </span>
                  {humanPlayer.totalHands > 0 && (
                    <HudStats
                      namespace="omaha"
                      vpip={humanPlayer.vpip}
                      pfr={humanPlayer.pfr}
                      threeBet={humanPlayer.threeBet}
                      af={humanPlayer.af}
                    />
                  )}
                  {humanPlayer.currentBet > 0 && (
                    <span className="ml-2 text-xs">
                      {tc('betting.currentBet')} {humanPlayer.currentBet}
                    </span>
                  )}
                  {humanPlayer.folded && (
                    <span className="ml-2 text-ds-error-text text-xs">[{tc('status.folded')}]</span>
                  )}
                  {humanPlayer.allIn && <span className="ml-2 text-ds-warning text-xs">[{tc('status.allIn')}]</span>}
                  {isShowdown && !humanPlayer.folded && humanPlayer.handName && (
                    <span className={`inline-block ml-2 text-xs font-bold rounded px-2 py-0.5 ${handNameBadgeClass}`}>
                      {humanPlayer.handName}
                    </span>
                  )}
                </div>
                <div
                  className={`mb-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeInfoColors}`}
                  data-testid="omaha-rule-badge"
                  title={t('mandatoryRuleAria')}
                >
                  <span aria-hidden="true">🎯</span>
                  {t('mandatoryRule')}
                </div>
                {liveBestHandKey && (
                  <div className="mb-1" data-testid="omaha-live-besthand">
                    <span className="text-ds-text-primary text-xs">{t('livePreview')}</span>
                    <span
                      className={`inline-block ml-1.5 text-xs font-bold rounded px-2 py-0.5 ${handNameBadgeClass}`}
                      data-testid="omaha-live-besthand-name"
                    >
                      {t(`hand.${liveBestHandKey}`)}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5 mb-2" data-tutorial="oh-combination-rule">
                  {humanPlayer.cards?.length
                    ? humanPlayer.cards.map((card, idx) => {
                        const inBest = liveBest5.holeSet.has(idx);
                        const showUsage = isShowdown && liveBest5.holeSet.size > 0;
                        const dim = showUsage && !inBest;
                        return (
                          <div
                            key={`${card.design}-${card.value}`}
                            className={`flex flex-col items-center transition-all ${
                              inBest ? '-translate-y-1 ring-2 ring-ds-success motion-safe:animate-pulse' : ''
                            } ${dim ? 'opacity-50' : ''}`}
                            data-best5-hole={inBest || undefined}
                            data-testid={inBest ? `omaha-live-besthand-hole-${idx}` : undefined}
                          >
                            <AnimatedCard
                              card={card}
                              width={cardWidth}
                              style={inBest ? highlightCardStyle() : placeholderCardStyle}
                            />
                            {inBest && <span className="sr-only">{t('cardUsedAria', { card: cardAlt(card) })}</span>}
                            {showUsage && (
                              <span
                                className={`mt-0.5 text-[10px] font-semibold ${inBest ? 'text-ds-success' : 'text-ds-text-muted'}`}
                                data-testid={inBest ? 'omaha-hole-used' : 'omaha-hole-unused'}
                              >
                                {inBest ? t('cardUsed') : t('cardUnused')}
                              </span>
                            )}
                          </div>
                        );
                      })
                    : !humanPlayer.folded &&
                      Array.from({ length: 4 }).map((_, i) => <AnimatedCardBack key={i} width={cardWidth} />)}
                </div>
              </div>
            )}

            {/* Message */}
            <GameMessageBox
              message={state?.message}
              messageCode={state?.messageCode}
              messageParams={state?.messageParams}
              alwaysVisible
            />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
