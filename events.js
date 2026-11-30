// Diplomacy and history: war, religion spread, alliances, trade, revolutions, mergers
const MAX_NATIONS = 24;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const pairKey = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
const pairIds = (key) => key.split('-').map(Number);

function logEvent(state, text) {
  const line = `[Year ${state.year}] ${text}`;
  state.log.push(line);
  if (state.log.length > 300) state.log.shift();
  console.log(line);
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
  return Math.max(1, s);
}

function dropRelations(state, id) {
  for (const key of [...state.alliances.keys()]) if (pairIds(key).includes(id)) state.alliances.delete(key);
  for (const key of [...state.wars]) if (pairIds(key).includes(id)) state.wars.delete(key);
  for (const key of [...state.trades]) if (pairIds(key).includes(id)) state.trades.delete(key);
}

// Find every border between two different nations
function scanBorders(state) {
  const { size, owner } = state;
  const edges = new Map(), any = [];
  const add = (a, b, i, j) => {
    const k = pairKey(a, b);
    if (!edges.has(k)) edges.set(k, []);
    edges.get(k).push(a < b ? [i, j] : [j, i]); // [tile of lower id, tile of higher id]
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

function newNation(state, rnd, religion, capital, gold) {
  const id = state.nations.length;
  const color = `hsl(${Math.floor(rnd() * 360)}, 65%, 55%)`;
  const flag = { c1: color, c2: pickFrom(rnd, FLAG_ALT), p: Math.floor(rnd() * 4) };
  const n = { id, name: uniqueName(rnd, state.usedNames, SYL_A, SYL_B, ''), color, flag, religion, capital, gold };
  n.canvas = makeCanvas((c, w, h) => drawFlag(c, w, h, flag), 60, 40);
  n.url = n.canvas ? n.canvas.toDataURL() : '';
  state.nations.push(n);
  return n;
}

// A region of a large nation breaks away and starts a war with its former ruler
function revolt(world, state, parent) {
  const { owner, religion, size } = state, rnd = Math.random;
  let seed = -1;
  for (let t = 0; t < 300; t++) {
    const i = Math.floor(rnd() * size * size);
    if (owner[i] === parent.id) { seed = i; break; }
  }
  if (seed < 0) return;
  const faith = rnd() < 0.3 ? Math.floor(rnd() * RELIGION_COUNT) : parent.religion;
  const rebel = newNation(state, rnd, faith, { x: seed % size, y: (seed / size) | 0 }, Math.max(0, parent.gold) / 2);
  parent.gold -= rebel.gold;
  const target = Math.floor(parent.tiles * (0.3 + rnd() * 0.15));
  const queue = [seed], seen = new Set([seed]);
  let count = 0;
  while (queue.length && count < target) {
    const i = queue.shift();
    owner[i] = rebel.id; religion[i] = faith; count++;
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (!seen.has(j) && owner[j] === parent.id) { seen.add(j); queue.push(j); }
    }
  }
  rebel.pop = parent.pop * count / Math.max(1, parent.tiles);
  parent.pop -= rebel.pop;
  addCity(world, state, rebel.capital.x, rebel.capital.y, 2);
  state.wars.add(pairKey(parent.id, rebel.id));
  logEvent(state, `Revolution in ${parent.name}: ${rebel.name} breaks away with ${count} tiles`);
}

function mergeNations(state, a, b) {
  const { nations, owner } = state;
  const [big, small] = nations[a].tiles >= nations[b].tiles ? [nations[a], nations[b]] : [nations[b], nations[a]];
  for (let i = 0; i < owner.length; i++) if (owner[i] === small.id) owner[i] = big.id;
  big.gold += Math.max(0, small.gold);
  big.pop += small.pop;
  small.tiles = 0; small.dead = true;
  dropRelations(state, small.id);
  logEvent(state, `${small.name} merges into ${big.name}`);
}

function stepEvents(world, state) {
  const rnd = Math.random;
  const { nations, religions, owner, religion, size } = state;
  const { edges, any } = scanBorders(state);

  // Fallen nations and lost capitals
  for (const n of nations) {
    if (n.tiles === 0 && !n.dead) { n.dead = true; logEvent(state, `${n.name} has fallen`); dropRelations(state, n.id); }
    if (n.tiles > 0 && owner[n.capital.y * size + n.capital.x] !== n.id && any[n.id] !== undefined) {
      const i = any[n.id];
      n.capital = { x: i % size, y: (i / size) | 0 };
      addCity(world, state, n.capital.x, n.capital.y, 2);
    }
  }

  // Religion spreads across borders (nations convert when most tiles change)
  for (let k = 0; k < 6000; k++) {
    const i = Math.floor(rnd() * size * size);
    if (owner[i] < 0) continue;
    const [dx, dy] = DIRS[Math.floor(rnd() * 4)];
    const x = (i % size) + dx, y = ((i / size) | 0) + dy;
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const j = y * size + x;
    if (owner[j] < 0 || religion[j] === religion[i]) continue;
    if (rnd() < 0.1) religion[j] = religion[i];
  }

  // War declarations: neighbors only, more likely between different faiths
  for (const [key, list] of edges) {
    if (state.wars.has(key) || state.alliances.has(key)) continue;
    const [a, b] = pairIds(key), na = nations[a], nb = nations[b];
    let p = 0.0025 * (na.religion !== nb.religion ? 2.5 : 1) * (state.trades.has(key) ? 0.4 : 1);
    if (list.length < 8) p *= 0.3;
    if (rnd() >= p) continue;
    const [att, def] = rnd() < 0.5 ? [na, nb] : [nb, na];
    state.wars.add(key);
    state.trades.delete(key);
    logEvent(state, `${att.name} declares war on ${def.name}` + (na.religion !== nb.religion ? ' (religious conflict)' : ' (border dispute)'));
  }

  // Fighting: border tiles flip toward the stronger side
  for (const key of [...state.wars]) {
    const [a, b] = pairIds(key), na = nations[a], nb = nations[b];
    const list = edges.get(key);
    if (!list || na.tiles === 0 || nb.tiles === 0 || rnd() < 0.008) {
      state.wars.delete(key);
      if (na.tiles && nb.tiles) logEvent(state, `${na.name} and ${nb.name} make peace`);
      continue;
    }
    const sa = support(state, a), sb = support(state, b), pa = sa / (sa + sb);
    for (const [ia, ib] of list) {
      if (rnd() > 0.08) continue;
      if (rnd() < pa) { owner[ib] = a; if (rnd() < 0.5) religion[ib] = religion[ia]; }
      else { owner[ia] = b; if (rnd() < 0.5) religion[ia] = religion[ib]; }
    }
    na.gold -= 60; nb.gold -= 60;
    na.pop *= 0.996; nb.pop *= 0.996; // war deaths // war is expensive
  }

  // Alliances: more likely between neighbors of the same faith
  for (const [key] of edges) {
    if (state.wars.has(key) || state.alliances.has(key)) continue;
    const [a, b] = pairIds(key);
    let p = 0.003 * (nations[a].religion === nations[b].religion ? 3 : 0.5) * (state.trades.has(key) ? 2 : 1);
    if (rnd() < p) { state.alliances.set(key, state.year); logEvent(state, `${nations[a].name} and ${nations[b].name} form an alliance`); }
  }
  for (const key of [...state.alliances.keys()]) {
    if (rnd() < 0.0015) {
      const [a, b] = pairIds(key);
      state.alliances.delete(key);
      logEvent(state, `The alliance of ${nations[a].name} and ${nations[b].name} ends`);
    }
  }

  // Trade: neighbors not at war swap their main products and both earn gold
  for (const [key] of edges) {
    if (state.wars.has(key) || state.trades.has(key) || rnd() >= 0.01) continue;
    const [a, b] = pairIds(key);
    state.trades.add(key);
    logEvent(state, `${nations[a].name} and ${nations[b].name} start trading (${nations[a].industry} for ${nations[b].industry})`);
  }
  for (const key of [...state.trades]) {
    const [a, b] = pairIds(key), na = nations[a], nb = nations[b];
    if (!na.tiles || !nb.tiles) { state.trades.delete(key); continue; }
    const bonus = 4 + (na.tiles + nb.tiles) * 0.01;
    na.gold += bonus; nb.gold += bonus;
    if (rnd() < 0.001) { state.trades.delete(key); logEvent(state, `Trade between ${na.name} and ${nb.name} collapses`); }
  }

  // Revolution: big nations that are broke or at war can split
  for (const n of nations) {
    if (n.tiles < 1000 || nations.length >= MAX_NATIONS) continue;
    const p = 0.0004 + (n.gold < 0 ? 0.01 : 0) + (atWar(state, n.id) ? 0.001 : 0);
    if (rnd() < p) { revolt(world, state, n); break; }
  }

  // Plague
  for (const n of nations) {
    if (n.tiles > 0 && rnd() < 0.0006) { n.pop *= 0.8; logEvent(state, `Plague strikes ${n.name}`); }
  }

  // Merger: long-time allies of the same faith can unite
  for (const [key, start] of [...state.alliances]) {
    const [a, b] = pairIds(key);
    if (state.year - start >= 80 && nations[a].religion === nations[b].religion && rnd() < 0.004) { mergeNations(state, a, b); break; }
  }

  updateStats(world, state, false);
  for (const n of nations) {
    if (n.tiles > 0 && n.lastFaith !== undefined && n.lastFaith !== n.religion)
      logEvent(state, `${n.name} converts to ${religions[n.religion].name}`);
    n.lastFaith = n.religion;
  }
}
