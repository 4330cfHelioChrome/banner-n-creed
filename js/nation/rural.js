// ---------- rural.js: the countryside ----------
// Between the cities lie villages: a handful of houses each, thinly peopled, not selectable, without a name. A village lives from what its
// land gives (VILLAGE_TRADES), belongs to the nearest city of its nation and sends a cart there: it is loaded on the fields, follows the
// village's own track to the road and the road into the town, unloads and comes back empty. The goods go into the city's stock and the
// city pays for them. Villages also give recruits (cities.js), are burnt down by enemy armies that pass, recover, and are swallowed by
// growing cities. All of it is plain data in `state.villages`; how a village looks is worked out in townplan.js (`villagePlan`).
const VILLAGE_TRADES = { // res: what the cart brings, land: tiles of farmland round the village, cap: people it feeds at best
  rice: { res: 3, land: 34, cap: 620 }, grain: { res: 3, land: 32, cap: 520 }, orchard: { res: 3, land: 22, cap: 420 }, cattle: { res: 4, land: 28, cap: 360 }, spice: { res: 7, land: 20, cap: 420 },
  timber: { res: 2, land: 0, cap: 300 }, charcoal: { res: 2, land: 0, cap: 220 }, fish: { res: 1, land: 0, cap: 460 }, salt: { res: 7, land: 0, cap: 260 }, quarry: { res: 5, land: 0, cap: 300 }, mine: { res: 5, land: 0, cap: 380 },
  // trades of one kind of country: hills and plains, warm lands, deserts, cold woods and snow, rivers and bogs, shores
  wool: { res: 4, land: 28, cap: 340 }, horse: { res: 4, land: 30, cap: 320 }, cheese: { res: 4, land: 0, cap: 280 }, wine: { res: 7, land: 20, cap: 420 }, tea: { res: 7, land: 20, cap: 400 }, silk: { res: 7, land: 16, cap: 420 }, olive: { res: 3, land: 22, cap: 400 },
  date: { res: 3, land: 0, cap: 380 }, camel: { res: 4, land: 0, cap: 260 }, incense: { res: 7, land: 0, cap: 260 }, honey: { res: 3, land: 0, cap: 260 }, tar: { res: 2, land: 0, cap: 240 }, fur: { res: 4, land: 0, cap: 220 }, reindeer: { res: 4, land: 0, cap: 240 },
  clay: { res: 5, land: 0, cap: 320 }, peat: { res: 2, land: 0, cap: 260 }, oyster: { res: 1, land: 0, cap: 340 }, kelp: { res: 1, land: 0, cap: 300 },
};
const WOODLAND = new Set(['timber', 'charcoal', 'tar', 'fur', 'honey', 'reindeer']); // these live from the woods and let them stand (forest.js)
const VILLAGE_MAX = 230, VILLAGE_GAP = 5.5, VILLAGE_YIELD = 1 / 1100; // goods per head and year
const CART_SPEED = 0.5, CART_LOADING = 24; // tiles a year; years for the way to the fields, the loading there and the way back

function villageLimit(c) { if (c.fort) return 2; return Math.min(5, 1 + Math.floor(c.pop / 9000)); }
const MINE_TOWN = 1700; // people of a mining town
const villageSize = (v) => Math.min(v.ground.length, 1 + Math.floor(v.pop / 80)); // tiles with houses on them
const villageOwner = (state, v) => state.owner[v.y * state.size + v.x];

