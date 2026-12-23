import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { orderCompany } from '../../src/companies/order.ts';
import { supportCompany } from '../../src/companies/support.ts';
import { type Json, LIMIT, LogError, logText, Postflight, readLog, sha } from '../../src/core/index.ts';

const example = readFileSync(new URL('../../kern/example-log.jsonl', import.meta.url), 'utf8');
type Row = Record<string, any>;
const rows = (text = example): Row[] => text.trimEnd().split('\n').map(line => JSON.parse(line));
const text = (all: unknown[]) => all.map(row => JSON.stringify(row)).join('\n');
/** The example with one change. */
const changed = (change: (all: Row[]) => void) => { const all = rows(); change(all); return text(all); };
/** An entry without hashes, as somebody may write it by hand. */
const entry = (seq: number, step: string, reads: [string, number][] = [], result: Json = seq): Row => ({
  seq, type: 'step', step, agent: `${step} agent`, branch: 'main', external: false, reads: reads.map(([from, at]) => ({ step: from, seq: at })), result,
});
const refused = (log: string, message: RegExp) =>
  assert.rejects(readLog(log), error => error instanceof LogError && message.test(error.message), String(message));

test('the example log: connections, results and hashes', async () => {
  const { steps, flight, broken, rewinds } = await readLog(example);
  assert.equal(steps.length, 19);
  assert.equal(rewinds, 0);
  assert.equal(broken, undefined);
  assert.deepEqual((flight.output('quote') as Row).pieces, 12);

  const clean = new Postflight();
  for (const step of orderCompany().steps) await clean.step(step);
  for (const { step } of steps) {
    assert.deepEqual(flight.output(step), clean.output(step), step);
    assert.deepEqual(flight.suspects(step), clean.suspects(step), step);
    assert.deepEqual(flight.plan(step), clean.plan(step), step);
  }
});

test('without rules every suspect is "not sure" and none is cleared', async () => {
  const { flight } = await readLog(example), found = await flight.find('shipping');
  assert.equal(found.suspects.length, 10);
  assert.equal(found.unsure.length, 10);
  assert.deepEqual([found.cleared, found.wrong, found.first], [[], [], []]);
});

test('a foreign log cannot be run again', async () => {
  const { flight } = await readLog(example);
  await flight.rewind('quote', 'fix');
  await assert.rejects(flight.rerun('quote', 'fix', () => 1), /no way to run quote/);
});

test('logs written by this app come back whole, also after a rewind', async () => {
  for (const { steps, fixes } of [orderCompany(), supportCompany()]) {
    const flight = new Postflight(), [step, fix] = Object.entries(fixes)[0]!;
    for (const def of steps) await flight.step(def);
    await flight.rewind(step, 'fix');
    const { ran } = await flight.rerun(step, 'fix', fix.run, { approve: () => true });
    const log = await readLog(logText(flight));
    assert.equal(log.broken, undefined);
    assert.equal(log.rewinds, 1);
    assert.equal(log.steps.length, steps.length + ran.length);
    assert.deepEqual(log.flight.output(step), flight.output(step), 'the first run');
    assert.deepEqual(log.flight.output(`${step} (2)`), flight.output(step, 'fix'), 'the second run');
    assert.ok(!log.flight.suspects(`${step} (2)`).includes(step), 'the new result does not build on the old one');
  }
});

test('a step that runs in a loop keeps every run apart', async () => {
  const { steps, flight } = await readLog(text([
    entry(0, 'task'), entry(1, 'draft', [['task', 0]]), entry(2, 'review', [['draft', 1]]),
    entry(3, 'draft', [['task', 0], ['review', 2]]), entry(4, 'draft (2)'), entry(5, 'send', [['draft', 3]]),
  ]));
  assert.deepEqual(steps.map(({ step }) => step), ['task', 'draft', 'review', 'draft (3)', 'draft (2)', 'send']);
  assert.deepEqual(flight.suspects('draft'), ['task', 'draft']);
  assert.deepEqual(flight.suspects('send'), ['task', 'draft', 'review', 'draft (3)', 'send']);
  assert.equal(flight.output('draft'), 1);
  assert.equal(flight.output('draft (3)'), 3);
});

test('every single change is noticed, with its line', async () => {
  const line = async (log: string) => (await readLog(log)).broken?.line;
  assert.equal(await line(changed(all => { all[6]!.result.pieces = 120; })), 7);
  assert.equal(await line(changed(all => { all[6]!.agent = 'Somebody else'; })), 7);
  assert.equal(await line(changed(all => { all[6]!.extra = 1; })), 7);
  assert.equal(await line(changed(all => { all[18]!.external = true; })), 19);
  assert.equal(await line(changed(all => { all.splice(18, 1); })), undefined, 'a missing end leaves no trace in a chain');
  assert.equal(await line(changed(all => { all.splice(4, 1); all.forEach((row, i) => { row.seq = i; row.reads = []; }); })), 5, 'a missing entry');

  // Somebody changes a result and computes the hashes of that line again: the next line gives it away.
  const forged = rows(), at = 6;
  forged[at]!.result.pieces = 120;
  forged[at]!.out = await sha(forged[at]!.result);
  const { hash: _, result: __, ...body } = forged[at]!;
  forged[at]!.hash = await sha(body);
  assert.equal(await line(text(forged)), at + 2);

  // Every hash computed again, but one step names another result than the one it points to.
  const lied = rows(), reader = lied.findIndex(row => row.reads.length);
  lied[reader]!.reads[0].out = 'something else';
  for (const [i, row] of lied.entries()) {
    row.prev = lied[i - 1]?.hash ?? '0';
    const { hash: _, result: __, ...rest } = row;
    row.hash = await sha(rest);
  }
  assert.equal(await line(text(lied)), reader + 1);
});

