// corps.js: field armies ("corps"). In a land war the cities near the front send real armies to the border.
// A corps marches (CORPS_SPEED tiles a year), and when two enemy corps meet they fight a timed battle whose winner is fixed
// when they meet (like naval battles). Border land only changes hands where a corps is present and no battle is going on
// there: the winner of a battle presses on and takes land, the loser's land falls.
// Troops are real: they leave the city's army, die in battle, and walk home (and rejoin the city) when the war ends.
// A nation fighting on several fronts shares its troops between them by need (see stepCorps).
const GOAL_HOLD = 30;         // years a corps keeps the front it was sent to before it may be sent to another
const CORPS_SPEED = 1;        // tiles per year (faster armies seem to jump over the map)
const MARCH_TOLL = 0.65;      // deaths by ground and hunger per year, matched to that speed, so a march of the same length costs the same
const CORPS_MIN = 25;         // smallest corps worth sending
const SECTOR = 14;            // front sectors are 14x14 tile cells
const ENGINE_COST = 450;       // one siege engine (scaled by the price level)
const CORPS_MEET = 7;         // free enemy corps closer than this fight (nearest pairs first); they close up to FIGHT_GAP while the battle runs
const FIGHT_GAP = 2.6;
const FIGHT_YEARS = 11;       // a battle lasts 11-22 years (months for the player: 2-5 seconds), a bit longer between big armies
const LINE_GAP = 3, LINE_GAP_MAX = 7; // corps of one battle line stand 3-7 tiles apart along the border
const SAFE_TOLL = 0.02;        // on plains and beaches, in towns and villages only this share of the hunger losses, and none by the ground (mountains, snow, desert, forest stay harsh)
const SUPPLY_DECAY = 0.012;   // a beachhead camp's supply (1 = full) drops this much a year: a full camp lasts about 80 years
const SUPPLY_MAX = 2.5;        // supply cap: a full camp lasts about 200 years
const SUPPLY_RANGE = 14;      // a landing ship refills the supply of every own camp within this many tiles of where it lands
const TRANSFER_EVERY = 24;    // peacetime troop transfers are looked at every 24th year
const CORPS_REACH = 70;       // cities farther than this from a front do not send troops there

let corpsId = 1;

const corpsWar = (state, c) => state.wars.has(pairKey(c.nation, c.enemy));

// Ground: how fast a corps can march over it and how many of its soldiers die there each year (cold, thirst, fever, hunger)
const MARCH_SPEED = { [T.PLAIN]: 1, [T.BEACH]: 0.9, [T.FOREST]: 0.7, [T.DESERT]: 0.65, [T.MOUNTAIN]: 0.4, [T.SNOW]: 0.3 };
const GROUND_DEATH = { [T.PLAIN]: 0, [T.BEACH]: 0.002, [T.FOREST]: 0.004, [T.DESERT]: 0.03, [T.MOUNTAIN]: 0.025, [T.SNOW]: 0.06 };
function groundAt(world, x, y) {
  const ix = clamp(Math.floor(x), 0, world.size - 1), iy = clamp(Math.floor(y), 0, world.size - 1), t = world.tiles[iy][ix], i = iy * world.size + ix;
  let speed = MARCH_SPEED[t] ?? 1, death = GROUND_DEATH[t] ?? 0;
  if (t === T.FOREST) death += world.dens[i] / 255 * 0.012; // thick forest: hard to feed and to move in
  if (world.river[i]) speed *= 0.8; // river crossings
  return { speed, death };
}

// Supply and home field of a nation: distance over land from its nearest city, walking only on its own land, free land
// and land of its allies and lords/colonies. Foreign land is only entered for a few steps (up to 8), so an army never
// "walks home" across another country. dist = -1 means no way home. foreign = steps spent on foreign land (0 = at home).
const FOREIGN_STEPS = 8;
const DX8 = DIRS8.map(d => d[0]), DY8 = DIRS8.map(d => d[1]);
// 1 for every land tile of the map (the terrain never changes after generation, so it is made once per world)
function landMask(world) {
  if (!world.landMask) {
    const size = world.size, m = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) m[y * size + x] = isWater(world, x, y) ? 0 : 1;
    world.landMask = m;
  }
  return world.landMask;
}
let homeQueue = new Int32Array(0); // (working space, used again by every call)
function homeField(world, state, id, only, noBarracks) { // only: a field that leads to just this one city (for troop transfers) or to a list of them; noBarracks: real cities only
  // (the hottest loop of the simulation: plain typed arrays and unrolled neighbour offsets, same visiting order as DIRS8)
  const { size, owner } = state, N = size * size, dist = new Int16Array(N).fill(-1), foreign = new Uint8Array(N).fill(255), last = size - 1;
  const friend = new Uint8Array(128); friend[id] = 1;
  for (const a of alliesOf(state, id)) friend[a] = 1;
  for (const [v, o] of state.vassals) { if (v === id) friend[o.lord] = 1; if (o.lord === id) friend[v] = 1; }
  const land = landMask(world), cityAt = new Map(), queue = homeQueue.length === N ? homeQueue : (homeQueue = new Int32Array(N)), rim = [], O = DX8.map((d, k) => d + DY8[k] * size);
  let qh = 0, qt = 0;
  for (const c of only ? (Array.isArray(only) ? only : [only]) : (state.byNation.get(id) || []).filter(q => !noBarracks || !q.barracks)) { const t = c.y * size + c.x; cityAt.set(t, c); dist[t] = 0; foreign[t] = 0; queue[qt++] = t; }
  while (qh < qt) { // own, free and friendly land first
    const i = queue[qh++], x = i % size, y = (i - x) / size, di = dist[i] + 1, home = foreign[i] === 0;
    if (x > 0 && y > 0 && x < last && y < last) { // away from the edge of the map: no bounds to check
      for (let k = 0; k < 8; k++) {
        const j = i + O[k]; if (dist[j] >= 0 || !land[j]) continue; const o = owner[j];
        if (o < 0 || friend[o]) { dist[j] = di; foreign[j] = 0; queue[qt++] = j; } else if (home) { dist[j] = di; foreign[j] = 1; rim.push(j); }
      }
      continue;
    }
    for (let k = 0; k < 8; k++) {
      const nx = x + DX8[k], ny = y + DY8[k];
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (!land[j] || dist[j] >= 0) continue;
      const o = owner[j];
      if (o < 0 || friend[o]) { dist[j] = di; foreign[j] = 0; queue[qt++] = j; }
      else if (home) { dist[j] = di; foreign[j] = 1; rim.push(j); }
    }
  }
  qh = 0; qt = 0;
  for (const j of rim) queue[qt++] = j;
  while (qh < qt) { // then a few steps into foreign land
    const i = queue[qh++], f = foreign[i];
    if (f >= FOREIGN_STEPS) continue;
    const x = i % size, y = (i - x) / size, di = dist[i] + 1;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX8[k], ny = y + DY8[k];
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (!land[j] || dist[j] >= 0) continue;
      dist[j] = di; foreign[j] = f + 1; queue[qt++] = j;
    }
  }
  return { dist, foreign, cityAt };
}

// The field of a nation at war is used for up to FIELD_KEEP years: making them all anew every year was a quarter of the simulation, and land changes hands
// slowly. It is made anew at once when its cities, camps or friends are not the same any more. (Kept outside of `state`: it can always be worked out again.)
const FIELD_KEEP = 3, fieldStore = new WeakMap();
// Soldiers go home where there is a roof for them (the owner's wish: 7000 men once came home to a town of tents): only towns with enough finished houses
// (`homesDone`, tiles) take them in, the more men the more houses. A small castle takes small troops, once it is built; a beachhead camp takes its own
const QUARTERS = [[1200, 5], [3500, 12], [Infinity, 20]]; // up to so many men: tiles full of finished houses
const quarters = (state, c) => (c.barracks ? 99 : c.fort ? (c.castle && state.year - c.castle.since >= CASTLE_YEARS ? 5 : 0) : homesDone(state, c));
// The way to such towns: `c.lodge` (0-2, the step of QUARTERS) is settled when the army sets out for home, and lowered only when no town of that kind can be reached
function lodgeField(world, state, c, fld, idx) {
  if (c.sortie) return fld; const all = state.byNation.get(c.nation) || []; if (c.lodge === undefined) c.lodge = QUARTERS.findIndex(q => c.troops <= q[0]);
  for (; c.lodge >= 0; c.lodge--) {
    const list = all.filter(q => quarters(state, q) >= QUARTERS[c.lodge][1]); if (list.length === all.length) return fld; if (!list.some(q => !q.barracks)) continue;
    const f = keptField(world, state, c.nation, list, c.lodge); if (f.dist[idx] >= 0 && f.foreign[idx] <= Math.max(3, fld.foreign[idx])) return f;
  }
  return fld; // (no house anywhere: tents will have to do)
}
function keptField(world, state, id, some, step) { // some: only these towns (lodgeField)
  let m = fieldStore.get(state); if (!m) fieldStore.set(state, m = new Map());
  const list = some || state.byNation.get(id) || [], key = some ? id + '|' + step : id, was = m.get(key); let friends = alliesOf(state, id).sort().join(); for (const [v, o] of state.vassals) if (v === id || o.lord === id) friends += '|' + v + '>' + o.lord;
  if (was && was.ref === state.nations[id] && state.year >= was.year && state.year - was.year < FIELD_KEEP && was.friends === friends && was.at.length === list.length && list.every((c, k) => was.at[k][0] === c && was.at[k][1] === c.x && was.at[k][2] === c.y)) return was.field;
  const field = homeField(world, state, id, some); m.set(key, { ref: state.nations[id], year: state.year, friends, at: list.map(c => [c, c.x, c.y]), field }); return field;
}

