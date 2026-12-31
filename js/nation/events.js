// Diplomacy and history: war, alliances, trade, land deals, colonies, revolutions, mergers
const WAR_MIN_YEARS = 75; // a war cannot end by chance before this many years (invasion fleets need time to arrive)
const MAX_NATIONS = 24; // (at the start; while a world runs GOD.nations is the limit, see god.js)
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const pairKey = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
const pairIds = (key) => key.split('-').map(Number);

function logEvent(state, text) {
  const line = `[Year ${state.year}] ${text}`;
  state.log.push(line);
  if (state.log.length > 300) state.log.shift(); // shown only in the event log box, not in the browser console
}

function alliesOf(state, id) {
  const out = [];
  for (const key of state.alliances.keys()) {
    const ids = pairIds(key);
    if (ids.includes(id)) out.push(ids[0] === id ? ids[1] : ids[0]);
  }
  return out;
}
const atWar = (state, id) => [...state.wars].some(k => pairIds(k).includes(id));

// Army plus half of each ally's army
function support(state, id) {
  let s = state.nations[id].army;
  for (const a of alliesOf(state, id)) s += state.nations[a].army * 0.5;
  for (const [v, o] of state.vassals) if (o.lord === id) s += state.nations[v].army * 0.5; // colonies send troops
  return Math.max(1, s + corpsTroops(state, id)); // soldiers in the field count too
}

function dropRelations(state, id) {
  for (const key of [...state.alliances.keys()]) if (pairIds(key).includes(id)) state.alliances.delete(key);
  for (const key of [...state.wars]) if (pairIds(key).includes(id)) state.wars.delete(key);
  for (const key of [...state.trades]) if (pairIds(key).includes(id)) state.trades.delete(key);
  for (const key of [...state.seaWars.keys()]) if (pairIds(key).includes(id)) state.seaWars.delete(key);
  for (const key of [...state.warStart.keys()]) if (pairIds(key).includes(id)) state.warStart.delete(key);
  state.vassals.delete(id); // a fallen nation is no longer a colony, and its colonies go free
  for (const [v, o] of [...state.vassals]) if (o.lord === id) state.vassals.delete(v);
}

// Are both nations at war with the same third nation?
function commonEnemy(state, a, b) {
  for (const key of state.wars) {
    const ids = pairIds(key);
    if (!ids.includes(a)) continue;
    const z = ids[0] === a ? ids[1] : ids[0];
    if (z !== b && state.wars.has(pairKey(b, z))) return true;
  }
  return false;
}

// Find every border between two different nations
function scanBorders(state) {
  const { size, owner } = state;
  const edges = new Map(), any = [];
  const lists = []; // by the two ids: the text key is only made once per pair, not for every tile
  const add = (a, b, i, j) => {
    const n = a < b ? a * 128 + b : b * 128 + a; let l = lists[n]; if (!l) edges.set(pairKey(a, b), l = lists[n] = []);
    l.push(a < b ? [i, j] : [j, i]); // [tile of lower id, tile of higher id]
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x, a = owner[i];
      if (a < 0) continue;
      any[a] = i;
      if (x + 1 < size && owner[i + 1] >= 0 && owner[i + 1] !== a) add(a, owner[i + 1], i, i + 1);
      if (y + 1 < size && owner[i + size] >= 0 && owner[i + size] !== a) add(a, owner[i + size], i, i + size);
    }
  return { edges, any };
}

