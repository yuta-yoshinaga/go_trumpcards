import { useCallback, useMemo } from 'react';
import { rikkenApi } from '../api/gameApi';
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
import { KbdBadge } from '../components/KbdBadge';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { TrickDisplay } from '../components/TrickDisplay';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useGiveUpConfirm } from '../hooks/useGiveUpConfirm';
import { useMountReset } from '../hooks/useMountReset';
import { btnPrimary, btnSecondary } from '../styles/buttonStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { RikkenResponse } from '../types/card';
import { RIKKEN_CONTRACTS, RIKKEN_NO_TRUMP } from '../types/games/rikken';
import { RikkenContract, RikkenPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseRikkenCommand, RIKKEN_CLI_HELP } from '../utils/cli/commands/rikkenCommands';
import { formatRikkenState } from '../utils/cli/formatters/rikkenFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { findPlayerName } from '../utils/playerUtils';
import { hintCheckboxItem } from '../utils/settingsItems';

const RK_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="rk-bid"]', messageKey: 'tutorial.bid', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="rk-hand"]', messageKey: 'tutorial.hand', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="rk-score"]', messageKey: 'tutorial.score', placement: 'bottom', advanceOn: 'next' },
];

/** The four trump choices. Suits are 1..4; no-trump is not chosen here. */
const TRUMP_CHOICES = [
  { suit: 1, key: 'trump.spade' },
  { suit: 2, key: 'trump.clover' },
  { suit: 3, key: 'trump.heart' },
  { suit: 4, key: 'trump.diamond' },
] as const;

/** Renders the Rikken game page (#5230). */
export const RikkenPage = withTutorial(RikkenPageContent, 'rikken', RK_TUTORIAL_STEPS);

