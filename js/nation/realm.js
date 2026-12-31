// ---------- realm.js: how a realm is laid out ----------
// Where new towns stand (in the heart of the land, not on its border), old towns that waste away and are given up, small castles that
// guard borders, passes and crossings, and civil wars: the rebels first have to win on the field before they are a nation of their own.

// ---- distance to foreign soil ----
// Steps from every owned tile to the nearest tile of another nation, over its own land (99: none near). Looked up again every few years.
const borderDist = { world: null, state: null, year: -99, d: null };
function borderField(world, state) {
  const b = borderDist;
  if (b.world === world && b.state === state && state.year - b.year < 4 && state.year >= b.year) return b.d;
  const { owner, size } = state, N = size * size, d = new Uint8Array(N).fill(99), q = new Int32Array(N); let h = 0, t = 0;
  for (let i = 0; i < N; i++) {
    const o = owner[i], x = i % size; if (o < 0) continue;
    const at = (j) => owner[j] >= 0 && owner[j] !== o; if ((x + 1 < size && at(i + 1)) || (x > 0 && at(i - 1)) || (i + size < N && at(i + size)) || (i >= size && at(i - size))) { d[i] = 1; q[t++] = i; }
  }
  const go = (j, v, o) => { if (d[j] === 99 && owner[j] === o) { d[j] = v; q[t++] = j; } };
  while (h < t) { const i = q[h++], x = i % size, v = d[i] + 1, o = owner[i]; if (v > 60) break; if (x + 1 < size) go(i + 1, v, o); if (x > 0) go(i - 1, v, o); if (i + size < N) go(i + size, v, o); if (i >= size) go(i - size, v, o); }
  b.world = world; b.state = state; b.year = state.year; b.d = d; return d;
}

