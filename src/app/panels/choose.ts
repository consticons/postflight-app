import { type Choice, companies } from '../../companies/index.ts';
import { el } from '../dom.ts';
import { count } from '../text.ts';

/** Which company runs? Every choice is a link, so a reload and the back button keep it. */
export const chooser = (chosen: Choice, own: boolean): HTMLElement =>
  el('nav', { class: 'choose', 'aria-label': 'Choose a company' }, ...companies.map(one =>
    el('a', { href: `#/${own ? 'break' : 'run'}${one.path}`, 'aria-current': one === chosen && 'true' },
      el('b', {}, one.name),
      el('span', { class: 'agent' }, count(one.make({ mistake: !own }).steps.length, 'step')),
      el('span', { class: 'about' }, one.about))));
