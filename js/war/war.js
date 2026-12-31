// war.js: war visuals and frontier damage.
// Armies, explosions and fallen soldiers are pure decoration drawn from the simulation's results
// (who is at war, how strong each side is, which tiles just changed hands). They never change an outcome.
// The one gameplay-side effect is damage to frontier towns (they shrink and lose people only while a battle of the two armies is fought near them).
const EFFECT_LIFE = { boom: 1600, fallen: 5000, naval: 3600, alert: 2600, volley: 1900 }; // alert: "!" over an army that is surprised; volley: arrows, burning arrows or rocks from `from` (wiles.js)

function pushEffect(state, x, y, kind, extra) {
  const list = state.effects;
  if (list.length > 300) list.shift();
  list.push(Object.assign({ x, y, kind, t0: playNow(), seed: Math.random() }, extra || {}));
  const sound = extra && extra.sound !== undefined ? extra.sound : kind; if (sound && typeof playSound === 'function') playSound(sound, x, y); // sound only listens, it never changes the simulation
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
const REGROW = 1.1; // tree cover that grows back per year (0-255 scale): a fully burnt forest needs about 230 years
function stepFires(world, state) {
  const { fires, loss, size } = state, rnd = Math.random;
  if (rnd() < 0.03) igniteTree(world, state, Math.floor(rnd() * size * size)); // a rare lightning fire
  for (const [i, until] of [...fires]) {
    if (state.year >= until) { fires.delete(i); loss.set(i, Math.max(loss.get(i) || 0, 220)); continue; } // burnt out
    const x = i % size, y = (i / size) | 0, p = state.blazes && blazeAt(state, x, y) ? BLAZE_SPREAD * GOD.fire : 0.06 * GOD.fire; // (woods that were set on fire on purpose burn faster)
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && rnd() < p) igniteTree(world, state, ny * size + nx);
    }
  }
  for (const [i, l] of loss) { // regrowth: a fully burnt forest needs about 230 years (changing existing entries while looping is safe)
    if (fires.has(i)) continue;
    const back = REGROW * GOD.woods; if (l - back <= 0) loss.delete(i); else loss.set(i, l - back);
  }
}

// Woods only burn where armies really fight: within BURN_NEAR tiles of a running battle (state.fights)
const BURN_NEAR = 8;
function nearBattle(state, x, y) {
  for (const f of state.fights || []) if (!f.over && Math.abs(f.x - x) < BURN_NEAR && Math.abs(f.y - y) < BURN_NEAR && Math.hypot(f.x - x, f.y - y) < BURN_NEAR) return true;
  return false;
}
// A border tile just changed hands: show a blast or some fallen soldiers there; the trees around it are scorched only when
// it was won in a battle (battle = true, or a battle is being fought near it), not when a quiet border just moves
function warFlash(world, state, i, battle) {
  const size = state.size, r = Math.random(), x = (i % size) + 0.5, y = ((i / size) | 0) + 0.5;
  if (battle || nearBattle(state, x, y)) scorch(world, state, i, 2, 170, 0.2);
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
  const { owner, size, cities, nations } = state, rnd = Math.random, now = playNow();
  stepFires(world, state);
  state.effects = state.effects.filter(e => now - e.t0 < EFFECT_LIFE[e.kind]);
  for (const key of state.wars) { // (the armies themselves are the corps of corps.js)
    const list = edges.get(key);
    if (!list || !list.length) continue;
    const [a, b] = pairIds(key);
    // sample points along the front line
    const stride = Math.max(1, Math.floor(list.length / 20)), front = [];
    for (let k = Math.floor(rnd() * stride); k < list.length; k += stride) front.push(list[k]);
    // towns are damaged and woods trampled and burnt only while a real battle between the two nations' corps is fought near them
    const fights = (state.fights || []).filter(f => !f.over && ((f.a.nation === a && f.b.nation === b) || (f.a.nation === b && f.b.nation === a)));
    if (!fights.length) continue;
    for (const [ia] of front) {
      const x = ia % size, y = (ia / size) | 0;
      if (fights.some(f => Math.hypot(f.x - x, f.y - y) < BURN_NEAR) && rnd() < 0.25) scorch(world, state, ia, 1, 90, 0.05);
    }
    for (const c of cities) {
      const id = owner[c.y * size + c.x];
      if (id !== a && id !== b) continue;
      let dmin = Infinity;
      for (const f of fights) dmin = Math.min(dmin, Math.hypot(c.x - f.x, c.y - f.y));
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
