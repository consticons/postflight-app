import { expect, type Page, test } from '@playwright/test';

const open = async (page: Page, desktop: boolean, output: (name: string) => string) => {
  const problems: string[] = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  return {
    problems,
    press: (name: string) => page.getByRole('button', { name }).click(),
    shot: async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
      expect(await page.locator('.side .body').evaluate(body => body.scrollWidth - body.clientWidth), name).toBeLessThanOrEqual(0);
      await page.screenshot({ path: output(`${name}.png`), fullPage: !desktop });
    },
  };
};

test('the order story, fixed with a check', async ({ page }, info) => {
  const { problems, press, shot } = await open(page, info.project.name === 'desktop', name => info.outputPath(name));
  const title = page.getByRole('heading', { level: 1 }), stopped = page.getByRole('article').filter({ hasText: 'The new check stopped it' });
  await page.goto('./#/run');
  await press('Run the company');
  await press('Open Shipping');
  await press('This looks wrong');
  await press('See what gets undone');
  await press('Rewind 12 steps');
  await expect(page.getByText('Compare the quote with the request and catalogue.')).toBeVisible();
  await expect(page.getByRole('button', { name: info.project.name === 'desktop' ? 'Add it and run again' : 'Change it and run again' })).toBeInViewport({ ratio: 1 });
  await shot('0-fix');
  await press('Add it and run again');
  await expect(title).toHaveText('2 steps wait for you.');
  await expect(page.getByRole('button', { name: 'Approve confirmation' })).toBeInViewport({ ratio: 1 });
  await expect(stopped).toContainText('pieces 12');
  await expect(stopped).toContainText('pieces 120');
  await shot('1-stopped');
  await press('Approve confirmation');
  await expect(title).toHaveText('1 step waits for you.');
  await press('Approve shipping');
  await expect(title).toHaveText('Everything is right again.');
  await expect(page.getByText('11 steps ran again. 1 did not have to, because nothing it read had changed. 7 stayed as they were.')).toBeVisible();
  await expect(stopped).toHaveCount(1);
  await shot('2-done');
  expect(problems).toEqual([]);
});

for (const { step, field, value, way, was, waits } of [
  { step: 'Order', field: 'Pieces', value: '1200', way: 'Change it and run again', was: 'Whatever you read, write pieces 1200.', waits: ['confirmation', 'shipping'] },
  { step: 'Books', field: 'Booked', value: '1', way: 'Add it and run again', was: 'Whatever you read, write booked 1.', waits: [] },
  { step: 'Shipping', field: 'To', value: 'W'.repeat(120), way: 'Add it and run again', was: 'Whatever you read, write to “WWW', waits: ['shipping'] },
]) {
  test(`your own mistake in ${step} is fixed to the end`, async ({ page }, info) => {
    const { problems, press, shot } = await open(page, info.project.name === 'desktop', name => info.outputPath(name));
    const title = page.getByRole('heading', { level: 1 });
    await page.goto('./#/break');
    await press('Run the company');
    await page.getByRole('list', { name: 'Steps you can break' }).getByRole('button', { name: new RegExp(`^${step} `) }).click();
    await page.getByLabel(field, { exact: true }).fill(value);
    await press('Run with this mistake');
    await page.getByRole('button', { name: /^Open / }).click();
    await press('This looks wrong');
    await press('See what gets undone');
    await page.getByRole('button', { name: /^Rewind/ }).click();
    await expect(title).toHaveText('Fix it once.');
    await expect(page.getByText(was)).toBeVisible();
    await shot('1-fix');
    await press(way);
    if (waits.length) await expect(title).toHaveText(/wait/);
    await shot('2-again');
    for (const wait of waits) await press(`Approve ${wait}`);
    await expect(title).toHaveText('Everything is right again.');
    await shot('3-done');
    expect(problems).toEqual([]);
  });
}
