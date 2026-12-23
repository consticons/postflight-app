import type { Company, Fix } from '../companies/company.ts';
import { canonical, checkLog, fixed, Postflight } from '../core/index.ts';
import type {
  Break, Check, FindResult, Finding, Json, RerunOptions, RerunResult, RewindPlan, Snapshot, StepDef, StepEntry, StopEntry,
} from '../core/index.ts';
import { runCompany, stepEntries } from './run.ts';
import { fieldName, fieldsOf, listed, quoted } from './text.ts';

export type Phase = 'ready' | 'running' | 'ran' | 'searching' | 'found' | 'preview' | 'fix' | 'rerunning' | 'done';

/** How a step looks in the net. Only `wrong` is red and only `right` is blue. */
export type Mark = 'plain' | 'out' | 'suspect' | 'cleared' | 'unsure' | 'wrong' | 'back' | 'gone' | 'right' | 'held';
export interface Look { mark: Mark; label?: string }

/** The field of a source that a wrong value goes back to, the values taken from it, and the step that took them. */
export interface Origin { via: string; step: string; field: string; words: Json[] }

/** What the visitor made a step write instead of its own result. */
export interface Mistake { step: string; result: Json }

/** The two ways to fix a step: the agent gets another instruction, or a check stops its next wrong result. */
export type Way = 'instruction' | 'check';

/** What a saved visit keeps as it is. The rest is a map or comes from the log. */
const KEPT = [
  'phase', 'branch', 'open', 'reading', 'complaint', 'suspects', 'found', 'proposal', 'plan', 'again', 'mistake', 'fixes',
] as const;
/** Raise it when the shape below or the rules of a company change. Older visits then start from the beginning. */
const VERSION = 1;
type Saved = Pick<Story, typeof KEPT[number]> & {
  version: number; flight: Snapshot; checks: [string, Check][]; drafts: [string, Json][]; intact?: [string, Json][];
};

/** Time after each step, so that people can follow. The work itself takes no noticeable time. */
const PAUSE = { run: 160, search: 420, rerun: 260 };

/**
 * One visit, from the first run to the finished second one. Knows nothing about the screen: it changes its state and
 * calls `changed`. The core does the work, nothing here decides what is right or wrong.
 */
export class Story {
  phase: Phase = 'ready';
  flight: Postflight | undefined;
  /** The branch that counts now. */
  branch = 'main';
  /** The steps of the first run, and how many of them are visible so far. */
  entries: StepEntry[] = [];
  shown = 0;
  /** The step whose card is open. */
  open: string | undefined;
  /** The log is open, in front of everything else. */
  reading = false;
  /** The result somebody complained about. */
  complaint: string | undefined;
  suspects: string[] = [];
  /** Checks of the current search or, after running again, of the new results. */
  checks = new Map<string, Check>();
  found: FindResult | undefined;
  /** What a rewind would do, while the preview is open. */
  proposal: RewindPlan | undefined;
  /** The steps that have to run again after the last rewind, and those it did not touch. */
  plan: Pick<RewindPlan, 'affected' | 'untouched'> | undefined;
  again: RerunResult = { ran: [], reused: [], held: [] };
  /** What the held steps would send. A step without a draft waits for another held step. */
  drafts = new Map<string, Json>();
  /** The mistake the visitor built in. Only the screen reads it. The search is never told. */
  mistake: Mistake | undefined;
  /** Every fix so far, in order. */
  fixes: { step: string; way: Way }[] = [];
  busy = false;
  error = '';
  /** Somebody changed the saved log. That stays true, whatever happens next. */
  altered = false;

  readonly company: Company;
  /** The visitor breaks a step of a company without a mistake. Otherwise the company brings its own mistake. */
  readonly own: boolean;
  /** The results before the visitor broke a step. */
  private intact: ReadonlyMap<string, Json> | undefined;
  private readonly changed: () => void;
  private readonly signal: AbortSignal;
  private readonly pause: (ms: number) => Promise<void>;

