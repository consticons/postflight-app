import assert from 'node:assert/strict';
import test from 'node:test';
import { type AgentCall, AgentError, agentsReady, type Ask, askFunction, CAREFUL, departure, playback, recorder } from '../../src/ai/call.ts';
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
      const notes = story.flight!.log.filter(entry => entry.type === 'step' && entry.note?.endsWith('written by the fixed rule')).length;
      assert.equal(notes, how === 'rule' ? 1 : 0, 'the log says who did it');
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
  const story = await begin({ steps, instructions: {}, fixes: { b: fix }, complaint: { step: 'c', from: '', text: () => '', holds: () => true } });
  await story.search('c');
  assert.equal(story.cause!.step, 'b');
  await toFix(story);
  await story.rerun('check');
  await story.approve('b');
  assert.deepEqual([story.halt?.step, story.error, story.drafts.size, story.again.held], ['c', '', 0, []]);
  assert.equal(story.output('b'), 2, 'what was approved is recorded');
  assert.equal(story.hasSpare('c'), false, 'no rule, so only another try');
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
  verdict = () => 'nonsense'; // no answer to work with
  story.leaveSearch();
  await story.search('confirmation');
  assert.deepEqual([story.error, story.checks.get('confirmation')!.result], ['', 'unsure']);
  verdict = () => ({ ok: true, why: 'Right number.' });
  for (let i = 0; i < 2; i++) { story.leaveSearch(); await story.search('confirmation'); }
  assert.deepEqual([story.checks.get('confirmation')!.result, checks()], ['cleared', 3]);
});

test('a draft is checked before anybody approves it, and can be written again or by the fixed rule', async () => {
  let text = 'We confirm 12 pieces.', verdict: Json = { ok: false, field: 'text', found: '', why: 'It is 120 pieces.' };
  const { ask } = model(call => (call.task === 'check' ? verdict : call.step === 'confirmation' ? { text } : undefined));
  const start = async () => {
    const story = await begin(withModel(companies[0]!, { mistake: true }, ask));
    await story.search('shipping');
    await toFix(story);
    await story.rerun();
    return story;
  };
  let story = await start();
  assert.deepEqual([story.draftChecks.get('confirmation')!.result, story.draftChecks.get('shipping')!.result], ['wrong', 'cleared']);
  const sent = story.flight!.log.length;
  text = 'We confirm 120 pieces.';
  await story.goOn('again', 'confirmation');
  assert.deepEqual([story.drafts.get('confirmation'), story.draftChecks.get('confirmation')!.result, story.flight!.log.length], [{ text }, 'cleared', sent]);
  await approveAll(story);
  same(story, await cleanRun(companies[0]!));

  text = 'Yours truly.';
  verdict = { why: '' };
  story = await start();
  assert.equal(story.draftChecks.get('confirmation')!.result, 'unsure');
  await story.goOn('rule', 'confirmation');
  assert.deepEqual([...story.drafts.keys()].sort(), ['confirmation', 'shipping']);
  await approveAll(story);
  same(story, await cleanRun(companies[0]!));
  assert.deepEqual(story.spare, ['confirmation']);
  assert.ok(story.flight!.log.some(entry => entry.type === 'step' && entry.note === 'approved by a person, written by the fixed rule'));
});

test('approved although nobody could check it: said so, and checked again later', async () => {
  let verdict: () => Json = () => { throw new AgentError('visitor'); };
  const { ask } = model(call => (call.task === 'check' ? verdict() : call.step === 'confirmation' ? { text: '120 pieces, promised.' } : undefined));
  const story = await begin(withModel(companies[0]!, { mistake: true }, ask));
  await story.search('shipping');
  await toFix(story);
  await story.rerun();
  await approveAll(story);
  assert.deepEqual([story.allRight, story.onlyUnsure, story.checks.get('confirmation')!.result], [false, true, 'unsure']);
  verdict = () => ({ ok: true, why: '' });
  await story.recheck();
  assert.equal(story.allRight, true);
});

test('nobody complains if the model does not make the prepared mistake', async () => {
  for (const choice of companies) {
    const { ask } = model(call => (call.mistaken ? choice.make({ mistake: false }).steps.find(({ id }) => id === call.step)!.run(call.inputs) as Json : undefined));
    assert.equal((await begin(withModel(choice, { mistake: true }, ask))).complains, false);
    assert.equal((await begin(withModel(choice, { mistake: true }, model().ask))).complains, true);
    assert.equal((await begin(choice.make({ mistake: true }))).complains, true);
  }
});

