import { type Choice, companies } from '../../companies/index.ts';
import { kinds, recorded, real } from '../agents.ts';
import { el } from '../dom.ts';
import { count } from '../text.ts';

const current = (yes: boolean) => ({ 'aria-current': yes && 'true' });

/**
 * Which company runs, and on what kind of agents? Every choice is a link, so a reload and the back button keep it.
 * `ready` says whether real AI agents are switched on. As long as there is only one kind, nobody is asked for it.
 */
export function chooser(chosen: Choice, own: boolean, ready: boolean): HTMLElement[] {
  const href = (one: Choice) => `#/${own ? 'break' : 'run'}${one.path}`;
  const kind = [real, recorded].find(all => all.includes(chosen)) ?? [], agents = kinds(chosen, own, ready);
  return [
    el('nav', { class: 'choose', 'aria-label': 'Choose a company' }, ...companies.map(one =>
      el('a', { href: href(kind.find(({ name }) => name === one.name) ?? one), ...current(one.name === chosen.name) },
        el('b', {}, one.name),
        el('span', { class: 'agent' }, count(one.make({ mistake: !own }).steps.length, 'step')),
        el('span', { class: 'about' }, one.about)))),
    ...(agents.length > 1 ? [el('nav', { class: 'kinds', 'aria-label': 'Choose the agents' }, ...agents.map(({ name, choice }) =>
      el('a', { href: href(choice), ...current(choice.path === chosen.path) }, name)))] : []),
  ];
}
