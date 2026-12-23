import assert from 'node:assert/strict';
import test from 'node:test';
import type { Store } from '../../src/storage/store.ts';

/** What every store has to do. `make` gives an empty one, `again` opens the same one as after a reload. */
export function storeSuite(name: string, make: () => Promise<{ store: Store; again: () => Store }>, large = 5_000_000): void {
  test(`${name}: gives back exactly what was put in, also after a reload`, async () => {
    const { store, again } = await make(), text = '{"b":1,"a":"ä 👋 \\u0000 \\n"}\n';
    assert.equal(await store.get('one'), undefined);
    await store.put('one', text);
    assert.equal(await store.get('one'), text);
    assert.equal(await again().get('one'), text);
  });

  test(`${name}: puts and removes one thing without touching the others`, async () => {
    const { store } = await make();
    await store.put('one', '1');
    await store.put('two', '2');
    await store.put('one', '');
    assert.equal(await store.get('one'), '', 'an empty text is something');
    await store.remove('one');
    await store.remove('never there');
    assert.deepEqual([await store.get('one'), await store.get('two')], [undefined, '2']);
  });

  test(`${name}: calls take effect in the order they were made`, async () => {
    const { store } = await make();
    const all = Array.from({ length: 20 }, (_, i) => store.put('one', String(i)));
    assert.equal(await store.get('one'), '19');
    await Promise.all(all);
    void store.put('one', 'late');
    await store.remove('one');
    assert.equal(await store.get('one'), undefined);
  });

  test(`${name}: keeps a large text`, async () => {
    const { store } = await make(), text = 'x'.repeat(large);
    await store.put('large', text);
    assert.equal((await store.get('large'))!.length, text.length);
  });

  test(`${name}: lists what it holds, the newest first`, async () => {
    const { store, again } = await make(), before = Date.now() - 60_000;
    assert.deepEqual(await store.list(), []);
    await store.put('runs/a_1', 'text', 'First “ä”');
    await store.put('runs/b', 'text');
    await store.put('runsXa', 'text', 'Other');
    await store.put('runs/a_1', 'new text', 'First again');
    const ids = async (start?: string) => (await again().list(start)).map(({ id, title }) => `${id} ${title}`.trim());
    assert.deepEqual(await ids('runs/'), ['runs/a_1 First again', 'runs/b']);
    assert.deepEqual(await ids('runs/a_'), ['runs/a_1 First again']);
    assert.deepEqual(await ids('runs/b_'), [], 'signs with a meaning in SQL are only signs');
    assert.deepEqual(await ids('%'), []);
    assert.deepEqual(await ids(), ['runs/a_1 First again', 'runsXa Other', 'runs/b']);
    const times = (await store.list()).map(({ at }) => at);
    assert.ok(times.every(at => at > before && at < Date.now() + 60_000));
    await store.remove('runs/a_1');
    assert.deepEqual(await ids('runs/'), ['runs/b']);
  });
}
