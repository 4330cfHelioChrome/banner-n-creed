// woodview.js: what the pictures know of the living woods (state.wood, forest.js). Render-only.
// The trees change all the time, a little everywhere. If every picture followed at once, all would be painted without end, and two pictures
// side by side would show the same tree at different ages. So they all look at one copy, and at one clock (`year`, `burnt`), which stands
// still while anybody paints (`hold`): all that is painted in one go shows the same moment, so nothing that reaches over the edge of a
// picture is cut. Every WOOD ms a quarter of the tiles, scattered about, are brought up to date (no blocks: they would show as squares).
const WoodView = (() => {
  const TICK = 2500, WOOD = 7000, V = { world: null, state: null }, holds = new Map(); let year = 0, at = 0, woodAt = 0, turn = 0, ver = 0, loss = new Map();
  function take(part) { // copy the tiles whose turn it is (-1: all)
    const w = V.state.wood, cols = colours(); if (part < 0) V.raw = !cols; for (let i = 0; i < V.sig.length; i++) {
      if (part >= 0 && (Math.imul(i ^ (i >>> 7), 40503) >>> 9 & 3) !== part) continue; V.land[i] = w.land[i]; if (cols) V.col[i] = cols[i]; const k1 = w.k1[i], k2 = w.k2[i], c1 = k1 ? (w.c1[i] + 15) >> 4 : 0, c2 = k2 ? (w.c2[i] + 15) >> 4 : 0;
      V.k1[i] = k1; V.k2[i] = k2; V.c1[i] = c1; V.c2[i] = c2; const r1 = V.r1[i] = k1 ? Math.min(30, Math.sqrt(w.a1[i] / Forest.LIFE[k1 - 1]) * 20) : 0, r2 = V.r2[i] = k2 ? Math.min(30, Math.sqrt(w.a2[i] / Forest.LIFE[k2 - 1]) * 20) : 0;
      V.sig[i] = c1 + c2 ? Math.imul(k1 + k2 * 11 + (c1 + c2 * 17) * 121 + 1, 40503) ^ Math.imul((r1 | 0) + (r2 | 0) * 31 + 7, 65599) ^ w.land[i] : w.land[i] * 7 + (w.dry[i] >> 1);
    }
  }
  const colours = () => (terrainCache.world === world && terrainCache.state === state ? terrainCache.cols : null); // the plain ground colour of every tile (render.js)
  // The ground must come from the same copy as the trees: painted in the colours of the day, two pieces of ground side by side did not match
  function colour(i) { if (V.raw) { const c = colours(); if (!c) return terrainCache.cols[i]; V.col.set(c); V.raw = false; } return V.col[i]; }
  function look() { // called with every frame
    if (!state.wood) Forest.begin(world, state); if (!world.eco || world.eco.state !== state) Forest.lay(world, state);
    const M = world.size * world.size, now = performance.now();
    if (V.world !== world || V.state !== state) {
      V.world = world; V.state = state; before = laid = null; for (const k of ['land', 'k1', 'k2', 'c1', 'c2', 'r1', 'r2']) V[k] = new Uint8Array(M); V.sig = new Int32Array(M); V.col = new Uint32Array(M); holds.clear();
      year = state.year; burn(); take(-1); woodAt = now; at = now; ver++; return;
    }
    if (year === state.year || now - at < TICK) return; for (const t of holds.values()) if (now - t < 1200) return; // someone is painting
    if (cam.scale < TOWN_ZOOM) before = null; else if (!before) { before = { V: { ...V }, year, loss, land: laid || landNow() }; for (const k in V) if (ArrayBuffer.isView(V[k])) before.V[k] = V[k].slice(); }
    year = state.year; at = now; ver++; burn(); if (now - woodAt > WOOD) { woodAt = now; take(turn = (turn + 1) & 3); }
  }
  // While the ground of the town view is painted anew (many seconds on a phone) the screen still shows the moment before. Chunks that come into view then are
  // painted as of that moment too (`past`), and change together with the others. Painted as of now they would stand next to old ones, and every tree and
  // house on the edge would be cut in half
  let before = null, back = false, laid = null; // laid: the roads and houses of the last pictures that were up to date
  function past(fn) { if (!before || back) return fn(); const keep = { ...V }, y = year, l = loss; Object.assign(V, before.V); year = before.year; loss = before.loss; back = true; try { return fn(); } finally { Object.assign(V, keep); year = y; loss = l; back = false; } }
  function burn() { const old = loss, cols = colours(); loss = new Map(); for (const i of state.loss.keys()) loss.set(i, Math.ceil(burntShare(i) * 16) / 16); if (cols && V.col) for (const l of [old, loss]) for (const i of l.keys()) V.col[i] = cols[i]; }
  const burnt = (i) => loss.get(i) || 0;
  const landAt = (i) => (look0(), V.land[i]), look0 = () => { if (V.world !== world || V.state !== state) look(); };
  function cover(x, y) { // 0..1: how many trees a tile carries, less where it burnt
    const N = world.size; if (x < 0 || y < 0 || x >= N || y >= N) return 0; const i = y * N + x, c = (V.c1[i] + V.c2[i]) * 16; if (!c || V.land[i] > T.FOREST) return 0;
    if (V.land[i] !== T.FOREST) return 0.15 * Math.min(1, c / 32); return (c < 32 ? 0.18 : Math.min(1, (0.55 + c / 64) / 3.2)) * (1 - burnt(i)); // a thin wood still has a tree here and there
  }
  // The trees of a tile for one who sees no single one: [kind and age, share of them, ...]
  function stand(i) { const c = V.c1[i] + V.c2[i]; if (!c) return null; const name = (k, r) => { const a = ((r + 0.5) / 20) ** 2; return Forest.NAMES[k - 1] + (a < 0.03 ? 0 : a < 0.09 ? 1 : a < 0.22 ? 2 : a < 0.5 ? 3 : a < 0.8 ? 4 : 5); }; return [V.c1[i] ? name(V.k1[i], V.r1[i]) : null, V.c1[i] / c, V.c2[i] ? name(V.k2[i], V.r2[i]) : null, V.c2[i] / c]; }
  // The tree on a spot at (u, v) between the middles of four tiles (cx, cy the first): of one of them, the nearer the likelier. p, q, k, a: the spot's own luck
  function tree(cx, cy, u, v, p, q, k, a) {
    const N = world.size; let X = cx + (p < u ? 1 : 0), Y = cy + (q < v ? 1 : 0), i = Y * N + X, ok = X >= 0 && Y >= 0 && X < N && Y < N && V.c1[i] + V.c2[i] > 0;
    for (let n = 0; n < 4 && !ok; n++) { X = cx + (n & 1); Y = cy + (n >> 1); i = Y * N + X; ok = X >= 0 && Y >= 0 && X < N && Y < N && V.c1[i] + V.c2[i] > 0; } if (!ok) return null;
    const first = k * (V.c1[i] + V.c2[i]) < V.c1[i], kind = (first ? V.k1 : V.k2)[i], rel = (((first ? V.r1 : V.r2)[i] + 0.5) / 20) ** 2 * (0.78 + a * 0.44); // every tree has its own age and its own strength
    if (rel > 1.16) return k * 97 % 1 < 0.5 ? 'log' : 'stump'; if (rel > 1) return /pine|spruce/.test(Forest.NAMES[kind - 1]) ? 'snag' : 'dead';
    return Forest.NAMES[kind - 1] + (rel < 0.03 ? 0 : rel < 0.09 ? 1 : rel < 0.22 ? 2 : rel < 0.5 ? 3 : rel < 0.8 ? 4 : 5);
  }
  return { look, colour, landAt, cover, stand, tree, burnt, sig: (i) => V.sig[i] ^ Math.imul(burnt(i) * 16, 7919) ^ Math.imul(V.col[i], 1540483477), hold: (who) => holds.set(who, performance.now()), free: (who) => holds.delete(who), get year() { look0(); return year; }, get ver() { return ver; }, get age() { return performance.now() - at; }, past, leave: () => { before = laid = null; }, forget: () => { before = null; if (!laid || laid.year !== state.year) laid = landNow(); }, get then() { return back ? before.land : null; }, get back() { return back; }, get split() { return !!before; } };
})();
