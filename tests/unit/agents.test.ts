import assert from 'node:assert/strict';
import test from 'node:test';
import { type AgentCall, AgentError, agentsReady, type Ask, askFunction, CAREFUL, playback, recorder } from '../../src/ai/call.ts';
import { withModel } from '../../src/ai/company.ts';
import { readCall } from '../../src/ai/jobs.ts';
import { recordings } from '../../src/ai/recordings.ts';
import { kinds, recordedChoices } from '../../src/app/agents.ts';
import { Story, type Way } from '../../src/app/story.ts';
import type { Company } from '../../src/companies/company.ts';
import { type Choice, companies } from '../../src/companies/index.ts';
import { type Json, Postflight, type StepDef } from '../../src/core/index.ts';

type Fields = Record<string, Json>;

/** A made-up model. It follows its instruction, and `other` may answer in its place. Every call has to pass the function. */
const model = (other: (call: AgentCall, right: Json) => Json | undefined = () => undefined) => {
  const calls: AgentCall[] = [];
  const ask: Ask = async sent => {
    const { call } = await readCall(JSON.parse(JSON.stringify(sent)));
    assert.deepEqual(call, sent);
    calls.push(call);
    if (call.task === 'check') return other(call, null) ?? { ok: false, field: 'text', found: (call.result as Fields).text!, why: 'It says something else.' };
    const { steps } = companies.find(({ name }) => name === call.company)!.make({ mistake: !!call.mistaken });
    const right = await steps.find(({ id }) => id === call.step)!.run(call.inputs);
    return other(call, right) ?? right;
  };
  return { ask, calls };
};
const begin = async (company: Company, own = false) => {
  const story = new Story(company, () => {}, new AbortController().signal, async () => {}, own);
  await story.run();
  return story;
};
const toFix = async (story: Story) => {
  story.preview();
  await story.rewind();
};
const approveAll = async (story: Story) => { while (story.drafts.size && !story.halt) await story.approve([...story.drafts.keys()][0]!); };
const cleanRun = async (choice: Choice) => {
  const flight = new Postflight();
  for (const step of choice.make({ mistake: false }).steps) await flight.step(step);
  return flight;
};
const same = (story: Story, clean: Postflight, what = '') => {
  assert.equal(story.allRight, true, what);
  for (const { step } of story.entries) assert.deepEqual(story.output(step), clean.output(step), `${what} ${step}`);
};
const quiet = (t: test.TestContext) => { t.mock.method(console, 'warn', () => {}); t.mock.method(console, 'error', () => {}); };

for (const choice of companies) for (const way of ['instruction', 'check'] as Way[]) {
  test(`${choice.name}: the whole story with a model, fixed with the ${way}`, async () => {
    const { ask, calls } = model(), story = await begin(withModel(choice, { mistake: true }, ask)), cause = Object.keys(choice.make({ mistake: true }).fixes)[0]!;
    assert.equal(calls.length, story.entries.filter(entry => entry.reads.length).length, 'sources do not ask anybody');
    assert.deepEqual(calls.filter(call => call.mistaken).map(call => call.step), [cause]);
    await story.search(story.company.complaint.step);
    assert.equal(story.cause!.step, cause);
    await toFix(story);
    calls.length = 0;
    await story.rerun(way);
    assert.deepEqual(calls.filter(call => call.step === cause).map(call => [!!call.mistaken, !!call.stopped]), way === 'check' ? [[true, false], [false, true]] : [[false, false]]);
    await approveAll(story);
    same(story, await cleanRun(choice));
  });

  test(`${choice.name}: whichever step fails while it runs again, there is a way on (${way})`, async t => {
    quiet(t);
    const clean = await cleanRun(choice), first = await begin(withModel(choice, { mistake: true }, model().ask));
    await first.search(first.company.complaint.step);
    const affected = first.flight!.plan(first.cause!.step).affected;
    for (const broken of affected) for (const how of ['again', 'rule'] as const) {
      let failing = false, left = 2;
      const { ask } = model(call => {
        if (failing && call.step === broken && (how === 'rule' || left-- > 0)) throw new AgentError('visitor');
        return undefined;
      });
      const story = await begin(withModel(choice, { mistake: true }, ask)), what = `${broken}, ${how}`;
      await story.search(story.company.complaint.step);
      await toFix(story);
      failing = true;
      await story.rerun(way);
      const stopped = story.halt;
      await approveAll(story);
      if (!story.halt) { assert.ok(!stopped); same(story, clean, `${what}: its inputs did not change, so it was not asked`); continue; }
      assert.deepEqual([story.phase, story.error, story.allRight, story.halt.step], ['done', '', false, broken], what);
      assert.match(story.halt.why!, /all your AI calls for today/);
      assert.equal(story.looks().get(broken)!.label, 'did not finish');
      const done = story.flight!.log.length;
      await story.goOn(how);
      if (how === 'again') {
        assert.equal(story.halt?.step, broken, 'it may fail more than once');
        await story.goOn(how);
      }
      assert.equal(story.halt, undefined, what);
      assert.ok(story.flight!.log.length >= done);
      await approveAll(story);
      same(story, clean, what);
      const notes = story.flight!.log.filter(entry => entry.type === 'step' && entry.note?.startsWith('fixed rule')).length;
      assert.equal(notes, how === 'rule' && !story.entry(broken).external ? 1 : 0, 'the log says who did it');
      assert.equal(await story.flight!.verify(), true);
    }
  });
}

