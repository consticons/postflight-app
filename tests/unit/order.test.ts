import assert from 'node:assert/strict';
import test from 'node:test';
import { quoteFix, steps } from '../../src/companies/order.ts';
import { Postflight, type StepDef } from '../../src/core/index.ts';

test('the order case gives the numbers in docs/SPEC.md', async () => {
  const flight = new Postflight(), company = steps();
  for (const step of company) await flight.step(step);
  assert.equal(company.length, 19);

  const found = await flight.find('shipping');
  assert.equal(found.suspects.length, 10);
  assert.equal(found.cleared.length, 9);
  assert.deepEqual(found.first, [{
    step: 'quote', field: 'pieces', expected: 120, found: 12, why: '12 box, 10 pieces each: pieces: expected 120, found 12',
    also: [{ field: 'total', expected: 480, found: 48 }],
  }]);

  const back = await flight.rewind('quote', 'fix');
  assert.equal(back.affected.length, 12);
  assert.equal(back.untouched.length, 7);
  assert.equal(back.alreadySent.length, 2);

  const again = await flight.rerun('quote', 'fix', quoteFix as unknown as StepDef['run'], { approve: () => true });
  assert.equal(again.ran.length, 11);
  assert.equal(again.reused.length, 1);
  assert.equal(again.held.length, 0);
  assert.equal(await flight.verify(), true);
});

test('rewinding a step that never ran fails before anything is written', async () => {
  const flight = new Postflight();
  for (const step of steps()) await flight.step(step);
  await assert.rejects(flight.rewind('nope', 'fix'), /nope has no result/);
  assert.equal(flight.log.length, 19);
  assert.equal(flight.branches.has('fix'), false);
});
