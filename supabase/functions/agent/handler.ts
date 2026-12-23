import type { AgentCall, Reason, Reply } from '../../../src/ai/call.ts';
import { type Job, readCall } from '../../../src/ai/jobs.ts';
import type { Json } from '../../../src/core/index.ts';
import type { Taken } from './limits.ts';

export interface Services {
  /** Missing as long as there is no key. */
  answer?: ((call: AgentCall, job: Job) => Promise<Json>) | undefined;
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

const say = (body: Reply | { ready: boolean }, status = 200) => Response.json(body, { status, headers: HEADERS });
const refuse = (error: Reason) => say({ error }, STATUS[error]);

/** GET says whether agents are switched on. POST answers one call. */
export const handler = ({ answer, take }: Services) => async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method === 'GET') return say({ ready: !!answer });
  if (request.method !== 'POST') return say({ error: 'bad' }, 405);
  if (!answer) return refuse('off');

  let known: { call: AgentCall; job: Job };
  try {
    if (Number(request.headers.get('content-length')) > LARGEST) return refuse('bad');
    const text = await request.text();
    if (text.length > LARGEST) return refuse('bad');
    known = await readCall(JSON.parse(text));
  } catch { return refuse('bad'); }

  try {
    const taken = await take(request.headers); // if nobody can count, nobody asks
    if (taken !== 'ok') return refuse(taken);
    return say({ answer: await answer(known.call, known.job) });
  } catch (error) {
    // No content of a call may end up in the logs, and an unreadable answer would be quoted in its error.
    const why = error instanceof SyntaxError ? 'the answer was cut off' : error instanceof Error ? error.message : 'unknown';
    console.error(`${known.call.company} ${known.call.step} ${known.call.task}: ${why.slice(0, 300)}`);
    return refuse('failed');
  }
};
