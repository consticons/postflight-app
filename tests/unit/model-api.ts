import Anthropic from '@anthropic-ai/sdk';
import type { Json } from '../../src/core/index.ts';

/** What the real SDK sent, as it would have gone over the network. */
export interface Sent { url: string; headers: Headers; body: Record<string, any> }

/** A made-up answer in the format of the Messages API. */
export const message = (text: string, more: Record<string, unknown> = {}) => ({
  id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: 'end_turn', stop_sequence: null,
  content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 }, ...more,
});

/** The real SDK on a network that does not exist. Nothing here ever reaches the real API. */
export function fakeApi(reply: (sent: Sent) => { status?: number; body: unknown } | Json) {
  const sent: Sent[] = [];
  const client = new Anthropic({
    apiKey: 'not-a-key', maxRetries: 0, baseURL: 'http://nowhere.invalid',
    fetch: async (url, init) => {
      const one: Sent = { url: String(url), headers: new Headers(init?.headers as HeadersInit), body: JSON.parse(String(init?.body)) };
      sent.push(one);
      const given = reply(one), full = given !== null && typeof given === 'object' && 'body' in given ? given as { status?: number; body: unknown } : { body: message(JSON.stringify(given)) };
      return Response.json(full.body, { status: full.status ?? 200 });
    },
  });
  return { client, sent };
}
