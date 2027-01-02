// Cities (terrain-shaped, sized by population/industry/land), harbors, ships and colony expeditions
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const WAR_TYPES = ['galleon', 'longship', 'sloop'], TRADE_TYPES = ['cog', 'caravel', 'sloop'];
function makeShip(state, props) {
  state.shipId = (state.shipId || 0) + 1;
  const id = state.shipId;
  return Object.assign({ id, acc: 0, born: state.year, battles: 0, type: props.river ? 'barge' : (props.kind === 'trade' ? TRADE_TYPES : WAR_TYPES)[id % 3] }, props);
}
const MIN_SEA = 250; // water bodies smaller than this are lakes: no ports, no ships
const MIN_LAKE = 30; // a lake at least this big can hold a fishing harbor (fishing boats only); smaller ponds are just water
const isWater = (world, x, y) => { const t = world.tiles[y][x]; return t === T.DEEP || t === T.SHALLOW; };

function touchesWater(world, x, y) {
  const size = world.size;
  for (const [dx, dy] of DIRS) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny)) return true;
  }
  return false;
}

// A water tile next to (x, y) that belongs to a real sea
function findDock(world, x, y) {
  const size = world.size;
  for (const [dx, dy] of DIRS8) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size || !isWater(world, nx, ny)) continue;
    if (world.waterSize[world.waterComp[ny * size + nx]] >= MIN_SEA) return { x: nx, y: ny };
  }
  return null;
}

// A water tile next to (x, y) that belongs to a lake big enough for fishing boats
function findLakeDock(world, x, y) {
  const size = world.size;
  for (const [dx, dy] of DIRS8) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size || !isWater(world, nx, ny)) continue;
    const sz = world.waterSize[world.waterComp[ny * size + nx]];
    if (sz >= MIN_LAKE && sz < MIN_SEA) return { x: nx, y: ny };
  }
  return null;
}

function riverNear(world, x, y, r) {
  const size = world.size;
  let c = 0;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && world.river[ny * size + nx]) c++;
    }
  return c;
}

// How good a place is for a new town or village as far as rivers go: 0 = none within 7 tiles, about 1 = a fine place, below 0 = floods or no room.
// Best is dry ground a few steps from the water: a big river (boats, fields) more than a brook, where two rivers meet or one reaches the sea more
// still, and in dry country any river. The low bank of a big river is flooded, and in a narrow loop there is no room for houses.
const riverFacts = new WeakMap(); // world -> { lo, hi: least and most water of its rivers, forks: tiles where rivers meet, mouths: their last tiles before the sea }
function riverFactsOf(world) {
  let f = riverFacts.get(world); if (f) return f;
  const N = world.size, { river, riverDown: down, riverFlow: flow } = world, into = new Map(); f = { lo: Infinity, hi: 0, forks: new Set(), mouths: [] };
  for (const i of world.riverList) {
    const d = down[i]; f.lo = Math.min(f.lo, flow[i]); f.hi = Math.max(f.hi, flow[i]); if (d < 0) continue;
    if (river[d]) { into.set(d, (into.get(d) || 0) + 1); if (into.get(d) > 1) f.forks.add(d); } else if (isWater(world, d % N, (d / N) | 0) && world.waterSize[world.waterComp[d]] >= MIN_SEA) f.mouths.push(i);
  }
  riverFacts.set(world, f); return f;
}
const riverBig = (world, i) => { const f = riverFactsOf(world); return f.hi > f.lo ? Math.log(world.riverFlow[i] / f.lo) / Math.log(f.hi / f.lo) : 0; }; // 0 = the smallest river of the world, 1 = the biggest
function riverside(world, x, y) {
  const N = world.size, river = world.river, f = riverFactsOf(world); let best = -1, bd = 7.5, fork = false;
  for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
    const X = x + dx, Y = y + dy, i = Y * N + X; if (X < 0 || Y < 0 || X >= N || Y >= N || !river[i]) continue;
    const d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = i; } if (d <= 4.5 && f.forks.has(i)) fork = true;
  }
  if (best < 0) return 0;
  const big = riverBig(world, best), low = clamp(1 - (world.height[y * N + x] - world.height[best]) / 0.02, 0, 1); // (low: hardly higher than the river)
  let v = (bd < 1.5 ? 0.85 : bd <= 3.2 ? 1 : 1 - (bd - 3.2) / 4.6) * (0.65 + 0.35 * big);
  if (fork) v += 0.15; if (bd <= 6 && f.mouths.some(m => Math.hypot(m % N - x, ((m / N) | 0) - y) <= 6)) v += 0.25;
  if (world.tiles[y][x] === T.DESERT) v *= 1.3;
  if (bd < 1.5) v -= low * big * 1.1;
  if (bd < 3.5) { // room on their own side of the river, within 4 tiles
    const seen = new Set([y * N + x]), list = [y * N + x];
    for (let q = 0; q < list.length; q++) for (const [dx, dy] of DIRS) { const X = list[q] % N + dx, Y = ((list[q] / N) | 0) + dy, j = Y * N + X; if (Math.abs(X - x) > 4 || Math.abs(Y - y) > 4 || X < 0 || Y < 0 || X >= N || Y >= N || seen.has(j) || river[j] || isWater(world, X, Y)) continue; seen.add(j); list.push(j); }
    if (list.length < 36) v -= (36 - list.length) / 36 * 1.2;
  }
  return v;
}

