import assert from 'node:assert/strict';
import test from 'node:test';
import { Story, type Way } from '../../src/app/story.ts';
import type { Company } from '../../src/companies/company.ts';
import { orderCompany } from '../../src/companies/order.ts';
import { supportCompany } from '../../src/companies/support.ts';
import { checkLog, type Json, logText, Postflight, readLog, sha, type StepDef } from '../../src/core/index.ts';

const begin = (company: Company, own: boolean) => new Story(company, () => {}, new AbortController().signal, async () => {}, own);
type Make = (options?: { mistake?: boolean }) => Company;

/** Saves, and goes on in a new story with a newly built company, as after a reload. */
const reload = async (story: Story, make: Make) => {
  const text = story.save()!, next = begin(make({ mistake: !story.own }), story.own);
  await next.restore(text);
  assert.equal(next.save(), text, 'nothing gets lost');
  assert.equal(next.error, '');
  assert.deepEqual([...next.looks()], [...story.looks()]);
  assert.deepEqual([next.damaged, next.stopped, next.fix?.was, next.cause], [story.damaged, story.stopped, story.fix?.was, story.cause]);
  return next;
};

for (const [name, make] of [['order', orderCompany], ['support', supportCompany]] as const) {
  for (const own of [false, true]) for (const way of ['instruction', 'check'] as Way[]) {
    test(`${name}, ${own ? 'own mistake' : 'guided'}, ${way}: a reload after every action changes nothing`, async () => {
      const actions: ((story: Story) => unknown)[] = [
        story => story.run(),
        ...(own ? [(story: Story) => {
          const step = story.entries.find(entry => story.hasRule(entry.step))!.step, right = story.output(step) as Record<string, Json>;
          return story.breakStep(step, Object.fromEntries(Object.entries(right).map(([key, value]) => [key, typeof value === 'number' ? value + 1 : typeof value === 'boolean' ? !value : `${value}!`])));
        }] : []),
        story => story.show(story.company.complaint.step),
        story => story.read(true),
        story => story.read(false),
        story => story.search(story.damaged.at(-1) ?? story.mistake?.step ?? story.company.complaint.step),
        story => story.preview(),
        story => story.rewind(),
        story => story.rerun(way),
        ...Array.from({ length: 3 }, () => (story: Story) => story.drafts.size ? story.approve([...story.drafts.keys()][0]!) : undefined),
        story => story.search(story.company.complaint.step),
        story => story.leaveSearch(),
      ];
      const straight = begin(make({ mistake: !own }), own);
      let story = begin(make({ mistake: !own }), own);
      for (const action of actions) {
        await action(straight);
        await action(story);
        await new Promise(done => setTimeout(done)); // leaveSearch goes on by itself
        assert.equal(story.save(), straight.save());
        story = await reload(story, make);
      }
      assert.equal(story.allRight, true);
      assert.equal(await story.flight!.verify(), true);
    });
  }
}

test('after a reload the core still knows what may be reused', async () => {
  const { steps, fixes } = orderCompany(), run = fixes.quote!.run;
  const make = async () => {
    const flight = new Postflight();
    for (const step of steps) await flight.step(step);
    await flight.rewind('quote', 'a');
    await flight.rerun('quote', 'a', run, { approve: () => true });
    return flight;
  };
  const again = async (flight: Postflight) => {
    await flight.rewind('request', 'b', 'a');
    return flight.rerun('request', 'b', steps.find(({ id }) => id === 'request')!.run, { approve: () => true });
  };
  const straight = await make(), saved = JSON.parse(JSON.stringify(straight.snapshot()));
  const ways = new Map<string, StepDef[]>(steps.map(def => [def.id, [def]]));
  ways.get('quote')!.push({ ...ways.get('quote')![0]!, run });
  const restored = Postflight.restore(saved, ways), expected = await again(straight);
  assert.deepEqual(await again(restored), expected);
  assert.ok(expected.reused.includes('quote') && expected.reused.includes('shipping'));
  assert.deepEqual(restored.snapshot(), straight.snapshot());
});