// What could a village on this tile live from? One trade is drawn, weighted by the land within 3 tiles
function villageTrade(world, state, x, y, others) {
  const N = world.size, n = new Array(16).fill(0), res = new Array(8).fill(0); let river = 0, water = 0;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const X = x + dx, Y = y + dy, i = Y * N + X; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const t = world.tiles[Y][X]; n[t]++; res[world.res[i]]++; if (world.river[i]) river++; if (t <= T.SHALLOW && Math.abs(dx) < 2 && Math.abs(dy) < 2) water++; }
  const at = y * N + x, warm = world.temp[at], wet = world.moist[at], hills = Math.min(8, n[T.MOUNTAIN] + n[T.SNOW]), here = world.tiles[y][x], plain = here === T.PLAIN ? n[T.PLAIN] : 0, rock = n[T.MOUNTAIN] + n[T.SNOW];
  const w = {
    rice: plain > 16 && n[T.DESERT] < 6 ? (river ? 5 : 1.1) + res[3] * 0.4 : 0, grain: plain > 16 ? 1.5 + res[3] * 0.4 : 0, orchard: plain > 11 ? 1.1 : 0, cattle: plain > 16 ? 0.9 + res[4] * 0.6 : 0, spice: plain > 11 ? res[7] * 0.9 + (n[T.DESERT] ? 0.5 : 0) : 0,
    timber: n[T.FOREST] > 14 ? 1.1 + res[2] * 0.2 : 0, charcoal: n[T.FOREST] > 12 ? 0.6 : 0, fish: water > 1 ? 2.4 + res[1] * 0.4 : 0, salt: water > 1 && (here === T.BEACH || here === T.DESERT) ? 0.9 : 0,
    quarry: rock > 5 ? 1.6 : 0, mine: rock > 3 ? (res[5] + res[6]) * 0.9 : 0,
    wool: plain > 14 ? 0.9 + hills * 0.15 : 0, horse: plain > 28 ? 1.1 : 0, cheese: rock > 7 ? 1 : 0, wine: plain > 11 && warm > 0.42 && warm < 0.72 ? 0.8 + hills * 0.1 + (wet < 0.46 ? 0.4 : 0) : 0, tea: plain > 9 && wet > 0.42 && warm > 0.36 && (rock || n[T.FOREST] > 8) ? 1.2 : 0, silk: plain > 11 && warm > 0.46 && (river || water) ? 1.3 : 0, olive: plain > 11 && warm > 0.52 ? 0.7 + (n[T.BEACH] + n[T.SHALLOW] > 3 ? 0.7 : 0) + (n[T.DESERT] ? 0.3 : 0) : 0,
    date: here === T.DESERT ? (river || water ? 2.2 : 0.9) : 0, camel: n[T.DESERT] > 22 ? 1.1 : 0, incense: n[T.DESERT] > 20 ? 0.5 + res[7] * 0.15 : 0, honey: n[T.FOREST] > 7 && n[T.PLAIN] > 5 ? 0.8 : 0, tar: n[T.FOREST] > 18 && warm < 0.5 ? 0.8 : 0, fur: (n[T.FOREST] > 14 && warm < 0.42) || here === T.SNOW ? 1.2 : 0, reindeer: here === T.SNOW || n[T.SNOW] > 12 ? 1.6 : 0,
    clay: river > 2 && (here === T.PLAIN || here === T.FOREST) ? 0.7 : 0, peat: here !== T.DESERT && here !== T.BEACH && wet > 0.48 && warm < 0.55 && (river || n[T.SHALLOW]) ? 0.7 : 0, oyster: water > 1 && warm > 0.42 ? 0.9 : 0, kelp: water > 1 && warm < 0.52 ? 0.9 : 0,
  };
  let sum = 0; for (const k in w) { w[k] /= 1 + others.filter(v => v.kind === k).length * 1.5; sum += w[k]; } // a city's villages differ
  let r = Math.random() * sum; if (!sum) return null; for (const k in w) if (w[k] && (r -= w[k]) <= 0) return { kind: k, res: k === 'mine' && res[6] > res[5] ? 6 : VILLAGE_TRADES[k].res, rich: Math.min(1, sum / 8) }; return null;
}
const villageLand = (world, state, i) => { const N = world.size, t = world.tiles[(i / N) | 0][i % N]; return (t === T.PLAIN || t === T.FOREST || t === T.BEACH || t === T.DESERT || (t === T.SNOW && world.height[i] < 0.66)) && !world.river[i] && !(state.wallBlock && state.wallBlock.has(i)) && !(state.castleZone && state.castleZone.has(i)); };

