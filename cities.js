// Cities (terrain-shaped, sized by population/industry/land), harbors, ships and colony expeditions
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const WAR_TYPES = ['galleon', 'longship', 'sloop'], TRADE_TYPES = ['cog', 'caravel', 'sloop'];
function makeShip(state, props) {
  state.shipId = (state.shipId || 0) + 1;
  const id = state.shipId;
  return Object.assign({ id, type: (props.kind === 'trade' ? TRADE_TYPES : WAR_TYPES)[id % 3] }, props);
}
const MIN_SEA = 250; // water bodies smaller than this are lakes: no ports, no ships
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
function cityIndustry(world, x, y, port) {
  const size = world.size, R = 6, score = new Array(8).fill(0);
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || dx * dx + dy * dy > R * R) continue;
      const r = world.res[ny * size + nx];
      if (r) score[r] += RES_VALUE[r];
    }
  let best = 'Crafts', bv = 3;
  for (let r = 1; r < 8; r++) if (score[r] > bv) { bv = score[r]; best = RES_NAMES[r]; }
  if (port && bv < 12) best = 'Trade';
  return best;
}

// City footprint: spreads like water over the cheapest land (flat ground, along rivers and coasts),
// avoiding mountains and forests, with noise for irregular edges. Returned in growth order.
const FOOT_COST = { [T.BEACH]: 1, [T.PLAIN]: 1, [T.FOREST]: 1.8, [T.DESERT]: 1.6, [T.MOUNTAIN]: 4.5, [T.SNOW]: 5 };
function buildFootprint(world, x, y, maxTiles) {
  const size = world.size, noise = makeNoise(world.seed + 7000 + y * 311 + x);
  // each city is stretched along its own random direction, so no two shapes are alike
  const ang = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 * Math.PI, ex = 1 + 0.5 * Math.cos(ang), ey = 1 + 0.5 * Math.sin(ang);
  const heap = new MinHeap(), best = new Map(), done = new Set(), out = [], from = new Map();
  const start = y * size + x;
  heap.push(0, start); best.set(start, 0);
  while (heap.size && out.length < maxTiles) {
    const key = heap.k[0], i = heap.pop();
    if (done.has(i)) continue;
    done.add(i); out.push(i);
    const cx = i % size, cy = (i / size) | 0;
    for (const [dx, dy] of DIRS8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (done.has(j) || isWater(world, nx, ny) || world.river[j]) continue;
      let c = (FOOT_COST[world.tiles[ny][nx]] || 4) * Math.hypot(dx * ex, dy * ey);
      if (riverNear(world, nx, ny, 1) > 0) c *= 0.6;
      if (touchesWater(world, nx, ny)) c *= 0.75;
      c += fbm(noise, nx * 0.2, ny * 0.2, 2) * 1.6;
      const g = key + c;
      if (!best.has(j) || g < best.get(j)) { best.set(j, g); from.set(j, i); heap.push(g, j); }
    }
  }
  return { tiles: out, parents: out.map(t => (from.has(t) ? from.get(t) : -1)) }; // parents = the road each tile hangs on
}

// What kind of building stands on footprint tile k
function pickKind(world, city, k) {
  const size = world.size, t = city.footprint[k], x = t % size, y = (t / size) | 0, h = hash(t), n = city.footprint.length;
  if (k === 0) return 'center';
  if (k === 1) return 'market';
  if (k === 2 && n >= 12) return 'church';
  if (k === 5 && n >= 25) return 'tower';
  if (city.dock && touchesWater(world, x, y)) return (h & 1) ? 'warehouse' : 'house';
  if (k > n * 0.78 && n >= 16) return 'farm';
  if ((h & 15) === 3 && n >= 20) return 'longhouse';
  if ((h & 31) === 7 && n >= 30) return 'windmill';
  return 'house';
}

