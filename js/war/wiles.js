// ---- wiles of war ----
// What armies do besides standing in line and marching at each other (simulation, no DOM; called from stepCorps in corps.js, stepWarEffects in war.js):
//  ambush     an army hides deep in a wood (`c.wait.kind` 'wood') or behind a mountain ('hill') near the enemy and falls on him when he comes close
//  entrenched it digs in on open ground and lets the enemy come ('camp')
//  raiders    a small band (`c.raid`) goes through the woods to an army or a village of the enemy, strikes, is gone again, and strikes somewhere else
//  fire       an army that knows of an enemy in a wood sets the wood on fire (`burnThemOut`); fire hurts whoever stands in it (`fireToll`), friend or foe
// Nobody notices an army deep in a wood or behind a mountain before he is close to it (`noticeRange`): hidden armies are not counted when the enemy shares out
// his troops, and who is seen by nobody is attacked by nobody.
// Fields of a corps (plain data, all may be missing): wait {kind, x, y, foe, since (null = on its way there), until}, pounce {to (corps), until, from},
// raid {kind, x, y (hiding place), tx, ty | to (corps), phase: 'go' | 'lurk' | 'strike' | 'away', hits, until, at}, flee {x, y, until}, hid (1 = nobody sees it), wileYear.
const WILE_CHANCE = 0.12, WILE_REST = 26, RAIDS_MAX = 10; // chance a year that a free army at the front thinks of something, years between two such ideas, bands in the whole world
const HIDDEN = (c) => !!c.wait && c.wait.since != null && c.wait.kind !== 'camp';
const WILY = (c) => !!(c.wait || c.pounce || c.raid || c.flee);
function dropWiles(c) { c.wait = c.pounce = c.flee = null; if (c.raid) c.raid = null; }

// How deep in a living wood a place is: how many of the 9 tiles round it are woods (0 when it is not in a wood itself)
function woodDepth(world, state, x, y) {
  const N = world.size, X = Math.floor(x), Y = Math.floor(y); if (X < 1 || Y < 1 || X >= N - 1 || Y >= N - 1) return 0;
  const wood = (i, j) => world.tiles[j][i] === T.FOREST && world.dens[j * N + i] - (state.loss.get(j * N + i) || 0) > 45; if (!wood(X, Y)) return 0;
  let n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (wood(X + i, Y + j)) n++; return n;
}
// Does a mountain stand between two places? Who stands on one himself looks over it
function behindHill(world, x0, y0, x1, y1) {
  const high = (x, y) => world.tiles[clamp(Math.floor(y), 0, world.size - 1)][clamp(Math.floor(x), 0, world.size - 1)] === T.MOUNTAIN; if (high(x0, y0) || high(x1, y1)) return false;
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5); for (let k = 1; k < n; k++) if (high(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)) return true; return false;
}
// From how far away (tiles) the army `by` notices the army `who`
function noticeRange(world, state, who, by) {
  if (who.fight || who.burning === state.year || who.burning === state.year - 1) return 99;
  const d = woodDepth(world, state, who.x, who.y), still = HIDDEN(who) || (who.raid && who.raid.phase === 'lurk'); let r = 99;
  if (d >= 7) r = still ? 1.7 : 3.2; else if (d >= 4) r = still ? 2.6 : 4.8;
  if (r > 2 && behindHill(world, by.x, by.y, who.x, who.y)) r = Math.min(r, still ? 2.2 : 3.8);
  return who.raid ? Math.min(r, 4.5) : r; // (a band is small)
}
// Which armies nobody knows of this year (their enemies do not count them, see corpsNear)
function markHidden(world, state) { for (const c of state.corps) c.hid = !c.fight && (HIDDEN(c) || (c.raid && c.raid.phase !== 'strike') || woodDepth(world, state, c.x, c.y) >= 8) ? 1 : 0; }

const foesOf = (state, id, list) => list.filter(o => o.nation !== id && o.mode === 'march' && !o.raid && state.wars.has(pairKey(id, o.nation)));
function nearestFoe(state, c, r) { let b = null, bd = r; for (const o of state.corps) { if (o.dead || o.nation === c.nation || o.mode === 'home' || o.mode === 'transfer' || !state.wars.has(pairKey(c.nation, o.nation))) continue; const d = Math.hypot(o.x - c.x, o.y - c.y); if (d < bd) { bd = d; b = o; } } return b; }

