// war.js: war visuals and frontier damage.
// Armies, explosions and fallen soldiers are pure decoration drawn from the simulation's results
// (who is at war, how strong each side is, which tiles just changed hands). They never change an outcome.
// The one gameplay-side effect is damage to frontier towns (they shrink and lose people while the front is near).
const EFFECT_LIFE = { boom: 1100, fallen: 20000, naval: 3600 };

function pushEffect(state, x, y, kind, extra) {
  const list = state.effects;
  if (list.length > 300) list.shift();
  list.push(Object.assign({ x, y, kind, t0: performance.now(), seed: Math.random() }, extra || {}));
}

// ----- Forests: war destroys trees, fires spread through living forest, and given time the trees grow back -----
// state.loss: tile -> how much of the tree cover is gone (0-255, shrinks over time);  state.fires: tile -> year the fire dies out
function igniteTree(world, state, i) {
  const { fires, loss, size } = state, x = i % size, y = (i / size) | 0;
  if (i < 0 || i >= size * size || fires.has(i) || fires.size > 400 || world.tiles[y][x] !== T.FOREST) return;
  if (world.dens[i] - (loss.get(i) || 0) < 25) return; // nothing left to burn
  fires.set(i, state.year + 3 + Math.floor(Math.random() * 4));
  loss.set(i, Math.max(loss.get(i) || 0, 120));
}
function scorch(world, state, i, r, power, pFire) {
  const size = state.size, x0 = i % size, y0 = (i / size) | 0;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= size || y >= size || world.tiles[y][x] !== T.FOREST) continue;
      const j = y * size + x;
      state.loss.set(j, Math.min(255, (state.loss.get(j) || 0) + power));
      if (Math.random() < pFire) igniteTree(world, state, j);
    }
}
function stepFires(world, state) {
  const { fires, loss, size } = state, rnd = Math.random;
  if (rnd() < 0.03) igniteTree(world, state, Math.floor(rnd() * size * size)); // a rare lightning fire
  for (const [i, until] of [...fires]) {
    if (state.year >= until) { fires.delete(i); loss.set(i, Math.max(loss.get(i) || 0, 220)); continue; } // burnt out
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && rnd() < 0.06) igniteTree(world, state, ny * size + nx);
    }
  }
  for (const [i, l] of loss) { // regrowth: a fully burnt forest needs about 180 years (changing existing entries while looping is safe)
    if (fires.has(i)) continue;
    if (l - 1.4 <= 0) loss.delete(i); else loss.set(i, l - 1.4);
  }
}

// A border tile just changed hands: show a blast or some fallen soldiers there, and scorch the trees around it
function warFlash(world, state, i) {
  scorch(world, state, i, 2, 170, 0.2);
  const size = state.size, r = Math.random(), x = (i % size) + 0.5, y = ((i / size) | 0) + 0.5;
  if (r < 0.3) pushEffect(state, x, y, 'boom');
  else if (r < 0.5) pushEffect(state, x, y, 'fallen');
}

// A frontier town loses one building to fire
function ruinBuilding(state, c) {
  const k = 1 + Math.floor(Math.random() * Math.max(1, c.size - 1)), t = c.footprint[k];
  if (t === undefined || c.ruins.has(t)) return;
  c.ruins.set(t, state.year);
  pushEffect(state, (t % state.size) + 0.5, ((t / state.size) | 0) + 0.5, 'boom');
}

function stepWarEffects(world, state, edges) {
  const { owner, size, cities, nations } = state, rnd = Math.random, now = performance.now();
  stepFires(world, state);
  state.effects = state.effects.filter(e => now - e.t0 < EFFECT_LIFE[e.kind]);
  state.armies = [];
  for (const key of state.wars) {
    const list = edges.get(key);
    if (!list || !list.length) continue;
    const [a, b] = pairIds(key);
    // sample points along the front line
    const stride = Math.max(1, Math.floor(list.length / 20)), front = [];
    for (let k = Math.floor(rnd() * stride); k < list.length; k += stride) front.push(list[k]);
    const share = nations[a].army / Math.max(1, nations[a].army + nations[b].army); // only changes the picture
    for (const [ia, ib] of front) {
      const ax = ia % size, ay = (ia / size) | 0, bx = ib % size, by = (ib / size) | 0;
      state.armies.push({ nation: a, x: ax, y: ay, fx: bx - ax, fy: by - ay, share });
      state.armies.push({ nation: b, x: bx, y: by, fx: ax - bx, fy: ay - by, share: 1 - share });
    }
    if (rnd() < 0.5) {
      const [ia, ib] = list[Math.floor(rnd() * list.length)];
      pushEffect(state, ((ia % size) + (ib % size)) / 2 + 0.5, (((ia / size) | 0) + ((ib / size) | 0)) / 2 + 0.5, 'boom');
    }
    for (const [ia] of front) if (rnd() < 0.1) scorch(world, state, ia, 1, 90, 0.03); // armies trample and burn the woods
    // towns near the front get damaged
    for (const c of cities) {
      const id = owner[c.y * size + c.x];
      if (id !== a && id !== b) continue;
      let dmin = Infinity;
      for (const [ia] of front) dmin = Math.min(dmin, Math.hypot(c.x - (ia % size), c.y - ((ia / size) | 0)));
      if (dmin > 9) continue;
      const near = 1 - dmin / 10;
      c.damage = Math.min(1, (c.damage || 0) + 0.008 * near);
      c.warYear = state.year;
      c.pop *= 1 - 0.004 * near; // war deaths
      if (rnd() < 0.02 + 0.15 * near) ruinBuilding(state, c);
      if (c.damage >= 0.5 && !c.devastated) {
        c.devastated = true;
        if (c.size >= 12) logEvent(state, `A frontier town of ${nations[id].name} is devastated in the war with ${nations[id === a ? b : a].name}`);
      }
    }
  }
}
