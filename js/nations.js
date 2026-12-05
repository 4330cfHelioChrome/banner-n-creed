const NATION_COUNT = 8;
// 32 well separated colours (picked to be far apart in Lab space); no two living nations share one (see pickNationColor)
const NATION_COLORS = ['#e23636', '#36e236', '#3636e2', '#36c0e2', '#f368c9', '#cfb16e', '#367be2', '#68f3bb', '#d1e236', '#cf6e81', '#ab5e2b', '#d136e2', '#2bab45', '#a8cf6e', '#2b78ab', '#2b38ab', '#a86ecf', '#e2367b', '#2bab9f', '#a0f368', '#68f3f3', '#852bab', '#8468f3', '#f37668', '#ab2b38', '#ab2b85', '#e28c36', '#cf8b6e', '#2bab78', '#68adf3', '#cf6ea8', '#68f392'];
const FLAG_ALT = ['#f5f0e1', '#1d1d1d', '#f2c94c', '#2d6a4f'];
const SYL_A = ['Al', 'Bren', 'Cael', 'Dun', 'Esk', 'Val', 'Gar', 'Hol', 'Mor', 'Ther', 'Ast', 'Kor', 'Lun', 'Ber', 'Fen', 'Ys', 'Aur', 'Bel', 'Cor', 'Dra', 'Eld', 'Fal', 'Gor', 'Hal', 'Ir', 'Jar', 'Kal', 'Lor', 'Mal', 'Nor', 'Ost', 'Pel', 'Quen', 'Rav', 'Sar', 'Tor', 'Ul', 'Vor', 'Wyn', 'Xan', 'Yor', 'Zar', 'Ath', 'Bor', 'Cym', 'Dor', 'Ev', 'Fro'];
const SYL_B = ['doria', 'mark', 'heim', 'haven', 'ara', 'toria', 'row', 'lin', 'gard', 'mere', 'land', 'vale', 'wick', 'ond', 'ia', 'moor', 'shire', 'reach', 'stan', 'holm', 'wyn', 'garde', 'thia', 'dell', 'crest', 'fell', 'mont', 'nia', 'sund', 'ven'];

const POP = { [T.DEEP]: 0, [T.SHALLOW]: 0, [T.BEACH]: 8, [T.PLAIN]: 12, [T.FOREST]: 6, [T.DESERT]: 3, [T.MOUNTAIN]: 2, [T.SNOW]: 1 };
// Chance per tick to claim a neighboring free tile, by terrain
const GROWTH = { [T.DEEP]: 0, [T.SHALLOW]: 0, [T.BEACH]: 0.08, [T.PLAIN]: 0.10, [T.FOREST]: 0.06, [T.DESERT]: 0.03, [T.MOUNTAIN]: 0.02, [T.SNOW]: 0.02 };

// A colour that no living nation has: nations that were freed give theirs back
function pickNationColor(rng, nations) {
  const taken = new Set(nations.filter(n => n && !n.freed).map(n => n.color));
  const free = NATION_COLORS.filter(c => !taken.has(c));
  return pickFrom(rng, free.length ? free : NATION_COLORS);
}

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

  const spots = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const t = world.tiles[y][x];
      if (t === T.PLAIN || t === T.FOREST) spots.push({ x, y });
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
      const color = pickNationColor(rng, nations);
      const flag = { c1: color, c2: pickFrom(rng, FLAG_ALT), p: Math.floor(rng() * 4) };
      const n = {
        id, name: uniqueName(rng, usedNames, SYL_A, SYL_B, ''), color, flag,
        capital: s, gold: 100,
      };
      n.canvas = makeCanvas((c, w, h) => drawFlag(c, w, h, flag), 60, 40);
      n.url = n.canvas ? n.canvas.toDataURL() : '';
      nations.push(n);
      owner[s.y * size + s.x] = id;
    }
    minDist -= Math.round(4 * sc);
  }

  const state = { nations, owner, size, year: 0, usedNames, alliances: new Map(), wars: new Set(), trades: new Set(), log: [], cities: [], ships: [], effects: [], armies: [], corps: [], fights: [], fades: [], wallBlock: new Set(), castleZone: new Map(), freeIds: [], loss: new Map(), fires: new Map(), battles: [], wrecks: [], routes: [], roadTiles: new Map(), caravans: [], warStart: new Map(), landings: [], byNation: new Map(), vassals: new Map(), seaWars: new Map(), holdUntil: new Map() };
  for (const n of nations) addCity(world, state, n.capital.x, n.capital.y, 3);
  indexCities(state);
  updateStats(world, state, false);
  assignCapitals(state);
  return state;
}

// Recount population, resources and map centers; update army, gold, industry
function updateStats(world, state, pay = true) {
  const { size, owner, nations } = state;
  for (const n of nations) { n.tiles = 0; n.res = new Array(8).fill(0); n.sx = 0; n.sy = 0; n.pop = 0; n.army = 0; n.income = 0; n.cityGold = 0; n.cities = 0; n.ind = {}; }
  for (let i = 0; i < size * size; i++) {
    const id = owner[i];
    if (id < 0) continue;
    const n = nations[id];
    n.tiles++; n.sx += i % size; n.sy += (i / size) | 0;
    n.res[world.res[i]]++;
  }
  // People, army and wealth of a nation are the sums over its cities (no city: no people, no army, no income)
  for (const c of state.cities) {
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    const n = nations[id];
    n.cities++; n.pop += c.pop; n.army += c.army; n.income += c.income * TAX; n.cityGold += c.gold;
    n.ind[c.industry] = (n.ind[c.industry] || 0) + c.income;
    if (pay) c.gold += c.income * (1 - TAX) - Math.max(0, c.gold) * 0.003;
  }
  for (const n of nations) {
    const k = Math.max(1, n.tiles);
    n.cx = n.sx / k; n.cy = n.sy / k;
    if (!n.popHist) n.popHist = []; // recent population values, used for the trend arrow
    if (pay && n.tiles > 0) {
      n.popDelta = n.pop - (n.popHist.length ? n.popHist[n.popHist.length - 1] : n.pop);
      n.popHist.push(n.pop);
      if (n.popHist.length > 20) n.popHist.shift();
    }
    n.industry = 'None';
    let best = 0;
    for (const key in n.ind) if (n.ind[key] > best) { best = n.ind[key]; n.industry = key; }
    n.wealth = n.gold + n.cityGold;
    if (pay && n.tiles > 0) n.gold += n.income - n.army * 0.008 - Math.max(0, n.gold) * 0.004; // administration eats a little of a big treasury
  }
}

// One tick = one year: nations expand into free neighboring land
function stepNations(world, state) {
  const { size, owner } = state;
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
  }
  state.year++;
  updateStats(world, state);
}
