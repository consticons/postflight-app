import type { Json } from '../core/index.ts';

export const HONEST = 'Agents in this demo follow fixed rules. Recording, search and replay are real.';

/** `purchase` -> `Purchase` */
export const stepName = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1);

const words = (key: string) => key.replace(/([A-Z])/g, ' $1').toLowerCase();
const plain = (value: Json): string => {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
};

/** A result as one readable line: `pieces 12, total 48`. */
export const resultText = (result: Json | undefined): string => {
  if (result === undefined) return '';
  if (result === null || typeof result !== 'object' || Array.isArray(result)) return plain(result);
  return Object.entries(result).map(([key, value]) => `${words(key)} ${plain(value)}`).join(', ');
};
