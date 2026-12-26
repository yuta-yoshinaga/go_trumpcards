import { useCallback, useEffect, useMemo, useState } from 'react';
import { tichuApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { HintTooltip } from '../components/hint/HintTooltip';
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
import i18n from '../i18n';
import { badgeWarningColors } from '../styles/badgeStyles';
import { btnPrimary, btnSecondary, btnWarning } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { TichuResponse } from '../types/card';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig, CliParseResult } from '../utils/cli/types';
import { playerName } from '../utils/playerUtils';
import { resolveMessageCode } from '../utils/resolveMessageCode';
import { hintCheckboxItem } from '../utils/settingsItems';
import { tichuBombIndices } from '../utils/tichuBomb';
import { classifyTichuCombo, compareTichuCombos } from '../utils/tichuCombo';

type ApiArgs = {
  command: string;
  indices?: number[];
  declType?: number;
  config?: { cpuDifficulty?: number };
};

const TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="tichu-hand"]', messageKey: 'tutorial.intro', placement: 'top', advanceOn: 'next' },
  { target: '[data-tutorial="tichu-declare"]', messageKey: 'tutorial.declare', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="tichu-table"]', messageKey: 'tutorial.play', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="tichu-cpus"]', messageKey: 'tutorial.teams', placement: 'bottom', advanceOn: 'next' },
];

// Values match the Go domain constants (TichuConfig.go): 0=Normal, 1=Easy, 2=Hard.
const DIFFICULTY_OPTIONS = [
  { value: '0', label: 'Normal' },
  { value: '1', label: 'Easy' },
  { value: '2', label: 'Hard' },
];

function parseTichuCommand(input: string): CliParseResult<[ApiArgs]> {
  const parts = input.trim().split(/\s+/);
  const cmd = parts[0]?.toLowerCase() ?? '';
  const args = parts.slice(1);
  switch (cmd) {
    case 'p':
    case 'play': {
      const indices = args.map(Number).filter((n) => !Number.isNaN(n));
      return { args: [{ command: 'p', indices }] };
    }
    case 'd':
    case 'declare': {
      const val = args[0] ? Number.parseInt(args[0], 10) : 0;
      return { args: [{ command: 'declare', declType: Number.isNaN(val) ? 0 : val }] };
    }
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
      return { error: `Unknown command: ${cmd}. Try: p, d, r, sd, log` };
  }
}

/** Formats Tichu state for the CLI terminal, including localized result messages. */
export function formatTichuState(state: TichuResponse): string {
  const lines: string[] = [`Phase: ${state.phase}`];
  for (const p of state.players) {
    const name = p.isHuman ? 'You' : `CPU ${p.id}`;
    lines.push(`${name} (Team ${p.team}): ${p.cardCount} cards`);
  }
  if (state.tableCards.length > 0) {
    lines.push(`Table: ${state.tableCombo} (${state.tableCards.length} cards)`);
  }
  const message = resolveMessageCode(i18n.t, state.messageCode, state.messageParams, state.message);
  if (message) lines.push(message);
  return lines.join('\n');
}

const cliConfig: CliGameConfig<TichuResponse, [ApiArgs]> = {
  gameName: 'tichu',
  parseCommand: parseTichuCommand,
  formatResponse: formatTichuState,
  helpText: [
    'Commands:',
    '  p [idx...]   Play cards (empty = pass)',
    '  d [0-2]      Declare (0=none, 1=Tichu, 2=Grand)',
    '  r            Reset',
    '  sd [0-2]     Set difficulty',
    '  log          Action log',
  ],
};

