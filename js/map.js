// Terrain ids
const T = { DEEP: 0, SHALLOW: 1, BEACH: 2, PLAIN: 3, FOREST: 4, DESERT: 5, MOUNTAIN: 6, SNOW: 7 };

// Seeded random number generator: same seed -> same numbers
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Value noise: random values on a coarse grid, smoothly blended in between
function makeNoise(seed) {
  const rand = mulberry32(seed);
  const SIZE = 256;
  const grid = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const at = (x, y) => grid[((y & 255) * SIZE) + (x & 255)];
  const smooth = (t) => t * t * (3 - 2 * t);

  return function (x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = smooth(x - x0), ty = smooth(y - y0);
    const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const bot = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return top * (1 - ty) + bot * ty;
  };
}

// Fractal noise: stack several noise layers (octaves) for natural detail
function fbm(noise, x, y, octaves) {
  let value = 0, amp = 0.5, freq = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise(x * freq, y * freq) * amp;
    total += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return value / total;
}

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
// One tick is one month. `state.year` and every number of "years" in the simulation count ticks (they were years once, and so they stand in saves);
// only what the player reads is turned into years of the calendar
const TICKS_A_YEAR = 12, yearNo = (tick) => Math.floor(tick / TICKS_A_YEAR);
// The clock of everything that moves on the map (people, carts, ships, armies, smoke, effects), in ms: it stands still while the game is paused and
// runs faster at a higher game speed, less than in proportion (8x: 3.5 times), or one would only see flashes. Whatever measures how long the
// computer works, and the pictures that are painted behind the scenes, go by performance.now()
const playRate = () => (typeof speed !== 'number' ? 1 : paused ? 0 : clamp(Math.pow(speed, 0.6), 0.5, 3.5));
let playAt = 0, playSeen = 0;
function playNow() { const t = performance.now(); if (playSeen) playAt += (t - playSeen) * playRate(); else playAt = t; playSeen = t; return playAt; }

// Returns { size, seed, tiles } where tiles[y][x] is a terrain id
function generateMap(size, seed, sketch = null) { // sketch: a map drawn by the player (sketch.js), or null
  const heightNoise = makeNoise(seed);
  const moistNoise = makeNoise(seed + 1000);
  const tempNoise = makeNoise(seed + 2000);
  const tiles = [];
  const height = new Float32Array(size * size);
  const dens = new Uint8Array(size * size); // forest density 0-255
  const moist = new Float32Array(size * size), temp = new Float32Array(size * size); // (forest.js: woods and deserts move with the climate)
  const firs = sketch && new Float32Array(size * size); // how wooded the snow was drawn (-1 to 1, only a picture: TownGround.taiga)
  const bend = sketch && sketchFields(sketch, size, heightNoise);
  const k = 128 / size; // keeps continent shapes the same at any map size

  for (let y = 0; y < size; y++) {
    const row = [];
    for (let x = 0; x < size; x++) {
      // Height: noise minus distance from center, so land forms in the middle
      const dx = x / size * 2 - 1, dy = y / size * 2 - 1;
      const edge = Math.sqrt(dx * dx + dy * dy);
      const h0 = fbm(heightNoise, x * 0.04 * k, y * 0.04 * k, 6);
      let h = clamp(h0 * 1.25 - edge * 0.35 + 0.1);

      // Moisture: plain noise
      let m = fbm(moistNoise, x * 0.05 * k, y * 0.05 * k, 4);

      // Temperature: warm near the middle rows, cold at top/bottom and on high ground
      const lat = 1 - Math.abs(dy);
      const t0 = lat * 0.75 + fbm(tempNoise, x * 0.05 * k, y * 0.05 * k, 3) * 0.3;
      let t = clamp(t0 - Math.max(0, h - 0.6) * 0.8);
      if (bend) [h, m, t, firs[y * size + x]] = bend(x, y, h0, m, t0);

      height[y * size + x] = h; moist[y * size + x] = m; temp[y * size + x] = t;
      let terrain;
      if (h < 0.36) terrain = T.DEEP;
      else if (h < 0.43) terrain = T.SHALLOW;
      else if (h < 0.46) terrain = T.BEACH;
      else if (t < 0.28) terrain = T.SNOW;
      else if (h > 0.72) terrain = T.MOUNTAIN;
      else if (m < 0.42 && t > 0.55) terrain = T.DESERT;
      else if (m > 0.52) terrain = T.FOREST;
      else terrain = T.PLAIN;

      if (terrain === T.FOREST) dens[y * size + x] = Math.round(clamp((m - 0.52) / 0.15) * 255);
      row.push(terrain);
    }
    tiles.push(row);
  }
  const rand = mulberry32(seed + 3000);
  const { river, down: riverDown, acc: riverFlow } = makeRivers(tiles, height, size, rand);
  const riverList = [];
  for (let i = 0; i < size * size; i++) if (river[i]) riverList.push(i);
  const res = makeResources(tiles, size, rand);
  const water = labelWater(tiles, size);
  const rcomp = labelRivers(river, size);
  if (sketch) seed = (seed ^ sketchHash(sketch)) >>> 0; // (names, flags and everything remembered by the seed belong to this very map)
  return { size, seed, drawn: !!sketch, firs, tiles, height, river, riverList, res, dens, moist, temp, waterComp: water.comp, waterSize: water.sizes, riverComp: rcomp.comp, riverSize: rcomp.sizes, riverDown, riverFlow };
}