test('nobody complains about something that did not happen, even if the model makes another mistake', async () => {
  const wrong: Record<string, Fields> = { quote: { total: 1 }, rule: { afterThat: 'store credit' } };
  for (const choice of companies) {
    const { ask } = model((call): Json | undefined => (call.mistaken
      ? { ...choice.make({ mistake: false }).steps.find(({ id }) => id === call.step)!.run(call.inputs) as Fields, ...wrong[call.step] } : undefined));
    const story = await begin(withModel(choice, { mistake: true }, ask)), prepared = Object.keys(story.company.fixes)[0]!;
    await story.search(prepared);
    assert.deepEqual([story.cause?.step, story.complains], [prepared, false]);
  }
});

test('the customer complains whatever the model calls the voucher', async () => {
  const { ask } = model((call, right) => (call.step === 'rule' ? { ...right as Fields, afterThat: 'store credit' } : undefined));
  assert.equal((await begin(withModel(companies[1]!, { mistake: true }, ask))).complains, true);
});

test('fixed rules for the rest write the drafts anew, so the log never credits them with the work of the model', async t => {
  quiet(t);
  let over = false;
  const { ask } = model((call, right): Json | undefined => {
    if (over) throw new AgentError('visitor');
    if (call.task === 'check') return { ok: false, field: 'text', why: '' };
    if (call.step === 'confirmation') return { text: 'Hi, 12 pieces.' };
    return call.step === 'shipping' && !call.mistaken ? { ...right as Fields, pieces: 999 } : undefined;
  });
  const story = await begin(withModel(companies[0]!, { mistake: true }, ask));
  await story.search('quote');
  await toFix(story);
  await story.rerun();
  assert.equal((story.drafts.get('shipping') as Fields).pieces, 999);
  assert.ok(story.draftChecks.get('confirmation')!.why);
  over = true;
  await story.goOn('again', 'confirmation');
  await story.goOn('rules');
  assert.notEqual((story.drafts.get('shipping') as Fields).pieces, 999);
  await approveAll(story);
  same(story, await cleanRun(companies[0]!));
});

test('a reload keeps what the model said about a sentence', async t => {
  quiet(t);
  let over = false;
  const { ask } = model((call): Json | undefined => {
    if (over) throw new AgentError('visitor');
    return call.task === 'check' ? { ok: true, why: '' } : call.step === 'confirmation' ? { text: '120 pieces it is.' } : undefined;
  });
  const story = await begin(withModel(companies[0]!, { mistake: true }, ask));
  await story.search('shipping');
  await toFix(story);
  await story.rerun();
  await story.approve('confirmation');
  over = true;
  const copy = new Story(withModel(companies[0]!, { mistake: true }, ask), () => {}, new AbortController().signal, async () => {});
  await copy.restore(story.save()!);
  await copy.approve('shipping');
  assert.equal(copy.allRight, true);
});

test('the screen says that something happens before the model answers', async () => {
  let busy = 0, slow = false, release = () => {};
  const { ask } = model((call): Json | undefined => (call.task === 'check' ? { why: '' } : call.step === 'confirmation' ? { text: 'Hello.' } : undefined));
  const waiting: Ask = async call => { if (slow) await new Promise<void>(done => { release = done; }); return ask(call); };
  const story: Story = new Story(withModel(companies[0]!, { mistake: true }, waiting), () => { if (story.busy) busy++; }, new AbortController().signal, async () => {});
  await story.run();
  await story.search('shipping');
  await toFix(story);
  await story.rerun();
  for (const work of [() => story.goOn('again', 'confirmation'), () => story.approve('confirmation'), () => story.recheck()]) {
    busy = 0;
    slow = true;
    const done = work();
    assert.ok(busy > 0);
    slow = false;
    await new Promise(next => setTimeout(next));
    release();
    await done;
  }
});