// Scouts who follow the rivers: a place 2 or 3 tiles beside one of these river tiles (tile number, or -1)
function byRiver(world, list, rnd) {
  if (!list.length) return -1; const N = world.size, i = list[Math.floor(rnd() * list.length)], a = rnd() * 6.283, d = 2 + rnd() * 1.4, x = Math.round(i % N + Math.cos(a) * d), y = Math.round(((i / N) | 0) + Math.sin(a) * d);
  return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x;
}

// How good the land around a city is for living (0-100): flat fertile land and rivers are best
const SUIT = { [T.PLAIN]: 1, [T.BEACH]: 0.8, [T.FOREST]: 0.5, [T.DESERT]: 0.3 };
function citySuit(world, x, y) {
  const size = world.size, R = 6;
  let sum = 0, cnt = 0;
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || dx * dx + dy * dy > R * R) continue;
      cnt++;
      sum += (SUIT[world.tiles[ny][nx]] || 0) + (world.river[ny * size + nx] ? 1.2 : 0);
    }
  return Math.min(100, sum / Math.max(1, cnt) * 100);
}

// The city's main trade, from the resources around it (harbors favor trade)
const IND_FACTOR = { Gold: 1.3, Iron: 1.15, Spice: 1.2, Trade: 1.25, Grain: 1.1, Cattle: 1.05, Timber: 1.0, Fish: 1.05, Crafts: 1.0 };
function countResources(world, x, y) { // how many tiles of each resource lie within 6 tiles of the city
  const size = world.size, R = 6, count = new Array(8).fill(0);
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || dx * dx + dy * dy > R * R) continue;
      count[world.res[ny * size + nx]]++;
    }
  return count;
}
function industryOf(count, port, lake) {
  let best = 'Crafts', bv = 3;
  for (let r = 1; r < 8; r++) { const v = count[r] * RES_VALUE[r]; if (v > bv) { bv = v; best = RES_NAMES[r]; } }
  if (port && bv < 12) best = 'Trade';
  else if (lake && bv < 12) best = 'Fish'; // a lake town without a stronger trade lives from fishing
  return best;
}

// City footprint: spreads like water over the cheapest land (flat ground, along rivers and coasts),
// avoiding mountains and forests, with noise for irregular edges. Returned in growth order.
// The shape comes from `reach`: how far out a tile lies, seen from the middle, by a slanted oval with a few arms and bays of its own.
// It is not summed up step by step: over a grid that favours the diagonals, and every town became a square.
const FOOT_COST = { [T.BEACH]: 1, [T.PLAIN]: 1, [T.FOREST]: 1.8, [T.DESERT]: 1.6, [T.MOUNTAIN]: 4.5, [T.SNOW]: 5 };
function buildFootprint(world, x, y, maxTiles) {
  const size = world.size, noise = makeNoise(world.seed + 7000 + y * 311 + x);
  // each city is stretched along its own random direction, so no two shapes are alike
  const die = (k) => Math.abs(Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453) % 1, ang = die(0) * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang), long = 1.1 + die(1) * 0.35;
  const arms = [2, 3, 5].map((n, k) => [n, die(k + 2) * Math.PI * 2, [0.1, 0.17, 0.11][k] * (0.6 + die(k + 5) * 0.8)]);
  const reach = (nx, ny) => {
    const dx = nx - x, dy = ny - y, u = (dx * ca + dy * sa) / long, v = (dy * ca - dx * sa) * long, a = Math.atan2(v, u); let r = 1; for (const [n, f, h] of arms) r += h * Math.cos(n * a + f);
    return Math.hypot(u, v) / r + (fbm(noise, nx * 0.3, ny * 0.3, 2) - 0.5) * 2.6;
  };
  const heap = new MinHeap(), cost = new Map([[y * size + x, 0]]), best = new Map(), done = new Set(), out = [], from = new Map();
  const start = y * size + x;
  let bridges = 0; // a city gets at most two bridges
  heap.push(0, start); best.set(start, 0);
  while (heap.size && out.length < maxTiles) {
    const i = heap.pop();
    if (done.has(i)) continue;
    if (world.river[i] && i !== start) { if (bridges >= 2) continue; bridges++; }
    done.add(i); out.push(i);
    const cx = i % size, cy = (i / size) | 0;
    for (const [dx, dy] of DIRS8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (done.has(j) || isWater(world, nx, ny)) continue;
      if (world.river[j] && (world.river[i] || dx && dy)) continue; // a bridge crosses a river straight, one tile at a time
      let c = ((FOOT_COST[world.tiles[ny][nx]] || 4) - 1) * Math.hypot(dx, dy); // what hard ground costs more than flat ground, all along the way
      if (riverNear(world, nx, ny, 1) > 0) c -= 0.35;
      if (touchesWater(world, nx, ny)) c -= 0.2;
      if (world.river[j]) c += 3.5; // building a bridge is expensive, so only large cities cross a river
      const e = Math.max(-2, cost.get(i) + c), g = reach(nx, ny) + e;
      if (!best.has(j) || g < best.get(j)) { best.set(j, g); cost.set(j, e); from.set(j, i); heap.push(g, j); }
    }
  }
  return { tiles: out, parents: out.map(t => (from.has(t) ? from.get(t) : -1)) }; // parents = the road each tile hangs on
}

// Is there a mountain (or snow peak) within r tiles? Mines only open near mountains.
function nearMountain(world, x, y, r) {
  const size = world.size;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
    const t = world.tiles[ny][nx];
    if (t === T.MOUNTAIN || t === T.SNOW) return true;
  }
  return false;
}

