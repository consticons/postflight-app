import assert from 'node:assert/strict';
import test from 'node:test';
import 'fake-indexeddb/auto';
import { localStore } from '../../src/storage/local.ts';
import { storeSuite } from './store-suite.ts';

let made = 0;
storeSuite('local', async () => {
  const name = `test-${made++}`;
  return { store: localStore(name), again: () => localStore(name) };
});

test('local: a browser without storage rejects, and works again later', async t => {
  const store = localStore('blocked');
  const { mock } = t.mock.method(indexedDB, 'open', () => { throw new Error('not allowed'); });
  await assert.rejects(store.put('one', '1'), /not allowed/);
  await assert.rejects(store.get('one'), /not allowed/);
  mock.restore();
  await store.put('one', '1');
  assert.equal(await store.get('one'), '1');
});

test('local: what an older version of the app saved is still there', async () => {
  await new Promise<void>(done => {
    const request = indexedDB.open('older', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('saved').put('text', 'run'); };
    request.onsuccess = () => { request.result.close(); done(); };
  });
  const store = localStore('older');
  assert.equal(await store.get('run'), 'text');
  assert.deepEqual(await store.list(), [{ id: 'run', title: '', at: 0 }]);
});

test('local: a removal that a reload stopped is finished by the next page', async t => {
  const notes: Record<string, string> = {};
  const define = (value: unknown) => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
  define(Object.defineProperties(notes, {
    getItem: { value: (key: string) => notes[key] ?? null },
    setItem: { value: (key: string, text: string) => { notes[key] = text; } },
    removeItem: { value: (key: string) => { delete notes[key]; } },
  }));
  t.after(() => { delete (globalThis as { localStorage?: unknown }).localStorage; });

  const before = localStore('stopped');
  await before.put('run', 'old');
  await before.put('log', 'stays');
  notes['stopped/remove/run'] = String(Date.now() + 5); // what the page that was left wrote last

  const after = localStore('stopped');
  assert.equal(await after.get('run'), undefined);
  assert.equal(await after.get('log'), 'stays');
  assert.deepEqual({ ...notes }, {});
  void after.remove('run');
  assert.deepEqual(Object.keys(notes), ['stopped/remove/run'], 'noted at once');
  await new Promise(done => setTimeout(done, 20));
  await after.put('run', 'new');
  assert.deepEqual({ ...notes }, {});
  assert.equal(await localStore('stopped').get('run'), 'new', 'nothing is removed twice');

  // Another tab was closed while it removed the same thing, before this one saved again.
  notes['stopped/remove/run'] = String(Date.now() - 1000);
  assert.equal(await localStore('stopped').get('run'), 'new', 'what was saved after that stays');
  assert.deepEqual({ ...notes }, {});
  void after.remove('run');
  const [first] = Object.values(notes);
  void after.remove('run');
  assert.notEqual(notes['stopped/remove/run'], first);
  await after.get('run');
  assert.deepEqual({ ...notes }, {});
});