// Water tiles near the dock where ships can be moored
function findBerths(world, dock) {
  if (!dock) return [];
  const size = world.size, out = [];
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const nx = dock.x + dx, ny = dock.y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny)) out.push({ x: nx, y: ny, d: dx * dx + dy * dy });
    }
  return out.sort((a, b) => a.d - b.d).slice(0, 10);
}

function addCity(world, state, x, y, level) {
  // Never stack a second city on top of an existing one
  const dup = state.cities.find(c => Math.hypot(c.x - x, c.y - y) < 10);
  if (dup) { dup.level = Math.max(dup.level, level); return dup; }
  const fp = buildFootprint(world, x, y, 90);
  const city = {
    x, y, level, born: state.year, footprint: fp.tiles, parents: fp.parents,
    dock: findDock(world, x, y), suit: citySuit(world, x, y), size: level >= 3 ? 10 : 4, pop: 0,
    ruins: new Map(), damage: 0,
  };
  city.industry = cityIndustry(world, x, y, !!city.dock);
  city.kinds = city.footprint.map((t, k) => pickKind(world, city, k));
  city.berths = findBerths(world, city.dock);
  state.cities.push(city);
  return city;
}

// City population = a share of the nation's people, weighted by rank, harbor, land quality and industry.
// The built-up area (size, in tiles) follows the population but is limited by the land available.
function updateCities(world, state) {
  const { nations, owner, cities, size } = state;
  const byNation = new Map();
  for (const c of cities) {
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    if (!byNation.has(id)) byNation.set(id, []);
    byNation.get(id).push(c);
  }
  for (const [id, list] of byNation) {
    const n = nations[id];
    if (n.pop === undefined) continue;
    let total = 0;
    for (const c of list) {
      c.w = (c.level >= 3 ? 2.2 : c.level === 2 ? 1.3 : 1) * (c.dock ? 1.25 : 1) * (0.6 + c.suit / 60) * (IND_FACTOR[c.industry] || 1) * (1 - 0.6 * (c.damage || 0));
      total += c.w;
    }
    for (const c of list) {
      c.pop = n.pop * 100 * 0.6 * c.w / total; // about 60% of people live in cities
      const room = Math.round(4 + c.suit * 0.8); // poor land cannot hold a big city
      const want = Math.max(3, Math.min(c.footprint.length, Math.round(Math.sqrt(c.pop / 40)), room));
      c.size += Math.sign(want - c.size); // grows or shrinks one tile at a time
      if (!c.warYear || state.year - c.warYear > 8) { // war is far away: the town recovers
        c.damage = Math.max(0, c.damage - 0.05);
        if (c.ruins.size && Math.random() < 0.5) c.ruins.delete(c.ruins.keys().next().value);
        if (c.damage === 0) c.devastated = false;
      }
    }
  }
}

// New cities: pick the best of several candidates. Far from other cities is good,
// being near a river is a big bonus (and allows cities to sit closer together).
function growCities(world, state) {
  const { nations, owner, cities, size } = state, rnd = Math.random;
  for (const n of nations) {
    if (n.tiles === 0) continue;
    const mine = cities.filter(c => owner[c.y * size + c.x] === n.id).length;
    if (mine >= Math.min(12, 1 + Math.floor(n.tiles / 350))) continue;
    const wantPort = rnd() < 0.5;
    let best = null, bestScore = -Infinity, found = 0;
    for (let t = 0; t < 250 && found < 25; t++) {
      const i = Math.floor(rnd() * size * size);
      if (owner[i] !== n.id || world.river[i]) continue;
      const x = i % size, y = (i / size) | 0, terr = world.tiles[y][x];
      if (!(terr === T.PLAIN || terr === T.BEACH || terr === T.FOREST)) continue;
      const rv = riverNear(world, x, y, 3);
      let near = Infinity;
      for (const c of cities) near = Math.min(near, Math.hypot(c.x - x, c.y - y));
      if (near < (rv > 0 ? 12 : 20)) continue;
      if (wantPort && !findDock(world, x, y)) continue;
      found++;
      const score = Math.min(near, 45) + Math.min(rv, 8) * 3 + rnd() * 5;
      if (score > bestScore) { bestScore = score; best = { x, y }; }
    }
    if (best) addCity(world, state, best.x, best.y, 1);
  }
}

