import { sha } from './hash.ts';
import { Postflight } from './postflight.ts';
import type { Json, LogEntry, StepEntry } from './types.ts';

/** More than this would block the page, or nobody could read it. */
export const LIMIT = { bytes: 5_000_000, entries: 2000 };

/** The text is not a log this app can read. `message` is written for people and names the line. */
export class LogError extends Error {}

/** The first place where the hashes do not fit. `missing` means there is nothing to compare, so nobody can tell. */
export interface Break { line: number; missing: boolean; why: string }

export interface OwnLog {
  /**
   * The steps of the file. A step that ran more than once has a number from the second time on: `quote (2)`.
   * `out` names the entry here, not the content, because the hashes in the file may be missing or wrong.
   */
  steps: StepEntry[];
  rewinds: number;
  /** Results a check stopped. They are no steps, because nothing was built on them. */
  stops: number;
  /** Nothing here means that every hash fits. */
  broken?: Break;
  /**
   * Connects and searches as always, but only on `main`. It knows no way to run or to check these steps, so every
   * check says "unsure". Its log is empty, because the entries belong to somebody else.
   */
  flight: Postflight;
}

/** The log as text, one entry per line, each step and each stopped result with its content. */
export const logText = ({ log, blobs }: Postflight): string =>
  log.map(entry => `${JSON.stringify(entry.type === 'rewind' ? entry : { ...entry, result: blobs.get(entry.out) })}\n`).join('');

type Fields = Record<string, unknown>;
interface Line { line: number; fields: Fields; entry: LogEntry; result: Json }
type Chained = Pick<Line, 'line' | 'fields' | 'entry'>;

const isRecord = (value: unknown): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value);
const short = (text: string): string => (text.length > 40 ? `${text.slice(0, 39)}…` : text);

const KINDS = {
  text: ['a text', (value: unknown) => typeof value === 'string' && value.trim() !== ''],
  number: ['a whole number', (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0],
  flag: ['true or false', (value: unknown) => typeof value === 'boolean'],
  list: ['a list', Array.isArray],
} as const;

const SHAPE = {
  step: { seq: 'number', step: 'text', agent: 'text', branch: 'text', reads: 'list', external: 'flag' },
  stop: { seq: 'number', step: 'text', agent: 'text', branch: 'text', reads: 'list' },
  rewind: { seq: 'number', step: 'text', from: 'text', branch: 'text', affected: 'list' },
} as const;

function demand(fields: Fields, shape: Record<string, keyof typeof KINDS>, where: string): void {
  for (const [name, kind] of Object.entries(shape)) {
    const [what, fits] = KINDS[kind];
    if (!Object.hasOwn(fields, name)) throw new LogError(`${where}: "${name}" is missing.`);
    if (!fits(fields[name])) throw new LogError(`${where}: "${name}" must be ${what}.`);
  }
}

function parseLine(text: string, line: number): Line {
  const where = `Line ${line}`;
  let fields: unknown;
  try { fields = JSON.parse(text); } catch { throw new LogError(`${where} is not valid JSON.`); }
  if (!isRecord(fields)) throw new LogError(`${where} is not a log entry.`);
  const { type } = fields;
  if (type !== 'step' && type !== 'stop' && type !== 'rewind') throw new LogError(`${where}: "type" must be "step", "stop" or "rewind".`);
  demand(fields, SHAPE[type], where);
  if (type !== 'rewind') {
    for (const read of fields.reads as unknown[]) {
      if (!isRecord(read)) throw new LogError(`${where}: every entry in "reads" needs "step" and "seq".`);
      demand(read, { step: 'text', seq: 'number' }, `${where}, in "reads"`);
    }
    if (!Object.hasOwn(fields, 'result')) throw new LogError(`${where}: "result" is missing.`);
  }
  return { line, fields, entry: fields as unknown as LogEntry, result: (fields.result ?? null) as Json };
}

function parse(text: string): Line[] {
  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((row, i) => ({ row, line: i + 1 })).filter(({ row }) => row.trim());
  if (!rows.length) throw new LogError('This file is empty.');
  if (rows[0]!.row.trimStart().startsWith('[')) throw new LogError('This file is one long list. Postflight needs one entry per line.');
  if (rows.length > LIMIT.entries) {
    throw new LogError(`This log has ${rows.length} entries. Postflight reads up to ${LIMIT.entries}.`);
  }
  return rows.map(({ row, line }) => parseLine(row, line));
}

/** Compares every hash in the file with what is really there. A hash that does not fit says more than a missing one. */
async function findBreak(lines: Chained[], outs: ReadonlyMap<number, string>): Promise<Break | undefined> {
  const differs = (written: unknown, real: string | undefined) => typeof written === 'string' && written !== real;
  /** What the next entry has to name as the one before it. Nothing if that cannot be known. */
  let link: string | undefined = '0', gap: Break | undefined;
  for (const { line, fields, entry } of lines) {
    const { hash, result: _, ...body } = fields, step = entry.type === 'rewind' ? undefined : entry;
    const real = await sha(body);
    const why = link !== undefined && differs(entry.prev, link)
      ? entry === lines[0]!.entry ? 'Something before it is missing.' : 'It does not follow the entry before it.'
      : step && differs(step.out, outs.get(step.seq)) ? 'Its result is not the recorded one.'
        : differs(hash, real) ? 'It is not the recorded entry.'
          : step?.reads.some(read => differs(read.out, outs.get(read.seq))) ? 'It read something else than the log shows.'
            : undefined;
    if (why) return { line, missing: false, why };
    const whole = [entry.prev, ...(step ? [step.out, ...step.reads.map(read => read.out)] : [])].every(one => typeof one === 'string');
    if (!whole || typeof hash !== 'string') gap ??= { line, missing: true, why: 'It has no complete hashes.' };
    link = typeof hash === 'string' ? hash : whole ? real : undefined;
  }
  return gap;
}

/** The first entry of a run that is not what was recorded, `line` counted from 1. Nothing if every hash fits. */
export async function checkLog({ log, blobs }: Postflight): Promise<Break | undefined> {
  const outs = new Map<number, string>(); // by the place in the log, because `seq` may be what was changed
  for (const [i, entry] of log.entries()) {
    if (entry.type !== 'rewind' && blobs.has(entry.out)) outs.set(i, await sha(blobs.get(entry.out)));
  }
  const broken = await findBreak(log.map((entry, i) => ({ line: i + 1, fields: { ...entry }, entry })), outs);
  // This app writes every entry with a hash and without its result.
  const odd = log.findIndex(entry => typeof entry.hash !== 'string' || 'result' in entry) + 1;
  return odd && (!broken || odd < broken.line) ? { line: odd, missing: false, why: 'It is not the recorded entry.' } : broken;
}

/** JavaScript rounds very large whole numbers. A rounded result would be shown as if it were the real one. */
const rounded = (value: unknown): boolean => typeof value === 'number' ? !Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))
  : value !== null && typeof value === 'object' && Object.values(value).some(rounded);

