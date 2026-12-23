import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runCompany, stepEntries } from '../../src/app/run.ts';
import { type Box, curve, letterBoxes, type Spot, wayBack } from '../../src/app/netlayout.ts';
import { keyOf } from '../../src/app/net.ts';
import type { Look, Mark } from '../../src/app/story.ts';
import { type NetPlan, planMap } from '../../src/app/netsize.ts';
import { departments, steps } from '../../src/companies/order.ts';
import { supportCompany } from '../../src/companies/support.ts';
import type { StepEntry } from '../../src/core/index.ts';

const entries = stepEntries(await runCompany(steps()));
const land = ({ agent }: StepEntry) => departments[agent];
const map = (log: readonly StepEntry[], width: number, height: number, of: (entry: StepEntry) => string | undefined = land) =>
  planMap({ items: [...log], width, height, departments: Object.fromEntries(log.flatMap(entry => of(entry) ? [[entry.agent, of(entry)!]] : [])) });
const box = (s: Spot): Box => ({ left: s.x - s.width / 2, right: s.x + s.width / 2, top: s.y - s.height / 2, bottom: s.y + s.height / 2 });
const touch = (a: Box, b: Box) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > .01 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .01;

/** Nothing lies on something else, nothing is cut off. */
function clean({ spots, links, lands, width, height, clear, misleading }: NetPlan, where: string) {
  assert.ok(clear, where);
  assert.equal(misleading, 0, `${where}: a line behind a step it has nothing to do with`);
  const inside = (b: Box) => b.left >= -.01 && b.top >= -.01 && b.right <= width + .01 && b.bottom <= height + .01;
  const all = [...spots.values()];
  all.forEach((a, i) => {
    assert.ok(inside(box(a)), `${where}: ${a.step} is cut off`);
    for (const b of all.slice(i + 1)) assert.ok(!touch(box(a), box(b)), `${where}: ${a.step} on ${b.step}`);
  });
  lands.forEach((a, i) => {
    assert.ok(inside(a.box), `${where}: ${a.name} is cut off`);
    for (const b of lands.slice(i + 1)) assert.ok(!touch(a.box, b.box), `${where}: ${a.name} on ${b.name}`);
  });
  for (const link of links) {
    const [x1, y1, cx, cy, x2, y2] = curve(link);
    for (let u = 0; u <= 1; u += .05) {
      const x = (1 - u) ** 2 * x1 + 2 * (1 - u) * u * cx + u * u * x2, y = (1 - u) ** 2 * y1 + 2 * (1 - u) * u * cy + u * u * y2;
      assert.ok(x >= 0 && y >= 0 && x <= width && y <= height, `${where}: line ${link.from.step} to ${link.to.step} is cut off`);
    }
  }
}

const SIZES = [[1040, 672], [1000, 640], [880, 500], [1520, 850], [2160, 1200], [1912, 948], [1440, 812], [768, 550], [430, 660], [412, 660], [390, 660], [375, 740], [360, 740], [320, 800]] as const;

test('the map holds exactly what the log says', () => {
  const { spots, links, lands } = map(entries, 1040, 672);
  assert.deepEqual([...spots.keys()], entries.map(entry => entry.step));
  assert.deepEqual(links.map(link => `${link.from.step}>${link.to.step}`), entries.flatMap(entry => entry.reads.map(read => `${read.step}>${entry.step}`)));
  assert.equal(lands.reduce((sum, one) => sum + one.spots.length, 0), entries.length, 'every step has a department');
});

for (const [width, height] of SIZES) {
  test(`nothing overlaps and nothing is cut off at ${width} x ${height}`, () => clean(map(entries, width, height), `${width} x ${height}`));
}

test('the support company fits too, every agent in a department', async () => {
  const company = supportCompany(), log = stepEntries(await runCompany(company.steps)), of = ({ agent }: StepEntry) => company.departments?.[agent];
  assert.deepEqual(log.filter(entry => !of(entry)).map(entry => entry.agent), []);
  for (const [width, height] of SIZES) clean(map(log, width, height, of), `support ${width} x ${height}`);
});