  constructor(
    company: Company, changed: () => void, signal: AbortSignal,
    pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms)), own = false,
  ) {
    this.company = company;
    this.own = own;
    this.changed = changed;
    this.signal = signal;
    this.pause = pause;
  }

  /* ---------- What the visitor does ---------- */

  run(): Promise<void> {
    return this.act('running', async () => {
      await this.play(await runCompany(this.company.steps));
    });
  }

  /** Can this step get a mistake now? It needs a rule, otherwise nobody could ever tell that it is wrong. */
  canBreak(step: string): boolean {
    return this.own && !this.busy && this.phase === 'ran' && !this.mistake && this.hasRule(step);
  }

  /** The company runs once more from an empty log, and this step writes the given result instead of its own. */
  breakStep(step: string, result: Json): Promise<void> {
    if (!this.canBreak(step) || canonical(result) === canonical(this.output(step))) return Promise.resolve();
    return this.act('running', async () => {
      const flight = await runCompany(this.stepsWith({ step, result }));
      this.intact = new Map(this.entries.map(entry => [entry.step, this.output(entry.step)!]));
      this.mistake = { step, result };
      this.open = undefined;
      await this.play(flight);
    });
  }

  /** Can the visitor open cards right now? */
  get canOpen(): boolean { return !this.busy && ['ran', 'found', 'done'].includes(this.phase); }

  /** Opens the card of a step, or closes it. */
  show(step?: string): void {
    if (!this.canOpen) return;
    if (step && this.output(step) === undefined) return;
    this.open = step === this.cause?.step && this.phase === 'found' ? undefined : step;
    this.reading = false;
    this.changed();
  }

  /** Can the visitor open the log right now? */
  get canRead(): boolean { return !this.busy && !!this.flight; }

  /** Opens the log or closes it. Everything else stays as it was. */
  read(on: boolean): void {
    if (!this.canRead) return;
    this.reading = on;
    this.changed();
  }

  /** "Check that nothing was changed." The first entry that is not what was recorded, or nothing. */
  inspect(): Promise<Break | undefined> { return checkLog(this.core); }

  /** "This looks wrong." */
  search(step: string): Promise<void> {
    return this.act('searching', async () => {
      this.open = undefined;
      this.complaint = step;
      this.checks = new Map();
      this.found = undefined;
      this.suspects = this.core.suspects(step, this.branch);
      await this.beat(PAUSE.search);
      this.found = await this.core.find(step, this.branch, async check => {
        this.checks.set(check.step, check);
        await this.beat(PAUSE.search);
      });
      this.phase = 'found';
    });
  }

  /** Back to all results, without changing anything. */
  leaveSearch(): void {
    if (this.busy) return;
    this.found = this.complaint = this.open = undefined;
    this.suspects = [];
    this.checks = new Map();
    this.phase = this.branch === 'main' ? 'ran' : 'done';
    if (this.phase === 'done') void this.act('done', () => this.checkAll());
    else this.changed();
  }

  /** Shows what would go back. Nothing is written. */
  preview(): void {
    if (this.busy || !this.cause) return;
    this.open = undefined;
    this.proposal = this.core.plan(this.cause.step, this.branch);
    this.phase = 'preview';
    this.changed();
  }

  leavePreview(): void {
    if (this.busy) return;
    this.proposal = undefined;
    this.phase = 'found';
    this.changed();
  }

  /** The visitor confirmed the preview. */
  rewind(): Promise<void> {
    return this.act('fix', async () => {
      const name = `fix-${this.core.branches.size}`;
      const { untouched } = await this.core.rewind(this.cause!.step, name, this.branch);
      this.branch = name;
      this.plan = { affected: this.core.pending(name), untouched }; // with steps that waited already before this rewind
      this.again = { ran: [], reused: [], held: [] };
      this.proposal = undefined;
    });
  }

  /** Fixes the step in one of the two ways and runs everything again that was built on it. */
  rerun(way: Way = 'instruction'): Promise<void> {
    return this.act('rerunning', async () => {
      this.checks = new Map();
      this.again = { ran: [], reused: [], held: [] };
      this.drafts = new Map();
      await this.beat(PAUSE.rerun);
      const { step } = this.cause!, change = this.change(step, way);
      this.fixes.push({ step, way });
      await this.core.rerun(step, this.branch, change, this.options());
      await this.finish();
    });
  }

  /** Lets exactly this content leave the company. */
  approve(step: string): Promise<void> {
    return this.act('rerunning', async () => {
      const content = this.drafts.get(step);
      if (content === undefined) throw new Error(`nothing to approve for ${step}`);
      const { held } = this.again;
      this.again.held = [];
      try {
        await this.core.approve(step, this.branch, content, this.options());
      } catch (error) {
        this.again.held = held; // nothing was sent, so everything still waits
        throw error;
      }
      await this.finish();
    });
  }

  /* ---------- What the screen reads ---------- */

  /** The first wrong step. */
  get cause(): Finding | undefined { return this.found?.first[0]; }
  get fix(): Fix | undefined { return this.cause && this.fixFor(this.cause.step); }
  private fixFor(step: string): Fix | undefined {
    const { company, mistake } = this;
    if (mistake?.step !== step) return company.fixes[step];
    // The company itself has no mistake, so its own way to run the step is the right one.
    const now = company.instructions[step], def = company.steps.find(({ id }) => id === step);
    if (!now || !def) return undefined;
    const right = new Map(fieldsOf(this.intact?.get(step)));
    const typed = fieldsOf(mistake.result).filter(([key, value]) => right.get(key) !== value);
    const was = `Whatever you read, write ${listed(typed.map(([key, value]) => `${fieldName(key)} ${quoted(value)}`.trim()))}`;
    return { was: /[.!?]”$/.test(was) ? was : `${was}.`, now, run: def.run };
  }
  /** What a built-in check has stopped since the last rewind, the latest result of each step. */
  get stopped(): { step: string; result: Json }[] {
    const stops = this.core.log.filter((entry): entry is StopEntry => entry.type === 'stop' && entry.branch === this.branch);
    return [...new Map(stops.map(({ step, out }) => [step, { step, result: this.core.blobs.get(out)! }])).values()];
  }
  /** Suspects that are not cleared yet. */
  get possible(): number {
    return this.suspects.filter(step => this.checks.get(step)?.result !== 'cleared').length;
  }
  /** Everything has a result again, and every single one was checked. */
  get allRight(): boolean {
    return this.phase === 'done' && !this.again.held.length
      && this.entries.every(entry => this.checks.get(entry.step)?.result === 'cleared');
  }
  entry(step: string): StepEntry { return this.entries.find(entry => entry.step === step)!; }
  isSource(step: string): boolean { return !this.entry(step).reads.length; }
  hasRule(step: string): boolean {
    return !this.isSource(step) && !!this.company.steps.find(def => def.id === step)?.check;
  }
  /** Results that came out differently because of the mistake the visitor built in, without the broken step itself. */
  get damaged(): string[] {
    const { intact, mistake } = this;
    if (!intact || !mistake) return [];
    return this.entries.map(entry => entry.step)
      .filter(step => step !== mistake.step && canonical(this.output(step)) !== canonical(intact.get(step)));
  }
  output(step: string): Json | undefined { return this.flight?.output(step, this.branch); }
  /** What the step had written before the last rewind. */
  previous(step: string): Json | undefined { return this.flight?.previous(step, this.branch); }

  /** Which fields a step should have looked at, for the field that is wrong. */
  places(step: string, field: string) { return this.core.places(step, field, this.branch); }

  /** Follows a wrong field through the steps in between, back to the sources they read. */
  origins(step: string, field: string): Origin[] {
    const found: Origin[] = [];
    for (const place of this.places(step, field)) {
      if (this.isSource(place.step)) continue; // read directly, the card shows it anyway
      const value = (this.output(place.step) as Record<string, Json>)[place.field]!;
      for (const { step: source, field: at } of this.places(place.step, place.field)) {
        if (!this.isSource(source)) continue;
        const known = found.find(origin => origin.via === place.step && origin.step === source && origin.field === at);
        if (known) known.words.push(value);
        else found.push({ via: place.step, step: source, field: at, words: [value] });
      }
    }
    return found;
  }

  /** How every step looks right now. */
  looks(): Map<string, Look> {
    return new Map(this.entries.map(({ step }) => [step, this.look(step)]));
  }

  private look(step: string): Look {
    const check = this.checks.get(step);
    if (this.phase === 'searching' || this.phase === 'found') {
      if (!this.suspects.includes(step)) return { mark: 'out' };
      if (!check) return { mark: 'suspect' };
      if (check.result === 'wrong') return { mark: 'wrong', label: 'does not match' };
      if (check.result === 'unsure') return { mark: 'unsure', label: 'not sure' };
      return { mark: 'cleared', label: this.isSource(step) ? 'source' : 'did its job' };
    }
    if (this.phase === 'preview') {
      if (step === this.cause?.step) return { mark: 'wrong' };
      if (!this.proposal?.affected.includes(step)) return { mark: 'out' };
      return { mark: 'back', ...(this.proposal.alreadySent.includes(step) ? { label: 'already sent' } : {}) };
    }
    if (!this.plan || this.phase === 'ran') return { mark: 'plain' };
    if (!this.plan.affected.includes(step)) return { mark: 'plain' };
    if (this.again.held.includes(step)) return { mark: 'held', label: 'waits for you' };
    if (this.output(step) === undefined) return { mark: 'gone' };
    const label = this.again.reused.includes(step) ? { label: 'same as before' } : {};
    if (check?.result === 'wrong') return { mark: 'wrong', label: 'does not match' };
    if (check?.result === 'cleared') return { mark: 'right', ...label };
    return { mark: 'unsure', label: 'not sure' };
  }

  /* ---------- Save and go on later ---------- */

  /** The visit as text. Nothing while something runs: an action is kept as a whole or not at all. */
  save(): string | undefined {
    if (this.busy || !this.flight) return undefined;
    const kept = Object.fromEntries(KEPT.map(key => [key, this[key]])) as Pick<Story, typeof KEPT[number]>;
    const saved: Saved = {
      version: VERSION, ...kept, flight: this.flight.snapshot(), checks: [...this.checks], drafts: [...this.drafts],
      ...(this.intact ? { intact: [...this.intact] } : {}),
    };
    return JSON.stringify(saved);
  }

  /**
   * Goes on where a saved visit ended. Throws if the text does not fit this company, and must not be used after that.
   * If somebody changed the saved log, the visit still opens and says so. `sealed` is false if anything in the text was
   * changed. If that is not in the log, nobody could see where, so the visit is refused.
   */
  async restore(text: string, sealed = true): Promise<void> {
    const { version, flight, checks, drafts, intact, ...kept } = JSON.parse(text) as Saved;
    if (version !== VERSION) throw new Error(`saved by version ${version}`);
    for (const key of KEPT) if (key in kept) Object.assign(this, { [key]: kept[key] });
    this.checks = new Map(checks);
    this.drafts = new Map(drafts);
    this.intact = intact && new Map(intact);

    const ways = new Map(this.stepsWith(this.mistake).map(def => [def.id, [def]]));
    for (const { step, way } of this.fixes) {
      const all = ways.get(step)!;
      all.push(fixed(all.at(-1)!, this.change(step, way)));
    }
    this.flight = Postflight.restore(flight, ways);
    this.entries = stepEntries(this.flight).filter(entry => entry.branch === 'main');
    this.shown = this.entries.length;
    if (this.entries.map(entry => entry.step).join() !== this.company.steps.map(def => def.id).join()) throw new Error('other steps');
    this.altered = !!await this.inspect();
    if (!sealed && !this.altered) throw new Error('changed outside the log');
  }

  /* ---------- Inside ---------- */

  /** The steps of the company, one of them with the mistake of the visitor. */
  private stepsWith(mistake: Mistake | undefined): StepDef[] {
    return this.company.steps.map(def => (def.id === mistake?.step ? { ...def, run: () => mistake.result } : def));
  }

  /** What a fix changes in a step. */
  private change(step: string, way: Way) {
    const fix = this.fixFor(step);
    if (!fix) throw new Error(`no fix for ${step}`);
    return way === 'check' ? { retry: fix.run } : { run: fix.run };
  }

  private get core(): Postflight {
    if (!this.flight) throw new Error('nothing has run yet');
    return this.flight;
  }

  /**
   * Shows a finished run entry by entry. The places in the net have to be known before the first step is shown,
   * so the company has already run by then.
   */
  private async play(flight: Postflight): Promise<void> {
    this.flight = flight;
    this.entries = stepEntries(flight);
    for (this.shown = 0; this.shown < this.entries.length;) {
      this.shown++;
      await this.beat(PAUSE.run);
    }
    this.phase = 'ran';
  }

  private options(): RerunOptions {
    return {
      onStep: async (step, what) => {
        this.again[what].push(step);
        if (what !== 'held') this.checks.set(step, await this.core.check(step, this.branch));
        await this.beat(PAUSE.rerun);
      },
    };
  }

  private async finish(): Promise<void> {
    const known = this.drafts;
    this.drafts = new Map();
    for (const step of this.again.held) {
      // A draft that still waits stays as it is. Its step does not write it a second time.
      if (known.has(step)) this.drafts.set(step, known.get(step)!);
      else if (this.entry(step).reads.every(read => this.output(read.step) !== undefined)) {
        this.drafts.set(step, await this.core.draft(step, this.branch));
      }
    }
    await this.checkAll();
    this.phase = 'done';
  }

  private async checkAll(): Promise<void> {
    for (const { step } of this.entries) {
      if (this.output(step) !== undefined) this.checks.set(step, await this.core.check(step, this.branch));
    }
  }

  private async beat(ms: number): Promise<void> {
    this.changed();
    await this.pause(ms);
    this.signal.throwIfAborted();
  }

  /** One thing at a time. If it fails, the screen goes back to where it was and says so. */
  private async act(phase: Phase, work: () => Promise<void>): Promise<void> {
    if (this.busy || this.signal.aborted) return;
    const last = this.phase;
    this.busy = true;
    this.error = '';
    this.phase = phase;
    try {
      await work();
    } catch (error) {
      if (this.signal.aborted) return;
      console.error(error);
      this.phase = last;
      this.error = 'That did not work. Nothing else was changed.';
    } finally {
      this.busy = false;
    }
    if (!this.signal.aborted) this.changed();
  }
}
