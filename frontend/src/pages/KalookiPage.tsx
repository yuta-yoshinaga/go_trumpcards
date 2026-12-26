import { useCallback, useMemo, useState } from 'react';
import { kalookiApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardFan } from '../components/CardFan';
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
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { isRejectedAction, useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { badgeSuccessColors } from '../styles/badgeStyles';
import { btnDanger, btnOutline, btnPrimary, focusRingWhite } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, KalookiResponse } from '../types/card';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { KALOOKI_HELP, parseKalookiCommand } from '../utils/cli/commands/kalookiCommands';
import { formatKalookiState } from '../utils/cli/formatters/kalookiFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { kalookiMeldValue, kalookiOpeningPoints } from '../utils/kalookiScore';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Phase identifiers for Kalooki (sync: internal/domain/Kalooki.go). */
const KALOOKI_PHASE = {
  DRAW: 0,
  MELD: 1,
  ROUND_END: 2,
  GAME_END: 3,
} as const;

const KALOOKI_PHASE_KEYS: Readonly<Record<number, string>> = {
  [KALOOKI_PHASE.DRAW]: 'draw',
  [KALOOKI_PHASE.MELD]: 'meld',
  [KALOOKI_PHASE.ROUND_END]: 'roundEnd',
  [KALOOKI_PHASE.GAME_END]: 'gameEnd',
};

/** CPU difficulty options for the settings panel. */
const CPU_DIFFICULTY_OPTIONS = [
  { value: 0, label: 'easy' },
  { value: 1, label: 'normal' },
  { value: 2, label: 'hard' },
] as const;

/** Available player counts (1 human + N-1 CPUs). */
const PLAYER_COUNT_OPTIONS = [2, 3, 4] as const;

/** Available opening-threshold options (minimum points for the first meld). */
const OPENING_THRESHOLD_OPTIONS = [31, 41, 51, 61] as const;

/** Kalooki tutorial step definitions. */
const KALOOKI_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="kalooki-table"]',
    messageKey: 'tutorial.table',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="kalooki-hand"]',
    messageKey: 'tutorial.hand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="kalooki-actions"]',
    messageKey: 'tutorial.actions',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Kalooki game page. */
export const KalookiPage = withTutorial(KalookiPageContent, 'kalooki', KALOOKI_TUTORIAL_STEPS);

/** Local, editable configuration for the settings panel. */
interface KalookiLocalConfig {
  cpuDifficulty: number;
  playerCount: number;
  openingThreshold: number;
}

