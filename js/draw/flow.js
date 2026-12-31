// ---------- RiverFlow: the current of the rivers (render-only) ----------
// The water itself is part of the ground picture and stands still. Over it streaks of light and dark water, flecks of foam and glints run
// downstream along the drawn course (riverCourses): fast in the middle, slow at the banks. Everything comes from the play clock and fixed
// hashes, so it stands still while the game is paused and keeps no state.
const RiverFlow = (() => {
  const Q = 8; // points of a course per tile
  // By level of detail: art pixels per tile, room between two lanes and between two streaks of a lane (art pixels; tiles), length of a streak (tiles), tiles a second in the middle
  const LOOK = { 2: [4, 9, 2.6, 0.7, 1.7], 3: [8, 2.2, 2.1, 0.6, 1.1], 4: [16, 2.6, 1.7, 0.55, 0.75], 5: [64, 5.2, 1.1, 0.6, 0.55] };
  const TINT = ['#5b98c2', '#2f6690', '#8dbfdb', '#d6ebf3'];
  const BGR = (c) => parseInt(c.slice(5, 7) + c.slice(3, 5) + c.slice(1, 3), 16); // (as batch.js wants it)
  let of = null, lines = [];
  function lay() { // the courses as close rows of points: place, sideways direction, half width
    of = world; lines = riverCourses().map((c, id) => {
      const n = (c.pts.length - 1) * Q + 1, p = new Float32Array(n * 5), end = c.tiles[c.tiles.length - 1];
      for (let i = 0; i < n; i++) { const k = Math.min(c.pts.length - 2, Math.floor(i / Q)), f = i / Q - k, q = routePoint(c.pts, k + f); p[i * 5] = q[0]; p[i * 5 + 1] = q[1]; p[i * 5 + 4] = (c.wd[k] + (c.wd[k + 1] - c.wd[k]) * f) / 2; }
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2) * 5, b = Math.min(n - 1, i + 2) * 5, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], l = Math.hypot(dx, dy) || 1; p[i * 5 + 2] = -dy / l; p[i * 5 + 3] = dx / l; }
      return { id, p, len: (n - 1) / Q - (world.river[end] ? 0 : 0.1), wide: Math.max(...c.wd), seen: new Uint8Array(c.pts.length) };
    });
  }
  function draw(lod, now) {
    if (!LOOK[lod] || fineGround.world !== world) return; if (of !== world) lay();
    const [A, room, gap, long, pace] = LOOK[lod], s = cam.scale, W = canvas.width, H = canvas.height, ox = W / 2 - cam.x * s, oy = H / 2 - cam.y * s, q = s / A, F = world.size * FINE_K, flag = fineGround.flag, t = now / 1000, step = (lod === 5 ? 2 : 1) / A;
    const X0 = -ox / s - 1, Y0 = -oy / s - 1, X1 = X0 + W / s + 2, Y1 = Y0 + H / s + 2, out = TINT.map(() => []);
    for (const c of lines) {
      const p = c.p; let any = false;
      for (let k = 0; k < c.seen.length; k++) { const a = Math.min(p.length - 5, k * Q * 5), v = p[a] > X0 && p[a] < X1 && p[a + 1] > Y0 && p[a + 1] < Y1; c.seen[k] = v ? 1 : 0; any = any || v; }
      if (!any) continue;
      const lanes = Math.max(1, Math.round(c.wide * 0.78 * A / room)), n = Math.max(1, Math.round(c.len / gap)), loop = Math.max(c.len, 0.1);
      for (let l = 0; l < lanes; l++) {
        const side = lanes > 1 ? (l + 0.5) / lanes * 2 - 1 : 0, v = pace * (1 - 0.5 * side * side) * (0.93 + Pix3D.h2(c.id, l, 301) * 0.14);
        for (let i = 0; i < n; i++) {
          const h = Pix3D.h2(c.id * 64 + l, i, 302), head = ((i + h * 0.8) / n * loop + v * t) % loop; if (!c.seen[Math.floor(head)] && !c.seen[Math.min(c.seen.length - 1, Math.ceil(head))]) continue;
          const g = Pix3D.h2(c.id * 64 + l, i, 303), foam = g > 0.86, size = foam ? step * (1 + (lod === 5 ? 1 : 0)) : long * (0.5 + h), bag = out[foam ? 3 : g < 0.44 ? 0 : g < 0.7 ? 1 : 2], sway = side * 0.8 + (lanes > 1 ? 0.8 / lanes * Math.sin(head * 2.1 + g * 9) : 0);
          for (let u = 0; u < size && u <= head; u += step) {
            const f = (head - u) * Q, a = Math.min(p.length / 5 - 1, Math.floor(f)), b = Math.min(p.length / 5 - 1, a + 1), e = f - a, m = (p[a * 5 + 4] * (1 - e) + p[b * 5 + 4] * e) * sway, x = p[a * 5] * (1 - e) + p[b * 5] * e + p[a * 5 + 2] * m, y = p[a * 5 + 1] * (1 - e) + p[b * 5 + 1] * e + p[a * 5 + 3] * m;
            const w = flag[Math.floor(y * FINE_K) * F + Math.floor(x * FINE_K)]; if (!(w > FG_BANK && w <= FG_DEEP || (fineGround.salt[Math.floor(y * FINE_K) * F + Math.floor(x * FINE_K)] & 127) > 30 + g * 50) || (lod === 5 && !TownGround.watery(x, y))) continue; // not over a bank, the sea or a bridge
            bag.push(Math.floor(x * A), Math.floor(y * A), foam ? 2 : Math.abs(p[a * 5 + 3]) >= Math.abs(p[a * 5 + 2]) ? 1 : 0); // (1 = runs east-west, 0 = north-south)
          }
        }
      }
    }
    const d = lod === 5 ? 2 : 1; // a piece of a streak is as long as the step to the next one
    // (a wide river is two thousand little pieces a frame: they go to the screen as one picture)
    const own = !Batch.on; if (own) Batch.begin(W, H);
    for (let k = 0; k < out.length; k++) { const v = BGR(TINT[k]), o = out[k]; for (let i = 0; i < o.length; i += 3) { const x = Math.round(ox + o[i] * q), y = Math.round(oy + o[i + 1] * q); Batch.rect(x, y, Math.max(1, Math.round(ox + (o[i] + (o[i + 2] ? d : 1)) * q) - x), Math.max(1, Math.round(oy + (o[i + 1] + (o[i + 2] === 1 ? 1 : d)) * q) - y), v); } }
    if (own) Batch.end();
  }
  // ---- the ditch round a castle: still water, it only laps ----
  // Short crests of light swell and sink along the ditch, each at its own place and moment, sway a little to and fro and never run anywhere; at the
  // banks the water comes and goes. The places come from TownCastle.moat (looked at anew every 2 s for the castles on the screen).
  const rings = new WeakMap(), SOFT = ['#5d9dc4', '#3c7ba6', '#1d5478', '#a9d3e6'];
  function ringOf(c, p) { // points about 5 art pixels apart: place and the direction of the ditch
    const o = rings.get(c), t = performance.now(); if (o && t - o.at < 2000) return o.pts; const pts = []; let last = null, n = 0;
    TownCastle.moat(p, (x, y) => { if (last && Math.hypot(x - last[0], y - last[1]) < 5) return; const l = last ? Math.hypot(x - last[0], y - last[1]) : 99; last = [x, y, l < 12 ? (x - last[0]) / l : 1, l < 12 ? (y - last[1]) / l : 0, n++]; pts.push(last); });
    rings.set(c, { at: t, pts }); return pts;
  }
  function lap(lod, now) {
    const s = cam.scale, A = TOWN_ART, q = s / A, W = canvas.width, H = canvas.height, ox = W / 2 - cam.x * s, oy = H / 2 - cam.y * s, h2 = Pix3D.h2, dot = Math.max(1, Math.round(q)), own = !Batch.on; if (own) Batch.begin(W, H);
    for (const c of TownPlan.towns()) {
      if (!c.castle) continue; const r = (c.castle.R + 5) * s, cx = ox + c.x * s, cy = oy + c.y * s; if (cx < -r || cy < -r || cx > W + r || cy > H + r) continue; const p = TownPlan.peek(c); if (!p) continue;
      for (const [x, y, dx, dy, id] of ringOf(c, p)) {
        const X0 = ox + x * q, Y0 = oy + y * q; if (X0 < -20 || Y0 < -20 || X0 > W + 20 || Y0 > H + 20) continue;
        for (let k = 0; k < 2; k++) {
          const g = h2(id, k, 311 + (c.x & 63)), T = 2300 + g * 2100, u = now / T + h2(id, k, 312), turn = Math.floor(u), v = Math.sin((u - turn) * Math.PI), e = h2(id * 2 + k, turn, 313); if (e < 0.42) continue; // (not every time)
          const edge = e > 0.86, side = edge ? (h2(id, turn, 314) < 0.5 ? -4.6 : 4.6) + (v - 0.5) * 0.8 : (h2(id * 2 + k, turn, 315) - 0.5) * 7, len = edge ? 3 : 2 + Math.floor(h2(id * 2 + k, turn, 316) * 4), sway = Math.sin(now / 1300 + id * 0.7) * 1.1, along = (h2(id * 2 + k, turn, 317) - 0.5) * 5 + sway;
          const tone = BGR(edge ? SOFT[3] : SOFT[e < 0.56 ? 2 : e < 0.7 ? 1 : 0]), al = v * (edge ? 0.5 : 0.75);
          for (let j = 0; j < len; j++) { const a = along + j - len / 2, b = side + (j === 0 || j === len - 1 ? 0.6 : 0), px = x + dx * a - dy * b, py = y + dy * a + dx * b; if (lod === 5 && !TownGround.watery(px / A, py / A)) continue; Batch.rect(Math.round(ox + Math.floor(px) * q), Math.round(oy + Math.floor(py) * q), dot, dot, tone, al); }
        }
      }
    }
    if (own) Batch.end();
  }
  return { draw, lap };
})();
