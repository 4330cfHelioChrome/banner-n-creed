// ---------- TownMini: the towns of the town view, small (LOD 2-4) ----------
// The nearer the zoom comes, the more of the same town must appear, not another one. So the distant views show the very plan and
// models of LOD 5: a whole town (streets, houses, walls, port) is painted once with Pix3D at full size and shrunk to 32 or 16
// pixels a tile. Pictures: `g` ground (streets, squares, moat, shadows) and `o` what stands on it at 32, `m` both in one at 16.
// One town at a time is painted, with pauses, so a slow machine keeps running; until then a town shows as plain blocks of its
// roof colour. A picture is made again when its town has changed. Also here: small pictures of trees and farmsteads. Render-only.
const TownMini = (() => {
  const A = TOWN_ART, { h2, mul, pack, target, outline } = Pix3D, pics = new Map(); let forState = null;
  let O = new Uint32Array(0), Z = new Float32Array(0);
  function room(n) { if (O.length < n) { O = new Uint32Array(n); Z = new Float32Array(n); } const o = O.subarray(0, n), z = Z.subarray(0, n); o.fill(0); z.fill(-1e9); return [o, z]; }
  const toCanvas = (w, h, c, cpu) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d', cpu ? { willReadFrequently: true } : undefined).putImageData(new ImageData(new Uint8ClampedArray(c.buffer, c.byteOffset, w * h * 4), w, h), 0, 0); return cv; };
  function shrink(src, w, h, f, lift = 1, out = new Uint32Array(Math.ceil(w / f) * Math.ceil(h / f)), y0 = 0, y1 = Math.ceil(h / f)) { // f x f pixels become one: their mean colour, empty when most of them are
    const W = Math.ceil(w / f), H = Math.ceil(h / f), need = f * f * 0.42;
    for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
      let n = 0, r = 0, g = 0, b = 0; for (let j = 0; j < f; j++) { const Y = y * f + j; if (Y >= h) break; for (let i = 0; i < f; i++) { const X = x * f + i; if (X >= w) break; const v = src[Y * w + X]; if (v) { n++; r += v & 255; g += (v >>> 8) & 255; b += (v >>> 16) & 255; } } }
      if (n >= need) { n /= lift; out[y * W + x] = (0xff000000 | (Math.min(255, b / n) << 16) | (Math.min(255, g / n) << 8) | Math.min(255, r / n)) >>> 0; }
    }
    return { W, H, out };
  }
  function signature(c) {
    let h = (c.village ? c.village.id * 64 : 0) + c.size + TownPlan.level(c) * 1000 + (TownPlan.suburb(c)?.h || 0) | 0; const add = (v) => { h = Math.imul(h ^ v, 16777619) + 13 | 0; }, n = state.nations[state.owner[c.y * world.size + c.x]];
    add(n ? n.id * 997 + n.color.charCodeAt(2) * 7 + n.color.charCodeAt(4) : 0); add(c.dock ? c.dock.x * 256 + c.dock.y : c.lakeDock ? 1 : 0); if (c.homes && c.homes.size) { const y = Homes.when(c.x, c.y), s = Homes.step() * 2; for (const [t, m] of c.homes) add(t + m[1] * 7 + (m[1] === HOME_BURNT ? 0 : Math.floor((y - m[0]) / s) * 31)); } if (c.gone !== undefined) add(Math.floor((state.year - c.gone) / 24));
    add(TownPlan.peek(c)?.rev || 0); if (c.laneLaid) { let l = 0; for (const v of c.laneLaid) l += v > 0.5 ? 1 : 0; add(l); }
    if (c.castle) for (const g of c.castle.segs) add(g.i * 9 + (g.on ? 1 + (g.hp <= 0 ? 0 : Math.ceil(g.hp / g.max * 3)) : 0)); return h;
  }
  let BO = new Uint32Array(0), BZ = new Float32Array(0); // (its own buffers: others paint while a town waits for the next frame)
  function* bake(c, R) { // a town piece by piece
    yield* TownPlan.need(c); const sig = signature(c), p = TownPlan.peek(c), f = A / R, N = world.size, n = state.nations[state.owner[c.y * N + c.x]], na = { col: n ? TownGround.hexOf(n.color) : 0x888888 }, list = p.items.filter(i => TownPlan.shown(c, i));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const grow = (x, y, a, up = a) => { x0 = Math.min(x0, x - a); x1 = Math.max(x1, x + a); y0 = Math.min(y0, y - up); y1 = Math.max(y1, y + a); };
    for (let k = 0; k < c.size && k < c.footprint.length; k++) { const t = c.footprint[k]; grow((t % N + 0.5) * A, (((t / N) | 0) + 0.5) * A, 42); }
    for (const i of list) grow(i.x, i.y, i.big * 0.7 + 4, i.big * 0.7 + i.h + 26); if (c.castle) for (const q of TownCastle.geo(c).P) grow(q[0], q[1], 34, 100);
    if (p.harbor) { for (const q of p.harbor.piers) if (q.min <= TownHarbor.portSize(c)) { grow(q.x, q.y, 14, 34); grow(q.x + Math.cos(q.a) * q.l, q.y + Math.sin(q.a) * q.l, 14, 34); } if (p.harbor.mole && p.harbor.mole.min <= c.size) for (const q of p.harbor.mole.pts) grow(q[0], q[1], 20); }
    x0 = Math.floor(x0 / 4) * 4; y0 = Math.floor(y0 / 4) * 4; const w = Math.ceil((x1 - x0) / 4) * 4, h = Math.ceil((y1 - y0) / 4) * 4, S = Math.max(w, h); if (BO.length < w * h) { BO = new Uint32Array(w * h); BZ = new Float32Array(w * h); }
    const o = BO.subarray(0, w * h), z = BZ.subarray(0, w * h), aim = () => target(w, h, x0, y0, o, z); o.fill(0); z.fill(-1e9); yield; aim(); let nr = 0;
    for (const it of list) { if ((++nr & 15) === 0) { yield; aim(); } TownPlan.drawItem(p, it, c, na, TownPlan.stage(c, it)); }
    yield; aim(); if (p.harbor) { TownHarbor.draw(p, x0, y0, S); yield; aim(); } if (c.castle) { TownCastle.draw(p, x0, y0, S, () => {}, na); yield; }
    let hi = null; if (R === 32) { const src = o.slice(); for (let y = 0; y < h; y += 128) { yield; outline(w, h, o, z, src, y, Math.min(h, y + 128)); } for (let y = 0; y < h; y += 256) { yield; hi = TownGround.heights(o, z, w, h, hi, y * w, Math.min(h, y + 256) * w); } }
    const W = Math.ceil(w / f), H = Math.ceil(h / f), out = new Uint32Array(W * H); for (let y = 0; y < H; y += 64) { yield; shrink(o, w, h, f, 1.1, out, y, Math.min(H, y + 64)); } yield;
    const g = new Uint32Array(W * H);
    // the ground: trodden earth, moat, streets, square
    const dry = (x, y) => !TownGround.river(x, y, 0) && TownGround.wetness(x, y) < 0.5, put = (x, y, col, b) => { if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] = pack(col, b); };
    for (let k = 0; k < c.size && k < c.footprint.length; k++) {
      if ((k & 7) === 7) yield; const t = c.footprint[k], hm = Homes.tile(t), full = hm ? hm.town : c.gone === undefined ? 1 : 0; if (!full) continue; const X = ((t % N) * A - x0) / f, Y = (((t / N) | 0) * A - y0) / f; const m = 9 / f | 0;
      for (let y = Math.floor(Y) - m; y < Y + R + m; y++) for (let x = Math.floor(X) - m; x < X + R + m; x++) { if (x < 0 || y < 0 || x >= W || y >= H || g[y * W + x]) continue; const e = Math.max(X - x, x - X - R + 1, Y - y, y - Y - R + 1), r = h2(x + x0, y + y0, 3); if ((e > 0 && r < e / (m + 1) + 0.15) || (full < 1 && h2(x + x0, y + y0, 6) * 0.5 + h2((x + x0) >> 2, (y + y0) >> 2, 7) * 0.5 > full)) continue; const wx = x0 + (x + 0.5) * f, wy = y0 + (y + 0.5) * f, gr = Math.sin(wx * 0.021 + c.x) + Math.sin(wy * 0.027 + c.y) + r * 0.5; if (gr > 1.35 || !dry(wx, wy)) continue; put(x, y, p.dirt, 0.92 + r * 0.12); }
    }
    const disc = (wx, wy, r, col, b, plank) => { const q = r / f, X = (wx - x0) / f, Y = (wy - y0) / f; for (let y = Math.floor(Y - q); y <= Y + q; y++) for (let x = Math.floor(X - q); x <= X + q; x++) if ((x + 0.5 - X) ** 2 + (y + 0.5 - Y) ** 2 <= q * q + 0.1) put(x, y, plank ? 0x8d6a44 : col, b + h2(x, y, 5) * 0.08); };
    if (c.castle) for (const [r, col] of [[8, 0x7d6a48], [6, 0x286892]]) TownCastle.moat(p, (x, y) => { if (dry(x, y)) disc(x, y, r, col, 0.9); });
    yield; for (const main of [false, true]) for (const pass of [0, 1]) for (const s of p.streets) if ((s.e & 15) || (yield, true)) if (s.main === main) for (let k = 0, v = Homes.street(c, s.k, s.pts[4][0], s.pts[4][1], laneLaid(c, s.e * 3) > 0.05); k < 8 && v; k++) for (let j = 0; j < 4; j++) {
      if (v < 1 && (h2(s.e, k * 4 + j, 9) > v || (!pass && v < 0.7))) continue;
      const x = s.pts[k][0] + (s.pts[k + 1][0] - s.pts[k][0]) * j / 4, y = s.pts[k][1] + (s.pts[k + 1][1] - s.pts[k][1]) * j / 4; if (TownGround.wetness(x, y) > 0.5) continue; disc(x, y, s.w / 2 + (pass ? 0 : 2), s.main ? p.pave : mul(p.dirt, 1.06), pass ? 0.96 : 0.72, TownGround.river(x, y, 1)); }
    for (const l of p.lanes) if (TownPlan.laneShown(c, l) > 0.35) for (let k = 0; k < 8; k++) for (let j = 0; j < 4; j++) { const x = l.pts[k][0] + (l.pts[k + 1][0] - l.pts[k][0]) * j / 4, y = l.pts[k][1] + (l.pts[k + 1][1] - l.pts[k][1]) * j / 4; if (dry(x, y)) disc(x, y, 3.2, 0x9a8156, 0.92); }
    const q = p.plaza; if (q && Homes.street(c, 0, q.x, q.y) > 0.5) for (let y = -q.ry; y <= q.ry; y += f) for (let x = -q.rx; x <= q.rx; x += f) if (Math.abs(x / q.rx) ** 3 + Math.abs(y / q.ry) ** 3 <= 1 && dry(q.x + x, q.y + y)) put(Math.floor((q.x + x - x0) / f), Math.floor((q.y + y - y0) / f), p.pave, 1.04);
    yield; const sx = 8 / f, sy = 2 / f | 0; for (let y = sy; y < H; y++) for (let x = sx; x < W; x++) { const i = y * W + x; if (out[i]) continue; let s = false; for (let k = 1; k <= sx && !s; k++) if (out[i - k] || out[i - sy * W - k]) s = true; if (!s || !dry(x0 + (x + 0.5) * f, y0 + (y + 0.5) * f)) continue; const v = g[i]; g[i] = v ? (0xff000000 | (((v >>> 16) & 255) * 0.68 << 16) | (((v >>> 8) & 255) * 0.68 << 8) | ((v & 255) * 0.68)) >>> 0 : 0x50101408; } // shadows fall to the east
    const P = { x: x0 / A, y: y0 / A, w: w / A, h: h / A, R, sig, at: performance.now() };
    if (R === 32) { P.g = toCanvas(W, H, g); P.o = toCanvas(W, H, out); const zz = P.z = new Uint8Array(W * H); P.W = W; P.H = H; P.f = f; P.x0 = x0; P.y0 = y0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (out[y * W + x]) zz[y * W + x] = Math.max(hi[y * f * w + x * f], hi[(y * f + 1) * w + x * f + 1], 1); }
    else { for (let i = 0; i < g.length; i++) if (out[i]) g[i] = out[i]; P.m = toCanvas(W, H, g); const c2 = P.m.getContext('2d'); for (const i of list) if (i.kind === 'windmill' && !TownPlan.burnt(c, i)) { const s = TownLife.sails(i.k % 8); c2.drawImage(s.cv, (i.x - x0 - s.ax) / f, (i.y + 6 - 25 - y0 - s.ay) / f, s.w / f, s.h / f); } }
    return P;
  }

  const key = (c, R) => c.x + '_' + c.y + '_' + c.footprint[0] + '_' + (c.gone ?? '') + '_' + R, sees = (c, m = 11) => Math.abs(c.x - cam.x) < canvas.width / 2 / cam.scale + m && Math.abs(c.y - cam.y) < canvas.height / 2 / cam.scale + m;
  let ver = 0, gaps = 0;
  const version = () => ver + '|' + state.cities.length + (gaps ? '|' + state.year : ''); // changes when the towns on screen look different
  let waitTill = 0, checkedYear = -1, checkedAt = 0, stamp = 0, timer = 0;
  let job = null;
  function update(R, ms = 0, any = false) { // any: a picture of the other size will do
    // paint at most one town, then rest in proportion to what it cost
    TownGround.ready(); if (forState !== state) { pics.clear(); forState = state; } stamp++;
    const now = performance.now(), check = checkedYear !== state.year && now - checkedAt > 700, N = world.size; if (check) { checkedYear = state.year; checkedAt = now; }
    let best = null, bd = 1e9, missing = 0;
    for (const c of TownPlan.all()) {
      if ((c.gone === undefined && state.owner[c.y * N + c.x] < 0) || !sees(c, c.village ? 4 : 11) || (c.village && cam.scale < 5)) continue; const p = pics.get(key(c, R)); if (p) { p.used = stamp; if (check) p.old = signature(c) !== p.sig; if (any || !p.old || now - p.at < 5000) continue; } else { if (any && get(c, 48 - R)) continue; missing++; }
      const d = Math.hypot(c.x - cam.x, c.y - cam.y) + (p ? 1000 : 0) + (c.village ? 60 : 0); if (d < bd) { bd = d; best = c; }
    }
    if (job && (job.state !== state || job.world !== world || job.R !== R || !sees(job.c))) job = null;
    if (!job && best && now >= waitTill) job = { c: best, R, key: key(best, R), run: bake(best, R), cost: 0, state, world };
    let done = false; if (job) {
      const limit = ms || paintTime() * 0.6; try { let r; do r = job.run.next(); while (!r.done && performance.now() - now < limit); if (r.done) { done = true; r.value.used = stamp; pics.set(job.key, r.value); } } catch (e) { done = true; pics.set(job.key, { bad: true, sig: NaN, at: now, used: stamp }); // (tried again after a while)
        console.error('town picture', e); }
      job.cost += performance.now() - now;
    }
    if (done) {
      ver++; showSoon(); waitTill = performance.now() + job.cost * (missing > 1 ? 0.2 : R === 16 ? 16 : 8); job = null;
      const cap = R === 32 ? 40 : 260; let l = [...pics].filter(e => (e[1].R || R) === R); if (l.length > cap) { l = l.sort((a, b) => a[1].used - b[1].used); for (let k = 0; k < l.length - cap; k++) if (l[k][1].used !== stamp) pics.delete(l[k][0]); }
    }
    if (job && !ms) unfinished('towns', (t) => (job && job.R === R ? (update(R, t), !!job) : false));
    gaps = missing; if (missing && !timer) timer = setTimeout(() => { timer = 0; requestDraw(); }, Math.max(16, waitTill - performance.now()));
  }
  const get = (c, R) => { const p = pics.get(key(c, R)); return p && !p.bad ? p : null; };
  function draw(layer, R) { // 'g', 'o' or 'm' (everything)
    const s = cam.scale, N = world.size, bx = canvas.width / 2 - cam.x * s, by = canvas.height / 2 - cam.y * s, list = TownPlan.all().filter(c => (c.gone !== undefined || state.owner[c.y * N + c.x] >= 0) && sees(c, c.village ? 4 : 11)).sort((a, b) => a.y - b.y);
    ctx.imageSmoothingEnabled = s !== R; ctx.imageSmoothingQuality = 'medium';
    for (const c of list) {
      const p = get(c, R) || get(c, 48 - R); if (!p) { if (layer !== 'o' && c.gone === undefined) blocks(c, s, bx, by); continue; } let cv = p[layer]; // (a picture of the other size will do)
      if (p.m) cv = layer === 'o' ? null : p.m; else if (layer === 'm') { ctx.drawImage(p.g, bx + p.x * s, by + p.y * s, p.w * s, p.h * s); cv = p.o; }
      if (cv) ctx.drawImage(cv, bx + p.x * s, by + p.y * s, p.w * s, p.h * s);
    }
    ctx.imageSmoothingEnabled = false;
  }
  function blocks(c, s, bx, by) { // not painted yet: roofs as plain blocks
    const N = world.size, t0 = world.tiles[c.y][c.x], roofs = TownPlan.STYLES[t0 === T.DESERT ? 'desert' : t0 === T.FOREST ? 'forest' : t0 === T.SNOW ? 'snow' : 'plain'].roofs, d = Math.max(1, s * 0.6), o = (s - d) / 2;
    for (let k = 0; k < c.size && k < c.footprint.length; k++) { const t = c.footprint[k]; if (world.river[t]) continue; ctx.fillStyle = c.ruins.has(t) ? '#4a4038' : roofs[(h2(t, 1) * roofs.length) | 0]; ctx.fillRect(bx + (t % N) * s + o, by + ((t / N) | 0) * s + o, d, d); }
    if (c.castle) { ctx.fillStyle = '#a49d8e'; for (const g of c.castle.segs) if (g.on) ctx.fillRect(bx + g.x * s + s * 0.2, by + g.y * s + s * 0.2, Math.max(1, s * 0.6), Math.max(1, s * 0.6)); }
  }

  // ---- small pictures of trees and farmsteads (CPU canvases: they are stamped into the tree chunks) ----
  const small = new Map();
  function tree(kind, seed, f) { const s = Flora.get(kind, seed); let m = s.mini || (s.mini = {}); if (m[f]) return m[f]; const w = s.w + 2, h = s.h + 2, c = new Uint32Array(w * h); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) c[(y + 1) * w + x + 1] = s.c[y * s.w + x]; outline(w, h, c, new Float32Array(w * h)); const q = shrink(c, w, h, f); return m[f] = { cv: toCanvas(q.W, q.H, q.out, true), ax: (s.ax + 1) / f, ay: (s.ay + 1) / f, w: q.W, h: q.H }; }
  function farmstead(t, f) { const k = t.sd + '_' + f + '_' + t.it.w + '_' + t.f.seed; let p = small.get(k); if (p) return p; if (small.size > 600) small.clear(); const w = 48, h = 56, [o, z] = room(w * h); target(w, h, 0, 0, o, z); TownPlan.drawItem(TownPlan.get(t.f.city), Object.assign({ x: 24, y: 40 }, t.it), { size: 1 }, null); outline(w, h, o, z); const q = shrink(o, w, h, f); small.set(k, p = { cv: toCanvas(q.W, q.H, q.out, true), ax: 24 / f, ay: 40 / f, w: q.W, h: q.H }); return p; }
  return { update, draw, version, get, tree, farmstead, pics };
})();
