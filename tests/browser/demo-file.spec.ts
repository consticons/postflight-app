import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

// `npm run build:demo` makes one file for a laptop without Node or internet. Here it is opened as a file, like with a double click.
test('the demo in one file', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'It is made for a laptop.');
  execFileSync('npm', ['run', 'build:demo'], { shell: process.platform === 'win32' });
  const problems: string[] = [], asked: string[] = [];
  let workers = 0;
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  page.on('request', request => { if (!request.url().startsWith('data:')) asked.push(request.url()); });
  page.on('worker', () => workers++);
  const title = page.getByRole('heading', { level: 1 });
  const press = (name: string) => page.getByRole('button', { name }).click();
  await context.setOffline(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const file = pathToFileURL('dist-demo/Postflight-Demo.html').href;
  await page.goto(file);
  await page.screenshot({ path: info.outputPath('0-start.png') });

  await page.getByRole('link', { name: 'See an example first' }).click();
  await press('Run the company');
  await press('Open Shipping');
  await press('This looks wrong');
  await expect(title).toHaveText('The first wrong step.');
  await expect(page.getByText('Pieces should be 120, not 12.')).toBeVisible();
  await expect(page.locator('.map [data-mark=wrong]')).toHaveAttribute('data-step', 'quote');
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath('1-cause.png') });
  await page.reload();
  await expect(title, 'the file remembers the visit').toHaveText('The first wrong step.');
  await press('See what gets undone');
  await press('Rewind 12 steps');
  await press('Change it and run again');
  await press('Approve confirmation');
  await press('Approve shipping');
  await expect(title).toHaveText('Everything is right again.');
  await page.screenshot({ path: info.outputPath('2-right.png') });

  await page.goto(`${file}#/log`);
  await page.getByRole('button', { name: /example/i }).click();
  await expect(page.locator('.map .pills > g').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('3-log.png') });

  expect(workers, 'the map is found in the background').toBeGreaterThan(0);
  expect(asked.filter(url => !url.startsWith(file)), 'nothing is loaded from anywhere').toEqual([]);
  expect(problems).toEqual([]);
});
