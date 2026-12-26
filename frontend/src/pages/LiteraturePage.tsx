import { useMemo, useState } from 'react';
import { literatureApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardImage } from '../components/CardImage';
import { ConfirmDialog } from '../components/ConfirmDialog';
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
import { useMountReset } from '../hooks/useMountReset';
import { usePhaseNames } from '../hooks/usePhaseNames';
import { btnPrimary, btnSuccess } from '../styles/buttonStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { LiteratureClaim, LiteratureResponse } from '../types/card';
import { LiteraturePhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import {
  LITERATURE_HELP,
  literatureLocalCommand,
  parseLiteratureCommand,
} from '../utils/cli/commands/literatureCommands';
import { formatLiteratureState } from '../utils/cli/formatters/literatureFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Half-suit ownership codes (sync: `LiteratureHalfSuitState`). */
const STATE_OPEN = 0;
const STATE_CANCELLED = 3;
// `LiteratureClaim.outcome` の 3 通り。**cancelled と lost は別物**で、無効は
// どちらのものにもならず、lost は相手チームの獲得になる。
const CLAIM_WON = 0;
const CLAIM_CANCELLED = 1;

/**
 * The wire carries suits by name, but `ask` takes the numeric suit the domain
 * uses (1 = Spade … 4 = Diamond), so the two have to be bridged here.
 */
const SUIT_NUMBER: Readonly<Record<string, number>> = { SPADE: 1, CLOVER: 2, HEART: 3, DIAMOND: 4 };

/** Literature tutorial step definitions. */
const LITERATURE_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="literature-info"]',
    messageKey: 'tutorial.info',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="literature-players"]',
    messageKey: 'tutorial.players',
    placement: 'bottom',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="literature-hand"]',
    messageKey: 'tutorial.hand',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="literature-actions"]',
    messageKey: 'tutorial.actions',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="literature-reset-button"]',
    messageKey: 'tutorial.resetButton',
    placement: 'top',
    advanceOn: 'next',
  },
];

const LITERATURE_PHASE_KEYS: Readonly<Record<number, string>> = {
  [LiteraturePhase.PLAY]: 'play',
  [LiteraturePhase.GAME_END]: 'gameEnd',
};

/** Renders the Literature game page: a deduction fishing game over eight half-suits. */
export const LiteraturePage = withTutorial(LiteraturePageContent, 'literature', LITERATURE_TUTORIAL_STEPS);

