const NATION_COUNT = 8;
// 32 well separated colours (picked to be far apart in Lab space); no two living nations share one (see pickNationColor)
const NATION_COLORS = ['#e23636', '#36e236', '#3636e2', '#36c0e2', '#f368c9', '#cfb16e', '#367be2', '#68f3bb', '#d1e236', '#cf6e81', '#ab5e2b', '#d136e2', '#2bab45', '#a8cf6e', '#2b78ab', '#2b38ab', '#a86ecf', '#e2367b', '#2bab9f', '#a0f368', '#68f3f3', '#852bab', '#8468f3', '#f37668', '#ab2b38', '#ab2b85', '#e28c36', '#cf8b6e', '#2bab78', '#68adf3', '#cf6ea8', '#68f392'];
const FLAG_ALT = ['#f5f0e1', '#1d1d1d', '#f2c94c', '#2d6a4f', '#b3262b', '#1f4e9c', '#7a4a21', '#e8e8e8'];
const FLAG_PATTERNS = 15; // number of designs in drawFlag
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

// A flag: main colour c1 (the nation's colour), stripe/charge colours c2 and c3, and one of FLAG_PATTERNS designs
function makeFlag(rng, color) {
  const dist = (p, q) => { const f = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const a = f(p), b = f(q); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
  const alts = FLAG_ALT.filter(c => dist(c, color) > 90); // a stripe must be readable on the main colour
  const c2 = pickFrom(rng, alts), rest = alts.filter(c => c !== c2);
  return { c1: color, c2, c3: pickFrom(rng, rest.length ? rest : alts), p: Math.floor(rng() * FLAG_PATTERNS) };
}

function drawFlag(c, w, h, f) {
  const c3 = f.c3 || f.c2, R = (x, y, ww, hh) => c.fillRect(x, y, ww, hh);
  const poly = (pts) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); c.fill(); };
  c.fillStyle = f.c1; R(0, 0, w, h);
  c.fillStyle = f.c2;
  switch (f.p) {
    case 0: R(0, h / 3, w, h / 3); break;                                              // horizontal band
    case 1: R(w / 3, 0, w / 3, h); break;                                              // vertical band
    case 2: R(0, h * 0.4, w, h * 0.2); R(w * 0.3, 0, w * 0.2, h); break;               // nordic cross
    case 3: poly([[0, h], [w, 0], [w, h * 0.4], [w * 0.4, h]]); break;                  // diagonal band
    case 4: R(0, h / 2, w, h / 2); break;                                              // two horizontal halves
    case 5: R(w / 2, 0, w / 2, h); break;                                              // two vertical halves
    case 6: R(0, h * 0.4, w, h * 0.2); R(w * 0.4, 0, w * 0.2, h); c.fillStyle = c3; R(w * 0.43, h * 0.43, w * 0.14, h * 0.14); break; // centred cross with a dot
    case 7: poly([[0, 0], [w * 0.15, 0], [w, h * 0.85], [w, h], [w * 0.85, h], [0, h * 0.15]]); poly([[w, 0], [w, h * 0.15], [w * 0.15, h], [0, h], [0, h * 0.85], [w * 0.85, 0]]); break; // saltire
    case 8: poly([[w / 2, h * 0.08], [w * 0.88, h / 2], [w / 2, h * 0.92], [w * 0.12, h / 2]]); c.fillStyle = c3; c.beginPath(); c.arc(w / 2, h / 2, h * 0.14, 0, 7); c.fill(); break; // diamond with a dot
    case 9: poly([[0, 0], [w * 0.45, h / 2], [0, h]]); break;                           // triangle at the hoist
    case 10: R(0, 0, w, h * 0.2); R(0, h * 0.8, w, h * 0.2); c.fillStyle = c3; R(0, h * 0.4, w, h * 0.2); break; // three stripes
    case 11: c.beginPath(); c.arc(w / 2, h / 2, h * 0.3, 0, 7); c.fill(); break;        // disc
    case 12: R(0, 0, w * 0.4, h * 0.5); c.fillStyle = c3; R(w * 0.14, h * 0.14, w * 0.12, h * 0.22); break; // canton
    case 13: poly([[0, h * 0.35], [w / 2, h * 0.7], [w, h * 0.35], [w, h * 0.6], [w / 2, h * 0.95], [0, h * 0.6]]); break; // chevron
    default: R(0, 0, w / 2, h / 2); R(w / 2, h / 2, w / 2, h / 2); break;               // quarters
  }
  c.strokeStyle = '#000'; c.lineWidth = 1; c.strokeRect(0.5, 0.5, w - 1, h - 1);
}

// A nation's flag as pixel art: drawn at 60x40, then sampled down to 15x10 pixels (shown without smoothing everywhere)
function makeFlagCanvas(flag) {
  const big = makeCanvas((c, w, h) => drawFlag(c, w, h, flag), 60, 40);
  return big && makeCanvas((c) => { c.imageSmoothingEnabled = false; c.drawImage(big, 0, 0, 15, 10); }, 15, 10);
}
function makeCanvas(fn, w, h) {
  if (typeof document === 'undefined') return null; // skip when testing without a browser
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  fn(cv.getContext('2d'), w, h);
  return Heal.by(cv, () => fn(cv.getContext('2d'), w, h));
}

