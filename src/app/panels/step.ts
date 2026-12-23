import { el } from '../dom.ts';
import { breakPanel } from './break.ts';
import { stepCard } from './card.ts';
import { button, type DrawPanel } from './panel.ts';

/** The card of any step the visitor opened. "This looks wrong" starts here. */
export const stepPanel: DrawPanel = story => {
  const step = story.open!, back = button('Back', () => story.show(), 'quiet');
  if (story.isSource(step)) {
    return {
      body: [stepCard(story, step), el('p', { class: 'hint' }, 'This is a source. It has no inputs, so there is nothing to check it against.')],
      actions: [back],
    };
  }
  if (story.canBreak(step)) return breakPanel(story);
  if (story.own && !story.mistake) {
    return { body: [stepCard(story, step), el('p', { class: 'hint' }, 'This step has no rule, so nobody could tell that it is wrong. Break another one.')], actions: [back] };
  }
  return {
    body: [stepCard(story, step), ...(story.allRight ? [] : [el('p', { class: 'hint' }, 'Does this look wrong to you? Then Postflight walks back to the step where it began.')])],
    actions: [back, button('This looks wrong', () => story.search(step))],
  };
};
