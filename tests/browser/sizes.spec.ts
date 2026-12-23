import { expect, type Page, test } from '@playwright/test';

test.beforeEach(({}, info) => { test.skip(info.project.name === 'phone', 'the test sets its own sizes'); });

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, disabled: false }).first().click();
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const [width, height] of [[320, 568], [375, 667], [667, 375], [844, 390]] as const) {
  test(`the way on is in sight at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [path, name] of [['', 'Open Shipping'], ['/support', 'Open Reply']] as const) {
      await page.goto(`./#/run${path}`);
      await press(page, 'Run the company');
      await expect(page.getByRole('button', { name })).toBeVisible();
      await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
      await press(page, name);
      for (const next of ['This looks wrong', 'See what gets undone', /^Rewind/]) {
        const button = page.getByRole('button', { name: next, disabled: false });
        await expect(button).toBeInViewport({ ratio: 1 });
        expect(await button.evaluate(one => { const words = document.createRange(); words.selectNodeContents(one); return words.getClientRects().length; }), 'one line').toBe(1);
        expect(await wide(page)).toBeLessThanOrEqual(0);
        await button.click();
      }
      await expect(title(page)).toHaveText('Fix it once.');
      const fix = page.getByRole('button', { name: 'Change it and run again', disabled: false });
      if (width < 400) await expect(fix).toBeInViewport({ ratio: 1 }); // sideways it would cover what it does
      await fix.click();
      await expect(title(page)).toHaveText('2 steps wait for you.');
      const approve = page.getByRole('button', { name: /^Approve/, disabled: false });
      if (width < 400) await expect(approve.first()).toBeInViewport({ ratio: 1 });
      await approve.first().click();
      await expect(title(page)).toHaveText('1 step waits for you.');
      if (width < 400) await expect(approve.first()).toBeInViewport({ ratio: 1 });
      await approve.first().click();
      await expect(title(page)).toHaveText('Everything is right again.');
      await expect(page.locator('.map .pills > g').first(), 'the map is back').toBeVisible();
    }
  });
}

for (const [width, height, grow] of [[1920, 1080, 1.2], [2560, 1300, 1.6]] as const) {
  test(`everything grows with a screen of ${width} x ${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    const start = (await page.getByRole('link', { name: 'Try it without an account' }).boundingBox())!;
    expect(start.height).toBeCloseTo(52 * grow, 0);
    await page.goto('./#/run');
    await press(page, 'Run the company');
    await press(page, 'Open Shipping');
    await press(page, 'This looks wrong');
    await expect(title(page)).toHaveText('The first wrong step.');
    const side = (await page.getByRole('region', { name: 'Details' }).boundingBox())!, map = (await page.locator('.map').boundingBox())!;
    expect(side.width).toBeCloseTo(400 * grow, 0);
    expect(side.x + side.width).toBeCloseTo(width, 0);
    expect(side.height).toBeCloseTo(map.height, 0);
    await expect(page.getByRole('button', { name: 'See what gets undone' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);
    // A click still meets the right step.
    await press(page, 'Back');
    await page.locator('.map [data-step=quote]').click();
    await expect(page.getByRole('heading', { name: 'What the Quote agent did' })).toBeVisible();
    await page.screenshot({ path: info.outputPath('quote.png') });
  });
}
