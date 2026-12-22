import type { Check, Json } from '../../core/index.ts';
import { el } from '../dom.ts';
import type { Origin, Story } from '../story.ts';
import { fieldName, highlight, plain, stepName } from '../text.ts';
import { fields } from './panel.ts';

/** The words for a check. A source has nothing to be checked against, so it never "did its job". */
export const verdict = (story: Story, check: Check | undefined): string => {
  if (!check) return '';
  if (check.result === 'wrong') return 'does not match';
  if (check.result === 'unsure') return 'not sure';
  return story.isSource(check.step) ? 'source' : 'did its job';
};

/** Text in quotation marks, so that a sentence is not mistaken for part of ours. */
const quoted = (value: Json | undefined): string => (typeof value === 'string' ? `“${value}”` : plain(value));

/** What a step read, what it wrote, and what does not match. */
export function stepCard(story: Story, step: string): HTMLElement {
  const { agent, reads } = story.entry(step), check = story.checks.get(step), result = story.output(step);
  const wrong = check?.result === 'wrong', field = wrong ? check.field : undefined;
  const places = field ? story.places(step, field) : [];
  const row = (kind: string, title: string, state: string, content: Node[]) =>
    el('div', { class: `row ${kind}` }, el('b', {}, title), el('span', { class: 'state' }, state), ...content);

  const quote = (origin: Origin) => {
    const text = plain((story.output(origin.step) as Record<string, Json>)[origin.field]);
    return el('blockquote', {}, el('span', { class: 'state' }, `From the ${origin.step}`),
      el('p', {}, ...(fieldName(origin.field) ? [`${fieldName(origin.field)} `] : []), ...highlight(text, origin.words.map(plain)).map(([part, hit]) => (hit ? el('mark', {}, part) : part))));
  };
  const origins = field ? story.origins(step, field) : [];
  const read = reads.map(({ step: from }) => {
    const looked = new Set(places.filter(place => place.step === from).map(place => place.field));
    return row('', `Read the ${from}`, verdict(story, story.checks.get(from)),
      [fields(story.output(from), looked, plain(check?.expected)), ...origins.filter(origin => origin.via === from).map(quote)]);
  });
  const wrote = row(wrong ? 'wrong' : 'wrote', reads.length ? `Wrote the ${step}` : 'What it says', verdict(story, check), [
    fields(result, new Set(field ? [field] : [])),
  ]);
  const should = field && check ? [el('p', { class: 'should' },
    `${stepName(fieldName(field) || field)} should be ${quoted(check.expected)}, not ${quoted(check.found)}.`)] : [];
  return el('article', { class: 'card' },
    el('h2', {}, reads.length ? `What the ${agent} did` : `${stepName(step)}, a source`), ...should, ...read, wrote);
}
