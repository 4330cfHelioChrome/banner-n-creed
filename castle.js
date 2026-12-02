// castle.js: castles. A rich, big inland city builds a ring of walls with towers and gates around its core. Walls have hit
// points: they are damaged by siege engines, repaired in peace and rebuilt when destroyed. A castle makes its garrison much
// stronger, protects the land around it from the normal border fighting, and has to be besieged to be taken.
// Roads only pass the walls through gates (landPath treats wall tiles as blocked), and caravans stop while a city is besieged.
// Cities on a coast or with a harbor never get walls (and a castle city never builds a harbor).
const CASTLE_COST = 3000;        // base price (scaled by the price level)
const CASTLE_MIN_POP = 70000, CASTLE_MIN_SIZE = 24;
const SEG_HP = { wall: 100, tower: 180, gate: 70 };
const CASTLE_BUILD_STEP = 4;     // wall segments finished per year
const CASTLE_WATER_GAP = 2;      // no water within R + this many tiles of the city (no castles on the coast)

// Tiles of the wall ring (Chebyshev distance R from the city), clockwise from the top-left corner
function castleRing(R, cx, cy) {
  const out = [];
  for (let dx = -R; dx < R; dx++) out.push([cx + dx, cy - R]);
  for (let dy = -R; dy < R; dy++) out.push([cx + R, cy + dy]);
  for (let dx = R; dx > -R; dx--) out.push([cx + dx, cy + R]);
  for (let dy = R; dy > -R; dy--) out.push([cx - R, cy + dy]);
  return out;
}

function castleRadius(c) { return clamp(Math.round(Math.sqrt(c.size) * 0.55) + 1, 3, 6); }

// Can the city have walls? Not near any water (sea, lake): a walled city beside the water looks wrong and has a harbor anyway.
function castleSiteOk(world, state, c, R) {
  if (c.dock || c.rdock) return false;
  const size = world.size, r = R + CASTLE_WATER_GAP;
  if (c.x - r < 1 || c.y - r < 1 || c.x + r >= size - 1 || c.y + r >= size - 1) return false;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) if (isWater(world, c.x + dx, c.y + dy)) return false;
  const id = state.owner[c.y * size + c.x];
  let own = 0, n = 0;
  for (const [x, y] of castleRing(R, c.x, c.y)) { n++; if (state.owner[y * size + x] === id) own++; }
  return own >= n * 0.85;
}

const castleBuilt = (c) => c.castle && c.castle.progress >= c.castle.segs.length * 0.6;
const castleBesieged = (state, c) => !!(c.castle && c.castle.siege && c.castle.siege.year >= state.year - 1);

// Fraction (0-1) of the walls' and towers' hit points that are left, counting unfinished parts as missing
function castleHealth(c) {
  const cs = c.castle;
  if (!cs) return 0;
  let hp = 0, max = 0, tw = 0, twMax = 0;
  for (const g of cs.segs) {
    max += g.max;
    if (!g.on) continue;
    hp += Math.max(0, g.hp);
    if (g.type === 'tower') { tw += Math.max(0, g.hp); twMax += g.max; }
  }
  for (const g of cs.segs) if (!g.on && g.type === 'tower') twMax += g.max;
  return { wall: max ? hp / max : 0, towers: twMax ? tw / twMax : 0 };
}

// How much a castle multiplies the strength of the garrison that defends it (1 = no castle)
function cityDefense(c) {
  if (!c.castle) return 1;
  const h = castleHealth(c);
  return 1 + 2.2 * h.wall * (0.5 + 0.5 * h.towers);
}

// Protected land: the ground inside the walls cannot be taken in border fighting while the walls stand
function castleShields(state, tile) {
  const c = state.castleZone.get(tile);
  return !!c && castleHealth(c).wall > 0.25;
}

