import { type Choice, companies } from '../companies/index.ts';
import type { Company } from '../companies/company.ts';
import { canonical, type Inputs, type Json, type StepDef } from '../core/index.ts';
import type { AgentCall } from './call.ts';

export type Fields = { [field: string]: string | number | boolean };

/** What an instruction leaves open because the fixed rules know it anyway: `company.step.field`. */
const HINTS: Readonly<Record<string, string>> = {
  'Orders.request.item': 'as it is called in the email',
  'Orders.request.unit': 'the unit in the singular: box or piece',
  'Orders.purchase.buy': 'number of pieces, 0 if there are enough',
  'Orders.confirmation.text': 'one short sentence to the customer',
  'Support.request.item': 'only the name of the item, without “my” or “the”',
  'Support.rule.countFrom': 'the day from which they count: delivery or order',
  'Support.rule.afterThat': 'what the customer gets after that, one word, such as voucher',
  'Support.period.daysPassed': 'whole days between the two dates',
  'Support.decision.refund': 'one word: nothing, money, or what the rule gives after that',
  'Support.settlement.method': 'one word: the way the customer paid, what was decided instead, nothing, or review',
  'Support.payout.method': 'one word, as in the settlement',
  'Support.reply.text': 'one or two short sentences to the customer, in euros',
};

/** Sentences can be right in many ways, so no fixed rule can judge them. A model has to. */
const SENTENCES = new Set(['Orders.confirmation', 'Support.reply']);

export const isSentence = (company: string, step: string): boolean => SENTENCES.has(`${company}.${step}`);

export interface Job {
  agent: string;
  /** The right instruction, and the one with the mistake the company brings, if this step has one. */
  instruction: string;
  mistaken: string | undefined;
  /** The fields to write, each with a value that shows its type. */
  shape: Fields;
  hint(field: string): string | undefined;
  def: StepDef;
}

/** What every step writes when all agents follow the rules. */
async function results(company: Company): Promise<Inputs> {
  const all: Inputs = {};
  for (const def of company.steps) all[def.id] = await def.run(pick(all, def.reads));
  return all;
}
const pick = (from: Inputs, keys: readonly string[]): Inputs => Object.fromEntries(keys.map(key => [key, from[key]!]));

const known = new Map<Choice, Promise<{ clean: Company; mistaken: Company; right: Inputs }>>();
const know = (choice: Choice) => {
  let found = known.get(choice);
  if (!found) {
    const clean = choice.make({ mistake: false });
    found = results(clean).then(right => ({ clean, mistaken: choice.make({ mistake: true }), right }));
    known.set(choice, found);
  }
  return found;
};

/** Longest text a field may have. The app lets people type 120 characters. */
export const LONGEST = 300;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Has this value exactly the fields of the shape, with the same types and nothing oversized? */
export function fits(value: unknown, shape: Fields): value is Fields {
  if (!isRecord(value)) return false;
  const keys = Object.keys(shape);
  return Object.keys(value).length === keys.length && keys.every(key => {
    const found = Object.hasOwn(value, key) ? value[key] : undefined;
    return typeof found === typeof shape[key]
      && (typeof found !== 'number' || Number.isFinite(found)) && (typeof found !== 'string' || found.length <= LONGEST);
  });
}

/** Turns what came over the network into a call, together with everything known about its step. Throws if anything does not fit. */
export async function readCall(body: unknown): Promise<{ call: AgentCall; job: Job }> {
  const refuse = (why: string): never => { throw new TypeError(why); };
  if (!isRecord(body)) return refuse('not a call');
  const { company, step, task, inputs, mistaken, careful, stopped, result } = body;
  const choice = companies.find(one => one.name === company) ?? refuse('unknown company');
  const { clean, mistaken: wrong, right } = await know(choice);
  const def = clean.steps.find(({ id }) => id === step) ?? refuse('unknown step');
  const instruction = def.reads.length && Object.hasOwn(clean.instructions, def.id) ? clean.instructions[def.id]! : refuse('not the step of an agent');
  const fix = Object.hasOwn(wrong.fixes, def.id) ? wrong.fixes[def.id] : undefined;

  if (!isRecord(inputs) || Object.keys(inputs).length !== def.reads.length) return refuse('other inputs');
  for (const read of def.reads) {
    if (!Object.hasOwn(inputs, read) || !fits(inputs[read], right[read] as Fields)) return refuse(`${read} does not fit`);
    // Sources never change here, so nobody can slip a text of their own in as one.
    if (!clean.steps.find(({ id }) => id === read)!.reads.length && canonical(inputs[read]) !== canonical(right[read])) return refuse(`${read} is not the source`);
  }
  const shape = right[def.id] as Fields;
  if (task === 'run') {
    if (stopped !== undefined && !fits(stopped, shape)) return refuse('stopped does not fit');
    if (mistaken === true && !fix) return refuse('no mistake in this step');
  } else if (task !== 'check' || !fits(result, shape)) return refuse('nothing to check');

  const call: AgentCall = {
    company: choice.name, step: def.id, task: task as AgentCall['task'], inputs: inputs as Inputs,
    ...(task === 'run' ? {
      ...(mistaken === true ? { mistaken } : {}), ...(careful === true ? { careful } : {}), ...(stopped !== undefined ? { stopped: stopped as Json } : {}),
    } : { result: result as Json }),
  };
  return { call, job: { agent: def.agent, instruction, mistaken: fix?.was, shape, hint: field => HINTS[`${choice.name}.${def.id}.${field}`], def } };
}
