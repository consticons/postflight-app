/* Needs a local Supabase with the migrations: `npx supabase start`. Another one: set TEST_SUPABASE_URL, TEST_SUPABASE_KEY and TEST_DB_URL.
   Everything goes the way the app goes: sign-in, REST, policies. The accounts made here are deleted at the end. */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import test, { after } from 'node:test';
import { promisify } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { FullError, LargeError } from '../../src/storage/store.ts';
import { CLOUD_LIMIT, supabaseStore } from '../../src/storage/supabase.ts';
import { storeSuite } from '../unit/store-suite.ts';

const URL = process.env.TEST_SUPABASE_URL ?? 'http://127.0.0.1:54321';
/** Every local Supabase has this one. It opens nothing by itself. */
const KEY = process.env.TEST_SUPABASE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const DB = process.env.TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const sql = async (text: string) => (await promisify(execFile)('psql', [DB, '-XqAt', '-v', 'ON_ERROR_STOP=1', '-c', text])).stdout.trim();

const connect = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const run = `${process.pid}-${Date.now()}`, password = 'a-password-for-tests';
let made = 0;

/** A new account that is signed in. */
const person = async (): Promise<{ client: SupabaseClient; id: string; email: string }> => {
  const client = connect(), email = `test-${run}-${made++}@example.com`;
  const { data, error } = await client.auth.signUp({ email, password });
  assert.equal(error, null);
  await sql(`update auth.users set email_confirmed_at = now() where email = '${email}'`);
  const signed = await client.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null);
  return { client, id: data.user!.id, email };
};
after(() => sql(`delete from auth.users where email like 'test-${run}-%@example.com'`));

storeSuite('supabase', async () => {
  const { client, id } = await person();
  return { store: supabaseStore(client, id), again: () => supabaseStore(client, id) };
}, CLOUD_LIMIT);

test('people see, change and delete only their own rows', async () => {
  const [anna, ben] = [await person(), await person()], mine = supabaseStore(anna.client, anna.id);
  await mine.put('runs/x', 'secret', 'Anna');
  const table = ben.client.from('saved_runs');
  assert.deepEqual((await table.select()).data, []);
  assert.deepEqual((await table.select().eq('user_id', anna.id)).data, []);
  assert.deepEqual((await table.update({ body: 'changed' }).eq('user_id', anna.id).select()).data, []);
  assert.deepEqual((await table.delete().eq('user_id', anna.id).select()).data, []);
  for (const write of [
    table.insert({ user_id: anna.id, id: 'runs/y', body: 'smuggled' }),
    table.upsert({ user_id: anna.id, id: 'runs/x', body: 'changed' }),
  ]) assert.equal((await write).error?.code, '42501');

  await supabaseStore(ben.client, ben.id).put('runs/x', 'of Ben');
  assert.equal((await table.update({ user_id: anna.id, id: 'runs/z' }).eq('id', 'runs/x')).error?.code, '42501', 'nobody can give a row away');
  // The app of Ben with the store of Anna, as if the account had changed in between.
  await assert.rejects(supabaseStore(ben.client, anna.id).put('runs/x', 'wrong account'));
  assert.equal(await supabaseStore(ben.client, anna.id).get('runs/x'), undefined);
  assert.deepEqual((await mine.list()).map(({ id, title }) => [id, title]), [['runs/x', 'Anna']]);
  assert.equal(await mine.get('runs/x'), 'secret');
});

test('nobody gets in without an account', async () => {
  const table = connect().from('saved_runs');
  for (const call of [table.select(), table.insert({ id: 'x', body: 'x' }), table.update({ body: 'x' }).eq('id', 'x'), table.delete().eq('id', 'x')]) {
    assert.equal((await call).error?.code, '42501');
  }
});

test('every table in public has row level security', async () => {
  assert.equal(await sql("select string_agg(relname, ', ') from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity"), '');
});

test('the server sets the time, and one account has limits', async () => {
  const { client, id } = await person(), store = supabaseStore(client, id), table = client.from('saved_runs');
  const { data } = await table.insert({ id: 'early', body: '', saved_at: '2001-01-01' }).select('saved_at').single();
  assert.ok(Date.parse(data!.saved_at) > Date.now() - 60_000);
  await assert.rejects(store.put('large', 'ä'.repeat(CLOUD_LIMIT / 2 + 1)), LargeError);
  assert.equal((await table.insert({ id: 'large', body: 'ä'.repeat(CLOUD_LIMIT / 2 + 1) })).error?.code, '23514', 'the database says the same');
  assert.equal((await table.insert(Array.from({ length: 98 }, (_, i) => ({ id: `r${i}`, body: '' })))).error, null);
  // Two at once for the last place.
  const both = await Promise.all([table.insert({ id: 'a', body: '' }), table.insert({ id: 'b', body: '' })]);
  assert.equal(both.filter(({ error }) => !error).length, 1);
  await assert.rejects(store.put('one more', ''), FullError);
  await store.put('early', 'can still be changed');
  await store.remove('r0');
  await store.put('one more', '');
  assert.equal((await store.list()).length, 100);
});

test('people can delete their own account and nobody else', async () => {
  const [anna, ben] = [await person(), await person()];
  await supabaseStore(anna.client, anna.id).put('runs/x', 'text');
  await supabaseStore(ben.client, ben.id).put('runs/x', 'text');
  assert.equal((await connect().rpc('delete_account')).error?.code, '42501', 'not without an account');
  assert.equal((await anna.client.rpc('delete_account')).error, null);
  assert.equal(await sql(`select count(*) from auth.users where id = '${anna.id}'`), '0');
  assert.equal(await sql(`select count(*) from public.saved_runs where user_id = '${anna.id}'`), '0');
  assert.equal(await sql(`select count(*) from auth.sessions where user_id = '${anna.id}'`), '0');
  assert.equal(await supabaseStore(ben.client, ben.id).get('runs/x'), 'text', 'everybody else keeps theirs');
  await assert.rejects(supabaseStore(anna.client, anna.id).put('runs/y', 'text'), 'the old sign-in writes nothing any more');
  assert.notEqual((await connect().auth.signInWithPassword({ email: anna.email, password })).error, null);
});

test('deleting an account deletes its runs', async () => {
  const { client, id } = await person();
  await supabaseStore(client, id).put('runs/x', 'text');
  await sql(`delete from auth.users where id = '${id}'`);
  assert.equal(await sql(`select count(*) from public.saved_runs where user_id = '${id}'`), '0');
});
