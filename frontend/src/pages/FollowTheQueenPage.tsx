import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { followTheQueenApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { ActionShortcutsPanel } from '../components/ActionShortcutsPanel';
import { BettingControls } from '../components/BettingControls';
import { CpuAccordion } from '../components/CpuAccordion';
import { CpuActionLog } from '../components/CpuActionLog';
import { CpuActionToast } from '../components/CpuActionToast';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { HudStats } from '../components/HudStats';
import { HintTooltip } from '../components/hint/HintTooltip';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { AnimatedCardBack } from '../components/motion/AnimatedCardBack';
import { RoundResults } from '../components/RoundResults';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import { useCardDimensions, useIsMobile } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { btnPrimary, btnSecondary } from '../styles/buttonStyles';
import { placeholderCardStyle } from '../styles/cardStyles';
import { handNameBadgeClass } from '../styles/gameConstants';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, FollowTheQueenResponse } from '../types/card';
import { FollowTheQueenPhase, FollowTheQueenRebuyPhaseType } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { bettingOptions } from '../utils/bettingOptions';
import { cardAlt } from '../utils/cardAlt';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig, CliParseResult } from '../utils/cli/types';
import { findPlayerName } from '../utils/playerUtils';
import { type PokerHandRank, pokerHandKey } from '../utils/pokerSquaresUtils';
import { hintCheckboxItem } from '../utils/settingsItems';

/**
 * Rank index → the label a player reads. Index 0 is unused: 0 means "no wild
 * yet", which the caller handles before indexing.
 */
const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/** Follow the Queen tutorial step definitions. */
const SCS_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="scs-player-hand"]',
    messageKey: 'tutorial.playerHand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="scs-action-buttons"]',
    messageKey: 'tutorial.actionButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="scs-pot-display"]',
    messageKey: 'tutorial.potDisplay',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="scs-cpu-area"]',
    messageKey: 'tutorial.cpuArea',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="scs-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

const SCS_PHASE_KEYS: Readonly<Record<number, string>> = {
  [FollowTheQueenPhase.THIRD_STREET]: 'thirdStreet',
  [FollowTheQueenPhase.FOURTH_STREET]: 'fourthStreet',
  [FollowTheQueenPhase.FIFTH_STREET]: 'fifthStreet',
  [FollowTheQueenPhase.SIXTH_STREET]: 'sixthStreet',
  [FollowTheQueenPhase.SEVENTH_STREET]: 'seventhStreet',
  [FollowTheQueenPhase.SHOWDOWN]: 'showdown',
  [FollowTheQueenPhase.END]: 'end',
  [FollowTheQueenPhase.REBUY]: 'rebuy',
};

/** The registry key this page renders. */
export type StudPageGameKey = 'followthequeen';

/** Renders the Follow the Queen game page with door cards, betting, and showdown. */
export const FollowTheQueenPage = withTutorial(
  () => <FollowTheQueenPageContent gameKey="followthequeen" />,
  'followthequeen',
  SCS_TUTORIAL_STEPS,
);
/** Inner content of the Follow the Queen page, wrapped by TutorialProvider.
 *
 */
