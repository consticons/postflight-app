import { createClient, isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { supabaseStore } from '../storage/supabase.ts';
import { type Account, AccountError, type Arrival, type User } from './account.ts';

/** No answer after this long counts as no connection. */
const PATIENCE = 15_000;
/** The first screen does not wait longer than this. */
const START = 3000;

/**
 * Sign-in through Supabase. `home` is where the links in the emails lead. `arrival` is what such a link said.
 * Answers once it is clear who is signed in. `failed` is the code of what went wrong with the link.
 */
export async function supabaseAccount(url: string, key: string, home: string, arrival?: Arrival): Promise<{ account: Account; failed?: string }> {
  const client = createClient(url, key, {
    // The links work in another browser too, for example on the phone. main.ts reads them, because our routes use the same place.
    auth: { flowType: 'implicit', detectSessionInUrl: false },
    global: {
      fetch: (input, init) => {
        const late = AbortSignal.timeout(PATIENCE);
        return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, late]) : late });
      },
    },
  });
  const { auth } = client, watching = new Set<() => void>();
  let user: User | undefined;

  const know = (session: Session | null) => {
    const now = session?.user;
    if (now?.id === user?.id && now?.email === user?.email) return;
    user = now && { id: now.id, email: now.email ?? '', runs: supabaseStore(client, now.id) };
    for (const changed of [...watching]) changed();
  };
  const ask = async <T>(work: () => Promise<{ data: T; error: unknown }>): Promise<T> => {
    const { data, error } = await work().catch((thrown: unknown) => ({ data: undefined, error: thrown }));
    if (error) throw new AccountError(isAuthRetryableFetchError(error) || error instanceof TypeError || (error as Error).name === 'TimeoutError'
      ? 'offline' : (error as { code?: string }).code ?? '');
    return data as T;
  };

  auth.onAuthStateChange((_, session) => know(session));
  let failed = arrival?.error;
  if (arrival?.tokens) {
    try {
      know((await ask(() => auth.setSession(arrival.tokens!))).session);
    } catch (error) { failed = (error as AccountError).code === 'offline' ? 'offline' : 'otp_expired'; }
  }
  if (!user) {
    // Without a network this can take long. The app starts signed out then, and hears about it later.
    await Promise.race([auth.getSession().then(({ data }) => know(data.session)), new Promise(done => setTimeout(done, START))]);
  }

  const account: Account = {
    get user() { return user; },
    watch(changed, signal) {
      if (signal?.aborted) return;
      watching.add(changed);
      signal?.addEventListener('abort', () => watching.delete(changed));
    },
    async signUp(email, password) {
      const { session } = await ask(() => auth.signUp({ email, password, options: { emailRedirectTo: home } }));
      know(session);
      return session ? 'in' : 'mail';
    },
    async signIn(email, password) { know((await ask<{ session: Session | null }>(() => auth.signInWithPassword({ email, password }))).session); },
    async signOut() {
      // This device is signed out even if the server does not answer.
      await auth.signOut({ scope: 'local' }).catch(() => {});
      know(null);
    },
    async confirmAgain(email) { await ask<unknown>(() => auth.resend({ type: 'signup', email, options: { emailRedirectTo: home } })); },
    async forgot(email) { await ask<unknown>(() => auth.resetPasswordForEmail(email, { redirectTo: home })); },
    async setPassword(password) {
      await ask<unknown>(() => auth.updateUser({ password }));
      // Whoever knew the old password is out now. If that fails, the new password still counts.
      await auth.signOut({ scope: 'others' }).catch(() => {});
    },
    async deleteAccount(password) {
      if (!user) throw new AccountError('session_not_found');
      // The password is asked again, because the computer may stand open.
      await account.signIn(user.email, password);
      const { error } = await client.rpc('delete_account');
      if (error) throw new AccountError(error.code ? 'delete_failed' : 'offline');
      await account.signOut();
    },
  };
  return { account, ...(failed ? { failed } : {}) };
}
