import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chicagoApi, sevenCardStudApi, sevenCardStudHiLoApi } from '../api/gameApi';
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
import { StudChicagoSplit } from '../components/StudChicagoSplit';
import { StudHiLoSplit } from '../components/StudHiLoSplit';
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
import type { SevenCardStudResponse } from '../types/card';
import { SevenCardStudPhase, SevenCardStudRebuyPhaseType } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { bettingOptions } from '../utils/bettingOptions';
import { valueName } from '../utils/cardUtils';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig, CliParseResult } from '../utils/cli/types';
import { findPlayerName } from '../utils/playerUtils';
import { evaluateBestHand, pokerHandKey } from '../utils/pokerSquaresUtils';
import { hintCheckboxItem } from '../utils/settingsItems';
import { showingHandKey } from '../utils/showingHandKey';

/** Seven Card Stud tutorial step definitions. */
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
  [SevenCardStudPhase.THIRD_STREET]: 'thirdStreet',
  [SevenCardStudPhase.FOURTH_STREET]: 'fourthStreet',
  [SevenCardStudPhase.FIFTH_STREET]: 'fifthStreet',
  [SevenCardStudPhase.SIXTH_STREET]: 'sixthStreet',
  [SevenCardStudPhase.SEVENTH_STREET]: 'seventhStreet',
  [SevenCardStudPhase.SHOWDOWN]: 'showdown',
  [SevenCardStudPhase.END]: 'end',
  [SevenCardStudPhase.REBUY]: 'rebuy',
};

/** The two games that share this page. Hi-Lo differs only at the showdown, so
 * a second ~600-line copy would be duplication, not a feature. */
export type StudPageGameKey = 'sevencardstud' | 'sevencardstudhilo' | 'chicago';

/** Renders the Seven Card Stud game page with door cards, betting, and showdown. */
export const SevenCardStudPage = withTutorial(
  () => <SevenCardStudPageContent gameKey="sevencardstud" />,
  'sevencardstud',
  SCS_TUTORIAL_STEPS,
);
/** Inner content of the Seven Card Stud page, wrapped by TutorialProvider.
 *
 * Shared with Seven Card Stud Hi-Lo: the deal, the streets and the betting are
 * identical, and only the showdown splits. Exported so the Hi-Lo page reuses
 * this rather than copying it. */
