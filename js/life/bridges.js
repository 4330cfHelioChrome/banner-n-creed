// ---------- Bridges: every bridge of the roads and streets (render-only) ----------
// The painted pictures of ground and towns leave the water open; the bridges are drawn over them (LOD 4-5) from pictures of their own. So their work
// can be watched step by step (morph.js changes painted pictures in patches), and bridges that touch are one: their decks are joined into one shape
// with rounded corners, one railing round it and one make. A bridge that is no longer needed is taken apart again, one that gets another make (a town
// paves its streets, a wood turns to desert) is changed plank by plank from both banks. Nothing here is kept in `state`.
const Bridges = (() => {
  const A = TOWN_ART, STEPS = 90, FALL_MS = 9000, CHANGE_MS = 11000, JOIN = 9; // JOIN: how far (art pixels) the corner between two decks is rounded
  // What a bridge is made of, plain to grand: where bridges meet the grandest of them sets the make for all.
  // [deck, dark edge, railing, height of the side one sees from the south, way between two posts (0 = none)]
  const MAKES = {
    plank: [0x8d6a44, 0x4a3524, 0x7a5a38, 3, 0], // field tracks: bare planks
    log: [0x7d5c39, 0x3f2c1c, 0x6d4e2f, 3, 0], // woods: round logs, a bit uneven, with moss
    rope: [0x9a7a50, 0x4a3524, 0xd0b888, 1, 0], // mountain tracks: thin slats on ropes, the water shows between them
    snow: [0x7f6146, 0x3f2f24, 0x8f7052, 3, 12], // snow lies along the railing
    timber: [0x99754a, 0x4a3524, 0xb48f5d, 4, 11], // country roads: planks and a railing
    sand: [0xcfae78, 0x8a6a42, 0xe6cd9c, 5, 0], // desert: sandstone
    stone: [0x9c958a, 0x5b564e, 0xbdb6a8, 5, 0], // paved streets and mountain roads: arches of stone
    grand: [0xb5ad9d, 0x625c52, 0xd8d0be, 6, 17], // the main streets of a capital: pale stone with pillars
  };
  const RANK = Object.keys(MAKES), STONE = new Set(['sand', 'stone', 'grand']);
  let lands = new Map(), landsOf = '';
  function landAt(pts) { // what country a bridge lies in
    const now = world.seed + '|' + (world.eco ? world.eco.types : 0); if (landsOf !== now) { landsOf = now; lands = new Map(); }
    const N = world.size, q = pts[pts.length >> 1], X = q[0] | 0, Y = q[1] | 0, key = Y * N + X; let v = lands.get(key); if (v) return v;
    const n = new Array(8).fill(0); for (let y = Math.max(0, Y - 3); y <= Math.min(N - 1, Y + 3); y++) for (let x = Math.max(0, X - 3); x <= Math.min(N - 1, X + 3); x++) n[world.tiles[y][x]]++;
    v = n[T.SNOW] > 12 ? 'snow' : n[T.DESERT] > 16 ? 'desert' : n[T.MOUNTAIN] + n[T.SNOW] > 9 ? 'mountain' : n[T.FOREST] > 20 ? 'forest' : 'plain'; lands.set(key, v); return v;
  }
  const roadMake = (r, d) => { const l = landAt(d.pts); return r.rural ? (l === 'mountain' ? 'rope' : l === 'snow' ? 'snow' : l === 'forest' || l === 'desert' ? 'log' : 'plank') : l === 'mountain' ? 'stone' : l === 'desert' ? 'sand' : l === 'snow' ? 'snow' : l === 'forest' ? 'log' : 'timber'; };
  function streetMake(p, s) {
    const env = p.env, g = p.c.village ? 0 : TownPlan.grade(p, s.k, s.main); if (env === 'desert') return s.main || g ? 'sand' : 'log';
    return s.main && g === 3 && p.c.capital ? 'grand' : g >= 2 ? 'stone' : env === 'snow' ? 'snow' : env === 'forest' ? 'log' : env === 'mountain' && s.main ? 'stone' : s.main ? 'timber' : 'plank';
  }
  const tone = (make) => { const m = MAKES[make]; return [m[1], m[0]]; }; // [edge, deck] for the distant views

  // ---- which bridges are there, and how far they are ----
  const recs = new Map(); let last = -1e9, of = null, known = '';
  function gather(plans) { // [{ pts, w, v, make }] of all that stand or are being built in view
    const X = canvas.width / 2 / cam.scale + 3, Y = canvas.height / 2 / cam.scale + 3, near = (q) => Math.abs(q[0] - cam.x) < X && Math.abs(q[1] - cam.y) < Y, out = [];
    eachRoadDeck((r, d) => { if (!near(d.pts[0])) return; const v = deckDone(d, !r.old, r.old), o = { pts: d.pts, w: r.rural ? 8.5 : 11, v, make: roadMake(r, d), side: d.side }; out.push(o); d.book.w = o.w; d.book.make = o.make; });
    for (const p of plans) for (const d of streetDecks(p)) {
      if (!near(d.pts[0])) continue; const s = d.s, v = streetSeen(p, d); if (v < DECK_KEEP) continue;
      out.push({ pts: d.pts, w: s.w, v: streetPart(p, d, streetDone(p, d, v)), make: streetMake(p, s), street: true, side: d.side, book: d.book });
    }
    for (const e of deckBook.values()) if (e.w && e.v >= 1 && e.y < state.year && playNow() - e.seen < DECK_STAY && near(e.pts[0]) && !decksOver(e.pts, out)) out.push({ pts: e.pts, w: e.w, v: 1, make: e.make }); // (built not long ago, and its road is given up already)
    return [out, near];
  }
  const middle = (r) => r.pts[r.pts.length >> 1];
  // Does it end over the water, with no other bridge there to go on? (its street goes on when the town has grown: till then there is no use for it)
  const stub = (r) => [r.pts[0], r.pts[r.pts.length - 1]].some(e => TownGround.river(e[0] * A, e[1] * A, -1) && !r.by.some(o => o.pts.some(q => (q[0] - e[0]) ** 2 + (q[1] - e[1]) ** 2 < ((r.w + o.w) / 2 / A) ** 2)));
  const inner = (r) => r.pts.every(q => Math.abs(q[0] - cam.x) < canvas.width / 2 / cam.scale + 1.5 && Math.abs(q[1] - cam.y) < canvas.height / 2 / cam.scale + 1.5); // (of one farther out the neighbours may not be known)
  function meet(a, b) { const m = ((a.w + b.w) / 2 + JOIN) / A; for (const p of a.pts) for (const q of b.pts) if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < m * m) return true; return false; }
  function step(plans, now) {
    const [list, near] = gather(plans), fresh = of !== state || now - last > 2500 || now < last, on = new Set(); if (fresh) { recs.clear(); known = ''; } of = state; last = now;
    for (const d of list) {
      const id = deckId(d.pts); if (on.has(id)) continue; on.add(id); const r = recs.get(id);
      if (!r) { const under = decksOver(d.pts, [...recs.values()].filter(o => !o.fall)); recs.set(id, { id, ...d, own: d.make, make: under ? under[0].make : null, was: null, t0: 0, fall: 0, by: [], pic: null }); } // (the same bridge as a street now: it keeps its look until it is rebuilt)
      else { r.own = d.make; r.v = d.v; r.w = d.w; r.fall = 0; }
    }
    for (const [id, r] of recs) if (!on.has(id)) { // no longer needed: taken apart from the middle to the banks, unless another one lies there now
      if (!r.fall) { r.fall = now; r.from = decksOver(r.pts, [...on].map(o => recs.get(o))) ? 0 : r.v; }
      r.v = r.from - (now - r.fall) / FALL_MS; if (r.v <= 0 || !near(r.pts[0])) recs.delete(id);
    }
    const key = [...recs.keys()].join(); if (key !== known) { known = key; const all = [...recs.values()]; for (const r of all) r.by = []; for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) if (Math.abs(all[i].pts[0][0] - all[j].pts[0][0]) < 4 && Math.abs(all[i].pts[0][1] - all[j].pts[0][1]) < 4 && meet(all[i], all[j])) { all[i].by.push(all[j]); all[j].by.push(all[i]); } for (const r of all) { const end = r.street && !r.fall && inner(r) && stub(r); if (end === r.end) continue; if (!end && r.end) { r.s0 = now; r.s1 = r.stub ? 0 : clamp(1 - (now - r.e0) / FALL_MS); } else if (end && r.end === undefined) r.stub = true; r.end = end; r.e0 = now; if (!end) r.stub = false; } } // (one that has stood is taken apart, it does not vanish)
    for (const r of recs.values()) if (r.end && !r.stub) { r.v = Math.min(r.v, 1 - (now - r.e0) / FALL_MS); if (r.v <= 0) r.stub = true; } else if (r.s0 !== undefined && !r.end) { const u = r.s1 + (now - r.s0) / DECK_MS; if (u < 1) r.v = Math.min(r.v, u); else r.s0 = undefined; }
    for (const r of recs.values()) { if (r.v >= 1) r.side = undefined; if (r.book) { r.book.shown = r.stub ? 0 : r.v; r.book.at = now; } } // (what the picture shows of it: before that nobody crosses, see deckOpen)
    const seen = new Set(); for (const r of recs.values()) { // bridges that touch are of one make
      if (seen.has(r)) continue; const l = [r]; seen.add(r); for (let k = 0; k < l.length; k++) for (const o of l[k].by) if (!seen.has(o)) { seen.add(o); l.push(o); }
      let top = 0; for (const o of l) if (o.v >= 1 || l.length === 1) top = Math.max(top, RANK.indexOf(o.own));
      for (const o of l) { const make = RANK[Math.max(top, RANK.indexOf(o.own))]; if (!o.make) o.make = make; else if (o.make !== make && !o.was) { o.was = o.make; o.make = make; o.t0 = now; } if (o.was && now - o.t0 > CHANGE_MS) o.was = null; }
    }
    return recs;
  }

  // ---- the pictures ----
  const { h2, pack } = Pix3D;
  function shape(r) { // its middle line in art pixels, with the way along it. An end in the water (streets that meet over the river) is round, one on the bank is cut straight
    const p = r.pts.map(q => [q[0] * A, q[1] * A]), at = [0]; for (let k = 1; k < p.length; k++) at.push(at[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
    const n = p.length - 1; return { p, at, n, len: at[n], hw: r.w / 2, open: [TownGround.river(p[0][0], p[0][1], -1), TownGround.river(p[n][0], p[n][1], -1)] };
  }
  const F = { d: 0, l: 0, s: 0 };
  function dist(q, X, Y) { // how far a place lies outside the deck (negative: on it), into F also the way along it and to its side
    let best = 1e9; F.d = 1e9;
    for (let k = 0; k < q.n; k++) {
      const ax = q.p[k][0], ay = q.p[k][1], dx = q.p[k + 1][0] - ax, dy = q.p[k + 1][1] - ay, g = q.at[k + 1] - q.at[k] || 1e-6, t = ((X - ax) * dx + (Y - ay) * dy) / (g * g), u = t < 0 ? 0 : t > 1 ? 1 : t, d = Math.hypot(X - ax - dx * u, Y - ay - dy * u);
      if (d < best - 0.01) { best = d; const over = (k === 0 && t < 0 && !q.open[0]) || (k === q.n - 1 && t > 1 && !q.open[1]); F.d = over && Math.abs(t - u) * g > 0.6 ? 1e9 : d - q.hw; F.l = q.at[k] + g * u; F.s = ((X - ax) * dy - (Y - ay) * dx) / g; }
    }
    return F.d;
  }
  function top(make, X, Y, l, s, d) { // colour of the deck
    const [deck, edge, rail] = MAKES[make], e = Math.floor(l), r = h2(X, Y, 61);
    if (make === 'log') { const j = Math.floor(l / 4), f = ((l % 4) + 4) % 4; if (d > (h2(j, 7, 71) - 0.5) * 2.4 + 0.6) return 0; return h2(X >> 1, Y >> 1, 72) < 0.05 ? pack(0x6d7f42) : pack(f < 1 ? edge : deck, f < 1 ? 1.15 : f < 2 ? 1.18 : 0.9 + h2(j, 3, 73) * 0.14); }
    if (make === 'rope') { if (d > -1) return pack(rail, e % 4 < 2 ? 1 : 0.8); return e % 4 === 3 ? 0 : pack(deck, 0.88 + h2(e >> 2, 5, 74) * 0.24); }
    if (d > 0) return pack(edge);
    if (make === 'plank') return pack(deck, e % 3 === 0 ? 0.75 : 0.95 + h2((e / 3) | 0, 2, 75) * 0.1);
    if (make === 'timber') return d > -1.6 ? pack(rail, 1) : d > -2.6 ? pack(deck, 0.68) : pack(deck, e % 4 === 0 ? 0.76 : 0.94 + h2((e / 4) | 0, 2, 75) * 0.12);
    if (make === 'snow') return d > -0.8 - h2(X >> 2, Y >> 2, 76) * 1.8 ? pack(0xeef4f8, r < 0.2 ? 0.92 : 1) : r < 0.05 ? pack(0xdfe9f1) : pack(deck, e % 4 === 0 ? 0.76 : 0.95 + h2((e / 4) | 0, 2, 75) * 0.1);
    if (d > -2.2) return pack(rail, e % 6 === 0 ? 0.86 : s > 0 ? 1 : 1.05); if (d > -3.2) return pack(deck, 0.74); // a parapet and its shadow
    if (make === 'grand' && Math.abs(s) < 1.4) return pack(rail, 0.96); const row = Math.floor(Y / 3), g = h2(Math.floor((X + (row & 1) * 2) / 5), row, 63); return pack(deck, Y % 3 === 0 || (X + (row & 1) * 2) % 5 === 0 ? 0.84 : 0.93 + g * 0.14);
  }
  function side(make, l, len, k, H) { // colour of the side one sees from the south, k pixels below the deck
    const [deck, edge] = MAKES[make]; if (!STONE.has(make)) return ((Math.floor(l) % 12) + 12) % 12 < 2 ? pack(edge, 1.25) : k === 1 ? pack(deck, 0.6) : 0x70201408;
    const a = 15, m = Math.abs(((((l - len / 2) % a) + a + a / 2) % a) - a / 2); return k > 1 && m < 5.4 - (k === 2 ? 2 : 0) ? 0xd0301c0c : pack(deck, (Math.floor(l) % 5 === 0 || k === 3 ? 0.62 : 0.76)); // arches
  }
  function paint(r, q) {
    const v = q / STEPS, me = shape(r), hw = me.hw, len = me.len, [boards, piles, beams, planks] = deckWork(v), one = r.side !== undefined, there = (l, u) => u > 0 && (one ? (r.side ? len - l : l) <= u * (len + 1) : Math.min(l, len - l) <= u * (len / 2 + 1)), by = v < 1 ? r.by.filter(o => o.v >= 1 && !o.stub) : r.by.filter(o => o.v >= 1 && !o.fall && !o.stub), others = by.map(shape), H = MAKES[r.make][3];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of me.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const M = Math.ceil(hw) + 8; x0 = Math.floor(x0) - M; y0 = Math.floor(y0) - M; const W = Math.ceil(x1) + M - x0, HH = Math.ceil(y1) + M + 4 - y0, c = new Uint32Array(W * HH), L = new Float32Array(W * HH).fill(-1), tq = r.was ? clamp((playNow() - r.t0) / CHANGE_MS) : 1;
    const union = (X, Y) => { let d = dist(me, X, Y); const l = F.l, s = F.s, mine = d; let less = 1e9; for (const o of others) { const e = dist(o, X, Y); less = Math.min(less, e); if (e > 1e8) continue; if (d > 1e8) { d = e; continue; } const h = Math.max(JOIN - Math.abs(d - e), 0) / JOIN; d = Math.min(d, e) - h * h * JOIN * 0.25; } F.l = l; F.s = s; F.d = d; F.own = mine < 1e8 && mine <= less; return F; };
    for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) {
      const X = x + x0, Y = y + y0; if (dist(me, X + 0.5, Y + 0.5) > 1.4 + JOIN * 0.25) continue; /* (too far off, whatever the others do) */ const f = union(X + 0.5, Y + 0.5); if (!f.own || f.d > 1.4) continue; const { d, l, s } = f, e = Math.floor(l), i = y * W + x; let p = 0;
      if (there(l, planks)) { p = top(Math.min(l, len - l) <= tq * (len / 2 + 1) || !r.was ? r.make : r.was, X, Y, l, s, d); L[i] = l; }
      else if (Math.abs(s) < 2.3 && d < 0 && there(l, boards)) p = pack(0xa98452, e % 9 === 0 ? 0.7 : 0.95 + h2((e / 9) | 0, 1, 33) * 0.12); // a footway of a few boards
      else if (d < 0 && there(l, beams) && (Math.abs(d + 1.6) < 1 || e % 12 === 6)) p = pack(e % 12 === 6 ? 0x6b4b2c : 0xb08a55);
      else if (d < 0 && Math.abs(s) < 3.4 && there(l, boards)) p = 0x50201408;
      if (p) c[i] = p;
    }
    for (let x = 0; x < W; x++) for (let y = HH - 1; y > 0; y--) { const i = y * W + x; if (c[i]) continue; for (let k = 1; k <= H + 2 && y - k >= 0; k++) { const j = i - k * W; if (L[j] < 0) continue; const X = x + x0 + 0.5, Y = y + y0 + 0.5; if (TownGround.river(X, Y, -1) && union(X, Y).d > 0) c[i] = k <= H ? side(r.make, L[j], len, k, H) : 0x40201408; break; } } // its side and the shadow on the water
    const post = (l, up, col, wide) => { let k = 0; while (k < me.n - 1 && me.at[k + 1] < l) k++; const f = (l - me.at[k]) / (me.at[k + 1] - me.at[k] || 1), dx = me.p[k + 1][0] - me.p[k][0], dy = me.p[k + 1][1] - me.p[k][1], g = Math.hypot(dx, dy) || 1, px = me.p[k][0] + dx * f, py = me.p[k][1] + dy * f; for (const s of [-1, 1]) { const X = px + dy / g * s * hw, Y = py - dx / g * s * hw; if (union(X, Y).d < -1.5) continue; const qx = Math.round(X - x0 - wide / 2), qy = Math.round(Y - y0); for (let z = 0; z <= up; z++) for (let j = 0; j < wide; j++) { const i = (qy - z) * W + qx + j; if (qy - z >= 0 && qx + j >= 0 && qx + j < W && i < c.length) c[i] = pack(col, z === up ? 1.3 : j ? 0.72 : 1); } } };
    if (planks < 1) for (let l = 3; l < len; l += 12) if (there(l, piles)) post(l, there(l, planks) ? 2 : 7, STONE.has(r.make) && planks > 0 ? MAKES[r.make][0] : 0x7a5a38, 2);
    if (planks > 0) { const gap = MAKES[r.make][4], n = gap ? Math.max(1, Math.round((len - 4) / gap)) : 0; for (let k = 0; k <= n && n; k++) { const l = 2 + (len - 4) * k / n; if (there(l, planks)) post(l, r.make === 'grand' ? 4 : 3, r.make === 'grand' ? 0xcfc6b2 : r.make === 'snow' ? 0xb9c4cc : 0x8a6a42, r.make === 'grand' ? 3 : 2); } if (r.make === 'rope') for (const l of [1, len - 1]) post(l, 5, 0x6b4b2c, 2); }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = HH; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(c.buffer), W, HH), 0, 0); Heal.pixels(cv, c); return { cv, x: x0 / A, y: y0 / A };
  }
  function far(now) { // LOD 2-3: as lines, on every one of them the same work as close up
    const s = cam.scale, W = canvas.width, H = canvas.height, wide = Math.min(8, Math.max(1.5, s * 0.17)), hex = (v) => '#' + v.toString(16).padStart(6, '0'), plans = TownPlan.all().filter(c => Math.abs(c.x - cam.x) < 18 + W / 2 / s && Math.abs(c.y - cam.y) < 18 + H / 2 / s && (s >= 5 || !c.village)).map(TownPlan.peek).filter(Boolean); ctx.save(); ctx.lineCap = 'butt';
    for (const r of step(plans, now).values()) {
      if (r.stub) continue; const { pts } = r, n = pts.length - 1, w = Math.max(1, wide * r.w / 11), [edge, deck] = tone(r.was && now - r.t0 < CHANGE_MS / 2 ? r.was : r.make).map(hex);
      const part = (q, col, wd) => { if (q <= 0) return; ctx.strokeStyle = col; ctx.lineWidth = wd; const N = Math.min(8, n); const one = r.side !== undefined; for (const e of q >= 1 ? [0] : one ? [r.side] : [0, 1]) { ctx.beginPath(); for (let k = 0; k <= N; k++) { const u = k / N * (q >= 1 ? n : q * n / (one ? 1 : 2)), f = e ? n - u : u, a = Math.min(n - 1, f | 0), t = f - a; ctx.lineTo((pts[a][0] + (pts[a + 1][0] - pts[a][0]) * t - cam.x) * s + W / 2, (pts[a][1] + (pts[a + 1][1] - pts[a][1]) * t - cam.y) * s + H / 2); } ctx.stroke(); } };
      const [boards, piles, beams, planks] = deckWork(clamp(r.v)); if (planks < 1) { ctx.setLineDash([Math.max(1, s / 24), s / 6]); part(piles, '#4a3524', w + 1.5); ctx.setLineDash([]); part(beams, edge, w * 0.8); part(boards, '#a48a5e', Math.max(1, w * 0.36)); } if (s >= 6) part(planks, edge, w + Math.max(1, s * 0.045)); part(planks, deck, w);
    }
    ctx.restore();
  }
  function draw(now, plans, { worker, stand }) { // LOD 4-5, before the people
    const s = cam.scale, Q = s / A, CX = canvas.width / 2 - cam.x * s, CY = canvas.height / 2 - cam.y * s, t0 = performance.now(), list = [...step(plans.concat(TownPlan.all().filter(c => c.gone !== undefined && Math.abs(c.x - cam.x) < 18 + canvas.width / 2 / s && Math.abs(c.y - cam.y) < 18 + canvas.height / 2 / s).map(TownPlan.peek).filter(Boolean)), now).values()] /* (those of given-up places stand for a while) */.sort((a, b) => (a.v < 1) - (b.v < 1));
    ctx.imageSmoothingEnabled = Q < 0.9;
    for (const r of list) {
      if (r.stub) continue; const q = Math.floor(clamp(r.v) * STEPS), key = q + r.make + (r.was ? r.was + Math.floor((now - r.t0) / CHANGE_MS * 40) : '') + '|' + r.w + r.by.map(o => (o.v >= 1 && !o.fall && !o.stub ? o.id : '')).join();
      if ((!r.pic || r.key !== key) && (performance.now() - t0 < 3 || !r.pic && performance.now() - t0 < 30)) { r.pic = paint(r, q); r.key = key; }
      if (r.pic) ctx.drawImage(r.pic.cv, Math.round(CX + r.pic.x * s), Math.round(CY + r.pic.y * s), Math.ceil(r.pic.cv.width * Q), Math.ceil(r.pic.cv.height * Q));
      if ((r.v >= 1 && !r.was) || r.v <= 0) continue; const w = deckWork(r.v), u = r.was ? (now - r.t0) / CHANGE_MS : w[3] > 0 ? w[3] : w[2] > 0 ? w[2] : w[1], n = r.pts.length - 1, mid = middle(r); heard(w[2] > 0 && w[2] < 1 ? 'saw' : 'build', mid[0], mid[1]); // the carpenters work toward the other bank; when it is rebuilt or taken apart, from both banks
      const one = r.side !== undefined; for (const e of one ? [r.side] : [0, 1]) for (const k of one ? [0, 1, 2] : [0, 1]) { const f = clamp(one ? u - 0.05 - k * 0.12 : u * 0.5 - 0.04 - k * 0.1, 0, one ? 0.95 : 0.48) * n, at = e ? n - f : f, a = r.pts[Math.min(n, at | 0)], b = r.pts[Math.min(n, (at | 0) + 1)], t = at - (at | 0); stand(worker(Math.floor(now / 290 + k + e * 0.5) & 1), a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 0.02, 1, e === 1); }
    }
    ctx.imageSmoothingEnabled = false;
  }
  return { draw, far, roadMake, streetMake, tone, MAKES, RANK, recs };
})();