/** Inner content of the Literature page, wrapped by TutorialProvider. */
function LiteraturePageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('literature');
  const { state, loading, error, exec, retry } = useGameApi(literatureApi.exec);

  const [askTarget, setAskTarget] = useState(1);
  const [askCard, setAskCard] = useState('');
  // **所在の申告は組とセットで持つ。**別々に持つと、組を切り替えたときに前の組の
  // ために選んだ席がそのまま残り、選んでいない配置で宣言してしまう。
  const [claim, setClaim] = useState<{ half: number; holders: number[] }>({
    half: 0,
    holders: [0, 0, 0, 0, 0, 0],
  });

  // Fetch a fresh game on mount.
  useMountReset(exec);

  // CLI mode
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('literature');

  // **フックは早期 return より上。**`if (!state)` の下に置くと、初回レンダー
  // だけフック数が変わってページが骨組みのまま固まる (#4561)。
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('literature', state);
  const cliConfig: CliGameConfig<LiteratureResponse, Parameters<typeof literatureApi.exec>> = useMemo(
    () => ({
      gameName: 'literature',
      parseCommand: parseLiteratureCommand,
      formatResponse: formatLiteratureState,
      helpText: LITERATURE_HELP,
      localCommand: hintLocalCommand(frontendHint, (input) => (state ? literatureLocalCommand(input, state) : null)),
    }),
    [frontendHint, state],
  );
  const { handleCommand } = useCliGame(exec, cliConfig, state, { addInput, addOutput, addError, clearLog });

  const { cardWidth, isMobile } = useCardDimensions();
  const phaseNames = usePhaseNames('literature', LITERATURE_PHASE_KEYS);

  // A claim is the heaviest move in the game: one wrong seat voids the set or
  // gifts it to the opponents. Every other irreversible action here is confirmed
  // (#2099); this one was not (#4822).
  const [claimConfirmOpen, setClaimConfirmOpen] = useState(false);

  if (!state)
    return <GameSkeleton gameKey="literature" layout={{ kind: 'trick-taking', trickArea: false, footerHandSize: 8 }} />;

  const human = state.players.find((p) => p.isHuman);
  const isGameEnd = state.phase === LiteraturePhase.GAME_END || state.gameEndFlag;
  const isHumanTurn = !isGameEnd && state.currentPlayerIdx === 0;
  const humanWon = isGameEnd && state.winnerTeam === 0;

  const playerLabel = (id: number, isHuman: boolean): string => (isHuman ? t('you') : t('cpu', { id }));
  const suitLabel = (s: number): string => t(`suitName.${s}`);
  const suitOf = (design: string): number => SUIT_NUMBER[design] ?? 1;
  const halfSuitLabel = (half: number): string =>
    `${suitLabel(1 + Math.floor(half / 2))} ${half % 2 === 0 ? t('lowHalf') : t('highHalf')}`;
  const stateLabel = (st: number): string => {
    if (st === STATE_OPEN) return t('stateOpen');
    if (st === STATE_CANCELLED) return t('stateCancelled');
    return t('stateTeam', { n: st - 1 });
  };
  const claimLine = (c: LiteratureClaim): string => {
    const p = state.players.find((pl) => pl.id === c.player);
    const name = p ? playerLabel(p.id, p.isHuman) : '';
    const lineKey =
      c.outcome === CLAIM_WON ? 'claimWonLine' : c.outcome === CLAIM_CANCELLED ? 'claimCancelledLine' : 'claimLostLine';
    return `${name}: ${t(lineKey, { name: halfSuitLabel(c.halfSuit), team: c.awardedTeam })}`;
  };

  // **要求できるのは相手チームのみ。**人間は席 0 = チーム 0。
  const opponents = state.players.filter((p) => p.team !== 0 && p.cardCount > 0).map((p) => p.id);
  const selectedTarget = opponents.includes(askTarget) ? askTarget : (opponents[0] ?? 1);

  // 未決の組のうち、選択した相手への過去の失敗札を除いて候補にする。
  const missedCards = new Set(
    state.asks
      .filter((ask) => ask.from === 0 && ask.to === selectedTarget && !ask.success && ask.card !== null)
      .map((ask) => `${ask.card?.design}-${ask.card?.value}`),
  );
  const askableCards = state.halfSuits.flatMap((st, half) =>
    st === STATE_OPEN
      ? state.halfSuitCards[half]
          .map((c, i) => ({ key: `${half}-${i}`, half, card: c }))
          .filter(({ card }) => !missedCards.has(`${card.design}-${card.value}`))
      : [],
  );

  const openHalfSuits = state.halfSuits.flatMap((st, half) => (st === STATE_OPEN ? [half] : []));
  // 選んでいた組が決着したら、開いている組へ寄せる。
  const selectedHalf = openHalfSuits.includes(claim.half) ? claim.half : (openHalfSuits[0] ?? 0);
  // **寄せた先の組には、まだ何も申告していない。**前の組の配置を持ち越さない。
  const claimHolders = claim.half === selectedHalf ? claim.holders : [0, 0, 0, 0, 0, 0];
  const selectedCardKey = askableCards.some((a) => a.key === askCard) ? askCard : (askableCards[0]?.key ?? '');
  const selectedCard = askableCards.find((a) => a.key === selectedCardKey);

  // 自チームの席だけが所在の候補になる。
  const ownTeamSeats = state.players.filter((p) => p.team === 0).map((p) => p.id);
  const claimPlacements = state.halfSuitCards[selectedHalf].map(
    (card, index) => `${cardAlt(card)}: ${t('seat', { n: claimHolders[index] })}`,
  );

  const handleAsk = () => {
    if (!selectedCard) return;
    exec('ask', { target: selectedTarget, suit: suitOf(selectedCard.card.design), value: selectedCard.card.value });
  };

  const handleClaim = () => {
    exec('claim', { halfSuit: selectedHalf, holders: claimHolders });
  };

  const setHolder = (i: number, seat: number) => {
    setClaim({ half: selectedHalf, holders: claimHolders.map((v, j) => (j === i ? seat : v)) });
  };

  const handleManualReset = () => {
    hideActionLog();
    exec('reset');
  };

  const messageBox = (
    <GameMessageBox message={state.message} messageCode={state.messageCode} messageParams={state.messageParams} />
  );

  return (
    <GamePageShell
      title={tc('nav.literature')}
      gameThemeBg={gameTheme.literature.bg}
      phaseName={phaseNames[state.phase]}
      isHumanTurn={isHumanTurn}
      gamePath="/literature"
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
            {isHumanTurn && (
              <div className="mb-2 flex flex-col gap-2">
                {/* Ask — opponents only. */}
                <div className="text-ds-text-muted text-xs" data-testid="literature-ask-rules">
                  {t('askRules')}
                </div>
                <fieldset
                  disabled={askableCards.length === 0}
                  className="flex flex-wrap gap-2 items-center border-0 p-0 m-0 min-w-0"
                >
                  <label className="text-ds-text-muted text-xs flex items-center gap-1" htmlFor="literature-target">
                    {t('askTargetLabel')}
                    <select
                      id="literature-target"
                      className="bg-black/30 text-ds-text-primary rounded px-1 min-h-[44px]"
                      value={selectedTarget}
                      onChange={(e) => setAskTarget(Number(e.target.value))}
                    >
                      {opponents.map((seat) => (
                        <option key={seat} value={seat}>
                          {t('seat', { n: seat })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-ds-text-muted text-xs flex items-center gap-1" htmlFor="literature-card">
                    {t('askCardLabel')}
                    <select
                      id="literature-card"
                      className="bg-black/30 text-ds-text-primary rounded px-1 min-h-[44px]"
                      value={selectedCardKey}
                      onChange={(e) => setAskCard(e.target.value)}
                    >
                      {askableCards.map((a) => (
                        <option key={a.key} value={a.key}>
                          {suitLabel(suitOf(a.card.design))}
                          {a.card.value}
                        </option>
                      ))}
                    </select>
                  </label>
                </fieldset>
                <p
                  className={askableCards.length === 0 ? 'text-ds-warning text-sm' : undefined}
                  role="status"
                  aria-live="polite"
                  data-testid="literature-ask-status"
                >
                  {askableCards.length === 0 ? t('noAskableCards') : null}
                </p>

                {/* Claim — placing all six, and misplacing within your own team cancels it. */}
                <div className="text-ds-text-muted text-xs" data-testid="literature-claim-rules">
                  {t('claimRules')}
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <label className="text-ds-text-muted text-xs flex items-center gap-1" htmlFor="literature-half">
                    {t('claimHalfLabel')}
                    <select
                      id="literature-half"
                      className="bg-black/30 text-ds-text-primary rounded px-1 min-h-[44px]"
                      value={selectedHalf}
                      onChange={(e) => setClaim({ half: Number(e.target.value), holders: [0, 0, 0, 0, 0, 0] })}
                    >
                      {openHalfSuits.map((half) => (
                        <option key={half} value={half}>
                          {halfSuitLabel(half)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(state.halfSuitCards[selectedHalf] ?? []).map((c, i) => (
                    <label
                      key={`holder-${c.design}-${c.value}`}
                      className="text-ds-text-muted text-xs flex items-center gap-1"
                      htmlFor={`literature-holder-${i}`}
                    >
                      {suitLabel(suitOf(c.design))}
                      {c.value}
                      <select
                        id={`literature-holder-${i}`}
                        className="bg-black/30 text-ds-text-primary rounded px-1 min-h-[44px]"
                        value={claimHolders[i] ?? 0}
                        onChange={(e) => setHolder(i, Number(e.target.value))}
                      >
                        {ownTeamSeats.map((seat) => (
                          <option key={seat} value={seat}>
                            {t('seat', { n: seat })}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}
            {/* Five of eight wins — four is exactly half and decides nothing. */}
            <div className="mb-2 p-2 rounded bg-black/20 text-sm" data-testid="literature-scores">
              <div data-tutorial="literature-info">
                {t('scoreLine', {
                  t0: state.teamHalfSuits[0],
                  t1: state.teamHalfSuits[1],
                  cancelled: state.cancelledCount,
                  open: state.openCount,
                })}
              </div>
              <div className="text-xs text-ds-text-muted" data-testid="literature-threshold-note">
                {t('thresholdNote')}
              </div>
            </div>

            {/* Half-suit ownership, cancelled shown distinctly. */}
            <div className="mb-2 p-2 rounded bg-black/20 text-xs" data-testid="literature-halfsuits">
              <div className="mb-1 text-ds-text-primary">{t('halfSuitsTitle')}</div>
              <div className="flex flex-wrap gap-x-4">
                {state.halfSuits.map((st, half) => (
                  <span
                    key={`half-${halfSuitLabel(half)}`}
                    className={st === STATE_CANCELLED ? 'text-ds-warning' : 'text-ds-text-primary'}
                  >
                    [{half}] {halfSuitLabel(half)}: {stateLabel(st)}
                  </span>
                ))}
              </div>
            </div>

            {/* Players — every other hand, teammates included, stays hidden. */}
            <div className="mb-2 p-2 rounded bg-black/30" data-tutorial="literature-players">
              <div className="mb-1 text-ds-text-primary text-sm">{t('playersTitle')}</div>
              {state.players.map((p) => (
                <div
                  key={`player-${p.id}`}
                  data-testid="literature-player"
                  className={`text-sm py-0.5 flex items-center gap-2 ${
                    p.isCurrentTurn && !isGameEnd ? 'text-ds-warning' : 'text-ds-text-muted'
                  } ${p.isHuman ? 'font-semibold' : ''}`}
                >
                  <span>{t('seat', { n: p.id })}</span>
                  <span>{playerLabel(p.id, p.isHuman)}</span>
                  <span>({t('team', { n: p.team })})</span>
                  <span>{t('hiddenHand', { count: p.cardCount })}</span>
                  {p.isCurrentTurn && !isGameEnd && <span className="text-ds-accent">[{t('turnTag')}]</span>}
                </div>
              ))}
              <div className="mt-1 text-xs text-ds-text-muted" data-testid="literature-hidden-note">
                {t('hiddenNote')}
              </div>
            </div>

            {/* 直近の宣言の結末。**ライブリージョンは常設**にしておく — 宣言と同時に
                領域ごと現れると、その中身は読み上げられない。 */}
            <div role="status" aria-live="polite">
              {state.lastClaim && (
                <div className="mb-2 p-2 rounded bg-black/20 text-xs" data-testid="literature-last-claim">
                  <div className="mb-1 text-ds-text-primary">{t('lastClaimTitle')}</div>
                  <div>{claimLine(state.lastClaim)}</div>
                </div>
              )}
            </div>

            {state.claims.length > 0 && (
              <div className="mb-2 p-2 rounded bg-black/20 text-xs" data-testid="literature-claim-history">
                <div className="mb-1 text-ds-text-primary">{t('claimHistoryTitle')}</div>
                <div className="mt-1">
                  {state.claims.slice(-5).map((c, i) => (
                    <div data-testid="literature-recent-claim" key={`claim-${c.player}-${c.halfSuit}-${i}`}>
                      {claimLine(c)}
                    </div>
                  ))}
                </div>
                {state.claims.length > 5 && (
                  <details>
                    <summary className="cursor-pointer text-ds-text-primary">
                      {t('claimHistoryMore', { count: state.claims.length - 5 })}
                    </summary>
                    <div className="mt-1">
                      {state.claims.slice(0, -5).map((c, i) => (
                        <div data-testid="literature-older-claim" key={`old-claim-${c.player}-${c.halfSuit}-${i}`}>
                          {claimLine(c)}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}

            {/* Ask history — public information, and the raw material for deduction. */}
            {state.asks.length > 0 && (
              <div className="mb-2 p-2 rounded bg-black/20 text-xs" data-testid="literature-history">
                <div className="mb-1 text-ds-text-primary">{t('historyTitle')}</div>
                <div className="mt-1">
                  {state.asks.slice(-5).map((a, i) => (
                    <div
                      data-testid="literature-recent-ask"
                      key={`ask-${a.from}-${a.to}-${a.card?.design}-${a.card?.value}-${i}`}
                    >
                      {t(a.success ? 'askHitLine' : 'askMissLine', {
                        from: a.from,
                        to: a.to,
                        card: a.card ? `${suitLabel(suitOf(a.card.design))}${a.card.value}` : '?',
                      })}
                    </div>
                  ))}
                </div>
                {state.asks.length > 5 && (
                  <details>
                    <summary className="cursor-pointer text-ds-text-primary">
                      {t('historyMore', { count: state.asks.length - 5 })}
                    </summary>
                    <div className="mt-1">
                      {state.asks.slice(0, -5).map((a, i) => (
                        <div
                          data-testid="literature-older-ask"
                          key={`old-ask-${a.from}-${a.to}-${a.card?.design}-${a.card?.value}-${i}`}
                        >
                          {t(a.success ? 'askHitLine' : 'askMissLine', {
                            from: a.from,
                            to: a.to,
                            card: a.card ? `${suitLabel(suitOf(a.card.design))}${a.card.value}` : '?',
                          })}
                        </div>
                      ))}
                    </div>
                  </details>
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

            <label className="flex items-center gap-1 text-ds-text-primary text-xs cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={frontendHintEnabled}
                onChange={(e) => setFrontendHintEnabled(e.target.checked)}
              />
              {tc('hint.toggle', { ns: 'tutorial' })}
            </label>
            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            <div className="flex flex-wrap gap-2 items-center mt-2">
              {isGameEnd && (
                <span className="text-ds-text-primary text-sm font-semibold mr-1">
                  {state.winnerTeam < 0 ? t('draw') : humanWon ? t('win') : t('lose')}
                </span>
              )}

              <GameResetButton
                isGameEnd={isGameEnd}
                onReset={handleManualReset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="literature-reset-button"
              />
            </div>
          </div>

          {/* Footer */}
          <GameFooter
            className={`${gameTheme.literature.footer} px-4 py-2.5`}
            message={!isMobile && messageBox}
            actions={
              isHumanTurn ? (
                <div className="flex flex-wrap gap-2" data-tutorial="literature-actions">
                  <button type="button" className={btnPrimary} onClick={handleAsk} disabled={loading || !selectedCard}>
                    {t('askButton')}
                  </button>
                  <button
                    type="button"
                    className={btnSuccess}
                    onClick={() => setClaimConfirmOpen(true)}
                    disabled={loading}
                  >
                    {t('claimButton')}
                  </button>
                </div>
              ) : null
            }
          >
            <div className="mb-2" data-tutorial="literature-hand">
              <div className="text-ds-text-muted text-xs mb-1">{t('yourHand')}</div>
              <div className="flex flex-wrap gap-1">
                {(human?.cards ?? []).map((c, i) => (
                  <CardImage key={`hand-${c.design}-${c.value}-${i}`} card={c} width={cardWidth} />
                ))}
              </div>
            </div>
          </GameFooter>
        </>
      )}
      <ConfirmDialog
        open={claimConfirmOpen}
        title={t('claimConfirmTitle')}
        message={t('claimConfirmMessage', { placements: claimPlacements.join(t('listSeparator')) })}
        confirmLabel={tc('button.confirm')}
        cancelLabel={tc('button.cancel')}
        onConfirm={() => {
          setClaimConfirmOpen(false);
          handleClaim();
        }}
        onCancel={() => setClaimConfirmOpen(false)}
      />
    </GamePageShell>
  );
}