// Shortest water route between two docks (list of tile indexes, start included)
function seaPath(world, from, to) {
  const size = world.size, N = size * size, start = from.y * size + from.x, goal = to.y * size + to.x;
  const prev = new Int32Array(N).fill(-1), queue = new Int32Array(N);
  let qh = 0, qt = 0;
  prev[start] = start; queue[qt++] = start;
  if (start === goal) return [start];
  while (qh < qt) {
    const i = queue[qh++], x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (prev[j] !== -1 || !isWater(world, nx, ny)) continue;
      prev[j] = i;
      if (j === goal) {
        const path = [j];
        for (let k = j; k !== start; k = prev[k]) path.push(prev[k]);
        return path.reverse();
      }
      queue[qt++] = j;
    }
  }
  return null;
}

// Nations with ports on the same sea sometimes open sea trade routes
function seaTrade(world, state, ports) {
  const ids = [...ports.keys()], { nations, size } = state;
  if (ids.length < 2) return;
  const a = ids[Math.floor(Math.random() * ids.length)], b = ids[Math.floor(Math.random() * ids.length)];
  if (a === b) return;
  const key = pairKey(a, b);
  if (state.trades.has(key) || state.wars.has(key)) return;
  const comps = id => ports.get(id).map(c => world.waterComp[c.dock.y * size + c.dock.x]);
  const cb = comps(b);
  if (!comps(a).some(c => cb.includes(c))) return;
  state.trades.add(key);
  logEvent(state, `${nations[a].name} and ${nations[b].name} open sea trade routes`);
}

function arrive(state, s) {
  const me = state.nations[s.nation], other = state.nations[s.partner];
  if (me.tiles === 0 || other.tiles === 0 || !state.trades.has(pairKey(s.nation, s.partner))) { s.dead = true; return; }
  me.gold += 60; other.gold += 60;
  state.voyages = (state.voyages || 0) + 1;
  s.path.reverse(); s.i = 0; // sail back
}

// A free, buildable spot on the coast of a real sea, far from every nation, that a port of ours can reach
function findColonySite(world, state, ports) {
  const { owner, size } = state, rnd = Math.random;
  for (let t = 0; t < 300; t++) {
    const i = Math.floor(rnd() * size * size);
    if (owner[i] !== -1 || world.river[i]) continue;
    const x = i % size, y = (i / size) | 0, terr = world.tiles[y][x];
    if (!(terr === T.PLAIN || terr === T.BEACH || terr === T.FOREST || terr === T.DESERT)) continue;
    let crowded = false;
    for (let dy = -6; dy <= 6 && !crowded; dy++)
      for (let dx = -6; dx <= 6; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < size && ny < size && owner[ny * size + nx] >= 0) { crowded = true; break; }
      }
    if (crowded) continue;
    let wx = -1, wy = -1;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny) &&
          world.waterSize[world.waterComp[ny * size + nx]] >= MIN_SEA) { wx = nx; wy = ny; break; }
    }
    if (wx < 0) continue;
    const comp = world.waterComp[wy * size + wx];
    const cand = ports.filter(c => world.waterComp[c.dock.y * size + c.dock.x] === comp);
    if (!cand.length) continue;
    const from = cand[Math.floor(rnd() * cand.length)].dock;
    const path = seaPath(world, from, { x: wx, y: wy });
    if (path && path.length < 160) return { from, path, target: i };
  }
  return null;
}

