// ---------- TownLife: everything that moves in the town view (LOD 5) ----------
// Townsfolk, carts, animals, waves, gulls, great ships, field armies in ranks, sieges, smoke and fire. All of it is drawn from
// small pictures painted by code (one picture pixel = 1 / TOWN_ART tile), on normal canvases, so a frame is only drawImage calls.
// Positions follow from the simulation (streets, corps, ships ...) and the clock with fixed hashes: render-only, no Math.random.
// `under` runs before the object chunks (people walk behind roofs and trees), `over` after them.
const TownLife = (() => {
  const A = TOWN_ART, { h2, mul, mix, hex, box, gable, hip, drum, dome, frame, pt, line, dot, flat, poly, target, outline, MAT } = Pix3D;
  const pics = new Map(), TAU = Math.PI * 2; let frameNo = 0;
  let S = 64, Q = 1, CX = 0, CY = 0, W = 0, H = 0, X0 = 0, Y0 = 0, X1 = 0, Y1 = 0; // this frame's view, in tiles
  function view() { ctx.imageSmoothingQuality = 'low'; S = cam.scale; steady = S === lastS ? steady + 1 : 0; lastS = S; bakes = 50; Q = S / A; W = canvas.width; H = canvas.height; CX = W / 2 - cam.x * S; CY = H / 2 - cam.y * S; X0 = cam.x - W / 2 / S; X1 = cam.x + W / 2 / S; Y0 = cam.y - H / 2 / S; Y1 = cam.y + H / 2 / S; ctx.imageSmoothingEnabled = S < 50; ctx.imageSmoothingQuality = 'medium'; frameNo++; if (pics.size > 2200) for (const [k, p] of pics) if (p.t < frameNo - 900 || (pics.size > 4000 && p.t < frameNo - 2)) pics.delete(k); } // drop pictures not used for a while
  const seen = (x, y, m = 1) => x > X0 - m && x < X1 + m && y > Y0 - m && y < Y1 + m;
  const colOf = (n) => (state.nations[n] ? TownGround.hexOf(state.nations[n].color) : 0x888888);
  function toCanvas(w, h, c) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(c.buffer), w, h), 0, 0); return Heal.pixels(cv, c); }
  // A picture made once: paint(set, pic) with set(x, y, 0xRRGGBB); ax, ay = its foot; line = dark outline
  // k = its size: people and beasts are drawn on a bigger grid and set down smaller, so they fit the doors of the houses
  const MAN = 0.7, BEAST = 0.8;
  function pic(key, w, h, ax, ay, paint, edge = true, k = 1) {
    let p = pics.get(key); if (p) { p.t = frameNo; return p; }
    if (k !== 1) { w = Math.ceil(w * k) + 1; h = Math.ceil(h * k) + 1; ax = Math.floor(ax * k); ay = Math.floor(ay * k); }
    const c = new Uint32Array(w * h), set = (x, y, v, a = 255) => { x = Math.floor(Math.round(x) * k); y = Math.floor(Math.round(y) * k); if (x >= 0 && y >= 0 && x < w && y < h) c[y * w + x] = ((a << 24) | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0; };
    paint(set); if (edge) outline(w, h, c, new Float32Array(w * h));
    p = { cv: toCanvas(w, h, c), px: c, w, h, ax, ay, t: frameNo }; pics.set(key, p); return p;
  }
  function solid(key, w, h, ax, ay, build) { // a picture made from solids
    let p = pics.get(key); if (p) { p.t = frameNo; return p; }
    const t = target(w, h, 0, 0); build(ax, ay); outline(w, h, t.c, t.z); p = { cv: toCanvas(w, h, t.c), px: t.c, w, h, ax, ay, t: frameNo }; pics.set(key, p); return p;
  }
  function mirror(p) { if (!p.fl) { const cv = document.createElement('canvas'); cv.width = p.w; cv.height = p.h; const turn = () => { const c = cv.getContext('2d'); c.setTransform(-1, 0, 0, 1, p.w, 0); c.drawImage(p.cv, 0, 0); }; turn(); p.fl = Heal.by(cv, turn); } return p.fl; }
  // A crowd is a thousand and more pictures a frame, and shrinking each of them anew was most of the cost of a battle. While the zoom stays, every picture
  // is shrunk once to the size it has on the screen and only copied from then on (about a quarter of the time, and the same pixels)
  let steady = 0, lastS = 0, bakes = 0;
  function small(p, flip, Q) {
    if (steady < 6 || p.t === undefined || p.w * p.h > 30000) return null; let m = p.sm; if (!m || m.q !== Q) m = p.sm = { q: Q, n: 0, a: null, b: null }; // (pictures without `t` are painted anew all the time)
    const have = flip ? m.b : m.a; if (have) return have; if (++m.n < 4 || bakes <= 0) return null; bakes--;
    const cv = document.createElement('canvas'); cv.width = Math.ceil(p.w * Q); cv.height = Math.ceil(p.h * Q); const soft = S < 50, from = flip ? mirror(p) : p.cv, copy = () => { const c = cv.getContext('2d'); c.imageSmoothingEnabled = soft; c.imageSmoothingQuality = 'medium'; c.drawImage(from, 0, 0, cv.width, cv.height); }; copy(); Heal.by(cv, copy); return flip ? m.b = cv : m.a = cv;
  }
  // LOD 3 shows the very same armies, camps and engines. At their true size a man would be one or two pixels there, so figures are drawn K times as big, and fewer of them (`thin`)
  let K = 1, thin = 1; const FIG = 0.3; let figK = 1, bigK = 1;
  function put(p, x, y, z = 0, flip = false) { // stand a picture on the map (tiles), z art pixels above the ground
    const Q = S / A * K, X = Math.round(CX + x * S - (flip ? p.w - p.ax : p.ax) * Q), Y = Math.round(CY + y * S - (p.ay + z) * Q);
    if (X > W || Y > H || X + p.w * Q < 0 || Y + p.h * Q < 0) return;
    if (Batch.on) { if (Batch.put(p, Q, flip, S < 50, X, Y, ctx.globalAlpha)) return; Batch.flush(); } // (one picture for all of them, see batch.js)
    if (p.late) p.late(); const m = small(p, flip, Q); if (m) ctx.drawImage(m, X, Y); else ctx.drawImage(flip ? mirror(p) : p.cv, X, Y, Math.ceil(p.w * Q), Math.ceil(p.h * Q));
  }
  // People, soldiers, carts and tents stand in the same space as houses, trees and walls. They wait here (`stand`) until those are drawn and
  // are drawn after them, back to front, without the parts that something in front of them (its foot is further south) hides.
  let stood = [], minis = [], close = [];
  const woodAt = new Map(); let woodYear = -1, woodState = null; // tile * 2 + (southern part of the tile) -> do trees hide who stands there?
  const SHINE = 0.5;
  function woods(x, y) {
    if (woodYear !== state.year || woodState !== state) { woodAt.clear(); woodYear = state.year; woodState = state; }
    const N = world.size, i = (y | 0) * N + (x | 0), low = y % 1 >= 0.3 ? 1 : 0, k = i * 2 + low; let v = woodAt.get(k); if (v !== undefined) return v;
    const t = world.tiles, b = builtTiles(), X = x | 0, Y = y | 0; v = (t[Y]?.[X] === T.FOREST && !b.has(i)) || (low === 1 && t[Y + 1]?.[X] === T.FOREST && !b.has(i + N)); for (let q = 0; v && state.wallBlock && q < 9; q++) if (state.wallBlock.has(i + (q % 3) - 1 + ((q / 3) | 0) * N)) v = false; /* (behind a castle wall nobody shines through: it looked as if men were stuck in the stones) */ woodAt.set(k, v); return v;
  }
  let shines = false; // the men of an army in a wood shine faintly through the crowns above them (else a whole army would be gone in a forest)
  function stand(p, x, y, z = 0, flip = false) { const w = woods(x, y); if (S < TOWN_ZOOM && w) { put(p, x, y, z, flip); if (shines) stood.push({ p, x, y, z, flip, k: K, al: ctx.globalAlpha * SHINE, far: true }); } else stood.push({ p, x, y, z, flip, k: K, al: ctx.globalAlpha, ghost: shines && w }); } // (the small trees of LOD 4 have no heights: they cover who walks among them)
  function topAt(x, y) { // the height of what is drawn at a place (art pixels)
    if (S >= TOWN_ZOOM) return TownGround.top(x, y); let v = 0;
    for (const m of close) { const X = Math.floor((x - m.x0) / m.f), Y = Math.floor((y - m.y0) / m.f); if (X >= 0 && Y >= 0 && X < m.W && Y < m.H) v = m.z[Y * m.W + X] || v; } return v;
  }
  // The parts of a figure (w x h screen pixels at X, Y) that nothing in front of it covers, as rectangles. Every screen pixel asks the very pixel of the town that lies
  // under it: a figure moves by less than a pixel of the town, so cells counted from its own corner never lay exactly on those of a house, and gaps were left at its edge
  const colsOf = [], rowsOf = []; // (where a new pixel of the town begins, and which one it is)
  function cells(out, from, n, c0) {
    out.length = 0; let last = null; const near = S >= TOWN_ZOOM, C = TownGround.CH * A, z = TownGround.CH * S, b = c0 + 1e-4;
    for (let k = 0; k < n; k++) {
      const s = from + k + 0.5; let u; if (near) { let q = Math.floor((s - b) / z); if (s < Math.round(b + q * z)) q--; else if (s > Math.round(b + (q + 1) * z)) q++; const a = Math.round(b + q * z), e = Math.round(b + (q + 1) * z); u = Math.floor(q * C + (s - a) * C / (e - a)); } else u = Math.floor((s - c0) / Q); // (as the chunks are laid out on the screen, townground.js `draw`)
      if (u !== last) out.push(k, last = u);
    }
    out.push(n);
  }
  let spans = [], before = [];
  function openParts(X, Y, w, h, foot, draw) {
    cells(colsOf, X, w, CX); cells(rowsOf, Y, h, CY); const nc = colsOf.length - 1, nr = rowsOf.length - 1; before.length = 0; let top = 0;
    const lay = (to) => { for (let k = 0; k < before.length; k += 2) draw(before[k], top, before[k + 1], to); };
    for (let r = 0; r < nr; r += 2) { // rows that show the same are drawn as one
      const v = rowsOf[r + 1]; let from = -1; spans.length = 0;
      for (let c = 0; c < nc; c += 2) { const t = topAt(colsOf[c + 1], v); if (t > 0 && v + t > foot) { if (from >= 0) { spans.push(from, colsOf[c]); from = -1; } } else if (from < 0) from = colsOf[c]; }
      if (from >= 0) spans.push(from, w); let same = spans.length === before.length; for (let k = 0; same && k < spans.length; k++) same = spans[k] === before[k];
      if (!same) { lay(rowsOf[r]); top = rowsOf[r]; [spans, before] = [before, spans]; }
    }
    lay(h);
  }
  // For the one picture of all figures (batch.js) the same is worked out pixel by pixel into `veil`, with tables of what lies under each column and row of the screen: in a
  // crowd before a town a thousand men a frame are half hidden, and to ask for each place anew and to cut them into strips was half of the cost of a battle
  let colT = new Int32Array(0), rowT = new Int32Array(0), veil = new Uint8Array(4096), tops = new Uint8Array(4096);
  function tables() {
    if (colT.length < W) colT = new Int32Array(W); if (rowT.length < H) rowT = new Int32Array(H);
    for (const [out, n, c0] of [[colT, W, CX], [rowT, H, CY]]) { cells(colsOf, 0, n, c0); for (let k = 0; k + 1 < colsOf.length; k += 2) out.fill(colsOf[k + 1], colsOf[k], colsOf[k + 2]); }
  }
  function layers() { // the same heights for the graphics card (gpu.js): every chunk or town picture in view, where it lies on the screen and when it last changed
    const L = []; if (S >= TOWN_ZOOM) { const D = TownGround.CH * A, z = TownGround.CH * S, bx = CX + 1e-4, by = CY + 1e-4; for (let y = Math.floor(Y0 / TownGround.CH); y <= Math.floor(Y1 / TownGround.CH); y++) for (let x = Math.floor(X0 / TownGround.CH); x <= Math.floor(X1 / TownGround.CH); x++) { const ch = TownGround.chunks.get(y * 1024 + x); if (!ch || !ch.z) continue; const a = Math.round(bx + x * z), b = Math.round(by + y * z); L.push({ key: ch, id: y * 1024 + x, z: ch.z, v: ch.v, w: D, h: D, box: [a, b, Math.round(bx + (x + 1) * z) - a, Math.round(by + (y + 1) * z) - b], from: [x * D, y * D, 1] }); } }
    else for (const m of minis) { let id = gids.get(m); if (!id) gids.set(m, id = ++lastGid); const a = Math.floor(CX + m.x0 * Q) - 1, b = Math.floor(CY + m.y0 * Q) - 1; L.push({ key: m, id, z: m.z, v: m.turn ? TownMini.version() : -1, w: m.W, h: m.H, box: [a, b, Math.ceil(m.W * m.f * Q) + 3, Math.ceil(m.H * m.f * Q) + 3], from: [m.x0, m.y0, m.f] }); }
    GpuBatch.heights(L, S >= TOWN_ZOOM, CX, CY, Q);
  }
  const gids = new WeakMap(); let lastGid = 0;
  function covered(X, Y, w, h, foot) { // how many pixels of a figure are hidden
    if (veil.length < w * h) { veil = new Uint8Array(w * h); tops = new Uint8Array(w * h); } const c0 = Math.max(0, -X), c1 = Math.min(w, W - X), r0 = Math.max(0, -Y), r1 = Math.min(h, H - Y); let n = 0;
    if (S >= TOWN_ZOOM) {
      const D = TownGround.CH * A; veil.fill(0, 0, w * h); // (chunk by chunk, so that the innermost loop has nothing to ask but the height)
      for (let r = r0; r < r1;) {
        const cy = Math.floor(rowT[Y + r] / D), y0 = cy * D; let e = r + 1; while (e < r1 && rowT[Y + e] < y0 + D) e++;
        for (let c = c0; c < c1;) {
          const cx = Math.floor(colT[X + c] / D), x0 = cx * D; let f = c + 1; while (f < c1 && colT[X + f] < x0 + D) f++; const z = TownGround.topsOf(cx, cy);
          if (z) for (let q = r; q < e; q++) { const v = rowT[Y + q], need = Math.max(0, foot - v); if (need >= 255) continue; const row = (v - y0) * D - x0, k = q * w; for (let g = c; g < f; g++) if (z[row + colT[X + g]] > need) { veil[k + g] = 1; n++; } }
          c = f;
        } r = e;
      } return n;
    }
    tops.fill(0, 0, w * h); for (const m of close) for (let r = r0; r < r1; r++) { const y = Math.floor((rowT[Y + r] - m.y0) / m.f); if (y < 0 || y >= m.H) continue; for (let c = c0, k = r * w + c0; c < c1; c++, k++) { const x = Math.floor((colT[X + c] - m.x0) / m.f); if (x >= 0 && x < m.W) { const t = m.z[y * m.W + x]; if (t) tops[k] = t; } } }
    for (let r = r0; r < r1; r++) { const need = foot - rowT[Y + r]; for (let c = c0, k = r * w + c0; c < c1; c++, k++) { const t = tops[k]; if (t > 0 && t > need) { veil[k] = 1; n++; } else veil[k] = 0; } } return n;
  }
  function drawStood() {
    minis = S >= TOWN_ZOOM ? [] : TownPlan.all().filter(c => seen(c.x, c.y, c.village ? 5 : 18)).map(c => TownMini.get(c)).filter(m => m && m.z); stood.sort((a, b) => a.y - b.y); if (Batch.gpu) layers(); else if (Batch.on) tables();
    for (const { p, x, y, z, flip, al, ghost, far, k } of stood) {
      ctx.globalAlpha = al; K = k; if (k > 1.02) { if (!far && minis.length) { close = minis; const t = topAt(x * A, y * A - 4); if (t > 6) { if (!ghost) continue; ctx.globalAlpha = al * SHINE; } } put(p, x, y, z, flip); continue; } if (close === minis) close = []; if (far) { put(p, x, y, z, flip); continue; } const foot = y * A + 1.5, x0 = Math.round(x * A - (flip ? p.w - p.ax : p.ax)), y0 = Math.round(y * A - p.ay - z), hid = (px, py) => { const t = topAt(px, py); return t > 0 && py + t > foot; };
      if (S < TOWN_ZOOM) { close.length = 0; for (const m of minis) if (x0 + p.w > m.x0 && x0 < m.x0 + m.W * m.f && y0 + p.h > m.y0 && y0 < m.y0 + m.H * m.f) close.push(m); if (!close.length) { put(p, x, y, z, flip); continue; } }
      if (Batch.on && p.px) { const X = Math.round(CX + x * S - (flip ? p.w - p.ax : p.ax) * Q), Y = Math.round(CY + y * S - (p.ay + z) * Q), w = Math.ceil(p.w * Q), h = Math.ceil(p.h * Q); if (X > W || Y > H || X + w < 0 || Y + h < 0) continue; if (Batch.gpu) { GpuBatch.put(p, Q, flip, S < 50, X, Y, al, foot, ghost ? al * SHINE : 0); continue; } if (covered(X, Y, w, h, foot)) Batch.masked(p, Q, flip, S < 50, X, Y, al, veil, ghost ? al * SHINE : 0); else put(p, x, y, z, flip); continue; }
      let any = false; const nx = Math.max(2, Math.ceil(p.w / 3)), ny = Math.max(2, Math.ceil(p.h / 3)); for (let v = ny; v >= 0 && !any; v--) for (let u = 0; u <= nx; u++) if (hid(x0 + Math.round((p.w - 1) * u / nx), y0 + Math.round((p.h - 1) * v / ny))) { any = true; break; } // (up to the edges: what covers a figure comes in from a side)
      if (!any) { put(p, x, y, z, flip); continue; }
      if (ghost) { ctx.globalAlpha = al * SHINE; put(p, x, y, z, flip); ctx.globalAlpha = al; }
      const X = Math.round(CX + x * S - (flip ? p.w - p.ax : p.ax) * Q), Y = Math.round(CY + y * S - (p.ay + z) * Q); Batch.flush();
      const w = Math.ceil(p.w * Q), h = Math.ceil(p.h * Q), sm = small(p, flip, Q), cv = flip && !sm ? mirror(p) : p.cv, kx = p.w / w, ky = p.h / h;
      openParts(X, Y, w, h, foot, (u0, v0, u1, v1) => { if (sm) ctx.drawImage(sm, u0, v0, u1 - u0, v1 - v0, X + u0, Y + v0, u1 - u0, v1 - v0); else ctx.drawImage(cv, u0 * kx, v0 * ky, (u1 - u0) * kx, (v1 - v0) * ky, X + u0, Y + v0, u1 - u0, v1 - v0); });
    }
    stood = []; K = 1; close = []; ctx.globalAlpha = 1;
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
    horse: [['..b..........', '.bbk.........', 'bbbbk........', 'nb.bbk.......', '...bbbbbbbbk.', '...bbbbbbbbbk', '...bbbbbbbbbk', '...bb....bb.k', '...b.b..b.b..', '...b.b..b.b..', '...d.d..d.d..'], { b: 0x8a5a34, k: 0x3a2618, n: 0x2a1c14, d: 0x2a1c14 }],
    camel: [['.bb..........', 'nbbb..bb.....', '...b.bbbb....', '...bbbbbbbb..', '....bbbbbbbb.', '....bbbbbbb..', '....b.b.b.b..', '....d.d.d.d..'], { b: 0xc89a5a, n: 0x6b4a2a, d: 0x8a6438 }],
    pig: [['.pppppp.', 'npppppppt', '.ppppppp', '.d.d.d..'], { p: 0xe8a898, n: 0xc87868, t: 0xe8a898, d: 0xb87868 }],
    hen: [['r...', 'yww.', '.www', '..y.'], { r: 0xd03a2a, w: 0xf0e8d8, y: 0xe0a030 }],
    dog: [['bb....b', 'nbbbbb.', '.bbbbb.', '.b.b.b.'], { b: 0x7a5636, n: 0x241812 }],
    reindeer: [['w..w.........', 'w.ww.........', '.ww..........', '.bb..........', 'nbbbb........', '..wwbbbbbbb..', '...wbbbbbbbw.', '...bbbbbbbb..', '...b.b..b.b..', '...d.d..d.d..'], { b: 0x8a7460, w: 0xe8e0d0, n: 0x2a2018, d: 0x4a3c30 }],
    wolf: [['.g........', 'gggg....gg', 'nggggggggg', '..wgggggg.', '..g.g.g.g.'], { g: 0x7d7f84, w: 0xc8c8c8, n: 0x1c1c20 }],
  };
  for (const [k, b, m] of [['chestnut', 0xb06a34, 0xd8b078], ['grey', 0xc4c0b8, 0x7a7670], ['black', 0x443c38, 0x1c1816]]) PETS[k] = [PETS.horse[0], { b, k: m, n: 0x2a1c14, d: 0x2a1c14 }]; const COATS = ['horse', 'chestnut', 'grey', 'black']; // horses of other colours
  function beast(kind, step) { const [r, pal] = PETS[kind], w = r[0].length + 3, h = r.length + 2; return pic('a' + kind + step, w, h, w >> 1, h - 2, (set) => rows(set, 1, 1, step ? r.slice(0, -2).concat(r.slice(-2).map(l => '.' + l.slice(0, -1))) : r, pal), true, BEAST); }
  // where a roaming thing is now: it walks from spot to spot and rests (spots from its own hash)
  function roam(seed, now, r, rest = 0.55) { const T = 9000 + h2(seed, 1) * 9000, u = now / T + h2(seed, 2) * 50, k = Math.floor(u), f = Math.min(1, (u - k) / (1 - rest)), a = [h2(seed, k, 5) - 0.5, h2(seed, k, 6) - 0.5], b = [h2(seed, k + 1, 5) - 0.5, h2(seed, k + 1, 6) - 0.5]; return { x: (a[0] + (b[0] - a[0]) * f) * r, y: (a[1] + (b[1] - a[1]) * f) * r, go: f < 1, left: b[0] < a[0] }; }

  const VOICED = { cow: 'cow', ox: 'cow', sheep: 'sheep', goat: 'sheep', horse: 'snort', wolf: 'wolf', boar: 'pig', camel: 'snort', chestnut: 'snort', grey: 'snort', black: 'snort' }; // who is heard (audio.js)
  function animals(now) {
    const N = world.size, farms = TownPlan.farmland(), built = builtTiles(), st = Math.floor(now / 180); if (grazeWorld !== world) { grazing.clear(); herd.clear(); hunters.clear(); grazeWorld = world; }
    const dt = beastDt = Math.min(0.3, Math.max(0, (now - grazeAt) / 1000)); if (now - grazeAt > 2000) { herd.clear(); hunters.clear(); beastsFrom = now; } grazeAt = now; grazeMs = 0;
    for (let y = Math.max(0, Math.floor(Y0) - 1); y <= Math.min(N - 1, Y1 + 1); y++) for (let x = Math.max(0, Math.floor(X0) - 1); x <= Math.min(N - 1, X1 + 1); x++) {
      const i = y * N + x, t = world.tiles[y][x], r = h2(i, 31); if (t <= T.SHALLOW || built.has(i) || world.river[i]) continue;
      let kind = null, n = 1; const f = farms.get(i); if (f && f.m && f.m[1] === HOME_UP) for (const c of Farm.tilling(i)) if (drawLoad < 2 || (c.id & 1)) till(c, now);
      if (f) { const field = Farm.kindAt((x + 0.5) * A, (y + 0.5) * A); if (field === 'pasture') { if (f.ind === 'Sheep' || f.ind === 'Horse') { if (r < 0.7) { kind = f.ind === 'Sheep' ? 'sheep' : COATS[(h2(i, 9, 3) * 4) | 0]; n = f.ind === 'Sheep' ? 7 : 3; } } else if (r < 0.8) { kind = ['cow', 'sheep', 'cow', 'horse', 'sheep', 'goat'][(r * 7.5) | 0] || 'cow'; n = kind === 'sheep' ? 6 : 3; } } else if (r < 0.14) { hands(i, x, y, now, st); continue; } else if (field === 'strip' && r < 0.36) kind = 'ox'; }
      else if (r < 0.2 && herds().has(i)) { kind = herds().get(i); n = 4; }
      else if (t === T.FOREST) { if (r < 0.1) { kind = 'deer'; n = 3; } else if (r < 0.15) kind = 'rabbit', n = 2; else if (r < 0.18) kind = 'fox'; else if (r < 0.215) kind = 'boar', n = 2; else if (r < 0.225) kind = 'bear'; else if (r < 0.24) kind = 'wolf', n = 3; }
      else if (t === T.PLAIN) { if (r < 0.03) kind = 'horse', n = 3; else if (r < 0.05) kind = 'sheep', n = 5; else if (r < 0.09) kind = 'rabbit', n = 2; else if (r < 0.1) kind = 'deer', n = 2; }
      else if (t === T.DESERT) { if (r < 0.02) kind = 'camel', n = 3; } else if (t === T.MOUNTAIN) { if (r < 0.05) kind = 'goat', n = 3; } else if (t === T.SNOW && r < 0.02) kind = 'wolf', n = 3;
      if (!kind) continue;
      const l = pasture(i, x, y, now, f ? (kind === 'ox' ? 'strip' : 'pasture') : 'wild'); if (GAME.has(kind) && l.at.length && h2(i, 81) < 0.2) hunter(i, l.at[0], now); if (l.at.length) for (let q = 0; q < n; q++) graze(i * 7 + q, kind, l.at, now);
    }
    penned(now); hunt(now, dt); for (const [id, m] of herd) { if (m.taken) { if (m.seen !== now) herd.delete(id); continue; } if (m.down && m.seen === now) { put(carcass(m.kind), m.x, m.y, 0, !m.left); continue; } if (m.seen !== now) { m.al -= dt / 1.4; if (m.al <= 0 || !seen(m.x, m.y, 2)) { herd.delete(id); continue; } } ctx.globalAlpha = clamp(m.al); const step = m.go ? st & 1 : 0; (m.pen ? stand : put)(beast(m.kind, step), m.x, m.y, m.kind === 'rabbit' && m.go ? Math.abs(Math.sin(now / 120 + id)) * 3 : 0, !m.left); } ctx.globalAlpha = 1;
  }
  // Herds that live from open land: round the villages of camel and reindeer herders and of goatherds. Tile -> kind of beast, once a year
  const HERDS = { camel: ['camel', T.DESERT], reindeer: ['reindeer', T.SNOW], cheese: ['goat', T.MOUNTAIN] }; let herdMap = null, herdYear = -1, herdOf = null;
  function herds() {
    if (herdMap && herdYear === state.year && herdOf === state) return herdMap; const N = world.size; herdMap = new Map(); herdYear = state.year; herdOf = state;
    for (const v of state.villages || []) { const h = HERDS[v.kind]; if (!h || v.ruin > 0.5 || Settlers.coming(v)) continue; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const X = v.x + dx, Y = v.y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N || dx * dx + dy * dy > 17) continue; const t = world.tiles[Y][X]; if (t === h[1] || t === T.PLAIN) herdMap.set(Y * N + X, h[0]); } } return herdMap;
  }
  // Beasts in the yards of sheepfolds, studs... (PENS in workplaces.js), once the yard is finished in the picture; bees round the hives
  const pens = new WeakMap(), HIVES = new Set(['beehouse', 'apiary', 'vineyard']);
  function penned(now) {
    for (const p of plans) {
      const c = p.c; if (!c.village) continue; let L = pens.get(p); if (!L) pens.set(p, L = p.items.filter(i => i.t === 'lm' && (PENS[i.kind] || HIVES.has(i.kind))));
      for (const i of L) {
        const X = i.x / A, Y = i.y / A; if (!seen(X, Y, 0.6) || TownPlan.burnt(c, i) || !(S < TOWN_ZOOM ? TownMini.shows(c, i, Homes.WHOLE, Homes.WHOLE) : TownGround.shows(i, Homes.WHOLE, Homes.WHOLE))) continue; const id = 1e8 + ((i.x * 31 + i.y * 7919) | 0) * 16, P = PENS[i.kind];
        if (!P) { if (S >= TOWN_ZOOM && i.kind !== 'vineyard') for (let q = 0; q < 9; q++) { const a = now / (700 + h2(id, q) * 900) + q * 2, x = X + (Math.cos(a) * 0.12 + (h2(id, q, 2) - 0.5) * 0.34), y = Y + (Math.sin(a * 1.7) * 0.05 + (h2(id, q, 3) - 0.5) * 0.2); stand(bee(), x, y, 5 + Math.sin(a * 2.3) * 3 + h2(id, q, 4) * 5, false); } continue; }
        const at = []; for (let q = 0; q < 8; q++) at.push([(i.x + P[2] + 3 + h2(id, q, 11) * (P[4] - P[2] - 6)) / A, (i.y + P[3] + 2 + h2(id, q, 12) * (P[5] - P[3] - 3)) / A]); for (let q = 0; q < P[1]; q++) { graze(id + q, P[0] === 'horse' ? COATS[(h2(id, q, 13) * 4) | 0] : P[0], at, now); const m = herd.get(id + q); if (m) m.pen = true; }
      }
    }
  }
  const bee = () => pic('bee', 3, 3, 1, 1, (set) => { set(1, 1, 0xe8b030); set(2, 1, 0x2a2018); }, false, 1);
  // ---- hunters: poachers in woods and on the plains. One stalks a beast, stands still, draws and shoots; it falls or gets away; he carries it off ----
  const GAME = new Set(['deer', 'rabbit', 'boar', 'fox']), hunters = new Map(), wild = (X, Y) => TownGround.wetness(X * A, Y * A) < 0.2 && !TownGround.river(X * A, Y * A, 6) && !builtTiles().has(Math.floor(Y) * world.size + Math.floor(X)) && !Farm.covers(X * A, Y * A);
  function carcass(kind) { const [r, pal] = PETS[kind], w = r[0].length + 3, h = r.length + 2; return pic('dead' + kind, w, h, w >> 1, h - 2, (set) => rows(set, 1, 1, r.slice().reverse(), pal), true, BEAST); }
  function hunter(i, at, now) { let H = hunters.get(i); if (!H) hunters.set(i, H = { i, x: at[0], y: at[1], home: at, mode: 'rest', until: now + h2(i, 82) * 22000, al: 0, left: false, st: 0, n: 0, load: '' }); H.seen = now; }
  function hunt(now, dt) {
    for (const [i, H] of hunters) {
      if (H.seen !== now && !seen(H.x, H.y, 1)) { hunters.delete(i); continue; } const P = H.prey, was = H.mode; let to = null, pace = 0.3;
      if (was === 'rest') { H.al = Math.max(0, H.al - dt); if (now > H.until && H.seen === now) { H.x = H.home[0]; H.y = H.home[1]; H.load = ''; H.mode = 'seek'; H.until = now + 40000; } }
      else H.al = Math.min(1, H.al + dt);
      if (was === 'seek') { let b = null, bd = 5; if (now > (H.wait || 0)) for (const m of herd.values()) { if (!GAME.has(m.kind) || m.down || m.taken || m.al < 0.9) continue; const d = Math.hypot(m.x - H.x, m.y - H.y); if (d < bd) { bd = d; b = m; } } if (b && bd < 1.15) { H.prey = b; H.mode = 'aim'; H.until = now + 1500; H.left = b.x < H.x; } else if (b) { to = [b.x, b.y]; pace = bd < 2 ? 0.17 : 0.32; } else if (now > H.until) H.mode = 'home', H.until = now + 6000; }
      else if (was === 'aim') { if (now > H.until) { H.mode = 'shot'; H.from = [H.x, H.y]; H.goal = [P.x, P.y]; H.until = now + 420; heard('bow', H.x, H.y); } }
      else if (was === 'shot') { if (now > H.until) { if (h2(i, ++H.n, 83) < 0.65 && !P.down) { P.down = now; H.mode = 'fetch'; } else { const d = Math.hypot(P.x - H.x, P.y - H.y) || 1; P.scare = { x: P.x + (P.x - H.x) / d * 1.3, y: P.y + (P.y - H.y) / d * 1.3, till: now + 2600 }; H.mode = 'seek'; H.wait = now + 5000; H.until = now + 40000; } } }
      else if (was === 'fetch') { if (Math.hypot(P.x - H.x, P.y - H.y) > 0.1) to = [P.x, P.y]; else { H.mode = 'dress'; H.until = now + 3000; } }
      else if (was === 'dress') { if (now > H.until) { H.load = P.kind; P.taken = now + 50000; H.mode = 'home'; H.until = now + 9000; } }
      else if (was === 'home') { const a = h2(i, H.n, 84) * TAU; to = [H.x + Math.cos(a), H.y + Math.sin(a)]; if (now > H.until) { H.mode = 'rest'; H.until = now + 15000 + h2(i, H.n, 85) * 25000; } }
      H.go = false; if (to) { const a = Math.atan2(to[1] - H.y, to[0] - H.x), l = Math.min(pace * dt, Math.hypot(to[0] - H.x, to[1] - H.y)); for (const o of [0, 0.7, -0.7, 1.5, -1.5, 2.4]) { const c = Math.cos(a + o), s = Math.sin(a + o); if (!wild(H.x + c * 0.1, H.y + s * 0.08)) continue; H.x += c * l; H.y += s * l; H.st += l; H.go = true; if (Math.abs(c) > 0.2) H.left = c < 0; break; } if (!H.go && was === 'fetch') { H.mode = 'home'; H.until = now + 5000; } }
      if (H.al <= 0 || !seen(H.x, H.y, 0.5)) continue; ctx.globalAlpha = clamp(H.al); const f = H.go ? Math.floor(H.st / 0.05) & 1 : 0;
      if (was === 'dress') stand(TownFolk.figure((i * 37) % 160, 0, 5 + (Math.floor(now / 400) & 1), '', 'man'), H.x, H.y, 0, H.left); else stand(soldier('bow', [0x55683a, 0x6b5636, 0x4a5a44][i % 3], was === 'aim' ? 2 : was === 'shot' ? 3 : f), H.x, H.y, f, H.left);
      if (H.load) stand(carcass(H.load), H.x, H.y + 0.002, 9 + f, H.left); ctx.globalAlpha = 1; if (was === 'shot') { const u = 1 - (H.until - now) / 420; late2.push(() => shoot(H.from[0], H.from[1], H.goal[0], H.goal[1], 9, u, 7)); }
    }
  }
  // Where the beasts of a tile may be: up to nine spots with nothing in the way between any two of them (no fence, water, wall), so whoever walks from
  // one to another stays on its own ground. Looked at again every few seconds, and kept as long as they are good
  const grazing = new Map(), herd = new Map(); let grazeWorld = null, grazeAt = 0, beastsFrom = 0, beastDt = 0, grazeMs = 0; const NO_GRASS = { at: [] };
  function pasture(i, x, y, now, what) {
    let l = grazing.get(i); if (l && l.what === what && (now < l.till || grazeMs > 2)) return l; if (grazeMs > 2) return NO_GRASS; const t0 = performance.now(); // (a few tiles a frame) if (grazing.size > 6000) grazing.clear();
    const ok = (X, Y) => { const px = X * A, py = Y * A; if (TownGround.wetness(px, py) > 0.2 || TownGround.river(px, py, 6)) return false; if (what !== 'wild') { for (const [a, b] of [[0, 0], [-8, 0], [8, 0], [0, -7], [0, 4]]) if (Farm.kindAt(px + a, py + b) !== what) return false; return true; } return !builtTiles().has(Math.floor(Y) * world.size + Math.floor(X)) && !Farm.covers(px, py); };
    const clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 7); for (let k = 1; k < n; k++) if (!ok(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) return false; return true; };
    const at = l && l.what === what ? l.at.filter(p => ok(p[0], p[1])) : []; for (let q = 0; q < 16 && at.length < 9; q++) { const p = [x - 0.4 + h2(i, q, 8) * 1.8, y - 0.4 + h2(i, q, 9) * 1.8]; if (!at.some(o => o[0] === p[0] && o[1] === p[1]) && ok(p[0], p[1]) && at.every(o => clear(o, p))) at.push(p); }
    grazing.set(i, l = { what, at, till: now + 4000 + h2(i, 10) * 4000 }); grazeMs += performance.now() - t0; return l;
  }
  // One beast: it walks to a spot, grazes there a while, and goes on to the next; it comes and goes gently, never from one moment to the next
  function graze(id, kind, at, now) {
    let m = herd.get(id); if (m && m.taken) { if (now < m.taken) { m.seen = now; return; } herd.delete(id); m = null; } if (m && m.down) { if (now - m.down < 25000) m.seen = now; return; } if (m && m.kind !== kind) return; // (the other one goes first)
    const T = 9000 + h2(id, 1) * 9000, k = Math.floor(now / T + h2(id, 2) * 50), p = at[(h2(id, k, 5) * at.length) | 0]; if (!m) herd.set(id, m = { kind, x: p[0] + (h2(id, 3) - 0.5) * 0.08, y: p[1] + (h2(id, 4) - 0.5) * 0.06, al: now - beastsFrom < 400 ? 1 : 0, go: false, left: h2(id, 6) < 0.5, seen: 0 });
    const run = m.scare && now < m.scare.till, dx = run ? m.scare.x - m.x : p[0] + (h2(id, k, 7) - 0.5) * 0.1 - m.x, dy = run ? m.scare.y - m.y : p[1] + (h2(id, k, 8) - 0.5) * 0.08 - m.y, d = Math.hypot(dx, dy); if (d > 2.6 || (run && !wild(m.x + dx / d * 0.1, m.y + dy / d * 0.1))) { if (run) m.scare = null; if (d > 2.6) return; /* (it fades) */ } m.seen = now; m.al = Math.min(1, m.al + beastDt / 1.4); const v = run ? 0.8 * beastDt : (kind === 'rabbit' || kind === 'deer' || kind === 'fox' ? 0.3 : 0.13) * beastDt;
    m.go = d > 0.02; if (m.go) { m.x += dx / d * Math.min(v, d); m.y += dy / d * Math.min(v, d); if (Math.abs(dx) > 0.01) m.left = dx < 0; } if (VOICED[kind]) heard(VOICED[kind], m.x, m.y);
  }

  // ---- streets: townsfolk, dogs and carts (townfolk.js) ----
  const plans = [], tools = { stand, seen, beast, put, lay, tent: (...q) => tent(...q), campfire: (...q) => campfire(...q), smoke: (...q) => smoke(...q), glow: (...q) => glow(...q), around: (...q) => around(...q), open: (x, y) => open(x, y), spot: () => spot };
  // The training grounds: recruits in rows that thrust and step in time (not quite together), men at the dummies, archers at the butts,
  // a drill master and a drummer. How many there are comes from the recruits of the city.
  function drills(now) {
    for (const p of plans) {
      const c = p.c, far = S < TOWN_ZOOM; if (c.village || !(c.recruits > 1) || castleBesieged(state, c)) continue;
      let yards = drillOf.get(p); if (!yards) drillOf.set(p, yards = p.items.filter(i => i.kind === 'drill' || i.kind === 'drillS')); const open = yards.filter(i => (far ? TownMini.shows(c, i, Homes.WHOLE, Homes.WHOLE) : TownGround.shows(i, Homes.WHOLE, Homes.WHOLE))) /* (not before the ground is finished in the picture) */.slice(0, Math.max(1, trainingYards(c))); if (!open.length) continue;
      const col = colOf(state.owner[c.y * world.size + c.x]), men = Math.round(clamp(Math.sqrt(c.recruits / open.length) * 2.6, 5, 30));
      open.forEach((i, y) => {
        const small = i.kind === 'drillS', row = small ? 4 : 6, team = small ? Math.min(8, Math.ceil(men / 3)) : men, X = i.x / A, Y = i.y / A; if (!seen(X, Y, 1.2)) return; const sd = p.seed + y * 57, ep = Math.floor(now / 14000 + h2(sd, 1) * 9), task = Math.floor(h2(sd, ep, 2) * 3), beat = now / 900 + h2(sd, 3) * 5; heard(task === 1 ? 'blade' : 'drill', X, Y); heard('drum', X, Y); if (!small) heard('bow', X + 0.4, Y);
        for (let q = 0; q < team; q++) { // the ranks: pike thrusts, sword cuts, or marching to and fro
          const r = Math.floor(q / row), h = h2(sd, q), b = beat - h * 0.16 - r * 0.04, f = b % 1, k = q % row; let x = (small ? -12 : -18) + k * 7 + (h - 0.5), yy = (small ? 0 : -6) + r * 6.6 + (h2(sd, q, 4) - 0.5), pose = 0, left = false;
          if (task === 2) { const t = (now / 7000 + h2(sd, 5)) % 2, u = t > 1 ? 2 - t : t; left = t > 1; x += (u - 0.5) * (small ? 6 : 12); pose = Math.floor(now / 230 + h * 0.8) & 1; } else { pose = f < 0.35 ? 3 : 2; x += f < 0.35 ? 1.2 : 0; }
          stand(soldier(task === 1 ? 'sword' : 'pike', col, pose), X + x / A, Y + yy / A, 0, left);
        }
        for (let q = 0; q < (small ? Math.min(2, team >> 2) : Math.min(5, 1 + (men >> 3))); q++) { const b = now / (620 + h2(sd, q, 6) * 300) + h2(sd, q, 7); stand(soldier(q & 1 ? 'axe' : 'sword', col, b % 1 < 0.4 ? 3 : 2), X + ((small ? -18.5 : -28.5) + q * 8) / A, Y - (small ? 8 : 15) / A, 0, false); }
        for (let q = 0; q < (small ? 0 : 3); q++) { const u = (now / 3400 + h2(sd, q, 8)) % 1, ay = Y + (-13.5 + q * 10) / A, ax = X + 27 / A; stand(soldier('bow', col, u < 0.12 ? 3 : 2), ax - 0.02 - 0.03 * q, Y + (18 - q * 0.5) / A - 0.02 + q * 0.03, 0, false); if (u < 0.12) late2.push(() => shoot(ax - 0.02, Y + 17 / A, X + 28 / A, ay + 0.03, 8, u / 0.12, 10)); }
        stand(soldier('officer', col, 0), X + (small ? 0.22 : 0.4), Y + 2 / A, 0, true); stand(soldier('drum', col, Math.floor(beat * 2) & 1), X - (small ? 0.26 : 0.44), Y + (small ? 11 : 17) / A, 0, false);
      });
    }
  }
  // The farm hands of a tile: they go from one place where something grows to the next and work there, and there are none where nothing is tilled
  const handsAt = new Map(); let handsWorld = null;
  function hands(i, x, y, now, st) {
    if (handsWorld !== world || handsAt.size > 4000) { handsAt.clear(); handsWorld = world; } let l = handsAt.get(i);
    if (!l || now > l.till) { l = { till: now + 5000 + h2(i, 3) * 3000, at: [] }; for (let q = 0; q < 14; q++) { const X = x + h2(i, q, 21) * 1.2 - 0.1, Y = y + h2(i, q, 22) * 1.2 - 0.1; if ([[0, 0], [-0.09, 0], [0.09, 0], [0, -0.07], [0, 0.05]].every(([a, b]) => Farm.worked((X + a) * A, (Y + b) * A))) l.at.push([X, Y]); } handsAt.set(i, l); }
    const n = l.at.length; if (n < 3) return; for (let q = 0; q < (h2(i, 5) < 0.3 ? 2 : 1); q++) { const s = i * 7 + q, D = 9000 + h2(s, 1) * 6000, u = now / D + h2(s, 2) * 50, k = Math.floor(u), a = l.at[(h2(s, k, 5) * n) | 0], b = l.at[(h2(s, k + 1, 5) * n) | 0], f = Math.min(1, (u - k) * D / 1000 * 0.16 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.01)), go = f < 1; put(go ? person(s % 8 === 7 ? 3 : (i + q) % 40, st & 1) : worker(st >> 2 & 1), a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 0, b[0] < a[0]); }
  }
  // Who makes a new field (Farm.tilling): a man behind a plough and two oxen (a harrow in the mud of a paddy) goes up and down along the furrow the work has come to,
  // others break the clods with hoes, and behind them it is sown. Where the work is, is read from the picture itself, so that nobody ploughs grown corn
  const tillers = new Map(); let tillersOf = null;
  function till(c, now) {
    if (tillersOf !== world || tillers.size > 500) { tillers.clear(); tillersOf = world; } let C = tillers.get(c.key); if (!C || now - C.seen > 3000) tillers.set(c.key, C = { d: -1, s: -1, al: C ? 0.6 : 0, team: 0, seen: now, look: 0, to: 0, done: false, gone: h2(c.id, 71) * 100 });
    const dt = Math.min(0.2, Math.max(0, (now - C.seen) / 1000)); C.seen = now;
    if (now > C.look) { C.look = now + 260; const close = S >= TOWN_ZOOM; let to = -1, any = false; for (let k = 0; k < 24; k++) { const t = (k + 0.5) / 24; let n = 0, m = 0; for (const u of [0.22, 0.5, 0.78]) { const p = c.at(c.L * u, c.D * t), v = close ? TownGround.brokenAt(p[0], p[1]) : t < c.broken && t >= c.sown; if (v !== null) { m++; if (v) n++; } } if (m) any = true; if (n > 1 && t >= c.sown - 0.15) to = t; } if (any) C.to = to < 0 ? (c.broken < 0.3 ? 0 : 1) : to; C.done = C.to > 0.93; }
    const R = 4, move = (v, to, w) => (v < 0 ? to : v + Math.max(-w * dt, Math.min(w * dt, to - v))), front = Math.max(R + 2, Math.min(c.D - R - 2, C.to * c.D)); C.d = move(C.d, front, 7); C.s = move(C.s, Math.max(4, Math.min(C.d - 5, (c.sown + 0.06) * c.D)), 4); C.al = Math.min(1, C.al + dt); const mud = c.kind === 'paddy', big = h2(c.id, 72) < (c.kind === 'garden' ? 0 : 0.6);
    C.team = Math.max(0, Math.min(1, C.team + (big && !C.done ? dt : -dt) * 0.8)); const run = Math.max(8, c.L - 22), round = 2 * run + 2 * Math.PI * R; if (!C.done) C.gone += dt * 9; // (art pixels along its round: up one furrow, about, and down the next)
    const way = (g) => { g = ((g % round) + round) % round; let s, d; const bow = Math.PI * R; if (g < run) { s = g; d = R; } else if (g < run + bow) { const a = (g - run) / R; s = run + Math.sin(a) * R; d = Math.cos(a) * R; } else if (g < 2 * run + bow) { s = 2 * run + bow - g; d = -R; } else { const a = (g - 2 * run - bow) / R; s = -Math.sin(a) * R; d = -Math.cos(a) * R; } return c.at(11 + s, C.d + d); };
    if (C.team > 0.02) {
      ctx.globalAlpha = C.al * C.team; const gone = C.gone / A, r = Wagons.drive(putCart, (d) => way(C.gone - d * A), mud ? 'harrow' : 'plough', 0, gone, c.id >>> 0, true), b = way(C.gone - 20), hx = Math.cos(r.a), hy = Math.sin(r.a), v = Math.abs(hy) > Math.abs(hx) ? (hy > 0 ? 1 : 2) : 0;
      stand(TownFolk.figure((h2(c.id, 73) * 160) | 0, v, Math.floor(C.gone / 2.1) & 3, '', 'man'), b[0], b[1], 0, v === 0 && hx < 0); if (C.team > 0.9) heard('plod', r.x, r.y);
    }
    ctx.globalAlpha = C.al;
    const man = (q, d, slow, carry, sort) => { // goes from one spot along the furrow to the next and works there
      const T = 7000 + h2(c.id, q, 74) * 5000, u = now / T + h2(c.id, q, 75) * 9, k = Math.floor(u), s0 = 6 + h2(c.id * 7 + q, k, 76) * (c.L - 12), s1 = 6 + h2(c.id * 7 + q, k + 1, 76) * (c.L - 12), f = Math.min(1, (u - k) * T / 1000 * slow / (Math.abs(s1 - s0) || 1)), go = f < 1, p = c.at(s0 + (s1 - s0) * f, d), e = c.at(s0 + Math.sign(s1 - s0), d), o = c.at(s0, d), hx = e[0] - o[0], hy = e[1] - o[1], v = go && Math.abs(hy) > Math.abs(hx) ? (hy > 0 ? 1 : 2) : 0;
      stand(TownFolk.figure((h2(c.id, q, 77) * 160) | 0, v, go ? Math.floor(Math.abs(s1 - s0) * f / 2.1) & 3 : carry ? 4 : Math.floor(now / (330 + h2(c.id, q, 78) * 120)) & 1 ? 5 : 6, go || carry ? carry || 'hoe' : '', sort), p[0], p[1], 0, v === 0 && (go ? hx < 0 : h2(c.id, q, 79) < 0.5));
    };
    if (!C.done) for (let q = 0, n = h2(c.id, 81) < 0.5 ? 1 : big ? 0 : 2; q < n; q++) man(q, Math.max(3, Math.min(c.D - 2, C.d + (big ? -9 : 1) + q * 5)), 10, '', q ? 'woman' : 'man'); if (c.sown > 0 && C.s > 0) man(5, C.s, mud ? 3 : 5, 'basket', h2(c.id, 80) < 0.5 ? 'woman' : 'man'); // (the sower walks slowly, always along the edge of what is sown)
    ctx.globalAlpha = 1;
  }
  const drillOf = new WeakMap(); let late2 = [];
  const putCart = (p, x, y) => stand(p, x, y), RIDDEN = new Set(['cover', 'spice', 'gold']); // (their drivers sit on the wagon)
  function driver(r, look, gone, moving = true) { if (!r) return; const hx = Math.cos(r.h), hy = Math.sin(r.h), v = Math.abs(hy) > Math.abs(hx) ? (hy > 0 ? 1 : 2) : 0; stand(TownFolk.figure(look, v, moving ? Math.floor(gone * A / 2.1) & 3 : 4, 'staff', 'man'), r.x + hx * 0.15 + r.side[0] * 0.1, r.y + hy * 0.15 + r.side[1] * 0.1, 0, v === 0 && hx < 0); }
  function caravans(now) {
    for (const m of Traffic.list) {
      const go = !m.stopped && m.v > 0.03, at = (d) => Traffic.place(m.w, m.s - d); ctx.globalAlpha = m.al; const r = Wagons.drive(putCart, at, m.cargo, m.load, m.gone, m.id, go), guard = Traffic.guarded(m); if (!r) continue;
      Traffic.rig(m, at(guard ? -0.24 : -0.04), at(Wagons.length(m.cargo))); if (go) { heard('cart', r.x, r.y); heard('plod', r.x, r.y); } else if (m.stopped) heard('crate', r.x, r.y);
      if (guard) { const q = at(-0.2), w = at(-0.3), dx = w[0] - q[0], dy = w[1] - q[1], v = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 2) : 0; stand(TownFolk.figure(m.id % 160, v, go ? Math.floor(m.gone * A / 2.1) & 3 : 4, 'spear', 'guard'), q[0], q[1], 0, v === 0 && dx < 0); }
      if (m.stopped) { const w = Math.floor(now / 300) & 1; for (const s of [0.13, -0.13]) stand(worker(w ^ (s > 0 ? 1 : 0)), r.x + r.side[0] * s, r.y + r.side[1] * s, 0, s < 0); } else if (!RIDDEN.has(m.cargo)) driver(r, m.id % 160, m.gone, go);
    }
    ctx.globalAlpha = 1;
    for (const r of roadLines()) { if (roadDone(r)) continue; const cv = routeCurve(r); for (const [u] of roadEnds(r)) { const q = routePoint(cv, u); if (seen(q[0], q[1])) heard(world.tiles[q[1] | 0]?.[q[0] | 0] === T.FOREST ? 'chop' : 'pick', q[0], q[1]); if (seen(q[0], q[1])) for (let k = 0; k < 4; k++) stand(worker(Math.floor(now / 300 + k * 0.4) & 1), q[0] + (h2(k, 1) - 0.5) * 0.4, q[1] + (h2(k, 2) - 0.5) * 0.3, 0, k & 1); } }
  }

  // ---- soldiers. pose: 0/1 marching, 2/3 fighting, 4 fallen ----
  const STEEL = 0xc2cad2, WOOD = 0x7a5a38;
  function soldier(kind, col, pose) {
    const key = 's' + kind + col + '_' + pose;
    if (kind === 'horse') return pic(key, 32, 30, 14, 27, (set) => {
      const b = [0x7a4e2c, 0x4a3626, 0xa89a88][col % 3], d = mul(b, 0.7), g = pose & 1; if (pose === 4) { rect(set, 6, 23, 14, 4, b); ln(set, 20, 23, 24, 26, b); rect(set, 9, 21, 5, 3, col); return; }
      rect(set, 8, 15, 12, 5, b); rect(set, 8, 15, 9, 4, mul(col, 0.85)); rect(set, 18, 12, 3, 5, b); rect(set, 20, 10, 4, 3, b); set(23, 12, d); set(19, 11, d); ln(set, 7, 15, 5, 20, d); for (const [x, o] of [[8, g ? -1 : 1], [11, g ? 1 : 0], [16, g ? 2 : -1], [19, g ? 1 : 2]]) ln(set, x, 20, x + o, 26, d);
      rect(set, 12, 8, 4, 7, col); rect(set, 12, 4, 4, 4, STEEL); set(15, 6, 0x2a2420); set(13, 3, col); set(12, 2, col); rect(set, 15, 14, 2, 4, 0x4a3a2a); if (pose > 1) ln(set, 11, 12, 31, 11 + g, WOOD); else ln(set, 17, 14, 21, 0, WOOD); if (pose > 1) set(31, 11 + g, 0xf0f4f8); else set(21, 0, 0xf0f4f8);
    }, true, MAN + 0.04);
    return pic(key, 27, 28, 11, 25, (put0) => {
      const low = pose === 5, set = low ? (x, y, c) => { if (y < 21) put0(x, y + 5, c); } : put0, g = low ? 0 : pose & 1, /* (5: crouching among the trees, the legs folded under him) */ f = pose === 2 || pose === 3, d = mul(col, 0.72), sk = 0xe8c79a, X = f && g ? 11 : 10;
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
  function engine(kind, k, arm, st = 4) { // siege engines, heading k of 16; st 0-3: they are put together before the walls (timber, a bed on wheels, uprights, almost ready)
    return solid('eng' + kind + k + arm + (st < 4 ? '_' + st : ''), 84, 100, 42, 72, (x, y) => {
      const f = frame(x, y, k * TAU / 16), P = MAT.stripes(0x8d6a44, 0x7a5a38, 3), B = 0x5a4028; if (st < 4) for (let q = 0; q < 6 - st; q++) box(f, -15, 12 + (q % 3) * 2.8, 13 - q, 14.4 + (q % 3) * 2.8, q > 2 ? 2.4 : 0, q > 2 ? 4.8 : 2.4, 0x8d6a44, 0xb98f58); if (!st) { for (const s of [-6, 6]) box(f, -14, s - 1.2, 10, s + 1.2, 0, 2.6, 0x8d6a44, 0xa97b45); return; }
      if (st < 4) {
        for (const u of [-13, 13]) for (const s of [-8, 8]) drumY({ ...f, x: pt(f, u, 0, 0)[0], y: pt(f, u, 0, 0)[1] }, s, 4); for (const v of [-7, 7]) box(f, -18, v - 1.5, 18, v + 1.5, 4, 7, 0x9b7443, 0xb98f58); for (const u of [-16, 0, 16]) box(f, u - 1.5, -7, u + 1.5, 7, 4, 7, 0x8d6a44, 0xa97b45); if (st < 2) return;
        if (kind === 'tower') { const h = st === 2 ? 20 : 36; if (st === 3) box(f, -10, -9, 10, 9, 4, 22, (u, v) => (Math.floor(u) % 5 && v % 10 > 1.6 ? 0xb08a5a : 0x7a5a38), 0x7a5a38); for (const a of [-10, 10]) for (const b of [-9, 9]) line(pt(f, a, b, 4), pt(f, a, b, h), B, 2); for (const b of [-9, 9]) { line(pt(f, -10, b, h), pt(f, 10, b, h), B, 2); line(pt(f, -10, b, 6), pt(f, 10, b, h), B); } for (const a of [-10, 10]) line(pt(f, a, -9, h), pt(f, a, 9, h), B, 2); }
        else if (kind === 'ram') { for (const u of [-15, 0, 15]) for (const s of [-7, 7]) line(pt(f, u, s, 5), pt(f, u, s, 18), B, 2); if (st > 2) { for (const s of [-7, 7]) line(pt(f, -16, s, 18), pt(f, 16, s, 18), B, 2); line(pt(f, -16, 0, 26), pt(f, 16, 0, 26), B, 2); for (const u of [-15, 0, 15]) for (const s of [-7, 7]) line(pt(f, u, s, 18), pt(f, u, 0, 26), B); line(pt(f, -16, 0, 10), pt(f, 26, 0, 10), 0x6b4b2c, 4); } }
        else if (kind === 'cat') { for (const s of [-7, 7]) { line(pt(f, -4, s, 6), pt(f, 2, s, 26), B, 3); line(pt(f, 10, s, 6), pt(f, 2, s, 26), B, 3); } if (st > 2) { line(pt(f, 2, -7, 25), pt(f, 2, 7, 25), B, 3); line(pt(f, 5, 0, 20), pt(f, -27, 0, 12), 0x9b7443, 3); } }
        else { box(f, -14, -3, 14, 3, 7, 10, P, P); if (st > 2) for (const s of [-15, 15]) line(pt(f, 8, 0, 11), pt(f, 2, s, 13), B, 3); } return;
      }
      for (const u of [-13, 13]) for (const s of [-8, 8]) drumY({ ...f, x: pt(f, u, 0, 0)[0], y: pt(f, u, 0, 0)[1] }, s, 4);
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
  let crowd = 1; // fewer soldiers per army when very many armies are in view
  const MIXES = [['shield', 'pike', 'pike', 'gun', 'bow', 'sword'], ['pike', 'shield', 'axe', 'bow', 'gun', 'sword'], ['shield', 'sword', 'pike', 'gun', 'gun', 'bow']];
  function inView(a) { if (seen(a.vx, a.vy, 5)) return true; const w = armyWay(a); if (w && !a.fight) for (let k = w.length - 1; k >= 0; k -= 12) if (seen(w[k][0], w[k][1], 1)) return true; return false; } // (a marching column is up to ten tiles long: its tail is still there when its head has left the screen)
  function armies(now) {
    const list = [], jobs = []; let vis = 0; moveArmies(now); leavings(now);
    for (const a of state.corps) {
      if (!inView(a)) continue; list.push(a); vis += Math.min(500, Math.sqrt(a.vtr) * 12);
    }
    crowd = Math.ceil(Math.min(1, (S < TOWN_ZOOM ? 1500 : 2100) * [1, 0.5, 0.25, 0.15][drawLoad] / Math.max(1, vis)) * 8) / 8; // in steps, so that ranks do not reform with every nudge of the camera
    seeks = 2.5; shines = true; for (const a of list.sort((p, q) => p.vy - q.vy)) army(a, now, jobs); shines = false;
    return jobs;
  }
  // Every man walks by himself: his place in the ranks is only where he wants to be. He follows it like a weight on a spring, some men
  // quick and some slow, stands a little off it, shifts now and then, and his legs move with the ground he really covers.
  // Changing the formation (march, battle line, a turn, losses) only gives him another place, to which he walks.
  const MEN = 740, MF = 7, walkers = new WeakMap(); // per man: x, y, speed x, speed y, steps walked, faces left, known
  function walker(a, now) {
    let w = walkers.get(a); if (!w) walkers.set(a, w = { m: new Float32Array(MEN * MF), v: new Float32Array(MEN), idle: new Float32Array(MEN), odo: 0, t: now, dt: 0, sp: 0, x: a.vx, y: a.vy }); const gap = now - w.t;
    w.dt = clamp(gap / 1000, 0, 0.6); if (gap > 1500) { w.m.fill(0); w.v.fill(0); if (w.cls) w.cls.fill(-1); w.cols = w.men = w.hn = w.gn = w.cn = 0; w.x = a.vx; w.y = a.vy; } w.t = now; w.dx = a.vx - w.x; w.dy = a.vy - w.y; w.odo += Math.hypot(w.dx, w.dy); if (w.dt) w.sp += (Math.min(12, Math.hypot(w.dx, w.dy) / w.dt) - w.sp) * (1 - Math.exp(-w.dt / 0.25)); w.pace = Math.max(w.sp, (w.pace || 0) - w.dt * 0.3); w.x = a.vx; w.y = a.vy; return w;
  }
  // How fast a man goes at most (tiles a second): hardly faster than his army marches (`w.pace` = its marching speed, remembered for a while when it stops or
  // turns), so nobody has to run because the army turns; a bit more only when he is far behind. Without a limit men raced over the land at 90
  const runs = (w, behind, g) => Math.max(2.2, w ? Math.max(w.sp, w.pace || 0) : 0) * (1.02 + g * 0.08) + clamp((behind - 1.8) / 4) * 1.8;
  // Nobody turns round or starts at a word of command: when a battle was won all men once faced about in one frame and ran at full speed a tenth of a second later.
  // `faces`: he looks the other way only when he has wanted to for a moment of his own; `starts`: how fast he may be now (tiles a second), gaining speed from what he had (w.v)
  function faces(w, i, to, now, after) { const k = i * MF + 5, T = w.turns ||= new Float64Array(MEN); if (w.m[k] === to) T[i] = 0; else if (!T[i]) T[i] = now; else if (now - T[i] > after) { w.m[k] = to; T[i] = 0; } }
  const starts = (w, i, g, dt, want) => { const V = w.v[i]; if (V < 0.12 && want > 0.3) { if ((w.idle[i] += dt) < g * 0.55) return 0.1; } else w.idle[i] = 0; return Math.max(0.1, V) + (1.7 + g * 1.5 + w.sp * 0.6) * dt; };
  function walk(w, a, i, tx, ty, now, left, o) { // o: loose = how far off his place, every = ms between shifts, w0/w1 = slowest and quickest follower, far = longest lag on the march
    const m = w.m, k = i * MF, D = w.dice || (w.dice = new Float64Array(MEN * 8)), j = i * 8; // (his dice are thrown once, and those for a shift when he shifts: for all men in every frame it was a quarter of the cost of walking)
    if (!D[j + 7]) { D[j + 7] = 1; D[j] = h2(a.id, i, 21); D[j + 1] = h2(a.id, i, 22); D[j + 2] = h2(a.id, i, 23) - 0.5; D[j + 3] = h2(a.id, i, 25) - 0.5; D[j + 4] = NaN; }
    const h = D[j], g = D[j + 1], ep = Math.floor(now / (o.every * (0.6 + g)) + h * 9); if (D[j + 4] !== ep) { D[j + 4] = ep; D[j + 5] = (h2(i, ep, 24) - 0.5) * 0.8; D[j + 6] = (h2(i, ep, 26) - 0.5) * 0.8; }
    tx += (D[j + 2] + D[j + 5]) * o.loose; ty += (D[j + 3] + D[j + 6]) * o.loose;
    if (!open(tx, ty)) { tx = spot[0]; ty = spot[1]; } // his place is inside a house or a wall: he stands beside it
    if (!m[k + 6] && i < 600 && w.many && i >= w.many && !w.come) (w.since0 ||= new Float64Array(MEN))[i] = now;
    if (!m[k + 6]) { m[k] = tx; m[k + 1] = ty;
      m[k + 2] = m[k + 3] = 0; m[k + 4] = h * 8; m[k + 5] = left ? 1 : 0; m[k + 6] = 1;
      if (w.back && w.since0[i] > now - 60) return k; if (w.come) { w.since0 ||= new Float64Array(MEN); w.since0[i] = now; if (w.lead) { const q = w.lead.spots[(h * w.lead.spots.length) | 0]; m[k] = q[0] + (g - 0.5) * 0.06; m[k + 1] = q[1]; if (w.lead.gate) m[k + 6] = 2; } } return k; }
    if (m[k + 6] === 2) { // still on the training ground: out by its gate
      const [X, Y] = w.lead.gate, dx = X + (h - 0.5) * 0.12 - m[k], dy = Y - m[k + 1], d = Math.hypot(dx, dy), l = Math.min(d, (1.7 + g * 0.8) * w.dt); if (d > 0) { m[k] += dx / d * l; m[k + 1] += dy / d * l; } if (w.dt) { m[k + 2] = d ? dx / d * l / w.dt : 0; m[k + 3] = d ? dy / d * l / w.dt : 0; } m[k + 4] = (m[k + 4] + l / 0.05) % 1024; if (Math.abs(dx) > 0.02) m[k + 5] = dx < 0 ? 1 : 0; if (d - l < 0.04) m[k + 6] = 1; return k;
    }
    const f = Math.max(o.w0 + (o.w1 - o.w0) * g, 2 * w.sp / (0.6 + g * 0.8)), /* (a spring lags 2 x speed / f behind: at most about a tile, however fast the army marches) */ dt = w.dt, x0 = m[k], y0 = m[k + 1]; if (!dt) return k; let round = false;
    const behind = Math.hypot(tx - x0, ty - y0), late = (w.late ||= new Float32Array(MEN)); late[i] = behind > 3.5 ? late[i] + dt : behind < 2 ? 0 : late[i]; if (late[i] > 5) { late[i] = 0; m[k + 6] = 0; (w.since0 ||= new Float64Array(MEN))[i] = now; w.back = true; return k; } // (caught for good: he turns up with the others again)
    // (who follows that way leaves it only when the straight line has been free for a while: beside a bank it is free at one step and not at the next, and he turned round each time)
    const on0 = w.by && w.by.get(i), held = on0 && on0.way && now - on0.way < 700 && behind > 0.5; let off = false;
    if ((off = (floods.length && dryPart(x0, y0, tx, ty) < 1) || (w.solid && (behind > 1.2 || held) && !solidAt(x0, y0) && !clear(x0, y0, tx, ty))) || held) { // a river, or houses and walls and a good bit of way, lie between him and his place: he goes the way the army went, over the bridge and through the gate
      const L = w.trail || (w.trail = openTrail(w, column(a))), W = w.ways && w.ways.L === L ? w.ways : (w.ways = wayNumbers(L, w.ways));
      const E = on0 || {}; (w.by ||= new Map()).set(i, E); if (off) E.way = now; if (now - (E.last || 0) > 600) { E.round = null; E.id = undefined; } E.last = now;
      // Every point of the way has a number that stays the same while the army goes on: how far the army had come there (w.odo + p[5]). He remembers how far he has got (E.id) and never goes back
      // behind it. Where the way doubles back, as it often does before a bridge, stretches of it lie side by side: with the nearest point he was sent east by the one and west by the other, to and fro for good
      let n = -1, bd = 400; const want = w.want, own = want === undefined ? Math.max(0, nearestOn(W, tx, ty, 0, L.length, 1e9)) : numberOn(W, w.odo, want);
      const mine = L.length ? w.odo + L[own][5] : 0, dir = E.id === undefined || Math.abs(mine - E.id) < 0.15 ? E.dir || 0 : mine > E.id ? 1 : -1; if (dir !== E.dir) { E.dir = dir; if (dir * (E.was || dir) < 0) E.id = undefined; if (dir) E.was = dir; }
      for (let turn = 0; turn < 2 && n < 0; turn++) { if (turn) E.id = undefined; let q0 = 0, q1 = L.length; if (E.id !== undefined) { if ((E.was || 1) > 0) { while (q1 > 0 && w.odo + W.at[q1 - 1] - E.id < -0.15) q1--; } else while (q0 < q1 && E.id - w.odo - W.at[q0] < -0.15) q0++; } /* (the numbers fall from the head of the way to its end) */ n = nearestOn(W, x0, y0, q0, q1, bd); if (n >= 0) bd = (W.x[n] - x0) ** 2 + (W.y[n] - y0) ** 2; if (n >= 0 && bd > 9 && E.id !== undefined) { n = -1; bd = 400; } }
      if (n >= 0 && bd < 0.12) { for (let q = own; q !== n; q += Math.sign(n - own)) if ((W.x[q] - x0) ** 2 + (W.y[q] - y0) ** 2 < 0.12 && clear(x0, y0, L[q][0], L[q][1])) { n = q; break; } E.id = w.odo + L[n][5]; }
      const to = Math.sign(own - n), along = (k) => Math.max(0, Math.min(L.length - 1, to ? (to < 0 ? Math.max(own, n - k) : Math.min(own, n + k)) : n)); // (his place may lie behind him: then he goes back, or lets the column come up)
      if (to > 0 && w.go && bd < 0.12) { m[k + 2] = m[k + 3] = 0; return k; }
      if (E.st === undefined || behind < 1.5 || Math.hypot(x0 - E.sx, y0 - E.sy) > 0.25) { E.sx = x0; E.sy = y0; E.st = now; } // where and when he last got on
      if (n < 0 || now - E.st > 2500) { E.st = undefined; if (behind > 1.5) { m[k + 6] = 0; (w.since0 ||= new Float64Array(MEN))[i] = now; w.back = true; } return k; } // (no way on: he turns up with the others again)
      const v = Math.min(1.7 + g * 0.8 + Math.max(0, behind - 0.8) * 3.5, runs(w, behind, g), starts(w, i, g, dt, behind)) * dt, on = bd < 0.12, p = L[on ? along(2 + Math.floor(v * 10)) : n], side = (h - 0.5) * 0.2; let X = p[0] - p[3] * side, Y = p[1] + p[2] * side; // (the farther behind the faster: an army never leaves its men behind)
      // (who has begun to go round something goes on to the end of it: after one step back the straight way looked free again, and he turned round)
      if (E.round && (!E.L || Math.hypot(E.round[0] - x0, E.round[1] - y0) < 0.15 || now > E.round[2])) E.round = null;
      const about = E.round && corner(E, x0, y0, E.round[0], E.round[1], now); if (about) { X = about[0]; Y = about[1]; } else if (E.round = null, blocked.length && !clear(x0, y0, X, Y)) {
        // The nearest point of that way may be the middle of a bridge, while he stands on the bank beside it: he goes to the nearest point he can walk to straight, back to the head of the bridge if need be
        if (!on && E.aim && now < E.till2 && Math.hypot(E.aim[0] - x0, E.aim[1] - y0) > 0.1 && clear(x0, y0, E.aim[0], E.aim[1])) { X = E.aim[0]; Y = E.aim[1]; }
        else {
          let q = null; if (on) { for (let j = 2; j > 0 && !q; j--) { const e = L[along(j)]; if (e !== L[n] && clear(x0, y0, e[0], e[1])) q = e; } } /* (never the point he stands on) */ else for (let j = 0; j <= 40 && !q; j += 2) for (const e of [n - j, n + j]) if (!q && e >= 0 && e < L.length && Math.hypot(L[e][0] - x0, L[e][1] - y0) < 3 && clear(x0, y0, L[e][0], L[e][1])) q = L[e];
          E.aim = q; E.till2 = now + 300 + h * 200; const e = L[on ? along(1) : n]; if (!q && (q = corner(E, x0, y0, e[0], e[1], now))) E.round = [e[0], e[1], now + 5000]; if (q) { X = q[0]; Y = q[1]; } else if (solidAt(x0, y0) && !open(x0, y0)) { X = spot[0]; Y = spot[1]; }
        }
      }
      const l = Math.hypot(X - x0, Y - y0) || 1, c = Math.min(1, v / l); X = x0 + (X - x0) * c; Y = y0 + (Y - y0) * c;
      if (slideBy(x0, y0, X, Y)) { X = slid[0]; Y = slid[1]; }
      m[k] = X; m[k + 1] = Y; m[k + 2] = (X - x0) / dt; m[k + 3] = (Y - y0) / dt; m[k + 4] = (m[k + 4] + Math.min(Math.hypot(X - x0, Y - y0) / 0.05, dt * (6 + h * 3))) % 1024; if (Math.abs(X - x0) > 0.1 * dt) faces(w, i, X < x0 ? 1 : 0, now, 160 + h * 240); w.v[i] = Math.hypot(X - x0, Y - y0) / dt; return k;
    }
    if (w.solid) { // a house or a wall lies between him and his place: he goes round it
      if (solidAt(x0, y0)) { if (!open(x0, y0)) { tx = spot[0]; ty = spot[1]; round = true; } }
      else if (!clear(x0, y0, tx, ty)) {
        round = true; const E = (w.by ||= new Map()).get(i) || {}; w.by.set(i, E); const q = corner(E, x0, y0, tx, ty, now);
        if (q) { tx = q[0]; ty = q[1]; } else { if (E.bad > 4) { E.bad = 0; m[k + 6] = 0; (w.since0 ||= new Float64Array(MEN))[i] = now; w.back = true; return k; } tx = x0; ty = y0; } // (no way at all: he turns up with the others again)
      }
    }
    const e = Math.exp(-f * dt); let sx = 0, sy = 0; // critically damped spring, exact for any frame time
    for (let j = 0; j < 2; j++) { const t = j ? ty : tx, d = m[k + j] - t, q = (m[k + 2 + j] + f * d) * dt; m[k + 2 + j] = (m[k + 2 + j] - f * q) * e; const z = t + (d + q) * e; if (j) sy = z - y0; else sx = z - x0; }
    // of his own he goes no faster than a man can run; the march of the whole army is added to that, less a bit of lag
    const lag = Math.hypot(x0 - tx, y0 - ty), pull = round ? 0 : clamp(lag / (o.far * (0.6 + h)) - 0.35), rx = sx - w.dx * pull, ry = sy - w.dy * pull, r = Math.hypot(rx, ry), max = (1.5 + g * 0.9 + Math.max(0, lag - 1.5) * 1.5) * dt, c = r > max ? max / r : 1;
    m[k] = x0 + w.dx * pull + rx * c; m[k + 1] = y0 + w.dy * pull + ry * c; if (w.solid && slideBy(x0, y0, m[k], m[k + 1])) { m[k] = slid[0]; m[k + 1] = slid[1]; m[k + 2] = (m[k] - x0) / dt; m[k + 3] = (m[k + 1] - y0) / dt; } if (!open(m[k], m[k + 1])) { const q = Math.hypot(spot[0] - m[k], spot[1] - m[k + 1]) < 0.16 ? 1 : Math.min(1, dt * 7); m[k] += (spot[0] - m[k]) * q; m[k + 1] += (spot[1] - m[k + 1]) * q; } if (floods.length && flooded(m[k], m[k + 1]) && !flooded(x0, y0)) { m[k] = x0; m[k + 1] = y0; m[k + 2] = m[k + 3] = 0; } /* (nobody is pushed off the bank) */ let v = Math.hypot(m[k] - x0, m[k + 1] - y0); { const q = Math.min(runs(w, behind, g), starts(w, i, g, dt, behind)) * dt; if (v > q) { m[k] = x0 + (m[k] - x0) * q / v; m[k + 1] = y0 + (m[k + 1] - y0) * q / v; m[k + 2] = (m[k] - x0) / dt; m[k + 3] = (m[k + 1] - y0) / dt; v = q; } }
    if (c < 1) { m[k + 2] = (m[k] - x0) / dt; m[k + 3] = (m[k + 1] - y0) / dt; }
    m[k + 4] = (m[k + 4] + Math.min(v / (0.045 + g * 0.015), dt * (6 + h * 3))) % 1024; // steps, never a blur of legs
    w.v[i] = dt ? v / dt : 0; const vx = m[k + 2]; if (Math.abs(vx) > 0.25 && !o.hold) faces(w, i, vx < 0 ? 1 : 0, now, 160 + h * 240); else if (h2(i, ep, 27) < 0.5 || o.hold) faces(w, i, left ? 1 : 0, now, 150 + h * 1100);
    return k;
  }
  // Where a newly raised army comes from: the training ground of its town (one that is finished in the picture), else the houses round the middle.
  // pts: its way by the streets to where the corps began; spots: where its men step out one after another; gate: the way out of the training ground
  function walled(x0, y0, x1, y1) { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 8); for (let k = 0; k <= n && n && state.wallBlock; k++) if (state.wallBlock.has(Math.floor(y0 + (y1 - y0) * k / n) * world.size + Math.floor(x0 + (x1 - x0) * k / n))) return true; return false; }
  function setOut(a) {
    const c = a.home; if (!c || c.barracks || c.village || lodOf(cam.scale) < 3 || !state.cities.includes(c)) return null; view(); if (!seen(c.x, c.y, 8)) return null;
    const p = TownPlan.peek(c), g = p && TownFolk.net(p); let e = g ? g.near(a.x * A, a.y * A, 300) : -1; if (e < 0) return null;
    if (walled(g.pts[e][0] / A, g.pts[e][1] / A, a.x, a.y)) { // the nearest street lies behind a wall: the nearest one on this side of it
      const L = []; g.pts.forEach((q, i) => { const d = Math.hypot(q[0] / A - a.x, q[1] / A - a.y); if (g.part[i] && d < 6) L.push([d, i]); }); const q = L.sort((q, r) => q[0] - r[0]).find(q => !walled(g.pts[q[1]][0] / A, g.pts[q[1]][1] / A, a.x, a.y)); if (q) e = q[1];
    }
    const far = S < TOWN_ZOOM, long = (L) => { let l = 0; for (let k = 1; k < L.length; k++) l += Math.hypot(L[k][0] - L[k - 1][0], L[k][1] - L[k - 1][1]); return l / A; };
    const from = (n) => { const L = TownFolk.way(g, n, e); return L && L.length ? L : null; }, yards = [];
    for (const i of p.items) { if (i.kind !== 'drill' && i.kind !== 'drillS') continue; const d = i.d / 2 + 3, o = { i, x: i.x - Math.sin(i.a) * d, y: i.y + Math.cos(i.a) * d }; o.n = g.near(o.x, o.y, 150); if (o.n < 0 || walled(o.x / A, o.y / A, g.pts[o.n][0] / A, g.pts[o.n][1] / A)) continue; if (!(far ? TownMini.shows(c, o.i, Homes.WHOLE, Homes.WHOLE) : TownGround.shows(o.i, Homes.WHOLE, Homes.WHOLE))) continue; const L = from(o.n); if (L) yards.push({ o, L, l: long(L) }); }
    yards.sort((q, r) => q.l - r.l); const near = yards.filter(q => q.l < yards[0].l + 4), Y = near.length ? near[a.id % near.length] : null; let pts, spots = [], gate = null;
    if (Y) { const { i } = Y.o, small = i.kind === 'drillS'; gate = [Y.o.x / A, Y.o.y / A]; pts = [gate, ...Y.L.map(q => [q[0] / A, q[1] / A])]; for (let q = 0; q < 24; q++) spots.push([(i.x + ((q % 6) - 2.5) * (small ? 4 : 7)) / A, (i.y + (((q / 6) | 0) - 1) * 6.6) / A]); }
    else { const L = g.mid >= 0 && from(g.mid); if (!L) return null; pts = L.map(q => [q[0] / A, q[1] / A]); const [x, y] = L[0]; spots = g.homes.map(o => [o.x / A, o.y / A, Math.hypot(o.x - x, o.y - y)]).sort((q, r) => q[2] - r[2]).slice(0, 7).filter(q => q[2] < 130); if (!spots.length) spots = [pts[0]]; }
    const N = world.size, [x0, y0] = pts[pts.length - 1]; // the last piece, from the last street to the place, never leads through a wall
    if (walled(x0, y0, a.x, a.y)) { const L = landPath(world, state, { x: Math.floor(x0), y: Math.floor(y0) }, { x: Math.floor(a.x), y: Math.floor(a.y) }); if (!L || L.length > 30) return null; for (let k = 1; k < L.length - 1; k++) pts.push([L[k] % N + 0.5, Math.floor(L[k] / N) + 0.5]); }
    return { pts, spots, gate };
  }
  // The places in the ranks. Every man keeps his weapon; shields and pikes stand in front. When the shape changes much, the men sort
  // themselves into the new rows by where they stand, so nobody crosses the whole army.
  function ranks(w, a, total, cols, mixr, ang) {
    const turn = w.ang === undefined ? 9 : Math.abs(Math.atan2(Math.sin(ang - w.ang), Math.cos(ang - w.ang)));
    if (w.cols && w.n >= total && w.n - total <= w.n * 0.12 && w.mix === mixr && (w.cols === cols || Math.abs(w.cols - cols) <= 1 && w.n === total || w.t - w.since < 700 || comers(a)) && (turn < 0.9 || w.t - w.since < 500)) return w.slot;
    if (w.cols && comers(a) && total > w.n && w.mix === mixr && turn < 0.9) { // men of another army fall in: they lengthen the rear rank from its middle outward, and nobody else changes his place
      let last = 0, n = 0, lo = 0, hi = 0; for (let q = 0; q < w.n; q++) { const [R, c] = w.slot[q]; if (R > last) { last = R; n = 0; } if (R < last) continue; lo = n ? Math.min(lo, c) : c; hi = n ? Math.max(hi, c) : c; n++; }
      for (let q = w.n; q < total; q++) { if (n >= w.cols) { last++; n = lo = hi = 0; } w.slot[q] = [last, n ? (hi <= -lo ? ++hi : --lo) : 0, w.cls && w.cls[q] >= 0 ? mixr[w.cls[q]] : mixr[0]]; n++; } w.n = total; return w.slot;
    }
    const nx = -Math.sin(ang), ny = Math.cos(ang), men = Array.from({ length: total }, (_, q) => ({ q, r: w.cls && w.cls[q] >= 0 ? w.cls[q] : Math.floor(((q * 0.618034 + 0.13) % 1) * 6), l: w.m[q * MF + 6] ? w.m[q * MF] * nx + w.m[q * MF + 1] * ny : a.vx * nx + a.vy * ny + (((q * 0.7549) % 1) - 0.5) * 2 }));
    men.sort((p, q) => p.r - q.r || p.q - q.q); const slot = new Array(total);
    for (let r = 0; r * cols < total; r++) { const row = men.slice(r * cols, (r + 1) * cols).sort((p, q) => p.l - q.l); row.forEach((p, c) => { slot[p.q] = [r, c - (row.length - 1) / 2, mixr[p.r]]; }); }
    w.cols = cols; w.n = total; w.mix = mixr; w.ang = ang; w.since = w.t; return w.slot = slot;
  }
  // ---- castle walls and the men in front of them ----
  // A picture of the ground a castle covers (4 cells per tile): 1 = inside its walls or on them. Armies of others stay off it.
  const keeps = new WeakMap(), KR = 14;
  function keep(c) {
    const cs = c.castle; let k = keeps.get(cs.segs); if (k) return k; const { P, nb } = TownCastle.geo(c), D = KR * 8, N = world.size, m = new Uint8Array(D * D), ring = new Set(cs.segs.map(g => g.i)), L = P.map(p => [p[0] / A - c.x + KR, p[1] / A - c.y + KR]);
    for (const i of cs.region) if (!ring.has(i)) { const X = ((i % N) - c.x + KR) * 4, Y = (((i / N) | 0) - c.y + KR) * 4; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) m[(Y + y) * D + X + x] = 1; }
    L.forEach((p, q) => { for (const n of nb[q].concat(q)) for (let u = 0; u <= 0.5; u += 0.125) { const wx = (p[0] + (L[n][0] - p[0]) * u) * 4, wy = (p[1] + (L[n][1] - p[1]) * u) * 4; for (let y = Math.floor(wy - 2); y <= wy + 2; y++) for (let x = Math.floor(wx - 2); x <= wx + 2; x++) if (Math.hypot(x + 0.5 - wx, y + 0.5 - wy) < 1.75) m[y * D + x] = 1; } }); // the wall itself, 0.44 tiles to each side
    k = { m, x: c.x - KR, y: c.y - KR, D }; keeps.set(cs.segs, k); return k;
  }
  const inKeep = (k, x, y) => { const X = Math.floor((x - k.x) * 4), Y = Math.floor((y - k.y) * 4); return X >= 0 && Y >= 0 && X < k.D && Y < k.D && k.m[Y * k.D + X] === 1; };
  // Where nobody can stand: houses, gardens, drill grounds and standing walls, in cells of 4 art pixels, each with the nearest open cell. Made anew when the town changes.
  const grounds = new WeakMap(); let blocked = []; // blocked: those near the army that is being drawn
  function solidGround(c) {
    const had = grounds.get(c); if (had && had.year === state.year && had.size === c.size) return had;
    const p = TownPlan.peek(c); if (!p) return had || null; const cs = c.castle, key = p.rev + '|' + (c.homes && c.homes.size ? Math.floor(state.year / 24) : 0) + '|' + c.size + '|' + TownPlan.level(c) + '|' + (cs ? cs.segs.reduce((a, s) => { const g = TownCastle.left(c, s); return a + (g.on && g.hp > 0 ? g.i % 9973 : 0); }, 0) : 0); let g = had; if (g && g.key === key) { g.year = state.year; return g; }
    let [x0, y0, x1, y1] = p.box; const P = cs ? TownCastle.geo(c).P : []; for (const q of P) { x0 = Math.min(x0, q[0] - A); y0 = Math.min(y0, q[1] - A); x1 = Math.max(x1, q[0] + A); y1 = Math.max(y1, q[1] + A); }
    x0 = Math.floor(x0 / 4) * 4; y0 = Math.floor(y0 / 4) * 4; const w = Math.ceil((x1 - x0) / 4), h = Math.ceil((y1 - y0) / 4), m = new Int32Array(w * h).fill(-1), full = [], walls = cs ? new Uint8Array(w * h) : null;
    const set = (X, Y) => { if (X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X] === -1) { m[Y * w + X] = -2; full.push(Y * w + X); } };
    for (const i of p.items) {
      const st = i.t === 'prop' ? 0 : TownPlan.stage(c, i) & 15; if (!st || st === Homes.WEEDS) continue; const cs2 = Math.cos(i.a), sn = Math.sin(i.a), hw = i.w / 2 + 2, hd = i.d / 2 + 2, r = Math.hypot(hw, hd);
      for (let Y = Math.floor((i.y - r - y0) / 4); Y <= (i.y + r - y0) / 4; Y++) for (let X = Math.floor((i.x - r - x0) / 4); X <= (i.x + r - x0) / 4; X++) { const px = x0 + X * 4 + 2 - i.x, py = y0 + Y * 4 + 2 - i.y; if (Math.abs(px * cs2 + py * sn) <= hw && Math.abs(-px * sn + py * cs2) <= hd) set(X, Y); }
    }
    if (cs) cs.segs.forEach((s, k) => { s = TownCastle.left(c, s); if (!s.on || s.hp <= 0 || s.type === 'gate') return; const nb = TownCastle.geo(c).nb[k], r = s.type === 'tower' ? 15 : 10; for (const n of nb.concat(k)) for (let u = 0; u <= 0.5; u += 0.08) { const wx = P[k][0] + (P[n][0] - P[k][0]) * u, wy = P[k][1] + (P[n][1] - P[k][1]) * u, q = u < 0.2 ? r : 10; for (let Y = Math.floor((wy - q - y0) / 4); Y <= (wy + q - y0) / 4; Y++) for (let X = Math.floor((wx - q - x0) / 4); X <= (wx + q - x0) / 4; X++) if (Math.hypot(x0 + X * 4 + 2 - wx, y0 + Y * 4 + 2 - wy) <= q && X >= 0 && Y >= 0 && X < w && Y < h) { set(X, Y); walls[Y * w + X] = 1; } } });
    if (cs) TownCastle.moat(p, (wx, wy, r) => { for (let Y = Math.floor((wy - r - y0) / 4); Y <= (wy + r - y0) / 4; Y++) for (let X = Math.floor((wx - r - x0) / 4); X <= (wx + r - x0) / 4; X++) if (Math.hypot(x0 + X * 4 + 2 - wx, y0 + Y * 4 + 2 - wy) <= r + 1) set(X, Y); }); // nor in the moat
    spread(m, w, full);
    grounds.set(c, g = { m, w, h, walls, x0, y0, key, year: state.year, size: c.size }); return g;
  }
  function spread(m, w, full) { // the open ground (-1) spreads into the solid cells (-2), ring by ring: each gets its nearest open cell
    let ring = []; const DD = [1, -1, w, -w];
    for (const i of full) for (const d of DD) { const j = i + d; if (j >= 0 && j < m.length && m[j] === -1) { ring.push(i, j); break; } }
    while (ring.length) { const next = []; for (let q = 0; q < ring.length; q += 2) { const i = ring[q]; if (m[i] !== -2) continue; m[i] = ring[q + 1]; for (const d of DD) { const j = i + d; if (j >= 0 && j < m.length && m[j] === -2) next.push(j, ring[q + 1]); } } ring = next; }
  }
  // Rivers, lakes and the sea in the same way, in blocks of 8 x 8 tiles (and one tile around): the water but for the decks of its bridges
  const FLOOD = 8, floodMaps = new Map(); let floodOf = null, floods = [];
  function floodMap(bx, by) {
    const N = world.size, key = by * 1000 + bx, x0 = bx * FLOOD - 1, y0 = by * FLOOD - 1, D = FLOOD + 2; let sig = 0, any = false, had = floodMaps.get(key); if (had && had.year === state.year) return had.m ? had : null;
    for (let y = Math.max(0, y0); y < Math.min(N, y0 + D); y++) for (let x = Math.max(0, x0); x < Math.min(N, x0 + D); x++) { const i = y * N + x; if (!world.river[i]) { if (isWater(world, x, y)) any = true; continue; } any = true; const l = state.bridgeTiles && state.bridgeTiles.get && !deckShut().has(i) && state.bridgeTiles.get(i); if (l) for (const j of l) sig = (sig + (i + 1) * (j + 7)) % 1e9; }
    if (had && had.sig === sig) { had.year = state.year; return had.m ? had : null; }
    if (!any) { floodMaps.set(key, { year: state.year, sig, m: null }); return null; }
    const w = D * 16, m = new Int32Array(w * w).fill(-1), full = [], shore = new Map(), N2 = (x, y) => x >= 0 && y >= 0 && x < N && y < N && isWater(world, x, y);
    const sea = (X, Y) => { const x = Math.floor(X), y = Math.floor(Y), k = y * 1024 + x; let v = shore.get(k); if (v === undefined) { v = false; for (let j = -1; j <= 1 && !v; j++) for (let i = -1; i <= 1; i++) if (N2(x + i, y + j)) { v = true; break; } shore.set(k, v); } return v && TownGround.wetness(X * A, Y * A) > 0.5 && !onBridge(X, Y, 0.15); };
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const X = x0 + (x + 0.5) / 16, Y = y0 + (y + 0.5) / 16; if (sea(X, Y) || (TownGround.river(X * A, Y * A, 2) && !onBridge(X, Y, 0.15))) { m[y * w + x] = -2; full.push(y * w + x); } }
    spread(m, w, full); const g = { m, w, h: w, x0: x0 * A, y0: y0 * A, year: state.year, sig }; floodMaps.set(key, g); return g;
  }
  function floodsNear(x, y, r) {
    if (floodOf !== world) { floodOf = world; floodMaps.clear(); } if (floodMaps.size > 400) floodMaps.clear();
    const L = []; for (let b = Math.floor((y - r) / FLOOD); b <= (y + r) / FLOOD; b++) for (let a = Math.floor((x - r) / FLOOD); a <= (x + r) / FLOOD; a++) if (a >= 0 && b >= 0) { const g = floodMap(a, b); if (g) L.push(g); } return L;
  }
  const flooded = (x, y) => { if (!floods.length || x < 0 || y < 0) return false; const b = wetCells(floods, x, y).b; return b !== null && b[cellAt(x, y)] === 0; };
  // How far (0-1) can one walk straight from one place to another before a river is in the way? (1 = all the way)
  const dryPart = (x0, y0, x1, y1) => (floods.length ? freePart(wetCells, floods, x0, y0, x1, y1, 0.07) : 1);
  const spot = [0, 0];
  function open(x, y) { // is this place (tiles) solid? then the nearest open one is in `spot`
    for (const g of nearBy(x, y)) { const X = Math.floor((x * A - g.x0) / 4), Y = Math.floor((y * A - g.y0) / 4); if (X < 0 || Y < 0 || X >= g.w || Y >= g.h) continue; const t = g.m[Y * g.w + X]; if (t < 0) continue; spot[0] = (g.x0 + (t % g.w) * 4 + 2) / A; spot[1] = (g.y0 + ((t / g.w) | 0) * 4 + 2) / A; return false; } return true;
  }
  // Nobody walks through a house or a wall. `clear`: can one walk straight from one place to the other? (who stands inside something solid may come out of it)
  // A square of 8 x 8 tiles: L = those of `blocked` that reach into it, b = one map of its cells (4 px) for all of them: 0 = solid, else so many cells round this one are
  // free (never beyond the edge of the square). So whoever looks along a line strides over open ground instead of asking every list at every step; null = nothing in it.
  // `hit` = which cells of such a map count: there are three kinds, what is solid, castle walls and water
  const SQ = 8 * A / 4, FREE = { L: [], b: null };
  function cellsOf(hit) {
    const squares = new Map(), areasOf = new WeakMap(); let areaOf = null, areaN = 0, areaM = null, areaK = -1, areaL = null, areaK2 = -1, areaL2 = null; // (the two squares asked for last: men look step by step, and often from one square into the next)
    function squareOf(k, L) { // (kept from frame to frame, as long as the same things stand there)
      let l = squares.get(k); if (!l) { if (squares.size > 500) squares.clear(); squares.set(k, l = []); } for (const e of l) if (e.L.length === L.length && e.L.every((g, q) => g === L[q])) return e;
      const x0 = (k & 4095) * SQ, y0 = (k >> 12) * SQ, b = new Uint8Array(SQ * SQ).fill(99); let any = false;
      for (const g of L) { const ox = g.x0 / 4 - x0, oy = g.y0 / 4 - y0; for (let Y = Math.max(0, oy); Y < Math.min(SQ, oy + g.h); Y++) for (let X = Math.max(0, ox), i = (Y - oy) * g.w + X - ox, e = Math.min(SQ, ox + g.w); X < e; X++, i++) if (hit(g, i)) { b[Y * SQ + X] = 0; any = true; } }
      if (any) { // how far is the nearest solid cell, or the edge? Once from the upper left, once from the lower right
        for (let Y = 0, i = 0; Y < SQ; Y++) for (let X = 0; X < SQ; X++, i++) if (b[i]) b[i] = !X || !Y || X === SQ - 1 || Y === SQ - 1 ? 1 : Math.min(b[i], b[i - 1] + 1, b[i - SQ - 1] + 1, b[i - SQ] + 1, b[i - SQ + 1] + 1);
        for (let Y = SQ - 2; Y > 0; Y--) for (let X = SQ - 2, i = Y * SQ + X; X > 0; X--, i--) if (b[i]) b[i] = Math.min(b[i], b[i + 1] + 1, b[i + SQ + 1] + 1, b[i + SQ] + 1, b[i + SQ - 1] + 1);
      }
      const e = { L, b: any ? b : null }; l.unshift(e); if (l.length > 3) l.pop(); return e;
    }
    return (list, x, y) => {
      const X = x >> 3, Y = y >> 3, k = Y * 4096 + X, n = list.length;
      if (areaOf === list && areaN === n) { if (k === areaK) return areaL; if (k === areaK2) { const L = areaL2; areaK2 = areaK; areaL2 = areaL; areaK = k; return areaL = L; } }
      else { if (!n) return FREE; let e = areasOf.get(list); if (!e || e.n !== n) areasOf.set(list, e = { n, m: new Map() }); areaOf = list; areaN = n; areaM = e.m; areaK = areaK2 = -1; }
      let L = areaM.get(k); if (!L) { const near = list.filter(g => g.x0 < (X + 1) * 8 * A && g.y0 < (Y + 1) * 8 * A && g.x0 + g.w * 4 > X * 8 * A && g.y0 + g.h * 4 > Y * 8 * A); areaM.set(k, L = near.length ? squareOf(k, near) : FREE); } areaK2 = areaK; areaL2 = areaL; areaK = k; return areaL = L;
    };
  }
  const solidCells = cellsOf((g, i) => g.m[i] >= 0), wallCells = cellsOf((g, i) => g.walls && g.walls[i]), wetCells = cellsOf((g, i) => g.m[i] !== -1), square = (x, y) => solidCells(blocked, x, y);
  // How far (0-1) along a line, looked at every `step` tiles, before one comes from a free cell to one that counts
  function freePart(cells, list, x0, y0, x1, y1, step) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / step), per = 4 / A / (d / n || 1); let out = false;
    for (let k = 0; k <= n && n;) {
      const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n; if (x < 0 || y < 0) { out = true; k++; continue; } const b = cells(list, x, y).b, X = Math.floor(x * (A / 4)) & (SQ - 1), Y = Math.floor(y * (A / 4)) & (SQ - 1), v = b === null ? Math.max(1, Math.min(X, Y, SQ - 1 - X, SQ - 1 - Y)) : b[Y * SQ + X];
      if (!v) { if (out) return (k - 1) / n; k++; } else { out = true; k += 1 + Math.floor((v - 1) * per); }
    } return 1;
  }
  const nearBy = (x, y) => (solidAt(x, y) ? square(x, y).L : FREE.L); // (for `open`: it only looks for who is in the way)
  const cellAt = (x, y) => (Math.floor(y * (A / 4)) & (SQ - 1)) * SQ + (Math.floor(x * (A / 4)) & (SQ - 1));
  const solidAt = (x, y) => { if (x < 0 || y < 0) return false; const b = square(x, y).b; return b !== null && b[cellAt(x, y)] === 0; };
  function clear(x0, y0, x1, y1) {
    if (!blocked.length) return true; const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.045), dx = n ? (x1 - x0) / n : 0, dy = n ? (y1 - y0) / n : 0, per = 4 / A / (d / n || 1); let out = false; // per: steps to a cell
    for (let k = 0; k <= n;) {
      const x = x0 + dx * k, y = y0 + dy * k; if (x < 0 || y < 0) { out = true; k++; continue; } const b = square(x, y).b, X = Math.floor(x * (A / 4)) & (SQ - 1), Y = Math.floor(y * (A / 4)) & (SQ - 1), v = b === null ? Math.max(1, Math.min(X, Y, SQ - 1 - X, SQ - 1 - Y)) : b[Y * SQ + X];
      if (!v) { if (out) return false; k++; } else { out = true; k += 1 + Math.floor((v - 1) * per); }
    } return true;
  }
  // How far (0-1) from an army to a place before a castle wall is in the way
  const wallPart = (x0, y0, x1, y1) => (blocked.some(g => g.walls) ? freePart(wallCells, blocked, x0, y0, x1, y1, 0.08) : 1);
  // The way round (A* over cells of 4 px, pulled straight), or null. most = how many cells may be looked at, room = tiles round the two places
  const seekRoom = { n: 0, cost: null, from: null, mark: null, sol: null, run: 0 }; // (working space of all searches: `mark` / `sol` tell which search wrote a cell)
  function seek(x0, y0, x1, y1, most, room) {
    const bx = Math.floor(Math.min(x0, x1) - room), by = Math.floor(Math.min(y0, y1) - room), w = Math.ceil(Math.max(x0, x1) + room - bx) * 16, h = Math.ceil(Math.max(y0, y1) + room - by) * 16, cell = (x, y) => Math.floor((y - by) * 16) * w + Math.floor((x - bx) * 16), E = cell(x1, y1), S0 = cell(x0, y0), ex = E % w, ey = (E / w) | 0;
    const R = seekRoom, n = w * h; if (R.n < n || R.run > 1e9) { R.n = n; R.cost = new Float32Array(n); R.from = new Int32Array(n); R.mark = new Int32Array(n); R.run = 0; R.sol = new Int32Array(n); }
    const { cost, from, mark, sol } = R, run = R.run += 2, H = new MinHeap(), at = (i) => [bx + (i % w + 0.5) / 16, by + (((i / w) | 0) + 0.5) / 16], hard = (i) => { if (sol[i] < run) sol[i] = solidAt(bx + (i % w + 0.5) / 16, by + (((i / w) | 0) + 0.5) / 16) ? run + 1 : run; return sol[i] > run; };
    cost[S0] = 0; from[S0] = -1; mark[S0] = run; H.push(0, S0); let left = most, ok = S0 === E;
    while (H.size && left-- > 0) {
      const i = H.pop(); if (i === E) { ok = true; break; } const x = i % w, y = (i / w) | 0, in0 = hard(i);
      for (let d = 0; d < 8; d++) { const dx = DX8[d], dy = DY8[d], X = x + dx, Y = y + dy, j = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const c = cost[i] + (dx && dy ? 1.414 : 1) * (in0 ? 4 : 1); if (mark[j] === run && c >= cost[j] - 1e-3) continue; if (!in0 && (hard(j) || (dx && dy && (hard(y * w + X) || hard(Y * w + x))))) continue; cost[j] = c; from[j] = i; mark[j] = run; H.push(c + Math.hypot(X - ex, Y - ey) * (most > 5000 ? 1.6 : 1.2), j); }
    }
    if (!ok) return null; const raw = [[x1, y1]]; for (let i = from[E]; i >= 0 && i !== S0; i = from[i]) raw.push(at(i)); raw.reverse();
    const out = []; let p = [x0, y0]; for (let k = 0; k < raw.length;) { let e = k; for (let q = Math.min(raw.length - 1, k + 48); q > k; q -= 3) if (clear(p[0], p[1], raw[q][0], raw[q][1])) { e = q; break; } out.push(p = raw[e]); k = e + 1; } return out;
  }
  // Where a man has to go next on his way to (tx, ty) when something solid lies before him: the next corner of his way round, or null (he waits). e = what he remembers
  let seeks = 0; // milliseconds left for searching in this frame
  // Men who go the same way ask for it one after the other: a way that was found (or not found) for one serves all who start and end close by
  const found = new Map();
  function wayFor(x, y, tx, ty, far, now) {
    const key = Math.round(x * 2) + ',' + Math.round(y * 2) + ',' + Math.round(tx * 3) + ',' + Math.round(ty * 3) + (far ? 'f' : ''), r = found.get(key);
    if (r && r.of === state && now >= r.at && now - r.at < (r.L ? 4000 : 900)) { if (!r.L) return null; const n = r.L.length, p = r.L[n - 2] || [x, y]; if (clear(x, y, r.L[0][0], r.L[0][1]) && clear(p[0], p[1], tx, ty)) return r.L.slice(0, n - 1).concat([[tx, ty]]); }
    const L = seek(x, y, tx, ty, far ? 20000 : 2500, far ? 9 : 2.5); if (found.size > 500) found.clear(); found.set(key, { L, at: now, of: state }); return L;
  }
  function corner(e, x, y, tx, ty, now) {
    if (!e.L && now < (e.till || 0)) return null;
    // (whoever has come to the end of his way round while his goal has moved on, be it by a step, asks for a new one: he once took the place he stood on for the next corner, and
    // men who came home stood behind the wall of their castle for seconds, one in five of them)
    const o = e.L, z = o && o[o.length - 1], end = o && Math.hypot(z[0] - x, z[1] - y) < 0.03 && Math.hypot(z[0] - tx, z[1] - ty) > 0.01;
    if (!e.L || end || now > e.till || Math.hypot(e.tx - tx, e.ty - ty) > 0.5) { if (seeks > 0) { const t0 = performance.now(), d = Math.hypot(tx - x, ty - y), far = e.bad > 1; e.L = wayFor(x, y, tx, ty, far, now); seeks -= performance.now() - t0; e.k = 0; e.seen = 0; e.tx = tx; e.ty = ty; e.till = now + (e.L ? 4000 + d * 600 : 350 * (1 + (e.bad || 0))); if (e.L) e.bad = 0; else { e.bad = (e.bad || 0) + 1; return null; } } else if (!e.L) return null; }
    const near = Math.hypot(e.L[e.k][0] - x, e.L[e.k][1] - y) < 0.12; if (now < e.seen && !near) return e.L[e.k]; e.seen = now + 130 + (x * 640 & 63); while (e.k + 1 < e.L.length && clear(x, y, e.L[e.k + 1][0], e.L[e.k + 1][1])) e.k++; const q = e.L[e.k]; if (!clear(x, y, q[0], q[1])) { e.L = null; e.till = now + 60; return null; } return q;
  }
  // One step of a man that would end in or behind something solid ends before it, and he slides along it
  const slid = [0, 0];
  function slideBy(x0, y0, x, y) {
    slid[0] = x; slid[1] = y; if (clear(x0, y0, x, y) && (!solidAt(x, y) || solidAt(x0, y0))) return false; const n = Math.ceil(Math.hypot(x - x0, y - y0) / 0.03); let X = x0, Y = y0;
    for (let k = 1; k <= n; k++) { const a = (x - x0) / n, b = (y - y0) / n; if (!solidAt(X + a, Y + b)) { X += a; Y += b; } else if (!solidAt(X + a, Y)) X += a; else if (!solidAt(X, Y + b)) Y += b; else break; } slid[0] = X; slid[1] = Y; return true;
  }
  const around = (x, y, r) => { blocked = TownPlan.all().filter(q => Math.hypot(q.x - x, q.y - y) < r + (q.castle ? q.castle.R : 5)).map(solidGround).filter(Boolean); }; // the towns that `open` asks from now on
  const castlesNear = (a, r) => state.cities.filter(q => q.castle && q.castle.progress >= q.castle.segs.length * 0.6 && Math.hypot(q.x + 0.5 - a.vx, q.y + 0.5 - a.vy) < q.castle.R + r);
  // How many men stand for an army. Its share of the crowd is settled when it comes into view and stays (it once fell for all armies at once whenever the machine was
  // slow, and half of the men were gone from the open field), and the number goes down only when men fall before one's eyes, one after the other: on open
  // country and in towns, where hardly anybody dies, it waits until the army is in a battle or on harsh ground
  // Never more figures than there are soldiers (nine men once stood there as twenty): riders, chiefs and the crews of the engines count as well
  const alive = (a) => Math.max(1, Math.round(Math.max(a.vtr, comers(a) ? a.troops : 0)));
  const crewOf = (a) => { let n = 0; for (const t of ['cat', 'ram', 'bal']) n += Math.min(3, (a.engines && a.engines[t]) || 0); return n ? clamp(Math.floor(alive(a) * 0.3 / (n + 2)), 0, 5) : 0; }; // men at each engine
  const footOf = (a) => { let n = 0; if (a.engines) for (const t of ['cat', 'ram', 'bal']) n += Math.min(3, a.engines[t] || 0); return Math.max(1, Math.floor((alive(a) - (n ? (n + 2) * crewOf(a) : 0) - 1) / 1.14)); };
  function strength(w, a, col) {
    if (!w.men) { w.share = crowd; w.at = S; } else if (crowd > w.share && S > w.at * 1.25) { w.share = Math.min(crowd, w.share + w.dt * 0.3); if (w.share === crowd) w.at = S; } /* (whoever zooms in sees more of its men, by and by) */ else if (a.fight && w.share > crowd) w.share = Math.max(crowd, w.share - w.dt * 0.02);
    const old = w.men || 0, live = footOf(a), base = Math.min(live, clamp(Math.sqrt(Math.max(a.vtr, a.troops)) * 12, 14, 500)); if (old && comers(a)) { w.men = fallIn(w, a, 0, 0, old, 590); w.share = Math.max(w.share, w.men / base); return w.men; } /* (whoever joins stays to be seen: the army shows a bigger share of its soldiers from then on) */
    const want = Math.min(590, Math.round(base * w.share)); return w.men = fewer(w, a, col, 'fall', old, want, 0, 'pike', old > want && (!gentle(a) || old > live));
  }
  // Men of an army that joins this one (`homegoers`) take their places one by one as they come up, from where they stand and at the pace they have. sort: 0 foot, 1 horse, 2 cannon, 3 chiefs
  const comers = (a) => { const J = joining.get(a); return !!J && J.left > 0 && frameNo - J.at <= 2; }, sortOf = (kind) => (kind === 'horse' ? 1 : kind === 'cannon' ? 2 : kind === 'banner' || kind === 'officer' || kind === 'drum' ? 3 : 0);
  function fallIn(w, a, sort, base, old, most) {
    const L = joining.get(a).ready[sort], mix = MIXES[a.nation % 3]; while (L.length && old < most) {
      const m = L.shift(); if (m.gone) continue; m.gone = true; const i = base + old++, k = i * MF; w.m[k] = m.x; w.m[k + 1] = m.y; w.m[k + 2] = m.vx || 0; w.m[k + 3] = m.vy || 0; w.m[k + 4] = m.st / 0.05 % 1024; w.m[k + 5] = m.dx < 0 ? 1 : 0; w.m[k + 6] = 1; w.v[i] = Math.hypot(m.vx || 0, m.vy || 0); if (w.late) w.late[i] = 0; if (w.by) w.by.delete(i); if (w.since0) w.since0[i] = 0; if (w.dry) w.dry[i] = -1;
      if (!sort) { const own = [0, 1, 2, 3, 4, 5].filter(q => mix[q] === m.kind); (w.cls ||= new Int8Array(MEN).fill(-1))[i] = own.length ? own[(h2(a.id, i, 54) * own.length) | 0] : 5; } // (he keeps his weapon)
    } return old;
  }
  function fewer(w, a, col, key, old, want, base, kind, may) { // from `old` to `want` men (their places in w.m begin at `base`): who goes, falls
    if (want >= old) return base && old && comers(a) ? fallIn(w, a, base === 600 ? 1 : base === 700 ? 2 : 3, base, old, want) : want;
    if (!may) { // he who is out of the picture may go unseen
      for (let n = 0; n < 6 && old > want; n++) { const q = base ? old - 1 : (h2(a.id, frameNo, n, 53) * old) | 0, m = w.m, i = (base + q) * MF, last = (base + old - 1) * MF; if (m[i + 6] && seen(m[i], m[i + 1], 0.6)) continue; old--; if (i !== last) for (let k = 0; k < MF; k++) m[i + k] = m[last + k]; m[last + 6] = 0; } return old;
    }
    w[key] = Math.min(old - want, (w[key] || 0) + w.dt * Math.max(4, (old - want) * 1.2));
    while (w[key] >= 1) {
      w[key]--; old--; w.fell = (w.fell || 0) + 1; const last = (base + old) * MF, q = base ? last : ((h2(a.id, w.fell, 51) * (old + 1)) | 0) * MF, m = w.m;
      if (m[q + 6] && seen(m[q], m[q + 1], 1)) lay(m[q], m[q + 1], base ? kind : (w.slot && w.slot[q / MF] && w.slot[q / MF][2]) || kind, col, w.t, LIE + h2(a.id, w.fell, 52) * 1500, m[q + 5] > 0); if (q !== last) for (let i = 0; i < MF; i++) m[q + i] = m[last + i]; m[last + 6] = 0; // (the last man of the rear rank closes the gap)
    } return old;
  }
  function army(a, now, late) {
    const col = colOf(a.nation), fx = a.vfx, fy = a.vfy, nx = -fy, ny = fx, fight = a.fight, w = walker(a, now), moving = w.go = Math.hypot(w.dx, w.dy) > (w.go ? 0.1 : 0.3) * w.dt, line = a.front && a.mode === 'march' && !a.sortie && a.nx !== undefined, mixr = MIXES[a.nation % 3], left = fx < -0.05 || (Math.abs(fx) <= 0.05 && a.id & 1);
    const total = strength(w, a, col), G = 5.2 / A, D = 6.4 / A; let width = a.wait && a.wait.since != null && a.wait.kind === 'camp' ? clamp(Math.sqrt(total) * 0.13, 1.2, 3) : 17 * G, shift = 0; // (dug in: as wide as its field works)
    if (line || fight) { const own = line ? a.front * clamp(a.vtr / Math.max(a.vtr, a.peak || a.vtr), 0.15, 1) : 2.2, want = fight ? Math.max(own, Math.min(4.2, Math.sqrt(total) * 0.19)) : own, rm = lineRoom(a.vx, a.vy, nx, ny, want / 2, a.nation, a.enemy ?? -1); width = Math.max(1, rm[0] + rm[1]); shift = (rm[1] - rm[0]) / 2; }
    w.many = w.came === undefined || w.men < w.came ? w.men : w.came; w.came = w.men;
    let ahead = 0; if (fight) { const e = fight.a === a ? fight.b : fight.a; ahead = Math.max(0, Math.hypot((e.vx ?? e.x) - a.vx, (e.vy ?? e.y) - a.vy) / 2 - 0.1); }
    if (!w.cols) { w.width = width; w.shift = shift; w.ahead = ahead; } const ease = 1 - Math.exp(-w.dt / 0.7); width = w.width += (width - w.width) * ease; shift = w.shift += (shift - w.shift) * ease; ahead = w.ahead += (ahead - w.ahead) * ease; // the shape changes, it does not switch
    // the formation (tactics.js): each man's place in the plain line is moved by it; the men walk there themselves
    const form = corpsForm(state, a), tac = fight ? (fight.a === a ? fight.ta : fight.tb) : '', wing = a.id & 1 ? 1 : -1, ring = form === 'square' || form === 'circle', march = !fight && MARCH_COLS[form], shaped = !march && !ring; let pr = fight ? clamp((state.year - fight.start) / fight.dur) : 0; pr = w.pr = fight && w.fight === fight ? w.pr + (pr - w.pr) * (1 - Math.exp(-w.dt / 0.6)) : pr; w.fight = fight;
    const rout = fight && fight.loser === a ? clamp((pr - 0.8) / 0.2) * 0.5 : 0;
    const slots = ranks(w, a, total, march || Math.max(4, Math.min(Math.round(width / G), Math.ceil(total / (line || fight ? (form === 'wall' ? 6 : form === 'double' ? 4 : 3) : form === 'block' ? 9 : 5)))), mixr, march && w.ang !== undefined && w.cols ? w.ang : Math.atan2(fy, fx)), cols = w.cols, gl = line || fight ? Math.min(G * 1.6, width / cols) : G; if (fight) fallenField(fight, a, cols * gl, now);
    blocked = TownPlan.all().filter(q => Math.hypot(q.x - a.vx, q.y - a.vy) < 9 + (q.castle ? q.castle.R : 5)).map(solidGround).filter(Boolean); floods = floodsNear(a.vx, a.vy, 11); { const L = w.wet; if (L && L.length === floods.length && L.every((g, k) => g === floods[k])) floods = L; else w.wet = floods; } w.solid = blocked.length > 0; w.walls = blocked.some(g => g.walls); blocked.push(...floods); { const L = w.near; if (L && L.length === blocked.length && L.every((g, k) => g === blocked[k])) blocked = L; else w.near = blocked; } /* (the same list as long as it holds the same: what `nearBy` found in it stays good) */ w.trail = null;
    const lurk = form === 'lurk' && !fight, lairR = 0.3 + Math.sqrt(total) * 0.082, lair = (i) => { const q = h2(a.id, i, 81) * TAU, d = lairR * Math.sqrt(h2(a.id, i, 82)); return [a.vx + Math.cos(q) * d, a.vy + Math.sin(q) * d * 0.8]; }; // in hiding: scattered among the trees, no ranks
    const near = castlesNear(a, 9), shut = near.filter(q => state.owner[q.y * world.size + q.x] !== a.nation).map(keep).filter(k => !inKeep(k, a.vx, a.vy));
    const pose = fight ? 2 : 0, all = [], stranded = a.mode === 'stranded'; if (stranded) ctx.globalAlpha = 0.6;
    const rows = Math.ceil(total / cols), long = march ? marchLength(form, rows, D) : 0, col0 = march && !fight && !ring ? column(a) : null, deep = long + (a.vtr > 220 || (form !== 'guard' && a.vtr > 60) ? 1.6 : 0.1), tail = col0 ? (col0.length - 1) * 0.1 : 0;
    // An army that leaves its town comes out of the gate man by man. Later its column always has room for all: where the way behind it is short they march closer.
    if (w.out === undefined) w.over = w.out = state.year - a.born > 12; if (!w.out && (tail >= deep || (w.still = moving ? 0 : (w.still || 0) + w.dt) > 1.2)) w.out = true; w.lead = armyLead(a); w.come = !w.over; if (w.out) w.over = true; // (come: whoever is new now steps out of the town)
    const snake = col0 && !(w.out && tail < Math.min(1.2, deep * 0.4)) ? col0 : null, close = w.close = (w.close || 1) + ((snake && w.out ? Math.min(1, tail / deep) : 1) - (w.close || 1)) * (w.close ? ease : 1);
    // It turns on its middle: with the front rank for a pivot the men in the rear would have a long way round (moveArmies takes `reach` into account: nobody walks faster in a turn than on the march)
    const deepest = rows * D, toMid = line || fight || march || ring || lurk ? 0 : deepest / 2, mid = w.mid = w.mid === undefined ? toMid : w.mid + (toMid - w.mid) * ease; { const m = armyMoves.get(a); if (m) m.reach = snake || ring ? 0 : march ? long : Math.hypot(cols * gl / 2 + Math.abs(shift), mid > 0.1 ? deepest / 2 : deepest); }
    // Riders before the head of the column would have their places on a way nobody has walked yet: at a bend before a bridge that is the river. Where water is near the whole column hangs back, so that its foremost man is its head
    let fore = 0; if (snake && floods.length) for (let q = 0; q < Math.min(30, w.hn || 0); q++) fore = Math.max(fore, marchRider(form, q, w.hn, long)[1]);
    { const d = fore - (w.fore || 0); w.fore = (w.fore || 0) + clamp(d, -0.8 * w.dt, 3 * w.dt); }
    const at2 = snake ? (lat, dep0) => { const dep = w.out ? dep0 - w.fore : dep0; if (!w.out && dep > tail + 0.15) return null; const q = dep < 0 ? (w.out ? Math.min(-dep * close, tail) : -dep) : -dep, p = snake[clamp(Math.round(q * 10), 0, snake.length - 1)], o = q < 0 ? -q : 0; return q > tail + 0.15 ? null : [p[0] - p[3] * lat * p[4] + p[2] * o, p[1] + p[2] * lat * p[4] + p[3] * o, w.odo + p[5]]; } : (lat, dep) => [a.vx + nx * (lat + shift) + fx * (dep + ahead + mid), a.vy + ny * (lat + shift) + fy * (dep + ahead + mid)];
    const foot = fight ? { loose: 0.035, every: 900, w0: 4, w1: 10, far: 0.4, hold: true } : moving ? { loose: 0.07, every: 1500, w0: 2.4, w1: 6.5, far: 0.5 } : { loose: line ? 0.035 : 0.055, every: 5200, w0: 2.6, w1: 6, far: 0.5 }, ride = { ...foot, loose: foot.loose * 2, w0: 2.2, w1: 5 }, roll = { loose: 0, every: 9999, w0: 2, w1: 3, far: 0.4, hold: true };
    const add = (i, at, kind, hh, r, o) => { if (!at) { w.m[i * MF + 6] = 0; return; } let [x, y] = at; for (let q = 0; q < 14 && shut.some(k => inKeep(k, x, y)); q++) { x += (a.vx - x) * 0.14; y += (a.vy - y) * 0.14; } if (floods.length || w.walls) { let p = 1; if (!snake) { const D = w.dry || (w.dry = new Float32Array(1000).fill(-1)); if (D[i] < 0 || (frameNo + i) % 5 === 0) D[i] = Math.min(floods.length ? dryPart(a.vx, a.vy, x, y) : 1, w.walls ? wallPart(a.vx, a.vy, x, y) : 1); p = D[i]; } /* (each man looks at the ground before him every fifth frame: for all of them in every frame it was half the cost of an army) */ if (p < 1) { const q = Math.max(0, p * (0.96 - hh * 0.3)); x = a.vx + (x - a.vx) * q; y = a.vy + (y - a.vy) * q; } } w.want = at[2]; const k = walk(w, a, i, x, y, now, left, o); all.push([w.m[k], w.m[k + 1], kind, hh, r, k]); };
    for (let q = 0; q < total; q++) {
      const [r, c, kind] = slots[q], hh = h2(a.id, q), h3 = h2(a.id, q, 2), beat = Math.floor(now / (450 + h3 * 900) + hh * 20), rush = fight && r < 3 ? (h2(q, beat, 28) - 0.45) * 0.2 : 0; // each man steps in and back at his own moments
      if (lurk) { add(q, lair(q), kind === 'pike' ? 'sword' : kind, hh, r, foot); continue; }
      if (ring && total > 30) { const o = ringPlace(form, q, total, G * 1.15); add(q, at2(o[0], o[1] - (fight ? 0.35 : 0) + rush - rout), r < 1 ? 'pike' : kind, hh, r, foot); continue; }
      if (march) { const o = marchPlace(form, r, c, rows, G, D); add(q, at2(o[0], o[1] + rush), kind, hh, r, foot); continue; }
      const o = shaped ? formShape(form, c * gl * 2 / Math.max(0.1, cols * gl), pr, wing, cols * gl / 2, !!fight) : ZERO, thin = form === 'loose' && fight ? 0.55 : 0; // skirmishers stand far apart
      const p = at2(c * gl + o[0] + (hh - 0.5) * thin, -r * D * (thin ? 1.7 : 1) - (form === 'double' && r * 2 >= rows ? 0.45 : 0) + rush + o[1] + (h3 - 0.5) * thin - rout); add(q, p, kind, hh, r, foot);
    }
    const harsh = !gentle(a), horses = w.hn = fewer(w, a, col, 'fallH', w.hn || 0, Math.round(Math.min(tac === 'charge' ? 70 : 30, total * (tac === 'charge' ? 0.3 : 0.12), Math.max(0, alive(a) - total - 1 - (total / 50 | 0)))), 600, 'horse', (harsh && (!!fight || w.hn > total * 0.3)) || w.hn + total > alive(a)), half = cols * gl / 2 + 0.2; // cavalry on both wings, in reserve, or where the order of march puts it
    for (let q = 0; q < horses; q++) { const s = q & 1 ? 1 : -1, k = q >> 1, rear = form === 'double' || form === 'checker', o = shaped && !rear ? formShape(form, s, pr, wing, half, !!fight) : ZERO, ox = o[0], oy = o[1] - rout, p = lurk ? lair(600 + q) : march ? at2(...marchRider(form, q, horses, long)) : ring ? at2(((q % 6) - 2.5) * 0.15, ((q / 6) | 0) * 0.2 - 0.5) : tac === 'charge' ? at2(((q % 14) - 6.5) * 0.17, 0.55 + 0.45 * Math.sin(now / 1500 + a.id + (q % 14) * 0.12) - ((q / 14) | 0) * 0.24 - rout) : rear && !fight ? at2(((q % 10) - (Math.min(10, horses) - 1) / 2) * 0.18, -rows * D - 0.95 - ((q / 10) | 0) * 0.28) /* a reserve behind the line */ : shaped ? at2(ox + s * (half + (k % 4) * 0.2), oy - (k >> 2) * 0.28 + (fight ? (h2(q, Math.floor(now / (900 + h2(a.id, q, 5) * 900)), 29) - 0.5) * 0.3 : 0)) : at2(0, 0); add(600 + q, p, 'horse', h2(a.id, q, 3), 1, ride); }
    const guns = w.gn = fewer(w, a, col, 'fallG', w.gn || 0, Math.min(8, Math.floor(Math.max(a.vtr, comers(a) ? a.troops : 0) / 220)), 700, 'cannon', harsh); for (let q = 0; q < guns; q++) { const p = march ? at2(...marchGun(form, q, long, horses)) : at2((q - (guns - 1) / 2) * Math.max(0.42, half * 1.6 / guns), line || fight ? 0.12 - (fight ? 0.7 : 0) : -rows * D - (form === 'double' ? 1.1 : 0.7) - (q >> 1) * 0.3); add(700 + q, p, 'cannon', h2(a.id, q, 4), q, roll); }
    const chiefs = ['banner', 'officer', 'drum', 'banner', 'drum']; w.cn = fewer(w, a, col, 'fallC', w.cn || 0, Math.min(5, 1 + (total / 50 | 0)), 720, 'officer', harsh); for (let q = 0; q < w.cn; q++) { const p = lurk ? lair(720 + q) : at2((q - 1) * (snake ? 0.16 : 0.55), 0.14 - (fight ? 0.35 : 0)); add(720 + q, p, lurk ? 'officer' : chiefs[q], /* (no banner, no drum) */ 0.3 + q * 0.13, 0, foot); }
    lastMen.set(a.id, { men: all, m: w.m, way: snake, t: now, v: w.dt ? Math.hypot(w.dx, w.dy) / w.dt : 0, x: a.vx, y: a.vy, a });
    all.sort((p, q) => p[1] - q[1]); const hot = a.burning !== undefined && state.year - a.burning < 3;
    for (const [x, y, kind, hh, r, k] of all) {
      if (thin < 1 && kind !== 'cannon' && kind !== 'banner' && h2(k, a.id, 57) > thin) continue;
      if (!seen(x, y, 0.5) || TownGround.wetness(x * A, y * A) > 0.5 || (floods.length && inStream(x, y))) continue;
      if (kind === 'cannon') { stand(cannon(head16(fx, fy)), x, y); if (fight) { const u = (now / 3800 + hh) % 1; if (u < 0.03) late.push(() => put(flash(), x + fx * 0.2, y + fy * 0.2, 7, left)); late.push(() => { smoke(x + fx * 0.22, y + fy * 0.22, 8, u * 2.4); shoot(x + fx * 0.2, y + fy * 0.2, x + fx * 3.4 + nx * (hh - 0.5), y + fy * 3.4 + ny * (hh - 0.5), 8, u * 6, 14, 3); if (u > 0.166 && u < 0.36) put(boom(Math.floor((u - 0.166) * 60), Math.floor(hh * 3)), x + fx * 3.4 + nx * (hh - 0.5), y + fy * 3.4 + ny * (hh - 0.5)); }); } continue; }
      const walks = Math.hypot(w.m[k + 2], w.m[k + 3]) > 0.045, step = Math.floor(w.m[k + 4]) & 1, blow = Math.floor(now / (170 + hh * 150) + hh * 9), afire = hot && h2(k, a.id, 83) < 0.14 && burnsBy(x, y);
      if (afire) { late.push(() => { put(tongue(0, Math.floor(now / 70 + hh * 8) % 8), x, y, 9); smoke(x, y, 16, (now / 900 + hh) % 1); }); if (hh < 0.2) heard('cry', x, y); } // his clothes have caught fire
      const pic1 = soldier(kind, col, fight ? 2 + (blow & 1 && h2(blow >> 2, r * 31 + (hh * 997 | 0), 30) < 0.75 ? 1 : 0) : walks ? step : lurk && kind !== 'horse' ? 5 : 0), up = walks && step && !fight ? 1 : 0, flip = w.m[k + 5] > 0, al0 = w.since0 ? (now - w.since0[k / MF]) / 260 : 1; if (al0 < 1) ctx.globalAlpha = clamp(al0); stand(pic1, x, y, up, flip); if (al0 < 1) ctx.globalAlpha = stranded ? 0.6 : 1;
      if (fight && kind === 'gun') { const u = (now / 2600 + hh) % 1; if (u < 0.04) late.push(() => put(flash(), x + (left ? -0.18 : 0.18), y, 9, left)); if (u < 0.45) late.push(() => smoke(x + (left ? -0.26 : 0.26), y, 9, u * 2.2, puffs, 2)); }
      if (fight && kind === 'bow') { const u = (now / 1900 + hh) % 1; if (u < 0.6) late.push(() => shoot(x, y, x + fx * (1.4 + hh) + nx * (hh - 0.5) * 0.6, y + fy * (1.4 + hh) + ny * (hh - 0.5) * 0.6, 10, u / 0.6, 34)); }
    }
    if (tac === 'night') for (let q = 0; q < Math.min(14, total / 8); q++) { const k = q * 7 * MF; if (q * 7 < total && w.m[k + 6]) { const x = w.m[k], y = w.m[k + 1]; late.push(() => { put(tongue(0, Math.floor(now / 75 + q) % 8), x + 0.05, y, 12); }); } } // torches of the night raid
    ctx.globalAlpha = 1;
    if (a.engines) { K = bigK; siegeCrew(a, now, late); K = figK; }
    if (SETTINGS.armyCounts && S >= 7 && !(lurk && S < 14)) textJobs.push({ size: S < 16 && S < TOWN_ZOOM ? 10 : 15, text: lurk ? `(${Math.round(a.vtr)})` : Math.round(a.vtr).toString(), x: CX + a.vx * S, y: CY + (a.vy - 0.65) * S });
  }
  // A marching column on the way the army has come: a point for every 0.1 tiles behind its head, [x, y, direction, room, how far behind the head (below 0)]. Among houses it draws in.
  function column(a) {
    const way = armyWay(a), out = []; if (!way) return out; const at = townMask(state).at, N = world.size; let x = a.vx, y = a.vy, need = 0, sx = a.vfx, sy = a.vfy;
    const put1 = (X, Y) => out.push([X, Y, sx, sy, world.river[Math.floor(Y) * N + Math.floor(X)] ? 0.4 : at.has(Math.floor(Y) * N + Math.floor(X)) ? 0.62 : 1, out.length * -0.1]); put1(x, y); need = 0.1;
    for (let k = way.length - 1; k >= 0; k--) { const [qx, qy] = way[k], d = Math.hypot(qx - x, qy - y); if (d < 1e-4) continue; const ux = (x - qx) / d, uy = (y - qy) / d; sx += (ux - sx) * 0.35; sy += (uy - sy) * 0.35; const l = Math.hypot(sx, sy) || 1; sx /= l; sy /= l; let u = need; while (u <= d) { put1(x - ux * u, y - uy * u); u += 0.1; } need = u - d; x = qx; y = qy; }
    for (let k = 1; k < out.length; k++) out[k][4] = Math.min(out[k][4], out[k - 1][4] + 0.08); for (let k = out.length - 2; k >= 0; k--) out[k][4] = Math.min(out[k][4], out[k + 1][4] + 0.08);
    return out;
  }
  // The same way for men who have fallen behind: where it touches a house, a wall or a bank it leads round it. Looked for once for the whole army, not by every man
  function openTrail(w, L) {
    if (!w.solid) return L; const out = [], F = (w.fixes ||= new Map()); if (F.size > 60) F.clear();
    for (let k = 0; k < L.length; k++) {
      const p = L[k], q = out[out.length - 1]; if (solidAt(p[0], p[1])) continue; if (!q || clear(q[0], q[1], p[0], p[1])) { out.push(p); continue; }
      const key = Math.round(q[0] * 5) + ',' + Math.round(q[1] * 5) + ',' + Math.round(p[0] * 5) + ',' + Math.round(p[1] * 5); let r = F.get(key); if (r === undefined && seeks > 0) { const t0 = performance.now(); r = seek(q[0], q[1], p[0], p[1], 40000, 9); seeks -= performance.now() - t0; F.set(key, r); }
      let x = q[0], y = q[1], all = 0, l = 0; for (const e of r || []) { all += Math.hypot(e[0] - x, e[1] - y); x = e[0]; y = e[1]; } x = q[0]; y = q[1]; for (const e of r || []) { const d = Math.hypot(e[0] - x, e[1] - y), m = Math.ceil(d * 10); for (let j = 1; j <= m; j++) out.push([x + (e[0] - x) * j / m, y + (e[1] - y) * j / m, (x - e[0]) / (d || 1), (y - e[1]) / (d || 1), 0.3, q[5] + (p[5] - q[5]) * (l += d / m) / (all || 1)]); x = e[0]; y = e[1]; } out.push(p); // (from the head of the column backwards)
    }
    return out;
  }
  // The points of such a way as plain numbers (x, y, how far behind the head), and the longest step between two of them: hundreds of men look for their place on it in every frame
  function wayNumbers(L, W) {
    const n = L.length; if (!W || W.x.length < n) W = { x: new Float64Array(n + 64), y: new Float64Array(n + 64), at: new Float64Array(n + 64), step: 0, n: 0, L: null }; W.L = L; W.n = n; W.step = 1e-6;
    for (let q = 0; q < n; q++) { const p = L[q]; W.x[q] = p[0]; W.y[q] = p[1]; W.at[q] = p[5]; if (q) W.step = Math.max(W.step, Math.hypot(p[0] - W.x[q - 1], p[1] - W.y[q - 1])); } return W;
  }
  // The point nearest to a place among q0 ... q1 - 1, or -1 when none is within the root of `most`. From a point that is far off it goes on as many steps as it takes at least to come nearer than the best so far
  function nearestOn(W, x, y, q0, q1, most) {
    let n = -1, bd = most, b = Math.sqrt(most); for (let q = q0; q < q1;) { const dx = W.x[q] - x, dy = W.y[q] - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; b = Math.sqrt(d); n = q++; } else q += Math.max(1, Math.floor((Math.sqrt(d) - b) / W.step - 1e-6)); } return n;
  }
  function numberOn(W, odo, want) { // the point whose number is nearest to `want`
    let a = 0, b = W.n - 1; while (a < b) { const m = (a + b) >> 1; if (odo + W.at[m] > want) a = m + 1; else b = m; } const off = (q) => Math.abs(odo + W.at[q] - want); while (a > 0 && off(a - 1) <= off(a)) a--; return a;
  }
  const lastMen = new Map(); // where the men of an army were drawn last (by corps id), for those who then go into a town
  const ZERO = [0, 0];
  // Who falls stays lying for a while: men of armies (on the march too), of battles that are over, and people of the towns (`kind` = a figure of townfolk.js)
  const LIE = 4300, dead = [], fields = new Map(), laid = new WeakSet(); let deadOf = null, turn = 0;
  function lay(x, y, kind, col, at, ms, left) { if (TownGround.wetness(x * A, y * A) > 0.4 || inStream(x, y)) return; dead.push({ x, y, kind, col, at, end: at + ms, left }); if (dead.length > 1100) dead.splice(0, 150); }
  function corpses(now) {
    if (deadOf !== state) { dead.length = 0; fields.clear(); deadOf = state; }
    for (const [f, F] of fields) if (F.turn !== turn) { fields.delete(f); for (let q = 0; q < F.n; q++) { const b = fieldBody(F, q); lay(b[0], b[1], q % 9 ? 'pike' : 'horse', b[2], now, LIE + h2(q, F.id, 13) * 1500, q & 1); } } turn++;
    for (let k = dead.length - 1; k >= 0; k--) if (now > dead[k].end) dead.splice(k, 1);
    for (const b of dead) if (now - b.at < 600 && seen(b.x, b.y, 0.5)) body(b, now); // (who is just falling)
    if (dead.some(b => seen(b.x, b.y)) || [...fields.values()].some(F => seen(F.mx, F.my, 4)) || state.effects.some(e => e.kind === 'fallen' && seen(e.x, e.y, 2))) drawStill('dead', Math.floor(now / 280) + '', () => lying(now), 200);
  }
  function body(b, now) { const t = now - b.at; ctx.globalAlpha = clamp((b.end - now) / 1500); put(typeof b.kind === 'object' ? TownFolk.lying(b.kind.look, b.kind.sort) : b.kind === 'cannon' ? cannon(head16(b.left ? -1 : 1, 0)) : soldier(b.kind, b.col, t < 0 ? 0 : t < 160 ? 3 : 4), b.x, b.y, 0, !!b.left); ctx.globalAlpha = 1; }
  // All who lie still are in one picture that is painted a few times a second (`drawStill`): in a big war they were a fifth of everything drawn in a frame
  function lying(now) {
    ctx.imageSmoothingEnabled = S < 50; ctx.imageSmoothingQuality = 'medium';
    for (const e of state.effects) if (e.kind === 'fallen' && seen(e.x, e.y, 2)) { const t = (now - e.t0) / EFFECT_LIFE.fallen, sd = Math.floor(e.seed * 1e6); ctx.globalAlpha = t > 0.8 ? Math.max(0, (1 - t) * 5) : 1; for (let k = 0; k < 16; k++) put(soldier(k % 7 ? 'pike' : 'horse', [0x7a746a, 0x8a4a3a, 0x4a5a6a][k % 3], 4), e.x + (h2(sd, k) - 0.5) * 1.5, e.y + (h2(sd, k, 2) - 0.5) * 1.1, 0, k & 1); ctx.globalAlpha = 1; }
    for (const F of fields.values()) for (let q = 0; q < F.n; q++) { const [x, y, col] = fieldBody(F, q); if (seen(x, y) && TownGround.wetness(x * A, y * A) < 0.4) put(soldier(q % 9 ? 'pike' : 'horse', col, 4), x, y, 0, q & 1); }
    for (const b of dead) if (seen(b.x, b.y, 0.5) && now - b.at > 160) body(b, now);
  }
  // Is the army, as it is drawn, in a town or in open flat country, where hardly anybody dies? Not under the walls of a castle it besieges
  function gentle(a) {
    const x = Math.floor(a.vx), y = Math.floor(a.vy), N = world.size; if (x < 0 || y < 0 || x >= N || y >= N) return false; const t = world.tiles[y][x]; if (t !== T.PLAIN && t !== T.BEACH && !builtTiles().has(y * N + x)) return false;
    return !state.cities.some(c => c.castle && state.owner[c.y * N + c.x] !== a.nation && Math.hypot(c.x + 0.5 - a.vx, c.y + 0.5 - a.vy) < c.castle.R + 9);
  }
  const fieldBody = (F, q) => { const u = (h2(q, F.id, 11) - 0.5) * F.width, v = (h2(q, F.id, 12) - 0.5) * 1.5; return [F.mx + F.nx * u + F.fx * v, F.my + F.ny * u + F.fy * v, v < 0 ? F.ca : F.cb]; };
  function fallenField(f, a, width, now) { // the dead between the two lines: more of them as the battle goes on
    if (f.a !== a) return; const lost = clamp((f.a0 + f.b0 - f.a.troops - f.b.troops) / Math.max(1, f.a0 + f.b0)), n = Math.round(lost * 150 * crowd) + 4, b = f.b, mx = (a.vx + (b.vx ?? b.x)) / 2, my = (a.vy + (b.vy ?? b.y)) / 2, nx = -a.vfy, ny = a.vfx, F = { mx, my, nx, ny, fx: a.vfx, fy: a.vfy, width, n, id: a.id, ca: colOf(a.nation), cb: colOf(b.nation), turn }; fields.set(f, F); // (drawn by `lying`)
  }
  // Where an engine really stands: on the march the engines come behind one another on the army's way (and so over its bridges), at a siege they
  // fan out. It rolls from one place to the other, and never into a river, the sea or a house.
  const parks = new WeakMap(), trains = new Map(); // (trains: corps id -> the engines it had in the picture last, { P, t, dx, dy })
  function parked(a, k, key, x, y, L, now) {
    let P = parks.get(a); if (!P) parks.set(a, P = {}); let e = P[key]; const way = L && L.length > 4 ? L[Math.min(L.length - 1, 14 + k * 9)] : null, wet = (X, Y) => TownGround.wetness(X * A, Y * A) > 0.3 || flooded(X, Y);
    if (way) { x = way[0]; y = way[1]; } else { const q = floods.length ? dryPart(a.vx, a.vy, x, y) : 1; if (q < 1) { x = a.vx + (x - a.vx) * q * 0.85; y = a.vy + (y - a.vy) * q * 0.85; } for (let n = 0; n < 8 && wet(x, y); n++) { x += (a.vx - x) * 0.25; y += (a.vy - y) * 0.25; } }
    if (!e || now - e.t > 1500) P[key] = e = { x, y, t: now }; const dt = Math.min(0.6, (now - e.t) / 1000), f = 1 - Math.exp(-dt * 3.5); e.t = now; for (let n = 0; n < 8 && solidAt(x, y); n++) { x += (a.vx - x) * 0.25; y += (a.vy - y) * 0.25; }
    if (!clear(e.x, e.y, x, y)) { const q = corner(e.by ||= {}, e.x, e.y, x, y, now); if (q) { x = q[0]; y = q[1]; } else { x = e.x; y = e.y; } } const X0 = e.x, Y0 = e.y, l = Math.hypot(x - X0, y - Y0) * f, most = runs(walkers.get(a), 0, 0) * dt, go = l > most ? f * most / l : f; e.x += (x - e.x) * go; e.y += (y - e.y) * go; if (slideBy(X0, Y0, e.x, e.y)) { e.x = slid[0]; e.y = slid[1]; }
    if (floods.length && flooded(e.x, e.y)) { if (way && !flooded(x, y)) { e.x = x; e.y = y; } else if (!open(e.x, e.y)) { e.x = spot[0]; e.y = spot[1]; } }
    return e;
  }
  // An engine that joins an army in the picture is put together on the spot, one that is no longer needed is taken apart: key -> since when, and until when. (An army
  // that just came into view has had its engines before)
  const building = new WeakMap(), MAKE = 4200;
  function madeBy(a, keys, now) {
    let w = building.get(a); if (!w) building.set(a, w = { at: -1e9, m: new Map() }); const fresh = now - w.at > 1500; w.at = now; if (fresh) w.m.clear();
    for (const k of keys) { const e = w.m.get(k); if (!e) w.m.set(k, { t0: fresh ? -1e9 : now }); else if (e.end) { e.t0 = now - MAKE * (1 - clamp((now - e.end) / 2000)); e.end = 0; } } for (const [k, e] of w.m) if (!keys.includes(k)) { e.end ||= now; if (now - e.end > 2000) w.m.delete(k); } return w.m;
  }
  // Engines that have been left behind (`state.leavings`, corps.js): each stays where it abandoned in the picture, smokes for a while when it was burnt, and falls to
  // pieces in the course of the years. The extra ones of the picture (cat9, tower) go with the last of an army
  const abandoned = new WeakMap();
  function leavings(now) {
    if (trains.size > 40) for (const [id, R] of trains) if (now - R.t > 4000) trains.delete(id);
    for (const l of state.leavings || []) {
      let L = abandoned.get(l); if (!L) {
        const R = trains.get(l.id), fresh = R && now - R.t < 1500, k0 = head16(l.fx, l.fy); abandoned.set(l, L = []); if (fresh) { const own = Object.keys(R.P).filter(k => !R.gone.has(k)), mine = own.filter(k => k.startsWith(l.kind) && k !== 'cat9').sort().pop(); if (mine) { R.gone.add(mine); L.push({ x: R.P[mine].x, y: R.P[mine].y, kind: l.kind, k: R.P[mine].hd ?? head16(R.dx, R.dy) }); } if (!own.some(k => k !== mine && k !== 'cat9' && k !== 'tower')) for (const k of own) if (k === 'cat9' || k === 'tower') { R.gone.add(k); L.push({ x: R.P[k].x, y: R.P[k].y, kind: k === 'tower' ? k : 'cat', k: R.P[k].hd ?? head16(R.dx, R.dy) }); } }
        if (!L.length) { let x = l.x + (h2(l.id, l.year, 61) - 0.5) * 1.6, y = l.y + (h2(l.id, l.year, 62) - 0.5) * 1.2; if (TownGround.wetness(x * A, y * A) > 0.3 || inStream(x, y)) { x = l.x; y = l.y; } L.push({ x, y, kind: l.kind, k: k0 }); }
      }
      L.forEach((e, q) => derelict(e, l, q, now));
    }
    if (scrapsOf !== state) { scrapsOf = state; scraps = []; } scraps = scraps.filter(l => state.year - l.year < LEAVING_YEARS).slice(-30); for (const l of scraps) derelict(l, l, 0, now);
  }
  // One of them, as derelict.js paints it. Its own time (`d`, ticks) runs on between two ticks by the play clock, so that a beam is seen to fall
  let scraps = [], scrapsOf = null; // (the siege tower and the spare catapult, which only the picture knows, stay behind after a siege as well)
  function derelict(e, l, q, now) {
    if (!seen(e.x, e.y, 2) || TownGround.wetness(e.x * A, e.y * A) > 0.4) return; const sd = Math.floor(h2(l.id, q, l.year) * 1e6), age = Math.max(0, state.year - l.year);
    const E = e.E ||= Derelict.make(e.kind, sd, !!l.burnt), dt = (now - (e.seen ?? -1e9)) / 1000; e.d = dt > 1 || dt < 0 ? age : Math.min(age, e.d + dt * (5 + (age - e.d) * 2)); e.seen = now;
    const land = Homes.country(e.x * A, e.y * A), m = Derelict.mark(E, e.d) + land; if (e.m !== m) { e.m = m; pics.delete('derelict'); e.p = solid('derelict', 100, 108, 50, 74, (x, y) => Derelict.paint(E, x, y, e.k, e.d, land, (c => (c & 255) << 16 | c & 0xff00 | c >>> 16 & 255)(WoodView.colour(Math.floor(e.y) * world.size + Math.floor(e.x))))); pics.delete('derelict'); }
    e.p.t = frameNo; stand(e.p, e.x, e.y); if (l.burnt && e.d < 55) for (let j = 0; j < 3; j++) smoke(e.x, e.y, 14, (now / 2600 + j / 3 + h2(l.id, q, 64)) % 1, darkPuff);
  }
  function siegeCrew(a, now, late) {
    let c = null; for (const q of state.cities) if (q.castle && Math.hypot(q.x + 0.5 - a.x, q.y + 0.5 - a.y) < q.castle.R + 9) { c = q; break; }
    const list = []; for (const t of ['cat', 'ram', 'bal']) for (let k = 0; k < Math.min(3, a.engines[t] || 0); k++) list.push(t + k); if (list.length) { list.push('cat9'); if (c && list.length > 2) list.push('tower'); } const made = madeBy(a, list, now), P0 = parks.get(a); if (P0) { const R = trains.get(a.id); if (!R || R.P !== P0) trains.set(a.id, { P: P0, t: now, gone: new Set(), dx: a.vfx, dy: a.vfy }); else { R.t = now; R.dx = a.vfx; R.dy = a.vfy; for (const k of R.gone) if (!list.includes(k)) { made.delete(k); delete P0[k]; } R.gone.clear(); } } for (const k of ['cat9', 'tower']) { const e = made.get(k); if (e && e.end && e.end - e.t0 > MAKE && P0 && P0[k]) { scraps.push({ id: a.id, year: state.year, x: P0[k].x, y: P0[k].y, kind: k === 'tower' ? k : 'cat', k: P0[k].hd ?? head16(a.vfx, a.vfy) }); derelict(scraps[scraps.length - 1], scraps[scraps.length - 1], 0, now); made.delete(k); delete P0[k]; } } // (nobody takes them apart)
    for (const k of made.keys()) if (!list.includes(k)) list.push(k); if (!list.length) return;
    let g = null, tx, ty; if (c) { let bd = 1e9; const P = TownCastle.geo(c).P; c.castle.segs.forEach((s, k) => { if (!s.on || s.hp <= 0) return; const d = Math.hypot(P[k][0] / A - a.vx, P[k][1] / A - a.vy); if (d < bd) { bd = d; g = P[k]; } }); }
    if (g) { tx = g[0] / A; ty = g[1] / A; } else { tx = a.vx + a.vfx * 5; ty = a.vy + a.vfy * 5; } const dx = tx - a.vx, dy = ty - a.vy, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, hd = head16(ux, uy);
    const L = !c && walkers.get(a).go ? column(a) : null;
    list.forEach((key, k) => { const t = key.replace(/\d$/, ''), M = made.get(key), done = M.end ? 1 - clamp((now - M.end) / 2000) : clamp((now - M.t0) / MAKE), st = Math.floor(done * 4), lat = (k - (list.length - 1) / 2) * 0.95, near = c && (t === 'ram' || t === 'tower') ? Math.max(0.6, l - 0.62) : 0.9, at = parked(a, k, key, a.vx - uy * lat * (near > 1 ? 0.6 : 1) + ux * near, a.vy + ux * lat * (near > 1 ? 0.6 : 1) + uy * near, L, now), u = (now / 3400 + h2(a.id, k)) % 1; let { x, y } = at; at.hd = hd; if (!seen(x, y, 2)) return; for (let q = 0; q < 8 && inStream(x, y); q++) { x += (a.vx - x) * 0.3; y += (a.vy - y) * 0.3; } if (inStream(x, y)) return; // (never in the river)
      stand(engine(t, hd, st < 4 ? 0 : t === 'ram' ? (Math.sin(now / 260 + k) > 0 ? 1 : 0) : t === 'tower' ? 0 : u < 0.3 ? 1 : 0, st), x, y); if (st < 4) heard('build', x, y); for (let q = 0, n = crewOf(a); q < n; q++) { let X = x - ux * 0.4 + (h2(q, k) - 0.5) * 0.5, Y = y - uy * 0.4 + (h2(q, k, 2) - 0.5) * 0.4; if (!clear(x, y, X, Y)) { X = x + (h2(q, k) - 0.5) * 0.3; Y = y + (h2(q, k, 2) - 0.5) * 0.2; } if (inStream(X, Y)) continue; stand(soldier(st < 4 ? 'axe' : ['axe', 'shield', 'sword'][q % 3], colOf(a.nation), Math.floor(now / 200 + q) & 1), X, Y, 0, ux < 0); }
      if (st > 3) late.push(() => { if (c && (t === 'cat' || t === 'bal')) { shoot(x, y, tx + (h2(k, 9) - 0.5) * 1.2, ty, t === 'cat' ? 40 : 12, u * 3, t === 'cat' ? 90 : 24, t === 'cat' ? 6 : 0); if (t === 'cat' && u > 0.333 && u < 0.52) put(boom(Math.floor((u - 0.333) * 70), k % 3), tx + (h2(k, 9) - 0.5) * 1.2, ty, 14); } });
    });
  }
  // ---- explosions and fire ----
  const BC = [0xfffbe6, 0xffe88a, 0xffb63e, 0xf07a24, 0xc0441c, 0x7a2c18, 0x5a524c, 0x77706a];
  function boom(f, seed) { f = Math.max(0, Math.min(12, f)); return pic('boom' + f + '_' + seed, 76, 90, 38, 64, (set) => { const t = f / 12; for (let k = 0; k < 13; k++) { const a = h2(k, seed, 1) * TAU, d = h2(k, seed, 2) * 22 * Math.sqrt(t + 0.05), r = (5 + h2(k, seed, 3) * 8) * (t < 0.35 ? 0.5 + t * 1.6 : 1.1 - (t - 0.35) * 0.9), X = 38 + Math.cos(a) * d, Y = 60 + Math.sin(a) * d * 0.6 - t * t * 30 * h2(k, seed, 4); for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const q = Math.hypot(x, y) / r; if (q > 1 || (t > 0.5 && h2(x + 50 | 0, y + 50 | 0, k + f) < (t - 0.5) * 1.7)) continue; set(X + x, Y + y, BC[Math.min(7, Math.floor(t * 6.5 + q * 1.8 + h2(x >> 1, y >> 1, k) * 0.9))]); } } if (t < 0.75) for (let k = 0; k < 14; k++) { const a = h2(k, seed, 5) * TAU, d = t * (20 + h2(k, seed, 6) * 26); set(38 + Math.cos(a) * d, 58 + Math.sin(a) * d * 0.5 - Math.sin(Math.PI * Math.min(1, t * 1.4)) * 20, k & 1 ? 0x3a2c22 : 0xffc04a); } }, false); }
  function fires(now, far) { const N = world.size; for (const i of state.fires.keys()) { const x = i % N, y = (i / N) | 0; if (seen(x, y, 2)) HouseFire.wood(i, x, y, now, tools, far === true); } }
  // Things that are over in a moment (wiles.js): a volley of arrows, burning arrows or rocks upon an army
  const burnsBy = (x, y) => { const N = world.size; for (let j = -1; j <= 1; j += 2) for (let i = -1; i <= 1; i += 2) if (state.fires.has(Math.floor(y + j * 0.6) * N + Math.floor(x + i * 0.6))) return true; return false; };
  function moment(e, t, now, sd) {
    if (e.kind === 'alert') return; // (only heard, audio.js: no mark over the men)
    const [x0, y0] = e.from, n = e.shot === 'fire' ? 9 : e.shot === 'rocks' ? 12 : 26, d = Math.hypot(e.x - x0, e.y - y0);
    for (let k = 0; k < n; k++) {
      const u = (t * 1.9 - h2(sd, k, 84) * 0.8) / 0.95, X0 = x0 + (h2(sd, k, 85) - 0.5) * 1.4, Y0 = y0 + (h2(sd, k, 86) - 0.5) * 1.1, sp = e.shot === 'fire' ? 0.7 : 1.7, X = e.x + (h2(sd, k, 87) - 0.5) * sp, Y = e.y + (h2(sd, k, 88) - 0.5) * sp * 0.8, hi = Math.min(70, 16 + d * 9); if (u <= 0) continue;
      if (e.shot === 'rocks') { shoot(X0, Y0, X, Y, 40, u, 20, 6); if (u > 1 && u < 1.5) smoke(X, Y, 3, (u - 1) * 2); continue; }
      shoot(X0, Y0, X, Y, 10, u, hi); if (e.shot !== 'fire') continue;
      if (u < 1) { const z = 10 * (1 - u) + Math.sin(Math.PI * u) * hi; for (let q = 0; q < 3; q++) { const v = u - q * 0.03; if (v > 0) { ctx.globalAlpha = 1 - q * 0.3; put(tongue(0, Math.floor(now / 70 + k + q) % 8), X0 + (X - X0) * v, Y0 + (Y - Y0) * v, 10 * (1 - v) + Math.sin(Math.PI * v) * hi - 5); } } ctx.globalAlpha = 1; } else if (u < 1.6) put(tongue(0, Math.floor(now / 70 + k) % 8), X, Y, 1);
    }
  }
  function effects(now) {
    if (SETTINGS.effects) for (const e of state.effects) { if (!seen(e.x, e.y, e.kind === 'volley' ? 9 : 3)) continue; const t = (now - e.t0) / EFFECT_LIFE[e.kind], sd = Math.floor(e.seed * 1e6); if (t >= 1 || t < 0) continue; if (e.kind === 'alert' || e.kind === 'volley') moment(e, t, now, sd); else if (e.kind !== 'fallen') for (let k = 0; k < 4; k++) { const u = t * 1.5 - k * 0.14; if (u > 0 && u < 1) put(boom(Math.floor(u * 13), (sd + k) % 3), e.x + (h2(sd, k) - 0.5) * 0.9 * (k ? 1 : 0), e.y + (h2(sd, k, 2) - 0.5) * 0.7 * (k ? 1 : 0)); } }
  }
  // Men who leave their army: at home they go on along the way the column has taken, into the town by its streets, and break up by and by: some
  // to the drill grounds, most to the doors of houses, where they are gone. The men of an army that joins another walk over to it.
  const goers = new WeakMap(), homing = [], joining = new WeakMap(), PACE = 2;
  // The same way without a wet foot: a place in the water is moved to the bank, and where water lies between two places the way goes round it over land
  const bridged = (t) => (world.river[t] && (deckShut().has(t) || !(state.bridgeTiles.get && state.bridgeTiles.get(t))) ? 1e6 : 1); // (rivers only over finished bridges)
  function roundWater(path, legs) {
    const out = [path[0]];
    for (let q = 1; q < path.length; q++) {
      let [x, y] = path[q]; if (!open(x, y)) { x = spot[0]; y = spot[1]; } const [a, b] = out[out.length - 1];
      if (dryPart(a, b, x, y) < 1) { const N = world.size, A0 = { x: Math.floor(a), y: Math.floor(b) }, B0 = { x: Math.floor(x), y: Math.floor(y) }, key = (A0.y * N + A0.x) + '|' + (B0.y * N + B0.x); let L = legs.get(key); if (L === undefined) { L = (!isWater(world, A0.x, A0.y) && !isWater(world, B0.x, B0.y) && legs.size < 24 && landPath(world, state, A0, B0, bridged)) || null; if (L && L.some(t => bridged(t) > 1)) L = null; if (L && L.length > 40) L = null; legs.set(key, L); } if (L) for (let k = 1; k < L.length - 1; k++) out.push([L[k] % N + 0.5, Math.floor(L[k] / N) + 0.5]); else { const f = Math.max(0, dryPart(a, b, x, y) - 0.03); out.push([a + (x - a) * f, b + (y - b) * f]); return out; } } // (no bridge leads there: they part on the bank)
      out.push([x, y]);
    }
    return out;
  }
  // Nobody walks as if along a ruler: long straight pieces of a way through open ground get a few bends
  function winding(x, y, way) {
    const out = []; for (let k = 0; k < way.length; k++) { const q = way[k], d = Math.hypot(q[0] - x, q[1] - y), n = Math.min(24, Math.floor(d / 0.8)), nx = -(q[1] - y) / d, ny = (q[0] - x) / d; let a = x, b = y;
      if (d > 1.6) for (let j = 1; j < n; j++) { const X = x + (q[0] - x) * j / n, Y = y + (q[1] - y) * j / n, s = (Pix3D.soft(X, Y, 1.9, 333) - 0.5) * 1.5 * Math.min(1, 2 * Math.min(j, n - j) / n + 0.3), u = X + nx * s, v = Y + ny * s; if (open(u, v) && clear(a, b, u, v) && clear(u, v, q[0], q[1])) out.push([a = u, b = v]); }
      out.push(q); x = q[0]; y = q[1]; } return out;
  }
  function dismiss(f, g, now) {
    const list = [], n = g.men.length, way = g.way && g.way.length > 1 ? g.way : null, hx = g.x, hy = g.y; let ends = null;
    const R = trains.get(f.id), rigs = R && now - R.t < 1500 ? Object.keys(R.P).filter(k => !R.gone.has(k)).map(k => ({ key: k, t: k.replace(/\d$/, ''), x: R.P[k].x, y: R.P[k].y })) : []; if (R) trains.delete(f.id); // the engines go along
    if (f.into && rigs.length && f.into.engines) { // they roll over to the ones of the other army, and are its own from now on
      let P = parks.get(f.into); if (!P) parks.set(f.into, P = {}); let B = building.get(f.into); if (!B) building.set(f.into, B = { at: now, m: new Map() }); const free = []; for (const t of ['cat', 'ram', 'bal']) for (let k = 0; k < Math.min(3, f.into.engines[t] || 0); k++) if (!P[t + k] || now - (B.m.get(t + k) || { t0: now }).t0 < 400) free.push(t + k); free.push(...['cat9', 'tower'].filter(k => !P[k]));
      for (const e of rigs) { let q = free.findIndex(k => k.replace(/\d$/, '') === e.t); if (q < 0) continue; const [k] = free.splice(q, 1); P[k] = { x: e.x, y: e.y, t: now }; B.m.set(k, { t0: -1e9 }); }
    }
    if (f.into) { const men = g.men.map((q, i) => ({ x: q[0], y: q[1], kind: q[2], u: h2(f.id, i, 33) - 0.5, w: h2(f.id, i, 34) - 0.5, v: 0.85 + h2(f.id, i, 35) * 0.4, st: 0 })), J = { into: f.into, men, col: colOf(f.nation), t: now, of: f }; meet(J); homing.push(J); return; }
    const rest = f.off ? wayOff(f) || [] : g.ahead || [], [ex, ey] = rest.length ? rest[rest.length - 1] : [hx, hy], c = f.city, p = c && TownPlan.peek(c), net = p && TownFolk.net(p), gate = c && gateWay(c, ex, ey), keepIn = gate && castleInside(c), within = (x, y) => !keepIn || keepIn.has(Math.floor(y) * world.size + Math.floor(x)), [ix, iy] = gate && gate.length ? gate[gate.length - 1] : [ex, ey]; // (gate: the way in through the walls, when the town has any: then they go to houses inside. rest: the way the army had not gone yet in the picture. From its end) where they go: up to 7 places not far from where they come in
    if (net) {
      let a0 = net.near(ix * A, iy * A, 420); if (keepIn && a0 >= 0 && !within(net.pts[a0][0] / A, net.pts[a0][1] / A)) { let bd = 1e9; net.pts.forEach((q, k) => { if (!net.part[k] || !within(q[0] / A, q[1] / A)) return; const d = Math.hypot(q[0] / A - ix, q[1] / A - iy); if (d < bd) { bd = d; a0 = k; } }); } const yards = (net.works.get('drill') || []).concat(net.works.get('drillS') || [], net.works.get('barracks') || []), far = (o) => (within(o.x / A, o.y / A) ? Math.hypot(o.x / A - ix, o.y / A - iy) : 1e9);
      let doors = net.homes.filter(o => far(o) < 9); if (keepIn && doors.length < 3) doors = net.homes.concat(...net.works.values()).filter(o => far(o) < 1e8).sort((q, r) => far(q) - far(r)).slice(0, 7); const pickd = yards.filter(o => far(o) < 12).slice(0, 2); for (let q = 0; q < 24 && pickd.length < 7 && doors.length; q++) { const o = doors[(h2(f.id, q, 37) * doors.length) | 0]; if (!pickd.includes(o)) pickd.push(o); }
      if (a0 >= 0) for (const o of pickd) { const L = TownFolk.way(net, a0, o.n); if (L) (ends ||= []).push(L.map(q => [q[0] / A, q[1] / A]).concat([[o.x / A, o.y / A]])); }
    }
    if (!ends && keepIn) { const N = world.size, L = c.footprint.filter((t, k) => k < c.size && keepIn.has(t)).map(t => [t % N + 0.5, Math.floor(t / N) + 0.5]).sort((q, r) => Math.hypot(q[0] - ix, q[1] - iy) - Math.hypot(r[0] - ix, r[1] - iy)); ends = (L.length ? L.slice(0, 4) : [[ix, iy]]).map(q => [q]); }
    if (gate && gate.length) ends = ends.map(E => gate.slice(-2).concat(E)); // (the gate and the first ground behind it)
    if (!ends) ends = [0, 1, 2, 3].map(q => [[f.tx + (h2(f.id, q, 38) - 0.5) * 1.6, f.ty + (h2(f.id, q, 39) - 0.5) * 1.6]]);
    if (rest.length) ends = ends.map(E => rest.concat(E));
    { // into the town through a gate or a breach, and round its houses
      around(hx, hy, 14); blocked.push(...floodsNear(hx, hy, 14)); const known = new Map(); ends = ends.map(E => { const out = []; let p = [hx, hy]; E.forEach((q, k) => { if (k < E.length - 1 || E.length === 1) { if (!open(q[0], q[1])) q = spot.slice(); if (!clear(p[0], p[1], q[0], q[1])) { const key = p + '|' + q; let L = known.get(key); if (L === undefined) known.set(key, L = seek(p[0], p[1], q[0], q[1], 30000, 9)); if (L) out.push(...L.slice(0, -1)); } } out.push(p = q); }); return winding(hx, hy, out); });
    }
    const legs = new Map(); floods = floodsNear(hx, hy, 12); blocked = floods;
    rigs.forEach(e => g.men.push([e.x, e.y, 'rig:' + e.t]));
    for (let i = 0; i < g.men.length; i++) {
      const [x, y, kind] = g.men[i], path = [[x, y]]; let off = (h2(f.id, i, 40) - 0.5) * 0.8; // (each has his own side of the way: they go in a loose crowd, not in a file)
      if (way) { let k = 0, bd = 1e9; for (let q = 0; q < way.length; q++) { const d = (way[q][0] - x) ** 2 + (way[q][1] - y) ** 2; if (d < bd) { bd = d; k = q; } } const o = clamp((x - way[k][0]) * -way[k][3] + (y - way[k][1]) * way[k][2], -0.3, 0.3); for (let q = k - 4; q > 0; q -= 4) path.push([way[q][0] - way[q][3] * o, way[q][1] + way[q][2] * o]); }
      path.push([hx, hy]); const end = ends[(h2(f.id, i, 41) * ends.length) | 0]; for (const q of end) path.push(q);
      list.push({ x, y, kind, path: floods.length ? roundWater(path, legs) : path, k: 1, off, v: kind.startsWith('rig') ? 0.8 : 0.9 + h2(f.id, i, 42) * 0.22, rig: kind.startsWith('rig') ? kind.slice(4) : null, st: 0, al: 1 });
    }
    homing.push({ of: f, men: list, col: colOf(f.nation), t: now, v: clamp(g.v, PACE, 5) });
  }
  // Two armies become one: the smaller one walks up as a body, those in front first, each toward the edge of the other that faces him (`meet`: nobody crosses anybody's way),
  // falls in there and goes to his place in the ranks (`fallIn`). They once ran all to one point in the middle and were gone, while the other army formed up anew at one blow
  function meet(g) {
    const a = g.into; if (!comers(a)) joining.set(a, { ready: [[], [], [], []], left: g.men.length, at: frameNo }); g.J = joining.get(a); const H = lastMen.get(a.id), P = H ? H.men.map(q => [H.m[q[5]] - a.vx, H.m[q[5] + 1] - a.vy]) : []; if (!g.men.length) return;
    let x = 0, y = 0; for (const m of g.men) { x += m.x / g.men.length; y += m.y / g.men.length; } const l = Math.hypot(a.vx - x, a.vy - y) || 1, ux = (a.vx - x) / l, uy = (a.vy - y) / l, side = (p, q) => q * ux - p * uy, n = g.men.length;
    P.sort((p, q) => side(p[0], p[1]) - side(q[0], q[1])); const M = g.men.map(m => [side(m.x - x, m.y - y), (m.x - x) * ux + (m.y - y) * uy, m]).sort((p, q) => p[0] - q[0]), front = Math.max(...M.map(q => q[1]));
    M.forEach(([, d, m], i) => { m.ox = m.u * 0.8; m.oy = m.w * 0.8; let bd = 1e9; for (let q = 0; q < 6 && P.length; q++) { const o = P[clamp(Math.round((i + 0.5) / n * (P.length - 1) + (h2(i, q, 55) - 0.5) * Math.max(4, P.length * 0.12)), 0, P.length - 1)], e = o[0] * ux + o[1] * uy; if (e < bd) { bd = e; m.ox = o[0]; m.oy = o[1]; } } if (m.sp === undefined) { m.sp = 0; m.wait = Math.min(1.2, (front - d) * 0.45) + h2(i, n, 56) * 0.35; } });
  }
  function homegoers(now) {
    for (const g of homing) if (g.J) { g.J.left = 0; g.J.at = frameNo; }
    for (let q = homing.length - 1; q >= 0; q--) {
      const g = homing[q], dt = clamp((now - g.t) / 1000, 0, 0.6); if (now - g.t > 1500) { homing.splice(q, 1); continue; } g.t = now; shines = true; if (q === homing.length - 1) seeks = Math.max(seeks, 1.5);
      { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const m of g.men) { x0 = Math.min(x0, m.x); y0 = Math.min(y0, m.y); x1 = Math.max(x1, m.x); y1 = Math.max(y1, m.y); } if (g.men.length) { const x = (x0 + x1) / 2, y = (y0 + y1) / 2, r = Math.hypot(x1 - x0, y1 - y0) / 2 + 7; around(x, y, r); if (!g.into) blocked.push(...floodsNear(x, y, r)); } }
      if (g.into) {
        if (g.into.dead) { const f = state.fades.find(e => e.id === g.into.id && e.into && !e.into.dead); if (f) { g.into = f.into; for (const m of g.men) m.here = 0; meet(g); g.J.left = 0; } } // (the army they are walking to has itself joined another one)
        const a = g.into, way = armyWay(a) || []; floods = floodsNear(a.vx, a.vy, 9); let nr = 0; for (const m of g.men) { if (m.gone) continue; let X = a.vx + m.ox, Y = a.vy + m.oy; if (floods.length && (m.wet === undefined || (nr++ + frameNo) % 5 === 0)) m.wet = dryPart(m.x, m.y, X, Y) < 1; if (floods.length && m.wet) { let k = way.length - 1; while (k >= 0 && dryPart(m.x, m.y, way[k][0], way[k][1]) < 1) k -= 4; if (k >= 0) [X, Y] = way[k]; else { m.al = (m.al ?? 1) - dt * 1.5; X = m.x; Y = m.y; } } /* (water between them: round it, the way the army went) */ if (!open(X, Y)) { X = spot[0]; Y = spot[1]; } const d = Math.hypot(X - m.x, Y - m.y); if (!clear(m.x, m.y, X, Y)) { const c = corner(m.by ||= {}, m.x, m.y, X, Y, now); if (c) [X, Y] = c; else { X = m.x; Y = m.y; if (m.by.bad > 4) m.al = (m.al ?? 1) - dt * 1.5; } } /* (round houses and walls) */ const dx = X - m.x, dy = Y - m.y, e = Math.hypot(dx, dy), v = (m.wait -= dt) > 0 ? 0 : Math.min(PACE + Math.max(0, d - 1.5) * 1.5, runs(walkers.get(a), d, 0.5)) * m.v; m.sp += (v - m.sp) * (1 - Math.exp(-dt / 0.45)); /* (nobody starts at a blow) */ const l = Math.min(e, m.sp * dt); if (e > 0) { m.x += dx / e * l; m.y += dy / e * l; if (dt) { m.vx = dx / e * l / dt; m.vy = dy / e * l / dt; } } m.st += l; m.dx = dx || m.dx;
          if (a.dead) m.al = (m.al ?? 1) - dt * 1.5; else if (d < 0.3) { if (!m.here) { m.here = now; g.J.ready[sortOf(m.kind)].push(m); } else if (now - m.here > 1200) m.al = (m.al ?? 1) - dt * 2; } } // (no place for one more gun or drummer: he goes under in the crowd)
        for (const m of g.men) if (m.al <= 0) m.gone = true; g.men = g.men.filter(m => !m.gone); g.J.left += g.men.length; }
      else {
        g.v += (PACE - g.v) * (1 - Math.exp(-dt / 0.9));
        for (const m of g.men) {
          let l = g.v * m.v * dt; const last = m.path.length - 1; m.st += l;
          while (l > 0 && m.k <= last) { let [X, Y] = m.path[m.k]; if (m.k > 1 && m.k < last) { const [a, b] = m.path[m.k - 1], e = Math.hypot(X - a, Y - b); if (e > 0.01 && (m.out ||= Math.abs(m.x - m.path[0][0]) + Math.abs(m.y - m.path[0][1]) > 0.5)) { /* (once out he keeps to his side: asked anew each time, he went to and fro across this line for good) */ const o = m.off * (townMask(state).at.has(Math.floor(Y) * world.size + Math.floor(X)) ? 0.3 : 0.55 + 0.35 * Math.sin(m.k * 0.9 + m.off * 40)), vx = (X - a) / e, vy = (Y - b) / e; X -= vy * o; Y += vx * o; if (solidAt(X, Y)) [X, Y] = m.path[m.k]; } }
            let by = false; if (!(m.sure === m.k && now < m.till) && (m.k < last || last < 3 ? !clear(m.x, m.y, X, Y) : wallPart(m.x, m.y, X, Y) < 1)) { if (solidAt(X, Y) && m.k < last && !solidAt(m.x, m.y)) { m.k++; continue; } const c = corner(m.by ||= {}, m.x, m.y, X, Y, now); if (!c) { if (m.by.bad > 4) { m.by.bad = 0; m.miss = (m.miss || 0) + 1; if (m.miss > 7) m.lost = true; else m.k = Math.min(last, m.k + 1 + (m.miss >> 1)); } break; } /* (no way to this place: he makes for one farther on) */ [X, Y] = c; by = true; } else if (m.sure !== m.k || now >= m.till) { m.sure = m.k; m.till = now + 700; } // (a house or a wall before him: round it)
            const dx = X - m.x, dy = Y - m.y, d = Math.hypot(dx, dy); if (Math.abs(dx) > 0.01) m.dx = dx; if (m.rig && d > 0.02) { m.hx = (m.hx || dx / d) * 0.9 + dx / d * 0.1; m.hy = (m.hy ?? dy / d) * 0.9 + dy / d * 0.1; } if (d <= l) { m.x = X; m.y = Y; l -= d; if (!by) m.k++; else if (d < 1e-3) break; } else { m.x += dx / d * l; m.y += dy / d * l; l = 0; } }
          if (m.k > last) m.al -= dt * (m.rig ? 0.5 : 5); /* (an engine is taken apart where it comes to rest) */ else if (m.lost || TownGround.wetness(m.x * A, m.y * A) > 0.6 && !onBridge(m.x, m.y, 0.3) && !TownGround.river(m.x * A, m.y * A, 6)) { m.lost = true; m.al -= dt * 4; } else if (m.k === last && !m.rig) { const e = m.path[last]; m.al = clamp(Math.hypot(e[0] - m.x, e[1] - m.y) * 5, 0.25, 1); }
        }
        g.men = g.men.filter(m => m.al > 0);
      }
      for (const m of g.men) if (m.rig) { if (seen(m.x, m.y, 2)) { const go = m.k <= m.path.length - 1; ctx.globalAlpha = clamp((m.al ?? 1) * 5); stand(engine(m.rig, head16(m.hx || 1, m.hy || 0), 0, go ? 4 : Math.max(0, Math.min(3, Math.floor(m.al * 4)))), m.x, m.y); for (let k = 0; k < 4 && go; k++) stand(soldier(['axe', 'shield', 'sword'][k % 3], g.col, Math.floor(m.st / 0.05 + k) & 1), m.x - (m.hx || 0) * (0.35 + (k >> 1) * 0.15) + (k & 1 ? 0.16 : -0.16), m.y - (m.hy || 0) * (0.35 + (k >> 1) * 0.15) + 0.05, 0, m.dx < 0); } } else if (seen(m.x, m.y, 0.5) && (thin === 1 || m.kind === 'cannon' || m.kind === 'banner' || (m.lot ??= h2(m.v * 1e6, m.off * 1e6, 58)) < thin)) { ctx.globalAlpha = clamp(m.al ?? 1); stand(m.kind === 'cannon' ? cannon(head16(m.dx || 1, 0)) : soldier(m.kind, g.col, Math.floor(m.st / 0.05) & 1), m.x, m.y, 0, m.dx < 0); } ctx.globalAlpha = 1; shines = false;
      if (!g.men.length) homing.splice(q, 1);
    }
  }
  function drop(f, g, now) { // beaten or starved: every man falls where he stood, at his own moment
    if (laid.has(f)) return; laid.add(f); const col = colOf(f.nation), men = g ? g.men : Array.from({ length: Math.min(Math.ceil(f.troops) || 1, clamp(Math.round(Math.sqrt(f.troops) * 4), 6, 150)) }, (_, k) => [f.x + (h2(f.id, k) - 0.5) * 1.8, f.y + (h2(f.id, k, 2) - 0.5) * 1.2, k % 11 ? 'pike' : 'horse']);
    men.forEach(([x, y, kind], i) => lay(x, y, kind, col, now + h2(f.id, i, 43) * 700, LIE + h2(f.id, i, 44) * 1500, i & 1));
  }
  function fallen(now) {
    state.fades = state.fades.filter(f => now - f.t0 < f.dur); if (lastMen.size > 60) for (const [id, g] of lastMen) if (now - g.t > 3000) lastMen.delete(id);
    for (const f of state.fades) {
      let g = goers.get(f); if (g === undefined) { g = lastMen.get(f.id) || null; if (g && now - g.t > 1500) g = null; if (g) { g = { men: g.men.map(q => [g.m[q[5]], g.m[q[5] + 1], q[2]]), way: g.way, x: g.x, y: g.y, v: g.v, ahead: armyAhead(g.a) }; lastMen.delete(f.id); if (!f.fell) dismiss(f, g, now); } else if (!f.fell) f.dur = Math.max(f.dur, Math.hypot(f.tx - f.x, f.ty - f.y) * 300); goers.set(f, g); } // (seen last just now: his men go on from where they are)
      if (f.fell) { drop(f, g, now); continue; } if (g || f.tx !== f.x || f.ty !== f.y) continue; // (who was not in the picture when he left is not drawn on his way)
      if (!seen(f.x, f.y, 3) && !seen(f.tx, f.ty, 3)) continue; const t = (now - f.t0) / f.dur, col = colOf(f.nation), go = !f.fell && (f.tx !== f.x || f.ty !== f.y), n = Math.min(Math.ceil(f.troops) || 1, clamp(Math.round(Math.sqrt(f.troops) * 4), 6, 150));
      for (let k = 0; k < n; k++) { const h = h2(f.id, k); if (go) { const u = clamp(t * 1.5 - k / n * 0.5), al = 1 - clamp((u - 0.75) * 4); if (al <= 0) continue; ctx.globalAlpha = al; stand(soldier(k ? ['pike', 'shield', 'gun', 'bow'][(k >> 3) & 3] : 'banner', col, Math.floor(now / 180 + h * 5) & 1), f.x + (f.tx - f.x) * u + ((k % 6) - 2.5) * 0.1, f.y + (f.ty - f.y) * u + (h - 0.5) * 0.3, 0, f.tx < f.x); } else { ctx.globalAlpha = 1 - clamp((t - 0.65) / 0.35); put(soldier(k % 11 ? ['pike', 'shield'][k & 1] : 'horse', col, t < h * 0.3 ? 3 : 4), f.x + (h - 0.5) * 1.8, f.y + (h2(f.id, k, 2) - 0.5) * 1.2, 0, k & 1); } }
      ctx.globalAlpha = 1;
    }
    homegoers(now); corpses(now);
  }
  // ---- camps ----
  // Everything in a camp is put up piece by piece: st 0 = pegs and a roll of canvas, 1 = the poles, 2 = half covered, 3 = it stands
  // The round tent is plain canvas: seams, a trodden hem, a door with its flaps thrown back; the colour shows at the eaves, the tip and the pennant only (stripes looked like a circus)
  const roundTent = (f, x, y, col, roof) => {
    const cloth = mix(col, 0xddcfae, 0.74), seam = mul(cloth, 0.8), trim = mix(col, 0x8a7a5e, 0.25), worn = (u, v, k) => (h2(u / 3 | 0, v / 2 | 0, k) < 0.16 ? mul(cloth, 0.94) : cloth);
    drum(f, 0, 0, 10, 10, 12, 0, 9, (u, v) => (v < 1.6 ? mul(cloth, 0.72) : Math.floor(u) % 10 === 0 ? seam : worn(u, v, 91)));
    for (let z = 0; z < 8; z++) { const w = 2.6 * (1 - z / 9); for (let k = -4; k <= 4; k++) { const d = Math.abs(k) - w; if (d < 0) dot(x + k, y + 10.4, z, 0x2e241b); else if (d < 1) dot(x + k, y + 10.8, z, mul(cloth, 1.06)); } }
    if (!roof) return; const L = Math.hypot(13, 12); drum(f, 0, 0, 12, 0, 12, 9, 22, (u, v) => (v > L - 2.4 || v < 3.4 ? trim : worn(u, v, 92)));
    for (let k = 0; k < 6; k++) { const a = k * TAU / 6 + 0.26, q = pt(f, Math.cos(a) * 11, Math.sin(a) * 11, 10.2); if (q[1] > y - 4) line([x, y, 21.4], q, seam); }
    line([x, y, 22], [x, y, 28], 0x4a3a2a); for (let k = 1; k < 6; k++) for (let j = 0; j < (k < 4 ? 2 : 1); j++) dot(x + k, y, 28 - j, trim);
  };
  // A campfire: a ring of stones, ash and embers, logs leaned together, the flame between the back ones and the front ones; `spare` = firewood lying beside it
  const hearth = (front) => solid('hearth' + front, 24, 24, 12, 14, (x, y) => {
    const W = [0x7a5531, 0x5c4026, 0x8a6236], log = (a, b, c) => { line(a, b, c, 2); dot(a[0], a[1], a[2] + 0.6, 0xc49a62, 2); };
    if (!front) for (let j = -5; j <= 5; j++) for (let k = -6; k <= 6; k++) { const d = Math.hypot(k / 6.5, j / 5.5), h = h2(k, j, 93); if (d < 1) flat(x + k, y + j, d < 0.6 && h < 0.4 ? [0xe8701e, 0xc23c12, 0xf0a030][(h * 7.5) | 0] : h < 0.6 ? 0x3a322c : 0x5a524a); }
    for (let k = 0; k < 11; k++) { const a = k * TAU / 11 + 0.2, b = Math.sin(a); if (b > 0 !== !!front) continue; dot(x + Math.cos(a) * 7, y + b * 5.4, 1, [0x8c877c, 0xa29c8f, 0x77726a][k % 3], 2); dot(x + Math.cos(a) * 7 - 0.5, y + b * 5.4, 1.6, 0xb8b2a4); }
    if (front) { log([x - 5, y + 2.5, 0], [x + 1, y + 1.5, 3], W[0]); log([x + 5, y + 2.5, 0], [x - 1, y + 1.5, 3], W[2]); } else { log([x - 6, y - 1.5, 1], [x + 1, y - 1, 5], W[1]); log([x + 6, y - 1.5, 1], [x - 1, y - 1, 5], W[0]); log([x, y - 4, 1], [x, y, 4], W[2]); }
  });
  const woodpile = () => solid('woodpile', 20, 20, 10, 15, (x, y) => { // (split logs, their pale ends to the front)
    const all = []; for (let j = 0; j < 2; j++) for (let q = 0; q < 3 - j; q++) all.push([x + (q - (2 - j) / 2) * 4, 1 + j * 3, (q + j * 2) % 3]);
    for (const [X, z, k] of all) for (let v = 2; v >= 0; v--) dot(X, y - v, z, v === 0 ? 0x4a331d : [0x7a5531, 0x64452a, 0x8d673c][k], 4);
    for (const [X, z] of all) { dot(X, y, z + 0.1, 0xc49a62, 2); dot(X - 0.5, y, z + 0.2, 0xe0c08a); }
  });
  function campfire(x, y, now, sd) { stand(hearth(0), x, y); stand(HouseFire.flame(0, Math.floor(now / 62) + sd), x, y + 0.0005, 3); stand(hearth(1), x, y + 0.001); stand(woodpile(), x + 0.02, y + 0.29); }
  const tent = (col, v, st = 3) => solid('tent' + col + v + (st < 3 ? '_' + st : ''), 44, 44, 22, 32, (x, y) => {
    const f = frame(x, y, v === 1 ? 0.3 : 0), pale = mix(col, 0xe8dcc0, 0.5), P = 0x6b4b2c; if (st < 3) {
      const g = { ...f, c: -f.s, s: f.c }; for (const [a, b] of [[-9, -7], [9, -7], [-9, 7], [9, 7]]) line(pt(g, a, b, 0), pt(g, a, b, 2), P); if (st < 2) { box(f, -6, 8, 5, 11, 0, 2.6, pale, mix(pale, 0xffffff, 0.2)); line(pt(f, -12, 6, 0.6), pt(f, -12, -8, 0.6), P); }
      if (v === 2) { if (st > 0) { line([x, y, 0], [x, y, 27], P, 2); for (let k = 0; k < 8; k++) { const q = pt(f, Math.cos(k * TAU / 8) * 10, Math.sin(k * TAU / 8) * 10, 0); line(q, [q[0], q[1], 9], P); line([q[0], q[1], 9], [x, y, 22], 0x9a8058); } } else line([x - 2, y + 1, 0], [x + 9, y - 6, 1], P, 2); if (st > 1) roundTent(f, x, y, col, false); return; }
      if (st > 0) { for (const a of [-9, 0, 9]) { line(pt(g, a, -7, 0), pt(g, a, 0, 12), P); line(pt(g, a, 7, 0), pt(g, a, 0, 12), P); } line(pt(g, -9, 0, 12), pt(g, 9, 0, 12), P); } if (st > 1) gable(g, -9, -7, 1, 7, 0, 12, 0, MAT.stripes(mix(col, 0xe8dcc0, 0.55), mix(col, 0xe8dcc0, 0.4), 3), 0xd8ccb0); return;
    }
    if (v === 2) { roundTent(f, x, y, col, true); } else { gable({ ...f, c: -f.s, s: f.c }, -9, -7, 9, 7, 0, 12, 0, MAT.stripes(mix(col, 0xe8dcc0, 0.55), mix(col, 0xe8dcc0, 0.4), 3), 0xd8ccb0); }
  });
  const hut = (st = 4) => solid('camphut' + st, 60, 50, 30, 36, (x, y) => { // st 0-4: logs, low walls, walls, rafters, finished
    const f = frame(x, y), LW = MAT.wall({ k: 'log', base: 0x8d643c, trim: 0x4a331d, w: 40, door: 2 }); if (st < 4) for (let k = 0; k < 5 - st; k++) box(f, -16 + (k > 2 ? 3 : 0), 10 + (k % 3) * 2.6, 8, 12.2 + (k % 3) * 2.6, k > 2 ? 2.2 : 0, k > 2 ? 4.4 : 2.2, 0x7a5531, 0xa97b45);
    if (!st) { for (const a of [-20, 20]) for (const b of [-8, 8]) line(pt(f, a, b, 0), pt(f, a, b, 5), 0x4a331d, 2); return; } box(f, -20, -8, 20, 8, 0, st < 2 ? 4 : 9, LW, st < 4 ? 0x5c4226 : null);
    if (st === 3) { for (let a = -20; a <= 20; a += 8) { line(pt(f, a, -8, 9), pt(f, a, 0, 17), 0x9b7443); line(pt(f, a, 8, 9), pt(f, a, 0, 17), 0x9b7443); } line(pt(f, -20, 0, 17), pt(f, 20, 0, 17), 0x9b7443, 2); } if (st > 3) gable(f, -20, -8, 20, 8, 9, 8, 2, MAT.roof('thatch', 0xbf9d4c), 0x7b5531);
  });
  const stakes = (st = 3) => solid('stakes' + st, 40, 30, 20, 20, (x, y) => { if (st > 1) line([x - 16, y, 3], [x + 16, y, 3], 0x6b4b2c, 2); for (let k = -15, q = 0; k <= 15; k += 5, q++) { if ((q * 3) % 7 >= (st + 1) * 2) continue; line([x + k, y + 3, 0], [x + k + 2, y - 4, 10], 0x9b7443, 2); line([x + k + 2, y - 3, 0], [x + k, y + 5, 10], 0x7a5a38, 2); } });
  // How far each thing of a camp is, 0-1: pitched one after the other once the men have come, and struck again before they leave (in real time; a camp that has been
  // there for long stands already when it is seen first). `encamped` = the camps that show now, those that are being struck included
  const pitched = new Map(), PITCH = 420, UPTIME = 1900; let pitchState = null, pitchAt = -1, inCamp = [];
  function encamped(now) {
    if (pitchState !== state) { pitchState = state; pitched.clear(); pitchAt = -1; } if (pitchAt === now) return inCamp; pitchAt = now; const live = new Set();
    const see = (o, beach) => { live.add(o); if (!pitched.has(o)) { const age = state.year - (o.born ?? -1e9); pitched.set(o, { v: beach ? { kind: 'camp', nation: o.nation, ref: o.ref, x: Math.floor(o.x), y: Math.floor(o.y), big: true, beach: true } : o, col: colOf(o.nation), t0: age > 25 ? -1e9 : now - age * 100 }); } };
    for (const v of (state.camps || new Map()).values()) if (v.kind === 'camp' && state.nations[v.nation] === v.ref) see(v, false); for (const L of state.landings) see(L, true);
    for (const [o, e] of pitched) { if (live.has(o)) { e.end = undefined; if (e.v.beach) { e.v.x = Math.floor(o.x); e.v.y = Math.floor(o.y); } } else { e.end ??= now; if (now - e.end > 3600) pitched.delete(o); } } return inCamp = [...pitched.values()];
  }
  const raised = (e, now, k) => Math.min(clamp((now - e.t0 - k * PITCH) / UPTIME), e.end === undefined ? 1 : 1 - clamp((now - e.end - (11 - Math.min(11, k)) * 200) / 1100));
  // ---- field works: the barriers soldiers put up along a front ----
  // What is built depends on the ground (felled trees in a wood, dry stone in the hills, sand and wicker baskets in the desert, carts and
  // barrels near a town), on the habits of the nation, on how long the soldiers have been there and on the fighting close by.
  const LOG = [0x8a6236, 0x9b7443, 0x7a5530, 0x6b4b2c], WORKS = {
    palisade(f, r, hurt) { for (let q = 0; q < 6; q++) { const x = -8 + q * 3.1 + r(q, 1), h = 13 + r(q, 2) * 6; if (r(q, 3) < hurt * 0.7) { box(frame(...pt(f, x, 0, 0).slice(0, 2), f.a), -1.3, -1.2, 1.3, 1.2, 0, 2 + r(q, 4) * 4, 0x4f3820, 0xc49a62); continue; } const c = LOG[(r(q, 5) * 4) | 0]; drum(f, x, 0, 1.5, 1.4, 7, 0, h, c, 0xb98f58); drum(f, x, 0, 1.4, 0, 7, h, h + 4, 0xc49a62); } if (hurt < 0.6) line(pt(f, -9, 1.8, 7), pt(f, 9, 1.8, 7 + r(9, 1)), 0x5a4028, 2); },
    stakes(f, r, hurt) { line(pt(f, -9, -1, 3), pt(f, 9, -1, 3), 0x6b4b2c, 2); for (let q = 0; q < 6; q++) { if (r(q, 3) < hurt * 0.6) continue; const x = -8 + q * 3.2 + r(q, 1) * 1.4, l = 8 + r(q, 2) * 5; line(pt(f, x, -4, 0), pt(f, x + r(q, 4) * 2 - 1, l * 0.75, l), LOG[q & 3], 2); const e = pt(f, x + r(q, 4) * 2 - 1, l * 0.75, l); dot(e[0], e[1], e[2] + 1, 0xd9b984); } },
    cheval(f, r, hurt) { const sag = hurt * 4; line(pt(f, -9, 0, 7 - sag), pt(f, 9, 0, 7), 0x5a4028, 3); for (let q = 0; q < 5; q++) { if (r(q, 3) < hurt * 0.55) continue; const x = -7.5 + q * 3.8 + r(q, 1); line(pt(f, x, -6, 0), pt(f, x, 6, 13), LOG[q & 3], 2); line(pt(f, x + 1.4, 6, 0), pt(f, x + 1.4, -6, 13), LOG[(q + 1) & 3], 2); } },
    abatis(f, r, hurt) { for (let q = 0; q < (hurt > 1.2 ? 1 : 2); q++) { const x = -5 + q * 9 + r(q, 1) * 3, c = r(q, 2) < 0.5 ? 0x6d4c30 : 0x7d6a50, tip = pt(f, x + (r(q, 3) - 0.5) * 6, 9, 3), root = pt(f, x, -7, 2); line(root, tip, c, 3); dot(root[0], root[1], 3, 0xc49a62, 3); for (let k = 0; k < (hurt >= 1 ? 3 : 8); k++) { const u = 0.3 + k * 0.09, sd = k & 1 ? 1 : -1, b = [root[0] + (tip[0] - root[0]) * u, root[1] + (tip[1] - root[1]) * u, 3], e = pt(f, x + sd * (3 + r(q * 9 + k, 4) * 4), -7 + 16 * u + 4, 4 + r(q * 9 + k, 5) * 6); line(b, e, c); if (hurt < 0.4 && r(q * 9 + k, 6) < 0.6) dot(e[0], e[1], e[2], [0x4b7a3a, 0x6b8f43, 0x8a7a3a][k % 3], 3); } } },
    gabion(f, r, hurt) { for (let q = 0; q < 3; q++) { const x = -6.4 + q * 6.3, h = (9 + r(q, 1) * 2) * (r(q, 3) < hurt * 0.7 ? 0.45 : 1); drum(f, x, r(q, 2) - 0.5, 3.2, 3.4, 10, 0, h, (u, v) => ((Math.floor(u) + Math.floor(v / 2)) & 1 ? 0xa8824e : 0x7d5c34), (u, v) => (h2(u | 0, v | 0, q) < 0.4 ? 0x6d5438 : 0x806444)); } if (hurt < 0.5 && r(5, 5) < 0.5) line(pt(f, -9, 0, 12), pt(f, 9, 0, 12), 0x6b4b2c, 3); },
    sand(f, r, hurt) { for (let j = 0; j < (hurt > 0.5 ? 2 : 3); j++) for (let q = 0; q < 4 - (j >> 1); q++) { if (r(q + j * 7, 3) < hurt * 0.4) continue; const x = -7 + q * 4.6 + (j & 1) * 2.2, c = [0xc9b07a, 0xb99c66, 0xd4be8c][(r(q + j * 7, 1) * 3) | 0]; box(f, x - 2.1, -2 + j * 0.4, x + 2.1, 2 - j * 0.4, j * 2.7, j * 2.7 + 2.5, c, mul(c, 1.12)); } },
    stone(f, r, hurt) { for (let j = 0; j < 3; j++) for (let q = 0; q < 6; q++) { if (r(q + j * 9, 3) < hurt * 0.55 + j * 0.12) continue; const x = -8 + q * 3.1 + (j & 1) * 1.3 + r(q + j * 9, 1), c = mul(0x9a958a, 0.82 + r(q + j * 9, 2) * 0.35); box(f, x - 1.6, -2.2 + j * 0.5, x + 1.6, 2.2 - j * 0.5, j * 2.8, j * 2.8 + 2.7, c, mul(c, 1.15)); } },
    bank(f, r, hurt) { const e = (u, v) => [0x7a5c3c, 0x86683f, 0x6c5034][(h2(u | 0, v | 0, 3) * 3) | 0]; box(f, -9, -3, 9, 3, 0, 4, e, e); box(f, -9, -1.6, 9, 1.4, 4, 7 - hurt * 2, e, e); for (let q = 0; q < 5; q++) if (r(q, 3) > hurt * 0.6) line(pt(f, -8 + q * 4, 2, 4), pt(f, -8 + q * 4 + r(q, 1), 7, 8 + r(q, 2) * 3), LOG[q & 3], 2); },
    junk(f, r, hurt) { const v = (r(1, 1) * 3) | 0; if (v === 0) { const g = pt(f, 0, 0, 0), t = frame(g[0], g[1], f.a + (r(1, 2) - 0.5) * 0.5); box(t, -8, -3, 8, 2, 1, 8, MAT.stripes(0x8a6236, 0x6b4b2c, 3), 0x9b7443); for (const x of [-5, 5]) { const w = pt(t, x, 3.2, 5); for (let k = 0; k < 14; k++) dot(w[0] + Math.cos(k * 0.45) * 4, w[1], w[2] + Math.sin(k * 0.45) * 4, 0x4a3420); dot(w[0], w[1], w[2], 0x4a3420, 2); } } else if (v === 1) for (let q = 0; q < 4; q++) drum(f, -7 + q * 4.6, r(q, 2) - 0.5, 2, 2.1, 9, 0, r(q, 3) < hurt * 0.6 ? 3 : 7, (u, z) => ((z | 0) === 2 || (z | 0) === 5 ? 0x4a4a4e : 0x8a5a30), 0xb98f58); else for (let q = 0; q < 4; q++) { const z = q === 3 ? 5.5 : 0, x = q === 3 ? -1 : -6 + q * 5.4; if (q === 3 && hurt > 0.4) continue; box(f, x - 2.5, -2.5, x + 2.5, 2.5, z, z + 5.4, MAT.stripes(0x9b7443, 0x7a5a34, 2), 0xb98f58); } },
  };
  const work = (kind, k, v, hurt, snow, col) => solid('work' + kind + k + v + hurt + (snow ? 's' : '') + (col || ''), 50, 50, 25, 32, (x, y) => {
    const f = Object.assign(frame(x, y, k * Math.PI / 8), { a: k * Math.PI / 8 }); WORKS[kind](f, (q, j) => h2(v * 53 + q, j, 17), [0, 0.45, 0.9, 1.5, 1][hurt]); // (hurt 3, 4: it has just been begun, it is half done)
    if (col) { const p = pt(f, 4, -2, 0); line([p[0], p[1], 0], [p[0], p[1], 22], 0x4a3a2a); for (let j = 0; j < 5; j++) for (let q = 1; q < 8 - (j > 3 ? 2 : 0); q++) dot(p[0] + q, p[1], 22 - j, j === 2 ? 0xf0e8d4 : col); }
    if (snow) for (let q = 0; q < 26; q++) { const p = pt(f, (h2(v, q, 5) - 0.5) * 19, (h2(v, q, 6) - 0.5) * 7, 0.4); dot(p[0], p[1], p[2] + (q % 3) * 0.2, 0xf4f8fb, 2); }
  });
  // A line of field works (state.camps, kind 'line'): one course, piece close beside piece and all of one make, each turned the way the line runs
  // there, with narrow openings to sally out through and where a road or a river crosses it. It is built from the middle outward and carried off from its ends.
  const works = new WeakMap(), PIECE = 0.27, OPENING = 11; // per line: its pieces, what it is made of, and the worst each piece has been through
  function layLine(v) {
    const P = v.pts, n = P.length >> 1, list = [], N = world.size, mx = Math.floor(v.x), my = Math.floor(v.y), t = world.tiles[my][mx], town = state.cities.some(c => Math.hypot(c.x - v.x, c.y - v.y) < 3 + Math.sqrt(c.size) * 0.6), seed = Math.round(v.x * 131 + v.y * 977);
    const L = town ? ['palisade', 'gabion', 'junk'] : t === T.FOREST ? (burntShare(my * N + mx) > 0.4 ? ['palisade', 'bank', 'cheval', 'stakes'] : ['abatis', 'palisade', 'stakes']) : t >= T.MOUNTAIN ? ['stone', 'stone', 'cheval'] : t === T.DESERT || t === T.BEACH ? ['sand', 'gabion', 'stakes'] : ['palisade', 'stakes', 'bank', 'cheval', 'gabion'], main = L[Math.floor(h2(seed, v.nation, 61) * L.length)];
    let len = 0; const at = [0]; for (let k = 1; k < n; k++) at.push(len += Math.hypot(P[k * 2] - P[k * 2 - 2], P[k * 2 + 1] - P[k * 2 - 1])); const m = Math.floor(len / PIECE / 2);
    for (let q = -m, k = 0; q <= m; q++) {
      const u = Math.min(len - 0.001, Math.max(0, len / 2 + q * PIECE)); while (k < n - 2 && at[k + 1] < u) k++; const f = (u - at[k]) / Math.max(1e-6, at[k + 1] - at[k]), g = (i) => [P[i * 2], P[i * 2 + 1]], p = g(k), o = g(k + 1), x = p[0] + (o[0] - p[0]) * f, y = p[1] + (o[1] - p[1]) * f;
      const b = g(Math.max(0, k - 1)), e = g(Math.min(n - 1, k + 2)); let a = Math.atan2(e[1] - b[1], e[0] - b[0]); if (-Math.sin(a) * v.nx + Math.cos(a) * v.ny < 0) a += Math.PI; // (its front to the enemy)
      if ((q + m) % OPENING === OPENING >> 1) continue; list.push({ x, y, a, dir: ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16, kind: main, far: Math.abs(q), v: (h2(seed, q, 68) * 5) | 0, flag: (q + m) % OPENING === 0 && h2(seed, q, 9) < 0.6, store: h2(seed, q, 69) < 0.1 ? 1 + ((h2(seed, q, 70) * 4) | 0) : 0, hurt: 0, burnt: burntShare(Math.floor(y) * N + Math.floor(x)), snow: world.tiles[Math.floor(y)][Math.floor(x)] === T.SNOW, al: 0 });
    }
    return { list, m, t: -1, year: -1 };
  }
  function lineOf(v, now) { // the pieces that stand now; each comes and goes softly
    let w = works.get(v); if (!w) works.set(v, w = layLine(v)); const dt = w.t < 0 || now - w.t > 1500 ? 9 : (now - w.t) / 1000, N = world.size; w.t = now;
    if (w.year !== state.year) {
      w.year = state.year; const reach = 1 + (state.year - v.born) * 0.7, left = v.end ? w.m * (1 - (state.year - v.end) / 10) : 1e9, near = state.fights.filter(f => Math.hypot(f.x - v.x, f.y - v.y) < 9), at = townMask(state).at;
      for (const p of w.list) {
        const i = Math.floor(p.y) * N + Math.floor(p.x); p.up = p.far <= reach && p.far <= left && !state.roadTiles.has(i) && !at.has(i) && !world.river[i] && !isWater(world, Math.floor(p.x), Math.floor(p.y));
        for (const f of near) { const d = Math.hypot(f.x - p.x, f.y - p.y); if (d < 4) p.hurt = Math.max(p.hurt, clamp((state.year - f.start) / f.dur) * (1.25 - d / 5)); } p.now = Math.max(p.hurt, burntShare(i) - p.burnt); // (only a fire that came after it was built harms it)
      }
    }
    for (const p of w.list) p.al = clamp(p.al + (p.up ? dt * 0.6 : -dt * 2.5)); // (built piece by piece, and pulled down faster)
    return w.list.filter(p => p.al > 0);
  }
  function fieldwork(v, bits, now) {
    for (const p of lineOf(v, now)) {
      const raw = p.al < 0.4 ? 3 : p.al < 0.8 ? 4 : 0; if (raw && p.up && p.far % 3 === 0) bits.push([soldier('axe', colOf(v.nation), Math.floor(now / 260 + p.far) & 1), p.x - v.nx * 0.2, p.y - v.ny * 0.2, 1]); // the men who build it
      bits.push([work(p.kind, p.dir, p.v, raw || (p.now > 0.75 ? 2 : p.now > 0.3 ? 1 : 0), p.snow, p.flag && !raw && p.far < state.year - v.born - 4 ? colOf(v.nation) : 0), p.x, p.y, clamp(p.al * 6)]);
      if (p.store && state.year - v.born > 8) bits.push([work('junk', p.dir, p.store, 0, p.snow, 0), p.x - v.nx * 0.34, p.y - v.ny * 0.34, p.al]); // stores kept behind it
    }
  }
  // Pontoon bridges of the armies: planks laid over a row of boats that lie along the stream. They grow from the bank the army came from.
  function pontoon(arms, done) {
    const key = 'pont' + arms.map(a => a[0] + '_' + a[1] + '_' + Math.round(a[2] * A)).join('|') + '#' + done, R = 74;
    return pic(key, R * 2, R * 2, R, R, (set) => {
      const deck = [], boats = [[0, 0, arms[0][0] ? 1 : 0]];
      arms.forEach(([dx, dy, u], q) => { const len = Math.round(u * A) + (u < 1 ? 5 : 0), a = q ? 0 : Math.round(len * (1 - Math.min(1, done / 4))), b = q ? Math.round(len * Math.max(0, done / 4 - 1)) : len; for (let k = 13; k < len - 6; k += 13) if (k >= a - 4 && k <= b + 4) boats.push([dx * k, dy * k, dx ? 1 : 0]); if (b > a) deck.push([dx, dy, a, b]); });
      if (done < 4) boats.shift(); boats.sort((p, q) => p[1] - q[1]);
      for (const [x, y, up] of boats) for (let v = -13; v <= 13; v++) { const half = 4 * Math.sqrt(Math.max(0, 1 - (v / 13.5) ** 2)); for (let u = -Math.round(half); u <= Math.round(half); u++) { const edge = Math.abs(u) >= Math.round(half) - 0.5 || Math.abs(v) > 11, c = edge ? 0x5b3f26 : (v & 7) === 0 ? 0x8a6a45 : 0x3d2b1c; if (up) set(R + x + u, R + y + v, c); else set(R + x + v, R + y + u, c); } }
      for (const [dx, dy, a, b] of deck) for (let k = a; k <= b; k++) for (let v = -7; v <= 7; v++) { const n = Math.floor(k / 3), r = h2(n, dx + dy * 3, 14); if (Math.abs(v) === 7 && r < 0.4) continue; const c = Math.abs(v) === 5 ? 0x6b4e30 : k % 3 === 0 ? 0x86683f : [0xb8945e, 0xab8652, 0xc09c68, 0xa27d4b][(r * 4) | 0]; set(R + dx * k + (dy ? v : 0), R + dy * k + (dx ? v : 0), c); }
    });
  }
  function pontoons(now) {
    for (const [i, p] of state.pontoons || []) {
      const x = i % world.size + 0.5, y = ((i / world.size) | 0) + 0.5; if (!seen(x, y, 1.5) || underDeck(i, p)) continue; const done = Math.min(8, Math.floor((state.year - p.start + 1) / Math.max(1, p.ready - p.start) * 8)), arms = armsOf(i, p);
      put(pontoon(arms, done), x, y); if (state.year >= p.ready) continue; const col = colOf(p.nation), q = done < 4 ? 0 : 1, [dx, dy, u] = arms[Math.min(q, arms.length - 1)], e = q ? u * (done / 4 - 1) : u * (1 - done / 4); heard('build', x, y); // the men who lay the planks
      for (let k = 0; k < 3; k++) stand(soldier('axe', col, Math.floor(now / 230 + k) & 1), x + dx * e + (dy ? (k - 1) * 0.1 : (q ? -1 : 1) * dx * k * 0.1), y + dy * e + (dx ? (k - 1) * 0.07 : (q ? -1 : 1) * dy * k * 0.1), 1, dx < 0);
    }
  }
  function camps(now) {
    const all = []; for (const v of (state.camps || new Map()).values()) if (v.kind === 'line' && state.nations[v.nation] === v.ref) all.push(v);
    const line2 = []; for (const v of all) if (seen(v.x, v.y, 6)) fieldwork(v, line2, now);
    line2.sort((p, q) => p[2] - q[2]); for (const [p, x, y, al] of line2) if (TownGround.wetness(x * A, y * A) < 0.5 && !TownGround.river(x * A, y * A, 0)) { ctx.globalAlpha = al; stand(p, x, y); } ctx.globalAlpha = 1;
    for (const e of encamped(now)) {
      const v = e.v; if (!seen(v.x + 0.5, v.y + 0.5, 2)) continue; const col = e.col, X = v.x + 0.5, Y = v.y + 0.5, sd = v.x * 131 + v.y;
      const bits = [], raise = (k, n, make, x, y) => { const u = raised(e, now, k); if (u > 0) { bits.push([make(Math.min(n, Math.floor(u * (n + 0.999)))), x, y]); if (u < 1 && k % 2 === 0) bits.push([soldier('axe', col, Math.floor(now / 240 + k) & 1), x + 0.24, y + 0.1]); } }; raise(0, 3, (st) => tent(col, 2, st), X, Y - 0.35); for (let k = 0; k < (v.big ? 9 : 5); k++) { const a = k / (v.big ? 9 : 5) * TAU + 0.4; raise(1 + k, 3, (st) => tent(col, k & 1, st), X + Math.cos(a) * 0.95, Y + Math.sin(a) * 0.7); } if (v.big) raise(5, 4, hut, X + 0.1, Y - 0.95); if (v.beach) for (let k = 0; k < 5; k++) raise(3 + k, 3, stakes, X - 1.2 + k * 0.6, Y + 1.05);
      const men = e.end === undefined ? clamp((now - e.t0) / 3000) : 0; for (let k = 0; k < 12 * men; k++) { const m = roam(sd + k * 7, now, 1.3, 0.7); bits.push([soldier(['gun', 'pike', 'sword', 'bow'][k & 3], col, m.go ? Math.floor(now / 190) & 1 : 0), X + m.x, Y + 0.1 + m.y * 0.7]); } for (let k = 0; k < 3 * men; k++) bits.push([beast('horse', 0), X + 0.6 + k * 0.12, Y + 0.45 + k * 0.1]); const lit = men >= 1;
      bits.sort((p, q) => p[2] - q[2]); for (const [p, x, y] of bits) if (TownGround.wetness(x * A, y * A) < 0.5 && !TownGround.river(x * A, y * A, 2) && (p.w < 34 || !builtTiles().has((y | 0) * world.size + (x | 0)))) stand(p, x, y); if (lit && TownGround.wetness(X * A, (Y + 0.2) * A) < 0.5 && !TownGround.river(X * A, (Y + 0.2) * A, 2)) { campfire(X, Y + 0.2, now, sd); smoke(X, Y + 0.2, 14, (now / 2600) % 1); }
    }
  }
  // ---- sea ----
  const waves = (v, f) => pic('wave' + v + '_' + f, A, A, 0, 0, (set) => { for (let k = 0; k < 4; k++) { const ph = (f / 8 + h2(v, k, 1)) % 1, x0 = 6 + h2(v, k, 2) * 40, y0 = 6 + (k + h2(v, k, 3)) * 14 + ph * 5, l = Math.sin(ph * Math.PI) * (7 + h2(v, k, 4) * 9); for (let x = -l; x <= l; x++) { const y = y0 - Math.sqrt(Math.max(0, 1 - (x / l) ** 2)) * 2.4; set(x0 + x, y, 0xb9dcea, 170); if (Math.abs(x) < l * 0.6) set(x0 + x, y + 1, 0x7fb4d0, 130); set(x0 + x, y + 3, 0x143e66, 70); } } const g = h2(v, f, 9); if (g < 0.5) { set(g * 120, h2(v, f, 8) * 60, 0xffffff, 230); set(g * 120 + 1, h2(v, f, 8) * 60, 0xffffff, 150); } }, false);
  // The waves lie in one still picture: a quarter of the tiles goes on to its next moment at a time, and only those are painted (before, every tile of the sea was drawn in every frame)
  function swell(now, since) { // since: the step up to which the picture is right (-1: paint all). Goes by `cam`, as drawStill moves it aside
    const N = world.size, t = world.tiles, s = cam.scale, ox = canvas.width / 2 - cam.x * s, oy = canvas.height / 2 - cam.y * s, w = canvas.width / 2 / s, h = canvas.height / 2 / s, vx0 = Math.floor(cam.x - w), vx1 = Math.ceil(cam.x + w), vy0 = Math.floor(cam.y - h), vy1 = Math.ceil(cam.y + h), st = Math.floor(now / 82.5), d = Math.ceil(s); ctx.imageSmoothingEnabled = s < 50; ctx.imageSmoothingQuality = 'medium';
    for (let y = Math.max(1, vy0); y < Math.min(N - 1, vy1); y++) for (let x = Math.max(1, vx0); x < Math.min(N - 1, vx1); x++) {
      if (t[y][x] > T.SHALLOW || t[y][x + 1] > T.SHALLOW || t[y][x - 1] > T.SHALLOW || t[y + 1][x] > T.SHALLOW || t[y - 1][x] > T.SHALLOW) continue; const h = h2(x, y, 41), g = Math.floor(h * 320), f = (st + g) >> 2; if (since >= 0 && (since + g) >> 2 === f) continue;
      const X = Math.round(ox + x * s), Y = Math.round(oy + y * s); if (since >= 0) ctx.clearRect(X, Y, d, d); ctx.drawImage(waves(Math.floor(h * 6), f % 8).cv, X, Y, d, d);
    }
  }
  function sea(now) {
    const N = world.size, t = world.tiles, st = Math.floor(now / 82.5); drawStill('waves', st + '|' + (world.eco ? world.eco.types : 0), () => swell(now, -1), 0, { now: () => st, due: () => true, paint: (since) => swell(now, since) }); ctx.imageSmoothingEnabled = S < 50; ctx.imageSmoothingQuality = 'medium';
    for (let y = Math.floor(Y0 / 9); y <= Y1 / 9; y++) for (let x = Math.floor(X0 / 9); x <= X1 / 9; x++) { // dolphins
      const r = h2(x, y, 43), wx = (x + 0.2 + h2(x, y, 44) * 0.6) * 9, wy = (y + 0.2 + h2(x, y, 45) * 0.6) * 9; if (r > 0.45 || wx < 2 || wy < 2 || wx > N - 3 || wy > N - 3 || t[wy | 0][wx | 0] !== T.DEEP) continue;
      for (let k = 0; k < 3; k++) { const c = now / 6000 + r * 9 + k * 0.05, u = (c % 1) * 5, hop = Math.floor(c), X = wx + (u - 0.5) * 0.7 + (h2(hop, x, k) - 0.5) * 1.5, Y = wy + k * 0.3 + (h2(hop, y, 3) - 0.5); if (u < 1 && isWater(world, X | 0, Y | 0)) put(pic('dolph' + (u < 0.35 ? 0 : u < 0.65 ? 1 : 2), 20, 14, 10, 10, (set) => { const s = u < 0.35 ? -0.5 : u < 0.65 ? 0 : 0.5; for (let q = -7; q <= 7; q++) { const w = 2.2 * Math.sqrt(1 - (q / 8) ** 2), c0 = 8 + q * s + q * q * 0.05; for (let j = -w; j <= w; j++) set(10 + q, c0 + j, j < 0.6 ? 0x5a7488 : 0xd8e4ea); } set(9, 5, 0x5a7488); set(9, 4, 0x5a7488); }), X, Y, Math.sin(u * Math.PI) * 12); }
    }
  }
  const gull = (f) => pic('gull' + f, 15, 9, 7, 4, (set) => { const w = [-3, -1, 1, 2][f]; for (let k = 1; k < 7; k++) { const y = 4 + (k < 4 ? k / 3 : 1 + (k - 3) * 0.2) * w * 0.8; set(7 - k, y, k > 5 ? 0x4a4e54 : 0xf6f6f2); set(7 + k, y, k > 5 ? 0x4a4e54 : 0xf6f6f2); if (k < 4) { set(7 - k, y + 1, 0xccd2d8); set(7 + k, y + 1, 0xccd2d8); } } rect(set, 6, 3, 3, 3, 0xffffff); set(7, 6, 0xe8a030); }, false);
  const arids = new Map(); let aridOf = '';
  function arid(x, y) { // is the land hereabouts mostly desert?
    const now = world.seed + '|' + (world.eco ? world.eco.types : 0); if (aridOf !== now) { aridOf = now; arids.clear(); } const N = world.size, X = x >> 2, Y = y >> 2, key = Y * 256 + X; let v = arids.get(key); if (v !== undefined) return v; let dry = 0, land = 0;
    for (let j = -10; j <= 13; j += 2) for (let i = -10; i <= 13; i += 2) { const a = X * 4 + i, b = Y * 4 + j; if (a < 0 || b < 0 || a >= N || b >= N) continue; const t = world.tiles[b][a]; if (t <= T.BEACH) continue; land++; if (t === T.DESERT) dry++; } arids.set(key, v = dry > 2 && dry > land * 0.3); return v;
  }
  function birds(now) {
    const N = world.size, C = 5; for (let y = Math.max(0, Math.floor(Y0 / C) - 1); y <= Y1 / C + 1 && (y + 0.5) * C < N; y++) for (let x = Math.max(0, Math.floor(X0 / C) - 1); x <= X1 / C + 1 && (x + 0.5) * C < N; x++) {
      const mx = clamp((x + 0.5) * C, 0, N - 1) | 0, my = clamp((y + 0.5) * C, 0, N - 1) | 0, t = world.tiles[my][mx]; let n = 0, crow = false; if (t <= T.BEACH) n = t === T.DEEP ? 1 : 3; else if (t === T.FOREST) { n = h2(x, y, 47) < 0.35 ? 5 : 0; crow = true; } for (const p of plans) if (p.harbor && p.harbor.box[0] / A < (x + 1) * C && p.harbor.box[2] / A > x * C && p.harbor.box[1] / A < (y + 1) * C && p.harbor.box[3] / A > y * C) { n = 7; crow = false; break; } if (n && !crow && arid(mx, my)) continue; // no gulls where the desert comes down to the sea
      for (let k = 0; k < n; k++) { const r = h2(x * 7 + k, y, 48), R = 1 + r * 2.2, a = now / (3600 + r * 3000) * (k & 1 ? 1 : -1) + r * 40, dr = now / 26000 + r * 9, X = mx + Math.cos(a) * R + Math.sin(dr) * 2, Y = my + Math.sin(a) * R * 0.6 + Math.cos(dr) * 1.5, edge = Math.min(X - 0.3, N - 0.3 - X, Y - 0.95, N - 0.3 - Y); if (edge <= 0) continue; heard(crow ? 'crow' : 'gull', X, Y); ctx.globalAlpha = Math.min(1, edge / 1.6); const f = r + now / 900 & 1 ? 2 : [0, 1, 2, 3, 2, 1][Math.floor(now / 90 + r * 60) % 6]; put(crow ? pic('crow' + f, 11, 7, 5, 3, (set) => { for (let q = 0; q < 5; q++) { const yy = 3 + [-2, -1, 1, 1][f] * q / 3; set(5 - q, yy, 0x24262c); set(5 + q, yy, 0x24262c); } }, false) : gull(f), X, Y, 40); }
    } ctx.globalAlpha = 1;
  }
  // ---- ships: solid models baked in 32 headings, whole or shot to pieces (hurt 1-3), or tilted (sinking) ----
  const SHIP = { flag: { L: 98.6, B: 27.2, z: 11, m: [[-0.3, 42.5, 22.1], [0.02, 59.5, 32.3], [0.3, 47.6, 25.5]], g: 2, castle: 1 }, galleon: { L: 81.6, B: 22.9, z: 9.3, m: [[-0.28, 35.7, 18.7], [0.03, 49.3, 27.2], [0.3, 39.1, 21.2]], g: 1, castle: 1 }, caravel: { L: 68, B: 20.4, z: 7.6, m: [[-0.24, 34, 18.7], [0.12, 44.2, 25.5]], castle: 0.7 }, cog: { L: 52.7, B: 21.2, z: 8.5, m: [[0, 40.8, 25.5]], castle: 0.8 }, longship: { L: 71.4, B: 13.6, z: 4.2, m: [[0, 34, 25.5]], oars: 1 }, sloop: { L: 42.5, B: 12.8, z: 5.1, m: [[0.05, 37.4, 0]], fore: 1 }, barge: { L: 35.7, B: 12.8, z: 4.2, m: [[0.12, 22.1, 12.8]] }, boat: { L: 24, B: 9, z: 3.4, m: [[0.05, 20, 11]] } };
  const HEADS = 32;
  let hullsNew = 0; // new hull pictures in this frame (2-4 ms each): past the second one the nearest heading that is there does for a moment
  function ship(type, col, k, war, furl, hurt = 0) {
    if (hullsNew > 1 || drawLoad) { const key = (q) => 'ship' + type + col + '_' + ((q + HEADS) % HEADS) + (war ? 'w' : 't') + (furl ? 'f' : '') + hurt; if (!pics.has(key(k)) && ++hullsNew > (drawLoad > 1 ? 1 : 2)) for (const d of [1, -1, 2, -2, 3, -3]) { const p = pics.get(key(k + d)); if (p) { p.t = frameNo; return p; } } } else if (!pics.has('ship' + type + col + '_' + k + (war ? 'w' : 't') + (furl ? 'f' : '') + hurt)) hullsNew++;
    const m = SHIP[type] || SHIP.sloop, w = Math.ceil(m.L + 44), h = Math.ceil(m.L * 0.72 + 96);
    return solid('ship' + type + col + '_' + k + (war ? 'w' : 't') + (furl ? 'f' : '') + hurt, w, h, w >> 1, Math.round(h - m.L * 0.36 - 14), (x, y) => hull(frame(x, y, k * TAU / HEADS), type, col, war, furl, hurt));
  }
  // a ship on the slipway, `stage` 0-7: keel, ribs, planking, the bare hull, masts (broken up the same way backwards)
  const onSlip = (type, col, k, war, stage) => { const m = SHIP[type] || SHIP.sloop, w = Math.ceil(m.L + 44), h = Math.ceil(m.L * 0.72 + 96); return solid('slip' + type + col + '_' + k + (war ? 'w' : 't') + stage, w, h, w >> 1, Math.round(h - m.L * 0.36 - 14), (x, y) => { const f = frame(x, y, k * TAU / HEADS); if (stage > 4) hull(f, type, col, war, true, 0, stage > 5); else ribs(f, m, stage); }); };
  function ribs(f, m, stage) {
    const n = 12, L2 = m.L / 2, wood = 0xb08a58, at = (t) => m.B / 2 * (t > 0 ? 1 - Math.pow(t, 2.6) : 1 - 0.42 * Math.pow(-t, 2.4)), up = [0.12, 0.9, 1, 1, 1][stage], skin = [0, 0, 0.35, 0.68, 0.95][stage];
    for (const s of [-1, 1]) for (const u of [-0.8, -0.25, 0.3, 0.8]) { line(pt(f, u * L2, s * (m.B / 2 + 4), 0), pt(f, u * L2, s * (m.B / 2 + 4), m.z + 7), 0x7a5a38); if (u < 0.8) line(pt(f, u * L2, s * (m.B / 2 + 4), m.z + 4), pt(f, (u + 0.55) * L2, s * (m.B / 2 + 4), m.z + 4), 0x9a7a4e); } // scaffolding
    line(pt(f, -L2 * 0.95, 0, 2), pt(f, L2 * 0.9, 0, 2), 0x6b4b2c, 2); line(pt(f, L2 * 0.9, 0, 2), pt(f, L2, 0, m.z * (stage ? 1.7 : 0.8)), 0x6b4b2c, 2); line(pt(f, -L2 * 0.95, 0, 2), pt(f, -L2, 0, m.z * (stage ? 1.5 : 0.7)), 0x6b4b2c, 2);
    for (let i = 1; i < n * 1.5; i++) { const t = i / (n * 1.5) * 2 - 1, w = at(t); if (stage === 0 && i % 4) continue; for (const s of [-1, 1]) { line(pt(f, t * L2, 0, 2), pt(f, t * L2 * 0.98, s * w * 0.75, 2.5 + m.z * 0.15), wood); line(pt(f, t * L2 * 0.98, s * w * 0.75, 2.5 + m.z * 0.15), pt(f, t * L2, s * w, 2 + m.z * up), i & 1 ? wood : 0x9a7646); } }
    if (skin) for (let i = 0; i < n; i++) { const a = i / n * 2 - 1, b = (i + 1) / n * 2 - 1, wa = at(a), wb = at(b), z = 2 + m.z * skin; for (const s of [-1, 1]) poly([pt(f, a * L2, s * wa * 0.75, 2, 0, 0), pt(f, b * L2, s * wb * 0.75, 2, 6, 0), pt(f, b * L2, s * wb * 0.98, z, 6, z), pt(f, a * L2, s * wa * 0.98, z, 0, z)], (u, v) => (Math.floor(v) % 3 === 0 ? 0x8a6236 : 0xb98f58)); }
  }
  function hull(f, type, col, war, furl, hurt, rig = true) {
    const m = SHIP[type] || SHIP.sloop; {
      const n = 12, wood = mul(type === 'longship' ? 0x8a5a34 : war ? 0x7a4f2e : 0x96693c, 1 - hurt * 0.13), st = [];
      for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, wd = m.B / 2 * (t > 0 ? 1 - Math.pow(t, m.oars ? 2 : 2.6) : m.oars ? 1 - t * t : 1 - 0.42 * Math.pow(-t, 2.4)); st.push([t * m.L / 2, Math.max(0.5, wd), m.z + (t > 0 ? Math.pow(t, 3) * m.z * (m.oars ? 2.4 : 0.8) : Math.pow(-t, 2.4) * m.z * (m.oars ? 2 : 0.7))]); }
      const hole = (u, v, i) => hurt && h2(Math.floor((u + i * m.L / n) / 4), Math.floor(v / 4), 61) < hurt * 0.07; // shot holes and charred planks
      if (f.tilt) for (let i = 0; i < n; i++) { const [a, wa] = st[i], [b, wb] = st[i + 1]; for (const s of [-1, 1]) poly([pt(f, a * 0.95, s * wa * 0.72, 0, 0, 0), pt(f, b * 0.95, s * wb * 0.72, 0, 9, 0), pt(f, b * 0.9, 0, -m.z * 0.8, 9, 9), pt(f, a * 0.9, 0, -m.z * 0.8, 0, 9)], (u, v) => (Math.floor(v) % 3 ? 0x4a3a30 : 0x3a2e28)); } // the bottom comes out of the water
      const side = (u, v, i, z) => { if (hole(u, v, i)) return h2(u, v, 3) < 0.25 ? 0x5a2a18 : 0x17120f; if (v > z - 1.2) return war ? mix(col, 0xe8c04a, 0.35) : mul(wood, 1.25); if (v > z - 3 && v < z - 1.6) return war ? col : 0xe8dcc0; if (m.g && i > 1 && i < 11 && Math.abs(u - m.L / 24) < 1.8) { if (v > z - 7.4 && v < z - 4.4) return 0x1c1613; if (m.g > 1 && v > z - 11 && v < z - 8.6) return 0x1c1613; } return Math.floor(v) % 3 === 0 ? mul(wood, 0.78) : Math.floor(v) < 2 ? 0x4a3a30 : wood; };
      for (let i = 0; i < n; i++) { const [a, wa, za] = st[i], [b, wb, zb] = st[i + 1]; for (const s of [-1, 1]) poly([pt(f, a * 0.95, s * wa * 0.72, 0, 0, 0), pt(f, b * 0.95, s * wb * 0.72, 0, m.L / n, 0), pt(f, b, s * wb, zb, m.L / n, zb), pt(f, a, s * wa, za, 0, za)], (u, v) => side(u, v, i, (za + zb) / 2)); poly([pt(f, a, -wa, za - 3, 0, 0), pt(f, a, wa, za - 3, 0, wa * 2), pt(f, b, wb, zb - 3, m.L / n, wb * 2), pt(f, b, -wb, zb - 3, m.L / n, 0)], (u, v) => (hole(u, v, i + 40) ? 0x1c1613 : hurt > 1 ? (Math.floor(v) % 2 ? 0x7a6040 : 0x5e4a34) : Math.floor(v) % 2 ? 0xc09a64 : 0xa9855a)); }
      poly([pt(f, st[0][0], -st[0][1], st[0][2], 0, 0), pt(f, st[0][0], st[0][1], st[0][2], st[0][1] * 2, 0), pt(f, st[0][0] * 0.95, st[0][1] * 0.72, 0, 0, 9), pt(f, st[0][0] * 0.95, -st[0][1] * 0.72, 0, 0, 9)], mul(wood, 0.9));
      if (m.castle) { const c = m.castle, L2 = m.L / 2, zz = m.z * 1.1, wl = MAT.wall({ k: 'plank', base: wood, trim: 0xe8c04a, glass: 0xffd878, w: m.B * 0.8, gap: 5, fh: 9 }); box(f, -L2 * 0.99, -m.B * 0.31, -L2 * 0.58, m.B * 0.31, zz, zz + 11 * c, wl, MAT.planks(0xb98f58)); if (c >= 1) box(f, -L2 * 0.99, -m.B * 0.28, -L2 * 0.76, m.B * 0.28, zz + 11, zz + 17, wl, MAT.planks(0xb98f58)); box(f, L2 * 0.5, -m.B * 0.2, L2 * 0.78, m.B * 0.2, m.z, m.z + 7 * c, wl, MAT.planks(0xb98f58)); for (const s of [-1, 1]) dot(...pt(f, -L2 * 0.98, s * m.B * 0.26, zz + 19 * c).slice(0, 3), 0xffd860, 3); }
      if (m.oars) { for (let q = -8; q <= 8; q++) for (const s of [-1, 1]) { const X = q * m.L / 22, wd = m.B / 2 * (1 - (2 * X / m.L) ** 2); if (!furl) line(pt(f, X, s * wd, 4), pt(f, X - 3, s * (wd + 11), 0), 0xc9a870); dot(...pt(f, X, s * (wd + 0.6), 5).slice(0, 3), q & 1 ? col : 0xe8dcc0, 3); } const e = st[n]; line(pt(f, e[0], 0, e[2]), pt(f, e[0] + 3, 0, e[2] + 9), 0x6b4a2a, 2); dot(...pt(f, e[0] + 5, 0, e[2] + 9).slice(0, 3), 0xe8c04a, 3); }
      else if (type !== 'boat' && type !== 'barge') line(pt(f, m.L * 0.46, 0, m.z * 1.7), pt(f, m.L * 0.62, 0, m.z * 1.7 + 9), 0x6b4a2a, 2); // bowsprit
      const cs = f.c, sn = f.s, brace = Math.abs(sn) > 0.75 ? 0 : (cs * sn >= 0 ? -1 : 1) * (furl ? 0.3 : 0.62), ca = Math.cos(brace), sa = Math.sin(brace), sc = war ? 0xf2ead6 : 0xe9dcc0;
      const lost = (q) => hurt >= 3 ? q !== (m.m.length >> 1) || m.m.length === 1 : hurt === 2 && m.m.length > 1 && q === m.m.length - 1; // masts that went overboard
      const torn = (u, v, q) => { if (!hurt) return 0; const r = h2(Math.floor(u / 3), Math.floor(v / 3), q + 71); return r < hurt * 0.13 ? 2 : r < hurt * 0.2 ? 1 : 0; }; // 2 = a hole in the sail, 1 = its scorched rim
      if (rig) m.m.forEach(([t, hm, sw], q) => {
        const mx = t * m.L, base = m.z - 2;
        if (lost(q)) { const z = base + hm * 0.3, e = pt(f, mx - 6, m.B * 0.9, 1), b = pt(f, mx, 0, base), s0 = pt(f, mx, 0, z); line(b, s0, 0x5a4028, 2); dot(s0[0], s0[1], s0[2] + 1, 0xc9a870, 2); line(s0, e, 0x5a4028, 2); const c = pt(f, mx + 9, m.B * 0.75, 1), d = pt(f, mx - 16, m.B * 0.8, 1); poly([s0, c, e, d].map((g, i) => [g[0], g[1], g[2], i * 5, i * 3]), (u, v) => (h2(u, v, 5) < 0.35 ? -1 : 0xb8ab90)); return; } line(pt(f, mx, 0, base), pt(f, mx, 0, base + hm), 0x6b4a2a, type === 'boat' ? 1 : 2); for (const s of [-1, 1]) { line(pt(f, mx, 0, base + hm * 0.92), pt(f, mx - 5, s * m.B * 0.44, m.z), 0x4a3c30); }
        const P = (u, z, b) => pt(f, mx + 1 + b * ca - u * sa * -1, u * ca + b * sa, z);
        if (m.fore) { const a = pt(f, mx - 1, 0, base + hm * 0.95), b = pt(f, mx - 1, 0, base + 5), c = pt(f, mx - 21, sn >= 0 ? 4 : -4, base + 6), d = pt(f, mx - 14, sn >= 0 ? 3 : -3, base + hm * 0.75); if (!furl) { poly([a, b, c, d].map((p, i) => [p[0], p[1], p[2], i * 4, i * 4]), sc); poly([pt(f, mx + 1, 0, base + hm * 0.85, 0, 0), pt(f, m.L * 0.55, 0, m.z + 6, 0, 0), pt(f, mx + 3, sn >= 0 ? 4 : -4, base + 6, 0, 0)], mix(sc, col, 0.5)); } else line(b, c, sc, 3); }
        else for (let lv = 0; lv < (hm > 45 ? 2 : 1); lv++) { const z1 = base + hm * (hm > 45 ? [0.6, 0.93][lv] : 0.9), z0 = base + hm * (hm > 45 ? [0.16, 0.64][lv] : 0.28), hw = sw / 2 * (lv ? 0.72 : 1); line(P(-hw - 1, z1, 0), P(hw + 1, z1, 0), 0x5a4028, 2); if (furl) { line(P(-hw * 0.85, z1 - 2, 0), P(hw * 0.85, z1 - 2, 0), mul(sc, 0.92), 2); continue; }
          const SG = 6; for (let i = 0; i < SG; i++) { const u0 = -hw + i * 2 * hw / SG, u1 = u0 + 2 * hw / SG, bl = (u) => (1 - (u / hw) ** 2) * hw * 0.32, a = P(u0, z1, bl(u0)), b = P(u1, z1, bl(u1)), c = P(u1, z0, bl(u1)), d = P(u0, z0, bl(u0)), hh = z1 - z0; a[3] = u0; a[4] = 0; b[3] = u1; b[4] = 0; c[3] = u1; c[4] = hh; d[3] = u0; d[4] = hh;
            poly([a, b, c, d], (u, v) => { const tr = torn(u + 60, v, q); if (tr === 2) return -1; if (tr) return 0x6a4a34; const e = Math.abs(v - hh / 2), au = Math.abs(u); if (war) { if (q === (m.m.length >> 1) && lv === 0) return (au < 2 && e < hh * 0.36) || (e < 2 && au < hh * 0.36) || Math.abs(Math.hypot(u, v - hh / 2) - hh * 0.4) < 1 ? col : sc; return v < 3 || v > hh - 2.5 ? col : Math.floor(u) % 6 === 0 ? mul(sc, 0.9) : sc; } return Math.floor((u + 60) / 5) & 1 ? mix(col, sc, 0.25) : sc; }); } }
        const p = pt(f, mx, 0, base + hm), zt = p[2]; for (let j = 0; j < 4; j++) for (let u = 1; u < 9 - (j & 1); u++) dot(p[0] - u, p[1], zt + 1 - j + (u > 4 ? 1 : 0), col);
      });
      for (let q = 0; q < (m.L > 60 ? 9 : 3); q++) dot(...pt(f, (h2(q, 1) - 0.4) * m.L * 0.6, (h2(q, 2) - 0.5) * m.B * 0.5, m.z).slice(0, 3), [0xd8b08a, 0x4a5a8a, 0xa8442f, 0xe8dcc0][q & 3], 2);
    }
  }
  // ---- fighting, burning and sinking ships. Everything follows from the clock and fixed hashes, nothing is stored in the state ----
  const sized = (list, name, cols) => list.map((r, k) => () => pic(name + k, r * 2 + 4, r * 2 + 4, r + 2, r + 2, (set) => { for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const d = Math.hypot(x, y) / r + (h2(x >> 1, y >> 1, k) - 0.5) * 0.22 + Math.sin(Math.atan2(y, x) * 5 + k) * 0.07; if (d < 1) set(x + r + 2, y + r + 2, cols[Math.max(0, Math.min(cols.length - 1, Math.floor((x * 0.5 + y) / r * 1.5 + 1.6 + (h2(x >> 1, y >> 1, k + 9) - 0.5) * 0.7)))], d > 0.86 ? 150 : 255); } }, false));
  const powder = sized([4, 6, 9, 12, 15], 'pow', [0xf6f3ea, 0xe4e0d6, 0xc6c1b8, 0xa49f98]), soot = sized([4, 7, 10, 13, 17, 21], 'soot', [0x6e6862, 0x4d4844, 0x37332f, 0x262321]), steam = sized([4, 6, 9, 12], 'steam', [0xffffff, 0xf0f5f6, 0xd6e2e6, 0xb9cdd4]);
  const fan = (list, u) => list[Math.max(0, Math.min(list.length - 1, Math.floor(u * list.length)))]();
  // a tongue of fire: three sizes, 8 frames that run in a loop
  const tongue = (sz, f) => pic('tongue' + sz + '_' + f, [13, 21, 31][sz], [18, 32, 50][sz], [6, 10, 15][sz], [16, 30, 47][sz], (set) => {
    const w = [4.5, 7.5, 11][sz], h = [15, 28, 45][sz], cx = [6, 10, 15][sz], cy = [16, 30, 47][sz], ph = f / 8 * TAU;
    for (let y = 0; y < h; y++) { const t = y / h, sway = Math.sin(t * 6 - ph) * w * 0.45 * t, half = w * Math.pow(1 - t, 0.75) * (0.82 + 0.3 * Math.sin(t * 13 - ph * 2)) * (t < 0.08 ? 0.75 : 1); for (let x = Math.floor(-half); x <= half; x++) { const d = Math.abs(x) / Math.max(1, half) * 0.75 + t * 0.7; if (t > 0.55 && h2(x + 20, y - f * 3, 7) < (t - 0.55) * 1.3) continue; set(cx + x + sway, cy - y, d < 0.28 ? 0xfffbe0 : d < 0.5 ? 0xffe27a : d < 0.78 ? 0xffae34 : d < 1.05 ? 0xf0701e : 0xb8361a); } }
  }, false);
  const halo = () => pic('halo', 128, 128, 64, 64, (set) => { for (let y = -63; y < 64; y++) for (let x = -63; x < 64; x++) { const d = Math.hypot(x, y) / 63; if (d < 1) set(64 + x, 64 + y, 0xff8a2a, Math.round(150 * (1 - d) * (1 - d))); } }, false);
  function glow(x, y, r, al, now, id) { // firelight on the water: a wide flickering ellipse (while the hulls wait in a batch it goes straight to the screen, so it lies under all of them)
    if (al <= 0.01) return; const p = halo(), f = 0.85 + 0.15 * Math.sin(now / 70 + id) * Math.sin(now / 113 + id * 3), w = r * 4 * Q * f, h = w * 0.55; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, al * 2) * f; ctx.drawImage(p.cv, CX + x * S - w / 2, CY + y * S - h / 2, w, h); ctx.restore();
  }
  const splash = (f, big) => pic('spl' + f + (big ? 'b' : ''), big ? 33 : 19, big ? 60 : 36, big ? 16 : 9, big ? 56 : 33, (set) => { // a column of water: up and falling back, 8 frames
    const k = big ? 1.7 : 1, t = (f + 0.6) / 8, up = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 30 * k, cx = big ? 16 : 9, cy = big ? 56 : 33; for (let q = 0; q < 420 * k; q++) { const a = h2(q, 1, 81), v = h2(q, 2, 81), z = up * v * (1 - Math.abs(a - 0.5) * 1.1), x = (a - 0.5) * (4 + t * 10 * (0.4 + v)) * k; set(cx + x, cy - z, v > 0.75 ? 0xffffff : q & 1 ? 0xe2f1f6 : 0xb4d6e4, Math.round(255 * (1 - t * 0.55))); }
    for (let q = 0; q < 26; q++) { const a = q / 26 * TAU, r = (2 + t * 6) * k; set(cx + Math.cos(a) * r, cy + 1 + Math.sin(a) * r * 0.4, 0xdff0f5, Math.round(220 * (1 - t))); }
  }, false);
  const shards = (f) => pic('shard' + f, 45, 45, 22, 26, (set) => { for (let q = 0; q < 22; q++) { const a = h2(q, 1, 83) * TAU, v = 6 + h2(q, 2, 83) * 15, t = (f + 1) / 7, x = 22 + Math.cos(a) * v * t, y = 26 + Math.sin(a) * v * t * 0.6 - Math.sin(Math.PI * t) * 11 * h2(q, 3, 83) + t * t * 5, c = q % 4 === 0 ? 0xffc04a : q & 1 ? 0x8d6a44 : 0x4a3424; ln(set, x, y, x + Math.cos(a + f) * 2, y + Math.sin(a + f) * 2, c); } }, false);
  const plank = (v) => pic('plank' + v, 15, 15, 7, 7, (set) => { const a = (v & 7) * Math.PI / 8, c = Math.cos(a), s = Math.sin(a), l = 3 + (v >> 3) * 1.6; for (let u = -l; u <= l; u += 0.5) { set(7 + c * u, 7 + s * u, 0x8d6a44); set(7 + c * u - s, 7 + s * u + c, 0x5e4630); } });
  const barrel = () => pic('fbarrel', 9, 8, 4, 5, (set) => { rect(set, 2, 2, 5, 4, 0x8a5a30); rect(set, 3, 2, 1, 4, 0x3a3a3e); rect(set, 6, 2, 1, 4, 0x3a3a3e); set(2, 2, 0xb0804a); });
  const froth = (f, r) => pic('froth' + f + '_' + r, r * 2 + 8, r + 12, r + 4, (r >> 1) + 5, (set) => { for (let q = 0; q < r * 9; q++) { const a = h2(q, f, 85) * TAU, d = Math.sqrt(h2(q, f, 86)), e = 0.55 + 0.45 * d; set(r + 4 + Math.cos(a) * r * e, (r >> 1) + 5 + Math.sin(a) * r * 0.42 * e, d > 0.6 ? 0xffffff : 0xcfe6ee, Math.round(90 + 150 * h2(q, f, 87))); } }, false);
  const ring = (f) => pic('shock' + f, 180, 90, 90, 45, (set) => { const r = 16 + f * 9; for (let a = 0; a < TAU; a += 0.012) for (let j = 0; j < 4; j++) if (h2(a * 60 | 0, j, f) < 0.75) set(90 + Math.cos(a) * (r + j), 45 + Math.sin(a) * (r + j) * 0.45, 0xf2fafc, Math.round(230 * (1 - f / 9))); }, false);

  // Fire on board: tongues along the deck and up the masts, sparks, and a leaning column of black smoke. level 0..1, tilt = how a sinking hull lies
  function blaze(x, y, z, a, m, level, now, id, top, tilt = null) {
    level = clamp(level); if (level <= 0) return; const c = Math.cos(a), s = Math.sin(a), F = { ...frame(0, 0, a), tilt }, dz = tilt ? tilt[4] * 0.8 : 0, n = Math.ceil(level * 9 * (0.5 + m.L / 160)), L = [];
    for (let q = 0; q < n; q++) { const u = (h2(id, q, 91) - 0.5) * m.L * 0.78, v = (h2(id, q, 92) - 0.5) * m.B * 0.5, up = q % 3 === 2 && level > 0.45 ? 8 + h2(id, q, 93) * m.L * 0.32 : 0, P = pt(F, u, v, m.z + up); if (P[2] < 2) continue; L.push([x + P[0] / A, y + P[1] / A, P[2] + z, Math.min(2, Math.floor(level * 1.6 + h2(id, q, 94) * 1.3)) - (up ? 1 : 0), q]); }
    L.sort((p, q) => p[1] - q[1]); for (const [X, Y, Z, sz, q] of L) put(tongue(Math.max(0, sz), Math.floor(now / 75 + h2(id, q, 95) * 8) % 8), X, Y, Z - 2, q & 1);
    top.push(() => {
      const k = Math.ceil(5 + level * 11), T = 4200; for (let q = k - 1; q >= 0; q--) { const u = (now / T + q / k + h2(id, 1, 96)) % 1, w = Math.floor(now / T + q / k + h2(id, 1, 96)), o = (h2(id + q, w, 97) - 0.5) * m.L * 0.45 * (1 - u * 0.4); ctx.globalAlpha = (0.5 + 0.5 * level) * Math.min(1, u * 9) * (1 - u) ** 0.6; put(fan(soot, u * (0.45 + 0.55 * level)), x + (o * c) / A + u * u * 0.75 + u * 0.12, y + (o * s) / A, Math.max(2, m.z + 8 - dz) + z + u * (46 + level * 52)); }
      ctx.globalAlpha = 1; for (let q = 0; q < level * 12; q++) { const u = (now / (1100 + h2(q, id, 98) * 900) + h2(q, id, 99)) % 1; put(pic('spark' + (q & 1), 2, 2, 1, 1, (set) => { set(0, 0, q & 1 ? 0xffd86a : 0xff8a2e); }, false), x + ((h2(q, id, 100) - 0.5) * m.L * 0.6 * c + Math.sin(u * 7 + q) * 4) / A + u * u * 0.4, y + ((h2(q, id, 100) - 0.5) * m.L * 0.6 * s) / A, m.z + 6 - dz + u * 62); }
    });
  }
  // A rolling broadside: the guns go off one after another along the side, balls fly over, splinters or columns of water where they fall,
  // and the powder smoke stays between the lines. Returns how the ship shakes (sideways in tiles, height in art pixels).
  const GUNS = { flag: 9, galleon: 8, caravel: 5, cog: 3, sloop: 3, longship: 0, barge: 1, boat: 0 };
  const volley = (id, now) => { const T = 3300 + h2(id, 5, 101) * 1300, c = now / T + h2(id, 6, 101); return [Math.floor(c), (c % 1) * T / 1000, T / 1000]; };
  const bit = (x, y, w, v, al) => { if (Batch.on) Batch.rect(x, y, w, w, v, al); else ctx.fillRect(x, y, w, w); }; // a square fleck, v = 0xBBGGRR (by itself: in the colour that is set)
  // Boarding: ropes with grapples between the two hulls, and men who climb over them with sword and axe
  function boarders(b, m, now, top) {
    const F = b.foe, fx = (F.px ?? F.vx) + 0.5, fy = (F.py ?? F.vy) + 0.6; if (Math.hypot(fx - b.x, fy - b.y) > 1.5) return;
    top.push(() => {
      const n = Math.max(3, Math.round(m.L / 14)), z = m.z * 0.6;
      for (let q = 0; q < n; q++) { const v = (q / (n - 1) - 0.5) * m.L * 0.55, c = Math.cos(b.a), s = Math.sin(b.a), x0 = b.x + v * c / A, y0 = b.y + v * s / A, x1 = fx + (h2(q, b.id, 111) - 0.5) * 0.15, y1 = fy + v * 0.8 * Math.sin(b.a) / A;
        if (!Batch.on) ctx.fillStyle = '#4a3a28'; const N = 14; for (let i = 0; i <= N; i++) { const u = i / N, w = Math.max(1, Math.round(S / A)); bit(Math.round(CX + (x0 + (x1 - x0) * u) * S), Math.round(CY + (y0 + (y1 - y0) * u) * S - (z - Math.sin(u * Math.PI) * 3) * S / A), w, 0x283a4a, 1); }
        const u = (now / (2300 + h2(q, b.id, 112) * 1400) + h2(q, b.id, 113)) % 1; put(soldier(q & 1 ? 'axe' : 'sword', b.col, u > 0.8 ? 2 + (Math.floor(now / 160 + q) & 1) : Math.floor(now / 140 + q) & 1), x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, z + 2, fx < b.x); }
    });
  }
  // stop: the battle ended then. No gun is fired any more, but what is in the air flies on, hits or falls, and its smoke drifts away
  const salvos = new Map();
  function broadside(b, m, now, top, stop = Infinity) {
    const c = Math.cos(b.a), s = Math.sin(b.a), hot = b.war ? 1 : 0.5; let kick = 0, shake = 0; // out: which side of the hull looks at the enemy
    const F = b.foe, fx = F ? (F.px ?? F.vx) + 0.5 : b.x + b.side * 1.6, fy = F ? (F.py ?? F.vy) + 0.6 : b.y, [cy, t, T] = volley(b.id, now), fm = SHIP[(F && F.type) || 'cog'] || SHIP.cog;
    const ex = fx - b.x, ey = fy - b.y, abeam = -s * ex + c * ey, bow = !!b.face && Math.abs(abeam) < Math.hypot(ex, ey) * 0.55, out = (b.face ? Math.sign(abeam) : Math.sign(-s * b.side)) || 1, n = bow ? Math.min(2, GUNS[b.type] ?? 2) : GUNS[b.type] ?? 2, el = Math.hypot(ex, ey) || 1, jx = b.face ? ex / el : b.side, jy = b.face ? ey / el : 0, ahead = (c * ex + s * ey < 0 ? -1 : 1) * m.L * 0.38; // in a battle of fleets the enemy may lie anywhere: the side that looks at him fires, or the guns at the bow
    for (let q = 0; q < n; q++) for (let back = 0; back < (stop < now ? 3 : 2); back++) { // this broadside and what is left of the last one
      const id = b.id * 31 + (cy - back) * 7 + q, r = h2(id, 1, 103), dt = t + back * T - 0.15 - q * 0.11 - r * 0.08; if (dt < 0 || dt > 4.2 || (hot < 1 && r > 0.6) || now - dt * 1000 > stop) continue;
      const w = bow ? ahead : (n > 1 ? q / (n - 1) - 0.5 : 0) * m.L * 0.6, gx = b.x + (w * c - out * m.B * 0.5 * s) / A, gy = b.y + (w * s + out * m.B * 0.5 * c) / A, z = m.z * 0.6, hit = h2(id, 2, 103) < 0.6, miss = hit ? 0 : h2(id, 4, 103) < 0.5 ? -0.55 : 0.8, tx = fx + (hit ? (h2(id, 3, 103) - 0.5) * 0.3 : jx * miss), ty = fy + jy * miss + (h2(id, 5, 103) - 0.5) * fm.L * 0.75 / A, fly = 0.42;
      if (dt < 0.16) kick = Math.max(kick, 1 - dt / 0.16);
      top.push(() => {
        if (dt < 0.09) { glow(gx + jx * 0.1, gy + jy * 0.1, 16, 0.4, now, q); put(flash(), gx, gy, z, b.side < 0); }
        if (dt < fly) shoot(gx, gy, tx, ty, z, dt / fly, 7, 3);
        const u = dt / 4.2, jet = 1 - Math.exp(-dt * 4); ctx.globalAlpha = 0.85 * Math.min(1, dt * 14) * (1 - u) ** 1.3; put(fan(powder, 0.15 + Math.sqrt(u) * 0.85), gx + jx * jet * (0.24 + r * 0.16) + dt * 0.05, gy + jy * jet * (0.24 + r * 0.16) + (r - 0.5) * 0.12, z + dt * 3.2); ctx.globalAlpha = 1;
        const e = dt - fly; if (e > 0 && e < 0.75) { if (hit) { if (e < 0.5) put(shards(Math.min(6, Math.floor(e * 14))), tx, ty, 9); if (e < 0.3) put(boom(Math.floor(e * 26), q % 3), tx, ty, 0); } else put(splash(Math.min(7, Math.floor(e * 10.6)), r > 0.7), tx, ty); }
      });
    }
    if (F && b.war) { const [, u] = volley(b.foeId ?? b.id + 1, now); if (u > 0.6 && u < 1.6) shake = Math.sin(now / 28) * (1.6 - u); }
    if (n < 4 || b.type === 'longship') for (let q = 0; q < 7; q++) { const T = 1500 + h2(b.id, q, 105) * 700, u = (now / T + h2(b.id, q, 106)) % 1; if (u < 0.55 && now - u * T <= stop) top.push(() => shoot(b.x + (h2(q, b.id, 107) - 0.5) * m.L * 0.5 * c / A, b.y + (h2(q, b.id, 107) - 0.5) * m.L * 0.5 * s / A, fx + (h2(q, b.id, 108) - 0.5) * 0.3, fy + (h2(q, b.id, 109) - 0.5) * 0.9, m.z + 4, u / 0.55, 26)); } // archers
    return [-b.side * kick * 0.03, shake];
  }

  // A ship going down (12 s): it burns and lists, the magazine may blow up, then one end fills, the other rises out of the water with
  // its bottom showing, and it slides under. Froth, steam, floating wreckage and boats with the crew stay behind.
  const downs = new WeakMap(); let tiltBudget = 0;
  function tilted(rec, type, col, a, war, hurt, lie, now) { // the leaning hull is modelled again a few times a second, as time allows
    if (rec.p && (now - rec.t < 80 + drawLoad * 45 || tiltBudget <= 0)) return rec.p; if (rec.p && rec.hurt === hurt && now - rec.t < 900 && rec.lie.reduce((d, v, k) => d + Math.abs(v - lie[k]) * (k < 4 ? (SHIP[type] || SHIP.sloop).L * 0.35 : 1), 0) * Q < 0.5) return rec.p; /* (from afar it would be the same picture again: nothing on it has moved by half a pixel of the screen) */ if (tiltBudget <= 0) return ship(type, col, ((Math.round(a / TAU * HEADS) % HEADS) + HEADS) % HEADS, war, false, hurt); /* (many hit at once: this one is leaned over in the next frame) */ const t0 = performance.now(), m = SHIP[type] || SHIP.sloop, w = Math.ceil(m.L * 1.25 + 50), h = Math.ceil(m.L * 1.3 + 90), ax = w >> 1, ay = Math.round(h - m.L * 0.5 - 16), t = target(w, h, 0, 0);
    hull({ ...frame(ax, ay, a), tilt: lie }, type, col, war, false, hurt);
    for (let i = 0; i < t.z.length; i++) if (t.c[i] && t.z[i] < 0.4) { t.c[i] = 0; t.z[i] = -1e9; } outline(w, h, t.c, t.z); // what is under water is not seen
    const cv = rec.p ? rec.p.cv : document.createElement('canvas'), p = { cv, px: t.c, w, h, ax, ay, gt: rec.p && rec.p.gt /* (its old place on the graphics card) */, late: () => { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(t.c.buffer), w, h), 0, 0); p.late = null; } }; rec.p = p; rec.lie = lie; rec.hurt = hurt; rec.t = now; tiltBudget -= performance.now() - t0; return rec.p;
  }
  function wrecks(now) {
    tiltBudget = [3.5, 3, 2.5, 2][drawLoad]; state.wrecks = state.wrecks.filter(w => now - w.t0 < WRECK_LIFE); const out = [];
    for (const w of state.wrecks) {
      const sh = w.ship; if (fighting.has(sh) || sh.vx === undefined || !seen(sh.vx, sh.vy, 5)) continue; let R = downs.get(w);
      if (!R) { R = [[sh, sh.vx, sh.vy, sh.kind !== 'trade' && sh.type === 'galleon' ? 'flag' : sh.type]].concat((sh.mates || []).map(m => [m, m.px, m.py, m.type])).map(([o, x, y, ty], q) => { const h = hulls.get(o), at = h && now - h.t < 2000; return { x: at ? h.x : x + 0.5, y: at ? h.y : y + 0.6, a: Math.atan2(o.hy ?? sh.hy ?? 0, o.hx ?? sh.hx ?? 1), type: SHIP[ty] ? ty : 'sloop', q, id: (sh.id || 0) * 5 + q, v: Math.min(2, shipSpeed(o)) }; }); downs.set(w, R); }
      const war = sh.kind !== 'trade', col = colOf(sh.nation);
      for (const r of R) {
        const t = (now - w.t0) / 1000 - r.q * 0.9, m = SHIP[r.type], h = h2(r.id, 1, 111), blows = w.fire && war && (r.q === 0 ? h < 0.6 : h < 0.25), tb = 0.5 + h * 0.9, drift = r.v * (1 - Math.exp(-Math.max(0, t) * 0.7)) * 0.5, x = r.x + Math.cos(r.a) * drift, y = r.y + Math.sin(r.a) * drift; if (!seen(x, y, 4)) continue;
        const p = clamp((t - (blows ? tb : 0.4)) / (blows ? 5.2 : 6.6)), e = p * p * (3 - 2 * p), dir = h2(r.id, 2, 111) < 0.5 ? 1 : -1, pitch = dir * (0.14 * Math.min(1, p * 4) + 0.95 * e * Math.sqrt(e)) * (w.fire ? 1 : 0.55), roll = (h2(r.id, 3, 111) - 0.5) * 1.5 * Math.min(1, p * 1.6), depth = m.z * 0.75 * Math.min(1, p * 1.5) + (m.L * 0.5 + 30) * Math.pow(p, 5), lie = [Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll), depth];
        out.push({ y, wreck: (top) => {
          const fade = clamp((WRECK_LIFE / 1000 - 0.2 - r.q * 0.9 - t) / 2), fr = Math.floor(now / 170) % 4;
          if (w.fire && p < 0.9) glow(x, y, 60, 0.4 * (1 - p), now, r.id);
          if (t > 0.6 && p < 1) { ctx.globalAlpha = Math.min(1, p * 5) * 0.8; put(froth(fr, Math.max(12, Math.round(m.L * (0.55 - 0.25 * p) / 6) * 6)), x, y); ctx.globalAlpha = 1; }
          if (p < 1) { put(tilted(r, r.type, col, r.a, war, w.fire ? (blows && t > tb ? 3 : 2) : 0, lie, now), x, y, 0); if (w.fire) blaze(x, y, 0, r.a, m, (blows && t > tb ? 1 : 0.8) * (1 - p * 0.9), now, r.id, top, lie); }
          if (p > 0.15 && p < 1) for (let q = 0; q < 6; q++) { const u = (now / 1500 + h2(r.id, q, 113)) % 1; ctx.globalAlpha = 0.6 * (1 - u) * (w.fire ? 1 : 0.4); put(fan(steam, u), x + (h2(r.id, q, 114) - 0.5) * m.L * 0.7 * Math.cos(r.a) / A + u * 0.15, y + (h2(r.id, q, 114) - 0.5) * m.L * 0.7 * Math.sin(r.a) / A, 2 + u * 22); ctx.globalAlpha = 1; }
          const gone = t - (blows ? tb + 5.2 : 7); if (gone > -0.4) for (let q = 0; q < 3; q++) { const u = (gone + 0.4 - q * 0.6) / 2.6; if (u > 0 && u < 1) { ctx.globalAlpha = 0.75 * (1 - u); put(ring(Math.min(8, Math.floor(u * 9))), x, y); } } if (gone > -0.3 && gone < 1.6) { ctx.globalAlpha = 0.9 * clamp((1.6 - gone) / 1.2); put(froth(fr, 24), x, y); } ctx.globalAlpha = 1; // the sea closes over it
          if (t > 1.2 && fade > 0) { // what floats: planks, barrels, a sail, and boats that pull away
            ctx.globalAlpha = fade; const g = 1 - Math.exp(-(t - 1.2) * 0.35); for (let q = 0; q < 9 + m.L / 8; q++) { if (h2(r.id, q, 115) > (t - 1) / 4) continue; const an = h2(r.id, q, 116) * TAU, d = (0.15 + h2(r.id, q, 117) * 1.0) * g; put(q % 5 === 4 ? barrel() : plank((q * 5 + r.id) & 15), x + Math.cos(an) * d + Math.sin(now / 1900 + q) * 0.02, y + Math.sin(an) * d * 0.65, Math.sin(now / 700 + q * 2) * 0.8); }
            for (let q = 0; q < (m.L > 70 ? 2 : 1); q++) { const an = h2(r.id, q, 118) * TAU, d = 0.3 + (t - 1.2) * 0.13, X = x + Math.cos(an) * d, Y = y + Math.sin(an) * d * 0.8; if (TownGround.wetness(X * A, Y * A) > 0.6) put(rowboat(((Math.round(Math.atan2(Math.sin(an) * 0.8, Math.cos(an)) / (TAU / 16)) % 16) + 16) % 16, Math.floor(now / 420 + q) & 1), X, Y, Math.sin(now / 600 + q)); }
            ctx.globalAlpha = 1;
          }
          if (blows && t > tb - 0.02 && t < tb + 3.4) top.push(() => { // the powder magazine
            const u = t - tb; if (u < 0.12) { Batch.flush(); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.9 * (1 - u / 0.12); const g = halo(), W2 = m.L * 7 * Q; ctx.drawImage(g.cv, CX + x * S - W2 / 2, CY + y * S - W2 / 2, W2, W2); ctx.restore(); } if (u < 0.9) glow(x, y, 120, 0.8 * (1 - u / 0.9), now, r.id);
            if (u > 0 && u < 0.8) put(ring(Math.min(8, Math.floor(u * 11))), x, y); for (let q = 0; q < 7; q++) { const v = (u - q * 0.09) / 1.1; if (v > 0 && v < 1) put(boom(Math.floor(v * 13), (q + r.id) % 3), x + (h2(r.id, q, 121) - 0.5) * m.L * 0.7 * Math.cos(r.a) / A, y + (h2(r.id, q, 121) - 0.5) * m.L * 0.7 * Math.sin(r.a) / A, 4 + q * 6); }
            for (let q = 0; q < 9; q++) { const v = u / (2.2 + h2(r.id, q, 122)); if (v > 0.06 && v < 1) { ctx.globalAlpha = 0.85 * (1 - v); put(fan(soot, 0.3 + v * 0.7), x + (h2(r.id, q, 123) - 0.5) * (0.4 + v * 1.1) + v * 0.4, y + (h2(r.id, q, 124) - 0.5) * 0.3, 14 + h2(r.id, q, 125) * 30 + Math.sqrt(v) * 70); } } ctx.globalAlpha = 1;
            for (let q = 0; q < 26; q++) { const an = h2(r.id, q, 126) * TAU, sp = 0.35 + h2(r.id, q, 127) * 1.1, vz = 70 + h2(r.id, q, 128) * 95, z = 12 + vz * u - 85 * u * u, X = x + Math.cos(an) * sp * u, Y = y + Math.sin(an) * sp * u * 0.7; if (z > 0) put(plank((q + Math.floor(u * 14)) & 15), X, Y, z); else { const land = (vz + Math.sqrt(vz * vz + 4 * 85 * 12)) / 170, d = u - land; if (d < 0.5 && q % 2) put(splash(Math.min(7, Math.floor(d * 16))), x + Math.cos(an) * sp * land, y + Math.sin(an) * sp * land * 0.7); } }
          });
        } });
      }
    }
    return out;
  }
  // The way of a fishing boat, round the piers and the mole, as places at even steps of BOAT tiles
  const boatWays = new WeakMap(), BOAT = 0.25;
  function boatWay(p, r) {
    const C = TownHarbor.chart(p), old = boatWays.get(r); if (old && old.C === C) return old.l; const P = []; let last = null;
    const go = (x, y) => { if (last) { const w = TownHarbor.way(C, last[0], last[1], x, y); if (w) P.push(...w); if (TownHarbor.room(C, x, y) < TownHarbor.HULL) { last = P[P.length - 1] || last; return; } } P.push(last = [x, y]); };
    r.forEach(([x, y], k) => { if (!k || k === r.length - 1) { const q = TownHarbor.room(C, x, y) < 20 ? TownHarbor.open(C, x, y) : [x, y]; go(q[0], q[1]); } else if (TownHarbor.room(C, x, y) > 40) go(x, y); });
    const l = [P[0]]; let need = BOAT; for (let k = 1; k < P.length; k++) { const [ax, ay] = P[k - 1], [bx, by] = P[k], d = Math.hypot(bx - ax, by - ay); let u = need; for (; u <= d; u += BOAT) l.push([ax + (bx - ax) * u / d, ay + (by - ay) * u / d]); need = u - d; }
    boatWays.set(r, { C, l }); return l;
  }
  const rowboat = (k, st) => solid('row' + k + st, 40, 34, 20, 20, (x, y) => { const f = frame(x, y, k * TAU / 16); for (let i = -4; i < 4; i++) { const wd = (u) => 3.6 * (1 - (u / 4.4) ** 2) + 0.4, a = i * 2.2, b = a + 2.2; for (const s of [-1, 1]) poly([pt(f, a, s * wd(i) * 0.7, 0), pt(f, b, s * wd(i + 1) * 0.7, 0), pt(f, b, s * wd(i + 1), 3), pt(f, a, s * wd(i), 3)], 0x8d6a44); poly([pt(f, a, -wd(i), 1.4), pt(f, a, wd(i), 1.4), pt(f, b, wd(i + 1), 1.4), pt(f, b, -wd(i + 1), 1.4)], 0x5e4630); } for (const u of [-5, -1, 3]) { dot(...pt(f, u, 0, 4).slice(0, 3), 0x3a5a8a, 3); dot(...pt(f, u, 0, 7).slice(0, 3), 0xe8c79a, 2); } for (const s of [-1, 1]) line(pt(f, 0, s * 3, 3), pt(f, st ? 4 : -4, s * 10, 0), 0xc9a870); });
  const hulls = new WeakMap(), scars = new WeakMap(); // how a hull was last drawn, damage after a battle
  let shipT = 0, fleet = [];
  // ---- wakes: the trace a moving hull leaves on the water ----
  // Every hull drops marks along the way its middle really took (the bow swings aside in a turn). From each mark two crests run outward (the V behind a ship) with a fainter ripple
  // inside, foam churns where the stern passed, and the water between is paler. All of it widens, breaks up into flecks and fades, also after the ship stopped.
  const wakes = new Map(); // hull -> { p: marks [x, y, time, side x, side y, speed, distance run], w: half width, len, thin (river), n }
  const metAt = new Map(); // hull -> when it was last in the picture
  // The way a hull has just come, from where it is backward, a point every `gap` tiles: along the trail it sailed (an escort: beside that of its leader), then along the tiles of its route, then straight on
  function wayBack(b, gap, n) {
    const o = b.lead || b.key, m = o && shipMoves.get(o), P = [[b.x, b.y]]; let len = 0; const want = gap * n + 1.5;
    const to = (x, y) => { const q = P[P.length - 1], d = Math.hypot(x - q[0], y - q[1]); if (d > 0.05 && len < want) { P.push([x, y]); len += d; } };
    if (m) {
      const tr = m.tr, q = [0, 0]; let u = m.u, bd = 1e9; for (let k = 0; k < 60; k++) { trailAt(tr, m.u - k * 0.25, q); const d = Math.hypot(q[0] + 0.5 - b.x, q[1] + 0.6 - b.y); if (d < bd - 1e-6) { bd = d; u = m.u - k * 0.25; } } trailAt(tr, u, q);
      const ox = b.lead ? b.x - q[0] : 0.5, oy = b.lead ? b.y - q[1] : 0.6; let i = tr.length - 3; while (i >= 0 && tr[i + 2] > u - 0.6) i -= 3; for (; i >= 0 && len < want; i -= 3) to(tr[i] + ox, tr[i + 1] + oy);
      const R = o.path, N = world.size, a = tr[0], c = tr[1]; if (R && len < want) { let k = Math.min(o.i || 0, R.length - 1); while (k >= 0 && (R[k] % N !== a || ((R[k] / N) | 0) !== c)) k--; for (k--; k >= 0 && len < want; k--) to(R[k] % N + ox, ((R[k] / N) | 0) + oy); }
    }
    if (len < want) { const e = P[P.length - 1], f = P[Math.max(0, P.length - 4)], l = Math.hypot(e[0] - f[0], e[1] - f[1]), dx = l > 0.5 ? (e[0] - f[0]) / l : -Math.cos(b.a), dy = l > 0.5 ? (e[1] - f[1]) / l : -Math.sin(b.a); to(e[0] + dx * (want - len), e[1] + dy * (want - len)); }
    let X = [], Y = []; for (let k = 0, i = 0, s = 0; k * gap <= want && i < P.length - 1; k++) { let l; while (i < P.length - 1 && k * gap > s + (l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]))) { s += l; i++; } if (i >= P.length - 1) break; const f = (k * gap - s) / (l || 1); X.push(P[i][0] + (P[i + 1][0] - P[i][0]) * f); Y.push(P[i][1] + (P[i + 1][1] - P[i][1]) * f); }
    const soft = (V) => V.map((v, k) => { const r = Math.min(13, k, V.length - 1 - k); let s = 0; for (let j = -r; j <= r; j++) s += V[k + j]; return s / (2 * r + 1); }); for (let k = 0; k < 2; k++) { X = soft(X); Y = soft(Y); } return X.slice(0, n).map((x, k) => [x, Y[k]]);
  }
  function trail(b, m, now) {
    const x = b.x, y = b.y, key = b.key || b.wk; let w = wakes.get(key); const met = metAt.get(key); metAt.set(key, now); if (metAt.size > 900) for (const [k, t] of metAt) if (now - t > 5000) metAt.delete(k);
    if ((met === undefined || now - met > 1000) && b.v >= 0.25) { // it has just come into view: what it left behind on its way here is there already (else every wake began at the edge of the screen)
      const gap = 0.09, v = Math.min(b.v, shipPace() * 1.3), n = Math.min(128, Math.ceil(v * 5 / gap)), P = wayBack(b, gap, n), p = []; let run = P.length * gap;
      for (let k = P.length - 1; k > 0; k--) { const f = P[Math.max(0, k - 3)], e = P[Math.min(P.length - 1, k + 3)], l = Math.hypot(f[0] - e[0], f[1] - e[1]) || 1; p.push([P[k][0], P[k][1], now - k * gap / v * 1000, -(f[1] - e[1]) / l, (f[0] - e[0]) / l, v, run - k * gap, P.length - k]); }
      const e = p[p.length - 1]; wakes.set(key, w = { p, w: 0, len: 0, thin: false, n: P.length, x, y, run, dx: e ? e[4] : Math.cos(b.a), dy: e ? -e[3] : Math.sin(b.a) });
    }
    if (!w) { if (b.v < 0.25) return; wakes.set(key, w = { p: [], w: 0, len: 0, thin: false, n: 0, x, y, run: 0, dx: Math.cos(b.a), dy: Math.sin(b.a) }); }
    w.w = m.B * 0.42 / A; w.len = m.L * 0.8 / A; w.thin = b.type === 'barge'; const most = Math.max(2.5, (now - (w.t || now)) / 1000 * 14), d = Math.hypot(x - w.x, y - w.y); w.t = now; if (d > most) { w.x = x; w.y = y; w.p.length = 0; return; }
    const gap = 0.09; if (d < gap || b.v < 0.2) return; const k = Math.min(12, Math.floor(d / gap)); // even marks, however fast it sails
    const ox = w.dx, oy = w.dy, f = 1 - Math.exp(-d / 0.45), nx = ox + ((x - w.x) / d - ox) * f, ny = oy + ((y - w.y) / d - oy) * f, l = Math.hypot(nx, ny); if (l > 0.1) { w.dx = nx / l; w.dy = ny / l; } // the way it really goes, not where the bow points
    for (let q = 1; q <= k; q++) { const u = q / k; w.run += d / k; w.p.push([w.x + (x - w.x) * u, w.y + (y - w.y) * u, now, -(oy + (w.dy - oy) * u), ox + (w.dx - ox) * u, b.v, w.run, w.n++]); } w.x = x; w.y = y; if (w.p.length > 130) w.p.splice(0, w.p.length - 130);
  }
  // All wakes together are one small picture, a pixel of it for every bit of foam (G to a tile), painted in memory some 16 times a second and brought to the screen by one
  // `drawImage`. Every fleck was a rectangle of its own before: 14 600 calls a frame when two fleets fought, which was most of the cost of a battle at sea
  const INK = [[0xfaf7ec, 189], [0xece0be, 128], [0xdec896, 87]], SHEEN = 0xecdcb0, foam1 = { cv: null, c: null, img: null, buf: null, w: 0, h: 0, x: 0, y: 0, G: 0, at: -1, real: 0, of: null, any: false }; // (colours 0xBBGGRR and how thick they lie on, of 255)
  const wet = (x, y) => { const N = world.size, X = x | 0, Y = y | 0; if (X < 1 || Y < 1 || X > N - 2 || Y > N - 2) return false; const t = world.tiles; if (t[Y][X] <= T.SHALLOW && t[Y][X + 1] <= T.SHALLOW && t[Y][X - 1] <= T.SHALLOW && t[Y + 1][X] <= T.SHALLOW && t[Y - 1][X] <= T.SHALLOW) return true; return TownGround.wetness(x * A, y * A) > 0.6; };
  function drop1(d, v, A) { // one pixel over what is there already
    const B = foam1.buf, o = B[d], oa = o >>> 24; if (!oa) { B[d] = (A << 24 | v) >>> 0; return; } const n = A + ((oa * (255 - A) + 127) / 255 | 0), f = (A << 8) / n | 0, g = 256 - f;
    B[d] = (n << 24 | ((v & 0xff00ff) * f + (o & 0xff00ff) * g >>> 8 & 0xff00ff) | ((v >> 8 & 255) * f + (o >> 8 & 255) * g & 0xff00)) >>> 0;
  }
  function sheen(q, A) { // a piece of pale water: the four corners in pixels of the picture, row by row
    let y0 = 1e9, y1 = -1e9; for (let i = 1; i < 8; i += 2) { y0 = Math.min(y0, q[i]); y1 = Math.max(y1, q[i]); } y0 = Math.max(0, Math.ceil(y0 - 0.5)); y1 = Math.min(foam1.h - 1, Math.ceil(y1 - 0.5) - 1);
    for (let y = y0; y <= y1; y++) { let a = 1e9, b = -1e9; for (let i = 0; i < 8; i += 2) { const k = (i + 2) & 7, ya = q[i + 1], yb = q[k + 1], Y = y + 0.5; if ((ya <= Y) === (yb <= Y)) continue; const x = q[i] + (q[k] - q[i]) * (Y - ya) / (yb - ya); if (x < a) a = x; if (x > b) b = x; } const e = Math.min(foam1.w, Math.ceil(b - 0.5)); for (let x = Math.max(0, Math.ceil(a - 0.5)); x < e; x++) drop1(y * foam1.w + x, SHEEN, A); }
  }
  function drawWakes(now) {
    const f = foam1, G0 = S >= 24 ? 32 : S >= 12 ? 16 : 10, z = Math.max(1, Math.ceil(S / G0)), G = S / z /* (a bit of foam is z whole screen pixels wide) */, t0 = performance.now(), show = () => { if (f.any) { const sm = ctx.imageSmoothingEnabled, q = S / f.G; ctx.imageSmoothingEnabled = false; ctx.drawImage(f.cv, Math.round(CX + f.x / f.G * S), Math.round(CY + f.y / f.G * S), f.w * q, f.h * q); ctx.imageSmoothingEnabled = sm; } };
    if (f.of === state && f.G === G && f.x <= Math.max(0, X0) * G && f.y <= Math.max(0, Y0) * G && f.x + f.w >= Math.min(world.size, X1) * G && f.y + f.h >= Math.min(world.size, Y1) * G && (now === f.at || (now > f.at && t0 - f.real < (drawLoad > 1 ? 110 : 58)))) { show(); return; } // (the marks lie still on the water, they only spread and fade: what they looked like a moment ago will do)
    f.of = state; f.G = G; f.at = now; f.real = t0; const room = zooming ? 0 : 1.5, L0 = Math.floor(Math.max(0, X0 - room) * G), T0 = Math.floor(Math.max(0, Y0 - room) * G), w0 = Math.ceil(Math.min(world.size, X1 + room) * G) - L0 + 1, h0 = Math.ceil(Math.min(world.size, Y1 + room) * G) - T0 + 1; if (w0 < 2 || h0 < 2) { f.any = false; return; }
    if (!f.cv) { f.cv = document.createElement('canvas'); f.c = f.cv.getContext('2d'); Heal.by(f.cv, () => { f.G = 0; }); } if (f.w !== w0 || f.h !== h0) { f.cv.width = f.w = w0; f.cv.height = f.h = h0; f.img = new ImageData(w0, h0); f.buf = new Uint32Array(f.img.data.buffer); } else if (f.any) f.buf.fill(0); f.x = L0; f.y = T0; const had = f.any; f.any = false;
    const VX0 = L0 / G, VY0 = T0 / G, VX1 = (L0 + w0) / G, VY1 = (T0 + h0) / G, plain = drawLoad > 1, step = (S >= 24 ? 1 : S >= 12 ? 2 : 3) + (drawLoad > 1 ? 1 : 0), ink = [[], [], []];
    const fleck = (x, y, c, thin) => { if (x < VX0 || y < VY0 || x >= VX1 || y >= VY1 || x < 0 || y < 0 || x > world.size || y > world.size || (!thin && !wet(x, y)) || (thin && !TownGround.river(x * A, y * A, -2) && !wet(x, y))) return; const X = Math.floor(x * G) - L0, Y = Math.floor(y * G) - T0; if (X >= 0 && Y >= 0 && X < w0 && Y < h0) ink[c].push(Y * w0 + X); };
    const run = (x0, y0, x1, y1, c, thin) => { const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * G0)); if (n > G0) return; for (let k = 0; k < n; k++) fleck(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, c, thin); }; // a line of foam pixels
    for (const [key, w] of wakes) {
      const P = w.p; let gone = 0, last = null; const sheet = [];
      for (let i = 0; i < P.length; i++) {
        const q0 = P[i], v = q0[5], t = q0[2], life = q0[8] ?? (q0[8] = Math.min(5200, 1500 + 9000 / Math.max(0.8, v)) * (0.7 + clamp(v / 2.5, 0.25, 1) * 0.3) * (w.thin ? 0.6 : 1)), u = (now - t) / life; if (u >= 1) { if (i === gone) gone++; last = null; continue; } if (q0[7] % step) continue; const [x, y, , sx, sy, , far, n] = q0, power = clamp(v / 2.5, 0.25, 1);
        const sec = (now - t) / 1000, wide = w.w * 0.6 + (w.thin ? 0.1 : 0.2 + w.w * 1.7) * power * (1 - Math.exp(-sec * (0.5 + v * 0.22))), at = [x + sx * wide, y + sy * wide, x - sx * wide, y - sy * wide, u];
        if (!w.thin) sheet.push(at); const m = n / step | 0;
        if (last) {
          for (let sd = 0; sd < 2; sd++) { // the two crests: an unbroken line near the ship, later stretches of it, then only bits
            const r = h2(m >> 2, sd, 51) * 0.75 + h2(m, sd, 52) * 0.25, k = sd * 2, e = sd ? -1 : 1; if (r > (1.12 - u) * (0.55 + power * 0.45) || (at[k] - last[k]) * sy - (at[k + 1] - last[k + 1]) * sx < 0) continue; // (the inner crest of a tight turn does not fold back)
            const c = u < 0.2 ? 0 : u < 0.55 ? 1 : 2;
            run(last[k], last[k + 1], at[k], at[k + 1], c, w.thin); if (u < 0.45 && S >= 16) { const o = e * z / S; run(last[k] - sx * o, last[k + 1] - sy * o, at[k] - sx * o, at[k + 1] - sy * o, u < 0.12 ? 0 : 1, w.thin); } // thicker while it is young
            if (!plain && !w.thin && S >= 16 && u > 0.08 && u < 0.7 && h2(m >> 2, sd, 53) < 0.55) { const o = e * wide * 0.32; run(last[k] - sx * o, last[k + 1] - sy * o, at[k] - sx * o, at[k + 1] - sy * o, 2, false); } // a second, fainter ripple inside
          }
          if (w.run - far > w.len * 0.5 && u < 0.6) for (let q = 0; q < 3; q++) { const r = h2(m >> 1, q, 54); if (r < (0.62 - u) * 1.5 * power) { const o = ((q - 1) * 0.6 + (h2(m >> 1, q, 55) - 0.5) * 0.5) * w.w * (0.8 + u); run(x + sx * o, y + sy * o, x + sx * o + (last[0] + last[2]) / 2 - x, y + sy * o + (last[1] + last[3]) / 2 - y, u < 0.18 ? 0 : u < 0.38 ? 1 : 2, w.thin); } } // churned water behind the stern
        }
        last = at;
      }
      // the water between the crests is paler: stirred up, with a sheen that dies away
      for (let i = 1; i < sheet.length; i += 4) { const a = sheet[i - 1], b = sheet[Math.min(sheet.length - 1, i + 3)]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1.6 || !seen(a[0], a[1], 1) || !wet(a[0], a[1]) || !wet(a[2], a[3]) || !wet(b[0], b[1]) || !wet(b[2], b[3])) continue; f.any = true; sheen([a[0] * G - L0, a[1] * G - T0, b[0] * G - L0, b[1] * G - T0, b[2] * G - L0, b[3] * G - T0, a[2] * G - L0, a[3] * G - T0], Math.round(51 * (1 - a[4]) ** 1.3)); }
      if (gone) P.splice(0, gone); if (!P.length && now - w.t > 3000) wakes.delete(key);
    }
    for (let c = 2; c >= 0; c--) { const [v, al] = INK[c], I = ink[c]; if (I.length) f.any = true; for (let i = 0; i < I.length; i++) drop1(I[i], v, al); }
    if (f.any || had) f.c.putImageData(f.img, 0, 0); show();
  }
  // The escorts of the ships that lie in port keep watch out at sea, 9-15 tiles off, each at a place of its own that it keeps; before the port itself only where the water is too small for that
  function anchor(p, ships) {
    const fresh = [], rest = []; for (const sh of ships) ((shipMoves.has(sh) ? shipMoves.get(sh).hold > shipT : sh.fit > state.year) ? fresh : rest).push(sh); // (those of a ship that is just being launched come up beside the port and sail out from there)
    if (fresh.length) moorAt(p, fresh, TownHarbor.outer(p)); if (rest.length) { const far = p.c.dock ? seaPlaces(p.c.dock, 9, 15, 4, 24).map((q) => ({ x: (q.x + 0.5) * A, y: (q.y + 0.6) * A, a: h2(q.x, q.y, 4) * TAU })) : []; moorAt(p, rest, far.length >= 4 ? far : TownHarbor.outer(p)); }
  }
  function moorAt(p, ships, R) {
    const got = new Set(), M = []; for (const sh of ships) for (const e of sh.mates || []) M.push(e); if (!R.length) return;
    for (const e of M) { const o = mateBerths.get(e), i = o && o.c === p.c ? R.findIndex((s, k) => !got.has(k) && s.x === o.px && s.y === o.py) : -1; if (i >= 0) { got.add(i); o.t = shipT; } else mateBerths.delete(e); }
    for (const e of M) { if (mateBerths.has(e)) continue; let b = -1, bd = 1e9; R.forEach((s, k) => { const d = Math.hypot(s.x / A - 0.5 - e.px, s.y / A - 0.6 - e.py) + (got.has(k) ? 1e4 : 0); if (d < bd) { bd = d; b = k; } }); got.add(b); const s = R[b]; mateBerths.set(e, { x: s.x / A - 0.5, y: s.y / A - 0.6, a: s.a, px: s.x, py: s.y, c: p.c }); }
  }
  // The charts of the ports in view, and a berth for every ship that lies in its home port (it keeps the one it has)
  function berths(used) {
    const L = plans.filter(p => p.harbor), C = L.map(p => TownHarbor.chart(p)); if (C.length !== portCharts.length || C.some((c, k) => c !== portCharts[k])) { portCharts = C; portVer++; }
    const home = new Map(); for (const p of L) if (p.c.dock) home.set(p.c.dock.y * world.size + p.c.dock.x, p); const lying = [], full = [];
    for (const sh of [...state.ships, ...shipGhosts.filter(G => G.yard && !G.h).map(G => G.sh)]) { if (unborn.has(sh)) { shipBerths.delete(sh); continue; } const p = !sh.battle && !sh.fleet && !sh.river && sh.home && ((sh.x === sh.home.x && sh.y === sh.home.y) || inPort(state, sh)) && home.get(sh.home.y * world.size + sh.home.x); if (p) lying.push([sh, p]); else shipBerths.delete(sh); }
    for (const again of [true, false]) for (const [sh, p] of lying) {
      const old = shipBerths.get(sh); if (again ? !old : old && old.ok) continue; const own = ownBerths(p), S = p.harbor.slots.filter(s => !s.small && TownHarbor.berth(p, s) && !own.includes(s)), taken = used.get(p) || new Set(); used.set(p, taken); let at = -1; if (again && old.road) { old.ok = false; continue; }
      if (again) at = S.findIndex((s, i) => !taken.has(i) && Math.abs(s.x - old.px) + Math.abs(s.y - old.py) < 2); else { let far = 46; for (let q = 0; q < S.length; q++) { const i = (sh.id + q) % S.length; if (taken.has(i) || S[i].L < Math.min(50, (SHIP[sh.type] || SHIP.sloop).L * 0.5)) continue; let d = 1e9; for (const o of own) d = Math.min(d, Math.hypot(o.x - S[i].x, o.y - S[i].y)); for (const k of taken) d = Math.min(d, Math.hypot(S[k].x - S[i].x, S[k].y - S[i].y)); if (d > far) { far = d; at = i; } } } // the berth farthest from all that are taken; hulls never lie side against side: the next one rides at anchor
      if (at < 0) { if (old) { old.ok = false; if (!again) shipBerths.delete(sh); } if (!again) full.push([sh, p, old]); continue; } taken.add(at); if (old && again) old.ok = true; else shipBerths.set(sh, { x: S[at].x / A - 0.5, y: S[at].y / A - 0.6, a: S[at].a, px: S[at].x, py: S[at].y, ok: true });
    }
    const lie = new Map(); for (const [sh, p] of lying) { let l = lie.get(p); if (!l) lie.set(p, l = []); l.push(sh); } for (const [p, l] of lie) anchor(p, l);
    // the others ride at anchor before the port, each at a place of its own (and keep it as long as nobody has it)
    const held = new Map(); for (const again of [true, false]) for (const [sh, p, old] of full) {
      if (again !== !!(old && old.road)) continue; const R = TownHarbor.roads(p), got = held.get(p) || new Set(); held.set(p, got); let at = again ? R.findIndex((s, i) => !got.has(i) && s.x === old.px && s.y === old.py) : -1; for (let i = 0; i < R.length && at < 0; i++) if (!got.has(i)) at = i;
      if (at < 0) continue; got.add(at); const s = R[at]; if (again && old.px === s.x && old.py === s.y) { old.ok = true; shipBerths.set(sh, old); } else shipBerths.set(sh, { x: s.x / A - 0.5, y: s.y / A - 0.6, a: s.a, px: s.x, py: s.y, ok: true, road: true });
    }
  }
  const inside = (v) => clamp(v, 0.95, world.size - 0.95); // no hull hangs over the edge of the map
  // ---- the slipways: ships are laid down, launched, and hauled up again when they are old ----
  const launches = new WeakMap(), ramps = new WeakMap(), SLIDE = 2600, CLIMB = 2800, TAKE = 2200, STAGES = 6; // (ms: down the ramp, up the ramp, taken apart; stages of a hull a second)
  // What a slipway shows runs by its own time table: the years of the simulation pass much faster than a hull can slide or climb. busy = until when it
  // is taken, id and st = the hull on the stocks and how far it is in the picture, seen = when it was last in view
  const ramp = (c, k) => { let l = ramps.get(c); if (!l) ramps.set(c, l = []); return l[k] || (l[k] = { busy: 0, id: -1, st: 0, seen: -1e9, was: false }); };
  const slipOf = (c, k) => { const p = plans.find(q => q.c === c); const s = p && p.harbor && p.harbor.slips[k]; return s && TownHarbor.grown(c, s) >= 1 ? s : null; }; // (a ramp that is not finished is of no use)
  const slipSpot = (s, u) => [(s.x + Math.cos(s.a) * u) / A, (s.y + Math.sin(s.a) * u) / A]; // (u: art pixels from its upper end)
  function afloat(s) { let [x, y] = slipSpot(s, 152); x -= 0.5; y -= 0.6; for (const C of portCharts) if (TownHarbor.room(C, x, y) < TownHarbor.HULL + 4) [x, y] = TownHarbor.open(C, x, y, TownHarbor.HULL + 4); return [x, y]; } // where a ship lies off its slipway (as places of ships are given)
  const slide = (s, w) => { const a = slipSpot(s, 42 + 110 * w), b = slipSpot(s, 152), c = afloat(s); return [a[0] + (c[0] + 0.5 - b[0]) * w, a[1] + (c[1] + 0.6 - b[1]) * w]; }; // 0 = on the ramp, 1 = afloat
  const glide = (u) => u * u * (3 - 2 * u);
  const BOATS = 3600, INTO = 2200; // (ms: a river barge is built on the bank by its landing place, and pushed into the stream)
  const stocks = [], again = new WeakMap(); // (hulls that are built on the shore just now; when a ship without a place to be built at looks for one again)
  function launch(sh, now) { // a new ship waits off the slipway until its hull has slid down
    if (sh.river && !launches.has(sh) && !shipMoves.has(sh)) { const t = shipFirst.get(sh); launches.set(sh, null); if (!(t > 0 && now - t < 400) || !seen(sh.x, sh.y, 1)) return; let at = [sh.x + 0.5, sh.y + 0.6]; for (let q = 0; q < 160; q++) { const u = q * 0.0075, x = sh.x + 0.5 + Math.cos(q * 2.4) * u, y = sh.y + 0.6 + Math.sin(q * 2.4) * u; if (TownGround.river(x * A, y * A, -5)) { at = [x, y]; break; } } /* (the middle of its tile may lie beside the drawn river) */ const h = strand(at, 'barge', true) || { P: [at, at], a1: (sh.id || 0) % 32 * TAU / 32, strict: 9 }; if (h.strict > 1) h.M = h.P[0]; /* (no open ground on the bank: it is put together at its landing place) */ const m = newShipMove(sh, at[0] - 0.5, at[1] - 0.6, h.a1 + Math.PI); sh.vx = m.x; sh.vy = m.y; sh.vt = now; m.hold = now + BOATS + INTO; launches.set(sh, { bank: h, t0: now }); return; }
    if (!sh.slip || launches.has(sh) || shipMoves.has(sh)) return; const t0 = shipFirst.get(sh); launches.set(sh, null); if (!(t0 > 0 && now - t0 < 400) || sh.battle || !plans.some(p => p.c === sh.slip)) return;
    const slot = slipOf(sh.slip, sh.slot) ? sh.slot : 1 - sh.slot, s = slipOf(sh.slip, slot), r = s && ramp(sh.slip, slot), from = r && r.was && r.id >= 0 ? r.st : 7.9, at = s && Math.max(now, r.busy) + Math.max(0, 7 - from) / STAGES * 1000; // the hull is finished first
    if (!s || at - now > 7000) { // no slipway for it: it is built on the shore beside the port, or comes in from the sea, but never out of nothing before our eyes: else it waits
      const later = (ms) => { launches.delete(sh); again.set(sh, now + ms); unborn.add(sh); }, d = sh.slip.dock; if (!d || again.get(sh) > now || strandedAt === now) { later(Math.max(0, (again.get(sh) || 0) - now)); return; } strandedAt = now; // (one search a frame)
      const type = sh.kind !== 'trade' && sh.type === 'galleon' ? 'flag' : SHIP[sh.type] ? sh.type : 'sloop', h = strand([d.x + 0.5, d.y + 0.6], type, false, sh.slip, sh.nation);
      if (h && h.strict < 3 && Math.hypot(h.M[0] - d.x, h.M[1] - d.y) < 14) { const W = h.P[h.P.length - 1].slice(); for (const C of portCharts) if (TownHarbor.room(C, W[0] - 0.5, W[1] - 0.6) < TownHarbor.HULL + 4) { const o = TownHarbor.open(C, W[0] - 0.5, W[1] - 0.6, TownHarbor.HULL + 4); W[0] = o[0] + 0.5; W[1] = o[1] + 0.6; } /* (pushed out to where its course begins, or it would leap there) */ const m = newShipMove(sh, W[0] - 0.5, W[1] - 0.6, h.a1 + Math.PI); sh.vx = m.x; sh.vy = m.y; sh.vt = now; m.hold = now + BOATS + INTO; h.until = m.hold; h.P = [W]; stocks.push(h); launches.set(sh, { bank: h, t0: now, type, war: sh.kind !== 'trade' }); return; }
      const w = seaway(sh.slip, sh.x, sh.y, sh.id || 0); if (!w || seen(w[w.length - 1][0] + 0.5, w[w.length - 1][1] + 0.6, 1)) { later(3000); return; } w.reverse(); const m = newShipMove(sh, w[0][0], w[0][1], Math.atan2(w[1][1] - w[0][1], w[1][0] - w[0][0])); for (let i = 1; i < w.length; i++) { const n = m.tr.length; m.tr.push(w[i][0], w[i][1], m.tr[n - 1] + Math.hypot(w[i][0] - m.tr[n - 3], w[i][1] - m.tr[n - 2])); } m.lx = sh.x; m.ly = sh.y; m.al = 0; m.seen = now; m.pv = portVer; m.idle = true; sh.vx = m.x; sh.vy = m.y; sh.vt = now; return; }
    const [x, y] = afloat(s), m = newShipMove(sh, x, y, s.a + Math.PI); sh.vx = x; sh.vy = y; sh.vt = now; m.hold = at + SLIDE; launches.set(sh, { s, t0: at, from }); r.busy = at + SLIDE * 0.75; r.id = -1; const M = SHIP[sh.type] || SHIP.sloop; plunges.push({ t0: at + 1180, at: slipSpot(s, 126), a: s.a, L: M.L, B: M.B, id: (sh.id || 0) & 1023 });
  }
  // From a place in a port out to the open sea (places as the simulation gives them), or null
  function seaway(c, x, y, id) {
    const p = plans.find(q => q.c === c); if (!p || !p.harbor || !c.dock) return null; const R = fishRoutes(c, c.dock, 9), r = R[id % R.length]; if (!r || r.length < 5) return null;
    const C = TownHarbor.chart(p), P = [[x, y]]; for (let i = 4; i < r.length; i++) { const [a, b] = P[P.length - 1]; if (TownHarbor.room(C, r[i][0], r[i][1]) < 40) continue; const w = TownHarbor.way(C, a, b, r[i][0], r[i][1]); if (!w) return null; P.push(...w, r[i]); } return P.length > 1 ? P : null;
  }
  const smoothed = (P) => { for (let q = 0; q < 2; q++) for (let i = 1; i < P.length - 1; i++) P[i] = [(P[i - 1][0] + 2 * P[i][0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * P[i][1] + P[i + 1][1]) / 4]; return P; };
  // The last way of an old ship, whichever it is: it goes up a free slipway of its port, or else up the shore beside a port (its own, or the nearest one; a
  // barge up the bank of its river), on land that belongs to somebody, and is taken apart there piece by piece. With no port on its water it goes down.
  // No ship ever fades away. Returns false when nothing is left to be shown
  const brokenUp = new WeakSet(); let strandedAt = -1;
  function haul(G, now, add, one) {
    const sh = G.sh, col = TownGround.hexOf(G.col), mv = G.lone ? null : shipMoves.get(sh); if ((!G.h && !seen(sh.vx, sh.vy, 5)) || (G.far && G.far.up)) return false; /* (once on its way it goes on, looked at or not) */ G.from ??= now;
    const key = G.key || sh, war = sh.kind !== 'trade', type = sh.river ? 'barge' : war && sh.type === 'galleon' && !G.lone ? 'flag' : SHIP[sh.type] ? sh.type : 'sloop', wait = () => { if (G.lone) add(sh.vx + 0.5, sh.vy + 0.6, type, col, Math.atan2(sh.hy ?? 0, sh.hx ?? 1), war, { key, v: 0.2, id: sh.id }); else one(sh, col, 1); return true; };
    if (!G.h) {
      let h = null; const c = G.yard && G.yard.city, old = hulls.get(key), at = old && now - old.t < 1000 ? [old.x, old.y] : [sh.vx + 0.5, sh.vy + 0.6];
      if (!G.lone) {
        sh.battle = null; updateShipVisual(sh, now); const home = !mv || mv.tr[mv.tr.length - 1] - mv.u < 0.4; if (c && now - G.from < 25000 && !home) return wait(); // still on its way in
        const p = c && plans.find(q => q.c === c), L = ((p && p.harbor && p.harbor.slips) || []).map(s => (TownHarbor.grown(c, s) >= 1 ? s : null)); let near = false;
        for (let k = 0; k < L.length && !h; k++) {
          const s = L[k]; if (!s) continue; const [x, y] = afloat(s); if (Math.hypot(x - sh.vx, y - sh.vy) > 6) continue; near = true; const r = ramp(c, k); if (r.busy > now || state.yards.some(y => y.city === c && y.slot === k && !y.breaking && !y.dead)) continue;
          let w = []; for (const C of portCharts) if (!TownHarbor.clearWay(C, sh.vx, sh.vy, x, y)) { w = TownHarbor.way(C, sh.vx, sh.vy, x, y); break; } if (w) h = { s, r, P: smoothed([at, ...w.map(q => [q[0] + 0.5, q[1] + 0.6]), [x + 0.5, y + 0.6]]), a1: s.a + Math.PI, climb: CLIMB, take: TAKE };
        }
        if (!h && near) { G.wait ??= now; if (now - G.wait < 8000) return wait(); }
      }
      if (!h) { if (strandedAt === now) return wait(); strandedAt = now; h = strand(at, type, sh.river, G.port, sh.nation); if (!h) { sh.vx = at[0] - 0.5; sh.vy = at[1] - 0.6; sinkGhost(G, now); return false; } } // (one search a frame)
      shipBerths.delete(sh); gives.delete(key); /* (its way begins where it is drawn) */ const D = h.D = [0]; for (let i = 1; i < h.P.length; i++) D.push(D[i - 1] + Math.hypot(h.P[i][0] - h.P[i - 1][0], h.P[i][1] - h.P[i - 1][1])); h.t0 = h.t = now; h.sail = 700 + D[D.length - 1] * 900; h.a = Math.atan2(sh.hy ?? 0, sh.hx ?? 1); G.tied = !!(mv && mv.tied); if (h.r) h.r.busy = now + h.sail + h.climb + h.take; G.h = h;
    }
    const h = G.h, t = now - h.t0, D = h.D, end = D[D.length - 1], dd = clamp((now - h.t) / 1000, 0, 0.1); h.t = now; let x, y, want = h.a1;
    if (t >= h.sail + h.climb) { const u = (t - h.sail - h.climb) / h.take; looks.delete(key); if (u >= 1) { if (G.yard) brokenUp.add(G.yard); return false; } const [X, Y] = h.s ? slipSpot(h.s, 42) : h.M; add(X, Y, type, col, h.a1, war, { furl: true, id: sh.id, stage: Math.floor((1 - u) * 7.99), men: !h.s }); return true; }
    if (t < h.sail) { const d = glide(t / h.sail) * end; let i = 1; while (i < D.length - 1 && D[i] < d) i++; const a = h.P[i - 1], b = h.P[i] || a, v = clamp((d - D[i - 1]) / (D[i] - D[i - 1] || 1)); x = a[0] + (b[0] - a[0]) * v; y = a[1] + (b[1] - a[1]) * v; if (end - d > 0.7) want = Math.atan2(b[1] - a[1], b[0] - a[0]); }
    else { const u = glide((t - h.sail) / h.climb); if (h.s) [x, y] = slide(h.s, 1 - u); else { const a = h.P[h.P.length - 1]; x = a[0] + (h.M[0] - a[0]) * u; y = a[1] + (h.M[1] - a[1]) * u; } }
    h.a += clamp(angleOff(want, h.a), -1.6 * dd, 1.6 * dd); sh.vx = x - 0.5; sh.vy = y - 0.6; add(x, y, type, col, h.a, war, { key, furl: G.tied || t >= (h.s ? h.sail * 0.75 : h.sail), v: t < h.sail ? 1 : 0, id: sh.id, men: !h.s && t >= h.sail }); return true;
  }
  // A place on the shore of a port to haul a hull up: { P: the way there, M: where it lies, a1: its heading }. First open ground without houses and woods, then any dry ground
  function strand(at, type, river, port, nation) {
    const m = SHIP[type] || SHIP.sloop, L = m.L, N = world.size, water = (x, y) => TownGround.wetness(x, y) > 0.5 || (river && TownGround.river(x, y, 1)), others = shipGhosts.filter(G => G.h && G.h.M).map(G => G.h); for (let q = stocks.length - 1; q >= 0; q--) if (stocks[q].until < shipT) stocks.splice(q, 1); else others.push(stocks[q]); let housed = null, strict = 0, tries = 0;
    const ground = (x, y) => { // art pixels: may a hull lie here?
      const X = Math.floor(x / A), Y = Math.floor(y / A), i = Y * N + X; if (X < 1 || Y < 1 || X >= N - 1 || Y >= N - 1 || water(x, y) || TownGround.river(x, y, 3) || state.owner[i] < 0) return false; /* (never on land that belongs to nobody) */ if (strict > 1) return true;
      if (world.tiles[Y][X] === T.MOUNTAIN) return false; if (strict === 0) return !housed.has(i) && WoodView.cover(X, Y) < 0.3; return open(x / A, y / A);
    };
    const ray = (cx, cy, far) => { // from the water at (cx, cy) up the shore, in the direction with the shortest way
      let best = null; for (let k = 0; k < 16; k++) {
        const a = k * TAU / 16, c = Math.cos(a), s = Math.sin(a); let u = 0; while (u <= far && water(cx + c * u, cy + s * u)) u += 4; if (u > far || (best && u >= best.u)) continue;
        const mid = u + L * 0.5 + 2, M = [(cx + c * mid) / A, (cy + s * mid) / A]; if (strict < 3 && others.some(o => Math.hypot(o.M[0] - M[0], o.M[1] - M[1]) * A < (o.L + L) * 0.35 + 12)) continue;
        let ok = true; for (let q = -0.44; q <= 0.51 && ok; q += 0.19) for (const b of [-0.6, 0, 0.6]) if (!ground(cx + c * (mid + L * q) - s * b * m.B, cy + s * (mid + L * q) + c * b * m.B)) { ok = false; break; } if (!ok) continue;
        const off = river ? 0 : u - L * 0.5 - 8; if (!river) { for (let q = off - L * 0.5; q < u - 6 && ok; q += 10) { const x = cx + c * q, y = cy + s * q; if (!water(x, y)) ok = false; for (const C of portCharts) if (ok && TownHarbor.works(C, x / A - 0.5, y / A - 0.6) < m.B * 0.5 + 6) ok = false; } if (!ok) continue; }
        best = { u, M, a, W: [(cx + c * off) / A, (cy + s * off) / A] };
      } return best;
    };
    const stream = (x, y) => { for (let q = 0; q < 160; q++) { const u = q * 0.0075, a = x + 0.5 + Math.cos(q * 2.4) * u, b = y + 0.5 + Math.sin(q * 2.4) * u; if (TownGround.river(a * A, b * A, -5)) return [a, b]; } return [x + 0.5, y + 0.5]; }; // (the middle of a tile may lie beside the drawn river)
    around(at[0], at[1], 24); housed = housedTiles(); if (river) for (strict = 0; strict < 4; strict++) {
      const b = ray(at[0] * A, at[1] * A, 72); if (b) return { P: [at, at], M: b.M, a1: b.a, L, climb: 3600, take: 4200, strict }; if (port === undefined || strict < 2) continue;
      const w = shoreWay(Math.floor(at[0]), Math.floor(at[1]), (x, y) => { const [a, b] = stream(x, y); return ray(a * A, b * A, 72); }, 400, true); if (w) return { P: smoothed([at, ...w.path.slice(1).map(q => stream(...q))].concat(w.path.length < 2 ? [at] : [])), M: w.hit.M, a1: w.hit.a, L, climb: 3600, take: 4200, strict }; // no land of anybody here: on along the river
    }
    else for (const H of harborsFor(at[0] - 0.5, at[1] - 0.6, port, nation)) for (strict = 0; strict < 4; strict++) {
      if (strict === 0) around(H.dock.x, H.dock.y, 24); const w = shoreWay(H.dock.x, H.dock.y, (x, y) => (tries++ < 260 ? ray((x + 0.5) * A, (y + 0.5) * A, 100) : null), 260); tries = 0; if (!w) continue;
      const way = hullWay(at[0] - 0.5, at[1] - 0.6, w.path[w.path.length - 1]); if (!way) break; const raw = [at, ...way.slice(1).map(q => [q[0] + 0.5, q[1] + 0.5]), w.hit.W];
      // the way pulled straight where there is open water, and led round the piers
      const free = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2); for (let q = 1; q < n; q++) { const x = a[0] + (b[0] - a[0]) * q / n, y = a[1] + (b[1] - a[1]) * q / n; if (TownGround.wetness(x * A, y * A) < 0.6) return false; } return portCharts.every(C => TownHarbor.clearWay(C, a[0] - 0.5, a[1] - 0.6, b[0] - 0.5, b[1] - 0.6)); };
      const P = [at]; for (let i = 0; i < raw.length - 1;) { let j = i + 1; for (let k = Math.min(raw.length - 1, i + 9); k > i + 1; k--) if (free(raw[i], raw[k])) { j = k; break; } const a = raw[i], b = raw[j]; for (const C of portCharts) if (!TownHarbor.clearWay(C, a[0] - 0.5, a[1] - 0.6, b[0] - 0.5, b[1] - 0.6)) { const v = TownHarbor.way(C, a[0] - 0.5, a[1] - 0.6, b[0] - 0.5, b[1] - 0.6); if (v) for (const q of v) P.push([q[0] + 0.5, q[1] + 0.6]); break; } P.push(b); i = j; }
      const fine = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5); for (let q = 1; q <= n; q++) fine.push([a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n]); }
      smoothed(fine); for (let i = 1; i < fine.length - 3; i++) { const q = SeaRoom.open(fine[i][0] - 0.5, fine[i][1] - 0.6, 0.6); fine[i] = [q[0] + 0.5, q[1] + 0.6]; } // (off the shore, until it makes for it)
      return { P: fine, M: w.hit.M, a1: w.hit.a, L, climb: 4200, take: 5200, strict };
    }
    return null;
  }
  // The men who haul a hull up the shore and take it apart
  function wreckers(b, now) {
    const m = SHIP[b.type] || SHIP.sloop, c = Math.cos(b.a), s = Math.sin(b.a), n = m.L > 60 ? 6 : 4; for (let q = 0; q < n; q++) {
      const sd = q & 1 ? 1 : -1, u = ((q >> 1) / ((n >> 1) - 1 || 1) - 0.4) * m.L * 0.8, v = sd * (m.B * 0.5 + 7 + h2(b.id, q, 171) * 4), x = b.x + (c * u - s * v) / A, y = b.y + (s * u + c * v) / A; if (wet(x, y) || TownGround.river(x * A, y * A, 2)) continue;
      stand2.push(() => put(TownFolk.figure((b.id * 13 + q * 29) % 160, 0, 5 + ((Math.floor(now / 300 + q * 0.7)) & 1), '', 'man'), x, y, 0, x > b.x)); heard('hammer', x, y);
    }
  }
  // Hulls keep clear of each other: each is three discs along its keel, and whoever is under way keeps a small offset from its course (the smaller one
  const gives = new Map(), foam = (x, y, f) => { put(splash(f, false), x, y); put(splash((f + 3) % 8, false), x + 0.12, y + 0.1); };
  // the most), that dies away again. Ships alongside, on a slipway or in a fight stay where they are. All that pushes a hull is added up first and then moves
  // it with some weight: where there is no room for everybody (between the shore and other hulls) the pushes cancel out and it lies still. Moved bit by bit, by one neighbour
  // after the other and then by the shore, it was sent to and fro in every frame and trembled
  const pierRoom = (x, y) => { let d = 40; for (const C of portCharts) d = Math.min(d, TownHarbor.works(C, x - 0.5, y - 0.6)); return d / A; }, BANK = [0, 0, 0];
  function bank(x, y, need, pier) { // BANK = which way the shore or the works of a port push a hull, and how hard (0-1, above 1 = it is too near)
    BANK[0] = BANK[1] = BANK[2] = 0; const r = SeaRoom.room(x - 0.5, y - 0.6); if (r < need + 0.4) { const [ax, ay] = SeaRoom.away(x - 0.5, y - 0.6), w = (need + 0.4 - r) / 0.4; BANK[0] = ax * w; BANK[1] = ay * w; }
    if (portCharts.length) { const q = pierRoom(x, y); if (q < pier + 0.3) { const e = 0.15, ax = pierRoom(x + e, y) - pierRoom(x - e, y), ay = pierRoom(x, y + e) - pierRoom(x, y - e), l = Math.hypot(ax, ay), w = (pier + 0.3 - q) / 0.3; if (l > 0.01) { BANK[0] += ax / l * w; BANK[1] += ay / l * w; } } }
    const l = Math.hypot(BANK[0], BANK[1]); if (l > 0.01) { BANK[0] /= l; BANK[1] /= l; BANK[2] = l; }
  }
  const ENDS = [0, 0], atWorks = (x, y) => { for (const C of portCharts) if (TownHarbor.works(C, x / A - 0.5, y / A - 0.6) < 3) return true; return false; };
  function ends(b, x, y, k) { // the whole long hull keeps to the water: does it touch the land or the works of a port here, and which way does it have to go (ENDS)?
    const m = SHIP[b.type] || SHIP.sloop, c = Math.cos(b.a) * k, s = Math.sin(b.a) * k, R = m.L * 0.46, B = m.B * 0.6; ENDS[0] = ENDS[1] = 0; x *= A; y *= A;
    for (const [u, v] of [[R, 0], [R * 0.4, B], [R * 0.4, -B], [-R * 0.5, B], [-R * 0.5, -B], [-R, 0]]) { const dx = u * c - v * s, dy = u * s + v * c; if (TownGround.wetness(x + dx, y + dy) < 0.5 || atWorks(x + dx, y + dy)) { const l = Math.hypot(dx, dy); ENDS[0] -= dx / l; ENDS[1] -= dy / l; } }
    const l = Math.hypot(ENDS[0], ENDS[1]); if (l > 1) { ENDS[0] /= l; ENDS[1] /= l; } return l > 0.01;
  }
  function giveWay(all, now, dt) {
    const B = all.filter(b => b.stage === undefined && !(b.alpha < 0.05));
    for (const b of B) {
      const m = SHIP[b.type] || SHIP.sloop; b.r = (m.B / 2 + (b.wk ? 6 : b.furl ? 4 : 15)) / A; b.l = Math.max(0, (m.L / 2 + 4) / A - b.r); // (much more room than the hull needs: masts and sails must not cross either)
      b.c = Math.cos(b.a); b.s = Math.sin(b.a); b.g = null; if (b.furl || b.bt || b.type === 'barge' || !(b.key || b.wk)) { // (what it had moved aside dies away, it does not go at once)
        const g = b.key && gives.get(b.key); if (g && now - g.t < 1500) { const f = Math.exp(-dt * 1.3); g.x *= f; g.y *= f; g.t = now; b.x += g.x; b.y += g.y; } continue; }
      let g = gives.get(b.key || b.wk); if (!g || now - g.t > 1500) { gives.set(b.key || b.wk, g = { x: 0, y: 0, vx: 0, vy: 0, ex: 0, ey: 0, side: 0, hold: 0, cut: 0, t: now }); let x = b.x, y = b.y; for (let q = 0; q < 9 && ends(b, x, y, 1); q++) { x += ENDS[0] * 0.11; y += ENDS[1] * 0.11; } if (!ends(b, x, y, 1)) { g.x = x - b.x; g.y = y - b.y; } } /* (it has just come into view) */ g.t = now; if (b.h && (b.h.px || b.h.py)) { g.x += b.h.px; g.y += b.h.py; b.h.px = b.h.py = 0; } b.g = g; b.bx = b.x; b.by = b.y; b.x += g.x; b.y += g.y; b.fx = b.fy = 0;
    }
    const near = []; for (let i = 0; i < B.length; i++) { const a = B[i], ra = a.r + a.l + 1.6; for (let j = i + 1; j < B.length; j++) { const b = B[j], far = ra + b.r + b.l; if (Math.abs(a.x - b.x) < far && Math.abs(a.y - b.y) < far && (a.g || b.g) && !(a.bt && b.bt)) near.push(a, b); } } // (only those who may touch at all; they are moved aside by less than 1.6 tiles here)
    for (let i = 0; i < near.length; i += 2) {
      const a = near[i], b = near[i + 1], R = (a.r + b.r) * (a.fl && a.fl === b.fl ? 0.6 : 1), far = R + a.l + b.l; if (Math.abs(a.x - b.x) > far || Math.abs(a.y - b.y) > far) continue;
      let deep = 0, nx = 0, ny = 0; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const dx = b.x + b.c * b.l * v - a.x - a.c * a.l * u, dy = b.y + b.s * b.l * v - a.y - a.s * a.l * u, d = Math.hypot(dx, dy), e = R - d; if (e > 0) { deep = Math.max(deep, e); nx += (d > 0.01 ? dx / d : -a.s) * e; ny += (d > 0.01 ? dy / d : a.c) * e; } } if (!deep) continue; // (all discs that touch count, so that the direction never turns round at once)
      const cx = b.x - a.x, cy = b.y - a.y, cl = Math.hypot(cx, cy), cn = cl > 0.01 ? (cx * nx + cy * ny) / cl : 0; if (cn < 0) { nx -= 2 * cn * cx / cl; ny -= 2 * cn * cy / cl; } const nl = Math.hypot(nx, ny) || 1; nx *= deep / nl; ny *= deep / nl; // (they do not change sides once their middles have passed)
      const wa = a.g ? 1 / (a.l + 0.2) : 0, wb = b.g ? 1 / (b.l + 0.2) : 0; if (b.g) { const e = wb / (wa + wb); b.fx += nx * e; b.fy += ny * e; } if (a.g) { const e = wa / (wa + wb); a.fx -= nx * e; a.fy -= ny * e; }
    }
    const soft = 1 - Math.exp(-dt / 0.16); for (const b of B) if (b.g) {
      const g = b.g; if (((frameNo + (b.id | 0)) & (dt > 0.05 ? 0 : dt > 0.025 ? 1 : 3)) === 0) { const hit = ends(b, b.x, b.y, 1); g.ex = hit ? ENDS[0] : 0; g.ey = hit ? ENDS[1] : 0; g.hold = !hit && ends(b, b.x, b.y, 1.15) ? 1 : 0; } // (each hull looks for the shore at its turn, every fourth frame, oftener at a high speed; between touching it and being well clear of it, it stays as it is)
      if (!b.fx && !b.fy && !g.ex && !g.ey && Math.abs(g.x) + Math.abs(g.y) < 0.004 && !g.vx && !g.vy) { g.x = g.y = 0; b.x = inside(b.bx); b.y = inside(b.by); continue; }
      const back = g.hold ? 0 : 0.45 * clamp(1 - Math.hypot(b.fx, b.fy) / 0.12), out = Math.min(5, 0.25 / (dt || 1)) * (1 - g.cut); /* (at a high speed a frame is long: pushed as hard as ever, each hull overshot the other) */ let vx = b.fx * out - g.x * back, vy = b.fy * out - g.y * back; if (g.ex || g.ey) { const into = vx * g.ex + vy * g.ey; if (into < 0) { vx -= g.ex * into; vy -= g.ey * into; } vx += g.ex * 0.6; vy += g.ey * 0.6; } const need = Math.min(0.45, SeaRoom.room(b.bx - 0.5, b.by - 0.6)), pier = Math.min(b.r, portCharts.length ? pierRoom(b.bx, b.by) : 9); bank(b.x, b.y, need, pier);
      if (BANK[2]) { const [ax, ay, w] = BANK, into = -(vx * ax + vy * ay); // no farther toward the shore: past the other hull along it, always to the same side
        if (into > 0) { const k = into * Math.min(1, w); vx += ax * k; vy += ay * k; if (k > 0.1) { if (!g.side) g.side = vx * -ay + vy * ax < -0.02 ? -1 : vx * -ay + vy * ax > 0.02 ? 1 : (b.id | 0) & 1 ? 1 : -1; vx -= ay * g.side * k * 0.7; vy += ax * g.side * k * 0.7; } } else if (!b.fx && !b.fy) g.side = 0; if (w > 1) { const k = Math.min(0.8, (w - 1) * 0.6); vx += ax * k; vy += ay * k; } } else if (!b.fx && !b.fy) g.side = 0;
      const v = Math.hypot(vx, vy), most = b.wk ? 1 : 0.9; if (v > most) { vx *= most / v; vy *= most / v; }
      const calm = g.ms > 0.02 ? clamp(Math.hypot(g.mx, g.my) / g.ms * 1.6, 0.1, 1) : 1; vx *= calm; vy *= calm; // (wedged in among others it is pushed to and fro and gets nowhere: the less it gets on, the less it moves, until there is a way out again)
      const gx = g.x, gy = g.y; g.vx = (g.vx || 0) + (vx - (g.vx || 0)) * soft; g.vy = (g.vy || 0) + (vy - (g.vy || 0)) * soft; if (Math.abs(g.vx) + Math.abs(g.vy) < 0.002) g.vx = g.vy = 0;
      const was = SeaRoom.room(b.x - 0.5, b.y - 0.6), to = SeaRoom.room(b.x - 0.5 + g.vx * dt, b.y - 0.6 + g.vy * dt); if (to < 0.18 && to < was && to < need) g.vx = g.vy = 0; g.x += g.vx * dt; g.y += g.vy * dt; const d = Math.hypot(g.x, g.y); if (d > 2.4) { g.x *= 2.4 / d; g.y *= 2.4 / d; }
      const end = SeaRoom.room(b.bx - 0.5 + g.x, b.by - 0.6 + g.y), dry = end < 0.05 && end < need, shut = d > 0.1 && (dry || !SeaRoom.clear(b.bx - 0.5, b.by - 0.6, b.bx - 0.5 + g.x, b.by - 0.6 + g.y, 0.15)); // (`clear` alone says yes to a place on land: it asks for no more room than there is at its end)
      g.cut += ((shut ? 1 : 0) - g.cut) * (1 - Math.exp(-dt * (shut ? 4 : 0.7))); if (shut) { const f = Math.exp(-dt * (dry ? 4 : 3 * g.cut * calm)); g.x *= f; g.y *= f; g.vx *= f; g.vy *= f; const r = SeaRoom.room(b.bx - 0.5 + g.x, b.by - 0.6 + g.y); if (r < -0.05 && r < need - 0.1) { const [X, Y] = SeaRoom.reach(b.bx - 0.5, b.by - 0.6, b.bx - 0.5 + g.x, b.by - 0.6 + g.y, 0); g.x = X + 0.5 - b.bx; g.y = Y + 0.6 - b.by; } } // (it sails on with this shift: not over the next headland)
      if (dt) { const mean = 1 - Math.exp(-dt / 0.7), wx = (g.x - gx) / dt, wy = (g.y - gy) / dt; g.mx = (g.mx || 0) + (wx - (g.mx || 0)) * mean; g.my = (g.my || 0) + (wy - (g.my || 0)) * mean; g.ms = (g.ms || 0) + (Math.hypot(wx, wy) - (g.ms || 0)) * mean; }
      b.x = inside(b.bx + g.x); b.y = inside(b.by + g.y);
    }
    if (gives.size > 400) for (const [k, g] of gives) if (now - g.t > 5000) gives.delete(k);
  }
  // ---- a new ship drops into the sea ----
  const plunges = [], bead = (q) => pic('bead' + q, 3, 3, 1, 1, (set) => { set(1, 1, q ? 0xffffff : 0xcfe8f2); if (q > 1) { set(0, 1, 0xe6f4f8); set(1, 2, 0xb8dcea); } }, false);
  function plunge(P, now) { // the hull hits the water: a wall of spray to both sides, drops that fly in arcs and rain down, waves that run out
    const t = (now - P.t0) / 1000, c = Math.cos(P.a), s = Math.sin(P.a); if (t < 0) return; const [x, y] = P.at;
    for (let q = 0; q < 3; q++) { const u = (t - q * 0.32) / 1.9; if (u > 0 && u < 1) { ctx.globalAlpha = 0.8 * (1 - u); put(ring(Math.min(4, Math.floor(u * 5))), x, y); } } // (no wider: they must not run up the shore)
    if (t < 2.6) { ctx.globalAlpha = clamp((2.6 - t) / 1.4) * 0.9; put(froth(Math.floor(now / 170) % 4, Math.max(18, Math.round(P.L * 0.42 / 6) * 6)), x, y); }
    for (let q = 0; q < 10; q++) { const u = (t - (q >> 1) * 0.07) / 0.75, sd = q & 1 ? 1 : -1, k = ((q >> 1) / 4 - 0.5) * P.L * 0.7, o = sd * (P.B * 0.6 + u * 9); if (u <= 0 || u >= 1) continue; ctx.globalAlpha = 1; put(splash(Math.min(7, Math.floor(u * 8)), P.L > 60 && q > 1 && q < 8), x + (c * k - s * o) / A, y + (s * k + c * o * 0.8) / A); }
    const g = 95; for (let q = 0; q < 46; q++) { const T = t - h2(P.id, q, 131) * 0.35, an = h2(P.id, q, 132) * TAU, sp = 0.2 + h2(P.id, q, 133) * 0.75, vz = 45 + h2(P.id, q, 134) * (60 + P.L * 0.4), z = vz * T - g * T * T; if (T <= 0) continue; if (z > 0) { ctx.globalAlpha = 1; put(bead(q % 3), x + (Math.cos(an) * (P.B * 0.5 + sp * T * A)) / A, y + (Math.sin(an) * (P.B * 0.4 + sp * T * A * 0.7)) / A, z); } }
    ctx.globalAlpha = 1;
  }
  // ---- a hull that lies still: the sea laps at it ----
  function lap(b, m, now) {
    if (S < 24) return; const c = Math.cos(b.a), s = Math.sin(b.a), n = m.L > 50 ? 14 : 8, z = Math.max(1, Math.round(Q));
    for (let q = 0; q < n; q++) {
      const u = (now / 2600 + h2(q, b.id | 0, 141)) % 1, e = (q + 0.5) / n * TAU, o = 1 + u * 5, X = Math.cos(e) * (m.L * 0.47 + o), Y = Math.sin(e) * (m.B * 0.5 + o), x = b.x + (c * X - s * Y) / A, y = b.y + (s * X + c * Y) / A; if (!wet(x, y)) continue;
      const w = (3 + h2(q, 3, 142) * 4) * (1 - u * 0.4), tx = -Math.sin(e) * m.L * 0.47, ty = Math.cos(e) * m.B * 0.5, l = Math.hypot(tx, ty) || 1, dx = (c * tx - s * ty) / l, dy = (s * tx + c * ty) / l, al = 0.62 * Math.sin(u * Math.PI); if (!Batch.on) ctx.fillStyle = `rgba(232,246,250,${al.toFixed(2)})`;
      for (let j = 0; j < w; j++) bit(Math.round(CX + x * S + dx * j * Q), Math.round(CY + y * S + dy * j * Q), z, 0xfaf6e8, al);
    }
  }
  // ---- fishing ----
  // A boat sails out, works its nets at the fishing ground, drifting slowly round, and brings the catch home. `crews` = where each one really is: it
  // follows its course at its own pace, so a longer course or another number of boats does not set it somewhere else
  const crews = new Map(), netPic = (r) => pic('net' + r, r * 2 + 4, r + 6, r + 2, (r >> 1) + 3, (set) => { for (let a = 0; a < TAU; a += 0.5 / r) set(r + 2 + Math.cos(a) * r, (r >> 1) + 3 + Math.sin(a) * r * 0.5, 0xf0e6cc, 235); for (let k = -r; k <= r; k += 3) for (let j = -r; j <= r; j++) if (k * k + j * j < r * r) { set(r + 2 + k, (r >> 1) + 3 + j * 0.5, 0xd8ccb0, 150); set(r + 2 + j, (r >> 1) + 3 + k * 0.5, 0xd8ccb0, 150); } }, false);
  const fishPic = (f) => pic('fish' + f, 7, 5, 3, 2, (set) => { for (const [x, y, c] of f ? [[1, 1, 0xe8f2f6], [2, 1, 0xf4fafc], [3, 2, 0xc8dce6], [4, 2, 0x9fbccb], [5, 3, 0xb8cfda], [5, 1, 0xb8cfda]] : [[1, 3, 0xe8f2f6], [2, 3, 0xf4fafc], [3, 2, 0xc8dce6], [4, 2, 0x9fbccb], [5, 1, 0xb8cfda], [5, 3, 0xb8cfda]]) set(x, y, c); }, false);
  // A boat or merchant of a port that has lost its place there is no ship that is suddenly gone: it goes up the shore of its port, or of the next one, and is taken apart like any old ship
  function giveUp(q, c, now) { /* (its port is asked again when it sets out: it may be nobody's any more) */ const o = state.owner[c.y * world.size + c.x]; shipGhosts.push({ sh: { id: q.id || q.k || 0, kind: 'trade', type: q.type || 'boat', nation: o, x: Math.round(q.x - 0.5), y: Math.round(q.y - 0.6), vx: q.x - 0.5, vy: q.y - 0.6, hx: Math.cos(q.a), hy: Math.sin(q.a), vdir: 0, mates: [] }, key: q, lone: true, port: c, t0: now, col: '#' + (q.col || 0).toString(16).padStart(6, '0') }); }
  const portSeeds = new WeakMap(), portSeed = (p) => { let v = portSeeds.get(p.c); if (v === undefined) portSeeds.set(p.c, v = p.seed); return v; }, crewSeen = new WeakMap(); // (the number of a port stays, whatever becomes of its plan: its boats are known by it)
  function boats(p, now, dt, add) {
    const seed = portSeed(p), known = now - (crewSeen.get(p.c) ?? -1e9) < 600; crewSeen.set(p.c, now);
    const c = p.c, open = TownHarbor.ready(c), dock = c.dock || c.lakeDock, R = fishRoutes(c, dock, c.dock ? 9 : 8), nb = Math.min(8, 2 + (c.size / 10 | 0));
    for (let k = 0; k < nb; k++) {
      const r = boatWay(p, R[k % R.length]), len = r.length - 1; if (len < 1) continue; const id = 'f' + seed + '_' + k, T = 44000 + len * 900 + h2(seed, k, 9) * 12000, ph = (now / T + k * 0.37 + h2(seed, k, 10) * 0.2) % 1, at = (w) => { w = clamp(w, 0, len); const i = Math.min(len - 1, w | 0), a = r[i], b = r[i + 1]; return [a[0] + (b[0] - a[0]) * (w - i) + 0.5, a[1] + (b[1] - a[1]) * (w - i) + 0.6]; };
      let to, fish = false; if (ph < 0.3) to = at(ph / 0.3 * len); else if (ph < 0.68) { const e = at(len), o = [e[0] + Math.cos(k * 2.4 + seed) * 1.1, e[1] + Math.sin(k * 2.4 + seed) * 0.8]; if (o[0] > 0.6 && o[1] > 0.6 && o[0] < world.size - 0.6 && o[1] < world.size - 0.6 && TownGround.wetness(o[0] * A, o[1] * A) > 0.8 && portRoom(o[0] - 0.5, o[1] - 0.6) > 40) { e[0] = o[0]; e[1] = o[1]; } const th = (ph - 0.3) * T / 1000 * 0.3, q = [e[0] + Math.cos(th) * 0.55, e[1] + Math.sin(th) * 0.4]; to = TownGround.wetness(q[0] * A, q[1] * A) > 0.8 && portRoom(q[0] - 0.5, q[1] - 0.6) > 26 ? q : at(len - 2 + 2 * Math.cos(th)); fish = true; } else to = at((1 - Math.min(1, (ph - 0.68) / 0.28)) * len);
      let q = crews.get(id); if (!q) { if (!open) continue; /* (no boats before there is a port for them) */ const o = at(0); if (known && Math.hypot(to[0] - o[0], to[1] - o[1]) > 0.8 && seen(to[0], to[1], 1)) continue; /* a new one sets out from its port, it does not come up in the middle of the sea */ crews.set(id, q = { x: to[0], y: to[1], a: h2(k, seed) * TAU, al: 1, v: 0, p, made: known ? now + BOATS : 0 }); /* (a new one is put together beside the pier) */ } q.seen = now; q.p = p; /* (a town gets a new plan now and then: a boat tied to the old one was put on the water by every port in view, and its doubles pushed each other to and fro) */ const dx = to[0] - q.x, dy = to[1] - q.y, d = Math.hypot(dx, dy); if (d > 3 && !waterBetween(world, { x: Math.round(q.x - 0.5), y: Math.round(q.y - 0.6) }, { x: Math.round(to[0] - 0.5), y: Math.round(to[1] - 0.6) })) { if (seen(q.x, q.y, 1)) giveUp(q, c, now); crews.delete(id); continue; } if (q.made > now) { q.col = CLOTH[k]; q.k = k; continue; }
      const v = Math.min(d * 1.6, d > 3 ? 2 : fish ? 0.3 : 1.2); q.v += (v - q.v) * Math.min(1, dt * 2.5); if (d > 0.004) { q.x += dx / d * Math.min(d, q.v * dt); q.y += dy / d * Math.min(d, q.v * dt); if (d > 0.02) q.a += clamp(angleOff(Math.atan2(dy, dx), q.a) * 2.2, -1.5, 1.5) * dt; }
      q.fish = fish && ph > 0.33 && ph < 0.66; q.col = CLOTH[k]; q.k = k;
    }
    for (const [id, q] of crews) { if (q.drawn === now || (q.p !== p && ports.includes(q.p))) continue; if (q.seen !== now) { if (!seen(q.x, q.y, 1)) { if (now - q.seen > 1500) crews.delete(id); continue; } if (now - q.seen > 600) { giveUp(q, q.p.c, now); crews.delete(id); } } q.drawn = now; if (q.made > now) add(q.x, q.y, 'boat', q.col, q.a, false, { furl: true, id: q.k, stage: Math.floor(clamp(1 - (q.made - now) / BOATS) * 7.99) }); else add(q.x, q.y, 'boat', q.col, q.a, false, { v: Math.max(0.3, q.v), id: q.k, wk: id, fish: q.fish, alpha: q.al }); }
  }
  // Merchants of the port's own: each has a berth to itself (no ship of the simulation is given it), lies there, sails out to sea and comes back
  const coasters = new Map(), portSeen = new WeakMap(), ownBerths = (p) => { const L = p.harbor.slots.filter(s => !s.small && TownHarbor.berth(p, s)); if (L.length < 4) return []; const out = []; for (const s of L) if (h2(s.x | 0, s.y | 0, 5) < 0.3 && out.length < Math.min(4, L.length >> 2) && out.every(o => Math.hypot(o.x - s.x, o.y - s.y) > 70)) out.push(s); return out; };
  function traders(p, now, dt, add) {
    const c = p.c; if (!c.dock) return; const known = now - (portSeen.get(c) ?? -1e9) < 600, R = fishRoutes(c, c.dock, 9); portSeen.set(c, now); if (!R.length) return;
    // A berth is known by its place, and that shifts whenever the port grows: a merchant whose berth is gone takes over a new one and sails on (they once faded out at sea)
    const own = ownBerths(p), idOf = (s) => portSeed(p) + '_' + (s.x | 0) + '_' + (s.y | 0), ids = new Set(own.map(idOf)), loose = [...coasters].filter(([id, q]) => q.c === c && !ids.has(id));
    for (const s of own) if (loose.length && !coasters.has(idOf(s))) { let b = 0, bd = 1e9; loose.forEach(([, q], k) => { const d = Math.hypot(q.r[0][0] + 0.5 - s.x / A, q.r[0][1] + 0.6 - s.y / A); if (d < bd) { bd = d; b = k; } }); const [old, q] = loose.splice(b, 1)[0]; coasters.delete(old); q.r = [[s.x / A - 0.5, s.y / A - 0.6], ...q.r.slice(1)]; coasters.set(idOf(s), q); }
    for (const s of own) {
      const id = idOf(s), bx = s.x / A, by = s.y / A; let q = coasters.get(id); const e = q ? q.e : h2(s.x | 0, s.y | 0, 6);
      if (!q) { const r = R[(e * 97 | 0) % R.length], o = r[r.length - 1]; if (known && seen(o[0] + 0.5, o[1] + 0.6, 1)) continue; /* a new one comes in from the sea, but not out of nothing before our eyes */ coasters.set(id, q = { e, r: [[bx - 0.5, by - 0.6], ...r.slice(3)], al: known ? 0 : 1, v: 0, a: s.a, fresh: true, id: (s.x | 0) & 255, type: (s.L > 50 ? ['caravel', 'galleon', 'galleon'] : s.L > 40 ? ['caravel', 'cog', 'caravel'] : ['cog', 'sloop', 'cog'])[(e * 3) | 0], col: CLOTH[(e * 31 | 0) % 6] }); }
      const l = boatWay(p, q.r), len = l.length - 1, go = len * BOAT * 1500 + 4000, rest = 38000 + e * 34000, T = rest + go * 2 + 6000; q.seen = now; q.c = c; if (len < 4) q.t0 = now; // (no way out to sea: it stays at its berth)
      if (q.t0 === undefined) q.t0 = known ? now - rest - go : now - h2(s.x | 0, s.y | 0, 7) * T; // (a new one comes in from the sea)
      const t = (now - q.t0) % T, at = (w) => { w = clamp(w, 0, len); const i = Math.max(0, Math.min(len - 1, w | 0)), a = l[i], b = l[i + 1] || a; return [a[0] + (b[0] - a[0]) * (w - i) + 0.5, a[1] + (b[1] - a[1]) * (w - i) + 0.6]; }, E = at(len);
      let to = [bx, by]; if (t >= rest && t < rest + go) to = at((t - rest) / go * len); else if (t >= rest + go && t < rest + go + 6000) { const th = (t - rest - go) / 6000 * TAU, b = at(len - 2), f = Math.atan2(E[1] - b[1], E[0] - b[0]), k = [E[0] + (Math.sin(th) * Math.cos(f) - (1 - Math.cos(th)) * Math.sin(f)) * 0.8, E[1] + (Math.sin(th) * Math.sin(f) + (1 - Math.cos(th)) * Math.cos(f)) * 0.8]; to = TownGround.wetness(k[0] * A, k[1] * A) > 0.8 ? k : E; } else if (t >= rest) { const w = (1 - (t - rest - go - 6000) / go) * len; to = w < 1 ? to : at(w); }
      if (q.fresh) { q.fresh = false; q.x = to[0]; q.y = to[1]; } const dx = to[0] - q.x, dy = to[1] - q.y, d = Math.hypot(dx, dy), near = t < rest && Math.hypot(bx - q.x, by - q.y) < 0.35; q.moored = near && d < 0.12; q.al = Math.min(1, q.al + dt);
      q.v += (Math.min(d * 1.4, 1.3) - q.v) * Math.min(1, dt * 2); if (d > 0.003) { q.x += dx / d * Math.min(d, q.v * dt); q.y += dy / d * Math.min(d, q.v * dt); }
      const want = near ? (Math.abs(angleOff(s.a, q.a)) < Math.PI / 2 ? s.a : s.a + Math.PI) : Math.atan2(dy, dx); if (near || d > 0.04) q.a += clamp(angleOff(want, q.a) * 2, -1.1, 1.1) * dt;
      add(q.x, q.y, q.type, q.col, q.a, false, { key: q, v: q.moored ? 0 : Math.max(0.3, q.v), id: q.id, furl: q.moored, alpha: q.al });
    }
  }
  function netting(b, now, top) { // the net flies out, sinks under its corks, and comes up again full of fish
    const u = (now / 8200 + h2(b.id, 3, 151)) % 1, s = b.id & 1 ? 1 : -1, nx = b.x - Math.sin(b.a) * s * 0.4, ny = b.y + Math.cos(b.a) * s * 0.3, busy = u < 0.12 || u > 0.6, left = nx < b.x;
    const lerp = (f) => [b.x + (nx - b.x) * f, b.y + (ny - b.y) * f]; stand2.push(() => put(TownFolk.figure((b.id * 37 + 11) % 160, 0, busy ? 5 + (Math.floor(now / 260) & 1) : 4, '', 'man'), b.x - Math.cos(b.a) * 0.06, b.y - Math.sin(b.a) * 0.05, 3, left));
    if (u < 0.1) { const f = u / 0.1, [x, y] = lerp(f); top.push(() => put(netPic(4 + Math.floor(f * 3) * 3), x, y, 9 + Math.sin(f * Math.PI) * 16 - 9 * f)); return; }
    const pull = clamp((u - 0.62) / 0.26), r = 13 * (1 - pull * 0.65), [x, y] = lerp(1 - pull * 0.62);
    if (u < 0.17) { const f = (u - 0.1) / 0.07; ctx.globalAlpha = 1 - f; put(netPic(13), x, y); ctx.globalAlpha = 1; for (let q = 0; q < 12; q++) { const a = q / 12 * TAU, z = f * (1 - f) * (30 + h2(q, b.id, 152) * 26); put(bead(q % 3), x + Math.cos(a) * (r + f * 5) / A, y + Math.sin(a) * (r + f * 5) * 0.5 / A, z); } }
    if (u < 0.9) { for (let q = 0; q < 6; q++) { const f = (q + 0.5) / 6; put(bead(0), b.x + (x - b.x) * f, b.y + (y - b.y) * f, 3 * (1 - f)); } for (let q = 0; q < 10; q++) { const a = q / 10 * TAU; put(pic('cork', 3, 3, 1, 1, (set) => { set(0, 1, 0xc8703a); set(1, 1, 0xf0b070); set(1, 0, 0xe89050); set(2, 1, 0xa85a2c); }, false), x + Math.cos(a) * r / A, y + Math.sin(a) * r * 0.55 / A, Math.sin(now / 500 + q * 1.3) * 0.9); } }
    if (pull > 0.1 && u < 0.93) { ctx.globalAlpha = 0.7; put(froth(Math.floor(now / 170) % 4, 12), x, y); ctx.globalAlpha = 1; for (let q = 0; q < 7; q++) { const f = (now / 620 + h2(q, b.id, 153)) % 1; put(fishPic(Math.floor(now / 110 + q) & 1), x + ((h2(q, b.id, 154) - 0.5) * 16 + (f - 0.5) * 6) / A, y + (h2(q, b.id, 155) - 0.5) * 7 / A, f * (1 - f) * 34); } }
    if (u > 0.88) for (let q = 0; q < 5; q++) { const f = (u - 0.88 - q * 0.012) / 0.06; if (f > 0 && f < 1) top.push(() => put(fishPic(q & 1), x + (b.x - x) * f, y + (b.y - y) * f, 4 + Math.sin(f * Math.PI) * 14)); }
    if (busy) heard('splash', x, y); if (!arid(b.x, b.y)) for (let q = 0; q < (pull > 0 ? 3 : 1); q++) { const a = now / (900 + q * 170) + q * 2.1, f = [0, 1, 2, 3, 2, 1][Math.floor(now / 90 + q * 2) % 6]; top.push(() => put(gull(f), b.x + Math.cos(a) * (0.4 + q * 0.12), b.y + Math.sin(a) * 0.25, 30 + q * 5 + Math.sin(a * 1.7) * 5)); }
  }
  let stand2 = [], ports = [];
  // No hull changes, goes or jumps from one picture to the next: what it looked like before (type, sails, damage, colours) fades out over the new look, and
  // one that is suddenly not there any more sails on for a moment and fades. key -> how it was drawn last
  const looks = new Map(), leaving = [], CHANGE = 900, LINGER = 2200; let looksOf = null;
  function linger(all, now, dt) {
    if (looksOf !== state) { looksOf = state; looks.clear(); leaving.length = 0; } const sunk = new Set(); for (const w of state.wrecks) if (!fighting.has(w.ship)) { sunk.add(w.ship); if (w.key) sunk.add(w.key); for (const m of w.ship.mates || []) sunk.add(m); }
    const go = (L) => { if (L.al > 0.12 && leaving.length < 60) leaving.push({ ...L, t0: now }); };
    for (const b of all) {
      if (!b.key || b.wreck || b.stage !== undefined) continue; const type = SHIP[b.type] ? b.type : 'sloop', sig = type + b.col + b.war + !!b.furl + b.hurt; let L = looks.get(b.key);
      if (L && now - L.t > 1000) L = null; else if (L && Math.hypot(L.x - b.x, L.y - b.y) > Math.max(2.5, (now - L.t) / 1000 * 14)) { /* (in a slow frame a ship under way covers more than that) */ go(L); L = { born: now }; } if (!L) L = {}; else if (L.sig !== undefined && L.sig !== sig) L.old = { pic: L.pic, t: now };
      L.sig = sig; L.pic = (k) => [type, b.col, k, b.war, b.furl, b.hurt]; L.x = b.x; L.y = b.y; L.a = b.a; L.k = b.k; L.v = b.furl ? 0 : b.v || 0; L.t = now; L.turn = lookTurn;
      if (L.born) { const u = clamp((now - L.born) / CHANGE); b.alpha = (b.alpha ?? 1) * u; if (u >= 1) L.born = 0; } L.al = b.alpha ?? 1; if (L.old) { const u = 1 - (now - L.old.t) / CHANGE; if (u > 0) b.was = { u, pic: L.old.pic }; else L.old = null; } looks.set(b.key, L);
    }
    for (const [key, L] of looks) if (L.turn !== lookTurn) { looks.delete(key); if (now - L.t < 1000 && !sunk.has(key)) go(L); } lookTurn++;
    for (let q = leaving.length - 1; q >= 0; q--) { const L = leaving[q], u = (now - L.t0) / LINGER; if (u >= 1 || u < 0) { leaving.splice(q, 1); continue; } L.v *= Math.exp(-dt * 0.4); const X = L.x + Math.cos(L.a) * L.v * dt, Y = L.y + Math.sin(L.a) * L.v * dt; if (TownGround.wetness(X * A, Y * A) > 0.6) { L.x = X; L.y = Y; } ctx.globalAlpha = L.al * (1 - easeFade(u)); put(ship(...L.pic(L.k)), L.x, L.y); } ctx.globalAlpha = 1;
  }
  let lookTurn = 0;
  function ships(now) {
    const dt = clamp((now - shipT) / 1000, 0, 0.35); shipT = now; hullsNew = 0;
    const all = [], used = new Map(); berths(used); trackShips(now); FleetView.arrange(now); for (const sh of state.ships) if (!unborn.has(sh)) { launch(sh, now); if (!unborn.has(sh)) updateShipVisual(sh, now); } const held = [...seaFights.values()].flatMap(F => (F.bt.fleet ? F.bt.sunk.map(q => q.ship).filter(s => s.vx !== undefined && fighting.get(s) === F.bt) : [F.bt.loser])).filter(l => l.dead); for (const l of held) updateShipVisual(l, now); stepFights(now); crowdShips(now);
    const add = (x, y, type, col, a, war, o = {}) => {
      if (!seen(x, y, 3.2)) return; const h = o.key && (hulls.get(o.key) || hulls.set(o.key, { k: -1, px: 0, py: 0, t: 0 }).get(o.key)), st = TAU / HEADS;
      let k = ((Math.round(a / st) % HEADS) + HEADS) % HEADS; if (h) { if (h.k >= 0 && Math.abs(angleOff(a, h.k * st)) < st * 0.75) k = h.k; h.k = k; } // no flicker between two headings
      all.push({ x: inside(x), y: inside(y), type, col, a, k, war, h, dmg: 0, hurt: 0, v: 0, ...o });
    };
    const hides = (sh) => !!(sh.fleet && sh.fleet.hid && shipSpeed(sh) < 0.3); // lying in wait with furled sails
    const fleetHulls = (sh, col, alpha, F, bt, ang, x, y, type, dmg, wound, shown) => { // a ship and its escorts in a battle of fleets: each fires at the enemy hull nearest to it
      const tac = seaTactic(bt, sh); [sh, ...(shown < 0.05 ? [] : sh.mates || [])].forEach((o, q) => {
        const S = FleetView.spot(o, now), foe = S && S.foe, fx = foe ? foe.px ?? foe.vx : 0, lead = o === sh, X = lead ? x : o.px + 0.5, Y = lead ? y : o.py + 0.6, burn = S && S.burn ? clamp(F.p * 3 - 0.2) : 0, d = burn ? Math.max(burn, 0.3) : lead ? dmg : dmg * 0.75;
        add(X, Y, lead ? type : o.type, col, lead || o.hx === undefined ? ang : Math.atan2(o.hy, o.hx), true, { key: o, lead: lead ? undefined : sh, alpha: lead ? alpha : alpha * shown, v: shipSpeed(o), bt, foe: foe || undefined, foeId: foe ? (foe.id ?? hash(Math.round(fx * 3))) : undefined, face: true, reach: 4.6, dmg: d, hurt: wound(d), id: (sh.id || 0) * 5 + q, side: fx + 0.5 < X ? -1 : 1, tac: burn ? 'burning' : tac });
      });
    };
    const one = (sh, col, alpha) => {
      const war = sh.kind !== 'trade', F = fightPicture(sh), bt = F && (F.met || F.bt.fleet) ? F.bt : null, ang = Math.atan2(sh.hy ?? 0, sh.hx ?? 1), x = sh.vx + 0.5, y = sh.vy + 0.6, mv = shipMoves.get(sh) || {}, tied = !!mv.tied, shown = 1 - (mv.hide || 0); alpha = alpha ?? 1;
      const type = war && sh.type === 'galleon' ? 'flag' : sh.type; let dmg = 0; const wound = (d) => (d > 0.72 ? 2 : d > 0.3 ? 1 : 0); if (bt) { const p = F.p, lost = bt.fleet && bt.sunk.find(q => q.ship === sh); dmg = bt.fleet ? (lost && !lost.take ? clamp(p / lost.at) ** 1.7 : p * (seaSide(bt, sh) === bt.win ? 0.25 : 0.4)) : sh === bt.loser ? p : p * 0.45; scars.set(sh, { t: now, d: dmg }); } else { const c = scars.get(sh); if (c && now - c.t < 14000) dmg = c.d * (1 - (now - c.t) / 14000); } // the winner still smokes for a while
      if (bt && bt.fleet) { fleetHulls(sh, col, alpha, F, bt, ang, x, y, type, dmg, wound, shown); return; }
      const side = bt ? (sh === bt.a ? 1 : -1) : 0, foe = bt && (sh === bt.a ? bt.b : bt.a), tac = bt ? (sh === bt.a ? bt.ta : bt.tb) : '', burn = tac === 'fire' ? clamp(F.p * 4 - 0.4) : 0;
      add(x, y, sh.river ? 'barge' : type, col, ang, war, { key: sh, alpha, v: shipSpeed(sh), furl: tied || hides(sh), fl: sh.fleet, bt, foe, foeId: foe && foe.id, dmg, hurt: wound(dmg), id: sh.id || 0, side, tac }); if (shown < 0.05) return; (sh.mates || []).forEach((m, q) => add(m.px + 0.5, m.py + 0.6, m.type, col, m.hx === undefined ? ang : Math.atan2(m.hy, m.hx), war, { key: m, lead: sh, alpha: alpha * shown, v: shipSpeed(m), furl: hides(sh) && shipSpeed(m) < 0.3, fl: sh.fleet, bt, foe: foe && ((foe.mates || [])[q] || foe), foeId: foe && (foe.id || 0) * 5 + q + 1, dmg: q === 0 && burn ? Math.max(burn, 0.3) : dmg * 0.75, hurt: q === 0 && burn ? wound(burn) : wound(dmg * 0.75), id: (sh.id || 0) * 5 + q + 1, side, rear: q > 1, tac: q < 1 && burn ? 'burning' : tac }));
    };
    for (const sh of state.ships) {
      if (unborn.has(sh)) continue; const l = launches.get(sh); if (!l) { one(sh, colOf(sh.nation), easeFade((now - (shipFirst.get(sh) ?? -Infinity)) / SHIP_FADE)); continue; }
      if (l.bank) { const t = now - l.t0, h = l.bank, g = glide(clamp((t - BOATS) / INTO)), at = h.P[0]; if (t >= BOATS + INTO) one(sh, colOf(sh.nation), 1); else if (t < BOATS) add(h.M[0], h.M[1], l.type || 'barge', colOf(sh.nation), h.a1 + Math.PI, !!l.war, { furl: true, id: sh.id, stage: Math.floor(t / BOATS * 7.99), men: true }); else add(h.M[0] + (at[0] - h.M[0]) * g, h.M[1] + (at[1] - h.M[1]) * g, l.type || 'barge', colOf(sh.nation), h.a1 + Math.PI, !!l.war, { furl: true, id: sh.id, men: g < 0.5 }); continue; }
      const u = (now - l.t0) / SLIDE, war = sh.kind !== 'trade'; if (u < 0) { const [X, Y] = slipSpot(l.s, 42), st = 7 + (now - l.t0) / 1000 * STAGES; if (st >= l.from - 0.05) add(X, Y, war && sh.type === 'galleon' ? 'flag' : sh.type, colOf(sh.nation), l.s.a + Math.PI, war, { furl: true, id: sh.id, stage: Math.max(0, Math.floor(st)) }); continue; } if (u >= 1) { one(sh, colOf(sh.nation), 1); continue; } // down the ramp, faster and faster, and slowly out into the water
      const w = u < 0.55 ? 0.62 * (u / 0.55) ** 2 : 0.62 + 0.38 * (1 - (1 - (u - 0.55) / 0.45) ** 2), [x, y] = slide(l.s, w); add(x, y, war && sh.type === 'galleon' ? 'flag' : sh.type, colOf(sh.nation), l.s.a + Math.PI, war, { furl: true, id: sh.id }); if (u > 0.36 && u < 0.8) foam(...slipSpot(l.s, 92), Math.floor((u - 0.36) * 19) % 8);
    }
    for (const l of held) if (fighting.has(l)) one(l, colOf(l.nation), 1); // lost in the simulation, but still fighting here
    const ours = new Set(shipGhosts.map(G => G.yard)); // (old ships that are still on their way to be broken up)
    for (const p of plans) if (p.harbor) p.harbor.slips.forEach((s, k) => { const r = ramp(p.c, k); r.was = now - r.seen < 600; r.seen = now; });
    for (const y of state.yards || []) { // on the slipway
      if (y.slot === undefined || y.dead || ours.has(y) || brokenUp.has(y)) continue; const s = slipOf(y.city, y.slot); if (!s) continue; const r = ramp(y.city, y.slot), u = clamp((state.year - y.start) / y.years), [X, Y] = slipSpot(s, 42); if (y.breaking && u >= 1) continue;
      if (r.busy > now) { if (!y.breaking) { r.id = y.id; r.st = 0; } continue; } // the one before is still on it: this one begins when the ramp is clear
      if (r.id !== y.id) { r.id = y.id; r.st = r.was && !y.breaking ? 0 : (y.breaking ? 1 - u : u) * 7.99; } r.st = y.breaking ? (1 - u) * 7.99 : Math.min(u * 7.99, r.st + dt * STAGES);
      add(X, Y, y.kind === 'war' && y.type === 'galleon' ? 'flag' : y.type, colOf(y.nation), s.a + Math.PI, y.kind === 'war', { furl: true, id: y.id, stage: Math.min(7, Math.floor(r.st)) });
    }
    for (let g = shipGhosts.length - 1; g >= 0; g--) if (!haul(shipGhosts[g], now, add, one)) shipGhosts.splice(g, 1);
    // the port's own craft: moored traders and fishing boats, and boats out at sea (also of a port that has just gone out of view, as long as one of them is to be seen)
    const out = (q) => q.seen > now - 1500 && seen(q.x, q.y, 1), still = new Set(); for (const q of crews.values()) if (q.p && out(q)) still.add(q.p.c); for (const q of coasters.values()) if (q.c && out(q)) still.add(q.c);
    ports = plans.filter(p => p.harbor); for (const c of still) if (!ports.some(p => p.c === c) && state.cities.includes(c) && (c.dock || c.lakeDock)) { const p = TownPlan.peek(c); if (p && p.harbor) ports.push(p); }
    for (const p of ports) {
      const c = p.c;
      for (const s of p.harbor.slots) if (s.small && h2(s.x | 0, s.y | 0) < 0.85) { if (!TownHarbor.berth(p, s)) { s.empty = now; continue; } if (s.empty && now - s.empty < 600) s.made = now + BOATS; s.empty = 0; /* (its jetty has just been finished: it is put together there) */ add(s.x / A, s.y / A, h2(s.x | 0, 3) < 0.3 ? 'barge' : 'boat', CLOTH[(s.x + s.y | 0) % 9], s.a, false, { furl: true, id: s.x | 0, ...(s.made > now ? { stage: Math.floor(clamp(1 - (s.made - now) / BOATS) * 7.99) } : 0) }); }
      boats(p, now, dt, add); traders(p, now, dt, add);
    }
    for (const [id, q] of coasters) if (q.seen !== now) { if (!seen(q.x, q.y, 1)) { if (now - q.seen > 3000) coasters.delete(id); continue; } if (now - q.seen > 600 && q.c) { giveUp(q, q.c, now); coasters.delete(id); } add(q.x, q.y, q.type, q.col, q.a, false, { key: q, v: q.v, alpha: q.al, furl: q.moored }); }
    giveWay(all, now, dt);
    for (const b of all) if (b.furl && b.h) { const f = Math.exp(-dt * 2); b.x += b.h.px *= f; b.y += b.h.py *= f; b.h.ux = b.h.uy = 0; }
    for (const b of all) { // a hull in a battle (or one that nobody knows by name) is eased off any shore it touches; all others do that in `giveWay`, together with everything else that pushes them
      if (b.furl || b.type === 'barge' || b.stage !== undefined || b.g) { if (b.h) { b.h.x = b.x; b.h.y = b.y; b.h.t = now; } continue; }
      const H = b.h; if (!H) { let x = b.x, y = b.y; for (let q = 0; q < 9 && ends(b, x, y, 1); q++) { x += ENDS[0] * 0.11; y += ENDS[1] * 0.11; } if (!ends(b, x, y, 1)) { b.x = x; b.y = y; } continue; }
      if (H.wx === undefined || now - H.t > 1000) { H.px = H.py = H.ux = H.uy = H.wx = H.wy = 0; } const x = b.x + H.px, y = b.y + H.py; if (((frameNo + (b.id | 0)) & 3) === 0) { if (ends(b, x, y, 1)) { H.wx = ENDS[0]; H.wy = ENDS[1]; } else if (!ends(b, x, y, 1.15)) { H.wx = -H.px * 0.5; H.wy = -H.py * 0.5; } else H.wx = H.wy = 0; }
      const k = 1 - Math.exp(-dt * 5); H.ux += (H.wx - H.ux) * k; H.uy += (H.wy - H.uy) * k; const X = H.px + H.ux * dt, Y = H.py + H.uy * dt; if (Math.hypot(X, Y) < 1 && (X * X + Y * Y < H.px * H.px + H.py * H.py || SeaRoom.clear(b.x - 0.5, b.y - 0.6, b.x - 0.5 + X, b.y - 0.6 + Y, 0.2))) { H.px = X; H.py = Y; } else H.ux = H.uy = 0;
      b.x = inside(b.x + H.px); b.y = inside(b.y + H.py); H.x = b.x; H.y = b.y; H.t = now;
    }
    fleet = all.slice(); for (const w of wrecks(now)) all.push(w);
    all.sort((a, b) => a.y - b.y);
    for (const b of all) if (!b.wreck && (b.key || b.wk)) { if (b.furl || b.alpha < 0.6) metAt.set(b.key || b.wk, now); else trail(b, SHIP[b.type] || SHIP.sloop, now); }
    drawWakes(now);
    // All hulls with their smoke, shots, nets and foam reach the screen as one picture, like the people do (each by itself cost a third of a frame with many ships in view). Without a
    // graphics card only when there are many small ones: bringing up a picture of the size of the screen costs as much as about 150 hulls
    const card = SETTINGS.gpu && GpuBatch.state === 'ok'; inOne(() => afloatAll(all, now, dt), card ? all.length > 6 : S < 48 && all.length + plunges.length * 40 + state.wrecks.length * 40 > 150);
  }
  function afloatAll(all, now, dt) {
    for (let k = plunges.length - 1; k >= 0; k--) { if (now - plunges[k].t0 > 3000) plunges.splice(k, 1); else if (seen(...plunges[k].at, 3)) plunge(plunges[k], now); } // the spray of a launch lies under every ship
    linger(all, now, dt);
    const top = []; // powder smoke, shots and hits, over all the ships
    for (const b of all) {
      if (b.wreck) { b.wreck(top); continue; }
      if (b.stage !== undefined) { put(onSlip(SHIP[b.type] ? b.type : 'sloop', b.col, b.k, b.war, b.stage), b.x, b.y, 2); if (b.men && S >= 24) { wreckers(b, now); for (const f of stand2) f(); stand2 = []; } continue; }
      const m = SHIP[b.type] || SHIP.sloop, big = m.L / 116, roll = Math.sin(now / (1500 + big * 900) + b.id) * (0.5 + big * 0.5); if (b.alpha !== undefined && b.alpha < 1) ctx.globalAlpha = Math.max(0.02, b.alpha);
      const calm = !b.bt && b.v < 0.35 && b.type !== 'barge'; let x = b.x, y = b.y, z = roll; if (calm) { z = Math.sin(now / (1150 + big * 700) + b.id * 1.7) * (1.1 + big * 0.5); x += Math.sin(now / (1900 + big * 800) + b.id) * 0.008; if (!(b.alpha < 0.6)) lap(b, m, now); } if (b.bt && b.tac === 'board' && b.foe) boarders(b, m, now, top); if (b.bt && b.foe && b.tac !== 'burning' && Math.hypot((b.foe.px ?? b.foe.vx) + 0.5 - b.x, (b.foe.py ?? b.foe.vy) + 0.6 - b.y) < (b.reach || 3.2)) { const F = b.foe, q = broadside(b, m, now, top); salvos.set(b.key, { t: now, m, b: { id: b.id, type: b.type, a: b.a, x: b.x, y: b.y, side: b.side, face: b.face, war: b.war, foe: { px: F.px ?? F.vx, py: F.py ?? F.vy, type: F.type } } }); x += q[0]; z += q[1]; }
      if (b.dmg > 0.25) glow(x, y, 20 + b.dmg * 40, 0.35 * b.dmg, now, b.id);
      put(ship(SHIP[b.type] ? b.type : 'sloop', b.col, b.k, b.war, b.furl, b.hurt), x, y, z); if (b.was) { ctx.globalAlpha = clamp(b.was.u * (b.alpha ?? 1)); put(ship(...b.was.pic(b.k)), x, y, z); } ctx.globalAlpha = 1; if (b.fish && S >= 24 && !(b.alpha < 0.6)) netting(b, now, top);
      if (b.men && S >= 24) wreckers(b, now); for (const f of stand2) f(); stand2 = [];
      if (b.dmg > 0.2) blaze(x, y, z, b.a, m, (b.dmg - 0.2) / 0.8, now, b.id, top);
    }
    for (const [k, s] of salvos) if (s.t !== now) { if (now - s.t > 4400 || now < s.t) salvos.delete(k); else if (seen(s.b.x, s.b.y, 3)) broadside(s.b, s.m, now, top, s.t); } // the last shots of a battle that is over
    for (const f of top) f(); ctx.globalAlpha = 1;
  }
  // ---- castles and roofs ----
  const sails = (f) => pic('sails' + f, 50, 50, 25, 25, (set) => { for (let q = 0; q < 4; q++) { const a = (q + f / 8) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); for (let u = 2; u < 22; u += 0.5) { set(25 + c * u, 25 + s * u, 0x5a4028); if (u > 5) for (let v = 1; v < 6; v += 0.5) set(25 + c * u - s * v, 25 + s * u + c * v, Math.floor(u) % 4 === 0 || v > 5 ? 0x8a6a45 : 0xeadfc4); } } rect(set, 24, 24, 3, 3, 0x3a2a1c); });
  const smokers = new WeakMap(), VENT = { tarkiln: [-2, -4, 9], pottery: [10, -5, 15], tearoom: [-11, -8, 21], dairy: [-11, -8, 22], trapper: [-11, -8, 17], herdcamp: [-12, -5, 15], kelpracks: [14, 3, 3] }; // where their smoke comes from: x, y, height
  function roofs(now) {
    for (const p of plans) { const c = p.c; let L = smokers.get(p); if (!L) { L = p.items.filter(i => (i.t === 'house' && i.r[1] > 0.25 && h2(i.sd, 21) < 0.16) || (i.t === 'lm' && ['windmill', 'smithy', 'brewery', 'kiln', 'mint', 'smelter', 'bakery', 'foundry', 'smokehouse', 'sauna', 'longhall', 'tarkiln', 'pottery', 'tearoom', 'dairy', 'trapper', 'herdcamp', 'kelpracks'].includes(i.kind))); smokers.set(p, L); }
      for (const i of L) { if (!TownPlan.shown(c, i) || !seen(i.x / A, i.y / A, 1) || TownPlan.burnt(c, i)) continue; if (i.kind === 'windmill') { put(sails((Math.floor(now / 170) + i.k) % 8), i.x / A, (i.y + 6) / A, 25); continue; } if (i.t === 'lm' && !(S < TOWN_ZOOM ? TownMini.shows(c, i, Homes.WHOLE, Homes.WHOLE) : TownGround.shows(i, Homes.WHOLE, Homes.WHOLE))) continue; /* (no smoke before it is finished, none from a ruin) */ const V = VENT[i.kind], z = V ? V[2] : i.t === 'lm' ? 30 : 24, sx = V ? V[0] / A : 0, sy = V ? V[1] / A + 3 / A : 0; if (p.e.rk === 'flat' && i.t === 'house') continue; for (let k = 0; k < 3; k++) { const u = (now / 4600 + k / 3 + h2(i.x | 0, 3)) % 1; ctx.globalAlpha = 0.5 * (1 - u); put(puffs[Math.min(2, Math.floor(u * 3))](), i.x / A + sx + u * 0.3, (i.y - 3) / A + sy, z + u * 34); } ctx.globalAlpha = 1; }
    }
  }
  // Nobody stands on a wall that is not in the picture (yet): the pictures of towns and castles are painted after the simulation has built them
  function walled(m, X, Y) { const x = X * A, y = Y * A; for (let d = 2; d < 40; d += 5) { let v = 0; if (S >= TOWN_ZOOM) v = TownGround.top(x, y - d); else { const a = Math.floor((x - m.x0) / m.f), b = Math.floor((y - d - m.y0) / m.f); if (a >= 0 && b >= 0 && a < m.W && b < m.H) v = m.z[b * m.W + a]; } if (v >= 22) return true; /* (a wall still going up is lower than that) */ } return false; }
  function garrisons(now) {
    for (const p of plans) { const c = p.c, cs = c.castle; if (!cs || !cs.segs.every(s => TownCastle.left(c, s).on)) continue; /* no garrison before the whole ring stands */ const mini = S < TOWN_ZOOM && TownMini.get(c); if (S < TOWN_ZOOM && !(mini && mini.z)) continue; const g = TownCastle.geo(c), id = state.owner[c.y * world.size + c.x], now2 = colOf(id), worn = (x, y) => (mini ? mini.wears : TownGround.wears(c, x, y)) ?? now2, siege = castleBesieged(state, c); let aim = null;
      if (siege) { let bd = 1e9; for (const k of state.corps) { if (k.nation === id || k.sortie || !state.wars.has(pairKey(k.nation, id))) continue; const d = Math.hypot(k.x - c.x, k.y - c.y); if (d < bd && d < cs.R + 9) { bd = d; aim = [k.vx ?? k.x, k.vy ?? k.y]; } } }
      cs.segs.forEach((s, k) => { if (!s.on || s.hp < s.max * 0.3 || !seen(g.P[k][0] / A, g.P[k][1] / A, 1)) return; const x = g.P[k][0] / A, y = g.P[k][1] / A, j = g.nb[k][0], z = s.type === 'wall' ? TownCastle.H : s.type === 'tower' ? 0 : 38; if (s.type === 'tower' || j === undefined) return; const at = TownCastle.spot(c, k); if (!(mini ? TownMini.shows(c, at, 7, 7) : TownGround.shows(at, 7, 7))) return; const close = aim && Math.hypot(aim[0] - x, aim[1] - y) < 9, n = s.type === 'gate' ? 1 : close ? 4 : 2;
        for (let q = 0; q < n; q++) { const u = s.type === 'gate' ? 0 : 0.5 * (siege ? (q + 0.5) / n : 0.5 + 0.5 * Math.sin(now / 5200 + s.i + q * 3)), X = x + (g.P[j][0] / A - x) * u, Y = y + (g.P[j][1] / A - y) * u; if (!walled(mini, X, Y)) continue; const dl = aim ? aim[0] < X : g.out[k][0] < 0, col = worn(x, y); put(soldier(['bow', 'gun', 'pike', 'bow'][(s.i + q) & 3], col, close ? 2 + (Math.floor(now / 400 + q + s.i) & 1) : siege ? 0 : Math.floor(now / 220 + q) & 1), X, Y, z, dl); if (close) { const v = (now / 1700 + h2(s.i, q)) % 1; if (v < 0.6) shoot(X, Y, aim[0] + (h2(q, s.i, 2) - 0.5) * 2, aim[1] + (h2(q, s.i, 3) - 0.5) * 1.2, z + 10, v / 0.6, 20); } } });
    }
  }
  let late = [];
  function under(now) {
    stood = [];
    view(); plans.length = 0; const N = world.size; for (const c of TownPlan.towns()) if (state.owner[c.y * N + c.x] >= 0 && seen(c.x, c.y, c.village ? 5 : 18)) { const p = TownPlan.peek(c); if (p) plans.push(p); }
    if (S >= TOWN_ZOOM) { safeDraw(sea, now); safeDraw(animals, now); } safeDraw(Settlers.trail, S >= TOWN_ZOOM ? 5 : 4); safeDraw(Bridges.draw, now, plans, { worker, stand }); safeDraw(Traffic.step, now); safeDraw(() => TownFolk.draw(now, plans, tools)); safeDraw(Settlers.draw, now, plans, tools); late2 = []; safeDraw(drills, now); safeDraw(caravans, now); safeDraw(pontoons, now);  safeDraw(camps, now); safeDraw(fallen, now); late = []; safeDraw((t) => { late = armies(t); }, now); safeDraw((t) => HouseFire.under(t, plans, tools), now);
  }
  function inOne(fn, many) { if (many) Batch.begin(W, H); safeDraw(fn); Batch.end(); } // all pictures `fn` puts down reach the screen as one (a handful is quicker one by one)
  function over(now) { view(); inOne(() => { safeDraw(drawStood); stood = []; safeDraw(roofs, now); safeDraw(garrisons, now); HouseFire.over(now, tools); }, stood.length > 60 || HouseFire.burning.length > 2); stood = []; safeDraw(ships, now); inOne(() => { for (const f of late) f(); for (const f of late2) f(); }, late.length + late2.length > 40); late = []; late2 = []; ctx.globalAlpha = 1; safeDraw(fires, now); safeDraw(effects, now); if (S >= TOWN_ZOOM) safeDraw(birds, now); }
  function far(now) { view(); plans.length = 0; for (const c of state.cities) if (state.owner[c.y * world.size + c.x] >= 0 && seen(c.x, c.y, 18) && TownMini.get(c)) { const p = TownPlan.peek(c); if (p) plans.push(p); } safeDraw(ships, now); safeDraw((t) => { HouseFire.under(t, plans, { ...tools, stand: put }); HouseFire.over(t, tools, true); fires(t, true); }, now); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; } // LOD 3: ships only
  // LOD 3: what lives in the fields is the same as close up (men, engines, camps, the dead, homecomings), step by step and man by man. Before this it had armies of its
  // own, which looked different and were still on their way home when close up everybody had long been there
  function field(now) {
    view(); stood = []; plans.length = 0; figK = Math.max(1, FIG * clamp(S / 7, 0.4, 1) / Q); bigK = 1 + (figK - 1) * 0.22; thin = clamp((S / 18) ** 1.4, 0.12, 1);
    try {
      safeDraw(pontoons, now); K = bigK; safeDraw(camps, now); K = figK; safeDraw(fallen, now); late = []; safeDraw((t) => { late = armies(t); }, now); K = 1;
      inOne(() => safeDraw(drawStood), stood.length > 60); stood = []; K = bigK; for (const f of late) f(); late = []; K = 1; ctx.globalAlpha = 1; safeDraw(effects, now);
    } finally { K = figK = bigK = thin = 1; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; }
  }
  const isHome = (f) => { const g = goers.get(f); return !!g && !f.fell && !homing.some(h => h.of === f); }; // (seen close up its men have come home already)
  return { under, over, far, field, isHome, get fleet() { return fleet; }, sails, pics, lineOf, setOut, encamped, raised };
})();