// ---- new places ----
// Every place in the world comes from the first town of its nation: when a town has grown big (`canSend`), some of its people pack up and go. They
// walk to a good place (state.treks), pitch a camp there and build houses. What becomes of it is decided there (`destiny`): a new town, or only a
// village in the country. When the new town has grown big itself, people set out from it in turn. Nothing is founded without people who go there.
// How many towns a nation of this size founds by itself (it can get more by conquest and mergers)
const cityLimit = (n) => Math.max(1, Math.round(Math.min(9, 1 + Math.floor(n.tiles / 850)) * GOD.towns));
const realCities = (state, id) => (state.byNation.get(id) || []).filter(c => !c.fort && !c.barracks);
const SEND_HOMES = 5, HOMES_READY = 180; // tiles full of finished houses it needs; years until the houses of a tile are finished, in the pictures too (UP_YEARS, and the pictures lag behind)
const SEND_POP = 2600, SEND_SIZE = 6, SEND_EVERY = 4; // people and built tiles a town needs before anybody leaves it; years between two trains
function homesDone(state, c) { // tiles of a town whose houses are finished
  if (!c.homes) return c.size; let n = 0; for (let k = 0; k < c.size && k < c.footprint.length; k++) { const m = c.homes.get(c.footprint[k]); if (!m || (m[1] === HOME_UP && (m[2] < 0.5 || state.year - m[0] >= HOMES_READY))) n++; } return n;
}
const canSend = (state, c) => !c.fort && !c.barracks && !c.decline && c.pop >= SEND_POP && c.size >= SEND_SIZE && state.year - (c.sent ?? -99) >= SEND_EVERY && !castleBesieged(state, c) && homesDone(state, c) >= SEND_HOMES;
const townGap = (world, x, y) => (riverNear(world, x, y, 3) > 0 ? 17 : 24); // tiles between two towns
// Trains for a new home far from the old one. The best of several candidate sites: good land, by a river (`riverside` in cities.js) or a road, well away from the border and
// from other towns, not too far from the middle of the realm. Ports are looked for half of the time.
function* growCities(world, state) {
  const { nations, owner, cities, size } = state, rnd = Math.random, field = borderField(world, state);
  const treks = state.treks || (state.treks = []);
  indexCities(state);
  for (const n of nations) {
    if (n.tiles === 0) continue;
    const mine = realCities(state, n.id), out = treks.filter(t => t.nation === n.id && !t.kind); // (kind: villages, mines and castles have their own trains)
    if (!mine.some(c => canSend(state, c)) || mine.length + out.length >= cityLimit(n) || out.length > 4) continue;
    const wantPort = rnd() < 0.45, small = n.tiles < 260, r0 = Math.sqrt(n.tiles);
    yield; let best = null, bestScore = -Infinity, found = 0, waters = null; // waters: the rivers of the realm
    for (let t = 0; t < 320 && found < 30; t++) {
      const i = t % 2 ? byRiver(world, waters || (waters = world.riverList.filter(j => owner[j] === n.id)), rnd) : Math.floor(rnd() * size * size);
      if (i < 0 || owner[i] !== n.id || world.river[i] || field[i] < (small ? 3 : 7)) continue;
      const x = i % size, y = (i / size) | 0, terr = world.tiles[y][x];
      if (!(terr === T.PLAIN || terr === T.BEACH || terr === T.FOREST)) continue;
      let near = Infinity;
      for (const c of cities) near = Math.min(near, Math.hypot(c.x - x, c.y - y) + (c.fort ? 9 : 0));
      for (const t of treks) near = Math.min(near, Math.hypot(t.x - x, t.y - y) + (t.kind ? 18 : 0));
      if (near < townGap(world, x, y) || (state.villages || []).some(v => Math.hypot(v.x - x, v.y - y) < 4)) continue;
      if (wantPort && !findDock(world, x, y)) continue;
      found++;
      const score = Math.min(near, 45) * 0.7 + riverside(world, x, y) * 26 + Math.min(field[i], 16) * 1.6 - (n.cx === undefined ? 0 : Math.hypot(x - n.cx, y - n.cy) / r0 * 12) + Math.min(citySuit(world, x, y), 12) * 1.2 + (state.roadTiles.has(i) ? 6 : 0) + rnd() * 6;
      if (score > bestScore) { bestScore = score; best = { x, y }; }
    }
    if (!best) continue; yield;
    for (const c of mine.filter(c => canSend(state, c)).sort((a, b) => Math.hypot(a.x - best.x, a.y - best.y) - Math.hypot(b.x - best.x, b.y - best.y)).slice(0, 2))
      if (sendSettlers(world, state, c, best, Math.min(350, Math.round(c.pop * 0.06)))) { logEvent(state, `Settlers leave ${c.name} (${n.name}) in search of a new home`); break; }
  }
}
// ---- settlers ----
// A train of settlers with carts and cattle on its way over land (state.treks: { from, nation, x, y, path, i = tiles gone, people, back, road, kind }).
// `kind`: missing = a new home far away, 'country' = a village near the town, 'mine' = miners (`trade`), 'fort' = builders of a small castle (`cost`).
// When the land has been lost meanwhile, or somebody else has built there, they go home.
// Behind them their way becomes a road (`road`, laid close behind them): it links the new place to the town they came from.
const TREK_SPEED = 0.25, TREK_MAX = 110;
function sendSettlers(world, state, c, at, people, more = {}, max = TREK_MAX) {
  const path = landPath(world, state, c, at); if (!path || path.length > max || path.length < 3) return null;
  const id = state.owner[c.y * state.size + c.x], t = { from: c, nation: id, x: at.x, y: at.y, path, i: 0, people, back: false, road: { path, laid: 0, way: 1, wear: 0.6, trod: true }, ...more };
  c.pop -= people; c.sent = state.year; (state.treks || (state.treks = [])).push(t); return t;
}
// Does the camp grow into a town? There must be room for one (far from other towns and the border, and the nation can hold it); then good soil, a
// river, a harbour and many hands speak for it. Else it stays a village.
function destiny(world, state, t, id) {
  const n = state.nations[id], N = state.size, towns = realCities(state, id).length;
  if (t.kind === 'mine' || towns > cityLimit(n) || borderField(world, state)[t.y * N + t.x] < 3 || state.cities.some(c => Math.hypot(c.x - t.x, c.y - t.y) < (c.fort ? 9 : townGap(world, t.x, t.y)))) return 0;
  return clamp(0.12 + citySuit(world, t.x, t.y) / 100 * 0.35 + clamp(riverside(world, t.x, t.y), -0.5, 1.2) * 0.2 + (findDock(world, t.x, t.y) ? 0.13 : 0) + Math.min(1, t.people / 350) * 0.2 + (towns < 3 ? 0.25 : 0), 0, 0.95);
}
// They have arrived. Returns the new place, or null when they cannot stay.
function settleDown(world, state, t, id, home) {
  const n = state.nations[id], from = t.from.name;
  if (t.kind === 'fort') {
    const c = addFort(world, state, n, t.x, t.y); if (!c) return null;
    const inside = new Set(c.castle.region.concat(c.castle.segs.map(s => s.i))); if (t.road) leaveTrace(state, t.road, inside); return c;
  }
  const p = destiny(world, state, t, id), town = () => {
    const c = addCity(world, state, t.x, t.y, 1); c.pop = Math.max(120, t.people); c.army = c.pop * 0.02; logEvent(state, `${n.name}'s settlers from ${from} found the town ${c.name}`);
    if (!home) { if (t.road) leaveTrace(state, t.road); return c; } c.origin = t.from; let r = t.road || { path: t.path, laid: 0, way: 1 };
    if (r.path.some(q => walledTile(state, q))) { const path = landPath(world, state, t.from, c); leaveTrace(state, r); if (!path) return c; r = { path, laid: 0, way: 1 }; } // (a wall has been built across it meanwhile)
    r.trod = false; r.a = t.from; r.b = c; state.routes.push(r); return c;
  };
  if (Math.random() < p) return town();
  let near = home ? t.from : null, nd = 40; if (!near) for (const c of realCities(state, id)) { const d = Math.hypot(c.x - t.x, c.y - t.y); if (d < nd) { nd = d; near = c; } }
  const v = near && makeVillage(world, state, t.x, t.y, near, null, t.trade, t.kind === 'mine' ? 9 : 6, t); if (!v) return p > 0 ? town() : null; // (nothing to live from for a village, or too far from any market)
  if (t.kind === 'mine') { v.town = true; v.name = cityName(state); v.vein = state.year + 220 + Math.floor(Math.random() * 260); logEvent(state, `${n.name} founds the mining town ${v.name} near ${v.city.name}`); }
  else if (!t.kind) logEvent(state, `${n.name}'s settlers from ${from} found a small village`);
  return v;
}
function stepTreks(world, state) {
  const { owner, size, nations } = state; if (!state.treks || !state.treks.length) return;
  const lost = (t) => { if (t.road) leaveTrace(state, t.road); return false; }, gap = { country: 4, mine: 7, fort: 11 }, giveUp = (t) => { t.back = true; if (t.cost) { nations[t.nation].gold += t.cost; t.cost = 0; } }; // (the money for a castle that is not built goes back)
  indexCities(state);
  state.treks = state.treks.filter(t => {
    const last = t.path.length - 1, goal = t.path[last], home = state.cities.includes(t.from), id = owner[home ? t.from.y * size + t.from.x : goal]; t.nation = id;
    if (id < 0) return lost(t); if (!t.back && (owner[goal] !== id || state.cities.some(c => Math.hypot(c.x - t.x, c.y - t.y) < (gap[t.kind] || (c.fort ? 7 : 10))))) giveUp(t);
    const k = Math.max(0, Math.min(last, Math.round(t.i))), next = k + (t.back ? -1 : 1);
    if (next >= 0 && next <= last && !crossOk(world, state, t.path[k], t.path[next])) { // a river: they build a bridge, and wait on the bank until it is finished
      awaitBridge(world, state, { x: t.path[k] % size + 0.5, y: ((t.path[k] / size) | 0) + 0.5, nation: id, settlers: !!t.road }, t.back ? t.path.slice().reverse() : t.path, t.back ? last - next : next); t.i = k; return true;
    }
    t.i += t.back ? -TREK_SPEED : TREK_SPEED; if (t.road && !t.back) t.road.laid = Math.max(t.road.laid, Math.floor(t.i) - 3); if (t.back ? t.i > 0 : t.i < last) return true;
    if (t.back) { if (home) t.from.pop += t.people; return lost(t); }
    const place = settleDown(world, state, t, id, home); if (!place) { giveUp(t); return true; }
    t.city = place; return false;
  });
}

