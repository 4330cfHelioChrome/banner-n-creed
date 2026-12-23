// economy.js: the economy of cities (goods, prices, income), trade between cities by land, sea and river,
// roads between cities, and caravans. A nation's wealth, people and army are sums over its cities.
const TAX = 0.35; // share of city income that goes to the nation's treasury; the city keeps the rest
const FOOD_RES = [1, 3, 4]; // Fish, Grain, Cattle

// What a city's people use up each year, and the stock level a city likes to keep
function cityDemand(c) {
  const d = new Array(8).fill(0), p = c.pop;
  for (const r of FOOD_RES) d[r] = p / 60000;
  d[2] = d[5] = p / 150000;   // timber, iron
  d[6] = d[7] = p / 300000;   // gold, spice
  return d;
}
const stockTarget = (c, r) => Math.max(2, cityDemand(c)[r] * 6);

// Local price of a good: scarce goods cost up to 1.8x, plentiful ones 1.0x
function cityPrice(c, r) {
  const ratio = clamp(c.stock[r] / stockTarget(c, r), 0, 2);
  return RES_VALUE[r] * 12 * (1.8 - 0.4 * ratio);
}
function foodSatisfaction(c) {
  let have = 0, need = 0;
  for (const r of FOOD_RES) { have += c.stock[r]; need += stockTarget(c, r); }
  return clamp(have / Math.max(1, need), 0, 1);
}

// Production follows the resources around the city and the people who work them; stock changes by
// production minus what the people use; income = taxes on people and trade + the value of what is produced.
function updateCityEconomy(world, state, c, dt) {
  const labor = clamp(c.pop / 15000, 0.1, 1.5), d = cityDemand(c);
  let value = 0;
  for (let r = 1; r < 8; r++) {
    const p = c.resCount[r] * 0.4 * labor * (RES_NAMES[r] === c.industry ? 1.3 : 1);
    c.prod[r] = p;
    value += p * RES_VALUE[r] * 12 * 0.5;
    c.stock[r] = clamp(c.stock[r] + (p - d[r]) * dt, 0, 80);
  }
  c.income = (c.pop * 0.0015 * (IND_FACTOR[c.industry] || 1) * (c.capital ? 1.3 : 1) + value) * (1 - 0.6 * (c.damage || 0));
}

// Two cities swap goods: each sells what it has in surplus to the other if that one is short of it, at the
// average of the two local prices, and the buyer can only pay what it has. Used by ships, caravans and river boats.
function exchangeGoods(a, b) {
  let moved = 0;
  for (let r = 1; r < 8; r++) {
    const sa = a.stock[r] - stockTarget(a, r), sb = b.stock[r] - stockTarget(b, r);
    let from, to, q;
    if (sa > 1 && sb < -0.5) { from = a; to = b; q = Math.min(sa, -sb, 15); }
    else if (sb > 1 && sa < -0.5) { from = b; to = a; q = Math.min(sb, -sa, 15); }
    else continue;
    const price = (cityPrice(from, r) + cityPrice(to, r)) / 2;
    q = Math.min(q, to.gold / price);
    if (q <= 0.1) continue;
    from.stock[r] -= q; to.stock[r] += q; to.gold -= q * price; from.gold += q * price;
    moved += q;
  }
  return moved;
}

// ---------- roads between cities ----------
const ROAD_COST = { [T.BEACH]: 1, [T.PLAIN]: 1, [T.FOREST]: 1.6, [T.DESERT]: 1.4, [T.MOUNTAIN]: 4, [T.SNOW]: 5 };
function landPath(world, state, a, b) {
  const size = world.size, start = a.y * size + a.x, goal = b.y * size + b.x;
  const heap = new MinHeap(), best = new Map([[start, 0]]), from = new Map(), done = new Set();
  heap.push(0, start);
  for (let n = 0; heap.size && n < 14000; n++) {
    const key = heap.k[0], i = heap.pop();
    if (done.has(i)) continue;
    done.add(i);
    if (i === goal) { const path = [i]; for (let k = i; from.has(k); k = from.get(k)) path.push(from.get(k)); return path.reverse(); }
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (done.has(j) || isWater(world, nx, ny)) continue;
      if (j !== goal && state.wallBlock && state.wallBlock.has(j)) continue; // walls: roads only pass through gates
      let c = ROAD_COST[world.tiles[ny][nx]] || 3;
      if (world.river[j]) c += 6;                 // crossing a river needs a bridge
      if (state.roadTiles.has(j)) c *= 0.4;       // existing roads are cheap to reuse, so roads form a network
      const g = key + c;
      if (!best.has(j) || g < best.get(j)) { best.set(j, g); from.set(j, i); heap.push(g, j); }
    }
  }
  return null;
}

