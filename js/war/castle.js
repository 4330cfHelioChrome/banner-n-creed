// castle.js: castles. A rich, big inland city builds a ring of walls with towers and gates around its core. Walls have hit
// points: they are damaged by siege engines, repaired in peace and rebuilt when destroyed. A castle makes its garrison much
// stronger, protects the land around it from the normal border fighting, and has to be besieged to be taken.
// Roads only pass the walls through gates (landPath treats wall tiles as blocked), and caravans stop while a city is besieged.
// Cities on a coast or with a harbor never get walls (and a castle city never builds a harbor).
const CASTLE_COST = 3000;        // base price (scaled by the price level)
const CASTLE_MIN_POP = 70000, CASTLE_MIN_SIZE = 24;
const CASTLE_HOMES = 0.6; // share of a town's houses that must be finished before it thinks of a castle
const OPEN_MIN_POP = 26000, OPEN_MIN_SIZE = 13; // for a castle that holds only the middle of a town
const OPEN_MAX_LOSS = 0.4; // ...and its wall may take the place of so many of the built tiles at the most: in a small town nearly every house would have to go for it, and dozens would be built anew at once
const SEG_HP = { wall: 100, tower: 180, gate: 70 };
const REPAIR_RATE = 0.015, REBUILD_WAIT = 15, REBUILD_START = 0.1; // repair per year (share of max hp), years before a razed part is rebuilt, hp it comes back with
const REPAIR_COST = 0.3, REBUILD_COST = 0.8; // gold per hit point (scaled by the price level)
const CASTLE_YEARS = 100, PIECE_YEARS = 60; // a ring of walls takes this long; one piece of it this long, from the trench to the battlements
// How far the q-th piece to be built is (0: not begun, 1: finished). The masons begin one piece after the other, many are under way at once
const pieceWork = (cs, q, year) => (year - cs.since - q * (CASTLE_YEARS - PIECE_YEARS) / cs.segs.length) / PIECE_YEARS;
const CASTLE_WATER_GAP = 2;      // no water within R + this many tiles of the city (no castles on the coast)

// The wall follows the city: the region inside the walls starts from the built-up core of the city, gets a margin, is
// smoothed (closing, then opening) so it has no narrow bays or spikes, and loses steep ground (mountains, snow) and water.
// Holes are filled, so the region is one solid blob; its wall is every region tile that touches the outside (8 neighbours),
// which is always one closed, 4-connected loop with no gaps. Walls running east-west and north-south are separate models.
function morph(m, D, r, grow) {
  const out = new Uint8Array(D * D);
  for (let y = 0; y < D; y++)
    for (let x = 0; x < D; x++) {
      let v = grow ? 0 : 1;
      for (let dy = -r; dy <= r && v === (grow ? 0 : 1); dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx, yy = y + dy, val = xx >= 0 && yy >= 0 && xx < D && yy < D ? m[yy * D + xx] : 0;
          if (grow ? val : !val) { v = grow ? 1 : 0; break; }
        }
      out[y * D + x] = v;
    }
  return out;
}
function keepCenterAndFill(m, D, H) { // only the blob that contains the centre, holes filled
  const seen = new Uint8Array(D * D), st = [H * D + H], out = new Uint8Array(D * D);
  if (!m[H * D + H]) return null;
  seen[H * D + H] = 1;
  while (st.length) { const i = st.pop(); out[i] = 1; const x = i % D, y = (i / D) | 0; for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= D || ny >= D) continue; const j = ny * D + nx; if (m[j] && !seen[j]) { seen[j] = 1; st.push(j); } } }
  const out2 = new Uint8Array(D * D), sea = new Uint8Array(D * D), q = [];
  for (let k = 0; k < D; k++) for (const j of [k, (D - 1) * D + k, k * D, k * D + D - 1]) if (!out[j] && !sea[j]) { sea[j] = 1; q.push(j); }
  while (q.length) { const i = q.pop(), x = i % D, y = (i / D) | 0; for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= D || ny >= D) continue; const j = ny * D + nx; if (!out[j] && !sea[j]) { sea[j] = 1; q.push(j); } } }
  for (let i = 0; i < D * D; i++) out2[i] = sea[i] ? 0 : 1;
  return out2;
}

