import { AgentError, type Ask, type AgentCall, askFunction } from '../src/ai/call.ts';
import { withModel } from '../src/ai/company.ts';
import { isSentence, readCall } from '../src/ai/jobs.ts';
import { Story } from '../src/app/story.ts';
import type { Choice } from '../src/companies/index.ts';
import { canonical, type Check, type Inputs, type Json } from '../src/core/index.ts';
import { LONGEST_ANSWER, request, type Used } from '../supabase/functions/agent/model.ts';

/* One whole story with the uploaded function: run, search, fix, run again, approve. It measures how many results are
   right, how long the answers take and what they cost, and stops before it can cost more than `budget`.
   What it says is German, because the owner of the project reads it. */

/** Dollars per million tokens, in and out. December 2026, https://platform.claude.com/docs/en/about-claude/pricing */
const PRICES: Readonly<Record<string, readonly [number, number]>> = {
  'claude-fable-5-2': [8, 40], 'claude-fable-5-1': [10, 50], 'claude-fable-5': [10, 50],
  'claude-opus-5-6': [4, 20], 'claude-opus-5-5': [4, 20], 'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25], 'claude-opus-4-7': [5, 25], 'claude-opus-4-6': [5, 25],
  'claude-sonnet-5-6': [2, 10], 'claude-sonnet-5-5': [2, 10], 'claude-sonnet-5': [2, 10], 'claude-sonnet-4-6': [3, 15],
  'claude-haiku-5-5': [.1, .5], 'claude-haiku-4-5': [1, 5],
};
const DEAREST = [10, 50] as const;
/** The name in an answer may carry a date at its end. */
const priceOf = (model: string) => PRICES[model.replace(/-\d{8}$/, '')];
const cost = ([into, out]: readonly [number, number], input: number, output: number) => (input * into + output * out) / 1e6;

/** Numbers that can be counted, or nothing. An answer always costs something, only a refusal may be free. */
function usedOf(body: { used?: unknown; error?: unknown } | undefined): Used[] | undefined {
  if (['off', 'visitor', 'day', 'bad'].includes(String(body?.error))) return []; // refused before the API was asked
  if (!Array.isArray(body?.used) || (!body.used.length && body.error === undefined)) return undefined;
  const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  return body.used.every(one => typeof one?.model === 'string' && count(one.input) && count(one.output)) ? body.used as Used[] : undefined;
}

/** The function gives the API 40 seconds, then it asks once more. The first try may have cost something all the same. */
const PATIENCE = 40_000, TRIES = 2;

export interface Options {
  url: string;
  key: string;
  choice: Choice;
  /** Dollars. */
  budget: number;
  say(line: string): void;
  /** Asked once, after the costs were named and before the first call. */
  sure(): Promise<boolean>;
  fetch?: typeof fetch;
  now?: () => number;
}

/** The most one call can cost: every try, each with the longest answer, declined and answered again by the dearest model. */
export async function most(call: AgentCall, model: string): Promise<number> {
  const { call: known, job } = await readCall(call), { messages, system, output_config } = await request(known, job, model);
  // A token has at least one byte. The rest is for what the API adds itself.
  const input = new TextEncoder().encode(JSON.stringify([messages, system, output_config])).length + 1000;
  return TRIES * (cost(priceOf(model) ?? DEAREST, input, LONGEST_ANSWER) + cost(DEAREST, input, LONGEST_ANSWER));
}

