// Cities, harbors and ships (war ships, merchant ships, naval battles)
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const MIN_SEA = 250; // water bodies smaller than this are lakes: no ports, no ships
const isWater = (world, x, y) => { const t = world.tiles[y][x]; return t === T.DEEP || t === T.SHALLOW; };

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

// A city gets a ring of house tiles; a city next to a real sea gets a dock (harbor)
function addCity(world, state, x, y, level) {
  // Never stack a second city on top of an existing one
  const dup = state.cities.find(c => Math.hypot(c.x - x, c.y - y) < 10);
  if (dup) { dup.level = Math.max(dup.level, level); return dup; }
  const size = world.size, R = level >= 3 ? 5 : 3, houses = [];
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || (!dx && !dy) || dx * dx + dy * dy > R * R) continue;
      if (isWater(world, nx, ny) || world.river[ny * size + nx]) continue;
      houses.push(ny * size + nx);
    }
  for (let i = houses.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [houses[i], houses[j]] = [houses[j], houses[i]];
  }
  const city = { x, y, level, born: state.year - (level >= 3 ? 40 : 0), houses: houses.slice(0, 30), dock: findDock(world, x, y) };
  state.cities.push(city);
  return city;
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

function stepShips(world, state) {
  const { nations, owner, cities, size } = state, rnd = Math.random;
  state.ships = state.ships.filter(s => nations[s.nation].tiles > 0);
  const ships = state.ships;
  const ports = new Map(), warCount = new Map(), merchCount = new Map();
  for (const c of cities) {
    if (!c.dock) continue;
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    if (!ports.has(id)) ports.set(id, []);
    ports.get(id).push(c);
  }
  for (const s of ships) {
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
        ships.push({ kind: 'war', nation: n.id, x: c.dock.x, y: c.dock.y, home: c.dock });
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
          if (path) ships.push({ kind: 'trade', nation: from, partner: to, x: c.dock.x, y: c.dock.y, home: c.dock, path, i: 0 });
          break;
        }
      }
    }
  }

  for (const s of ships) {
    if (s.kind === 'trade') {
      if (rnd() > 0.7) continue;
      if (s.i < s.path.length - 1) { s.i++; const j = s.path[s.i]; s.x = j % size; s.y = (j / size) | 0; }
      if (s.i >= s.path.length - 1) arrive(state, s);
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
      nations[w.nation].gold += l.kind === 'trade' ? 80 : 150;
      logEvent(state, `Naval battle: ${nations[w.nation].name} sinks a ${nations[l.nation].name} ${l.kind === 'trade' ? 'merchant' : 'war'} ship`);
      break;
    }
  }
  state.ships = ships.filter(s => !s.dead);
}

function stepCities(world, state) {
  if (state.year % 5 === 0) growCities(world, state);
  stepShips(world, state);
}
