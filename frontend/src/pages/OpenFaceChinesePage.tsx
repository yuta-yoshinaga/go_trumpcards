import { useCallback, useMemo } from 'react';
import { openfacechineseApi } from '../api/gameApi';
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
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useBreakpoint, useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { btnSuccess } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, OpenFaceChinesePlayer, OpenFaceChineseResponse } from '../types/card';
import { OpenFaceChinesePhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { OPENFACECHINESE_HELP, parseOpenfacechineseCommand } from '../utils/cli/commands/openfacechineseCommands';
import { formatOpenfacechineseState } from '../utils/cli/formatters/openfacechineseFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { isRequestedHint } from '../utils/hintRequest';
import { ofcPlacementFouls } from '../utils/ofcFoulRisk';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Row indices accepted by the backend `place` command. */
const ROW_FRONT = 0;
const ROW_MIDDLE = 1;
const ROW_BACK = 2;

/** Maximum number of cards each board row holds (front=3, middle=5, back=5). Mirrors the domain. */
const ROW_CAPACITIES = [3, 5, 5] as const;

/** Maps domain three-card hand ranks to their translation keys. */
const FRONT_RANK_KEYS: Record<number, string> = {
  1: 'highCard',
  2: 'pair',
  3: 'flush',
  4: 'straight',
  5: 'threeOfAKind',
  6: 'straightFlush',
};

/** Maps domain five-card hand ranks to their translation keys. */
const FIVE_CARD_RANK_KEYS: Record<number, string> = {
  0: 'highCard',
  1: 'onePair',
  2: 'twoPair',
  3: 'threeOfAKind',
  4: 'straight',
  5: 'flush',
  6: 'fullHouse',
  7: 'fourOfAKind',
  8: 'straightFlush',
  9: 'royalFlush',
  10: 'fiveOfAKind',
};

/** Returns true when the given row of a player's board is already full and cannot accept a card. */
export function isOfcRowFull(player: OpenFaceChinesePlayer | null, row: number): boolean {
  if (!player) return false;
  const rows = [player.front, player.middle, player.back];
  const cards = rows[row];
  return cards !== undefined && cards.length >= ROW_CAPACITIES[row];
}

/** Open Face Chinese Poker (OFC) tutorial step definitions. */
const OFC_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="ofc-info"]',
    messageKey: 'tutorial.info',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ofc-rows"]',
    messageKey: 'tutorial.rows',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ofc-place"]',
    messageKey: 'tutorial.place',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    // **反則ルールはチュートリアルで一度も説明していなかった (#4731)。**
    // 強さの順を守れないと得点を失うという OFC の核心。
    target: '[data-tutorial="ofc-rows"]',
    messageKey: 'tutorial.foulRule',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ofc-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

/** Maps numeric OFC phases to i18n phase-label keys. */
const OFC_PHASE_KEYS: Readonly<Record<number, string>> = {
  [OpenFaceChinesePhase.PLACING]: 'placing',
  [OpenFaceChinesePhase.ROUND_END]: 'roundEnd',
  [OpenFaceChinesePhase.GAME_END]: 'gameEnd',
};

/** Renders the Open Face Chinese Poker (OFC) game page. */
export const OpenFaceChinesePage = withTutorial(OpenFaceChinesePageContent, 'openfacechinese', OFC_TUTORIAL_STEPS);

