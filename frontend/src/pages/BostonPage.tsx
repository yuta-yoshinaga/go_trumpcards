import { useCallback, useMemo, useState } from 'react';
import { bostonApi } from '../api/gameApi';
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
import { useCardKeyboardNav } from '../hooks/useCardKeyboardNav';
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
import type { BostonBidOption, BostonResponse } from '../types/card';
import { BostonPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { BOSTON_HELP, parseBostonCommand } from '../utils/cli/commands/bostonCommands';
import { formatBostonState } from '../utils/cli/formatters/bostonFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Suit glyphs by design value (1=Spade … 4=Diamond). */
const SUIT_GLYPHS: Readonly<Record<number, string>> = { 1: '♠', 2: '♣', 3: '♥', 4: '♦' };

/** Bid kinds as sent on the wire (sync: `BostonBidKind`). */
const KIND_TRICKS = 1;
const KIND_MISERE = 2;

/** Boston tutorial step definitions. */
const BOSTON_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="boston-info"]',
    messageKey: 'tutorial.info',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="boston-players"]',
    messageKey: 'tutorial.players',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="boston-hand"]',
    messageKey: 'tutorial.hand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="boston-actions"]',
    messageKey: 'tutorial.actions',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="boston-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

const BOSTON_PHASE_KEYS: Readonly<Record<number, string>> = {
  [BostonPhase.BID]: 'bid',
  [BostonPhase.CALL_PARTNER]: 'callPartner',
  [BostonPhase.PLAY]: 'play',
  [BostonPhase.HAND_END]: 'handEnd',
  [BostonPhase.GAME_END]: 'gameEnd',
};

/** Renders the Boston game page: the 18th-century Whist derivative. */
export const BostonPage = withTutorial(BostonPageContent, 'boston', BOSTON_TUTORIAL_STEPS);

