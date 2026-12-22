import { el } from '../dom.ts';
import { count, resultText, stepName } from '../text.ts';
import { button, type DrawPanel } from './panel.ts';

const names = (steps: string[]) => steps.map(stepName).join(', ');

/** What goes back, what stays, what has already been sent. Nothing changes here. */
export const previewPanel: DrawPanel = story => {
  const { affected, untouched, alreadySent } = story.proposal!;
  const group = (n: number, title: string, text: string) =>
    el('div', { class: 'group' }, el('b', { class: 'big' }, String(n)), el('h2', {}, title), el('p', {}, text));
  return {
    body: [
      ...(story.fix ? [] : [el('p', { class: 'hint' }, 'There is no fix for your own mistake yet, so the preview ends here.')]),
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

/** Fix it by changing the instruction of the agent. */
export const fixPanel: DrawPanel = story => {
  const { cause, fix, plan } = story, waiting = plan!.affected.length;
  if (!fix) return { body: [el('p', { class: 'hint' }, 'There is no prepared fix for this step.')] };
  return {
    body: [
      el('article', { class: 'card' },
        el('h2', {}, `Instruction for the ${story.entry(cause!.step).agent}`),
        el('div', { class: 'row' }, el('b', {}, 'Until now'), el('p', {}, fix.was)),
        el('div', { class: 'row next' }, el('b', {}, 'From now on'), el('p', {}, fix.now))),
      el('p', { class: 'hint' }, `${count(waiting, 'step')} will run again. Nothing has run yet.`),
    ],
    actions: [button('Change it and run again', () => story.rerun(), 'main', story.busy)],
  };
};
