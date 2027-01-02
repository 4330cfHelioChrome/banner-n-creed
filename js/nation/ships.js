// ships.js: ships (war ships, merchants, river boats), naval battles, colonies, invasions and the yearly city step.
// Rules: a ship never goes faster than its top speed (a fixed share of a tile per year), never sails through
// another ship, and only moves along real water routes (also when it changes its home port). War ships carry
// soldiers taken from their home city; if the ship goes down, they drown. A war makes a loaded war ship an
// invasion ship: it sails to the enemy coast and lands its soldiers.
const TROOPS = { galleon: 300, longship: 200, sloop: 80 }; // soldiers a war ship can carry
const BUILD_COST = 1500, MERCHANT_COST = 400, SETTLER_COST = 900, MAX_SHIPS = 320; // all ships of the world together

// True when the straight line between two ships runs over water only (a river ship may also use river tiles)
function waterBetween(world, a, b) {
  const n = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  for (let k = 1; k < n; k++) {
    const x = Math.round(a.x + (b.x - a.x) * k / n), y = Math.round(a.y + (b.y - a.y) * k / n);
    if (!isWater(world, x, y) && !world.river[y * world.size + x]) return false;
  }
  return true;
}

// The shortest way in any direction, not only along rows and columns: a search over all eight neighbours with true lengths (tiles beside land
// cost a little more, so ships keep off the shore), then every stretch that can be sailed straight is pulled straight, at whatever angle
let seaCost = null, seaRun = 0;
function seaField(world) { // what it costs to sail onto a tile: 0 = land, 1 = open water, more beside land (made once per world)
  if (seaCost && seaCost.world === world.waterComp) return seaCost;
  const N = world.size, cost = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!isWater(world, x, y)) continue; let land = 0;
    for (const [dx, dy] of DIRS8) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < N && b < N && !isWater(world, a, b)) land++; }
    cost[y * N + x] = land ? 1.35 : 1;
  }
  // Eight buoys round the map and how far every tile is from each (worked out once, about 100 ms). The sea lies all round the land, so the way to a port on the other side leads
  // far off the straight line, and a search that only knew the straight distance looked at the whole sea. Far from one buoy but near to it = far from each other
  const marks = []; for (const [bx, by] of [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]]) {
    const X = Math.round(bx * (N - 1)), Y = Math.round(by * (N - 1)); let at = -1, bd = 1e9; for (let i = 0; i < N * N; i++) if (cost[i] && world.waterSize[world.waterComp[i]] >= MIN_SEA) { const d = (i % N - X) ** 2 + (((i / N) | 0) - Y) ** 2; if (d < bd) { bd = d; at = i; } } if (at < 0) break;
    const far = new Float32Array(N * N).fill(Infinity), heap = new MinHeap(), shut = new Uint8Array(N * N); far[at] = 0; heap.push(0, at);
    while (heap.size) { const i = heap.pop(), x = i % N, y = (i / N) | 0; if (shut[i]) continue; shut[i] = 1; /* (once each: far out the rounding of `far` is coarser than 1e-5) */ for (const [dx, dy] of DIRS8) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue; const j = ny * N + nx, c = cost[j]; if (!c || (dx && dy && (!cost[y * N + nx] || !cost[ny * N + x]))) continue; const v = far[i] + (dx && dy ? 1.41421 : 1) * c; if (v < far[j] - 1e-5) { far[j] = v; heap.push(v, j); } } }
    marks.push(far);
  }
  // Which tiles a ship can reach from each other. `waterComp` also joins waters that touch only at a corner, where no ship gets through: a search for a way between
  // two such waters looked at the whole sea (up to 60 ms) before it gave up, again and again for every ship that had lost its harbor
  const part = new Int32Array(N * N), todo = []; let parts = 0;
  for (let s = 0; s < N * N; s++) { if (!cost[s] || part[s]) continue; part[s] = ++parts; todo.push(s); while (todo.length) { const i = todo.pop(), x = i % N; for (const j of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < N * N && cost[j] && !part[j]) { part[j] = parts; todo.push(j); } } }
  return seaCost = { world: world.waterComp, cost, part, marks, g: new Float32Array(N * N), prev: new Int32Array(N * N), seen: new Int32Array(N * N), done: new Int32Array(N * N) };
}
function seaLine(cost, N, a, b, out) { // straight from tile a to tile b: what it costs (Infinity: land in the way, or a corner of it cut); its tiles go to `out`
  const ax = a % N, ay = (a / N) | 0, dx = b % N - ax, dy = ((b / N) | 0) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)); let sum = 0, px = ax, py = ay;
  for (let k = 1; k <= n; k++) {
    const x = Math.round(ax + dx * k / n), y = Math.round(ay + dy * k / n), c = cost[y * N + x], bent = x !== px && y !== py;
    if (!c || (bent && (!cost[y * N + px] || !cost[py * N + x]))) return Infinity;
    sum += c; if (out) out.push(y * N + x); px = x; py = y;
  }
  return n ? sum * Math.hypot(dx, dy) / n : 0;
}
function seaPath(world, from, to) {
  const N = world.size, start = from.y * N + from.x, goal = to.y * N + to.x; if (start === goal) return [start];
  if (!isWater(world, to.x, to.y)) return null; const { cost, part, marks, g, prev, seen, done } = seaField(world);
  if (cost[start] && part[start] !== part[goal]) return null; const run = ++seaRun, heap = new MinHeap();
  const buoys = marks.filter(m => m[goal] < Infinity && m[start] < Infinity).sort((p, q) => (q[goal] - q[start]) - (p[goal] - p[start])).slice(0, 3), ends = buoys.map(m => m[goal]); // (the three that tell most)
  const left = (x, y) => { const a = Math.abs(x - to.x), b = Math.abs(y - to.y), i = y * N + x; let d = Math.max(a, b) + 0.41421 * Math.min(a, b); for (let k = 0; k < buoys.length; k++) { const e = ends[k] - buoys[k][i] - 0.01; if (e > d) d = e; } return d; };
  g[start] = 0; prev[start] = start; seen[start] = run; heap.push(left(from.x, from.y), start); let found = false;
  while (heap.size) {
    const i = heap.pop(); if (i === goal) { found = true; break; } if (done[i] === run) continue; done[i] = run; const x = i % N, y = (i / N) | 0;
    for (let k = 0; k < 8; k++) {
      const dx = DIRS8[k][0], dy = DIRS8[k][1], nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue; const j = ny * N + nx, c = cost[j]; if (!c || done[j] === run) continue;
      if (dx && dy && (!cost[y * N + nx] || !cost[ny * N + x])) continue; // never between two corners of land
      const v = g[i] + (dx && dy ? 1.41421 : 1) * c; if (seen[j] === run && v >= g[j] - 1e-5) continue; seen[j] = run; g[j] = v; prev[j] = i; heap.push(v + left(nx, ny), j);
    }
  }
  if (!found) return null;
  let way = [goal]; for (let k = goal; k !== start; k = prev[k]) way.push(prev[k]); way.reverse();
  for (let pass = 0; pass < 2; pass++) { // from each point on straight to the farthest one that is no dearer to reach that way
    const L = way, out = [L[0]], sum = [0]; for (let k = 1; k < L.length; k++) sum.push(sum[k - 1] + (pass ? seaLine(cost, N, L[k - 1], L[k]) : g[L[k]] - g[L[k - 1]]));
    for (let i = 0; i < L.length - 1;) { let j = L.length - 1; while (j > i + 1 && seaLine(cost, N, L[i], L[j]) > sum[j] - sum[i] + 0.01) j -= Math.max(1, (j - i) >> 4); out.push(L[j]); i = j; }
    way = out;
  }
  const path = [start]; for (let k = 1; k < way.length; k++) if (seaLine(cost, N, way[k - 1], way[k], path) === Infinity) path.push(way[k]); // (two neighbours, or a start on land)
  return path;
}
// The next step toward a place, at its true angle: `bend` saves up the sideways part until it makes a whole tile
function stepToward(world, s, gx, gy, occ) {
  const N = world.size, dx = gx - s.x, dy = gy - s.y, a = Math.abs(dx), b = Math.abs(dy), most = Math.max(a, b); if (!most) return null;
  const bend = (s.bend || 0) + Math.min(a, b) / most, both = bend >= 0.5, x = s.x + (a >= b || both ? Math.sign(dx) : 0), y = s.y + (b > a || both ? Math.sign(dy) : 0);
  if (x < 0 || y < 0 || x >= N || y >= N || !isWater(world, x, y) || occ.has(y * N + x) || (x !== s.x && y !== s.y && (!isWater(world, x, s.y) || !isWater(world, s.x, y)))) return null;
  s.bend = both ? bend - 1 : bend; return { x, y };
}

// Nations with ports on the same sea sometimes open sea trade routes
function seaTrade(world, state, ports) {
  const ids = [...ports.keys()], { nations, size } = state;
  if (ids.length < 2) return;
  const a = ids[Math.floor(Math.random() * ids.length)], b = ids[Math.floor(Math.random() * ids.length)];
  if (a === b) return;
  const key = pairKey(a, b);
  if (state.trades.has(key) || state.wars.has(key) || state.nations[a].rebel || state.nations[b].rebel) return;
  const comps = id => ports.get(id).map(c => world.waterComp[c.dock.y * size + c.dock.x]);
  const cb = comps(b);
  if (!comps(a).some(c => cb.includes(c))) return;
  state.trades.add(key);
  logEvent(state, `${nations[a].name} and ${nations[b].name} open sea trade routes`);
}

