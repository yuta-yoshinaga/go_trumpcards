import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { boliviaApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardNavShortcutsPanel } from '../components/CardNavShortcutsPanel';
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
import { MobileHandGrid } from '../components/MobileHandGrid';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { CPU_DIFFICULTY_OPTIONS, POINT_LIMIT_OPTIONS, useBoliviaGame } from '../hooks/useBoliviaGame';
import { useCardDimensions, useIsMobile } from '../hooks/useCardDimensions';
import { useCardKeyboardNav } from '../hooks/useCardKeyboardNav';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { badgeInfoColors } from '../styles/badgeStyles';
import { btnOutline, btnPrimary, btnSuccess } from '../styles/buttonStyles';
import { focusRingCard, selectedCardStyle } from '../styles/cardStyles';
import { lgCardAreaConstraint, lgTwoColGrid } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { BoliviaResponse, Card } from '../types/card';
import { BOLIVIA_MELD_KIND } from '../types/games/bolivia';
import { BoliviaPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { canastaFamilySelectionPoints } from '../utils/canastaFamilyScore';
import { cardAlt } from '../utils/cardAlt';
import { BOLIVIA_HELP, parseBoliviaCommand } from '../utils/cli/commands/boliviaCommands';
import { formatBoliviaState } from '../utils/cli/formatters/boliviaFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { playerName } from '../utils/playerUtils';
import { hintCheckboxItem } from '../utils/settingsItems';

/**
 * Cards required to complete a canasta (7-card set) or bolivia (7-card sequence).
 * Matches the Go domain rule (`BoliviaMeld.IsCanasta`/`IsBolivia`: `len(Cards) >= 7`).
 */
const BOLIVIA_CANASTA_SIZE = 7;

const BOLIVIA_PHASE_KEYS: Readonly<Record<number, string>> = {
  [BoliviaPhase.DRAW]: 'draw',
  [BoliviaPhase.MELD]: 'meld',
  [BoliviaPhase.DISCARD]: 'discard',
  [BoliviaPhase.ROUND_END]: 'roundEnd',
  [BoliviaPhase.GAME_END]: 'gameEnd',
};

/** Bolivia tutorial step definitions. */
const SA_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="sa-draw-area"]', messageKey: 'tutorial.drawArea', placement: 'top', advanceOn: 'next' },
  {
    target: '[data-tutorial="sa-player-hand"]',
    messageKey: 'tutorial.playerHand',
    placement: 'top',
    advanceOn: 'next',
  },
  { target: '[data-tutorial="sa-meld-area"]', messageKey: 'tutorial.meldArea', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="sa-actions"]', messageKey: 'tutorial.actionButtons', placement: 'top', advanceOn: 'next' },
];

