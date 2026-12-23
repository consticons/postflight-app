import { svg } from './dom.ts';
import { curve, type Item } from './netlayout.ts';
import { DOT, type NetPlan, PILL, pillWidth, short, type as letters } from './netsize.ts';
import type { Look, Mark } from './story.ts';
import { stepName } from './text.ts';

export interface Net {
  element: SVGSVGElement;
  /** Lights up the first steps, so the net can build itself while the company runs. The others stay dim and without lines. */
  show(count: number): void;
  /** Gives every step its look. The open step gets a ring, the way back to the cause a strong line. */
  paint(looks: ReadonlyMap<string, Look>, more?: { open?: string | undefined; way?: readonly string[] }): void;
  /** Shows only the surroundings of one step in a strip of this size, or the whole map again. */
  look(step?: string, width?: number, height?: number): void;
}

/** The sign in the pill, around its own middle: a pin for an agent, or what became of its step. */
const PIN = 'M-5.8-1.5a5.8 5.8 0 1 1 11.6 0L0 8.5z', TICK = 'M-6 .5l4 4 8-9', TURN = 'M-2.500-7.500l-4 4 4 4M-6-3.500H2a4.500 4.500 0 0 1 0 9H-3';
const SIGNS: Partial<Record<Mark, string>> = { cleared: TICK, right: TICK, back: TURN, held: 'M-3-5v10M3-5v10', wrong: 'M-5-5L5 5M5-5L-5 5' };

const lineLook = (from: Mark, to: Mark, found: boolean) => {
  const either = (...marks: Mark[]) => marks.includes(from) || marks.includes(to);
  if (either('out', 'gone')) return 'out';
  if (to === 'right') return 'right';
  // What was built on the wrong step carries the mistake on.
  if (to === 'back') return from === 'back' || from === 'wrong' ? 'spread' : 'lit';
  // The search has looked at the reader and goes on to what it read.
  if (from !== 'plain' && (to === 'cleared' || to === 'wrong' || to === 'unsure')) return found ? 'lit' : 'walked';
  return to === 'held' || (from === 'plain' && to === 'plain') ? 'plain' : 'lit';
};

