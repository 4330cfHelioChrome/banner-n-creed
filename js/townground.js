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
  function ready() { ensureTerrainCache(); if (fineGround.world !== world) ensureFineGround(); if (gen.world !== world) { gen.world = world; const N = world.size, sd = world.seed | 0; gen.a = noiseGrid(N, 2.3, sd + 41); gen.b = noiseGrid(N, 8, sd + 43); gen.c = noiseGrid(N, 0.9, sd + 47); gen.d = noiseGrid(N, 19, sd + 53); chunks.clear(); } }
  const gen = { world: null }, chunks = new Map();
  let G = null, O = null, OZ = null, shp = null; // buffers of the chunk being painted

  // which town plans reach into this rectangle (art pixels)?
  function plansIn(x0, y0, x1, y1) {
    const out = [];
    for (const c of state.cities) {
      if (state.owner[c.y * world.size + c.x] < 0) continue;
      const r = 17 * A; if (c.x * A + r < x0 || c.x * A - r > x1 || c.y * A + r < y0 || c.y * A - r > y1) continue;
      const p = TownPlan.get(c); if (p.box[0] > x1 + 90 || p.box[2] < x0 - 90 || p.box[1] > y1 + 90 || p.box[3] < y0 - 90) { if (!c.castle && !p.harbor) continue; }
      out.push(p);
    }
    return out;
  }
  const parts = new WeakMap();
  function planPart(p, cx, cy) { // a number for what of this town stands in the chunk right now, so growth elsewhere repaints nothing here
    let g = parts.get(p); if (!g) {
      parts.set(p, g = new Map());
      const put = (x, y, m, need, id, e) => { for (let Y = Math.floor((y - m) / S); Y <= (y + m) / S; Y++) for (let X = Math.floor((x - m) / S); X <= (x + m) / S; X++) { const k = Y * 1024 + X; if (!g.has(k)) g.set(k, []); g.get(k).push([need, id, e]); } };
      for (const i of p.items) put(i.x, i.y - i.h / 2, i.big + i.h / 2 + 4, Math.max(i.k + 1, i.k > 0 && i.min ? i.min : 0), (i.x * 31 + i.y * 1009 + i.w * 7) | 0, -1);
      for (const s of p.streets) put((s.pts[0][0] + s.pts[8][0]) / 2, (s.pts[0][1] + s.pts[8][1]) / 2, s.len / 2 + 12, s.k + 1, (s.pts[4][0] * 31 + s.pts[4][1] * 1009) | 0, s.e * 3);
      if (p.harbor) for (const q of p.harbor.piers) put(q.x, q.y, q.l + 20, q.min, (q.x * 31 + q.y * 1009) | 0, -1);
    }
    let h = 1; const l = g.get(cy * 1024 + cx); if (l) for (const [need, id, e] of l) if (need <= p.c.size && (e < 0 || laneLaid(p.c, e) > 0.05)) h = Math.imul(h ^ id, 16777619) | 0;
    return h;
  }
  function signature(cx, cy) { // changes whenever the picture of the chunk would
    const N = world.size, x0 = cx * CH, y0 = cy * CH; let h = 7;
    const add = (v) => { h = Math.imul(h ^ v, 16777619) + 13 | 0; };
    for (let y = y0 - 1; y <= y0 + CH; y++) for (let x = x0 - 1; x <= x0 + CH; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue; const i = y * N + x;
      if (state.loss.size && state.loss.has(i)) add(i * 5 + ((burntShare(i) * 4 + 0.99) | 0));
      if (state.roadTiles.has(i)) add(i * 3 + 1);
    }
    { const bt = builtTiles(), t = world.tiles; for (let y = Math.max(0, y0 - 3); y < Math.min(N, y0 + CH + 3); y++) for (let x = Math.max(0, x0 - 3); x < Math.min(N, x0 + CH + 3); x++) if (t[y][x] >= T.MOUNTAIN && bt.has(y * N + x)) add(y * N + x + 7); } // peaks make room for roads and houses
    for (const p of plansIn(x0 * A, y0 * A, (x0 + CH) * A, (y0 + CH) * A)) {
      const c = p.c; add(planPart(p, cx, cy)); add((c.size > 9) + (c.size > 34) * 2); const o = state.nations[state.owner[c.y * N + c.x]]; add(o ? o.id + (o.color.charCodeAt(2) << 8) : 0);
      for (const t of c.ruins.keys()) { const x = t % N, y = (t / N) | 0; if (x >= x0 - 1 && y >= y0 - 1 && x <= x0 + CH && y <= y0 + CH) add(t); }
      if (c.castle) for (const g of c.castle.segs) if (g.x >= x0 - 1 && g.y >= y0 - 1 && g.x <= x0 + CH && g.y <= y0 + CH + 1) add(g.i * 9 + (g.on ? 1 + (g.hp <= 0 ? 0 : Math.ceil(g.hp / g.max * 4)) : 0));
    }
    const f = TownPlan.farmland(); for (let y = y0; y < y0 + CH; y++) for (let x = x0; x < x0 + CH; x++) if (f.has(y * N + x)) add(y * N + x);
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

  function paint(cx, cy, ch) {
    const N = world.size, ox = cx * S, oy = cy * S, ctw = cx * CH, cth = cy * CH, sd = world.seed | 0;
    if (!G) { G = new Uint32Array(S * S); O = new Uint32Array(S * S); OZ = new Float32Array(S * S); shp = new Uint8Array(S * S); }
    O.fill(0); OZ.fill(-1e9); shp.fill(0);
    const plans = plansIn(ox - 60, oy - 60, ox + S + 60, oy + S + 60), farms = TownPlan.farmland(), cols = terrainCache.cols;
    // tile facts, with a border of two tiles
    const D = CH + 4, kind = new Uint8Array(D * D), town = new Uint8Array(D * D), farm = new Array(D * D).fill(null), hgt = new Float32Array(D * D);
    const townSet = new Map(); for (const p of plans) for (let k = 0; k < p.c.size && k < p.c.footprint.length; k++) townSet.set(p.c.footprint[k], p);
    let anyWet = false, anyLand = false, anyTown = false, anyFarm = false, anyMtn = false;
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
      const X = clamp(ctw + x - 2, 0, N - 1), Y = clamp(cth + y - 2, 0, N - 1), i = Y * N + X, t = world.tiles[Y][X], q = y * D + x;
      kind[q] = t; hgt[q] = world.height[i]; if (t <= T.SHALLOW) anyWet = true; else anyLand = true; if (t === T.MOUNTAIN || t === T.SNOW) anyMtn = true;
      if (townSet.has(i)) { town[q] = 1; anyTown = true; } const f = farms.get(i); if (f && !town[q]) { farm[q] = f; anyFarm = true; }
    }
    const lerp4 = (f, x, y) => { const fx = (x - ox) / A + 1.5, fy = (y - oy) / A + 1.5, X = fx | 0, Y = fy | 0, u = fx - X, v = fy - Y, q = Y * D + X; return (f(q) * (1 - u) + f(q + 1) * u) * (1 - v) + (f(q + D) * (1 - u) + f(q + D + 1) * u) * v; };
    // smooth fields on a grid of 8 px, blended in between
    const L = 8, LW = S / L + 1, F = 7, fld = new Float32Array(LW * LW * F);
    const mt = (x, y) => { const a = gridNoise(gen.a, x / A, y / A), b = gridNoise(gen.b, x / A, y / A), c = gridNoise(gen.c, x / A, y / A); return (1 - Math.abs(a * 2 - 1)) * 0.5 + (1 - Math.abs(c * 2 - 1)) * 0.6 + b * 0.22; };
    const inN = (v) => clamp(v, 0, N * A - 1);
    for (let j = 0; j < LW; j++) for (let i = 0; i < LW; i++) {
      const x = inN(ox + i * L), y = inN(oy + j * L), o = (j * LW + i) * F, tx = x / A, ty = y / A;
      fld[o] = gridNoise(gen.a, tx, ty); fld[o + 1] = gridNoise(gen.b, tx, ty);
      fld[o + 2] = anyWet ? lerp4(q => (kind[q] === T.DEEP ? 0 : kind[q] === T.SHALLOW ? 0.6 : 1), x, y) : 1;
      fld[o + 3] = anyTown ? lerp4(q => town[q], x, y) : 0; fld[o + 4] = anyFarm ? lerp4(q => (farm[q] ? 1 : 0), x, y) : 0;
      if (anyMtn) { const e = 6, hh = (a, b) => mt(inN(a), inN(b)) * 1.0; fld[o + 5] = (hh(x + e, y) - hh(x - e, y)) + (hh(x, y + e) - hh(x, y - e)); fld[o + 6] = lerp4(q => (kind[q] === T.SNOW ? 1 : kind[q] === T.MOUNTAIN ? clamp((hgt[q] - mtnLo) / (mtnHi - mtnLo)) * 0.62 : 0), x, y); }
    }
    // rivers of the chunk: distance to the middle as a share of the width (0 = middle, 1 = bank)
    let riv = null;
    for (const c of riverCourses()) for (let k = 0; k < c.pts.length - 1; k++) {
      const p = c.pts[k], px = p[0] * A, py = p[1] * A; if (px < ox - 110 || py < oy - 110 || px > ox + S + 110 || py > oy + S + 110) continue;
      if (!riv) riv = new Float32Array(S * S).fill(9);
      for (let j = 0; j < 20; j++) {
        const f = j / 20, q = routePoint(c.pts, k + f), rad = (c.wd[k] + (c.wd[k + 1] - c.wd[k]) * f) / 2 * A, X = q[0] * A - ox, Y = q[1] * A - oy, e = rad + 5;
        for (let y = Math.max(0, Math.floor(Y - e)); y <= Math.min(S - 1, Y + e); y++) for (let x = Math.max(0, Math.floor(X - e)); x <= Math.min(S - 1, X + e); x++) { const d = Math.hypot(x + 0.5 - X, y + 0.5 - Y) / rad; if (d < riv[y * S + x]) riv[y * S + x] = d; }
      }
    }
    // land and water, pixel by pixel
    const land = new Uint8Array(S * S), colorOf = (q) => { const X = clamp(ctw + (q % D) - 2, 0, N - 1), Y = clamp(cth + ((q / D) | 0) - 2, 0, N - 1); return cols[Y * N + X]; };
    const cc = new Uint32Array(D * D); for (let q = 0; q < D * D; q++) cc[q] = colorOf(q);
    const shade = (c, b) => (0xff000000 | (Math.min(255, ((c >>> 16) & 255) * b) << 16) | (Math.min(255, ((c >>> 8) & 255) * b) << 8) | Math.min(255, (c & 255) * b)) >>> 0;
    const FW = N * FINE_K, fg = fineGround;
    for (let y = 0; y < S; y++) {
      const lj = Math.min(LW - 2, (y / L) | 0), v = (y + 0.5) / L - lj, wy = oy + y;
      for (let x = 0; x < S; x++) {
        const li = Math.min(LW - 2, (x / L) | 0), u = (x + 0.5) / L - li, o = (lj * LW + li) * F, o2 = o + LW * F, a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v, p = y * S + x, wx = ox + x;
        const f = (k) => fld[o + k] * a + fld[o + F + k] * b + fld[o2 + k] * c + fld[o2 + F + k] * d, by = (B[(y & 3) * 4 + (x & 3)] + 0.5) / 16, n1 = f(0), n2 = f(1), r = h2(wx, wy, sd);
        let w = 0;
        if (anyWet) w = anyLand ? wetness(wx + 0.5, wy + 0.5) + (n2 - 0.5) * 0.25 : 1;
        if (w > 0.5) { // sea and lakes: bands of depth
          const dep = Math.min(0.99, f(2) * 0.72 + (anyLand ? Math.max(0, 1 - (w - 0.5) * 3) * 0.32 : 0) + (n1 - 0.5) * 0.12), q = clamp(Math.floor(dep * 7 + by), 0, 7);
          G[p] = pack(SEA[q], 1 + (r < 0.015 ? 0.12 : 0) + (n2 > 0.72 ? 0.05 : 0)); continue;
        }
        land[p] = 1;
        // the tile kind comes from the fine ground, jittered so borders fray
        const jx = clamp(((wx + (h2(wx >> 1, wy >> 1, 5) - 0.5) * 9) / 8) | 0, 0, FW - 1), jy = clamp(((wy + (h2(wx >> 1, wy >> 1, 6) - 0.5) * 9) / 8) | 0, 0, FW - 1), fi = jy * FW + jx, cd = fg.code[fi];
        let tq = (((jy / 8) | 0) + ((cd / 3) | 0) - 1 - cth + 2) * D + ((jx / 8) | 0) + (cd % 3) - 1 - ctw + 2, t = fg.grp[fi];
        if (t === 0) t = T.BEACH; if (tq < 0 || tq >= D * D || groundGroup(kind[tq]) !== t) { tq = ((y / A | 0) + 2) * D + (x / A | 0) + 2; if (kind[tq] <= T.SHALLOW) t = T.BEACH; }
        let col = t === T.BEACH && kind[tq] !== T.BEACH ? 0xffa1d5e3 : cc[tq], m = 1;
        const lv = Math.floor((n1 * 0.6 + n2 * 0.55) * 5 + by) - 2.6;
        if (t === T.PLAIN || t === T.FOREST) { m = (t === T.PLAIN ? 0.93 : 0.96) + lv * 0.038; const g2 = h2(wx, wy >> 1, 9); if (g2 < 0.07) m *= 1.12; else if (g2 > 0.94) m *= 0.87; if (t === T.FOREST && r < 0.03) col = 0xff3c5c7a; }
        else if (t === T.BEACH || t === T.DESERT) { const rip = Math.sin(wx * 0.32 + wy * 0.85 + n1 * 16); m = 0.98 + lv * 0.02 + (t === T.DESERT ? (rip > 0.72 ? 0.07 : rip < -0.8 ? -0.07 : 0) : 0); if (r < 0.02) m *= 0.86; if (w > 0.3) m *= 0.84; }
        else if (t === T.MOUNTAIN || t === T.SNOW) { const sn = f(6) + (n2 - 0.5) * 0.4 + (n1 - 0.5) * 0.25, g = h2(wx >> 1, wy >> 1, 8); if (sn > 0.52) { col = 0xfff6f0ea; m = 0.95 + lv * 0.022 + (g < 0.02 ? -0.12 : 0); } else { const gr = sn < 0.3 && n1 + n2 * 0.7 + (by - 0.5) * 0.12 > 1.02; col = gr ? 0xff52806f : 0xff6c7a83; m = 0.93 + lv * 0.035 + (gr ? 0 : g < 0.05 ? -0.16 : g > 0.96 ? 0.14 : 0); } }
        if (riv && riv[p] < 1.35) {
          const d = riv[p] + (n2 - 0.5) * 0.22;
          if (d < 1) { const q = d < 0.45 ? 2 : d < 0.75 ? 3 : 4; G[p] = pack(SEA[q], 1.02 + (r < 0.03 ? 0.14 : 0)); land[p] = 2; continue; }
          if (d < 1.22) { col = 0xff5c84a0; m = 0.95 - (d < 1.08 ? 0.15 : 0); }
        }
        const tw = anyTown ? f(3) + (n2 - 0.5) * 0.45 : 0;
        if (anyFarm && t === T.PLAIN && tw < 0.55 && f(4) + (n2 - 0.5) * 0.3 > 0.5) { const q = farm[tq] || farm[((y / A | 0) + 2) * D + (x / A | 0) + 2] || nearFarm(farm, D, tq); if (q) { G[p] = fieldPixel(q, wx, wy, r, n1, by); land[p] = 3; continue; } }
        if (tw > 0.5) { // trodden town ground
          const pl = plans.length === 1 ? plans[0] : townSet.get(clamp((wy / A) | 0, 0, N - 1) * N + clamp((wx / A) | 0, 0, N - 1)) || plans[0], g = tw > 0.72 || h2(wx >> 1, wy >> 1, 3) < (tw - 0.5) * 4 ? 1 : 0;
          if (g) { const green = n1 + n2 * 0.5 > 0.86; G[p] = green ? shade(col, m * 0.97) : pack(pl.dirt, 0.94 + lv * 0.025 + (r < 0.05 ? -0.1 : r > 0.96 ? 0.08 : 0)); continue; }
        }
        G[p] = shade(col, m);
      }
    }
    const dab = (wx, wy, col, b) => { const x = Math.floor(wx) - ox, y = Math.floor(wy) - oy; if (x >= 0 && y >= 0 && x < S && y < S && land[y * S + x]) G[y * S + x] = pack(col, b); };
    const onPeak = peaks(ctw, cth, ox, oy, land, farms);
    // country roads
    const seg = (pts, w, col, stone) => { // a strip of road along a curve (art pixels): edge, surface, ruts or cobbles
      for (let pass = 0; pass < 2; pass++) for (let k = 0; k < pts.length - 1; k++) {
        const [ax, ay] = pts[k], [bx, by] = pts[k + 1], hw = w / 2 + (pass ? 0 : 1.4), x0 = Math.max(0, Math.floor(Math.min(ax, bx) - hw - ox)), x1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx) + hw - ox)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - hw - oy)), y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by) + hw - oy));
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, l = Math.sqrt(l2);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const p = y * S + x; if (!land[p]) continue; const qx = x + ox + 0.5 - ax, qy = y + oy + 0.5 - ay, u = clamp((qx * dx + qy * dy) / l2), d = Math.hypot(qx - dx * u, qy - dy * u), sdv = (qx * dy - qy * dx) / l;
          const X = x + ox, Y = y + oy, r = h2(X, Y, 61);
          if (d > hw + (stone ? 0 : (h2(X >> 1, Y >> 1, 62) - 0.6) * 2.4)) continue;
          if (!pass) { G[p] = land[p] === 2 ? pack(0x4a3524, 1) : pack(col, 0.7); continue; }
          if (land[p] === 2) { G[p] = pack(0x8d6a44, (Math.floor((qx * dx + qy * dy) / l) % 3 === 0 ? 0.75 : 1)); continue; }
          if (stone) { const row = Math.floor(Y / 3), cxx = Math.floor((X + (row & 1) * 2) / 4), g = h2(cxx, row, 63); G[p] = pack(col, Y % 3 === 0 || (X + (row & 1) * 2) % 4 === 0 ? 0.8 : 0.94 + g * 0.16); }
          else G[p] = pack(col, Math.abs(Math.abs(sdv) - w * 0.24) < 0.8 ? 0.84 : r < 0.08 ? 0.88 : r > 0.95 ? 1.1 : 1);
        }
      }
    };
    const way = []; // points of the roads, so that nothing grows on them
    for (const r of state.routes) {
      if (!r.path.some(t => { const x = t % N, y = (t / N) | 0; return x >= ctw - 1 && y >= cth - 1 && x <= ctw + CH && y <= cth + CH; })) continue;
      const cv = routeCurve(r), t0 = r.path[0]; let run = [];
      const flush = () => { for (const q of run) way.push(q); if (run.length > 1) seg(run, 9, world.tiles[(t0 / N) | 0][t0 % N] === T.DESERT ? 0xcfae72 : 0xb59d6e, false); run = []; };
      for (let k = 0; k < cv.length; k++) { const x = r.path[k] % N, y = (r.path[k] / N) | 0; if (!roadTileLaid(r, k) || x < ctw - 2 || y < cth - 2 || x > ctw + CH + 1 || y > cth + CH + 1) { flush(); continue; } if (run.length) for (const u of [0.25, 0.5, 0.75]) { const q = routePoint(cv, k - 1 + u); run.push([q[0] * A, q[1] * A]); } run.push([cv[k][0] * A, cv[k][1] * A]); }
      flush();
    }
    // streets, squares and shadows of the towns
    for (const p of plans) {
      const c = p.c, list = p.streets.filter(s => s.k < c.size && laneLaid(c, s.e * 3) > 0.05);
      for (const s of list) if (!s.main) seg(s.pts, s.w, mul(p.dirt, 1.06), false);
      for (const s of list) if (s.main) seg(s.pts, s.w, p.pave, true);
      const z = p.plaza;
      for (let y = Math.max(0, Math.floor(z.y - z.ry - oy)); y <= Math.min(S - 1, z.y + z.ry - oy); y++) for (let x = Math.max(0, Math.floor(z.x - z.rx - ox)); x <= Math.min(S - 1, z.x + z.rx - ox); x++) {
        const X = x + ox, Y = y + oy, a = (X - z.x) / z.rx, b = (Y - z.y) / z.ry, d = Math.abs(a) ** 3 + Math.abs(b) ** 3; if (d > 1 || !land[y * S + x] || land[y * S + x] === 2) continue;
        const ring = Math.hypot(X - z.x, (Y - z.y) * 1.2), tile = (((X >> 2) + (Y >> 2)) & 1); G[y * S + x] = pack(p.pave, d > 0.86 ? 0.78 : Math.abs(ring - 20) < 1.5 ? 1.16 : (X & 3) === 0 || (Y & 3) === 0 ? 0.95 : tile ? 1.08 : 1.02 + h2(X >> 2, Y >> 2) * 0.05);
      }
    }
    for (const p of plans) if (p.c.castle) TownCastle.moat(p, (wx, wy, r, seed) => { // a wet ditch in front of the walls
      for (let y = Math.max(0, Math.floor(wy - r - 2 - oy)); y <= Math.min(S - 1, wy + r + 2 - oy); y++) for (let x = Math.max(0, Math.floor(wx - r - 2 - ox)); x <= Math.min(S - 1, wx + r + 2 - ox); x++) { const d = Math.hypot(x + ox + 0.5 - wx, y + oy + 0.5 - wy), q = y * S + x; if (d > r + 2 || !land[q] || land[q] === 4) continue; if (d < r) { land[q] = 4; G[q] = pack(SEA[4], 0.86 + h2((x + ox) >> 2, y + oy, 7) * 0.14); } else if (land[q] !== 4) G[q] = pack(0x7d6a48, 0.85); }
    });
    // things standing on the ground
    Pix3D.target(S, S, ox, oy, O, OZ);
    const nat = (c) => { const n = state.nations[state.owner[c.y * N + c.x]]; return { col: n ? hex(n.color) : 0x888888 }; };
    for (const p of plans) {
      const c = p.c, na = nat(c); na.col = hexOf(state.nations[state.owner[c.y * N + c.x]].color);
      for (const it of p.items) {
        if (it.k >= c.size || (it.min && c.size < it.min && it.k > 0)) continue;
        const m = it.big + 12; if (it.x < ox - m || it.x > ox + S + m || it.y < oy - m || it.y > oy + S + m + it.h) continue;
        const burnt = c.ruins.has(c.footprint[it.k]) || c.ruins.has(((it.y / A) | 0) * N + ((it.x / A) | 0));
        if (it.h > 5) castBox(it.x, it.y, it.a, it.w * 0.94, it.d * 0.94, burnt ? 5 : Math.min(30, it.h * 0.75), ox, oy); else if (it.t === 'prop' && it.v < 0.55) fillShadow(ovalAt(it.x + 4, it.y, 7, 3), ox, oy);
        TownPlan.drawItem(p, it, c, na, burnt);
      }
      if (p.harbor) TownHarbor.draw(p, ox, oy, S);
      if (c.castle) TownCastle.draw(p, ox, oy, S, castBox, na);
    }
    wild(ctw, cth, plans, farms, ox, oy, dab, way, onPeak);
    for (let p = 0; p < S * S; p++) if (shp[p] && land[p]) G[p] = shade(G[p], 0.68);
    Pix3D.outline(S, S, O, OZ);
    // into the canvases
    const put = (name, buf) => { let cv = ch[name]; if (!cv) { cv = ch[name] = document.createElement('canvas'); cv.width = cv.height = S; } const c2 = cv.getContext('2d'); c2.putImageData(new ImageData(new Uint8ClampedArray(buf.buffer), S, S), 0, 0); };
    put('g', G); put('o', O);
    ch.surf = anyWet && anyLand ? surf(land, ch.surf) : null;
    ch.wet = anyWet;
  }
  const hexOf = (s) => { const c = rgbOfColor(s); return (c[0] << 16) | (c[1] << 8) | c[2]; };
  const ovalAt = (x, y, rx, ry) => { const p = []; for (let k = 0; k < 10; k++) p.push([x + Math.cos(k * 0.6283) * rx, y + Math.sin(k * 0.6283) * ry]); return p; };
  const nearFarm = (farm, D, q) => farm[q + 1] || farm[q - 1] || farm[q + D] || farm[q - D];

  // One pixel of farmland. Rice paddies: flooded, banked cells with rows of seedlings; else strips of different crops
  const CROPS = [[0xd9b64a, 0xc49d38, 0xefd275], [0xc9a13c, 0xb0882e, 0xe2c05c], [0x7fae48, 0x6a983a, 0x98c25c], [0x8a6844, 0x745538, 0x9d7a52], [0x5f9a44, 0x8a6844, 0x7cb65a], [0xa8bf58, 0x93a948, 0xc2d574], [0x6f8fc0, 0x6a983a, 0x8aa8d4], [0x9c6a90, 0x5f8a44, 0xb584a8]];
  function fieldPixel(f, x, y, r, n1, by) {
    const an = (h2(f.seed, 1) - 0.5) * 0.7, cs = Math.cos(an), sn = Math.sin(an), wob = Math.sin(x * 0.021 + f.seed) * 7 + Math.sin(y * 0.017) * 6, u = x * cs + y * sn + wob, v = -x * sn + y * cs + Math.sin(x * 0.03) * 5;
    const big = Math.floor(u / 192) * 7 + Math.floor(v / 160) * 13, paddy = f.wet && h2(big, f.seed, 2) < (f.ind === 'Grain' ? 0.72 : 0.4);
    if (paddy) {
      const cw = 46, hh = 30, row = Math.floor(v / hh), uu = u + h2(row, f.seed, 3) * cw, c = Math.floor(uu / cw), a = uu - c * cw, b = v - row * hh, id = h2(c, row, f.seed), e = Math.min(a, cw - a, b, hh - b);
      if (e < 1.8) return pack(r < 0.3 ? 0x6f9a45 : 0x86ad54, e < 0.8 ? 0.95 : 0.82);
      const ripe = id > 0.84, wat = id < 0.14, k = Math.floor(a) % 4 === 1 && Math.floor(b) % 3 !== 0;
      if (ripe) return pack(k ? 0xe3c558 : 0xc4a23e, 0.95 + r * 0.1);
      if (!wat && (k || (id > 0.42 && r < 0.62))) return pack(id > 0.6 ? 0x74b040 : id > 0.42 ? 0x8cc452 : 0x9acb5c, 0.9 + r * 0.16);
      return pack(b < 6 && a > 8 && a < cw - 14 ? 0xb9dce4 : 0x7fb2c4, 0.95 + (e < 3 ? -0.14 : 0) + n1 * 0.08);
    }
    const pw = 74, ph = 52, row = Math.floor(v / ph), uu = u + h2(row, f.seed, 4) * pw, c = Math.floor(uu / pw), a = uu - c * pw, b = v - row * ph, id = h2(c, row, f.seed + 9), e = Math.min(a, pw - a, b, ph - b);
    if (e < 2) return pack(e < 1 ? 0x5f8a44 : 0x8db45e, 0.95 + r * 0.1);
    if (f.ind === 'Cattle' && id < 0.7) return pack(0x86b558, 0.94 + (n1 - 0.5) * 0.25 + (r < 0.06 ? 0.1 : 0)); // pasture
    const cr = CROPS[f.ind === 'Spice' ? [6, 7, 5, 4][(id * 4) | 0] : (id * 6) | 0], along = id * 7 % 1 < 0.5 ? a : b, q = Math.floor(along) % 4;
    return pack(q === 0 ? cr[1] : r < 0.22 ? cr[2] : cr[0], 0.95 + r * 0.08);
  }

  // Mountains: overlapping peaks painted onto the ground (so armies and caravans walk over them), back to front. Each peak has a lit
  // west face and a dark east face along a crooked ridge, gullies running down from the summit, scree at the foot and snow on top
  // where it is high or cold. A tile decides its own peak, and only where nothing but mountain is around, so chunks agree.
  const vn = (a, s) => { const i = Math.floor(a), f = a - i, u = f * f * (3 - 2 * f); return h2(i, s, 17) * (1 - u) + h2(i + 1, s, 17) * u; };
  const ROCK = [0x453f3c, 0x5a524c, 0x71675d, 0x8b8072, 0xa69986, 0xc0b39c, 0xd8ccb4], SNOW = [0x8ba0b8, 0xa6b9cc, 0xc3d2e0, 0xdfe8f0, 0xf2f6fa, 0xffffff, 0xffffff];
  function peakOf(tx, ty, farms, built) {
    const N = world.size; if (tx < 1 || ty < 1 || tx >= N - 1 || ty >= N - 1) return null;
    const t = world.tiles[ty][tx], i = ty * N + tx; if (t < T.MOUNTAIN) return null;
    const r = h2(i, 3, 101), hg = clamp((world.height[i] - mtnLo) / (mtnHi - mtnLo)), sd = (i * 7 + world.seed) | 0; if (r > 0.86) return null;
    const x = (tx + 0.5 + (h2(i, 4, 101) - 0.5) * 0.7) * A, y = (ty + 0.7 + (h2(i, 5, 101) - 0.5) * 0.95) * A; let k = 1;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = tx + a, Y = ty + b, j = Y * N + X; if (built.has(j) || world.river[j] || farms.has(j)) return null; if (world.tiles[Y][X] < T.MOUNTAIN) k = Math.min(k, a && b ? 0.75 : 0.5); }
    let h = (30 + hg * 34 + h2(i, 6, 101) * 34) * k, w = h * (0.72 + h2(i, 7, 101) * 0.3);
    for (const [a, b] of [[0, -h], [-w * 0.5, -h * 0.5], [w * 0.5, -h * 0.5], [-w, 0], [w, 0]]) { const X = clamp(Math.floor((x + a) / A), 0, N - 1), Y = clamp(Math.floor((y + b) / A), 0, N - 1), j = Y * N + X; if (built.has(j) || world.river[j] || farms.has(j) || world.tiles[Y][X] <= T.SHALLOW) { h *= 0.5; w *= 0.5; break; } }
    return { x, y, h, w, sd, snow: t === T.SNOW ? 0.12 + h2(i, 8, 101) * 0.2 : 1.12 - hg * 0.5 - h / 330 };
  }
  function peaks(tx0, ty0, ox, oy, land, farms) {
    const list = [], built = builtTiles();
    for (let ty = ty0 - 1; ty < ty0 + CH + 3; ty++) for (let tx = tx0 - 2; tx < tx0 + CH + 2; tx++) { const p = peakOf(tx, ty, farms, built); if (p) list.push(p); }
    list.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const p of list) {
      const { h, w, sd } = p, rid = (t) => (vn(t * 4.5, sd) - 0.5) * 0.62 * (1 - t); // where the ridge runs, as a share of the half width
      for (let x = Math.max(0, Math.floor(p.x - w - ox)); x <= Math.min(S - 1, p.x + w - ox); x++) {
        const wx = x + ox, u = (wx + 0.5 - p.x) / w, au = Math.abs(u); if (au >= 1) continue;
        const crest = h * Math.min(1, (1 - Math.pow(au, 0.88)) + (vn(wx / 5, sd + 1) - 0.5) * 0.16 * Math.min(1, au * 5) * (1 - au)), foot = (1 - au * au) * h * 0.1;
        for (let y = Math.max(0, Math.ceil(p.y - crest - oy)); y <= Math.min(S - 1, p.y + foot - oy); y++) {
          const q = y * S + x; if (land[q] !== 1) continue; const wy = y + oy, up = p.y - wy, t = clamp(up / h), by = (B[(wy & 3) * 4 + (wx & 3)] + 0.5) / 16, e = (up + foot) / (h * 0.2);
          if (e < by * (0.6 + vn(wx / 6, sd + 2) * 0.8)) continue; // the foot runs out into scree
          const wide = 1 - t + 0.06, s = u / wide, lit = u < rid(t), g = vn(s * 4.6 + t * 1.2 + 40, sd + 3), g2 = vn(s * 4.6 + t * 1.2 + 40.35, sd + 3), slope = (g2 - g) * (lit ? 2.6 : 2.1), fine = (vn(s * 13 + t * 3 + 90, sd + 4) - 0.5) * 0.9;
          let v = (lit ? 4.5 : 1.7) + slope + fine + (t - 0.4) * 0.8; if (Math.abs(u - rid(t)) * w < 1.1) v = 5.6; // the sharp edge of the ridge
          const top = up > crest - 1.3, sn = t > p.snow + (g - 0.5) * 0.42 + (lit ? 0 : 0.07), pal = sn ? SNOW : ROCK, c = clamp(Math.floor(v + (by - 0.5) * 0.7), sn && lit ? 3 : 0, 6);
          G[q] = pack(top ? (sn ? 0x7c90a8 : 0x3b3532) : pal[c], 1);
        }
      }
    }
    return (x, y) => list.some(p => { const u = Math.abs(x - p.x) / p.w, up = p.y - y; return u < 1 && up > p.h * 0.16 && up < p.h * (1 - u) + 2; }); // is this spot on the steep part of a peak?
  }

  // Trees, bushes, rocks, haystacks... outside the towns; every spot is decided by its own tile, so chunks agree
  function wild(tx0, ty0, plans, farms, ox, oy, dab, way, onPeak) {
    const N = world.size, built = builtTiles();
    const spots = [];
    for (let ty = ty0 - 1; ty <= ty0 + CH + 1; ty++) for (let tx = tx0 - 1; tx <= tx0 + CH; tx++) {
      if (tx < 0 || ty < 0 || tx >= N || ty >= N) continue;
      const i = ty * N + tx, t = world.tiles[ty][tx]; if (t <= T.SHALLOW || built.has(i)) continue;
      const farm = farms.get(i), cold = snowNear(tx, ty), hot = hotNear(tx, ty);
      const step = t === T.FOREST ? 11 : t === T.PLAIN ? 14 : 18;
      for (let gy = 0; gy < A; gy += step) for (let gx = 0; gx < A; gx += step) {
        const q = gy * A + gx, r = h2(i, q, 71), x = tx * A + gx + h2(i, q, 72) * step, y = ty * A + gy + h2(i, q, 73) * step, k = h2(i, q, 74), s = i * 131 + q;
        if (wetness(x, y) > 0.35) continue;
        if (river(x, y, 5) || onPeak(x, y)) continue;
        let kind = null;
        if (farm) { if (r < 0.012) kind = 'hay'; else if (r < 0.018) kind = 'scare'; else if (r < 0.03) kind = 'poplar'; }
        else if (t === T.FOREST || t === T.PLAIN) {
          const cover = treeCover(clamp(tx + (gx > 32 ? 1 : gx < 16 ? -1 : 0), 0, N - 1), clamp(ty + (gy > 32 ? 1 : gy < 16 ? -1 : 0), 0, N - 1)) * 0.4 + treeCover(tx, ty) * 0.6;
          const mixn = gridNoise(gen.c, tx + 0.5, ty + 0.5), burnt = t === T.FOREST ? burntShare(i) : 0;
          if (r < cover * 0.92) kind = cold ? (k < 0.75 ? 'snowspruce' : 'spruce') : hot ? (k < 0.5 ? 'dry' : k < 0.8 ? 'oak' : 'palm') : mixn < 0.36 ? (k < 0.5 ? 'pine' : k < 0.82 ? 'spruce' : k < 0.94 ? 'birch' : 'dead') : mixn < 0.62 ? (k < 0.42 ? 'oak' : k < 0.66 ? 'beech' : k < 0.78 ? 'birch' : k < 0.9 ? 'pine' : k < 0.95 ? 'gold' : 'dead') : (k < 0.34 ? 'beech' : k < 0.56 ? 'maple' : k < 0.72 ? 'gold' : k < 0.88 ? 'oak' : k < 0.95 ? 'cherry' : 'birch');
          else if (burnt > 0.15 && r < 0.6) kind = k < 0.5 ? 'char' : k < 0.75 ? 'burnt' : null;
          else if (t === T.FOREST) { if (k < 0.3) kind = 'fern'; else if (k < 0.45) kind = 'bush'; else if (k < 0.52) kind = 'shroom'; else if (k < 0.57) kind = 'log'; else if (k < 0.62) kind = 'rock'; else if (k < 0.65) kind = 'stump'; }
          else if (r < 0.05) kind = k < 0.2 ? 'oak' : k < 0.36 ? 'birch' : k < 0.44 ? 'cherry' : k < 0.5 ? 'apple' : k < 0.8 ? 'bush' : 'rock';
          if (!kind || kind === 'fern') for (let j = 0; j < (t === T.PLAIN ? 3 : 1); j++) { // tufts and flowers right on the ground
            const X = x + (h2(s, j, 81) - 0.5) * 12, Y = y + (h2(s, j, 82) - 0.5) * 12, m = h2(s >> 4, j, 83), fl = h2(i, j, 84) < 0.4 && m < 0.55;
            if (wetness(X, Y) > 0.4) continue;
            if (fl) { const c = [0xf4f0e4, 0xf0cf4a, 0xd85a6a, 0x9a74c8, 0x6a9ae0][(h2(i, 3, 85) * 5) | 0]; dab(X, Y, c, 1); dab(X + 3, Y + 1, c, 0.95); dab(X + 1, Y + 3, c, 1); dab(X, Y + 1, 0x4f8a3e, 1); }
            else { dab(X, Y, 0x4f8238, 1); dab(X, Y - 1, 0x86b456, 1); dab(X + 2, Y, 0x5a8f40, 1); dab(X + 2, Y - 1, 0x9ac268, 1); dab(X + 1, Y - 2, 0x9ac268, 1); }
          }
        } else if (t === T.DESERT) kind = r < 0.05 ? 'cactus' : r < 0.1 ? 'sandrock' : r < 0.115 ? 'dead' : null;
        else if (t === T.BEACH) kind = r < 0.05 ? (cold ? 'spruce' : gridNoise(gen.d, tx, ty) > 0.5 ? 'palm' : k < 0.5 ? 'pine' : 'bush') : r < 0.09 ? 'rock' : null;
        else if (t === T.SNOW) kind = r < 0.14 ? 'snowspruce' : r < 0.2 ? 'snowrock' : null;
        else if (t === T.MOUNTAIN) kind = r < 0.09 ? 'rock' : r < 0.25 ? (k < 0.85 ? 'spruce' : 'dead') : null;
        if (kind) spots.push([kind, s, x, y]);
      }
    }
    spots.sort((a, b) => a[3] - b[3]);
    for (const [kind, s, x, y] of spots) { let ok = true; for (const p of plans) if ((p.harbor && TownHarbor.near(p, x, y)) || (p.c.castle && TownCastle.close(p.c, x, y, 24)) || (p.mid && Math.abs(x - p.mid[0]) < p.mid[2] && Math.abs(y - p.mid[1]) < p.mid[3]) || (Math.abs(x - p.plaza.x) < 36 && Math.abs(y - p.plaza.y) < 28)) { ok = false; break; } if (!ok || way.some(q => Math.abs(q[0] - x) < 9 && Math.abs(q[1] - y) < 9)) continue; const sp = Flora.put(kind, s, x, y); if (sp.h > 8) fillShadow(ovalAt(x + sp.shadow * 0.8, y - 1, sp.shadow, sp.shadow * 0.45), ox, oy); }
  }
  const near = (x, y, f) => { const N = world.size; for (let dy = -2; dy <= 2; dy += 2) for (let dx = -2; dx <= 2; dx += 2) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < N && Y < N && f(world.tiles[Y][X])) return true; } return false; };
  const snowNear = (x, y) => near(x, y, t => t === T.SNOW), hotNear = (x, y) => near(x, y, t => t === T.DESERT);

  // Surf: four pictures of foam rolling up the shore (distance to land in pixels, 10 at most)
  function surf(land) {
    const D = new Uint8Array(S * S).fill(99), q = []; let any = false;
    for (let p = 0; p < S * S; p++) if (land[p]) D[p] = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = y * S + x; if (x) D[p] = Math.min(D[p], D[p - 1] + 1); if (y) D[p] = Math.min(D[p], D[p - S] + 1); }
    for (let y = S - 1; y >= 0; y--) for (let x = S - 1; x >= 0; x--) { const p = y * S + x; if (x < S - 1) D[p] = Math.min(D[p], D[p + 1] + 1); if (y < S - 1) D[p] = Math.min(D[p], D[p + S] + 1); if (D[p] > 0 && D[p] < 14) any = true; }
    if (!any) return null;
    const out = [];
    for (let fr = 0; fr < 4; fr++) {
      const buf = new Uint32Array(S * S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = y * S + x, d = D[p]; if (d < 1 || d > 13) continue; const wob = h2(x >> 3, y >> 3, 91) * 4, r = (d + fr * 2 + wob) % 8; if (d <= 1 || (r < 1.4 && h2(x, y, fr) < 0.85 - d * 0.045)) buf[p] = d <= 1 ? 0xf0fbf6ee : 0xd0f4ecdc; }
      const cv = document.createElement('canvas'); cv.width = cv.height = S; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buf.buffer), S, S), 0, 0); out.push(cv);
    }
    return out;
  }

  // ---- keeping the chunks on screen up to date ----
  let checkedYear = -1, checkedAt = 0, stamp = 0;
  function visible() { const s = cam.scale, W = canvas.width / 2 / s, H = canvas.height / 2 / s, n = Math.ceil(world.size / CH); return { x0: clamp(Math.floor((cam.x - W) / CH), 0, n - 1), x1: clamp(Math.floor((cam.x + W) / CH), 0, n - 1), y0: clamp(Math.floor((cam.y - H) / CH), 0, n - 1), y1: clamp(Math.floor((cam.y + H) / CH), 0, n - 1) }; }
  function update(ms) { // paint missing or outdated chunks for at most about `ms` milliseconds; true when all are there
    ready(); if (chunks.state !== state) { chunks.clear(); chunks.state = state; }
    const v = visible(), t0 = performance.now(), todo = []; stamp++;
    const recheck = checkedYear !== state.year && t0 - checkedAt > 500; if (recheck) { checkedYear = state.year; checkedAt = t0; }
    for (let y = v.y0; y <= v.y1; y++) for (let x = v.x0; x <= v.x1; x++) {
      const key = y * 1024 + x; let ch = chunks.get(key); if (ch) { ch.used = stamp; if (recheck || ch.look) { const sg = signature(x, y); ch.look = false; ch.old = sg !== ch.sig; } }
      if (!ch || ch.old) todo.push([ch ? 1 : 0, Math.hypot((x + 0.5) * CH - cam.x, (y + 0.5) * CH - cam.y), x, y, key]);
    }
    todo.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let done = 0;
    for (const [, , x, y, key] of todo) {
      if (done && performance.now() - t0 > ms) break;
      let ch = chunks.get(key); if (!ch) { ch = {}; chunks.set(key, ch); }
      ch.sig = signature(x, y); paint(x, y, ch); ch.old = false; ch.used = stamp; done++;
    }
    const cap = Math.max(60, (v.x1 - v.x0 + 1) * (v.y1 - v.y0 + 1) * 1.6);
    if (chunks.size > cap) { const l = [...chunks].sort((a, b) => a[1].used - b[1].used); for (let k = 0; k < chunks.size - cap && k < l.length; k++) if (l[k][1].used !== stamp) chunks.delete(l[k][0]); }
    for (const ch of chunks.values()) if (ch.used !== stamp) ch.look = true; // check again when it comes back on screen
    return done >= todo.length;
  }
  function draw(layer, now) { // 'g' ground, 'o' objects, 'surf'
    const v = visible(), s = cam.scale, bx = canvas.width / 2 - cam.x * s, by = canvas.height / 2 - cam.y * s, z = CH * s, fr = Math.floor(now / 420) % 4;
    ctx.imageSmoothingEnabled = false;
    for (let y = v.y0; y <= v.y1; y++) for (let x = v.x0; x <= v.x1; x++) { const ch = chunks.get(y * 1024 + x); if (!ch || !ch.g) continue; const pic = layer === 'surf' ? ch.surf && ch.surf[3 - fr] : ch[layer]; if (!pic) continue; const X = Math.round(bx + x * z), Y = Math.round(by + y * z); ctx.drawImage(pic, X, Y, Math.round(bx + (x + 1) * z) - X, Math.round(by + (y + 1) * z) - Y); }
  }
  return { update, draw, wet, wetness, river, ready, visible, chunks, hexOf, CH };
})();
