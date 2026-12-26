import { useCallback, useEffect, useMemo, useState } from 'react';
import { brusquembilleApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardNavShortcutsPanel } from '../components/CardNavShortcutsPanel';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { RotatedTrumpStock } from '../components/RotatedTrumpStock';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { TrickDisplay } from '../components/TrickDisplay';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCardKeyboardNav } from '../hooks/useCardKeyboardNav';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { btnSuccess } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { BrusquembilleResponse } from '../types/card';
import { BrusquembillePhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { BRUSQUEMBILLE_HELP, parseBrusquembilleCommand } from '../utils/cli/commands/brusquembilleCommands';
import { formatBrusquembilleState } from '../utils/cli/formatters/brusquembilleFormatter';
import { isRequestedHint } from '../utils/hintRequest';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Tutorial steps for the Brusquembille page. */
const BRUSQUEMBILLE_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="brusquembille-trump"]',
    messageKey: 'tutorial.trump',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="brusquembille-trick"]',
    messageKey: 'tutorial.trick',
    placement: 'bottom',
    advanceOn: 'next',
  },
  { target: '[data-tutorial="brusquembille-hand"]', messageKey: 'tutorial.hand', placement: 'top', advanceOn: 'next' },
  {
    target: '[data-tutorial="brusquembille-score"]',
    messageKey: 'tutorial.score',
    placement: 'bottom',
    advanceOn: 'next',
  },
];

/** Table sizes Brusquembille supports (the domain enforces the same range). */
const BRUSQUEMBILLE_SEAT_OPTIONS = [2, 3, 4, 5];
/** Default table size, matching `BrusquembilleDefaultPlayerCnt`. */
const BRUSQUEMBILLE_DEFAULT_SEATS = 2;

/**
 * Inner content for the Brusquembille page (wrapped by `withTutorial` below).
 *
 * Renders the 2-5 player French trick-taking game with a face-up trump card
 * on a 32-card pack (7-8-9-10-J-Q-K-A).
 *
 * **Two phases.** While the stock lasts any card is legal; once the stock and
 * the face-up trump are gone, following the led suit becomes compulsory if the
 * player holds it. The backend decides this — the page renders whatever
 * `validIndices` says rather than reimplementing the rule.
 *
 * Per-card point values are A=11, **10**=10, K=4, Q=3, J=2 (total 120), and the
 * intra-suit order is A > **10** > K > Q > J > 9 > 8 > 7. Both differ from the
 * clone source (Briscola), which pays the 3 — a card this pack does not contain.
 * Players hold 3 cards, replenished from the stock after each trick; the game
 * ends when every hand is empty and the highest total wins.
 */
function BrusquembillePageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('brusquembille');
  const {
    state,
    loading,
    error,
    exec: dispatch,
    retry,
  } = useGameApi<BrusquembilleResponse, Parameters<typeof brusquembilleApi.exec>>(brusquembilleApi.exec);
  const { cardWidth } = useCardDimensions();
  const [playerCnt, setPlayerCnt] = useState(BRUSQUEMBILLE_DEFAULT_SEATS);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('brusquembille');

  // Initial reset on mount. **席数を必ず添える** —— 添えないと初回だけ
  // 既定の卓で始まり、リセットして初めて選んだ席数になる。
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-only; playerCnt is the initial value here.
  useEffect(() => {
    void dispatch('reset', undefined, { playerCnt });
  }, [dispatch]);

  const handleReset = useCallback(() => {
    hideActionLog();
    void dispatch('reset', undefined, { playerCnt });
  }, [dispatch, hideActionLog, playerCnt]);

  // **席数を選べなければ 2〜5 人卓は誰にも届かない。** ドメインが席数可変でも、
  // 入口が無ければ既定の 2 人卓しか始まらない。
  const handlePlayerCountChange = useCallback(
    (value: string) => {
      const n = Number(value);
      setPlayerCnt(n);
      void dispatch('reset', undefined, { playerCnt: n });
    },
    [dispatch],
  );

  const handlePlay = useCallback(
    (idx: number) => {
      if (
        loading ||
        state?.phase !== BrusquembillePhase.PLAY ||
        state.players[state.currentPlayerIdx]?.isHuman !== true ||
        (state.followRequired && !(state.validIndices ?? []).includes(idx))
      )
        return;
      void dispatch('play', idx);
    },
    [dispatch, loading, state],
  );

  const handleNext = useCallback(() => {
    void dispatch('next');
  }, [dispatch]);

  const handleHint = useCallback(() => {
    void dispatch('hint');
  }, [dispatch]);

  const cliConfig = useMemo(
    () => ({
      gameName: 'brusquembille' as const,
      parseCommand: parseBrusquembilleCommand,
      formatResponse: formatBrusquembilleState,
      helpText: BRUSQUEMBILLE_HELP,
    }),
    [],
  );
  const { handleCommand } = useCliGame(dispatch, cliConfig, state, { addInput, addOutput, addError, clearLog });

  // Keyboard hand selection: number keys highlight a card, Enter plays it,
  // Escape clears. Mouse/touch still plays a card directly on click.
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const isHumanTurnForKbd =
    state?.phase === BrusquembillePhase.PLAY && state.players[state.currentPlayerIdx]?.isHuman === true;
  const humanCardCountForKbd = state?.players.find((p) => p.isHuman)?.cards?.length ?? 0;
  // Drop any stale highlight when the turn or trick moves on.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the highlight whenever the turn/phase changes.
  useEffect(() => {
    setSelectedIdx(null);
  }, [state?.currentPlayerIdx, state?.phase]);
  const toggleSelect = useCallback((idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  }, []);
  const clearSelect = useCallback(() => setSelectedIdx(null), []);
  const confirmPlay = useCallback(() => {
    if (selectedIdx !== null) {
      handlePlay(selectedIdx);
      setSelectedIdx(null);
    }
  }, [selectedIdx, handlePlay]);
  useCardKeyboardNav({
    cardCount: humanCardCountForKbd,
    onToggle: toggleSelect,
    onConfirm: confirmPlay,
    onClear: clearSelect,
    enabled: !!isHumanTurnForKbd && !loading,
  });

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('brusquembille', state);

  if (!state) {
    return (
      <GameSkeleton gameKey="brusquembille" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 3 }} />
    );
  }

  const trumpLabel = (
    <span className="text-ds-text-muted text-sm" data-testid="brusquembille-trump-label">
      {state.trumpCard ? t('header.trump') : t('header.trumpNone')}
    </span>
  );

  // 合法手の判定はバックエンドに任せる。ここで規則を書き直すと二重管理になる。
  const validSet = new Set(state.validIndices ?? []);
  const isPlayable = (idx: number): boolean => validSet.size === 0 || validSet.has(idx);

  const human = state.players.find((p) => p.isHuman);
  // **卓は 2〜5 人。** 最初の 1 人だけを見ると、3 人以上の卓で 2 席目以降が
  // 画面から消える (#6611)。
  const cpus = state.players.filter((p) => !p.isHuman);
  const isPlayPhase = state.phase === BrusquembillePhase.PLAY;
  const isTrickEnd = state.phase === BrusquembillePhase.TRICK_END;
  const isGameEnd = state.phase === BrusquembillePhase.GAME_END || state.gameEndFlag;
  const isHumanTurn = isPlayPhase && state.players[state.currentPlayerIdx]?.isHuman === true;

  // 要求済みのサーバーヒント (hint コマンドの結果)。要求していなければ null。
  // 下の FrontendHintTooltip とは排他 -- どちらも同じ state.hint を出すので、
  // 要求したときは具体的なバナーだけを残す。
  // (真偽値ではなく値にしているのは、null チェックで state.hint を絞るため。)
  const serverHint = state.hint && isRequestedHint(state) ? state.hint : null;

  const phaseName = isGameEnd ? t('phase.gameEnd') : isTrickEnd ? t('phase.trickEnd') : t('phase.play');

  if (cliEnabled) {
    return (
      <GamePageShell
        title={tc('nav.brusquembille')}
        gameThemeBg={gameTheme.brusquembille.bg}
        phaseName={phaseName}
        isHumanTurn={isHumanTurn}
        gamePath="/brusquembille"
        gameEndFlag={!!state.gameEndFlag}
        winShow={isGameEnd && state.winnerIdx === 0}
        loading={loading}
        confirmOpen={confirmOpen}
        confirmReset={confirmReset}
        cancelReset={cancelReset}
        headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
      >
        <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
        <SettingsPanel
          title={tc('settings.title')}
          groups={[
            {
              items: [
                {
                  type: 'select',
                  id: 'playerCnt',
                  label: t('settings.playerCount'),
                  value: playerCnt,
                  options: BRUSQUEMBILLE_SEAT_OPTIONS.map((n) => ({ value: n, label: String(n) })),
                  onSelect: handlePlayerCountChange,
                },
                hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
              ],
            },
          ]}
        />
      </GamePageShell>
    );
  }

  const resultBanner = (() => {
    if (!isGameEnd) return null;
    const scores =
      state.players.length <= 2
        ? `${state.players[0]?.points ?? 0}-${state.players[1]?.points ?? 0}`
        : state.players.map((p) => p.points).join(' - ');
    const params = {
      p0: String(state.players[0]?.points ?? 0),
      p1: String(state.players[1]?.points ?? 0),
      scores,
    };
    if (state.winnerIdx === 0) return t('result.youWin', params);
    // **勝った席を名指しする。** `=== 1` だけを CPU の勝ちとすると、3〜5 人卓で
    // 席 2 以降が勝ったラウンドが全部「引き分け」に落ちる。引き分けは
    // `winnerIdx < 0` のときだけ ── CUI は最初からこの形 (gameEndCpu)。
    if (state.winnerIdx > 0) {
      // 2 人卓は CPU が 1 人しかいないので席番号を出さない (従来の文言のまま)。
      if (cpus.length <= 1) return t('result.cpuWin', params);
      return t('result.cpuWinSeat', { seat: String(state.winnerIdx), scores });
    }
    return t('result.tie', params);
  })();

  return (
    <GamePageShell
      title={tc('nav.brusquembille')}
      gameThemeBg={gameTheme.brusquembille.bg}
      phaseName={phaseName}
      isHumanTurn={isHumanTurn}
      gamePath="/brusquembille"
      gameEndFlag={!!state.gameEndFlag}
      winShow={isGameEnd && state.winnerIdx === 0}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
    >
      <div className="flex-1 overflow-y-auto pt-3 px-4 lg:px-8">
        <div className="text-ds-text-primary text-center mb-3" data-tutorial="brusquembille-score">
          <span className="mr-4">
            {t('header.trick')}: {state.trickNumber}
          </span>
          <span className="mr-4">
            {t('header.stock')}: {state.stockRemaining}
          </span>
          <span>
            {t('header.points')} — {t('header.you')}: {human?.points ?? 0}
            {cpus.map((p) => (
              <span key={p.id}>
                {' / '}
                {t('header.cpu')}
                {cpus.length > 1 ? ` ${p.id.toString()}` : ''}: {p.points}
              </span>
            ))}
          </span>
        </div>

        {/* CPU info + trump card */}
        <div className="flex flex-wrap items-start gap-4 mb-4">
          {cpus.map((p) => (
            <div
              key={p.id}
              className="p-2 rounded bg-black/30 text-ds-text-muted text-sm"
              data-testid={`brusquembille-cpu-${p.id}`}
            >
              {t('header.cpu')}
              {cpus.length > 1 ? ` ${p.id.toString()}` : ''}: {p.cardCount} / {t('header.tricks')}: {p.trickCount}
            </div>
          ))}
          <div
            className="flex items-center gap-2 rounded bg-black/30 p-2"
            data-testid="brusquembille-stock"
            data-tutorial="brusquembille-trump"
          >
            {state.trumpCard ? (
              <RotatedTrumpStock
                label={trumpLabel}
                trumpCard={<AnimatedCard card={state.trumpCard} width={Math.round(cardWidth * 0.7)} />}
                stockRemaining={state.stockRemaining}
                cardWidth={cardWidth}
                deckTestId="brusquembille-stock-deck"
              />
            ) : (
              trumpLabel
            )}
          </div>
        </div>

        {/* Current trick */}
        <TrickDisplay
          currentTrick={state.currentTrick}
          players={state.players}
          cardWidth={cardWidth}
          label={t('currentTrick')}
          winnerIdx={isTrickEnd ? state.leadPlayerIdx : undefined}
          winnerLabel={t('trickWinnerBadge')}
          dataTutorial="brusquembille-trick"
        />

        {/* Result banner */}
        {resultBanner && (
          <div className="text-center text-xl my-4 text-ds-accent font-semibold" role="status">
            {resultBanner}
          </div>
        )}

        <GameMessageBox message={state.message} messageCode={state.messageCode} messageParams={state.messageParams} />
        <ErrorAlert message={error} onRetry={retry} />

        <div role="status" aria-live="polite" aria-atomic="true">
          {state.followRequired && isHumanTurn && (
            <p
              id="brusquembille-follow-guidance"
              className="my-2 rounded bg-ds-surface p-2 text-sm text-ds-text-primary"
              data-testid="brusquembille-follow-guidance"
            >
              {t('accessibility.followRequired')}
            </p>
          )}
        </div>

        {/* Human hand */}
        {human && human.cards.length > 0 && (
          <div className="mt-4" data-tutorial="brusquembille-hand">
            <div className="text-ds-text-muted text-sm mb-1">
              {t('header.you')}: {human.cardCount} / {t('header.tricks')}: {human.trickCount}
            </div>
            <div className="flex flex-wrap gap-2">
              {human.cards.map((card, idx) => (
                <button
                  key={`${card.design}-${card.value}-${idx}`}
                  type="button"
                  onClick={() => handlePlay(idx)}
                  // **合法手だけ押せる。** 山札が尽きた後は追従義務があるので、
                  // 手札に出せない札が生まれる。押せるように見せて実行時にだけ
                  // 拒否すると、プレイヤーには理由の無いエラーに見える。
                  // 合法かどうかはバックエンドが決める (validIndices)。
                  aria-disabled={loading || !isHumanTurn || !isPlayable(idx) ? 'true' : undefined}
                  aria-describedby={
                    state.followRequired && isHumanTurn && !isPlayable(idx)
                      ? 'brusquembille-follow-guidance'
                      : undefined
                  }
                  aria-label={tc('card.play', { card: cardAlt(card) })}
                  aria-pressed={selectedIdx === idx}
                  className={`rounded ${loading || !isHumanTurn || !isPlayable(idx) ? 'opacity-50' : ''} ${
                    selectedIdx === idx ? 'ring-2 ring-ds-accent -translate-y-1 transition-transform' : ''
                  }`}
                >
                  <AnimatedCard card={card} width={cardWidth} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Server hint text (populated by the hint command). */}
        {serverHint && (
          <p className="mt-3 text-sm text-ds-accent" data-testid="brusquembille-hint">
            {t('hint.available')}: {t(`hint.${serverHint.reason}`)}
            {serverHint.cardIndex !== undefined && ` ${t('hint.card', { index: serverHint.cardIndex })}`}
          </p>
        )}

        {/* Phase-specific controls */}
        <div className="mt-4 flex flex-wrap gap-2">
          {isTrickEnd && (
            <button type="button" className={btnSuccess} onClick={handleNext} disabled={loading}>
              {t('actions.next')}
            </button>
          )}
          {isHumanTurn && (
            <button type="button" className={btnSuccess} onClick={handleHint} disabled={loading}>
              {t('actions.hint')}
            </button>
          )}
          {/* 決着後は失うものが無いので確認を挟まない ── 共通ボタンに任せる (#5608)。 */}
          <GameResetButton
            isGameEnd={isGameEnd}
            onReset={handleReset}
            requestConfirm={requestConfirm}
            loading={loading}
          />
        </div>
      </div>

      {/*
       * Single hint surface: the server hint (requested with the `hint` command and
       * evaluated against the real game state) and the frontend heuristic tooltip are
       * mutually exclusive. When the player has explicitly asked the backend, that
       * answer supersedes the local approximation so the two can never contradict
       * each other on screen (#4753 -- CassinoPage.tsx uses the same pattern).
       */}
      {!serverHint && <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />}

      <SettingsPanel
        title={tc('settings.title')}
        groups={[
          {
            items: [
              {
                type: 'select',
                id: 'playerCnt',
                label: t('settings.playerCount'),
                value: playerCnt,
                options: BRUSQUEMBILLE_SEAT_OPTIONS.map((n) => ({ value: n, label: String(n) })),
                onSelect: handlePlayerCountChange,
              },
              hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
            ],
          },
        ]}
      />

      <ActionLogSection
        isEndPhase={isGameEnd}
        actionLog={actionLog}
        showActionLog={showActionLog}
        hideActionLog={hideActionLog}
      />
      {/* This page has no GameFooter, where the other 37 card-nav pages put the
          panel, so it sits after the action log instead — still last on the page. */}
      <CardNavShortcutsPanel data-testid="brusquembille-kbd-shortcuts" />
    </GamePageShell>
  );
}

/** Brusquembille page wrapped with TutorialProvider. */
export const BrusquembillePage = withTutorial(BrusquembillePageContent, 'brusquembille', BRUSQUEMBILLE_TUTORIAL_STEPS);
