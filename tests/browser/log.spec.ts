import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

const open = async (page: Page, desktop: boolean, output: (name: string) => string) => {
  const problems: string[] = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  return {
    problems, title: page.getByRole('heading', { level: 1 }), status: page.getByRole('status').first(),
    press: (name: string) => page.getByRole('button', { name, exact: true }).click(),
    shot: async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
      expect(await page.locator('.side .body').evaluate(body => body.scrollWidth - body.clientWidth), name).toBeLessThanOrEqual(0);
      await page.screenshot({ path: output(`${name}.png`), fullPage: !desktop });
    },
  };
};

/** Changes what the browser saved, the way somebody would who wants to hide something. */
const tamper = (page: Page, id: string, from: string, to: string) => page.evaluate(([id, from, to]) => new Promise<boolean>((resolve, reject) => {
  const request = indexedDB.open('postflight');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const work = request.result.transaction('saved', 'readwrite'), table = work.objectStore('saved'), read = table.get(id!);
    let found = false;
    read.onsuccess = () => {
      found = read.result.includes(from);
      table.put(read.result.replace(from, to), id);
    };
    work.oncomplete = () => { request.result.close(); resolve(found); };
  };
}), [id, from, to]);

test('a reload keeps everything, the log can be read and checked, and start over begins again', async ({ page }, info) => {
  const desktop = info.project.name === 'desktop';
  const { problems, title, status, press, shot } = await open(page, desktop, name => info.outputPath(name));
  await page.goto('./#/run');
  await expect(page.getByRole('button', { name: 'Log' })).toHaveCount(0);
  await press('Run the company');
  await press('Open Shipping');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'What the Route agent did' })).toBeVisible();
  await press('This looks wrong');
  await expect(title).toHaveText('The first wrong step.');
  await page.reload();
  await expect(title).toHaveText('The first wrong step.');
  await expect(page.getByText('Pieces should be 120, not 12.')).toBeVisible();
  await expect(page.locator('.map [data-mark=wrong]')).toHaveAttribute('data-step', 'quote');
  await press('See what gets undone');
  await page.reload();
  await expect(page.getByText('Nothing has changed yet.')).toBeVisible();
  await press('Rewind 12 steps');
  await page.reload();
  await press('Add it and run again');
  await expect(title).toHaveText('2 steps wait for you.');
  await shot('0-with-log-button');
  await page.reload();
  await press('Approve confirmation');
  await expect(title).toHaveText('1 step waits for you.');
  await page.reload();

  await press('Log');
  await expect(title).toHaveText('The log.');
  await expect(status).toHaveText(/^\d+ entries$/);
  await expect(page.getByRole('list', { name: 'First run' }).getByRole('listitem')).toHaveCount(19);
  await shot('1-log');
  const quote = page.getByRole('listitem').filter({ hasText: 'Quote, stopped' });
  await quote.locator('summary').click();
  await expect(quote.getByText('Read the request')).toBeVisible();
  await expect(quote.getByText('nobody read it')).toBeVisible();
  await quote.scrollIntoViewIfNeeded();
  await shot('2-entry');
  await press('Check that nothing was changed');
  await expect(page.getByText('Nothing was changed.')).toBeVisible();
  await expect(quote.getByText('nobody read it'), 'the open entry stays open').toBeVisible();
  await page.locator('.side .body').evaluate(body => { body.scrollTop = 0; });
  await shot('3-checked');
  await page.reload();
  await expect(title).toHaveText('The log.');
  await press('Back');
  await expect(title).toHaveText('1 step waits for you.');
  await press('Approve shipping');
  await expect(title).toHaveText('Everything is right again.');
  await page.reload();
  await expect(title).toHaveText('Everything is right again.');
  await expect(page.locator('.map [data-mark=right]')).toHaveCount(12);
  await expect(page.getByText('11 steps ran again. 1 did not have to, because nothing it read had changed. 7 were never touched.')).toBeVisible();
  await shot('4-done-after-reload');

  await press('Start over');
  await expect(status).toHaveText('0 of 19 steps');
  await page.reload();
  await expect(title).toHaveText('Pick a company.');
  await expect(status).toHaveText('0 of 19 steps');
  expect(problems).toEqual([]);
});

test('your own mistake survives a reload, apart from the guided story', async ({ page }, info) => {
  const { problems, title, press } = await open(page, info.project.name === 'desktop', name => info.outputPath(name));
  await page.goto('./#/break');
  await press('Run the company');
  await page.getByRole('list', { name: 'Steps you can break' }).getByRole('button', { name: /^Order / }).click();
  await page.getByLabel('Pieces').fill('1200');
  await press('Run with this mistake');
  await expect(title).toHaveText('Something is wrong now.');
  await page.goto('./#/run');
  await expect(title).toHaveText('Pick a company.');
  await page.goto('./#/break');
  await page.reload();
  await expect(page.getByText('You changed the order')).toBeVisible();
  await press('Open Shipping');
  await press('This looks wrong');
  await expect(page.getByText('This is the step you broke.')).toBeVisible();
  await page.reload();
  await press('See what gets undone');
  await press('Rewind 10 steps');
  await page.reload();
  await expect(page.getByText('Whatever you read, write pieces 1200.')).toBeVisible();
  expect(problems).toEqual([]);
});

