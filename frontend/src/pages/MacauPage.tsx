import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { macauApi } from '../api/gameApi';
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
import { CPU_DIFFICULTY_OPTIONS, POINT_LIMIT_OPTIONS, useMacauGame } from '../hooks/useMacauGame';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { badgeInfoColors, badgeWarningColors } from '../styles/badgeStyles';
import { btnDanger, btnPrimary, btnSuccess } from '../styles/buttonStyles';
import { focusRingCard, selectedCardStyle } from '../styles/cardStyles';
import { lgCardAreaConstraint, lgTwoColGrid } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { MacauResponse } from '../types/card';
import { CrazyEightsSuit, MacauPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt, suitSymbolAt } from '../utils/cardAlt';
import { MACAU_HELP, parseMacauCommand } from '../utils/cli/commands/macauCommands';
import { formatMacauState } from '../utils/cli/formatters/macauFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { playerName } from '../utils/playerUtils';
import { hintCheckboxItem } from '../utils/settingsItems';

const MACAU_PHASE_KEYS: Readonly<Record<number, string>> = {
  [MacauPhase.PLAY]: 'play',
  [MacauPhase.CHOOSE_SUIT]: 'chooseSuit',
  [MacauPhase.MUST_DECLARE]: 'mustDeclare',
  [MacauPhase.ROUND_END]: 'roundEnd',
  [MacauPhase.GAME_END]: 'gameEnd',
};

const SUIT_BUTTONS = [
  { suit: CrazyEightsSuit.SPADE, key: 'suitSpade' },
  { suit: CrazyEightsSuit.CLOVER, key: 'suitClover' },
  { suit: CrazyEightsSuit.HEART, key: 'suitHeart' },
  { suit: CrazyEightsSuit.DIAMOND, key: 'suitDiamond' },
] as const;

