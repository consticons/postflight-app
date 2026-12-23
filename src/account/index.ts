import { store, RUNS } from '../storage/index.ts';
import { type Account, AccountError, readArrival } from './account.ts';

export { type Account, AccountError } from './account.ts';

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = (import.meta.env ?? {}) as Record<string, string | undefined>;

/** Nothing as long as Supabase is not connected. The app shows no sign-in then. */
export let account: Account | undefined;

/**
 * Whoever was signed in is gone, for example signed out in another tab. This tab still holds their run in memory, so
 * nothing is written any more until it starts again.
 */
export let closed = false;

/** Whose visits this browser keeps. */
const OWNER = 'owner';
/** A browser that does not answer must not keep the first screen empty. */
const PATIENCE = 3000;

/** Visits that are still open belong to whoever is signed in. The next person on this computer must not find them. */
async function clearVisits(): Promise<void> {
  const visits = (await store.list()).map(({ id }) => id).filter(id => !id.startsWith(RUNS) && id !== OWNER);
  for (const id of visits) await store.remove(id);
  await store.remove(OWNER); // last: as long as a visit is there, it has to be known whose it is
}

/** Whose run this tab may show. It stays true after their session has ended by itself. Nothing for a visitor without an account. */
let holder: string | undefined;

/** Call it after somebody signed in. What was open before signing in stays, unless it belongs to somebody else. */
async function takeOver(): Promise<void> {
  const id = account?.user?.id;
  try {
    const owner = await store.get(OWNER);
    holder = id ?? owner;
    if (!id) return;
    if (owner && owner !== id) await clearVisits();
    await store.put(OWNER, id); // also if it is the same: that counts more than a removal another tab did not finish
  } catch { /* A browser that cannot save has nothing to clear. */ }
}

/** What the link in an email led to: signed in, on the way to a new password, or a link that does not work any more. */
export type Arrived = { to: 'in' | 'reset' } | { to: 'failed'; error: string };

/** Connects to Supabase, if there is one, before the first screen is shown. */
export async function connect(home: string): Promise<Arrived | undefined> {
  if (!url || !key) return undefined;
  const arrival = readArrival(location.hash);
  // Such a link can also be opened in a tab in which the app is already there. Only the start of the app reads it.
  addEventListener('hashchange', () => { if (readArrival(location.hash)) location.reload(); });
  const { supabaseAccount } = await import('./supabase.ts');
  const { account: found, failed } = await supabaseAccount(url, key, home, arrival);
  account = found;
  let before = account.user?.id;
  account.watch(() => {
    const now = account!.user?.id, gone = holder ?? before, left = !!before && !now;
    before = now;
    if (here) return; // whoever clicked sees no run right now
    if (gone && (left || now && now !== gone)) void startAgain(gone);
    else if (now) void takeOver();
  });
  await Promise.race([takeOver(), new Promise(done => setTimeout(done, PATIENCE))]);
  if (failed) return { to: 'failed', error: new AccountError(failed === 'access_denied' ? 'otp_expired' : failed).message };
  return arrival && { to: arrival.reset ? 'reset' : 'in' };
}

export async function signIn(email: string, password: string): Promise<void> {
  await inThisTab(() => account!.signIn(email, password));
  await takeOver();
}

export async function signUp(email: string, password: string): Promise<'in' | 'mail'> {
  const how = await inThisTab(() => account!.signUp(email, password));
  await takeOver();
  return how;
}

/** Drops everything of the person who is gone, on the screen too. Visits of whoever came after them stay. */
async function startAgain(gone: string): Promise<void> {
  closed = true;
  const clear = async () => { if (await store.get(OWNER) === gone) await clearVisits(); };
  await Promise.race([clear().catch(() => {}), new Promise(done => setTimeout(done, PATIENCE))]);
  addEventListener('hashchange', () => location.reload()); // a click at this moment calls off the first one
  location.reload();
}

/** Somebody signs in or out in this tab. It shows a form then and no run, so it can simply go on. */
let here = false;
const inThisTab = async <T>(work: () => Promise<T>): Promise<T> => {
  here = true;
  try { return await work(); } finally { here = false; }
};

/** Signs out and removes the open visits from this browser. Runs that were saved in this browser stay. */
export async function signOut(): Promise<void> {
  await inThisTab(() => account!.signOut());
  holder = undefined;
  await clearVisits().catch(() => {});
}

/**
 * Deletes the account with its runs, and starts the app again without them. Runs that were saved in this browser stay.
 * `last` is asked right before the step that cannot be undone.
 */
export async function deleteAccount(password: string, last: () => boolean): Promise<void> {
  const { id } = account!.user!;
  await inThisTab(() => account!.deleteAccount(password, last));
  history.replaceState(null, '', '#/');
  await startAgain(id); // also if this page was left meanwhile and shows a run
}