test('the way back from a search does not doubt what was right before', async () => {
  const { ask } = model((call): Json | undefined => (call.task === 'check' ? { why: '' } : call.step === 'confirmation' ? { text: 'Hello.' } : undefined));
  const looks: string[][] = [];
  const story: Story = new Story(withModel(companies[0]!, { mistake: true }, ask), () => {
    looks.push([...story.looks()].filter(([, look]) => look.mark === 'unsure').map(([step]) => step));
  }, new AbortController().signal, async () => {});
  await story.run();
  await story.search('shipping');
  await toFix(story);
  await story.rerun();
  await approveAll(story);
  await story.search('confirmation');
  await story.search('confirmation');
  const copy: Story = new Story(story.company, () => {
    looks.push([...copy.looks()].filter(([, look]) => look.mark === 'unsure').map(([step]) => step));
  }, new AbortController().signal, async () => {});
  await copy.restore(story.save()!);
  for (const one of [story, copy]) {
    looks.length = 0;
    one.leaveSearch();
    while (one.busy) await new Promise(next => setTimeout(next));
    assert.ok(looks.length > 1);
    assert.deepEqual([...new Set(looks.flat())], ['confirmation']);
  }
});

test('used up: fixed rules do all the rest, also after a later rewind, and a reload knows it', async t => {
  quiet(t);
  let over = false;
  const { ask } = model(() => { if (over) throw new AgentError('day'); return undefined; });
  const company = withModel(companies[0]!, { mistake: true }, ask), clean = await cleanRun(companies[0]!);
  const story = await begin(company);
  await story.search('shipping');
  await toFix(story);
  over = true;
  await story.rerun();
  assert.equal(story.halt!.final, true);
  const copy = new Story(company, () => {}, new AbortController().signal, async () => {});
  await copy.restore(story.save()!);
  assert.deepEqual(copy.halt, story.halt);
  for (const one of [story, copy]) {
    await one.goOn('rules');
    assert.equal(one.halt, undefined);
    assert.equal(one.spare.length, 12);
  }
  await approveAll(story);
  same(story, clean);
  const later = new Story(company, () => {}, new AbortController().signal, async () => {});
  await later.restore(story.save()!);
  same(later, clean);
  assert.equal(later.spare.length, 12);
});

test('the same step wrong again: the next fix follows, not the one that did not help', async () => {
  const { ask } = model((call, right) => (call.step === 'quote' ? { ...right as Fields, pieces: 7 } : undefined));
  const company = withModel(companies[0]!, { mistake: true }, ask);
  let story = await begin(company);
  const seen: string[] = [];
  for (let round = 0; round < 3; round++) {
    await story.search('order');
    assert.equal(story.cause!.step, 'quote');
    seen.push(story.fix!.was);
    await toFix(story);
    await story.rerun();
    const next = new Story(company, () => {}, new AbortController().signal, async () => {});
    await next.restore(story.save()!);
    story = next;
  }
  assert.deepEqual(seen, ['Write the quantity from the request into the quote.', company.instructions.quote, `${company.instructions.quote} ${CAREFUL}`]);
  assert.equal(story.checks.get('quote')!.result, 'cleared');
  assert.deepEqual(story.spare, ['quote']);
});

test('a fixed rule is never hidden behind a check, and stays named after a rewind that leaves its step alone', async () => {
  let buy = 0;
  const { ask, calls } = model((call, right) => (call.step === 'quote' ? { ...right as Fields, pieces: 7 }
    : buy && call.step === 'purchase' && !call.careful ? { ...right as Fields, buy } : undefined));
  const story = await begin(withModel(companies[0]!, { mistake: true }, ask));
  for (const way of ['instruction', 'instruction', 'check'] as Way[]) {
    await story.search('order');
    await toFix(story);
    if (way === 'check') { buy = 9; calls.length = 0; }
    await story.rerun(way);
  }
  assert.ok(!calls.some(call => call.step === 'quote'));
  assert.ok(story.flight!.log.some(entry => entry.type === 'step' && entry.step === 'quote' && entry.note?.endsWith('written by the fixed rule')));
  await story.search('purchase');
  assert.equal(story.cause!.step, 'purchase');
  await toFix(story);
  assert.ok(!story.plan!.affected.includes('quote'));
  await story.rerun();
  assert.deepEqual(story.spare, ['quote']);
});