// A dead nation's slot (id, name) is freed for reuse, so nations can come and go forever
// (only living nations count towards the limit).
function freeNation(state, id) {
  const n = state.nations[id];
  if (n.freed) return;
  n.freed = true;
  state.freeIds.push(id);
  state.usedNames.delete(n.name);
  if (state.topId === id) state.topId = null;
  for (const sh of state.ships) if (sh.invasion && sh.invasion.enemy === id) sh.invasion = null;
  const at = (c) => (c ? state.owner[c.y * state.size + c.x] : -1);
  for (const sh of state.ships) {
    if (sh.nation === id) { const o = sh.kind === 'trade' ? [at(sh.from), at(sh.to)].find(k => k >= 0 && k !== id) : undefined; if (o !== undefined) { sh.nation = o; sh.layup = true; } else adoptShip(state, sh); } // war ships go over to whoever holds their port, merchants too
    if (sh.partner === id) { sh.partner = sh.nation; sh.layup = true; }
  }
  state.ships = state.ships.filter(sh => sh.nation !== id);
}

function newNation(state, rnd, capital, gold) {
  const id = state.freeIds.length ? state.freeIds.pop() : state.nations.length;
  const color = pickNationColor(rnd, state.nations.filter((_, i) => i !== id)); // a colour no living nation has
  const flag = makeFlag(rnd, color);
  const n = { id, name: uniqueName(rnd, state.usedNames, SYL_A, SYL_B, ''), color, flag, capital, gold };
  n.canvas = makeFlagCanvas(flag);
  n.url = n.canvas ? n.canvas.toDataURL() : '';
  state.nations[id] = n;
  return n;
}

// Civil war: a region of a large nation rises against its ruler. It is a nation only when it has won (realm.js)
function revolt(world, state, parent, why) {
  const { owner, size } = state, rnd = Math.random;
  // the breakaway region is centered on one of the parent's cities (never its capital), so the new nation has a city
  const cands = (state.byNation.get(parent.id) || []).filter(c => !c.capital && !c.fort && !c.decline);
  if (!cands.length) return;
  const sc = cands[Math.floor(rnd() * cands.length)], seed = sc.y * size + sc.x;
  const rebel = newNation(state, rnd, { x: seed % size, y: (seed / size) | 0 }, Math.max(0, parent.gold) / 2);
  parent.gold -= rebel.gold;
  const target = Math.floor(parent.tiles * (0.3 + rnd() * 0.15));
  // The breakaway region grows along low values of a noise field (plus a small distance cost),
  // so its border follows the noise and looks natural instead of a round blob.
  const noise = makeNoise(world.seed + 9000 + state.year);
  const sx = seed % size, sy = (seed / size) | 0;
  const keyOf = (j) => {
    const x = j % size, y = (j / size) | 0;
    return fbm(noise, x * 0.09, y * 0.09, 3) + Math.hypot(x - sx, y - sy) * 0.015;
  };
  const heap = new MinHeap(), seen = new Set([seed]);
  heap.push(keyOf(seed), seed);
  let count = 0;
  while (heap.size && count < target) {
    const i = heap.pop();
    owner[i] = rebel.id; count++;
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (!seen.has(j) && owner[j] === parent.id) { seen.add(j); heap.push(keyOf(j), j); }
    }
  }
  state.wars.add(pairKey(parent.id, rebel.id)); state.warStart.set(pairKey(parent.id, rebel.id), state.year);
  raiseRebels(state, parent, rebel, count);
  logEvent(state, `Civil war in ${parent.name}: ${rebel.name} rises against the crown with ${count} tiles${why ? ' (' + why + ')' : ''}`);
}

