import assert from 'node:assert/strict';
import test from 'node:test';
import { Story } from '../../src/app/story.ts';
import { highlight } from '../../src/app/text.ts';
import { orderCompany, steps } from '../../src/companies/order.ts';
import { Postflight, type StepDef } from '../../src/core/index.ts';

const begin = (company = orderCompany(), onChange: (story: Story) => void = () => {}, signal = new AbortController().signal) => {
  const story: Story = new Story(company, () => onChange(story), signal, async () => {});
  return story;
};
const marked = (story: Story, mark: string) => [...story.looks()].filter(([, look]) => look.mark === mark).map(([step]) => step);

test('the whole story: run, looks wrong, search, preview, fix, run again, approve', async () => {
  const counts: number[] = [];
  const story = begin(orderCompany(), now => { if (now.phase === 'searching') counts.push(now.possible); });
  await story.run();
  assert.equal(story.phase, 'ran');
  assert.equal(story.shown, 19);
  const { complaint } = story.company;
  assert.equal(complaint.text(step => story.output(step)), 'We ordered 12 boxes. Only 2 arrived.');

  await story.search(complaint.step);
  assert.deepEqual([...new Set(counts)], [10, 9, 8, 7, 6, 5, 4, 3, 2, 1], 'one less with every cleared step');
  assert.equal(story.cause?.step, 'quote');
  assert.deepEqual(marked(story, 'wrong'), ['quote']);
  assert.equal(marked(story, 'cleared').length, 9);
  assert.equal(marked(story, 'out').length, 9);
  assert.deepEqual(story.places('quote', 'pieces').map(place => `${place.step}.${place.field}`),
    ['request.quantity', 'request.unit', 'catalogue.piecesPerBox']);
  assert.deepEqual(story.origins('quote', 'pieces'), [{ via: 'request', step: 'email', field: 'text', words: [12, 'box'] }]);

  const before = story.flight!.log.length;
  story.preview();
  assert.deepEqual([story.proposal!.affected.length, story.proposal!.untouched.length, story.proposal!.alreadySent.length], [12, 7, 2]);
  assert.equal(story.flight!.log.length, before, 'a preview writes nothing');
  assert.equal(story.flight!.branches.size, 1);

  await story.rewind();
  assert.equal(marked(story, 'gone').length, 12);
  await story.rerun();
  assert.deepEqual(story.again.held, ['confirmation', 'shipping']);
  assert.equal(story.output('shipping'), undefined, 'nothing leaves without a yes');
  assert.equal(story.allRight, false);
  assert.deepEqual(story.drafts.get('confirmation'), { text: 'We confirm 120 pieces.' });

  await story.approve('confirmation');
  assert.deepEqual(story.again.held, ['shipping']);
  await story.approve('shipping');
  assert.deepEqual([story.again.ran.length, story.again.reused.length, story.again.held.length], [11, 1, 0]);
  assert.equal(story.allRight, true);
  assert.equal(marked(story, 'right').length, 12);
  assert.equal(await story.flight!.verify(), true);

  const clean = new Postflight();
  for (const step of steps({ mistake: false })) await clean.step(step);
  for (const { step } of story.entries) assert.deepEqual(story.output(step), clean.output(step), step);

  await story.search('report');
  assert.equal(story.cause, undefined, 'nothing is wrong any more');
  story.leaveSearch();
  assert.equal(story.phase, 'done');
});

test('a step without a check is shown as not sure', async () => {
  const company = orderCompany();
  const story = begin({ ...company, steps: company.steps.map(step => (step.id === 'quote' ? { ...step, check: undefined } as unknown as StepDef : step)) });
  await story.run();
  await story.search('shipping');
  assert.equal(story.cause, undefined);
  assert.equal(story.looks().get('quote')!.mark, 'unsure');
  assert.equal(story.possible, 1, 'never silently cleared');
});

test('leaving stops the search, and a failing step is reported', async t => {
  const leave = new AbortController();
  const story = begin(orderCompany(), now => { if (now.checks.size === 3) leave.abort(); }, leave.signal);
  await story.run();
  await story.search('shipping');
  assert.equal(story.checks.size, 3);

  t.mock.method(console, 'error', () => {});
  const broken = orderCompany();
  const failing = begin({ ...broken, steps: broken.steps.map(step => (step.id === 'order' ? { ...step, run: () => { throw new Error('no'); } } : step)) });
  await failing.run();
  assert.equal(failing.phase, 'ready');
  assert.match(failing.error, /did not work/);
  assert.equal(failing.busy, false);
});

test('approving records exactly the approved content, once', async () => {
  const flight = new Postflight(), company = orderCompany();
  for (const step of company.steps) await flight.step(step);
  await flight.rewind('quote', 'fix');
  await flight.rerun('quote', 'fix', company.fixes.quote!.run);
  await flight.approve('confirmation', 'fix', { text: 'seen by a person' });
  assert.deepEqual(flight.output('confirmation', 'fix'), { text: 'seen by a person' });
  await assert.rejects(flight.approve('confirmation', 'fix', { text: 'again' }), /already has a result/);
  await assert.rejects(flight.approve('quote', 'main', {}), /already has a result/);
});