// ---- decline ----
// Old towns do not last for ever: a poor one, one ruined by war or lying on a contested border, or one too many for its land loses its
// people over some decades. What is left of it is a village, or nothing.
const DECLINE_AGE = 200, DECLINE_WHY = { war: 'the war has ruined it', land: 'its fields are exhausted', trade: 'trade has moved away', border: 'the border is too close' };
function stepDecline(world, state) {
  const { nations } = state, rnd = Math.random, field = borderField(world, state), N = state.size;
  for (const n of nations) {
    if (!n.tiles) continue;
    const list = realCities(state, n.id), over = list.length - cityLimit(n);
    for (const c of list) if (c.decline && (c.capital || list.length < 3 || (over <= 0 && !(c.damage > 0.3) && rnd() < 0.03))) c.decline = null; // it finds its feet again
    if (list.length < 3 || list.filter(c => c.decline).length >= 1 + Math.floor(list.length / 7)) continue;
    const mean = list.reduce((a, c) => a + c.pop, 0) / list.length; let best = null, bv = 0, why = '';
    for (const c of list) {
      if (c.capital || c.castle || c.decline || c.merged || state.year - c.born < DECLINE_AGE) continue;
      const b = field[c.y * N + c.x], w = { war: Math.max(0, (c.damage || 0) - 0.3) * 0.06, land: Math.max(0, 0.7 - c.pop / mean) * 0.025, border: b < 5 ? 0.007 : 0, trade: over > 1 ? 0.007 * over : 0.0007 };
      const p = w.war + w.land + w.border + w.trade, v = p * (0.6 + rnd() * 0.8); if (rnd() > p * 2 || v < bv) continue;
      bv = v; best = c; why = Object.keys(w).reduce((x, y) => (w[y] > w[x] ? y : x));
    }
    if (best) { best.decline = { since: state.year, why }; logEvent(state, `${best.name} (${n.name}) is in decline (${DECLINE_WHY[why]})`); }
  }
}
// One step (every 4 years) of a town that wastes away: people leave for the nearest town, the outer houses fall empty and in ruins
function wasteAway(state, c, list) {
  const gone = c.pop * 0.09; c.pop -= gone; let near = null, nd = 90;
  for (const q of list) if (q !== c && !q.fort && !q.decline) { const d = Math.hypot(q.x - c.x, q.y - c.y); if (d < nd) { nd = d; near = q; } }
  if (near) near.pop += gone * 0.6;
  for (let k = 0; k < 2 && c.size > 3; k++) { c.size--; if (Math.random() < 0.5 && c.size > 4) c.ruins.set(c.footprint[Math.floor(c.size * (0.4 + Math.random() * 0.6))], state.year); }
  return c.size <= 4 || c.pop < 700;
}
function abandonCity(world, state, c, quiet) {
  const N = state.size, id = state.owner[c.y * N + c.x], n = state.nations[id]; if (state.cities.indexOf(c) < 0) return;
  state.cities.splice(state.cities.indexOf(c), 1); state.cityNames.delete(c.name); leaveRemains(state, c, c.footprint, c.size);
  const own = state.cities.filter(q => state.owner[q.y * N + q.x] === id).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y)), next = own.find(q => !q.fort) || own[0];
  if (next) { next.army += c.army + (c.recruits || 0); next.gold += Math.max(0, c.gold); }
  for (const s of state.ships) { // its ships look for another port
    if (s.city === c) s.city = null;
    if (s.kind === 'trade' && (s.from === c || s.to === c)) s.layup = true;
  }
  for (const y of state.yards || []) if (y.city === c) y.dead = true;
  const v = !c.fort && next && !next.fort ? makeVillage(world, state, c.x, c.y, next, c.footprint) : null;
  if (v) v.landStyle = c.landStyle || v.landStyle;
  if (v) v.pop = Math.min(400, Math.max(120, c.pop * 0.4)); else if (next && !next.fort) next.pop += c.pop * 0.5;
  indexCities(state); if (c.castle) rebuildCastleMaps(state);
  if (!quiet && n) logEvent(state, v ? `${c.name} (${n.name}) is only a village now` : `${c.name} (${n.name}) is deserted`);
}