// Where a ship with settlers looks for a place: half of the time round the mouth of a river, where there is fresh water and a way inland
function coastDraw(world, rnd) {
  const N = world.size, m = riverFactsOf(world).mouths; if (!m.length || rnd() < 0.5) return Math.floor(rnd() * N * N);
  const i = m[Math.floor(rnd() * m.length)], x = clamp(i % N + Math.floor(rnd() * 13) - 6, 0, N - 1), y = clamp(((i / N) | 0) + Math.floor(rnd() * 13) - 6, 0, N - 1); return y * N + x;
}
// A free, buildable spot on the coast of a real sea, far from every nation, that a port of ours can reach
function findColonySite(world, state, ports) {
  const { owner, size } = state, rnd = Math.random, cands = [];
  for (let t = 0; t < 300 && cands.length < 8; t++) {
    const i = coastDraw(world, rnd);
    if (owner[i] !== -1 || world.river[i]) continue;
    const x = i % size, y = (i / size) | 0, terr = world.tiles[y][x];
    if (!(terr === T.PLAIN || terr === T.BEACH || terr === T.FOREST || terr === T.DESERT)) continue;
    let crowded = false, room = 0; // room: free land tiles around the spot (how big the new land is)
    for (let dy = -6; dy <= 6 && !crowded; dy++)
      for (let dx = -6; dx <= 6; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < size && ny < size && owner[ny * size + nx] >= 0) { crowded = true; break; }
      }
    if (crowded) continue;
    for (let dy = -10; dy <= 10; dy++)
      for (let dx = -10; dx <= 10; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < size && ny < size && owner[ny * size + nx] === -1 && !isWater(world, nx, ny)) room++;
      }
    let wx = -1, wy = -1;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny) &&
          world.waterSize[world.waterComp[ny * size + nx]] >= MIN_SEA) { wx = nx; wy = ny; break; }
    }
    if (wx < 0) continue;
    const comp = world.waterComp[wy * size + wx];
    const cand = ports.filter(c => world.waterComp[c.dock.y * size + c.dock.x] === comp);
    if (!cand.length) continue;
    // the port nearest to the spot sends the fleet; the bigger the land and the shorter the trip, the likelier the spot is chosen
    let from = cand[0].dock, bd = Infinity;
    for (const c of cand) { const d = Math.hypot(c.dock.x - wx, c.dock.y - wy); if (d < bd) { bd = d; from = c.dock; } }
    const path = seaPath(world, from, { x: wx, y: wy });
    if (path && path.length < 160) cands.push({ from, path, target: i, w: room / (path.length + 20) * Math.max(0.15, 0.5 + riverside(world, x, y) * 1.6) }); // (a river draws settlers)
  }
  if (!cands.length) return null;
  let r = rnd() * cands.reduce((q, c) => q + c.w, 0);
  for (const c of cands) { r -= c.w; if (r <= 0) return c; }
  return cands[cands.length - 1];
}

// A coast tile on our own land (or our colony's) where a new port city fits, reachable from one of our ports
function findPortSite(world, state, ports, n) {
  const { owner, size, cities } = state, rnd = Math.random;
  const mine = (id) => id === n.id || (id >= 0 && state.vassals.get(id)?.lord === n.id);
  let best = null, bv = -Infinity, found = 0; // the best of a few places
  for (let t = 0; t < 300 && found < 6; t++) {
    const i = coastDraw(world, rnd);
    if (!mine(owner[i]) || world.river[i]) continue;
    const x = i % size, y = (i / size) | 0, terr = world.tiles[y][x];
    if (!(terr === T.PLAIN || terr === T.BEACH || terr === T.FOREST)) continue;
    if (cities.some(c => Math.hypot(c.x - x, c.y - y) < 14)) continue;
    const dock = findDock(world, x, y);
    if (!dock) continue;
    const comp = world.waterComp[dock.y * size + dock.x];
    const cand = ports.filter(c => world.waterComp[c.dock.y * size + c.dock.x] === comp);
    if (!cand.length) continue;
    const from = cand[Math.floor(rnd() * cand.length)].dock;
    const v = riverside(world, x, y) + rnd() * 0.6; found++; if (v <= bv) continue;
    const path = seaPath(world, from, dock);
    if (path && path.length < 160) { bv = v; best = { from, path, target: i, port: true }; }
  }
  return best;
}

// When a naval battle starts, idle war ships of the two nations (and their allies) may move their home to a port
// that is clearly nearer to it and sail there, to be able to support the fight. Only ports on the same sea are possible.
function reinforceBattle(world, state, ports, bt) {
  const { nations, size } = state, rnd = Math.random;
  const comp = world.waterComp[bt.a.y * size + bt.a.x], sides = new Set([bt.a.nation, bt.b.nation]);
  for (const n of [...sides]) for (const al of alliesOf(state, n)) sides.add(al);
  const moved = new Map();
  for (const s of state.ships) {
    if (s.kind !== 'war' || s.battle || s.dead || s.fleet || s.adrift || s.path || s.mission || s.invasion || s.transfer || !sides.has(s.nation)) continue;
    if (world.waterComp[s.y * size + s.x] !== comp || rnd() > 0.35 || state.year - (s.movedYear ?? -99) < 25 || (moved.get(s.nation) || 0) >= 3) continue;
    const opts = (ports.get(s.nation) || []).filter(c => world.waterComp[c.dock.y * size + c.dock.x] === comp);
    let best = null, bd = Infinity;
    for (const c of opts) { const d = Math.hypot(c.dock.x - bt.cx, c.dock.y - bt.cy); if (d < bd) { bd = d; best = c; } }
    if (!best || best === s.city || bd > Math.hypot(s.home.x - bt.cx, s.home.y - bt.cy) - 8) continue; // only a clearly nearer port
    const path = seaPath(world, { x: s.x, y: s.y }, best.dock);
    if (!path || path.length > 200) continue;
    s.home = best.dock; s.city = best; s.path = path; s.i = 0; s.movedYear = state.year;
    moved.set(s.nation, (moved.get(s.nation) || 0) + 1);
  }
  for (const [id, n] of moved) logEvent(state, `${nations[id].name} redeploys ${n} war ship${n > 1 ? 's' : ''} to a port nearer the naval battle`);
}

// A free water tile for a new ship: its dock, or one of the berths next to it
function freeSpot(c, occ, size) {
  if (c.dock && !occ.has(c.dock.y * size + c.dock.x)) return c.dock;
  for (const b of c.berths || []) if (!occ.has(b.y * size + b.x)) return b;
  return null;
}

const RIVER_BOATS = 6; // so many barges at once on one river at the most
// Where can this ship load goods from the nations' cities by sea or river?
function merchantRoute(world, state, ports, from, to) {
  const { owner, size } = state, rnd = Math.random, pf = ports.get(from), pt = ports.get(to);
  if (pf && pt) for (let t = 0; t < 8; t++) {
    const c = pf[Math.floor(rnd() * pf.length)], d = pt[Math.floor(rnd() * pt.length)];
    if (world.waterComp[c.dock.y * size + c.dock.x] !== world.waterComp[d.dock.y * size + d.dock.x]) continue;
    const path = seaPath(world, c.dock, d.dock);
    if (path) return { c, d, path, start: c.dock, river: false };
  }
  const rf = state.cities.filter(c => c.rdock && owner[c.y * size + c.x] === from), rt = state.cities.filter(c => c.rdock && owner[c.y * size + c.x] === to);
  if (rf.length && rt.length) for (let t = 0; t < 8; t++) {
    const c = rf[Math.floor(rnd() * rf.length)], d = rt[Math.floor(rnd() * rt.length)];
    if (world.riverComp[c.rdock.y * size + c.rdock.x] !== world.riverComp[d.rdock.y * size + d.rdock.x]) continue;
    const path = riverPath(world, c.rdock, d.rdock);
    if (path) return { c, d, path, start: c.rdock, river: true };
  }
  return null;
}

// A merchant reached the far city: the two cities swap goods according to what they really have and need.
function arrive(world, state, s) {
  const { owner, size, nations } = state, a = s.from, b = s.to;
  if (owner[a.y * size + a.x] !== s.nation || owner[b.y * size + b.x] !== s.partner || !state.trades.has(pairKey(s.nation, s.partner)) || nations[s.partner].tiles === 0) { layUp(world, state, s); return; }
  exchangeGoods(a, b);
  state.voyages = (state.voyages || 0) + 1;
  s.from = b; s.to = a; // sail back, trading again at the other end
  s.path.reverse(); s.i = 0;
}

