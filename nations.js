const NATION_COUNT = 8;
const RELIGION_COUNT = 4;
const NATION_COLORS = ['#d94f4f', '#4f7fd9', '#e0b43c', '#9b59b6', '#2ecc9a', '#e67e22', '#e84f9c', '#a3c93a'];
const RELIGION_COLORS = ['#f2c94c', '#56ccf2', '#bb6bd9', '#6fcf97'];
const FLAG_ALT = ['#f5f0e1', '#1d1d1d', '#f2c94c', '#2d6a4f'];
const SYL_A = ['Al', 'Bren', 'Cael', 'Dun', 'Esk', 'Val', 'Gar', 'Hol', 'Mor', 'Ther', 'Ast', 'Kor', 'Lun', 'Ber', 'Fen', 'Ys'];
const SYL_B = ['doria', 'mark', 'heim', 'haven', 'ara', 'toria', 'row', 'lin', 'gard', 'mere', 'land', 'vale', 'wick', 'ond'];
const FAITH_A = ['Sun', 'Moon', 'Ash', 'Storm', 'Iron', 'Veil', 'Dawn', 'Thorn'];
const FAITH_B = ['Covenant', 'Creed', 'Order', 'Path', 'Flame', 'Faith'];

const POP = { [T.DEEP]: 0, [T.SHALLOW]: 0, [T.BEACH]: 8, [T.PLAIN]: 12, [T.FOREST]: 6, [T.DESERT]: 3, [T.MOUNTAIN]: 2, [T.SNOW]: 1 };
// Chance per tick to claim a neighboring free tile, by terrain
const GROWTH = { [T.DEEP]: 0, [T.SHALLOW]: 0, [T.BEACH]: 0.08, [T.PLAIN]: 0.10, [T.FOREST]: 0.06, [T.DESERT]: 0.03, [T.MOUNTAIN]: 0.02, [T.SNOW]: 0.02 };

const pickFrom = (rng, a) => a[Math.floor(rng() * a.length)];
function uniqueName(rng, used, a, b, sep) {
  let n;
  do { n = pickFrom(rng, a) + sep + pickFrom(rng, b); } while (used.has(n));
  used.add(n);
  return n;
}

function drawFlag(c, w, h, f) {
  c.fillStyle = f.c1; c.fillRect(0, 0, w, h);
  c.fillStyle = f.c2;
  if (f.p === 0) c.fillRect(0, h / 3, w, h / 3);
  else if (f.p === 1) c.fillRect(w / 3, 0, w / 3, h);
  else if (f.p === 2) { c.fillRect(0, h * 0.4, w, h * 0.2); c.fillRect(w * 0.3, 0, w * 0.2, h); }
  else { c.beginPath(); c.moveTo(0, h); c.lineTo(w, 0); c.lineTo(w, h * 0.4); c.lineTo(w * 0.4, h); c.closePath(); c.fill(); }
  c.strokeStyle = '#000'; c.lineWidth = 1; c.strokeRect(0.5, 0.5, w - 1, h - 1);
}

function drawFaith(c, w, h, color, shape) {
  c.fillStyle = '#1d1d1d'; c.fillRect(0, 0, w, h);
  c.fillStyle = color;
  const cx = w / 2, cy = h / 2, r = h * 0.32;
  if (shape === 3) { c.fillRect(cx - r * 0.3, cy - r, r * 0.6, r * 2); c.fillRect(cx - r, cy - r * 0.3, r * 2, r * 0.6); }
  else {
    c.beginPath();
    if (shape === 0) c.arc(cx, cy, r, 0, 6.283);
    else if (shape === 1) { c.moveTo(cx, cy - r); c.lineTo(cx + r, cy + r); c.lineTo(cx - r, cy + r); }
    else { c.moveTo(cx, cy - r); c.lineTo(cx + r, cy); c.lineTo(cx, cy + r); c.lineTo(cx - r, cy); }
    c.closePath(); c.fill();
  }
  c.strokeStyle = '#000'; c.lineWidth = 1; c.strokeRect(0.5, 0.5, w - 1, h - 1);
}

function makeCanvas(fn, w, h) {
  if (typeof document === 'undefined') return null; // skip when testing without a browser
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  fn(cv.getContext('2d'), w, h);
  return cv;
}