// Walk one year along the way home (downhill in the distance field). Returns the city reached, if any.
// Rivers: the way home never steps into a river tile without a bridge. When the downhill step would, the corps takes an A* route
// (c.hroute, kept apart from the march route) to the nearest city over bridges, or over one that it lays itself.
const intoTown = (c, city) => { const dx = city.x + 0.5 - c.x, dy = city.y + 0.5 - c.y, d = Math.hypot(dx, dy) || 1, q = Math.min(1, 1.3 / d); return [c.x + dx * q, c.y + dy * q]; }; // where soldiers who come home are last seen: among the first houses
// Nobody is in a hurry on the way home: an army takes the roads where they lead there without a long detour, and winds a little across open country
function homeByRoad(world, state, c, fld) {
  const { size } = state; let x = Math.floor(c.x), y = Math.floor(c.y), d = fld.dist[y * size + x]; c.homeWay = state.year; const far = d; if (d < 5) return;
  for (let ok = true; ok && d > 0;) { ok = false; for (const [dx, dy] of DIRS8) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue; const e = fld.dist[ny * size + nx]; if (e >= 0 && e < d) { d = e; x = nx; y = ny; ok = true; break; } } }
  const city = d === 0 && fld.cityAt.get(y * size + x); if (!city) return;
  const r = findCorpsRoute(world, state, c, city.y * size + city.x, fld, true); if (!r || r.length < 3) return;
  let len = 0; for (let k = 2; k < r.length; k += 2) len += Math.max(Math.abs(r[k] % size - r[k - 2] % size), Math.abs(((r[k] / size) | 0) - ((r[k - 2] / size) | 0))); // (steps to the side count half: they are cut)
  if (len > far * 1.6 + 4) return; c.hroute = r; c.hi = 0; c.stroll = r;
}
function walkHome(world, state, c, fld, budget) {
  const { size } = state;
  c.route = null; // (a march route is of no use on the way home)
  if (c.hroute && c.hroute.length) { const t = c.hroute[Math.min(c.hi || 0, c.hroute.length - 1)]; if (Math.hypot(t % size + 0.5 - c.x, ((t / size) | 0) + 0.5 - c.y) > 4) c.hroute = null; } // (one from an earlier walk)
  if (!c.hroute && !(state.year - c.homeWay < 20)) homeByRoad(world, state, c, fld);
  for (let guard = 0; guard < 12 && budget > 0.05; guard++) {
    const x = Math.floor(c.x), y = Math.floor(c.y), i = y * size + x, here = fld.dist[i];
    if (here < 0 && !c.hroute) return null;
    if (here === 0) return fld.cityAt.get(i) || null;
    const near = homeAt(state, x, y, fld); if (near) return near;
    let tx, ty;
    if (c.hroute) { // following the detour to the city
      if (routeCut(world, state, c, c.hroute, c.hi)) { c.hroute = null; continue; }
      const h = routeHead(world, state, c, c.hroute, c.hi);
      c.hi = h[2]; tx = h[0]; ty = h[1];
      const w = awaitBridge(world, state, c, c.hroute, c.hi); if (w === 1) return null;
      if (w === 2) { tx = x + 0.5; ty = y + 0.5; } else if (w === 3) { c.hroute = null; if (guard > 5) return null; continue; }
      const last = c.hroute[c.hroute.length - 1];
      if (Math.hypot((last % size) + 0.5 - c.x, ((last / size) | 0) + 0.5 - c.y) < 0.3) { c.hroute = null; continue; }
    } else {
      let bx = -1, by = -1, bd = here, riverStep = false;
      for (const [dx, dy] of DIRS8) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const d = fld.dist[ny * size + nx];
        if (d < 0 || d >= bd) continue;
        if (!crossOk(world, state, i, ny * size + nx) || corpsBlocked(state, c, nx, ny)) { riverStep = true; continue; }
        let vx = nx, vy = ny; // a diagonal step past the corner of a water or a wall goes round it, over the open tile beside it (never just stop there: the army would stand for ever)
        if (dx && dy) {
          const wa = corpsBlocked(state, c, x + dx, y), wb = corpsBlocked(state, c, x, y + dy), a = wa || isWater(world, x + dx, y), b = wb || isWater(world, x, y + dy);
          if (a && b) { if (wa || wb) { riverStep = true; continue; } } // (two waters that touch at a corner: straight over the neck of land between them)
          else if (a) { if (!crossOk(world, state, i, (y + dy) * size + x)) { riverStep = true; continue; } vx = x; } else if (b) { if (!crossOk(world, state, i, y * size + x + dx)) { riverStep = true; continue; } vy = y; }
        }
        bd = d; bx = vx; by = vy;
      }
      if (bx >= 0) { tx = bx + 0.5; ty = by + 0.5; }
      else if (riverStep) { // a river without a bridge or a castle wall is in the way: find a route to the nearest city over bridges
        let goal = -1, gd = Infinity;
        for (const [t, city] of fld.cityAt) { if (t === c.noRoute && state.year - c.noRouteYear < 6) continue; /* (no way to that one: the next) */ const d = Math.hypot(city.x - c.x, city.y - c.y); if (d < gd) { gd = d; goal = t; } }
        const r = goal >= 0 ? corpsRoute(world, state, c, goal, fld) || corpsRoute(world, state, c, goal, null) : null;
        if (r && r.length) { c.hroute = r; c.hi = 0; continue; }
        if (goal >= 0) { c.noRoute = goal; c.noRouteYear = state.year; }
        return null; // (nothing left to try this year)
      } else return null;
    }
    if (!stepDry(world, state, c.x, c.y, tx, ty) && Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) > 0.02) { tx = x + 0.5; ty = y + 0.5; } // (from the middle of its tile no corner of the river is in the way)
    const d = Math.hypot(tx - c.x, ty - c.y), mv = Math.min(budget, d);
    if (d < 0.02) { if (c.hroute) c.hi = Math.min(c.hroute.length - 1, (c.hi || 0) + 1); else break; continue; }
    c.fx = tx - c.x; c.fy = ty - c.y;
    c.x += (tx - c.x) / d * mv; c.y += (ty - c.y) / d * mv; budget -= mv;
    if (mv < d) break;
  }
  const i = Math.floor(c.y) * size + Math.floor(c.x);
  return fld.dist[i] === 0 ? fld.cityAt.get(i) || null : homeAt(state, Math.floor(c.x), Math.floor(c.y), fld);
}

// Render-only record of troops that disappear from the map (walk into their city, fall, starve, surrender), so the picture
// fades them out instead of removing them in one frame. Never read by the simulation.
// fell = the troops died where they stood (battle, hunger, surrender): they collapse on the spot, even if they were marching
// (the drawn position can lag behind the real one, which used to look like a march home).
function addFade(state, c, tx, ty, dur, fell, to) { // to: where the men go (`city`: they come home, `into`: the army they join, `off`: they lay down their arms and go to the nearest town or village)
  if (!state.fades) state.fades = [];
  if (state.fades.length > 80) state.fades.shift();
  const x = c.vx ?? c.x, y = c.vy ?? c.y;
  let fx = c.vfx ?? c.fx ?? 1, fy = c.vfy ?? c.fy ?? 0;
  if (!fx && !fy) fx = 1;
  if (c.engines && (fell || (to && to.off))) leaveEngines(state, c);
  state.fades.push({ x, y, corps: c, tx: fell ? x : tx, ty: fell ? y : ty, fell: !!fell, nation: c.nation, troops: c.troops, fx, fy, t0: playNow(), dur: dur || 2400, id: c.id, ...to });
}

// Soldiers of a nation that are out in the field
function corpsTroops(state, id) {
  let sum = 0;
  for (const c of state.corps || []) if (c.nation === id) sum += c.troops;
  return sum;
}

// All soldiers of a nation: city armies plus corps in the field
function nationTroops(state, id) {
  let sum = corpsTroops(state, id);
  for (const c of state.byNation.get(id) || []) sum += c.army;
  return sum;
}

// Combined strength of the nation's corps near a point (only corps that are free to fight)
function corpsNear(state, id, x, y, r, known = false) { // known: only those the enemy knows of (wiles.js)
  let sum = 0;
  for (const c of state.corps) if (c.nation === id && !(known && c.hid) && c.mode !== 'home' && c.mode !== 'transfer' && Math.abs(c.x - x) <= r && Math.abs(c.y - y) <= r && Math.hypot(c.x - x, c.y - y) <= r) sum += c.troops;
  return sum;
}

// Garrisons: city armies near a point (own at 0.6, allies and colonies of the nation at 0.3); beachhead camps count as small cities
function garrisonNear(state, id, x, y, r) {
  let sum = 0;
  const add = (nid, w) => { for (const c of state.byNation.get(nid) || []) if (Math.hypot(c.x - x, c.y - y) <= r) sum += c.army * w * cityDefense(c); };
  add(id, 0.6);
  for (const a of alliesOf(state, id)) add(a, 0.3);
  for (const [v, o] of state.vassals) if (o.lord === id) add(v, 0.3);
  return sum;
}

// Front sectors of one nation: the cells of its border tiles that touch an enemy it is at war with
function frontSectors(world, state, id, edges) {
  const out = [], { size } = state;
  for (const key of state.wars) {
    const ids = pairIds(key);
    if (!ids.includes(id)) continue;
    const enemy = ids[0] === id ? ids[1] : ids[0], list = edges.get(key);
    if (!list || !list.length) continue;
    const cells = new Map();
    for (const e of list) {
      const t = id < enemy ? e[0] : e[1], x = t % size, y = (t / size) | 0, k = ((y / SECTOR) | 0) * 64 + ((x / SECTOR) | 0);
      let c = cells.get(k);
      if (!c) { c = { enemy, sx: 0, sy: 0, w: 0, key, nx: 0, ny: 0, pts: [], ex: 0, ey: 0 }; cells.set(k, c); }
      const o = id < enemy ? e[1] : e[0];
      c.sx += x; c.sy += y; c.w++; c.nx += (o % size) - x; c.ny += ((o / size) | 0) - y; c.pts.push(x, y);
      if (!c.ex && !c.ey) { c.ex = (o % size) - x; c.ey = ((o / size) | 0) - y; } // (the first edge's direction, a last resort)
    }
    for (const c of cells.values()) {
      const sec = { enemy, x: c.sx / c.w + 0.5, y: c.sy / c.w + 0.5, w: c.w };
      // the direction of the border here (towards the enemy) and how long the line is, for the battle line formation
      // (a winding border has a weak average direction; it still gets a line, so every corps can form up)
      const nl = Math.hypot(c.nx, c.ny), fl = Math.hypot(c.ex, c.ey) || 1;
      if (nl >= 0.1) { sec.nx = c.nx / nl; sec.ny = c.ny / nl; } else { sec.nx = c.ex / fl; sec.ny = c.ey / fl; }
      const mx = c.sx / c.w, my = c.sy / c.w;
      let lo = 0, hi = 0;
      for (let q = 0; q < c.pts.length; q += 2) { const d = (c.pts[q] - mx) * -sec.ny + (c.pts[q + 1] - my) * sec.nx; lo = Math.min(lo, d); hi = Math.max(hi, d); }
      sec.span = hi - lo + 1;
      out.push(sec);
    }
  }
  // castles of the enemies: a siege target just outside the walls, on the side facing our nearest city
  for (const key of state.wars) {
    const ids = pairIds(key);
    if (!ids.includes(id)) continue;
    const enemy = ids[0] === id ? ids[1] : ids[0];
    for (const cc of state.byNation.get(enemy) || []) {
      if (!cc.castle || !castleBuilt(cc)) continue;
      let near = null, nd = 60;
      for (const mine of state.byNation.get(id) || []) { const d = Math.hypot(mine.x - cc.x, mine.y - cc.y); if (d < nd) { nd = d; near = mine; } }
      if (!near) continue;
      // only worth a siege when the nation can field enough soldiers (and has gold for engines) against the garrison and the walls
      const def = cc.army * cityDefense(cc);
      if (nationTroops(state, id) * 0.6 < def * 0.7 || state.nations[id].gold < spend(state, ENGINE_COST, id) * 3) continue;
      const dx = near.x - cc.x, dy = near.y - cc.y, d = Math.hypot(dx, dy) || 1;
      let r = 1; // the camp of the besiegers: 2.4 tiles in front of the wall on that side (castles are not round)
      for (let q = 1; q < 14; q += 0.5) if (state.castleZone.get(Math.floor(cc.y + 0.5 + dy / d * q) * size + Math.floor(cc.x + 0.5 + dx / d * q)) === cc) r = q;
      const [x, y] = openSpot(world, state, id, cc.x + 0.5 + dx / d * (r + 2.4), cc.y + 0.5 + dy / d * (r + 2.4));
      out.push({ enemy, x, y, w: 12, siege: cc, def, nx: -dx / d, ny: -dy / d });
    }
  }
  return out;
}

