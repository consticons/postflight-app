import type { StepEntry } from '../core/index.ts';
import { svg } from './dom.ts';
import { stepName } from './text.ts';

const WIDTH = 1000, HEIGHT = 640, PILL = 40;

interface Place { x: number; y: number; width: number }

/**
 * Places every step in the column after the last step it read. Only what the log says counts, no drawn process.
 * This is the simple first version. The large map with departments comes later.
 */
function layout(entries: readonly StepEntry[]): Map<string, Place> {
  const column = new Map<string, number>(), columns: StepEntry[][] = [];
  for (const entry of entries) {
    const at = Math.max(-1, ...entry.reads.map(read => column.get(read.step) ?? -1)) + 1;
    column.set(entry.step, at);
    (columns[at] ??= []).push(entry);
  }
  const places = new Map<string, Place>();
  columns.forEach((steps, at) => {
    const gap = HEIGHT / steps.length;
    // Neighbouring columns with one step each would sit on one line, so they step up and down a little.
    const shift = steps.length < 3 ? (at % 2 ? -46 : 46) : 0;
    steps.forEach((entry, row) => places.set(entry.step, {
      x: 66 + at * (WIDTH - 132) / Math.max(1, columns.length - 1),
      y: gap * (row + .5) + shift,
      width: stepName(entry.step).length * 8.6 + 26,
    }));
  });
  return places;
}

/** Draws the finished net. `show(n)` reveals its first n steps, so it can build itself while the company runs. */
export function drawNet(entries: readonly StepEntry[]): { element: SVGSVGElement; show(count: number): void } {
  const places = layout(entries), parts: SVGGElement[] = [];
  const lines = svg('g', { class: 'lines' }), pills = svg('g', { class: 'pills' });
  for (const entry of entries) {
    const to = places.get(entry.step)!, line = svg('g'), name = stepName(entry.step);
    for (const read of entry.reads) {
      const from = places.get(read.step);
      if (!from) continue;
      const x1 = from.x + from.width / 2, x2 = to.x - to.width / 2, bend = Math.max(24, (x2 - x1) / 2);
      line.append(svg('path', { d: `M${x1} ${from.y}C${x1 + bend} ${from.y} ${x2 - bend} ${to.y} ${x2} ${to.y}` }));
    }
    const pill = svg('g', {},
      svg('rect', { x: to.x - to.width / 2, y: to.y - PILL / 2, width: to.width, height: PILL, rx: PILL / 2 }),
      svg('text', { x: to.x, y: to.y + 5.5 }, name));
    lines.append(line);
    pills.append(pill);
    parts.push(line, pill);
  }
  const element = svg('svg', { class: 'net', viewBox: `0 0 ${WIDTH} ${HEIGHT}`, 'aria-hidden': 'true' }, lines, pills);
  return { element, show: count => parts.forEach((part, i) => part.classList.toggle('off', i >= count * 2)) };
}
