import { expect, type Page, test } from '@playwright/test';
import { type Choice, companies } from '../../src/companies/index.ts';
import { type Answer, CONNECTED, fakeAgents } from './connected.ts';

/** A made-up model that follows its instruction. */
const follow = async (call: any): Promise<Answer> => {
  const { steps } = (companies.find(({ name }) => name === call.company) as Choice).make({ mistake: !!call.mistaken });
  return { body: { answer: await steps.find(({ id }) => id === call.step)!.run(call.inputs) } };
};

const watch = (page: Page, expected: RegExp[] = []) => {
  const problems: string[] = [];
  const note = (text: string) => { if (!expected.some(one => one.test(text))) problems.push(text); };
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) note(message.text()); });
  page.on('pageerror', error => note(error.message));
  return problems;
};
const press = (page: Page, name: string) => page.getByRole('button', { name }).click();
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const shot = async (page: Page, desktop: boolean, path: string) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  expect(await page.locator('.side .body').evaluate(body => body.scrollWidth - body.clientWidth), path).toBeLessThanOrEqual(0);
  await page.screenshot({ path, fullPage: !desktop });
};

test('real agents: the order story, stopped by a limit and by the check, and led to the end', async ({ page }, info) => {
  const desktop = info.project.name === 'desktop', problems = watch(page, [/429/, /failed: You have used/, /stopped quote twice/]);
  let quote: 'follow' | 'wrong' = 'follow', limit = false;
  await fakeAgents(page, async call => {
    if (limit && call.step === 'credit') return { status: 429, body: { error: 'visitor' } };
    if (quote === 'wrong' && call.step === 'quote') return { body: { answer: { item: 'M8 bracket', pieces: 7, unitPrice: 4, total: 28 } } };
    return follow(call);
  });
  await page.goto(`${CONNECTED}#/run`);
  await expect(page.getByText('Agents in this demo follow fixed rules.')).toBeVisible();
  await page.getByRole('link', { name: 'Real AI agents' }).click();
  await expect(page).toHaveURL(/#\/run\/ai$/);
  await expect(page.getByText('The agents in this run are a real AI model.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Support/ })).toHaveAttribute('href', '#/run/support/ai');
  await shot(page, desktop, info.outputPath('0-choose.png'));
  await press(page, 'Run the company');
  await expect(page.locator('.net')).toBeVisible();
  await expect(page.getByText('Only 2 arrived.')).toBeVisible();
  await press(page, 'Open Shipping');
  await press(page, 'This looks wrong');
  await press(page, 'See what goes back');
  await press(page, 'Rewind 12 steps');
  quote = 'wrong';
  await press(page, 'Add it and run again');
  await expect(title(page)).toHaveText('One step did not work.');
  await expect(page.getByText('The check stopped the Quote agent twice')).toBeVisible();
  await expect(page.getByText('pieces 7')).toHaveCount(2);
  await shot(page, desktop, info.outputPath('1-twice.png'));
  await press(page, 'Try again');
  await expect(title(page)).toHaveText('One step did not work.');
  limit = true;
  await press(page, 'Use the fixed rule for this step');
  await expect(page.getByText('The Finance agent did not finish')).toBeVisible();
  await expect(page.getByText('You have used all your AI calls for today.')).toBeVisible();
  await shot(page, desktop, info.outputPath('2-limit.png'));
  await page.reload();
  await expect(page.getByText('You have used all your AI calls for today.')).toBeVisible();
  await press(page, 'Use fixed rules for the rest');
  await expect(title(page)).toHaveText('2 steps wait for you.');
  await press(page, 'Approve confirmation');
  await press(page, 'Approve shipping');
  await expect(title(page)).toHaveText('Everything is right again.');
  await expect(page.getByText('The fixed rule did the work for quote,')).toBeVisible();
  await expect(page.getByText('12 steps ran again, 0 reused, 0 waiting. 7 steps never touched.')).toBeVisible();
  await shot(page, desktop, info.outputPath('3-done.png'));
  expect(problems).toEqual([]);
});

test('a sentence the model finds wrong shows its reason, and a mistake of your own is found', async ({ page }, info) => {
  const problems = watch(page);
  await fakeAgents(page, call => (call.task === 'check'
    ? { body: { answer: { ok: false, field: 'text', found: call.result.text, why: 'The settlement says card, not voucher.' } } } : follow(call)));
  await page.goto(`${CONNECTED}#/break/support/ai`);
  await press(page, 'Run the company');
  await expect(page.getByText('Nobody has checked these results yet.')).toBeVisible();
  await page.getByRole('list', { name: 'Steps you can break' }).getByRole('button', { name: /^Reply / }).click();
  await page.getByRole('textbox').fill('We send you a voucher.');
  await press(page, 'Run with this mistake');
  await press(page, 'Open Reply');
  await press(page, 'This looks wrong');
  await expect(page.getByText('The settlement says card, not voucher.')).toBeVisible();
  await expect(page.getByText('This is the step you broke.')).toBeVisible();
  await shot(page, info.project.name === 'desktop', info.outputPath('1-reason.png'));
  expect(problems).toEqual([]);
});

test('a draft that does not match says so before it goes out, and what nobody could check is not called right', async ({ page }, info) => {
  const desktop = info.project.name === 'desktop', problems = watch(page);
  let text = 'We confirm 12 pieces.', verdict: Record<string, unknown> = { ok: false, field: 'text', found: '', why: 'The order says 120 pieces, not 12.' };
  await fakeAgents(page, call => (call.task === 'check' ? { body: { answer: verdict as never } }
    : call.step === 'confirmation' ? { body: { answer: { text } } } : follow(call)));
  await page.goto(`${CONNECTED}#/run/ai`);
  await press(page, 'Run the company');
  await press(page, 'Open Shipping');
  await press(page, 'This looks wrong');
  await press(page, 'See what goes back');
  await press(page, 'Rewind 12 steps');
  await press(page, 'Change it and run again');
  const card = page.getByRole('article').filter({ hasText: 'Would go out now' }).filter({ hasText: 'We confirm' });
  await expect(card).toContainText('The order says 120 pieces, not 12.');
  await shot(page, desktop, info.outputPath('1-draft.png'));
  text = 'Dear customer, 120 pieces are on their way.';
  verdict = { why: 'I cannot tell.' };
  await press(page, 'Write it again');
  await expect(page.getByText('not sure').first()).toBeVisible();
  await press(page, 'Approve confirmation anyway');
  await press(page, 'Approve shipping');
  await expect(title(page)).toHaveText('Not everything is checked yet.');
  await expect(page.getByText('Nobody could check the confirmation')).toBeInViewport({ ratio: 1 });
  await shot(page, desktop, info.outputPath('2-unsure.png'));
  verdict = { ok: true, why: '' };
  await press(page, 'Check again');
  await expect(title(page)).toHaveText('Everything is right again.');
  expect(problems).toEqual([]);
});

test('nobody complains if the AI does not make the mistake', async ({ page }, info) => {
  const problems = watch(page);
  await fakeAgents(page, call => follow({ ...call, mistaken: false }));
  await page.goto(`${CONNECTED}#/run/ai`);
  await press(page, 'Run the company');
  await expect(page.getByText('Nobody complained.')).toBeInViewport({ ratio: 1 });
  await shot(page, info.project.name === 'desktop', info.outputPath('1-right.png'));
  await page.getByRole('link', { name: 'Break a step yourself' }).click();
  await expect(page).toHaveURL(/#\/break\/ai$/);
  expect(problems).toEqual([]);
});

test('without a key the app stays on fixed rules, also for an old link', async ({ page }) => {
  const problems = watch(page, [/503/, /not switched on/]);
  await fakeAgents(page, () => ({ status: 503, body: { error: 'off' } }), false);
  await page.goto(`${CONNECTED}#/run`);
  await expect(page.getByRole('button', { name: 'Run the company' })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole('link', { name: 'Real AI agents' })).toHaveCount(0);
  await page.goto(`${CONNECTED}#/run/ai`);
  await press(page, 'Run the company');
  await expect(page.getByRole('alert')).toHaveText('The real AI agents are not switched on. The company still runs on fixed rules.');
  await page.getByRole('link', { name: 'Fixed rules' }).click();
  await press(page, 'Run the company');
  await expect(page.getByText('Only 2 arrived.')).toBeVisible();
  expect(problems).toEqual([]);
});

test('without Supabase nobody is asked and there is no choice', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', request => { if (!request.url().startsWith('http://localhost:4173')) asked.push(request.url()); });
  await page.goto('./#/run');
  await press(page, 'Run the company');
  await expect(page.getByText('Only 2 arrived.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fixed rules' })).toHaveCount(0);
  expect(asked.filter(url => !/^(data|blob):/.test(url))).toEqual([]);
});

test('a slow model: the screen says so in sight, and a saved run opens again', async ({ page }, info) => {
  const desktop = info.project.name === 'desktop', problems = watch(page);
  let slow = false, release = () => {};
  await fakeAgents(page, async call => {
    if (slow) await new Promise<void>(done => { release = done; });
    return call.task === 'check' ? { body: { answer: { why: '' } } } : call.step === 'confirmation' ? { body: { answer: { text: 'Hello.' } } } : follow(call);
  });
  await page.goto(`${CONNECTED}#/run/ai`);
  slow = true;
  await press(page, 'Run the company');
  await expect(page.getByText('The AI is working. This can take a moment.')).toBeInViewport({ ratio: .6 });
  await expect(page.getByRole('status').first()).toHaveText('5 of 19 steps');
  await press(page, 'Start over'); // nobody has to wait for a model that hangs
  await expect(page.getByRole('status').first()).toHaveText('0 of 19 steps');
  slow = false;
  release();
  for (const name of ['Run the company', 'Open Shipping', 'This looks wrong', 'See what goes back', 'Rewind 12 steps', 'Change it and run again']) await press(page, name);
  await expect(page.getByText('The AI was not sure.').first()).toBeVisible();
  slow = true;
  await press(page, 'Write it again');
  const working = page.getByText('The AI is working. This can take a moment.');
  await expect(working).toBeInViewport({ ratio: .6 }); // on a phone the space below the line may be cut
  await shot(page, desktop, info.outputPath('1-working.png'));
  await page.waitForTimeout(1500); // the call has to be on its way
  await page.reload(); // goes back to before it, and the agent is not blamed
  await expect(title(page)).toHaveText('2 steps wait for you.');
  await expect(page.getByText('did not finish')).toHaveCount(0);
  await press(page, 'Write it again');
  await expect(working).toBeInViewport({ ratio: .6 });
  slow = false;
  release();
  await expect(working).toBeHidden();
  await press(page, 'Save');
  await expect(page.getByText('Saved in this browser.')).toBeVisible();
  await press(page, 'Start over');
  await page.getByRole('region', { name: 'Saved runs' }).getByRole('button', { name: /^Orders/ }).first().click();
  await expect(page.getByRole('button', { name: 'Approve confirmation anyway' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('a draft with two wrong fields names both before it goes out', async ({ page }, info) => {
  const problems = watch(page);
  let wrong = false;
  await fakeAgents(page, async call => {
    const right = await follow(call);
    return wrong && call.step === 'shipping' ? { body: { answer: { ...(right.body as any).answer, pieces: 7, boxes: 3 } } } : right;
  });
  await page.goto(`${CONNECTED}#/run/ai`);
  for (const name of ['Run the company', 'Open Shipping', 'This looks wrong', 'See what goes back', 'Rewind 12 steps']) await press(page, name);
  wrong = true;
  await press(page, 'Change it and run again');
  await expect(page.getByText('expected 120, found 7')).toBeVisible();
  await expect(page.getByText('Boxes should be 12, not 3.')).toBeVisible();
  await shot(page, info.project.name === 'desktop', info.outputPath('two-wrong.png'));
  expect(problems).toEqual([]);
});

test('a slow reload never blames the agent, whatever somebody presses meanwhile', async ({ page }) => {
  let slow = false, release = () => {};
  await fakeAgents(page, async call => {
    if (slow) await new Promise<void>(done => { release = done; });
    return call.task === 'check' ? { body: { answer: { why: '' } } } : call.step === 'confirmation' ? { body: { answer: { text: 'Hello.' } } } : follow(call);
  });
  await page.goto(`${CONNECTED}#/run/ai`);
  for (const name of ['Run the company', 'Open Shipping', 'This looks wrong', 'See what goes back', 'Rewind 12 steps', 'Change it and run again']) await press(page, name);
  await expect(title(page)).toHaveText('2 steps wait for you.');

  const home = (url: URL) => url.href.startsWith(CONNECTED) && url.pathname.endsWith('/');
  await page.route(home, async route => {
    await new Promise(done => setTimeout(done, 6_000)); // the server takes its time
    await route.continue();
  });
  const again = page.getByRole('button', { name: 'Write it again', disabled: false });
  for (const running of [true, false]) {
    slow = true;
    if (running) {
      await again.click();
      await page.waitForTimeout(1000);
    }
    const reload = page.waitForEvent('load');
    await page.evaluate(() => {
      setTimeout(() => location.reload());
      setTimeout(() => { // impatient, on the page that is about to go
        dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
        [...document.querySelectorAll('button')].find(({ textContent }) => textContent === 'Write it again')?.click();
      }, 1500);
    });
    await reload;
    await expect(title(page)).toHaveText('2 steps wait for you.');
    await expect(page.getByText('did not finish')).toHaveCount(0);
    slow = false;
    release();
  }

  // Something asked to leave, for example a link that only started a download. The page stays, and so does what is done on it.
  await page.unroute(home);
  await page.evaluate(() => dispatchEvent(new Event('beforeunload')));
  await press(page, 'Approve shipping');
  await expect(title(page)).toHaveText('1 step waits for you.');
  await page.reload();
  await expect(title(page)).toHaveText('1 step waits for you.');
});
