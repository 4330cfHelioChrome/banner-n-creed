// ---------- TownMini: the towns of the town view, small (LOD 2-4) ----------
// The nearer the zoom comes, the more of the same town must appear, not another one. So the distant views show the very plan and
// models of LOD 5: a whole town (streets, houses, walls, port) is painted once with Pix3D at full size and shrunk to 32 pixels a
// tile. Pictures: `g` ground (streets, squares, moat, shadows), `o` what stands on it, and `m` both in one at 16 for LOD 2-3, so all levels
// show one and the same town.
// One town at a time is painted, with pauses, so a slow machine keeps running; until then a town shows as plain blocks of its
// roof colour. A picture is made again when its town has changed. Also here: small pictures of trees and farmsteads. Render-only.
const TownMini = (() => {
  const A = TOWN_ART, { h2, mul, pack, target, outline } = Pix3D, pics = new Map(); let forState = null;
  let O = new Uint32Array(0), Z = new Float32Array(0);
  function room(n) { if (O.length < n) { O = new Uint32Array(n); Z = new Float32Array(n); } const o = O.subarray(0, n), z = Z.subarray(0, n); o.fill(0); z.fill(-1e9); return [o, z]; }
  const toCanvas = (w, h, c, cpu) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d', cpu ? { willReadFrequently: true } : undefined).putImageData(new ImageData(new Uint8ClampedArray(c.buffer, c.byteOffset, w * h * 4), w, h), 0, 0); return cpu ? cv : Heal.pixels(cv, c); };
  function shrink(src, w, h, f, lift = 1, out = new Uint32Array(Math.ceil(w / f) * Math.ceil(h / f)), y0 = 0, y1 = Math.ceil(h / f)) { // f x f pixels become one: their mean colour, empty when most of them are
    const W = Math.ceil(w / f), H = Math.ceil(h / f), need = f * f * 0.42;
    for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
      let n = 0, r = 0, g = 0, b = 0; for (let j = 0; j < f; j++) { const Y = y * f + j; if (Y >= h) break; for (let i = 0; i < f; i++) { const X = x * f + i; if (X >= w) break; const v = src[Y * w + X]; if (v) { n++; r += v & 255; g += (v >>> 8) & 255; b += (v >>> 16) & 255; } } }
      if (n >= need) { n /= lift; out[y * W + x] = (0xff000000 | (Math.min(255, b / n) << 16) | (Math.min(255, g / n) << 8) | Math.min(255, r / n)) >>> 0; }
    }
    return { W, H, out };
  }
  // A house that is being built must not look finished from afar. Beams are thin and close together: shrunk like all the rest their dark outlines run into one brown
  // roof. So such a pixel is made anew from the picture before the outlines (`src`): new pale timber where a beam runs, the bare floor between, or nothing at all
  function thin(src, w, h, X, Y, f) {
    let n = 0, r = 0, g = 0, b = 0, t = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { if (X + i >= w || Y + j >= h) continue; const v = src[(Y + j) * w + X + i]; if (!v) continue; const R0 = v & 255, G0 = (v >>> 8) & 255, B0 = (v >>> 16) & 255, wood = R0 > 124 && R0 - B0 > 76; if (wood && !t) { n = r = g = b = 0; t = 1; } else if (t && !wood) continue; n++; r += R0; g += G0; b += B0; }
    if (!n || (!t && n * 2 < f * f)) return 0; const k = t ? 0.32 : 0; return (0xff000000 | (b / n * (1 - k) + 150 * k) << 16 | (g / n * (1 - k) + 204 * k) << 8 | (r / n * (1 - k) + 240 * k)) >>> 0;
  }
  const signature = (c) => Homes.now(() => sign(c)); // what a picture painted now would have
  function sign(c) {
    let h = (c.village ? c.village.id * 64 : 0) + Homes.sizeOf(c) + TownPlan.level(c) * 1000 + (TownPlan.suburb(c)?.h || 0) | 0; const add = (v) => { h = Math.imul(h ^ v, 16777619) + 13 | 0; }, n = state.nations[state.owner[c.y * world.size + c.x]];
    add(n ? n.id * 997 + (parseInt(n.color.slice(1), 16) || 0) * 7 : 0); add(c.dock ? c.dock.x * 256 + c.dock.y : c.lakeDock ? 1 : 0); const H = Homes.homesOf(c); if (H && H.size) { const y = Homes.when(c.x, c.y, Homes.yearOf(c)), s = Homes.step() * 2; for (const [t, m] of H) add(t + m[1] * 7 + (m[1] === HOME_BURNT ? 0 : Math.floor((m[1] === HOME_UP ? Math.min(168, Homes.shownAge(c, m[0], y)) : y - m[0]) / s) * 31)); } if (Homes.goneOf(c) !== undefined) add(Math.floor((Homes.yearOf(c) - c.gone) / 24));
    { const p = TownPlan.peek(c); if (p) { add(p.rev || 0); add(TownPlan.rising(c, p)); } } if (c.laneLaid) { let l = 0; for (const v of c.laneLaid) l += v > 0.5 ? 1 : 0; add(l); }
    if (c.castle) for (const s of c.castle.segs) { const g = TownCastle.left(c, s); add(g.i * 16 + (g.on ? 1 + (g.hp <= 0 ? 0 : Math.ceil(g.hp / g.max * 3)) : 6 + TownCastle.stage(c, s))); } return h;
  }
  const fires = (c) => { let n = 0; if (c.homes) for (const m of c.homes.values()) if (m[1] === HOME_BURNT) n++; return n; }; // how many of its tiles lie burnt
  let BO = new Uint32Array(0), BZ = new Float32Array(0), BW = new Uint32Array(0); // (its own buffers: others paint while a town waits for the next frame)
  const R = 32;
  function* bake(c) { // a town piece by piece
    yield* TownPlan.need(c); if (c.castle) TownCastle.visit(c); const note = Homes.noteFor(c), fired = fires(c), clock = Homes.yearOf(c), sig = sign(c), p = TownPlan.peek(c), f = A / R, N = world.size, n = state.nations[state.owner[c.y * N + c.x]], na = { col: n ? TownGround.hexOf(n.color) : 0x888888 }, list = p.items.filter(i => TownPlan.shown(c, i));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const grow = (x, y, a, up = a) => { x0 = Math.min(x0, x - a); x1 = Math.max(x1, x + a); y0 = Math.min(y0, y - up); y1 = Math.max(y1, y + a); };
    for (let k = 0; k < Homes.sizeOf(c) && k < c.footprint.length; k++) { const t = c.footprint[k]; grow((t % N + 0.5) * A, (((t / N) | 0) + 0.5) * A, 42); }
    for (const i of list) grow(i.x, i.y, i.big * 0.7 + 4, Math.max(i.big * 0.7 + i.h + 26, TownPlan.tall(i))); if (c.castle) for (const q of TownCastle.geo(c).P) grow(q[0], q[1], 34, 100);
    if (p.harbor) { for (const q of p.harbor.piers) if (q.min <= TownHarbor.portSize(c)) { const more = TownHarbor.grown(c, q) < 1 ? 32 : 0; grow(q.x, q.y, 14, 34); grow(q.x + Math.cos(q.a) * q.l, q.y + Math.sin(q.a) * q.l, 14 + more, 34 + more); } if (p.harbor.mole && p.harbor.mole.min <= Homes.sizeOf(c)) for (const q of p.harbor.mole.parts) grow(q.x, q.y, TownHarbor.grown(c, q) < 1 ? 44 : 20); }
    x0 = Math.floor(x0 / 4) * 4; y0 = Math.floor(y0 / 4) * 4; const w = Math.ceil((x1 - x0) / 4) * 4, h = Math.ceil((y1 - y0) / 4) * 4, S = Math.max(w, h); if (BO.length < w * h) { BO = new Uint32Array(w * h); BZ = new Float32Array(w * h); BW = new Uint32Array(w * h); }
    const o = BO.subarray(0, w * h), z = BZ.subarray(0, w * h), bw = BW.subarray(0, w * h), aim = () => target(w, h, x0, y0, o, z, bw); bw.fill(0); o.fill(0); z.fill(-1e9); yield; aim(); let nr = 0; const raw = new Set(), open = new Map(); // which building is in the picture, and how far it is
    for (const it of list) { if ((++nr & 15) === 0) { yield; aim(); } const st = TownPlan.stage(c, it); if (it.t !== 'prop') open.set(it.x + '|' + it.y, st & 15); if (it.t !== 'prop' && ((st & 15) === Homes.SITE || (st & 15) === Homes.FRAME || ((st & 15) === Homes.BARE && st >> 7 < 2))) raw.add(Morph.owner(it.x, it.y) & 65535); Pix3D.own(Morph.owner(it.x, it.y, (st & 15) === Homes.BURNT, Homes.busy(st & 15))); TownPlan.drawItem(p, it, c, na, st); }
    yield; aim(); if (p.harbor) { TownHarbor.draw(p, x0, y0, S); yield; aim(); } if (c.castle) { TownCastle.draw(p, x0, y0, S, () => {}, na); TownCastle.note(c, open); yield; }
    let hi = null, bare = null; { const src = o.slice(); if (raw.size) bare = src; for (let y = 0; y < h; y += 128) { yield; outline(w, h, o, z, src, y, Math.min(h, y + 128)); } for (let y = 0; y < h; y += 256) { yield; hi = TownGround.heights(o, z, w, h, hi, y * w, Math.min(h, y + 256) * w); } }
    const W = Math.ceil(w / f), H = Math.ceil(h / f), out = new Uint32Array(W * H); for (let y = 0; y < H; y += 64) { yield; shrink(o, w, h, f, 1.1, out, y, Math.min(H, y + 64)); } yield;
    const g = new Uint32Array(W * H);
    // the ground: trodden earth, moat, streets, square
    const dry = (x, y) => !TownGround.river(x, y, 0) && TownGround.wetness(x, y) < 0.5, put = (x, y, col, b) => { if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] = pack(col, b); };
    const own = new Map(); for (let k = 0; k < Homes.sizeOf(c) && k < c.footprint.length; k++) { const t = c.footprint[k], hm = Homes.tile(t); own.set(t, hm ? hm.town : Homes.goneOf(c) === undefined ? 1 : 0); }
    const inTown = (i) => own.get(i) || 0; for (let y = 0; y < H; y++) { // the same trodden earth and the same grass in it as in the town view
      if ((y & 15) === 15) yield; for (let x = 0; x < W; x++) { const wx = x0 + (x + 0.5) * f, wy = y0 + (y + 0.5) * f, X = Math.floor(wx / A - 0.5), Y = Math.floor(wy / A - 0.5), t = Y * N + X; if (!(own.has(t) || own.has(t + 1) || own.has(t + N) || own.has(t + N + 1))) continue;
        const tw = TownGround.trodden(inTown, wx / A, wy / A), r = h2(x + x0, y + y0, 3); if (tw <= 0.5 || (tw < 0.72 && r > (tw - 0.5) * 4) || TownGround.grassy(wx / A, wy / A) || !dry(wx, wy)) continue; put(x, y, p.dirt, 0.92 + r * 0.1); } }
    const disc = (wx, wy, r, col, b) => { const q = r / f, X = (wx - x0) / f, Y = (wy - y0) / f; for (let y = Math.floor(Y - q); y <= Y + q; y++) for (let x = Math.floor(X - q); x <= X + q; x++) if ((x + 0.5 - X) ** 2 + (y + 0.5 - Y) ** 2 <= q * q + 0.1) put(x, y, col, b + h2(x, y, 5) * 0.08); };
    if (c.castle) for (const [r, col] of [[8, 0x7d6a48], [6, 0x286892]]) TownCastle.moat(p, (x, y) => { if (dry(x, y)) disc(x, y, r, col, 0.9); });
    yield; for (const [pass, main] of [[0, false], [0, true], [1, false], [1, true]]) /* (all edges first: where earth streets meet none lies across another) */ for (const s of p.streets) if ((s.e & 15) || (yield, true)) if (s.main === main) for (let k = 0, v = Homes.street(c, s.k, s.pts[4][0], s.pts[4][1], laneLaid(c, s.e * 3) > 0.05); k < 8 && v; k++) for (let j = 0; j < 4; j++) {
      const x = s.pts[k][0] + (s.pts[k + 1][0] - s.pts[k][0]) * j / 4, y = s.pts[k][1] + (s.pts[k + 1][1] - s.pts[k][1]) * j / 4; if (TownGround.wetness(x, y) > 0.5 || TownGround.river(x, y, 1)) continue; /* (bridges.js draws all bridges) */ if (v < 1 && (h2(s.e, k * 4 + j, 9) > v || (!pass && v < 0.7))) continue; const gr = TownPlan.grade(p, s.k, main); if (!pass && gr) continue; /* (stones have no dark edge) */ disc(x, y, s.w / 2 + (pass ? 0 : 2), TownPlan.surface(p, gr, main), pass ? 0.96 : 0.72); }
    for (const l of p.lanes) if (TownPlan.laneSeen(c, l) > 0.35) for (let k = 0; k < 8; k++) for (let j = 0; j < 4; j++) { const x = l.pts[k][0] + (l.pts[k + 1][0] - l.pts[k][0]) * j / 4, y = l.pts[k][1] + (l.pts[k + 1][1] - l.pts[k][1]) * j / 4; if (TownGround.wetness(x, y) < 0.5 && !TownGround.river(x, y, 0)) disc(x, y, l.gate ? 4.5 : 3.2, l.gate ? TownPlan.surface(p, TownPlan.grade(p, 8)) : 0x9a8156, 0.92); }
    const q = p.plaza; if (q && Homes.street(c, 0, q.x, q.y) > 0.5) for (let y = -q.ry; y <= q.ry; y += f) for (let x = -q.rx; x <= q.rx; x += f) if (Math.abs(x / q.rx) ** 3 + Math.abs(y / q.ry) ** 3 <= 1 && dry(q.x + x, q.y + y)) put(Math.floor((q.x + x - x0) / f), Math.floor((q.y + y - y0) / f), TownPlan.surface(p, TownPlan.grade(p)), 1.02);
    yield; const sx = 8 / f, sy = 2 / f | 0; for (let y = sy; y < H; y++) for (let x = sx; x < W; x++) { const i = y * W + x; if (out[i]) continue; let s = false; for (let k = 1; k <= sx && !s; k++) if (out[i - k] || out[i - sy * W - k]) s = true; if (!s || !dry(x0 + (x + 0.5) * f, y0 + (y + 0.5) * f)) continue; const v = g[i]; g[i] = v ? (0xff000000 | (((v >>> 16) & 255) * 0.68 << 16) | (((v >>> 8) & 255) * 0.68 << 8) | ((v & 255) * 0.68)) >>> 0 : 0x50101408; } // shadows fall to the east
    if (x0 < 0 || y0 < 0 || x1 > N * A || y1 > N * A) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = x0 + (x + 0.5) * f, Y = y0 + (y + 0.5) * f; if (X < 0 || Y < 0 || X > N * A || Y > N * A) g[y * W + x] = out[y * W + x] = 0; } // nothing hangs over the edge of the map: the town view has no ground there either
    const P = { x: x0 / A, y: y0 / A, w: w / A, h: h / A, R, sig, clock, wears: na.col, open, at: performance.now(), plan: p, note, fired };
    P.g = toCanvas(W, H, g); yield; const zz = P.z = new Uint8Array(W * H), who = new Uint32Array(W * H); P.W = W; P.H = H; P.f = f; P.x0 = x0; P.y0 = y0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (out[y * W + x]) { const a = y * f * w + x * f, b = a + w; zz[y * W + x] = Math.max(hi[a], hi[a + 1], hi[b] || 0, hi[b + 1] || 0, 1); who[y * W + x] = bw[a] || bw[b + 1] || bw[a + 1] || bw[b]; } yield; Morph.spread(out, who, W, H);
    if (bare) for (let y = 0; y < H; y++) { if ((y & 63) === 63) yield; for (let x = 0; x < W; x++) { const i = y * W + x; if (out[i] && raw.has(who[i] & 65535) && !(out[i] = thin(bare, w, h, x * f, y * f, f))) who[i] = zz[i] = 0; } } P.o = toCanvas(W, H, out);
    yield; const gg = g.slice(); for (let i = 0; i < gg.length; i++) if (out[i]) gg[i] = out[i]; else if (gg[i] >>> 24 < 255) gg[i] = 0; yield; const m = shrink(gg, W, H, 2, 1); yield; for (let y = 0; y < m.H; y++) for (let x = 0; x < m.W; x++) if (!m.out[y * m.W + x]) { const q = g[y * 2 * W + x * 2]; if (q && q >>> 24 < 255) m.out[y * m.W + x] = q; } const cm = P.m = toCanvas(m.W, m.H, m.out, true), c2 = cm.getContext('2d'), q2 = f * 2; let mills = false;
    for (const i of list) if (i.kind === 'windmill' && !TownPlan.burnt(c, i)) { mills = true; const s = TownLife.sails(i.k % 8); c2.drawImage(s.cv, (i.x - x0 - s.ax) / q2, (i.y + 6 - 25 - y0 - s.ay) / q2, s.w / q2, s.h / q2); }
    yield; // what it needs to turn into its next picture (morph.js)
    const mc = mills ? new Uint32Array(c2.getImageData(0, 0, m.W, m.H).data.buffer) : m.out, mw = new Uint32Array(m.W * m.H), mz = new Uint8Array(m.W * m.H); yield;
    for (let y = 0; y < m.H; y++) for (let x = 0; x < m.W; x++) { const a = y * 2 * W + x * 2, r = x * 2 + 1 < W ? 1 : 0, d = y * 2 + 1 < H ? W : 0, k = who[a] ? a : who[a + r + d] ? a + r + d : who[a + r] ? a + r : a + d; mw[y * m.W + x] = who[k]; mz[y * m.W + x] = zz[k]; }
    P.m = toCanvas(m.W, m.H, mc); yield;
    P.px = { g, o: { c: out, who, z: zz }, m: { c: mc, who: mw, z: mz }, mW: m.W, mH: m.H }; return P;
  }
  // The new picture of a town does not replace the old one: its houses change one by one. Returns a picture that holds both, on its way from the old to the new
  function* turnInto(was, P) {
    const f = P.f, x0 = Math.min(was.x0, P.x0), y0 = Math.min(was.y0, P.y0), W = Math.max(was.x0 + was.W * f, P.x0 + P.W * f) - x0 >> 1, H = Math.max(was.y0 + was.H * f, P.y0 + P.H * f) - y0 >> 1, W2 = Math.ceil(W / 2), H2 = Math.ceil(H / 2);
    const lay = (src, w, h, X, Y, To, W1, H1) => { const o = new To(W1 * H1), dx = (X - x0) / f / (W / W1 > 1.5 ? 2 : 1), dy = (Y - y0) / f / (W / W1 > 1.5 ? 2 : 1); for (let y = 0; y < h; y++) o.set(src.subarray(y * w, y * w + w), (y + dy) * W1 + dx); return o; };
    const full = (p) => ({ g: lay(p.px.g, p.W, p.H, p.x0, p.y0, Uint32Array, W, H), o: { c: lay(p.px.o.c, p.W, p.H, p.x0, p.y0, Uint32Array, W, H), who: lay(p.px.o.who, p.W, p.H, p.x0, p.y0, Uint32Array, W, H), z: lay(p.px.o.z, p.W, p.H, p.x0, p.y0, Uint8Array, W, H) } });
    const half = (p) => { const l = (a, To) => lay(a, p.px.mW, p.px.mH, p.x0, p.y0, To, W2, H2), m = p.px.m; return { c: l(m.c, Uint32Array), who: l(m.who, Uint32Array), z: l(m.z, Uint8Array) }; };
    was.wait = true; /* stands still meanwhile */ const at = Morph.begin(), L = was.turn && was.x0 === x0 && was.y0 === y0 && was.W === W && was.H === H ? was.turn.layers : [], a = full(was); yield; const ma = half(was); yield; const b = full(P); yield; const mb = half(P); yield; const top = Morph.things(a.o, b.o, W * H, at, L[0]); yield; const low = Morph.floor(a.g, b.g, a.o, b.o, W, H, x0, y0, f, at, L[1]); yield; const all = Morph.floor(ma.c, mb.c, ma, mb, W2, H2, x0, y0, f * 2, at, L[2]); yield;
    const cg = toCanvas(W, H, a.g); yield; const co = toCanvas(W, H, a.o.c); yield; const Q = { ...P, clock: was.clock, plan: was.plan, note: was.note, wears: was.wears, open: was.open, olds: (was.olds || []).concat(was.turn ? [{ open: was.turn.next.open, at: was.turn.at }] : []), x: x0 / A, y: y0 / A, w: W * f / A, h: H * f / A, x0, y0, W, H, z: a.o.z, g: cg, o: co, m: toCanvas(W2, H2, ma.c), px: { g: a.g, o: a.o, m: ma, mW: W2, mH: H2 } }; if (top.n + low.n + all.n === 0) return P;
    Q.turn = { at, next: P, layers: [Morph.layer(Q.o, a.o.c, b.o.c, W, H, top, [[a.o.z, b.o.z], [a.o.who, b.o.who]]), Morph.layer(Q.g, a.g, b.g, W, H, low), Morph.layer(Q.m, ma.c, mb.c, W2, H2, all, [[ma.z, mb.z], [ma.who, mb.who]])] }; return Q;
  }
  function* work(c, k) { const P = yield* bake(c), was = pics.get(k); return was && was.px && was.g && was.used === stamp && !was.late ? yield* turnInto(was, P) : P; }
  const appear = (p) => { if (p.c && p.clock !== undefined && (cam.scale < TOWN_ZOOM || Homes.known(p.c) === undefined)) Homes.show(p.c, p.clock, p.plan, p.note); }; // the picture shows this year now, so the clock of the town goes on (in the town view that is for its own pictures to say)
  let turnAt = 0;
  function turnOn(now) { // goes with every frame
    if (now - turnAt < (drawMs > 20 ? 260 : 120)) return; turnAt = now; let any = false, going = false; for (const [k, p] of pics) {
      if (p.wait && !(job && job.key === k)) p.wait = false; const t = p.turn; if (!t || p.wait) continue; const slot = Morph.slot(t.at);
      if (slot >= Morph.STEPS || p.used < stamp - 1) { const n = t.next; n.used = p.used; n.big = p.big; n.old = p.old; n.since = p.since; pics.set(k, n); appear(n); any = true; continue; }
      if (slot >= 34) { p.wears = t.next.wears; if (p.clock !== t.next.clock || p.note !== t.next.note || p.plan !== t.next.plan) { p.clock = t.next.clock; p.plan = t.next.plan; p.note = t.next.note; appear(p); } } going = true; for (const l of t.layers) if (Morph.step(l, slot)) any = true;
    } if (any) ver++; if (going) showSoon();
  }

  const ids = new WeakMap(); let lastId = 0; const key = (c) => { const o = c.village || c; let i = ids.get(o); if (!i) ids.set(o, i = ++lastId); return i; }, /* (a town that is given up keeps its picture) */ sees = (c, m = 11, r = c.village ? m : Math.max(m, TownGround.reachOf(c) + 1)) => Math.abs(c.x - cam.x) < canvas.width / 2 / cam.scale + r && Math.abs(c.y - cam.y) < canvas.height / 2 / cam.scale + r;
  let ver = 0, gaps = 0;
  const version = () => ver + '|' + state.cities.length + (gaps ? '|' + state.year : ''); // changes when the towns on screen look different
  // Places that were given up change faster than any other, and a house that stands from afar must not be a ruin close up: they come first
  const age = (c, p) => (c.gone === undefined ? 0 : WoodView.year - Math.max(c.gone, (p && p.clock) ?? c.gone)), hurry = (c, p) => c.gone !== undefined && (!p || age(c, p) > 24);
  const behind = (c, p) => !!p && p.clock !== undefined && WoodView.year - p.clock > 90; // a picture that lags far behind is not left for later: whoever zooms in would see a town of long ago
  // In the town view the far picture goes first. Once it is painted for a newer year it waits in `soon`, and only then the clock and the plan of the town go on to that
  // year and the ground follows (townground.js `update`, `next`); from that moment on it is the picture of the town. So whoever zooms out sees the very town he saw
  // close up. It was the other way round: the far picture was always one step behind, and houses under scaffolds were the old ones again from afar
  // `land`: the ground is changing to it just now. It becomes the far picture when that is half done; who zooms out before finds the picture before, and the town goes back to it
  const soon = new Map(), land = new Map(), now0 = (k) => { const l = land.get(k); return l ? l.q : pics.get(k); }, /* is this what the town shows close up? */ same = (c, p) => p.clock === Homes.known(c) && p.plan === TownPlan.shownPlan(c) && Homes.noted(c, p.note); // (two pictures of one year may differ in what had been built by then)
  function arrive(k, q) { land.delete(k); q.used = q.big = stamp; q.last = performance.now(); pics.set(k, q); ver++; }
  function handOver(near) { // whose time has come? (not before the ground close up has been painted to the end: whoever zooms out now has not seen it yet)
    for (const [k, l] of land) { const p = pics.get(k); if (!near && p && p.g && !p.turn && Morph.slot(l.at) < 34) { land.delete(k); if (same(l.q.c, l.q)) Homes.show(l.q.c, p.clock, p.plan, p.note); p.sig = NaN; } else if (!near || Morph.slot(l.at) >= 34) arrive(k, l.q); }
    if (near && TownGround.busy) return;
    for (const [k, q] of soon) { if (same(q.c, q)) { if (land.has(k)) arrive(k, land.get(k).q); if (near && pics.has(k)) land.set(k, { q, at: TownGround.turnedAt || Morph.begin() }); else arrive(k, q); } else if (near && sees(q.c, 16)) continue; soon.delete(k); }
  }
  function next(c) { // town view: what the clock of this town may go on to: { clock, plan }, or null while the far picture is not ready
    if (soon.size || land.size) handOver(true); const k = key(c), q = soon.get(k), p = now0(k); if (q) return q; if (state.owner[c.y * world.size + c.x] < 0 && c.gone === undefined) return { clock: WoodView.year }; if (!p || !p.g || p.turn || !same(c, p) || signature(c) !== p.sig) return null;
    const to = { clock: WoodView.year, plan: p.plan, note: Homes.noteNow(c, WoodView.year), pic: p }; // nothing has changed: the picture there is will do for the new year, too
    if (p.plan && Homes.as(c, to.clock, () => p.plan.items.some(i => i.t !== 'prop' && (p.open.get(i.x + '|' + i.y) || 0) !== (TownPlan.stage(c, i) & 15)), true, to)) { p.sig = NaN; return null; } // (the signature counts in steps of 24 years and knows nothing of houses that are done up: so every building is looked at, or the ground would show another stage than the picture from afar)
    return to;
  }
  function choose(now, check) { // town view: which far picture has to be painted, and for which year?
    let best = null, bd = 1e9; const N = world.size;
    for (const c of TownPlan.all()) {
      if ((c.gone === undefined && state.owner[c.y * N + c.x] < 0) || !sees(c, c.village ? 4 : 11)) continue; const k = key(c), kn = Homes.known(c), was = pics.get(k); let q = soon.get(k), p = now0(k), want = 0; if (was && was !== p) { was.used = stamp; was.last = now; } if (q && same(c, q)) continue;
      if (p) { p.used = stamp; p.last = now; if (p.turn) { const n = p.turn.next; n.c = c; n.used = stamp; n.last = now; if (same(c, n) || kn === undefined) pics.set(k, p = n); else { soon.set(k, q = n); p.turn = null; p.wait = false; p.sig = NaN; /* (it stopped half way: never up to date) */ } } }
      if (!p || !p.g || (kn !== undefined && !same(c, p))) { if (!(p && p.bad && now - p.at < 5000)) want = 1; } else if (!soon.has(k) || (check && fires(c) > q.fired)) { if (check || p.old === undefined) p.old = signature(c) !== p.sig; if (p.old) want = 2; }
      const d = Math.hypot(c.x - cam.x, c.y - cam.y) + (want === 1 ? 0 : p.fired < fires(c) ? 500 : 1000); if (want && d < bd) { bd = d; best = { c, year: want === 1 && kn !== undefined ? kn : WoodView.year, fresh: want === 2 || kn === undefined }; }
    }
    return best;
  }
  let waitTill = 0, soonTill = 0, checkedYear = -1, checkedAt = 0, stamp = 0, timer = 0;
  let job = null;
  function update(full, ms = 0) { // full: the big pictures are wanted (LOD 4)
    // paint at most one town, then rest in proportion to what it cost
    TownGround.ready(); if (forState !== state) { pics.clear(); soon.clear(); land.clear(); forState = state; } stamp++; const near = cam.scale >= TOWN_ZOOM; if (job && job.near !== near) job = null; if (!near) TownGround.drop(); if (soon.size || land.size) handOver(near);
    const now = performance.now(); if (!ms) turnOn(now); const check = (checkedYear !== state.year || (near && TownGround.waiting)) && now - checkedAt > 700, N = world.size; if (check) { checkedYear = state.year; checkedAt = now; }
    let best = null, bd = 1e9, missing = 0, urgent = false;
    if (near) { best = job ? null : choose(now, check); urgent = !!best; } else for (const c of TownPlan.all()) {
      if ((c.gone === undefined && state.owner[c.y * N + c.x] < 0) || !sees(c, c.village ? 4 : 11) || (c.village && cam.scale < 5 && c.gone === undefined)) continue; const p = pics.get(key(c)); if (p && (p.g || p.bad || !full)) { p.used = stamp; if (full) p.big = stamp; if (p.last !== undefined && now - p.last > 1500 && p.clock !== undefined && Homes.known(c) === undefined && WoodView.year - p.clock > 30) p.late = true; /* (long out of sight: not a picture to begin with, a new one comes at once) */ p.last = now; if (p.late) { p.old = true; missing++; } if (check) { p.old = p.late || signature(c) !== p.sig; p.hot = p.old && fires(c) > p.fired; /* (what has just burnt down must not stand from afar when it is a ruin close up) */ } if (!p.old) p.since = now; if (!p.late && (!p.old || (now - p.at < (full ? 2500 : 5000) && !p.hot) || (p.turn && p.turn.next.note !== p.note))) continue; /* (a newer picture must not break into a change before its half: the clock of a town that changes all the time would stand still for good) */ } else { if (p) p.used = stamp; missing++; }
      const d = Math.hypot(c.x - cam.x, c.y - cam.y) + (p && !p.late ? (p.g ? 1000 - (p.hot ? 600 : behind(c, p) ? 300 : 0) - Math.min(600, (now - (p.since || now)) / 100) : 300) : 0) /* (who has waited longest comes first) */ + (c.village ? 60 : 0) - (hurry(c, p) ? 2000 + 10 * age(c, p) : 0); if (d < bd) { bd = d; best = c; urgent = hurry(c, p) || behind(c, p) || !!(p && (p.late || p.hot)); }
    }
    if (job && (job.state !== state || job.world !== world || !sees(job.c))) job = null;
    if (!job && best && (now >= waitTill || (urgent && now >= soonTill))) { // the year it is painted for: the present, or the one that shows close up
      const c = near ? best.c : best, had = pics.get(key(c)), seen = !near && !(had && had.g) ? Homes.known(c) : undefined, /* (seen close up, but without a far picture so far: first the town just as it was there) */ year = near ? best.year : seen ?? WoodView.year, fresh = near ? best.fresh : seen === undefined, run = near ? bake(c) : work(c, key(c)), hold = { note: null }; job = { near, c, key: key(c), run: { next: () => Homes.as(c, year, () => run.next(), fresh, hold) }, cost: 0, state, world };
    }
    let done = false; if (job && (ms || missing || renewPaint())) {
      const limit = ms || share(paintTime() * (missing ? 0.9 : 0.6), missing > 0); try { let r; do r = job.run.next(); while (!r.done && performance.now() - now < limit); if (r.done) { done = true; r.value.used = r.value.big = stamp; r.value.c = job.c; r.value.last = now; if (r.value.turn) r.value.turn.next.c = job.c; if (near && Homes.known(job.c) !== undefined && !same(job.c, r.value)) soon.set(job.key, r.value); else { pics.set(job.key, r.value); appear(r.value); } } } catch (e) { done = true; pics.set(job.key, { bad: true, sig: NaN, at: now, used: stamp }); // (tried again after a while)
        console.error('town picture', e); }
      job.cost += performance.now() - now; if (!ms) spent(now);
    }
    if (done) {
      ver++; showSoon(); soonTill = performance.now() + job.cost * 2; waitTill = performance.now() + job.cost * (missing > 1 ? (ms ? 0 : 0.2) : full ? 2.5 : 6); job = null;
      if (pics.size > 260) { const l = [...pics].sort((a, b) => a[1].used - b[1].used); for (let k = 0; k < l.length - 260; k++) if (l[k][1].used !== stamp) pics.delete(l[k][0]); }
      const big = [...pics.values()].filter(e => e.g); if (big.length > 40) { big.sort((a, b) => a.big - b.big); for (let k = 0; k < big.length - 40; k++) if ((big[k].big !== stamp || !full) && !big[k].turn) big[k].g = big[k].o = big[k].z = big[k].px = null; } // (never one in the middle of its change: it stood still for good, half old and half new, and counted as up to date) // (far away only the small ones are needed)
    }
    if (job && !ms) unfinished('towns', (t) => (job || gaps ? (update(full, t), !!job || gaps > 0) : false)); // (between the frames the next town without a picture follows at once: with one town a frame the last ones stood as blocks for many seconds)
    gaps = missing; if (missing && !timer && !animating()) timer = setTimeout(() => { timer = 0; requestDraw(); }, Math.max(16, waitTill - performance.now()));
  }
  const follow = (ms) => { update(false, ms); return !!job; };
  const get = (c) => { const p = pics.get(key(c)); return p && !p.bad ? p : null; };
  const shows = (c, i, lo, hi) => { const p = get(c), k = i.x + '|' + i.y, ok = (m) => m && m.get(k) >= lo && m.get(k) <= hi; return !!p && ok(Morph.seen(p).open) && (!p.olds || p.olds.every(o => ok(o.open))) && (!p.turn || ok(p.turn.next.open)); }; // is this building in the picture, at a stage from lo to hi (and not about to change)?
  const works = (c, i) => { const p = get(c), k = i.x + '|' + i.y, ok = (m) => m && m.get(k) >= Homes.SITE && m.get(k) <= Homes.DOWN; return !!p && (ok(Morph.seen(p).open) || !!p.turn && ok(p.turn.next.open)); }; // is it being built in the picture, or about to be?
  function draw(layer) { // 'g', 'o' or 'm' (everything)
    const s = cam.scale, N = world.size, bx = canvas.width / 2 - cam.x * s, by = canvas.height / 2 - cam.y * s, list = TownPlan.all().filter(c => (c.gone !== undefined || state.owner[c.y * N + c.x] >= 0) && sees(c, c.village ? 4 : 11)).sort((a, b) => a.y - b.y);
    ctx.imageSmoothingEnabled = s !== R; ctx.imageSmoothingQuality = 'medium';
    for (const c of list) {
      const q = get(c), p = q && q.late && c.village ? null : q; if (!p) { if (layer !== 'o' && (c.gone === undefined || state.year - c.gone < 60)) blocks(c, s, bx, by); continue; } const at = [bx + p.x * s, by + p.y * s, p.w * s, p.h * s];
      if (layer === 'm' && p.g && s > 16) { ctx.drawImage(p.g, ...at); ctx.drawImage(p.o, ...at); } else if (layer === 'm' || !p.g) { if (layer !== 'o') ctx.drawImage(p.m, ...at); } else ctx.drawImage(p[layer], ...at);
    }
    ctx.imageSmoothingEnabled = false;
  }
  // The houses of a town without a picture yet: a roof where the plan of the town has a finished house, bare timber where one is being built.
  // false: there is no plan yet (it is asked for, one at a time)
  // What the houses of a town without a picture look like is looked up every few seconds, each town at a moment of its own: the layer is painted anew more than once a second, and asking
  // thousands of houses for their stage each time made every such frame three times as long as the others
  const looks = new WeakMap(); function looksOf(c, p) {
    const now = performance.now(), l = looks.get(c); if (l && l.p === p && now < l.till) return l.list; const list = [];
    for (const it of p.items) {
      if (it.t === 'prop' || (it.t === 'lm' && it.h < 8) || !TownPlan.shown(c, it)) continue; const st = TownPlan.stage(c, it) & 15, up = st === Homes.WHOLE || st === Homes.SCAFFOLD || st === Homes.WORN; if (up || (st && (Homes.busy(st) || st === Homes.BURNT))) list.push([it, up, st === Homes.BURNT]);
    } looks.set(c, { p, list, till: now + 2500 + h2(c.x, c.y, 8) * 2500 }); return list;
  }
  function houses(c, s, bx, by, cols) {
    const p = TownPlan.old(c); if (!p) { if (!laterJobs.size) TownPlan.peek(c); return false; } const k = s / A;
    for (const [it, up, burnt] of looksOf(c, p)) {
      const w = Math.max(1, it.w * k * 0.9), h = Math.max(1, it.d * k * 0.9), X = Math.round(bx + it.x * k - w / 2), Y = Math.round(by + it.y * k - h / 2); if (up && s >= 2) { ctx.fillStyle = 'rgba(50,38,26,0.45)'; ctx.fillRect(X, Y + h * 0.6, w, h * 0.7); }
      ctx.fillStyle = up ? cols[(h2(it.x | 0, it.y | 0, 6) * cols.length) | 0] : burnt ? '#4a4038' : '#dcc08c'; ctx.fillRect(X, Y, up ? w : w * 0.7, up ? h : h * 0.6);
    } return true;
  }
  function hamlet(c, s, bx, by) { // a village seen from afar: a trodden spot, a few thatched roofs at odds with each other, trees between them
    const N = world.size, made = c.village.landStyle, t0 = made === 'snow' ? T.SNOW : made === 'desert' ? T.DESERT : T.PLAIN, roofs = t0 === T.SNOW ? ['#8a8f98', '#7a6a58', '#a9adb3'] : t0 === T.DESERT ? ['#c9ae7c', '#b3946a', '#dcc79a'] : ['#a07c46', '#8a6238', '#b08e54', '#8f4a34'], d = Math.max(1, s * 0.3), n = Math.min(c.size, c.footprint.length);
    ctx.fillStyle = t0 === T.SNOW ? 'rgba(150,140,125,0.35)' : 'rgba(158,136,96,0.4)'; for (let k = 0; k < n; k++) { const t = c.footprint[k]; if (world.river[t]) continue; ctx.beginPath(); ctx.arc(bx + (t % N + 0.35 + h2(t, 1, 4) * 0.3) * s, by + (((t / N) | 0) + 0.35 + h2(t, 2, 4) * 0.3) * s, s * 0.52, 0, 7); ctx.fill(); }
    for (let k = 0; k < n; k++) { const t = c.footprint[k]; if (world.river[t]) continue; for (let q = 0; q < 4; q++) { const X = Math.round(bx + (t % N + h2(t, q, 2)) * s), Y = Math.round(by + (((t / N) | 0) + h2(t, q, 3)) * s), r = h2(t, q, 1); if (r < 0.3 && t0 !== T.DESERT) { ctx.fillStyle = r < 0.15 ? '#4f7a3c' : '#5f8c46'; ctx.fillRect(X, Y, Math.max(1, d * 0.8), Math.max(1, d * 0.8)); } else if (r < 0.8 - Math.min(0.3, k * 0.05)) { const up = Homes.roofed(c, t, q); if (up < 1) { if (up) { ctx.fillStyle = '#dcc08c'; ctx.fillRect(X, Y, Math.max(1, d * 0.6), Math.max(1, d * 0.5)); } continue; } const wide = d * (1 + (h2(t, q, 5) > 0.5 ? 0.5 : 0)); ctx.fillStyle = 'rgba(50,38,26,0.55)'; ctx.fillRect(X, Y + d * 0.5, wide, d * 0.7); ctx.fillStyle = c.ruins.has(t) ? '#4a4038' : roofs[(h2(t, q, 6) * roofs.length) | 0]; ctx.fillRect(X, Y, wide, d * 0.8); } } }
  }
  function blocks(c, s, bx, by) { if (c.village) return hamlet(c, s, bx, by); // not painted yet: trodden earth and a few plain roofs on every tile
    const N = world.size, roofs = TownPlan.STYLES[c.landStyle || 'plain'].roofs, n = s < 4 ? 1 : c.village ? 2 : 4, d = Math.max(1, s * (n === 1 ? 0.6 : 0.3));
    for (const top of [false, true]) if (!top || !houses(c, s, bx, by, roofs)) for (let k = 0; k < c.size && k < c.footprint.length; k++) { const t = c.footprint[k], X = bx + (t % N) * s, Y = by + ((t / N) | 0) * s; if (world.river[t]) continue; if (!top) { ctx.fillStyle = '#a08a64'; ctx.fillRect(X, Y, s + 1, s + 1); continue; }
      for (let q = 0; q < n; q++) { const up = Homes.roofed(c, t, q); if (!up) continue; ctx.fillStyle = up < 1 ? '#dcc08c' : c.ruins.has(t) ? '#4a4038' : roofs[(h2(t, q, 1) * roofs.length) | 0]; ctx.fillRect(Math.round(X + ((q & 1) * 0.5 + 0.06 + h2(t, q, 2) * 0.12) * s), Math.round(Y + ((q >> 1) * 0.5 + 0.06 + h2(t, q, 3) * 0.12) * s), up < 1 ? d * 0.6 : d, (up < 1 ? 0.6 : 1) * d * (0.8 + h2(t, q, 4) * 0.5)); } }
    if (c.castle) { ctx.fillStyle = '#a49d8e'; for (const g of c.castle.segs) if (g.on) ctx.fillRect(bx + g.x * s + s * 0.2, by + g.y * s + s * 0.2, Math.max(1, s * 0.6), Math.max(1, s * 0.6)); }
  }

  // ---- small pictures of trees and farmsteads (CPU canvases: they are stamped into the tree chunks) ----
  const small = new Map();
  function tree(kind, seed, f) { const s = Flora.get(kind, seed); let m = s.mini || (s.mini = {}); if (m[f]) return m[f]; const w = s.w + 2, h = s.h + 2, c = new Uint32Array(w * h); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) c[(y + 1) * w + x + 1] = s.c[y * s.w + x]; outline(w, h, c, new Float32Array(w * h)); const q = shrink(c, w, h, f); return m[f] = { cv: toCanvas(q.W, q.H, q.out, true), ax: (s.ax + 1) / f, ay: (s.ay + 1) / f, w: q.W, h: q.H, c: q.out }; }
  function farmstead(t, f) { const k = t.sd + '_' + t.st + '_' + f + '_' + t.it.w + '_' + t.f.seed; let p = small.get(k); if (p) return p; if (small.size > 600) small.clear(); const w = 48, h = 56, [o, z] = room(w * h); target(w, h, 0, 0, o, z); TownPlan.drawItem(TownPlan.old(t.f.city) || TownPlan.get(t.f.city), Object.assign({ x: 24, y: 40 }, t.it), { size: 1 }, null, t.st); const bare = [Homes.SITE, Homes.FRAME].includes(t.st & 15) && o.slice(); outline(w, h, o, z); const q = shrink(o, w, h, f); if (bare) for (let i = 0; i < q.out.length; i++) q.out[i] = thin(bare, w, h, i % q.W * f, (i / q.W | 0) * f, f); small.set(k, p = { cv: toCanvas(q.W, q.H, q.out, true), ax: 24 / f, ay: 40 / f, w: q.W, h: q.H, c: q.out }); return p; }
  function bigger(p, k) { // the same picture k times as big, as plain pixels
    if (k === 1) return p; if (p.more) return p.more; const w = Math.round(p.w * k), h = Math.round(p.h * k), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(p.cv, 0, 0, w, h);
    return p.more = { w, h, ax: p.ax * k, ay: p.ay * k, c: new Uint32Array(c.getImageData(0, 0, w, h).data.buffer) };
  }
  return { get missing() { return gaps; }, update, follow, next, draw, version, get, shows, works, tree, farmstead, bigger, pics };
})();