function mergeNations(state, a, b, forceBig, quiet) {
  const { nations, owner } = state;
  const [big, small] = forceBig === a ? [nations[a], nations[b]] : forceBig === b ? [nations[b], nations[a]]
    : nations[a].tiles >= nations[b].tiles ? [nations[a], nations[b]] : [nations[b], nations[a]];
  for (let i = 0; i < owner.length; i++) if (owner[i] === small.id) owner[i] = big.id;
  big.gold += Math.max(0, small.gold);
  for (const sh of state.ships) { // the fallen nation's whole fleet now belongs to the winner
    if (sh.nation === small.id) sh.nation = big.id;
    if (sh.partner === small.id) sh.partner = big.id;
    if (sh.invasion && sh.invasion.enemy === small.id) sh.invasion.enemy = big.id;
    if (sh.invasion && sh.invasion.enemy === sh.nation) sh.invasion = null;
  }
  for (const sh of state.ships) if (sh.kind === 'trade' && sh.partner === sh.nation) sh.layup = true; // no trading with yourself
  for (const c of state.corps || []) { // the armies of the fallen nation join the winner (they would vanish with their nation otherwise)
    if (c.nation === small.id) { c.nation = big.id; c.ref = big; if (c.enemy === big.id) c.enemy = -1; c.route = null; c.hroute = null; }
    else if (c.enemy === small.id) c.enemy = big.id; // (the slot of the fallen nation is reused later)
  }
  for (const L of state.landings || []) { if (L.nation === small.id) L.nation = big.id; if (L.enemy === small.id) L.enemy = big.id; if (L.nation === big.id) L.ref = big; if (L.enemy === L.nation) L.enemy = -1; }
  for (const c of state.cities) if (c.castle && c.castle.siege && c.castle.siege.att === small.id) c.castle.siege.att = big.id;
  small.tiles = 0; small.dead = true;
  dropRelations(state, small.id);
  freeNation(state, small.id);
  if (!quiet) logEvent(state, `${small.name} merges into ${big.name}`);
}

// Flag positions: one per separate piece of territory (pieces separated by sea, other nations or distance).
// Each flag sits on a tile of its own piece, near its middle. Small pieces only get a flag if they are
// big enough; the largest piece of every nation always gets one.
function updateFlagSpots(state) {
  const { size, owner, nations } = state, N = size * size;
  function label(grid, groups, minSize) {
    const seen = new Uint8Array(N), spots = groups.map(() => []), stack = new Int32Array(N), tiles = new Int32Array(N); // typed arrays: this runs over the whole map every 3rd year
    for (let s0 = 0; s0 < N; s0++) {
      const g = grid[s0];
      if (g < 0 || seen[s0]) continue;
      seen[s0] = 1;
      let sp = 0, nt = 0, sx = 0, sy = 0;
      stack[sp++] = s0;
      while (sp) {
        const i = stack[--sp], x = i % size, y = (i - x) / size;
        tiles[nt++] = i; sx += x; sy += y;
        if (x + 1 < size && !seen[i + 1] && grid[i + 1] === g) { seen[i + 1] = 1; stack[sp++] = i + 1; }
        if (x > 0 && !seen[i - 1] && grid[i - 1] === g) { seen[i - 1] = 1; stack[sp++] = i - 1; }
        if (y + 1 < size && !seen[i + size] && grid[i + size] === g) { seen[i + size] = 1; stack[sp++] = i + size; }
        if (y > 0 && !seen[i - size] && grid[i - size] === g) { seen[i - size] = 1; stack[sp++] = i - size; }
      }
      const cx = sx / nt, cy = sy / nt;
      let best = tiles[0], bd = Infinity;
      for (let k = 0; k < nt; k++) { const i = tiles[k], ex = (i % size) - cx, ey = ((i / size) | 0) - cy, d = ex * ex + ey * ey; if (d < bd) { bd = d; best = i; } }
      spots[g].push({ x: best % size, y: (best / size) | 0, size: nt });
    }
    return spots.map(list => {
      list.sort((a, b) => b.size - a.size);
      const total = list.reduce((a, c) => a + c.size, 0);
      return list.filter((p, k) => k === 0 || p.size >= Math.max(minSize, total * 0.08));
    });
  }
  const ns = label(owner, nations, 25);
  nations.forEach((n, i) => { n.spots = ns[i]; });
}

// What a war costs a nation every year: a fixed amount plus upkeep that grows with its army
const warCost = (n) => 60 + n.army * 0.006;

