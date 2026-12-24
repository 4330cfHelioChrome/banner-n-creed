// woodview.js: what the pictures know of the living woods (state.wood, forest.js). Render-only.
// The trees change all the time, a little everywhere. If every picture followed at once, all would be painted without end, and two pictures
// side by side would show the same tree at different ages. So they all look at one copy, which is brought up to date block by block
// (16 x 16 tiles), each about every half a minute.
const WoodView = (() => {
  const B = 16, PERIOD = 28000, V = { world: null, state: null }; let next = null, year = -1;
  function take(x0, y0) { // copy one block
    const N = V.world.size, w = V.state.wood; for (let y = y0; y < Math.min(N, y0 + B); y++) for (let x = x0; x < Math.min(N, x0 + B); x++) {
      const i = y * N + x; V.land[i] = w.land[i]; const k1 = w.k1[i], k2 = w.k2[i], c1 = k1 ? (w.c1[i] + 15) >> 4 : 0, c2 = k2 ? (w.c2[i] + 15) >> 4 : 0;
      V.k1[i] = k1; V.k2[i] = k2; V.c1[i] = c1; V.c2[i] = c2; const r1 = V.r1[i] = k1 ? Math.min(30, Math.sqrt(w.a1[i] / Forest.LIFE[k1 - 1]) * 20) : 0, r2 = V.r2[i] = k2 ? Math.min(30, Math.sqrt(w.a2[i] / Forest.LIFE[k2 - 1]) * 20) : 0;
      V.sig[i] = c1 + c2 ? Math.imul(k1 + k2 * 11 + (c1 + c2 * 17) * 121 + 1, 40503) ^ Math.imul((r1 | 0) + (r2 | 0) * 31 + 7, 65599) ^ w.land[i] : w.land[i] * 7 + (w.dry[i] >> 1);
    }
  }
  function look() { // called with every frame
    if (!state.wood) Forest.begin(world, state); if (!world.eco || world.eco.state !== state) Forest.lay(world, state);
    const N = world.size, M = N * N, n = Math.ceil(N / B), now = performance.now();
    if (V.world !== world || V.state !== state) {
      V.world = world; V.state = state; for (const k of ['land', 'k1', 'k2', 'c1', 'c2', 'r1', 'r2']) V[k] = new Uint8Array(M); V.sig = new Int32Array(M); next = new Float64Array(n * n);
      for (let b = 0; b < n * n; b++) { take((b % n) * B, ((b / n) | 0) * B); next[b] = now + PERIOD * (0.3 + 0.7 * ((b * 37) % (n * n)) / (n * n)); } year = state.year; return;
    }
    if (year === state.year) return; year = state.year; let done = 0;
    for (let b = 0; b < n * n && done < 6; b++) if (now > next[b]) { take((b % n) * B, ((b / n) | 0) * B); next[b] = now + PERIOD; done++; }
  }
  const landAt = (i) => (look0(), V.land[i]), look0 = () => { if (V.world !== world || V.state !== state) look(); };
  function cover(x, y) { // 0..1: how many trees a tile carries, less where it burnt
    const N = world.size; if (x < 0 || y < 0 || x >= N || y >= N) return 0; const i = y * N + x, c = (V.c1[i] + V.c2[i]) * 16; if (!c || V.land[i] > T.FOREST) return 0;
    if (V.land[i] !== T.FOREST) return 0.15 * Math.min(1, c / 32); return (c < 32 ? 0.18 : Math.min(1, (0.55 + c / 64) / 3.2)) * (1 - burntShare(i)); // a thin wood still has a tree here and there
  }
  // The tree on a spot at (u, v) between the middles of four tiles (cx, cy the first): of one of them, the nearer the likelier. p, q, k, a: the spot's own luck
  function tree(cx, cy, u, v, p, q, k, a) {
    const N = world.size; let X = cx + (p < u ? 1 : 0), Y = cy + (q < v ? 1 : 0), i = Y * N + X, ok = X >= 0 && Y >= 0 && X < N && Y < N && V.c1[i] + V.c2[i] > 0;
    for (let n = 0; n < 4 && !ok; n++) { X = cx + (n & 1); Y = cy + (n >> 1); i = Y * N + X; ok = X >= 0 && Y >= 0 && X < N && Y < N && V.c1[i] + V.c2[i] > 0; } if (!ok) return null;
    const first = k * (V.c1[i] + V.c2[i]) < V.c1[i], kind = (first ? V.k1 : V.k2)[i], rel = (((first ? V.r1 : V.r2)[i] + 0.5) / 20) ** 2 * (0.78 + a * 0.44); // every tree has its own age and its own strength
    if (rel > 1.16) return k * 97 % 1 < 0.5 ? 'log' : 'stump'; if (rel > 1) return /pine|spruce/.test(Forest.NAMES[kind - 1]) ? 'snag' : 'dead';
    return Forest.NAMES[kind - 1] + (rel < 0.03 ? 0 : rel < 0.09 ? 1 : rel < 0.22 ? 2 : rel < 0.5 ? 3 : rel < 0.8 ? 4 : 5);
  }
  return { look, landAt, cover, tree, sig: (i) => V.sig[i] };
})();
