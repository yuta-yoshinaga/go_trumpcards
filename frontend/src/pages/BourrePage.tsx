import type { TFunction } from 'i18next';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { bourreApi } from '../api/gameApi';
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
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { btnPrimary, btnSecondary, btnWarning } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { BourreResponse } from '../types/card';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt, isRedSuitDesign, isSuitDesign, suitSymbol } from '../utils/cardAlt';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig, CliParseResult } from '../utils/cli/types';
import { playerName } from '../utils/playerUtils';
import { hintCheckboxItem } from '../utils/settingsItems';

type ApiArgs = {
  command: string;
  decide?: boolean;
  indices?: number[];
  cardIndex?: number;
  config?: { cpuDifficulty?: number };
};

const BOURRE_PENALTY_WARN_THRESHOLD = 10;

// Values match the Go domain constants (BourreConfig.go): 0=Normal, 1=Easy, 2=Hard.
const DIFFICULTY_OPTIONS = [
  { value: '0', label: 'Normal' },
  { value: '1', label: 'Easy' },
  { value: '2', label: 'Hard' },
];

/** Plain-text trump-suit glyph for the CLI formatter: a suit symbol, or '-' when unset. */
function trumpSuitText(design: string): string {
  return isSuitDesign(design) ? suitSymbol(design) : '-';
}

const TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="bourre-hand"]', messageKey: 'tutorial.intro', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="bourre-controls"]', messageKey: 'tutorial.decide', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="bourre-draw"]', messageKey: 'tutorial.draw', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="bourre-table"]', messageKey: 'tutorial.play', placement: 'bottom', advanceOn: 'next' },
];

type PlayerDisplayProps = {
  player: BourreResponse['players'][number];
  isDealer: boolean;
  testIds?: { player?: string; chips?: string };
  t: TFunction;
  playerStatus: (player: BourreResponse['players'][number]) => string;
};

function PlayerDisplay({ player, isDealer, testIds, t, playerStatus }: PlayerDisplayProps) {
  return (
    <div className="text-center text-ds-text-primary text-sm" data-testid={testIds?.player}>
      <div className="font-bold">
        {playerName(player.id, player.isHuman)}
        {isDealer ? ` (${t('label.dealer')})` : ''}
      </div>
      <div data-testid={testIds?.chips}>
        {player.chips} {t('label.chips')}
      </div>
      <div className="text-xs opacity-75">{playerStatus(player)}</div>
    </div>
  );
}

function parseBourreCommand(input: string): CliParseResult<[ApiArgs]> {
  const parts = input.trim().split(/\s+/);
  const cmd = parts[0]?.toLowerCase() ?? '';
  const args = parts.slice(1);
  switch (cmd) {
    case 'd':
    case 'decide': {
      const v = args[0] ? Number.parseInt(args[0], 10) : 1;
      return { args: [{ command: 'decide', decide: v !== 0 }] };
    }
    case 'dr':
    case 'draw': {
      const indices = args.map(Number).filter((n) => !Number.isNaN(n));
      return { args: [{ command: 'draw', indices }] };
    }
    case 'p':
    case 'play': {
      const idx = args[0] ? Number.parseInt(args[0], 10) : 0;
      return { args: [{ command: 'p', cardIndex: Number.isNaN(idx) ? 0 : idx }] };
    }
    case 'n':
    case 'next':
      return { args: [{ command: 'next' }] };
    case 'r':
    case 'reset':
      return { args: [{ command: 'reset' }] };
    case 'sd': {
      const v = args[0] ? Number.parseInt(args[0], 10) : 0;
      return { args: [{ command: 'reset', config: { cpuDifficulty: Number.isNaN(v) ? 0 : v } }] };
    }
    case 'log':
    case 'l':
      return { args: [{ command: 'l' }] };
    default:
      return { error: `Unknown command: ${cmd}. Try: d, dr, p, n, r, sd, log` };
  }
}

function formatBourreState(state: BourreResponse): string {
  const lines: string[] = [`Phase: ${state.phase}`, `Pot: ${state.pot}  Trump: ${trumpSuitText(state.trumpSuit)}`];
  for (const p of state.players) {
    const name = p.isHuman ? 'You' : `CPU ${p.id}`;
    const status = p.isFinished ? 'out' : p.folded ? 'folded' : `${p.tricks} tricks`;
    lines.push(`${name}: ${p.chips} chips (${status})`);
  }
  if (state.message) lines.push(state.message);
  return lines.join('\n');
}