test('a model that is stopped twice by the new check: again, or the fixed rule', async t => {
  quiet(t);
  let wrong = true;
  const { ask } = model((call, right) => (wrong && call.step === 'quote' ? { ...right as Fields, pieces: 7 } : undefined));
  const story = await begin(withModel(companies[0]!, { mistake: true }, ask));
  await story.search('shipping');
  await toFix(story);
  await story.rerun('check');
  assert.deepEqual(story.halt, { step: 'quote' });
  assert.deepEqual(story.stops.map(({ result }) => (result as Fields).pieces), [7, 7]);
  assert.equal(story.output('order'), undefined, 'nobody read it');
  await story.goOn();
  assert.equal(story.stops.length, 4);
  assert.deepEqual(story.halt, { step: 'quote' });
  wrong = false;
  await story.goOn();
  assert.equal(story.halt, undefined);
  await approveAll(story);
  same(story, await cleanRun(companies[0]!));
});

test('a step that fails after an approval: the approved step stays sent, and it goes on from there', async t => {
  quiet(t);
  let last: () => Json = () => { throw new AgentError('failed'); };
  const twice = ({ a, b }: Fields, out: Json) => ({ ok: out === ((a ?? b) as number) * 2, field: '' });
  const steps: StepDef[] = [
    { id: 'a', agent: 'A', reads: [], run: () => 1, check: () => ({ ok: true }) },
    { id: 'b', agent: 'B', reads: ['a'], external: true, run: () => 5, check: twice },
    { id: 'c', agent: 'C', reads: ['b'], run: ({ b }) => (b === 5 ? 10 : last()), check: twice },
  ];
  const fix = { was: '', now: '', run: () => 2 };
  const story = await begin({ steps, instructions: {}, fixes: { b: fix }, complaint: { step: 'c', from: '', text: () => '' } });
  await story.search('c');
  assert.equal(story.cause!.step, 'b');
  await toFix(story);
  await story.rerun('check');
  await story.approve('b');
  assert.deepEqual([story.halt?.step, story.error, story.drafts.size, story.again.held], ['c', '', 0, []]);
  assert.equal(story.output('b'), 2, 'what was approved is recorded');
  assert.equal(story.hasSpare, false, 'no rule, so only another try');
  last = () => 4;
  await story.goOn();
  assert.deepEqual(story.again, { ran: ['b', 'c'], reused: [], held: [] });
  assert.equal(story.allRight, true);
});

test('a failure in the first run changes nothing and says why', async t => {
  quiet(t);
  let fails = true;
  const { ask } = model(call => { if (fails && call.step === 'order') throw new AgentError('day'); return undefined; });
  const story = await begin(withModel(companies[0]!, { mistake: false }, ask), true);
  assert.deepEqual([story.phase, story.shown, story.entries, story.flight, story.busy], ['ready', 0, [], undefined, false]);
  assert.match(story.error, /All AI calls for today/);
  fails = false;
  await story.run();
  assert.equal(story.phase, 'ran');
  const { flight } = story;
  fails = true;
  await story.breakStep('books', { booked: 1 });
  assert.equal(story.flight, flight, 'the run before is still there');
  assert.deepEqual([story.mistake, story.shown, story.phase], [undefined, 19, 'ran']);
  fails = false;
  await story.breakStep('books', { booked: 1 });
  await story.search('report');
  assert.equal(story.cause!.step, 'books');
  await toFix(story);
  await story.rerun('check');
  same(story, await cleanRun(companies[0]!));
});

