// ---------- Farm: how the farmland around the towns is laid out (LOD 2-5) ----------
// TownPlan.farmland() says which tiles are fields; Farm turns them into a countryside. The land of a town is cut into blocks by
// farm lanes and, every other time, an irrigation canal; a block has one character (rice paddies at one stage of the season,
// strips of crops, a kitchen garden, pasture, orchard, rows of spice bushes) and like blocks lie together. Blocks consist of
// cells, and a cell is a field only when all of it fits: never half a field cut off by a road, a river, a wood or a town.
// Everything follows from fixed hashes of the town and the cell. Units: art pixels (64 per tile). Render-only.
const Farm = (() => {
  const A = TOWN_ART, { h2, pack } = Pix3D, BW = 250, BH = 178, LANE = 5, WAY = 9, PW = BW - LANE, PH = BH - WAY;
  const [PADDY, STRIP, GARDEN, PASTURE, ORCHARD, SPICE] = [1, 2, 3, 4, 5, 6];
  const smooth = (x, y, s) => { const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (h2(X, Y, s) * (1 - u) + h2(X + 1, Y, s) * u) * (1 - v) + (h2(X, Y + 1, s) * (1 - u) + h2(X + 1, Y + 1, s) * u) * v; };
  const perTown = () => { const m = new Map(); return { of: (seed) => m.get(seed) || m.set(seed, new Map()).get(seed), drop: (seed) => m.delete(seed), clear: () => m.clear() }; };
  const axes = new Map(), towns = new Map(), things = perTown(), yards = perTown(), serves = perTown(), nets = new Map(); let regions = new Map(), forWorld = null, forBuilt = null, forFarms = null;
  function fresh() { // what is remembered of a town's fields holds until the land around them changes (roads and towns grow)
    const b = builtTiles(), f = TownPlan.farmland(); if (forWorld === world && b === forBuilt && f === forFarms) return;
    const N = world.size, all = forWorld !== world, touched = []; if (all) { steads.clear(); moved = 0; axes.clear(); towns.clear(); cur = null; for (const m of [things, yards, serves]) m.clear(); }
    if (!all && b !== forBuilt) { for (const i of b) if (!forBuilt.has(i)) touched.push(i); for (const i of forBuilt) if (!b.has(i)) touched.push(i); }
    if (all || f !== forFarms) {
      if (!all) { for (const [i, g] of f) { const o = forFarms.get(i); if (!o || o.seed !== g.seed || o.ind !== g.ind || o.wet !== g.wet) touched.push(i); } for (const i of forFarms.keys()) if (!f.has(i)) touched.push(i); }
      regions = new Map(); for (const [i, g] of f) { let r = regions.get(g.seed); if (!r) regions.set(g.seed, r = { f: g, tiles: [], x0: 1e9, y0: 1e9, x1: 0, y1: 0 }); r.tiles.push(i); const x = i % N, y = (i / N) | 0; r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y); }
    }
    if (touched.length) for (const [seed, r] of regions) if (touched.some(i => { const x = i % N, y = (i / N) | 0; return x >= r.x0 - 5 && x <= r.x1 + 5 && y >= r.y0 - 5 && y <= r.y1 + 5; })) { for (const m of [things, yards, serves]) m.drop(seed); epoch.set(seed, (epoch.get(seed) || 0) + 1); }
    forWorld = world; forBuilt = b; if (forFarms !== f) nearAt = new Map(); forFarms = f; cur = null;
  }
  // What is known of the farmland of one town: asked for every pixel, so the last one is kept at hand and nothing is looked up by text.
  // epoch = counted up when the land around it has changed: what the blocks remember (`ok`: 1 field, 2 none, by cell) is then worked out anew
  const epoch = new Map(); let cur = null;
  function town(f) { if (cur && cur.seed === f.seed && cur.ind === f.ind) return cur; const k = f.seed + '_' + f.ind; let t = towns.get(k); if (!t) towns.set(k, t = { seed: f.seed, ind: f.ind, blocks: new Map(), shifts: new Map(), ep: 0 }); t.ep = epoch.get(f.seed) || 0; return cur = t; }
  const remember = (tw, b) => { if (b.ep !== tw.ep) { b.ep = tw.ep; b.raw.fill(0); b.ok.fill(0); } };
  // the fields of a town run at their own slight angle and bend with the land
  let axSeed = null, axLast = null;
  function axis(seed) { if (axLast && axSeed === seed) return axLast; let a = axes.get(seed); if (!a) { const an = (h2(seed, 1) - 0.5) * 0.7; axes.set(seed, a = { c: Math.cos(an), s: Math.sin(an), p: h2(seed, 2) * 6.28 }); } axSeed = seed; axLast = a; return a; }
  const bendU = (y, p) => Math.sin(y * 0.011 + p) * 13, bendV = (x, p) => Math.sin(x * 0.0125 + p * 2) * 12 + Math.sin(x * 0.031 + p) * 3;
  function toMap(seed, u, v) { const a = axis(seed); let x = u * a.c - v * a.s, y = u * a.s + v * a.c; for (let k = 0; k < 5; k++) { const U = u - bendU(y, a.p), V = v - bendV(x, a.p); x = U * a.c - V * a.s; y = U * a.s + V * a.c; } return [x, y]; }

  let lastB = null, lastT = null, lastR = 0, lastS = 0, shiftT = null; // the last block and row asked for: the next pixel lies nearly always in the same ones
  function block(f, c, r) {
    const tw = town(f); if (lastT === tw && lastB.c === c && lastB.r === r) return lastB; lastT = tw; return lastB = blockOf(f, tw, c, r);
  }
  function blockOf(f, tw, c, r) {
    const key = (c + 9000) * 20000 + r + 9000; let b = tw.blocks.get(key); if (b) return b;
    const n = smooth(c / 1.8, r / 1.8, f.seed + 5), h = h2(c, r, f.seed + 6), sd = (Math.imul(c, 7919) ^ Math.imul(r, 104729) ^ f.seed) | 0;
    let kind = f.ind === 'Rice' ? (h < 0.82 ? PADDY : h < 0.92 ? GARDEN : STRIP) : f.ind === 'Orchard' ? (h < 0.72 ? ORCHARD : h < 0.86 ? GARDEN : PASTURE) : f.ind === 'Corn' ? (h < 0.72 ? STRIP : h < 0.84 ? GARDEN : PASTURE) : f.ind === 'Sheep' || f.ind === 'Horse' ? (h < 0.82 ? PASTURE : h < 0.92 ? STRIP : GARDEN) : f.ind === 'Vine' || f.ind === 'Tea' ? (h < 0.8 ? SPICE : h < 0.92 ? GARDEN : ORCHARD) : f.ind === 'Olive' || f.ind === 'Mulberry' ? (h < 0.8 ? ORCHARD : h < 0.92 ? GARDEN : STRIP) : f.wet && n < (f.ind === 'Grain' ? 0.6 : 0.3) ? PADDY : f.ind === 'Cattle' && h < 0.6 ? PASTURE : f.ind === 'Spice' && h < 0.55 ? SPICE : h < 0.56 ? STRIP : h < 0.72 ? GARDEN : h < 0.85 ? PASTURE : ORCHARD;
    b = { kind, ind: f.ind, sd, c, r, stage: 0, U: null, V: null, ep: tw.ep, raw: new Uint8Array(96), ok: new Uint8Array(96), mid: new Int32Array(96) }; // (cells: row j x 12 + column i)
    const cut = (len, n2, j, s) => { const l = [0]; for (let k = 1; k < n2; k++) l.push((k + (h2(s, k, 8) - 0.5) * j) * len / n2); l.push(len); return l; };
    if (kind === PADDY) { const q = h2(sd, 9); b.stage = q < 0.12 ? 0 : q < 0.36 ? 1 : q < 0.68 ? 2 : q < 0.8 ? 3 : q < 0.94 ? 4 : 5; b.V = cut(PH, 5, 0.35, sd); b.U = b.V.map((_, k) => cut(PW, 4 + (h2(sd, k, 10) * 2 | 0), 0.55, sd + k * 31)); }
    else if (kind === STRIP) { b.tall = h2(sd, 11) < 0.45; b.V = b.tall ? cut(PH, 3, 0, sd) : cut(PH, 6, 0.5, sd); b.U = b.V.map(() => (b.tall ? cut(PW, 8, 0.5, sd) : cut(PW, 4, 0, sd))); }
    else if (kind === GARDEN) { b.V = cut(PH, 5, 0.2, sd); b.U = b.V.map((_, k) => cut(PW, 6, 0.3, sd + k * 17)); }
    else { b.V = cut(PH, 3, 0, sd); b.U = b.V.map(() => cut(PW, 4, 0, sd)); }
    tw.blocks.set(key, b); return b;
  }
  // may a field lie here? (open land of this town, clear of roads, rivers and houses)
  function open(x, y, seed) {
    const N = world.size, tx = Math.floor(x / A), ty = Math.floor(y / A); if (tx < 1 || ty < 1 || tx >= N - 1 || ty >= N - 1) return false;
    const i = ty * N + tx; if (world.tiles[ty][tx] !== T.PLAIN) return false; const o = near(tx, ty); if (o && o.seed !== seed) return false; // (the ground between two towns' fields belongs to one of them: `near`)
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { // roads run from tile middle to tile middle
      const j = i + b * N + a; if (!state.roadTiles.has(j)) { if (!a && !b && forBuilt.has(j)) return false; continue; } const px = x - (tx + a + 0.5) * A, py = y - (ty + b + 0.5) * A; if (px * px + py * py < 400) return false;
      for (const [dx, dy] of DIRS8) if (state.roadTiles.has(j + dy * N + dx)) { const l2 = A * A * (dx * dx + dy * dy), t = (px * dx + py * dy) * A / l2; if (t > 0 && t < 1) { const ex = px - dx * A * t, ey = py - dy * A * t; if (ex * ex + ey * ey < 400) return false; } }
    }
    return !TownGround.river(x, y, 9);
  }
  // Every field belongs to a farm: one block in two has a farmstead in the first of its corners that is all farmland, and a cell is a field only
  // when there is a farmstead in its block or one next to it, or houses of the village or town close by
  const YW = 78, YH = 60;
  // Farmsteads are remembered: one stays in its corner as long as the land there is farmed, a new one is built up, one that has lost its land is
  // left to fall down (the same stages as every other house: Homes.farm). town -> block -> { p, q, m }, m as for the tiles; null = seen, had none
  const steads = new Map(); let moved = 0;
  function remind(f, b, y) {
    let l = steads.get(f.seed); if (!l) steads.set(f.seed, l = new Map()); const key = b.c + '_' + b.r, had = l.get(key), up = had && !(had.m && had.m[1] === HOME_LEFT);
    if (had === undefined) l.set(key, y && { p: y.p, q: y.q, m: null }); else if (y && !up) { l.set(key, { p: y.p, q: y.q, m: [state.year, HOME_UP, had ? homeWear(had.m, state.year) : 1, 0] }); moved++; }
    else if (!y && up) { had.m = [state.year, HOME_LEFT, had.m ? homeWear(had.m, state.year) : 0, 0]; moved++; }
  }
  function yardOf(f, b) {
    remember(town(f), b); if (b.yep === b.ep && b.yard !== undefined) return b.yard; const key = b.c + '_' + b.r, mem = yards.of(f.seed); let y = null; const was = steads.get(f.seed)?.get(key), kept = was ? (was.p ? 1 : 0) + (was.q ? 2 : 0) : -1;
    if (((b.c + b.r) & 1) === 0 || h2(b.sd, 7) < 0.25) for (let q = kept < 0 ? 0 : -1; q < 4 && !y; q++) { const k = q < 0 ? kept : (q + (h2(b.sd, 12) * 4 | 0)) & 3, p0 = k & 1 ? PW - YW : 0, q0 = k & 2 ? PH - YH : 0; if ([[8, 8], [70, 8], [8, 52], [70, 52]].every(([p, v]) => { const j = find(b.V, q0 + v); return rawOk(f, b, find(b.U[j], p0 + p), j); })) y = { p: p0, q: q0 }; }
    remind(f, b, y); mem.set(key, y); b.yep = b.ep; b.yard = y; return y;
  }
  const yardAt = (f, c, r) => !!yardOf(f, block(f, c, r));
  // How much of its block hangs together with this cell (0-1, 1 with a farmstead on it)? A scrap beyond a road or a brook, one bed or one strip, is worth nobody's way
  function partOf(f, b, i, j) {
    remember(town(f), b); if (b.pep !== b.ep) { b.pep = b.ep; b.part = null; } if (!b.part) {
      const l = new Float32Array(96), seen = new Uint8Array(96), y = yardOf(f, b), size = (I, J) => (b.U[J][I + 1] - b.U[J][I]) * (b.V[J + 1] - b.V[J]) / (PW * PH), has = (I, J) => J >= 0 && J < b.V.length - 1 && I >= 0 && I < b.U[J].length - 1 && !seen[J * 12 + I] && rawOk(f, b, I, J);
      for (let J = 0; J < b.V.length - 1; J++) for (let I = 0; I < b.U[J].length - 1; I++) { if (!has(I, J)) continue; const q = [[I, J]]; seen[J * 12 + I] = 1; let n = 0; for (let k = 0; k < q.length; k++) { const [a, c] = q[k]; n += size(a, c); const u0 = b.U[c][a], u1 = b.U[c][a + 1]; for (const [A2, C] of [[a - 1, c], [a + 1, c]]) if (has(A2, C)) { seen[C * 12 + A2] = 1; q.push([A2, C]); } for (const C of [c - 1, c + 1]) if (C >= 0 && C < b.V.length - 1) for (let A2 = 0; A2 < b.U[C].length - 1; A2++) if (b.U[C][A2] < u1 - 4 && b.U[C][A2 + 1] > u0 + 4 && has(A2, C)) { seen[C * 12 + A2] = 1; q.push([A2, C]); } if (y && u0 < y.p + YW && u1 > y.p && b.V[c] < y.q + YH && b.V[c + 1] > y.q) n = 1; }
        for (const [a, c] of q) l[c * 12 + a] = n; } b.part = l; }
    return b.part[j * 12 + i];
  }
  function served(f, b, x, y, part) {
    const key = b.c + '_' + b.r, mem = serves.of(f.seed); let s = mem.get(key);
    if (s === undefined) { s = yardAt(f, b.c, b.r) || yardAt(f, b.c - 1, b.r) || yardAt(f, b.c + 1, b.r); for (const d of [-1, 1]) if (!s) { const c = Math.floor((b.c * BW + BW / 2 - shift(f, b.r) + shift(f, b.r + d)) / BW); s = yardAt(f, c, b.r + d); } mem.set(key, s); }
    if (s && part > 0.24) return true; if (part < 0.09) return false; const c = f.city, N = world.size; for (let k = 0; k < c.size && k < c.footprint.length; k++) if (Math.hypot((c.footprint[k] % N + 0.5) * A - x, (((c.footprint[k] / N) | 0) + 0.5) * A - y) < 210) return true; return false;
  }
  function cellOk(f, b, i, j) {
    const e = j * 12 + i; remember(town(f), b); if (b.ok[e]) return b.ok[e] === 1; if (!rawOk(f, b, i, j)) { b.ok[e] = 2; return false; }
    const m = toMap(f.seed, b.c * BW + LANE - shift(f, b.r) + (b.U[j][i] + b.U[j][i + 1]) / 2, b.r * BH + WAY + (b.V[j] + b.V[j + 1]) / 2), k = served(f, b, m[0], m[1], partOf(f, b, i, j)); b.ok[e] = k ? 1 : 2; return k;
  }
  function rawOk(f, b, i, j) {
    const e = j * 12 + i; remember(town(f), b); if (b.raw[e]) return b.raw[e] === 1;
    const u0 = b.c * BW + LANE - shift(f, b.r) + b.U[j][i], u1 = u0 + b.U[j][i + 1] - b.U[j][i], v0 = b.r * BH + WAY + b.V[j], v1 = v0 + b.V[j + 1] - b.V[j], N = world.size, m = toMap(f.seed, (u0 + u1) / 2, (v0 + v1) / 2), t = forFarms.get(Math.floor(m[1] / A) * N + Math.floor(m[0] / A));
    b.mid[e] = Math.floor(m[1] / A) * N + Math.floor(m[0] / A); let k = !!t && t.seed === f.seed; for (let q = 0; q < 9 && k; q++) { const p = toMap(f.seed, u0 + 2 + (u1 - u0 - 4) * (q % 3) / 2, v0 + 2 + (v1 - v0 - 4) * ((q / 3) | 0) / 2); if (!open(p[0], p[1], f.seed)) k = false; }
    b.raw[e] = k ? 1 : 2; return k;
  }
  const shift = (f, r) => { const tw = town(f); if (shiftT === tw && lastR === r) return lastS; const m = tw.shifts; let v = m.get(r); if (v === undefined) m.set(r, v = h2(r, f.seed, 3) * BW); shiftT = tw; lastR = r; return lastS = v; }, find = (l, v) => { let k = 0; while (k < l.length - 2 && v >= l[k + 1]) k++; return k; };

  // Fields that are being cleared or have been given up cover only part of their tiles, in ragged patches: is this spot still (or already) field?
  // (every field goes by the tile its middle lies on: the tiles under it are not all at the same point, and it would be cut along their edges)
  let ahead = 0; const share = (b, i, j) => { const t = forFarms.get(b.mid[j * 12 + i]); return !t ? 0 : !ahead ? t.q : t.m && t.m[1] === HOME_LEFT ? (ahead === 2 ? 0 : t.q) : Math.max(5, t.q); }; // (for canals: they are dug before the fields are laid, and 2 = as it will be when those given up are gone)
  const bare = (q, x, y) => { q = q < 0 ? undefined : q; return q === undefined || q > 15 ? 0 : (h2(x >> 3, y >> 3, 65) * 0.55 + h2(x >> 1, y >> 1, 64) * 0.45) * 16 - q; }; // > 0: grass, just below: weeds
  // A new field of rice, corn, beds or spice is made furrow by furrow, from one side of its cell to the other: grass -> broken soil (mud in a paddy) -> sown.
  // P.t = how far across the furrows a point lies (0-1), `broken` / `sown` = how far the work has come at a share q (0-16) of the tile. `tilling` gives the people who do it (townlife.js) their places
  const TILLED = new Set([PADDY, STRIP, GARDEN, SPICE]), broken = (q) => Math.min(1, q / 11), sown = (q) => Math.max(0, (q - 5) / 10);
  const own = (x, y) => forFarms.get(Math.floor(y / A) * world.size + Math.floor(x / A));
  // Where in the farmland is this point? Fills `P` and returns true when a field, a lane or a canal is there
  const P = { b: null, i: 0, j: 0, s: 16,  a: 0, d: 0, w: 0, h: 0, p: 0, q: 0, way: 0, g: 0, u: 0, v: 0, yard: false, come: false, half: -1, t: 0 };
  function at(f, x, y) {
    const ax = axis(f.seed), u = x * ax.c + y * ax.s + bendU(y, ax.p), v = -x * ax.s + y * ax.c + bendV(x, ax.p), r = Math.floor(v / BH), qv = v - r * BH, uu = u + shift(f, r), c = Math.floor(uu / BW), qu = uu - c * BW;
    P.u = u; P.v = v; P.way = 0; P.yard = P.come = false; P.half = P.t = -1;
    if (qv < WAY) { // between two rows of blocks: a canal or a lane, where there is a field on either side
      const up = side(f, r - 1, u, PH - 2), dn = side(f, r, u, 2); if (!up && !dn) return false; P.way = (r & 1) === 0 && f.wet ? 2 : 1; P.g = qv; P.a = u; P.b = dn || up; P.s = Math.max(up ? sideQ(f, r - 1, u, PH - 2) : 0, dn ? sideQ(f, r, u, 2) : 0); const e0 = uu - c * BW, u1 = u + shift(f, r - 1), e1 = u1 - Math.floor(u1 / BW) * BW; P.cross = (dn && e0 < LANE + 1) || (up && e1 < LANE + 1); return true;
    }
    const b = block(f, c, r);
    if (qu < LANE) { const q = qv - WAY, o = block(f, c - 1, r), jb = find(b.V, q), jo = find(o.V, q), io = o.U[jo].length - 2, k0 = cellOk(f, b, 0, jb), k1 = cellOk(f, o, io, jo); if (!k0 && !k1) return false; P.way = 3; P.s = Math.max(k0 ? share(b, 0, jb) : 0, k1 ? share(o, io, jo) : 0); P.g = qu; P.a = v; P.b = b; return true; }
    P.b = b; P.p = qu - LANE; P.q = qv - WAY; const j = P.j = find(b.V, P.q), U = b.U[j], i = P.i = find(U, P.p); if (!cellOk(f, b, i, j)) return false; P.s = share(b, i, j);
    P.a = P.p - U[i]; P.d = P.q - b.V[j]; P.w = U[i + 1] - U[i]; P.h = b.V[j + 1] - b.V[j]; const yd = yardOf(f, b); if (yd && P.p >= yd.p && P.p < yd.p + YW && P.q >= yd.q && P.q < yd.q + YH) { P.yard = true; P.yp = P.p - yd.p; P.yq = P.q - yd.q; P.gate = P.yp > 34 && P.yp < 44 && (yd.q ? P.yq > 40 : P.yq < 20); }
    if (!P.yard && TILLED.has(b.kind)) { const t = forFarms.get(b.mid[j * 12 + i]); P.t = b.kind === STRIP && b.tall ? P.a / P.w : P.d / P.h; if (P.s < 16 && t && t.m && (t.m[1] === HOME_UP || t.half !== undefined)) { P.come = t.m[1] === HOME_UP; P.half = P.come ? P.s : t.half; } } return true;
  }
  function side(f, r, u, q) { const uu = u + shift(f, r), c = Math.floor(uu / BW), qu = uu - c * BW, b = block(f, c, r), j = find(b.V, q); return cellOk(f, b, find(b.U[j], Math.max(0, qu - LANE)), j) ? b : null; }

  function sideQ(f, r, u, q) { const uu = u + shift(f, r), c = Math.floor(uu / BW), b = block(f, c, r), j = find(b.V, q); return share(b, find(b.U[j], Math.max(0, uu - c * BW - LANE)), j); }
  // How far the point P is from the edge of its pasture: from the nearest side beyond which there is no more of it
  function penEdge(f) {
    const b = P.b, i = P.i, j = P.j, last = b.U[j].length - 2, on = (I, J) => J >= 0 && J < b.V.length - 1 && I >= 0 && I <= last && cellOk(f, b, I, J) && share(b, I, J) > 7; let e = 99; P.up = false;
    if (P.a < 5 && !on(i - 1, j)) { e = P.a; P.up = true; } if (P.w - P.a < 5 && P.w - P.a < e && !on(i + 1, j)) { e = P.w - P.a; P.up = true; }
    if (P.d < 5 && P.d < e && !on(i, j - 1)) { e = P.d; P.up = false; } if (P.h - P.d < 5 && P.h - P.d < e && !on(i, j + 1)) { e = P.h - P.d; P.up = false; }
    if (e > 5) for (const [I, J, x, y] of [[-1, -1, P.a, P.d], [1, -1, P.w - P.a, P.d], [-1, 1, P.a, P.h - P.d], [1, 1, P.w - P.a, P.h - P.d]]) if (x < 4 && y < 4 && !on(i + I, j + J)) { e = Math.max(x, y); P.up = x > y; } // (round a corner)
    return e;
  }

  // ---- colours ----
  const CROP = [ // [furrow, plant, light, plants stand apart]
    [0xb58f34, 0xd6b34a, 0xecd077, 0], [0xa9b356, 0xc3c96a, 0xd9dd8a, 0], [0x5f8a3c, 0x7bab48, 0x99c560, 0], [0x7a5a3c, 0x8f6c48, 0xa07c55, 0], [0x7a5a3c, 0x5d9a48, 0x86c060, 1], [0x6f8a48, 0x7f98cc, 0xa3b6e0, 0], [0x7a5a3c, 0x7fae48, 0xe08a3a, 1], [0xc2a45a, 0xcfb46c, 0xdec688, 0]];
  // Grass within the farmland is the meadow round it, with the same mottling and in the colour the country has there, only mown shorter and greener (`lush`, 0-1) toward the middle
  // of a pasture or an orchard: painted in a green of its own it lay on the land like a sheet of paper with ruled edges. `pixel` returns MEADOW, whoever paints mixes it (`onMeadow`)
  const BERRY = [0xb084c0, 0xc8483a, 0x4f8a3e, 0xe0a83a], MEADOW = 1, MOWN = [0x8f, 0xb9, 0x5e]; let lush = 0; const grass = (k = 0) => { lush = k; return MEADOW; };
  const onMeadow = (v, base) => { if (v !== MEADOW) return v; if (!lush) return base; const k = lush, m = (c, s) => Math.round(((base >>> s) & 255) * (1 - k) + c * k); return (0xff000000 | m(MOWN[2], 16) << 16 | m(MOWN[1], 8) << 8 | m(MOWN[0], 0)) >>> 0; };
  function rim(f, most) { // how far the point P lies from the nearest edge of its field beyond which there is no more of the block's fields (at most `most`)
    const b = P.b, i = P.i, j = P.j, last = b.U[j].length - 2, on = (I, J) => J >= 0 && J < b.V.length - 1 && I >= 0 && I <= last && cellOk(f, b, I, J) && share(b, I, J) > 7; let e = most;
    if (P.a < e && !on(i - 1, j)) e = P.a; if (P.w - P.a < e && !on(i + 1, j)) e = P.w - P.a; if (P.d < e && !on(i, j - 1)) e = P.d; if (P.h - P.d < e && !on(i, j + 1)) e = P.h - P.d; return e;
  }
  // The colour of one pixel (canvas order), 0 = no field here. r = a random number of the pixel, n1 = smooth noise 0..1.
  // far: the plain colour for the pictures of the distant views (one pixel there covers 8 x 8 of these)
  const iv0 = Math.floor;
  let row = 0; // of the last pixel: 2-62 = when it has its turn as the work goes over the field (morph.js `floor`), 0 = no matter
  function pixel(f, x, y, r, n1, far) {
    row = 0; if (!at(f, x, y)) return 0; if (P.t >= 0 && (P.come || P.s > 15)) row = 2 + Math.floor(P.t * 60); if (P.half >= 0 && (P.come || !(bare(P.s, x, y) > -3))) {
      const t = P.t + (r - 0.5) * 0.05; if (t >= broken(P.half)) return 0; if (t >= sown(P.half)) {
        const wet = P.b.kind === PADDY, across = P.b.kind === STRIP && P.b.tall, z = Math.floor(across ? P.a : P.d) % 4, l = Math.floor(across ? P.v : P.u); if (wet && Math.min(P.a, P.w - P.a, P.d, P.h - P.d) < 1.7) return pack(0x86683f, 0.95 + r * 0.12); // the bund is thrown up first
        if (wet) return smooth(x / 11, y / 5, 83) + r * 0.2 > 0.62 && z !== 0 ? pack(0x6c8688, 0.97 + r * 0.06) : pack(z === 0 ? 0x57432e : 0x6b5338, 0.95 + r * 0.1); // mud, with water standing in it
        return pack(z === 0 ? 0x5f452d : z === 1 ? 0x8f6d49 : 0x7a5a3c, 0.93 + r * 0.12 + (h2(l >> 1, z, P.b.sd) < 0.12 ? 0.12 : 0));
      }
    }
    const gone = P.come ? 0 : bare(P.s, x, y); if (P.b.kind === PASTURE && !P.way && !P.yard && !far && P.s > 7 && P.a > 0) { const e = penEdge(f); if (e > 2 && e < 4) { const l = P.up ? iv0(P.v) : iv0(P.u); return pack(((l % 9) + 9) % 9 < 2 ? 0x6b4b2c : 0xa9875a, 1); } } if (gone > 0) return 0; if (gone > -3 && gone) return pack(r < 0.5 ? 0x8aa650 : r < 0.8 ? 0x9aa858 : 0x9a9458, 0.94 + r * 0.1);
    const b = P.b, iu = Math.floor(P.u), iv = Math.floor(P.v);
    if (P.way === 2) return grass(clamp(Math.min(P.g, WAY - P.g) / 5) * 0.3); // the strip of grass in which a canal lies (its water: `waters`)
    if (P.way) { const w = P.way === 1 ? WAY : LANE, e = Math.min(P.g, w - P.g); if (far) return pack(P.way === 1 ? 0xb9a573 : 0x93a862, 1); return e < 1 + r * 0.9 ? grass() : pack(0xb79f6e, Math.abs(P.g - w / 2) < 0.8 && P.way === 1 ? 1.06 : 0.92 + r * 0.1); }
    if (P.yard) { const e = P.gate ? 9 : Math.min(P.yp, P.yq, YW - P.yp, YH - P.yq); return e < 2 + n1 * 5 ? grass() : pack(0xbaa06d, 0.94 + r * 0.1 + (n1 - 0.5) * 0.1); }
    const e = Math.min(P.a, P.w - P.a, P.d, P.h - P.d), id = h2(P.i, P.j, b.sd);
    if (b.kind === PADDY) {
      let s = b.stage; if (id < 0.12) s = Math.max(0, s - 1); else if (id > 0.88) s = Math.min(5, s + 1);
      if (far) return pack([0x86b578, 0x7cb066, 0x74ab4c, 0xa9b552, 0xd3b14c, 0xb79f68][s], (e < 5 ? 0.9 : 1.02));
      if (e < 1.7) return pack(e < 0.7 ? 0xa3bf70 : 0x82a552, 0.93 + r * 0.1); // the bund
      if (P.d < 3.4) return pack(s < 2 ? 0x6b8f62 : s < 4 ? 0x5c8f3e : 0x9c7f34, 0.95); // its shade: every row lies a step lower
      const k = Math.floor(P.a) % 4 === 1 && Math.floor(P.d) % 3 !== 0;
      if (s < 2) { // under water, but always planted: tufts of seedlings in rows (small at first), their dark image in the water
        const q = Math.floor(P.a + (Math.floor(P.d / 4) & 1) * 2) % 4, z = Math.floor(P.d) % 4;
        if (z < 2 && q === 1) return pack(z ? 0x79b04a : 0xa2d468, 0.94 + r * 0.14); if (z === (s ? 1 : 0) || (s && z === 0)) return pack(q & 1 ? 0x8cc45c : 0x86bd58, 0.92 + r * 0.14);
        if (z === 2 && q === 1) return pack(0x5f8f6c, 1); return pack(0x90b98a, 0.95 + (n1 - 0.5) * 0.12);
      }
      if (s === 2) return pack(k ? 0x8cc654 : r < 0.12 ? 0x5e9638 : 0x71ad42, 0.92 + r * 0.12 + (id - 0.5) * 0.06);
      if (s === 3) return pack(k ? 0xc6c95c : 0xa2b04a, 0.93 + r * 0.13);
      if (s === 4) return pack(k ? 0xecd069 : r < 0.12 ? 0xb8943a : 0xd1ad45, 0.93 + r * 0.12);
      return pack(k ? 0xd2bb80 : 0xa88f5c, 0.93 + r * 0.1); // stubble
    }
    if (b.kind === STRIP) { // long strips, one crop each, ploughed along their length
      const n = b.tall ? P.i : P.j, a = b.tall ? Math.min(P.a, P.w - P.a) : Math.min(P.d, P.h - P.d), z = b.tall ? P.a : P.d, l = b.tall ? iv : iu, c = CROP[(h2(n, 3, b.sd) * CROP.length) | 0];
      if (far) return pack(c[3] ? c[1] : c[1], a < 4 ? 0.9 : 1); if (a < 1.4 || Math.min(P.p, P.q, PW - P.p, PH - P.q) < 1.5) return pack(0x8cb259, 0.88 + r * 0.14);
      const q = Math.floor(z) % (c[3] ? 5 : 3); if (c[3]) return q > 0 && q < 4 && ((l + (Math.floor(z / 5) & 1) * 2) % 5 + 5) % 5 < 3 ? pack(q === 1 ? c[2] : c[1], 0.95 + r * 0.1) : pack(c[0], q === 0 ? 0.84 : 0.95);
      return pack(q === 0 ? c[0] : r < 0.25 ? c[2] : c[1], 0.95 + r * 0.08);
    }
    if (b.kind === GARDEN) { // small beds, all different
      const c = CROP[[4, 6, 2, 3, 4, 6, 5][(id * 7) | 0]]; if (far) return pack(c[1], e < 5 ? 0.9 : 1); if (e < 2) return pack(0xb09a68, 0.92 + r * 0.12);
      const q = Math.floor(P.d) % 5; return q > 0 && q < 4 && Math.floor(P.a + (Math.floor(P.d / 5) & 1) * 2) % 5 < 3 ? pack(q === 1 ? c[2] : c[1], 0.95 + r * 0.1) : pack(0x7a5a3c, q === 0 ? 0.86 : 0.97);
    }
    const edge = Math.min(P.p, P.q, PW - P.p, PH - P.q);
    if (b.kind === SPICE && b.ind === 'Vine') { // vines in rows, a stake now and then, dark grapes among the leaves
      if (far) return pack(0x77854a, 1); if (edge < 2) return pack(0x8cb259, 0.9 + r * 0.12); const q = Math.floor(P.q) % 8;
      return q < 4 ? pack(Math.floor(P.p) % 13 === 0 ? 0x7a5a38 : r < 0.2 && q > 0 ? 0x6a2f58 : q === 0 ? 0x8ab552 : q < 3 ? 0x659a40 : 0x46702c, 0.95 + r * 0.1) : pack(0xb0905e, q === 4 ? 0.76 : 0.95 + r * 0.07);
    }
    if (b.kind === SPICE && b.ind === 'Tea') { // round hedges, close together, pale young leaves on top
      if (far) return pack(0x5b8f45, 1); if (edge < 2) return pack(0x8cb259, 0.9 + r * 0.12); const q = Math.floor(P.q) % 8, l = Math.floor(P.p) % 6;
      return q === 7 ? pack(0x6f5a3a, 0.95 + r * 0.08) : pack(q === 0 ? 0x9acb62 : q < 3 ? (r < 0.3 ? 0x8cc05a : 0x6fa84c) : q < 5 ? 0x4f8a3e : 0x37682f, (l === 0 ? 0.88 : 0.96) + r * 0.08);
    }
    if (b.kind === SPICE) { // hedge rows of bushes in flower or berry
      const c = BERRY[(h2(b.sd, 4) * 4) | 0]; if (far) return pack(Pix3D.mix(0x6d8f4a, c, 0.4), 1); if (edge < 2) return pack(0x8cb259, 0.9 + r * 0.12);
      const q = Math.floor(P.q) % 9; return q < 5 ? pack(r < 0.22 && q < 4 ? c : q === 0 ? 0x86b456 : q < 3 ? 0x5f9440 : 0x44702f, 0.95 + r * 0.1) : pack(0xa98a5a, q === 5 ? 0.78 : 0.95 + r * 0.06);
    }
    const k = clamp((rim(f, 22) + (n1 - 0.5) * 16 + (r - 0.5) * 3) / 18); return grass(Math.floor(k * k * (3 - 2 * k) * 6 + r * 0.8) / 6 * (b.kind === PASTURE ? 0.3 : 0.36));
  }
  // What grows or lies here: 'paddy', 'pasture', ... or null (for the animals and the farm hands)
  const NAMES = [null, 'paddy', 'strip', 'garden', 'pasture', 'orchard', 'spice'];
  function kindAt(x, y) { fresh(); const f = near(Math.floor(x / A), Math.floor(y / A)); return f && at(f, x, y) && !P.way && !(P.half >= 0 ? P.t >= sown(P.half) - 0.04 || (!P.come && bare(P.s, x, y) > -3) : bare(P.s, x, y) > -3 && P.s < 16) ? (P.yard ? 'yard' : NAMES[P.b.kind]) : null; }
  const covers = (x, y) => { const f = near(Math.floor(x / A), Math.floor(y / A)); return !!f && at(f, x, y) && !(P.half >= 0 ? P.t >= broken(P.half) || (!P.come && bare(P.s, x, y) >= 0) : P.s < 16 && bare(P.s, x, y) >= 0); };
  // how long this spot has lain idle since it was a field, 0-1 (1: it never was one, or is only being cleared)
  const idle = (x, y) => { const f = own(x, y); return f && f.m && f.m[1] === HOME_LEFT ? Math.max(0.01, Math.min(1, bare(f.q, x, y) / 16 + (f.w - 0.4))) : 1; };
  let nearAt = new Map(); // the farmland a tile beside it belongs to: always the same answer, whoever asks, or a field would be cut at the edge of the tile
  function near(tx, ty) { const N = world.size, f = forFarms.get(ty * N + tx); if (f) return f; let b = nearAt.get(ty * N + tx); if (b !== undefined) return b; b = null; for (const [dx, dy] of DIRS8) { const g = forFarms.get((ty + dy) * N + tx + dx); if (g && (!b || g.seed < b.seed)) b = g; } nearAt.set(ty * N + tx, b); return b; }

  // ---- what stands in the fields: trees along the lanes, orchards, hay, scarecrows, farmsteads ----
  function thingsOf(f, b) {
    const key = b.c + '_' + b.r, mem = things.of(f.seed); let l = mem.get(key); if (l) return l; mem.set(key, l = []);
    const u0 = b.c * BW + LANE - shift(f, b.r), v0 = b.r * BH + WAY, add = (kind, p, q, o) => { const m = toMap(f.seed, u0 + p, v0 + q); l.push(Object.assign({ kind, x: m[0], y: m[1], sd: (b.sd + p * 31 + q * 1009) | 0 }, o)); };
    const ok = (p, q) => { const j = find(b.V, q); return cellOk(f, b, find(b.U[j], p), j); }, sd = b.sd;
    const own = TownPlan.plantedAt(f.city), row = h2(b.r, f.seed, 13), mild = own.includes('apple') || own.includes('beech'), tree = mild ? ['poplar', 'oak', 'birch', 'poplar'][(row * 16 | 0) & 3] : own[(row * 16 | 0) % own.length]; // (the trees of the country)
    if (row < 0.55) for (let p = 12; p < PW; p += 38) if (h2(sd, p, 14) < 0.55 && ok(p, 2)) add(tree, p, -WAY + 1); // an avenue
    const yd0 = yardOf(f, b), rec = steads.get(f.seed)?.get(key), yd = yd0 || (rec && rec.m ? rec : null), put = add; if (yd) {
      const swap = h2(sd, 26) < 0.5, add = (kind, p, q, o) => put(kind, yd.p + (swap ? YW - p : p), yd.q + q, /* (house and barn stand either way round) */ Object.assign({ rec }, o));
      const r = [h2(sd, 21), h2(sd, 22), h2(sd, 23), 0.2, h2(sd, 24)]; add('house', 22, 20, { it: { t: 'house', a: axisAngle(f), w: 18, d: 14, r, sh: (h2(sd, 25) * 3) | 0, sd, dist: 9, h: 24, big: 18 } });
      add('barn', 54, 24, { it: { t: 'house', a: axisAngle(f) + Math.PI, w: 22, d: 15, r: [r[1], r[0], r[2], 0.1, 0.4], sh: 0, sd: sd + 9, dist: 9, h: 24, big: 22 } }); 
      const at = [[9, 38], [15, 49], [27, 47], [52, 45], [61, 50], [70, 40], [71, 13], [36, 9], [8, 7]].map((s, k) => [h2(sd, k, 27), s]).sort((s, t) => s[0] - t[0]).map(s => s[1]), n = [0, 1, 1, 2, 2, 3][(h2(sd, 28) * 6) | 0], jog = (k) => (h2(sd, k, 29) - 0.5) * 7; // no two yards are alike: other corners, one stack or three or none
      for (let k = 0; k < n; k++) add('hay', at[k][0] + jog(k), at[k][1] + jog(k + 9)); for (let k = 0; k < (h2(sd, 30) < 0.6 ? 2 : 1); k++) add(own[(h2(sd, k, 31) * own.length) | 0], at[n + k][0], at[n + k][1]);
    }
    const free = (p, q) => ok(p, q) && !(yd && p > yd.p - 8 && p < yd.p + YW + 8 && q > yd.q - 8 && q < yd.q + YH + 8);
    if (b.kind === ORCHARD) { const t = b.ind === 'Olive' ? 'olive' : b.ind === 'Mulberry' ? 'mulberry' : h2(sd, 15) < 0.3 ? 'cherry' : 'apple'; for (let q = 16; q < PH - 4; q += 27) for (let p = 14; p < PW - 4; p += 27) if (free(p, q) && h2(p, q, sd) < 0.93) add(t, p, q); }
    else if (b.kind === PASTURE) { for (let k = 0; k < 4; k++) { const p = 20 + h2(sd, k, 16) * (PW - 40), q = 24 + h2(sd, k, 17) * (PH - 40); if (free(p, q)) add(k < 1 ? own[(h2(sd, 32) * own.length) | 0] : k < 2 ? 'bush' : h2(sd, k, 33) < 0.55 ? 'hay' : 'tuft', p, q); } }
    else for (let j = 0; j < b.V.length - 1; j++) for (let i = 0; i < b.U[j].length - 1; i++) { // sheaves on stubble, scarecrows among the ripe corn
      const h = h2(i, j, sd + 18), p = (b.U[j][i] + b.U[j][i + 1]) / 2, q = (b.V[j] + b.V[j + 1]) / 2; if (!free(p, q)) continue;
      const c = b.kind === STRIP ? (h2(b.tall ? i : j, 3, sd) * CROP.length) | 0 : -1;
      if ((b.kind === PADDY && b.stage === 5) || c === 7) { const w = b.U[j][i + 1] - b.U[j][i], l = b.V[j + 1] - b.V[j], n = Math.floor(h2(i, j, sd + 34) * Math.min(5, 1.6 + w * l / 700)); for (let k = 0; k < n; k++) { // as many as the field gave, wherever they were raked together
        const P0 = b.U[j][i] + 7 + (k + h2(k, i + j * 9, sd + 35)) / n * (w - 14), Q0 = b.V[j] + 8 + h2(k, i + j * 9, sd + 36) * (l - 11); if (free(P0, Q0)) add('hay', P0, Q0); } } else if (((b.kind === PADDY && b.stage > 2) || c === 0) && h < 0.09) add('scare', p, q);
    }
    return l;
  }
  // What there is now of such a thing: `st` = the stage of a house, trees that grow up or are left behind, no hay where nobody mows
  function live(o) {
    const N = world.size, tx = Math.floor(o.x / A), ty = Math.floor(o.y / A), t = own(o.x, o.y), q = t ? t.q : 0, rm = o.rec && o.rec.m; if (!rm && (!t || !t.m)) { if (o.it) o.st = Homes.farm(o.it, null, 0, Homes.when(tx, ty)); return o; }
    if (o.rec && forBuilt.has(ty * N + tx)) return null; const year = Homes.when(tx, ty), w = Math.max(t && t.m ? t.w : 0, rm ? homeWear(rm, year) : 0), left = (rm && rm[1] === HOME_LEFT) || (t && t.m && t.m[1] === HOME_LEFT);
    if (o.it && left) { const tl = t && t.m && t.m[1] === HOME_LEFT ? t.m : null, rl = rm && rm[1] === HOME_LEFT ? rm : null, w0 = Math.max(tl ? tl[2] : 0, rl ? rl[2] : 0); o.st = Homes.farm(o.it, [(rl || tl)[0], HOME_LEFT, w0, 0, ...(w0 > 0 ? [[0, HOME_UP, 1, 0]] : [])], w, year); return o.st ? o : null; } /* (one that was not finished falls down as what it was) */ if (o.it) { o.st = Homes.farm(o.it, [0, HOME_UP, 1, 0], w, year); return o.st ? o : null; } if (w <= 0) return o; if (o.kind === 'hay' || o.kind === 'scare') return w < 0.12 + h2(o.sd, 3) * 0.1 ? o : null;
    if (left) return w < 0.75 + h2(o.sd, 3) * 0.25 ? o : null; if (o.kind === 'bush') return w < 0.5 ? o : null; const age = Math.floor((1 - w) * 4.6 - h2(o.sd, 3) * 0.8); return age < 0 ? null : age > 2 ? o : Object.assign({}, o, { kind: o.kind + age });
  }
  // changes whenever farmsteads in these tiles do (the fields themselves: `q` of their tiles)
  function sig(x0, y0, x1, y1) { let h = 0; if (moved) for (const o of objects(x0 * A, y0 * A, x1 * A, y1 * A)) if (o.it && o.rec && o.rec.m) h = Math.imul(h ^ (o.st + o.sd), 16777619) + 1 | 0; return h; }
  const axisAngle = (f) => Math.atan2(axis(f.seed).s, axis(f.seed).c);
  function objects(x0, y0, x1, y1) { // all of them in this rectangle (art pixels), front ones last
    fresh(); const N = world.size, out = [], seen = new Set();
    for (let ty = Math.max(0, Math.floor(y0 / A) - 4); ty <= Math.min(N - 1, y1 / A + 4); ty++) for (let tx = Math.max(0, Math.floor(x0 / A) - 4); tx <= Math.min(N - 1, x1 / A + 4); tx++) {
      const f = forFarms.get(ty * N + tx); if (!f) continue; const ax = axis(f.seed), x = (tx + 0.5) * A, y = (ty + 0.5) * A, u = x * ax.c + y * ax.s + bendU(y, ax.p), v = -x * ax.s + y * ax.c + bendV(x, ax.p), r = Math.floor(v / BH), c = Math.floor((u + shift(f, r)) / BW), key = f.seed + '_' + c + '_' + r;
      if (seen.has(key)) continue; seen.add(key); for (const o of thingsOf(f, block(f, c, r))) if (o.x > x0 && o.x < x1 && o.y > y0 && o.y < y1) { o.f = f; const l = live(o); if (l) out.push(l); }
    }
    return out.sort((a, b) => a.y - b.y);
  }
  // ---- how the fields hang together: the lanes and yards of a town's or village's farmland are joined by tracks to its houses and roads ----
  // A grid of CELL pixels over the farmland, the cheapest ways from the village (or the town and its roads) to everywhere, and from every group of
  // lanes the way back: where it runs over open ground a track is drawn (`links`). `ways` lead from the village to the farmyards, for the carts.
  const CELL = 8;
  function isLane(f, x, y) { // on a lane, a plank over a canal or in a farmyard (a little wider than drawn, so no lane falls between the cells)
    const ax = axis(f.seed), u = x * ax.c + y * ax.s + bendU(y, ax.p), v = -x * ax.s + y * ax.c + bendV(x, ax.p); let r = Math.floor(v / BH), qv = v - r * BH; if (qv > BH - 2) { r++; qv = 0; }
    if (qv < WAY + 2) { const up = side(f, r - 1, u, PH - 2), dn = side(f, r, u, 2); if (!up && !dn) return false; if (!((r & 1) === 0 && f.wet)) return true; for (const q of [r, r - 1]) { const w = u + shift(f, q), e = w - Math.floor((w + 2) / BW) * BW; if (e < LANE + 2) return true; } return ((u % 170) + 170) % 170 < 8; }
    const uu = u + shift(f, r); let c = Math.floor(uu / BW), qu = uu - c * BW; if (qu > BW - 2) { c++; qu = 0; } const b = block(f, c, r);
    if (qu < LANE + 2) { const q = qv - WAY, o = block(f, c - 1, r), jb = find(b.V, q), jo = find(o.V, q); return cellOk(f, b, 0, jb) || cellOk(f, o, o.U[jo].length - 2, jo); }
    return at(f, x, y) && P.yard;
  }
  // The lanes of one stretch of farmland, worked out piece by piece (up to 500 ms in all). `netsIn` gives those that are there and has the others made
  function netKey(rg) { if (rg.kb === forBuilt && rg.kf === forFarms && rg.kn === rg.f.city.size) return rg.key; const N = world.size, f = rg.f, c = f.city, [x0, y0, x1, y1] = area(rg);
    let key = rg.tiles.length * 7919 + c.size | 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * N + x; if (forBuilt.has(i)) key = Math.imul(key ^ i, 16777619) | 0; const g = forFarms.get(i); if (g && g.seed === f.seed) key = Math.imul(key ^ i, 1540483477) + (g.m && g.m[1] === HOME_LEFT ? 7 : 1) | 0; }
    rg.kb = forBuilt; rg.kf = forFarms; rg.kn = c.size; return rg.key = key; }
  const area = (rg) => { const N = world.size, c = rg.f.city; return [Math.max(1, Math.min(rg.x0, c.x) - 2), Math.max(1, Math.min(rg.y0, c.y) - 2), Math.min(N - 1, Math.max(rg.x1, c.x) + 3), Math.min(N - 1, Math.max(rg.y1, c.y) + 3)]; };
  const netOk = (rg) => { const n = nets.get(rg.f.seed); return !!n && n.world === world && (performance.now() - n.at < (rg.f.wet ? 25000 : 45000) || n.key === netKey(rg)); }; // (houses go up somewhere every year: not made again each time)
  const running = new Map(); // begun ones are gone on with, whoever asks
  function* net(rg) {
    if (netOk(rg)) return; const id = rg.f.seed; let j = running.get(id); if (!j || j.world !== world) running.set(id, j = { world, run: makeNet(rg) }); // (always finished, though the land has changed meanwhile)
    for (;;) { let st; try { st = j.run.next(); } catch (e) { running.delete(id); throw e; } if (st.done) { running.delete(id); return; } yield; }
  }
  function* makeNet(rg) {
    const N = world.size, f = rg.f, c = f.city, [x0, y0, x1, y1] = area(rg), vil = !!c.village, key = netKey(rg), forBuilt0 = forBuilt, forFarms0 = forFarms; if (vil) yield* TownPlan.need(c);
    const K = A / CELL, w = (x1 - x0) * K, h = (y1 - y0) * K, X0 = x0 * A, Y0 = y0 * A, cost = new Float32Array(w * h).fill(-1), lane = new Uint8Array(w * h), road = new Uint8Array(w * h), plan = vil ? TownPlan.get(c) : null, own = new Set(c.footprint.slice(0, c.size));
    const mark = (pts) => { for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < 8; j++) { const X = Math.floor((pts[k][0] + (pts[k + 1][0] - pts[k][0]) * j / 8 - X0) / CELL), Y = Math.floor((pts[k][1] + (pts[k + 1][1] - pts[k][1]) * j / 8 - Y0) / CELL); if (X >= 0 && Y >= 0 && X < w && Y < h) road[Y * w + X] = 1; } };
    for (const r of roadLines()) { if (r.old || !r.path.some(t => { const x = t % N, y = (t / N) | 0; return x >= x0 && y >= y0 && x < x1 && y < y1; })) continue; const cv = routeCurve(r), spans = roadDone(r) ? [[0, cv.length - 1]] : r.rural ? laidSpans(r) : []; for (const [a, b] of spans) { const l = []; for (let u = a; u <= b; u += 0.25) { const q = routePoint(cv, u); l.push([q[0] * A, q[1] * A]); } if (l.length > 1) mark(l); } }
    if (plan) for (const l of plan.lanes) if (TownPlan.laneShown(c, l)) mark(l.pts);
    const D = new Float32Array(w * h).fill(1e9), from = new Int32Array(w * h).fill(-1), heap = new MinHeap(), start = (i) => { D[i] = 0; heap.push(0, i); };
    for (let y = 0; y < h; y++) { if ((y & 3) === 3) yield; for (let x = 0; x < w; x++) {
      const i = y * w + x, px = X0 + x * CELL + 4, py = Y0 + y * CELL + 4, t = Math.floor(py / A) * N + Math.floor(px / A), T0 = world.tiles[(t / N) | 0][t % N]; if (T0 <= T.SHALLOW) continue; const g = forFarms0.get(t) || near(t % N, (t / N) | 0), mine = g && g.seed === f.seed;
      if (road[i]) { cost[i] = 0.2; if (!vil) start(i); continue; }
      if (own.has(t)) { if (vil) cost[i] = TownPlan.taken(plan, px, py) >= 4 ? 6 : 1; else { cost[i] = 1; start(i); } continue; } if (forBuilt0.has(t) && !state.roadTiles.has(t)) continue;
      if (mine && isLane(f, px, py)) { lane[i] = 1; cost[i] = 0.25; continue; }
      cost[i] = TownGround.river(px, py, 2) ? 9 : g && at(g, px, py) ? 5 : T0 === T.FOREST ? 1.4 : T0 === T.MOUNTAIN ? 2.5 : 1;
    } }
    if (vil) { const m = Math.floor((plan.P[0][1] - Y0) / CELL) * w + Math.floor((plan.P[0][0] - X0) / CELL); cost[m] = Math.max(0.2, cost[m]); start(m); }
    const shut = new Uint8Array(w * h); // (each cell is settled once: beyond 256 the rounding of D is coarser than the 1e-5 below, cells went in again and again, more with every step, until the memory was full)
    let nr = 0; while (heap.size) { if ((++nr & 1023) === 0) yield; const i = heap.pop(), d = D[i], x = i % w, y = (i / w) | 0; if (shut[i]) continue; shut[i] = 1; for (const [dx, dy] of DIRS8) { const X = x + dx, Y = y + dy, j = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || cost[j] < 0) continue; const v = d + (cost[i] + cost[j]) / 2 * (dx && dy ? 1.414 : 1); if (v < D[j] - 1e-5) { D[j] = v; from[j] = i; heap.push(v, j); } } }
    const pt = (i) => [X0 + (i % w) * CELL + 4, Y0 + ((i / w) | 0) * CELL + 4], soft = (l) => { let p = l.map(pt); for (let q = 0; q < 3; q++) p = p.map((a, k) => (k === 0 || k === p.length - 1 ? a : [(p[k - 1][0] + 2 * a[0] + p[k + 1][0]) / 4, (p[k - 1][1] + 2 * a[1] + p[k + 1][1]) / 4])); return p; };
    yield;
    // groups of lanes, each tied in where it is nearest
    const links = [], tied = new Uint8Array(w * h), seen2 = new Uint8Array(w * h); let lost = 0, groups = 0;
    const tie = (i) => { let run = null, last = -1; for (let g = 0; i >= 0 && g < 4000; g++) { const free = !lane[i] && !road[i]; if (free && tied[i]) { if (run) { run.push(i); links.push(run); } return; } if (free) { if (!run) run = last >= 0 ? [last] : []; run.push(i); tied[i] = 1; } else if (run) { run.push(i); links.push(run); run = null; } last = i; i = from[i]; } if (run && run.length > 1) links.push(run); };
    for (let s = 0; s < w * h; s++) { if (!lane[s] || seen2[s]) continue; const q = [s]; seen2[s] = 1; let b = s; for (let k = 0; k < q.length; k++) { const i = q[k], x = i % w, y = (i / w) | 0; if (D[i] < D[b]) b = i; for (const [dx, dy] of DIRS8) { const X = x + dx, Y = y + dy, j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && lane[j] && !seen2[j]) { seen2[j] = 1; q.push(j); } } } if (q.length < 3) continue; groups++; if (D[b] > 1e8) { lost++; continue; } tie(b); }
    yield;
    // the ways of the carts: from the farmyards (or, without any, the far end of the lanes) back to the village
    const ways = []; if (vil) { const ends = []; for (const [k, y] of yards.of(f.seed)) if (y) { const [C, R] = k.split('_').map(Number), m = toMap(f.seed, C * BW + LANE - shift(f, R) + y.p + 39, R * BH + WAY + y.q + 30), X = Math.floor((m[0] - X0) / CELL), Y = Math.floor((m[1] - Y0) / CELL); if (X >= 0 && Y >= 0 && X < w && Y < h && lane[Y * w + X] && D[Y * w + X] < 1e8) ends.push(Y * w + X); }
      if (!ends.length) { let b = -1; for (let i = 0; i < w * h; i++) if (lane[i] && D[i] < 1e8 && (b < 0 || D[i] > D[b])) b = i; if (b >= 0) ends.push(b); }
      ends.sort((a, b) => D[a] - D[b]); for (const s of ends) { const l = []; for (let i = s, g = 0; i >= 0 && g < 4000; i = from[i], g++) l.push(i); if (l.length > 4) { const p = soft(l).filter((_, k) => k % 3 === 0 || k === l.length - 1); ways.push(p.reverse().map(q => [q[0] / A, q[1] / A])); } } }
    let hs = links.length; for (const l of links) for (const i of [l[0], l[l.length >> 1], l[l.length - 1]]) hs = Math.imul(hs ^ i, 16777619) + 5 | 0;
    const out = { key, world, at: performance.now(), links: links.filter(l => l.length > 1).map(soft), ways, lost, groups, box: [x0, y0, x1, y1] }; const lanes = hs, dug = f.wet ? yield* makeDitches(rg, forBuilt0, forFarms0, links.map(l => l.map(pt))) : null;
    out.h = lanes; out.dug = dug; Object.defineProperty(out, 'ditches', { get: () => { const r = dug && (fresh(), regions.get(f.seed)); return r ? waters(r, dug) : NONE; } }); nets.set(f.seed, out);
  }
  // ---- where the water of the paddies comes from ----
  // One net of water for the farmland of a town: canals between the rows of paddies (`canalRuns`), channels that join them to the nearest river or
  // lake (`makeDitches`), and ponds where there is none within reach. `ditches` remembers the channels and ponds: a new one is dug bit by bit from the
  // water on (`part`), one no longer needed silts up (`wear`). Water is only where it can really come from: `waters` follows it from the rivers,
  // lakes and ponds along everything that touches; what is cut off dries up over the years, what is joined again fills (`lv` 0-4).
  const NONE = [], ditches = new Map(), DIG = 90, SILT = 120, REACH = 95, FILL = 40, DRY = 100, TOUCH = 6; let ditchWorld = null;
  const isBuilt = (built, x, y) => { const t = Math.floor(y / A) * world.size + Math.floor(x / A); return built.has(t) && !state.roadTiles.has(t); };
  const inWater = (x, y) => { const X = Math.floor(x / A), Y = Math.floor(y / A), t = world.tiles[Y]?.[X]; return t !== undefined && (t <= T.SHALLOW ? world.waterSize[world.waterComp[Y * world.size + X]] < MIN_SEA : TownGround.river(x, y, -2)); }; // (nobody waters rice from the sea)
  // The canals as they are now: rows of points [x, y, how wide 0-1], with the planks that lie over them. A road does not cut a canal: it runs on underneath
  function* canalRuns(rg, how = 1) { const run = runsOf(rg); for (;;) { let r; ahead = how; try { r = run.next(); } finally { ahead = 0; } if (r.done) return r.value; yield; } } // (row by row: a big stretch of fields takes 10-30 ms)
  function* runsOf(rg) {
    const f = rg.f, out = []; if (!f.wet) return out; const ax = axis(f.seed); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const x of [rg.x0 * A, (rg.x1 + 1) * A]) for (const y of [rg.y0 * A, (rg.y1 + 1) * A]) { const u = x * ax.c + y * ax.s, v = -x * ax.s + y * ax.c; u0 = Math.min(u0, u - 16); u1 = Math.max(u1, u + 16); v0 = Math.min(v0, v - 18); v1 = Math.max(v1, v + 18); }
    u0 = Math.floor(u0 / 8) * 8;
    for (let r = Math.floor(v0 / BH); r <= Math.ceil(v1 / BH); r++) {
      if (r & 1) continue; const v = r * BH + WAY / 2, s0 = shift(f, r), s1 = shift(f, r - 1); let run = null, gap = [];
      const end = () => { if (run && run.pts.length > 5) { const p = run.pts; for (let z = 0; z < 4; z++) { const w = p.map(a => a[2]); p.forEach((a, k) => { a[2] = (w[Math.max(0, k - 1)] + 2 * w[k] + w[Math.min(p.length - 1, k + 1)]) / 4; }); } out.push(run); } run = null; gap = []; };
      for (let u = u0; u <= u1; u += 8) {
        const up = side(f, r - 1, u, PH - 2), dn = side(f, r, u, 2), q = up || dn ? Math.max(up ? sideQ(f, r - 1, u, PH - 2) : 0, dn ? sideQ(f, r, u, 2) : 0) : 0, m = toMap(f.seed, u, v);
        if (q <= 0) { if (run) { gap.push([m[0], m[1], run.pts[run.pts.length - 1][2]]); const i = Math.floor(m[1] / A) * world.size + Math.floor(m[0] / A), t = world.tiles[(i / world.size) | 0]?.[i % world.size]; if (gap.length > 11 || t !== T.PLAIN || world.river[i] || isBuilt(forBuilt, m[0], m[1])) end(); } continue; }
        if (!run) run = { r, u, pts: [], planks: [] }; if (gap.length) { run.pts.push(...gap); gap = []; } run.pts.push([m[0], m[1], Math.min(1, q / 8)]);
        const plank = (o, d, w) => { const a = ((o % d) + d) % d; for (const e of [w - a, w - a + d]) if (e >= 0 && e < 8) { const a0 = toMap(f.seed, u + e, v), b0 = toMap(f.seed, u + e + 4, v), l = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1; run.planks.push([a0[0], a0[1], (b0[0] - a0[0]) / l, (b0[1] - a0[1]) / l]); } }; // (where a lane meets the canal, and now and then between)
        plank(u, 170, 3.5); if (dn) plank(u + s0, BW, 3); if (up) plank(u + s1, BW, 3);
      } end(); yield;
    }
    return out;
  }
  // The nearest point of a row of points: [distance, x, y]
  function nearestOn(p, x, y) { let b = [1e9, x, y]; for (let k = 0; k < Math.max(1, p.length - 1); k++) { const a = p[k], c = p[k + 1] || a, dx = c[0] - a[0], dy = c[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))), X = a[0] + dx * t, Y = a[1] + dy * t, d = Math.hypot(X - x, Y - y); if (d < b[0]) b = [d, X, Y]; } return b; }
  const boxOf = (p, m) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of p) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); } return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m }; };
  const meets = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const touching = (a, b) => { if (!meets(a, b)) return false; if (a.pond || b.pond) { const p = a.pond || b.pond, o = a.pond ? b : a; return !o.pond && o.pts.some(q => p.some(c => Math.hypot(q[0] - c[0], q[1] - c[1]) < c[2] + 2)); } return a.pts.some(q => nearestOn(b.pts, q[0], q[1])[0] < TOUCH) || b.pts.some(q => nearestOn(a.pts, q[0], q[1])[0] < TOUCH); };
  // All water of one stretch of farmland as it is to be painted (worked out anew every few seconds, in the background): {pts, lv, wear, mouth, pond, planks, h}
  function waters(rg, dug) {
    if (!dug.list) { const run = flow(rg.f.seed, dug); while (!run.next().done); return dug.list; } // (the first time at once)
    if ((dug.year !== state.year || dug.of !== forBuilt) && performance.now() - dug.at > 5000) later('water' + rg.f.seed, () => flow(rg.f.seed, dug)); return dug.list;
  }
  function* flow(seed, dug) { // returns false when nothing has changed
    fresh(); let rg = regions.get(seed); if (!rg) return false; const runs = yield* canalRuns(rg); fresh(); rg = regions.get(seed); if (!rg) return false; const year = state.year, sum = (l) => l ? l.reduce((n, o) => Math.imul(n ^ o.h, 16777619) + 3 | 0, 0) : 0, was = sum(dug.list); dug.year = year; dug.at = performance.now(); dug.of = forBuilt; const list = [];
    for (const [k, d] of dug.all) {
      d.wear = d.left === null ? 1 : Math.ceil(Math.max(0, 1 - (year - d.left) / SILT) * 8) / 8; d.part = Math.min(1, Math.ceil(Math.max(0, year - d.since) / DIG * 16) / 16); if (d.wear <= 0) { dug.all.delete(k); continue; } if (d.part <= 0) continue;
      if (d.pond) { if (!isBuilt(forBuilt, d.pond[0][0], d.pond[0][1])) { const g = 0.3 + 0.7 * d.part, pond = d.pond.map(q => [q[0], q[1], q[2] * g]); list.push({ pts: [d.pts[0]], pond, spring: d.wear > 0.6, wear: d.wear, keys: ['p' + d.id], ...boxOf(pond, 24) }); } continue; }
      if (!d.wet) d.wet = d.pts.map(q => inWater(q[0], q[1])); const n = Math.ceil((d.pts.length - 1) * d.part); let i0 = -1; // houses that were built over it cut it in two
      for (let i = 0; i <= n + 1; i++) { const on = i <= n && !isBuilt(forBuilt, d.pts[i][0], d.pts[i][1]); if (on && i0 < 0) i0 = i; if (on || i0 < 0) continue; if (i - i0 > 1) { const pts = d.pts.slice(i0, i), wet = d.wet.slice(i0, i), keys = []; for (let q = i0; q < i; q += 6) keys.push('d' + d.id + ':' + ((q / 6) | 0)); list.push({ d, pts, mouth: wet.lastIndexOf(true), spring: d.wear > 0.6 && wet.includes(true), wear: d.wear, dug: true, keys, ...boxOf(pts, 8) }); } i0 = -1; }
    }
    for (const c of runs) { const keys = []; for (let q = 0; q < c.pts.length; q += 6) keys.push('c' + c.r + ':' + Math.floor((c.u + q * 8) / 48)); list.push({ pts: c.pts, planks: c.planks, wear: 1, keys, spring: false, ...boxOf(c.pts, 8) }); }
    const todo = list.filter(o => o.spring); for (const o of todo) o.wet = true; for (let q = 0; q < todo.length; q++) for (const o of list) if (!o.wet && o.wear > 0.6 && touching(todo[q], o)) { o.wet = true; todo.push(o); }
    const lv = dug.lv, level = (e) => { const k = Math.floor(Math.max(0, year - e[1]) / FILL * 4); return e[0] ? Math.min(4, k + 1) : Math.max(0, 3 - k); };
    // Nobody digs where no water comes: a canal or channel shows from the moment water reaches it. One that has been cut off lies dry, and is overgrown in the end
    const all = list.splice(0); dug.hid = 0; for (const o of all) {
      const known = o.keys.filter(k => lv.has(k)); if (!o.wet) { if (!known.length) { dug.hid++; if (o.d && o.d.left === null) o.d.since = year; continue; } const m = lv.get(known[known.length >> 1]), age = m[0] ? 0 : year - m[1] - FILL - DRY; /* (m[0]: had water until now) */ if (age > 0) { o.wear = Math.min(o.wear, Math.ceil((1 - age / SILT) * 8) / 8); if (o.wear <= 0) { for (const k of known) lv.delete(k); continue; } } } list.push(o);
      for (const k of o.keys) { const e = lv.get(k); if (!e) lv.set(k, [!!o.wet, dug.fresh || o.dug || o.pond || !o.wet ? -1e6 : year]); else if (e[0] !== !!o.wet) { const l = level(e); lv.set(k, [!!o.wet, year - (o.wet ? Math.max(0, l - 1) : 3 - Math.min(3, l)) * FILL / 4]); } }
      o.lv = level(lv.get(o.keys[o.keys.length >> 1])); if (o.dug) o.planks = lanesOver(rg, o.pts); let w = 0; for (const q of o.pts) w += q[2] ?? 1; o.k = w / o.pts.length;
      const z = o.pts[o.pts.length - 1]; o.h = Math.imul((o.pts.length * 31 + o.lv) * 9 + o.wear * 8 ^ Math.round(w * 4), 16777619) ^ Math.imul(Math.round(o.pts[0][0]) * 8191 + Math.round(z[1]), 1540483477) ^ (o.pond ? Math.round(o.pond[0][2] * 2) : 0) | 0;
    }
    if (lv.size > 4000) lv.clear(); dug.fresh = false; dug.list = list; return sum(list) !== was;
  }
  function lanesOver(rg, pts) { // planks where a channel crosses a lane of the fields
    const out = []; let a = null, n = 0, last = null; for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < 3; j++) { const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * j / 3, y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * j / 3, g = near(Math.floor(x / A), Math.floor(y / A)), on = g && at(g, x, y) && (P.way === 1 || P.way === 3) && P.s > 0; if (on) { if (!a) { a = [x, y]; n = 0; } n++; last = [x, y]; } else if (a) { if (n < 9) { const l = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]) || 1; out.push([(a[0] + last[0]) / 2, (a[1] + last[1]) / 2, (pts[k + 1][0] - pts[k][0]) / l, (pts[k + 1][1] - pts[k][1]) / l]); } a = null; } } return out;
  }
  function* makeDitches(rg, built, farms, links) {
    if (ditchWorld !== world) { ditchWorld = world; ditches.clear(); } const N = world.size, f = rg.f, M = 6, x0 = Math.max(1, rg.x0 - M), y0 = Math.max(1, rg.y0 - M), x1 = Math.min(N - 1, rg.x1 + M + 1), y1 = Math.min(N - 1, rg.y1 + M + 1), K = A / CELL, w = (x1 - x0) * K, h = (y1 - y0) * K, X0 = x0 * A, Y0 = y0 * A;
    const cost = new Float32Array(w * h).fill(-1), canal = new Uint8Array(w * h), D = new Float32Array(w * h).fill(1e9), from = new Int32Array(w * h).fill(-1), heap = new MinHeap(), cell = (x, y) => { const X = Math.floor((x - X0) / CELL), Y = Math.floor((y - Y0) / CELL); return X >= 0 && Y >= 0 && X < w && Y < h ? Y * w + X : -1; }, start = (i) => { D[i] = 0; from[i] = -1; heap.push(0, i); };
    let dug = ditches.get(f.seed); const first = !dug; if (first) ditches.set(f.seed, dug = { all: new Map(), year: -1, at: -1e9, list: null, lv: new Map(), fresh: true });
    for (let y = 0; y < h; y++) { if ((y & 3) === 3) yield; for (let x = 0; x < w; x++) {
      const i = y * w + x, px = X0 + x * CELL + 4, py = Y0 + y * CELL + 4, tx = Math.floor(px / A), ty = Math.floor(py / A), t = ty * N + tx, T0 = world.tiles[ty][tx]; if (T0 <= T.SHALLOW) { if (inWater(px, py)) { cost[i] = 0.2; start(i); } continue; }
      if (TownGround.river(px, py, -2)) { cost[i] = 0.2; start(i); continue; } if (built.has(t) && !state.roadTiles.has(t)) continue; if (T0 === T.MOUNTAIN || T0 === T.SNOW) continue;
      const g = farms.get(t) || near(tx, ty), on = g && at(g, px, py); cost[i] = on ? (P.yard ? 40 : P.way ? 2.5 : 6) : state.roadTiles.has(t) ? 2.5 : T0 === T.FOREST ? 1.6 : 1;
    } }
    for (const l of links) for (const q of l) { const i = cell(q[0], q[1]); if (i >= 0 && cost[i] >= 1) cost[i] = Math.max(cost[i], 2.5); } // (no pond on a track of the fields)
    const runs = (yield* canalRuns(regions.get(f.seed) || rg, 2)).map(c => { const cells = []; c.pts.forEach((q, k) => { const i = cell(q[0], q[1]); if (i >= 0 && cells[cells.length - 1] !== i) { cells.push(i); if (cost[i] !== 0.2) { canal[i] = 1; cost[i] = 0.1; } } }); return { pts: c.pts, cells }; }); yield;
    for (const d of dug.all.values()) if (d.left === null) { for (const q of d.pts) { const i = cell(q[0], q[1]); if (i >= 0 && cost[i] > 0.3) cost[i] = 0.3; } if (d.pond && !isBuilt(built, d.pond[0][0], d.pond[0][1])) { const i = cell(d.pond[0][0], d.pond[0][1]); if (i >= 0 && cost[i] > 0 && !canal[i]) start(i); } } // (what is there is used again)
    const spread = function* () { let nr = 0; while (heap.size) { if ((++nr & 1023) === 0) yield; const i = heap.pop(), d = D[i], x = i % w, y = (i / w) | 0; if (d > REACH) continue; for (const [dx, dy] of DIRS8) { const X = x + dx, Y = y + dy, j = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || cost[j] < 0) continue; const v = d + (cost[i] + cost[j]) / 2 * (dx && dy ? 1.414 : 1); if (v < D[j] - 1e-4) { D[j] = v; from[j] = i; heap.push(v, j); } } } };
    yield* spread(); const tied = new Uint8Array(w * h), now = new Set(), pt = (i) => [X0 + (i % w) * CELL + 4, Y0 + ((i / w) | 0) * CELL + 4], since = first ? -1e6 : state.year;
    const add = (id, make) => { now.add(id); let o = dug.all.get(id); if (o) { if (o.left !== null) { o.left = null; o.since = state.year - DIG * 0.6; } return o; } o = Object.assign(make(), { id, left: null, part: 0, wear: 1 }); o.since = since; const old = [...dug.all.values()].filter(d => !d.pond && d.wear > 0.6 && d.part >= 1); if (o.base && old.length && o.base.filter(q => old.some(d => nearestOn(d.pts, q[0], q[1])[0] < 12)).length > o.base.length * 0.7) o.since = -1e6; /* (it runs in the bed of an old one) */ dug.all.set(id, o); return o; };
    const name = (a, b) => { const p = pt(a), q = pt(b); return (Math.imul(Math.floor(p[0] / 32) * 8191 + Math.floor(p[1] / 32), 31) ^ (Math.floor(q[0] / 32) * 8191 + Math.floor(q[1] / 32))) | 0; }; let dry = 0;
    // The bed of a channel: its ends are led to the middle of what it joins (a canal, another channel, a pond), so that the water runs through without a gap
    const soft = (p, n) => { for (let z = 0; z < n; z++) p = p.map((a, k) => { if (k === 0 || k === p.length - 1) return a; const q = [(p[k - 1][0] + 2 * a[0] + p[k + 1][0]) / 4, (p[k - 1][1] + 2 * a[1] + p[k + 1][1]) / 4], i = cell(q[0], q[1]); return i < 0 || cost[i] < 0 ? a : q; }); return p; };
    const fit = (d, l) => {
      const p = d.base.slice(), join = (e, others) => { let b = null; for (const o of others) { const n = nearestOn(o, e[0], e[1]); if (n[0] < 48 && (!b || n[0] < b[0])) b = n; } return b; }, canals = runs.map(r => r.pts), done = [...now].map(id => dug.all.get(id)).filter(o => o !== d && !o.pond).map(o => o.pts), pond = [...now].map(id => dug.all.get(id)).find(o => o.pond && Math.hypot(o.pond[0][0] - p[0][0], o.pond[0][1] - p[0][1]) < 24);
      const a = pond ? [1, pond.pond[0][0], pond.pond[0][1]] : inWater(p[0][0], p[0][1]) ? null : join(p[0], canals.concat(done)), b = join(p[p.length - 1], canals);
      if (a) { if (Math.hypot(a[1] - p[0][0], a[2] - p[0][1]) < 12 && p.length > 2) p[0] = [a[1], a[2]]; else p.unshift([a[1], a[2]]); } if (b) { if (b[0] < 12 && p.length > 2) p[p.length - 1] = [b[1], b[2]]; else p.push([b[1], b[2]]); }
      const q = []; p.forEach((e, k) => { const g = q[q.length - 1]; if (g) { const m = Math.floor(Math.hypot(e[0] - g[0], e[1] - g[1]) / 9); for (let z = 1; z < m; z++) q.push([g[0] + (e[0] - g[0]) * z / m, g[1] + (e[1] - g[1]) * z / m]); } q.push(e); }); d.pts = soft(q, 3); d.wet = null;
    };
    for (const run0 of runs.slice().sort((a, b) => Math.min(...a.cells.map(i => D[i])) - Math.min(...b.cells.map(i => D[i])))) {
      const q = run0.cells, s = q[0]; if (q.length < 4) continue; yield;
      const best = () => { let b = q[0]; for (const i of q) if (D[i] < D[b]) b = i; return b; }; let b = best();
      if (D[b] > REACH) { // no water within reach: a pond close by
        let site = -1, sv = 1e9; for (let z = 0; z < 420; z++) { const c = q[(h2(z, s, 82) * q.length) | 0], x = (c % w) + Math.round((h2(z, s, 83) - 0.5) * 34), y = ((c / w) | 0) + Math.round((h2(z, s, 84) - 0.5) * 34), v = Math.hypot(x - c % w, y - ((c / w) | 0)); if (v >= sv || x < 5 || y < 4 || x >= w - 5 || y >= h - 4) continue; let ok = true, on = 0; for (let a = -4; a <= 4 && ok; a++) for (let e = -3; e <= 3; e++) { const g = cost[(y + e) * w + x + a]; if (g === 6) on = 12; /* (rather beside the fields than on them) */ else if (g !== 1 && g !== Math.fround(1.6)) { ok = false; break; } } if (ok && v + on < sv) { sv = v + on; site = y * w + x; } }
        if (site < 0) { dry++; continue; } const m = pt(site); add(name(site, site) ^ 0x5a5a, () => ({ pts: [m], pond: [[m[0], m[1], 15], [m[0] - 9, m[1] + 2, 12], [m[0] + 10, m[1] - 3, 11 + h2(site, 1) * 3], [m[0] + 4, m[1] + 6, 12]] })); start(site); yield* spread(); b = best(); if (D[b] > REACH) { dry++; continue; }
      } else { let i = b; for (let g = 0; from[i] >= 0 && g < 4000; g++) i = from[i]; const m = pt(i); for (const [id, d] of dug.all) if (d.pond && d.left === null && Math.hypot(d.pond[0][0] - m[0], d.pond[0][1] - m[1]) < 9) now.add(id); }
      let run = null, last = -1; const made = [], end = () => { if (run && run.length > 1) made.push(run.reverse()); run = null; };
      for (let i = b, g = 0; i >= 0 && g < 4000; g++) { if (!canal[i]) { if (!run) run = last >= 0 ? [last] : []; run.push(i); if (tied[i]) break; tied[i] = 1; } else if (run) { run.push(i); end(); } last = i; i = from[i]; } end();
      for (const l of made.reverse()) { const d = add(name(l[0], l[l.length - 1]), () => ({ base: soft(l.map(pt), 8) })) ; fit(d, l); }
    }
    for (const [id, d] of dug.all) if (!now.has(id) && d.left === null) d.left = state.year; dug.year = -1; dug.at = -1e9; dug.dry = dry; return dug;
  }
  // the nets of all farmland that reaches into this rectangle (tiles)
  function* regionsIn(x0, y0, x1, y1) { fresh(); for (const r of regions.values()) if (r.x1 >= x0 - 2 && r.x0 <= x1 + 2 && r.y1 >= y0 - 2 && r.y0 <= y1 + 2) yield r; }
  function ready(rg) { if (!netOk(rg)) later('net' + rg.f.seed, () => net(rg)); const n = nets.get(rg.f.seed); return n && n.world === world ? n : null; } // (else the lanes of last year, or null)
  function netsIn(x0, y0, x1, y1) { const out = []; for (const r of regionsIn(x0, y0, x1, y1)) { const n = ready(r); if (n) out.push(n); } return out; }
  // The water of all farmland in this rectangle, for the map seen from far away: what is there is used, and only what is missing (or very old) is worked out in
  // the background. (`nets` keeps everything up to date, which is far too much for the whole map)
  function farWater(x0, y0, x1, y1) {
    const out = [], now = performance.now(); for (const rg of regionsIn(x0, y0, x1, y1)) {
      if (!rg.f.wet) continue; const n = nets.get(rg.f.seed), dug = n && n.world === world && n.dug; if (!n || n.world !== world) { later('net' + rg.f.seed, () => net(rg)); continue; } if (!dug) continue;
      if (!dug.list || (now - dug.at > 30000 && dug.year !== state.year)) later('water' + rg.f.seed, () => flow(rg.f.seed, dug)); if (dug.list) out.push(...dug.list);
    } return out;
  }
  const waterSig = (x0, y0, x1, y1) => { let q = 0; const b = { x0: x0 * A, y0: y0 * A, x1: x1 * A, y1: y1 * A }; for (const n of netsIn(x0, y0, x1, y1)) for (const o of n.ditches) if (meets(o, b)) q = Math.imul(q ^ o.h, 16777619) + 3 | 0; return q; }; // changes with the water in these tiles
  const NOWAYS = []; function cartWays(v) { fresh(); const r = regions.get(TownPlan.seedOf(TownPlan.hamlet(v))); return r && r.f.city.village === v ? ready(r)?.ways || NOWAYS : NOWAYS; }
  const WORKED = new Set(['paddy', 'strip', 'garden', 'orchard', 'spice']), worked = (x, y) => WORKED.has(kindAt(x, y)) && !TownGround.river(x, y, 4); // is there something to be done for a farm hand?
  // The new fields of a tile that somebody is making just now: { key, kind, L: length of the furrows, D: breadth across them (art pixels), q, at(s, d) = the place on the map (tiles)}
  const cellsAt = new Map(); let cellsOf = null, NOBODY = [];
  function tilling(i) {
    fresh(); const f = forFarms.get(i); if (!f || !f.m || f.m[1] !== HOME_UP || f.q <= 0 || f.q > 15) return NOBODY; if (cellsOf !== forFarms || cellsAt.size > 600) { cellsOf = forFarms; cellsAt.clear(); } const ep = epoch.get(f.seed) || 0; let l = cellsAt.get(i);
    if (!l || l.ep !== ep) {
      l = []; l.ep = ep; const N = world.size, X = i % N * A, Y = ((i / N) | 0) * A, seen = new Set(); for (let y = 4; y < A; y += 8) for (let x = 4; x < A; x += 8) {
        if (!at(f, X + x, Y + y) || P.way || !TILLED.has(P.b.kind)) continue; const b = P.b, I = P.i, J = P.j, key = b.c + '_' + b.r + '_' + I + '_' + J; if (b.mid[J * 12 + I] !== i || seen.has(key)) continue; seen.add(key); const yd = yardOf(f, b), u0 = b.U[J][I], v0 = b.V[J], w = P.w, h = P.h;
        if (yd && u0 < yd.p + YW && u0 + w > yd.p && v0 < yd.q + YH && v0 + h > yd.q) continue; const tall = b.kind === STRIP && b.tall, U = b.c * BW + LANE - shift(f, b.r) + u0, V = b.r * BH + WAY + v0; // (beside a farmyard the builders have enough to do)
        l.push({ key: f.seed + '_' + key, id: (b.sd + J * 12 + I) | 0, kind: NAMES[b.kind], L: tall ? h : w, D: tall ? w : h, at: (s, d) => { const m = toMap(f.seed, U + (tall ? d : s), V + (tall ? s : d)); return [m[0] / A, m[1] / A]; } });
      } cellsAt.set(i, l);
    }
    for (const c of l) { c.q = f.q; c.sown = sown(f.q); c.broken = broken(f.q); } return l;
  }
  return { tilling, onMeadow, get row() { return row; }, worked, fresh, idle, sig, pixel, near, kindAt, covers, objects, nets: netsIn, farWater, waterSig, cartWays };
})();