// ---- small castles ----
// A keep, a yard and a ring of walls with a garrison: no town, no market. In the data it is a city with `fort: true` (so sieges, garrisons
// and walls work as for the castle of a town), but it does not count as one: it never grows, is never a capital and earns nothing.
const FORT_COST = 1100, FORT_GAP = 17, FORT_TILES = 4, FORT_WAIT = 180; // FORT_WAIT: years the builders live there in houses of their own before the keep and the walls are begun
const FORT_B = ['crag', 'hold', 'watch', 'helm', 'guard', 'rock', 'spire', 'peak'];
const fortLimit = (n) => (n.tiles < 300 ? 0 : Math.round(Math.min(6, 1 + Math.floor(n.tiles / 750)) * GOD.castles));
function fortSite(world, state, n) {
  const { owner, size, cities } = state, rnd = Math.random, field = borderField(world, state), roads = state.roadTiles; let best = null, bv = -Infinity, found = 0;
  const h = (x, y) => world.height[y * size + x];
  for (let t = 0; t < 500 && found < 24; t++) {
    const i = Math.floor(rnd() * size * size), x = i % size, y = (i / size) | 0; if (owner[i] !== n.id || field[i] < 4 || x < 15 || y < 15 || x >= size - 15 || y >= size - 15) continue;
    let ok = true, rock = 0, river = 0, road = 0;
    for (let dy = -6; dy <= 6 && ok; dy++) for (let dx = -6; dx <= 6; dx++) {
      const X = x + dx, Y = y + dy, j = Y * size + X, r = Math.max(Math.abs(dx), Math.abs(dy)), tt = world.tiles[Y][X];
      if (r <= 5 && tt <= T.SHALLOW) { ok = false; break; } if (r <= 3 && (world.river[j] || roads.has(j) || owner[j] !== n.id || (r < 2 && (tt === T.MOUNTAIN || tt === T.SNOW)))) { ok = false; break; }
      if (tt === T.MOUNTAIN) rock++; if (world.river[j]) river = 1; if (roads.has(j)) road = 1;
    }
    if (!ok || cities.some(c => Math.hypot(c.x - x, c.y - y) < (c.fort ? FORT_GAP : 13 + Math.sqrt(c.size) * 0.5)) || (state.villages || []).some(v => Math.hypot(v.x - x, v.y - y) < 4.5)) continue;
    found++; const rise = h(x, y) - (h(x - 6, y) + h(x + 6, y) + h(x, y - 6) + h(x, y + 6)) / 4;
    const v = (field[i] < 30 ? 16 - Math.abs(field[i] - 9) * 0.9 : 0) + (rock > 4 ? 9 : 0) + river * 8 + road * 10 + clamp(rise * 90, -5, 9) + rnd() * 7; if (v > bv) { bv = v; best = { x, y }; }
  }
  return best;
}
function fortName(state) {
  state.cityNames = state.cityNames || new Set();
  for (let t = 0; t < 80; t++) { const s = CITY_A[(Math.random() * CITY_A.length) | 0] + FORT_B[(Math.random() * FORT_B.length) | 0]; if (!state.cityNames.has(s)) { state.cityNames.add(s); return s; } }
  return cityName(state);
}
function addFort(world, state, n, x, y, trial = false) { // trial: only see whether a castle fits there
  const fp = buildFootprint(world, x, y, FORT_TILES + 1);
  if (fp.tiles.length < FORT_TILES || fp.tiles.some(t => world.river[t])) return null;
  const c = {
    x, y, level: 1, fort: true, born: state.year, footprint: fp.tiles, parents: fp.parents, name: '', dock: null, lakeDock: null, rdock: null, berths: [], lakeBerths: [], suit: 0, size: FORT_TILES,
    pop: 160, army: 0, gold: 300, income: 0, capital: false, stock: new Array(8).fill(0), prod: new Array(8).fill(0), ruins: new Map(), damage: 0, industry: 'Crafts', resCount: new Array(8).fill(0),
  };
  buildStreets(world, c); c.kinds = c.footprint.map((t, k) => (k ? 'barracks' : 'keep'));
  const plan = planCastle(world, state, c); if (!plan) return null;
  if (trial) return c; c.landStyle = landStyle(world, x, y, fp.tiles, false); c.camp = state.year; plan.since = state.year + FORT_WAIT; c.castle = plan; c.name = fortName(state); state.cities.push(c); roadsOffWalls(world, state); indexCities(state); return c;
}
const fortGarrison = (state, c, n) => clamp(70 + n.army * 0.01, 80, 380) * (atWar(state, n.id) ? 1.4 : 1);
function* stepForts(world, state) {
  const { nations } = state, rnd = Math.random, field = borderField(world, state), N = state.size;
  for (const n of nations) {
    yield; if (!n.tiles) continue;
    const all = state.byNation.get(n.id) || [], forts = all.filter(c => c.fort), towns = realCities(state, n.id); if (!towns.length) continue;
    const cost = spend(state, FORT_COST, n.id), war = atWar(state, n.id);
    if (forts.length < fortLimit(n) && (state.treks || []).filter(t => t.kind === 'fort' && t.nation === n.id).length < Math.min(2, fortLimit(n) - forts.length) && n.gold > cost * 3 && rnd() < (war ? 0.3 : 0.16) && !n.rebel) {
      const s = fortSite(world, state, n), from = s && addFort(world, state, n, s.x, s.y, true) && towns.filter(c => canSend(state, c)).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
      if (from && sendSettlers(world, state, from, s, 80, { kind: 'fort', cost })) n.gold -= cost; // builders go there; the castle is begun when they have come
    }
    for (const c of forts) {
      if (state.year === c.castle.since) logEvent(state, `${n.name} raises the castle ${c.name} to guard its land`);
      if (castleBesieged(state, c)) continue;
      // the garrison is sent by the nearest town, which also takes back what is too many; the crown pays for the walls
      let near = null, nd = 80; for (const q of towns) { const d = Math.hypot(q.x - c.x, q.y - c.y); if (d < nd) { nd = d; near = q; } }
      const gap = fortGarrison(state, c, n) - c.army; if (near) { const k = gap > 0 ? Math.min(gap, 60, near.army * 0.2) : Math.max(gap, -80); c.army += k; near.army -= k; }
      const px = priceLevel(state, n.id), short = 500 * px - c.gold; if (short > 0 && n.gold > 0) { const g = Math.min(short, 160 * px, n.gold * 0.05); c.gold += g; n.gold -= g; }
      c.pop += (150 + c.army * 0.5 - c.pop) * 0.2;
    }
    // a castle nobody needs any more (the border has moved far away) is left to fall down
    const idle = forts.filter(c => state.year - c.born > 160 + FORT_WAIT && !castleBesieged(state, c) && field[c.y * N + c.x] > 24); if (forts.length > fortLimit(n) + 1 && forts.length && rnd() < 0.1) idle.push(forts.reduce((a, b) => (a.born < b.born ? a : b)));
    if (idle.length && rnd() < 0.04) { logEvent(state, `${n.name} gives up the old castle ${idle[0].name}`); abandonCity(world, state, idle[0], true); }
  }
}