// Resources (local specialties)
const R = { NONE: 0, FISH: 1, TIMBER: 2, GRAIN: 3, CATTLE: 4, IRON: 5, GOLD: 6, SPICE: 7 };
const RES_NAMES = ['None', 'Fish', 'Timber', 'Grain', 'Cattle', 'Iron', 'Gold', 'Spice'];
const RES_VALUE = [0, 1, 1, 1.2, 1.5, 2, 4, 3];

function makeResources(tiles, size, rand) {
  const res = new Uint8Array(size * size);
  const pick = (opts) => {
    let r = rand();
    for (const [id, p] of opts) { if (r < p) return id; r -= p; }
    return R.NONE;
  };
  const table = {
    [T.BEACH]: [[R.FISH, 0.6]],
    [T.FOREST]: [[R.TIMBER, 0.7]],
    [T.PLAIN]: [[R.GRAIN, 0.55], [R.CATTLE, 0.3]],
    [T.DESERT]: [[R.SPICE, 0.3], [R.GOLD, 0.1]],
    [T.MOUNTAIN]: [[R.IRON, 0.6], [R.GOLD, 0.2]],
    [T.SNOW]: [[R.IRON, 0.2]],
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const opts = table[tiles[y][x]];
      if (opts) {
        let r = pick(opts);
        if (r === R.GOLD && tiles[y][x] === T.DESERT) { // ore lies in the mountains: desert gold only close to them
          let near = false;
          for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) { const t = (tiles[y + dy] || [])[x + dx]; if (t === T.MOUNTAIN || t === T.SNOW) { near = true; break; } }
          if (!near) r = R.NONE;
        }
        res[y * size + x] = r;
      }
    }
  return res;
}

