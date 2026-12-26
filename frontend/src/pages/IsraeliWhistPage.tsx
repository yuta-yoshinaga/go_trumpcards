import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { israeliwhistApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardImage } from '../components/CardImage';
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
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { btnDanger, btnPrimary, btnSuccess, btnWarning } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { IsraeliWhistPlayer, IsraeliWhistResponse } from '../types/card';
import { IsraeliWhistPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt, suitSymbolAt } from '../utils/cardAlt';
import { ISRAELIWHIST_HELP, parseIsraeliWhistCommand } from '../utils/cli/commands/israeliwhistCommands';
import { formatIsraeliWhistState } from '../utils/cli/formatters/israeliwhistFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { formatSignedDelta } from '../utils/formatSignedDelta';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Tricks per round (thirteen cards each). */
const TRICKS_PER_ROUND = 13;

/** The four suits, in the order the auction buttons are offered. */
type Suit = 1 | 2 | 3 | 4;
const SUITS: readonly Suit[] = [1, 2, 3, 4];
const SUIT_TRANSLATION_KEYS: Readonly<Record<Suit, string>> = {
  1: 'common.suit.spade',
  2: 'common.suit.club',
  3: 'common.suit.heart',
  4: 'common.suit.diamond',
};

/** The auction opens at five. */
const AUCTION_MIN = 5;

/**
 * Bidding rank of each suit (sync: `israeliWhistSuitRank` in
 * `internal/domain/IsraeliWhist.go`): ♣ < ♦ < ♥ < ♠.
 *
 * **Deliberately not the `CardDesign` constant order** (♠1 ♣2 ♥3 ♦4) — comparing
 * the raw codes would make diamonds the strongest bid.
 */
const SUIT_BID_RANK: Readonly<Record<number, number>> = { 2: 1, 4: 2, 3: 3, 1: 4 };

/**
 * The lowest call in `suit` that would actually beat the standing bid.
 *
 * The server accepts an equal trick count **only** when the new suit outranks
 * the standing one, so a suit that does not outrank it has to go a trick
 * higher. Offering the same number for all four suits would send calls the
 * server rejects — and once ♠ is standing, every one of them.
 */
function minBidForSuit(suit: number, highBid: number, highSuit: number): number {
  if (highBid === 0) return AUCTION_MIN;
  const outranks = (SUIT_BID_RANK[suit] ?? 0) > (SUIT_BID_RANK[highSuit] ?? 0);
  return outranks ? highBid : highBid + 1;
}

/** Every call a player may make in the second round. */
const BIDS: readonly number[] = Array.from({ length: TRICKS_PER_ROUND + 1 }, (_, i) => i);

/** Guided tutorial steps (the two bidding rounds, scoring, seats, hand). */
const ISRAELIWHIST_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="iw-score"]', messageKey: 'tutorial.score', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="iw-actions"]', messageKey: 'tutorial.twoStage', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="iw-seats"]', messageKey: 'tutorial.seats', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="iw-hand"]', messageKey: 'tutorial.hand', placement: 'top', advanceOn: 'next' },
];

/**
 * Inner content for the Israeli Whist page (wrapped by `withTutorial`).
 *
 * Renders the Israeli two-stage bidder: 52 cards, four players each for
 * themselves, thirteen apiece. **Bidding happens twice** — an auction settles
 * trump and a quota for whoever wins it, and then everyone calls their own
 * target separately — so the page keeps both rounds' state visible on every
 * seat rather than replacing one with the other. Calls the server is certain
 * to reject (below the winner's quota, or the one that would make the total
 * 13) are disabled rather than offered and refused.
 */
function IsraeliWhistPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('israeliwhist');
  const {
    state,
    loading,
    error,
    exec: dispatch,
    retry,
  } = useGameApi<IsraeliWhistResponse, Parameters<typeof israeliwhistApi.exec>>(israeliwhistApi.exec);
  const { cardWidth, isMobile } = useCardDimensions();
  const { hint, hintEnabled, setHintEnabled } = useGameHint('israeliwhist', state);
  const previousStateRef = useRef<IsraeliWhistResponse | null>(null);
  const [cpuBidAnnouncement, setCpuBidAnnouncement] = useState('');

  useEffect(() => {
    if (!state) return;
    const previous = previousStateRef.current;
    previousStateRef.current = state;
    if (!previous) return;
    if (state.roundNumber !== previous.roundNumber) return;

    const announcements = state.players.flatMap((player, index) => {
      if (player.isHuman) return [];
      const before = previous.players[index];
      if (!before) return [];
      const playerName = t('header.cpu', { idx: String(player.id) });
      const messages: string[] = [];
      if (!before.passed && player.passed) {
        messages.push(t('announcements.cpuPassed', { player: playerName }));
      }
      if (player.auctionBid >= 0 && player.auctionBid !== before.auctionBid) {
        messages.push(t('announcements.cpuAuctionBid', { player: playerName, n: String(player.auctionBid) }));
      }
      if (player.bid >= 0 && player.bid !== before.bid) {
        messages.push(t('announcements.cpuBid', { player: playerName, n: player.bid, count: player.bid }));
      }
      return messages;
    });
    if (announcements.length === 0) return;
    setCpuBidAnnouncement(announcements.join(t('listSeparator')));
  }, [state, t]);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('israeliwhist');
  const cliConfig: CliGameConfig<IsraeliWhistResponse, Parameters<typeof israeliwhistApi.exec>> = useMemo(
    () => ({
      gameName: 'israeliwhist',
      parseCommand: parseIsraeliWhistCommand,
      formatResponse: formatIsraeliWhistState,
      helpText: ISRAELIWHIST_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(dispatch, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(dispatch);

  const handleReset = useCallback(() => {
    hideActionLog();
    void dispatch('reset');
  }, [dispatch, hideActionLog]);

  const handlePlay = useCallback(
    (idx: number) => {
      void dispatch('play', idx);
    },
    [dispatch],
  );

  const handleAuction = useCallback(
    (bid: number, suit: number) => {
      void dispatch('auction', undefined, undefined, suit, bid);
    },
    [dispatch],
  );

  const handleAuctionPass = useCallback(() => {
    void dispatch('pass');
  }, [dispatch]);

  const handleBid = useCallback(
    (bid: number) => {
      void dispatch('bid', undefined, undefined, undefined, bid);
    },
    [dispatch],
  );

  const handleNextRound = useCallback(() => {
    void dispatch('next');
  }, [dispatch]);

  const handleGiveUp = useCallback(() => {
    void dispatch('giveup');
  }, [dispatch]);

  if (!state) {
    return (
      <GameSkeleton gameKey="israeliwhist" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 13 }} />
    );
  }

  const human = state.players.find((p) => p.isHuman);
  const isAuction = state.phase === IsraeliWhistPhase.AUCTION;
  const isBid = state.phase === IsraeliWhistPhase.BID;
  const isRoundEnd = state.phase === IsraeliWhistPhase.ROUND_END;
  const isGameEnd = state.phase === IsraeliWhistPhase.GAME_END || state.gameEndFlag;
  const humanPassed = state.players[0]?.passed === true;
  const isHumanAuctionTurn = isAuction && !isGameEnd && state.auctionPlayerIdx === 0 && !humanPassed;
  // **誰も入札しないまま最後の1人になったら降りられない。** 降りると切り札が
  // 決まらずラウンドを開始できないので、サーバが pass を拒否する。
  const mustBid = state.highBid === 0 && state.players.filter((p) => !p.passed).length === 1;
  const isHumanBidTurn = isBid && !isGameEnd && state.bidPlayerIdx === 0;
  const isHumanTurn =
    !isGameEnd && !isRoundEnd && !isAuction && !isBid && state.players[state.currentPlayerIdx]?.isHuman === true;

  const phaseName = isGameEnd
    ? t('phase.gameEnd')
    : isRoundEnd
      ? t('phase.roundEnd')
      : isAuction
        ? t('phase.auction')
        : isBid
          ? t('phase.bid')
          : t('phase.play');

  const legalRing = new Set(isHumanTurn ? state.validPlays : []);

  /** A seat's standing in the auction, which the calling round does not replace. */
  const roleStr = (p: IsraeliWhistPlayer): string => {
    if (p.id === state.declarerIdx) return t('role.declarer', { n: String(p.auctionBid) });
    return p.passed ? t('role.passed') : t('role.active');
  };

  const resultBanner = (() => {
    if (!isGameEnd) return null;
    if (state.winnerIdx === 0) return t('result.win', { score: String(state.players[0]?.totalScore ?? 0) });
    if (state.winnerIdx < 0) return t('result.tie');
    return t('result.lose', { idx: String(state.winnerIdx) });
  })();

  const messageBox = (
    <GameMessageBox message={state.message} messageCode={state.messageCode} messageParams={state.messageParams} />
  );

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, hintEnabled, setHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.israeliwhist')}
      gameThemeBg={gameTheme.israeliwhist.bg}
      phaseName={phaseName}
      isHumanTurn={isHumanTurn}
      gamePath="/israeliwhist"
      gameEndFlag={!!state.gameEndFlag}
      winShow={isGameEnd && state.winnerIdx === 0}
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
          <div className="flex-1 overflow-y-auto pt-3 px-4 lg:px-8">
            <div role="status" aria-live="polite" className="sr-only" data-testid="iw-cpu-bid-announcement">
              {cpuBidAnnouncement}
            </div>
            <div className="text-ds-text-primary text-center mb-2">
              <span className="mr-4" data-testid="iw-round">
                {t('header.round')}: {state.roundNumber}/{state.config.rounds}
              </span>
              <span className="mr-4" data-testid="iw-trick">
                {t('header.trick')}: {state.trickNumber + 1}/{TRICKS_PER_ROUND}
              </span>
              <span className="whitespace-nowrap" data-testid="iw-trump">
                {state.trumpSuit > 0
                  ? t('header.trump', { suit: suitSymbolAt(state.trumpSuit, '?'), n: String(state.highBid) })
                  : t('header.auction', {
                      n: String(state.highBid),
                      suit: suitSymbolAt(state.highSuit, '-'),
                    })}
              </span>
            </div>

            {/* **的中が2乗で跳ねることと全員一致の倍率は盤面から読めない。** */}
            <div
              className="mb-3 rounded bg-black/30 px-3 py-2 text-ds-text-muted text-sm text-center"
              data-testid="iw-score"
              data-tutorial="iw-score"
            >
              {t('header.scoreTable')}
            </div>

            {/* **2段階ぶんの状態を同時に出す。** 片方を消すとどちらの段か読めない。 */}
            <div className="flex flex-wrap justify-center gap-2 mb-4" data-tutorial="iw-seats">
              {state.players.map((p, playerIdx) => (
                <div
                  key={p.id}
                  className="rounded bg-black/30 px-3 py-2 text-sm text-ds-text-muted"
                  data-testid={`iw-seat-${p.id.toString()}`}
                >
                  <span className="text-ds-text-primary">
                    {p.isHuman ? t('header.you') : t('header.cpu', { idx: String(p.id) })}
                  </span>
                  {playerIdx === state.dealerIdx && <span className="ml-1 text-ds-accent">[{t('dealerBadge')}]</span>}
                  <span className="ml-1 text-ds-accent">[{roleStr(p)}]</span>
                  {': '}
                  {p.bid < 0 ? t('bid.none') : t('bid.value', { n: String(p.bid) })}
                  {' / '}
                  {t('header.took', { n: String(p.trickCount) })}
                  {' / '}
                  <span className="whitespace-nowrap">{t('header.total', { n: String(p.totalScore) })}</span>
                  {isRoundEnd && (
                    <span
                      className={`ml-2 ${p.roundScore < 0 ? 'text-ds-error-text' : 'text-ds-success'}`}
                      data-testid={`iw-round-delta-${p.id.toString()}`}
                    >
                      {t('header.roundDelta', { delta: formatSignedDelta(p.roundScore) })}
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div data-tutorial="iw-trick">
              <TrickDisplay
                currentTrick={state.currentTrick}
                players={state.players}
                cardWidth={cardWidth}
                label={t('currentTrick')}
              />
            </div>

            {/* **2 倍はこのゲームの起伏そのもの** (#5752)。畳まれたアクション
                ログを開かないと、点が普段の倍動いた理由が分からなかった。 */}
            {isRoundEnd && state.doubled === true && (
              <div
                className="my-3 rounded bg-ds-surface border border-ds-warning px-3 py-2 text-center text-ds-text-primary"
                role="status"
                data-testid="iw-doubled-banner"
              >
                {state.doubledAllExact ? t('doubled.allExact') : t('doubled.allMissed')}
              </div>
            )}

            {resultBanner && (
              <div className="text-center text-xl my-4 text-ds-accent font-semibold" role="status">
                {resultBanner}
              </div>
            )}

            {isMobile && messageBox}
            <ErrorAlert message={error} onRetry={retry} />

            {hintEnabled && hint && (
              <div className="mt-3 flex justify-center">
                <HintTooltip reason={t(hint.reason)} confidence={hint.confidence} />
              </div>
            )}

            {/* **ノルマ下限と禁止値はボタンの有効・無効にしか出ていなかった。**
                押せるボタンを探して下限を逆算するしかなく、読み上げでは 1 つずつ
                確かめることになる。CUI が出しているのと同じ 2 行を出す。 */}
            {isHumanBidTurn && (state.minimumBid > 0 || state.restrictedBid >= 0) && (
              <div className="mt-4 text-ds-text-muted text-sm" data-testid="iw-limits">
                {state.minimumBid > 0 && <div>{t('bidQuota', { n: state.minimumBid })}</div>}
                {state.restrictedBid >= 0 && <div>{t('bidRestricted', { n: state.restrictedBid })}</div>}
              </div>
            )}

            {settingsPanel}
          </div>

          <GameFooter
            message={isMobile ? undefined : messageBox}
            tall
            className="px-4 py-2"
            actions={
              <div className="flex flex-wrap gap-2" data-tutorial="iw-actions">
                {isHumanAuctionTurn && (
                  <>
                    {/* **入札は数とスートの両方で1つ。** スートごとにボタンを出す。 */}
                    {SUITS.map((suit) => {
                      // **スートごとに必要な数が違う。** 全部同じ数を送ると、
                      // 序列で負けるスートはサーバに拒否される。
                      const bid = minBidForSuit(suit, state.highBid, state.highSuit);
                      const barred = bid > TRICKS_PER_ROUND;
                      return (
                        <button
                          key={suit}
                          type="button"
                          className={btnWarning}
                          onClick={() => handleAuction(bid, suit)}
                          disabled={loading || barred}
                          aria-disabled={barred}
                          aria-label={t('actions.auction', {
                            n: String(bid),
                            suit: tc(SUIT_TRANSLATION_KEYS[suit]),
                          })}
                          data-testid={`iw-auction-${suit.toString()}-btn`}
                        >
                          {t('actions.auction', { n: String(bid), suit: suitSymbolAt(suit, '?') })}
                        </button>
                      );
                    })}
                    {/* **最後の1人は降りられない。** 押せないボタンを出さない。 */}
                    {mustBid ? (
                      <span className="self-center text-ds-text-muted text-sm" data-testid="iw-must-bid">
                        {t('mustBid')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={btnSuccess}
                        onClick={handleAuctionPass}
                        disabled={loading}
                        data-testid="iw-pass-btn"
                      >
                        {t('actions.pass')}
                      </button>
                    )}
                  </>
                )}
                {isHumanBidTurn &&
                  BIDS.map((bid) => {
                    // **サーバが必ず拒否する宣言は出さない。** 落札者のノルマ未満と、
                    // 合計が13になる値がそれにあたる。
                    const barred = bid < state.minimumBid || bid === state.restrictedBid;
                    return (
                      <button
                        key={bid}
                        type="button"
                        className={btnWarning}
                        onClick={() => handleBid(bid)}
                        disabled={loading || barred}
                        aria-disabled={barred}
                        data-testid={`iw-bid-${bid.toString()}-btn`}
                      >
                        {String(bid)}
                      </button>
                    );
                  })}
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
            {human && human.cards.length > 0 && (
              <div data-tutorial="iw-hand">
                <div className="text-ds-text-muted text-sm mb-1">
                  {t('header.you')}: {human.cardCount}
                </div>
                <div className={`flex flex-wrap ${isMobile ? 'gap-1' : 'gap-2'}`}>
                  {human.cards.map((card, idx) => {
                    const unplayable = isHumanTurn && !legalRing.has(idx);
                    return (
                      <button
                        key={`${card.design}-${card.value}-${idx}`}
                        type="button"
                        disabled={loading || !isHumanTurn}
                        onClick={() => {
                          if (!unplayable) handlePlay(idx);
                        }}
                        aria-disabled={unplayable || undefined}
                        aria-describedby={unplayable ? 'iw-play-unavailable' : undefined}
                        aria-label={t('actions.playAria', { card: cardAlt(card) })}
                        className={`disabled:opacity-50 disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:cursor-not-allowed ${legalRing.has(idx) ? 'rounded-lg ring-2 ring-ds-success' : ''}`}
                      >
                        <CardImage card={card} width={cardWidth} />
                      </button>
                    );
                  })}
                </div>
                <span id="iw-play-unavailable" className="sr-only">
                  {t('actions.playUnavailable')}
                </span>
              </div>
            )}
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

/** Israeli Whist page wrapped with TutorialProvider. */
export const IsraeliWhistPage = withTutorial(IsraeliWhistPageContent, 'israeliwhist', ISRAELIWHIST_TUTORIAL_STEPS);