/** Tichu game page content. */
function TichuPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('tichu');
  const {
    state,
    loading,
    error,
    exec: apiCall,
    retry,
  } = useGameApi<TichuResponse, [ApiArgs]>((...args) => tichuApi.exec(...args));
  const { hint, hintEnabled, setHintEnabled } = useGameHint('tichu', state);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('tichu');
  const [cpuDifficulty, setCpuDifficulty] = useState(0);
  const resetArgs = useCallback((): [ApiArgs] => [{ command: 'reset', config: { cpuDifficulty } }], [cpuDifficulty]);
  const onResetArgs = useCallback(([args]: [ApiArgs]) => {
    if (args.config?.cpuDifficulty !== undefined) setCpuDifficulty(args.config.cpuDifficulty);
  }, []);
  // The module-level config cannot see `hint`: hints are computed per render.
  // Layer the local answer on here rather than restructuring the shared const.
  const cliConfigWithHint = useMemo(
    () => ({
      ...cliConfig,
      localCommand: hintLocalCommand(hint),
      resetArgs,
      onResetArgs,
    }),
    [hint, resetArgs, onResetArgs],
  );
  const { handleCommand } = useCliGame<TichuResponse, [ApiArgs]>(apiCall, cliConfigWithHint, state, {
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
  const isHumanTurn = state ? state.currentTurn === humanIdx : false;
  const humanPlayer = state?.players?.[humanIdx];
  const humanTeam = humanPlayer?.team ?? 0;
  const bombIndices = useMemo(() => tichuBombIndices(humanPlayer?.cards ?? []), [humanPlayer?.cards]);
  const humanWon = isGameEnd && !!state && state.scores[humanTeam] > state.scores[1 - humanTeam];

  // Additive combo-type preview for the current selection (warn-only; the backend
  // remains the source of truth and rejects any truly-illegal play — see #3392).
  const selectedComboCards = useMemo(() => {
    const cards = humanPlayer?.cards ?? [];
    return Array.from(selectedCards)
      .sort((a, b) => a - b)
      .map((i) => cards[i])
      .filter((c): c is NonNullable<typeof c> => c != null);
  }, [humanPlayer?.cards, selectedCards]);
  const selectedCombo = useMemo(
    () => (selectedComboCards.length > 0 ? classifyTichuCombo(selectedComboCards) : null),
    [selectedComboCards],
  );
  const comparison = useMemo(
    () => (state?.tableCards.length ? compareTichuCombos(selectedComboCards, state.tableCards) : null),
    [selectedComboCards, state?.tableCards],
  );

  const handleDeclare = useCallback(
    (value: number) => {
      if (loading) return;
      void apiCall({ command: 'declare', declType: value });
    },
    [apiCall, loading],
  );

  const handlePlay = useCallback(() => {
    if (loading || selectedCards.size === 0) return;
    const indices = Array.from(selectedCards).sort((a, b) => a - b);
    void apiCall({ command: 'p', indices });
    setSelectedCards(new Set());
  }, [apiCall, loading, selectedCards]);

  const handlePass = useCallback(() => {
    if (loading) return;
    void apiCall({ command: 'p', indices: [] });
    setSelectedCards(new Set());
  }, [apiCall, loading]);

  const handleReset = useCallback(() => apiCall(...resetArgs()), [apiCall, resetArgs]);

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

  const currentTurn = state?.currentTurn;
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear selection on turn/phase change
  useEffect(() => {
    setSelectedCards(new Set());
  }, [currentTurn, phase]);

  const phaseName = useMemo(() => {
    if (!state) return '';
    if (isGameEnd) return t('phase.end');
    return t(`phase.${phase}`);
  }, [state, phase, isGameEnd, t]);

  const declLabel = (declType: number): string => {
    if (declType === 1) return t('label.tichu');
    if (declType === 2) return t('label.grandTichu');
    return '';
  };

  if (!state) return <GameSkeleton gameKey="tichu" layout={{ kind: 'card-grid', count: 14, cols: 'grid-cols-7' }} />;

  return (
    <GamePageShell
      title={tc('nav.tichu')}
      gameThemeBg={gameTheme.tichu.bg}
      phaseName={phaseName}
      gamePath="/tichu"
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
            {t('label.bombs')}: {state.bombCount}
          </span>
          <CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />
        </div>
      }
    >
      {cliEnabled ? (
        <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
      ) : (
        <div className="flex flex-col gap-3 p-3 overflow-y-auto">
          {loading && (
            <span id="tichu-loading-description" className="sr-only">
              {tc('skeleton.loading')}
            </span>
          )}
          <LandscapeBanner message={t('landscapeBanner')} />
          {error && <ErrorAlert message={error} onRetry={retry} />}
          <GameMessageBox messageCode={state.messageCode} messageParams={state.messageParams} message={state.message} />
          {/* ライブ領域は**常設**。hint がある間だけ現れる内側の要素に role/aria-live を
              付けると、領域と中身が同じコミットで DOM に入るので変化として扱われず、
              読み上げられないことがある (#5955, #6663)。 */}
          <div data-testid="tichu-hint-live" role="status" aria-live="polite">
            {hint && hintEnabled && <HintTooltip reason={t(hint.reason)} confidence={hint.confidence} />}
          </div>

          {/* Live cumulative team scores (visible during declare/play) */}
          {!isGameEnd && (
            <div className="flex justify-center gap-4 text-sm text-ds-text-primary" data-testid="tichu-score-bar">
              <span className={humanTeam === 0 ? 'font-bold text-ds-accent' : ''}>
                {t('label.teamA')}: {state.scores[0]}
              </span>
              <span className={humanTeam === 1 ? 'font-bold text-ds-accent' : ''}>
                {t('label.teamB')}: {state.scores[1]}
              </span>
              {humanPlayer && humanPlayer.declType > 0 && (
                <span
                  className={`rounded px-1.5 py-0.5 text-xs font-semibold ${badgeWarningColors}`}
                  data-testid="tichu-declaration-badge"
                >
                  {declLabel(humanPlayer.declType)}
                </span>
              )}
              {state.isOneTwo && <span className="text-xs opacity-75">{t('label.oneTwo')}</span>}
            </div>
          )}

          {/* CPU areas */}
          <div className="flex justify-around gap-2" data-tutorial="tichu-cpus">
            {state.players
              .filter((p) => !p.isHuman)
              .map((p) => (
                <div key={p.id} className="text-center text-ds-text-primary text-sm">
                  <div className="font-bold">
                    {playerName(p.id, p.isHuman)} [{t('label.team')} {p.team}]
                  </div>
                  <div>
                    {p.cardCount} {t('label.cards')}
                    {p.declType > 0 ? ` · ${declLabel(p.declType)}` : ''}
                  </div>
                </div>
              ))}
          </div>

          {/* Table */}
          <div className="flex justify-center items-center min-h-[80px] gap-1" data-tutorial="tichu-table">
            {state.tableCards.length > 0 ? (
              <>
                {state.tableCards.map((c) => (
                  <AnimatedCard key={`table-${c.design}-${c.value}`} card={c} width={cardWidth * 0.8} />
                ))}
                <span className="text-ds-text-primary text-xs ml-2">{state.tableCombo}</span>
                {state.players[state.lastPlayIdx] && (
                  <span data-testid="tichu-table-owner" className="text-ds-text-muted text-xs ml-2">
                    {t('label.playedBy', {
                      player: playerName(state.players[state.lastPlayIdx].id, state.players[state.lastPlayIdx].isHuman),
                      team: state.players[state.lastPlayIdx].team,
                    })}
                  </span>
                )}
              </>
            ) : (
              <span className="text-ds-text-muted text-sm">{t('label.table')}: ---</span>
            )}
          </div>

          {state.cpuActions.length > 0 && (
            <section aria-label={t('label.cpuActions')} className="rounded-lg bg-ds-surface p-3 text-sm">
              <div className="font-bold text-ds-text-primary">{t('label.cpuActions')}</div>
              {state.cpuActions.map((action, index) => {
                const player = state.players[action.playerIdx];
                const name = playerName(player.id, player.isHuman);
                const description = action.isPass
                  ? t('actionPassed', { player: name })
                  : t('actionPlayed', {
                      player: name,
                      cards: action.playedCards ? action.playedCards.map(cardAlt).join(t('listSeparator')) : '',
                    });
                return (
                  <div key={`cpu-action-${action.playerIdx}-${index}`} className="text-ds-text-primary">
                    {description}
                  </div>
                );
              })}
            </section>
          )}

          {/* Declaration phase buttons */}
          {phase === 'declare' && isHumanTurn && (
            <div className="flex justify-center gap-2" data-tutorial="tichu-declare">
              <button
                type="button"
                className={`${btnSecondary} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
                onClick={() => handleDeclare(0)}
                aria-disabled={loading || undefined}
                aria-describedby={loading ? 'tichu-loading-description' : undefined}
              >
                {t('button.declareNone')}
              </button>
              <button
                type="button"
                className={`${btnWarning} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
                onClick={() => handleDeclare(1)}
                aria-disabled={loading || undefined}
                aria-describedby={loading ? 'tichu-loading-description' : undefined}
              >
                {t('button.tichu')}
              </button>
              <button
                type="button"
                className={`${btnWarning} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
                onClick={() => handleDeclare(2)}
                aria-disabled={loading || undefined}
                aria-describedby={loading ? 'tichu-loading-description' : undefined}
              >
                {t('button.grandTichu')}
              </button>
            </div>
          )}

          {/* Human hand */}
          {humanPlayer && (phase === 'play' || phase === 'declare') && (
            <div data-tutorial="tichu-hand">
              <div className="flex flex-wrap justify-center gap-1">
                {humanPlayer.cards.map((c, i) => {
                  const isBomb = bombIndices.has(i);
                  return (
                    <button
                      key={`hand-${c.design}-${c.value}-${i}`}
                      type="button"
                      className={`relative aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${
                        selectedCards.has(i)
                          ? 'transition-transform -translate-y-2 ring-2 ring-ds-warning rounded'
                          : isBomb
                            ? 'transition-transform ring-2 ring-ds-error rounded'
                            : 'transition-transform'
                      }`}
                      onClick={() => {
                        if (!loading && phase === 'play') toggleCard(i);
                      }}
                      disabled={phase !== 'play'}
                      aria-disabled={(phase === 'play' && loading) || undefined}
                      aria-describedby={loading ? 'tichu-loading-description' : undefined}
                      aria-label={isBomb ? t('bombCardAriaLabel', { card: cardAlt(c) }) : cardAlt(c)}
                      aria-pressed={selectedCards.has(i)}
                    >
                      <AnimatedCard card={c} width={cardWidth * 0.9} />
                      {isBomb && (
                        <span
                          className="absolute -top-1 -right-1 text-[10px] rounded-full bg-ds-error px-1 text-white"
                          aria-hidden="true"
                          data-testid={`tichu-bomb-badge-${i}`}
                        >
                          💣
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {phase === 'play' && isHumanTurn && selectedCombo && (
                <div className="mt-2 text-center text-xs" data-testid="tichu-combo-preview">
                  {selectedCombo.type === 'invalid' ? (
                    <span className="font-medium text-ds-warning" data-testid="tichu-combo-invalid">
                      {t('invalidCombo')}
                    </span>
                  ) : (
                    <span className="text-ds-text-muted">
                      {t('comboPreview')}:{' '}
                      <span className="font-medium text-ds-accent">
                        {t(`combo.${selectedCombo.type}`)}
                        {selectedCombo.length > 0 ? ` (${selectedCombo.length})` : ''}
                      </span>
                      {selectedCombo.type === 'dog' && (
                        <span className="ml-1 text-ds-text-muted" data-testid="tichu-dog-note">
                          ({t('dogLeadNote')})
                        </span>
                      )}
                      {comparison && comparison !== 'unknown' && (
                        <span className="ml-1 text-ds-text-muted" data-testid="tichu-combo-comparison">
                          {t(`comparison.${comparison}`)}
                        </span>
                      )}
                    </span>
                  )}
                </div>
              )}
              {phase === 'play' && isHumanTurn && (
                <div className="flex justify-center gap-2 mt-2">
                  <button
                    type="button"
                    className={`${btnPrimary} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
                    onClick={handlePlay}
                    aria-disabled={loading || selectedCards.size === 0 || undefined}
                    aria-describedby={loading ? 'tichu-loading-description' : undefined}
                  >
                    {t('button.play')}
                  </button>
                  {state.tableCards.length > 0 && (
                    <button
                      type="button"
                      className={`${btnSecondary} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
                      onClick={handlePass}
                      aria-disabled={loading || undefined}
                      aria-describedby={loading ? 'tichu-loading-description' : undefined}
                    >
                      {t('button.pass')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* End phase scores */}
          {isGameEnd && (
            <div className="text-center text-ds-text-primary space-y-1">
              <div className="text-lg font-bold">{humanWon ? t('result.youWin') : t('result.youLose')}</div>
              <div className="text-sm">
                {t('label.teamA')}: {state.scores[0]}
              </div>
              <div className="text-sm">
                {t('label.teamB')}: {state.scores[1]}
              </div>
              {state.isOneTwo && <div className="text-xs opacity-75">{t('label.oneTwo')}</div>}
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
                value: String(cpuDifficulty),
                options: DIFFICULTY_OPTIONS,
                onSelect: (v: string) => handleDifficultyChange(Number.parseInt(v, 10)),
              },
              hintCheckboxItem(tc, hintEnabled, setHintEnabled),
            ],
          },
        ]}
      />
      <GameFooter className={gameTheme.tichu.footer}>
        <GameResetButton
          isGameEnd={isGameEnd}
          onReset={handleReset}
          requestConfirm={requestConfirm}
          loading={loading}
          dataTutorial="tichu-reset"
        />
      </GameFooter>
    </GamePageShell>
  );
}

/** Tichu page with tutorial wrapper. */
export const TichuPage = withTutorial(TichuPageContent, 'tichu', TUTORIAL_STEPS);