// A war ship that is back in port takes on soldiers again from its home city
// War ships wear out: after SHIP_LIFE years, shortened by every naval battle the ship has been through, a ship sails home and is retired
const SHIP_LIFE = 180, BATTLE_AGING = 24, SHIP_LIFE_MIN = 48; // (months: 15 years, 2 less for every battle, at least 4)
const WRECK_LIFE = 12000; // ms a sinking ship and what floats up from it are shown
const shipLife = (s) => Math.max(SHIP_LIFE_MIN, SHIP_LIFE - BATTLE_AGING * (s.battles || 0)) * GOD.shiplife;
// How many war ships a harbor can hold: its dock and berths, at least two
const portCap = (c) => clamp(2 + Math.floor(c.size / 5), 2, 1 + (c.berths || []).length); // a small harbor holds only a few
function warLoad(state) { const m = new Map(); for (const s of state.ships) if (s.kind === 'war' && !s.dead && s.city) m.set(s.city, (m.get(s.city) || 0) + 1); return m; }
function startRetiring(world, s) { // the ship sails home to be taken out of service
  s.retiring = true;
  const back = seaPath(world, { x: s.x, y: s.y }, s.home);
  s.path = back && back.length > 1 ? back : null; s.i = 0; s.wait = 0;
}
function retireShip(world, state, s) { // taken out of service in its home port: the soldiers go back to the city
  const { owner, size } = state, comp = world.waterComp[s.y * size + s.x];
  if (s.troops && s.city && state.cities.includes(s.city) && owner[s.city.y * size + s.city.x] === s.nation) s.city.army += s.troops;
  s.troops = 0;
  if (s.river) { s.dead = true; return; } // (a river barge is no more than some planks)
  const c = state.cities.filter(q => q.dock && owner[q.y * size + q.x] >= 0 && world.waterComp[q.dock.y * size + q.dock.x] === comp && Math.hypot(q.dock.x - s.x, q.dock.y - s.y) < 9).sort((a, b) => Math.hypot(a.dock.x - s.x, a.dock.y - s.y) - Math.hypot(b.dock.x - s.x, b.dock.y - s.y))[0];
  if (!c) { layUp(world, state, s); return; } // a ship is broken up in a port and nowhere else
  s.dead = true; yardsOf(state).push({ id: s.id, city: c, kind: s.kind, type: s.type, nation: s.nation, start: state.year, years: BREAK_YEARS, breaking: true, x: s.x, y: s.y });
}
// ---- shipyards ----
// Nothing appears out of thin air: a ship is laid down on the slipway of a port, grows from keel and ribs to a rigged hull and is launched when it
// is done; an old one is taken out of the water there and broken up for its timber. `state.yards` holds both ({ city, kind, type, nation, start,
// years, breaking }). A yard goes with its city: whoever takes the port gets the ship on the stocks.
const BUILD_YEARS = { galleon: 20, longship: 16, sloop: 12, cog: 14, caravel: 16 }, BREAK_YEARS = 16, FIT_YEARS = 24; // (fitting out: a new ship lies off the slipway before its first voyage)
const yardsOf = (state) => state.yards || (state.yards = []); // (missing in saves from before the shipyards)
function layDown(state, c, kind, extra) { state.shipId = (state.shipId || 0) + 1; const id = state.shipId, type = (kind === 'trade' ? TRADE_TYPES : WAR_TYPES)[id % 3]; yardsOf(state).push(Object.assign({ id, city: c, kind, type, nation: state.owner[c.y * state.size + c.x], start: state.year, years: BUILD_YEARS[type] }, extra)); }
const PORT_YEARS = 100; // as long as a new port takes until its first slipway and pier are finished (townworks.js shows them growing): before that no ship is laid down there
const portOpen = (state, c) => c.portAt === undefined || state.year - c.portAt >= PORT_YEARS; // (missing = an old port)
const yardRoom = (state, c) => portOpen(state, c) && yardsOf(state).filter(y => y.city === c && !y.breaking && !y.dead).length < (c.size >= 26 ? 2 : 1);
function stepYards(world, state, ports, occ) {
  const { owner, size, nations } = state, alive = new Set(state.cities);
  for (const y of yardsOf(state)) {
    if (!alive.has(y.city) || !y.city.dock) { y.dead = true; continue; }
    if (y.slot === undefined) { // two slipways in a port: the next one waits for its turn
      const taken = state.yards.filter(q => q.city === y.city && !q.dead && q.slot !== undefined).map(q => q.slot), k = [0, 1].find(q => !taken.includes(q));
      if (k === undefined) { y.waits = (y.waits || 0) + 1; y.start = state.year; if (y.waits > 60) y.dead = true; continue; } y.slot = k; y.start = state.year;
    }
    const o = owner[y.city.y * size + y.city.x]; if (o < 0) { y.dead = true; continue; }
    if (o !== y.nation) { y.nation = o; if (y.kind === 'trade' && !y.breaking) { y.kind = 'war'; if (!TROOPS[y.type]) y.type = 'longship'; } } // the new master of the port fits it out for himself
    if (state.year - y.start < y.years) continue;
    if (y.breaking) { y.dead = true; continue; }
    const c = y.city, spot = freeSpot(c, occ, size); if (!spot) continue; // no berth free: it stays on the slipway
    let ship = null;
    if (y.kind === 'war') { ship = makeShip(state, { kind: 'war', type: y.type, nation: o, x: spot.x, y: spot.y, home: c.dock, city: c }); const cap = TROOPS[y.type], men = Math.min(cap, c.army * 0.6); c.army -= men; ship.troops = men; }
    else {
      const to = y.to, d = to !== undefined && nations[to] && nations[to].tiles && state.trades.has(pairKey(o, to)) ? (ports.get(to) || []).filter(q => world.waterComp[q.dock.y * size + q.dock.x] === world.waterComp[c.dock.y * size + c.dock.x]) : [];
      const e = d.length ? d[Math.floor(Math.random() * d.length)] : null, path = e && seaPath(world, spot, e.dock);
      if (!path) { if (state.year - y.start > y.years + 30) { y.breaking = true; y.start = state.year; y.years = BREAK_YEARS; } continue; } // nobody to trade with: it waits, then it is taken apart again
      ship = makeShip(state, { kind: 'trade', type: y.type, nation: o, partner: to, x: spot.x, y: spot.y, home: c.dock, city: c, path, i: 0, from: c, to: e, river: false });
    }
    ship.slip = c; ship.slot = y.slot; ship.fit = state.year + FIT_YEARS; state.ships.push(ship); occ.set(ship.y * size + ship.x, ship); y.dead = true;
  }
  state.yards = state.yards.filter(y => !y.dead);
}
// A ship that nobody needs any more, or that has no port of its own left, sails to the nearest port that will have it (its own nation's first, else anybody's)
// and is broken up there (`refuge`). Without any port on its sea it lies adrift until there is one, and founders at last
function layUp(world, state, s) {
  if (s.river) { s.retiring = true; s.layup = false; if (!s.path || s.i >= s.path.length - 1) s.dead = true; return; } // a barge goes on to the end of its way
  s.retiring = true; s.layup = s.adrift = s.orphan = s.refuge = false; s.path = null; s.i = 0; s.wait = 0; s.hunt = null; s.escortOf = null; s.invasion = null; s.mission = null; s.transfer = null; s.station = null;
  const { owner, size } = state, comp = world.waterComp[s.y * size + s.x], list = state.cities.filter(c => c.dock && owner[c.y * size + c.x] >= 0 && world.waterComp[c.dock.y * size + c.dock.x] === comp);
  const far = (c) => Math.hypot(c.dock.x - s.x, c.dock.y - s.y) + (owner[c.y * size + c.x] === s.nation ? 0 : 60);
  for (const c of list.sort((a, b) => far(a) - far(b)).slice(0, 3)) {
    const path = seaPath(world, { x: s.x, y: s.y }, c.dock); if (!path) continue;
    s.home = c.dock; s.city = c; s.refuge = true; s.lost = undefined; if (path.length > 1) s.path = path; return;
  }
  s.adrift = true; s.city = null; s.lost ??= state.year;
}

function reload(state, s) {
  if (s.kind !== 'war' || !s.city) return;
  const cap = TROOPS[s.type], take = Math.min(cap - (s.troops || 0), Math.max(0, s.city.army - cap * 0.3));
  if (take > 0) { s.troops = (s.troops || 0) + take; s.city.army -= take; }
}

// After a mission the ship sails home along a real route from where it is
// A place 3-6 tiles off the nearest enemy harbor on the same sea, not yet taken by another ship of the blockade, and the way there
function blockadePost(world, state, s, ports, occ) {
  const size = world.size, comp = world.waterComp[s.y * size + s.x]; let best = null, bd = 90;
  for (const k of state.wars) {
    const [a, b] = pairIds(k), foe = a === s.nation ? b : b === s.nation ? a : -1; if (foe < 0) continue;
    for (const c of ports.get(foe) || []) if (world.waterComp[c.dock.y * size + c.dock.x] === comp) {
      const d = Math.hypot(c.dock.x - s.x, c.dock.y - s.y) + 15 * state.ships.filter(o => o.station && o.station.city === c).length;
      if (d < bd) { bd = d; best = [c, foe]; }
    }
  }
  if (!best) return null;
  const [c, enemy] = best;
  for (let q = 0; q < 30; q++) {
    const an = Math.random() * 6.283, r = 3 + Math.random() * 3, x = Math.round(c.dock.x + Math.cos(an) * r), y = Math.round(c.dock.y + Math.sin(an) * r);
    if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1 || !isWater(world, x, y) || world.waterComp[y * size + x] !== comp || occ.has(y * size + x)) continue;
    const path = seaPath(world, { x: s.x, y: s.y }, { x, y });
    return path && path.length > 1 && path.length < 160 ? { at: { x, y, enemy, nation: s.nation, city: c }, path } : null;
  }
  return null;
}
function homeTrip(world, s) {
  const path = seaPath(world, { x: s.x, y: s.y }, s.home);
  s.post = null; s.out = undefined; s.homeTile = s.home.y * world.size + s.home.x;
  if (!path) { s.path = null; s.layup = true; } // no way home: it looks for another port
  else if (path.length > 1) { s.path = path; s.i = 0; }
  else s.path = null;
}