// Price level: everything that costs gold is scaled by how much gold exists in the world (average treasury)
// and how rich the nations involved are. When the world is flush, prices rise; poor nations pay little.
const BASE_GOLD = 150000; // an average treasury of this size means a price level of 1
function worldAvgGold(state) {
  if (state.avgYear !== state.year) {
    const live = state.nations.filter(n => n.tiles > 0);
    state.avgYearV = live.reduce((a, n) => a + Math.max(0, n.gold), 0) / Math.max(1, live.length);
    state.avgYear = state.year;
  }
  return state.avgYearV;
}
function priceLevel(state, ...ids) {
  const world = Math.max(0.02, worldAvgGold(state) / BASE_GOLD);
  const mine = ids.length ? Math.max(0.02, ids.reduce((a, id) => a + Math.max(0, state.nations[id].gold), 0) / ids.length / BASE_GOLD) : world;
  return clamp(Math.sqrt(world * mine), 0.2, 12); // both the world's money and the parties' own wealth push prices up
}
const spend = (state, base, ...ids) => base * priceLevel(state, ...ids) * GOD.price;

// Border land is bought and sold for gold between nations that are not at war
function landDeal(world, state, buyer, seller, list) {
  const { owner, size } = state, rnd = Math.random;
  const cap = seller.capital.y * size + seller.capital.x;
  const px = priceLevel(state, buyer.id, seller.id); // price level for this deal
  const maxTiles = Math.min(8 + Math.floor(rnd() * 33), Math.floor(seller.tiles * 0.15), Math.floor((buyer.gold - 500 * px) / (60 * px)));
  if (maxTiles < 8) return;
  const cityAt = new Set(state.cities.map(c => c.y * size + c.x)), towns = state.cities.filter(c => owner[c.y * size + c.x] === seller.id), close = (i) => towns.some(c => Math.hypot(c.x - i % size, c.y - ((i / size) | 0)) < 8); // nobody sells the land round his towns
  const heap = new MinHeap(), seen = new Set(), taken = [];
  const seeds = list.map(([ia, ib]) => (seller.id < buyer.id ? ia : ib)).filter(t => t !== cap);
  if (!seeds.length) return;
  const seed = seeds[Math.floor(rnd() * seeds.length)], sx = seed % size, sy = (seed / size) | 0; // one chunk, from one border tile
  seen.add(seed); heap.push(0, seed);
  let price = 0;
  while (heap.size && taken.length < maxTiles) {
    const i = heap.pop();
    if (owner[i] !== seller.id || i === cap || close(i)) continue;
    const value = (30 + RES_VALUE[world.res[i]] * 20 + (cityAt.has(i) ? 300 : 0)) * px; // resources and towns raise the price
    if (price + value > buyer.gold - 500 * px) break;
    price += value; taken.push(i);
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (!seen.has(j) && owner[j] === seller.id) { seen.add(j); heap.push(Math.hypot(nx - sx, ny - sy) + rnd() * 1.5, j); }
    }
  }
  if (taken.length < 8) return;
  for (const i of taken) owner[i] = buyer.id;
  buyer.gold -= price; seller.gold += price;
  logEvent(state, `${buyer.name} buys ${taken.length} tiles of land from ${seller.name} for ${Math.round(price).toLocaleString()} gold`);
}

