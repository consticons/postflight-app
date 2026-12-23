import type { Page, Route } from '@playwright/test';
import { CONNECTED, SUPABASE } from './connected.ts';

interface Person { id: string; email: string; password: string; confirmed: boolean }
interface Row { user_id: string; id: string; title: string; body: string; saved_at: string }

/** What the tests need from a sign-in service: the link in the last email to somebody. */
export interface Service { link(email: string): Promise<string> }

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A made-up Supabase: accounts, emails and the table `saved_runs`, as far as the app uses them. */
export class FakeSupabase implements Service {
  readonly people: Person[] = [];
  readonly rows: Row[] = [];
  private readonly links = new Map<string, string>();
  /** Set it to let every call fail. */
  down = false;

  async serve(page: Page): Promise<void> {
    await page.route(`${SUPABASE}/**`, route => this.answer(route));
  }

  async link(email: string): Promise<string> { return this.links.get(email)!; }

  private session(person: Person) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const user = { id: person.id, email: person.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
    return { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: person.id, exp })}.c2lnbmF0dXJl`, refresh_token: `refresh-${person.id}`, token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
  }

  private mail(person: Person, type: 'signup' | 'recovery') {
    const { access_token, refresh_token } = this.session(person);
    this.links.set(person.email, `${CONNECTED}#${new URLSearchParams({ access_token, expires_in: '3600', refresh_token, token_type: 'bearer', type })}`);
  }

  private async answer(route: Route): Promise<void> {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const send = (status: number, json?: unknown) => route.fulfill({ status, headers: cors, ...(json === undefined ? {} : { json }) });
    const refuse = (status: number, code: string) => send(status, { code, error_code: code, msg: code, message: code });
    if (method === 'OPTIONS') return send(204);
    if (this.down) return route.abort();
    const body = request.postDataJSON?.() ?? {}, token = request.headers().authorization?.split('.')[1];
    const id = token && JSON.parse(Buffer.from(token, 'base64url').toString()).sub, me = this.people.find(one => one.id === id);
    const known = this.people.find(({ email }) => email === body.email);

    switch (url.pathname) {
      case '/auth/v1/signup': {
        if (known?.confirmed) return send(200, { id: crypto.randomUUID(), email: body.email, identities: [] });
        const person = known ?? { id: crypto.randomUUID(), email: body.email, password: body.password, confirmed: false };
        if (!known) this.people.push(person);
        this.mail(person, 'signup');
        return send(200, { id: person.id, email: person.email, identities: [{}] });
      }
      case '/auth/v1/resend': if (known) this.mail(known, 'signup'); return send(200, {});
      case '/auth/v1/recover': if (known) this.mail(known, 'recovery'); return send(200, {});
      case '/auth/v1/token':
        if (url.searchParams.get('grant_type') === 'refresh_token') return refuse(400, 'refresh_token_not_found');
        if (known?.password !== body.password) return refuse(400, 'invalid_credentials');
        return known!.confirmed ? send(200, this.session(known!)) : refuse(400, 'email_not_confirmed');
      case '/auth/v1/user':
        if (!me) return refuse(403, id ? 'user_not_found' : 'bad_jwt');
        me.confirmed = true; // only the link in the email leads here without a password
        if (method === 'PUT') {
          if (body.password === me.password) return refuse(422, 'same_password');
          me.password = body.password;
        }
        return send(200, this.session(me).user);
      case '/auth/v1/logout': return send(204);
      case '/rest/v1/rpc/delete_account':
        if (!me) return refuse(401, '42501');
        this.people.splice(this.people.indexOf(me), 1);
        this.rows.splice(0, Infinity, ...this.rows.filter(row => row.user_id !== me.id));
        return send(204);
      case '/rest/v1/saved_runs': return this.table(url, method, body, me, send);
      default: return url.pathname.startsWith('/functions/') ? send(200, { ready: false }) : refuse(404, 'not_found');
    }
  }

  private table(url: URL, method: string, body: any, me: Person | undefined, send: (status: number, json?: unknown) => Promise<void>) {
    if (!me) return send(401, { code: '42501', message: 'permission denied' });
    const is = (key: string) => url.searchParams.get(key)?.replace(/^(eq|like)\./, '');
    const start = is('id')?.replace(/%$/, '') ?? '', exact = url.searchParams.get('id')?.startsWith('eq.');
    const hit = (row: Row) => row.user_id === me.id && row.user_id === is('user_id') && (exact ? row.id === start : row.id.startsWith(start));
    if (method === 'POST') {
      if (body.user_id !== me.id) return send(403, { code: '42501', message: 'row-level security' });
      const old = this.rows.findIndex(row => row.user_id === me.id && row.id === body.id);
      if (old >= 0) this.rows.splice(old, 1);
      this.rows.unshift({ ...body, saved_at: new Date().toISOString() });
      return send(201);
    }
    if (method === 'DELETE') {
      for (const row of this.rows.filter(hit)) this.rows.splice(this.rows.indexOf(row), 1);
      return send(204);
    }
    return send(200, this.rows.filter(hit));
  }
}

/** A local Supabase that really runs. Its emails wait in Mailpit. */
export class RealSupabase implements Service {
  private readonly mailpit = process.env.TEST_MAILPIT_URL ?? 'http://127.0.0.1:54324';

  async link(email: string): Promise<string> {
    const { messages } = await (await fetch(`${this.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json() as { messages: { ID: string }[] };
    const { Text } = await (await fetch(`${this.mailpit}/api/v1/message/${messages[0]!.ID}`)).json() as { Text: string };
    return /https?:\/\/[^\s)]+\/verify\?[^\s)]+/.exec(Text)![0];
  }
}