// A village on a given place: `trek` = the settlers who found it (none: what is left of a town that has wasted away). `want`: how many tiles its houses may take.
function makeVillage(world, state, x, y, city, tiles, trade, want = 6, trek = null) {
  const taken = trek ? takenLand(state) : null, N = world.size, i0 = y * N + x, own = state.owner[i0], ground = [i0], seen = new Set(ground);
  if (x < 5 || y < 5 || x >= N - 5 || y >= N - 5 || !villageLand(world, state, i0) || state.villages.some(v => Math.hypot(v.x - x, v.y - y) < 4)) return null;
  const t = trade || villageTrade(world, state, x, y, []); if (!t) return null;
  // the houses keep together; by a river they stand in a row along it, but not on the low bank of a big one
  const edge = [], look = (i) => { for (const [dx, dy] of DIRS8) {
    const j = i + dy * N + dx, X = j % N, Y = (j / N) | 0; if (seen.has(j)) continue; seen.add(j); if (!villageLand(world, state, j) || state.roadTiles.has(j) || state.owner[j] !== own || (taken && taken.has(j))) continue;
    let near = 9, big = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const r = j + b * N + a, d = Math.max(Math.abs(a), Math.abs(b)); if (world.river[r] && d < near) { near = d; big = riverBig(world, r); } }
    edge.push([Math.hypot(X - x, Y - y) - (near > 2 ? 0 : near > 1 ? 1.1 : 0.9 - big * 1.6), j]);
  } }; look(i0);
  while (ground.length < want && edge.length) { let b = 0; for (let k = 1; k < edge.length; k++) if (edge[k][0] < edge[b][0]) b = k; const j = edge.splice(b, 1)[0][1]; ground.push(j); if (j % N > 3 && j % N < N - 4 && j > N * 4 && j < N * (N - 4)) look(j); }
  if (ground.length < 2) return null;
  const v = { id: state.villageId = (state.villageId || 0) + 1, x, y, kind: t.kind, res: t.res, rich: t.rich, city, pop: 60, born: state.year, ground, path: null, track: null, stock: 0, cart: null, ruin: 0 };
  let way = null; if (trek) { v.pop = trek.people; v.camp = state.year; if (city === trek.from && trek.road && !trek.path.some(t => walledTile(state, t))) { way = trek.path.slice().reverse(); v.track = { path: way.slice(), laid: trek.road.laid, way: -1, rural: true, city }; } } // the way they have trodden becomes the track of the village
  if (!villageWay(world, state, v, way)) return null; if (trek && !way && trek.road) leaveTrace(state, trek.road);
  // a village at the edge of a town is built like the town, unless one of the two lies in the snow or the desert and the other does not
  const by = state.cities.find(c => !c.fort && c.landStyle && Math.hypot(c.x - x, c.y - y) < 7 + Math.sqrt(c.footprint.length)); v.landStyle = landStyle(world, x, y, ground, false); if (by && ![by.landStyle, v.landStyle].some(q => q === 'snow' || q === 'desert')) v.landStyle = by.landStyle;
  state.villages.push(v); return v;
}
// Mining towns: a few places in the hills where a rich vein draws hundreds of people. They live as long as the vein (`v.vein`: the year it runs out).
function stepMines(world, state) {
  const { owner, size: N, nations } = state, rnd = Math.random, towns = state.villages.filter(v => v.town);
  for (const v of towns) if (state.year > v.vein) { v.dead = true; logEvent(state, `The mines of ${v.name} are exhausted and its people leave`); if (v.city) v.city.pop += v.pop * 0.7; state.cityNames.delete(v.name); }
  const out = (state.treks || []).filter(t => t.kind === 'mine'); if (towns.length + out.length >= clamp(Math.round(nations.filter(n => n.tiles > 250).length * 0.7), 3, 8) || rnd() > 0.35) return;
  const ore = new Map(); let best = null, bv = 0;
  for (let t = 0; t < 900; t++) {
    const x = 6 + Math.floor(rnd() * (N - 12)), y = 6 + Math.floor(rnd() * (N - 12)), i = y * N + x; if (owner[i] < 0 || state.roadTiles.has(i) || !villageLand(world, state, i)) continue;
    let rock = 0, vein = 0, gold = 0; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const j = i + dy * N + dx, tt = world.tiles[y + dy][x + dx], near = Math.max(Math.abs(dx), Math.abs(dy)) <= 2; if (near && (tt === T.MOUNTAIN || tt === T.SNOW)) rock++; if (world.res[j] === 5) vein++; if (world.res[j] === 6) { vein++; gold++; } }
    if (rock < 5) continue; const v = 3 + vein * 2 + rock * 0.2 + rnd() * 4 + riverside(world, x, y) * 2; if (v <= bv) continue;
    if (state.cities.some(c => Math.hypot(c.x - x, c.y - y) < 9 + Math.sqrt(c.size) * 0.5) || state.villages.some(o => Math.hypot(o.x - x, o.y - y) < (o.town ? 30 : 5)) || out.some(o => Math.hypot(o.x - x, o.y - y) < 30)) continue;
    let c = null, cd = 34; for (const q of state.cities) { const d = Math.hypot(q.x - x, q.y - y); if (d < cd && canSend(state, q) && owner[q.y * N + q.x] === owner[i]) { cd = d; c = q; } } if (!c) continue;
    bv = v; best = { x, y, c, gold: gold > 0 && gold * 2 >= vein, rich: Math.min(1, 0.5 + vein * 0.1) };
  }
  if (best) sendSettlers(world, state, best.c, best, 120, { kind: 'mine', trade: { kind: 'mine', res: best.gold ? 6 : 5, rich: best.rich } }, 60); // miners go there (settleDown in realm.js)
}

