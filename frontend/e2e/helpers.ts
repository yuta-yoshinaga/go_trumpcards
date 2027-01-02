import type { Locator, Page } from '@playwright/test';

/**
 * A button outside the site navigation. The nav renders a favorite toggle per
 * game whose accessible name contains the game name ("パスール をお気に入りに登録",
 * "Favorite Cego"), and Playwright matches `name` as a substring, so an unscoped
 * `page.getByRole("button", { name: "パス" })` also resolves to that toggle and
 * fails strict mode (#8017). Scoping out `nav` keeps the caller's matching rules.
 */
export function gameButton(page: Page, name: string | RegExp): Locator {
  return page.getByRole('button', { name }).and(page.locator(':not(nav *)'));
}

/** Click a hand card on its exposed left edge, where overlapped desktop cards remain clickable. */
export async function clickHandCard(card: Locator): Promise<void> {
  await card.click({ position: { x: 8, y: 24 } });
}

/** Timeout for quick UI checks (button appeared after an action). */
export const TIMEOUT_QUICK = 1_000;
/** Timeout for standard action visibility (betting round transitions, card animations). */
export const TIMEOUT_ACTION = 3_000;
/** Timeout for slow transitions (tutorial dialogs, post-animation waits). */
export const TIMEOUT_TRANSITION = 5_000;
/** Timeout for game loop iterations (waiting for any actionable element). */
export const TIMEOUT_GAME_LOOP = 10_000;
/** Timeout for full page load (aria-busy). */
export const TIMEOUT_LOADED = 30_000;

/**
 * Check if a locator becomes visible within the given timeout.
 * Returns false on timeout instead of throwing. Use this for
 * conditional branching (e.g., "if insurance button appears, decline it").
 */
export async function isVisibleWithin(locator: Locator, timeout: number): Promise<boolean> {
  try {
    await locator.waitFor({ state: 'visible', timeout });
    return true;
  } catch {
    return false;
  }
}

/** Wait for any choice to become visible and return the first visible choice in declaration order. */
export async function firstVisible<K extends string>(choices: Record<K, Locator>, timeout: number): Promise<K | null> {
  const entries = Object.entries(choices) as [K, Locator][];
  if (entries.length === 0) return null;

  const visibleChoices = entries
    .map(([, locator]) => locator.filter({ visible: true }).first())
    .reduce((combined, locator) => (combined ? combined.or(locator) : locator), undefined as Locator | undefined)
    ?.first();
  if (!visibleChoices) return null;

  try {
    await visibleChoices.waitFor({ state: 'visible', timeout });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') return null;
    throw error;
  }

  for (const [name, locator] of entries) {
    if (await locator.filter({ visible: true }).first().isVisible()) return name;
  }
  return null;
}

/** Wait for the page to finish loading (aria-busy becomes "false"). */
export async function waitForLoaded(page: Page) {
  await page.waitForSelector('[aria-busy="false"]', { timeout: TIMEOUT_LOADED });
}

/** Set the local storage values shared by route sweep pages. */
export function presetStorage() {
  localStorage.setItem('tutorial_no_suggest', 'true');
  // Specs assert on state, not on CPU replay pacing; instant playback avoids
  // waiting 800ms for each CPU action at the default speed.
  localStorage.setItem('cpuReplaySpeed', 'instant');
}

/** Wait for finite card animations to finish before measuring the board. */
export async function waitForAnimations(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState === 'finished' ||
          animation.playState === 'idle' ||
          animation.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY,
      ),
  );
}

/** Navigate to a hash-routed page and wait for it to load. Suppresses the tutorial suggestion dialog. */
export async function navigateTo(page: Page, path: string) {
  // Suppress the first-visit tutorial suggestion dialog to avoid blocking game interaction
  await page.addInitScript(presetStorage);
  await page.goto(`/#${path}`);
  await waitForLoaded(page);
}