function planCastle(world, state, c, R) {
  const size = world.size, ring = castleRing(R, c.x, c.y), gates = new Set(), len = ring.length;
  // gates where roads already cross the ring; at least two (opposite sides) otherwise
  const idxOf = new Map(ring.map(([x, y], k) => [y * size + x, k]));
  const cross = [];
  for (const r of state.routes) for (const t of r.path) if (idxOf.has(t)) { const k = idxOf.get(t); if (!cross.some(q => Math.min((q - k + len) % len, (k - q + len) % len) < 3)) cross.push(k); }
  for (const k of cross.slice(0, 6)) gates.add(k);
  if (gates.size < 2) for (const k of [R, 3 * R, 5 * R, 7 * R]) { if (gates.size >= 4) break; if (![...gates].some(q => Math.min((q - k + len) % len, (k - q + len) % len) < 3)) gates.add(k); }
  const segs = ring.map(([x, y], k) => {
    const corner = k % (2 * R) === 0, type = gates.has(k) ? 'gate' : (corner || k % 6 === 3) ? 'tower' : 'wall';
    return { x, y, i: y * size + x, type, hp: 0, max: SEG_HP[type], on: false };
  });
  // the wall rises from a random point round the ring
  const start = Math.floor(Math.random() * len), order = segs.map((g, k) => segs[(start + k) % len]);
  return { R, segs, order, progress: 0, since: state.year, siege: null, nextWorks: 0 };
}

function rebuildCastleMaps(state) {
  const block = new Set(), zone = new Map(), size = state.size;
  for (const c of state.cities) {
    const cs = c.castle;
    if (!cs) continue;
    for (const g of cs.segs) if (g.on && g.hp > 0 && g.type !== 'gate') block.add(g.i);
    if (castleBuilt(c)) for (let dy = -cs.R; dy <= cs.R; dy++) for (let dx = -cs.R; dx <= cs.R; dx++) zone.set((c.y + dy) * size + (c.x + dx), c);
  }
  state.wallBlock = block; state.castleZone = zone;
}

// Corps of enemies that stand near a castle (they are the besiegers)
function besiegersOf(state, c) {
  const id = state.owner[c.y * state.size + c.x], R = c.castle.R, out = [];
  for (const k of state.corps) {
    if (k.nation === id || k.sortie || k.mode === 'home' || k.mode === 'stranded' || !state.wars.has(pairKey(k.nation, id))) continue;
    if (Math.hypot(k.x - (c.x + 0.5), k.y - (c.y + 0.5)) <= R + 5) out.push(k);
  }
  return out;
}

function damageSeg(state, c, g, dmg, why) {
  if (!g.on || g.hp <= 0) return;
  g.hp -= dmg;
  if (g.hp <= 0) {
    g.hp = 0; g.fell = state.year;
    if (!c.castle.breached) { c.castle.breached = true; logEvent(state, `The walls of ${c.name} are breached`); }
    pushEffect(state, g.x + 0.5, g.y + 0.5, 'boom');
  } else if (Math.random() < 0.3) pushEffect(state, g.x + 0.5, g.y + 0.5, 'boom');
}

function nearestSeg(c, x, y, pred) {
  let best = null, bd = Infinity;
  for (const g of c.castle.segs) { if (!g.on || g.hp <= 0 || (pred && !pred(g))) continue; const d = Math.hypot(g.x + 0.5 - x, g.y + 0.5 - y); if (d < bd) { bd = d; best = g; } }
  return best;
}

function captureCastle(world, state, c, att, def, troops) {
  const { owner, size, nations } = state, R = c.castle.R;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const x = c.x + dx, y = c.y + dy;
    if (x >= 0 && y >= 0 && x < size && y < size && owner[y * size + x] === def) owner[y * size + x] = att;
  }
  for (const t of c.footprint.slice(0, c.size)) if (owner[t] === def) owner[t] = att;
  const loot = c.gold * 0.5;
  nations[att].gold += loot; c.gold -= loot;
  c.pop *= 0.85; c.army = troops * 0.3; c.damage = Math.min(1, (c.damage || 0) + 0.3); c.warYear = state.year;
  for (const g of c.castle.segs) if (g.on) g.hp = Math.max(g.hp, g.max * 0.4);
  c.castle.siege = null; c.castle.breached = false;
  logEvent(state, `${nations[att].name} storms and takes the castle of ${c.name} from ${nations[def].name}`);
}

