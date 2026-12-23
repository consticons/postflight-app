import type { Company, Fix } from '../companies/company.ts';
import type { Choice } from '../companies/index.ts';
import { canonical, type Inputs, type Json, type StepDef, type Verdict } from '../core/index.ts';
import { type AgentCall, type Ask, AgentError, CAREFUL } from './call.ts';
import { isSentence } from './jobs.ts';

/**
 * The same company with a model in place of the fixed rules. Sources stay what they are. A step is still a `StepDef`,
 * so recording, search and replay do not notice the difference.
 * The rules go on checking the results: they are certain and cost nothing. Only a sentence is checked by the model,
 * because it can be right in many ways.
 */
export function withModel(choice: Choice, options: { mistake: boolean }, ask: Ask): Company {
  const company = choice.make(options), rules = choice.make({ mistake: false });
  const fixes: Record<string, Fix> = {}, later: Record<string, Fix[]> = {}, spare: Record<string, StepDef['run']> = {};
  const verdicts = new Map<string, Verdict>();

  const steps = company.steps.map((def): StepDef => {
    const instruction = company.instructions[def.id];
    if (!def.reads.length || !instruction) return def;
    /** The core hands over what was stopped if this is the second try behind a built-in check. */
    const agent = (how: Pick<AgentCall, 'mistaken' | 'careful'>): StepDef['run'] => (inputs: Inputs, stopped?: Json) => ask({
      company: choice.name, step: def.id, task: 'run', inputs, ...how, ...(stopped === undefined ? {} : { stopped }),
    });
    const prepared = options.mistake ? company.fixes[def.id] : undefined, rule = rules.steps.find(({ id }) => id === def.id)!;
    const careful = `${instruction} ${CAREFUL}`;
    if (prepared) fixes[def.id] = { ...prepared, run: agent({}) };
    // The instruction was right and the model did not follow it. It gets a reminder, and after that it is replaced.
    later[def.id] = [{ was: instruction, now: careful, run: agent({ careful: true }) },
      { was: careful, now: 'No model any more. A fixed rule does this step.', run: rule.run, rule: true }];
    spare[def.id] = rule.run;
    return {
      ...def,
      run: agent(prepared ? { mistaken: true } : {}),
      ...(isSentence(choice.name, def.id) ? { check: modelCheck(choice.name, rule, ask, verdicts) } : {}),
    };
  });
  return { ...company, steps, fixes, later, rules: spare, verdicts };
}

/** A check that asks the model. What the rule would have written is right anyway. Without an answer the step is "not sure". */
function modelCheck(company: string, rule: StepDef, ask: Ask, known: Map<string, Verdict>): NonNullable<StepDef['check']> {
  return async (inputs, result) => {
    if ((await rule.check!(inputs, result)).ok) return { ok: true, why: 'follows from its inputs' };
    const key = canonical([rule.id, inputs, result]); // the same question is asked once
    const before = known.get(key);
    if (before) return before;
    try {
      const answer = await ask({ company, step: rule.id, task: 'check', inputs, result });
      const verdict = (answer !== null && typeof answer === 'object' ? answer : { why: '' }) as Verdict;
      if (verdict.ok === undefined) return { ...verdict, why: verdict.why || 'The AI was not sure.' }; // may be asked again
      const kept = { ...verdict, why: verdict.why || (verdict.ok ? '' : 'The AI says that it does not fit.') };
      known.set(key, kept);
      return kept;
    } catch (error) {
      if (!(error instanceof AgentError)) throw error;
      return { why: error.message };
    }
  };
}
