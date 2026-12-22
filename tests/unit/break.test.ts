import assert from 'node:assert/strict';
import test from 'node:test';
import { Story } from '../../src/app/story.ts';
import type { Company } from '../../src/companies/company.ts';
import { orderCompany } from '../../src/companies/order.ts';
import { supportCompany } from '../../src/companies/support.ts';
import type { Json } from '../../src/core/index.ts';

/** Every company without a mistake, and how many of its steps have a rule. A new company only needs a line here. */
const COMPANIES: { name: string; company: () => Company; rules: number }[] = [
  { name: 'order', company: () => orderCompany({ mistake: false }), rules: 14 },
  { name: 'support', company: () => supportCompany({ mistake: false }), rules: 12 },
];

type Result = Record<string, Json>;

const begin = async (company: Company) => {
  const story = new Story(company, () => {}, new AbortController().signal, async () => {}, true);
  await story.run();
  return story;
};

/** Wrong values a visitor could type in place of this one. */
const wrongs = (value: Json): Json[] => {
  if (typeof value === 'number') return [value + 1, value === 0 ? 5 : 0, -3, 2.5, 1_000_000];
  if (typeof value === 'boolean') return [!value];
  return [`${value} (changed)`, 'x'];
};

for (const { name, company, rules } of COMPANIES) {
  const { steps } = company(), withRule = steps.filter(step => step.reads.length && step.check);

  test(`${name}: ${rules} steps have a rule, and nothing is wrong at first`, async () => {
    assert.equal(withRule.length, rules);
    const story = await begin(company());
    for (const { id } of steps) {
      assert.equal(story.canBreak(id), withRule.some(step => step.id === id), id);
      assert.equal((await story.flight!.check(id)).result, 'cleared', id);
    }
  });

  for (const { id, run } of withRule) {
    test(`${name}: a mistake of your own in ${id} is found from every result built on it`, async () => {
      const clean = await begin(company()), right = clean.output(id) as Result;
      for (const [field, value] of Object.entries(right)) for (const wrong of wrongs(value)) {
        const what = `${id}.${field} = ${wrong}`, story = await begin(company());
        await story.breakStep(id, { ...right, [field]: wrong });
        assert.equal(story.phase, 'ran', what);
        assert.deepEqual(story.output(id), { ...right, [field]: wrong }, what);
        const built = story.flight!.descendants(id);
        assert.ok(story.damaged.every(step => built.has(step)), what);

        for (const end of [id, ...built]) {
          await story.search(end);
          assert.deepEqual(story.found!.wrong.map(found => found.step), [id], `${what}, seen from ${end}`);
          assert.equal(story.cause!.step, id);
          assert.deepEqual([story.cause!.field, story.cause!.expected, story.cause!.found], [field, value, wrong], what);
          assert.equal(story.found!.unsure.length, 0, what);
          story.leaveSearch();
        }

        // Only what built on it runs again, and then everything is as if nothing had happened.
        const flight = story.flight!, back = await flight.rewind(id, 'fix');
        const again = await flight.rerun(id, 'fix', run, { approve: () => true });
        assert.equal(again.ran.length + again.reused.length, back.affected.length, what);
        for (const step of steps) assert.deepEqual(flight.output(step.id, 'fix'), clean.output(step.id), `${what}: ${step.id}`);
        assert.equal(await flight.verify(), true);
      }
    });
  }
}

/** Written out by hand, so that a step that ignores what it read is noticed. */
const SPREADS: [() => Company, string, Result, string[]][] = [
  [() => orderCompany({ mistake: false }), 'quote', { pieces: 12 }, ['contract', 'order', 'confirmation', 'purchase', 'picking', 'shipping']],
  [() => orderCompany({ mistake: false }), 'invoice', { total: 1 }, ['books', 'report']],
  [() => orderCompany({ mistake: false }), 'credit', { approved: false }, ['release', 'picking', 'shipping']],
  [() => supportCompany({ mistake: false }), 'rule', { countFrom: 'order' }, ['period', 'decision', 'settlement', 'payout', 'reply', 'books']],
];
for (const [company, step, change, expected] of SPREADS) {
  test(`a mistake in ${step} changes exactly the results that depend on it`, async () => {
    const story = await begin(company());
    await story.breakStep(step, { ...story.output(step) as Result, ...change });
    assert.deepEqual(story.damaged, expected);
  });
}

test('several wrong fields in one step are still one cause', async () => {
  const story = await begin(orderCompany({ mistake: false }));
  await story.breakStep('quote', { item: 'nut', pieces: 7, unitPrice: 1, total: 2 });
  await story.search('report');
  assert.deepEqual(story.found!.wrong.map(found => found.step), ['quote']);
});

test('sources, unchanged results and a second mistake are refused', async () => {
  const story = await begin(orderCompany({ mistake: false }));
  const log = story.flight!.log;
  await story.breakStep('catalogue', { item: 'M8 bracket', piecesPerBox: 1, unitPrice: 4 });
  await story.breakStep('purchase', story.output('purchase')!);
  assert.equal(story.mistake, undefined);
  assert.equal(story.flight!.log, log, 'nothing ran again');

  await story.breakStep('purchase', { buy: 500 });
  await story.breakStep('invoice', { total: 1 });
  assert.equal(story.mistake!.step, 'purchase');
  assert.deepEqual(story.damaged, []);
  assert.deepEqual(story.output('invoice'), { total: 480 });
});

test('a step without a check cannot be broken', async () => {
  const company = orderCompany({ mistake: false });
  const story = await begin({ ...company, steps: company.steps.map(step => (step.id === 'invoice' ? { id: step.id, agent: step.agent, reads: step.reads, run: step.run } : step)) });
  assert.equal(story.canBreak('invoice'), false);
  assert.equal(story.canBreak('books'), true);
});

test('the guided story cannot be broken, and a mistake of your own has its own fix', async () => {
  const guided = new Story(orderCompany(), () => {}, new AbortController().signal, async () => {});
  await guided.run();
  assert.equal(guided.canBreak('purchase'), false);

  const story = await begin(orderCompany({ mistake: false }));
  await story.breakStep('quote', { ...story.output('quote') as Result, pieces: 77 });
  await story.search('report');
  assert.equal(story.cause!.step, 'quote');
  assert.deepEqual([story.fix!.was, story.fix!.now], ['Whatever you read, write pieces 77.', story.company.instructions.quote]);
});

test('a mistake that makes a later step fail leaves everything as it was', async t => {
  t.mock.method(console, 'error', () => {});
  const company = orderCompany({ mistake: false });
  const story = await begin({ ...company, steps: company.steps.map(step => (step.id === 'books'
    ? { ...step, run: i => { if ((i.invoice as Result).total === 1) throw new Error('no'); return step.run(i); } } : step)) });
  await story.breakStep('invoice', { total: 1 });
  assert.match(story.error, /did not work/);
  assert.equal(story.mistake, undefined);
  assert.deepEqual(story.output('invoice'), { total: 480 });
  assert.equal(story.canBreak('invoice'), true);
});
