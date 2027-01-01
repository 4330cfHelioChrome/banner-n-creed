// ---------- Pix3D: a tiny software 3D renderer that paints pixel art ----------
// Used by the town view (LOD 5, townview.js) for buildings, castle walls, piers, ships and machines. The view is the one of
// old bird's-eye city maps: the ground plan keeps its shape and heights go straight up the picture, so
//   screen x = x,   screen y = y - z     (x, y, z in art pixels; TOWN_ART of them make one map tile)
// and of two points on the same screen pixel the higher one is nearer to the viewer: the depth buffer simply keeps z.
// Every flat face has one brightness (light from the upper left) and a texture function (u, v) -> 0xRRGGBB, so roofs get
// tiles, walls get windows and timber frames. Nothing here reads or changes the simulation, and it never uses Math.random.
const Pix3D = (() => {
  let W = 0, H = 0, C = null, Z = null, I = null, who = 0, OX = 0, OY = 0; // (I: whose each pixel is, see morph.js; `own` says who paints now)
  const own = (id) => { who = id; }; // the picture drawn into: colour (canvas order ABGR), depth, its top-left corner
  // Something long and flat (a pier, a slipway) grows from one end to the other: fn(x, y) = how far along each of its pixels lies, 0-1 (in the bits morph.js reads as its order)
  function rank(id, x0, y0, x1, y1, fn) { if (!I) return; for (let y = Math.max(0, Math.floor(y0 - OY)); y < Math.min(H, y1 - OY); y++) for (let x = Math.max(0, Math.floor(x0 - OX)); x < Math.min(W, x1 - OX); x++) { const i = y * W + x; if (I[i] === id) I[i] = id | Math.max(1, Math.min(255, Math.round(fn(x + OX, y + OY) * 255))) << 16; } }
  function target(w, h, ox, oy, c, z, i = null) { I = i; W = w; H = h; OX = ox; OY = oy; C = c || new Uint32Array(w * h); Z = z || new Float32Array(w * h); if (!c) Z.fill(-1e9); return { w, h, c: C, z: Z }; }
  const h2 = (x, y, s = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const pack = (c, b) => { // 0xRRGGBB times brightness b
    const r = Math.min(255, ((c >> 16) & 255) * b) | 0, g = Math.min(255, ((c >> 8) & 255) * b) | 0, l = Math.min(255, (c & 255) * b) | 0;
    return (0xff000000 | (l << 16) | (g << 8) | r) >>> 0;
  };
  const mul = (c, b) => ((Math.min(255, ((c >> 16) & 255) * b) | 0) << 16) | ((Math.min(255, ((c >> 8) & 255) * b) | 0) << 8) | (Math.min(255, (c & 255) * b) | 0);
  const mix = (a, b, t) => ((((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t | 0) << 16) | ((((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t | 0) << 8) | ((a & 255) * (1 - t) + (b & 255) * t | 0);
  const hex = (s) => parseInt(s.slice(1), 16);
  // Broken buildings: while `wreck` runs, everything that is drawn comes out as a ruin of itself. Walls stand in short pieces as high as o.high(x, y)
  // says, with some thickness, roofs only where the walls below still reach them; o.col ages the colours (-1: nothing here; o.base, o.panes: the colour of the walls and of glass). `plan` draws nothing and only notes the
  // ground plan: parts = boxes {f, x0, y0, x1, y1, z0, z1} and round ones {f, cx, cy, r, z0, z1}, roofs = saddle roofs, cones and domes,
  // posts = [foot, head] of what stands on thin legs, heaps = mounds of rock (o.plants: the trees and bushes of the place are drawn after all). o.fresh: it is not broken but not finished yet
  let brk = null;
  function wreck(o, fn) { const b = brk; brk = Object.assign(o, { parts: [], roofs: [], posts: [], heaps: [], up: 0, free: false }); try { fn(); } finally { brk = b; } return o; }
  const plan = (fn) => wreck({ plan: true }, fn), mode = () => brk;
  const whole = (fn) => { const b = brk, was = b && b.free; if (b) b.free = true; try { fn(); } finally { if (b) b.free = was; } }; // (inside `wreck`: this one is not cut off)
  const shade = (t, u, v) => (typeof t === 'function' ? t(u, v) : t);
  // A flat convex face: v = [[x, y, z, u, v], ...]; tex = colour or function; lit = extra brightness
  function poly(v, tex, lit = 1) {
    if (brk && brk.plan) return; const a = v[0], b = v[1], c = v[2], n = v.length, cut = brk && !brk.free ? brk.high : null, age = brk && brk.col;
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const nl = Math.hypot(nx, ny, nz); if (nl < 1e-6) return;
    if (ny + nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    if ((ny + nz) / nl < 0.03) return; // seen edge-on
    const br = (0.5 + 0.56 * Math.max(0, (nx * -0.5 + ny * 0.3 + nz * 0.81) / nl)) * lit;
    const ax = a[0] - OX, ay = a[1] - a[2] - OY, e1x = b[0] - a[0], e1y = b[1] - b[2] - a[1] + a[2], e2x = c[0] - a[0], e2y = c[1] - c[2] - a[1] + a[2], det = e1x * e2y - e2x * e1y;
    if (Math.abs(det) < 1e-6) return;
    const gr = (i) => { const p = (b[i] || 0) - (a[i] || 0), q = (c[i] || 0) - (a[i] || 0), gx = (p * e2y - q * e1y) / det, gy = (q * e1x - p * e2x) / det; return [gx, gy, (a[i] || 0) - gx * ax - gy * ay]; };
    const zg = gr(2), fn = typeof tex === 'function', ug = fn ? gr(3) : null, vg = fn ? gr(4) : null, flat = fn ? 0 : pack(tex, br);
    let y0 = 1e9, y1 = -1e9;
    for (const p of v) { const y = p[1] - p[2] - OY; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    y0 = Math.max(0, Math.ceil(y0 - 0.5)); y1 = Math.min(H - 1, Math.floor(y1 - 0.5));
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5; let x0 = 1e9, x1 = -1e9;
      for (let k = 0; k < n; k++) {
        const p = v[k], q = v[(k + 1) % n], py = p[1] - p[2] - OY, qy = q[1] - q[2] - OY;
        if ((py <= yc) === (qy <= yc)) continue;
        const x = p[0] - OX + (yc - py) * (q[0] - p[0]) / (qy - py); if (x < x0) x0 = x; if (x > x1) x1 = x;
      }
      const X0 = Math.max(0, Math.ceil(x0 - 0.5)), X1 = Math.min(W - 1, Math.ceil(x1 - 0.5) - 1);
      let i = y * W + X0, z = zg[0] * (X0 + 0.5) + zg[1] * yc + zg[2];
      for (let x = X0; x <= X1; x++, i++, z += zg[0]) {
        if (z < Z[i]) continue; if (cut && z > 1.6 && z > cut(x + OX, y + OY + z)) continue;
        if (age) { let c0 = fn ? tex(ug[0] * (x + 0.5) + ug[1] * yc + ug[2], vg[0] * (x + 0.5) + vg[1] * yc + vg[2]) : tex; if (c0 < 0) continue; c0 = age(c0, x + OX, y + OY + z, z); if (c0 < 0) continue; C[i] = pack(c0, br); }
        else if (fn) { const c0 = tex(ug[0] * (x + 0.5) + ug[1] * yc + ug[2], vg[0] * (x + 0.5) + vg[1] * yc + vg[2]); if (c0 < 0) continue; C[i] = pack(c0, br); } else C[i] = flat;
        Z[i] = z; if (I) I[i] = who;
      }
    }
  }
  function dot(x, y, z, col, r = 1) { // a small upright pixel square
    if (brk) { if (brk.plan || (!brk.free && z > 1.6 && z > brk.high(x, y))) return; if (brk.col) { col = brk.col(col, x, y, z); if (col < 0) return; } }
    const X = Math.round(x - OX - r / 2), Y = Math.round(y - z - OY - r / 2), p = pack(col, 1);
    for (let j = 0; j < r; j++) for (let k = 0; k < r; k++) { const a = X + k, b = Y + j; if (a < 0 || b < 0 || a >= W || b >= H) continue; const i = b * W + a; if (z + 0.5 >= Z[i]) { C[i] = p; Z[i] = z + 0.5; if (I) I[i] = who; } }
  }
  // One pixel lying on the ground (bare earth, moss): it gets no outline (alpha 254 marks it), and things standing on it keep theirs
  function flat(x, y, col) { if (brk && brk.plan) return; const X = Math.floor(x - OX), Y = Math.floor(y - OY); if (X < 0 || Y < 0 || X >= W || Y >= H) return; const i = Y * W + X; if (Z[i] > 0.05) return; C[i] = (pack(col, 1) & 0xffffff | 0xfe000000) >>> 0; Z[i] = 0.05; if (I) I[i] = who; }
  // Smooth noise 0-1 with lumps of about c pixels
  function soft(x, y, c, s) { x /= c; y /= c; const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (h2(X, Y, s) * (1 - u) + h2(X + 1, Y, s) * u) * (1 - v) + (h2(X, Y + 1, s) * (1 - u) + h2(X + 1, Y + 1, s) * u) * v; }
  function ground(x, y, z) { const X = Math.round(x - OX - 0.5), Y = Math.round(y - z - OY - 0.5); if (X < 0 || Y < 0 || X >= W || Y >= H) return; const i = Y * W + X; if (Math.abs(Z[i] - z - 0.5) < 0.01 && C[i]) C[i] = (C[i] & 0xffffff | 0xfe000000) >>> 0; }
  // A heap: high(x, y) = its height over the ground at a place, col(x, y, light) -> colour; x0..y1 = where to look
  // (bare: it is part of the ground, like a drift of sand or snow, and gets no dark edge)
  function mound(x0, y0, x1, y1, high, col, bare = false) {
    if (brk && !brk.free) { if (!brk.plan) whole(() => mound(x0, y0, x1, y1, high, col, bare)); return; } // (a heap stays a heap)
    for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) { const h = high(x, y); if (h < 0.4) continue; const light = Math.max(-0.24, Math.min(0.16, (high(x + 1.5, y + 1.5) - high(x - 1.5, y - 1.5)) * 0.07)), c = col(x, y, light, h); for (let z = Math.max(0, h - 3); z < h; z++) { dot(x, y, z, c); if (bare) ground(x, y, z); } dot(x, y, h, c); if (bare) ground(x, y, h); }
  }
  function line(a, b, col, r = 1) { // a beam, rope or pole between two points
    if (brk && brk.plan) { if (b[2] - a[2] > 5 && a[2] < 10 && Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) brk.posts.push([a, b]); return; }
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - b[2] - a[1] + a[2]))));
    for (let k = 0; k <= n; k++) { const t = k / n; dot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, col, r); }
  }
  // A ready-made upright picture {w, h, c (ABGR), ax, ay = foot} standing at (x, y, z)
  function stamp(sp, x, y, z = 0, flip = false) { // (sp.ord: a plant, it grows from its foot outward: morph.js)
    if (brk && brk.plan && !brk.plants) return;
    const X = Math.round(x - OX) - sp.ax, Y = Math.round(y - z - OY) - sp.ay;
    if (X >= W || Y >= H || X + sp.w <= 0 || Y + sp.h <= 0) return;
    for (let j = 0; j < sp.h; j++) {
      const b = Y + j; if (b < 0 || b >= H) continue;
      const zz = z + (sp.ay - j);
      for (let k = 0; k < sp.w; k++) { const q = j * sp.w + (flip ? sp.w - 1 - k : k), v = sp.c[q]; if (!v) continue; const a = X + k; if (a < 0 || a >= W) continue; const i = b * W + a; if (zz >= Z[i]) { C[i] = v; Z[i] = zz; if (I) I[i] = sp.ord ? who | sp.ord[q] << 16 : who; } }
    }
  }
  // Go over what has been painted on a turned piece of ground (w x d, no higher than h): fn(colour, x, z, y) -> colour, by the foot of each pixel
  function weather(f, w, d, h, fn) {
    const r = Math.hypot(w, d) / 2 + 3, hw = w / 2 + 2, hd = d / 2 + 2;
    for (let j = Math.max(0, Math.floor(f.y - r - h - OY)); j < Math.min(H, f.y + r - OY); j++) for (let k = Math.max(0, Math.floor(f.x - r - OX)); k < Math.min(W, f.x + r - OX); k++) {
      const i = j * W + k, z = Z[i]; if (!C[i] || z < 0) continue; const x = k + OX - f.x, y = j + OY + z - f.y; if (Math.abs(x * f.c + y * f.s) > hw || Math.abs(-x * f.s + y * f.c) > hd) continue; C[i] = fn(C[i], k + OX, Math.round(z), Math.round(y + f.y));
    }
  }
  // Dark outline round everything, and a darker line where something near stands before something further back
  function outline(w = W, h = H, c = C, z = Z, src = c.slice(), y0 = 0, y1 = h) { // (src = the picture before, y0..y1 = only these rows)
    const dark = (v, f) => (0xff000000 | (((v >>> 16) & 255) * f << 16) | (((v >>> 8) & 255) * f << 8) | ((v & 255) * f)) >>> 0;
    for (let y = y0, i = y0 * w; y < y1; y++) for (let x = 0; x < w; x++, i++) {
      let v = src[i]; const l = x > 0 ? i - 1 : i, r = x < w - 1 ? i + 1 : i, u = y > 0 ? i - w : i, d = y < h - 1 ? i + w : i;
      if (v === 0 || v >>> 24 === 254) { const s = (k) => (src[k] >>> 24 === 254 ? 0 : src[k]), o = s(u) || s(d) || s(l) || s(r); if (o) c[i] = dark(o, 0.3); continue; }
      const m = z[i] + 5;
      if ((src[l] && z[l] > m) || (src[r] && z[r] > m) || (src[d] && z[d] > m) || (src[u] && z[u] > m + 2)) c[i] = dark(v, 0.62);
    }
  }
  // ---- solids. f = frame {x, y, a}: a turned, shifted ground plan; local +y is the front ----
  const frame = (x, y, a = 0) => ({ x, y, c: Math.cos(a), s: Math.sin(a), a });
  // A frame can be tilted (f.tilt = [pitch cos, sin, roll cos, sin, depth]): bow down, over to one side and lower, as a sinking ship is
  const pt = (f, x, y, z, u, v) => { // (f.k = everything on it smaller)
    if (f.k) { x *= f.k; y *= f.k; z *= f.k; }
    const t = f.tilt; if (t) { const y1 = y * t[2] - z * t[3], z1 = y * t[3] + z * t[2]; y = y1; z = z1 * t[0] - x * t[1] - t[4]; x = x * t[0] + z1 * t[1]; }
    return [f.x + x * f.c - y * f.s, f.y + x * f.s + y * f.c, z, u, v];
  };
  const side = (t, k) => (Array.isArray(t) ? t[k] : t);
  // A broken wall along one side of a part (local x or y), t thick, in pieces about 2 px long: from z0 up to z1(u) or as far as it still stands
  function run(f, x0, y0, x1, y1, t, z0, z1, tex) {
    const ax = Math.abs(x1 - x0) > Math.abs(y1 - y0), l = ax ? x1 - x0 : y1 - y0, m = Math.max(1, Math.round(l / 2.1));
    for (let q = 0; q < m; q++) {
      const a = l * q / m, b = l * (q + 1) / m, c = (a + b) / 2, p = ax ? pt(f, x0 + c, y0 + t / 2, 0) : pt(f, x0 + t / 2, y0 + c, 0), h = Math.min(z1(c), brk.high(p[0], p[1])); if (h < z0 + 0.8) continue;
      let k = shade(tex, c, Math.max(0, h - z0 - 1)); k = brk.panes.has(k) || (k & 255) + ((k >> 8) & 255) + (k >> 16) < 190 ? brk.base : mul(k, 1.12); const e = mul(k, 0.86), o = (u, v) => shade(tex, u + a, v);
      whole(() => block(f, ax ? x0 + a : x0, ax ? y0 : y0 + a, ax ? x0 + b : x0 + t, ax ? y0 + t : y0 + b, z0, h, ax ? [o, e, o, e] : [e, (u, v) => shade(tex, u + l - b, v), e, o], k));
    }
  }
  function wreckBox(f, x0, y0, x1, y1, z0, z1, wall, top) {
    const w = x1 - x0, d = y1 - y0, low = Math.min(w, d), all = () => z1;
    if (brk.plan) { if (low >= 4.5 && wall !== null && z1 - z0 > 2.5) brk.parts.push({ f, x0, y0, x1, y1, z0, z1 }); else if (Math.max(w, d) < 4.5 && z1 - z0 > 5 && z0 < 10) { const p = pt(f, (x0 + x1) / 2, (y0 + y1) / 2, z0); brk.posts.push([p, [p[0], p[1], z1]]); } return; }
    if (brk.fresh && z0 < 1 && z1 < 6 && w * d < 45) return; // (goods, benches and the like come when the house is finished)
    if (wall === null) { if (z1 < 2 + brk.up) whole(() => block(f, x0, y0, x1, y1, z0, z1, null, top)); return; }
    if (top !== undefined && top !== null && z1 - z0 < 9.4 && z0 < 1 && w * d > 100 && brk.big) { whole(() => block(f, x0, y0, x1, y1, z0, z1, wall, top)); brk.up = z1; return; } // a platform with everything else on it
    if (low < 4.5) { if (w > 7) run(f, x0, y0, x1, y1, d, z0, all, side(wall, 0)); else if (d > 7) run(f, x0, y0, x1, y1, w, z0, all, side(wall, 1)); else { const p = pt(f, (x0 + x1) / 2, (y0 + y1) / 2, 0), h = Math.min(z1, brk.high(p[0], p[1])); if (h > z0 + 0.6) whole(() => block(f, x0, y0, x1, y1, z0, h, wall, top ?? mul(shade(side(wall, 0), 0.5, 0.5), 1.1))); } return; }
    if (z0 <= brk.up + 0.5) { brk.parts.push({ f, x0, y0, x1, y1, z0, z1 }); if (z1 - z0 > 2.5) whole(() => block(f, x0, y0, x1, y1, z0, z0 + 0.4, null, brk.floor)); }
    run(f, x0, y0, x1, y0 + 1.5, 1.5, z0, all, side(wall, 2)); run(f, x0, y0, x0 + 1.5, y1, 1.5, z0, all, side(wall, 3)); run(f, x1 - 1.5, y0, x1, y1, 1.5, z0, all, side(wall, 1)); run(f, x0, y1 - 1.5, x1, y1, 1.5, z0, all, side(wall, 0));
    if (top !== undefined && top !== null) poly([pt(f, x0, y0, z1, 0, 0), pt(f, x1, y0, z1, w, 0), pt(f, x1, y1, z1, w, d), pt(f, x0, y1, z1, 0, d)], top);
  }
  function wreckDrum(f, cx, cy, r0, r1, n, z0, z1, tex, top) {
    const st = 2 * Math.PI / n, P = (r, k, z, u, v) => pt(f, cx + r * Math.cos(k * st), cy + r * Math.sin(k * st), z, u, v), part = { f, cx, cy, r: r0, z0, z1 };
    const heap = r1 < 0.5 && z0 < 1, roof = r1 < r0 * 0.8 && z0 >= 1; // (a cone on the ground is a mound of rock, one cut off at the top a kiln or a chimney)
    if (brk.plan) { if (heap) { if (r0 >= 3) brk.heaps.push(part); } else if (roof) { if (r0 >= 3) brk.roofs.push({ f, cx, cy, r: r0, z0, rise: z1 - z0 }); } else if (z1 - z0 > (r0 >= 3 ? 2.5 : 10)) brk.parts.push(part); return true; }
    if (heap) { whole(() => drum(f, cx, cy, r0, r1, n, z0, z1, tex, top)); return true; } if (roof || z1 - z0 < 3) return false; // (a cone: cut off like any roof; a rim or basin: as it is)
    if (brk.fresh && z0 < 1 && z1 < 6 && r0 < 3.4) return true;
    const mid = pt(f, cx, cy, 0), lift = 1.35; if (r0 < 2.6) { const h = Math.min(z1, brk.high(mid[0], mid[1]) * lift); if (h > z0 + 0.6) whole(() => drum(f, cx, cy, r0, r0 + (r1 - r0) * (h - z0) / (z1 - z0), n, z0, h, tex, top ?? mul(shade(tex, 0.5, 0.5), 1.1))); return true; }
    if (z0 <= brk.up + 0.5) { brk.parts.push(part); const ring = []; for (let k = 0; k < n; k++) ring.push(P(r0, k, z0 + 0.4, r0 * Math.cos(k * st), r0 * Math.sin(k * st))); whole(() => poly(ring, brk.floor)); }
    const cuts = Math.max(1, Math.round(2 * r0 * Math.sin(st / 2) / 2.6)), sg = 2 * r0 * Math.sin(st / 2) / cuts;
    whole(() => { for (let q = 0; q < n * cuts; q++) { // round walls stand longer than straight ones
      const a = q / cuts, b = (q + 1) / cuts, p = P(r0 - 0.7, (a + b) / 2, 0), h = Math.min(z1, (brk.high(p[0], p[1]) - brk.up) * lift + brk.up); if (h < z0 + 0.8) continue;
      const R0 = r0 + (r1 - r0) * (h - z0) / (z1 - z0), k = mul(shade(tex, (q + 0.5) * sg, h - z0 - 1), 1.12), e = mul(k, 0.86), l = h - z0, i = 1.4, u = q * sg;
      poly([P(r0, a, z0, u, 0), P(r0, b, z0, u + sg, 0), P(R0, b, h, u + sg, l), P(R0, a, h, u, l)], tex); poly([P(r0 - i, a, z0, u, 0), P(r0 - i, b, z0, u + sg, 0), P(R0 - i, b, h, u + sg, l), P(R0 - i, a, h, u, l)], (x, y) => mul(shade(tex, x, y), 0.85));
      poly([P(R0, a, h), P(R0, b, h), P(R0 - i, b, h), P(R0 - i, a, h)], k); for (const s of [a, b]) poly([P(r0, s, z0), P(R0, s, h), P(R0 - i, s, h), P(r0 - i, s, z0)], e);
    } });
    if (top !== undefined && top !== null) { const ring = []; for (let k = 0; k < n; k++) ring.push(P(r1, k, z1, r1 * Math.cos(k * st), r1 * Math.sin(k * st))); poly(ring, top); } return true;
  }
  const box = (f, x0, y0, x1, y1, z0, z1, wall, top) => (brk && !brk.free ? wreckBox : block)(f, x0, y0, x1, y1, z0, z1, wall, top);
  function block(f, x0, y0, x1, y1, z0, z1, wall, top) { // wall: one texture or [front, right, back, left]
    const w = x1 - x0, d = y1 - y0, h = z1 - z0;
    if (wall !== null) {
      poly([pt(f, x0, y1, z0, 0, 0), pt(f, x1, y1, z0, w, 0), pt(f, x1, y1, z1, w, h), pt(f, x0, y1, z1, 0, h)], side(wall, 0));
      poly([pt(f, x1, y1, z0, 0, 0), pt(f, x1, y0, z0, d, 0), pt(f, x1, y0, z1, d, h), pt(f, x1, y1, z1, 0, h)], side(wall, 1));
      poly([pt(f, x1, y0, z0, 0, 0), pt(f, x0, y0, z0, w, 0), pt(f, x0, y0, z1, w, h), pt(f, x1, y0, z1, 0, h)], side(wall, 2));
      poly([pt(f, x0, y0, z0, 0, 0), pt(f, x0, y1, z0, d, 0), pt(f, x0, y1, z1, d, h), pt(f, x0, y0, z1, 0, h)], side(wall, 3));
    }
    if (top !== undefined && top !== null) poly([pt(f, x0, y0, z1, 0, 0), pt(f, x1, y0, z1, w, 0), pt(f, x1, y1, z1, w, d), pt(f, x0, y1, z1, 0, d)], top);
  }
  function gable(f, x0, y0, x1, y1, z0, rise, over, roof, gab) { // saddle roof, ridge along local x
    const m = (y0 + y1) / 2, w = x1 - x0 + 2 * over, hw = (y1 - y0) / 2, dz = rise * over / hw, sl = Math.hypot(hw + over, rise + dz), X0 = x0 - over, X1 = x1 + over;
    if (brk && brk.plan) { brk.roofs.push({ f, x0, y0, x1, y1, z0, rise }); return; }
    poly([pt(f, X0, m, z0 + rise, 0, 0), pt(f, X1, m, z0 + rise, w, 0), pt(f, X1, y1 + over, z0 - dz, w, sl), pt(f, X0, y1 + over, z0 - dz, 0, sl)], roof);
    poly([pt(f, X1, m, z0 + rise, 0, 0), pt(f, X0, m, z0 + rise, w, 0), pt(f, X0, y0 - over, z0 - dz, w, sl), pt(f, X1, y0 - over, z0 - dz, 0, sl)], roof);
    if (brk && !brk.free) { const e = (c) => z0 + rise * (1 - Math.abs(c - hw) / hw); run(f, x0, y0, x0 + 1.5, y1, 1.5, z0, e, gab); run(f, x1 - 1.5, y0, x1, y1, 1.5, z0, e, gab); return; } // the gables stand when the roof is gone
    poly([pt(f, x0, y0, z0, 0, 0), pt(f, x0, y1, z0, 2 * hw, 0), pt(f, x0, m, z0 + rise, hw, rise)], gab);
    poly([pt(f, x1, y1, z0, 0, 0), pt(f, x1, y0, z0, 2 * hw, 0), pt(f, x1, m, z0 + rise, hw, rise)], gab);
  }
  function gableY(f, x0, y0, x1, y1, z0, rise, over, roof, gab) { // saddle roof with its gable to the front (ridge along local y)
    gable({ x: f.x, y: f.y, c: -f.s, s: f.c, a: f.a + Math.PI / 2 }, y0, -x1, y1, -x0, z0, rise, over, roof, gab);
  }
  function hip(f, x0, y0, x1, y1, z0, rise, over, roof, cut = 0) { // hipped roof; cut 0..1 flattens the top (mansard)
    if (brk && brk.plan) { brk.roofs.push({ f, x0, y0, x1, y1, z0, rise, hip: 1 - cut }); return; } x0 -= over; y0 -= over; x1 += over; y1 += over;
    const hw = (y1 - y0) / 2, hx = (x1 - x0) / 2, k = Math.min(hw, hx) * (1 - cut), a = x0 + k, b = x1 - k, p = y0 + k, q = y1 - k, z1 = z0 + rise, sl = Math.hypot(k, rise);
    poly([pt(f, a, q, z1, k, 0), pt(f, b, q, z1, x1 - x0 - k, 0), pt(f, x1, y1, z0, x1 - x0, sl), pt(f, x0, y1, z0, 0, sl)], roof);
    poly([pt(f, b, p, z1, k, 0), pt(f, a, p, z1, x1 - x0 - k, 0), pt(f, x0, y0, z0, x1 - x0, sl), pt(f, x1, y0, z0, 0, sl)], roof);
    poly([pt(f, b, q, z1, k, 0), pt(f, b, p, z1, y1 - y0 - k, 0), pt(f, x1, y0, z0, y1 - y0, sl), pt(f, x1, y1, z0, 0, sl)], roof);
    poly([pt(f, a, p, z1, k, 0), pt(f, a, q, z1, y1 - y0 - k, 0), pt(f, x0, y1, z0, y1 - y0, sl), pt(f, x0, y0, z0, 0, sl)], roof);
    if (cut) poly([pt(f, a, p, z1, 0, 0), pt(f, b, p, z1, b - a, 0), pt(f, b, q, z1, b - a, q - p), pt(f, a, q, z1, 0, q - p)], roof);
  }
  function drum(f, cx, cy, r0, r1, n, z0, z1, tex, top) { // round (n-sided) wall or cone: radius r0 at z0, r1 at z1
    if (brk && !brk.free && wreckDrum(f, cx, cy, r0, r1, n, z0, z1, tex, top)) return;
    const st = 2 * Math.PI / n, sg = 2 * r0 * Math.sin(st / 2), sl = Math.hypot(z1 - z0, r0 - r1), cone = r1 < r0 * 0.8;
    const P = (r, k, z, u, v) => pt(f, cx + r * Math.cos(k * st), cy + r * Math.sin(k * st), z, u, v), ring = [];
    for (let k = 0; k < n; k++) {
      const v0 = cone ? sl : 0, v1 = cone ? 0 : sl;
      if (r1 < 0.05) poly([P(r0, k, z0, k * sg, v0), P(r0, k + 1, z0, (k + 1) * sg, v0), P(0, k, z1, (k + 0.5) * sg, v1)], tex);
      else poly([P(r0, k, z0, k * sg, v0), P(r0, k + 1, z0, (k + 1) * sg, v0), P(r1, k + 1, z1, (k + 1) * sg, v1), P(r1, k, z1, k * sg, v1)], tex);
      if (top !== undefined && top !== null) ring.push(P(r1, k, z1, r1 * Math.cos(k * st), r1 * Math.sin(k * st)));
    }
    if (ring.length) poly(ring, top);
  }
  function dome(f, cx, cy, r, z0, h, tex, bulb = 0) {
    const n = 5; if (brk && brk.plan) { brk.roofs.push({ f, cx, cy, r, z0, rise: h, dome: true }); return; }
    if (brk && !brk.free) { // the dome has come down: pieces of its shell lie in the room below, one still stands on edge
      const p = pt(f, cx, cy, 0); if (brk.high(p[0], p[1]) < z0 + h * 0.4) { if (brk.fresh) return; /* (not built yet) */ const z = brk.up + 0.4, sd = brk.seed | 0, P = (q, a) => { const R = r * 0.86 * Math.cos(a) * (1 + bulb * Math.sin(2 * a)); return pt(f, cx + R * Math.cos(q * Math.PI / 6), cy + R * Math.sin(q * Math.PI / 6), z + h * 0.62 * brk.keep * Math.sin(a), q * r * 0.5, a * r); };
        whole(() => { for (let q = 0; q < 12; q++) { const t = Math.floor((0.1 + h2(q >> 1, 5, sd) * 0.9 + h2(q, 6, sd) * 0.3) * 4); for (let k = 0; k < Math.min(4, t); k++) { const a = k * 0.33, b = a + 0.33; poly([P(q, a), P(q + 1, a), P(q + 1, b), P(q, b)], tex); } } }); return; }
    }
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI / 2, b = (k + 1) / n * Math.PI / 2; drum(f, cx, cy, r * Math.cos(a) * (1 + bulb * Math.sin(2 * a)), r * Math.cos(b) * (1 + bulb * Math.sin(2 * b)), 14, z0 + h * Math.sin(a), z0 + h * Math.sin(b), tex); }
  }
  // ---- textures ----
  const MAT = {
    // Wall: o = {k: kind, base, trim, w: width, fh: storey height, gap: window spacing, door, arch, glass, seed, noWin}
    wall(o) {
      const fh = o.fh || 9, n = Math.max(1, Math.round((o.w - 1) / (o.gap || 6))), cell = o.w / n, sd = o.seed | 0, base = o.base, trim = o.trim, glass = o.glass || 0x31465c, k = o.k, dd = mul(base, 0.86), dl = mul(base, 1.08), mid = o.w / 2;
      const door = o.door || 0, dcol = o.dcol || 0x5a3a22, dh = o.dh || 6;
      return (u, v) => {
        if (v < 0) v = 0;
        const iu = Math.floor(u), iv = Math.floor(v), fl = Math.floor(v / fh), fv = iv - fl * fh, ci = Math.floor(u / cell), cu = u - (ci + 0.5) * cell;
        if (door && v < dh + 1) { const du = Math.abs(u - mid); if (du < door + 1) { if (v < dh && du < door && !(v > dh - 1.5 && du > door - 1)) return (iu & 1) ? dcol : mul(dcol, 0.85); return trim; } }
        if (!o.noWin && fv >= 3 && fv < (o.tall ? fh - 1 : 6) && !(door && fl === 0 && Math.abs(u - mid) < door + 2.5)) {
          const du = Math.abs(cu);
          if (du < 1.4) { if (o.tall && fv >= fh - 2 && du > 0.7) return trim; return h2(ci, fl, sd) < 0.2 ? 0xe8b95a : (cu < 0 && fv === 4 ? mul(glass, 1.7) : glass); }
          if (du < 2.2 && k !== 'log') return h2(ci, 9, sd) < 0.4 && o.shut ? o.shut : trim;
        }
        if (!o.noWin && fv === 2 && Math.abs(cu) < 2.2 && k !== 'sand') return trim;
        if (k === 'timber') {
          if (fv === 0 || iu <= 0 || iu >= o.w - 1) return trim;
          if (Math.abs(u - (ci) * cell) < 0.7 && ci) return trim;
          if (fl > 0 && h2(ci, fl, sd + 5) < 0.4 && Math.abs(Math.abs(cu) - fv * cell / 2 / fh) < 0.6) return trim;
          return h2(iu, iv, sd) < 0.12 ? dd : base;
        }
        if (k === 'brick') { if (iv % 3 === 2) return dd; return (iu + (((iv / 3) | 0) & 1) * 2) % 4 === 0 ? dd : h2(iu >> 2, (iv / 3) | 0, sd) < 0.25 ? dl : base; }
        if (k === 'stone') { const row = (iv / 4) | 0; if (iv % 4 === 3 || (iu + (row & 1) * 3) % 6 === 0) return dd; return h2((iu + (row & 1) * 3) / 6 | 0, row, sd) < 0.3 ? dl : base; }
        if (k === 'log') return iv % 3 === 0 ? mul(base, 0.68) : iv % 3 === 2 ? dl : base;
        if (k === 'plank') return iu % 3 === 0 ? mul(base, 0.76) : base;
        if (fl > 0 && fv === 0) return dd;
        return h2(iu, iv, sd) < 0.1 ? dd : h2(iu >> 1, iv >> 1, sd + 1) < 0.08 ? dl : base;
      };
    },
    roof(k, base, sd = 0) {
      const lo = mul(base, 0.74), dk = mul(base, 0.88), hi = mul(base, 1.18);
      if (k === 'thatch') return (u, v) => { if (v < 1.5) return hi; const r = h2(Math.floor(u), Math.floor(v / 4), sd); return Math.floor(v) % 6 === 5 ? lo : r < 0.3 ? dk : r > 0.8 ? hi : base; };
      if (k === 'flat') return (u, v) => (h2(Math.floor(u / 2), Math.floor(v / 2), sd) < 0.12 ? dk : base);
      if (k === 'snow') return (u, v) => { const r = h2(Math.floor(u / 3), Math.floor(v / 2), sd); return v > 7 && r < 0.45 ? lo : r < 0.25 ? 0xd5e2ee : 0xf4f8fc; };
      if (k === 'metal') return (u, v) => (Math.floor(u) % 4 === 0 ? lo : h2(Math.floor(u / 4), Math.floor(v / 5), sd) < 0.3 ? hi : base);
      return (u, v) => { // tiles and slates in rows
        if (v < 1) return hi;
        const row = Math.floor(v / 3), c = Math.floor((u + (row & 1) * 1.5) / 3);
        if (Math.floor(v) % 3 === 2) return lo;
        const r = h2(c, row, sd); return r < 0.18 ? dk : r > 0.86 ? hi : base;
      };
    },
    planks: (base) => { const d = mul(base, 0.75), l = mul(base, 1.1); return (u, v) => (Math.floor(v) % 3 === 2 ? d : h2(Math.floor(u / 9), Math.floor(v / 3)) < 0.3 ? l : base); },
    slabs: (base, q = 5) => { const d = mul(base, 0.84), l = mul(base, 1.07); return (u, v) => { const a = Math.floor(u), b = Math.floor(v), r = Math.floor(b / q); return b % q === 0 || (a + (r & 1) * (q >> 1)) % q === 0 ? d : h2(Math.floor((a + (r & 1) * (q >> 1)) / q), r) < 0.25 ? l : base; }; },
    stripes: (a, b, q = 2) => (u) => (Math.floor(u / q) & 1 ? a : b),
  };
  return { target, own, rank, weather, poly, dot, flat, ground, mound, soft, line, stamp, outline, frame, pt, box, gable, gableY, hip, drum, dome, wreck, plan, mode, whole, MAT, h2, mul, mix, hex, pack };
})();