test('highlight finds the place in the source', () => {
  assert.deepEqual(highlight('Please send 12 boxes, not 120.', ['12', 'box']),
    [['Please send ', false], ['12 boxes', true], [', not 120.', false]]);
  assert.deepEqual(highlight('a+b', []), [['a+b', false]]);
});

test('two mistakes: held steps wait through a second rewind, and every way back works', async () => {
  const company = orderCompany(), picking = company.steps.find(step => step.id === 'picking')!;
  const story = begin({
    ...company,
    steps: company.steps.map(step => (step === picking ? { ...step, run: ({ order }) => ({ pieces: (order as { pieces: number }).pieces, boxes: 1 }) } : step)),
    fixes: { ...company.fixes, picking: { was: '', now: '', run: picking.run } },
  });
  await story.run();
  await story.search('shipping');
  assert.equal(story.cause?.step, 'quote');
  story.preview();
  await story.rewind();
  await story.rerun();
  assert.deepEqual(story.again.held, ['confirmation', 'shipping']);
  assert.equal(story.looks().get('picking')!.mark, 'wrong');

  await story.search('picking');
  assert.equal(story.cause?.step, 'picking');
  story.preview();
  story.leavePreview();
  story.leaveSearch();
  await new Promise(done => setTimeout(done));
  assert.equal(story.phase, 'done');
  assert.equal(story.plan!.affected.length, 12, 'the finished rewind is still known');

  await story.search('picking');
  story.preview();
  await story.rewind();
  assert.deepEqual(story.plan!.affected, ['confirmation', 'picking', 'shipping']);
  await story.rerun();
  assert.deepEqual(story.again.held, ['confirmation', 'shipping']);
  assert.deepEqual(story.previous('confirmation'), { text: 'We confirm 12 pieces.' });
  await story.approve('shipping');
  await story.approve('confirmation');
  assert.equal(story.allRight, true);
  const clean = new Postflight();
  for (const step of steps({ mistake: false })) await clean.step(step);
  for (const { step } of story.entries) assert.deepEqual(story.output(step), clean.output(step), step);
});

test('rewinding a second time further back runs everything again in the right order', async () => {
  const flight = new Postflight(), company = orderCompany(), run = company.fixes.quote!.run;
  for (const step of company.steps) await flight.step(step);
  await flight.rewind('quote', 'a');
  await flight.rerun('quote', 'a', run);
  await flight.rewind('request', 'b', 'a');
  const again = await flight.rerun('request', 'b', () => ({ item: 'M8 bracket', quantity: 5, unit: 'box' }), { approve: () => true });
  assert.deepEqual(again.held, []);
  assert.deepEqual(flight.output('confirmation', 'b'), { text: 'We confirm 50 pieces.' }, 'the fix of the quote is kept');
  assert.equal(flight.pending('b').length, 0);
});

test('running again twice on one branch takes the second fix', async () => {
  const flight = new Postflight(), company = orderCompany(), wrong = company.steps.find(step => step.id === 'quote')!.run;
  for (const step of company.steps) await flight.step(step);
  await assert.rejects(flight.rerun('quote', 'main', wrong), /rewind before/);
  await flight.rewind('quote', 'a');
  await flight.rerun('quote', 'a', wrong, { approve: () => true });
  await flight.rerun('quote', 'a', company.fixes.quote!.run, { approve: () => true });
  assert.deepEqual(flight.output('confirmation', 'a'), { text: 'We confirm 120 pieces.' });
});

test('a fixed step that still waits is not replaced by its old wrong result', async () => {
  const flight = new Postflight(), company = orderCompany(), good = company.steps.find(step => step.id === 'confirmation')!;
  for (const step of company.steps) await flight.step(step === good ? { ...step, run: () => ({ text: 'wrong' }) } : step);
  await flight.rewind('confirmation', 'a');
  assert.deepEqual((await flight.rerun('confirmation', 'a', good.run)).held, ['confirmation']);
  await flight.rewind('newsletter', 'b', 'a');
  const again = await flight.rerun('newsletter', 'b', () => ({ title: 'Spring news' }));
  assert.deepEqual([again.reused, again.held], [[], ['confirmation']]);
});

test('running again on one branch still knows what was sent there', async () => {
  const flight = new Postflight(), company = orderCompany(), wrong = company.steps.find(step => step.id === 'quote')!.run;
  for (const step of company.steps) await flight.step(step);
  await flight.rewind('quote', 'a');
  await flight.rerun('quote', 'a', company.fixes.quote!.run, { approve: () => true });
  const again = await flight.rerun('quote', 'a', wrong);
  assert.ok(again.held.includes('confirmation'));
  assert.deepEqual(flight.previous('confirmation', 'a'), { text: 'We confirm 120 pieces.' });
});