// Armies at the front have ideas (called from stepCorps for every nation at war; `mine` = its corps)
function planWiles(world, state, n, mine, plan, fld) {
  const rnd = Math.random, N = world.size, { owner } = state, foes = foesOf(state, n.id, state.corps); if (!foes.length) return;
  const busy = mine.filter(c => c.wait || c.pounce).length; let room = Math.ceil(mine.length * 0.5) - busy;
  const good = (x, y) => { const i = y * N + x, o = owner[i]; return !isWater(world, x, y) && !world.river[i] && !corpsBlocked(state, { nation: n.id }, x, y) && fld.dist[i] >= 0 && fld.foreign[i] <= 3 && (o < 0 || o === n.id || state.wars.has(pairKey(n.id, o))); };
  for (const c of mine) {
    if (c.fight || c.mode !== 'march' || c.sortie || WILY(c) || c.troops < 60 || (c.engines && c.crew) || state.year - (c.wileYear ?? -99) < WILE_REST || Math.hypot(c.tx - c.x, c.ty - c.y) > 12 || rnd() > WILE_CHANCE * GOD.wiles) continue;
    let foe = null, fd = 17; for (const o of foes) { const d = Math.hypot(o.x - c.x, o.y - c.y); if (d < fd) { fd = d; foe = o; } } if (!foe) continue; c.wileYear = state.year;
    if (c.troops >= 220 && rnd() < 0.5 && sendRaiders(world, state, n, c, foe, fld)) continue; if (room <= 0) continue;
    // a place to hide: deep in a wood, or on passable ground close behind a mountain, near the way between the two armies but not under the enemy's nose
    const odds = c.troops / Math.max(1, foe.troops); let wood = null, hill = null; const X = Math.floor(c.x), Y = Math.floor(c.y);
    for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
      const x = X + dx, y = Y + dy; if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue; const t = world.tiles[y][x]; if (t < T.BEACH || t === T.MOUNTAIN) continue; const df = Math.hypot(x + 0.5 - foe.x, y + 0.5 - foe.y); if (df < 3.4 || df > 10) continue;
      const v = Math.hypot(dx, dy) * 0.6 + df + rnd() * 2; if (t === T.FOREST) { if ((!wood || v < wood[0]) && good(x, y) && woodDepth(world, state, x, y) >= 8) wood = [v, x, y]; }
      else if ((!hill || v < hill[0]) && good(x, y) && behindHill(world, foe.x, foe.y, x + 0.5, y + 0.5) && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([a, b]) => world.tiles[y + b][x + a] === T.MOUNTAIN)) hill = [v, x, y];
    }
    const t = world.tiles[Y][X], open = (t === T.PLAIN || t === T.DESERT || t === T.SNOW) && good(X, Y) && !townMask(state).at.has(Y * N + X), kind = pickWeighted([['none', 0.8], ['wood', wood ? 3.2 : 0], ['hill', hill ? 4 : 0], ['camp', open ? (odds < 0.9 ? 1.5 : 0.5) + (plan === 'hold' ? 1.6 : 0) : 0]]); if (kind === 'none') continue;
    const q = kind === 'wood' ? wood : kind === 'hill' ? hill : [0, X, Y]; c.wait = { kind, x: q[1] + 0.5, y: q[2] + 0.5, foe: foe.nation, since: null, until: 0 }; c.front = undefined; c.route = null; room--;
  }
}
// A band of 40-260 picked men leaves its army
function sendRaiders(world, state, n, c, foe, fld) {
  if (state.corps.filter(o => o.raid).length >= RAIDS_MAX || state.corps.some(o => o.raid && o.home === c.home && o.nation === c.nation)) return false;
  const den = lairNear(world, state, n.id, foe.x, foe.y, 8, fld); if (!den) return false; const men = clamp(c.troops * (0.12 + Math.random() * 0.08), 60, 260);
  c.troops -= men; const b = { stuck: 0, id: corpsId++, nation: c.nation, ref: c.ref, enemy: foe.nation, x: c.x, y: c.y, troops: men, tx: den[0], ty: den[1], home: c.home, mode: 'march', fight: null, fx: c.fx, fy: c.fy, born: state.year - 20, raid: { x: den[0], y: den[1], to: foe, phase: 'go', hits: 0, until: state.year + 170, at: state.year } };
  state.corps.push(b); return true;
}
// A hiding place in the woods near a point, 2.6 to `r` tiles from it, on ground from which one can still get home
function lairNear(world, state, id, px, py, r, fld, notX = -9, notY = -9) {
  const N = world.size; let best = null, bv = 1e9; for (let y = Math.max(1, Math.floor(py - r)); y <= Math.min(N - 2, py + r); y++) for (let x = Math.max(1, Math.floor(px - r)); x <= Math.min(N - 2, px + r); x++) {
    const i = y * N + x, d = Math.hypot(x + 0.5 - px, y + 0.5 - py); if (world.tiles[y][x] !== T.FOREST || d < 2.6 || d > r || world.river[i] || fld.dist[i] < 0 || fld.foreign[i] > 6 || state.fires.has(i) || Math.hypot(x + 0.5 - notX, y + 0.5 - notY) < 2) continue;
    const v = d + Math.random() * 3; if (v < bv && woodDepth(world, state, x, y) >= 6 && !corpsBlocked(state, { nation: id }, x, y)) { bv = v; best = [x + 0.5, y + 0.5]; }
  } return best;
}

