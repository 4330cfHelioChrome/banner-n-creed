// ---------- TownLife: everything that moves in the town view (LOD 5) ----------
// Townsfolk, carts, animals, waves, gulls, great ships, field armies in ranks, sieges, smoke and fire. All of it is drawn from
// small pictures painted by code (one picture pixel = 1 / TOWN_ART tile), on normal canvases, so a frame is only drawImage calls.
// Positions follow from the simulation (streets, corps, ships ...) and the clock with fixed hashes: render-only, no Math.random.
// `under` runs before the object chunks (people walk behind roofs and trees), `over` after them.
const TownLife = (() => {
  const A = TOWN_ART, { h2, mul, mix, hex, box, gable, hip, drum, dome, frame, pt, line, dot, poly, target, outline, MAT } = Pix3D;
  const pics = new Map(), TAU = Math.PI * 2;
  let S = 64, Q = 1, CX = 0, CY = 0, W = 0, H = 0, X0 = 0, Y0 = 0, X1 = 0, Y1 = 0; // this frame's view, in tiles
  function view() { S = cam.scale; Q = S / A; W = canvas.width; H = canvas.height; CX = W / 2 - cam.x * S; CY = H / 2 - cam.y * S; X0 = cam.x - W / 2 / S; X1 = cam.x + W / 2 / S; Y0 = cam.y - H / 2 / S; Y1 = cam.y + H / 2 / S; ctx.imageSmoothingEnabled = S < 50; ctx.imageSmoothingQuality = 'medium'; if (pics.size > 1200) pics.clear(); }
  const seen = (x, y, m = 1) => x > X0 - m && x < X1 + m && y > Y0 - m && y < Y1 + m;
  const colOf = (n) => (state.nations[n] ? TownGround.hexOf(state.nations[n].color) : 0x888888);
  function toCanvas(w, h, c) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(c.buffer), w, h), 0, 0); return cv; }
  // A picture made once: paint(set, pic) with set(x, y, 0xRRGGBB); ax, ay = its foot; line = dark outline
  // k = its size: people and beasts are drawn on a bigger grid and set down smaller, so they fit the doors of the houses
  const MAN = 0.7, BEAST = 0.8;
  function pic(key, w, h, ax, ay, paint, edge = true, k = 1) {
    let p = pics.get(key); if (p) return p;
    if (k !== 1) { w = Math.ceil(w * k) + 1; h = Math.ceil(h * k) + 1; ax = Math.floor(ax * k); ay = Math.floor(ay * k); }
    const c = new Uint32Array(w * h), set = (x, y, v, a = 255) => { x = Math.floor(Math.round(x) * k); y = Math.floor(Math.round(y) * k); if (x >= 0 && y >= 0 && x < w && y < h) c[y * w + x] = ((a << 24) | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0; };
    paint(set); if (edge) outline(w, h, c, new Float32Array(w * h));
    p = { cv: toCanvas(w, h, c), w, h, ax, ay }; pics.set(key, p); return p;
  }
  function solid(key, w, h, ax, ay, build) { // a picture made from solids
    let p = pics.get(key); if (p) return p;
    const t = target(w, h, 0, 0); build(ax, ay); outline(w, h, t.c, t.z); p = { cv: toCanvas(w, h, t.c), w, h, ax, ay }; pics.set(key, p); return p;
  }
  function mirror(p) { if (!p.fl) { const cv = document.createElement('canvas'); cv.width = p.w; cv.height = p.h; const c = cv.getContext('2d'); c.translate(p.w, 0); c.scale(-1, 1); c.drawImage(p.cv, 0, 0); p.fl = cv; } return p.fl; }
  function put(p, x, y, z = 0, flip = false) { // stand a picture on the map (tiles), z art pixels above the ground
    const X = Math.round(CX + x * S - (flip ? p.w - p.ax : p.ax) * Q), Y = Math.round(CY + y * S - (p.ay + z) * Q);
    if (X > W || Y > H || X + p.w * Q < 0 || Y + p.h * Q < 0) return;
    ctx.drawImage(flip ? mirror(p) : p.cv, X, Y, Math.ceil(p.w * Q), Math.ceil(p.h * Q));
  }
  const rect = (set, x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
  const ln = (set, x0, y0, x1, y1, c) => { const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))); for (let k = 0; k <= n; k++) set(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, c); };
  const rows = (set, x, y, list, pal) => list.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] !== '.' && r[i] !== ' ') set(x + i, y + j, pal[r[i]]); });

  // ---- people of the towns ----
  const CLOTH = [0x2f5d8a, 0x6b8e3d, 0xb08a4a, 0x8a4a6b, 0xa8442f, 0x4a6a6a, 0x7a5a38, 0xc8b48a, 0x54407a, 0x3a3a40], HAIR = [0x3a2a1c, 0x6b4a2a, 0xb08a4a, 0x24201e, 0x8a8078];
  function person(v, step) { // 40 looks: man, woman in a skirt, hooded monk, hat, child, sack carrier, basket, guard
    return pic('p' + v + step, 11, 13, 5, 11, (set) => {
      const k = v % 8, c = CLOTH[(v * 7 + (v >> 3)) % CLOTH.length], d = mul(c, 0.75), sk = [0xf0d2a8, 0xd9b084, 0xb98a62][v % 3], hr = HAIR[(v * 3) % 5], y = k === 4 ? 2 : 0;
      if (k === 1) { rect(set, 4, 6, 3, 2, c); rect(set, 3, 8, 5, 3, d); set(4 + step, 11, 0x3a2a1c); } else { set(4, 9 + (step ? 1 : 0), 0x4a3a2a); set(4, 10, step ? 0x4a3a2a : 0x2a2018); set(6, 9, 0x4a3a2a); set(6, step ? 10 : 9, 0x2a2018); set(step ? 4 : 6, 11, 0x2a2018); rect(set, 4, 5 + y, 3, 4 - y, c); set(3, 6 + y, d); set(7, 6 + y, d); set(3, 7 + y, sk); set(7, 7 + y, sk); }
      rect(set, 4, 2 + y, 3, 3, sk); rect(set, 4, 1 + y, 3, 1, hr); set(4, 2 + y, hr);
      if (k === 2) { rect(set, 3, 1, 5, 3, d); rect(set, 5, 3, 2, 2, sk); rect(set, 3, 5, 5, 5, d); }
      if (k === 3) { rect(set, 3, 1, 5, 1, 0x6b4a2a); rect(set, 4, 0, 3, 1, 0x7d5a34); }
      if (k === 5) { rect(set, 1, 2, 4, 3, 0xc8b48a); } if (k === 6) { rect(set, 7, 6, 3, 2, 0x9b7443); set(8, 5, 0xc8503a); }
      if (k === 7) { rect(set, 4, 1, 3, 2, 0xb8c0c8); ln(set, 8, 0, 8, 10, 0x7a5a38); set(8, 0, 0xe0e4e8); }
    }, true, MAN);
  }
  const worker = (step) => pic('work' + step, 14, 14, 6, 12, (set) => { rect(set, 5, 6, 3, 4, 0x7a6a48); set(5, 10, 0x3a2a1c); set(7, 10, 0x3a2a1c); set(5, 11, 0x3a2a1c); set(7, 11, 0x3a2a1c); rect(set, 5, 3, 3, 3, 0xe8c79a); rect(set, 5, 2, 3, 1, 0xb08a4a); if (step) { ln(set, 8, 7, 11, 10, 0x7a5a38); ln(set, 10, 11, 12, 9, 0x9aa2aa); } else { ln(set, 7, 6, 9, 1, 0x7a5a38); ln(set, 7, 0, 11, 1, 0x9aa2aa); } }, true, MAN);
  const cart = (cargo, vw) => { const key = 'car' + cargo + vw; let p = pics.get(key); if (p) return p; const sp = spriteCanvas('car_' + cargo + '_' + vw), cv = document.createElement('canvas'); cv.width = sp.w; cv.height = sp.h; cv.getContext('2d').drawImage(sp.cv, 0, 0); p = { cv, w: sp.w, h: sp.h, ax: sp.w >> 1, ay: sp.h - 3 }; pics.set(key, p); return p; };

  // ---- animals ----
  const PETS = {
    deer: [['..k.k.......', '..kkk.......', '..bb........', '.nbb........', '...bbbbbbbb.', '...bbbbbbbbw', '...bbbbbbbb.', '...wwbbbbww.', '...b.b..b.b.', '...d.d..d.d.'], { b: 0xa8743e, w: 0xe8dcc0, k: 0x6b4a2a, n: 0x2a2018, d: 0x5a3e22 }],
    rabbit: [['.w....', '.ww...', 'nbbbb.', '.bbbbw', '.b..b.'], { b: 0xa89a84, w: 0xe8e0d0, n: 0x2a2018 }],
    fox: [['.o.o......', 'nooo....oo', '.wooooooow', '..wooooo..', '..d.d.d...'], { o: 0xc8662a, w: 0xf0e6d4, n: 0x201814, d: 0x3a2a1c }],
    boar: [['..kkkkkk..', '.bbbbbbbb.', 'nbbbbbbbbb', 'wbbbbbbbb.', '..d.d.d.d.'], { b: 0x5a4636, k: 0x3a2c22, n: 0x8a6a5a, w: 0xf0e8d8, d: 0x2a2018 }],
    bear: [['.bb.........', 'bbbb.bbbbb..', 'nbbbbbbbbbb.', '.bbbbbbbbbb.', '...bbbbbbbb.', '...bbb..bbb.', '...dd...dd..'], { b: 0x5d4028, n: 0x241812, d: 0x3a2818 }],
    cow: [['h.h..........', 'www.bwwwwbb..', 'nwwwwwbbwwbb.', '.wwwwbbbwwww.', '....wwwwwwwt.', '....w.w..w.w.', '....d.d..d.d.'], { w: 0xf0e8d8, b: 0x4a3424, h: 0xd8c8a0, n: 0xd89a8a, t: 0xf0b8b0, d: 0x2a2018 }],
    ox: [['h.h..........', 'bbb.bbbbbbb..', 'nbbbbbbbbbbb.', '.bbbbbbbbbbb.', '....bbbbbbbb.', '....b.b..b.b.', '....d.d..d.d.'], { b: 0x9a6236, h: 0xe0d0a8, n: 0xc89a7a, d: 0x2a2018 }],
    sheep: [['...wwwww..', 'kkwwwwwww.', 'kkwwwwwww.', '..wwwwww..', '..k.k.k...'], { w: 0xf2eee2, k: 0x3a322c }],
    goat: [['h.........', 'ww.wwwww..', 'wwwwwwwww.', '.w.wwwww..', '...k.k.k..'], { w: 0xd8cbb4, h: 0x6b5a44, k: 0x4a3a2c }],
    horse: [['..bb.........', '.bbbk........', 'nbbbkbbbbbbk.', '...bbbbbbbbbk', '...bbbbbbbbbk', '...bb.....bbk', '...b.b...b.b.', '...d.d...d.d.'], { b: 0x8a5a34, k: 0x3a2618, n: 0x2a1c14, d: 0x2a1c14 }],
    camel: [['.bb..........', 'nbbb..bb.....', '...b.bbbb....', '...bbbbbbbb..', '....bbbbbbbb.', '....bbbbbbb..', '....b.b.b.b..', '....d.d.d.d..'], { b: 0xc89a5a, n: 0x6b4a2a, d: 0x8a6438 }],
    pig: [['.pppppp.', 'npppppppt', '.ppppppp', '.d.d.d..'], { p: 0xe8a898, n: 0xc87868, t: 0xe8a898, d: 0xb87868 }],
    hen: [['r...', 'yww.', '.www', '..y.'], { r: 0xd03a2a, w: 0xf0e8d8, y: 0xe0a030 }],
    dog: [['bb....b', 'nbbbbb.', '.bbbbb.', '.b.b.b.'], { b: 0x7a5636, n: 0x241812 }],
    wolf: [['.g........', 'gggg....gg', 'nggggggggg', '..wgggggg.', '..g.g.g.g.'], { g: 0x7d7f84, w: 0xc8c8c8, n: 0x1c1c20 }],
  };
  function beast(kind, step) { const [r, pal] = PETS[kind], w = r[0].length + 3, h = r.length + 2; return pic('a' + kind + step, w, h, w >> 1, h - 2, (set) => rows(set, 1, 1, step ? r.slice(0, -2).concat(r.slice(-2).map(l => '.' + l.slice(0, -1))) : r, pal), true, BEAST); }
  // where a roaming thing is now: it walks from spot to spot and rests (spots from its own hash)
  function roam(seed, now, r, rest = 0.55) { const T = 9000 + h2(seed, 1) * 9000, u = now / T + h2(seed, 2) * 50, k = Math.floor(u), f = Math.min(1, (u - k) / (1 - rest)), a = [h2(seed, k, 5) - 0.5, h2(seed, k, 6) - 0.5], b = [h2(seed, k + 1, 5) - 0.5, h2(seed, k + 1, 6) - 0.5]; return { x: (a[0] + (b[0] - a[0]) * f) * r, y: (a[1] + (b[1] - a[1]) * f) * r, go: f < 1, left: b[0] < a[0] }; }

  function animals(now) {
    const N = world.size, farms = TownPlan.farmland(), built = builtTiles(), st = Math.floor(now / 180);
    for (let y = Math.max(0, Math.floor(Y0) - 1); y <= Math.min(N - 1, Y1 + 1); y++) for (let x = Math.max(0, Math.floor(X0) - 1); x <= Math.min(N - 1, X1 + 1); x++) {
      const i = y * N + x, t = world.tiles[y][x], r = h2(i, 31); if (t <= T.SHALLOW || built.has(i) || world.river[i]) continue;
      let kind = null, n = 1; const f = farms.get(i);
      if (f) { const field = Farm.kindAt((x + 0.5) * A, (y + 0.5) * A); if (field === 'pasture') { if (r < 0.8) { kind = ['cow', 'sheep', 'cow', 'horse', 'sheep', 'goat'][(r * 7.5) | 0] || 'cow'; n = kind === 'sheep' ? 6 : 3; } } else if (field && r < 0.3) { for (let q = 0; q < 2; q++) { const m = roam(i * 7 + q, now, 0.8, 0.8), X = x + 0.5 + m.x, Y = y + 0.5 + m.y; if (TownGround.river(X * A, Y * A, 4)) continue; put(m.go ? person((i + q) % 8 === 7 ? 3 : (i + q) % 40, st & 1) : worker(st >> 2 & 1), X, Y, 0, m.left); } continue; } else if (field === 'strip' && r < 0.36) kind = 'ox'; }
      else if (t === T.FOREST) { if (r < 0.1) { kind = 'deer'; n = 3; } else if (r < 0.15) kind = 'rabbit', n = 2; else if (r < 0.18) kind = 'fox'; else if (r < 0.215) kind = 'boar', n = 2; else if (r < 0.225) kind = 'bear'; else if (r < 0.24) kind = 'wolf', n = 3; }
      else if (t === T.PLAIN) { if (r < 0.03) kind = 'horse', n = 3; else if (r < 0.05) kind = 'sheep', n = 5; else if (r < 0.09) kind = 'rabbit', n = 2; else if (r < 0.1) kind = 'deer', n = 2; }
      else if (t === T.DESERT) { if (r < 0.02) kind = 'camel', n = 3; } else if (t === T.MOUNTAIN) { if (r < 0.05) kind = 'goat', n = 3; } else if (t === T.SNOW && r < 0.02) kind = 'wolf', n = 3;
      if (!kind) continue;
      for (let q = 0; q < n; q++) { const m = roam(i * 7 + q, now, 1.3), X = x + 0.5 + (h2(i, q, 8) - 0.5) * 0.9 + m.x * 0.6, Y = y + 0.5 + (h2(i, q, 9) - 0.5) * 0.9 + m.y * 0.6; if (TownGround.wetness(X * A, Y * A) > 0.2 || TownGround.river(X * A, Y * A, 4) || (f && kind !== 'ox' && Farm.kindAt(X * A, Y * A) !== 'pasture')) continue; const hop = kind === 'rabbit' && m.go ? Math.abs(Math.sin(now / 120 + q)) * 3 : 0; put(beast(kind, m.go ? st & 1 : 0), X, Y, hop, !m.left); }
    }
  }

  // ---- streets: townsfolk, dogs and carts ----
  const plans = [];
  function townsfolk(now) {
    const st = Math.floor(now / 160);
    for (const p of plans) {
      const c = p.c, busy = c.size < 6 ? 1 : 2 + Math.floor(c.size / 26), siege = castleBesieged(state, c);
      for (const w of p.walks) {
        if (w.k >= c.size) continue; const m = w.pts[w.pts.length >> 1]; if (!seen(m[0] / A, m[1] / A, 6)) continue;
        for (let q = 0; q < (siege ? 1 : busy); q++) {
          const sd = w.sd * 13 + q, wheel = sd % 17 === 5, sp = wheel ? 9 : 7 + h2(sd, 1) * 6, u = ((now / 1000 * sp / w.len + h2(sd, 2) * 2) % 2), back = u > 1, f = (back ? 2 - u : u) * (w.pts.length - 1), i = Math.min(w.pts.length - 2, f | 0), a = w.pts[i], b = w.pts[i + 1], g = f - i, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, off = wheel ? 0 : (h2(sd, 3) - 0.5) * 7;
          const X = (a[0] + dx * g - dy / l * off) / A, Y = (a[1] + dy * g + dx / l * off) / A; if (!seen(X, Y)) continue; const left = back ? dx > 0 : dx < 0;
          if (wheel) { const oct = (Math.round(Math.atan2(back ? -dy : dy, back ? -dx : dx) / (Math.PI / 4)) + 8) & 7; put(cart(CARAVAN_CARGO[sd % 8], CARAVAN_VIEW[oct]), X, Y, 0, oct >= 3 && oct <= 5); } else if (sd % 23 === 4) put(beast(['dog', 'hen', 'pig'][sd % 3], st & 1), X, Y, 0, !left); else put(person(sd % 40, st + sd & 1), X, Y, 0, left);
        }
      }
      const z = p.plaza; if (!siege && seen(z.x / A, z.y / A, 1)) for (let q = 0; q < Math.min(22, 3 + c.size / 4); q++) { const m = roam(p.seed + q * 91, now, 0.75, 0.7), X = z.x / A + m.x * 1.15, Y = z.y / A + m.y * 0.75; put(person((q * 11 + p.seed & 63) % 40, m.go ? st & 1 : 0), X, Y, 0, m.left); }
    }
  }
  function caravans(now) {
    for (const car of state.caravans) {
      const n = car.route.path.length - 1, u = clamp(car.idx + car.dir * car.acc, 0, n); let e = ease.get(car); if (!e) ease.set(car, e = { u, t: now }); e.u += (u - e.u) * Math.min(1, (now - e.t) / 400); if (Math.abs(u - e.u) > 3) e.u = u; e.t = now;
      const cv = routeCurve(car.route), a = routePoint(cv, clamp(e.u, 0, n)); if (!seen(a[0], a[1])) continue; const b = routePoint(cv, clamp(e.u + car.dir * 0.35, 0, n)), oct = (Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4)) + 8) & 7;
      for (let k = 0; k < 3; k++) { const q = routePoint(cv, clamp(e.u - car.dir * k * 0.42, 0, n)); put(cart(caravanCargo(car), CARAVAN_VIEW[oct]), q[0], q[1], 0, oct >= 3 && oct <= 5); }
      const g = routePoint(cv, clamp(e.u + car.dir * 0.4, 0, n)); put(person(7, Math.floor(now / 160) & 1), g[0], g[1] + 0.04, 0, b[0] < a[0]);
    }
    for (const r of state.routes) { if (roadDone(r)) continue; const n = r.path.length, l = Math.floor(r.laid), cv = routeCurve(r); for (const u of [Math.ceil(l / 2) - 0.3, n - 1 - Math.floor(l / 2) + 0.3]) { if (u < 0 || u > n - 1) continue; const q = routePoint(cv, u); if (seen(q[0], q[1])) for (let k = 0; k < 4; k++) put(worker(Math.floor(now / 300 + k * 0.4) & 1), q[0] + (h2(k, 1) - 0.5) * 0.4, q[1] + (h2(k, 2) - 0.5) * 0.3, 0, k & 1); } }
  }
  const ease = new WeakMap();

  // ---- soldiers. pose: 0/1 marching, 2/3 fighting, 4 fallen ----
  const STEEL = 0xc2cad2, WOOD = 0x7a5a38;
  function soldier(kind, col, pose) {
    const key = 's' + kind + col + '_' + pose;
    if (kind === 'horse') return pic(key, 32, 30, 14, 27, (set) => {
      const b = [0x7a4e2c, 0x4a3626, 0xa89a88][col % 3], d = mul(b, 0.7), g = pose & 1; if (pose === 4) { rect(set, 6, 23, 14, 4, b); ln(set, 20, 23, 24, 26, b); rect(set, 9, 21, 5, 3, col); return; }
      rect(set, 8, 15, 12, 5, b); rect(set, 8, 15, 9, 4, mul(col, 0.85)); rect(set, 18, 12, 3, 5, b); rect(set, 20, 10, 4, 3, b); set(23, 12, d); set(19, 11, d); ln(set, 7, 15, 5, 20, d); for (const [x, o] of [[8, g ? -1 : 1], [11, g ? 1 : 0], [16, g ? 2 : -1], [19, g ? 1 : 2]]) ln(set, x, 20, x + o, 26, d);
      rect(set, 12, 8, 4, 7, col); rect(set, 12, 4, 4, 4, STEEL); set(15, 6, 0x2a2420); set(13, 3, col); set(12, 2, col); rect(set, 15, 14, 2, 4, 0x4a3a2a); if (pose > 1) ln(set, 11, 12, 31, 11 + g, WOOD); else ln(set, 17, 14, 21, 0, WOOD); if (pose > 1) set(31, 11 + g, 0xf0f4f8); else set(21, 0, 0xf0f4f8);
    }, true, MAN + 0.04);
    return pic(key, 27, 28, 11, 25, (set) => {
      const g = pose & 1, f = pose === 2 || pose === 3, d = mul(col, 0.72), sk = 0xe8c79a, X = f && g ? 11 : 10;
      if (pose === 4) { rect(set, 6, 23, 5, 3, col); rect(set, 11, 23, 3, 2, sk); rect(set, 3, 24, 3, 2, 0x3a2e24); rect(set, 13, 22, 2, 3, STEEL); ln(set, 5, 21, 17, 20, WOOD); rect(set, 7, 26, 4, 1, 0x7a1f1f); return; }
      ln(set, X, 21, X - (g ? 1 : 0), 24, 0x4a3e34); ln(set, X + 2, 21, X + 2 + (g ? 1 : 0), 24, 0x3a2e24); rect(set, X - 1, 16, 5, 5, col); rect(set, X - 1, 16, 1, 5, d); rect(set, X, 18, 3, 1, 0x4a3a2a); rect(set, X, 12, 3, 4, sk);
      const helm = () => { rect(set, X, 11, 4, 3, STEEL); set(X + 3, 14, 0x9aa2aa); set(X, 10, 0xe8ecf0); };
      if (kind === 'shield') { helm(); rect(set, X + 3, 15, 4, 6, col); rect(set, X + 4, 21, 2, 1, col); rect(set, X + 4, 15, 1, 6, 0xf0e8d0); rect(set, X + 3, 17, 4, 1, 0xf0e8d0); if (f) ln(set, X, 16, X + (g ? 9 : 2), g ? 13 : 8, 0xe4ebf2); else ln(set, X - 1, 18, X - 3, 11, 0xe4ebf2); }
      else if (kind === 'pike') { helm(); if (f) { ln(set, X - 4, 18, 26, 15 + g, WOOD); set(26, 15 + g, 0xf4f8fc); set(25, 15 + g, 0xf4f8fc); } else { ln(set, X + 4, 23, X + 5, 2, WOOD); set(X + 5, 1, 0xf4f8fc); set(X + 5, 0, 0xf4f8fc); } }
      else if (kind === 'sword') { helm(); rect(set, X - 1, 10, 2, 2, col); if (f) ln(set, X + 3, 17, X + (g ? 10 : 4), g ? 16 : 8, 0xe4ebf2); else ln(set, X + 4, 19, X + 6, 12, 0xe4ebf2); rect(set, X - 3, 16, 2, 4, 0x8a5a30); }
      else if (kind === 'axe') { rect(set, X, 11, 4, 2, 0x6b4a2a); if (f) { ln(set, X + 3, 17, X + 8, g ? 17 : 9, WOOD); rect(set, X + 7, g ? 15 : 7, 2, 4, 0xd8e0e8); } else { ln(set, X + 4, 21, X + 5, 11, WOOD); rect(set, X + 5, 11, 2, 3, 0xd8e0e8); } }
      else if (kind === 'bow') { rect(set, X - 1, 11, 4, 2, d); set(X - 1, 13, d); for (let k = -4; k <= 4; k++) set(X + 6 - Math.abs(k) * 0.55, 17 + k, WOOD); ln(set, X + 4, 13, f && !g ? X + 2 : X + 4, 17, 0xe8e0d0); ln(set, f && !g ? X + 2 : X + 4, 17, X + 4, 21, 0xe8e0d0); rect(set, X - 3, 14, 2, 5, 0x6b4a2a); set(X - 3, 13, 0xf0f0f0); }
      else if (kind === 'gun') { rect(set, X - 2, 12, 7, 1, 0x2e2822); rect(set, X, 10, 3, 2, 0x3a322a); set(X - 1, 10, 0xe8e0d0); if (f) { ln(set, X, 17, X + 11, 16, 0x5a4a3a); ln(set, X + 5, 15, X + 12, 15, 0x9aa2aa); } else ln(set, X + 4, 20, X - 2, 8, 0x8a929a); ln(set, X - 1, 16, X + 3, 20, 0xe8dcc0); }
      else if (kind === 'officer') { helm(); set(X, 9, 0xe04a3a); set(X - 1, 8, 0xe04a3a); set(X - 2, 9, 0xe04a3a); rect(set, X - 3, 16, 2, 6, d); if (f) ln(set, X + 3, 16, X + 9, 9, 0xe4ebf2); else ln(set, X + 4, 18, X + 7, 14, 0xe4ebf2); rect(set, X, 17, 3, 1, 0xe8c04a); }
      else if (kind === 'drum') { rect(set, X, 11, 3, 1, 0x2e2822); rect(set, X + 2, 17, 5, 4, 0xe8dcc0); rect(set, X + 2, 18, 5, 2, col); ln(set, X + 3, 15 + g, X + 5, 16, WOOD); }
      else if (kind === 'banner') { helm(); ln(set, X + 4, 22, X + 4, 0, 0x5a4028); for (let j = 0; j < 8; j++) for (let k = 0; k < 11; k++) set(X + 5 + k, 1 + j + (k > 4 + g * 2 ? 1 : 0), k === 5 || j === 3 ? 0xf4ecd4 : col); set(X + 4, 0, 0xe8c04a); }
    }, true, MAN);
  }
  const cannon = (k) => solid('can' + k, 46, 40, 23, 24, (x, y) => { const f = frame(x, y, k * TAU / 16); for (const s of [-4.5, 4.5]) { drumY(f, s, 4.2); } box(f, -11, -2, 2, 2, 1.5, 4, 0x7a5a38, 0x8d6a44); line(pt(f, -4, 0, 5), pt(f, 11, 0, 7), 0x3a3e44, 4); line(pt(f, 9, 0, 7), pt(f, 11, 0, 7.4), 0x5a6068, 4); });
  const drumY = (f, s, r) => { for (let a = 0; a < 6.28; a += 0.3) dot(...pt(f, Math.cos(a) * r, s, r + Math.sin(a) * r).slice(0, 3), 0x5a4028, 2); for (let a = 0; a < 3.1; a += 0.785) line(pt(f, Math.cos(a) * r, s, r + Math.sin(a) * r), pt(f, -Math.cos(a) * r, s, r - Math.sin(a) * r), 0x8a6a45); };
  function engine(kind, k, arm) { // siege engines, heading k of 16
    return solid('eng' + kind + k + arm, 84, 100, 42, 72, (x, y) => {
      const f = frame(x, y, k * TAU / 16), P = MAT.stripes(0x8d6a44, 0x7a5a38, 3); for (const u of [-13, 13]) for (const s of [-8, 8]) drumY({ ...f, x: pt(f, u, 0, 0)[0], y: pt(f, u, 0, 0)[1] }, s, 4);
      if (kind === 'ram') { box(f, -18, -7, 18, 7, 4, 6, P, P); line(pt(f, -16 + arm * 8, 0, 10), pt(f, 26 + arm * 8, 0, 10), 0x6b4b2c, 4); dot(...pt(f, 27 + arm * 8, 0, 10).slice(0, 3), 0x5a6068, 6); for (const u of [-15, 0, 15]) for (const s of [-7, 7]) line(pt(f, u, s, 5), pt(f, u, s, 18), 0x5a4028, 2); gable(f, -18, -8, 18, 8, 18, 9, 2, (u, v) => (v < 1.5 ? 0xd8c090 : Math.floor(u) % 10 === 0 || Math.floor(v) % 6 === 5 ? 0x5e4630 : h2(Math.floor(u / 10), Math.floor(v / 6), 5) < 0.4 ? 0xb08a5a : 0x967048), 0x6b4b2c); }
      else if (kind === 'cat') { for (const v of [-7, 7]) box(f, -19, v - 1.5, 19, v + 1.5, 4, 7, 0x9b7443, 0xb98f58); for (const u of [-17, -2, 16]) box(f, u - 1.5, -7, u + 1.5, 7, 4, 7, 0x8d6a44, 0xa97b45); line(pt(f, -17, -9, 8), pt(f, -17, 9, 8), 0xd8d0bd, 2); for (const s of [-7, 7]) { line(pt(f, -4, s, 6), pt(f, 2, s, 26), 0x5a4028, 3); line(pt(f, 10, s, 6), pt(f, 2, s, 26), 0x5a4028, 3); } line(pt(f, 2, -7, 25), pt(f, 2, 7, 25), 0x5a4028, 3); const e = arm ? [10, 48] : [-27, 12]; line(pt(f, 5, 0, 20), pt(f, e[0], 0, e[1]), 0x9b7443, 3); drum(frame(...pt(f, e[0], 0, 0).slice(0, 2)), 0, 0, 3, 4, 8, e[1], e[1] + 3, 0x5a4028, arm ? 0x3a2a1c : 0x8a8478); }
      else if (kind === 'bal') { box(f, -14, -3, 14, 3, 7, 10, P, P); line(pt(f, 8, 0, 11), pt(f, 2, -15, 13), 0x5a4028, 3); line(pt(f, 8, 0, 11), pt(f, 2, 15, 13), 0x5a4028, 3); line(pt(f, 2, -15, 13), pt(f, arm ? 4 : -12, 0, 12), 0xe8e0c8); line(pt(f, 2, 15, 13), pt(f, arm ? 4 : -12, 0, 12), 0xe8e0c8); if (!arm) line(pt(f, -12, 0, 12), pt(f, 18, 0, 13), 0xd8dce0); }
      else { const wl = (u, v) => (v % 10 < 1.6 ? 0x4a3422 : v % 10 > 4 && v % 10 < 7 && Math.abs((u % 7) - 3.5) < 1.1 ? 0x1d1713 : v % 20 > 10 ? (Math.floor(u) % 5 ? 0xb08a5a : 0x8d6a44) : (Math.floor(u + 2) % 6 ? 0x9a7a54 : 0x7a5a38)); box(f, -10, -9, 10, 9, 4, 40, wl, 0x7a5a38); for (const [a, b, c, d] of [[-10, -9, 10, -7], [-10, 7, 10, 9], [-10, -9, -8, 9]]) box(f, a, b, c, d, 40, 45, 0x9a7a54, 0xb98f58); poly([pt(f, 10, -8, 40, 0, 0), pt(f, 10, 8, 40, 16, 0), pt(f, 19, 8, 50, 16, 14), pt(f, 19, -8, 50, 0, 14)], P); } // the siege tower
    });
  }
  const head16 = (dx, dy) => ((Math.round(Math.atan2(dy, dx) / (TAU / 16)) % 16) + 16) % 16;
  const puffs = [3, 5, 7, 9].map((r, k) => () => pic('puff' + k, r * 2 + 2, r * 2 + 2, r + 1, r + 1, (set) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y < r * r * (0.75 + h2(x >> 1, y >> 1, k) * 0.3)) set(x + r + 1, y + r + 1, x + y < -r * 0.4 ? 0xf0eee8 : x + y < r * 0.5 ? 0xd6d3cc : 0xaeaaa4); }, false));
  const darkPuff = [3, 5, 7, 9].map((r, k) => () => pic('dpuff' + k, r * 2 + 2, r * 2 + 2, r + 1, r + 1, (set) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y < r * r * (0.75 + h2(x >> 1, y >> 1, k) * 0.3)) set(x + r + 1, y + r + 1, x + y < -r * 0.4 ? 0x8d8983 : x + y < r * 0.5 ? 0x67635e : 0x4a4642); }, false));
  const flash = () => pic('flash', 11, 9, 1, 4, (set) => { for (let k = 0; k < 9; k++) { const h = [3, 3, 2, 2, 1, 1, 1, 0, 0][k]; for (let j = -h; j <= h; j++) set(1 + k, 4 + j, Math.abs(j) < h * 0.6 || k < 3 ? 0xfff6c8 : 0xffa52e); } }, false);
  function smoke(x, y, z, u, list = puffs, big = 3) { if (u < 0 || u > 1) return; ctx.globalAlpha = 0.75 * (1 - u); put(list[Math.min(big, Math.floor(u * 4))](), x + u * 0.12, y, z + u * 16); ctx.globalAlpha = 1; }
  const arrow = (k) => pic('arr' + k, 13, 13, 6, 6, (set) => { const a = k * TAU / 16; ln(set, 6 - Math.cos(a) * 4, 6 - Math.sin(a) * 4, 6 + Math.cos(a) * 4, 6 + Math.sin(a) * 4, 0x4a3420); set(6 + Math.cos(a) * 5, 6 + Math.sin(a) * 5, 0xe8eef4); set(6 - Math.cos(a) * 4, 6 - Math.sin(a) * 4, 0xf4f0e8); }, false);
  function shoot(x0, y0, x1, y1, z0, u, hi, stone) { // something flying from here to there, u = 0..1
    if (u <= 0 || u >= 1) return; const z = z0 * (1 - u) + Math.sin(Math.PI * u) * hi, dz = -z0 + Math.PI * Math.cos(Math.PI * u) * hi, x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
    if (stone) put(pic('ball' + stone, 8, 8, 4, 4, (set) => { for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) if (j * j + k * k <= stone) set(4 + k, 4 + j, j + k < 0 ? 0x8a8680 : 0x3a3836); }), x, y, z); else put(arrow(head16((x1 - x0) * A, (y1 - y0) * A - dz)), x, y, z);
  }
  const inRiver = (x, y) => TownGround.river(x * A, y * A, 0) && !(state.bridgeTiles && state.bridgeTiles.has((y | 0) * world.size + (x | 0)));
  let crowd = 1; // fewer soldiers per army when very many armies are in view
  const MIXES = [['shield', 'pike', 'pike', 'gun', 'bow', 'sword'], ['pike', 'shield', 'axe', 'bow', 'gun', 'sword'], ['shield', 'sword', 'pike', 'gun', 'gun', 'bow']];
  function armies(now) {
    const list = [], jobs = []; let vis = 0;
    for (const a of state.corps) {
      if (a.vx === undefined) { a.vx = a.x; a.vy = a.y; a.vt = now; } const k = 1 - Math.exp(-Math.min(250, now - a.vt) / 400); a.vt = now;
      a.vx += (a.x - a.vx) * k; a.vy += (a.y - a.vy) * k; const l0 = Math.hypot(a.fx, a.fy) || 1, tx = a.fx / l0, ty = a.fy / l0; if (a.vfx === undefined) { a.vfx = tx; a.vfy = ty; } a.vfx += (tx - a.vfx) * k; a.vfy += (ty - a.vfy) * k; const lf = Math.hypot(a.vfx, a.vfy); if (lf < 0.2) { a.vfx = tx; a.vfy = ty; } else { a.vfx /= lf; a.vfy /= lf; }
      if (a.vtr === undefined) a.vtr = a.troops; a.vtr += (a.troops - a.vtr) * k; if (!seen(a.vx, a.vy, 5)) continue; list.push(a); vis += Math.min(500, Math.sqrt(a.vtr) * 12);
    }
    crowd = Math.ceil(Math.min(1, (S < TOWN_ZOOM ? 1800 : 2800) / Math.max(1, vis)) * 8) / 8; // in steps, so that ranks do not reform with every nudge of the camera
    for (const a of list.sort((p, q) => p.vy - q.vy)) army(a, now, jobs);
    return jobs;
  }
  // Every man walks by himself: his place in the ranks is only where he wants to be. He follows it like a weight on a spring, some men
  // quick and some slow, stands a little off it, shifts now and then, and his legs move with the ground he really covers.
  const MEN = 740, MF = 7, walkers = new WeakMap(); // per man: x, y, speed x, speed y, steps walked, faces left, known
  function walker(a, now) { let w = walkers.get(a); if (!w) walkers.set(a, w = { m: new Float32Array(MEN * MF), t: now, dt: 0 }); const gap = now - w.t; w.dt = clamp(gap / 1000, 0, 0.25); if (gap > 1500) w.m.fill(0); w.t = now; return w; }
  function walk(w, a, i, tx, ty, now, left, o) { // o: loose = how far off his place, every = ms between shifts, w0/w1 = slowest and quickest follower, far = longest lag
    const m = w.m, k = i * MF, h = h2(a.id, i, 21), g = h2(a.id, i, 22), ep = Math.floor(now / (o.every * (0.6 + g)) + h * 9);
    tx += ((h2(a.id, i, 23) - 0.5) + (h2(i, ep, 24) - 0.5) * 0.8) * o.loose; ty += ((h2(a.id, i, 25) - 0.5) + (h2(i, ep, 26) - 0.5) * 0.8) * o.loose;
    if (!m[k + 6]) { m[k] = tx; m[k + 1] = ty; m[k + 2] = m[k + 3] = 0; m[k + 4] = h * 8; m[k + 5] = left ? 1 : 0; m[k + 6] = 1; return k; }
    const f = o.w0 + (o.w1 - o.w0) * g, dt = w.dt, e = Math.exp(-f * dt), x0 = m[k], y0 = m[k + 1];
    for (let j = 0; j < 2; j++) { const t = j ? ty : tx, d = m[k + j] - t, q = (m[k + 2 + j] + f * d) * dt; m[k + 2 + j] = (m[k + 2 + j] - f * q) * e; m[k + j] = t + (d + q) * e; } // critically damped spring, exact for any frame time
    const dx = m[k] - tx, dy = m[k + 1] - ty, l = Math.hypot(dx, dy), far = o.far * (0.5 + h); if (l > far) { m[k] = tx + dx / l * far; m[k + 1] = ty + dy / l * far; }
    const v = Math.hypot(m[k] - x0, m[k + 1] - y0); m[k + 4] = (m[k + 4] + Math.min(v / (0.045 + g * 0.015), dt * (6 + h * 3))) % 1024; // steps, never a blur of legs
    const vx = m[k + 2]; if (Math.abs(vx) > 0.25 && !o.hold) m[k + 5] = vx < 0 ? 1 : 0; else if (h2(i, ep, 27) < 0.5 || o.hold) m[k + 5] = left ? 1 : 0;
    return k;
  }
  function army(a, now, late) {
    const col = colOf(a.nation), fx = a.vfx, fy = a.vfy, nx = -fy, ny = fx, fight = a.fight, moving = Math.hypot(a.x - a.vx, a.y - a.vy) > 0.05, line = a.front && a.mode === 'march' && !a.sortie && a.nx !== undefined, mixr = MIXES[a.nation % 3], left = fx < -0.05 || (Math.abs(fx) <= 0.05 && a.id & 1);
    const total = Math.round(clamp(Math.sqrt(a.vtr) * 12, 14, 500) * crowd), G = 5.2 / A, D = 6.4 / A; let width = 11 * G, shift = 0;
    if (line || fight) { const want = line ? a.front * clamp(a.vtr / Math.max(a.vtr, a.peak || a.vtr), 0.15, 1) : 2.2, rm = lineRoom(a.vx, a.vy, nx, ny, want / 2, a.nation, a.enemy ?? -1); width = Math.max(1, rm[0] + rm[1]); shift = (rm[1] - rm[0]) / 2; }
    const cols = Math.max(4, Math.min(Math.round(width / G), Math.ceil(total / 3))), gl = line || fight ? Math.min(G * 1.6, width / cols) : G; let ahead = 0;
    if (fight) { const e = fight.a === a ? fight.b : fight.a; ahead = Math.max(0, Math.hypot((e.vx ?? e.x) - a.vx, (e.vy ?? e.y) - a.vy) / 2 - 0.1); fallenField(fight, a, cols * gl, now); }
    const pose = fight ? 2 : 0, all = [], stranded = a.mode === 'stranded'; if (stranded) ctx.globalAlpha = 0.6;
    const at2 = (lat, dep) => [a.vx + nx * (lat + shift) + fx * (dep + ahead), a.vy + ny * (lat + shift) + fy * (dep + ahead)];
    const w = walker(a, now), foot = fight ? { loose: 0.035, every: 900, w0: 4, w1: 10, far: 0.4, hold: true } : moving ? { loose: 0.07, every: 1500, w0: 2.4, w1: 6.5, far: 0.5 } : { loose: line ? 0.035 : 0.055, every: 5200, w0: 2.6, w1: 6, far: 0.5 }, ride = { ...foot, loose: foot.loose * 2, w0: 2.2, w1: 5 }, roll = { loose: 0, every: 9999, w0: 2, w1: 3, far: 0.4, hold: true };
    const add = (i, x, y, kind, hh, r, o) => { const k = walk(w, a, i, x, y, now, left, o); all.push([w.m[k], w.m[k + 1], kind, hh, r, k]); };
    for (let q = 0; q < total; q++) {
      const r = (q / cols) | 0, c = q % cols, inRow = Math.min(cols, total - r * cols), hh = h2(a.id, q), h3 = h2(a.id, q, 2), beat = Math.floor(now / (450 + h3 * 900) + hh * 20), rush = fight && r < 3 ? (h2(q, beat, 28) - 0.45) * 0.2 : 0; // each man steps in and back at his own moments
      const [x, y] = at2((c - (inRow - 1) / 2) * gl, -r * D - (line || fight ? 0 : Math.floor(r / 5) * 0.12) + rush); add(q, x, y, mixr[Math.min(5, line || fight ? r : (r / 2 | 0) % 6)], hh, r, foot);
    }
    const horses = Math.round(Math.min(30, total * 0.12)), half = cols * gl / 2 + 0.2; // cavalry on both wings, in front of a marching column
    for (let q = 0; q < horses; q++) { const s = q & 1 ? 1 : -1, k = q >> 1, [x, y] = line || fight ? at2(s * (half + (k % 4) * 0.2), -(k >> 2) * 0.28 + (fight ? (h2(q, Math.floor(now / (900 + h2(a.id, q, 5) * 900)), 29) - 0.5) * 0.3 : 0)) : at2(((q % 6) - 2.5) * 0.17, 0.35 + ((q / 6) | 0) * 0.3); add(600 + q, x, y, 'horse', h2(a.id, q, 3), 1, ride); }
    const guns = Math.min(8, Math.floor(a.vtr / 220)); for (let q = 0; q < guns; q++) { const [x, y] = at2((q - (guns - 1) / 2) * Math.max(0.42, half * 1.6 / guns), line || fight ? 0.12 - (fight ? 0.7 : 0) : -Math.ceil(total / cols) * D - 0.7 - (q >> 1) * 0.3); add(700 + q, x, y, 'cannon', h2(a.id, q, 4), q, roll); }
    const chiefs = ['banner', 'officer', 'drum', 'banner', 'drum']; for (let q = 0; q < Math.min(5, 1 + (total / 50 | 0)); q++) { const [x, y] = at2((q - 1) * 0.55, 0.14 - (fight ? 0.35 : 0)); add(720 + q, x, y, chiefs[q], 0.3 + q * 0.13, 0, foot); }
    all.sort((p, q) => p[1] - q[1]);
    for (const [x, y, kind, hh, r, k] of all) {
      if (!seen(x, y, 0.5) || TownGround.wetness(x * A, y * A) > 0.5 || (!a.ford && inRiver(x, y))) continue;
      if (kind === 'cannon') { put(cannon(head16(fx, fy)), x, y); if (fight) { const u = (now / 3800 + hh) % 1; if (u < 0.03) late.push(() => put(flash(), x + fx * 0.2, y + fy * 0.2, 7, left)); late.push(() => { smoke(x + fx * 0.22, y + fy * 0.22, 8, u * 2.4); shoot(x + fx * 0.2, y + fy * 0.2, x + fx * 3.4 + nx * (hh - 0.5), y + fy * 3.4 + ny * (hh - 0.5), 8, u * 6, 14, 3); if (u > 0.166 && u < 0.36) put(boom(Math.floor((u - 0.166) * 60), Math.floor(hh * 3)), x + fx * 3.4 + nx * (hh - 0.5), y + fy * 3.4 + ny * (hh - 0.5)); }); } continue; }
      const walks = Math.hypot(w.m[k + 2], w.m[k + 3]) > 0.045, step = Math.floor(w.m[k + 4]) & 1, blow = Math.floor(now / (170 + hh * 150) + hh * 9);
      put(soldier(kind, col, fight ? 2 + (blow & 1 && h2(blow >> 2, r * 31 + (hh * 997 | 0), 30) < 0.75 ? 1 : 0) : walks ? step : 0), x, y, walks && step && !fight ? 1 : 0, w.m[k + 5] > 0);
      if (fight && kind === 'gun') { const u = (now / 2600 + hh) % 1; if (u < 0.04) late.push(() => put(flash(), x + (left ? -0.18 : 0.18), y, 9, left)); if (u < 0.45) late.push(() => smoke(x + (left ? -0.26 : 0.26), y, 9, u * 2.2, puffs, 2)); }
      if (fight && kind === 'bow') { const u = (now / 1900 + hh) % 1; if (u < 0.6) late.push(() => shoot(x, y, x + fx * (1.4 + hh) + nx * (hh - 0.5) * 0.6, y + fy * (1.4 + hh) + ny * (hh - 0.5) * 0.6, 10, u / 0.6, 34)); }
    }
    ctx.globalAlpha = 1;
    if (a.engines) siegeCrew(a, now, late);
    if (SETTINGS.armyCounts) textJobs.push({ size: 15, text: Math.round(a.vtr).toString(), x: CX + a.vx * S, y: CY + (a.vy - 0.65) * S });
  }
  function fallenField(f, a, width, now) { // the dead between the two lines: more of them as the battle goes on
    if (f.a !== a) return; const lost = clamp((f.a0 + f.b0 - f.a.troops - f.b.troops) / Math.max(1, f.a0 + f.b0)), n = Math.round(lost * 150 * crowd) + 4, b = f.b, mx = (a.vx + (b.vx ?? b.x)) / 2, my = (a.vy + (b.vy ?? b.y)) / 2, nx = -a.vfy, ny = a.vfx, ca = colOf(a.nation), cb = colOf(b.nation);
    for (let q = 0; q < n; q++) { const u = (h2(q, a.id, 11) - 0.5) * width, v = (h2(q, a.id, 12) - 0.5) * 1.5, x = mx + nx * u + a.vfx * v, y = my + ny * u + a.vfy * v; if (seen(x, y) && TownGround.wetness(x * A, y * A) < 0.4) put(soldier(q % 9 ? 'pike' : 'horse', v < 0 ? ca : cb, 4), x, y, 0, q & 1); }
  }
  function siegeCrew(a, now, late) {
    let c = null; for (const q of state.cities) if (q.castle && Math.hypot(q.x + 0.5 - a.x, q.y + 0.5 - a.y) < q.castle.R + 9) { c = q; break; }
    const list = []; for (const t of ['cat', 'ram', 'bal']) for (let k = 0; k < Math.min(3, a.engines[t] || 0); k++) list.push(t); if (!list.length) return; if (c && list.length > 1) list.push('tower'); list.push('cat');
    let g = null, tx, ty; if (c) { let bd = 1e9; const P = TownCastle.geo(c).P; c.castle.segs.forEach((s, k) => { if (!s.on || s.hp <= 0) return; const d = Math.hypot(P[k][0] / A - a.vx, P[k][1] / A - a.vy); if (d < bd) { bd = d; g = P[k]; } }); }
    if (g) { tx = g[0] / A; ty = g[1] / A; } else { tx = a.vx + a.vfx * 5; ty = a.vy + a.vfy * 5; } const dx = tx - a.vx, dy = ty - a.vy, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, hd = head16(ux, uy);
    list.forEach((t, k) => { const lat = (k - (list.length - 1) / 2) * 0.95, near = c && (t === 'ram' || t === 'tower') ? Math.max(0.6, l - 0.62) : 0.9, x = a.vx - uy * lat * (near > 1 ? 0.6 : 1) + ux * near, y = a.vy + ux * lat * (near > 1 ? 0.6 : 1) + uy * near, u = (now / 3400 + h2(a.id, k)) % 1; if (!seen(x, y, 2)) return;
      late.push(() => { put(engine(t, hd, t === 'ram' ? (Math.sin(now / 260 + k) > 0 ? 1 : 0) : t === 'tower' ? 0 : u < 0.3 ? 1 : 0), x, y); for (let q = 0; q < 5; q++) put(soldier(['axe', 'shield', 'sword'][q % 3], colOf(a.nation), Math.floor(now / 200 + q) & 1), x - ux * 0.4 + (h2(q, k) - 0.5) * 0.5, y - uy * 0.4 + (h2(q, k, 2) - 0.5) * 0.4, 0, ux < 0);
        if (c && (t === 'cat' || t === 'bal')) { shoot(x, y, tx + (h2(k, 9) - 0.5) * 1.2, ty, t === 'cat' ? 40 : 12, u * 3, t === 'cat' ? 90 : 24, t === 'cat' ? 6 : 0); if (t === 'cat' && u > 0.333 && u < 0.52) put(boom(Math.floor((u - 0.333) * 70), k % 3), tx + (h2(k, 9) - 0.5) * 1.2, ty, 14); } });
    });
  }
  // ---- explosions and fire ----
  const BC = [0xfffbe6, 0xffe88a, 0xffb63e, 0xf07a24, 0xc0441c, 0x7a2c18, 0x5a524c, 0x77706a];
  function boom(f, seed) { f = Math.max(0, Math.min(12, f)); return pic('boom' + f + '_' + seed, 76, 90, 38, 64, (set) => { const t = f / 12; for (let k = 0; k < 13; k++) { const a = h2(k, seed, 1) * TAU, d = h2(k, seed, 2) * 22 * Math.sqrt(t + 0.05), r = (5 + h2(k, seed, 3) * 8) * (t < 0.35 ? 0.5 + t * 1.6 : 1.1 - (t - 0.35) * 0.9), X = 38 + Math.cos(a) * d, Y = 60 + Math.sin(a) * d * 0.6 - t * t * 30 * h2(k, seed, 4); for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const q = Math.hypot(x, y) / r; if (q > 1 || (t > 0.5 && h2(x + 50 | 0, y + 50 | 0, k + f) < (t - 0.5) * 1.7)) continue; set(X + x, Y + y, BC[Math.min(7, Math.floor(t * 6.5 + q * 1.8 + h2(x >> 1, y >> 1, k) * 0.9))]); } } if (t < 0.75) for (let k = 0; k < 14; k++) { const a = h2(k, seed, 5) * TAU, d = t * (20 + h2(k, seed, 6) * 26); set(38 + Math.cos(a) * d, 58 + Math.sin(a) * d * 0.5 - Math.sin(Math.PI * Math.min(1, t * 1.4)) * 20, k & 1 ? 0x3a2c22 : 0xffc04a); } }, false); }
  const flame = (f) => pic('flame' + f, 17, 24, 8, 22, (set) => { for (let x = 0; x < 15; x++) { const h = (1 - Math.abs(x - 7) / 8) * (13 + h2(x >> 1, f) * 9); for (let y = 0; y < h; y++) set(x + 1, 22 - y, y < h * 0.35 ? 0xffe27a : y < h * 0.65 ? 0xffa532 : 0xe0521c); } }, false);
  function fires(now) { const N = world.size; for (const i of state.fires.keys()) { const x = i % N, y = (i / N) | 0; if (!seen(x, y, 2)) continue; for (let k = 0; k < 6; k++) put(flame(Math.floor(now / 110 + k * 1.7) % 5), x + 0.12 + h2(i, k, 1) * 0.8, y + 0.2 + k * 0.14, 0, k & 1); for (let k = 0; k < 3; k++) { const u = (now / 3000 + k / 3 + h2(i, 5)) % 1; ctx.globalAlpha = 0.7 * (1 - u); put(darkPuff[Math.min(3, 1 + Math.floor(u * 3))](), x + 0.5 + u * 0.5, y + 0.5, 14 + u * 60); ctx.globalAlpha = 1; } } }
  function effects(now) {
    if (SETTINGS.effects) for (const e of state.effects) { if (!seen(e.x, e.y, 3)) continue; const t = (now - e.t0) / EFFECT_LIFE[e.kind], sd = Math.floor(e.seed * 1e6); if (t >= 1 || t < 0) continue; if (e.kind !== 'fallen') for (let k = 0; k < 4; k++) { const u = t * 1.5 - k * 0.14; if (u > 0 && u < 1) put(boom(Math.floor(u * 13), (sd + k) % 3), e.x + (h2(sd, k) - 0.5) * 0.9 * (k ? 1 : 0), e.y + (h2(sd, k, 2) - 0.5) * 0.7 * (k ? 1 : 0)); } }
  }
  function fallen(now) {
    for (const e of state.effects) if (e.kind === 'fallen' && seen(e.x, e.y, 2)) { const t = (now - e.t0) / EFFECT_LIFE.fallen, sd = Math.floor(e.seed * 1e6); ctx.globalAlpha = t > 0.8 ? Math.max(0, (1 - t) * 5) : 1; for (let k = 0; k < 16; k++) put(soldier(k % 7 ? 'pike' : 'horse', [0x7a746a, 0x8a4a3a, 0x4a5a6a][k % 3], 4), e.x + (h2(sd, k) - 0.5) * 1.5, e.y + (h2(sd, k, 2) - 0.5) * 1.1, 0, k & 1); ctx.globalAlpha = 1; }
    state.fades = state.fades.filter(f => now - f.t0 < f.dur);
    for (const f of state.fades) {
      if (!seen(f.x, f.y, 3) && !seen(f.tx, f.ty, 3)) continue; const t = (now - f.t0) / f.dur, col = colOf(f.nation), go = !f.fell && (f.tx !== f.x || f.ty !== f.y), n = clamp(Math.round(Math.sqrt(f.troops) * 4), 6, 150);
      for (let k = 0; k < n; k++) { const h = h2(f.id, k); if (go) { const u = clamp(t * 1.5 - k / n * 0.5), al = 1 - clamp((u - 0.75) * 4); if (al <= 0) continue; ctx.globalAlpha = al; put(soldier(k ? ['pike', 'shield', 'gun', 'bow'][(k >> 3) & 3] : 'banner', col, Math.floor(now / 180 + h * 5) & 1), f.x + (f.tx - f.x) * u + ((k % 6) - 2.5) * 0.1, f.y + (f.ty - f.y) * u + (h - 0.5) * 0.3, 0, f.tx < f.x); } else { ctx.globalAlpha = 1 - clamp((t - 0.65) / 0.35); put(soldier(k % 11 ? ['pike', 'shield'][k & 1] : 'horse', col, t < h * 0.3 ? 3 : 4), f.x + (h - 0.5) * 1.8, f.y + (h2(f.id, k, 2) - 0.5) * 1.2, 0, k & 1); } }
      ctx.globalAlpha = 1;
    }
  }
  // ---- camps ----
  const tent = (col, v) => solid('tent' + col + v, 44, 44, 22, 32, (x, y) => { const f = frame(x, y, v === 1 ? 0.3 : 0); if (v === 2) { drum(f, 0, 0, 10, 10, 12, 0, 9, MAT.stripes(col, 0xf0e8d4, 4)); drum(f, 0, 0, 12, 0, 12, 9, 22, MAT.stripes(col, 0xf0e8d4, 5)); line([x, y, 22], [x, y, 29], 0x4a3a2a); for (let k = 1; k < 7; k++) for (let j = 0; j < 3; j++) dot(x + k, y, 29 - j, col); } else { gable({ ...f, c: -f.s, s: f.c }, -9, -7, 9, 7, 0, 12, 0, MAT.stripes(mix(col, 0xe8dcc0, 0.55), mix(col, 0xe8dcc0, 0.4), 3), 0xd8ccb0); } });
  const hut = () => solid('camphut', 60, 50, 30, 36, (x, y) => { const f = frame(x, y); box(f, -20, -8, 20, 8, 0, 9, MAT.wall({ k: 'log', base: 0x8d643c, trim: 0x4a331d, w: 40, door: 2 }), null); gable(f, -20, -8, 20, 8, 9, 8, 2, MAT.roof('thatch', 0xbf9d4c), 0x7b5531); });
  const stakes = () => solid('stakes', 40, 30, 20, 20, (x, y) => { line([x - 16, y, 3], [x + 16, y, 3], 0x6b4b2c, 2); for (let k = -15; k <= 15; k += 5) { line([x + k, y + 3, 0], [x + k + 2, y - 4, 10], 0x9b7443, 2); line([x + k + 2, y - 3, 0], [x + k, y + 5, 10], 0x7a5a38, 2); } });
  function camps(now) {
    const all = []; for (const v of (state.camps || new Map()).values()) if (state.nations[v.nation] === v.ref) all.push(v); for (const L of state.landings) all.push({ kind: 'camp', nation: L.nation, x: Math.floor(L.x), y: Math.floor(L.y), big: true, beach: true });
    for (const v of all) {
      if (!seen(v.x + 0.5, v.y + 0.5, 2)) continue; const col = colOf(v.nation), X = v.x + 0.5, Y = v.y + 0.5, sd = v.x * 131 + v.y;
      if (v.kind === 'barricade') { for (let k = 0; k < 2; k++) put(stakes(), v.dx ? X + v.dx * 0.3 : X - 0.25 + k * 0.5, v.dy ? Y + v.dy * 0.3 : Y - 0.25 + k * 0.5); continue; }
      const bits = [[tent(col, 2), X, Y - 0.35]]; for (let k = 0; k < (v.big ? 9 : 5); k++) { const a = k / (v.big ? 9 : 5) * TAU + 0.4; bits.push([tent(col, k & 1), X + Math.cos(a) * 0.95, Y + Math.sin(a) * 0.7]); } if (v.big) bits.push([hut(), X + 0.1, Y - 0.95]); if (v.beach) for (let k = 0; k < 5; k++) bits.push([stakes(), X - 1.2 + k * 0.6, Y + 1.05]);
      for (let k = 0; k < 12; k++) { const m = roam(sd + k * 7, now, 1.3, 0.7); bits.push([soldier(['gun', 'pike', 'sword', 'bow'][k & 3], col, m.go ? Math.floor(now / 190) & 1 : 0), X + m.x, Y + 0.1 + m.y * 0.7]); } for (let k = 0; k < 3; k++) bits.push([beast('horse', 0), X + 0.6 + k * 0.12, Y + 0.45 + k * 0.1]); bits.push([flame(Math.floor(now / 110) % 5), X, Y + 0.2]);
      bits.sort((p, q) => p[2] - q[2]); for (const [p, x, y] of bits) if (TownGround.wetness(x * A, y * A) < 0.5) put(p, x, y); const u = (now / 2600) % 1; smoke(X, Y + 0.2, 14, u);
    }
  }
  // ---- sea ----
  const waves = (v, f) => pic('wave' + v + '_' + f, A, A, 0, 0, (set) => { for (let k = 0; k < 4; k++) { const ph = (f / 8 + h2(v, k, 1)) % 1, x0 = 6 + h2(v, k, 2) * 40, y0 = 6 + (k + h2(v, k, 3)) * 14 + ph * 5, l = Math.sin(ph * Math.PI) * (7 + h2(v, k, 4) * 9); for (let x = -l; x <= l; x++) { const y = y0 - Math.sqrt(Math.max(0, 1 - (x / l) ** 2)) * 2.4; set(x0 + x, y, 0xb9dcea, 170); if (Math.abs(x) < l * 0.6) set(x0 + x, y + 1, 0x7fb4d0, 130); set(x0 + x, y + 3, 0x143e66, 70); } } const g = h2(v, f, 9); if (g < 0.5) { set(g * 120, h2(v, f, 8) * 60, 0xffffff, 230); set(g * 120 + 1, h2(v, f, 8) * 60, 0xffffff, 150); } }, false);
  function sea(now) {
    const N = world.size, t = world.tiles; for (let y = Math.max(1, Math.floor(Y0)); y <= Math.min(N - 2, Y1); y++) for (let x = Math.max(1, Math.floor(X0)); x <= Math.min(N - 2, X1); x++) { if (t[y][x] > T.SHALLOW || t[y][x + 1] > T.SHALLOW || t[y][x - 1] > T.SHALLOW || t[y + 1][x] > T.SHALLOW || t[y - 1][x] > T.SHALLOW) continue; const h = h2(x, y, 41); put(waves(Math.floor(h * 6), Math.floor(now / 330 + h * 80) % 8), x, y); }
    for (let y = Math.floor(Y0 / 9); y <= Y1 / 9; y++) for (let x = Math.floor(X0 / 9); x <= X1 / 9; x++) { // dolphins
      const r = h2(x, y, 43), wx = (x + 0.2 + h2(x, y, 44) * 0.6) * 9, wy = (y + 0.2 + h2(x, y, 45) * 0.6) * 9; if (r > 0.45 || wx < 2 || wy < 2 || wx > N - 3 || wy > N - 3 || t[wy | 0][wx | 0] !== T.DEEP) continue;
      for (let k = 0; k < 3; k++) { const c = now / 6000 + r * 9 + k * 0.05, u = (c % 1) * 5, hop = Math.floor(c), X = wx + (u - 0.5) * 0.7 + (h2(hop, x, k) - 0.5) * 1.5, Y = wy + k * 0.3 + (h2(hop, y, 3) - 0.5); if (u < 1 && isWater(world, X | 0, Y | 0)) put(pic('dolph' + (u < 0.35 ? 0 : u < 0.65 ? 1 : 2), 20, 14, 10, 10, (set) => { const s = u < 0.35 ? -0.5 : u < 0.65 ? 0 : 0.5; for (let q = -7; q <= 7; q++) { const w = 2.2 * Math.sqrt(1 - (q / 8) ** 2), c0 = 8 + q * s + q * q * 0.05; for (let j = -w; j <= w; j++) set(10 + q, c0 + j, j < 0.6 ? 0x5a7488 : 0xd8e4ea); } set(9, 5, 0x5a7488); set(9, 4, 0x5a7488); }), X, Y, Math.sin(u * Math.PI) * 12); }
    }
  }
  const gull = (f) => pic('gull' + f, 15, 9, 7, 4, (set) => { const w = [-3, -1, 1, 2][f]; for (let k = 1; k < 7; k++) { const y = 4 + (k < 4 ? k / 3 : 1 + (k - 3) * 0.2) * w * 0.8; set(7 - k, y, k > 5 ? 0x4a4e54 : 0xf6f6f2); set(7 + k, y, k > 5 ? 0x4a4e54 : 0xf6f6f2); if (k < 4) { set(7 - k, y + 1, 0xccd2d8); set(7 + k, y + 1, 0xccd2d8); } } rect(set, 6, 3, 3, 3, 0xffffff); set(7, 6, 0xe8a030); }, false);
  function birds(now) {
    const N = world.size, C = 5; for (let y = Math.floor(Y0 / C) - 1; y <= Y1 / C + 1; y++) for (let x = Math.floor(X0 / C) - 1; x <= X1 / C + 1; x++) {
      const mx = clamp((x + 0.5) * C, 0, N - 1) | 0, my = clamp((y + 0.5) * C, 0, N - 1) | 0, t = world.tiles[my][mx]; let n = 0, crow = false; if (t <= T.BEACH) n = t === T.DEEP ? 1 : 3; else if (t === T.FOREST) { n = h2(x, y, 47) < 0.35 ? 5 : 0; crow = true; } for (const p of plans) if (p.harbor && p.harbor.box[0] / A < (x + 1) * C && p.harbor.box[2] / A > x * C && p.harbor.box[1] / A < (y + 1) * C && p.harbor.box[3] / A > y * C) { n = 7; crow = false; break; }
      for (let k = 0; k < n; k++) { const r = h2(x * 7 + k, y, 48), R = 1 + r * 2.2, a = now / (3600 + r * 3000) * (k & 1 ? 1 : -1) + r * 40, dr = now / 26000 + r * 9, X = mx + Math.cos(a) * R + Math.sin(dr) * 2, Y = my + Math.sin(a) * R * 0.6 + Math.cos(dr) * 1.5; const f = r + now / 900 & 1 ? 2 : [0, 1, 2, 3, 2, 1][Math.floor(now / 90 + r * 60) % 6]; put(crow ? pic('crow' + f, 11, 7, 5, 3, (set) => { for (let q = 0; q < 5; q++) { const yy = 3 + [-2, -1, 1, 1][f] * q / 3; set(5 - q, yy, 0x24262c); set(5 + q, yy, 0x24262c); } }, false) : gull(f), X, Y, 40); }
    }
  }
  // ---- ships: solid models baked in 16 headings ----
  const SHIP = { flag: { L: 116, B: 32, z: 13, m: [[-0.3, 50, 26], [0.02, 70, 38], [0.3, 56, 30]], g: 2, castle: 1 }, galleon: { L: 96, B: 27, z: 11, m: [[-0.28, 42, 22], [0.03, 58, 32], [0.3, 46, 25]], g: 1, castle: 1 }, caravel: { L: 80, B: 24, z: 9, m: [[-0.24, 40, 22], [0.12, 52, 30]], castle: 0.7 }, cog: { L: 62, B: 25, z: 10, m: [[0, 48, 30]], castle: 0.8 }, longship: { L: 84, B: 16, z: 5, m: [[0, 40, 30]], oars: 1 }, sloop: { L: 50, B: 15, z: 6, m: [[0.05, 44, 0]], fore: 1 }, barge: { L: 42, B: 15, z: 5, m: [[0.12, 26, 15]] }, boat: { L: 24, B: 9, z: 3.4, m: [[0.05, 20, 11]] } };
  function ship(type, col, k, war, furl) {
    const m = SHIP[type] || SHIP.sloop, w = Math.ceil(m.L + 44), h = Math.ceil(m.L * 0.72 + 96);
    return solid('ship' + type + col + '_' + k + (war ? 'w' : 't') + (furl ? 'f' : ''), w, h, w >> 1, Math.round(h - m.L * 0.36 - 14), (x, y) => {
      const f = frame(x, y, k * TAU / 16), n = 12, wood = type === 'longship' ? 0x8a5a34 : war ? 0x7a4f2e : 0x96693c, st = [];
      for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, wd = m.B / 2 * (t > 0 ? 1 - Math.pow(t, m.oars ? 2 : 2.6) : m.oars ? 1 - t * t : 1 - 0.42 * Math.pow(-t, 2.4)); st.push([t * m.L / 2, Math.max(0.5, wd), m.z + (t > 0 ? Math.pow(t, 3) * m.z * (m.oars ? 2.4 : 0.8) : Math.pow(-t, 2.4) * m.z * (m.oars ? 2 : 0.7))]); }
      const side = (u, v, i, z) => { if (v > z - 1.2) return war ? mix(col, 0xe8c04a, 0.35) : mul(wood, 1.25); if (v > z - 3 && v < z - 1.6) return war ? col : 0xe8dcc0; if (m.g && i > 1 && i < 11 && Math.abs(u - m.L / 24) < 1.8) { if (v > z - 7.4 && v < z - 4.4) return 0x1c1613; if (m.g > 1 && v > z - 11 && v < z - 8.6) return 0x1c1613; } return Math.floor(v) % 3 === 0 ? mul(wood, 0.78) : Math.floor(v) < 2 ? 0x4a3a30 : wood; };
      for (let i = 0; i < n; i++) { const [a, wa, za] = st[i], [b, wb, zb] = st[i + 1]; for (const s of [-1, 1]) poly([pt(f, a * 0.95, s * wa * 0.72, 0, 0, 0), pt(f, b * 0.95, s * wb * 0.72, 0, m.L / n, 0), pt(f, b, s * wb, zb, m.L / n, zb), pt(f, a, s * wa, za, 0, za)], (u, v) => side(u, v, i, (za + zb) / 2)); poly([pt(f, a, -wa, za - 3, 0, 0), pt(f, a, wa, za - 3, 0, wa * 2), pt(f, b, wb, zb - 3, m.L / n, wb * 2), pt(f, b, -wb, zb - 3, m.L / n, 0)], (u, v) => (Math.floor(v) % 2 ? 0xc09a64 : 0xa9855a)); }
      poly([pt(f, st[0][0], -st[0][1], st[0][2], 0, 0), pt(f, st[0][0], st[0][1], st[0][2], st[0][1] * 2, 0), pt(f, st[0][0] * 0.95, st[0][1] * 0.72, 0, 0, 9), pt(f, st[0][0] * 0.95, -st[0][1] * 0.72, 0, 0, 9)], mul(wood, 0.9));
      if (m.castle) { const c = m.castle, L2 = m.L / 2, zz = m.z * 1.1, wl = MAT.wall({ k: 'plank', base: wood, trim: 0xe8c04a, glass: 0xffd878, w: m.B * 0.8, gap: 5, fh: 9 }); box(f, -L2 * 0.99, -m.B * 0.31, -L2 * 0.58, m.B * 0.31, zz, zz + 11 * c, wl, MAT.planks(0xb98f58)); if (c >= 1) box(f, -L2 * 0.99, -m.B * 0.28, -L2 * 0.76, m.B * 0.28, zz + 11, zz + 17, wl, MAT.planks(0xb98f58)); box(f, L2 * 0.5, -m.B * 0.2, L2 * 0.78, m.B * 0.2, m.z, m.z + 7 * c, wl, MAT.planks(0xb98f58)); for (const s of [-1, 1]) dot(...pt(f, -L2 * 0.98, s * m.B * 0.26, zz + 19 * c).slice(0, 3), 0xffd860, 3); }
      if (m.oars) { for (let q = -8; q <= 8; q++) for (const s of [-1, 1]) { const X = q * m.L / 22, wd = m.B / 2 * (1 - (2 * X / m.L) ** 2); if (!furl) line(pt(f, X, s * wd, 4), pt(f, X - 3, s * (wd + 11), 0), 0xc9a870); dot(...pt(f, X, s * (wd + 0.6), 5).slice(0, 3), q & 1 ? col : 0xe8dcc0, 3); } const e = st[n]; line(pt(f, e[0], 0, e[2]), pt(f, e[0] + 3, 0, e[2] + 9), 0x6b4a2a, 2); dot(...pt(f, e[0] + 5, 0, e[2] + 9).slice(0, 3), 0xe8c04a, 3); }
      else if (type !== 'boat' && type !== 'barge') line(pt(f, m.L * 0.46, 0, m.z * 1.7), pt(f, m.L * 0.62, 0, m.z * 1.7 + 9), 0x6b4a2a, 2); // bowsprit
      const cs = f.c, sn = f.s, brace = Math.abs(sn) > 0.75 ? 0 : (cs * sn >= 0 ? -1 : 1) * (furl ? 0.3 : 0.62), ca = Math.cos(brace), sa = Math.sin(brace), sc = war ? 0xf2ead6 : 0xe9dcc0;
      m.m.forEach(([t, hm, sw], q) => {
        const mx = t * m.L, base = m.z - 2; line(pt(f, mx, 0, base), pt(f, mx, 0, base + hm), 0x6b4a2a, type === 'boat' ? 1 : 2); for (const s of [-1, 1]) { line(pt(f, mx, 0, base + hm * 0.92), pt(f, mx - 5, s * m.B * 0.44, m.z), 0x4a3c30); }
        const P = (u, z, b) => pt(f, mx + 1 + b * ca - u * sa * -1, u * ca + b * sa, z);
        if (m.fore) { const a = pt(f, mx - 1, 0, base + hm * 0.95), b = pt(f, mx - 1, 0, base + 5), c = pt(f, mx - 21, sn >= 0 ? 4 : -4, base + 6), d = pt(f, mx - 14, sn >= 0 ? 3 : -3, base + hm * 0.75); if (!furl) { poly([a, b, c, d].map((p, i) => [p[0], p[1], p[2], i * 4, i * 4]), sc); poly([pt(f, mx + 1, 0, base + hm * 0.85, 0, 0), pt(f, m.L * 0.55, 0, m.z + 6, 0, 0), pt(f, mx + 3, sn >= 0 ? 4 : -4, base + 6, 0, 0)], mix(sc, col, 0.5)); } else line(b, c, sc, 3); }
        else for (let lv = 0; lv < (hm > 45 ? 2 : 1); lv++) { const z1 = base + hm * (hm > 45 ? [0.6, 0.93][lv] : 0.9), z0 = base + hm * (hm > 45 ? [0.16, 0.64][lv] : 0.28), hw = sw / 2 * (lv ? 0.72 : 1); line(P(-hw - 1, z1, 0), P(hw + 1, z1, 0), 0x5a4028, 2); if (furl) { line(P(-hw * 0.85, z1 - 2, 0), P(hw * 0.85, z1 - 2, 0), mul(sc, 0.92), 2); continue; }
          const SG = 6; for (let i = 0; i < SG; i++) { const u0 = -hw + i * 2 * hw / SG, u1 = u0 + 2 * hw / SG, bl = (u) => (1 - (u / hw) ** 2) * hw * 0.32, a = P(u0, z1, bl(u0)), b = P(u1, z1, bl(u1)), c = P(u1, z0, bl(u1)), d = P(u0, z0, bl(u0)), hh = z1 - z0; a[3] = u0; a[4] = 0; b[3] = u1; b[4] = 0; c[3] = u1; c[4] = hh; d[3] = u0; d[4] = hh;
            poly([a, b, c, d], (u, v) => { const e = Math.abs(v - hh / 2), au = Math.abs(u); if (war) { if (q === (m.m.length >> 1) && lv === 0) return (au < 2 && e < hh * 0.36) || (e < 2 && au < hh * 0.36) || Math.abs(Math.hypot(u, v - hh / 2) - hh * 0.4) < 1 ? col : sc; return v < 3 || v > hh - 2.5 ? col : Math.floor(u) % 6 === 0 ? mul(sc, 0.9) : sc; } return Math.floor((u + 60) / 5) & 1 ? mix(col, sc, 0.25) : sc; }); } }
        const p = pt(f, mx, 0, 0), zt = base + hm; for (let j = 0; j < 4; j++) for (let u = 1; u < 9 - (j & 1); u++) dot(p[0] - u, p[1], zt + 1 - j + (u > 4 ? 1 : 0), col);
      });
      for (let q = 0; q < (m.L > 60 ? 9 : 3); q++) dot(...pt(f, (h2(q, 1) - 0.4) * m.L * 0.6, (h2(q, 2) - 0.5) * m.B * 0.5, m.z).slice(0, 3), [0xd8b08a, 0x4a5a8a, 0xa8442f, 0xe8dcc0][q & 3], 2);
    });
  }
  const foam = (k, f) => pic('foam' + k + '_' + f, 100, 80, 50, 40, (set) => { const a = k * TAU / 16, c = Math.cos(a), s = Math.sin(a); for (let q = 0; q < 170; q++) { const u = h2(q, f, 1), sd = q & 1 ? 1 : -1, d = u * 46, v = sd * (4 + d * 0.3) * (0.75 + h2(q, f, 2) * 0.35), x = -d * c - v * s, y = -d * s + v * c; set(50 + x, 40 + y, 0xeaf6f8, Math.round(230 * (1 - u))); } }, false);
  const spots = new WeakMap();
  function ships(now) {
    trackShips(now); for (const sh of state.ships) updateShipVisual(sh, now); fluidShips(now); keepFleetsOnWater();
    const all = [], used = new Map(), add = (x, y, type, col, dx, dy, war, o = {}) => { if (seen(x, y, 2.6)) all.push({ x, y, type, col, k: o.k ?? head16(dx, dy), war, ...o }); };
    const one = (sh, col, alpha) => {
      const war = sh.kind !== 'trade', bt = sh.battle; let hx = sh.hx ?? 1, hy = sh.hy ?? 0, x = sh.vx + 0.5, y = sh.vy + 0.6, berth = null; if (bt) { hx = 0.25; hy = sh === bt.a ? 1 : -1; }
      if (!bt && !sh.river && sh.home && sh.x === sh.home.x && sh.y === sh.home.y) for (const p of plans) if (p.harbor && p.c.dock && p.c.dock.x === sh.home.x && p.c.dock.y === sh.home.y) { const L = p.harbor.slots.filter(s => !s.small && s.min <= p.c.size), taken = used.get(p) || new Set(); used.set(p, taken); for (let q = 0; q < L.length; q++) { const i = (sh.id + q) % L.length; if (!taken.has(i) && L[i].L >= Math.min(58, (SHIP[sh.type] || SHIP.sloop).L * 0.5)) { taken.add(i); berth = L[i]; break; } } break; }
      let e = spots.get(sh); if (berth) { if (!e) e = { u: 0, t: now, b: berth }; if (e.b !== berth && e.u > 0.5) berth = e.b; } if (e) { e.u = clamp(e.u + (berth ? 1 : -1) * Math.min(100, now - e.t) / 2500); e.t = now; if (berth) e.b = berth; spots.set(sh, e); const q = e.u * e.u * (3 - 2 * e.u); x += (e.b.x / A - x) * q; y += (e.b.y / A - y) * q; if (e.u > 0.6) { hx = Math.cos(e.b.a); hy = Math.sin(e.b.a); } }
      const moving = !bt && Math.hypot(sh.x - sh.vx, sh.y - sh.vy) > 0.03 && !(e && e.u > 0.3), type = war && sh.type === 'galleon' ? 'flag' : sh.type; let dmg = 0; if (bt) { const p = clamp((state.year - bt.start) / bt.dur); dmg = sh === bt.loser ? p : p * 0.4; }
      add(x, y, sh.river ? 'barge' : type, col, hx, hy, war, { alpha, moving, furl: e && e.u > 0.7, bt, sh, dmg, id: sh.id || 0, side: bt && sh === bt.a ? 1 : -1 }); if (e && e.u > 0.5) return; (sh.mates || []).forEach((m, q) => add(m.px + 0.5, m.py + 0.6, m.type, col, hx, hy, war, { alpha, moving, bt, dmg: dmg * 0.7, id: (sh.id || 0) * 5 + q, side: bt && sh === bt.a ? 1 : -1 }));
    };
    for (const sh of state.ships) one(sh, colOf(sh.nation), easeFade((now - (shipFirst.get(sh) ?? -Infinity)) / SHIP_FADE));
    for (let g = shipGhosts.length - 1; g >= 0; g--) { const G = shipGhosts[g], u = (now - G.t0) / SHIP_FADE; if (u >= 1) shipGhosts.splice(g, 1); else one(G.sh, TownGround.hexOf(G.col), 1 - easeFade(u)); }
    for (const p of plans) if (p.harbor) { // the port's own craft: moored traders and fishing boats, and boats out at sea
      const c = p.c, n = state.owner[c.y * world.size + c.x], big = p.harbor.slots.filter(s => !s.small && s.min <= c.size), taken = used.get(p) || new Set(), era = Math.floor(state.year / 25);
      big.forEach((s, q) => { if (!taken.has(q) && h2(q + p.seed, era, 5) < 0.62) add(s.x / A, s.y / A, (s.L > 50 ? ['caravel', 'galleon', 'galleon'] : s.L > 40 ? ['caravel', 'cog', 'caravel'] : ['cog', 'sloop', 'cog'])[(h2(q, p.seed, 6) * 3) | 0], h2(q, p.seed, 7) < 0.6 ? colOf(n) : CLOTH[q % 6], Math.cos(s.a), Math.sin(s.a), false, { furl: true, id: q }); });
      for (const s of p.harbor.slots) if (s.small && s.min <= c.size && h2(s.x | 0, s.y | 0) < 0.85) add(s.x / A, s.y / A, h2(s.x | 0, 3) < 0.3 ? 'barge' : 'boat', CLOTH[(s.x + s.y | 0) % 9], Math.cos(s.a), Math.sin(s.a), false, { furl: true, id: s.x | 0 });
      const dock = c.dock || c.lakeDock, R = fishRoutes(c, dock, c.dock ? 9 : 8), nb = Math.min(8, 2 + (c.size / 10 | 0)); for (let k = 0; k < nb; k++) { const r = R[k % R.length], len = r.length - 1; if (len < 1) continue; const h = h2(p.seed, k, 9), ph = (now / (38000 + h * 20000) + h) % 1, u = ph < 0.5 ? ph * 2 : 2 - ph * 2, v = u * u * (3 - 2 * u) * len, i = Math.min(len - 1, v | 0), a = r[i], b = r[i + 1], s = ph < 0.5 ? 1 : -1, X = a[0] + (b[0] - a[0]) * (v - i) + 0.5, Y = a[1] + (b[1] - a[1]) * (v - i) + 0.5 + (h - 0.5) * 0.3, gap = TownHarbor.pierGap(p, X * A, Y * A); if (gap > 5 && !TownHarbor.onMole(p, X * A, Y * A)) add(X, Y, 'boat', CLOTH[k], (b[0] - a[0]) * s, (b[1] - a[1]) * s, false, { moving: true, id: k, alpha: clamp((gap - 5) / 16) }); }
    }
    const moles = plans.filter(p => p.harbor && p.harbor.mole);
    for (const b of all) if (!b.furl && b.type !== 'barge') { // the whole long hull keeps to the water: push it off any shore it touches
      const m = SHIP[b.type] || SHIP.sloop, a = b.k * TAU / 16, c = Math.cos(a), s = Math.sin(a), R = m.L * 0.46; let x = b.x * A, y = b.y * A;
      let ok = false; for (let it = 0; it < 9; it++) { let px = 0, py = 0; for (const [u, v] of [[R, 0], [R * 0.4, m.B * 0.6], [R * 0.4, -m.B * 0.6], [-R * 0.5, m.B * 0.6], [-R * 0.5, -m.B * 0.6], [-R, 0]]) { const dx = u * c - v * s, dy = u * s + v * c; if (TownGround.wetness(x + dx, y + dy) < 0.5 || moles.some(p => TownHarbor.onMole(p, x + dx, y + dy))) { const l = Math.hypot(dx, dy); px -= dx / l; py -= dy / l; } } if (!px && !py) { ok = true; break; } x += px * 7; y += py * 7; }
      if (ok) { b.x = x / A; b.y = y / A; } else b.type = 'sloop'; // no room for a big hull here
    }
    all.sort((a, b) => a.y - b.y);
    for (const b of all) {
      const bob = Math.sin(now / 900 + b.id) * 0.8, m = SHIP[b.type] || SHIP.sloop; if (b.alpha !== undefined && b.alpha < 1) ctx.globalAlpha = Math.max(0.02, b.alpha);
      if (b.moving) { const a = b.k * TAU / 16; put(foam(b.k, Math.floor(now / 160) % 4), b.x - Math.cos(a) * m.L * 0.2 / A, b.y - Math.sin(a) * m.L * 0.2 / A); }
      put(ship(SHIP[b.type] ? b.type : 'sloop', b.col, b.k, b.war, b.furl), b.x, b.y, bob); ctx.globalAlpha = 1;
      if (b.bt) for (let q = 0; q < 5; q++) { const u = (now / 2400 + h2(b.id, q)) % 1, y = b.y + (q - 2) * 0.22, x = b.x + b.side * 0.2; if (u < 0.05) put(flash(), x, y, 8, b.side < 0); smoke(x + b.side * (0.1 + u * 0.3), y, 8, u * 1.6); if (u < 0.3) shoot(x, y, x + b.side * 1.5, y, 8, u / 0.3, 8, 3); if (u > 0.3 && u < 0.42) put(pic('splash', 9, 14, 4, 12, (set) => { for (let k = 0; k < 24; k++) set(4 + (h2(k, 1) - 0.5) * 7, 12 - h2(k, 2) * 11, 0xeaf6fa); }, false), x + b.side * 1.5 + h2(q, 4) * 0.3, y); if (b.dmg > 0.35 + q * 0.12) { put(flame(Math.floor(now / 110 + q) % 5), b.x + (h2(q, 6) - 0.5) * 0.3, b.y + (h2(q, 7) - 0.5) * 0.6, 8); const v = (now / 2600 + q / 5) % 1; smoke(b.x, b.y, 16 + v * 40, v, darkPuff); } }
    }
    state.wrecks = state.wrecks.filter(w => now - w.t0 < 3200);
    for (const w of state.wrecks) { const sh = w.ship; if (sh.vx === undefined || !seen(sh.vx, sh.vy, 3)) continue; const t = (now - w.t0) / 3200, L = [[sh.vx, sh.vy, sh.type]].concat((sh.mates || []).map(m => [m.px, m.py, m.type])); L.forEach(([x, y, ty], q) => { x += 0.5; y += 0.6; const p = ship(SHIP[ty] ? ty : 'sloop', colOf(sh.nation), sh.vdir ? sh.vdir * 2 : 0, sh.kind !== 'trade', false); const cut = Math.round(p.h * t * 0.85); ctx.save(); ctx.globalAlpha = Math.max(0, 1 - t * t); ctx.beginPath(); ctx.rect(CX + x * S - p.w * Q, CY + y * S - p.h * Q * 1.2, p.w * 2 * Q, p.h * Q * 1.2 + 12 * Q); ctx.clip(); ctx.translate(CX + x * S, CY + y * S); ctx.rotate(t * 0.6 * (w.dir || 1)); ctx.drawImage(p.cv, -p.ax * Q, (cut - p.ay) * Q, p.w * Q, p.h * Q); ctx.restore(); if (t < 0.5) put(boom(Math.floor(t * 26), q % 3), x, y); smoke(x, y, 10, t, darkPuff); }); }
  }
  // ---- castles and roofs ----
  const sails = (f) => pic('sails' + f, 50, 50, 25, 25, (set) => { for (let q = 0; q < 4; q++) { const a = (q + f / 8) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); for (let u = 2; u < 22; u += 0.5) { set(25 + c * u, 25 + s * u, 0x5a4028); if (u > 5) for (let v = 1; v < 6; v += 0.5) set(25 + c * u - s * v, 25 + s * u + c * v, Math.floor(u) % 4 === 0 || v > 5 ? 0x8a6a45 : 0xeadfc4); } } rect(set, 24, 24, 3, 3, 0x3a2a1c); });
  const smokers = new WeakMap();
  function roofs(now) {
    for (const p of plans) { const c = p.c; let L = smokers.get(p); if (!L) { L = p.items.filter(i => (i.t === 'house' && i.r[1] > 0.25 && h2(i.sd, 21) < 0.16) || (i.t === 'lm' && ['windmill', 'smithy', 'brewery', 'kiln', 'mint'].includes(i.kind))); smokers.set(p, L); }
      for (const i of L) { if (i.k >= c.size || (i.min && c.size < i.min && i.k > 0) || !seen(i.x / A, i.y / A, 1) || c.ruins.has(c.footprint[i.k])) continue; if (i.kind === 'windmill') { put(sails((Math.floor(now / 170) + i.k) % 8), i.x / A, (i.y + 6) / A, 25); continue; } const z = i.t === 'lm' ? 30 : 24; if (p.e.rk === 'flat' && i.t === 'house') continue; for (let k = 0; k < 3; k++) { const u = (now / 4600 + k / 3 + h2(i.x | 0, 3)) % 1; ctx.globalAlpha = 0.5 * (1 - u); put(puffs[Math.min(2, Math.floor(u * 3))](), i.x / A + u * 0.3, (i.y - 3) / A, z + u * 34); } ctx.globalAlpha = 1; }
    }
  }
  function garrisons(now) {
    for (const p of plans) { const c = p.c, cs = c.castle; if (!cs) continue; const g = TownCastle.geo(c), id = state.owner[c.y * world.size + c.x], col = colOf(id), siege = castleBesieged(state, c); let aim = null;
      if (siege) { let bd = 1e9; for (const k of state.corps) { if (k.nation === id || k.sortie || !state.wars.has(pairKey(k.nation, id))) continue; const d = Math.hypot(k.x - c.x, k.y - c.y); if (d < bd && d < cs.R + 9) { bd = d; aim = [k.vx ?? k.x, k.vy ?? k.y]; } } }
      cs.segs.forEach((s, k) => { if (!s.on || s.hp < s.max * 0.3 || !seen(g.P[k][0] / A, g.P[k][1] / A, 1)) return; const x = g.P[k][0] / A, y = g.P[k][1] / A, j = g.nb[k][0], z = s.type === 'wall' ? TownCastle.H : s.type === 'tower' ? 0 : 38; if (s.type === 'tower' || j === undefined) return; const close = aim && Math.hypot(aim[0] - x, aim[1] - y) < 9, n = s.type === 'gate' ? 1 : close ? 4 : 2;
        for (let q = 0; q < n; q++) { const u = s.type === 'gate' ? 0 : 0.5 * (siege ? (q + 0.5) / n : 0.5 + 0.5 * Math.sin(now / 5200 + s.i + q * 3)), X = x + (g.P[j][0] / A - x) * u, Y = y + (g.P[j][1] / A - y) * u, dl = aim ? aim[0] < X : g.out[k][0] < 0; put(soldier(['bow', 'gun', 'pike', 'bow'][(s.i + q) & 3], col, close ? 2 + (Math.floor(now / 400 + q + s.i) & 1) : siege ? 0 : Math.floor(now / 220 + q) & 1), X, Y, z, dl); if (close) { const v = (now / 1700 + h2(s.i, q)) % 1; if (v < 0.6) shoot(X, Y, aim[0] + (h2(q, s.i, 2) - 0.5) * 2, aim[1] + (h2(q, s.i, 3) - 0.5) * 1.2, z + 10, v / 0.6, 20); } } });
    }
  }
  let late = [];
  function under(now) {
    view(); plans.length = 0; const N = world.size; for (const c of state.cities) if (state.owner[c.y * N + c.x] >= 0 && seen(c.x, c.y, 18)) plans.push(TownPlan.get(c));
    if (S >= TOWN_ZOOM) { safeDraw(sea, now); safeDraw(animals, now); } safeDraw(townsfolk, now); safeDraw(caravans, now); safeDraw(camps, now); safeDraw(fallen, now); late = []; const r = armies(now); late = r;
  }
  function over(now) { view(); safeDraw(roofs, now); safeDraw(ships, now); safeDraw(garrisons, now); for (const f of late) f(); late = []; ctx.globalAlpha = 1; safeDraw(fires, now); safeDraw(effects, now); if (S >= TOWN_ZOOM) safeDraw(birds, now); }
  function far(now) { view(); plans.length = 0; for (const c of state.cities) if (state.owner[c.y * world.size + c.x] >= 0 && seen(c.x, c.y, 18) && TownMini.get(c, 16)) plans.push(TownPlan.get(c)); safeDraw(ships, now); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; } // LOD 3: ships only
  return { under, over, far, sails, pics };
})();
