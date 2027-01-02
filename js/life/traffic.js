// ---------- Traffic: all wheels on the country roads (render-only, LOD 2-5) ----------
// The simulation only says which road has a caravan (`route.caravan`) and which village sells its harvest; where the wagons are drawn is worked
// out here: each one drives its way in real seconds, faster at a higher game speed and in the distant views (`haste`), but never in jumps. A wagon keeps the way
// it set out on until it has arrived, keeps to the right, goes into the town (fades) and comes out again after a rest. Where ways run together or cross
// the wagons look along their ways and go one after the other (`turns`).
// `rigs` = where every wagon stands now, the carts inside the towns too (townfolk.js): people step out of their way (`avoid`).
const Traffic = (() => {
  const { h2 } = Pix3D, KEEP = 0.022, PASS = 0.078, LEFT = 0.105, RIGHT = 0.175; // tiles: how far a wagon keeps from the middle of the road, by itself and when another one comes the other way; how far people keep from its middle (its driver walks on the right)
  let seed = 987654321; const dice = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 8) / 16777216; };
  // How many times faster than a walk the wheels go: more the further one is away, where a slow wagon would seem to stand still
  // (the speed of the game is in `now` already: playNow)
  const haste = () => (4 + 4 * Math.max(0, Math.min(1, Math.log2(40 / cam.scale) / 2.3)));
  const LEGS = 0.45; // tiles a second at most that legs and wheels are seen to turn (faster they would only flicker)
  let sources = new Map(), idle = new WeakSet(), forState = null, last = 0, skip = 0, looked = 0, rigs = [], fresh = [], grid = new Map(), list = [];
  // ---- ways ----
  const sides = (p) => p.map((_, k) => { const a = p[Math.max(0, k - 2)], b = p[Math.min(p.length - 1, k + 2)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; }); // to the right of the way
  function measure(p) { // `off` = how far to the right of the way the wagon drives now, `base` = when nobody comes the other way
     const acc = [0]; for (let k = 1; k < p.length; k++) acc.push(acc[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])); return { p, acc, L: acc[acc.length - 1], off: 0, base: 0, side: sides(p) }; }
  const middle = (p) => { const w = measure(p); w.off = w.base = KEEP; return w; }; // a way along the middle of a road
  function lane(pts, back, off = 0) { // a road (points per tile), one way or the other, a little to the right
    const n = pts.length - 1, mid = []; for (let u = 0; u <= n + 1e-6; u += 0.25) { const q = routePoint(pts, back ? n - u : u), l = mid[mid.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.02) mid.push(q); }
    return mid.map((q, k) => { const a = mid[Math.max(0, k - 1)], b = mid[Math.min(mid.length - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [q[0] - dy / l * off, q[1] + dx / l * off]; });
  }
  function bow(e, d, f) { // once round at the end of a lane: from e (coming from d) to f beside it
    const l = Math.hypot(e[0] - d[0], e[1] - d[1]) || 1, hx = (e[0] - d[0]) / l, hy = (e[1] - d[1]) / l, cx = (e[0] + f[0]) / 2 + hx * 0.17, cy = (e[1] + f[1]) / 2 + hy * 0.17, R = 0.18, out = [];
    for (let k = 1; k < 10; k++) { const w = 2.5 - k / 10 * 5; out.push([cx + (Math.cos(w) * hx - Math.sin(w) * hy) * R, cy + (Math.cos(w) * hy + Math.sin(w) * hx) * R]); } return out;
  }
  function loop(pts) { // out into the fields, round in a bow and home again; `stop` = where it is loaded
    const a = lane(pts, false, KEEP), b = lane(pts, true, KEEP), n = a.length - 1;
    const w = measure(a.concat(bow(a[n], a[Math.max(0, n - 1)], b[0]), b)); w.stop = w.acc[a.length + 9] + 0.3; return w;
  }
  function place(w, s) { // a point s tiles along a way (before its start and beyond its end: straight on)
    const { p, acc } = w; let lo = 1, hi = p.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (acc[m] < s) lo = m + 1; else hi = m; } const a = p[lo - 1], b = p[lo], f = (s - acc[lo - 1]) / (acc[lo] - acc[lo - 1] || 1), o = w.off; if (o && w.side) { const c = w.side[lo - 1], d = w.side[lo], g = Math.max(0, Math.min(1, f)); return [a[0] + (b[0] - a[0]) * f + (c[0] + (d[0] - c[0]) * g) * o, a[1] + (b[1] - a[1]) * f + (c[1] + (d[1] - c[1]) * g) * o]; } return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  // ---- who is on the road ----
  function newWay(m) { const w = m.way(m.back); if (!w || w.length < 2) return false; m.raw = w; m.w = m.field ? loop(w) : middle(lane(w, m.back)); const c = m.goods(m.back); m.cargo = m.k === 2 ? (m.id % 3 ? c : 'cover') : c; m.load = m.cargo === 'empty' ? 0 : 1; if (m.field) m.cargo = 'empty', m.load = 0; m.s = 0; return m.w.L > 1.5; }
  // Nobody drives where the picture does not show the road yet (the town view paints it a few seconds after it has been laid); `path` = tiles
  const roadShown = (path) => { if (cam.scale < TOWN_ZOOM) return true; const N = world.size; for (const t of path) if (!TownGround.roadSeen(t % N, (t / N) | 0)) return false; return true; };
  // Trade has stopped or the road is given up: whoever is on it gets to a town as fast as he can, the one behind him if that is nearer
  function hurry(m) {
    if (m.last) return; m.last = true; const w = m.w; if (m.s < 1.6 || w.L - m.s < m.s + 1 || w.L - m.s < 2) return;
    const s1 = m.s + 0.5, a = [], b = []; for (let s = Math.max(0, m.s - 1.6); s < s1; s += 0.1) a.push(place(w, s)); const from = a.length ? m.s - Math.max(0, m.s - 1.6) : 0; for (let s = s1; s > 0; s -= 0.12) { const p = place(w, s - 0.01), q = place(w, s + 0.01), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; b.push([p[0] + (q[1] - p[1]) / l * w.off * 2, p[1] - (q[0] - p[0]) / l * w.off * 2]); }
    if (b.length < 2) return; m.w = measure(a.concat(bow(a[a.length - 1], a[a.length - 2], b[0]), b)); m.s = from; m.back = !m.back; m.raw = m.way(m.back) || m.raw;
  }
  function follow(m) { // has the road been given another way meanwhile? Where the two are one he takes it, else he drives the old one to its end
    const q = m.way(m.back); if (!q || q === m.raw || q.length < 2 || m.until || m.last || (m.route && !roadShown(m.route.path))) return; const w = m.field ? loop(q) : middle(lane(q, m.back)); let bs = 0, bd = 9; for (let k = 0; k < w.p.length; k++) { const d = Math.hypot(w.p[k][0] - m.x, w.p[k][1] - m.y); if (d < bd && (!m.field || Math.abs(w.acc[k] - m.s) < 3)) { bd = d; bs = w.acc[k]; } } m.raw = q; if (bd < 0.16) { w.off = m.w.off; m.w = w; m.s = Math.max(0.01, bs); }
  }
  function add(src, o) { const m = Object.assign({ src, out: false, id: (dice() * 1000) | 0, k: 0, back: dice() < 0.5, field: false, al: 0, v: 0, gone: 0, until: 0, pace: 0.19, stuck: 0 }, o); if (!newWay(m)) return null; src.list.push(m); return m; }
  function found(key, x0, y0, x1, y1, make) { let s = sources.get(key); if (!s) { s = { list: [] }; sources.set(key, s); make(s); } s.live = looked; s.x0 = Math.min(x0, x1) - 6; s.x1 = Math.max(x0, x1) + 6; s.y0 = Math.min(y0, y1) - 6; s.y1 = Math.max(y0, y1) + 6; return s; }
  const fords = (w) => { for (let u = 0; u <= w.length - 1; u += 0.15) { const q = routePoint(w, u); if (inStream(q[0], q[1])) return true; } return false; }; // does a lane of the fields run through a river, without a bridge?
  function look(near) { // which roads and villages have wagons (looked up twice a second)
    looked++;
    for (const r of state.routes) {
      if (!r.caravan || !r.active || r.path.length < 5 || !roadOpen(r)) { idle.add(r); continue; } if (!sources.has(r) && !near(Math.min(r.a.x, r.b.x) - 6, Math.min(r.a.y, r.b.y) - 6, Math.max(r.a.x, r.b.x) + 6, Math.max(r.a.y, r.b.y) + 6)) continue;
      if (!sources.has(r) && idle.has(r) && !roadShown(r.path)) continue; const fromTown = idle.has(r); idle.delete(r); // a new road: they set out from its ends
      found(r, r.a.x, r.a.y, r.b.x, r.b.y, (s) => {
        const trains = Math.max(1, Math.min(3, Math.round(r.path.length / 22))); for (let q = 0; q < trains; q++) { const back = dice() < 0.5, many = 1 + (dice() * 2.6 | 0), id = (dice() * 1000) | 0; let s0 = -1; for (let k = 0; k < many; k++) { const m = add(s, { k, id: id + k, back, way: () => routeCurve(r), goods: (b) => caravanGoods(b ? r.b : r.a, b ? r.a : r.b) }); if (!m) return; if (s0 < 0) s0 = ((q + dice()) / trains) * m.w.L; m.route = r; m.s = Math.max(0.01, s0); if (fromTown) { m.s = 0.01; m.wait = last + q * 9000 + k * 1700; /* (by the play clock: by the other one a whole train came out at once at 8x, and after a pause none for minutes) */ } s0 -= Wagons.length(m.cargo) + 0.14; } }
      });
    }
    for (const v of state.villages || []) {
      if (v.ruin > 0.5 || !v.track || !v.path || !near(v.x - 9, v.y - 9, v.x + 9, v.y + 9) && !sources.has(v)) continue; const cargo = v.kind === 'mine' && v.res === 6 ? 'gold' : VILLAGE_CARGO[v.kind], done = v.track.laid >= v.track.path.length && roadOpen(v.track) && !v.path.some(t => deckShut().has(t)), S = found(v, v.x, v.y, v.city.x, v.city.y, () => {});
      if (done && v.path.length > 3 && !S.list.some(m => !m.field)) { const m = add(S, { way: () => (v.path && v.track ? cartWay(v) : null), goods: (b) => (b ? 'empty' : cargo) }); if (m) m.s = dice() * m.w.L; }
      Farm.cartWays(v).slice(0, 4).forEach((w, k) => { if (S.list.some(m => m.field === k + 1) || fords(w)) return; const m = add(S, { field: k + 1, back: false, way: () => Farm.cartWays(v)[k], goods: () => (cargo === 'grain' && k & 1 ? 'hay' : cargo), pace: 0.15 }); if (m) { m.s = dice() * m.w.stop; } });
    }
  }
  // Is there a bridge before him that is not finished (his road got another way, or its bridge is made anew)? He waits on the bank
  const tileAt = (p) => Math.floor(p[1]) * world.size + Math.floor(p[0]);
  function unbuilt(m) { const shut = deckShut(); if (!shut.size || shut.has(tileAt([m.x, m.y]))) return false; for (const d of [0.15, 0.3, 0.45]) if (m.s + d < m.w.L && shut.has(tileAt(place(m.w, m.s + d)))) return true; return false; }
  function step(now) {
    if (now === last) return; const dt = Math.min(0.6, Math.max(0, (now - last) / 1000)) /* after a slow frame they come late, but do not leap */, W = canvas.width / 2 / cam.scale, H = canvas.height / 2 / cam.scale, x0 = cam.x - W, x1 = cam.x + W, y0 = cam.y - H, y1 = cam.y + H, hs = haste(), near = (a, b, c, d) => a < x1 && c > x0 && b < y1 && d > y0, close = cam.scale >= 16; last = now;
    if (forState !== state) { forState = state; sources = new Map(); looked = 0; fresh = []; } rigs = fresh; fresh = []; grid.clear(); for (const r of rigs) { const k = (r.fy | 0) * 512 + (r.fx | 0); const l = grid.get(k); if (l) l.push(r); else grid.set(k, [r]); }
    if (now > (sources.next || 0)) { sources.next = now + 500; look(near); } list = [];
    const look2 = cam.scale >= 6 || !(++skip & 3); if (look2) turns(now, near); // (from far away a wagon is a dot: who lets whom go first is worked out in every fourth frame)
    for (const [key, src] of sources) {
      const live = src.live === looked; if (looked !== src.seen) { src.seen = looked; for (const m of src.list) if (m.x !== undefined) follow(m); } if (!near(src.x0, src.y0, src.x1, src.y1)) { if (!live) sources.delete(key); continue; }
      for (const m of src.list) {
        if (m.wait > now) continue; if (!live && !m.until && m.x !== undefined && !m.field) hurry(m); else if (live) m.last = false;
        if (m.until) { if (now < m.until) continue; m.until = 0; if (!live) { m.dead = true; continue; } if (m.stopped) { m.cargo = m.goods(false); m.load = 1; m.stopped = false; m.v = 0; } else { if (!m.field) m.back = !m.back; if (!newWay(m)) { m.dead = true; continue; } m.out = false; } }
        m.w.off += (m.w.base + (m.meets ? PASS - KEEP : 0) - m.w.off) * Math.min(1, dt * (1.6 + m.v * 2)); const f = place(m.w, m.s + 0.02), g = place(m.w, m.s - 0.02), l = Math.hypot(f[0] - g[0], f[1] - g[1]) || 1; m.hx = (f[0] - g[0]) / l; m.hy = (f[1] - g[1]) / l; m.x = f[0]; m.y = f[1]; if (!m.out) { m.v = 0; m.al = 0; continue; } // (no room for it yet)
        const stop = m.field && m.s < m.w.stop ? m.w.stop : m.w.L, wait = close && m.yield > now || unbuilt(m), want = wait ? 0 : Math.min(m.pace * hs * (m.last ? 1.7 : 1), m.pace * 0.3 + (stop - m.s) * 1.4, m.free * 2.2); m.v += (want - m.v) * Math.min(1, dt * (want < m.v ? 6 : 2.5)); const d = Math.min(m.v * dt, m.free); m.s = Math.min(stop, m.s + d); if (!look2) m.free -= d; m.gone += Math.min(d, dt * LEGS / Math.max(1, playRate()));
        if (m.s >= stop - 0.02) { m.until = now + (stop < m.w.L ? 5000 + dice() * 3000 : 5000 + dice() * 9000) / Math.max(1, hs / 3); m.stopped = stop < m.w.L; if (m.stopped) { m.at = now; m.v = 0; } }
        const ends = Math.min(1, Math.max(0, Math.min(m.s, m.w.L - m.s) - 0.05) * 1.7); m.al = Math.min(ends, m.al + dt * Math.max(0.9, m.v * 1.5));
      }
      if (src.list.some(m => m.dead)) src.list = src.list.filter(m => !m.dead); if (!live && !src.list.length) { sources.delete(key); continue; }
      for (const m of src.list) if (m.out && (!m.until || m.stopped) && m.al > 0 && !(m.wait > now) && near(m.x - 1, m.y - 1, m.x + 1, m.y + 1)) list.push(m);
    }
  }
  // ---- one after the other ----
  // Every wagon looks along its own way (`AHEAD`) and compares it with the ways of the others: points every `STEP` tiles from its end to where it will be.
  // Where the two touch only one can go: who is there first (`first`, it stays so until they are clear of each other). The other one's `free` = how far
  // he can go. Those who come the other way are no hindrance as both move over (`meets`). Who comes out of a town waits until there is room (`out`).
  // The carts inside the towns (townfolk.js) take their turns like the others: `join(o, path, s, v)` every frame (art pixels), `free` and `out` tell how it goes on
  let guests = new Map(), coming = new Map(); const known = new WeakMap();
  const waits = (o, now) => now - o.tail < 1200; // does somebody stand behind this cart?
  function join(o, path, s, v) {
    let g = known.get(o); if (!g) { g = { o, id: o.id, out: false, free: 0, guest: true }; known.set(o, g); } if (g.path !== path) { g.path = path; g.w = measure(path.map(q => [q[0] / TOWN_ART, q[1] / TOWN_ART])); g.w.fixed = true; }
    g.cargo = o.cargo; g.s = s / TOWN_ART; g.v = v / TOWN_ART; coming.set(o, g); return g;
  }
  const guarded = (m) => m.k === 0 && !m.field && m.src.list.length > 1; // the first wagon of a train: a guard walks before it
  const STEP = 0.1, AHEAD = 1.7, WIDE = 0.145, WIDE2 = 0.12, GAP = 0.13; const NONE = new Map(); let firsts = new Map();
  function trackOf(w) { // its middle and side at every step, from one tile before its start on
    if (w.at) return w.at; const n = Math.ceil((w.L + 3.2) / STEP), q = w.at = new Float32Array(n * 4), off = w.off; w.off = 0; for (let k = 0; k < n; k++) { const s = k * STEP - 1, a = place(w, s); w.off = 1; const b = place(w, s); w.off = 0; q[k * 4] = a[0]; q[k * 4 + 1] = a[1]; q[k * 4 + 2] = b[0] - a[0]; q[k * 4 + 3] = b[1] - a[1]; } w.off = off; return q;
  }
  function touch(a, b, ea, eb) { // [first step of a that touches b's body, of b that touches a's body, of a that touches b's way, of b that touches a's way]
    const p = a.w.at, q = b.w.at, R = [1e9, 1e9, 1e9, 1e9]; let opp = false;
    for (let i = a.i0; i <= ea; i++) for (let j = b.i0; j <= eb; j++) {
      const I = i * 4, J = j * 4, dx = p[I] - q[J], dy = p[I + 1] - q[J + 1]; if (dx > 0.32 || dx < -0.32 || dy > 0.32 || dy < -0.32) continue;
      const c = p[I + 2] * q[J + 2] + p[I + 3] * q[J + 3], o = c < -0.4; if (o) opp = true; const u = o && !a.w.fixed ? Math.max(a.w.off, a.w.base + PASS - KEEP) : a.w.off, v = o && !b.w.fixed ? Math.max(b.w.off, b.w.base + PASS - KEEP) : b.w.off, W = !o ? WIDE : a.w.fixed || b.w.fixed ? 0.112 : WIDE2; // (town carts keep to the right by themselves)
      const x = dx + p[I + 2] * u - q[J + 2] * v, y = dy + p[I + 3] * u - q[J + 3] * v; if (x * x + y * y > W * W) continue;
      if (j <= b.i1 && i < R[0]) R[0] = i; if (i <= a.i1 && j < R[1]) R[1] = j; if (i < R[2]) R[2] = i; if (j < R[3]) R[3] = j;
    }
    R.opp = opp; return R;
  }
  function turns(now, near) {
    const all = [], cells = new Map(), key = (x, y) => (y >> 1) * 4096 + (x >> 1);
    const enter = (m) => {
      m.free = 9; m.meets = false; m.by = null; if (m.wait > now || (m.until && !m.stopped) || m.dead) return;
      trackOf(m.w); m.i1 = Math.floor((m.s + 1.06 + (guarded(m) ? 0.2 : 0)) / STEP); m.i0 = Math.max(0, Math.floor((m.s + 1 - Wagons.length(m.cargo)) / STEP)); m.i2 = Math.min(m.i1 + AHEAD / STEP, (m.w.at.length >> 2) - 1); m.px = m.w.at[m.i1 * 4]; m.py = m.w.at[m.i1 * 4 + 1];
      const k = key(m.px, m.py), l = cells.get(k); if (l) l.push(m); else cells.set(k, [m]); all.push(m);
    };
    for (const src of sources.values()) if (near(src.x0, src.y0, src.x1, src.y1)) src.list.forEach(enter);
    guests = coming; coming = new Map(); for (const g of guests.values()) enter(g);
    const old = firsts; firsts = new Map(); let n = 0; for (const m of all) m.n = n++;
    const beside = function* (m) { for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const l = cells.get(((m.py >> 1) + b) * 4096 + (m.px >> 1) + a); if (l) for (const o of l) if (o !== m && Math.hypot(o.px - m.px, o.py - m.py) < 4) yield o; } };
    for (const m of all) if (!m.out) { // it shows itself only where nobody is; the first ones on a road look for a free piece of it
      let room = true; for (const o of beside(m)) if (o.out) { const R = touch(m, o, Math.min(m.i2, m.i1 + 2), Math.min(o.i2, o.i1 + 5)); if (R[2] < 1e9) { room = false; break; } }
      if (room) m.out = true; else if (m.s > 0.6 && !m.guest) { m.s += 0.7; if (m.s > (m.field ? m.w.stop : m.w.L) - 0.7) m.s = 0.01; }
    }
    for (const a of all) if (a.out) for (const b of beside(a)) if (b.out && b.n > a.n) {
      const R = touch(a, b, a.i2, b.i2); if (R.opp) a.meets = b.meets = true; if (R[2] > 1e8) continue;
      const A = R[0] < 1e9, B = R[1] < 1e9; let e = (old.get(a) || NONE).get(b);
      if (!e) { const da = (R[2] - a.i1) / Math.max(0.05, a.v), db = (R[3] - b.i1) / Math.max(0.05, b.v); e = { a: da === db ? a.n < b.n : da < db, t: 0 }; }
      if (A !== B) e.a = B; // one stands in the way of the other: it has to go first
      const lead = e.a ? a : b; if (lead.v < 0.02 && !A && !B) { e.t = e.t || now; if (now - e.t > 1200) { e.a = !e.a; e.t = 0; } } else e.t = 0; // the first one does not get on: the other one then
      const F = e.a ? b : a, G = e.a ? a : b, at = e.a ? R[3] : R[2], free = Math.max(0, at * STEP - 1 - F.s - GAP - (guarded(F) ? 0.2 : 0)); if (!(F.pass > now)) { if (free < F.free) { F.free = free; F.by = G; } if (free < 0.12) (G.guest ? G.o : G).tail = now; }
      let l = firsts.get(a); if (!l) firsts.set(a, l = new Map()); l.set(b, e);
    }
    for (const m of all) { // caught in each other (all of a ring wait): one of them has to squeeze past
      if (!m.by || m.v > 0.02 || m.free > 0.02) { m.shut = 0; continue; } m.shut = m.shut || now; if (now - m.shut < 4000) continue; let o = m.by, k = 0; while (o && o !== m && k++ < 8) o = o.free < 0.02 ? o.by : null; if (o === m) { m.pass = now + 2500; m.shut = 0; Traffic.squeezed++; }
    }
  }
  // ---- giving way ----
  // A wagon tells where it is: front, end, its owner; left/right = how much room its sides need
  const rig = (o, f, b, left = LEFT, right = RIGHT) => { const dx = f[0] - b[0], dy = f[1] - b[1], l = Math.hypot(dx, dy) || 0.01; fresh.push({ o, lead: o.w ? 0.36 + o.v * 0.3 : 0.36, fx: f[0], fy: f[1], bx: b[0], by: b[1], hx: dx / l, hy: dy / l, l, left, right }); };
  function* around(x, y) { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const l = grid.get(((y | 0) + b) * 512 + (x | 0) + a); if (l) yield* l; } }
  // How far somebody at (x, y) steps aside for the wagons there: [dx, dy] in tiles, or null. `keep` remembers the side he took
  // (and 1 as the third when he cannot get clear of them, squeezed between two)
  const hit = (x, y) => { for (const r of around(x, y)) { const dx = x - r.bx, dy = y - r.by, a = dx * r.hx + dy * r.hy, b = Math.abs(-dx * r.hy + dy * r.hx); if (a > 0 && a < r.l && b < 0.08) return true; } return false; };
  function avoid(x, y, keep, side = 0, right = null) {
    const v = aside(x, y, keep, side, right); if (!v || !hit(x + v[0], y + v[1])) return v; // pushed out of the way of one and in front of another: the other side then
    for (const s of [1, -1]) { const w = aside(x, y, null, s, null); if (w && !hit(x + w[0], y + w[1])) { if (keep) keep.side = s; return w; } } v[2] = 1; return v;
  }
  // No room to step aside, between a wall and the wheels: the wagon he has to do with stops for a moment (but not again and again)
  // (`tail`: when somebody last had to stop behind him. Then he does not stop for people, and a cart that is being unloaded moves on: a long row stood there otherwise)
  function giveWay(keep, now) { const o = keep && keep.rig; if (!o || (now - o.tail < 1500 && !(now - o.gave < 2400))) return; if (!(now - o.gave < 9000)) o.gave = now; if (now - o.gave < 2400) o.yield = now + 300; }
  function aside(x, y, keep, side, right) { // (right: where his right hand is, he goes to that side)
    let X = 0, Y = 0, on = false; for (const r of around(x, y)) {
      const dx = x + X - r.bx, dy = y + Y - r.by, a = dx * r.hx + dy * r.hy; if (a < -0.14 || a > r.l + r.lead) continue; const b = -dx * r.hy + dy * r.hx; if (b >= r.right || b <= -r.left) continue;
      let s = side; if (keep) { if (keep.rig !== r.o) { keep.rig = r.o; keep.side = b > (r.right - r.left) / 2 ? 1 : -1; } s = keep.side; } else if (right) s = -right[0] * r.hy + right[1] * r.hx > 0 ? 1 : -1; else if (!s) s = b > 0 ? 1 : -1;
      const w = Math.min(1, (a + 0.14) / 0.12, (r.l + r.lead - a) / 0.26), q = w * w * (3 - 2 * w), d = ((s > 0 ? r.right : -r.left) - b) * q; X -= r.hy * d; Y += r.hx * d; on = true;
    }
    return on ? [X, Y] : null;
  }
  // ---- the distant views: a small picture (LOD 3) or a dot (LOD 2) ----
  function far(lod, now) {
    step(now); const W = canvas.width / 2, H = canvas.height / 2, s = cam.scale, built = builtTiles();
    for (const m of list) {
      const p = place(m.w, m.s - 0.2), x = (p[0] - cam.x) * s + W, y = (p[1] - cam.y) * s + H; if (lod === 2 && (m.field || m.k || m.src.list.length < 1)) continue; if (built.has((p[1] | 0) * world.size + (p[0] | 0))) continue; ctx.globalAlpha = m.al; // (in the streets the roofs hide them)
      if (lod === 2) { ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); ctx.fillStyle = '#e8c884'; ctx.fillRect(x - 0.5, y - 0.5, 2, 1); } else drawFarCart(m.cargo, m.load, Math.atan2(m.hy, m.hx), x, y, m.gone);
    }
    ctx.globalAlpha = 1;
  }
  return { squeezed: 0, step, far, guarded, rig, avoid, giveWay, roadShown, join, waits, place, get list() { return list; }, get rigs() { return rigs; }, get fresh() { return fresh; } };
})();