const dollars = (value: number) => `${value.toFixed(2).replace('.', ',')} Dollar`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const middle = (all: number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;

/** The visit of somebody who follows the guided story. Nothing waits for the eye. After the first run every result is checked. */
async function visit(choice: Choice, ask: Ask, signal: AbortSignal, seen: (checks: Check[]) => void = () => {}): Promise<Story> {
  const story = new Story(withModel(choice, { mistake: true }, ask), () => {}, signal, async () => {});
  await story.run();
  if (story.phase !== 'ran' || signal.aborted) return story;
  const checks: Check[] = [];
  for (const { step } of story.entries) if (story.hasRule(step)) checks.push(await story.flight!.check(step));
  if (!signal.aborted) seen(checks);
  if (!signal.aborted) await story.search(story.company.complaint.step);
  if (!story.cause || !story.fix || signal.aborted) return story;
  story.preview();
  await story.rewind();
  await story.rerun();
  while (!story.halt && story.drafts.size && !signal.aborted) await story.approve([...story.drafts.keys()][0]!);
  return story;
}

/** The calls of a visit in which everything goes as planned. The sentences differ from the rule, so they have to be checked. */
async function planned(choice: Choice): Promise<AgentCall[]> {
  const calls: AgentCall[] = [];
  await visit(choice, async call => {
    calls.push(call);
    if (call.task === 'check') return { ok: true, why: '' };
    const right = await choice.make({ mistake: !!call.mistaken }).steps.find(({ id }) => id === call.step)!.run(call.inputs);
    return isSentence(choice.name, call.step) ? { text: `${(right as { text: string }).text} ` } : right;
  }, new AbortController().signal);
  return calls;
}

/** Answers whether everything went well. */
export async function checkAi({ url, key, choice, budget, say, sure, fetch: go = fetch, now = Date.now }: Options): Promise<boolean> {
  /* ---------- Before anything costs money ---------- */
  let status: { ready?: unknown; model?: unknown };
  try {
    const response = await go(`${url.replace(/\/+$/, '')}/functions/v1/agent`, { headers: { apikey: key }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Antwort ${response.status}`);
    status = await response.json() as typeof status;
  } catch (error) {
    say(`Die Funktion ist nicht erreichbar (${error instanceof Error ? error.message : 'unbekannt'}).`);
    say('Stimmt VITE_SUPABASE_URL in der Datei .env, und ist die Funktion hochgeladen?');
    return false;
  }
  if (status?.ready !== true) {
    say('Die Funktion läuft, aber sie hat keinen Schlüssel. Es fehlt das Secret ANTHROPIC_API_KEY.');
    return false;
  }
  const { model } = status;
  if (typeof model !== 'string') {
    say('In Supabase liegt eine ältere Fassung der Funktion. Bitte noch einmal hochladen.');
    return false;
  }
  if (!priceOf(model)) {
    say(`Für das Modell ${model} kennt dieses Skript keinen Preis. Ohne Preis lässt sich die Grenze nicht einhalten.`);
    say('Trag ihn in scripts/ai-run.ts bei PRICES ein.');
    return false;
  }
  const calls = await planned(choice), each = await Promise.all(calls.map(call => most(call, model)));
  const highest = each.reduce((sum, one) => sum + one, 0);
  say(`Firma: ${choice.name}. Modell: ${model}. Geplant: ${calls.length} Aufrufe.`);
  say(`Höchstens ${dollars(Math.min(budget, highest))}. ${highest > budget
    ? `Rechnerisch wären mit den längsten Antworten und lauter Wiederholungen bis zu ${dollars(highest)} möglich, deshalb bricht das Skript vorher ab.` : ''}`.trim());
  say('Die Aufrufe zählen zum Tageslimit der Funktion.');
  if (!await sure()) {
    say('Abgebrochen. Es wurde nichts gefragt und nichts ausgegeben.');
    return false;
  }

  /* ---------- The run ---------- */
  const stop = new AbortController(), times: number[] = [];
  let spent = 0, unsure = 0, sent = 0, measured = 0, input = 0, output = 0, ended = '';
  const end = (why: string): never => {
    ended ||= why;
    stop.abort();
    throw new AgentError('failed');
  };
  const once: Ask = async call => {
    const limit = await most(call, model);
    if (spent + limit > budget) return end(`Abgebrochen: Der nächste Aufruf könnte die Grenze von ${dollars(budget)} überschreiten.`);
    let used: Used[] | undefined;
    const from = now();
    sent++;
    try {
      return await askFunction({ url, key, fetch: async (...request) => {
        const response = await go(...request);
        used = usedOf(await response.clone().json().catch(() => undefined));
        return response;
      } })(call);
    } finally {
      const time = now() - from;
      times.push(time);
      // Without numbers the call counts with the most it can have cost.
      if (!used) { spent += limit; unsure += limit; }
      else {
        if (used.length) measured++;
        for (const one of used) {
          spent += cost(priceOf(one.model) ?? DEAREST, one.input, one.output);
          input += one.input;
          output += one.output;
        }
        if (time >= PATIENCE) { spent += limit / TRIES; unsure += limit / TRIES; }
      }
      say(`  ${String(sent).padStart(2)}. ${`${call.step}${call.task === 'check' ? ', Prüfung' : ''}`.padEnd(24)} ${seconds(time).padStart(7)}   bisher höchstens ${dollars(spent)}`);
    }
  };
  /** Like a visitor who presses "Try again" once. */
  const ask: Ask = async call => {
    for (let last = false; ; last = true) {
      try { return await once(call); } catch (error) {
        if (stop.signal.aborted || !(error instanceof AgentError)) throw error;
        if (error.reason === 'visitor') return end('Abgebrochen: Dein Limit an Aufrufen für heute ist erreicht (AI_CALLS_PER_VISITOR).');
        if (error.reason === 'day') return end('Abgebrochen: Das Limit aller Aufrufe für heute ist erreicht (AI_CALLS_PER_DAY).');
        if (error.reason === 'off' || error.reason === 'bad') return end(`Abgebrochen: ${error.message}`);
        if (last) return end(`Abgebrochen: Für „${call.step}“ kam zweimal keine brauchbare Antwort. Der Grund steht in Supabase unter Edge Functions, agent, Logs.`);
      }
    }
  };

  const quality: string[] = [];
  let first: { right: number; all: number; mistake: boolean } | undefined;
  const mistaken = Object.keys(choice.make({ mistake: true }).fixes)[0]!;
  const began = now();
  const story = await visit(choice, ask, stop.signal, checks => {
    const bad: string[] = [];
    let right = 0, mistake = false;
    for (const { step, result } of checks) {
      if (step === mistaken) quality.push((mistake = result === 'wrong') ? 'Der eingebaute Fehler ist passiert, wie geplant.' : 'Das Modell hat den eingebauten Fehler nicht gemacht.');
      else if (result === 'cleared') right++;
      else bad.push(`${step} ${result === 'wrong' ? 'falsch' : 'unklar'}`);
    }
    first = { right, all: checks.length - 1, mistake };
    quality.unshift(`Erster Durchlauf: ${right} von ${first.all} Schritten richtig${bad.length ? `, nicht richtig: ${bad.join(', ')}` : ''}.`);
  }).catch(error => {
    if (!stop.signal.aborted) throw error;
    return undefined;
  });
  const took = now() - began;

  /* ---------- What came out ---------- */
  let good = false, plain = false;
  if (!ended && story && story.phase !== 'ready') {
    if (!story.cause) {
      quality.push('Die Suche hat keinen falschen Schritt gefunden, es gab also nichts zu beheben.');
      plain = good = !!first && first.right === first.all && !first.mistake;
    } else {
      quality.push(`Die Suche nennt „${story.cause.step}“${story.cause.step === mistaken ? ', das stimmt' : `, eingebaut war der Fehler in „${mistaken}“`}.`);
      const rules = await clean(choice), again = story.plan?.affected ?? [];
      const wrong = again.filter(step => (isSentence(choice.name, step)
        ? story.checks.get(step)?.result !== 'cleared' : canonical(story.output(step) ?? null) !== canonical(rules[step]!)));
      quality.push(`Nach dem Beheben: ${again.length - wrong.length} von ${again.length} Ergebnissen richtig${wrong.length ? `, nicht richtig: ${wrong.join(', ')}` : ''}.`);
      good = story.allRight && !wrong.length;
    }
    if (first && first.right < first.all) good = false;
  }
  say('');
  if (ended) say(ended);
  else if (story?.error) say(`Abgebrochen: ${story.error}`);
  say('Qualität');
  for (const line of quality.length ? quality : ['Nicht messbar, der erste Durchlauf wurde nicht fertig.']) say(`  ${line}`);
  say('Dauer');
  say(`  ${seconds(took)} für ${sent} Aufrufe. Ein Aufruf dauert in der Mitte ${seconds(middle(times))}, der längste ${seconds(Math.max(0, ...times))}.`);
  say('Kosten');
  const known = Math.max(0, spent - unsure);
  say(`  ${dollars(known)}, gerechnet aus ${input} Token hinein und ${output} heraus.`);
  if (unsure) say(`  Dazu höchstens ${dollars(unsure)} für Aufrufe ohne genaue Angabe. Wahrscheinlich ist es viel weniger.`);
  if (measured) say(`  Im Schnitt ${(known / measured * 100).toFixed(1).replace('.', ',')} Cent je beantwortetem Aufruf. 100 davon am Tag wären ${dollars(known / measured * 100)}.`);
  say('  Die genaue Rechnung steht bei Anthropic.');
  say('');
  say(plain ? 'Alle Ergebnisse sind richtig. Suchen und Beheben ließ sich so nicht prüfen, dafür noch einmal starten.' : good ? 'Alles hat geklappt.' : 'Nicht alles hat geklappt. Die Stellen stehen oben.');
  return good;
}

/** What every step writes when all of them follow the rules. */
async function clean(choice: Choice): Promise<Inputs> {
  const all: Record<string, Json> = {};
  for (const { id, reads, run } of choice.make({ mistake: false }).steps) all[id] = await run(Object.fromEntries(reads.map(read => [read, all[read]!])));
  return all;
}
