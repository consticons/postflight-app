import { StepError } from './errors.ts';
import { sha } from './hash.ts';
import type {
  Check, Finding, FindResult, Inputs, Json, LogEntry, NewEntry, Place, RerunOptions, RerunResult, RewindPlan, RewindResult,
  Snapshot, StepDef, StepEntry, StepFix,
} from './types.ts';

/** Step id -> the log entry that currently counts on a branch. */
type Head = Map<string, StepEntry>;

/**
 * Record, connect, find, rewind, run again. No dependencies and no interface code: runs in Node and in the browser.
 * Everything lives in memory and steps run one after the other.
 */
export class Postflight {
  /** Append only. Every entry carries the hash of the one before. */
  readonly log: LogEntry[] = [];
  /** Hash -> content. The same content is stored once. */
  readonly blobs = new Map<string, Json>();
  readonly defs = new Map<string, StepDef>();
  /** Every way each step was run so far, the current one last. */
  private readonly ways = new Map<string, StepDef[]>();
  readonly branches = new Map<string, Head>([['main', new Map()]]);
  /** Branch -> the branch it was rewound from. */
  private readonly origin = new Map<string, string>();
  /** How a step ran for this entry. After a fix, an older result must not be reused. */
  private readonly ranWith = new WeakMap<StepEntry, StepDef>();

  /* ---------- 1. Record ---------- */

  private async append<E extends NewEntry>(entry: E): Promise<LogEntry & E> {
    const body = { seq: this.log.length, ...entry, prev: this.log.at(-1)?.hash ?? '0' };
    const chained = Object.freeze({ ...body, hash: await sha(body) }) as unknown as LogEntry & E;
    this.log.push(chained);
    return chained;
  }

  private async put(content: Json): Promise<string> {
    const hash = await sha(content);
    if (!this.blobs.has(hash)) this.blobs.set(hash, content);
    return hash;
  }

  /** From now on the step runs this way. */
  private define(def: StepDef): void {
    if (this.defs.get(def.id) === def) return;
    this.defs.set(def.id, def);
    this.ways.set(def.id, [...this.ways.get(def.id) ?? [], def]);
  }

  /** Runs a step and records what it read and what it wrote. */
  async step(def: StepDef, branch = 'main'): Promise<StepEntry> {
    this.define(def);
    return this.execute(def, branch);
  }

  /** `approved` is content a person has already said yes to. Then the step itself does not run. */
  private async execute(def: StepDef, branch: string, note?: string, approved?: { content: Json }): Promise<StepEntry> {
    const reads = this.reads(def, branch);
    const out = await this.put(approved ? approved.content : await this.write(def, branch, reads));
    const entry = await this.append({
      type: 'step' as const, step: def.id, agent: def.agent, branch, reads, out, external: !!def.external,
      ...(note ? { note } : {}),
    });
    this.ranWith.set(entry, def);
    this.head(branch).set(def.id, entry);
    return entry;
  }

  /** What a step writes. If its check is built in, a wrong result is recorded as stopped and the agent tries once more. */
  private async write(def: StepDef, branch: string, reads: StepEntry['reads']): Promise<Json> {
    // A copy each time, so that a step cannot change what another step wrote.
    const inputs = () => structuredClone(this.inputsOf({ reads }));
    const ask = async (work: () => Json | Promise<Json>) => {
      try { return await work(); } catch (error) { throw new StepError(def.id, error); }
    };
    let result = await ask(() => def.run(inputs()));
    if (!def.retry) return result;
    for (let last = false; ; last = true) {
      const verdict = await def.check?.(inputs(), result);
      if (verdict?.ok !== false) return result;
      await this.append({
        type: 'stop' as const, step: def.id, agent: def.agent, branch, reads, out: await this.put(result), why: verdict.why ?? '',
      });
      if (last) throw new StepError(def.id);
      result = await ask(() => def.retry!(inputs(), result, verdict));
    }
  }

  /** The results a step has in front of it on a branch. */
  private reads(def: StepDef, branch: string): StepEntry['reads'] {
    const head = this.head(branch);
    return def.reads.map(id => {
      const entry = head.get(id);
      if (!entry) throw new Error(`${def.id} reads ${id}, which has no result on ${branch}`);
      return { step: id, seq: entry.seq, out: entry.out };
    });
  }

