import type { Json, StepDef } from '../core/index.ts';

/** Changing the instruction of an agent. The agents here follow fixed rules, so an instruction stands for a rule. */
export interface Fix {
  was: string;
  now: string;
  run: StepDef['run'];
}

/** Everything the app needs to know about one company. */
export interface Company {
  steps: readonly StepDef[];
  /** The department of every agent, by the name of the agent. An agent without one stands on the open map. */
  departments?: Readonly<Record<string, string>>;
  /** The guided way in: somebody notices that a result is wrong. The text is built from the results of the run. */
  complaint: { step: string; from: string; text(output: (step: string) => Json | undefined): string };
  /** Prepared fixes, by step. */
  fixes: Readonly<Record<string, Fix>>;
}