/** Inner content of the OFC page, wrapped by TutorialProvider. */
function OpenFaceChinesePageContent() {
  const isLargeDesktop = useBreakpoint() === 'largeDesktop';
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('openfacechinese');
  const { state, loading, error, exec, retry } = useGameApi(openfacechineseApi.exec);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('openfacechinese');
  const resetArgs = useCallback(
    (): Parameters<typeof openfacechineseApi.exec> => [
      'reset',
      { config: { cpuDifficulty: state?.config.cpuDifficulty, playerCount: state?.config.playerCount } },
    ],
    [state],
  );
  const cliConfig: CliGameConfig<OpenFaceChineseResponse, Parameters<typeof openfacechineseApi.exec>> = useMemo(
    () => ({
      gameName: 'openfacechinese',
      resetArgs,
      parseCommand: parseOpenfacechineseCommand,
      formatResponse: formatOpenfacechineseState,
      helpText: OPENFACECHINESE_HELP,
    }),
    [resetArgs],
  );
  const { handleCommand } = useCliGame(exec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  // Fetch a fresh game on mount.
  useMountReset(exec);

  const phaseNames = usePhaseNames('openfacechinese', OFC_PHASE_KEYS);
  const { cardWidth, isMobile } = useCardDimensions();

  // **フックは早期 return より上。**`if (!state)` の下に置くと、初回レンダー
  // だけフック数が変わってページが骨組みのまま固まる (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('openfacechinese', state);

  // **OFC の核心ルールは「トップ ≦ ミドル ≦ バック」で、破ると反則。**それを
  // 破る置き方をしても、これまでは fouled バッジがラウンド終了後に出るだけで、
  // 置く前の警告は無かった (#4731)。
  //
  // **確定しているときだけ警告する。**まだ空きのある段は、あとで引く札で役が
  // 変わる。「弱そう」で警告すると、実際には成立する置き方まで避けさせる。
  //
  // このフックも早期 return より上に置く (上のコメントと同じ理由)。
  const foulRisk = useMemo(() => {
    const none = { front: false, middle: false, back: false };
    const placer = state?.players.find((p) => p.isHuman);
    const card = state?.currentCard;
    if (!state || !placer || !card) return none;
    if (state.phase !== OpenFaceChinesePhase.PLACING || !state.isHumanTurn) return none;
    const rows = { front: placer.front, middle: placer.middle, back: placer.back };
    return {
      front: ofcPlacementFouls(rows, card, 'front'),
      middle: ofcPlacementFouls(rows, card, 'middle'),
      back: ofcPlacementFouls(rows, card, 'back'),
    };
  }, [state]);
  const anyFoulRisk = foulRisk.front || foulRisk.middle || foulRisk.back;

  if (!state)
    return (
      <GameSkeleton gameKey="openfacechinese" layout={{ kind: 'casino-table', sections: [2], footerStyle: 'bet' }} />
    );

  const isGameEnd = state.phase === OpenFaceChinesePhase.GAME_END || state.gameEndFlag;
  const isPlacing = state.phase === OpenFaceChinesePhase.PLACING && !isGameEnd;
  const isRoundEnd = state.phase === OpenFaceChinesePhase.ROUND_END && !isGameEnd;
  const phaseName = phaseNames[state.phase] ?? '';

  const human = state.players.find((p) => p.isHuman) ?? null;
  const humanWon = isGameEnd && human !== null && state.winnerIdx === human.id;
  const canPlace = isPlacing && state.isHumanTurn && Boolean(state.currentCard);
  const frontFull = isOfcRowFull(human, ROW_FRONT);
  const middleFull = isOfcRowFull(human, ROW_MIDDLE);
  const backFull = isOfcRowFull(human, ROW_BACK);

  const handleReset = () => {
    hideActionLog();
    exec(...resetArgs());
  };

  const difficultyOptions = [
    { value: '0', label: t('settings.difficulty.easy') },
    { value: '1', label: t('settings.difficulty.normal') },
    { value: '2', label: t('settings.difficulty.hard') },
  ];

  const handlePlace = (row: number) => exec('place', { row });
  const handleNext = () => exec('nextround');
  const handleHint = () => exec('hint');
  const rowNames = ['front', 'middle', 'back'] as const;
  const rowStatus = (cards: Card[], capacity: number) => {
    const remaining = Math.max(0, capacity - cards.length);
    return remaining === 0 ? t('rowFull') : t('rowRemaining', { count: remaining });
  };
  const placementRowLabel = (row: number, player: OpenFaceChinesePlayer) =>
    `${t(`rows.${rowNames[row]}`)} ${rowStatus([player.front, player.middle, player.back][row], ROW_CAPACITIES[row])}`;

  const playerName = (player: OpenFaceChinesePlayer) => (player.isHuman ? t('you') : t('cpu', { n: player.id }));
  const playersById = new Map(state.players.map((player) => [player.id, player]));
  const wrapCpu = (player: OpenFaceChinesePlayer, board: React.ReactNode) =>
    player.isHuman ? board : <CpuAccordion playerCount={state.players.length - 1}>{board}</CpuAccordion>;

  /**
   * Renders a single row of a player's board, padding empty slots up to `capacity`.
   * When `place` is supplied (the human's own rows during placing), the slot area
   * becomes a tap target that places the pending card into that row via the same
   * `place` action the dedicated buttons use; a full row is rendered inactive.
   */
  const renderRow = (
    label: string,
    cards: Card[],
    capacity: number,
    keyPrefix: string,
    place?: { row: number; full: boolean },
  ) => {
    // A fieldset+legend names the whole row for SR (count + card contents), since
    // the empty slots are decorative and biome forbids role="group" on a div.
    const cardNames = cards.map(cardAlt).join(', ');
    const rowLabel = `${label} ${rowStatus(cards, capacity)}`;
    const rowAria = cardNames
      ? t('rowAriaFilled', { label: rowLabel, count: cards.length, cards: cardNames })
      : t('rowAriaEmpty', { label: rowLabel, count: cards.length });
    const slots = (
      <div className="flex gap-1 flex-wrap">
        {cards.map((c, i) => (
          <CardImage key={`${keyPrefix}-${i}`} card={c} width={Math.round(cardWidth * 0.62)} />
        ))}
        {Array.from({ length: Math.max(0, capacity - cards.length) }).map((_, i) => (
          <div
            key={`${keyPrefix}-empty-${i}`}
            className="rounded border border-dashed border-white/20 bg-black/20"
            style={{ width: Math.round(cardWidth * 0.62), height: Math.round(cardWidth * 0.62 * 1.4) }}
            aria-hidden="true"
          />
        ))}
      </div>
    );
    return (
      <fieldset className="flex flex-col gap-1 border-0 p-0 m-0" data-testid={`ofc-row-${keyPrefix}`}>
        <legend className="sr-only">{rowAria}</legend>
        <span className="text-ds-text-muted text-[11px]" aria-hidden="true">
          {rowLabel}
        </span>
        {place ? (
          <button
            type="button"
            className="rounded p-1 text-left enabled:cursor-pointer enabled:hover:ring-1 enabled:hover:ring-ds-warning enabled:focus-visible:ring-1 enabled:focus-visible:ring-ds-warning disabled:opacity-50 disabled:cursor-not-allowed"
            onClick={() => handlePlace(place.row)}
            disabled={loading || place.full}
            aria-disabled={place.full}
            aria-label={t('placeRowAria', { label: rowLabel })}
            data-testid={`ofc-place-row-${keyPrefix}`}
          >
            {slots}
          </button>
        ) : (
          slots
        )}
      </fieldset>
    );
  };

  const messageBox = (
    <GameMessageBox message={state.message} messageCode={state.messageCode} messageParams={state.messageParams} />
  );

  return (
    <GamePageShell
      title={tc('nav.openfacechinese')}
      gameThemeBg={gameTheme.openfacechinese.bg}
      phaseName={phaseName}
      gamePath="/openfacechinese"
      gameEndFlag={isGameEnd}
      winShow={humanWon}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
    >
      <SettingsPanel
        title={tc('settings.title')}
        groups={[
          {
            items: [
              {
                type: 'select',
                id: 'ofc-difficulty',
                label: t('settings.cpuDifficulty'),
                value: String(state.config.cpuDifficulty),
                options: difficultyOptions,
                onSelect: (v: string) =>
                  exec('reset', { config: { cpuDifficulty: Number(v), playerCount: state.config.playerCount } }),
              },
              {
                type: 'select',
                id: 'ofc-player-count',
                label: t('settings.playerCount'),
                value: String(state.config.playerCount),
                options: [2, 3, 4].map((n) => ({ value: String(n), label: String(n) })),
                onSelect: (v: string) =>
                  exec('reset', { config: { cpuDifficulty: state.config.cpuDifficulty, playerCount: Number(v) } }),
              },
              hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled),
            ],
          },
        ]}
      />
      {cliEnabled ? (
        <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
      ) : (
        <>
          <div className="flex-1 overflow-y-auto pt-3 px-4 lg:px-8">
            {/* Round info */}
            <div
              className="mb-3 p-2 rounded bg-black/30 flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm"
              data-tutorial="ofc-info"
            >
              <span className="font-semibold text-ds-warning">{t('round', { round: state.roundNumber })}</span>
              {state.players.map((player) => (
                <span
                  key={player.id}
                  className="flex items-center gap-1 text-ds-text-muted"
                  data-testid={`ofc-total-score-${player.id}`}
                >
                  <span>{playerName(player)}</span>
                  <span>{t('totalScore', { score: player.totalScore })}</span>
                </span>
              ))}
            </div>

            {/* Announce the pending card by name whenever it changes (persistent region). */}
            <span className="sr-only" role="status" aria-live="polite" data-testid="ofc-pending-announce">
              {canPlace && state.currentCard ? t('pendingAnnounce', { card: cardAlt(state.currentCard) }) : ''}
            </span>

            {/* Pending card and boards share a row on large desktop so the human board stays above the fold. */}
            <div
              className={isLargeDesktop ? 'grid grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3' : ''}
              data-testid={isLargeDesktop ? 'ofc-large-desktop-layout' : undefined}
            >
              {/* Pending card to place */}
              {canPlace && human && state.currentCard && (
                <div
                  className={`mb-3 p-3 rounded bg-black/30 text-center flex flex-col items-center gap-2 ${isLargeDesktop ? 'row-start-1 col-start-1' : ''}`}
                  data-tutorial="ofc-place"
                >
                  <span className="text-ds-text-muted text-xs">{t('pendingTitle')}</span>
                  <CardImage card={state.currentCard} width={cardWidth} />
                  <span className="text-ds-text-primary text-sm">{t('placePrompt')}</span>
                  {/* 反則になる段は色だけでなく文言でも知らせる (色は SR に届かない)。 */}
                  <span
                    className={anyFoulRisk ? 'text-ds-error-text text-xs' : 'sr-only'}
                    role="status"
                    aria-live="polite"
                    data-testid="ofc-foul-risk-warning"
                  >
                    {anyFoulRisk
                      ? t('foulRiskWarning', {
                          rows: (['front', 'middle', 'back'] as const)
                            .filter((r) => foulRisk[r])
                            .map((r) => t(`rows.${r}`))
                            .join('・'),
                        })
                      : ''}
                  </span>
                  <div className="flex flex-wrap justify-center gap-2 mt-1">
                    <button
                      type="button"
                      className={[btnSuccess, foulRisk.front ? 'ring-2 ring-ds-error' : ''].filter(Boolean).join(' ')}
                      onClick={() => handlePlace(ROW_FRONT)}
                      disabled={loading || frontFull}
                      aria-disabled={frontFull}
                      aria-label={t('placeRowAria', { label: placementRowLabel(ROW_FRONT, human) })}
                      data-foul-risk={foulRisk.front ? 'true' : undefined}
                      data-testid="place-front"
                    >
                      {t('place.front')}
                    </button>
                    <button
                      type="button"
                      className={[btnSuccess, foulRisk.middle ? 'ring-2 ring-ds-error' : ''].filter(Boolean).join(' ')}
                      onClick={() => handlePlace(ROW_MIDDLE)}
                      disabled={loading || middleFull}
                      aria-disabled={middleFull}
                      aria-label={t('placeRowAria', { label: placementRowLabel(ROW_MIDDLE, human) })}
                      data-foul-risk={foulRisk.middle ? 'true' : undefined}
                      data-testid="place-middle"
                    >
                      {t('place.middle')}
                    </button>
                    <button
                      type="button"
                      className={[btnSuccess, foulRisk.back ? 'ring-2 ring-ds-error' : ''].filter(Boolean).join(' ')}
                      onClick={() => handlePlace(ROW_BACK)}
                      disabled={loading || backFull}
                      aria-disabled={backFull}
                      aria-label={t('placeRowAria', { label: placementRowLabel(ROW_BACK, human) })}
                      data-foul-risk={foulRisk.back ? 'true' : undefined}
                      data-testid="place-back"
                    >
                      {t('place.back')}
                    </button>
                    <button type="button" className={btnSuccess} onClick={handleHint} disabled={loading}>
                      {t('hint.button')}
                    </button>
                  </div>
                  <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />
                  {state.hint && isRequestedHint(state) && (
                    <p className="text-center text-sm text-ds-accent mt-1" data-testid="ofc-hint">
                      {t('hint.text', {
                        row: t(`rows.${rowNames[state.hint.row] ?? 'back'}`),
                        reason: t(`hint.${state.hint.reason}`),
                      })}
                    </p>
                  )}
                </div>
              )}

              {/* Player boards */}
              <div
                className={isLargeDesktop ? 'contents' : 'grid gap-3 sm:grid-cols-2'}
                data-tutorial={isLargeDesktop ? undefined : 'ofc-rows'}
              >
                {state.players.map((p, playerIndex) => {
                  const cpuRow = state.players.slice(0, playerIndex + 1).filter((player) => !player.isHuman).length;
                  return (
                    <div
                      className={isLargeDesktop ? (p.isHuman ? 'col-start-2 row-start-1' : 'col-start-3') : ''}
                      style={isLargeDesktop && !p.isHuman ? { gridRowStart: String(cpuRow) } : undefined}
                      key={`layout-${p.id}`}
                      data-tutorial={isLargeDesktop && p.isHuman ? 'ofc-rows' : undefined}
                    >
                      {wrapCpu(
                        p,
                        <div
                          key={`player-${p.id}`}
                          className={`p-3 rounded bg-black/20 ${p.id === state.currentPlayerIdx && isPlacing ? 'ring-1 ring-ds-warning' : ''}`}
                          data-testid={`player-${p.id}`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-ds-text-primary text-sm font-semibold">{playerName(p)}</span>
                            <div className="flex items-center gap-2 text-xs">
                              {p.fouled && (
                                <span className="text-ds-error-text font-semibold" role="status">
                                  {t('fouled')}
                                </span>
                              )}
                              {p.fantasyland && (
                                <span className="text-ds-accent font-semibold" role="status">
                                  {t('fantasyland')}
                                </span>
                              )}
                            </div>
                          </div>
                          {p.fantasyland && (isPlacing || isRoundEnd || isGameEnd) && (
                            <p className="text-ds-text-primary text-xs mb-2">
                              {t(isPlacing ? 'fantasylandRound' : 'fantasylandEarned')}
                            </p>
                          )}
                          <div className="flex flex-col gap-2">
                            {renderRow(
                              t('rows.front'),
                              p.front,
                              3,
                              `front-${p.id}`,
                              canPlace && p.isHuman ? { row: ROW_FRONT, full: frontFull } : undefined,
                            )}
                            {renderRow(
                              t('rows.middle'),
                              p.middle,
                              5,
                              `middle-${p.id}`,
                              canPlace && p.isHuman ? { row: ROW_MIDDLE, full: middleFull } : undefined,
                            )}
                            {renderRow(
                              t('rows.back'),
                              p.back,
                              5,
                              `back-${p.id}`,
                              canPlace && p.isHuman ? { row: ROW_BACK, full: backFull } : undefined,
                            )}
                          </div>
                          {isRoundEnd && (
                            <div
                              className="mt-2 flex flex-col gap-1 text-xs"
                              data-testid={`round-score-breakdown-${p.id}`}
                            >
                              {p.rowDetails.map((detail) => {
                                const row = rowNames[detail.row];
                                const rankKey = (detail.row === ROW_FRONT ? FRONT_RANK_KEYS : FIVE_CARD_RANK_KEYS)[
                                  detail.rank
                                ];
                                const outcome = detail.comparisons.map((comparison) => {
                                  const opponentName = playerName(
                                    playersById.get(comparison.opponentId) as OpenFaceChinesePlayer,
                                  );
                                  return t(
                                    comparison.outcome > 0 ? 'rowWin' : comparison.outcome < 0 ? 'rowLoss' : 'rowDraw',
                                    {
                                      opponent: opponentName,
                                    },
                                  );
                                });
                                return (
                                  <div key={detail.row} data-testid={`row-result-${p.id}-${row}`}>
                                    {t('rowScoreDetail', {
                                      row: t(`rows.${row}`),
                                      rank: t(`handRanks.${rankKey}`),
                                      result: outcome.join(t('listSeparator')),
                                      score: detail.score,
                                    })}
                                  </div>
                                );
                              })}
                              <span data-testid={`round-score-total-${p.id}`}>
                                {t('roundScoreEquation', {
                                  rows: p.rowDetails.reduce((sum, detail) => sum + detail.score, 0),
                                  scoop: p.scoopScore,
                                  royalty: p.royaltyAdjustment,
                                  round: p.roundScore,
                                })}
                              </span>
                              <span className="text-ds-text-primary" data-testid={`round-score-${p.id}`}>
                                {t('roundScore', { score: p.roundScore })}
                              </span>
                              {p.royalty > 0 && (
                                <span className="text-ds-success">{t('royalty', { points: p.royalty })}</span>
                              )}
                              <span className="text-ds-text-muted">{t('totalScore', { score: p.totalScore })}</span>
                            </div>
                          )}
                        </div>,
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {isRoundEnd && (
              <div className="mt-3 text-center text-ds-text-primary text-sm font-semibold">{t('roundEndTitle')}</div>
            )}

            {isMobile && messageBox}

            <ActionLogSection
              isEndPhase={isGameEnd}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />
          </div>

          {/* Footer: next round / reset */}
          <GameFooter
            message={isMobile ? undefined : messageBox}
            className={`${gameTheme.openfacechinese.footer} px-4 py-2.5`}
          >
            <ErrorAlert message={error} onRetry={retry} />
            <div className="flex flex-wrap gap-2 items-center">
              {isGameEnd && <span className="text-ds-text-primary text-sm font-semibold mr-1">{t('gameEnd')}</span>}

              {isRoundEnd && (
                <button
                  type="button"
                  className={btnSuccess}
                  onClick={handleNext}
                  disabled={loading}
                  data-testid="next-button"
                >
                  {t('next')}
                </button>
              )}

              <GameResetButton
                isGameEnd={isGameEnd}
                onReset={handleReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="ofc-reset-button"
              />
            </div>
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