/** Inner content of the Kalooki page, wrapped by TutorialProvider. */
function KalookiPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('kalooki');
  const { cardWidth } = useCardDimensions();
  const [config, setConfig] = useState<KalookiLocalConfig>({
    cpuDifficulty: 1,
    playerCount: 3,
    openingThreshold: 51,
  });

  // Selected card indices in the human's hand (multi-select).
  const [selectedCards, setSelectedCards] = useState<number[]>([]);
  // Meld groups being assembled (one card-index group per meld).
  const [meldGroups, setMeldGroups] = useState<number[][]>([]);

  // Layoff target: { playerIdx, meldIdx }.
  const [layoffTarget, setLayoffTarget] = useState<{ playerIdx: number; meldIdx: number } | null>(null);

  const clearSelection = useCallback(() => {
    setSelectedCards([]);
    setMeldGroups([]);
    setLayoffTarget(null);
  }, []);

  const handleApiSuccess = useCallback(
    (res: KalookiResponse, args: Parameters<typeof kalookiApi.exec>) => {
      if (args[0] !== 'meld') return;
      if (!isRejectedAction(res)) clearSelection();
    },
    [clearSelection],
  );
  const { state, loading, error, exec: execApi, retry } = useGameApi(kalookiApi.exec, { onSuccess: handleApiSuccess });

  useMountReset(execApi);
  const phaseNames = usePhaseNames('kalooki', KALOOKI_PHASE_KEYS);

  const humanIdx = 0;
  const humanPlayer = state?.players[humanIdx];

  // **ジョーカーはメルド点を 1.5 倍にするワイルド札** (kalookiMeldValue) なのに、
  // 手札では通常札と見分けが付かなかった (#5666)。同種の概念を持つ ThreeThirteen
  // は wildBadge を出している。aria-label は cardAlt が既に「ジョーカー」と読む。
  const jokerBadge = (card: Card) =>
    card.design === 'JOKER' ? (
      <span
        aria-hidden="true"
        className="absolute top-0.5 right-0.5 px-1 rounded bg-ds-accent text-ds-text-on-accent text-[8px] font-extrabold tracking-wider shadow-md pointer-events-none"
        data-testid="kalooki-joker-badge"
      >
        {t('jokerBadge')}
      </span>
    ) : null;
  // Points the staged groups are worth toward the opening requirement. Hand and
  // Foot shows the same readout; Kalooki only stated the target (#4839).
  const openingPoints = useMemo(
    () =>
      kalookiOpeningPoints(
        meldGroups.map((g) => g.map((i) => humanPlayer?.cards[i]).filter((card): card is Card => card !== undefined)),
      ),
    [meldGroups, humanPlayer],
  );
  const isHumanTurn = state?.currentPlayerIdx === humanIdx && !state?.gameEndFlag;
  const isDrawPhase = isHumanTurn && state?.phase === KALOOKI_PHASE.DRAW;
  const isMeldPhase = isHumanTurn && state?.phase === KALOOKI_PHASE.MELD;
  const isRoundEnd = state?.phase === KALOOKI_PHASE.ROUND_END;
  const isGameEnd = !!state?.gameEndFlag;
  const roundWinner = isRoundEnd && state.roundWinnerIdx >= 0 ? state.players[state.roundWinnerIdx] : undefined;

  // CLI mode wiring (mirrors ConquianPage).
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('kalooki');

  // **フックは早期 return より上。**`if (!state)` の下に置くと、初回レンダー
  // だけフック数が変わってページが骨組みのまま固まる (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('kalooki', state);
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof kalookiApi.exec> => [
      'reset',
      {
        config: {
          cpuDifficulty: config.cpuDifficulty,
          playerCount: config.playerCount,
          openingThreshold: config.openingThreshold,
        },
      },
    ],
    [config.cpuDifficulty, config.playerCount, config.openingThreshold],
  );
  const cliConfig: CliGameConfig<KalookiResponse, Parameters<typeof kalookiApi.exec>> = useMemo(
    () => ({
      gameName: 'kalooki',
      parseCommand: parseKalookiCommand,
      formatResponse: formatKalookiState,
      helpText: KALOOKI_HELP,
      localCommand: hintLocalCommand(frontendHint),
      resetArgs,
    }),
    [frontendHint, resetArgs],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  // Human-readable label for the currently selected layoff target meld, if any.
  const layoffTargetPlayer = layoffTarget ? state?.players.find((p) => p.id === layoffTarget.playerIdx) : undefined;
  const layoffTargetLabel = layoffTargetPlayer
    ? layoffTargetPlayer.isHuman
      ? tc('player.you')
      : tc('player.cpu', { id: layoffTargetPlayer.id })
    : null;

  const toggleCard = useCallback((idx: number) => {
    setSelectedCards((prev) => (prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]));
  }, []);

  const handleConfigChange = useCallback((key: keyof KalookiLocalConfig, value: string) => {
    setConfig((prev) => ({ ...prev, [key]: Number(value) }));
  }, []);

  const handleDrawStock = useCallback(() => {
    void execApi('drawstock');
    clearSelection();
  }, [execApi, clearSelection]);

  const handleDrawDiscard = useCallback(() => {
    void execApi('drawdiscard');
    clearSelection();
  }, [execApi, clearSelection]);

  const handleDiscard = useCallback(() => {
    if (selectedCards.length !== 1) return;
    void execApi('discard', { cardIndex: selectedCards[0] });
    clearSelection();
  }, [execApi, selectedCards, clearSelection]);

  const handleAddGroup = useCallback(() => {
    if (selectedCards.length < 3) return;
    setMeldGroups((prev) => [...prev, [...selectedCards]]);
    setSelectedCards([]);
  }, [selectedCards]);

  const handleRemoveGroup = useCallback((groupIdx: number) => {
    setMeldGroups((prev) => prev.filter((_, i) => i !== groupIdx));
  }, []);

  const handleMeld = useCallback(() => {
    if (meldGroups.length === 0) return;
    void execApi('meld', { meldGroups });
  }, [execApi, meldGroups]);

  const handleLayoff = useCallback(() => {
    if (selectedCards.length !== 1 || !layoffTarget) return;
    void execApi('layoff', {
      targetPlayerIdx: layoffTarget.playerIdx,
      meldIdx: layoffTarget.meldIdx,
      cardIndex: selectedCards[0],
    });
    clearSelection();
  }, [execApi, selectedCards, layoffTarget, clearSelection]);

  const handleNextRound = useCallback(() => {
    void execApi('nextround');
    clearSelection();
  }, [execApi, clearSelection]);

  const handleReset = useCallback(() => {
    hideActionLog();
    void execApi(...resetArgs());
    clearSelection();
  }, [execApi, hideActionLog, clearSelection, resetArgs]);

  const phaseName = useMemo(() => {
    if (!state) return '';
    return phaseNames[state.phase] ?? '';
  }, [phaseNames, state]);

  if (!state) {
    return (
      <GameSkeleton gameKey="kalooki" layout={{ kind: 'card-grid', count: 13, cols: 'repeat(13, minmax(0, 1fr))' }} />
    );
  }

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
              value: config.cpuDifficulty,
              options: CPU_DIFFICULTY_OPTIONS.map((o) => ({ value: o.value, label: t(`settings.${o.label}`) })),
              onSelect: (v) => handleConfigChange('cpuDifficulty', v),
            },
            {
              type: 'select',
              id: 'playerCount',
              label: t('settings.playerCount'),
              value: config.playerCount,
              options: PLAYER_COUNT_OPTIONS.map((v) => ({ value: v, label: String(v) })),
              onSelect: (v) => handleConfigChange('playerCount', v),
            },
            {
              type: 'select',
              id: 'openingThreshold',
              label: t('settings.openingThreshold'),
              value: config.openingThreshold,
              options: OPENING_THRESHOLD_OPTIONS.map((v) => ({ value: v, label: String(v) })),
              onSelect: (v) => handleConfigChange('openingThreshold', v),
            },
            hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
          ],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.kalooki')}
      gameThemeBg={gameTheme.kalooki.bg}
      phaseName={phaseName}
      isHumanTurn={isHumanTurn}
      gamePath="/kalooki"
      gameEndFlag={isGameEnd}
      winShow={isGameEnd && state.winnerIdx === humanIdx}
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
          {error && <ErrorAlert message={error} onRetry={retry} />}

          {settingsPanel}

          {/* Scrollable state display: this page had no play area, so its
              content grew the document at 375x667 while the action row below
              stayed pinned and reachable. See issue #4373. */}
          <div className="flex-1 overflow-y-auto min-h-0">
            <section className="px-4 py-2 flex flex-wrap gap-3 items-center text-white" data-tutorial="kalooki-table">
              <span className="font-semibold">
                {t('openingLabel')}: {state.openingThreshold}
              </span>
              <span>
                {t('stockLabel')}: {state.drawPileCount}
              </span>
              {state.discardTop && (
                <span className="flex items-center gap-2">
                  {t('discardLabel')}:
                  <AnimatedCard card={state.discardTop} width={cardWidth} />
                </span>
              )}
            </section>

            {isRoundEnd && (
              <section className="px-4 py-2" aria-label={t('roundResult')}>
                <p className={`inline-block rounded px-3 py-2 font-semibold ${badgeSuccessColors}`}>
                  {roundWinner
                    ? t('roundWinner', {
                        player: roundWinner.isHuman ? tc('player.you') : tc('player.cpu', { id: roundWinner.id }),
                      })
                    : t('roundDraw')}
                </p>
              </section>
            )}

            {isMeldPhase && humanPlayer && !humanPlayer.hasOpened && (
              <section className="px-4 py-1 text-sm" data-testid="kalooki-opening-hint">
                <span className="text-ds-warning">{t('openingHint', { n: state.openingThreshold })}</span>{' '}
                {/* The joker bonus applies per meld, so the running total is not
                    the sum of the card values a player can add up by eye (#4839). */}
                <span
                  role="status"
                  aria-live="polite"
                  data-testid="kalooki-opening-progress"
                  className={`font-bold ${
                    openingPoints >= state.openingThreshold ? 'text-ds-success' : 'text-ds-text-muted'
                  }`}
                >
                  {t('openingProgress', { points: openingPoints, threshold: state.openingThreshold })}
                </span>
              </section>
            )}

            <section className="px-4 py-2 grid gap-2 md:grid-cols-3">
              {state.players.map((p) => (
                <div
                  key={p.id}
                  className={`p-3 rounded border ${
                    state.currentPlayerIdx === p.id ? 'border-ds-warning' : 'border-white/30'
                  } text-white text-sm bg-black/20`}
                >
                  <div className="flex justify-between font-semibold">
                    <span className="flex items-center gap-1">
                      {p.isHuman ? tc('player.you') : tc('player.cpu', { id: p.id })}
                      {p.hasOpened && (
                        <span
                          className={`px-1.5 rounded text-xs ${badgeSuccessColors}`}
                          data-testid={`kalooki-opened-${p.id}`}
                        >
                          {t('openedBadge')}
                        </span>
                      )}
                    </span>
                    <span>
                      {t('cards')}: {p.cardCount}
                    </span>
                  </div>
                  <div className="text-xs opacity-75">
                    {t('scoreLabel')}: {p.cumulativeScore} (+{p.roundScore})
                  </div>
                  {p.melds.length > 0 && (
                    <div className="mt-2">
                      {p.melds.map((m, mi) => {
                        const isLayoffTarget = layoffTarget?.playerIdx === p.id && layoffTarget?.meldIdx === mi;
                        const playerLabel = p.isHuman ? tc('player.you') : tc('player.cpu', { id: p.id });
                        // A meld is only a selectable layoff target once the human has opened.
                        const canLayoff = humanPlayer?.hasOpened === true;
                        return (
                          <button
                            type="button"
                            key={`${p.id}-${mi}`}
                            onClick={() => {
                              if (canLayoff) setLayoffTarget({ playerIdx: p.id, meldIdx: mi });
                            }}
                            aria-label={t('meldAria', { player: playerLabel, meld: mi + 1 })}
                            aria-pressed={canLayoff ? isLayoffTarget : undefined}
                            className={`flex flex-wrap gap-1 mb-1 px-1 rounded ${focusRingWhite} ${
                              isLayoffTarget ? 'ring-2 ring-ds-warning bg-ds-warning/20' : ''
                            }`}
                          >
                            {m.cards.map((c, ci) => (
                              <span key={`${p.id}-${mi}-${ci}`} className="relative inline-block">
                                <AnimatedCard card={c} width={cardWidth * 0.6} />
                                {jokerBadge(c)}
                              </span>
                            ))}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {/* Reveal CPU hands at round end / game end so the human can verify penalty scores. */}
                  {!p.isHuman && (isRoundEnd || isGameEnd) && p.cards.length > 0 && (
                    <div className="mt-2">
                      <div className="text-xs opacity-75 mb-1">{t('revealedHand')}</div>
                      <div className="flex flex-wrap gap-1" data-testid={`kalooki-reveal-${p.id}`}>
                        {p.cards.map((c, ci) => (
                          <AnimatedCard
                            key={`reveal-${p.id}-${c.design}-${c.value}-${ci}`}
                            card={c}
                            width={cardWidth * 0.6}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </section>

            {state.roundScoreHistory.length > 0 && (
              <section className="px-4 py-2" aria-label={t('scoreHistoryTitle')}>
                <h2 className="text-ds-text-primary text-sm font-semibold mb-2">{t('scoreHistoryTitle')}</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-ds-text-primary text-sm tabular-nums">
                    <thead>
                      <tr>
                        <th scope="col" className="text-left p-2">
                          {t('roundLabel')}
                        </th>
                        {state.players.map((p) => (
                          <th scope="col" key={p.id} className="text-right p-2">
                            {p.isHuman ? tc('player.you') : tc('player.cpu', { id: p.id })}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {state.roundScoreHistory.map((round, roundIdx) => (
                        <tr key={roundIdx} className="border-t border-ds-border">
                          <th scope="row" className="text-left p-2">
                            {roundIdx + 1}
                          </th>
                          {state.players.map((p) => (
                            <td key={p.id} className="text-right p-2">
                              {round.scores[p.id] ?? 0}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {humanPlayer && (
              <section className="px-4 py-2" data-tutorial="kalooki-hand">
                <div className="text-white text-sm mb-1">
                  {t('yourHand')} ({humanPlayer.cardCount})
                  {meldGroups.length > 0 && (
                    <span className="ml-2 opacity-75">
                      {t('groupsBuilt')}: {meldGroups.length}
                    </span>
                  )}
                </div>
                <CardFan itemWidth={cardWidth + 6}>
                  {humanPlayer.cards.map((c: Card, idx: number) => {
                    const isSelected = selectedCards.includes(idx);
                    const groupIdx = meldGroups.findIndex((g) => g.includes(idx));
                    const isInGroup = groupIdx >= 0;
                    const ariaLabel = isInGroup
                      ? t('cardInGroup', { card: cardAlt(c), group: groupIdx + 1 })
                      : isMeldPhase
                        ? t(isSelected ? 'selection.selected' : 'selection.unselected', { card: cardAlt(c) })
                        : cardAlt(c);
                    return (
                      <button
                        type="button"
                        key={`${idx}-${c.design}-${c.value}`}
                        onClick={() => toggleCard(idx)}
                        disabled={isInGroup}
                        aria-label={ariaLabel}
                        aria-pressed={isSelected}
                        data-testid={`kalooki-hand-${idx}`}
                        className={`${focusRingWhite} ${isSelected ? 'ring-2 ring-ds-warning' : ''} ${
                          isInGroup ? 'opacity-40' : ''
                        }`}
                      >
                        <span className="relative inline-block">
                          <AnimatedCard card={c} width={cardWidth} />
                          {jokerBadge(c)}
                        </span>
                      </button>
                    );
                  })}
                </CardFan>
              </section>
            )}

            {isMeldPhase && humanPlayer && meldGroups.length > 0 && (
              <section className="px-4 py-2" data-testid="kalooki-staged-groups">
                <div className="text-white text-sm mb-1">{t('stagedGroupsTitle')}</div>
                <div className="flex flex-col gap-2">
                  {meldGroups.map((group, gi) => (
                    <div
                      // Group order is stable within a staging session; index keys are safe here.
                      key={`staged-group-${gi}`}
                      data-testid={`kalooki-staged-group-${gi}`}
                      className="flex items-center gap-2 flex-wrap p-2 rounded border border-white/30 bg-black/20"
                    >
                      <span className="text-white text-xs font-semibold">{t('groupLabel', { n: gi + 1 })}</span>
                      {!humanPlayer.hasOpened && (
                        <span className="text-ds-warning text-xs font-semibold">
                          {t('groupOpeningPoints', {
                            points: kalookiMeldValue(
                              group
                                .map((cardIdx) => humanPlayer.cards[cardIdx])
                                .filter((card): card is Card => card !== undefined),
                            ),
                          })}
                        </span>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {group.map((cardIdx) => {
                          const c = humanPlayer.cards[cardIdx];
                          if (!c) return null;
                          return <AnimatedCard key={`staged-${gi}-${cardIdx}`} card={c} width={cardWidth * 0.6} />;
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveGroup(gi)}
                        aria-label={t('removeGroupAria', { n: gi + 1 })}
                        data-testid={`kalooki-remove-group-${gi}`}
                        className={`${btnDanger} ml-auto`}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

          <section className="px-4 py-2 flex flex-wrap gap-2" data-tutorial="kalooki-actions">
            {isDrawPhase && (
              <>
                <button type="button" onClick={handleDrawStock} className={btnPrimary}>
                  {t('drawStock')}
                </button>
                {state.discardTop && (
                  <button type="button" onClick={handleDrawDiscard} className={btnPrimary}>
                    {t('drawDiscard')}
                  </button>
                )}
              </>
            )}
            {isMeldPhase && (
              <>
                <button
                  type="button"
                  onClick={handleAddGroup}
                  disabled={selectedCards.length < 3}
                  className={btnOutline}
                >
                  {t('addGroup')}
                </button>
                <button
                  type="button"
                  onClick={handleMeld}
                  disabled={meldGroups.length === 0}
                  className={btnPrimary}
                  data-testid="kalooki-submit-meld"
                >
                  {t('meld')}
                </button>
                {humanPlayer?.hasOpened && (
                  <button
                    type="button"
                    onClick={handleLayoff}
                    disabled={selectedCards.length !== 1 || !layoffTarget}
                    className={btnOutline}
                  >
                    {t('layoff')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDiscard}
                  disabled={selectedCards.length !== 1}
                  className={btnDanger}
                >
                  {t('discard')}
                </button>
              </>
            )}
            {isRoundEnd && (
              <button type="button" onClick={handleNextRound} className={btnPrimary}>
                {t('nextRound')}
              </button>
            )}
          </section>

          <GameMessageBox message={state.message} messageCode={state.messageCode} messageParams={state.messageParams} />

          <ActionLogSection
            isEndPhase={isGameEnd || isRoundEnd}
            actionLog={actionLog}
            showActionLog={showActionLog}
            hideActionLog={hideActionLog}
          />

          <GameFooter className={`${gameTheme.kalooki.footer} px-4 py-2.5`}>
            <div className="flex gap-2 items-center flex-wrap">
              <GameResetButton
                isGameEnd={isGameEnd}
                onReset={handleReset}
                requestConfirm={requestConfirm}
                loading={loading}
              />
              {layoffTarget && layoffTargetLabel && (
                <span data-testid="kalooki-layoff-target" className="text-xs text-ds-warning font-medium">
                  {t('layoffTargetSummary', { player: layoffTargetLabel, meld: layoffTarget.meldIdx + 1 })}
                </span>
              )}
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}

/** Unwrapped variant for testing. */
export const KalookiPageBare = KalookiPageContent;

/** Default export for lazy loading via App.tsx routes. */
export default KalookiPage;

// Re-export KalookiResponse for convenience (used by tests).
export type { KalookiResponse };
