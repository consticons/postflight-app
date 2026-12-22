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
  /** The steps of the file. A step that ran more than once has a number from the second time on: `quote (2)`. */
  steps: StepEntry[];
  rewinds: number;
  /** Nothing here means that every hash fits. */
  broken?: Break;
  /**
   * Connects and searches as always, but only on `main`. It knows no way to run or to check these steps, so every
   * check says "unsure". Its log is empty, because the entries belong to somebody else.
   */
  flight: Postflight;
}

/** The log as text, one entry per line, each step with its result. */
export const logText = ({ log, blobs }: Postflight): string =>
  log.map(entry => `${JSON.stringify(entry.type === 'step' ? { ...entry, result: blobs.get(entry.out) } : entry)}\n`).join('');

type Fields = Record<string, unknown>;
interface Line { line: number; fields: Fields; entry: LogEntry; result: Json }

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
  if (type !== 'step' && type !== 'rewind') throw new LogError(`${where}: "type" must be "step" or "rewind".`);
  demand(fields, SHAPE[type], where);
  if (type === 'step') {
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

/** Compares every hash in the file with what is really there. */
async function findBreak(lines: Line[], outs: ReadonlyMap<number, string>): Promise<Break | undefined> {
  let before: LogEntry | undefined;
  for (const { line, fields, entry } of lines) {
    const { hash, result: _, ...body } = fields;
    const missing = typeof hash !== 'string' || typeof entry.prev !== 'string'
      || (entry.type === 'step' && [entry.out, ...entry.reads.map(read => read.out)].some(out => typeof out !== 'string'));
    const why = missing ? 'It has no complete hashes.'
      : entry.seq !== (before ? before.seq + 1 : 0) || entry.prev !== (before?.hash ?? '0') ? 'It does not follow the entry before it.'
        : entry.type === 'step' && entry.out !== outs.get(entry.seq) ? 'Its result is not the recorded one.'
          : (await sha(body)) !== hash ? 'It is not the recorded entry.'
            : entry.type === 'step' && entry.reads.some(read => read.out !== outs.get(read.seq)) ? 'It read something else than the log shows.'
              : undefined;
    if (why) return { line, missing, why };
    before = entry;
  }
  return undefined;
}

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

  for (const { line, entry, result } of lines) {
    if (entry.seq <= last) throw new LogError(`Line ${line}: "seq" must be higher than in the entry before.`);
    last = entry.seq;
    if (entry.type !== 'step') continue;

    const reads = entry.reads.map(({ step, seq }) => {
      const source = ids.get(seq);
      if (source?.step !== step) {
        throw new LogError(`Line ${line} reads "${short(step)}" from entry ${seq}. There is no such step before it.`);
      }
      return { step: source.id, seq, out: outs.get(seq)! };
    });

    let run = (runs.get(entry.step) ?? 0) + 1, id = entry.step;
    for (; run > 1 && taken.has(id = `${entry.step} (${run})`);) run++;
    runs.set(entry.step, run);
    taken.add(id);

    let out: string;
    try { out = await sha(result); } catch { throw new LogError(`Line ${line}: "result" cannot be read.`); }
    ids.set(entry.seq, { step: entry.step, id });
    outs.set(entry.seq, out);
    flight.blobs.set(out, result);
    const node: StepEntry = { ...entry, step: id, reads, out };
    head.set(id, node);
    steps.push(node);
  }
  if (!steps.length) throw new LogError('There is no step in this log.');

  const broken = await findBreak(lines, outs);
  return { steps, rewinds: lines.length - steps.length, flight, ...(broken ? { broken } : {}) };
}