/** Draws the finished net as a map: departments as areas, agents as pills, the files they wrote as small dots. */
export function drawNet(entries: readonly Item[], plan: NetPlan, onPick?: (step: string) => void): Net {
  const { scale, words, compact } = plan, { left: beside } = letters(compact);
  const lands = svg('g', { class: 'lands' }), lines = svg('g', { class: 'lines' }), titles = svg('g', { class: 'titles' }), waves = svg('g', { class: 'waves' }), pills = svg('g', { class: 'pills' });
  const paths: { from: string; to: string; path: SVGPathElement }[] = [];
  const steps = new Map<string, { pill: SVGGElement; wave: SVGGElement; label: SVGTextElement; sign: SVGPathElement | undefined }>();
  /** Everything that appears with a step, by its place in the log. */
  const parts: [SVGGElement, number][] = [];

  const order = new Map(entries.map((entry, i) => [entry.step, i]));
  for (const { name, spots, box } of plan.lands) {
    const inset = 18; // half of the thick round border that belongs to the area
    const corners = spots.flatMap(({ x, y, width: w, height: h }) => [-1, 1].flatMap(side => [-1, 1].map((up): [number, number] =>
      [x + side * (w / 2 - 6), y + up * (h / 2 - 6)])));
    const middle = (box.left + box.right) / 2, half = Math.min((box.right - box.left) / 2 - inset, name.length * 5.75);
    corners.push([middle - half, box.top + inset], [middle + half, box.top + inset]);
    const land = svg('g', {}, svg('path', { class: 'land', d: `M${hull(corners).map(point => point.join(' ')).join('L')}Z` }));
    const title = svg('g', {}, svg('text', { class: 'title', x: middle, y: box.top + 25 }, name));
    const first = Math.min(...spots.map(spot => order.get(spot.step)!));
    lands.append(land);
    titles.append(title);
    parts.push([land, first], [title, first]);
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
    const label = svg('text', { class: 'label', x: spot.x, y: spot.flip && !reads.length ? spot.y - spot.height / 2 + 12 : spot.y + spot.height / 2 - 3 });
    const pill = svg('g', { 'data-step': step, class: [!spot.land && 'alone', !reads.length && 'source'].filter(Boolean).join(' ') }, svg('rect', {
      class: 'hit', x: spot.x - spot.width / 2, y: spot.y - spot.height / 2, width: spot.width, height: spot.height,
    }));
    let sign: SVGPathElement | undefined, wave: SVGGElement;
    if (reads.length) {
      const name = pillWidth(agent, compact), left = spot.x - name / 2, dot = spot.y + spot.fileY;
      const box = (grow: number, kind: string) => svg('rect', {
        class: kind, x: left - grow, y: top - PILL / 2 - grow, width: name + grow * 2, height: PILL + grow * 2, rx: PILL / 2 + grow,
      });
      pill.append(box(0, 'pill'),
        ...(compact ? [] : [sign = svg('path', { class: 'glyph', d: PIN, transform: `translate(${left + 18} ${top})` })]),
        svg('text', { class: 'name', x: left + beside, y: top + 5.5 }, short(agent)),
        svg('circle', { class: 'dot', cx: spot.x + spot.fileX, cy: dot, r: 4.5 }),
        svg('text', { class: 'file', x: spot.x + spot.fileX + (spot.flip ? -10 : 10), y: dot + 5, 'text-anchor': spot.flip && 'end' }, file),
        box(3, 'ring')); // last, or the edge around the letters would cut it
      wave = svg('g', {}, box(10, 'wave'), box(18, 'wave'));
    } else {
      pill.append(svg('circle', { class: 'ring', cx: spot.x, cy: top, r: DOT + 4 }), svg('circle', { class: 'dot', cx: spot.x, cy: top, r: DOT }),
        svg('text', { class: 'file', x: spot.x, y: spot.flip ? top - DOT - 7 : top + DOT + 16, 'text-anchor': 'middle' }, file));
      wave = svg('g', {}, ...[7, 15].map(grow => svg('circle', { class: 'wave', cx: spot.x, cy: top, r: DOT + grow })));
    }
    waves.append(wave);
    if (words) pill.append(label);
    // Whatever has just happened is shown once, also if the map is hidden for a while and comes back.
    pill.addEventListener('animationend', () => pill.classList.remove('done', 'checked'));
    if (onPick) pill.addEventListener('click', () => onPick(step));
    steps.set(step, { pill, wave, label, sign });
    lines.append(line);
    pills.append(pill);
    parts.push([line, i], [pill, i]);
  });

  const whole = `0 0 ${plan.width} ${plan.height}`;
  const element = svg('svg', { class: compact ? 'net compact' : 'net', viewBox: whole, 'aria-hidden': 'true' }, lands, lines, waves, titles, pills);
  return {
    element,
    show(count) {
      parts.forEach(([part, at]) => {
        part.classList.toggle('off', at >= count);
        part.classList.toggle('now', at === count - 1 && count < entries.length);
      });
    },
    paint(looks, { open, way = [] } = {}) {
      for (const [step, { pill, wave, label, sign }] of steps) {
        const { mark, label: text = '' } = looks.get(step) ?? { mark: 'plain' };
        const before = pill.getAttribute('data-mark');
        if (mark !== before) {
          pill.classList.toggle('done', mark === 'right' && (before === 'gone' || before === 'held'));
          pill.classList.toggle('checked', before === 'suspect' && mark !== 'out');
          pill.setAttribute('data-mark', mark);
          wave.classList.toggle('cause', mark === 'wrong');
          sign?.setAttribute('d', SIGNS[mark] ?? PIN);
          sign?.classList.toggle('drawn', mark in SIGNS);
        }
        pill.classList.toggle('open', step === open);
        if (label.textContent !== text) label.textContent = text;
      }
      const mark = (step: string) => looks.get(step)?.mark ?? 'plain';
      for (const { from, to, path } of paths) {
        const at = way.indexOf(to), onWay = at >= 0 && way[at + 1] === from;
        path.setAttribute('data-line', onWay ? 'way' : lineLook(mark(from), mark(to), way.length > 0));
      }
    },
    look(step, w = 0, h = 0) {
      const spot = step === undefined ? undefined : plan.spots.get(step);
      if (!spot) { element.setAttribute('viewBox', whole); return; }
      const across = Math.min(plan.width, w / scale), down = Math.min(plan.height, h / scale);
      const x = Math.min(plan.width - across, Math.max(0, spot.x - across / 2)), y = Math.min(plan.height - down, Math.max(0, spot.y - down / 2));
      element.setAttribute('viewBox', `${x} ${y} ${across} ${down}`);
    },
  };
}

/** One word of the key: how it looks, and what that means right now. */
export type KeyWord = readonly [look: Mark | 'agent' | 'source' | 'file' | 'way', word: string];

/** What the looks on the map mean right now, the most important first. */
export function keyOf(looks: ReadonlyMap<string, Look>, way: readonly string[] = []): KeyWord[] {
  const marks = new Map<Mark, string | undefined>();
  for (const { mark, label } of looks.values()) if (!marks.has(mark)) marks.set(mark, label);
  if (![...marks.keys()].some(mark => mark !== 'plain')) return [['source', 'original data'], ['agent', 'agent'], ['file', 'what it wrote']];
  const preview = marks.has('back'), again = marks.has('right') || marks.has('held');
  const words: [KeyWord[0], string][] = [
    ['wrong', preview || way.length ? 'cause' : 'wrong'], ['way', 'way back'], ['back', 'undone'], ['held', marks.get('held') ?? 'waits'],
    ['suspect', 'possible cause'], ['cleared', 'did its job'], ['unsure', 'not sure'], ['right', 'right'],
    ['gone', again ? 'still to run' : 'taken back'], ['out', preview ? 'stays' : 'ruled out'], ['plain', 'not touched'],
  ];
  return words.filter(([look]) => look === 'way' ? way.length > 1 : marks.has(look as Mark));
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
