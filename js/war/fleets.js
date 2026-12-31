// ---- fleets ----
// War ships that sail and fight together, as the corps do on land (simulation, no DOM; called from stepShips in ships.js).
//  gathering  free war ships of a nation meet off the coast and sail on in a formation (`fleetMarch` in tactics.js), in peace as well
//  battle     when fleets meet, everybody near by takes part: both sides form up by their tactic (FLEET_TACTICS, `seaShape`), ship after ship goes down, the beaten rest flees
//  ambush     a fleet hides behind an island or a headland (`F.wile` kind 'ambush') and falls on whoever comes close
//  lure       a few quick ships show themselves to an enemy fleet and run; whoever follows them sails past the hidden main body (kind 'lure')
// Nobody notices a hidden fleet before he is within `SEA_SPOT` tiles of it: `F.hid`, asked for by whoever looks for a target.
// state.fleets (missing in old saves: fleetsOf): { id, nation, ref (the nation itself), ships [flag ship first], born, until, phase 'muster' | 'sail', goal {x, y, till},
// hx, hy (heading), wile {kind, x, y, foe (nation), to (fleet), since, until, phase, bait [ships]}, pounce {to, until}, chase {ship, until}, hid }. A ship knows its fleet (`s.fleet`).
// A battle of fleets lies in state.battles like the duel of two ships, with `fleet: true`: { A, B (ships), na, nb, a, b (first ships), ta, tb, win (1 = A), ux, uy (from A to B), cx, cy, start, dur, sunk [{ship, at, take, done}] }
const FLEET_SHIPS = 6, FLEET_SHARE = 0.8, SEA_SPOT = 3.2, SEA_SIGHT = 5.6, FLEET_PACE = 0.48;
const HULL_WORTH = { galleon: 1.5, longship: 1.1, sloop: 0.8 };
const fleetsOf = (state) => state.fleets || (state.fleets = []);
const shipWorth = (s) => (HULL_WORTH[s.type] || 0.8) * (0.7 + 0.3 * Math.min(1, (s.troops || 0) / (TROOPS[s.type] || 100))) * (s.invasion || s.mission || s.transfer ? 0.6 : 1);
const seaPower = (list) => list.reduce((n, s) => n + shipWorth(s), 0);
const seaApart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const freeShip = (state, s) => s.kind === 'war' && !s.river && !s.dead && !s.battle && !s.fleet && !s.retiring && !s.adrift && !s.layup && !s.refuge && !s.mission && !s.invasion && !s.transfer && !s.station && !s.escortOf && !!s.home && !!s.city && !(s.fit > state.year) && (!s.path || cruising(s) || homeward(s)) && state.year - (s.born ?? state.year) < shipLife(s) - 45;
const openSea = (world, x, y) => x > 1 && y > 1 && x < world.size - 2 && y < world.size - 2 && isWater(world, x, y) && DIRS8.every(([a, b]) => isWater(world, x + a, y + b));
const roomySea = (world, x, y) => x > 1 && y > 1 && x < world.size - 2 && y < world.size - 2 && isWater(world, x, y) && DIRS8.reduce((n, [a, b]) => n + (isWater(world, x + a, y + b) ? 1 : 0), 0) > 4;
const seaBody = (world, s) => world.waterComp[s.y * world.size + s.x];

function leaveFleet(world, s, home = true) { s.fleet = null; s.way = null; s.post = null; s.lies = 0; if (home && !s.dead && !s.path && !s.battle && s.home) { homeTrip(world, s); s.dead = false; } }
function endFleet(world, F) { for (const s of F.ships) if (s.fleet === F) leaveFleet(world, s); F.ships = []; F.over = true; }