// One step of a corps toward a point over land. It slides around water and never leaves a coast it cannot cross.
// Castles: nobody walks over a standing wall (only through a gate or a breach), and enemy corps cannot enter the ground inside the
// walls, gates included, while the walls hold: they have to besiege it. A corps caught inside when the castle changes hands may leave.
function corpsBlocked(state, c, ix, iy) {
  const m = townMask(state).m, i = iy * state.size + ix;
  if (m[i] && !(c.through > state.year) && (c.x === undefined || !m[Math.floor(c.y) * state.size + Math.floor(c.x)])) return true; // (a corps that finds itself among houses may leave them any way)
  return corpsWalled(state, c, ix, iy);
}
// Armies do not march through houses: the built tiles of towns and villages are closed to them, but for the country roads that run through.
// They muster at the edge of their town (`musterSpot`), go round other towns, and are home when they reach the first houses (`homeAt`).
// Where a town leaves no way round at all, a corps may go through it for a while (`c.through`, see `corpsRoute`).
const townMasks = { state: null, year: -1, n: -1, m: null, at: null, no: null };
function townMask(state) { // m: 1 = houses, at: which city's, no: the same as a number (0 = none)
  const t = townMasks, n = state.cities.length;
  if (t.state === state && t.year === state.year && t.n === n) return t;
  const m = new Uint8Array(state.size * state.size), at = new Map(), roads = state.roadTiles || new Map();
  for (const c of state.cities) for (let k = 0; k < c.size && k < c.footprint.length; k++) { const i = c.footprint[k]; at.set(i, c); if (!roads.has(i)) m[i] = 1; }
  for (const v of state.villages || []) for (let k = 0, q = villageSize(v); k < q; k++) if (!roads.has(v.ground[k])) m[v.ground[k]] = 1;
  if (state.castleZone) for (const [i, c] of state.castleZone) at.set(i, c);
  const no = new Uint16Array(state.size * state.size), nr = new Map(); for (const [i, c] of at) { let q = nr.get(c); if (!q) nr.set(c, q = nr.size + 1); no[i] = q; }
  t.state = state; t.year = state.year; t.n = n; t.m = m; t.at = at; t.no = no; return t;
}
function homeAt(state, x, y, fld) { // the town of this field whose first houses (or gate) are next to the tile
  const at = townMask(state).at, size = state.size;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const c = at.get((y + dy) * size + x + dx); if (c && fld.cityAt.get(c.y * size + c.x) === c && !(dx && dy && state.wallBlock && state.wallBlock.has(y * size + x + dx) && state.wallBlock.has((y + dy) * size + x))) return c; }
  return null;
}
// Where the soldiers of a town fall in for a march to (tx, ty): on the open ground beside its last houses, best on a road; before a gate of its castle
function musterSpot(world, state, c, tx, ty) {
  const size = state.size, { m, at } = townMask(state), own = state.owner[c.y * size + c.x], cs = c.castle && !c.castle.open ? c.castle : null, from = cs ? cs.segs.filter(s => s.type === 'gate').map(s => s.i) : c.footprint.slice(0, c.size), wall = new Set(cs ? cs.segs.map(s => s.i) : []);
  let best = null, bv = Infinity;
  for (const i of from) for (const [dx, dy] of DIRS8) {
    const x = i % size + dx, y = ((i / size) | 0) + dy, j = y * size + x;
    if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1 || m[j] || wall.has(j) || isWater(world, x, y) || world.river[j] || state.owner[j] !== own || (cs ? at.get(j) === c || (dx && dy) : at.has(j)) || corpsWalled(state, { nation: own }, x, y)) continue;
    const v = Math.hypot(x + 0.5 - tx, y + 0.5 - ty) - (state.roadTiles.has(j) ? 2.5 : 0); if (v < bv) { bv = v; best = [x + 0.5, y + 0.5]; }
  }
  return best || [c.x + 0.5, c.y + 0.5];
}
function corpsWalled(state, c, ix, iy) {
  const i = iy * state.size + ix;
  if (state.wallBlock && state.wallBlock.has(i)) return true;
  const city = state.castleZone && state.castleZone.get(i);
  if (!city) return false;
  const id = state.owner[city.y * state.size + city.x];
  if (id === c.nation || !state.wars.has(pairKey(id, c.nation)) || (c.mode !== 'home' && castleHealth(city).wall <= 0.25)) return false; // (an army on its way home keeps out of an enemy castle, fallen walls or not)
  return c.x === undefined || state.castleZone.get(Math.floor(c.y) * state.size + Math.floor(c.x)) !== city;
}
// Does a standing wall lie between two points? (armies do not fight through walls)
function wallBetween(state, x0, y0, x1, y1) {
  if (!state.wallBlock || !state.wallBlock.size) return false;
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.3);
  for (let k = 0; k <= n; k++) if (state.wallBlock.has(Math.floor(y0 + (y1 - y0) * k / n) * state.size + Math.floor(x0 + (x1 - x0) * k / n))) return true;
  return false;
}
// The nearest open land to (x, y) where a corps of this nation can stand (within 5 tiles), or the point itself
function openSpot(world, state, nation, x, y) {
  const size = world.size, ok = (X, Y) => X >= 0 && Y >= 0 && X < size && Y < size && !isWater(world, X, Y) && !corpsBlocked(state, { nation }, X, Y), ix = Math.floor(x), iy = Math.floor(y);
  if (ok(ix, iy)) return [x, y];
  let best = null, bd = Infinity;
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { const d = Math.hypot(ix + dx + 0.5 - x, iy + dy + 0.5 - y); if (d < bd && ok(ix + dx, iy + dy)) { bd = d; best = [ix + dx + 0.5, iy + dy + 0.5]; } }
  if (!best) for (let q = 1; q < 400 && !best; q++) { const a = q * 2.4, d = 5 + q * 0.03, X = Math.floor(x + Math.cos(a) * d), Y = Math.floor(y + Math.sin(a) * d); if (ok(X, Y)) best = [X + 0.5, Y + 0.5]; } // (the middle of a big town)
  return best || [clamp(x, 0.5, size - 0.5), clamp(y, 0.5, size - 0.5)];
}

