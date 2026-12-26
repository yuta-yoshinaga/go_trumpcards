import { useMemo } from 'react';
import type { trenteetquaranteApi } from '../api/gameApi';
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
import { HintTooltip } from '../components/hint/HintTooltip';
import { AnimatedCard } from '../components/motion/AnimatedCard';
import { GameSkeleton } from '../components/skeleton/GameSkeleton';
import { withTutorial } from '../components/tutorial/withTutorial';
import { useActionKeyboardNav } from '../hooks/useActionKeyboardNav';
import { useCardDimensions } from '../hooks/useCardDimensions';
import { useCliGame } from '../hooks/useCliGame';
import { useCliMode } from '../hooks/useCliMode';
import { useGameHint } from '../hooks/useGameHint';
import { useGamePageSetup } from '../hooks/useGamePageSetup';
import { useMountReset } from '../hooks/useMountReset';
import { useTrenteEtQuaranteGame } from '../hooks/useTrenteEtQuaranteGame';
import { btnPrimary, btnSecondary } from '../styles/buttonStyles';
import { lgCardAreaConstraint } from '../styles/gameStyles';
import { gameTheme } from '../styles/gameTheme';
import type { Card, TrenteEtQuaranteResponse } from '../types/card';
import {
  TrenteEtQuaranteBetType,
  type TrenteEtQuaranteBetTypeValue,
  TrenteEtQuaranteWinningRow,
} from '../types/phases';
import type { TutorialStep } from '../types/tutorial';
import { cardAlt } from '../utils/cardAlt';
import { parseTrenteEtQuaranteCommand, TRENTEETQUARANTE_HELP } from '../utils/cli/commands/trenteetquaranteCommands';
import { formatTrenteEtQuaranteState } from '../utils/cli/formatters/trenteetquaranteFormatter';
import type { CliGameConfig } from '../utils/cli/types';
import { formatSignedDelta } from '../utils/formatSignedDelta';
import { buildTrenteEtQuaranteRow } from '../utils/trenteEtQuaranteRow';

const TEQ_TUTORIAL_STEPS: TutorialStep[] = [
  {
    target: '[data-tutorial="teq-bet-controls"]',
    messageKey: 'tutorial.betControls',
    placement: 'top',
    advanceOn: 'next',
  },
  {
    target: '[data-tutorial="teq-action-buttons"]',
    messageKey: 'tutorial.actionButtons',
    placement: 'top',
    advanceOn: 'next',
  },
  { target: '[data-tutorial="teq-results"]', messageKey: 'tutorial.results', placement: 'bottom', advanceOn: 'next' },
];

/** The four even-money bets, in display order, keyed to their i18n labels. */
const BET_OPTIONS: readonly { type: TrenteEtQuaranteBetTypeValue; labelKey: string; descKey: string }[] = [
  { type: TrenteEtQuaranteBetType.NOIR, labelKey: 'betType.noir', descKey: 'betType.noirDesc' },
  { type: TrenteEtQuaranteBetType.ROUGE, labelKey: 'betType.rouge', descKey: 'betType.rougeDesc' },
  { type: TrenteEtQuaranteBetType.COULEUR, labelKey: 'betType.couleur', descKey: 'betType.couleurDesc' },
  { type: TrenteEtQuaranteBetType.INVERSE, labelKey: 'betType.inverse', descKey: 'betType.inverseDesc' },
];
const BET_LABEL_KEYS = BET_OPTIONS.reduce(
  (labelKeys, option) => {
    labelKeys[option.type] = option.labelKey;
    return labelKeys;
  },
  {} as Record<TrenteEtQuaranteBetTypeValue, string>,
);

/** Renders the Trente et Quarante (Rouge et Noir) game page. */
export const TrenteEtQuarantePage = withTutorial(TrenteEtQuarantePageContent, 'trenteetquarante', TEQ_TUTORIAL_STEPS);

