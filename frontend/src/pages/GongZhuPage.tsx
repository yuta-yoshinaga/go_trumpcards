import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { gongzhuApi } from '../api/gameApi';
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
import { GongZhuScoreBreakdownPanel } from '../components/GongZhuScoreBreakdownPanel';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { PlayerHandSection } from '../components/PlayerHandSection';
import { RoundScoreAnnouncement } from '../components/RoundScoreAnnouncement';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { TrickDisplay } from '../components/TrickDisplay';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCardKeyboardNav } from '../hooks/useCardKeyboardNav';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { CPU_DIFFICULTY_OPTIONS, POINT_LIMIT_OPTIONS, useGongZhuGame } from '../hooks/useGongZhuGame';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { btnPrimary, btnSuccess } from '../styles/buttonStyles';
import { lgCardAreaConstraint, lgTwoColGrid } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { GongZhuResponse } from '../types/card';
import { GongZhuPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { GONGZHU_HELP, parseGongZhuCommand } from '../utils/cli/commands/gongzhuCommands';
import { formatGongZhuState } from '../utils/cli/formatters/gongzhuFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { findPlayerName, playerName } from '../utils/playerUtils';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Gong Zhu tutorial step definitions. */
const GZ_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="gz-expose-area"]',
    messageKey: 'tutorial.exposeArea',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="gz-trick-display"]',
    messageKey: 'tutorial.trickDisplay',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="gz-player-hand"]',
    messageKey: 'tutorial.playerHand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="gz-play-button"]',
    messageKey: 'tutorial.playButton',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="gz-score-table"]',
    messageKey: 'tutorial.scoreTable',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="gz-point-info"]',
    messageKey: 'tutorial.pointInfo',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="gz-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

const GONGZHU_PHASE_KEYS: Readonly<Record<number, string>> = {
  [GongZhuPhase.EXPOSE]: 'expose',
  [GongZhuPhase.PLAY]: 'play',
  [GongZhuPhase.TRICK_END]: 'trickEnd',
  [GongZhuPhase.ROUND_END]: 'roundEnd',
  [GongZhuPhase.GAME_END]: 'gameEnd',
};

