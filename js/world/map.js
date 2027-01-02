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
// Which way of making maps a world comes from. Only the seed is saved, so a save must be loaded with the way it was made with (`extra.gen`; missing = 1):
// 1 = the oldest: land may reach the edge of the map, moisture is plain noise. 2 = sea all round (falloff), and a climate worked out from winds, rain and warmth
// 3 = the same climate, but continents, gulfs and inner seas instead of one square lump of land (`landPlan`)
const MAP_GEN = 3;
// sketch: a map drawn by the player (sketch.js), or null; edit: what the player changed on the map that seed and sketch give (`changeMap`), or null
function generateMap(size, seed, sketch = null, gen = MAP_GEN, edit = null) {
  if (edit) return changeMap(generateMap(size, seed, sketch, gen), edit, makeNoise(seed));
  const heightNoise = makeNoise(seed), moistNoise = makeNoise(seed + 1000), tempNoise = makeNoise(seed + 2000), M = size * size;
  const tiles = [], height = new Float32Array(M), dens = new Uint8Array(M); // dens: forest density 0-255
  const moist = new Float32Array(M), temp = new Float32Array(M); // (forest.js: woods and deserts move with the climate)
  const firs = sketch || gen > 1 ? new Float32Array(M) : null; // how wooded the snow is (-1 to 1, only a picture: TownGround.taiga)
  const bend = sketch && sketchFields(sketch, size, heightNoise);
  const k = 128 / size; // keeps continent shapes the same at any map size
  const relief = (x, y) => fbm(heightNoise, x * 0.04 * k, y * 0.04 * k, 6);

  const rough = new Float32Array(gen > 1 ? M : 0); let weather = null;
  if (gen > 1) { // the land comes first: winds, rain and warmth follow from it
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const h0 = rough[y * size + x] = relief(x, y); height[y * size + x] = bend ? bend(x, y, h0, 0.5, 0.5)[0] : gen > 2 ? 0 : islandHeight(x, y, size, h0, heightNoise); }
    if (gen > 2 && !bend) planHeights(size, seed, heightNoise, rough, height);
    weather = weatherOf(size, height, moistNoise, tempNoise, k);
  }
  for (let y = 0; y < size; y++) {
    const row = [];
    for (let x = 0; x < size; x++) {
      const i = y * size + x; let h, m, t0, t;
      if (weather) { h = height[i]; m = weather.moist[i]; t0 = weather.temp[i]; firs[i] = clamp((m - 0.5) * 7, -1, 1); }
      else {
        // Height: noise minus distance from center, so land forms in the middle
        const dx = x / size * 2 - 1, dy = y / size * 2 - 1, edge = Math.sqrt(dx * dx + dy * dy); h = clamp(relief(x, y) * 1.25 - edge * 0.35 + 0.1);
        m = fbm(moistNoise, x * 0.05 * k, y * 0.05 * k, 4); // moisture: plain noise
        t0 = (1 - Math.abs(dy)) * 0.75 + fbm(tempNoise, x * 0.05 * k, y * 0.05 * k, 3) * 0.3; // temperature: warm near the middle rows, cold at top/bottom ...
      }
      t = clamp(t0 - Math.max(0, h - 0.6) * 0.8); // ... and on high ground
      if (bend) [h, m, t, firs[i]] = bend(x, y, weather ? rough[i] : relief(x, y), m, t0);

      height[i] = h; moist[i] = m; temp[i] = t; const terrain = biomeOf(h, m, t);
      if (terrain === T.FOREST) dens[i] = Math.round(clamp((m - 0.52) / 0.15) * 255);
      row.push(terrain);
    }
    tiles.push(row);
  }
  const rand = mulberry32(seed + 3000);
  const { river, down: riverDown, acc: riverFlow, wind, least } = makeRivers(tiles, height, size, rand);
  const riverList = [];
  for (let i = 0; i < size * size; i++) if (river[i]) riverList.push(i);
  const res = makeResources(tiles, size, rand);
  const water = labelWater(tiles, size);
  const rcomp = labelRivers(river, size);
  if (sketch) seed = (seed ^ sketchHash(sketch)) >>> 0; // (names, flags and everything remembered by the seed belong to this very map)
  return { size, seed, gen, drawn: !!sketch, firs, tiles, height, river, riverList, res, dens, moist, temp, waterComp: water.comp, waterSize: water.sizes, riverComp: rcomp.comp, riverSize: rcomp.sizes, riverDown, riverFlow, wind, least };
}