// An enemy coast tile that this ship can reach by sea (not right next to the enemy capital)
function findLandingSite(world, state, from, enemy, near) { // near: a beachhead to reinforce (the landing is sought within 9 tiles of it first)
  const { owner, size, nations } = state, rnd = Math.random, cap = nations[enemy].capital, comp0 = world.waterComp[from.y * size + from.x];
  // First choice: a shore next to an enemy city (a city gives the army a safe base and supplies), the nearest cities first, never the capital
  if (!near) {
    const targets = state.cities.filter(c => owner[c.y * size + c.x] === enemy && !c.capital && !c.fort && Math.hypot(c.x - cap.x, c.y - cap.y) >= 8)
      .map(c => ({ c, d: Math.hypot(c.x - from.x, c.y - from.y) * (0.6 + rnd() * 0.8) })).sort((p, q) => p.d - q.d).slice(0, 6);
    for (const { c } of targets) {
      let best = -1, bd = Infinity, wx = -1, wy = -1;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = c.x + dx, y = c.y + dy, i = y * size + x, d = dx * dx + dy * dy;
        if (x < 0 || y < 0 || x >= size || y >= size || d >= bd || owner[i] !== enemy || world.river[i]) continue;
        for (const [ax, ay] of DIRS) {
          const nx = x + ax, ny = y + ay;
          if (nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny) && world.waterComp[ny * size + nx] === comp0) { best = i; bd = d; wx = nx; wy = ny; break; }
        }
      }
      if (best < 0) continue;
      const path = seaPath(world, from, { x: wx, y: wy });
      if (path && path.length < 220) return { path, target: best, city: c };
    }
  }
  for (let t = 0; t < 300; t++) {
    let i = Math.floor(rnd() * size * size);
    if (near && t < 200) { const nx = Math.round(near.x + (rnd() - 0.5) * 18), ny = Math.round(near.y + (rnd() - 0.5) * 18); if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue; i = ny * size + nx; }
    if (owner[i] !== enemy || world.river[i]) continue;
    const x = i % size, y = (i / size) | 0;
    if (Math.hypot(x - cap.x, y - cap.y) < 5) continue;
    let wx = -1, wy = -1;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && isWater(world, nx, ny) && world.waterComp[ny * size + nx] === comp0) { wx = nx; wy = ny; break; }
    }
    if (wx < 0) continue;
    const path = seaPath(world, from, { x: wx, y: wy });
    if (path && path.length < 220) return { path, target: i };
  }
  return null;
}

// A ship with settlers, their cattle and carts is heavy (SETTLER_PACE), and off the new coast they first bring everything ashore (LANDING_YEARS) before a place is founded
const SETTLER_PACE = 0.25, LANDING_YEARS = 24;
// The ship reaches the coast of unclaimed or own land: settle new land, or found a port city on our own land
function settle(world, state, s) {
  const { owner, size, nations } = state, rnd = Math.random;
  const n = nations[s.nation], t = s.mission.target;
  s.mission = null;
  homeTrip(world, s);
  if (n.tiles === 0) return;
  const sx = t % size, sy = (t / size) | 0, holder = owner[t];
  if (holder >= 0) { // already owned: fine if it is our own land or our colony's, and we can build a port city there
    const ours = holder === n.id || state.vassals.get(holder)?.lord === n.id;
    if (!ours) { logEvent(state, `${n.name}'s settlers find the land taken by ${nations[holder].name} and sail home`); return; }
    const before = state.cities.length;
    const c = addCity(world, state, sx, sy, 1); if (state.cities.length > before) c.landed = { ship: s.id, tiles: [] }; // (for the pictures: settlers.js)
    logEvent(state, state.cities.length > before
      ? `${n.name} founds the port city ${c.name} on ${holder === n.id ? 'its own' : `its colony ${nations[holder].name}'s`} coast`
      : `${n.name}'s settlers reinforce ${c.name}`);
    return;
  }
  const want = 35 + Math.floor(rnd() * 30);
  const heap = new MinHeap(), seen = new Set([t]);
  heap.push(0, t);
  let count = 0; const tiles = [];
  while (heap.size && count < want) {
    const i = heap.pop();
    owner[i] = n.id; count++; tiles.push(i);
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (seen.has(j) || owner[j] !== -1 || isWater(world, nx, ny)) continue;
      seen.add(j);
      heap.push(Math.hypot(nx - sx, ny - sy) + rnd() * 2.5, j);
    }
  }
  const had = state.cities.length, c = addCity(world, state, sx, sy, 1); if (state.cities.length > had) c.landed = { ship: s.id, tiles };
  logEvent(state, `${n.name} founds the settlement ${c.name} overseas (${count} tiles)`);
}

// The soldiers go ashore. Their number decides how much land the beachhead covers and how hard they fight
// there (they stay on the map as a landed army); the ship is empty afterwards and sails home.
// Peacetime sea transfers: a nation whose land is split in parts without a way over land moves soldiers by ship from a port with
// spare soldiers to a port that is short (same rhythm as the land transfers). The ship carries what it loaded in port (up to its capacity).
// A war ship without a task lies in port for some years (`lies` = until when), then cruises for a few decades (`out` = since when) from one place off the coast to the
// next (`post`), each away from the other ships, and comes home to take on soldiers again (it clears the waters before the port at full speed). Before this all of them drifted about right before the harbor
const LIE_YEARS = 14, CRUISE_YEARS = 130, CRUISE_SPEED = 0.35, POST_YEARS = 10; // (at a place it stays for 10-24 years)
const inPort = (state, s) => s.kind === 'war' && !s.path && !s.battle && !s.adrift && !s.hunt && (s.lies || 0) > state.year && !!s.home && Math.hypot(s.x - s.home.x, s.y - s.home.y) <= 3;
const homeward = (s) => s.kind === 'war' && !s.mission && !s.invasion && !s.transfer && !s.retiring && !s.station && !!s.path && !!s.home && s.path[s.path.length - 1] === s.homeTile;
const cruising = (s) => !!s.path && !!s.post && !s.station && !s.mission && !s.invasion && !s.transfer && !s.retiring && s.path[s.path.length - 1] === s.post.tile; // on a real course to its place at sea: it leaves it for an enemy or an order
function makeFast(state, s) { s.path = null; s.wait = 0; s.post = null; s.out = undefined; s.lies = state.year + LIE_YEARS + Math.floor(Math.random() * LIE_YEARS); reload(state, s); } // back in port
function cruisePost(world, state, s) { // open water 12-40 tiles from its port, as far as can be from other ships and their places, and off every harbor, also on the way there. Out of a bay it sails by a real course
  const guard = (n => n && n.seaPlan && n.seaPlan.kind === 'guard')(state.nations[s.nation]), { size } = world, docks = state.cities.filter(c => c.dock).map(c => c.dock); let best = null, bs = 0;
  for (let k = 0; k < 24; k++) {
    const least = k < 16 ? (guard ? 9 : 12) : 6, a = Math.random() * Math.PI * 2, r = least + Math.random() * ((guard ? 20 : 40) - least), x = Math.round(s.home.x + Math.cos(a) * r), y = Math.round(s.home.y + Math.sin(a) * r);
    if (x < 1 || y < 1 || x > size - 2 || y > size - 2 || !isWater(world, x, y)) continue;
    const open = waterBetween(world, s, { x, y }); if (!open && world.waterComp[y * size + x] !== world.waterComp[s.y * size + s.x]) continue;
    let d = 16; for (const o of state.ships) if (o !== s && !o.river && !o.dead) { d = Math.min(d, Math.hypot(o.x - x, o.y - y)); if (o.post) d = Math.min(d, Math.hypot(o.post.x - x, o.post.y - y)); }
    let p = 12; for (const q of docks) for (const u of open ? [1, 0.75, 0.5] : [1]) p = Math.min(p, Math.hypot(q.x - s.x - (x - s.x) * u, q.y - s.y - (y - s.y) * u) + (1 - u) * 6);
    const score = d + p * 1.5 + 0.01; if (score > bs) { bs = score; best = { x, y, tile: y * size + x, year: state.year, till: 0, open }; }
  }
  if (best && !best.open) { const L = seaPath(world, { x: s.x, y: s.y }, best); if (L && L.length > 1 && L.length < 110) { s.path = L; s.i = 0; s.wait = 0; } else return null; }
  return best;
}

function stepSeaTransfers(world, state, ports) {
  if (state.year % TRANSFER_EVERY !== 8) return;
  const { nations, size } = state;
  for (const n of nations) {
    if (!n.tiles || atWar(state, n.id)) continue;
    const list = state.byNation.get(n.id) || [], docks = (ports.get(n.id) || []).filter(c => !c.barracks);
    if (docks.length < 2 || list.length < 2 || state.ships.filter(s => s.nation === n.id && s.transfer).length >= 3) continue;
    const info = transferInfo(state, n, list).filter(i => i.c.dock && docks.includes(i.c));
    const sources = info.filter(i => i.spare >= 60 && !castleBesieged(state, i.c)).sort((a, b) => b.spare - a.spare);
    const sinks = info.filter(i => i.need >= 60).sort((a, b) => b.need - a.need);
    let made = 0;
    for (const src of sources) {
      if (made >= 2) break;
      const ship = state.ships.find(s => s.nation === n.id && s.kind === 'war' && !s.fleet && s.city === src.c && !s.path && !s.mission && !s.invasion && !s.transfer && !s.battle && !s.retiring && !s.dead && (s.troops || 0) >= 40 && Math.hypot(s.x - src.c.x, s.y - src.c.y) <= 3);
      if (!ship) continue;
      const comp = world.waterComp[src.c.dock.y * size + src.c.dock.x];
      for (const k of sinks) {
        if (k.c === src.c || k.need < 60 || world.waterComp[k.c.dock.y * size + k.c.dock.x] !== comp) continue;
        const fld = homeField(world, state, n.id, k.c), si = src.c.y * size + src.c.x;
        if (fld.dist[si] >= 0 && fld.foreign[si] === 0) continue; // a way over land exists: the land transfers do it
        const path = seaPath(world, { x: ship.x, y: ship.y }, k.c.dock);
        if (!path || path.length < 2 || path.length > 220) continue;
        ship.transfer = { city: k.c }; ship.path = path; ship.i = 0; ship.wait = 0; src.c.sentYear = state.year;
        k.need -= ship.troops; made++;
        break;
      }
    }
  }
}

