import { useTranslation } from 'react-i18next';
import { useIsMobile } from '../hooks/useCardDimensions';
import { useOptionalSound } from '../providers/SoundProvider';
import { btnPokerAccent, btnPokerAllIn, btnPokerMuted, btnPokerPrimary } from '../styles/buttonStyles';
import { ChipBetInput } from './common/ChipBetInput';
import { KbdBadge } from './KbdBadge';

/** Props for {@link BettingControls}. */
export interface BettingControlsProps {
  inputId: string;
  /** Server-provided fixed bet amount. */
  fixedAmount?: number;
  /** Whether the server disallows all-in. */
  allInDisabled?: boolean;
  betAmount: number;
  onBetAmountChange: (v: number) => void;
  minRaise: number;
  maxBetAmount?: number;
  /** Current pot size; when positive, 1/2 Pot and Pot preset buttons are rendered. Max additionally requires a positive maxBetAmount. */
  potSize?: number;
  hasOutstandingBet: boolean;
  /** Whether a bet has been opened in the current round. */
  betOpen?: boolean;
  /** Optional game-specific display of the chips needed to call. */
  callAmountLabel?: string;
  /** Optional game-specific pot odds shown beside the betting actions. */
  callPotOddsLabel?: string;
  loading: boolean;
  onCall: () => void;
  onRaise: () => void;
  onBet: () => void;
  onCheck: () => void;
  onFold: () => void;
  onAllIn: () => void;
  /** Disables only the Raise action when a game-specific rule prevents it. */
  raiseDisabled?: boolean;
  /** Explains why the Raise action is disabled. */
  raiseDisabledReason?: string;
}

