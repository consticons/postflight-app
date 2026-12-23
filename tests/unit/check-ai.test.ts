import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAi, most } from '../../scripts/ai-run.ts';
import type { AgentCall } from '../../src/ai/call.ts';
import { companies } from '../../src/companies/index.ts';
import type { Json } from '../../src/core/index.ts';
import { handler } from '../../supabase/functions/agent/handler.ts';
import type { Taken } from '../../supabase/functions/agent/limits.ts';
import { answer, MODEL } from '../../supabase/functions/agent/model.ts';
import { fakeApi, message } from './model-api.ts';

type Fake = {
  /** Answers in place of the model, as text. Without it the model does what its instruction says. */
  reply?(call: AgentCall, nr: number): string | undefined;
  usage?: Record<string, unknown>;
  take?(nr: number): Taken;
  /** Answers in place of the whole function. */
  front?(nr: number): Response | undefined;
  api?: ReturnType<typeof fakeApi>;
  model?: string; choice?: number; sure?: boolean; budget?: number; time?: number;
};

/** The script against the real function, with a made-up API behind it. */
async function run(fake: Fake = {}) {
  const lines: string[] = [], choice = companies[fake.choice ?? 0]!, model = fake.model ?? MODEL;
  let call!: AgentCall, asked = 0, clock = 0;
  const follow = async (): Promise<Json> => (call.task === 'check' ? { follows: 'yes', field: 'text', reason: 'It fits.' }
    : await choice.make({ mistake: !!call.mistaken }).steps.find(({ id }) => id === call.step)!.run(call.inputs));
  let text = '';
  const api = fake.api ?? fakeApi(() => ({ body: message(text, { model, usage: { input_tokens: 900, output_tokens: 300, ...fake.usage } }) }));
  const on = handler({ model, answer: (one, job) => answer(api.client, one, job, model), take: async () => fake.take?.(asked) ?? 'ok' });
  const good = await checkAi({
    url: 'http://supabase.test/', key: 'public', choice, budget: fake.budget ?? 2, say: line => lines.push(line), sure: async () => fake.sure ?? true, now: () => clock,
    fetch: async (url, init) => {
      assert.equal(String(url), 'http://supabase.test/functions/v1/agent');
      assert.equal(new Headers(init?.headers).get('apikey'), 'public');
      if (init?.method === 'POST') {
        call = JSON.parse(String(init.body));
        asked++;
        clock += fake.time ?? 2000;
        text = fake.reply?.(call, asked) ?? JSON.stringify(await follow());
      }
      return fake.front?.(asked) ?? on(new Request(String(url), init));
    },
  });
  return { good, asked, sent: api.sent.length, said: lines.join('\n') };
}
const quiet = (t: test.TestContext) => { for (const name of ['warn', 'error'] as const) t.mock.method(console, name, () => {}); };

for (const choice of [0, 1]) {
  test(`${companies[choice]!.name}: a whole run is measured, and the plan was right`, async () => {
    const { good, asked, said } = await run({ choice });
    assert.equal(good, true, said);
    assert.match(said, /Höchstens 2,00 Dollar/);
    assert.match(said, /Der eingebaute Fehler ist passiert/);
    assert.match(said, /das stimmt/);
    // 900 tokens in and 300 out are 0.96 cents.
    assert.ok(said.includes(`${(asked * .0096).toFixed(2).replace('.', ',')} Dollar, gerechnet aus ${asked * 900} Token hinein und ${asked * 300} heraus.`), said);
    assert.ok(said.includes(`${asked * 2},0 s für ${asked} Aufrufe. Ein Aufruf dauert in der Mitte 2,0 s, der längste 2,0 s.`), said);
    assert.ok(Number(/Geplant: (\d+)/.exec(said)![1]) >= asked);
  });
}

test('sentences of its own are checked by the model, as planned', async () => {
  const { good, asked, said } = await run({ reply: call => (call.step === 'confirmation' && call.task === 'run' ? '{"text":"Hello! 120 pieces are yours."}' : undefined) });
  assert.equal(good, true, said);
  assert.equal(Number(/Geplant: (\d+)/.exec(said)![1]), asked);
});

test('nothing is asked before the costs are named and confirmed', async () => {
  const { good, asked, said } = await run({ sure: false });
  assert.deepEqual([good, asked], [false, 0]);
  assert.match(said, /Höchstens 2,00 Dollar[^]*nichts ausgegeben/);
});