export function FollowTheQueenPageContent({ gameKey }: { gameKey: StudPageGameKey }) {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup(gameKey);
  const phaseNames = usePhaseNames(gameKey, SCS_PHASE_KEYS);
  const { cardWidth } = useCardDimensions();
  const isMobile = useIsMobile();
  const api = followTheQueenApi;
  const { state, loading, error, exec: execApi, retry } = useGameApi(api.exec);

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode(gameKey);
  type ScsArgs = Parameters<typeof followTheQueenApi.exec>;
  const { hint, hintEnabled, setHintEnabled } = useGameHint(gameKey, state);
  const [cpuMetaAI, setCpuMetaAI] = useState(false);
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof followTheQueenApi.exec> => ['reset', undefined, { cpuMetaAI }],
    [cpuMetaAI],
  );
  const cliConfig: CliGameConfig<FollowTheQueenResponse, ScsArgs> = useMemo(
    () => ({
      gameName: gameKey,
      parseCommand: (input: string): CliParseResult<ScsArgs> => {
        const parts = input.trim().split(/\s+/);
        const cmd = parts[0]?.toLowerCase() ?? '';
        const amount = parts[1] ? Number.parseInt(parts[1], 10) : undefined;
        const validCmds = [
          'reset',
          'fold',
          'check',
          'call',
          'bet',
          'raise',
          'allin',
          'rebuy',
          'skiprebuy',
          'addon',
          'skipaddon',
          'muck',
          'show',
        ] as const;
        type Cmd = (typeof validCmds)[number];
        if (validCmds.includes(cmd as Cmd)) {
          return {
            args: [
              cmd as Cmd,
              amount ?? (cmd === 'bet' || cmd === 'raise' ? bettingOptions(state).fixedAmount : undefined),
            ],
          };
        }
        return { error: `Unknown command: ${cmd}` };
      },
      formatResponse: (s: FollowTheQueenResponse) => {
        const lines: string[] = [];
        lines.push(`Phase: ${phaseNames[s.phase] ?? 'Init'} | Pot: ${s.pot}`);
        for (const p of s.players) {
          const tag = p.isHuman ? 'You' : `CPU ${p.id}`;
          const door = p.doorCards.map((c) => `${c.design[0]}${c.value}`).join(' ');
          const hole = p.holeCards.map((c) => `${c.design[0]}${c.value}`).join(' ');
          lines.push(
            `${tag}: chips=${p.chips} door=[${door}] hole=[${hole}]${p.folded ? ' FOLDED' : ''}${p.allIn ? ' ALL-IN' : ''}`,
          );
        }
        if (s.message) lines.push(s.message);
        return lines.join('\n');
      },
      helpText: [
        'f/fold      - Fold',
        'ck/check    - Check',
        'c/call      - Call',
        'b/bet <amt> - Bet',
        'ra/raise <amt> - Raise',
        'a/allin     - All-in',
        'rebuy       - Rebuy chips',
        'skiprebuy   - Skip rebuy',
        'addon       - Add-on chips',
        'skipaddon   - Skip add-on',
        'muck        - Muck hand',
        'show        - Show hand',
        'r/reset     - Reset game',
      ],
      localCommand: hintLocalCommand(hint),
      resetArgs,
    }),
    [phaseNames, gameKey, hint, resetArgs, state],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const [betAmount, setBetAmount] = useState(20);

  const turnStartRef = useRef(0);

  useMountReset(execApi);

  const handleManualReset = useCallback(() => {
    hideActionLog();
    void execApi(...resetArgs());
  }, [execApi, hideActionLog, resetArgs]);

  useEffect(() => {
    if (state?.minRaise && state.minRaise > 0) {
      setBetAmount(state.minRaise);
    } else if (state) {
      setBetAmount(20);
    }
  }, [state]);

  useEffect(() => {
    if (state && state.currentTurn === state.players?.find((p) => p.isHuman)?.id) {
      turnStartRef.current = Date.now();
    }
  }, [state]);

  const getElapsed = useCallback(() => {
    if (!cpuMetaAI || turnStartRef.current === 0) return 0;
    const elapsed = Date.now() - turnStartRef.current;
    turnStartRef.current = 0;
    return elapsed;
  }, [cpuMetaAI]);

  const phase = state?.phase ?? FollowTheQueenPhase.INIT;
  const isActive = phase >= FollowTheQueenPhase.THIRD_STREET && phase <= FollowTheQueenPhase.SEVENTH_STREET;
  const isShowdown = phase === FollowTheQueenPhase.SHOWDOWN || phase === FollowTheQueenPhase.END;
  const humanPlayer = state?.players?.find((p) => p.isHuman);
  const humanFolded = humanPlayer?.folded ?? false;
  const humanAllIn = humanPlayer?.allIn ?? false;
  const canAct = isActive && !humanFolded && !humanAllIn && state?.currentTurn === humanPlayer?.id;
  const hasOutstandingBet = (state?.lastBet ?? 0) > (humanPlayer?.currentBet ?? 0);
  const callAmount = Math.min((state?.lastBet ?? 0) - (humanPlayer?.currentBet ?? 0), humanPlayer?.chips ?? 0);
  const minRaise = state?.minRaise ?? 0;
  const isMuckPhase = phase === FollowTheQueenPhase.SHOWDOWN && state?.muckAvailable === true;
  const isRebuyPhase =
    phase === FollowTheQueenPhase.REBUY && state?.rebuyPhaseType === FollowTheQueenRebuyPhaseType.REBUY;
  const isAddonPhase =
    phase === FollowTheQueenPhase.REBUY && state?.rebuyPhaseType === FollowTheQueenRebuyPhaseType.ADDON;
  const humanIdx = state?.players?.findIndex((p) => p.isHuman) ?? 0;
  const humanRebuyCount = state?.rebuyCounts?.[humanIdx] ?? 0;
  const cpuPlayers = useMemo(() => state?.players?.filter((p) => !p.isHuman) ?? [], [state?.players]);

  // **強制ベットを払う席は 3rd street の間だけ意味を持つ。** サーバは
  // `bringInPlayerIdx` を毎回返し CUI も #5542 で出しているのに、Web はどこにも
  // 出していなかった。Razz が同じフィールドで同じバッジを出している。
  const bringInIdx = state?.bringInPlayerIdx ?? -1;
  const bringInPlayerId =
    phase === FollowTheQueenPhase.THIRD_STREET && bringInIdx >= 0 ? state?.players?.[bringInIdx]?.id : undefined;
  const bringInBadgeClass =
    'inline-block ml-2 text-xs font-bold rounded px-2 py-0.5 bg-game-status-active text-game-text-strong';

  // Live best-hand strength for the human, **taken from the server**.
  //
  // It used to be computed here with the generic `evaluateBestHand`, which has
  // no idea Queens are always wild — so a hand holding a Queen was announced two
  // ranks weaker than the domain (and the CUI) said it was, in the one game
  // whose whole point is the wilds. The domain already computes it with the wild
  // rule applied; the page just renders it.
  const currentHandKey = useMemo(() => {
    const rank = state?.humanHandRank ?? -1;
    return rank < 0 ? null : pokerHandKey(rank as PokerHandRank);
  }, [state?.humanHandRank]);
  const bestHandCards = humanPlayer?.bestHandSource ?? [];
  const isBestHandCard = (card: Card) =>
    bestHandCards.some((best) => best.design === card.design && best.value === card.value);
  const renderHumanCard = (card: Card) => {
    const image = <AnimatedCard card={card} width={cardWidth} style={placeholderCardStyle} />;
    return isActive && !humanPlayer?.folded && isBestHandCard(card) ? (
      <span
        key={`${card.design}-${card.value}`}
        role="img"
        aria-label={t('bestHandCardLabel', { card: cardAlt(card) })}
        className="inline-block rounded ring-2 ring-ds-success"
        data-testid="ftq-best-hand-card"
      >
        {image}
      </span>
    ) : (
      <AnimatedCard key={`${card.design}-${card.value}`} card={card} width={cardWidth} style={placeholderCardStyle} />
    );
  };

  const actionBindings = useMemo(
    () => [
      {
        key: 'c',
        action: () => execApi('call', undefined, undefined, getElapsed()),
        enabled: hasOutstandingBet,
        label: 'call',
      },
      {
        key: 'r',
        action: () =>
          hasOutstandingBet
            ? execApi('raise', bettingOptions(state).fixedAmount ?? betAmount, undefined, getElapsed())
            : execApi('bet', bettingOptions(state).fixedAmount ?? betAmount, undefined, getElapsed()),
        label: 'raiseOrBet',
      },
      {
        key: 'k',
        action: () => execApi('check', undefined, undefined, getElapsed()),
        enabled: !hasOutstandingBet,
        label: 'check',
      },
      { key: 'f', action: () => execApi('fold', undefined, undefined, getElapsed()), label: 'fold' },
      {
        key: 'a',
        action: () => execApi('allin', undefined, undefined, getElapsed()),
        enabled: !bettingOptions(state).allInDisabled,
        label: 'allin',
      },
    ],
    [execApi, hasOutstandingBet, betAmount, getElapsed, state],
  );

  useActionKeyboardNav({
    bindings: actionBindings,
    enabled: canAct && !loading,
  });

  if (!state)
    return (
      <GameSkeleton
        gameKey={gameKey}
        layout={{ kind: 'community-poker', community: 5, opponents: 3, opponentCards: 2, footerHandSize: 2 }}
      />
    );

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[
        {
          items: [
            hintCheckboxItem(tc, hintEnabled, setHintEnabled),
            {
              type: 'checkbox' as const,
              id: 'cpuMetaAI',
              label: t('settings.cpuMetaAI'),
              checked: cpuMetaAI,
              onToggle: setCpuMetaAI,
            },
          ],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc(`nav.${gameKey}`)}
      gameThemeBg={gameTheme[gameKey].bg}
      phaseName={phaseNames[phase] ?? t('phase.init')}
      isHumanTurn={canAct}
      gamePath={`/${gameKey}`}
      gameEndFlag={phase === FollowTheQueenPhase.SHOWDOWN || phase === FollowTheQueenPhase.END}
      winShow={phase === FollowTheQueenPhase.END}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span data-tutorial="scs-pot-display">
            {tc('label.pot')} <strong>{state?.pot ?? 0}</strong>
          </span>
          {/* いま何がワイルドか。これが読めないと自分の役が数えられないので、
              まだ決まっていない間も «なし» と出し続ける。 */}
          <span data-testid="ftq-wild-rank">
            {t('wild')}: <strong>{state?.wildRank ? RANK_LABELS[state.wildRank] : t('wildNone')}</strong>
          </span>
          <span>
            {t('anteBringIn')}:{' '}
            <strong>
              {state?.ante ?? 0}/{state?.bringIn ?? 0}
            </strong>
          </span>
          <span>
            {tc('label.dealer')} <strong>{findPlayerName(state.players, state.dealerIdx)}</strong>
          </span>
          {state?.tournamentMode && (
            <span>{t('handNumber', { count: state.handCount, level: state.anteLevelHands })}</span>
          )}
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
          {/* Scrollable: CPU players */}
          <div className={`flex-1 overflow-y-auto pt-4 px-5 lg:px-8 ${lgCardAreaConstraint}`}>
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
                  {t('rebuy.prompt', { chips: state?.rebuyChips, used: humanRebuyCount, max: state?.rebuyMaxCount })}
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
            {/* CPU players */}
            <CpuAccordion playerCount={cpuPlayers.length} dataTutorial="scs-cpu-area">
              <div className="flex flex-wrap gap-2">
                {cpuPlayers.map((p) => (
                  <div key={p.id} className="w-full sm:flex-1 sm:basis-[300px] p-2 rounded bg-black/30">
                    <div className="text-ds-text-primary text-sm mb-1">
                      CPU {p.id}
                      {p.id === bringInPlayerId && (
                        <span data-testid={`ftq-bringin-badge-${p.id}`} className={bringInBadgeClass}>
                          {t('bringIn')}
                        </span>
                      )}
                      <span className="ml-2 text-xs text-ds-text-muted">{p.playStyleName}</span>
                      {/* サーバは VPIP/PFR/3Bet/AF を毎回返し CUI も毎ターン出しているのに、
                        Web だけ出していなかった (#5522)。0 ハンドのうちは全部 0% で
                        情報にならないので他のポーカーページと同じ条件で出す。 */}
                      {p.totalHands > 0 && (
                        <HudStats vpip={p.vpip} pfr={p.pfr} threeBet={p.threeBet} af={p.af} namespace={gameKey} />
                      )}
                      <span className="ml-2 text-xs">
                        <span className="whitespace-nowrap">
                          {tc('betting.chips')} {p.chips}
                        </span>
                      </span>
                      {p.currentBet > 0 && (
                        <span className="ml-2 text-xs">
                          {tc('betting.currentBet')} {p.currentBet}
                        </span>
                      )}
                      {p.folded && <span className="ml-2 text-ds-error-text text-xs">[{tc('status.folded')}]</span>}
                      {p.allIn && <span className="ml-2 text-ds-warning text-xs">[{tc('status.allIn')}]</span>}
                      {isShowdown && !p.folded && p.handName && (
                        <span
                          className={`inline-block ml-2 text-xs font-bold rounded px-2 py-0.5 ${handNameBadgeClass}`}
                        >
                          {p.handName}
                        </span>
                      )}
                    </div>
                    {/* Door cards (always visible) */}
                    <div className="text-ds-text-muted text-xs mb-0.5">{t('doorCards')}</div>
                    <div className="flex flex-wrap gap-1 mb-1">
                      {p.doorCards?.length
                        ? p.doorCards.map((card) => (
                            <AnimatedCard
                              key={`${card.design}-${card.value}`}
                              card={card}
                              width={cardWidth}
                              style={placeholderCardStyle}
                            />
                          ))
                        : !p.folded &&
                          Array.from({ length: 4 }).map((_, i) => <AnimatedCardBack key={i} width={cardWidth} />)}
                    </div>
                    {/* Hole cards (face-down unless showdown) */}
                    <div className="text-ds-text-muted text-xs mb-0.5">{t('holeCards')}</div>
                    <div className="flex flex-wrap gap-1">
                      {isShowdown && !p.folded && p.holeCards?.length
                        ? p.holeCards.map((card) => (
                            <AnimatedCard
                              key={`${card.design}-${card.value}`}
                              card={card}
                              width={cardWidth}
                              style={placeholderCardStyle}
                            />
                          ))
                        : !p.folded &&
                          Array.from({
                            length: (state?.phase ?? 0) >= FollowTheQueenPhase.SEVENTH_STREET ? 3 : 2,
                          }).map((_, i) => <AnimatedCardBack key={i} width={cardWidth} />)}
                    </div>
                  </div>
                ))}
              </div>
            </CpuAccordion>

            {/* CPU actions: toast on mobile, inline log on desktop */}
            {isMobile ? <CpuActionToast actions={state?.cpuActions} /> : <CpuActionLog actions={state?.cpuActions} />}

            {/* Round results */}
            {isShowdown && <RoundResults results={state?.roundResults} players={state?.players ?? []} />}
            {isShowdown && state.sidePots.length > 0 && (
              <div className="mt-3 space-y-1 text-center text-sm text-ds-text-primary">
                {state.sidePots.map((sidePot, index) => (
                  <p key={index === 0 ? 'main-pot' : `side-pot-${index}`}>
                    {t(index === 0 ? 'mainPot' : 'sidePot', {
                      index,
                      amount: sidePot.amount,
                      eligiblePlayers: sidePot.eligiblePlayers
                        .map((playerIdx) => findPlayerName(state.players, playerIdx))
                        .join(t('listSeparator')),
                    })}
                    {sidePot.winners.length > 0 &&
                      t('awarded', {
                        winners: sidePot.winners
                          .map((winner) => `${findPlayerName(state.players, winner.playerIdx)} ${winner.amount}`)
                          .join(t('listSeparator')),
                      })}
                  </p>
                ))}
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

            <GameResetButton
              isGameEnd={phase === FollowTheQueenPhase.SHOWDOWN || phase === FollowTheQueenPhase.END}
              onReset={handleManualReset}
              requestConfirm={requestConfirm}
              loading={loading}
              dataTutorial="scs-reset-button"
              className="min-w-[90px]"
            />
          </div>

          {/* Settings */}
          {settingsPanel}

          {/* Sticky footer: player hand + buttons */}
          <GameFooter
            className={`${gameTheme[gameKey].footer} px-5 py-3`}
            actions={
              <>
                {/* Betting controls */}
                {canAct && (
                  <div data-tutorial="scs-action-buttons">
                    <p
                      data-testid="ftq-betting-pot"
                      className="mb-2 text-center text-ds-text-primary text-sm tabular-nums"
                    >
                      {tc('label.pot')} <strong>{state.pot}</strong>
                    </p>
                    <BettingControls
                      {...bettingOptions(state)}
                      inputId="followTheQueenBetAmount"
                      betAmount={betAmount}
                      onBetAmountChange={setBetAmount}
                      minRaise={minRaise}
                      maxBetAmount={state?.maxBetAmount}
                      potSize={state?.pot}
                      hasOutstandingBet={hasOutstandingBet}
                      callAmountLabel={
                        hasOutstandingBet && callAmount > 0 ? t('callAmount', { amount: callAmount }) : undefined
                      }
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

                <ActionShortcutsPanel bindings={actionBindings} data-testid="seven-card-stud-kbd-shortcuts" />
              </>
            }
          >
            {/* Human player */}
            {humanPlayer && (
              <div className="mb-2" data-tutorial="scs-player-hand">
                <div className="text-ds-text-primary text-lg mb-1">
                  {t('yourHand')}
                  {humanPlayer.id === bringInPlayerId && (
                    <span data-testid={`ftq-bringin-badge-${humanPlayer.id}`} className={bringInBadgeClass}>
                      {t('bringIn')}
                    </span>
                  )}
                  <span className="ml-3 text-xs">
                    {tc('betting.chips')} {humanPlayer.chips}
                  </span>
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
                  {isActive && !humanPlayer.folded && currentHandKey && (
                    <span
                      data-testid="scs-current-hand"
                      className="inline-block ml-2 text-xs rounded px-2 py-0.5 bg-black/25 text-ds-text-muted"
                    >
                      {t('currentHand')}: {t(`hand.${currentHandKey}`)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-start gap-x-3 mb-2">
                  {/* Door cards */}
                  <div>
                    <div className="text-ds-text-muted text-xs mb-0.5">{t('doorCards')}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {humanPlayer.doorCards?.length
                        ? humanPlayer.doorCards.map(renderHumanCard)
                        : !humanPlayer.folded &&
                          Array.from({ length: 4 }).map((_, i) => <AnimatedCardBack key={i} width={cardWidth} />)}
                    </div>
                  </div>
                  {/* Hole cards */}
                  <div>
                    <div className="text-ds-text-muted text-xs mb-0.5">{t('holeCards')}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {humanPlayer.holeCards?.length
                        ? humanPlayer.holeCards.map(renderHumanCard)
                        : !humanPlayer.folded &&
                          Array.from({ length: 3 }).map((_, i) => <AnimatedCardBack key={i} width={cardWidth} />)}
                    </div>
                  </div>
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
