import { useCallback, useMemo } from 'react';
import type { baccaratbanqueApi } from '../api/gameApi';
import { ActionLogPanel } from '../components/ActionLogPanel';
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
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import {
  BACCARAT_BANQUE_BET_AMOUNT_OPTIONS,
  BACCARAT_BANQUE_DIFFICULTY_OPTIONS,
  BACCARAT_BANQUE_START_CHIPS_OPTIONS,
  useBaccaratBanqueGame,
} from '../hooks/useBaccaratBanqueGame';
import { useBreakpoint, useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { btnPrimary, btnSecondary, btnSuccess, btnWarning } from '../styles/buttonStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { BaccaratBanquePlayer, BaccaratBanqueResponse } from '../types/card';
import { BACCARAT_BANQUE_PHASE } from '../types/games/baccaratbanque';
import type { TutorialStep } from '../types/tutorial';
import { BACCARATBANQUE_CLI_HELP, parseBaccaratBanqueCommand } from '../utils/cli/commands/baccaratbanqueCommands';
import { formatBaccaratBanqueState } from '../utils/cli/formatters/baccaratbanqueFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

const BANQUE_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="baccaratbanque-tableaux"]',
    messageKey: 'tutorial.tableaux',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="baccaratbanque-bank"]',
    messageKey: 'tutorial.bank',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="baccaratbanque-controls"]',
    messageKey: 'tutorial.draw',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Renders the Baccarat Banque game page (#5462). */
export const BaccaratBanquePage = withTutorial(BaccaratBanquePageContent, 'baccaratbanque', BANQUE_TUTORIAL_STEPS);

function BaccaratBanquePageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('baccaratbanque');

  const { cardWidth } = useCardDimensions();
  const isLargeDesktop = useBreakpoint() === 'largeDesktop';
  const {
    state,
    loading,
    error,
    exec: execApi,
    retry,
    config,
    handleConfigChange,
    handleResetWithConfig,
    resetArgs,
    onResetArgs,
  } = useBaccaratBanqueGame();

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('baccaratbanque');
  const cliConfig: CliGameConfig<BaccaratBanqueResponse, Parameters<typeof baccaratbanqueApi.exec>> = useMemo(
    () => ({
      gameName: 'baccaratbanque',
      parseCommand: parseBaccaratBanqueCommand,
      formatResponse: formatBaccaratBanqueState,
      helpText: BACCARATBANQUE_CLI_HELP,
      resetArgs,
      onResetArgs,
    }),
    [resetArgs, onResetArgs],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  // **出せる操作はサーバの phase だけで決める。** 引き際の規則をページ側で
  // 組み直すと必ずドメインとずれる。とくに親はどの合計でも自由なので、
  // 合計から「引けるはず」を導いてはいけない。
  const phase = state?.phase;
  const gameOver = !!state?.gameEndFlag;
  const canDecide = !!state?.isHumanTurn && phase === BACCARAT_BANQUE_PHASE.BANKER && !gameOver;
  const isCoupEnd = phase === BACCARAT_BANQUE_PHASE.RESULT && !gameOver;

  const handleDraw = useCallback(() => execApi('draw'), [execApi]);
  const handleStand = useCallback(() => execApi('stand'), [execApi]);

  const actionBindings = useMemo(
    () => [
      { key: 'd', action: handleDraw, enabled: canDecide },
      { key: 's', action: handleStand, enabled: canDecide },
      { key: 'n', action: () => execApi('nextcoup'), enabled: isCoupEnd },
      { key: 'r', action: () => execApi('retire'), enabled: isCoupEnd },
    ],
    [handleDraw, handleStand, execApi, canDecide, isCoupEnd],
  );
  useActionKeyboardNav({ bindings: actionBindings, enabled: !!state && !loading });

  // **フックは早期 return より上。** `if (!state)` の下に置くと初回レンダーだけ
  // フック数が変わってページが骨組みのまま固まります (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('baccaratbanque', state);

  if (!state) return <GameSkeleton gameKey="baccaratbanque" layout={{ kind: 'casino-table', sections: [1, 1] }} />;

  const phaseName =
    {
      [BACCARAT_BANQUE_PHASE.PUNTERS]: t('phase.punters'),
      [BACCARAT_BANQUE_PHASE.BANKER]: t('phase.banker'),
      [BACCARAT_BANQUE_PHASE.RESULT]: t('phase.result'),
      [BACCARAT_BANQUE_PHASE.GAME_END]: t('phase.gameEnd'),
    }[state.phase] ?? '';

  const banker = state.players.find((p) => p.role === 'banker');
  const tableaux = state.players.filter((p) => p.role !== 'banker');

  const seatBox = (p: BaccaratBanquePlayer, tutorial?: string) => (
    <div
      key={`seat-${p.id}`}
      data-testid={`banque-seat-${p.role}`}
      data-tutorial={tutorial}
      className="flex-1 min-w-0 rounded border border-ds-border px-2 py-2"
    >
      <div className="text-ds-text-primary text-center text-sm font-bold mb-1">
        {t(`role.${p.role}`)}
        {/* **ナチュラルはその席が打ち止めという意味。** 印が無いと、なぜ 3 枚目が
            無いのか盤面から読めない。 */}
        {/* **★ だけでは何のことか分からない (#6632)。** CUI は同じ条件を
            「　★ナチュラル」と語で出しているのに、Web は星 1 文字で、読み上げ名も
            「★」だけだった。見た目の星は残したまま、語を読み上げに載せる。 */}
        {p.cards.length === 2 && p.total >= 8 && (
          <span data-testid={`banque-natural-${p.role}`} title={t('naturalTitle')}>
            <span aria-hidden="true"> ★</span>
            <span className="sr-only">{t('naturalTitle')}</span>
          </span>
        )}
      </div>
      <div className="flex justify-center gap-1 flex-wrap" data-testid={`banque-hand-${p.role}`}>
        {p.cards.length === 0 ? (
          <span className="text-ds-text-muted text-xs">—</span>
        ) : (
          p.cards.map((card, i) => (
            <AnimatedCard key={`${p.role}-${card.design}-${card.value}-${i}`} card={card} width={cardWidth} />
          ))
        )}
      </div>
      {p.cards.length > 0 && (
        <div className="text-ds-text-primary text-center text-lg font-bold mt-1" data-testid={`banque-total-${p.role}`}>
          {p.total}
        </div>
      )}
      <div className="text-ds-text-muted text-center text-xs mt-1">
        {t('label.chips')}: {p.chips}
        {p.bet > 0 && ` (${t('label.bet')}: ${p.bet})`}
      </div>
    </div>
  );

  return (
    <GamePageShell
      title={tc('nav.baccaratbanque')}
      gameThemeBg={gameTheme.baccaratbanque.bg}
      phaseName={phaseName}
      gamePath="/baccaratbanque"
      gameEndFlag={gameOver}
      isHumanTurn={canDecide}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span data-testid="banque-my-chips">
            {t('label.chips')}: {banker?.chips ?? 0}
          </span>
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
    >
      {cliEnabled ? (
        <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
      ) : (
        <>
          <div data-testid="card-area" className={`overflow-y-auto pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`}>
            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            {/* **バンクが何回続いているかを見せる。** 1 回負けても席が動かないのが
                この形式の要で、それは残高からは読み取れない。 */}
            <div className="text-ds-text-primary text-center text-sm mb-1" data-testid="banque-coup-line">
              {t('label.coup')}: {state.coupNumber} · {t('label.bankHeld', { n: state.bankHeld })}
            </div>
            <div className="text-ds-text-muted text-center text-xs mb-3" data-testid="banque-shoe-line">
              {t('label.shoe', { n: state.shoeRemaining })}
            </div>
            <section
              aria-label={t('shoeAnalysis.title')}
              data-testid="banque-shoe-analysis"
              className="mb-3 rounded border border-ds-border p-2 text-center text-xs text-ds-text-muted"
            >
              <div>{t('shoeAnalysis.composition', { counts: state.shoeComposition.join(t('listSeparator')) })}</div>
              <div>
                {t('shoeAnalysis.winChance', { right: state.drawWinPercent[0], left: state.drawWinPercent[1] })}
              </div>
              <div>
                {t('shoeAnalysis.tieChance', { right: state.drawTiePercent[0], left: state.drawTiePercent[1] })}
              </div>
              <div>
                {t('shoeAnalysis.loseChance', { right: state.drawLosePercent[0], left: state.drawLosePercent[1] })}
              </div>
            </section>

            {isLargeDesktop ? (
              <div className="flex flex-wrap items-start gap-3 mb-4" data-testid="banque-desktop-seats">
                {banker && seatBox(banker, 'baccaratbanque-bank')}
                <div className="flex flex-1 min-w-0 flex-wrap gap-3" data-tutorial="baccaratbanque-tableaux">
                  {tableaux.map((p) => seatBox(p))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex gap-3 mb-3 flex-wrap sm:flex-nowrap" data-tutorial="baccaratbanque-tableaux">
                  {tableaux.map((p) => seatBox(p))}
                </div>
                <div className="flex mb-4" data-tutorial="baccaratbanque-bank">
                  {banker && seatBox(banker)}
                </div>
              </>
            )}

            {/* **左右は別勘定。** 片方に払いながらもう片方から取るクーがあるので、
                1 行にまとめると何が起きたか読めない。 */}
            {state.lastResult && (
              <div className="mb-3" data-testid="banque-result">
                <div className="text-ds-text-primary text-center text-base font-bold mb-1">
                  {t('result.title', { total: state.lastResult.bankerTotal })}
                </div>
                {state.lastResult.sides.map((s) => (
                  <div
                    key={`side-${s.seatIdx}`}
                    className="text-ds-text-primary text-center text-sm"
                    data-testid={`banque-side-${s.seatIdx}`}
                  >
                    {/* **席の呼び名はその席が持っている。** ここで seatIdx から
                        引き直すと、席の並びを変えた日に静かに左右が入れ替わる。 */}
                    {t('result.sideLine', {
                      role: t(`role.${state.players.find((p) => p.id === s.seatIdx)?.role ?? 'right'}`),
                      outcome: t(`outcome.${s.outcome}`),
                      bet: s.bet,
                      delta: s.delta,
                    })}
                  </div>
                ))}
                <div
                  className={`text-center text-sm font-medium mt-1 ${
                    state.lastResult.bankerDelta > 0
                      ? 'text-ds-success'
                      : state.lastResult.bankerDelta < 0
                        ? 'text-ds-error-text'
                        : 'text-ds-text-muted'
                  }`}
                  data-testid="banque-net"
                >
                  {t('result.bankerDelta', { n: state.lastResult.bankerDelta })}
                </div>
              </div>
            )}

            {actionLog && <ActionLogPanel entries={actionLog} onClose={hideActionLog} />}
          </div>

          <GameFooter className={`${gameTheme.baccaratbanque.footer} px-4 pt-3`}>
            <ErrorAlert message={error} onRetry={retry} />
            <SettingsPanel
              title={tc('settings.title')}
              groups={[
                {
                  items: [
                    {
                      type: 'select',
                      id: 'baccaratbanque-cpuDifficulty',
                      label: t('settings.cpuDifficulty'),
                      value: config.cpuDifficulty,
                      options: BACCARAT_BANQUE_DIFFICULTY_OPTIONS.map((value) => ({
                        value,
                        label: t(`settings.difficulty.${value}`),
                      })),
                      onSelect: (value) => handleConfigChange('cpuDifficulty', value),
                      testId: 'baccaratbanque-cpuDifficulty',
                    },
                    {
                      type: 'select',
                      id: 'baccaratbanque-startChips',
                      label: t('settings.startChips'),
                      value: config.startChips,
                      options: BACCARAT_BANQUE_START_CHIPS_OPTIONS.map((value) => ({ value, label: String(value) })),
                      onSelect: (value) => handleConfigChange('startChips', value),
                      testId: 'baccaratbanque-startChips',
                    },
                    {
                      type: 'select',
                      id: 'baccaratbanque-betAmount',
                      label: t('settings.betAmount'),
                      value: config.betAmount,
                      options: BACCARAT_BANQUE_BET_AMOUNT_OPTIONS.map((value) => ({ value, label: String(value) })),
                      onSelect: (value) => handleConfigChange('betAmount', value),
                      testId: 'baccaratbanque-betAmount',
                    },
                    hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
                  ],
                },
              ]}
            />
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <div className="flex flex-col items-center gap-2 pb-2" data-tutorial="baccaratbanque-controls">
              {canDecide && (
                <>
                  {/* **固定表が無いことを毎回言う。** バカラで「引ける合計」を
                      覚えている人ほど、ここで表を探して手が止まる。 */}
                  <p className="text-ds-text-muted text-sm" data-testid="banque-free-notice">
                    {t('bankerGuide', { total: banker?.total ?? 0 })}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={btnSuccess}
                      data-hint-action="draw"
                      aria-keyshortcuts="d"
                      onClick={handleDraw}
                      disabled={loading}
                    >
                      {t('button.draw')}
                    </button>
                    <button
                      type="button"
                      className={btnSecondary}
                      data-hint-action="stand"
                      aria-keyshortcuts="s"
                      onClick={handleStand}
                      disabled={loading}
                    >
                      {t('button.stand')}
                    </button>
                  </div>
                </>
              )}

              {isCoupEnd && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={btnPrimary}
                    aria-keyshortcuts="n"
                    onClick={() => execApi('nextcoup')}
                    disabled={loading}
                  >
                    {t('button.nextCoup')}
                  </button>
                  <button
                    type="button"
                    className={btnWarning}
                    aria-keyshortcuts="r"
                    onClick={() => execApi('retire')}
                    disabled={loading}
                  >
                    {t('button.retire')}
                  </button>
                </div>
              )}

              {!canDecide && !isCoupEnd && !gameOver && (
                <p className="text-ds-text-muted text-sm" data-testid="banque-wait-notice">
                  {t('waitNotice')}
                </p>
              )}

              <div className="flex gap-2">
                <button type="button" className={btnSecondary} onClick={showActionLog} disabled={loading}>
                  {tc('actionLog.view')}
                </button>
                <GameResetButton
                  isGameEnd={gameOver}
                  onReset={handleResetWithConfig}
                  requestConfirm={requestConfirm}
                  loading={loading}
                />
              </div>
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