function RikkenPageContent() {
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
    giveUpConfirmOpen,
    requestGiveUpConfirm,
    confirmGiveUp,
    cancelGiveUp,
  } = useGamePageSetup('rikken');

  const { cardWidth } = useCardDimensions();
  const { state, loading, error, exec: execApi, retry } = useGameApi(rikkenApi.exec);
  // **ギブアップは取り消せない。**リセットには確認が挟まるのに、同じフッターの
  // ギブアップは即座に対局を打ち切っていた ── 誤タップへの保護がリセットより
  // 薄かった (#6475)。47 ページが既に使っている `useGiveUpConfirm` に揃える。
  const handleGiveUp = useCallback(() => {
    execApi('giveup');
  }, [execApi]);
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('rikken');
  const cliConfig: CliGameConfig<RikkenResponse, Parameters<typeof rikkenApi.exec>> = useMemo(
    () => ({
      gameName: 'rikken',
      parseCommand: parseRikkenCommand,
      formatResponse: formatRikkenState,
      helpText: RIKKEN_CLI_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(execApi);

  const phase = state?.phase;
  const isBidPhase = phase === RikkenPhase.BID;
  const isCallPhase = phase === RikkenPhase.CALL;
  const isPlayPhase = phase === RikkenPhase.PLAY;
  const isRoundEnd = phase === RikkenPhase.ROUND_END;

  // **パス (0) も契約値。** 値を必ず送ります。
  const handleBid = useCallback((contract: number) => execApi('bid', undefined, contract), [execApi]);
  const handleCall = useCallback((suit: number) => execApi('call', undefined, undefined, suit), [execApi]);
  const handlePlay = useCallback((cardIndex: number) => execApi('play', cardIndex), [execApi]);

  const actionBindings = useMemo(
    () => [
      { key: 'n', action: () => execApi('next'), enabled: isRoundEnd },
      { key: 'g', action: confirmGiveUpAction, enabled: !!state && !state.gameEndFlag },
    ],
    [confirmGiveUpAction, execApi, isRoundEnd, state],
  );
  useActionKeyboardNav({ bindings: actionBindings, enabled: !!state && !loading });

  // **フックは早期 return より上。** 下に置くと初回レンダーだけフック数が変わり、
  // ページが骨組みのまま固まります (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('rikken', state);

  if (!state) {
    return <GameSkeleton gameKey="rikken" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 13 }} />;
  }

  const human = state.players.find((p) => p.isHuman);
  const legal = new Set(state.validPlays);
  // **オープンミゼールは宣言者の手札を全員に公開する契約。** サーバは CPU 宣言者の
  // cards も送る。宣言者が人間なら自分の手札欄がその役目を果たすので出さない。
  const openMisereDeclarer =
    state.contract === RikkenContract.OPEN_MISERE && state.declarerIdx > 0
      ? state.players.find((p) => p.id === state.declarerIdx)
      : undefined;
  const openMisereHand = openMisereDeclarer?.cards?.length ? openMisereDeclarer.cards : undefined;
  const phaseName = t(
    isBidPhase
      ? 'phase.bid'
      : isCallPhase
        ? 'phase.call'
        : isPlayPhase
          ? 'phase.play'
          : isRoundEnd
            ? 'phase.roundEnd'
            : 'phase.gameEnd',
  );
  const contractLabel = t(RIKKEN_CONTRACTS.find((c) => c.contract === state.contract)?.key ?? 'contract.none');
  const trumpLabel =
    state.trumpSuit === RIKKEN_NO_TRUMP
      ? t('trump.none')
      : t(TRUMP_CHOICES.find((c) => c.suit === state.trumpSuit)?.key ?? 'trump.none');

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.rikken')}
      gameThemeBg={gameTheme.rikken.bg}
      phaseName={phaseName}
      gamePath="/rikken"
      gameEndFlag={state.gameEndFlag}
      winShow={state.gameEndFlag && state.winnerIdx === 0}
      lossShow={state.gameEndFlag && state.winnerIdx !== 0}
      loading={loading}
      isHumanTurn={state.isHumanTurn}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      giveUpConfirmOpen={giveUpConfirmOpen}
      confirmGiveUp={confirmGiveUp}
      cancelGiveUp={cancelGiveUp}
      headerExtra={
        <>
          <span data-tutorial="rk-score">
            {t('label.round')}: {state.roundNumber}
            {state.config ? ` / ${state.config.rounds}` : ''}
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
          <div data-testid="card-area" className={`overflow-y-auto pt-3 px-4 lg:px-8 flex-1 ${lgCardAreaConstraint}`}>
            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            <div className="text-ds-text-primary text-center text-sm mb-2 space-y-1">
              <div data-testid="rikken-contract">
                {t('label.contract')}: {contractLabel}
                {state.contract !== RikkenContract.NONE && ` / ${t('label.trump')}: ${trumpLabel}`}
              </div>
              {state.declarerIdx >= 0 && (
                <div data-testid="rikken-declarer">
                  {t('label.declarer')}: #{state.declarerIdx} ({t('label.declarerTricks')} {state.declarerTricks})
                </div>
              )}
              {state.contract === RikkenContract.RIK && state.calledCard && (
                <div className="flex items-center justify-center gap-1" data-testid="rikken-called-card">
                  <span>{t('label.calledCard')}:</span>
                  <AnimatedCard card={state.calledCard} width={cardWidth * 0.6} />
                </div>
              )}
              {state.contract === RikkenContract.RIK && (
                <div data-testid="rikken-partner">
                  {t('label.partner')}: {state.partnerIdx >= 0 ? `#${state.partnerIdx}` : t('label.hidden')}
                </div>
              )}
            </div>

            {state.currentTrick.length > 0 && (
              <div className="mb-4" data-testid="rikken-trick">
                <div className="text-ds-text-primary text-center text-sm font-bold mb-1">{t('label.trick')}</div>
                <div className="flex justify-center gap-3 flex-wrap">
                  {state.currentTrick.map((tc) => (
                    <div key={`trick-${tc.playerIdx}`} className="flex flex-col items-center">
                      <span className="text-ds-text-muted text-xs mb-1">#{tc.playerIdx}</span>
                      <AnimatedCard card={tc.card} width={cardWidth} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {state.lastTrick.length > 0 && (
              <details className="mb-4 p-2 rounded bg-black/30" data-testid="rikken-previous-trick">
                <summary className="cursor-pointer select-none text-ds-text-muted text-sm">
                  {t('previousTrick')}
                </summary>
                <TrickDisplay
                  currentTrick={state.lastTrick}
                  players={state.players}
                  cardWidth={Math.round(cardWidth * 0.7)}
                  label={t('previousTrickWinner', {
                    name: findPlayerName(state.players, state.lastTrickWinner),
                  })}
                  winnerIdx={state.lastTrickWinner}
                />
              </details>
            )}

            <div className="flex justify-center gap-4 flex-wrap mb-4" data-testid="rikken-seats">
              {state.players.map((p) => (
                <div key={`seat-${p.id}`} className="text-center text-xs text-ds-text-muted">
                  <div>
                    #{p.id} {p.isHuman ? t('label.you') : ''}
                    {p.isDeclarerSide && ` (${t('label.declarerSide')})`}
                    {p.hasPassed && ` (${t('label.passed')})`}
                  </div>
                  {/* **得点は負にもなります。** ゼロサムなので当然そうなります。 */}
                  <div>
                    {t('label.score')}: {p.score} / {p.cardCount} {t('label.cards')}
                  </div>
                  <div>{t('trickCount', { count: p.trickCount })}</div>
                </div>
              ))}
            </div>

            {/* **オープンミゼールは宣言者の手札を全員に公開する契約。** サーバは
                CPU 宣言者の cards も送っているのに、Web だけ描画していなかった。
                宣言者が人間なら下の自分の手札欄がその役目を果たす。 */}
            {openMisereHand && (
              <div className="mb-4">
                <div className="text-ds-text-primary text-center text-sm font-bold mb-1">
                  {t('label.openHand', { seat: String(state.declarerIdx) })}
                </div>
                <div className="flex justify-center gap-1 flex-wrap" data-testid="rikken-open-misere-hand">
                  {openMisereHand.map((card, i) => (
                    <AnimatedCard
                      key={`open-${card.design}-${card.value}-${i.toString()}`}
                      card={card}
                      width={cardWidth}
                    />
                  ))}
                </div>
              </div>
            )}

            {human && human.cards.length > 0 && (
              <div data-tutorial="rk-hand">
                <div className="text-ds-text-primary text-center text-sm font-bold mb-1">{t('label.hand')}</div>
                <div className="flex justify-center gap-1 flex-wrap" data-testid="rikken-hand">
                  {human.cards.map((card, i) => {
                    const playable = isPlayPhase && state.isHumanTurn && legal.has(i);
                    return (
                      <button
                        key={`hand-${card.design}-${card.value}-${i}`}
                        type="button"
                        onClick={() => handlePlay(i)}
                        disabled={loading || !playable}
                        aria-disabled={!playable}
                        aria-label={cardAlt(card)}
                        className={playable ? 'ring-2 ring-ds-success rounded' : 'opacity-60'}
                      >
                        <AnimatedCard card={card} width={cardWidth} />
                      </button>
                    );
                  })}
                </div>
                {isPlayPhase && <p className="text-ds-text-muted text-center text-xs mt-1">{t('playGuide')}</p>}
              </div>
            )}

            {actionLog && <ActionLogPanel entries={actionLog} onClose={hideActionLog} />}
          </div>

          <GameFooter
            className={`${gameTheme.rikken.footer} px-4 pt-3`}
            actions={
              (isBidPhase && state.isHumanTurn) ||
              (isCallPhase && state.isHumanTurn) ||
              (isRoundEnd && !state.gameEndFlag) ? (
                <>
                  {isBidPhase && state.isHumanTurn && (
                    <button
                      type="button"
                      className={btnSecondary}
                      onClick={() => handleBid(RikkenContract.NONE)}
                      disabled={loading}
                    >
                      {t('button.pass')}
                    </button>
                  )}

                  {isCallPhase && state.isHumanTurn && (
                    <div className="flex flex-col items-center gap-2 pb-2">
                      <div className="flex justify-center gap-2 flex-wrap">
                        {TRUMP_CHOICES.map((c) => (
                          <button
                            key={`call-${c.suit}`}
                            type="button"
                            className={btnPrimary}
                            onClick={() => handleCall(c.suit)}
                            disabled={loading}
                          >
                            {t('button.call', { trump: t(c.key) })}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {isRoundEnd && !state.gameEndFlag && (
                    <button
                      type="button"
                      className={btnPrimary}
                      onClick={() => execApi('next')}
                      disabled={loading}
                      data-testid="rk-next-button"
                      aria-keyshortcuts="n"
                    >
                      {t('button.next')}
                      <KbdBadge label={t('kbd.next')} />
                    </button>
                  )}
                </>
              ) : null
            }
          >
            <ErrorAlert message={error} onRetry={retry} />
            {isCallPhase && state.isHumanTurn && <p className="text-ds-text-muted text-sm">{t('callGuide')}</p>}
            {isBidPhase && state.isHumanTurn && (
              <div className="flex flex-col items-center gap-2 pb-2" data-tutorial="rk-bid">
                <p data-testid="rikken-current-bid" className="text-ds-text-primary text-sm font-medium">
                  {state.contract === RikkenContract.NONE
                    ? t('currentBidNone')
                    : t('currentBid', {
                        contract: contractLabel,
                        name: findPlayerName(state.players, state.declarerIdx),
                      })}
                </p>
                <p className="text-ds-text-muted text-sm">{t('bidGuide')}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 justify-center gap-1">
                  {RIKKEN_CONTRACTS.map((c) => (
                    <button
                      key={`bid-${c.contract}`}
                      type="button"
                      className={btnPrimary}
                      onClick={() => handleBid(c.contract)}
                      // いまより弱い契約は押せません。競りは上へしか積めません。
                      disabled={loading || c.contract <= state.contract}
                      aria-disabled={c.contract <= state.contract}
                    >
                      {t('button.bid', { contract: t(c.key) })}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {settingsPanel}
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <div className="flex justify-center gap-2 pb-2 flex-wrap">
              <GameResetButton
                isGameEnd={state.gameEndFlag}
                onReset={() => execApi('reset')}
                requestConfirm={requestConfirm}
                loading={loading}
              />
              {!state.gameEndFlag && (
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={confirmGiveUpAction}
                  data-testid="giveup-button"
                  disabled={loading}
                  aria-keyshortcuts="g"
                >
                  {t('button.giveUp')}
                  <KbdBadge label={t('kbd.giveUp')} />
                </button>
              )}
              <button type="button" className={btnSecondary} onClick={showActionLog} disabled={loading}>
                {tc('actionLog.view')}
              </button>
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
