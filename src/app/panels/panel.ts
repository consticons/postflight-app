import type { Json } from '../../core/index.ts';
import { el } from '../dom.ts';
import type { Story } from '../story.ts';
import { fieldName, fieldsOf, plain } from '../text.ts';

/** What stands beside the net: the content, and the buttons that always stay in reach. */
export interface Panel { body: Node[]; actions?: Node[] }
export type DrawPanel = (story: Story) => Panel;

export const button = (text: string, onClick: () => unknown, kind: 'main' | 'quiet' = 'main', disabled = false) => {
  const element = el('button', { type: 'button', class: kind === 'main' ? 'btn' : 'btn quiet', 'aria-disabled': disabled && 'true' }, text);
  element.addEventListener('click', () => { if (!disabled) onClick(); });
  return element;
};

/** The fields of a result, the important ones marked. */
export const fields = (result: Json | undefined, marked: ReadonlySet<string> = new Set()) =>
  el('span', { class: 'fields' }, ...fieldsOf(result).map(([key, value]) =>
    el(marked.has(key) ? 'mark' : 'span', {}, fieldName(key) && `${fieldName(key)} `, el('b', {}, plain(value)))));