// Street plans. Every city gets one overall plan and, inside it, districts of different kinds, like real towns:
//   G = grid (planned blocks: streets every second tile, the tiles between are plots), O = organic (winding lanes with loops),
//   R = radial (ring roads round the middle, spokes outward), B = branch (lanes that follow the way the town grew).
// city.styles[k] is the district of footprint tile k; city.streets is a flat list [a, b, kind, ...] of street pieces between
// footprint tiles a < b (kind 1 = paved main street, 0 = lane). The whole street graph is connected.
const PLANS = ['mixed', 'mixed', 'mixed', 'organic', 'organic', 'grid', 'radial', 'linear'];
function buildStreets(world, city) {
  const size = world.size, fp = city.footprint, n = fp.length, cx = city.x, cy = city.y, idx = new Map(fp.map((t, k) => [t, k]));
  if (!city.plan) city.plan = PLANS[hash(city.x * 73856 + city.y * 19349) % PLANS.length];
  const style = new Array(n), dist = new Array(n);
  for (let k = 0; k < n; k++) {
    const x = fp[k] % size, y = (fp[k] / size) | 0, d = Math.hypot(x - cx, y - cy), cell = hash((x >> 2) * 131 + (y >> 2) * 71 + cx * 7 + cy);
    dist[k] = d;
    let st = 'B';
    if (city.plan === 'grid') st = d <= 15 ? 'G' : 'B';
    else if (city.plan === 'organic') st = d < 2.2 ? 'R' : 'O';
    else if (city.plan === 'radial') st = d <= 11 ? 'R' : d <= 14 ? 'O' : 'B';
    else if (city.plan === 'mixed') st = d < 2.5 ? 'R' : d <= 10 ? (cell % 3 === 0 ? 'G' : 'O') : (cell % 2 ? 'O' : 'B');
    style[k] = st;
  }
  const edges = new Map();
  const add = (a, b, kind) => { if (a === b) return; if (a > b) { const t = a; a = b; b = t; } const key = a * 1024 + b; if (!edges.has(key) || kind > edges.get(key)) edges.set(key, kind); };
  for (let k = 0; k < n; k++) {
    const x = fp[k] % size, y = (fp[k] / size) | 0, rx = x - cx, ry = y - cy;
    if (style[k] === 'G') {
      const r = idx.get(fp[k] + 1), d = idx.get(fp[k] + size);
      if (r !== undefined && x + 1 < size && style[r] === 'G' && (ry & 1) === 0) add(k, r, 1);   // east-west streets on every second row
      if (d !== undefined && style[d] === 'G' && (rx & 1) === 0) add(k, d, 1);                    // north-south streets on every second column
      if ((rx & 1) && (ry & 1)) { // a plot inside a block: a path to a street
        for (const j of [fp[k] + 1, fp[k] - 1, fp[k] + size, fp[k] - size]) { const q = idx.get(j); if (q !== undefined) { add(k, q, 0); break; } }
      }
    }
    if (style[k] === 'O') { // winding lanes: extra links between neighbours make loops
      for (const [dx, dy] of DIRS8) {
        const q = idx.get(fp[k] + dy * size + dx);
        if (q === undefined || q < k || style[q] !== 'O') continue;
        if ((hash(fp[k] * 31 + q * 7) % 100) < (dx && dy ? 14 : 26)) add(k, q, 0);
      }
    }
    if (style[k] === 'R' && k > 0) { // ring roads every three tiles from the middle, joined to the next tile on the same ring
      const ring = Math.round(dist[k] / 3);
      if (ring >= 1) for (const [dx, dy] of DIRS8) {
        const q = idx.get(fp[k] + dy * size + dx);
        if (q !== undefined && q > k && style[q] === 'R' && Math.round(dist[q] / 3) === ring) add(k, q, 1);
      }
    }
  }
  // the way each tile grew: lanes (not between two grid tiles, the grid already links them)
  const par = (k) => { const p = city.parents[k]; return p >= 0 ? idx.get(p) : undefined; };
  for (let k = 1; k < n; k++) {
    const p = par(k);
    if (p === undefined || (style[k] === 'G' && style[p] === 'G')) continue;
    add(k, p, style[k] === 'R' || k < 8 ? 1 : 0);
  }
  // make sure everything is connected
  const uf = Array.from({ length: n }, (_, i) => i), find = (a) => { while (uf[a] !== a) { uf[a] = uf[uf[a]]; a = uf[a]; } return a; };
  for (const key of edges.keys()) uf[find((key / 1024) | 0)] = find(key % 1024);
  for (let k = 1; k < n; k++) { const p = par(k); if (p !== undefined && find(k) !== find(p)) { add(k, p, 0); uf[find(k)] = find(p); } }
  const flat = [];
  for (const [key, kind] of edges) flat.push((key / 1024) | 0, key % 1024, kind);
  city.styles = style; city.streets = flat;
  // how much of each street piece is laid (0..1): paved main streets and pieces between tiles that are already built are
  // there; new dirt lanes are dug a little every year (layLanes), like the roads between cities
  city.laneLaid = new Float32Array(flat.length / 3);
  for (let e = 0; e < flat.length; e += 3) city.laneLaid[e / 3] = flat[e + 2] === 1 || flat[e + 1] < (city.size || 0) ? 1 : 0;
}
// Dirt lanes in a city grow from the older tile (lower footprint index) toward the newer one, LANE_PACE tiles a year, once the
// newer tile is built. A city without `laneLaid` (older saves) gets all its lanes as laid.
const LANE_PACE = 0.5;
function layLanes(world, state) {
  const size = world.size;
  for (const c of state.cities) {
    const st = c.streets;
    if (!st) continue;
    if (!c.laneLaid || c.laneLaid.length !== st.length / 3) { c.laneLaid = new Float32Array(st.length / 3).fill(1); continue; }
    for (let e = 0; e < st.length; e += 3) {
      const k = e / 3;
      if (c.laneLaid[k] >= 1 || st[e + 1] >= c.size) continue;
      const a = c.footprint[st[e]], b = c.footprint[st[e + 1]], len = Math.hypot((a % size) - (b % size), ((a / size) | 0) - ((b / size) | 0)) || 1;
      c.laneLaid[k] = Math.min(1, c.laneLaid[k] + LANE_PACE / len);
    }
  }
}