// Tiles where no village may stand: towns with some room to grow, and other villages
function takenLand(state) {
  const N = state.size, taken = new Set(); for (const c of state.cities) for (let k = 0; k < Math.min(c.footprint.length, c.size + 14); k++) for (const d of [0, 1, -1, N, -N]) taken.add(c.footprint[k] + d);
  for (const v of state.villages) for (const t of v.ground) taken.add(t); return taken;
}
// A town sends some of its people into the country round it (they found their village when they have come there: settleDown in realm.js)
function sendVillagers(world, state, c, taken) {
  const N = world.size, own = state.owner[c.y * N + c.x], mine = state.villages.filter(v => v.city === c), near = state.villages.concat((state.treks || []).filter(t => !t.back)), a0 = Math.random() * 6.283, waters = world.riverList.filter(j => Math.hypot(j % N - c.x, ((j / N) | 0) - c.y) < 16 + c.size * 0.04); let best = null, bv = 0;
  for (let k = 0; k < 30; k++) {
    const a = a0 + k * 2.4; let d = 5 + Math.random() * 11 + c.size * 0.04, x = Math.round(c.x + Math.cos(a) * d), y = Math.round(c.y + Math.sin(a) * d), i = y * N + x;
    if (k % 2 && waters.length) { i = byRiver(world, waters, Math.random); if (i < 0) continue; x = i % N; y = (i / N) | 0; d = Math.hypot(x - c.x, y - c.y); if (d < 5) continue; }
    if (x < 5 || y < 5 || x >= N - 5 || y >= N - 5 || state.owner[i] !== own || taken.has(i) || state.roadTiles.has(i) || !villageLand(world, state, i)) continue;
    if (near.some(v => Math.hypot(v.x - x, v.y - y) < VILLAGE_GAP) || state.cities.some(o => o !== c && Math.hypot(o.x - x, o.y - y) < d - 1)) continue;
    const t = villageTrade(world, state, x, y, mine); if (!t) continue; const v = 1 + t.rich + 0.4 * Math.random() - d * 0.02 + riverside(world, x, y) * 0.9; // (they look for water: the way to it is walked every day)
    if (v > bv) { bv = v; best = { x, y, t }; }
  }
  return best && sendSettlers(world, state, c, best, 55 + Math.floor(Math.random() * 50), { kind: 'country', trade: best.t }, 45);
}