// ---- civil war ----
// Rebels are kept as a nation of their own (`n.rebel = { of, since, tiles }`), as they hold land, cities and armies, but nobody treats them as
// one: no trade, no treaties, no other wars, a dotted border on the map. The armies decide: the rising is put down and its land goes back,
// or it holds out and becomes a nation.
const REVOLT_MIN = 25; // years before a rising can end by the course of the war
const rebelsOf = (state, id) => state.nations.filter(n => n.tiles > 0 && n.rebel && n.rebel.of === state.nations[id]);
const isRebelPair = (state, a, b) => { const x = state.nations[a], y = state.nations[b]; return !!((x.rebel && x.rebel.of === y) || (y.rebel && y.rebel.of === x)); };
function raiseRebels(state, parent, rebel, count) { // the armies of the rising: the garrisons of its towns, their field armies, and the people
  const { owner, size } = state; rebel.rebel = { of: parent, since: state.year, tiles: count };
  indexCities(state); const list = state.byNation.get(rebel.id) || [], mine = new Set(list);
  for (const c of list) { c.army += c.pop * (c.fort ? 0 : 0.014); if (c.fort) c.army = Math.max(c.army, 40); c.drillOf = rebel.name; }
  for (const k of state.corps) if (k.nation === parent.id && mine.has(k.home) && !k.fight && !k.sortie && owner[Math.floor(k.y) * size + Math.floor(k.x)] === rebel.id) { k.nation = rebel.id; k.ref = rebel; k.enemy = parent.id; k.mode = 'march'; k.tx = k.x; k.ty = k.y; k.route = null; k.hroute = null; k.goalYear = undefined; k.front = undefined; }
}
function endRevolt(state, rebel, free) {
  const p = rebel.rebel.of, alive = state.nations[p.id] === p && p.tiles > 0, key = alive ? pairKey(p.id, rebel.id) : null;
  rebel.rebel = null;
  if (key) { state.wars.delete(key); state.warStart.delete(key); state.seaWars.delete(key); }
  if (free || !alive) { logEvent(state, `${rebel.name} wins its independence${alive ? ` from ${p.name}` : ''}`); return; }
  for (const c of state.byNation.get(rebel.id) || []) { c.pop *= 0.94; c.army *= 0.5; } // the rebels go home, their leaders do not
  for (const k of state.corps) if (k.nation === rebel.id) k.troops *= 0.5;
  logEvent(state, `The rising of ${rebel.name} is put down by ${p.name}`); mergeNations(state, p.id, rebel.id, p.id, true); indexCities(state);
}
function stepRevolts(state) {
  for (const n of state.nations) {
    if (!n.rebel || !n.tiles) continue;
    const p = n.rebel.of, y = state.year - n.rebel.since;
    if (state.nations[p.id] !== p || !p.tiles) { endRevolt(state, n, true); continue; }
    state.wars.add(pairKey(p.id, n.id));
    const land = n.tiles / Math.max(1, n.rebel.tiles), s = support(state, n.id), share = s / (s + support(state, p.id)), towns = realCities(state, n.id).length;
    if (!towns || land < 0.2) { endRevolt(state, n, false); continue; }
    if (!realCities(state, p.id).length || p.tiles < n.tiles * 0.3) { endRevolt(state, n, true); continue; }
    if (y >= REVOLT_MIN && Math.random() < 0.012 + (y - REVOLT_MIN) * 0.0006) endRevolt(state, n, Math.random() < clamp(0.54 + (share - 0.45) * 1.8 + (land - 0.9) * 0.9, 0.04, 0.96));
  }
}