// Soldiers of a besieged city sally out against the besiegers (a real corps: it marches out and fights like any other)
function sortieFrom(state, c, target) {
  if (state.corps.some(k => k.sortie && k.home === c)) return;
  const id = state.owner[c.y * state.size + c.x], troops = c.army * 0.3;
  if (troops < 40) return;
  c.army -= troops;
  state.corps.push({ id: corpsId++, nation: id, ref: state.nations[id], enemy: target.nation, x: c.x + 0.5, y: c.y + 0.5, troops, tx: target.x, ty: target.y, home: c, mode: 'march', fight: null, fx: target.x - c.x, fy: target.y - c.y, born: state.year, sortie: true });
}

function stepSiege(world, state, c, foes) {
  const { nations, owner, size } = state, rnd = Math.random, cs = c.castle, id = owner[c.y * size + c.x];
  const A = foes.reduce((a, k) => a + k.troops, 0), att = foes[0].nation;
  if (!cs.siege) { cs.siege = { start: state.year, year: state.year, att }; logEvent(state, `${nations[att].name} lays siege to ${c.name}`); }
  cs.siege.year = state.year; cs.siege.att = att;
  const age = state.year - cs.siege.start, h = castleHealth(c);
  // siege engines batter the walls: rams the walls and gates, catapults walls and towers, ballistae the defenders
  for (const k of foes) {
    const e = k.engines;
    if (!e || k.fight) continue;
    for (let n = 0; n < (e.ram || 0); n++) { const g = nearestSeg(c, k.x, k.y, (q) => q.type !== 'tower'); if (g) damageSeg(state, c, g, 14 + rnd() * 10, 'ram'); }
    for (let n = 0; n < (e.cat || 0); n++) { const g = nearestSeg(c, k.x + (rnd() - 0.5) * 6, k.y + (rnd() - 0.5) * 6, rnd() < 0.4 ? (q) => q.type === 'tower' : null); if (g) damageSeg(state, c, g, 7 + rnd() * 7, 'catapult'); }
    for (let n = 0; n < (e.bal || 0); n++) c.army = Math.max(0, c.army - 3 - rnd() * 5);
  }
  // archers on the towers and battlements shoot the besiegers; defenders also burn and wreck engines
  const arrows = Math.min(A * 0.05, c.army * 0.03 * (0.3 + 0.7 * h.towers) * (h.wall > 0.3 ? 1 : 0.5));
  for (const k of foes) {
    k.troops = Math.max(1, k.troops - arrows * k.troops / A);
    const e = k.engines;
    if (e) for (const t of ['ram', 'cat', 'bal']) if (e[t] && rnd() < 0.05 * (0.3 + h.towers) * (c.army / (A + c.army))) e[t]--;
  }
  if (age > 3) { c.pop *= 0.985; c.army *= 0.99; } // hunger
  const foe0 = foes.reduce((m, k) => (k.troops > m.troops ? k : m), foes[0]);
  if (age >= 2 && c.army >= 100 && rnd() < 0.3) sortieFrom(state, c, foe0);
  // the assault: only through a breach, or after a long siege when the defenders are starved
  const breach = cs.segs.some(g => g.on && g.hp <= 0);
  if ((breach || age >= 10) && A >= 40) {
    const dT = Math.max(1, c.army * (1 + 1.4 * h.wall * (breach ? 0.35 : 1))), aT = A;
    const lossA = 0.14 * dT / (aT + dT), lossD = 0.2 * aT / (aT + dT) * (breach ? 1.3 : 0.7);
    for (const k of foes) k.troops = Math.max(1, k.troops * (1 - lossA));
    c.army *= 1 - lossD;
    if (c.army < 12 || (breach && aT > dT * 1.6 && rnd() < 0.5)) captureCastle(world, state, c, att, id, aT);
  }
}

