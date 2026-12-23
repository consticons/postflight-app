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
  for (const { id } of await store.list()) if (!id.startsWith(RUNS)) await store.remove(id);
}

/** Call it after somebody signed in. What was open before signing in stays, unless it belongs to somebody else. */
async function takeOver(): Promise<void> {
  const id = account?.user?.id;
  if (!id) return;
  try {
    const owner = await store.get(OWNER);
    if (owner === id) return;
    if (owner) await clearVisits();
    await store.put(OWNER, id);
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
  let person = account.user?.id;
  account.watch(() => {
    const before = person;
    person = account!.user?.id;
    if (!before) void takeOver();
    else if (before !== person && !leaving) void startAgain(before);
  });
  await Promise.race([takeOver(), new Promise(done => setTimeout(done, PATIENCE))]);
  if (failed) return { to: 'failed', error: new AccountError(failed === 'access_denied' ? 'otp_expired' : failed).message };
  return arrival && { to: arrival.reset ? 'reset' : 'in' };
}

export async function signIn(email: string, password: string): Promise<void> {
  await account!.signIn(email, password);
  await takeOver();
}

export async function signUp(email: string, password: string): Promise<'in' | 'mail'> {
  const how = await account!.signUp(email, password);
  await takeOver();
  return how;
}

/** Drops everything of the person who is gone, on the screen too. Visits of whoever came after them stay. */
async function startAgain(gone: string): Promise<void> {
  closed = true;
  const clear = async () => { if (await store.get(OWNER) === gone) await clearVisits(); };
  await Promise.race([clear().catch(() => {}), new Promise(done => setTimeout(done, PATIENCE))]);
  location.reload();
}

/** The visitor signs out here. This tab shows no run then, so it can simply go on. */
let leaving = false;

/** Signs out and removes the open visits from this browser. Runs that were saved in this browser stay. */
export async function signOut(): Promise<void> {
  leaving = true;
  try {
    await account!.signOut();
    await clearVisits().catch(() => {});
  } finally { leaving = false; }
}
