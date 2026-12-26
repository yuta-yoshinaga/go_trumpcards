import { useEffect, useMemo, useRef, useState } from 'react';
import { mississippiStudApi } from '../api/gameApi';
import { ActionLogPanel } from '../components/ActionLogPanel';
import { ActionShortcutsPanel } from '../components/ActionShortcutsPanel';
import { CliTerminal } from '../components/cli/CliTerminal';
import { CliToggle } from '../components/cli/CliToggle';
import { ChipBetInput } from '../components/common/ChipBetInput';
import { SettingsPanel } from '../components/common/SettingsPanel';
import { ErrorAlert } from '../components/ErrorAlert';
import { GameFooter } from '../components/GameFooter';
import { GameMessageBox } from '../components/GameMessageBox';
import { GamePageShell } from '../components/GamePageShell';
import { GameResetButton } from '../components/GameResetButton';
import { FrontendHintTooltip } from '../components/hint/FrontendHintTooltip';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { AnimatedCardBack } from '../components/motion/AnimatedCardBack';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameApi } from '../hooks/useGameApi';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { badgeSuccessColors } from '../styles/badgeStyles';
import { btnDanger, btnPrimary, btnSecondary, btnSuccess } from '../styles/buttonStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, MississippiStudResponse } from '../types/card';
import { isMaskedCard } from '../types/card';
import { MississippiStudPhase } from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { MISSISSIPPISTUD_HELP, parseMississippiStudCommand } from '../utils/cli/commands/mississippistudCommands';
import { formatMississippiStudState } from '../utils/cli/formatters/mississippistudFormatter';
import { hintLocalCommand } from '../utils/cli/hintText';
import type { CliGameConfig } from '../utils/cli/types';
import { formatSignedDelta } from '../utils/formatSignedDelta';
import {
  anteMax,
  canPlay,
  isBettingStreet,
  MISSISSIPPI_STUD_ANTE_MIN,
  MISSISSIPPI_STUD_ANTE_STEP,
  MISSISSIPPI_STUD_PLAY_MULTIPLIERS,
  playAmount,
} from '../utils/mississippiStudBet';
import { evaluateMississippiStudMadeHand } from '../utils/mississippiStudMadeHand';
import { hintCheckboxItem } from '../utils/settingsItems';

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="ms-bet-controls"]',
    messageKey: 'tutorial.betControls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ms-street-buttons"]',
    messageKey: 'tutorial.streetButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="ms-results"]',
    messageKey: 'tutorial.results',
    placement: 'bottom',
    advanceOn: 'next',
  },
];

const HAND_RANK_KEYS: Record<number, string> = {
  0: 'handRank.0',
  1: 'handRank.1',
  2: 'handRank.2',
  3: 'handRank.3',
  4: 'handRank.4',
  5: 'handRank.5',
  6: 'handRank.6',
  7: 'handRank.7',
  8: 'handRank.8',
  9: 'handRank.9',
};

const PHASE_KEY: Record<number, string> = {
  [MississippiStudPhase.ANTE]: 'phase.ante',
  [MississippiStudPhase.THIRD_STREET]: 'phase.thirdStreet',
  [MississippiStudPhase.FOURTH_STREET]: 'phase.fourthStreet',
  [MississippiStudPhase.FIFTH_STREET]: 'phase.fifthStreet',
  [MississippiStudPhase.END]: 'phase.end',
};

/** Renders the Mississippi Stud game page. */
export const MississippiStudPage = withTutorial(MississippiStudPageContent, 'mississippistud', TUTORIAL_STEPS);

function MississippiStudPageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('mississippistud');

  const [anteAmount, setAnteAmount] = useState(100);
  const previousChips = useRef<number | null>(null);
  const [chipsAnnouncement, setChipsAnnouncement] = useState('');

  const { cardWidth } = useCardDimensions();
  const { state, loading, error, exec: execApi, retry } = useGameApi(mississippiStudApi.exec);
  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('mississippistud');
  const {
    hint: frontendHint,
    hintEnabled: frontendHintEnabled,
    setHintEnabled: setFrontendHintEnabled,
  } = useGameHint('mississippistud', state);
  const cliConfig: CliGameConfig<MississippiStudResponse, Parameters<typeof mississippiStudApi.exec>> = useMemo(
    () => ({
      gameName: 'mississippistud',
      parseCommand: (input) => parseMississippiStudCommand(input, state ?? undefined),
      formatResponse: formatMississippiStudState,
      helpText: MISSISSIPPISTUD_HELP,
      localCommand: hintLocalCommand(frontendHint),
    }),
    [frontendHint, state],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(execApi);

  useEffect(() => {
    if (!state) return;
    if (previousChips.current !== null && previousChips.current !== state.chips) {
      setChipsAnnouncement(t('chipsChanged', { chips: state.chips }));
    }
    previousChips.current = state.chips;
  }, [state, t]);

  const isAntePhase = state?.phase === MississippiStudPhase.ANTE;
  const isStreetPhase = !!state && isBettingStreet(state.phase);
  const isEndPhase = state?.phase === MississippiStudPhase.END;

  const actionBindings = useMemo(
    () => [
      { key: 'b', action: () => execApi('bet', anteAmount), enabled: isAntePhase, label: 'bet' },
      {
        key: '1',
        action: () => execApi('play', undefined, 1),
        enabled: isStreetPhase && !!state && canPlay(1, state.chips, state.anteAmount),
        label: 'play',
      },
      {
        key: '2',
        action: () => execApi('play', undefined, 2),
        enabled: isStreetPhase && !!state && canPlay(2, state.chips, state.anteAmount),
        label: 'play',
      },
      {
        key: '3',
        action: () => execApi('play', undefined, 3),
        enabled: isStreetPhase && !!state && canPlay(3, state.chips, state.anteAmount),
        label: 'play',
      },
      { key: 'f', action: () => execApi('fold'), enabled: isStreetPhase, label: 'fold' },
      { key: 'r', action: () => execApi('reset'), enabled: isEndPhase, label: 'reset' },
    ],
    [execApi, anteAmount, isAntePhase, isStreetPhase, isEndPhase, state],
  );

  useActionKeyboardNav({ bindings: actionBindings, enabled: !!state && !loading });

  const madeHand = useMemo(() => {
    if (!isStreetPhase || !state) return null;
    const revealed = state.communityCards.filter((c): c is Card => !isMaskedCard(c));
    return evaluateMississippiStudMadeHand([...state.playerHand, ...revealed]);
  }, [isStreetPhase, state]);

  if (!state) return <GameSkeleton gameKey="mississippistud" layout={{ kind: 'casino-table', sections: [3, 2] }} />;

  const handleBet = () => execApi('bet', anteAmount);
  const handlePlay = (multiplier: 1 | 2 | 3) => {
    if (!state || loading || !canPlay(multiplier, state.chips, state.anteAmount)) return;
    return execApi('play', undefined, multiplier);
  };
  const handleFold = () => execApi('fold');
  const handleReset = () => execApi('reset');

  const phaseName = t(PHASE_KEY[state.phase] ?? 'phase.ante');

  // Paytable reference: collapsible and available in every phase so players can
  // check it while deciding 1x/2x/3x/fold on the betting streets, not just at ante.
  const paytable = (
    <details data-testid="ms-paytable" className="bg-black/30 rounded-lg w-full max-w-sm">
      <summary className="cursor-pointer select-none px-4 py-2 text-ds-text-primary font-bold text-sm">
        {t('payoutRef.title')}
      </summary>
      <div className="px-4 pb-3 text-ds-text-muted text-sm space-y-2">
        <ul className="space-y-0.5">
          {(
            [
              'payRoyalFlush',
              'payStraightFlush',
              'payFourOfAKind',
              'payFullHouse',
              'payFlush',
              'payStraight',
              'payThreeOfAKind',
              'payTwoPair',
              'payHighPair',
              'payMidPair',
            ] as const
          ).map((key) => (
            <li key={key}>{t(`payoutRef.${key}`)}</li>
          ))}
        </ul>
      </div>
    </details>
  );

  const settingsPanel = (
    <SettingsPanel
      title={t('settings.title')}
      groups={[{ items: [hintCheckboxItem(tc, frontendHintEnabled, setFrontendHintEnabled)] }]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.mississippistud')}
      gameThemeBg={gameTheme.mississippistud.bg}
      phaseName={phaseName}
      gamePath="/mississippistud"
      gameEndFlag={isEndPhase}
      winShow={isEndPhase && state.totalPayout > state.totalBet}
      loading={loading}
      confirmOpen={confirmOpen}
      confirmReset={confirmReset}
      cancelReset={cancelReset}
      headerExtra={
        <>
          <span>
            {t('label.chips')}: {state.chips}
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
          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="ms-chips-live">
            {chipsAnnouncement}
          </div>
          <div
            data-testid="card-area"
            className={[`overflow-y-auto pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`, !isAntePhase && 'flex-1']
              .filter(Boolean)
              .join(' ')}
          >
            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            <label className="flex items-center gap-1 text-ds-text-primary text-xs justify-center mb-2 cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={frontendHintEnabled}
                onChange={(e) => setFrontendHintEnabled(e.target.checked)}
              />
              {tc('hint.toggle', { ns: 'tutorial' })}
            </label>

            <FrontendHintTooltip hint={frontendHint} enabled={frontendHintEnabled} t={t} />

            {isAntePhase && (
              <div className="flex flex-col items-center justify-center py-4 gap-4">
                <p className="text-ds-text-muted text-lg">{t('betGuide')}</p>
                {paytable}
              </div>
            )}

            {state.playerHand.length > 0 && (
              <div className="mb-4" data-tutorial="ms-results">
                <div className="text-ds-warning font-bold text-center mb-1">
                  <span aria-hidden="true">🟡</span> {t('player')}
                  {isEndPhase && (
                    <span className="ml-2 text-sm">
                      ({t(HAND_RANK_KEYS[state.handRank] ?? 'handRank.0')}
                      {/* **配当がどの倍率から来たのかを説明していなかった** (#5591)。
                      サーバは既に送っているのに、画面が読んでいなかった。
                      プッシュ (-1) とロス (0) は倍率でないので、数字を出すと
                      「x-1」「x0」という存在しないオッズに読める。 */}
                      {state.payoutMultiplier > 0 && (
                        <span data-testid="ms-payout-multiplier">
                          {', '}
                          {t('payoutMultiplier', { multiplier: state.payoutMultiplier })}
                        </span>
                      )}
                      )
                    </span>
                  )}
                </div>
                <div className="flex justify-center gap-2 flex-wrap">
                  {state.playerHand.map((card, i) => (
                    <AnimatedCard key={`p-${card.design}-${card.value}-${i}`} card={card} width={cardWidth} />
                  ))}
                </div>
                {isStreetPhase && madeHand && (
                  <div className="text-center mt-2" data-testid="ms-made-hand" aria-live="polite" aria-atomic="true">
                    <span className="text-ds-text-muted text-xs mr-1">{t('madeHand.label')}:</span>
                    {madeHand.paytableEligible ? (
                      <span className={`${badgeSuccessColors} rounded px-2 py-0.5 text-sm font-bold`}>
                        {t(HAND_RANK_KEYS[madeHand.rank] ?? 'handRank.0')} ({t('madeHand.eligible')})
                      </span>
                    ) : (
                      <span className="text-ds-text-muted text-sm">
                        {t(HAND_RANK_KEYS[madeHand.rank] ?? 'handRank.0')}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {state.communityCards.length > 0 && (
              <div className="mb-4">
                <div className="text-ds-info font-bold text-center mb-1">
                  <span aria-hidden="true">🔵</span> {t('label.community')}
                </div>
                <div className="flex justify-center gap-2 flex-wrap">
                  {state.communityCards.map((card, i) =>
                    isMaskedCard(card) ? (
                      <AnimatedCardBack key={`c-back-${i}`} width={cardWidth} />
                    ) : (
                      <AnimatedCard key={`c-${card.design}-${card.value}-${i}`} card={card} width={cardWidth} />
                    ),
                  )}
                </div>
                <div
                  className="text-ds-text-muted text-xs text-center mt-1"
                  data-testid="community-status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {t('label.communityStatus', {
                    revealed: state.communityRevealed.filter(Boolean).length,
                    total: state.communityRevealed.length,
                  })}
                </div>
              </div>
            )}

            {!isAntePhase && (
              <div className="flex justify-center gap-4 text-ds-text-primary text-sm mb-2" data-testid="bet-status">
                <span>
                  {t('label.street3')}: {state.streetMultipliers[0] ?? 0}x
                </span>
                <span>
                  {t('label.street4')}: {state.streetMultipliers[1] ?? 0}x
                </span>
                <span>
                  {t('label.street5')}: {state.streetMultipliers[2] ?? 0}x
                </span>
                <span>
                  {t('label.totalBet')}: {state.totalBet}
                </span>
              </div>
            )}

            {!isAntePhase && <div className="flex justify-center mb-2">{paytable}</div>}

            {isEndPhase && (
              <div className="text-ds-text-primary text-center text-sm mb-2" data-testid="payout-breakdown">
                <div>
                  {t('label.antePayout')}: {state.antePayout}
                </div>
                <div>
                  {t('label.street3Payout')}: {state.streetPayouts[0]}
                </div>
                <div>
                  {t('label.street4Payout')}: {state.streetPayouts[1]}
                </div>
                <div>
                  {t('label.street5Payout')}: {state.streetPayouts[2]}
                </div>
                <div className="font-bold mt-1">
                  {t('label.totalPayout')}: {state.totalPayout}
                </div>
                <div className="font-bold mt-1">
                  {t('label.netProfit')}: {formatSignedDelta(state.netChange)}
                </div>
              </div>
            )}

            {actionLog && <ActionLogPanel entries={actionLog} onClose={hideActionLog} />}
          </div>

          <GameFooter className={`${gameTheme.mississippistud.footer} px-4 pt-3`}>
            <ErrorAlert message={error} onRetry={retry} />
            {isAntePhase && (
              <div className="flex flex-col items-center gap-2 pb-2" data-tutorial="ms-bet-controls">
                <ChipBetInput
                  id="mississippistud-ante-amount"
                  label={t('label.ante')}
                  value={anteAmount}
                  onChange={setAnteAmount}
                  min={MISSISSIPPI_STUD_ANTE_MIN}
                  step={MISSISSIPPI_STUD_ANTE_STEP}
                  max={anteMax(state.chips)}
                />
                <button type="button" className={btnPrimary} onClick={handleBet} disabled={loading}>
                  {t('button.bet')}
                </button>
              </div>
            )}
            {isStreetPhase && (
              <div className="flex flex-col items-center gap-2 pb-2" data-tutorial="ms-street-buttons">
                <div className="text-ds-text-primary text-sm text-center" data-testid="ms-street-betting-summary">
                  <span>{phaseName}</span>
                  <span className="ml-3">
                    {t('label.totalBet')}: {state.totalBet}
                  </span>
                </div>
                <div className="flex justify-center gap-2 flex-wrap">
                  {MISSISSIPPI_STUD_PLAY_MULTIPLIERS.map((m) => {
                    const cls = [btnSecondary, btnPrimary, btnSuccess][m - 1];
                    const insufficient = !canPlay(m, state.chips, state.anteAmount);
                    const disabled = loading || insufficient;
                    const reasonId = `ms-play-disabled-reason-${m}`;
                    return (
                      <button
                        key={m}
                        type="button"
                        className={`${cls} min-h-[44px] ${disabled ? 'aria-disabled:opacity-50 aria-disabled:cursor-not-allowed' : ''}`}
                        onClick={() => handlePlay(m)}
                        aria-disabled={disabled || undefined}
                        aria-describedby={disabled ? reasonId : undefined}
                        data-testid={`ms-play-${m}x`}
                      >
                        {t('button.playMult', { mult: m, amount: playAmount(m, state.anteAmount) })}
                        <span className="block text-xs font-normal">
                          {t('label.totalAfterBet')}: {state.totalBet + playAmount(m, state.anteAmount)}
                        </span>
                        {disabled && (
                          <span id={reasonId} className={insufficient ? 'block text-xs font-normal' : 'sr-only'}>
                            {t(insufficient ? 'button.insufficientChips' : 'button.processing')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <button type="button" className={`${btnDanger} min-h-[44px]`} onClick={handleFold} disabled={loading}>
                    {t('button.fold')}
                  </button>
                </div>
              </div>
            )}
            {isEndPhase && (
              <div className="flex justify-center gap-2 pb-2">
                <GameResetButton
                  isGameEnd={isEndPhase}
                  onReset={handleReset}
                  requestConfirm={requestConfirm}
                  loading={loading}
                />
                <button type="button" className={btnSecondary} onClick={showActionLog} disabled={loading}>
                  {tc('actionLog.view')}
                </button>
              </div>
            )}
            <ActionShortcutsPanel bindings={actionBindings} data-testid="mississippi-stud-kbd-shortcuts" />
          </GameFooter>
        </>
      )}
    </GamePageShell>
  );
}