function stepCastles(world, state) {
  const { nations, owner, size, cities } = state, rnd = Math.random;
  if (!state.wallBlock) { state.wallBlock = new Set(); state.castleZone = new Map(); }
  let changed = false;

  // 1. New castles: only big, rich, inland cities. Wars and capitals make the nation more eager.
  if (state.year % 3 === 0) {
    const have = new Map();
    for (const c of cities) if (c.castle) { const id = owner[c.y * size + c.x]; have.set(id, (have.get(id) || 0) + 1); }
    for (const c of cities) {
      const id = owner[c.y * size + c.x];
      if (id < 0 || c.castle || c.dock || c.rdock || c.pop < CASTLE_MIN_POP || c.size < CASTLE_MIN_SIZE) continue;
      const n = nations[id], mine = (state.byNation.get(id) || []).length;
      if ((have.get(id) || 0) >= Math.max(1, Math.floor(mine / 3))) continue;
      const cost = spend(state, CASTLE_COST, id);
      if (c.gold < cost * 2 || n.gold < cost) continue; // castles need real wealth
      if (rnd() > 0.05 * (atWar(state, id) ? 4 : 1) * (c.capital ? 2 : 1)) continue;
      const R = castleRadius(c);
      if (!castleSiteOk(world, state, c, R)) continue;
      c.gold -= cost * 0.6; n.gold -= cost * 0.4;
      c.castle = planCastle(world, state, c, R);
      have.set(id, (have.get(id) || 0) + 1);
      logEvent(state, `${c.name} (${n.name}) begins to build castle walls`);
      // roads that would cross a wall (not at a gate) are removed and get rebuilt through a gate later
      const keep = new Set(c.castle.segs.filter(g => g.type === 'gate').map(g => g.i)), wallTiles = new Set(c.castle.segs.filter(g => g.type !== 'gate').map(g => g.i));
      state.routes = state.routes.filter(r => {
        const bad = r.path.some(t => wallTiles.has(t) && !keep.has(t));
        if (bad) { for (const t of r.path) { const v = (state.roadTiles.get(t) || 1) - 1; if (v <= 0) state.roadTiles.delete(t); else state.roadTiles.set(t, v); } if (r.caravan) r.caravan.dead = true; }
        return !bad;
      });
      changed = true;
    }
  }

  // 2. Existing castles: construction, repair, siege, owner changes
  for (const c of cities) {
    const cs = c.castle;
    if (!cs) continue;
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    if (cs.progress < cs.segs.length) { // the wall rises a few segments a year
      for (let k = 0; k < CASTLE_BUILD_STEP && cs.progress < cs.segs.length; k++) { const g = cs.order[cs.progress++]; g.on = true; g.hp = g.max; }
      if (cs.progress >= cs.segs.length) logEvent(state, `${c.name} (${nations[id].name}) has finished its castle walls`);
      changed = true;
    }
    const foes = besiegersOf(state, c);
    if (foes.length && castleBuilt(c)) { stepSiege(world, state, c, foes); changed = true; }
    else {
      if (cs.siege && cs.siege.year < state.year - 2) cs.siege = null; // the siege is lifted
      let works = false;
      for (const g of cs.segs) { // repair in peace; destroyed parts are rebuilt after a few years
        if (!g.on) continue;
        if (g.hp > 0 && g.hp < g.max) { g.hp = Math.min(g.max, g.hp + g.max * 0.05); works = true; }
        else if (g.hp <= 0 && state.year - (g.fell ?? 0) >= 5) { g.hp = g.max * 0.25; works = true; }
      }
      if (works) { c.gold -= Math.min(c.gold, 20); changed = true; }
      if (!cs.segs.some(g => g.on && g.hp <= 0)) cs.breached = false;
    }
  }
  // castles of cities that no longer exist disappear with them (the list changes when cities merge)
  if (changed || state.year % 8 === 0) rebuildCastleMaps(state);
}
