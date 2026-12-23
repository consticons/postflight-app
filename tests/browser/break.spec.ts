import { expect, type Page, test } from '@playwright/test';

const watch = (page: Page) => {
  const problems: string[] = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  return problems;
};

test('break a step yourself, and it is found', async ({ page }, info) => {
  const problems = watch(page), desktop = info.project.name === 'desktop';
  const title = page.getByRole('heading', { level: 1 }), status = page.getByRole('status');
  const press = (name: string) => page.getByRole('button', { name }).click();
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: !desktop });
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.getByRole('link', { name: 'Try it without an account' }).click();
  await expect(page.locator('.map .pills > g.off'), 'who works here, before anything ran').toHaveCount(19);
  await shot('1-ready');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  await expect(page.getByRole('list', { name: 'Steps you can break' }).getByRole('listitem')).toHaveCount(14);
  await expect(page.getByRole('list', { name: 'Steps you cannot break' }).getByRole('listitem')).toHaveCount(5);
  await shot('2-choose');

  if (!desktop) await expect(page.getByText('Tap any agent on the map'), 'what to do stands above the map').toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: /^Catalogue/ }).click();
  await expect(page.getByText('nothing to check it against')).toBeVisible();
  await expect(page.getByRole('button', { name: /mistake|wrong/ })).toHaveCount(0);
  await press('Back');

  if (desktop) await page.locator('.map [data-step=order]').click();
  else await page.getByRole('button', { name: /^Order Order agent/ }).click();
  await shot('3-form');
  await press('Run with this mistake');
  await expect(page.getByText('Change something first.')).toBeVisible();
  await page.getByLabel('Pieces').fill('');
  await press('Run with this mistake');
  await expect(page.getByText('Pieces needs a number')).toBeVisible();
  await shot('4-problem');
  await page.getByLabel('Pieces').fill('1200');
  await press('Back');
  if (desktop) await page.locator('.map [data-step=quote]').click();
  else await page.getByRole('button', { name: /^Quote / }).click();
  await expect(page.getByLabel('Pieces'), 'every step has its own').toHaveValue('120');
  await press('Back');
  if (desktop) await page.locator('.map [data-step=order]').click();
  else await page.getByRole('button', { name: /^Order Order agent/ }).click();
  await expect(page.getByLabel('Pieces'), 'a look at another step keeps what was typed').toHaveValue('1200');
  await page.getByLabel('Pieces').press('Enter');

  await expect(title).toHaveText('Something is wrong now.');
  await expect(page.getByText('You changed the order')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Changed by your mistake' }).getByRole('button').first()).toContainText('pieces 1200');
  await expect(page.getByRole('list', { name: 'Not changed' }).getByRole('button', { name: /^Quote / })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Shipping' }), 'no scrolling to the way on').toBeInViewport({ ratio: 1 });
  await shot('5-broken');
  await press('Open Shipping');
  await press('This looks wrong');
  await expect(title).toHaveText('The first wrong step.');
  await expect(status).toHaveText('1 cause');
  await expect(page.getByText('This is the step you broke.')).toBeVisible();
  await expect(page.getByText('Pieces should be 120, not 1200.')).toBeVisible();
  if (desktop) await expect(page.locator('.map [data-mark=wrong]')).toHaveAttribute('data-step', 'order');
  await shot('6-found');
  await press('See what gets undone');
  await expect(page.getByText('Nothing has changed yet.')).toBeVisible();
  await shot('7-preview');

  await press('Start over');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  expect(problems).toEqual([]);
});

test('two wrong fields in one step are both named', async ({ page }, info) => {
  const problems = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#/break');
  await page.getByRole('button', { name: 'Run the company' }).click();
  await page.getByRole('button', { name: /^Quote Quote agent/ }).click();
  await page.getByLabel('Pieces').fill('7');
  await page.getByLabel('Total').fill('5');
  await page.getByRole('button', { name: 'Run with this mistake' }).click();
  await page.getByRole('button', { name: 'Open Report' }).click();
  await page.getByRole('button', { name: 'This looks wrong' }).click();
  await expect(page.getByText('Pieces should be 120, not 7.')).toBeVisible();
  await expect(page.getByText('Total should be 480, not 5.')).toBeVisible();
  await page.screenshot({ path: info.outputPath('two-fields.png'), fullPage: true });
  expect(problems).toEqual([]);
});

// Yes and no, and a sentence, are the two other kinds of input.
for (const { row, label, change, end, says } of [
  { row: /^Credit /, label: 'Approved', change: 'no', end: 'Shipping', says: 'Approved should be yes, not no.' },
  { row: /^Confirmation /, label: 'Text', change: 'We confirm 7 pieces.', end: 'Confirmation', says: 'Text should be “We confirm 120 pieces.”, not “We confirm 7 pieces.”.' },
]) {
  test(`break ${label.toLowerCase()} and find it`, async ({ page }, info) => {
    const problems = watch(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./#/break');
    await page.getByRole('button', { name: 'Run the company' }).click();
    await page.getByRole('list', { name: 'Steps you can break' }).getByRole('button', { name: row }).click();
    const input = page.getByRole(change === 'no' ? 'combobox' : 'textbox', { name: label });
    if (change === 'no') await input.selectOption(change);
    else await input.fill(change);
    if (change === 'no') expect(await input.locator('option').evaluateAll(all => all.map(one => (one as HTMLOptionElement).value))).toEqual(['true', 'false']);
    await page.screenshot({ path: info.outputPath('form.png') });
    await page.getByRole('button', { name: 'Run with this mistake' }).click();
    await page.getByRole('button', { name: `Open ${end}` }).click();
    await page.getByRole('button', { name: 'This looks wrong' }).click();
    await expect(page.getByText(says)).toBeVisible();
    await page.screenshot({ path: info.outputPath('found.png'), fullPage: true });

    // A result that does not build on the change is honestly fine.
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('list', { name: 'Not changed' }).getByRole('button', { name: /^Newsletter/ }).click();
    await page.getByRole('button', { name: 'This looks wrong' }).click();
    await expect(page.getByText('Newsletter does not build on the')).toBeVisible();
    expect(problems).toEqual([]);
  });
}

test('a word that never ends stays inside its card', async ({ page }, info) => {
  const press = (name: string) => page.getByRole('button', { name }).click();
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: info.project.name !== 'desktop' });
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#/break');
  await press('Run the company');
  await page.getByRole('list', { name: 'Steps you can break' }).getByRole('button', { name: /^Shipping/ }).click();
  await page.getByLabel('To', { exact: true }).fill('W'.repeat(120));
  await press('Run with this mistake');
  await press('Open Shipping');
  await press('This looks wrong');
  await expect(page.locator('.should')).toBeVisible();
  const outside = () => page.locator('.side .body').evaluate(body => body.scrollWidth - body.clientWidth);
  expect(await outside()).toBeLessThanOrEqual(0);
  await shot('long');
  await press('See what gets undone');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This would be undone.');
  expect(await outside()).toBeLessThanOrEqual(0);
  await shot('preview');
});
