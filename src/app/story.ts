import { AgentError } from '../ai/call.ts';
import type { Company, Fix } from '../companies/company.ts';
import { canonical, checkLog, fixed, Postflight, StepError } from '../core/index.ts';
import type {
  Break, Check, FindResult, Finding, Json, RerunOptions, RerunResult, RewindPlan, Snapshot, StepDef, StepEntry, StopEntry, Verdict,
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

/** A step that ended without a result while the company ran again. Everything before it is done and stays. */
export interface Halt {
  /** No model will answer for the rest of the day either. */
  final?: boolean;
  step: string;
  /** What the visitor reads if the agent failed. Nothing if a built-in check stopped it twice. */
  why?: string;
}

const failure = (cause: unknown): Pick<Halt, 'why' | 'final'> => cause instanceof AgentError
  ? { why: cause.message, final: ['off', 'visitor', 'day'].includes(cause.reason) } : { why: 'It did not finish.' };

/** The two ways to fix a step: the agent gets another instruction, or a check stops its next wrong result. */
export type Way = 'instruction' | 'check';

/** What a saved visit keeps as it is. The rest is a map or comes from the log. */
const KEPT = [
  'phase', 'branch', 'open', 'reading', 'complaint', 'suspects', 'found', 'proposal', 'plan', 'again', 'mistake', 'fixes', 'halt', 'complains',
] as const;
/** Raise it when the shape below or the rules of a company change. Older visits then start from the beginning. */
const VERSION = 2;
type Saved = Pick<Story, typeof KEPT[number]> & {
  version: number; flight: Snapshot; checks: [string, Check][]; drafts: [string, Json][]; draftChecks: [string, Check][]; intact?: [string, Json][];
  verdicts?: [string, Verdict][];
  rest?: [string, Check][];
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
  /** What the check of its step says about each draft, before anybody approves it. */
  draftChecks = new Map<string, Check>();
  /** Every change to a step so far, in order. */
  fixes: { step: string; way: Way | 'rule' }[] = [];
  /** Why running again came to a stop. `goOn` leads on from here. */
  halt: Halt | undefined;
  /** The results of the first run give a reason to complain. A model may also get it right. */
  complains = true;
  busy = false;
  error = '';
  /** Somebody changed the saved log. That stays true, whatever happens next. */
  altered = false;

  readonly company: Company;
  /** The visitor breaks a step of a company without a mistake. Otherwise the company brings its own mistake. */
  readonly own: boolean;
  /** The results before the visitor broke a step. */
  private intact: ReadonlyMap<string, Json> | undefined;
  /** The checks from before the search, for the way back. */
  private rest = new Map<string, Check>();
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
      await this.play(this.company.steps);
      this.complains = this.company.complaint.holds(step => this.output(step));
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
      this.open = undefined;
      const intact = new Map(this.entries.map(entry => [entry.step, this.output(entry.step)!]));
      await this.play(this.stepsWith({ step, result }), () => {
        this.intact = intact;
        this.mistake = { step, result };
      });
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
    const before = this.phase === 'found' ? this.rest : this.checks;
    return this.act('searching', async () => {
      this.open = undefined;
      this.complaint = step;
      this.rest = before;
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
    this.checks = this.company.rules ? this.rest : new Map(); // a rule answers at once, a model leaves time to look
    this.phase = this.branch === 'main' ? 'ran' : 'done';
    if (this.phase === 'done') void this.recheck();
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
      this.halt = undefined;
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
      this.draftChecks = new Map();
      await this.beat(PAUSE.rerun);
      if (this.fix?.rule) way = 'instruction'; // a rule is never only the second try of a model
      const { step } = this.cause!, change = this.change(step, way);
      this.fixes.push({ step, way });
      await this.advance(() => this.core.rerun(step, this.branch, change, this.options()));
    });
  }

  /** Does a fixed rule stand in for the agent of this step, for good? */
  usesRule(step: string): boolean {
    const rule = this.company.rules?.[step];
    return !!rule && this.flight?.defs.get(step)?.run === rule;
  }

  /** Is there a fixed rule that can stand in for the agent of this step? */
  hasSpare(step: string): boolean { return !!this.company.rules?.[step] && !this.usesRule(step); }

  /** The steps whose work was done by a fixed rule, although the agents are a model. */
  get spare(): string[] {
    return this.entries.map(entry => entry.step)
      .filter(step => this.usesRule(step) && (this.output(step) !== undefined || this.drafts.has(step)));
  }

  /**
   * After a stop, or for a draft nobody should approve: the agent tries again, or from now on the fixed rule does its
   * work, or that of everything that is left. What is done stays done.
   */
  goOn(how: 'again' | 'rule' | 'rules' = 'again', step = this.halt?.step): Promise<void> {
    if (!step) return Promise.resolve();
    return this.act('rerunning', async () => {
      for (const one of how === 'again' ? [] : how === 'rule' ? [step] : this.core.pending(this.branch)) {
        if (!this.hasSpare(one)) continue;
        this.core.change(one, this.company.rules![one]!);
        this.fixes.push({ step: one, way: 'rule' });
        this.drafts.delete(one); // the model wrote it
      }
      this.drafts.delete(step);
      await this.advance(() => this.core.resume(this.branch, this.options()));
    });
  }

  /** Asks once more about everything that is not sure. */
  recheck(): Promise<void> {
    return this.act('done', async () => {
      if (this.company.rules) this.changed(); // a model takes its time, so the screen says that it works
      await this.checkAll();
    });
  }

  /** Lets exactly this content leave the company. */
  approve(step: string): Promise<void> {
    return this.act('rerunning', async () => {
      const content = this.drafts.get(step);
      if (content === undefined) throw new Error(`nothing to approve for ${step}`);
      const { held } = this.again;
      try {
        await this.advance(() => this.core.approve(step, this.branch, content, this.options()));
      } catch (error) {
        this.again.held = held; // nothing was sent, so everything still waits
        throw error;
      }
    });
  }

  /* ---------- What the screen reads ---------- */

  /** The first wrong step. */
  get cause(): Finding | undefined { return this.found?.first[0]; }
  get fix(): Fix | undefined { return this.cause && this.fixFor(this.cause.step); }
  /** Did nobody change this step since the visitor broke it? */
  isBroken(step: string): boolean { return this.mistake?.step === step && !this.changes(step); }

  /** How often the instruction of a step was changed, among the first `upTo` fixes. */
  private changes(step: string, upTo = this.fixes.length): number {
    return this.fixes.slice(0, upTo).filter(fix => fix.step === step && fix.way === 'instruction').length;
  }

  /** The next way to put a step right. A model may still get it wrong with the right instruction, then the next one follows. */
  private fixFor(step: string, upTo = this.fixes.length): Fix | undefined {
    const { company, mistake } = this;
    const first = mistake?.step === step ? this.undo(mistake) : company.fixes[step];
    const all = [...(first ? [first] : []), ...company.later?.[step] ?? []];
    return all[Math.min(this.changes(step, upTo), all.length - 1)];
  }

  /** Puts right what the visitor broke. */
  private undo({ step, result }: Mistake): Fix | undefined {
    const { company } = this;
    // The company itself has no mistake, so its own way to run the step is the right one.
    const now = company.instructions[step], def = company.steps.find(({ id }) => id === step);
    if (!now || !def) return undefined;
    const right = new Map(fieldsOf(this.intact?.get(step)));
    const typed = fieldsOf(result).filter(([key, value]) => right.get(key) !== value);
    const was = `Whatever you read, write ${listed(typed.map(([key, value]) => `${fieldName(key)} ${quoted(value)}`.trim()))}`;
    return { was: /[.!?]”$/.test(was) ? was : `${was}.`, now, run: def.run };
  }
  /** What a built-in check has stopped since the last rewind, the latest result of each step. */
  get stopped(): { step: string; result: Json }[] {
    return [...new Map(this.stops.map(stop => [stop.step, stop])).values()];
  }
  /** Every result a built-in check has stopped since the last rewind. */
  get stops(): { step: string; result: Json }[] {
    return this.core.log.filter((entry): entry is StopEntry => entry.type === 'stop' && entry.branch === this.branch)
      .map(({ step, out }) => ({ step, result: this.core.blobs.get(out)! }));
  }
  /** Suspects that are not cleared yet. */
  get possible(): number {
    return this.suspects.filter(step => this.checks.get(step)?.result !== 'cleared').length;
  }
  /** Everything has a result again, and every single one was checked. */
  get allRight(): boolean {
    return this.phase === 'done' && !this.halt && !this.again.held.length
      && this.entries.every(entry => this.checks.get(entry.step)?.result === 'cleared');
  }
  /** Nothing is wrong, but the check of a step did not come to an answer. */
  get onlyUnsure(): boolean { return ![...this.checks.values()].some(check => check.result === 'wrong'); }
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
  /** The first result that is wrong or that nobody could check. */
  get openEnd(): string | undefined {
    const open = (result: Check['result']) => this.entries.find(({ step }) => this.output(step) !== undefined && this.checks.get(step)?.result === result)?.step;
    return open('wrong') ?? open('unsure');
  }
  /** The result somebody notices first after a run: the last one that came out different, or the complaint of the company. */
  get noticed(): string | undefined {
    if (this.mistake) return this.damaged.at(-1) ?? this.mistake.step;
    return !this.own && this.complains ? this.company.complaint.step : undefined;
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
    if (this.halt?.step === step) return { mark: 'held', label: this.halt.why ? 'did not finish' : 'stopped twice' };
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
      version: VERSION, ...kept, flight: this.flight.snapshot(), checks: [...this.checks], drafts: [...this.drafts], draftChecks: [...this.draftChecks],
      ...(this.intact ? { intact: [...this.intact] } : {}),
      ...(this.company.verdicts ? { verdicts: [...this.company.verdicts], rest: [...this.rest] } : {}),
    };
    return JSON.stringify(saved);
  }

  /**
   * Goes on where a saved visit ended. Throws if the text does not fit this company, and must not be used after that.
   * If somebody changed the saved log, the visit still opens and says so. `sealed` is false if anything in the text was
   * changed. If that is not in the log, nobody could see where, so the visit is refused.
   */
  async restore(text: string, sealed = true): Promise<void> {
    const { version, flight, checks, drafts, draftChecks, intact, verdicts, rest, ...kept } = JSON.parse(text) as Saved;
    if (version !== VERSION) throw new Error(`saved by version ${version}`);
    for (const key of KEPT) if (key in kept) Object.assign(this, { [key]: kept[key] });
    this.checks = new Map(checks);
    this.rest = new Map(rest);
    this.drafts = new Map(drafts);
    this.draftChecks = new Map(draftChecks);
    this.intact = intact && new Map(intact);
    for (const [question, verdict] of verdicts ?? []) this.company.verdicts?.set(question, verdict);

    const ways = new Map(this.stepsWith(this.mistake).map(def => [def.id, [def]]));
    this.fixes.forEach(({ step, way }, i) => {
      const all = ways.get(step)!;
      all.push(fixed(all.at(-1)!, this.change(step, way, i)));
    });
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
  private change(step: string, way: Way | 'rule', upTo?: number) {
    if (way === 'rule') return { run: this.company.rules![step]! };
    const fix = this.fixFor(step, upTo);
    if (!fix) throw new Error(`no fix for ${step}`);
    return way === 'check' ? { retry: fix.run } : { run: fix.run };
  }

  private get core(): Postflight {
    if (!this.flight) throw new Error('nothing has run yet');
    return this.flight;
  }

  /**
   * Runs the company from an empty log and shows it entry by entry. The places in the net have to be known before the
   * first step is shown, so fixed rules have finished by then. A model takes its time: its steps are shown as they come.
   * If a step fails, everything is as it was before. `ready` is called once all steps have a result.
   */
  private async play(steps: readonly StepDef[], ready = () => {}): Promise<void> {
    const { flight, entries, shown } = this;
    try {
      if (this.company.rules) {
        this.entries = [];
        this.shown = 0;
        await runCompany(steps, async (entry, now) => {
          this.flight = now;
          this.entries = [...this.entries, entry];
          this.shown++;
          await this.beat(PAUSE.run);
        });
        ready();
      } else {
        this.flight = await runCompany(steps);
        ready();
        this.entries = stepEntries(this.flight);
        for (this.shown = 0; this.shown < this.entries.length;) {
          this.shown++;
          await this.beat(PAUSE.run);
        }
      }
    } catch (error) {
      Object.assign(this, { flight, entries, shown });
      throw error;
    }
    this.phase = 'ran';
  }

  /** Runs a part of the company again and gets everything ready that waits for a yes. A step that fails is a stop, not the end. */
  private async advance(work: () => Promise<unknown>): Promise<void> {
    this.halt = undefined;
    this.again.held = [];
    if (this.company.rules) this.changed();
    try {
      await work();
      this.dropSent();
      await this.finish();
    } catch (error) {
      this.dropSent();
      if (!(error instanceof StepError) || this.signal.aborted) throw error;
      console.warn(error.message);
      this.halt = { step: error.step, ...(error.stopped ? {} : failure(error.cause)) };
      this.again.held = [];
      await this.checkAll();
      this.phase = 'done';
    }
  }

  private options(): RerunOptions {
    return {
      wroteBy: step => (this.usesRule(step) ? 'the fixed rule' : undefined),
      onStep: async (step, what) => {
        this.again[what].push(step);
        if (what !== 'held') this.checks.set(step, await this.core.check(step, this.branch));
        await this.beat(PAUSE.rerun);
      },
    };
  }

  /** A draft that was approved is a result now. */
  private dropSent(): void {
    for (const step of this.drafts.keys()) if (this.output(step) !== undefined) this.drafts.delete(step);
    for (const step of this.draftChecks.keys()) if (!this.drafts.has(step)) this.draftChecks.delete(step);
  }

  private async finish(): Promise<void> {
    for (const step of this.again.held) {
      // A draft that still waits stays as it is. Its step does not write it a second time.
      if (!this.drafts.has(step) && this.entry(step).reads.every(read => this.output(read.step) !== undefined)) {
        const draft = await this.core.draft(step, this.branch);
        this.drafts.set(step, draft);
        this.draftChecks.set(step, await this.core.checkDraft(step, this.branch, draft));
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
      this.error = error instanceof StepError && error.cause instanceof AgentError
        ? error.cause.message : 'That did not work. Nothing else was changed.';
    } finally {
      this.busy = false;
    }
    if (!this.signal.aborted) this.changed();
  }
}