const IND_KIND = { Timber: 'sawmill', Fish: 'fishery', Cattle: 'ranch', Iron: 'mine', Gold: 'mine', Spice: 'plantation', Grain: 'farm', Trade: 'warehouse', Crafts: 'smithy' };

// What kind of building stands on footprint tile k
function pickKind(world, city, k) {
  const size = world.size, t = city.footprint[k], x = t % size, y = (t / size) | 0, h = hash(t), n = city.footprint.length;
  if (k === 0) return 'center';
  if (world.river[t]) return 'bridge';
  if (k === 1) return 'market';
  if (k === 2 && n >= 12) return 'church';
  if (k === 3 && n >= 20) return 'guildhall';
  if (k === 4 && n >= 14) return 'well';
  if (k === 5 && n >= 25) return 'tower';
  if (k === 6 && n >= 30) return 'chapel';
  const ik = IND_KIND[city.industry]; // the main industry shows in the city: sawmills, mines, ranches...
  if (ik && k > 3 && k > n * 0.3 && ((h >> 3) & 3) === 0 && (ik !== 'fishery' || touchesWater(world, x, y)) && (ik !== 'mine' || nearMountain(world, x, y, 3))) return ik;
  if ((city.dock || city.lakeDock) && touchesWater(world, x, y)) return (h & 1) ? 'warehouse' : 'house';
  const st = (city.styles && city.styles[k]) || 'B', d = Math.hypot(x - city.x, y - city.y), r = (h >>> 5) & 15;
  if (k > n * 0.78 && n >= 16) return ['farm', 'farm', 'barn', 'granary', 'orchard', 'stable'][r % 6]; // the edge of town: farms and outbuildings
  if ((h & 15) === 3 && n >= 20) return 'longhouse';
  if ((h & 31) === 7 && n >= 30) return 'windmill';
  if (d < 4.5) return r < 6 ? 'townhouse' : r < 8 ? 'tavern' : r < 10 ? 'bakery' : 'house';           // around the market: tall town houses and shops
  if (st === 'G') return r < 7 ? 'townhouse' : r < 9 ? 'bakery' : r < 10 ? 'tavern' : 'house';       // planned blocks: rows of town houses
  if (st === 'O') return r < 2 ? 'tavern' : r < 4 ? 'bakery' : r < 5 ? 'stable' : r < 7 ? 'townhouse' : 'house'; // the old, winding quarters
  return r < 2 ? 'stable' : r < 3 ? 'granary' : r < 4 ? 'orchard' : r < 5 ? 'barn' : 'house';
}

// Water tiles near the dock where ships can be moored
function findBerths(world, dock) {
  if (!dock) return [];
  const size = world.size, out = [];
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const nx = dock.x + dx, ny = dock.y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny) && world.waterComp[ny * size + nx] === world.waterComp[dock.y * size + dock.x]) out.push({ x: nx, y: ny, d: dx * dx + dy * dy });
    }
  return out.sort((a, b) => a.d - b.d).slice(0, 10);
}

const CITY_A = ['Oak', 'Stone', 'Wolf', 'River', 'High', 'North', 'Gold', 'Iron', 'Port', 'Fair', 'Green', 'Red', 'Swan', 'Mill', 'Ash', 'Bright', 'Raven', 'Lake', 'Crown', 'Silver', 'Elm', 'Hawk', 'Storm', 'Amber', 'Birch', 'Black', 'White', 'Blue', 'Brook', 'Cliff', 'Cold', 'Dawn', 'Deer', 'Dusk', 'East', 'West', 'South', 'Fox', 'Frost', 'Glen', 'Grey', 'Hart', 'Hill', 'Holly', 'King', 'Queen', 'Lark', 'Linden', 'Marsh', 'Moon', 'Sun', 'Moss', 'Pine', 'Rose', 'Salt', 'Sand', 'Shadow', 'Thorn', 'Willow', 'Winter', 'Summer', 'Wheat', 'Hollow', 'Eagle', 'Bear', 'Cedar', 'Copper', 'Dragon', 'Falcon'];
const CITY_B = ['ford', 'ton', 'burg', 'haven', 'wick', 'gate', 'field', 'mouth', 'bridge', 'minster', 'stead', 'keep', 'wall', 'bury', 'dale', 'hold', 'port', 'worth', 'wood', 'ley', 'cross', 'fall', 'ham', 'mere', 'shore', 'rock', 'town', 'cester', 'by', 'thorpe'];
function cityName(state) {
  state.cityNames = state.cityNames || new Set();
  for (let t = 0; t < 60; t++) {
    const n = CITY_A[(Math.random() * CITY_A.length) | 0] + CITY_B[(Math.random() * CITY_B.length) | 0];
    if (!state.cityNames.has(n)) { state.cityNames.add(n); return n; }
  }
  return CITY_A[(Math.random() * CITY_A.length) | 0] + CITY_B[(Math.random() * CITY_B.length) | 0] + ' ' + (2 + state.cityNames.size % 8);
}

// A river tile next to the built-up area where river boats can load (rivers are navigable for boats)
function findRiverDock(world, c) {
  const size = world.size;
  for (let k = 0; k < Math.min(c.footprint.length, 14); k++) {
    const t = c.footprint[k], x = t % size, y = (t / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && world.river[ny * size + nx]) return { x: nx, y: ny };
    }
  }
  return null;
}

