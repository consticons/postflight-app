import { el } from '../dom.ts';
import { resultText, stepName } from '../text.ts';
import { button, type DrawPanel } from './panel.ts';

/** All results of the run. Every row comes from an entry in the log and opens the card of its step. */
export const stepsPanel: DrawPanel = story => {
  const rows = story.entries.slice(0, story.shown).map(({ step, agent }) => {
    const row = el('button', { type: 'button', 'aria-disabled': story.busy && 'true' },
      el('b', {}, stepName(step)), el('span', { class: 'agent' }, agent),
      el('span', { class: 'result' }, resultText(story.output(step))));
    row.addEventListener('click', () => story.show(step));
    return el('li', {}, row);
  });
  const list = el('ol', { class: 'steps', 'aria-label': 'Steps' }, ...rows);
  if (story.phase !== 'ran') return { body: [list] };
  const { step, from, text } = story.company.complaint;
  return {
    body: [
      el('div', { class: 'complaint' },
        el('p', { class: 'agent' }, `${from} writes`),
        el('p', { class: 'quote' }, text(id => story.output(id))),
        button(`Open ${stepName(step)}`, () => story.show(step))),
      el('p', { class: 'hint' }, 'Or open any result that looks wrong to you.'),
      list,
    ],
  };
};
