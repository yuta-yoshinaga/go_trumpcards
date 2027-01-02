import { expect, test } from '@playwright/test';
import { waitForLoaded } from './helpers';

/**
 * Every step of these tutorials must be reachable by a player (#12284): the
 * buttons stay inside the viewport and "next" always moves on. Real layout is
 * needed to see either, so jsdom tests cannot cover it.
 */
const PATHS = ['/spanish21', '/doubleexposure'];
const VIEWPORTS = [
  { width: 1280, height: 900 },
  { width: 390, height: 780 },
];

for (const path of PATHS) {
  test(`${path} tutorial stays on screen`, async ({ page }) => {
    // Reduced motion is where the tooltip used to leave the screen.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      // Not navigateTo: it suppresses the dialog that offers the tutorial.
      await page.goto(`/#${path}`);
      await waitForLoaded(page);
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await waitForLoaded(page);
      await page.getByRole('button', { name: 'チュートリアルを開始' }).click();

      const dialog = page.getByRole('dialog', { name: 'チュートリアル', exact: true });
      const counter = dialog.getByText(/^\d+ \/ \d+$/);
      const total = Number((await counter.innerText()).split(' / ')[1]);
      expect(total).toBeGreaterThan(1);
      for (let step = 1; step <= total; step++) {
        await expect(counter).toHaveText(`${step} / ${total}`);
        const advance = dialog.getByRole('button', { name: step === total ? '完了' : '次へ' });
        await expect(advance).toBeInViewport({ ratio: 1 });
        await expect(dialog.getByRole('button', { name: 'スキップ' })).toBeInViewport({ ratio: 1 });
        await advance.click();
      }
      await expect(dialog).toBeHidden();
    }
  });
}