// What an army with a plan of its own does this year: sets its goal (tx, ty). Called before it marches; returns false when it is free again
function stepWile(world, state, c, fld) {
  const rnd = Math.random, year = state.year, near = nearestCityName, name = (id) => state.nations[id].name, there = (x, y) => Math.hypot(c.x - x, c.y - y);
  if (c.flee) { if (year > c.flee.until || there(c.flee.x, c.flee.y) < 0.8) c.flee = null; else { c.tx = c.flee.x; c.ty = c.flee.y; return true; } }
  if (c.raid) return stepRaid(world, state, c, fld);
  if (c.pounce) {
    const o = c.pounce.to; if (!o || o.dead || o.mode === 'home' || year > c.pounce.until || !state.wars.has(pairKey(c.nation, o.nation)) || state.nations[o.nation] !== o.ref) { c.pounce = null; return false; }
    c.tx = o.x; c.ty = o.y; return true;
  }
  const W = c.wait; if (!W) return false;
  if (!state.wars.has(pairKey(c.nation, W.foe))) { c.wait = null; return false; }
  c.tx = W.x; c.ty = W.y; const o = nearestFoe(state, c, 10); if (o) { const d = Math.hypot(o.x - c.x, o.y - c.y) || 1; c.nx = (o.x - c.x) / d; c.ny = (o.y - c.y) / d; }
  if (W.since === null) {
    if (there(W.x, W.y) < 0.8) { W.since = year; W.until = year + 28 + Math.floor(rnd() * (W.kind === 'camp' ? 70 : 45)); if (c.troops >= 150 && rnd() < 0.7) logEvent(state, W.kind === 'camp' ? `${name(c.nation)} digs in near ${near(state, c.x, c.y)} and waits for ${name(W.foe)}` : `${name(c.nation)} hides an army ${W.kind === 'wood' ? 'in the woods' : 'behind the mountains'} near ${near(state, c.x, c.y)}`); }
    else if (year - c.wileYear > 30) { c.wait = null; return false; } return true;
  }
  if (W.kind !== 'camp' && o && !o.raid) { // the moment to burst out: he is close, or busy with somebody else
    const d = Math.hypot(o.x - c.x, o.y - c.y), odds = c.troops / Math.max(1, o.troops);
    if ((d <= 4.2 && odds > 0.4) || (year - W.since > 6 && d <= 9 && ((o.fight && rnd() < 0.3) || (odds > 0.7 && rnd() < 0.09)))) { spring(world, state, c, o, W.kind); return true; }
  }
  if (year >= W.until) { c.wait = null; return false; } return true;
}
// Field works in a bow before an army that digs in, its back open (drawn like all field works, see stepCamps)
function ringWorks(world, state, c) {
  const r = clamp(1.1 + Math.sqrt(c.troops) * 0.022, 1.3, 2.6), a0 = Math.atan2(c.ny, c.nx), pts = []; for (let k = -6; k <= 6; k++) { const a = a0 + k * 0.24, x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r; if (isWater(world, Math.floor(x), Math.floor(y))) { if (pts.length >= 14) break; pts.length = 0; continue; } pts.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100); }
  if (pts.length < 10) return null; const m = (pts.length >> 2) * 2; return { kind: 'line', ring: true, nation: c.nation, ref: c.ref, enemy: c.wait.foe, x: pts[m], y: pts[m + 1], nx: c.nx, ny: c.ny, pts, born: state.year, seen: state.year };
}
function spring(world, state, c, o, from) { c.pounce = { to: o, until: state.year + 14, from }; c.wait = null; c.route = null; }