// The losing side surrenders: it becomes a colony of the winner, pays a big sum or hands over land along the
// front, and keeps paying tribute every year afterwards (see stepEvents). The war ends.
function makeColony(world, state, weak, lord, list, key) {
  const { owner, size, nations } = state, rnd = Math.random;
  const w = nations[weak], l = nations[lord];
  let terms;
  if (w.gold > spend(state, 600, weak, lord) && rnd() < 0.5) {
    const pay = Math.round(w.gold * 0.7);
    w.gold -= pay; l.gold += pay;
    terms = `pays ${pay.toLocaleString()} gold`;
  } else {
    const want = Math.max(10, Math.floor(w.tiles * (0.1 + rnd() * 0.15)));
    const heap = new MinHeap(), seen = new Set();
    // one compact chunk, grown from a single tile on the front (not scattered pieces)
    const [pa0, pb0] = list[Math.floor(rnd() * list.length)], seed = weak < lord ? pa0 : pb0, sx = seed % size, sy = (seed / size) | 0;
    seen.add(seed); heap.push(0, seed);
    let count = 0;
    while (heap.size && count < want) {
      const i = heap.pop();
      if (owner[i] !== weak) continue;
      owner[i] = lord; count++;
      const x = i % size, y = (i / size) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (!seen.has(j) && owner[j] === weak) { seen.add(j); heap.push(Math.hypot(nx - sx, ny - sy) + rnd() * 1.5, j); }
      }
    }
    terms = `cedes ${count} tiles`;
  }
  state.vassals.set(weak, { lord, since: state.year, rate: 0 });
  for (const set of [state.wars, state.trades]) set.delete(key);
  state.warStart.delete(key);
  state.seaWars.delete(key); state.alliances.delete(key);
  logEvent(state, `${w.name} surrenders to ${l.name} and becomes its colony (${terms}); it must keep paying tribute`);
}

