import type { Json } from '../../core/index.ts';
import { el } from '../dom.ts';
import type { Story } from '../story.ts';
import { fieldName, fieldsOf, highlight, plain } from '../text.ts';

/** What stands beside the net: the content, and the buttons that always stay in reach. */
export interface Panel { body: Node[]; actions?: Node[] }
export type DrawPanel = (story: Story) => Panel;

export const button = (text: string, onClick: () => unknown, kind: 'main' | 'quiet' = 'main', disabled = false) => {
  const element = el('button', { type: 'button', class: kind === 'main' ? 'btn' : 'btn quiet', 'aria-disabled': disabled && 'true' }, text);
  element.addEventListener('click', () => { if (!disabled) onClick(); });
  return element;
};

/** Stands above everything else while a model works. */
export const working = () => el('p', { class: 'hint working', role: 'status' }, 'The AI is working. This can take a moment.');

/** The fields of a result, the important ones marked. In a sentence that contains `word`, only the word is marked. */
export const fields = (result: Json | undefined, marked: ReadonlySet<string> = new Set(), word = '') =>
  el('span', { class: 'fields' }, ...fieldsOf(result).map(([key, value]) => {
    const name = fieldName(key) && `${fieldName(key)} `;
    const parts = marked.has(key) && typeof value === 'string' ? highlight(value, [word]) : [];
    if (parts.length > 1) return el('span', {}, name, ...parts.map(([part, hit]) => (hit ? el('mark', {}, part) : part)));
    return el(marked.has(key) ? 'mark' : 'span', {}, name, el('b', {}, plain(value)));
  }));
