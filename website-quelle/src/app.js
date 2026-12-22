/* ---------- Page ---------- */
const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion:reduce)').matches, END = LAST;
const PLAY = '<svg viewBox="0 0 14 14" fill="currentColor"><path d="M2 .8v12.4L13 7z"/></svg>', PAUSE = '<svg viewBox="0 0 14 14" fill="currentColor"><path d="M2 1h3.500v12H2zM8.500 1H12v12H8.500z"/></svg>', GRIP = '<svg viewBox="0 0 18 18" fill="currentColor"><path d="M7 3.500v11L1 9zM11 3.500v11L17 9z"/></svg>';
$('cta').href = LINKEDIN; document.querySelector('.knob').innerHTML = GRIP;
let L2 = null; try { L2 = makeLand($('gl2')); } catch { /* no WebGL: the steps and the report still work */ }
document.fonts?.ready.then(() => L2?.repaint());

/* ---- Demo: slider, stops, folders and report all show the same position u ---- */
const app = { u: 0, mode: 'idle', plan: null, ru: 0, seen: false, max: 0, zoom: 0, hold: 0 };
const FOLDER_OF = { 3: 0, 4: 1, 5: 2, 6: 3 }, stepAt = u => clamp(Math.ceil(u - .02), 0, LAST), setPlan = p => { app.plan = p; for (const [id, v] of [['fix', 'fix'], ['chk', 'check']]) $(id).setAttribute('aria-pressed', p === v); }, go = u => { setPlan(null); Object.assign(app, { u, mode: 'idle', then: null, seen: true, max: Math.max(app.max, u) }); };
{ let h = ''; STEPS.forEach((s, i) => { h += `<div class="dot${i === CAUSE ? ' c' : ''}${i >= CAUSE ? ' r' : ''}" style="left:${i / END * 100}%"></div>`; }); document.querySelector('#aS .knob').insertAdjacentHTML('beforebegin', h); }
STEPS.forEach((s, i) => { const b = document.createElement('button'); b.innerHTML = s.label + (s.sub ? `<small>${s.sub}</small>` : ''); b.onclick = () => glide(i); $('stops').append(b); });
const dots = [...document.querySelectorAll('#aS .dot')];
let touched = false; $('aR').addEventListener('pointerdown', () => touched = true); $('aR').oninput = e => { touched = true; go(+e.target.value); };
function glide(i, then) { app.seen = true; setPlan(null); app.mode = 'glide'; app.to = i; app.then = then || null; }
function again(p) { app.max = END; const run = () => { app.then = null; app.u = CAUSE; setPlan(p); app.ru = calm ? 1 : 0; app.mode = 'rerun'; report(); }; if (Math.abs(app.u - CAUSE) < .02) run(); else glide(CAUSE, run); }
$('fix').onclick = () => again('fix'); $('chk').onclick = () => again('check'); $('aB').onclick = () => glide(CAUSE);
$('pp').onclick = () => { app.seen = true; if (app.mode === 'run') app.mode = 'idle'; else { if (app.u >= END || app.plan) { app.u = 0; app.zoom = 0; } setPlan(null); app.then = null; app.mode = 'run'; app.hold = 0; } };
let blocks = [];
function report() {
  const T = [['task', 0, 'Task', 'Work through a few files in Sales.'], ['cause', 2, 'First mistake', 'Step 3, sales agent. One change does not match its source.'],
    ['dmg', 6, 'What was built on it', 'Legal, Finance and Customers used the result. 2,304 files are affected.'], ['why', 7, 'Why it came out late', 'Each agent trusted the one before. No single step looked wrong.']];
  if (app.plan === 'fix') T.push(['re', -1, 'New run', 'The step is fixed. Everything that builds on it comes out right.']); if (app.plan === 'check') T.push(['re', -1, 'New run', 'The run stops at the wrong step and asks a person. No other agent sees the mistake.']);
  const old = Object.fromEntries(blocks.map(b => [b.id, b])), paper = $('paper');
  blocks = T.map(([id, at, h, text]) => { const o = old[id]; if (o && o.text === text) return Object.assign(o, { at }); if (o) o.el.remove(); const el = document.createElement('div'), a = document.createElement('h4'), p = document.createElement('p'); a.textContent = h; el.append(a, p); el.hidden = true; return { id, at, h, text, el, p, shown: 0 }; });
  Object.values(old).forEach(o => blocks.includes(o) || o.el.remove()); blocks.forEach(b => paper.append(b.el));
}
function type(dt) { let now = null; for (const b of blocks) { const open = b.at < 0 ? app.ru > .4 : app.max >= b.at - .02, was = b.shown; if (open && b.shown < b.text.length && !now) { b.shown = Math.min(b.text.length, b.shown + dt * (calm ? 1e6 : 85)); now = b; } if (b.shown !== was) { b.p.textContent = b.text.slice(0, Math.ceil(b.shown)); b.el.hidden = !b.shown; $('paper').scrollTop = 1e6; } b.p.classList.toggle('car', b === now && b.shown < b.text.length); } }
$('copy').onclick = async () => { const t = 'Incident report\n\n' + blocks.filter(b => b.shown).map(b => b.h + '\n' + b.text).join('\n\n'); try { await navigator.clipboard.writeText(t); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Copy blocked'; } setTimeout(() => $('copy').textContent = 'Copy', 1600); };
const pace = u => u < 1 ? .75 : u < 2 ? .8 : u < 6 ? .8 : .9;
function stepApp(dt) {
  if (app.hold > 0) app.hold -= dt;
  else if (app.mode === 'run') { const b = app.u; app.u = Math.min(END, b + dt * pace(b)); if (b < CAUSE && app.u >= CAUSE) { app.u = CAUSE; app.hold = 1.5; } if (app.u >= END) app.mode = 'idle'; }
  else if (app.mode === 'glide') { const d = app.to - app.u, v = (1.1 + Math.abs(d) * 1.6) * dt; if (Math.abs(d) <= v || calm) { app.u = app.to; app.mode = 'idle'; if (app.then) app.then(); } else app.u += Math.sign(d) * v; }
  else if (app.mode === 'rerun') { app.ru = Math.min(1, app.ru + dt / 2.8); if (app.ru >= 1) app.mode = 'idle'; }
  app.max = Math.max(app.max, app.u);
  const z = app.plan === 'fix' ? ease((app.ru - .1) / .5) : app.plan ? 0 : ease((app.u - 2) / .9); app.zoom = calm ? z : app.zoom + (z - app.zoom) * Math.min(1, dt * 7); if (Math.abs(z - app.zoom) < .0004) app.zoom = z;   // close to the one step first, then the whole company
}
let ak = '';
function paintApp() {
  { const on = !touched && !app.plan && app.mode !== 'run' && app.u > LAST - .1; $('hint').classList.toggle('on', on); $('aS').classList.toggle('hinted', on); }
  const box = $('aS'), i = app.plan ? CAUSE : stepAt(app.u), done = app.ru >= 1; $('aR').value = app.u; box.style.setProperty('--p', app.u / END); box.style.setProperty('--w', app.u > .01 ? END / app.u * 100 + '%' : '100%');
  const w = L2 ? L2.wrong : 0, g = L2 ? L2.right : 0, k = [i, app.mode, app.plan, done, w, g].join(); if (k === ak) return; ak = k; const s = STEPS[i], fix = app.plan === 'fix', chk = app.plan === 'check';
  dots.forEach((d, j) => d.classList.toggle('on', j <= app.u + .01)); $('ft').textContent = fix ? 'The step is right.' : chk ? 'The run stops here.' : s.title; $('fx').textContent = fix ? 'Every agent now builds on correct work.' : chk ? 'A person is asked before anyone builds on it.' : s.fact;
  $('pp').innerHTML = app.mode === 'run' ? PAUSE : PLAY; $('pp').setAttribute('aria-label', app.mode === 'run' ? 'Pause' : 'Play');
  const tot = $('tot'); tot.firstChild.textContent = fix ? num(Math.max(1, g - 1)) : num(Math.max(0, w - (w > 1 ? 1 : 0))); tot.lastChild.textContent = fix ? (g > 1 ? 'files, all correct' : 'step fixed') : w > 1 ? 'files affected' : w ? 'wrong step' : 'mistakes'; tot.classList.toggle('bad', !fix && w > 0); tot.classList.toggle('good', fix);
  $('aB').classList.toggle('hide', app.u <= CAUSE + .02 || !!app.plan); [...$('stops').children].forEach((b, j) => j === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
  const say = $('say2'), tx = fix ? 'Now it is right.' : chk ? 'Can someone check this?' : s.thought; if (say.textContent !== tx) say.textContent = tx;
}
function placeSay() { const [x, y] = L2.project(L2.pin), e = $('say2'), w = e.offsetWidth, h = e.offsetHeight, v = $('view'), low = !app.plan && app.u > 5.1, Y = low ? y + 4 : Math.max(12, y - h - 34); side = v.clientWidth > 600 && (app.plan === 'check' || app.plan === 'fix' && app.ru < .22 || !app.plan && app.u < 2.5), X = side ? x - w - 14 : x + 22; e.classList.toggle('l', side); e.style.transform = `translate(${Math.max(12, Math.min(v.clientWidth - w - 14, X))}px,${side ? Math.max(12, y - h - 30) : Y}px)`; }

const hover = { on: false, x: 0, y: 0, dirty: false };
if (L2) { const v = $('view'), cvs = $('gl2'); v.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') Object.assign(hover, { on: true, x: e.clientX, y: e.clientY, dirty: true }); }); v.addEventListener('pointerleave', () => { hover.on = false; hover.dirty = true; });
  cvs.onclick = e => { const r = v.getBoundingClientRect(), i = L2.folderAt(e.clientX - r.left, e.clientY - r.top); if (i >= 0 && i < 4) glide(i + 3); }; }   // a folder jumps to its step
function tip() { if (!hover.dirty) return; hover.dirty = false; const t = $('tip'); let f = null; if (hover.on) { const r = $('view').getBoundingClientRect(); f = L2.fileAt(hover.x - r.left, hover.y - r.top); } t.style.opacity = f ? 1 : 0; if (!f) return;
  const fix = app.plan === 'fix', up = f.price || f.bad ? app.plan || app.u > f.t : f.made && (fix ? app.ru > .22 + f.d * .66 : !app.plan && app.u > f.t); t.firstChild.textContent = f.name; t.lastChild.innerHTML = !up ? 'Not touched' : f.price ? '<i class="ok">Correct</i>' : fix ? '<i class="ok">Correct</i>' : f.bad ? '<i>This is where it went wrong</i>' : '<i>Affected by the mistake</i>'; const w = t.offsetWidth; t.style.transform = `translate(${Math.min(innerWidth - w - 10, hover.x + 16)}px,${hover.y + 18}px)`; }

/* ---- Layout and loop ---- */
let q = 1; function measure() { const v = $('view'); L2?.resize(v.clientWidth, v.clientHeight, Math.max(1, clamp(devicePixelRatio || 1, 1.5, 2) * q)); }
addEventListener('resize', measure); new ResizeObserver(measure).observe($('view'));
const vis = id => { const r = $(id).getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight ? clamp((innerHeight - r.top) / innerHeight) : 0; };
let last = 0, slow = 0;
function frame(ms) {
  requestAnimationFrame(frame); const t = ms / 1000, raw = t - last, dt = Math.min(.05, raw); last = t;
  HOW.tick(dt); const d = vis('app'); if (d) { if (!app.seen && d > .6 && !calm) { app.seen = true; app.mode = 'run'; } stepApp(dt); if (L2) { L2.zoom = app.zoom; L2.pose(app.u, app.plan, app.ru, app.plan ? -1 : FOLDER_OF[stepAt(app.u)] ?? -1); L2.render(); } paintApp(); if (L2) placeSay(); type(dt); }
  if (L2) tip(); if (raw < .5) { slow = slow * .95 + (raw > .034 ? .05 : 0); if (slow > .85 && q > .75 && t > 3) { q -= .25; slow = 0; measure(); } }
}
report(); setPlan(null); measure(); requestAnimationFrame(frame);

/* ---------- The film: one big play button, then the browser's own controls ---------- */
{
  const m = $('movie'), b = $('playfilm');
  b.onclick = () => { b.hidden = true; m.controls = true; m.play().catch(() => {}); m.focus({ preventScroll: true }); };
  m.addEventListener('ended', () => { m.controls = false; b.hidden = false; m.load(); });
}
