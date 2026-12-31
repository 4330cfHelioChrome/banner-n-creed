// ---- plans, formations and tactics ----
// Three things make a war more than two numbers meeting:
//  1. a nation at war follows a plan on land and one at sea for some decades (landPlan, seaPlan),
//  2. armies and fleets keep a formation that fits what they do (corpsForm, fleetForm: only looked at when drawing),
//  3. in a battle both sides choose a tactic (landTactics, seaTactics). It fits the ground and the odds, and some tactics beat others.
// Simulation code (Math.random is fine) except where it says "drawing": those functions are pure.

// what a tactic looks like (form) and which other tactics it beats
const LAND_TACTICS = {
  line: { form: 'line', beats: ['loose'] },
  wedge: { form: 'wedge', beats: ['line', 'encircle'] },              // a deep column breaks through the middle
  flank: { form: 'flank', beats: ['line', 'wedge'] },                 // one wing goes round the enemy's side
  feint: { form: 'feint', beats: ['wedge', 'charge'] },               // a feigned retreat, then the wings close
  ambush: { form: 'ambush', beats: ['charge', 'flank', 'line'] },     // hidden in the woods or among rocks until the enemy is close
  night: { form: 'loose', beats: ['encircle', 'line', 'square'] },    // a small army falls on a sleeping camp
  encircle: { form: 'crescent', beats: ['square', 'feint', 'line'] }, // the bigger army closes round the smaller one
  square: { form: 'square', beats: ['charge', 'flank'] },             // pikes and shields to all sides
  charge: { form: 'charge', beats: ['loose', 'line', 'night'] },      // cavalry over open ground
  loose: { form: 'loose', beats: ['square', 'wedge'] },               // skirmishers in broken ground
  works: { form: 'wall', beats: ['line', 'charge', 'wedge', 'loose', 'night'] }, // behind field works that were dug beforehand (wiles.js)
  raid: { form: 'loose', beats: [] },                                 // a small band strikes and is gone (wiles.js)
};
const SEA_TACTICS = {
  line: { form: 'line', beats: ['ram', 'crescent'] },     // line of battle: broadsides
  cross: { form: 'cross', beats: ['line'] },              // across the enemy's bow
  board: { form: 'board', beats: ['cross', 'fire'] },     // alongside with grapples; a beaten war ship may be captured
  ram: { form: 'ram', beats: ['board', 'cross'] },
  fire: { form: 'fire', beats: ['line', 'crescent'] },    // a burning boat drifts into the enemy fleet
  crescent: { form: 'crescent', beats: ['ram', 'board'] },
};
// The same for whole fleets (fleets.js). What each looks like is worked out by `seaShape`
const FLEET_TACTICS = {
  line: { beats: ['ring', 'board'] },                       // line of battle, broadside to broadside
  crane: { beats: ['line', 'cross', 'board', 'column'] },   // crane wing: a bow that closes round the enemy
  scales: { beats: ['crane', 'line', 'wheel'] },            // fish scales: a wedge that breaks through the middle
  cross: { beats: ['scales', 'line', 'column'] },           // across the enemy's bows
  ring: { beats: ['crane', 'ambush', 'wheel'] },            // back to back, no flank to turn
  wheel: { beats: ['line', 'board', 'column'] },            // a turning circle: ship after ship comes up, fires and makes room for the next
  lure: { beats: ['scales', 'board', 'cross'] },            // falls back before the enemy, then the wings close
  fire: { beats: ['ring', 'crane', 'line'] },               // burning ships drift into the enemy
  board: { beats: ['fire', 'cross'] },                      // alongside with grapples: ships are taken, not sunk
  ambush: { beats: ['column', 'line', 'scales'] },          // from behind a headland, on both sides of the enemy
  trap: { beats: ['column', 'line', 'scales'] },            // the same, with a bait that led him there
  column: { beats: [] },                                    // caught under way, still in line ahead
};
const TACTIC_NAMES = { // as written in the event log (translated by i18n-log.js)
  wedge: 'wedge assault', flank: 'flank attack', feint: 'feigned retreat', ambush: 'ambush', night: 'night raid', encircle: 'encirclement', square: 'shield square',
  charge: 'cavalry charge', loose: 'skirmishing', works: 'field works', raid: 'hit and run', cross: 'crossing the bow', board: 'boarding', ram: 'ramming', fire: 'fire ship', crescent: 'crescent fleet',
  crane: 'crane wing', scales: 'fish scales', ring: 'ring of ships', wheel: 'turning wheel', lure: 'lure and envelop', trap: 'baited trap',
};
const tacticNote = (id) => (TACTIC_NAMES[id] ? ` [${TACTIC_NAMES[id]}]` : '');
function pickWeighted(list) { // [[value, weight], ...]
  let sum = 0; for (const e of list) sum += e[1];
  let r = Math.random() * sum; for (const e of list) if ((r -= e[1]) < 0) return e[0];
  return list[list.length - 1][0];
}
const tacticEdge = (set, mine, theirs) => (set[mine].beats.includes(theirs) ? 1.22 : 1) * (set[theirs].beats.includes(mine) ? 0.9 : 1);