// Raiders: through the woods to a hiding place, lie still, strike, away to the next one
function stepRaid(world, state, c, fld) {
  const R = c.raid, year = state.year, rnd = Math.random, foe = R.to && !R.to.dead && R.to.mode === 'march' && state.nations[R.to.nation] === R.to.ref && state.wars.has(pairKey(c.nation, R.to.nation)) ? R.to : null;
  if (year > R.until || c.troops < 20 || R.hits >= 5) { c.raid = null; c.mode = 'home'; c.hroute = null; return false; }
  if (!foe || Math.hypot(foe.x - R.x, foe.y - R.y) > 11) { // its prey has gone: another one within reach, or home
    let b = null, bd = 22; for (const o of foesOf(state, c.nation, state.corps)) { const d = Math.hypot(o.x - c.x, o.y - c.y); if (d < bd) { bd = d; b = o; } } const den = b && lairNear(world, state, c.nation, b.x, b.y, 8, fld);
    if (!den) { c.raid = null; c.mode = 'home'; c.hroute = null; return false; } R.to = b; R.x = den[0]; R.y = den[1]; R.phase = 'go'; R.at = year; c.enemy = b.nation; c.route = null;
  }
  const d = Math.hypot(R.to.x - c.x, R.to.y - c.y), home = Math.hypot(R.x - c.x, R.y - c.y);
  if (R.phase === 'go' || R.phase === 'away') { c.tx = R.x; c.ty = R.y; if (home < 0.8) { R.phase = 'lurk'; R.at = year + 4 + Math.floor(rnd() * 14); } else if (year - R.at > 45) { R.until = 0; } return true; }
  if (R.phase === 'lurk') { c.tx = R.x; c.ty = R.y; if (year >= R.at && !R.to.fight && d < 10) { R.phase = 'strike'; R.at = year; c.route = null; } return true; }
  c.tx = R.to.x; c.ty = R.to.y; if (year - R.at > 16 || R.to.fight) slipAway(world, state, c, fld); return true;
}
function slipAway(world, state, c, fld) { const R = c.raid, den = lairNear(world, state, c.nation, R.to.x, R.to.y, 9, fld, R.x, R.y) || [R.x, R.y]; R.x = den[0]; R.y = den[1]; R.phase = 'away'; R.at = state.year; c.route = null; }
// The blow of a band: a short fight in which it kills some men and is gone (the fight itself runs like any other, see stepCorps)
function strikeRaid(world, state, c, o) {
  const rnd = Math.random, seen = o.wait && o.wait.kind === 'camp' ? 0.5 : 1, kill = Math.min(o.troops * 0.12, c.troops * (0.5 + rnd() * 0.5) * seen), lost = c.troops * (0.04 + rnd() * 0.12) / seen; c.raid.hits++;
  if (kill >= 15 && rnd() < 0.45) logEvent(state, `Raiders of ${state.nations[c.nation].name} fall on an army of ${state.nations[o.nation].name} near ${nearestCityName(state, o.x, o.y)} and vanish into the woods`);
  return { a: c, b: o, raid: true, start: state.year, dur: 5 + Math.floor(rnd() * 5), winner: c, loser: o, a0: c.troops, b0: o.troops, aEnd: c.troops - lost, bEnd: o.troops - kill, ta: 'raid', tb: 'line', left: o.troops - kill, x: (c.x + o.x) / 2, y: (c.y + o.y) / 2 };
}