function arriveTransfer(world, state, s) {
  const dest = s.transfer.city;
  s.transfer = null;
  if (dest && state.cities.includes(dest) && state.owner[dest.y * state.size + dest.x] === s.nation && !dest.barracks) { dest.army += s.troops || 0; s.troops = 0; }
  homeTrip(world, s);
}

function landArmy(world, state, s) {
  const { owner, size, nations } = state, rnd = Math.random;
  const n = nations[s.nation], enemy = s.invasion.enemy;
  let t = s.invasion.target;
  s.invasion = null;
  const troops = s.troops || 0;
  homeTrip(world, s);
  if (n.tiles === 0 || nations[enemy].tiles === 0 || !state.wars.has(pairKey(s.nation, enemy))) {
    logEvent(state, `${n.name}'s warship turns back with its soldiers: the war with ${nations[enemy].name} is over`);
    return;
  }
  if (owner[t] !== enemy) { // the planned spot changed hands: use the nearest enemy land around the ship
    let best = Infinity;
    t = -1;
    for (let dy = -6; dy <= 6; dy++)
      for (let dx = -6; dx <= 6; dx++) {
        const nx = s.x + dx, ny = s.y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (owner[j] === enemy && dx * dx + dy * dy < best) { best = dx * dx + dy * dy; t = j; }
      }
    if (t < 0) { logEvent(state, `${n.name}'s warship finds no enemy shore in reach and turns back`); return; }
  }
  const want = clamp(Math.round(troops / 10), 8, 40), sx = t % size, sy = (t / size) | 0;
  const heap = new MinHeap(), seen = new Set([t]);
  heap.push(0, t);
  let count = 0;
  while (heap.size && count < want) {
    const i = heap.pop();
    owner[i] = n.id; count++;
    state.holdUntil.set(i, state.year + 12);
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (seen.has(j) || owner[j] !== enemy) continue;
      seen.add(j);
      heap.push(Math.hypot(nx - sx, ny - sy) + rnd() * 2, j);
    }
  }
  const beach = state.landings.find(L => L.nation === n.id && Math.hypot(L.x - sx, L.y - sy) < SUPPLY_RANGE); // reinforcements join the army already ashore
  if (beach) { beach.troops += troops; beach.born = state.year; beach.enemy = enemy; beach.x = Math.round((beach.x + sx) / 2); beach.y = Math.round((beach.y + sy) / 2); }
  else state.landings.push(makeBarracks(state, n.id, sx, sy, enemy, troops));
  for (const L of state.landings) if (L.nation === n.id && Math.hypot(L.x - sx, L.y - sy) < SUPPLY_RANGE) L.supply = SUPPLY_MAX; // supplies come with the ship
  s.troops = 0;
  for (let k = 0; k < 3; k++) pushEffect(state, sx + 0.5 + (k - 1) * 0.7, sy + 0.5 + (k % 2) * 0.4, 'boom');
  logEvent(state, `${n.name} lands ${Math.round(troops)} soldiers on the shores of ${nations[enemy].name} (${count} tiles taken)`);
}

// A war ship whose home port now belongs to another (living) nation goes over to that nation together with the port:
// its soldiers are taken prisoner, it drops whatever it was doing and sails into its old (now foreign) harbor.
// Returns false when there is no one to go over to (the city is gone or has no owner).
function captureShip(state, s) {
  const { owner, size, nations } = state, c = s.city && state.cities.includes(s.city) && s.city.dock ? s.city : null;
  const o = c ? owner[c.y * size + c.x] : -1;
  if (s.kind !== 'war' || s.battle || o < 0 || o === s.nation || !nations[o] || nations[o].tiles === 0) return false;
  s.nation = o; s.troops = 0; s.home = c.dock; s.city = c;
  s.hunt = null; s.escortOf = null; s.invasion = null; s.mission = null; s.transfer = null; s.adrift = false; s.station = null;
  return true;
}
// The nation of a ship is gone: the ship goes over to whoever holds its port or the nearest one, and is broken up there. False when no port is left
function adoptShip(state, s) {
  if (captureShip(state, s)) return true;
  const { owner, size, nations } = state; let best = -1, bd = Infinity;
  for (const c of state.cities) { const o = owner[c.y * size + c.x]; if (!c.dock || o < 0 || o === s.nation || !nations[o].tiles) continue; const d = Math.hypot(c.dock.x - s.x, c.dock.y - s.y); if (d < bd) { bd = d; best = o; } }
  if (best < 0) return false; s.nation = best; s.troops = 0; s.layup = true; return true;
}
// A ship with no port of anybody on its sea lies adrift; after ADRIFT_YEARS it founders, one now and then, never a whole fleet at once
const SCUTTLE_RATE = 0.05, ADRIFT_YEARS = 60;
function scuttle(state, s) { s.dead = true; state.wrecks.push({ ship: s, t0: playNow(), dir: (s.id || 0) % 2 ? 1 : -1, fire: false }); } // (goes down in the picture)

// A ship's home port can fall to another nation. The ship then sails (along a real water route, at its normal
// speed) to another port of its own nation on the same sea. Without one, a war ship goes over to the nation that took its
// port (captureShip); if nobody holds it, the ship makes for the nearest port of anybody (layUp). A merchant
// finishes its trip and is laid up there (arrive). River boats are lost.
function relocateShips(world, state, ports) {
  const { owner, size, nations } = state, lost = new Map(), taken = new Map(), load = warLoad(state);
  for (const s of state.ships) {
    if (s.battle || s.dead) continue;
    if (s.layup) { layUp(world, state, s); continue; }
    if (s.adrift) { if (state.year - (s.lost ??= state.year) > ADRIFT_YEARS && Math.random() < SCUTTLE_RATE) scuttle(state, s); else if ((state.year + (s.id || 0)) % 4 === 0) layUp(world, state, s); continue; }
    if (s.refuge) { const c = s.city; if (!c || !c.dock || !state.cities.includes(c) || owner[c.y * size + c.x] < 0) layUp(world, state, s); continue; } // on its way to be broken up
    if (s.orphan || s.retiring && s.kind === 'trade') continue;
    const homeTile = s.river ? s.from : s.city;
    const home = s.kind === 'trade' && !s.river ? s.from : s.city || (s.city = state.cities.find(c => c.dock && c.dock.x === s.home.x && c.dock.y === s.home.y));
    if (s.river) { if (s.from && owner[s.from.y * size + s.from.x] !== s.nation && owner[s.to.y * size + s.to.x] !== s.nation) layUp(world, state, s); continue; }
    if (home && owner[home.y * size + home.x] === s.nation) continue;
    const comp = world.waterComp[s.y * size + s.x];
    const options = (ports.get(s.nation) || []).filter(c => c !== home && world.waterComp[c.dock.y * size + c.dock.x] === comp && (s.kind !== 'war' || (load.get(c) || 0) < portCap(c))); // a full harbor takes no more ships
    let best = null, bd = Infinity;
    for (const c of options) { const d = Math.hypot(c.x - s.x, c.y - s.y); if (d < bd) { bd = d; best = c; } }
    const path = best ? seaPath(world, { x: s.x, y: s.y }, best.dock) : null;
    if (!path) {
      if (s.kind === 'trade') { s.orphan = true; continue; } // sails on to where it was going and is laid up there
      const from = s.nation;
      if (captureShip(state, s)) { const k = from + '-' + s.nation; taken.set(k, (taken.get(k) || 0) + 1); s.path = null; homeTrip(world, s); s.dead = false; continue; } // (without a way in it stays where it is)
      layUp(world, state, s);
      lost.set(s.nation, (lost.get(s.nation) || 0) + 1); continue;
    }
    if (s.kind === 'war') { load.set(best, (load.get(best) || 0) + 1); if (s.city) load.set(s.city, Math.max(0, (load.get(s.city) || 1) - 1)); }
    s.city = best; s.home = best.dock;
    if (s.mission || s.invasion || s.transfer) continue; // an expedition finishes its job first, then returns to the new home
    if (s.kind === 'trade') {
      s.from = best;
      const route = seaPath(world, { x: s.x, y: s.y }, s.to.dock);
      if (route) { s.path = route; s.i = 0; } else layUp(world, state, s);
    } else { s.path = path; s.i = 0; }
  }
  for (const [id, n] of lost) logEvent(state, `${nations[id].name} loses ${n} ship${n > 1 ? 's' : ''} with its last harbor on that sea`);
  for (const [k, n] of taken) { const [a, b] = k.split('-').map(Number); logEvent(state, `${nations[a].name} loses ${n} war ship${n > 1 ? 's' : ''} to ${nations[b].name} with their harbor`); }
  state.ships = state.ships.filter(s => !s.dead);
}

// How many war ships a nation may keep in peace: grows with its land, its people and its number of ports (1 to 10)
function warShipLimit(n, ports) {
  // a nation of 10000 tiles with ten ports may keep about 35 ships (30-40)
  return Math.ceil(Math.max(1, Math.min(60, 1 + Math.floor(ports * 0.5 + n.tiles / 350 + n.pop / 1500000))) * GOD.fleet);
}

// Is there land of `id` within r tiles of (x, y)?
function ownedNear(owner, size, x, y, r, id) {
  for (let dy = -r; dy <= r; dy += 2) for (let dx = -r; dx <= r; dx += 2) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < size && ny < size && owner[ny * size + nx] === id) return true; }
  return false;
}