test('a step the model got wrong by itself can be fixed too', async () => {
  const { ask, calls } = model((call, right) => (call.step === 'purchase' && !call.careful ? { ...right as Fields, buy: 9 } : undefined));
  const story = await begin(withModel(companies[0]!, { mistake: false }, ask));
  await story.search('purchase');
  assert.equal(story.cause!.step, 'purchase');
  assert.ok(story.fix!.now.endsWith(CAREFUL));
  await toFix(story);
  await story.rerun();
  assert.equal(calls.at(-1)!.careful, true);
  same(story, await cleanRun(companies[0]!));
});

test('a sentence is checked by the model, once, and without an answer it is not sure', async () => {
  let verdict: () => Json = () => { throw new AgentError('visitor'); };
  const { ask, calls } = model(call => (call.task === 'check' ? verdict() : call.step === 'confirmation' ? { text: 'Hello! 120 pieces it is.' } : undefined));
  const story = await begin(withModel(companies[0]!, { mistake: false }, ask)), checks = () => calls.filter(call => call.task === 'check').length;
  await story.search('confirmation');
  assert.deepEqual([story.cause, story.checks.get('confirmation')!.result], [undefined, 'unsure']);
  verdict = () => ({ ok: true, why: 'Right number.' });
  for (let i = 0; i < 2; i++) { story.leaveSearch(); await story.search('confirmation'); }
  assert.deepEqual([story.checks.get('confirmation')!.result, checks()], ['cleared', 2]);
});

test('a run can be recorded and shown again, always labelled', async () => {
  const [choice] = companies as [Choice], { ask, recording } = recorder(model().ask), clean = await cleanRun(choice);
  const go = async (story: Story) => {
    await story.search('shipping');
    await toFix(story);
    await story.rerun();
    await approveAll(story);
    same(story, clean);
  };
  await go(await begin(withModel(choice, { mistake: true }, ask)));
  const [again] = recordedChoices({ Orders: JSON.parse(JSON.stringify(recording)) }) as [Choice];
  assert.match(again.honest!, /^Recorded run\./);
  assert.equal(again.path, '/recorded');
  await go(await begin(again.make({ mistake: true })));
  await assert.rejects(playback({})({ company: 'Orders', step: 'quote', task: 'run', inputs: {} }), AgentError);
  assert.deepEqual(recordings, {}, 'no recording is shipped before a real model has run');
  assert.deepEqual(kinds(choice, false, false).map(({ name }) => name), ['Fixed rules'], 'without Supabase there is no choice');
});

test('the app understands every answer of the function, and stays on rules when in doubt', async () => {
  const seen: [string, RequestInit][] = [];
  const place = (body: unknown, status = 200) => ({ url: 'http://db/', key: 'pub', fetch: (async (url: string, init: RequestInit) => {
    seen.push([url, init]);
    if (body instanceof Error) throw body;
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as typeof fetch });
  const call: AgentCall = { company: 'Orders', step: 'quote', task: 'run', inputs: {} };
  assert.deepEqual(await askFunction(place({ answer: { a: 1 } }))(call), { a: 1 });
  assert.equal(seen[0]![0], 'http://db/functions/v1/agent');
  assert.equal(new Headers(seen[0]![1].headers).get('apikey'), 'pub');
  assert.deepEqual(JSON.parse(String(seen[0]![1].body)), call);
  for (const reason of ['off', 'visitor', 'day', 'bad', 'failed'] as const) await assert.rejects(askFunction(place({ error: reason }, 429))(call), { reason });
  for (const odd of ['<html>', 'null', '{}', { error: 'constructor' }, new Error('offline')]) await assert.rejects(askFunction(place(odd))(call), { reason: 'failed' });
  assert.equal(await agentsReady(place({ ready: true })), true);
  for (const [body, status] of [[{ ready: false }, 200], [{ ready: true }, 500], ['x', 200], [new Error('offline'), 200]] as const) assert.equal(await agentsReady(place(body, status)), false);
});