// Rivers: nobody wades. A corps crosses only on a bridge (a road's, a town's, or a pontoon bridge that an army has laid), along the
// bridge: `state.bridgeTiles` (rebuilt every year by rebuildBridges) holds for every river tile with a bridge the tiles its deck leads to.
// The way round is preferred; where it is too long the army stops at the bank and lays a pontoon bridge (state.pontoons: river tile ->
// { nation, start, ready, used, links }), which is taken up again some years after the last army has used it.
const PONTOON_YEARS = 8, PONTOON_KEEP = 25, PONTOON_COST = 14; // years to lay one, years it stays unused, how many tiles of detour it is worth
// Building a bridge takes years, and nobody crosses before it is finished. `state.spans` (missing in old saves: all that is there is finished) holds for every
// river tile that a road or a town bridges { from, v, ready, seen }: v of the work was done in the year `from`, all of it will be in the year `ready`.
// Settlers begin the bridge on their way themselves: a pontoon with `real: true`, which has the same fields. An army that comes to an unfinished one lends a hand (`hasten`).
const BRIDGE_YEARS = 80;
const bridgeAt = (state, i) => { const s = state.spans && state.spans.get(i); if (s) return s; const p = state.pontoons && state.pontoons.get(i); return p && p.real ? p : undefined; };
const bridgeShare = (state, s) => (s.ready <= state.year ? 1 : s.v + (1 - s.v) * (state.year - s.from) / Math.max(1, s.ready - s.from)); // how much of it is built (0-1)
const bridgeShut = (state, i) => { const s = bridgeAt(state, i); return !s || s.ready > state.year; };
function hasten(state, s, years) { if (s.ready <= state.year + years) return; s.v = bridgeShare(state, s); s.from = state.year; s.ready = state.year + years; }
const beyond = (c, k) => c.parents.indexOf(c.footprint[k], k + 1); // the first place in the footprint of a town that is reached over its k-th tile (-1: none)
function rebuildBridges(world, state) {
  const old = !state.spans, spans = state.spans || (state.spans = new Map());
  const open = (i) => {
    let s = spans.get(i); if (!s) { const p = state.pontoons && state.pontoons.get(i); spans.set(i, s = old ? { from: 0, v: 1, ready: 0 } : p && p.real ? { from: p.from, v: p.v, ready: p.ready } : { from: state.year, v: 0, ready: state.year + BRIDGE_YEARS }); }
    s.seen = state.year; return s.ready <= state.year;
  };
  const { size } = state, river = world.river, roads = state.roadTiles || new Map(), out = state.bridgeTiles = new Map(), towns = new Set();
  const add = (i, j) => { const l = out.get(i); if (!l) out.set(i, [j]); else if (!l.includes(j)) l.push(j); };
  for (const c of state.cities) {
    let own = null; // a river tile of a town is a bridge when the town goes on beyond it (`beyond`): it leads from the tile it grew from to those that grow from it
    for (let k = 1; k < c.size && k < c.footprint.length; k++) {
      const i = c.footprint[k], far = river[i] ? beyond(c, k) : -1; if (far < 0 || !open(i)) continue; own = own || new Set(c.footprint.slice(0, c.size)); const side = (j) => [1, -1, size, -size].includes(j - i);
      if (!side(c.parents[k])) { for (const d of [1, -1, size, -size]) if (own.has(i + d)) add(i, i + d); continue; } // (two towns that have merged)
      add(i, c.parents[k]); for (let j = k + 1; j < c.footprint.length; j++) if (c.parents[j] === i && (j < c.size || j === far) && side(c.footprint[j])) add(i, c.footprint[j]);
    }
  }
  for (const i of roads.keys()) if (river[i]) for (const [dx, dy] of DIRS8) { const j = i + dy * size + dx; if (roads.has(j) && open(i)) add(i, j); }
  for (const [i, p] of state.pontoons || []) if (p.ready <= state.year) for (const j of p.links) add(i, j);
  for (const [i, s] of spans) if (state.year - s.seen > 5) spans.delete(i); // (no road and no street goes there any more)
}
// May an army step from tile `from` to the neighbour tile `to`, as far as rivers go? (Whoever stands in a river without a bridge may get out.)
function crossOk(world, state, from, to) {
  if (from === to) return true; const river = world.river, b = state.bridgeTiles;
  if (river[to]) { const l = b && b.get(to); return !!l && l.includes(from) && (!river[from] || !b.get(from) || b.get(from).includes(to)); }
  if (river[from]) { const l = b && b.get(from); return !l || l.includes(to); }
  return true;
}
// Is the straight way of one step free of river that has no bridge there?
function stepDry(world, state, x0, y0, x1, y1) {
  const size = world.size, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.1); let last = Math.floor(y0) * size + Math.floor(x0);
  for (let k = 1; k <= n; k++) { const i = Math.floor(y0 + (y1 - y0) * k / n) * size + Math.floor(x0 + (x1 - x0) * k / n); if (i === last) continue; if (!crossOk(world, state, last, i)) return false; last = i; }
  return true;
}
// The next tile of the route lies across a river that nobody can cross here yet: the army comes to the bank (the middle of its tile) and
// lays a pontoon bridge over all river tiles in its way. Returns 0 = go on, 1 = wait, 2 = to the middle of the tile first, 3 = this route is of no use.
function awaitBridge(world, state, c, r, i) {
  const { size, river } = world, here = Math.floor(c.y) * size + Math.floor(c.x), next = r[i], hx = here % size, hy = (here / size) | 0;
  if (next === here || crossOk(world, state, here, next)) return 0;
  if (Math.abs((next % size) - hx) + Math.abs(((next / size) | 0) - hy) !== 1) return river[next] ? 3 : 0;
  if (Math.hypot(hx + 0.5 - c.x, hy + 0.5 - c.y) > 0.06) return 2;
  const all = state.pontoons || (state.pontoons = new Map());
  const lay = (t, links) => {
    const s = state.spans && state.spans.get(t); if (s && s.ready > state.year) { if (!c.settlers) hasten(state, s, PONTOON_YEARS); return; } // a bridge is being built there
    const p = all.get(t); if (p && p.real) { p.used = state.year; if (p.ready > state.year && !c.settlers) hasten(state, p, PONTOON_YEARS); }
    if (!p && c.settlers) { all.set(t, { nation: c.nation, start: state.year, from: state.year, v: 0, ready: state.year + BRIDGE_YEARS, used: state.year, links, real: true }); return; }
    if (!p) { all.set(t, { nation: c.nation, start: state.year, ready: state.year + PONTOON_YEARS, used: state.year, links }); return; }
    const more = links.filter(j => !p.links.includes(j)); if (more.length) { p.links.push(...more); p.ready = Math.max(p.ready, state.year + 4); }
  };
  if (river[here]) lay(here, [next]);
  for (let k = i, from = here; k < r.length && river[r[k]]; from = r[k++]) lay(r[k], k + 1 < r.length ? [from, r[k + 1]] : [from]);
  c.fx = (next % size) - hx; c.fy = ((next / size) | 0) - hy; c.waits = state.year; return 1;
}
function stepPontoons(world, state) {
  const all = state.pontoons, { size } = state; if (!all || !all.size) return;
  for (const c of state.corps) for (let y = Math.floor(c.y) - 2; y <= c.y + 2; y++) for (let x = Math.floor(c.x) - 2; x <= c.x + 2; x++) { const p = all.get(y * size + x); if (p) p.used = state.year; }
  for (const t of state.treks || []) { const k = Math.round(t.i); for (let q = k - 2; q <= k + 2; q++) { const p = all.get(t.path[q]); if (p) p.used = state.year; } }
  for (const [i, p] of all) if (state.year - p.used > PONTOON_KEEP) all.delete(i);
}
// Is the straight way from (x0, y0) to (x1, y1) free of water, rivers (a bridge is walked from tile to tile, never cut across) and castle walls?
function lineClear(world, state, c, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.25), size = world.size;
  let last = Math.floor(y0) * size + Math.floor(x0);
  for (let k = 1; k <= n; k++) {
    const ix = Math.floor(x0 + (x1 - x0) * k / n), iy = Math.floor(y0 + (y1 - y0) * k / n);
    if (ix < 0 || iy < 0 || ix >= size || iy >= size) return false;
    const i = iy * size + ix;
    if (i === last) continue;
    if (world.river[i] || isWater(world, ix, iy) || !crossOk(world, state, last, i) || corpsBlocked(state, c, ix, iy)) return false;
    last = i;
  }
  return true;
}
// A* over land from the corps to a goal tile: no water, rivers over bridges (or at the price of laying one), no castle interiors; with a field `fld` only tiles
// it can reach (so a corps going home never cuts across a third country). Returns tile numbers, or null.
// A goal among the houses of a town is reached at its first houses.
function corpsRoute(world, state, c, goal, fld) {
  const r = findCorpsRoute(world, state, c, goal, fld); if (r || c.through > state.year) return r;
  const old = c.through; c.through = state.year + 40; const q = findCorpsRoute(world, state, c, goal, fld); if (!q) c.through = old; return q; // no way round the towns: through the streets
}
const RW = {}; // (working space of the search)
function findCorpsRoute(world, state, c, goal, fld, roads = false) { // roads: they are liked much better than open country
  const size = world.size, N = size * size, start = Math.floor(c.y) * size + Math.floor(c.x), gx = goal % size, gy = (goal / size) | 0, at = townMask(state).at, town = at.get(goal);
  /* (a town of its own is reached at its first houses: it does not matter that a wall stands on its middle) */ if (start === goal || (town ? state.owner[goal] !== c.nation && corpsWalled(state, c, gx, gy) : corpsBlocked(state, c, gx, gy))) return null;
  if (!RW.g || RW.g.length !== N) { RW.g = new Float64Array(N); RW.from = new Int32Array(N); RW.seen = new Uint32Array(N); RW.done = new Uint32Array(N); RW.known = new Uint32Array(N); RW.step = new Float64Array(N); RW.like = new Float64Array(N); RW.run = 0; }
  const heap = new MinHeap(), { g, from, seen, done, known, step, like } = RW, run = ++RW.run, no = townMask(state).no, mine = town ? no[goal] : -1, river = world.river, D = DIRS.length;
  const look = (j, nx, ny) => { // what a tile costs to enter (-1: closed), worked out once per search: every tile is a neighbour of eight
    known[j] = run; if (isWater(world, nx, ny) || (fld && fld.dist[j] < 0) || corpsBlocked(state, c, nx, ny)) { step[j] = -1; return; }
    step[j] = 1 / groundAt(world, nx + 0.5, ny + 0.5).speed; if (roads) like[j] = state.roadTiles.has(j) ? 0.5 : 1 + 0.35 * Math.sin(nx * 0.55 + gx) * Math.cos(ny * 0.47 + gy);
  };  seen[start] = run; g[start] = 0; from[start] = -1; // (seen/done hold the number of the search, so nothing has to be emptied)
  heap.push(0, start);
  for (let n = 0; heap.size && n < 6000; n++) {
    const i = heap.pop();
    if (done[i] === run) continue;
    done[i] = run;
    let there = i === goal; if (town && i !== start) for (let k = 0; k < D && !there; k++) there = no[i + DIRS[k][1] * size + DIRS[k][0]] === mine;
    if (there) { const path = [i]; for (let k = i; from[k] >= 0; k = from[k]) path.push(from[k]); return path.reverse().slice(1); }
    const x = i % size, y = (i / size) | 0;
    for (let k = 0; k < D; k++) {
      const nx = x + DIRS[k][0], ny = y + DIRS[k][1];
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx; if (done[j] === run) continue; if (known[j] !== run) look(j, nx, ny); if (step[j] < 0) continue;
      let cost = g[i] + step[j]; if (roads) cost = g[i] + (cost - g[i]) * like[j];
      if ((river[i] || river[j]) && !crossOk(world, state, i, j)) cost += PONTOON_COST;
      if (seen[j] !== run || cost < g[j]) { seen[j] = run; g[j] = cost; from[j] = i; heap.push(cost + Math.hypot(nx - gx, ny - gy) * (roads ? 0.5 : 1), j); }
    }
  }
  return null;
}
// The next point to walk to along a route: it skips the waypoints already reached and aims at the furthest one (of the next 12)
// that is in a clear straight line. Returns [x, y, index of the first waypoint still ahead].
function routeCut(world, state, c, r, i) { // has a wall risen on the next tiles of this route since it was found?
  for (let k = i; k < Math.min(r.length, i + 4); k++) if (corpsBlocked(state, c, r[k] % world.size, (r[k] / world.size) | 0)) return true;
  return false;
}
function routeHead(world, state, c, r, i0) {
  const size = world.size, wx = (k) => (r[k] % size) + 0.5, wy = (k) => ((r[k] / size) | 0) + 0.5;
  let i = i0;
  while (i < r.length - 1 && Math.hypot(wx(i) - c.x, wy(i) - c.y) < 0.9 && (Math.hypot(wx(i) - c.x, wy(i) - c.y) < 0.1 || lineClear(world, state, c, c.x, c.y, wx(i + 1), wy(i + 1)))) i++;
  let pick = -1;
  for (let k = i; k < Math.min(r.length, i + (c.stroll === r ? 3 : 12)); k++) if (lineClear(world, state, c, c.x, c.y, wx(k), wy(k))) pick = k;
  if (pick < 0) { // the corner of a wall or a river is in the way: step to the middle of its own tile first, from there the next tile is open
    const mx = Math.floor(c.x) + 0.5, my = Math.floor(c.y) + 0.5;
    const nx = wx(i) - c.x, ny = wy(i) - c.y, l = Math.hypot(nx, ny) || 1, aside = Math.abs((mx - c.x) * ny - (my - c.y) * nx) / l;
    if (Math.hypot(mx - c.x, my - c.y) > 0.06 && (aside > 0.06 || l > 1.5)) return [mx, my, i]; // (already on the line from the middle to the next tile: go on)
    pick = i;
  }
  return [wx(pick), wy(pick), i];
}
// Where a corps should head for to get to (tx, ty): straight on when the way is clear, else along its route round the river
function headingTo(world, state, c, tx, ty, fld) {
  const size = world.size;
  if (lineClear(world, state, c, c.x, c.y, tx, ty)) { c.route = null; return [tx, ty]; }
  let goal = clamp(Math.floor(ty), 0, size - 1) * size + clamp(Math.floor(tx), 0, size - 1);
  if (world.river[goal]) { // nobody takes his stand in a river: on the bank beside it
    let bd = Infinity, at = goal; for (const [dx, dy] of DIRS8) { const X = (goal % size) + dx, Y = ((goal / size) | 0) + dy, d = Math.hypot(X + 0.5 - c.x, Y + 0.5 - c.y); if (X >= 0 && Y >= 0 && X < size && Y < size && d < bd && !world.river[Y * size + X] && !isWater(world, X, Y) && !corpsBlocked(state, c, X, Y)) { bd = d; at = Y * size + X; } }
    goal = at; tx = (goal % size) + 0.5; ty = ((goal / size) | 0) + 0.5; if (lineClear(world, state, c, c.x, c.y, tx, ty)) { c.route = null; return [tx, ty]; }
  }
  if (!c.route || c.routeGoal !== goal || routeCut(world, state, c, c.route, c.routeI)) {
    if (c.noRoute === goal && state.year - c.noRouteYear < 6) return [tx, ty]; // no way found lately: do not search again every year
    c.route = corpsRoute(world, state, c, goal, fld); c.routeGoal = goal; c.routeI = 0;
    if (!c.route) { c.noRoute = goal; c.noRouteYear = state.year; return [tx, ty]; }
  }
  const h = routeHead(world, state, c, c.route, c.routeI);
  c.routeI = h[2];
  const w = awaitBridge(world, state, c, c.route, c.routeI); if (w === 1) return [c.x, c.y];
  if (w === 2) return [Math.floor(c.x) + 0.5, Math.floor(c.y) + 0.5]; if (w === 3) { c.route = null; return [c.x, c.y]; }
  if (Math.hypot(h[0] - c.x, h[1] - c.y) < 0.05) { c.route = null; c.noRoute = goal; c.noRouteYear = state.year; return [tx, ty]; } // a route that leads nowhere is dropped
  return [h[0], h[1]];
}

function marchCorps(world, state, c, tx, ty) {
  const dx = tx - c.x, dy = ty - c.y, d = Math.hypot(dx, dy), size = world.size;
  if (d < 0.05) return;
  const step = Math.min(CORPS_SPEED * GOD.march * groundAt(world, c.x, c.y).speed, d), base = Math.atan2(dy, dx);
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
    const a = base + turn, nx = c.x + Math.cos(a) * step, ny = c.y + Math.sin(a) * step, ix = Math.floor(nx), iy = Math.floor(ny);
    if (ix < 0 || iy < 0 || ix >= size || iy >= size || isWater(world, ix, iy) || corpsBlocked(state, c, ix, iy) || corpsBlocked(state, c, Math.floor((c.x + nx) / 2), Math.floor((c.y + ny) / 2))) continue;
    if (!stepDry(world, state, c.x, c.y, nx, ny)) continue; // no wading
    if (Math.hypot(tx - nx, ty - ny) > d + 0.3) continue; // no detours that lead away
    c.x = nx; c.y = ny; return;
  }
}

// Corps that march against a castle bring siege engines (rams, catapults, ballistae). They cost gold and are lost with the corps.
function giveEngines(state, c) {
  const n = state.nations[c.nation];
  let k = clamp(Math.floor(c.troops / 800), 1, 3); // engines are expensive: at most three per corps
  const price = spend(state, ENGINE_COST, c.nation);
  k = Math.min(k, Math.floor(Math.max(0, n.gold) / price));
  if (k < 1) return;
  n.gold -= price * k;
  const ram = Math.ceil(k * 0.4), cat = Math.ceil((k - ram) * 0.7);
  c.engines = { ram, cat, bal: Math.max(0, k - ram - cat) }; c.crew = c.troops; c.train = 0;
}
// Engines need hands: as an army melts away on the march (`crew` = its men when it got them) it has to leave one after the other behind, and a beaten army leaves
// them all. They stand about for a while (`state.leavings`: { id, kind, x, y, year, nation }, only a picture) and fall to pieces (derelict.js)
const ENGINE_KINDS = ['cat', 'ram', 'bal'], LEAVING_YEARS = 240;
function leaveEngines(state, c, keep = 0) {
  if (!c.engines) return; const e = c.engines; let n = 0; for (const t of ENGINE_KINDS) n += e[t] || 0;
  for (; n > keep; n--) { let k = ENGINE_KINDS[0]; for (const t of ENGINE_KINDS) if ((e[t] || 0) > (e[k] || 0)) k = t; e[k]--; leaveEngine(state, c, k); }
  if (!keep) c.engines = null;
}
function leaveEngine(state, c, kind, burnt = false) { (state.leavings ||= []).push({ id: c.id, kind, x: c.x, y: c.y, fx: c.fx || 1, fy: c.fy || 0, year: state.year, nation: c.nation, burnt }); }
function thinEngines(state, c) {
  const n = ENGINE_KINDS.reduce((s, t) => s + (c.engines[t] || 0), 0); if (!n) return; if (!c.crew) c.crew = Math.max(c.troops, c.peak || 0); // (saves from before)
  const all = c.train || (c.train = n), share = c.troops / c.crew, keep = share < 0.3 ? 0 : Math.ceil(all * share - 0.2); if (keep < n) leaveEngines(state, c, Math.max(0, keep));
}

