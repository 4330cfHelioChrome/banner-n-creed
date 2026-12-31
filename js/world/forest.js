// forest.js: the life of the woods, and deserts that spread and turn green again.
// Every tile of land that can carry trees holds two generations of a wood (state.wood): the grown stand (kind k1, age a1, cover c1) and
// the young trees under or after it (k2, a2, c2). Grown trees throw seeds round them; for each seed `chance` looks at the place where it
// falls (warmth, moisture, light, people, room) and at what its kind needs, and that is how likely it is to live. Old trees die, the
// young ones take their place, or nobody does and the wood becomes a plain. The climate swings slowly from region to region: where it
// gets dry the woods thin out and the desert comes, where it gets wetter grass and trees come back.
// `world` is made anew from the seed when a game is loaded, so what has changed on the land is kept in state.wood and laid over it (`lay`).
const Forest = (() => {
  // What the kinds like. temp 0 (snow line) - 1 (desert), wet 0-1: best value and how much they put up with. light: how much sun a seedling needs
  // (1: only gaps and open land; 0: also deep under others). grow: how fast; life: how long they live and how big they get; common: how often a
  // stand of them is met at first; fly: how far the seeds go (tiles). A birch (light, quick, short-lived) takes open ground first and is pushed out by beech and oak.
  const TREES = {
    snowspruce: { temp: 0.0, tt: 0.11, wet: 0.5, wt: 0.9, light: 0.2, grow: 0.35, life: 0.8, common: 1.4, fly: 4 },
    spruce: { temp: 0.24, tt: 0.19, wet: 0.5, wt: 0.5, light: 0.15, grow: 0.5, life: 0.9, common: 1.2, fly: 4 },
    pine: { temp: 0.42, tt: 0.22, wet: 0.12, wt: 0.3, light: 0.35, grow: 0.7, life: 0.8, common: 1.35, fly: 5 },
    birch: { temp: 0.36, tt: 0.24, wet: 0.5, wt: 0.5, light: 0.8, grow: 1, life: 0.35, common: 0.95, fly: 8 },
    beech: { temp: 0.56, tt: 0.17, wet: 0.5, wt: 0.25, light: 0, grow: 0.3, life: 1, common: 1.2, fly: 2 },
    oak: { temp: 0.66, tt: 0.2, wet: 0.38, wt: 0.32, light: 0.5, grow: 0.25, life: 1, common: 1.1, fly: 3 },
    maple: { temp: 0.5, tt: 0.12, wet: 0.62, wt: 0.2, light: 0.4, grow: 0.5, life: 0.6, common: 0.62, fly: 5 },
    gold: { temp: 0.38, tt: 0.13, wet: 0.6, wt: 0.25, light: 0.9, grow: 0.9, life: 0.35, common: 0.5, fly: 7 },
    willow: { temp: 0.6, tt: 0.26, wet: 1, wt: 0.16, light: 0.8, grow: 0.8, life: 0.6, common: 1.2, fly: 7 },
    dry: { temp: 0.93, tt: 0.13, wet: 0.2, wt: 0.4, light: 0.8, grow: 0.4, life: 0.6, common: 1.3, fly: 3 },
  }, NAMES = Object.keys(TREES), KIND = NAMES.map(n => TREES[n]), LIFE = KIND.map(t => 160 + t.life * 640); // (years)
  const EVERY = 16;                       // each tile is looked at every so many years
  const DESERT_AT = 0.405, GREEN_AT = 0.435, DRY = 8; // moisture below which a warm plain dries up, above which a desert turns green (the map is made with 0.42); looks it takes
  const ROOM_AT = 0.5, WOOD_ON = 20, WOOD_OFF = 8;   // moisture from which trees find room (the map: 0.52); cover from which a tile is a wood, and below which it is none
  const SWING = 0.042;                    // how far the climate swings to each side
  const SHORE = [0.6, 0.4, 0.15, 0.04, 0, 0]; // how much wetter it is by the water
  const bell = (v, best, width) => { const q = (v - best) / width; return Math.exp(-q * q); };

  // What never changes about the land of this world
  function base(world) {
    if (world.eco) return world.eco;
    const N = world.size, M = N * N, warm = new Float32Array(M), near = new Uint8Array(M).fill(5), land0 = new Uint8Array(M); let ring = [];
    for (let i = 0; i < M; i++) { land0[i] = world.tiles[(i / N) | 0][i % N]; warm[i] = clamp((world.temp[i] - 0.28) / 0.58); if (land0[i] <= T.SHALLOW || world.river[i]) { near[i] = 0; ring.push(i); } }
    for (let r = 1; r < 4; r++) { const next = []; for (const i of ring) for (const j of [i % N ? i - 1 : -1, i % N < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < M && near[j] > r) { near[j] = r; next.push(j); } ring = next; }
    return world.eco = { warm, near, land0, res0: world.res.slice(), dens0: world.dens.slice(), use: new Uint8Array(M), useAt: -1, state: null, ver: 0, types: 0 }; // ver, types: count the changes, for the pictures
  }
  const wetOf = (e, m, i) => clamp((m - 0.49) / 0.24 + SHORE[e.near[i]]);
  // The climate: two slow waves that cross the map (0 at the start of the world, which is as the map was made)
  function climate(world, year, x, y) {
    const s = (world.seed % 1000) * 0.37, u = year / 2600 + x * 0.0061 + y * 0.0023 + s, v = year / 5900 - x * 0.0019 + y * 0.0052 + s * 1.7;
    return SWING * GOD.swing * (Math.sin(u * 6.2832) * 0.6 + Math.sin(v * 6.2832) * 0.55) * Math.min(1, year / 1200);
  }
  // How likely a seed of this kind is to live at a place: its warmth, its moisture, enough light, room for a tree, nobody who ploughs or grazes there
  function chance(q, warm, wet, light, room, use) {
    const t = KIND[q]; return Math.min(1, 1.25 * Math.sqrt(bell(warm, t.temp, t.tt) * bell(wet, t.wet, t.wt))) * (1 - t.light * (1 - light) * 0.95) * clamp(room / 110) * (1 - use);
  }

  // The woods as they stand when the world begins: kinds in groups by warmth, moisture and slow noise, of all ages
  function begin(world, state) {
    const e = base(world), N = world.size, M = N * N, grove = makeNoise((world.seed | 0) + 5000), w = state.wood = { k1: new Uint8Array(M), a1: new Uint16Array(M), c1: new Uint8Array(M), k2: new Uint8Array(M), a2: new Uint16Array(M), c2: new Uint8Array(M), dry: new Uint8Array(M), land: e.land0.slice(), sum: new Float32Array(128) };
    for (let i = 0; i < M; i++) {
      const t = e.land0[i], x = i % N, y = (i / N) | 0; if (t === T.DESERT) w.dry[i] = DRY; if (t !== T.FOREST) continue;
      const warm = e.warm[i], wet = wetOf(e, world.moist[i], i); let one = 0, two = 0, v1 = -1, v2 = -1;
      for (let q = 0; q < KIND.length; q++) { const k = KIND[q], v = k.common * bell(warm, k.temp, k.tt) * bell(wet, k.wet, k.wt) * Math.exp((grove(x * 0.16 + q * 37.3, y * 0.16 + q * 71.9) * 0.55 + grove(x * 0.45 + q * 17.7, y * 0.45 + q * 53.1) * 0.45 - 0.5) * 5.5); if (v > v1) { two = one; v2 = v1; one = q; v1 = v; } else if (v > v2) { two = q; v2 = v; } }
      const c = Math.max(24, world.dens[i]), part = clamp(v2 / v1) * 0.45, h = hash(i * 7 + 3) / 4294967296, old = grove(x * 0.21 + 90, y * 0.21 + 40);
      w.k1[i] = one + 1; w.k2[i] = two + 1; w.c2[i] = c * part | 0; w.c1[i] = c - w.c2[i]; w.a1[i] = LIFE[one] * clamp(old * 1.15 - 0.1 + (h - 0.5) * 0.25, 0.08, 0.98) | 0; w.a2[i] = LIFE[two] * clamp(0.1 + h * 0.4) | 0;
    }
    lay(world, state);
  }
  // Lay the land of this state over a world as it was made from its seed
  function lay(world, state) {
    const e = base(world), N = world.size, w = state.wood; if (!w) { begin(world, state); return; } e.state = state; world.growP = null; e.useAt = -1;
    for (let i = 0; i < N * N; i++) { world.tiles[(i / N) | 0][i % N] = w.land[i]; world.res[i] = goods(e, i, w.land[i]); world.dens[i] = w.land[i] === T.FOREST ? Math.min(255, w.c1[i] + w.c2[i]) : 0; } e.ver++; e.types++;
  }
  // What a tile yields after it changed (as it was at first when it is again what it was)
  function goods(e, i, t) { if (t === e.land0[i]) return e.res0[i]; const h = (hash(i * 13 + t) >>> 8) % 100; return t === T.FOREST ? (h < 70 ? R.TIMBER : R.NONE) : t === T.PLAIN ? (h < 55 ? R.GRAIN : h < 85 ? R.CATTLE : R.NONE) : t === T.DESERT ? (h < 25 ? R.SPICE : R.NONE) : e.res0[i]; }
  function turn(world, state, i, t) {
    const e = world.eco, N = world.size, w = state.wood, was = w.land[i], x = i % N, y = (i / N) | 0, k = (y >> 5) * 8 + (x >> 5), s = w.sum; if (was === t) return;
    w.land[i] = t; world.tiles[y][x] = t; world.res[i] = goods(e, i, t); if (world.growP) world.growP[i] = GROWTH[t] * (world.river[i] ? 1.5 : 1) * (N / 128);
    if (was === T.FOREST) { state.loss.delete(i); state.fires.delete(i); } e.ver++; e.types++;
    if (k < 64) { s[k] += (t === T.DESERT) - (was === T.DESERT); s[64 + k] += (t === T.FOREST) - (was === T.FOREST); }
  }

  // How much people keep the land open (0-255): fields and pasture round towns and villages, most of it near the houses
  function landUse(world, state) {
    const e = world.eco, N = world.size, u = e.use; e.useAt = state.year; u.fill(0);
    const spread = (cx, cy, r, top) => { for (let y = Math.max(0, cy - r); y <= Math.min(N - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(N - 1, cx + r); x++) { const d = Math.hypot(x - cx, y - cy) / r; if (d < 1) { const v = top * Math.min(1, (1 - d) * 2); if (v > u[y * N + x]) u[y * N + x] = v; } } };
    for (const c of state.cities) { if (!c.fort) spread(c.x, c.y, Math.min(16, 6 + Math.round(Math.sqrt(c.size) * 1.1)), 235); for (const i of c.footprint) u[i] = Math.max(u[i], 240); for (let k = 0; k < c.size && k < c.footprint.length; k++) u[c.footprint[k]] = 255; }
    for (const v of state.villages || []) { spread(v.x, v.y, 5, WOODLAND.has(v.kind) ? 90 : 225); for (const i of v.ground || []) u[i] = 255; }
    if (state.castleZone) for (const i of state.castleZone.keys()) u[i] = 255; for (const i of state.roadTiles.keys()) u[i] = Math.max(u[i], 200);
  }

  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function around(world, w, x, y, t) { let n = 0; const N = world.size; for (const [a, b] of NB) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < N && Y < N && w.land[Y * N + X] === t) n++; } return n; }
  const warmAt = (e, i) => clamp(e.warm[i] + GOD.warm * 0.4); // (GOD: what the player has changed in god mode)
  const moisture = (world, state, i, x, y) => world.moist[i] + GOD.rain * 0.12 + climate(world, state.year, x, y) + 0.01 * Math.min(1, (state.wood.c1[i] + state.wood.c2[i]) / 160) - 0.006 * world.eco.use[i] / 255; // trees keep the rain, pasture dries the ground out
  const roomFor = (m) => clamp((m - ROOM_AT) / 0.15) * 255;

  function* step(world, state) { // yield: three pieces, so that no frame waits for all of it
    const e = base(world); if (e.state !== state) lay(world, state); const w = state.wood, N = world.size, M = N * N, rnd = Math.random; if (e.useAt < 0 || state.year - e.useAt >= 48) landUse(world, state);
    let part = M / 3; for (let i = (state.year * 7) % EVERY; i < M; i += EVERY) { if (i > part) { part += M / 3; yield; } // (7 and 16 have no common divisor: every tile gets its turn)
      const t = w.land[i]; if (t !== T.PLAIN && t !== T.FOREST && t !== T.DESERT) continue;
      const x = i % N, y = (i / N) | 0, m = moisture(world, state, i, x, y);
      // the desert comes and goes, from its edge or in the middle of a long drought
      if (t === T.DESERT) { if (m > GREEN_AT && (m > GREEN_AT + 0.03 || around(world, w, x, y, T.PLAIN) + around(world, w, x, y, T.FOREST) > 0)) { e.ver++; if (--w.dry[i] <= 0) { w.dry[i] = 0; turn(world, state, i, T.PLAIN); } } else if (w.dry[i] < DRY && m < GREEN_AT) { w.dry[i]++; e.ver++; } continue; }
      if (world.temp[i] + GOD.warm * 0.25 > 0.55 && m < DESERT_AT && (m < DESERT_AT - 0.03 || around(world, w, x, y, T.DESERT) > 0)) { e.ver++; if (++w.dry[i] >= DRY) { w.dry[i] = DRY; w.c1[i] = w.c2[i] = w.k1[i] = w.k2[i] = 0; turn(world, state, i, T.DESERT); world.dens[i] = 0; continue; } }
      else if (w.dry[i] && m > DESERT_AT) { w.dry[i]--; e.ver++; }
      grow(world, state, i, x, y, m, rnd);
    }
    if (state.year % 64 === 0) news(state, world);
  }
  function grow(world, state, i, x, y, m, rnd) {
    const w = state.wood, e = world.eco, N = world.size, use = e.use[i] / 255, loss = state.loss.get(i) || 0; let c1 = w.c1[i], c2 = w.c2[i];
    if (!c1 && !c2) return; const room = roomFor(m) * (1 - use * 0.35);
    if (loss > 180 && c1 && w.a1[i] > 40) { // burnt down: what comes up first are the quick kinds that like the sun, if any stand near
      let best = w.k1[i] - 1, bv = 0; const wet = wetOf(e, m, i); for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const X = x + a, Y = y + b, k = X >= 0 && Y >= 0 && X < N && Y < N ? w.k1[Y * N + X] : 0; if (!k) continue; const v = chance(k - 1, warmAt(e, i), wet, 1, 200, 0) * KIND[k - 1].grow * (0.5 + rnd()); if (v > bv) { bv = v; best = k - 1; } }
      w.k1[i] = best + 1; w.a1[i] = 0; w.k2[i] = 0; w.c1[i] = c1 = Math.min(255, c1 + c2); w.c2[i] = c2 = 0;
    }
    if (c1) {
      const q = w.k1[i] - 1, rel = (w.a1[i] += EVERY) / LIFE[q];
      if (rel > 0.95) c1 -= 10 + c1 * 0.14 * (rel > 1.2 ? 3 : 1); // the old trees die one after another
      else if (c1 + c2 > room + 8) c1 -= 1 + (c1 + c2 - room) * 0.07; // too dry, or cut for wood
      else if (c1 < room) c1 += Math.min(room - c1, 6 + KIND[q].grow * 10);
      if (rel > 0.14 && rel < 1.15 && c1 > 6) for (let k = 0; k < (rel > 0.35 ? 3 : 2) + (KIND[q].light > 0.7 ? 3 : 0); k++) seed(world, state, x, y, q, rnd);
      if (c1 < 1) c1 = 0;
    }
    if (c2) {
      const q = w.k2[i] - 1, light = 1 - c1 / 255, k = KIND[q]; w.a2[i] += EVERY; const want = room - c1 * 0.75;
      if (c2 < want) c2 += Math.min(want - c2, (5 + k.grow * 12) * (1 - k.light * (1 - light) * 0.8)); else c2 -= 1 + (c2 - want) * 0.1;
      if (w.a2[i] > LIFE[q]) c2 -= 12; if (c2 < 1) c2 = 0;
    }
    if (c2 > c1 && (!c1 || w.a1[i] > LIFE[w.k1[i] - 1] * 0.9 || c2 > c1 * 2)) { const k = w.k1[i], a = w.a1[i]; w.k1[i] = w.k2[i]; w.a1[i] = w.a2[i]; w.k2[i] = c1 ? k : 0; w.a2[i] = c1 ? a : 0; [c1, c2] = [c2, c1]; } // the young ones are the wood now
    c1 = Math.max(0, Math.min(255, Math.round(c1))); c2 = Math.max(0, Math.min(255 - c1, Math.round(c2))); w.c1[i] = c1; w.c2[i] = c2; if (!c1) w.k1[i] = 0; if (!c2) w.k2[i] = 0; settle(world, state, i);
  }
  function settle(world, state, i) { // what the tile is now, by its trees
    const w = state.wood, c = w.c1[i] + w.c2[i], t = w.land[i]; if (t === T.PLAIN && c >= WOOD_ON) turn(world, state, i, T.FOREST); else if (t === T.FOREST && c < WOOD_OFF) turn(world, state, i, T.PLAIN);
    const d = w.land[i] === T.FOREST ? c : 0; if (d >> 5 !== world.dens[i] >> 5) world.eco.ver++; world.dens[i] = d;
  }
  // One seed flies off and falls somewhere near (now and then a bird or a storm carries it far)
  function seed(world, state, x, y, q, rnd) {
    const e = world.eco, w = state.wood, N = world.size, r = rnd() < 0.02 ? 8 + rnd() * 22 : 0.6 + rnd() * rnd() * KIND[q].fly, a = rnd() * 6.2832, X = Math.round(x + Math.cos(a) * r), Y = Math.round(y + Math.sin(a) * r); if (X < 0 || Y < 0 || X >= N || Y >= N) return;
    const j = Y * N + X, t = w.land[j]; if (t !== T.PLAIN && t !== T.FOREST) return; if (w.k2[j] && w.k2[j] !== q + 1 && w.c2[j] > 12) return; // taken by others
    // the dice are thrown first: most seeds have no chance for a reason that is quickly found (ploughed land, deep shade), and the slow waves of the climate need not be worked out for them (the same seeds live as before)
    const c1 = w.c1[j], dice = rnd(), use = e.use[j] / 255; if (dice >= 1 - use) return; const burnt = state.loss.get(j) || 0, light = Math.max(1 - c1 / 255, burnt / 255); if (dice >= (1 - KIND[q].light * (1 - light) * 0.95) * (1 - use)) return;
    const m = moisture(world, state, j, X, Y); if (dice >= chance(q, warmAt(e, j), wetOf(e, m, j), light, roomFor(m) - c1 * 0.5, use) * GOD.woods) return;
    if (w.k2[j] !== q + 1) { w.k2[j] = q + 1; w.a2[j] = 0; w.c2[j] = 0; } w.c2[j] = Math.min(255 - c1, w.c2[j] + 5); settle(world, state, j);
  }

  // Great changes of the land are told: counted per region of 32 x 32 tiles
  function news(state, world) {
    const s = state.wood.sum, N = world.size;
    for (let k = 0; k < 64; k++) for (const o of [0, 64]) {
      const v = s[o + k]; if (Math.abs(v) < (o ? 110 : 70)) continue; s[o + k] = 0; const cx = (k % 8) * 32 + 16, cy = (k >> 3) * 32 + 16; let best = null, bd = 34; if (cx > N || cy > N) continue;
      for (const c of state.cities) { const d = Math.hypot(c.x - cx, c.y - cy); if (!c.fort && d < bd) { bd = d; best = c; } } if (!best) continue;
      logEvent(state, o ? (v > 0 ? `Woods spread over the plains near ${best.name}` : `The woods near ${best.name} give way to open plains`) : v > 0 ? `The desert spreads near ${best.name}` : `The desert near ${best.name} turns green`);
    }
  }
  return { TREES, NAMES, KIND, LIFE, DRY, begin, lay, step, chance, climate };
})();
