// ---------- TownGround: the ground of the town view (LOD 5), painted in chunks ----------
// The map is painted at TOWN_ART pixels per tile in chunks of CH x CH tiles, each with two pictures: `g` the ground (sea,
// shore, rivers, meadow, fields, paving, streets, shadows) and `o` everything that stands on it (houses, trees, walls;
// painted with Pix3D's depth buffer and outlined). People, animals and armies are drawn between the two, so they walk behind
// roofs and tree tops. Chunks are made a few per frame, nearest to the middle of the screen first; until one is ready the
// coarser ground of LOD 4 shows. A chunk is painted again when something in it changed (its signature). Render-only.
const TownGround = (() => {
  const A = TOWN_ART, CH = 4, S = CH * A, { h2, mul, mix, hex, pack } = Pix3D, B = BAYER4;
  const K = () => fineGround;
  // Land or water at one art pixel: the fine ground (8 px a tile) blended between its pixels, so the coast is smooth
  const wetAt = (X, Y) => { const W = world.size * FINE_K; return X < 0 || Y < 0 || X >= W || Y >= W || fineGround.grp[Y * W + X] === 0 ? 1 : 0; };
  function wetness(x, y) { const fx = x / 8 - 0.5, fy = y / 8 - 0.5, X = Math.floor(fx), Y = Math.floor(fy), u = fx - X, v = fy - Y; return (wetAt(X, Y) * (1 - u) + wetAt(X + 1, Y) * u) * (1 - v) + (wetAt(X, Y + 1) * (1 - u) + wetAt(X + 1, Y + 1) * u) * v; }
  const wet = (x, y) => { ready(); return wetness(x, y) > 0.5; };
  // Rivers in art pixels: discs along the drawn courses, listed per tile. Is (x, y) on the water, or within m pixels of it?
  let rivers = null, riversOf = null;
  function river(x, y, m = 0) {
    if (riversOf !== world) {
      riversOf = world; rivers = new Map(); const N = world.size;
      for (const c of riverCourses()) for (let k = 0; k < c.pts.length - 1; k++) for (let j = 0; j < 20; j++) {
        const f = j / 20, q = routePoint(c.pts, k + f), r = (c.wd[k] + (c.wd[k + 1] - c.wd[k]) * f) / 2 * A, X = q[0] * A, Y = q[1] * A, e = r + 12;
        for (let b = Math.floor((Y - e) / A); b <= (Y + e) / A; b++) for (let a = Math.floor((X - e) / A); a <= (X + e) / A; a++) { const i = b * N + a; let l = rivers.get(i); if (!l) rivers.set(i, l = []); l.push(X, Y, r * 1.1); }
      }
    }
    const l = rivers.get(Math.floor(y / A) * world.size + Math.floor(x / A)); if (!l) return false;
    for (let k = 0; k < l.length; k += 3) { const dx = l[k] - x, dy = l[k + 1] - y, r = l[k + 2] + m; if (dx * dx + dy * dy < r * r) return true; }
    return false;
  }
  function ready() { ensureTerrainCache(); landReady(); if (fineGround.world !== world) ensureFineGround(); fields(); }
  // The fields of noise and the maps of the country round a place, for a new world. A generator, so that the ground can be got ready piece by piece (render.js `buildGround`)
  function* prepare() {
    if (gen.world === world) return; const w = world, N = world.size, sd = world.seed | 0; yield; gen.a = noiseGrid(N, 2.3, sd + 41); yield; gen.b = noiseGrid(N, 8, sd + 43); yield; gen.c = noiseGrid(N, 0.9, sd + 47); yield; gen.d = noiseGrid(N, 19, sd + 53); yield; gen.stand = noiseGrid(N * 2, 0.2, sd + 59); yield; gen.grove = noiseGrid(N * 2, 0.5, sd + 61); yield; gen.snow = noiseGrid(N, 0.07, sd + 67); yield; gen.drift = noiseGrid(N, 0.24, sd + 71); /* (cells per tile: fields some 14 and 4 tiles wide) */ yield; if (w !== world) return; gen.cold = snowline(); yield; if (w !== world) return; climate(); chunks.clear(); gen.world = world;
  }
  function fields() { if (gen.world !== world) { for (const _ of prepare()); } else if (gen.seen !== WoodView.ver) { gen.seen = WoodView.ver; if (world.eco && world.eco.types - gen.types > 40 && performance.now() - gen.climAt > 45000) { climate(); gen.clim = (gen.clim | 0) + 1; } } } // (only when the shared clock moves on, never while a picture is being painted)
  const gen = { world: null }, chunks = new Map();
  // How much soil a mountain has at a place (tiles), 0-1: deep at the foot, thinning out in clumps up to the tree line. Trees grow only
  // where there is SOIL or more (`woodland`), and hardly any do by a desert (`dryness`); next to open meadow the wood begins loosely.
  const SOIL = 0.09, ALP = [0x86925a, 0x7a9450, 0x6b8547].map(c => [c >> 16, (c >> 8) & 255, c & 255]), DUST = [[0xa8, 0x93, 0x70], [0xbd, 0xa0, 0x68]];
  // How far a place (tiles) lies in a town, 0-1, blended between the tiles as the ground of the town view does it (trodden earth from 0.5 on), and where grass has stayed in it
  const townTile = (set, x, y) => { const X = clamp(x, 0, world.size - 1), Y = clamp(y, 0, world.size - 1); return set(Y * world.size + X); };
  function trodden(set, x, y) { fields(); const fx = x - 0.5, fy = y - 0.5, X = Math.floor(fx), Y = Math.floor(fy), u = fx - X, v = fy - Y; return (townTile(set, X, Y) * (1 - u) + townTile(set, X + 1, Y) * u) * (1 - v) + (townTile(set, X, Y + 1) * (1 - u) + townTile(set, X + 1, Y + 1) * u) * v + (gridNoise(gen.b, x, y) - 0.5) * 0.45; }
  const grassy = (x, y) => gridNoise(gen.a, x, y) + gridNoise(gen.b, x, y) * 0.5 > 0.86;
  function soilAt(x, y) { fields(); const hg = (landHeight(x, y) - mtnLo) / (mtnHi - mtnLo), up = clamp((hg + (gridNoise(gen.a, x, y) - 0.5) * 0.35) / 0.62); return 0.62 * (1 - up) ** 1.6 * (0.35 + gridNoise(gen.grove, x + 33, y + 11) * 1.3); }
  // 0 = green country around, 1 = desert around; changes slowly over the tiles where the two meet
  function dryness(x, y) { fields(); const hot = smooth(clim.hot, x, y); return hot > 11 ? 0 : clamp(0.5 + (smooth(clim.mild, x, y) - hot + (gridNoise(gen.b, x, y) - 0.5) * 2) / 5) * clamp((11 - hot) / 4); }
  // Snow is not all wood: wide open snowfields lie between the woods of the cold lands (0 = bare snow, 1 = wood), with loose edges
  const cold = (x, y) => gridNoise(gen.snow, x, y) + (gridNoise(gen.drift, x, y) - 0.5) * 0.35 + (gridNoise(gen.a, x, y) - 0.5) * 0.12;
  function taiga(x, y) { fields(); const v = clamp((cold(x, y) - gen.cold[0]) / gen.cold[1]); if (!world.firs) return v; const b = clamp(smooth(world.firs, x, y) * 1.3, -1, 1); return b < 0 ? v * (1 + b) : v + (1 - v) * b; } // (a drawn map says where the snow is bare and where it is wooded)
  function snowline() { const L = [], N = world.size; for (let y = 0; y < N; y++) for (let x = (y & 1); x < N; x += 2) if (world.tiles[y][x] === T.SNOW && !(world.firs && Math.abs(world.firs[y * N + x]) > 0.5)) L.push(cold(x + 0.5, y + 0.5)); L.sort((a, b) => a - b); if (!L.length) return [0.5, 0.15]; const at = (q) => L[Math.floor(q * (L.length - 1))]; return [at(0.45), Math.max(0.02, at(0.7) - at(0.45))]; } // on every map about half of the snow is open, a third is wood
  const woodland = (x, y, snow) => soilAt(x, y) * (snow ? 0.48 * taiga(x, y) : (1 - dryness(x, y)) ** 1.5 * (0.25 + 0.75 * Math.max(clamp((smooth(clim.low, x, y) - 0.4) / 2.2), 1 - clamp(smooth(clim.wood, x, y) / 2.5))));
  // How strongly a mountain's slopes are lit: at its edge like the land beside it, full after 3 tiles, so no dark rim runs along the foot
  const flank = (x, y) => { fields(); return 0.4 + 0.6 * clamp((smooth(clim.low, x, y) - 0.5) / 2.8); };
  // The ground of a mountain: the country around it (its colour, whatever it is) runs up the foot and fades into alpine grass, or into
  // dry scree by a desert, and that into bare rock. Leaves the colour in FOOT and returns its share (0 = bare rock). fray: 0-1, breaks up the steps
  const FOOT = [0, 0, 0], step = (v, fray) => Math.floor(clamp(v) * 14 + fray) / 14;
  function footOf(x, y, fray) {
    const v = soilAt(x, y), dry = dryness(x, y), low = 1 - clamp((landHeight(x, y) - mtnLo) / (mtnHi - mtnLo) / 0.55), e = step((1.9 - smooth(clim.low, x, y) + (gridNoise(gen.a, x, y) - 0.5) * 0.9) / 1.5, fray), g = step(Math.max((v - 0.02) / 0.2, low * (0.5 + dry * 0.4)), fray), k = 1 - (1 - e) * (1 - g); if (k <= 0) return 0;
    const t = clamp((v - 0.1) / 0.3) * 1.999, i = t | 0, u = t - i, w = g * (1 - e) / k;
    for (let c = 0; c < 3; c++) { const green = ALP[i][c] * (1 - u) + ALP[i + 1][c] * u, dust = DUST[0][c] + (DUST[1][c] - DUST[0][c]) * t / 2; FOOT[c] = smooth(clim.rgb[c], x, y) * e / k + (green + (dust - green) * dry) * w; }
    return k;
  }
  const OB = S + 4; let OH = null; // what stands on the ground is painted two pixels wider on every side: its outline needs to know what is next to it, or things that touch the edge of a chunk look cut off
  let G = null, O = null, OZ = null, OW = null, shp = null; // buffers of the chunk being painted

  // which town plans reach into this rectangle (art pixels)?
  const reaches = new WeakMap(); // how far a town goes from its middle (tiles), with its port, walls and suburbs
  function reachOf(c) { if (c.village) return 5; const n = c.footprint.length, k = n + (c.castle ? 1e4 : 0) + c.x * 7 + c.y, h = reaches.get(c); if (h && h.k === k) return h.r; let m = 0; for (const t of c.footprint) m = Math.max(m, Math.abs(t % world.size - c.x), Math.abs(((t / world.size) | 0) - c.y)); const r = m + (c.castle ? 10 : c.dock || c.lakeDock ? 7 : 3); reaches.set(c, { k, r }); return r; }
  function townsNear(x0, y0, x1, y1) { const N = world.size; return TownPlan.all().filter(c => { const r = reachOf(c) * A; return (c.gone !== undefined || state.owner[c.y * N + c.x] >= 0) && !(c.x * A + r < x0 || c.x * A - r > x1 || c.y * A + r < y0 || c.y * A - r > y1); }); }
  function plansIn(x0, y0, x1, y1, look = TownPlan.peek) { // the plans as they are
    const out = [];
    for (const c of townsNear(x0, y0, x1, y1)) {
      const p = look(c); if (!p) continue; if (p.box[0] > x1 + 90 || p.box[2] < x0 - 90 || p.box[1] > y1 + 90 || p.box[3] < y0 - 90) { if (!c.castle && !p.harbor) continue; }
      out.push(p);
    }
    return out;
  }
  const parts = new WeakMap();
  function planPart(p, cx, cy) { // a number for what of this town stands in the chunk right now, so growth elsewhere repaints nothing here
    let g = parts.get(p); if (!g) {
      parts.set(p, g = new Map());
      const put = (x, y, m, need, id, e, it) => { for (let Y = Math.floor((y - m) / S); Y <= (y + m) / S; Y++) for (let X = Math.floor((x - m) / S); X <= (x + m) / S; X++) { const k = Y * 1024 + X; if (!g.has(k)) g.set(k, []); g.get(k).push([need, id, e, it]); } };
      for (const i of p.items) put(i.x, i.y - TownPlan.tall(i) / 2, i.big + TownPlan.tall(i) / 2 + 4, i.sub ? 1000 + i.sub : Math.max(i.k + 1, i.k > 0 && i.min ? i.min : 0), (i.x * 31 + i.y * 1009 + i.w * 7) | 0, -1, i);
      for (const s of p.streets) put((s.pts[0][0] + s.pts[8][0]) / 2, (s.pts[0][1] + s.pts[8][1]) / 2, s.len / 2 + 12, s.k + 1, (s.pts[4][0] * 31 + s.pts[4][1] * 1009) | 0, s.e * 3, s);
      for (const l of p.lanes) put(l.pts[4][0], l.pts[4][1], l.len / 2 + 12, l.sub === undefined ? l.k + 1 : 1000 + l.sub, (l.pts[4][0] * 31 + l.pts[4][1] * 1009) | 0, -2, l);
      if (p.harbor) { // the whole port: piers, quay, what stands on them, and the breakwater
        const h = p.harbor, one = (x, y, m, q) => put(x, y, m, q.min, (x * 31 + y * 1009) | 0, -3, q); TownHarbor.pieces(h); for (const q of h.piers) one(q.x, q.y, q.l + 46, q); for (const q of h.quay) one(q.x, q.y, 66, q); for (const q of h.decor) one(q.x, q.y, 34, q); for (const q of h.slips) one(q.x + Math.cos(q.a) * q.l / 2, q.y + Math.sin(q.a) * q.l / 2, 75, q); if (h.mole) for (const q of h.mole.parts) one(q.x, q.y, 70, q);
      }
    }
    let h = 1; const l = g.get(cy * 1024 + cx); if (l) for (const [, id, e, it] of l) { const v = e === -3 ? TownHarbor.grown(p.c, it) * 16 : e === -1 ? TownPlan.stage(p.c, it) : e === -2 ? TownPlan.laneSeen(p.c, it) * 20 : Homes.street(p.c, it.k, it.pts[4][0], it.pts[4][1], laneLaid(p.c, e) > 0.05) * 20; if (v) h = Math.imul(h ^ id + v * 7919, 16777619) | 0; }
    return h;
  }
  const outdated = (cx, cy) => Homes.now(() => signature(cx, cy)); // the signature a picture would have if it were painted now with all clocks right
  function signature(cx, cy) { // changes whenever the picture of the chunk would
    const N = world.size, x0 = cx * CH, y0 = cy * CH; let h = 7;
    const add = (v) => { h = Math.imul(h ^ v, 16777619) + 13 | 0; };
    add(gen.clim | 0); // a tree outside may reach in, and what it is depends on the tiles round it: so three tiles are looked at on every side
    for (let y = y0 - 3; y <= y0 + CH + 3; y++) for (let x = x0 - 3; x <= x0 + CH + 3; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue; const i = y * N + x;
      add(WoodView.sig(i)); const hm = Homes.tile(i); if (hm) add(i * 3 + hm.town * 272 + hm.wild * 16); const rm = roadMark(i); if (rm) add(i * 3 ^ rm);
    }
    for (const p of plansIn(x0 * A, y0 * A, (x0 + CH) * A, (y0 + CH) * A)) {
      const c = p.c; add(planPart(p, cx, cy)); if (Homes.goneOf(c) !== undefined) add(trod(p) * 20 + 7 | 0); add((Homes.sizeOf(c) > 34) * 2 + (Homes.sizeOf(c) > 9) * 1024 + TownPlan.grade(p) * 4 + (c.castle ? TownPlan.grade(p, 8) * 16 : 0)); { let gs = 0; for (const s of p.streets) { const [sx, sy] = s.pts[4]; if (sx > (x0 - 1.5) * A && sy > (y0 - 1.5) * A && sx < (x0 + CH + 1.5) * A && sy < (y0 + CH + 1.5) * A) gs += TownPlan.grade(p, s.k, s.main) * (s.e % 97 + 1); } add(gs); } // (what its streets are made of)
      const o = state.nations[state.owner[c.y * N + c.x]]; add(o ? o.id + (parseInt(o.color.slice(1), 16) || o.color.charCodeAt(2)) * 32 : 0);
      if (c.castle) for (const s of c.castle.segs) if (s.x >= x0 - 1 && s.y >= y0 - 1 && s.x <= x0 + CH && s.y <= y0 + CH + 1) { const g = TownCastle.left(c, s); add(g.i * 16 + (g.on ? 1 + (g.hp <= 0 ? 0 : Math.ceil(g.hp / g.max * 4)) : 6 + TownCastle.stage(c, s))); }
    }
    const f = TownPlan.farmland(); for (let y = y0 - 2; y <= y0 + CH + 2; y++) for (let x = x0 - 2; x <= x0 + CH + 2; x++) { const g = f.get(y * N + x); if (g) { add(y * N + x); if (g.m) add(g.w * 32 + 77); } } add(Farm.sig(x0 - 1, y0 - 1, x0 + CH + 1, y0 + CH + 1));
    for (const net of Farm.nets(x0 - 1, y0 - 1, x0 + CH + 1, y0 + CH + 1)) add(net.h); add(Farm.waterSig(x0, y0, x0 + CH, y0 + CH));
    return h;
  }

  // ---- painting ----
  const SEA = [hex('#123a63'), hex('#184873'), hex('#1f5782'), hex('#286892'), hex('#347ba3'), hex('#458fb3'), hex('#62a9c4'), hex('#8cc5d3')];
  const fillShadow = (pts, ox, oy, v = 1) => { // convex shape into the shadow mask
    let y0 = 1e9, y1 = -1e9; for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.max(0, Math.ceil(y0 - oy - 0.5)); y <= Math.min(S - 1, y1 - oy - 0.5); y++) {
      let a = 1e9, b = -1e9; const yc = y + 0.5 + oy;
      for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length]; if ((p[1] <= yc) === (q[1] <= yc)) continue; const x = p[0] + (yc - p[1]) * (q[0] - p[0]) / (q[1] - p[1]); a = Math.min(a, x); b = Math.max(b, x); }
      for (let x = Math.max(0, Math.ceil(a - ox - 0.5)); x <= Math.min(S - 1, b - ox - 0.5); x++) shp[y * S + x] = v;
    }
  };
  function hull(pts) { pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (l) => { const h = []; for (const p of l) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; return half(pts).concat(half(pts.reverse())); }
  function castBox(x, y, a, w, d, h, ox, oy) { const c = Math.cos(a), s = Math.sin(a), sx = h * 0.62, sy = h * 0.2, p = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = x + i * w / 2 * c - j * d / 2 * s, Y = y + i * w / 2 * s + j * d / 2 * c; p.push([X, Y], [X + sx, Y + sy]); } fillShadow(hull(p), ox, oy); }

  function* chunkJob(cx, cy, j) { // first the plans of the towns that reach in, then the picture. Nothing else is waited for: when the lanes of the
    // fields or a newer plan are ready the signature changes and the chunk is painted again
    for (const c of townsNear(cx * S - 60, cy * S - 60, cx * S + S + 60, cy * S + S + 60)) { yield* TownPlan.need(c); Homes.wind(c, true); }
    j.sig = signature(cx, cy); yield* paint(cx, cy, j.pic);
  }
  function* paint(cx, cy, ch) { // a chunk piece by piece: every `yield` is a place where the frame may end (update)
    const N = world.size, ox = cx * S, oy = cy * S, ctw = cx * CH, cth = cy * CH, sd = world.seed | 0;
    if (!G) { G = new Uint32Array(S * S); O = new Uint32Array(OB * OB); OZ = new Float32Array(OB * OB); OW = new Uint32Array(OB * OB); shp = new Uint8Array(S * S); }
    O.fill(0); OZ.fill(-1e9); OW.fill(0); shp.fill(0);
    const plans = plansIn(ox - 60, oy - 60, ox + S + 60, oy + S + 60), farms = TownPlan.farmland();
    // tile facts, with a border of two tiles
    const D = CH + 4, kind = new Uint8Array(D * D), town = new Float32Array(D * D), farm = new Array(D * D).fill(null), hgt = new Float32Array(D * D);
    const townSet = new Map(); for (const p of plans) for (let k = 0, n = Homes.sizeOf(p.c); k < n && k < p.c.footprint.length; k++) townSet.set(p.c.footprint[k], p); const yardOf = new Map(plans.filter(p => p.c.fort && p.c.castle).map(p => [p, trod(p)])), yards = [...yardOf.keys()].filter(p => yardOf.get(p) > 0), yardAt = (x, y) => yards.find(p => { const a = ((x - p.ox) / 2) | 0, b = ((y - p.oy) / 2) | 0; return x >= p.ox && y >= p.oy && a < p.gw && b < p.gh && p.occ[b * p.gw + a] < 5; }); // the yard of a small castle: trodden from wall to wall
    let anyWet = false, anyLand = false, anyTown = false, anyFarm = false, anyMtn = false;
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
      const X = clamp(ctw + x - 2, 0, N - 1), Y = clamp(cth + y - 2, 0, N - 1), i = Y * N + X, t = WoodView.landAt(i), q = y * D + x;
      kind[q] = t; hgt[q] = world.height[i]; if (t <= T.SHALLOW) anyWet = true; else anyLand = true; if (t === T.MOUNTAIN || t === T.SNOW) anyMtn = true;
      if (townSet.has(i)) { const v = Homes.tile(i); town[q] = v ? v.town : Homes.goneOf(townSet.get(i).c) === undefined ? 1 : 0; if (town[q]) anyTown = true; } const f = farms.get(i); if (f) farm[q] = f;
    }
    for (let y = 1; y < D - 1; y++) for (let x = 1; x < D - 1; x++) { const q = y * D + x; if (farm[q] || !anyLand) continue; for (const o of [1, -1, D, -D, D + 1, D - 1, 1 - D, -1 - D]) if (farm[q + o]) { Farm.fresh(); farm[q] = Farm.near(clamp(ctw + x - 2, 0, N - 1), clamp(cth + y - 2, 0, N - 1)); break; } }
    for (const f of farm) if (f) { anyFarm = true; Farm.fresh(); break; }
    const lerp4 = (f, x, y) => { const fx = (x - ox) / A + 1.5, fy = (y - oy) / A + 1.5, X = fx | 0, Y = fy | 0, u = fx - X, v = fy - Y, q = Y * D + X; return (f(q) * (1 - u) + f(q + 1) * u) * (1 - v) + (f(q + D) * (1 - u) + f(q + D + 1) * u) * v; };
    // smooth fields on a grid of 8 px, blended in between
    const L = 8, LW = S / L + 1, F = 7, fld = new Float32Array(LW * LW * F);
    const inN = (v) => clamp(v, 0, N * A - 1);
    for (let j = 0; j < LW; j++) for (let i = 0; i < LW; i++) {
      const x = inN(ox + i * L), y = inN(oy + j * L), o = (j * LW + i) * F, tx = x / A, ty = y / A;
      fld[o] = gridNoise(gen.a, tx, ty); fld[o + 1] = gridNoise(gen.b, tx, ty);
      fld[o + 2] = anyWet ? lerp4(q => (kind[q] === T.DEEP ? 0 : kind[q] === T.SHALLOW ? 0.6 : 1), x, y) : 1;
      fld[o + 3] = anyTown ? lerp4(q => town[q], x, y) : 0;
      if (anyMtn) { fld[o + 5] = mountainLight(tx, ty); fld[o + 6] = clamp((landHeight(tx, ty) - mtnLo) / (mtnHi - mtnLo)); } // the big shape of the mountains, the same as in the distant views
    }
    // rivers of the chunk: distance to the middle as a share of the width (0 = middle, 1 = bank)
    let riv = null, mouth = null;
    for (const c of riverCourses()) for (let k = 0; k < c.pts.length - 1; k++) {
      const p = c.pts[k], px = p[0] * A, py = p[1] * A; if (px < ox - 110 || py < oy - 110 || px > ox + S + 110 || py > oy + S + 110) continue;
      if (!riv) riv = new Float32Array(S * S).fill(9);
      for (let j = 0; j < 20; j++) {
        const f = j / 20, q = routePoint(c.pts, k + f), rad = (c.wd[k] + (c.wd[k + 1] - c.wd[k]) * f) / 2 * A, X = q[0] * A - ox, Y = q[1] * A - oy, e = rad + 5;
        for (let y = Math.max(0, Math.floor(Y - e)); y <= Math.min(S - 1, Y + e); y++) for (let x = Math.max(0, Math.floor(X - e)); x <= Math.min(S - 1, X + e); x++) { const d = Math.hypot(x + 0.5 - X, y + 0.5 - Y) / rad; if (d < riv[y * S + x]) riv[y * S + x] = d; }
      }
    }
    // the mouths of the rivers: how salty the water is (-1 = no mouth near), and there the river's water also out in the sea
    let salt = null, calm = null; eachMouth((x, y, r, v, c) => {
      const X = x * A - ox, Y = y * A - oy, rad = r * A, e = rad * 1.75; if (X < -e || Y < -e || X > S + e || Y > S + e) return; if (!salt) { salt = new Float32Array(S * S).fill(-1); mouth = new Float32Array(S * S).fill(9); calm = new Uint8Array(S * S); }
      for (let y = Math.max(0, Math.floor(Y - e)); y <= Math.min(S - 1, Y + e); y++) for (let x = Math.max(0, Math.floor(X - e)); x <= Math.min(S - 1, X + e); x++) { const p = y * S + x, d = Math.hypot(x + 0.5 - X, y + 0.5 - Y) / rad; if (d < mouth[p]) { mouth[p] = d; salt[p] = v; if (c.pond) calm[p] = 2; } }
    }); // calm: 1 = no surf there, 2 = a pool (no sandbank)
    // land and water, pixel by pixel
    if (ch.soon) ch.soon.fill(0); else ch.soon = new Uint8Array(S * S); // (when its pixels have their turn, see Morph.floor)
    const land = new Uint8Array(S * S), colorOf = (q) => { const X = clamp(ctw + (q % D) - 2, 0, N - 1), Y = clamp(cth + ((q / D) | 0) - 2, 0, N - 1); return WoodView.colour(Y * N + X); };
    const cc = new Uint32Array(D * D); for (let q = 0; q < D * D; q++) cc[q] = colorOf(q);
    const shade = (c, b) => (0xff000000 | (Math.min(255, ((c >>> 16) & 255) * b) << 16) | (Math.min(255, ((c >>> 8) & 255) * b) << 8) | Math.min(255, (c & 255) * b)) >>> 0;
    const FW = N * FINE_K, fg = fineGround, rock = MTN_SHADE.map(rgbOfColor);
    const row = (y) => {
      const lj = Math.min(LW - 2, (y / L) | 0), v = (y + 0.5) / L - lj, wy = oy + y;
      for (let x = 0; x < S; x++) {
        const li = Math.min(LW - 2, (x / L) | 0), u = (x + 0.5) / L - li, o = (lj * LW + li) * F, o2 = o + LW * F, a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v, p = y * S + x, wx = ox + x;
        const f = (k) => fld[o + k] * a + fld[o + F + k] * b + fld[o2 + k] * c + fld[o2 + F + k] * d, by = (B[(y & 3) * 4 + (x & 3)] + 0.5) / 16, n1 = f(0), n2 = f(1), r = h2(wx, wy, sd);
        let w = 0;
        if (anyWet) w = anyLand ? wetness(wx + 0.5, wy + 0.5) + (n2 - 0.5) * 0.25 : 1;
        const sal = salt && mouth[p] < 1.7 ? salt[p] : -1, md = sal < 0 ? 9 : Math.min(mouth[p], riv ? riv[p] : 9) + (n2 - 0.5) * 0.22;
        if (sal >= 0 && (w > 0.5 || (riv && riv[p] + (n2 - 0.5) * 0.22 < 1))) { // brackish water: the river fades into the sea, with a haze of silt and banks of sand
          if (w > 0.5) w = Math.max(w, md < 1 ? 1 : 0); const k = (1 - sal) * clamp((1.7 - md) / 0.7), out = Math.min(0.99, f(2) * 0.72 + (anyLand && w > 0.5 ? Math.max(0, 1 - (w - 0.5) * 3) * 0.32 : 0) + (n1 - 0.5) * 0.12), dep = out + (Math.max(1.5, 1 + 3.33 * Math.min(1.2, md)) / 7 - out) * k;
          const soft = Math.min(1, sal * 6), q = clamp(Math.floor(dep * 7 + 0.5 + (by - 0.5) * soft), 0, 7), haze = clamp(Math.floor(sal * (1 - sal) * 4 * clamp((1.6 - md) / 0.9) * (0.45 + n1 * 0.7) * 4 + by - 0.3) / 4) * 0.42;
          const bar = w > 0.5 && calm[p] !== 2 ? 1 - Math.abs(sal - 0.7) / 0.17 - Math.abs(md - 0.6) * 0.5 + (n1 - 0.5) * 2.4 + (n2 - 0.5) * 0.5 : 0, col = bar > 0.95 + by * 0.12 ? mix(SEA[6], 0xd8c79a, 0.38) : bar > 0.55 + by * 0.35 ? mix(SEA[5], 0xb8b890, 0.22) : mix(SEA[q], 0x74a08a, haze); // (a broken bar of sand lies before the mouth)
          G[p] = pack(col, 1 + (r < 0.02 ? 0.12 : 0)); if (w <= 0.5) land[p] = 2; else calm[p] = md < 1.12 + n2 * 0.2 && k > 0.12 ? 1 : 0; continue;
        }
        if (w > 0.5) { // sea and lakes: bands of depth
          const dep = Math.min(0.99, f(2) * 0.72 + (anyLand ? Math.max(0, 1 - (w - 0.5) * 3) * 0.32 : 0) + (n1 - 0.5) * 0.12), q = clamp(Math.floor(dep * 7 + by), 0, 7);
          G[p] = pack(SEA[q], 1 + (r < 0.015 ? 0.12 : 0) + (n2 > 0.72 ? 0.05 : 0)); continue;
        }
        land[p] = 1;
        // the tile kind comes from the fine ground, jittered so borders fray
        const jx = clamp(((wx + (h2(wx >> 1, wy >> 1, 5) - 0.5) * 9) / 8) | 0, 0, FW - 1), jy = clamp(((wy + (h2(wx >> 1, wy >> 1, 6) - 0.5) * 9) / 8) | 0, 0, FW - 1), fi = jy * FW + jx, cd = fg.code[fi];
        let tq = (((jy / 8) | 0) + ((cd / 3) | 0) - 1 - cth + 2) * D + ((jx / 8) | 0) + (cd % 3) - 1 - ctw + 2, t = fg.grp[fi];
        if (t === 0) t = T.BEACH; if (tq >= 0 && tq < D * D && kind[tq] > T.SHALLOW && fg.grp[fi] !== 0) t = groundGroup(kind[tq]); // (the land may have changed since, or not yet in these pictures: the border still frays)
        else if (tq < 0 || tq >= D * D || groundGroup(kind[tq]) !== t) { tq = ((y / A | 0) + 2) * D + (x / A | 0) + 2; if (kind[tq] <= T.SHALLOW) t = T.BEACH; }
        let col = t === T.BEACH && kind[tq] !== T.BEACH ? 0xffa1d5e3 : cc[tq], m = 1;
        const lv = Math.floor((n1 * 0.6 + n2 * 0.55) * 5 + by) - 2.6;
        if (t === T.PLAIN || t === T.FOREST) { m = (t === T.PLAIN ? 0.93 : 0.96) + lv * 0.038; const g2 = h2(wx, wy >> 1, 9); if (g2 < 0.07) m *= 1.12; else if (g2 > 0.94) m *= 0.87; if (t === T.FOREST && r < 0.03) col = 0xff3c5c7a; }
        else if (t === T.BEACH || t === T.DESERT) { const rip = Math.sin(wx * 0.32 + wy * 0.85 + n1 * 16); m = 0.98 + lv * 0.02 + (t === T.DESERT ? (rip > 0.72 ? 0.07 : rip < -0.8 ? -0.07 : 0) : 0); if (r < 0.02) m *= 0.86; if (w > 0.3) m *= 0.84; }
        else if (t === T.MOUNTAIN || t === T.SNOW) { // smooth rock or snow: colour by height, light by slope, in small steps
          let r2 = 1; if (t === T.MOUNTAIN) { const c0 = rock[clamp(Math.floor(f(6) * 15.99 + (by - 0.5) * 0.8), 0, 15)]; col = (0xff000000 | c0[2] << 16 | c0[1] << 8 | c0[0]) >>> 0; const k = footOf((wx + 0.5) / A, (wy + 0.5) / A, by); if (k > 0) { const z = (c) => c0[c] + (FOOT[c] - c0[c]) * k; col = (0xff000000 | z(2) << 16 | z(1) << 8 | z(0)) >>> 0; const g2 = h2(wx, wy >> 1, 9), w = 0.11 * k; if (g2 < 0.07) r2 = 1 + w; else if (g2 > 0.94) r2 = 1 - w; } }
          m = r2 + Math.floor((f(5) + (n2 - 0.5) * 3) / 6 + 0.5 + (by - 0.5) * 0.45) * 0.06 + (r < 0.006 ? -0.1 : 0);
        }
        if ((riv && riv[p] < 1.35) || sal > 0) {
          const d = (riv ? riv[p] : 9) + (n2 - 0.5) * 0.22;
          if (d < 1) { const q = d < 0.45 ? 2 : d < 0.75 ? 3 : 4; G[p] = pack(SEA[q], 1.02 + (r < 0.03 ? 0.14 : 0)); land[p] = 2; continue; }
          const flat = sal > 0 ? Math.min(d, md) : 9; if (flat < 1.1 + Math.min(sal * 2, clamp((0.6 - sal) * 5)) * (0.1 + n1 * 0.16) && (sal < 0.55 || d < 1.2)) { col = flat < 1.09 ? 0xff6f98ae : 0xff8db4c6; m = 0.94 + lv * 0.02 + (r < 0.06 ? -0.1 : 0); } // tidal flats: wet sand
          else if (d < 1.22) { col = 0xff5c84a0; m = 0.95 - (d < 1.08 ? 0.15 : 0); }
        }
        const tw = anyTown ? f(3) + (n2 - 0.5) * 0.45 : 0;
        if (anyFarm) { const q = farm[((y / A | 0) + 2) * D + (x / A | 0) + 2], v = q ? Farm.pixel(q, wx, wy, r, n1, false) : 0; if (q && Farm.row) ch.soon[p] = Farm.row; if (v) { G[p] = v === 1 ? Farm.onMeadow(v, shade(col, m)) : v; land[p] = 3; continue; } }
        const yd = yards.length ? yardAt(wx, wy) : null; if (yd && (yardOf.get(yd) === 1 || n2 * 0.7 + r * 0.3 < yardOf.get(yd))) { G[p] = n1 + n2 * 0.5 > 1.08 ? shade(col, m * 0.97) : pack(yd.dirt, 0.94 + lv * 0.025 + (n2 - 0.5) * 0.08 + (r < 0.05 ? -0.1 : r > 0.96 ? 0.08 : 0)); continue; }
        if (tw > 0.5) { // trodden town ground
          const pl = plans.length === 1 ? plans[0] : townSet.get(clamp((wy / A) | 0, 0, N - 1) * N + clamp((wx / A) | 0, 0, N - 1)) || plans[0], g = tw > 0.72 || h2(wx >> 1, wy >> 1, 3) < (tw - 0.5) * 4 ? 1 : 0;
          if (g) { const green = n1 + n2 * 0.5 > 0.86; G[p] = green ? shade(col, m * 0.97) : pack(pl.dirt, 0.94 + lv * 0.025 + (r < 0.05 ? -0.1 : r > 0.96 ? 0.08 : 0)); continue; }
        }
        G[p] = shade(col, m);
      }
    };
    yield; for (let y = 0; y < S; y++) { row(y); if ((y & 15) === 15) yield; }
    const dab = (wx, wy, col, b) => { const x = Math.floor(wx) - ox, y = Math.floor(wy) - oy; if (x >= 0 && y >= 0 && x < S && y < S && land[y * S + x]) G[y * S + x] = pack(col, b); };
    // country roads (`soon`: their pixels do not wait for a moment of their own when the picture changes, or wagons would drive over grass)
    let soon = null; { const l = ch.roads || (ch.roads = new Uint8Array(CH * CH)); for (let y = 0; y < CH; y++) for (let x = 0; x < CH; x++) l[y * CH + x] = cth + y < N && ctw + x < N && roadMark((cth + y) * N + ctw + x) ? 1 : 0; }
    const brook = new Uint8Array(S * S); // the channels of the fields: a road goes over them on planks. The bridges over the rivers are not in this picture (bridges.js), only the footbridges of field tracks
    // Earth roads that meet are one piece of trodden ground: `earth` gathers them all, then come all edges, then all surfaces, and where two lie over each other there
    // are no ruts (`over` = whose a pixel is). Painted one after the other, each drew its dark edge right across those that were there before
    const earth = [], over = new Uint8Array(S * S); let mine = 0; const dirt = (...a) => { earth.push([a, soon]); };
    const seg = (pts, w, col, stone, wear = 1, old = false, first = 0, last = 1) => { // a strip of road along a curve (art pixels): edge, surface, ruts or stones (stone = TownPlan.grade). Only earth has a darker edge: stones end where they end
      for (let pass = first; pass <= last; pass++) for (let k = 0; k < pts.length - 1; k++) {
        const [ax, ay] = pts[k], [bx, by] = pts[k + 1], hw = w / 2 + (pass ? 0 : 1.4), x0 = Math.max(0, Math.floor(Math.min(ax, bx) - hw - ox)), x1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx) + hw - ox)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - hw - oy)), y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by) + hw - oy));
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, l = Math.sqrt(l2);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const p = y * S + x; if (!land[p]) continue; if (soon) soon[p] = 1; const qx = x + ox + 0.5 - ax, qy = y + oy + 0.5 - ay, u = clamp((qx * dx + qy * dy) / l2), d = Math.hypot(qx - dx * u, qy - dy * u), sdv = (qx * dy - qy * dx) / l;
          const X = x + ox, Y = y + oy, r = h2(X, Y, 61); if (stone && !pass && land[p] !== 2) continue;
          if (d > hw + (stone ? (land[p] === 2 ? 0 : h2((X + (Math.floor(Y / 3) & 1) * 2) >> 2, Math.floor(Y / 3), 66) * 2.6 - 1.6) : (h2(X >> 1, Y >> 1, 62) - 0.6) * 2.4)) continue;
          const deck = land[p] === 2; if (deck && (wear < DECK_KEEP || (w > 5 && !brook[p]))) continue; if (old && !deck && land[p] !== 1) continue; let b = 1; // (planks: all of them or none) // an old road: grass comes up between the ruts first, then in patches, and what is left turns pale
          if (wear < 1 && !deck) { if (h2(X >> 1, Y >> 1, 64) * 0.55 + h2(X >> 3, Y >> 3, 65) * 0.45 > wear * 1.15 + (Math.abs(Math.abs(sdv) - w * 0.27) < 1.3 ? 0.22 : -0.05) || (!pass && wear < 0.75)) continue; b = 0.35 + wear * 0.6; }
          if (!pass) { G[p] = land[p] === 2 ? pack(0x4a3524, 1) : pack(col, 0.76); continue; }
          if (land[p] === 2) { G[p] = pack(0x8d6a44, (Math.floor((qx * dx + qy * dy) / l) % 3 === 0 ? 0.75 : 1)); continue; }
          if (stone === 1) { G[p] = pack(col, (r < 0.12 ? 1.13 : r > 0.9 ? 0.84 : 0.97 + h2(X >> 1, Y >> 1, 63) * 0.06) * (Math.abs(Math.abs(sdv) - w * 0.24) < 0.8 ? 0.94 : 1)); }
          else if (stone === 2) { const row = Math.floor(Y / 3), sh = Math.floor(h2(row, 5, 67) * 5), cxx = Math.floor((X + sh) / 5), g = h2(cxx, row, 63), gap = Y % 3 === 0 || (X + sh) % 5 === 0; G[p] = pack(col, g < 0.12 ? 0.86 : gap ? 0.84 : 0.9 + g * 0.2); }
          else if (stone) { const row = Math.floor(Y / 3), cxx = Math.floor((X + (row & 1) * 2) / 4), g = h2(cxx, row, 63); G[p] = pack(col, Y % 3 === 0 || (X + (row & 1) * 2) % 4 === 0 ? 0.8 : 0.94 + g * 0.16); }
          else { const two = over[p] && over[p] !== mine, v = pack(col, !two && Math.abs(Math.abs(sdv) - w * 0.24) < 0.8 ? 0.84 : r < 0.08 ? 0.88 : r > 0.95 ? 1.1 : 1); G[p] = two ? blend(pack(col, r < 0.08 ? 0.9 : r > 0.95 ? 1.08 : 0.98), G[p], over[p] === 255 ? 0.5 : 0.25) : b < 1 ? blend(G[p], v, b) : v; over[p] = b < 0.7 ? over[p] : two ? 255 : mine; }
        }
      }
    };
    const blend = (a, c, k) => { const q = (z) => ((a >>> z) & 255) + (((c >>> z) & 255) - ((a >>> z) & 255)) * k; return (0xff000000 | q(16) << 16 | q(8) << 8 | q(0)) >>> 0; };
    // The water of the fields: canals, channels and ponds are laid into one bed (`W` = distance to the water, `B` = to the edge of the bed, both < 0 inside),
    // so where they meet no bank lies between them. The lower the water (`lv` 0-4), the narrower it is; an empty bed shows dry, cracked earth.
    const waterways = (list) => {
      const W = new Float32Array(S * S).fill(99), B = new Float32Array(S * S).fill(99), low = new Uint8Array(S * S), worn = new Float32Array(S * S), sea = new Float32Array(S * S), share = [0, 0.42, 0.68, 0.86, 1];
      const lay = (o, ax, ay, bx, by, ra, rb, t) => { // a piece of a channel from a to b, or a round pond (a = b); t = how near the river it joins (0-1)
        const e = Math.max(ra, rb) + 4, X0 = Math.max(0, Math.floor(Math.min(ax, bx) - e - ox)), X1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx) + e - ox)), Y0 = Math.max(0, Math.floor(Math.min(ay, by) - e - oy)), Y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by) + e - oy)), dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, z = share[o.lv];
        for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
          const X = x + ox + 0.5, Y = y + oy + 0.5, u = clamp(((X - ax) * dx + (Y - ay) * dy) / l2), d = Math.hypot(X - ax - dx * u, Y - ay - dy * u), r = ra + (rb - ra) * u, p = y * S + x; if (d > r + 4) continue;
          if (d - r < B[p]) { B[p] = d - r; low[p] = Math.max(o.lv, B[p] < 0 ? 0 : low[p]); worn[p] = o.wear; } if (o.lv && o.wear > 0.6 && d - r * z < W[p]) W[p] = d - r * z; if (t > sea[p]) sea[p] = t;
        }
      };
      for (const o of list) {
        if (o.pond) { for (const [a, b, r] of o.pond) { lay(o, a, b, a, b, r, r, 0); way.push([a, b]); for (let q = 0; q < 8; q++) way.push([a + Math.cos(q * 0.785) * r * 0.8, b + Math.sin(q * 0.785) * r * 0.8]); } continue; }
        let run = 0; const m = o.mouth ?? -1, n = o.pts.length, rad = [], near = []; for (let k = 0; k < n; k++) { if (m >= 0 && k > m) run += Math.hypot(o.pts[k][0] - o.pts[k - 1][0], o.pts[k][1] - o.pts[k - 1][1]); const t = m < 0 ? 0 : clamp(1 - run / 34); near.push(t); rad.push(2.6 * (0.35 + 0.65 * (o.pts[k][2] ?? 1)) + 3.4 * t * t); } // (it widens toward the river)
        for (let k = 0; k < n - 1; k++) { lay(o, o.pts[k][0], o.pts[k][1], o.pts[k + 1][0], o.pts[k + 1][1], rad[k], rad[k + 1], near[k + 1]); way.push(o.pts[k]); } way.push(o.pts[n - 1]);
      }
      for (let p = 0; p < S * S; p++) {
        if (B[p] > 3.4 || !land[p] || land[p] === 2) continue; const X = p % S + ox, Y = ((p / S) | 0) + oy, r = h2(X, Y, 61), n = (h2(X >> 1, Y >> 1, 81) - 0.5) * 1.1, b = B[p] + n, w = W[p] + n * 0.7; if (b > 2.6 || (worn[p] < 1 && h2(X >> 1, Y >> 1, 64) * 0.55 + h2(X >> 3, Y >> 3, 65) * 0.45 > worn[p])) continue;
        if (w < 0) { G[p] = pack(mix(w < -6 ? 0x3f7fa8 : 0x4c8fb5, SEA[4], sea[p]), 0.95 + (r < 0.05 ? 0.3 : 0)); land[p] = 2; brook[p] = 1; continue; }
        if (b < 0) { const c = Math.floor(X / 4 + h2(Y >> 2, 3, 82) * 2), crack = low[p] === 0 && ((X + Math.floor(h2(Y >> 2, 5, 82) * 5)) % 5 === 0 || (Y + Math.floor(h2(X >> 2, 7, 82) * 5)) % 5 === 0); G[p] = low[p] ? pack(w < 1.2 ? 0x5e4d34 : 0x7a6644, 0.94 + r * 0.12) : r < 0.05 ? pack(0x86a552, 0.95) : pack(0xa08a60, (crack ? 0.8 : 0.93 + h2(c, Y >> 2, 83) * 0.12) + (b > -0.9 ? -0.1 : 0)); if (land[p] === 1) land[p] = 3; continue; }
        if (sea[p] > 0.75 && b < 1.3) G[p] = pack(0xa0845c, 0.95); else G[p] = b < 1.3 ? pack(low[p] ? 0x6d5a3a : 0x8f7a50, 0.9 + r * 0.12) : pack(r < 0.5 ? 0x86a552 : 0x7a9a4a, 0.92 + r * 0.14);
      }
      for (const o of list) for (const [px, py, dx, dy] of o.planks || []) for (let u = -3.5; u < 3.5; u += 0.5) for (let v = -5; v <= 5; v += 0.5) { const x = Math.floor(px + dx * u - dy * v - ox), y = Math.floor(py + dy * u + dx * v - oy); if (x < 0 || y < 0 || x >= S || y >= S || !land[y * S + x]) continue; G[y * S + x] = pack(Math.floor(u + 8) & 1 ? 0x9b7443 : 0xb08a55, Math.abs(v) > 4.4 ? 0.8 : 1); land[y * S + x] = 3; }
    };
    const way = []; // points of the field tracks, so that nothing grows on them (beside the roads `verge` decides)
    if (anyFarm || anyLand) { const list = []; for (const net of Farm.nets(ctw - 1, cth - 1, ctw + CH + 1, cth + CH + 1)) for (const d of net.ditches) if (d.x1 > ox && d.x0 < ox + S && d.y1 > oy && d.y0 < oy + S) list.push(d); if (list.length) waterways(list); } // the water of the paddies
    if (anyFarm) for (const net of Farm.nets(ctw - 1, cth - 1, ctw + CH + 1, cth + CH + 1)) for (const l of net.links) { dirt(l, 5, 0xb09a68, false); for (const q of l) way.push(q); } // tracks from the fields
    for (const r of roadLines().slice().sort((a, b) => fadeOf(a) - fadeOf(b))) {
      if (!r.path.some(t => { const x = t % N, y = (t / N) | 0; return x >= ctw - 1 && y >= cth - 1 && x <= ctw + CH && y <= cth + CH; })) continue;
      const cv = routeCurve(r), t0 = r.path[0]; let run = [];
      const flush = () => { soon = ch.soon; if (run.length > 1) dirt(run, r.rural ? 8.5 : 11, world.tiles[(t0 / N) | 0][t0 % N] === T.DESERT ? 0xcfae72 : 0xb59d6e, false, fadeOf(r), r.old); soon = null; run = []; };
      for (let k = 0; k < cv.length; k++) { const x = r.path[k] % N, y = (r.path[k] / N) | 0; if (!roadShown(r, k) || x < ctw - 2 || y < cth - 2 || x > ctw + CH + 1 || y > cth + CH + 1) { flush(); continue; } if (run.length) for (const u of [0.25, 0.5, 0.75]) { const q = routePoint(cv, k - 1 + u); run.push([q[0] * A, q[1] * A]); } run.push([cv[k][0] * A, cv[k][1] * A]); }
      flush();
    }
    // streets, squares and shadows of the towns
    const paved = new Map(); for (const p of plans) {
      yield; const c = p.c, list = []; for (const s of p.streets) { const v = Homes.street(c, s.k, s.pts[4][0], s.pts[4][1], laneLaid(c, s.e * 3) > 0.05); if (v) list.push([s, v]); } const stones = [], later = (...a) => { stones.push(a); }; paved.set(p, stones);
      for (const l of p.lanes) { const v = TownPlan.laneSeen(c, l); const gr = l.gate ? TownPlan.grade(p, 8) : 0; if (v) (gr ? later : dirt)(l.pts, l.w, l.gate ? TownPlan.surface(p, gr) : 0x9a8156, gr, v); }
      for (const main of [false, true]) for (let g = 0; g < 4; g++) for (const [s, v] of list) if (s.main === main && TownPlan.grade(p, s.k, main) === g) (g ? later : dirt)(s.pts, s.w, TownPlan.surface(p, g, main), g, v);
    }
    for (const pass of [0, 1]) for (let k = 0; k < earth.length; k++) { if ((k & 31) === 31) yield; const [a, s] = earth[k]; soon = s; mine = 1 + k % 253; seg(a[0], a[1], a[2], a[3], a[4], a[5], pass, pass); } soon = null;
    for (const p of plans) {
      yield; const c = p.c; for (const a of paved.get(p)) seg(...a);
      const z = p.plaza, zg = TownPlan.grade(p), zc = TownPlan.surface(p, zg), zk = z ? Homes.street(c, 0, z.x, z.y) : 0; if (!zk) continue;
      for (let y = Math.max(0, Math.floor(z.y - z.ry - oy)); y <= Math.min(S - 1, z.y + z.ry - oy); y++) for (let x = Math.max(0, Math.floor(z.x - z.rx - ox)); x <= Math.min(S - 1, z.x + z.rx - ox); x++) {
        const X = x + ox, Y = y + oy, a = (X - z.x) / z.rx, b = (Y - z.y) / z.ry, d = Math.abs(a) ** 3 + Math.abs(b) ** 3; if (d > 1 || !land[y * S + x] || land[y * S + x] === 2 || (zk < 1 && h2(X >> 1, Y >> 1, 64) * 0.6 + h2(X >> 3, Y >> 3, 65) * 0.4 > zk)) continue;
        const ring = Math.hypot(X - z.x, (Y - z.y) * 1.2), tile = (((X >> 2) + (Y >> 2)) & 1); if (d > 0.86 && h2(X >> 2, Y >> 2, 66) < (d - 0.86) * 6) continue; G[y * S + x] = zg < 2 ? pack(zc, (zg && h2(X, Y, 61) < 0.12 ? 1.12 : zg && h2(X, Y, 61) > 0.9 ? 0.86 : 0.98) + h2(X >> 1, Y >> 1) * 0.07) : zg === 2 ? pack(zc, Y % 3 === 0 || (X + Math.floor(h2(Math.floor(Y / 3), 5, 67) * 5)) % 5 === 0 ? 0.86 : 0.92 + h2(X >> 2, Math.floor(Y / 3), 63) * 0.18) : pack(zc, Math.abs(ring - 20) < 1.5 ? 1.16 : (X & 3) === 0 || (Y & 3) === 0 ? 0.95 : tile ? 1.08 : 1.02 + h2(X >> 2, Y >> 2) * 0.05);
      }
    }
    for (const p of plans) if (p.c.castle) TownCastle.moat(p, (wx, wy, r, seed) => { // a wet ditch in front of the walls
      for (let y = Math.max(0, Math.floor(wy - r - 2 - oy)); y <= Math.min(S - 1, wy + r + 2 - oy); y++) for (let x = Math.max(0, Math.floor(wx - r - 2 - ox)); x <= Math.min(S - 1, wx + r + 2 - ox); x++) { const d = Math.hypot(x + ox + 0.5 - wx, y + oy + 0.5 - wy), q = y * S + x; if (d > r + 2 || !land[q] || land[q] === 4) continue; if (d < r) { land[q] = 4; G[q] = pack(SEA[4], 0.86 + h2((x + ox) >> 2, y + oy, 7) * 0.14); } else if (land[q] !== 4) G[q] = pack(0x7d6a48, 0.85); }
    });
    // things standing on the ground
    const aim = () => Pix3D.target(OB, OB, ox - 2, oy - 2, O, OZ, OW); aim(); let nr = 0; // (others paint with Pix3D between two frames)
    const worn = new Map(); ch.worn = worn; const open = ch.open = new Map(); /* which building is in this picture, and how far it is */ // the colours of the castles in this picture
    const nat = (c) => { const n = state.nations[state.owner[c.y * N + c.x]]; return { col: n ? hex(n.color) : 0x888888 }; };
    for (const p of plans) {
      const c = p.c, na = nat(c); if (c.castle) worn.set(c, na.col);
      for (const it of p.items) {
        if ((++nr & 31) === 0) { yield; aim(); }
        const m = it.big + 12; if (it.x < ox - m || it.x > ox + S + m || it.y < oy - m || it.y > oy + S + m + TownPlan.tall(it)) continue;
        const st = TownPlan.stage(c, it), s1 = st & 15; if (!s1) continue; if (it.t !== 'prop') open.set(it.x + '|' + it.y, s1);
        if (it.h > 5) { if (s1 !== Homes.WEEDS) castBox(it.x, it.y, it.a, it.w * 0.94, it.d * 0.94, [Homes.BURNT, Homes.FALLEN, Homes.DOWN].includes(s1) ? Math.max(5, Math.min(14, it.h * 0.35)) : s1 !== 1 && s1 !== Homes.WORN && s1 !== Homes.SCAFFOLD ? 5 : Math.min(30, it.h * 0.75), ox, oy); } else if (it.t === 'prop' && it.v < 0.55) fillShadow(ovalAt(it.x + 4, it.y, 7, 3), ox, oy);
        Pix3D.own(Morph.owner(it.x, it.y, s1 === Homes.BURNT, Homes.busy(s1))); TownPlan.drawItem(p, it, c, na, st);
      }
      if (p.harbor) TownHarbor.draw(p, ox, oy, S);
      if (c.castle) { TownCastle.draw(p, ox, oy, S, castBox, na); TownCastle.note(c, open); }
    }
    for (const t of anyFarm ? Farm.objects(ox - 40, oy - 40, ox + S + 40, oy + S + 60) : []) { // farmsteads, orchards, avenues, hay
      Pix3D.own(Morph.owner(t.x, t.y, false, !!t.it && Homes.busy(t.st & 15))); if (t.it) { const c = t.f.city, p = TownPlan.old(c) || TownPlan.get(c), it = Object.assign({ x: t.x, y: t.y }, t.it); castBox(t.x, t.y, it.a, it.w, it.d, [1, Homes.WORN, Homes.SCAFFOLD].includes(t.st & 15) ? 14 : 4, ox, oy); TownPlan.drawItem(p, it, { size: 1 }, null, t.st); }
      else { const sp = Flora.put(t.kind, t.sd, t.x, t.y); if (sp.h > 8) fillShadow(ovalAt(t.x + sp.shadow * 0.8, t.y - 1, sp.shadow, sp.shadow * 0.45), ox, oy); }
    }
    yield; aim(); yield* wild(ctw, cth, plans, farms, ox, oy, dab, way, aim); yield;
    for (let p = 0; p < S * S; p++) if (shp[p] && land[p]) G[p] = shade(G[p], 0.68);
    yield; aim(); Pix3D.outline(OB, OB, O, OZ); yield;
    // the finished picture: g = ground, o = what stands on it, with whose each pixel is and how high (morph.js)
    if (!ch.g) { ch.g = new Uint32Array(S * S); ch.o = { c: new Uint32Array(S * S), who: new Uint32Array(S * S), z: new Uint8Array(S * S) }; } Morph.spread(O, OW, OB, OB); OH = heights(O, OZ, OB, OB, OH);
    ch.g.set(G); for (const [to, from] of [[ch.o.c, O], [ch.o.who, OW], [ch.o.z, OH]]) for (let y = 0; y < S; y++) { const i = (y + 2) * OB + 2; to.set(from.subarray(i, i + S), y * S); }
    ch.surf = anyWet && anyLand ? surf(land, calm) : null;
    ch.wet = anyWet;
  }
  // How high above the ground each pixel of the standing things is (0 = nothing there): what is drawn later can tell whether it is behind them
  function heights(o, z, w, h, out, i0 = 0, i1 = w * h) { if (!out || out.length !== w * h) out = new Uint8Array(w * h); for (let i = i0; i < i1; i++) { if (!o[i]) { out[i] = 0; continue; } let v = z[i]; if (v < -1e8) v = Math.max(z[i + w] ?? -1, z[i - 1] ?? -1, z[i + 1] ?? -1, z[i - w] ?? -1); out[i] = v < 1 ? 1 : v > 255 ? 255 : v; } return out; }
  // the height at a place (art pixels), 0 = open ground or not painted yet
  function top(x, y) { const X = Math.floor(x / S), Y = Math.floor(y / S), ch = chunks.get(Y * 1024 + X); return ch && ch.z ? ch.z[(Math.floor(y) - Y * S) * S + Math.floor(x) - X * S] : 0; }
  const topsOf = (X, Y) => { const ch = chunks.get(Y * 1024 + X); return (ch && ch.z) || null; }; // all heights of a chunk (S x S)
  const hexOf = (s) => { const c = rgbOfColor(s); return (c[0] << 16) | (c[1] << 8) | c[2]; };
  const ovalAt = (x, y, rx, ry) => { const p = []; for (let k = 0; k < 10; k++) p.push([x + Math.cos(k * 0.6283) * rx, y + Math.sin(k * 0.6283) * ry]); return p; };

  // ---- what grows where ----
  // How far each tile is from snow, desert, water (sea, lake or river) and the edge of its wood, in tiles. Made again now and then, when woods and deserts have moved.
  let clim = null;
  function climate() {
    const N = world.size, t = world.tiles, field = (is, max) => { // distance to the nearest tile for which is(...) holds, spread out in rings
      const d = new Float32Array(N * N).fill(max); let ring = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (is(t[y][x], y * N + x)) { d[y * N + x] = 0; ring.push(y * N + x); }
      for (let r = 1; r < max && ring.length; r++) { const next = []; for (const i of ring) { const x = i % N; for (const j of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < N * N && d[j] > r) { d[j] = r; next.push(j); } } ring = next; } return d;
    };
    gen.types = world.eco ? world.eco.types : 0; gen.climAt = performance.now(); clim = { snow: field(v => v === T.SNOW, 14), hot: field(v => v === T.DESERT, 12), water: field((v, i) => v <= T.SHALLOW || world.river[i], 9), deep: field(v => v !== T.FOREST, 7), wood: field(v => v === T.FOREST, 6), mild: field(v => v === T.PLAIN || v === T.FOREST, 14), low: field(v => v > T.SHALLOW && v !== T.MOUNTAIN, 6) };
    clim.rgb = lowland();
  }
  function lowland() { // the ground colour of every tile that is no mountain, carried a few tiles into the mountains (3 fields: red, green, blue)
    const N = world.size, out = [0, 1, 2].map(() => new Float32Array(N * N)), known = new Uint8Array(N * N), left = []; const own = {}; for (const k of [T.BEACH, T.PLAIN, T.DESERT, T.SNOW]) own[k] = rgbOfColor(COLORS[k]); const woods = FOREST_SHADE.map(rgbOfColor);
    for (let i = 0; i < N * N; i++) { const t = world.tiles[(i / N) | 0][i % N], c = t === T.FOREST ? woods[world.dens[i] >> 5] : own[t] || own[T.PLAIN]; for (let k = 0; k < 3; k++) out[k][i] = c[k]; if (t > T.SHALLOW && t !== T.MOUNTAIN) known[i] = 1; else left.push(i); }
    let todo = left; for (let ring = 0; ring < 5; ring++) {
      const got = [], rest = [];
      for (const i of todo) { let n = 0; const c = [0, 0, 0], x = i % N, y = (i / N) | 0; for (let b = Math.max(0, y - 1); b <= Math.min(N - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(N - 1, x + 1); a++) { const j = b * N + a; if (known[j]) { n++; for (let k = 0; k < 3; k++) c[k] += out[k][j]; } } if (n) got.push([i, c, n]); else rest.push(i); }
      for (const [i, c, n] of got) { known[i] = 1; for (let k = 0; k < 3; k++) out[k][i] = c[k] / n; } todo = rest;
    }
    return out;
  }
  function smooth(d, x, y) { const N = world.size, fx = clamp(x - 0.5, 0, N - 1.001), fy = clamp(y - 0.5, 0, N - 1.001), X = fx | 0, Y = fy | 0, u = fx - X, v = fy - Y, i = Y * N + X, r = X < N - 1 ? 1 : 0, b = Y < N - 1 ? N : 0; return (d[i] * (1 - u) + d[i + r] * u) * (1 - v) + (d[i + b] * (1 - u) + d[i + b + r] * u) * v; }
  // The kinds of trees and what they like stand in forest.js, which also decides what grows in the woods; `treeFor` is for those that stand
  // outside of them (meadows, mountains) and for the undergrowth.
  const { TREES, NAMES } = Forest, score = new Float32Array(NAMES.length);
  const bell = (v, best, width) => { const q = (v - best) / width; return Math.exp(-q * q); };
  // The kind of tree for a spot (tiles) and its age 0-5. shade 0 (open) - 1 (deep in the wood), fresh: how much of the wood is new
  // growth after a fire (0-1), k and a: this tree's own luck
  function treeFor(x, y, shade, fresh, k, a, high = 0) {
    const N = world.size, sn = smooth(clim.snow, x, y), ho = smooth(clim.hot, x, y), wa = smooth(clim.water, x, y), n1 = gridNoise(gen.stand, x + 5, y + 5) - 0.5;
    const temp = clamp(0.62 - Math.max(0, 1 - sn / 13) * 0.62 + Math.max(0, 1 - ho / 9) * 0.42 + n1 * 0.16 - high * 0.4), wet = clamp(0.36 + Math.max(0, 1 - wa / 4.5) * 0.7 - Math.max(0, 1 - ho / 9) * 0.3 + (gridNoise(gen.stand, x + N * 0.5, y + 9) - 0.5) * 0.8), sun = Math.max(1 - shade, fresh);
    let sum = 0;
    for (let q = 0; q < NAMES.length; q++) {
      const t = TREES[NAMES[q]], ox = (q * 37.3) % N, oy = (q * 71.9) % N, stand = gridNoise(gen.stand, x + ox, y + oy) * 0.45 + gridNoise(gen.grove, x + oy, y + ox) * 0.55;
      let v = t.common * bell(temp, t.temp, t.tt) * bell(wet, t.wet, t.wt) * Math.exp((stand - 0.5) * 5.5); // each kind has its own stands
      v *= 1 - t.light * (1 - sun) * 0.85; if (fresh > 0) v *= 1 - fresh + fresh * t.grow * t.grow * 2.2; // the quick ones take burnt ground first
      sum += score[q] = v * v * Math.sqrt(v); // the best suited kind rules the stand, the others are guests
    }
    let r = k * sum, q = 0; while (q < NAMES.length - 1 && (r -= score[q]) > 0) q++;
    const t = TREES[NAMES[q]], old = (shade * 0.55 + 0.45) * (0.45 + t.life * 0.55), up = 1 - high * 0.55; let age = (old * 4.9 + (a - 0.5) * 2) * up; if (fresh > 0) age = Math.min(age, (1 - fresh) * (1.8 + t.grow * 4) + a);
    return NAMES[q] + clamp(Math.round(age), 0, 5);
  }
  // What grows on spot (gx, gy) of tile i? null = it lies in water; kind null = nothing but grass
  // Nothing is cut off at the edge of the map: whatever grows there is small enough to fit
  const FITS = [15, 30, 44, 52], WIDE = [8, 13, 17, 21];
  function plant(i, tx, ty, t, gx, gy, step, cold, hot) {
    const v = sprout(i, tx, ty, t, gx, gy, step, cold, hot); if (!v || !v.kind) return v; const d = Math.min(v.x, world.size * A - v.x); if (v.y >= 52 && d >= 21) return v;
    if (!/[0-5]$/.test(v.kind)) { if (v.y < 32 || d < 14) v.kind = null; return v; }
    let a = +v.kind.slice(-1); while (a > 0 && (v.y < FITS[Math.min(3, a - 1)] || d < WIDE[Math.min(3, a - 1)])) a--; v.kind = v.y < 8 || d < 6 ? null : v.kind.slice(0, -1) + a; return v;
  }
  function sprout(i, tx, ty, t, gx, gy, step, cold, hot) {
    const N = world.size, q = gy * A + gx, r = h2(i, q, 71), x = tx * A + gx + h2(i, q, 72) * step, y = ty * A + gy + h2(i, q, 73) * step, k = h2(i, q, 74), a = h2(i, q, 76), s = i * 131 + q;
    if (wetness(x, y) > 0.35 || river(x, y, 5)) return null;
    const X = x / A, Y = y / A; let kind = null;
    if (t === T.FOREST || t === T.PLAIN) {
      const cu = X - 0.5 + (gridNoise(gen.grove, X + 11, Y + 53) - 0.5) * 1.1, cv = Y - 0.5 + (gridNoise(gen.grove, X + 47, Y + 5) - 0.5) * 1.1, cx = Math.floor(cu), cy = Math.floor(cv), fu = cu - cx, fv = cv - cy; // blended between the tiles and warped, so that no edge of a wood follows the grid
      const cover = (WoodView.cover(cx, cy) * (1 - fu) + WoodView.cover(cx + 1, cy) * fu) * (1 - fv) + (WoodView.cover(cx, cy + 1) * (1 - fu) + WoodView.cover(cx + 1, cy + 1) * fu) * fv, burnt = t === T.FOREST ? WoodView.burnt(i) : 0;
      const shade = t === T.FOREST ? clamp(smooth(clim.deep, X, Y) / 4) : 0, gap = gridNoise(gen.grove, X + 90, Y + 40), glade = gap < 0.2 && burnt < 0.02 ? 0.25 : 1; // clearings where an old giant fell
      if (r < cover * glade * (0.94 - shade * 0.14)) {
        kind = WoodView.tree(cx, cy, fu, fv, h2(i, q, 79), h2(i, q, 80), k, a); if (kind && burnt > 0.12 && /[1-5]$/.test(kind)) kind = kind.slice(0, -1) + (burnt > 0.6 ? 0 : burnt > 0.35 ? 1 : 2); // new growth after a fire
      } else if (burnt > 0.15 && r < 0.6) kind = k < 0.5 ? 'char' : k < 0.75 ? 'burnt' : null;
      else if (t === T.FOREST) { // the floor: ferns and mushrooms in the shade, bushes and saplings where light falls in
        const open = glade < 1 || shade < 0.35;
        if (open) kind = k < 0.2 ? 'bush' : k < 0.36 ? 'fern' : k < 0.5 ? treeFor(X, Y, 0, Math.max(0.6, burnt), a, 0.2) : k < 0.55 ? 'stump' : k < 0.59 ? 'log' : null;
        else kind = k < 0.36 ? 'fern' : k < 0.44 ? 'shroom' : k < 0.52 ? 'log' : k < 0.56 ? 'rock' : null;
      } else { // meadow: a few old trees standing alone, bushes and young trees creeping out of the woods, willows by the water
        const near = 1 - clamp(smooth(clim.wood, X, Y) / 2.6), bank = 1 - clamp(smooth(clim.water, X, Y) / 1.6), clump = gridNoise(gen.grove, X + 20, Y + 70), p = 0.012 + near * near * 0.12 + bank * 0.05 + Math.max(0, clump - 0.72) * 0.5;
        if (r < p) kind = k < 0.62 - near * 0.2 ? (k < 0.03 ? 'cherry3' : k < 0.05 ? 'apple3' : treeFor(X, Y, near > 0.3 ? 0.1 : 0.75, near * 0.5, k * 1.6 % 1, a)) : 'bush'; else if (r > 0.992) kind = 'rock';
      }
    } else if (t === T.DESERT) { const oasis = 1 - clamp(smooth(clim.water, X, Y) / 1.8); kind = r < oasis * 0.22 ? 'palm' + (a * 6 | 0) : r < 0.04 + (gridNoise(gen.grove, X, Y) > 0.6 ? 0.07 : 0) ? 'cactus' + (a * 6 | 0) : r > 0.95 ? 'sandrock' : r > 0.94 ? 'dead' : null; }
    else if (t === T.BEACH) { const temp = smooth(clim.snow, X, Y) < 6 ? 0 : smooth(clim.hot, X, Y) < 9 ? 2 : 1; kind = r < 0.05 ? (temp === 0 ? 'spruce2' : temp === 2 || gridNoise(gen.stand, X + 60, Y) > 0.6 ? 'palm' + (a * 6 | 0) : k < 0.45 ? 'pine2' : 'bush') : r < 0.08 ? 'rock' : null; }
    else if (t >= T.MOUNTAIN) { // woods at the foot, thinning out in clumps and growing smaller up to the tree line, bare rock above
      const hg = (landHeight(X, Y) - mtnLo) / (mtnHi - mtnLo), up = clamp((hg + (gridNoise(gen.a, X, Y) - 0.5) * 0.35) / 0.62), dry = t === T.SNOW ? 0 : dryness(X, Y), wood = woodland(X, Y, t === T.SNOW), stone = 0.03 + up * 0.05;
      if (r < wood && wood > (t === T.SNOW ? 0.05 : SOIL + 0.015)) { if (k < 0.03 + up * 0.2) kind = 'dead'; else { kind = t === T.SNOW ? 'snowspruce' + clamp(Math.round((4.4 - up * 4) * (0.6 + a * 0.6)), 0, 5) : treeFor(X, Y, 0.6, 0, k, a, up * 0.8 + 0.2); if (up > 0.12 ? !/^(snow|spruce|pine)/.test(kind) : /^(willow|dry)/.test(kind)) kind = (gridNoise(gen.grove, X, Y + 60) > 0.6 ? 'pine' : 'spruce') + kind.slice(-1); if (kind.startsWith('snow') && smooth(clim.snow, X, Y) > 1.2 + a * 2) kind = kind.slice(4); if (dry > 0.35 && t !== T.SNOW) kind = (a < 0.5 ? 'dry' : 'pine') + kind.slice(-1); } }
      else if (dry > 0.3 && r < wood + 0.06 * dry * (1 - up)) kind = k < 0.55 ? 'cactus' + (a * 6 | 0) : k < 0.75 ? 'dead' : 'bush'; // what grows on dry slopes
      else if (r > 1 - stone) kind = t === T.SNOW ? 'snowrock' : dry > 0.5 && up < 0.5 ? 'sandrock' : 'rock';
    }
    if (roadside(X, Y)) { const was = kind; kind = verge(kind, t, RV.d * A, RV.w, RV.half, X, Y, h2(i, q, 77), a); return { kind, s, x, y, verge: t <= T.FOREST || t === T.MOUNTAIN ? kind !== was || (!kind && RV.d < 0.5 && t === T.MOUNTAIN && soilAt(X, Y) > SOIL && dryness(X, Y) < 0.4) : false }; }
    return { kind, s, x, y };
  }
  // Beside a road nothing big grows: a trodden strip, then grass, ferns and bushes, saplings and young trees, and only then the wood, with an
  // edge that wanders. Where a road falls out of use (w -> 0) all of this closes in on it from both sides. d and half in art pixels.
  function verge(kind, t, d, w, half, X, Y, k, a) {
    const clear = (half + 3) * Math.min(1, w * 1.5); if (d < clear) return null;
    const reach = (7 + gridNoise(gen.grove, X + 70, Y + 15) * 30) * (0.1 + 0.9 * w), u = (d - clear) / reach; if (u >= 1.7) return kind;
    const tree = kind ? /^[a-z]+[0-5]$/.test(kind) : false, green = t === T.FOREST || (t === T.MOUNTAIN && soilAt(X, Y) > SOIL && dryness(X, Y) < 0.4);
    if (u >= 1) { if (!tree) return kind; const top = u < 1.2 ? 2 : u < 1.45 ? 3 : 4; return kind.charCodeAt(kind.length - 1) - 48 > top ? kind.slice(0, -1) + top : kind; }
    if (!tree) return kind || (green && k < 0.12 + u * 0.12 ? (k < 0.09 ? 'fern' : 'bush') : null);
    return a < u * 0.75 - 0.1 ? kind.slice(0, -1) + (u > 0.55 ? '1' : '0') : !green ? null : k < 0.26 ? 'bush' : k < 0.5 ? 'fern' : null;
  }
  // The woods as seen from very far (LOD 1-2): colour of the trees at a place (tiles) and the share of the ground they hide: [r, g, b, share] or null
  const LEAVES = [0, 0, 0, 0];
  function canopy(X, Y) {
    const N = world.size, i = Math.floor(Y) * N + Math.floor(X), t = WoodView.landAt(i), o = LEAVES; if (t !== T.FOREST && t < T.MOUNTAIN) return null; o[0] = o[1] = o[2] = o[3] = 0; const spots = Math.ceil(A / STEP(t)) ** 2 / (A * A) * 0.8; // (they stand partly behind each other)
    const add = (kind, share) => { if (!kind || !(share > 0)) return; const m = Flora.mean(kind), a = share * m[3] * spots; for (let k = 0; k < 3; k++) o[k] += m[k] * a; o[3] += a; };
    if (t === T.FOREST) { const s = WoodView.stand(i), c = WoodView.cover(Math.floor(X), Math.floor(Y)) * 0.88; if (s) { add(s[0], s[1] * c); add(s[2], s[3] * c); } }
    else { const wood = woodland(X, Y, t === T.SNOW); if (wood < (t === T.SNOW ? 0.05 : SOIL + 0.015)) return null; const hg = (landHeight(X, Y) - mtnLo) / (mtnHi - mtnLo), up = clamp(hg / 0.62); add((t === T.SNOW && smooth(clim.snow, X, Y) < 2 ? 'snow' : '') + 'spruce' + clamp(Math.round((4.4 - up * 4) * 0.9), 0, 5), wood); }
    if (o[3] < 0.02) return null; for (let k = 0; k < 3; k++) o[k] /= o[3]; o[3] = Math.min(0.85, 1 - Math.exp(-o[3])); return o;
  }
  // Trees, bushes, rocks, haystacks... outside the towns; every spot is decided by its own tile, so chunks agree
  const STEP = (t) => (t === T.FOREST ? 11 : t === T.PLAIN ? 14 : 18);
  // Nothing grows here: the port, the ditch and walls of a castle, the town hall, the square. When a place is given up the wood takes them back, spot by spot (`trod`: 1 =
  // people live there, falling to 0). The woods of LOD 2-4 ask the very same (treesInto): the yard of a ruined castle once stayed bare for ever here, while a wood stood there from afar
  const trod = (p) => (Homes.goneOf(p.c) === undefined ? 1 : Homes.street(p.c, 0, p.c.x * A, p.c.y * A));
  const onPlan = (p, x, y, part) => { const o = TownPlan.taken(p, x, y); return o === 4 ? trod(p) > 0 : !!o && part < 0.8; }; // on a street or under a house of a town of which `1 - part` is left
  function barred(p, x, y) {
    if (!((p.harbor && TownHarbor.near(p, x, y)) || (p.c.castle && TownCastle.close(p.c, x, y, 24)) || (p.mid && Math.abs(x - p.mid[0]) < p.mid[2] && Math.abs(y - p.mid[1]) < p.mid[3]) || (p.plaza && Math.abs(x - p.plaza.x) < 36 && Math.abs(y - p.plaza.y) < 28))) return false;
    const v = trod(p); return v === 1 || h2(Math.round(x), Math.round(y), 97) < v;
  }
  function* wild(tx0, ty0, plans, farms, ox, oy, dab, way, aim) {
    const N = world.size, built = housedTiles();
    const spots = [];
    for (let ty = ty0 - 1; ty <= ty0 + CH + 1; ty++) for (let tx = tx0 - 1; tx <= tx0 + CH; tx++) {
      if (tx < 0 || ty < 0 || tx >= N || ty >= N) continue;
      const i = ty * N + tx, t = WoodView.landAt(i); const part = built.has(i) ? Homes.wild(i) : 1; if (t <= T.SHALLOW || !part) continue;
      yield; const cold = snowNear(tx, ty), hot = hotNear(tx, ty), step = STEP(t);
      for (let gy = 0; gy < A; gy += step) for (let gx = 0; gx < A; gx += step) {
        if (part < 1 && h2(i, gy * A + gx, 78) >= part) continue; const v = plant(i, tx, ty, t, gx, gy, step, cold, hot); if (!v || (built.has(i) && plans.some(p => onPlan(p, v.x, v.y, part)))) continue;
        const { s, x, y } = v; let kind = v.kind; if ((t === T.PLAIN && Farm.covers(x, y))) continue; const idle = part < 1 ? part - h2(i, gy * A + gx, 78) : t === T.PLAIN ? Farm.idle(x, y) : 1; if (idle < 1) { if (!kind && v.kind === null) { const u = h2(i, gy * A + gx, 79) * 0.5; if (idle > 0.1 + u) kind = u < 0.06 ? 'bush' : u < 0.13 ? 'fern' : u < 0.17 ? 'oak1' : null; } kind = Flora.young(kind, idle); }
        if ((t === T.FOREST || t === T.PLAIN || v.verge) && (!kind || kind === 'fern')) for (let j = 0; j < (t === T.PLAIN || v.verge ? 3 : 1); j++) { // tufts and flowers right on the ground
          const X = x + (h2(s, j, 81) - 0.5) * 12, Y = y + (h2(s, j, 82) - 0.5) * 12, m = h2(s >> 4, j, 83), fl = h2(i, j, 84) < 0.4 && m < 0.55;
          if (wetness(X, Y) > 0.4 || (roadside(X / A, Y / A) && RV.w > 0.5 && RV.d * A < RV.half + 1)) continue;
          if (fl) { const c = [0xf4f0e4, 0xf0cf4a, 0xd85a6a, 0x9a74c8, 0x6a9ae0][(h2(i, 3, 85) * 5) | 0]; dab(X, Y, c, 1); dab(X + 3, Y + 1, c, 0.95); dab(X + 1, Y + 3, c, 1); dab(X, Y + 1, 0x4f8a3e, 1); }
          else { dab(X, Y, 0x4f8238, 1); dab(X, Y - 1, 0x86b456, 1); dab(X + 2, Y, 0x5a8f40, 1); dab(X + 2, Y - 1, 0x9ac268, 1); dab(X + 1, Y - 2, 0x9ac268, 1); }
        }
        if (kind) spots.push([kind, s, x, y]);
      }
    }
    for (const c of riverCourses()) { // reeds along the brackish water
      if (!c.tail || c.pond) continue; const n = c.pts.length - 1, e = c.pts[n]; if (Math.abs(e[0] * A - ox - S / 2) > S || Math.abs(e[1] * A - oy - S / 2) > S) continue;
      for (let k = 0; k < 44; k++) {
        const u = Math.max(0, n - 0.3 - h2(k, n, 171) * 2.4), a = routePoint(c.pts, u), b = routePoint(c.pts, Math.min(n, u + 0.2)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, j = Math.min(n - 1, u | 0), g = ((c.wd[j] + (c.wd[j + 1] - c.wd[j]) * (u - j)) / 2 * 1.1 * A + 1 + h2(k, n, 172) * 9) * (k & 1 ? 1 : -1), x = a[0] * A - (b[1] - a[1]) / l * g, y = a[1] * A + (b[0] - a[0]) / l * g, i = Math.floor(y / A) * N + Math.floor(x / A), t = WoodView.landAt(i);
        if (x < ox - 20 || x > ox + S + 20 || y < oy - 4 || y > oy + S + 20 || x < 8 || y < 12 || x > N * A - 8 || y > N * A - 4 || t <= T.SHALLOW || t >= T.MOUNTAIN || h2(k, n, 173) > (t === T.DESERT ? 0.3 : 0.75) || wetness(x, y) > 0.4 || river(x, y, -1) || built.has(i) || (roadside(x / A, y / A) && RV.d * A < RV.half + 6)) continue; spots.push(['reed', k * 97 + n, x, y]);
      }
    }
    spots.sort((a, b) => a[3] - b[3]); aim(); let nr = 0;
    for (const [kind, s, x, y] of spots) { if ((++nr & 31) === 0) { yield; aim(); } if (plans.some(p => barred(p, x, y)) || way.some(q => Math.abs(q[0] - x) < 9 && Math.abs(q[1] - y) < 9)) continue; Pix3D.own(Morph.owner(x, y)); const sp = Flora.put(kind, s, x, y); if (sp.h > 8) fillShadow(ovalAt(x + sp.shadow * 0.8, y - 1, sp.shadow, sp.shadow * 0.45), ox, oy); }
  }
  const near = (x, y, f) => { const N = world.size; for (let dy = -2; dy <= 2; dy += 2) for (let dx = -2; dx <= 2; dx += 2) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < N && Y < N && f(world.tiles[Y][X])) return true; } return false; };
  const snowNear = (x, y) => near(x, y, t => t === T.SNOW), hotNear = (x, y) => near(x, y, t => t === T.DESERT);

  // Surf: four pictures of foam rolling up the shore (distance to land in pixels, 10 at most)
  function surf(land, calm) { // (calm: the mouth of a river, where no surf breaks; the river itself is no shore either)
    const D = new Uint8Array(S * S).fill(99), q = []; let any = false;
    for (let p = 0; p < S * S; p++) if (land[p] && land[p] !== 2) D[p] = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = y * S + x; if (x) D[p] = Math.min(D[p], D[p - 1] + 1); if (y) D[p] = Math.min(D[p], D[p - S] + 1); }
    for (let y = S - 1; y >= 0; y--) for (let x = S - 1; x >= 0; x--) { const p = y * S + x; if (x < S - 1) D[p] = Math.min(D[p], D[p + 1] + 1); if (y < S - 1) D[p] = Math.min(D[p], D[p + S] + 1); if (D[p] > 0 && D[p] < 14) any = true; }
    if (!any) return null;
    const out = [];
    for (let fr = 0; fr < 4; fr++) {
      const buf = new Uint32Array(S * S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = y * S + x, d = D[p]; if (d < 1 || d > 13 || land[p] || (calm && calm[p] === 1)) continue; const wob = h2(x >> 3, y >> 3, 91) * 4, r = (d + fr * 2 + wob) % 8; if (d <= 1 || (r < 1.4 && h2(x, y, fr) < 0.85 - d * 0.045)) buf[p] = d <= 1 ? 0xf0fbf6ee : 0xd0f4ecdc; }
      const cv = document.createElement('canvas'); cv.width = cv.height = S; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buf.buffer), S, S), 0, 0); out.push(cv);
    }
    return out;
  }

  // ---- keeping the chunks on screen up to date ----
  const failed = new Map(); let checkedYear = -1, checkedAt = 0, stamp = 0, ver = 0, came = 0, whole = false, job = null; // came: the `version` at which a chunk that had no picture got one; whole: every chunk on screen has a picture
  function visible(s = cam.scale, ring = 0) { const W = canvas.width / 2 / s + ring * CH, H = canvas.height / 2 / s + ring * CH, n = Math.ceil(world.size / CH); return { x0: clamp(Math.floor((cam.x - W) / CH), 0, n - 1), x1: clamp(Math.floor((cam.x + W) / CH), 0, n - 1), y0: clamp(Math.floor((cam.y - H) / CH), 0, n - 1), y1: clamp(Math.floor((cam.y + H) / CH), 0, n - 1) }; }
  const work = (x, y, key, t0, ms, seen = false) => { // seen: it is on the screen, so it shows from now on (else it counted as one that comes back, and was thrown away at the next look)
    // true when the chunk is finished, false when the time is up
    if (!job) job = { x, y, key, state, world, sig: 0, pic: spare.pop() || { g: null, o: null } }, job.run = chunkJob(x, y, job), job.past = WoodView.split && !(chunks.get(key) && !chunks.get(key).stale);
    try { let r; const go = () => { do r = job.run.next(); while (!r.done && performance.now() - t0 < ms); }; if (job.past) WoodView.past(go); else go(); if (!r.done) return false; } catch (e) { console.error('ground', e); failed.set(key, performance.now() + 1500); job = null; return false; }
    const pic = job.pic, was = chunks.get(key); pic.sig = job.sig; const past = job.past; job = null; if (seen && was && was.stale) { was.on = ups; was.last = t0; was.winds = Homes.winds; } if (was && was.stale) { if (was.turn) keep(was.turn); if (was.next) keep(was.next); was.turn = was.next = was.play = null; was.stale = false; show(was, pic); fresh(was, x, y, past); was.v = came = ++ver; if (cam.scale >= TOWN_ZOOM) showSoon(); return true; } if (was) { was.next = pic; return true; } const ch = { used: stamp, next: null, turn: null, play: null }; if (seen) { ch.on = ups; ch.last = t0; ch.winds = Homes.winds; } show(ch, pic); chunks.set(key, ch); fresh(ch, x, y, past); ch.v = came = ++ver; if (cam.scale >= TOWN_ZOOM) showSoon(); return true;
  };
  const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]], beside = (x, y, k) => { const q = chunks.get((y + SIDES[k][1]) * 1024 + x + SIDES[k][0]); return q && q.used >= stamp - 1 && !q.stale ? q : null; };
  function fresh(ch, x, y, past) { // it has just come up: painted as of the moment before, it changes with the others; else those beside it that are still changing follow it at the edge
    ch.old = past && !!batch; ch.look = past; if (!past) for (let k = 0; k < 4; k++) { const q = beside(x, y, k); if (q && q.turn && q.play) { Morph.settle(q.play.layers[0], q.play.layers[1], S, k ^ 1); q.v = ver + 1; } }
  }
  const canvas1 = () => { const cv = document.createElement('canvas'); cv.width = cv.height = S; return cv; };
  function show(ch, pic) { // a whole picture at once
    ch.px = { g: pic.g, o: pic.o }; ch.z = pic.o.z; ch.surf = pic.surf; ch.wet = pic.wet; ch.sig = pic.sig; ch.roads = pic.roads.slice(); ch.worn = pic.worn; ch.open = pic.open; ch.olds = null; if (!ch.g) { ch.g = canvas1(); ch.o = canvas1(); }
    ch.g.getContext('2d').putImageData(Morph.view(pic.g, S, S), 0, 0); ch.o.getContext('2d').putImageData(Morph.view(pic.o.c, S, S), 0, 0);
  }
  function trim(v) { // forget those not seen for longest
    const cap = Math.max(80, (v.x1 - v.x0 + 3) * (v.y1 - v.y0 + 3) * 1.15);
    if (chunks.size > cap) { const l = [...chunks].sort((a, b) => a[1].used - b[1].used); for (let k = 0; k < chunks.size - cap && k < l.length; k++) if (l[k][1].used !== stamp) chunks.delete(l[k][0]); }
  }
  // Nothing else to do: chunks that will be wanted soon, those in the middle of the screen for whoever zooms in from the level before, and
  // in the town view a ring round the screen. True while some are missing
  function ahead(ms) {
    if (cam.scale >= TOWN_ZOOM && (batch || !whole || waitFrom)) return false; // what is on the screen comes first: there is one job at a time, and the two would throw away each other's half-painted chunk for ever
    ready(); if (chunks.state !== state) { chunks.clear(); chunks.state = state; batch = null; } stamp++; const t0 = performance.now(), near = cam.scale < TOWN_ZOOM, v = visible(near ? 56 : cam.scale, near ? 0 : 1), todo = [];
    for (let y = v.y0; y <= v.y1; y++) for (let x = v.x0; x <= v.x1; x++) { const key = y * 1024 + x, ch = chunks.get(key); if (ch) { ch.used = stamp; if (near && !ch.stale && t0 - (ch.asked || 0) > 12000) { ch.asked = t0; ch.stale = signature(x, y) !== ch.sig; } } if ((!ch || ch.stale) && !(failed.get(key) > t0)) todo.push([Math.hypot((x + 0.5) * CH - cam.x, (y + 0.5) * CH - cam.y), x, y, key]); }
    todo.sort((a, b) => (job && b[3] === job.key) - (job && a[3] === job.key) || a[0] - b[0]); if (!todo.length) return false; if (job && job.key !== todo[0][3]) job = null;
    for (const [, x, y, key] of todo) if (!work(x, y, key, t0, ms)) break; if (job) job.ahead = true; trim(v); return true;
  }
  // Paint missing or outdated chunks for at most about `ms` milliseconds; true when all are there and up to date. Outdated ones are painted
  // behind the scenes, all of them at the same moment of the shared clock (WoodView.hold), and shown together: were they shown one by one,
  // a tree or house that stands on the edge of two chunks would be old in one half and new in the other
  // Shown does not mean replaced: from then on every tree and house changes at its own moment (`turn`, morph.js), while the next ones are painted
  const WAIT = 9000; let waitFrom = 0, askAt = 0, windsAt = -1, forced = false;
  const spare = [], SOON = 17; let ups = 0, batch = null, batchAt = 0, seenVer = -1, turnAt = 0;
  function turnOn(t0) { // goes with every frame
    const step = t0 - turnAt > (drawMs > 20 ? 220 : 90); let going = false; const touch = (ch) => { ch.v = ++ver; }; if (step) turnAt = t0;
    for (const [key, ch] of chunks) {
      if (!ch.turn) continue; if (ch.used !== stamp || !ch.px) { end(ch, true); touch(ch); continue; } going = true; const n = ch.turn; // (nobody sees it)
      if (!ch.play) { // what changes, and when: worked out for a few chunks per frame
        if (performance.now() - t0 > 12) continue; const x = (key & 1023) * S, y = (key >> 10) * S, p = ch.px, at = n.at, top = Morph.things(p.o, n.o, S * S, at, ch.left && ch.left[0]), low = Morph.floor(p.g, n.g, p.o, n.o, S, S, x, y, 1, at, ch.left && ch.left[1], n.soon); ch.left = null;
        ch.play = { at, layers: [Morph.layer(ch.o, p.o.c, n.o.c, S, S, top, [[p.o.who, n.o.who], [p.o.z, n.o.z]]), Morph.layer(ch.g, p.g, n.g, S, S, low)] };
        for (let k = 0; k < 4; k++) { const q = beside(key & 1023, key >> 10, k); if (q && !q.turn && !q.old) { Morph.settle(ch.play.layers[0], ch.play.layers[1], S, k); touch(ch); } }
      } else if (step) { const slot = Morph.slot(ch.play.at); for (const l of ch.play.layers) if (Morph.step(l, slot)) touch(ch); if (slot >= SOON) ch.roads = n.roads.slice(); if (slot >= 34) ch.worn = n.worn; if (slot >= Morph.STEPS) { end(ch, false); touch(ch); } }
    }
    if (going) showSoon();
  }
  // Does the picture show a road on this tile (or is there none of it on the screen)?
  function roadSeen(x, y) { const ch = chunks.get(((y / CH) | 0) * 1024 + ((x / CH) | 0)); return !ch || ch.used !== stamp || !ch.roads || ch.roads[(y % CH) * CH + x % CH] === 1; }
  const wears = (c, x, y) => chunks.get(((y / CH) | 0) * 1024 + ((x / CH) | 0))?.worn?.get(c); // the colour a castle has in the picture (its archers wear the same)
  function shows(i, lo, hi) { // is this building in the picture, at a stage from lo to hi (and not about to change)? The soldiers on a training ground wait for it
    const ch = chunks.get(((i.y / S) | 0) * 1024 + ((i.x / S) | 0)), k = i.x + '|' + i.y, ok = (m) => m && m.get(k) >= lo && m.get(k) <= hi; return !!ch && !ch.stale && ok(Morph.seen(ch).open) && (!ch.olds || ch.olds.every(o => ok(o.open))) && (!ch.turn || ok(ch.turn.open));
  }
  const works = (i) => { const ch = chunks.get(((i.y / S) | 0) * 1024 + ((i.x / S) | 0)), k = i.x + '|' + i.y, ok = (m) => m && m.get(k) >= Homes.SITE && m.get(k) <= Homes.DOWN; return !!ch && !ch.stale && (ok(Morph.seen(ch).open) || !!ch.turn && ok(ch.turn.open)); }; // is it being built in the picture, or about to be?
  const hides = (i) => { const ch = chunks.get(((i.y / S) | 0) * 1024 + ((i.x / S) | 0)); return !!ch && !!ch.open && ch.used >= stamp - 1 && !shows(i, Homes.WHOLE, Homes.WHOLE); }; // on the screen, but not finished yet in the picture
  function end(ch, whole) { const n = ch.turn, p = ch.px; ch.turn = ch.play = null; ch.roads = n.roads.slice(); ch.worn = n.worn; ch.open = n.open; ch.olds = null; if (whole) { show(ch, n); if (p) keep(p); } else keep(n); }
  function update(ms, inFrame = false) { // inFrame: called while drawing, not between two frames
    ready(); if (chunks.state !== state) { chunks.clear(); chunks.state = state; batch = null; }
    const v = visible(), t0 = performance.now(), todo = [], here = []; let missing = false; stamp++; ups++;
    // A town must show one moment on the whole screen. When it has gone on to another one while a chunk was out of sight, be it for a second only, that chunk is looked at
    // before it is shown (`windsAt`); when it did so under our eyes and not by our own doing, all that no longer fit change at once (`forced`). Before this a town was
    // cut off at the edge of a chunk after zooming out and in again: houses on one side, the bare land of a hundred years ago on the other
    const moved = !batch && Homes.winds !== windsAt;
    for (let y = v.y0; y <= v.y1; y++) for (let x = v.x0; x <= v.x1; x++) { const key = y * 1024 + x, ch = chunks.get(key); here.push([x, y, key, ch]); if (ch) {
        // It was off the screen for a while: is it out of date? Then it counts as missing. Shown next to new ones it would cut trees and houses in half at the edge
        if (ch.on !== ups - 1 && (t0 - (ch.last || 0) > 1500 || ch.winds !== Homes.winds) && !ch.stale) { if (ch.turn) { end(ch, true); ch.v = ++ver; } ch.stale = WoodView.past(() => signature(x, y)) !== ch.sig; if (ch.stale) ch.v = ++ver; /* (it may be in the picture of the layer already, which is painted a little ahead) */ } else if (moved && !ch.stale && ch.sig !== signature(x, y)) ch.old = forced = true; /* (also in the middle of a change, and while others are still missing: a picture that is looked at is never taken away. Taken away as long as one was missing, they went and came in turns, and the ground was never whole) */ ch.on = ups; ch.last = t0; ch.used = stamp; ch.winds = Homes.winds; } if (!ch || ch.stale) missing = true; }
    turnOn(t0);
    if (!batch) {
      const again = checkedYear !== state.year || seenVer !== WoodView.ver, all = again && t0 - checkedAt > 500; if (all) { checkedYear = state.year; seenVer = WoodView.ver; checkedAt = t0; }
      let old = false; for (const [x, y, , ch] of here) if (ch) { if (all || ch.look) { ch.look = false; ch.old = outdated(x, y) !== ch.sig; } if (ch.old) old = true; }
      if (all && !old && !missing) { WoodView.forget(); Homes.settled(); } // (all pictures show the present)
      if (forced && old && !missing) { forced = false; batch = { round: 0, back: [] }; for (const [x, y, , ch] of here) if (ch && ch.old && signature(x, y) === ch.sig) ch.old = false; }
      else if (old && !missing && t0 - batchAt > 1800 && t0 >= askAt) { // the towns go on to the year for which their far pictures are ready (townmini.js); who has none yet stays as it is, and after WAIT ms it goes on all the same
        const L = plansIn(v.x0 * S, v.y0 * S, (v.x1 + 1) * S, (v.y1 + 1) * S).map(p => [p.c, TownMini.next(p.c)]); waitFrom = waitFrom || t0; askAt = t0 + 250;
        const late = t0 - waitFrom > WAIT; if (late || L.every(e => e[1]) || (t0 - waitFrom > WAIT / 3 && L.some(e => e[1]))) { waitFrom = 0; batch = { round: 0, back: L.map(([c, to]) => [c, Homes.moment(c), to && to.pic]) }; for (const [c, to] of L) { if (c.castle) TownCastle.visit(c); if (to) { Homes.wind(c, false, to.clock, to.plan, to.note); if (to.pic) { to.pic.clock = to.clock; to.pic.note = to.note; } } else if (late) Homes.wind(c); } for (const [x, y, , ch] of here) if (ch && ch.old && signature(x, y) === ch.sig) ch.old = false; }
      } else if (!old) waitFrom = 0;
    }
    windsAt = Homes.winds;
    for (const [x, y, key, ch] of here) if ((!ch || ch.stale || (batch && ch.old && !ch.next)) && !(failed.get(key) > t0)) todo.push([ch && !ch.stale ? 1 : 0, Math.hypot((x + 0.5) * CH - cam.x, (y + 0.5) * CH - cam.y), x, y, key]);
    todo.sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (todo.length || batch) WoodView.hold('ground'); else WoodView.free('ground');
    // One chunk at a time is painted, a piece per frame if need be: a whole one takes 30 ms in a dense wood (much more on a phone)
    let done = 0; const seenOn = (q, m) => q.x >= v.x0 - m && q.x <= v.x1 + m && q.y >= v.y0 - m && q.y <= v.y1 + m;
    if (job && (job.state !== state || job.world !== world || !seenOn(job, 1))) job = null;
    if (job) { const k = todo.findIndex(t => t[4] === job.key); if (k > 0) todo.unshift(todo.splice(k, 1)[0]); else if (k < 0 && (todo.length || !job.ahead)) job = null; }
    if (missing || !inFrame || framePaint()) for (const [, , x, y, key] of todo) { if (done && performance.now() - t0 > ms * 0.7) break; if (!work(x, y, key, t0, ms, true)) break; done++; }
    if (batch && done >= todo.length) finish(here, t0);
    trim(v);
    for (const ch of chunks.values()) if (ch.used !== stamp) { ch.look = true; if (ch.next) { keep(ch.next); ch.next = null; } if (!ch.turn && stamp - ch.used > 900) ch.px = null; /* its pixels are only needed on screen; without them it changes at once */ } // check again when it comes back on screen
    whole = todo.every((t, k) => t[0] || k < done) && !here.some(h => failed.get(h[2]) > t0);
    return done >= todo.length && !batch;
  }
  const keep = (pic) => { if (pic.g && spare.length < 24) spare.push({ g: pic.g, o: pic.o, soon: pic.soon, roads: pic.roads }); }; // buffers to paint in again
  let turnedAt = null; // when the last change of the ground began (its far pictures go with it)
  function finish(here, t0) { // everything is painted: has something happened meanwhile (a house burnt, a newer plan)? Then those again, else it begins
    let more = false; if (batch.round++ < 2) for (const [x, y, , ch] of here) if (ch) { const sg = signature(x, y); if (sg === (ch.next || ch).sig) continue; if (ch.next) { keep(ch.next); ch.next = null; } ch.old = true; if (sg !== ch.sig) more = true; else ch.old = false; }
    for (const [, , , ch] of here) if (ch && ch.old && !ch.next) more = true; // (one that came into view meanwhile)
    if (more) return; let any = false; const at = turnedAt = Morph.begin(here.length * Math.max(33, drawMs * 2.5)); // all begin to change together
    for (const [, , , ch] of here) if (ch) { const n = ch.next; ch.next = null; if (!n) continue; any = true; n.at = at; const past = ch.turn; if (ch.turn && ch.play) (ch.olds ||= []).push({ open: ch.turn.open, at: ch.play.at }); ch.turn = n; ch.left = ch.play && ch.play.layers; ch.play = null; ch.surf = n.surf; ch.wet = n.wet; ch.sig = n.sig; ch.old = false; if (past) keep(past); }
    batch = null; batchAt = t0; WoodView.free('ground'); WoodView.forget(); Homes.settled(); if (any) showSoon();
  }
  // The player has zoomed out while the next pictures were being painted: nobody has seen them, so the towns go back to the moment that showed on the screen
  // (and what is remembered of the moment before is forgotten: years later it made ground of the last visit pass for up to date)
  function drop() { ups++; /* (nobody looks at the ground now: whatever is there has to be looked at again by `update`, or a town one comes back to shows as it was at the last visit) */ waitFrom = 0; /* (or whoever comes back would have waited too long already: the ground alone went on by centuries) */ if (!batch) { if (WoodView.split) { WoodView.leave(); Homes.settled(); } return; } for (const [c, m, pic] of batch.back) if (m) { Homes.show(c, m.year, m.plan, m.note); if (pic) { pic.clock = m.year; pic.note = m.note; } } for (const ch of chunks.values()) if (ch.next) { keep(ch.next); ch.next = null; } batch = null; job = null; WoodView.free('ground'); WoodView.leave(); Homes.settled(); }
  const recheck = () => { for (const ch of chunks.values()) ch.look = true; }; // something in the background has been finished
  function gaps() { // the part of the screen without pictures yet, as a path
    const v = visible(), s = cam.scale, bx = canvas.width / 2 - cam.x * s, by = canvas.height / 2 - cam.y * s, z = CH * s, p = new Path2D(); for (let y = v.y0; y <= v.y1; y++) for (let x = v.x0; x <= v.x1; x++) if (!chunks.get(y * 1024 + x)?.g || chunks.get(y * 1024 + x).stale) p.rect(Math.floor(bx + x * z), Math.floor(by + y * z), Math.ceil(z) + 1, Math.ceil(z) + 1); return p;
  }
  let wetCh = null, wetKey = -1, wetVer = -1; // the chunk asked for last
  function watery(x, y) { // is there open water in the picture at this place (tiles)? Not on a bridge
    const cx = Math.floor(x / CH), cy = Math.floor(y / CH), key = cy * 1024 + cx; if (key !== wetKey || wetVer !== stamp) { wetKey = key; wetVer = stamp; wetCh = chunks.get(key); if (wetCh && (wetCh.stale || !wetCh.px)) wetCh = null; }
    if (!wetCh) return false; const c = wetCh.px.g[Math.floor((y - cy * CH) * A) * S + Math.floor((x - cx * CH) * A)]; return ((c >> 16) & 255) > (c & 255) + 40;
  }
  function brokenAt(x, y) { // does the picture show broken soil at this place (tiles)? null: there is no picture
    const cx = Math.floor(x / CH), cy = Math.floor(y / CH), ch = chunks.get(cy * 1024 + cx); if (!ch || ch.stale || !ch.px) return null; const c = ch.px.g[Math.floor((y - cy * CH) * A) * S + Math.floor((x - cx * CH) * A)], r = c & 255; return r < 165 && r - ((c >> 8) & 255) > 16;
  }
  function draw(layer, now, since = -1) { // 'g' ground, 'o' objects, 'surf'; since: only the chunks that changed after that `version`, in place of what is there
    const v = visible(), s = cam.scale, bx = canvas.width / 2 - cam.x * s + 1e-4, by = canvas.height / 2 - cam.y * s + 1e-4 /* (a place just between two pixels falls to the same one while the map is dragged) */, z = CH * s, fr = Math.floor(now / 420) % 4;
    ctx.imageSmoothingEnabled = s < 50; ctx.imageSmoothingQuality = 'medium'; // shrunk pictures are smoothed, or thin lines break up
    for (let y = v.y0; y <= v.y1; y++) for (let x = v.x0; x <= v.x1; x++) { const ch = chunks.get(y * 1024 + x); if (!ch || !ch.g || (since >= 0 && !(ch.v > since))) continue; if (ch.stale) { if (since >= 0) { const X = Math.round(bx + x * z), Y = Math.round(by + y * z); ctx.clearRect(X, Y, Math.round(bx + (x + 1) * z) - X, Math.round(by + (y + 1) * z) - Y); } continue; } const pic = layer === 'surf' ? ch.surf && ch.surf[3 - fr] : ch[layer]; if (!pic) continue; const X = Math.round(bx + x * z), Y = Math.round(by + y * z), w = Math.round(bx + (x + 1) * z) - X, h = Math.round(by + (y + 1) * z) - Y; if (since >= 0) ctx.clearRect(X, Y, w, h); ctx.drawImage(pic, X, Y, w, h); }
  }
  Heal.module({ probe(add) { for (const ch of chunks.values()) if (ch.g && ch.used >= stamp - 1) add(ch.g, 1, 1); }, heal() { // (heal.js; the surf keeps no pixels: it comes with the next picture)
    for (const [k, ch] of [...chunks]) { if (!ch.px || !ch.g) { chunks.delete(k); continue; } ch.g.getContext('2d').putImageData(Morph.view(ch.px.g, S, S), 0, 0); ch.o.getContext('2d').putImageData(Morph.view(ch.px.o.c, S, S), 0, 0); if (ch.surf) { ch.surf = null; ch.sig = NaN; ch.look = true; } ch.v = ++ver; }
  } });
  return { h2, prepare, reachOf, barred, trod, onPlan, painted: (x, y) => { const ch = chunks.get(y * 1024 + x); return ch && ch.g && !ch.stale ? ch : null; }, update, ahead, drop, draw, gaps, recheck, top, topsOf, heights, canopy, taiga, watery, brokenAt, version: () => ver, came: () => came, get whole() { return whole; }, get turnedAt() { return turnedAt; }, get busy() { return !!batch; }, get waiting() { return waitFrom > 0; }, wet, wetness, river, roadSeen, wears, shows, works, hides, ready, visible, chunks, hexOf, CH, plant, trodden, grassy, STEP, snowNear, hotNear, footOf, FOOT, flank };
})();