function sendCorps(world, state, city, enemy, sector, troops) {
  const id = state.owner[city.y * state.size + city.x];
  city.army -= troops; city.sentYear = state.year;
  const [mx, my] = city.barracks ? [city.x + 0.5, city.y + 0.5] : musterSpot(world, state, city, sector.x, sector.y);
  const c = { stuck: 0, id: corpsId++, nation: id, ref: state.nations[id], enemy, x: mx, y: my, troops, tx: sector.x, ty: sector.y, home: city, mode: 'march', fight: null, fx: sector.x - mx, fy: sector.y - my, born: state.year };
  state.corps.push(c);
  return c;
}

// The front gets built up. Where a corps stands guard at a border in a war it sets up a camp (tents, a barracks hut when it is big,
// a campfire), and in front of a camp that is held for some years its soldiers build one line of field works that runs along the border.
// They are decoration only (state.camps is read by the renderer and by nothing else). A camp is taken down some years after the corps
// leaves or the war ends, its line is then carried off piece by piece.
const LINE_AFTER = 4, LINE_HALF = 4.5, LINE_MAX = 40, LINE_GONE = 12; // years until the line is begun, tiles to each side, lines in the world, years it takes to clear one away
function stepCamps(world, state) {
  if (!state.camps) state.camps = new Map();
  const { owner, size, nations } = state, camps = state.camps, houses = townMask(state).at; // (no tents and field works among houses)
  const lines = []; for (const v of camps.values()) if (v.kind === 'line') lines.push(v);
  for (const c of state.corps) {
    if (c.mode !== 'march' || c.sortie || c.raid || HIDDEN(c) || c.pounce || c.enemy === undefined || c.enemy < 0 || c.troops < CORPS_MIN || !corpsWar(state, c)) continue;
    if (!c.fight && Math.hypot(c.tx - c.x, c.ty - c.y) > 4) continue; // only corps that have reached their sector
    const cx = Math.floor(c.x), cy = Math.floor(c.y);
    let camp = null; if (c.wait && c.wait.since != null && !c.wait.works && c.nx !== undefined && lines.length < LINE_MAX) { const l = ringWorks(world, state, c); c.wait.works = true; if (l) { lines.push(l); camps.set('ring' + c.id, l); } } // it has dug in here (wiles.js)
    for (const v of camps.values()) if (v.kind === 'camp' && v.ref === c.ref && Math.abs(v.x - cx) <= 3 && Math.abs(v.y - cy) <= 3) { v.seen = state.year; v.big = v.big || c.troops >= 300; camp = v; break; }
    if (!camp && camps.size < 160 && !isWater(world, cx, cy) && !houses.has(cy * size + cx)) camps.set(cy * size + cx, { kind: 'camp', nation: c.nation, ref: c.ref, enemy: c.enemy, x: cx, y: cy, born: state.year, seen: state.year, big: c.troops >= 300 });
    for (const v of lines) if (!v.end && v.ref === c.ref && (v.ring ? c.wait && Math.hypot(v.x - c.x, v.y - c.y) < 4 : v.enemy === c.enemy && Math.hypot(v.x - c.x, v.y - c.y) < 7)) v.seen = state.year;
    if (!camp || c.fight || c.nx === undefined || state.year - camp.born < LINE_AFTER || state.year < (camp.tried || 0) || lines.length >= LINE_MAX) continue;
    const pts = fieldLine(world, state, c, lines); camp.tried = state.year + 10; if (!pts) continue;
    const m = (pts.length >> 2) * 2, line = { kind: 'line', nation: c.nation, ref: c.ref, enemy: c.enemy, x: pts[m], y: pts[m + 1], nx: c.nx, ny: c.ny, pts, born: state.year, seen: state.year };
    lines.push(line); camps.set('line' + Math.round(line.x * 8) + '_' + Math.round(line.y * 8), line);
  }
  for (const [i, v] of camps) {
    const over = nations[v.nation] !== v.ref || !state.wars.has(pairKey(v.nation, v.enemy));
    if (v.kind === 'line') {
      if (!v.end && (over || state.year - v.seen > 8 || !v.ring && owner[Math.floor(v.y - v.ny * 2) * size + Math.floor(v.x - v.nx * 2)] === v.enemy)) v.end = state.year; // (or it was overrun)
      if (v.end && state.year - v.end > LINE_GONE) camps.delete(i);
    } else if (over || v.kind !== 'camp' || state.year - v.seen > 5 || houses.has(i)) camps.delete(i); // (other kinds: single barricades of older saves)
  }
}
// The course of the field works before a corps: half a tile behind the border, which it follows in one smooth sweep. It is found once and
// stays, however the border moves later. [x, y, ...] every half tile from one end to the other; null where there is no border to follow or a line of ours already.
function fieldLine(world, state, c, lines) {
  const { owner, size } = state, n = LINE_HALF * 2, deep = [], tx = -c.ny, ty = c.nx;
  for (let q = -n; q <= n; q++) {
    let d = null;
    for (let u = -2; u <= 7 && d === null; u += 0.5) { const x = Math.floor(c.x + tx * q / 2 + c.nx * u), y = Math.floor(c.y + ty * q / 2 + c.ny * u); if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) break; if (owner[y * size + x] === c.enemy) d = u; }
    deep.push(d);
  }
  let a = n, b = n; if (deep[n] === null) return null;
  while (a > 0 && deep[a - 1] !== null && Math.abs(deep[a - 1] - deep[a]) <= 2) a--; while (b < deep.length - 1 && deep[b + 1] !== null && Math.abs(deep[b + 1] - deep[b]) <= 2) b++;
  let row = deep.slice(a, b + 1); for (let k = 0; k < 8; k++) row = row.map((d, q) => (row[Math.max(0, q - 1)] + d * 2 + row[Math.min(row.length - 1, q + 1)]) / 4);
  const at = row.map((d, q) => { const u = (a + q - n) / 2, e = d - 0.6; return [c.x + tx * u + c.nx * e, c.y + ty * u + c.ny * e]; });
  const free = ([x, y]) => !isWater(world, Math.floor(x), Math.floor(y)) && !lines.some(l => { if (l.nation !== c.nation && l.end) return false; const r = l.nation === c.nation ? 2.5 : 0.8; for (let k = 0; k < l.pts.length; k += 2) if (Math.hypot(l.pts[k] - x, l.pts[k + 1] - y) < r) return true; return false; });
  let best = [], run = []; for (const p of at) { if (free(p)) { run.push(p); if (run.length > best.length) best = run; } else run = []; }
  return best.length < 7 ? null : best.flat().map(v => Math.round(v * 100) / 100);
}

// How many soldiers each city of a nation has to spare or lacks (peacetime): a border city wants more than an inland one
function transferInfo(state, n, list) {
  const { owner, size } = state, friend = new Set([n.id, ...alliesOf(state, n.id)]);
  return list.map(c => {
    let exposed = false; // foreign soil within 9 tiles
    for (let dy = -9; dy <= 9 && !exposed; dy += 3) for (let dx = -9; dx <= 9; dx += 3) {
      const x = c.x + dx, y = c.y + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const o = owner[y * size + x];
      if (o >= 0 && !friend.has(o)) { exposed = true; break; }
    }
    const target = c.pop * 0.02 * (c.capital ? 1.5 : 1) * (1 - 0.7 * (c.damage || 0)), want = target * (exposed ? 1.4 : 0.85);
    return { c, spare: c.army - want * 1.1, need: homesDone(state, c) >= QUARTERS[0][1] ? want * 0.85 - c.army : 0 }; // (nobody is sent to a town of tents)
  });
}

// ----- Beachhead camps (barracks) -----
// An army that lands from the sea builds a camp where it goes ashore (state.landings holds the camps). While its war goes on, the camp
// works as a temporary city: it holds the landed soldiers (`army`), sends them out as real corps to the front sectors, takes them back
// when they walk home, and is a goal for supply ships (more soldiers land at it). It stops being a city when the war with its enemy is over,
// when the army is pushed off the land completely, or when its land meets the nation's other territory (a way over friendly land to
// a real city): then its soldiers walk home as a corps, or just disband when there is no way home.
function makeBarracks(state, nation, x, y, enemy, troops) {
  const n = state.nations[nation];
  return { barracks: true, nation, ref: n, enemy, x, y, troops, born: state.year, supply: SUPPLY_MAX, name: n.name + ' camp', damage: 0, capital: false, pop: 0,
    get army() { return this.troops; }, set army(v) { this.troops = v; } };
}

function stepBarracks(world, state) {
  const { owner, size, nations } = state, real = new Map();
  state.landings = state.landings.filter(b => {
    const n = nations[b.nation];
    if (!b.barracks || n !== b.ref || !n.tiles) return false;
    // the camp sits on its own land: if that tile was lost it moves to the nearest own tile, and with no own land near it the army is gone
    if (owner[b.y * size + b.x] !== b.nation) {
      let best = null, bd = Infinity;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const x = b.x + dx, y = b.y + dy;
        if (x < 0 || y < 0 || x >= size || y >= size || owner[y * size + x] !== b.nation) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = [x, y]; }
      }
      if (!best) { logEvent(state, `The beachhead of ${n.name} is overrun`); return false; }
      b.x = best[0]; b.y = best[1];
    }
    if (!state.wars.has(pairKey(b.nation, b.enemy))) { // the war is over: the camp closes and the soldiers go home
      closeBarracks(world, state, b, real, 'the war is over');
      return false;
    }
    b.supply = Math.max(0, (b.supply ?? SUPPLY_MAX) - SUPPLY_DECAY); // supply runs out slowly; a landing ship near the camp refills it (landArmy)
    b.troops *= b.supply > 0 ? 0.995 : 0.96; // without supply the soldiers starve and the camp sends out no more corps
    if (b.troops < 5) return false;
    if (state.year % 3 === 0 && (b.checked ?? -9) !== state.year) { // its land has met the nation's other territory
      b.checked = state.year;
      if (barracksConnected(world, state, b, real)) { closeBarracks(world, state, b, real, 'its land joins the main territory'); return false; }
    }
    return true;
  });
}

function realField(world, state, id, real) { let f = real.get(id); if (!f) { f = homeField(world, state, id, null, true); real.set(id, f); } return f; }
function barracksConnected(world, state, b, real) {
  const f = realField(world, state, b.nation, real), i = b.y * state.size + b.x;
  return f.dist[i] >= 0 && f.foreign[i] === 0;
}

// The camp closes: its soldiers walk to the nearest real city when there is a way, else they disband on the spot
function closeBarracks(world, state, b, real, why) {
  const n = state.nations[b.nation];
  if (b.troops >= 20 && barracksConnected(world, state, b, real)) {
    let near = null, nd = Infinity;
    for (const c of state.cities) if (state.owner[c.y * state.size + c.x] === b.nation) { const d = Math.hypot(c.x - b.x, c.y - b.y); if (d < nd) { nd = d; near = c; } }
    if (near) {
      const k = sendCorps(world, state, b, -1, { x: near.x + 0.5, y: near.y + 0.5 }, b.troops);
      k.mode = 'home'; k.home = near;
      return;
    }
  }
  addFade(state, { x: b.x + 0.5, y: b.y + 0.5, nation: b.nation, troops: b.troops, id: -b.born }, b.x + 0.5, b.y + 0.5, 3000, false, { off: true });
  if (b.troops >= 60) logEvent(state, `The beachhead camp of ${n.name} closes (${why}) and its soldiers disband`);
}