function createNations(world, starts = null) { // starts: how many nations the player wants and where they begin (js/world/sketch.js)
  const size = world.size, free = world.drawn || !!starts; // (the player had a hand in it: any land will do, and towns may begin close to each other)
  const rng = mulberry32(world.seed + 5000); // same seed -> same names, flags, capitals
  const owner = new Int8Array(size * size).fill(-1);

  const spots = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const t = world.tiles[y][x];
      if ((t === T.PLAIN || t === T.FOREST) && !(starts && world.river[y * size + x])) spots.push({ x, y });
    }

  if (free && spots.length < 400) for (const kinds of [[T.DESERT, T.SNOW, T.BEACH], [T.MOUNTAIN]]) if (spots.length < 400) for (let i = 0; i < size * size; i++) { const x = i % size, y = (i / size) | 0; if (kinds.includes(world.tiles[y][x]) && !(starts && world.river[i])) spots.push({ x, y }); } // a drawn land may be all desert or ice

  // Nations: capitals far apart, relax the distance if the map is crowded
  const usedNames = new Set();
  const nations = [];
  const sc = size / 128;
  const found = (s) => {
    const id = nations.length;
    const color = pickNationColor(rng, nations);
    const flag = makeFlag(rng, color);
    const n = {
      id, name: uniqueName(rng, usedNames, SYL_A, SYL_B, ''), color, flag,
      capital: s, gold: 100,
    };
    n.canvas = makeFlagCanvas(flag);
    n.url = n.canvas ? n.canvas.toDataURL() : '';
    nations.push(n);
    owner[s.y * size + s.x] = id;
  };
  const count = starts ? starts.count : NATION_COUNT, far = (s, d) => nations.every(n => Math.hypot(n.capital.x - s.x, n.capital.y - s.y) >= d);
  if (starts) for (const cell of starts.at) { const s = startTile(world, cell, nations.map(n => n.capital)); if (s) found(s); } // the places the player chose; the others look for theirs
  let minDist = Math.round(24 * sc);
  const least = free ? START_GAP : Math.round(4 * sc);
  while (nations.length < count) {
    for (let tries = 0; tries < 400 && nations.length < count; tries++) {
      const s = spots[Math.floor(rng() * spots.length)];
      if (!s) break;
      if (far(s, minDist)) found(s);
    }
    if (minDist <= least) break;
    minDist = Math.max(least, minDist - Math.round(4 * sc));
  }
  if (free && spots.length) for (let i = Math.floor(rng() * spots.length), n = spots.length; n > 0 && nations.length < count; n--, i = (i + 1) % spots.length) if (far(spots[i], least)) found(spots[i]); // a small land: every place is looked at

  const state = { nations, owner, size, year: 0, styled: true, usedNames, alliances: new Map(), wars: new Set(), trades: new Set(), log: [], cities: [], ships: [], effects: [], armies: [], corps: [], fights: [], fades: [], wallBlock: new Set(), castleZone: new Map(), freeIds: [], loss: new Map(), fires: new Map(), battles: [], wrecks: [], routes: [], roadTiles: new Map(), caravans: [], villages: [], warStart: new Map(), landings: [], byNation: new Map(), vassals: new Map(), seaWars: new Map(), holdUntil: new Map() };
  for (const n of nations) addCity(world, state, n.capital.x, n.capital.y, 1); // the first town of every nation begins as a camp; all other places come from it (realm.js)
  indexCities(state);
  updateStats(world, state, false);
  assignCapitals(state);
  if (typeof Forest !== 'undefined') Forest.begin(world, state);
  return state;
}

// Recount population, resources and map centers; update army, gold, industry
function updateStats(world, state, pay = true) {
  const { size, owner, nations } = state;
  const M = nations.length, cnt = new Int32Array(M), sx = new Int32Array(M), sy = new Int32Array(M), rs = new Int32Array(M * 8), wr = world.res; // (typed arrays: this runs over the whole map every year)
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) { const id = owner[i]; if (id < 0) continue; cnt[id]++; sx[id] += x; sy[id] += y; rs[id * 8 + wr[i]]++; }
  nations.forEach((n, k) => { n.tiles = cnt[k]; n.res = Array.from(rs.subarray(k * 8, k * 8 + 8)); n.sx = sx[k]; n.sy = sy[k]; n.pop = 0; n.army = 0; n.income = 0; n.cityGold = 0; n.cities = 0; n.ind = {}; });
  // People, army and wealth of a nation are the sums over its cities (no city: no people, no army, no income)
  for (const c of state.cities) {
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    const n = nations[id];
    if (!c.fort) n.cities++;
    n.pop += c.pop; n.army += c.army; n.income += c.income * GOD.tax; n.cityGold += c.gold;
    n.ind[c.industry] = (n.ind[c.industry] || 0) + c.income;
    if (pay) c.gold += c.income * (1 - GOD.tax) - Math.max(0, c.gold) * 0.003;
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
  if (!world.growP) { // chance per year that free land next to a nation is claimed (terrain never changes, so made once per world)
    world.growP = new Float64Array(size * size);
    for (let i = 0; i < size * size; i++) world.growP[i] = GROWTH[world.tiles[(i / size) | 0][i % size]] * (world.river[i] ? 1.5 : 1) * (size / 128);
  }
  const gp = world.growP, rnd = Math.random, eager = GOD.claim;
  const claim = (ni, id) => { if (owner[ni] === -1 && rnd() < gp[ni] * eager) claims.push([ni, id]); };
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++, i++) {
      const id = owner[i];
      if (id < 0) continue;
      if (x + 1 < size) claim(i + 1, id); // same order as before: right, left, down, up
      if (x > 0) claim(i - 1, id);
      if (y + 1 < size) claim(i + size, id);
      if (y > 0) claim(i - size, id);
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
