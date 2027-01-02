// ---------- TownHarbor and TownCastle: ports and fortifications of the town view (LOD 5) ----------
// Render-only, drawn into the ground chunks with Pix3D from the simulation's dock tile and castle pieces (city.castle.segs).
const TownHarbor = (() => {
  const A = TOWN_ART, { h2, box, drum, frame, pt, line, dot, poly, MAT, gable, mul } = Pix3D;
  // The fairway of the rivers: their last stretch and the mouth out into the sea. Nothing of a port is built there and no ship is moored there, or the river is shut in
  let ways = null, waysOf = null;
  function fairway(x, y, m = 14) { // (art pixels; m: room on both sides)
    if (waysOf !== world) { waysOf = world; ways = new Map(); let n = 0; eachMouth((X, Y, r) => { if (n++ % 3) return; const e = r + 1; for (let b = Math.floor(Y - e); b <= Y + e; b++) for (let a = Math.floor(X - e); a <= X + e; a++) { const i = b * 1024 + a; let l = ways.get(i); if (!l) ways.set(i, l = []); l.push(X * A, Y * A, r * A); } }); }
    const l = ways.get(Math.floor(y / A) * 1024 + Math.floor(x / A)); if (l) for (let k = 0; k < l.length; k += 3) if (Math.hypot(l[k] - x, l[k + 1] - y) < l[k + 2] + m) return true; return false;
  }
  // A quay along the shore, a fan of piers with side jetties, a mole with a lighthouse, and berths for the ships.
  // Every piece has the city size from which it is there (min), so a port grows from one jetty to a maze of piers.
  function plan(c, seed, e, items, put) {
    const d = c.dock || c.lakeDock; if (!d) return null;
    const lake = !c.dock, N = world.size, W = TownGround.wetness, RIM = 24, onMap = (x, y) => x >= RIM && y >= RIM && x <= N * A - RIM && y <= N * A - RIM, wet = (x, y) => onMap(x, y) && W(x, y) > 0.5, openSea = (x, y) => wet(x, y) && !fairway(x, y); // (beyond the edge of the map there is no sea to build in)
    let vx = 0, vy = 0; // out to sea: away from the land around the dock
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const X = d.x + x, Y = d.y + y, l = Math.hypot(x, y); if (!l || l > 4.5 || X < 0 || Y < 0 || X >= N || Y >= N) continue; const s = isWater(world, X, Y) ? 1 : -1; vx += s * x / l; vy += s * y / l; }
    if (Math.hypot(vx, vy) < 0.5) { vx = d.x - c.x; vy = d.y - c.y; }
    const l = Math.hypot(vx, vy) || 1; vx /= l; vy /= l;
    const nx = -vy, ny = vx, bx = (d.x + 0.5) * A, by = (d.y + 0.5) * A, shore = [], piers = [], slots = [], quay = [], decor = [];
    const span = lake ? 1 : 4, mins = [], aims = []; let pocket = false, line = null;
    for (let q = -span; q <= span; q++) { // where the shore is, at steps of 46 px along the coast
      const x0 = bx + nx * q * 46, y0 = by + ny * q * 46; let hit = null;
      for (let u = -110; u < 90; u += 3) if (onMap(x0 + vx * (u - 6), y0 + vy * (u - 6)) && !wet(x0 + vx * (u - 6), y0 + vy * (u - 6)) && wet(x0 + vx * u, y0 + vy * u) && wet(x0 + vx * (u + 14), y0 + vy * (u + 14))) { hit = [x0 + vx * u, y0 + vy * u]; if (u > -40) break; }
      shore.push(hit);
    }
    // The shore itself, walked along from the dock to both sides with the sea on one hand: so quay and piers follow the coast. They once stood on a straight line laid
    // across it: the quay ran over open water or inland, and piers that all pointed the same way lay across the shore and across the quay
    { const q0 = [0, 1, -1, 2, -2, 3, -3, 4, -4].find(q => shore[q + span]), at = q0 !== undefined && shore[q0 + span]; if (at) {
      const soft = (x, y) => { if (!onMap(x, y)) return false; let m = W(x, y); for (let k = 0; k < 8; k++) m += W(x + Math.cos(k * 0.785) * 15, y + Math.sin(k * 0.785) * 15) + (k & 1 ? W(x + Math.cos(k * 0.785) * 8, y + Math.sin(k * 0.785) * 8) : 0); return m > 6.5; }; // (little nicks and spits of the shore are cut off or filled up)
      const walk = (s) => { const out = []; let x = at[0], y = at[1], h = Math.atan2(ny * s, nx * s); for (let k = 0; k < span * 22; k++) { let was = null, hit = null; for (let j = -8; j <= 9 && !hit; j++) { const g = h + j * 0.3 * s, X = x + Math.cos(g) * 6, Y = y + Math.sin(g) * 6, w = soft(X, Y); if (was && !w) hit = g - 0.15 * s; was = w; } if (hit === null) break; h = hit; x += Math.cos(h) * 6; y += Math.sin(h) * 6; if (!onMap(x, y) || out.some((o, i) => i < k - 5 && Math.hypot(o[0] - x, o[1] - y) < 9)) break; out.push([x, y]); } return out; };
      const one = walk(1), two = walk(-1), mid = two.length; line = [...two.reverse(), at.slice(), ...one]; // (x + v side: +1)
      for (let it = 0; it < 5; it++) line = line.map((p, k) => (k && k < line.length - 1 ? [(line[k - 1][0] + p[0] * 2 + line[k + 1][0]) / 4, (line[k - 1][1] + p[1] * 2 + line[k + 1][1]) / 4] : p));
      const spot = (q) => { let k = mid; for (let n = 0; n < Math.abs(q); n++) { const p = line[k]; do k += Math.sign(q); while (line[k] && Math.hypot(line[k][0] - p[0], line[k][1] - p[1]) < 46); if (!line[k]) return -1; } return k; }; // 46 px from one to the next, as the crow flies
      for (let q = -span; q <= span; q++) { const k = spot(q), p = line[k]; shore[q + span] = p || null; if (!p) continue; const a = line[Math.max(0, k - 7)], b = line[Math.min(line.length - 1, k + 7)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; p.k = k; aims[q + span] = [p[0], p[1], (b[1] - a[1]) / l, -(b[0] - a[0]) / l]; }
    } }
    const reach = (x, y, dx, dy, max) => { let u = 0; while (u < max && openSea(x + dx * (u + 6), y + dy * (u + 6))) u += 4; return u; };
    const shut = shore.map(a => !!a && (fairway(a[0], a[1], 22) || TownGround.river(a[0], a[1], 22))), order = Array.from({ length: span * 2 + 1 }, (_, k) => (k + 1 >> 1) * (k & 1 ? 1 : -1) || 0); // where a river comes out nothing is built
    if (!lake && shut.includes(true) && shore.filter((a, k) => a && !shut[k] && reach(a[0], a[1], vx, vy, 60) >= 24).length < 2) { // the mouth takes all of it (a narrow bay): places anywhere along the shores round it, each pier straight out from its own piece of shore
      const L = []; for (let y = -400; y <= 400; y += 10) for (let x = -400; x <= 400; x += 10) { const X = bx + x, Y = by + y, far = Math.hypot(x, y); if (far > 400 || !openSea(X, Y) || wet(X - 10, Y) + wet(X + 10, Y) + wet(X, Y - 10) + wet(X, Y + 10) > 3) continue; L.push([far, X, Y]); }
      L.sort((a, b) => a[0] - b[0]); const spots = [];
      for (const [, X, Y] of L) { if (spots.length > span * 2) break; if (fairway(X, Y, 26) || TownGround.river(X, Y, 26) || spots.some(o => Math.hypot(o[0] - X, o[1] - Y) < 58)) continue; let ax = 0, ay = 0; for (let k = 0; k < 16; k++) for (const e of [14, 30]) { const c = Math.cos(k * Math.PI / 8), n = Math.sin(k * Math.PI / 8); if (wet(X + c * e, Y + n * e)) { ax += c; ay += n; } } const g = Math.hypot(ax, ay); if (g < 3) continue; ax /= g; ay /= g; if (reach(X, Y, ax, ay, 60) >= 48) spots.push([X, Y, ax, ay]); }
      order.forEach((q, k) => { shore[q + span] = spots[k] || null; aims[q + span] = spots[k] || null; shut[q + span] = false; }); pocket = true;
    }
    let rank = 0; for (const q of order) if (shut[q + span]) { shore[q + span] = null; mins[q + span] = 99; } else mins[q + span] = [0, 7, 14, 24, 40][Math.ceil(rank++ / 2)]; // the next places along the shore are taken the earlier
    const minOf = (q) => (lake ? 0 : mins[q + span]);
    for (let q = -span; q < span; q++) { const a = shore[q + span], b = shore[q + span + 1]; if (!a || !b || pocket || a.k === undefined) continue; for (let k = a.k; k < b.k; k += 4) { const p = line[k], e = line[Math.min(b.k, k + 4)]; if ([p, e].some(o => fairway(o[0], o[1]) || TownGround.river(o[0], o[1], 10))) continue; quay.push({ a: p, b: e, min: Math.max(minOf(q), minOf(q + 1)), far: Math.abs(k - line.length / 2) }); } }
    const gapTo = (x, y, skip) => { let d = 99; for (const p of piers) { if (p === skip) continue; const c = Math.cos(p.a), s = Math.sin(p.a), u = clamp((x - p.x) * c + (y - p.y) * s, 0, p.l); d = Math.min(d, Math.hypot(x - p.x - c * u, y - p.y - s * u) - p.w / 2); } return d; };
    for (const q of order) { // (from the middle outward: who comes later ends where it would run into another one)
      const a = shore[q + span]; if (!a || (!lake && !pocket && (q & 1) && Math.abs(q) === 3)) continue;
      const t = (h2(q, 5, seed) - 0.5) * 0.3, g = aims[q + span], cs = Math.cos(t * 0.6), sn = Math.sin(t * 0.6), dx = g ? g[2] * cs - g[3] * sn : vx + nx * t, dy = g ? g[2] * sn + g[3] * cs : vy + ny * t; let len = reach(a[0], a[1], dx, dy, lake ? 52 : 100 + h2(q, 6, seed) * 90 - Math.abs(q) * 10);
      for (let u = 4; u <= len; u += 4) { const x = a[0] + dx * u, y = a[1] + dy * u; if (gapTo(x, y) < Math.min(60, 20 + u * 0.4) /* (ships have to pass between their ends) */ || (u > 26 && (!wet(x - dy * 16, y + dx * 16) || !wet(x + dy * 16, y - dx * 16)))) { len = u - 4; break; } } if (len < (lake ? 24 : 34)) continue; // (nor does a pier run along the shore)
      const min = minOf(q), an = Math.atan2(dy, dx), main = { x: a[0] - dx * 8, y: a[1] - dy * 8, a: an, l: len + 8, w: q ? 8 : 11, min, wait: 20, time: 110 + len * 0.6 }, done = 20 + main.time, on = (u) => ({ wait: done + h2(u, q, 12) * 40, time: 10 }); piers.push(main);
      if (lake) continue;
      const side = h2(q, 7, seed) < 0.5 ? 1 : -1; // jetties for small craft on one side, great ships along the other
      for (const s of [-side, side]) for (let u = 40; u < len + 10; u += 12) slots.push({ x: a[0] + dx * u - dy * s * (main.w / 2 + 15), y: a[1] + dy * u + dx * s * (main.w / 2 + 15), a: an + (h2(u, q) < 0.5 ? Math.PI : 0), small: false, min, of: main });
      for (let u = 34; u < len - 6; u += 30) { // side jetties
        const px = a[0] + dx * u, py = a[1] + dy * u, sx = -dy * side, sy = dx * side, r = reach(px, py, sx, sy, 17 + h2(q, u, seed) * 7); if (r < 12 || gapTo(px + sx * r, py + sy * r, main) < 12) continue;
        const side1 = { x: px, y: py, a: Math.atan2(sy, sx), l: r, w: 5, min: min + 3 + u / 12, wait: done + u / 4, time: 80 }; piers.push(side1);
        slots.push({ x: px + dx * 9 + sx * 19, y: py + dy * 9 + sy * 19, a: Math.atan2(sy, sx), small: true, min: min + 3 + u / 12, of: side1 });
      }
      decor.push({ x: a[0] + dx * (len - 2), y: a[1] + dy * (len - 2), t: 'lamp', min, wait: done, time: 24 }); if (h2(q, 8, seed) < 0.75) decor.push({ x: a[0] + dx * 14, y: a[1] + dy * 14, t: 'crane', min: min + 6, a: an, wait: done, time: 50 });
      for (let u = 16; u < len; u += 13) decor.push({ x: a[0] + dx * u + nx * (h2(u, q) - 0.5) * 6, y: a[1] + dy * u + ny * (h2(u, q) - 0.5) * 6, t: 'cargo', min: min + (h2(u, q, 4) * 20 | 0), sd: u * 7 + q, ...on(u) });
    }
    if (!lake) for (let k = 0; k < piers.length; k++) for (let j = k + 1; j < piers.length; j++) { // walkways that tie neighbouring piers together
      const p = piers[k], q = piers[j]; if (p.w < 8 || q.w < 8) continue; const u = 0.35 + h2(k, j, seed) * 0.4, a = [p.x + Math.cos(p.a) * p.l * u, p.y + Math.sin(p.a) * p.l * u], b = [q.x + Math.cos(q.a) * q.l * u, q.y + Math.sin(q.a) * q.l * u], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); if (len > 88 || h2(k, j, 9) < 0.35) continue;
      let ok = true; for (let t = 0.1; t < 1; t += 0.1) if (!openSea(a[0] + dx * t, a[1] + dy * t) || (t > 0.15 && t < 0.85 && piers.some(o => o !== p && o !== q && Math.abs(Math.hypot(...((c, s, u) => [a[0] + dx * t - o.x - c * u, a[1] + dy * t - o.y - s * u])(Math.cos(o.a), Math.sin(o.a), clamp((a[0] + dx * t - o.x) * Math.cos(o.a) + (a[1] + dy * t - o.y) * Math.sin(o.a), 0, o.l)))) < o.w / 2 + 9))) ok = false; if (ok) piers.push({ x: a[0], y: a[1], a: Math.atan2(dy, dx), l: len, w: 6, min: Math.max(p.min, q.min) + 8, wait: Math.max(p.wait + p.time, q.wait + q.time), time: 110 });
    }
    // slipways: one or two timber ramps on the shore between the piers, where ships are built and broken up
    const slips = []; if (!lake) for (let t = 0; t < 520 && slips.length < 2; t++) { // (from 130 on: a port with little room looks farther along its shore)
      const wide = t >= 130, j = wide ? (t - 130) % 78 : t % 26, q = ((j >> 1) + 1) * (wide ? 0.25 : 0.5) * (j & 1 ? -1 : 1), g = [0, 0.35, -0.35, 0.75, -0.75][wide ? ((t - 130) / 78) | 0 : (t / 26) | 0], cg = Math.cos(g), sg = Math.sin(g), ux = vx * cg - vy * sg, uy = vx * sg + vy * cg; const x0 = bx + nx * q * 46, y0 = by + ny * q * 46; let hit = null; for (let u = -150; u < 150 && !hit; u += 3) if (onMap(x0 + vx * (u - 6), y0 + vy * (u - 6)) && !wet(x0 + vx * (u - 6), y0 + vy * (u - 6)) && wet(x0 + vx * u, y0 + vy * u) && wet(x0 + vx * (u + 40), y0 + vy * (u + 40))) hit = [x0 + vx * u, y0 + vy * u]; if (!hit) continue;
      const s = { x: hit[0] - ux * 78, y: hit[1] - uy * 78, a: Math.atan2(uy, ux), l: 98, min: 0, wait: 0, time: 90 }, side = (u, w) => [s.x + ux * u - uy * w, s.y + uy * u + ux * w]; let ok = true;
      for (let u = 6; u < 130 && ok; u += 8) for (const w of [-14, 0, 14]) { const [x, y] = side(u, w); if (!onMap(x, y) || fairway(x, y)) ok = false; if (u < 60 ? wet(x, y) || TownGround.river(x, y, 6) : u > 92 && !wet(x, y)) ok = false; for (const p of piers) if (Math.hypot(...((c, n, t) => [x - p.x - c * t, y - p.y - n * t])(Math.cos(p.a), Math.sin(p.a), clamp((x - p.x) * Math.cos(p.a) + (y - p.y) * Math.sin(p.a), 0, p.l))) < p.w / 2 + 10) ok = false; if (c.castle && c.castle.segs.some(g => Math.hypot((g.x + 0.5) * A - x, (g.y + 0.5) * A - y) < 42)) ok = false; }
      if (ok && Math.hypot(s.x - (c.x + 0.5) * A, s.y - (c.y + 0.5) * A) > 60 && !slips.some(o => Math.hypot(o.x - s.x, o.y - s.y) < 46)) slips.push(s);
    }
    // the quay stops on both sides of a slipway: the ramp runs down to the water between its two ends
    const onRamp = (x, y, m) => slips.some(s => { const c = Math.cos(s.a), n = Math.sin(s.a), u = (x - s.x) * c + (y - s.y) * n; return u > -10 - m && u < s.l + 6 + m && Math.abs(-(x - s.x) * n + (y - s.y) * c) < 16 + m; });
    for (const q of quay.splice(0)) { const at = (u) => [q.a[0] + (q.b[0] - q.a[0]) * u / 24, q.a[1] + (q.b[1] - q.a[1]) * u / 24]; let from = -1; for (let u = 0; u <= 25; u++) { const free = u < 25 && !onRamp(...at(u), 9); if (free && from < 0) from = u; if (!free && from >= 0) { if (u - 1 - from > 9) quay.push({ a: at(from), b: at(u - 1), min: q.min, wait: Math.min(60, (q.far || 0) * 1.6), time: 80, o: [q.b[1] - q.a[1], q.a[0] - q.b[0]] }); from = -1; } } }
    let mole = null; // a breakwater of rocks curving round the harbour, with a lighthouse at its head
    if (!lake && !pocket) for (const s of [1, -1]) {
      const a = shore[span + s * span]; if (!a || mole) continue; const pts = [];
      for (let u = 0; u <= 26; u++) { const k = u / 26, x = a[0] + vx * Math.sin(k * 1.5) * 210 + nx * s * (34 - k * k * 90), y = a[1] + vy * Math.sin(k * 1.5) * 210 + ny * s * (34 - k * k * 90); if ((!wet(x, y) && u > 2) || !onMap(x, y) || fairway(x, y, 20) || gapTo(x, y) < 26) break; if (!onRamp(x, y, 14)) pts.push([x, y]); }
      if (pts.length > 14) { mole = { pts, min: 18, parts: pts.map((q, k) => ({ x: q[0], y: q[1], min: 18, wait: 30 + k * 8, time: 30 })) }; const h = pts[pts.length - 1]; put('lighthouse', h[0], h[1], 0, 0); items[items.length - 1].min = 18; items[items.length - 1].late = { x: h[0], y: h[1], min: 18, wait: 60 + pts.length * 8, time: 140 }; items[items.length - 1].k = Math.min(17, c.footprint.length - 1); }
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of piers) for (const u of [0, p.l]) { const x = p.x + Math.cos(p.a) * u, y = p.y + Math.sin(p.a) * u; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (const q of quay) for (const [x, y] of [q.a, q.b]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (mole) for (const [x, y] of mole.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    // berths: a ship lies where its whole hull is on open water, clear of every pier, of the mole and of the ships already placed
    const free = [], seg = (x, y, p) => { const c = Math.cos(p.a), s = Math.sin(p.a), u = clamp((x - p.x) * c + (y - p.y) * s, 0, p.l); return Math.hypot(x - p.x - c * u, y - p.y - s * u) - p.w / 2; };
    const clear = (s, L, B) => { const c = Math.cos(s.a), n = Math.sin(s.a); for (let u = -L; u <= L; u += L / 4) { const x = s.x + c * u, y = s.y + n * u, b = B * (Math.abs(u) > L * 0.8 ? 0.5 : 1); if (!openSea(x, y) || !wet(x - n * b, y + c * b) || !wet(x + n * b, y - c * b)) return false; for (const p of piers) if (seg(x, y, p) < b) return false; if (mole) for (const m of mole.pts) if (Math.hypot(m[0] - x, m[1] - y) < b + 14) return false; for (const q of slips) if (seg(x, y, { x: q.x, y: q.y, a: q.a, l: q.l + 34, w: 26 }) < b) return false; for (const f of free) if (seg(x, y, { x: f.x - Math.cos(f.a) * f.L, y: f.y - Math.sin(f.a) * f.L, a: f.a, l: f.L * 2, w: f.B * 2 }) < b + 7) return false; } return true; };
    slots.sort((a, b) => a.min - b.min);
    for (const [small, L, B] of [[false, 58, 14], [false, 42, 11], [false, 31, 11], [true, 12, 4]]) for (const s of slots) if (s.small === small && !s.L && clear(s, L, B)) { s.L = L; s.B = B; free.push(s); }
    free.sort((a, b) => a.min - b.min);
    for (const s of slips) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
    if (x0 > x1) { const d = c.dock || c.rdock || c.lakeDock || c; x0 = x1 = (d.x + 0.5) * A; y0 = y1 = (d.y + 0.5) * A; } // (nothing could be built, as at the mouth of a river: the chart of an endless box stopped all ships from being drawn)
    return { piers, quay, slips, slots: free, decor, mole, lake, out: [vx, vy], box: [x0 - 40, y0 - 60, x1 + 40, y1 + 40] };
  }
  const near = (p, x, y) => p.harbor.slips.some(q => { const c = Math.cos(q.a), s = Math.sin(q.a), u = clamp((x - q.x) * c + (y - q.y) * s, 0, q.l); return Math.hypot(x - q.x - c * u, y - q.y - s * u) < 30; }) || p.harbor.quay.some(q => Math.hypot(x - (q.a[0] + q.b[0]) / 2, y - (q.a[1] + q.b[1]) / 2) < 34);
  // The roadstead: places on open water before the port, well apart, for the ships that find no berth
  const ROAD = [190, 158, 124], OUTER = [160, 124, 88]; // px between two of them (ships, escorts): as wide as the water before the port allows
  function roads(p) {
    const C = chart(p); if (C.roads) return C.roads; const d = p.c.dock, L = [], out = C.roads = [], X = (d.x + 0.5) * A, Y = (d.y + 0.5) * A, a = Math.atan2(p.harbor.out[1], p.harbor.out[0]), end = world.size * A - 60;
    for (let i = 0; i < C.D.length; i++) if (C.sea[i] && C.D[i] >= 58) { const x = C.X0 + (i % C.w + 0.5) * CELL, y = C.Y0 + (((i / C.w) | 0) + 0.5) * CELL; if (x > 60 && y > 60 && x < end && y < end) L.push([Math.hypot(x - X, y - Y), x, y]); }
    L.sort((q, r) => q[0] - r[0]); const slipway = p.harbor.slips.map(s => [s.x + Math.cos(s.a) * 152, s.y + Math.sin(s.a) * 152]);
    const free = (x, y) => !fairway(x, y, 40) && !slipway.some(o => Math.hypot(o[0] - x, o[1] - y) < 100) && !p.harbor.slots.some(s => Math.hypot(s.x - x, s.y - y) < 40 + s.L), ok = L.filter(q => free(q[1], q[2])), more = C.outer = [];
    for (const gap of ROAD) { if (out.length >= 8) break; out.length = 0; for (const [, x, y] of ok) { if (out.length >= 12) break; if (!out.some(o => Math.hypot(o.x - x, o.y - y) < gap)) out.push({ x, y, a: a + (h2(x | 0, y | 0, 3) - 0.5) * 0.5 }); } }
    for (const gap of OUTER) { if (more.length >= 16) break; more.length = 0; for (const [, x, y] of ok) { if (more.length >= 48) break; if (!more.some(o => Math.hypot(o.x - x, o.y - y) < gap) && !out.some(o => Math.hypot(o.x - x, o.y - y) < Math.max(104, gap * 0.85))) more.push({ x, y, a: a + (h2(x | 0, y | 0, 4) - 0.5) * 0.9 }); } }
    return out;
  }
  const outer = (p) => { roads(p); return chart(p).outer; }; // farther out: for the escorts
  const DECK = MAT.planks(0xa9855a), FACE = (u, v) => (Math.floor(u) % 9 < 2 ? 0x4b3522 : 0x2f2a28);
  const portSize = (c) => (Homes.goneOf(c) === undefined ? Homes.sizeOf(c) : Math.max(0, Math.min(c.size, Math.floor(c.size * (1 - (Homes.yearOf(c) - Homes.goneOf(c) - 40) / 110))))); // the piers of a port that was given up go one after another
  // How far a piece of the port is, 0 (not begun) - 1 (finished), by the clock of the town: q = { x, y, min, wait, time }. It is begun when the town has grown big
  // enough for it or when the harbor was founded (c.portAt), whichever was later, `wait` years after that, and takes `time` years. What is older than the notes of the
  // tiles (c.homes) stands. A finished pier stays while its town shrinks and grows again.
  function grown(c, q) {
    const y = Homes.yearOf(c), size = Homes.sizeOf(c), H = Homes.homesOf(c), nt = Homes.noteOf(c); if (q.gy === y && q.gs === size && q.gc === H && q.gn === nt) return q.gv; q.gy = y; q.gs = size; q.gc = H; q.gn = nt; if (Homes.goneOf(c) !== undefined) return q.gv = q.min <= portSize(c) ? 1 : 0; if (q.min > size) return q.gv = 0;
    const m = H && H.get(c.footprint[Math.min(Math.max(1, Math.ceil(q.min)), c.footprint.length) - 1]); let from = -1e9; if (m && m[1] === HOME_UP && m[2] > 0.6) from = m[0]; if (c.portAt !== undefined) from = Math.max(from, c.portAt);
    const v = (Homes.shownAge(c, from, Homes.when(q.x / A, q.y / A, y), 60) - q.wait) / q.time; return q.gv = v >= 1 ? 1 : v <= 0 ? 0 : Math.max(1, Math.floor(v * 16)) / 16;
  }
  const pieces = (h) => h.all || (h.all = [...h.piers, ...h.quay.map(q => Object.assign(q, { x: (q.a[0] + q.b[0]) / 2, y: (q.a[1] + q.b[1]) / 2 })), ...h.slips, ...h.decor, ...(h.mole ? h.mole.parts : [])]);
  const mark = (p) => { let h = 3; for (const q of pieces(p.harbor)) h = Math.imul(h ^ grown(p.c, q) * 16, 16777619) + 5 | 0; return h; }; // changes with every step of the work
  const berth = (p, s) => s.min <= p.c.size && (!s.of || grown(p.c, s.of) >= 1); // may a ship lie here? Only beside a finished pier
  // Is there a port in the picture yet? A ship is built, and lies, only where a slipway or a pier is finished (where the plan found room for neither: after the same time)
  function ready(c) {
    const p = TownPlan.old(c), h = p && p.harbor; if (!h) return !p && portOpen(state, c); // (a plan from before the port: the picture has none)
    const L = h.slips.length ? h.slips : h.piers; return L.length ? L.some(q => grown(c, q) >= 1) : portOpen(state, c);
  }
  const along = (q, u) => [q.x + Math.cos(q.a) * u, q.y + Math.sin(q.a) * u], sea = (x, y) => TownGround.wetness(x, y) > 0.6;
  // Where men are at work on the port just now: [x, y, height] (art pixels)
  function hands(p) {
    const out = [], c = p.c, h = p.harbor, going = (q) => { const v = grown(c, q); return v > 0 && v < 1 ? v : 0; }; let v;
    for (const q of h.piers) if ((v = going(q))) { const u = q.l * clamp((v - 0.35) / 0.6), n = q.w > 7 ? 3 : 1; for (let k = 0; k < n; k++) out.push([...along(q, Math.max(4, u - 4 - k * 7)), u > 4 ? 4 : 0]); }
    for (const q of h.quay) if ((v = going(q))) for (const k of [0, 1]) { const u = clamp(v - k * 0.14), l = Math.hypot(q.o[0], q.o[1]) || 1; out.push([q.a[0] + (q.b[0] - q.a[0]) * u - q.o[0] / l * 9, q.a[1] + (q.b[1] - q.a[1]) * u - q.o[1] / l * 9, 0]); }
    for (const q of h.slips) if ((v = going(q))) for (const k of [-1, 1]) { const [x, y] = along(q, Math.min(68, q.l * v)); out.push([x - Math.sin(q.a) * k * 8, y + Math.cos(q.a) * k * 8, 1]); }
    if (h.mole) { const k = h.mole.parts.findIndex(q => grown(c, q) < 1); if (k > 0) for (const j of [1, 2]) if (k - j >= 0) out.push([h.mole.parts[k - j].x, h.mole.parts[k - j].y, 4]); }
    return out;
  }
  const T1 = 0xb08a55, T2 = 0x7a5a38, T3 = 0x5a4028;
  function barge(x, y, a, sd, stones) { // a flat boat of the builders: with a frame that drives the piles in, or with rocks and a crane for the breakwater
    if (!sea(x, y) || !sea(x + 12, y) || !sea(x - 12, y)) return; const f = frame(x, y, a); box(f, -12, -7, 12, 7, 0, 2.6, MAT.stripes(0x7a5a34, 0x5c4226, 3), (u, v) => (Math.floor(v) % 4 === 0 ? 0x8a6a42 : 0xa98452));
    if (stones) { for (let k = 0; k < 6; k++) Flora.put('rock', sd + k, x - Math.cos(a) * 5 + (h2(sd, k, 21) - 0.5) * 9, y - Math.sin(a) * 5 + (h2(sd, k, 22) - 0.5) * 6 + 1); const m = pt(f, 6, 0, 2), e = pt(f, 20, 5, 2); line(m, [m[0], m[1], 24], T3, 2); line([m[0], m[1], 21], [e[0], e[1], 27], T2, 2); line([e[0], e[1], 27], [e[0], e[1], 13], 0xd8ceb0); dot(e[0], e[1], 12, 0x9a948a, 4); return; }
    for (const s of [-4, 4]) line(pt(f, 8, s, 2), pt(f, 11, s * 0.5, 27), T2, 2); line(pt(f, -7, 0, 2), pt(f, 11, 0, 26), T3); line(pt(f, 11, -3, 27), pt(f, 11, 3, 27), T3, 2); const w = pt(f, 12, 0, 12 + h2(sd, 5, 23) * 9); box(frame(w[0], w[1]), -2, -2, 2, 2, w[2], w[2] + 5, 0x4a4a4e, 0x6a6a70); line([w[0], w[1], w[2] + 5], pt(f, 12, 0, 27), 0xd8ceb0);
  }
  function draw(p, ox, oy, S) {
    const h = p.harbor, c = p.c, own = (x, y, g = 1) => { const id = Morph.owner(x, y, false, g < 1); Pix3D.own(id); return id; }, far = (id, q, l) => { const c = Math.cos(q.a), s = Math.sin(q.a), X = q.x + c * l, Y = q.y + s * l; Pix3D.rank(id, Math.min(q.x, X) - 22, Math.min(q.y, Y) - 44, Math.max(q.x, X) + 22, Math.max(q.y, Y) + 22, (x, y) => clamp(((x - q.x) * c + (y + 3 - q.y) * s) / l)); }; if (h.box[0] > ox + S || h.box[2] < ox || h.box[1] > oy + S || h.box[3] < oy) return; pieces(h); let v; // (every piece changes at its own moment)
    const strip = (x, y, a, l, w, z, top, face) => { const f = frame(x, y, a); box(f, 0, -w / 2, l, w / 2, 0, z, face, (u, v) => top(v, u)); return f; };
    for (const q of h.quay) if ((v = grown(c, q))) { // a row of piles before the bank, then the wall course by course from one end to the other, last the slabs
      own(q.x, q.y, v); const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1], L = Math.hypot(dx, dy) + 3, a = Math.atan2(dy, dx), stone = MAT.wall({ k: 'stone', base: 0x8d8576, trim: 0x8d8576, w: 40, noWin: 1 }); if (v >= 1) { strip(q.a[0], q.a[1], a, L, 15, 4, MAT.slabs(0xb4aa96, 4), stone); continue; }
      const f = frame(q.a[0], q.a[1], a), sd = Math.sign(-Math.sin(a) * q.o[0] + Math.cos(a) * q.o[1]) || 1, at = L * clamp((v - 0.2) / 0.75), rough = (u, w) => mul(h2(u / 4 | 0, w / 3 | 0, 24) < 0.3 ? 0x9a8f7a : 0x857d6e, 0.9 + h2(u | 0, w | 0, 25) * 0.15);
      for (let u = 2; u < L; u += 5) if (u / L < v * 4) line(pt(f, u, sd * 9, 0), pt(f, u, sd * 9, 6 + h2(u, 1, 26) * 2), T3, 2); if (v > 0.1) box(f, 0, -7.5, Math.min(L, at + 14), 7.5, 0, 1.6, rough, rough); if (at > 1) box(f, 0, -7.5, at, 7.5, 0, 4, stone, v > 0.6 ? MAT.slabs(0xb4aa96, 4) : rough);
      for (let k = 0; k < 4; k++) box(f, L * 0.4 + (k % 3) * 4, -sd * 14, L * 0.4 + (k % 3) * 4 + 3.4, -sd * 14 + 3, ((k / 3) | 0) * 2.4, ((k / 3) | 0) * 2.4 + 2.2, 0x9a917e, 0xbab09c); // stones lying ready
    }
    for (const q of h.slips) if ((v = grown(c, q))) { // the ramp: beams across two rails, posts and stacks of timber beside it. The ground is levelled first, then it is laid from its upper end
      const id = own(q.x, q.y, v), f = frame(q.x, q.y, q.a), L = q.l * clamp(v / 0.65), R = q.l * clamp((v - 0.35) / 0.6); box(f, -4, -15, 80, 15, 0, 0.3, null, (u, w) => (h2(u / 2 | 0, w / 2 | 0, 7) < 0.3 ? 0xa58a60 : 0x94794f)); for (let u = 0; u < L; u += 7) box(f, u, -11, u + 2.4, 11, 0.3, 1.6, 0x6b4b2c, 0x8a6236); if (R > 1) for (const s of [-5, 5]) line(pt(f, 0, s, 2), pt(f, R, s, 2 - R / q.l), 0xb08a55, 2);
      for (const u of [8, 36, 62]) if (v >= 1 || u < v * 60) for (const s of [-14, 14]) line(pt(f, u, s, 0), pt(f, u, s, 12), 0x5a4028, 2); for (let k = 0; k < 3; k++) box(f, 14, 16 + k * 1.6, 34, 17.4 + k * 1.6, 0, 2 + (k & 1) * 1.6, 0x9b7443, 0xc49a62); far(id, q, q.l);
    }
    for (const q of h.piers) if ((v = grown(c, q))) { // piles are driven from the shore outward, beams laid over them, then the planks
      const id = own(q.x + 1, q.y, v), f = frame(q.x, q.y, q.a), P = v >= 1 ? q.l : q.l * clamp(v / 0.5), B = q.l * clamp((v - 0.18) / 0.5), D = v >= 1 ? q.l : q.l * clamp((v - 0.35) / 0.6);
      if (D > 1) strip(q.x, q.y, q.a, D, q.w, 3.6, (u, w) => DECK(u, w), FACE); if (v < 1 && B > D) { for (const s of [-1, 1]) line(pt(f, D, s * (q.w / 2 - 1), 3), pt(f, B, s * (q.w / 2 - 1), 3), T1, 2); for (let u = Math.ceil(D / 12) * 12 + 6; u < B; u += 12) line(pt(f, u, -q.w / 2, 3), pt(f, u, q.w / 2, 3), T2, 2); }
      for (let u = 6; u < q.l && u <= P; u += 12) for (const s of [-1, 1]) line(pt(f, u, s * q.w / 2, 0), pt(f, u, s * q.w / 2, 6 + (u > D ? 3 : 0)), 0x5a4028, 2);
      far(id, q, q.l); if (v < 0.95 && q.w > 7) { const [x, y] = along(q, Math.min(q.l, P) + 16); own(q.x + 2, q.y, v); barge(x, y, q.a + Math.PI, q.x | 0, false); }
    }
    if (h.mole) { // rocks are tipped into the sea from the shore outward
      const M = h.mole.parts; M.forEach((q, k) => { const g = grown(c, q); if (!g) return; own(q.x, q.y, g); for (let j = 0; j < Math.ceil(g * 9); j++) Flora.put('rock', k * 9 + j, q.x + (h2(k, j, 1) - 0.5) * 20, q.y + (h2(k, j, 2) - 0.5) * 14); });
      const k = M.findIndex(q => grown(c, q) < 1); if (c.gone === undefined && k >= 0 && grown(c, M[0])) { const q = M[Math.min(M.length - 1, k + 1)], o = M[Math.max(0, k - 1)], a = Math.atan2(q.y - o.y, q.x - o.x); own(q.x, q.y + 2, 0); barge(q.x + Math.cos(a) * 14, q.y + Math.sin(a) * 14, a + Math.PI, k, true); }
    }
    for (const q of h.decor) if ((v = grown(c, q))) {
      own(q.x, q.y, v); const f = frame(q.x, q.y);
      if (q.t === 'lamp') { line([q.x, q.y, 3], [q.x, q.y, 3 + 11 * v], 0x3a3028); if (v >= 1) dot(q.x, q.y, 15, 0xffd860, 3); }
      else if (q.t === 'crane') { // its foot, the mast, the boom, and then the first load
        box(f, -4, -4, 4, 4, 3, 3 + 6 * clamp(v * 3), MAT.stripes(0x8a6236, 0x6b4b2c), 0x9b7443); if (v > 0.33) line([q.x, q.y, 9], [q.x, q.y, 9 + 17 * clamp((v - 0.3) * 3)], 0x6b4b2c, 2); if (v < 0.7) continue; const ex = q.x + Math.cos(q.a + 1.2) * 15, ey = q.y + Math.sin(q.a + 1.2) * 15; line([q.x, q.y, 22], [ex, ey, 30], 0x7a5a38, 2); line([q.x, q.y, 26], [ex, ey, 30], 0xc9b890); if (v < 1) continue; line([ex, ey, 30], [ex, ey, 14], 0xc9b890); box(frame(ex, ey), -2, -2, 2, 2, 10, 14, 0xb98f58, 0xd0a468);
      } else { const r = h2(q.sd, 3); if (r < 0.35) drum(f, 0, 0, 1.8, 1.8, 8, 3.6, 7, 0x8a5a30, 0xb98f58); else if (r < 0.7) box(f, -2, -2, 2, 2, 3.6, 7.6, MAT.stripes(0x9b7443, 0x805c33), 0xb98f58); else for (let j = 0; j < 5; j++) dot(q.x - 2 + j, q.y + (j & 1), 4, j & 1 ? 0x7f98a0 : 0xa8bcc0, 2); }
    }
  }
  // how far a spot is from the nearest pier (art pixels), and where the rocks of the mole push a hull
  function pierGap(p, x, y) { let d = 99; for (const q of p.harbor.piers) if (q.min <= p.c.size) { const c = Math.cos(q.a), s = Math.sin(q.a), u = clamp((x - q.x) * c + (y - q.y) * s, 0, q.l); d = Math.min(d, Math.hypot(x - q.x - c * u, y - q.y - s * u) - q.w / 2); } return d; }
  const onMole = (p, x, y) => !!p.harbor.mole && p.harbor.mole.min <= p.c.size && p.harbor.mole.pts.some(m => Math.hypot(m[0] - x, m[1] - y) < 15);
  // ---- the chart of a port: how far every spot of its water is from the land, the piers and the mole, and the way round them ----
  // A grid of 8 px cells. All places are given as a ship has them (tiles; its middle is drawn at x + 0.5, y + 0.6), distances in art pixels.
  const charts = new WeakMap(), CELL = 8, HULL = 15, FAR = 160; // HULL: the least room the middle of a ship needs
  function chart(p) {
    const h = p.harbor, n = p.c.size; if (!h) return null; const P = h.piers.filter(q => q.min <= n), M = h.mole && h.mole.min <= n ? h.mole.pts : [];
    let key = world.seed + '|' + M.length; for (const q of P) key += '|' + (q.x | 0) + ',' + (q.y | 0) + ',' + (q.l | 0); const old = charts.get(p.c); if (old && old.key === key) return old;
    const X0 = Math.floor(h.box[0] / A - 2) * A, Y0 = Math.floor(h.box[1] / A - 2) * A, w = Math.ceil((h.box[2] - X0) / A + 2) * 8, H = Math.ceil((h.box[3] - Y0) / A + 2) * 8, D = new Float32Array(w * H).fill(FAR), W = new Float32Array(w * H).fill(40), wetness = TownGround.wetness;
    for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) if (wetness(X0 + (x + 0.5) * CELL, Y0 + (y + 0.5) * CELL) < 0.5) D[y * w + x] = 0;
    const mark = (x0, y0, x1, y1, dist) => { for (let y = Math.max(0, Math.floor((y0 - Y0) / CELL) - 4); y <= Math.min(H - 1, (y1 - Y0) / CELL + 4); y++) for (let x = Math.max(0, Math.floor((x0 - X0) / CELL) - 4); x <= Math.min(w - 1, (x1 - X0) / CELL + 4); x++) { const d = Math.max(0, dist(X0 + (x + 0.5) * CELL, Y0 + (y + 0.5) * CELL)), i = y * w + x; if (d < W[i]) W[i] = d; if (d < D[i]) D[i] = d; } };
    for (const q of P) { const c = Math.cos(q.a), s = Math.sin(q.a), ex = q.x + c * q.l, ey = q.y + s * q.l; mark(Math.min(q.x, ex), Math.min(q.y, ey), Math.max(q.x, ex), Math.max(q.y, ey), (x, y) => { const u = clamp((x - q.x) * c + (y - q.y) * s, 0, q.l); return Math.hypot(x - q.x - c * u, y - q.y - s * u) - q.w / 2; }); }
    for (const m of M) mark(m[0], m[1], m[0], m[1], (x, y) => Math.hypot(x - m[0], y - m[1]) - 11);
    const G = CELL * Math.SQRT2; for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let d = D[i]; if (x) d = Math.min(d, D[i - 1] + CELL); if (y) { d = Math.min(d, D[i - w] + CELL); if (x) d = Math.min(d, D[i - w - 1] + G); if (x < w - 1) d = Math.min(d, D[i - w + 1] + G); } D[i] = d; }
    for (let y = H - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let d = D[i]; if (x < w - 1) d = Math.min(d, D[i + 1] + CELL); if (y < H - 1) { d = Math.min(d, D[i + w] + CELL); if (x) d = Math.min(d, D[i + w - 1] + G); if (x < w - 1) d = Math.min(d, D[i + w + 1] + G); } D[i] = d; }
    const sea = new Uint8Array(w * H); let best = 0, mark2 = 0; const nr = new Uint16Array(w * H); // the widest water a ship can sail about in
    for (let s = 0; s < nr.length; s++) if (!nr[s] && D[s] >= HULL) { const q = [s]; nr[s] = ++mark2; for (let k = 0; k < q.length; k++) { const i = q[k], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < nr.length && !nr[j] && D[j] >= HULL) { nr[j] = mark2; q.push(j); } } if (q.length > best) { best = q.length; sea.fill(0); for (const i of q) sea[i] = 1; } }
    const C = { key, X0, Y0, w, H, D, W, sea }; charts.set(p.c, C); return C;
  }
  function sample(C, F, x, y, out) { // the value of a field at a place (blended), `out` off the chart
    const fx = ((x + 0.5) * A - C.X0) / CELL - 0.5, fy = ((y + 0.6) * A - C.Y0) / CELL - 0.5, X = Math.floor(fx), Y = Math.floor(fy); if (X < 0 || Y < 0 || X >= C.w - 1 || Y >= C.H - 1) return out;
    const u = fx - X, v = fy - Y, i = Y * C.w + X, z = (F[i] * (1 - u) + F[i + 1] * u) * (1 - v) + (F[i + C.w] * (1 - u) + F[i + C.w + 1] * u) * v, e = Math.min(fx, fy, C.w - 1 - fx, C.H - 1 - fy) / 8; return e < 1 ? out + (z - out) * e : z; // (it fades out at its edge)
  }
  const room = (C, x, y) => sample(C, C.D, x, y, FAR), works = (C, x, y) => sample(C, C.W, x, y, 40);
  function freeCell(C, x, y, reach, need = 0) { // the nearest cell a ship can lie in (with that much room round it)
    const cx = clamp(Math.floor(((x + 0.5) * A - C.X0) / CELL), 0, C.w - 1), cy = clamp(Math.floor(((y + 0.6) * A - C.Y0) / CELL), 0, C.H - 1); let b = -1, bd = 1e9;
    for (let r = 0; r <= reach && r * r <= bd; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i += Math.abs(j) === r ? 1 : Math.max(1, 2 * r)) { const X = cx + i, Y = cy + j; if (X < 0 || Y < 0 || X >= C.w || Y >= C.H || !C.sea[Y * C.w + X] || C.D[Y * C.w + X] < need) continue; const d = i * i + j * j; if (d < bd) { bd = d; b = Y * C.w + X; } }
    return b;
  }
  const placeOf = (C, i) => [(C.X0 + (i % C.w + 0.5) * CELL) / A - 0.5, (C.Y0 + (((i / C.w) | 0) + 0.5) * CELL) / A - 0.6];
  const open = (C, x, y, need) => { let i = freeCell(C, x, y, 24, need); if (i < 0) i = freeCell(C, x, y, 24); return i < 0 ? [x, y] : placeOf(C, i); };
  const clearWay = (C, x0, y0, x1, y1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * A / 6); for (let k = 0; k <= n; k++) if (room(C, x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n) < HULL) return false; return true; };
  // The way by water from one place to another: [] when it is straight and clear, else the places between (null: there is none). The chart ends near the port and knows nothing of the land
  // beyond: a way to a place behind the next headland once led right over it, so its two ends, from and to places off the chart, are looked at once more
  function way(C, x0, y0, x1, y1) { const l = wayIn(C, x0, y0, x1, y1); if (!l) return null; const a = l[0] || [x1, y1], b = l[l.length - 1]; return SeaRoom.clear(x0, y0, a[0], a[1], 0.15) && (!b || SeaRoom.clear(b[0], b[1], x1, y1, 0.15)) ? l : null; }
  function wayIn(C, x0, y0, x1, y1) {
    if (clearWay(C, x0, y0, x1, y1)) return []; const s = freeCell(C, x0, y0, 24), g = freeCell(C, x1, y1, 24); if (s < 0 || g < 0) return null;
    const w = C.w, D = C.D, cost = new Float32Array(D.length).fill(1e9), from = new Int32Array(D.length).fill(-1), heap = new MinHeap(), gx = g % w, gy = (g / w) | 0, rest = (i) => { const a = Math.abs(i % w - gx), b = Math.abs(((i / w) | 0) - gy); return Math.max(a, b) + 0.414 * Math.min(a, b); }; cost[s] = 0; heap.push(rest(s), s);
    while (heap.size) { const i = heap.pop(); if (i === g) break; const x = i % w, c0 = cost[i]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * w + dx, X = x + dx; if (X < 0 || X >= w || j < 0 || j >= D.length || !C.sea[j]) continue; const c = c0 + (dx && dy ? 1.414 : 1) * (1 + Math.max(0, 80 - D[j]) / 6); if (c < cost[j] - 1e-4) { cost[j] = c; from[j] = i; heap.push(c + rest(j), j); } } }
    if (g !== s && from[g] < 0) return null; const l = []; for (let i = g, k = 0; i !== -1; i = i === s ? -1 : from[i], k++) if (k % 3 === 0 || i === s) l.push(placeOf(C, i)); return l.reverse();
  }
  return { plan, draw, roads, outer, portSize, grown, mark, berth, ready, hands, pieces, near, pierGap, onMole, chart, room, works, way, open, clearWay, HULL, FAR };
})();