// An army that lays down its arms or breaks up: its men walk off and are gone (nobody falls)
function scatter(world, state, c) {
  let to = null; for (let k = 0; k < 16 && !to; k++) { const a = (k * 5 + c.id) % 16 / 16 * 6.283, x = c.x + Math.cos(a) * 1.6, y = c.y + Math.sin(a) * 1.6, i = Math.floor(y) * world.size + Math.floor(x); if (x > 1 && y > 1 && x < world.size - 1 && y < world.size - 1 && !isWater(world, Math.floor(x), Math.floor(y)) && !world.river[i] && !(state.wallBlock && state.wallBlock.has(i))) to = [x, y]; }
  if (to) addFade(state, c, to[0], to[1], 3000, false, { off: true }); else addFade(state, c, c.x, c.y, 2600, true);
}
// The nearest land tile (within 14 tiles, no water) that a stranded corps can get to and from which the nation's home field reaches it again
function retreatTile(world, state, c, fld) {
  const { size } = state, sx = Math.floor(c.x), sy = Math.floor(c.y), seen = new Set([sy * size + sx]);
  let layer = [[sx, sy]];
  for (let d = 0; d < 14 && layer.length; d++) {
    const next = [];
    for (const [x, y] of layer) for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, i = ny * size + nx;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || seen.has(i) || isWater(world, nx, ny)) continue;
      seen.add(i);
      if (fld.dist[i] >= 0) return [nx, ny];
      next.push([nx, ny]);
    }
    layer = next;
  }
  return null;
}

// Peacetime troop movements: a nation not at war moves soldiers from cities that have more than they need (for instance
// after a returning army) to cities that are short, and prefers its border cities. The corps walks over its own land
// and its soldiers join the garrison of the city it reaches.
function stepTransfers(world, state) {
  if (state.year % TRANSFER_EVERY !== 0) return; // a slow rhythm: peacetime reshuffling is not urgent
  const { owner, size, nations } = state;
  for (const n of nations) {
    if (!n.tiles || atWar(state, n.id)) continue;
    const list = (state.byNation.get(n.id) || []).filter(c => !c.barracks && !c.fort);
    if (list.length < 2 || state.corps.filter(k => k.nation === n.id && k.mode === 'transfer').length >= 4) continue;
    const info = transferInfo(state, n, list);
    const sources = info.filter(i => i.spare >= CORPS_MIN * 1.2 && state.year - (i.c.sentYear ?? -9) >= 3 && !castleBesieged(state, i.c)).sort((a, b) => b.spare - a.spare);
    const sinks = info.filter(i => i.need >= CORPS_MIN).sort((a, b) => b.need - a.need);
    let made = 0;
    for (const src of sources) {
      if (made >= 2) break;
      let best = null, bd = 75;
      for (const k of sinks) { const d = Math.hypot(k.c.x - src.c.x, k.c.y - src.c.y); if (k.c !== src.c && k.need >= CORPS_MIN && d < bd) { bd = d; best = k; } }
      if (!best) continue;
      const amount = Math.min(src.spare * 0.8, best.need * 1.2);
      if (amount < CORPS_MIN) continue;
      const fld = homeField(world, state, n.id, best.c), si = src.c.y * size + src.c.x;
      if (fld.dist[si] < 0 || fld.foreign[si] !== 0 || fld.dist[si] > 110) continue; // no way over its own land
      const k = sendCorps(world, state, src.c, -1, { x: best.c.x + 0.5, y: best.c.y + 0.5 }, amount);
      k.mode = 'transfer'; k.dest = best.c; k.tfld = fld;
      best.need -= amount; made++;
    }
  }
}

// Battle lines. The corps of a nation that were sent to one front sector do not all crowd on one point: they spread out
// along the border in a row, a few tiles behind it, each at its own post, facing the enemy. How far behind the border the row
// stands depends on the numbers near it: a stronger side stands forward (even a little over the border), a weaker side holds
// back. Corps that are on the move between two cities in peace (mode 'transfer') never form a line.
function formLine(world, state, id, sectors, nearest) {
  const group = state.corps.filter(c => c.nation === id && c.mode === 'march' && !c.sortie && !c.fight && !WILY(c));
  const bySector = new Map();
  for (const c of group) {
    const [s] = nearest(c.tx, c.ty, c.enemy);
    if (s && s.siege) { c.nx = s.nx; c.ny = s.ny; c.front = undefined; } // besiegers stand in a block and face the castle
    if (!s || s.siege || s.nx === undefined) continue;
    if (!bySector.has(s)) bySector.set(s, []);
    bySector.get(s).push(c);
  }
  for (const [s, list] of bySector) {
    const tx = -s.ny, ty = s.nx;
    list.sort((a, b) => ((a.x - s.x) * tx + (a.y - s.y) * ty) - ((b.x - s.x) * tx + (b.y - s.y) * ty)); // keep the order, so nobody crosses the row
    // The row only stretches out when armies really face each other (enemy corps near the sector); otherwise the corps bunch up at the post
    const facing = corpsNear(state, s.enemy, s.x, s.y, 18, true) > 0;
    const m = list.length, gap = facing ? clamp(s.span / m, LINE_GAP, LINE_GAP_MAX) : 0.8, depth = 1.2 - 1.6 * (s.lg || 0);
    const bx = s.x + s.nx * (0.5 - depth), by = s.y + s.ny * (0.5 - depth);
    list.forEach((c, k) => {
      const off = (k - (m - 1) / 2) * gap;
      let px = bx + tx * off, py = by + ty * off;
      const qx = Math.floor(px), qy = Math.floor(py); // (a post can fall off the map near its edge)
      const qo = qx < 0 || qy < 0 || qx >= world.size || qy >= world.size ? -2 : state.owner[qy * world.size + qx];
      // a post off the map, in the water, on a castle wall or in a third country's land (the corps would march through it): stand at the sector itself
      if (qo === -2 || isWater(world, qx, qy) || corpsBlocked(state, { nation: id }, qx, qy) || (qo >= 0 && qo !== id && qo !== s.enemy)) [px, py] = openSpot(world, state, id, s.x, s.y);
      if (Math.hypot(px - c.tx, py - c.ty) > 1.2) { c.tx = px; c.ty = py; } // small changes are ignored, so the row does not fidget
      c.nx = s.nx; c.ny = s.ny; c.front = facing ? Math.min(6, gap * 0.85) : undefined; // frontage: its soldiers are drawn stretched along the border over this width
    });
  }
}

// When a battle ends the winner presses forward: some border tiles near the fight change hands (more for a bigger army).
function pressLine(world, state, f, edges) {
  const w = f.winner, l = f.loser, { owner, size } = state, list = edges.get(pairKey(w.nation, l.nation));
  if (!list || !list.length) return;
  let k = 2 + Math.floor(Math.min(8, w.troops / 150));
  const near = [];
  for (const e of list) {
    const lt = w.nation < l.nation ? e[1] : e[0], wt = w.nation < l.nation ? e[0] : e[1];
    if (owner[lt] !== l.nation || owner[wt] !== w.nation) continue; // changed already this year
    const d = Math.hypot((lt % size) - f.x, ((lt / size) | 0) - f.y);
    if (d <= 6) near.push([d, lt, wt]);
  }
  near.sort((a, b) => a[0] - b[0]);
  for (const [, lt, wt] of near) {
    if (k <= 0) break;
    if (castleShields(state, lt) || castleShields(state, wt) || (state.holdUntil.get(lt) || 0) > state.year) continue;
    owner[lt] = w.nation; warFlash(world, state, lt, true); k--; // won in the battle that just ended
  }
}

