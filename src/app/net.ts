import type { StepEntry } from '../core/index.ts';
import { svg } from './dom.ts';
import { curve, layout } from './netlayout.ts';
import { DOT, PILL, pillWidth, short, sizes } from './netsize.ts';
import type { Look, Mark } from './story.ts';
import { stepName } from './text.ts';

export interface NetOptions {
  /** The place on the screen in pixels. The map is laid out for exactly this shape. */
  width?: number; height?: number;
  departments?: Readonly<Record<string, string>> | undefined;
  /** A click on a step. The list beside the net does the same for the keyboard. */
  onPick?: (step: string) => void;
}

export interface Net {
  element: SVGSVGElement;
  /** Reveals the first steps, so the net can build itself while the company runs. */
  show(count: number): void;
  /** Gives every step its look. The open step gets a ring, the way back to the cause a strong line. */
  paint(looks: ReadonlyMap<string, Look>, more?: { open?: string | undefined; way?: readonly string[] }): void;
  /** Shows only the surroundings of one step in a strip of this size, or the whole map again. */
  look(step?: string, width?: number, height?: number): void;
}

const lineLook = (from: Mark, to: Mark) => {
  const either = (...marks: Mark[]) => marks.includes(from) || marks.includes(to);
  if (either('out', 'gone')) return 'out';
  if (to === 'right') return 'right';
  // The search has looked at the reader and goes on to what it read.
  if (from !== 'plain' && (to === 'cleared' || to === 'wrong' || to === 'unsure')) return 'walked';
  return to === 'held' || (from === 'plain' && to === 'plain') ? 'plain' : 'lit';
};

/** Draws the finished net as a map: departments as areas, agents as pills, the files they wrote as small dots. */
export function drawNet(entries: readonly StepEntry[], { width = 1000, height = 640, departments = {}, onPick }: NetOptions = {}): Net {
  const { scale, words, plan: sized } = sizes(entries, width, height);
  const plan = layout(entries, {
    ...sized,
    land: ({ agent }) => Object.hasOwn(departments, agent) ? departments[agent] : undefined,
  });

  const lands = svg('g', { class: 'lands' }), lines = svg('g', { class: 'lines' }), pills = svg('g', { class: 'pills' });
  const paths: { from: string; to: string; path: SVGPathElement }[] = [];
  const steps = new Map<string, { pill: SVGGElement; label: SVGTextElement }>();
  /** Everything that appears with a step, by its place in the log. */
  const parts: [SVGGElement, number][] = [];

  const order = new Map(entries.map((entry, i) => [entry.step, i]));
  for (const { name, spots, box } of plan.lands) {
    const inset = 18; // half of the thick round border that belongs to the area
    const corners = spots.flatMap(({ x, y, width: w, height: h }) => [-1, 1].flatMap(side => [-1, 1].map((up): [number, number] =>
      [x + side * (w / 2 - 6), y + up * (h / 2 - 6)])));
    const middle = (box.left + box.right) / 2, half = Math.min((box.right - box.left) / 2 - inset, name.length * 5.75);
    corners.push([middle - half, box.top + inset], [middle + half, box.top + inset]);
    const land = svg('g', {},
      svg('path', { class: 'land', d: `M${hull(corners).map(point => point.join(' ')).join('L')}Z` }),
      svg('text', { class: 'title', x: middle, y: box.top + 25 }, name));
    lands.append(land);
    parts.push([land, Math.min(...spots.map(spot => order.get(spot.step)!))]);
  }

  entries.forEach(({ step, agent, reads }, i) => {
    const spot = plan.spots.get(step)!, line = svg('g'), file = short(stepName(step)), top = spot.y + spot.head;
    for (const link of plan.links) {
      if (link.to !== spot) continue;
      const [x1, y1, cx, cy, x2, y2] = curve(link);
      const path = svg('path', { class: 'line', pathLength: 1, d: `M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}` });
      paths.push({ from: link.from.step, to: step, path });
      line.append(path);
    }
    const label = svg('text', { class: 'label', x: spot.x, y: spot.y + spot.height / 2 - 3 });
    const pill = svg('g', { 'data-step': step }, svg('rect', {
      class: 'hit', x: spot.x - spot.width / 2, y: spot.y - spot.height / 2, width: spot.width, height: spot.height,
    }));
    if (reads.length) {
      const name = pillWidth(agent), left = spot.x - name / 2, dot = spot.y + spot.fileY;
      const box = (grow: number, kind: string) => svg('rect', {
        class: kind, x: left - grow, y: top - PILL / 2 - grow, width: name + grow * 2, height: PILL + grow * 2, rx: PILL / 2 + grow,
      });
      pill.append(box(4, 'ring'), box(0, 'pill'),
        svg('path', { class: 'glyph', d: `M${left + 13.5} ${top + .5}a5.8 5.8 0 1 1 9 0l-4.500 7.500z` }),
        svg('text', { class: 'name', x: left + 31, y: top + 5.5 }, short(agent)),
        svg('circle', { class: 'dot', cx: spot.x + spot.fileX, cy: dot, r: 4.5 }),
        svg('text', { class: 'file', x: spot.x + spot.fileX + 10, y: dot + 5 }, file));
    } else {
      pill.append(svg('circle', { class: 'ring', cx: spot.x, cy: top, r: DOT + 4 }), svg('circle', { class: 'dot', cx: spot.x, cy: top, r: DOT }),
        svg('text', { class: 'file', x: spot.x, y: top + DOT + 16, 'text-anchor': 'middle' }, file));
    }
    if (words) pill.append(label);
    if (onPick) pill.addEventListener('click', () => onPick(step));
    steps.set(step, { pill, label });
    lines.append(line);
    pills.append(pill);
    parts.push([line, i], [pill, i]);
  });

  const whole = `0 0 ${plan.width} ${plan.height}`;
  const element = svg('svg', { class: 'net', viewBox: whole, 'aria-hidden': 'true' }, lands, lines, pills);
  return {
    element,
    show: count => parts.forEach(([part, at]) => part.classList.toggle('off', at >= count)),
    paint(looks, { open, way = [] } = {}) {
      for (const [step, { pill, label }] of steps) {
        const { mark, label: text = '' } = looks.get(step) ?? { mark: 'plain' };
        pill.setAttribute('data-mark', mark);
        pill.classList.toggle('open', step === open);
        if (label.textContent !== text) label.textContent = text;
      }
      const mark = (step: string) => looks.get(step)?.mark ?? 'plain';
      for (const { from, to, path } of paths) {
        const at = way.indexOf(to), onWay = at >= 0 && way[at + 1] === from;
        path.setAttribute('data-line', onWay ? 'way' : lineLook(mark(from), mark(to)));
      }
    },
    look(step, w = width, h = height) {
      const spot = step === undefined ? undefined : plan.spots.get(step);
      if (!spot) { element.setAttribute('viewBox', whole); return; }
      const across = Math.min(plan.width, w / scale), down = Math.min(plan.height, h / scale);
      const x = Math.min(plan.width - across, Math.max(0, spot.x - across / 2)), y = Math.min(plan.height - down, Math.max(0, spot.y - down / 2));
      element.setAttribute('viewBox', `${x} ${y} ${across} ${down}`);
    },
  };
}

/** The outline around some points. */
function hull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (all: [number, number][]) => {
    const line: [number, number][] = [];
    for (const p of all) {
      while (line.length > 1) {
        const [a, b] = line.slice(-2) as [[number, number], [number, number]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        line.pop();
      }
      line.push(p);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
