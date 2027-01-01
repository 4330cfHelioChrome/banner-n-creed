// ---------- Homes: the stages in the life of a house (render-only) ----------
// The simulation notes for every tile of a town when it was built up, left or burnt (`c.homes`, realm.js). Here each house, garden, tree
// and street makes something of its own of that: built from pegs and beams, worn out and boarded up, fallen in, a heap with weeds, torn
// down for its timber, or done up behind a scaffold. In a living town a few houses are always being renewed as well, in a new look.
// `stage(c, item)` = what to draw | look * 16. Pure functions of the state and the place (never Math.random), so all zoom levels agree.
const Homes = (() => {
  const { h2, box, line, dot, flat, mound, soft, pt, frame, mul, mix, poly, wreck, plan } = Pix3D, A = 64; // (TOWN_ART, defined after this file)
  const NONE = 0, WHOLE = 1, BURNT = 2, WORN = 3, FALLEN = 4, HEAP = 5, WEEDS = 6, SITE = 7, FRAME = 8, SCAFFOLD = 9, DOWN = 10, BARE = 11, SPARS = 12, POLES = 13; // the last three: given up before it was finished (a building site or a frame left to the weather, a frame that has fallen in, a house whose scaffold was never taken down); BARE and SPARS keep how far it was built (0-3 site, 4-7 frame) where others keep the look
  // Pictures are made again only every STEP years, each tile at its own moment, by the clock all pictures share (WoodView). Never more at a high speed: a picture that was painted
  // at 8x and one painted at 1x then showed the same house of the same year at two stages, and far and near no longer agreed as soon as the player changed the speed
  const STEP = 12;
  // Every town and village has a clock of its own: the year its pictures show. Far away a town is painted again only now and then (townmini.js), so
  // its clock lies some decades behind; whoever zooms in sees the town just as it was from afar, and only then it catches up, house by house (`wind`,
  // called when a newer picture is begun). Before this a ruin that was still there from afar was gone when one came close
  const clocks = new WeakMap(); let live = false, winds = 0, was = new Map(); // was: the clocks before they were wound, as long as the pictures on the screen are still the old ones (WoodView.past)
  const yearOf = (c) => (live ? WoodView.year : mine && src(c) === mine ? mineYear : Math.min(WoodView.year, (WoodView.back ? was.get(src(c)) : undefined) ?? clocks.get(src(c)) ?? WoodView.year));
  const wind = (c, first = false, y = WoodView.year, plan, note) => { const o = src(c); if (first && clocks.has(o)) return; TownPlan.adopt(c, plan); if (WoodView.split && !wasNotes.has(o) && notes.has(o)) wasNotes.set(o, notes.get(o)); keep(o, note || noteNow(c, y)); if (clocks.get(o) !== y) { if (WoodView.split && !was.has(o)) was.set(o, clocks.get(o)); clocks.set(o, y); winds++; } }, settled = () => { was.clear(); wasNotes.clear(); };
  // The notes of the houses (`homes`) and the size of the town belong to that moment, too: a house that was burnt or begun after the year of the picture does not show in it yet
  const notes = new WeakMap(), wasNotes = new Map(), noteNow = (c, y) => ({ ...ages(c, y), size: c.size, lanes: c.laneLaid ? c.laneLaid.slice() : null, at: src(c).homesAt || 0, gone: src(c).gone, level: c.castle ? ((l) => ({ ...l, up: l.up.slice(), off: l.off.slice(), was: l.was.slice() }))(TownPlan.levelNow(c)) : null }), keep = (o, n) => { if (notes.get(o) !== n) { notes.set(o, n); winds++; } };
  const noteOf = (c) => { const o = src(c); if (ahead(c)) return (!live && hold && hold.note) || null; return (WoodView.back && wasNotes.get(o)) || notes.get(o) || null; };
  const noteFor = (c) => { const n = noteOf(c) || (!ahead(c) && notes.get(src(c))) || noteNow(c, yearOf(c)); if (hold && mine && !live && ahead(c)) hold.note = n; return n; }; // the notes for a picture that is begun now (all of it is painted by them)
  // What is being built goes on by BUILD years at the most from one picture to the next. Between two pictures lie some fifty years at 1x, but hundreds at 8x, and a house takes
  // 150: at 8x nearly all of them were simply there, finished, and nobody ever saw one being built. `ys` = the years of the last pictures. What was begun in the year `since` counts
  // as old as those pictures have let it become (`shownAge`), so it comes up over some pictures at any speed. Who has not looked for a while sees it as it is (`rest`)
  const BUILD = 40, DONE = 168, cameAt = new WeakMap(); // cameAt: the year in which a place was first seen on the screen
  function shownAge(c, since, year, build = BUILD, tok = null) { // (tok: belongs to a plan of the town that came into the pictures only in the year tok.first)
    const n = noteOf(c); if (!n || !n.ys || !(since > -1e8)) return year - since; const last = n.ys[n.ys.length - 1]; const from = tok ? tok.first ?? last : -1e9, key = tok ? since + '|' + from : since * 128 + build; let a = n.age.get(key);
    if (a === undefined) { a = from > n.ys[0] ? 0 : Math.max(0, n.ys[0] - since); for (let k = 1; k < n.ys.length; k++) if (n.ys[k] >= from) a = Math.max(0, Math.min(n.ys[k] - since, a + build)); n.age.set(key, a); } return Math.min(year - since, a - Math.max(0, last - year));
  }
  function ages(c, y) { // the houses as the next picture knows them
    const o = src(c), was = notes.get(o), born = o.born || 0, came = cameAt.get(o), last = was ? was.ys[was.ys.length - 1] : 0, ys = was ? (y > last ? [...was.ys.slice(-11), y] : was.ys) : came !== undefined && came - born < 60 && y > born ? [born, y] : [y], homes = o.homes ? new Map(o.homes) : null, n = { homes, ys, age: new Map() }, p = c.footprint && TownPlan.newest(c); if (p && p.toks) for (const q of p.toks) if (q.first === undefined) q.first = y;
    if (homes && was && was.homes) for (const [t, m] of was.homes) if (m[1] === HOME_UP && !homes.has(t) && last - m[0] < DONE * 12) { let a = Math.max(0, ys[0] - m[0]); for (let k = 1; k < ys.length; k++) a = Math.max(0, Math.min(ys[k] - m[0], a + BUILD)); if (a < DONE) homes.set(t, m); } // (its record is thrown away by now, but in the picture it is not finished yet)
    return n;
  }
  const wearOf = (c, m, year) => homeWear(m, m[1] === HOME_UP ? m[0] + shownAge(c, m[0], year) : year); // how far gone a tile is, as the pictures of this place have it
  const homesOf = (c) => { const n = noteOf(c); return n ? n.homes : src(c).homes; }, levelOf = (c) => noteOf(c)?.level, sizeOf = (c) => { const n = noteOf(c); return n ? Math.min(n.size, c.footprint.length) : c.size; };
  // The year this place was given up (undefined: people live there), as its pictures know it. That is part of the moment like all the rest: when it was read from the place
  // itself, the notes of the day met the year of an older picture, and what had been under scaffolds became, in one of the two pictures, a finished house
  const goneOf = (c) => { const n = noteOf(c); return n ? n.gone : src(c).gone; };
  const heldOf = (c) => { const n = noteOf(c); return n ? n.at || 0 : src(c).homesAt || 0; }; // a town with a few people fewer keeps its last houses for a while (markHomes)
  // While a far picture of a town is painted (piece by piece, others paint in between) it alone sees the year it is painted for (`as`). The clock of the town
  // goes on only when that picture shows on the screen (`show`): till then whoever zooms in still finds the town as it looks from afar
  let mine = null, mineYear = 0, mineNew = true, hold = null; const as = (c, y, fn, fresh = true, notes1 = null) => { mine = src(c); mineYear = y; mineNew = fresh; hold = notes1; infos[3].clear(); try { return fn(); } finally { mine = hold = null; } }; /* (notes1: { note }, where the job keeps the notes it goes by) */ // (fresh: with the newest plan and notes, else with those its pictures have)
  const show = (c, y, plan, note) => { const o = src(c); TownPlan.adopt(c, plan); keep(o, note || noteNow(c, y)); if (clocks.get(o) !== y) { clocks.set(o, y); winds++; } }, known = (c) => clocks.get(src(c));
  const moment = (c) => { const o = src(c), n = notes.get(o); return clocks.has(o) && n ? { year: clocks.get(o), plan: TownPlan.shownPlan(c), note: n } : null; }; // what the pictures of this town show now
  const noted = (c, n) => notes.get(src(c)) === n; // are these the notes its pictures go by?
  const ahead = (c) => live || (!!mine && mineNew && src(c) === mine); // the newest plan of this town is wanted, not the one its pictures show (townplan.js `old`)
  // Nobody has looked at a place for a while (off the screen, or too far away for its picture): its clock is let go, so that it shows the present when it is
  // seen again. Before this a town that had long been finished was still being built when one came back to it
  const seenAt = new WeakMap(); let restAt = 0;
  function rest() {
    const t = performance.now(); if (t - restAt < 400) return; restAt = t; const lod = lodOf(cam.scale), w = canvas.width / 2 / cam.scale + 12, h = canvas.height / 2 / cam.scale + 12; // (a big town reaches into the screen from farther off than that: its clock was let go here and wound again by the next chunk, for ever, and the whole ground went on changing)
    for (const c of TownPlan.all()) { const o = src(c), far = Math.max(0, TownGround.reachOf(c) + 2 * TownGround.CH - 10); /* (as far as the chunks reach that are painted ahead round the screen) */ if (lod > 1 && !(c.village && cam.scale < 5 && c.gone === undefined) && Math.abs(c.x - cam.x) < w + far && Math.abs(c.y - cam.y) < h + far) { seenAt.set(o, t); if (!cameAt.has(o)) cameAt.set(o, state.year); } else if (t - (seenAt.get(o) ?? -1e9) < 1500) continue; else if (cameAt.delete(o), clocks.has(o)) { clocks.delete(o); was.delete(o); notes.delete(o); wasNotes.delete(o); TownPlan.adopt(c); winds++; } }
  }
  // Seen from very far, before a place has its picture: is there a finished roof (1), bare timber (0.5) or nothing yet (0) on this part of a tile?
  const roofed = (c, t, q) => { const H = homesOf(c), m = H && H.get(t); if (!m || m[1] !== HOME_UP) return 1; if (!(m[2] > 0)) return 1; const v = ((m[2] - wearOf(c, m, yearOf(c))) / m[2] - h2(t, q, 79) * 0.4) / (0.3 + h2(t, q, 80) * 0.28); return v < 0 ? 0 : v < 0.66 ? 0.5 : 1; }; // (the time table of `course`: finished houses once looked like bare timber from afar)
  const now = (fn) => { live = true; try { return fn(); } finally { live = false; } }; // what fn would find if all clocks were right (is a picture out of date?)
  function when(x, y, year = WoodView.year) { const o = Math.floor(h2(Math.floor(x), Math.floor(y), 77) * STEP); return Math.floor((year + o) / STEP) * STEP - o; }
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
    const H = homesOf(o), m = H && H.get(t); if (!m) return null; let w = wearOf(o, m, year);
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
    look(); const o = src(c), gone = goneOf(c) !== undefined;
    if (i.sub && !gone) return outside(c, i);
    const need = i.sub ? 1 : Math.max(i.k + 1, i.k > 0 && i.min ? i.min : 0), stands = need <= sizeOf(c), t = c.footprint[Math.min(need, c.footprint.length) - 1], tx = (i.x / A) | 0, ty = (i.y / A) | 0, year = when(tx, ty, yearOf(c));
    const H = homesOf(c); let m = H && H.get(t); if (!m) return (stands || need <= heldOf(c)) && !gone ? anew(c, i, i.t === 'house' ? renew(i, year) : WHOLE, year) : NONE;
    if (i.sub && m[1] !== HOME_LEFT) return WHOLE; const st = course(c, i, m, wear(o, t, year, gone), year);
    return st === NONE || gone || m[1] !== HOME_UP ? st : anew(c, i, st, year);
  }
  // A building of its own late beginning (the lighthouse waits for its breakwater), or one that came with a new plan of the town (`since`: a palace for a new
  // capital, a house where a street has gone) is built like any other, though its tile has long been settled
  function anew(c, i, st, year) {
    if (i.t === 'prop' && i.v < 0.55 && !i.since) return st; let v = 2; if (i.late) v = TownHarbor.grown(c, i.late); else if (i.since !== undefined) v = pace2(i, shownAge(c, i.since, year, BUILD, i.tok));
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
    const lv = TownPlan.levelOf(c), year = when((i.x / A) | 0, (i.y / A) | 0, yearOf(c)); if (i.sub <= lv.n) { const u = lv.up[i.sub], v = u === undefined ? 2 : pace2(i, shownAge(c, u, year)); return v >= 1 ? anew(c, i, WHOLE, year) : v <= 0 ? NONE : i.t === 'house' || i.t === 'lm' ? along(v, RISE) : deg(SITE, v); }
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
    look(); const o = src(c), gone = goneOf(c) !== undefined, H = homesOf(c), m = H && H.get(c.footprint[k]); if (!m) return k < sizeOf(c) && laid && !gone ? 1 : 0;
    if (m[1] === HOME_BURNT) return laid ? 1 : 0; const w = wear(o, c.footprint[k], when((x / A) | 0, (y / A) | 0, yearOf(c)), gone);
    if (m[1] === HOME_UP) return laid ? (m[2] > 0.98 || w < 0.4 ? 1 : Math.round(20 - w * 12) / 20) : 0; return laid ? Math.round(clamp(1 - (w - 0.25) / 0.7) * 20) / 20 : 0;
  }
  const share = (v) => Math.round(clamp(v) * 16) / 16;
  function tile(i) { // how much of a tile is still town ground, and how much of the wild plants stand there (null: never built on)
    look(); const l = holders.get(i); if (!l) return null; if (WoodView.back) { if (seenPast !== was.size + winds * 1024) { seenPast = was.size + winds * 1024; infos[2].clear(); } } else { if (seenYear !== WoodView.year) { seenYear = WoodView.year; infos[0].clear(); infos[1].clear(); } if (seenWinds !== winds) { seenWinds = winds; infos[0].clear(); } }
    const m = infos[mine && !live ? 3 : WoodView.back ? 2 : live ? 1 : 0]; let v = m.get(i); if (v !== undefined) return v; v = null; const N = world.size;
    for (const c of l) { const w = wear(c, i, when(i % N, (i / N) | 0, yearOf(c)), goneOf(c) !== undefined); if (w === null) continue; const town = share(1 - (w - 0.35) / 0.55); if (!v || town > v.town) v = { town, wild: share((w - 0.3) / 0.68) }; }
    m.set(i, v); return v;
  }
  // The share of the wild plants that stand on a tile of a town (0: none, as in any living town)
  const wild = (i) => { const v = tile(i); return v ? v.wild : 0; };
  const cover = (set) => { look(); for (const r of state.remains || []) for (const t of r.homes.keys()) { const v = tile(t); if (v && (v.wild < 1 || v.town > 0)) set.add(t); } }; // the ground of the ruins
  // ---- pictures ----
  const look2 = (it, l) => (l ? Object.assign({}, it, { sd: it.sd + l * 7919, sh: (h2(it.sd, l, 3) * TownPlan.SHAPES) | 0, r: [it.r[0], h2(it.sd, l, 11), h2(it.sd, l, 12), h2(it.sd, l, 13), h2(it.sd, l, 14)] }) : it);
  const mix2 = (c, k, r, g, b) => (0xff000000 | (((c >>> 16) & 255) * (1 - k) + b * k) << 16 | (((c >>> 8) & 255) * (1 - k) + g * k) << 8 | ((c & 255) * (1 - k) + r * k)) >>> 0;
  const glows = (r, g, b) => r > 236 && g > 100 && g < 215 && b < 120; // the fire of a forge or an oven: out for long where nobody lives
  const ember = (c) => glows(c >> 16, (c >> 8) & 255, c & 255);
  function age(f, w, d, h, sd, g = 2) { // years of neglect over a finished picture: pale walls, moss, missing tiles, ivy
    Pix3D.weather(f, w, d, h, (c, x, z, y) => {
      if (glows(c & 255, (c >> 8) & 255, (c >> 16) & 255)) return 0xff242a33; const a = h2(x >> 1, (y - z) >> 1, sd), b = h2(x / 3 | 0, (y - z) / 3 | 0, sd + 1), hole = h2((x + sd) / 5 | 0, (y - z) / 4 | 0, sd + 2);
      if (z > 8 && hole < g * 0.065 && a < 0.85) return a < 0.25 ? 0xff2e4258 : 0xff1c2226; // holes in the roof, a rafter showing
      if (z < 6 + g * 2 && b < 0.08 + g * 0.07) return a < 0.5 ? 0xff3e7a52 : 0xff4f8f62; if (b > 0.95 - g * 0.07) return mix2(c, 0.45, 0x6a, 0x7a, 0x4a); return mix2(c, 0.12 + g * 0.11, 0x7c, 0x74, 0x68);
    });
  }
  const T1 = 0xc79a5e, T2 = 0xa97b45, T3 = 0x8a6236;
  // Timber of something that was given up half built (rot 1-3): it turns grey, the whole frame leans over, one beam after the other is gone
  let rot = 0, rotSd = 0, beam = 0, rotTo = null; const ROT_TO = { plain: 0x807a6c, hill: 0x807a6c, wood: 0x5f6a48, shore: 0xaeada2, sand: 0xc9b38c, dune: 0xc2b594, snow: 0x747678, rock: 0x857f76 }; // (its colour: bleached in the desert, silver by the sea, green in the wood)
  const rotten = (g, sd, fn, kind = 'plain') => { rot = g; rotSd = sd; beam = 0; rotTo = ROT_TO[kind] || ROT_TO.plain; try { fn(); } finally { rot = 0; } };
  const lean = (p) => [p[0] + p[2] * rot * (h2(rotSd, 1, 62) < 0.5 ? -0.12 : 0.12), p[1], p[2] * (1 - rot * 0.03)], grey = (c) => { const k = rot * 0.24, q = (s, v) => (((c >> s) & 255) * (1 - k) + v * k) | 0; return q(16, rotTo >> 16) << 16 | q(8, (rotTo >> 8) & 255) << 8 | q(0, rotTo & 255); };
  const wood = (a, b, c) => { if (!rot) return line(a, b, c); if (h2(rotSd, beam++, 61) >= rot * 0.15) line(lean(a), lean(b), grey(c)); };
  function planks(f, x, y, n, sd) { for (let q = 0; q < n; q++) box(f, x - 4, y - 1.4 + q * 0.5, x + 4, y + 1.4 - q * 0.5, q * 1.1, q * 1.1 + 1, h2(sd, q) < 0.5 ? T1 : T2, 0xd8b070); }
  // ---- the shape of a house ----
  // S = {draw, h, big}: draw() paints the whole house or public building (townplan.js), so a building site, a ruin and a heap all have the ground plan,
  // the roofs, the towers and the colours of the very building that stands or stood there. `outline` = its plan (Pix3D.plan) without what lies inside something else
  function outline(S) {
    if (S.plan) return S.plan; const o = plan(S.draw), at = (p) => (p.r ? [p.cx - p.r, p.cy - p.r, p.cx + p.r, p.cy + p.r] : [p.x0, p.y0, p.x1, p.y1]), size = (p) => { const [a, b, c, e] = at(p); return (c - a) * (e - b); };
    const low = o.parts.filter((p) => p.z0 < 10).sort((a, b) => size(b) - size(a)), parts = [], add = (p) => { const [a, b, c, e] = at(p); if (!parts.some((q) => { const [A0, B0, C0, E0] = at(q); return a > A0 - 1.6 && b > B0 - 1.6 && c < C0 + 1.6 && e < E0 + 1.6; })) parts.push(p); }; low.forEach(add); o.heaps.forEach(add);
    for (const r of o.roofs) if (r.z0 < 24) add(r.r ? Object.assign({}, r, { z0: 0, z1: 3 }) : { f: r.f, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, z0: 0, z1: 3 }); // (a roof on posts)
    S.open = !parts.length || (S.big && !o.roofs.length && !o.heaps.length && parts.every((p) => p.r && p.r < 5) && !parts.some((p) => p.z1 > 9)); // an open place: a park, a drill ground, salt pans
    if (S.open) parts.length = 0; if (S.open) parts.push({ f: S.f, x0: -S.w / 2, y0: -S.d / 2, x1: S.w / 2, y1: S.d / 2, z0: 0, z1: 3 });
    return (S.plan = { parts: parts.slice(0, 9), roofs: o.roofs, all: o.parts, posts: o.posts });
  }
  // fn(frame round the middle of the part, width, depth, part) for every part of the plan
  const each = (S, fn) => { for (const p of outline(S).parts) { const x = p.r ? p.cx : (p.x0 + p.x1) / 2, y = p.r ? p.cy : (p.y0 + p.y1) / 2, c = pt(p.f, x, y, 0); fn({ x: c[0], y: c[1], c: p.f.c, s: p.f.s, a: p.f.a }, p.r ? p.r * 2 : p.x1 - p.x0, p.r ? p.r * 2 : p.y1 - p.y0, p); } };
  const ring = (p, z, q, n) => pt(p.f, p.cx + p.r * Math.cos(q / n * Math.PI * 2), p.cy + p.r * Math.sin(q / n * Math.PI * 2), z);
  // How far a spot lies inside the walls of a plan: [distance to the nearest wall, inside?]
  function walls(S) {
    const L = []; each(S, (f, w, d, p) => L.push([f.x, f.y, f.c, f.s, w / 2, d / 2, p.r]));
    return (x, y) => { let near = 99, within = false; for (const [fx, fy, c, s1, a, b, r] of L) { const X = x - fx, Y = y - fy; let e; if (r) { const q = Math.hypot(X, Y); if (q < r) within = true; e = Math.abs(q - r); } else { const u = Math.abs(X * c + Y * s1) - a, v = Math.abs(-X * s1 + Y * c) - b; if (u < 0 && v < 0) { within = true; e = Math.min(-u, -v); } else e = Math.hypot(Math.max(0, u), Math.max(0, v)); } if (e < near) near = e; } return [near, within]; };
  }
  // A place of work that is the ground itself (S.make = 'ground': clay pits, peat cuttings, rows of vines...): it is dug and laid out from the back to the front
  // (way 'new', q = how much of it is there), and later grown over from the edges and in patches ('left', 'burnt', 'down')
  function works(f, w, d, sd, q, S, way, g = 0) {
    const fresh = way === 'new', at = (X, Y) => { const a = X - f.x, b = Y - f.y, u = (a * f.c + b * f.s) / w, v = (-a * f.s + b * f.c) / d, n = soft(X, Y, 5, sd + 3) * 0.7 + h2(X | 0, Y | 0, sd) * 0.3; return fresh ? (v + 0.5) * 0.85 + n * 0.15 : Math.max(Math.abs(u), Math.abs(v)) * 0.9 + n * 0.55; };
    const o = { base: 0x9c8058, panes: PANES, big: true, seed: sd, keep: 1, stack: 0, fresh: fresh && q < 1, floor: 0x9c8058, high: (X, Y) => (fresh ? (at(X, Y) <= q ? 99 : 0) : (way === 'burnt' ? 5 : 8 - g * 1.8) * (0.2 + soft(X, Y, 6, sd + 5) * 1.2)) };
    if (fresh) o.young = q * 0.75; o.col = (c, X, Y, z) => { if (at(X, Y) > q) return -1; if (fresh) return c; if (ember(c)) return 0x2b2a24; const n = h2(X >> 1, (Y - z) >> 1, sd); return way === 'burnt' ? mul(c, 0.55 + n * 0.25) : n < g * 0.14 ? 0x7a8a50 : mul(c, 0.9 - g * 0.05 + n * 0.08); };
    wreck(o, S.draw); if (!fresh) return; const x = w / 2, y = d / 2; for (const [a, b] of [[-x, -y], [x, -y], [x, y], [-x, y]]) wood(pt(f, a, b, 0), pt(f, a, b, 4), T2); if (q < 0.7) for (const s of [-y, y]) line(pt(f, -x, s, 3), pt(f, x, s, 3), 0xd8ceb0);
    if (q < 1) { const v = Math.min(y, -y + (q + 0.06) * d); for (let k = 0; k < w * 0.7; k++) { const p = pt(f, (h2(sd, k, 51) - 0.5) * w * 0.96, v + (h2(sd, k, 52) - 0.5) * 3, 0); dot(p[0], p[1], 0.6 + h2(sd, k, 53), h2(sd, k, 54) < 0.5 ? 0x7d5c3a : 0x9c8058, 1 + (k % 3 === 0)); } planks(f, x * 0.4, y + 3, 2, sd); } // the earth that was thrown up last
  }
  function site(f, w, d, sd, g, S) { if (S.make === 'ground') { works(f, w, d, sd, g * 0.08, S, 'new'); return; } // pegs and cords, trenches where the walls will stand, the first course of stones, timber and stones lying ready
    const x = w / 2, y = d / 2, earth = (u, v) => { const r = h2(u | 0, v | 0, sd); return (!g && r > 0.55) || (rot && h2(u / 2 | 0, v / 2 | 0, sd + 9) < rot * 0.26) ? 0x7f9f4e : r < 0.3 ? 0x8a6f48 : 0x9c8058; }, wall = (u, v) => (h2(u / 2 | 0, v | 0, sd) < 0.4 ? 0x9a948a : 0xb4aea2);
    each(S, (F, W, D, p) => {
      const a = W / 2, b = D / 2; if (p.r) { const o = []; for (let q = 0; q < 14; q++) o.push(ring(p, 0.3, q, 14)); poly(o.map((v) => [v[0], v[1], v[2], v[0], v[1]]), earth); if (g) for (let q = 0; q < p.r * 4; q++) { const c = ring(p, 0, q, Math.floor(p.r * 4)); dot(c[0], c[1], 0.6 * g, q % 3 ? 0xb4aea2 : 0x9a948a, 2); } return; }
      box(F, -a, -b, a, b, 0, 0.3, null, earth); if (g) for (const [A0, B0, C0, E0] of [[-a, -b, a, -b + 1.4], [-a, -b, -a + 1.4, b], [a - 1.4, -b, a, b], [-a, b - 1.4, a, b]]) box(F, A0, B0, C0, E0, 0, 0.6 * g, wall, 0xc4beb2);
    });
    for (const [a, b] of [[-x - 2, -y - 2], [x + 2, -y - 2], [x + 2, y + 2], [-x - 2, y + 2]]) wood(pt(f, a, b, 0), pt(f, a, b, 4), T2); if (g < 3 && !rot) for (const s of [-y, y]) line(pt(f, -x - 2, s, 3), pt(f, x + 2, s, 3), 0xd8ceb0); if (g > rot) planks(f, x * 0.3, y + 3.5, g - rot, sd); for (let q = 0; q < 2 + g - rot; q++) { const a = pt(f, -x * 0.7 + q * 1.8, y + 3 + (q & 1), 1); dot(a[0], a[1], a[2], q & 1 ? 0xa9a398 : 0xc0baae, 2); }
  }
  function beams(f, w, d, sd, g, base, S, kind) { // the timber frame of every part and roof, not yet filled in, with a ladder at the front
    if (S.make === 'ground') { works(f, w, d, sd, 0.3 + g * 0.2, S, 'new'); return; } const o = outline(S); if (S.make !== 'frame' && !S.open) { raise(f, w, d, sd, g, base, S, kind); return; } site(f, w, d, sd, 3, S); const fill = (u, v) => (h2(u / 2 | 0, v / 2 | 0, sd) < 0.2 ? (rot ? 0x5a5040 : mul(base, 0.82)) : rot && h2(u / 3 | 0, v / 2 | 0, sd + 4) < rot * 0.16 ? 0x7f8a58 : mul(base, 0.95 - rot * 0.06)); let top = 9;
    const post = (p, q, n, h) => (g < 1 && h2(sd, q, 31) < 0.4 ? h * 0.5 : h);
    for (const p of o.all) {
      if (g < 1 && p.z0 > 10) continue; const F = p.f, z0 = p.z0, h = p.z1, bands = []; for (let z = z0 + 1.8; z < h - 4; z += 8) bands.push(z); if (g) bands.push(h);
      if (p.r) { const n = Math.max(6, Math.round(p.r * 1.7)); if (g > 2) drumOf(p, h, fill); for (let q = 0; q < n; q++) { wood(ring(p, z0, q, n), ring(p, post(p, q, n, h), q, n), q & 1 ? T2 : T1); for (const z of bands) wood(ring(p, z, q, n), ring(p, z, q + 1, n), T2); } continue; }
      const x0 = p.x0 + 0.6, x1 = p.x1 - 0.6, y0 = p.y0 + 0.6, y1 = p.y1 - 0.6, n = Math.max(1, Math.round((x1 - x0) / 6)), m = Math.max(1, Math.round((y1 - y0) / 6)); if (z0 < 1) top = Math.max(top, Math.min(h, 16));
      if (g > 2) box(F, x0, y0, x1, y1, z0, h, fill, 0x6a5844); for (const z of bands) { for (const s of [y0, y1]) wood(pt(F, x0, s, z), pt(F, x1, s, z), T1); for (const s of [x0, x1]) wood(pt(F, s, y0, z), pt(F, s, y1, z), T2); }
      for (let q = 0; q <= n; q++) { const u = x0 + (x1 - x0) * q / n; for (const s of [y0, y1]) wood(pt(F, u, s, z0), pt(F, u, s, post(p, q, n, h)), q % n ? T2 : T1); } if (g < 1) continue;
      for (let q = 1; q < m; q++) { const v = y0 + (y1 - y0) * q / m; for (const s of [x0, x1]) wood(pt(F, s, v, z0), pt(F, s, v, h), T3); }
      const b = (x1 - x0) / n; if (h - z0 > 6) { wood(pt(F, x0, y1, z0 + 1.8), pt(F, x0 + b, y1, h), T3); wood(pt(F, x1, y1, z0 + 1.8), pt(F, x1 - b, y1, h), T3); }
    }
    for (const [a, b] of o.posts) wood(a, [b[0], b[1], g < 1 ? (a[2] + b[2]) / 2 : b[2]], T1);
    if (g > 1) rafters(o.roofs, g);
    if (rot || g < 1 || S.open) return; ladder(f, w, d, top);
  }
  function rafters(roofs, g) {
    for (const p of roofs) {
      const F = p.f, z = p.z0, t = z + p.rise; if (p.r) { const c = pt(F, p.cx, p.cy, t), n = 8; for (let q = 0; q < n; q++) { const a = ring(p, z, q, n); if (!p.dome) wood(a, c, q & 1 ? T2 : T1); else { const e = [a[0] * 0.75 + c[0] * 0.25, a[1] * 0.75 + c[1] * 0.25, z + p.rise * 0.72]; wood(a, e, T1); wood(e, c, T2); } } continue; }
      const m = (p.y0 + p.y1) / 2, l = p.x1 - p.x0, n = Math.max(1, Math.round(l / 6)), i = p.hip ? Math.min(l, p.y1 - p.y0) / 2 * p.hip : 0; for (let q = 0; q <= n; q++) { const u = p.x0 + l * q / n, r = Math.max(p.x0 + i, Math.min(p.x1 - i, u)); wood(pt(F, u, p.y0, z), pt(F, r, m, t), T2); wood(pt(F, u, p.y1, z), pt(F, r, m, t), T1); }
      if (g > 2) for (let q = 1; q < 4; q++) { const k = i * q / 4; for (const s of [p.y0, p.y1]) wood(pt(F, p.x0 + k, s + (m - s) * q / 4, z + p.rise * q / 4), pt(F, p.x1 - k, s + (m - s) * q / 4, z + p.rise * q / 4), T2); } wood(pt(F, p.x0 + i, m, t), pt(F, p.x1 - i, m, t), 0xe0b878);
    }
  }
  function ladder(f, w, d, top) {
    const x = w / 2, y = d / 2, h = top, l = pt(f, x * 0.5, y + 3, 0), t = pt(f, x * 0.5, y + 0.6, h); wood([l[0] - 1.4, l[1], 0], [t[0] - 1.4, t[1], h], 0xd8b070); wood([l[0] + 1.4, l[1], 0], [t[0] + 1.4, t[1], h], 0xd8b070); for (let z = 2; z < h; z += 2) { const u = z / h; wood([l[0] - 1.4 + (t[0] - l[0]) * u, l[1] + (t[1] - l[1]) * u, z], [l[0] + 1.4 + (t[0] - l[0]) * u, l[1] + (t[1] - l[1]) * u, z], 0xd8b070); }
  }
  // Walls of stone, brick, mud or logs go up course by course, not as a frame: the building itself as high as it has come (g = 0-3), scaffold poles before it, a hoist
  // at the big ones, the rafters last. Given up (rot 1-3) the walls crumble from the top, in the way of the country (`kind`)
  function raise(f, w, d, sd, g, base, S, kind) {
    site(f, w, d, sd, 3, S); const o = outline(S), H = Math.min(64, Math.max(8, ...o.all.map((p) => p.z1))), mud = S.make === 'brick', level = (2.5 + H * [0.2, 0.44, 0.72, 0.97][g]) * (1 - rot * 0.13), q = { base, panes: PANES, big: S.big, seed: sd, fresh: true }, t = rot && Relics.tone(kind);
    q.high = (X, Y) => q.up + Math.max(0.9, level + (rot ? (soft(X, Y, mud ? 9 : 6, sd + 3) - 0.62) * (3 + rot * (mud ? 4.5 : 3.2)) + (mud ? 0 : (h2(X / 2 | 0, Y / 2 | 0, sd) - 0.5) * 2) - (soft(X, Y, 12, sd + 8) < rot * 0.13 ? level * 0.6 : 0) : S.make === 'log' ? (h2(X / 6 | 0, Y / 6 | 0, sd) < 0.5 ? 0 : 1.6) : Math.floor(h2(X / 7 | 0, Y / 7 | 0, sd) * 3) * 1.5 - 1.5));
    q.floor = (u, v) => (h2(u | 0, v | 0, sd) < 0.3 ? 0x8a6f48 : rot && h2(u / 2 | 0, v / 2 | 0, sd + 9) < rot * 0.24 ? (GRAINS[kind] ? 0xb59a6c : 0x7f8f4e) : 0x9c8058);
    q.col = (c, X, Y, z) => { if (z < 0.5) return c; if (PANES.has(c) || ember(c)) return 0x33302a; if (!rot) return c; const n = soft(X, Y - z, 5, sd + 7), m = h2(X >> 1, (Y - z) >> 1, sd); if ((kind === 'wood' || kind === 'plain' || kind === 'hill') && n > 0.86 - rot * (kind === 'wood' ? 0.13 : 0.07)) return m < 0.4 ? 0x5f8f4a : 0x6f9a52; if (kind === 'shore' && n > 0.8 - rot * 0.06) return m < 0.5 ? 0xe4e2d6 : 0xc79a4a; /* (salt and yellow lichen) */ return t(mul(c, 0.9 + m * 0.12)); };
    wreck(q, S.draw); if (g > 1 && rot < 2) rafters(o.roofs.filter((p) => p.z0 < level + 5 && (g > 2 || p.z0 < H * 0.7)), g);
    const x = w / 2 + 2, y = d / 2 + 2.4, z = Math.min(level + 4, H + 4), n = Math.max(1, Math.round(w / 11)); if (g || !S.big) { for (let k = 0; k <= n; k++) { const u = -x + 2 * x * k / n; wood(pt(f, u, y, 0), pt(f, u, y, z), k & 1 ? T2 : T1); } for (let v = 5; v < z - 1; v += 8) { wood(pt(f, -x, y, v), pt(f, x, y, v), T3); wood(pt(f, -x, y - 1, v), pt(f, x, y - 1, v), 0xd8b070); } }
    if (S.big && w > 21 && g) Relics.crane(f, w, d, sd, Math.min(z, 34), wood); if (!rot) { Relics.stock(S, f, w, d, sd, g, 'plain'); if (!S.big && g) ladder(f, w, d, Math.min(level, 16)); }
  }
  const drumOf = (p, h, tex) => Pix3D.drum(p.f, p.cx, p.cy, p.r - 0.5, p.r - 0.5, 12, p.z0, h, tex, 0x6a5844);
  function scaffold(f, w, d, h, g = 0) { // poles and walkways round a house that is being done up
    const x = w / 2 + 2, y = d / 2 + 2.4, n = Math.max(2, Math.round(w / 7)), H = g > 2 ? 8 : h + 3;
    for (let q = 0; q <= n; q++) { const u = -x + 2 * x * q / n; wood(pt(f, u, y, 0), pt(f, u, y, H), T1); } for (const s of [-x, x]) for (const v of [-y + 3, 0]) wood(pt(f, s, v, 0), pt(f, s, v, H), T2);
    for (const z of h > 12 && g < 3 ? [6, 13] : [6]) { for (const o of [0, -1, -2]) wood(pt(f, -x, y + o, z), pt(f, x, y + o, z), o ? 0xd8b070 : T3); for (const s of [-x, x]) wood(pt(f, s, -y + 3, z), pt(f, s, y, z), T1); }
    wood(pt(f, -x, y, 0), pt(f, -x + 2 * x / n, y, 6), T3); wood(pt(f, x, y, 0), pt(f, x - 2 * x / n, y, 6), T3); planks(f, 0, y + 2.6, 2, 3);
  }
  // What is left standing of a building: the building itself, cut off along a ragged line (Pix3D.wreck). One corner at the back holds out longest, often with a
  // piece of the roof and a gable; the front has fallen first. way: 'left' (moss, ivy, weather), 'dry' (left in a desert or in the snow), 'burnt' (soot, ash), 'down' (being pulled down, clean)
  const PANES = new Set([0xe8b95a, 0x31465c, mul(0x31465c, 1.7), 0x4b6fb0, mul(0x4b6fb0, 1.7)]), greens = (S) => { if (S.big) wreck({ plan: true, plants: true }, S.draw); }; // the trees of a park or a churchyard outlive it
  function shell(f, w, d, sd, base, g, S, way) {
    outline(S); const dry = way === 'dry', r = (q, k) => h2(sd, q, k), burnt = way === 'burnt', down = way === 'down', low = burnt ? 1 : 1.12 - g * 0.21, H = S.big ? Math.max(9, Math.min(34, S.h)) : S.h, mean = (S.big ? 3 + H * 0.24 : 6.5) * low, peak = (S.big ? H * 0.62 : H * 0.8) * low, cx = (r(1, 40) < 0.5 ? -1 : 1) * w * 0.42, cy = -d * (0.15 + r(1, 41) * 0.3), R = Math.max(9, w * 0.52), gap = r(1, 42) * 3;
    const o = { base, panes: PANES, big: S.big, seed: sd, keep: 1.1 - g * 0.18, stack: r(2, 1) < (burnt ? 0.8 : down ? 0.4 : 0.62) ? (13 + r(2, 3) * 5) * (burnt ? 1 : low) : 0 };
    o.high = (X, Y) => { const a = X - f.x, b = Y - f.y, u = a * f.c + b * f.s, v = -a * f.s + b * f.c, e = Math.max(0, 1 - Math.hypot(u - cx, v - cy) / R); return o.up + Math.max(0.9, (mean * (0.25 + 1.3 * soft(X, Y, S.big ? 13 : 6, sd + 3)) + peak * Math.min(1, e * 1.7) * (0.75 + 0.35 * r(3, 1))) * (v > d * 0.28 ? 0.55 : 1) + (h2(X / 2 | 0, Y / 2 | 0, sd + 1) - 0.5) * (S.big ? 2 : 2.6) - (Math.abs(u - gap) < 2 && v > 0 ? 4 : 0)); };
    o.floor = burnt ? (u, v) => { const n = h2(u | 0, v | 0, sd), m = h2(u / 3 | 0, v / 3 | 0, sd + 1); return m < 0.34 ? (n < 0.5 ? 0x6a5f52 : 0x5c5247) : m < 0.6 ? (n < 0.4 ? 0x83786a : 0x756a5d) : n < 0.15 ? 0xa1978a : 0x5f5346; }
      : down ? (u, v) => (h2(u | 0, v | 0, sd) < 0.3 ? 0x8a6f48 : 0x9c8058) : (u, v) => { const n = h2(u | 0, v | 0, sd) + g * 0.08; return n < 0.36 ? 0x7d7a50 : n < 0.7 ? 0x877a62 : 0x6f8a48; };
    const glass = (c) => PANES.has(c) || ember(c); // nobody is in: windows are holes
    o.col = burnt ? (c, X, Y, z) => { if (z < 0.5) return c; if (glass(c)) return 0x1f1a17; const t = z / (o.high(X, Y) + 0.1), n = h2(X | 0, (Y - z) | 0, sd); return mul(c, t > 0.72 ? 0.5 + n * 0.12 : t > 0.4 && n < 0.45 ? 0.68 : 0.86); }
      : (c, X, Y, z) => { if (z < 0.5) return c; if (glass(c)) return 0x2b2a24; if (down) return c; if (dry) return mul(c, 0.72 + h2(X >> 1, (Y - z) >> 1, sd) * 0.14); const n = h2(X >> 1, (Y - z) >> 1, sd), m = soft(X, Y - z, 5, sd + 7); return m > 0.8 - g * 0.09 && n < 0.8 ? (n < 0.4 ? 0x5f8f4a : 0x6f9a52) : mul(c, 0.86 + n * 0.12 - g * 0.03); };
    wreck(o, S.draw); if (down || S.open) return o; const C = burnt ? [0x4a3a2e, 0x5a4636, 0x33271f] : [0x7a6248, 0x5c4a38, 0x6b553f];
    let k = 0; for (const p of outline(S).parts) { // in every part: rafters that slid down from the walls, stones that fell in
      const P = p.r ? [p.cx - p.r * 0.7, p.cy - p.r * 0.7, p.cx + p.r * 0.7, p.cy + p.r * 0.7] : [p.x0 + 1.5, p.y0 + 1.5, p.x1 - 1.5, p.y1 - 1.5], pw = P[2] - P[0], pd = P[3] - P[1], n = Math.min(7, Math.round(pw * pd / 75) + (p.r ? 0 : 1)), z = o.up;
      for (let q = 0; q < n; q++, k++) { const x = P[0] + r(k, 9) * pw, y = P[1] + r(k, 10) * pd * 0.3, l = Math.min(pd * (0.4 + r(k, 11) * 0.5), 12), a = pt(p.f, x, y, 0); line([a[0], a[1], z + Math.min(8, 2 + r(k, 12) * 7) * Math.min(1, low)], pt(p.f, Math.max(P[0], Math.min(P[2], x + (r(k, 13) - 0.5) * 9)), Math.min(P[3], y + l), z + 0.8), C[k % 3]); }
      for (let q = 0; q < n + 2; q++, k++) { const x = P[0] + (r(k, 14) * 1.16 - 0.08) * pw, y = P[1] + (r(k, 15) * 1.16 - 0.04) * pd, t = 0.7 + r(k, 16) * 1.1, c = burnt ? 0.62 : 0.85; box(p.f, x - t, y - t * 0.7, x + t, y + t * 0.7, z, z + 0.7 + r(k, 17) * 1.7, mul(base, c * 0.86), mul(base, c * 1.12)); }
    } return o;
  }
  function fallen(f, w, d, sd, base, g, S, dry = false) { if (S.make === 'ground') { greens(S); works(f, w, d, sd, 0.86 - g * 0.13, S, 'left', g); return; } // the roof has come down: broken walls round a tangle of rafters, ivy, a young tree inside
    shell(f, w, d, sd, base, g, S, dry ? 'dry' : 'left'); const r = (q, k) => h2(sd, q, k);
    if (g && r(1, 13) < 0.3 + g * 0.2) Flora.put(g < 2 || r(1, 14) < 0.4 ? 'bush' : wildling('birch', f.x, f.y) + (g - 2), sd, f.x + (r(1, 15) - 0.5) * w * 0.4, f.y);
  }
  function ruin(f, w, d, sd, base, S, kind = 'plain') { // burnt out: sooty walls, ash and charred rafters inside, the chimney still up
    if (S.make === 'ground') { greens(S); works(f, w, d, sd, 0.95, S, 'burnt'); Relics.lay(S, f, w, d, sd, kind); return; } shell(f, w, d, sd, base, 0, S, 'burnt'); for (let q = 0; q < 6; q++) { const c = pt(f, (h2(sd, q, 11) - 0.5) * (w + 5), (h2(sd, q, 12) - 0.5) * (d + 5), 0.6); dot(c[0], c[1], c[2], q & 1 ? 0x4f463d : 0x6b6055, 1); }
    Relics.lay(S, f, w, d, sd, kind); if (S.open) return;
    if (GRAINS[kind]) { if (kind === 'snow') dust(f, w, d, S.big ? 40 : 18, sd, kind, -0.4); drift(f, w, d, sd, kind, kind === 'snow' ? 2.8 : 2.4, 0.06, 7); return; } // (snow on the black walls, sand blown against them)
    if (kind === 'rock' || kind === 'hill') scree(f, w, d, sd, kind === 'rock' ? 8 : 3, 0x7d786f); else if (kind === 'shore') { shingle(f, w, d, sd, 1); drifts(f, w, d, sd, 1); } else if (kind === 'wood') for (let q = 0; q < 4; q++) Flora.put('fern', sd + q, f.x + (h2(sd, q, 17) - 0.5) * w * 1.1, f.y + d * (0.2 + h2(sd, q, 18) * 0.35));
    if (h2(sd, 4, 1) < 0.5) for (let q = 0; q < 5; q++) { const c = pt(f, (h2(sd, q, 15) - 0.5) * w, d / 2 - 1 + h2(sd, q, 16) * 2, 0.6); dot(c[0], c[1], c[2], q & 1 ? 0x6f9a4a : 0x86b456, 1); } // weeds take over
  }
  // Trodden earth where a house stood, with a ragged edge; grass closes in on it from outside and in patches (bare: 1 = all earth, 0 = nothing left)
  function plot(f, w, d, sd, bare) {
    const R = Math.hypot(w, d) / 2 + 3; for (let y = Math.floor(f.y - R); y <= f.y + R; y++) for (let x = Math.floor(f.x - R); x <= f.x + R; x++) {
      const X = x - f.x, Y = y - f.y, u = (X * f.c + Y * f.s) / (w / 2 + 1), v = (-X * f.s + Y * f.c) / (d / 2 + 1), e = 1 - (u * u * u * u + v * v * v * v), n = h2(x >> 2, y >> 2, sd) * 0.5 + h2(x >> 1, y >> 1, sd) * 0.32 + h2(x, y, sd) * 0.18;
      if (Math.min(1, e * 1.6) * 0.75 + n * 0.75 < 1.32 - bare * 0.85) continue; const m = h2(x >> 1, y >> 1, sd + 3); flat(x, y, m < 0.1 ? 0xa3977c : m < 0.45 ? 0x937f59 : m < 0.8 ? 0x8a7650 : 0x7f8a4c);
    }
  }
  function stones(f, w, d, sd, n, base, S) { // what is left of the footing: short rows of stones along the lines of its walls
    const r = (q) => h2(sd, q, 41); let k = 0; for (const p of outline(S).parts) {
      const m = Math.max(1, Math.round(n * (p.r ? 1.2 : 1) * Math.min(1, ((p.r ? p.r * 2 : p.x1 - p.x0) + 4) / w))); for (let q = 0; q < m; q++, k++) { const s = 0.9 + r(k) * 0.9, row = q + (r(k + 60) < 0.3 ? 0.35 : 0);
        if (p.r) { const c = ring(p, 0, row * 1.1 + r(1) * 9, Math.max(6, p.r * 2.2)), F = frame(c[0], c[1], p.f.a + row); box(F, -s, -1, s, 1, 0, 0.8 + r(k + 20) * 1.6, mul(base, 0.8), r(k + 40) < 0.35 ? 0x7f9f5a : base); continue; }
        const l = p.x1 - p.x0, e = p.y1 - p.y0, u = row * 3.1, up = u < l - 1; if (!up && u - l > e - 1) break; const X = up ? p.x0 + 1 + u : r(2) < 0.5 ? p.x0 + 1 : p.x1 - 1, Y = up ? p.y0 + 1 : p.y0 + 2 + u - l; box(p.f, X - (up ? s * 1.3 : 1), Y - (up ? 1 : s * 1.2), X + (up ? s * 1.3 : 1), Y + (up ? 1 : s * 1.2), 0, 0.8 + r(k + 20) * 1.8, mul(base, 0.8), r(k + 40) < 0.35 ? 0x7f9f5a : base); }
    }
  }
  const tufts = (f, w, d, sd, n) => { for (let q = 0; q < n; q++) { const p = pt(f, (h2(sd, q, 21) - 0.5) * w * 0.9, (h2(sd, q, 22) - 0.3) * d * 0.8, 0); Flora.put('tuft', sd + q * 5, p[0], p[1]); } }; // tall grass and nettles in clumps
  function heap(f, w, d, sd, base, g, S) { if (S.make === 'ground') { greens(S); works(f, w, d, sd, 0.42 - g * 0.09, S, 'left', 3); tufts(f, w, d, sd, 2 + g); return; } // the walls have come down to low banks of stones and earth that still show the plan, green from the edges on
    const r = (q, k) => h2(sd, q, k), at = walls(S), top = outline(S) && S.open ? 2.4 - g * 0.4 : (S.big ? 8.5 : 7) - g * 1.2, R = Math.hypot(w, d) / 2 + 3, kx = (r(1, 40) < 0.5 ? -1 : 1) * w * 0.42, ky = -d * (0.15 + r(1, 41) * 0.3); each(S, (F, W, D) => plot(F, W, D, sd, 0.85 - g * 0.15));
    const high = (x, y) => { const [e, within] = at(x, y), X = x - f.x, Y = y - f.y, u = X * f.c + Y * f.s, v = -X * f.s + Y * f.c, bank = 3.4 + g * 0.5, a = Math.max(0, 1 - (e / bank) ** 2), n = soft(x, y, 5, sd + 1), c = Math.max(0, 1 - Math.hypot(u - kx, v - ky) / (w * 0.5)); return top * Math.max(a * (0.2 + 0.85 * n) * (v > d * 0.3 ? 0.7 : 1) * (0.8 + c * 0.7), within && !S.open ? 0.42 * soft(x, y, 6, sd + 2) - 0.02 : 0); }; greens(S);
    mound(f.x - R, f.y - R, f.x + R, f.y + R, high, (x, y, li, h) => { const m = h2(x >> 2, y >> 1, sd + 5), green = h2(x >> 2, y >> 2, sd + 6) < g * 0.2 + (S.open ? 0.4 : 0.1); return mul(green ? 0x7a9a50 : h < 2.2 && m < 0.6 ? 0x8f7f63 : m < 0.25 ? 0x9a8a6e : base, 0.8 + li + m * 0.25); });
    if (S.open) return; let k = 0; each(S, (F, W, D) => { for (let q = 0; q < Math.min(7, 2 + W * D / 90) - g; q++, k++) { const side = r(k, 5) < 0.6, u = side ? (r(k, 1) - 0.5) * W : (r(k, 6) < 0.5 ? -0.46 : 0.46) * W, v = side ? (r(k, 7) < 0.7 ? -0.46 : 0.46) * D : (r(k, 2) - 0.5) * D, z = 0.8 + r(k, 3); box(F, u - z, v - z * 0.7, u + z, v + z * 0.7, 0, 1.4 + r(k, 4) * 2.6 * (1.2 - g * 0.25), mul(base, 0.78), mul(base, 1.02)); } });
    if (g < 2) { line(pt(f, -w * 0.2, 1, 4), pt(f, w * 0.18, d * 0.3, 1), 0x6a5240); for (const p of outline(S).roofs) if (p.dome) dome(p, sd, g, base); } tufts(f, w, d, sd, 1 + g); if (g > 1) Flora.put(wildling('birch', f.x, f.y) + (g - 2), sd + 1, f.x - (r(1, 10) - 0.2) * w * 0.5, f.y - d * 0.2); if (r(1, 7) < 0.2 + g * 0.2) Flora.put('bush', sd, f.x + (r(1, 8) - 0.5) * w * 0.6, f.y + d * 0.3);
  }
  const dome = (p, sd, g, base) => { for (let q = 0; q < 2 - g; q++) { const c = pt(p.f, p.cx + (h2(sd, q, 74) - 0.5) * p.r, p.cy + (h2(sd, q, 75) - 0.3) * p.r, 0), F = frame(c[0], c[1], h2(sd, q, 76) * 6); poly([pt(F, -p.r * 0.4, 0, 0), pt(F, p.r * 0.4, 0, 0), pt(F, p.r * 0.25, -1.6, p.r * 0.75), pt(F, -p.r * 0.2, -1.6, p.r * 0.6)], mul(base, 1.1)); } }; // a last piece of its shell
  function patch(f, it, g) { // a garden is laid out: cords and turned earth, the fence post by post, the first green
    const x = it.w / 2, y = it.d / 2, n = Math.floor(it.w / 3); box(f, -x, -y, x, y, 0, 0.3, null, (u, v) => { const r = h2(u | 0, v | 0, it.sd), dug = v < it.d * (0.4 + g * 0.25); return !dug ? (r < 0.5 ? 0x86a552 : 0x7a9a4a) : g > 1 && (v | 0) % 3 === 0 && r < g * 0.13 ? 0x7fae4e : r < 0.3 ? 0x7d5c3a : 0x6d4f30; });
    for (let q = 0; q <= n; q++) for (const s of [-1, 1]) if (g > 0 && (q + (s > 0 ? 0 : n)) / (2 * n + 1) < g / 3) line(pt(f, -x + q * 3, s * y, 0), pt(f, -x + q * 3, s * y, 2.4), 0x9a7a50); if (g < 2) for (const s of [-y, y]) line(pt(f, -x, s, 1), pt(f, x, s, 1), 0xd8ceb0);
  }
  function weeds(f, w, d, sd, much, g, S) { // the bare plot: grass closes in over it, rows of the old footing are the last to be seen
    if (S) greens(S); if (S) each(S, (F, W, D) => plot(F, W, D, sd, [0.8, 0.55, 0.32, 0.12][g])); else plot(f, w, d, sd, [0.8, 0.55, 0.32, 0.12][g]); if (S) stones(f, w, d, sd, [9, 6, 4, 1][g], 0xa39c90, S); tufts(f, w, d, sd, [1, 3, 3, 2][g]);
    for (let q = 0; q < g - 1; q++) Flora.put(q ? 'bush' : wildling('birch', f.x, f.y) + (g > 2 ? 1 : 0), sd + q * 7, f.x + (h2(sd, q, 26) - 0.5) * w * 0.7, f.y + (h2(sd, q, 27) - 0.5) * d * 0.6); // and the young trees come up
  }
  function torn(f, w, d, sd, base, g, S, kind) { if (S.make === 'ground') { works(f, w, d, sd, 0.8 - g * 0.15, S, 'left', 0); return; } shell(f, w, d, sd, base, g, S, 'down'); if (GRAINS[kind] && !S.open) drift(f, w, d, sd, kind, 1.6 + g * 0.4, 0, 6); planks(f, -w * 0.2, d / 2 + 4, 2 + g, sd); if (S.big && S.make !== 'frame' && !S.open) Relics.stock(S, f, w, d, sd, 1, kind); } // half pulled down, sorted timber beside it
  // ---- how the country takes a house back: by the ground it stands on ----
  // Sand drifts up against the walls until the house lies under a dune, snow buries it, on a mountain it comes down as scree, the wood grows up through its
  // roof; on open country (and in towns there) grass closes in over it as above. All go by the same stages, so the timing is the same everywhere
  const wildling = (kind, x, y) => { const w = fate(x, y); return (w === 'snow' ? 'snowspruce' : w === 'rock' ? 'spruce' : w === 'sand' || w === 'dune' ? 'dry' : kind === 'oak' && world.temp[clamp(Math.floor(y / A), 0, world.size - 1) * world.size + clamp(Math.floor(x / A), 0, world.size - 1)] < 0.45 ? 'spruce' : kind); }; // the young tree that comes up here where a birch or an oak would elsewhere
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
  const shingle = (f, w, d, sd, g) => { for (let q = 0; q < 3 + g; q++) { const x = f.x + (h2(sd, q, 101) - 0.5) * w * 1.2, y = f.y + (h2(sd, q, 102) - 0.2) * d * 0.9; Flora.put('tuft', sd + q * 3, x, y); } }; // by the sea: tough grass in clumps...
  function drifts(f, w, d, sd, g) { // ...a little blown sand in the corners, driftwood and a torn net
    const c = GRAINS.dune, R = Math.hypot(w, d) / 2 + 4; for (let y = Math.floor(f.y - R); y <= f.y + R; y++) for (let x = Math.floor(f.x - R); x <= f.x + R; x++) { const X = x - f.x, Y = y - f.y, u = Math.abs(X * f.c + Y * f.s) / (w / 2 + 4), v = Math.abs(-X * f.s + Y * f.c) / (d / 2 + 4), n = soft(x, y, 7, sd + 6) * 0.75 + h2(x, y, sd) * 0.25; if (u * u * u * u + v * v * v * v < 1 && n < 0.26 + g * 0.06) flat(x, y, c[n < 0.18 ? 0 : 1]); }
    for (let q = 0; q < 2; q++) { const a = pt(f, (h2(sd, q, 103) - 0.5) * w, d / 2 + 1 + q * 2, 0.8); line(a, [a[0] + 6, a[1] + (h2(sd, q, 104) - 0.5) * 3, 1], q ? 0xb8b4a6 : 0xa49e90, 2); }
  }
  const lichen = (f, w, d, h, sd, g) => Pix3D.weather(f, w, d, h, (c, x, z, y) => { const n = soft(x, y - z, 4, sd + 9); return z < 1 ? c : n > 0.88 - g * 0.05 ? (h2(x >> 1, (y - z) >> 1, sd) < 0.5 ? 0xffd6e2e4 : 0xff4a9ac8) : mix2(c, 0.14 + g * 0.04, 0xc4, 0xc4, 0xb8); }); // salt and yellow lichen on what stands in the sea wind
  const grove = (f, w, d, sd, n, big) => { for (let q = 0; q < n; q++) { const r = h2(sd, q, 87), x = f.x + (h2(sd, q, 88) - 0.5) * w * 0.9, y = f.y + (h2(sd, q, 89) - 0.45) * d * 0.9; Flora.put(r < 0.35 ? 'bush' : r < 0.55 ? 'tuft' : wildling(r < 0.8 ? 'birch' : 'oak', x, y) + Math.max(0, Math.min(3, big - (q & 1))), sd + q * 11, x, y); } };
  // What a house, a big building or a garden looks like on its way out. s = WORN (the house is painted already), FALLEN, HEAP or WEEDS, g = its degree. False: the common way
  function taken(f, w, d, h, sd, s, g, base, kind, S) {
    if (kind === 'plain') return false;
    if (kind === 'shore' || kind === 'hill') { if (s === FALLEN || (s === HEAP && g < 2)) Relics.lay(S, f, w, d, sd, kind); }
    if (kind === 'shore') {
      if (s === WORN) { age(f, w, d, h, sd, g * 0.6); lichen(f, w, d, h, sd, g); } else if (s === FALLEN) { fallen(f, w, d, sd, base, g, S, true); lichen(f, w, d, S.big ? 40 : 18, sd, g); drifts(f, w, d, sd, g); } else if (s === HEAP) { heap(f, w, d, sd, mix(base, 0xc4c2b4, 0.35), g, S); drifts(f, w, d, sd, g + 1); } else { weeds(f, w, d, sd, 0.7, g, S); drifts(f, w, d, sd, 3 - g); } shingle(f, w, d, sd, s === WORN ? 0 : g); return true;
    }
    if (kind === 'hill') {
      if (s === WORN) { age(f, w, d, h, sd, g * 0.8); scree(f, w * 1.1, d * 1.2, sd, g * 2, base); } else if (s === FALLEN) { fallen(f, w, d, sd, base, g, S); scree(f, w, d, sd, 5 + g * 2, 0x96918a); } else if (s === HEAP) { heap(f, w, d, sd, mix(base, 0x9a958b, 0.6), g, S); scree(f, w, d, sd, 9 - g * 2, 0x96918a); } else { weeds(f, w, d, sd, 0.7, g, S); scree(f, w, d, sd + 3, [7, 5, 3, 1][g], 0x928d84); } return true;
    }
    if (kind === 'wood') {
      if (s === FALLEN || (s === HEAP && g < 2)) Relics.lay(S, f, w, d, sd, kind); if (s === WORN) { age(f, w, d, h, sd, g + 1.4); if (g > 1) grove(f, w * 1.2, d * 1.2, sd, g - 1, 0); } else if (s === FALLEN) { fallen(f, w, d, sd, base, g, S); grove(f, w * 0.7, d * 0.6, sd, 1 + (g >> 1), 1 + (g >> 1)); } else if (s === HEAP) { heap(f, w, d, sd, mul(base, 0.85), Math.min(3, g + 1), S); grove(f, w, d, sd, 2 + (g >> 1), 2); } else { weeds(f, w, d, sd, 0.7, Math.min(3, g + 1), S); grove(f, w, d, sd, 3 + (g >> 1), 1 + g); } return true;
    }
    if (kind === 'rock') {
      if (s === FALLEN || (s === HEAP && g < 1)) Relics.lay(S, f, w, d, sd, kind); if (s === WORN) { age(f, w, d, h, sd, g * 0.5); scree(f, w * 1.1, d * 1.2, sd, g * 3, base); } else if (s === FALLEN) { fallen(f, w, d, sd, base, 0, S); scree(f, w, d, sd, 8 + g * 5, 0x9c978d); } else if (s === HEAP) { heap(f, w, d, sd, 0x9a958b, 0, S); scree(f, w, d, sd, 20 - g * 4, 0x9a958b); tips(f, w, d, sd, 3 - g, 3, base); } else scree(f, w, d, sd + 3, [14, 9, 5, 2][g], 0x928d84); return true;
    }
    const up = kind === 'snow' ? 1.15 : 1; // sand, dune, snow
    if (s === WORN) { dust(f, w, d, h, sd, kind, g); drift(f, w, d, sd, kind, (2 + g * 2) * up, 0, 6 + g * 1.5); }
    else if (s === FALLEN) { fallen(f, w, d, sd, base, 0, S, true); if (g < 2) Relics.lay(S, f, w, d, sd, kind); dust(f, w, d, S.big ? 30 : 16, sd, kind, g * 0.5); drift(f, w, d, sd, kind, (6 + g * 1.2) * up, 0.25 + g * 0.22, 10); }
    else if (s === HEAP) { if (g < 2) shell(f, w, d, sd, base, 2.4 + g * 0.8, S, 'dry'); if (!g) Relics.lay(S, f, w, d, sd, kind); tips(f, w, d, sd, 4 - g, 8.5 - g * 1.6, base); drift(f, w, d, sd, kind, (9 - g * 1.2) * up, 1, 11); }
    else { drift(f, w, d, sd, kind, [4.6, 3.2, 2, 1.1][g] * up, 1, 12 - g); if (g < 2) tips(f, w, d, sd, 2 - g, 4.5 - g * 1.5, base); if (kind === 'dune') tufts(f, w, d, sd, 1 + g); }
    return true;
  }
  // Given up half built: BARE and SPARS (`how` = how far it had come). The country takes it as it takes a house: sand and snow drift over it, scree, trees
  function reclaim(f, w, d, sd, g, kind, down) {
    if (GRAINS[kind]) { const up = kind === 'snow' ? 1.15 : 1; drift(f, w, d, sd, kind, (down ? 3.6 + g * 1.1 : g * 1.7) * up, down ? 0.55 + g * 0.15 : 0.2 + g * 0.2, 6 + g * 1.5); return; }
    if (kind === 'rock') { scree(f, w, d, sd, g * 4 + (down ? 6 : 0), 0x9c978d); return; } if (kind === 'hill') scree(f, w, d, sd, g + (down ? 3 : 0), 0x96918a); if (kind === 'shore') { drifts(f, w, d, sd, g + (down ? 1 : 0)); shingle(f, w, d, sd, g); return; } if (kind === 'wood') { grove(f, w, d, sd, g + (down ? 1 : 0), down ? 1 + (g >> 1) : g - 1); return; }
    tufts(f, w, d, sd, g + (down ? 2 : 0)); if (down || g > 2) Flora.put(g > 1 && down ? wildling('birch', f.x, f.y) + (g - 2) : 'bush', sd + 3, f.x + (h2(sd, 1, 63) - 0.5) * w * 0.6, f.y + (h2(sd, 2, 63) - 0.4) * d * 0.6);
  }
  function bare(f, w, d, h, sd, how, g, base, kind, S) { rotten(g, sd, () => (how < 4 ? site(f, w, d, sd, how, S) : beams(f, w, d, sd, how - 4, base, S, kind)), kind); if (!S.open) { if (g > 0 && how > 3 && GRAINS[kind]) dust(f, w, d, S.big ? 44 : 18, sd, kind, kind === 'snow' ? (g - 2) * 0.5 : -1.2 + g * 0.3); if (how) Relics.stock(S, f, w, d, sd, g, kind); } if (g) reclaim(f, w, d, sd, g, kind, false); }
  function spars(f, w, d, h, sd, how, g, base, kind, S) { // the frame has fallen in: beams lying across each other on the footing, a post or two still up
    if (S.make === 'ground') { works(f, w, d, sd, (how < 4 ? how * 0.08 : how * 0.2 - 0.5) * (0.7 - g * 0.2), S, 'left', 3); reclaim(f, w, d, sd, g, kind, false); return; } outline(S); const solid = S.make !== 'frame' && !S.open, r = (q, k) => h2(sd, q, k), tn = Relics.tone(kind), C = [0x6e5a42, 0x54432f, 0x92805f].map((c) => tn(c));
    rotten(3, sd, () => (solid && g < 3 ? raise(f, w, d, sd, g < 1 && how > 5 ? 1 : 0, base, S, kind) : site(f, w, d, sd, Math.max(1, 3 - g), S)), kind); if (!S.open && g < 3) Relics.stock(S, f, w, d, sd, g + 1, kind);
    for (let q = 0; q < 3 - g; q++) { const u = (r(q, 64) < 0.5 ? -1 : 1) * w * 0.46, v = (r(q, 65) - 0.5) * d * 0.9; line(pt(f, u, v, 0), pt(f, u + (r(q, 66) - 0.5) * 4, v, h * (0.45 + r(q, 67) * 0.5)), C[q % 3]); }
    if (solid && S.big && g < 2) { const x = (r(5, 73) < 0.5 ? -1 : 1) * w * 0.2; line(pt(f, x - 8, d / 2 + 3, 1), pt(f, x + 9, d / 2 - 1, 2), C[2], 2); line(pt(f, x + 9, d / 2 - 1, 2), pt(f, x + 12, d / 2 + 5, 1), C[0], 2); } // the hoist lies before it
    for (let q = 0; q < (solid ? 3 : 6) + how - g * 2; q++) { const a = (r(q, 68) - 0.5) * (q % 3 ? 1.1 : 2.6), l = w * (0.22 + r(q, 69) * 0.24), u = (r(q, 70) - 0.5) * w * 0.55, v = (r(q, 71) - 0.4) * d * 0.7, z = 1 + (q % 5) * (1.3 - g * 0.3), c = Math.cos(a) * l, e = Math.sin(a) * l; line(pt(f, u - c, v - e, z), pt(f, u + c, v + e, z + (r(q, 72) < 0.35 ? 4.5 - g : 0.4)), C[(q + how) % 3], 1.5); }
    reclaim(f, w, d, sd, g, kind, true);
  }
  const poles = (f, w, d, h, sd, g, kind) => { rotten(g, sd, () => scaffold(f, w, d, h, 0), kind); if (g > 1 && kind !== 'plain') reclaim(f, w, d, sd, g - 1, kind, false); }; // the scaffold nobody took down
  function over2(f, it, g, kind) { // a garden nobody tends: the wind lays sand or snow over it patch by patch
    if (!GRAINS[kind]) return false; const c = GRAINS[kind], x = it.w / 2, y = it.d / 2; for (let v = Math.floor(it.y - it.w); v <= it.y + it.w; v++) for (let u = Math.floor(it.x - it.w); u <= it.x + it.w; u++) { const X = u - f.x, Y = v - f.y, a = X * f.c + Y * f.s, b = -X * f.s + Y * f.c; if (Math.abs(a) > x || Math.abs(b) > y) continue; const n = soft(u, v, 7, it.sd) * 0.8 + h2(u, v, it.sd) * 0.2; if (g < 3 && n > 0.35 + g * 0.22) flat(u, v, h2(u >> 1, v >> 1, it.sd) < 0.4 ? 0x9a8458 : 0x8b7a4c); else if (n < 0.9 - g * 0.12) flat(u, v, c[n < 0.3 ? 0 : 1]); }
    for (let q = 0; q < 6 - g * 2; q++) { const a = (h2(it.sd, q, 90) - 0.5) * it.w; line(pt(f, a, q & 1 ? y : -y, 0), pt(f, a + 0.6, q & 1 ? y : -y, 2.2), 0x8a7050); } return true;
  }
  const isLive = () => live;
  const busy = (s) => s >= SITE && s <= DOWN; // is a house at this stage being built, done up or taken down?
  // The country a ruin lies in: the land under it, and on plain ground what is all around the town (its style)
  const country = (x, y, style) => { const k = fate(x, y); return k !== 'plain' ? k : { forest: 'wood', coast: 'shore', mountain: 'hill' }[style] || k; };
  return { GRAINS, ROT_TO, get winds() { return winds; }, /* changes whenever a place goes on to another moment */ goneOf, fate, country, taken, garden: over2, live: isLive, busy, stage, farm, street, tile, wild, cover, when, yearOf, wind, show, known, rest, roofed, as, moment, ahead, noted, noteNow, noteFor, homesOf, levelOf, sizeOf, settled, now, look: look2, age, site, beams, scaffold, ruin, fallen, heap, weeds, torn, patch, bare, spars, poles, step: () => STEP, shownAge, noteOf, NONE, WHOLE, BURNT, WORN, FALLEN, HEAP, WEEDS, SITE, FRAME, SCAFFOLD, DOWN, BARE, SPARS, POLES };
})();