const cliConfig: CliGameConfig<BourreResponse, [ApiArgs]> = {
  gameName: 'bourre',
  parseCommand: parseBourreCommand,
  formatResponse: formatBourreState,
  helpText: [
    'Commands:',
    '  d [0-1]      Decide (1=play, 0=fold)',
    '  dr [idx...]  Discard & draw',
    '  p [idx]      Play a card',
    '  n            Next hand',
    '  r            Reset',
    '  sd [0-2]     Set difficulty',
    '  log          Action log',
  ],
};

/** Bourré game page content. */
function BourrePageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('bourre');
  const {
    state,
    loading,
    error,
    exec: apiCall,
    retry,
  } = useGameApi<BourreResponse, [ApiArgs]>((...args) => bourreApi.exec(...args));
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('bourre');
  // **フックは早期 return より上。**`if (!state)` の下に置くと、初回レンダー
  // だけフック数が変わってページが骨組みのまま固まる (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('bourre', state);
  const [cpuDifficulty, setCpuDifficulty] = useState(0);
  const resetArgs = useCallback((): [ApiArgs] => [{ command: 'reset', config: { cpuDifficulty } }], [cpuDifficulty]);
  const onResetArgs = useCallback(([args]: [ApiArgs]) => {
    if (args.config?.cpuDifficulty !== undefined) setCpuDifficulty(args.config.cpuDifficulty);
  }, []);
  // The module-level config cannot see `frontendHint`: hints are computed per render.
  // Layer the local answer on here rather than restructuring the shared const.
  const cliConfigWithHint = useMemo(
    () => ({
      ...cliConfig,
      localCommand: hintLocalCommand(frontendHint),
      resetArgs,
      onResetArgs,
    }),
    [frontendHint, resetArgs, onResetArgs],
  );
  const { handleCommand } = useCliGame<BourreResponse, [ApiArgs]>(apiCall, cliConfigWithHint, state, {
    addInput,
    addOutput,
    addError,
    clearLog,
  });
  const { cardWidth } = useCardDimensions();

  const [selectedCards, setSelectedCards] = useState<Set<number>>(new Set());

  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-only reset
  useEffect(() => {
    void apiCall({ command: 'reset', config: { cpuDifficulty } });
  }, []);

  const phase = state?.phase ?? '';
  const isGameEnd = state?.gameEndFlag ?? false;
  const humanIdx = state?.players?.findIndex((p) => p.isHuman) ?? 0;
  const humanPlayer = state?.players?.[humanIdx];
  const isHumanTurn = state ? state.currentPlayerIdx === humanIdx : false;
  // **罰金は払える額まで。** ドメインは min(ポット, 手持ち) を取る
  // (Bourre.go の bourré 処理) ので、手持ちがポットより少ないときに
  // ポット額を警告すると、払えない額を告げることになる (#6001)。
  //
  // 繰越ポットは足さない。配り直しの時点で carryPot は pot に畳み込まれて
  // いる (Bourre.nextHand) ので、decide の間は常に 0 ——足すと将来の
  // 二重計上の芽になる。
  const penalty = Math.min(state?.pot ?? 0, humanPlayer?.chips ?? 0);
  const humanWon = isGameEnd && !!state && state.winnerIdx === humanIdx;
  const validPlays = useMemo(() => new Set(state?.validPlays ?? []), [state]);

  const handleDecide = useCallback(
    (play: boolean) => {
      void apiCall({ command: 'decide', decide: play });
    },
    [apiCall],
  );

  const handleDraw = useCallback(() => {
    const indices = Array.from(selectedCards).sort((a, b) => a - b);
    void apiCall({ command: 'draw', indices });
    setSelectedCards(new Set());
  }, [apiCall, selectedCards]);

  const handleKeepAll = useCallback(() => {
    void apiCall({ command: 'draw', indices: [] });
    setSelectedCards(new Set());
  }, [apiCall]);

  const handlePlayCard = useCallback(
    (idx: number) => {
      void apiCall({ command: 'p', cardIndex: idx });
    },
    [apiCall],
  );

  const handleNext = useCallback(() => {
    void apiCall({ command: 'next' });
  }, [apiCall]);
  const handleReset = useCallback(() => {
    void apiCall(...resetArgs());
  }, [apiCall, resetArgs]);

  const handleDifficultyChange = useCallback(
    (value: number) => {
      setCpuDifficulty(value);
      void apiCall({ command: 'reset', config: { cpuDifficulty: value } });
    },
    [apiCall],
  );

  const toggleCard = useCallback((idx: number) => {
    setSelectedCards((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }, []);

  const currentPlayerIdx = state?.currentPlayerIdx;
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear selection on turn/phase change
  useEffect(() => {
    setSelectedCards(new Set());
  }, [currentPlayerIdx, phase]);

  const phaseName = useMemo(() => {
    if (!state) return '';
    return t(`phase.${phase}`);
  }, [state, phase, t]);

  const playerStatus = (p: BourreResponse['players'][number]): string => {
    if (p.isFinished) return t('label.out');
    if (p.folded) return t('label.folded');
    if (p.bourreed) return t('label.bourreed');
    return `${p.tricks} ${t('label.tricks')}`;
  };

  if (!state) return <GameSkeleton gameKey="bourre" layout={{ kind: 'card-grid', count: 5, cols: 'grid-cols-5' }} />;

  const trick = state.currentTrick.length > 0 ? state.currentTrick : state.lastTrick;

  return (
    <GamePageShell
      title={tc('nav.bourre')}
      gameThemeBg={gameTheme.bourre.bg}
      phaseName={phaseName}
      gamePath="/bourre"
      isHumanTurn={isHumanTurn && !isGameEnd}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      gameEndFlag={isGameEnd}
      winShow={humanWon}
      headerExtra={
        <div className="flex items-center gap-2">
          <span className="text-xs opacity-75">
            {t('label.pot')}: {state.pot}
            {state.carryPot > 0 ? ` (+${state.carryPot})` : ''}
          </span>
          <span className="text-xs opacity-75" data-testid="bourre-trump">
            {t('label.trump')}:{' '}
            {isSuitDesign(state.trumpSuit) ? (
              <span className={isRedSuitDesign(state.trumpSuit) ? 'text-ds-error-text' : undefined}>
                {suitSymbol(state.trumpSuit)}
              </span>
            ) : (
              '-'
            )}
          </span>
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </div>
      }
    >
      {cliEnabled ? (
        <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
      ) : (
        <div className="flex flex-col gap-3 p-3 overflow-y-auto">
          <LandscapeBanner message={t('landscapeBanner')} />
          {error && <ErrorAlert message={error} onRetry={retry} />}
          <GameMessageBox messageCode={state.messageCode} messageParams={state.messageParams} message={state.message} />

          {/* CPU areas */}
          <div className="flex flex-wrap justify-around gap-2" data-tutorial="bourre-cpus">
            {state.players
              .filter((p) => !p.isHuman)
              .map((p) => (
                <PlayerDisplay
                  key={p.id}
                  player={p}
                  isDealer={p.id === state.dealerIdx}
                  t={t}
                  playerStatus={playerStatus}
                />
              ))}
          </div>

          {/* Trick / table */}
          <div className="flex flex-col items-center gap-1 min-h-[80px]" data-tutorial="bourre-table">
            <div className="flex justify-center items-center gap-1">
              {trick.length > 0 ? (
                trick.map((tcd) =>
                  tcd.card ? (
                    <div key={`trick-${tcd.playerIdx}-${tcd.card.design}-${tcd.card.value}`} className="text-center">
                      <AnimatedCard card={tcd.card} width={cardWidth * 0.8} />
                      <div className="text-xs text-ds-text-muted">
                        {playerName(tcd.playerIdx, tcd.playerIdx === humanIdx)}
                      </div>
                    </div>
                  ) : null,
                )
              ) : (
                <span className="text-ds-text-muted text-sm">{t('label.table')}: ---</span>
              )}
            </div>
          </div>

          {/* Phase-specific controls */}
          <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

          <div className="flex justify-center gap-2" data-tutorial="bourre-controls">
            {phase === 'decide' && isHumanTurn && (
              <>
                <button type="button" className={btnPrimary} onClick={() => handleDecide(true)}>
                  {t('button.play')}
                </button>
                <button type="button" className={btnSecondary} onClick={() => handleDecide(false)}>
                  {t('button.fold')}
                </button>
              </>
            )}
            {phase === 'draw' && isHumanTurn && (
              <>
                <button type="button" className={btnPrimary} onClick={handleDraw} disabled={selectedCards.size === 0}>
                  {t('button.discard')} ({selectedCards.size})
                </button>
                <button type="button" className={btnSecondary} onClick={handleKeepAll}>
                  {t('button.keepAll')}
                </button>
              </>
            )}
            {phase === 'roundEnd' && (
              <button type="button" className={btnWarning} onClick={handleNext}>
                {t('button.next')}
              </button>
            )}
          </div>

          {phase === 'decide' && isHumanTurn && (
            <p
              data-testid="bourre-decide-summary"
              title={t('decideSummaryHelp', { penalty })}
              className={`mt-1 text-center text-xs ${
                penalty >= BOURRE_PENALTY_WARN_THRESHOLD ? 'text-ds-warning font-medium' : 'text-ds-text-muted'
              }`}
            >
              {t('decideSummary', { pot: state.pot, penalty })}
            </p>
          )}

          {/* Human player */}
          {humanPlayer && (
            <PlayerDisplay
              player={humanPlayer}
              isDealer={humanPlayer.id === state.dealerIdx}
              testIds={{ player: 'bourre-human-player', chips: 'bourre-human-chips' }}
              t={t}
              playerStatus={playerStatus}
            />
          )}

          {/* Human hand */}
          {humanPlayer && !humanPlayer.isFinished && humanPlayer.cards.length > 0 && (
            <div data-tutorial="bourre-hand">
              <div className="flex flex-wrap justify-center gap-1" data-tutorial="bourre-draw">
                {humanPlayer.cards.map((c, i) => {
                  const selectable =
                    (phase === 'draw' && isHumanTurn) || (phase === 'play' && isHumanTurn && validPlays.has(i));
                  const isSelected = selectedCards.has(i);
                  return (
                    <button
                      key={`hand-${c.design}-${c.value}-${i}`}
                      type="button"
                      aria-label={
                        phase === 'play' && isHumanTurn
                          ? t(validPlays.has(i) ? 'playableAria' : 'notPlayableAria', { card: cardAlt(c) })
                          : undefined
                      }
                      aria-pressed={phase === 'draw' ? isSelected : undefined}
                      className={
                        isSelected
                          ? 'transition-transform -translate-y-2 ring-2 ring-ds-warning rounded'
                          : 'transition-transform'
                      }
                      onClick={() => {
                        if (phase === 'draw' && isHumanTurn) toggleCard(i);
                        else if (phase === 'play' && isHumanTurn && validPlays.has(i)) handlePlayCard(i);
                      }}
                      disabled={!selectable}
                    >
                      <AnimatedCard card={c} width={cardWidth * 0.9} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hand / game result */}
          {(phase === 'roundEnd' || isGameEnd) && state.results.length > 0 && (
            <div className="text-center text-ds-text-primary space-y-1">
              {isGameEnd && (
                <div className="text-lg font-bold">
                  {humanWon
                    ? t('result.youWin')
                    : t('result.youLose', {
                        name: playerName(state.winnerIdx, state.winnerIdx === humanIdx),
                      })}
                </div>
              )}
              {state.results.map((r) => (
                <div key={`result-${r.playerIdx}`} className="text-sm">
                  {playerName(r.playerIdx, r.playerIdx === humanIdx)}: {r.tricks} {t('label.tricks')}
                  {r.folded ? ` (${t('label.folded')})` : ''}
                  {r.bourreed ? ` (${t('label.bourreed')})` : ''}
                  {r.paidAmount > 0
                    ? ` — ${r.bourreed ? t('result.bourrePayment', { amount: r.paidAmount }) : t('result.paid', { amount: r.paidAmount })}`
                    : ''}
                  {r.wonAmount > 0 ? ` — ${t('result.won', { amount: r.wonAmount })}` : ''}
                </div>
              ))}
              {state.carryPot > 0 ? (
                <div className="text-sm text-ds-text-muted">{t('result.potCarried', { amount: state.carryPot })}</div>
              ) : state.results.some((r) => r.wonAmount > 0) ? (
                <div className="text-sm text-ds-text-muted">{t('result.potAwarded')}</div>
              ) : null}
            </div>
          )}

          <ActionLogSection
            isEndPhase={isGameEnd}
            actionLog={actionLog}
            showActionLog={showActionLog}
            hideActionLog={hideActionLog}
          />
        </div>
      )}
      <SettingsPanel
        title={tc('settings.title')}
        groups={[
          {
            items: [
              {
                type: 'select' as const,
                id: 'cpuDifficulty',
                label: t('settings.cpuDifficulty'),
                tooltip: t('settings.cpuDifficultyNote'),
                value: String(cpuDifficulty),
                options: DIFFICULTY_OPTIONS,
                onSelect: (v: string) => handleDifficultyChange(Number.parseInt(v, 10)),
                testId: 'bourre-difficulty',
              },
              hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
            ],
          },
        ]}
      />
      <GameFooter className={gameTheme.bourre.footer}>
        <GameResetButton
          isGameEnd={isGameEnd}
          onReset={handleReset}
          requestConfirm={requestConfirm}
          loading={loading}
          dataTutorial="bourre-reset"
        />
      </GameFooter>
    </GamePageShell>
  );
}

/** Bourré page with tutorial wrapper. */
export const BourrePage = withTutorial(BourrePageContent, 'bourre', TUTORIAL_STEPS);
