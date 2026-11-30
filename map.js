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

// Returns { size, seed, tiles } where tiles[y][x] is a terrain id
function generateMap(size, seed) {
  const heightNoise = makeNoise(seed);
  const moistNoise = makeNoise(seed + 1000);
  const tempNoise = makeNoise(seed + 2000);
  const tiles = [];
  const height = new Float32Array(size * size);
  const dens = new Uint8Array(size * size); // forest density 0-255
  const k = 128 / size; // keeps continent shapes the same at any map size

  for (let y = 0; y < size; y++) {
    const row = [];
    for (let x = 0; x < size; x++) {
      // Height: noise minus distance from center, so land forms in the middle
      const dx = x / size * 2 - 1, dy = y / size * 2 - 1;
      const edge = Math.sqrt(dx * dx + dy * dy);
      const h = clamp(fbm(heightNoise, x * 0.04 * k, y * 0.04 * k, 6) * 1.25 - edge * 0.35 + 0.1);

      height[y * size + x] = h;

      // Moisture: plain noise
      const m = fbm(moistNoise, x * 0.05 * k, y * 0.05 * k, 4);

      // Temperature: warm near the middle rows, cold at top/bottom and on high ground
      const lat = 1 - Math.abs(dy);
      const t = clamp(lat * 0.75 + fbm(tempNoise, x * 0.05 * k, y * 0.05 * k, 3) * 0.3 - Math.max(0, h - 0.6) * 0.8);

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
  const river = makeRivers(tiles, height, size, rand);
  const res = makeResources(tiles, size, rand);
  const water = labelWater(tiles, size);
  return { size, seed, tiles, height, river, res, dens, waterComp: water.comp, waterSize: water.sizes };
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
      if (opts) res[y * size + x] = pick(opts);
    }
  return res;
}

// Rivers: start on high ground, flow downhill until they reach water
function makeRivers(tiles, height, size, rand) {
  const river = new Uint8Array(size * size);
  const wet = (x, y) => tiles[y][x] === T.DEEP || tiles[y][x] === T.SHALLOW;
  for (let n = 0, tries = 0; n < size / 5 && tries < 3000; tries++) {
    let x = Math.floor(rand() * size), y = Math.floor(rand() * size);
    if (height[y * size + x] < 0.62 || wet(x, y)) continue;
    n++;
    for (let step = 0; step < 400; step++) {
      if (wet(x, y)) break;
      river[y * size + x] = 1;
      let bx = -1, by = -1, bh = height[y * size + x];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((dx || dy) && nx >= 0 && ny >= 0 && nx < size && ny < size &&
              !river[ny * size + nx] && height[ny * size + nx] < bh) {
            bh = height[ny * size + nx]; bx = nx; by = ny;
          }
        }
      if (bx < 0) break;
      x = bx; y = by;
    }
  }
  return river;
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
