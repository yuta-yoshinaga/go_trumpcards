import { useEffect, useMemo, useState } from 'react';
import { vintApi } from '../api/gameApi';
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
import { TrickDisplay } from '../components/TrickDisplay';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { badgeWarningColors } from '../styles/badgeStyles';
import { btnPrimary, btnSuccess, btnWarning } from '../styles/buttonStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { VintResponse } from '../types/card';
import { VintPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseVintCommand, VINT_HELP } from '../utils/cli/commands/vintCommands';
import { formatVintState } from '../utils/cli/formatters/vintFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';
import { vintBidBeats, vintLevelHasLegalBid, vintNextLegalBid } from '../utils/vintBid';

/** Denominations in bidding order — spades LOWEST, no trump highest. */
const DENOMS = [0, 1, 2, 3, 4];

/** Vint tutorial step definitions. */
const VINT_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="vint-info"]',
    messageKey: 'tutorial.info',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="vint-players"]',
    messageKey: 'tutorial.players',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="vint-hand"]',
    messageKey: 'tutorial.hand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="vint-actions"]',
    messageKey: 'tutorial.actions',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="vint-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

const VINT_PHASE_KEYS: Readonly<Record<number, string>> = {
  [VintPhase.BID]: 'bid',
  [VintPhase.PLAY]: 'play',
  [VintPhase.HAND_END]: 'handEnd',
  [VintPhase.GAME_END]: 'gameEnd',
};

/** Renders the Vint game page: Russian bridge, played without a dummy. */
export const VintPage = withTutorial(VintPageContent, 'vint', VINT_TUTORIAL_STEPS);