const TownCastle = (() => {
  const A = TOWN_ART, { h2, mul, mix, box, flat, mound, soft, drum, dome, frame, pt, line, dot, poly, MAT } = Pix3D, geos = new WeakMap();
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
  // How far a piece of the wall is (render-only, by the clock of the town: homes.js): 0 nothing yet, 1 the trench and the first stones, 2-4 it rises
  // course by course between scaffolds, 5 it has its full height, 6 the battlements are on and the scaffold still stands, 7 finished
  const ranks = new WeakMap();
  // A wall takes WALL_SLOW times as long in the picture as in the simulation: its pictures come decades apart, and most stages of the work were never seen. A piece that has been damaged since is shown as it is
  const WALL_SLOW = 2, rankOf = (cs, s) => { let r = ranks.get(cs.segs); if (!r) ranks.set(cs.segs, r = new Map(cs.order.map((g, q) => [g.i, q]))); return r.get(s.i); }, work = (c, s) => { const cs = c.castle; return pieceWork(cs, rankOf(cs, s), cs.since + (Homes.yearOf(c) - cs.since) / WALL_SLOW); };
  const left = (c, s) => { // a piece of wall as the picture has it: of a castle that was given up by the clock of the picture, not as it is by now
    if (c.gone !== undefined) return s.left === undefined ? s : { ...s, ...wallLeft(s, Math.max(0, Homes.yearOf(c) - c.gone)) };
    return s.on && s.hp >= s.max * 0.98 && stage(c, s) < 7 ? { ...s, on: false } : s;
  };
  function plain(c, s) { // the stage by the clock alone
    if (c.gone !== undefined) return left(c, s).on ? 7 : 0; if (s.on && (Homes.yearOf(c) - c.castle.since >= CASTLE_YEARS * WALL_SLOW || s.hp < s.max * 0.98)) return 7; const v = work(c, s); return v >= 1 ? (s.on ? 7 : 6) : v <= 0 ? 0 : 1 + Math.min(5, Math.floor(v * 6));
  }
  // Pictures of a town come decades apart (far more on a slow machine or at high speed), and then a wall went from its trench, or from nothing, to finished in one change:
  // it rose out of the ground without a scaffold though it had long been built. So a picture that follows another one goes on by STRIDE stages at the most, and the
  // next one brings the rest. Who has not looked for a while (AWAY) sees it as it is. `steps`: piece -> { y: town year of its picture, st, y0, st0: the picture before }
  const STRIDE = 3, AWAY = 20000, steps = new WeakMap(), visits = new WeakMap(), visit = (c) => { const v = visits.get(c), t = performance.now(); if (!v) visits.set(c, { t, before: -1e9 }); else if (t - v.t > 600) { v.before = v.t; v.t = t; } }; // (visit: a picture of the town is begun)
  function stage(c, s) {
    const r = plain(c, s); if (c.gone !== undefined || (s.on && s.hp < s.max * 0.98)) return r; const y = Homes.yearOf(c), t = performance.now(); let e = steps.get(s);
    if (!e) { const v = visits.get(c); if (Homes.live()) return v && t - v.t < AWAY ? Math.min(r, STRIDE) : r; const seen = v && v.t - v.before < AWAY; steps.set(s, e = { y, st: seen ? Math.min(r, STRIDE) : r, y0: y, st0: seen ? 0 : r, t }); return e.st; }
    if (y === e.y && !Homes.live()) return e.st; if (y < e.y) return e.st0; const st = t - e.t > AWAY ? r : Math.min(r, e.st + STRIDE); if (Homes.live()) return st; e.y0 = e.y; e.st0 = e.st; e.y = y; e.st = st; e.t = t; return st;
  }
  const by = (x, y) => TownGround.river(x, y, 15); // too near a river for a ditch (walls of old saves may stand there)
  function moat(p, disc0) {
    const cs = p.c.castle, g = geo(p.c), disc = (x, y, r, k) => { if (!by(x, y)) disc0(x, y, r, k); };
    cs.segs.forEach((s, k) => { if (s.type === 'gate' || !left(p.c, s).on) return; for (const j of g.nb[k]) { if (cs.segs[j].type === 'gate') continue; for (let u = 0; u < 0.52; u += 0.04) disc(g.P[k][0] + (g.P[j][0] - g.P[k][0]) * u + (g.out[k][0] * (1 - u) + g.out[j][0] * u) * 21, g.P[k][1] + (g.P[j][1] - g.P[k][1]) * u + (g.out[k][1] * (1 - u) + g.out[j][1] * u) * 21, 6, k); } });
  }
  const H = 27, TH = 44;
  function slit(base) { const w = MAT.wall({ k: 'stone', base, trim: base, w: 64, noWin: 1, seed: 7 }); return (u, v) => { const a = ((u % 16) + 16) % 16; return v > 12 && v < 17 && a > 7 && a < 8.6 ? 0x231f1b : v < 3 ? mul(w(u, v), 0.82) : w(u, v); }; }
  function shield(x, y, z, col) { if (empty) return; for (let j = 0; j < 8; j++) { const w = j < 4 ? 3 : 7 - j; for (let k = -w; k <= w; k++) dot(x + k, y, z - j, Math.abs(k) === w || j === 0 ? 0xe9d9a0 : k === 0 || j === 3 ? 0xf4ecd4 : col); } } // the coat of arms
  function banner(x, y, z, col, h = 11) { if (empty) return; for (let j = 0; j < h; j++) for (let k = -2; k <= 2; k++) if (!(j > h - 3 && k === 0)) dot(x + k, y, z - j, Math.abs(k) === 2 ? mul(col, 0.7) : j > 2 && j < 6 && Math.abs(k) < 2 ? 0xf4ecd4 : col); }
  let empty = false; // a castle that was given up: no colours fly there any more
  function flag(x, y, z, col) { if (empty) return; line([x, y, z], [x, y, z + 13], 0x3f3226); for (let j = 0; j < 5; j++) for (let k = 1; k < 9; k++) dot(x + k, y, z + 13 - j - (k > 4 ? 1 : 0), j === 2 ? 0xf4ecd4 : col); }
  // A piece of the wall that has been shot down: a bank of its own stones along the line of the wall, spilt further outward than inward, stumps of
  // the core still standing in it, dust and single stones round it. ways = [dx, dy] to the middles between it and its neighbours
  function rubble(x, y, s, ways, n, base) {
    const sd = s.i, round = s.type !== 'wall', B = 46, top = round ? 13 : 9.5;
    const near = (X, Y) => { let d = 1e9; for (const [a, b] of ways) { const t = Math.max(0, Math.min(1, (X * a + Y * b) / (a * a + b * b || 1))); d = Math.min(d, Math.hypot(X - a * t, Y - b * t)); } if (round) d = Math.min(d, Math.max(0, Math.hypot(X, Y) - 9)); return d; };
    const wide = (X, Y) => 11 + (X * n[0] + Y * n[1] > 0 ? 5 : 0) + (soft(X + x, Y + y, 11, 51) - 0.5) * 13;
    for (let Y = -B; Y <= B; Y++) for (let X = -B; X <= B; X++) { const e = near(X, Y) / (wide(X, Y) + 6); if (e < 1 && h2((X + x) >> 1, (Y + y) >> 1, 52) * 0.55 + h2(X + x | 0, Y + y | 0, 53) * 0.45 > e * e * 1.1) flat(x + X, y + Y, mix(0x9a8d74, base, h2((X + x) >> 1, (Y + y) >> 1, 54) * 0.6)); }
    const high = (px, py) => { const X = px - x, Y = py - y, e = near(X, Y) / wide(X, Y); return e >= 1 ? 0 : top * (1 - e * e) * (0.3 + 0.75 * soft(px, py, 10, 55) + 0.25 * soft(px, py, 4, 56)); };
    mound(x - B, y - B, x + B, y + B, high, (px, py, li) => { const row = Math.floor(py / 3), a = px + (row & 1) * 2 + (h2(row, 1, 57) * 5 | 0), cell = Math.floor(a / 5), v = h2(cell, row, 58), joint = ((a % 5) + 5) % 5 === 4 || py - row * 3 === 2; return mul(v < 0.16 ? 0x8f826b : base, (joint ? 0.74 : 0.86 + v * 0.22) + li); });
    for (const [a, b] of round ? [] : ways) { const l = Math.hypot(a, b), f = frame(x, y, Math.atan2(b, a)), k = Math.max(1, Math.round(l / 7)); for (let q = 0; q < k; q++) if (h2(sd, q, a > 0 || b > 0 ? 59 : 60) < 0.5) box(f, q * 7, -5.5 + h2(sd, q, 61) * 2, q * 7 + 6, 4 - h2(sd, q, 62) * 3, 0, 9 + h2(sd, q, 63) * 8, slit(base), mul(base, 1.04)); }
    if (round) for (let q = 0; q < 9; q++) { const a = q / 9 * 6.283, h = 7 + h2(sd, q, 64) * 15; box(frame(x + Math.cos(a) * 11, y + Math.sin(a) * 11, a + 1.571), -4.3, -2, 4.3, 2, 0, h, slit(base), mul(base, 1.04)); }
    for (let q = 0; q < 16; q++) { const [a, b] = ways[q % ways.length] || [0, 0], t = h2(sd, q, 65), side = h2(sd, q, 66) < 0.65 ? 1 : -1, o = side * (10 + h2(sd, q, 67) ** 2 * 18), z = 1 + h2(sd, q, 68) ** 2 * 2.4; box(frame(x + a * t + n[0] * o, y + b * t + n[1] * o, h2(sd, q, 69) * 3), -z, -z * 0.7, z, z * 0.7, 0, z * 1.3, mul(base, 0.84), mul(base, 1.08)); }
  }
  // A piece that is still being built. The masonry goes up in level courses, its ends stepped where the next stones will be joined; poles, ledgers
  // and boards stand before and behind it and grow with it; a crane lifts the stones for the towers and gates
  const T1 = 0xc79a5e, T2 = 0xa97b45, T3 = 0x8a6236, BOARD = 0xd8b070;
  function side(f, x0, x1, y, h, sd) { // one side of the scaffold, from x0 to x1 at y
    const n = Math.max(1, Math.round((x1 - x0) / 11)); for (let q = 0; q <= n; q++) { const u = x0 + (x1 - x0) * q / n; line(pt(f, u, y, 0), pt(f, u, y, h + 4 + h2(sd, q, 71) * 3), T1); }
    for (let z = 7; z <= h + 2; z += 9) { line(pt(f, x0, y, z), pt(f, x1, y, z), T3); const o = y > 0 ? -1 : 1; for (const k of [1, 2]) line(pt(f, x0, y + o * k, z + 0.5), pt(f, x1, y + o * k, z + 0.5), k === 1 ? BOARD : T1); }
    if (h > 6) line(pt(f, x0, y, 0), pt(f, x0 + (x1 - x0) / n, y, 7), T2);
  }
  function crane(x, y, h, sd) { // a mast with a boom, a rope and a stone on it
    const a = h2(sd, 1, 72) * 6.283, X = x + Math.cos(a) * 13, Y = y + Math.sin(a) * 6; line([x, y, h], [x, y, h + 17], T3, 2); line([x, y, h + 15], [X, Y, h + 19], T2, 2); line([x, y, h + 7], [x + (X - x) * 0.55, y + (Y - y) * 0.55, h + 17], T3); line([X, Y, h + 19], [X, Y, h + 7], 0x4a4036); for (let j = 0; j < 3; j++) for (let k = -2; k <= 2; k++) dot(X + k, Y, h + 4 + j, j === 2 ? 0xc9c1b0 : 0xa9a192);
  }
  function rise(st, s, k, g, c, x, y, base, wall, walk, castBox, ox, oy) {
    const share = [0, 0.1, 0.34, 0.6, 0.84, 1, 1][st], n = g.out[k], earth = 0x8a6f48, stones = (f, X, Y, m) => { for (let q = 0; q < m; q++) box(f, X + (q % 3) * 3.4, Y, X + (q % 3) * 3.4 + 3, Y + 2.6, ((q / 3) | 0) * 2.2, ((q / 3) | 0) * 2.2 + 2, mul(base, 0.86 + h2(s.i, q, 73) * 0.2), mul(base, 1.1)); };
    for (const j of g.nb[k]) {
      const q = g.P[j], dx = q[0] - x, dy = q[1] - y, len = Math.hypot(dx, dy) / 2, m = Math.max(1, Math.round(len / 6)), w = len / m, f = frame(x, y, Math.atan2(dy, dx)), sy = n[0] * -f.s + n[1] * f.c > 0 ? 1 : -1, o = stage(c, c.castle.segs[j]);
      for (let v = -11; v <= 11; v++) for (let u = 0; u < len; u++) if (h2(s.i + u, v, 74) < 1.25 - Math.abs(v) / 11) { const e = pt(f, u, v, 0); flat(e[0], e[1], mul(earth, 0.86 + h2(s.i + u, v, 75) * 0.24)); }
      if (st > 1) castBox(x + dx / 4, y + dy / 4, f.a, len, 13, H * share, ox, oy); let top = 0;
      for (let u = 0; u < m; u++) {
        const lower = o < st && s.type !== 'gate' ? Math.max(0, u - m + 3) * 3.4 : 0, h = Math.max(1.6, Math.round((H * share - (st < 5 ? lower + (h2(s.i, u + j * 9, 76) < 0.4 ? 1.7 : 0) : 0)) / 1.7) * 1.7); if (st === 5 || st === 6) top = H; else top = Math.max(top, h);
        const hh = st > 4 ? H : h; box(f, u * w, st < 2 ? -7.5 : -6.5, (u + 1) * w + 0.3, st < 2 ? 7.5 : 6.5, 0, hh, (a, b) => wall(a + u * w + s.x * 64, b), st > 4 ? walk : (a, b) => mul(h2(a / 3 | 0, b / 3 | 0, s.i + u) < 0.3 ? 0xb9ad94 : base, 0.9 + h2(a / 2 | 0, b / 2 | 0, 77) * 0.16)); if (st < 6) continue;
        box(f, u * w, sy * 6.5 - 1.2, (u + 1) * w + 0.3, sy * 6.5 + 1.2, H - 2, H + 2, wall, mul(base, 1.08)); box(f, u * w + 0.8, sy * 6.5 - 1.2, u * w + w * 0.62, sy * 6.5 + 1.2, H + 2, H + 6, wall, mul(base, 1.15)); box(f, u * w, -sy * 6.3 - 0.6, (u + 1) * w + 0.3, -sy * 6.3 + 0.6, H, H + 2, wall, base);
      }
      if (st > 1) for (const e of [-10.5, 10.5]) side(f, s.type === 'wall' ? 0 : 14, len, e, top, s.i * 3 + j); else for (const e of [-9, 9]) line(pt(f, 0, e, 2), pt(f, len, e, 2), 0xd8ceb0);
      if (st < 5 && h2(s.i, j, 78) < 0.7) stones(f, len * 0.35, -sy * 16, 3 + (h2(s.i, j, 79) * 5 | 0));
    }
    if (s.type === 'wall') return; const f = frame(x, y);
    if (s.type === 'tower') {
      const big = (s.i % 3) === 0, r = big ? 15 : 13, h = st < 2 ? 2.5 : (big ? TH + 8 : TH) * share; drum(f, 0, 0, r + 1.5, r, 16, 0, Math.min(h, 6), wall); drum(f, 0, 0, r, r, 16, 0, h, wall, st > 4 ? walk : mul(base, 0.95)); if (st < 2) return; castBox(x, y, 0, r * 1.8, r * 1.8, h, ox, oy);
      if (st > 5) { drum(f, 0, 0, r, r + 2.6, 16, h - 5, h, mul(base, 0.86)); drum(f, 0, 0, r + 2.6, r + 2.6, 16, h, h + 3, wall, walk); for (let q = 0; q < 12; q++) { const a = q / 12 * 6.283; box(frame(x + Math.cos(a) * (r + 1.6), y + Math.sin(a) * (r + 1.6), a), -1.2, -2.2, 1.2, 2.2, h + 3, h + 7, wall, mul(base, 1.15)); } }
      const R = r + 5, at = (q) => [x + Math.cos(q / 8 * 6.283) * R, y + Math.sin(q / 8 * 6.283) * R]; for (let q = 0; q < 8; q++) { const a = at(q), b = at(q + 1); line([a[0], a[1], 0], [a[0], a[1], h + 5], T1); for (let z = 9; z <= h + 2; z += 10) { line([a[0], a[1], z], [b[0], b[1], z], T3); line([a[0], a[1], z + 1], [b[0], b[1], z + 1], BOARD); } }
      if (st < 6) crane(x, y, h, s.i);
    } else {
      const F = frame(x, y, Math.atan2(n[1], n[0]) - Math.PI / 2), h = st < 2 ? 2 : 34 * share, face = (u, v) => { const d = Math.abs(u - 11); return d < 6.2 && v < 17 && (v < 11 || d * d + (v - 11) * (v - 11) < 38) ? (d > 5 ? 0xd6cbb0 : 0x17130f) : wall(u, v); }; if (st > 1) castBox(x, y, F.a, 40, 22, h, ox, oy);
      box(F, -11, -10, 11, 10, 0, h, [face, wall, face, wall], st > 4 ? walk : mul(base, 0.95)); for (const q of [-15, 15]) { const w = pt(F, q, 4, 0); drum(frame(w[0], w[1]), 0, 0, 7.6, 7.6, 14, 0, st < 2 ? 2.5 : (34 + 8) * share, wall, walk); if (st > 5) drum(frame(w[0], w[1]), 0, 0, 9, 9, 14, 42, 45, wall, walk); }
      if (st > 5) for (let q = -11; q < 11; q += 5) for (const e of [8.6, -10.4]) box(F, q, e, q + 3, e + 1.8, 34, 38, wall, mul(base, 1.15)); if (st > 1) { side(F, -24, -8, 16, h, s.i); side(F, 8, 24, 16, h, s.i + 1); if (st < 6) crane(x, y - 4, h, s.i); }
    }
  }
  function draw(p, ox, oy, S, castBox, nat) {
    empty = p.c.gone !== undefined; const c = p.c, cs = c.castle, g = geo(c), col = nat.col, base = mix(p.e.stoneC, 0xa49d8e, 0.4), wall = slit(base), walk = MAT.slabs(mul(base, 0.92), 4), roofC = [0x46586e, 0x8d3f33, 0x55606c][Math.abs(c.x + c.y) % 3];
    const all = cs.segs.map(s => left(c, s)); all.forEach((s, k) => {
      Pix3D.own(Morph.owner(s.x + 0.5, s.y + 0.5, !empty && s.on && s.hp < s.max * 0.98, !empty && !s.on)); const [x, y] = g.P[k]; if (x < ox - 70 || y < oy - 50 || x > ox + S + 70 || y > oy + S + 100) return;
      if (!s.on) { const st = stage(c, s); if (st) rise(st, s, k, g, c, x, y, base, wall, walk, castBox, ox, oy); return; }
      const hp = s.hp / s.max, n = g.out[k]; if (hp <= 0) { rubble(x, y, s, g.nb[k].map(j => [(g.P[j][0] - x) / 2, (g.P[j][1] - y) / 2]), n, base); return; }
      for (const j of g.nb[k]) { // half the wall toward each neighbour, in short lengths so damage can bite pieces out
        const q = g.P[j], dx = q[0] - x, dy = q[1] - y, len = Math.hypot(dx, dy) / 2, m = Math.max(1, Math.round(len / 6)), st = len / m, f = frame(x, y, Math.atan2(dy, dx)), sy = n[0] * -f.s + n[1] * f.c > 0 ? 1 : -1;
        castBox(x + dx / 4, y + dy / 4, f.a, len, 13, H, ox, oy);
        for (let u = 0; u < m; u++) {
          const r = h2(s.i, u + j * 9, 3), open = all[j].on && all[j].hp <= 0 ? m - 1 - u : 9 /* steps to a breach: the wall breaks off raggedly toward it */, hit = open < 3 || (hp < 0.8 && r < (1 - hp) * 0.9), hh = open < 3 ? H * (0.4 + open * 0.2 + h2(s.i, u, 5) * 0.14) : hit ? H * (0.45 + h2(s.i, u, 5) * 0.4) : H, wet = TownGround.river(x + dx * (u + 0.5) / m / 2, y + dy * (u + 0.5) / m / 2, 2), sw = (a, b) => (wet && b < 13 ? (b > 11.4 ? 0xd6cbb0 : Math.floor(a) % 3 === 0 || Math.floor(b) % 4 === 0 ? 0x6a6f76 : 0x1c3242) : wall(a + u * st + s.x * 64, b)); /* the river goes in through an arch with a grating */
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
  const close = (c, x, y, r) => {
    const g = geo(c), P = g.P, O = g.out; let b = g.reach; if (!b) { b = g.reach = [1e9, 1e9, -1e9, -1e9]; for (let k = 0; k < P.length; k++) { const X = P[k][0] + O[k][0] * 11, Y = P[k][1] + O[k][1] * 11; b[0] = Math.min(b[0], X); b[1] = Math.min(b[1], Y); b[2] = Math.max(b[2], X); b[3] = Math.max(b[3], Y); } }
    if (x < b[0] - r || y < b[1] - r || x > b[2] + r || y > b[3] + r) return false; // (asked for every tree: the distance first, how far a wall is up costs more)
    for (let k = 0; k < P.length; k++) if (Math.hypot(P[k][0] - x + O[k][0] * 11, P[k][1] - y + O[k][1] * 11) < r && stage(c, c.castle.segs[k])) return true; return false;
  }; // on the wall or in its ditch
  // Notes in a picture how far each piece of the wall is in it (`open`, as for the houses): the garrison waits until its wall is finished there too
  const spot = (c, k) => { const p = geo(c).P[k]; return { x: p[0], y: p[1] }; };
  function note(c, open) { c.castle.segs.forEach((s, k) => { const q = spot(c, k); open.set(q.x + '|' + q.y, stage(c, s)); }); }
  return { visit, draw, moat, geo, close, stage, left, spot, note, H, TH };
})();