/** Bolivia game page. */
export const BoliviaPage = withTutorial(BoliviaPageContent, 'bolivia', SA_TUTORIAL_STEPS);
/** Inner content of the Bolivia page. */
function BoliviaPageContent() {
  const isMobile = useIsMobile();
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('bolivia');
  const {
    state,
    loading,
    error,
    retry,
    gameExec,
    boliviaConfig,
    handleConfigChange,
    selectedCardIndices,
    meldGroups,
    toggleCard,
    clearSelection,
    handleDrawStock,
    handleDrawDiscard,
    handleMeldSelected,
    handleAddMeldGroup,
    handleRemoveMeldGroup,
    handleSkipMeld,
    handleDiscard,
    handleGoOut,
    handleNextRound,
  } = useBoliviaGame();

  const { cardWidth } = useCardDimensions();
  const boardCardWidth = isMobile ? 36 : cardWidth;
  const phaseNames = usePhaseNames('bolivia', BOLIVIA_PHASE_KEYS);
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('bolivia', state);

  const messageBox = (
    <GameMessageBox message={state?.message} messageCode={state?.messageCode} messageParams={state?.messageParams} />
  );

  const humanPlayer = state?.players.find((p) => p.isHuman);
  const humanCardCount = humanPlayer?.cards?.length ?? 0;
  const groupedIndices = new Set(meldGroups.flat());
  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('bolivia');
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof boliviaApi.exec> => [
      'reset',
      undefined,
      {
        cpuDifficulty: boliviaConfig.cpuDifficulty,
        pointLimit: boliviaConfig.pointLimit,
      },
    ],
    [boliviaConfig.cpuDifficulty, boliviaConfig.pointLimit],
  );
  const cliConfig: CliGameConfig<BoliviaResponse, Parameters<typeof boliviaApi.exec>> = useMemo(
    () => ({
      gameName: 'bolivia',
      parseCommand: parseBoliviaCommand,
      formatResponse: formatBoliviaState,
      helpText: BOLIVIA_HELP,
      localCommand: hintLocalCommand(frontendHint),
      resetArgs,
    }),
    [frontendHint, resetArgs],
  );
  const { handleCommand } = useCliGame(gameExec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const isDrawPhase = state?.phase === BoliviaPhase.DRAW;
  const isMeldPhase = state?.phase === BoliviaPhase.MELD;
  const isDiscardPhase = state?.phase === BoliviaPhase.DISCARD;
  const isRoundEnd = state?.phase === BoliviaPhase.ROUND_END;
  const isGameEnd = state?.phase === BoliviaPhase.GAME_END || !!state?.gameEndFlag;

  const drawDiscardReason = useMemo(() => {
    if (!state || !isDrawPhase || !humanPlayer) return '';
    const n = selectedCardIndices.length;
    if (n > 2) return t('drawDiscardReason.tooMany');
    if (n === 2) {
      const discardTop = state.discardTop;
      if (!discardTop) return t('drawDiscardReason.noTop');
      if (
        discardTop.design === 'JOKER' ||
        discardTop.value === 2 ||
        (discardTop.value === 3 && (discardTop.design === 'SPADE' || discardTop.design === 'CLOVER'))
      ) {
        return t('drawDiscardReason.unusableTop');
      }
      const selectedCards = selectedCardIndices.map((idx) => humanPlayer.cards[idx]);
      if (selectedCards.some((card) => card.design === 'JOKER' || card.value === 2)) {
        return t(state.isFrozen ? 'drawDiscardReason.frozenWild' : 'drawDiscardReason.wild');
      }
      if (selectedCards.some((card) => card.value !== discardTop.value)) {
        return t('drawDiscardReason.rankMismatch');
      }
      return t('drawDiscardReason.validPair');
    }
    // Frozen takes priority while the player is still picking — the wildcard restriction
    // is the load-bearing rule players forget; surface it whether they've picked 0 or 1 cards.
    if (state.isFrozen) return t('drawDiscardReason.frozen');
    if (n === 1) return t('drawDiscardReason.selectOneMore');
    return t('drawDiscardReason.selectTwo');
  }, [isDrawPhase, selectedCardIndices, humanPlayer, state, t]);
  const canTakeDiscard = drawDiscardReason === t('drawDiscardReason.validPair');

  // Meld phase: surface the initial-meld minimum (by team score band) and the
  // selected cards' running point total so the player can tell if they qualify.
  const meldPointInfo = useMemo(() => {
    if (!isMeldPhase || !humanPlayer) return null;
    const selectedCards = [...meldGroups.flat(), ...selectedCardIndices]
      .map((i) => humanPlayer.cards[i])
      .filter((c): c is Card => Boolean(c));
    const selectedPoints = canastaFamilySelectionPoints(selectedCards);
    const needInitial = !humanPlayer.hasInitMeld;
    const minMeld = state.minMeld;
    return { selectedPoints, needInitial, minMeld, below: needInitial && selectedPoints < minMeld };
  }, [isMeldPhase, humanPlayer, meldGroups, selectedCardIndices, state?.minMeld]);

  const handleManualReset = useCallback(() => {
    hideActionLog();
    void gameExec(...resetArgs());
  }, [gameExec, hideActionLog, resetArgs]);
  const isHumanTurn =
    (isDrawPhase || isMeldPhase || isDiscardPhase) && state?.players[state.currentPlayerIdx]?.isHuman === true;

  const kbdConfirmAction = useCallback(() => {
    if (isDiscardPhase) handleDiscard();
    else if (isMeldPhase) handleMeldSelected();
  }, [isDiscardPhase, isMeldPhase, handleDiscard, handleMeldSelected]);

  useCardKeyboardNav({
    cardCount: humanCardCount,
    onToggle: (idx) => {
      if (!groupedIndices.has(idx)) toggleCard(idx);
    },
    onConfirm: kbdConfirmAction,
    onClear: clearSelection,
    enabled: !!isHumanTurn && !loading,
  });

  // Announce freeze/thaw transitions: freezing changes the draw rules (you now
  // need two matching cards to take the discard pile), so it must reach SR users
  // beyond the colour/badge cue.
  const [frozenMsg, setFrozenMsg] = useState('');
  const prevFrozenRef = useRef<boolean | null>(null);
  useEffect(() => {
    const frozen = state?.isFrozen;
    if (frozen == null) return;
    const prev = prevFrozenRef.current;
    prevFrozenRef.current = frozen;
    if (prev != null && prev !== frozen) {
      setFrozenMsg(frozen ? t('frozenAnnounceOn') : t('frozenAnnounceOff'));
      const id = setTimeout(() => setFrozenMsg(''), 3000);
      return () => clearTimeout(id);
    }
  }, [state?.isFrozen, t]);

  if (!state) {
    return (
      <GameSkeleton
        gameKey="bolivia"
        layout={{ kind: 'trick-taking', opponents: 3, centerCard: true, trickArea: true, footerHandSize: 13 }}
      />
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
              value: boliviaConfig.cpuDifficulty,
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
              value: boliviaConfig.pointLimit,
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
      title={tc('nav.bolivia')}
      gameThemeBg={gameTheme.bolivia.bg}
      phaseName={phaseNames[state.phase]}
      isHumanTurn={isHumanTurn}
      gamePath="/bolivia"
      gameEndFlag={isGameEnd}
      winShow={isGameEnd && state.winnerIdx >= 0 && state.players.some((p) => p.isHuman && p.team === state.winnerIdx)}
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

          <div
            className={`flex-1 overflow-y-auto pt-2 sm:pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`}
            data-testid="sa-play-area"
          >
            <div className="flex flex-wrap justify-center text-ds-text-primary text-center mb-1 sm:mb-2">
              <span className="mr-4">{t('round', { n: state.roundNumber })}</span>
              <span>
                {t('drawPile', { count: state.drawPileCount })} / {t('discardPile', { count: state.discardPileCount })}
              </span>
              {state.isFrozen && (
                <span className="ml-2 shrink-0 whitespace-nowrap text-ds-info font-bold">[{t('frozen')}]</span>
              )}
              {/* Self-contained live region announcing freeze/thaw transitions. */}
              <span className="sr-only" role="status" aria-live="polite" data-testid="sa-frozen-announce">
                {frozenMsg}
              </span>
            </div>
            <div className="text-ds-text-muted text-center mb-1 sm:mb-2 text-sm" data-testid="sa-team-scores">
              {t('teamScores', {
                a: t(humanPlayer?.team === 0 ? 'teamScoreSelf' : 'teamScoreOpponent', {
                  team: t('teamLabel', { n: 0 }),
                  score: state.teamScores[0] ?? 0,
                }),
                b: t(humanPlayer?.team === 1 ? 'teamScoreSelf' : 'teamScoreOpponent', {
                  team: t('teamLabel', { n: 1 }),
                  score: state.teamScores[1] ?? 0,
                }),
              })}
            </div>

            {/* **上がりの条件を書いておく。** カナスタ 2 個では上がれず、
                最低 1 本のエスカレラが要る ── それが画面のどこにも無いと、
                揃えたのに「上がる」が押せない理由が分からない。 */}
            <details className="text-ds-text-muted text-center mb-2 text-xs" data-testid="bo-goout-rule">
              <summary className="cursor-pointer select-none">{t('rules')}</summary>
              <div className="mt-1">{t('goOutRule')}</div>
            </details>

            <div className={lgTwoColGrid}>
              {/* Left: game play area */}
              <div>
                {/* Discard pile top */}
                {state.discardTop && (
                  <div
                    className={`my-2 sm:my-3 p-3 rounded flex items-center gap-3 relative ${
                      state.isFrozen ? `${badgeInfoColors} ring-2 ring-ds-info` : 'bg-black/40'
                    }`}
                    data-tutorial="sa-draw-area"
                    data-testid="sa-discard-pile"
                  >
                    <AnimatedCard card={state.discardTop} width={boardCardWidth} />
                    <div className="text-ds-text-muted text-sm">{t('discardTop')}</div>
                    {state.isFrozen && (
                      <span
                        className="absolute top-1 right-2 text-ds-info text-xs font-bold"
                        data-testid="sa-frozen-badge"
                        role="img"
                        aria-label={t('frozenIndicator')}
                      >
                        {t('frozenIndicator')}
                      </span>
                    )}
                  </div>
                )}

                {/* Player melds */}
                <CpuAccordion playerCount={state.players.filter((p) => !p.isHuman).length} dataTutorial="sa-meld-area">
                  {state.players.map((p, pi) => {
                    if (p.melds.length === 0 && p.red3s.length === 0) return null;
                    const teamMelded = state.players.some((tp) => tp.team === p.team && tp.hasInitMeld);
                    return (
                      <div key={pi} className="my-2 p-2 rounded bg-black/30">
                        <div className="text-ds-text-muted text-sm mb-1">
                          {playerName(p.id, p.isHuman)} ({t('teamLabel', { n: p.team })}) - {t('melds')}
                          {p.hasCanasta && (
                            <span className="ml-2 text-ds-warning" title={t('tag.canasta')}>
                              ★
                            </span>
                          )}
                          {/* **エスカレラの印を落とさない。** 上がりを止めているのは
                            こちらで、ボリビアは点が重いだけ。 */}
                          {p.hasEscalera && (
                            <span
                              className="ml-1 text-ds-success"
                              title={t('tag.escalera')}
                              data-testid={`bo-tag-escalera-${p.id}`}
                            >
                              ◆
                            </span>
                          )}
                          {p.hasBolivia && (
                            <span
                              className="ml-1 text-ds-accent"
                              title={t('tag.bolivia')}
                              data-testid={`bo-tag-bolivia-${p.id}`}
                            >
                              ▲
                            </span>
                          )}
                        </div>
                        {p.melds.map((m, mi) => {
                          // Progress toward the 7-card canasta (set) / bolivia (sequence)
                          // milestone, derived purely from `cards.length` and `kind`.
                          const remaining = BOLIVIA_CANASTA_SIZE - m.cards.length;
                          // **メルドは 3 種類。** 2 分岐のままだと、ワイルドだけの
                          // メルド (kind 2) が「カナスタ」と表示されてしまう。
                          const meldWord =
                            m.kind === BOLIVIA_MELD_KIND.ESCALERA
                              ? 'escalera'
                              : m.kind === BOLIVIA_MELD_KIND.WILD
                                ? 'bolivia'
                                : 'canasta';
                          const complete = remaining <= 0;
                          return (
                            <div key={mi} className="flex flex-nowrap gap-1 mb-1 overflow-x-auto sm:overflow-visible">
                              <span className="text-xs text-ds-text-muted self-center mr-1">
                                {m.kind === 1
                                  ? t('sequence')
                                  : m.kind === BOLIVIA_MELD_KIND.WILD
                                    ? t(m.isBolivia ? 'boliviaMeld' : 'wildMeld')
                                    : m.isCanasta
                                      ? m.isNatural
                                        ? t('naturalCanasta')
                                        : t('mixedCanasta')
                                      : `(${m.cards.length})`}
                              </span>
                              <span
                                data-testid={`sa-meld-progress-${pi}-${mi}`}
                                className={`text-xs self-center mr-1 ${
                                  complete ? 'text-ds-success font-bold motion-safe:animate-pulse' : 'text-ds-info'
                                }`}
                              >
                                {complete
                                  ? t(`meldProgress.${meldWord}Complete`)
                                  : t(`meldProgress.to_${meldWord}`, { n: remaining })}
                              </span>
                              {m.cards.map((card, ci) => (
                                <span key={`meld-${pi}-${mi}-${ci}`} className={ci > 0 ? '-ml-[22px] sm:ml-0' : ''}>
                                  <AnimatedCard card={card} width={isMobile ? 36 : cardWidth * 0.6} />
                                </span>
                              ))}
                            </div>
                          );
                        })}
                        {p.red3s.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            <span
                              className={`text-xs self-center mr-1 ${!teamMelded ? 'text-ds-warning font-semibold' : 'text-ds-error-text'}`}
                            >
                              {t('red3s')}
                            </span>
                            {!teamMelded && (
                              <span
                                data-testid={`bo-red3-warning-${p.id}`}
                                className="text-xs text-ds-warning self-center mr-1"
                                title={t('red3PenaltyWarning')}
                              >
                                ({t('red3PenaltyWarning')})
                              </span>
                            )}
                            {p.red3s.map((card, ri) => (
                              <AnimatedCard
                                key={`red3-${pi}-${ri}`}
                                card={card}
                                width={isMobile ? 36 : cardWidth * 0.6}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </CpuAccordion>
              </div>

              {/* Right: info sidebar */}
              <div>
                {/* Score table */}
                <details
                  className="my-3 p-2 rounded bg-black/30"
                  data-testid="bo-score-table"
                  open={!isMobile || undefined}
                >
                  <summary className="cursor-pointer select-none text-ds-text-muted text-sm">
                    {tc('button.score')}
                  </summary>
                  <table className="w-full text-sm text-ds-text-muted">
                    <thead>
                      <tr>
                        <th scope="col" className="text-left">
                          {tc('label.player')}
                        </th>
                        <th scope="col">{t('score.team')}</th>
                        <th scope="col">{t('score.round')}</th>
                        <th scope="col">{t('score.cumulative')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.players.map((p) => (
                        <tr key={p.id} className={p.isHuman ? 'text-ds-accent' : ''}>
                          <th scope="row" className="text-left font-normal">
                            {playerName(p.id, p.isHuman)}
                          </th>
                          <td className="text-center">{p.team}</td>
                          <td className="text-center">{p.roundScore}</td>
                          <td className="text-center">{p.cumulativeScore}</td>
                        </tr>
                      ))}
                      {(isRoundEnd || isGameEnd) &&
                        state.players
                          .filter((p, i, players) => players.findIndex((candidate) => candidate.team === p.team) === i)
                          .map((p) => (
                            <tr key={`breakdown-${p.team}`} data-testid={`bo-score-breakdown-${p.team}`}>
                              <td colSpan={4} className="py-1 pl-2">
                                <div className="mb-1 font-semibold">
                                  {t('teamLabel', { n: p.team })}
                                  {state.players.some((member) => member.team === p.team && member.isHuman) &&
                                    ` (${t('yourTeam')})`}
                                </div>
                                <div className="grid grid-cols-2 gap-x-2 text-xs sm:grid-cols-3">
                                  {(
                                    [
                                      'cardPoints',
                                      'naturalCanastaBonus',
                                      'mixedCanastaBonus',
                                      'escaleraBonus',
                                      'boliviaBonus',
                                      'red3Bonus',
                                      'red3Penalty',
                                      'goOutBonus',
                                      'handPenalty',
                                    ] as const
                                  ).map((key) => {
                                    const value = p.scoreBreakdown[key];
                                    return (
                                      <span key={key} className="flex justify-between gap-2">
                                        <span>{t(`scoreBreakdown.${key}`)}</span>
                                        <span>
                                          {key === 'red3Penalty' || key === 'handPenalty'
                                            ? value === 0
                                              ? 0
                                              : `−${value}`
                                            : value}
                                        </span>
                                      </span>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </details>

                {/* CPU hands (shown at round/game end) */}
                {(isRoundEnd || isGameEnd) &&
                  state.players
                    .filter((p) => !p.isHuman)
                    .map((p) => (
                      <div key={p.id} className="mb-2 p-2 rounded bg-black/30">
                        <div className="text-ds-text-muted text-sm">
                          {playerName(p.id, p.isHuman)}: {t('cards', { count: p.cardCount })}
                        </div>
                        {p.cards.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {p.cards.map((card, idx) => (
                              <AnimatedCard
                                key={`cpu-${card.design}-${card.value}-${idx}`}
                                card={card}
                                width={cardWidth * 0.7}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
              </div>
            </div>

            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            {isMobile && messageBox}

            <ActionLogSection
              isEndPhase={isGameEnd}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
            <ErrorAlert message={error} onRetry={retry} />
            <GameResetButton
              isGameEnd={isGameEnd}
              onReset={handleManualReset}
              requestConfirm={requestConfirm}
              loading={loading}
            />
            <CardNavShortcutsPanel data-testid="bolivia-kbd-shortcuts" />
          </div>

          <GameFooter
            message={isMobile ? undefined : messageBox}
            className={`${gameTheme.bolivia.footer} px-4 py-2.5`}
            actions={
              <div className="flex gap-2 items-center flex-wrap" data-tutorial="sa-actions">
                {isDrawPhase && isHumanTurn && (
                  <div className="flex gap-2 flex-col">
                    <div className="flex gap-2">
                      <button type="button" className={btnPrimary} onClick={handleDrawStock} disabled={loading}>
                        {t('drawStockButton')}
                      </button>
                      <button
                        type="button"
                        className={`${btnPrimary} aria-disabled:opacity-50 aria-disabled:cursor-not-allowed`}
                        onClick={() => {
                          if (loading || !canTakeDiscard) return;
                          handleDrawDiscard();
                        }}
                        aria-disabled={loading || !canTakeDiscard}
                        title={drawDiscardReason || undefined}
                        aria-describedby={drawDiscardReason ? 'sa-draw-discard-reason' : undefined}
                      >
                        {t('drawDiscardButton')}
                      </button>
                    </div>
                    <div id="sa-draw-discard-reason" data-testid="sa-draw-discard-reason">
                      {drawDiscardReason && <span className="text-xs text-ds-text-muted">{drawDiscardReason}</span>}
                    </div>
                  </div>
                )}
                {isMeldPhase && isHumanTurn && (
                  <>
                    {meldGroups.length > 0 && (
                      <div className="w-full flex flex-wrap gap-2" data-testid="sa-meld-groups">
                        {meldGroups.map((group, index) => (
                          <button
                            key={index}
                            type="button"
                            className={btnOutline}
                            onClick={() => handleRemoveMeldGroup(index)}
                            disabled={loading}
                            aria-label={t('removeMeldGroup', { n: index + 1, count: group.length })}
                          >
                            {t('meldGroup', { n: index + 1, count: group.length })} ×
                          </button>
                        ))}
                      </div>
                    )}
                    {meldPointInfo && (
                      <div
                        id="sa-meld-points"
                        data-testid="sa-meld-points"
                        className={`w-full text-xs ${meldPointInfo.below ? 'text-ds-warning' : 'text-ds-text-muted'}`}
                      >
                        {meldPointInfo.needInitial
                          ? t('meldPoints.initial', {
                              min: meldPointInfo.minMeld,
                              points: meldPointInfo.selectedPoints,
                            })
                          : t('meldPoints.selected', { points: meldPointInfo.selectedPoints })}
                      </div>
                    )}
                    <button
                      type="button"
                      className={btnPrimary}
                      onClick={handleMeldSelected}
                      disabled={
                        loading ||
                        (meldGroups.length === 0 && selectedCardIndices.length < 3) ||
                        (selectedCardIndices.length > 0 && selectedCardIndices.length < 3)
                      }
                      aria-describedby={meldPointInfo?.below ? 'sa-meld-points' : undefined}
                    >
                      {t('meldButton')}
                    </button>
                    <button
                      type="button"
                      className={btnOutline}
                      onClick={handleAddMeldGroup}
                      disabled={loading || selectedCardIndices.length < 3}
                    >
                      {t('addMeldGroupButton')}
                    </button>
                    <button type="button" className={btnOutline} onClick={handleSkipMeld} disabled={loading}>
                      {t('skipMeldButton')}
                    </button>
                  </>
                )}
                {isDiscardPhase && isHumanTurn && (
                  <>
                    <button
                      type="button"
                      className={btnPrimary}
                      onClick={handleDiscard}
                      disabled={loading || selectedCardIndices.length !== 1}
                    >
                      {t('discardButton')}
                    </button>
                    <button
                      type="button"
                      className={btnSuccess}
                      onClick={handleGoOut}
                      disabled={loading || !state.canGoOut}
                    >
                      {t('goOutButton')}
                    </button>
                    {!state.canGoOut && <p className="text-ds-text-muted text-xs">{t('goOutRule')}</p>}
                  </>
                )}
                {isRoundEnd && (
                  <button type="button" className={btnSuccess} onClick={handleNextRound} disabled={loading}>
                    {t('nextRound')}
                  </button>
                )}
              </div>
            }
          >
            {humanPlayer &&
              (isMobile ? (
                <MobileHandGrid
                  cards={humanPlayer.cards}
                  selectedIndices={selectedCardIndices}
                  onToggle={(idx) => {
                    if (!groupedIndices.has(idx)) toggleCard(idx);
                  }}
                  cardWidth={cardWidth}
                  dataTutorial="sa-player-hand"
                  validIndices={humanPlayer.cards.map((_, idx) => idx).filter((idx) => !groupedIndices.has(idx))}
                  cardStatusFor={(idx) =>
                    groupedIndices.has(idx)
                      ? t('inMeldGroup', { n: meldGroups.findIndex((group) => group.includes(idx)) + 1 })
                      : undefined
                  }
                  stackRows
                />
              ) : (
                <div className="flex flex-wrap gap-1 mb-2" data-tutorial="sa-player-hand">
                  {humanPlayer.cards.map((card, idx) => (
                    <button
                      type="button"
                      key={`${card.design}-${card.value}-${idx}`}
                      onClick={() => {
                        if (!groupedIndices.has(idx)) toggleCard(idx);
                      }}
                      aria-label={
                        groupedIndices.has(idx)
                          ? `${cardAlt(card)} (${t('inMeldGroup', { n: meldGroups.findIndex((group) => group.includes(idx)) + 1 })})`
                          : cardAlt(card)
                      }
                      aria-pressed={selectedCardIndices.includes(idx)}
                      aria-disabled={groupedIndices.has(idx) || undefined}
                      className={`transition-transform aria-disabled:opacity-50 aria-disabled:cursor-not-allowed ${focusRingCard}`}
                      style={{
                        background: 'none',
                        padding: 0,
                        borderRadius: 8,
                        ...selectedCardStyle(selectedCardIndices.includes(idx)),
                        boxSizing: 'border-box',
                      }}
                    >
                      <AnimatedCard card={card} width={cardWidth} />
                    </button>
                  ))}
                </div>
              ))}
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
