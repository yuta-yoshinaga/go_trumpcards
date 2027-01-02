import type { Locator } from '@playwright/test';
import { describe, expect, it, vi } from 'vitest';
import { firstVisible } from '../../e2e/helpers';

function choice(visible: boolean, waitFor: () => Promise<void> = async () => {}, combined?: Locator) {
  const locator = {
    filter: vi.fn(() => locator),
    first: vi.fn(() => locator),
    or: vi.fn(() => combined ?? locator),
    waitFor: vi.fn(waitFor),
    isVisible: vi.fn(async () => visible),
  };
  return locator as unknown as Locator;
}

describe('firstVisible', () => {
  it('returns the first visible choice in declaration order', async () => {
    const combined = choice(true);
    const later = choice(true, async () => {}, combined);
    const earlier = choice(true);
    const choices = { later, earlier };
    await expect(firstVisible(choices, 100)).resolves.toBe('later');
    expect(later.or).toHaveBeenCalledWith(earlier);
    expect(combined.first).toHaveBeenCalledOnce();
    expect(combined.waitFor).toHaveBeenCalledWith({ state: 'visible', timeout: 100 });
  });

  it('returns null on timeout', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    await expect(firstVisible({ absent: choice(false, () => Promise.reject(timeout)) }, 100)).resolves.toBeNull();
  });

  it('propagates errors other than timeout', async () => {
    const closed = new Error('page closed');
    await expect(firstVisible({ choice: choice(false, () => Promise.reject(closed)) }, 100)).rejects.toBe(closed);
  });

  it('returns null when choices disappear after the wait', async () => {
    const locator = choice(false);
    await expect(firstVisible({ vanished: locator }, 100)).resolves.toBeNull();
  });
});
