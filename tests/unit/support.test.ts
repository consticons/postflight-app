import assert from 'node:assert/strict';
import test from 'node:test';
import { runCompany } from '../../src/app/run.ts';
import { Story } from '../../src/app/story.ts';
import { steps, supportCompany } from '../../src/companies/support.ts';
import type { Json, Postflight, StepDef } from '../../src/core/index.ts';

type Fields = Record<string, Json>;

const clean = await runCompany(steps({ mistake: false }));
const checkable = steps({ mistake: false }).filter(step => step.reads.length);

const sameAsClean = (flight: Postflight, branch: string) => {
  for (const { id } of steps()) assert.deepEqual(flight.output(id, branch), clean.output(id), id);
};

/** Other values that a wrong step could have written instead. */
const wrongValues = (value: Json): Json[] => {
  if (typeof value === 'number') return [value + 1, value + 1000, -1];
  if (typeof value === 'boolean') return [!value];
  return ['', 'something else'];
};

/** Runs the clean company with other sources. Returns what every step wrote. */
const withSources = async (sources: Record<string, Fields>) => {
  const flight = await runCompany(steps({ mistake: false }).map((step): StepDef =>
    (sources[step.id] ? { ...step, run: async inputs => ({ ...(await step.run(inputs) as Fields), ...sources[step.id] }) } : step)));
  return (id: string) => flight.output(id);
};

/** Written out by hand from the policy, so that a wrong rule cannot agree with itself. */
const EVERY_RUN = {
  rating: { happy: true },
  request: { item: 'desk lamp', unused: true },
  restock: { item: 'desk lamp', pieces: 1 },
  amount: { amount: 60 },
  clearance: { allowed: true },
};
const EXPECTED: [string, boolean, Record<string, Json>][] = [
  ['with the mistake', true, {
    ...EVERY_RUN,
    rule: { days: 30, countFrom: 'order', afterThat: 'voucher' }, period: { daysPassed: 35 }, decision: { refund: 'voucher' },
    settlement: { method: 'voucher', amount: 60 }, payout: { method: 'voucher', amount: 60 },
    reply: { text: 'We send you a voucher for 60 euros.' }, books: { moneyOut: 0, vouchers: 60 },
  }],
  ['without the mistake', false, {
    ...EVERY_RUN,
    rule: { days: 30, countFrom: 'delivery', afterThat: 'voucher' }, period: { daysPassed: 26 }, decision: { refund: 'money' },
    settlement: { method: 'card', amount: 60 }, payout: { method: 'card', amount: 60 },
    reply: { text: 'We pay 60 euros back to your card.' }, books: { moneyOut: 60, vouchers: 0 },
  }],
];
for (const [name, mistake, expected] of EXPECTED) {
  test(`every step ${name} writes what it should`, async () => {
    const flight = await runCompany(supportCompany({ mistake }).steps);
    assert.deepEqual(Object.fromEntries(checkable.map(({ id }) => [id, flight.output(id)])), expected);
  });
}

test('the rules hold for other customers and policies', async () => {
  const refund = async (sources: Record<string, Fields>) => (await withSources(sources))('decision');
  assert.deepEqual(await refund({ parcel: { delivered: '2026-03-06' } }), { refund: 'money' }, 'day 30 still counts');
  assert.deepEqual(await refund({ parcel: { delivered: '2026-03-05' } }), { refund: 'voucher' }, 'day 31 is too late');

  const strict = await withSources({ policy: { text: 'Within 14 days of order you get your money back, after that a coupon.' } });
  assert.deepEqual(strict('rule'), { days: 14, countFrom: 'order', afterThat: 'coupon' });
  assert.deepEqual([strict('period'), strict('decision')], [{ daysPassed: 35 }, { refund: 'coupon' }]);

  const short = await withSources({ policy: { text: 'Within 7 days of delivery you get your money back, after that a voucher.' }, order: { price: 80 } });
  assert.deepEqual(['rule', 'decision', 'payout', 'reply'].map(short), [
    { days: 7, countFrom: 'delivery', afterThat: 'voucher' }, { refund: 'voucher' }, { method: 'voucher', amount: 80 },
    { text: 'We send you a voucher for 80 euros.' },
  ]);
  const cheap = await withSources({ order: { price: 80 } });
  assert.deepEqual(['payout', 'reply'].map(cheap), [{ method: 'card', amount: 80 }, { text: 'We pay 80 euros back to your card.' }]);
  assert.deepEqual((await withSources({ limits: { perCase: 50 } }))('clearance'), { allowed: false });
  assert.deepEqual((await withSources({ rule: { countFrom: 'somewhere' } }))('period'), { daysPassed: 0 }, 'an unknown day counts nothing');

  const used = await withSources({ message: { text: 'I want to return my red chair. I used it once.' } });
  assert.deepEqual(['request', 'restock', 'decision', 'amount', 'settlement', 'reply', 'books'].map(used), [
    { item: 'red chair', unused: false }, { item: 'red chair', pieces: 0 }, { refund: 'nothing' }, { amount: 0 },
    { method: 'nothing', amount: 0 }, { text: 'We cannot give a refund for this item.' }, { moneyOut: 0, vouchers: 0 },
  ]);

  assert.deepEqual((await withSources({ order: { price: 200 } }))('clearance'), { allowed: true });
  const expensive = await withSources({ order: { price: 201 } });
  assert.deepEqual(['clearance', 'settlement', 'reply', 'books'].map(expensive), [
    { allowed: false }, { method: 'review', amount: 0 }, { text: 'A colleague will look at your case.' }, { moneyOut: 0, vouchers: 0 },
  ]);

  assert.deepEqual((await withSources({ order: { paidBy: 'bank account' } }))('reply'), { text: 'We pay 60 euros back to your bank account.' });
  assert.deepEqual((await withSources({ survey: { stars: 3 } }))('rating'), { happy: false });
});