test('a log without hashes can be read, but says so', async () => {
  const { broken, flight } = await readLog(text([entry(0, 'a'), entry(1, 'b', [['a', 0]])]));
  assert.deepEqual(broken, { line: 1, missing: true, why: 'It has no complete hashes.' });
  assert.deepEqual(flight.suspects('b'), ['a', 'b']);
});

test('a missing hash does not hide a change', async () => {
  const both = changed(all => { delete all[0]!.hash; all[7]!.result.pieces = 120; });
  assert.deepEqual((await readLog(both)).broken, { line: 8, missing: false, why: 'Its result is not the recorded one.' });
  const hidden = changed(all => { delete all[7]!.hash; all[7]!.agent = 'Somebody else'; });
  assert.deepEqual((await readLog(hidden)).broken, { line: 9, missing: false, why: 'It does not follow the entry before it.' });
  assert.deepEqual((await readLog(changed(all => { delete all[7]!.hash; }))).broken?.line, 8);
  const same = changed(all => { delete all[7]!.hash; all[7]!.result.pieces = 120; });
  assert.equal((await readLog(same)).broken?.missing, false);
  assert.deepEqual((await readLog(changed(all => { delete all[0]!.hash; }))).broken?.missing, true);
});

test('a chain may count from any number, but it has to start at its beginning', async () => {
  const chain = [entry(5, 'a'), entry(9, 'b')];
  for (const [i, row] of chain.entries()) {
    row.out = await sha(row.result);
    row.prev = chain[i - 1]?.hash ?? '0';
    const { result: _, ...body } = row;
    row.hash = await sha(body);
  }
  assert.equal((await readLog(text(chain))).broken, undefined);
  assert.deepEqual((await readLog(text(chain.slice(1)))).broken, { line: 1, missing: false, why: 'Something before it is missing.' });
});

test('a text and a record with the same characters stay apart', async () => {
  const { flight } = await readLog(text([entry(0, 'a', [], { x: 1 }), entry(1, 'b', [], '{"x":1}')]));
  assert.deepEqual([flight.output('a'), flight.output('b')], [{ x: 1 }, '{"x":1}']);
});

test('odd names and results do no harm', async () => {
  const log = `${text([entry(0, '__proto__', [], null), entry(1, 'constructor', [['__proto__', 0]], [1, 'two']), entry(2, 'x', [['constructor', 1]], '')])}
    {"seq":3,"type":"step","step":"y","agent":"y","branch":"main","reads":[],"external":false,"result":{"__proto__":{"a":1}}}`;
  const { flight, steps } = await readLog(log);
  assert.deepEqual(flight.suspects('x'), ['__proto__', 'constructor', 'x']);
  assert.equal(flight.output('__proto__'), null);
  assert.equal(steps.length, 4);
  assert.equal(({} as Row).a, undefined);
});

test('line ends, empty lines and a byte order mark do not matter', async () => {
  const { broken, steps } = await readLog(`\uFEFF${example.replaceAll('\n', '\r\n\r\n')}`);
  assert.equal(broken, undefined);
  assert.equal(steps.length, 19);
});

test('what cannot be read is refused, with the reason and the line', async () => {
  await refused('', /empty/);
  await refused(' \n\n', /empty/);
  await refused('hello', /^Line 1 is not valid JSON/);
  await refused(`${example}{"seq":19`, /^Line 20 is not valid JSON/);
  await refused(JSON.stringify(rows(), null, 2), /one entry per line/);
  await refused(JSON.stringify(rows()), /one entry per line/);
  await refused('7', /^Line 1 is not a log entry/);
  await refused('{"seq":0}', /"type" must be/);
  for (const name of ['seq', 'step', 'agent', 'branch', 'reads', 'external', 'result']) {
    await refused(changed(all => { delete all[3]![name]; }), new RegExp(`^Line 4: "${name}" is missing`));
  }
  await refused(changed(all => { all[3]!.reads = 'email'; }), /^Line 4: "reads" must be a list/);
  await refused(changed(all => { all[3]!.seq = 1.5; }), /^Line 4: "seq" must be a whole number/);
  await refused(changed(all => { all[3]!.step = ' '; }), /^Line 4: "step" must be a text/);
  await refused(changed(all => { all[3]!.reads = [null]; }), /^Line 4: every entry in "reads"/);
  await refused(changed(all => { all[3]!.reads = [{ step: 'email' }]; }), /^Line 4, in "reads": "seq" is missing/);
  await refused(changed(all => { all[3]!.seq = 2; }), /^Line 4: "seq" must be higher/);
  await refused(text([entry(0, 'a', [['b', 1]]), entry(1, 'b')]), /^Line 1 reads "b" from entry 1/);
  await refused(text([entry(0, 'a', [['a', 0]])]), /^Line 1 reads "a" from entry 0/);
  await refused(text([entry(0, 'a'), entry(1, 'b', [['c', 0]])]), /^Line 2 reads "c" from entry 0/);
  await refused(text([{ seq: 0, type: 'rewind', step: 'a', from: 'main', branch: 'b', affected: [] }]), /no step/);
  await refused(text(Array.from({ length: LIMIT.entries + 1 }, (_, i) => entry(i, 'a'))), /up to 2000/);
  await refused(example.replace('"pieces":12', '"pieces":12345678901234567890'), /^Line 8: a number is too large/);
  await refused(changed(all => { all[2]!.traceId = 1; }).replace('"traceId":1', '"traceId":1e400'), /^Line 3: a number is too large/);
  await refused('x'.repeat(LIMIT.bytes + 1), /too large/);
});