// What kind of land a place is: its height, then its warmth and how much water is left for plants (rain less what the heat dries up). forest.js goes on with the same limits
function biomeOf(h, m, t) {
  if (h < 0.36) return T.DEEP; if (h < 0.43) return T.SHALLOW; if (h < 0.46) return T.BEACH;
  if (t < 0.28) return T.SNOW; if (h > 0.72) return T.MOUNTAIN;
  if (m < 0.42 && t > 0.55) return T.DESERT; // hot and dry (cold and dry land is steppe: plain)
  return m > 0.52 ? T.FOREST : T.PLAIN;
}

// Falloff: noise pulled down toward the edge of the map, so that the sea lies all round. The line where it begins is a rounded square that slow noise pushes
// in and out: bays and capes instead of a frame. The last tiles are sea whatever the noise says
const EDGE_SEA = 5; // tiles of open sea at the edge at least
function islandHeight(x, y, size, h0, noise) {
  const k = 128 / size, dx = Math.abs((x + 0.5) / size * 2 - 1), dy = Math.abs((y + 0.5) / size * 2 - 1), d = Math.pow(dx ** 4 + dy ** 4, 0.25) + (fbm(noise, x * 0.035 * k + 400, y * 0.035 * k + 700, 4) - 0.5) * 0.5;
  const u = clamp((d - 0.63) / 0.36), last = clamp((Math.max(dx, dy) - 0.8) / 0.16), fall = u * u * (3 - 2 * u) * 0.48 + last * last * 0.3, rim = Math.min(x, y, size - 1 - x, size - 1 - y), h = 0.6 + (h0 - 0.5) * 1.3 - fall;
  return Math.min(clamp(h > 0.64 ? 0.64 + (h - 0.64) * 0.78 : h), 0.3 + Math.max(0, rim - EDGE_SEA) * 0.03);
}

