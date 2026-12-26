import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { shamrocksApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardImage } from '../components/CardImage';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useGiveUpConfirm } from '../hooks/useGiveUpConfirm';
import { useMountReset } from '../hooks/useMountReset';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { useShamrocksStats } from '../hooks/useShamrocksStats';
import { btnPrimary, btnSecondary, btnSuccess } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, ShamrocksResponse } from '../types/card';
import { ShamrocksPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseShamrocksCommand, SHAMROCKS_HELP, type ShamrocksCliArgs } from '../utils/cli/commands/shamrocksCommands';
import { formatShamrocksState } from '../utils/cli/formatters/shamrocksFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Shamrocks tutorial step definitions. */
const LL_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="ll-foundation"]',
    messageKey: 'tutorial.foundation',
    placement: 'bottom',
    advanceOn: 'next',
  },
  { target: '[data-tutorial="ll-fans"]', messageKey: 'tutorial.fan', placement: 'top', advanceOn: 'next' },
  {
    target: '[data-tutorial="ll-action-buttons"]',
    messageKey: 'tutorial.actionButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ll-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Maps numeric Shamrocks phases to i18n phase-label keys. */
const LL_PHASE_KEYS: Readonly<Record<number, string>> = {
  [ShamrocksPhase.PLAYING]: 'playing',
  [ShamrocksPhase.GAME_CLEAR]: 'gameClear',
  [ShamrocksPhase.GAME_OVER]: 'gameOver',
};

/** Renders the Shamrocks game page. */
export const ShamrocksPage = withTutorial(ShamrocksPageContent, 'shamrocks', LL_TUTORIAL_STEPS);

/** Inner content of the Shamrocks page, wrapped by TutorialProvider. */
function ShamrocksPageContent() {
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
  } = useGamePageSetup('shamrocks');
  const { state, loading, error, exec, retry } = useGameApi(shamrocksApi.exec);
  // **ギブアップは取り消せない。**リセットには確認が挟まるのに、同じフッターの
  // ギブアップは即座に対局を打ち切っていた ── 誤タップへの保護がリセットより
  // 薄かった (#6475)。47 ページが既に使っている `useGiveUpConfirm` に揃える。
  const handleGiveUp = useCallback(() => {
    exec('giveup');
  }, [exec]);
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);
  const [selected, setSelected] = useState<number | null>(null);
  const { stats, recordClear, markPlaying, resetStats } = useShamrocksStats();
  // Whether the last hint's suggested move is currently highlighted on the board.
  // The move coordinates themselves come from `state.hint` (set by the server on a
  // `hint` command); this flag just gates the rings so they only show after the
  // player asks for a hint, then auto-dismiss.
  const [showHint, setShowHint] = useState(false);
  const hintTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!state) return;
    if (state.phase === ShamrocksPhase.GAME_CLEAR && !stats.clearRecorded) recordClear(state.moveCount);
    if (state.phase === ShamrocksPhase.PLAYING && stats.clearRecorded) markPlaying();
  }, [state, stats.clearRecorded, recordClear, markPlaying]);

  useMountReset(exec);

  // Clear a stale source selection (and any hint highlight) whenever the board
  // changes (move, undo, auto-complete) so a selected/hinted index can't
  // point at a different fan.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps are the change-trigger, not read in the body.
  useEffect(() => {
    setSelected(null);
    setShowHint(false);
  }, [state?.moveCount]);

  // Cancel a pending hint auto-dismiss timer on unmount.
  useEffect(() => () => window.clearTimeout(hintTimerRef.current ?? undefined), []);

  const phaseNames = usePhaseNames('shamrocks', LL_PHASE_KEYS);
  const { cardWidth } = useCardDimensions();
  const w = Math.round(cardWidth * 0.6);

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('shamrocks', state);

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('shamrocks');
  const cliConfig: CliGameConfig<ShamrocksResponse, ShamrocksCliArgs> = useMemo(
    () => ({
      gameName: 'shamrocks',
      parseCommand: (input: string) => parseShamrocksCommand(input, state ?? undefined),
      formatResponse: formatShamrocksState,
      helpText: SHAMROCKS_HELP,
    }),
    [state],
  );
  const { handleCommand } = useCliGame(exec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  if (!state) return <GameSkeleton gameKey="shamrocks" layout={{ kind: 'tableau', topRow: 4, tableau: 9 }} />;

  const isClear = state.phase === ShamrocksPhase.GAME_CLEAR;
  const isOver = state.phase === ShamrocksPhase.GAME_OVER;
  const isEnd = isClear || isOver;
  const canAct = !isEnd;

  // **どの扇が動かせるかは、ヒント (4秒で消える) を押さないと分からなかった** (#5678)。
  // 同バッチの他ゲームと同じく「押す前に分かる」形にする。ヒントの強調とは別の
  // 控えめなリングにして、推奨手と混ざらないようにする。
  const movableFans = new Set(Object.keys(state.legalTargets).map((key) => Number(key.slice('fan-'.length))));
  const hasLegalMove = Object.keys(state.legalTargets).length > 0;
  // **Shamrocks はリディールを持たない。** 合法手が尽きた時点でそれが詰みで、
  // 集め直して続ける道は無い。ラ・ベル・リュシー版はここを redealsLeft > 0 で
  // 出し分けていたが、この盤ではリディール自体が存在しないので分岐も要らない。
  const deadlocked = canAct && !hasLegalMove;
  const phaseName = phaseNames[state.phase] ?? '';

  const handleReset = () => {
    hideActionLog();
    setSelected(null);
    // A reset keeps moveCount unchanged from a fresh board, so the
    // board-change effect may not fire — clear any stale hint highlight here.
    setShowHint(false);
    window.clearTimeout(hintTimerRef.current ?? undefined);
    exec('reset');
  };

  // Ask the server for a hint, then highlight the suggested move (source fan →
  // destination fan/foundation) for a few seconds. Does not execute the move.
  const handleHint = () => {
    exec('hint');
    setShowHint(true);
    window.clearTimeout(hintTimerRef.current ?? undefined);
    hintTimerRef.current = window.setTimeout(() => setShowHint(false), 4000);
  };

  // The move to highlight, only while the highlight is active.
  const hint = showHint ? state.hint : undefined;
  const hintFoundation = hint?.toFoundation === true;
  const foundationAcceptsSelected = (idx: number) =>
    selected !== null && state.legalTargets[`fan-${selected}`]?.foundation.includes(idx) === true;

  // Picking a fan: first click selects the source; second click moves to that fan.
  const pickFan = (idx: number) => {
    if (!canAct) return;
    if (selected === null) {
      if ((state.fans[idx]?.length ?? 0) > 0) setSelected(idx);
      return;
    }
    if (selected === idx) {
      setSelected(null);
      return;
    }
    exec('mf', selected, idx);
    setSelected(null);
  };

  const sendToFoundation = () => {
    if (selected === null) return;
    exec('ff', selected);
    setSelected(null);
  };

  /** Renders a fan as a small overlapping vertical pile; only the top is interactive. */
  const renderFan = (fan: Card[], idx: number) => {
    const isHintSource = hint?.fromFan === idx;
    const isHintDest = hint !== undefined && !hintFoundation && hint.toFan === idx;
    const topCard = fan.at(-1);
    // **リングは 1 つだけ選ぶ。** Tailwind の ring-* は同じ box-shadow 変数を
    // 共有するので重ねられない —— 連結すると、生成された CSS の順序で
    // どちらが勝つかが決まり、選択中かつ移動可能な扇 (ふつうに起きる組み合わせ)
    // で選択リングが黙って消える。優先順は ヒント > 選択中 > 移動可能。
    // 移動可能は 1px、ヒントは 2px + パルスで強さを分ける。
    const ring = isHintSource
      ? ' ring-2 ring-ds-info motion-safe:animate-pulse'
      : isHintDest
        ? ' ring-2 ring-ds-success motion-safe:animate-pulse'
        : selected === idx
          ? ' ring-2 ring-ds-warning'
          : movableFans.has(idx)
            ? ' ring-1 ring-ds-success'
            : '';
    return (
      <button
        type="button"
        key={`fan-${idx}`}
        className={`relative flex min-h-[44px] min-w-[44px] flex-col items-center justify-center rounded p-1${ring} ${canAct ? 'cursor-pointer' : ''}`}
        style={{ minHeight: Math.max(44, Math.round(w * 1.4)) }}
        onClick={canAct ? () => pickFan(idx) : undefined}
        disabled={!canAct}
        aria-label={
          topCard ? t('fanAriaLabel', { index: idx, card: cardAlt(topCard) }) : t('emptyFanAriaLabel', { index: idx })
        }
        aria-pressed={selected === idx}
        data-testid={`fan-${idx}`}
        data-movable={movableFans.has(idx) ? 'true' : undefined}
        data-hint-source={isHintSource ? 'true' : undefined}
        data-hint-dest={isHintDest ? 'true' : undefined}
      >
        {fan.length === 0 ? (
          <div
            className="rounded border border-dashed border-white/25 bg-black/20"
            style={{ width: w, height: Math.round(w * 1.4) }}
            title={t('empty')}
          />
        ) : (
          fan.map((c, i) => (
            <div key={`fan-${idx}-${i}`} style={{ marginTop: i === 0 ? 0 : -Math.round(w * 1.0) }}>
              <CardImage card={c} width={w} />
            </div>
          ))
        )}
      </button>
    );
  };

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.shamrocks')}
      gameThemeBg={gameTheme.shamrocks.bg}
      phaseName={phaseName}
      gamePath="/shamrocks"
      gameEndFlag={isEnd}
      winShow={isClear}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      giveUpConfirmOpen={giveUpConfirmOpen}
      confirmGiveUp={confirmGiveUp}
      cancelGiveUp={cancelGiveUp}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
    >
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          {settingsPanel}
        </>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto pt-3 px-3 lg:px-8">
            {/* Foundations */}
            <div className="mb-3" data-tutorial="ll-foundation">
              <span className="text-ds-text-muted text-[11px]">{t('foundation')}</span>
              <div
                className={`flex gap-1 mt-0.5 rounded${hintFoundation ? ' ring-2 ring-ds-success motion-safe:animate-pulse p-1' : ''}`}
                data-testid="ll-foundation-row"
                data-hint-foundation={hintFoundation ? 'true' : undefined}
              >
                {state.foundation.map((pile, i) => {
                  const topCard = pile.at(-1);
                  return (
                    <button
                      type="button"
                      key={`fnd-${i}`}
                      className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded ${foundationAcceptsSelected(i) ? 'ring-1 ring-ds-success cursor-pointer' : ''}`}
                      onClick={foundationAcceptsSelected(i) ? sendToFoundation : undefined}
                      disabled={!canAct || !foundationAcceptsSelected(i)}
                      aria-label={
                        topCard
                          ? t('foundationAriaLabel', { card: cardAlt(topCard) })
                          : t('emptyFoundationAriaLabel', { index: i })
                      }
                      data-testid={`foundation-${i}`}
                    >
                      {topCard ? (
                        <CardImage card={topCard} width={w} />
                      ) : (
                        <div
                          className="rounded border border-dashed border-white/25 bg-black/20"
                          style={{ width: w, height: Math.round(w * 1.4) }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fans */}
            <div className="overflow-x-auto">
              <div
                className="grid w-max grid-cols-[repeat(9,max-content)] gap-1"
                data-tutorial="ll-fans"
                data-testid="ll-fans"
              >
                {state.fans.map((fan, i) => renderFan(fan, i))}
              </div>
            </div>

            <div className="mt-2 text-ds-text-muted text-xs">{t('moveCount', { count: state.moveCount })}</div>
            <section
              aria-label={t('stats.title')}
              className="my-3 rounded-lg bg-ds-surface p-3 text-sm text-ds-text-primary"
            >
              <h2 className="font-semibold">{t('stats.title')}</h2>
              <p>{t('stats.games', { count: stats.games })}</p>
              <p>{t('stats.averageMoves', { count: stats.games ? Math.round(stats.moves / stats.games) : 0 })}</p>
              <button type="button" className={btnSecondary} onClick={resetStats}>
                {t('stats.clear')}
              </button>
            </section>
            {deadlocked && (
              <div
                className="mt-1 flex items-center gap-2 text-ds-error-text text-sm font-medium"
                role="status"
                data-testid="ll-deadlock-banner"
              >
                <span>{t('stuckDeadlock')}</span>
              </div>
            )}
            {canAct && (
              <div className="mt-1 text-ds-text-primary text-xs">
                {selected === null ? t('selectSource') : t('selectDestination')}
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            {settingsPanel}

            <ActionLogSection
              isEndPhase={isEnd}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          <GameFooter className={`${gameTheme.shamrocks.footer} px-3 py-2.5`}>
            <ErrorAlert message={error} onRetry={retry} />
            <div className="flex flex-wrap gap-2 items-center">
              <div className="flex flex-wrap gap-2 items-center" data-tutorial="ll-action-buttons">
                {canAct && (
                  <button
                    type="button"
                    className={btnSuccess}
                    onClick={() => exec('ac')}
                    disabled={loading}
                    data-testid="autocomplete-button"
                  >
                    {t('autoComplete')}
                  </button>
                )}
                {canAct && state.canUndo && (
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => exec('u')}
                    disabled={loading}
                    data-testid="undo-button"
                  >
                    {t('undo')}
                  </button>
                )}
                {canAct && (
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={handleHint}
                    disabled={loading}
                    data-testid="hint-button"
                  >
                    {t('hint')}
                  </button>
                )}
              </div>
              {canAct && (
                <button
                  type="button"
                  className={`${btnSecondary}${deadlocked ? ' motion-safe:animate-pulse' : ''}`}
                  onClick={confirmGiveUpAction}
                  disabled={loading}
                  data-testid="giveup-button"
                >
                  {t('giveup')}
                </button>
              )}
              <GameResetButton
                isGameEnd={isEnd}
                onReset={handleReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="ll-reset-button"
              />
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
