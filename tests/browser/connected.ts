import type { Page } from '@playwright/test';

/** The build that is connected to Supabase. Its server does not exist, so every test has to answer for it with `page.route`. */
export const CONNECTED = 'http://localhost:4174/some/folder/';
export const SUPABASE = 'http://supabase.test';

export type Answer = { status?: number; body: unknown };

/** Stands in for the function `agent`. GET says whether a key is there. */
export const fakeAgents = async (page: Page, answer: (call: any) => Answer | Promise<Answer>, ready = true) => {
  await page.route(`${SUPABASE}/functions/v1/agent`, async route => {
    const request = route.request(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const { status = 200, body } = request.method() === 'GET' ? { body: { ready } } : await answer(request.postDataJSON());
    return route.fulfill({ status, headers: cors, json: body });
  });
};
