import type { Json, StepDef, Verdict } from '../core/index.ts';

/**
 * How one step is put right. The agents here follow fixed rules, so an instruction stands for a rule. `run` is that
 * rule: the agent follows it from now on, or only on its second try, after a built-in check has stopped the first.
 */
export interface Fix {
  was: string;
  now: string;
  run: StepDef['run'];
  /** A fixed rule takes over from the model. */
  rule?: true;
}

type Output = (step: string) => Json | undefined;

/** Everything the app needs to know about one company. */
export interface Company {
  steps: readonly StepDef[];
  /** The department of every agent, by the name of the agent. An agent without one stands on the open map. */
  departments?: Readonly<Record<string, string>>;
  /**
   * The guided way in: somebody notices that a result is wrong. The text is built from the results of the run,
   * and `holds` says whether these results give a reason to complain. A model may also get it right.
   */
  complaint: { step: string; from: string; text(output: Output): string; holds(output: Output): boolean };
  /** The right instruction for every step that has a rule. */
  instructions: Readonly<Record<string, string>>;
  /** Fixes for the mistakes the company brings itself, by step. */
  fixes: Readonly<Record<string, Fix>>;
  /** What comes next for a step if the model gets it wrong with the right instruction as well, in this order. */
  later?: Readonly<Record<string, readonly Fix[]>>;
  /** The fixed rule of every step whose agent is a model. It can step in when the model fails. */
  rules?: Readonly<Record<string, StepDef['run']>>;
  /** What a model said about results so far. A saved visit keeps it, so that nobody is asked twice. */
  verdicts?: Map<string, Verdict>;
}