// Walls, moat and river keep apart: what lies on the river, next to it or beyond it stays outside. null when that cannot be (the middle of the
// town is too near the river, a spring rises inside, or a house of `core` that the walls must hold would be left out)
function clearOfRivers(world, c, m, D, H, core) {
  const size = world.size, wet = new Uint8Array(D * D); let any = false;
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (world.river[(c.y + y + dy - H) * size + c.x + x + dx - H]) { wet[y * D + x] = 1; if (m[y * D + x]) any = true; }
  if (!any) return m;
  m = keepCenterAndFill(morph(morph(m.map((v, i) => (wet[i] ? 0 : v)), D, 1, false), D, 1, true), D, H);
  if (!m || m.some((v, i) => v && wet[i])) return null;
  if (core) for (const i of core) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!m[i + dy * D + dx]) return null;
  return m;
}

// core > 0: the walls hold only the first tiles of the town (its middle), the rest of it lies outside (`castle.open`)
function castleShape(world, state, c, extra = 0, core0 = 0) {
  if (!core0 && (c.dock || c.rdock || c.lakeDock)) return null;
  const size = world.size, H = 10, D = 2 * H + 1, id = state.owner[c.y * size + c.x];
  if (c.x < H + 3 || c.y < H + 3 || c.x >= size - H - 3 || c.y >= size - H - 3) return null;
  let m = new Uint8Array(D * D);
  m[H * D + H] = 1;
  const core = [H * D + H]; // every house the walls are meant to hold
  for (let k = 0; k < (core0 || c.size + extra) && k < c.footprint.length; k++) {
    if (c.kinds[k] === 'bridge') continue;
    const t = c.footprint[k], x = (t % size) - c.x + H, y = ((t / size) | 0) - c.y + H;
    if (x >= 0 && y >= 0 && x < D && y < D) { m[y * D + x] = 1; core.push(y * D + x); }
  }
  m = morph(m, D, 1, true);                         // a margin round the houses
  m = morph(morph(m, D, 2, true), D, 2, false);     // closing: no bays
  // (walls may stand on mountains too: houses on a mountain must be inside them)
  m = morph(morph(m, D, 1, false), D, 1, true);     // opening: no spikes
  for (const i of core) { // ...but a house is never left outside, and never ON the wall: its eight neighbours are inside too
    const hx = i % D, hy = (i / D) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = hx + dx, yy = hy + dy; if (xx >= 0 && yy >= 0 && xx < D && yy < D) m[yy * D + xx] = 1; }
  }
  m = keepCenterAndFill(m, D, H);
  if (m) m = clearOfRivers(world, c, m, D, H, core0 ? null : core);
  if (!m) return null;
  const region = [];
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) if (m[y * D + x]) { if (x === 0 || y === 0 || x === D - 1 || y === D - 1) return null; region.push([x, y]); }
  if (region.length < 18 || region.length > 190) return null;
  const inR = (x, y) => x >= 0 && y >= 0 && x < D && y < D && m[y * D + x] === 1;
  const wall = [];
  for (const [x, y] of region) {
    let edge = false;
    for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && !inR(x + dx, y + dy)) { edge = true; break; }
    if (edge) wall.push([x, y]);
  }
  if (wall.some(([x, y]) => x === H && y === H)) return null; // (a river close by: the wall would stand on the very middle of the town, where all roads lead)
  let R = 0;
  for (const [x, y] of wall) R = Math.max(R, Math.abs(x - H), Math.abs(y - H));
  // never on the coast: no water within R + 2 tiles of the city
  const r = R + CASTLE_WATER_GAP;
  if (c.x - r < 1 || c.y - r < 1 || c.x + r >= size - 1 || c.y + r >= size - 1) return null;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (isWater(world, c.x + dx, c.y + dy)) return null;
  let own = 0;
  for (const [x, y] of wall) if (state.owner[(c.y + y - H) * size + (c.x + x - H)] === id) own++;
  if (own < wall.length * 0.85) return null;
  return { H, R, wall: wall.map(([x, y]) => [c.x + x - H, c.y + y - H]), region: region.map(([x, y]) => (c.y + y - H) * size + (c.x + x - H)) };
}

