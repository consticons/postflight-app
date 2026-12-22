import type { StepEntry } from '../core/index.ts';
import { svg } from './dom.ts';
import { stepName } from './text.ts';

const WIDTH = 1000, HEIGHT = 640, PILL = 40;

interface Place { x: number; y: number; width: number }

/** A step, or the free lane that a long line needs to pass a column without running behind another step. */
interface Slot { step: string; lane: boolean; from: string[]; row: number }

const key = (step: string, column: number) => `${column} ${step}`;

/**
 * Places every step in the column after the last step it read. Only what the log says counts, no drawn process.
 * This is the simple first version. The large map with departments comes later.
 */
function layout(entries: readonly StepEntry[]) {
  const column = new Map<string, number>(), columns: Map<string, Slot>[] = [];
  const add = (at: number, slot: Slot) => {
    const slots = (columns[at] ??= new Map<string, Slot>());
    if (!slots.has(slot.step)) slots.set(slot.step, slot);
  };
  for (const entry of entries) {
    const reads = entry.reads.map(read => read.step).filter(step => column.has(step));
    const at = Math.max(-1, ...reads.map(step => column.get(step)!)) + 1;
    column.set(entry.step, at);
    add(at, { step: entry.step, lane: false, from: reads, row: 0 });
    for (const step of reads) {
      for (let between = column.get(step)! + 1; between < at; between++) add(between, { step, lane: true, from: [step], row: 0 });
    }
  }

  // Each step moves towards the middle of what it is connected to, a few times back and forth, to avoid crossings.
  const rows = columns.map(slots => [...slots.values()]);
  const settle = (slots: Slot[], near: (slot: Slot) => Slot[]) => {
    const pull = new Map(slots.map(slot => {
      const all = near(slot);
      return [slot, all.length ? all.reduce((sum, other) => sum + other.row, 0) / all.length : slot.row];
    }));
    slots.sort((a, b) => pull.get(a)! - pull.get(b)!).forEach((slot, i) => { slot.row = (i + .5) / slots.length; });
  };
  const linked = (left: Slot, right: Slot) => right.from.includes(left.step);
  rows.forEach(slots => settle(slots, () => []));
  for (let round = 0; round < 8; round++) {
    rows.forEach((slots, at) => at && settle(slots, slot => rows[at - 1]!.filter(left => linked(left, slot))));
    [...rows.keys()].reverse().forEach(at => rows[at + 1]
      && settle(rows[at]!, slot => rows[at + 1]!.filter(right => linked(slot, right))));
  }

  const places = new Map<string, Place>();
  rows.forEach((slots, at) => slots.forEach(slot => places.set(key(slot.step, at), {
    x: 66 + at * (WIDTH - 132) / Math.max(1, rows.length - 1),
    y: HEIGHT * slot.row,
    width: slot.lane ? 90 : stepName(slot.step).length * 8.6 + 26,
  })));
  return { column, places };
}

/** The line from a step to one that read it, through the free lanes in between. */
function linePath(from: string, to: string, { column, places }: ReturnType<typeof layout>): string {
  const start = column.get(from)!, end = column.get(to)!;
  let last = places.get(key(from, start))!, path = `M${last.x + last.width / 2} ${last.y}`;
  for (let at = start + 1; at <= end; at++) {
    const next = places.get(key(at === end ? to : from, at))!;
    const x1 = last.x + last.width / 2, x2 = next.x - next.width / 2, middle = (x1 + x2) / 2;
    path += `C${middle} ${last.y} ${middle} ${next.y} ${x2} ${next.y}`;
    if (at < end) path += `H${next.x + next.width / 2}`;
    last = next;
  }
  return path;
}

/** Draws the finished net. `show(n)` reveals its first n steps, so it can build itself while the company runs. */
export function drawNet(entries: readonly StepEntry[]): { element: SVGSVGElement; show(count: number): void } {
  const plan = layout(entries), parts: SVGGElement[] = [];
  const lines = svg('g', { class: 'lines' }), pills = svg('g', { class: 'pills' });
  for (const entry of entries) {
    const to = plan.places.get(key(entry.step, plan.column.get(entry.step)!))!, line = svg('g'), name = stepName(entry.step);
    for (const { step } of entry.reads) {
      if (plan.column.has(step)) line.append(svg('path', { d: linePath(step, entry.step, plan) }));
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