// Where the land lies (since version 3; before, one square lump filled every map): each world has a plan of its own: two continents, lands round an inner sea, one continent with deep gulfs,
// many lands, or a crescent, with isles beside them. The lands are ovals that lie wholly on the map (x, y from -1 to 1; seas are cut out of them), slow noise bends them until no oval is left.
// D = how deep inside the land a tile lies (below 0: in the sea), E = how far the edge of the map, which is always sea, pulls it down, share = how much land there is to be
function landPlan(size, seed, noise) {
  const rnd = mulberry32(seed + 7000), pick = rnd(), lands = [], seas = [], turn = rnd() * Math.PI * 2, M = size * size, D = new Float32Array(M), E = new Float32Array(M), k = 128 / size;
  const put = (list, x, y, r, flat, g) => { const room = 0.88 - r * 0.85; if (list === lands) { x = clamp(x, -room, room); y = clamp(y, -room, room); } list.push([x, y, r, r * flat, Math.cos(g), Math.sin(g)]); };
  const land = (a, far, r, flat = 0.5 + rnd() * 0.4, g = rnd() * Math.PI) => put(lands, Math.cos(a) * far, Math.sin(a) * far, r, flat, g), sea = (a, far, r, flat = 0.3 + rnd() * 0.3, g = a + rnd() * 0.8 - 0.4) => put(seas, Math.cos(a) * far, Math.sin(a) * far, r, flat, g);
  const isles = (n) => { for (let q = 0; q < n; q++) land(rnd() * Math.PI * 2, 0.7 + rnd() * 0.3, 0.1 + rnd() * 0.11); };
  if (pick < 0.24) { land(turn, 0.5, 0.5 + rnd() * 0.08); land(turn + Math.PI + rnd() - 0.5, 0.55, 0.36 + rnd() * 0.1); isles(4); } // two continents
  else if (pick < 0.44) { const n = 4 + Math.floor(rnd() * 2); for (let q = 0; q < n; q++) land(turn + (q + rnd() * 0.5) / n * Math.PI * 2, 0.5 + rnd() * 0.2, 0.28 + rnd() * 0.12); put(seas, rnd() * 0.3 - 0.15, rnd() * 0.3 - 0.15, 0.42, 0.6 + rnd() * 0.2, turn); isles(2); } // lands round an inner sea
  else if (pick < 0.62) { land(turn, 0.15, 0.72, 0.6 + rnd() * 0.15); land(turn + 1.3 + rnd() * 0.6, 0.5, 0.36); const n = 2 + Math.floor(rnd() * 2); for (let q = 0; q < n; q++) sea(turn + (q + rnd() * 0.6) / n * Math.PI * 2, 0.62, 0.46); isles(4); } // one continent with deep gulfs
  else if (pick < 0.82) { for (let q = 0; q < 7; q++) land(turn + q * 2.4 + rnd() * 0.7, Math.sqrt((q + 0.5) / 7) * 0.75, 0.2 + rnd() * 0.16); isles(3); } // many lands
  else { for (let q = 0; q < 5; q++) land(turn + (q - 2) * 0.72, 0.6, 0.3 + rnd() * 0.08, 0.8); land(turn + Math.PI, 0.3 + rnd() * 0.3, 0.2 + rnd() * 0.08); isles(3); } // a crescent and what lies in its bay
  const oval = (q, x, y) => { const dx = x - q[0], dy = y - q[1], u = (dx * q[4] + dy * q[5]) / q[2], v = (dy * q[4] - dx * q[5]) / q[3]; return (1 - Math.sqrt(u * u + v * v)) * Math.sqrt(q[2] * q[3]); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const w = (ox, oy) => (fbm(noise, x * 0.03 * k + ox, y * 0.03 * k + oy, 5) - 0.5), X = (x + 0.5) / size * 2 - 1 + w(400, 700) * 0.7, Y = (y + 0.5) / size * 2 - 1 + w(900, 300) * 0.7;
    let p = -2; for (const q of lands) { const v = oval(q, X, Y), h = clamp(0.5 + (v - p) / 0.16); p = p + (v - p) * h + 0.08 * h * (1 - h); } // (lands that touch grow together softly)
    for (const q of seas) { const v = oval(q, X, Y); if (v > -0.08) p -= (v + 0.08) * 1.6; } const e = clamp((Math.max(Math.abs((x + 0.5) / size * 2 - 1), Math.abs((y + 0.5) / size * 2 - 1)) + (fbm(noise, x * 0.06 * k + 150, y * 0.06 * k + 850, 4) - 0.5) * 0.55 - 0.72) / 0.24); D[y * size + x] = p; E[y * size + x] = e * e * 0.6;
  }
  return { D, E, share: 0.33 + rnd() * 0.12 };
}
// The height of every tile: the fine noise of the seed, lowered toward the sea of the plan, which is raised or lowered until the share of land is right
function planHeights(size, seed, noise, rough, out) {
  const M = size * size, { D, E, share } = landPlan(size, seed, noise);
  const at = (i, lift) => { const x = i % size, y = (i / size) | 0, u = clamp(0.5 - (D[i] + lift) * 3), rim = Math.min(x, y, size - 1 - x, size - 1 - y);
    const h = 0.6 + (rough[i] - 0.5) * 1.3 - u * u * (3 - 2 * u) * 0.58 - E[i]; return Math.min(clamp(h > 0.64 ? 0.64 + (h - 0.64) * 0.78 : h), 0.3 + Math.max(0, rim - EDGE_SEA) * 0.03); };
  let lo = -0.3, hi = 0.3; for (let q = 0; q < 12; q++) { const mid = (lo + hi) / 2; let n = 0; for (let i = 0; i < M; i += 7) if (at(i, mid) >= 0.43) n++; if (n * 7 / M < share) lo = mid; else hi = mid; }
  for (let i = 0; i < M; i++) out[i] = at(i, hi);
}