// Land: the tactics of both corps and how much they are worth. home: the corps stands on its own land
function landTactics(world, state, a, b, wantA = null, wantB = null) { // want: a tactic that is settled already (wiles.js)
  const tile = (c) => world.tiles[clamp(Math.floor(c.y), 0, world.size - 1)][clamp(Math.floor(c.x), 0, world.size - 1)];
  const own = (c) => state.owner[Math.floor(c.y) * world.size + Math.floor(c.x)] === c.nation;
  const mx = clamp(Math.floor((a.x + b.x) / 2), 0, world.size - 1), my = clamp(Math.floor((a.y + b.y) / 2), 0, world.size - 1), mid = world.tiles[my][mx];
  const choose = (c, o) => {
    const r = c.troops / Math.max(1, o.troops), t = tile(c), open = mid === T.PLAIN || mid === T.DESERT || mid === T.BEACH, rough = t === T.FOREST || t === T.MOUNTAIN || mid === T.FOREST, plan = (state.nations[c.nation].plan || {}).kind;
    return pickWeighted([['line', 2], ['wedge', r > 0.8 ? 1.6 : 0.5], ['flank', r > 0.6 ? 1.5 : 0.7], ['feint', open ? 1 : 0.4],
      ['ambush', rough && own(c) ? 4 : rough ? 1 : 0], ['night', r < 0.6 ? 2.4 : 0.2], ['encircle', r > 1.5 ? 3.2 + (plan === 'envelop' ? 2 : 0) : 0],
      ['square', r < 0.8 ? 1.8 + (plan === 'hold' ? 1.5 : 0) : 0.4], ['charge', open ? 1.5 : 0], ['loose', rough ? 1.6 : 0.3]]);
  };
  const ta = wantA || choose(a, b), tb = wantB || choose(b, a);
  return { ta, tb, ma: tacticEdge(LAND_TACTICS, ta, tb), mb: tacticEdge(LAND_TACTICS, tb, ta) };
}

// Sea: the same for two ships and the fleets round them. near(s) = friendly war ships close by
function seaTactics(state, a, b) {
  const near = (s) => { let n = 0; for (const o of state.ships) if (o !== s && !o.dead && o.kind === 'war' && o.nation === s.nation && Math.abs(o.x - s.x) <= 7 && Math.abs(o.y - s.y) <= 7) n++; return Math.min(4, n); };
  const na = near(a), nb = near(b);
  const choose = (s, n, m, o) => (o.kind === 'trade' ? pickWeighted([['line', 1], ['board', 3]]) : pickWeighted([['line', 2 + (s.type === 'galleon' ? 2 : 0)], ['cross', 1.4], ['board', (s.troops || 0) > (o.troops || 0) ? 2 : 0.8],
    ['ram', s.type === 'longship' ? 2.5 : 0.7], ['fire', m > n ? 2.4 : 0.8], ['crescent', n >= 2 ? 2.4 : 0]]));
  const ta = a.kind === 'trade' ? 'line' : choose(a, na, nb, b), tb = b.kind === 'trade' ? 'line' : choose(b, nb, na, a);
  return { ta, tb, ma: tacticEdge(SEA_TACTICS, ta, tb) * (1 + na * 0.12), mb: tacticEdge(SEA_TACTICS, tb, ta) * (1 + nb * 0.12) };
}

