import type { Json } from '../core/index.ts';

export const HONEST = 'Agents in this demo follow fixed rules. Recording, search and replay are real.';

/** `purchase` -> `Purchase` */
export const stepName = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1);

/** `piecesPerBox` -> `pieces per box`. A field called `text` speaks for itself. */
export const fieldName = (key: string): string => key === 'text' ? '' : key.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase();

export const plain = (value: Json | undefined): string => {
  if (value === undefined) return '';
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value);
};

/** Text in quotation marks, so that a sentence is not mistaken for part of ours. */
export const quoted = (value: Json | undefined): string => (typeof value === 'string' ? `“${value}”` : plain(value));

/** `a, b and c` */
export const listed = (all: string[]): string => all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;

/** The fields of a result. A result that is not a record counts as one field without a name. */
export const fieldsOf = (result: Json | undefined): [string, Json][] => {
  if (result === undefined) return [];
  return result === null || typeof result !== 'object' || Array.isArray(result) ? [['', result]] : Object.entries(result);
};

/** A result as one readable line: `pieces 12, total 48`. */
export const resultText = (result: Json | undefined): string =>
  fieldsOf(result).map(([key, value]) => `${fieldName(key)} ${plain(value)}`.trim()).join(', ');

/** `1 step`, `2 steps` */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Cuts a text into parts, `true` for those that contain one of the words. `box` also finds `boxes`. */
export const highlight = (text: string, words: string[]): [string, boolean][] => {
  const safe = words.filter(Boolean).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!safe.length) return [[text, false]];
  const one = `\\b(?:${safe.join('|')})(?:s|es)?\\b`;
  return text.split(new RegExp(`(${one}(?: ${one})*)`, 'i')).map((part, i): [string, boolean] => [part, i % 2 === 1])
    .filter(([part]) => part);
};
