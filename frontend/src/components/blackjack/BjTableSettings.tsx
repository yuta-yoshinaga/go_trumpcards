import { useTranslation } from 'react-i18next';
import { btnSuccess, btnWarning } from '../../styles/buttonStyles';
import {
  BJ_COUNTING_HILO,
  BJ_COUNTING_KO,
  BJ_COUNTING_OMEGA2,
  BJ_COUNTING_ZEN,
  BJ_SURRENDER_EARLY,
  BJ_SURRENDER_LATE,
  BJ_SURRENDER_NONE,
  BJ_VALID_PENETRATIONS,
} from './bjConstants';

const VALID_DECK_COUNTS = [1, 2, 4, 6, 8] as const;
const VALID_CPU_COUNTS = [0, 1, 2, 3] as const;
const COUNTING_SYSTEMS = [BJ_COUNTING_HILO, BJ_COUNTING_KO, BJ_COUNTING_ZEN, BJ_COUNTING_OMEGA2] as const;
const VALID_SURRENDER_RULES = [BJ_SURRENDER_LATE, BJ_SURRENDER_EARLY, BJ_SURRENDER_NONE] as const;

/** Props for BlackJack table settings. */
export interface BjTableSettingsProps {
  deckCount: number;
  onDeckCountChange: (v: number) => void;
  cpuPlayerCount: number;
  onCpuPlayerCountChange: (v: number) => void;
  hintEnabled: boolean;
  onToggleHint: () => void;
  dealerHitsSoft17: boolean;
  onToggleSoft17: () => void;
  countingEnabled: boolean;
  onToggleCounting: () => void;
  doubleAfterSplit: boolean;
  onToggleDAS: () => void;
  countingSystem: number;
  onCountingSystemChange: (v: number) => void;
  deckPenetration: number;
  onDeckPenetrationChange: (v: number) => void;
  surrenderRule: number;
  onSurrenderRuleChange: (v: number) => void;
  loading: boolean;
}

/** Renders the table settings shared by BlackJack variants. */
export function BjTableSettings(props: BjTableSettingsProps) {
  const { t } = useTranslation('blackjack');
  return (
    <>
      {/* Deck & CPU count */}
      <div className="flex items-center justify-center gap-2 flex-wrap">
        <label htmlFor="bj-deck-count" className="text-ds-text-primary text-sm">
          {t('deckCount')}
        </label>
        <select
          id="bj-deck-count"
          value={props.deckCount}
          onChange={(e) => props.onDeckCountChange(Number(e.target.value))}
          className="px-2 py-1 rounded text-sm"
          disabled={props.loading}
        >
          {VALID_DECK_COUNTS.map((d) => (
            <option key={d} value={d}>
              {t('deckUnit', { count: d })}
            </option>
          ))}
        </select>
        <label htmlFor="bj-cpu-count" className="text-ds-text-primary text-sm">
          {t('cpuCount')}
        </label>
        <select
          id="bj-cpu-count"
          value={props.cpuPlayerCount}
          onChange={(e) => props.onCpuPlayerCountChange(Number(e.target.value))}
          className="px-2 py-1 rounded text-sm"
          disabled={props.loading}
        >
          {VALID_CPU_COUNTS.map((c) => (
            <option key={c} value={c}>
              {c}
              {t('cpuUnit')}
            </option>
          ))}
        </select>
      </div>
      {/* Toggle buttons & selects */}
      <div className="flex items-center justify-center gap-2 flex-wrap">
        <button
          type="button"
          className={props.hintEnabled ? btnSuccess : btnWarning}
          disabled={props.loading}
          onClick={props.onToggleHint}
          aria-pressed={props.hintEnabled}
        >
          {t('hint')} {props.hintEnabled ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={props.dealerHitsSoft17 ? btnSuccess : btnWarning}
          disabled={props.loading}
          onClick={props.onToggleSoft17}
          aria-describedby="bj-soft17-help"
          aria-pressed={props.dealerHitsSoft17}
        >
          {props.dealerHitsSoft17 ? 'H17' : 'S17'}
        </button>
        <button
          type="button"
          className={props.countingEnabled ? btnSuccess : btnWarning}
          disabled={props.loading}
          onClick={props.onToggleCounting}
          aria-pressed={props.countingEnabled}
        >
          {t('counting')} {props.countingEnabled ? 'ON' : 'OFF'}
        </button>
        <select
          aria-label={t('countingSystem')}
          value={props.countingSystem}
          onChange={(e) => props.onCountingSystemChange(Number(e.target.value))}
          className="px-2 py-1 rounded text-sm"
          disabled={props.loading || !props.countingEnabled}
        >
          {COUNTING_SYSTEMS.map((cs) => (
            <option key={cs} value={cs}>
              {t(`countingSystemNames.${cs}`)}
            </option>
          ))}
        </select>
      </div>
      <p id="bj-soft17-help" className="text-ds-text-muted text-xs text-center">
        {t('soft17Tooltip')}
      </p>
      <div className="flex items-center justify-center gap-2 flex-wrap">
        <button
          type="button"
          className={props.doubleAfterSplit ? btnSuccess : btnWarning}
          disabled={props.loading}
          onClick={props.onToggleDAS}
          aria-describedby="bj-das-help"
          aria-pressed={props.doubleAfterSplit}
        >
          {t('das')} {props.doubleAfterSplit ? 'ON' : 'OFF'}
        </button>
        <label htmlFor="bj-penetration" className="text-ds-text-primary text-sm">
          {t('penetration')}
        </label>
        <select
          id="bj-penetration"
          value={props.deckPenetration}
          onChange={(e) => props.onDeckPenetrationChange(Number(e.target.value))}
          className="px-2 py-1 rounded text-sm"
          disabled={props.loading}
        >
          {BJ_VALID_PENETRATIONS.map((p) => (
            <option key={p} value={p}>
              {p}%
            </option>
          ))}
        </select>
        <label htmlFor="bj-surrender-rule" className="text-ds-text-primary text-sm">
          {t('surrenderRule')}
        </label>
        <select
          id="bj-surrender-rule"
          value={props.surrenderRule}
          onChange={(e) => props.onSurrenderRuleChange(Number(e.target.value))}
          className="px-2 py-1 rounded text-sm"
          disabled={props.loading}
        >
          {VALID_SURRENDER_RULES.map((r) => (
            <option key={r} value={r}>
              {t(`surrenderRuleNames.${r}`)}
            </option>
          ))}
        </select>
      </div>
      <p id="bj-das-help" className="text-ds-text-muted text-xs text-center">
        {t('dasTooltip')}
      </p>
    </>
  );
}
