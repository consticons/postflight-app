import type { Json } from '../../core/index.ts';
import { el } from '../dom.ts';
import type { Story } from '../story.ts';
import { count, fieldName, fieldsOf, plain, stepName } from '../text.ts';
import { button, type DrawPanel, fields } from './panel.ts';

/** Before and after, side by side. Fields that stayed the same are left out. */
function change(story: Story, step: string, after: Json | undefined): HTMLElement {
  const now = new Map(fieldsOf(after)), right = story.checks.get(step)?.result === 'cleared';
  const rows = fieldsOf(story.output(step, story.before)).filter(([key, value]) => plain(now.get(key)) !== plain(value));
  if (!rows.length) return el('p', { class: 'same' }, 'Same result as before');
  return el('div', { class: 'change' }, ...rows.flatMap(([key, value]) => [
    el('span', { class: 'field' }, fieldName(key)), el('span', { class: 'was' }, plain(value)), el('span', { class: right ? 'now right' : 'now' }, plain(now.get(key)))]));
}

/** Runs again: steps, held steps that wait for a yes, and what came out before and after. */
export const againPanel: DrawPanel = story => {
  const { ran, reused, held } = story.again, done = story.phase === 'done';
  const waiting = held.filter(step => story.drafts.has(step)), blocked = held.filter(step => !story.drafts.has(step));
  const results = story.plan!.affected.filter(step => ran.includes(step) || reused.includes(step));
  return {
    body: [
      ...(done && waiting.length ? [
        el('p', { class: 'hint' }, 'These would leave the company. They wait for your yes. In this demo nothing is really sent.'),
        ...waiting.map(step => el('article', { class: 'card ask' },
          el('h2', {}, stepName(step)),
          el('div', { class: 'row' }, el('b', {}, 'Sent before'), fields(story.output(step, story.before))),
          el('div', { class: 'row next' }, el('b', {}, 'Would go out now'), fields(story.drafts.get(step))),
          button(`Approve ${step}`, () => story.approve(step)))),
      ] : []),
      ...(blocked.length && done ? [el('p', { class: 'hint' }, `${blocked.map(stepName).join(', ')} will run after that.`)] : []),
      ...(done ? [el('p', { class: 'hint' }, `${count(ran.length, 'step')} ran again, ${reused.length} reused, ${held.length} waiting. `
        + `${count(story.plan!.untouched.length, 'step')} never touched.`)] : []),
      el('div', { class: 'heads', 'aria-hidden': 'true' }, el('span', {}, 'Before'), el('span', {}, 'After')),
      el('ol', { class: 'changes', 'aria-label': 'Before and after' }, ...results.map(step => {
        const name = el('button', { type: 'button', 'aria-disabled': !done && 'true' }, stepName(step));
        name.addEventListener('click', () => story.show(step));
        return el('li', {}, name, change(story, step, story.output(step)));
      })),
    ],
  };
};