// A city's middle is never a river tile: the nearest dry land tile (not water, not river) within 3 tiles is used instead
function dryCentre(world, x, y) {
  const size = world.size;
  if (!world.river[y * size + x]) return [x, y];
  let best = null, bd = Infinity;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 1 || ny < 1 || nx >= size - 1 || ny >= size - 1 || isWater(world, nx, ny) || world.river[ny * size + nx]) continue;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = [nx, ny]; }
  }
  return best || [x, y];
}

// What a place is built of (STYLES in townplan.js): the country it was founded in decides, once and for all. A town that spreads over two kinds of
// country, or whose woods and deserts come and go, was judged anew with every new plan, and stood half in the old and half in the new style
function landStyle(world, x, y, ground, port) {
  const N = world.size, n = new Array(8).fill(0), under = new Array(8).fill(0), own = ground.slice(0, 40); let all = 0;
  // snow and sand are seen under every house: where most of its first houses stand on them they decide, whatever lies around (a village on the snow beside green
  // hills was built of thatch and had orchards); a town on green ground is never one of the snow or the desert
  for (const i of own) under[world.tiles[(i / N) | 0][i % N]]++; for (const [t, name] of [[T.SNOW, 'snow'], [T.DESERT, 'desert']]) if (under[t] >= own.length * 0.45) return name;
  for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < N && Y < N) n[world.tiles[Y][X]]++; }
  for (let t = 0; t < 8; t++) n[t] += under[t] * 2; // (the ground under its houses counts most)
  for (let t = 0; t < 8; t++) if (t > T.SHALLOW) all += n[t]; all = Math.max(1, all);
  if (n[T.SNOW] > all * 0.45 && under[T.SNOW] > own.length * 0.2) return 'snow'; if (n[T.DESERT] > all * 0.45 && under[T.DESERT] > own.length * 0.2) return 'desert'; if (n[T.MOUNTAIN] + n[T.SNOW] > all * 0.2) return 'mountain';
  if (port || n[T.DEEP] + n[T.SHALLOW] > 60) return 'coast'; return n[T.FOREST] > all * 0.4 ? 'forest' : 'plain';
}
function addCity(world, state, x, y, level) {
  [x, y] = dryCentre(world, x, y);
  // Never stack a second city on top of an existing one
  const dup = state.cities.find(c => Math.hypot(c.x - x, c.y - y) < 10 && !c.fort) || state.cities.find(c => c.fort && Math.hypot(c.x - x, c.y - y) < 7);
  if (dup) { dup.level = Math.max(dup.level, level); return dup; }
  const fp = buildFootprint(world, x, y, 90);
  const city = {
    x, y, level, born: state.year, footprint: fp.tiles, parents: fp.parents, name: cityName(state),
    dock: findDock(world, x, y), suit: citySuit(world, x, y), size: level >= 3 ? 10 : 1, // (a new town begins as a hamlet)
    pop: level >= 3 ? 3800 : 260, army: 0, gold: 200, income: 0, capital: false,
    stock: new Array(8).fill(0), prod: new Array(8).fill(0), ruins: new Map(), damage: 0, camp: level >= 3 ? undefined : state.year, // camp: since when its first people have lived in tents (for the pictures)
  };
  city.army = city.pop * 0.02; city.landStyle = landStyle(world, x, y, city.footprint, city.dock);
  city.resCount = countResources(world, x, y);
  buildStreets(world, city); // the street plan comes first: it decides which buildings stand where
  city.lakeDock = city.dock ? null : findLakeDock(world, x, y); // a lake harbor: fishing boats only
  city.lakeBerths = findBerths(world, city.lakeDock);
  city.industry = industryOf(city.resCount, !!city.dock, !!city.lakeDock);
  city.kinds = city.footprint.map((t, k) => pickKind(world, city, k));
  city.berths = findBerths(world, city.dock);
  city.rdock = findRiverDock(world, city);
  state.cities.push(city);
  return city;
}

// The middle of a city can move. A town founded on the coast (every colonial port is) keeps its middle on the shore even when it has
// grown mostly inland, and a middle that sits on a river is wrong anyway: such a city moves its middle to the built tile nearest to the
// centre of its houses (never for castle cities, which are planned around their middle, and never onto a river, water or foreign land).
function recenterCities(world, state) {
  const { owner, size, nations } = state;
  for (const c of state.cities) {
    if (c.castle || c.size < 8 || state.year - (c.recentred ?? c.born) < 30) continue;
    const here = c.y * size + c.x, id = owner[here];
    if (id < 0) continue;
    const onRiver = !!world.river[here];
    if (!onRiver && !(c.dock && touchesWater(world, c.x, c.y) && c.size >= 14)) continue;
    let sx = 0, sy = 0, n = 0;
    for (let k = 0; k < c.size && k < c.footprint.length; k++) { if (c.kinds[k] === 'bridge') continue; sx += c.footprint[k] % size; sy += ((c.footprint[k] / size) | 0); n++; }
    if (!n) continue;
    sx /= n; sy /= n;
    const d0 = Math.hypot(c.x - sx, c.y - sy);
    if (!onRiver && d0 < 1.2) continue;
    let best = -1, bd = Infinity;
    for (let k = 0; k < c.size && k < c.footprint.length; k++) {
      const t = c.footprint[k];
      if (c.kinds[k] === 'bridge' || world.river[t] || owner[t] !== id) continue;
      const d = Math.hypot((t % size) - sx, ((t / size) | 0) - sy);
      if (d < bd) { bd = d; best = t; }
    }
    if (best < 0 || (!onRiver && bd > d0 - 0.7)) continue;
    if (state.cities.some(o => o !== c && Math.hypot(o.x - (best % size), o.y - ((best / size) | 0)) < 8)) continue; // never crowd another city
    c.x = best % size; c.y = (best / size) | 0; c.recentred = state.year;
    const n2 = nations[id];
    if (n2 && n2.capitalCity === c) n2.capital = { x: c.x, y: c.y };
  }
}

