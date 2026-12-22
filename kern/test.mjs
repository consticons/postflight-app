import test from 'node:test'; import assert from 'node:assert/strict'; import { writeFileSync } from 'node:fs';
import { Postflight } from './core.mjs'; import { steps, quoteFix } from './scenario.mjs';
const run = async o => { const p = new Postflight(); for (const s of steps(o)) await p.step(s); return p; };
const names = l => l.map(x => x.step ?? x).sort();

test('find: the complaint is about shipping, the cause is the quote', async () => {
  const p = await run(), r = await p.find('shipping');
  assert.deepEqual(names(r.first), ['quote']); assert.equal(r.wrong.length, 1); assert.equal(r.unsure.length, 0);
  assert.ok(names(r.cleared).includes('order') && names(r.cleared).includes('picking')); assert.ok(!r.suspects.includes('newsletter'));
  console.log('suspects', r.suspects.length, 'cleared', r.cleared.length, '|', r.first[0].why);
});
test('rewind: only what was built on the quote goes back, sent things are listed', async () => {
  const p = await run(), r = await p.rewind('quote', 'fix-1');
  assert.deepEqual(names(r.untouched), ['campaign', 'catalogue', 'customer', 'email', 'newsletter', 'request', 'stocklist']); assert.deepEqual(names(r.alreadySent), ['confirmation', 'shipping']);
  assert.equal(p.output('order', 'fix-1'), undefined); assert.equal(p.output('order').pieces, 12, 'the old run stays readable');
  console.log('steps', steps().length, 'affected', r.affected.length, 'untouched', r.untouched.length);
});
test('run again: ends exactly where a run without the mistake ends', async () => {
  const p = await run(), clean = await run({ mistake: false }); await p.rewind('quote', 'fix-1');
  const r = await p.rerun('quote', 'fix-1', quoteFix, { approve: () => true });
  for (const s of steps()) assert.deepEqual(p.output(s.id, 'fix-1'), clean.output(s.id), s.id);
  assert.deepEqual(names(r.reused), ['release'], 'credit gave the same answer, so its follower is reused'); assert.equal((await p.find('shipping', 'fix-1')).wrong.length, 0);
  console.log('ran', r.ran.length, 'reused', r.reused.length, 'held', r.held.length);
});
test('run again: nothing is sent without approval', async () => {
  const p = await run(); await p.rewind('quote', 'fix-1'); const r = await p.rerun('quote', 'fix-1', quoteFix);
  assert.deepEqual(names(r.held), ['confirmation', 'shipping']); assert.equal(p.output('confirmation', 'fix-1'), undefined);
});
test('record: a changed entry or result is noticed', async () => {
  const p = await run(); assert.equal(await p.verify(), true); const old = p.log[7]; p.log[7] = { ...old, agent: 'Somebody else' }; assert.equal(await p.verify(), false);
  p.log[7] = old; p.blobs.set(old.out, { pieces: 120 }); assert.equal(await p.verify(), false);
});
test('honest: a step without a check is unsure, never cleared', async () => {
  const p = new Postflight(); for (const s of steps()) await p.step(s.id === 'quote' ? { ...s, check: undefined } : s);
  const r = await p.find('shipping'); assert.equal(r.first.length, 0); assert.deepEqual(names(r.unsure), ['quote']);
});
test('two mistakes in a row: the earlier one is the first', async () => {
  const p = new Postflight(); for (const s of steps()) await p.step(s.id === 'invoice' ? { ...s, run: () => ({ total: 1 }) } : s);
  const r = await p.find('report'); assert.deepEqual(names(r.wrong), ['invoice', 'quote']); assert.deepEqual(names(r.first), ['quote']);
});
test('any mistake counts: every field of every step, falsified one at a time, is traced to its step', async () => {
  const all = steps({ mistake: false }), base = await run({ mistake: false }); let n = 0;
  for (const s of all.filter(s => s.reads.length)) for (const [f, v] of Object.entries(base.output(s.id))) {
    const wrong = { ...base.output(s.id), [f]: typeof v === 'number' ? v + 7 : typeof v === 'boolean' ? !v : v + ' (changed)' }, p = new Postflight();
    for (const q of all) await p.step(q.id === s.id ? { ...q, run: () => wrong } : q);
    for (const end of [s.id, ...p.descendants(s.id)]) assert.deepEqual(names((await p.find(end)).first), [s.id], `${s.id}.${f} seen from ${end}`); n++;
  }
  console.log('falsified fields', n);
});
test('write the example log', async () => { const p = await run(); writeFileSync(new URL('./example-log.jsonl', import.meta.url), p.log.map(e => JSON.stringify({ ...e, result: p.blobs.get(e.out) })).join('\n') + '\n'); });
