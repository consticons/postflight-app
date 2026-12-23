import { expect, type Page, test } from '@playwright/test';

/** Where every step stands. */
const places = (page: Page) => page.locator('.map .hit').evaluateAll(boxes => boxes.map(box => `${box.getAttribute('x')} ${box.getAttribute('y')}`).join());

test('a slightly smaller window and a reload leave the map as it is', async ({ page }) => {
  await page.goto('./#/run');
  await expect(page.locator('.map .hit')).toHaveCount(19);
  const before = await places(page), { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: width - 8, height: height - 40 });
  await page.waitForTimeout(500); // a new map would be on its way by now
  expect(await places(page)).toBe(before);
  await page.reload();
  await expect(page.locator('.map .hit')).toHaveCount(19);
  expect(await places(page)).toBe(before);
});

test('a key says what the looks on the map mean', async ({ page }, info) => {
  const key = page.locator('.map .key span'), press = (name: string) => page.getByRole('button', { name, disabled: false }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#/run');
  await expect(key).toHaveText(['original data', 'agent', 'what it wrote']);
  await press('Run the company');
  await press('Open Shipping');
  await press('This looks wrong');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The first wrong step.');
  await expect(key).toHaveText(['cause', 'way back', 'did its job', 'ruled out']);
  await expect(page.locator('.map .waves .cause')).toHaveCount(1);
  // Everything fits into the line.
  const inside = await key.evaluateAll(words => words.every(word => word.getBoundingClientRect().bottom <= word.parentElement!.getBoundingClientRect().bottom + 1));
  expect(inside).toBe(true);
  await page.screenshot({ path: info.outputPath('key.png') });
});

test('the map comes even if another one is asked for late, and only the last of many', async ({ page }) => {
  // Slow hashes: the first screen asks for its picture when the visitor has already gone on.
  await page.addInitScript(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (...all) => { await new Promise(done => setTimeout(done, 5)); return digest(...all); };
  });
  await page.goto('./');
  await page.waitForTimeout(50);
  await page.evaluate(() => { location.hash = '#/run'; });
  await expect(page.locator('.map .hit')).toHaveCount(19);
  for (const hash of ['#/run/support', '#/run', '#/run/support']) await page.evaluate(to => { location.hash = to; }, hash);
  await expect(page.locator('.map .hit')).toHaveCount(18);
});

test('what has just become right is shown once', async ({ page }) => {
  await page.goto('./#/run');
  for (const name of ['Run the company', 'Open Shipping', 'This looks wrong', 'See what gets undone', 'Rewind 12 steps', 'Change it and run again']) {
    await page.getByRole('button', { name, disabled: false }).click();
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 steps wait for you.');
  await expect(page.locator('.map [data-mark=right]')).toHaveCount(10);
  await expect(page.locator('.map .done')).toHaveCount(0);
});
