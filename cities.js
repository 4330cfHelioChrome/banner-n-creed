// Cities, harbors and ships (naval battles)
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const isWater = (world, x, y) => { const t = world.tiles[y][x]; return t === T.DEEP || t === T.SHALLOW; };

// A city gets a ring of house tiles; a city next to the sea gets a dock (harbor) on a water tile
function addCity(world, state, x, y, level) {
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
  let dock = null;
  for (const [dx, dy] of DIRS8) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny)) { dock = { x: nx, y: ny }; break; }
  }
  const city = { x, y, level, born: state.year - (level >= 3 ? 40 : 0), houses: houses.slice(0, 30), dock };
  state.cities.push(city);
  return city;
}

// Nations found new cities as they grow; about half of them on the coast (ports)
function growCities(world, state) {
  const { nations, owner, cities, size } = state;
  for (const n of nations) {
    if (n.tiles === 0) continue;
    const mine = cities.filter(c => owner[c.y * size + c.x] === n.id).length;
    if (mine >= Math.min(12, 1 + Math.floor(n.tiles / 350))) continue;
    const wantPort = Math.random() < 0.5;
    for (let t = 0; t < 120; t++) {
      const i = Math.floor(Math.random() * size * size);
      if (owner[i] !== n.id) continue;
      const x = i % size, y = (i / size) | 0, terr = world.tiles[y][x];
      if (world.river[i] || !(terr === T.PLAIN || terr === T.BEACH || terr === T.FOREST)) continue;
      if (cities.some(c => Math.hypot(c.x - x, c.y - y) < 14)) continue;
      const c = addCity(world, state, x, y, 1);
      if (wantPort && !c.dock) { cities.pop(); continue; }
      break;
    }
  }
}

function stepShips(world, state) {
  const { nations, owner, cities, size } = state, rnd = Math.random;
  state.ships = state.ships.filter(s => nations[s.nation].tiles > 0);
  const ships = state.ships;
  const ports = new Map(), count = new Map();
  for (const c of cities) {
    if (!c.dock) continue;
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    if (!ports.has(id)) ports.set(id, []);
    ports.get(id).push(c);
  }
  for (const s of ships) count.set(s.nation, (count.get(s.nation) || 0) + 1);

  // Ports build ships; nations at war build more
  if (ships.length < 90)
    for (const n of nations) {
      const p = ports.get(n.id);
      if (!p) continue;
      const want = Math.min(6, p.length + 1) + (atWar(state, n.id) ? 2 : 0);
      if ((count.get(n.id) || 0) < want && rnd() < 0.03) {
        const c = p[Math.floor(rnd() * p.length)];
        ships.push({ nation: n.id, x: c.dock.x, y: c.dock.y, home: c.dock });
      }
    }

  // Movement: hunt the nearest enemy ship, otherwise wander near home
  for (const s of ships) {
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

  // Naval battles: enemy ships of nations at war that meet fight, the loser sinks
  for (let i = 0; i < ships.length; i++) {
    const a = ships[i];
    if (a.dead) continue;
    for (let j = i + 1; j < ships.length; j++) {
      const b = ships[j];
      if (b.dead || a.nation === b.nation || !state.wars.has(pairKey(a.nation, b.nation))) continue;
      if (Math.abs(a.x - b.x) > 2 || Math.abs(a.y - b.y) > 2) continue;
      const [w, l] = rnd() < 0.5 ? [a, b] : [b, a];
      l.dead = true;
      nations[w.nation].gold += 150;
      logEvent(state, `Naval battle: ${nations[w.nation].name} sinks a ${nations[l.nation].name} ship`);
      break;
    }
  }
  state.ships = ships.filter(s => !s.dead);
}

function stepCities(world, state) {
  if (state.year % 5 === 0) growCities(world, state);
  stepShips(world, state);
}