// The way of the cart: from the village to the first built tile of its city. The first part, up to the first road, is the village's own track.
function villageWay(world, state, v, given = null) { // given: the way its settlers came
  const c = v.city, path = given || landPath(world, state, v, c); if (!path || path.length > (given ? 60 : 45)) return false;
  const town = new Set(c.footprint.slice(0, c.size)); if (c.castle) { for (const t of c.castle.region) town.add(t); for (const s of c.castle.segs) town.add(s.i); }
  let end = path.findIndex((t, k) => k > 0 && town.has(t)); if (end < 0) end = path.length - 1; path.length = end + 1; if (path.length < 2) return false;
  const old = v.track, had = new Set(old ? old.path.filter((t, k) => roadTileLaid(old, k)) : []), road = (t) => (state.roadTiles.get(t) || 0) > (had.has(t) ? 1 : 0); let own = path.length - 1; while (own > 1 && road(path[own - 1])) own--; // from where on the roads of others lead all the way to the town
  v.path = path; const mine = path.slice(0, own + 1); if (old && old.path.length === mine.length && old.city === c && old.path.every((t, k) => t === mine[k])) return true;
  let laid = 0, tail = 0; while (laid < mine.length && had.has(mine[laid])) laid++; while (tail < mine.length && had.has(mine[mine.length - 1 - tail])) tail++; const way = laid > tail ? 1 : -1; // it comes from the town, or goes on from what is there already
  if (old) leaveTrace(state, old, new Set(path)); v.track = { path: mine, laid: Math.max(laid, tail), way, rural: true, city: c }; v.cart = null; return true;
}

function burnVillage(state, v, by) {
  const flee = v.pop * 0.45; v.pop = Math.max(20, v.pop * 0.35); v.ruin = 1; v.burnt = state.year; v.stock = 0; v.cart = null; v.city.pop += flee * 0.8;
  if (Math.random() < 0.4) logEvent(state, `${state.nations[by].name} burns down a village near ${v.city.name} (${state.nations[villageOwner(state, v)].name})`);
}

