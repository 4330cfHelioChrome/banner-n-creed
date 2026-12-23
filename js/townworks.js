// ---------- TownHarbor and TownCastle: ports and fortifications of the town view (LOD 5) ----------
// Render-only, drawn into the ground chunks with Pix3D from the simulation's dock tile and castle pieces (city.castle.segs).
const TownHarbor = (() => {
  const A = TOWN_ART, { h2, box, drum, frame, pt, line, dot, poly, MAT, gable, mul } = Pix3D;
  // A quay along the shore, a fan of piers with side jetties, a mole with a lighthouse, and berths for the ships.
  // Every piece has the city size from which it is there (min), so a port grows from one jetty to a maze of piers.
  function plan(c, seed, e, items, put) {
    const d = c.dock || c.lakeDock; if (!d) return null;
    const lake = !c.dock, N = world.size, W = TownGround.wetness, wet = (x, y) => W(x, y) > 0.5;
    let vx = 0, vy = 0; // out to sea: away from the land around the dock
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const X = d.x + x, Y = d.y + y, l = Math.hypot(x, y); if (!l || l > 4.5 || X < 0 || Y < 0 || X >= N || Y >= N) continue; const s = isWater(world, X, Y) ? 1 : -1; vx += s * x / l; vy += s * y / l; }
    if (Math.hypot(vx, vy) < 0.5) { vx = d.x - c.x; vy = d.y - c.y; }
    const l = Math.hypot(vx, vy) || 1; vx /= l; vy /= l;
    const nx = -vy, ny = vx, bx = (d.x + 0.5) * A, by = (d.y + 0.5) * A, shore = [], piers = [], slots = [], quay = [], decor = [];
    const span = lake ? 1 : 4;
    for (let q = -span; q <= span; q++) { // where the shore is, at steps of 46 px along the coast
      const x0 = bx + nx * q * 46, y0 = by + ny * q * 46; let hit = null;
      for (let u = -110; u < 90; u += 3) if (!wet(x0 + vx * (u - 6), y0 + vy * (u - 6)) && wet(x0 + vx * u, y0 + vy * u) && wet(x0 + vx * (u + 14), y0 + vy * (u + 14))) { hit = [x0 + vx * u, y0 + vy * u]; if (u > -40) break; }
      shore.push(hit);
    }
    const minOf = (q) => (lake ? 0 : [0, 7, 14, 24, 40][Math.abs(q)]);
    for (let q = -span; q < span; q++) { const a = shore[q + span], b = shore[q + span + 1]; if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 90) quay.push({ a, b, min: Math.max(minOf(q), minOf(q + 1)) }); }
    const reach = (x, y, dx, dy, max) => { let u = 0; while (u < max && wet(x + dx * (u + 6), y + dy * (u + 6))) u += 4; return u; };
    for (let q = -span; q <= span; q++) {
      const a = shore[q + span]; if (!a || (!lake && (q & 1) && Math.abs(q) === 3)) continue;
      const t = (h2(q, 5, seed) - 0.5) * 0.3, dx = vx + nx * t, dy = vy + ny * t, len = reach(a[0], a[1], dx, dy, lake ? 52 : 100 + h2(q, 6, seed) * 90 - Math.abs(q) * 10); if (len < 24) continue;
      const min = minOf(q), an = Math.atan2(dy, dx), main = { x: a[0] - dx * 8, y: a[1] - dy * 8, a: an, l: len + 8, w: q ? 8 : 11, min }; piers.push(main);
      if (lake) continue;
      const side = h2(q, 7, seed) < 0.5 ? 1 : -1; // jetties for small craft on one side, great ships along the other
      for (const s of [-side, side]) for (let u = 40; u < len + 10; u += 12) slots.push({ x: a[0] + dx * u - dy * s * (main.w / 2 + 15), y: a[1] + dy * u + dx * s * (main.w / 2 + 15), a: an + (h2(u, q) < 0.5 ? Math.PI : 0), small: false, min });
      for (let u = 34; u < len - 6; u += 30) { // side jetties
        const px = a[0] + dx * u, py = a[1] + dy * u, sx = -dy * side, sy = dx * side, r = reach(px, py, sx, sy, 17 + h2(q, u, seed) * 7); if (r < 12) continue;
        piers.push({ x: px, y: py, a: Math.atan2(sy, sx), l: r, w: 5, min: min + 3 + u / 12 });
        slots.push({ x: px + dx * 9 + sx * 19, y: py + dy * 9 + sy * 19, a: Math.atan2(sy, sx), small: true, min: min + 3 + u / 12 });
      }
      decor.push({ x: a[0] + dx * (len - 2), y: a[1] + dy * (len - 2), t: 'lamp', min }); if (h2(q, 8, seed) < 0.75) decor.push({ x: a[0] + dx * 14, y: a[1] + dy * 14, t: 'crane', min: min + 6, a: an });
      for (let u = 16; u < len; u += 13) decor.push({ x: a[0] + dx * u + nx * (h2(u, q) - 0.5) * 6, y: a[1] + dy * u + ny * (h2(u, q) - 0.5) * 6, t: 'cargo', min: min + (h2(u, q, 4) * 20 | 0), sd: u * 7 + q });
    }
    if (!lake) for (let k = 0; k < piers.length; k++) for (let j = k + 1; j < piers.length; j++) { // walkways that tie neighbouring piers together
      const p = piers[k], q = piers[j]; if (p.w < 8 || q.w < 8) continue; const u = 0.35 + h2(k, j, seed) * 0.4, a = [p.x + Math.cos(p.a) * p.l * u, p.y + Math.sin(p.a) * p.l * u], b = [q.x + Math.cos(q.a) * q.l * u, q.y + Math.sin(q.a) * q.l * u], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); if (len > 88 || h2(k, j, 9) < 0.35) continue;
      let ok = true; for (let t = 0.1; t < 1; t += 0.1) if (!wet(a[0] + dx * t, a[1] + dy * t)) ok = false; if (ok) piers.push({ x: a[0], y: a[1], a: Math.atan2(dy, dx), l: len, w: 6, min: Math.max(p.min, q.min) + 8 });
    }
    let mole = null; // a breakwater of rocks curving round the harbour, with a lighthouse at its head
    if (!lake) for (const s of [1, -1]) {
      const a = shore[span + s * span]; if (!a || mole) continue; const pts = [];
      for (let u = 0; u <= 26; u++) { const k = u / 26, x = a[0] + vx * Math.sin(k * 1.5) * 210 + nx * s * (34 - k * k * 90), y = a[1] + vy * Math.sin(k * 1.5) * 210 + ny * s * (34 - k * k * 90); if (!wet(x, y) && u > 2) break; pts.push([x, y]); }
      if (pts.length > 14) { mole = { pts, min: 18 }; const h = pts[pts.length - 1]; put('lighthouse', h[0], h[1], 0, 0); items[items.length - 1].min = 18; items[items.length - 1].k = Math.min(17, c.footprint.length - 1); }
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of piers) for (const u of [0, p.l]) { const x = p.x + Math.cos(p.a) * u, y = p.y + Math.sin(p.a) * u; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (mole) for (const [x, y] of mole.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    // berths: a ship lies where its whole hull is on open water, clear of every pier, of the mole and of the ships already placed
    const free = [], seg = (x, y, p) => { const c = Math.cos(p.a), s = Math.sin(p.a), u = clamp((x - p.x) * c + (y - p.y) * s, 0, p.l); return Math.hypot(x - p.x - c * u, y - p.y - s * u) - p.w / 2; };
    const clear = (s, L, B) => { const c = Math.cos(s.a), n = Math.sin(s.a); for (let u = -L; u <= L; u += L / 4) { const x = s.x + c * u, y = s.y + n * u, b = B * (Math.abs(u) > L * 0.8 ? 0.5 : 1); if (!wet(x, y) || !wet(x - n * b, y + c * b) || !wet(x + n * b, y - c * b)) return false; for (const p of piers) if (seg(x, y, p) < b) return false; if (mole) for (const m of mole.pts) if (Math.hypot(m[0] - x, m[1] - y) < b + 14) return false; for (const f of free) if (seg(x, y, { x: f.x - Math.cos(f.a) * f.L, y: f.y - Math.sin(f.a) * f.L, a: f.a, l: f.L * 2, w: f.B * 2 }) < b + 1) return false; } return true; };
    slots.sort((a, b) => a.min - b.min);
    for (const [small, L, B] of [[false, 58, 14], [false, 42, 11], [false, 31, 11], [true, 12, 4]]) for (const s of slots) if (s.small === small && !s.L && clear(s, L, B)) { s.L = L; s.B = B; free.push(s); }
    free.sort((a, b) => a.min - b.min);
    return { piers, quay, slots: free, decor, mole, lake, out: [vx, vy], box: [x0 - 40, y0 - 60, x1 + 40, y1 + 40] };
  }
  const near = (p, x, y) => p.harbor.quay.some(q => Math.hypot(x - (q.a[0] + q.b[0]) / 2, y - (q.a[1] + q.b[1]) / 2) < 34);
  const DECK = MAT.planks(0xa9855a), FACE = (u, v) => (Math.floor(u) % 9 < 2 ? 0x4b3522 : 0x2f2a28);
  function draw(p, ox, oy, S) {
    const h = p.harbor, n = p.c.size; if (h.box[0] > ox + S || h.box[2] < ox || h.box[1] > oy + S || h.box[3] < oy) return;
    const strip = (x, y, a, l, w, z, top, face) => { const f = frame(x, y, a); box(f, 0, -w / 2, l, w / 2, 0, z, face, (u, v) => top(v, u)); return f; };
    for (const q of h.quay) if (q.min <= n) { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; strip(q.a[0], q.a[1], Math.atan2(dy, dx), Math.hypot(dx, dy) + 1, 15, 4, MAT.slabs(0xb4aa96, 4), MAT.wall({ k: 'stone', base: 0x8d8576, trim: 0x8d8576, w: 40, noWin: 1 })); }
    for (const q of h.piers) if (q.min <= n) {
      const f = strip(q.x, q.y, q.a, q.l, q.w, 3.6, (u, v) => DECK(u, v), FACE);
      for (let u = 6; u < q.l; u += 12) for (const s of [-1, 1]) line(pt(f, u, s * q.w / 2, 0), pt(f, u, s * q.w / 2, 6), 0x5a4028, 2);
    }
    if (h.mole && h.mole.min <= n) h.mole.pts.forEach(([x, y], k) => { for (let j = 0; j < 9; j++) Flora.put('rock', k * 9 + j, x + (h2(k, j, 1) - 0.5) * 20, y + (h2(k, j, 2) - 0.5) * 14); });
    for (const q of h.decor) if (q.min <= n) {
      const f = frame(q.x, q.y);
      if (q.t === 'lamp') { line([q.x, q.y, 3], [q.x, q.y, 14], 0x3a3028); dot(q.x, q.y, 15, 0xffd860, 3); }
      else if (q.t === 'crane') { box(f, -4, -4, 4, 4, 3, 9, MAT.stripes(0x8a6236, 0x6b4b2c), 0x9b7443); line([q.x, q.y, 9], [q.x, q.y, 26], 0x6b4b2c, 2); const ex = q.x + Math.cos(q.a + 1.2) * 15, ey = q.y + Math.sin(q.a + 1.2) * 15; line([q.x, q.y, 22], [ex, ey, 30], 0x7a5a38, 2); line([q.x, q.y, 26], [ex, ey, 30], 0xc9b890); line([ex, ey, 30], [ex, ey, 14], 0xc9b890); box(frame(ex, ey), -2, -2, 2, 2, 10, 14, 0xb98f58, 0xd0a468); }
      else { const r = h2(q.sd, 3); if (r < 0.35) drum(f, 0, 0, 1.8, 1.8, 8, 3.6, 7, 0x8a5a30, 0xb98f58); else if (r < 0.7) box(f, -2, -2, 2, 2, 3.6, 7.6, MAT.stripes(0x9b7443, 0x805c33), 0xb98f58); else for (let j = 0; j < 5; j++) dot(q.x - 2 + j, q.y + (j & 1), 4, j & 1 ? 0x7f98a0 : 0xa8bcc0, 2); }
    }
  }
  // how far a spot is from the nearest pier (art pixels), and where the rocks of the mole push a hull
  function pierGap(p, x, y) { let d = 99; for (const q of p.harbor.piers) if (q.min <= p.c.size) { const c = Math.cos(q.a), s = Math.sin(q.a), u = clamp((x - q.x) * c + (y - q.y) * s, 0, q.l); d = Math.min(d, Math.hypot(x - q.x - c * u, y - q.y - s * u) - q.w / 2); } return d; }
  const onMole = (p, x, y) => !!p.harbor.mole && p.harbor.mole.min <= p.c.size && p.harbor.mole.pts.some(m => Math.hypot(m[0] - x, m[1] - y) < 15);
  return { plan, draw, near, pierGap, onMole };
})();

