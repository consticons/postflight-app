/* ---------- The file landscape: one tile per file. The folder name is painted on the front edge of its own plate. ---------- */
function makeLand(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
  const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 300), V = (x, y, z) => new THREE.Vector3(x, y, z);
  s.add(new THREE.HemisphereLight(0xffffff, 0xc3ccdc, 2.0)); const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(0, 42, 32); sun.target.position.set(17, 0, 18); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 120 }); s.add(sun, sun.target);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.ShadowMaterial({ opacity: .14, color: 0x26345c })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
  const EDGE = 2.9, plate = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 });
  const pads = FOLDERS.map(f => {
    const w = f.w + .8, h = f.h + .5 + EDGE, cx = f.x + f.w / 2, cz = f.z - .4 + h / 2, m = new THREE.Mesh(new THREE.BoxGeometry(w, .3, h), plate); m.position.set(cx, .15, cz); m.castShadow = m.receiveShadow = true; s.add(m);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(w + .7, .2, h + .7), new THREE.MeshBasicMaterial({ color: 0x10131c, transparent: true, opacity: 0 })); ring.position.set(cx, .1, cz); s.add(ring);
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * 2.5 / f.w); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const t = new THREE.Mesh(new THREE.PlaneGeometry(f.w, 2.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true })); t.rotation.x = -Math.PI / 2; t.position.set(cx, .315, f.z + f.h + EDGE / 2 + .02); s.add(t);
    return { f, ring, c, tex, x: c.getContext('2d'), key: '', cx, cz, w, h };
  });
  function sign(p, n, harm, on) { const key = n + '|' + harm + '|' + on; if (p.key === key) return false; p.key = key; const { x, c, f } = p, H = c.height, u = 1024 / f.w; x.clearRect(0, 0, 1024, H); if (on) { x.fillStyle = '#10131c'; x.fillRect(0, 0, 1024, H); }
    const set = z => { x.font = `600 ${z * u}px "Barlow Condensed","Arial Narrow",sans-serif`; }, t = n ? num(n) : ''; let z = 2.4; set(z); const need = x.measureText(f.name + t).width / u + (n ? 1.3 : .6); if (need > f.w) set(z *= f.w / need);   // always fits its own plate
    x.textBaseline = 'middle'; x.fillStyle = on ? '#fff' : '#10131c'; x.fillText(f.name, .3 * u, H * .54); if (n) { x.textAlign = 'right'; x.fillStyle = harm ? (on ? '#ff8a74' : '#d92f0f') : (on ? '#9db4ff' : '#2355ff'); x.fillText(t, 1024 - .3 * u, H * .54); x.textAlign = 'left'; } p.tex.needsUpdate = true; return true; }
  const N = FILES.length, mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.33, 1, .37), new THREE.MeshStandardMaterial({ roughness: .62 }), N); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); const M = mesh.instanceMatrix.array, C = mesh.instanceColor.array;
  const col = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, WHITE = [col('#e4e9f1'), col('#d3dbe8'), col('#b7c4da')], RED = [col('#ff4526'), col('#ff5a38'), col('#f03a1c')], BLUE = [col('#2355ff'), col('#3b69ff'), col('#1b47e6')];
  FILES.forEach((f, i) => { M[i * 16] = M[i * 16 + 10] = M[i * 16 + 15] = 1; M[i * 16 + 12] = f.x; M[i * 16 + 14] = f.z; }); s.add(mesh);
  const pick = (set, t) => set[t < .5 ? 0 : t < .86 ? 1 : 2];

  // One dark pin per agent. A line shows how the number travels from agent to agent.
  const ink = new THREE.MeshStandardMaterial({ color: 0x10131c, roughness: .4 }), makePin = () => { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(.62, 28, 20), ink), c = new THREE.Mesh(new THREE.ConeGeometry(.4, 1.15, 28), ink); b.position.y = 1.55; c.rotation.x = Math.PI; c.position.y = .575; b.castShadow = c.castShadow = true; g.add(b, c); s.add(g); return g; };
  const mid = PRICES.reduce((a, f) => a.add(V(f.x / 12, 0, f.z / 12)), V(0, 0, 0)), stops = [mid]; FOLDERS.slice(1, 4).forEach(f => stops.push(V(f.x + .5 * f.w, 0, f.z + .5 * f.h)));
  const pins = stops.map(makePin), topAt = p => { let h = 0; for (const f of FILES) if (Math.abs(f.x - p.x) < .4 && Math.abs(f.z - p.z) < .45) h = Math.max(h, M[f.i * 16 + 5]); return h + .3; };
  const arcs = []; for (let i = 0; i < 3; i++) { const from = i ? stops[i] : V(BAD.x, 0, BAD.z), a = from.clone().setY(2.4), b = stops[i + 1].clone().setY(2.4), m = a.clone().lerp(b, .5).setY(9.5), c = new THREE.QuadraticBezierCurve3(a, m, b), g = new THREE.TubeGeometry(c, 60, .085, 8), t = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x10131c })); s.add(t); arcs.push({ t, n: g.index.count }); }

  let W = 1, H = 1, zoom = 1, key = '', drawn = '', shaded = ''; const dir = V(30, 33, 30), right = V(1, 0, 0), up = V(0, 1, 0), tmp = V(0, 0, 0), focus = V(0, 0, 0), all = V(0, 0, 0), start = V(BAD.x + .1, 0, BAD.z - .2); let kAll = 20;
  function fit() { // camera that shows every plate, whatever the shape of the canvas
    cam.position.copy(dir); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); right.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1); let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (const p of pads) for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { tmp.set(p.cx + i * p.w / 2, 0, p.cz + j * p.h / 2); const X = tmp.dot(right), Y = tmp.dot(up); a = Math.min(a, X); b = Math.max(b, X); c = Math.min(c, Y); d = Math.max(d, Y); }
    d += 2.2; kAll = Math.max((d - c) / 2 * 1.05, (b - a) / 2 * 1.04 / (W / H)); all.copy(right).multiplyScalar((a + b) / 2).addScaledVector(up, (c + d) / 2);
  }
  function resize(w, h, d) { W = w; H = h; r.setPixelRatio(d); r.setSize(w, h, false); drawn = ''; fit(); }
  // u: position in the run.  plan 'fix' or 'check' with ru 0..1: what happens after going back.  active: folder with a dark outline
  function pose(u, plan, ru, active) {
    const k = u.toFixed(3) + (plan ? plan + ru.toFixed(3) : '') + '|' + active; if (k === key) return; key = k; const n = FOLDERS.map(() => 0); let wrong = 0, right = 0;
    for (let i = 0; i < N; i++) { const f = FILES[i]; let q = 0, good = f.price;
      if (f.price) q = plan ? 1 : ease((u - f.t) / .1); else if (f.bad) { q = plan ? 1 : ease((u - f.t) / .16); good = plan === 'fix' ? ease(ru / .12) : 0; } else if (f.made) { if (plan) { q = plan === 'fix' ? ease((ru - .16 - f.d * .66) / .12) : 0; good = 1; } else q = ease((u - f.t) / .13); }
      const h = f.h + f.up * q, o = i * 16, c = i * 3; M[o + 5] = h; M[o + 13] = .3 + h / 2; const a = pick(WHITE, f.tint > .8 ? .9 : f.tint), r1 = pick(RED, f.tint), b1 = pick(BLUE, f.tint), g = +good; for (let e = 0; e < 3; e++) C[c + e] = mix(a[e], mix(r1[e], b1[e], g), q);
      if (q > .5 && !f.price) { if (g > .5) right++; else wrong++; if (f.made) n[f.f]++; } }
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; Object.assign(api, { wrong, right }); pads.forEach((p, i) => { p.ring.material.opacity = i === active ? 1 : 0; sign(p, n[i], !plan, i === active); });
    const at = plan ? 0 : u <= CAUSE ? 0 : clamp(Math.ceil(u - CAUSE - 1.02), 0, 3), slide = plan ? 1 : ease((u - 1.02) / .42);   // the first agent steps over to the last price
    const home = mid.clone().lerp(V(BAD.x, 0, BAD.z), slide); pins.forEach((g, i) => { const p = i ? stops[i] : home; g.position.set(p.x, i ? topAt(p) : mix(topAt(mid), topAt(V(BAD.x, 0, BAD.z)), slide), p.z); });
    api.pin = pins[at].position; arcs.forEach((a, i) => { const g = plan === 'check' ? 0 : plan ? ease((ru - .14) / .3) : ease((u - CAUSE - 1 - i) / .3); a.t.visible = g > .01; a.t.geometry.setDrawRange(0, Math.floor(a.n * g / 3) * 3); });
  }
  function aim() { const a = W / H, k = 6.2 * Math.pow(kAll / 6.2, zoom); cam.left = -k * a; cam.right = k * a; cam.top = k; cam.bottom = -k; cam.updateProjectionMatrix(); const t = zoom * (6.2 / k) * 0 + (k - 6.2) / (kAll - 6.2 || 1); focus.copy(start).lerp(all, t); cam.position.copy(focus).add(dir); cam.lookAt(focus); cam.updateMatrixWorld(); }
  const project = v => { tmp.copy(v).project(cam); return [(tmp.x + 1) / 2 * W, (1 - tmp.y) / 2 * H]; };
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), ground = new THREE.Plane(V(0, 1, 0), -.3);
  const hit = (px, py) => { mouse.set(px / W * 2 - 1, 1 - py / H * 2); ray.setFromCamera(mouse, cam); };
  function fileAt(px, py) { hit(px, py); const h = ray.intersectObject(mesh)[0]; return h ? FILES[h.instanceId] : null; }
  function folderAt(px, py) { hit(px, py); if (!ray.ray.intersectPlane(ground, tmp)) return -1; return pads.findIndex(p => Math.abs(tmp.x - p.cx) < p.w / 2 && Math.abs(tmp.z - p.cz) < p.h / 2); }
  const api = { resize, pose, project, fileAt, folderAt, pin: pins[0].position, wrong: 0, right: 0, set zoom(z) { zoom = z; }, get zoom() { return zoom; }, repaint() { pads.forEach(p => { p.key = ''; }); key = drawn = shaded = ''; },
    render() { const v = [key, zoom.toFixed(4), W, H, r.getPixelRatio()].join(); if (v === drawn) return; if (key !== shaded) { r.shadowMap.needsUpdate = true; shaded = key; } drawn = v; aim(); r.render(s, cam); /* nothing moved: nothing to draw */ } };
  return api;
}