test('it never spends more than the budget, whatever the answers cost', async t => {
  quiet(t);
  const limit = await most({ company: 'Orders', step: 'request', task: 'run', inputs: { email: companies[0]!.make({ mistake: false }).steps[0]!.run({}) as Json } }, MODEL);
  assert.ok(limit > .1 && limit < 1, `${limit}`);
  for (const usage of [{ output_tokens: 4000 }, { iterations: [
    { type: 'message', model: MODEL, input_tokens: 2000, output_tokens: 4000 }, { type: 'fallback_message', model: 'claude-new-9', input_tokens: 2000, output_tokens: 4000 },
  ] }]) {
    const { good, said } = await run({ usage });
    assert.equal(good, false);
    assert.match(said, /Abgebrochen: Der nächste Aufruf könnte die Grenze von 2,00 Dollar/);
    const spent = Number(/höchstens ([\d,]+) Dollar\n\n/.exec(said)![1]!.replace(',', '.'));
    assert.ok(spent > 1 && spent <= 2, said);
  }
  assert.equal((await run({ budget: .1 })).asked, 0);
});

test('a call without numbers counts with the most it can have cost', async t => {
  quiet(t);
  const { good, asked, said } = await run({ front: nr => (nr === 1 ? new Response('gateway', { status: 504 }) : undefined) });
  assert.equal(good, true, 'one bad answer is asked again');
  assert.match(said, /Dazu höchstens 0,\d\d Dollar für Aufrufe ohne genaue Angabe/);
  assert.ok(asked > 20);
  const slow = await run({ time: 41_000 });
  assert.match(slow.said, /könnte die Grenze/);
});

test('two useless answers in a row, a limit and a missing key end it with the reason', async t => {
  quiet(t);
  const cut = await run({ reply: () => '{"item":' });
  assert.deepEqual([cut.good, cut.asked], [false, 2]);
  assert.match(cut.said, /zweimal keine brauchbare Antwort[^]*Nicht messbar/);
  assert.match(cut.said, /0,02 Dollar, gerechnet aus 1800/);
  const day = await run({ take: nr => (nr > 3 ? 'day' : 'ok') });
  assert.deepEqual([day.asked, day.sent], [4, 3]);
  assert.match(day.said, /AI_CALLS_PER_DAY/);
  assert.match((await run({ take: () => 'visitor' })).said, /AI_CALLS_PER_VISITOR/);
  for (const [body, words] of [[{ ready: false }, /ANTHROPIC_API_KEY/], [{ ready: true }, /ältere Fassung/], [{ ready: true, model: 'claude-new-9' }, /keinen Preis/]] as const) {
    const { good, asked, said } = await run({ front: () => Response.json(body) });
    assert.deepEqual([good, asked], [false, 0]);
    assert.match(said, words);
  }
  assert.match((await run({ front: () => new Response('', { status: 404 }) })).said, /nicht erreichbar/);
});

test('wrong results are counted and named', async t => {
  quiet(t);
  const { good, said } = await run({ reply: call => (call.step === 'purchase' ? '{"buy":7}' : undefined) });
  assert.equal(good, false);
  assert.match(said, /nicht richtig: purchase falsch/);
  assert.match(said, /Nach dem Beheben: \d+ von 12 Ergebnissen richtig, nicht richtig: purchase/);
  const right = await run({ reply: call => (call.mistaken ? '{"item":"M8 bracket","pieces":120,"unitPrice":4,"total":480}' : undefined) });
  assert.match(right.said, /nicht gemacht[^]*nichts zu beheben[^]*Alle Ergebnisse sind richtig/);
  assert.equal(right.good, true);
});

test('numbers that make no sense count as the most, never as nothing', async t => {
  quiet(t);
  const model = MODEL, right = { answer: { topic: 'x', text: 'x' } };
  for (const used of [[{ model, output: 1 }], [{ model, input: null, output: null }], [{ model, input: -9e9, output: 1 }], [{ model, input: '9', output: 1 }],
    [{ input: 1, output: 1 }], [null], [], 'x', undefined]) {
    const { good, asked, said } = await run({ front: nr => (nr ? Response.json({ ...right, used }) : undefined) });
    assert.ok(!good && asked >= 1 && asked <= 4, said);
    assert.match(said, /Dazu höchstens \d,\d\d Dollar/);
    assert.ok(!said.includes('NaN') && !said.includes('-9'), said);
  }
});

test('a refusal of the API costs nothing, and the script says so', async t => {
  quiet(t);
  for (const status of [400, 401]) {
    const { good, said } = await run({ api: fakeApi(() => ({ status, body: { type: 'error', error: { type: 'x', message: 'y' } } })) });
    assert.equal(good, false);
    assert.match(said, /zweimal keine brauchbare Antwort[^]* {2}0,00 Dollar, gerechnet aus 0 Token/);
    assert.ok(!said.includes('Dazu höchstens') && !said.includes('Im Schnitt'), said);
  }
});
