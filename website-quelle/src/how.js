/* ---------- The map under "How it works": five steps, one map ---------- */
const HOW = (() => {
  const el = i => document.getElementById(i), box = el('map'), cv = el('mc'), x = cv.getContext('2d'), sub = document.createElement('canvas'), y = sub.getContext('2d'), li = [...document.querySelectorAll('#steps li')], log = el('log'), st = el('mst'), cnt = el('cnt'), next = el('next'), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const B = NET.box, by = NET.by, N = NET.nodes, Q = by.quote, P = NET.PATH, hit = NET.hit.length, LEN = [5.6, 4.4, 7.2, 3.8, 4.6], io = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const NAME = li.map(l => l.querySelector('h3').textContent);
  const LOG = [['mail', 'Email', 'New request came in'], ['inbox', 'Inbox agent', 'Read the request'], ['inbox', 'Inbox agent', 'Passed it to Quote agent'], ['catalogue', 'Quote agent', 'Looked up the catalogue'], ['quote', 'Quote agent', 'Wrote the quote'], ['order', 'Order agent', 'Read the quote'], ['order', 'Order agent', 'Placed the order']];
  LOG.forEach(l => { const p = document.createElement('p'), s = document.createElement('span'); s.textContent = l[1]; p.append(s, l[2]); log.append(p); });
  const rows = [...log.querySelectorAll('p')]; let step = 0, u = 0, auto = !still, cam = null, w = 0, h = 0, T = 0, F = 0, seen = false, was = '';
  const narrow = () => innerWidth <= 1000, say = t => { if (t !== was) st.textContent = was = t; };
  function set(i, byHand) { if (i === step && !byHand) return; step = i; u = still ? LEN[i] : 0; if (byHand) { auto = false; seen = true; } li.forEach((l, j) => { l.classList.toggle('on', j === i); l.querySelector('button').setAttribute('aria-pressed', j === i); }); next.textContent = i < 4 ? 'Next: ' + NAME[i + 1] : 'Start over'; }
  li.forEach((l, i) => l.querySelector('button').onclick = () => { if (!narrow()) set(i, true); }); next.onclick = () => set((step + 1) % 5, true);
  function size() { const r = Math.min(2, devicePixelRatio || 1); w = box.clientWidth; h = box.clientHeight; for (const c of [cv, sub]) { c.width = w * r; c.height = h * r; } for (const c of [x, y]) c.setTransform(r, 0, 0, r, 0, 0); cam = null; }
  new ResizeObserver(size).observe(box);
  /* step 3 runs like in the film: three stations by hand, then all links at once, then the sweep to the source */
  const HOP = [.9, 1.45, 2], ALL = [2.5, 4.5], clr = n => n === Q ? 99 : n.p < 3 ? HOP[n.p] + .12 : ALL[0] + n.far * (ALL[1] - ALL[0] - .1);
  function aim() {
    const n = narrow(), z = Math.max(w / (B.w - 60), (h + 40) / B.h, n ? .5 : 0), half = w / 2 / z, L = B.cx - B.w / 2 + half, R = B.cx + B.w / 2 - half, wide = k => ({ x: L > R ? B.cx : mix(L, R, k), y: B.cy - 10, z, oy: n ? 14 : 34 }), to = (q, zz, dx = 0, dy = 0) => ({ x: q.x + dx, y: q.y + dy, z: zz, oy: n ? 14 : 34 });
    if (step === 0) return n ? { x: Q.x - 10, y: Q.y - 30, z: Math.min(1, w / 500), oy: -h * .14 } : to(Q, Math.min(1.45, w / 880), w * .1, -60);
    if (step === 1) return wide(n ? io(u / LEN[1]) : .5);
    if (step === 2) { const c = n ? .95 : 1.35; return u < HOP[0] - .5 ? wide(1) : u < HOP[1] - .3 ? to(P[0], c, -40, -50) : u < HOP[2] - .3 ? to(P[1], c, -80, 10) : u < ALL[0] ? to(P[2], c, -40) : u < ALL[1] + .05 ? wide(n ? 1 - io((u - ALL[0]) / 2) : .5) : to(Q, n ? 1.35 : 2.1, n ? 0 : 90); }
    return wide(n ? step === 3 ? .75 - .6 * io(u / 3.4) : io((u - .7) / 3.4) : .5);
  }
  function state() {
    const s = { t: F, flow: 1, k: cam.z < .62 ? 1.28 : 1, small: clamp((cam.z - .62) / .25) }, D = n => n.d >= 0; let c = 0;
    if (step === 0) { const k = Math.floor((u - .5) / .6); s.pulse = n => { let p = 0; LOG.forEach((l, i) => { const a = u - .5 - i * .6; if (l[0] === n.id && a > 0) p = Math.max(p, Math.exp(-a * 5)); }); return p; }; s.ok = n => LOG.some((l, i) => l[0] === n.id && i <= k) ? 1 : 0; rows.forEach((r, i) => r.classList.toggle('on', i <= k)); say(narrow() ? '' : 'Every step is saved.'); }
    if (step === 1) { s.edge = e => io((u - .3 - NET.hash(e.i + 7) * 2.2) / .7); s.edgeC = '#5870ad'; s.flow = clamp((u - 2.8) / .6); say(N.length + ' stations. ' + NET.edges.length + ' links.'); }
    if (step === 2) {
      s.bad = n => D(n) ? u < .35 ? clamp(u / .3) : 1 - clamp((u - clr(n)) / .1) : 0; s.dim = clamp((u - .8) / .3) * .7;
      s.trace = u < HOP[0] ? -1 : u < HOP[1] ? io((u - HOP[0]) / .5) : u < HOP[2] ? 1 + io((u - HOP[1]) / .5) : u < ALL[0] ? 2 : Math.min(12, 2 + 10 * clamp((u - ALL[0]) / (ALL[1] - ALL[0])));
      s.scan = e => { const n = e.b; if (!D(n) || n === Q) return null; const v = (u - clr(n) + .1) / .45; return v < 0 || v > 1.25 ? null : [Math.min(1, v), (1 - clamp((v - .75) / .5)) * .85]; };
      s.pulse = n => { const v = u - (n === Q ? ALL[1] + .5 : clr(n)); return D(n) && v > 0 ? Math.exp(-v * (n === Q ? 2.500 : 7)) : 0; }; c = NET.hit.filter(n => clr(n) > u).length;
      say(u < .8 ? 'A customer complains.' : u < ALL[1] ? narrow() ? 'Walking back.' : 'Walking back along every link.' : 'Quote agent. First wrong step.');
    }
    if (step === 3) { const o = n => .5 + (n.p === undefined ? n.far : n.p / 12) * 2.4; s.bad = n => D(n) ? n === Q ? 1 : 1 - clamp((u - o(n)) / .2) : 0; s.pulse = n => D(n) && n !== Q ? Math.exp(-Math.abs(u - o(n)) * 9) * .7 : 0; say(u < 3 ? 'Going back.' : hit - 1 + ' put back. ' + (N.length - hit) + ' never touched.'); }
    if (step === 4) { const a = n => u - .8 - n.d * .32 - NET.hash(n.i) * .15; s.bad = n => n === Q ? 1 : 0; s.ok = n => n === Q ? clamp((u - .4) / .2) : D(n) ? clamp((a(n) - .3) / .08) : 0; s.run = n => n.d > 0 ? clamp(a(n) / .3) : 0; s.pulse = n => { const q = n === Q ? u - .4 : D(n) ? a(n) - .3 : -1; return q > 0 ? Math.exp(-q * 6) : 0; }; say(u < .6 ? 'You fix one step.' : u < 3.8 ? 'Running again.' : 'All right again.'); }
    log.classList.toggle('on', step === 0); cnt.classList.toggle('on', c > 0 && u > .8); if (c) { cnt.lastChild.textContent = c; cnt.firstChild.textContent = c > 1 ? 'possible causes' : 'cause'; cnt.classList.toggle('one', c === 1); } return s;
  }
  const paint = (c, k, s) => { c.fillStyle = NET.CLR.bg; c.fillRect(0, 0, w, h); NET.draw(c, { w, h, cx: k.x, cy: k.y, z: k.z, oy: k.oy, ...s }); const g = c.createLinearGradient(0, 0, 0, narrow() ? 84 : 150); g.addColorStop(0, 'rgba(12,16,24,1)'); g.addColorStop(.55, 'rgba(12,16,24,.86)'); g.addColorStop(1, 'rgba(12,16,24,0)'); c.fillStyle = g; c.fillRect(0, 0, w, 150); };
  function tick(dt) {
    const r = box.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight || !w) return;
    if (narrow()) { const Y = innerHeight * .76; let i = 0; li.forEach((l, j) => { if (l.getBoundingClientRect().top < Y) i = j; }); if (i !== step) set(i); }
    else if (!seen && r.top < innerHeight * .6) { seen = true; u = still ? LEN[0] : 0; }
    if (narrow() || seen) { T += dt; u += dt; if (u > LEN[step] + .8 && auto && !narrow() && step < 4) set(step + 1); u = Math.min(u, 60); }
    if (!still) F += step === 2 && u > .8 && u < 5 ? -dt * 6 : dt;
    li.forEach((l, j) => l.style.setProperty('--k', j === step ? clamp(u / (LEN[step] + .8)).toFixed(3) : 0));
    const a = aim(), o = cam; if (!cam || still) cam = a; else { const k = 1 - Math.exp(-dt * (step === 2 ? 8 : 4.5)); cam = {}; for (const q in a) cam[q] = o[q] + (a[q] - o[q]) * k; }
    const s = state(), v = o ? (Math.hypot(cam.x - o.x, cam.y - o.y) * cam.z + Math.abs(Math.log(cam.z / o.z)) * w * .5) : 0;
    if (v > 14 && !still) { const n = v > 60 ? 7 : 5; for (let j = 0; j < n; j++) { const k = {}; for (const q in cam) k[q] = o[q] + (cam[q] - o[q]) * (j / n * 1.5 - .5); paint(y, k, s); x.globalAlpha = 1 / (j + 1); x.drawImage(sub, 0, 0, w, h); } x.globalAlpha = 1; } else paint(x, cam, s);
  }
  step = -1; set(0); return { tick, set };
})();
