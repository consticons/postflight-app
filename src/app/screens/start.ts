import { steps } from '../../companies/order.ts';
import { el } from '../dom.ts';
import { drawNet } from '../net.ts';
import type { Screen } from '../router.ts';
import { runCompany, stepEntries } from '../run.ts';
import { HONEST } from '../text.ts';

/** First screen. Sign-in joins here once Supabase is connected. Until then there is only the way in without one. */
export const startScreen: Screen = (root, signal) => {
  const picture = el('div', { class: 'picture' });
  root.append(el('section', { class: 'start' },
    el('div', { class: 'wrap' },
      el('div', { class: 'words' },
        el('h1', {}, 'Rewind', el('br'), 'your agent.'),
        el('p', { class: 'lead' }, 'One agent makes a small mistake. The next one builds on it. '
          + 'Break any step yourself, and Postflight finds it.'),
        el('div', { class: 'ways' },
          el('a', { class: 'btn', href: '#/break' }, 'Try it without an account'),
          el('a', { class: 'btn quiet', href: '#/run' }, 'See an example first')),
        el('a', { class: 'own', href: '#/log' }, 'Load your own log'),
        el('p', { class: 'honest' }, HONEST)),
      picture)));
  void runCompany(steps()).then(flight => {
    if (!signal.aborted) picture.append(drawNet(stepEntries(flight)).element);
  }).catch(console.error); // the picture is missing then, the screen still works
};