test('the same log gives the same map', () => {
  const places = () => [...map(entries, 1040, 672).spots.values()].map(({ x, y }) => [x, y]);
  assert.deepEqual(places(), places());
});

test('a log without departments, a single step and an empty log can be drawn', () => {
  clean(map(entries, 1040, 672, () => undefined), 'no departments');
  assert.equal(map(entries, 1040, 672, () => undefined).lands.length, 0);
  clean(map(entries, 1040, 672, entry => entry.agent === 'Quote agent' ? 'Sales' : undefined), 'one department');
  clean(map(entries.slice(0, 1), 1040, 672), 'one step');
  assert.equal(map([], 1040, 672).spots.size, 0);
});

test('the way back runs along what was read', () => {
  assert.deepEqual(wayBack(entries, 'shipping', 'quote'), ['shipping', 'picking', 'order', 'quote']);
  assert.deepEqual(wayBack(entries, 'quote', 'quote'), ['quote']);
  assert.deepEqual(wayBack(entries, 'newsletter', 'quote'), []);
});

test('hardly any line runs through the name of a file', async () => {
  const company = supportCompany(), log = stepEntries(await runCompany(company.steps)), of = ({ agent }: StepEntry) => company.departments?.[agent];
  let hits = 0, lines = 0;
  for (const [width, height] of SIZES) {
    for (const { spots, links } of [map(entries, width, height), map(log, width, height, of)]) {
      lines += links.length;
      for (const link of links) {
        const [x1, y1, cx, cy, x2, y2] = curve(link);
        for (const spot of spots.values()) {
          const word = letterBoxes(spot)[0]!;
          const middle = box(spot);
          assert.ok(word.left >= middle.left - 1 && word.right <= middle.right + 1 && word.top >= middle.top - 1 && word.bottom <= middle.bottom + 1, `${spot.step}: the name leaves its place`);
          for (let u = 0; u <= 1; u += .02) {
            const x = (1 - u) ** 2 * x1 + 2 * (1 - u) * u * cx + u * u * x2, y = (1 - u) ** 2 * y1 + 2 * (1 - u) * u * cy + u * u * y2;
            if (x > word.left && x < word.right && y > word.top && y < word.bottom) { hits++; break; }
          }
        }
      }
    }
  }
  assert.ok(hits < lines * .03, `${hits} of ${lines} lines`);
});

test('own logs of up to 40 steps are not cut off on a phone', () => {
  let seed = 11;
  const dice = (below: number) => (seed = (seed * 16807) % 2147483647) % below;
  for (const [steps, most] of [[20, 3], [28, 3], [36, 2], [36, 2], [36, 3], [40, 1]] as const) {
    const items = Array.from({ length: steps }, (_, i) => ({ step: `step${i}`, agent: i % 5 ? `Agent ${i}` : 'Research agent',
      reads: i < 3 ? [] : [...new Set(Array.from({ length: 1 + dice(most) }, () => dice(i)))].map(at => ({ step: `step${at}` })) }));
    const { cut, clear } = planMap({ items, width: 390, height: 660, departments: {} });
    if (clear) assert.ok(!cut, `${steps} steps`);
  }
});

test('the key names every look on the map, and only those', () => {
  const words = (marks: Mark[], way: string[] = []) => keyOf(new Map(marks.map((mark, i): [string, Look] => [`step${i}`, { mark }])), way).map(([, word]) => word);
  assert.deepEqual(words(['plain', 'plain']), ['original data', 'agent', 'what it wrote']);
  assert.deepEqual(words([]), ['original data', 'agent', 'what it wrote']);
  assert.deepEqual(words(['out', 'suspect', 'cleared', 'wrong']), ['wrong', 'possible cause', 'did its job', 'ruled out']);
  assert.deepEqual(words(['out', 'cleared', 'wrong'], ['a', 'b']), ['cause', 'way back', 'did its job', 'ruled out']);
  assert.deepEqual(words(['out', 'back', 'wrong']), ['cause', 'undone', 'stays']);
  assert.deepEqual(words(['plain', 'gone', 'gone']), ['taken back', 'not touched']);
  assert.deepEqual(words(['plain', 'gone', 'right']), ['right', 'still to run', 'not touched']);
});
