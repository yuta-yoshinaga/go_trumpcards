import { type BrowserContext, test as base, type Page, type ViewportSize } from '@playwright/test';
import { navigateTo, presetStorage, TIMEOUT_LOADED, waitForLoaded } from '../helpers';

type Fixtures = {
  openRoute: (path: string) => Promise<Page>;
};

type WorkerFixtures = {
  sharedPage: { page: Page; path: string | undefined };
  sharedContext: BrowserContext;
};

/** Tests that reuse a worker page for fast hash based route sweeps. */
export const test = base.extend<Fixtures, WorkerFixtures>({
  sharedContext: [
    async ({ browser }, use, workerInfo) => {
      const context = await browser.newContext({ baseURL: workerInfo.project.use.baseURL as string });
      await context.addInitScript(presetStorage);
      await use(context);
      await context.close();
    },
    { scope: 'worker' },
  ],
  sharedPage: [
    async ({ sharedContext }, use) => {
      const page = await sharedContext.newPage();
      await use({ page, path: undefined });
    },
    { scope: 'worker' },
  ],
  openRoute: async ({ sharedPage, browser, viewport }, use, testInfo) => {
    let retryContext: BrowserContext | undefined;
    const open = async (path: string): Promise<Page> => {
      if (viewport === null) throw new Error('Route sweep viewport must not be null');
      if (testInfo.retry > 0) {
        const baseURL = testInfo.project.use.baseURL;
        retryContext = await browser.newContext({ baseURL, viewport });
        const page = await retryContext.newPage();
        await navigateTo(page, path);
        await assertViewport(page, viewport);
        return page;
      }

      const page = sharedPage.page;
      await page.setViewportSize(viewport);

      if (sharedPage.path === undefined) {
        await page.goto(`/#${path}`);
        await waitForLoaded(page);
      } else if (sharedPage.path === path) {
        await page.reload();
        await waitForLoaded(page);
      } else {
        await page.evaluate((nextPath) => {
          document.querySelectorAll('[aria-busy]').forEach((element) => {
            element.setAttribute('data-e2e-stale', '');
          });
          window.location.hash = nextPath;
        }, path);
        await page.waitForSelector('[aria-busy="false"]:not([data-e2e-stale])', {
          timeout: TIMEOUT_LOADED,
        });
        await page.waitForFunction(() => document.querySelectorAll('[data-e2e-stale]').length === 0, {
          timeout: TIMEOUT_LOADED,
        });
      }

      await assertViewport(page, viewport);
      await page.evaluate(() => window.scrollTo(0, 0));
      sharedPage.path = path;
      return page;
    };

    await use(open);
    await retryContext?.close();
  },
});

async function assertViewport(page: Page, viewport: ViewportSize): Promise<void> {
  const actual = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  if (actual.width !== viewport.width || actual.height !== viewport.height) {
    throw new Error(
      `Viewport mismatch: expected ${viewport.width}x${viewport.height}, got ${actual.width}x${actual.height}`,
    );
  }
}

export { expect } from '@playwright/test';