function TrenteEtQuarantePageContent() {
  const { t, tc, actionLog, showActionLog, hideActionLog, confirmOpen, requestConfirm, confirmReset, cancelReset } =
    useGamePageSetup('trenteetquarante');
  const { cardWidth } = useCardDimensions();

  const {
    state,
    loading,
    error,
    retry,
    execApi,
    betType,
    setBetType,
    betAmount,
    setBetAmount,
    lastBet,
    isBetPhase,
    isResultPhase,
    canRebet,
    handleBet,
    handleNextRound,
    handleRebet,
    config,
    handleConfigChange,
    reset,
    resetArgs,
  } = useTrenteEtQuaranteGame();

  // Merge the locally selected bet into the state so the hint reflects the pending choice.
  const hintState = useMemo(() => (state ? { ...state, currentBet: betType } : null), [state, betType]);
  const { hint, hintEnabled, setHintEnabled } = useGameHint('trenteetquarante', hintState);

  const { cliEnabled, toggleCli, logEntries, addInput, addOutput, addError, clearLog } = useCliMode('trenteetquarante');
  const cliConfig: CliGameConfig<TrenteEtQuaranteResponse, Parameters<typeof trenteetquaranteApi.exec>> = useMemo(
    () => ({
      gameName: 'trenteetquarante',
      parseCommand: parseTrenteEtQuaranteCommand,
      formatResponse: formatTrenteEtQuaranteState,
      helpText: TRENTEETQUARANTE_HELP,
      resetArgs,
    }),
    [resetArgs],
  );
  const { handleCommand } = useCliGame(execApi, cliConfig, state, { addInput, addOutput, addError, clearLog });

  useMountReset(reset);

  const actionBindings = useMemo(
    () => [
      { key: 'd', action: handleBet, enabled: isBetPhase, label: 'bet' },
      { key: 'r', action: handleNextRound, enabled: isResultPhase, label: 'next' },
      // Power-user shortcut: 'e' replays the last bet once the round has ended.
      { key: 'e', action: handleRebet, enabled: isResultPhase && canRebet, label: 'rebet' },
    ],
    [handleBet, handleNextRound, handleRebet, isBetPhase, isResultPhase, canRebet],
  );
  useActionKeyboardNav({ bindings: actionBindings, enabled: !!state && !loading });

  if (!state) return <GameSkeleton gameKey="trenteetquarante" layout={{ kind: 'casino-table', sections: [5, 5] }} />;

  const phaseName = isBetPhase ? t('phase.bet') : t('phase.result');
  const hasRows = state.noirRow.length > 0 || state.rougeRow.length > 0;

  const settingsPanel = (
    <SettingsPanel
      title={tc('settings.title')}
      groups={[
        {
          items: [
            {
              type: 'select' as const,
              id: 'defaultBet',
              label: t('settings.defaultBet'),
              value: String(config.defaultBet),
              options: BET_OPTIONS.map((opt) => ({ value: String(opt.type), label: t(opt.labelKey) })),
              onSelect: (v: string) => handleConfigChange('defaultBet', v),
            },
          ],
        },
      ]}
    />
  );

  return (
    <GamePageShell
      title={tc('nav.trenteetquarante')}
      gameThemeBg={gameTheme.trenteetquarante.bg}
      phaseName={phaseName}
      gamePath="/trenteetquarante"
      gameEndFlag={isResultPhase}
      winShow={isResultPhase && state.result > 0}
      lossShow={isResultPhase && state.result < 0}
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
          <div
            data-testid="card-area"
            className={[`overflow-y-auto pt-3 px-4 lg:px-8 ${lgCardAreaConstraint}`, !isBetPhase && 'flex-1']
              .filter(Boolean)
              .join(' ')}
          >
            {isBetPhase && (
              <div data-tutorial="teq-bet-controls">
                {/* biome-ignore lint/a11y/useSemanticElements: a flex row of bet buttons; fieldset would break the layout */}
                <div
                  className="flex flex-wrap justify-center items-start gap-2"
                  role="group"
                  aria-label={t('label.betType')}
                >
                  {BET_OPTIONS.map((opt) => {
                    const selected = betType === opt.type;
                    return (
                      <div key={opt.type} className="flex flex-col items-center w-24">
                        <button
                          type="button"
                          aria-pressed={selected}
                          title={t(opt.descKey)}
                          className={`w-full ${selected ? `${btnPrimary} ring-2 ring-white` : btnSecondary}`}
                          onClick={() => setBetType(opt.type)}
                          disabled={loading}
                          data-testid={`teq-bet-${opt.type}`}
                        >
                          {selected && <span aria-hidden="true">✓ </span>}
                          {t(opt.labelKey)}
                        </button>
                        <span className="mt-0.5 text-[10px] leading-tight text-ds-text-muted text-center">
                          {t(opt.descKey)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <GameMessageBox
              message={state.message}
              messageCode={state.messageCode}
              messageParams={state.messageParams}
            />

            <div className="mb-3 text-center text-sm text-ds-text-muted" data-testid="teq-remaining-deck">
              <p>{t('label.remainingDeck', { count: state.remainingDeck })}</p>
              {state.remainingDeck < 52 && <p>{t('label.reshuffleNotice')}</p>}
            </div>

            <section className="mb-3 rounded-lg bg-ds-surface p-3 text-sm" data-testid="teq-session-stats">
              <h2 className="mb-2 font-semibold">{t('session.title')}</h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                <dt>{t('session.net')}</dt>
                <dd>{formatSignedDelta(state.session.net)}</dd>
                <dt>{t('session.wins')}</dt>
                <dd>{state.session.wins}</dd>
                <dt>{t('session.losses')}</dt>
                <dd>{state.session.losses}</dd>
                <dt>{t('session.draws')}</dt>
                <dd>{state.session.draws}</dd>
                <dt>{t('session.refaits')}</dt>
                <dd>{state.session.refaits}</dd>
              </dl>
            </section>

            <label className="flex items-center gap-1 text-ds-text-primary text-xs justify-center mb-2 cursor-pointer min-h-[44px]">
              <input type="checkbox" checked={hintEnabled} onChange={(e) => setHintEnabled(e.target.checked)} />
              {tc('hint.toggle', { ns: 'tutorial' })}
            </label>

            {hintEnabled && hint && <HintTooltip reason={t(hint.reason)} confidence={hint.confidence} />}

            {isBetPhase && (
              <div className="flex flex-col items-center justify-center py-4 gap-2">
                <p className="text-ds-text-muted text-lg text-center">{t('betGuide')}</p>
              </div>
            )}

            {hasRows && (
              <div className="mb-4 flex flex-col gap-4" data-tutorial="teq-results">
                <CardRow
                  testId="noir"
                  label={`${t('label.noirRow')} (${state.noirTotal})`}
                  cards={state.noirRow}
                  cardWidth={cardWidth}
                  crossingLabel={t('label.crossing')}
                  crossingAriaLabel={(total, card) => t('label.crossingAria', { total, card: cardAlt(card) })}
                  highlight={isResultPhase && !state.refait && state.winningRow === TrenteEtQuaranteWinningRow.NOIR}
                />
                <CardRow
                  testId="rouge"
                  label={`${t('label.rougeRow')} (${state.rougeTotal})`}
                  cards={state.rougeRow}
                  cardWidth={cardWidth}
                  crossingLabel={t('label.crossing')}
                  crossingAriaLabel={(total, card) => t('label.crossingAria', { total, card: cardAlt(card) })}
                  highlight={isResultPhase && !state.refait && state.winningRow === TrenteEtQuaranteWinningRow.ROUGE}
                />
              </div>
            )}

            {isResultPhase && (
              <div className="text-ds-text-primary text-center text-sm mb-2" data-testid="teq-result">
                <div>
                  {t('result.betSummary', {
                    bet: t(BET_LABEL_KEYS[state.currentBet]),
                    stake: state.stake,
                  })}
                </div>
                {state.refait ? (
                  <div className="font-bold text-ds-warning">{t('result.refait')}</div>
                ) : (
                  <div className="font-bold">
                    {state.result > 0 ? t('result.win') : state.result < 0 ? t('result.lose') : ''}
                  </div>
                )}
                {!state.refait &&
                  (state.currentBet === TrenteEtQuaranteBetType.COULEUR ||
                    state.currentBet === TrenteEtQuaranteBetType.INVERSE) &&
                  state.winningRow !== TrenteEtQuaranteWinningRow.NONE && (
                    <div data-testid="teq-color-result">
                      {t('result.colorExplanation', {
                        firstColor: state.firstCardRed ? t('label.red') : t('label.black'),
                        winningColor:
                          state.winningRow === TrenteEtQuaranteWinningRow.ROUGE ? t('label.red') : t('label.black'),
                        matchResult:
                          state.firstCardRed === (state.winningRow === TrenteEtQuaranteWinningRow.ROUGE)
                            ? t('result.colorMatch')
                            : t('result.colorMismatch'),
                      })}
                    </div>
                  )}
                {!state.refait && state.winningRow !== TrenteEtQuaranteWinningRow.NONE && (
                  <div className="text-ds-success" data-testid="teq-margin">
                    {(() => {
                      const noirWon = state.winningRow === TrenteEtQuaranteWinningRow.NOIR;
                      const winnerName = noirWon ? t('label.noirRow') : t('label.rougeRow');
                      const winnerTotal = noirWon ? state.noirTotal : state.rougeTotal;
                      const loserTotal = noirWon ? state.rougeTotal : state.noirTotal;
                      return t('result.margin', {
                        winner: winnerName,
                        diff: loserTotal - winnerTotal,
                        winnerTotal,
                        loserTotal,
                      });
                    })()}
                  </div>
                )}
                <div>
                  {t('payout.total')}: {state.payout}
                </div>
              </div>
            )}

            {/* Static rule explainer: why a 31-tie (Refait) halves the stake. Shown in both
                phases as a reference, and surfaced above so a losing Refait payout is explained. */}
            <details className="mx-auto mb-2 max-w-md rounded bg-black/30 p-2" data-testid="teq-refait-explainer">
              <summary className="cursor-pointer select-none text-ds-text-muted text-sm">{t('refait.title')}</summary>
              <div className="mt-1 flex flex-col gap-1 text-ds-text-muted text-xs leading-relaxed">
                <p>{t('refait.intro')}</p>
                <p className="font-semibold text-ds-warning">{t('refait.half')}</p>
                <p>{t('refait.edge')}</p>
              </div>
            </details>

            {actionLog && <ActionLogPanel entries={actionLog} onClose={hideActionLog} />}
            <ErrorAlert message={error} onRetry={retry} />
            {settingsPanel}
            <div className="flex justify-center pb-2">
              {isResultPhase && (
                <button type="button" className={btnSecondary} onClick={showActionLog} disabled={loading}>
                  {tc('actionLog.view')}
                </button>
              )}
              <GameResetButton
                isGameEnd={false}
                onReset={reset}
                requestConfirm={requestConfirm}
                loading={loading}
                dataTutorial="teq-reset-button"
              />
            </div>
            <ActionShortcutsPanel bindings={actionBindings} data-testid="trente-et-quarante-kbd-shortcuts" />
          </div>

          <GameFooter
            className={`${gameTheme.trenteetquarante.footer} px-4 pt-3`}
            actions={
              isBetPhase || isResultPhase ? (
                <>
                  {isBetPhase && (
                    <div className="flex flex-col items-center gap-3 pb-2" data-tutorial="teq-bet-controls">
                      <ChipBetInput
                        id="trenteetquarante-bet-amount"
                        label={t('label.stake')}
                        value={betAmount}
                        onChange={setBetAmount}
                        max={state.chips}
                      />
                      {canRebet && lastBet !== null && lastBet.stake !== betAmount && (
                        <button
                          type="button"
                          className={btnSecondary}
                          onClick={() => setBetAmount(lastBet.stake)}
                          disabled={loading}
                          data-testid="teq-previous-bet"
                        >
                          {t('previousBet', { amount: lastBet.stake })}
                        </button>
                      )}
                      <button
                        type="button"
                        className={btnPrimary}
                        onClick={handleBet}
                        disabled={loading || betAmount <= 0 || betAmount > state.chips}
                        data-testid="teq-deal-button"
                      >
                        {t('button.deal')}
                      </button>
                    </div>
                  )}
                  {isResultPhase && (
                    <div className="flex justify-center gap-2 pb-2" data-tutorial="teq-action-buttons">
                      {canRebet && (
                        <button
                          type="button"
                          className={btnSecondary}
                          onClick={handleRebet}
                          disabled={loading}
                          data-testid="teq-rebet-button"
                        >
                          {t('button.rebet', { amount: lastBet?.stake })}
                        </button>
                      )}
                      <button
                        type="button"
                        className={btnPrimary}
                        onClick={handleNextRound}
                        disabled={loading}
                        data-testid="teq-next-round-button"
                      >
                        {t('button.nextRound')}
                      </button>
                    </div>
                  )}
                </>
              ) : null
            }
          ></GameFooter>
        </>
      )}
    </GamePageShell>
  );
}

/**
 * Renders one labelled row of dealt cards, optionally highlighted as the winning
 * row. Each card shows the running row total beneath it, and the card that first
 * pushes the total to 31 or more is marked as the finalizing (crossing) card.
 */
function CardRow({
  testId,
  label,
  cards,
  cardWidth,
  crossingLabel,
  crossingAriaLabel,
  highlight,
}: {
  testId: string;
  label: string;
  cards: Card[];
  cardWidth: number;
  crossingLabel: string;
  crossingAriaLabel: (total: number, card: Card) => string;
  highlight: boolean;
}) {
  const steps = buildTrenteEtQuaranteRow(cards);
  return (
    <div className={highlight ? 'rounded-lg ring-2 ring-ds-success p-2' : 'p-2'} data-testid={`teq-row-${testId}`}>
      <div className={`text-center font-bold mb-1 ${highlight ? 'text-ds-success' : 'text-ds-text-primary'}`}>
        {label}
      </div>
      <div className="flex justify-center gap-2 flex-wrap">
        {steps.map((step, i) => (
          <div key={`${step.card.design}-${step.card.value}-${i}`} className="flex flex-col items-center gap-1">
            <div className={step.crossing ? 'rounded-md ring-2 ring-ds-warning' : ''}>
              <AnimatedCard card={step.card} width={cardWidth} />
            </div>
            <span
              className={`text-xs leading-none tabular-nums ${step.crossing ? 'font-bold text-ds-warning' : 'text-ds-text-muted'}`}
              data-testid={`teq-cumulative-${testId}-${i}`}
            >
              {step.cumulative}
              {step.crossing && (
                <span
                  className="ml-0.5"
                  data-testid={`teq-crossing-${testId}`}
                  role="img"
                  title={crossingLabel}
                  aria-label={crossingAriaLabel(step.cumulative, step.card)}
                >
                  ▲
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
