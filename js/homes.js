// ---------- Homes: the stages in the life of a house (render-only) ----------
// The simulation notes for every tile of a town when it was built up, left or burnt (`c.homes`, realm.js). Here each house, garden, tree
// and street makes something of its own of that: built from pegs and beams, worn out and boarded up, fallen in, a heap with weeds, torn
// down for its timber, or done up behind a scaffold. In a living town a few houses are always being renewed as well, in a new look.
// `stage(c, item)` = what to draw | look * 16. Pure functions of the state and the place (never Math.random), so all zoom levels agree.
const Homes = (() => {
  const { h2, box, line, dot, flat, mound, soft, pt, frame, mul, MAT } = Pix3D, A = 64; // (TOWN_ART, defined after this file)
  const NONE = 0, WHOLE = 1, BURNT = 2, WORN = 3, FALLEN = 4, HEAP = 5, WEEDS = 6, SITE = 7, FRAME = 8, SCAFFOLD = 9, DOWN = 10, BARE = 11, SPARS = 12, POLES = 13; // the last three: given up before it was finished (a building site or a frame left to the weather, a frame that has fallen in, a house whose scaffold was never taken down); BARE and SPARS keep how far it was built (0-3 site, 4-7 frame) where others keep the look
  // Pictures are made again only every STEP years (more at high speed), each tile at its own moment, by the clock all pictures share (WoodView)
  const STEP = 12; let pace = 1;
  // Every town and village has a clock of its own: the year its pictures show. Far away a town is painted again only now and then (townmini.js), so
  // its clock lies some decades behind; whoever zooms in sees the town just as it was from afar, and only then it catches up, house by house (`wind`,
  // called when a newer picture is begun). Before this a ruin that was still there from afar was gone when one came close
  const clocks = new WeakMap(); let live = false, winds = 0, was = new Map(); // was: the clocks before they were wound, as long as the pictures on the screen are still the old ones (WoodView.past)
  const yearOf = (c) => (live ? WoodView.year : mine && src(c) === mine ? mineYear : Math.min(WoodView.year, (WoodView.back ? was.get(src(c)) : undefined) ?? clocks.get(src(c)) ?? WoodView.year));
  const wind = (c, first = false, y = WoodView.year, plan, note) => { const o = src(c); if (first && clocks.has(o)) return; TownPlan.adopt(c, plan); if (WoodView.split && !wasNotes.has(o) && notes.has(o)) wasNotes.set(o, notes.get(o)); keep(o, note || noteNow(c)); if (clocks.get(o) !== y) { if (WoodView.split && !was.has(o)) was.set(o, clocks.get(o)); clocks.set(o, y); winds++; } }, settled = () => { was.clear(); wasNotes.clear(); };
  // The notes of the houses (`homes`) and the size of the town belong to that moment, too: a house that was burnt or begun after the year of the picture does not show in it yet
  const notes = new WeakMap(), wasNotes = new Map(), noteNow = (c) => ({ homes: src(c).homes ? new Map(src(c).homes) : null, size: c.size, at: src(c).homesAt || 0, level: c.castle ? ((l) => ({ ...l, up: l.up.slice(), off: l.off.slice(), was: l.was.slice() }))(TownPlan.levelNow(c)) : null }), keep = (o, n) => { if (notes.get(o) !== n) { notes.set(o, n); winds++; } };
  const noteOf = (c) => { const o = src(c); if (ahead(c) || o.gone !== undefined) return null; return (WoodView.back && wasNotes.get(o)) || notes.get(o) || null; };
  const noteFor = (c) => noteOf(c) || (!ahead(c) && notes.get(src(c))) || noteNow(c); // the notes for a picture that is begun now
  const homesOf = (c) => { const n = noteOf(c); return n ? n.homes : src(c).homes; }, levelOf = (c) => noteOf(c)?.level, sizeOf = (c) => { const n = noteOf(c); return n ? Math.min(n.size, c.footprint.length) : c.size; };
  const heldOf = (c) => { const n = noteOf(c); return n ? n.at || 0 : src(c).homesAt || 0; }; // a town with a few people fewer keeps its last houses for a while (markHomes)
  // While a far picture of a town is painted (piece by piece, others paint in between) it alone sees the year it is painted for (`as`). The clock of the town
  // goes on only when that picture shows on the screen (`show`): till then whoever zooms in still finds the town as it looks from afar
  let mine = null, mineYear = 0, mineNew = true; const as = (c, y, fn, fresh = true) => { mine = src(c); mineYear = y; mineNew = fresh; infos[3].clear(); try { return fn(); } finally { mine = null; } }; // (fresh: with the newest plan and notes, else with those its pictures have)
  const show = (c, y, plan, note) => { const o = src(c); TownPlan.adopt(c, plan); keep(o, note || noteNow(c)); if (clocks.get(o) !== y) { clocks.set(o, y); winds++; } }, known = (c) => clocks.get(src(c));
  const moment = (c) => { const o = src(c), n = notes.get(o); return clocks.has(o) && n ? { year: clocks.get(o), plan: TownPlan.shownPlan(c), note: n } : null; }; // what the pictures of this town show now
  const noted = (c, n) => notes.get(src(c)) === n; // are these the notes its pictures go by?
  const ahead = (c) => live || (!!mine && mineNew && src(c) === mine); // the newest plan of this town is wanted, not the one its pictures show (townplan.js `old`)
  // Nobody has looked at a place for a while (off the screen, or too far away for its picture): its clock is let go, so that it shows the present when it is
  // seen again. Before this a town that had long been finished was still being built when one came back to it
  const seenAt = new WeakMap(); let restAt = 0;
  function rest() {
    const t = performance.now(); if (t - restAt < 400) return; restAt = t; const lod = lodOf(cam.scale), w = canvas.width / 2 / cam.scale + 12, h = canvas.height / 2 / cam.scale + 12;
    for (const c of TownPlan.all()) { const o = src(c); if (lod > 1 && !(c.village && cam.scale < 5 && c.gone === undefined) && Math.abs(c.x - cam.x) < w && Math.abs(c.y - cam.y) < h) seenAt.set(o, t); else if (clocks.has(o) && !(t - (seenAt.get(o) ?? -1e9) < 1500)) { clocks.delete(o); was.delete(o); notes.delete(o); wasNotes.delete(o); TownPlan.adopt(c); winds++; } }
  }
  // Seen from very far, before a place has its picture: is there a finished roof (1), bare timber (0.5) or nothing yet (0) on this part of a tile?
  const roofed = (c, t, q) => { const H = homesOf(c), m = H && H.get(t); if (!m || m[1] !== HOME_UP) return 1; if (!(m[2] > 0)) return 1; const v = ((m[2] - homeWear(m, yearOf(c))) / m[2] - h2(t, q, 79) * 0.4) / (0.3 + h2(t, q, 80) * 0.28); return v < 0 ? 0 : v < 0.66 ? 0.5 : 1; }; // (the time table of `course`: finished houses once looked like bare timber from afar)
  const now = (fn) => { live = true; try { return fn(); } finally { live = false; } }; // what fn would find if all clocks were right (is a picture out of date?)
  function when(x, y, year = WoodView.year) { const s = STEP * (typeof speed === 'number' ? Math.max(1, speed) : 1); pace = s; const o = Math.floor(h2(Math.floor(x), Math.floor(y), 77) * s); return Math.floor((year + o) / s) * s - o; }
  // the tiles where something else stands now (a town over an old village, a village in the ruins of a town): since when
  let overOf = null, overYear = -1, over = null, holders = null, seenYear = -1, seenWinds = -1, seenPast = -1; const infos = [new Map(), new Map(), new Map(), new Map()]; // (as the pictures are, as they should be, as they were, as one that is being painted)
  function look() {
    if (overOf === state && overYear === state.year) return; overOf = state; overYear = state.year; over = new Map(); holders = new Map(); for (const m of infos) m.clear(); const rem = state.remains || [];
    if (rem.length) {
      const put = (c, ground, size) => { for (let k = 0; k < size && k < ground.length; k++) { const m = c.homes && c.homes.get(ground[k]); over.set(ground[k], m && m[1] === HOME_UP ? m[0] : c.born || 0); } };
      const old = new Set(); for (const r of rem) for (const t of r.homes.keys()) old.add(t);
      for (const c of state.cities) { put(c, c.footprint, c.size); if (c.castle) for (const t of c.castle.region) if (old.has(t)) over.set(t, Math.max(over.get(t) || 0, (c.fort ? c.born : c.castle.since) || 0)); } for (const v of state.villages || []) put(v, v.ground, villageSize(v));
      rem.forEach((r, q) => { for (const p of rem) if (p !== r && p.born > r.gone) for (const t of p.homes.keys()) if (r.homes.has(t)) { const l = r.under || (r.under = new Map()); if (!l.has(t)) l.set(t, p.born); } });
    }
    const note = (c, t) => { const l = holders.get(t); if (l) l.push(c); else holders.set(t, [c]); }; // whose tile it is or was
    for (const c of state.cities) if (c.homes && !Settlers.coming(c)) for (const t of c.homes.keys()) note(c, t);
    for (const v of state.villages || []) if (v.homes && !Settlers.coming(v)) for (const t of v.homes.keys()) note(v, t);
    for (const r of rem) for (const t of r.homes.keys()) if (!over.has(t)) note(r, t);
  }
  const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  // 0 (whole) - 1 (nothing left) for a tile of a town or village, null when nothing is known of it
  function wear(o, t, year, gone) {
    const H = homesOf(o), m = H && H.get(t); if (!m) return null; let w = homeWear(m, year);
    if (gone) { const y = over.get(t) ?? (o.under && o.under.get(t)); if (y !== undefined) w = Math.max(w, clamp((year - y - h2(t, 9, 78) * 30) / 60)); } // (another town stands here now: the old houses give way one after the other)
    return w;
  }
  const src = (c) => c.village || c;
  // Every stage has four degrees (0-3, in the bits above the look), so that a house goes and comes in many small steps
  const deg = (s, v) => s | Math.max(0, Math.min(3, Math.floor(v * 4))) << 7;
  const along = (u, list) => { let a = 0; for (const [b, s] of list) { if (u < b) return deg(s, (u - a) / (b - a)); a = b; } const l = list[list.length - 1]; return deg(l[1], 1); };
  const TORN = [[0.2, WORN], [0.36, DOWN], [1, WEEDS]], ROT = [[0.3, WORN], [0.55, FALLEN], [0.76, HEAP], [1, WEEDS]], RISE = [[0.2, SITE], [0.66, FRAME], [1, SCAFFOLD]];
  function decay(u, k) { // u: how far this one is gone; k: what becomes of it (0-1)
    if (u <= 0) return WHOLE; if (u >= 1) return NONE; return along(u, k < 0.3 ? TORN : ROT); // (one in three is torn down for its timber and stones)
  }
  function stage(c, i) {
    look(); const o = src(c), gone = o.gone !== undefined;
    if (i.sub && !gone) return outside(c, i);
    const need = i.sub ? 1 : Math.max(i.k + 1, i.k > 0 && i.min ? i.min : 0), stands = need <= sizeOf(c), t = c.footprint[Math.min(need, c.footprint.length) - 1], tx = (i.x / A) | 0, ty = (i.y / A) | 0, year = when(tx, ty, yearOf(c));
    const H = homesOf(c); let m = H && H.get(t); if (!m) return (stands || need <= heldOf(c)) && !gone ? anew(c, i, i.t === 'house' ? renew(i, year) : WHOLE, year) : NONE;
    if (i.sub && m[1] !== HOME_LEFT) return WHOLE; const st = course(c, i, m, wear(o, t, year, gone), year);
    return st === NONE || gone || m[1] !== HOME_UP ? st : anew(c, i, st, year);
  }
  // A building of its own late beginning (the lighthouse waits for its breakwater), or one that came with a new plan of the town (`since`: a palace for a new
  // capital, a house where a street has gone) is built like any other, though its tile has long been settled
  function anew(c, i, st, year) {
    if (i.t === 'prop' && i.v < 0.55 && !i.since) return st; let v = 2; if (i.late) v = TownHarbor.grown(c, i.late); else if (i.since !== undefined) v = pace2(i, year - i.since);
    const s = st & 15, far = GROWN.indexOf(s); if (v >= 1 || far < 0) return st; if (v <= 0) return NONE; const r = i.t === 'house' || i.t === 'lm' ? along(v, RISE) : deg(SITE, v), f = GROWN.indexOf(r & 15);
    return far < f || (far === f && ((st >> 7) & 3) < ((r >> 7) & 3)) ? st : r; // (on young ground there are two timetables, and the slower one counts: a frame that stood by the first was once gone again by the second and begun anew)
  }
  // Given up before it was finished: what it was then (b) stands as it was for some decades, as somebody may still go on with it (HOME_WAIT); then the weather
  // has it. It never turns into the ruin of a finished house. age: years since, over: how far another place has taken its ground
  const raw = (s) => s === SITE || s === FRAME || s === DOWN || s === SCAFFOLD;
  function halted(b, age, h, k, over = 0) {
    const s = b & 15, g = b >> 7, how = s === SITE ? g : s === FRAME ? 4 + g : 5, u = Math.max(over, (age - 20 - h * 25) / (s === SCAFFOLD ? 170 + k * 60 : 110 + k * 50), 0); if (u >= 1) return NONE;
    if (s === SCAFFOLD) return along(u, [[0.3, POLES], [0.45, WORN], [0.62, FALLEN], [0.8, HEAP], [1, WEEDS]]) | (b & 112);
    const st = along(u, how < 4 ? [[0.45, BARE], [1, WEEDS]] : how < 7 ? [[0.42, BARE], [0.74, SPARS], [1, WEEDS]] : [[0.36, BARE], [0.6, FALLEN], [0.8, HEAP], [1, WEEDS]]), n = st & 15; return n === BARE || n === SPARS ? st | how << 4 : st; // (a frame with its walls filled in leaves walls)
  }
  // What stood there in the year its tile was given up
  function before(c, i, m) {
    const y = when((i.x / A) | 0, (i.y / A) | 0, m[0]); /* (as the pictures showed it then) */ let s = m[4] ? course(c, i, m[4], m[4][0] ? homeWear(m[4], y) : m[2], y) : i.t === 'house' ? renew(i, y) : WHOLE; if (s && i.since !== undefined && !i.sub && !i.late && c !== NOFORT) s = anew(c, i, s, y); return s;
  }
  const GROWN = [SITE, FRAME, SCAFFOLD, WORN, WHOLE];
  const pace2 = (i, age) => { const id = (Math.round(i.x) * 31 + Math.round(i.y) * 1009) | 0; return (age - h2(id, 6, 5) * (i.spread || 40)) / (55 + h2(id, 7, 5) * 40); }; // every one starts at its own time and is built at its own pace
  function outside(c, i) { // the suburbs come and go with the people of the city (TownPlan.level)
    const lv = TownPlan.levelOf(c), year = when((i.x / A) | 0, (i.y / A) | 0, yearOf(c)); if (i.sub <= lv.n) { const u = lv.up[i.sub], v = u === undefined ? 2 : pace2(i, year - u); return v >= 1 ? anew(c, i, WHOLE, year) : v <= 0 ? NONE : i.t === 'house' || i.t === 'lm' ? along(v, RISE) : deg(SITE, v); }
    const u = lv.off[i.sub]; if (u === undefined) return NONE; const id = (Math.round(i.x) * 31 + Math.round(i.y) * 1009) | 0, from = lv.was && lv.was[i.sub], v0 = from === undefined ? 2 : pace2(i, u - from); if (v0 <= 0) return NONE; if (v0 < 1 && (i.t === 'house' || i.t === 'lm')) return halted(along(v0, RISE), year - u, h2(id, 1, 5), h2(id, 2, 5)); const q = (year - u - h2(id, 1, 5) * 40) / 130; return i.t === 'house' || i.t === 'lm' ? decay(q, h2(id, 2, 5)) : q < 0.6 ? WHOLE : NONE;
  }
  // A farmstead out in the fields (farm.js) lives the same way: m = its own [year, what, how far gone then] or none (always been there)
  const farm = (i, m, w, year) => (m ? course(NOFORT, i, m, w, year) : renew(i, year)), NOFORT = {};
  function course(c, i, m, w, year) {
    const id = (Math.round(i.x) * 31 + Math.round(i.y) * 1009) | 0, h = h2(id, 1, 5), k = h2(id, 2, 5), burnt = m[3] && k > 0.35 - (c.fort ? 0.3 : 0);
    if (i.t === 'prop' && i.v < 0.55) return m[1] === HOME_UP ? (m[2] < 0.8 || w < h * 0.35 ? WHOLE : w < 0.35 + h * 0.5 ? deg(SITE, (0.35 + h * 0.5 - w) / (0.35 + h * 0.15)) : NONE) : m[1] === HOME_BURNT ? (burnt ? BURNT : WHOLE) : (m[4] ? clamp((w - m[2]) / Math.max(0.01, 1 - m[2])) : w) < 0.6 + h * 0.4 ? before(c, i, m) : NONE; // a tree outlives the people
    if (m[1] === HOME_BURNT) { const p = m[4] ? before(c, i, m) : WHOLE; if (raw(p & 15) || (p & 15) === NONE) return burnt && (p & 15) !== NONE && (p & 15) !== SITE ? BURNT : p; } // (what was being built and did not burn waits)
    if (m[1] === HOME_BURNT) return burnt ? BURNT : i.t === 'house' ? renew(i, year) : WHOLE;
    const u = (v) => (v - h * 0.3) / 0.52; // 1 at 0.52-0.82: the streets last longer than the houses
    if (m[1] === HOME_LEFT) {
      const b = before(c, i, m), s = b & 15, big = i.t === 'house' || i.t === 'lm'; if (s === NONE) return NONE; // (never begun)
      if (big && raw(s)) return halted(b, year - m[0], h, k, w > homeWear(m, year) + 0.01 ? w : 0); if (big && (s === BARE || s === SPARS || s === POLES)) return b;
      if (m[4]) { const low = s === FALLEN ? 0.3 : s === HEAP ? 0.55 : s === WEEDS ? 0.76 : s === BURNT ? 0.56 : 0, q = clamp(u((w - m[2]) / Math.max(0.01, 1 - m[2]))); if (s === BURNT) return decay(low + (1 - low) * q, k); if (!big) return q <= 0 ? (s === SITE ? deg(WORN, 0) : b) : q < 0.8 ? deg(WORN, q / 0.8) : NONE; return q <= 0 ? b : decay(low + (1 - low) * q, low ? 1 : k); } // finished on a tile where others were still being built: it wears from the day the people left, not from what the tile was then
      const g = m[3] && !burnt ? Math.max(0, w - m[2]) : w, q = m[3] && burnt ? Math.max(0.56, u(w)) : u(g); if (i.t !== 'house' && i.t !== 'lm') return q <= 0 ? WHOLE : q < 0.8 ? deg(WORN, q / 0.8) : NONE; if (q <= 0) return b; return decay(q, k); }
    // built up, or taken in hand again
    if (m[3] && !burnt) return WHOLE; const was = u(m[2]), v = m[2] > 0 ? ((m[2] - w) / m[2] - h2(id, 3, 5) * 0.4) / (0.3 + h2(id, 4, 5) * 0.28) : 2; /* every house starts at its own time and is built at its own pace */
    const y0 = when((i.x / A) | 0, (i.y / A) | 0, m[0]), p = m[4] && (i.t === 'house' || i.t === 'lm') ? course(c, i, m[4], homeWear(m[4], y0), y0) : WHOLE, half = [NONE, BARE, SPARS, POLES].includes(p & 15); // what the new people found there: something that was never finished is built, not repaired
    if (raw(p & 15) && v < 1) { const r = along(v, RISE), a = GROWN.indexOf(p & 15), b = GROWN.indexOf(r & 15); return v < 0 || a > b || (a === b && p >> 7 > r >> 7) ? p : r; } // (after a fire they go on where they had stopped)
    if (m[4] && v < 0 && (i.t === 'house' || i.t === 'lm')) return m[4][1] === HOME_LEFT ? course(c, i, m[4], homeWear(m[4], year), year) : p; // (until its turn comes it goes on as it was)
    if (half && v < 1) return (p & 15) === POLES ? deg(SCAFFOLD, v) : along(v, RISE);
    if (v >= 1 || (was <= 0 && !m[3])) return i.t === 'house' ? renew(i, year, m[0]) : WHOLE; if (i.t !== 'house' && i.t !== 'lm') return m[2] < 0.3 ? WHOLE : v < 0.45 ? NONE : deg(SITE, (v - 0.45) / 0.55);
    if (m[2] < 0.3 && !m[3]) return v < 0 ? decay(was, k) : deg(SCAFFOLD, v);
    return v < 0 ? (m[2] > 0.98 ? NONE : m[3] ? HEAP : decay(was, k)) : along(v, RISE);
  }
  // One house in four is renewed every PERIOD years or so: it wears out, then it is done up or torn down and built anew
  const PERIOD = 3000;
  function renew(i, year, up = -1e9) { // up: when it was built. A new house is not done up within its first 200 years
    if (h2(i.sd, 7, 5) > 0.26) return WHOLE; const p = year + h2(i.sd, 8, 5) * PERIOD * 40, gen = Math.floor(p / PERIOD), at = p - gen * PERIOD, anew = h2(i.sd, gen, 9) < 0.5, l = (gen % 7) * 16;
    if (at >= 330 || year - at < up + 200) return WHOLE | l; const before = ((gen + 6) % 7) * 16; if (at < 110) return deg(WORN, at / 140) | before;
    if (!anew) return deg(SCAFFOLD, (at - 110) / 220) | (at < 200 ? before : l); return at < 160 ? deg(DOWN, (at - 110) / 50) | before : along((at - 160) / 170, RISE) | l;
  }
  // How well kept a street or lane is, in tenths (0: not there): k = the footprint tile it belongs to
  function street(c, k, x, y, laid = true) {
    look(); const o = src(c), gone = o.gone !== undefined, H = homesOf(c), m = H && H.get(c.footprint[k]); if (!m) return k < sizeOf(c) && laid && !gone ? 1 : 0;
    if (m[1] === HOME_BURNT) return laid ? 1 : 0; const w = wear(o, c.footprint[k], when((x / A) | 0, (y / A) | 0, yearOf(c)), gone);
    if (m[1] === HOME_UP) return laid ? (m[2] > 0.98 || w < 0.4 ? 1 : Math.round(20 - w * 12) / 20) : 0; return laid ? Math.round(clamp(1 - (w - 0.25) / 0.7) * 20) / 20 : 0;
  }
  const share = (v) => Math.round(clamp(v) * 16) / 16;
  function tile(i) { // how much of a tile is still town ground, and how much of the wild plants stand there (null: never built on)
    look(); const l = holders.get(i); if (!l) return null; if (WoodView.back) { if (seenPast !== was.size + winds * 1024) { seenPast = was.size + winds * 1024; infos[2].clear(); } } else { if (seenYear !== WoodView.year) { seenYear = WoodView.year; infos[0].clear(); infos[1].clear(); } if (seenWinds !== winds) { seenWinds = winds; infos[0].clear(); } }
    const m = infos[mine && !live ? 3 : WoodView.back ? 2 : live ? 1 : 0]; let v = m.get(i); if (v !== undefined) return v; v = null; const N = world.size;
    for (const c of l) { const w = wear(c, i, when(i % N, (i / N) | 0, yearOf(c)), c.gone !== undefined); if (w === null) continue; const town = share(1 - (w - 0.35) / 0.55); if (!v || town > v.town) v = { town, wild: share((w - 0.3) / 0.68) }; }
    m.set(i, v); return v;
  }
  // The share of the wild plants that stand on a tile of a town (0: none, as in any living town)
  const wild = (i) => { const v = tile(i); return v ? v.wild : 0; };
  const cover = (set) => { look(); for (const r of state.remains || []) for (const t of r.homes.keys()) { const v = tile(t); if (v && (v.wild < 1 || v.town > 0)) set.add(t); } }; // the ground of the ruins
  // ---- pictures ----
  const look2 = (it, l) => (l ? Object.assign({}, it, { sd: it.sd + l * 7919, sh: (h2(it.sd, l, 3) * 14) | 0, r: [it.r[0], h2(it.sd, l, 11), h2(it.sd, l, 12), h2(it.sd, l, 13), h2(it.sd, l, 14)] }) : it);
  const mix2 = (c, k, r, g, b) => (0xff000000 | (((c >>> 16) & 255) * (1 - k) + b * k) << 16 | (((c >>> 8) & 255) * (1 - k) + g * k) << 8 | ((c & 255) * (1 - k) + r * k)) >>> 0;
  function age(f, w, d, h, sd, g = 2) { // years of neglect over a finished picture: pale walls, moss, missing tiles, ivy
    Pix3D.weather(f, w, d, h, (c, x, z, y) => {
      const a = h2(x >> 1, (y - z) >> 1, sd), b = h2(x / 3 | 0, (y - z) / 3 | 0, sd + 1), hole = h2((x + sd) / 5 | 0, (y - z) / 4 | 0, sd + 2);
      if (z > 8 && hole < g * 0.065 && a < 0.85) return a < 0.25 ? 0xff2e4258 : 0xff1c2226; // holes in the roof, a rafter showing
      if (z < 6 + g * 2 && b < 0.08 + g * 0.07) return a < 0.5 ? 0xff3e7a52 : 0xff4f8f62; if (b > 0.95 - g * 0.07) return mix2(c, 0.45, 0x6a, 0x7a, 0x4a); return mix2(c, 0.12 + g * 0.11, 0x7c, 0x74, 0x68);
    });
  }
  const T1 = 0xc79a5e, T2 = 0xa97b45, T3 = 0x8a6236;
  // Timber of something that was given up half built (rot 1-3): it turns grey, the whole frame leans over, one beam after the other is gone
  let rot = 0, rotSd = 0, beam = 0; const rotten = (g, sd, fn) => { rot = g; rotSd = sd; beam = 0; try { fn(); } finally { rot = 0; } };
  const lean = (p) => [p[0] + p[2] * rot * (h2(rotSd, 1, 62) < 0.5 ? -0.12 : 0.12), p[1], p[2] * (1 - rot * 0.03)], grey = (c) => { const k = rot * 0.24, q = (s, v) => (((c >> s) & 255) * (1 - k) + v * k) | 0; return q(16, 0x80) << 16 | q(8, 0x7a) << 8 | q(0, 0x6c); };
  const wood = (a, b, c) => { if (!rot) return line(a, b, c); if (h2(rotSd, beam++, 61) >= rot * 0.15) line(lean(a), lean(b), grey(c)); };
  function planks(f, x, y, n, sd) { for (let q = 0; q < n; q++) box(f, x - 4, y - 1.4 + q * 0.5, x + 4, y + 1.4 - q * 0.5, q * 1.1, q * 1.1 + 1, h2(sd, q) < 0.5 ? T1 : T2, 0xd8b070); }
  function site(f, w, d, sd, g = 3) { // pegs and cords, a trench, the first course of stones, timber and stones lying ready
    const x = w / 2, y = d / 2; box(f, -x, -y, x, y, 0, 0.3, null, (u, v) => { const r = h2(u | 0, v | 0, sd); return (!g && r > 0.55) || (rot && h2(u / 2 | 0, v / 2 | 0, sd + 9) < rot * 0.26) ? 0x7f9f4e : r < 0.3 ? 0x8a6f48 : 0x9c8058; });
    if (g) for (const [a, b, c, e] of [[-x, -y, x, -y + 1.4], [-x, -y, -x + 1.4, y], [x - 1.4, -y, x, y], [-x, y - 1.4, x, y]]) box(f, a, b, c, e, 0, 0.6 * g, (u, v) => (h2(u / 2 | 0, v | 0, sd) < 0.4 ? 0x9a948a : 0xb4aea2), 0xc4beb2);
    for (const [a, b] of [[-x - 2, -y - 2], [x + 2, -y - 2], [x + 2, y + 2], [-x - 2, y + 2]]) wood(pt(f, a, b, 0), pt(f, a, b, 4), T2); if (g < 3 && !rot) for (const s of [-y, y]) line(pt(f, -x - 2, s, 3), pt(f, x + 2, s, 3), 0xd8ceb0); if (g > rot) planks(f, x * 0.3, y + 3.5, g - rot, sd); for (let q = 0; q < 2 + g - rot; q++) { const a = pt(f, -x * 0.7 + q * 1.8, y + 3 + (q & 1), 1); dot(a[0], a[1], a[2], q & 1 ? 0xa9a398 : 0xc0baae, 2); }
  }
  function beams(f, w, d, h, sd, g = 2, base = 0xe0d2b0) { // the timber frame, not yet filled in, with ladders and a scaffold at the front
    const x = w / 2 - 0.6, y = d / 2 - 0.6; site(f, w, d, sd); if (g > 2) box(f, -x, -y, x, y, 0, h, (u, v) => (h2(u / 2 | 0, v / 2 | 0, sd) < 0.2 ? (rot ? 0x5a5040 : mul(base, 0.82)) : rot && h2(u / 3 | 0, v / 2 | 0, sd + 4) < rot * 0.16 ? 0x7f8a58 : mul(base, 0.95 - rot * 0.06)), 0x6a5844); /* the walls are filled in */ const n = Math.max(2, Math.round(w / 6)), m = Math.max(2, Math.round(d / 6)), rise = Math.min(9, y * 0.95);
    for (const z of g < 1 ? [1.8] : h > 12 ? [1.8, 8, h] : [1.8, h]) { for (const s of [-y, y]) wood(pt(f, -x, s, z), pt(f, x, s, z), T1); for (const s of [-x, x]) wood(pt(f, s, -y, z), pt(f, s, y, z), T2); }
    for (let q = 0; q <= n; q++) { const u = -x + 2 * x * q / n; for (const s of [-y, y]) wood(pt(f, u, s, 0), pt(f, u, s, g < 1 && h2(sd, q, 31) < 0.4 ? h * 0.5 : h), q % n ? T2 : T1); if (g < 2) continue; wood(pt(f, u, -y, h), pt(f, u, 0, h + rise), T2); wood(pt(f, u, y, h), pt(f, u, 0, h + rise), T1); }
    if (g > 2) for (let q = 1; q < 4; q++) wood(pt(f, -x, y * (1 - q / 4), h + rise * q / 4), pt(f, x, y * (1 - q / 4), h + rise * q / 4), T2); if (g < 1) return;
    for (let q = 1; q < m; q++) { const v = -y + 2 * y * q / m; for (const s of [-x, x]) wood(pt(f, s, v, 0), pt(f, s, v, h), T3); }
    if (g > 1) wood(pt(f, -x, 0, h + rise), pt(f, x, 0, h + rise), 0xe0b878); wood(pt(f, -x, y, 1.8), pt(f, -x + 2 * x / n, y, h), T3); wood(pt(f, x, y, 1.8), pt(f, x - 2 * x / n, y, h), T3);
    if (rot) return; const l = pt(f, x * 0.5, y + 3, 0), t = pt(f, x * 0.5, y + 0.6, h); wood([l[0] - 1.4, l[1], 0], [t[0] - 1.4, t[1], h], 0xd8b070); wood([l[0] + 1.4, l[1], 0], [t[0] + 1.4, t[1], h], 0xd8b070); for (let z = 2; z < h; z += 2) { const u = z / h; wood([l[0] - 1.4 + (t[0] - l[0]) * u, l[1] + (t[1] - l[1]) * u, z], [l[0] + 1.4 + (t[0] - l[0]) * u, l[1] + (t[1] - l[1]) * u, z], 0xd8b070); }
  }
  function scaffold(f, w, d, h, g = 0) { // poles and walkways round a house that is being done up
    const x = w / 2 + 2, y = d / 2 + 2.4, n = Math.max(2, Math.round(w / 7)), H = g > 2 ? 8 : h + 3;
    for (let q = 0; q <= n; q++) { const u = -x + 2 * x * q / n; wood(pt(f, u, y, 0), pt(f, u, y, H), T1); } for (const s of [-x, x]) for (const v of [-y + 3, 0]) wood(pt(f, s, v, 0), pt(f, s, v, H), T2);
    for (const z of h > 12 && g < 3 ? [6, 13] : [6]) { for (const o of [0, -1, -2]) wood(pt(f, -x, y + o, z), pt(f, x, y + o, z), o ? 0xd8b070 : T3); for (const s of [-x, x]) wood(pt(f, s, -y + 3, z), pt(f, s, y, z), T1); }
    wood(pt(f, -x, y, 0), pt(f, -x + 2 * x / n, y, 6), T3); wood(pt(f, x, y, 0), pt(f, x - 2 * x / n, y, 6), T3); planks(f, 0, y + 2.6, 2, 3);
  }
  function fallen(f, w, d, sd, base, g = 1) { // the roof has come down: broken walls round a tangle of rafters, ivy, a young tree inside
    const x = w / 2, y = d / 2, wall = MAT.wall({ k: 'stone', base, trim: mul(base, 0.8), w, noWin: 1, seed: sd }), r = (q, k) => h2(sd, q, k);
    box(f, -x, -y, x, y, 0, 0.4, null, (u, v) => { const n = h2(u | 0, v | 0, sd) + g * 0.08; return n < 0.36 ? 0x7d7a50 : n < 0.7 ? 0x877a62 : 0x6f8a48; }); const low = 1.12 - g * 0.17;
    const run = (x0, y0, x1, y1, id, top) => { const l = Math.hypot(x1 - x0, y1 - y0), m = Math.max(3, Math.round(l / 2)); for (let q = 0; q < m; q++) { const u = q / m, v = (q + 1) / m, h = Math.max(1, low * top * (0.45 + Math.abs(u - 0.3 - r(id, 5) * 0.4) * 1.3) + (r(id * 30 + q, 6) - 0.5) * 3), X0 = x0 + (x1 - x0) * u, X1 = x0 + (x1 - x0) * v, Y0 = y0 + (y1 - y0) * u, Y1 = y0 + (y1 - y0) * v; if (r(id * 30 + q, 7) < 0.1) continue; box(f, Math.min(X0, X1) - 0.6, Math.min(Y0, Y1) - 0.6, Math.max(X0, X1) + 0.6, Math.max(Y0, Y1) + 0.6, 0, h, (a, b) => (h2((a + X0) / 2 | 0, (b + q) / 2 | 0, sd) < 0.12 + g * 0.09 ? 0x5f8f4a : wall(a, b)), r(id * 30 + q, 8) < 0.4 ? 0x7f9f5a : mul(base, 1.08)); } };
    run(-x, -y, x, -y, 1, 13); run(-x, -y, -x, y, 2, 11); run(x, -y, x, y, 3, 10); run(-x, y, x, y, 4, 6);
    for (let q = 0; q < 5; q++) { const u = (r(q, 9) - 0.5) * w * 0.8; line(pt(f, u, -y + 1, 8 * r(q, 10) + 2), pt(f, u + (r(q, 11) - 0.5) * 8, y * (r(q, 12) - 0.1), 1), q & 1 ? 0x7a6248 : 0x5c4a38); }
    if (g && r(1, 13) < 0.3 + g * 0.2) Flora.put(g < 2 || r(1, 14) < 0.4 ? 'bush' : 'birch' + (g - 2), sd, f.x + (r(1, 15) - 0.5) * w * 0.4, f.y);
  }
  // Trodden earth where a house stood, with a ragged edge; grass closes in on it from outside and in patches (bare: 1 = all earth, 0 = nothing left)
  function plot(f, w, d, sd, bare) {
    const R = Math.hypot(w, d) / 2 + 3; for (let y = Math.floor(f.y - R); y <= f.y + R; y++) for (let x = Math.floor(f.x - R); x <= f.x + R; x++) {
      const X = x - f.x, Y = y - f.y, u = (X * f.c + Y * f.s) / (w / 2 + 1), v = (-X * f.s + Y * f.c) / (d / 2 + 1), e = 1 - (u * u * u * u + v * v * v * v), n = h2(x >> 2, y >> 2, sd) * 0.5 + h2(x >> 1, y >> 1, sd) * 0.32 + h2(x, y, sd) * 0.18;
      if (Math.min(1, e * 1.6) * 0.75 + n * 0.75 < 1.32 - bare * 0.85) continue; const m = h2(x >> 1, y >> 1, sd + 3); flat(x, y, m < 0.1 ? 0xa3977c : m < 0.45 ? 0x937f59 : m < 0.8 ? 0x8a7650 : 0x7f8a4c);
    }
  }
  function stones(f, w, d, sd, n, base) { // what is left of the footing: a short row of stones along the back wall
    const r = (q) => h2(sd, q, 41); for (let q = 0, u = -w * 0.44; q < n; q++) { const s = 1.6 + r(q) * 1.6; box(f, u, -d * 0.42 - 1.2, u + s * 1.5, -d * 0.42 + 1.4, 0, 0.8 + r(q + 20) * 1.8, mul(base, 0.8), r(q + 40) < 0.35 ? 0x7f9f5a : base); u += s * 1.5 + (r(q + 60) < 0.3 ? 3 : 0.2); if (u > w * 0.44) break; }
  }
  const tufts = (f, w, d, sd, n) => { for (let q = 0; q < n; q++) { const p = pt(f, (h2(sd, q, 21) - 0.5) * w * 0.9, (h2(sd, q, 22) - 0.3) * d * 0.8, 0); Flora.put('tuft', sd + q * 5, p[0], p[1]); } }; // tall grass and nettles in clumps
  function heap(f, w, d, sd, base, g = 1) { // the walls have come down to a low mound of stones and earth, green from the edges on
    const r = (q, k) => h2(sd, q, k), hw = w * 0.42, hd = d * 0.4, top = 6.2 - g, cx = (r(1, 1) - 0.5) * w * 0.15, cy = -d * 0.08; plot(f, w, d, sd, 0.85 - g * 0.15);
    const high = (x, y) => { const X = x - f.x, Y = y - f.y, u = (X * f.c + Y * f.s - cx) / hw, v = (-X * f.s + Y * f.c - cy) / hd, e = 1.15 - u * u - v * v - soft(x, y, 7, sd) * 0.75; return e <= 0 ? 0 : top * Math.min(1, e * 1.25) * (0.35 + 0.9 * soft(x, y, 5, sd + 1)); };
    mound(f.x - w * 0.7, f.y - w * 0.7, f.x + w * 0.7, f.y + w * 0.7, high, (x, y, li, h) => { const m = h2(x >> 2, y >> 1, sd + 5), green = h2(x >> 2, y >> 2, sd + 6) < g * 0.2 + 0.1; return mul(green ? 0x7a9a50 : m < 0.4 ? 0x8f7f63 : base, 0.8 + li + m * 0.25); });
    for (let q = 0; q < 6 - g; q++) { const u = (r(q, 1) - 0.5) * w * 0.8, v = (r(q, 2) - 0.2) * d * 0.7, z = 0.8 + r(q, 3); box(f, u - z, v - z * 0.7, u + z, v + z * 0.7, 0, 0.8 + r(q, 4) * 1.6, mul(base, 0.78), mul(base, 1.02)); }
    if (g < 2) line(pt(f, cx - w * 0.2, cy + 2, 4), pt(f, cx + w * 0.22, cy + hd, 1), 0x6a5240); tufts(f, w, d, sd, 1 + g); if (g > 1) Flora.put('birch' + (g - 2), sd + 1, f.x - (r(1, 10) - 0.2) * w * 0.5, f.y - d * 0.2); if (r(1, 7) < 0.2 + g * 0.2) Flora.put('bush', sd, f.x + (r(1, 8) - 0.5) * w * 0.6, f.y + d * 0.3);
  }
  function patch(f, it, g) { // a garden is laid out: cords and turned earth, the fence post by post, the first green
    const x = it.w / 2, y = it.d / 2, n = Math.floor(it.w / 3); box(f, -x, -y, x, y, 0, 0.3, null, (u, v) => { const r = h2(u | 0, v | 0, it.sd), dug = v < it.d * (0.4 + g * 0.25); return !dug ? (r < 0.5 ? 0x86a552 : 0x7a9a4a) : g > 1 && (v | 0) % 3 === 0 && r < g * 0.13 ? 0x7fae4e : r < 0.3 ? 0x7d5c3a : 0x6d4f30; });
    for (let q = 0; q <= n; q++) for (const s of [-1, 1]) if (g > 0 && (q + (s > 0 ? 0 : n)) / (2 * n + 1) < g / 3) line(pt(f, -x + q * 3, s * y, 0), pt(f, -x + q * 3, s * y, 2.4), 0x9a7a50); if (g < 2) for (const s of [-y, y]) line(pt(f, -x, s, 1), pt(f, x, s, 1), 0xd8ceb0);
  }
  function weeds(f, w, d, sd, much = 0.7, g = 1) { // the bare plot: grass closes in over it, a row of the old footing is the last to be seen
    plot(f, w, d, sd, [0.8, 0.55, 0.32, 0.12][g]); if (much < 0.75) stones(f, w, d, sd, [7, 5, 3, 1][g], 0xa39c90); tufts(f, w, d, sd, [1, 3, 3, 2][g]);
    for (let q = 0; q < g - 1; q++) Flora.put(q ? 'bush' : g > 2 ? 'birch1' : 'birch0', sd + q * 7, f.x + (h2(sd, q, 26) - 0.5) * w * 0.7, f.y + (h2(sd, q, 27) - 0.5) * d * 0.6); // and the young trees come up
  }
  function torn(f, w, d, sd, base, g = 1) { // half pulled down: the back wall and a few posts, sorted timber beside it
    const x = w / 2, y = d / 2; site(f, w, d, sd); const low = 1.2 - g * 0.3; box(f, -x, -y, x * 0.4, -y + 1.6, 0, 9 * low, mul(base, 0.95), mul(base, 1.1)); box(f, -x, -y, -x + 1.6, y * 0.1, 0, 7 * low, mul(base, 0.88), mul(base, 1.05));
    for (const [u, v, h] of [[x, -y, 11], [-x, y, 8], [x, y, 5], [0, -y, 12]]) if (g < 3) line(pt(f, u, v, 0), pt(f, u, v, h * low), T3); if (g < 2) line(pt(f, 0, -y, 11 * low), pt(f, x, -y, 10 * low), T2); planks(f, -x * 0.4, y + 4, 2 + g, sd);
  }
  // ---- how the country takes a house back: by the ground it stands on ----
  // Sand drifts up against the walls until the house lies under a dune, snow buries it, on a mountain it comes down as scree, the wood grows up through its
  // roof; on open country (and in towns there) grass closes in over it as above. All go by the same stages, so the timing is the same everywhere
  const fate = (x, y) => { const N = world.size, i = Math.floor(y / A) * N + Math.floor(x / A), t = x < 0 || y < 0 || x >= N * A || y >= N * A ? T.PLAIN : WoodView.landAt(i); return t === T.DESERT ? 'sand' : t === T.BEACH ? 'dune' : t === T.SNOW ? 'snow' : t === T.MOUNTAIN ? 'rock' : t === T.FOREST ? 'wood' : 'plain'; };
  const GRAINS = { sand: [0xe6c57e, 0xdcb86e, 0xcfa95f], dune: [0xeadba8, 0xe0cf98, 0xd2c088], snow: [0xf2f6f9, 0xe4ecf2, 0xd3dfe8] };
  // A drift over the ground of a house: up = its height in px, all = how much of the inside it fills (0: only what the wind heaps up along the walls), out = how far it reaches
  function drift(f, w, d, sd, kind, up, all, out = 9) {
    const c = GRAINS[kind], hw = w / 2, hd = d / 2, R = Math.hypot(hw, hd) + out + 3, side = h2(sd, 1, 91) - 0.5;
    const high = (x, y) => {
      const X = x - f.x, Y = y - f.y, u = X * f.c + Y * f.s, v = -X * f.s + Y * f.c, fray = 0.72 + 0.5 * soft(x, y, 10, sd), lean = (1 - X / (hw + out) * 0.45 + side * Y / (hd + out) * 0.5) * (0.55 + 0.7 * soft(x, y, 9, sd + 2)); // (the wind blows from the west: higher there)
      if (all >= 1) { const q = Math.hypot(u / (hw + out * 0.7), v / (hd + out * 0.7)) / fray; return q >= 1 ? 0 : up * lean * (1 - q * q) ** 1.5; } // a dune of its own
      const du = Math.max(0, Math.abs(u) - hw), dv = Math.max(0, Math.abs(v) - hd), o = Math.hypot(du, dv) / (out * fray); if (o >= 1) return 0; if (!du && !dv) return all > 0 ? up * lean * all : 0; const e = 1 - o; return up * lean * e * e * (3 - 2 * e) * clamp(1.5 - 1.1 * Math.min(1, Math.hypot(u / (hw + 1), v / (hd + 1)) - 0.6)); // (it thins out round the corners)
    };
    mound(f.x - R, f.y - R, f.x + R, f.y + R, high, (x, y, li) => { const r = kind === 'snow' ? 0 : Math.sin((x * 0.5 + y * 1.1 + soft(x, y, 12, sd) * 9)) * 0.035, q = soft(x, y, 6, sd + 4); return mul(c[q < 0.4 ? 0 : q < 0.75 ? 1 : 2], 1 + li + r); }, true);
  }
  function dust(f, w, d, h, sd, kind, g) { // what the wind leaves on a house that nobody sweeps
    const c = GRAINS[kind][0], R = (c >> 16) & 255, G = (c >> 8) & 255, B = c & 255; Pix3D.weather(f, w, d, h, (v, x, z, y) => { const n = soft(x, y - z * 0.6, 5, sd) * 0.7 + h2(x, y - z, sd) * 0.3, low = Math.max(0, 1 - z / 16) * 0.18; if (z > 8 && h2((x + sd) / 5 | 0, (y - z) / 4 | 0, sd + 2) < g * 0.05) return 0xff2a3440; return mix2(v, n < 0.24 + g * 0.13 + low ? (kind === 'snow' ? 0.88 : 0.7) : 0.1 + g * 0.04, R, G, B); });
  }
  function tips(f, w, d, sd, n, up, base) { // what still looks out: posts, a rafter, a corner of the wall
    for (let q = 0; q < n; q++) { const u = (h2(sd, q, 92) - 0.5) * w * 0.8, v = (h2(sd, q, 93) - 0.6) * d * 0.7, l = up + 2 + h2(sd, q, 94) * 5; if (q % 3 === 2) box(f, u - 3, v - 1.2, u + 3, v + 1.2, 0, l - 1, mul(base, 0.85), mul(base, 1.05)); else line(pt(f, u, v, 0), pt(f, u + (h2(sd, q, 95) - 0.5) * 7, v, l), q & 1 ? 0x5c4a38 : 0x75604a, 1.4); }
  }
  function scree(f, w, d, sd, n, base) { for (let q = 0; q < n; q++) { const u = (h2(sd, q, 96) - 0.5) * w * 1.15, v = (h2(sd, q, 97) - 0.4) * d * 1.1, z = 0.8 + h2(sd, q, 98) * 2.2; box(f, u - z, v - z * 0.7, u + z, v + z * 0.7, 0, z * 1.1, mul(base, 0.7), mul(base, h2(sd, q, 99) < 0.3 ? 0.88 : 1.02)); } }
  const grove = (f, w, d, sd, n, big) => { for (let q = 0; q < n; q++) { const r = h2(sd, q, 87), x = f.x + (h2(sd, q, 88) - 0.5) * w * 0.9, y = f.y + (h2(sd, q, 89) - 0.45) * d * 0.9; Flora.put(r < 0.35 ? 'bush' : r < 0.55 ? 'tuft' : (r < 0.8 ? 'birch' : 'oak') + Math.max(0, Math.min(3, big - (q & 1))), sd + q * 11, x, y); } };
  // What a house, a big building or a garden looks like on its way out. s = WORN (the house is painted already), FALLEN, HEAP or WEEDS, g = its degree. False: the common way
  function taken(f, w, d, h, sd, s, g, base, kind) {
    if (kind === 'plain') return false;
    if (kind === 'wood') {
      if (s === WORN) { age(f, w, d, h, sd, g + 1.4); if (g > 1) grove(f, w * 1.2, d * 1.2, sd, g - 1, 0); } else if (s === FALLEN) { fallen(f, w, d, sd, base, g); grove(f, w * 0.7, d * 0.6, sd, 1 + (g >> 1), 1 + (g >> 1)); } else if (s === HEAP) { heap(f, w, d, sd, mul(base, 0.85), Math.min(3, g + 1)); grove(f, w, d, sd, 2 + (g >> 1), 2); } else { weeds(f, w, d, sd, 0.7, Math.min(3, g + 1)); grove(f, w, d, sd, 3 + (g >> 1), 1 + g); } return true;
    }
    if (kind === 'rock') {
      if (s === WORN) { age(f, w, d, h, sd, g * 0.5); scree(f, w * 1.1, d * 1.2, sd, g * 3, base); } else if (s === FALLEN) { fallen(f, w, d, sd, base, 0); scree(f, w, d, sd, 8 + g * 5, 0x9c978d); } else if (s === HEAP) { scree(f, w, d, sd, 30 - g * 4, 0x9a958b); tips(f, w, d, sd, 3 - g, 3, base); } else scree(f, w, d, sd + 3, [14, 9, 5, 2][g], 0x928d84); return true;
    }
    const up = kind === 'snow' ? 1.15 : 1; // sand, dune, snow
    if (s === WORN) { dust(f, w, d, h, sd, kind, g); drift(f, w, d, sd, kind, (2 + g * 2) * up, 0, 6 + g * 1.5); }
    else if (s === FALLEN) { fallen(f, w, d, sd, base, 0); dust(f, w, d, 14, sd, kind, 1 + g * 0.6); drift(f, w, d, sd, kind, (6 + g * 1.2) * up, 0.25 + g * 0.22, 10); }
    else if (s === HEAP) { tips(f, w, d, sd, 7 - g * 2, 8.5 - g * 1.6, base); drift(f, w, d, sd, kind, (9 - g * 1.2) * up, 1, 11); }
    else { drift(f, w, d, sd, kind, [4.6, 3.2, 2, 1.1][g] * up, 1, 12 - g); if (g < 2) tips(f, w, d, sd, 2 - g, 4.5 - g * 1.5, base); if (kind === 'dune') tufts(f, w, d, sd, 1 + g); }
    return true;
  }
  // Given up half built: BARE and SPARS (`how` = how far it had come). The country takes it as it takes a house: sand and snow drift over it, scree, trees
  function reclaim(f, w, d, sd, g, kind, down) {
    if (GRAINS[kind]) { const up = kind === 'snow' ? 1.15 : 1; drift(f, w, d, sd, kind, (down ? 3.6 + g * 1.1 : g * 1.7) * up, down ? 0.55 + g * 0.15 : 0.2 + g * 0.2, 6 + g * 1.5); return; }
    if (kind === 'rock') { scree(f, w, d, sd, g * 4 + (down ? 6 : 0), 0x9c978d); return; } if (kind === 'wood') { grove(f, w, d, sd, g + (down ? 1 : 0), down ? 1 + (g >> 1) : g - 1); return; }
    tufts(f, w, d, sd, g + (down ? 2 : 0)); if (down || g > 2) Flora.put(g > 1 && down ? 'birch' + (g - 2) : 'bush', sd + 3, f.x + (h2(sd, 1, 63) - 0.5) * w * 0.6, f.y + (h2(sd, 2, 63) - 0.4) * d * 0.6);
  }
  function bare(f, w, d, h, sd, how, g, base, kind) { rotten(g, sd, () => (how < 4 ? site(f, w, d, sd, how) : beams(f, w, d, h, sd, how - 4, base))); if (g) reclaim(f, w, d, sd, g, kind, false); }
  function spars(f, w, d, h, sd, how, g, base, kind) { // the frame has fallen in: beams lying across each other on the footing, a post or two still up
    rotten(3, sd, () => site(f, w, d, sd, Math.max(1, 3 - g))); const r = (q, k) => h2(sd, q, k), C = [0x6e5a42, 0x54432f, 0x92805f];
    for (let q = 0; q < 3 - g; q++) { const u = (r(q, 64) < 0.5 ? -1 : 1) * w * 0.46, v = (r(q, 65) - 0.5) * d * 0.9; line(pt(f, u, v, 0), pt(f, u + (r(q, 66) - 0.5) * 4, v, h * (0.45 + r(q, 67) * 0.5)), C[q % 3]); }
    for (let q = 0; q < 6 + how - g * 2; q++) { const a = (r(q, 68) - 0.5) * (q % 3 ? 1.1 : 2.6), l = w * (0.22 + r(q, 69) * 0.24), u = (r(q, 70) - 0.5) * w * 0.55, v = (r(q, 71) - 0.4) * d * 0.7, z = 1 + (q % 5) * (1.3 - g * 0.3), c = Math.cos(a) * l, e = Math.sin(a) * l; line(pt(f, u - c, v - e, z), pt(f, u + c, v + e, z + (r(q, 72) < 0.35 ? 4.5 - g : 0.4)), C[(q + how) % 3], 1.5); }
    reclaim(f, w, d, sd, g, kind, true);
  }
  const poles = (f, w, d, h, sd, g) => rotten(g, sd, () => scaffold(f, w, d, h, 0)); // the scaffold nobody took down
  function over2(f, it, g, kind) { // a garden nobody tends: the wind lays sand or snow over it patch by patch
    if (!GRAINS[kind]) return false; const c = GRAINS[kind], x = it.w / 2, y = it.d / 2; for (let v = Math.floor(it.y - it.w); v <= it.y + it.w; v++) for (let u = Math.floor(it.x - it.w); u <= it.x + it.w; u++) { const X = u - f.x, Y = v - f.y, a = X * f.c + Y * f.s, b = -X * f.s + Y * f.c; if (Math.abs(a) > x || Math.abs(b) > y) continue; const n = soft(u, v, 7, it.sd) * 0.8 + h2(u, v, it.sd) * 0.2; if (g < 3 && n > 0.35 + g * 0.22) flat(u, v, h2(u >> 1, v >> 1, it.sd) < 0.4 ? 0x9a8458 : 0x8b7a4c); else if (n < 0.9 - g * 0.12) flat(u, v, c[n < 0.3 ? 0 : 1]); }
    for (let q = 0; q < 6 - g * 2; q++) { const a = (h2(it.sd, q, 90) - 0.5) * it.w; line(pt(f, a, q & 1 ? y : -y, 0), pt(f, a + 0.6, q & 1 ? y : -y, 2.2), 0x8a7050); } return true;
  }
  const isLive = () => live;
  const busy = (s) => s >= SITE && s <= DOWN; // is a house at this stage being built, done up or taken down?
  return { fate, taken, garden: over2, live: isLive, busy, stage, farm, street, tile, wild, cover, when, yearOf, wind, show, known, rest, roofed, as, moment, ahead, noted, noteNow, noteFor, homesOf, levelOf, sizeOf, settled, now, look: look2, age, site, beams, scaffold, fallen, heap, weeds, torn, patch, bare, spars, poles, step: () => pace, NONE, WHOLE, BURNT, WORN, FALLEN, HEAP, WEEDS, SITE, FRAME, SCAFFOLD, DOWN, BARE, SPARS, POLES };
})();