/**
 * Reads a log from a file. What cannot be read is refused with the line it is in. Hashes that do not fit are reported,
 * and the log can still be looked at.
 *
 * Connections come from the entry a step names in `reads`, never from step names alone: a step may have run many times.
 */
export async function readLog(text: string): Promise<OwnLog> {
  if (text.length > LIMIT.bytes) throw new LogError(`This file is too large. Postflight reads up to ${LIMIT.bytes / 1e6} MB.`);
  const lines = parse(text), ids = new Map<number, { step: string; id: string }>(), outs = new Map<number, string>();
  const taken = new Set(lines.map(({ entry }) => entry.step)), runs = new Map<string, number>();
  const flight = new Postflight(), head = flight.branches.get('main')!, steps: StepEntry[] = [];
  let last = -1;

  for (const { line, fields, entry, result } of lines) {
    let tooLarge: boolean;
    try { tooLarge = rounded(fields); } catch { throw new LogError(`Line ${line} cannot be read.`); }
    if (tooLarge) throw new LogError(`Line ${line}: a number is too large to be read exactly. Write it as text.`);
    if (entry.seq <= last) throw new LogError(`Line ${line}: "seq" must be higher than in the entry before.`);
    last = entry.seq;
    if (entry.type === 'rewind') continue;

    const reads = entry.reads.map(({ step, seq }) => {
      const source = ids.get(seq);
      if (source?.step !== step) {
        throw new LogError(`Line ${line} reads "${short(step)}" from entry ${seq}. There is no such step before it.`);
      }
      return { step: source.id, seq, out: String(seq) };
    });

    let hash: string;
    try { hash = await sha(result); } catch { throw new LogError(`Line ${line}: "result" cannot be read.`); }
    outs.set(entry.seq, hash);
    if (entry.type === 'stop') continue; // nobody can have read it

    let run = (runs.get(entry.step) ?? 0) + 1, id = entry.step;
    for (; run > 1 && taken.has(id = `${entry.step} (${run})`);) run++;
    runs.set(entry.step, run);
    taken.add(id);
    ids.set(entry.seq, { step: entry.step, id });
    const out = String(entry.seq);
    flight.blobs.set(out, result);
    const node: StepEntry = { ...entry, step: id, reads, out };
    head.set(id, node);
    steps.push(node);
  }
  if (!steps.length) throw new LogError('There is no step in this log.');

  const broken = await findBreak(lines, outs), total = (type: LogEntry['type']) => lines.filter(({ entry }) => entry.type === type).length;
  return { steps, rewinds: total('rewind'), stops: total('stop'), flight, ...(broken ? { broken } : {}) };
}