// Is footprint tile number k inside the walls (or is there no castle)? A city never builds houses outside its walls.
// (Bridges over rivers are part of the city anyway.)
function castleHolds(c, k) {
  const cs = c.castle, tile = c.footprint[k];
  if (!cs || cs.open || k < (cs.planSize || 0) || c.kinds[k] === 'bridge') return true; // (the planned part is inside by design, bar steep ground)
  return castleInside(c).has(tile);
}
function castleInside(c) { // the ground inside the walls (the wall ring itself is not building land)
  const cs = c.castle; if (!cs.rset) { const wall = new Set(cs.segs.map(g => g.i)); cs.rset = new Set(cs.region.filter(t => !wall.has(t))); } return cs.rset;
}
// No way leads through a wall, only through its gates. Called when a wall is planned, and now and then for all (saves from before had such ways). Roads between towns are
// given up (they are built again through a gate later), the tracks of the villages turn to a gate, and settlers on their way go round by one, with the road they tread.
const walledTile = (state, t) => state.wallBlock.has(t) || !!(state.wallSite && state.wallSite.has(t)); // a piece of wall stands here or is to be built (gates are open)
function roadsOffWalls(world, state) {
  rebuildCastleMaps(state); const mids = new Set(state.cities.map(c => c.y * state.size + c.x)), no = (t) => walledTile(state, t) && !mids.has(t), cut = (path) => path.some(no); // (old saves: a wall may stand on the very middle of a town)
  const off = state.routes.filter(r => cut(r.path)); for (const r of state.routes) if (r.next && !off.includes(r) && cut(r.next.path)) { leaveTrace(state, r.next, new Set(r.path)); r.next = null; }
  if (off.length) { for (const r of off) { leaveTrace(state, r); if (r.next) leaveTrace(state, r.next, new Set(r.path)); if (r.caravan) r.caravan.dead = true; } state.routes = state.routes.filter(r => !off.includes(r)); rebuildRoadTiles(state); }
  for (const v of state.villages || []) if (!v.dead && v.path && v.city && (cut(v.path) || (v.track && cut(v.track.path))) && !villageWay(world, state, v)) v.dead = true;
  for (const t of state.treks || []) if (cut(t.path)) turnTrek(world, state, t, no);
}
function turnTrek(world, state, t, no) { // a wall is built across the way of settlers: behind them, before them or both
  const N = state.size, P = t.path, at = (i) => ({ x: i % N, y: (i / N) | 0 }); let k = clamp(Math.round(t.i), 0, P.length - 1); while (k < P.length - 1 && no(P[k])) k++;
  let head = P.slice(0, k + 1), tail = P.slice(k); if (head.some(no)) head = landPath(world, state, at(P[0]), at(P[k])) || head; if (tail.some(no)) tail = landPath(world, state, at(P[k]), at(P[P.length - 1])) || tail;
  const path = [], on = new Map(); for (const i of head.concat(tail.slice(1))) { if (on.has(i)) while (path.length > on.get(i) + 1) on.delete(path.pop()); else { on.set(i, path.length); path.push(i); } } // (no loops)
  let i = path.indexOf(P[k]); if (i < 0) i = Math.max(0, path.findIndex(q => Math.abs(q % N - P[k] % N) + Math.abs(((q / N) | 0) - ((P[k] / N) | 0)) < 3)); if (path.length < 3) return;
  t.path = path; t.i = i; if (!t.road) return; const old = t.road; leaveTrace(state, old, new Set(path)); t.road = { ...old, path, laid: Math.max(0, i - 3) };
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

function planCastle(world, state, c, extra = 0, core = 0) {
  const shape = castleShape(world, state, c, extra, core);
  if (!shape) return null;
  const size = world.size, wallSet = new Map(shape.wall.map(([x, y], k) => [y * size + x, k])), n = shape.wall.length;
  const has = (x, y) => wallSet.has(y * size + x);
  const info = shape.wall.map(([x, y]) => {
    const l = has(x - 1, y), r = has(x + 1, y), u = has(x, y - 1), d = has(x, y + 1);
    const orient = l && r && !u && !d ? 'h' : u && d && !l && !r ? 'v' : 'c'; // straight runs are separate models; the rest are corners/junctions
    return { x, y, orient, arms: { l, r, u, d }, ang: Math.atan2(y - c.y, x - c.x) };
  });
  info.sort((a, b) => a.ang - b.ang);
  // towers: at big corners, and along long straight runs; never closer than 3 (corners) / 5 (runs) tiles to another
  const towers = [], near = (g, d) => towers.some(t => Math.max(Math.abs(t.x - g.x), Math.abs(t.y - g.y)) < d);
  for (const g of info) if (g.orient === 'c' && !near(g, 3)) towers.push(g);
  for (const g of info) if (g.orient !== 'c' && !near(g, 5)) towers.push(g);
  const tw = new Set(towers);
  // gates: on straight pieces where roads already cross the wall; otherwise two far apart (and a third on big walls)
  const straight = info.filter(g => g.orient !== 'c' && !tw.has(g)), gates = new Set(), far = (g, d) => [...gates].every(t => Math.max(Math.abs(t.x - g.x), Math.abs(t.y - g.y)) >= d);
  for (const r of [...state.routes, ...(state.villages || []).map(v => v.track), ...(state.treks || [])]) for (const t of r ? r.path : []) { // (first the roads, then the tracks of the villages and the ways of settlers)
    const k = wallSet.get(t);
    if (k === undefined) continue;
    const gx = t % size, gy = (t / size) | 0;
    let best = null, bd = 3;
    for (const g of straight) { const d = Math.max(Math.abs(g.x - gx), Math.abs(g.y - gy)); if (d < bd) { bd = d; best = g; } }
    if (best && far(best, 4) && gates.size < 5) gates.add(best);
  }
  if (core) for (let q = 0; q < c.streets.length; q += 3) for (const k of [c.streets[q], c.streets[q + 1]]) if (c.streets[q + 2] === 1) { // the main streets of the town go through gates
    const g = straight.find(s => s.y * size + s.x === c.footprint[k]); if (g && far(g, 3) && gates.size < 5) gates.add(g);
  }
  while (gates.size < (c.fort ? 1 : 2) && straight.length) {
    let best = null, bv = -1;
    for (const g of straight) { if (gates.has(g)) continue; const v = c.fort ? (g.y > c.y ? 3 : 1) + (g.orient === 'h' ? 2 : 0) + Math.random() : gates.size ? Math.min(...[...gates].map(t => Math.hypot(t.x - g.x, t.y - g.y))) : 0; if (v > bv) { bv = v; best = g; } }
    if (!best) break;
    gates.add(best);
  }
  const segs = info.map(g => {
    const type = tw.has(g) ? 'tower' : gates.has(g) ? 'gate' : 'wall';
    return { x: g.x, y: g.y, i: g.y * size + g.x, type, orient: g.orient, arms: g.arms, hp: 0, max: SEG_HP[type], on: false };
  });
  // the wall rises from a random point round the circle (the pieces are sorted by their angle)
  const start = Math.floor(Math.random() * n), order = segs.map((g, k) => segs[(start + k) % n]);
  return { R: shape.R, region: shape.region, planSize: core || c.size + extra, open: core > 0, segs, order, progress: 0, since: state.year, siege: null, nextWorks: 0 };
}

function rebuildCastleMaps(state) {
  const block = new Set(), site = new Set(), zone = new Map(), size = state.size;
  for (const c of state.cities) {
    const cs = c.castle;
    if (!cs) continue;
    for (const g of cs.segs) if (g.type !== 'gate') { if (g.on && g.hp > 0) block.add(g.i); else site.add(g.i); }
    if (castleBuilt(c)) for (const t of cs.region) zone.set(t, c);
  }
  state.wallBlock = block; state.wallSite = site; /* where a wall is going up, or a breach waits to be closed: no new road there */ state.castleZone = zone;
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
  const { owner, size, nations } = state;
  for (const t of c.castle.region) if (owner[t] === def) owner[t] = att;
  for (const t of c.footprint.slice(0, c.size)) if (owner[t] === def) owner[t] = att;
  const loot = c.gold * 0.5;
  nations[att].gold += loot; c.gold -= loot;
  c.pop *= 0.85; c.army = troops * 0.3; c.damage = Math.min(1, (c.damage || 0) + 0.3); c.warYear = state.year;
  for (const g of c.castle.segs) if (g.on) g.hp = Math.max(g.hp, g.max * 0.4);
  c.castle.siege = null; c.castle.breached = false; c.decline = null;
  if (c.fort && Math.random() < 0.35) c.slighted = true; // the victor pulls it down (stepCastles)
  logEvent(state, `${nations[att].name} storms and takes the castle of ${c.name} from ${nations[def].name}`);
}

// Soldiers of a besieged city sally out against the besiegers (a real corps: it marches out and fights like any other)
function sortieFrom(world, state, c, target) {
  if (state.corps.some(k => k.sortie && k.home === c)) return;
  const id = state.owner[c.y * state.size + c.x], troops = c.army * 0.3;
  if (troops < 40) return;
  c.army -= troops; const [mx, my] = musterSpot(world, state, c, target.x, target.y); // through the gate
  state.corps.push({ id: corpsId++, nation: id, ref: state.nations[id], enemy: target.nation, x: mx, y: my, troops, tx: target.x, ty: target.y, home: c, mode: 'march', fight: null, fx: target.x - mx, fy: target.y - my, born: state.year, sortie: true });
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
    for (let n = 0; n < (e.ram || 0); n++) { const g = nearestSeg(c, k.x, k.y, (q) => q.type !== 'tower'); if (g) damageSeg(state, c, g, (26 + rnd() * 16) * GOD.siege, 'ram'); }
    for (let n = 0; n < (e.cat || 0); n++) { const g = nearestSeg(c, k.x + (rnd() - 0.5) * 6, k.y + (rnd() - 0.5) * 6, rnd() < 0.4 ? (q) => q.type === 'tower' : null); if (g) damageSeg(state, c, g, (14 + rnd() * 10) * GOD.siege, 'catapult'); }
    for (let n = 0; n < (e.bal || 0); n++) c.army = Math.max(0, c.army - 3 - rnd() * 5);
  }
  // archers on the towers and battlements shoot the besiegers; defenders also burn and wreck engines
  const arrows = Math.min(A * 0.05, c.army * 0.03 * (0.3 + 0.7 * h.towers) * (h.wall > 0.3 ? 1 : 0.5));
  for (const k of foes) {
    k.troops = Math.max(1, k.troops - arrows * k.troops / A);
    const e = k.engines;
    if (e) for (const t of ['ram', 'cat', 'bal']) if (e[t] && rnd() < 0.05 * (0.3 + h.towers) * (c.army / (A + c.army))) { e[t]--; leaveEngine(state, k, t, true); }
  }
  if (age > 3) { c.pop *= 0.985; c.army *= 0.99; } // hunger
  if (cs.open) { // the town outside the walls lies open to the enemy: it burns
    if (!cs.burnt || state.year - cs.burnt > 40) { cs.burnt = state.year; logEvent(state, `${nations[att].name} burns the town outside the walls of ${c.name}`); }
    c.damage = Math.min(0.8, (c.damage || 0) + 0.04); c.pop *= 0.992; c.warYear = state.year;
    castleInside(c);
    const t = c.footprint[Math.floor(rnd() * c.size)]; if (!cs.rset.has(t) && c.ruins.size < c.size * 0.4) { c.ruins.set(t, state.year); pushEffect(state, t % size + 0.5, ((t / size) | 0) + 0.5, 'boom'); }
  }
  const foe0 = foes.reduce((m, k) => (k.troops > m.troops ? k : m), foes[0]);
  if (age >= 2 && c.army >= 100 && rnd() < 0.3) sortieFrom(world, state, c, foe0);
  // the assault: only through a breach, or after a long siege when the defenders are starved
  const breach = cs.segs.some(g => g.on && g.hp <= 0);
  if ((breach || age >= 10 || h.wall < 0.6) && A >= 40) {
    const dT = Math.max(1, c.army * (1 + 1.4 * h.wall * (breach ? 0.35 : 1))), aT = A;
    const lossA = 0.14 * dT / (aT + dT), lossD = 0.2 * aT / (aT + dT) * (breach ? 1.3 : 0.7);
    for (const k of foes) k.troops = Math.max(1, k.troops * (1 - lossA));
    c.army *= 1 - lossD;
    // the more the walls are broken, the likelier the city falls (and the stronger the attackers are against the garrison, the likelier too)
    const ruin = 1 - h.wall, chance = clamp(0.6 * Math.pow(ruin, 1.2) * clamp(aT / dT, 0.25, 2) + (breach ? 0.1 : 0), 0, 0.9);
    if (c.army < 12 || rnd() < chance) captureCastle(world, state, c, att, id, aT);
  }
}