export function SevenCardStudPageContent({ gameKey }: { gameKey: StudPageGameKey }) {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup(gameKey);
  const phaseNames = usePhaseNames(gameKey, SCS_PHASE_KEYS);
  const { cardWidth } = useCardDimensions();
  const isMobile = useIsMobile();
  // **どのモードでもエンドポイントは別。** 3 つとも同じレスポンス型だが、
  // ルートが違うので API クライアントも分かれる。
  const api =
    gameKey === 'sevencardstudhilo' ? sevenCardStudHiLoApi : gameKey === 'chicago' ? chicagoApi : sevenCardStudApi;
  const { state, loading, error, exec: execApi, retry } = useGameApi(api.exec);

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode(gameKey);
  type ScsArgs = Parameters<typeof sevenCardStudApi.exec>;
  const { hint, hintEnabled, setHintEnabled } = useGameHint(gameKey, state);
  const [ante, setAnte] = useState(1);
  const [tournamentMode, setTournamentMode] = useState(false);
  const [bettingLimit, setBettingLimit] = useState(0);
  const [cpuMetaAI, setCpuMetaAI] = useState(false);
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof sevenCardStudApi.exec> => [
      'reset',
      undefined,
      { ante, tournamentMode, bettingLimit, cpuMetaAI },
    ],
    [ante, tournamentMode, bettingLimit, cpuMetaAI],
  );
  const cliConfig: CliGameConfig<SevenCardStudResponse, ScsArgs> = useMemo(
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
      formatResponse: (s: SevenCardStudResponse) => {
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
  const muckButtonRef = useRef<HTMLButtonElement>(null);
  const wasMuckPhaseRef = useRef(false);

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

  const phase = state?.phase ?? SevenCardStudPhase.INIT;
  const isActive = phase >= SevenCardStudPhase.THIRD_STREET && phase <= SevenCardStudPhase.SEVENTH_STREET;
  const isShowdown = phase === SevenCardStudPhase.SHOWDOWN || phase === SevenCardStudPhase.END;
  const humanPlayer = state?.players?.find((p) => p.isHuman);
  const humanFolded = humanPlayer?.folded ?? false;
  const humanAllIn = humanPlayer?.allIn ?? false;
  const canAct = isActive && !humanFolded && !humanAllIn && state?.currentTurn === humanPlayer?.id;
  const hasOutstandingBet = (state?.lastBet ?? 0) > (humanPlayer?.currentBet ?? 0);
  const callAmount = state && humanPlayer ? Math.min(state.lastBet - humanPlayer.currentBet, humanPlayer.chips) : 0;
  const callPotOddsLabel =
    hasOutstandingBet && callAmount > 0 && state && state.pot + callAmount > 0
      ? t('callPotOdds', { percent: ((callAmount / (state.pot + callAmount)) * 100).toFixed(1) })
      : undefined;
  const minRaise = state?.minRaise ?? 0;
  const isMuckPhase = phase === SevenCardStudPhase.SHOWDOWN && state?.muckAvailable === true;
  useEffect(() => {
    if (gameKey !== 'chicago') return;
    if (isMuckPhase && !wasMuckPhaseRef.current) {
      muckButtonRef.current?.focus();
    } else if (!isMuckPhase && wasMuckPhaseRef.current) {
      const heading = document.querySelector<HTMLElement>('h1') as HTMLElement;
      heading.tabIndex = -1;
      heading.focus();
    }
    wasMuckPhaseRef.current = isMuckPhase;
  }, [gameKey, isMuckPhase]);
  const isRebuyPhase =
    phase === SevenCardStudPhase.REBUY && state?.rebuyPhaseType === SevenCardStudRebuyPhaseType.REBUY;
  const isAddonPhase =
    phase === SevenCardStudPhase.REBUY && state?.rebuyPhaseType === SevenCardStudRebuyPhaseType.ADDON;
  const humanIdx = state?.players?.findIndex((p) => p.isHuman) ?? 0;
  const humanRebuyCount = state?.rebuyCounts?.[humanIdx] ?? 0;
  const cpuPlayers = useMemo(() => state?.players?.filter((p) => !p.isHuman) ?? [], [state?.players]);

  // Bring-in player (highest door card, posts the forced bet). Shown only during 3rd street,
  // the single round where the bring-in is relevant. `bringInPlayerIdx` indexes into state.players.
  const bringInIdx = state?.bringInPlayerIdx ?? -1;
  const bringInPlayerId =
    phase === SevenCardStudPhase.THIRD_STREET && bringInIdx >= 0 ? state?.players?.[bringInIdx]?.id : undefined;
  const bringInCardClass = 'ring-2 ring-game-status-active rounded p-0.5';
  const bringInBadgeClass =
    'inline-block ml-2 text-xs font-bold rounded px-2 py-0.5 bg-game-status-active text-game-text-strong';

  // Live best-hand strength for the human, computed from their visible door +
  // hole cards (best 5 of up to 7). Shown during the streets to aid betting
  // decisions; the server-supplied `handName` takes over at showdown. Only the
  // human's cards are used, so no opponent information leaks.
  const currentHandKey = useMemo(() => {
    if (!humanPlayer) return null;
    const cards = [...(humanPlayer.doorCards ?? []), ...(humanPlayer.holeCards ?? [])];
    const rank = evaluateBestHand(cards);
    return rank == null ? null : pokerHandKey(rank);
  }, [humanPlayer]);

  const actionBindings = useMemo(
    () => [
      {
        key: 'c',
        action: () => execApi('call', undefined, undefined, getElapsed()),
        enabled: canAct && hasOutstandingBet,
        label: 'call',
      },
      {
        key: 'r',
        action: () =>
          hasOutstandingBet
            ? execApi('raise', bettingOptions(state).fixedAmount ?? betAmount, undefined, getElapsed())
            : execApi('bet', bettingOptions(state).fixedAmount ?? betAmount, undefined, getElapsed()),
        enabled: canAct,
        label: 'raiseOrBet',
      },
      {
        key: 'k',
        action: () => execApi('check', undefined, undefined, getElapsed()),
        enabled: canAct && !hasOutstandingBet,
        label: 'check',
      },
      {
        key: 'f',
        action: () => execApi('fold', undefined, undefined, getElapsed()),
        enabled: canAct,
        label: 'fold',
      },
      {
        key: 'a',
        action: () => execApi('allin', undefined, undefined, getElapsed()),
        enabled: canAct && !bettingOptions(state).allInDisabled,
        label: 'allin',
      },
      { key: 'm', action: () => execApi('muck'), enabled: isMuckPhase, label: 'muck' },
      { key: 's', action: () => execApi('show'), enabled: isMuckPhase, label: 'show' },
    ],
    [execApi, canAct, hasOutstandingBet, betAmount, getElapsed, isMuckPhase, state],
  );

  useActionKeyboardNav({
    bindings: actionBindings,
    enabled: (canAct || isMuckPhase) && !loading,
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
            {
              type: 'select' as const,
              id: 'sevencardstudAnte',
              label: t('settings.ante'),
              tooltip: t('settings.anteHelp'),
              value: ante,
              options: [
                { value: 1, label: '1' },
                { value: 2, label: '2' },
                { value: 5, label: '5' },
                { value: 10, label: '10' },
              ],
              onSelect: (value) => setAnte(Number(value)),
              testId: 'sevencardstud-ante-select',
            },
            {
              type: 'select' as const,
              id: 'sevencardstudBettingLimit',
              label: t('settings.bettingLimit'),
              tooltip: t('settings.bettingLimitHelp'),
              value: bettingLimit,
              options: [
                { value: 0, label: t('settings.fixedLimit') },
                { value: 1, label: t('settings.potLimit') },
                { value: 2, label: t('settings.noLimit') },
              ],
              onSelect: (value) => setBettingLimit(Number(value)),
              testId: 'sevencardstud-betting-limit-select',
            },
            {
              type: 'checkbox' as const,
              id: 'sevencardstudTournamentMode',
              label: t('settings.tournamentMode'),
              tooltip: t('settings.tournamentModeHelp'),
              checked: tournamentMode,
              onToggle: setTournamentMode,
            },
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
      gameEndFlag={phase === SevenCardStudPhase.SHOWDOWN || phase === SevenCardStudPhase.END}
      winShow={phase === SevenCardStudPhase.END}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span data-tutorial="scs-pot-display">
            {tc('label.pot')} <strong>{state?.pot ?? 0}</strong>
          </span>
          {state.sidePots.length > 1 &&
            phase >= SevenCardStudPhase.THIRD_STREET &&
            phase <= SevenCardStudPhase.SEVENTH_STREET && (
              <div className="rounded-md bg-ds-surface px-3 py-2 text-sm text-ds-text-primary">
                {state.sidePots.map((sidePot, index) => (
                  <div key={index}>
                    {t('sidePot', {
                      number: index + 1,
                      amount: sidePot.amount,
                      players: sidePot.eligiblePlayers
                        .map((playerIdx) => findPlayerName(state.players, playerIdx))
                        .join(t('listSeparator')),
                    })}
                  </div>
                ))}
              </div>
            )}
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
                    ref={muckButtonRef}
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
            <CpuAccordion playerCount={cpuPlayers.length} dataTutorial="scs-cpu-area" openOnDesktop={false}>
              {cpuPlayers.map((p) => (
                <div key={p.id} className="mb-3 p-2 rounded bg-black/30">
                  <div className="text-ds-text-primary text-sm mb-1">
                    CPU {p.id}
                    <span className="ml-2 text-xs text-ds-text-muted">{p.playStyleName}</span>
                    {/* サーバは VPIP/PFR/3Bet/AF を毎回返し CUI も毎ターン出しているのに、
                        Web だけ出していなかった (#5522)。0 ハンドのうちは全部 0% で
                        情報にならないので他のポーカーページと同じ条件で出す。 */}
                    {p.totalHands > 0 && (
                      <HudStats vpip={p.vpip} pfr={p.pfr} threeBet={p.threeBet} af={p.af} namespace={gameKey} />
                    )}
                    <span className="ml-2 text-xs">
                      {tc('betting.chips')} {p.chips}
                    </span>
                    {p.currentBet > 0 && (
                      <span className="ml-2 text-xs">
                        {tc('betting.currentBet')} {p.currentBet}
                      </span>
                    )}
                    {p.folded && <span className="ml-2 text-ds-error-text text-xs">[{tc('status.folded')}]</span>}
                    {p.allIn && <span className="ml-2 text-ds-warning text-xs">[{tc('status.allIn')}]</span>}
                    {p.id === bringInPlayerId && (
                      <span data-testid={`sevencardstud-bringin-badge-${p.id}`} className={bringInBadgeClass}>
                        {t('bringIn')}
                      </span>
                    )}
                    {isShowdown && !p.folded && p.handName && (
                      <span className={`inline-block ml-2 text-xs font-bold rounded px-2 py-0.5 ${handNameBadgeClass}`}>
                        {p.handName}
                      </span>
                    )}
                    {!isShowdown && !p.folded && !p.handName && showingHandKey(p.doorCards) !== null && (
                      <span
                        data-testid={`scs-showing-hand-${p.id}`}
                        className="inline-block ml-2 text-xs text-ds-text-muted"
                      >
                        {t('showingHand', { hand: t(`hand.${showingHandKey(p.doorCards)}`) })}
                      </span>
                    )}
                    {state.isHiLo &&
                      !isShowdown &&
                      !p.isHuman &&
                      !p.folded &&
                      p.doorCards.some((card) => card.value <= 8) && (
                        <span
                          data-testid={`scs-opponent-low-${p.id}`}
                          className="inline-block ml-2 text-xs text-ds-text-muted"
                        >
                          {t('opponentPublicLow', {
                            low: [...new Set(p.doorCards.filter((card) => card.value <= 8).map((card) => card.value))]
                              .sort((a, b) => b - a)
                              .map(valueName)
                              .join('-'),
                          })}
                        </span>
                      )}
                  </div>
                  {/* Door cards (always visible) */}
                  <div className="text-ds-text-muted text-xs mb-0.5">{t('doorCards')}</div>
                  <div className={`flex flex-wrap gap-1 mb-1 ${p.id === bringInPlayerId ? bringInCardClass : ''}`}>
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
                          length: (state?.phase ?? 0) >= SevenCardStudPhase.SEVENTH_STREET ? 3 : 2,
                        }).map((_, i) => <AnimatedCardBack key={i} width={cardWidth} />)}
                  </div>
                </div>
              ))}
            </CpuAccordion>

            {/* CPU actions: toast on mobile, inline log on desktop */}
            {isMobile ? <CpuActionToast actions={state?.cpuActions} /> : <CpuActionLog actions={state?.cpuActions} />}

            {/* Round results */}
            {isShowdown && <RoundResults results={state?.roundResults} players={state?.players ?? []} />}

            {/* Hi/Lo split breakdown. Without it the pot silently halves and
                nothing on screen says why. Only rendered for Hi-Lo, which the
                server marks with isHiLo rather than the page guessing from the
                route. */}
            <StudHiLoSplit
              results={isShowdown && state.isHiLo ? state.roundResults : undefined}
              players={state.players}
            />
            {state.isChicago && (
              <StudChicagoSplit results={isShowdown ? state.roundResults : undefined} players={state.players ?? []} />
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
              isGameEnd={phase === SevenCardStudPhase.SHOWDOWN || phase === SevenCardStudPhase.END}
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
            // Stud hands plus their rank lines and BettingControls outgrow the 45vh cap on phones (#11655).
            tall
            className={`${gameTheme[gameKey].footer} px-5 py-3`}
            actions={
              <>
                {/* Betting controls */}
                {canAct && state && humanPlayer && (
                  <div data-tutorial="scs-action-buttons">
                    <BettingControls
                      {...bettingOptions(state)}
                      inputId="sevenCardStudBetAmount"
                      betAmount={betAmount}
                      onBetAmountChange={setBetAmount}
                      minRaise={minRaise}
                      maxBetAmount={state?.maxBetAmount}
                      potSize={state?.pot}
                      hasOutstandingBet={hasOutstandingBet}
                      callAmountLabel={` ${t('callAmount', { amount: callAmount })}`}
                      callPotOddsLabel={callPotOddsLabel}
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
                  {humanPlayer.id === bringInPlayerId && (
                    <span data-testid={`sevencardstud-bringin-badge-${humanPlayer.id}`} className={bringInBadgeClass}>
                      {t('bringIn')}
                    </span>
                  )}
                  {isShowdown && !humanPlayer.folded && humanPlayer.handName && (
                    <span className={`inline-block ml-2 text-xs font-bold rounded px-2 py-0.5 ${handNameBadgeClass}`}>
                      {humanPlayer.handName}
                    </span>
                  )}
                  {!isShowdown &&
                    !humanPlayer.folded &&
                    !humanPlayer.handName &&
                    showingHandKey(humanPlayer.doorCards) !== null && (
                      <span data-testid="scs-showing-hand-0" className="inline-block ml-2 text-xs text-ds-text-muted">
                        {t('showingHand', {
                          hand: t(`hand.${showingHandKey(humanPlayer.doorCards)}`),
                        })}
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
                  {/* In Hi-Lo, render the human's current best qualifying low badge.
                      Evaluation is performed on the server (domain.SevenCardStudHiLoBestLow);
                      the frontend reads the server value directly to avoid duplicating
                      8-or-better evaluation rules in TypeScript. */}
                  {state.isHiLo &&
                    isActive &&
                    !humanPlayer.folded &&
                    humanPlayer.currentLowHand &&
                    humanPlayer.currentLowHand.length > 0 && (
                      <span
                        data-testid="scs-current-low"
                        className="inline-block ml-2 text-xs rounded px-2 py-0.5 bg-black/25 text-ds-text-muted"
                      >
                        {t('currentLow', {
                          low: [...humanPlayer.currentLowHand]
                            .sort((a, b) => b.value - a.value)
                            .map((c) => valueName(c.value))
                            .join('-'),
                        })}
                      </span>
                    )}
                </div>
                <div className="flex flex-wrap items-start gap-x-3 mb-2">
                  <div>
                    {/* Door cards */}
                    <div className="text-ds-text-muted text-xs mb-0.5">{t('doorCards')}</div>
                    <div
                      className={`flex flex-wrap gap-1.5 ${humanPlayer.id === bringInPlayerId ? bringInCardClass : ''}`}
                    >
                      {humanPlayer.doorCards?.length
                        ? humanPlayer.doorCards.map((card) => (
                            <AnimatedCard
                              key={`${card.design}-${card.value}`}
                              card={card}
                              width={cardWidth}
                              style={placeholderCardStyle}
                            />
                          ))
                        : !humanPlayer.folded &&
                          Array.from({ length: 4 }).map((_, i) => <AnimatedCardBack key={i} width={cardWidth} />)}
                    </div>
                  </div>
                  <div>
                    {/* Hole cards */}
                    <div className="text-ds-text-muted text-xs mb-0.5">{t('holeCards')}</div>
                    <div
                      className="flex flex-wrap gap-1.5"
                      {...(gameKey === 'chicago' ? { 'data-tutorial': 'chicago-hole-cards' } : {})}
                    >
                      {humanPlayer.holeCards?.length
                        ? humanPlayer.holeCards.map((card) => (
                            <AnimatedCard
                              key={`${card.design}-${card.value}`}
                              card={card}
                              width={cardWidth}
                              style={placeholderCardStyle}
                            />
                          ))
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
