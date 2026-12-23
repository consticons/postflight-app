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
      group(affected.length, 'undone', affected.length > 1 ? `The ${affected[0]} and everything built on it: ${names(affected.slice(1))}` : names(affected)),
      group(untouched.length, 'stay as they are', names(untouched)),
      ...(alreadySent.length ? [el('div', { class: 'group' },
        el('b', { class: 'big' }, String(alreadySent.length)), el('h2', {}, affected.length > 1 ? `of the ${affected.length} already sent` : 'already sent'),
        el('p', {}, 'What has left the company cannot be taken back. You decide later if a new one goes out.'),
        ...alreadySent.map(step => el('p', { class: 'sent' }, el('b', {}, stepName(step)), ` ${resultText(story.output(step))}`)))] : []),
      el('p', { class: 'hint' }, 'Nothing has changed yet. The old run stays in the log.'),
    ],
    actions: [button('Back', () => story.leavePreview(), 'quiet'),
      ...(story.fix ? [button(`Rewind ${count(affected.length, 'step')}`, () => story.rewind())] : [])],
  };
};

/** Fix it in one of two ways: change the instruction of the agent, or build in a check. */
export const fixPanel: DrawPanel = story => {
  const { cause, fix, plan } = story;
  if (!fix) return { body: [el('p', { class: 'hint' }, 'There is no prepared fix for this step.')] };
  const n = plan!.affected.length, upTo = `${n > 1 ? 'up to ' : ''}${count(n, 'step')} will run again.`;
  const { step } = cause!, { agent, reads } = story.entry(step);
  return {
    body: [
      el('p', { class: 'hint' }, fix.rule ? `The reminder did not help. Now ${upTo}`
        : `Two ways to fix it. ${stepName(upTo)}`),
      el('article', { class: 'card ask' },
        el('h2', {}, fix.rule ? 'Use a fixed rule' : 'Change the instruction'),
        el('div', { class: 'row' }, el('b', {}, story.isBroken(step) ? 'Your mistake, as an instruction' : `The ${agent} until now`), el('p', {}, fix.was)),
        el('div', { class: 'row next' }, el('b', {}, 'From now on'), el('p', {}, fix.now)),
        button(fix.rule ? 'Use it and run again' : 'Change it and run again', () => story.rerun('instruction'), 'main', story.busy)),
      // Behind a check the agent tries again. A fixed rule in its place would be no second try.
      ...(fix.rule ? [] : [el('article', { class: 'card ask' },
        el('h2', {}, 'Or add a check'),
        el('div', { class: 'row' }, el('b', {}, `Right after the ${agent}`),
          el('p', {}, `Compare the ${step} with the ${listed(reads.map(read => read.step))}. If it does not match, stop it and let the agent try again.`)),
        button('Add it and run again', () => story.rerun('check'), 'main', story.busy))]),
    ],
  };
};
