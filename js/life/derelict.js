// ---------- Derelict: siege engines nobody looks after any more, falling to pieces (render-only) ----------
// An engine is a heap of single parts (beams, boards, wheels), each with moments of its own: `at` = it comes down, `off` = it has rotted away. What a part
// rests on may give way first, then it comes down with it. A wheel that breaks lets its corner drop, and all that still stands leans that way. What has
// fallen lies about crooked, turns grey, breaks in two and sinks into the ground, while grass, sand or snow comes over it. Never play the stages of its
// building backwards instead: that looked as if somebody took it apart and cleared it away.
// Places are [along, across, height] in art pixels from the middle of the engine; d = ticks since it was left.
const Derelict = (() => {
  const { h2, mix, mul, pt, line, poly, dot, flat, ground, mound, soft, frame } = Pix3D, TAU = Math.PI * 2;
  const LIFE = 240, FALL = 3, WOOD = 0x9b7443, DARK = 0x5a4028, PLANK = [0xb08a5a, 0x967048, 0x8d6a44];
  const share = (v) => Math.max(0, Math.min(1, v)), mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function make(kind, sd, burnt) {
    const P = [], r = (q) => h2(sd, q, 71), when = (lo, hi) => lo + r(P.length + 100) * (hi - lo);
    const add = (p, lo, hi, on = []) => { p.at = Math.min(when(lo, hi), ...on.map(o => o.at + 0.6 + r(P.length + 200) * 2)); p.on = on; P.push(p); return p; };
    const beam = (a, b, size, col, lo, hi, on) => add({ a, b, size, col }, lo, hi, on), board = (a, b, e, col, lo, hi, on) => add({ a, b, e, col }, lo, hi, on);
    const weak = r(1) * 4 | 0, wheels = [[-13, -8], [-13, 8], [13, -8], [13, 8]].map(([u, v], q) => add({ wheel: true, u, v }, q === weak ? 14 : 48, q === weak ? 30 : 125));
    const deck = [], bed = (a, b, e, col) => { const p = board(a, b, e, col, 105, 165); p.bed = true; deck.push(p); return p; };
    if (kind === 'cat') { for (const v of [-7, 7]) bed([-19, v, 6.5], [19, v, 6.5], [0, 1.6, 0], 0xa97b45); for (const u of [-17, -2, 16]) bed([u, -7, 6.5], [u, 7, 6.5], [1.5, 0, 0], 0x9b7443); } else if (kind === 'bal') for (const v of [-1.7, 1.7]) bed([-14, v, 9], [14, v, 9], [0, 1.6, 0], v < 0 ? 0x8d6a44 : 0x9b7443);
    else for (let q = 0; q < 5; q++) { const v = -5.6 + q * 2.8; bed([-18, v, 5.5], [18, v, 5.5], [0, 1.4, 0], PLANK[q % 3]); }
    if (kind === 'cat') {
      const legs = []; for (const s of [-7, 7]) for (const u of [-4, 10]) legs.push(beam([u, s, 6], [2, s, 26], 3, DARK, 55, 125));
      const bar = beam([2, -7, 25], [2, 7, 25], 3, DARK, 45, 110, legs); beam([5, 0, 20], [-27, 0, 12], 3, WOOD, 24, 80, [bar]); beam([-28, 0, 14], [-24, 0, 14], 5, DARK, 8, 40, []); beam([-17, -9, 8], [-17, 9, 8], 2, 0xd8d0bd, 20, 70);
    } else if (kind === 'ram') {
      const posts = {}; for (const u of [-15, 0, 15]) for (const s of [-7, 7]) posts[u + '_' + s] = beam([u, s, 5], [u, s, 18], 2, DARK, 60, 130);
      const ridge = [[-17, 0], [0, 17]].map(([a, b], q) => beam([a, 0, 26], [b, 0, 26], 2, DARK, 50, 115, [posts[(q ? 15 : -15) + '_-7'], posts[(q ? 15 : -15) + '_7']]));
      for (const s of [-1, 1]) for (let q = 0; q < 7; q++) { const u = -17 + q * 5.67, near = u < -7 ? -15 : u > 7 ? 15 : 0; board([u, 0, 27.4], [u, s * 9.5, 16.6], [2.85, 0, 0], PLANK[r(q + s * 9 + 40) * 3 | 0], 16, 100, [ridge[u < 0 ? 0 : 1], posts[near + '_' + s * 7]]); }
      const rope = beam([-9, 0, 24], [-9, 0, 12], 1, 0xd8c8a0, 30, 80); beam([-16, 0, 10], [26, 0, 10], 4, 0x6b4b2c, 60, 100, [rope]); P[P.length - 1].iron = true;
    } else if (kind === 'bal') {
      const arms = [-15, 15].map(s => beam([8, 0, 11], [2, s, 13], 3, DARK, 22, 90)); arms.forEach((m, q) => { const c = beam([2, q ? 15 : -15, 13], [-12, 0, 12], 1, 0xe8e0c8, 6, 22, [m]); c.cord = true; }); beam([-12, 0, 12], [18, 0, 13], 1, 0xb8bcc0, 10, 36);
    } else {
      const C = [[-10, -9], [10, -9], [10, 9], [-10, 9]], posts = C.map(([u, v]) => beam([u, v, 4], [u, v, 40], 2, DARK, 70, 130));
      C.forEach(([u, v], q) => { const [U, V] = C[(q + 1) % 4], on = [posts[q], posts[(q + 1) % 4]], n = 4, e = [(U - u) / n / 2, (V - v) / n / 2, 0]; for (let j = 0; j < n; j++) { const a = (j + 0.5) / n, X = u + (U - u) * a, Y = v + (V - v) * a; for (const z of [4, 22]) board([X, Y, z + 18], [X, Y, z], e, PLANK[r(q * 8 + j + z) * 3 | 0], z > 4 ? 15 : 35, z > 4 ? 95 : 120, on); } board([u, v, 42.5], [U, V, 42.5], [0, 0, 2.5], 0x9a7a54, 12, 70, on); });
      for (let q = 0; q < 4; q++) board([-9, -6.8 + q * 4.5, 40], [9, -6.8 + q * 4.5, 40], [0, 2.2, 0], PLANK[q % 3], 30, 95, posts); for (const v of [-4, 4]) board([10, v, 40], [19, v, 50], [0, 4, 0], PLANK[1], 10, 45, [posts[1], posts[2]]);
    }
    P.forEach((p, q) => {
      if (!p.wheel && !p.bed) for (const o of deck) p.at = Math.min(p.at, o.at + r(q + 300) * 6); // (nothing stands on a bed that is gone)
      if (burnt) p.at *= 0.45; p.off = Math.min(LIFE - 8 - r(q + 400) * 34, p.at + (p.cord ? 20 : 75) + r(q + 500) * 70);
      if (p.wheel) { p.a = [p.u - 4, p.v, 4]; p.b = [p.u + 4, p.v, 4]; } const m = mid(p.a, p.b, 0.5), len = Math.min(44, Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]));
      // Where it comes to lie: thrown out to its own side, the farther the higher it was, turned any way; some lie across others
      let side = Math.hypot(m[0], m[1]) > 2 ? Math.atan2(m[1], m[0]) : r(q + 600) * TAU; side += (r(q + 700) - 0.5) * 1.5; const far = p.bed ? r(q + 800) * 2.5 : Math.min(2 + m[2] * (0.1 + r(q + 800) * 0.4), 12), long = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) > len * 0.4;
      const turn = (long ? Math.atan2(p.b[1] - p.a[1], p.b[0] - p.a[0]) : side) + (r(q + 900) - 0.5) * (p.bed ? 0.35 : long ? 1.5 : 1.9); let c = [m[0] + Math.cos(side) * far, m[1] + Math.sin(side) * far], room = 27 - len * 0.42, l = Math.hypot(...c); if (l > room) c = c.map(v => v * Math.max(0, room) / l);
      const on = p.bed || p.cord ? 0 : r(q + 1000) < 0.3 ? 3 + r(q + 1100) * 3 : r(q + 1100), cu = Math.cos(turn) * len / 2, cv = Math.sin(turn) * len / 2; p.la = [c[0] - cu, c[1] - cv, 0.8 + on]; p.lb = [c[0] + cu, c[1] + cv, 0.8]; const w = p.e ? Math.hypot(...p.e) : 0; p.le = [-Math.sin(turn) * w, Math.cos(turn) * w, 0]; p.q = q;
    });
    return { kind, sd, burnt, parts: P, wheels };
  }
  // The picture changes only when this does: half ticks while something is coming down, else a few times in all
  const mark = (E, d) => { let n = 0; for (const p of E.parts) { if (d > p.at && d < p.at + FALL) return 'f' + Math.round(d * 2); if (d >= p.at) n++; } return n + '_' + Math.floor(d / 5); };
  function paint(E, x, y, k, d, land, soil = 0) { // land = Homes.country of the place, soil = the colour of its ground (a drift in any other colour looked like a stain)
    const f = frame(x, y, k * TAU / 16), sd = E.sd, drop = E.wheels.map(w => 4 * share((d - w.at) / FALL) ** 2), grain = Homes.GRAINS[land] && (soil ? [mul(soil, 1.06), soil, mul(soil, 0.93)] : Homes.GRAINS[land]), grey = Homes.ROT_TO[land] || Homes.ROT_TO.plain;
    const sag = (p) => { const a = share((p[0] / 13 + 1) / 2), b = share((p[1] / 8 + 1) / 2), lu = (drop[2] + drop[3] - drop[0] - drop[1]) / 52, lv = (drop[1] + drop[3] - drop[0] - drop[2]) / 32; return [p[0] + p[2] * lu, p[1] + p[2] * lv, Math.max(0.5, p[2] - (drop[0] * (1 - a) * (1 - b) + drop[1] * (1 - a) * b + drop[2] * a * (1 - b) + drop[3] * a * b))]; };
    const at = (p) => pt(f, p[0], p[1], p[2]);
    for (const p of E.parts) {
      if (d >= p.off) continue; const s = share((d - p.at) / FALL) ** 2, g = d < p.at ? 0 : share((d - p.at) / (p.off - p.at)), age = Math.min(0.85, d / 330 + g * 0.5); // g = how far it has rotted on the ground
      const wear = (c) => { c = mix(c, grey, p.cord ? 0 : age); return E.burnt ? mix(c, 0x2a2320, (0.55 + h2(p.q, sd, 5) * 0.35 - g * 0.25) * share(0.3 + d / 12)) : c; };
      if (p.wheel) {
        const m = mid([p.u, p.v, 4], [(p.la[0] + p.lb[0]) / 2, (p.la[1] + p.lb[1]) / 2, 0.8], s), lost = s < 1 ? 0 : 1 + g * 5, from = h2(p.q, sd, 6) * TAU, rim = (a) => [m[0] + Math.cos(a) * 4, m[1] + Math.sin(a) * 4 * s, m[2] + Math.sin(a) * 4 * (1 - s)];
        for (let a = 0; a < TAU - lost; a += 0.3) { const z = at(rim(a + from)); if (g > 0.6) flat(z[0], z[1], wear(DARK)); else dot(...z, wear(DARK), g > 0.35 ? 1 : 2); } if (g < 0.75) for (let q = 0; q < (g > 0.35 ? 2 : 4); q++) line(at(rim(from + q * 0.785)), at(rim(from + q * 0.785 + Math.PI * (g > 0.2 && q & 1 ? 0.4 : 1))), wear(0x8a6a45)); continue;
      }
      let a = mid(s < 1 ? sag(p.a) : p.a, p.la, s), b = mid(s < 1 ? sag(p.b) : p.b, p.lb, s); const e = p.e ? mid(p.e, p.le, s) : null, cut = g > 0.35 + h2(p.q, sd, 7) * 0.2, eaten = Math.max(0, (g - 0.55) / 0.45) * 0.42, low = (1 - share((g - 0.3) / 0.5)) * 1;
      const ends = cut ? [[eaten * h2(p.q, sd, 8) * 1.6, 0.42 - eaten * 0.5], [0.52 + eaten * 0.5, 1 - eaten * h2(p.q, sd, 9) * 1.6]] : [[0, 1]];
      ends.forEach(([t0, t1], half) => {
        if (t1 - t0 < 0.07) return; const A = mid(a, b, t0), B = mid(a, b, t1); if (cut) { A[2] = Math.min(A[2], 1) * low + 0.2; B[2] = Math.min(B[2], 1) * low + 0.2; const w = (half ? 1 : -1) * (1.2 + h2(p.q, sd, 10)), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1; const z = half ? A : B; z[0] -= (B[1] - A[1]) / l * w; z[1] += (B[0] - A[0]) / l * w; }
        const col = wear(p.col); if (g > 0.8) { const n = Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1])); for (let q = 0; q <= n; q++) { const z = at(mid(A, B, q / n)); flat(z[0], z[1], mul(col, 0.85)); if (p.e || p.size > 2) flat(z[0], z[1] + 1, mul(col, 0.7)); } return; } // (only a dark streak in the ground)
        if (!e) { line(at(A), at(B), col, Math.max(1, Math.round(p.size * (1 - g * 0.5)))); if (p.iron && half === ends.length - 1) dot(...at(B), mix(0x5a6068, 0x7a4a30, age), 5); return; }
        const u = 2 * Math.hypot(...e), L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), n = 1 - g * 0.35, c = (q, m, U, V) => { const z = at([q[0] + e[0] * m * n, q[1] + e[1] * m * n, q[2] + e[2] * m * n]); return [z[0], z[1], z[2], U, V]; }, bite = h2(p.q, sd, 11) * 3 + g * 5;
        poly([c(A, -1, 0, 0), c(A, 1, u, 0), c(B, 1, u, L), c(B, -1, 0, L)], (U, V) => (s && (V < bite * h2(Math.floor(U), p.q, sd) || L - V < bite * h2(Math.floor(U), p.q, sd + 1)) ? -1 : U < 0.9 ? mul(col, 0.62) : h2(Math.floor(U), Math.floor(V / 5), p.q) < 0.25 ? mul(col, 0.88) : col));
      });
    }
    // The country takes it
    if (grain) { const up = share((d - 25) / 110) * 3.4 * share((LIFE - d) / 60); if (up > 0.3) mound(x - 30, y - 20, x + 30, y + 20, (X, Y) => { const e = ((X - x) / 29) ** 2 + ((Y - y) / 19) ** 2; return up * Math.min(1, (1 - e) * 1.6 - soft(X, Y, 11, sd) * 1.1) * (0.6 + soft(X, Y, 6, sd + 1) * 0.6); }, (X, Y, light) => { const c = grain[1]; return mul(light > 0.03 ? grain[0] : light < -0.1 ? grain[2] : c, 1 + light * 0.2); }, true); return; }
    const G = land === 'rock' || land === 'hill' ? [0x8a8f62, 0x757c50] : land === 'shore' ? [0xa9ab6c, 0x8d9158] : land === 'wood' ? [0x54803c, 0x456c34] : [0x6f9a48, 0x5b843e], many = land === 'rock' ? 9 : 26;
    for (let q = 0; q < many; q++) { const t = 28 + h2(q, sd, 12) * 130, h = Math.round(6 * share((d - t) / 50) * share((LIFE - 4 - h2(q, sd, 13) * 30 - d) / 24) * (0.6 + h2(q, sd, 14) * 0.6)); if (h < 1) continue; const a = h2(q, sd, 15) * TAU, R = Math.sqrt(h2(q, sd, 16)), X = Math.round(x + Math.cos(a) * R * 24), Y = Math.round(y + Math.sin(a) * R * 15); for (const [o, l] of [[0, 1], [-1, 0.7], [1, 0.6], [2, 0.35]]) for (let z = 0; z < h * l; z++) { const gx = X + o + (z > 2 ? Math.sign(o) : 0); dot(gx, Y, z, z > h * l - 1.5 ? mul(G[0], 1.1) : G[(q + o + 1) & 1]); ground(gx, Y, z); } }
  }
  return { LIFE, make, mark, paint };
})();
