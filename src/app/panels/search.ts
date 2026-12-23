import { el } from '../dom.ts';
import { count, stepName } from '../text.ts';
import { stepCard, verdict } from './card.ts';
import { button, type DrawPanel } from './panel.ts';

/** The suspects, last one first, and what came out for each so far. */
export const searchPanel: DrawPanel = story => {
  const others = story.entries.length - story.suspects.length;
  return {
    body: [
      el('p', { class: 'hint' }, `${stepName(story.complaint!)} builds on these steps. ${others ? `The ${others === 1 ? 'other one' : `other ${others}`} cannot be the cause.` : ''}`),
      el('ol', { class: 'checks', 'aria-label': 'Possible causes' }, ...[...story.suspects].reverse().map(step => {
        const check = story.checks.get(step);
        return el('li', { class: check?.result ?? 'open' },
          el('b', {}, stepName(step)), el('span', { class: 'state' }, verdict(story, check)));
      })),
    ],
  };
};

/** The result of the search: the first wrong step, or the honest answer that there is none. */
export const foundPanel: DrawPanel = story => {
  const { cleared, first, unsure, suspects } = story.found!, cause = story.cause;
  const back = button('Back', () => story.leaveSearch(), 'quiet');
  const notSure = unsure.length
    ? [el('p', { class: 'hint' }, `Not sure about ${unsure.map(({ step }) => stepName(step)).join(', ')}. ${story.company.rules ? unsure[0]!.why : 'There is no check for it.'}`)] : [];
  const checked = cleared.filter(({ step }) => !story.isSource(step)).length;
  if (!cause) {
    return {
      body: [el('p', { class: 'hint' }, `${count(checked, 'step')} checked, ${count(suspects.length - unsure.length - checked, 'source')}. ${unsure.length
        ? 'None of the checked ones is wrong.' : 'Each result follows from what the step read.'}`), ...notSure,
      ...(story.mistake && !suspects.includes(story.mistake.step)
        ? [el('p', { class: 'hint' }, `${stepName(story.complaint!)} does not build on the ${story.mistake.step} you changed.`)] : [])],
      actions: [back, ...(unsure.length && story.company.rules ? [button('Check again', () => story.search(story.complaint!))] : [])],
    };
  }
  return {
    body: [
      ...(story.isBroken(cause.step)
        ? [el('p', { class: 'hint found' }, 'This is the step you broke. The search was not told.')] : []),
      stepCard(story, cause.step),
      el('p', { class: 'hint' }, `${cleared.length} of ${count(suspects.length, 'possible cause')} cleared.`),
      ...notSure,
      ...(first.length > 1 ? [el('p', { class: 'hint' },
        `Also wrong: ${first.slice(1).map(({ step }) => stepName(step)).join(', ')}. Fix this one first, then look again.`)] : []),
    ],
    actions: [back, button('See what gets undone', () => story.preview())],
  };
};
