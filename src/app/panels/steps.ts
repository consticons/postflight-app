import { el } from '../dom.ts';
import type { Story } from '../story.ts';
import { count, resultText, stepName } from '../text.ts';
import { button, type DrawPanel, working } from './panel.ts';

/** Results of the run. Every row comes from an entry in the log and opens the card of its step. */
function list(story: Story, label: string, wanted: (step: string) => boolean = () => true): HTMLElement {
  const rows = story.entries.slice(0, story.shown).filter(({ step }) => wanted(step)).map(({ step, agent }) => {
    const row = el('button', { type: 'button', 'aria-disabled': story.busy && 'true' },
      el('b', {}, stepName(step)), el('span', { class: 'agent' }, agent),
      el('span', { class: 'result' }, resultText(story.output(step))));
    row.addEventListener('click', () => story.show(step));
    return el('li', {}, row);
  });
  return el('ol', { class: 'steps', 'aria-label': label }, ...rows);
}

const hint = (text: string) => el('p', { class: 'hint' }, text);

/** Somebody notices a wrong result. This is where the search starts. */
const notice = (who: string, text: string, step: string, story: Story) => el('div', { class: 'complaint' },
  el('p', { class: 'agent' }, who), el('p', { class: 'quote' }, text), button(`Open ${stepName(step)}`, () => story.show(step)));

export const stepsPanel: DrawPanel = story => {
  if (story.phase === 'ready') {
    return { body: [hint(story.own ? 'First every agent does its job. Then you break one step, and Postflight looks for it.'
      : story.company.rules ? 'Run it and see if somebody complains.' : 'One agent in here makes a small mistake. Run it and see who notices.')] };
  }
  if (story.phase !== 'ran') return { body: [...(story.busy && story.company.rules ? [working()] : []), list(story, 'Steps')] };

  if (story.own && !story.mistake) {
    const breakable = (step: string) => story.hasRule(step);
    return {
      body: [
        hint(`${story.company.rules ? 'Nobody has checked these results yet.' : 'Every agent did its job.'} Choose a step and change its result.`),
        list(story, 'Steps you can break', breakable),
        hint('These cannot be checked, so they cannot be broken. A source has no inputs to compare it with.'),
        list(story, 'Steps you cannot break', step => !breakable(step)),
      ],
    };
  }
  if (story.mistake) {
    const { mistake: { step }, damaged } = story, changed = new Set([step, ...damaged]);
    return {
      body: [
        notice(`You changed the ${step}`, damaged.length
          ? `${count(damaged.length, 'other result')} came out different.` : 'No other result changed. Your mistake stayed in this step.', story.noticed!, story),
        hint('Can Postflight find where it began? It is not told what you changed. Start with this result, or with any other that looks wrong.'),
        list(story, 'Changed by your mistake', step => changed.has(step)),
        hint('These results are the same as before.'),
        list(story, 'Not changed', step => !changed.has(step)),
      ],
    };
  }
  if (!story.complains) {
    return {
      body: [
        el('div', { class: 'complaint' }, el('p', { class: 'quote' }, 'Nobody complained.'),
          el('p', { class: 'calm' }, 'This time the mistake we expected did not reach the customer. Open any result, or break a step yourself.'),
          el('a', { class: 'btn', href: location.hash.replace('#/run', '#/break') }, 'Break a step yourself')),
        list(story, 'Steps'),
      ],
    };
  }
  const { from, text } = story.company.complaint;
  return {
    body: [
      notice(`${from} writes`, text(id => story.output(id)), story.noticed!, story),
      hint('Or open any result that looks wrong to you.'),
      list(story, 'Steps'),
    ],
  };
};