  output(id: string, branch = 'main'): Json | undefined {
    const entry = this.head(branch).get(id);
    return entry && this.blobs.get(entry.out);
  }

  /** What a recorded step had in front of it. */
  inputsOf(entry: Pick<StepEntry, 'reads'>): Inputs {
    return Object.fromEntries(entry.reads.map(read => [read.step, this.blobs.get(read.out) as Json]));
  }

  /** True if nobody changed an entry or a stored result afterwards. */
  async verify(): Promise<boolean> {
    let prev = '0';
    for (const { hash, ...body } of this.log) {
      if (body.prev !== prev || (await sha(body)) !== hash) return false;
      prev = hash;
    }
    for (const [hash, content] of this.blobs) if ((await sha(content)) !== hash) return false;
    return true;
  }

  /* ---------- 2. Connect: the graph comes from what each step really read ---------- */

  parents(id: string, branch = 'main'): string[] {
    return this.head(branch).get(id)?.reads.map(read => read.step) ?? [];
  }

  children(id: string, branch = 'main'): string[] {
    return [...this.head(branch).values()].filter(e => e.reads.some(read => read.step === id)).map(e => e.step);
  }

  ancestors(id: string, branch = 'main'): Set<string> {
    return walk(id, next => this.parents(next, branch));
  }

  descendants(id: string, branch = 'main'): Set<string> {
    return walk(id, next => this.children(next, branch));
  }

  /** Sorts step ids by the order they first ran in. A later run mixes new and reused entries, so its order says less. */
  ordered(ids: Iterable<string>, branch = 'main'): string[] {
    const first = (step: string) => this.history(step, branch).at(-1)?.seq ?? this.entry(step, branch).seq;
    return [...ids].sort((a, b) => first(a) - first(b));
  }

  /** The entries of a step on this branch and on the ones it came from: the current one first, then latest first. */
  private history(step: string, branch: string): StepEntry[] {
    const found: StepEntry[] = [];
    for (let at: string | undefined = branch; at !== undefined; at = this.origin.get(at)) {
      const entry = this.head(at).get(step);
      if (entry) found.push(entry);
      found.push(...this.log.filter(old => old.type === 'step' && old.step === step && old.branch === at && old !== entry)
        .reverse() as StepEntry[]);
    }
    return found;
  }

  /** The result a step had before its current one, or its last one while it waits. A reused result is its own. */
  previous(step: string, branch: string): Json | undefined {
    const now = this.head(branch).get(step), history = this.history(step, branch);
    const entry = now?.branch === branch ? history.find(old => old !== now) : history[0];
    return entry && this.blobs.get(entry.out);
  }

  /** Steps that ran before the rewind and have no result on this branch yet. */
  pending(branch: string): string[] {
    const known = new Set<string>();
    for (let at = this.origin.get(branch); at !== undefined; at = this.origin.get(at)) {
      for (const step of this.head(at).keys()) if (!this.head(branch).has(step)) known.add(step);
    }
    return this.ordered(known, branch);
  }

  /* ---------- 3. Find: check every step against its own inputs, not against the truth ---------- */

  /** Everything a result builds on, itself included, in the order it ran. */
  suspects(id: string, branch = 'main'): string[] {
    return this.ordered([...this.ancestors(id, branch), id], branch);
  }

  /** Checks one step. Without a check, or without a clear answer, the result is "unsure". */
  async check(step: string, branch = 'main'): Promise<Check> {
    const entry = this.entry(step, branch);
    return this.judge(step, entry.reads, this.blobs.get(entry.out) as Json);
  }

  /** Checks what a held step would send, before anybody says yes to it. */
  checkDraft(step: string, branch: string, draft: Json): Promise<Check> {
    const def = this.defs.get(step);
    if (!def) throw new Error(`no way to run ${step}`);
    return this.judge(step, this.reads(def, branch), draft);
  }

  private async judge(step: string, reads: StepEntry['reads'], output: Json): Promise<Check> {
    const def = this.defs.get(step);
    if (!def?.check) return { step, result: 'unsure', why: 'no check for this step' };
    const { ok, why = '', ...where } = await def.check(this.inputsOf({ reads }), output);
    return { step, result: ok === true ? 'cleared' : ok === false ? 'wrong' : 'unsure', why, ...where };
  }

