import { canonical, type Inputs, type Json } from '../core/index.ts';

/**
 * One question to a real AI agent. The browser names the step and hands over what the step read. It never sends an
 * instruction of its own, so the function that holds the key is of little use for anything else. Results that visitors
 * change do reach the model, as data and only a few hundred characters long.
 */
export interface AgentCall {
  /** The name of the company, as in `companies`. */
  company: string;
  step: string;
  /** Do the work of the step, or check a result of it. */
  task: 'run' | 'check';
  inputs: Inputs;
  /** The instruction with the mistake the company brings, instead of the right one. */
  mistaken?: boolean;
  /** The right instruction with the reminder in `CAREFUL`. */
  careful?: boolean;
  /** `run` after a built-in check stopped this result: the second try. */
  stopped?: Json;
  /** `check`: the result to look at. */
  result?: Json;
}

/** Answers a call: the result of the step, or a `Verdict` for a check. */
export type Ask = (call: AgentCall) => Promise<Json>;

/** Added to an instruction that was right but not followed. */
export const CAREFUL = 'Before you answer, compare every field with what you read.';

/** Why there is no answer, and what the visitor reads then. */
export const REASONS = {
  off: 'The real AI agents are not switched on. The company still runs on fixed rules.',
  visitor: 'You have used all your AI calls for today. The company still runs on fixed rules.',
  day: 'All AI calls for today are used up. The company still runs on fixed rules.',
  bad: 'The AI agent did not accept this step.',
  failed: 'The AI agent did not answer.',
} as const;
export type Reason = keyof typeof REASONS;

/** What the function sends back. */
export type Reply = { answer: Json } | { error: Reason };

export class AgentError extends Error {
  readonly reason: Reason;
  constructor(reason: Reason, options?: ErrorOptions) {
    super(REASONS[reason], options);
    this.reason = reason;
  }
}

/* ---------- Ask the function ---------- */

const isReason = (value: unknown): value is Reason => typeof value === 'string' && Object.hasOwn(REASONS, value);

/** Where the function lives, and the public key of the project. */
export interface Place { url: string; key: string; fetch?: typeof fetch }

const send = ({ url, key, fetch: go = fetch }: Place, init: RequestInit) =>
  go(`${url.replace(/\/+$/, '')}/functions/v1/agent`, { ...init, headers: { apikey: key, 'content-type': 'application/json' } });

/** Is there a key behind the function? Any doubt means no, and the app stays on fixed rules. */
export async function agentsReady(place: Place): Promise<boolean> {
  try {
    const response = await send(place, { method: 'GET', signal: AbortSignal.timeout(8_000) });
    return response.ok && (await response.json() as { ready?: unknown }).ready === true;
  } catch { return false; }
}

/** How long a failure is kept back, and whether the agent is asked again after that. */
interface Pause { over: Promise<void>; again: boolean }

/**
 * A page that goes away stops its calls. That is no failure of the agent, so nobody hears of it. If the page is still
 * here after a while, the agent is asked again. A reload can take longer than that. Then a failure is kept back for
 * just a moment: calls stop when the new page has arrived, so the old one is gone before anybody is blamed.
 */
export function departure(wait: number, moment = 3000, now = Date.now) {
  let at = -Infinity;
  const pause = (time: number, again: boolean): Pause => ({ over: new Promise(done => setTimeout(done, time)), again });
  return {
    leave: (): void => { at = now(); },
    /** The page was brought back. What stopped meanwhile is asked again soon. */
    back: (soon = 2000): void => { at = Math.min(at, now() - wait + soon); },
    /** Nothing if nobody has asked to leave this page. */
    pause: (): Pause | undefined => {
      if (at === -Infinity) return undefined;
      const left = at + wait - now();
      return left > 0 ? pause(left, true) : pause(moment, false);
    },
  };
}

export const askFunction = (place: Place, leaving: () => Pause | undefined = () => undefined): Ask => async function ask(call) {
  let reply: Partial<Record<'answer' | 'error', Json>>;
  try {
    const response = await send(place, { method: 'POST', body: JSON.stringify(call), signal: AbortSignal.timeout(100_000) });
    reply = await response.json() as typeof reply;
  } catch (cause) {
    const pause = leaving();
    await pause?.over;
    if (pause?.again) return ask(call);
    throw new AgentError('failed', { cause });
  }
  if (reply?.answer !== undefined && reply.error === undefined) return reply.answer;
  throw new AgentError(isReason(reply?.error) ? reply.error : 'failed');
};

/* ---------- Recorded runs ---------- */

/** The answers of an earlier run, by call. */
export type Recording = Record<string, Json>;

/** Keeps every answer, so that the same run can be shown again without a key. */
export function recorder(ask: Ask): { ask: Ask; recording: Recording } {
  const recording: Recording = {};
  return { recording, ask: async call => (recording[canonical(call)] = await ask(call)) };
}

/** Answers only what was recorded. Everything that uses this has to be labelled "recorded run". */
export const playback = (recording: Recording): Ask => async call => {
  const key = canonical(call);
  if (!Object.hasOwn(recording, key)) throw new AgentError('failed', { cause: 'not in the recording' });
  return structuredClone(recording[key]!);
};