// One ship on its way to a place: straight where there is only water, else along a real course (kept in s.way). Never more than one tile a year
function fleetShipTo(world, state, s, x, y, occ, pace) {
  const N = world.size; x = Math.round(x); y = Math.round(y); if (s.x === x && s.y === y) return true; s.acc = (s.acc || 0) + pace; if (s.acc < 1) return false; s.acc = Math.min(1.5, s.acc) - 1;
  let to = null; if (waterBetween(world, s, { x, y })) { s.way = null; to = stepToward(world, s, x, y, occ); }
  else {
    const W = s.way; if (!W || Math.hypot(W.x - x, W.y - y) > 4 || W.i >= W.path.length - 1) { if ((state.year + s.id) % 3) return false; const path = isWater(world, x, y) ? seaPath(world, { x: s.x, y: s.y }, { x, y }) : null; s.way = path && path.length > 1 && path.length < 420 ? { path, i: 0, x, y } : null; }
    if (s.way) { const j = s.way.path[s.way.i + 1], q = { x: j % N, y: (j / N) | 0 }; if (Math.max(Math.abs(q.x - s.x), Math.abs(q.y - s.y)) > 1) s.way = null; else if (!occ.has(j)) { to = q; s.way.i++; } }
  }
  if (!to) { // somebody lies in the way: past him, if that does not lead away
    let bd = Math.hypot(x - s.x, y - s.y) + 0.6; for (const [dx, dy] of DIRS8) { const nx = s.x + dx, ny = s.y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N || !isWater(world, nx, ny) || occ.has(ny * N + nx) || (dx && dy && (!isWater(world, nx, s.y) || !isWater(world, s.x, ny)))) continue; const d = Math.hypot(x - nx, y - ny); if (d < bd) { bd = d; to = { x: nx, y: ny }; } } if (!to) return false; s.way = null;
  }
  if (to.x !== s.x && to.y !== s.y) s.acc -= 0.41421; occ.delete(s.y * N + s.x); s.x = to.x; s.y = to.y; occ.set(s.y * N + s.x, s); return false;
}

// ---- gathering ----
function musterFleet(world, state, n, ports) {
  const war = atWar(state, n.id), rnd = Math.random; if (n.tiles === 0 || state.year - (n.fleetYear ?? -99) < (war ? 5 : 30)) return; n.fleetYear = state.year + Math.floor(rnd() * 4);
  const all = state.ships.filter(s => s.nation === n.id && s.kind === 'war' && !s.dead), taken = all.filter(s => s.fleet).length, free = all.filter(s => freeShip(state, s)), most = Math.min(war ? FLEET_SHIPS : 5, Math.floor(all.length * (war ? FLEET_SHARE : 0.55)) - taken); if (most < 2 || free.length < 2) return;
  let best = null; for (const s of free) { const L = free.filter(o => seaBody(world, o) === seaBody(world, s) && seaApart(o, s) < (war ? 60 : 40)).sort((a, b) => seaApart(a, s) - seaApart(b, s)).slice(0, most); if (L.length >= 2 && (!best || L.length > best.length)) best = L; } if (!best || (war && best.length < 3 && all.length >= 7)) return;
  best.sort((a, b) => shipWorth(b) - shipWorth(a)); const f = best[0], docks = state.cities.filter(c => c.dock).map(c => c.dock); let at = null, bv = 1e9;
  for (let k = 0; k < 40; k++) { const a = rnd() * 6.283, r = 3 + rnd() * 14, x = Math.round(f.x + Math.cos(a) * r), y = Math.round(f.y + Math.sin(a) * r); if (!openSea(world, x, y) || seaBody(world, { x, y }) !== seaBody(world, f) || docks.some(d => Math.hypot(d.x - x, d.y - y) < 9)) continue; const v = best.reduce((m, s) => m + Math.hypot(s.x - x, s.y - y), 0); if (v < bv) { bv = v; at = { x, y }; } } if (!at) return;
  state.fleetId = (state.fleetId || 0) + 1; const F = { id: state.fleetId, nation: n.id, ref: n, ships: best, born: state.year, until: state.year + 170 + Math.floor(rnd() * 60), phase: 'muster', goal: { x: at.x, y: at.y, till: 0 }, hx: 1, hy: 0, wileYear: state.year - 20 };
  for (const s of best) { s.fleet = F; s.path = null; s.post = null; s.hunt = null; s.lies = 0; s.out = undefined; s.way = null; } fleetsOf(state).push(F);
  if (war && best.length >= 3) logEvent(state, `${n.name} gathers a fleet of ${best.length} war ships near ${nearestCityName(state, at.x, at.y)}`);
}