// Cities of each nation (a nation's people, army and wealth are the sums over its cities)
function indexCities(state) {
  const m = new Map(), { owner, size } = state;
  for (const c of state.cities) {
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    if (!m.has(id)) m.set(id, []);
    m.get(id).push(c);
  }
  state.byNation = m;
  return m;
}

// Capital system: every nation with a city has one capital city (its biggest). If the capital is lost, the
// biggest remaining city becomes the new capital.
// The capital may move when it is in real trouble: an enemy army stands before it (or the city is besieged), it is
// ruined, or another city has outgrown it by far. Moves are at least 30 years apart (12 when under attack).
function capitalMove(state, n, list) {
  const cap = n.capitalCity, danger = n.capDanger || (n.capDanger = new Map());
  if (list.length < 2) return null;
  const foes = state.corps.filter(k => k.nation !== n.id && !k.sortie && state.wars.has(pairKey(k.nation, n.id)));
  const unsafe = (c) => (typeof castleBesieged === 'function' && c.castle && castleBesieged(state, c)) || foes.some(k => Math.hypot(k.x - c.x, k.y - c.y) < 9 && k.troops > c.army * 0.8);
  const threatened = unsafe(cap), ruined = (cap.damage || 0) > 0.6;
  let big = null;
  for (const c of list) if (!big || c.pop > big.pop) big = c;
  const shrunk = big !== cap && cap.pop < 0.45 * big.pop;
  const field = !threatened && !ruined && !shrunk && !foes.length && state.year % 10 === 0 && borderDist.state === state ? borderDist.d : null, deep = (c) => field[c.y * state.size + c.x]; // a capital on the border moves to the heart of the realm in peace
  if (field && deep(cap) < 6) {
    let to = null; for (const c of list) if (c !== cap && !c.decline && deep(c) >= 11 && c.pop >= 0.5 * cap.pop && (!to || c.pop > to.pop)) to = c;
    if (to && state.year - (n.capMoved ?? -99) >= 60) return { to, why: 'the border is too close' };
  }
  if (!threatened && !ruined && !shrunk) return null;
  if (state.year - (n.capMoved ?? -99) < (threatened ? 12 : 30)) return null;
  let best = null;
  for (const c of list) if (c !== cap && !unsafe(c) && (c.damage || 0) < 0.4 && c.pop >= 0.4 * cap.pop && (!best || c.pop > best.pop)) best = c;
  return best ? { to: best, why: threatened ? 'the old capital is under threat' : ruined ? 'the old capital lies in ruins' : 'it is now the largest city' } : null;
}

function assignCapitals(state) {
  const { nations, owner, size } = state;
  for (const c of state.cities) { // a city is a capital only of the nation that owns it and has chosen it (annexed or conquered capitals lose the title)
    if (!c.capital) continue;
    const n = nations[owner[c.y * size + c.x]];
    if (!n || n.capitalCity !== c) c.capital = false;
  }
  for (const n of nations) {
    if (n.tiles === 0) continue;
    const list = (state.byNation.get(n.id) || []).filter(c => !c.fort);
    if (n.capitalCity && list.includes(n.capitalCity)) {
      n.capitalCity.capital = true;
      const mv = state.corps && state.year % 2 === 0 ? capitalMove(state, n, list) : null;
      if (mv) {
        const old = n.capitalCity;
        old.capital = false; mv.to.capital = true; mv.to.level = 3; n.capitalCity = mv.to; n.capMoved = state.year;
        n.capital = { x: mv.to.x, y: mv.to.y };
        logEvent(state, `${n.name} moves its capital from ${old.name} to ${mv.to.name} (${mv.why})`);
      }
      continue;
    }
    if (n.capitalCity) n.capitalCity.capital = false;
    if (!list.length) { n.capitalCity = null; continue; }
    let best = list[0];
    for (const c of list) if (c.pop > best.pop) best = c;
    const moved = !!n.capitalCity;
    best.capital = true; best.level = 3; n.capitalCity = best; n.capMoved = state.year;
    n.capital = { x: best.x, y: best.y };
    if (moved) logEvent(state, `${n.name} moves its capital to ${best.name}`);
  }
}

// Do the built-up areas of two cities touch?
function citiesTouch(a, b, size) {
  const setA = new Set(a.footprint.slice(0, a.size));
  for (let k = 0; k < b.size; k++) {
    const t = b.footprint[k], x = t % size, y = (t / size) | 0;
    if (setA.has(t)) return true;
    for (const [dx, dy] of DIRS8) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && setA.has(ny * size + nx)) return true;
    }
  }
  return false;
}