function* stepCorps(world, state, edges) { // yield = a place where the page may draw in between (`eventYear`)
  const { nations, owner, size } = state, rnd = Math.random;
  if (!state.corps) { state.corps = []; state.fights = []; }
  const corps = state.corps;
  stepPontoons(world, state); rebuildBridges(world, state);

  // 1. Remove corps of fallen nations (slots are reused, so compare the nation object itself)
  for (const c of corps) if (nations[c.nation] !== c.ref || c.ref.tiles === 0) { scatter(world, state, c); c.dead = true; } // its nation is gone: the army breaks up where it stands
  state.corps = state.corps.filter(c => !c.dead);

  // Beachhead camps work as temporary cities for the rest of this function (they are taken out of state.byNation again at its end)
  stepBarracks(world, state);
  for (const b of state.landings) if (b.supply > 0) { let l = state.byNation.get(b.nation); if (!l) { l = []; state.byNation.set(b.nation, l); } l.push(b); }

  burnThemOut(world, state); fireToll(world, state); markHidden(world, state); // wiles.js
  const fields = new Map(); yield;
  const fieldOf = (id) => { let f = fields.get(id); if (!f) { f = keptField(world, state, id); fields.set(id, f); } return f; };
  // a sector is only a goal for a nation's corps when they can get there over friendly land (at most 3 steps over foreign soil):
  // otherwise they would march through a third country, run out of supplies and starve far from home
  const reachable = (id, q) => { const f = fieldOf(id), qi = clamp(Math.floor(q.y), 0, size - 1) * size + clamp(Math.floor(q.x), 0, size - 1); return f.dist[qi] >= 0 && f.foreign[qi] <= 3; };

  // 2. Share the troops of every nation at war between its fronts
  const sectorsOf = new Map();
  for (const n of nations) {
    if (!n.tiles || !atWar(state, n.id)) { n.plan = null; continue; }
    const sectors = frontSectors(world, state, n.id, edges);
    if (!sectors.length) continue;
    sectorsOf.set(n.id, sectors);
    const mine = state.corps.filter(c => c.nation === n.id && c.mode !== 'home' && c.mode !== 'transfer' && !c.sortie && !c.raid);
    const cities = state.byNation.get(n.id) || [];
    let total = mine.reduce((a, c) => a + c.troops, 0);
    for (const c of cities) total += c.army;
    let foes = 0;
    for (const id of new Set(sectors.map(s => s.enemy))) foes += nationTroops(state, id);
    const plan = warPlan(state, n, 'plan', total / Math.max(1, foes)); // see tactics.js
    const commit = total * (plan === 'focus' ? 0.66 : plan === 'hold' ? 0.52 : 0.6), minCorps = Math.max(CORPS_MIN, total * 0.05), maxCorps = clamp(sectors.length, 5, 12);
    // weight of a sector: how long its front is, and how threatened it is (enemy near it compared with ours)
    let sumW = 0;
    for (const s of sectors) {
      const enemyNear = corpsNear(state, s.enemy, s.x, s.y, 18, true) + garrisonNear(state, s.enemy, s.x, s.y, 12) * 0.5;
      const ownNear = corpsNear(state, n.id, s.x, s.y, 10) + garrisonNear(state, n.id, s.x, s.y, 8) * 0.5;
      s.weight = Math.sqrt(s.w) * clamp((enemyNear + 30) / (ownNear + 30), 0.5, 3);
      s.lg = clamp(Math.log2((ownNear + 30) / (enemyNear + 30)), -1, 1); // > 0: we are stronger here, our line stands forward
      s.odds = (ownNear + commit / sectors.length + 30) / (enemyNear + 30);
      if (plan === 'hold') s.lg = Math.max(-1, s.lg - 0.5); // the line stands back behind the border
    }
    if (plan === 'focus') sectors.reduce((p, q) => (q.odds > p.odds ? q : p)).weight *= 3; // the weakest place of the enemy
    if (plan === 'envelop' && sectors.length > 2) { // the two ends of the front: the pair of sectors farthest apart
      const far = (o) => sectors.reduce((p, q) => (Math.hypot(q.x - o.x, q.y - o.y) > Math.hypot(p.x - o.x, p.y - o.y) ? q : p)), e1 = far(sectors[0]), e2 = far(e1);
      e1.weight *= 2; if (e2 !== e1) e2.weight *= 2;
    }
    for (const s of sectors) sumW += s.weight;
    for (const s of sectors) { s.want = commit * s.weight / sumW; s.have = 0; if (s.siege) s.want = Math.max(s.want, Math.min(commit * 0.8, s.def * 1.3)); } // a siege needs an army that can beat the garrison
    const nearest = (x, y, enemy) => { let best = null, bd = Infinity; for (const s of sectors) { if (s.enemy !== enemy) continue; const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } } return best ? [best, bd] : [null, Infinity]; };
    // corps already on the way count toward the sector they head for; a corps whose front is gone picks a new one
    for (const c of mine) {
      let [s, d] = nearest(c.tx, c.ty, c.enemy); if (WILY(c)) { if (s) s.have += c.troops; continue; } // (it has a plan of its own)
      if (!s || d > SECTOR * 1.8) { // its front moved away or the war with that enemy is over: take the sector that needs most
        let best = null, bv = -Infinity;
        for (const q of sectors) { let v = (q.want - q.have) / (1 + Math.hypot(q.x - c.x, q.y - c.y) / 25); if (c.goalYear !== undefined && v > 0 && Math.hypot(q.x - c.tx, q.y - c.ty) < SECTOR * 3) v *= 2.5; if (v > bv && reachable(n.id, q)) { bv = v; best = q; } }
        if (best) { c.enemy = best.enemy; c.tx = best.x; c.ty = best.y; c.goalYear = state.year; s = best; }
      }
      if (s) s.have += c.troops;
    }
    // too many troops in one sector and too few in another: the free corps there marches over
    for (const c of mine) {
      if (c.fight || WILY(c) || state.year - (c.goalYear ?? -99) < GOAL_HOLD) continue; // (it was sent somewhere lately: it goes there first, else it walks to and fro between two fronts)
      const [s] = nearest(c.tx, c.ty, c.enemy);
      if (!s || s.have <= s.want * 1.4 + CORPS_MIN) continue;
      let best = null, bv = CORPS_MIN;
      for (const q of sectors) { const v = q.want - q.have; if (q !== s && v > bv && reachable(n.id, q)) { bv = v; best = q; } }
      if (best) { s.have -= c.troops; best.have += c.troops; c.enemy = best.enemy; c.tx = best.x; c.ty = best.y; c.goalYear = state.year; }
    }
    // cities send new corps where the deficit is largest (near sectors first)
    let count = mine.length;
    for (const city of cities) {
      if (city.fort || count >= maxCorps || state.year - (city.sentYear ?? -9) < 3) continue;
      let nearFront = Infinity;
      for (const s of sectors) nearFront = Math.min(nearFront, Math.hypot(city.x - s.x, city.y - s.y));
      const avail = city.army * (nearFront < 10 ? 0.5 : 0.7) - city.army * 0.15; // a threatened city keeps more at home
      if (avail < minCorps) continue;
      let best = null, bv = minCorps * 0.8;
      for (const s of sectors) {
        const d = Math.hypot(city.x - s.x, city.y - s.y);
        if (d > CORPS_REACH || !reachable(n.id, s)) continue;
        const v = (s.want - s.have) / (1 + d / 25);
        if (v > bv) { bv = v; best = s; }
      }
      if (!best) continue;
      const amount = Math.min(avail, Math.max(minCorps, best.want - best.have));
      const sent = sendCorps(world, state, city, best.enemy, best, amount);
      if (best.siege) giveEngines(state, sent);
      best.have += amount; count++;
    }
    planWiles(world, state, n, mine, plan, fieldOf(n.id));
    formLine(world, state, n.id, sectors, nearest); yield;
  }

  stepTransfers(world, state); yield;
  stepCamps(world, state); yield;

  // 3. Ground, supply and march. Harsh ground kills soldiers and slows the march; an army far from friendly land
  // starves; an army that cannot reach friendly land at all is stranded and starves or surrenders. When a war is over
  // (or its front is gone) corps walk home over friendly land and rejoin their city.
  const homes = new Uint8Array(size * size); for (const q of state.cities) for (let k = 0; k < q.size && k < q.footprint.length; k++) homes[q.footprint[k]] = 1; for (const v of state.villages || []) for (const t of v.ground) homes[t] = 1;
  for (const c of state.corps) {
    if (c.fight) { // the two lines close up to fighting distance (the soldiers wear down as the battle goes on, see the fights above)
      const o = c.fight.a === c ? c.fight.b : c.fight.a, d = Math.hypot(c.x - o.x, c.y - o.y);
      if (!o.dead && d > FIGHT_GAP + 0.1) marchCorps(world, state, c, o.x + (c.x - o.x) / d * FIGHT_GAP, o.y + (c.y - o.y) / d * FIGHT_GAP);
      continue;
    }
    c.peak = Math.max(c.peak || 0, c.troops);
    const fld = fieldOf(c.nation), idx = Math.floor(c.y) * size + Math.floor(c.x), g = groundAt(world, c.x, c.y);
    let rate = g.death * MARCH_TOLL;
    if (fld.dist[idx] < 0 && !(c.mode === 'home' && c.hroute)) { if (c.mode !== 'stranded') { c.mode = 'stranded'; c.since = state.year; } }
    else if (c.mode === 'stranded') c.mode = corpsWar(state, c) ? 'march' : 'home';
    let extra = 0;
    let retreat = null; // a stranded corps does not stand still: it walks to the nearest ground from which friendly land can be reached
    if (WILY(c) && c.mode !== 'march') dropWiles(c); if (c.raid) extra *= 0.12; // (a band lives off the land)
    if (c.mode === 'stranded') { retreat = retreatTile(world, state, c, fld); extra = retreat ? 0.05 * MARCH_TOLL : 0.12; }
    else if (fld.foreign[idx] > 3) extra = 0.04 * MARCH_TOLL;       // deep in foreign land: no supplies
    else if (fld.foreign[idx] > 0) extra = 0.006 * MARCH_TOLL;
    const tt = world.tiles[Math.floor(c.y)][Math.floor(c.x)], safe = tt === T.PLAIN || tt === T.BEACH || homes[idx] === 1; // open flat country, towns and villages: hardly anybody dies there
    rate = (safe ? extra * SAFE_TOLL : rate + extra) * GOD.toll;
    c.troops *= 1 - Math.min(0.5, rate); if (c.engines) thinEngines(state, c);
    if (c.mode === 'stranded') {
      const there = owner[idx];
      const cutOff = !retreat && there >= 0 && there !== c.nation && state.year - c.since >= 1; // no ground to fall back to, standing in enemy or third-party land: it gives up at once instead of standing and starving
      if (cutOff || c.troops < 15 || state.year - c.since >= (retreat ? 12 : 4) + (c.id % 3)) {
        if (c.peak >= 150) logEvent(state, there >= 0 && there !== c.nation
          ? `A stranded army of ${nations[c.nation].name} surrenders to ${nations[there].name}`
          : `A stranded army of ${nations[c.nation].name} starves in the wilderness`);
        if (there >= 0 && there !== c.nation && nations[there].tiles > 0) { // the soldiers that give up join the army of the nation they surrender to (half of them: the rest are lost to hunger and desertion)
          let near = null, nd = Infinity;
          for (const q of state.byNation.get(there) || []) { const d = Math.hypot(q.x - c.x, q.y - c.y); if (d < nd) { nd = d; near = q; } }
          if (near) near.army += c.troops * 0.5;
        }
        if (safe || (there >= 0 && there !== c.nation)) scatter(world, state, c); else addFade(state, c, c.x, c.y, 3200, true); c.dead = true;
      }
      if (retreat) { // walk toward it (bridges and rivers as for any march)
        if (!c.rt || c.rt[0] !== retreat[0] || c.rt[1] !== retreat[1]) { c.rt = retreat; c.route = null; }
        c.tx = retreat[0] + 0.5; c.ty = retreat[1] + 0.5; c.fx = c.tx - c.x; c.fy = c.ty - c.y;
        const [hx, hy] = headingTo(world, state, c, c.tx, c.ty, null);
        marchCorps(world, state, c, hx, hy);
      }
      continue;
    }
    if (c.troops < 8) { if (safe) scatter(world, state, c); else addFade(state, c, c.x, c.y, 2400, true); c.dead = true; continue; } // wiped out on the march (hunger, cold, desert): they fall where they are
    if (c.mode === 'transfer') { // troops moving between two cities of their own nation: they join the garrison of the city they reach
      const dest = c.dest;
      if (!dest || !state.cities.includes(dest) || owner[dest.y * size + dest.x] !== c.nation || c.tfld.dist[idx] < 0) c.mode = 'home';
      else {
        const city = walkHome(world, state, c, c.tfld, CORPS_SPEED * GOD.march * g.speed);
        if (city) { city.army += c.troops; c.home = city; addFade(state, c, ...intoTown(c, city), 2600, false, { city }); c.dead = true; }
        continue;
      }
    }
    if (c.sortie) { // a sortie hunts the nearest besieger and goes home when there is none (or the war is over)
      let tgt = null, bd = c.mode === 'home' ? 7 : 14; // (on its way home only a besieger close by draws it out again, else it would turn round every year)
      for (const k of state.corps) if (k.nation === c.enemy && !k.sortie && k.mode !== 'home') { const d = Math.hypot(k.x - c.x, k.y - c.y); if (d < bd) { bd = d; tgt = k; } }
      if (tgt && corpsWar(state, c)) { c.tx = tgt.x; c.ty = tgt.y; c.mode = 'march'; } else c.mode = 'home';
    } else if (c.mode !== 'home' && !corpsWar(state, c)) {
      // another war may still need it: retarget to a sector of its nation, else go home
      // (only a sector it can really reach over friendly land and not too far away: it never marches across a country to a coast)
      const sectors = sectorsOf.get(c.nation);
      let sec = null, bd = 80;
      for (const q of sectors || []) {
        const qi = Math.floor(q.y) * size + Math.floor(q.x), d = Math.hypot(q.x - c.x, q.y - c.y);
        if (d < bd && fld.dist[qi] >= 0 && fld.foreign[qi] <= 3) { bd = d; sec = q; }
      }
      if (sec) { c.enemy = sec.enemy; c.tx = sec.x; c.ty = sec.y; c.front = undefined; }
      else c.mode = 'home';
    }
    if (corpsWalled(state, { nation: c.nation, mode: c.mode }, Math.floor(c.x), Math.floor(c.y)) && !c.sortie) { // caught behind the walls of a castle that is an enemy's now: out through a gate first
      const [ox, oy] = openSpot(world, state, c.nation, c.x, c.y), [hx, hy] = headingTo(world, state, c, ox, oy, null);
      c.hroute = null; c.fx = ox - c.x; c.fy = oy - c.y; const wx = c.x, wy = c.y; marchCorps(world, state, c, hx, hy); // (a way home found from in here leads back through the castle)
      if (Math.hypot(c.x - wx, c.y - wy) > 0.02) c.caught = 0;
      else if ((c.caught = (c.caught || 0) + 1) >= 3) { // no way out: it lays down its arms
        const there = owner[Math.floor(c.y) * size + Math.floor(c.x)];
        if (there >= 0 && there !== c.nation && c.troops >= 150) logEvent(state, `A stranded army of ${nations[c.nation].name} surrenders to ${nations[there].name}`);
        scatter(world, state, c); c.dead = true;
      }
      continue;
    }
    if (c.mode === 'home') {
      const wx = c.x, wy = c.y, city = walkHome(world, state, c, lodgeField(world, state, c, fld, idx), CORPS_SPEED * GOD.march * g.speed);
      if (city || Math.hypot(c.x - wx, c.y - wy) > 0.02) c.idle = 0; else if ((c.idle = (c.idle || 0) + 1) > 3 && c.lodge >= 0) { c.lodge--; c.idle = 0; c.hroute = null; c.noRoute = undefined; } // no way through to that town: a smaller one will do
      if (city) { city.army += c.troops; c.home = city; addFade(state, c, ...intoTown(c, city), 2600, false, { city }); c.dead = true; }
      continue;
    }
    c.lodge = undefined; if (WILY(c)) { stepWile(world, state, c, fld); if (c.mode === 'home') continue; }
    if (Math.hypot(c.tx - c.x, c.ty - c.y) >= 0.8) { c.fx = c.tx - c.x; c.fy = c.ty - c.y; }
    else if (c.nx !== undefined) { c.fx = c.nx * 5; c.fy = c.ny * 5; } // at its post: face the enemy
    const mx = c.x, my = c.y;
    const [hx, hy] = headingTo(world, state, c, c.tx, c.ty, null);
    marchCorps(world, state, c, hx, hy);
    // a corps that cannot get any closer (water, walls, no way) gives up after 3 years and walks home instead of standing at the shore
    if (c.waits === state.year) c.stuck = 0; // (laying its bridge)
    else if (Math.hypot(c.x - mx, c.y - my) < 0.05 && Math.hypot(c.tx - c.x, c.ty - c.y) > 2.5) { c.route = null; if (++c.stuck >= 3) { if (WILY(c) && !c.raid) dropWiles(c); else { dropWiles(c); c.mode = 'home'; } c.stuck = 0; } } else c.stuck = 0;
  }

  // 4. Enemy corps that meet start a battle; the winner is fixed now and the damage builds up until the end
  for (const f of state.fights) {
    const { a, b } = f;
    if (a.dead || b.dead || !corpsWar(state, a)) { a.fight = null; b.fight = null; f.over = true; continue; }
    const p = Math.min(1, (state.year - f.start) / f.dur);
    a.troops = f.a0 + (f.aEnd - f.a0) * p; b.troops = f.b0 + (f.bEnd - f.b0) * p;
    if (p < 1) continue;
    const w = f.winner, l = f.loser;
    w.fight = null; l.fight = null; f.over = true; w.pounce = null;
    if (f.raid) { if (w.raid) slipAway(world, state, w, fieldOf(w.nation)); pushEffect(state, f.x, f.y, 'fallen'); continue; } // the band is gone again, the army stays
    dropWiles(l);
    if (f.left > 0) { l.mode = 'home'; l.hroute = null; l.front = undefined; leaveEngines(state, l); } else { l.dead = true; addFade(state, l, l.x, l.y, 3000, true); }
    w.troops = Math.max(1, w.troops);
    if (f.a0 + f.b0 >= 200) logEvent(state, `Battle near ${nearestCityName(state, f.x, f.y)}: ${nations[w.nation].name} defeats ${nations[l.nation].name} (${Math.round(f.a0 + f.b0 - w.troops - (f.left || 0))} soldiers fall)${tacticNote(w === f.a ? f.ta : f.tb)}`);
    pushEffect(state, f.x, f.y, 'fallen'); pushEffect(state, f.x, f.y, 'boom');
    scorch(world, state, (Math.floor(f.y) * size + Math.floor(f.x)), 2, 120, 0.15);
    pressLine(world, state, f, edges);
  }
  state.fights = state.fights.filter(f => !f.over);
  state.corps = state.corps.filter(c => !c.dead);
  const live = state.corps, pairs = [];
  for (let i = 0; i < live.length; i++) {
    const a = live[i];
    if (a.fight || a.dead || a.mode === 'home' || a.mode === 'transfer') continue; const lurksA = HIDDEN(a);
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j];
      if (b.fight || b.dead || b.mode === 'home' || b.mode === 'transfer' || a.nation === b.nation || !state.wars.has(pairKey(a.nation, b.nation))) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > CORPS_MEET || (lurksA && HIDDEN(b)) || wallBetween(state, a.x, a.y, b.x, b.y)) continue;
      // who knows of whom (wiles.js)? An army in hiding does not begin anything, one that bursts out strikes when it is close, a band only as it means to
      const aSees = d <= noticeRange(world, state, b, a), bSees = d <= noticeRange(world, state, a, b), eager = (c, o, sees) => (c.pounce ? c.pounce.to === o ? d <= 3.4 : false : c.raid ? c.raid.phase === 'strike' && c.raid.to === o && d <= FIGHT_GAP + 0.3 : c.flee || HIDDEN(c) ? false : sees && (o.raid ? d <= 2.2 && rnd() < 0.25 : c.wait ? d <= 4 : true));
      if (!eager(a, b, aSees) && !eager(b, a, bSees)) continue;
      if (((a.wait && a.wait.since != null && !lurksA) || (b.wait && b.wait.since != null && !HIDDEN(b))) && d > 4 && !a.pounce && !b.pounce) { const out = a.wait ? b : a, dug = a.wait ? a : b; if (out.troops < dug.troops * 0.9 || rnd() > 0.08) continue; } // nobody likes to storm field works
      pairs.push([d, a, b, aSees, bSees]);
    }
  }
  pairs.sort((p, q) => p[0] - q[0]); // every corps that meets an enemy corps fights the nearest free one
  for (const [, a, b, aSees, bSees] of pairs) {
    if (a.fight || b.fight) continue; const band = a.raid && a.raid.phase === 'strike' ? a : b.raid && b.raid.phase === 'strike' ? b : null;
    if (band) { const o = band === a ? b : a, f = strikeRaid(world, state, band, o); a.fight = b.fight = f; band.fx = o.x - band.x; band.fy = o.y - band.y; o.fx = -band.fx; o.fy = -band.fy; state.fights.push(f); pushEffect(state, o.x, o.y, 'volley', { shot: 'arrows', from: [band.x, band.y], sound: 'warcry' }); pushEffect(state, o.x, o.y, 'alert', { sound: '' }); continue; }
    const home = (c) => owner[Math.floor(c.y) * size + Math.floor(c.x)] === c.nation ? ((nations[c.nation].plan || {}).kind === 'hold' ? 1.25 : 1.15) : 1; // a bit stronger on its own land, more so when it has prepared to hold it
    const trick = (c, sees, seen) => (c.pounce || (sees && !seen) ? 'ambush' : c.wait && c.wait.kind === 'camp' && c.wait.since != null ? 'works' : null), tc = landTactics(world, state, a, b, trick(a, aSees, bSees), trick(b, bSees, aSees));
    const sudden = (c, o, sees, seen) => (c.pounce ? 1.45 : sees && !seen ? 1.2 : 1), sa = Math.pow(a.troops * home(a) * tc.ma * sudden(a, b, aSees, bSees), 1.5), sb = Math.pow(b.troops * home(b) * tc.mb * sudden(b, a, bSees, aSees), 1.5), aWins = rnd() < sa / (sa + sb);
    const W = aWins ? a : b, L = aWins ? b : a, wt = aWins ? tc.ta : tc.tb, wEnd = Math.max(W.troops * 0.2, W.troops - L.troops * (wt === 'ambush' || wt === 'night' ? 0.5 : 0.7)); // (a surprise costs the winner less)
    // the beaten army is destroyed, or a part of it gets away and walks home; there is no way out of a ring
    const lEnd = L.troops >= 80 && wt !== 'encircle' && wt !== 'flank' && !L.sortie && rnd() < 0.45 ? L.troops * (0.2 + rnd() * 0.15) : 0;
    const f = { a, b, start: state.year, dur: Math.max(2, Math.round((FIGHT_YEARS + Math.floor(rnd() * FIGHT_YEARS + Math.min(8, (a.troops + b.troops) / 900))) * GOD.battle)), winner: W, loser: L, a0: a.troops, b0: b.troops, aEnd: aWins ? wEnd : lEnd, bEnd: aWins ? lEnd : wEnd, ta: tc.ta, tb: tc.tb, left: lEnd, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    a.fight = f; b.fight = f; a.fx = b.x - a.x; a.fy = b.y - a.y; b.fx = -a.fx; b.fy = -a.fy;
    state.fights.push(f); a.route = b.route = null; for (const [c, o] of [[a, b], [b, a]]) if (c.pounce) { // out of the woods or from behind the mountain, upon an army that did not know
      pushEffect(state, o.x, o.y, 'alert', { sound: 'warcry' }); pushEffect(state, o.x, o.y, 'volley', { shot: c.pounce.from === 'hill' ? 'rocks' : 'arrows', from: [c.x, c.y], sound: 'horn' });
      if (a.troops + b.troops >= 150) logEvent(state, `Ambush near ${nearestCityName(state, f.x, f.y)}: ${nations[c.nation].name} falls on an army of ${nations[o.nation].name} ${c.pounce.from === 'hill' ? 'from behind the mountains' : 'out of the woods'}`); c.pounce = null;
    }
    dropWiles(a); dropWiles(b);
    pushEffect(state, f.x, f.y, 'boom');
  }
  // two friendly corps with the same goal that stand together become one
  for (let i = 0; i < live.length; i++) {
    const a = live[i];
    if (a.dead || a.fight) continue;
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j];
      if (b.dead || b.fight || a.sortie || b.sortie || WILY(a) || WILY(b) || a.mode === 'transfer' || a.nation !== b.nation || a.mode !== b.mode || a.enemy !== b.enemy || Math.hypot(a.x - b.x, a.y - b.y) > 2) continue;
      if (Math.hypot(a.tx - b.tx, a.ty - b.ty) > SECTOR) continue;
      const [k, l] = b.troops > a.troops ? [b, a] : [a, b]; // the bigger one stays where it is, the smaller one joins it (nobody jumps)
      addFade(state, l, k.x, k.y, 1400, false, { into: k }); k.troops += l.troops; l.dead = true;
      if (l.engines) { k.engines = k.engines || { ram: 0, cat: 0, bal: 0 }; for (const t of ENGINE_KINDS) k.engines[t] += l.engines[t] || 0; }
      if (k.engines) { k.crew = k.troops; k.train = 0; }
      if (l === a) break;
    }
  }
  state.corps = state.corps.filter(c => !c.dead);
  state.armies = state.corps; // the renderer draws the corps themselves
  if (state.leavings && state.leavings.length) state.leavings = state.leavings.filter(l => state.year - l.year < LEAVING_YEARS).slice(-60);
  for (const b of state.landings) { const l = state.byNation.get(b.nation), k = l ? l.indexOf(b) : -1; if (k >= 0) l.splice(k, 1); }
}

