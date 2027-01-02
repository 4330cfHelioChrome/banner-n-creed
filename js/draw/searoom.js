// ---- how much room a hull has (render-only) ----
// How far every spot of the sea is from the land *as it is drawn*: the coast winds to and fro beside the squares of the map, and a cape may reach out between two tiles a ship of the
// simulation goes over. Whatever gives a drawn ship a place (its course, its place beside another ship, a push aside) asks here, so nothing takes the short way over a headland.
// Places are those of ships: a hull is drawn at x + 0.5, y + 0.6. Distances in tiles, below 0 on land. Made once per world, with the ground (`make`).
// room(x, y)               = tiles to the nearest shore (at most 7.9)
// open(x, y, need)         = the place, moved away from the shore until there is that much room, or as much as there is
// clear(x0, y0, x1, y1, need) = can a hull go there straight? (asks for no more room than there is at both ends)
// reach(x0, y0, x1, y1, need) = the farthest place on the way there that can be reached straight
const SeaRoom = (() => {
  const K = 4, FAR = 127; let D = null, of = null, N = 0; // K = cells per tile; D in sixteenths of a tile
  function* make() {
    const n = world.size * K, grp = fineGround.grp, W = world.size * FINE_K, R = FINE_K / K, sea = new Int16Array(n * n), land = new Int16Array(n * n);
    for (let y = 0; y < n; y++) { if (!(y & 63)) yield; for (let x = 0; x < n; x++) { const dry = grp[(y * R + (R >> 1)) * W + x * R + (R >> 1)] !== 0, i = y * n + x; sea[i] = dry ? 0 : 999; land[i] = dry ? 999 : 0; } }
    for (const d of [sea, land]) { // the distance spreads from cell to cell, once down and once up (4 sixteenths straight, 5.66 aslant: counted in tenths of that)
      for (let i = 0; i < d.length; i++) d[i] *= 10; const S = 40, A = 57;
      for (let y = 0; y < n; y++) { if (!(y & 63)) yield; for (let x = 0; x < n; x++) { const i = y * n + x; let v = d[i]; if (!v) continue; if (x) v = Math.min(v, d[i - 1] + S); if (y) { v = Math.min(v, d[i - n] + S); if (x) v = Math.min(v, d[i - n - 1] + A); if (x < n - 1) v = Math.min(v, d[i - n + 1] + A); } d[i] = v; } }
      for (let y = n - 1; y >= 0; y--) { if (!(y & 63)) yield; for (let x = n - 1; x >= 0; x--) { const i = y * n + x; let v = d[i]; if (!v) continue; if (x < n - 1) v = Math.min(v, d[i + 1] + S); if (y < n - 1) { v = Math.min(v, d[i + n] + S); if (x < n - 1) v = Math.min(v, d[i + n + 1] + A); if (x) v = Math.min(v, d[i + n - 1] + A); } d[i] = v; } }
    }
    const out = new Int8Array(n * n); for (let i = 0; i < out.length; i++) out[i] = Math.max(-FAR, Math.min(FAR, sea[i] ? sea[i] / 10 - 2 : 2 - land[i] / 10)); // (the shore lies between two cells)
    D = out; N = n; of = world;
  }
  const ready = () => { if (of !== world) for (const _ of make()); };
  function room(x, y) {
    if (of !== world) ready(); let u = (x + 0.5) * K - 0.5, v = (y + 0.6) * K - 0.5; u = u < 0 ? 0 : u > N - 1.001 ? N - 1.001 : u; v = v < 0 ? 0 : v > N - 1.001 ? N - 1.001 : v;
    const X = u | 0, Y = v | 0, i = Y * N + X; u -= X; v -= Y; return ((D[i] * (1 - u) + D[i + 1] * u) * (1 - v) + (D[i + N] * (1 - u) + D[i + N + 1] * u) * v) / 16;
  }
  const G = [0, 0]; function away(x, y) { const e = 0.2, gx = room(x + e, y) - room(x - e, y), gy = room(x, y + e) - room(x, y - e), l = Math.hypot(gx, gy); G[0] = l > 0.02 ? gx / l : 0; G[1] = l > 0.02 ? gy / l : 0; return G; } // straight away from the shore
  function open(x, y, need) {
    let r = room(x, y); for (let k = 0; k < 8 && r < need; k++) { const [gx, gy] = away(x, y), s = Math.min(0.3, need - r + 0.02), X = x + gx * s, Y = y + gy * s, q = room(X, Y); if (q <= r + 0.01) break; x = X; y = Y; r = q; }
    return [x, y];
  }
  function far(x0, y0, x1, y1, need) { // how far along the way (0-1) one gets
    const l = Math.hypot(x1 - x0, y1 - y0); if (l < 1e-4) return 1; let t = 0; for (let k = 0; k < 200; k++) { const r = room(x0 + (x1 - x0) * t / l, y0 + (y1 - y0) * t / l); if (r < need) return Math.max(0, t - 0.1) / l; if (t >= l) return 1; t = Math.min(l, t + Math.max(0.1, (r - need) * 0.9)); } return 1;
  }
  const clear = (x0, y0, x1, y1, need) => far(x0, y0, x1, y1, Math.min(need, room(x0, y0) - 0.02, room(x1, y1) - 0.02)) >= 1;
  function reach(x0, y0, x1, y1, need) { const f = far(x0, y0, x1, y1, Math.min(need, room(x0, y0) - 0.02)); return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f]; }
  return { make, room, away, open, clear, reach };
})();
