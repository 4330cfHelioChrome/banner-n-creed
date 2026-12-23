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
};
const SEA_TACTICS = {
  line: { form: 'line', beats: ['ram', 'crescent'] },     // line of battle: broadsides
  cross: { form: 'cross', beats: ['line'] },              // across the enemy's bow
  board: { form: 'board', beats: ['cross', 'fire'] },     // alongside with grapples; a beaten war ship may be captured
  ram: { form: 'ram', beats: ['board', 'cross'] },
  fire: { form: 'fire', beats: ['line', 'crescent'] },    // a burning boat drifts into the enemy fleet
  crescent: { form: 'crescent', beats: ['ram', 'board'] },
};
const TACTIC_NAMES = { // as written in the event log (translated by i18n-log.js)
  wedge: 'wedge assault', flank: 'flank attack', feint: 'feigned retreat', ambush: 'ambush', night: 'night raid', encircle: 'encirclement', square: 'shield square',
  charge: 'cavalry charge', loose: 'skirmishing', cross: 'crossing the bow', board: 'boarding', ram: 'ramming', fire: 'fire ship', crescent: 'crescent fleet',
};
const tacticNote = (id) => (TACTIC_NAMES[id] ? ` [${TACTIC_NAMES[id]}]` : '');
function pickWeighted(list) { // [[value, weight], ...]
  let sum = 0; for (const e of list) sum += e[1];
  let r = Math.random() * sum; for (const e of list) if ((r -= e[1]) < 0) return e[0];
  return list[list.length - 1][0];
}
const tacticEdge = (set, mine, theirs) => (set[mine].beats.includes(theirs) ? 1.22 : 1) * (set[theirs].beats.includes(mine) ? 0.9 : 1);

// Land: the tactics of both corps and how much they are worth. home: the corps stands on its own land
function landTactics(world, state, a, b) {
  const tile = (c) => world.tiles[clamp(Math.floor(c.y), 0, world.size - 1)][clamp(Math.floor(c.x), 0, world.size - 1)];
  const own = (c) => state.owner[Math.floor(c.y) * world.size + Math.floor(c.x)] === c.nation;
  const mx = clamp(Math.floor((a.x + b.x) / 2), 0, world.size - 1), my = clamp(Math.floor((a.y + b.y) / 2), 0, world.size - 1), mid = world.tiles[my][mx];
  const choose = (c, o) => {
    const r = c.troops / Math.max(1, o.troops), t = tile(c), open = mid === T.PLAIN || mid === T.DESERT || mid === T.BEACH, rough = t === T.FOREST || t === T.MOUNTAIN || mid === T.FOREST, plan = (state.nations[c.nation].plan || {}).kind;
    return pickWeighted([['line', 2], ['wedge', r > 0.8 ? 1.6 : 0.5], ['flank', r > 0.6 ? 1.5 : 0.7], ['feint', open ? 1 : 0.4],
      ['ambush', rough && own(c) ? 4 : rough ? 1 : 0], ['night', r < 0.6 ? 2.4 : 0.2], ['encircle', r > 1.5 ? 3.2 + (plan === 'envelop' ? 2 : 0) : 0],
      ['square', r < 0.8 ? 1.8 + (plan === 'hold' ? 1.5 : 0) : 0.4], ['charge', open ? 1.5 : 0], ['loose', rough ? 1.6 : 0.3]]);
  };
  const ta = choose(a, b), tb = choose(b, a);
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
// The formation a corps keeps now
function corpsForm(state, c) {
  const f = c.fight; if (f) return (LAND_TACTICS[f.a === c ? f.ta : f.tb] || LAND_TACTICS.line).form;
  if (c.mode === 'stranded') return 'circle';
  if (c.mode === 'home' || c.mode === 'transfer' || c.sortie || Math.hypot(c.tx - c.x, c.ty - c.y) > 4) return 'column';
  if (!c.front) return 'block';
  const plan = (state.nations[c.nation].plan || {}).kind; return plan === 'focus' ? 'wedge' : plan === 'envelop' ? 'crescent' : plan === 'hold' ? 'wall' : 'line';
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
  formOut[0] = x; formOut[1] = y; return formOut;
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
  if (sh.kind === 'trade') return 'column';
  if (sh.mission || sh.invasion || sh.transfer) return 'wedge'; // the escorts cover the transport on both sides
  if (sh.hunt || sh.escortOf) return 'abreast';                 // a wide net
  return (sh.id || 0) % 3 === 1 ? 'wedge' : 'column';
}
