import assert from 'node:assert/strict';
import test from 'node:test';
import { Story, type Way } from '../../src/app/story.ts';
import type { Company } from '../../src/companies/company.ts';
import { orderCompany } from '../../src/companies/order.ts';
import { supportCompany } from '../../src/companies/support.ts';
import { type Json, logText, Postflight, readLog, type StepDef, type StopEntry } from '../../src/core/index.ts';

type Result = Record<string, Json>;

const COMPANIES: { name: string; company: (options?: { mistake?: boolean }) => Company }[] = [
  { name: 'order', company: orderCompany }, { name: 'support', company: supportCompany },
];
const WAYS: Way[] = ['instruction', 'check'];

const begin = async (company: Company, own: boolean) => {
  const story = new Story(company, () => {}, new AbortController().signal, async () => {}, own);
  await story.run();
  return story;
};
const stops = ({ log }: Postflight) => log.filter((entry): entry is StopEntry => entry.type === 'stop');
const wrongs = (value: Json): Json[] => typeof value === 'number' ? [value + 1, value === 0 ? 5 : 0]
  : typeof value === 'boolean' ? [!value] : [`${value} (changed)`];

/** From the finished search to the end, the way a visitor clicks. */
const repair = async (story: Story, way: Way) => {
  story.preview();
  await story.rewind();
  await story.rerun(way);
  while (story.drafts.size) await story.approve([...story.drafts.keys()][0]!);
};

for (const { name, company } of COMPANIES) {
  const { steps, instructions } = company({ mistake: false }), withRule = steps.filter(step => step.reads.length && step.check);

  test(`${name}: every step with a rule has an instruction, and no other`, () => {
    assert.deepEqual(Object.keys(instructions).sort(), withRule.map(step => step.id).sort());
  });

  for (const way of WAYS) {
    test(`${name}: the mistake the company brings is repaired with the ${way}`, async () => {
      const story = await begin(company(), false), clean = await begin(company({ mistake: false }), true);
      await story.search(story.company.complaint.step);
      const { step } = story.cause!, wrong = story.output(step);
      await repair(story, way);
      assert.equal(story.allRight, true);
      for (const { id } of steps) assert.deepEqual(story.output(id), clean.output(id), id);
      assert.deepEqual(story.stopped, way === 'check' ? [{ step, result: wrong }] : []);
    });

    for (const { id } of withRule) {
      test(`${name}: a mistake of your own in ${id} is repaired with the ${way}`, async () => {
        const clean = await begin(company({ mistake: false }), true), right = clean.output(id) as Result;
        for (const [field, value] of Object.entries(right)) for (const wrong of wrongs(value)) {
          const what = `${id}.${field} = ${wrong}`, story = await begin(company({ mistake: false }), true), broken = { ...right, [field]: wrong };
          await story.breakStep(id, broken);
          await story.search(story.damaged.at(-1) ?? id);
          assert.equal(story.cause!.step, id, what);
          await repair(story, way);

          assert.equal(story.allRight, true, what);
          const flight = story.flight!;
          for (const step of steps) assert.deepEqual(story.output(step.id), clean.output(step.id), `${what}: ${step.id}`);
          assert.equal(await flight.verify(), true);
          assert.deepEqual(stops(flight).map(stop => [stop.step, stop.branch, flight.blobs.get(stop.out)]),
            way === 'check' ? [[id, story.branch, broken]] : [], `${what}: stopped once, and nothing else`);
          assert.ok(flight.log.every(entry => entry.type !== 'step' || entry.branch === 'main' || entry.reads.every(read => flight.log[read.seq]!.type === 'step')));

          // The fix stays. Next time nothing wrong gets through, from the first run on.
          const next = new Postflight();
          for (const step of steps) await next.step(flight.defs.get(step.id)!);
          for (const step of steps) assert.deepEqual(next.output(step.id), clean.output(step.id), `${what}, next time: ${step.id}`);
          assert.equal(stops(next).length, way === 'check' ? 1 : 0, what);
        }
      });
    }
  }
}

