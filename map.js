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

  for (let y = 0; y < size; y++) {
    const row = [];
    for (let x = 0; x < size; x++) {
      // Height: noise minus distance from center, so land forms in the middle
      const dx = x / size * 2 - 1, dy = y / size * 2 - 1;
      const edge = Math.sqrt(dx * dx + dy * dy);
      const h = clamp(fbm(heightNoise, x * 0.04, y * 0.04, 5) * 1.25 - edge * 0.35 + 0.1);

      // Moisture: plain noise
      const m = fbm(moistNoise, x * 0.05, y * 0.05, 4);

      // Temperature: warm near the middle rows, cold at top/bottom and on high ground
      const lat = 1 - Math.abs(dy);
      const t = clamp(lat * 0.75 + fbm(tempNoise, x * 0.05, y * 0.05, 3) * 0.3 - Math.max(0, h - 0.6) * 0.8);

      let terrain;
      if (h < 0.36) terrain = T.DEEP;
      else if (h < 0.43) terrain = T.SHALLOW;
      else if (h < 0.46) terrain = T.BEACH;
      else if (t < 0.28) terrain = T.SNOW;
      else if (h > 0.72) terrain = T.MOUNTAIN;
      else if (m < 0.42 && t > 0.55) terrain = T.DESERT;
      else if (m > 0.52) terrain = T.FOREST;
      else terrain = T.PLAIN;

      row.push(terrain);
    }
    tiles.push(row);
  }
  return { size, seed, tiles };
}