// ---- where a fleet goes ----
// The enemies on the same sea: whole fleets (hidden ones only when one stumbles over them) and single ships
function seaFoes(world, state, F, r) {
  const f = F.ships[0], out = [], body = seaBody(world, f), foe = (id) => id !== F.nation && state.wars.has(pairKey(F.nation, id));
  for (const G of fleetsOf(state)) { if (G.over || !G.ships.length || !foe(G.nation)) continue; const g = G.ships[0], d = seaApart(f, g); if (d < r && seaBody(world, g) === body && (!G.hid || d <= SEA_SPOT)) out.push({ x: g.x, y: g.y, d, fleet: G, ship: g, power: seaPower(G.ships) }); }
  for (const s of state.ships) if (s.kind === 'war' && !s.fleet && !s.dead && !s.river && foe(s.nation)) { const d = seaApart(f, s); if (d < r && seaBody(world, s) === body) out.push({ x: s.x, y: s.y, d, fleet: null, ship: s, power: shipWorth(s) }); }
  return out.sort((a, b) => a.d - b.d);
}
// A place to hide near (px, py): water from which one is not seen there, because land lies between. Not too far for the fleet itself
function seaLair(world, state, F, px, py, least, most) {
  const f = F.ships[0], body = seaBody(world, f), D = Math.hypot(px - f.x, py - f.y); let best = null, bv = 1e9;
  for (let k = 0; k < 170; k++) { const a = Math.random() * 6.283, t = 0.25 + Math.random() * 0.75, w = Math.random() * 18, x = Math.round(f.x + (px - f.x) * t + Math.cos(a) * w), y = Math.round(f.y + (py - f.y) * t + Math.sin(a) * w), r = Math.hypot(px - x, py - y); if (r < least || r > most || r > D + 12 || !roomySea(world, x, y) || seaBody(world, { x, y }) !== body || waterBetween(world, { x, y }, { x: px, y: py })) continue; const v = Math.hypot(f.x - x, f.y - y) + r * 0.3 + Math.random() * 6; if (v < bv) { bv = v; best = { x, y }; } }
  if (!best) return null; const r0 = Math.hypot(best.x - px, best.y - py), w = seaPath(world, best, { x: px, y: py }); return w && w.length < r0 * 2.5 + 34 ? best : null; // (only when it is not half round the world from there)
}
function planSeaWile(world, state, F, foes, plan) {
  const year = state.year, rnd = Math.random, mine = seaPower(F.ships); if (F.wile || F.pounce || F.chase || F.ships.length < 2 || year - (F.wileYear ?? -99) < 14 || F.until - year < 40 ) return;
  const g = foes.find(o => o.d > 7 && o.d < 48 && o.power < mine * 2.4 && (o.fleet ? !o.fleet.wile && !o.fleet.fight : o.ship && !o.ship.battle)); if (!g) return; F.wileYear = year;
  if (g.fleet && F.ships.length >= 3 && rnd() < 0.7) { const q = seaLair(world, state, F, g.x, g.y, 8, 30); if (q) { F.wile = { kind: 'lure', x: q.x, y: q.y, foe: g.fleet.nation, to: g.fleet, since: null, until: year + 190, phase: 'set', bait: null }; F.goal = null; return; } }
  const q = seaLair(world, state, F, g.x, g.y, 5, 24); if (q) { F.wile = { kind: 'ambush', x: q.x, y: q.y, foe: g.ship.nation, to: g.fleet, since: null, until: year + 150, phase: 'set', bait: null }; F.goal = null; }
}
const nationName = (state, id) => state.nations[id].name;
const seaBusy = (F) => F.ships.some(s => s.battle);
function stepSeaWile(world, state, F, foes, occ) { // returns true as long as the fleet follows its plan
  const W = F.wile, f = F.ships[0], year = state.year, rnd = Math.random; if (!state.wars.has(pairKey(F.nation, W.foe)) || year > W.until) { F.wile = null; return false; }
  const place = () => nearestCityName(state, W.x, W.y);
  if (W.since === null) { if (!foes.some(o => Math.hypot(o.x - W.x, o.y - W.y) < 34)) { F.wile = null; F.wileYear = year - 12; return false; } F.goal = { x: W.x, y: W.y, till: 0 }; if (seaApart(f, W) <= 1.5 && F.ships.every(s => seaApart(s, f) < 7)) { W.since = year; W.until = Math.max(W.until, year + 60); logEvent(state, `${nationName(state, F.nation)} hides a fleet of ${F.ships.length} ships behind the coast near ${place()}`); } return true; }
  F.goal = { x: W.x, y: W.y, till: 0 };
  if (W.kind === 'lure') {
    const G = W.to; if (!G || G.over || !G.ships.length || G.nation !== W.foe) { W.kind = 'ambush'; W.bait = null; return true; } const g = G.ships[0];
    if (W.phase === 'set') { const quick = F.ships.slice(1).sort((a, b) => (HULL_WORTH[a.type] || 1) - (HULL_WORTH[b.type] || 1)); W.bait = quick.slice(0, F.ships.length >= 5 ? 2 : 1); W.phase = 'bait'; }
    const B = W.bait.filter(s => s.fleet === F && !s.dead); if (!B.length) { W.kind = 'ambush'; W.bait = null; return true; } const b = B[0], d = seaApart(b, g);
    if (W.phase === 'bait') {
      if (seaApart(g, W) > 45) { W.kind = 'ambush'; W.bait = null; return true; }
      if (d <= 9 && waterBetween(world, b, g)) {
        if (seaBusy(G)) return true; if (rnd() < (seaPower(G.ships) > seaPower(F.ships) * 0.6 ? 0.85 : 0.6)) { W.phase = 'run'; W.until = Math.max(W.until, year + 80); G.chase = { ship: b, until: year + 80 }; G.wile = null; G.pounce = null; logEvent(state, `A fleet of ${nationName(state, G.nation)} gives chase to a few ships of ${nationName(state, F.nation)} near ${nearestCityName(state, b.x, b.y)}`); }
        else { W.kind = 'ambush'; W.bait = null; logEvent(state, `A fleet of ${nationName(state, G.nation)} does not take the bait of ${nationName(state, F.nation)}`); }
      } return true;
    }
    if (!G.chase || G.chase.ship !== b) { W.kind = 'ambush'; W.bait = null; } return true; // (they have turned back: the main body goes on waiting)
  }
  const g = foes.find(o => o.d < 26 && o.power < seaPower(F.ships) * 1.7); if (g && year - W.since > 5 && rnd() < (g.ship.battle ? 0.4 : g.d < 14 ? 0.25 : 0.12)) { F.pounce = { to: g.ship, until: year + 50 }; F.wile = null; return false; } return true;
}
// Off a harbor: open water 6-9 tiles from its dock
function offHarbor(world, state, F, id, far = 6) {
  const f = F.ships[0], L = state.cities.filter(c => c.dock && state.owner[c.y * world.size + c.x] === id && seaBody(world, c.dock) === seaBody(world, f) && seaApart(c.dock, f) < 110).sort((a, b) => seaApart(a.dock, f) - seaApart(b.dock, f)); if (!L.length) return null; const c = L[Math.floor(Math.random() * Math.min(3, L.length))];
  for (let k = 0; k < 40; k++) { const a = Math.random() * 6.283, r = far + Math.random() * 4, x = Math.round(c.dock.x + Math.cos(a) * r), y = Math.round(c.dock.y + Math.sin(a) * r); if (openSea(world, x, y) && seaBody(world, { x, y }) === seaBody(world, f)) return { x, y }; } return null;
}
function fleetGoal(world, state, F, occ) {
  const f = F.ships[0], year = state.year, n = state.nations[F.nation], plan = (n.seaPlan || {}).kind, mine = seaPower(F.ships), war = atWar(state, F.nation), foes = war ? seaFoes(world, state, F, 150) : [];
  if (F.chase) { const s = F.chase.ship; if (s.dead || !s.fleet || year > F.chase.until || !state.wars.has(pairKey(F.nation, s.nation)) || seaApart(f, s) > 22) F.chase = null; else { F.goal = { x: s.x, y: s.y, till: 0 }; return; } }
  if (F.pounce) { const s = F.pounce.to; if (s.dead || year > F.pounce.until || !state.wars.has(pairKey(F.nation, s.nation))) F.pounce = null; else { F.goal = { x: s.x, y: s.y, till: 0 }; return; } }
  if (F.wile && stepSeaWile(world, state, F, foes, occ)) return;
  if (war) planSeaWile(world, state, F, foes, plan); if (F.wile) return;
  const threat = foes.find(o => o.d < 13 && o.power > mine * 2.1); if (threat && plan !== 'hunt') { const q = offHarbor(world, state, F, F.nation, 5); if (q) { F.goal = { ...q, till: year + 20 }; return; } }
  let best = null, bv = 1e9; for (const o of foes) { if (o.power > mine * (o.fleet ? 2.1 : 1.7) || (o.ship.battle && !o.fleet)) continue; const v = o.d * (o.fleet ? 0.35 : 1.5) * (plan === 'guard' && o.d > 24 ? 9 : 1); if (v < bv) { bv = v; best = o; } }
  if (plan === 'raid') for (const s of state.ships) if (s.kind === 'trade' && !s.river && !s.dead && !s.battle && state.wars.has(pairKey(F.nation, s.nation)) && seaBody(world, s) === seaBody(world, f)) { const v = seaApart(s, f) * 0.6; if (v < bv && v < 24) { bv = v; best = s; } }
  if (best && bv < 150) { F.goal = { x: best.x, y: best.y, till: 0 }; return; }
  if (F.goal && F.goal.till && year < F.goal.till) return;
  if (F.goal && !F.goal.till && F.goal.lie && seaApart(f, F.goal) > 2 && year - F.goal.lie < 90) return; // still on its way there
  if (F.goal && F.goal.lie && seaApart(f, F.goal) <= 2 && !F.goal.till) { F.goal.till = year + 8 + Math.floor(Math.random() * 14); return; }
  let q = null; if (war && plan !== 'guard') { const ids = state.nations.filter(o => o.tiles > 0 && o.id !== F.nation && state.wars.has(pairKey(F.nation, o.id))); if (ids.length) q = offHarbor(world, state, F, ids[Math.floor(Math.random() * ids.length)].id, 7); }
  if (!q) { const home = f.home; for (let k = 0; k < 30 && !q; k++) { const a = Math.random() * 6.283, r = 12 + Math.random() * (war ? 26 : 46), x = Math.round(home.x + Math.cos(a) * r), y = Math.round(home.y + Math.sin(a) * r); if (openSea(world, x, y) && seaBody(world, { x, y }) === seaBody(world, f)) q = { x, y }; } }
  if (q) F.goal = { x: q.x, y: q.y, till: 0, lie: year };
}

