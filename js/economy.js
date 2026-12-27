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
const pathRoom = { N: 0, best: null, from: null, mark: null, run: 0 }; // (working space, used again by every search: `mark` = run * 2 for a tile seen, + 1 for one done)
function landPath(world, state, a, b, bend = null) { // bend: makes some ground dearer, so that another way is found
  const size = world.size, N = size * size, start = a.y * size + a.x, goal = b.y * size + b.x, R = pathRoom, land = landMask(world), { wallBlock, wallSite, roadTiles } = state;
  if (R.N !== N || R.run > 1e9) { R.N = N; R.best = new Float64Array(N); R.from = new Int32Array(N); R.mark = new Int32Array(N); R.run = 0; }
  const { best, from, mark } = R, seen = ++R.run * 2, done = seen + 1, heap = new MinHeap(); let left = 14000;
  best[start] = 0; from[start] = -1; mark[start] = seen; heap.push(0, start);
  while (heap.size && left-- > 0) {
    const key = heap.k[0], i = heap.pop();
    if (mark[i] === done) continue;
    mark[i] = done;
    if (i === goal) { const path = []; for (let k = i; k >= 0; k = from[k]) path.push(k); return path.reverse(); }
    const x = i % size, y = (i / size) | 0;
    for (let d = 0; d < DIRS.length; d++) {
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (mark[j] === done || !land[j]) continue;
      if (j !== goal && ((wallBlock && wallBlock.has(j)) || (wallSite && wallSite.has(j)))) continue; // walls: roads only pass through gates
      let c = ROAD_COST[world.tiles[ny][nx]] || 3;
      if (world.river[j]) c += 6;                 // crossing a river needs a bridge
      if (bend) c *= bend(j); else if (roadTiles.has(j)) c *= 0.4;       // existing roads are cheap to reuse, so roads form a network
      const g = key + c;
      if (mark[j] !== seen || g < best[j]) { best[j] = g; from[j] = i; mark[j] = seen; heap.push(g, j); }
    }
  }
  return null;
}

// Cities of one nation, or of two nations that trade, get a road between them (at most 3 per city)
function buildRoutes(world, state) {
  const { cities, owner, size } = state, rnd = Math.random;
  if (cities.length < 2) return;
  if (state.year % 10 === 3) for (const c of cities) { // a town that has lost its road to the town its settlers came from (`origin`), and has no other, gets it back
    const o = c.origin; if (!o) continue; if (!cities.includes(o)) { c.origin = null; continue; }
    if (owner[o.y * size + o.x] !== owner[c.y * size + c.x] || state.routes.some(r => r.a === c || r.b === c)) continue;
    const path = landPath(world, state, o, c); if (path && path.length <= 140) state.routes.push({ a: o, b: c, path, laid: 0, way: 1 });
  }
  for (let t = 0; t < 8; t++) {
    let a = cities[(rnd() * cities.length) | 0], b = cities[(rnd() * cities.length) | 0]; if (b.born < a.born) [a, b] = [b, a]; // (from the older town to the younger one)
    if (a === b || a.pop < 4000 || b.pop < 4000) continue;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d < 8 || d > 70) continue;
    if (state.routes.some(r => (r.a === a && r.b === b) || (r.a === b && r.b === a))) continue;
    if (state.routes.filter(r => r.a === a || r.b === a).length >= 3 || state.routes.filter(r => r.a === b || r.b === b).length >= 3) continue;
    const na = owner[a.y * size + a.x], nb = owner[b.y * size + b.x];
    if (na < 0 || nb < 0 || (na !== nb && (!state.trades.has(pairKey(na, nb)) || state.wars.has(pairKey(na, nb))))) continue;
    const path = landPath(world, state, a, b);
    if (!path || path.length > 140) continue;
    state.routes.push({ a, b, path, laid: 0, way: 1 }); // built over the years by layRoads
    return;
  }
}

