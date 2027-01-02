import { describe, expect, it, vi } from 'vitest';
import { resolveActionLogDetail } from './formatActionLog';

describe('resolveActionLogDetail', () => {
  const missingTranslation = (key: string) => key;

  it('uses the translated detail when available', () => {
    expect(resolveActionLogDetail('known.key', '', () => 'Translated')).toBe('Translated');
  });

  it('falls back to detailCode when detail and translation are absent', () => {
    expect(resolveActionLogDetail('missing.key', '', missingTranslation)).toBe('missing.key');
  });

  it('falls back to an empty string when no detail or code exists', () => {
    expect(resolveActionLogDetail(undefined, undefined, vi.fn())).toBe('');
  });
});
