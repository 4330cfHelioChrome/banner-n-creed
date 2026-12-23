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
  const axes = new Map(), blocks = new Map(), oks = new Map(), things = new Map(); let forWorld = null, forBuilt = null, forFarms = null;
  function fresh() { // what is remembered holds for one year (roads and towns grow)
    const b = builtTiles(), f = TownPlan.farmland(); if (forWorld !== world) { axes.clear(); blocks.clear(); }
    if (forWorld !== world || b !== forBuilt || f !== forFarms) { oks.clear(); things.clear(); forWorld = world; forBuilt = b; forFarms = f; }
  }
  // the fields of a town run at their own slight angle and bend with the land
  function axis(seed) { let a = axes.get(seed); if (!a) { const an = (h2(seed, 1) - 0.5) * 0.7; axes.set(seed, a = { c: Math.cos(an), s: Math.sin(an), p: h2(seed, 2) * 6.28 }); } return a; }
  const bendU = (y, p) => Math.sin(y * 0.011 + p) * 13, bendV = (x, p) => Math.sin(x * 0.0125 + p * 2) * 12 + Math.sin(x * 0.031 + p) * 3;
  function toMap(seed, u, v) { const a = axis(seed); let x = u * a.c - v * a.s, y = u * a.s + v * a.c; for (let k = 0; k < 5; k++) { const U = u - bendU(y, a.p), V = v - bendV(x, a.p); x = U * a.c - V * a.s; y = U * a.s + V * a.c; } return [x, y]; }

  function block(f, c, r) {
    const key = f.seed + '_' + f.ind + c + '_' + r; let b = blocks.get(key); if (b) return b;
    const n = smooth(c / 1.8, r / 1.8, f.seed + 5), h = h2(c, r, f.seed + 6), sd = (Math.imul(c, 7919) ^ Math.imul(r, 104729) ^ f.seed) | 0;
    let kind = f.wet && n < (f.ind === 'Grain' ? 0.6 : 0.3) ? PADDY : f.ind === 'Cattle' && h < 0.6 ? PASTURE : f.ind === 'Spice' && h < 0.55 ? SPICE : h < 0.56 ? STRIP : h < 0.72 ? GARDEN : h < 0.85 ? PASTURE : ORCHARD;
    b = { kind, sd, c, r, stage: 0, U: null, V: null, yard: (kind === STRIP || kind === PASTURE || kind === GARDEN) && h2(sd, 7) < 0.4 };
    const cut = (len, n2, j, s) => { const l = [0]; for (let k = 1; k < n2; k++) l.push((k + (h2(s, k, 8) - 0.5) * j) * len / n2); l.push(len); return l; };
    if (kind === PADDY) { const q = h2(sd, 9); b.stage = q < 0.12 ? 0 : q < 0.36 ? 1 : q < 0.68 ? 2 : q < 0.8 ? 3 : q < 0.94 ? 4 : 5; b.V = cut(PH, 5, 0.35, sd); b.U = b.V.map((_, k) => cut(PW, 4 + (h2(sd, k, 10) * 2 | 0), 0.55, sd + k * 31)); }
    else if (kind === STRIP) { b.tall = h2(sd, 11) < 0.45; b.V = b.tall ? cut(PH, 3, 0, sd) : cut(PH, 6, 0.5, sd); b.U = b.V.map(() => (b.tall ? cut(PW, 8, 0.5, sd) : cut(PW, 4, 0, sd))); }
    else if (kind === GARDEN) { b.V = cut(PH, 5, 0.2, sd); b.U = b.V.map((_, k) => cut(PW, 6, 0.3, sd + k * 17)); }
    else { b.V = cut(PH, 3, 0, sd); b.U = b.V.map(() => cut(PW, 4, 0, sd)); }
    blocks.set(key, b); return b;
  }
  // may a field lie here? (open land of this town, clear of roads, rivers and houses)
  function open(x, y, seed) {
    const N = world.size, tx = Math.floor(x / A), ty = Math.floor(y / A); if (tx < 1 || ty < 1 || tx >= N - 1 || ty >= N - 1) return false;
    const i = ty * N + tx; if (world.tiles[ty][tx] !== T.PLAIN) return false; const o = forFarms.get(i); if (o && o.seed !== seed) return false;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { // roads run from tile middle to tile middle
      const j = i + b * N + a; if (!state.roadTiles.has(j)) { if (!a && !b && forBuilt.has(j)) return false; continue; } const px = x - (tx + a + 0.5) * A, py = y - (ty + b + 0.5) * A; if (px * px + py * py < 400) return false;
      for (const [dx, dy] of DIRS8) if (state.roadTiles.has(j + dy * N + dx)) { const l2 = A * A * (dx * dx + dy * dy), t = (px * dx + py * dy) * A / l2; if (t > 0 && t < 1) { const ex = px - dx * A * t, ey = py - dy * A * t; if (ex * ex + ey * ey < 400) return false; } }
    }
    return !TownGround.river(x, y, 9);
  }
  function cellOk(f, b, i, j) {
    const key = f.seed + '_' + b.c + '_' + b.r + '_' + i + '_' + j; let k = oks.get(key); if (k !== undefined) return k;
    const u0 = b.c * BW + LANE - shift(f, b.r) + b.U[j][i], u1 = u0 + b.U[j][i + 1] - b.U[j][i], v0 = b.r * BH + WAY + b.V[j], v1 = v0 + b.V[j + 1] - b.V[j], N = world.size, m = toMap(f.seed, (u0 + u1) / 2, (v0 + v1) / 2), t = forFarms.get(Math.floor(m[1] / A) * N + Math.floor(m[0] / A));
    k = !!t && t.seed === f.seed; for (let q = 0; q < 9 && k; q++) { const p = toMap(f.seed, u0 + 2 + (u1 - u0 - 4) * (q % 3) / 2, v0 + 2 + (v1 - v0 - 4) * ((q / 3) | 0) / 2); if (!open(p[0], p[1], f.seed)) k = false; }
    oks.set(key, k); return k;
  }
  const shift = (f, r) => h2(r, f.seed, 3) * BW, find = (l, v) => { let k = 0; while (k < l.length - 2 && v >= l[k + 1]) k++; return k; };

  // Where in the farmland is this point? Fills `P` and returns true when a field, a lane or a canal is there
  const P = { b: null, i: 0, j: 0, a: 0, d: 0, w: 0, h: 0, p: 0, q: 0, way: 0, g: 0, u: 0, v: 0, yard: false };
  function at(f, x, y) {
    const ax = axis(f.seed), u = x * ax.c + y * ax.s + bendU(y, ax.p), v = -x * ax.s + y * ax.c + bendV(x, ax.p), r = Math.floor(v / BH), qv = v - r * BH, uu = u + shift(f, r), c = Math.floor(uu / BW), qu = uu - c * BW;
    P.u = u; P.v = v; P.way = 0; P.yard = false;
    if (qv < WAY) { // between two rows of blocks: a canal or a lane, where there is a field on either side
      const up = side(f, r - 1, u, PH - 2), dn = side(f, r, u, 2); if (!up && !dn) return false; P.way = (r & 1) === 0 && f.wet ? 2 : 1; P.g = qv; P.a = u; P.b = dn || up; return true;
    }
    const b = block(f, c, r);
    if (qu < LANE) { const q = qv - WAY, o = block(f, c - 1, r), jb = find(b.V, q), jo = find(o.V, q); if (!cellOk(f, b, 0, jb) && !cellOk(f, o, o.U[jo].length - 2, jo)) return false; P.way = 3; P.g = qu; P.a = v; P.b = b; return true; }
    P.b = b; P.p = qu - LANE; P.q = qv - WAY; const j = P.j = find(b.V, P.q), U = b.U[j], i = P.i = find(U, P.p); if (!cellOk(f, b, i, j)) return false;
    P.a = P.p - U[i]; P.d = P.q - b.V[j]; P.w = U[i + 1] - U[i]; P.h = b.V[j + 1] - b.V[j]; P.yard = b.yard && P.p < 78 && P.q < 60; return true;
  }
  function side(f, r, u, q) { const uu = u + shift(f, r), c = Math.floor(uu / BW), qu = uu - c * BW, b = block(f, c, r), j = find(b.V, q); return cellOk(f, b, find(b.U[j], Math.max(0, qu - LANE)), j) ? b : null; }

  // ---- colours ----
  const CROP = [ // [furrow, plant, light, plants stand apart]
    [0xb58f34, 0xd6b34a, 0xecd077, 0], [0xa9b356, 0xc3c96a, 0xd9dd8a, 0], [0x5f8a3c, 0x7bab48, 0x99c560, 0], [0x7a5a3c, 0x8f6c48, 0xa07c55, 0], [0x7a5a3c, 0x5d9a48, 0x86c060, 1], [0x6f8a48, 0x7f98cc, 0xa3b6e0, 0], [0x7a5a3c, 0x7fae48, 0xe08a3a, 1], [0xc2a45a, 0xcfb46c, 0xdec688, 0]];
  const BERRY = [0xb084c0, 0xc8483a, 0x4f8a3e, 0xe0a83a], grass = (n1, r) => pack(0x8fb95e, 0.92 + (n1 - 0.5) * 0.22 + (r < 0.07 ? 0.1 : r > 0.95 ? -0.1 : 0));
  // The colour of one pixel (canvas order), 0 = no field here. r = a random number of the pixel, n1 = smooth noise 0..1.
  // far: the plain colour for the pictures of the distant views (one pixel there covers 8 x 8 of these)
  function pixel(f, x, y, r, n1, far) {
    if (!at(f, x, y)) return 0;
    const b = P.b, iu = Math.floor(P.u), iv = Math.floor(P.v);
    if (P.way === 2) { // canal: banks, water, a plank here and there
      const e = Math.min(P.g, WAY - P.g); if (far) return pack(0x6fa3bd, 1); if (((iu % 170) + 170) % 170 < 7) return pack(iu & 1 ? 0x9b7443 : 0xb08a55, 1);
      return e < 1 ? pack(0x86a552, 0.9 + r * 0.12) : e < 2.2 ? pack(0x6d5a3a, 0.95) : pack(0x4c8fb5, 0.95 + (r < 0.05 ? 0.35 : 0) + (P.g < 4 ? -0.1 : 0));
    }
    if (P.way) { const w = P.way === 1 ? WAY : LANE, e = Math.min(P.g, w - P.g); if (far) return pack(P.way === 1 ? 0xb9a573 : 0x93a862, 1); return e < 1 + r * 0.9 ? grass(n1, r) : pack(0xb79f6e, Math.abs(P.g - w / 2) < 0.8 && P.way === 1 ? 1.06 : 0.92 + r * 0.1); }
    if (P.yard) { const e = Math.min(P.p, P.q, 78 - P.p, 60 - P.q); return e < 2 + n1 * 5 ? grass(n1, r) : pack(0xbaa06d, 0.94 + r * 0.1 + (n1 - 0.5) * 0.1); }
    const e = Math.min(P.a, P.w - P.a, P.d, P.h - P.d), id = h2(P.i, P.j, b.sd);
    if (b.kind === PADDY) {
      let s = b.stage; if (id < 0.12) s = Math.max(0, s - 1); else if (id > 0.88) s = Math.min(5, s + 1);
      if (far) return pack([0x84b28e, 0x7cae76, 0x74ab4c, 0xa9b552, 0xd3b14c, 0xb79f68][s], (e < 5 ? 0.9 : 1.02));
      if (e < 1.7) return pack(e < 0.7 ? 0xa3bf70 : 0x82a552, 0.93 + r * 0.1); // the bund
      if (P.d < 3.4) return pack(s < 2 ? 0x5f8fa2 : s < 4 ? 0x5c8f3e : 0x9c7f34, 0.95); // its shade: every row lies a step lower
      const k = Math.floor(P.a) % 4 === 1 && Math.floor(P.d) % 3 !== 0;
      if (s < 2) { // under water, but always planted: tufts of seedlings in rows (small at first), their dark image in the water
        const q = Math.floor(P.a + (Math.floor(P.d / 4) & 1) * 2) % (s ? 4 : 5), z = Math.floor(P.d) % 4;
        if (z < 2 && q === 1) return pack(z ? 0x79b04a : 0xa2d468, 0.94 + r * 0.14); if (s && z === 1 && (q === 0 || q === 2)) return pack(0x86bd58, 0.92 + r * 0.14);
        if (z === 2 && q === 1) return pack(0x5b8a80, 1); return pack(0x86b3b4, 0.95 + (n1 - 0.5) * 0.12);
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
    if (b.kind === SPICE) { // hedge rows of bushes in flower or berry
      const c = BERRY[(h2(b.sd, 4) * 4) | 0]; if (far) return pack(Pix3D.mix(0x6d8f4a, c, 0.4), 1); if (edge < 2) return pack(0x8cb259, 0.9 + r * 0.12);
      const q = Math.floor(P.q) % 9; return q < 5 ? pack(r < 0.22 && q < 4 ? c : q === 0 ? 0x86b456 : q < 3 ? 0x5f9440 : 0x44702f, 0.95 + r * 0.1) : pack(0xa98a5a, q === 5 ? 0.78 : 0.95 + r * 0.06);
    }
    if (far) return pack(b.kind === PASTURE ? 0x92bd60 : 0x86b058, 1);
    if (b.kind === PASTURE && edge > 2 && edge < 4) { const l = P.p < 5 || PW - P.p < 5 ? iv : iu; return pack(((l % 9) + 9) % 9 < 2 ? 0x6b4b2c : 0xa9875a, 1); } // the fence
    return grass(n1, r);
  }
  // What grows or lies here: 'paddy', 'pasture', ... or null (for the animals and the farm hands)
  const NAMES = [null, 'paddy', 'strip', 'garden', 'pasture', 'orchard', 'spice'];
  function kindAt(x, y) { fresh(); const f = near(Math.floor(x / A), Math.floor(y / A)); return f && at(f, x, y) && !P.way ? (P.yard ? 'yard' : NAMES[P.b.kind]) : null; }
  const covers = (x, y) => { const f = near(Math.floor(x / A), Math.floor(y / A)); return !!f && at(f, x, y); };
  function near(tx, ty) { const N = world.size, f = forFarms.get(ty * N + tx); if (f) return f; for (const [dx, dy] of DIRS8) { const g = forFarms.get((ty + dy) * N + tx + dx); if (g) return g; } return null; }

  // ---- what stands in the fields: trees along the lanes, orchards, hay, scarecrows, farmsteads ----
  function thingsOf(f, b) {
    const key = f.seed + '_' + b.c + '_' + b.r; let l = things.get(key); if (l) return l; things.set(key, l = []);
    const u0 = b.c * BW + LANE - shift(f, b.r), v0 = b.r * BH + WAY, add = (kind, p, q, o) => { const m = toMap(f.seed, u0 + p, v0 + q); l.push(Object.assign({ kind, x: m[0], y: m[1], sd: (b.sd + p * 31 + q * 1009) | 0 }, o)); };
    const ok = (p, q) => { const j = find(b.V, q); return cellOk(f, b, find(b.U[j], p), j); }, sd = b.sd;
    const row = h2(b.r, f.seed, 13), tree = ['poplar', 'oak', 'birch', 'poplar'][(row * 16 | 0) & 3]; if (row < 0.55) for (let p = 12; p < PW; p += 38) if (h2(sd, p, 14) < 0.55 && ok(p, 2)) add(tree, p, -WAY + 1); // an avenue
    if (b.yard && ok(8, 8) && ok(70, 8) && ok(8, 52) && ok(70, 52)) {
      const r = [h2(sd, 21), h2(sd, 22), h2(sd, 23), 0.2, h2(sd, 24)]; add('house', 22, 20, { it: { t: 'house', a: axisAngle(f), w: 18, d: 14, r, sh: (h2(sd, 25) * 3) | 0, sd, dist: 9, h: 24, big: 18 } });
      add('barn', 54, 24, { it: { t: 'house', a: axisAngle(f) + Math.PI, w: 22, d: 15, r: [r[1], r[0], r[2], 0.1, 0.4], sh: 0, sd: sd + 9, dist: 9, h: 24, big: 22 } }); add('hay', 14, 48); add('hay', 24, 51); add('apple', 66, 48); add('oak', 4, 6);
    }
    const free = (p, q) => ok(p, q) && !(b.yard && p < 86 && q < 68);
    if (b.kind === ORCHARD) { const t = h2(sd, 15) < 0.3 ? 'cherry' : 'apple'; for (let q = 16; q < PH - 4; q += 27) for (let p = 14; p < PW - 4; p += 27) if (free(p, q) && h2(p, q, sd) < 0.93) add(t, p, q); }
    else if (b.kind === PASTURE) { for (let k = 0; k < 4; k++) { const p = 20 + h2(sd, k, 16) * (PW - 40), q = 24 + h2(sd, k, 17) * (PH - 40); if (free(p, q)) add(k < 1 ? 'oak' : k < 2 ? 'bush' : 'hay', p, q); } }
    else for (let j = 0; j < b.V.length - 1; j++) for (let i = 0; i < b.U[j].length - 1; i++) { // sheaves on stubble, scarecrows among the ripe corn
      const h = h2(i, j, sd + 18), p = (b.U[j][i] + b.U[j][i + 1]) / 2, q = (b.V[j] + b.V[j + 1]) / 2; if (!free(p, q)) continue;
      const c = b.kind === STRIP ? (h2(b.tall ? i : j, 3, sd) * CROP.length) | 0 : -1;
      if ((b.kind === PADDY && b.stage === 5) || c === 7) { if (h < 0.8) { add('hay', p - 9, q + 2); add('hay', p + 9, q + 3); } } else if (((b.kind === PADDY && b.stage > 2) || c === 0) && h < 0.09) add('scare', p, q);
    }
    return l;
  }
  const axisAngle = (f) => Math.atan2(axis(f.seed).s, axis(f.seed).c);
  function objects(x0, y0, x1, y1) { // all of them in this rectangle (art pixels), front ones last
    fresh(); const N = world.size, out = [], seen = new Set();
    for (let ty = Math.max(0, Math.floor(y0 / A) - 4); ty <= Math.min(N - 1, y1 / A + 4); ty++) for (let tx = Math.max(0, Math.floor(x0 / A) - 4); tx <= Math.min(N - 1, x1 / A + 4); tx++) {
      const f = forFarms.get(ty * N + tx); if (!f) continue; const ax = axis(f.seed), x = (tx + 0.5) * A, y = (ty + 0.5) * A, u = x * ax.c + y * ax.s + bendU(y, ax.p), v = -x * ax.s + y * ax.c + bendV(x, ax.p), r = Math.floor(v / BH), c = Math.floor((u + shift(f, r)) / BW), key = f.seed + '_' + c + '_' + r;
      if (seen.has(key)) continue; seen.add(key); for (const o of thingsOf(f, block(f, c, r))) if (o.x > x0 && o.x < x1 && o.y > y0 && o.y < y1) { o.f = f; out.push(o); }
    }
    return out.sort((a, b) => a.y - b.y);
  }
  return { fresh, pixel, near, kindAt, covers, objects };
})();