// Two touching cities grow together into one metropolis (the bigger one keeps going, with both areas and roads)
function mergeCityPair(world, state, a, b) {
  const keep = a.pop >= b.pop ? a : b, gone = keep === a ? b : a, size = world.size;
  const seen = new Set(keep.footprint.slice(0, keep.size)), fp = keep.footprint.slice(0, keep.size), par = keep.parents.slice(0, keep.size);
  let bridges = fp.filter(t => world.river[t] && t !== keep.footprint[0]).length; // a city keeps at most two bridges
  const skipped = new Set();
  for (let k = 0; k < gone.size; k++) {
    const t = gone.footprint[k];
    if (seen.has(t)) continue;
    if (world.river[t] && k > 0) { if (bridges >= 2) { skipped.add(t); continue; } bridges++; }
    seen.add(t); fp.push(t);
    const parent = k === 0 ? keep.footprint[0] : gone.parents[k]; // the old center joins the new one by an avenue
    par.push(skipped.has(parent) ? keep.footprint[0] : parent);
  }
  keep.footprint = fp; keep.parents = par; keep.size = fp.length;
  if (keep.castle && keep.kinds && fp.some((t, k) => !castleHolds(keep, k))) keep.castle.full = true; // the merged city is bigger than its walls
  keep.pop += gone.pop; keep.army += gone.army; keep.recruits = (keep.recruits || 0) + (gone.recruits || 0); keep.gold += gone.gold;
  for (let r = 1; r < 8; r++) { keep.stock[r] += gone.stock[r]; keep.resCount[r] += gone.resCount[r]; }
  if (gone.capital) { const own = state.nations[state.owner[keep.y * size + keep.x]]; if (own && own.capitalCity === gone) { own.capitalCity = keep; keep.capital = true; } }
  state.cityNames.delete(gone.name);
  keep.merged = (keep.merged || 0) + 1;
  keep.suit = Math.max(keep.suit, gone.suit);
  if (!keep.dock && gone.dock) { keep.dock = gone.dock; keep.berths = gone.berths; keep.portAt = gone.portAt; }
  else if (keep.dock && gone.berths) for (const b2 of gone.berths) if (keep.berths.length < 14 && !keep.berths.some(q => q.x === b2.x && q.y === b2.y)) keep.berths.push(b2);
  if (!keep.dock && !keep.lakeDock && gone.lakeDock) { keep.lakeDock = gone.lakeDock; keep.lakeBerths = gone.lakeBerths; keep.portAt = gone.portAt; }
  if (keep.dock) keep.lakeDock = null;
  keep.industry = industryOf(keep.resCount, !!keep.dock, !!keep.lakeDock);
  for (const [t, y] of gone.ruins) keep.ruins.set(t, y);
  if (gone.homes) { keep.homes = keep.homes || new Map(); for (const [t, m] of gone.homes) keep.homes.set(t, m); } keep.homesAt = keep.size;
  keep.damage = Math.max(keep.damage || 0, gone.damage || 0);
  buildStreets(world, keep);
  keep.kinds = keep.footprint.map((t, k) => pickKind(world, keep, k));
  state.cities.splice(state.cities.indexOf(gone), 1);
  for (const sh of state.ships) if (sh.city === gone) sh.city = keep;
  logEvent(state, `${state.nations[state.owner[keep.y * size + keep.x]].name}: two cities grow together into a metropolis`);
}

// Soldiers are made on training grounds. A city calls up recruits as long as its army is short; they drill there for some years
// (half of them pass out every 4 years, so about 6 on average) and only then join the army. How many can drill at once depends on
// the number of grounds; a town without one only raises a small militia. A nation at war calls up more. A siege stops the drill.
const YARD_SIZES = [8, 26, 60]; // city sizes at which the first, second and third training ground open
const trainingYards = (c) => { let k = 0; while (k < YARD_SIZES.length && c.size >= YARD_SIZES[k]) k++; return k; };
const trainingRoom = (c) => 8 + c.pop * (0.0025 + 0.0045 * trainingYards(c)) * GOD.army; // recruits it can drill at once
function trainRecruits(state, c, n, goal) {
  if (c.drillOf !== n.name || !(c.recruits >= 0)) { c.recruits = 0; c.drillOf = n.name; } // the city fell to another nation: its recruits ran home (or it is brand new)
  if (typeof castleBesieged === 'function' && castleBesieged(state, c)) { c.army += c.recruits * 0.5; c.recruits *= 0.5; return; } // to the walls, trained or not
  const passed = c.recruits * 0.5;
  c.recruits -= passed; c.army += passed;
  const gap = goal - c.army - c.recruits;
  if (goal < c.army) c.army += (goal - c.army) * 0.07; // extra soldiers (a returned army, reinforcements) are only slowly sent home
  if (gap > 0) c.recruits += Math.min(gap * (atWar(state, n.id) ? 0.7 : 0.45), Math.max(0, trainingRoom(c) - c.recruits));
}

