import type { SupabaseClient } from '@supabase/supabase-js';
import { FullError, LargeError, type Store } from './store.ts';

const TABLE = 'saved_runs';
/** The table refuses longer texts, see supabase/migrations. */
export const CLOUD_LIMIT = 1_000_000;

/**
 * Keeps things in the account of `user`. The database lets people see only their own rows. `user` is named in every
 * call all the same, so that nothing of one account lands in another one after somebody else has signed in.
 */
export function supabaseStore(client: SupabaseClient, user: string): Store {
  let last: Promise<unknown> = Promise.resolve();
  /** One call after the other, because two at once may arrive in any order. */
  const then = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = last.then(work);
    last = mine.catch(() => {});
    return mine;
  };
  /* Reading is not tried again and again in the background (`retry`). The screen says at once that it failed. */
  const table = () => client.from(TABLE);
  const check = <T>({ data, error }: { data: T; error: { message: string; code?: string } | null }): T => {
    if (error?.message.includes('saved_runs_full')) throw new FullError(error.message);
    if (error) throw new Error(error.message);
    return data;
  };

  return {
    get: id => then(async () => check(await table().select('body').eq('user_id', user).eq('id', id).maybeSingle().retry(false))?.body as string | undefined),
    put: (id, text, title = '') => then(async () => {
      if (new TextEncoder().encode(text).length > CLOUD_LIMIT) throw new LargeError('too large');
      check(await table().upsert({ user_id: user, id, title, body: text }));
    }),
    remove: id => then(async () => { check(await table().delete().eq('user_id', user).eq('id', id)); }),
    list: (start = '') => then(async () => {
      const like = `${start.replace(/[\\%_]/g, '\\$&')}%`;
      const rows = check(await table().select('id, title, saved_at').eq('user_id', user).like('id', like).order('saved_at', { ascending: false }).retry(false)) ?? [];
      return rows.map(({ id, title, saved_at }) => ({ id: id as string, title: title as string, at: Date.parse(saved_at as string) }));
    }),
  };
}
