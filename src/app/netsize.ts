import { type Item, layout, type Layout, type Plan, type Room } from './netlayout.ts';
import { stepName } from './text.ts';

/** Sizes in the map. At scale 1 one unit is one pixel. */
export const PILL = 36, DOT = 9;
const ROW = 18;
/** The words about the state, such as "did its job". */
const STATE = 72;
/** The map a step should get, and how far everything may shrink or grow for it. */
const SPACE = 27000, SMALLEST = .7, LARGEST = 1.9;
/** On a phone the names are larger, and the pin beside them makes room for that. Then a step needs less of the map. */
const PHONE = 600, PHONE_SPACE = 26500;
/** The letters of an agent and of its file, and the room a pill has beside its name. */
export const type = (compact: boolean) => (compact ? { name: 18, file: 16.5, left: 14, sides: 28 } : { name: 16, file: 14, left: 31, sides: 44 });

export const short = (text: string) => text.length > 22 ? `${text.slice(0, 21)}…` : text;
const wide = (text: string, size: number) => text.length * size * .53;
export const pillWidth = (agent: string, compact: boolean) => {
  const { name, sides } = type(compact);
  return wide(short(agent), name) + sides;
};

/** How large everything is drawn in a place of this size, and the room every step needs. */
export function sizes(entries: readonly Item[], width: number, height: number, shrink = 1) {
  const compact = width < PHONE, { file: letters } = type(compact);
  const scale = Math.min(LARGEST, Math.max(SMALLEST, Math.sqrt(width * height / Math.max(1, entries.length) / (compact ? PHONE_SPACE : SPACE)))) * shrink;
  // On a small map there is no room for words about the state. The colour and the panel say it.
  const words = !compact && scale > SMALLEST;
  const room = ({ step, agent, reads }: Item): Room => {
    const file = wide(short(stepName(step)), letters), state = words ? ROW - 2 : 0;
    if (!reads.length) {
      const high = DOT * 2 + ROW + state + 2, head = DOT - high / 2 + 1;
      return { width: Math.max(file, 40), height: high, head, fileX: 0, fileY: head, reach: 0, name: file, state: words ? STATE : 0 };
    }
    const high = PILL + ROW + 2 + state, head = (PILL - high) / 2;
    return { width: Math.max(pillWidth(agent, compact), file + 14), height: high, head, fileX: -(file + 14) / 2 + 4, fileY: head + PILL / 2 + 12, reach: pillWidth(agent, compact) / 2 - PILL / 2, name: file, state: words ? STATE : 0 };
  };
  const plan: Plan = { width: width / scale, height: height / scale, room };
  return { scale, words, compact, plan };
}

/** What a map is made for: the steps, the size of its place on the screen, and the departments. */
export interface Wish { items: Item[]; width: number; height: number; departments: Readonly<Record<string, string>> }
/** A finished map, ready to be drawn. */
export interface NetPlan extends Layout { scale: number; words: boolean; compact: boolean }

export function planMap({ items, width, height, departments }: Wish): NetPlan {
  const land = ({ agent }: Item) => Object.hasOwn(departments, agent) ? departments[agent] : undefined;
  const at = (shrink: number): NetPlan => {
    const { scale, words, compact, plan } = sizes(items, width, height, shrink);
    return { ...layout(items, { ...plan, land }), scale, words, compact };
  };
  // Where it is too tight, everything gets a little smaller.
  const rank = ({ clear, misleading, cut }: NetPlan) => (clear ? 0 : 1000) + misleading + +cut;
  let best = at(1);
  for (let shrink = .94; shrink > .75 && rank(best); shrink -= .06) {
    const next = at(shrink);
    if (rank(next) < rank(best)) best = next;
  }
  return best;
}