/** Inner content of the Boston page, wrapped by TutorialProvider. */
function BostonPageContent() {
  const { cardWidth, isMobile } = useCardDimensions();
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('boston');
  const { state, loading, error, exec, retry } = useGameApi(bostonApi.exec);

  const [bidLevel, setBidLevel] = useState<number | null>(null);
  const [bidSuit, setBidSuit] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);

  useMountReset(exec);

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('boston');

  // **フックは早期 return より上。**`if (!state)` の下に置くと、初回レンダー
  // だけフック数が変わってページが骨組みのまま固まる (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('boston', state);
  const cliConfig: CliGameConfig<BostonResponse, Parameters<typeof bostonApi.exec>> = useMemo(
    () => ({
      gameName: 'boston',
      parseCommand: parseBostonCommand,
      formatResponse: formatBostonState,
      helpText: BOSTON_HELP,
      localCommand: hintLocalCommand(frontendHint),
    }),
    [frontendHint],
  );
  const { handleCommand } = useCliGame(exec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const phaseNames = usePhaseNames('boston', BOSTON_PHASE_KEYS);

  const handlePlay = useCallback(() => {
    if (selected === null || !state?.validPlays.includes(selected)) return;
    exec('play', { cardIndex: selected });
    setSelected(null);
  }, [exec, selected, state?.validPlays]);

  const selectValidCard = useCallback(
    (index: number) => {
      if (state?.validPlays.includes(index)) setSelected(index);
    },
    [state?.validPlays],
  );
  const clearSelection = useCallback(() => setSelected(null), []);

  useCardKeyboardNav({
    cardCount: state?.players.find((p) => p.isHuman)?.cards.length ?? 0,
    onToggle: selectValidCard,
    onConfirm: handlePlay,
    onClear: clearSelection,
    enabled:
      !!state && state.phase === BostonPhase.PLAY && state.currentPlayerIdx === 0 && !state.gameEndFlag && !loading,
  });

  if (!state)
    return <GameSkeleton gameKey="boston" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 13 }} />;

  const human = state.players.find((p) => p.isHuman);
  const isBid = state.phase === BostonPhase.BID;
  const isCallPartner = state.phase === BostonPhase.CALL_PARTNER;
  const isPlay = state.phase === BostonPhase.PLAY;
  const isHandEnd = state.phase === BostonPhase.HAND_END;
  const isGameEnd = state.phase === BostonPhase.GAME_END || state.gameEndFlag;
  const humanWon = isGameEnd && state.winnerIdx === 0;
  const isHumanBid = isBid && state.bidPlayerIdx === 0 && !isGameEnd;
  const isHumanCallPartner = isCallPartner && state.declarerIdx === 0 && !isGameEnd;
  const isHumanPlay = isPlay && state.currentPlayerIdx === 0 && !isGameEnd;
  const highBidOption = state.highBid
    ? state.bidOptions.find((option) => option.level === state.highBid?.level)
    : undefined;
  const contractProgress = highBidOption
    ? highBidOption.kind === KIND_MISERE
      ? t('misereProgress', { tricks: state.declarerTricks })
      : highBidOption.kind === KIND_TRICKS
        ? t('trickProgress', { tricks: state.declarerTricks, target: highBidOption.tricks })
        : t('piccolissimoProgress', { tricks: state.declarerTricks })
    : null;

  const playerLabel = (id: number, isHuman: boolean): string => (isHuman ? t('you') : t('cpu', { id }));
  const suitGlyph = (suit: number): string => SUIT_GLYPHS[suit] ?? t('noTrump');
  const bidLabel = (name: string): string => t(`bid.${name}`);

  /** What a bid asks of you, in words — the three kinds differ in win condition. */
  const kindLabel = (o: BostonBidOption): string => {
    if (o.kind === KIND_TRICKS) return t('kindTricks', { n: o.tricks });
    if (o.kind === KIND_MISERE) return t('kindMisere');
    return t('kindPiccolissimo');
  };

  // **立っている宣言より上しか選べない。**
  const selectable = state.bidOptions.filter((o) => !state.highBid || o.level > state.highBid.level);
  const chosen = state.bidOptions.find((o) => o.level === bidLevel) ?? null;

  const canPlay = (i: number) => state.validPlays.includes(i);

  const handleBid = () => {
    if (bidLevel === null) return;
    exec('bid', { level: bidLevel, suit: chosen?.needsTrump ? bidSuit : undefined });
    setBidLevel(null);
  };

  const handleManualReset = () => {
    hideActionLog();
    setSelected(null);
    setBidLevel(null);
    exec('reset');
  };

  const messageBox = (
    <GameMessageBox message={state.message} messageCode={state.messageCode} messageParams={state.messageParams} />
  );

  return (
    <GamePageShell
      title={tc('nav.boston')}
      gameThemeBg={gameTheme.boston.bg}
      phaseName={phaseNames[state.phase]}
      isHumanTurn={isHumanBid || isHumanCallPartner || isHumanPlay}
      gamePath="/boston"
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
            <div className="text-ds-text-primary text-center mb-2" data-tutorial="boston-info">
              <span className="mr-4">{t('hand', { n: state.handNumber, target: state.targetHands })}</span>
              {state.highBid && (
                <span className="mr-4" data-testid="boston-contract">
                  {t('contract')}: {bidLabel(state.highBid.name)} {suitGlyph(state.trumpSuit)}
                  {isPlay && contractProgress && (
                    <span className="ml-2 text-ds-text-muted" data-testid="boston-contract-progress">
                      {contractProgress}
                    </span>
                  )}
                </span>
              )}
            </div>

            {/* The ladder — the one thing the ordering of this game turns on. */}
            <details
              className="mb-2 p-2 rounded bg-black/20 text-xs"
              data-testid="boston-ladder"
              open={!isMobile || undefined}
            >
              <summary
                className="mb-1 cursor-pointer select-none text-ds-text-primary"
                data-testid="boston-ladder-summary"
              >
                {t('ladderSummary')}
              </summary>
              <ol className="flex flex-col gap-0.5">
                {state.bidOptions.map((o) => (
                  <li
                    key={o.level}
                    className={o.kind === KIND_TRICKS ? 'text-ds-text-muted' : 'text-ds-warning font-semibold'}
                  >
                    {o.level}. {bidLabel(o.name)} — {kindLabel(o)}
                    {o.exposed && ` [${t('exposedTag')}]`}
                    {o.canCallPartner && ` [${t('partnerTag')}]`} ({t('payout', { n: o.payout })})
                  </li>
                ))}
              </ol>
              <div className="mt-1 text-ds-text-muted">{t('ladderNote')}</div>
            </details>

            {/* **相方がどの段で宣言し、誰がどこで降りたかは公開情報で、続けるか降りるかの
                判断そのもの。**パス (level=0) も区別して並べる (#7388)。 */}
            {state.bids.length > 0 && (
              <div className="mb-2 p-2 rounded bg-black/20 text-xs" data-testid="boston-bid-history">
                <div className="mb-1 text-ds-text-primary">{t('bidHistoryTitle')}</div>
                <div className="flex flex-wrap gap-x-3">
                  {state.bids.map((b, i) => (
                    <span key={`bid-${b.player}-${i}`} data-testid={`boston-bid-${i}`}>
                      {b.level === 0
                        ? t('bidHistoryPass', {
                            name: playerLabel(b.player, state.players[b.player]?.isHuman === true),
                          })
                        : t('bidHistoryEntry', {
                            name: playerLabel(b.player, state.players[b.player]?.isHuman === true),
                            bid: b.suit > 0 ? `${bidLabel(b.name)} ${SUIT_GLYPHS[b.suit]}` : bidLabel(b.name),
                          })}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Players */}
            <div className="mb-2 p-2 rounded bg-black/30" data-tutorial="boston-players">
              <div className="mb-1 text-ds-text-primary text-sm">{t('playersTitle')}</div>
              {state.players.map((p) => (
                <div
                  key={`player-${p.id}`}
                  data-testid="boston-player"
                  className={`text-sm py-0.5 flex items-center gap-2 ${
                    p.isCurrentTurn && !isGameEnd ? 'text-ds-warning' : 'text-ds-text-muted'
                  } ${p.isHuman ? 'font-semibold' : ''}`}
                >
                  <span>{playerLabel(p.id, p.isHuman)}</span>
                  {p.isDealer && <span className="text-ds-accent">[{t('dealer')}]</span>}
                  {p.isDeclarer && <span className="text-ds-success">[{t('declarer')}]</span>}
                  {p.isPartner && <span className="text-ds-success">[{t('partner')}]</span>}
                  <span>{t('tricksWon', { n: p.tricksWon })}</span>
                  <span>{t('chips', { n: p.chips })}</span>
                  {!p.isHuman && p.cards.length === 0 && <span>{t('hiddenHand', { count: p.cardCount })}</span>}
                </div>
              ))}
              {/* **サーバは公開しているのに、画面はそれを描いていなかった。**
                  「on the Table」契約では最初のトリック後に落札者の手札が、精算では
                  全員の手札が `cards` に載って届くが、Web はどこにも並べていなかった
                  (#6525)。CUI は以前から出している。 */}
              {state.players
                .filter((p) => !p.isHuman && p.cards.length > 0)
                .map((p) => (
                  <div key={`exposed-${p.id}`} className="flex items-center gap-2 py-0.5 flex-wrap">
                    <span className="text-ds-text-muted text-sm">{playerLabel(p.id, p.isHuman)}</span>
                    <div className="flex gap-1 flex-wrap" data-testid={`boston-exposed-${p.id}`}>
                      {p.cards.map((c, i) => (
                        <CardImage
                          key={`exposed-${p.id}-${c.design}-${c.value}-${i}`}
                          card={c}
                          width={cardWidth * 0.7}
                        />
                      ))}
                    </div>
                  </div>
                ))}
            </div>

            {/* Trick */}
            {state.trick.length > 0 && (
              <div className="mb-2 flex items-center gap-2" data-testid="boston-trick">
                <span className="text-ds-text-muted text-sm">{t('trick')}</span>
                {state.trick.map((c, i) => {
                  const playerIdx = (state.trickLeaderIdx + i) % state.players.length;
                  const player = state.players[playerIdx];
                  const name = playerLabel(player.id, player.isHuman);
                  return (
                    <div key={`trick-${c.design}-${c.value}-${i}`} className="text-center">
                      <CardImage
                        card={c}
                        width={cardWidth}
                        ariaLabel={t('trickCardAria', { card: cardAlt(c), name })}
                      />
                      <div className="text-xs mt-1 text-ds-text-muted">{name}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Settlement */}
            {(isHandEnd || isGameEnd) && (
              <div
                className={`mb-2 p-2 rounded text-sm ${badgeWarningColors}`}
                data-testid="boston-settlement"
                role="status"
                aria-live="polite"
              >
                <div className="mb-1">{t('settlementTitle')}</div>
                <div>
                  {state.bidMade
                    ? t('madeLine', { tricks: state.declarerTricks })
                    : t('failedLine', { tricks: state.declarerTricks })}
                </div>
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

            <div className="flex justify-end">
              <GameResetButton
                isGameEnd={isGameEnd}
                onReset={handleManualReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="boston-reset-button"
              />
            </div>
          </div>

          {/* Footer */}
          <GameFooter
            className={`${gameTheme.boston.footer} px-4 py-2.5`}
            message={isMobile ? undefined : messageBox}
            actions={
              <div className="flex flex-wrap gap-2 items-center" data-tutorial="boston-actions">
                {isHumanBid && (
                  <>
                    <label className="text-ds-text-muted text-xs flex items-center gap-1" htmlFor="boston-bid-select">
                      {t('contract')}
                      <select
                        id="boston-bid-select"
                        className="bg-black/30 text-ds-text-primary rounded px-1 min-h-[44px]"
                        value={bidLevel ?? ''}
                        onChange={(e) => setBidLevel(e.target.value === '' ? null : Number(e.target.value))}
                      >
                        <option value="">—</option>
                        {selectable.map((o) => (
                          <option key={o.level} value={o.level}>
                            {o.level}. {bidLabel(o.name)}
                          </option>
                        ))}
                      </select>
                    </label>

                    {/* **切札が要るのはトリック宣言だけ。**ミゼールでは出さない。 */}
                    {chosen?.needsTrump && (
                      <label
                        className="text-ds-text-muted text-xs flex items-center gap-1"
                        htmlFor="boston-suit-select"
                      >
                        {t('suitLabel')}
                        <select
                          id="boston-suit-select"
                          className="bg-black/30 text-ds-text-primary rounded px-1 min-h-[44px]"
                          value={bidSuit}
                          onChange={(e) => setBidSuit(Number(e.target.value))}
                        >
                          {[1, 2, 3, 4].map((s) => (
                            <option key={s} value={s}>
                              {SUIT_GLYPHS[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <button
                      type="button"
                      className={btnPrimary}
                      onClick={handleBid}
                      disabled={loading || bidLevel === null}
                    >
                      {t('bidButton')}
                    </button>
                    <button type="button" className={btnWarning} onClick={() => exec('pass')} disabled={loading}>
                      {t('passButton')}
                    </button>
                  </>
                )}

                {isHumanCallPartner && (
                  <>
                    {state.players
                      .filter((p) => p.id !== state.declarerIdx)
                      .map((p) => (
                        <button
                          key={`partner-${p.id}`}
                          type="button"
                          className={btnPrimary}
                          onClick={() => exec('callpartner', { partner: p.id })}
                          disabled={loading}
                        >
                          {t('callButton', { name: playerLabel(p.id, p.isHuman) })}
                        </button>
                      ))}
                    <button
                      type="button"
                      className={btnWarning}
                      onClick={() => exec('callpartner', { partner: -1 })}
                      disabled={loading}
                    >
                      {t('aloneButton')}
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

                {isGameEnd && (
                  <span className="text-ds-text-primary text-sm font-semibold mr-1">
                    {humanWon ? t('win') : t('lose', { name: playerLabel(state.winnerIdx, state.winnerIdx === 0) })}
                  </span>
                )}
              </div>
            }
          >
            <div className="mb-2" data-tutorial="boston-hand">
              <div className="text-ds-text-muted text-xs mb-1">{t('yourHand')}</div>
              <div className="flex flex-wrap gap-1">
                {(human?.cards ?? []).map((c, i) => (
                  <button
                    key={`hand-${c.design}-${c.value}-${i}`}
                    type="button"
                    aria-pressed={selected === i}
                    data-hint-action="play"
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
              <div className="text-ds-text-muted text-xs mb-2" data-testid="boston-bid-notice">
                {t('bidNotice')}
              </div>
            )}
            {isHumanCallPartner && (
              <div className="text-ds-text-muted text-xs mb-2" data-testid="boston-partner-notice">
                {t('partnerNotice')}
              </div>
            )}
            {isHumanPlay && (
              <div className="text-ds-text-muted text-xs mb-2" data-testid="boston-play-notice">
                {t('playNotice')}
              </div>
            )}
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
