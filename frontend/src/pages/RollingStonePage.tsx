import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rollingstoneApi } from '../api/gameApi';
import { ActionLogSection } from '../components/ActionLogSection';
import { CardImage } from '../components/CardImage';
import { CpuAccordion } from '../components/CpuAccordion';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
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
import { btnDanger, btnPrimary, btnWarning } from '../styles/buttonStyles';
import { gameTheme } from '../styles/gameTheme';
import type { RollingStoneResponse } from '../types/card';
import { RollingStonePhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt, suitSymbolAt } from '../utils/cardAlt';
import { parseRollingStoneCommand, ROLLINGSTONE_HELP } from '../utils/cli/commands/rollingstoneCommands';
import { formatRollingStoneState } from '../utils/cli/formatters/rollingstoneFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { hintCheckboxItem } from '../utils/settingsItems';

/** Guided tutorial steps (the inverted goal, the penalty, the deck, your hand). */
// 追従できなかったスートを引き取りバナーに出すため (#5764)。他ページと同じ
// 数値→記号の対応。

const ROLLINGSTONE_TUTORIAL_STEPS: TutorialStep[] = [
  { target: '[data-tutorial="rs-rule"]', messageKey: 'tutorial.rule', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="rs-seats"]', messageKey: 'tutorial.penalty', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="rs-deck"]', messageKey: 'tutorial.deck', placement: 'bottom', advanceOn: 'next' },
  { target: '[data-tutorial="rs-hand"]', messageKey: 'tutorial.hand', placement: 'top', advanceOn: 'next' },
];

/**
 * Inner content for the Rolling Stone page (wrapped by `withTutorial`).
 *
 * The goal runs backwards: **a trick is worth nothing but the lead, and
 * failing to follow suit puts the whole trick into your hand.** So the page
 * leads with hand sizes rather than any score, and reads `mustPickUp` before
 * `validPlays` — an empty list of legal plays also means "not your turn", and
 * the two call for opposite things.
 */
function RollingStonePageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('rollingstone');
  const {
    state,
    loading,
    error,
    exec: dispatch,
    retry,
  } = useGameApi<RollingStoneResponse, Parameters<typeof rollingstoneApi.exec>>(rollingstoneApi.exec);
  const { cardWidth } = useCardDimensions();
  const { hint, hintEnabled, setHintEnabled } = useGameHint('rollingstone', state);
  const [playerCnt, setPlayerCnt] = useState(4);
  const [trickAnnouncement, setTrickAnnouncement] = useState('');
  const announcedTrickRef = useRef<{ trick: RollingStoneResponse['currentTrick']; number: number } | null>(null);

  useEffect(() => {
    if (!state) return;
    const previous = announcedTrickRef.current;
    if (previous === null) {
      announcedTrickRef.current = { trick: state.currentTrick, number: state.trickNumber };
      return;
    }
    let appended: RollingStoneResponse['currentTrick'];
    let resolved = false;
    if (state.trickNumber === previous.number) {
      appended = state.currentTrick.slice(previous.trick.length);
    } else if (state.trickNumber === previous.number + 1) {
      // When one response completes multiple tricks, only the latest completed trick is announced.
      appended = state.lastTrick.slice(previous.trick.length);
      resolved = true;
    } else {
      appended = state.currentTrick;
    }
    if (appended.length > 0) {
      const played = appended
        .map(({ playerIdx, card }) => {
          const name = playerIdx === 0 ? t('header.you') : t('header.cpu', { idx: String(playerIdx) });
          return t('cardPlayed', { name, card: cardAlt(card) });
        })
        .join(t('listSeparator'));
      const nextTrick = state.currentTrick
        .map(({ playerIdx, card }) => {
          const name = playerIdx === 0 ? t('header.you') : t('header.cpu', { idx: String(playerIdx) });
          return t('cardPlayed', { name, card: cardAlt(card) });
        })
        .join(t('listSeparator'));
      setTrickAnnouncement(
        resolved ? `${played}${t('listSeparator')}${t('trickResolved')}${t('listSeparator')}${nextTrick}` : played,
      );
    }
    announcedTrickRef.current = { trick: state.currentTrick, number: state.trickNumber };
  }, [state, t]);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('rollingstone');
  /** The arguments of a reset, shared by the page and the CLI. */
  const resetArgs = useCallback(
    (): Parameters<typeof rollingstoneApi.exec> => ['reset', undefined, { playerCnt }],
    [playerCnt],
  );
  const cliConfig: CliGameConfig<RollingStoneResponse, Parameters<typeof rollingstoneApi.exec>> = useMemo(
    () => ({
      gameName: 'rollingstone',
      parseCommand: parseRollingStoneCommand,
      formatResponse: formatRollingStoneState,
      helpText: ROLLINGSTONE_HELP,
      resetArgs,
    }),
    [resetArgs],
  );
  const { handleCommand } = useCliGame(dispatch, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(dispatch);

  const handleReset = useCallback(() => {
    hideActionLog();
    void dispatch(...resetArgs());
  }, [dispatch, hideActionLog, resetArgs]);

  const handlePlay = useCallback(
    (idx: number) => {
      void dispatch('play', idx);
    },
    [dispatch],
  );

  const handlePickUp = useCallback(() => {
    void dispatch('pickup');
  }, [dispatch]);

  const handleGiveUp = useCallback(() => {
    void dispatch('giveup');
  }, [dispatch]);

  if (!state) {
    return (
      <GameSkeleton gameKey="rollingstone" layout={{ kind: 'trick-taking', trickArea: true, footerHandSize: 8 }} />
    );
  }

  const human = state.players.find((p) => p.isHuman);
  const isGameEnd = state.phase === RollingStonePhase.GAME_END || state.gameEndFlag;
  const isHumanTurn = !isGameEnd && state.players[state.currentPlayerIdx]?.isHuman === true;
  // **引き取りが要る局面は、出せる札が無い局面。** 空の validPlays と区別する。
  const mustPickUp = isHumanTurn && state.mustPickUp;

  // 出せる札に緑の枠を足すだけで、押せなくはしない（サーバが必ず検証する）。
  const legalRing = new Set(isHumanTurn && !mustPickUp ? state.validPlays : []);

  const resultBanner = (() => {
    if (!isGameEnd || state.winnerIdx < 0) return null;
    const winner = state.players[state.winnerIdx];
    const name = state.winnerIdx === 0 ? t('header.you') : t('header.cpu', { idx: String(state.winnerIdx) });
    // **勝者に札が残っていることは理由を語らない。** 上限で切った局も投了した
    // 局も勝者は札を持っている。サーバが送る理由そのもので言い分ける。
    if (state.winReason === 'stalemate') {
      return t('result.stalemate', { name, n: String(winner?.cardCount ?? 0) });
    }
    if (state.winReason === 'giveUp') {
      return t('result.giveUp', { name });
    }
    return state.winnerIdx === 0 ? t('result.you') : t('result.cpu', { name });
  })();

  const renderSeat = (p: (typeof state.players)[number]) => (
    <li
      key={p.id}
      className="rounded bg-black/30 px-3 py-2 text-sm text-ds-text-muted"
      data-testid={`rs-seat-${p.id.toString()}`}
    >
      <h2 className="m-0 inline font-normal text-ds-text-primary">
        {p.isHuman ? t('header.you') : t('header.cpu', { idx: String(p.id) })}
      </h2>
      {p.finishedAt > 0 && (
        <span className="ml-1 text-ds-accent">{t('header.finished', { rank: String(p.finishedAt) })}</span>
      )}
      {p.finishedAt === 0 && p.id === state.lastPickupIdx && (
        <span className="ml-1 text-ds-warning">{t('header.pickedUp')}</span>
      )}
      {': '}
      <span className="text-ds-accent">{t('header.cards', { n: String(p.cardCount) })}</span>
      {' / '}
      {t('header.pickups', { n: String(p.pickups) })}
    </li>
  );

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[
        {
          items: [
            {
              type: 'select',
              id: 'rollingstone-players',
              label: t('actions.players'),
              value: String(playerCnt),
              options: [4, 5, 6].map((n) => ({ value: String(n), label: String(n) })),
              onSelect: (v: string) => setPlayerCnt(Number(v)),
              testId: 'rs-players-select',
            },
            hintCheckboxItem(tc, hintEnabled, setHintEnabled),
          ],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.rollingstone')}
      gameThemeBg={gameTheme.rollingstone.bg}
      phaseName={isGameEnd ? t('phase.gameEnd') : t('phase.play')}
      isHumanTurn={isHumanTurn}
      gamePath="/rollingstone"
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
            <div className="text-ds-text-primary text-center mb-2" data-testid="rs-deck" data-tutorial="rs-deck">
              <span className="mr-4">{t('header.trick', { n: String(state.trickNumber + 1) })}</span>
              <span>
                {t('header.deck', {
                  deck: String(state.deckSize),
                  left: String(state.deckSize - state.discarded),
                })}
              </span>
            </div>
            <div className="text-ds-text-primary text-center mb-2" data-testid="rs-finished-count">
              {t('header.finishedCount', {
                finished: String(state.finishedCnt),
                total: String(state.players.length),
              })}
            </div>

            {/* **勝利条件が逆さまなのが規則そのもの。** 先に出す。 */}
            <details
              className="mb-3 rounded bg-black/30 px-3 py-2 text-ds-text-primary text-center"
              data-tutorial="rs-rule"
            >
              <summary className="cursor-pointer select-none">{tc('label.rules')}</summary>
              <p className="mt-2" data-testid="rs-rule">
                {t('header.rule')}
              </p>
            </details>

            {/* **手札の枚数がそのまま順位。** 得点表示は無い。 */}
            <ul
              className="flex flex-wrap justify-center gap-2 mb-2 list-none p-0"
              data-testid="rs-seats"
              data-tutorial="rs-seats"
            >
              {state.players.filter((p) => p.isHuman).map(renderSeat)}
            </ul>
            <CpuAccordion playerCount={state.players.filter((p) => !p.isHuman).length}>
              <ul className="flex flex-wrap sm:flex-nowrap justify-center gap-2 mb-3 list-none p-0">
                {state.players.filter((p) => !p.isHuman).map(renderSeat)}
              </ul>
            </CpuAccordion>

            <div data-tutorial="rs-trick">
              <TrickDisplay
                currentTrick={state.currentTrick}
                players={state.players}
                cardWidth={cardWidth}
                label={t('currentTrick')}
              />
            </div>
            <div aria-live="polite" aria-atomic="true" className="sr-only" data-testid="rs-trick-announcement">
              {trickAnnouncement}
            </div>

            {resultBanner && (
              <div
                className="text-center text-xl my-4 text-ds-accent font-semibold"
                role="status"
                data-testid="rs-result"
              >
                {resultBanner}
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />
            <ErrorAlert message={error} onRetry={retry} />

            {/* **出せる札が無いことははっきり言う。** 黙っていると打てない理由が分からない。 */}
            {mustPickUp && (
              <div className="mt-3 text-center text-ds-warning" role="status" data-testid="rs-must-pickup">
                {t('header.mustPickUp', {
                  suit: suitSymbolAt(state.leadSuit, '?'),
                  n: String(state.currentTrick.length),
                })}
              </div>
            )}

            {human && human.cards.length > 0 && (
              <div className="mt-4" data-tutorial="rs-hand">
                <div className="text-ds-text-muted text-sm mb-1">
                  {t('header.you')}: {human.cardCount}
                </div>
                <div className="flex flex-wrap gap-2">
                  {human.cards.map((card, idx) => (
                    <button
                      key={`${card.design}-${card.value}-${idx}`}
                      type="button"
                      onClick={() => handlePlay(idx)}
                      disabled={loading || !isHumanTurn || mustPickUp}
                      aria-label={t(legalRing.has(idx) ? 'actions.legalPlayAria' : 'actions.playAria', {
                        card: cardAlt(card),
                      })}
                      className={`disabled:opacity-50 ${legalRing.has(idx) ? 'rounded-lg ring-2 ring-ds-success' : ''}`}
                    >
                      <CardImage card={card} width={cardWidth} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {hintEnabled && hint && (
              <div className="mt-3 flex justify-center">
                <HintTooltip reason={t(hint.reason)} confidence={hint.confidence} />
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2" data-tutorial="rs-actions">
              {mustPickUp && (
                <button
                  type="button"
                  className={btnWarning}
                  onClick={handlePickUp}
                  disabled={loading}
                  data-testid="rs-pickup-btn"
                >
                  {t('actions.pickUp', { n: String(state.currentTrick.length) })}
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

            {settingsPanel}
          </div>

          <ActionLogSection
            isEndPhase={isGameEnd}
            availableDuringPlay
            actionLog={actionLog}
            showActionLog={showActionLog}
            hideActionLog={hideActionLog}
          />
        </>
      )}
    </GamePageShell>
  );
}

/** Rolling Stone page wrapped with TutorialProvider. */
export const RollingStonePage = withTutorial(RollingStonePageContent, 'rollingstone', ROLLINGSTONE_TUTORIAL_STEPS);