// A coast tile on our own land (or our colony's) where a new port city fits, reachable from one of our ports
function findPortSite(world, state, ports, n) {
  const { owner, size, cities } = state, rnd = Math.random;
  const mine = (id) => id === n.id || (id >= 0 && state.vassals.get(id)?.lord === n.id);
  for (let t = 0; t < 300; t++) {
    const i = Math.floor(rnd() * size * size);
    if (!mine(owner[i]) || world.river[i]) continue;
    const x = i % size, y = (i / size) | 0, terr = world.tiles[y][x];
    if (!(terr === T.PLAIN || terr === T.BEACH || terr === T.FOREST)) continue;
    if (cities.some(c => Math.hypot(c.x - x, c.y - y) < 14)) continue;
    const dock = findDock(world, x, y);
    if (!dock) continue;
    const comp = world.waterComp[dock.y * size + dock.x];
    const cand = ports.filter(c => world.waterComp[c.dock.y * size + c.dock.x] === comp);
    if (!cand.length) continue;
    const from = cand[Math.floor(rnd() * cand.length)].dock;
    const path = seaPath(world, from, dock);
    if (path && path.length < 160) return { from, path, target: i, port: true };
  }
  return null;
}

// The fleet lands: the nation claims a patch of free land around the landing spot and founds a city
function settle(world, state, s) {
  const { owner, religion, size, nations } = state, rnd = Math.random;
  const n = nations[s.nation], t = s.mission.target;
  s.mission = null;
  s.path = s.path.slice().reverse(); s.i = 0; // then sail home
  if (n.tiles === 0) return;
  const sx = t % size, sy = (t / size) | 0, holder = owner[t];
  if (holder >= 0) { // already owned: fine if it is our own land or our colony's, and we can build a port city there
    const ours = holder === n.id || state.vassals.get(holder)?.lord === n.id;
    if (!ours) { logEvent(state, `${n.name}'s settlers find the land taken by ${nations[holder].name} and sail home`); return; }
    const before = state.cities.length;
    addCity(world, state, sx, sy, 1);
    logEvent(state, state.cities.length > before
      ? `${n.name} founds a new port city on ${holder === n.id ? 'its own' : `its colony ${nations[holder].name}'s`} coast`
      : `${n.name}'s settlers reinforce an existing city`);
    return;
  }
  const want = 35 + Math.floor(rnd() * 30);
  const heap = new MinHeap(), seen = new Set([t]);
  heap.push(0, t);
  let count = 0;
  while (heap.size && count < want) {
    const i = heap.pop();
    owner[i] = n.id; religion[i] = n.religion; count++;
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (seen.has(j) || owner[j] !== -1 || isWater(world, nx, ny)) continue;
      seen.add(j);
      heap.push(Math.hypot(nx - sx, ny - sy) + rnd() * 2.5, j);
    }
  }
  addCity(world, state, sx, sy, 1);
  logEvent(state, `${n.name} founds a settlement overseas (${count} tiles)`);
}

// An enemy coast tile that one of our ports can reach by sea (not right next to the enemy capital)
function findLandingSite(world, state, ports, enemy) {
  const { owner, size, nations } = state, rnd = Math.random, cap = nations[enemy].capital;
  for (let t = 0; t < 300; t++) {
    const i = Math.floor(rnd() * size * size);
    if (owner[i] !== enemy || world.river[i]) continue;
    const x = i % size, y = (i / size) | 0;
    if (Math.hypot(x - cap.x, y - cap.y) < 5) continue;
    let wx = -1, wy = -1;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny) &&
          world.waterSize[world.waterComp[ny * size + nx]] >= MIN_SEA) { wx = nx; wy = ny; break; }
    }
    if (wx < 0) continue;
    const comp = world.waterComp[wy * size + wx];
    const cand = ports.filter(c => world.waterComp[c.dock.y * size + c.dock.x] === comp);
    if (!cand.length) continue;
    const from = cand[Math.floor(rnd() * cand.length)].dock;
    const path = seaPath(world, from, { x: wx, y: wy });
    if (path && path.length < 220) return { from, path, target: i };
  }
  return null;
}