/** Macau tutorial step definitions. */
const MACAU_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="macau-discard-pile"]',
    messageKey: 'tutorial.discardPile',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="macau-player-hand"]',
    messageKey: 'tutorial.playerHand',
    placement: 'top',
    advanceOn: 'next',
  },
  { target: '[data-tutorial="macau-play-draw"]', messageKey: 'tutorial.playDraw', placement: 'top', advanceOn: 'next' },
  {
    target: '[data-tutorial="macau-magic"]',
    messageKey: 'tutorial.magicCards',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="macau-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Macau game page with magic-card play, suit selection, and declarations. */
export const MacauPage = withTutorial(MacauPageContent, 'macau', MACAU_TUTORIAL_STEPS);
/** Inner content of the Macau page, wrapped by TutorialProvider. */
function MacauPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('macau');
  const [mustDeclareAnnouncement, setMustDeclareAnnouncement] = useState('');
  const wasHumanMustDeclare = useRef(false);
  const {
    state,
    loading,
    error,
    exec: gameExec,
    retry,
    macauConfig,
    selectedCardIndices,
    toggleCard,
    clearSelection,
    handleConfigChange,
    handlePlay,
    handleDraw,
    handleChooseSuit,
    handleDeclare,
    handleSkipDeclare,
    handleNextRound,
  } = useMacauGame();
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('macau', state);
  const { cardWidth } = useCardDimensions();
  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('macau');
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof macauApi.exec> => [
      'reset',
      undefined,
      undefined,
      {
        cpuDifficulty: macauConfig.cpuDifficulty,
        pointLimit: macauConfig.pointLimit,
      },
    ],
    [macauConfig.cpuDifficulty, macauConfig.pointLimit],
  );
  const cliConfig: CliGameConfig<MacauResponse, Parameters<typeof macauApi.exec>> = useMemo(
    () => ({
      gameName: 'macau',
      parseCommand: parseMacauCommand,
      formatResponse: formatMacauState,
      helpText: MACAU_HELP,
      resetArgs,
    }),
    [resetArgs],
  );
  const { handleCommand } = useCliGame(gameExec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const isPlayPhaseForKbd = state?.phase === MacauPhase.PLAY;
  const isHumanTurnForKbd = isPlayPhaseForKbd && state?.players[state.currentPlayerIdx]?.isHuman === true;
  const humanCardCountForKbd = state?.players.find((p) => p.isHuman)?.cards?.length ?? 0;

  const confirmAction = useCallback(() => {
    handlePlay();
  }, [handlePlay]);

  const handleManualReset = useCallback(() => {
    hideActionLog();
    void gameExec(...resetArgs());
  }, [gameExec, hideActionLog, resetArgs]);

  useCardKeyboardNav({
    cardCount: humanCardCountForKbd,
    onToggle: toggleCard,
    onConfirm: confirmAction,
    onClear: clearSelection,
    enabled: !!isHumanTurnForKbd && !loading,
  });

  const phaseNames = usePhaseNames('macau', MACAU_PHASE_KEYS);
  const isHumanMustDeclare =
    state?.phase === MacauPhase.MUST_DECLARE && state.players[state.currentPlayerIdx]?.isHuman === true;

  useEffect(() => {
    if (isHumanMustDeclare && !wasHumanMustDeclare.current) {
      setMustDeclareAnnouncement(t('mustDeclareBanner'));
    } else if (!isHumanMustDeclare) {
      setMustDeclareAnnouncement('');
    }
    wasHumanMustDeclare.current = isHumanMustDeclare;
  }, [isHumanMustDeclare, t]);

  if (!state)
    return (
      <GameSkeleton
        gameKey="macau"
        layout={{ kind: 'trick-taking', centerCard: true, trickArea: true, footerHandSize: 5 }}
      />
    );

  const humanPlayer = state.players.find((p) => p.isHuman);
  const isPlayPhase = state.phase === MacauPhase.PLAY;
  const isChooseSuit = state.phase === MacauPhase.CHOOSE_SUIT;
  const isMustDeclare = state.phase === MacauPhase.MUST_DECLARE;
  const isRoundEnd = state.phase === MacauPhase.ROUND_END;
  const isGameEnd = state.phase === MacauPhase.GAME_END || state.gameEndFlag;
  const isHumanTurn = isPlayPhase && state.players[state.currentPlayerIdx]?.isHuman === true;
  const hasPenalty = state.penaltyDrawCount > 0;
  const directionLabel = state.direction < 0 ? '←' : '→';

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
              value: macauConfig.cpuDifficulty,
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
              value: macauConfig.pointLimit,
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
      title={tc('nav.macau')}
      gameThemeBg={gameTheme.macau.bg}
      phaseName={phaseNames[state.phase]}
      isHumanTurn={isHumanTurn || isChooseSuit || (isMustDeclare && state.players[state.currentPlayerIdx]?.isHuman)}
      gamePath="/macau"
      gameEndFlag={!!state.gameEndFlag}
      winShow={state.gameEndFlag && state.winnerIdx === state.players.findIndex((p) => p.isHuman)}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
    >
      <div className="sr-only" role="status" aria-live="polite" data-testid="macau-must-declare-live">
        {mustDeclareAnnouncement}
      </div>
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
              <span className="mr-4">{t('drawPile', { count: state.drawPileCount })}</span>
              <span>{t('direction', { dir: directionLabel })}</span>
            </div>

            <div className={lgTwoColGrid}>
              {/* Left: game play area */}
              <div>
                {/* Discard pile top */}
                {state.discardTop && (
                  <div
                    className="my-3 p-3 rounded bg-black/40 flex items-center gap-3 relative overflow-hidden"
                    data-tutorial="macau-discard-pile"
                  >
                    {state.chosenSuit > 0 && (
                      <span
                        aria-hidden="true"
                        data-testid="chosen-suit-watermark"
                        className="pointer-events-none absolute inset-0 flex items-center justify-end pr-4 text-[6rem] leading-none opacity-15 text-ds-warning motion-safe:animate-suit-watermark"
                      >
                        {suitSymbolAt(state.chosenSuit, '?')}
                      </span>
                    )}
                    <div className="relative">
                      <AnimatedCard card={state.discardTop} width={cardWidth} />
                    </div>
                    <div className="text-ds-text-muted text-sm relative">
                      <div>{t('discardTop')}</div>
                      {state.chosenSuit > 0 && (
                        <div className="text-ds-warning">
                          {t('chosenSuit')}: {suitSymbolAt(state.chosenSuit, '?')}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Magic card effect reference */}
                <details className="my-3 bg-black/30 rounded-lg w-full max-w-sm" data-testid="macau-magic-reference">
                  <summary className="cursor-pointer select-none px-4 py-2 text-ds-text-primary font-bold text-sm">
                    {t('magicRef.title')}
                  </summary>
                  <div className="px-4 pb-3 text-ds-text-muted text-sm">
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th scope="col" className="text-left w-10">
                            {t('magicRef.cardHeader')}
                          </th>
                          <th scope="col" className="text-left">
                            {t('magicRef.effectHeader')}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            ['2', 'two'],
                            ['7', 'seven'],
                            ['8', 'eight'],
                            ['J', 'jack'],
                          ] as const
                        ).map(([label, key]) => (
                          <tr key={key}>
                            <td className="font-bold text-ds-text-primary align-top">{label}</td>
                            <td>{t(`magicRef.${key}`)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-2">{t('magicRef.note')}</p>
                  </div>
                </details>

                {hasPenalty && (
                  <div className={`my-2 p-2 rounded text-sm font-semibold ${badgeWarningColors}`} role="status">
                    {t('penaltyBanner', { count: state.penaltyDrawCount })}
                  </div>
                )}

                {isHumanMustDeclare && (
                  <div
                    className={`my-2 p-2 rounded text-sm font-semibold ${badgeInfoColors}`}
                    data-testid="macau-must-declare-banner"
                  >
                    {t('mustDeclareBanner')}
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
                        {/* Finished players have 0 cards, so cardCount === 1 excludes them automatically. */}
                        <span role="status" aria-live="polite">
                          {p.cardCount === 1 && (
                            <>
                              <span
                                data-testid={`macau-cpu-last-card-${p.id}`}
                                className={`ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-bold ${badgeWarningColors}`}
                              >
                                {t('cpuLastCardWarning', { name: playerName(p.id, p.isHuman) })}
                              </span>
                              <span
                                data-testid={`macau-cpu-declaration-status-${p.id}`}
                                className={`ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-bold ${p.hasDeclared ? badgeInfoColors : badgeWarningColors}`}
                              >
                                {p.hasDeclared ? t('cpuDeclared') : t('cpuUndeclared')}
                              </span>
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  ))}

                {/* Score table */}
                <div className="my-3 p-2 rounded bg-black/30">
                  <div className="text-ds-text-muted text-sm mb-1">{t('scores')}</div>
                  <table className="w-full text-sm text-ds-text-muted">
                    <thead>
                      <tr>
                        <th scope="col" className="text-left">
                          {t('scoresPlayer')}
                        </th>
                        <th scope="col">{t('scoresRound')}</th>
                        {/* 上限に届いた席が出た時点で決着し、最高点が勝つ (Macau.go:630-648)。
                            上限を並記しないと、自分がどれだけ近いのか画面から分からない。 */}
                        <th scope="col">{t('scoresTotalOfLimit')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.players.map((p) => (
                        <tr key={p.id} className={p.isHuman ? 'text-ds-accent' : ''}>
                          <td>{playerName(p.id, p.isHuman)}</td>
                          <td className="text-center">{p.roundScore}</td>
                          <td className="text-center" data-testid={`macau-total-${p.id.toString()}`}>
                            {t('scoreProgress', { score: p.cumulativeScore, limit: state.config.pointLimit })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <GameFooter className={`${gameTheme.macau.footer} px-4 py-2.5`}>
            {humanPlayer && (
              <div className="flex flex-wrap gap-1 mb-2" data-tutorial="macau-player-hand">
                <span id="macau-card-not-playable" className="sr-only">
                  {t('cardNotPlayable')}
                </span>
                {humanPlayer.cards.map((card, idx) => {
                  // **CUI は出せる札を全部並べているのに、Web は都度クリックして
                  // エラーで確かめるしかなかった (#4805)。**マジックカード (2/7/8/J) や
                  // チョウズドスートが絡むので、目視では判断しづらい。
                  // 空配列は「自分の手番でない」= 制限を送っていない状態。
                  // 自分の手番でなければ制限を出さない (全札に枠)。手番中は
                  // playableIndices が真実で、空 = 1 枚も出せない (引くしかない)。
                  // 長さで判定すると、この「引くしかない」局面で全札が光る。
                  const playable = !isHumanTurn || state.playableIndices.includes(idx);
                  const ariaDisabled = isHumanTurn && !playable;
                  return (
                    <button
                      type="button"
                      key={`${card.design}-${card.value}-${idx}`}
                      onClick={() => {
                        if (playable) toggleCard(idx);
                      }}
                      aria-label={cardAlt(card)}
                      aria-pressed={selectedCardIndices.includes(idx)}
                      aria-disabled={ariaDisabled || undefined}
                      aria-describedby={ariaDisabled ? 'macau-card-not-playable' : undefined}
                      data-playable={playable ? 'true' : undefined}
                      className={`transition-transform ${focusRingCard} ${playable ? 'rounded-lg ring-2 ring-ds-success' : 'opacity-50'}${ariaDisabled ? ' aria-disabled:opacity-40 aria-disabled:cursor-not-allowed' : ''}`}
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
                  );
                })}
              </div>
            )}

            <ErrorAlert message={error} onRetry={retry} />

            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <div className="flex gap-2 items-center flex-wrap" data-tutorial="macau-magic">
              {isHumanTurn && (
                <div className="flex gap-2" data-tutorial="macau-play-draw">
                  {state.drawPileCount === 0 && (
                    <p id="macau-empty-stock-help" className="text-ds-text-muted text-sm" aria-live="off">
                      {t('emptyStockDrawHelp')}
                    </p>
                  )}
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={handlePlay}
                    disabled={loading || selectedCardIndices.length !== 1}
                  >
                    {t('playButton')}
                  </button>
                  <button
                    type="button"
                    className={`${hasPenalty ? btnDanger : btnPrimary} relative`}
                    onClick={handleDraw}
                    disabled={loading}
                    aria-describedby={state.drawPileCount === 0 ? 'macau-empty-stock-help' : undefined}
                  >
                    {hasPenalty ? t('takePenaltyButton', { count: state.penaltyDrawCount }) : t('drawButton')}
                    {hasPenalty && (
                      <span
                        data-testid="penalty-badge"
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-2 -right-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-ds-error px-1 font-bold text-white text-xs"
                      >
                        {state.penaltyDrawCount}
                      </span>
                    )}
                  </button>
                </div>
              )}
              {isChooseSuit && state.players[state.currentPlayerIdx]?.isHuman && (
                <div className="flex gap-1" data-tutorial="macau-suit-choice">
                  {SUIT_BUTTONS.map(({ suit, key }) => (
                    <button
                      key={suit}
                      type="button"
                      className={btnPrimary}
                      onClick={() => handleChooseSuit(suit)}
                      disabled={loading}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              )}
              {isMustDeclare && state.players[state.currentPlayerIdx]?.isHuman && (
                <div className="flex gap-2">
                  <button type="button" className={btnSuccess} onClick={handleDeclare} disabled={loading}>
                    {t('declareButton')}
                  </button>
                  <button type="button" className={btnPrimary} onClick={handleSkipDeclare} disabled={loading}>
                    {t('skipDeclareButton')}
                  </button>
                </div>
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
                dataTutorial="macau-reset-button"
              />
            </div>
            <CardNavShortcutsPanel data-testid="macau-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
