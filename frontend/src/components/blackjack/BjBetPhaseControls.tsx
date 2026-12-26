import { useTranslation } from 'react-i18next';
import { btnPrimary, btnWarning } from '../../styles/buttonStyles';
import { BJ_CHIP_VALUES, BJ_MIN_BET, type BjQuickBetKind, bjAddChip, bjQuickBetAmount } from '../../utils/blackjackBet';
import { ChipBetInput } from '../common/ChipBetInput';
import type { BjTableSettingsProps } from './BjTableSettings';
import { BjTableSettings } from './BjTableSettings';

const VALID_HAND_COUNTS = [1, 2, 3] as const;

/** Props for BlackJack bet phase controls. */
export interface BjBetPhaseControlsProps extends BjTableSettingsProps {
  betAmount: number;
  onBetAmountChange: (v: number) => void;
  /** The player's current chip balance, used to derive quick-bet amounts. */
  playerChips: number;
  handCount: number;
  onHandCountChange: (v: number) => void;
  onBet: () => void;
  perfectPairsBet: number;
  onPerfectPairsBetChange: (v: number) => void;
  twentyOnePlus3Bet: number;
  onTwentyOnePlus3BetChange: (v: number) => void;
  /** When true, the advanced settings section is expanded by default (e.g. on desktop). */
  autoExpandAdvanced?: boolean;
  /** Splits supporting choices from the compact turn action row. */
  layout?: 'all' | 'action' | 'support';
}

/** Renders BlackJack bet phase controls with basic settings and collapsible advanced options. */
export function BjBetPhaseControls(props: BjBetPhaseControlsProps) {
  const { t } = useTranslation('blackjack');
  const showSupport = props.layout !== 'action';
  const showAction = props.layout !== 'support';
  return (
    <>
      {showSupport && (
        <>
          {/* Quick-bet shortcuts derived from the player's chips */}
          <div className="flex items-center justify-center gap-2 mb-2" data-testid="bj-quick-bet">
            {(['min', 'half', 'max'] as BjQuickBetKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                className={`${btnPrimary} min-w-[44px] min-h-[44px] px-3 text-sm`}
                disabled={props.loading}
                onClick={() => props.onBetAmountChange(bjQuickBetAmount(kind, props.playerChips))}
              >
                {t(`betChip.${kind}`)}
              </button>
            ))}
          </div>
          {/* Additive quick-chip buttons: add to the current bet (clamped to chips), plus a clear/reset */}
          <div className="flex items-center justify-center gap-2 mb-2 flex-wrap" data-testid="bj-chip-add">
            {BJ_CHIP_VALUES.map((value) => (
              <button
                key={value}
                type="button"
                data-testid={`bj-chip-add-${value}`}
                className={`${btnPrimary} min-w-[44px] min-h-[44px] px-3 text-sm`}
                disabled={props.loading || props.betAmount + value > props.playerChips}
                onClick={() => props.onBetAmountChange(bjAddChip(props.betAmount, value, props.playerChips))}
              >
                {t('betChip.add', { amount: value })}
              </button>
            ))}
            <button
              type="button"
              data-testid="bj-chip-clear"
              className={`${btnWarning} min-w-[44px] min-h-[44px] px-3 text-sm`}
              disabled={props.loading}
              onClick={() => props.onBetAmountChange(BJ_MIN_BET)}
            >
              {t('betChip.clear')}
            </button>
          </div>
        </>
      )}
      {/* Basic bet amount stays beside the Bet action. */}
      {showAction && (
        <div className="flex items-center justify-center gap-2 mb-2">
          <ChipBetInput
            id="bj-bet-amount"
            label={t('betAmount')}
            value={props.betAmount}
            onChange={props.onBetAmountChange}
            min={10}
            step={10}
            autoClamp={false}
            disabled={props.loading}
          />
        </div>
      )}
      {showSupport && (
        <>
          {/* Hand count and advanced options are supporting choices. */}
          <div className="flex items-center justify-center gap-2 mb-2">
            <label htmlFor="bj-hand-count" className="text-ds-text-primary text-sm">
              {t('handCount')}
            </label>
            <select
              id="bj-hand-count"
              value={props.handCount}
              onChange={(e) => props.onHandCountChange(Number(e.target.value))}
              className="px-2 py-1 rounded text-sm"
              disabled={props.loading}
            >
              {VALID_HAND_COUNTS.map((h) => (
                <option key={h} value={h}>
                  {h}
                  {t('handCountUnit')}
                </option>
              ))}
            </select>
          </div>

          {/* Advanced settings: collapsible */}
          <details className="mb-2 text-ds-text-primary text-sm" open={props.autoExpandAdvanced || undefined}>
            <summary className="cursor-pointer select-none text-center text-ds-warning hover:text-ds-warning-hover py-1">
              {t('advancedSettings')}
              {(props.perfectPairsBet > 0 || props.twentyOnePlus3Bet > 0) && (
                <span className="ml-2 inline-block bg-ds-warning text-ds-text-on-accent text-xs font-bold px-1.5 py-0.5 rounded-full">
                  {t('sideBetActive')}
                </span>
              )}
            </summary>
            <div className="mt-2 space-y-2 glass-panel rounded-lg p-3">
              {/* Side bets */}
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <ChipBetInput
                  id="bj-pp-bet"
                  label={t('sideBetLabel.pp')}
                  value={props.perfectPairsBet}
                  onChange={props.onPerfectPairsBetChange}
                  max={10000}
                  min={0}
                  step={10}
                  disabled={props.loading}
                  describedBy="bj-pp-help"
                />
                <ChipBetInput
                  id="bj-t3-bet"
                  label={t('sideBetLabel.t3')}
                  value={props.twentyOnePlus3Bet}
                  onChange={props.onTwentyOnePlus3BetChange}
                  max={10000}
                  min={0}
                  step={10}
                  disabled={props.loading}
                  describedBy="bj-t3-help"
                />
              </div>
              <div className="text-ds-text-muted text-xs text-center">
                <p id="bj-pp-help">{t('sideBetTooltip.pp')}</p>
                <p id="bj-t3-help">{t('sideBetTooltip.t3')}</p>
              </div>
              <BjTableSettings {...props} />
            </div>
          </details>
        </>
      )}

      {showAction && (
        <button
          type="button"
          className={btnPrimary}
          disabled={props.loading}
          onClick={props.onBet}
          data-tutorial="bj-bet-button"
        >
          {t('button.bet')}
        </button>
      )}
    </>
  );
}