  /** Walks back from the wrong result. `onCheck` hears about every check, and the next one waits for it. */
  async find(id: string, branch = 'main', onCheck?: (check: Check) => void | Promise<void>): Promise<FindResult> {
    const suspects = this.suspects(id, branch);
    const found: Record<Check['result'], Finding[]> = { wrong: [], cleared: [], unsure: [] };
    for (const step of [...suspects].reverse()) {
      const check = await this.check(step, branch), { result, ...finding } = check;
      found[result].unshift(finding);
      await onCheck?.(check);
    }
    // A wrong step with another wrong step before it is not the first one.
    const bad = new Set(found.wrong.map(w => w.step));
    const first = found.wrong.filter(w => ![...this.ancestors(w.step, branch)].some(a => bad.has(a)));
    return { suspects, ...found, first };
  }

  /** The fields a step had in front of it that decide one field of its result. */
  places(step: string, field: string, branch = 'main'): Place[] {
    return this.defs.get(step)?.places?.(this.inputsOf(this.entry(step, branch)), field) ?? [];
  }

  /* ---------- 4. Rewind: a new branch without the wrong step and everything built on it ---------- */

  /** What a rewind would do, without doing it. */
  plan(id: string, branch = 'main'): RewindPlan {
    const head = this.head(branch), affected = this.ordered([id, ...this.descendants(id, branch)], branch);
    return {
      affected, untouched: [...head.keys()].filter(step => !affected.includes(step)),
      alreadySent: affected.filter(step => head.get(step)?.external),
    };
  }

  async rewind(id: string, name: string, branch = 'main'): Promise<RewindResult> {
    if (this.branches.has(name)) throw new Error(`branch ${name} exists`);
    this.entry(id, branch); // before anything is written
    const plan = this.plan(id, branch), head: Head = new Map(this.head(branch));
    plan.affected.forEach(step => head.delete(step));
    this.branches.set(name, head);
    this.origin.set(name, branch);
    await this.append({ type: 'rewind' as const, step: id, from: branch, branch: name, affected: plan.affected });
    return { branch: name, ...plan };
  }

  /* ---------- 5. Run again: only what depends on the fix, and only if its inputs really changed ---------- */

  /**
   * Runs the fixed step and everything that has no result yet. From now on the step always runs with the fix: another
   * way to run it, or its check built in.
   * Called again on the same branch, it starts again from the fixed step.
   */
  async rerun(id: string, name: string, fix: StepDef['run'] | StepFix, options: RerunOptions = {}): Promise<RerunResult> {
    const def = this.defs.get(id), { by = 'a person' } = options, head = this.head(name);
    if (!def) throw new Error(`no way to run ${id}`);
    if (!this.origin.has(name)) throw new Error(`rewind before running again on ${name}`);
    const change: StepFix = typeof fix === 'function' ? { run: fix } : fix, checked = 'retry' in change;
    if (checked && !def.check) throw new Error(`${id} has no check to build in`);
    if (head.has(id)) [id, ...this.descendants(id, name)].forEach(step => head.delete(step));
    this.define(fixed(def, change));
    return this.replay(name, options, { [id]: `${checked ? 'check added' : 'fixed'} by ${by}` });
  }

  /** Goes on after a step failed: everything that still has no result gets its turn again. */
  resume(name: string, options: RerunOptions = {}): Promise<RerunResult> {
    return this.replay(name, options);
  }

  /** From now on the step runs another way. Nothing runs yet. */
  change(id: string, run: StepDef['run']): void {
    const def = this.defs.get(id);
    if (!def) throw new Error(`no way to run ${id}`);
    this.define(fixed(def, { run }));
  }

  /** What a held step would send. Nothing leaves, and nothing is recorded except what a built-in check stopped. */
  async draft(step: string, branch: string): Promise<Json> {
    const def = this.defs.get(step);
    if (!def) throw new Error(`no way to run ${step}`);
    return this.write(def, branch, this.reads(def, branch));
  }

  /** A person said yes to exactly this content. It is recorded, then whatever waited for it runs. */
  async approve(step: string, name: string, content: Json, options: RerunOptions = {}): Promise<RerunResult> {
    const def = this.defs.get(step), { by = 'a person', onStep, wroteBy } = options;
    if (!def) throw new Error(`no way to run ${step}`);
    if (this.head(name).has(step)) throw new Error(`${step} already has a result on ${name}`);
    await this.execute(def, name, `approved by ${by}${written(wroteBy?.(step))}`, { content });
    await onStep?.(step, 'ran');
    const rest = await this.replay(name, options);
    return { ...rest, ran: [step, ...rest.ran] };
  }

