import { expect, test } from '@playwright/test';
import {
  firstVisible,
  isVisibleWithin,
  navigateTo,
  TIMEOUT_ACTION,
  TIMEOUT_TRANSITION,
  waitForLoaded,
} from './helpers';

/** Stands until the round settles, so the assertions below do not depend on the deal. */
async function standOut(page: Parameters<typeof navigateTo>[0]) {
  const stand = page.getByRole('button', { name: 'スタンド' });
  const next = page.getByRole('button', { name: '次のラウンド' });
  const result = page.getByTestId('fb-result');
  // Splitting produces more hands, each needing its own stand; the bound is a
  // safety net, not an expected count.
  for (let i = 0; i < 8; i++) {
    const action = await firstVisible({ stand, next, result }, TIMEOUT_ACTION);
    if (action !== 'stand') return;
    await stand.click();
    await waitForLoaded(page);
  }
}

test.describe('Free Bet Blackjack E2E', () => {
  test('deals, plays a hand out and starts the next round', async ({ page }) => {
    await navigateTo(page, '/freebet');

    const deal = page.getByRole('button', { name: '配る' });
    await expect(deal).toBeVisible({ timeout: TIMEOUT_TRANSITION });
    await deal.click();
    await waitForLoaded(page);

    // **ナチュラルが出るとその場で決着する。** `Deal` は
    // `hand.IsBlackJack() || dealerHand.IsBlackJack()` で `settle()` を呼び、
    // Play を経ずに Result へ飛ぶ (約 9% の配り)。だから「配った直後は必ず
    // 伏せている」とは書けない —— 書くと 11 回に 1 回落ちる。
    // どの配りでも成り立つのは「伏せている ⟺ まだ決着していない」のほう。
    const settledOnTheDeal = await page.getByTestId('fb-result').isVisible();
    await expect(page.getByTestId(settledOnTheDeal ? 'fb-dealer-score' : 'fb-dealer-hidden')).toBeVisible({
      timeout: TIMEOUT_TRANSITION,
    });

    if (!settledOnTheDeal) {
      await standOut(page);
    }

    // 決着後はディーラーの札と点数が公開される。
    await expect(page.getByTestId('fb-dealer-score')).toBeVisible({ timeout: TIMEOUT_TRANSITION });
    await expect(page.getByTestId('fb-result')).toBeVisible({ timeout: TIMEOUT_TRANSITION });
    const next = page.getByRole('button', { name: '次のラウンド' });
    await expect(next).toBeVisible({ timeout: TIMEOUT_ACTION });
    await next.click();
    await waitForLoaded(page);

    await expect(page.getByRole('button', { name: '配る' })).toBeVisible({ timeout: TIMEOUT_TRANSITION });
  });

  // **無料の操作が出たら、押してもチップが減らないこと。** これがこのゲームの
  // 本体なので、出るまで配り直して 1 回は実際に踏む。
  test('a free raise costs the player nothing', async ({ page }) => {
    await navigateTo(page, '/freebet');

    const chipsOf = async () => {
      const text = (await page.getByTestId('fb-chips').textContent()) ?? '';
      return Number.parseInt(text.replace(/\D/g, ''), 10);
    };

    for (let round = 0; round < 30; round++) {
      await page.getByRole('button', { name: '配る' }).click();
      await waitForLoaded(page);

      const free = page.getByTestId('fb-freedouble').or(page.getByTestId('fb-freesplit')).first();
      const stand = page.getByRole('button', { name: 'スタンド' });
      const next = page.getByRole('button', { name: '次のラウンド' });
      const action = await firstVisible({ free, stand, next }, TIMEOUT_ACTION);
      if (action === 'free') {
        const before = await chipsOf();
        await free.click();
        await waitForLoaded(page);

        // **「押した直後は動かない」は成り立たない。** 無料ダブルは 1 枚引いて
        // その場で打ち止めになるので、手札が 1 つなら精算まで走ってチップが増える
        // (CI で 3 回とも落ちた)。成り立つのは**減らない**ほう ── 上乗せぶんを
        // ハウスが出す以上、押したことでプレイヤーの持ち分が減ることはない。
        expect(await chipsOf()).toBeGreaterThanOrEqual(before);
        // ハウス持ちのぶんが、自分の賭け金と別建てで表示される。
        await expect(page.getByTestId('fb-free-0').or(page.getByTestId('fb-free-1')).first()).toBeVisible({
          timeout: TIMEOUT_ACTION,
        });
        // 自分の賭け金は倍になっていない (合算表示になっていたらここで落ちる)。
        await expect(page.getByTestId('fb-hand-0')).toContainText('賭け 50');
        return;
      }

      if (action === null) break; // out of chips
      if (action === 'stand') await standOut(page);
      if (action !== 'next' && !(await isVisibleWithin(next, TIMEOUT_ACTION))) break;
      await next.click();
      await waitForLoaded(page);
    }
    test.skip(true, '30 ラウンドで無料操作が出る配りに当たらなかった');
  });

  test('resets from the footer', async ({ page }) => {
    await navigateTo(page, '/freebet');
    await expect(page.getByTestId('fb-bet-line')).toBeVisible({ timeout: TIMEOUT_TRANSITION });

    await page.getByRole('button', { name: /リセット|やり直/ }).click();
    const confirm = page.getByRole('button', { name: /はい|OK|確認/ });
    if (await isVisibleWithin(confirm, TIMEOUT_ACTION)) {
      await confirm.click();
    }
    await waitForLoaded(page);
    await expect(page.getByRole('button', { name: '配る' })).toBeVisible({ timeout: TIMEOUT_TRANSITION });
  });
});
