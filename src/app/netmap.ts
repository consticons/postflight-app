import { el } from './dom.ts';
import { drawNet, keyOf, type Net } from './net.ts';
import type { Item } from './netlayout.ts';
import { planNet } from './netplan.ts';
import type { NetPlan } from './netsize.ts';
import type { Look } from './story.ts';

/** Here the panel comes below the net. */
export const small = matchMedia('(max-width:1100px)');

/** What the map shows right now. */
export interface View {
  looks: ReadonlyMap<string, Look>;
  /** How many steps are visible. All of them if left out. */
  shown?: number;
  open?: string | undefined;
  /** The steps from the complaint back to the cause. */
  way?: readonly string[];
  /** The step the panel is about. On a small screen the net then shrinks to a strip around it, so that the panel fits. */
  focus?: string | undefined;
  /** Can steps be clicked? */
  pick: boolean;
}

export interface NetMap {
  element: HTMLElement;
  /** Draws these steps, or the text if there are none. */
  update(items: readonly Item[], view: View): void;
}

interface Options {
  departments?: Readonly<Record<string, string>> | undefined;
  onPick(step: string): void;
  /** Stands there while there is no map. */
  empty: string;
  /** Stands there if the steps do not fit. */
  crowded: string;
  signal: AbortSignal;
}

/** The height of the line below the net that says what the colours mean, and how high a strip must be to have room for it. */
const KEY = 34, ROOM = 170;

/** How much the place may change before the net is laid out anew. */
const LOOSE = [40, 80] as const;
const near = (a: readonly number[], b: readonly number[]) => LOOSE.every((most, i) => Math.abs(a[i]! - b[i]!) < most);

/**
 * The size the last net was made for, kept for this tab. After a reload the place can be a few pixels larger or smaller,
 * and the net would come out quite different. With the old size it is the same net again.
 */
const LAST = 'postflight map';
const lastSize = (shape: string, now: [number, number]): [number, number] => {
  try {
    const { shape: before, size } = JSON.parse(sessionStorage.getItem(LAST) ?? '{}') as { shape?: string; size?: [number, number] };
    return before === shape && size?.length === 2 && near(size, now) ? size : now;
  } catch { return now; }
};
const keepSize = (shape: string, size: [number, number]) => {
  try { sessionStorage.setItem(LAST, JSON.stringify({ shape, size })); } catch { /* then a reload may draw another net */ }
};

/** The title over the map may need two lines until its letters have arrived. Without them it goes on after a moment. */
const letters = Promise.race([
  document.fonts.load('600 60px "Barlow Condensed"').catch(() => undefined),
  new Promise(done => setTimeout(done, 1500)),
]);

/** The place of the net on the screen. Lays the net out for its size, and again when the size changes. */
export function netMap({ departments = {}, onPick, empty, crowded, signal }: Options): NetMap {
  const element = el('div', { class: 'map' }), key = el('p', { class: 'key', 'aria-hidden': 'true' });
  let net: Net | undefined, items: readonly Item[] = [], view: View | undefined, drawn = [0, 0], latest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const say = (text: string) => element.replaceChildren(el('p', { class: 'empty' }, text));
  /** The full size of the map, also while only a strip or a text is there. */
  const size = (): [number, number] => {
    const strip = element.classList.contains('near'), text = element.querySelector('.empty');
    element.classList.remove('near');
    text?.remove();
    const now: [number, number] = [element.clientWidth, element.clientHeight - KEY];
    element.classList.toggle('near', strip);
    if (text) element.append(text);
    return now;
  };
  /** The steps and what they read. A run that did what was planned keeps the map that is there. */
  const shape = (of: readonly Item[]) => JSON.stringify(of.map(({ step, agent, reads }) => [step, agent, reads.map(read => read.step)]));

  const show = () => {
    if (!view) return;
    const { looks, shown = items.length, open, way = [], focus, pick } = view, strip = small.matches ? focus : undefined;
    element.classList.toggle('pick', pick);
    element.classList.toggle('near', !!strip);
    net?.show(shown);
    net?.paint(looks, { open, way });
    const high = element.clientHeight, keyed = !strip || high >= ROOM;
    element.classList.toggle('keyed', keyed);
    net?.look(strip, element.clientWidth, keyed ? high - KEY : high);
    const words = keyOf(new Map(items.flatMap(({ step }) => looks.has(step) ? [[step, looks.get(step)!]] : [])), way), said = words.join();
    if (key.dataset.said !== said) {
      key.dataset.said = said;
      key.replaceChildren(...words.map(([look, word]) => el('span', { 'data-look': look }, word)));
    }
  };
  const draw = async () => {
    const mine = ++latest;
    await letters;
    if (mine !== latest || signal.aborted) return;
    let now = size();
    if (now[0] <= 0 || now[1] <= 0) return;
    const of = shape(items);
    if (!net) now = lastSize(of, now);
    drawn = now;
    let made: NetPlan;
    try { made = await planNet({ items: [...items], width: now[0], height: now[1], departments }, () => mine === latest && !signal.aborted); } catch (error) {
      console.error(error);
      if (mine === latest && !net) say('The map could not be drawn. All steps are in the list.');
      return;
    }
    if (mine !== latest || signal.aborted) return;
    keepSize(of, now);
    net = made.clear ? drawNet(items, made, onPick) : undefined;
    if (net) element.replaceChildren(net.element, key);
    else say(crowded);
    show();
  };

  const watch = new ResizeObserver(() => {
    if (!items.length) return;
    show(); // the strip comes and goes with the width of the window
    if (near(size(), drawn)) return;
    clearTimeout(timer);
    timer = setTimeout(draw, net ? 200 : 0);
  });
  watch.observe(element);
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    watch.disconnect();
  });
  say(empty);

  return {
    element,
    update(of, now) {
      view = now;
      const same = of === items || shape(of) === shape(items);
      items = of;
      if (!same) {
        net = undefined;
        latest++;
        if (of.length) {
          element.replaceChildren(el('p', { class: 'empty wait' }, 'Drawing the map.'));
          void draw();
        } else say(empty);
      }
      show();
    },
  };
}
