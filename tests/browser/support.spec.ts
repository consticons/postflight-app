import { expect, type Page, test, type TestInfo } from '@playwright/test';

/** Collects every problem of the page, and takes pictures that never scroll sideways. */
const visit = async (page: Page, info: TestInfo) => {
  const problems: string[] = [], desktop = info.project.name === 'desktop';
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  return {
    problems,
    title: page.getByRole('heading', { level: 1 }), status: page.getByRole('status'),
    press: (name: string) => page.getByRole('button', { name }).click(),
    shot: async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
      await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: !desktop });
    },
  };
};

test('choose the support company, and its whole story', async ({ page }, info) => {
  const { problems, title, status, press, shot } = await visit(page, info);
  const chosen = page.getByRole('navigation', { name: 'Choose a company' }).locator('[aria-current]');
  await page.goto('./');
  await page.getByRole('link', { name: 'See an example first' }).click();
  await expect(chosen).toContainText('Orders');
  await expect(status).toHaveText('0 of 19 steps');
  await shot('0-orders');
  await page.getByRole('link', { name: /^Support/ }).click();
  await expect(page).toHaveURL(/#\/run\/support$/);
  await expect(chosen).toContainText('Support');
  await page.reload();
  await expect(chosen, 'a reload keeps the choice').toContainText('Support');
  await expect(status).toHaveText('0 of 18 steps');
  await shot('1-chosen');

  await press('Run the company');
  await expect(status).toHaveText('18 of 18 steps');
  await expect(chosen, 'no switching in the middle of a run').toHaveCount(0);
  await expect(page.getByText('You wrote: “We send you a voucher for 60 euros.”')).toBeVisible();
  await expect(page.locator('.map .title')).toHaveCount(8);
  await expect(page.locator('.map .pills > g:not(.off)')).toHaveCount(18);
  await shot('2-ran');

  await press('Open Reply');
  await shot('3-card');
  await press('This looks wrong');
  await expect(status).toHaveText('13 possible causes');
  await expect(status).toHaveText('7 possible causes');
  await shot('4-search');
  await expect(title).toHaveText('The first wrong step.');
  await expect(status).toHaveText('1 cause');
  await expect(page.getByText('Count from should be “delivery”, not “order”.')).toBeVisible();
  await expect(page.locator('.card mark').first(), 'the place in the policy').toHaveText('delivery');
  await expect(page.getByText('12 of 13 possible causes cleared.')).toBeVisible();
  await expect(page.locator('.map [data-mark=wrong]')).toHaveAttribute('data-step', 'rule');
  await shot('5-cause');

  await press('See what gets undone');
  await expect(page.getByText('Nothing has changed yet.')).toBeVisible();
  await shot('6-preview');
  await press('Rewind 9 steps');
  await expect(title).toHaveText('Fix it once.');
  await shot('7-fix');
  await press('Change it and run again');
  await expect(title).toHaveText('2 steps wait for you.');
  await shot('8-waiting');
  await press('Approve payout');
  await expect(title).toHaveText('1 step waits for you.');
  await press('Approve reply');
  await expect(title).toHaveText('Everything is right again.');
  await expect(page.getByText('8 steps ran again. 1 did not have to, because nothing it read had changed. 9 stayed as they were.')).toBeVisible();
  await expect(page.locator('.map [data-mark=right]')).toHaveCount(9);
  await expect(page.getByRole('list', { name: 'Before and after' })).toContainText('We pay 60 euros back to your card.');
  await shot('9-done');

  await press('Start over');
  await expect(chosen).toContainText('Support');
  await page.getByRole('link', { name: /^Orders/ }).click();
  await expect(status).toHaveText('0 of 19 steps');
  await page.goBack();
  await expect(status).toHaveText('0 of 18 steps');
  expect(problems).toEqual([]);
});

// A number, a yes or no and a word, each in another department.
for (const { row, label, value, end, says, way } of [
  { row: /^Period /, label: 'Days passed', value: '45', end: 'Books', says: 'Days passed should be 26, not 45.', way: 'Change it and run again' },
  { row: /^Clearance /, label: 'Allowed', value: 'no', end: 'Books', says: 'Allowed should be yes, not no.', way: 'Add it and run again' },
  { row: /^Decision /, label: 'Refund', value: 'voucher', end: 'Books', says: 'Refund should be “money”, not “voucher”.', way: 'Add it and run again' },
]) {
  test(`break ${label.toLowerCase()} in the support company, find it and fix it`, async ({ page }, info) => {
    const { problems, title, press, shot } = await visit(page, info);
    await page.goto('./');
    await page.getByRole('link', { name: 'Try it without an account' }).click();
    await page.getByRole('link', { name: /^Support/ }).click();
    await expect(page).toHaveURL(/#\/break\/support$/);
    await press('Run the company');
    await expect(title).toHaveText('Break any step.');
    await expect(page.getByRole('list', { name: 'Steps you can break' }).getByRole('listitem')).toHaveCount(12);
    await expect(page.getByRole('list', { name: 'Steps you cannot break' }).getByRole('listitem')).toHaveCount(6);
    await shot('1-choose');
    await page.getByRole('list', { name: 'Steps you can break' }).getByRole('button', { name: row }).click();
    if (value === 'no') await page.getByLabel(label).selectOption(value);
    else await page.getByLabel(label).fill(value);
    await shot('2-form');
    await press('Run with this mistake');
    await press(`Open ${end}`);
    await press('This looks wrong');
    await expect(page.getByText('This is the step you broke.')).toBeVisible();
    await expect(page.getByText(says)).toBeVisible();
    await shot('3-found');

    // Nothing wrong with a result that does not build on it, and the reason can be read without scrolling.
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('list', { name: 'Not changed' }).getByRole('button', { name: /^Restock/ }).click();
    await press('This looks wrong');
    await expect(title).toHaveText('Nothing wrong here.');
    await expect(page.getByText('Restock does not build on the')).toBeInViewport({ ratio: 1 });
    await shot('4-nothing');

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('list', { name: 'Changed by your mistake' }).getByRole('button', { name: new RegExp(`^${end}`) }).click();
    for (const name of ['This looks wrong', 'See what gets undone']) await press(name);
    await page.getByRole('button', { name: /^Rewind/ }).click();
    await expect(title).toHaveText('Fix it once.');
    await shot('5-fix');
    await press(way);
    await expect(title).toHaveText('2 steps wait for you.');
    await shot('6-waiting');
    await press('Approve payout');
    await expect(title).toHaveText('1 step waits for you.');
    await press('Approve reply');
    await expect(title).toHaveText('Everything is right again.');
    await expect(page.getByRole('list', { name: 'Before and after' })).toContainText('We pay 60 euros back to your card.');
    await shot('7-done');
    expect(problems).toEqual([]);
  });
}
