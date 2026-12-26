import { useCallback, useMemo, useState } from 'react';
import { freebetApi } from '../api/gameApi';
import { ActionLogPanel } from '../components/ActionLogPanel';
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
import { KbdBadge } from '../components/KbdBadge';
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
import { btnPrimary, btnSecondary, btnSuccess, btnWarning } from '../styles/buttonStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { FreeBetResponse } from '../types/card';
import { FREE_BET_RESULT } from '../types/games/freebet';
import { FreeBetPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { FREEBET_CLI_HELP, parseFreeBetCommand } from '../utils/cli/commands/freebetCommands';
import { formatFreeBetState } from '../utils/cli/formatters/freebetFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

const FB_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="fb-bet"]', messageKey: 'tutorial.bet', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="fb-hands"]', messageKey: 'tutorial.hands', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="fb-actions"]', messageKey: 'tutorial.free', placement: 'top', advanceOn: 'next' },
];

/** Renders the Free Bet Blackjack game page (#5262). */
export const FreeBetPage = withTutorial(FreeBetPageContent, 'freebet', FB_TUTORIAL_STEPS);

function FreeBetPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('freebet');

  const [ante, setAnte] = useState(50);
  const { cardWidth } = useCardDimensions();
  const { state, loading, error, exec: execApi, retry } = useGameApi(freebetApi.exec);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('freebet');
  const cliConfig: CliGameConfig<FreeBetResponse, Parameters<typeof freebetApi.exec>> = useMemo(
    () => ({
      gameName: 'freebet',
      parseCommand: parseFreeBetCommand,
      formatResponse: formatFreeBetState,
      helpText: FREEBET_CLI_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(execApi);

  const phase = state?.phase;
  const isBetPhase = phase === FreeBetPhase.BET;
  const isPlayPhase = phase === FreeBetPhase.PLAY;
  const isResultPhase = phase === FreeBetPhase.RESULT;
  const gameOver = !!state?.gameEndFlag;

  const dealUnavailable = loading || ante > (state?.chips ?? 0);
  const handleDeal = useCallback(() => {
    if (dealUnavailable) return;
    execApi('bet', { ante });
  }, [execApi, ante, dealUnavailable]);

  const actionBindings = useMemo(
    () => [
      { key: 'h', action: () => execApi('hit'), enabled: isPlayPhase },
      { key: 's', action: () => execApi('stand'), enabled: isPlayPhase },
      // **このゲームの主役操作がキーボードから届いていなかった** (#5777)。
      // 押せるかどうかはサーバの canFreeDouble / canFreeSplit がそのまま決める
      // ので、ボタンの表示条件とキーの有効条件がずれることはない。
      { key: 'd', action: () => execApi('freedouble'), enabled: isPlayPhase && !!state?.canFreeDouble },
      { key: 'p', action: () => execApi('freesplit'), enabled: isPlayPhase && !!state?.canFreeSplit },
      { key: 'n', action: () => execApi('next'), enabled: isResultPhase && !gameOver },
    ],
    [execApi, isPlayPhase, isResultPhase, gameOver, state?.canFreeDouble, state?.canFreeSplit],
  );
  useActionKeyboardNav({ bindings: actionBindings, enabled: !!state && !loading });

  // **フックは早期 return より上。** `if (!state)` の下に置くと初回レンダーだけ
  // フック数が変わってページが骨組みのまま固まります (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('freebet', state);

  if (!state) return <GameSkeleton gameKey="freebet" layout={{ kind: 'casino-table', sections: [1, 1] }} />;

  const phaseName =
    {
      [FreeBetPhase.BET]: t('phase.bet'),
      [FreeBetPhase.PLAY]: t('phase.play'),
      [FreeBetPhase.RESULT]: t('phase.result'),
    }[state.phase] ?? '';

  // **自分が出した金だけを数える。** ハウスの出資は失う対象ではないので、
  // ここに `freeBet` を足すと無料ダブルで負けたラウンドが倍の損に見える。
  const net = state.netChange;
  const won = state.hands.some((h) => h.result === FREE_BET_RESULT.win || h.result === FREE_BET_RESULT.blackjack);
  const resultKeyOf = (r: number) => Object.entries(FREE_BET_RESULT).find(([, v]) => v === r)?.[0] ?? 'none';
  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.freebet')}
      gameThemeBg={gameTheme.freebet.bg}
      phaseName={phaseName}
      gamePath="/freebet"
      gameEndFlag={gameOver}
      winShow={isResultPhase && won}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span data-testid="fb-chips">
            {t('label.chips')}: {state.chips}
          </span>
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </>
      }
    >
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="fb-result-announcement">
        {isResultPhase ? `${t('label.net')}: ${net}` : ''}
      </div>
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          <div data-testid="card-area" className={`overflow-y-auto pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`}>
            {isPlayPhase && (
              <div className="flex flex-col items-center gap-2">
                <p className="text-ds-text-muted text-sm">{t('playGuide')}</p>
                <p className="text-ds-text-muted text-xs" data-testid="fb-free-notice">
                  {t('freeNotice')}
                </p>
              </div>
            )}
            {isBetPhase && !gameOver && (
              <div className="flex flex-col items-center gap-2">
                <p className="text-ds-text-muted text-sm">{t('betGuide')}</p>
                <div
                  data-testid="fb-bet-summary"
                  className="rounded bg-ds-surface-elevated px-3 py-2 text-ds-text-primary text-sm tabular-nums"
                >
                  <p>{t('betSummary.balance', { amount: state.chips })}</p>
                  <p>{t('betSummary.ante', { amount: ante })}</p>
                  <p>{t('betSummary.remaining', { amount: Math.max(0, state.chips - ante) })}</p>
                  <p className="text-ds-text-muted">{t('betSummary.freeBets')}</p>
                </div>
                <ChipBetInput
                  id="freebet-ante"
                  label={t('label.ante')}
                  value={ante}
                  onChange={setAnte}
                  max={state.chips}
                />
              </div>
            )}
            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            <div className="text-ds-text-primary text-center text-sm mb-2" data-testid="fb-bet-line">
              {t('label.round')}: {state.roundNumber}
              {state.anteBet > 0 && (
                <>
                  {' · '}
                  {t('label.ante')}: {state.anteBet}
                </>
              )}
            </div>

            {state.dealerCards.length > 0 && (
              <div className="mb-3">
                <div className="text-ds-text-primary text-center text-sm font-bold mb-1">
                  {state.dealerHoleRevealed ? t('label.dealer') : t('label.upCard')}
                </div>
                <div className="flex justify-center gap-1 flex-wrap" data-testid="fb-dealer-cards">
                  {state.dealerCards.map((card, i) => (
                    <AnimatedCard key={`dealer-${card.design}-${card.value}-${i}`} card={card} width={cardWidth} />
                  ))}
                  {!state.dealerHoleRevealed && <AnimatedCardBack width={cardWidth} />}
                </div>
                {state.dealerHoleRevealed ? (
                  <div className="text-ds-text-primary text-center text-sm mt-1" data-testid="fb-dealer-score">
                    {state.dealerScore} {t('label.score')}
                  </div>
                ) : (
                  <p className="text-ds-text-muted text-center text-xs mt-1" data-testid="fb-dealer-hidden">
                    {t('label.hidden')}
                  </p>
                )}
              </div>
            )}

            {/* **22 は名指しする。** 無料ダブル / 無料スプリットの対価がこれ。 */}
            {state.dealerPushed22 && (
              <p className="text-ds-text-muted text-center text-xs mb-2" data-testid="fb-dealer22">
                {t('dealer22Notice')}
              </p>
            )}

            {state.hands.length > 0 && (
              <div data-tutorial="fb-hands">
                <div className="text-ds-text-primary text-center text-sm font-bold mb-1">{t('label.yourHands')}</div>
                {state.hands.map((h, i) => (
                  <div
                    key={`hand-${i}-${h.cards.length}-${h.score}`}
                    data-testid={`fb-hand-${i}`}
                    aria-current={isPlayPhase && i === state.activeHand ? 'true' : undefined}
                    className={`mb-2 rounded px-2 py-1 ${
                      isPlayPhase && i === state.activeHand ? 'ring-2 ring-ds-success' : ''
                    }`}
                  >
                    {isPlayPhase && i === state.activeHand && <span className="sr-only">{t('label.activeHand')}</span>}
                    <div className="flex justify-center gap-1 flex-wrap">
                      {h.cards.map((card, k) => (
                        <AnimatedCard key={`h${i}-${card.design}-${card.value}-${k}`} card={card} width={cardWidth} />
                      ))}
                    </div>
                    <div className="text-ds-text-primary text-center text-sm mt-1">
                      {state.hands.length > 1 && `${t('label.hand', { idx: i + 1 })} · `}
                      {h.score} {t('label.score')} · {t('label.bet')} {h.bet}
                      {/* **ハウス持ちは別建てで出す。** 足すと「いくら失うのか」が消える。 */}
                      {h.freeBet > 0 && (
                        <span className="text-ds-text-muted" data-testid={`fb-free-${i}`}>
                          {' '}
                          + {t('label.freeBet')} {h.freeBet}
                        </span>
                      )}
                      {isResultPhase && (
                        <>
                          {' · '}
                          {t(`result.${resultKeyOf(h.result)}`)}
                          {' · '}
                          {t('label.handPayout')}: {h.payout}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isResultPhase && (
              <div className="text-center mb-2" data-testid="fb-result">
                <div className={`text-sm font-medium ${net >= 0 ? 'text-ds-success' : 'text-ds-error-text'}`}>
                  {t('label.net')}: {net}
                </div>
              </div>
            )}

            {actionLog && <ActionLogPanel entries={actionLog} onClose={hideActionLog} />}
            <ErrorAlert message={error} onRetry={retry} />
            {settingsPanel}
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <div className="flex flex-col items-center gap-2 pb-2">
              <div className="flex gap-2">
                <button type="button" className={btnSecondary} onClick={showActionLog} disabled={loading}>
                  {tc('actionLog.view')}
                </button>
                <GameResetButton
                  isGameEnd={gameOver}
                  onReset={() => execApi('reset')}
                  requestConfirm={requestConfirm}
                  loading={loading}
                />
              </div>
            </div>
          </div>

          <GameFooter
            className={`${gameTheme.freebet.footer} px-4 pt-3`}
            actions={
              (isBetPhase && !gameOver) || isPlayPhase || (isResultPhase && !gameOver) ? (
                <div className="flex flex-col items-center gap-2 pb-2">
                  {isBetPhase && !gameOver && (
                    <div className="flex flex-col items-center gap-2" data-tutorial="fb-bet">
                      <button
                        type="button"
                        className={`${btnPrimary} aria-disabled:opacity-70 aria-disabled:cursor-not-allowed aria-disabled:saturate-50`}
                        onClick={handleDeal}
                        aria-disabled={dealUnavailable || undefined}
                      >
                        {t('button.deal')}
                      </button>
                    </div>
                  )}
                  {isPlayPhase && (
                    <div className="flex flex-col items-center gap-2" data-tutorial="fb-actions">
                      <div className="flex gap-2 flex-wrap justify-center">
                        <button
                          type="button"
                          className={btnSuccess}
                          data-testid="fb-hit"
                          data-hint-action="hit"
                          onClick={() => execApi('hit')}
                          disabled={loading}
                          aria-keyshortcuts="h"
                        >
                          {t('button.hit')}
                          <KbdBadge label={t('kbd.hit')} />
                        </button>
                        <button
                          type="button"
                          className={btnSecondary}
                          data-testid="fb-stand"
                          data-hint-action="stand"
                          onClick={() => execApi('stand')}
                          disabled={loading}
                          aria-keyshortcuts="s"
                        >
                          {t('button.stand')}
                          <KbdBadge label={t('kbd.stand')} />
                        </button>
                        {state.canFreeDouble && (
                          <button
                            type="button"
                            className={btnWarning}
                            data-testid="fb-freedouble"
                            data-hint-action="freedouble"
                            onClick={() => execApi('freedouble')}
                            disabled={loading}
                            aria-keyshortcuts="d"
                          >
                            {t('button.freeDouble')}
                            <KbdBadge label={t('kbd.freeDouble')} />
                          </button>
                        )}
                        {state.canFreeSplit && (
                          <button
                            type="button"
                            className={btnWarning}
                            data-testid="fb-freesplit"
                            data-hint-action="freesplit"
                            onClick={() => execApi('freesplit')}
                            disabled={loading}
                            aria-keyshortcuts="p"
                          >
                            {t('button.freeSplit')}
                            <KbdBadge label={t('kbd.freeSplit')} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {isResultPhase && !gameOver && (
                    <button type="button" className={btnPrimary} onClick={() => execApi('next')} disabled={loading}>
                      {t('button.next')}
                    </button>
                  )}
                </div>
              ) : null
            }
          ></GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
