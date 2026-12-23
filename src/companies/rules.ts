import type { Inputs, Json, Place, StepDef } from '../core/index.ts';

type Fields = { [key: string]: Json };
type Rule<I, O> = (inputs: I) => O;

/** Something that comes from outside the agents. It has no inputs, so there is nothing to check it against. */
export const source = <O extends Json>(id: string, agent: string, value: O): StepDef => ({
  id, agent, reads: [], run: () => value, check: () => ({ ok: true, why: 'original source' }),
});

/** Compares every field of a result with what the rule says must follow from the inputs. */
const follows = <I, O extends Fields>(rule: Rule<I, O>, note?: (inputs: I) => string) => (inputs: I, output: O) => {
  const want: Fields = rule(inputs), found: Fields = output ?? {};
  const [field, ...rest] = [...new Set([...Object.keys(want), ...Object.keys(found)])].filter(key => want[key] !== found[key]);
  if (field === undefined) return { ok: true, why: 'follows from its inputs' };
  const context = note ? `${note(inputs)}: ` : '';
  return { ok: false, field, expected: want[field] ?? null, found: found[field] ?? null,
    ...(rest.length ? { also: rest.map(key => ({ field: key, expected: want[key] ?? null, found: found[key] ?? null })) } : {}), why: `${context}${field}: expected ${want[field]}, found ${found[field]}` };
};

/** Other values to try in place of this one. */
const others = (value: Json): Json[] =>
  typeof value === 'number' ? [0, value + 1, value * 1000 + 7] : typeof value === 'boolean' ? [!value] : ['', `${value} (changed)`];

/** Finds the input fields that decide a result by trying: a field counts if another value in it changes the result. */
const decides = <I, O extends Fields>(rule: Rule<I, O>) => (inputs: I, field: string): Place[] => {
  const want = rule(inputs)[field];
  const differs = (changed: I) => {
    try { return rule(changed)[field] !== want; } catch { return true; }
  };
  return Object.entries(inputs as Record<string, Fields>).flatMap(([step, value]) => Object.keys(value)
    .filter(key => others(value[key]!).some(other => differs({ ...inputs, [step]: { ...value, [key]: other } })))
    .map(key => ({ step, field: key })));
};

/**
 * Builds the steps of one company. `Results` lists what every step writes, so a rule sees exactly the results its
 * step reads. Values in a result must be plain (text, number, yes or no), because the check compares them directly.
 */
export const jobs = <Results extends Record<string, Fields>>() =>
  <Id extends keyof Results & string, Read extends keyof Results & string>(
    id: Id, agent: string, reads: readonly Read[], rule: Rule<Pick<Results, Read>, Results[Id]>,
    more: {
      external?: boolean;
      /** What the inputs say, shown in front of a mismatch. */
      note?: (inputs: Pick<Results, Read>) => string;
      /** What the agent really does, if that is not the rule. This is how a mistake gets in. */
      run?: Rule<Pick<Results, Read>, Results[Id]>;
    } = {},
  ): StepDef => {
    const def: StepDef<Pick<Results, Read>, Results[Id]> = {
      id, agent, reads, run: more.run ?? rule, check: follows(rule, more.note), places: decides(rule),
      external: !!more.external,
    };
    return def as unknown as StepDef<Inputs, Json>;
  };
