import { useCallback, useMemo, useState } from 'react';
import { sirtommyApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { LandscapeBanner } from '../components/LandscapeBanner';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { AnimatedCardBack } from '../components/motion/AnimatedCardBack';
import { StalemateEscapeButton } from '../components/StalemateEscapeButton';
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
import { btnDanger, btnOutline, btnSuccess, focusRingWhite } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { SirTommyResponse } from '../types/card';
import { SirTommyPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { valueName } from '../utils/cardUtils';
import type { CliGameConfig, CliParseResult } from '../utils/cli/types';
import { isRequestedHint } from '../utils/hintRequest';
import { hintCheckboxItem } from '../utils/settingsItems';

const FOUNDATION_CNT = 4;
const WASTE_CNT = 4;
const FOUNDATION_PILE_FULL = 13;

/**
 * Required rank to advance a foundation whose top card is `topValue` (or
 * `undefined` if the pile is empty). Every Sir Tommy foundation builds up one
 * rank at a time ignoring suit, and an empty pile can only be opened by an Ace
 * -- see `canPlaceOnFoundation` in `internal/domain/SirTommy.go`. Returns
 * `null` once the pile is complete and no further card may be placed.
 *
 * There is deliberately no per-foundation step and no mod-13 wraparound here:
 * that is Calculation's rule, and this page was derived from that one.
 */
export function sirtommyNextRank(topValue: number | undefined, pileLength: number): number | null {
  if (pileLength >= FOUNDATION_PILE_FULL) return null;
  return topValue === undefined ? 1 : topValue + 1;
}

/**
 * Return the upcoming ranks for the given foundation, starting from the next
 * required rank and including up to `maxLookAhead` (or until the pile would
 * be complete). Used for the "next cards" preview tooltip.
 */
export function sirtommyUpcomingRanks(topValue: number | undefined, pileLength: number, maxLookAhead = 6): number[] {
  const out: number[] = [];
  let v = topValue;
  let len = pileLength;
  for (let i = 0; i < maxLookAhead; i += 1) {
    const next = sirtommyNextRank(v, len);
    if (next === null) break;
    out.push(next);
    v = next;
    len += 1;
  }
  return out;
}

const CA_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="ca-foundations"]',
    messageKey: 'tutorial.foundations',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ca-stock-waste"]',
    messageKey: 'tutorial.stockWaste',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ca-controls"]',
    messageKey: 'tutorial.controls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ca-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

type ApiArgs = Parameters<typeof sirtommyApi.exec>;

type Source = { kind: 'stock' } | { kind: 'waste'; idx: number };

function parseSirTommyCommand(input: string): CliParseResult<ApiArgs> {
  const parts = input.trim().split(/\s+/);
  const cmd = parts[0]?.toLowerCase();
  switch (cmd) {
    case 'r':
    case 'reset':
      return { args: ['reset'] };
    case 'g':
    case 'giveup':
      return { args: ['giveup'] };
    case 'h':
    case 'hint':
      return { args: ['hint'] };
    case 'u':
    case 'undo':
      return { args: ['undo'] };
    case 'ac':
    case 'autocomplete':
      return { args: ['autocomplete'] };
    case 'l':
    case 'log':
      return { args: ['log'] };
    case 's': {
      if (parts.length < 3) return { error: 'Usage: s <f|w> <idx>' };
      const dest = parts[1];
      const idx = Number.parseInt(parts[2], 10);
      if (Number.isNaN(idx)) return { error: 'Invalid index' };
      if (dest === 'f') return { args: ['move', { zone: 'stock' }, { zone: 'foundation', idx }] };
      if (dest === 'w') return { args: ['move', { zone: 'stock' }, { zone: 'waste', idx }] };
      return { error: 'Invalid destination (f or w)' };
    }
    case 'w': {
      if (parts.length < 4 || parts[2] !== 'f') return { error: 'Usage: w <wIdx> f <fIdx>' };
      const wIdx = Number.parseInt(parts[1], 10);
      const fIdx = Number.parseInt(parts[3], 10);
      if (Number.isNaN(wIdx) || Number.isNaN(fIdx)) return { error: 'Invalid index' };
      return { args: ['move', { zone: 'waste', idx: wIdx }, { zone: 'foundation', idx: fIdx }] };
    }
    default:
      return { error: `Unknown command: ${cmd ?? ''}` };
  }
}

function formatSirTommyState(state: SirTommyResponse): string {
  const lines: string[] = [];
  const phase =
    state.phase === SirTommyPhase.GAME_CLEAR ? 'CLEAR' : state.phase === SirTommyPhase.GAME_OVER ? 'OVER' : 'Playing';
  lines.push(`Phase: ${phase} | Moves: ${state.moveCount} | Stock: ${state.stockCount}`);
  lines.push(
    `Foundations: ${state.foundations
      .map((pile, i) => {
        const top = pile[pile.length - 1];
        return top ? `F${i}:${top.design[0]}${top.value}(${pile.length}/${FOUNDATION_PILE_FULL})` : `F${i}:-`;
      })
      .join(' ')}`,
  );
  lines.push(
    `Wastes: ${state.wastes
      .map((pile, i) => {
        const top = pile[pile.length - 1];
        return top ? `W${i}:${top.design[0]}${top.value}(${pile.length})` : `W${i}:-`;
      })
      .join(' ')}`,
  );
  if (state.stockTop) lines.push(`Next: ${state.stockTop.design[0]}${state.stockTop.value}`);
  if (state.message) lines.push(state.message);
  return lines.join('\n');
}

export const SirTommyPage = withTutorial(SirTommyPageContent, 'sirtommy', CA_TUTORIAL_STEPS);
function SirTommyPageContent() {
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
  } = useGamePageSetup('sirtommy');
  const {
    state,
    loading,
    error,
    exec: runApi,
    retry,
  } = useGameApi<SirTommyResponse, ApiArgs>((...args) => sirtommyApi.exec(...args));

  useMountReset(runApi);

  const [source, setSource] = useState<Source | null>(null);

  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('sirtommy', state);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('sirtommy');
  const cliConfig: CliGameConfig<SirTommyResponse, ApiArgs> = useMemo(
    () => ({
      gameName: 'sirtommy',
      parseCommand: parseSirTommyCommand,
      formatResponse: formatSirTommyState,
      helpText: [
        's f <idx>        Move stock top to foundation <idx> (0..3)',
        's w <idx>        Move stock top to waste <idx> (0..3)',
        'w <wIdx> f <fIdx> Move waste top to foundation',
        'ac / autocomplete Auto-complete playable moves',
        'h / hint          Show hint',
        'u / undo          Undo last move',
        'g / giveup        Give up',
        'l / log           Show action log',
        'r / reset         New game',
      ],
    }),
    [],
  );
  const { handleCommand } = useCliGame(runApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const { cardWidth, cardHeight } = useCardDimensions();

  const handleManualReset = useCallback(() => {
    void runApi('reset');
    setSource(null);
  }, [runApi]);

  const handleGiveUp = useCallback(() => {
    void runApi('giveup');
    setSource(null);
  }, [runApi]);

  // Give-up is irreversible, so route both the button and the `g` key through
  // the confirm dialog — matching reset's guard (issue #2099).
  const confirmGiveUpAction = useGiveUpConfirm(handleGiveUp, requestGiveUpConfirm);

  const handleHint = useCallback(() => {
    void runApi('hint');
  }, [runApi]);

  const handleUndo = useCallback(() => {
    void runApi('undo');
    setSource(null);
  }, [runApi]);

  const handleAutoComplete = useCallback(() => {
    void runApi('autocomplete');
    setSource(null);
  }, [runApi]);

  const handleUndoEscape = useCallback(
    (n: number) => {
      void runApi('undo_n', undefined, undefined, n);
      setSource(null);
    },
    [runApi],
  );

  const playToFoundation = useCallback(
    (foundationIdx: number) => {
      if (source === null) return;
      if (source.kind === 'stock') {
        void runApi('move', { zone: 'stock' }, { zone: 'foundation', idx: foundationIdx });
      } else {
        void runApi('move', { zone: 'waste', idx: source.idx }, { zone: 'foundation', idx: foundationIdx });
      }
      setSource(null);
    },
    [runApi, source],
  );

  const playToWaste = useCallback(
    (wasteIdx: number) => {
      if (source?.kind !== 'stock') return;
      void runApi('move', { zone: 'stock' }, { zone: 'waste', idx: wasteIdx });
      setSource(null);
    },
    [runApi, source],
  );

  const handleSelectStock = useCallback(() => {
    if (source?.kind === 'stock') {
      setSource(null);
    } else {
      setSource({ kind: 'stock' });
    }
  }, [source]);

  const handleSelectWaste = useCallback(
    (idx: number) => {
      if (source?.kind === 'waste' && source.idx === idx) {
        setSource(null);
      } else {
        setSource({ kind: 'waste', idx });
      }
    },
    [source],
  );
  if (error) return <ErrorAlert message={error} onRetry={retry} />;

  if (!state) return <GameSkeleton gameKey="sirtommy" layout={{ kind: 'tableau', topRow: 6, tableau: 7 }} />;

  const isPlaying = state.phase === SirTommyPhase.PLAYING;
  const isGameClear = state.phase === SirTommyPhase.GAME_CLEAR;
  const isGameOver = state.phase === SirTommyPhase.GAME_OVER;
  const isEnded = isGameClear || isGameOver;
  const foundationCount = isGameOver ? state.foundations.reduce((sum, pile) => sum + pile.length, 0) : 0;

  const phaseName = isGameClear ? t('phase.gameClear') : isGameOver ? t('phase.gameOver') : t('phase.playing');

  const autoCompleteReady = state.stockCount === 0 && state.wastes.some((w) => w.length > 0) && !isEnded;

  const sourceIsStock = source?.kind === 'stock';
  const isWasteSelected = (idx: number) => source?.kind === 'waste' && source.idx === idx;
  // **押していない人にヒントを見せない。**#4483 以降 `Output()` が毎回
  // ヒントを載せるので、`state.hint` を直接読むと常時ハイライトになる (#4605)。
  // **門番はここ。**以降 `requestedHint` を見る箇所で再チェックしない ——
  // 二重に書くと、ゲートされていない別の変数に貼り付けても安全に見えてしまう
  // (#4608 のレビュー指摘)。
  const requestedHint = isRequestedHint(state) ? state.hint : undefined;
  // 置き場所の助言 (#5552) は移動元ではなく**置き先**のウェイストを指す。
  // 同じ wasteIdx を移動元として光らせると、逆の操作を勧めることになる。
  const hintPlacesOnWaste = requestedHint?.toZone === 'waste';
  const hintFoundation = requestedHint && !hintPlacesOnWaste ? requestedHint.foundationIdx : -1;
  const hintWaste = requestedHint?.fromZone === 'waste' && !hintPlacesOnWaste ? requestedHint.wasteIdx : -1;
  const hintWasteTarget = hintPlacesOnWaste ? (requestedHint?.wasteIdx ?? -1) : -1;
  const hintStock = requestedHint?.fromZone === 'stock';

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title', { ns: 'common' })}
      groups={[
        {
          items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.sirtommy')}
      gameThemeBg={gameTheme.sirtommy.bg}
      phaseName={phaseName}
      gamePath="/sirtommy"
      gameEndFlag={isEnded}
      winShow={isGameClear}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      giveUpConfirmOpen={giveUpConfirmOpen}
      confirmGiveUp={confirmGiveUp}
      cancelGiveUp={cancelGiveUp}
      headerExtra={
        <>
          <span>
            {t('moveCount')}: {state.moveCount}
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
          {settingsPanel}
          <LandscapeBanner message={t('landscapeBanner')} />

          <div className="flex-1 overflow-y-auto pt-3 px-2 sm:px-4 lg:px-8">
            <div className="mb-2 text-xs text-ds-text-muted">{t('foundations')}</div>
            <div className="flex gap-2 mb-5 flex-wrap" data-tutorial="ca-foundations">
              {Array.from({ length: FOUNDATION_CNT }, (_, idx) => {
                const pile = state.foundations[idx] ?? [];
                const top = pile[pile.length - 1];
                const isHint = hintFoundation === idx;
                const nextRank = sirtommyNextRank(top?.value, pile.length);
                const nextRankLabel = nextRank !== null ? valueName(nextRank) : null;
                const upcomingRanks = sirtommyUpcomingRanks(top?.value, pile.length);
                const upcomingLabel = upcomingRanks.map(valueName).join(' → ');
                return (
                  <div key={`f-${idx.toString()}`} className="flex flex-col items-center">
                    <button
                      type="button"
                      className={`flex flex-col items-center p-1 rounded ${focusRingWhite} ${isHint ? 'ring-2 ring-ds-success animate-pulse' : ''} ${source ? 'cursor-pointer' : 'cursor-default'}`}
                      onClick={() => playToFoundation(idx)}
                      disabled={!isPlaying || loading || source === null}
                      title={upcomingLabel ? t('upcomingRanksTooltip', { sequence: upcomingLabel }) : undefined}
                      aria-label={
                        top
                          ? nextRankLabel
                            ? t('foundationTopAria', { idx, card: cardAlt(top), rank: nextRankLabel })
                            : t('foundationCompleteTopAria', { idx, card: cardAlt(top) })
                          : t('foundationEmptyAria', { idx, rank: nextRankLabel })
                      }
                    >
                      <span className="text-[11px] mb-0.5 text-ds-text-muted">F{idx}</span>
                      <div className="relative" style={{ width: cardWidth, height: cardHeight }}>
                        {top ? (
                          <AnimatedCard card={top} width={cardWidth} />
                        ) : (
                          <div
                            style={{ width: cardWidth, height: cardHeight }}
                            className="rounded border-2 border-dashed border-white/30 flex items-center justify-center text-ds-text-muted text-xs"
                          >
                            {t('empty')}
                          </div>
                        )}
                        {nextRankLabel && (
                          <span
                            data-testid={`calc-foundation-next-${idx}`}
                            aria-hidden="true"
                            className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-md bg-black/60 text-ds-text-on-accent text-[10px] font-bold leading-none ring-1 ring-white/30"
                          >
                            {t('nextRankBadge', { rank: nextRankLabel })}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-ds-text-muted mt-0.5">
                        {pile.length}/{FOUNDATION_PILE_FULL}
                      </span>
                      {upcomingRanks.length > 1 && (
                        <span
                          data-testid={`calc-foundation-upcoming-${idx}`}
                          aria-hidden="true"
                          className="mt-0.5 text-[10px] leading-none text-ds-text-muted opacity-60"
                        >
                          {upcomingRanks.slice(1, 5).map(valueName).join('·')}
                        </span>
                      )}
                    </button>
                    {upcomingRanks.length > 1 && (
                      <details className="mt-0.5" data-testid={`calc-foundation-upcoming-details-${idx}`}>
                        <summary className="cursor-pointer list-none text-[10px] text-ds-text-muted underline decoration-dotted">
                          {t('upcomingRanksToggle')}
                        </summary>
                        <span
                          role="note"
                          data-testid={`calc-foundation-upcoming-full-${idx}`}
                          className="mt-0.5 block max-w-[6rem] break-words text-center text-[10px] leading-tight text-ds-text-muted"
                          aria-label={t('upcomingRanksDetailAria', {
                            idx,
                            sequence: upcomingLabel,
                          })}
                        >
                          {upcomingLabel}
                        </span>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex gap-3 flex-wrap items-start" data-tutorial="ca-stock-waste">
              <div className="flex flex-col items-center">
                <div className="text-[11px] mb-0.5 text-ds-text-muted">
                  {t('stock')} ({state.stockCount})
                </div>
                {state.stockTop ? (
                  <button
                    type="button"
                    onClick={handleSelectStock}
                    disabled={!isPlaying || loading}
                    aria-pressed={sourceIsStock}
                    aria-label={t('stockTopAria', { card: cardAlt(state.stockTop) })}
                    data-testid="calc-stock-button"
                    className={`p-0 border-0 bg-transparent rounded ${focusRingWhite} ${sourceIsStock ? 'ring-2 ring-ds-warning' : ''} ${hintStock ? 'ring-2 ring-ds-success animate-pulse' : ''}`}
                  >
                    <AnimatedCard card={state.stockTop} width={cardWidth} />
                  </button>
                ) : (
                  <div
                    style={{ width: cardWidth, height: cardHeight }}
                    className="rounded border-2 border-dashed border-white/30 flex items-center justify-center text-ds-text-muted text-xs"
                  >
                    {t('empty')}
                  </div>
                )}
                {state.stockCount > 1 && state.stockTop && (
                  <div className="mt-0.5">
                    <AnimatedCardBack width={cardWidth / 2} />
                  </div>
                )}
              </div>

              {Array.from({ length: WASTE_CNT }, (_, idx) => {
                const pile = state.wastes[idx] ?? [];
                const top = pile[pile.length - 1];
                const selected = isWasteSelected(idx);
                const isHintSource = hintWaste === idx;
                const isHintTarget = hintWasteTarget === idx;
                const canAcceptStock = sourceIsStock && isPlaying && !loading;
                // Compact preview of the pile's upper cards (last <=3 array
                // elements, ending at the playable top) for the hover/focus
                // tooltip and screen-reader label.
                const wasteRanks = pile
                  .slice(-3)
                  .map((c) => valueName(c.value))
                  .join('・');
                // Non-empty piles get the top-ranks tooltip; empty piles still
                // need a spoken name so SR users can tell them apart (they were
                // previously unlabeled, unlike the always-labeled foundations).
                const wasteRanksLabel =
                  pile.length > 0 ? t('wasteRanksTooltip', { idx, ranks: wasteRanks }) : undefined;
                const wasteAriaLabel =
                  wasteRanksLabel ??
                  (canAcceptStock ? t('wasteEmptyStockTargetAria', { idx }) : t('wasteEmptyAria', { idx }));
                return (
                  <div key={`w-${idx.toString()}`} className="flex flex-col items-center">
                    <div className="text-[11px] mb-0.5 text-ds-text-muted">
                      W{idx} ({pile.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (canAcceptStock) {
                          playToWaste(idx);
                        } else if (top) {
                          handleSelectWaste(idx);
                        }
                      }}
                      disabled={!isPlaying || loading || (!top && !canAcceptStock)}
                      aria-pressed={selected}
                      title={wasteRanksLabel}
                      aria-label={wasteAriaLabel}
                      data-testid={`calc-waste-button-${idx.toString()}`}
                      className={`p-0 border-0 bg-transparent rounded ${focusRingWhite} ${selected ? 'ring-2 ring-ds-warning' : ''} ${isHintSource || isHintTarget ? 'ring-2 ring-ds-success animate-pulse' : ''} ${canAcceptStock ? 'ring-2 ring-ds-info/70' : ''}`}
                      data-hint-waste-target={isHintTarget || undefined}
                    >
                      {top ? (
                        <AnimatedCard card={top} width={cardWidth} />
                      ) : (
                        <div
                          style={{ width: cardWidth, height: cardHeight }}
                          className="rounded border-2 border-dashed border-white/30 flex items-center justify-center text-ds-text-muted text-xs"
                        >
                          {t('empty')}
                        </div>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {state.stockCount === 0 && (
              <section
                data-testid="calc-waste-card-viewer"
                aria-label={t('wasteCardsViewer')}
                className="mt-3 rounded-lg bg-ds-surface/70 p-3 text-ds-text-primary"
              >
                <h2 className="mb-2 text-sm font-semibold">{t('wasteCardsViewer')}</h2>
                <div className="flex flex-wrap gap-3">
                  {state.wastes.map((pile, idx) => (
                    <div key={`waste-cards-${idx.toString()}`}>
                      <h3 className="text-xs font-medium text-ds-text-muted">{t('wasteColumn', { idx })}</h3>
                      <ol className="list-decimal pl-5 text-sm">
                        {pile.map((card, cardIdx) => (
                          <li key={`waste-card-${idx.toString()}-${cardIdx.toString()}`}>{cardAlt(card)}</li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div data-tutorial="ca-controls" className="mt-4">
              <GameMessageBox
                message={state.message}
                messageCode={state.messageCode}
                messageParams={state.messageParams}
              />

              {isGameOver && (
                <p data-testid="sirtommy-gameover-summary" className="text-ds-text-muted text-sm text-center mt-1">
                  {t('gameOverSummary', {
                    count: foundationCount,
                    percent: Math.round((foundationCount / 52) * 100),
                  })}
                </p>
              )}

              {/*
                ライブ領域は**常設**。hint がある間だけ現れる内側の div に付けると、
                領域と中身が同じコミットで DOM に入るので変化として扱われず、読み上げ
                られないことがある (#5955)。
              */}
              <div data-testid="sirtommy-hint-live" role="status" aria-live="polite">
                {requestedHint && (
                  <div className="text-sm text-ds-accent bg-ds-surface/90 border border-ds-accent rounded px-3 py-1.5 mt-1">
                    {t('hintAvailable')}:{' '}
                    {/* 置き場所の助言は組札を指さない。移動の体裁に
                        落とすと foundationIdx の -1 が出る (#5552)。 */}
                    {hintPlacesOnWaste
                      ? `${t('stock')} → ${t('waste')} ${requestedHint.wasteIdx.toString()}`
                      : requestedHint.fromZone === 'stock'
                        ? `${t('stock')} → ${t('foundation')} ${requestedHint.foundationIdx.toString()}`
                        : `${t('waste')} ${requestedHint.wasteIdx.toString()} → ${t('foundation')} ${requestedHint.foundationIdx.toString()}`}
                  </div>
                )}
              </div>
              <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

              {source && (
                <div className="mt-2 text-xs text-ds-text-muted">
                  {t('selectTarget')}: {source.kind === 'stock' ? t('stock') : `${t('waste')} ${source.idx}`}{' '}
                  <button type="button" className={`${btnOutline} ml-2 text-xs`} onClick={() => setSource(null)}>
                    {t('deselect')}
                  </button>
                </div>
              )}

              <ActionLogSection
                isEndPhase={isEnded}
                actionLog={actionLog}
                showActionLog={showActionLog}
                hideActionLog={hideActionLog}
              />
            </div>
          </div>

          <GameFooter className={`${gameTheme.sirtommy.footer} px-4 py-2.5`}>
            <div className="flex flex-wrap gap-2 items-center">
              <GameResetButton
                isGameEnd={isEnded}
                onReset={handleManualReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="ca-reset-button"
              />

              {isPlaying && (
                <>
                  <button type="button" className={btnOutline} onClick={handleHint} disabled={loading}>
                    {t('hint')}
                  </button>
                  <button
                    type="button"
                    className={btnOutline}
                    onClick={handleUndo}
                    disabled={loading || !state.canUndo}
                  >
                    {t('undo')}
                  </button>
                  <button
                    type="button"
                    className={`${btnSuccess}${autoCompleteReady ? ' animate-pulse ring-2 ring-ds-success' : ''}`}
                    onClick={handleAutoComplete}
                    disabled={loading || !autoCompleteReady}
                    data-testid="autocomplete-button"
                  >
                    {t('autoComplete')}
                  </button>
                  <button type="button" className={btnDanger} onClick={confirmGiveUpAction} disabled={loading}>
                    {t('giveup')}
                  </button>
                  {state.isStalemate && (
                    <StalemateEscapeButton
                      undoToEscape={state.undoToEscape ?? -1}
                      onEscape={handleUndoEscape}
                      disabled={loading}
                    />
                  )}
                </>
              )}
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