test('a reload in the middle of something goes back to before it', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1 });
  await page.goto('./#/run');
  await page.getByRole('button', { name: 'Run the company' }).click();
  await page.getByRole('button', { name: 'Open Shipping' }).click();
  await page.getByRole('button', { name: 'This looks wrong' }).click();
  await expect(title).toHaveText('So it walks back.');
  await page.reload();
  await page.getByRole('button', { name: 'This looks wrong' }).click();
  await expect(title).toHaveText('The first wrong step.');
});

test('a change to the saved log is noticed, and a broken save starts a new run', async ({ page }, info) => {
  const { problems, title, status, press, shot } = await open(page, info.project.name === 'desktop', name => info.outputPath(name));
  await page.goto('./#/run');
  await press('Run the company');
  await expect(title).toHaveText('The customer complains.');
  await expect(status).toHaveText('19 of 19 steps');
  await expect(page.getByRole('button', { name: 'Open Shipping' })).toBeVisible();
  expect(await tamper(page, 'run', '"pieces":12,', '"pieces":999,')).toBe(true);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Somebody changed the saved log.');
  await shot('1-notice');
  await press('Log');
  await press('Check that nothing was changed');
  await expect(page.getByText('Something was changed.')).toBeVisible();
  await expect(page.getByText('Entry 8: Its result is not the recorded one.')).toBeVisible();
  await expect(page.locator('.entries .wrong')).toHaveCount(1);
  await press('Show entry 8');
  await expect(page.locator('.entries .wrong summary')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.entries .wrong summary')).toBeFocused();
  await shot('2-changed');
  await page.reload();
  await expect(page.getByRole('alert'), 'also with the log open').toContainText('Somebody changed the saved log.');

  expect(await tamper(page, 'run', '"head"', '"tail"')).toBe(true);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('could not be opened again');
  await shot('3-new');
  await press('Run the company');
  await press('Open Shipping');
  for (const name of ['This looks wrong', 'See what gets undone', 'Rewind 12 steps', 'Change it and run again']) await press(name);
  await expect(title).toHaveText('2 steps wait for you.');
  await page.waitForTimeout(200);
  expect(await tamper(page, 'run', '"drafts":[["confirmation",{"text":"We confirm 120', '"drafts":[["confirmation",{"text":"We confirm 999')).toBe(true);
  await page.reload();
  await expect(page.getByRole('alert'), 'a changed draft can never be approved').toContainText('could not be opened again');
  await press('Run the company');
  await expect(status).toHaveText('19 of 19 steps');
  expect(problems).toEqual([]);
});

test('your own log stays after a reload, until you load another', async ({ page }, info) => {
  const { problems, title, status, press, shot } = await open(page, info.project.name === 'desktop', name => info.outputPath(name));
  await page.goto('./#/log');
  await page.locator('input[type=file]').setInputFiles({ name: 'my.jsonl', mimeType: 'text/plain', buffer: Buffer.from(readFileSync('kern/example-log.jsonl', 'utf8')) });
  await expect(status).toHaveText('19 steps');
  await page.reload();
  await expect(status).toHaveText('19 steps');
  await page.locator('.map [data-step=shipping]').click();
  await press('This looks wrong');
  await page.getByRole('list', { name: 'Possible causes' }).getByRole('button', { name: /^Quote/ }).click();
  await page.reload();
  await expect(page.getByText('What the Quote agent did')).toBeVisible();
  await shot('1-kept');
  await press('Back');
  await expect(status).toHaveText('10 possible causes');
  await press('Load another');
  await page.reload();
  await expect(title).toHaveText('Load yourown log.');
  expect(problems).toEqual([]);
});

test('a browser that cannot save still runs everything, and says so', async ({ page }, info) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { get() { throw new Error('not allowed'); } }); });
  const { problems, title, press, shot } = await open(page, info.project.name === 'desktop', name => info.outputPath(name));
  await page.goto('./#/run');
  await press('Run the company');
  await press('Open Shipping');
  await press('This looks wrong');
  await expect(title).toHaveText('The first wrong step.');
  await expect(page.getByText('This browser cannot save')).toBeVisible();
  await shot('no-saving');
  expect(problems).toEqual([]);
});

test('a browser that never answers does not keep the screen empty', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => ({}) as IDBOpenDBRequest; });
  await page.goto('./#/run');
  await expect(page.getByRole('button', { name: 'Run the company' })).toBeVisible();
  await expect(page.getByText('This browser cannot save')).toBeVisible();
});

test('each company keeps its own visit', async ({ page }) => {
  const status = page.getByRole('status');
  await page.goto('./#/run/support');
  await page.getByRole('button', { name: 'Run the company' }).click();
  await expect(page.getByRole('button', { name: 'Open Reply' })).toBeVisible();
  await page.goto('./#/run');
  await expect(status).toHaveText('0 of 19 steps');
  await page.goto('./#/run/support');
  await expect(status).toHaveText('18 of 18 steps');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open Reply' })).toBeVisible();
});
