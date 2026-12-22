import { sha } from './hash.ts';
import type {
  Finding, FindResult, Inputs, Json, LogEntry, NewEntry, RerunOptions, RerunResult, RewindResult, StepDef, StepEntry,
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
  readonly branches = new Map<string, Head>([['main', new Map()]]);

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

  /** Runs a step and records what it read and what it wrote. */
  async step(def: StepDef, branch = 'main'): Promise<StepEntry> {
    this.defs.set(def.id, def);
    return this.execute(def, branch, def.run);
  }

  private async execute(def: StepDef, branch: string, run: StepDef['run'], note?: string): Promise<StepEntry> {
    const head = this.head(branch);
    const reads = def.reads.map(id => {
      const entry = head.get(id);
      if (!entry) throw new Error(`${def.id} reads ${id}, which has no result on ${branch}`);
      return { step: id, seq: entry.seq, out: entry.out };
    });
    // A copy, so that a step cannot change what another step wrote.
    const inputs = structuredClone(this.inputsOf({ reads }));
    const out = await this.put(await run(inputs));
    const entry = await this.append({
      type: 'step' as const, step: def.id, agent: def.agent, branch, reads, out, external: !!def.external,
      ...(note ? { note } : {}),
    });
    head.set(def.id, entry);
    return entry;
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

  /** Sorts step ids by the order they ran in. */
  ordered(ids: Iterable<string>, branch = 'main'): string[] {
    return [...ids].sort((a, b) => this.entry(a, branch).seq - this.entry(b, branch).seq);
  }

  /* ---------- 3. Find: check every step against its own inputs, not against the truth ---------- */

  async find(id: string, branch = 'main'): Promise<FindResult> {
    const suspects = this.ordered([...this.ancestors(id, branch), id], branch);
    const wrong: Finding[] = [], cleared: Finding[] = [], unsure: Finding[] = [];
    for (const step of suspects) {
      const entry = this.entry(step, branch), def = this.defs.get(step);
      if (!def?.check) {
        unsure.push({ step, why: 'no check for this step' });
        continue;
      }
      const verdict = await def.check(this.inputsOf(entry), this.blobs.get(entry.out) as Json);
      const list = verdict.ok === true ? cleared : verdict.ok === false ? wrong : unsure;
      list.push({ step, why: verdict.why ?? '', ...(verdict.field === undefined ? {} : { field: verdict.field }) });
    }
    // A wrong step with another wrong step before it is not the first one.
    const bad = new Set(wrong.map(w => w.step));
    const first = wrong.filter(w => ![...this.ancestors(w.step, branch)].some(a => bad.has(a)));
    return { suspects, cleared, wrong, first, unsure };
  }

  /* ---------- 4. Rewind: a new branch without the wrong step and everything built on it ---------- */

  async rewind(id: string, name: string, branch = 'main'): Promise<RewindResult> {
    if (this.branches.has(name)) throw new Error(`branch ${name} exists`);
    const old = this.head(branch);
    this.entry(id, branch); // before anything is written
    const affected = this.ordered([id, ...this.descendants(id, branch)], branch);
    const head: Head = new Map(old);
    affected.forEach(step => head.delete(step));
    this.branches.set(name, head);
    await this.append({ type: 'rewind' as const, step: id, from: branch, branch: name, affected });
    return {
      branch: name, affected, untouched: [...head.keys()],
      alreadySent: affected.filter(step => old.get(step)?.external),
    };
  }

  /* ---------- 5. Run again: only what depends on the fix, and only if its inputs really changed ---------- */

  async rerun(
    id: string, name: string, fix: StepDef['run'],
    { by = 'a person', from = 'main', approve = () => false }: RerunOptions = {},
  ): Promise<RerunResult> {
    const head = this.head(name), order = this.ordered([id, ...this.descendants(id, from)], from);
    const ran: string[] = [], reused: string[] = [], held: string[] = [];
    for (const step of order) {
      const def = this.defs.get(step), before = this.entry(step, from);
      if (!def) throw new Error(`no way to run ${step}`);
      if (def.human && step !== id) continue; // people are not replayed
      if (def.reads.some(read => !head.has(read))) { // something it needs is still on hold
        held.push(step);
        continue;
      }
      if (step !== id && before.reads.every(read => head.get(read.step)?.out === read.out)) {
        head.set(step, before);
        reused.push(step);
        continue;
      }
      if (def.external && !approve(step)) { // nothing leaves the company without a yes
        held.push(step);
        continue;
      }
      await this.execute(def, name, step === id ? fix : def.run, step === id ? `fixed by ${by}` : 'run again');
      ran.push(step);
    }
    return { ran, reused, held };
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
