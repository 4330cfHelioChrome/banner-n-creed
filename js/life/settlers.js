// ---------- Settlers: how a new town begins (render-only, LOD 2-5) ----------
// The simulation knows where a train of settlers is (`state.treks`, realm.js). Here it is drawn as people, carts and cattle that walk there one after the
// other, and, once they have arrived, as the camp in which they live until the first houses stand: tents round a fire, the carts, people at work.
// The first town of every nation begins with such a camp too, and so do villages, with fewer people and carts.
const Settlers = (() => {
  const { h2 } = Pix3D, A = TOWN_ART, CANVAS = [0xb8a582, 0xa8906a, 0xc4b494], CARTS = [['cover', 0.55], ['timber', 1.45], ['cover', 2.35]], LENGTH = 4.2;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  // ---- nothing is there before those who found it (the owner's wish) ----
  // The drawn ships and trains lag behind the simulation. A place whose people are still on their way in the picture is `held`: `coming(c)` is true and nobody draws
  // it (no camp, name, trodden ground, and no colour of its nation on the new land: `owners`) until they have arrived; its tents go up from that year on (`pitched`)
  const HOLD_MS = 45000, held = new Map(), known = new WeakSet(), pitched = new WeakMap(); let ver = 0, seenState = null, seenCount = -1, mask = null, maskKey = '';
  const thing = (c) => c.village || c, coming = (c) => held.size > 0 && held.has(thing(c));
  function release(c) { held.delete(c); pitched.set(c, state.year); ver++; }
  function watch(now) { // once a frame, before anything is drawn
    if (seenState !== state) { seenState = state; seenCount = -1; if (held.size) ver++; held.clear(); for (const c of state.cities) known.add(c); for (const v of state.villages || []) known.add(v); }
    if (lodOf(cam.scale) < 2) trains = []; else step(now); tread(now); // (no trains are drawn on the far map)
    for (const e of trains) { const c = e.t.city; if (c && !known.has(c)) { known.add(c); if (short(e)) { held.set(c, { e, at: now }); ver++; } } }
    if (seenCount !== state.cities.length) {
      seenCount = state.cities.length; for (const c of state.cities) if (!known.has(c)) {
        known.add(c); const sh = c.landed && state.year - c.born < 40 && state.ships.find(s => s.id === c.landed.ship), m = sh && shipMoves.get(sh); if (!m) continue;
        m.land = { x: sh.x, y: sh.y, u: undefined }; held.set(c, { sh, at: now }); ver++;
      }
    }
    for (const [c, h] of [...held]) if (now - h.at > HOLD_MS || (h.e ? !trains.includes(h.e) || !short(h.e) : !state.ships.includes(h.sh) || !shipMoves.get(h.sh).land)) { if (h.sh && shipMoves.get(h.sh)) shipMoves.get(h.sh).land = null; release(c); }
  }
  const short = (e) => e.d < e.t.path.length - 1.6; // its head has not reached the place yet
  function owners() { // whose land each tile is in the picture
    let any = false; for (const c of held.keys()) if (c.landed && c.landed.tiles.length) any = true; if (!any) return state.owner; const key = ver + '|' + state.year; if (mask && maskKey === key) return mask;
    maskKey = key; mask = state.owner.slice(); const N = world.size;
    for (const c of held.keys()) if (c.landed && c.landed.tiles.length) { // the new land with what has been added since; when it touches older land of the nation only the tiles they took
      const o = state.owner[c.y * N + c.x], seen = new Set(c.landed.tiles.filter(i => state.owner[i] === o)), list = [...seen]; let wide = false;
      for (let q = 0; q < list.length && !wide; q++) { const x = list[q] % N, y = (list[q] / N) | 0; for (const [dx, dy] of DIRS) { const X = x + dx, Y = y + dy, j = Y * N + X; if (X < 0 || Y < 0 || X >= N || Y >= N || seen.has(j) || state.owner[j] !== o) continue; seen.add(j); list.push(j); if (list.length > 220) wide = true; } }
      for (const i of wide ? c.landed.tiles : list) if (state.owner[i] === o) mask[i] = -1;
    }
    return mask;
  }
  let trains = [], forState = null, last = -1, seed = 0;
  // Everybody in the train: [how far behind its head, aside, what]
  const crowd = Array.from({ length: 24 }, (_, k) => { const h = h2(k, 1, 301); return [k < 3 ? k * 0.12 : 0.3 + k * 0.155 + h * 0.08, (k & 1 ? 1 : -1) * (0.1 + h2(k, 2, 301) * 0.08), k > 19 ? (k & 1 ? 'cow' : 'goat') : h < 0.36 ? 'woman' : h < 0.54 ? 'child' : 'man']; });

  const few = crowd.slice(0, 9).concat([[1.75, 0.13, 'goat'], [1.9, -0.14, 'cow']]), small = (t) => t.people < 200, folk = (t) => (small(t) ? few : crowd), carts = (t) => (small(t) ? CARTS.slice(0, 1) : CARTS); // people for a village: one cart

  // How many tiles of the way lie in the old town (they are not drawn among its houses)
  function edge(t) { const c = t.from, own = new Set(c.footprint.slice(0, c.size).concat((c.castle && c.castle.region) || [])); let k = 0; for (let i = 0; i < t.path.length - 6; i++) if (own.has(t.path[i])) k = i; return k; }
  function step(now) { // the picture follows the simulation softly; whoever has arrived in it still walks the rest of the way in the picture
    if (now === last && forState === state) return; if (now - last > 1500 && forState === state) trains = trains.filter(e => { e.d = e.t.i; e.v = 0; return !e.t.city; }); /* (nobody has looked for a while) */ const dt = Math.min(0.4, Math.max(0, (now - last) / 1000)); last = now; if (forState !== state) { forState = state; trains = []; }
    const live = new Set(state.treks || []); for (const t of live) if (!trains.some(e => e.t === t)) trains.push({ t, out: edge(t), id: seed = (seed + 37) % 9973, d: t.i > 1.5 ? t.i : 0, v: 0, gone: 0, al: 1 });
    for (const e of trains) if (e.p !== e.t.path) { // a wall was built across their way and they go round by a gate: they go on from where they are drawn
      if (e.p) { const k = Math.floor(e.d), i = e.t.path.indexOf(e.p[k]); e.d = i >= 0 ? i + e.d - k : Math.min(e.t.i, e.t.path.length - 1); e.out = edge(e.t); ways.delete(e.t); } e.p = e.t.path;
    }
    trains = trains.filter(e => {
      const n = e.t.path.length - 1, on = live.has(e.t); if (!on && !e.t.city) { e.al -= dt * 0.8; return e.al > 0; }
      let to = on ? e.t.i : n + LENGTH; if (e.t.road && !e.t.back) for (const d of roadDecks(e.t.road)) if (d.a > e.d + 0.05 && d.a < to + 0.5 && !deckOpen(d)) to = Math.min(to, Math.max(e.d, d.a - 0.3)); // (they wait on the bank until the bridge is finished)
      const want = clamp((to - e.d) * 1.6, -3, 3); e.v += (want - e.v) * Math.min(1, dt * 2.5); e.d += e.v * dt; e.gone += Math.min(Math.abs(e.v), 0.45 / Math.max(1, playRate())) * dt; return on || e.d < n + LENGTH - 0.05;
    });
  }
  // ---- the way they tread ----
  // The painted ground follows the simulation some seconds late (morph.js), and the road once came into being ten tiles behind the people. So the way is drawn live
  // under their feet, up to the head of the train, in the very pixels the ground will show (townground.js `seg`), and only where the ground does not show it yet.
  // `ahead` is the other half: no picture of the road goes farther than the drawn train, which lags behind the simulation at high speed.
  const ways = new Map(), reach = new Map(), KEEP = 40000, WEAR = 0.7; let waysOf = null; // ways: train -> { e, d: trodden up to here, end: when it arrived, bits }; reach: path of a road -> [train, does it run the other way]
  function tread(now) {
    if (waysOf !== state) { waysOf = state; ways.clear(); } reach.clear();
    for (const e of trains) {
      const r = e.t.road; if (!r) continue; let w = ways.get(e.t); if (!w) ways.set(e.t, w = { e, r, d: 0, end: 0, bits: [] }); w.d = Math.max(w.d, Math.min(e.t.path.length - 1, e.d)); if (e.t.back) continue;
      reach.set(r.path, [w, false]); const v = e.t.city; if (v && v.track) reach.set(v.track.path, [w, v.track.path[0] !== r.path[0]]);
    }
    for (const [t, w] of ways) if (!trains.includes(w.e)) { w.end ||= now; if (now - w.end > KEEP || (!t.city && now - w.end > 6000)) ways.delete(t); }
  }
  // Their way has become a road or a track. It may be given up soon after (a wall is built across it): then nothing of it is drawn here any more
  function still(w, k) { if (!w.end) return true; if (w.year !== state.year) { w.year = state.year; w.on = new Set(); const own = new Set(w.r.path); for (const r of roadLines()) if (!r.old && !r.gate) for (const t of r.path) if (own.has(t)) w.on.add(t); } return w.on.has(w.r.path[k]); }
  const ahead = (r, k) => { const q = reach.size && reach.get(r.path); return !!q && (q[1] ? r.path.length - 1 - k : k) > q[0].d; }; // has nobody been there yet in the picture?
  const worn = (w, u) => (w.end ? WEAR : Math.min(WEAR, Math.floor(clamp((w.d - u) / LENGTH + 0.45) * 5 + 0.01) / 5)); // each cart and each foot treads it a little more
  function bit(w, k, v) { // one tile of the way as a picture
    const key = Math.round(v * 10), have = w.bits[k]; if (have && have.key === key) return have; const cv = routeCurve(w.r), n = cv.length - 1, pts = []; for (let i = 0; i <= 4; i++) { const p = routePoint(cv, Math.min(n, k + i / 4)); pts.push([p[0] * A, p[1] * A]); }
    const hw = 5.5, x0 = Math.floor(Math.min(...pts.map(p => p[0])) - 8), y0 = Math.floor(Math.min(...pts.map(p => p[1])) - 8), W = Math.ceil(Math.max(...pts.map(p => p[0])) + 8) - x0, H = Math.ceil(Math.max(...pts.map(p => p[1])) + 8) - y0, c = new Uint32Array(W * H);
    const N = world.size, t0 = w.r.path[0], col = world.tiles[(t0 / N) | 0][t0 % N] === T.DESERT ? 0xcfae72 : 0xb59d6e, al = Math.round((0.35 + v * 0.6) * 255);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const X = x + x0, Y = y + y0; let d = 99, side = 0; for (let i = 0; i < 4; i++) { const [ax, ay] = pts[i], dx = pts[i + 1][0] - ax, dy = pts[i + 1][1] - ay, l2 = dx * dx + dy * dy || 1, qx = X + 0.5 - ax, qy = Y + 0.5 - ay, u = clamp((qx * dx + qy * dy) / l2), q = Math.hypot(qx - dx * u, qy - dy * u); if (q < d && !(k < n - 1 && i === 3 && u === 1) && !(k > 0 && i === 0 && u === 0)) { d = q; side = Math.abs((qx * dy - qy * dx) / Math.sqrt(l2)); } }
      if (d > hw + (h2(X >> 1, Y >> 1, 62) - 0.6) * 2.4 || h2(X >> 1, Y >> 1, 64) * 0.55 + h2(X >> 3, Y >> 3, 65) * 0.45 > v * 1.15 + (Math.abs(side - 11 * 0.27) < 1.3 ? 0.22 : -0.05)) continue; if (TownGround.wetness(X, Y) > 0.5 || TownGround.river(X, Y, 0)) continue;
      const r = h2(X, Y, 61), m = Math.abs(side - 11 * 0.24) < 0.8 ? 0.84 : r < 0.08 ? 0.88 : r > 0.95 ? 1.1 : 1, f = (s) => Math.min(255, ((col >> s) & 255) * m) | 0; c[y * W + x] = (al << 24 | f(0) << 16 | f(8) << 8 | f(16)) >>> 0;
    }
    const pic = document.createElement('canvas'); pic.width = W; pic.height = H; pic.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(c.buffer), W, H), 0, 0); Heal.pixels(pic, c); return w.bits[k] = { key, pic, x: x0, y: y0, W, H };
  }
  const painted = (w, k) => { const N = world.size, t = w.r.path[k]; return TownGround.roadSeen(t % N, (t / N) | 0); }, live = (t, k) => { const w = ways.get(t); return !!w && k >= w.e.out && k <= w.d; };
  function trail(lod) { // drawn under everybody, LOD 2-5
    if (!ways.size) return; const s = cam.scale, ox = canvas.width / 2 - cam.x * s, oy = canvas.height / 2 - cam.y * s, N = world.size, q = s / A; let bakes = 12;
    for (const w of ways.values()) {
      const n = w.r.path.length - 1, end = w.end ? n : w.d, from = Math.max(0, w.e.out);
      if (lod < 5) { // the ground of these levels holds the road up to `routeDrawn`: the rest of it
        const u0 = Math.max(from, routeDrawn.get(w.r) || 0); if (w.end || end - u0 < 0.05) continue; strokeWay(w.r, lod, [[u0, end]], fadeOf(w.r)); continue;
      }
      for (let k = from; k < end; k++) {
        const t = w.r.path[k], x = (t % N + 0.5) * s + ox, y = (((t / N) | 0) + 0.5) * s + oy; if (x < -2 * s || y < -2 * s || x > canvas.width + 2 * s || y > canvas.height + 2 * s || painted(w, k) || !still(w, k)) continue; const v = worn(w, k + 0.5); if (v <= 0) continue;
        if (!w.bits[k] && bakes-- <= 0) continue; const b = bit(w, k, v), X = Math.round(b.x * q + ox), Y = Math.round(b.y * q + oy); let part = Math.min(1, end - k);
        if (part >= 1) ctx.drawImage(b.pic, X, Y, Math.round((b.x + b.W) * q + ox) - X, Math.round((b.y + b.H) * q + oy) - Y);
        else { const a = routePoint(routeCurve(w.r), k), e = routePoint(routeCurve(w.r), end), c = routePoint(routeCurve(w.r), Math.min(n, k + 1)), dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l * s, uy = dy / l * s, ex = e[0] * s + ox, ey = e[1] * s + oy; // (as far as the first of them has come)
          ctx.save(); ctx.beginPath(); ctx.moveTo(ex - uy, ey + ux); ctx.lineTo(ex + uy, ey - ux); ctx.lineTo(ex + uy - ux * 3, ey - ux - uy * 3); ctx.lineTo(ex - uy - ux * 3, ey + ux - uy * 3); ctx.clip(); ctx.drawImage(b.pic, X, Y, Math.round((b.x + b.W) * q + ox) - X, Math.round((b.y + b.H) * q + oy) - Y); ctx.restore(); }
      }
    }
    ctx.globalAlpha = 1;
  }
  // A place u tiles along the way
  const at = (e, u) => routePoint(routeCurve(e.t.road || e.t), clamp(u, 0, e.t.path.length - 1)), near = (e, seen) => { const p = at(e, e.d); return seen(p[0], p[1], LENGTH + 1); };
  const fade = (e, u) => e.al * clamp((u - e.out) * 1.6) * clamp((e.t.path.length - 1.35 - u) * 2.2); // they come out at the edge of the old town and spread out at the new place

  function draw(now, plans, tools) {
    step(now); const { stand, seen, beast } = tools, put = (q, x, y) => stand(q, x, y, 0, false), figure = TownFolk.figure;
    for (const e of trains) {
      if (!near(e, seen)) continue; const sd = e.t.back ? -1 : 1, moving = Math.abs(e.v) > 0.05, legs = e.gone * A / 2.1;
      for (const [cargo, off] of carts(e.t)) {
        const u = e.d - off, al = fade(e, u); if (al <= 0) continue; ctx.globalAlpha = al; const r = Wagons.drive(put, (d) => at(e, u - d * sd), cargo, 1, e.gone, e.id + off * 9 | 0, moving); if (r) heard('cart', r.x, r.y);
      }
      folk(e.t).forEach(([off, side, what], k) => {
        const u = e.d - off, al = fade(e, u); if (al <= 0) return; const a = at(e, u), b = at(e, u + 0.2), c = at(e, u - 0.2), dx = (b[0] - c[0]) * sd, dy = (b[1] - c[1]) * sd, l = Math.hypot(dx, dy) || 1, x = a[0] - dy / l * side, y = a[1] + dx / l * side; if (!seen(x, y, 0.4)) return;
        ctx.globalAlpha = al; const st = moving ? Math.floor(legs + k * 1.7) & 3 : 4, view = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 2) : 0; heard('stepsdirt', x, y);
        if (what === 'cow' || what === 'goat') stand(beast(what, st & 1), x, y, 0, dx > 0);
        else stand(figure((h2(e.id, k, 302) * 160) | 0, view, st, what === 'child' ? '' : ['staff', 'pack', 'sack', 'basket', 'wood'][k % 5], what), x, y, 0, view === 0 && dx < 0);
      });
    }
    ctx.globalAlpha = 1; for (const p of plans) camp(p, now, tools);
  }
  // The camp: it is pitched tent by tent when they arrive and taken down again one by one as the houses are finished
  const UP = 55, DOWN = 190, year = () => state.year;
  const since = (c) => pitched.has(thing(c)) ? pitched.get(thing(c)) : c.fort ? c.camp : c.camp ?? (c.level < 3 && c.born > 0 ? c.born : undefined), first = (c) => (since(c) === 0 ? UP : 0); // (saves from before camps were noted; when the world begins the tents stand already)
  // The tents are struck only when a finished house stands in the picture. By the years alone they were gone before that: at a high speed, or when the first houses had to be
  // done anew, the pictures come to a house later than the simulation. `struck` = the year in which the first one was seen; from then on STRIKE years. (LONGEST: a place that never gets one)
  const STRIKE = 75, LONGEST = 900, struck = new WeakMap(), asked = new WeakMap();
  const housed = (c, shown) => { // is there a finished house? (shown: in the picture as well)
    const p = TownPlan.old(c) || TownPlan.peek(c), far = cam.scale < TOWN_ZOOM, W = Homes.WHOLE, D = Homes.WORN; if (!p) return !shown;
    return p.items.some(i => { if (i.t !== 'house' || i.k > 12 || (shown && !(far ? TownMini.shows(c, i, W, D) : TownGround.shows(i, W, D)))) return false; const s = Homes.stage(c, i) & 15; return s === W || s === D; });
  };
  function leave(c) { // the year in which they begin to strike the tents, or Infinity
    const o = thing(c), y = year(), y0 = since(c); let s = struck.get(o); if (s !== undefined && s <= y) return s; if (y - y0 < UP) return Infinity; if (y - y0 > LONGEST) return y0 + LONGEST - STRIKE;
    const now = performance.now(), q = asked.get(o); if (q !== undefined && now - q < 700) return Infinity; asked.set(o, now); // (looking at all houses in every frame would cost too much)
    if (q === undefined && y - y0 > DOWN && housed(c, false)) s = y0; /* (it has long been there when one looks at it for the first time) */ else if (housed(c, true) || (c.ruins.size && y - y0 > DOWN)) s = Math.max(y, y0 + DOWN - STRIKE); else return Infinity;
    struck.set(o, s); return s;
  }
  const camping = (c) => since(c) !== undefined && c.gone === undefined && year() - since(c) < LONGEST && year() - leave(c) < STRIKE;
  // Where the camp lies: on the square of a town; in a village where there is most room between its houses
  const spots = new WeakMap();
  function site(p) {
    if (p.plaza) return [p.plaza.x / A, p.plaza.y / A]; let s = spots.get(p); if (s) return s; const c = p.c, near = p.items.filter(i => i.k < 3 && (i.t === 'house' || i.t === 'lm')); let bv = -1e9;
    for (let k = 0; k < 49; k++) {
      const x = (c.x + 0.5 + (k % 7 - 3) * 0.25) * A, y = (c.y + 0.5 + (((k / 7) | 0) - 3) * 0.25) * A; if (TownGround.wetness(x, y) > 0.3 || TownGround.river(x, y, 10)) continue;
      let d = 60; for (const i of near) d = Math.min(d, Math.max(Math.abs(i.x - x) - (i.w || 24) / 2, Math.abs(i.y - y) - (i.d || 20) / 2)); const v = d - Math.hypot(x / A - c.x - 0.5, y / A - c.y - 0.5) * 12; if (v > bv) { bv = v; s = [x / A, y / A]; }
    }
    s = s || [c.x + 0.5, c.y + 0.5]; spots.set(p, s); return s;
  }
  function camp(p, now, tools) {
    const c = p.c; if (!tools.seen(c.x + 0.5, c.y + 0.5, 2) || !camping(c) || castleBesieged(state, c)) return; const { stand, beast, tent, smoke, campfire } = tools, y0 = year() - since(c), end = year() - leave(c), [X, Y] = site(p), rural = !!c.village, sd = p.seed, figure = TownFolk.figure;
    const dry = (x, y) => TownGround.wetness(x * A, y * A) < 0.4 && !TownGround.river(x * A, y * A, 4), show = (k, n) => clamp((y0 + first(c) - 4 - k / n * UP * 0.6) / 14) * clamp(((k + 0.4) / n * (STRIKE - 14) + 14 - Math.max(0, end)) / 14);
    const tents = [[-0.3, -0.2, 0], [0.3, -0.22, 1], [-0.36, 0.17, 1], [0.35, 0.2, 0], [0.02, -0.34, 2]].slice(0, rural ? 3 : 5);
    tents.forEach(([dx, dy, v], k) => { const al = show(k, 5); if (al <= 0 || !dry(X + dx, Y + dy)) return; ctx.globalAlpha = Math.min(1, al * 6); stand(tent(CANVAS[(k + sd) % 3 | 0], v, al < 0.33 ? 0 : al < 0.62 ? 1 : al < 0.9 ? 2 : 3), X + dx, Y + dy); }); // (put up piece by piece, and taken down the same way)
    [['cover', -0.62, 0.02], ['timber', 0.62, 0.02]].slice(0, rural ? 1 : 2).forEach(([cargo, dx, dy], k) => { const al = show(k, 2), x = X + dx, y = Y + dy; if (al <= 0 || !dry(x, y)) return; ctx.globalAlpha = al; Wagons.drive((q, a, b) => stand(q, a, b, 0, false), (d) => [x - d * Math.sign(dx) * 0.4, y - d * 0.9], cargo, 1, 0, sd % 97 + k, false); });
    const al = show(0.5, 1); if (al <= 0) { ctx.globalAlpha = 1; return; } ctx.globalAlpha = al; if (dry(X, Y + 0.05)) { campfire(X, Y + 0.05, now, sd); smoke(X, Y + 0.05, 12, (now / 2600) % 1); }
    // people: some sit talking by the fire, the others fetch and carry between the carts and the edge of the camp
    for (let k = 0; k < (rural ? 6 : 9); k++) {
      const h = h2(sd, k, 303), look = (h * 160) | 0, sort = h < 0.35 ? 'woman' : h < 0.5 ? 'child' : 'man'; if (k < 3) { const a = k * 2.1 + h; ctx.globalAlpha = al; stand(figure(look, a % 6.28 > 3.14 ? 1 : 2, 4, '', sort), X + Math.cos(a) * 0.2, Y + 0.05 + Math.sin(a) * 0.16); continue; }
      const T = 5200 + h * 3800, w = now / T + h * 9, q = Math.floor(w), f = clamp((w - q) * 1.7), spot = (m) => (m & 1 ? [X + (k & 1 ? 0.5 : -0.5), Y + 0.02 + h2(k, m, 304) * 0.1] : [X + (h2(k, m, 305) - 0.5) * 1.5, Y + (h2(k, m, 306) < 0.5 ? -0.42 : 0.4) + h2(k, m, 307) * 0.12]), a = spot(q), b = spot(q + 1), x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, go = f < 1; if (!dry(x, y)) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], view = go && Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 2) : 0, work = !go && !(q & 1) && sort === 'man'; if (work) heard('build', x, y);
      ctx.globalAlpha = al; stand(figure(look, view, go ? Math.floor(f * Math.hypot(dx, dy) * A / 2.1) & 3 : work ? (Math.floor(now / 330 + k) & 1 ? 5 : 6) : 4, go && q & 1 && sort !== 'child' ? ['wood', 'sack', 'basket'][k % 3] : '', sort), x, y, 0, view === 0 && dx < 0);
    }
    if (dry(X + 0.5, Y + 0.32)) stand(beast('cow', 0), X + 0.52, Y + 0.33, 0, sd & 1 === 1); ctx.globalAlpha = 1;
  }
  // The distant views: carts (LOD 3) or dots (LOD 2)
  function far(lod, now) {
    step(now); const s = cam.scale, W = canvas.width / 2, H = canvas.height / 2;
    for (const c of TownPlan.towns()) { // the camps: a few tents
      if (!camping(c)) continue; const y0 = year() - since(c) + first(c), al = clamp((y0 - 6) / 10) * clamp((STRIKE - Math.max(0, year() - leave(c))) / 30), x = (c.x + 0.5 - cam.x) * s + W, y = (c.y + 0.5 - cam.y) * s + H; if (al <= 0 || x < -20 || y < -20 || x > W * 2 + 20 || y > H * 2 + 20) continue;
      ctx.globalAlpha = al; const d = Math.max(2, Math.round(s * 0.3)); [[-1.3, -0.9], [0.6, -1.1], [-0.4, 0.5]].forEach(([a, b], k) => { const X = Math.round(x + a * d), Y = Math.round(y + b * d); ctx.fillStyle = '#4a3826'; ctx.beginPath(); ctx.moveTo(X - 1, Y + d); ctx.lineTo(X + d / 2, Y - 1); ctx.lineTo(X + d + 1, Y + d); ctx.fill(); ctx.fillStyle = ['#d8c49c', '#c4a878', '#e2d2ac'][k]; ctx.beginPath(); ctx.moveTo(X, Y + d); ctx.lineTo(X + d / 2, Y); ctx.lineTo(X + d, Y + d); ctx.fill(); });
    }
    for (const e of trains) for (const [cargo, off] of carts(e.t)) {
      const u = e.d - off, al = fade(e, u); if (al <= 0) continue; const p = at(e, u), q = at(e, u + 0.3 * (e.t.back ? -1 : 1)), x = (p[0] - cam.x) * s + W, y = (p[1] - cam.y) * s + H; if (x < -20 || y < -20 || x > W * 2 + 20 || y > H * 2 + 20) continue; ctx.globalAlpha = al;
      if (lod === 2) { ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); ctx.fillStyle = '#f4ead0'; ctx.fillRect(x - 0.5, y - 0.5, 2, 1); } else drawFarCart(cargo, 1, Math.atan2(q[1] - p[1], q[0] - p[0]), x, y, e.gone);
    }
    ctx.globalAlpha = 1;
  }
  return { draw, far, trail, ahead, live, camping, watch, coming, owners, get version() { return ver; }, get trains() { return trains; } };
})();