function createNations(world) {
  const size = world.size;
  const rng = mulberry32(world.seed + 5000); // same seed -> same names, flags, capitals
  const owner = new Int8Array(size * size).fill(-1);
  const religion = new Int8Array(size * size).fill(-1);

  const spots = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const t = world.tiles[y][x];
      if (t === T.PLAIN || t === T.FOREST) spots.push({ x, y });
    }

  // Religions
  const usedFaith = new Set();
  const religions = [];
  for (let id = 0; id < RELIGION_COUNT; id++) {
    const r = { id, name: uniqueName(rng, usedFaith, FAITH_A, FAITH_B, ' '), color: RELIGION_COLORS[id], shape: id, tiles: 0 };
    r.canvas = makeCanvas((c, w, h) => drawFaith(c, w, h, r.color, r.shape), 60, 40);
    r.url = r.canvas ? r.canvas.toDataURL() : '';
    religions.push(r);
  }

  // Nations: capitals far apart, relax the distance if the map is crowded
  const usedNames = new Set();
  const nations = [];
  const sc = size / 128;
  let minDist = Math.round(24 * sc);
  while (nations.length < NATION_COUNT && minDist >= Math.round(4 * sc)) {
    for (let tries = 0; tries < 400 && nations.length < NATION_COUNT; tries++) {
      const s = spots[Math.floor(rng() * spots.length)];
      if (!s) break;
      if (!nations.every(n => Math.hypot(n.capital.x - s.x, n.capital.y - s.y) >= minDist)) continue;
      const id = nations.length;
      const flag = { c1: NATION_COLORS[id], c2: pickFrom(rng, FLAG_ALT), p: Math.floor(rng() * 4) };
      const n = {
        id, name: uniqueName(rng, usedNames, SYL_A, SYL_B, ''), color: NATION_COLORS[id], flag,
        religion: id % RELIGION_COUNT, capital: s, gold: 100,
      };
      n.canvas = makeCanvas((c, w, h) => drawFlag(c, w, h, flag), 60, 40);
      n.url = n.canvas ? n.canvas.toDataURL() : '';
      nations.push(n);
      owner[s.y * size + s.x] = id;
      religion[s.y * size + s.x] = n.religion;
    }
    minDist -= Math.round(4 * sc);
  }

  const state = { nations, religions, owner, religion, size, year: 0, usedNames, alliances: new Map(), wars: new Set(), trades: new Set(), log: [], cities: [], ships: [], holy: new Set(), crusade: null, nextCrusade: 80, effects: [], armies: [], vassals: new Map(), seaWars: new Map(), holdUntil: new Map() };
  for (const n of nations) addCity(world, state, n.capital.x, n.capital.y, 3);
  updateStats(world, state);
  return state;
}

// Recount population, resources and map centers; update army, gold, industry
function updateStats(world, state, pay = true) {
  const { size, owner, religion, nations, religions } = state;
  for (const n of nations) { n.tiles = 0; n.cap = 0; n.res = new Array(8).fill(0); n.sx = 0; n.sy = 0; n.rel = new Array(RELIGION_COUNT).fill(0); }
  for (const r of religions) { r.tiles = 0; r.sx = 0; r.sy = 0; }
  for (let i = 0; i < size * size; i++) {
    const id = owner[i];
    if (id < 0) continue;
    const n = nations[id], r = religions[religion[i]];
    const x = i % size, y = (i / size) | 0;
    n.tiles++; n.sx += x; n.sy += y;
    n.cap += POP[world.tiles[y][x]] + (world.river[i] ? 4 : 0); // land capacity
    n.res[world.res[i]]++;
    n.rel[religion[i]]++;
    r.tiles++; r.sx += x; r.sy += y;
  }
  for (const n of nations) {
    if (n.tiles > 0) { // majority faith, with some hysteresis so it does not flicker
      let best = 0;
      for (let r = 1; r < RELIGION_COUNT; r++) if (n.rel[r] > n.rel[best]) best = r;
      if (n.rel[best] > n.rel[n.religion] * 1.2) n.religion = best;
    }
    const k = Math.max(1, n.tiles);
    n.cx = n.sx / k; n.cy = n.sy / k;
    // Population grows toward what the land can feed (logistic), with small random swings.
    // Losing land makes it shrink; war and plague (events.js) hit it directly.
    if (n.pop === undefined) n.pop = n.cap * 0.3;
    if (!n.popHist) n.popHist = []; // recent population values, used for the trend arrow
    if (pay && n.tiles > 0) {
      const prev = n.pop;
      n.pop += n.pop * 0.03 * (1 - n.pop / Math.max(1, n.cap)) + n.pop * (Math.random() - 0.5) * 0.01;
      n.pop = Math.max(1, n.pop);
      n.popDelta = n.pop - prev;
      n.popHist.push(n.pop);
      if (n.popHist.length > 20) n.popHist.shift();
    }
    n.army = Math.round(n.pop * 2);
    let income = 0, best = 0;
    n.industry = 'None';
    for (let r = 1; r < 8; r++) {
      const v = n.res[r] * RES_VALUE[r];
      income += v * 0.1;
      if (v > best) { best = v; n.industry = RES_NAMES[r]; }
    }
    n.income = income;
    if (pay) n.gold += income - n.army * 0.001;
  }
  for (const r of religions) { const k = Math.max(1, r.tiles); r.cx = r.sx / k; r.cy = r.sy / k; }
}

// One tick = one year: nations expand into free neighboring land
function stepNations(world, state) {
  const { size, owner, religion, nations } = state;
  const claims = [];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const id = owner[y * size + x];
      if (id < 0) continue;
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const ni = ny * size + nx;
        if (owner[ni] !== -1) continue;
        const p = GROWTH[world.tiles[ny][nx]] * (world.river[ni] ? 1.5 : 1) * (size / 128);
        if (Math.random() < p) claims.push([ni, id]);
      }
    }
  for (let i = claims.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [claims[i], claims[j]] = [claims[j], claims[i]];
  }
  for (const [index, id] of claims) {
    if (owner[index] !== -1) continue;
    owner[index] = id;
    religion[index] = nations[id].religion;
  }
  state.year++;
  updateStats(world, state);
}
