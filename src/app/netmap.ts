import { el } from './dom.ts';
import { drawNet, type Net } from './net.ts';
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
  /** Finds the places in advance, so that the map is there when the company starts. */
  prepare(items: readonly Item[]): void;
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

/** The place of the net on the screen. Lays the net out for its size, and again when the size changes. */
export function netMap({ departments = {}, onPick, empty, crowded, signal }: Options): NetMap {
  const element = el('div', { class: 'map' });
  let net: Net | undefined, items: readonly Item[] = [], view: View | undefined, drawn = [0, 0], latest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const say = (text: string) => element.replaceChildren(el('p', { class: 'empty' }, text));
  /** The full size of the map, also while only a strip or a text is there. */
  const size = (): [number, number] => {
    const strip = element.classList.contains('near'), text = element.querySelector('.empty');
    element.classList.remove('near');
    text?.remove();
    const now: [number, number] = [element.clientWidth, element.clientHeight];
    element.classList.toggle('near', strip);
    if (text) element.append(text);
    return now;
  };
  const plan = (of: readonly Item[], [width, height]: [number, number]) => planNet({ items: [...of], width, height, departments });

  const show = () => {
    if (!view) return;
    const { looks, shown = items.length, open, way = [], focus, pick } = view, strip = net && small.matches ? focus : undefined;
    element.classList.toggle('pick', pick);
    element.classList.toggle('near', !!strip);
    net?.show(shown);
    net?.paint(looks, { open, way });
    net?.look(strip, element.clientWidth, element.clientHeight);
  };
  const draw = async () => {
    const mine = ++latest, now = size();
    if (!now[0] || !now[1]) return;
    drawn = now;
    let made: NetPlan;
    try { made = await plan(items, now); } catch (error) {
      console.error(error);
      if (mine === latest && !net) say('The map could not be drawn. All steps are in the list.');
      return;
    }
    if (mine !== latest || signal.aborted) return;
    net = made.clear ? drawNet(items, made, onPick) : undefined;
    if (net) element.replaceChildren(net.element);
    else say(crowded);
    show();
  };

  const watch = new ResizeObserver(() => {
    if (!items.length) return;
    show(); // the strip comes and goes with the width of the window
    const [width, height] = size();
    if (Math.abs(width - drawn[0]!) < 40 && Math.abs(height - drawn[1]!) < 80) return;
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
    prepare(of) {
      const now = size();
      if (now[0] && now[1]) void plan(of, now).catch(console.error);
    },
    update(of, now) {
      view = now;
      if (of !== items) {
        items = of;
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