test('the check gives the numbers of SPEC.md too', async () => {
  const story = await begin(orderCompany(), false);
  await story.search('shipping');
  story.preview();
  await story.rewind();
  await story.rerun('check');
  assert.deepEqual(story.again.held, ['confirmation', 'shipping'], 'nothing leaves without a yes');
  assert.equal((story.stopped[0]!.result as Result).pieces, 12);
  await story.approve('confirmation');
  await story.approve('shipping');
  assert.deepEqual([story.again.ran.length, story.again.reused.length], [11, 1]);
  assert.deepEqual(story.previous('quote'), { item: 'M8 bracket', pieces: 12, unitPrice: 4, total: 48 });
});

test('a wrong text that would leave the company is stopped once, while the draft waits', async () => {
  const story = await begin(supportCompany({ mistake: false }), true);
  await story.breakStep('payout', { method: 'card', amount: 6000 });
  await story.search('payout');
  story.preview();
  await story.rewind();
  await story.rerun('check');
  assert.deepEqual(story.again.held, ['payout']);
  assert.deepEqual(story.drafts.get('payout'), { method: 'card', amount: 60 });
  assert.equal(stops(story.flight!).length, 1);
  await story.approve('payout');
  assert.equal(stops(story.flight!).length, 1);
  assert.equal(story.allRight, true);
});

/* ---------- The core alone ---------- */

const source: StepDef = { id: 'a', agent: 'A', reads: [], run: () => 1 };
const wrong: StepDef = {
  id: 'b', agent: 'B', reads: ['a'], run: () => 5, external: true,
  check: ({ a }, b) => (b === (a as number) * 2 ? { ok: true } : { ok: false, why: 'not double', expected: (a as number) * 2 }),
};

test('the agent hears what did not match, and an old result is not reused once a check was added', async () => {
  const flight = new Postflight(), heard: Json[] = [];
  await flight.step(source);
  await flight.step(wrong);
  await flight.step({ id: 'c', agent: 'C', reads: [], run: () => 0 });
  await flight.rewind('b', 'one');
  const retry: StepDef['retry'] = (_, stopped, verdict) => { heard.push(stopped, verdict.why!); return verdict.expected!; };
  assert.deepEqual((await flight.rerun('b', 'one', { retry })).held, ['b']);
  await flight.rewind('c', 'two', 'one');
  assert.deepEqual((await flight.rerun('c', 'two', () => 1)).held, ['b'], 'not taken from before the check');
  assert.equal(await flight.draft('b', 'two'), 2);
  assert.deepEqual(heard, [5, 'not double']);
});

test('a second wrong try is stopped too, and nothing is built on it', async () => {
  const flight = new Postflight();
  await flight.step(source);
  await flight.step({ ...wrong, external: false });
  await flight.step({ id: 'c', agent: 'C', reads: ['b'], run: ({ b }) => b! });
  await flight.rewind('b', 'fix');
  await assert.rejects(flight.rerun('b', 'fix', { retry: () => 6 }), /stopped b twice/);
  assert.deepEqual(stops(flight).map(stop => flight.blobs.get(stop.out)), [5, 6]);
  assert.deepEqual([flight.output('b', 'fix'), flight.output('c', 'fix')], [undefined, undefined]);
  assert.equal(await flight.verify(), true);
  await flight.rerun('b', 'fix', { retry: () => 2 });
  assert.equal(flight.output('c', 'fix'), 2);
});

test('a check can only be added where there is one', async () => {
  const flight = new Postflight();
  await flight.step(source);
  await flight.rewind('a', 'fix');
  await assert.rejects(flight.rerun('a', 'fix', { retry: () => 1 }), /no check/);
});

test('a log with a stopped result can be loaded again, and a change to it is noticed', async () => {
  const story = await begin(orderCompany(), false);
  await story.search('shipping');
  await repair(story, 'check');
  const text = logText(story.flight!), log = await readLog(text);
  assert.deepEqual([log.broken, log.stops, log.rewinds, log.steps.length], [undefined, 1, 1, 30]);
  assert.deepEqual(log.flight.output('quote (2)'), story.output('quote'));
  const lines = text.split('\n'), at = lines.findIndex(line => line.includes('"type":"stop"'));
  lines[at] = lines[at]!.replace('"pieces":12', '"pieces":13');
  assert.equal((await readLog(lines.join('\n'))).broken!.line, at + 1);
});