// Two fleets: r = how much stronger the first one is; want = what it has settled already (an ambush): then the other one is caught in its column
function fleetTactics(A, B, r, want = null) {
  const men = (Q) => Q.reduce((n, s) => n + (s.troops || 0), 0), choose = (Q, O, r) => {
    const n = Q.length; if (n === 1) return pickWeighted([['line', 2], ['ring', 1], ['fire', 0.5]]); const m = men(Q) / Math.max(1, men(O));
    return pickWeighted([['line', 1.3], ['crane', n >= 3 && r > 0.8 ? 2.4 + Math.min(2, r) : r > 1.5 ? 1.5 : 0.2], ['scales', r > 0.6 ? 1.9 : 1], ['cross', 1.3], ['ring', r < 0.75 ? 2.6 : 0.3], ['wheel', n >= 3 ? 1.6 : 0.3], ['lure', n >= 3 ? 1.5 : 0.3], ['fire', r < 1 ? 1.5 : 0.6], ['board', m > 1.2 ? 1.5 : 0.5]]);
  };
  return { ta: want || choose(A, B, r), tb: want ? (Math.random() < 0.7 ? 'column' : 'ring') : choose(B, A, 1 / r) };
}

// ---- plans of war ----
// Land: broad = the whole front, focus = the main blow at the enemy's weakest place, envelop = both ends of the front, hold = stand back and defend
// Sea: hunt = look for the enemy fleet, raid = prey on merchants, blockade = lie off the enemy's harbors, guard = stay near the own ports
const PLAN_TEXT = { broad: 'an advance on the whole front', focus: 'one great blow at the weakest point', envelop: 'an attack on both wings', hold: 'holding the line',
  hunt: 'hunting the enemy fleet', raid: 'raiding enemy merchants', blockade: 'blockading enemy harbors', guard: 'guarding its own coast' };
function warPlan(state, n, key, ratio) { // key: 'plan' (land) or 'seaPlan'
  const p = n[key]; if (p && p.until > state.year) return p.kind;
  const strong = ratio > 1.25, weak = ratio < 0.7;
  const kind = key === 'plan' ? pickWeighted([['broad', 2], ['focus', weak ? 1.5 : 2], ['envelop', strong ? 3 : weak ? 0.2 : 1], ['hold', weak ? 5 : strong ? 0.2 : 1]])
    : pickWeighted([['hunt', strong ? 3 : 1.5], ['raid', weak ? 2 : 1.2], ['blockade', strong ? 3 : weak ? 0.2 : 1], ['guard', weak ? 3 : 0.8]]);
  n[key] = { kind, until: state.year + 30 + Math.floor(Math.random() * 25) };
  if (!p || p.kind !== kind) logEvent(state, `${n.name} chooses its strategy: ${PLAN_TEXT[kind]}`);
  return kind;
}

