import type { StepEntry } from '../core/index.ts';
import type { Plan, Room } from './netlayout.ts';
import { stepName } from './text.ts';

/** Sizes in the map. At scale 1 one unit is one pixel. */
export const PILL = 36, DOT = 9;
const ROW = 18;
/** The map a step should get, and how far everything may shrink or grow for it. */
const SPACE = 27000, SMALLEST = .7, LARGEST = 1.5;

export const short = (text: string) => text.length > 22 ? `${text.slice(0, 21)}…` : text;
const wide = (text: string, size: number) => text.length * size * .53;
export const pillWidth = (agent: string) => wide(short(agent), 16) + 44;

/** How large everything is drawn in a place of this size, and the room every step needs. */
export function sizes(entries: readonly StepEntry[], width: number, height: number) {
  const scale = Math.min(LARGEST, Math.max(SMALLEST, Math.sqrt(width * height / Math.max(1, entries.length) / SPACE)));
  // On a small map there is no room for words about the state. The colour and the panel say it.
  const words = scale > SMALLEST;
  const room = ({ step, agent, reads }: StepEntry): Room => {
    const file = wide(short(stepName(step)), 14), state = words ? ROW - 2 : 0;
    if (!reads.length) {
      const high = DOT * 2 + ROW + state + 2, head = DOT - high / 2 + 1;
      return { width: Math.max(file, 40), height: high, head, fileX: 0, fileY: head };
    }
    const high = PILL + ROW + 2 + state, head = (PILL - high) / 2;
    return { width: Math.max(pillWidth(agent), file + 14), height: high, head, fileX: -(file + 14) / 2 + 4, fileY: head + PILL / 2 + 12 };
  };
  const plan: Plan = { width: width / scale, height: height / scale, room };
  return { scale, words, plan };
}
