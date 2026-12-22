import { el } from '../dom.ts';
import { count, listed, resultText, stepName } from '../text.ts';
import { button, type DrawPanel } from './panel.ts';

const names = (steps: string[]) => steps.map(stepName).join(', ');

/** What goes back, what stays, what has already been sent. Nothing changes here. */
export const previewPanel: DrawPanel = story => {
  const { affected, untouched, alreadySent } = story.proposal!;
  const group = (n: number, title: string, text: string) =>
    el('div', { class: 'group' }, el('b', { class: 'big' }, String(n)), el('h2', {}, title), el('p', {}, text));
  return {
    body: [
      ...(story.fix ? [] : [el('p', { class: 'hint' }, 'There is no prepared fix for this step, so the preview ends here.')]),
      group(affected.length, 'go back', names(affected)),
      group(untouched.length, 'stay as they are', names(untouched)),
      ...(alreadySent.length ? [el('div', { class: 'group' },
        el('b', { class: 'big' }, String(alreadySent.length)), el('h2', {}, 'already sent'),
        el('p', {}, 'These left the company and cannot be taken back.'),
        ...alreadySent.map(step => el('p', { class: 'sent' }, el('b', {}, stepName(step)), ` ${resultText(story.output(step))}`)))] : []),
      el('p', { class: 'hint' }, 'Nothing has changed yet. The old run stays readable.'),
    ],
    actions: [button('Back', () => story.leavePreview(), 'quiet'),
      ...(story.fix ? [button(`Rewind ${count(affected.length, 'step')}`, () => story.rewind())] : [])],
  };
};

/** Fix it in one of two ways: change the instruction of the agent, or build in a check. */
export const fixPanel: DrawPanel = story => {
  const { cause, fix, plan } = story;
  if (!fix) return { body: [el('p', { class: 'hint' }, 'There is no prepared fix for this step.')] };
  const { step } = cause!, { agent, reads } = story.entry(step);
  return {
    body: [
      el('p', { class: 'hint' }, `Choose one way. Then ${count(plan!.affected.length, 'step')} will run again. Nothing has run yet.`),
      el('article', { class: 'card ask' },
        el('h2', {}, 'Change the instruction'),
        el('div', { class: 'row' }, el('b', {}, `The ${agent} until now`), el('p', {}, fix.was)),
        el('div', { class: 'row next' }, el('b', {}, 'From now on'), el('p', {}, fix.now)),
        button('Change it and run again', () => story.rerun('instruction'), 'main', story.busy)),
      el('article', { class: 'card ask' },
        el('h2', {}, 'Or add a check'),
        el('div', { class: 'row' }, el('b', {}, `Right after the ${agent}`),
          el('p', {}, `Compare the ${step} with the ${listed(reads.map(read => read.step))}. If it does not match, stop it before anyone reads it. The agent has to try again.`)),
        button('Add it and run again', () => story.rerun('check'), 'main', story.busy)),
    ],
  };
};