// The army goes ashore: a beachhead of enemy tiles around the landing spot now belongs to us and cannot be
// thrown back for a while. From here the normal border war goes on (the beachhead is a new front).
function landArmy(world, state, s) {
  const { owner, religion, size, nations } = state, rnd = Math.random;
  const n = nations[s.nation], enemy = s.invasion.enemy;
  let t = s.invasion.target;
  s.invasion = null;
  s.path = s.path.slice().reverse(); s.i = 0; // then sail home
  if (n.tiles === 0 || nations[enemy].tiles === 0 || !state.wars.has(pairKey(s.nation, enemy))) {
    logEvent(state, `${n.name}'s invasion fleet turns back: the war with ${nations[enemy].name} is over`);
    return;
  }
  if (owner[t] !== enemy) { // the planned spot changed hands: use the nearest enemy land around the ship
    let best = Infinity;
    t = -1;
    for (let dy = -6; dy <= 6; dy++)
      for (let dx = -6; dx <= 6; dx++) {
        const nx = s.x + dx, ny = s.y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (owner[j] === enemy && dx * dx + dy * dy < best) { best = dx * dx + dy * dy; t = j; }
      }
    if (t < 0) { logEvent(state, `${n.name}'s invasion fleet finds no enemy shore in reach and turns back`); return; }
  }
  const want = clamp(Math.floor(n.army / 800), 12, 60), sx = t % size, sy = (t / size) | 0;
  const heap = new MinHeap(), seen = new Set([t]);
  heap.push(0, t);
  let count = 0;
  while (heap.size && count < want) {
    const i = heap.pop();
    owner[i] = n.id; religion[i] = n.religion; count++;
    state.holdUntil.set(i, state.year + 12);
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (seen.has(j) || owner[j] !== enemy) continue;
      seen.add(j);
      heap.push(Math.hypot(nx - sx, ny - sy) + rnd() * 2, j);
    }
  }
  for (let k = 0; k < 3; k++) pushEffect(state, sx + 0.5 + (k - 1) * 0.7, sy + 0.5 + (k % 2) * 0.4, 'boom');
  logEvent(state, `${n.name} lands an army on the shores of ${nations[enemy].name} (${count} tiles taken)`);
}

// A ship belongs to a home port. When that city falls to another nation, the fleet moves to another port of
// its own nation on the same sea (merchants get a new route). Without any such port, the ships are lost.
function relocateShips(world, state, ports) {
  const { owner, size, nations } = state, lost = new Map();
  for (const s of state.ships) {
    const home = s.city || (s.city = state.cities.find(c => c.dock && c.dock.x === s.home.x && c.dock.y === s.home.y));
    if (home && owner[home.y * size + home.x] === s.nation) continue;
    const comp = world.waterComp[s.home.y * size + s.home.x];
    const options = (ports.get(s.nation) || []).filter(c => c !== home && world.waterComp[c.dock.y * size + c.dock.x] === comp);
    if (!options.length) { s.dead = true; lost.set(s.nation, (lost.get(s.nation) || 0) + 1); continue; }
    let best = options[0], bd = Infinity;
    for (const c of options) { const d = Math.hypot(c.x - s.x, c.y - s.y); if (d < bd) { bd = d; best = c; } }
    s.city = best; s.home = best.dock;
    if (s.mission || s.invasion) continue; // an expedition finishes its job first
    s.x = best.dock.x; s.y = best.dock.y; s.path = null;
    if (s.kind === 'trade') {
      const dest = (ports.get(s.partner) || []).filter(c => world.waterComp[c.dock.y * size + c.dock.x] === comp);
      const d = dest.length ? dest[Math.floor(Math.random() * dest.length)] : null, path = d ? seaPath(world, best.dock, d.dock) : null;
      if (path) { s.path = path; s.i = 0; } else s.dead = true;
    }
  }
  for (const [id, n] of lost) logEvent(state, `${nations[id].name} loses ${n} ship${n > 1 ? 's' : ''} with its last harbor on that sea`);
  state.ships = state.ships.filter(s => !s.dead);
}