const TownCastle = (() => {
  const A = TOWN_ART, { h2, mul, mix, box, drum, dome, frame, pt, line, dot, poly, MAT } = Pix3D, geos = new WeakMap();
  // The wall ring as a smooth line: piece centres pulled toward their neighbours, so walls run at any angle, not in steps
  function geo(c) {
    const cs = c.castle; let g = geos.get(cs.segs); if (g) return g;
    const at = new Map(cs.segs.map((s, k) => [s.i, k])), N = world.size, nb = cs.segs.map(s => [s.i - 1, s.i + 1, s.i - N, s.i + N].map(i => at.get(i)).filter(k => k !== undefined));
    let P = cs.segs.map(s => [(s.x + 0.5) * A, (s.y + 0.5) * A]); const base = P;
    for (let it = 0; it < 3; it++) P = P.map((p, k) => (cs.segs[k].type === 'gate' || nb[k].length !== 2 ? p : [0, 1].map(j => (P[nb[k][0]][j] + 2 * p[j] + P[nb[k][1]][j]) / 4)));
    P = P.map((p, k) => { const d = Math.hypot(p[0] - base[k][0], p[1] - base[k][1]), m = 24; return d > m ? [base[k][0] + (p[0] - base[k][0]) * m / d, base[k][1] + (p[1] - base[k][1]) * m / d] : p; });
    const inside = new Set(cs.region), wall = new Set(cs.segs.map(s => s.i)), cx = (c.x + 0.5) * A, cy = (c.y + 0.5) * A;
    const out = P.map((p, k) => { // which way is outside
      const a = nb[k].length ? P[nb[k][0]] : p, b = nb[k].length > 1 ? P[nb[k][1]] : p; let tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
      const t = (s) => { const i = Math.floor((p[1] + ny * s * 52) / A) * N + Math.floor((p[0] + nx * s * 52) / A); return inside.has(i) ? (wall.has(i) ? 0.5 : 1) : 0; }, i1 = t(1), i2 = t(-1);
      if (i1 > i2 || (i1 === i2 && nx * (p[0] - cx) + ny * (p[1] - cy) < 0)) { nx = -nx; ny = -ny; } return [nx, ny];
    });
    g = { P, nb, out }; geos.set(cs.segs, g); return g;
  }
  function moat(p, disc) {
    const cs = p.c.castle, g = geo(p.c); if (cs.progress < cs.segs.length * 0.5) return;
    cs.segs.forEach((s, k) => { if (s.type === 'gate' || !s.on) return; for (const j of g.nb[k]) { if (cs.segs[j].type === 'gate') continue; for (let u = 0; u < 0.52; u += 0.04) disc(g.P[k][0] + (g.P[j][0] - g.P[k][0]) * u + (g.out[k][0] * (1 - u) + g.out[j][0] * u) * 21, g.P[k][1] + (g.P[j][1] - g.P[k][1]) * u + (g.out[k][1] * (1 - u) + g.out[j][1] * u) * 21, 6, k); } });
  }
  const H = 27, TH = 44;
  function slit(base) { const w = MAT.wall({ k: 'stone', base, trim: base, w: 64, noWin: 1, seed: 7 }); return (u, v) => { const a = ((u % 16) + 16) % 16; return v > 12 && v < 17 && a > 7 && a < 8.6 ? 0x231f1b : v < 3 ? mul(w(u, v), 0.82) : w(u, v); }; }
  function shield(x, y, z, col) { for (let j = 0; j < 8; j++) { const w = j < 4 ? 3 : 7 - j; for (let k = -w; k <= w; k++) dot(x + k, y, z - j, Math.abs(k) === w || j === 0 ? 0xe9d9a0 : k === 0 || j === 3 ? 0xf4ecd4 : col); } } // the coat of arms
  function banner(x, y, z, col, h = 11) { for (let j = 0; j < h; j++) for (let k = -2; k <= 2; k++) if (!(j > h - 3 && k === 0)) dot(x + k, y, z - j, Math.abs(k) === 2 ? mul(col, 0.7) : j > 2 && j < 6 && Math.abs(k) < 2 ? 0xf4ecd4 : col); }
  function flag(x, y, z, col) { line([x, y, z], [x, y, z + 13], 0x3f3226); for (let j = 0; j < 5; j++) for (let k = 1; k < 9; k++) dot(x + k, y, z + 13 - j - (k > 4 ? 1 : 0), j === 2 ? 0xf4ecd4 : col); }
  function rubble(x, y, sd) { for (let q = 0; q < 14; q++) { const a = h2(sd, q, 1) * 6.283, r = h2(sd, q, 2) * 24, s = 2 + h2(sd, q, 3) * 4; box(frame(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, h2(sd, q, 4) * 3), -s, -s * 0.7, s, s * 0.7, 0, 2 + h2(sd, q, 5) * 6, 0x8d877a, 0xa59f92); } }
  function draw(p, ox, oy, S, castBox, nat) {
    const c = p.c, cs = c.castle, g = geo(c), col = nat.col, base = mix(p.e.stoneC, 0xa49d8e, 0.4), wall = slit(base), walk = MAT.slabs(mul(base, 0.92), 4), roofC = [0x46586e, 0x8d3f33, 0x55606c][Math.abs(c.x + c.y) % 3], next = cs.progress < cs.segs.length ? cs.order[cs.progress] : null;
    cs.segs.forEach((s, k) => {
      const [x, y] = g.P[k]; if (x < ox - 70 || y < oy - 50 || x > ox + S + 70 || y > oy + S + 100) return;
      if (!s.on) { if (s === next) { for (const [a, b] of [[-14, -6], [14, -6], [-14, 8], [14, 8]]) line([x + a, y + b, 0], [x + a, y + b, 24], 0x8a6236, 2); for (const z of [9, 20]) { line([x - 14, y + 8, z], [x + 14, y + 8, z], 0xa97b45, 2); line([x - 14, y - 6, z], [x + 14, y - 6, z], 0xa97b45, 2); } box(frame(x, y), -12, -5, 12, 6, 0, 8, wall, walk); } return; }
      const hp = s.hp / s.max, n = g.out[k]; if (hp <= 0) { rubble(x, y, s.i); return; }
      for (const j of g.nb[k]) { // half the wall toward each neighbour, in short lengths so damage can bite pieces out
        const q = g.P[j], dx = q[0] - x, dy = q[1] - y, len = Math.hypot(dx, dy) / 2, m = Math.max(1, Math.round(len / 6)), st = len / m, f = frame(x, y, Math.atan2(dy, dx)), sy = n[0] * -f.s + n[1] * f.c > 0 ? 1 : -1;
        castBox(x + dx / 4, y + dy / 4, f.a, len, 13, H, ox, oy);
        for (let u = 0; u < m; u++) {
          const r = h2(s.i, u + j * 9, 3), hit = hp < 0.8 && r < (1 - hp) * 0.9, hh = hit ? H * (0.45 + h2(s.i, u, 5) * 0.4) : H, sw = (a, b) => wall(a + u * st + s.x * 64, b);
          box(f, u * st, -6.5, (u + 1) * st + 0.3, 6.5, 0, hh, sw, walk); if (hit) continue;
          box(f, u * st, sy * 6.5 - 1.2, (u + 1) * st + 0.3, sy * 6.5 + 1.2, hh - 2, hh + 2, wall, mul(base, 1.08)); // parapet, merlons outside, a low rail inside
          box(f, u * st + 0.8, sy * 6.5 - 1.2, u * st + st * 0.62, sy * 6.5 + 1.2, hh + 2, hh + 6, wall, mul(base, 1.15)); box(f, u * st, -sy * 6.3 - 0.6, (u + 1) * st + 0.3, -sy * 6.3 + 0.6, hh, hh + 2, wall, base);
        }
        if (n[1] > 0.5 && hp > 0.5 && (s.i & 1)) banner(x + dx * 0.25, y + dy * 0.25 + 7, H - 4, col);
      }
      const f = frame(x, y);
      if (s.type === 'tower') {
        const big = (s.i % 3) === 0, r = big ? 15 : 13, h = (big ? TH + 8 : TH) * (hp < 0.4 ? 0.7 : 1); castBox(x, y, 0, r * 1.8, r * 1.8, h, ox, oy);
        drum(f, 0, 0, r + 1.5, r, 16, 0, 6, wall); drum(f, 0, 0, r, r, 16, 0, h, wall, walk); drum(f, 0, 0, r, r + 2.6, 16, h - 5, h, mul(base, 0.86)); drum(f, 0, 0, r + 2.6, r + 2.6, 16, h, h + 3, wall, walk);
        for (let q = 0; q < 12; q++) { if (hp < 0.7 && h2(s.i, q, 6) > hp) continue; const a = q / 12 * 6.283; box(frame(x + Math.cos(a) * (r + 1.6), y + Math.sin(a) * (r + 1.6), a), -1.2, -2.2, 1.2, 2.2, h + 3, h + 7, wall, mul(base, 1.15)); }
        if (hp > 0.45) { drum(f, 0, 0, r - 4, r - 4, 14, h + 3, h + 12, wall); drum(f, 0, 0, r - 1.5, 0, 14, h + 12, h + (big ? 38 : 31), MAT.roof('tile', roofC, s.i)); flag(x, y, h + (big ? 37 : 30), col); }
        const q = pt(f, 0, r + 0.6, 0); if (hp > 0.5) shield(q[0], q[1] + 0.5, h - 10, col); for (const z of [14, 24]) for (const a of [-7, 7]) { dot(x + a, y + r * 0.86, z, 0x231f1b); dot(x + a, y + r * 0.86, z + 1.5, 0x231f1b); }
      } else if (s.type === 'gate') { // gatehouse: two round towers, an arch with a portcullis, arms and banners
        const a = Math.atan2(n[1], n[0]) - Math.PI / 2, F = frame(x, y, a), hh = 34, br = c.castle.siege && castleBesieged(state, c); castBox(x, y, a, 40, 22, hh, ox, oy);
        const face = (u, v) => { const d = Math.abs(u - 11); if (d < 6.2 && v < 17 && (v < 11 || d * d + (v - 11) * (v - 11) < 38)) { if (d > 5) return 0xd6cbb0; if (br || v > 9) return (Math.floor(u) % 3 === 0 || Math.floor(v) % 3 === 0) ? 0x6a6f76 : 0x17130f; return v < 8 && d > 3.4 ? 0x5a3a22 : 0x17130f; } return wall(u, v); };
        box(F, -11, -10, 11, 10, 0, hh, [face, wall, face, wall], walk);
        for (let q = -11; q < 11; q += 5) { box(F, q, 8.6, q + 3, 10.4, hh, hh + 4, wall, mul(base, 1.15)); box(F, q, -10.4, q + 3, -8.6, hh, hh + 4, wall, mul(base, 1.15)); }
        for (const q of [-15, 15]) { const w = pt(F, q, 4, 0), t = frame(w[0], w[1]); drum(t, 0, 0, 8.4, 7.6, 14, 0, 5, wall); drum(t, 0, 0, 7.6, 7.6, 14, 0, hh + 8, wall, walk); drum(t, 0, 0, 9, 9, 14, hh + 8, hh + 11, wall, walk); if (hp > 0.4) { drum(t, 0, 0, 9.6, 0, 14, hh + 11, hh + 29, MAT.roof('tile', roofC, q)); flag(w[0], w[1], hh + 28, col); } if (n[1] > 0.3) banner(w[0], w[1] + 8.4, hh - 2, col, 14); }
        if (n[1] > 0.3) { const w = pt(F, 0, 10.6, 0); shield(w[0], w[1], 31, col); }
        const b = frame(x, y, a); box(b, -6, 10, 6, 30, 0, 1.4, 0x5a4028, (u, v) => (Math.floor(v) % 3 === 0 ? 0x6b4b2c : 0x9b7443)); // the bridge over the ditch
        for (const q of [-6, 6]) line(pt(b, q, 28, 1), pt(b, q, 10, 20), 0x3a3a3e);
      }
    });
  }
  const close = (c, x, y, r) => { const g = geo(c); for (let k = 0; k < g.P.length; k++) if (c.castle.segs[k].on && Math.hypot(g.P[k][0] - x + g.out[k][0] * 11, g.P[k][1] - y + g.out[k][1] * 11) < r) return true; return false; }; // on the wall or in its ditch
  return { draw, moat, geo, close, H, TH };
})();
