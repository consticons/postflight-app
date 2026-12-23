import type { Json } from '../../core/index.ts';
import { el } from '../dom.ts';
import type { Story } from '../story.ts';
import { fieldName, fieldsOf, plain, stepName } from '../text.ts';
import { stepCard } from './card.ts';
import { button, type Panel } from './panel.ts';

/** Far more than any company here needs, and small enough that every later calculation stays exact. */
const LIMIT = 1_000_000;

/** What somebody has typed so far, by step and field, so that a look at another step does not lose it. */
const typed = new WeakMap<Story, Map<string, string>>();

/** One field of a result as an input. `read` gives the new value, or says what is wrong with it. */
function input(key: string, value: Json): { row: HTMLElement; read(): { value: Json } | { problem: string } } {
  const name = stepName(fieldName(key) || 'text');
  if (typeof value === 'boolean') {
    const choice = el('select', {}, ...[true, false].map(one => el('option', { value: String(one), selected: one === value }, plain(one))));
    return { row: el('label', {}, el('span', {}, name), choice), read: () => ({ value: choice.value === 'true' }) };
  }
  if (typeof value === 'number') {
    const number = el('input', { type: 'number', step: 'any', value, autocomplete: 'off' });
    return {
      row: el('label', {}, el('span', {}, name), number),
      read: () => (Number.isFinite(number.valueAsNumber) && Math.abs(number.valueAsNumber) <= LIMIT
        ? { value: number.valueAsNumber } : { problem: `${name} needs a number between −${LIMIT.toLocaleString('en')} and ${LIMIT.toLocaleString('en')}.` }),
    };
  }
  const text = el('input', { type: 'text', value: plain(value), maxlength: 120, autocomplete: 'off' });
  return {
    row: el('label', {}, el('span', {}, name), text),
    read: () => (text.value.trim() ? { value: text.value.trim() } : { problem: `${name} cannot be empty.` }),
  };
}

/** The card of a step that still did its job, with its result to change. */
export function breakPanel(story: Story): Panel {
  const step = story.open!, before = fieldsOf(story.output(step));
  const inputs = before.map(([key, value]) => ({ key, ...input(key, value) }));
  const problem = el('p', { class: 'problem', role: 'alert' }), draft = typed.get(story) ?? new Map<string, string>();
  typed.set(story, draft);
  for (const { key, row } of inputs) {
    const field = row.querySelector<HTMLInputElement | HTMLSelectElement>('input,select')!, id = `${step} ${key}`;
    field.value = draft.get(id) ?? field.value;
    field.addEventListener('input', () => { draft.set(id, field.value); });
  }
  const go = () => {
    const result: Record<string, Json> = {};
    for (const { key, read } of inputs) {
      const now = read();
      if ('problem' in now) { problem.textContent = now.problem; return; }
      result[key] = now.value;
    }
    if (before.every(([key, value]) => result[key] === value)) problem.textContent = 'Change something first.';
    else {
      typed.delete(story);
      void story.breakStep(step, result);
    }
  };
  const form = el('div', { class: 'card break', role: 'group', 'aria-label': `Change the ${step}` },
    el('h2', {}, 'Make it wrong'), el('p', { class: 'enough' }, 'One wrong value is enough.'), ...inputs.map(({ row }) => row), problem);
  form.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) go();
  });
  form.addEventListener('input', () => { problem.textContent = ''; });
  return {
    body: [form, stepCard(story, step)],
    actions: [button('Back', () => story.show(), 'quiet'), button('Run with this mistake', go)],
  };
}