// The climate of a map: `temp` (0 cold - 1 hot, without the cold of high ground) and `moist` (what plants have: the rain less what the heat dries up)
function weatherOf(size, height, moistNoise, tempNoise, k) {
  const N = size, M = N * N, SEA = 0.43, temp = new Float32Array(M), moist = new Float32Array(M), clouds = [new Float32Array(M), new Float32Array(M)];
  const soften = (a, r) => { // box blur in both directions
    for (const [step, line] of [[1, N], [N, 1]]) { const out = new Float32Array(N); for (let l = 0; l < N; l++) { const o = l * line; let sum = 0; for (let j = -r; j <= r; j++) sum += a[o + clamp(j, 0, N - 1) * step]; for (let i = 0; i < N; i++) { out[i] = sum / (2 * r + 1); sum += a[o + Math.min(N - 1, i + r + 1) * step] - a[o + Math.max(0, i - r) * step]; } for (let i = 0; i < N; i++) a[o + i * step] = out[i]; } }
    return a;
  };
  const inland = soften(soften(Float32Array.from(height, h => (h >= SEA ? 1 : 0)), 9), 9), slope = soften(Float32Array.from(height), 2); // (how far a place is from the influence of the sea)
  // Temperature map: hot along an equator that winds a little, cold toward the top and the bottom; the sea keeps its coasts mild, the heart of a continent has the extremes
  const far = new Float32Array(M); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) far[y * N + x] = Math.abs((y + 0.5) / N * 2 - 1 + (fbm(tempNoise, x * 0.02 * k + 50, y * 0.02 * k + 90, 2) - 0.5) * 0.45); // (latitude: 0 at the equator, about 1 at the poles)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, t = 0.85 - 0.86 * Math.pow(far[i], 1.45) + (fbm(tempNoise, x * 0.05 * k, y * 0.05 * k, 3) - 0.5) * 0.42;
    temp[i] = clamp(0.5 + (t - 0.5) * (0.86 + 0.22 * inland[i]));
  }
  // Moisture map: the wind takes up water over the sea, the warmer the more, and drops it over the land, most of it where it has to climb. So coasts to windward
  // are green, and behind the mountains and deep inland it is dry. Two winds cross the map; which of them a place has depends on its latitude
  for (const [w, dir] of [[0, 1], [1, -1]]) {
    let air = new Float32Array(N).fill(0.6), next = new Float32Array(N);
    for (let q = 0; q < N; q++) {
      const x = dir > 0 ? q : N - 1 - q, was = Math.max(0, Math.min(N - 1, x - dir));
      for (let y = 0; y < N; y++) {
        const i = y * N + x; let a = air[y] * 0.7 + (air[Math.max(0, y - 1)] + air[Math.min(N - 1, y + 1)]) * 0.15;
        if (height[i] < SEA) { a += (0.35 + temp[i] * 0.9 - a) * 0.09; clouds[w][i] = a * 0.03; }
        else { const up = Math.max(0, slope[i] - slope[y * N + was]), rain = a * Math.min(0.5, 0.016 + up * 7 + Math.max(0, slope[i] - 0.66) * 0.35); a += -rain + 0.0022; clouds[w][i] = rain; } // (woods and wet ground give a little back)
        next[y] = a;
      } [air, next] = [next, air];
    }
    soften(soften(clouds[w], 4), 4);
  }
  const land = []; let sum = 0, sq = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, lat = far[i], west = clamp((lat - 0.3) / 0.16) * clamp((0.92 - lat) / 0.16), rain = clouds[0][i] * west + clouds[1][i] * (1 - west); // trade winds from the east by the equator, west winds in the temperate belt
    const belt = 0.35 * Math.exp(-((lat / 0.16) ** 2)) - 0.5 * Math.exp(-(((lat - 0.36) / 0.15) ** 2)); // rain falls all year at the equator, and the air is dry beside it
    moist[i] = Math.log2(0.006 + rain) * 0.75 + belt + (fbm(moistNoise, x * 0.05 * k, y * 0.05 * k, 4) - 0.5) * 7 - Math.max(0, temp[i] - 0.45) * 1.6;
    if (height[i] >= 0.46) { land.push(i); sum += moist[i]; sq += moist[i] ** 2; }
  }
  // to the scale on which the limits of `biomeOf` and forest.js lie, the same for every map: each has its deserts, plains and woods
  const n = Math.max(1, land.length), mid = sum / n, dev = Math.sqrt(Math.max(1e-6, sq / n - mid * mid)); for (let i = 0; i < M; i++) moist[i] = clamp(0.505 + (moist[i] - mid) / dev * 0.115);
  return { temp, moist };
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
function makeRivers(tiles, height, size, rand, was = null) { // was: the world before the player changed it: rivers far from the changes stay as they are
  const N = size * size, river = new Uint8Array(N), down = new Int32Array(N).fill(-1), seen = new Uint8Array(N), wind = new Float64Array(N);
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
      wind[j] = was ? was.wind[j] || ((hash(j) & 1023) / 1023 - 0.5) * 0.004 : (rand() - 0.5) * 0.004; heap.push(Math.max(height[j] + wind[j], key + 1e-6), j); // tiny noise makes rivers wind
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
  const thr = was ? was.least : Math.max(30, land[Math.floor(land.length * 0.014)] || 30);
  for (let i = 0; i < N; i++) if (!wet(i) && acc[i] >= thr) river[i] = 1;
  return { river, down, acc, wind, least: thr }; // down/acc: where each tile drains and how much water passes (the drawn river's course and width)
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
  push(key, val) { // (what is in the way moves down, the new one goes into the gap at the end)
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1, kp = k[p];
      if (kp <= key) break;
      k[i] = kp; v[i] = v[p];
      i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop(), n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        if (l >= n) break;
        let m = i, km = lk;
        if (k[l] < km) { m = l; km = k[l]; }
        if (r < n && k[r] < km) { m = r; km = k[r]; }
        if (m === i) break;
        k[i] = km; v[i] = v[m];
        i = m;
      }
      k[i] = lk; v[i] = lv;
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
