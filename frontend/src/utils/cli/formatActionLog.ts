import type { ActionLogEntry } from '../../types/card';
import { cardLabel } from '../cardUtils';
import { hanafudaLabel } from '../hanafudaLabel';

/** Resolves a log detail, falling back to its code and then an empty string. */
export function resolveActionLogDetail(
  detailCode: string | undefined,
  detail: string | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
  params?: Record<string, unknown>,
): string {
  if (!detailCode) return detail ?? '';
  const translated = t(detailCode, params);
  return translated === detailCode ? detail || detailCode : translated;
}

/** Formats action log entries using the same player and detail translations as the GUI panel. */
export function formatActionLog(
  entries: ActionLogEntry[],
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  return entries
    .map((entry) => {
      const player = entry.playerIdx < 0 ? t('actionLog.system') : t('actionLog.player', { idx: entry.playerIdx });
      const params = entry.detailParams ? { ...entry.detailParams } : undefined;
      const cardName = entry.cards?.[0] ? hanafudaLabel(entry.cards[0]) : undefined;
      if (params && params.card !== undefined && cardName) params.card = cardName;
      const detailParams = params
        ? Object.fromEntries(
            Object.entries(params).map(([key, value]) =>
              key.endsWith('Key') ? [key.slice(0, -3), t(value, params)] : [key, value],
            ),
          )
        : undefined;
      const detail = resolveActionLogDetail(entry.detailCode, entry.detail, t, detailParams);
      let line = `T${entry.turnNumber} [${player}] ${entry.actionType}: ${detail}`;
      if (entry.cards?.length) line += ` [${entry.cards.map(cardLabel).join(', ')}]`;
      return line;
    })
    .join('\n');
}
