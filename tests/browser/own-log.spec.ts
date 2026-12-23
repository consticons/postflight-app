import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

const example = readFileSync('kern/example-log.jsonl', 'utf8');
const lines = example.trimEnd().split('\n');
const give = (page: Page, text: string) =>
  page.locator('input[type=file]').setInputFiles({ name: 'my.jsonl', mimeType: 'text/plain', buffer: Buffer.from(text) });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no fading colours in the pictures
});

test('load a log, open a step, see what a result builds on', async ({ page }, info) => {
  const problems: string[] = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  const desktop = info.project.name === 'desktop', title = page.getByRole('heading', { level: 1 }), status = page.getByRole('status');
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: !desktop });
  };

  await page.goto('./');
  await shot('0-start');
  await page.getByRole('link', { name: 'Load your own log' }).click();
  await expect(title).toHaveText('Load yourown log.');
  await shot('1-load');
  await page.getByRole('button', { name: 'Open the example' }).click();
  await expect(status).toHaveText('19 steps');
  await expect(title).toBeFocused();
  await expect(page.getByText('The hashes fit.')).toBeVisible();
  await expect(page.getByText('It cannot run them again')).toBeVisible();
  await shot('2-loaded');

  await page.getByRole('list', { name: 'Steps' }).getByRole('button', { name: /^Catalogue/ }).click();
  await expect(page.getByText('nothing to check it against')).toBeVisible();
  await expect(page.getByRole('button', { name: 'This looks wrong' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();

  await page.locator('.map [data-step=shipping]').click();
  await expect(page.getByText('Already left the company: Shipping.')).toBeVisible();
  await shot('3-step');
  await page.getByRole('button', { name: 'This looks wrong' }).click();
  await expect(title).toHaveText('Not sure which one.');
  await expect(status).toHaveText('10 possible causes');
  await expect(page.getByText('9 other steps cannot be the cause.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Possible causes' }).getByText('not sure')).toHaveCount(10);
  await expect(page.locator('.map [data-mark=unsure]')).toHaveCount(10);
  await shot('4-causes');
  await page.getByRole('list', { name: 'Possible causes' }).getByRole('button', { name: /^Quote/ }).click();
  await expect(page.getByText('What the Quote agent did')).toBeVisible();
  await expect(page.getByRole('button', { name: /run|rewind/i }), 'nothing to replay').toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(status).toHaveText('19 steps');

  await page.getByRole('button', { name: 'Load another' }).click();
  await expect(title).toHaveText('Load yourown log.');
  await expect(title).toBeFocused();
  expect(problems).toEqual([]);
});

test('a changed log, a log without hashes, and files that cannot be read', async ({ page }, info) => {
  await page.goto('./#/log');
  await give(page, 'hello');
  await expect(page.getByRole('alert')).toHaveText('Line 1 is not valid JSON.');
  await page.screenshot({ path: info.outputPath('refused.png') });
  await give(page, '');
  await expect(page.getByRole('alert')).toHaveText('This file is empty.');
  await give(page, 'x'.repeat(5_000_001));
  await expect(page.getByRole('alert')).toContainText('too large');

  await give(page, example.replace('"pieces":12', '"pieces":120'));
  await expect(page.getByText('The hashes do not fit.')).toBeVisible();
  await expect(page.getByText(/^Line \d+: Its result is not the recorded one\.$/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('changed.png') });

  await page.getByRole('button', { name: 'Load another' }).click();
  await give(page, lines.map(line => {
    const { hash: _, prev: __, ...entry } = JSON.parse(line);
    return JSON.stringify(entry);
  }).join('\n'));
  await expect(page.getByText('Nobody can tell if it was changed.')).toBeVisible();
});

test('a long log with long names and texts stays usable', async ({ page }, info) => {
  const long = (n: number) => Array.from({ length: n }, (_, seq) => JSON.stringify({
    seq, type: 'step', step: seq % 3 ? `summarise_customer_conversation_${seq}` : 'plan', agent: 'research-agent-with-a-long-name', branch: 'main',
    reads: seq ? [{ step: (seq - 1) % 3 ? `summarise_customer_conversation_${seq - 1}` : 'plan', seq: seq - 1 }] : [], external: false,
    result: { text: 'A long answer. '.repeat(200), nested: { list: [1, 2, { deep: true }] }, url: 'x'.repeat(300) },
  })).join('\n');
  await page.goto('./#/log');
  for (const n of [12, 500]) {
    await give(page, long(n));
    await expect(page.getByRole('status')).toHaveText(`${n} steps`);
    if (n === 500) await expect(page.getByText('This log has 500 steps, too many for one map.')).toBeVisible();
    else await expect(page.locator('.map .pills > g')).toHaveCount(n);
    await page.screenshot({ path: info.outputPath(`long-${n}.png`) });
    await page.getByRole('list', { name: 'Steps' }).getByRole('button').nth(4).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`long-${n}-card.png`) });
    await page.getByRole('button', { name: 'Show all' }).first().click();
    await expect(page.getByText('"deep":true').first()).toBeVisible();
    await page.getByRole('button', { name: 'Load another' }).click();
  }
});

