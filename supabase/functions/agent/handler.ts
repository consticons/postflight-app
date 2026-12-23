import type { AgentCall, Reason, Reply } from '../../../src/ai/call.ts';
import { type Job, readCall } from '../../../src/ai/jobs.ts';
import type { Taken } from './limits.ts';
import type { Answered, Used } from './model.ts';

export interface Services {
  /** Missing as long as there is no key. */
  answer?: ((call: AgentCall, job: Job) => Promise<Answered>) | undefined;
  /** Its name. Whoever wants to know what a call costs needs it. */
  model?: string;
  /** Counts the call. Called only for calls that are fine. */
  take(headers: Headers): Promise<Taken>;
}

const HEADERS = {
  'access-control-allow-origin': '*', // open to everybody anyway, the limits protect it
  'access-control-allow-headers': 'apikey, content-type, authorization, x-client-info',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'cache-control': 'no-store',
};
const STATUS: Record<Reason, number> = { off: 503, visitor: 429, day: 429, bad: 400, failed: 502 };
const LARGEST = 20_000;

/** Beside an answer or an error stands what it used. The app does not read it, `npm run check:ai` does. */
type Body = (Reply & { used?: Used[] }) | { ready: boolean; model?: string };
const say = (body: Body, status = 200) => Response.json(body, { status, headers: HEADERS });
const refuse = (error: Reason, used?: Used[]) => say({ error, ...(used ? { used } : {}) }, STATUS[error]);

/** GET says whether agents are switched on. POST answers one call. */
export const handler = ({ answer, model, take }: Services) => async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method === 'GET') return say({ ready: !!answer, ...(answer && model ? { model } : {}) });
  if (request.method !== 'POST') return say({ error: 'bad' }, 405);
  if (!answer) return refuse('off');

  let known: { call: AgentCall; job: Job };
  try {
    if (Number(request.headers.get('content-length')) > LARGEST) return refuse('bad');
    const text = await request.text();
    if (text.length > LARGEST) return refuse('bad');
    known = await readCall(JSON.parse(text));
  } catch { return refuse('bad'); }

  const note = (why: string) => console.error(`${known.call.company} ${known.call.step} ${known.call.task}: ${why.slice(0, 300)}`);
  let asked = false;
  try {
    const taken = await take(request.headers); // if nobody can count, nobody asks
    if (taken !== 'ok') return refuse(taken);
    asked = true;
    const { used, answer: found, problem } = await answer(known.call, known.job);
    if (problem === undefined) return say({ answer: found, used });
    note(problem);
    return refuse('failed', used);
  } catch (error) {
    note(error instanceof SyntaxError ? 'the answer could not be read' : error instanceof Error ? error.message : 'unknown');
    // The API refused the question itself: no such key, no credit, too many at once. Then it costs nothing.
    const { status } = (error ?? {}) as { status?: unknown };
    return refuse('failed', !asked || (typeof status === 'number' && status >= 400 && status < 500) ? [] : undefined);
  }
};
