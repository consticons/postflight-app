import { expect, test } from '@playwright/test';

test('the whole order story', async ({ page }, info) => {
  const problems: string[] = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  const desktop = info.project.name === 'desktop', title = page.getByRole('heading', { level: 1 }), status = page.getByRole('status');
  const press = (name: string) => page.getByRole('button', { name }).click();
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: !desktop });
  };

  await page.emulateMedia({ reducedMotion: 'reduce' }); // no fading colours in the pictures
  await page.goto('./#/run');
  await press('Run the company');
  await expect(page.getByText('We ordered 12 boxes. Only 2 arrived.')).toBeVisible();
  await shot('1-ran');

  // On a phone the map is a strip around the result of the complaint, so that the way on is in sight.
  await expect(page.getByRole('button', { name: 'Open Shipping' })).toBeInViewport({ ratio: 1 });
  if (desktop) await page.locator('.map [data-step=email]').click();
  else await page.getByRole('list', { name: 'Steps' }).getByRole('button', { name: /^Email/ }).click();
  await expect(page.getByText('nothing to check it against')).toBeVisible();
  await expect(page.getByRole('button', { name: 'This looks wrong' })).toHaveCount(0);
  await press('Back');
  await page.getByRole('listitem').filter({ hasText: 'Hello, please' }).getByRole('button').click();
  await expect(page.locator('.map .open')).toHaveAttribute('data-step', 'email');
  await press('Back');

  await press('Open Shipping');
  await shot('2-card');
  await press('This looks wrong');
  await expect(status).toHaveText('10 possible causes');
  await expect(status).toHaveText('6 possible causes');
  await shot('3-search');
  await expect(title).toHaveText('The first wrong step.');
  await expect(status).toHaveText('1 cause');
  await expect(page.getByText('Pieces should be 120, not 12.')).toBeVisible();
  await expect(page.locator('.map [data-mark=wrong]')).toHaveAttribute('data-step', 'quote');
  await expect(page.locator('.map [data-line=way]'), 'shipping, picking, order, quote').toHaveCount(3);
  await expect(page.locator('blockquote mark')).toHaveText('12 boxes');
  await shot('4-cause');

  await press('See what gets undone');
  await expect(page.getByText('Nothing has changed yet.')).toBeVisible();
  await shot('5-preview');
  await press('Rewind 12 steps');
  await expect(title).toHaveText('Fix it once.');
  await shot('6-fix');
  await press('Change it and run again');
  await expect(title).toHaveText('2 steps wait for you.');
  await expect(status).toHaveText('10 of 12 steps done');
  await shot('7-waiting');
  await press('Approve confirmation');
  await expect(title).toHaveText('1 step waits for you.');
  await press('Approve shipping');
  await expect(title).toHaveText('Everything is right again.');
  await expect(page.getByText('11 steps ran again. 1 did not have to, because nothing it read had changed. 7 stayed as they were.')).toBeVisible();
  await expect(page.getByText('The wrong confirmation and shipping had already gone out.')).toBeVisible();
  await expect(page.locator('.map [data-mark=right]')).toHaveCount(12);
  await shot('8-done');
  await expect(page.getByRole('link', { name: 'Now break a step yourself' })).toHaveAttribute('href', '#/break');
  if (!desktop) {
    await page.getByRole('button', { name: 'See before and after' }).click();
    await expect(page.getByText('Before', { exact: true }), 'the way to what changed').toBeInViewport();
    await expect(page.getByRole('link', { name: 'Now break a step yourself' })).toBeInViewport({ ratio: 1 });
  }

  await page.getByRole('listitem').getByRole('button', { name: 'Shipping' }).click();
  await expect(page.getByText('Does this look wrong to you?'), 'nothing began anywhere').toHaveCount(0);
  await press('This looks wrong');
  await expect(title).toHaveText('Nothing wrong here.');
  await shot('9-nothing');
  await press('Back');
  await expect(title).toHaveText('Everything is right again.');
  await press('Start over');
  await expect(title).toHaveText('Pick a company.');
  await expect(status).toHaveText('0 of 19 steps');
  expect(problems).toEqual([]);
});

test('a double or triple click never confirms the next panel', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1 });
  const hammer = async (name: string) => {
    const box = (await page.getByRole('button', { name, disabled: false }).boundingBox())!;
    for (const wait of [250, 250, 0]) {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(wait);
    }
  };
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 664 });
  await page.goto('./#/run');
  await page.getByRole('button', { name: 'Run the company' }).click();
  await page.getByRole('button', { name: 'Open Shipping' }).click();
  await page.getByRole('button', { name: 'This looks wrong' }).click();
  await expect(title).toHaveText('The first wrong step.');
  await expect(page.getByRole('button', { name: 'See what gets undone', disabled: false })).toBeVisible();
  await hammer('See what gets undone');
  await expect(title).toHaveText('This would be undone.');
  await expect(page.getByRole('button', { name: 'Rewind 12 steps', disabled: false })).toBeVisible();
  await hammer('Rewind 12 steps');
  await expect(title).toHaveText('Fix it once.');
  await page.getByRole('button', { name: 'Change it and run again' }).click();
  await expect(title).toHaveText('2 steps wait for you.');
});

test('the map fits again after the window changes, and a waiting step leads to its question', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#/run');
  await page.getByRole('button', { name: 'Run the company' }).click();
  await page.getByRole('button', { name: 'Open Shipping' }).click();
  const visible = () => page.locator('.map').evaluate(map => {
    const { left, right, top, bottom } = map.getBoundingClientRect();
    return [...map.querySelectorAll('.pills > g')].map(pill => pill.getBoundingClientRect())
      .filter(box => box.left >= left - 1 && box.right <= right + 1 && box.top >= top - 1 && box.bottom <= bottom + 1).length;
  });
  expect(await visible(), 'only a strip beside the card').toBeLessThan(19);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(visible, 'the whole map').toBe(19);
  await page.setViewportSize({ width: 1090, height: 900 });
  await expect.poll(visible, 'a strip again').toBeLessThan(19);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(visible).toBe(19);

  for (const name of ['This looks wrong', 'See what gets undone', 'Rewind 12 steps', 'Change it and run again']) {
    await page.getByRole('button', { name, disabled: false }).click();
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 steps wait for you.');
  await expect(page.locator('.pick')).toHaveCount(1);
  await page.locator('.map [data-step=shipping]').click();
  await expect(page.getByRole('button', { name: 'Approve shipping' })).toBeInViewport({ ratio: 1 });
  expect(await page.locator('[data-asks=shipping]').evaluate(card => card.getAnimations().length), 'the card lights up').toBe(1);
});

for (const [what, breakIt] of [
  ['no workers', () => { delete (window as Partial<typeof globalThis>).Worker; }],
  ['workers that are not allowed', () => { window.Worker = class { constructor() { throw new Error('not allowed'); } } as unknown as typeof Worker; }],
] as const) {
  test(`the map is drawn in a browser with ${what}`, async ({ page }) => {
    await page.addInitScript(breakIt);
    await page.goto('./#/run');
    await page.getByRole('button', { name: 'Run the company' }).click();
    await expect(page.locator('.map .pills > g:not(.off)')).toHaveCount(19);
  });
}
