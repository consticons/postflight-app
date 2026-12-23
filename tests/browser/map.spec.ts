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