// Every few years each city grows or shrinks. A city's people, army and wealth are its own: its population
// grows toward what the land around it can feed (food stocks and war matter), its army is recruited from its people,
// and its economy (goods, income) follows the resources around it. Nations are the sum of their cities.
function updateCities(world, state) {
  const { nations, owner, cities, size } = state, dt = 4;
  const centers = new Set(cities.map(c => c.y * size + c.x));
  const byNation = indexCities(state);
  const away = new Map(); // soldiers of each city that are out in the field: they count toward its army, so no double recruiting
  for (const k of state.corps || []) away.set(k.home, (away.get(k.home) || 0) + k.troops);
  const built = new Map(); // tile -> the city that has built on it
  for (const c of cities) for (let k = 0; k < c.size; k++) if (!built.has(c.footprint[k])) built.set(c.footprint[k], c);
  const rural = new Map(); // people of the villages around each city: they send their young men to its training grounds
  for (const v of state.villages || []) if (v.city) rural.set(v.city, (rural.get(v.city) || 0) + v.pop);
  const lost = [];
  for (const [id, list] of byNation) {
    const n = nations[id];
    for (const c of list) {
      if (!c.fort) {
      const room = Math.round((4 + c.suit * 0.8) * (1 + 0.6 * (c.merged || 0)) * GOD.city); // poor land cannot hold a big city
      const K = room * 3100 * (c.capital ? 1.3 : 1) * (IND_FACTOR[c.industry] || 1);
      const food = foodSatisfaction(c);
      c.pop += c.pop * (state.year - c.born < 60 && c.level < 3 ? 0.022 : 0.03) * GOD.growth * dt * (1 - c.pop / K) * (0.5 + 0.5 * food) * (1 - 0.5 * (c.damage || 0)) + c.pop * (Math.random() - 0.5) * 0.02;
      c.pop = Math.max(50, c.pop);
      const armyGoal = Math.max(0, (c.pop * 0.02 * (c.capital ? 1.5 : 1) + (rural.get(c) || 0) * 0.02) * GOD.army * (1 - 0.7 * (c.damage || 0)) - (away.get(c) || 0));
      trainRecruits(state, c, n, armyGoal);
      updateCityEconomy(world, state, c, dt);
      if (c.decline && wasteAway(state, c, list)) { lost.push(c); continue; }
      let want = c.decline ? c.size : Math.max(state.year - c.born < 150 ? 1 : 3, Math.min(c.footprint.length, Math.round(Math.sqrt(c.pop / 60)), room));
      if (c.castle && want > c.size) { // a castle city does not build outside its walls: it asks for bigger walls instead
        if (!castleHolds(c, c.size)) { want = c.size; c.castle.full = true; } else c.castle.full = false;
      }
      if (want > c.size && built.has(c.footprint[c.size]) && built.get(c.footprint[c.size]) !== c) want = c.size; // another city stands there (cities of two nations or with a castle do not merge)
      if (want > c.size && c.parents[c.size] !== c.footprint[0] && world.river[c.parents[c.size]] && bridgeShut(state, c.parents[c.size])) want = c.size; // the houses beyond the river wait for the bridge
      if (want > c.size) built.set(c.footprint[c.size], c);
      c.size += Math.sign(want - c.size); // grows or shrinks one tile at a time
      // An inland city that has grown to the coast builds a harbor
      if (!c.dock && (!c.castle || c.castle.open)) { // (a castle city stays inland: walls and a harbor do not go together)
        for (let k = 0; k < c.size && !c.dock; k++) {
          const t = c.footprint[k], d = findDock(world, t % size, (t / size) | 0);
          if (!d) continue;
          c.dock = d; c.berths = findBerths(world, d); c.lakeDock = null; c.portAt = state.year; // (since when the port is being built: the pictures ask for it)
          c.industry = industryOf(c.resCount, true);
          c.kinds = c.footprint.map((tt, kk) => pickKind(world, c, kk));
          if (c.size >= 10) logEvent(state, `${c.name}, a city of ${n.name}, has grown to the coast and built a harbor`);
        }
      }
      if (!c.dock && !c.lakeDock && (!c.castle || c.castle.open)) { // a city that has grown to a lake builds a fishing harbor
        for (let k = 0; k < c.size && !c.lakeDock; k++) {
          const t = c.footprint[k], d = findLakeDock(world, t % size, (t / size) | 0);
          if (!d) continue;
          c.lakeDock = d; c.lakeBerths = findBerths(world, d); c.portAt = state.year;
          if (c.industry === 'Crafts') c.industry = industryOf(c.resCount, false, true);
          if (c.size >= 10) logEvent(state, `${c.name}, a city of ${n.name}, has built a fishing harbor on the lake`);
        }
      }
      if (!c.rdock) c.rdock = findRiverDock(world, c);
      }
      // The nation that owns a city also owns the land around it (a city can sit across a border).
      // Not while a war is going on: then the land around a city can be conquered without taking the city.
      // The fields round the town belong to it as well: no border runs through them, unless another town is nearer.
      for (let k = 1; k < Math.min(c.footprint.length, c.size + 26); k++) {
        const t = c.footprint[k], o = owner[t];
        if (o === id) continue;
        if (k >= c.size && (o < 0 || cities.some(q => q !== c && owner[q.y * size + q.x] === o && Math.hypot(q.x - t % size, q.y - ((t / size) | 0)) <= Math.hypot(c.x - t % size, c.y - ((t / size) | 0)) + (q.fort ? 0 : 2)))) continue;
        if (o >= 0 && (atWar(state, id) || state.wars.has(pairKey(id, o)))) continue;
        if (o >= 0 && (nations[o].capital.y * size + nations[o].capital.x === t || centers.has(t))) continue; // never take another nation's capital or city center
        owner[t] = id;
      }
      if (!c.warYear || state.year - c.warYear > 8) { // war is far away: the town recovers
        c.damage = Math.max(0, c.damage - 0.05);
        if (c.ruins.size && Math.random() < 0.5) c.ruins.delete(c.ruins.keys().next().value);
        if (c.damage === 0) c.devastated = false;
      }
    }
  }
  for (const c of lost) abandonCity(world, state, c);
  assignCapitals(state);
  // Cities of one nation whose built-up areas meet can grow together into a metropolis
  for (const [id, list] of byNation) {
    let merged = false;
    for (let i = 0; i < list.length && !merged; i++)
      for (let j = i + 1; j < list.length && !merged; j++) {
        const a = list[i], b = list[j];
        if (a.castle || b.castle || a.decline || b.decline || a.size < 10 || b.size < 10 || Math.hypot(a.x - b.x, a.y - b.y) > 40 || !citiesTouch(a, b, size)) continue;
        if (Math.random() < 0.3) { mergeCityPair(world, state, a, b); merged = true; }
      }
  }
}