function stepCastles(world, state) {
  const { nations, owner, size, cities } = state, rnd = Math.random;
  if (!state.wallBlock) { state.wallBlock = new Set(); state.castleZone = new Map(); }
  let changed = false;

  // 1. New castles: only big, rich, inland cities. Wars and capitals make the nation more eager.
  if (state.year % 3 === 0) {
    const have = new Map();
    for (const c of cities) if (c.castle && !c.fort) { const id = owner[c.y * size + c.x]; have.set(id, (have.get(id) || 0) + 1); }
    for (const c of cities) {
      const id = owner[c.y * size + c.x];
      const whole = !c.dock && !c.rdock && c.pop >= CASTLE_MIN_POP / GOD.castles && c.size >= CASTLE_MIN_SIZE; // big enough for a wall round all of it
      if (id < 0 || c.castle || c.fort || c.decline || c.pop < OPEN_MIN_POP / GOD.castles || c.size < OPEN_MIN_SIZE || nations[id].rebel || state.year - (c.noCastle ?? -99) < 30) continue;
      if (homesDone(state, c) < c.size * CASTLE_HOMES) continue; // first the houses, then the castle
      const n = nations[id], mine = realCities(state, id).length, open = (c.x * 7 + c.y * 13) % 10 < 5 || !!(c.dock || c.rdock); // some towns wall in only their middle, others wait until they can pay for a wall round everything
      if (!whole && !open) continue;
      if ((have.get(id) || 0) >= Math.max(1, Math.ceil(mine * 0.45 * GOD.castles))) continue;
      const cost = spend(state, CASTLE_COST, id) * (open ? 0.5 : 1);
      if (c.gold < cost * 2 || n.gold < cost) continue; // castles need real wealth
      if (rnd() > 0.05 * GOD.castles * (atWar(state, id) ? 4 : 1) * (c.capital ? 2 : 1)) continue;
      const heart = clamp(Math.round(c.size * 0.24), 7, 13); let plan = planCastle(world, state, c, 0, open ? heart : 0);
      if (!plan && !open) plan = planCastle(world, state, c, 0, heart); // (a river in the way: only the heart of the town is walled in)
      if (!plan) { c.noCastle = state.year; continue; }
      if (plan.open) { // (it asks again when it has grown, or when the houses in the way are no longer new: nobody pulls down what is just being built)
        const on = new Set(plan.segs.map(s => s.i)); let gone = 0, fresh = 0; for (let k = 0; k < c.size; k++) if (on.has(c.footprint[k])) { gone++; const m = c.homes && c.homes.get(c.footprint[k]); if (m && m[1] === HOME_UP && state.year - m[0] < 120) fresh++; }
        if (gone > c.size * OPEN_MAX_LOSS || fresh > gone * 0.2) { c.noCastle = state.year - 15; continue; }
      }
      c.gold -= cost * 0.6; n.gold -= cost * 0.4;
      c.castle = plan;
      have.set(id, (have.get(id) || 0) + 1);
      logEvent(state, plan.open ? `${c.name} (${n.name}) builds a castle round its heart` : `${c.name} (${n.name}) begins to build castle walls`);
      roadsOffWalls(world, state);
      changed = true;
    }
  }

  if (state.year % 25 === 0) roadsOffWalls(world, state);

  // 2. Existing castles: construction, repair, siege, owner changes
  for (const c of cities) {
    const cs = c.castle;
    if (!cs) continue;
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    if (cs.progress < cs.segs.length) { // the pieces that are finished this year
      while (cs.progress < cs.segs.length && pieceWork(cs, cs.progress, state.year) >= 1) { const g = cs.order[cs.progress++]; g.on = true; g.hp = g.max; }
      if (cs.progress >= cs.segs.length) logEvent(state, `${c.name} (${nations[id].name}) has finished its castle walls`);
      changed = true;
    }
    // The city has filled the ground inside its walls (or merged with another): in peace the walls are moved outward
    if (cs.progress >= cs.segs.length && (cs.full || c.footprint.slice(0, c.size).some((t, k) => !castleHolds(c, k))) && !castleBesieged(state, c) && !besiegersOf(state, c).length && state.year % 3 === 0 && state.year - cs.since >= 15 && state.year - (cs.noGrow ?? -99) >= 20) {
      const cost = spend(state, CASTLE_COST, id) * 0.5;
      if (c.gold >= cost * 2 && nations[id].gold >= cost) {
        const plan = planCastle(world, state, c, 10);
        if (!plan) cs.noGrow = state.year; // no room to grow: the city stays within the old walls
        else {
          c.gold -= cost * 0.6; nations[id].gold -= cost * 0.4;
          c.castle = plan; roadsOffWalls(world, state);
          logEvent(state, `${c.name} (${nations[id].name}) has outgrown its walls and builds new ones`);
          rebuildCastleMaps(state); changed = true; continue;
        }
      }
    }
    const foes = besiegersOf(state, c);
    if (foes.length && castleBuilt(c)) { stepSiege(world, state, c, foes); changed = true; }
    else {
      if (cs.siege && cs.siege.year < state.year - 2) cs.siege = null; // the siege is lifted
      let works = false;
      // Repair is slow and costs gold per hit point restored: damaged parts mend REPAIR_RATE of their strength a year,
      // destroyed parts wait REBUILD_WAIT years, are rebuilt as a weak frame (REBUILD_START) and then mend like the rest,
      // so a wall that is only cracked is fixed far sooner than one that was razed.
      const repairPrice = spend(state, REPAIR_COST, id), rebuildPrice = spend(state, REBUILD_COST, id);
      for (const g of cs.segs) {
        if (!g.on) continue;
        if (g.hp > 0 && g.hp < g.max) {
          const add = Math.min(g.max - g.hp, g.max * REPAIR_RATE), cost = add * repairPrice;
          if (c.gold >= cost) { g.hp += add; c.gold -= cost; works = true; }
        } else if (g.hp <= 0 && state.year - (g.fell ?? 0) >= REBUILD_WAIT) {
          const add = g.max * REBUILD_START, cost = add * rebuildPrice;
          if (c.gold >= cost) { g.hp = add; c.gold -= cost; works = true; }
        }
      }
      if (works) changed = true;
      if (!cs.segs.some(g => g.on && g.hp <= 0)) cs.breached = false;
    }
  }
  for (const c of cities.filter(q => q.slighted)) { const o = owner[c.y * size + c.x]; if (o >= 0) logEvent(state, `${nations[o].name} pulls down the castle ${c.name}`); abandonCity(world, state, c, true); changed = true; }
  // castles of cities that no longer exist disappear with them (the list changes when cities merge)
  if (changed || state.year % 8 === 0) rebuildCastleMaps(state);
}