function nearestCityName(state, x, y) {
  let best = null, bd = Infinity;
  for (const c of state.cities) { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = c; } }
  return best ? best.name : 'the border';
}

// Border fighting: land changes hands only where a corps stands and no battle is going on. Cities defend with their garrison.
function fightFront(world, state, a, b, list) {
  const { owner, size } = state, rnd = Math.random;
  const held = (t) => (state.holdUntil.get(t) || 0) > state.year; // freshly landed troops cannot be thrown back at once
  for (const [ia, ib] of list) {
    if (rnd() > 0.1) continue;
    const fx = ia % size, fy = (ia / size) | 0, gx = ib % size, gy = (ib / size) | 0;
    if (state.fights.some(f => Math.hypot(f.x - fx, f.y - fy) < 9)) continue; // the battle there decides first
    if (castleShields(state, ia) || castleShields(state, ib)) continue; // walls protect the land inside them
    const ca = corpsNear(state, a, fx, fy, 7, true), cb = corpsNear(state, b, gx, gy, 7, true); // (who hides lets the enemy come)
    if (ca < CORPS_MIN && cb < CORPS_MIN) continue; // nobody is pushing here
    const pa = ca + garrisonNear(state, a, fx, fy, 6), pb = cb + garrisonNear(state, b, gx, gy, 6);
    if (rnd() < pa / (pa + pb)) {
      if (ca < CORPS_MIN || held(ib)) continue;
      owner[ib] = a; warFlash(world, state, ib); frontLoss(state, a, b, fx, fy, gx, gy);
    } else {
      if (cb < CORPS_MIN || held(ia)) continue;
      owner[ia] = b; warFlash(world, state, ia); frontLoss(state, b, a, gx, gy, fx, fy);
    }
  }
}

// Taking land costs the attackers a little and wears down the nearest garrison of the defenders
function frontLoss(state, att, def, ax, ay, dx, dy) {
  for (const c of state.corps) if (c.nation === att && c.mode !== 'home' && Math.hypot(c.x - ax, c.y - ay) <= 7) c.troops *= 0.995;
  let best = null, bd = 8;
  for (const c of state.byNation.get(def) || []) { const d = Math.hypot(c.x - dx, c.y - dy); if (d < bd) { bd = d; best = c; } }
  if (best) best.army *= 0.99;
}