function stepShips(world, state) {
  const { nations, owner, cities, size } = state, rnd = Math.random;
  state.ships = state.ships.filter(s => nations[s.nation].tiles > 0);
  let ships = state.ships;
  const ports = new Map(), warCount = new Map(), merchCount = new Map(), colonizing = new Set();
  for (const c of cities) {
    if (!c.dock) continue;
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    if (!ports.has(id)) ports.set(id, []);
    ports.get(id).push(c);
  }
  relocateShips(world, state, ports);
  ships = state.ships;
  for (const s of ships) {
    if (s.mission) colonizing.add(s.nation);
    const m = s.kind === 'trade' ? merchCount : warCount;
    const k = s.kind === 'trade' ? s.nation + '>' + s.partner : s.nation;
    m.set(k, (m.get(k) || 0) + 1);
  }

  if (state.year % 10 === 0 && rnd() < 0.5) seaTrade(world, state, ports);

  if (ships.length < 120) {
    // Ports build war ships; nations at war build more
    for (const n of nations) {
      const p = ports.get(n.id);
      if (!p) continue;
      const want = Math.min(6, p.length + 1) + (atWar(state, n.id) ? 2 : 0);
      if ((warCount.get(n.id) || 0) < want && rnd() < 0.03) {
        const c = p[Math.floor(rnd() * p.length)];
        ships.push(makeShip(state, { kind: 'war', nation: n.id, x: c.dock.x, y: c.dock.y, home: c.dock }));
      }
    }
    // Merchant ships sail between the ports of trading partners
    for (const key of state.trades) {
      for (const [from, to] of [pairIds(key), pairIds(key).reverse()]) {
        const pf = ports.get(from), pt = ports.get(to);
        if (!pf || !pt || merchCount.get(from + '>' + to) || rnd() > 0.05) continue;
        for (let t = 0; t < 8; t++) {
          const c = pf[Math.floor(rnd() * pf.length)], d = pt[Math.floor(rnd() * pt.length)];
          if (world.waterComp[c.dock.y * size + c.dock.x] !== world.waterComp[d.dock.y * size + d.dock.x]) continue;
          const path = seaPath(world, c.dock, d.dock);
          if (path) ships.push(makeShip(state, { kind: 'trade', nation: from, partner: to, x: c.dock.x, y: c.dock.y, home: c.dock, path, i: 0 }));
          break;
        }
      }
    }
    // Colony expeditions: a war ship carries settlers to land nobody owns yet
    for (const n of nations) {
      const p = ports.get(n.id);
      if (!p || n.gold < spend(state, 400, n.id) || n.tiles < 150 || colonizing.has(n.id) || rnd() > 0.004) continue;
      const site = (rnd() < 0.5 ? findPortSite(world, state, p, n) : null) || findColonySite(world, state, p);
      if (!site) continue;
      n.gold -= spend(state, 200, n.id);
      ships.push(makeShip(state, { kind: 'war', nation: n.id, x: site.from.x, y: site.from.y, home: site.from, path: site.path, i: 0, mission: { target: site.target } }));
      logEvent(state, site.port ? `${n.name} sends builders to found a new port city` : `${n.name} sends a fleet with settlers toward unclaimed land`);
    }
  }

  // Invasions: war ships carry an army across the sea and land it on the enemy's coast. This is how
  // island nations can be attacked (and can attack). Sea wars launch fleets quickly; land wars only now and then.
  if (ships.length < 120) {
    const invading = new Set(ships.filter(x => x.invasion).map(x => x.nation + '>' + x.invasion.enemy));
    for (const key of state.wars) {
      const [a, b] = pairIds(key), sea = state.seaWars.has(key);
      for (const [x, y] of [[a, b], [b, a]]) {
        const nx = nations[x], p = ports.get(x);
        if (!p || nx.gold < spend(state, 200, x) || nx.tiles < 100 || nations[y].tiles === 0 || invading.has(x + '>' + y) || rnd() > (sea ? 0.03 : 0.004)) continue;
        const site = findLandingSite(world, state, p, y);
        if (!site) continue;
        nx.gold -= spend(state, 150, x);
        invading.add(x + '>' + y);
        ships.push(makeShip(state, { kind: 'war', nation: x, x: site.from.x, y: site.from.y, home: site.from, path: site.path, i: 0, invasion: { target: site.target, enemy: y } }));
        logEvent(state, `${nx.name} sends an invasion fleet toward ${nations[y].name}`);
      }
    }
  }

  for (const s of ships) {
    if (s.path) { // merchants, and war ships carrying settlers (or sailing home), follow a fixed route
      if (rnd() > 0.7) continue;
      if (s.i < s.path.length - 1) { s.i++; const j = s.path[s.i]; s.x = j % size; s.y = (j / size) | 0; }
      if (s.i >= s.path.length - 1) {
        if (s.kind === 'trade') arrive(state, s);
        else if (s.mission) settle(world, state, s);
        else if (s.invasion) landArmy(world, state, s);
        else s.path = null; // back home
      }
      continue;
    }
    // War ships: hunt the nearest enemy ship, otherwise wander near home
    if (rnd() > 0.6) continue;
    let tgt = null, best = 70 * 70;
    for (const o of ships) {
      if (o.nation === s.nation || !state.wars.has(pairKey(s.nation, o.nation))) continue;
      const d = (o.x - s.x) ** 2 + (o.y - s.y) ** 2;
      if (d < best) { best = d; tgt = o; }
    }
    let bx = s.x, by = s.y, bs = Infinity;
    for (const [dx, dy] of DIRS8) {
      const nx = s.x + dx, ny = s.y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || !isWater(world, nx, ny)) continue;
      let score;
      if (tgt) score = (tgt.x - nx) ** 2 + (tgt.y - ny) ** 2 + rnd() * 8;
      else { const dh = Math.hypot(s.home.x - nx, s.home.y - ny); score = (dh > 25 ? dh * dh : 0) + rnd() * 30; }
      if (score < bs) { bs = score; bx = nx; by = ny; }
    }
    s.x = bx; s.y = by;
  }

  // Naval battles. War ships beat merchants most of the time; two merchants never fight.
  for (let i = 0; i < ships.length; i++) {
    const a = ships[i];
    if (a.dead) continue;
    for (let j = i + 1; j < ships.length; j++) {
      const b = ships[j];
      if (b.dead || a.nation === b.nation || !state.wars.has(pairKey(a.nation, b.nation))) continue;
      if (a.kind === 'trade' && b.kind === 'trade') continue;
      if (Math.abs(a.x - b.x) > 2 || Math.abs(a.y - b.y) > 2) continue;
      let aWins = rnd() < 0.5;
      if (a.kind === 'trade') aWins = rnd() < 0.15;
      else if (b.kind === 'trade') aWins = rnd() < 0.85;
      const [w, l] = aWins ? [a, b] : [b, a];
      l.dead = true;
      // the visual battle (many ships, cannon fire, a sinking) is just decoration for this result
      pushEffect(state, (a.x + b.x) / 2 + 0.5, (a.y + b.y) / 2 + 0.5, 'naval', { win: w.nation, lose: l.nation, nw: clamp(2 + (warCount.get(w.nation) || 0), 3, 12), nl: clamp(2 + (warCount.get(l.nation) || 0), 3, 12), lkind: l.kind });
      nations[w.nation].gold += (l.kind === 'trade' ? 80 : 150);
      logEvent(state, `Naval battle: ${nations[w.nation].name} sinks a ${nations[l.nation].name} ${l.kind === 'trade' ? 'merchant' : 'war'} ship${l.mission ? ' carrying settlers' : l.invasion ? ' carrying an army' : ''}`);
      break;
    }
  }
  state.ships = ships.filter(s => !s.dead);
}

function stepCities(world, state) {
  if (state.year % 5 === 0) growCities(world, state);
  if (state.year % 4 === 0) updateCities(world, state);
  stepShips(world, state);
}
