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
  assert.deepEqual([story.plan!.affected.length, story.plan!.untouched.length, story.plan!.alreadySent.length], [12, 7, 2]);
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