// A road is not there overnight: it is laid ROAD_PACE tiles a year (`r.laid` = tiles laid so far), and it goes out from where people are:
// `r.way` 1 = from its start (the older city, or the town the settlers left), -1 = from its end (the track of a village, from its town or
// the road it leaves), missing = as in older saves: a road from both ends toward the middle, a track from the village. Only laid tiles are in `roadTiles` (cheap paths, bridges for
// armies, no trees), and caravans use a road only once it is finished. `laid` missing (older saves) = finished.
const ROAD_PACE = 2;
const roadDone = (r) => r.laid === undefined || r.laid >= r.path.length;
const roadWay = (r) => r.way || (r.rural ? 1 : 0);
function roadEnds(r) { // where they are at work on an unfinished road: [path position, direction]; settlers tread their way themselves
  if (roadDone(r) || r.trod || r.held) return []; const n = r.path.length, l = Math.floor(r.laid), way = roadWay(r);
  return (way ? [way > 0 ? [l - 0.7, 1] : [n - l - 0.3, -1]] : [[Math.ceil(l / 2) - 0.3, 1], [n - 1 - Math.floor(l / 2) + 0.3, -1]]).filter(e => e[0] >= 0 && e[0] <= n - 1);
}
function roadTileLaid(r, k) {
  if (roadDone(r)) return true;
  const n = r.path.length, l = Math.floor(r.laid), way = roadWay(r); if (way) return way > 0 ? k < l : k >= n - l;
  return k < Math.ceil(l / 2) || k >= n - Math.floor(l / 2);
}
const ROAD_WAIT = 25; // years an unfinished road waits for peace and trade between its cities before it is given up
// The work goes on by `pace` tiles, but not beyond a river: the river tiles are laid (work on the bridge begins), and the next tile waits until the bridge is
// finished (`r.held`: the road builders wait). A road of an old save that is laid from both ends waits with its last tile.
function layOn(world, state, r, pace) {
  const n = r.path.length, way = roadWay(r), at = (q) => r.path[way < 0 ? n - 1 - q : q], shut = (t) => world.river[t] && bridgeShut(state, t); let to = Math.min(n, r.laid + pace);
  if (!way) { if (to >= n && r.path.some(shut)) to = Math.max(r.laid, n - 1); } else for (let q = Math.max(1, Math.floor(r.laid)); q < to; q++) if (!world.river[at(q)] && shut(at(q - 1))) { to = q; break; }
  r.laid = to; r.held = !!way && to > 0 && to < n && shut(at(Math.floor(to) - 1));
}
function layRoads(world, state) {
  const { owner, size } = state, off = [];
  for (const r of state.routes) {
    if (roadDone(r)) continue;
    const oa = owner[r.a.y * size + r.a.x], ob = owner[r.b.y * size + r.b.x];
    if (oa < 0 || ob < 0 || (oa !== ob && (!state.trades.has(pairKey(oa, ob)) || state.wars.has(pairKey(oa, ob))))) { r.wait = (r.wait || 0) + 1; if (r.wait > ROAD_WAIT) off.push(r); continue; } // nobody builds a road that nobody would use
    layOn(world, state, r, ROAD_PACE);
    if (!roadDone(r)) continue;
    const na = oa, nb = ob; r.first = true; // (its first caravan sets out at once)
    if (na !== nb && state.nations[na] && state.nations[nb]) logEvent(state, `A road now links ${r.a.name} (${state.nations[na].name}) and ${r.b.name} (${state.nations[nb].name})`);
  }
  if (off.length) { for (const r of off) leaveTrace(state, r); state.routes = state.routes.filter(r => !off.includes(r)); }
}

// roadTiles (how many roads use each tile) is made again every year from the roads that exist and the tiles laid so far, so a
// dropped road never leaves invisible road behind (it kept trees away and let armies cross rivers on a bridge nobody sees)
function rebuildRoadTiles(state) {
  const m = new Map();
  for (const r of state.routes) for (let k = 0; k < r.path.length; k++) if (roadTileLaid(r, k)) m.set(r.path[k], (m.get(r.path[k]) || 0) + 1);
  for (const r of state.routes) if (r.next) for (let k = 0; k < r.next.path.length; k++) if (roadTileLaid(r.next, k)) m.set(r.next.path[k], (m.get(r.next.path[k]) || 0) + 1); // a new way being laid
  for (const v of state.villages || []) if (v.track) for (let k = 0; k < v.track.path.length; k++) if (roadTileLaid(v.track, k)) m.set(v.track.path[k], (m.get(v.track.path[k]) || 0) + 1); // the tracks of the villages
  for (const t of state.treks || []) if (t.road) for (let k = 0; k < t.path.length; k++) if (roadTileLaid(t.road, k)) m.set(t.path[k], (m.get(t.path[k]) || 0) + 1); // the way settlers have trodden
  state.roadTiles = m;
}