/** Renders the Gong Zhu game page with an exposure phase, trick play, and scoring. */
export const GongZhuPage = withTutorial(GongZhuPageContent, 'gongzhu', GZ_TUTORIAL_STEPS);
/** Inner content of the Gong Zhu page, wrapped by TutorialProvider. */
function GongZhuPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('gongzhu');
  const {
    state,
    loading,
    error,
    exec,
    retry,
    gongzhuConfig,
    selectedCardIndices,
    toggleCard,
    clearSelection,
    handleConfigChange,
    handleExpose,
    handlePlay,
    handleNextTrick,
    handleNextRound,
    hint,
    hintError,
    hintLoading,
    handleHint,
  } = useGongZhuGame();
  const previousHeartsBroken = useRef<boolean | null>(null);
  const [heartsBrokenAnnouncement, setHeartsBrokenAnnouncement] = useState('');

  useEffect(() => {
    if (!state) return;
    if (previousHeartsBroken.current === false && state.heartsBroken) {
      setHeartsBrokenAnnouncement(t('heartsBrokenAnnouncement'));
    } else if (!state.heartsBroken) {
      setHeartsBrokenAnnouncement('');
    }
    previousHeartsBroken.current = state.heartsBroken;
  }, [state, t]);

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('gongzhu');
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof gongzhuApi.exec> => [
      'reset',
      undefined,
      undefined,
      {
        cpuDifficulty: gongzhuConfig.cpuDifficulty,
        pointLimit: gongzhuConfig.pointLimit,
      },
    ],
    [gongzhuConfig.cpuDifficulty, gongzhuConfig.pointLimit],
  );
  const gongzhuCliConfig: CliGameConfig<GongZhuResponse, Parameters<typeof gongzhuApi.exec>> = useMemo(
    () => ({
      gameName: 'gongzhu',
      parseCommand: parseGongZhuCommand,
      formatResponse: formatGongZhuState,
      helpText: GONGZHU_HELP,
      resetArgs,
    }),
    [resetArgs],
  );
  const { handleCommand } = useCliGame(exec, gongzhuCliConfig, state, { addInput, addOutput, addError, clearLog });

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('gongzhu', state);
  const { cardWidth, isMobile } = useCardDimensions();

  const isExposePhaseForKbd = state?.phase === GongZhuPhase.EXPOSE;
  const isPlayPhaseForKbd = state?.phase === GongZhuPhase.PLAY;
  const isHumanTurnForKbd = isPlayPhaseForKbd && state?.players[state.currentPlayerIdx]?.isHuman === true;
  const humanCardCountForKbd = state?.players.find((p) => p.isHuman)?.cards?.length ?? 0;

  const confirmAction = useCallback(() => {
    if (isExposePhaseForKbd) {
      handleExpose();
    } else {
      handlePlay();
    }
  }, [isExposePhaseForKbd, handleExpose, handlePlay]);

  useCardKeyboardNav({
    cardCount: humanCardCountForKbd,
    onToggle: toggleCard,
    onConfirm: confirmAction,
    onClear: clearSelection,
    enabled: (isExposePhaseForKbd || !!isHumanTurnForKbd) && !loading,
  });

  const phaseNames = usePhaseNames('gongzhu', GONGZHU_PHASE_KEYS);

  const trickAnnouncement =
    state?.phase === GongZhuPhase.TRICK_END
      ? t('trickResult', {
          winner: findPlayerName(state.players, state.leadPlayerIdx),
          cards: state.currentTrick.map(({ card }) => cardAlt(card)).join(t('listSeparator')),
        })
      : '';

  const handleManualReset = useCallback(() => {
    hideActionLog();
    void exec(...resetArgs());
  }, [exec, hideActionLog, resetArgs]);

  const exposureSummary = useMemo(() => {
    if (!state) return '';
    const parts: string[] = [];
    if (state.exposed.pig) parts.push(t('card.spadeQueen'));
    if (state.exposed.sheep) parts.push(t('card.diamondJack'));
    if (state.exposed.ace) parts.push(t('card.heartAce'));
    if (state.exposed.doubler) parts.push(t('card.clubTen'));
    return parts.length > 0 ? parts.join(', ') : t('exposedNone');
  }, [state, t]);

  // Compact glyph summary of the point cards a player has captured so far
  // (♠Q pig, ♦J sheep, ♥×N hearts, ♣10 doubler), or a "none" placeholder.
  const capturedSummary = useCallback(
    (cards: GongZhuResponse['players'][number]['capturedPointCards']): string => {
      const parts: string[] = [];
      if (cards.some((c) => c.design === 'SPADE' && c.value === 12)) parts.push(t('card.spadeQueen'));
      if (cards.some((c) => c.design === 'DIAMOND' && c.value === 11)) parts.push(t('card.diamondJack'));
      const hearts = cards.filter((c) => c.design === 'HEART').length;
      if (hearts > 0) parts.push(t('capturedHearts', { count: hearts }));
      if (cards.some((c) => c.design === 'CLOVER' && c.value === 10)) parts.push(t('card.clubTen'));
      return parts.length > 0 ? parts.join(' ') : t('capturedNone');
    },
    [t],
  );

  // Score-table cell showing a player's captured point cards. Shared by the
  // mobile (details) and desktop score tables so the two stay in sync.
  const capturedCell = useCallback(
    (p: GongZhuResponse['players'][number]) => {
      const summary = capturedSummary(p.capturedPointCards);
      return (
        <td
          className="text-center"
          data-testid={`gz-captured-${p.id}`}
          aria-label={t('capturedPoints', { cards: summary })}
        >
          {summary}
        </td>
      );
    },
    [capturedSummary, t],
  );

  if (!state)
    return <GameSkeleton gameKey="gongzhu" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 5 }} />;

  const humanPlayer = state.players.find((p) => p.isHuman);
  const isExposePhase = state.phase === GongZhuPhase.EXPOSE;
  const isPlayPhase = state.phase === GongZhuPhase.PLAY;
  const isTrickEnd = state.phase === GongZhuPhase.TRICK_END;
  const isRoundEnd = state.phase === GongZhuPhase.ROUND_END;
  const isGameEnd = state.phase === GongZhuPhase.GAME_END || state.gameEndFlag;
  const isHumanTurn = isPlayPhase && state.players[state.currentPlayerIdx]?.isHuman === true;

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
              value: gongzhuConfig.cpuDifficulty,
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
              value: gongzhuConfig.pointLimit,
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
      title={tc('nav.gongzhu')}
      gameThemeBg={gameTheme.gongzhu.bg}
      phaseName={phaseNames[state.phase]}
      isHumanTurn={isExposePhase || isHumanTurn}
      gamePath="/gongzhu"
      gameEndFlag={!!state?.gameEndFlag}
      winShow={state.gameEndFlag && state.winnerIdx === state.players.findIndex((p) => p.isHuman)}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
    >
      <div
        data-testid="gongzhu-trick-announcement"
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {trickAnnouncement}
      </div>
      <div
        data-testid="gongzhu-hearts-broken-live"
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {heartsBrokenAnnouncement}
      </div>
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          {/* Settings */}
          {settingsPanel}

          {/* Scrollable area */}
          <div className={`flex-1 overflow-y-auto pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`}>
            {/* Round/Trick info */}
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-ds-text-primary text-center mb-2">
              <span className="whitespace-nowrap">{t('round', { n: state.roundNumber })}</span>
              <span className="whitespace-nowrap">{t('trick', { n: state.trickNumber })}</span>
              <span className="whitespace-nowrap" data-testid="gongzhu-hearts-broken-state">
                {t(state.heartsBroken ? 'heartsBrokenYes' : 'heartsBrokenNo')}
              </span>{' '}
              <span
                className="whitespace-nowrap"
                data-testid="exposure-summary"
                role="img"
                aria-label={t('exposed', { cards: exposureSummary })}
              >
                {t('exposed', { cards: exposureSummary })}
              </span>
            </div>

            <div className={lgTwoColGrid}>
              {/* Left: game play area */}
              <div>
                {/* Exposure hint (expose phase) */}
                {isExposePhase && (
                  <div className="text-ds-warning text-center mb-2" data-tutorial="gz-expose-area" role="status">
                    {state.exposableIndices.length > 0
                      ? t('exposableHint', {
                          // Include the card name after each index so SR users and
                          // beginners know which card [0]/[3]… refers to.
                          indices: state.exposableIndices
                            .map((i) => {
                              const c = humanPlayer?.cards[i];
                              return c ? `[${i}] ${cardAlt(c)}` : `[${i}]`;
                            })
                            .join(', '),
                        })
                      : t('exposableNone')}
                  </div>
                )}

                {/* Current trick */}
                <TrickDisplay
                  currentTrick={state.currentTrick}
                  players={state.players}
                  cardWidth={cardWidth}
                  label={t('currentTrick')}
                  dataTutorial="gz-trick-display"
                  cardAriaLabelFor={(player, card) =>
                    t('trickCardLabel', {
                      player: playerName(player.id, player.isHuman),
                      card: cardAlt(card),
                    })
                  }
                />
              </div>

              {/* Right: info sidebar */}
              <div>
                {/* CPU players */}
                {isMobile ? (
                  <div data-testid="gz-mobile-opponent-scores" className="mb-2 grid grid-cols-3 gap-2">
                    {state.players
                      .filter((p) => !p.isHuman)
                      .map((p) => (
                        <div key={p.id} className="rounded bg-ds-surface/80 px-2 py-1 text-center text-xs">
                          <div className="text-ds-text-primary">{playerName(p.id, p.isHuman)}</div>
                          <div className="text-ds-text-muted">{t('cards', { count: p.cardCount })}</div>
                          <div className="text-ds-text-muted">{t('cumulativeScore', { score: p.cumulativeScore })}</div>
                          <div className="text-ds-text-muted">{t('roundScore', { score: p.roundScore })}</div>
                        </div>
                      ))}
                  </div>
                ) : (
                  state.players
                    .filter((p) => !p.isHuman)
                    .map((p) => (
                      <div key={p.id} className="mb-2 p-2 rounded bg-black/30">
                        <div className="text-ds-text-muted text-sm">
                          {playerName(p.id, p.isHuman)}: {t('cards', { count: p.cardCount })} |{' '}
                          {t('cumulativeScore', { score: p.cumulativeScore })} |{' '}
                          {t('roundScore', { score: p.roundScore })}
                        </div>
                      </div>
                    ))
                )}

                {/* Score table */}
                {isMobile ? (
                  <details
                    className="my-3 p-2 rounded bg-black/30"
                    data-tutorial="gz-score-table"
                    open={isRoundEnd || isGameEnd || undefined}
                  >
                    <summary className="cursor-pointer select-none text-ds-text-muted text-sm">{t('scores')}</summary>
                    <table className="w-full text-sm text-ds-text-muted mt-1">
                      <thead>
                        <tr>
                          <th scope="col" className="text-left">
                            {t('scoresPlayer')}
                          </th>
                          <th scope="col">{t('scoresRound')}</th>
                          <th scope="col">{t('scoresTotal')}</th>
                          <th scope="col">{t('scoresTricks')}</th>
                          <th scope="col">{t('scoresPoints')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.players.map((p) => (
                          <tr key={p.id} className={p.isHuman ? 'text-ds-accent' : ''}>
                            <td>{playerName(p.id, p.isHuman)}</td>
                            <td className="text-center">{p.roundScore}</td>
                            <td className="text-center">{p.cumulativeScore}</td>
                            <td className="text-center">{p.trickCount}</td>
                            {capturedCell(p)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                ) : (
                  <div className="my-3 p-2 rounded bg-black/30" data-tutorial="gz-score-table">
                    <div className="text-ds-text-muted text-sm mb-1">{t('scores')}</div>
                    <table className="w-full text-sm text-ds-text-muted">
                      <thead>
                        <tr>
                          <th scope="col" className="text-left">
                            {t('scoresPlayer')}
                          </th>
                          <th scope="col">{t('scoresRound')}</th>
                          <th scope="col">{t('scoresTotal')}</th>
                          <th scope="col">{t('scoresTricks')}</th>
                          <th scope="col">{t('scoresPoints')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.players.map((p) => (
                          <tr key={p.id} className={p.isHuman ? 'text-ds-accent' : ''}>
                            <td>{playerName(p.id, p.isHuman)}</td>
                            <td className="text-center">{p.roundScore}</td>
                            <td className="text-center">{p.cumulativeScore}</td>
                            <td className="text-center">{p.trickCount}</td>
                            {capturedCell(p)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <RoundScoreAnnouncement
                  active={isRoundEnd || isGameEnd}
                  entries={state.players.map((p) => ({
                    name: playerName(p.id, p.isHuman),
                    roundScore: p.roundScore,
                    cumulativeScore: p.cumulativeScore,
                  }))}
                />
              </div>
            </div>

            {/* Message */}
            <div data-tutorial="gz-point-info">
              <GameMessageBox
                message={state.message}
                messageCode={state.messageCode}
                messageParams={state.messageParams}
              />
            </div>

            {/* Round-end / Game-end score breakdown (#5630, #6426) */}
            {(isRoundEnd || isGameEnd) && state.scoreBreakdowns && state.scoreBreakdowns.length > 0 && (
              <GongZhuScoreBreakdownPanel
                breakdowns={state.scoreBreakdowns}
                playerName={(idx) => playerName(idx, state.players[idx]?.isHuman ?? false)}
              />
            )}

            {/* Action log */}
            <ActionLogSection
              isEndPhase={isGameEnd}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          {/* Footer */}
          <GameFooter className={`${gameTheme.gongzhu.footer} px-4 py-2.5`}>
            {/* Human cards */}
            {humanPlayer && (
              <PlayerHandSection
                humanPlayer={humanPlayer}
                selectedCardIndices={selectedCardIndices}
                toggleCard={toggleCard}
                cardWidth={cardWidth}
                isMobile={isMobile}
                dataTutorialPrefix="gz"
                highlightIndices={
                  isExposePhase && state.exposableIndices.length > 0 ? state.exposableIndices : undefined
                }
                // **マストフォローの可視化。**どのカードが出せるかを一切示して
                // おらず、プレイヤーが自力で判断するしかなかった (#4812)。
                // 姉妹ゲームの Minchiate / Tarocchini と同じ渡し方。
                validIndices={isHumanTurn ? state.playableIndices : undefined}
              />
            )}

            <ErrorAlert message={error ?? hintError} onRetry={retry} />

            {/*
              ライブ領域は**常設**。hint がある間だけ現れる内側の div に付けると、
              領域と中身が同じコミットで DOM に入るので変化として扱われず、読み上げ
              られないことがある (#5955)。
            */}
            <div data-testid="gongzhu-hint-live" role="status" aria-live="polite">
              {hint && (
                <div className="text-ds-warning text-sm mb-2">
                  {t('hintAvailable')}:{' '}
                  {hint.cardIndices
                    .map((i) => {
                      const c = humanPlayer?.cards[i];
                      return c ? `[${i}] ${cardAlt(c)}` : `[${i}]`;
                    })
                    .join(', ')}{' '}
                  ({t(`hintReason.${hint.reason}`)})
                </div>
              )}
            </div>
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <div className="flex gap-2 items-center" data-tutorial="gz-play-button">
              {(isExposePhase || isHumanTurn) && (
                <button type="button" className={btnSuccess} onClick={handleHint} disabled={loading || hintLoading}>
                  {tc('button.hint')}
                </button>
              )}
              {isExposePhase && (
                <button type="button" className={btnPrimary} onClick={handleExpose} disabled={loading}>
                  {selectedCardIndices.length === 0 ? t('skipExpose') : t('exposeButton')}
                </button>
              )}
              {isHumanTurn && (
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={handlePlay}
                  disabled={loading || selectedCardIndices.length !== 1}
                >
                  {t('playButton')}
                </button>
              )}
              {isTrickEnd && (
                <button type="button" className={btnSuccess} onClick={handleNextTrick} disabled={loading}>
                  {t('nextTrick')}
                </button>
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
                dataTutorial="gz-reset-button"
              />
            </div>
            <CardNavShortcutsPanel data-testid="gong-zhu-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