test('books never record money for a case without a payment', () => {
  const books = steps().find(step => step.id === 'books')!;
  for (const method of ['nothing', 'review']) {
    assert.deepEqual(books.run({ settlement: { method, amount: 60 } }), { moneyOut: 0, vouchers: 0 });
  }
});

test('the support case gives its expected values', async () => {
  const flight = await runCompany(steps());
  assert.equal(flight.log.length, 18);
  assert.deepEqual(flight.output('period'), { daysPassed: 35 });
  assert.deepEqual(flight.output('payout'), { method: 'voucher', amount: 60 });
  assert.deepEqual(flight.output('reply'), { text: 'We send you a voucher for 60 euros.' });

  const found = await flight.find('reply');
  assert.equal(found.suspects.length, 13);
  assert.equal(found.cleared.length, 12);
  assert.deepEqual(found.unsure, []);
  assert.deepEqual(found.first, [{
    step: 'rule', field: 'countFrom', expected: 'delivery', found: 'order', why: 'countFrom: expected delivery, found order',
  }]);
  assert.deepEqual(flight.places('rule', 'countFrom'), [{ step: 'policy', field: 'text' }]);
  assert.ok(flight.places('period', 'daysPassed').some(({ step, field }) => step === 'rule' && field === 'countFrom'));

  assert.deepEqual(flight.plan('rule'), {
    affected: ['rule', 'period', 'decision', 'amount', 'clearance', 'settlement', 'payout', 'reply', 'books'],
    untouched: ['message', 'policy', 'order', 'parcel', 'limits', 'survey', 'rating', 'request', 'restock'],
    alreadySent: ['payout', 'reply'],
  });
});

test('the whole support story: run, looks wrong, search, preview, fix, run again, approve', async () => {
  const story: Story = new Story(supportCompany(), () => {}, new AbortController().signal, async () => {});
  await story.run();
  const { complaint } = story.company;
  assert.equal(complaint.text(step => story.output(step)), 'You wrote: “We send you a voucher for 60 euros.” '
    + 'But my desk lamp arrived only 26 days before I asked. I want my money back.');

  await story.search(complaint.step);
  assert.equal(story.cause?.step, 'rule');
  story.preview();
  assert.equal(story.flight!.log.length, 18, 'a preview writes nothing');
  await story.rewind();
  await story.rerun();
  assert.deepEqual(story.again.held, ['payout', 'reply']);
  assert.equal(story.output('payout'), undefined, 'no money leaves without a yes');
  assert.deepEqual(story.drafts.get('payout'), { method: 'card', amount: 60 });
  assert.deepEqual(story.drafts.get('reply'), { text: 'We pay 60 euros back to your card.' });

  await story.approve('payout');
  await story.approve('reply');
  assert.equal(story.again.ran.length, 8);
  assert.deepEqual(story.again.reused, ['clearance'], 'the amount stayed the same');
  assert.deepEqual(story.again.held, []);
  assert.equal(story.allRight, true);
  assert.deepEqual(story.output('period'), { daysPassed: 26 });
  assert.equal(await story.flight!.verify(), true);
  sameAsClean(story.flight!, story.branch);
});

test('without the mistake nothing is found', async () => {
  for (const { id } of steps()) {
    const found = await clean.find(id);
    assert.deepEqual([found.wrong, found.unsure], [[], []], id);
  }
});

test('sources have no inputs, every other step has a check', () => {
  assert.equal(checkable.length, 12);
  for (const step of steps()) assert.ok(step.check, step.id);
});

for (const { id, run } of checkable) {
  test(`a mistake in ${id} is found and repaired`, async () => {
    for (const [field, value] of Object.entries(clean.output(id) as Fields)) {
      for (const wrong of wrongValues(value)) {
        const what = `${id}.${field} = ${JSON.stringify(wrong)}`;
        const broken = steps({ mistake: false }).map((step): StepDef =>
          (step.id === id ? { ...step, run: async inputs => ({ ...(await run(inputs) as Fields), [field]: wrong }) } : step));
        const flight = await runCompany(broken);

        // It does not matter where somebody notices it.
        for (const noticed of [id, ...flight.descendants(id)]) {
          const { first, unsure } = await flight.find(noticed);
          assert.deepEqual(first.map(({ step, field: at, expected, found }) => [step, at, expected, found]),
            [[id, field, value, wrong]], `${what}, noticed in ${noticed}`);
          assert.deepEqual(unsure, []);
        }

        await flight.rewind(id, 'fix');
        const { held } = await flight.rerun(id, 'fix', run, { approve: () => true });
        assert.deepEqual(held, [], what);
        assert.equal(await flight.verify(), true);
        sameAsClean(flight, 'fix');
      }
    }
  });
}