test('nothing is saved while something runs, or before', async () => {
  const company = orderCompany(), seen: (string | undefined)[] = [];
  const story: Story = new Story(company, () => { if (story.busy) seen.push(story.save()); }, new AbortController().signal, async () => {});
  assert.equal(story.save(), undefined);
  await story.run();
  assert.equal(seen.length, 19);
  assert.ok(seen.every(text => text === undefined));
  assert.ok(story.save());
});

test('a changed save opens, says so, and the check names the entry', async () => {
  const story = begin(orderCompany(), false);
  await story.run();
  assert.equal(await story.inspect(), undefined);
  for (const [from, to, line] of [['"pieces":12,', '"pieces":13,', 8], ['"agent":"Quote agent"', '"agent":"Nobody"', 8], ['12 boxes', '99 boxes', 1]] as const) {
    const text = story.save()!, changed = text.replace(from, to), next = begin(orderCompany(), false);
    assert.notEqual(changed, text);
    await next.restore(changed);
    assert.equal(next.altered, true);
    assert.equal((await next.inspect())?.line, line, to);
  }
});

test('a change outside the log is refused, because the check could not show it', async () => {
  const story = begin(orderCompany(), false);
  await story.run();
  await assert.rejects(begin(orderCompany(), false).restore(story.save()!, false), /outside the log/);
});

test('a save that does not fit is refused', async () => {
  const story = begin(orderCompany(), false);
  await story.run();
  const text = story.save()!;
  await assert.rejects(begin(supportCompany(), false).restore(text));
  await assert.rejects(begin(orderCompany(), false).restore('{'));
  await assert.rejects(begin(orderCompany(), false).restore(text.replace('"version":1', '"version":0')), /version 0/);
  const cut = JSON.parse(text);
  cut.flight.log.pop();
  await assert.rejects(begin(orderCompany(), false).restore(JSON.stringify(cut)));
});

test('checkLog finds every kind of change in every entry', async () => {
  const story = begin(orderCompany(), false);
  await story.run();
  await story.search('shipping');
  story.preview();
  await story.rewind();
  await story.rerun('check');
  const { log, blobs } = story.flight!;
  for (const [i, entry] of [...log].entries()) {
    log[i] = { ...entry, branch: 'other' };
    assert.equal((await checkLog(story.flight!))?.line, i + 1);
    log[i] = entry;
    if (entry.type === 'rewind') continue;
    const content = blobs.get(entry.out)!, first = log.findIndex(other => other.type !== 'rewind' && other.out === entry.out) + 1;
    blobs.set(entry.out, { ...content as Record<string, Json>, extra: 1 });
    assert.equal((await checkLog(story.flight!))?.line, first);
    blobs.delete(entry.out);
    assert.equal((await checkLog(story.flight!))?.line, first);
    blobs.set(entry.out, content);
  }
  for (const [i, change] of [[9, { seq: 1 }], [7, { hash: undefined, agent: 'Nobody' }], [7, { result: 1 }], [20, { prev: '0' }]] as const) {
    const entry = log[i]!;
    log[i] = { ...entry, ...change } as typeof entry;
    assert.equal((await checkLog(story.flight!))?.line, i + 1, JSON.stringify(change));
    log[i] = entry;
  }
  const [gone] = log.splice(5, 1);
  assert.equal((await checkLog(story.flight!))?.line, 6);
  log.splice(5, 0, gone!);
  assert.equal(await checkLog(story.flight!), undefined);
});

test('a number and the same digits as text are not the same', async () => {
  assert.notEqual(await sha(12), await sha('12'));
  assert.notEqual(await sha({ x: 1 }), await sha('{"x":1}'));
  const flight = new Postflight(), write = (id: string, value: Json): StepDef => ({ id, agent: id, reads: [], run: () => value });
  await flight.step(write('number', 12));
  await flight.step(write('text', '12'));
  assert.deepEqual([flight.output('number'), flight.output('text')], [12, '12'], 'each comes back as it was written');
  const text = logText(flight);
  assert.equal((await readLog(text)).broken, undefined);
  assert.deepEqual((await readLog(text.replace('"result":12}', '"result":"12"}'))).broken, { line: 1, missing: false, why: 'Its result is not the recorded one.' });
});
