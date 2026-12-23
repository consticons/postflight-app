import { expect, type Page, test } from '@playwright/test';
import { CONNECTED, SUPABASE } from './connected.ts';
import { FakeSupabase, RealSupabase } from './fake-supabase.ts';

/** With TEST_SUPABASE_URL the same clicks go to a Supabase that really runs. Tests that need a fault are left out then. */
const REAL = !!process.env.TEST_SUPABASE_URL;
const fakeOnly = () => test.skip(REAL, 'needs the made-up service');

const begin = async (page: Page, desktop: boolean, output: (name: string) => string, expected: RegExp[] = []) => {
  const problems: string[] = [], fake = new FakeSupabase(), service = REAL ? new RealSupabase() : fake;
  const note = (text: string) => { if (!(REAL ? [...expected, NO_AI] : expected).some(one => one.test(text))) problems.push(text); };
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) note(message.text()); });
  page.on('pageerror', error => note(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (!REAL) await fake.serve(page);
  return {
    problems, fake, service,
    title: page.getByRole('heading', { level: 1 }),
    press: (name: string | RegExp) => page.getByRole('button', { name, exact: true }).click(),
    follow: (name: string) => page.getByRole('link', { name, exact: true }).click(),
    fill: async (email: string | undefined, password?: string) => {
      if (email !== undefined) await page.getByLabel('Email').fill(email);
      if (password !== undefined) await page.getByLabel(/assword$/).fill(password);
    },
    shot: async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
      await page.screenshot({ path: output(`${name}.png`), fullPage: !desktop });
    },
  };
};
const someone = () => `anna-${crypto.randomUUID().slice(0, 8)}@example.com`;
const saved = (page: Page) => page.getByRole('region', { name: 'Saved runs' });
const WRONG = /status of 400/;
/** The AI is not set up in a local Supabase. */
const NO_AI = /status of 503/;

