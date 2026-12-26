import { useCallback, useMemo, useState } from 'react';
import { minibridgeApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardImage } from '../components/CardImage';
import { CpuAccordion } from '../components/CpuAccordion';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { HintTooltip } from '../components/hint/HintTooltip';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { TrickDisplay } from '../components/TrickDisplay';
import { withTutorial } from '../components/tutorial/withTutorial';
import {
  useBreakpoint,
  useCardDimensions,
  useDenseLargeDesktopCardSize,
  useIsCompactLargeDesktop,
  useIsMobile,
} from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { btnDanger, btnPrimary, btnSuccess, btnWarning } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { MinibridgeResponse } from '../types/card';
import { MinibridgePhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt, suitSymbolAt } from '../utils/cardAlt';
import { MINIBRIDGE_HELP, parseMinibridgeCommand } from '../utils/cli/commands/minibridgeCommands';
import { formatMinibridgeState } from '../utils/cli/formatters/minibridgeFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { formatSignedDelta } from '../utils/formatSignedDelta';
import { hintCheckboxItem } from '../utils/settingsItems';

/** The five denominations, in the order the contract buttons are offered. */
const DENOMINATIONS: readonly number[] = [1, 2, 3, 4, 0];

/** Visible left edge of an overlapping card; preserves the minimum tap target. */
const COMPACT_CARD_EDGE_PX = 48;

/** Highest contract level. Level n needs 6 + n tricks, so 7 is all thirteen. */
const MAX_LEVEL = 7;

/** Guided tutorial steps (the HCP announcement, the declarer, the contract, your hand). */
const MINIBRIDGE_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="mb-rule"]', messageKey: 'tutorial.hcp', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="mb-seats"]', messageKey: 'tutorial.declarer', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="mb-contract"]', messageKey: 'tutorial.contract', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="mb-hand"]', messageKey: 'tutorial.hand', placement: 'top', advanceOn: 'next' },
];

/**
 * Inner content for the Minibridge page (wrapped by `withTutorial`).
 *
 * Bridge with the auction replaced by an open count. **Every seat's HCP is on
 * the board because that is the whole mechanic** — the pair holding more
 * declares, and since the four hands always total exactly 40, a 20-20 split is
 * possible and goes to the dealer's side.
 *
 * The declarer plays the dummy as well as their own hand, so the page renders
 * the dummy as a second pressable row and follows `validPlays` to whichever
 * seat is currently being controlled.
 */
function MinibridgePageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('minibridge');
  const {
    state,
    loading,
    error,
    exec: dispatch,
    retry,
  } = useGameApi<MinibridgeResponse, Parameters<typeof minibridgeApi.exec>>(minibridgeApi.exec);
  const { cardWidth, cpuCardWidth } = useCardDimensions();
  const denseCardSize = useDenseLargeDesktopCardSize();
  const isMobile = useIsMobile();
  const isCompactLargeDesktop = useIsCompactLargeDesktop();
  const isLargeDesktop = useBreakpoint() === 'largeDesktop';
  const playCardWidth = isCompactLargeDesktop ? cardWidth : denseCardSize.width;
  const { hint, hintEnabled, setHintEnabled } = useGameHint('minibridge', state);
  const [level, setLevel] = useState(1);
  const [cpuProcessing, setCpuProcessing] = useState(false);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('minibridge');
  const cliConfig: CliGameConfig<MinibridgeResponse, Parameters<typeof minibridgeApi.exec>> = useMemo(
    () => ({
      gameName: 'minibridge',
      parseCommand: parseMinibridgeCommand,
      formatResponse: formatMinibridgeState,
      helpText: MINIBRIDGE_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(dispatch, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(dispatch);

  const handleReset = useCallback(() => {
    hideActionLog();
    setLevel(1);
    void dispatch('reset');
  }, [dispatch, hideActionLog]);

  const handleContract = useCallback(
    (suit: number) => {
      setCpuProcessing(true);
      void dispatch('contract', undefined, undefined, level, suit).finally(() => setCpuProcessing(false));
    },
    [dispatch, level],
  );

  const handlePlay = useCallback(
    (idx: number) => {
      setCpuProcessing(true);
      void dispatch('play', idx).finally(() => setCpuProcessing(false));
    },
    [dispatch],
  );

  const handleNextRound = useCallback(() => {
    setLevel(1);
    void dispatch('next');
  }, [dispatch]);

  const handleContinueTrick = useCallback(() => {
    if (loading) return;
    setCpuProcessing(true);
    void dispatch('continue').finally(() => setCpuProcessing(false));
  }, [dispatch, loading]);

  const handleGiveUp = useCallback(() => {
    void dispatch('giveup');
  }, [dispatch]);

  if (!state) {
    return <GameSkeleton gameKey="minibridge" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 13 }} />;
  }

  const human = state.players.find((p) => p.isHuman);
  const humanIsDummy = human?.id === state.dummyIdx;
  // 味方かどうかは人間のチーム番号との一致で決まる。
  const humanTeam = human?.team;
  const isContract = state.phase === MinibridgePhase.CONTRACT;
  const isRoundEnd = state.phase === MinibridgePhase.ROUND_END;
  const isGameEnd = state.phase === MinibridgePhase.GAME_END || state.gameEndFlag;
  const isHumanContractTurn = isContract && !isGameEnd && state.players[state.declarerIdx]?.isHuman === true;
  // **ダミーの席かどうかを先に見る（sync: Minibridge.IsHumanTurn）。** ダミーは
  // 落札者の相方なので、落札者が席 2 ならダミーは席 0 ——**自分の席**になる。
  // 「その席が人間か」を先に見ると、CPU が落札したダミーまで自分の番と判定され、
  // サーバは受け付けないのに押せる札が出てしまう。
  const humanIsDeclarer = state.players[state.declarerIdx]?.isHuman === true;
  const isDummyTurn = state.phase === MinibridgePhase.PLAY && state.currentPlayerIdx === state.dummyIdx;
  const seatIsControllable = isDummyTurn ? humanIsDeclarer : state.players[state.currentPlayerIdx]?.isHuman === true;
  const isHumanTurn = !isGameEnd && !isRoundEnd && !isContract && seatIsControllable;
  const isHumanDummyTurn = isHumanTurn && isDummyTurn;

  const phaseName = isGameEnd
    ? t('phase.gameEnd')
    : isRoundEnd
      ? t('phase.roundEnd')
      : isContract
        ? t('phase.contract')
        : t('phase.play');

  // **validPlays はいま操作している席のもの**なので、ダミーの手番ではダミー側に付く。
  // 枠表示と選択可否の両方に同じ合法札判定を使う。
  // 押せる札はクライアント側でも絞るが、合法性の最終判断はサーバが必ず検証する（クライアント側の判定だけには頼らない）。
  const legalRing = new Set(isHumanTurn ? state.validPlays : []);

  const pairHcp = state.players
    .filter((p) => p.team === state.players[state.declarerIdx]?.team)
    .reduce((sum, p) => sum + p.hcp, 0);

  const renderSeat = (p: (typeof state.players)[number]) => (
    <div
      key={p.id}
      className={`rounded bg-black/30 ${isCompactLargeDesktop ? 'px-2 py-1 text-xs whitespace-nowrap' : 'px-3 py-2 text-sm'} text-ds-text-muted ${
        state.phase === MinibridgePhase.PLAY && isHumanTurn && p.id === state.currentPlayerIdx
          ? 'ring-2 ring-ds-accent'
          : ''
      }`}
      data-testid={`mb-seat-${p.id.toString()}`}
    >
      <span className="text-ds-text-primary">
        {p.isHuman ? t('header.you') : t('header.cpu', { idx: String(p.id) })}
      </span>
      {state.phase === MinibridgePhase.PLAY && isHumanTurn && p.id === state.currentPlayerIdx && (
        <span className="ml-1 text-ds-accent" aria-current="step" data-testid={`mb-turn-${p.id.toString()}`}>
          {t('header.currentTurn')}
        </span>
      )}
      <span className={`ml-1 ${teamTagClass(p.team === humanTeam)}`} data-testid={`mb-team-${p.id.toString()}`}>
        <span aria-hidden="true">{t('header.teamTag', { team: String(p.team) })}</span>
        <span className="sr-only">{p.team === humanTeam ? t('header.teamAllyAria') : t('header.teamFoeAria')}</span>
      </span>
      {p.id === state.dealerIdx && (
        <span className="ml-1 text-ds-info" data-testid={`mb-dealer-${p.id.toString()}`}>
          {t('header.dealer')}
        </span>
      )}
      {p.id === state.declarerIdx && <span className="ml-1 text-ds-accent">{t('header.declarer')}</span>}
      {p.id === state.dummyIdx && <span className="ml-1 text-ds-accent">{t('header.dummy')}</span>}
      {': '}
      <span className="text-ds-accent">{t('header.hcp', { n: String(p.hcp) })}</span>
      {' / '}
      {t('header.took', { n: String(p.trickCount) })}
    </div>
  );

  const resultBanner = (() => {
    if (!isGameEnd) return null;
    if (state.winnerTeam === 0) return t('result.you');
    if (state.winnerTeam < 0) return t('result.tie');
    return t('result.cpu');
  })();

  const roundResult = (() => {
    if (!isRoundEnd) return null;
    const params = { need: String(state.requiredTricks), took: String(state.lastTricks) };
    return state.lastMade ? t('roundResult.made', params) : t('roundResult.down', params);
  })();

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, hintEnabled, setHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.minibridge')}
      gameThemeBg={gameTheme.minibridge.bg}
      phaseName={phaseName}
      isHumanTurn={isHumanTurn}
      gamePath="/minibridge"
      gameEndFlag={!!state.gameEndFlag}
      winShow={isGameEnd && state.winnerTeam === 0}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
    >
      <div role="status" aria-live="polite" aria-atomic="true" data-testid="mb-cpu-processing">
        {cpuProcessing && <span className="text-ds-warning">{t('header.cpuProcessing')}</span>}
      </div>
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto pt-3 px-4 lg:px-8">
            <div
              className={`text-ds-text-primary text-center mb-2${isMobile ? ' flex flex-wrap justify-center gap-x-2' : ''}`}
            >
              <span className={isMobile ? undefined : 'mr-4'} data-testid="mb-round">
                {t('header.round', { round: String(state.roundNumber), total: String(state.config.rounds) })}
              </span>
              <span data-testid="mb-score">
                {t('header.score', {
                  // **`ns` は i18next の予約オプション。** 補間名に使うと
                  // 名前空間の指定と解釈され、キーがそのまま表示される。
                  ours: String(state.teamScores[0] ?? 0),
                  theirs: String(state.teamScores[1] ?? 0),
                })}
              </span>
            </div>

            {/* **競りが無いこと自体が規則。** 先に出す。 */}
            <div className={isMobile ? 'flex flex-wrap gap-2 mb-3' : undefined}>
              <details
                className={`${isMobile ? 'mb-0 flex-1 basis-0' : 'mb-3'} rounded bg-black/30 px-3 py-2 text-ds-text-primary text-center`}
                data-tutorial="mb-rule"
                data-testid="mb-rule-details"
              >
                <summary className="cursor-pointer select-none">{t('header.rules')}</summary>
                <div className="mt-1" data-testid="mb-rule">
                  {t('header.rule')}
                </div>
              </details>
              <CpuAccordion
                playerCount={state.players.filter((p) => !p.isHuman).length}
                dataTutorial="mb-seats"
                openOnDesktop={false}
                className={isMobile ? 'mb-0 flex-1 basis-0 open:basis-full' : undefined}
              >
                <div className="flex flex-wrap justify-center gap-1 mb-4 sm:gap-2" data-testid="mb-seats">
                  {state.players.filter((p) => !p.isHuman).map(renderSeat)}
                </div>
              </CpuAccordion>
            </div>

            <div className={isCompactLargeDesktop ? 'flex items-center gap-2' : undefined}>
              <div
                className={`text-center mb-3 text-ds-text-primary${isCompactLargeDesktop ? ' flex-1 min-w-0' : ''}`}
                data-testid="mb-contract"
                data-tutorial="mb-contract"
              >
                {state.contractLevel > 0
                  ? t('header.contract', {
                      level: String(state.contractLevel),
                      suit: suitSymbolAt(state.contractSuit, state.contractSuit === 0 ? 'NT' : '?'),
                      name:
                        state.declarerIdx === 0 ? t('header.you') : t('header.cpu', { idx: String(state.declarerIdx) }),
                      need: String(state.requiredTricks),
                    })
                  : t('header.contractUndecided')}
              </div>

              {/* **HCP は公開情報。** CPU の席だけを折りたたみ、自分の席は常時表示する。 */}
              <div
                className={`flex flex-wrap justify-center gap-1 mb-2 sm:gap-2${isCompactLargeDesktop ? ' flex-1 min-w-0' : ''}`}
                data-testid="mb-human-seat"
              >
                {human && renderSeat(human)}
              </div>
            </div>
            {state.declarerByDealerTie && (
              <div className="text-center mb-3 text-ds-text-muted text-sm" role="status" data-testid="mb-tie-note">
                {t('header.declarerByTie', { seat: String(state.dealerIdx) })}
              </div>
            )}
            {isContract && (
              <div className="text-center mb-3 text-ds-accent text-sm" role="status" data-testid="mb-pair-hcp">
                {t('header.pairHcp', { n: String(pairHcp) })}
              </div>
            )}
            {/* This selector depends on TrickDisplay's inner div structure to tighten its spacing on compact large desktop. */}
            {!isLargeDesktop || !humanIsDummy ? (
              <div
                className={isCompactLargeDesktop ? '[&>div]:my-1 [&>div]:p-2' : undefined}
                data-tutorial="mb-trick"
                data-testid="mb-trick-layout"
              >
                <TrickDisplay
                  currentTrick={state.currentTrick}
                  lastTrick={state.lastTrick}
                  lastTrickWinner={state.lastTrickWinner}
                  players={state.players}
                  cardWidth={isCompactLargeDesktop ? cpuCardWidth : cardWidth}
                  label={t('currentTrick')}
                  winnerLabel={t('trickWinner')}
                />
              </div>
            ) : null}

            {roundResult && (
              <div className="text-center my-3 text-ds-text-primary" role="status" data-testid="mb-round-result">
                {roundResult}
                {state.roundDelta.map((delta, team) => (
                  <div key={team}>
                    {t('roundResult.delta', {
                      team: String(team),
                      delta: formatSignedDelta(delta),
                    })}
                  </div>
                ))}
              </div>
            )}

            {resultBanner && (
              <div
                className="text-center text-xl my-4 text-ds-accent font-semibold"
                role="status"
                data-testid="mb-result"
              >
                {resultBanner}
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />
            <ErrorAlert message={error} onRetry={retry} />

            {isLargeDesktop && humanIsDummy && (
              <div
                className={isCompactLargeDesktop ? '[&>div]:my-1 [&>div]:p-2' : undefined}
                data-tutorial="mb-trick"
                data-testid="mb-trick-layout"
              >
                <TrickDisplay
                  currentTrick={state.currentTrick}
                  lastTrick={state.lastTrick}
                  lastTrickWinner={state.lastTrickWinner}
                  players={state.players}
                  cardWidth={isCompactLargeDesktop ? cpuCardWidth : cardWidth}
                  label={t('currentTrick')}
                  winnerLabel={t('trickWinner')}
                />
              </div>
            )}

            {hintEnabled && hint && (
              <div className="mt-3 flex justify-center">
                <HintTooltip reason={t(hint.reason)} confidence={hint.confidence} />
              </div>
            )}

            {settingsPanel}
          </div>

          <GameFooter
            className={`${gameTheme.minibridge.footer} px-4 py-2.5`}
            tall
            actions={
              <div className="flex flex-wrap gap-2 items-center" data-tutorial="mb-actions">
                {state.trickPaused && (
                  <div className="text-center">
                    <button
                      type="button"
                      className={`${btnPrimary} aria-disabled:opacity-50 aria-disabled:cursor-not-allowed`}
                      onClick={handleContinueTrick}
                      aria-disabled={loading}
                      aria-describedby={loading ? 'mb-continue-loading' : undefined}
                    >
                      {t('actions.continue')}
                    </button>
                    <span id="mb-continue-loading" className="sr-only">
                      {t('header.cpuProcessing')}
                    </span>
                  </div>
                )}
                {isHumanContractTurn && (
                  <>
                    <label className="text-ds-text-muted text-sm" htmlFor="mb-level">
                      {t('actions.level')}
                    </label>
                    {/* 折りたたみに入れない：閉じた details の中はクリックできない。 */}
                    <select
                      id="mb-level"
                      className="rounded bg-black/40 text-ds-text-primary px-2 py-1"
                      value={level}
                      onChange={(e) => setLevel(Number(e.target.value))}
                      disabled={loading}
                      data-testid="mb-level-select"
                    >
                      {Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).map((lv) => (
                        <option key={lv} value={lv}>
                          {lv}
                        </option>
                      ))}
                    </select>
                    {/* **競りが無いので上回る必要はない。** どの組み合わせも選べる。 */}
                    {DENOMINATIONS.map((suit) => (
                      <button
                        key={suit}
                        type="button"
                        className={btnWarning}
                        onClick={() => handleContract(suit)}
                        disabled={loading}
                        data-testid={`mb-contract-${suit.toString()}-btn`}
                      >
                        {t('actions.contract', {
                          level: String(level),
                          suit: suitSymbolAt(suit, suit === 0 ? 'NT' : '?'),
                        })}
                      </button>
                    ))}
                  </>
                )}
                {isRoundEnd && !isGameEnd && (
                  <button type="button" className={btnSuccess} onClick={handleNextRound} disabled={loading}>
                    {t('actions.nextRound')}
                  </button>
                )}
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={() => requestConfirm(handleReset)}
                  disabled={loading}
                >
                  {t('actions.reset')}
                </button>
                {!isGameEnd && (
                  <button type="button" className={btnDanger} onClick={handleGiveUp} disabled={loading}>
                    {t('actions.giveUp')}
                  </button>
                )}
              </div>
            }
          >
            {/* **ダミーは契約が決まると公開され、デクレアラーが操作する。** */}
            <div
              className="contents lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-2"
              data-testid="mb-card-layout"
            >
              {state.dummyHand.length > 0 && !humanIsDummy && (
                <div className="lg:col-start-1 lg:min-w-0" data-testid="mb-dummy">
                  <div className="text-ds-text-muted text-sm mb-1">
                    {t('header.dummyHand')}
                    {isHumanDummyTurn && <span className="ml-2 text-ds-accent">{t('header.dummyTurn')}</span>}
                  </div>
                  <div className="flex flex-nowrap gap-0">
                    {state.dummyHand.map((card, idx) => (
                      // disabled:opacity-50 の札は positioned 層で描かれ、出せる札の上に重なるので全札を relative にして DOM 順で重ねる
                      <button
                        key={`dummy-${card.design}-${card.value}-${idx}`}
                        type="button"
                        onClick={() => handlePlay(idx)}
                        disabled={loading || !isHumanDummyTurn || !legalRing.has(idx)}
                        aria-label={t('actions.playDummyAria', { card: cardAlt(card) })}
                        className={`relative disabled:opacity-50 sm:focus-visible:z-10 ${
                          isHumanDummyTurn && legalRing.has(idx) ? 'rounded-lg ring-2 ring-ds-success' : ''
                        }`}
                        style={{
                          marginLeft:
                            idx > 0
                              ? isLargeDesktop
                                ? -(playCardWidth - COMPACT_CARD_EDGE_PX)
                                : -Math.round(cardWidth * 0.55)
                              : undefined,
                        }}
                      >
                        <CardImage card={card} width={isLargeDesktop ? playCardWidth : cardWidth} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {human && human.cards.length > 0 && (
                <div
                  className={`${humanIsDummy ? 'lg:col-start-1' : 'lg:col-start-2'} lg:min-w-0`}
                  data-tutorial="mb-hand"
                  data-testid="mb-hand-area"
                >
                  <div className="text-ds-text-muted text-sm mb-1">
                    {t('header.you')}: {human.cardCount}
                    {humanIsDummy && <span className="ml-2 text-ds-accent">{t('header.cpuOperatedDummy')}</span>}
                    {isHumanTurn && !isHumanDummyTurn && (
                      <span className="ml-2 text-ds-accent">{t('header.yourTurn')}</span>
                    )}
                  </div>
                  <div className={`flex ${isLargeDesktop ? 'flex-nowrap gap-0' : 'flex-wrap gap-2'}`}>
                    {human.cards.map((card, idx) => (
                      // ダミーと同じく全札を relative にして DOM 順で重ねる。無いと出せない札が出せる札の端を覆う (#12037)
                      <button
                        key={`${card.design}-${card.value}-${idx}`}
                        type="button"
                        onClick={() => handlePlay(idx)}
                        disabled={loading || !isHumanTurn || isHumanDummyTurn || !legalRing.has(idx)}
                        aria-label={t('actions.playAria', { card: cardAlt(card) })}
                        className={`relative disabled:opacity-50 sm:focus-visible:z-10 ${
                          !isHumanDummyTurn && legalRing.has(idx) ? 'rounded-lg ring-2 ring-ds-success' : ''
                        }`}
                        style={{
                          marginLeft: isLargeDesktop && idx > 0 ? -(playCardWidth - COMPACT_CARD_EDGE_PX) : undefined,
                        }}
                      >
                        <CardImage card={card} width={isLargeDesktop ? playCardWidth : cardWidth} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </GameFooter>

          <ActionLogSection
            isEndPhase={isGameEnd}
            actionLog={actionLog}
            showActionLog={showActionLog}
            hideActionLog={hideActionLog}
          />
        </>
      )}
    </GamePageShell>
  );
}

/** Minibridge page wrapped with TutorialProvider. */
/**
 * Tailwind classes for the seat's team chip. `bg-ds-surface` は不透明で、
 * 席カードの `bg-black/30` の上でもコントラストが felt の色に左右されない
 * ——DESIGN.md の opacity ルール（WhistPage の teamBadgeClass と同じ理由）。
 */
function teamTagClass(isAlly: boolean): string {
  const base = 'inline-block rounded border px-1.5 py-0.5 text-xs font-medium bg-ds-surface';
  return isAlly ? `${base} border-ds-info text-ds-info` : `${base} border-ds-border-subtle text-ds-text-muted`;
}

export const MinibridgePage = withTutorial(MinibridgePageContent, 'minibridge', MINIBRIDGE_TUTORIAL_STEPS);