function stepRural(world, state) {
  if (!state.villages) state.villages = []; // (saves from before the countryside)
  const N = world.size, { owner, nations } = state, rnd = Math.random, list = state.villages, alive = new Set(state.cities), town = new Int16Array(N * N), cs0 = state.cities, built = { has: (t) => town[t] > 0, get: (t) => cs0[town[t] - 1] }; // (tile -> number of its town + 1)
  cs0.forEach((c, n) => { for (let k = 0; k < c.size && k < c.footprint.length; k++) town[c.footprint[k]] = n + 1; if (c.castle) for (const t of c.castle.region) town[t] = n + 1; });
  const counts = new Map(), main = new Uint8Array(N * N); for (const r of state.routes) for (let k = 0; k < r.path.length; k++) if (roadTileLaid(r, k)) main[r.path[k]] = 1;
  for (const v of list) {
    const o = owner[v.y * N + v.x];
    const eaten = v.ground.some((t, k) => k < 2 && (built.has(t) || state.wallBlock.has(t))) && (built.get(v.ground[0]) || built.get(v.ground[1]) || v.city);
    if (eaten) { if (alive.has(eaten)) eaten.pop += v.pop; v.dead = true; continue; } // the town has reached it: its people are townspeople now
    if (v.ground.length > 2 && v.ground.some(t => built.has(t) || state.wallBlock.has(t))) v.ground = v.ground.filter((t, k) => k < 2 || !(built.has(t) || state.wallBlock.has(t)));
    if (o < 0 || !nations[o]) { v.pop -= 12; if (v.pop < 20) v.dead = true; continue; }
    let stale = !v.path;
    if (!alive.has(v.city) || owner[v.city.y * N + v.city.x] !== o) { // its market fell to another nation: it turns to the nearest city of its own
      let b = null, bd = 24; for (const c of state.cities) { const d = Math.hypot(c.x - v.x, c.y - v.y); if (d < bd && owner[c.y * N + c.x] === o) { bd = d; b = c; } }
      if (!b) { v.cart = null; if (!alive.has(v.city)) v.city = state.cities.reduce((p, q) => (!p || Math.hypot(q.x - v.x, q.y - v.y) < Math.hypot(p.x - v.x, p.y - v.y) ? q : p), null); if (!v.city || rnd() < 0.02) v.dead = true; continue; }
      if (b !== v.city) { v.city = b; stale = true; }
    }
    counts.set(v.city, (counts.get(v.city) || 0) + 1);
    if (!stale && (state.year + v.id) % 5 === 0) { const own = v.track.path.length - 1; const e = v.track.path[own], cs = v.city.castle; if (own > 1 && main[v.track.path[own - 1]]) stale = true; if (own === v.path.length - 1 && !built.has(e) && !(cs && cs.segs.some(s => s.i === e))) stale = true; /* (the town has drawn back from its end) */ for (let k = 0; k < v.path.length && !stale; k++) { const t = v.path[k]; if ((walledTile(state, t) && k < v.path.length - 1) || (k > own && k < v.path.length - 1 && !state.roadTiles.has(t)) || (k > 0 && k < v.path.length - 1 && built.get(t) === v.city)) stale = true; } }
    if (stale && !villageWay(world, state, v)) { v.dead = true; continue; }
    if (v.track.laid < v.track.path.length) layOn(world, state, v.track, 1);
    // people and harvest
    const cap = (v.town ? MINE_TOWN : VILLAGE_TRADES[v.kind].cap) * (0.55 + 0.45 * v.rich); v.ruin = Math.max(0, v.ruin - 0.02);
    v.pop += v.pop * 0.035 * (1 - v.pop / cap) * (1 - 0.7 * v.ruin) + (rnd() - 0.5) * 2; v.pop = Math.max(20, v.pop);
    v.stock = Math.min(40, v.stock + v.pop * VILLAGE_YIELD * (1 - v.ruin));
    stepCart(state, v);
  }
  if (state.year % 12 === 5) stepMines(world, state);
  if (list.some(v => v.dead)) { for (const v of list) if (v.dead) { if (v.track) leaveTrace(state, v.track); leaveRemains(state, v, v.ground, villageSize(v)); v.cart = v.track = v.path = v.city = null; } state.villages = state.villages.filter(v => !v.dead); } // its track lies on for a while
  // enemy armies on the march burn what they pass
  for (const a of state.corps) {
    if (a.mode !== 'march' || a.fight || a.troops < 60) continue;
    for (const v of state.villages) { if (Math.abs(v.x + 0.5 - a.x) > 2 || Math.abs(v.y + 0.5 - a.y) > 2 || state.year - (v.burnt ?? -99) < 40) continue; const o = villageOwner(state, v); if (o >= 0 && o !== a.nation && state.wars.has(pairKey(o, a.nation)) && rnd() < 0.2) { burnVillage(state, v, a.nation); break; } }
  }
  // a town that has grown big sends people into the country as long as there is room round it
  const out = (state.treks || []).filter(t => t.kind === 'country'); for (const t of out) counts.set(t.from, (counts.get(t.from) || 0) + 1);
  if (state.villages.length + out.length < VILLAGE_MAX * GOD.villages) {
    let taken = null, tries = 0; for (const c of state.cities) { const o = owner[c.y * N + c.x]; if (o < 0 || tries >= 3 || !canSend(state, c) || (counts.get(c) || 0) >= villageLimit(c) * Math.max(1, GOD.villages) || rnd() > 0.2) continue; tries++; sendVillagers(world, state, c, taken || (taken = takenLand(state))); }
  }
}

// The cart: `at` = 'field' (being loaded among the fields), 'go' (to town, full) or 'back' (empty); i = tiles along v.path
function stepCart(state, v) {
  const n = v.path.length - 1, shut = v.track.laid < v.track.path.length || (v.city.castle && castleBesieged(state, v.city)); let c = v.cart;
  if (!c) { if (v.stock > 0.5 && !shut && v.ruin < 0.6) v.cart = { at: 'field', t: 0, i: 0, load: 0 }; return; }
  if (c.at === 'field') { if (++c.t >= CART_LOADING && !shut) { c.load = Math.min(30, v.stock); v.stock -= c.load; c.at = 'go'; } return; }
  if (c.at === 'go') {
    c.i = Math.min(n, c.i + CART_SPEED); if (c.i < n) return;
    const m = v.city, pay = Math.min(Math.max(0, m.gold) * 0.2, c.load * cityPrice(m, v.res) * 0.25); m.stock[v.res] = Math.min(80, m.stock[v.res] + c.load); // sold on the market; the city earns on it by its trade
    m.gold += c.load * RES_VALUE[v.res] * 6 - pay * 0.5; c.load = 0; c.at = 'back'; return;
  }
  c.i = Math.max(0, c.i - CART_SPEED); if (c.i <= 0) v.cart = { at: 'field', t: 0, i: 0, load: 0 };
}