function stepEvents(world, state, woods = true) { for (const _ of eventYear(world, state, woods)); } // all of it at once
function* eventYear(world, state, woods = true) { // yield = a place where the page may draw in between (main.js); woods = false: the life of the woods is done as a task of its own
  const rnd = Math.random;
  const { nations, owner, size } = state;
  const { edges, any } = scanBorders(state);
  indexCities(state);
  assignCapitals(state);

  // Fallen nations (capitals move automatically when a capital city is lost)
  for (const n of nations) {
    if (n.tiles === 0 && !n.dead) { n.dead = true; logEvent(state, `${n.name} has fallen`); dropRelations(state, n.id); freeNation(state, n.id); }
  }

  // War declarations: neighbors only
  for (const [key, list] of edges) {
    if (state.wars.has(key) || state.alliances.has(key)) continue;
    const [a, b] = pairIds(key), na = nations[a], nb = nations[b];
    if (na.rebel || nb.rebel) continue; // others wait how a civil war ends
    if (state.vassals.get(a)?.lord === b || state.vassals.get(b)?.lord === a) continue; // lord and colony do not fight
    let p = 0.0025 * GOD.war * (state.trades.has(key) ? 0.4 : 1);
    if (list.length < 8) p *= 0.3;
    if (state.vassals.has(a) || state.vassals.has(b)) p *= 0.15;
    if (rnd() >= p) continue;
    const [att, def] = rnd() < 0.5 ? [na, nb] : [nb, na];
    state.wars.add(key);
    state.trades.delete(key);
    att.gold -= spend(state, 200, att.id) + Math.max(0, att.gold) * 0.05; // mobilization costs money
    logEvent(state, `${att.name} declares war on ${def.name} (border dispute)`);
  }

  // Wars across the sea: nations with ports on the same sea can fight without a shared border
  const liveNow = nations.filter(n => n.tiles > 0 && !n.rebel);
  const portsOf = (id) => state.cities.filter(c => c.dock && owner[c.y * size + c.x] === id);
  for (let k = 0; k < 3 && liveNow.length > 1; k++) {
    const x = liveNow[Math.floor(rnd() * liveNow.length)], y = liveNow[Math.floor(rnd() * liveNow.length)];
    if (x === y || x.gold < spend(state, 300, x.id)) continue;
    const key = pairKey(x.id, y.id), vl = state.vassals;
    if (edges.has(key) || state.wars.has(key) || state.alliances.has(key) || vl.get(x.id)?.lord === y.id || vl.get(y.id)?.lord === x.id) continue;
    const px = portsOf(x.id), py = portsOf(y.id);
    if (!px.length || !py.length) continue;
    const seas = new Set(py.map(c => world.waterComp[c.dock.y * size + c.dock.x]));
    if (!px.some(c => seas.has(world.waterComp[c.dock.y * size + c.dock.x]))) continue;
    let p = 0.01 * GOD.war * (state.trades.has(key) ? 0.4 : 1);
    if (vl.has(x.id)) p *= 0.15;
    if (rnd() >= p) continue;
    const att = rnd() < 0.5 ? x : y, def = att === x ? y : x;
    state.wars.add(key); state.seaWars.set(key, state.year); state.trades.delete(key);
    att.gold -= spend(state, 200, att.id) + Math.max(0, att.gold) * 0.05;
    logEvent(state, `${att.name} declares war on ${def.name} across the sea`);
  }

  // Fighting: cities send corps to the front, corps march and fight, and border tiles change hands where they press
  yield; yield* stepCorps(world, state, edges); yield;
  stepCastles(world, state);
  stepRevolts(state);
  for (const key of [...state.wars]) {
    const [a, b] = pairIds(key), na = nations[a], nb = nations[b];
    const list = edges.get(key);
    if (isRebelPair(state, a, b)) { if (list) fightFront(world, state, a, b, list); na.gold -= spend(state, warCost(na), a) * 0.5; nb.gold -= spend(state, warCost(nb), b) * 0.3; continue; } // (stepRevolts ends it)
    if (!list && !state.seaWars.has(key) && na.tiles && nb.tiles && state.year - (state.warStart.get(key) ?? state.year) < WAR_MIN_YEARS * GOD.warlen) state.seaWars.set(key, state.warStart.get(key) ?? state.year); // the border is gone early: it goes on as a sea war
    if (!list && state.seaWars.has(key) && na.tiles && nb.tiles && (rnd() >= 0.006 / GOD.warlen || state.year - (state.seaWars.get(key) ?? 0) < WAR_MIN_YEARS * GOD.warlen)) { na.gold -= spend(state, warCost(na), a) * 0.5; nb.gold -= spend(state, warCost(nb), b) * 0.5; continue; } // sea war: waiting for a fleet to land (still costs money)
    // A war lasts at least WAR_MIN_YEARS and never ends by chance while an invasion ship of either side is still under way
    const began = state.seaWars.get(key) ?? state.warStart.get(key) ?? state.year;
    const wantsPeace = state.year - began >= WAR_MIN_YEARS * GOD.warlen && !state.ships.some(sh => sh.invasion && (sh.nation === a ? sh.invasion.enemy === b : sh.nation === b && sh.invasion.enemy === a)) && rnd() < (0.008 + (na.gold < 0 || nb.gold < 0 ? 0.02 : 0)) / GOD.warlen;
    if (!list || na.tiles === 0 || nb.tiles === 0 || wantsPeace) { // a broke nation wants peace
      state.wars.delete(key); state.seaWars.delete(key); state.warStart.delete(key);
      if (na.tiles && nb.tiles) logEvent(state, `${na.name} and ${nb.name} make peace`);
      continue;
    }
    if (!state.warStart.has(key)) state.warStart.set(key, state.year);
    const sa = support(state, a), sb = support(state, b), pa = sa / (sa + sb);
    // A nation that is clearly losing may surrender and become a colony of the winner
    const weak = pa < 0.35 ? a : pa > 0.65 ? b : -1;
    if (weak >= 0) {
      const lordId = weak === a ? b : a, wShare = weak === a ? pa : 1 - pa;
      if (!state.vassals.has(weak) && !state.vassals.has(lordId) && nations[weak].tiles >= 20 && rnd() < 0.012 * (0.35 - wShare) / 0.35) {
        makeColony(world, state, weak, lordId, list, key);
        continue;
      }
    }
    fightFront(world, state, a, b, list);
    na.gold -= spend(state, warCost(na), a); nb.gold -= spend(state, warCost(nb), b);
  }

  yield; stepWarEffects(world, state, edges); yield;
  if (woods && typeof Forest !== 'undefined') for (const _ of Forest.step(world, state));

  // Alliances between neighbors (more likely against a common enemy)
  for (const [key] of edges) {
    if (state.wars.has(key) || state.alliances.has(key)) continue;
    const [a, b] = pairIds(key);
    if (nations[a].dead || nations[b].dead || nations[a].rebel || nations[b].rebel || state.vassals.get(a)?.lord === b || state.vassals.get(b)?.lord === a) continue;
    let p = 0.003 * GOD.ally * (state.trades.has(key) ? 2 : 1) * (commonEnemy(state, a, b) ? 4 : 1);
    if (rnd() < p) { state.alliances.set(key, state.year); logEvent(state, `${nations[a].name} and ${nations[b].name} form an alliance`); }
  }
  for (const key of [...state.alliances.keys()]) {
    if (rnd() < 0.0015) {
      const [a, b] = pairIds(key);
      state.alliances.delete(key);
      logEvent(state, `The alliance of ${nations[a].name} and ${nations[b].name} ends`);
    }
  }

  // Nations fighting the same enemy sometimes ally, even without a shared border
  const liveList = nations.filter(n => n.tiles > 0 && !n.rebel);
  for (let k = 0; k < 4 && liveList.length > 1; k++) {
    const x = liveList[Math.floor(rnd() * liveList.length)], y = liveList[Math.floor(rnd() * liveList.length)];
    if (x === y) continue;
    const key = pairKey(x.id, y.id);
    if (state.wars.has(key) || state.alliances.has(key) || state.vassals.get(x.id)?.lord === y.id || state.vassals.get(y.id)?.lord === x.id) continue;
    if (!commonEnemy(state, x.id, y.id) || rnd() >= 0.05 * GOD.ally) continue;
    state.alliances.set(key, state.year);
    logEvent(state, `${x.name} and ${y.name} ally against their common enemy`);
  }

  // Trade: neighbors not at war swap their main products and both earn gold
  for (const [key] of edges) {
    if (state.wars.has(key) || state.trades.has(key) || rnd() >= 0.01 * GOD.treaty) continue;
    const [a, b] = pairIds(key); if (nations[a].dead || nations[b].dead || nations[a].rebel || nations[b].rebel) continue;
    state.trades.add(key);
    logEvent(state, `${nations[a].name} and ${nations[b].name} start trading (${nations[a].industry === nations[b].industry ? 'both rich in ' + nations[a].industry : nations[a].industry + ' for ' + nations[b].industry})`);
  }
  for (const key of [...state.trades]) {
    const [a, b] = pairIds(key), na = nations[a], nb = nations[b];
    if (!na.tiles || !nb.tiles) { state.trades.delete(key); continue; }
    if (rnd() < 0.001) { state.trades.delete(key); logEvent(state, `Trade between ${na.name} and ${nb.name} collapses`); }
  }

  // Land deals: neighbors that are not at war buy and sell border land for gold
  for (const [key, list] of edges) {
    if (state.wars.has(key)) continue;
    const [a, b] = pairIds(key), na = nations[a], nb = nations[b];
    if (state.vassals.has(a) || state.vassals.has(b) || na.rebel || nb.rebel || list.length < 6) continue;
    const [buyer, seller] = na.gold >= nb.gold ? [na, nb] : [nb, na];
    if (buyer.gold < spend(state, 2000, buyer.id, seller.id)) continue;
    const p = 0.0012 * (seller.gold < spend(state, 500, buyer.id, seller.id) ? 4 : 1) * (state.alliances.has(key) ? 2 : 1) * (state.trades.has(key) ? 1.5 : 1); // a poor seller is keener
    if (rnd() >= p) continue;
    landDeal(world, state, buyer, seller, list);
    break; // at most one deal per year
  }
  if (state.year % 20 === 0) for (const [t, y] of [...state.holdUntil]) if (y <= state.year) state.holdUntil.delete(t);

  // The world's biggest nation: the longer it stays on top, the harder it is to hold together
  let top = null;
  for (const n of liveNow) if (!top || n.tiles > top.tiles) top = n;
  if (top && state.topId !== top.id) { state.topId = top.id; state.topSince = state.year; }

  // Revolution: the chance grows steeply with size (a small nation almost never splits, a huge one often does)
  for (const n of nations) {
    if (n.tiles < 400 || n.rebel || nations.filter(q => q.tiles > 0).length >= GOD.nations || rebelsOf(state, n.id).length) continue;
    const sizeF = Math.pow(n.tiles / 3000, 2); // 0.02 at 400 tiles, 1 at 3000, 4 at 6000
    const reign = n.id === state.topId ? state.year - state.topSince : 0;
    const dom = reign > 20 ? Math.min(0.03, (reign - 20) / 10 * 0.0005) : 0;
    const strain = Math.min(1, sizeF * 2); // debt, war and long rule matter mostly for big nations
    const p = Math.min(0.05, 0.00001 + 0.0005 * sizeF + strain * ((n.gold < 0 ? 0.003 : 0) + (atWar(state, n.id) ? 0.0004 : 0) + dom * 0.3));
    if (rnd() < p * GOD.revolt) { revolt(world, state, n, dom * 0.3 * strain > p / 2 ? 'the empire is too big to hold together' : 0.0005 * sizeF > p / 2 ? 'too large to govern' : n.gold < 0 ? 'bankruptcy' : ''); break; }
  }

  // Plague
  for (const n of nations) {
    if (n.tiles > 0 && rnd() < 0.0006 * GOD.plague) { for (const c of state.byNation.get(n.id) || []) c.pop *= 0.8; logEvent(state, `Plague strikes ${n.name}`); }
  }

  // Colonies pay tribute to their overlord every year; they may break free, or be annexed after a long time
  for (const [vid, v] of [...state.vassals]) {
    const vn = nations[vid], ln = nations[v.lord];
    if (vn.tiles === 0 || ln.tiles === 0) { state.vassals.delete(vid); continue; }
    const main = RES_NAMES.indexOf(vn.industry);
    const tribute = Math.max(0, (vn.income || 0) * 0.2 + (main > 0 ? vn.res[main] * RES_VALUE[main] * 0.03 : 0)) * priceLevel(state, vid, v.lord); // gold plus its main resource, at today's prices
    vn.gold -= tribute; ln.gold += tribute; v.rate = tribute;
    const pFree = 0.0006 + (atWar(state, v.lord) ? 0.002 : 0) + (vn.army > ln.army ? 0.004 : 0) + (vn.gold < 0 ? 0.003 : 0);
    if (rnd() < pFree) {
      state.vassals.delete(vid);
      logEvent(state, `${vn.name} breaks free from ${ln.name}`);
      if (rnd() < 0.3) state.wars.add(pairKey(vid, v.lord)); // war of independence
    } else if (state.year - v.since >= 150 && rnd() < 0.0015) {
      logEvent(state, `${ln.name} annexes its colony ${vn.name}`);
      mergeNations(state, v.lord, vid, v.lord);
      break;
    }
  }

  // Merger: long-time allies can unite
  for (const [key, start] of [...state.alliances]) {
    const [a, b] = pairIds(key);
    if (state.year - start >= 80 && rnd() < 0.004) { mergeNations(state, a, b); break; }
  }

  updateStats(world, state, false);
  if (state.year % 3 === 0 || !nations[0].spots) updateFlagSpots(state);
  for (const n of nations) { // no city, no people: land without a city is abandoned after a while
    if (n.tiles === 0) continue;
    n.noCity = n.cities === 0 ? (n.noCity || 0) + 1 : 0;
    if (n.noCity > 30) {
      for (let i = 0; i < owner.length; i++) if (owner[i] === n.id) owner[i] = -1;
      logEvent(state, `${n.name} collapses: no city is left to hold its land`);
    }
  }
}