/** Inner content of the Vint page, wrapped by TutorialProvider. */
function VintPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('vint');
  const { state, loading, error, exec, retry } = useGameApi(vintApi.exec);

  const [bidLevel, setBidLevel] = useState(1);
  const [bidDenom, setBidDenom] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  // Fetch a fresh game on mount.
  useMountReset(exec);

  // **選択が下から追い越されたら前に送る。**他家が上を宣言すると、選んだままの
  // 組が不正になってボタンが無効のまま固まる。押せないだけで次に何を選べばよいか
  // 分からない状態を残さない (#4940 レビュー指摘)。
  const highBid = state?.highBid ?? null;
  const minLevel = state?.minLevel ?? 1;
  const maxLevel = state?.maxLevel ?? 7;
  useEffect(() => {
    if (vintBidBeats(bidDenom, bidLevel, highBid)) return;
    const next = vintNextLegalBid(highBid, minLevel, maxLevel);
    if (!next) return; // 出せる宣言が尽きた: パスしかない
    setBidLevel(next.level);
    setBidDenom(next.denom);
  }, [highBid, bidDenom, bidLevel, minLevel, maxLevel]);

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('vint');

  // **フックは早期 return より上。**`if (!state)` の下に置くと、初回レンダー
  // だけフック数が変わってページが骨組みのまま固まる (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('vint', state);
  const cliConfig: CliGameConfig<VintResponse, Parameters<typeof vintApi.exec>> = useMemo(
    () => ({
      gameName: 'vint',
      parseCommand: parseVintCommand,
      formatResponse: formatVintState,
      helpText: VINT_HELP,
      localCommand: hintLocalCommand(frontendHint),
    }),
    [frontendHint],
  );
  const { handleCommand } = useCliGame(exec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const { cardWidth, isMobile } = useCardDimensions();
  const phaseNames = usePhaseNames('vint', VINT_PHASE_KEYS);

  if (!state)
    return <GameSkeleton gameKey="vint" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 13 }} />;

  const messageBox = (
    <GameMessageBox message={state.message} messageCode={state.messageCode} messageParams={state.messageParams} />
  );

  const human = state.players.find((p) => p.isHuman);
  const isBid = state.phase === VintPhase.BID;
  const isPlay = state.phase === VintPhase.PLAY;
  const isHandEnd = state.phase === VintPhase.HAND_END;
  const isGameEnd = state.phase === VintPhase.GAME_END || state.gameEndFlag;
  // 人間は席 0 = チーム 0。勝敗はチームで判定する。
  const humanWon = isGameEnd && state.winnerTeam === 0;
  const isHumanBid = isBid && state.bidPlayerIdx === 0 && !isGameEnd;
  const isHumanPlay = isPlay && state.currentPlayerIdx === 0 && !isGameEnd;
  const declarer = state.declarerIdx >= 0 ? state.players[state.declarerIdx] : undefined;
  const declarerTricks = declarer ? state.teamTricks[declarer.team] : undefined;
  const contractTricks = state.highBid ? state.highBid.level + 6 : undefined;

  const playerLabel = (id: number, isHuman: boolean): string => (isHuman ? t('you') : t('cpu', { id }));
  const denomLabel = (denom: number): string => t(`denom.${denom}`);

  const canPlay = (i: number) => state.validPlays.includes(i);

  const levels: number[] = [];
  for (let l = state.minLevel; l <= state.maxLevel; l++) levels.push(l);

  // **既存の宣言を上回らない組は出せない。**サーバは同格も `<=` で弾くので、
  // 選ばせてからエラーで返すのではなく、選べないようにする (#4940)。
  const bidIsLegal = vintBidBeats(bidDenom, bidLevel, state.highBid);

  const handleBid = () => {
    exec('bid', { level: bidLevel, denom: bidDenom });
  };

  const handlePlay = () => {
    if (selected === null) return;
    exec('play', { cardIndex: selected });
    setSelected(null);
  };

  const handleManualReset = () => {
    hideActionLog();
    setSelected(null);
    exec('reset');
  };

  const result = state.lastResult;
  const renderPlayer = (p: (typeof state.players)[number]) => (
    <div
      key={`player-${p.id}`}
      data-testid="vint-player"
      className={`text-sm py-0.5 flex items-center gap-2 ${
        p.isCurrentTurn && !isGameEnd ? 'text-ds-warning' : 'text-ds-text-muted'
      } ${p.isHuman ? 'font-semibold' : ''}`}
    >
      <span>{playerLabel(p.id, p.isHuman)}</span>
      <span>({t('team', { n: p.team })})</span>
      {p.isDealer && <span className="text-ds-accent">[{t('dealer')}]</span>}
      {p.isDeclarer && <span className="text-ds-success">[{t('declarer')}]</span>}
      <span>{t('tricksWon', { n: p.tricksWon })}</span>
      {!p.isHuman && p.cards.length === 0 && <span>{t('hiddenHand', { count: p.cardCount })}</span>}
    </div>
  );

  return (
    <GamePageShell
      title={tc('nav.vint')}
      gameThemeBg={gameTheme.vint.bg}
      phaseName={phaseNames[state.phase]}
      isHumanTurn={isHumanBid || isHumanPlay}
      gamePath="/vint"
      gameEndFlag={isGameEnd}
      winShow={humanWon}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={<CliToggle cliEnabled={cliEnabled} onToggle={toggleCli} />}
    >
      {cliEnabled ? (
        <>
          <CliTerminal logEntries={logEntries} onCommand={handleCommand} disabled={loading} />
          <SettingsPanel
            title={tc('settings.title')}
            groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
          />
        </>
      ) : (
        <>
          <div className={`flex-1 overflow-y-auto pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`}>
            <div className="text-ds-text-primary text-center mb-2" data-tutorial="vint-info">
              <span className="mr-4">{t('hand', { n: state.handNumber })}</span>
              {state.highBid && (
                <span className="mr-4" data-testid="vint-contract">
                  {t('contract')}: {state.highBid.level} {denomLabel(state.highBid.denom)} (
                  {t('trickValue', { n: state.highBid.trickValue })})
                </span>
              )}
            </div>

            {isPlay && declarerTricks !== undefined && contractTricks !== undefined && (
              <div
                className="text-center mb-2 text-sm font-semibold text-ds-warning"
                data-testid="vint-contract-progress"
              >
                {t('progress.line', { won: declarerTricks, needed: contractTricks })}
              </div>
            )}

            <details
              className="mb-2 rounded bg-black/20 p-2 text-xs"
              data-testid="vint-rules"
              open={!isMobile || undefined}
            >
              <summary className="cursor-pointer select-none text-ds-text-primary">{t('rules')}</summary>
              <div className="pt-2">
                <div className="mb-2 text-center text-ds-text-muted" data-testid="vint-no-dummy">
                  {t('noDummyNote')}
                </div>
                <div data-testid="vint-ladder">
                  <div className="mb-1 text-ds-text-primary">{t('ladderTitle')}</div>
                  <div className="flex flex-wrap gap-x-3">
                    {DENOMS.map((d) => (
                      <span key={d} className={d === 0 ? 'text-ds-text-muted' : 'text-ds-text-primary'}>
                        {denomLabel(d)} ({state.trickValues[d]})
                      </span>
                    ))}
                  </div>
                  <div className="mt-1 text-ds-text-muted">{t('ladderNote')}</div>
                </div>
              </div>
            </details>

            {/* **相方がどの組・レベルで宣言し、誰がどこで降りたかは公開情報で、続けるか
                降りるかの判断そのもの。**パス (level=0) も区別して並べる (#7389)。 */}
            {state.bids.length > 0 && (
              <div className="mb-2 p-2 rounded bg-black/20 text-xs" data-testid="vint-bid-history">
                <div className="mb-1 text-ds-text-primary">{t('bidHistoryTitle')}</div>
                <div className="flex flex-wrap gap-x-3">
                  {state.bids.map((b, i) => (
                    <span key={`bid-${b.player}-${i}`} data-testid={`vint-bid-${i}`}>
                      {b.level === 0
                        ? t('bidHistoryPass', {
                            name: playerLabel(b.player, state.players[b.player]?.isHuman === true),
                          })
                        : t('bidHistoryEntry', {
                            name: playerLabel(b.player, state.players[b.player]?.isHuman === true),
                            level: b.level,
                            denom: denomLabel(b.denom),
                          })}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Score sheet */}
            <details
              className="mb-2 p-2 rounded bg-black/20 text-sm"
              data-testid="vint-scores"
              open={!isMobile || undefined}
            >
              <summary className="mb-1 cursor-pointer select-none text-ds-text-primary">{t('scoreTitle')}</summary>
              <div>
                {t('team', { n: 0 })}: {t('below')} {state.below[0]} / {t('above')} {state.above[0]} / {t('games')}{' '}
                {state.gamesWon[0]}
              </div>
              <div>
                {t('team', { n: 1 })}: {t('below')} {state.below[1]} / {t('above')} {state.above[1]} / {t('games')}{' '}
                {state.gamesWon[1]}
              </div>
              <div className="text-xs text-ds-text-muted">{t('gameTargetNote', { n: state.gameTarget })}</div>
            </details>

            {/* Players */}
            <div className="mb-1 flex justify-center" data-testid="vint-human-seat">
              {human && renderPlayer(human)}
            </div>
            <CpuAccordion playerCount={state.players.filter((p) => !p.isHuman).length} dataTutorial="vint-players">
              <div className="mb-1 text-ds-text-primary text-sm">{t('playersTitle')}</div>
              {state.players.filter((p) => !p.isHuman).map(renderPlayer)}
            </CpuAccordion>

            {/* Trick */}
            {state.trick.length > 0 && (
              <div className="mb-2 flex items-center gap-2" data-testid="vint-trick">
                <TrickDisplay
                  currentTrick={state.trick.map((card, i) => ({
                    playerIdx: (state.trickLeaderIdx + i) % state.players.length,
                    card,
                  }))}
                  players={state.players.map((player) => ({
                    id: player.id,
                    isHuman: player.isHuman,
                    team: player.team,
                  }))}
                  cardWidth={cardWidth}
                  label={t('trick')}
                  cardAriaLabelFor={(player, card) =>
                    t('trickCardLabel', { card: cardAlt(card), name: playerLabel(player.id, player.isHuman) })
                  }
                />
              </div>
            )}

            {/* Settlement */}
            {(isHandEnd || isGameEnd) && result && (
              <div
                className={`mb-2 p-2 rounded text-sm ${badgeWarningColors}`}
                data-testid="vint-settlement"
                role="status"
                aria-live="polite"
              >
                <div className="mb-1">{t('settlementTitle')}</div>
                <div>
                  {result.made
                    ? t('madeLine', { tricks: result.declarerTricks })
                    : t('setLine', { tricks: result.declarerTricks })}
                </div>
                <div>{t('trickPointsLine', { t0: result.trickPoints[0], t1: result.trickPoints[1] })}</div>
                {/* **両チームとも得点する。**ブリッジとの決定的な違い。 */}
                <div className="text-xs">{t('bothScoreNote')}</div>
                <div>{t('honourLine', { t0: result.honourPoints[0], t1: result.honourPoints[1] })}</div>
                <div>{t('aceLine', { t0: result.acePoints[0], t1: result.acePoints[1] })}</div>
                {(result.penalty[0] > 0 || result.penalty[1] > 0) && (
                  <div data-testid="vint-penalty">
                    {t('penaltyLine', { t0: result.penalty[0], t1: result.penalty[1] })}
                  </div>
                )}
              </div>
            )}
            {isMobile && messageBox}
            <ActionLogSection
              isEndPhase={isGameEnd}
              actionLog={actionLog}
              showActionLog={showActionLog}
              hideActionLog={hideActionLog}
            />

            <ErrorAlert message={error} onRetry={retry} />

            <label className="flex items-center gap-1 text-ds-text-primary text-xs w-full justify-center cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={frontendHintEnabled}
                onChange={(e) => setFrontendHintEnabled(e.target.checked)}
              />
              {tc('hint.toggle', { ns: 'tutorial' })}
            </label>
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            {isGameEnd && (
              <div className="text-ds-text-primary text-sm font-semibold">{humanWon ? t('win') : t('lose')}</div>
            )}
            <GameResetButton
              isGameEnd={isGameEnd}
              onReset={handleManualReset}
              requestConfirm={requestConfirm}
              loading={loading}
              dataTutorial="vint-reset-button"
            />
          </div>

          {/* Footer */}
          <GameFooter
            message={isMobile ? undefined : messageBox}
            className={`${gameTheme.vint.footer} px-4 py-2.5`}
            actions={
              isHumanBid || isHumanPlay || isHandEnd ? (
                <div className="flex flex-wrap gap-2 items-center" data-tutorial="vint-actions">
                  {isHumanBid && (
                    <>
                      <label className="text-ds-text-muted text-xs flex items-center gap-1" htmlFor="vint-level-select">
                        {t('levelLabel')}
                        <select
                          id="vint-level-select"
                          className="bg-black/30 text-ds-text-primary rounded px-1 min-h-[44px]"
                          value={bidLevel}
                          onChange={(e) => setBidLevel(Number(e.target.value))}
                        >
                          {levels.map((l) => (
                            <option key={l} value={l} disabled={!vintLevelHasLegalBid(l, state.highBid)}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-ds-text-muted text-xs flex items-center gap-1" htmlFor="vint-denom-select">
                        {t('denomLabel')}
                        <select
                          id="vint-denom-select"
                          className="bg-black/30 text-ds-text-primary rounded px-1 min-h-[44px]"
                          value={bidDenom}
                          onChange={(e) => setBidDenom(Number(e.target.value))}
                        >
                          {DENOMS.map((d) => (
                            <option key={d} value={d} disabled={!vintBidBeats(d, bidLevel, state.highBid)}>
                              {denomLabel(d)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className={btnPrimary}
                        onClick={handleBid}
                        disabled={loading || !bidIsLegal}
                        data-testid="vint-bid-button"
                      >
                        {t('bidButton')}
                      </button>
                      <span className="text-ds-text-primary text-sm" data-testid="vint-selected-trick-value">
                        {t('selectedTrickValue', { n: state.trickValues[bidDenom] + (bidLevel - 1) * 10 })}
                      </span>
                      {!bidIsLegal && (
                        <span className="text-ds-warning text-xs" data-testid="vint-bid-too-low">
                          {t('bidMustBeat')}
                        </span>
                      )}
                      <button type="button" className={btnWarning} onClick={() => exec('pass')} disabled={loading}>
                        {t('passButton')}
                      </button>
                    </>
                  )}

                  {isHumanPlay && (
                    <button
                      type="button"
                      className={btnSuccess}
                      onClick={handlePlay}
                      disabled={loading || selected === null}
                    >
                      {t('playButton')}
                    </button>
                  )}

                  {isHandEnd && !isGameEnd && (
                    <button type="button" className={btnSuccess} onClick={() => exec('next')} disabled={loading}>
                      {t('nextHand')}
                    </button>
                  )}
                </div>
              ) : null
            }
          >
            <div className="mb-2" data-tutorial="vint-hand">
              <div className="text-ds-text-muted text-xs mb-1">{t('yourHand')}</div>
              <div className="flex flex-wrap gap-1">
                {(human?.cards ?? []).map((c, i) => (
                  <button
                    key={`hand-${c.design}-${c.value}-${i}`}
                    type="button"
                    data-hint-action="play"
                    aria-pressed={selected === i}
                    onClick={() => setSelected(i)}
                    disabled={loading || (isPlay && !canPlay(i))}
                    className={`rounded ${selected === i ? 'ring-2 ring-ds-accent' : ''} ${
                      isPlay && !canPlay(i) ? 'opacity-40' : ''
                    }`}
                  >
                    <CardImage card={c} width={cardWidth} />
                  </button>
                ))}
              </div>
            </div>

            {isHumanBid && (
              <div className="text-ds-text-muted text-xs mb-2" data-testid="vint-bid-notice">
                {t('bidNotice')}
              </div>
            )}
            {isHumanPlay && (
              <div className="text-ds-text-muted text-xs mb-2" data-testid="vint-play-notice">
                {t('playNotice')}
              </div>
            )}
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