// Rivers: a priority flood from the water fills every dip so each land tile has a way downhill to the sea,
// then we count how much land drains through each tile. Tiles that collect a lot are rivers, so small
// streams merge into bigger rivers that always end at the sea (or a lake).
function makeRivers(tiles, height, size, rand) {
  const N = size * size, river = new Uint8Array(N), down = new Int32Array(N).fill(-1), seen = new Uint8Array(N);
  const wet = (i) => { const t = tiles[(i / size) | 0][i % size]; return t === T.DEEP || t === T.SHALLOW; };
  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const heap = new MinHeap(), order = [];
  for (let i = 0; i < N; i++) if (wet(i)) { seen[i] = 1; heap.push(-1, i); }
  if (!heap.size) for (let q = 0; q < size; q++) for (const i of [q, (size - 1) * size + q, q * size, q * size + size - 1]) if (!seen[i]) { seen[i] = 1; heap.push(height[i], i); } // (a drawn map without any water: its rivers leave over the edge)
  while (heap.size) {
    const key = heap.k[0], i = heap.pop();
    order.push(i);
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of D4) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (seen[j]) continue;
      seen[j] = 1; down[j] = i;
      heap.push(Math.max(height[j] + (rand() - 0.5) * 0.004, key + 1e-6), j); // tiny noise makes rivers wind
    }
  }
  const acc = new Float32Array(N);
  for (let k = order.length - 1; k >= 0; k--) { // upstream tiles come last in the flood order
    const i = order[k];
    if (wet(i)) continue;
    acc[i] += 1 + (height[i] > 0.6 ? 0.5 : 0); // rain; high ground collects a bit more
    if (down[i] >= 0) acc[down[i]] += acc[i];
  }
  const land = [];
  for (let i = 0; i < N; i++) if (!wet(i)) land.push(acc[i]);
  land.sort((a, b) => b - a);
  const thr = Math.max(30, land[Math.floor(land.length * 0.014)] || 30);
  for (let i = 0; i < N; i++) if (!wet(i) && acc[i] >= thr) river[i] = 1;
  return { river, down, acc }; // down/acc: where each tile drains and how much water passes (the drawn river's course and width)
}

// Label each connected body of water (sea or lake) and count its tiles
function labelWater(tiles, size) {
  const comp = new Int32Array(size * size).fill(-1), sizes = [], stack = [];
  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const wet = (x, y) => tiles[y][x] === T.DEEP || tiles[y][x] === T.SHALLOW;
  for (let s0 = 0; s0 < size * size; s0++) {
    if (comp[s0] !== -1 || !wet(s0 % size, (s0 / size) | 0)) continue;
    const id = sizes.length;
    let count = 0;
    comp[s0] = id; stack.push(s0);
    while (stack.length) {
      const i = stack.pop(), x = i % size, y = (i / size) | 0;
      count++;
      for (const [dx, dy] of D4) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (comp[j] === -1 && wet(nx, ny)) { comp[j] = id; stack.push(j); }
      }
    }
    sizes.push(count);
  }
  return { comp, sizes };
}

// Small priority queue (smallest key first)
class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      const a = k[p], b = v[p]; k[p] = k[i]; v[p] = v[i]; k[i] = a; v[i] = b;
      i = p;
    }
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop();
    if (k.length) {
      k[0] = lk; v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        const a = k[m], b = v[m]; k[m] = k[i]; v[m] = v[i]; k[i] = a; v[i] = b;
        i = m;
      }
    }
    return top;
  }
}

// Fast integer hash (used for stable per-tile randomness in drawing and city layout)
function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return (n ^ (n >>> 16)) >>> 0;
}

// Label each connected river (4-neighbour). Cities on the same river can trade by river boat.
function labelRivers(river, size) {
  const comp = new Int32Array(size * size).fill(-1), sizes = [], stack = [];
  for (let s0 = 0; s0 < size * size; s0++) {
    if (!river[s0] || comp[s0] !== -1) continue;
    const id = sizes.length;
    let count = 0;
    comp[s0] = id; stack.push(s0);
    while (stack.length) {
      const i = stack.pop(), x = i % size, y = (i / size) | 0;
      count++;
      for (const j of [x + 1 < size ? i + 1 : -1, x > 0 ? i - 1 : -1, y + 1 < size ? i + size : -1, y > 0 ? i - size : -1])
        if (j >= 0 && river[j] && comp[j] === -1) { comp[j] = id; stack.push(j); }
    }
    sizes.push(count);
  }
  return { comp, sizes };
}