// ----- fire as a weapon -----
// state.blazes: woods that were set on fire on purpose, { x, y, until }: the fire spreads fast there for a while (stepFires)
const BLAZE_R = 6.5, BLAZE_SPREAD = 0.2;
const blazeAt = (state, x, y) => (state.blazes || []).some(b => state.year < b.until && Math.hypot(b.x - x, b.y - y) < BLAZE_R);
function burnThemOut(world, state) {
  const N = world.size, rnd = Math.random; state.blazes = (state.blazes || []).filter(b => state.year < b.until); if (state.blazes.length >= 6 || state.fires.size > 250) return;
  for (const b of state.corps) { // b = the army in the wood
    if (b.dead || b.mode === 'home' || b.mode === 'transfer' || b.troops < 50 || rnd() > 0.5 || blazeAt(state, b.x, b.y) || woodDepth(world, state, b.x, b.y) < 5) continue;
    for (const a of state.corps) {
      if (a.dead || a === b || a.nation === b.nation || (a.fight && (a.fight !== b.fight || a.fight.raid)) || a.mode !== 'march' || a.raid || a.troops < 40 || !state.wars.has(pairKey(a.nation, b.nation))) continue; const d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 8 || d < 1.8) continue;
      const knows = d <= noticeRange(world, state, b, a) * (HIDDEN(b) ? 1.5 : 1) || b.raid && b.raid.hits > 0 || rnd() < 0.12; // (he has seen something move, or guesses)
      if (!knows || (a.fight && rnd() < 0.7) || rnd() > (world.moist && world.moist[Math.floor(b.y) * N + Math.floor(b.x)] > 0.62 ? 0.12 : 0.28) || woodDepth(world, state, a.x, a.y) >= 4 || state.corps.some(o => o !== b && !o.dead && (o.nation === a.nation || !state.wars.has(pairKey(a.nation, o.nation))) && Math.hypot(o.x - b.x, o.y - b.y) < 3)) continue; // (not with friends in there, nor when he stands in the same wood)
      const near = []; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const x = Math.floor(b.x) + i, y = Math.floor(b.y) + j; if (x < 0 || y < 0 || x >= N || y >= N || world.tiles[y][x] !== T.FOREST) continue; near.push([Math.hypot(x + 0.5 - a.x, y + 0.5 - a.y) + Math.hypot(i, j) * 1.2, y * N + x]); }
      near.sort((p, q) => p[0] - q[0]); let lit = 0; for (const [, i] of near.slice(0, 6)) { const had = state.fires.size; igniteTree(world, state, i); if (state.fires.size > had) { lit++; pushEffect(state, i % N + 0.5, ((i / N) | 0) + 0.5, 'volley', { shot: 'fire', from: [a.x, a.y], sound: lit === 1 ? 'bow' : '' }); } } if (!lit) continue;
      state.blazes.push({ x: b.x, y: b.y, until: state.year + 16 }); pushEffect(state, b.x, b.y, 'alert', { sound: 'cry' });
      logEvent(state, `${state.nations[a.nation].name} sets fire to the woods near ${nearestCityName(state, b.x, b.y)} where an army of ${state.nations[b.nation].name} hides`); break;
    }
  }
}
// Fire hurts soldiers: whoever stands in or beside burning woods loses men, hidden armies break cover, and who does not fight runs out of the wood
function fireToll(world, state) {
  const N = world.size; for (const c of state.corps) {
    if (c.dead) continue; let heat = 0; if (state.fires.size) { const X = Math.floor(c.x), Y = Math.floor(c.y); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (X + i >= 0 && Y + j >= 0 && X + i < N && Y + j < N && state.fires.has((Y + j) * N + X + i)) heat += i || j ? 1 : 3; }
    if (!heat) { if (c.scorched && state.year - (c.burning ?? 0) > 3) { if (c.scorched >= 40) logEvent(state, `${Math.round(c.scorched)} soldiers of ${state.nations[c.nation].name} perish in the burning woods near ${nearestCityName(state, c.x, c.y)}`); c.scorched = 0; } continue; }
    const k = 1 - Math.min(0.13, 0.016 * heat), was = c.troops; c.troops *= k; c.scorched = (c.scorched || 0) + was - c.troops; c.burning = state.year;
    const f = c.fight; if (f) { if (f.a === c) { f.a0 *= k; f.aEnd *= k; } else { f.b0 *= k; f.bEnd *= k; } if (f.loser === c) f.left *= k; continue; }
    if (c.wait && c.wait.kind !== 'camp') c.wait = null; if (c.raid && c.raid.phase === 'lurk') { c.raid.phase = 'away'; c.raid.at = state.year; }
    if (c.mode === 'march' && !c.pounce && (!c.flee || state.fires.has(Math.floor(c.flee.y) * N + Math.floor(c.flee.x)))) { let b = null, bv = 1e9; for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const x = Math.floor(c.x) + i, y = Math.floor(c.y) + j, t = y * N + x; if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1 || isWater(world, x, y) || world.river[t] || world.tiles[y][x] === T.MOUNTAIN || state.fires.has(t) || corpsBlocked(state, c, x, y)) continue; let v = Math.hypot(i, j) + (world.tiles[y][x] === T.FOREST ? 5 : 0); for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (state.fires.has((y + e) * N + x + a)) v += 2; if (v < bv) { bv = v; b = [x + 0.5, y + 0.5]; } } if (b) { c.flee = { x: b[0], y: b[1], until: state.year + 10 }; c.route = null; } }
  }
}
