/** `ok` means the call was counted and may go out. The others say which limit is reached. */
export type Taken = 'ok' | 'visitor' | 'day';

export interface Limits { perVisitor: number; perDay: number }

/** Counts one call in the database, in one step, so that calls at the same moment cannot slip through together. */
export async function take(
  url: string, secret: string, visitor: string, { perVisitor, perDay }: Limits, go: typeof fetch = fetch,
): Promise<Taken> {
  const response = await go(`${url}/rest/v1/rpc/take_ai_call`, {
    method: 'POST',
    // The older keys are tokens and have to stand in both places, the new ones only in `apikey`.
    headers: { apikey: secret, 'content-type': 'application/json', ...(secret.startsWith('eyJ') ? { authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify({ visitor, per_visitor: perVisitor, per_day: perDay }),
    signal: AbortSignal.timeout(10_000),
  });
  const taken: unknown = response.ok ? await response.json() : undefined;
  if (taken === 'ok' || taken === 'visitor' || taken === 'day') return taken;
  throw new Error(`the limits could not be read: ${response.status}`);
}

/**
 * The address a request came from. A visitor can put anything in front of `x-forwarded-for`, only the last entry was
 * written by the server. An IPv6 connection owns a whole /64 network, so only that part counts.
 */
export function addressOf(headers: Headers): string {
  const address = (headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for')?.split(',').at(-1) ?? '').trim().toLowerCase();
  if (!address.includes(':') || address.includes('.')) return address || 'unknown';
  const [head = '', tail] = address.split('::'), left = head.split(':').filter(Boolean), right = tail?.split(':').filter(Boolean) ?? [];
  const all = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map(part => part.replace(/^0+(?=.)/, '')).join(':');
}

/** A visitor as a number that says nothing about them and changes every day. The address itself is never stored. */
export async function visitorOf(headers: Headers, secret: string, day = new Date().toISOString().slice(0, 10)): Promise<string> {
  const text = new TextEncoder(), key = await crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', key, text.encode(`${day} ${addressOf(headers)}`));
  return [...new Uint8Array(signed)].slice(0, 16).map(byte => byte.toString(16).padStart(2, '0')).join('');
}