// ---- formations (drawing) ----
// The formation a corps keeps now. On the march, in the line and at rest every corps has a habit of its own (by its number), so that not all look alike
const MARCHES = ['column', 'blocks', 'twin', 'guard', 'spear', 'van', 'files'], LINES = ['line', 'echelon', 'checker', 'double'], RESTS = ['block', 'checker', 'double', 'crescent'];
function corpsForm(state, c) {
  const f = c.fight; if (f) return (LAND_TACTICS[f.a === c ? f.ta : f.tb] || LAND_TACTICS.line).form;
  if (c.mode === 'stranded') return 'circle';
  if ((c.wait && c.wait.since != null && c.wait.kind !== 'camp') || (c.raid && c.raid.phase === 'lurk')) return 'lurk'; // lying among the trees
  if (c.wait && c.wait.since != null) return 'wall'; // behind field works
  if (c.pounce || (c.raid && c.raid.phase === 'strike')) return 'wedge';
  if (c.mode === 'home' || c.mode === 'transfer' || c.sortie || Math.hypot(c.tx - c.x, c.ty - c.y) > 4) return c.id % 7 === 6 && c.troops > 700 ? 'column' : MARCHES[c.id % 7]; // (files are too long for many men)
  if (!c.front) return RESTS[c.id % 4];
  const plan = (state.nations[c.nation].plan || {}).kind; return plan === 'focus' ? 'wedge' : plan === 'envelop' ? 'crescent' : plan === 'hold' ? 'wall' : LINES[c.id % 4];
}
// How far a man stands from his place in a plain line: u = where in the line (-1..1), p = how far the battle has gone (0..1, 0 outside of one),
// side = which wing goes round (1 or -1), half = half the width of the line (tiles). Returns [sideways, forward] in tiles, in the array it reuses.
const formOut = [0, 0], formEase = (p, a, b) => { const t = clamp((p - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function formShape(form, u, p, side, half, fight) {
  const a = Math.abs(u), s = Math.sign(u) || 1; let x = 0, y = 0;
  if (form === 'wedge') { const k = fight ? 1.1 : 0.45; y = (0.45 - a) * k; x = fight ? -u * half * 0.3 : 0; }
  else if (form === 'crescent') { const g = fight ? formEase(p, 0.05, 0.6) : 0.25; y = (a * a - 0.3) * 1.7 * g; x = u * 0.5 * g; }
  else if (form === 'flank') { const v = u * side; if (v > 0.3) { const g = formEase(p, 0.08, 0.5); x = side * (0.55 + (v - 0.3) * 0.3) * g; y = (0.5 + (v - 0.3) * 1.6) * g; } }
  else if (form === 'feint') { const back = formEase(p, 0.05, 0.3) * (1 - formEase(p, 0.45, 0.65)), g = formEase(p, 0.45, 0.75); y = -0.8 * back * (1 - a * 0.4) + a * a * 1.3 * g; x = s * a * 0.4 * back; }
  else if (form === 'ambush') { const g = formEase(p, 0.2, 0.45); if (a > 0.35) { x = s * (0.75 - 0.35 * g); y = -0.5 + 1.5 * g * a; } else y = -0.25 * (1 - g); }
  else if (form === 'charge') { y = 0.35 * formEase(p, 0, 0.12); x = -u * half * 0.12; }
  else if (form === 'echelon') y = u * side * Math.min(0.9, half * 0.5); // one wing leads, the rest follows step by step
  else if (form === 'checker') { const n = Math.max(3, Math.round(half * 2 / 0.62)), k = Math.min(n - 1, Math.floor((u + 1) / 2 * n)); y = k & 1 ? -0.42 : 0; x = (k - (n - 1) / 2) * 0.14; } // companies with room between them, every second one held back
  formOut[0] = x; formOut[1] = y; return formOut;
}
// The march. Place of a man (row r, c = files from the middle) behind the head of the column: [sideways, forward] in tiles; G, D = room of one man
const MARCH_COLS = { column: 6, blocks: 9, twin: 8, guard: 5, spear: 9, van: 6, files: 4 };
function marchPlace(form, r, c, rows, G, D) {
  let x = c * G, y = -r * D;
  if (form === 'blocks') y -= Math.floor(r / 6) * 0.34;                                       // companies one behind the other
  else if (form === 'twin') { x += (Math.sign(c) || 1) * 0.2; y -= Math.floor(r / 8) * 0.14; } // two columns with a lane between them
  else if (form === 'spear') y -= Math.abs(c) * 0.095;                                        // every rank bent like an arrowhead
  else if (form === 'van') y -= (r >= 4 ? 0.65 : 0) + (rows > 12 && r >= rows - 4 ? 0.65 : 0); // vanguard, main body, rearguard
  else y -= Math.floor(r / 5) * 0.12;
  formOut[0] = x; formOut[1] = y; return formOut;
}
const marchLength = (form, rows, D) => { const e = MARCH_COLS[form] - 1; let l = 0; for (const c of [0, e / 2]) l = Math.max(l, -marchPlace(form, Math.max(0, rows - 1), c, rows, 0, D)[1]); return l + D; };
// Rider q of n: never wider than the column itself (three small squares side by side in front of a narrow column made every army a T)
function marchRider(form, q, n, len) {
  let x, y; const two = (k, w) => { x = ((k % w) - (w - 1) / 2) * 0.17; return Math.floor(k / w); }, half = Math.ceil(n / 2);
  if (form === 'guard') { const k = q >> 1; x = (q & 1 ? 1 : -1) * 0.46; y = 0.1 - k * Math.max(0.24, Math.min(0.6, len / Math.max(1, half))); }     // on both sides along the foot
  else if (form === 'files') y = -len - 0.35 - two(q, 2) * 0.28;                                                                                        // behind them
  else if (form === 'blocks') y = q < half ? 0.32 + two(q, 4) * 0.28 : -len - 0.35 - two(q - half, 4) * 0.28;                                          // half before, half behind
  else if (form === 'twin') { y = -len - 0.35 - two(q, 4) * 0.28; }
  else if (form === 'spear') { y = 0.34 + two(q, 4) * 0.27; y -= Math.abs(x) * 0.9; }                                                                    // the point of the spear
  else y = (form === 'van' ? 0.75 : 0.32) + two(q, 3) * 0.28;
  formOut[0] = x; formOut[1] = y; return formOut;
}
function marchGun(form, q, len, horses) { // two abreast at the end, or in the lane between two columns
  if (form === 'twin') { formOut[0] = 0; formOut[1] = -0.7 - q * 0.6; return formOut; }
  const back = form === 'files' ? Math.ceil(horses / 2) * 0.28 + 0.2 : form === 'blocks' ? Math.ceil(horses / 8) * 0.28 + 0.2 : 0; formOut[0] = ((q & 1) - 0.5) * 0.4; formOut[1] = -len - 0.5 - back - (q >> 1) * 0.45; return formOut;
}
// Places in a hollow square or a ring: man q of n, rows of `gap` tiles. Returns [sideways, forward]
function ringPlace(form, q, n, gap) {
  const rows = 3, per = Math.max(8, Math.ceil(n / rows)), r = Math.floor(q / per), t = (q % per) / per, R = per * gap / (form === 'circle' ? 6.283 : 8) - r * gap * 1.1;
  if (form === 'circle') { const an = t * 6.283; formOut[0] = Math.cos(an) * R; formOut[1] = Math.sin(an) * R; return formOut; }
  const e = Math.floor(t * 4), v = (t * 4 - e) * 2 - 1; // the four sides
  formOut[0] = e === 0 ? v * R : e === 1 ? R : e === 2 ? -v * R : -R; formOut[1] = e === 0 ? R : e === 1 ? -v * R : e === 2 ? -R : v * R; return formOut;
}
// How a war ship and its escorts sail when they are not fighting
function fleetForm(state, sh) {
  if (sh.fleet && sh.fleet.ships.length > 1) return fleetMarch(sh.fleet);
  if (sh.kind === 'trade') return 'column';
  if (sh.mission || sh.invasion || sh.transfer) return 'wedge'; // the escorts cover the transport on both sides
  if (sh.hunt || sh.escortOf) return 'abreast';                 // a wide net
  return (sh.id || 0) % 3 === 1 ? 'wedge' : 'column';
}
// How many escorts are drawn beside a ship
const escortsOf = (sh) => (sh.river ? 0 : (sh.kind === 'trade' ? 0 : 1) + ((sh.id || 0) % 3));
// The formation of a whole fleet under way
const SEA_MARCHES = ['column', 'wedge', 'twin', 'echelon', 'abreast'];
function fleetMarch(F) { return F.phase === 'muster' || F.hid ? 'twin' : F.pounce ? 'wedge' : F.chase ? 'column' : ((k) => (k === 'column' && F.ships.length > 4 ? 'twin' : k))(SEA_MARCHES[F.id % 5]); } // (a long line ahead would reach over half a sea)
// Place of hull q of n (0 = the flag ship): [sideways, behind] in tiles along the course the flag ship sailed
function marchShip(form, q, n) {
  if (!q) { formOut[0] = formOut[1] = 0; return formOut; } const s = q & 1 ? 1 : -1, k = (q + 1) >> 1, tier = Math.floor((k - 1) / 5), p = (k - 1) % 5 + 1; let x = 0, y = 0;
  if (form === 'twin') { x = q & 1 ? 1.5 : 0; y = (q >> 1) * 2.1; }                    // two lines side by side
  else if (form === 'wedge') { x = s * (p * 1.25 - tier * 0.6); y = p * 1.35 + tier * 2.6; } // an arrowhead, a second one inside it when they are many
  else if (form === 'echelon') { const e = q % 9, t = Math.floor(q / 9); x = e * 1.25 - t * 1.4; y = e * 1.35 + t * 2.4; } // wild geese: one long slanting line
  else if (form === 'abreast') { x = s * p * 1.6; y = p * 0.12 + tier * 2.4; }
  else { x = (q & 1 ? 0.35 : -0.35); y = q * 1.75; }                                    // line ahead
  formOut[0] = x; formOut[1] = y; return formOut;
}
// Place of hull q of n (from the left wing to the right one) in a battle of fleets, seen from its own side: [sideways, forward, heading (0 = bow toward the enemy, half pi = broadside)],
// p = how far the battle has gone, sd = 1 or -1 (which way round), g = how far the enemy's line is, e = half its width (wings reach round it)
const seaOut = [0, 0, 0];
function seaShape(form, q, n, p, sd, g, e = 0) {
  const rows = n > 18 ? 3 : n > 9 ? 2 : 1, per = Math.ceil(n / rows), row = q % rows, c = Math.floor(q / rows), G = 1.95, half = (per - 1) / 2 * G, u = per > 1 ? c / (per - 1) * 2 - 1 : 0, a = Math.abs(u), side = Math.PI / 2 * sd, E = (f, t) => formEase(p, f, t); let x = u * half, y = -row * 1.5, h = side;
  const bow = (open) => { const w = Math.max(half * (1 - 0.25 * open), n > 6 ? (e + 1.9) * open : 0), D = Math.min(w * 1.05, 6) * open; x = u * w * (1 + row * 0.12); y = (u * u - 0.25) * D - row * 1.45; h = Math.atan2(1, w > 0.1 ? 2 * u * D / w : 0) * sd; if (sd < 0) h = Math.atan2(-1, w > 0.1 ? -2 * u * D / w : 0); };
  if (form === 'line') x += (p - 0.5) * 2 * sd;
  else if (form === 'cross') { x += (E(0, 0.9) - 0.5) * Math.min(6, half * 1.5) * sd; y += 0.4; }
  else if (form === 'crane') bow(0.3 + 0.7 * E(0.03, 0.4));
  else if (form === 'scales' || form === 'wedge') { const r = Math.floor(Math.sqrt(q)), k = q - r * r - r; x = k * 1.3; y = -r * 1.75 + E(0.1, 0.7) * (g + 3.4); h = 0; }
  else if (form === 'ring' || form === 'wheel') {
    const two = n > 12 ? 2 : 1, m = Math.ceil(n / two), o = q % two, R = Math.max(1.25, m * G / 6.283) - o * 1.7, t = (Math.floor(q / two) + o * 0.5) / m * 6.283 + (form === 'wheel' ? sd * p * 6.283 * Math.min(1.5, 20 / (m * G)) : 0), T = R + o * 1.7;
    x = Math.sin(t) * R; y = Math.cos(t) * R - T * (form === 'wheel' ? 0.85 : 0.75); h = t + side;
  } else if (form === 'lure') { const back = E(0, 0.28) * (1 - E(0.42, 0.62)); bow(0.15 + 0.85 * E(0.42, 0.72)); y -= 3.4 * back; if (back > 0.25 && p < 0.42) h = Math.PI; }
  else if (form === 'ambush' || form === 'trap') { // both wings along the enemy's column, a few ships across his bows
    const s = u < 0 ? -1 : 1, on = E(0.02, 0.35); if (n > 5 && a < 0.28) { y = -0.2 - row * 1.4; x = u * half * 1.2; }
    else { x = s * (2.5 + row * 1.35 + (1 - on) * 3.2); y = (g - 0.4) * on + a * half * 1.7 - (1 - on) * 2.2; h = s > 0 ? 0 : -0.001; }
  } else if (form === 'board') { x *= 0.92; y += E(0.08, 0.3) * (g - 1.05); }
  else if (form === 'column') { x = (q & 1 ? 0.7 : -0.7); y = -(q >> 1) * 2.1; h = 0; }
  seaOut[0] = x; seaOut[1] = y; seaOut[2] = h; return seaOut;
}
