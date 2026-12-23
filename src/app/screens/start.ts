import { account } from '../../account/index.ts';
import { departments, steps } from '../../companies/order.ts';
import { el } from '../dom.ts';
import { drawNet } from '../net.ts';
import { planNet } from '../netplan.ts';
import type { Screen } from '../router.ts';
import { runCompany, stepEntries } from '../run.ts';
import { HONEST } from '../text.ts';

/** First screen. Sign-in is offered only while Supabase is connected. Whoever is signed in goes straight on. */
export const startScreen: Screen = (root, signal) => {
  // If the network is slow, it turns out later that somebody is signed in.
  const now = new AbortController(), again = AbortSignal.any([signal, now.signal]);
  account?.watch(() => {
    now.abort();
    root.replaceChildren();
    void startScreen(root, signal);
  }, again);
  const picture = el('div', { class: 'picture' }), offered = account && !account.user;
  root.append(el('section', { class: 'start' },
    el('div', { class: 'wrap' },
      el('div', { class: 'words' },
        el('h1', {}, 'Rewind', el('br'), 'your agent.'),
        el('p', { class: 'lead' }, 'One AI agent makes a small mistake. The next ones build on it. '
          + 'Postflight finds the step where it began. Break one yourself and see.'),
        el('div', { class: 'ways' },
          el('a', { class: 'btn', href: '#/break' }, account?.user ? 'Go to your company' : 'Try it without an account'),
          ...(offered ? [el('a', { class: 'btn quiet', href: '#/sign-up' }, 'Create account'), el('a', { class: 'btn quiet', href: '#/sign-in' }, 'Sign in')] : []),
          ...(offered ? [] : [el('a', { class: 'btn quiet', href: '#/run' }, 'See an example first')])),
        el('div', { class: 'others' },
          ...(offered ? [el('a', { class: 'own', href: '#/run' }, 'See an example first')] : []),
          el('a', { class: 'own', href: '#/log' }, 'Load your own log')),
        el('p', { class: 'honest' }, HONEST)),
      picture)));
  if (!picture.clientWidth) return; // no room for it on a small screen
  void runCompany(steps()).then(async flight => {
    const entries = stepEntries(flight);
    const plan = await planNet({ items: entries, width: 1000, height: 640, departments }, () => !again.aborted);
    if (!again.aborted) picture.append(drawNet(entries, plan).element);
  }).catch(console.error); // the picture is missing then, the screen still works
};