/** Renders betting action buttons (call/raise/bet/check/fold/all-in) with amount input. */
export function BettingControls({
  inputId,
  fixedAmount,
  allInDisabled = false,
  betAmount,
  onBetAmountChange,
  minRaise,
  maxBetAmount,
  potSize,
  hasOutstandingBet,
  betOpen = false,
  callAmountLabel,
  callPotOddsLabel,
  loading,
  onCall,
  onRaise,
  onBet,
  onCheck,
  onFold,
  onAllIn,
  raiseDisabled = false,
  raiseDisabledReason,
}: BettingControlsProps) {
  const { t } = useTranslation('common');
  // Per-button key hints are a desktop affordance; on touch there's no keyboard.
  const isMobile = useIsMobile();
  const sound = useOptionalSound();
  // Chip actions (money moves) play chipClick and claim the following exec's
  // generic sound so useGameApi's central cardPlace doesn't double-fire.
  // Check/fold move no chips and keep the generic exec sound.
  const withChipSound = (fn: () => void) => () => {
    sound?.playSound('chipClick');
    sound?.claimExecSound();
    fn();
  };
  const kbd = (label: string) => (isMobile ? null : <KbdBadge label={label} />);
  const max = maxBetAmount ?? 0;
  const hasMax = max > 0;
  const isOutOfRange =
    fixedAmount === undefined && (Number.isNaN(betAmount) || betAmount < minRaise || (hasMax && betAmount > max));
  const canBet = !loading && !isOutOfRange;
  const canRaise = canBet && !raiseDisabled;
  const pot = potSize ?? 0;
  const showPresets = pot > 0;
  // On phones the three presets have to share one row with the amount field: a second
  // row makes the footer taller and pushes the hand out of sight at 375px.
  const presetClass = `${btnPokerMuted} min-w-[70px] whitespace-nowrap text-xs max-sm:min-w-[48px] max-sm:px-1! max-sm:mx-0!`;
  const clampAmount = (v: number) => {
    let clamped = Number.isNaN(v) ? minRaise : Math.floor(v);
    if (clamped < minRaise) clamped = minRaise;
    if (hasMax && clamped > max) clamped = Math.floor(max);
    return clamped;
  };

  return (
    <div className="flex flex-wrap justify-center gap-1 text-center mb-2 sm:items-center" data-testid="betting-actions">
      <div className="flex basis-full flex-row flex-wrap items-center justify-center gap-1 mb-2 sm:basis-auto">
        {fixedAmount !== undefined ? (
          <span>{t('betting.fixedAmount', { amount: fixedAmount })}</span>
        ) : (
          <>
            <ChipBetInput
              id={inputId}
              label={t('betting.betAmount')}
              value={betAmount}
              onChange={onBetAmountChange}
              min={minRaise}
              max={hasMax ? max : undefined}
              step={10}
              widthClass="w-24 max-sm:w-16"
              inputClassName="max-sm:px-2!"
              disabled={loading}
              autoClamp={false}
              invalid={isOutOfRange}
              describedBy={isOutOfRange ? `${inputId}-range` : undefined}
            />
            {isOutOfRange && (
              <p id={`${inputId}-range`} className="basis-full text-ds-error-text text-xs" role="alert">
                {t('betting.rangeHint', { min: minRaise, max: hasMax ? max : '∞' })}
              </p>
            )}
            {showPresets && (
              <div className="flex items-center justify-center gap-1 sm:gap-2">
                <button
                  type="button"
                  className={presetClass}
                  disabled={loading}
                  onClick={() => onBetAmountChange(clampAmount(pot / 2))}
                >
                  {t('betting.preset.halfPot')}
                </button>
                <button
                  type="button"
                  className={presetClass}
                  disabled={loading}
                  onClick={() => onBetAmountChange(clampAmount(pot))}
                >
                  {t('betting.preset.pot')}
                </button>
                {hasMax && (
                  <button
                    type="button"
                    className={presetClass}
                    disabled={loading}
                    onClick={() => onBetAmountChange(Math.floor(max))}
                  >
                    {t('betting.preset.max')}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {hasOutstandingBet && (
        <button
          type="button"
          className={`${btnPokerPrimary} min-w-fit flex-1 whitespace-nowrap max-sm:px-1! max-sm:mx-0! sm:min-w-[80px] sm:flex-none`}
          disabled={loading}
          onClick={withChipSound(onCall)}
          aria-keyshortcuts="c"
        >
          {t('action.call')}
          {callAmountLabel && <span> {callAmountLabel.trim()}</span>}
          {kbd('C')}
        </button>
      )}
      {hasOutstandingBet || betOpen ? (
        <>
          <button
            type="button"
            className={`${btnPokerAccent} min-w-fit flex-1 whitespace-nowrap max-sm:px-1! max-sm:mx-0! sm:min-w-[80px] sm:flex-none`}
            disabled={!canRaise}
            onClick={withChipSound(onRaise)}
            aria-keyshortcuts="r"
            aria-describedby={raiseDisabledReason ? `${inputId}-raise-limit` : undefined}
            title={raiseDisabledReason}
          >
            {t('action.raise')}
            {kbd('R')}
          </button>
          {/* Static explanation linked by aria-describedby, not a live region:
              this repo's live regions (CpuActionBubble, LiveAnnouncement) stay
              mounted and swap their contents, because a region that enters the
              DOM together with its text is not announced as a change. */}
          {raiseDisabledReason && (
            <p id={`${inputId}-raise-limit`} className="basis-full text-ds-warning text-xs mt-1">
              {raiseDisabledReason}
            </p>
          )}
        </>
      ) : (
        <button
          type="button"
          className={`${btnPokerAccent} min-w-fit flex-1 whitespace-nowrap max-sm:px-1! max-sm:mx-0! sm:min-w-[80px] sm:flex-none`}
          disabled={!canBet}
          onClick={withChipSound(onBet)}
          aria-keyshortcuts="r"
        >
          {t('action.bet')}
          {kbd('R')}
        </button>
      )}
      {!hasOutstandingBet && (
        <button
          type="button"
          className={`${btnPokerPrimary} min-w-fit flex-1 whitespace-nowrap max-sm:px-1! max-sm:mx-0! sm:min-w-[80px] sm:flex-none`}
          disabled={loading}
          onClick={onCheck}
          aria-keyshortcuts="k"
        >
          {t('action.check')}
          {kbd('K')}
        </button>
      )}
      <button
        type="button"
        className={`${btnPokerMuted} min-w-fit flex-1 whitespace-nowrap max-sm:px-1! max-sm:mx-0! sm:min-w-[80px] sm:flex-none`}
        disabled={loading}
        onClick={onFold}
        aria-keyshortcuts="f"
      >
        {t('action.fold')}
        {kbd('F')}
      </button>
      <button
        type="button"
        className={`${btnPokerAllIn} min-w-fit flex-1 whitespace-nowrap max-sm:px-1! max-sm:mx-0! sm:min-w-[80px] sm:flex-none`}
        disabled={loading || allInDisabled}
        aria-describedby={allInDisabled ? `${inputId}-all-in-reason` : undefined}
        onClick={withChipSound(onAllIn)}
        aria-keyshortcuts="a"
      >
        {t('action.allIn')}
        {kbd('A')}
      </button>
      {allInDisabled && (
        <p id={`${inputId}-all-in-reason`} className="basis-full text-ds-warning text-xs">
          {t('betting.allInDisabled')}
        </p>
      )}
      {hasOutstandingBet && callPotOddsLabel && (
        <p className="basis-full text-ds-text-muted text-xs mt-1">{callPotOddsLabel}</p>
      )}
      {/* Keyboard shortcut hint. BettingControls only renders while the human can
          act, so the shortcuts are always live here. Show only the actions that are
          actually on screen (call/raise vs check/bet) to avoid advertising the
          mutually-exclusive one. */}
      <p className="hidden text-game-text-muted text-xs mt-2 sm:basis-full sm:block" data-testid="betting-key-hints">
        {t(
          hasOutstandingBet
            ? 'betting.keyHintsOutstanding'
            : betOpen
              ? 'betting.keyHintsCheckRaise'
              : 'betting.keyHintsNormal',
        )}
        {!allInDisabled && ` / ${t('betting.keyHintAllIn')}`}
      </p>
    </div>
  );
}