function stepShips(world, state) {
  const { nations, owner, cities, size } = state, rnd = Math.random;
  for (const s of state.ships) if (nations[s.nation].tiles === 0) adoptShip(state, s);
  state.ships = state.ships.filter(s => nations[s.nation].tiles > 0);
  let ships = state.ships;
  const ports = new Map(), warCount = new Map(), merchCount = new Map(), colonizing = new Set();
  for (const c of cities) {
    if (!c.dock) continue;
    const id = owner[c.y * size + c.x];
    if (id < 0) continue;
    if (!ports.has(id)) ports.set(id, []);
    ports.get(id).push(c);
  }
  relocateShips(world, state, ports);
  ships = state.ships;
  // An invasion ship whose war ended while it was under way becomes an ordinary war ship again and sails home with its soldiers
  for (const s of ships) {
    if (!s.invasion) continue;
    const enemy = s.invasion.enemy;
    if (nations[enemy].tiles > 0 && state.wars.has(pairKey(s.nation, enemy))) continue;
    s.invasion = null;
    const back = seaPath(world, { x: s.x, y: s.y }, s.home);
    s.path = back && back.length > 1 ? back : null; s.i = 0; s.wait = 0;
    logEvent(state, `${nations[s.nation].name}'s warship turns back with its soldiers: the war with ${nations[enemy].name} is over`);
  }
  // Old war ships (the more battles they have seen, the sooner) head for their home port to be retired; expeditions finish first
  for (const s of ships) {
    if (s.kind !== 'war' || s.retiring || s.dead || s.mission || s.invasion || s.transfer || s.battle || s.fleet || state.year - (s.born ?? state.year) < shipLife(s)) continue;
    startRetiring(world, s);
  }
  const occ = new Map(); // which ship is on which tile: ships never sail through each other
  const went = new Set(); // river barges that have moved this year already
  for (const s of ships) {
    occ.set(s.y * size + s.x, s);
    if (s.mission) colonizing.add(s.nation);
    const m = s.kind === 'trade' ? merchCount : warCount;
    const k = s.kind === 'trade' ? s.nation + '>' + s.partner : s.nation;
    m.set(k, (m.get(k) || 0) + 1);
  }

  // Upkeep: a nation whose fleet is much bigger than it can afford (for instance after it annexed a nation with many ships and the
  // land it holds is small for them) retires the oldest and most battered idle ships: they sail home and are taken out of service.
  for (const n of nations) {
    if (!n.tiles || rnd() > 0.6) continue;
    const mine = ships.filter(x => x.kind === 'war' && x.nation === n.id && !x.retiring && !x.dead && !x.adrift);
    const lim = warShipLimit(n, (ports.get(n.id) || []).length), over = mine.length - (lim + Math.ceil(lim * 0.25));
    if (over <= 0) continue;
    const worn = (x) => (state.year - (x.born ?? state.year)) + BATTLE_AGING * (x.battles || 0);
    const idle = mine.filter(x => !x.mission && !x.invasion && !x.battle && !x.fleet).sort((a, b) => worn(b) - worn(a));
    const cut = Math.min(idle.length, Math.ceil(over * 0.25));
    for (let k = 0; k < cut; k++) startRetiring(world, idle[k]);
    if (cut && over >= 3 && state.year - (n.fleetCut ?? -99) >= 15) { n.fleetCut = state.year; logEvent(state, `${n.name} cannot afford its large fleet and retires old ships`); }
  }

  if (state.year % 10 === 0 && rnd() < 0.5) seaTrade(world, state, ports);

  // The plan of each nation at war for its fleet (tactics.js), and the ships that lie off enemy harbors
  const fleets = new Map(), stations = new Map();
  for (const s of ships) if (s.kind === 'war' && !s.dead) fleets.set(s.nation, (fleets.get(s.nation) || 0) + 1);
  for (const n of nations) {
    if (!fleets.has(n.id) || n.tiles === 0) continue;
    let foes = 0;
    for (const k of state.wars) { const [a, b] = pairIds(k); if (a === n.id) foes += fleets.get(b) || 0; else if (b === n.id) foes += fleets.get(a) || 0; }
    if (foes) warPlan(state, n, 'seaPlan', fleets.get(n.id) / foes); else n.seaPlan = null;
  }
  const seaKind = (id) => (nations[id].seaPlan || {}).kind;
  for (const s of ships) if (s.station) {
    if (s.nation !== s.station.nation || !state.wars.has(pairKey(s.nation, s.station.enemy)) || seaKind(s.nation) !== 'blockade' || s.invasion || s.transfer || s.mission || s.retiring || s.escortOf) { // the blockade is over
      s.station = null;
      if (s.kind === 'war' && !s.path && !s.battle && !s.dead && !s.adrift && s.city) { homeTrip(world, s); s.dead = false; }
    } else stations.set(s.nation, (stations.get(s.nation) || 0) + 1);
  }
  const homeLoad = warLoad(state), hunters = new Map();
  stepYards(world, state, ports, occ); ships = state.ships;
  for (const y of state.yards) if (!y.breaking) { if (y.kind === 'war') { warCount.set(y.nation, (warCount.get(y.nation) || 0) + 1); homeLoad.set(y.city, (homeLoad.get(y.city) || 0) + 1); } else merchCount.set(y.nation + '>' + y.to, 1); }
  if (ships.length < MAX_SHIPS) {
    // Ports build war ships: expensive, and each is loaded with soldiers from its home city
    for (const n of nations) {
      const p = ports.get(n.id);
      if (!p || n.tiles === 0) continue;
      const want = warShipLimit(n, p.length) + (atWar(state, n.id) ? Math.ceil(warShipLimit(n, p.length) / 2) : 0), cost = spend(state, BUILD_COST, n.id);
      if ((warCount.get(n.id) || 0) >= want || n.gold < cost * 4 || rnd() > 0.02 + 0.01 * Math.min(15, want - (warCount.get(n.id) || 0))) continue; // the further under its limit, the faster it builds
      const open = p.filter(q => (homeLoad.get(q) || 0) < portCap(q)); // only harbors with room
      if (!open.length) continue;
      const c = open[Math.floor(rnd() * open.length)];
      if (!yardRoom(state, c) || c.army < 180 || c.decline) continue; // the slipway is taken, or there are not enough soldiers in the city to man a ship
      n.gold -= cost; layDown(state, c, 'war'); homeLoad.set(c, (homeLoad.get(c) || 0) + 1);
      warCount.set(n.id, (warCount.get(n.id) || 0) + 1);
    }
    // Merchant ships (sea or river) between cities of trading nations: they trade the cities' real goods
    for (const key of state.trades) {
      for (const [from, to] of [pairIds(key), pairIds(key).reverse()]) {
        if (merchCount.get(from + '>' + to) || rnd() > 0.1) continue;
        const cost = spend(state, MERCHANT_COST, from);
        if (nations[from].gold < cost * 3) continue;
        const route = merchantRoute(world, state, ports, from, to);
        if (!route) continue;
        if (!route.river) { if (!yardRoom(state, route.c)) continue; nations[from].gold -= cost; layDown(state, route.c, 'trade', { to }); merchCount.set(from + '>' + to, 1); continue; }
        if (occ.has(route.start.y * size + route.start.x)) continue;
        { const on = world.riverComp[route.start.y * size + route.start.x]; if (ships.filter(s => s.river && !s.dead && world.riverComp[s.y * size + s.x] === on).length >= RIVER_BOATS) continue; }
        nations[from].gold -= cost;
        const sh = makeShip(state, { kind: 'trade', nation: from, partner: to, x: route.start.x, y: route.start.y, home: route.start, city: route.c, path: route.path, i: 0, from: route.c, to: route.d, river: route.river });
        ships.push(sh); occ.set(sh.y * size + sh.x, sh);
        merchCount.set(from + '>' + to, 1);
      }
    }
    // Colony expeditions: a ship carries settlers to free land, or builders to our own coast
    for (const n of nations) {
      const p = ports.get(n.id), cost = spend(state, SETTLER_COST, n.id);
      if (n.rebel || !p || n.gold < cost * 3 || n.tiles < 150 || colonizing.has(n.id) || rnd() > 0.006 * GOD.colony) continue;
      const idle = (c) => ships.find(s => s.kind === 'war' && !s.fleet && s.nation === n.id && s.city === c && !s.path && !s.battle && !s.dead && !s.adrift && !s.retiring && !s.transfer && !s.invasion && !s.station && !s.escortOf && Math.hypot(s.x - c.dock.x, s.y - c.dock.y) <= 3), from = p.filter(c => c.pop >= SEND_POP && homesDone(state, c) >= SEND_HOMES && idle(c)); if (!from.length) continue; // a ship that lies in port takes the settlers on board
      const site = (rnd() < 0.5 ? findPortSite(world, state, from, n) : null) || findColonySite(world, state, from);
      const home = site && from.find(c => c.dock === site.from), sh = home && idle(home); if (!sh) continue;
      const way = seaPath(world, { x: sh.x, y: sh.y }, { x: site.path[site.path.length - 1] % size, y: (site.path[site.path.length - 1] / size) | 0 }); if (!way || way.length < 2) continue;
      n.gold -= cost; home.pop -= 260; home.army += sh.troops || 0; sh.troops = 0; sh.hunt = null; sh.mission = { target: site.target }; sh.path = way; sh.i = 0; sh.wait = 0;
      logEvent(state, site.port ? `${n.name} sends builders to found a new port city` : `${n.name} sends a fleet with settlers toward unclaimed land`);
    }
    // Invasions and reinforcements: in a war idle war ships that carry soldiers sail to the enemy coast and land them (this is how island
    // nations attack each other, and how a landed army is supplied over the sea where no road leads). A sea war (no land border) and a
    // beachhead that wants reinforcements launch many ships at once, a land war only now and then. At most 60% of a nation's war ships
    // are on such trips, so the rest stay free as a fleet to meet enemy ships; hunters (above) spread over the enemy ships.
    for (const key of state.wars) {
      const [a, b] = pairIds(key), sea = state.seaWars.has(key);
      for (const [x, y] of [[a, b], [b, a]]) {
        if (nations[y].tiles === 0 || nations[x].tiles === 0) continue;
        const beach = state.landings.find(L => L.nation === x && ownedNear(owner, size, L.x, L.y, 8, y));
        const rate = sea ? 0.7 : beach ? 0.45 : 0.03;
        const mine = ships.filter(s => s.nation === x && s.kind === 'war' && !s.dead && !s.retiring && !s.adrift);
        const onTrip = mine.filter(s => s.invasion).length, cap = Math.max(1, Math.floor(mine.length * 0.6));
        const idle = mine.filter(s => !s.fleet && (!s.path || homeward(s) || cruising(s)) && !s.mission && !s.invasion && !s.transfer && !s.battle && s.troops >= 60);
        const limit = sea || beach ? Math.min(cap, 8) : 1;
        let launched = 0;
        while (idle.length && onTrip + launched < limit && launched < 3 && rnd() < rate) {
          const sh = idle.splice(Math.floor(rnd() * idle.length), 1)[0], site = findLandingSite(world, state, { x: sh.x, y: sh.y }, y, beach);
          if (!site) continue;
          sh.invasion = { target: site.target, enemy: y }; sh.escortOf = null; sh.path = site.path; sh.i = 0; sh.wait = 0;
          launched++;
          // Strategies besides the lone transport: a massed wave (more transports of the same port leave together and arrive together) or an
          // escorted landing (idle war ships without a mission sail beside the transport and fight the enemy ships met on the way)
          const mode = rnd();
          if (mode < 0.3) {
            const mates = idle.filter(o => o.city === sh.city && Math.hypot(o.x - sh.x, o.y - sh.y) <= 14).slice(0, 5);
            const end = site.path[site.path.length - 1], goal = { x: end % size, y: (end / size) | 0 };
            let sent = 0;
            for (const o of mates) {
              if (onTrip + launched >= Math.min(cap, 10)) break;
              const path = seaPath(world, { x: o.x, y: o.y }, goal);
              if (!path || path.length < 2) continue;
              idle.splice(idle.indexOf(o), 1);
              o.invasion = { target: site.target, enemy: y }; o.escortOf = null; o.path = path; o.i = 0; o.wait = 0; launched++; sent++;
            }
            if (sent) logEvent(state, `${nations[x].name} sends a wave of ${sent + 1} transports against ${nations[y].name}`);
          } else if (mode < 0.55) {
            const guards = mine.filter(o => o !== sh && !o.fleet && !o.escortOf && !o.path && !o.mission && !o.invasion && !o.transfer && !o.battle && !idle.includes(o) && Math.hypot(o.x - sh.x, o.y - sh.y) <= 16).slice(0, 3);
            for (const o of guards) o.escortOf = sh;
            if (guards.length) logEvent(state, `${nations[x].name} sends ${guards.length} escort${guards.length > 1 ? 's' : ''} with a transport toward ${nations[y].name}`);
          }
          if (launched === 1 && !onTrip) logEvent(state, `${nations[x].name} sends a warship with ${Math.round(sh.troops)} soldiers toward ${nations[y].name}`);
        }
      }
    }
  }

  stepSeaTransfers(world, state, ports);
  stepFleets(world, state, ports, occ); // (fleets.js: who sails together, and battles of whole fleets)

  // Movement. A ship collects its speed every year and moves one tile when it has enough, so speed is constant
  // and never above one tile a year. It waits if the next tile is taken (after a long wait a convoy squeezes past).
  for (const s of ships) {
    if (s.battle || s.dead || s.fleet) continue; // ships in a fight hold their position until it is decided
    if (s.fit > state.year) continue; // still being fitted out
    if (s.adrift && !s.path) continue; // nowhere to go
    if (cruising(s) && (s.id + state.year) % 6 === 0 && atWar(state, s.nation) && ships.some(o => !o.dead && !o.river && o.nation !== s.nation && Math.hypot(o.x - s.x, o.y - s.y) <= 24 && state.wars.has(pairKey(s.nation, o.nation)))) { s.path = null; s.wait = 0; } // an enemy in sight: it turns on him
    if (s.path) {
      s.acc = (s.acc || 0) + (s.kind === 'trade' ? (s.river ? 0.3 : 0.36) : s.mission ? SETTLER_PACE : 0.5);
      if (s.acc < 1) continue;
      s.acc -= 1;
      if (s.i < s.path.length - 1) {
        const j = s.path[s.i + 1], other = occ.get(j);
        // the harbor mouth stays free: a war ship that comes home makes fast beside it, or farther out when others are in its way (they all once waited for that one tile)
        if (homeward(s) && (j === s.homeTile || (other && other !== s && Math.hypot(s.x - s.home.x, s.y - s.home.y) <= 3))) { makeFast(state, s); continue; }
        if (s.retiring && !s.river && other && other !== s && s.i >= s.path.length - 5) { s.path = null; retireShip(world, state, s); continue; } // an old ship does not queue before a full port: it is broken up from where it is
        // two barges that meet on a river, which is one tile wide, pass each other (they once stood bow to bow for centuries, and more and more behind them)
        if (s.river && other && other !== s && other.river && !other.battle && !went.has(other) && other.path && other.path[other.i + 1] === s.y * size + s.x) {
          const k = s.y * size + s.x; occ.set(j, s); occ.set(k, other); other.i++; other.x = s.x; other.y = s.y; other.wait = 0; other.acc = (other.acc || 0) - 1; went.add(other); went.add(s); s.i++; s.x = j % size; s.y = (j / size) | 0; s.wait = 0; if (s.i < s.path.length - 1) continue;
        } else if (other && other !== s) {
          s.wait = (s.wait || 0) + 1; s.acc += 1;
          if (s.wait >= 3 && !s.river) { // blocked for a while: sidestep onto a free neighboring water tile that is also next to the next route tile
            const tx = j % size, ty = (j / size) | 0;
            for (const [dx, dy] of DIRS8) {
              const qx = s.x + dx, qy = s.y + dy, q = qy * size + qx;
              if (qx < 0 || qy < 0 || qx >= size || qy >= size || occ.has(q) || !(s.river ? world.river[q] : isWater(world, qx, qy)) || Math.max(Math.abs(qx - tx), Math.abs(qy - ty)) > 1) continue;
              s.path.splice(s.i + 1, 0, q); s.wait = 0; break;
            }
          }
          // Never share a tile with another ship. After a very long jam a merchant gives up its trip and a plain
          // returning war ship stops where it is; everything else keeps waiting.
          if (s.wait >= 60 && s.kind === 'trade') layUp(world, state, s);
          else if (s.wait >= 60 && !s.mission && !s.invasion && !s.transfer) { s.path = null; s.wait = 0; }
          continue;
        }
        if (s.y * size + s.x !== j) { if (j % size !== s.x && ((j / size) | 0) !== s.y) s.acc -= 0.41421; // (a slanting step is longer: the same speed in every direction)
        occ.delete(s.y * size + s.x); occ.set(j, s);
        s.i++; s.x = j % size; s.y = (j / size) | 0; s.wait = 0; if (s.river) went.add(s); }
      }
      if (s.i >= s.path.length - 1) {
        if (s.kind === 'trade' && !s.retiring) arrive(world, state, s);
        else if (s.mission) { if (s.mission.ashore === undefined) s.mission.ashore = state.year + LANDING_YEARS; if (state.year >= s.mission.ashore) settle(world, state, s); }
        else if (s.invasion) landArmy(world, state, s);
        else if (s.transfer) arriveTransfer(world, state, s);
        else if (s.retiring) retireShip(world, state, s);
        else if (s.station || cruising(s)) s.path = null; // on its post off an enemy harbor, or at its place at sea
        else makeFast(state, s); // back in port (also after changing the home port)
      }
      continue;
    }
    if (s.kind === 'trade' && !s.retiring) { layUp(world, state, s); continue; } // a merchant without a route has nothing to do
    if (s.retiring) { // an old ship lies up in its home port
      if (Math.hypot(s.x - s.home.x, s.y - s.home.y) <= 1.5) { retireShip(world, state, s); continue; }
      homeTrip(world, s);
      if (!s.path && !s.dead) retireShip(world, state, s);
      continue;
    }
    // A war ship lying in its home port takes on soldiers again (also after it landed an army)
    if (s.kind === 'war' && s.city && (s.troops || 0) < TROOPS[s.type] * 0.7 && (state.year % 2 === 0 || atWar(state, s.nation)) && (inPort(state, s) || Math.hypot(s.x - s.city.x, s.y - s.city.y) <= 3)) reload(state, s);
    // War ships on patrol: hunt the nearest enemy ship, otherwise cruise slowly near home
    // Hunters are spread over the enemy ships: a target is chased by at most 3 war ships (2 for a merchant), the rest look for another one
    const sp = seaKind(s.nation), base = s.station || s.home;
    let tgt = null, best = 70 * 70;
    const wish = (o) => (o.x - s.x) ** 2 + (o.y - s.y) ** 2 <= 400 ? 1 : sp === 'raid' ? (o.kind === 'trade' ? 0.35 : 2) : (sp === 'guard' || s.station) && Math.hypot(o.x - base.x, o.y - base.y) > 26 ? Infinity : 1; // what the plan makes of a target that is not close by
    const room = (o) => (hunters.get(o) || 0) < (o.kind === 'trade' ? 2 : 3);
    const h0 = s.hunt;
    if (h0 && !h0.dead && h0.nation !== s.nation && state.wars.has(pairKey(s.nation, h0.nation)) && ((h0.x - s.x) ** 2 + (h0.y - s.y) ** 2) * wish(h0) < best && room(h0)) tgt = h0; // keeps its target while it is still free
    else for (const o of ships) {
      if (o.nation === s.nation || !state.wars.has(pairKey(s.nation, o.nation)) || !room(o) || (o.fleet && Math.hypot(o.x - s.x, o.y - s.y) > SEA_SPOT)) continue; // (nobody takes on a whole fleet alone)
      const d = ((o.x - s.x) ** 2 + (o.y - s.y) ** 2) * wish(o);
      if (d < best) { best = d; tgt = o; }
    }
    // An escort keeps beside its transport and only fights enemy ships near it (within 16 tiles); the escort ends when the transport has landed
    let lead = s.escortOf && !s.escortOf.dead && s.escortOf.invasion ? s.escortOf : null;
    if (s.escortOf && !lead) s.escortOf = null;
    if (lead && tgt && Math.hypot(tgt.x - lead.x, tgt.y - lead.y) > 16) tgt = null;
    s.hunt = tgt;
    if (!tgt && !lead && sp === 'blockade' && !s.station && s.city && !s.adrift && (s.id + state.year) % 12 === 0 && (stations.get(s.nation) || 0) < 4) { // off to lie before an enemy harbor
      const post = blockadePost(world, state, s, ports, occ);
      if (post) { s.station = post.at; s.path = post.path; s.i = 0; s.wait = 0; stations.set(s.nation, (stations.get(s.nation) || 0) + 1); continue; }
    }
    if (tgt) hunters.set(tgt, (hunters.get(tgt) || 0) + 1);
    if (tgt || lead) { s.lies = 0; s.post = null; }
    else if (!s.station && !s.adrift && s.home) {
      if (inPort(state, s)) continue;
      if (s.out === undefined) s.out = state.year;
      const war = atWar(state, s.nation); // (in a war it stays at sea, unless it has hardly any soldiers left)
      if (war ? state.year - s.out > 20 && (s.troops || 0) < TROOPS[s.type] * 0.4 : state.year - s.out > CRUISE_YEARS) { s.out = state.year; const out = Math.hypot(s.x - s.home.x, s.y - s.home.y); if (out <= 1.5) makeFast(state, s); else { homeTrip(world, s); s.dead = false; } continue; }
      if (s.post && Math.hypot(s.post.x - s.x, s.post.y - s.y) <= 1.5) { // it lies there for a while: under way all the time it was soon back before some harbor
        if (!s.post.till) s.post.till = state.year + POST_YEARS + Math.floor(Math.random() * 15); if (state.year < s.post.till) continue; s.post = null;
      }
      if (state.year - s.post?.year > 130) s.post = null; if (!s.post && (s.id + state.year) % 3 === 0) { s.post = cruisePost(world, state, s); if (s.path) continue; }
    }
    s.acc = (s.acc || 0) + (tgt || lead ? 0.5 : s.post ? (s.home && Math.hypot(s.x - s.home.x, s.y - s.home.y) < 10 ? 0.5 : CRUISE_SPEED) : 0.25);
    if (s.acc < 1) continue;
    s.acc -= 1;
    if (lead && !tgt && Math.hypot(lead.x - s.x, lead.y - s.y) <= 2) continue; // close enough beside the transport
    let bx = s.x, by = s.y, bs = Infinity; const aim = tgt || lead || (!s.station && s.post), on = aim && stepToward(world, s, aim.x, aim.y, occ);
    if (on) { bx = on.x; by = on.y; } else for (const [dx, dy] of DIRS8) {
      const nx = s.x + dx, ny = s.y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || !isWater(world, nx, ny) || occ.has(ny * size + nx)) continue;
      let score;
      if (tgt) score = (tgt.x - nx) ** 2 + (tgt.y - ny) ** 2 + rnd() * 8;
      else if (lead) score = (lead.x - nx) ** 2 + (lead.y - ny) ** 2 + rnd() * 4;
      else if (s.post && !s.station) score = (s.post.x - nx) ** 2 + (s.post.y - ny) ** 2 + rnd() * 4;
      else { const dh = Math.hypot(base.x - nx, base.y - ny); score = (dh > (s.station ? 4 : 25) ? dh * dh : 0) + rnd() * 30; }
      if (score < bs) { bs = score; bx = nx; by = ny; }
    }
    if (bx !== s.x && by !== s.y) s.acc -= 0.41421;
    occ.delete(s.y * size + s.x); occ.set(by * size + bx, s);
    s.x = bx; s.y = by;
  }

  // Naval battles are real engagements. Two enemy ships that meet stop and fight for a while, and only then does
  // one of them go down and the other sail on. The outcome is fixed when they meet (war ships beat merchants most
  // of the time; two merchants never fight); the damage shown on screen builds up to it. A ship that goes down
  // takes its soldiers with it: they drown.
  state.wrecks = state.wrecks.filter(w => playNow() - w.t0 < WRECK_LIFE);
  for (const bt of state.battles) {
    if (bt.fleet) { stepSeaFight(world, state, bt); continue; }
    const { a, b } = bt;
    if (a.dead || b.dead || !ships.includes(a) || !ships.includes(b) || !state.wars.has(pairKey(a.nation, b.nation))) {
      a.battle = null; b.battle = null; bt.over = true; // the war ended or a ship was lost otherwise: both are released
      continue;
    }
    if (state.year - bt.start < bt.dur) continue;
    const w = bt.winner, l = bt.loser;
    const how = w === a ? bt.ta : bt.tb;
    if (how === 'board' && l.kind === 'war' && w.kind === 'war' && w.city && w.home && !l.river && rnd() < 0.6) { // boarded and taken: it sails under the winner's flag now
      const from = l.nation, drowned = l.troops || 0;
      w.battle = null; l.battle = null; bt.over = true; w.battles = (w.battles || 0) + 1; l.battles = (l.battles || 0) + 1;
      Object.assign(l, { nation: w.nation, home: w.home, city: w.city, troops: 0, hunt: null, escortOf: null, invasion: null, mission: null, transfer: null, station: null, retiring: false, adrift: false, path: null });
      homeTrip(world, l); l.dead = false;
      logEvent(state, `Naval battle: ${nations[w.nation].name} boards and captures a war ship of ${nations[from].name}${drowned > 0 ? `; ${Math.round(drowned)} soldiers are taken prisoner` : ''}`);
      continue;
    }
    l.dead = true; w.battle = null; l.battle = null; bt.over = true; w.battles = (w.battles || 0) + 1; // the winner is a veteran: it wears out sooner
    nations[w.nation].gold += (l.kind === 'trade' ? 80 : 150);
    state.wrecks.push({ ship: l, t0: playNow(), dir: (l.id || 0) % 2 ? 1 : -1, fire: true }); // burns and sinks on screen
    logEvent(state, `Naval battle: ${nations[w.nation].name} sinks a ${nations[l.nation].name} ${l.kind === 'trade' ? 'merchant' : 'war'} ship${l.mission ? ' carrying settlers' : l.invasion ? ' carrying an army' : ''}${l.troops > 0 ? `; ${Math.round(l.troops)} soldiers drown` : ''}${tacticNote(how)}`);
  }
  state.battles = state.battles.filter(bt => !bt.over);
  for (let i = 0; i < ships.length; i++) {
    const a = ships[i];
    if (a.dead || a.battle) continue;
    for (let j = i + 1; j < ships.length; j++) {
      const b = ships[j];
      if (b.dead || b.battle || a.nation === b.nation || !state.wars.has(pairKey(a.nation, b.nation))) continue;
      if (a.kind === 'trade' && b.kind === 'trade') continue;
      if (Math.abs(a.x - b.x) > 2 || Math.abs(a.y - b.y) > 2) continue;
      if (!waterBetween(world, a, b)) continue; // no fight across a thin strip of land
      if (a.kind === 'war' && b.kind === 'war' && !a.river && !b.river && startSeaFight(world, state, a, b)) break; // more than two of them: a battle of fleets
      const tc = seaTactics(state, a, b);
      let aWins = rnd() < tc.ma / (tc.ma + tc.mb);
      if (a.kind === 'trade') aWins = rnd() < 0.15;
      else if (b.kind === 'trade') aWins = rnd() < 0.85;
      const trade = a.kind === 'trade' || b.kind === 'trade';
      const bt = {
        a, b, start: state.year, dur: trade ? 8 + Math.floor(rnd() * 6) : 24 + Math.floor(rnd() * 16),
        winner: aWins ? a : b, loser: aWins ? b : a, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, ta: tc.ta, tb: tc.tb,
      };
      a.battle = bt; b.battle = bt;
      state.battles.push(bt);
      reinforceBattle(world, state, ports, bt);
      break;
    }
  }
  state.ships = ships.filter(s => !s.dead);
}

// The yearly step of the whole city system: new cities, city growth and economy, roads, caravans, river trade, ships
function stepCities(world, state) { for (const _ of cityYear(world, state)); } // all of it at once
function* cityYear(world, state) { // yield = a place where the page may draw in between (main.js). The ships come last, in one go with the beginning of the next year
  stepTreks(world, state); yield;
  if (state.year % 5 === 0) yield* growCities(world, state);
  if (state.year % 5 === 3) yield* stepForts(world, state);
  yield;
  if (state.year % 10 === 7) stepDecline(world, state);
  if (state.year % 4 === 0) updateCities(world, state);
  if (state.year % 6 === 0) recenterCities(world, state);
  yield; if (state.year % 8 === 0) buildRoutes(world, state);
  if (state.year % 10 === 0 && Math.random() < 0.5) riverTrade(world, state);
  layLanes(world, state); yield;
  stepCaravans(world, state); yield;
  stepRural(world, state); yield;
  stepHomes(state);
  stepShips(world, state);
  indexCities(state); assignCapitals(state); // cities may have changed hands this year: one capital per nation, always
}
