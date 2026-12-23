/** The room a step takes with the words under it. All points are seen from its middle. */
export interface Room {
  width: number; height: number;
  /** Height of the pill or, for a source, of the dot. Lines end here. */
  head: number;
  /** The file the step wrote. Lines start here. */
  fileX: number; fileY: number;
  /** How far from the middle a line may end. Nothing for a dot. */
  reach: number;
  /** How wide the name of the file is, and the words about the state below it, if there is room for them. */
  name: number; state: number;
}
/** Where the middle of a step stands. */
export interface Spot extends Room { step: string; x: number; y: number; land: string;
  /** Are the dot and its words the other way round, so that the lines pass them? */
  flip: boolean;
}
/** A line from the file one step wrote to the step that read it, bent a little like on the map of the website. */
export interface Link {
  from: Spot; to: Spot; bend: number;
  /** Where along the way the bend is: .5 is the middle. */
  lean: number;
  /** Where it meets the pill: 0 is the middle, -1 and 1 are near its ends, so that it passes the words below. */
  aim: number;
}
/** A department: the area around its steps. */
export interface Land { name: string; spots: Spot[]; box: Box }
export interface Layout { spots: Map<string, Spot>; links: Link[]; lands: Land[]; width: number; height: number;
  /** Does nothing lie on something else? */
  clear: boolean;
  /** Lines that run behind the pill of a step they have nothing to do with. */
  misleading: number;
  /** Something reaches over the edge. */
  cut: boolean;
}
export interface Box { left: number; top: number; right: number; bottom: number }

/** What the map needs to know about a step. Entries of the log fit. */
export interface Item { step: string; agent: string; reads: readonly { step: string }[] }

export interface Plan {
  width: number; height: number;
  /** The room a step needs. */
  room(item: Item): Room;
  /** The department of an agent. Steps without one stand on the open map. */
  land?(item: Item): string | undefined;
}

/** Room for the name of a department above its steps, and around them. */
const TITLE = 34, PAD = 14;
/** Half the height of a pill. */
const PILL_HALF = 18;
/** From the middle of the dot of a source to the letters above or below it. */
const DOT_GAP = 15;
/** What it costs if a line runs through a name, or if two lines cross. A detour of one step is about 100. */
const WORD = 400, CROSSING = 140;
/** How finely a line is followed. */
const SAMPLES = 16;
/** How often the map starts anew, and the moves it tries each time for a company of about twenty steps. */
const TRIES = 12, ROUNDS = 1200;
/** How often the best map is improved after that, and how much it may change each time. */
const KICKS = 9, KICK = 2500, HEAT = 350, REACH = 350;

/** A line while the map is being laid out: some points on it, and the box around them. */
interface Line extends Link { rank: number; dots: number[]; box: Box }

/** Always the same numbers, so that the same log always gives the same map. */
const dice = (seed = 7) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Start, pull and end of the curve: from the file to the step that read it. */
export const curve = ({ from, to, bend, lean, aim }: Link) => {
  const x1 = from.x + from.fileX, y1 = from.y + from.fileY, x2 = to.x + aim * to.reach, y2 = to.y + to.head;
  return [x1, y1, x1 + (x2 - x1) * lean - (y2 - y1) * bend, y1 + (y2 - y1) * lean + (x2 - x1) * bend, x2, y2] as const;
};

/** The area around these steps, wide enough for its name. Asked for very often, so it is one loop. */
const boxOf = (spots: readonly Spot[], title: number): Box => {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, sum = 0;
  for (const { x, y, width, height } of spots) {
    if (x - width / 2 < left) left = x - width / 2;
    if (x + width / 2 > right) right = x + width / 2;
    if (y - height / 2 < top) top = y - height / 2;
    if (y + height / 2 > bottom) bottom = y + height / 2;
    sum += x;
  }
  const middle = sum / spots.length;
  return { left: Math.min(left, middle - title / 2) - PAD, right: Math.max(right, middle + title / 2) + PAD, top: top - TITLE, bottom: bottom + PAD };
};

export const titleWidth = (name: string) => name.length * 11.5;

