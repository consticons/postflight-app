/** Anything a step can read or write. It has to survive JSON, because the log is JSON. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** Results a step has read, by the id of the step that wrote them. */
export type Inputs = Record<string, Json>;

/** `ok: true` means the result follows from the inputs, `false` that it does not. No `ok` means "not sure". */
export interface Verdict {
  ok?: boolean;
  /** The first field that does not match. */
  field?: string;
  why?: string;
  /** What this field should be, and what it is. */
  expected?: Json;
  found?: Json;
  /** Further fields that do not match either, when there are any. */
  also?: { field: string; expected: Json; found: Json }[];
}

/** One field in the result of a step. */
export interface Place {
  step: string;
  field: string;
}

/**
 * How to run a step and how to check it. Both may answer later, so a model call fits as well as a plain function.
 * `run` and `check` are methods on purpose: that lets a company describe its own exact input types.
 */
export interface StepDef<I = Inputs, O = Json> {
  id: string;
  agent: string;
  /** Ids of the steps whose results this step reads. A step without any is a source. */
  reads: readonly string[];
  run(inputs: I): O | Promise<O>;
  /** Looks only at the inputs and the result of this step, never at the truth. */
  check?(inputs: I, output: O): Verdict | Promise<Verdict>;
  /**
   * Set once `check` is built in behind this step: a wrong result is stopped before anyone can read it, and the agent
   * tries again, once, knowing what did not match.
   */
  retry?(inputs: I, stopped: O, verdict: Verdict): O | Promise<O>;
  /** Which fields of the inputs decide this field of the result. Shows people where to look. */
  places?(inputs: I, field: string): Place[];
  /** The result leaves the company, for example an email. */
  external?: boolean;
  /** A person did this. People are not replayed. */
  human?: boolean;
}

export interface Read {
  step: string;
  seq: number;
  /** Hash of the result that was read. */
  out: string;
}

interface Chained {
  seq: number;
  /** Hash of the entry before, '0' for the first one. */
  prev: string;
  hash: string;
}

export interface StepEntry extends Chained {
  type: 'step';
  step: string;
  agent: string;
  branch: string;
  reads: Read[];
  /** Hash of the result. The content is stored once under this hash. */
  out: string;
  external: boolean;
  note?: string;
}

export interface RewindEntry extends Chained {
  type: 'rewind';
  step: string;
  from: string;
  branch: string;
  affected: string[];
}

/** A built-in check stopped this result. It counts nowhere and nobody read it, but it is not kept quiet either. */
export interface StopEntry extends Chained {
  type: 'stop';
  step: string;
  agent: string;
  branch: string;
  reads: Read[];
  out: string;
  why: string;
}

export type LogEntry = StepEntry | RewindEntry | StopEntry;

/** Repairs a step for good: another way to run it, or its own check built in, with a way to try again. */
export type StepFix = Pick<StepDef, 'run'> | Required<Pick<StepDef, 'retry'>>;

/** An entry before it has its place in the chain. */
export type NewEntry = Omit<StepEntry, keyof Chained> | Omit<RewindEntry, keyof Chained> | Omit<StopEntry, keyof Chained>;

/** Everything a `Postflight` holds except the functions, as plain JSON. */
export interface Snapshot {
  log: LogEntry[];
  /** Hash and content. */
  results: [string, Json][];
  branches: {
    name: string;
    /** The branch it was rewound from. */
    from?: string;
    /** The entry that counts for each step, by its place in the log. */
    head: [step: string, seq: number][];
  }[];
  /** For every entry, which way to run its step was used: 0 for the first one, 1 after the first fix. -1 for no step. */
  ways: number[];
}

export interface Finding {
  step: string;
  why: string;
  field?: string;
  expected?: Json;
  found?: Json;
  /** Further fields that do not match either, when there are any. */
  also?: { field: string; expected: Json; found: Json }[];
}

/** One step checked against its own inputs. */
export interface Check extends Finding {
  result: 'cleared' | 'wrong' | 'unsure';
}

export interface FindResult {
  /** Everything the wrong result builds on, itself included, in the order it ran. */
  suspects: string[];
  /** Did its job. */
  cleared: Finding[];
  wrong: Finding[];
  /** Wrong steps with no other wrong step before them: the cause. */
  first: Finding[];
  /** Could not be checked. Never counted as cleared. */
  unsure: Finding[];
}

/** What a rewind would do. Nothing is written for it. */
export interface RewindPlan {
  /** The rewound step and everything built on it. */
  affected: string[];
  untouched: string[];
  /** Affected steps whose result has already left the company. */
  alreadySent: string[];
}

export interface RewindResult extends RewindPlan {
  branch: string;
}

export interface RerunOptions {
  by?: string;
  /** Asked for every step that leaves the company. Without a yes it is held. */
  approve?: (step: string) => boolean;
  /** Who does the work of a step, if it is not its agent. Goes into the log. */
  wroteBy?: (step: string) => string | undefined;
  /** Hears about every step as soon as it is decided. The next one waits for it. */
  onStep?: (step: string, what: keyof RerunResult) => void | Promise<void>;
}

export interface RerunResult {
  ran: string[];
  reused: string[];
  held: string[];
}