// ---- the life of houses ----
// Nothing is there or gone at once: every built tile of a town or village remembers what last happened to it, and the houses on it go
// through it in their own time (stages in homes.js). `c.homes`: tile -> [year, what, how far gone it was then (0 whole - 1 nothing left), burnt].
// Towns and villages that are given up go on as ruins in `state.remains` (the same objects, `gone` = the year): nobody lives there, nothing reads
// them but the pictures. All of this is written for the pictures only, and without random numbers: no outcome depends on it.
const HOME_UP = 1, HOME_LEFT = 2, HOME_BURNT = 3, UP_YEARS = 150, LEFT_YEARS = 460, HOME_WAIT = 60, REMAINS_MAX = 160, REMAINS_KEEP = 260; // (REMAINS_KEEP: the pictures lag behind, by a century and more on a slow machine: a ruin that was dropped as soon as nothing was left of it vanished from them)
function homeWear(m, year) { // how far gone a tile is
  const age = Math.max(0, year - m[0]); return m[1] === HOME_UP ? Math.max(0, m[2] - age / UP_YEARS) : m[1] === HOME_LEFT ? Math.min(1, m[2] + age / LEFT_YEARS) : m[2];
}
function markHomes(state, c, ground, size, ruins) {
  const y = state.year; size = Math.min(size, ground.length);
  // A town whose people grow a little fewer for some years does not leave its last houses at once: they were given up half built, begun again and given up again
  if (c.homes && size < c.homesAt && size >= c.homesAt - 2) { c.fewer ??= y; if (y - c.fewer < 40) size = Math.min(c.homesAt, ground.length); } else if (c.fewer !== undefined && size >= c.homesAt) c.fewer = undefined;
  if (!c.homes) { c.homes = new Map(); c.homesAt = size; if (c.born !== undefined && y - c.born < 4) for (let k = 0; k < size; k++) c.homes.set(ground[k], [y, HOME_UP, 1, 0]); }
  const h = c.homes, turn = (t, what, burnt) => { const m = h.get(t);
    if (m && m[4] && what === HOME_UP && y - m[0] < HOME_WAIT) { h.set(t, [y - (m[0] - m[4][0]), HOME_UP, m[4][2], m[4][3]]); return; } // (they go on with the half-built houses where they had stopped)
    if (m && m[1] === HOME_UP && what === HOME_LEFT && homeWear(m, y) > 0) { h.set(t, [y, what, homeWear(m, y), m[3], m.slice(0, 4)]); return; } // a fifth entry: what was being built there
    const n = [y, what, m ? homeWear(m, y) : what === HOME_UP ? 1 : 0, burnt ?? (m ? m[3] : 0)]; if (m && m[4] && what === HOME_UP) n.push(m); h.set(t, n); }; // (what the new people find: something half built)
  for (let k = c.homesAt; k < size; k++) turn(ground[k], HOME_UP);
  for (let k = size; k < c.homesAt && k < ground.length; k++) turn(ground[k], HOME_LEFT);
  c.homesAt = size;
  for (const t of ruins.keys()) { const m = h.get(t); if (!m || m[1] !== HOME_BURNT) { const w = m ? homeWear(m, y) : 0, n = [y, HOME_BURNT, w, 1]; if (m && m[1] === HOME_UP && w > 0) n.push(m.slice(0, 4)); /* (houses that were still being built) */ h.set(t, n); } }
  if (!h.size) return; let at = null;
  for (const [t, m] of h) {
    if (m[1] === HOME_BURNT) { if (ruins.has(t)) continue; at = at || new Map(ground.map((q, k) => [q, k])); const k = at.get(t); if (k === undefined) h.delete(t); else { const n = [y, k < size ? HOME_UP : HOME_LEFT, Math.max(0.45, m[2]), 1]; if (m[4]) n.push(m); h.set(t, n); } }
    else if (y - m[0] > (m[1] === HOME_UP ? UP_YEARS + 420 : LEFT_YEARS + 20)) h.delete(t); // (a new house is known as new for long: Homes.renew leaves it alone)
  }
}
function leaveRemains(state, c, ground, size) { // a town or village that is given up
  if (!state.remains) state.remains = []; if (c.gone !== undefined) return; c.gone = state.year; if (!c.homes) c.homes = new Map(); size = Math.min(Math.max(size, c.homesAt || 0), ground.length); c.left = size;
  for (let k = 0; k < size; k++) { const t = ground[k], m = c.homes.get(t); if (m && m[1] === HOME_LEFT) continue; /* (left long before the others: it goes on as it is) */ const w = m ? homeWear(m, state.year) : 0, n = [state.year, HOME_LEFT, w, m && m[1] === HOME_BURNT ? 1 : 0]; if (m && ((m[1] === HOME_UP && w > 0) || m[4])) n.push(m[1] === HOME_UP ? m.slice(0, 4) : m); c.homes.set(t, n); }
  if (c.castle) for (const g of c.castle.segs) g.left = g.on ? g.hp : -1; // what stood when the people left (-1: never finished)
  state.remains.push(c); if (state.remains.length > REMAINS_MAX) state.remains.shift();
}
// What is left of a piece of wall `age` years after its castle was given up (the pictures ask for the year they show: TownCastle.left)
function wallLeft(g, age) {
  const r = ((hash(g.i) >>> 0) % 1000) / 1000, q = 1 - (age - 25 - r * 60) / 110; return { on: g.left >= 0 && age <= 175 + r * 70, hp: Math.max(0, q < 1 ? Math.min(g.left, g.max * q) : g.left) };
}
function stepHomes(state) {
  const none = new Set();
  for (const c of state.cities) markHomes(state, c, c.footprint, c.size, c.ruins);
  for (const v of state.villages || []) markHomes(state, v, v.ground, villageSize(v), v.ruin > 0.06 ? new Set(v.ground.filter(t => ((hash(t * 31 + 9) >>> 0) % 1000) / 1000 < v.ruin * 1.1)) : none);
  if (!state.remains || !state.remains.length) return;
  for (const c of state.remains) if (c.castle) { // the walls fall piece by piece: the people round about fetch the stones
    const age = state.year - c.gone; c.castle.siege = null; for (const g of c.castle.segs) if (g.on) { const r = ((hash(g.i) >>> 0) % 1000) / 1000, q = 1 - (age - 25 - r * 60) / 110; if (q < 1) g.hp = Math.min(g.hp, Math.max(0, g.max * q)); if (age > 175 + r * 70) g.on = false; }
  }
  state.remains = state.remains.filter(c => state.year - c.gone < LEFT_YEARS + REMAINS_KEEP);
}