// ---------- roads grow old ----------
// `r.wear` (1 = well trodden, missing = 1) falls while no caravan can use the road (no trade, war) and comes back when it is used
// again. A road worn away is given up; so is one whose city is gone. What is left of it lies on in `state.traces` ({ path, wear,
// rural, old }): only a fading picture on the ground, no road any more (no bridge, no cheap way), until the woods have closed over it.
const WEAR_GAIN = 0.03, WEAR_LOSS = 0.008, ROAD_GONE = 0.3, TRACE_MAX = 140, DETOUR = 0.004, DETOUR_AGE = 60;
const roadWear = (r) => (r.wear === undefined ? 1 : r.wear);
function townTiles(state) {
  const s = new Set();
  for (const c of state.cities) { for (let k = 0; k < c.size && k < c.footprint.length; k++) s.add(c.footprint[k]); if (c.castle) { for (const t of c.castle.region) s.add(t); for (const g of c.castle.segs) s.add(g.i); } }
  return s;
}
function leaveTrace(state, r, keep = null) { // keep: tiles where a road goes on
  const town = townTiles(state), list = state.traces || (state.traces = []); let run = [];
  const flush = () => { if (run.length > 2) list.push({ path: run, wear: roadWear(r), rural: !!r.rural, old: true }); run = []; };
  for (let k = 0; k < r.path.length; k++) {
    const t = r.path[k], go = (r.old || roadTileLaid(r, k)) && !town.has(t);
    if (go && !(keep && keep.has(t))) { if (!run.length && k && keep && keep.has(r.path[k - 1]) && !town.has(r.path[k - 1])) run.push(r.path[k - 1]); run.push(t); } // it still branches off the road
    else { if (go && run.length) run.push(t); flush(); }
  }
  flush();
}
// Now and then an old road is given another way through the country (not near its two cities, where houses stand along it): the new
// piece is laid while the old one is still in use, then the old one is left to the weeds.
function findDetour(world, state, r) {
  const N = state.size, far = (t, c) => Math.hypot(t % N - c.x, ((t / N) | 0) - c.y) > Math.sqrt(c.footprint.length) * 0.9 + 8, p = r.path;
  let i = 0, j = p.length - 1; while (i < j && !far(p[i], r.a)) i++; while (j > i && !far(p[j], r.b)) j--;
  if (j - i < 10) return null;
  const era = (Math.random() * 1e6) | 0, bend = (t) => 0.7 + ((hash(Math.imul((t % N / 5) | 0, 92821) ^ Math.imul((t / N / 5) | 0, 68917) ^ era) >>> 4) & 255) / 255; // wood grown thick here, a slide or a washed-out bank there
  const at = (t) => ({ x: t % N, y: (t / N) | 0 }), mid = landPath(world, state, at(p[i]), at(p[j]), bend); if (!mid || mid.length > (j - i) * 1.3 + 3) return null;
  const old = new Set(p), ends = new Set(p.slice(0, i).concat(p.slice(j + 1))), wet = (l) => l.reduce((s, t) => s + (world.river[t] ? 1 : 0), 0), path = p.slice(0, i).concat(mid, p.slice(j + 1));
  if (mid.some(t => ends.has(t)) || path.length > 140 || mid.filter(t => !old.has(t)).length < 8 || wet(mid) > wet(p.slice(i, j + 1))) return null;
  let same = 0; while (same < path.length && path[same] === p[same]) same++;
  return { a: r.a, b: r.b, path, laid: same, way: 1 };
}
function stepRoadAge(world, state) {
  const gone = [];
  for (const r of state.routes) {
    if (!roadDone(r)) continue;
    r.age = (r.age || 0) + 1; r.wear = Math.max(0, Math.min(1, roadWear(r) + (r.active || r.caravan ? WEAR_GAIN : -WEAR_LOSS)));
    if (r.wear < ROAD_GONE) { gone.push(r); continue; }
    if (r.next) {
      const nx = r.next; if (!r.active && r.wear < 0.7) { leaveTrace(state, nx, new Set(r.path)); r.next = null; continue; } // trade has stopped: the work is given up
      layOn(world, state, nx, ROAD_PACE);
      if (roadDone(nx) && (!r.caravan || r.caravan.i === 0)) { // done: everybody takes the new way (a caravan at its next start)
        leaveTrace(state, r, new Set(nx.path)); r.path = nx.path; r.laid = r.path.length; r.next = null; r.age = 0; if (r.caravan) r.caravan.idx = r.caravan.dir > 0 ? 0 : r.path.length - 1;
      }
    } else if (r.active && r.age > DETOUR_AGE && Math.random() < DETOUR) r.next = findDetour(world, state, r);
  }
  if (gone.length) { for (const r of gone) leaveTrace(state, r); state.routes = state.routes.filter(r => !gone.includes(r)); }
  if (!state.traces || !state.traces.length) return;
  for (const t of state.traces) t.wear -= WEAR_LOSS;
  if (state.year % 10 === 0) { // towns grow over them, new roads take them up again
    const l = state.traces, roads = new Set(state.roadTiles.keys()), town = townTiles(state); state.traces = [];
    for (const t of l) if (t.path.some((q, k) => town.has(q) || (k && k < t.path.length - 1 && roads.has(q)))) leaveTrace(state, t, roads); else state.traces.push(t);
  }
  state.traces = state.traces.filter(t => t.wear > 0.02); if (state.traces.length > TRACE_MAX) state.traces = state.traces.sort((a, b) => b.wear - a.wear).slice(0, TRACE_MAX);
}