// The yearly step of all fleets: who still belongs to them, where they go, and who is met
function stepFleets(world, state, ports, occ) {
  const L = fleetsOf(state), year = state.year; for (const F of L) if (F.until - year < 40 && year - F.born < 330 && F.ships.length > 2 && atWar(state, F.nation)) F.until = year + 60; // nobody goes home in the middle of a war
  for (const F of L) {
    F.ships = F.ships.filter(s => { const ok = s.fleet === F && !s.dead && s.nation === F.nation && (!s.path || s.battle) && !s.retiring && !s.adrift && !s.mission && !s.invasion && !s.transfer && !s.station && state.ships.includes(s); if (!ok && s.fleet === F) { s.fleet = null; s.way = null; } return ok; });
    if (state.nations[F.nation] !== F.ref || F.ships.length < 2 || (year > F.until && !seaBusy(F))) { if (!seaBusy(F) || F.ships.length < 2) { endFleet(world, F); continue; } }
  }
  state.fleets = L.filter(F => !F.over); for (const n of state.nations) if ((year + n.id) % 3 === 0) musterFleet(world, state, n, ports);
  for (const F of state.fleets) {
    F.hid = F.wile && F.wile.since !== null ? 1 : 0; if (seaBusy(F)) continue; const f = F.ships[0];
    if (F.phase === 'muster') { if (F.ships.every(s => seaApart(s, F.goal) < 7) || year - F.born > 34) { F.phase = 'sail'; F.goal = null; for (const s of F.ships.slice(1)) if (seaApart(s, f) > 14) leaveFleet(world, s); F.ships = F.ships.filter(s => s.fleet === F); } }
    if (F.phase === 'sail' && F.ships.length > 1 && ((year + F.id) % 4 === 0 || !F.goal || F.chase || F.pounce)) fleetGoal(world, state, F, occ);
    const bait = F.wile && F.wile.kind === 'lure' && F.wile.bait || [], G = F.goal, late = F.ships.filter(s => s !== f && !bait.includes(s) && seaApart(s, f) > 9).length, fast = F.chase || F.pounce, x0 = f.x, y0 = f.y;
    if (G && seaApart(f, G) > 1) fleetShipTo(world, state, f, G.x, G.y, occ, F.phase === 'muster' ? 0.5 : late > 1 || late && F.ships.length < 4 ? 0.3 : fast ? 0.5 : FLEET_PACE);
    if (f.x !== x0 || f.y !== y0) { F.hx = F.hx * 0.7 + (f.x - x0) * 0.3; F.hy = F.hy * 0.7 + (f.y - y0) * 0.3; const l = Math.hypot(F.hx, F.hy) || 1; F.hx /= l; F.hy /= l; }
    F.ships.forEach((s, k) => {
      if (!k) return; if (bait.includes(s)) { const W = F.wile, g = W.to.ships[0]; if (W.phase === 'bait' && g) { if (seaApart(s, g) > 7) fleetShipTo(world, state, s, g.x, g.y, occ, 0.5); } else if (W.phase === 'run') fleetShipTo(world, state, s, W.x, W.y, occ, 0.5); return; }
      const q = fleetSlot(F, k), lost = seaApart(s, f) > 9; let x = Math.round(f.x + q[0]), y = Math.round(f.y + q[1]); if (F.phase === 'muster' || lost || x < 0 || y < 0 || x >= world.size || y >= world.size || !isWater(world, x, y) || !waterBetween(world, f, { x, y })) { x = f.x; y = f.y; if (seaApart(s, f) < 2.5) return; } if (Math.hypot(x - s.x, y - s.y) > 1) fleetShipTo(world, state, s, x, y, occ, 0.66);
    });
  }
  for (const s of state.ships) if ((year + s.id) % 5 === 0 && s.kind === 'war' && !s.fleet && atWar(state, s.nation) && freeShip(state, s)) { const F = state.fleets.find(F => F.nation === s.nation && !F.over && !F.hid && !seaBusy(F) && F.ships.length < FLEET_SHIPS && seaApart(F.ships[0], s) < 18 && seaBody(world, F.ships[0]) === seaBody(world, s)); if (F) { s.fleet = F; s.path = null; s.post = null; s.hunt = null; s.lies = 0; s.way = null; F.ships.push(s); } } // who is near by joins them
  for (const F of state.fleets) for (const G of state.fleets) if (F !== G && !F.over && !G.over && F.nation === G.nation && F.id < G.id && F.phase === 'sail' && !F.wile && !G.wile && !seaBusy(F) && !seaBusy(G) && F.ships.length + G.ships.length <= FLEET_SHIPS + 2 && atWar(state, F.nation) && seaApart(F.ships[0], G.ships[0]) < 9 && seaBody(world, F.ships[0]) === seaBody(world, G.ships[0])) { for (const s of G.ships) { s.fleet = F; F.ships.push(s); } F.until = Math.max(F.until, G.until); G.ships = []; G.over = true; } // two fleets of one nation become one
  for (const F of state.fleets) if (!F.over && !seaBusy(F)) meetFoes(world, state, F);
  state.fleets = state.fleets.filter(F => !F.over);
}
// Where ship k of a fleet has its place, tiles from the flag ship (never far: the drawn hulls stand much more exactly, see `fleetPlaces` in render.js)
function fleetSlot(F, k) { let q = 0; for (let j = 0; j < k; j++) q += 1 + escortsOf(F.ships[j]); const n = F.ships.reduce((m, s) => m + 1 + escortsOf(s), 0), [p, o] = marchShip(fleetMarch(F), q, n), k0 = Math.min(1, 5.5 / (Math.hypot(p, o) || 1)), a = p * k0, b = o * k0; return [-F.hx * b - F.hy * a, -F.hy * b + F.hx * a]; }

