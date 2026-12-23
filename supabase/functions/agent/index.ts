import Anthropic from '@anthropic-ai/sdk';
import { handler } from './handler.ts';
import { take, visitorOf } from './limits.ts';
import { answer, MODEL } from './model.ts';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void };

const env = (name: string) => Deno.env.get(name)?.trim() || undefined;
/** A limit has to be a whole number. Anything else counts as the default, never as "no limit". */
const limit = (name: string, normal: number) => (/^\d{1,9}$/.test(env(name) ?? '') ? Number(env(name)) : normal);

const url = env('SUPABASE_URL') ?? '';
const secret = (JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>).default ?? env('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const limits = { perVisitor: limit('AI_CALLS_PER_VISITOR', 80), perDay: limit('AI_CALLS_PER_DAY', 100) };
const apiKey = env('ANTHROPIC_API_KEY'), model = env('AI_MODEL') ?? MODEL;
const client = apiKey ? new Anthropic({ apiKey, timeout: 40_000, maxRetries: 1 }) : undefined;

Deno.serve(handler({
  answer: client && ((call, job) => answer(client, call, job, model)),
  model,
  take: async headers => take(url, secret, await visitorOf(headers, secret), limits),
}));