  /** Gives every step that has no result on the branch yet its turn. */
  private async replay(
    name: string, { approve = () => false, onStep, wroteBy }: RerunOptions, fixes: Record<string, string> = {},
  ): Promise<RerunResult> {
    const head = this.head(name), result: RerunResult = { ran: [], reused: [], held: [] };
    for (const step of this.pending(name)) {
      const def = this.defs.get(step), before = this.history(step, name)[0]!, note = fixes[step];
      if (!def) throw new Error(`no way to run ${step}`);
      if (def.human && !note) continue; // people are not replayed
      let what: keyof RerunResult = 'ran';
      if (def.reads.some(read => !head.has(read))) { // something it needs is still on hold
        what = 'held';
      } else if (!note && this.sameWay(before, def) && before.reads.every(read => head.get(read.step)?.out === read.out)) {
        head.set(step, before);
        what = 'reused';
      } else if (def.external && !approve(step)) { // nothing leaves the company without a yes
        what = 'held';
      } else {
        await this.execute(def, name, `${note ?? 'run again'}${written(wroteBy?.(step))}`);
      }
      result[what].push(step);
      await onStep?.(step, what);
    }
    return result;
  }

  private sameWay(entry: StepEntry, def: StepDef): boolean {
    const ran = this.ranWith.get(entry);
    return ran?.run === def.run && ran.retry === def.retry;
  }

  /* ---------- 6. Keep: everything but the functions ---------- */

  snapshot(): Snapshot {
    return {
      log: [...this.log],
      results: [...this.blobs],
      branches: [...this.branches].map(([name, head]) => {
        const from = this.origin.get(name);
        return { name, ...(from === undefined ? {} : { from }), head: [...head].map(([step, entry]) => [step, this.log.indexOf(entry)]) };
      }),
      ways: this.log.map(entry => (entry.type === 'step' ? this.ways.get(entry.step)!.indexOf(this.ranWith.get(entry)!) : -1)),
    };
  }

  /**
   * Goes on where a snapshot ended. `ways` brings the functions: for each step every way it was run, in the same order.
   * A snapshot that does not fit together is refused. Changed content is not, `checkLog` finds it.
   */
  static restore({ log, results, branches, ways: used }: Snapshot, ways: ReadonlyMap<string, readonly StepDef[]>): Postflight {
    const flight = new Postflight();
    for (const all of ways.values()) all.forEach(def => flight.define(def));
    for (const [hash, content] of results) flight.blobs.set(hash, content);
    log.forEach((entry, i) => {
      if (entry.type === 'step') {
        const def = ways.get(entry.step)?.[used[i]!];
        if (!def) throw new Error(`no way to run ${entry.step} in entry ${i}`);
        flight.ranWith.set(entry, def);
      }
      flight.log.push(Object.freeze(entry));
    });
    for (const { name, from, head } of branches) {
      flight.branches.set(name, new Map(head.map(([step, seq]) => {
        const entry = log[seq];
        if (entry?.type !== 'step' || entry.step !== step) throw new Error(`no entry ${seq} for ${step}`);
        return [step, entry];
      })));
      if (from === undefined) continue;
      if (!flight.branches.has(from)) throw new Error(`no branch ${from}`);
      flight.origin.set(name, from);
    }
    return flight;
  }

  /* ---------- Lookups that fail loudly ---------- */

  private head(branch: string): Head {
    const head = this.branches.get(branch);
    if (!head) throw new Error(`no branch ${branch}`);
    return head;
  }

  private entry(id: string, branch: string): StepEntry {
    const entry = this.head(branch).get(id);
    if (!entry) throw new Error(`${id} has no result on ${branch}`);
    return entry;
  }
}

/** The step after a fix. */
export const fixed = (def: StepDef, change: StepFix): StepDef => ({ ...def, ...change });

const written = (by: string | undefined): string => (by ? `, written by ${by}` : '');

/** Everything reachable from `id`, without `id` itself. */
function walk(id: string, next: (id: string) => string[]): Set<string> {
  const seen = new Set<string>(), todo = [id];
  for (let at = todo.pop(); at !== undefined; at = todo.pop()) {
    for (const step of next(at)) if (!seen.has(step)) {
      seen.add(step);
      todo.push(step);
    }
  }
  return seen;
}
