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

// A border tile just changed hands: show a blast or some fallen soldiers there
function warFlash(state, i) {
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
      if (rnd() < 0.02 + 0.15 * near) ruinBuilding(state, c);
      if (c.damage >= 0.5 && !c.devastated) {
        c.devastated = true;
        if (c.size >= 12) logEvent(state, `A frontier town of ${nations[id].name} is devastated in the war with ${nations[id === a ? b : a].name}`);
      }
    }
  }
}