/** Where the letters stand: the name of the file, and the words about the state. */
export function letterBoxes(spot: Spot): Box[] {
  const { x, y, height, fileX, fileY, head, flip, name, state } = spot, source = fileY === head;
  const top = y + fileY + (!source ? -6 : flip ? -DOT_GAP - 11 : DOT_GAP), left = source ? x - name / 2 : flip ? x + fileX - 10 - name : x + fileX + 10;
  const low = source && flip ? y - height / 2 + 1 : y + height / 2 - 14;
  return [{ left, right: left + name, top, bottom: top + 11 }, ...(state ? [{ left: x - state / 2, right: x + state / 2, top: low, bottom: low + 11 }] : [])];
}

/** How deep two ranges reach into each other. */
const shared = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

/**
 * Finds a place for every step: near what it read, after it in reading direction, next to its department, not on top of
 * anything. It tries many small moves and keeps the good ones. Only what the log says counts, no drawn process.
 */
export function layout(entries: readonly Item[], { width, height, room, land = () => undefined }: Plan): Layout {
  const random = dice(), across = width >= height;
  const spots = new Map<string, Spot>(), depth = new Map<string, number>(), links: Line[] = [];
  for (const entry of entries) {
    if (spots.has(entry.step)) continue;
    const reads = [...new Set(entry.reads.map(read => read.step))].filter(step => spots.has(step));
    depth.set(entry.step, Math.max(-1, ...reads.map(step => depth.get(step)!)) + 1);
    const spot = { step: entry.step, x: 0, y: 0, ...room(entry), land: land(entry) ?? '', flip: false };
    spots.set(entry.step, spot);
    for (const step of reads) links.push({ from: spots.get(step)!, to: spot, bend: 0, lean: .5, aim: 0, rank: links.length, dots: [], box: { left: 0, top: 0, right: 0, bottom: 0 } });
  }
  const all = [...spots.values()], names = [...new Set(all.map(spot => spot.land))];
  const lands: Land[] = names.filter(Boolean).map(name => ({
    name, spots: all.filter(spot => spot.land === name), box: { left: 0, top: 0, right: 0, bottom: 0 },
  }));
  if (!all.length) return { spots, links, lands, width, height, clear: true, misleading: 0, cut: false };

  const titles = lands.map(({ name }) => titleWidth(name));
  const keepIn = (spot: Spot) => {
    const side = Math.min(spot.width / 2 + PAD + 4, width / 2), top = spot.height / 2 + (spot.land ? TITLE : PAD) + 4;
    spot.x = Math.min(width - side, Math.max(side, spot.x));
    spot.y = Math.min(Math.max(top, height - spot.height / 2 - PAD - 4), Math.max(top, spot.y));
  };
  const deepest = Math.max(1, ...depth.values());
  /** Puts the steps of a department into tidy rows, in any order. */
  const tidy = (group: Spot[]) => {
    const rest = group.map(spot => [random(), spot] as const).sort((a, b) => a[0] - b[0]).map(([, spot]) => spot);
    const x = group.reduce((sum, spot) => sum + spot.x, 0) / group.length, rows: Spot[][] = [];
    const columns = 1 + Math.floor(random() * Math.min(4, group.length));
    while (rest.length) rows.push(rest.splice(0, columns));
    const highs = rows.map(row => Math.max(...row.map(spot => spot.height)) + 14);
    let y = group.reduce((sum, spot) => sum + spot.y, 0) / group.length - highs.reduce((sum, high) => sum + high, 0) / 2;
    rows.forEach((row, i) => {
      let at = x - (row.reduce((sum, spot) => sum + spot.width + 20, 0) - 20) / 2;
      for (const spot of row) {
        spot.x = at + spot.width / 2;
        spot.y = y + spot.height / 2;
        at += spot.width + 20;
      }
      y += highs[i]!;
    });
  };
  /** A first rough place: in reading direction by what was read, beside each other by department. */
  const scatter = () => {
    const aside = new Map(names.map(name => [name, random()]));
    all.forEach(spot => {
      const one = (depth.get(spot.step)! + .5) / (deepest + 1), two = aside.get(spot.land)! * .8 + random() * .2;
      [spot.x, spot.y] = across ? [one * width, two * height] : [two * width, one * height];
      keepIn(spot);
    });
    lands.forEach(({ spots: group }) => { tidy(group); group.forEach(keepIn); });
    links.forEach(link => { link.bend = (random() - .5) * .3; link.lean = .5; link.aim = 0; });
  };

  const touching = new Map<Spot, Line[]>(all.map(spot => [spot, []]));
  links.forEach(link => { touching.get(link.from)!.push(link); touching.get(link.to)!.push(link); });
  const trace = (link: Line) => {
    const [x1, y1, cx, cy, x2, y2] = curve(link), dots: number[] = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const u = i / SAMPLES, v = 1 - u;
      dots.push(v * v * x1 + 2 * v * u * cx + u * u * x2, v * v * y1 + 2 * v * u * cy + u * u * y2);
    }
    link.dots = dots;
    link.box = { left: Math.min(x1, cx, x2), right: Math.max(x1, cx, x2), top: Math.min(y1, cy, y2), bottom: Math.max(y1, cy, y2) };
  };

  /** How many points of a line lie in a box. */
  const inside = (link: Line, left: number, right: number, top: number, bottom: number) => {
    const { dots, box } = link;
    if (box.right < left || box.left > right || box.bottom < top || box.top > bottom) return 0;
    let hits = 0;
    for (let i = 0; i < dots.length; i += 2) {
      if (dots[i]! > left && dots[i]! < right && dots[i + 1]! > top && dots[i + 1]! < bottom) hits++;
    }
    return hits;
  };
  /** Does a line touch a box anywhere, also between two of its points? */
  const meets = ({ dots, box }: Line, left: number, right: number, top: number, bottom: number) => {
    if (box.right < left || box.left > right || box.bottom < top || box.top > bottom) return false;
    for (let i = 2; i < dots.length; i += 2) {
      const x1 = dots[i - 2]!, y1 = dots[i - 1]!, x2 = dots[i]!, y2 = dots[i + 1]!;
      if (x1 < left && x2 < left || x1 > right && x2 > right || y1 < top && y2 < top || y1 > bottom && y2 > bottom) continue;
      // Both ends are not on one outer side: it touches if the corners are not all on one side of it.
      const dx = x2 - x1, dy = y2 - y1, a = dx * (top - y1), b = dx * (bottom - y1), c = dy * (left - x1), d = dy * (right - x1);
      if (Math.max(a, b) >= Math.min(c, d) && Math.min(a, b) <= Math.max(c, d)) return true;
    }
    return false;
  };
  /** The letters of a step, seen from its middle. They only change when it turns round. */
  const words = new Map(all.map(spot => [spot, letterBoxes({ ...spot, x: 0, y: 0 })]));
  /** How many letters of this step a line runs through. The words about the state count less, they are not always there. */
  const letters = (link: Line, spot: Spot) => {
    let sum = 0;
    words.get(spot)!.forEach(({ left, right, top, bottom }, i) => {
      if (meets(link, spot.x + left - 2, spot.x + right + 2, spot.y + top - 1, spot.y + bottom + 1)) sum += i ? .5 : 1;
    });
    return sum;
  };
  /** Turns a step round. It takes the same room as before. */
  const flip = (spot: Spot) => {
    spot.flip = !spot.flip;
    if (spot.fileY === spot.head) spot.fileY = spot.head = -spot.head;
    else spot.fileX = -spot.fileX;
    words.set(spot, letterBoxes({ ...spot, x: 0, y: 0 }));
  };
  /** How much of a line runs behind a step it has nothing to do with, or through the words under its own two. */
  const behind = (link: Line, spot: Spot) => {
    if (link.from === spot || link.to === spot) return letters(link, spot) * WORD;
    const w = spot.width / 2 + 4, h = spot.height / 2 + 2;
    if (!meets(link, spot.x - w, spot.x + w, spot.y - h, spot.y + h)) return 0;
    const y = spot.y + spot.head, high = PILL_HALF + 2;
    return 240 + inside(link, spot.x - w, spot.x + w, spot.y - h, spot.y + h) * 50 + (meets(link, spot.x - w, spot.x + w, y - high, y + high) ? 1500 : 0);
  };
  /** Does a line run through the name of this department? */
  const crossesName = (link: Line, { name, box }: Land) => {
    const middle = (box.left + box.right) / 2, half = titleWidth(name) / 2;
    return meets(link, middle - half, middle + half, box.top + 6, box.top + 28);
  };
  /** How much of a line runs through the names of departments. */
  const through = (link: Line, some: readonly Land[]) => some.reduce((sum, one) => sum + (crossesName(link, one) ? WORD : 0), 0);
  const covers = (link: Link, { x, y, width: w, head }: Spot) => {
    const [x1, y1, cx, cy, x2, y2] = curve(link);
    for (let u = 0; u <= 1; u += .0125) {
      const v = 1 - u, px = v * v * x1 + 2 * v * u * cx + u * u * x2, py = v * v * y1 + 2 * v * u * cy + u * u * y2;
      if (Math.abs(px - x) < w / 2 && Math.abs(py - y - head) < PILL_HALF) return true;
    }
    return false;
  };
  const turn = (a: Spot, b: Spot, c: Spot) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const cross = (a: Link, b: Link) => a.from !== b.from && a.from !== b.to && a.to !== b.from && a.to !== b.to
    && turn(a.from, a.to, b.from) * turn(a.from, a.to, b.to) < 0 && turn(b.from, b.to, a.from) * turn(b.from, b.to, a.to) < 0 ? CROSSING : 0;
  const stretch = ({ from, to, dots }: Line) => {
    const dx = to.x - from.x, dy = to.y - from.y, ahead = across ? dx - 60 : dy - 50;
    let out = 0;
    for (let i = 0; i < dots.length; i += 2) {
      if (dots[i]! < 6 || dots[i]! > width - 6 || dots[i + 1]! < 6 || dots[i + 1]! > height - 6) out += 400;
    }
    return Math.hypot(dx, dy) * .45 + Math.max(0, -ahead) * 1.6 + out;
  };
  const clash = (a: Spot, b: Spot) => {
    const x = shared(a.x - a.width / 2 - 9, a.x + a.width / 2 + 9, b.x - b.width / 2 - 9, b.x + b.width / 2 + 9);
    const y = shared(a.y - a.height / 2 - 6, a.y + a.height / 2 + 6, b.y - b.height / 2 - 6, b.y + b.height / 2 + 6);
    return x && y ? 1500 + Math.min(x, y) * 80 : 0;
  };
  /** Departments do not run into each other or into a step on the open map, and they stay together. */
  const borders = () => {
    let sum = 0;
    lands.forEach((one, i) => { one.box = boxOf(one.spots, titles[i]!); });
    lands.forEach(({ box, spots: own }, i) => {
      sum += (box.right - box.left + box.bottom - box.top) * .35;
      sum += (Math.max(0, -box.left) + Math.max(0, box.right - width)) * 20;
      const against = (other: Box) => {
        const x = shared(box.left - 5, box.right + 5, other.left - 5, other.right + 5);
        const y = shared(box.top - 5, box.bottom + 5, other.top - 5, other.bottom + 5);
        if (x && y) sum += 1500 + Math.min(x, y) * 60;
      };
      for (let j = i + 1; j < lands.length; j++) against(lands[j]!.box);
      if (own.length < all.length) {
        for (const s of all) {
          if (!s.land) against({ left: s.x - s.width / 2, right: s.x + s.width / 2, top: s.y - s.height / 2, bottom: s.y + s.height / 2 });
        }
      }
    });
    return sum;
  };
  /** Everything that changes when these steps move or these lines bend. */
  const around = (moved: ReadonlySet<Spot>, mine: ReadonlySet<Line>) => {
    let sum = 0;
    const shifted = moved.size ? lands.filter(one => one.spots.some(spot => moved.has(spot))) : [];
    for (const link of moved.size ? links : mine) { // a line that only bends changes nothing for the others
      if (mine.has(link)) {
        sum += through(link, lands) + stretch(link) + Math.abs(link.bend) * 60;
        for (const spot of all) sum += behind(link, spot);
        if (moved.size) for (const other of links) if (!mine.has(other) || other.rank < link.rank) sum += cross(link, other);
      } else {
        sum += through(link, shifted);
        for (const spot of moved) sum += behind(link, spot);
      }
    }
    for (const spot of moved) for (const other of all) if (other !== spot && (!moved.has(other) || other.step < spot.step)) sum += clash(spot, other);
    return sum;
  };

  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!, nothing: ReadonlySet<Spot> = new Set();
  let edge = 0;
  const improve = (rounds: number, hot: number, far: number) => {
    for (let i = 0; i < rounds; i++) {
      const left = 1 - i / rounds, reach = 8 + left * left * far, heat = hot * left ** 3 + .5;
      const kind = random();
      let moved = nothing, mine: ReadonlySet<Line>, undo: () => void, change: () => void;
      if (links.length && kind < .3) {
        const link = pick(links), { bend, lean, aim } = link;
        mine = new Set([link]);
        change = () => { link.bend = (random() - .5) * .9; link.lean = .1 + random() * .8; link.aim = Math.floor(random() * 3) - 1; };
        undo = () => { link.bend = bend; link.lean = lean; link.aim = aim; };
      } else if (kind < .36) {
        const spot = pick(all);
        mine = new Set(touching.get(spot)!);
        change = undo = () => flip(spot);
      } else {
        const spot = pick(all), other = pick(all), home = lands.find(one => one.name === spot.land), swap = kind > .92, rows = kind > .53 && kind < .58;
        moved = new Set(swap ? [spot, other] : kind < .58 && home ? home.spots : [spot]);
        mine = new Set([...moved].flatMap(one => touching.get(one)!));
        const before = [...moved].map(one => [one, one.x, one.y] as const);
        change = () => {
          if (swap) [spot.x, spot.y, other.x, other.y] = [other.x, other.y, spot.x, spot.y];
          else if (rows && home) tidy(home.spots);
          else {
            const dx = (random() - .5) * 2 * reach, dy = (random() - .5) * 2 * reach;
            moved.forEach(one => { one.x += dx; one.y += dy; });
          }
          moved.forEach(keepIn);
        };
        undo = () => before.forEach(([one, x, y]) => { one.x = x; one.y = y; });
      }
      const old = around(moved, mine) + edge, boxes = lands.map(one => one.box);
      change();
      mine.forEach(trace);
      const next = moved.size ? borders() : edge, better = old - around(moved, mine) - next;
      if (better >= 0 || random() < Math.exp(better / heat)) edge = next;
      else {
        undo();
        mine.forEach(trace);
        if (moved.size) lands.forEach((one, at) => { one.box = boxes[at]!; });
      }
    }
  };

  const effort = Math.min(1, Math.max(.3, 480 / (all.length * (links.length + 1)))), everywhere = new Set(all), every = new Set(links);
  const remember = () => {
    const places = all.map(({ x, y, flip: round }) => [x, y, round] as const), bends = links.map(({ bend, lean, aim }) => ({ bend, lean, aim }));
    return () => {
      all.forEach((spot, i) => {
        const [x, y, round] = places[i]!;
        [spot.x, spot.y] = [x, y];
        if (spot.flip !== round) flip(spot);
      });
      links.forEach((link, i) => { Object.assign(link, bends[i]); });
      links.forEach(trace);
      edge = borders();
    };
  };
  /** How many letters a line runs through. */
  const crossed = (link: Line) => all.reduce((sum, spot) => sum + letters(link, spot), 0) + lands.filter(one => crossesName(link, one)).length;
  /** At the end every line that runs through letters looks for a way past them, and steps turn round if that helps. */
  const spell = () => {
    const outside = ({ box }: Line) => box.left < 0 || box.top < 0 || box.right > width || box.bottom > height;
    const cost = (link: Line) => around(nothing, new Set([link])) + (outside(link) || all.some(spot => link.from !== spot && link.to !== spot && covers(link, spot)) ? 1e5 : 0);
    const settle = (some: readonly Line[]) => straighten(some.filter(crossed), cost);
    settle(links);
    for (let round = 0; round < 2; round++) {
      for (const spot of all) {
        const mine = touching.get(spot)!, sum = () => links.reduce((all, link) => all + cost(link), 0);
        if (!mine.some(crossed)) continue;
        const before = sum(), back = remember();
        flip(spot);
        mine.forEach(trace);
        settle(mine);
        if (sum() >= before - 50) back();
      }
      settle(links);
    }
  };
  /** These lines take the bend that passes the fewest steps and names. */
  const straighten = (some: readonly Line[], price = (link: Line) => around(nothing, new Set([link]))) => {
    for (const link of some) {
      let least = price(link), best = { bend: link.bend, lean: link.lean, aim: link.aim };
      for (const aim of [0, -1, 1]) {
        for (const lean of [.1, .3, .5, .7, .9]) {
          for (let bend = -1; bend <= 1; bend += .1) {
            Object.assign(link, { bend, lean, aim });
            trace(link);
            const cost = price(link);
            if (cost < least) { least = cost; best = { bend, lean, aim }; }
          }
        }
      }
      Object.assign(link, best);
      trace(link);
    }
  };
  const pairs = <T>(list: readonly T[], bad: (a: T, b: T) => unknown) =>
    list.reduce((sum, a, i) => sum + list.slice(i + 1).filter(b => bad(a, b)).length, 0);
  /** Things that lie on each other. */
  const overlaps = () => pairs(all, (a, b) => clash(a, b)) + pairs(lands, ({ box: a }, { box: b }) =>
    shared(a.left, a.right, b.left, b.right) && shared(a.top, a.bottom, b.top, b.bottom));
  /** Lines behind the pill of a step they have nothing to do with. They look like links that are not there. */
  const wrongLinks = () => links.filter(link => all.some(spot => link.from !== spot && link.to !== spot && covers(link, spot)));

  /** Everything that is drawn, from edge to edge. */
  const extent = (): Box => {
    const boxes = [...lands.map(one => one.box), ...links.map(({ dots }) => ({
      left: Math.min(...dots.filter((_, i) => i % 2 === 0)), right: Math.max(...dots.filter((_, i) => i % 2 === 0)),
      top: Math.min(...dots.filter((_, i) => i % 2)), bottom: Math.max(...dots.filter((_, i) => i % 2)),
    })), ...all.map(spot => ({
      left: spot.x - spot.width / 2, right: spot.x + spot.width / 2, top: spot.y - spot.height / 2, bottom: spot.y + spot.height / 2,
    }))];
    return {
      left: Math.min(...boxes.map(box => box.left)), right: Math.max(...boxes.map(box => box.right)),
      top: Math.min(...boxes.map(box => box.top)), bottom: Math.max(...boxes.map(box => box.bottom)),
    };
  };
  /** Too wide or too high, so that something is cut off even when the map stands in the middle. */
  const cut = () => {
    const { left, right, top, bottom } = extent();
    return right - left > width || bottom - top > height;
  };

  // A few quick tries first, each from another start.
  let best = Infinity, keep = () => {};
  const judge = () => {
    const edges = borders(), faults = overlaps() * 5 + wrongLinks().length + +cut(), cost = edges + around(everywhere, every) + faults * 1e5;
    if (cost < best) {
      best = cost;
      keep = remember();
    }
  };
  for (let i = 0; i < TRIES; i++) {
    scatter();
    links.forEach(trace);
    edge = borders();
    improve(ROUNDS * effort, 500, Math.max(width, height) * .5);
    judge();
  }
  // Then the best one is loosened and settled again, until nothing lies on something else, nothing is cut off and no line misleads.
  for (let i = 0; i < KICKS && (i < 6 || best >= 1e5); i++) {
    keep();
    improve(KICK * effort, HEAT, REACH);
    straighten(i < 3 ? links : wrongLinks());
    judge();
  }
  keep();
  // The last touch: small moves only, so that lines slip past the names they still run through.
  if (links.some(crossed)) {
    improve(KICK * effort, 40, 60);
    judge();
    keep();
  }
  const whole = !cut();
  spell();
  if (whole && cut()) keep(); // better a line through a word than a step at the edge

  // The finished map goes into the middle.
  borders();
  const { left, right, top, bottom } = extent();
  const dx = (width - left - right) / 2, dy = (height - top - bottom) / 2;
  all.forEach(spot => { spot.x += dx; spot.y += dy; });
  borders();
  return { spots, links, lands, width, height, clear: !overlaps(), misleading: wrongLinks().length, cut: cut() };
}

/** The shortest way back from one step to another, along what was really read. */
export function wayBack(entries: readonly Item[], from: string, to: string): string[] {
  const reads = new Map(entries.map(entry => [entry.step, entry.reads.map(read => read.step)]));
  const ways = [[from]], seen = new Set([from]);
  for (const way of ways) {
    const last = way.at(-1)!;
    if (last === to) return way;
    for (const step of reads.get(last) ?? []) {
      if (seen.has(step)) continue;
      seen.add(step);
      ways.push([...way, step]);
    }
  }
  return [];
}