test('from an empty account to a run that is saved in it', async ({ page, browser }, info) => {
  const desktop = info.project.name === 'desktop', email = someone();
  const { problems, title, press, follow, fill, shot, service } = await begin(page, desktop, name => info.outputPath(name), [WRONG]);
  await page.goto(CONNECTED);
  await expect(page.getByRole('link', { name: 'Try it without an account' })).toBeVisible();
  await shot('0-start');

  // Run something first. It must still be there after signing up.
  await follow('Try it without an account');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  await press('Save');
  await expect(page.getByText('Saved in this browser.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await shot('1-saved-here');
  await page.getByRole('status').getByRole('link', { name: 'Sign in' }).click();
  await expect(title).toHaveText('Welcomeback.');
  await shot('2-sign-in');

  await follow('Create account');
  await press('Create account');
  await expect(page.getByRole('alert')).toHaveText('Type your email address.');
  await fill('anna', 'long enough 1');
  await press('Create account');
  await expect(page.getByRole('alert')).toHaveText('Check the email address.');
  await fill(email, 'short');
  await press('Create account');
  await expect(page.getByRole('alert')).toHaveText('The password needs at least 8 characters.');
  await shot('3-sign-up');
  await fill(email, 'long enough 1');
  await press('Create account');
  await expect(title).toHaveText('Check youremail.');
  await shot('4-check-mail');
  if (REAL) await page.waitForTimeout(1100); // the limit between two emails
  await press('Send it again');
  await expect(page.getByText('Sent again.')).toBeVisible();

  // Not confirmed yet.
  await follow('Back to sign in');
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await fill(undefined, 'wrong password');
  await press('Sign in');
  await expect(page.getByRole('alert')).toHaveText('Email and password do not fit together.');
  await fill(undefined, 'long enough 1');
  await press('Sign in');
  await expect(title).toHaveText('Check youremail.');

  await page.goto(await service.link(email));
  await expect(title).toHaveText('Break any step.');
  await expect(page).toHaveURL(`${CONNECTED}#/break`);
  await expect(page.getByRole('link', { name: email })).toBeVisible();

  await press('Start over');
  await expect(saved(page).getByText('Nothing saved yet.')).toBeVisible();
  await press('Move 1 run from this browser to your account');
  await expect(saved(page).getByRole('button', { name: /^Orders, no mistake/ })).toBeVisible();
  await expect(saved(page).getByRole('button', { name: /^Move/ })).toHaveCount(0);
  await press('Run the company');
  await page.getByRole('button', { name: /^Shipping Route agent/ }).click();
  await press('Save');
  await expect(page.getByText('Saved in your account.')).toBeVisible();
  await shot('5-saved-in-account');
  await press('Start over');
  await expect(saved(page).getByRole('listitem')).toHaveCount(2);
  await saved(page).getByRole('button', { name: /^Rename/ }).last().click();
  await saved(page).getByRole('textbox', { name: 'Name' }).fill('For the meeting');
  await saved(page).getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(saved(page).getByRole('button', { name: /^For the meeting/ })).toBeVisible();
  await expect(saved(page).getByRole('listitem')).toHaveCount(2);
  await saved(page).scrollIntoViewIfNeeded();
  await shot('6-list');

  await page.reload();
  await expect(saved(page).getByRole('listitem')).toHaveCount(2);
  await saved(page).getByRole('button', { name: /^Orders, no mistake/ }).first().click();
  await expect(page.getByRole('heading', { name: 'What the Route agent did' }), 'the run opens as it was saved').toBeVisible();

  // Signing out leaves nothing behind.
  await follow(email);
  await shot('7-account');
  await press('Sign out');
  await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible();
  await follow('Try it without an account');
  await expect(page.getByRole('button', { name: 'Run the company' })).toBeVisible();
  await expect(saved(page)).toBeHidden();
  if (REAL) {
    const other = await browser.newPage();
    await other.goto(`${CONNECTED}#/sign-in`);
    await other.getByLabel('Email').fill(email);
    await other.getByLabel('Password').fill('long enough 1');
    await other.getByRole('button', { name: 'Sign in' }).click();
    await expect(saved(other).getByRole('listitem'), 'the runs are there in another browser').toHaveCount(2);
    await other.close();
  }
  expect(problems).toEqual([]);
});

test('an account can be deleted, with the password', async ({ page }, info) => {
  const email = someone();
  const { problems, title, press, follow, fill, shot, service } = await begin(page, info.project.name === 'desktop', name => info.outputPath(name), REAL ? [WRONG, /status of 403/] : [WRONG]); // there is nobody left to sign out
  await page.goto(`${CONNECTED}#/sign-up`);
  await fill(email, 'long enough 1');
  await press('Create account');
  await expect(title).toHaveText('Check youremail.');
  await page.goto(await service.link(email));
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  await press('Save');
  await expect(page.getByText('Saved in your account.')).toBeVisible();
  await follow(email);
  await shot('1-account');
  await follow('Delete account');
  await expect(title).toHaveText('Delete youraccount?');
  await fill(undefined, 'wrong password');
  await press('Delete for good');
  await expect(page.getByRole('alert')).toHaveText('Email and password do not fit together.');
  await shot('2-wrong-password');
  await fill(undefined, 'long enough 1');
  const again = page.waitForEvent('load'); // the app starts again without her
  await press('Delete for good');
  await again;
  await expect(page).toHaveURL(`${CONNECTED}#/`);
  await expect(page.getByRole('link', { name: email })).toHaveCount(0);
  await page.goto(`${CONNECTED}#/break`);
  await expect(page.getByRole('button', { name: 'Run the company' }), 'the open run is gone too').toBeVisible();
  await page.goto(`${CONNECTED}#/sign-in`);
  await fill(email, 'long enough 1');
  await press('Sign in');
  await expect(page.getByRole('alert')).toHaveText('Email and password do not fit together.');
  expect(problems).toEqual([]);
});

test('the page for deleting names whoever is signed in now', async ({ page, context }) => {
  fakeOnly();
  const { fake, press, fill, follow } = await begin(page, true, name => name);
  for (const name of ['anna', 'ben']) fake.people.push({ id: crypto.randomUUID(), email: `${name}@example.com`, password: 'long enough 1', confirmed: true });
  await page.goto(`${CONNECTED}#/sign-in`);
  await fill('anna@example.com', 'long enough 1');
  await press('Sign in');
  await follow('anna@example.com');
  await follow('Delete account');
  await expect(page.getByText('anna@example.com and all runs')).toBeVisible();
  // Her wrong password is still being checked when Ben comes.
  await page.route(/grant_type=password/, async route => {
    await new Promise(done => setTimeout(done, 3000));
    await route.fallback();
  });
  await fill(undefined, 'wrong password');
  await press('Delete for good');
  const other = await context.newPage();
  await fake.serve(other);
  // Ben opens the link of his email while Anna is still signed in.
  await other.goto(CONNECTED);
  await other.evaluate(url => fetch(url, { method: 'POST', body: JSON.stringify({ email: 'ben@example.com' }) }), `${SUPABASE}/auth/v1/recover`);
  await other.goto(await fake.link('ben@example.com'));
  await expect(other.getByRole('link', { name: 'ben@example.com' })).toBeVisible();
  await expect(page.getByText('ben@example.com and all runs')).toBeVisible();
  await expect(page.getByText('anna@example.com')).toHaveCount(0);
  expect(fake.people).toHaveLength(2);
});

test('an account is kept as long as somebody can say so, and gone even if nobody hears of it', async ({ page }) => {
  fakeOnly();
  const { fake, title, press, follow, fill } = await begin(page, true, name => name);
  fake.people.push({ id: crypto.randomUUID(), email: 'anna@example.com', password: 'long enough 1', confirmed: true });
  await page.goto(`${CONNECTED}#/sign-in`);
  await fill('anna@example.com', 'long enough 1');
  await press('Sign in');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');

  // "Keep it" while the password is checked.
  await page.route(/grant_type=password/, async route => {
    await new Promise(done => setTimeout(done, 1500));
    await route.fallback();
  });
  await follow('anna@example.com');
  await follow('Delete account');
  await fill(undefined, 'long enough 1');
  const checked = page.waitForResponse(/grant_type=password/);
  await press('Delete for good');
  await follow('Keep it');
  await checked;
  await page.waitForTimeout(500);
  await expect(title).toHaveText('Youraccount.');
  expect(fake.people).toHaveLength(1);

  // The account is deleted, but the answer gets lost. The first question about it as well.
  let lost = true;
  await page.route(/rpc\/delete_account/, async route => {
    fake.people.splice(0);
    await new Promise(done => setTimeout(done, 1500));
    await route.abort();
  });
  await page.route(/auth\/v1\/user/, route => (lost ? route.abort() : route.fallback()));
  await follow('Delete account');
  await fill(undefined, 'long enough 1');
  await press('Delete for good');
  await expect(page.getByRole('link', { name: 'Keep it' }), 'no way back any more').toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveText('No answer. Check your connection and try again.', { timeout: 40_000 });
  await expect(page.getByRole('link', { name: 'Keep it' }), 'and back after a failure').toBeVisible();
  lost = false;
  await page.goto(`${CONNECTED}#/break`);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('0 of 19 steps'), 'the open run is gone too').toBeVisible();
});

test('a forgotten password', async ({ page }, info) => {
  const email = someone();
  const { problems, title, press, follow, fill, shot, service } = await begin(page, info.project.name === 'desktop', name => info.outputPath(name), [WRONG, /status of 422/]);
  await page.goto(`${CONNECTED}#/sign-up`);
  await fill(email, 'long enough 1');
  await press('Create account');
  await expect(title).toHaveText('Check youremail.');
  await page.goto(await service.link(email));
  await expect(page).toHaveURL(`${CONNECTED}#/break`);
  await follow(email);
  await press('Sign out');
  await follow('Sign in');
  await fill(email);
  await follow('Forgot your password?');
  await expect(title).toHaveText('A newpassword.');
  await expect(page.getByLabel('Email'), 'nobody types the address twice').toHaveValue(email);
  if (REAL) await page.waitForTimeout(1100);
  await press('Send the link');
  await expect(page.getByText('If there is an account with this address')).toBeVisible();
  await page.goto(await service.link(email));
  await expect(title).toHaveText('Choose a newpassword.');
  await expect(page).toHaveURL(`${CONNECTED}#/new-password`);
  await page.reload();
  await expect(title, 'a reload keeps the form').toHaveText('Choose a newpassword.');
  await fill(undefined, 'long enough 1');
  await press('Save password');
  await expect(page.getByRole('alert')).toHaveText('This is your old password. Choose another one.');
  await shot('new-password');
  await fill(undefined, 'long enough 2');
  await press('Save password');
  await expect(title).toHaveText('Pick a company.');
  await follow(email);
  await press('Sign out');
  await follow('Sign in');
  await fill(email, 'long enough 1');
  await press('Sign in');
  await expect(page.getByRole('alert')).toHaveText('Email and password do not fit together.');
  await fill(undefined, 'long enough 2');
  await press('Sign in');
  await expect(title).toHaveText('Pick a company.');
  expect(problems).toEqual([]);
});

test('a link that was used or is too old says so', async ({ page }) => {
  const { problems, title } = await begin(page, true, name => name);
  await page.goto(`${CONNECTED}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`);
  await expect(title).toHaveText('Welcomeback.');
  await expect(page.getByRole('alert')).toContainText('This link does not work any more.');
  await expect(page).toHaveURL(`${CONNECTED}#/sign-in`);
  await expect(page.getByRole('link', { name: 'Forgot your password?' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('opening a saved run asks before it replaces another one, and deleting asks too', async ({ page }, info) => {
  const { problems, title, press, shot } = await begin(page, info.project.name === 'desktop', name => info.outputPath(name));
  await page.goto('./#/run/support');
  await press('Run the company');
  await press('Open Reply');
  await press('This looks wrong');
  await expect(title).toHaveText('The first wrong step.');
  await press('Save');
  await expect(page.getByText('Saved in this browser.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' }), 'without Supabase there is no sign-in').toHaveCount(0);
  await press('See what gets undone');
  await expect(page.getByRole('button', { name: 'Save', exact: true }), 'something new to save').toBeVisible();

  await page.goto('./#/break');
  await saved(page).getByRole('button', { name: /^Support, example, cause found/ }).click();
  await expect(saved(page).getByText('Another run is still open there.')).toBeVisible();
  await saved(page).scrollIntoViewIfNeeded();
  await shot('1-asks');
  await press('Cancel');
  await saved(page).getByRole('button', { name: /^Support, example, cause found/ }).click();
  await press('Open it');
  await expect(page).toHaveURL(/#\/run\/support$/);
  await expect(title, 'as it was saved, not as it was left').toHaveText('The first wrong step.');

  await press('Start over');
  await press('Rename Support, example, cause found');
  const name = saved(page).getByRole('textbox', { name: 'Name' });
  await expect(name).toBeFocused();
  await shot('rename');
  await name.press('Escape');
  await expect(name).toBeHidden();
  await press('Rename Support, example, cause found');
  await name.fill(' ');
  await name.press('Enter');
  await expect(saved(page).getByRole('alert')).toHaveText('A run needs a name.');
  await name.fill('The refund case');
  await name.press('Enter');
  await expect(saved(page).getByRole('button', { name: /^The refund case/ })).toBeVisible();
  await page.reload();
  await expect(saved(page).getByRole('button', { name: /^The refund case/ }), 'the new name is kept').toBeVisible();
  await shot('renamed');
  await press('Delete The refund case');
  await expect(saved(page).getByText('for good?')).toBeVisible();
  await press('Delete');
  await expect(saved(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Run the company' })).toBeVisible();
  await expect(saved(page)).toBeHidden();
  expect(problems).toEqual([]);
});

test('without Supabase nobody is offered a sign-in', async ({ page }) => {
  for (const path of ['./', './#/sign-in', './#/account', './#access_token=a&refresh_token=b']) {
    await page.goto(path);
    await page.reload();
    await expect(page.getByRole('link', { name: 'Try it without an account' })).toBeVisible();
    await expect(page.getByRole('link', { name: /sign in|create account/i })).toHaveCount(0);
  }
});

test('somebody else on the same computer does not find the open run', async ({ page }) => {
  fakeOnly();
  const { fake, press, fill, title } = await begin(page, true, name => name);
  for (const name of ['anna', 'ben']) fake.people.push({ id: crypto.randomUUID(), email: `${name}@example.com`, password: 'long enough 1', confirmed: true });
  const enter = async (email: string) => {
    await page.goto(`${CONNECTED}#/sign-in`);
    await fill(email, 'long enough 1');
    await press('Sign in');
  };
  await enter('anna@example.com');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  // Her sign-in ends without a click on "Sign out".
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await enter('ben@example.com');
  await expect(page.getByRole('button', { name: 'Run the company' })).toBeVisible();
});

test('signing out in one tab closes the run in the other one', async ({ page, context }) => {
  fakeOnly();
  const { fake, press, fill, title } = await begin(page, true, name => name);
  for (const name of ['anna', 'ben']) fake.people.push({ id: crypto.randomUUID(), email: `${name}@example.com`, password: 'long enough 1', confirmed: true });
  await page.goto(`${CONNECTED}#/sign-in`);
  await fill('anna@example.com', 'long enough 1');
  await press('Sign in');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  await press('Save');
  await press('Start over');
  await press('Run the company'); // still running while she signs out

  const other = await context.newPage();
  await fake.serve(other);
  await other.goto(`${CONNECTED}#/account`);
  await other.getByRole('button', { name: 'Sign out' }).click();
  await expect(other.getByRole('link', { name: 'Create account' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('0 of 19 steps')).toBeVisible();
  await page.waitForTimeout(4000); // longer than the run would have taken
  await page.reload();
  await expect(page.getByText('0 of 19 steps'), 'nothing was written afterwards').toBeVisible();

  // Signing in again elsewhere does not close what somebody without an account has open.
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  await other.goto(`${CONNECTED}#/sign-in`);
  await other.getByLabel('Email').fill('ben@example.com');
  await other.getByLabel('Password').fill('long enough 1');
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('link', { name: 'ben@example.com' })).toBeVisible();
  await expect(title).toHaveText('Break any step.');
  expect(fake.rows.map(row => row.user_id), 'only what Anna saved herself').toEqual([fake.people[0]!.id]);
});

test('nothing of the last person comes back late', async ({ page, context }) => {
  fakeOnly();
  const { fake, press, fill, follow, title } = await begin(page, true, name => name, [/status of 400/]);
  for (const name of ['anna', 'ben']) fake.people.push({ id: crypto.randomUUID(), email: `${name}@example.com`, password: 'long enough 1', confirmed: true });
  await page.goto(`${CONNECTED}#/sign-in`);
  await fill('anna@example.com', 'long enough 1');
  await press('Sign in');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  await press('Save');
  await expect(page.getByText('Saved in your account.')).toBeVisible();
  await press('Start over');

  // She opens a saved run on a slow network and signs out before it is there.
  await page.route(/saved_runs\?select=body/, async route => {
    await new Promise(done => setTimeout(done, 2000));
    await route.fallback();
  });
  const answer = page.waitForResponse(/saved_runs\?select=body/);
  await saved(page).getByRole('button', { name: /^Orders, no mistake/ }).click();
  await follow('anna@example.com');
  await press('Sign out');
  await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible();
  await answer;
  await page.waitForTimeout(500);
  await follow('Try it without an account');
  await expect(page.getByText('0 of 19 steps')).toBeVisible();

  // Her session ends by itself while a run is open. Then somebody else signs in, in another tab.
  await page.goto(`${CONNECTED}#/sign-in`);
  await fill('anna@example.com', 'long enough 1');
  await press('Sign in');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(title).toHaveText('Break any step.');
  const other = await context.newPage();
  await fake.serve(other);
  await other.goto(`${CONNECTED}#/sign-in`);
  await other.getByLabel('Email').fill('ben@example.com');
  await other.getByLabel('Password').fill('long enough 1');
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other.getByText('0 of 19 steps')).toBeVisible();
  await expect(page.getByRole('link', { name: 'ben@example.com' })).toBeVisible();
  await expect(page.getByText('0 of 19 steps')).toBeVisible();
});

for (const next of ['nobody', 'ben'] as const) test(`renaming a run and signing out at once leaves nothing to ${next}`, async ({ page }) => {
  fakeOnly();
  const { fake, press, fill, follow, title } = await begin(page, true, name => name);
  for (const name of ['anna', 'ben']) fake.people.push({ id: crypto.randomUUID(), email: `${name}@example.com`, password: 'long enough 1', confirmed: true });
  const enter = async (name: string) => {
    await fill(`${name}@example.com`, 'long enough 1');
    await press('Sign in');
  };
  await page.goto(`${CONNECTED}#/sign-in`);
  await enter('anna');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  await press('Save');
  await expect(page.getByText('Saved in your account.')).toBeVisible();
  await press('Start over');

  await page.route(/saved_runs\?select=body/, async route => {
    await new Promise(done => setTimeout(done, 2500));
    await route.fallback();
  });
  const answer = page.waitForResponse(/saved_runs\?select=body/);
  await saved(page).getByRole('button', { name: /^Rename/ }).click();
  await saved(page).getByRole('textbox', { name: 'Name' }).fill('Only for Anna');
  await press('Rename');
  await follow('anna@example.com');
  await press('Sign out');
  await follow(next === 'ben' ? 'Sign in' : 'Try it without an account');
  if (next === 'ben') await enter('ben');
  await expect(title).toHaveText('Pick a company.');
  await answer;
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Run the company' })).toBeVisible();
  await expect(page.getByText('Only for Anna')).toHaveCount(0);
  expect(fake.rows.map(({ user_id, title }) => [user_id, title]), 'only her own run, under its old name').toEqual([[fake.people[0]!.id, 'Orders, no mistake']]);
});

test('without a network the run goes on, and the app says what was not saved', async ({ page }, info) => {
  fakeOnly();
  const { fake, press, fill, title, shot } = await begin(page, info.project.name === 'desktop', name => info.outputPath(name));
  fake.people.push({ id: crypto.randomUUID(), email: 'anna@example.com', password: 'long enough 1', confirmed: true });
  await page.goto(`${CONNECTED}#/sign-in`);
  fake.down = true;
  await fill('anna@example.com', 'long enough 1');
  await press('Sign in');
  await expect(page.getByRole('alert')).toHaveText('No answer. Check your connection and try again.');
  fake.down = false;
  await press('Sign in');
  await expect(title).toHaveText('Pick a company.');
  await press('Run the company');
  await expect(title).toHaveText('Break any step.');
  fake.down = true;
  await press('Save');
  await expect(page.getByRole('alert')).toHaveText('Not saved. Check your connection and try again.');
  await shot('not-saved');
  await page.reload();
  await expect(title).toHaveText('Break any step.');
  await press('Start over');
  await expect(saved(page).getByRole('alert')).toHaveText('Your saved runs could not be loaded.');
  fake.down = false;
  await press('Try again');
  await expect(saved(page).getByText('Nothing saved yet.')).toBeVisible();
});
