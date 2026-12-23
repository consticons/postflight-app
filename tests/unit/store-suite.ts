import assert from 'node:assert/strict';
import test from 'node:test';
import type { Store } from '../../src/storage/store.ts';

/** What every store has to do. `make` gives an empty one, `again` opens the same one as after a reload. */
export function storeSuite(name: string, make: () => Promise<{ store: Store; again: () => Store }>): void {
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
    const { store } = await make(), text = 'x'.repeat(5_000_000);
    await store.put('large', text);
    assert.equal((await store.get('large'))!.length, text.length);
  });
}
