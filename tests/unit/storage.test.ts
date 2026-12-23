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