test('of a large log the map shows what the open step builds on', async ({ page }, info) => {
  const problems: string[] = [], desktop = info.project.name === 'desktop';
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));
  // Ten cases of twenty steps. The last step of a case reads its summary, the summary reads all notes, every note reads the request.
  const name = (at: number) => (at % 20 === 0 ? 'request' : at % 20 < 6 ? 'note' : at % 20 === 6 ? 'summary' : 'check') + `_${at}`;
  const reads = (at: number) => { const first = at - at % 20, n = at % 20; return n === 0 ? [] : n < 6 ? [first] : n === 6 ? [1, 2, 3, 4, 5].map(k => first + k) : [at - 1]; };
  await page.goto('./#/log');
  await give(page, Array.from({ length: 200 }, (_, seq) => JSON.stringify({
    seq, type: 'step', step: name(seq), agent: `${name(seq).split('_')[0]} agent`, branch: 'main', external: false, result: { value: seq },
    reads: reads(seq).map(at => ({ step: name(at), seq: at })),
  })).join('\n'));
  await expect(page.getByRole('status')).toHaveText('200 steps');
  await expect(page.getByText('too many for one map')).toBeVisible();
  const pills = page.locator('.map .pills > g');
  await page.getByRole('button', { name: /^Summary_26/ }).click();
  await expect(pills).toHaveCount(7);
  await expect(page.getByText('The map shows only Summary_26 and what it builds on.')).toBeVisible();
  await page.screenshot({ path: info.outputPath('1-part.png') });
  await page.getByRole('button', { name: 'This looks wrong' }).click();
  await expect(page.getByRole('status')).toHaveText('7 possible causes');
  await expect(pills).toHaveCount(7);
  await expect(page.getByText('The map shows only Summary_26 and what it builds on.')).toBeVisible();
  if (desktop) await expect(page.getByText('The map shows only Summary_26')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('2-causes.png') });
  if (desktop) await page.locator('.map [data-step=note_23]').click();
  else await page.getByRole('button', { name: /^Note_23/ }).click();
  await expect(page.getByText('What the note agent did')).toBeVisible();
  await expect(pills, 'the map stays while somebody looks at the causes').toHaveCount(7);
  await page.reload();
  await expect(pills).toHaveCount(7);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('too many for one map')).toBeVisible();
  await page.getByRole('button', { name: /^Check_199/ }).click();
  await expect(pills).toHaveCount(20);
  await page.screenshot({ path: info.outputPath('3-deep.png') });
  expect(problems).toEqual([]);
});

test('long names stay inside the map', async ({ page }) => {
  const steps = ['customer_request', 'research_competitors', 'write_final_report'];
  await page.goto('./#/log');
  await give(page, steps.map((step, seq) => JSON.stringify({
    seq, type: 'step', step, agent: 'Agent', branch: 'main', external: false, result: seq ? { userID: seq } : '',
    reads: seq ? [{ step: steps[seq - 1], seq: seq - 1 }] : [],
  })).join('\n'));
  await expect(page.getByRole('status')).toHaveText('3 steps');
  await expect(page.locator('.map .pills > g')).toHaveCount(3);
  const outside = await page.locator('.map').evaluate(map => {
    const { left, right } = map.getBoundingClientRect();
    return [...map.querySelectorAll('.pills text')].map(text => text.getBoundingClientRect()).filter(box => box.left < left || box.right > right).length;
  });
  expect(outside).toBe(0);
  await expect(page.getByRole('listitem').first()).toContainText('empty');
  await expect(page.getByRole('listitem').last()).toContainText('user id 2');
});

test('a dropped file is read', async ({ page }, info) => {
  await page.goto('./#/log');
  const data = await page.evaluateHandle(text => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([text], 'my.jsonl'));
    return transfer;
  }, example);
  await page.dispatchEvent('.drop', 'drop', { dataTransfer: data });
  await expect(page.getByRole('status')).toHaveText('19 steps');

  // A file that is no log, dropped on the open one.
  const wrong = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['not a log'], 'notes.txt'));
    return transfer;
  });
  await page.getByRole('listitem').last().scrollIntoViewIfNeeded();
  await page.dispatchEvent('.own-log', 'drop', { dataTransfer: wrong });
  await expect(page.getByRole('alert')).toContainText('This log stays open.');
  await expect(page.getByRole('alert')).toBeInViewport();
  await expect(page.getByRole('status')).toHaveText('19 steps');
  await page.screenshot({ path: info.outputPath('still-open.png') });
});