// Cities of one nation, or of two nations that trade, get a road between them (at most 3 per city)
function buildRoutes(world, state) {
  const { cities, owner, size } = state, rnd = Math.random;
  if (cities.length < 2) return;
  for (let t = 0; t < 8; t++) {
    const a = cities[(rnd() * cities.length) | 0], b = cities[(rnd() * cities.length) | 0];
    if (a === b || a.pop < 4000 || b.pop < 4000) continue;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d < 8 || d > 70) continue;
    if (state.routes.some(r => (r.a === a && r.b === b) || (r.a === b && r.b === a))) continue;
    if (state.routes.filter(r => r.a === a || r.b === a).length >= 3 || state.routes.filter(r => r.a === b || r.b === b).length >= 3) continue;
    const na = owner[a.y * size + a.x], nb = owner[b.y * size + b.x];
    if (na < 0 || nb < 0 || (na !== nb && (!state.trades.has(pairKey(na, nb)) || state.wars.has(pairKey(na, nb))))) continue;
    const path = landPath(world, state, a, b);
    if (!path || path.length > 140) continue;
    state.routes.push({ a, b, path, laid: 0 }); // built over the years by layRoads
    return;
  }
}

// A road is not there overnight: it is laid ROAD_PACE tiles a year, from both cities toward the middle (`r.laid` = tiles
// laid so far, in the order start, end, start+1, end-1, ...). Only laid tiles are in `roadTiles` (cheap paths, bridges for
// armies, no trees), and caravans use a road only once it is finished. `laid` missing (older saves) = finished.
const ROAD_PACE = 2;
const roadDone = (r) => r.laid === undefined || r.laid >= r.path.length;
function roadTileLaid(r, k) {
  if (roadDone(r)) return true;
  const n = r.path.length, l = Math.floor(r.laid); if (r.rural) return k < l; // the track of a village is laid from the village on
  return k < Math.ceil(l / 2) || k >= n - Math.floor(l / 2);
}
function layRoads(state) {
  const { owner, size } = state;
  for (const r of state.routes) {
    if (roadDone(r)) continue;
    r.laid = Math.min(r.path.length, r.laid + ROAD_PACE);
    if (!roadDone(r)) continue;
    const na = owner[r.a.y * size + r.a.x], nb = owner[r.b.y * size + r.b.x];
    if (na >= 0 && nb >= 0 && na !== nb && state.nations[na] && state.nations[nb]) logEvent(state, `A road now links ${r.a.name} (${state.nations[na].name}) and ${r.b.name} (${state.nations[nb].name})`);
  }
}

// roadTiles (how many roads use each tile) is made again every year from the roads that exist and the tiles laid so far, so a
// dropped road never leaves invisible road behind (it kept trees away and let armies cross rivers on a bridge nobody sees)
function rebuildRoadTiles(state) {
  const m = new Map();
  for (const r of state.routes) for (let k = 0; k < r.path.length; k++) if (roadTileLaid(r, k)) m.set(r.path[k], (m.get(r.path[k]) || 0) + 1);
  for (const v of state.villages || []) if (v.track) for (let k = 0; k < v.track.path.length && k < v.track.laid; k++) m.set(v.track.path[k], (m.get(v.track.path[k]) || 0) + 1); // the tracks of the villages
  state.roadTiles = m;
}