test('random visits always end right, and nothing leaves without a yes', async t => {
  quiet(t);
  let seed = 1;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const any = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)]!;
  for (let visit = 0; visit < 150; visit++) {
    const choice = any(companies), own = random() < .5, what = `visit ${visit}`;
    const { ask } = model((call, right) => {
      if (random() < .12) throw new AgentError(any(['failed', 'visitor'] as const));
      if (call.task === 'check') return any<Json>([{ ok: true, why: '' }, { why: '' }, { ok: false, field: 'text', why: 'x' }]);
      if (random() > .15) return undefined;
      const [field, value] = any(Object.entries(right as Fields));
      return { ...right as Fields, [field]: typeof value === 'number' ? value + 3 : typeof value === 'boolean' ? !value : `${value}!` };
    });
    const company = withModel(choice, { mistake: !own }, ask), said = new Map<string, string>();
    let story = await begin(company, own);
    while (story.phase === 'ready') await story.run();
    const { step } = any(story.entries.filter(entry => story.hasRule(entry.step)));
    const other = (value: Json) => (typeof value === 'number' ? value + 1 : typeof value === 'boolean' ? !value : 'z');
    // The model may have made a mistake here already, so the change starts from what it wrote.
    if (own) while (!story.mistake) await story.breakStep(step, Object.fromEntries(Object.entries(story.output(step) as Fields).map(([key, value]) => [key, other(value)])));
    for (let turn = 0; !(story.phase === 'done' && story.allRight); turn++) {
      assert.ok(turn < 200, `${what} never ends: ${story.phase} ${JSON.stringify([story.halt, story.error, story.again, [...story.checks.values()].filter(check => check.result !== 'cleared'), [...story.drafts.keys()]])}`);
      if (random() < .1) {
        const copy = new Story(company, () => {}, new AbortController().signal, async () => {}, own);
        await copy.restore(story.save()!);
        story = copy;
      }
      const doubt = [...story.drafts.keys()].find(one => story.draftChecks.get(one)!.result !== 'cleared');
      const wrong = [...story.checks.values()].find(check => check.result === 'wrong');
      if (story.phase === 'found') {
        if (!story.cause) { story.leaveSearch(); await story.recheck(); continue; }
        await toFix(story);
        await story.rerun(any(['instruction', 'check'] as const));
      } else if (story.phase === 'fix') await story.rerun();
      else if (story.halt) await story.goOn(turn > 60 ? 'rule' : any(['again', 'rule'] as const));
      else if (wrong) await story.search(wrong.step);
      else if (doubt && random() < .7) await story.goOn(any(['again', 'rule'] as const), doubt);
      else if (story.drafts.size) {
        const one = any([...story.drafts.keys()]);
        said.set(`${story.branch} ${one}`, JSON.stringify(story.drafts.get(one)));
        await story.approve(one);
      } else if (story.phase === 'done') await story.recheck();
      else await story.search(any(story.entries.filter(entry => entry.reads.length)).step);
    }
    const flight = story.flight!, seen = new Set<string>();
    for (const entry of flight.log) if (entry.type === 'step' && entry.external && entry.branch !== 'main') {
      const key = `${entry.branch} ${entry.step}`;
      assert.ok(!seen.has(key), `${what}: ${key} was sent twice`);
      seen.add(key);
      assert.equal(JSON.stringify(flight.blobs.get(entry.out)), said.get(key), `${what}: ${key} was not approved`);
    }
    assert.equal(await flight.verify(), true);
  }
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

test('a call that stops because the page is left is no failure, and is made again if the page stays', async () => {
  let calls = 0;
  const go = (async () => {
    if (++calls === 1) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify({ answer: { text: 'Hello.' } }));
  }) as typeof fetch;
  const place = { url: 'http://x.test', key: 'k', fetch: go }, call: AgentCall = { company: 'Orders', step: 'confirmation', task: 'run', inputs: {} };
  const { leave, pause } = departure(80, 60);
  assert.equal(pause(), undefined, 'nobody has asked to leave');
  leave();
  let settled = false;
  const watched = (answer: Promise<unknown>) => { settled = false; return answer.finally(() => { settled = true; }); };
  const answer = watched(askFunction(place, pause)(call));
  await new Promise(done => setTimeout(done, 30));
  assert.ok(!settled, 'nobody hears of it while the page may still go');
  assert.deepEqual(await answer, { text: 'Hello.' });
  assert.equal(calls, 2);

  calls = 0;
  const late = assert.rejects(watched(askFunction(place, pause)(call)), new AgentError('failed'));
  await new Promise(done => setTimeout(done, 30));
  assert.ok(!settled, 'a reload may take longer, so there is a moment left for the new page');
  await late;
  assert.equal(calls, 1, 'but nobody is asked for ever');

  calls = 0;
  await assert.rejects(askFunction(place)(call), new AgentError('failed'));

  let clock = 0;
  const page = departure(60_000, 0, () => clock);
  page.leave();
  assert.equal(page.pause()?.again, true);
  page.back(0);
  assert.equal(page.pause()?.again, false, 'the page came back');
});