function meetFoes(world, state, F) {
  const W = F.wile, lies = W && W.since !== null; for (const s of F.ships) { // the flag ship speaks for all, the bait for itself
    const flag = s === F.ships[0]; if (!flag && !(W && W.bait && W.bait.includes(s))) continue; const r = flag ? (lies ? SEA_SIGHT + 1.2 : SEA_SIGHT) : 3;
    for (const o of state.ships) {
      if (o.kind !== 'war' || o.dead || o.battle || o.river || o.nation === F.nation || !state.wars.has(pairKey(F.nation, o.nation))) continue; const d = seaApart(s, o); if (d > r || (o.fleet && o.fleet.hid && d > SEA_SPOT) || !waterBetween(world, s, o)) continue;
      const trap = lies && W.kind === 'lure' && W.phase === 'run', sprung = flag && (lies || !!F.pounce) && !(o.fleet && o.fleet.pounce); if (startSeaFight(world, state, s, o, sprung ? (trap ? 'trap' : 'ambush') : null)) return;
    }
  }
}

// ---- battles ----
// Two war ships have met: everybody near by joins in. Returns false when there are only two of them (that stays a duel, see stepShips). wantA: a tactic that is settled already
function startSeaFight(world, state, a, b, wantA = null) {
  const rnd = Math.random, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, side = (s, foe) => {
    const L = state.ships.filter(o => o !== s && o.kind === 'war' && !o.dead && !o.battle && !o.river && !o.mission && o.nation === s.nation && seaBody(world, o) === seaBody(world, s) && !(o.fit > state.year) && (o.fleet && o.fleet === s.fleet ? seaApart(o, s) < 14 : seaApart(o, mid) < 7 && waterBetween(world, o, s))).sort((p, q) => seaApart(p, s) - seaApart(q, s)).slice(0, FLEET_SHIPS); return [s, ...L]; };
  let A = side(a, b), B = side(b, a); if (A.length + B.length < 3) return false; for (const L of [A, B]) { const f = L.find(s => s.fleet && s.fleet.ships[0] === s); if (f) { L.splice(L.indexOf(f), 1); L.unshift(f); } }
  const pa = seaPower(A), pb = seaPower(B), { ta, tb } = fleetTactics(A, B, pa / pb, wantA), edge = (t, o) => (FLEET_TACTICS[t].beats.includes(o) ? 1.25 : 1) * (FLEET_TACTICS[o].beats.includes(t) ? 0.88 : 1) * (t === 'trap' ? 1.45 : t === 'ambush' ? 1.3 : 1);
  const sa = (pa * edge(ta, tb)) ** 1.7, sb = (pb * edge(tb, ta)) ** 1.7, win = rnd() < sa / (sa + sb) ? 1 : -1, W = win > 0 ? A : B, L = win > 0 ? B : A, tw = win > 0 ? ta : tb, odds = clamp(win > 0 ? sa / sb : sb / sa, 0.3, 6);
  // where they fight: open water by the place where they met, and the line between them turned so that both have room for their ships
  let cx = Math.round(mid.x), cy = Math.round(mid.y), cv = -1; const wet = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < world.size && y < world.size && isWater(world, x, y) ? 1 : 0; };
  for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2) { const x = Math.round(mid.x) + i, y = Math.round(mid.y) + j; if (!wet(x, y) || !waterBetween(world, a, { x, y }) || !waterBetween(world, b, { x, y })) continue; let v = -Math.hypot(i, j) * 1.2; for (let k = 0; k < 24; k++) { const an = k * 0.785, r = 2 + (k >> 3) * 2; v += wet(x + Math.cos(an) * r, y + Math.sin(an) * r); } if (v > cv) { cv = v; cx = x; cy = y; } }
  const mean = (Q) => [Q.reduce((n, s) => n + s.x, 0) / Q.length, Q.reduce((n, s) => n + s.y, 0) / Q.length], [ax, ay] = mean(A), [bx, by] = mean(B), an0 = Math.atan2(by - ay, bx - ax); let an = an0, av = -1; for (const d of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) { let v = -Math.abs(d) * 3; const c = Math.cos(an0 + d), s = Math.sin(an0 + d); for (const e of [-1.5, 1.5]) for (let k = -7; k <= 7; k++) v += wet(cx + c * e - s * k, cy + s * e + c * k); if (v > av) { av = v; an = an0 + d; } }
  // who goes down and when: settled now, as in every battle (the picture only has to follow)
  const sunk = [], down = (Q, n, from, to, take) => { const T = Q.slice(1).sort(() => rnd() - 0.5).concat(Q[0]).slice(0, n); T.forEach((ship, k) => sunk.push({ ship, at: from + (to - from) * (k + 0.3 + rnd() * 0.5) / T.length, take: take && ship !== Q[0] && rnd() < take, done: false })); };
  const share = clamp(0.4 + 0.08 * odds + rnd() * 0.25 + (tw === 'trap' || tw === 'crane' ? 0.12 : 0), 0.35, 1), nl = L.length === 1 ? 1 : clamp(Math.round(L.length * share), 1, Math.min(L.length, Math.ceil(W.length * 1.3))); down(L, nl, 0.3, 0.97, tw === 'board' ? 0.55 : tw === 'crane' || tw === 'trap' ? 0.2 : 0.05); down(W, Math.min(W.length - 1, Math.round(L.length * clamp(0.5 / odds, 0.05, 0.6) * rnd())), 0.35, 0.8, 0); for (const q of sunk) if (q.take) q.at = 1;
  const bt = { fleet: true, A, B, a: A[0], b: B[0], na: a.nation, nb: b.nation, ta, tb, win, winner: W[0], loser: L[0], ux: Math.cos(an), uy: Math.sin(an), cx, cy, start: state.year, dur: Math.round(38 + Math.min(12, A.length + B.length) * 2.6 + rnd() * 12), sunk, drowned: 0, n0: [A.length, B.length] };
  for (const s of [...A, ...B]) { s.battle = bt; s.hunt = null; s.way = null; if (s.fleet) { s.fleet.chase = s.fleet.pounce = s.fleet.wile = null; } } state.battles.push(bt);
  if (wantA) logEvent(state, wantA === 'trap' ? `${nationName(state, a.nation)} has lured a fleet of ${nationName(state, b.nation)} into a trap near ${nearestCityName(state, cx, cy)}` : `A hidden fleet of ${nationName(state, a.nation)} falls on ships of ${nationName(state, b.nation)} near ${nearestCityName(state, cx, cy)}`);
  return true;
}
function stepSeaFight(world, state, bt) {
  const { nations, year } = { nations: state.nations, year: state.year }, all = [...bt.A, ...bt.B], here = new Set(state.ships), there = (s, id) => !s.dead && here.has(s) && s.nation === id, lost0 = (Q, id) => !Q.some(s => there(s, id)), free = () => { for (const s of all) if (s.battle === bt) s.battle = null; bt.over = true; };
  const goneA = lost0(bt.A, bt.na), goneB = lost0(bt.B, bt.nb), part = goneA || goneB ? 1 : clamp((year - bt.start) / bt.dur, 0, 1);
  if (!state.wars.has(pairKey(bt.na, bt.nb)) || (goneA && !bt.A.every(s => s.dead)) || (goneB && !bt.B.every(s => s.dead))) { free(); bt.off = true; return; } // peace, or a nation is gone
  for (const q of bt.sunk) if (!q.done && !q.take && part >= q.at) { const s = q.ship; q.done = true; if (!there(s, bt.A.includes(s) ? bt.na : bt.nb)) continue; bt.drowned += s.troops || 0; s.dead = true; s.battle = null; s.fleet = null; state.wrecks.push({ ship: s, t0: playNow(), dir: (s.id || 0) % 2 ? 1 : -1, fire: true, sea: true }); nations[bt.A.includes(s) ? bt.nb : bt.na].gold += 150; }
  if (part < 1) return;
  const W = bt.win > 0 ? bt.A : bt.B, L = bt.win > 0 ? bt.B : bt.A, w = bt.win > 0 ? bt.na : bt.nb, l = bt.win > 0 ? bt.nb : bt.na, keeper = W.find(s => there(s, w) && s.home && s.city); let taken = 0; free();
  for (const q of bt.sunk) if (q.take && keeper && there(q.ship, l)) { const s = q.ship; taken++; Object.assign(s, { nation: w, home: keeper.home, city: keeper.city, troops: 0, hunt: null, escortOf: null, invasion: null, mission: null, transfer: null, station: null, retiring: false, adrift: false, path: null, fleet: null, way: null }); homeTrip(world, s); s.dead = false; }
  for (const s of all) if (!s.dead && here.has(s)) s.battles = (s.battles || 0) + 1;
  for (const s of L) if (there(s, l)) { s.invasion = null; s.transfer = null; s.station = null; s.path = null; const F = s.fleet; if (F && !F.over) endFleet(world, F); else if (!s.path) leaveFleet(world, s); } // what is left of the beaten flees home
  const lost = (Q) => bt.sunk.filter(q => q.done && !q.take && Q.includes(q.ship)).length, many = (n) => `${n} ship${n === 1 ? '' : 's'}`;
  logEvent(state, `Sea battle near ${nearestCityName(state, bt.cx, bt.cy)}: ${nations[w].name} (${many(bt.n0[bt.win > 0 ? 0 : 1])}) defeats ${nations[l].name} (${many(bt.n0[bt.win > 0 ? 1 : 0])}); sunk ${lost(L)}, captured ${taken}, lost ${lost(W)}; ${Math.round(bt.drowned)} soldiers drown${tacticNote(bt.win > 0 ? bt.ta : bt.tb)}`);
}
// Who fights in a battle at sea, on which side a ship is (1 = the first one) and by what tactic: for a duel as well as for fleets
const seaSides = (bt) => (bt.fleet ? [...bt.A, ...bt.B] : [bt.a, bt.b]);
const seaSide = (bt, sh) => ((bt.fleet ? bt.A.includes(sh) : sh === bt.a) ? 1 : -1);
const seaTactic = (bt, sh) => (seaSide(bt, sh) > 0 ? bt.ta : bt.tb) || '';