// One caravan at a time walks each active road, carries goods between the two cities and trades them on arrival.
function stepCaravans(world, state) {
  const { owner, size } = state, rnd = Math.random;
  // a road whose city is gone (destroyed, merged) is dropped, and its caravan with it (it would trade with a city that no longer exists)
  state.routes = state.routes.filter(r => { const ok = state.cities.includes(r.a) && state.cities.includes(r.b); if (!ok && r.caravan) r.caravan.dead = true; return ok; });
  layRoads(state);
  rebuildRoadTiles(state);
  for (const r of state.routes) {
    const na = owner[r.a.y * size + r.a.x], nb = owner[r.b.y * size + r.b.x];
    r.active = roadDone(r) && na >= 0 && nb >= 0 && (na === nb || (state.trades.has(pairKey(na, nb)) && !state.wars.has(pairKey(na, nb))));
    if (r.active && (castleBesieged(state, r.a) || castleBesieged(state, r.b))) r.active = false; // the gates are shut during a siege
    if (r.active) for (const t of r.path) { // the road may not run through the land of a nation that is at war with either end
      const o = owner[t];
      if (o >= 0 && o !== na && o !== nb && (state.wars.has(pairKey(o, na)) || state.wars.has(pairKey(o, nb)))) { r.active = false; break; }
    }
    if (r.active && !r.caravan && rnd() < 0.03) { r.caravan = { route: r, dir: 1, i: 0, acc: 0, idx: 0 }; state.caravans.push(r.caravan); }
  }
  for (const car of state.caravans) {
    const r = car.route, n = r.path.length - 1;
    if (!r.active && !car.returning) { // trade is cut (war, no trade deal, siege): the caravan turns round and walks to the nearest city
      const here = car.dir > 0 ? car.i : n - car.i;
      if (here <= n - here) { car.dir = -1; car.i = n - here; } else { car.dir = 1; car.i = here; }
      car.returning = true;
    }
    car.acc += 0.5; // half a tile per year, always the same speed
    if (car.acc >= 1) { car.acc -= 1; car.i++; }
    car.idx = car.dir > 0 ? car.i : n - car.i;
    if (car.i >= n && car.returning) { car.dead = true; continue; } // it is home: no trade
    if (car.i >= n) { // arrived: trade the goods of the two cities, then turn around
      exchangeGoods(car.dir > 0 ? r.a : r.b, car.dir > 0 ? r.b : r.a);
      car.dir = -car.dir; car.i = 0;
    }
  }
  state.caravans = state.caravans.filter(c => { if (c.dead) c.route.caravan = null; return !c.dead; });
}

// ---------- rivers ----------
// River boats follow river tiles from one city's river dock to another's (cities on the same river)
function riverPath(world, from, to) {
  const size = world.size, start = from.y * size + from.x, goal = to.y * size + to.x;
  if (start === goal) return [start];
  const prev = new Map([[start, start]]), queue = [start];
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h], x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (!world.river[j] || prev.has(j)) continue;
      prev.set(j, i);
      if (j === goal) { const path = [j]; for (let k = j; k !== start; k = prev.get(k)) path.push(prev.get(k)); return path.reverse(); }
      queue.push(j);
    }
  }
  return null;
}

// Nations with cities on the same river can open river trade
function riverTrade(world, state) {
  const { owner, size, nations } = state, byComp = new Map(), rnd = Math.random;
  for (const c of state.cities) {
    if (!c.rdock) continue;
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    const comp = world.riverComp[c.rdock.y * size + c.rdock.x];
    if (!byComp.has(comp)) byComp.set(comp, new Set());
    byComp.get(comp).add(id);
  }
  for (const set of byComp.values()) {
    const ids = [...set];
    if (ids.length < 2) continue;
    const a = ids[(rnd() * ids.length) | 0], b = ids[(rnd() * ids.length) | 0];
    if (a === b) continue;
    const key = pairKey(a, b);
    if (state.trades.has(key) || state.wars.has(key) || rnd() > 0.3) continue;
    state.trades.add(key);
    logEvent(state, `${nations[a].name} and ${nations[b].name} open river trade on the river they share`);
  }
}
