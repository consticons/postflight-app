import { expect, test } from '@playwright/test';

test('from the first screen to a finished run, without an account', async ({ page }, info) => {
  const problems: string[] = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  page.on('response', response => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rewindyour agent.');
  await expect(page.getByText(/sign in|create account/i), 'no sign-in without Supabase').toHaveCount(0);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('start.png') });

  await page.getByRole('link', { name: 'Try it without an account' }).click();
  await expect(page).toHaveURL(/#\/break$/);
  await page.screenshot({ path: info.outputPath('before.png') });
  await page.getByRole('button', { name: 'Run the company' }).click();
  await expect(page.getByRole('status')).toHaveText('19 of 19 steps');
  await expect(page.getByRole('listitem')).toHaveCount(19);
  await expect(page.getByRole('listitem').filter({ hasText: 'Quote agent' })).toContainText('pieces 120');
  await expect(page.getByRole('button', { name: 'Start over' })).toBeFocused();
  await expect(page.locator('.map .title')).toHaveCount(8);
  await expect(page.locator('.map .pills > g:not(.off)')).toHaveCount(19);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('run.png') });

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Break any step.');
  await expect(page.getByRole('status')).toHaveText('19 of 19 steps');
  expect(problems).toEqual([]);
});