// One caravan at a time walks each active road, carries goods between the two cities and trades them on arrival.
function stepCaravans(world, state) {
  const { owner, size } = state, rnd = Math.random;
  // a road whose city is gone (destroyed, merged) is dropped, and its caravan with it (it would trade with a city that no longer exists)
  state.routes = state.routes.filter(r => { const ok = state.cities.includes(r.a) && state.cities.includes(r.b); if (!ok) { if (r.caravan) r.caravan.dead = true; leaveTrace(state, r); } return ok; });
  layRoads(world, state);
  rebuildRoadTiles(state);
  for (const r of state.routes) {
    const na = owner[r.a.y * size + r.a.x], nb = owner[r.b.y * size + r.b.x];
    r.active = roadDone(r) && na >= 0 && nb >= 0 && (na === nb || (state.trades.has(pairKey(na, nb)) && !state.wars.has(pairKey(na, nb))));
    if (r.active && (castleBesieged(state, r.a) || castleBesieged(state, r.b))) r.active = false; // the gates are shut during a siege
    if (r.active) for (const t of r.path) { // the road may not run through the land of a nation that is at war with either end
      const o = owner[t];
      if (o >= 0 && o !== na && o !== nb && (state.wars.has(pairKey(o, na)) || state.wars.has(pairKey(o, nb)))) { r.active = false; break; }
    }
    if (r.active && !r.caravan && (r.first || rnd() < 0.1)) { r.first = false; r.caravan = { route: r, dir: 1, i: 0, acc: 0, idx: 0 }; state.caravans.push(r.caravan); }
  }
  stepRoadAge(world, state);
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
// River boats follow river tiles from one city's river dock to another's (cities on the same river), always the way the water runs: two tiles side by side
// need not be the same stretch of water (the bends of a river, two valleys next to each other), and boats once sailed over the land between them
const riverLink = (world, i, j) => world.riverDown[i] === j || world.riverDown[j] === i;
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
      if (!world.river[j] || prev.has(j) || !riverLink(world, i, j)) continue;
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
    if (state.trades.has(key) || state.wars.has(key) || nations[a].rebel || nations[b].rebel || rnd() > 0.3) continue;
    state.trades.add(key);
    logEvent(state, `${nations[a].name} and ${nations[b].name} open river trade on the river they share`);
  }
}
