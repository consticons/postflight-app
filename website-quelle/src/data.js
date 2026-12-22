/* ---------- The example company: 3,600 files. One wrong step, and 2,304 files that build on it. Every tile is one file. ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const num = n => Math.round(n).toLocaleString('en-US');
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const PX = .42, PZ = .46;
const FOLDERS = [
  { name: 'Sales',      x: 0,    z: 0,    cols: 30, n: 900, step: 3, make: 'Quote',    count: 800, state: 'sent',   from: null },
  { name: 'Legal',      x: 15.4, z: 2.4,  cols: 20, n: 460, step: 4, make: 'Contract', count: 402, state: 'signed', from: [0, .4] },
  { name: 'Finance',    x: .6,   z: 19.2, cols: 28, n: 860, step: 5, make: 'Invoice',  count: 774, state: 'sent',   from: [.5, 0] },
  { name: 'Customers',  x: 15.2, z: 19.2, cols: 21, n: 420, step: 6, make: 'Letter',   count: 328, state: 'sent',   from: [0, .4] },
  { name: 'Operations', x: 26.8, z: 4.6,  cols: 20, n: 360, other: 'Process note' },
  { name: 'People',     x: 27.2, z: 19.2, cols: 18, n: 270, other: 'Staff file' },
  { name: 'Product',    x: 15.4, z: 33.4, cols: 22, n: 330, other: 'Product spec' }
];
const FILES = []; {
  const r = rng(11);
  FOLDERS.forEach((f, fi) => {
    f.rows = Math.ceil(f.n / f.cols); f.w = f.cols * PX; f.h = f.rows * PZ; const extra = fi ? 0 : 13, bag = Array.from({ length: f.n - extra }, (_, i) => i < (f.count || 0)); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    let k = 0;
    for (let i = 0; i < f.n; i++) {
      const c = i % f.cols, w = Math.floor(i / f.cols), x = (c + .5) * PX, z = (w + .5) * PZ, price = !fi && c >= 5 && c < 9 && w >= 8 && w < 11, bad = !fi && c === 8 && w === 14, made = price || bad ? false : bag.pop();
      const ex = fi ? (f.from ? f.from[0] * f.w : 0) : 8.5 * PX, ez = fi ? (f.from ? f.from[1] * f.h : 0) : 14.5 * PZ, far = Math.hypot(Math.max(ex, f.w - ex), Math.max(ez, f.h - ez)), d = Math.hypot(x - ex, z - ez) / far, id = String(100 + (i * 37) % 9000).padStart(4, '0');
      FILES.push({ i: FILES.length, f: fi, x: f.x + x, z: f.z + z, price, bad, made: !!made, d, name: bad ? 'The first mistake' : price ? `Sales file ${id}` : made ? `${f.make} ${id}` : `${f.other || 'File'} ${id}`, state: made ? f.state : '',
        t: price ? .08 + k++ / 12 * .8 : bad ? 1.5 : made ? f.step - 1 + .05 + d * .8 + r() * .06 : 99, h: .12 + r() * .2, up: price ? 1.75 - Math.hypot(c - 6.4, (w - 9) * 1.1) * .52 + r() * .16 : bad ? 1.2 : made ? (.5 + (1 - d) * 1.2) * (.55 + r() * .6) : 0, tint: r() });
    }
  });
}
const PRICES = FILES.filter(f => f.price), BAD = FILES.find(f => f.bad), MADE = FILES.filter(f => f.made);
// Step i ends at position i on the slider. Steps 3 to 6 each belong to one agent and one folder.
const STEPS = [
  { label: 'Task',       title: 'A sales agent starts a task.',      fact: 'It works through a few files in Sales.',              thought: 'On it.' },
  { label: 'Good work',  title: 'The first changes are fine.',       fact: 'Everything is correct.',                              thought: 'Looks good.' },
  { label: 'Wrong step', title: 'Then it gets one thing wrong.',     fact: 'Nothing looks broken yet.',                           thought: 'Saved.' },
  { label: 'Sales',      title: 'The sales agent keeps going.',      fact: 'The mistake is now part of its work.',                thought: 'Next file.' },
  { label: 'Legal',      title: 'The legal agent builds on it.',     fact: 'It trusts what Sales delivered.',                     thought: 'Sales says so.' },
  { label: 'Finance',    title: 'The finance agent builds on it.',   fact: 'It trusts what Legal delivered.',                     thought: 'Legal says so.' },
  { label: 'Customers',  title: 'The support agent builds on it.',   fact: 'Now the mistake reaches your customers.',             thought: 'Finance says so.' },
  { label: 'You notice', title: 'You notice that something is off.', fact: 'Every agent did its job. The mistake is five steps back.', thought: 'My step was fine.' }
];
const LAST = STEPS.length - 1, CAUSE = 2;
