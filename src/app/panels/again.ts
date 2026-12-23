import { canonical, type Json } from '../../core/index.ts';
import { el } from '../dom.ts';
import type { Story } from '../story.ts';
import { count, fieldName, listed, fieldsOf, plain, stepName } from '../text.ts';
import { button, type DrawPanel, fields } from './panel.ts';

/** Before and after, side by side. Fields that stayed the same are left out. */
function change(story: Story, step: string, after: Json | undefined): HTMLElement {
  const now = new Map(fieldsOf(after)), right = story.checks.get(step)?.result === 'cleared';
  const rows = fieldsOf(story.previous(step)).filter(([key, value]) => plain(now.get(key)) !== plain(value));
  if (!rows.length) return el('p', { class: 'same' }, 'Same result as before');
  return el('div', { class: 'change' }, ...rows.flatMap(([key, value]) => [
    el('span', { class: 'field' }, fieldName(key)), el('span', { class: 'was' }, plain(value)), el('span', { class: right ? 'now right' : 'now' }, plain(now.get(key)))]));
}

/** What the built-in check stopped, and what the agent wrote on its second try. */
function stopCard(story: Story, step: string, result: Json): HTMLElement {
  const second = story.output(step) ?? story.drafts.get(step), right = new Map(fieldsOf(second));
  const differs = new Set(fieldsOf(result).filter(([key, value]) => right.get(key) !== value).map(([key]) => key));
  return el('article', { class: 'card' },
    el('h2', {}, 'The new check stopped it'),
    el('div', { class: 'row wrong' }, el('b', {}, `The ${story.entry(step).agent} wrote ${canonical(result) === canonical(story.previous(step)) ? 'the same again' : 'this'}`), el('span', { class: 'state' }, 'nobody read it'), fields(result, differs)),
    ...(second === undefined ? [] : [el('div', { class: 'row next' }, el('b', {}, story.spare.includes(step) ? 'The fixed rule wrote' : 'Second try'), fields(second, differs))]));
}

/** A step ended without a result. There is always a way on, and what is done stays done. */
function haltCard(story: Story): HTMLElement {
  const { step, why } = story.halt!, { agent } = story.entry(step);
  const tries = why ? [] : story.stops.filter(stop => stop.step === step).slice(-2);
  return el('article', { class: 'card ask' },
    el('h2', {}, why ? `The ${agent} did not finish` : `The check stopped the ${agent} twice`),
    ...tries.map(({ result }, i) => el('div', { class: 'row wrong' }, el('b', {}, i ? 'Second try' : 'First try'), el('span', { class: 'state' }, 'nobody read it'), fields(result))),
    el('div', { class: 'row' }, el('p', {}, `${why ? `${why} ` : ''}Everything before the ${step} is done and stays. The rest waits.`)),
    button('Try again', () => story.goOn()),
    ...(story.hasSpare ? [button('Use the fixed rule for this step', () => story.goOn('rule'), 'quiet')] : []));
}

/** Runs again: steps, held steps that wait for a yes, and what came out before and after. */
export const againPanel: DrawPanel = story => {
  const { ran, reused, held } = story.again, done = story.phase === 'done';
  const halt = done ? story.halt : undefined;
  const waiting = held.filter(step => story.drafts.has(step)), blocked = held.filter(step => !story.drafts.has(step));
  const results = story.plan!.affected.filter(step => ran.includes(step) || reused.includes(step));
  return {
    body: [
      ...(halt ? [haltCard(story)] : []),
      ...story.stopped.filter(({ step }) => step !== halt?.step).map(({ step, result }) => stopCard(story, step, result)),
      ...(done && waiting.length ? [
        el('p', { class: 'hint' }, 'These would leave the company. They wait for your yes. In this demo nothing is really sent.'),
        ...waiting.map(step => el('article', { class: 'card ask', 'data-asks': step },
          el('h2', {}, stepName(step)),
          el('div', { class: 'row' }, el('b', {}, 'Sent before'), fields(story.previous(step))),
          el('div', { class: 'row next' }, el('b', {}, 'Would go out now'), fields(story.drafts.get(step))),
          button(`Approve ${step}`, () => story.approve(step)))),
      ] : []),
      ...(blocked.length && done ? [el('p', { class: 'hint' }, `${blocked.map(stepName).join(', ')} will run after that.`)] : []),
      ...(story.spare.length ? [el('p', { class: 'hint' }, `The fixed rule did the work for ${listed(story.spare)}.`)] : []),
      ...(done && !halt ? [el('p', { class: 'hint' }, `${count(ran.length, 'step')} ran again, ${reused.length} reused, ${held.length} waiting. `
        + `${count(story.plan!.untouched.length, 'step')} never touched.`)] : []),
      ...(results.length ? [el('div', { class: 'heads', 'aria-hidden': 'true' }, el('span', {}, 'Before'), el('span', {}, 'After'))] : []),
      el('ol', { class: 'changes', 'aria-label': 'Before and after' }, ...results.map(step => {
        const name = el('button', { type: 'button', 'aria-disabled': !done && 'true' }, stepName(step));
        name.addEventListener('click', () => story.show(step));
        return el('li', {}, name, change(story, step, story.output(step)));
      })),
    ],
  };
};
