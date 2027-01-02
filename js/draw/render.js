// render.js: everything that draws the world.
// Four levels of detail by zoom. The simulation is the same at every level; closer views only show
// more of what the simulation already decided (the "ant farm" view).
//   1 far      big 4x4 blocks, borders, one marker per city, flags
//   2 mid      single tiles, rivers, cities as dots over a tinted footprint, army dots
//   3 near     houses and roads, varied buildings, trees, harbors with moored ships, ship fleets, soldiers
//   5 town     whole towns, harbours, castles and armies in fine detail (townview.js and the other town*.js files)
//   4 close-up fine pixel ground (fineGround, from LOD 3 on), detailed buildings and ports, villagers,
//              pixel-art trees, soldiers fighting, naval battles
const lodOf = (s) => (s < LOD_AT[2] ? 1 : s < LOD_AT[3] ? 2 : s < LOD_AT[4] ? 3 : s < TOWN_ZOOM ? 4 : 5); // (the player may move the limits: settings.js)
const TREE_ZOOM = 10; // default of SETTINGS.treeZoom: from this zoom on (pixels per tile) the trees are drawn in detail
// Which pictures of the woods a zoom shows: 4 and 3 = the detailed ones, 2 = the same trees very small (8 px per tile). There is no zoom without them: a snow
// field that turned out to be a wood of firs when one came closer was a different country (below 3 px per tile their colour is in the ground: `lowFine`)
const woodLod = (s) => (s >= SETTINGS.treeZoom ? Math.min(4, Math.max(3, lodOf(s))) : s >= TREE_ZOOM ? 3 : 2), woodRes = (l) => (l === 4 ? 32 : l === 3 ? 16 : 8);

const COLORS = {
  [T.DEEP]: '#1f4e79', [T.SHALLOW]: '#3a7ca5', [T.BEACH]: '#e3d5a1', [T.PLAIN]: '#9cc45f',
  [T.FOREST]: '#4a7f3a', [T.DESERT]: '#d9b868', [T.MOUNTAIN]: '#8a8a85', [T.SNOW]: '#f1f4f6',
};

function mixColor(a, b, t) {
  const parse = h => [1, 3, 5].map(k => parseInt(h.substr(k, 2), 16));
  const A = parse(a), B = parse(b);
  return 'rgb(' + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(',') + ')';
}
function mixColorRgb(rgb, hex, t) { // mix an 'rgb(r,g,b)' string with a hex color
  const A = rgb.match(/\d+/g).map(Number), B = [1, 3, 5].map(k => parseInt(hex.substr(k, 2), 16));
  return 'rgb(' + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(',') + ')';
}
// Forest ground gets darker where trees are denser; mountains get brighter with height and snowy near the top
const FOREST_SHADE = Array.from({ length: 8 }, (_, k) => mixColor('#76a850', '#2c6430', k / 7));
const FOREST_BURN = Array.from({ length: 6 }, (_, b) => Array.from({ length: 8 }, (_, k) => mixColorRgb(FOREST_SHADE[k], '#3a2e25', b / 6 * 0.9))); // scorched ground
let mtnLo = 0.7, mtnHi = 1;
const MTN_SHADE = Array.from({ length: 16 }, (_, k) => k < 11
  ? mixColor('#4f4b46', '#9a968c', k / 10) : mixColor('#9a968c', '#f4f6f8', (k - 10) / 5));
const mtnIdx = (i) => Math.max(0, Math.min(15, Math.floor((world.height[i] - mtnLo) / (mtnHi - mtnLo) * 15.99)));

// How much of a forest tile's own tree cover is gone (0 = untouched, 1 = burnt bare). The scorched ground and the number of
// trees both come from this one share, so the trees and the ground recover together.
function burntShare(i) {
  const l = state.loss.get(i);
  return l ? Math.min(1, l / Math.max(25, world.dens[i])) : 0;
}

function tileColorAt(x, y) {
  const size = world.size;
  if (x < 0 || y < 0 || x >= size || y >= size) return null;
  const i = y * size + x, t = world.tiles[y][x];
  if (t === T.FOREST) {
    const b = burntShare(i);
    return b > 0 ? FOREST_BURN[Math.min(5, Math.ceil(b * 5))][world.dens[i] >> 5] : FOREST_SHADE[world.dens[i] >> 5];
  }
  return t === T.MOUNTAIN ? MTN_SHADE[mtnIdx(i)] : COLORS[t];
}

// ---------- small drawing helpers ----------
function tri(cx, topY, halfW, h) { // triangle: apex at (cx, topY), base at topY + h
  ctx.beginPath(); ctx.moveTo(cx, topY); ctx.lineTo(cx + halfW, topY + h); ctx.lineTo(cx - halfW, topY + h); ctx.closePath(); ctx.fill();
}
function disc(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.5 * PX, r), 0, 6.2832); ctx.fill(); }

// ---------- terrain ----------
// Near and close-up views (LOD 3-4): the ground is one picture with FINE_K pixels per tile (fineGround), so tiles are not
// flat squares. Each pixel looks up a tile through a smooth noise warp (borders between kinds of ground wander and fray),
// tiles of the same kind blend into each other by an ordered dither (forest density, mountain height), the land is lit
// from the north-west by its height (hills and ridges instead of a grid of grey squares), and grass, sand and rock get a
// faint mottling. Water next to land gets a pale shore line, and the rivers are drawn into it as smooth bands (riverCourses).
// The per-pixel choices (which tile, how light, river or shore) never change for a map and are worked out once; each year
// only the pixels around tiles whose colour changed (a burnt wood growing back) are painted again. Render-only.
const FINE_K = 8;
const fineGround = { world: null, blocks: null, img: null, px: null, code: null, shade: null, flag: null, cols: null };
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// Smooth value noise over the map (0..1, features 1/freq tiles apart): random values on a lattice, made once, blended smoothly
function noiseGrid(N, freq, seed) {
  const L = Math.ceil(N * freq) + 3, a = new Float32Array(L * L);
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) a[y * L + x] = (hash(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ seed) & 1023) / 1023;
  return { a, L, f: freq };
}
function gridNoise(gd, x, y) { // x, y in tiles, 0..N
  x *= gd.f; y *= gd.f;
  const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), a = gd.a, o = iy * gd.L + ix;
  const p = a[o], q = a[o + 1], m = a[o + gd.L], n = a[o + gd.L + 1];
  return p + (q - p) * u + (m - p) * v + (p - q - m + n) * u * v;
}
// The shape of the land, shared by every zoom: smoothed heights, and on mountains broad ridges on top of them (about 3 and 1.3
// tiles apart, on turned lattices so nothing lines up with the tiles). There is no finer noise in it: mountains are big and smooth.
const landForm = { world: null, hs: null, a: null, b: null };
function landReady() {
  if (landForm.world === world) return;
  const N = world.size, hs = new Float32Array(N * N), sd = (world.seed | 0) ^ 0x2f6b;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let sum = 0, c = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < N && Y < N) { sum += world.height[Y * N + X]; c++; } }
    hs[y * N + x] = sum / c;
  }
  Object.assign(landForm, { world, hs, a: noiseGrid(N * 1.5, 0.34, sd), b: noiseGrid(N * 1.5, 0.78, sd + 5) });
}
function landHeight(x, y) { // bilinear height at tile coordinates (tile centres at +0.5)
  const N = world.size, hs = landForm.hs; x = Math.max(0, Math.min(N - 1.001, x - 0.5)); y = Math.max(0, Math.min(N - 1.001, y - 0.5));
  const ix = x | 0, iy = y | 0, u = x - ix, v = y - iy, o = iy * N + ix;
  return (hs[o] * (1 - u) + hs[o + 1] * u) * (1 - v) + (hs[o + N] * (1 - u) + hs[o + N + 1] * u) * v;
}
function ridgeAt(x, y) { const M = world.size * 0.62; x = Math.max(0, Math.min(world.size, x)); y = Math.max(0, Math.min(world.size, y)); return gridNoise(landForm.a, x * 0.8 + y * 0.6, y * 0.8 - x * 0.6 + M) + gridNoise(landForm.b, x * 0.6 + y * 0.8, y * 0.6 - x * 0.8 + M * 1.3) * 0.3; }
// Light from the north-west on a slope, in percent (before any limit)
const slopeLight = (f, x, y) => -((f(x + 0.3, y) - f(x - 0.3, y)) + (f(x, y + 0.3) - f(x, y - 0.3)));
const mountainLight = (x, y) => Math.max(-26, Math.min(22, slopeLight(landHeight, x, y) * 520 + slopeLight(ridgeAt, x, y) * 80)) * TownGround.flank(x, y);
// Mountains seen from far away: only their big shape (strongly smoothed height), because ridges shrunk to a few pixels look like
// noise. A picture with 4 pixels a tile, empty outside the mountains; it lies over the fine ground and fades out while zooming in.
const FAR_K = 4, farRockAlpha = (s) => Math.max(0, Math.min(1, (14 - s) / 6));
function* buildFarRock() {
  const N = world.size, W = N * FAR_K, fg = fineGround, FW = N * FINE_K, R = 1, rock = MTN_SHADE.map(rgbOfColor), snow = rgbOfColor(COLORS[T.SNOW]);
  let h = Float32Array.from(world.height), q = new Float32Array(N * N);
  for (let pass = 0; pass < 4; pass++) { // box blur along x and y in turn, twice
    const a = pass & 1 ? N : 1, b = pass & 1 ? 1 : N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let m = 0; for (let d = -R; d <= R; d++) m += h[j * b + Math.max(0, Math.min(N - 1, i + d)) * a]; q[j * b + i * a] = m / (2 * R + 1); }
    [h, q] = [q, h];
  }
  const at = (x, y) => { x = Math.max(0, Math.min(N - 1.001, x - 0.5)); y = Math.max(0, Math.min(N - 1.001, y - 0.5)); const X = x | 0, Y = y | 0, u = x - X, v = y - Y, o = Y * N + X; return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + N] * (1 - u) + h[o + N + 1] * u) * v; };
  if (!fg.rockCv || fg.rockCv.width !== W) { fg.rockCv = document.createElement('canvas'); fg.rockCv.width = fg.rockCv.height = W; }
  const c = fg.rockCv.getContext('2d'), img = c.createImageData(W, W), px = fg.rock = new Uint32Array(img.data.buffer);
  for (let y = 0; y < W; y++) for (let x = (y & 15 || (yield), 0); x < W; x++) {
    let kind = 0; for (let k = 0; k < 4; k++) { const p = (y * 2 + (k >> 1)) * FW + x * 2 + (k & 1), g = fg.grp[p]; if (g < T.MOUNTAIN || fg.flag[p]) { kind = 0; break; } kind = g; } if (!kind) continue;
    const fx = (x + 0.5) / FAR_K, fy = (y + 0.5) / FAR_K, m = 1 + Math.round(Math.max(-0.24, Math.min(0.16, slopeLight(at, fx, fy) * 6 * TownGround.flank(fx, fy))) * 25) / 25, t = Math.max(0, Math.min(14.99, (at(fx, fy) - mtnLo) / (mtnHi - mtnLo) * 1.05 * 15)), i = t | 0, u = Math.floor((t - i) * 3) / 3; // small even steps, no dither
    const fk = kind === T.MOUNTAIN ? TownGround.footOf(fx, fy, 0.5) : 0, ft = TownGround.FOOT; // the foot of the mountains: the country around runs into the rock
    const mixFoot = (c, k) => fk > 0 ? c + (ft[k] - c) * fk : c, v = (k) => Math.min(255, mixFoot(kind === T.SNOW ? snow[k] : rock[i][k] + (rock[i + 1][k] - rock[i][k]) * u, k) * m) | 0; px[y * W + x] = packRgb(v(0), v(1), v(2));
  }
  c.putImageData(img, 0, 0);
}
const groundGroup = (t) => (t <= T.SHALLOW ? 0 : t); // deep and shallow sea blend into each other; land kinds keep their own edge
// Flags per pixel: 1 river bank, 2 shallow river edge, 3 river water, 4 the deeper middle of a big river, 5/6 shore foam on water
const FG_BANK = 1, FG_EDGE = 2, FG_WATER = 3, FG_DEEP = 4, FG_SURF = 5, FG_SURF2 = 6;
const FINE_BLOCK = 32;
function* buildFineStatic() { // (yields now and then: the whole takes a second and more, see `groundJob`)
  const N = world.size, K = FINE_K, W = N * K, P = W * W, fg = fineGround, sd = (world.seed | 0) ^ 0x5bd1e995;
  if (!fg.blocks || fg.img.width !== W) { // the picture lies in blocks of FINE_BLOCK x FINE_BLOCK tiles: to change a few pixels of one big canvas the browser copied all 16 MB of it
    fg.blocks = []; for (let k = 0; k < (N / FINE_BLOCK) ** 2; k++) { const cv = document.createElement('canvas'); cv.width = cv.height = FINE_BLOCK * K; fg.blocks.push({ cv, c: cv.getContext('2d') }); }
    fg.img = new ImageData(W, W); fg.px = new Uint32Array(fg.img.data.buffer);
    fg.code = new Uint8Array(P); fg.shade = new Int8Array(P); fg.flag = new Uint8Array(P); fg.grp = new Uint8Array(P); fg.salt = new Uint8Array(P);
  }
  const flag = fg.flag, grp = fg.grp, tiles = world.tiles;
  flag.fill(0); fg.salt.fill(0);
  // the smooth fields (warp, mottling, slope) are sampled every G pixels and blended in between: same look, much less work
  const G = 2, GW = W / G + 1, fw = new Float32Array(GW * GW * 5); landReady(); yield;
  const nA = noiseGrid(N, 1.7, sd), nB = noiseGrid(N, 4.6, sd + 7), nC = noiseGrid(N, 1.7, sd + 3), nD = noiseGrid(N, 4.6, sd + 11), nE = noiseGrid(N, 3.1, sd + 19);
  for (let gy = 0; gy < GW; gy++) for (let gx = (gy & 31 || (yield), 0); gx < GW; gx++) {
    const fx = gx * G / K, fy = gy * G / K, o = (gy * GW + gx) * 5;
    const wx = fx + (gridNoise(nA, fx, fy) - 0.5) * 0.66 + (gridNoise(nB, fx, fy) - 0.5) * 0.22;
    const wy = fy + (gridNoise(nC, fx, fy) - 0.5) * 0.66 + (gridNoise(nD, fx, fy) - 0.5) * 0.22;
    fw[o] = wx - fx; fw[o + 1] = wy - fy;
    fw[o + 2] = gridNoise(nE, fx, fy) - 0.5;
    fw[o + 3] = slopeLight(landHeight, wx, wy) * 260; const h = world.tiles[Math.min(N - 1, fy | 0)][Math.min(N - 1, fx | 0)]; fw[o + 4] = h >= T.MOUNTAIN ? mountainLight(fx, fy) : fw[o + 3];
  }
  const tg = new Uint8Array(N * N), tt = new Uint8Array(N * N), coast = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { tt[y * N + x] = tiles[y][x]; tg[y * N + x] = groundGroup(tiles[y][x]); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { // tiles with both land and water around them (only there is a shore)
    let l = 0, w = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; if (tg[Y * N + X]) l = 1; else w = 1; }
    coast[y * N + x] = l & w;
  }
  Object.assign(fg, { fw, tt, tg }); for (let y = 0; y < N; y += 4) { yield; fineTiles(0, y, N - 1, Math.min(N - 1, y + 3)); }
  for (let py = 0; py < W; py++) for (let px = (py & 63 || (yield), 0); px < W; px++) { // a pale line where the sea meets the land
    const p = py * W + px;
    if (grp[p] !== 0 || !coast[((py / K) | 0) * N + ((px / K) | 0)]) continue;
    let near = 3;
    for (let dy = -2; dy <= 2 && near > 1; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = px + dx, Y = py + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= W || grp[Y * W + X] === 0) continue;
      near = Math.min(near, Math.abs(dx) + Math.abs(dy) <= 1 ? 1 : 2);
    }
    if (near === 1) flag[p] = FG_SURF; else if (near === 2 && ((px + py) & 1)) flag[p] = FG_SURF2;
  }
  yield; for (const c of riverCourses()) { // rivers: bands along the smoothed course, wider downstream
    yield;
    for (let k = 0; k < c.pts.length - 1; k++) {
      const steps = Math.max(2, Math.ceil(Math.hypot(c.pts[k + 1][0] - c.pts[k][0], c.pts[k + 1][1] - c.pts[k][1]) * K * 3));
      for (let j = 0; j < steps; j++) {
        const f = j / steps, pt = routePoint(c.pts, k + f), rad = (c.wd[k] + (c.wd[k + 1] - c.wd[k]) * f) / 2 * K, ext = rad + 1.2;
        const X0 = Math.floor(pt[0] * K - ext), X1 = Math.ceil(pt[0] * K + ext), Y0 = Math.floor(pt[1] * K - ext), Y1 = Math.ceil(pt[1] * K + ext);
        for (let Y = Math.max(0, Y0); Y <= Math.min(W - 1, Y1); Y++) for (let X = Math.max(0, X0); X <= Math.min(W - 1, X1); X++) {
          const p = Y * W + X;
          if (grp[p] === 0) continue; // the river ends where the sea or lake begins
          const d = Math.hypot(X + 0.5 - pt[0] * K, Y + 0.5 - pt[1] * K);
          const cls = d < rad * 0.42 && rad > 2.2 ? FG_DEEP : d < rad - 0.9 ? FG_WATER : d < rad ? FG_EDGE : d < rad + 1.2 ? FG_BANK : 0;
          if (cls > flag[p]) flag[p] = cls;
        }
      }
    }
  }
  // where rivers meet the sea there is no edge: salt = how much of the other water a pixel takes on (1-127; + 128: the deep middle)
  const near = new Map(); eachMouth((x, y, r, salt) => { const R = r * K, e = R * 1.7; for (let Y = Math.max(0, Math.floor(y * K - e)); Y <= Math.min(W - 1, y * K + e); Y++) for (let X = Math.max(0, Math.floor(x * K - e)); X <= Math.min(W - 1, x * K + e); X++) { const p = Y * W + X, d = Math.hypot(X + 0.5 - x * K, Y + 0.5 - y * K) / R; if (d < 1.7 && d < (near.get(p) ?? 9)) { near.set(p, d); const v = grp[p] === 0 ? (1 - salt) * clamp((1.7 - d) / 0.7) : d < 1.3 ? salt : 0; fg.salt[p] = Math.round(v * 127) | (d < 0.42 ? 128 : 0); } } });
  for (const p of near.keys()) if (grp[p] === 0 && (fg.salt[p] & 127) > 14 && near.get(p) < 1.25) flag[p] = 0; // no surf across the mouth
  fg.cols = null;
}
// Which tile each pixel of tiles x0..x1, y0..y1 belongs to, and its shade (also when the land there has changed)
function fineTiles(x0, y0, x1, y1) {
  const N = world.size, K = FINE_K, W = N * K, fg = fineGround, { code, shade, grp, fw, tt, tg } = fg, sd = (world.seed | 0) ^ 0x5bd1e995, G = 2, GW = W / G + 1, bx = [0, 0, 0, 0], by = [0, 0, 0, 0], bw = [0, 0, 0, 0];
  for (let py = y0 * K; py < (y1 + 1) * K; py++) {
    const ty = (py / K) | 0, fy = (py + 0.5) / K, gyf = (py + 0.5) / G, iy = Math.min(GW - 2, gyf | 0), v0 = gyf - iy, brow = (py & 3) * 4;
    for (let px = x0 * K; px < (x1 + 1) * K; px++) {
      const p = py * W + px, tx = (px / K) | 0, fx = (px + 0.5) / K;
      const gxf = (px + 0.5) / G, ix = Math.min(GW - 2, gxf | 0), u0 = gxf - ix, o = (iy * GW + ix) * 5, o2 = o + GW * 5; // the smooth fields here
      const w00 = (1 - u0) * (1 - v0), w10 = u0 * (1 - v0), w01 = (1 - u0) * v0, w11 = u0 * v0;
      const f0 = fw[o] * w00 + fw[o + 5] * w10 + fw[o2] * w01 + fw[o2 + 5] * w11, f1 = fw[o + 1] * w00 + fw[o + 6] * w10 + fw[o2 + 1] * w01 + fw[o2 + 6] * w11;
      // keep the warped spot within half a tile of this tile, so the chosen tile is this one or a neighbour
      const wx = Math.max(tx - 0.49, Math.min(tx + 1.49, fx + f0)), wy = Math.max(ty - 0.49, Math.min(ty + 1.49, fy + f1));
      let nx = Math.max(0, Math.min(N - 1, Math.floor(wx))), ny = Math.max(0, Math.min(N - 1, Math.floor(wy))), t = tt[ny * N + nx], g = tg[ny * N + nx];
      // Two tiles of the same kind that touch only at a corner (the other two tiles there are of another kind) looked like
      // blocks sticking out: the gap between them is filled with a band along their diagonal, of a random width per corner
      // and a slightly ragged edge, so they join like one patch. Where both diagonals pair up, a hash picks the one that joins.
      const kx = Math.round(wx), ky = Math.round(wy);
      if (kx > 0 && ky > 0 && kx < N && ky < N) {
        const a = tg[(ky - 1) * N + kx - 1], b = tg[(ky - 1) * N + kx], c = tg[ky * N + kx - 1], d = tg[ky * N + kx];
        const ad = a === d && b !== a && c !== a, bc = b === c && a !== b && d !== b;
        if (ad || bc) {
          const hc = hash(Math.imul(kx, 92821) ^ Math.imul(ky, 68917) ^ sd), main = ad && bc ? hc >>> 31 : ad ? 0 : 1;
          const ex = wx - kx, ey = wy - ky, pd = Math.abs(main === 0 ? ex - ey : ex + ey) * 0.7071, along = (main === 0 ? ex + ey : ex - ey) * 0.7071;
          const wdt = 0.3 + ((hc >>> 8) & 255) / 255 * 0.3 + (((hash(p ^ sd) >>> 4) & 3) - 1.5) * 0.025;
          if (pd < wdt && Math.abs(along) < 0.9) {
            if (main === 0) { nx = along < 0 ? kx - 1 : kx; ny = along < 0 ? ky - 1 : ky; } else { nx = along > 0 ? kx : kx - 1; ny = along > 0 ? ky - 1 : ky; }
            t = tt[ny * N + nx]; g = tg[ny * N + nx];
          }
        }
      }
      // the four nearest tile centres of the same kind share the pixel by an ordered dither
      const cx = Math.floor(wx - 0.5), cy = Math.floor(wy - 0.5), u = wx - 0.5 - cx, v = wy - 0.5 - cy;
      let tot = 0;
      for (let k = 0; k < 4; k++) {
        const X = cx + (k & 1), Y = cy + (k >> 1);
        bx[k] = X; by[k] = Y;
        bw[k] = X < 0 || Y < 0 || X >= N || Y >= N || tg[Y * N + X] !== g ? 0 : ((k & 1) ? u : 1 - u) * ((k >> 1) ? v : 1 - v);
        tot += bw[k];
      }
      let sx = nx, sy = ny;
      if (tot > 0) {
        let thr = (BAYER4[brow + (px & 3)] + 0.5) / 16 * tot;
        for (let k = 0; k < 4; k++) { if (bw[k] <= 0) continue; sx = bx[k]; sy = by[k]; thr -= bw[k]; if (thr < 0) break; }
      }
      code[p] = (sy - ty + 1) * 3 + (sx - tx + 1);
      grp[p] = g;
      let sh = (fw[o + 2] * w00 + fw[o + 7] * w10 + fw[o2 + 2] * w01 + fw[o2 + 7] * w11) * (g === 0 ? 3 : g >= T.MOUNTAIN ? 4 : 9); // mottling
      if (g !== 0) {
        const q = g >= T.MOUNTAIN ? 4 : 3; sh += fw[o + q] * w00 + fw[o + 5 + q] * w10 + fw[o2 + q] * w01 + fw[o2 + 5 + q] * w11; // lit from the north-west
        const hh = hash(p ^ sd);
        if ((hh & 63) === 0) sh += (hh & 64) ? 7 : -7; // a pebble or a bright blade here and there
      }
      sh = Math.max(-30, Math.min(30, sh));
      shade[p] = Math.floor(sh / 4 + BAYER4[brow + (px & 3)] / 16) * 4; // steps of 4%, dithered between them
    }
  }
}
// The course of every river, in tile units: a chain of tile centres from the source down to the sea, a lake or the river it joins, pulled smooth with a
// little meander, and a width per point. Every river has a breadth of its own (`own`) and grows with the water it carries, most of all below a river that
// joins it. A side river ends in the middle of the drawn main river, some way downstream, so that it runs into it in a bend; two rivers of different
// valleys whose tiles touch get a short channel between them. Cached per world (render-only: the simulation knows river tiles only).
const RIVER_MIN = 0.2, RIVER_MAX = 1.12; // (wider than that and the roads and houses on the next tile would stand in the water)
const MOUTH_MAX = 1.6, SALT_UP = 2.4; // widest mouth, and how far up the river its water is brackish (tiles)
// How salty the water is u tiles outside (negative: up the river from) the last point of course c: 0 = river, 1 = sea
const saltAt = (c, u) => { const v = clamp((u + SALT_UP) / (SALT_UP + c.far)); return v * v * (3 - 2 * v); };
// The water of the mouths and the last stretch before them: fn(x, y, half width (tiles), salt), close enough for discs
function eachMouth(fn) { for (const c of riverCourses()) { if (!c.tail) continue; const n = c.pts.length - 1; for (let u = Math.min(n, SALT_UP); u > 0; u -= 0.05) { const k = Math.min(n - 1, Math.floor(n - u)), f = n - u - k, q = routePoint(c.pts, n - u); fn(q[0], q[1], (c.wd[k] + (c.wd[k + 1] - c.wd[k]) * f) / 2, saltAt(c, -u), c); } for (const [x, y, r, u] of c.tail) fn(x, y, r, saltAt(c, u), c); } }
let riverCache = null, riverCacheWorld = null, riverTan = null;
function riverCourses() {
  if (riverCacheWorld === world) return riverCache;
  const N = world.size, down = world.riverDown, flow = world.riverFlow, rv = world.river, list = world.riverList, up = new Int32Array(N * N).fill(-1), at = (j) => [(j % N) + 0.5, ((j / N) | 0) + 0.5];
  let fmin = Infinity;
  for (const i of list) { fmin = Math.min(fmin, flow[i]); const d = down[i]; if (d >= 0 && rv[d] && (up[d] < 0 || flow[i] > flow[up[d]])) up[d] = i; } // the main branch upstream
  const out = [], tan = new Float32Array(N * N * 2), of = new Map(), heads = []; // of: river tile -> [course, index of its point]
  for (const i0 of list) if (up[i0] < 0) { let i = i0; const chain = [i0]; while (rv[i] && down[i] >= 0) { const d = down[i]; chain.push(d); if (!rv[d] || up[d] !== i) break; i = d; } if (chain.length > 1) heads.push(chain); }
  const ends = (c) => c[c.length - 1], lay = (chain) => {
    const n = chain.length, end = ends(chain), into = rv[end] ? of.get(end) : null, h0 = hash(chain[0]) & 255; let pts = chain.map(at);
    if (into) { // the place where it comes in: on the drawn main river, a little below the tile it drains to
      const [m, k] = into, l = m.pts.length - 1; pts[n - 1] = routePoint(m.pts, Math.min(l, k + Math.min(0.75, (l - k) / 2)));
    }
    for (let it = 0; it < 2; it++) pts = pts.map((q, k) => k === 0 || k === n - 1 ? q : [(pts[k - 1][0] + 2 * q[0] + pts[k + 1][0]) / 4, (pts[k - 1][1] + 2 * q[1] + pts[k + 1][1]) / 4]);
    pts = pts.map((q, k) => {
      if (k === 0 || k >= n - 2) return q;
      const dx = pts[k + 1][0] - pts[k - 1][0], dy = pts[k + 1][1] - pts[k - 1][1], l = Math.hypot(dx, dy) || 1, wob = Math.sin(k * 0.7 + h0 / 40) * 0.1;
      return [q[0] - dy / l * wob, q[1] + dx / l * wob];
    });
    const own = 0.5 + (hash(chain[0] ^ 0x51ed27) >>> 8 & 255) / 255 * 1.1, most = into ? into[0].wd[into[1]] * 0.82 : RIVER_MAX;
    let wd = chain.map((j, k) => Math.max(RIVER_MIN, Math.min(most, (0.25 + 0.17 * Math.log2(Math.max(1, flow[rv[j] && !(into && k === n - 1) ? j : chain[k - 1]] / fmin))) * own * (k < 3 ? 0.6 + k * 0.13 : 1)))); // (thin at its spring)
    for (let it = 0; it < 2; it++) wd = wd.map((w, k) => k === 0 || k === n - 1 ? w : (wd[k - 1] + 2 * w + wd[k + 1]) / 4);
    for (let k = Math.max(0, n - 3); k < n; k++) wd[k] = Math.min(into ? into[0].wd[into[1]] : RIVER_MAX, wd[k] * (1 + (k - n + 4) * (n > 4 ? 0.1 : 0))); // its mouth is wider
    const c = { pts, wd, tiles: chain, tail: null }; if (!rv[end] && n > 2) { // it opens like a funnel into the sea, and its water runs on there for a while (`tail`)
      for (let k = Math.max(1, n - 4); k < n; k++) wd[k] = Math.min(MOUTH_MAX, wd[k] * [1.08, 1.22, 1.5, 2][k - n + 4]);
      const e = pts[n - 1], b = pts[n - 2], l = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1, r = wd[n - 1] / 2, far = 0.9 + r * 2.4; c.tail = []; for (let u = 0; u <= far; u += 0.05) c.tail.push([e[0] + (e[0] - b[0]) / l * u, e[1] + (e[1] - b[1]) / l * u, r * (1 + u * 0.4), u]); c.far = far; c.pond = world.waterSize[world.waterComp[end]] < 30; /* (a pool is no sea: no brackish water) */
    }
    for (let k = 0; k < n - 1; k++) { // the way the river runs at each of its tiles (bridges lie across it)
      const a = pts[Math.max(0, k - 1)], b = pts[k + 1]; tan[chain[k] * 2] = b[0] - a[0]; tan[chain[k] * 2 + 1] = b[1] - a[1]; of.set(chain[k], [c, k]);
    }
    out.push(c);
  };
  for (let todo = heads; todo.length;) { const wait = todo.filter(c => rv[ends(c)] && !of.has(ends(c))); for (const c of todo) if (!rv[ends(c)] || of.has(ends(c))) lay(c); if (wait.length === todo.length) break; todo = wait.filter(c => !of.has(c[0])); } // main rivers first
  const way = (c, k) => { const l = []; let i = c.tiles[k]; while (i >= 0 && l.length < 8) { l.push(i); if (!rv[i]) break; i = down[i]; } return l; }, linked = new Set();
  for (const i of list) for (const j of [i + 1, i + N]) { // two rivers side by side, which do not meet of themselves within a few tiles
    if (!rv[j] || (j === i + 1 && j % N === 0)) continue; let a = of.get(i), b = of.get(j); if (!a || !b || a[0] === b[0]) continue; const w1 = way(...a); if (way(...b).some(t => rv[t] && w1.includes(t))) continue;
    const id = out.indexOf(a[0]) * 1000 + out.indexOf(b[0]); if (linked.has(id)) continue; linked.add(id); if (world.height[i] < world.height[j]) [a, b] = [b, a];
    const p = a[0].pts[a[1]], q = routePoint(b[0].pts, Math.min(b[0].pts.length - 1, b[1] + 0.6)), w = Math.max(RIVER_MIN, Math.min(a[0].wd[a[1]], b[0].wd[b[1]]) * 0.8); out.push({ pts: [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], q], wd: [w, w * 0.9, w], tiles: [a[0].tiles[a[1]], b[0].tiles[b[1]]] });
  }
  riverCache = out; riverCacheWorld = world; riverTan = tan;
  return out;
}
// Is this spot (tile units) on a drawn river or its bank? Trees and grass tufts stay off the water.
function onRiver(x, y) {
  const fg = fineGround, W = world.size * FINE_K, X = (x * FINE_K) | 0, Y = (y * FINE_K) | 0;
  if (fg.world !== world || X < 0 || Y < 0 || X >= W || Y >= W) return false;
  const f = fg.flag[Y * W + X];
  return f >= FG_BANK && f <= FG_DEEP;
}
// The colour of one pixel of the fine ground from its tile's colour (packed) and its shade and flag
function finePixel(p, c) {
  const f = fineGround.flag[p], salt = fineGround.salt[p];
  if (salt & 127 && (f >= FG_EDGE && f <= FG_DEEP || fineGround.grp[p] === 0)) { // river and sea run into each other
    const v = (salt & 127) / 127, sea = fineGround.grp[p] === 0, own = f === FG_DEEP ? 0xff9a6c33 : f === FG_EDGE ? 0xffc29b62 : f === FG_WATER ? 0xffae7e3e : c, to = sea ? (salt & 128 ? 0xff9a6c33 : 0xffae7e3e) : 0xffa57c3a, silt = v * (1 - v) * 0.7, W = world.size * FINE_K, u = clamp(v + ((BAYER4[((p / W) & 3) * 4 + (p & 3)] + 0.5) / 16 - 0.5) * 0.16);
    const z = (k, m) => { const a = (own >>> k) & 255, b = (to >>> k) & 255, q = a + (b - a) * u; return (q + (m - q) * silt) | 0; }; return packRgb(z(0, 0x74), z(8, 0x9c), z(16, 0x8c));
  }
  if (f === FG_WATER) return 0xffae7e3e; // #3e7eae
  if (f === FG_DEEP) return 0xff9a6c33; // #336c9a
  if (f === FG_EDGE) return 0xffc29b62; // #629bc2
  let r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255; if (fineGround.grp[p] === T.MOUNTAIN) { const W = world.size * FINE_K, x = p % W, y = (p / W) | 0, k = TownGround.footOf((x + 0.5) / FINE_K, (y + 0.5) / FINE_K, (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16), F = TownGround.FOOT; if (k > 0) { r += (F[0] - r) * k; g += (F[1] - g) * k; b += (F[2] - b) * k; } }
  const m = 100 + fineGround.shade[p];
  r = r * m / 100; g = g * m / 100; b = b * m / 100;
  if (f === FG_BANK) { r = r * 0.6 + 34; g = g * 0.6 + 28; b = b * 0.6 + 16; } // muddy bank
  else if (f === FG_SURF) { r = r * 0.55 + 100; g = g * 0.55 + 112; b = b * 0.55 + 112; }
  else if (f === FG_SURF2) { r = r * 0.8 + 40; g = g * 0.8 + 48; b = b * 0.8 + 50; }
  return packRgb(Math.min(255, r) | 0, Math.min(255, g) | 0, Math.min(255, b) | 0);
}
// Paint the fine ground pixels of tiles x0..x1, y0..y1 (inclusive) from the tile colours
const FARM_AT = [1.5, 2.5, 4.5, 1.5, 6.5, 4.5, 2.5, 6.5, 4.5, 4.5];
// The colours of the nations lie strongly over the far map and fade evenly toward the town view, so no level looks like another country
const tintAt = (s) => clamp(0.36 - 0.29 * (Math.log(s / 3) / Math.log(12)), 0.07, 0.36);
function paintFine(cols, x0, y0, x1, y1) {
  const N = world.size, K = FINE_K, W = N * K, fg = fineGround, code = fg.code, px = fg.px;
  for (let py = y0 * K; py < (y1 + 1) * K; py++) {
    const ty = (py / K) | 0; let lastTx = -1, f = null;
    for (let qx = x0 * K; qx < (x1 + 1) * K; qx++) {
      const p = py * W + qx, cd = code[p];
      px[p] = finePixel(p, cols[(ty + ((cd / 3) | 0) - 1) * N + ((qx / K) | 0) + (cd % 3) - 1]);
      const tx = (qx / K) | 0; if (tx !== lastTx) { lastTx = tx; f = fg.farm[ty * N + tx] ? Farm.near(tx, ty) : null; }
      if (f) { let R = 0, G = 0, B = 0, n = 0; for (let k = 0; k < 5; k++) { const v = Farm.onMeadow(Farm.pixel(f, qx * 8 + FARM_AT[k * 2], py * 8 + FARM_AT[k * 2 + 1], 0.5, 0.5, false), px[p] >>> 0); if (v) { R += v & 255; G += (v >>> 8) & 255; B += (v >>> 16) & 255; n++; } } if (n > 2) px[p] = (0xff000000 | (B / n) << 16 | (G / n) << 8 | (R / n)) | 0; } // the mean of what the town view shows there
    }
  }
}
// A copy with 2 x 2 pixels a tile for the far views: the mean colours of tiles x0..x1, y0..y1, with the trees that stand there
function lowFine(x0, y0, x1, y1) {
  const N = world.size, W = N * FINE_K, L = N * 2, px = fineGround.px, lo = fineGround.lo, rock = fineGround.rock, dirty = terrainCache.dirty;
  if (dirty) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) dirty[y * N + x] = 1; // the far picture takes it over next year
  for (let y = y0 * 2; y < (y1 + 1) * 2; y++) for (let x = x0 * 2; x < (x1 + 1) * 2; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = rock[((y * 4 + j) >> 1) * N * FAR_K + ((x * 4 + i) >> 1)] || px[(y * 4 + j) * W + x * 4 + i]; r += v & 255; g += (v >>> 8) & 255; b += (v >>> 16) & 255; } r >>= 4; g >>= 4; b >>= 4; const c = TownGround.canopy((x + 0.5) / 2, (y + 0.5) / 2); if (c) { const a = c[3]; r += (c[0] - r) * a; g += (c[1] - g) * a; b += (c[2] - b) * a; } lo[y * L + x] = packRgb(r | 0, g | 0, b | 0); }
}
// The fields: tiles that became farmland or stopped being it are painted again, a few milliseconds per call
function fineFarms(ms) {
  const N = world.size, fg = fineGround, farms = TownPlan.farmland(), t0 = performance.now();
  if (fg.farms !== farms) {
    const old = fg.farms, todo = fg.todo; fg.farms = farms; const mark = (i) => { const x = i % N, y = (i / N) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < N && Y < N) todo.add(Y * N + X); } };
    for (const [i, f] of farms) { const o = old && old.get(i); if (!o || o.seed !== f.seed || o.ind !== f.ind || o.wet !== f.wet) mark(i); } if (old) for (const i of old.keys()) if (!farms.has(i)) mark(i);
    fg.farm.fill(0); for (const i of farms.keys()) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) fg.farm[i + b * N + a] = 1;
  }
  if (fg.farmAge !== TownPlan.farmAge) { fg.farmAge = TownPlan.farmAge; for (const [i, f] of farms) { const q = f.q ?? 16; if ((fg.farmQ.get(i) ?? 16) !== q) { fg.farmQ.set(i, q); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (farms.has(i + b * N + a)) fg.todo.add(i + b * N + a); /* (a field reaches beyond the tile it goes by) */ } } } // fields that come or go
  if (!fg.todo.size) return true;
  Farm.fresh(); const X0 = cam.x - canvas.width / 2 / cam.scale, X1 = cam.x + canvas.width / 2 / cam.scale, Y0 = cam.y - canvas.height / 2 / cam.scale, Y1 = cam.y + canvas.height / 2 / cam.scale, done = []; let shown = 0;
  for (const seen of [true, false]) for (const i of fg.todo) { // what is on screen first, the rest a little at a time
    const x = i % N, y = (i / N) | 0; if (seen && (x < X0 - 1 || x > X1 || y < Y0 - 1 || y > Y1)) continue; if (performance.now() - t0 > (seen ? ms : ms > 15 ? ms : 2)) { if (seen) shown++; break; }
    fg.todo.delete(i); paintFine(fg.cols, x, y, x, y); lowFine(x, y, x, y); done.push(i);
  }
  showFine(done);
  return !fg.todo.size || (!shown && ms <= 15);
}
// The fine ground of a new world, made piece by piece: all at once it stopped the page for one to two seconds (six on a slow machine). `fg.world` is set when it is whole
let groundJob = null;
function* buildGround() {
  const N = world.size, fg = fineGround; fg.world = null; ensureTerrainCache(); const cols = terrainCache.cols, types = world.eco ? world.eco.types : 0; // (the colours and the kinds of land of one and the same moment: what changes meanwhile is painted afterwards)
  yield* TownGround.prepare(); yield* buildFineStatic(); yield* SeaRoom.make(); yield* buildFarRock(); fg.farm = new Uint8Array(N * N); fg.lo = new Int32Array(N * N * 4); fg.farms = null; fg.farmAge = -1; fg.farmQ = new Map(); fg.todo = new Set();
  for (let y = 0; y < N; y += 4) { yield; paintFine(cols, 0, y, N - 1, y + 3); } for (let y = 0; y < N; y += 8) { yield; lowFine(0, y, N - 1, y + 7); }
  fg.blocks.forEach((b, k) => { const n = N / FINE_BLOCK, S = FINE_BLOCK * FINE_K; b.c.putImageData(fg.img, -(k % n) * S, -((k / n) | 0) * S, (k % n) * S, ((k / n) | 0) * S, S, S); });
  fg.cols = cols; fg.types = types; fg.ver = (fg.ver || 0) + 1; fg.world = world;
}
function groundReady(ms) { // goes on with it for so many ms; true when it is there
  if (fineGround.world === world) return true; if (!groundJob || groundJob.world !== world || groundJob.state !== state) groundJob = { world, state, run: buildGround() };
  const t0 = performance.now(); let r; do { r = groundJob.run.next(); groundJob.n = (groundJob.n || 0) + 1; } while (!r.done && performance.now() - t0 < ms); if (r.done) groundJob = null; return r.done;
}
// Keep the fine ground up to date: built once per map, then only tiles whose colour changed (and their neighbours) repainted
function ensureFineGround() {
  const N = world.size, fg = fineGround, cols = terrainCache.cols;
  if (fg.world !== world) groundReady(1e9);
  Farm.fresh();
  if (fg.cols === cols) return;
  const todo = new Set(); // changed tiles and their neighbours, each painted once
  for (let i = 0; i < cols.length; i++) if (cols[i] !== fg.cols[i]) { const x = i % N, y = (i / N) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < N && Y < N) todo.add(Y * N + X); } }
  const moved = []; if (world.eco && fg.types !== world.eco.types) { fg.types = world.eco.types; for (const i of todo) { const t = world.tiles[(i / N) | 0][i % N]; if (fg.tt[i] !== t) { fg.tt[i] = t; fg.tg[i] = groundGroup(t); moved.push(i); } } } // a wood or a desert has a new edge
  for (const i of moved) { const x = i % N, y = (i / N) | 0; fineTiles(Math.max(0, x - 1), Math.max(0, y - 1), Math.min(N - 1, x + 1), Math.min(N - 1, y + 1)); }
  fg.cols = cols; for (const i of todo) fg.todo.add(i); // (painted by `fineFarms`, a few ms a frame, what is on the screen first: all at once was a jerk every year)
}
// Put repainted tiles into the ground picture, gathered in blocks of 16 x 16 tiles so far apart changes do not upload the whole map
function showFine(tiles) {
  const N = world.size, fg = fineGround, K = FINE_K, B = new Map(); if (!tiles.size && !tiles.length) return; fg.ver = (fg.ver || 0) + 1;
  for (const i of tiles) { const x = i % N, y = (i / N) | 0, k = (y >> 4) * 256 + (x >> 4), b = B.get(k); if (!b) B.set(k, [x, y, x, y]); else { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } }
  for (const [x0, y0, x1, y1] of B.values()) { const n = N / FINE_BLOCK, bx = (x0 / FINE_BLOCK) | 0, by = (y0 / FINE_BLOCK) | 0, S = FINE_BLOCK * K; fg.blocks[by * n + bx].c.putImageData(fg.img, -bx * S, -by * S, x0 * K, y0 * K, (x1 - x0 + 1) * K, (y1 - y0 + 1) * K); }
}

// Trees change only once a year (burning, regrowth, new houses), so they are painted into cached pictures of TREE_CHUNK x
// TREE_CHUNK tiles (16 px per tile in the close-up, 8 at LOD 3, plus a tile of margin for crowns that reach over the edge)
// and each frame only stamps the visible chunks. A chunk is painted again only when its signature (tree cover and built
// tiles around it) changed; the least recently used ones are dropped. Painting thousands of trees every frame made the
// near views lag.
// Pictures (woods, ground of the town view) are painted a few milliseconds per frame, more while the camera rests, and in the time left
// between two frames: `idleWork(name, fn)` calls fn(ms) there as long as it returns true
// (much time only as long as something on the screen has no picture at all; bringing what is there up to date must not be felt)
// While the browser gives time between the frames what is missing is painted there, and only a little in the frame: it made every frame twice as long until all was there
// Somebody who has looked at the same place for a moment gets even frames: only what is left of a frame beside the drawing itself (`pureMs`, main.js) goes into missing pictures, the rest is done between the frames.
// From far away dozens of towns have none yet, and painting them in the frames made every one of them two or three times as long for a minute and more
const HURRY_MS = 1500, paintTime = () => { const t = performance.now(), idle = t - idleAt < 70; if (stillFor > 3 && t - movedAt > HURRY_MS && (cam.scale < TOWN_ZOOM || TownGround.whole) && fineGround.world === world) return clamp((idle ? 10 : 14) - pureMs, idle ? 1.5 : 3, idle ? 4 : 8); return stillFor > 3 ? (cam.scale >= TOWN_ZOOM ? (TownGround.whole ? 5 : idle ? 9 : 26) : TownMini.missing || treeChunks.missing || fineGround.world !== world ? (idle ? 5 : 16) : idle ? 4 : 6) : 8; };
// All who paint in a frame share that time (woods, towns, ground, fields, plans): each asks `share(ms)` and tells with `spent(t0)` what it took,
// so they cannot add up to a long frame when all of them have something to do
// Is something on the screen without a picture, or is the camera moving? Else painting only brings up to date what is there, and that has to rest
// three times as long as it worked (less when the pictures fall far behind, or nobody would see anything being built): the world changes all the time, so there is always something to do, and it once took 30-40% of all time
const REST = () => (lodOf(cam.scale) < 2 ? (TownMini.missing ? 4 : 8) : WoodView.age > 6000 ? 0.4 : WoodView.age > 3000 ? 0.8 : stillFor < 4 ? 8 : (cam.scale >= TOWN_ZOOM && TownGround.waiting ? 1 : 3) / (speed > 1 ? 1 + Math.log2(speed) / 3 : 1) /* (fast forward: newer pictures sooner, or a house would take as long as at 1x) */), hungry = () => zooming || fineGround.world !== world || (lodOf(cam.scale) < 2 ? false /* (nothing that is painted shows there: it is only made ready for whoever zooms in) */ : cam.scale >= TOWN_ZOOM ? !TownGround.whole : !!TownMini.missing || !!treeChunks.missing);
let paintUsed = 0; const share = (ms, first) => { const all = paintTime(); return Math.max(first ? all * 0.6 : 1.2, Math.min(ms, all - paintUsed - (!first && cam.scale < TOWN_ZOOM && TownMini.missing ? all * 0.6 : 0))); }, // (towns that have no picture yet come first)
  spent = (t0) => { const t = performance.now(); paintUsed += t - t0; rested(t - t0); };
// `mayPaint`: is it time to go on with bringing up to date? Asked by all of them, in the frame and between the frames, so they share one rest
let paintRest = 0; const rested = (cost) => { if (cost > 0.3 && !hungry()) paintRest = Math.max(paintRest, performance.now()) + cost * REST(); }, mayPaint = () => hungry() || performance.now() >= paintRest;
// What only brings up to date is done between the frames, where it holds up nobody. `framePaint`: may it be done in the frame itself? Only when the browser
// has had no time between them for a while (or knows no idle time). Before this all of it met in the same few frames, and those took three times as long as the others
let idleAt = 0; const framePaint = () => hungry() || (performance.now() >= paintRest && (typeof requestIdleCallback !== 'function' || performance.now() - idleAt > 400));
// The same for one who has nothing missing of his own: while others still have to paint what is missing on the screen he waits (unless the pictures fall far behind)
const renewPaint = () => framePaint() && (!hungry() || WoodView.age > 6000);
const idleFns = new Map(); let idleOn = false, idleTurn = 0;
function idleWork(name, fn) {
  idleFns.set(name, fn); if (idleOn || typeof requestIdleCallback !== 'function') return; idleOn = true;
  const go = (dl) => {
    idleOn = false; const t0 = performance.now(), ms = Math.min(12, dl.timeRemaining() - 2), k1 = WoodView.age > 3000 && ++idleTurn & 1 && ['ground', 'woods'].find(k => idleFns.has(k)), e = k1 ? [k1, idleFns.get(k1)] : idleFns.entries().next().value; /* (who holds the clock of the pictures goes first, but only every second time: towns without a picture once got no turn for ten seconds) */ if (!e || document.hidden) { idleFns.clear(); return; }
    if (ms >= 3) idleAt = t0; if (ms >= 3 && mayPaint()) { idleFns.delete(e[0]); if (e[1](ms) && !idleFns.has(e[0])) idleFns.set(e[0], e[1]); } if (idleFns.size) { idleOn = true; rested(performance.now() - t0); const rest = hungry() ? (performance.now() - t0) * 0.3 : paintRest - performance.now(); if (rest < 2) requestIdleCallback(go); else setTimeout(() => requestIdleCallback(go), rest); }
  }; requestIdleCallback(go);
}
// Pictures are not finished yet: fn paints on between the frames. Every frame costs far more than the piece painted in it, so while the camera
// rests no frames are asked for on top of the animation's own, only one now and then to show what has been finished (`showSoon`).
function unfinished(name, fn) { if (stillFor < 4 || typeof requestIdleCallback !== 'function') requestDraw(); idleWork(name, fn); }
let soonTimer = 0; /* (the animation loop draws anyway while it runs) */ const showSoon = () => { if (!soonTimer && !animating()) soonTimer = setTimeout(() => { soonTimer = 0; requestDraw(); }, 150); };
// Things that take long to work out (the plan of a town 40-90 ms, the lanes of a stretch of fields up to 500) are generators that stand in
// line here, so that nothing stops when they come into view: what needs them does without, or with the old one, until they are done.
const laterJobs = new Map();
const later = (key, make) => { let j = laterJobs.get(key); if (!j) laterJobs.set(key, j = { run: make() }); j.asked = performance.now(); }; // (asked for again with every draw)
function runLater(ms) { // true while something is left to do
  const t0 = performance.now(); while (laterJobs.size) {
    const [key, { run, asked }] = laterJobs.entries().next().value; if (t0 - asked > 2500) { laterJobs.delete(key); continue; } // no longer in view
    let r; try { do r = run.next(); while (!r.done && performance.now() - t0 < ms); } catch (e) { r = { done: true }; console.error('later', e); }
    if (r.done) { laterJobs.delete(key); if (r.value !== false) { TownGround.recheck(); showSoon(); } } if (performance.now() - t0 >= ms) break;
  } return laterJobs.size > 0;
}
const runShare = () => { const t0 = performance.now(), more = runLater(share(paintTime() * 0.5)); spent(t0); return more; };
const TREE_CHUNK = 16, treeChunks = { world: null, map: new Map(), round: null, shown: 2, bare: 0 };
// After a zoom the woods of the new level have to be painted first. Until all of them on the screen are there, the level before (`shown`, 5 = the town view) stays, stretched
// to the new zoom, and then all change at once. [picture, its level] for a chunk: of the level shown, else of any other one; null = none was ever painted
function woodAt(cx, cy, lod) {
  const at = (l) => { const ch = treeChunks.map.get(l * 1000000 + cy * 1000 + cx); return ch ? [ch, l] : null; };
  return at(Math.min(4, treeChunks.shown)) || at(lod) || at(4) || at(3) || at(2);
}
// Where no level has a picture of the woods yet, the map as it looks from far away (woods as colour) stays: laid over the ground, under everything else
function drawFarWoods(x0, x1, y0, y1, s, lod) {
  const fg = fineGround, N = world.size, k = 2, CH = TREE_CHUNK, cut = (v) => Math.round(v); if (!treeChunks.bare || fg.world !== world || !fg.lo) return;
  if (fg.loVer !== fg.ver || fg.loOf !== world) { // (without the colours of the nations, which are laid over it like over the rest)
    fg.loVer = fg.ver; fg.loOf = world; if (!fg.loCv) fg.loCv = document.createElement('canvas'); if (fg.loCv.width !== N * k) fg.loCv.width = fg.loCv.height = N * k;
    const c = fg.loCv.getContext('2d'), im = c.createImageData(N * k, N * k); new Int32Array(im.data.buffer).set(fg.lo); c.putImageData(im, 0, 0);
  }
  const cv = fg.loCv;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
  for (let cy = Math.floor(y0 / CH); cy <= Math.floor(Math.min(N - 1, y1) / CH); cy++) for (let cx = Math.floor(x0 / CH); cx <= Math.floor(Math.min(N - 1, x1) / CH); cx++) {
    if (woodAt(cx, cy, lod)) continue; const X = cx * CH, Y = cy * CH, w = Math.min(CH, N - X), h = Math.min(CH, N - Y), a = cut((X - cam.x) * s + canvas.width / 2), b = cut((Y - cam.y) * s + canvas.height / 2);
    ctx.drawImage(cv, X * k, Y * k, w * k, h * k, a, b, cut((X + w - cam.x) * s + canvas.width / 2) - a, cut((Y + h - cam.y) * s + canvas.height / 2) - b);
  }
  ctx.imageSmoothingEnabled = false;
}
// Whoever zoomed in before the small woods of the whole map were ready: they are finished while the camera rests. True while some are missing
function smallWoods(ms) {
  const tc = treeChunks, w = world, N = w.size; if (tc.all === w || lodOf(cam.scale) > 4) return false; if (tc.round || tc.world !== w || stillFor < 4) return false; // (there is one job at a time: the woods on the screen come first)
  if (!drawForest(0, N - 1, 0, N - 1, 3, 2, housedTiles(), Math.max(1.1, ms), true)) { tc.all = w; WoodView.free('woods'); return false; } return true;
}
// In the town view, while nothing else is to be done: the woods round the screen for whoever zooms out again. True while some are missing
function woodsAhead(ms) {
  const N = world.size, w = canvas.width / 2 / 18, h = canvas.height / 2 / 18, x0 = Math.max(0, Math.floor(cam.x - w)), x1 = Math.min(N - 1, Math.ceil(cam.x + w)), y0 = Math.max(0, Math.floor(cam.y - h)), y1 = Math.min(N - 1, Math.ceil(cam.y + h)), CH = TREE_CHUNK; let missing = false;
  for (let cy = Math.floor(y0 / CH); cy <= Math.floor(y1 / CH) && !missing; cy++) for (let cx = Math.floor(x0 / CH); cx <= Math.floor(x1 / CH); cx++) if (!treeChunks.map.has(4000000 + cy * 1000 + cx)) { missing = true; break; }
  if (!missing || treeChunks.world !== world) { WoodView.free('woods'); return false; }
  drawForest(x0, x1, y0, y1, 18, 4, housedTiles(), Math.max(1.1, ms), true); return true;
}
function forestChunkSig(cx, cy, built) {
  const size = world.size, farms = TownPlan.farmland(); let h = 7;
  for (let y = cy * TREE_CHUNK - 2; y <= (cy + 1) * TREE_CHUNK + 1; y++) for (let x = cx * TREE_CHUNK - 2; x <= (cx + 1) * TREE_CHUNK + 1; x++) {
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const i = y * size + x; h = (Math.imul(h, 31) + WoodView.sig(i) + roadMark(i) + (built.has(i) ? 9 + Homes.wild(i) * 1600 : farms.has(i) ? 11 + (farms.get(i).m ? farms.get(i).w * 3200 : 0) : 0)) | 0;
  }
  for (const c of TownPlan.all()) if (c.castle && Homes.goneOf(c) !== undefined && Math.abs(c.x - (cx + 0.5) * TREE_CHUNK) < 24 && Math.abs(c.y - (cy + 0.5) * TREE_CHUNK) < 24) h = Math.imul(h, 31) + (TownGround.trod({ c }) * 20 | 0) + c.x | 0;
  return h + Farm.sig(cx * TREE_CHUNK, cy * TREE_CHUNK, (cx + 1) * TREE_CHUNK, (cy + 1) * TREE_CHUNK) | 0;
}
// Trees, orchards and farmsteads of the near views: the very plants of the town view (TownGround.plant, Farm.objects), shrunk
// (TownMini.tree) and stamped into pictures of TREE_CHUNK x TREE_CHUNK tiles, painted a few milliseconds per frame.
let forestVer = 0;
function forestShow(ch, dim) { if (!ch.cv) { ch.cv = document.createElement('canvas'); ch.cv.width = ch.cv.height = dim; } if (ch.n || ch.drawn) ch.cv.getContext('2d').putImageData(Morph.view(ch.px.c, dim, dim), 0, 0); ch.drawn = true; ch.moved = true; }
// The towns are drawn over the woods, but a tree that stands south of a house stands before it: the parts of such trees that reach up into the
// tiles of a town are drawn once more on top (else their tops look cut off). `tint`: with the colour of the nation over them, as on the rest of the wood.
let frontCv = null;
function drawForestFront(s, tint) {
  const CH = TREE_CHUNK, lod = woodLod(s), N = world.size, W = canvas.width, H = canvas.height, built = housedTiles(), L = [];
  const X0 = cam.x - W / 2 / s, X1 = cam.x + W / 2 / s, Y0 = cam.y - H / 2 / s, Y1 = cam.y + H / 2 / s;
  for (let cy = Math.max(0, Math.floor((Y0 - 1) / CH)); cy <= Math.floor((Y1 + 1) / CH); cy++) for (let cx = Math.max(0, Math.floor((X0 - 1) / CH)); cx <= Math.floor((X1 + 1) / CH); cx++) {
    const at = woodAt(cx, cy, lod), ch = at && at[0]; if (!ch || !ch.n) continue; const R = woodRes(at[1]), dim = (CH + 2) * R, f = TOWN_ART / R;
    if (ch.px && (ch.moved || ch.built !== built)) {
      ch.moved = false; ch.built = built; let c = null; ch.fronts = [];
      for (let y = -1; y <= CH; y++) for (let x = -1; x <= CH; x++) {
        const tx = cx * CH + x, ty = cy * CH + y; if (tx < 0 || ty < 0 || tx >= N || ty >= N - 1 || !built.has(ty * N + tx) || built.has(ty * N + N + tx)) continue;
        const px = (x + 1) * R, py = (y + 1) * R, im = new ImageData(R, R), out = new Uint32Array(im.data.buffer); let any = 0;
        for (let v = 0; v < R; v++) for (let u = 0; u < R; u++) { const i = (py + v) * dim + px + u, col = ch.px.c[i]; if (col >>> 24 && (v + 0.5) * f + ch.px.z[i] >= TOWN_ART) { out[v * R + u] = col; any++; } }
        if (!any) continue; if (!c) { if (!ch.front) { ch.front = document.createElement('canvas'); ch.front.width = ch.front.height = dim; } c = ch.front.getContext('2d'); }
        { c.putImageData(im, px, py); ch.fronts.push([x, y]); }
      }
    }
    if (ch.fronts) for (const [x, y] of ch.fronts) { const X = (cx * CH + x - cam.x) * s + W / 2, Y = (cy * CH + y - cam.y) * s + H / 2; if (X > -s && Y > -s && X < W && Y < H) L.push([ch.front, (x + 1) * R, (y + 1) * R, X, Y, cx * CH + x, cy * CH + y, R]); } // only these tiles are drawn: whole chunks cost 14 ms a frame
  }
  if (!L.length) return; const to = ctx, cut = (v) => Math.round(v); let c = to; // (whole screen pixels: no seams between neighbouring tiles)
  if (tint) { if (!frontCv) frontCv = document.createElement('canvas'); if (frontCv.width !== W || frontCv.height !== H) { frontCv.width = W; frontCv.height = H; } c = frontCv.getContext('2d'); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, W, H); }
  c.imageSmoothingQuality = s > L[0][7] * 0.55 ? 'low' : 'medium'; for (const [cv, u, v, x, y, , , R] of L) { c.imageSmoothingEnabled = s !== R && s < R * 1.6; const a = cut(x), b = cut(y); c.drawImage(cv, u, v, R, R, a, b, cut(x + s) - a, cut(y + s) - b); } c.imageSmoothingEnabled = false;
  if (tint) { c.globalCompositeOperation = 'source-atop'; c.globalAlpha = Math.min(1, tintAt(s) * SETTINGS.tint); const T1 = terrainCache.tint.cv, k = T1.width / N; for (const [, , , x, y, tx, ty] of L) { const a = cut(x), b = cut(y); c.drawImage(T1, tx * k, ty * k, k, k, a, b, cut(x + s) - a, cut(y + s) - b); } c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; for (const [, , , x, y] of L) { const a = cut(x), b = cut(y), w = cut(x + s) - a, h = cut(y + s) - b; to.drawImage(frontCv, a, b, w, h, a, b, w, h); } }
}
function forestTurns(here, t0, dim) { // every tree on its way from the old picture into the new one
  const tc = treeChunks, step = t0 - (tc.turnAt || 0) > (drawMs > 20 ? 280 : 130), seen = new Set(here.map(h => h[2])); let any = false, going = false; if (step) tc.turnAt = t0;
  for (const [key, ch] of tc.map) {
    if (!seen.has(key)) { if (ch.turn) { ch.px = ch.turn.px; ch.n = ch.turn.n; ch.turn = ch.play = null; forestShow(ch, ch.cv.width); if (key < 3000000) ch.px = null; any = true; } else if (ch.px && ch.seenAt < t0 - 15000) ch.px = null; continue; }
    ch.seenAt = t0; const n = ch.turn; if (!n) continue; if (!ch.px) { ch.px = n.px; ch.n = n.n; ch.turn = null; forestShow(ch, dim); if (key < 3000000) ch.px = null; any = true; continue; } going = true;
    if (!ch.play) { if (performance.now() - t0 > 6) continue; const a = ch.px, b = n.px, at = n.at; ch.play = { at, layer: Morph.layer(ch.cv, a.c, b.c, dim, dim, Morph.things(a, b, dim * dim, at, ch.left), [[a.who, b.who], [a.z, b.z]]) }; ch.left = null; ch.n = Math.max(1, ch.n, n.n); }
    else if (step) { const slot = Morph.slot(ch.play.at); if (Morph.step(ch.play.layer, slot)) any = ch.moved = true; if (slot >= Morph.STEPS) { ch.n = n.n; ch.turn = ch.play = null; ch.moved = true; } }
  }
  if (any) forestVer++; if (going) showSoon();
}
function drawForest(x0, x1, y0, y1, s, lod, built, prepare, ahead) { // prepare: only bring the pictures up to date
  const tc = treeChunks, size = world.size, CH = TREE_CHUNK, R = woodRes(lod), dim = (CH + 2) * R, W = canvas.width, H = canvas.height, t0 = performance.now(), turnOf = prepare !== true || (tc.missing ? framePaint() : renewPaint()), limit = prepare > 1 ? prepare : share(paintTime() * 0.7); // prepare: true, or how many ms
  TownGround.ready(); Farm.fresh(); if (tc.world !== world) { tc.map.clear(); tc.world = world; }
  const last = Math.ceil(size / CH) - 1, here = []; let late = false, seen = 0;
  if (!prepare) ctx.imageSmoothingEnabled = s !== R; ctx.imageSmoothingQuality = 'medium';
  for (let cy = Math.max(0, Math.floor(y0 / CH)); cy <= Math.min(last, Math.floor((y1 + 1) / CH)); cy++) for (let cx = Math.max(0, Math.floor((x0 - 1) / CH)); cx <= Math.min(last, Math.floor((x1 + 1) / CH)); cx++) { const key = lod * 1000000 + cy * 1000 + cx; let ch = tc.map.get(key);
    // A picture that was out of sight (another level, another place) and is out of date counts as missing: what showed last stays until it is painted anew. Else the wood of the last visit stood there, burnt long ago or full of trees that are gone
    if (ch && prepare && !ahead && lod > 2) { if (t0 - (ch.onAt || 0) > 1200 && !ch.stale && ch.ver !== WoodView.ver) { if (forestChunkSig(cx, cy, built) !== ch.sig) { ch.stale = true; ch.turn = ch.play = ch.next = null; } else ch.ver = WoodView.ver; } ch.onAt = t0; }
    if (ch && ch.stale && prepare) ch = undefined; here.push([cx, cy, key, ch]); }
  // Pictures that are out of date are painted behind the scenes; when all are there (`tc.round`) the trees turn into the new ones, each at its own moment (`forestTurns`, morph.js)
  if (prepare) {
    if (prepare === true) forestTurns(here, t0, dim); const missing = here.some(h => !h[3]); if (tc.round && tc.round.lod !== lod) tc.round = null;
    if (!ahead && !missing && !tc.round && t0 > (tc.nextAt || 0) && here.some(h => h[3].ver !== WoodView.ver)) tc.round = { lod, id: tc.rounds = (tc.rounds || 0) + 1 };
    if (missing || tc.round) WoodView.hold('woods'); else WoodView.free('woods');
    for (const [cx, cy, key, ch] of here) {
      if (ch && (missing || !tc.round || ch.round === tc.round.id)) continue; if (!turnOf || performance.now() - t0 > limit * 0.8) { late = true; break; }
      const sig = forestChunkSig(cx, cy, built); if (ch) { ch.next = null; ch.ver = WoodView.ver; } if (ch && ch.sig === sig) { ch.round = tc.round.id; continue; }
      // painted piece by piece (`treesInto` is a generator): a dense wood took 40 ms and more at once, which was felt as a jerk
      let job = tc.job; if (!job || job.key !== key || job.dim !== dim) { if (job && job.seen && job.dim === dim && performance.now() - job.seen < 200) { late = true; continue; } const px = { c: new Uint32Array(dim * dim), who: new Uint32Array(dim * dim), z: new Uint8Array(dim * dim) }; job = tc.job = { key, sig, dim, px, run: treesInto(px, dim, cx, cy, R, built) }; }
      let st; do st = job.run.next(); while (!st.done && performance.now() - t0 < limit); job.seen = performance.now(); if (!st.done) { late = true; break; } tc.job = null;
      const pic = { cv: null, n: st.value || 0, sig: job.sig, ver: WoodView.ver, px: job.px }; if (!ch) { forestShow(pic, dim); if (lod === 2) { if (pic.n) Heal.pixels(pic.cv, job.px.c); pic.px = null; } } /* (trees three pixels high just change: no memory kept for their growing) */
      if (ch) { ch.next = pic; ch.round = tc.round.id; } else { tc.map.set(key, pic); forestVer++; showSoon(); }
    }
    if (!late && !missing && tc.round) { let any = false; const at = Morph.begin(here.length * Math.max(33, drawMs * 2.5)); /* all begin to change together */ for (const [, , , ch] of here) if (ch && ch.next) { ch.next.at = at; ch.turn = ch.next; ch.left = ch.play && ch.play.layer; ch.play = null; ch.sig = ch.next.sig; ch.next = null; any = true; } tc.round = null; tc.nextAt = t0 + (lod === 2 ? 9000 + here.length * 60 : 2500); WoodView.free('woods'); if (any) showSoon(); }
    if (!ahead) tc.missing = missing; if (!ahead) tc.bare = tc.map.size ? here.reduce((n, h) => n + (woodAt(h[0], h[1], lod) ? 0 : 1), 0) : here.length;
  } else {
    if (!stillAside && tc.shown !== lod && here.every(h => h[3] && !h[3].stale)) tc.shown = lod;
    for (const [cx, cy] of here) {
      const at = woodAt(cx, cy, lod), X = (cx * CH - cam.x) * s + W / 2, Y = (cy * CH - cam.y) * s + H / 2; seen++;
      if (at) { const key = at[1] * 1000000 + cy * 1000 + cx; tc.map.delete(key); tc.map.set(key, at[0]); } // most recently used last
      const Q = at ? woodRes(at[1]) : 0, near = lod === 4 && lodOf(s) === 4 && treeChunks.shown === 5 && (!at || at[1] !== 4 || at[0].stale); ctx.imageSmoothingEnabled = s !== Q && (at && at[1] === lod || s < Q * 1.6); // (stretched far they stay pixels)
      let town = null; if (near) for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const p = TownGround.painted(cx * 4 + u, cy * 4 + v); if (p) (town || (town = new Map())).set(v * 4 + u, p); } // zooming out of the town view: its own trees stay
      if (!town) { if (at && at[0].n) ctx.drawImage(at[0].cv, X - s, Y - s, (CH + 2) * s, (CH + 2) * s); continue; }
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
        const p = town.get(v * 4 + u), a = Math.round(X + u * 4 * s), b = Math.round(Y + v * 4 * s), w = Math.round(X + (u + 1) * 4 * s) - a, h = Math.round(Y + (v + 1) * 4 * s) - b;
        if (p) { if (p.o) { const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true; ctx.drawImage(p.o, a, b, w, h); ctx.imageSmoothingEnabled = sm; } } else if (at && at[0].n) ctx.drawImage(at[0].cv, (u * 4 + 1) * Q, (v * 4 + 1) * Q, 4 * Q, 4 * Q, a, b, w, h);
      }
    }
  }
  if (prepare === true && turnOf) spent(t0); if (prepare) { if (late && !ahead) { const w = world, z = cam.scale; (prepare === true ? unfinished : idleWork)('woods', ms => (world === w && cam.scale === z ? drawForest(x0, x1, y0, y1, s, lod, housedTiles(), Math.max(1.1, ms)) : false)); } return late; }
  if (stillAside) { ctx.imageSmoothingEnabled = false; return; } const wanted = new Set(here.map(h => h[2])); for (const [l, most] of [[3, 150], [4, 60]]) { // the ones just drawn are the last; those on the screen that wait for their neighbours to be ready stay too
    const at = (k) => Math.floor(k / 1000000) === l; let n = 0; for (const k of tc.map.keys()) if (at(k)) n++; for (const k of tc.map.keys()) { if (n <= Math.max(most, seen)) break; if (at(k) && !wanted.has(k)) { tc.map.delete(k); n--; } }
  }
  ctx.imageSmoothingEnabled = false;
}
// Paint what grows in chunk (cx, cy) into px (colours, whose, how high: morph.js) at R pixels per tile (one tile of margin); returns how many. In the 16-pixel
// pictures only some of the trees stand, a little bigger, so woods stay readable.
const TREE_SMALL = new Set(['fern', 'shroom', 'log', 'stump']);
function* treesInto(px, dim, cx, cy, R, built) { // yields now and then, so that the caller can stop for this frame
  const N = world.size, A = TOWN_ART, f = A / R, x0 = cx * TREE_CHUNK, y0 = cy * TREE_CHUNK, x1 = Math.min(N, x0 + TREE_CHUNK), y1 = Math.min(N, y0 + TREE_CHUNK), ox = (1 - x0) * R, oy = (1 - y0) * R, big = R < 32 ? 1.3 : 1, spots = [], towns = TownPlan.all().filter(c => c.homes && c.homes.size && c.x > x0 - 16 && c.x < x1 + 16 && c.y > y0 - 16 && c.y < y1 + 16).map(TownPlan.peek).filter(Boolean); // (towns with houses that are gone: the woods come back among them)
  for (let ty = y0; ty < y1; ty++) for (let tx = x0; tx < x1; tx++) {
    if ((tx & 3) === 0) yield 0; const i = ty * N + tx, t = WoodView.landAt(i), part = built.has(i) ? Homes.wild(i) : 1; if (t <= T.SHALLOW || !part) continue;
    const cold = TownGround.snowNear(tx, ty), hot = TownGround.hotNear(tx, ty), step = TownGround.STEP(t);
    for (let gy = 0; gy < A; gy += step) for (let gx = 0; gx < A; gx += step) {
      if ((big > 1 && ((gx / step + gy / step) & 1)) || (part < 1 && TownGround.h2(i, gy * A + gx, 78) >= part)) continue;
      const v = TownGround.plant(i, tx, ty, t, gx, gy, step, cold, hot); if (!v || !v.kind || TREE_SMALL.has(v.kind) || (big > 1 && v.kind === 'bush')) continue; if (towns.some(p => TownGround.barred(p, v.x, v.y))) continue;
      if (built.has(i) && towns.some(p => TownGround.onPlan(p, v.x, v.y, part))) continue; if (t >= T.MOUNTAIN && v.kind.endsWith('rock')) continue; if (t === T.PLAIN && Farm.covers(v.x, v.y)) continue;
      const idle = part < 1 ? part - TownGround.h2(i, gy * A + gx, 78) : t === T.PLAIN ? Farm.idle(v.x, v.y) : 1; if (idle < 1) { v.kind = Flora.young(v.kind, idle); if (!v.kind || v.kind === 'fern') continue; } spots.push(v);
    }
  }
  for (const o of Farm.objects(x0 * A, y0 * A, x1 * A, y1 * A)) if (R === 32 || o.it || o.kind !== 'scare') spots.push({ kind: o.kind, s: o.sd, x: o.x, y: o.y, t: o.it ? o : null });
  spots.sort((a, b) => a.y - b.y); let nr = 0;
  for (const v of spots) {
    if ((++nr & 63) === 0) yield 0; if (v.t && !TownPlan.old(v.t.f.city)) yield* TownPlan.need(v.t.f.city); const p = TownMini.bigger(v.t ? TownMini.farmstead(v.t, f) : TownMini.tree(v.kind, v.s, f), v.t ? 1 : big), X = Math.round(ox + v.x / f - p.ax), Y = Math.round(oy + v.y / f - p.ay), id = Morph.owner(v.x, v.y), ord = v.t ? null : Morph.order(p);
    for (let y = Math.max(0, -Y), foot = Math.round(p.ay); y < p.h && Y + y < dim; y++) for (let x = Math.max(0, -X), z = Math.max(1, Math.min(255, (foot - y) * f)); x < p.w && X + x < dim; x++) {
      const c = p.c[y * p.w + x], a = c >>> 24; if (a < 24) continue; const i = (Y + y) * dim + X + x, o = px.c[i]; if (a > 250 || !o) px.c[i] = c; else { const m = (h) => Math.round(((c >>> h) & 255) * a / 255 + ((o >>> h) & 255) * (1 - a / 255)) << h; px.c[i] = (Math.max(a, o >>> 24) << 24 | m(16) | m(8) | m(0)) >>> 0; }
      px.who[i] = ord ? id | ord[y * p.w + x] << 16 : id; px.z[i] = z;
    }
  }
  return spots.length;
}

// Tiles under houses and inside castle walls (and the walls themselves): no trees grow there. Rebuilt once per simulated year.
const placesKey = () => state.cities.length + Settlers.version * 1000; // changes with the places that are there in the picture
let builtSet = null, builtState = null, builtYear = -1, builtCities = -1, builtRoads = -1, builtAt = 0;
function builtTiles() { // (while the years run fast looked at again twice a second at most, and the same set is kept when nothing has changed: whoever depends on it would begin anew)
  if (builtSet && builtState === state && builtYear === state.year && builtCities === placesKey() && builtRoads === state.roadTiles.size) return builtSet;
  if (builtSet && builtState === state && builtCities === placesKey() && state.year > builtYear && state.year - builtYear < 20 && performance.now() - builtAt < 500) return builtSet;
  const set = new Set(state.roadTiles.keys()); // roads between cities too
  for (const c of state.cities) if (!Settlers.coming(c)) {
    for (let k = 0; k < c.size && k < c.footprint.length; k++) set.add(c.footprint[k]);
    if (c.castle) { for (const t of c.castle.region) set.add(t); const sub = TownPlan.suburb(c); if (sub) for (const t of sub.set.keys()) set.add(t); }
  }
  for (const v of state.villages || []) if (!Settlers.coming(v)) for (let k = 0, n = villageSize(v); k < n; k++) set.add(v.ground[k]);
  Homes.cover(set); // the ruins of places that were given up
  if (builtState !== state || !builtSet || set.size !== builtSet.size || ![...set].every(i => builtSet.has(i))) builtSet = set; builtAt = performance.now(); builtState = state; builtYear = state.year; builtCities = placesKey(); builtRoads = state.roadTiles.size;
  return builtSet;
}

// The same without the roads: what grows beside a road is decided plant by plant (`roadside`), not by whole tiles
let housedSet = null, housedOf = null;
function housedTiles() {
  const then = WoodView.then; if (then) return then.housed;
  const all = builtTiles(); if (housedOf === all) return housedSet;
  const set = new Set(all); for (const t of state.roadTiles.keys()) set.delete(t);
  for (const c of state.cities) if (!Settlers.coming(c)) { for (let k = 0; k < c.size && k < c.footprint.length; k++) set.add(c.footprint[k]); if (c.castle) { for (const t of c.castle.region) set.add(t); const sub = TownPlan.suburb(c); if (sub) for (const t of sub.set.keys()) set.add(t); } }
  for (const v of state.villages || []) if (!Settlers.coming(v)) for (let k = 0, n = villageSize(v); k < n; k++) set.add(v.ground[k]);
  Homes.cover(set); housedOf = all; housedSet = set; return set;
}
// How well trodden a road looks, in tenths, so that pictures are painted again only now and then
const fadeOf = (r) => Math.max(0.05, Math.round(Math.min(1, roadWear(r) * 1.15) * 10) / 10);
// Which roads pass over a tile: a list of road, path position, ... (made once per list of roads); `roadMark` is a number that changes with it
let wayTiles = null, vergeOf = new Map();
// Roads and built tiles as they are at this moment, for pictures that must be painted as of an earlier one (WoodView.past)
const landNow = () => ({ year: state.year, lines: roadLines().map(r => ({ ...r })), housed: housedTiles(), ways: null, verges: new Map() });
function waysAt() {
  const then = WoodView.then; if (then) return then.ways ||= waysOf(then.lines);
  const lines = roadLines(); if (!wayTiles) noteDecks(); return wayTiles ||= waysOf(lines);
}
function waysOf(lines) {
  const out = new Map();
  for (const r of lines) for (let k = 0; k < r.path.length; k++) { if (!roadShown(r, k)) continue; let l = out.get(r.path[k]); if (!l) out.set(r.path[k], l = []); l.push(r, k); }
  return out;
}
function roadMark(i) { const l = waysAt().get(i); if (!l) return 0; let h = 3; for (let q = 0; q < l.length; q += 2) h = Math.imul(h ^ (l[q].path[l[q + 1] + 1] || 5), 16777619) + fadeOf(l[q]) * 10 + (l[q].old ? 20 : 0) | 0; return h; }
// The nearest road to a place (tiles) within about a tile: true when there is one, RV.d = distance to its middle (tiles), RV.w = how trodden, RV.half = half its width (art pixels)
const RV = { d: 0, w: 0, half: 0 };
function roadside(x, y) {
  const N = world.size, X = x | 0, Y = y | 0, i = Y * N + X, ways = waysAt(), verges = WoodView.then ? WoodView.then.verges : vergeOf; let l = verges.get(i);
  if (l === undefined) {
    l = null; for (let b = Math.max(0, Y - 2); b <= Math.min(N - 1, Y + 2); b++) for (let a = Math.max(0, X - 2); a <= Math.min(N - 1, X + 2); a++) {
      const w = ways.get(b * N + a); if (!w) continue;
      for (let q = 0; q < w.length; q += 2) { const r = w[q], k = w[q + 1], cv = routeCurve(r), m = cv[k], p = routePoint(cv, Math.max(0, k - 0.5)), n = routePoint(cv, Math.min(cv.length - 1, k + 0.5)), f = fadeOf(r), hf = r.rural ? 4.25 : 5.5; (l ||= []).push(p[0], p[1], m[0], m[1], f, hf, m[0], m[1], n[0], n[1], f, hf); }
    }
    verges.set(i, l);
  }
  if (!l) return false; let best = 1e9;
  for (let q = 0; q < l.length; q += 6) { const dx = l[q + 2] - l[q], dy = l[q + 3] - l[q + 1], u = Math.max(0, Math.min(1, ((x - l[q]) * dx + (y - l[q + 1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - l[q] - dx * u, y - l[q + 1] - dy * u), v = d + (1 - l[q + 4]) * 0.3; if (v < best) { best = v; RV.d = d; RV.w = l[q + 4]; RV.half = l[q + 5]; } } // (a used road counts more than an old one beside it)
  return RV.d < 1.3;
}

// The drawn line of a road (render-only, cached per route in a WeakMap, never in `state`): the route is a chain of tiles with
// 8-way steps, which looks like a staircase. Each tile centre is pulled toward its neighbours (3 passes of a 1-2-1 average) and
// given a small wobble, so the road bends softly; the two ends and the tiles at and next to a bridge stay put, so bridges and
// city gates still line up. One point per path tile, so caravans can walk the same curve (routePoint).
// All roads that are drawn: the roads between the cities, the tracks of the villages (`rural`, laid from the village on), new ways being
// laid (`next` of a road) and what is left of given up roads (`old`)
let lineList = [], lineState = null, lineYear = -1, lineRoutes = null;
function roadLines() {
  const then = WoodView.then; if (then) return then.lines;
  if (lineState === state && lineYear === state.year && lineRoutes === state.routes) return lineList;
  lineState = state; lineYear = state.year; lineRoutes = state.routes; lineList = state.routes.slice(); for (const v of state.villages || []) if (v.track && v.track.laid > 1) lineList.push(v.track); for (const t of state.treks || []) if (t.road && t.road.laid > 1) lineList.push(t.road);
  for (const r of state.routes) if (r.next) lineList.push(r.next); for (const o of state.traces || []) lineList.push(o); lineList.push(...gateWays(lineList.slice())); vergeOf.clear(); wayTiles = null; return lineList;
}
// The gates of all castles: tile -> [which way is outside]. `ver` changes with them: a road that passes a gate is drawn straight through it (routeCurve)
const gateMap = { at: new Map(), ver: 0, state: null, year: -1, sum: 0 }, GATE_WAY = 0.62; // (tiles from the middle of a gate over its bridge)
function gatesAt() {
  const g = gateMap; if (g.state === state && g.year === state.year) return g.at; g.state = state; g.year = state.year;
  const all = [...state.cities, ...(state.remains || [])].filter(c => c.castle); let h = 7; for (const c of all) for (const s of c.castle.segs) if (s.type === 'gate') h = Math.imul(h ^ s.i, 16777619) + 13 | 0;
  if (h === g.sum && g.world === world) return g.at; g.sum = h; g.world = world; g.ver++; g.at = new Map();
  for (const c of all) { const o = TownCastle.geo(c); c.castle.segs.forEach((s, k) => { if (s.type === 'gate') g.at.set(s.i, o.out[k]); }); } return g.at;
}
// A gate without a road gets a way of its own to the nearest road outside, if there is one near by: drawn like the track of a village (`line` = its points),
// known only to the pictures. Within the walls, and in the town round an open castle, the plan of the town does the same (townplan.js)
const gateWayOf = new WeakMap();
const pathBox = new WeakMap(); // the box round the way of a road, to leave out at once those far away
function reaches(path, x, y, d) {
  let b = pathBox.get(path); if (!b || b[4] !== path.length) { const N = world.size; b = [1e9, 1e9, -1, -1, path.length]; for (const t of path) { const X = t % N, Y = (t / N) | 0; if (X < b[0]) b[0] = X; if (Y < b[1]) b[1] = Y; if (X > b[2]) b[2] = X; if (Y > b[3]) b[3] = Y; } pathBox.set(path, b); }
  return x > b[0] - d && x < b[2] + d && y > b[1] - d && y < b[3] + d;
}
function gateWays(lines) {
  const N = world.size, out = [], used = new Set(), good = lines.filter(r => !r.old && roadDone(r)); const gates = gatesAt(); if (gates.size) for (const r of good) for (const t of r.path) if (gates.has(t)) used.add(t);
  for (const c of state.cities) {
    if (!c.castle) continue; const cs = c.castle, geo = TownCastle.geo(c); let mine = gateWayOf.get(cs.segs), region = null; if (!mine) gateWayOf.set(cs.segs, mine = new Map());
    cs.segs.forEach((s, k) => {
      if (s.type !== 'gate' || used.has(s.i) || !TownCastle.stage(c, s)) return; const n = geo.out[k], G = [s.x + 0.5, s.y + 0.5], E = [G[0] + n[0] * GATE_WAY, G[1] + n[1] * GATE_WAY]; if (!region) { region = new Set(cs.region); for (const o of cs.segs) region.add(o.i); } if (cs.open && c.footprint.includes(Math.floor(G[1] + n[1]) * N + Math.floor(G[0] + n[0]))) return;
      const way = (T, bend) => { // from the gate over its bridge and in a bow to T; null when something is in the way
        const pts = [], path = [s.i], line = [G.slice()], C = [E[0] + n[0] * bend, E[1] + n[1] * bend], m = Math.ceil(Math.hypot(T[0] - E[0], T[1] - E[1]) * 8) + 8; for (let q = 0; q <= m; q++) { const u = q / m, v = 1 - u; pts.push([E[0] * v * v + 2 * C[0] * u * v + T[0] * u * u, E[1] * v * v + 2 * C[1] * u * v + T[1] * u * u]); }
        let run = []; const end = () => { if (run.length) line.push(line.length === 1 ? run[0] : run[run.length >> 1]); run = []; }; let last = -1;
        for (const p of pts) { const x = Math.floor(p[0]), y = Math.floor(p[1]), i = y * N + x; if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1 || world.tiles[y][x] <= T0 || world.river[i] || (region.has(i) && i !== s.i && Math.hypot(p[0] - G[0], p[1] - G[1]) > 1.1)) return null; if (i !== last) { end(); path.push(i); last = i; } run.push(p); }
        line.push(T); if (line.length > path.length) line.splice(line.length - 2, line.length - path.length); return { path, line, rural: true, gate: true };
      }, T0 = T.SHALLOW;
      const near = []; for (const r of good) if (reaches(r.path, G[0], G[1], 14)) for (let q = 0; q < r.path.length; q++) { const x = r.path[q] % N - G[0], y = ((r.path[q] / N) | 0) - G[1]; if (Math.abs(x) > 13 || Math.abs(y) > 13) continue; const d = Math.hypot(x + 0.5, y + 0.5); if ((x + 0.5) * n[0] + (y + 0.5) * n[1] > 0.4 && d < 13) near.push([d, r, q]); }
      near.sort((a, b) => a[0] - b[0]); let w = null; for (const [d, r, q] of near.slice(0, 24)) if ((w = way(routeCurve(r)[q].slice(), d * 0.35))) break;
      if (!w) return; // (no road near by: no way that leads nowhere)
      const old = mine.get(s.i); if (old && old.line.length === w.line.length && old.line.every((p, q) => p[0] === w.line[q][0] && p[1] === w.line[q][1])) w = old; mine.set(s.i, w); out.push(w);
    });
  }
  return out;
}
// Where the track of a village ends it meets the drawn line of the road it joins, and in its town the crossings of the streets
function trackEnds(r, raw, pin) {
  const n = raw.length - 1, e = r.path[n], fp = r.city.footprint; let on = false;
  for (let k = 1; k <= n; k++) { const q = fp.indexOf(r.path[k]); if (q >= 0) { const p = TownPlan.corner(r.city, q); raw[k] = [p[0] / TOWN_ART, p[1] / TOWN_ART]; pin[k] = true; on = on || k === n; } }
  for (const rural of [false, true]) for (const o of roadLines()) { if (on || o === r || o.old || o.gate || !!o.rural !== rural) continue; const q = o.path.indexOf(e); if (q < 0 || (rural && q === o.path.length - 1)) continue; raw[n] = routeCurve(o)[q].slice(); on = true; }
}
const routeCurves = new WeakMap();
function routeCurve(r) {
  if (r.line) return r.line; const gates = gatesAt(), c = routeCurves.get(r);
  if (c && c.busy) return c.pts; // (two tracks that end in each other)
  if (c && c.p === r.path && c.w === world) { if (c.ver === gateMap.ver) return c.pts; const k = r.path.filter(i => gates.has(i)).join(); c.ver = gateMap.ver; if (k === c.gates) return c.pts; }
  const size = world.size, p = r.path, n = p.length, raw = p.map(i => [(i % size) + 0.5, ((i / size) | 0) + 0.5]);
  const pin = p.map((i, k) => k === 0 || k === n - 1 || !!world.river[i] || !!world.river[p[k - 1]] || !!world.river[p[k + 1]]);
  if (r.rural && !r.old) routeCurves.set(r, { busy: true, pts: raw.slice() }), trackEnds(r, raw, pin);
  for (let k = 0; k < n && n > 2; k++) { // straight through a gate and over its bridge (the tracks of the villages end in one)
    const g = gates.get(p[k]); if (!g) continue; const at = raw[k] = [(p[k] % size) + 0.5, ((p[k] / size) | 0) + 0.5], side = (j) => (raw[j][0] - at[0]) * g[0] + (raw[j][1] - at[1]) * g[1], s = k === 0 ? (side(1) >= 0 ? 1 : -1) : k === n - 1 ? (side(k - 1) >= 0 ? -1 : 1) : side(k + 1) >= side(k - 1) ? 1 : -1; pin[k] = true;
    for (const d of [1, -1]) if (k + d > 0 && k + d < n - 1 && !world.river[p[k + d]] && !gates.has(p[k + d])) { raw[k + d] = [at[0] + g[0] * s * d * GATE_WAY, at[1] + g[1] * s * d * GATE_WAY]; pin[k + d] = true; }
  }
  let pts = raw;
  for (let it = 0; it < 3; it++) pts = pts.map((q, k) => pin[k] ? raw[k] : [(pts[k - 1][0] + 2 * q[0] + pts[k + 1][0]) / 4, (pts[k - 1][1] + 2 * q[1] + pts[k + 1][1]) / 4]);
  pts = pts.map((q, k) => {
    if (pin[k] || k < 2 || k > n - 3) return q;
    const dx = pts[k + 1][0] - pts[k - 1][0], dy = pts[k + 1][1] - pts[k - 1][1], l = Math.hypot(dx, dy) || 1, wob = Math.sin(q[0] * 0.55 + q[1] * 0.4) * (dx + dy > 0 ? 0.12 : -0.12); // (from the place alone, so that a road keeps its line where only another part of it changes)
    return [q[0] - dy / l * wob, q[1] + dx / l * wob];
  });
  routeCurves.set(r, { p, w: world, pts, ver: gateMap.ver, gates: p.filter(i => gates.has(i)).join() });
  return pts;
}
// A point on a road curve at path position u (0 .. path length - 1), a Catmull-Rom spline through the curve points (tile units)
function routePoint(pts, u) {
  const n = pts.length - 1, k = Math.max(0, Math.min(n - 1, Math.floor(u))), t = Math.max(0, Math.min(1, u - k));
  if (n < 1) return pts[0];
  const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(n, k + 2)], t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

// Roads between cities (with bridges where they cross a river): soft curves (routeCurve); in the close-up a worn dirt track of
// pixels (a faint trodden verge, the road, a lighter middle where the wheels and feet go)
const routeDrawn = new WeakMap(); // road that settlers are treading -> how far `drawRoutes` has painted it (its layer stands still for a while; settlers.js draws the rest live)
function drawRoutes(lod, now) {
  const lines = (lod === 2 ? roadLines().filter(r => !r.rural) : roadLines().slice()).sort((a, b) => fadeOf(a) - fadeOf(b)); // the faint ones first
  if (lod < 2 || !lines.length) return;
  const W = canvas.width, H = canvas.height, s = cam.scale;
  const X0 = cam.x - W / 2 / s - 2, X1 = cam.x + W / 2 / s + 2, Y0 = cam.y - H / 2 / s - 2, Y1 = cam.y + H / 2 / s + 2;
  for (const r of lines) if (r.trod) { const l = routeSpans(r); routeDrawn.set(r, l.length ? l[l.length - 1][1] : 0); }
  if (lod === 4) for (const layer of WAY_LAYERS) for (const r of lines) pixWay(r, routeSpans(r), layer, X0, X1, Y0, Y1);
  ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = lod === 2 ? 'rgba(176,152,104,0.9)' : '#b79f6e'; ctx.lineWidth = lod === 2 ? 1 : Math.min(8, Math.max(1.5 * PX, s * 0.17));
  farmTracks(s, lod);
  if (lod < 4) for (const r of lines) strokeWay(r, lod, routeSpans(r), fadeOf(r));
  ctx.globalAlpha = 1;
}
const WAY_LAYERS = [[4, 'rgba(120,98,60,0.3)'], [3, '#8f7a52'], [2, '#b79f6e']];
// The stretches of a road that show: what is laid, but no farther than the settlers who tread it have come in the picture
function routeSpans(r) {
  const out = roadSpans(r); if (!Settlers.ahead(r, 0) && !Settlers.ahead(r, r.path.length - 1)) return out;
  return out.map(([a, b]) => { a = Math.ceil(a); b = Math.floor(b); while (a <= b && Settlers.ahead(r, a)) a++; while (b >= a && Settlers.ahead(r, b)) b--; return [a, b]; }).filter(p => p[1] > p[0]);
}
function pixWay(r, spans, [wd, colr], X0, X1, Y0, Y1) { // a worn track of pixels (LOD 4), one of its layers
  const pts = routeCurve(r); ctx.fillStyle = colr; ctx.globalAlpha = fadeOf(r) * (r.old && wd === 4 ? 0.5 : 1);
  for (const [u0, u1] of spans) {
    let last = null;
    for (let u = u0; ; u = Math.min(u1, u + 0.25)) {
      const pt = routePoint(pts, u);
      if (pt[0] < X0 || pt[0] > X1 || pt[1] < Y0 || pt[1] > Y1) last = null;
      else {
        const ax = Math.round(pt[0] * ART), ay = Math.round(pt[1] * ART);
        if (last && (last[0] !== ax || last[1] !== ay)) pixSeg(last[0], last[1], ax, ay, wd, cam.scale);
        last = [ax, ay];
      }
      if (u >= u1) break;
    }
  }
}
function strokeWay(r, lod, spans, al) { // a road at LOD 2-4
  const s = cam.scale, W = canvas.width, H = canvas.height;
  if (lod === 4) { for (const l of WAY_LAYERS) pixWay(r, spans, l, cam.x - W / 2 / s - 2, cam.x + W / 2 / s + 2, cam.y - H / 2 / s - 2, cam.y + H / 2 / s + 2); ctx.globalAlpha = 1; return; }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = lod === 2 ? 'rgba(176,152,104,0.9)' : '#b79f6e';
  ctx.lineWidth = lod === 2 ? 1 : Math.min(8, Math.max(1.5 * PX, s * 0.17)) * (r.rural ? 0.75 : 1); ctx.globalAlpha = al;
  const pts = routeCurve(r), st = lod === 2 ? 1 : 1 / 3;
  for (const [u0, u1] of spans) {
    ctx.beginPath();
    for (let u = u0, first = true; ; u = Math.min(u1, u + st), first = false) {
      const pt = routePoint(pts, u), x = (pt[0] - cam.x) * s + W / 2, y = (pt[1] - cam.y) * s + H / 2;
      if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      if (u >= u1) break;
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// A bridge as a pixel sprite, laid across the river where it crosses this tile: the river's own direction comes from its
// drawn course (riverCourses), so a bridge over a river that runs diagonally lies diagonally too. A bridge looks the same
// from both ends, so br_h, br_v and br_d (mirrored for the other diagonal) cover all 8 directions.
function drawBridgeSprite(px, py, s, tile) {
  const size = world.size;
  riverCourses();
  let tx = riverTan[tile * 2], ty = riverTan[tile * 2 + 1];
  if (!tx && !ty) { const x = tile % size, alongX = (x + 1 < size && world.river[tile + 1]) || (x > 0 && world.river[tile - 1]); tx = alongX ? 1 : 0; ty = alongX ? 0 : 1; }
  const d = dir8(-ty, tx) % 4, f = Math.min(1, s / ART);
  let sp = spriteCanvas(d === 0 ? 'br_h' : d === 2 ? 'br_v' : 'br_d');
  if (f < 0.97) sp = spriteScaled(sp, f);
  drawSprite(sp, px + s / 2 - sp.w * PX / 2, py + s / 2 - sp.h * PX / 2, PX, d === 3);
}
// Where the roads between cities cross the drawn water
const bridgeDecks = new WeakMap(); // route -> [{ t: path index, pts }], render-only
function roadDecks(r) {
  let m = bridgeDecks.get(r); if (m && m.w === world && m.p === r.path) return m.list;
  const cv = routeCurve(r), n = r.path.length - 1, list = []; let cur = null;
  for (let u = 0; u <= n; u += 0.06) {
    const k = Math.round(u), near = world.river[r.path[k]] || world.river[r.path[Math.max(0, k - 1)]] || world.river[r.path[Math.min(n, k + 1)]], q = routePoint(cv, u); // (beside the river it only gets planks where the drawn water really reaches the road)
    if (TownGround.river(q[0] * TOWN_ART, q[1] * TOWN_ART, near ? 3 : 0)) { if (!cur) list.push(cur = { t: k, a: u, b: u, pts: [] }); cur.b = u; cur.pts.push(q); } else cur = null;
  }
  for (const d of list) { if (d.pts.length === 1) d.pts.push([d.pts[0][0] + 0.05, d.pts[0][1]]); d.tiles = []; for (let k = Math.floor(d.a); k <= Math.ceil(d.b); k++) if (world.river[r.path[k]]) d.tiles.push(r.path[k]); d.side = r.way < 0 ? 1 : 0; } // (side: the end from which it is built)
  const whole = r.old ? list.filter(d => d.a > 0.5 && d.b < n - 0.5) : list; let from = 0, to = n; if (r.old) { while (from < n && world.river[r.path[from]]) from++; while (to > 0 && world.river[r.path[to]]) to--; } // (what is left of an old road may begin or end in the river: no half bridge there)
  bridgeDecks.set(r, { w: world, p: r.path, list: whole, from, to }); return whole;
}
// A bridge is there as a whole or not at all: it stands once all its tiles are laid (`roadShown`), and a road that is given up keeps it until little is left of the road (DECK_KEEP)
const DECK_KEEP = 0.35;
const deckLaid = (r, d) => { for (let k = Math.floor(d.a); k <= Math.ceil(d.b); k++) if (!roadTileLaid(r, k)) return false; return true; };
function roadShown(r, k) {
  if (Settlers.ahead(r, k)) return false; // the settlers who tread it have not come so far in the picture
  if (r.old) { roadDecks(r); const m = bridgeDecks.get(r); return k >= m.from && k <= m.to; }
  return roadDone(r) || (roadTileLaid(r, k) && !roadDecks(r).some(d => k > d.a - 0.5 && k < d.b + 0.5 && !deckLaid(r, d)));
}
// A new bridge is built before one's eyes, from the bank where the people are to the other: a few boards for the carpenters first, then piles, beams and planks. Nobody else sets
// foot on it before it is finished (`deckOpen`, `roadOpen`, `deckShut`). It is drawn live and not in the painted pictures: those change only every few seconds, each spot at its
// own moment (morph.js), and showed one or two stages of it at most, in patches. They leave the water open; bridges.js draws all bridges over them, at LOD 2-5.
// How far it is comes from the simulation (`state.spans`, corps.js). Bridges it knows nothing of (a street that shows in the picture some decades late, a bend of the drawn river
// that only touches the road) take the same BRIDGE_YEARS from the year they were first seen (`e.t`, `e.clock`).
// `deckBook` remembers every bridge by the place where it lies, not by its road: the way of settlers becomes a road, then a street of the town that grows over it, and it is
// the same bridge all the time. Who asks for a bridge that lies where one is already known gets what is built of it; only one at a new place is begun. A finished one stands for DECK_STAY after its road is given up, so that whoever is on the way gets over it. Render-only.
const DECK_MS = 8000, DECK_STAY = 60000, deckBook = new Map(); let bookOf = null, bookYear = 0, bookFirst = 0; // DECK_MS: only for a street's bridge that is put up again (bridges.js)
const deckId = (pts) => { const q = pts[pts.length >> 1]; return Math.round(q[0] * 8) + '|' + Math.round(q[1] * 8) + '|' + pts.length; };
function decksOver(pts, list) { // which of these bridges lie under it? (null: a good part of it lies on open water)
  let on = 0; const by = new Set(), m = pts[pts.length >> 1], near = []; for (const o of list) if (Math.abs(o.pts[0][0] - m[0]) < 5 && Math.abs(o.pts[0][1] - m[1]) < 5) near.push(o); if (!near.length) return null;
  for (const p of pts) for (const o of near) if (o.pts.some(q => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 < 0.1)) { on++; by.add(o); break; } return on >= pts.length * 0.7 ? [...by] : null;
}
const deckTiles = (pts) => { const N = world.size, s = new Set(); for (const q of pts) { const i = Math.floor(q[1]) * N + Math.floor(q[0]); if (world.river[i]) s.add(i); } return [...s]; };
function simShare(d) { let v; for (const i of d.tiles || []) { const s = bridgeAt(state, i); if (s) v = Math.min(v ?? 1, bridgeShare(state, s)); } return v; } // how far it is in the simulation (undefined: not known there)
function deckEntry(d, fresh) { // its entry in the book: { id, pts, v (0-1), t (year), clock }. `fresh`: is it a new one, if nothing is known of it?
  if (bookOf !== state || state.year - bookYear > 60 || state.year < bookYear) { deckBook.clear(); bookOf = state; bookFirst = state.year; } bookYear = state.year;
  let e = d.book; if (e && deckBook.get(e.id) === e) { e.y = state.year; e.seen = playNow(); return e; } const id = deckId(d.pts); e = deckBook.get(id);
  if (!e) { const under = decksOver(d.pts, deckBook.values()), q = simShare(d); e = { id, pts: d.pts, v: 1, t: state.year, y: 0, clock: false }; if (under) { const o = under.reduce((a, b) => (b.v > a.v ? b : a)); e.v = o.v; e.t = o.t; e.clock = o.clock; } else if (q < 1) e.v = q; else if (fresh && state.year > bookFirst) { e.v = 0; e.clock = true; } deckBook.set(id, e); }
  e.y = state.year; e.seen = playNow(); d.book = e; return e;
}
function deckDone(d, fresh, old = false) { // how much of it is built (0-1); old: the work was given up
  const e = deckEntry(d, fresh); if (e.v >= 1 || old) return e.v; const q = e.clock ? undefined : simShare(d);
  e.v = Math.max(e.v, Math.min(1, q ?? (state.year - e.t) / BRIDGE_YEARS)); return e.v;
}
// May people cross it? It is finished, in the picture too, or an army's pontoon bridge lies there
const rafts = (i) => { const p = state.pontoons && state.pontoons.get(i); return !!p && !p.real && p.ready <= state.year; };
function deckOpen(d) { if (d.tiles && d.tiles.length && d.tiles.every(rafts)) return true; const v = deckDone(d, true), e = d.book; return v >= 1 && !(e.shown < 1 && playNow() - e.at < 1000); }
const roadsOpen = new WeakMap(); // road -> looked up once a year
function roadOpen(r) { if (r.old) return true; let m = roadsOpen.get(r); if (!m || m.y !== state.year || m.p !== r.path) roadsOpen.set(r, m = { y: state.year, p: r.path, ok: roadDecks(r).every(deckOpen) }); return m.ok; }
const roadPass = (r, k) => roadShown(r, k) && !roadDecks(r).some(d => k > d.a - 0.5 && k < d.b + 0.5 && !deckOpen(d));
let shutSet = new Set(), shutYear = -1, shutOf = null; // river tiles whose bridge is not finished in the picture (looked up once a year)
function deckShut() {
  if (shutYear === state.year && shutOf === state) return shutSet; shutYear = state.year; shutOf = state; shutSet = new Set(); if (bookOf !== state) return shutSet; const live = [...deckBook.values()].filter(e => state.year - e.y < 3), up = (e) => e.v >= 1 && !(e.shown < 1 && playNow() - e.at < 1000);
  for (const e of live) if (!up(e)) for (const i of deckTiles(e.pts)) if (!rafts(i)) shutSet.add(i); if (shutSet.size) for (const e of live) if (up(e)) for (const i of deckTiles(e.pts)) shutSet.delete(i); return shutSet;
}
// The bridges of all roads: fn(road, bridge). Settlers begin theirs when they come to the bank, long before their way is a road
function eachRoadDeck(fn) {
  const known = (d) => { const e = d.book && deckBook.get(d.book.id); return e ? state.year - e.y < 3 : !!decksOver(d.pts, deckBook.values()); }; // (the settlers have arrived, but the road is not laid that far yet: their bridge stays)
  const begun = (r, d) => { if (!d.tiles.length) return deckLaid(r, d); for (let k = Math.floor(d.a); k <= Math.ceil(d.b); k++) if (world.river[r.path[k]] && roadTileLaid(r, k)) return true; return false; }; // (the road has come to the river)
  for (const r of roadLines()) if (!r.trod && fadeOf(r) >= DECK_KEEP) for (const d of roadDecks(r)) if (r.old ? deckDone(d, false, true) >= 1 : roadDone(r) || begun(r, d) || (r.laid !== undefined && known(d))) fn(r, d);
  for (const t of state.treks || []) if (t.road) for (const d of roadDecks(t.road)) if ((t.i >= d.a - 1.6 || begun(t.road, d)) && (!d.tiles.length || d.tiles.some(i => bridgeAt(state, i)))) fn(t.road, d); // (or they cross on the rafts of an army)
}
function noteDecks() { // once a year
  eachRoadDeck((r, d) => deckDone(d, !r.old, r.old)); for (const [id, e] of deckBook) if (state.year - e.y > 150 && playNow() - e.seen > DECK_STAY) deckBook.delete(id);
}
// The bridge of settlers is not drawn as a pontoon, nor the rafts of an army where a real bridge stands: there is only one bridge at a place
function underDeck(i, p) { if (p.real) return true; const N = world.size, x = i % N + 0.5, y = ((i / N) | 0) + 0.5; for (const e of deckBook.values()) if (e.v >= 1 && state.year - e.y < 3 && e.pts.some(q => (q[0] - x) ** 2 + (q[1] - y) ** 2 < 0.3)) return true; return false; }
// The bridges of the streets of a town: work begins when the street shows in the picture, which may be some decades after its tile was settled (homes.js)
const streetNew = (c, s) => { const m = c.gone === undefined && c.homes && c.homes.get(c.footprint[s.k]); return !!m && m[1] === HOME_UP && m[2] >= 0.6 && Homes.yearOf(c) - m[0] <= 200; };
const streetWays = new WeakMap(); // plan -> its bridges [{ s, pts }] (tiles)
function streetDecks(p) { // (looks at the river itself: a plan may be asked before the town view has seen it)
  let l = streetWays.get(p); if (l) return l; streetWays.set(p, l = []);
  for (const [list, lane] of [[p.streets, false], [p.lanes, true]]) for (const s of list) {
    let run = null; for (let u = 0; u <= 8.001; u += 0.1) { const k = Math.min(7, Math.floor(u + 1e-6)), j = u - k, x = s.pts[k][0] + (s.pts[k + 1][0] - s.pts[k][0]) * j, y = s.pts[k][1] + (s.pts[k + 1][1] - s.pts[k][1]) * j; if (!TownGround.river(x, y, 2)) { run = null; continue; } if (!run) l.push(run = { s, lane, pts: [], side: s.a > s.b ? 1 : 0, k0: k }); run.k1 = k; run.pts.push([x / TOWN_ART, y / TOWN_ART]); }
  }
  for (const d of l) d.tiles = d.lane ? [] : deckTiles(d.pts); return l = l.filter(d => d.pts.length > 1), streetWays.set(p, l), l;
}
// How much of the street or lane of such a bridge shows in the picture (0-1), and is the bridge a new one?
// The simulation builds the bridge of a town first and the houses beyond it when it is finished: such a bridge shows from the beginning, though no street leads on yet
function streetAhead(p, d) {
  const c = p.c, s = d.s; if (d.lane || c.fort || c.village || c.gone !== undefined || !state.spans) return false; const [a, b] = s.a < s.b ? [s.a, s.b] : [s.b, s.a], wet = (k) => k > 0 && k < c.size && world.river[c.footprint[k]] === 1 && state.spans.has(c.footprint[k]);
  return (wet(b) && beyond(c, b) >= 0) || (wet(a) && (b < c.size || beyond(c, a) === b));
}
const streetSeen = (p, d) => (streetAhead(p, d) ? 1 : d.lane ? TownPlan.laneShown(p.c, d.s) : Homes.street(p.c, d.s.k, d.s.pts[4][0], d.s.pts[4][1], laneLaid(p.c, d.s.e * 3) > 0.05)) || 0;
const streetDone = (p, d, seen) => deckDone(d, d.lane ? seen < 0.9 && p.c.gone === undefined : !streetAhead(p, d) && streetNew(p.c, d.s));
// Such a bridge is two pieces of street that meet over the river: the second one is begun when the first is done
function streetPart(p, d, v) { if (v >= 1 || !streetAhead(p, d)) return v; const c = p.c, b = Math.max(d.s.a, d.s.b); return b < c.size && world.river[c.footprint[b]] ? Math.min(1, v * 2) : Math.max(0, v * 2 - 1); }
// How far each part of the work is when v of all is done: [boards, piles, beams, planks], each from both banks to the middle
const deckWork = (v) => [v / 0.08, (v - 0.06) / 0.3, (v - 0.24) / 0.3, (v - 0.46) / 0.52].map(q => clamp(q, 0, 1));
// How far the drawn water reaches from the middle of a river tile along each arm of a pontoon bridge: [[dx, dy, tiles]], render-only
const pontoonArms = new WeakMap();
function armsOf(i, p) {
  let m = pontoonArms.get(p); if (m && m.n === p.links.length) return m.L; const N = world.size, x = i % N + 0.5, y = ((i / N) | 0) + 0.5;
  const L = p.links.map(j => { const dx = (j % N) + 0.5 - x, dy = ((j / N) | 0) + 0.5 - y; let u = world.river[j] ? 1 : 0.1; if (u < 1) for (let k = 0.05; k <= 1; k += 0.03) if (TownGround.river((x + dx * k) * TOWN_ART, (y + dy * k) * TOWN_ART, 4)) u = k; return [dx, dy, u]; });
  pontoonArms.set(p, { n: p.links.length, L }); return L;
}
// The tracks from the lanes of the fields to the village or the road (Farm.net)
function farmTracks(s, lod) {
  const W = canvas.width, H = canvas.height, X = (v) => (v / TOWN_ART - cam.x) * s + W / 2, Y = (v) => (v / TOWN_ART - cam.y) * s + H / 2, box = [cam.x - W / 2 / s, cam.y - H / 2 / s, cam.x + W / 2 / s, cam.y + H / 2 / s];
  // the canals, channels and ponds of the paddies: first all banks, then all beds, then all water, so that nothing lies between two that meet. Far away (LOD 2) a line of
  // water is all there is room for; it is drawn there as well, or the water of the fields went out when one zoomed away
  const far = lod < 3, wet = (far ? Farm.farWater(...box) : Farm.nets(...box).flatMap(net => net.ditches)).filter(d => d.wear > 0.05 && X(d.x1) > 0 && X(d.x0) < W && Y(d.y1) > 0 && Y(d.y0) < H); ctx.lineCap = ctx.lineJoin = 'round';
  for (let z = far && s < 4 ? 2 : 0; z < 3; z++) for (const d of wet) {
    if (z === 2 && (!d.lv || d.wear < 0.6)) continue; const fill = z === 2 ? 0.4 + d.lv * 0.15 : 1, more = z ? 0 : 1.3; ctx.strokeStyle = ctx.fillStyle = z === 2 ? '#4c8fb5' : z ? (d.lv ? '#6a583a' : '#a08a60') : d.lv ? '#6d5a3a' : '#8f7a50'; ctx.globalAlpha = Math.min(1, d.wear * 1.2) * (far ? clamp(0.45 + s * 0.09, 0, 1) : 1);
    if (d.pond) for (const q of d.pond) { ctx.beginPath(); ctx.arc(X(q[0]), Y(q[1]), Math.max(far ? 0.9 : 0, (q[2] * fill + more) / TOWN_ART * s), 0, 7); ctx.fill(); }
    else { ctx.lineWidth = Math.max(z ? 1 : 1.6, (5.2 * (0.35 + 0.65 * d.k) * fill + more * 2) / TOWN_ART * s); ctx.beginPath(); for (const q of d.pts) ctx.lineTo(X(q[0]), Y(q[1])); ctx.stroke(); }
  }
  if (far) { ctx.globalAlpha = 1; return; }
  ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  ctx.globalAlpha = 1; ctx.strokeStyle = '#ab9565'; ctx.lineWidth = Math.max(1, s * 0.075);
  for (const net of Farm.nets(cam.x - W / 2 / s, cam.y - H / 2 / s, cam.x + W / 2 / s, cam.y + H / 2 / s)) for (const l of net.links) { ctx.beginPath(); l.forEach((q, k) => { const x = (q[0] / TOWN_ART - cam.x) * s + W / 2, y = (q[1] / TOWN_ART - cam.y) * s + H / 2; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); }
}
// The way of a village's cart (render-only): first its own track, then the drawn roads of others, one point per tile of `v.path`
const cartWays = new WeakMap();
function cartWay(v) {
  let m = cartWays.get(v); if (m && m.path === v.path && state.year < m.till) return m.pts;
  const own = routeCurve(v.track), lines = roadLines(), N = world.size; let cur = null;
  const pts = v.path.map((t, k) => { if (k < own.length) return own[k]; if (!cur || !cur.path.includes(t)) cur = lines.find(r => r !== v.track && r.path.includes(t) && r.path.includes(v.path[Math.min(k + 1, v.path.length - 1)])) || lines.find(r => r !== v.track && r.path.includes(t)); return cur ? routeCurve(cur)[cur.path.indexOf(t)] : [t % N + 0.5, ((t / N) | 0) + 0.5]; });
  while (pts.length > 3 && pts.length > own.length && !lines.some(r => r.path.includes(v.path[pts.length - 1]))) pts.pop(); // (the last steps to the middle of the town, where no road runs: he stops at its edge)
  cartWays.set(v, { path: v.path, pts, till: state.year + 10 }); return pts;
}
const VILLAGE_CARGO = { rice: 'grain', grain: 'grain', orchard: 'fruit', cattle: 'cattle', spice: 'spice', timber: 'timber', charcoal: 'charcoal', fish: 'fish', salt: 'salt', quarry: 'stone', mine: 'iron', wool: 'wool', horse: 'hay', cheese: 'jars', wine: 'casks', tea: 'bales', silk: 'bales', olive: 'jars', honey: 'jars', date: 'fruit', camel: 'cattle', incense: 'jars', tar: 'casks', fur: 'furs', reindeer: 'furs', clay: 'jars', peat: 'turf', oyster: 'fish', kelp: 'kelp' };
// What a caravan carries on this leg (render-only): the good the city it leaves has most to spare and the other city is short of; a covered wagon when there is nothing in particular
function caravanGoods(from, to) {
  let best = 0, bs = 1; if (from.stock && to.stock) for (let k = 1; k < 8; k++) { const sc = (from.stock[k] - stockTarget(from, k)) - Math.max(0, to.stock[k] - stockTarget(to, k)); if (sc > bs) { bs = sc; best = k; } }
  return CARAVAN_CARGO[best]; // same order as RES_NAMES (0 = nothing in particular)
}
// The drawn parts of a road (path positions): all of it once finished, else the stretch laid from each end (roadTileLaid)
function roadSpans(r) {
  const n = r.path.length;
  if (roadDone(r)) return [[0, n - 1]];
  const out = laidSpans(r); for (const d of roadDecks(r)) if (!deckLaid(r, d)) for (const p of out) { if (p[0] < d.a && p[1] > d.a) p[1] = d.a; else if (p[1] > d.b && p[0] < d.b) p[0] = d.b; } // (up to the bank, while the bridge is not finished)
  return out.filter(p => p[1] > p[0]);
}
function laidSpans(r) {
  const n = r.path.length;
  const l = Math.floor(r.laid), way = roadWay(r); if (way) return l > 1 ? [way > 0 ? [0, l - 1] : [n - l, n - 1]] : [];
  const A = Math.ceil(l / 2), B = Math.floor(l / 2), out = [];
  if (A > 0) out.push([0, Math.min(n - 1, A - 0.5)]);
  if (B > 0) out.push([Math.max(0, n - B - 0.5), n - 1]);
  return out;
}
// Road builders at work (LOD 3-4): at each unfinished end of a road a pile of stones and a worker swinging a pick
function drawRoadWorks(lod, now) {
  const W = canvas.width, H = canvas.height, s = cam.scale;
  for (const r of roadLines()) {
    if (r.rural || roadDone(r)) continue;
    const n = r.path.length, pts = routeCurve(r);
    for (const [u, dir] of roadEnds(r)) {
      const pt = routePoint(pts, u), x = (pt[0] - cam.x) * s + W / 2, y = (pt[1] - cam.y) * s + H / 2;
      if (x < -s || y < -s || x > W + s || y > H + s) continue;
      const nx = routePoint(pts, Math.max(0, Math.min(n - 1, u + dir * 0.5))), face = nx[0] >= pt[0] ? 1 : -1, sw = Math.sin(now / 260 + u) > 0;
      ctx.fillStyle = '#8f8a80'; ctx.fillRect(x - face * s * 0.3 - s * 0.1, y + s * 0.02, s * 0.2, s * 0.1); // stones
      ctx.fillStyle = '#6d6a63'; ctx.fillRect(x - face * s * 0.3 - s * 0.05, y - s * 0.04, s * 0.1, s * 0.07);
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(x - s * 0.04, y - s * 0.2, s * 0.08, s * 0.16); // the worker
      ctx.fillStyle = '#f0d2a8'; ctx.fillRect(x - s * 0.035, y - s * 0.28, s * 0.07, s * 0.07);
      ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x - s * 0.035, y - s * 0.04, Math.max(PX, s * 0.03), s * 0.06); ctx.fillRect(x + s * 0.01, y - s * 0.04, Math.max(PX, s * 0.03), s * 0.06);
      ctx.fillStyle = '#5a3d22'; // the pick: up, then down
      if (sw) ctx.fillRect(x + face * s * 0.04, y - s * 0.34, Math.max(PX, s * 0.03), s * 0.16);
      else ctx.fillRect(x + (face > 0 ? s * 0.04 : -s * 0.2), y - s * 0.12, s * 0.16, Math.max(PX, s * 0.03));
      ctx.fillStyle = '#b8bec6'; ctx.fillRect(sw ? x + face * s * 0.02 - s * 0.03 : x + face * s * 0.19 - s * 0.015, sw ? y - s * 0.36 : y - s * 0.14, sw ? s * 0.09 : Math.max(PX, s * 0.03), sw ? Math.max(PX, s * 0.03) : s * 0.08);
    }
  }
}
// A wagon with its team in the pixel-art layer (x, y on the screen, going `a` radians): a little bigger than life, else it could not be seen
function drawFarCart(cargo, load, a, x, y, gone) { const f = 0.24 * Math.min(1, cam.scale / ART), sp = spriteScaled(Wagons.small(cargo, a, load, Math.floor(gone * 6) & 1), f); drawSprite(sp, x - sp.w * PX / 2, y - sp.h * PX * 0.62, PX, false); }
function drawCaravans(lod, now) { if (lod >= 2) { Traffic.far(lod, now); Settlers.far(lod, now); } } // the wagons on the roads (traffic.js)

// Armies that landed from the sea camp on the beachhead
function drawLandings(lod, now) {
  if (!state.landings.length) return;
  const W = canvas.width, H = canvas.height, s = cam.scale; const camps = lod > 2 ? TownLife.encamped(now) : [];
  for (const L of state.landings) {
    const x = (L.x - cam.x) * s + W / 2, y = (L.y - cam.y) * s + H / 2;
    if (x < -s * 2 || y < -s * 2 || x > W + s * 2 || y > H + s * 2) continue;
    const col = state.nations[L.nation].color;
    if (lod < 3) { ctx.fillStyle = '#000'; ctx.fillRect(x - 2, y - 2, 6, 6); ctx.fillStyle = col; ctx.fillRect(x - 1, y - 1, 4, 4); continue; }
    if (s >= 16 && artOn) for (let k = 0; k < 3; k++) drawSprite(spriteCanvas('tent', col), x + s * (0.2 + k * 0.28) - 4.5 * PX, y + s * (0.5 + (k % 2) * 0.25) - 6 * PX, PX); // pixel tents
    else { const e = camps.find(q => q.v.beach && q.v.x === Math.floor(L.x) && q.v.y === Math.floor(L.y)); ctx.fillStyle = '#d9d2c0'; for (let k = 0; k < 3; k++) { const t = e ? TownLife.raised(e, now, k * 2) : 1; if (t > 0) tri(x + s * (0.2 + k * 0.28), y + s * (0.5 - 0.2 * t + (k % 2) * 0.25), s * 0.16, s * 0.2 * t); } }
    ctx.fillStyle = '#4b3320'; ctx.fillRect(x + s * 0.45, y - s * 0.1, Math.max(PX, s * 0.04), s * 0.4); ctx.fillStyle = col; ctx.fillRect(x + s * 0.5, y - s * 0.1, s * 0.25, s * 0.15);
  }
}

// City names
function drawCityNames(lod) {
  if (lod < 2) return;
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size;
  ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  for (const c of state.cities) {
    if (state.owner[c.y * size + c.x] < 0 || Settlers.coming(c)) continue;
    if ((lod === 2 && !(c.capital || c.size >= 22)) || (c.fort && lod < 3)) continue;
    const px = (c.x - cam.x) * s + W / 2 + s / 2, py = (c.y - cam.y) * s + H / 2 - s * (c.capital ? 0.75 : 0.35);
    if (px < -100 || py < -40 || px > W + 100 || py > H + 40) continue;
    pixText(c.name, px, py, lod === 2 || c.fort ? 10 : clamp(s * 0.8, 10, 15), c.capital ? '#ffe08a' : c.fort ? '#c9d2dc' : '#f4efe0', c.capital);
  }
  if (lod >= 3) for (const v of state.villages || []) if (v.town && !Settlers.coming(v)) { // mining towns are the only places in the country with a name on the map
    const px = (v.x - cam.x) * s + W / 2 + s / 2, py = (v.y - cam.y) * s + H / 2 - s * 0.35; if (px > -100 && py > -40 && px < W + 100 && py < H + 40) pixText(v.name, px, py, 10, '#e6d3b0');
  }
}

// Wildfires and battle fires: flames and smoke over burning forest
function drawFires(lod, now) {
  if (!state.fires.size || lod !== 2) return; // (closer up: HouseFire.wood)
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size;
  for (const i of state.fires.keys()) {
    const px = ((i % size) - cam.x) * s + W / 2, py = (((i / size) | 0) - cam.y) * s + H / 2;
    if (px < -s || py < -s || px > W + s || py > H + s) continue;
    ctx.fillStyle = '#ff7a1a'; ctx.fillRect(px + s * 0.2, py + s * 0.2, Math.max(2, s * 0.6), Math.max(2, s * 0.6));
  }
}

// Rivers. Far and mid view: the smooth river courses (riverCourses) as lines, each as wide as it is.
// Near and close-up: the rivers are part of the fine ground picture; the current over them is drawn by RiverFlow (flow.js).
function drawRivers(lod, now) {
  const W = canvas.width, H = canvas.height, s = cam.scale;
  const X0 = cam.x - W / 2 / s - 2, X1 = cam.x + W / 2 / s + 2, Y0 = cam.y - H / 2 / s - 2, Y1 = cam.y + H / 2 / s + 2;
  const vis = (q) => q[0] > X0 && q[0] < X1 && q[1] > Y0 && q[1] < Y1;
  if (lod <= 2) {
    ctx.strokeStyle = lod === 1 ? COLORS[T.SHALLOW] : '#3e7eae'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const c of riverCourses()) for (let k = 0; k < c.pts.length - 1; k++) {
      if (!vis(c.pts[k]) && !vis(c.pts[k + 1])) continue;
      ctx.lineWidth = Math.max(lod === 1 ? 0.75 : 1, c.wd[k] * s * (lod === 1 ? 1.3 : 1));
      ctx.beginPath();
      for (let j = 0; j <= 3; j++) { const pt = routePoint(c.pts, k + j / 3), x = (pt[0] - cam.x) * s + W / 2, y = (pt[1] - cam.y) * s + H / 2; if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    }
    return;
  }
}

// Gold border between an overlord and its colony
const vassalPair = (a, b) => a >= 0 && b >= 0 && (state.vassals.get(a)?.lord === b || state.vassals.get(b)?.lord === a);

// ---------- the main draw ----------
// ---------- cached terrain for the far and mid views ----------
// Terrain, nation tint and borders of the whole map are painted into an offscreen picture (2x2 pixels per tile) once per
// simulation year and then just scaled onto the screen. This replaces about 100,000 fillRect calls per frame.
const TERRAIN_K = 2;
const terrainCache = { cv: null, ctx: null, img: null, px: null, state: null, year: -1 };
const rgbCache = new Map();
function rgbOfColor(str) { // '#rrggbb' or 'rgb(r,g,b)' -> [r, g, b] (cached)
  let v = rgbCache.get(str);
  if (!v) {
    if (str[0] === '#') v = [1, 3, 5].map(k => parseInt(str.substr(k, 2), 16));
    else if (str.startsWith('hsl')) { // nations born in a revolt get 'hsl(h, s%, l%)'
      const [h, s, l] = str.match(/[\d.]+/g).map(Number), sat = s / 100, lig = l / 100, a = sat * Math.min(lig, 1 - lig);
      const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (lig - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
      v = [f(0), f(8), f(4)];
    } else v = str.match(/\d+/g).map(Number);
    rgbCache.set(str, v);
  }
  return v;
}
const packRgb = (r, g, b) => (255 << 24) | (b << 16) | (g << 8) | r;
function layer(tc, name, W) {
  if (!tc[name] || tc[name].cv.width !== W) {
    const cv = document.createElement('canvas'); cv.width = cv.height = W;
    const c = cv.getContext('2d'), img = c.createImageData(W, W);
    tc[name] = { cv, ctx: c, img, px: new Uint32Array(img.data.buffer) };
  }
  return tc[name];
}
// Built once in full, then each year only the tiles that look different (owner, border, war, burnt wood, a repainted field) are done
// again. `cols` keeps the plain ground colour per tile; it is a new array only when a colour changed (ensureFineGround relies on it).
function buildTerrainCache() {
  const N = world.size, K = TERRAIN_K, W = N * K, tc = terrainCache, owner = Settlers.owners(), nat = state.nations, wars = state.wars;
  const all = layer(tc, 'all', W), tint = layer(tc, 'tint', W), px = all.px, tp = tint.px, mix = Math.min(1, 0.45 * SETTINGS.tint), lo = fineGround.world === world ? fineGround.lo : null;
  const WAR = packRgb(255, 42, 42), VASSAL = packRgb(224, 180, 60), PLAIN = packRgb(17, 17, 17), REBEL = packRgb(255, 42, 42), LINE = [0, PLAIN, WAR, VASSAL, REBEL], borders = [], nc = nat.map(landColor), look = nat.map(n => (n ? n.color + (n.rebel ? 'r' : '') : '')).join() + '|' + SETTINGS.tint;
  let full = tc.world !== world || tc.state !== state || tc.look !== look || tc.lo !== lo || !tc.code;
  const eco = world.eco, wood = state.wood, colourOf = (i) => { // the untouched land: a wood by how dense it is, a plain that dries up (or a desert that turns green) a mix of both
    const t = world.tiles[(i / N) | 0][i % N], d = wood && t !== T.FOREST ? wood.dry[i] / Forest.DRY : 0; let c = rgbOfColor(t === T.FOREST ? FOREST_SHADE[world.dens[i] >> 5] : tileColorAt(i % N, (i / N) | 0));
    if ((t === T.PLAIN && d > 0) || (t === T.DESERT && d < 1)) { const p = rgbOfColor(COLORS[T.PLAIN]), q = rgbOfColor(COLORS[T.DESERT]); c = p.map((v, k) => v + (q[k] - v) * (t === T.PLAIN ? d * 0.7 : 0.4 + d * 0.6)); } return packRgb(c[0] | 0, c[1] | 0, c[2] | 0);
  }, lookOf = (i) => (wood ? (wood.land[i] === T.FOREST ? 128 + (world.dens[i] >> 5) : wood.land[i] * 9 + wood.dry[i]) : 0);
  if (tc.world !== world || !tc.cols) { // the colours of the untouched land
    tc.base = new Uint32Array(N * N); tc.lost = new Set(); tc.seen = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) { tc.base[i] = colourOf(i); tc.seen[i] = lookOf(i); } tc.eco = eco && eco.ver; tc.ecoOf = state;
    tc.cols = tc.base.slice(); full = true;
  }
  if (!tc.code || tc.code.length !== N * N) { tc.code = new Int32Array(N * N); tc.dirty = new Uint8Array(N * N); }
  const dirty = tc.dirty; let cols = tc.cols; const paint = (i, v) => { if (cols[i] === v) return; if (cols === tc.cols) cols = cols.slice(); cols[i] = v; dirty[i] = 1; }, lost = new Set(state.loss.keys());
  if (eco && (tc.eco !== eco.ver || tc.ecoOf !== state)) { tc.eco = eco.ver; tc.ecoOf = state; for (let i = 0; i < N * N; i++) { const v = lookOf(i); if (v !== tc.seen[i]) { tc.seen[i] = v; tc.base[i] = colourOf(i); if (!lost.has(i)) paint(i, tc.base[i]); } } } // woods and deserts that changed
  for (const i of tc.lost) if (!lost.has(i)) paint(i, tc.base[i]);
  for (const i of lost) { const c = rgbOfColor(tileColorAt(i % N, (i / N) | 0)); paint(i, packRgb(c[0] | 0, c[1] | 0, c[2] | 0)); }
  const kind = new Uint8Array(129 * 129).fill(1); for (const k of wars) { const [p, q] = pairIds(k); kind[(p + 1) * 129 + q + 1] = kind[(q + 1) * 129 + p + 1] = 2; } // border between two owners: 1 plain, 2 war, 3 vassal
  for (const [v, l] of state.vassals) for (const [p, q] of [[v, l.lord], [l.lord, v]]) if (kind[(p + 1) * 129 + q + 1] !== 2) kind[(p + 1) * 129 + q + 1] = 3;
  for (const n of nat) if (n && n.tiles > 0 && n.rebel) { const p = n.id, q = n.rebel.of.id; kind[(p + 1) * 129 + q + 1] = kind[(q + 1) * 129 + p + 1] = 4; } // a civil war: a dotted line, no border yet
  let x0 = N, y0 = N, x1 = -1, y1 = -1, dyed = full; const code = tc.code; // dyed: the colours of the nations are others than before
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const o = owner[i], r = x + 1 < N ? owner[i + 1] : o, d = y + 1 < N ? owner[i + N] : o; let cd = o + 1;
    if (r !== o) { const k = kind[(o + 1) * 129 + r + 1]; cd |= k << 8; borders.push(i, 0, k - 1); } if (d !== o) { const k = kind[(o + 1) * 129 + d + 1]; cd |= k << 11; borders.push(i, 1, k - 1); }
    if (!full && cd === code[i] && !dirty[i]) continue;
    code[i] = cd; dirty[i] = 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    const p = y * K * W + x * K, g = cols[i], t = o >= 0 ? nc[o] : null, tv = t ? packRgb(t[0] | 0, t[1] | 0, t[2] | 0) : 0;
    for (let e = 0; e < 4; e++) { // the far views show the fine ground, shrunk
      const q = p + (e & 1) + (e >> 1) * W; let v = lo ? lo[q] : g; if (tp[q] !== tv) { tp[q] = tv; dyed = true; }
      if (t) { const R = v & 255, G = (v >>> 8) & 255, B = (v >>> 16) & 255; v = packRgb((R + (t[0] - R) * mix) | 0, (G + (t[1] - G) * mix) | 0, (B + (t[2] - B) * mix) | 0); } px[q] = v;
    }
    const kr = (cd >> 8) & 7, kd = (cd >> 11) & 7, dot = (x + y) & 1; // (a dotted line: every other tile)
    if (r !== o && !(kr === 4 && dot)) px[p + 1] = px[p + W + 1] = LINE[kr]; if (d !== o && !(kd === 4 && dot)) px[p + W] = px[p + W + 1] = LINE[kd];
  }
  if (x1 >= 0) for (const l of [all, tint]) l.ctx.putImageData(l.img, 0, 0, x0 * K, y0 * K, (x1 - x0 + 1) * K, (y1 - y0 + 1) * K);
  if (!dyed) { const b = tc.borders; dyed = !b || b.length !== borders.length; for (let k = 0; !dyed && k < borders.length; k++) dyed = b[k] !== borders[k]; } if (dyed) tc.realms = (tc.realms || 0) + 1; // (goes up when tint or borders look different: they lie in still pictures)
  tc.cv = all.cv; tc.borders = borders; tc.cols = cols; tc.lost = lost; tc.look = look; tc.lo = lo; tc.world = world;
  tc.state = state; tc.year = state.year; tc.tintSet = SETTINGS.tint;
}
function ensureTerrainCache() { // at most a few times a second, however fast the years go by
  const tc = terrainCache, now = performance.now(), other = tc.state !== state || tc.world !== world || tc.tintSet !== SETTINGS.tint || tc.year < 0; if (!other && tc.year === state.year) return;
  if (!other && now - (tc.at || 0) < (cam.scale >= TOWN_ZOOM ? 1200 : cam.scale >= 6 ? 500 : 180)) { showSoon(); return; } buildTerrainCache(); tc.at = now;
}
const BORDER_COLORS = ['#111', '#ff2a2a', '#e0b43c', '#ff2a2a'];
// the tint of a nation's land; rebels still show much of the colour of the realm they rise against
function landColor(n) { if (!n) return [0, 0, 0]; const a = rgbOfColor(n.color); if (!n.rebel) return a; const b = rgbOfColor(n.rebel.of.color); return a.map((v, k) => v * 0.4 + b[k] * 0.6); }
// Near and close-up views: the fine ground picture (rivers included) and the nation tint from the cache, so the tile loop
// only paints details. Only the part of the ground picture on screen is drawn.
function drawGroundCache(only) { // only < 0: just bring the picture up to date
  const s = cam.scale, N = world.size, x = (0 - cam.x) * s + canvas.width / 2, y = (0 - cam.y) * s + canvas.height / 2, K = FINE_K;
  ensureFineGround(); const t0 = performance.now(), go = renewPaint(), all = go && fineFarms(share(cam.scale >= TOWN_ZOOM ? 2 : 8)); if (go) spent(t0); if (!all && cam.scale < TOWN_ZOOM) idleWork('fine ground', ms => cam.scale < TOWN_ZOOM && fineGround.world === world && !fineFarms(ms)); // (in the town view only what shows in the gaps)
  if (only < 0) return;
  ctx.imageSmoothingEnabled = s < K; ctx.imageSmoothingQuality = s < 4 ? 'medium' : 'low'; // (medium makes a set of smaller copies of the whole picture first)
  const n = N / FINE_BLOCK, S = FINE_BLOCK * s, at = (o, k) => Math.round(o + k * S); // (whole screen pixels at the edges of the blocks: no seams)
  for (let by = Math.max(0, Math.floor(-y / S)); by < n && at(y, by) < canvas.height; by++) for (let bx = Math.max(0, Math.floor(-x / S)); bx < n && at(x, bx) < canvas.width; bx++) ctx.drawImage(fineGround.blocks[by * n + bx].cv, at(x, bx), at(y, by), at(x, bx + 1) - at(x, bx), at(y, by + 1) - at(y, by));
  const far = farRockAlpha(s); if (far > 0) { ctx.imageSmoothingEnabled = true; ctx.globalAlpha = far; ctx.drawImage(fineGround.rockCv, x, y, N * s, N * s); ctx.globalAlpha = 1; }
  ctx.imageSmoothingEnabled = false;
}
function drawBorderPieces(bs, bt) {
  const tc = terrainCache, W = canvas.width, H = canvas.height, s = cam.scale, N = world.size, b = tc.borders;
  for (let k = 0; k < b.length; k += 3) {
    const i = b[k], px = ((i % N) - cam.x) * s + W / 2, py = (((i / N) | 0) - cam.y) * s + H / 2;
    if (s >= 16) { const j = b[k + 1] ? i + N : i + 1; if (isWater(world, i % N, (i / N) | 0) || isWater(world, j % N, (j / N) | 0)) continue; } // no lines along the shore up close
    if (px < -s || py < -s || px > W + s || py > H + s) continue;
    ctx.fillStyle = BORDER_COLORS[b[k + 2]];
    if (b[k + 2] === 3) { const w = Math.max(bt, 2), h = Math.max(2, bs * 0.45); if (s < 6 && ((i % N) + ((i / N) | 0)) & 1) continue; if (b[k + 1] === 0) ctx.fillRect(px + bs - w, py + bs * 0.25, w, h); else ctx.fillRect(px + bs * 0.25, py + bs - w, h, w); continue; }
    if (b[k + 1] === 0) ctx.fillRect(px + bs - bt, py, bt, bs); else ctx.fillRect(px, py + bs - bt, bs, bt);
  }
}
// Layers that stand still (ground, woods, towns) are painted once into a picture of the size of the screen, which is then only copied. When the map is
// dragged the picture is moved along and only the strips that come into view are painted (before, everything was painted anew in every frame of a drag:
// more than half of the time in a wood). Only while one zooms are they drawn straight to the screen.
const stillLayers = new Map(); let stillCam = '', stillFor = 0, movedAt = 0 /* (when the camera moved last) */, stillScale = 0, zooming = true, stillSpare = null;
function stillFrame() { // once per frame, before the layers
  const k = [cam.x, cam.y, cam.scale, canvas.width, canvas.height].join(); stillFor = k === stillCam ? stillFor + 1 : 0; if (!stillFor) movedAt = performance.now(); stillCam = k; zooming = cam.scale !== stillScale; stillScale = cam.scale; stillDone = false;
}
let stillTimer = 0;
// wait: ms a picture is kept at least when only its content changed. parts (if the layer can tell which parts of it changed): { now(): a counter, paint(since): paints
// what changed after that count, due(since): is there something that must not wait? }
// The picture is STILL_ROOM pixels bigger than the screen on every side. A strip that comes into view is painted that much wider at once (`valid` = what is painted), so most
// frames of a drag only copy. For that `paint` is called with the camera moved aside: it has to go by `cam` alone, never by bounds worked out before. (Layers with `parts` have no such room: their strips cost next to nothing)
const STILL_ROOM = 160, STILL_AHEAD = new Set(['ground', 'yards', 'towns', 'tall', 'before']); let stillAside = false, stillDone = false; // aside: painting outside of the screen; done: a layer has been painted anew in this frame (the others wait for the next one)
const dropStill = () => { for (const l of stillLayers.values()) l.key = ''; }; // everything that stands still is painted anew (another level at the same zoom)
function drawStill(name, key, paint, wait = 0, parts = null) {
  if (zooming) { paint(); return; } if (wait && drawMs > 20) wait = Math.max(wait, Math.min(900, drawMs * 8)); // (on a slow machine painting the layers anew was most of a frame)
  let l = stillLayers.get(name); if (!l) { const cv = document.createElement('canvas'); stillLayers.set(name, l = { cv, c: cv.getContext('2d'), key: '' }); }
  const W = canvas.width, H = canvas.height, s = cam.scale, main = ctx, now = parts && parts.at || performance.now(), M = !parts && STILL_AHEAD.has(name) ? STILL_ROOM : 0, CW = W + 2 * M, CH = H + 2 * M; if (stillFor < 1) wait = Math.max(wait, 400);
  let X = M, Y = M, ok = l.key !== '' && l.state === state && l.s === s && l.cv.width === CW && l.cv.height === CH; // (X, Y): where the corner of the screen lies in the picture
  const fill = (fn, x0, y0, x1, y1) => { // paint this part of the picture, a piece of the size of the screen at a time
    const c = l.c, cx = cam.x, cy = cam.y; try {
      for (let y = y0; y < y1; y += H) for (let x = x0; x < x1; x += W) {
        const w = Math.min(W, x1 - x), h = Math.min(H, y1 - y); c.save(); c.setTransform(1, 0, 0, 1, x, y); c.globalAlpha = 1; c.beginPath(); c.rect(0, 0, w, h); c.clip();
        cam.x = cx + (x - X - 1e-4) / s; cam.y = cy + (y - Y - 1e-4) / s; /* (a place just between two pixels falls to the same one in every piece) */ stillAside = x !== X || y !== Y || w < W || h < H; ctx = c; try { fn(); } finally { ctx = main; c.restore(); }
      }
    } finally { cam.x = cx; cam.y = cy; stillAside = false; }
  };
  if (ok) { const a = (cam.x - l.x) * s, b = (cam.y - l.y) * s, dx = Math.round(a), dy = Math.round(b); X = M + dx; Y = M + dy; const v = l.valid; ok = Math.abs(a - dx) < 0.03 && Math.abs(b - dy) < 0.03 && X < v[2] - W * 0.2 && X + W > v[0] + W * 0.2 && Y < v[3] - H * 0.2 && Y + H > v[1] + H * 0.2; }
  const late = ok && l.key !== key, all = !ok || (late && !parts && now - l.at >= wait && !stillDone);
  if (all) {
    if (l.cv.width !== CW || l.cv.height !== CH) { l.cv.width = CW; l.cv.height = CH; } else l.c.clearRect(0, 0, CW, CH);
    X = Y = M; l.key = ''; stillDone = true; const mark = parts && parts.now(); fill(paint, M, M, M + W, M + H); l.valid = [M, M, M + W, M + H]; l.key = key; l.x = cam.x; l.y = cam.y; l.s = s; l.state = state; l.at = now; l.mark = mark;
  } else {
    let v = l.valid;
    if (X < 0 || Y < 0 || X + W > CW || Y + H > CH) { // over the edge of the picture: what is there is moved so that the screen lies in the middle again
      const mx = M - X, my = M - Y; if (!stillSpare) { const cv = document.createElement('canvas'); stillSpare = { cv, c: cv.getContext('2d') }; } const q = stillSpare; if (q.cv.width !== CW || q.cv.height !== CH) { q.cv.width = CW; q.cv.height = CH; } else q.c.clearRect(0, 0, CW, CH);
      q.c.drawImage(l.cv, mx, my); stillSpare = { cv: l.cv, c: l.c }; l.cv = q.cv; l.c = q.c; l.x -= mx / s; l.y -= my / s; X = Y = M; // (reckoned from the picture, not from the camera: no error adds up)
      v = l.valid = [Math.max(0, v[0] + mx), Math.max(0, v[1] + my), Math.min(CW, v[2] + mx), Math.min(CH, v[3] + my)];
    }
    if (X < v[0]) { const x = Math.max(0, Math.min(X, v[0] - M)); fill(paint, x, v[1], v[0], v[3]); v[0] = x; } if (X + W > v[2]) { const x = Math.min(CW, Math.max(X + W, v[2] + M)); fill(paint, v[2], v[1], x, v[3]); v[2] = x; }
    if (Y < v[1]) { const y = Math.max(0, Math.min(Y, v[1] - M)); fill(paint, v[0], y, v[2], v[1]); v[1] = y; } if (Y + H > v[3]) { const y = Math.min(CH, Math.max(Y + H, v[3] + M)); fill(paint, v[0], v[3], v[2], y); v[3] = y; }
    if (late && parts && (now - l.at >= Math.min(wait, 200) || parts.due(l.mark))) { const mark = parts.now(); fill(() => parts.paint(l.mark), ...v); l.mark = mark; l.key = key; l.at = now; }
    else if (late && !stillTimer && !animating()) stillTimer = setTimeout(() => { stillTimer = 0; requestDraw(); }, Math.max(wait, 30));
  }
  const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false; ctx.drawImage(l.cv, X, Y, W, H, 0, 0, W, H); ctx.imageSmoothingEnabled = sm;
}
function drawTerrainCache() {
  const tc = terrainCache, s = cam.scale, N = world.size;
  ensureTerrainCache();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tc.cv, (0 - cam.x) * s + canvas.width / 2, (0 - cam.y) * s + canvas.height / 2, N * s, N * s);
}

// ---------- pixel-art layer ----------
// In the near and close-up views (LOD 3-4) every object (buildings, people, castles, camps, caravans, ships, soldiers,
// effects) is drawn into an offscreen picture at a low resolution (ART art pixels per tile, or one per screen pixel
// below that), then turned into pixel art: see-through edges become solid or empty by an ordered (Bayer) pattern and
// every solid shape gets a dark outline (a darker shade of the pixel next to it); the picture is then scaled up without
// smoothing. The art pixels are tied to the world, so they do not swim when the camera moves. Render-only.
// Ground, roads, rivers and city streets stay on the main canvas. Drawing code keeps using screen coordinates: the layer's
// transform maps them to art pixels. While the layer is drawn `ctx` points at it, `artOn` is true and `PX` is the size
// of one art pixel in screen pixels (1 elsewhere): use it for the smallest sizes so thin parts keep one art pixel.
const ART = 16;
let artLow = false; // slow machine: the layer is shown as drawn, without the outline pass (its costly part). Sizes never change. Set by timedDraw in main.js
let PX = 1, artOn = false, artK = 1, artTx = 0, artTy = 0;
const artLayer = { cv: null, ctx: null, list: null, main: null, ox: 0, oy: 0, A: 16 };
const SOFT = 0.86; // draw with this alpha for pixels that stay solid but get no dark outline (water foam, ripples)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) * 16);
// Map text in the page's pixel font (Galmuri, loaded by index.html; monospace until it arrives or offline) at the nearest of
// its own pixel sizes, on whole pixels, with a square one-pixel black outline (two at 24px). Each label is drawn once into a
// small canvas and stamped from then on; the cache is emptied when a web font finishes loading.
const PIX_FONTS = [[10, 'Galmuri9'], [12, 'Galmuri11'], [15, 'Galmuri14'], [24, 'Galmuri11']];
const pixTextCache = new Map();
if (document.fonts) document.fonts.addEventListener('loadingdone', () => pixTextCache.clear());
function pixText(txt, x, y, size, fill, bold) {
  let f = PIX_FONTS[0];
  for (const g of PIX_FONTS) if (Math.abs(g[0] - size) < Math.abs(f[0] - size)) f = g;
  const key = f[0] + (bold ? 'b' : '') + fill + '|' + txt;
  let c = pixTextCache.get(key);
  if (!c) {
    if (pixTextCache.size > 800) pixTextCache.clear();
    const font = (bold && f[1] === 'Galmuri11' ? 'bold ' : '') + f[0] + 'px ' + f[1] + ', monospace', o = f[0] >= 24 ? 2 : 1;
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(txt).width) + 2 * o + 2, h = Math.ceil(f[0] * 1.5) + 2 * o;
    c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.font = font; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const bx = o + 1, by = o + Math.round(f[0] * 1.1);
    g.fillStyle = '#000';
    for (let dx = -o; dx <= o; dx += o) for (let dy = -o; dy <= o; dy += o) if (dx || dy) g.fillText(txt, bx + dx, by + dy);
    g.fillStyle = fill; g.fillText(txt, bx, by);
    c.by = by;
    pixTextCache.set(key, c);
  }
  ctx.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.by));
}
const textJobs = []; // texts drawn by object code (army counts): written on the main canvas after the layer, so they stay sharp
// Pixel rasterizer for the art layer: rectangles snap to whole art pixels, and paths (triangles, discs, arcs, lines) are
// filled and stroked pixel by pixel in JavaScript, so everything drawn with the canvas API comes out as crisp pixel art
// instead of a blurred shape cut into pixels. The context's transform is tracked here (save/restore/translate/rotate/scale/
// setTransform) to know where the art pixels are; path calls are passed on as well, so clip() still works.
function pixelizeContext(c) {
  const P = CanvasRenderingContext2D.prototype, stack = [];
  let m = [1, 0, 0, 1, 0, 0], subs = [], sub = null;
  const tp = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const scaleOf = () => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  c.resetPixelState = () => { while (stack.length) c.restore(); subs = []; sub = null; };
  c.unwind = () => { while (stack.length) c.restore(); c.globalAlpha = 1; };
  c.setTransform = function (a, b, cc, d, e, f) { m = [a, b, cc, d, e, f]; P.setTransform.call(c, a, b, cc, d, e, f); };
  c.save = function () { stack.push(m); P.save.call(c); };
  c.restore = function () { if (stack.length) m = stack.pop(); P.restore.call(c); };
  c.translate = function (x, y) { m = [m[0], m[1], m[2], m[3], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; P.translate.call(c, x, y); };
  c.rotate = function (a) { const co = Math.cos(a), si = Math.sin(a); m = [m[0] * co + m[2] * si, m[1] * co + m[3] * si, m[2] * co - m[0] * si, m[3] * co - m[1] * si, m[4], m[5]]; P.rotate.call(c, a); };
  c.scale = function (x, y) { m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]]; P.scale.call(c, x, y); };
  c.fillRect = function (x, y, w, h) {
    if (!w || !h) return;
    if (m[1] !== 0 || m[2] !== 0) { P.fillRect.call(c, x, y, w, h); return; } // turned (a sinking ship): drawn as it is
    let X0 = m[0] * x + m[4], X1 = m[0] * (x + w) + m[4], Y0 = m[3] * y + m[5], Y1 = m[3] * (y + h) + m[5];
    if (X1 < X0) { const t = X0; X0 = X1; X1 = t; }
    if (Y1 < Y0) { const t = Y0; Y0 = Y1; Y1 = t; }
    X0 = Math.round(X0); Y0 = Math.round(Y0); X1 = Math.max(X0 + 1, Math.round(X1)); Y1 = Math.max(Y0 + 1, Math.round(Y1));
    P.fillRect.call(c, (X0 - m[4]) / m[0], (Y0 - m[5]) / m[3], (X1 - X0) / m[0], (Y1 - Y0) / m[3]);
  };
  c.beginPath = function () { subs = []; sub = null; P.beginPath.call(c); };
  c.moveTo = function (x, y) { sub = [tp(x, y)]; subs.push(sub); P.moveTo.call(c, x, y); };
  c.lineTo = function (x, y) { if (!sub) { sub = []; subs.push(sub); } sub.push(tp(x, y)); P.lineTo.call(c, x, y); };
  c.closePath = function () { if (sub) sub.closed = true; sub = null; P.closePath.call(c); };
  c.rect = function (x, y, w, h) { P.rect.call(c, x, y, w, h); const r = [tp(x, y), tp(x + w, y), tp(x + w, y + h), tp(x, y + h)]; r.closed = true; subs.push(r); sub = null; };
  c.arc = function (x, y, r, a0, a1, ccw) {
    P.arc.call(c, x, y, r, a0, a1, ccw);
    const T = Math.PI * 2;
    let sw = a1 - a0;
    if (!ccw) { if (sw < 0) sw = sw % T + T; if (sw > T) sw = T; } else { if (sw > 0) sw = sw % T - T; if (sw < -T) sw = -T; }
    const n = Math.max(6, Math.ceil(Math.abs(sw) * r * scaleOf() / 1.5));
    if (!sub) { sub = []; subs.push(sub); }
    for (let k = 0; k <= n; k++) { const a = a0 + sw * k / n; sub.push(tp(x + Math.cos(a) * r, y + Math.sin(a) * r)); }
  };
  const device = (fn) => { P.save.call(c); P.setTransform.call(c, 1, 0, 0, 1, 0, 0); fn(); P.restore.call(c); };
  c.fill = function () { // scanline fill (even-odd), pixel centres inside the shape; a shape too small for any pixel gets one
    device(() => {
      let y0 = Infinity, y1 = -Infinity, cx = 0, cy = 0, np = 0, drawn = 0;
      for (const sp of subs) for (const p of sp) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; cx += p[0]; cy += p[1]; np++; }
      if (!np) return;
      const xs = [];
      for (let Y = Math.floor(y0); Y < Math.ceil(y1); Y++) {
        const yc = Y + 0.5; xs.length = 0;
        for (const sp of subs) {
          const n = sp.length;
          for (let k = 0; k < n; k++) {
            const a = sp[k], b = sp[(k + 1) % n];
            if ((a[1] <= yc) !== (b[1] <= yc)) xs.push(a[0] + (yc - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
          }
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) { const XA = Math.round(xs[k]), XB = Math.round(xs[k + 1]); if (XB > XA) { P.fillRect.call(c, XA, Y, XB - XA, 1); drawn++; } }
      }
      if (!drawn) P.fillRect.call(c, Math.floor(cx / np), Math.floor(cy / np), 1, 1);
    });
  };
  const strokeSubs = (list) => device(() => {
    const lw = Math.max(1, Math.round(c.lineWidth * scaleOf())), o = lw >> 1;
    c.fillStyle = c.strokeStyle;
    const seg = (a, b) => {
      let x = Math.floor(a[0]), y = Math.floor(a[1]);
      const bx = Math.floor(b[0]), by = Math.floor(b[1]), dx = Math.abs(bx - x), dy = -Math.abs(by - y), sx = x < bx ? 1 : -1, sy = y < by ? 1 : -1;
      let e = dx + dy;
      for (let guard = 0; guard < 4000; guard++) {
        P.fillRect.call(c, x - o, y - o, lw, lw);
        if (x === bx && y === by) break;
        const e2 = 2 * e;
        if (e2 >= dy) { e += dy; x += sx; }
        if (e2 <= dx) { e += dx; y += sy; }
      }
    };
    for (const sp of list) {
      const n = sp.length;
      if (n === 1) seg(sp[0], sp[0]);
      for (let k = 0; k + 1 < n; k++) seg(sp[k], sp[k + 1]);
      if (sp.closed && n > 2) seg(sp[n - 1], sp[0]);
    }
  });
  c.stroke = function () { strokeSubs(subs); };
  c.strokeRect = function (x, y, w, h) { const r = [tp(x, y), tp(x + w, y), tp(x + w, y + h), tp(x, y + h)]; r.closed = true; strokeSubs([r]); };
  for (const k of ['fillRect', 'fill', 'stroke', 'strokeRect', 'drawImage']) { const f = c[k]; c[k] = function (...a) { c.used = true; return f.apply(c, a); }; } // (an empty layer need not be read back)
}

function beginArt(s) {
  const W = canvas.width, H = canvas.height, A = Math.min(ART, s), k = A / s, L = artLayer;
  const ox = Math.floor((cam.x - W / 2 / s) * A) - 1, oy = Math.floor((cam.y - H / 2 / s) * A) - 1;
  const w = Math.ceil(W * k) + 3, h = Math.ceil(H * k) + 3;
  if (!L.cv) { L.cv = document.createElement('canvas'); L.ctx = L.cv.getContext('2d', { willReadFrequently: true }); pixelizeContext(L.ctx); }
  L.ctx.resetPixelState();
  if (L.cv.width !== w || L.cv.height !== h) { L.cv.width = w; L.cv.height = h; L.list = new Int32Array(w * h); }
  else if (L.ctx.used) { L.ctx.setTransform(1, 0, 0, 1, 0, 0); L.ctx.clearRect(0, 0, w, h); } L.ctx.used = false;
  artK = k; artTx = cam.x * A - W / 2 * k - ox; artTy = cam.y * A - H / 2 * k - oy;
  L.ctx.setTransform(k, 0, 0, k, artTx, artTy); L.ctx.imageSmoothingEnabled = false;
  L.ox = ox; L.oy = oy; L.A = A; L.main = ctx;
  ctx = L.ctx; artOn = true; PX = 1 / k;
}
function endArt() {
  const L = artLayer, c = L.ctx, w = L.cv.width, h = L.cv.height, list = L.list;
  ctx = L.main; artOn = false; PX = 1; const show = () => { const p = cam.scale / L.A; ctx.imageSmoothingEnabled = false; ctx.drawImage(L.cv, Math.round((L.ox / L.A - cam.x) * cam.scale + canvas.width / 2), Math.round((L.oy / L.A - cam.y) * cam.scale + canvas.height / 2), w * p, h * p); ctx.imageSmoothingEnabled = true; };
  if (!c.used) return; if (artLow) { show(); return; } // (often nothing is in it, as over the sea: reading it back cost 4 ms a frame all the same)
  const img = c.getImageData(0, 0, w, h), d = new Uint32Array(img.data.buffer);
  // see-through pixels: the soft edge of a solid shape is cut at half (clean edges); see-through things (smoke, fading
  // soldiers, sinking ships) become solid or empty by the ordered pattern. Most pixels are empty, so they are skipped
  // at once, and the outline pass only visits the solid pixels (`list`).
  let m = 0;
  for (let y = 0, i = 0; y < h; y++) {
    const br = (y & 3) * 4;
    for (let x = 0; x < w; x++, i++) {
      const v = d[i];
      if (v === 0) continue;
      const a = v >>> 24;
      if (a < 250) {
        if (a >= 205 && a <= 235) { d[i] = v | 0xff000000; continue; } // "soft" pixels (SOFT alpha, e.g. foam on the water): solid but no outline
        const edge = (y > 0 && d[i - w] >>> 24 >= 250) || (x > 0 && d[i - 1] >>> 24 >= 250) || (x < w - 1 && d[i + 1] >>> 24 >= 250) || (y < h - 1 && d[i + w] >>> 24 >= 250);
        if (!(edge ? a >= 128 : a >= BAYER[br + (x & 3)])) { d[i] = 0; continue; }
        d[i] = v | 0xff000000;
      }
      if (a >= 128) list[m++] = i; // solid enough to get an outline
    }
  }
  // outline: an empty pixel next to a solid one takes its dark shade
  const shade = (v) => 0xff000000 | ((((v >>> 16) & 255) * 0.22 + 8) << 16) | ((((v >>> 8) & 255) * 0.24 + 6) << 8) | (((v & 255) * 0.3 + 8) | 0);
  for (let q = 0; q < m; q++) {
    const i = list[q], x = i % w, v = d[i];
    if (i >= w && d[i - w] === 0) d[i - w] = shade(v);
    if (i + w < w * h && d[i + w] === 0) d[i + w] = shade(v);
    if (x > 0 && d[i - 1] === 0) d[i - 1] = shade(v);
    if (x < w - 1 && d[i + 1] === 0) d[i + 1] = shade(v);
  }
  c.putImageData(img, 0, 0);
  show();
}
function flushText() {
  for (const j of textJobs) {
    pixText(j.text, j.x, j.y, j.size, '#fff', true);
  }
  textJobs.length = 0;
}

// The tiles that the camera sees: [x0, x1, y0, y1]
const inView = () => { const N = world.size, w = canvas.width / 2 / cam.scale, h = canvas.height / 2 / cam.scale; return [Math.max(0, Math.floor(cam.x - w)), Math.min(N, Math.ceil(cam.x + w)), Math.max(0, Math.floor(cam.y - h)), Math.min(N, Math.ceil(cam.y + h))]; };
// A new world shows for the first time when all of it is there: ground, fields and the trees on the screen. It once came in turns: a rough map, then the ground, then the
// woods, row by row. Until then a bar shows how far it is, and no year passes (`restartTimer` in main.js)
let shownWorld = null, making = null; const GROUND_STEPS = 315;
function* makeWorld() { // gives how far it is (0-1)
  while (!groundReady(8)) yield Math.min(0.8, (groundJob.n || 0) / GROUND_STEPS * 0.8);
  terrainCache.year = -1; /* (with the colours of the fine ground) */ do { ensureTerrainCache(); ensureFineGround(); yield 0.8; } while (!fineFarms(16)); fineGround.far = world; yield 0.85;
  for (let k = 0; k < 3; k++) setTimeout(() => HouseFire.flame(k, 0), 1500 + k * 400); // (the pictures of the flames, before the first fire: they take 50 ms)
  for (;;) { // (the player may zoom meanwhile: what counts is what is on the screen in the end)
    const s = cam.scale, wl = woodLod(s), v = inView(), tc = treeChunks; if (s < 3) break; // (farther out the trees are part of the ground picture)
    if (!drawForest(...v, s, wl, housedTiles(), 8, true)) { tc.shown = wl; WoodView.free('woods'); break; } yield Math.min(0.99, 0.85 + tc.map.size / (((v[1] - v[0]) / TREE_CHUNK + 1) * ((v[3] - v[2]) / TREE_CHUNK + 1)) * 0.14);
  }
}
function worldMade(ms) { // goes on with it for so many ms; true when the world may be shown
  if (!making || making.world !== world || making.state !== state) making = { world, state, part: 0, run: makeWorld() }; const t0 = performance.now(); let r;
  try { do { r = making.run.next(); if (!r.done) making.part = r.value; } while (!r.done && performance.now() - t0 < ms); } catch (e) { r = { done: true }; console.error('new world', e); } // (better a map that is not finished than none)
  if (r.done) { shownWorld = world; making = null; } return r.done;
}
function drawMaking() {
  const k = DOT, W = canvas.width, H = canvas.height, w = Math.min(208 * k, W - 40 * k) & ~7, x = Math.round((W - w) / 2), y = Math.round(H / 2), part = Math.floor(making.part * w / (8 * k)) * 8 * k;
  pixText(t('making'), W / 2, y - 16 * k, 12 * k, '#e8dcc0', false); ctx.fillStyle = '#e8dcc0'; ctx.fillRect(x - 4 * k, y - 4 * k, w + 8 * k, 16 * k); ctx.fillStyle = '#0f1316'; ctx.fillRect(x - 2 * k, y - 2 * k, w + 4 * k, 12 * k); ctx.fillStyle = '#c9a24a'; ctx.fillRect(x, y, part, 8 * k);
}
function draw() {
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size, now = playNow();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; // start clean even if an earlier frame failed half-way
  ctx.fillStyle = '#0f1316'; ctx.fillRect(0, 0, W, H);
  stillFrame(); paintUsed = 0; safeDraw(Settlers.watch, now); WoodView.look(); safeDraw(Homes.rest);
  if (shownWorld !== world && !worldMade(70)) { drawMaking(); requestDraw(); return; }
  const lod = lodOf(s), step = lod === 1 ? 4 : s < 3 ? 2 : 1, bs = step * s, half = step >> 1, bt = bs < 5 ? 1 : 2;
  const x0 = Math.max(0, Math.floor(cam.x - W / 2 / s)), x1 = Math.min(size, Math.ceil(cam.x + W / 2 / s));
  const y0 = Math.max(0, Math.floor(cam.y - H / 2 / s)), y1 = Math.min(size, Math.ceil(cam.y + H / 2 / s));
  const at = (x, y) => Math.min(size - 1, y) * size + Math.min(size - 1, x);

  ctx.imageSmoothingEnabled = false; // crisp pixel trees and voxels
  if (lod >= 2 && laterJobs.size && (lod < 5 || TownGround.whole) && (!framePaint() || runShare())) unfinished('later', ms => (cam.scale < TOWN_ZOOM || TownGround.whole) && runLater(ms)); // (the town view has its ground made first)
  if (lod === 5) { // the town view has its own renderer
    safeDraw(TownView.draw, now); treeChunks.shown = 5; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true;
    flushText(); if (SETTINGS.cityNames) safeDraw(drawCityNames, lod); if (SETTINGS.nationLabels) safeDraw(drawLabels);
    return;
  }
  const fine = lod >= 3 || s >= 3;
  if (!fine && fineGround.far === world && treeChunks.all !== world) safeDraw(() => { if (!drawForest(0, size - 1, 0, size - 1, s, 2, housedTiles(), true)) treeChunks.all = world; }); // the small woods are made ready while one still looks from far away
  if (!fine) treeChunks.shown = 2; // (whoever zooms in from here sees the small woods first)
  if (lod === 1 && stillFor > 3 && fineGround.far === world) idleWork('towns', ms => lodOf(cam.scale) === 1 && TownMini.follow(ms)); // (and the small pictures of the towns)
  if (!fine) drawTerrainCache(); // far view: the whole map is one cached picture, redrawn only when a year passes
  else {
    ensureTerrainCache();
    drawGroundCache(-1); const wl = woodLod(s); safeDraw(drawForest, x0, x1, y0, y1, s, wl, housedTiles(), true); if (treeChunks.all !== world && !treeChunks.missing && wl > 2) idleWork('small woods', smallWoods); // bring the pictures up to date
    // ground and fields come from the cache; the nation tint goes over them and the trees alike
    drawStill('ground', fineGround.ver + '|' + (lod < 4 ? forestVer : treeChunks.bare), () => { const v = inView(); drawGroundCache(0); safeDraw(drawFarWoods, ...v, s, wl); if (lod < 4) safeDraw(drawForest, ...v, s, wl); }, 300);
    drawStill('realms', terrainCache.realms + '', () => { const N = world.size; ctx.imageSmoothingEnabled = false; ctx.globalAlpha = Math.min(1, tintAt(s) * SETTINGS.tint); ctx.drawImage(terrainCache.tint.cv, W / 2 - cam.x * s, H / 2 - cam.y * s, N * s, N * s); ctx.globalAlpha = 1; drawBorderPieces(s, bt); }); // (stretching the tint over the whole screen in every frame cost as much as all ships of a battle)
  }
  ctx.imageSmoothingEnabled = true;
  if (fine) safeDraw(RiverFlow.draw, lod, now); else drawRivers(lod, now); if (lod < 2) drawRoutes(lod, now); // (from LOD 2 on the roads lie in one picture with the towns: laying them anew in every frame cost as much as all people)
  const roads = '|' + Math.floor(performance.now() / 700);
  if (lod === 4) { // close-up: the town view's own people, armies and ships, small, with the shrunk towns and trees
    safeDraw(TownMini.update, true); safeDraw(drawStill, 'yards', TownMini.version() + roads, () => { drawRoutes(lod, now); TownMini.draw('g'); }, 400); safeDraw(RiverFlow.lap, 4, now);
    safeDraw(TownLife.under, now);
    safeDraw(drawStill, 'tall', forestVer + '|' + SETTINGS.treeZoom + '|' + TownMini.version(), () => { safeDraw(drawForest, ...inView(), s, woodLod(s)); safeDraw(TownMini.draw, 'o'); safeDraw(drawForestFront, s, false); }, 200); safeDraw(TownLife.over, now); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true;
  } else {
    if (lod === 1) safeDraw(drawCities, lod, now); else { safeDraw(TownMini.update, false); safeDraw(drawStill, 'towns', TownMini.version() + roads + (lod === 3 ? '|' + forestVer : ''), () => { drawRoutes(lod, now); TownMini.draw('m'); if (lod === 3) safeDraw(drawForestFront, s, true); }, 400); ctx.imageSmoothingEnabled = true; }
    if (lod > 1) { safeDraw(Settlers.trail, lod); safeDraw(Bridges.far, now); } // (never in the pixel-art layer: that puts a dark outline round everything, the fresh road too)
    if (lod === 3) safeDraw(TownLife.far, now);
    const art = lod === 3; if (art) beginArt(s); // small things go through the pixel-art layer in the near view
    // Every object pass is guarded: a bug in one of them must never leave `ctx` pointing at the pixel-art layer (that froze
    // the map for good, even after a new world, until the page was reloaded). The error is reported once and the rest is drawn.
    try {
      if (art) safeDraw(drawRoadWorks, lod, now);
      safeDraw(drawFires, lod, now); safeDraw(drawCaravans, lod, now);
      if (!art) { safeDraw(drawShips, lod, now); safeDraw(drawWrecks, lod, now); }
      if (!art) { safeDraw(drawArmies, lod, now); safeDraw(drawFades, lod, now); safeDraw(drawLandings, lod, now); if (SETTINGS.effects) safeDraw(drawEffects, lod, now); }
    } finally {
      if (artOn) endArt();
      ctx.globalAlpha = 1;
    }
    if (lod === 3) safeDraw(TownLife.field, now); // the armies, camps and homecomings of the close view, small
  }
  safeDraw(drawStandards, lod); flushText(); if (SETTINGS.cityNames) safeDraw(drawCityNames, lod); if (SETTINGS.nationLabels) safeDraw(drawLabels);
  if (lod === 4) safeDraw(TownView.prebake);
}
const drawErrors = new Set();
function safeDraw(fn, ...args) {
  try { fn(...args); }
  catch (e) {
    if (artOn) ctx.unwind(); // undo a save() (transform, clip) the failed pass left open in the layer
    else { if (ctx.canvas === canvas) ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; }
    const key = fn.name + ': ' + e.message;
    if (!drawErrors.has(key)) { drawErrors.add(key); console.error('draw error in ' + key, e); }
  }
}

// ---------- buildings ----------
const WALLS = ['#e6d9b8', '#d9cba5', '#cdbb94', '#e9dfc7'];
const ROOFS = ['#a4472f', '#8f3b2a', '#b5653a', '#7a4a3a'];

function houseSprite(x, y, w, wall, roof, fine, v) { // (x, y) = top-left of its bounding box, w = width; v = cottage model (close-up)
  const bh = w * 0.65, rh = w * 0.5;
  if (fine && artOn) { const sp = spriteCanvas('house' + (v || 0), null, wall, roof); drawSprite(sp, x + (w - sp.w * PX) / 2, y + rh + bh - sp.h * PX, PX); return; }
  ctx.fillStyle = wall; ctx.fillRect(x, y + rh, w, bh);
  ctx.fillStyle = roof; tri(x + w / 2, y, w * 0.62, rh);
  if (!fine) return;
  ctx.fillStyle = '#5a3d22'; ctx.fillRect(x + w * 0.4, y + rh + bh * 0.4, w * 0.2, bh * 0.6); // door
  ctx.fillStyle = '#f5e6a8'; ctx.fillRect(x + w * 0.1, y + rh + bh * 0.2, w * 0.18, w * 0.15); ctx.fillRect(x + w * 0.72, y + rh + bh * 0.2, w * 0.18, w * 0.15); // windows
  ctx.fillStyle = '#7d6b52'; ctx.fillRect(x + w * 0.74, y + rh * 0.1, w * 0.1, rh * 0.5); // chimney
}

function drawBuilding(kind, px, py, s, col, h, fine, now, tile, ind) {
  const wall = WALLS[h & 3], roof = ROOFS[(h >> 2) & 3];
  if (artOn && kind !== 'bridge') { // the hand-made pixel building (sprites.js): in the close-up with its moving parts; at LOD 3
    // the same sprite shrunk by picking pixels (one stamp instead of dozens of drawn shapes, and the two levels look alike)
    const name = kind === 'house' ? 'b_house' + ((h >>> 3) % 4) : 'b_' + kind;
    if (SPRITES[name]) {
      const rf = kind === 'church' || kind === 'chapel' ? '#7a5a4a' : kind === 'guildhall' || kind === 'windmill' ? '#7a4a3a' : roof;
      const sp = spriteCanvas(name, kind === 'mine' ? (ind === 'Gold' ? '#f2c94c' : '#5a6068') : col, wall, rf);
      if (fine) { drawSprite(sp, px + sp.x * PX, py + sp.y * PX, PX); buildingLife(kind, sp, px, py, h, now); return; }
      const f = Math.min(1, s / PX / ART), sc = f < 0.97 ? spriteScaled(sp, f) : sp;
      drawSprite(sc, px + Math.round(sp.x * f) * PX, py + Math.round(sp.y * f) * PX, PX);
      return;
    }
  }
  if (kind === 'bridge' && artOn) { drawBridgeSprite(px, py, s, tile); return; }
  if (kind === 'bridge') { // a wooden bridge across the river, laid across its direction
    const size = world.size, x = tile % size, alongX = (x + 1 < size && world.river[tile + 1]) || (x > 0 && world.river[tile - 1]);
    const bx = alongX ? px + s * 0.3 : px - s * 0.06, by = alongX ? py - s * 0.06 : py + s * 0.3, bw = alongX ? s * 0.4 : s * 1.12, bh = alongX ? s * 1.12 : s * 0.4;
    ctx.fillStyle = '#8a6a3f'; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#5a3d22';
    if (alongX) { ctx.fillRect(bx, by, Math.max(PX, s * 0.04), bh); ctx.fillRect(bx + bw - Math.max(PX, s * 0.04), by, Math.max(PX, s * 0.04), bh); }
    else { ctx.fillRect(bx, by, bw, Math.max(PX, s * 0.04)); ctx.fillRect(bx, by + bh - Math.max(PX, s * 0.04), bw, Math.max(PX, s * 0.04)); }
    if (fine) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 1; k < 8; k++) { if (alongX) ctx.fillRect(bx, by + k * bh / 8, bw, Math.max(PX, s * 0.01)); else ctx.fillRect(bx + k * bw / 8, by, Math.max(PX, s * 0.01), bh); } }
  } else if (kind === 'sawmill') { // logging camp: shed, log pile, saw blade
    ctx.fillStyle = '#7a5a3a'; ctx.fillRect(px + s * 0.1, py + s * 0.45, s * 0.5, s * 0.4);
    ctx.fillStyle = '#4b3a28'; tri(px + s * 0.35, py + s * 0.28, s * 0.36, s * 0.2);
    for (let k = 0; k < 3; k++) for (let j = 0; j <= k; j++) { ctx.fillStyle = (k + j) % 2 ? '#a07a45' : '#8b6a3a'; disc(px + s * (0.72 + j * 0.1 - k * 0.05), py + s * (0.62 + k * 0.1), s * 0.05); }
    ctx.fillStyle = '#6b4a2b'; ctx.fillRect(px + s * 0.12, py + s * 0.88, s * 0.12, s * 0.07); ctx.fillRect(px + s * 0.3, py + s * 0.9, s * 0.1, s * 0.06);
    if (fine) { ctx.strokeStyle = '#d0d0d0'; ctx.lineWidth = Math.max(PX, s * 0.02); const a = now / 120 + h; ctx.beginPath(); ctx.arc(px + s * 0.35, py + s * 0.65, s * 0.1, a, a + 4); ctx.stroke(); }
  } else if (kind === 'fishery') { // drying racks with fish, a net and a hut
    ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = Math.max(PX, s * 0.03);
    for (let k = 0; k < 2; k++) { const y = py + s * (0.3 + k * 0.25); ctx.beginPath(); ctx.moveTo(px + s * 0.1, y); ctx.lineTo(px + s * 0.7, y); ctx.stroke(); for (let j = 0; j < 4; j++) { ctx.fillStyle = (j + k) % 2 ? '#c9d3da' : '#e0a060'; ctx.fillRect(px + s * (0.14 + j * 0.15), y, s * 0.07, s * 0.12); } }
    ctx.fillStyle = '#8a7355'; ctx.fillRect(px + s * 0.62, py + s * 0.62, s * 0.3, s * 0.25); ctx.fillStyle = '#5b4636'; tri(px + s * 0.77, py + s * 0.5, s * 0.2, s * 0.14);
    if (fine) { ctx.strokeStyle = 'rgba(220,220,220,0.6)'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(px + s * 0.1, py + s * (0.78 + k * 0.04)); ctx.lineTo(px + s * 0.5, py + s * (0.78 + k * 0.04)); ctx.stroke(); } }
  } else if (kind === 'ranch') { // fenced pen with cattle
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = Math.max(PX, s * 0.03); ctx.strokeRect(px + s * 0.08, py + s * 0.18, s * 0.84, s * 0.64);
    ctx.fillStyle = '#9fcb62'; ctx.fillRect(px + s * 0.1, py + s * 0.2, s * 0.8, s * 0.6);
    for (let k = 0; k < 3; k++) {
      const cx = px + s * (0.25 + k * 0.25) + (fine ? Math.sin(now / 1500 + h + k) * s * 0.04 : 0), cy = py + s * (0.4 + (k % 2) * 0.2);
      ctx.fillStyle = k === 1 ? '#6b4a2b' : '#f2efe6'; ctx.fillRect(cx - s * 0.08, cy, s * 0.16, s * 0.09);
      ctx.fillStyle = '#3b2a1a'; ctx.fillRect(cx - s * 0.03 + k * s * 0.02, cy + s * 0.01, s * 0.05, s * 0.04);
      ctx.fillRect(cx + s * 0.06, cy - s * 0.02, s * 0.05, s * 0.06);
    }
  } else if (kind === 'mine') { // mine: hill with an entrance, headframe, ore pile and cart
    ctx.fillStyle = '#6f6a62'; tri(px + s * 0.45, py + s * 0.15, s * 0.45, s * 0.6);
    ctx.fillStyle = '#1d1a17'; ctx.fillRect(px + s * 0.36, py + s * 0.5, s * 0.2, s * 0.25);
    ctx.fillStyle = '#5a3d22'; ctx.fillRect(px + s * 0.34, py + s * 0.47, s * 0.24, s * 0.04);
    ctx.fillStyle = '#4b3320'; ctx.fillRect(px + s * 0.74, py + s * 0.38, s * 0.06, s * 0.45); ctx.fillStyle = '#9a9a9a'; disc(px + s * 0.77, py + s * 0.4, s * 0.06);
    const gold = ind === 'Gold';
    for (let k = 0; k < 4; k++) { ctx.fillStyle = gold ? '#f2c94c' : '#4a4f55'; disc(px + s * (0.12 + k * 0.07), py + s * 0.85 - (k % 2) * s * 0.05, s * 0.05); }
    ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = Math.max(PX, s * 0.02); ctx.beginPath(); ctx.moveTo(px + s * 0.46, py + s * 0.75); ctx.lineTo(px + s * 0.46, py + s * 0.98); ctx.stroke();
    if (fine && gold) { const tw = (now / 400 + h) % 1; if (tw < 0.3) { ctx.fillStyle = '#fff6c0'; ctx.fillRect(px + s * (0.12 + (h % 4) * 0.07), py + s * 0.76, s * 0.04, s * 0.04); } }
    if (fine) { const u = (now / 4000 + (h & 7) / 8) % 1; ctx.fillStyle = '#6b4a2b'; ctx.fillRect(px + s * (0.46 + Math.sin(u * 6.28) * 0.05), py + s * (0.76 + u * 0.18), s * 0.08, s * 0.06); }
  } else if (kind === 'plantation') { // rows of spice plants and a small house
    for (let k = 0; k < 4; k++) { ctx.fillStyle = '#6c9a3c'; ctx.fillRect(px + s * 0.08, py + s * (0.12 + k * 0.11), s * 0.84, s * 0.05); for (let j = 0; j < 6; j++) { ctx.fillStyle = (j + k) % 2 ? '#c0392b' : '#e67e22'; ctx.fillRect(px + s * (0.12 + j * 0.13), py + s * (0.1 + k * 0.11), s * 0.05, s * 0.05); } }
    ctx.fillStyle = '#d9cba5'; ctx.fillRect(px + s * 0.55, py + s * 0.62, s * 0.34, s * 0.26); ctx.fillStyle = '#a4472f'; tri(px + s * 0.72, py + s * 0.5, s * 0.22, s * 0.14);
  } else if (kind === 'smithy') { // workshop: chimney smoke and a glowing forge
    ctx.fillStyle = '#8a7355'; ctx.fillRect(px + s * 0.12, py + s * 0.4, s * 0.6, s * 0.45); ctx.fillStyle = '#4b3a28'; tri(px + s * 0.42, py + s * 0.24, s * 0.4, s * 0.18);
    ctx.fillStyle = '#5a5a5a'; ctx.fillRect(px + s * 0.6, py + s * 0.2, s * 0.1, s * 0.28);
    ctx.fillStyle = (fine && Math.sin(now / 130 + h) > 0) ? '#ff9a2a' : '#c0392b'; ctx.fillRect(px + s * 0.2, py + s * 0.6, s * 0.14, s * 0.12);
    ctx.fillStyle = '#2a2a2a'; ctx.fillRect(px + s * 0.78, py + s * 0.72, s * 0.14, s * 0.1);
    const u = (now / 1500 + (h & 7) / 8) % 1; ctx.fillStyle = `rgba(70,70,70,${0.5 * (1 - u)})`; disc(px + s * 0.65, py + s * 0.18 - u * s * 0.5, s * (0.06 + u * 0.1));
  } else if (kind === 'house') {
    if (fine) { // two small houses per tile, plus a garden bush
      houseSprite(px + s * 0.06, py + s * 0.1 + ((h >> 4) & 3) * s * 0.02, s * 0.42, wall, roof, true, (h >>> 3) % 3);
      houseSprite(px + s * 0.52, py + s * 0.4 + ((h >> 6) & 3) * s * 0.02, s * 0.4, WALLS[(h >> 8) & 3], ROOFS[(h >> 10) & 3], true, (h >>> 13) % 3);
      if ((h >> 12) & 1) { ctx.fillStyle = '#4a9a3c'; disc(px + s * 0.18, py + s * 0.78, s * 0.06); }
    } else houseSprite(px + s * 0.2, py + s * 0.2, s * (0.5 + (h & 3) * 0.04), wall, roof, false);
  } else if (kind === 'longhouse') {
    const w = s * 0.8, x = px + s * 0.1, y = py + s * 0.3;
    ctx.fillStyle = wall; ctx.fillRect(x, y + w * 0.15, w, w * 0.3);
    ctx.fillStyle = roof; ctx.fillRect(x - w * 0.03, y, w * 1.06, w * 0.18);
    if (fine) { ctx.fillStyle = '#5a3d22'; ctx.fillRect(x + w * 0.45, y + w * 0.25, w * 0.1, w * 0.2); ctx.fillStyle = '#f5e6a8'; for (let k = 0; k < 3; k++) ctx.fillRect(x + w * (0.08 + k * 0.3), y + w * 0.22, w * 0.08, w * 0.08); }
  } else if (kind === 'church') {
    const bw = s * 0.5, x0 = px + s * 0.25;
    ctx.fillStyle = '#d8d2c4'; ctx.fillRect(x0, py + s * 0.45, bw, s * 0.45);
    ctx.fillStyle = '#7a5a4a'; tri(x0 + bw / 2, py + s * 0.3, bw * 0.62, s * 0.18);
    ctx.fillStyle = '#cfc8b8'; ctx.fillRect(x0 + bw * 0.35, py + s * 0.1, bw * 0.3, s * 0.3);
    ctx.fillStyle = '#7a5a4a'; tri(x0 + bw / 2, py - s * 0.18, bw * 0.22, s * 0.3);
    ctx.fillStyle = '#f2c94c'; ctx.fillRect(x0 + bw / 2 - s * 0.012, py - s * 0.3, s * 0.024, s * 0.12); ctx.fillRect(x0 + bw / 2 - s * 0.045, py - s * 0.26, s * 0.09, s * 0.024);
    if (fine) { ctx.fillStyle = '#5a3d22'; ctx.fillRect(x0 + bw * 0.38, py + s * 0.66, bw * 0.24, s * 0.24); ctx.fillStyle = '#7ec0e8'; ctx.fillRect(x0 + bw * 0.12, py + s * 0.55, bw * 0.14, s * 0.12); ctx.fillRect(x0 + bw * 0.74, py + s * 0.55, bw * 0.14, s * 0.12); }
  } else if (kind === 'tower') {
    const x = px + s * 0.3, w = s * 0.4;
    ctx.fillStyle = '#9b958a'; ctx.fillRect(x, py + s * 0.2, w, s * 0.7);
    for (let k = 0; k < 3; k++) ctx.fillRect(x + k * w * 0.4, py + s * 0.1, w * 0.2, s * 0.12);
    ctx.fillStyle = '#4b3320'; ctx.fillRect(x + w * 0.46, py - s * 0.15, Math.max(PX, s * 0.03), s * 0.3);
    ctx.fillStyle = col; ctx.fillRect(x + w * 0.52, py - s * 0.15, s * 0.2, s * 0.12);
    if (fine) { ctx.fillStyle = '#2a2a2a'; ctx.fillRect(x + w * 0.38, py + s * 0.35, w * 0.24, w * 0.35); }
  } else if (kind === 'market') {
    ctx.fillStyle = '#c9b78a'; ctx.fillRect(px + s * 0.05, py + s * 0.05, s * 0.9, s * 0.9); // plaza
    for (let k = 0; k < 3; k++) {
      const x = px + s * (0.1 + k * 0.29);
      ctx.fillStyle = k % 2 ? '#f0ebe0' : '#c0392b'; ctx.fillRect(x, py + s * 0.25, s * 0.25, s * 0.12);   // awning
      ctx.fillStyle = '#7a5230'; ctx.fillRect(x, py + s * 0.37, s * 0.25, s * 0.14);                      // stall
      if (fine) { ctx.fillStyle = ['#e0a030', '#7ab648', '#c9534a'][(h + k) % 3]; ctx.fillRect(x + s * 0.03, py + s * 0.4, s * 0.06, s * 0.06); ctx.fillRect(x + s * 0.14, py + s * 0.4, s * 0.06, s * 0.06); }
    }
    ctx.fillStyle = '#5a8fb8'; disc(px + s * 0.5, py + s * 0.74, s * 0.08); // fountain
  } else if (kind === 'warehouse') {
    ctx.fillStyle = '#8a7355'; ctx.fillRect(px + s * 0.1, py + s * 0.4, s * 0.8, s * 0.45);
    ctx.fillStyle = '#5b4636'; ctx.fillRect(px + s * 0.06, py + s * 0.3, s * 0.88, s * 0.14);
    ctx.fillStyle = '#3b2a1a'; ctx.fillRect(px + s * 0.4, py + s * 0.55, s * 0.2, s * 0.3);
    if (fine) { ctx.fillStyle = '#a07a45'; ctx.fillRect(px + s * 0.12, py + s * 0.72, s * 0.12, s * 0.12); ctx.fillRect(px + s * 0.74, py + s * 0.72, s * 0.12, s * 0.12); }
  } else if (kind === 'farm') {
    for (let k = 0; k < 4; k++) { ctx.fillStyle = k % 2 ? '#c9b458' : '#8fbf4a'; ctx.fillRect(px + s * 0.05, py + s * (0.08 + k * 0.1), s * 0.9, s * 0.09); }
    ctx.fillStyle = '#a63d2f'; ctx.fillRect(px + s * 0.5, py + s * 0.55, s * 0.4, s * 0.3);
    ctx.fillStyle = '#5b2a20'; tri(px + s * 0.7, py + s * 0.42, s * 0.26, s * 0.14);
    if (fine) { ctx.fillStyle = '#e8d9a8'; ctx.fillRect(px + s * 0.66, py + s * 0.68, s * 0.08, s * 0.17); }
  } else if (kind === 'townhouse') { // a tall narrow house of two storeys, shoulder to shoulder with its neighbours
    const x = px + s * 0.24, w = s * 0.52, top = py + s * 0.3;
    ctx.fillStyle = wall; ctx.fillRect(x, top, w, s * 0.6);
    ctx.fillStyle = 'rgba(90,60,40,0.55)'; ctx.fillRect(x, top + s * 0.28, w, Math.max(PX, s * 0.03));
    ctx.fillStyle = roof; tri(x + w / 2, py + s * 0.05, w * 0.62, s * 0.27);
    ctx.fillStyle = '#7d6b52'; ctx.fillRect(x + w * 0.7, py + s * 0.1, w * 0.13, s * 0.15);
    if (fine) { ctx.fillStyle = '#f5e6a8'; for (let k = 0; k < 2; k++) { ctx.fillRect(x + w * 0.15, top + s * (0.06 + k * 0.28), w * 0.2, s * 0.1); ctx.fillRect(x + w * 0.62, top + s * (0.06 + k * 0.28), w * 0.2, s * 0.1); } ctx.fillStyle = '#5a3d22'; ctx.fillRect(x + w * 0.38, top + s * 0.44, w * 0.24, s * 0.16); }
  } else if (kind === 'tavern') { // a wide inn with a hanging sign and smoke
    const x = px + s * 0.1, w = s * 0.8;
    ctx.fillStyle = wall; ctx.fillRect(x, py + s * 0.42, w, s * 0.46);
    ctx.fillStyle = '#5b3a24'; ctx.fillRect(x - s * 0.03, py + s * 0.36, w + s * 0.06, s * 0.1); tri(x + w / 2, py + s * 0.2, w * 0.55, s * 0.18);
    ctx.fillStyle = '#3b2a1a'; ctx.fillRect(x + w * 0.42, py + s * 0.58, w * 0.16, s * 0.3);
    ctx.fillStyle = '#7a5230'; ctx.fillRect(x + w * 0.86, py + s * 0.46, s * 0.02 + 1, s * 0.12); ctx.fillStyle = '#e0a030'; ctx.fillRect(x + w * 0.84, py + s * 0.57, s * 0.1, s * 0.09); // the sign
    if (fine) { const u = (now / 2000 + (h & 7) / 8) % 1; ctx.fillStyle = 'rgba(80,80,80,' + 0.4 * (1 - u) + ')'; disc(x + w * 0.2, py + s * 0.18 - u * s * 0.4, s * (0.05 + u * 0.08)); ctx.fillStyle = '#f5e6a8'; ctx.fillRect(x + w * 0.12, py + s * 0.55, s * 0.08, s * 0.08); ctx.fillRect(x + w * 0.74, py + s * 0.55, s * 0.08, s * 0.08); }
  } else if (kind === 'bakery') { // a small house with a big chimney and warm smoke
    ctx.fillStyle = wall; ctx.fillRect(px + s * 0.18, py + s * 0.45, s * 0.5, s * 0.42);
    ctx.fillStyle = roof; tri(px + s * 0.43, py + s * 0.27, s * 0.34, s * 0.2);
    ctx.fillStyle = '#6d6a63'; ctx.fillRect(px + s * 0.62, py + s * 0.2, s * 0.12, s * 0.35);
    const u = (now / 1700 + (h & 7) / 8) % 1; ctx.fillStyle = 'rgba(235,235,235,' + 0.55 * (1 - u) + ')'; disc(px + s * 0.68, py + s * 0.16 - u * s * 0.45, s * (0.05 + u * 0.09));
    ctx.fillStyle = '#e8b86a'; ctx.fillRect(px + s * 0.72, py + s * 0.66, s * 0.18, s * 0.06); ctx.fillRect(px + s * 0.74, py + s * 0.74, s * 0.14, s * 0.06); // loaves on a shelf
    if (fine) { ctx.fillStyle = '#ff9a2a'; ctx.fillRect(px + s * 0.28, py + s * 0.66, s * 0.12, s * 0.1); }
  } else if (kind === 'stable') { // a long low shed with a horse
    ctx.fillStyle = '#7a5a3a'; ctx.fillRect(px + s * 0.08, py + s * 0.45, s * 0.84, s * 0.4);
    ctx.fillStyle = '#4b3a28'; ctx.fillRect(px + s * 0.04, py + s * 0.38, s * 0.92, s * 0.1);
    ctx.fillStyle = '#2a1f18'; ctx.fillRect(px + s * 0.14, py + s * 0.55, s * 0.34, s * 0.3);
    const hx = px + s * (0.22 + (fine ? Math.sin(now / 1800 + h) * 0.03 : 0)); ctx.fillStyle = (h & 1) ? '#5a3a22' : '#e8e2d4'; ctx.fillRect(hx, py + s * 0.62, s * 0.2, s * 0.12); ctx.fillRect(hx + s * 0.16, py + s * 0.56, s * 0.07, s * 0.1); ctx.fillRect(hx + s * 0.02, py + s * 0.72, s * 0.03, s * 0.1); ctx.fillRect(hx + s * 0.14, py + s * 0.72, s * 0.03, s * 0.1);
    ctx.fillStyle = '#d9c36a'; ctx.fillRect(px + s * 0.6, py + s * 0.62, s * 0.26, s * 0.2); // hay
  } else if (kind === 'granary') { // a hut raised on stilts, with sacks
    ctx.fillStyle = '#5a3d22'; for (let k = 0; k < 3; k++) ctx.fillRect(px + s * (0.22 + k * 0.22), py + s * 0.7, s * 0.05, s * 0.2);
    ctx.fillStyle = '#9c7a4a'; ctx.fillRect(px + s * 0.18, py + s * 0.42, s * 0.6, s * 0.3);
    ctx.fillStyle = '#6b4a2b'; tri(px + s * 0.48, py + s * 0.22, s * 0.36, s * 0.22);
    ctx.fillStyle = '#e8d9a8'; ctx.fillRect(px + s * 0.8, py + s * 0.72, s * 0.12, s * 0.14); ctx.fillRect(px + s * 0.7, py + s * 0.78, s * 0.1, s * 0.1);
  } else if (kind === 'barn') { // a big red barn with white-crossed doors
    ctx.fillStyle = '#a63d2f'; ctx.fillRect(px + s * 0.1, py + s * 0.4, s * 0.8, s * 0.48);
    ctx.fillStyle = '#6b2a20'; tri(px + s * 0.5, py + s * 0.15, s * 0.46, s * 0.27);
    ctx.fillStyle = '#e8e2d4'; ctx.fillRect(px + s * 0.38, py + s * 0.56, s * 0.24, s * 0.32);
    ctx.strokeStyle = '#a63d2f'; ctx.lineWidth = Math.max(PX, s * 0.02); ctx.beginPath(); ctx.moveTo(px + s * 0.38, py + s * 0.56); ctx.lineTo(px + s * 0.62, py + s * 0.88); ctx.moveTo(px + s * 0.62, py + s * 0.56); ctx.lineTo(px + s * 0.38, py + s * 0.88); ctx.stroke();
  } else if (kind === 'orchard') { // rows of fruit trees
    ctx.fillStyle = '#8fbf4a'; ctx.fillRect(px + s * 0.05, py + s * 0.08, s * 0.9, s * 0.84);
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) { const x = px + s * (0.22 + q * 0.28), y = py + s * (0.24 + r * 0.26); ctx.fillStyle = '#5a3d22'; ctx.fillRect(x - s * 0.01, y, s * 0.03, s * 0.09); ctx.fillStyle = '#3d8a35'; disc(x, y - s * 0.02, s * 0.09); if (fine || (r + q) % 2) { ctx.fillStyle = ((h >> (r * 3 + q)) & 1) ? '#c0392b' : '#e8c040'; ctx.fillRect(x + s * 0.02, y - s * 0.04, s * 0.04, s * 0.04); } }
  } else if (kind === 'guildhall') { // a wide stone hall with a banner and steps
    ctx.fillStyle = '#b9b2a3'; ctx.fillRect(px + s * 0.06, py + s * 0.38, s * 0.88, s * 0.5);
    ctx.fillStyle = '#6d6a63'; ctx.fillRect(px + s * 0.02, py + s * 0.3, s * 0.96, s * 0.1);
    ctx.fillStyle = '#7a4a3a'; tri(px + s * 0.5, py + s * 0.1, s * 0.42, s * 0.2);
    ctx.fillStyle = '#d8d2c4'; for (let k = 0; k < 4; k++) ctx.fillRect(px + s * (0.14 + k * 0.22), py + s * 0.42, s * 0.06, s * 0.42);
    ctx.fillStyle = col; ctx.fillRect(px + s * 0.44, py + s * 0.5, s * 0.12, s * 0.22);
    ctx.fillStyle = '#9a948a'; ctx.fillRect(px + s * 0.3, py + s * 0.84, s * 0.4, s * 0.06);
  } else if (kind === 'well') { // a village well on a little square
    ctx.fillStyle = '#c9b78a'; ctx.fillRect(px + s * 0.1, py + s * 0.1, s * 0.8, s * 0.8);
    ctx.fillStyle = '#8f8b82'; disc(px + s * 0.5, py + s * 0.62, s * 0.2); ctx.fillStyle = '#2f5d8a'; disc(px + s * 0.5, py + s * 0.62, s * 0.13);
    ctx.fillStyle = '#5a3d22'; ctx.fillRect(px + s * 0.32, py + s * 0.3, s * 0.04, s * 0.32); ctx.fillRect(px + s * 0.64, py + s * 0.3, s * 0.04, s * 0.32); ctx.fillStyle = '#a4472f'; tri(px + s * 0.5, py + s * 0.18, s * 0.26, s * 0.14);
  } else if (kind === 'chapel') { // a small chapel with a cross
    ctx.fillStyle = '#d8d2c4'; ctx.fillRect(px + s * 0.28, py + s * 0.5, s * 0.44, s * 0.38);
    ctx.fillStyle = '#7a5a4a'; tri(px + s * 0.5, py + s * 0.3, s * 0.32, s * 0.22);
    ctx.fillStyle = '#f2c94c'; ctx.fillRect(px + s * 0.49, py + s * 0.14, s * 0.03, s * 0.18); ctx.fillRect(px + s * 0.44, py + s * 0.19, s * 0.13, s * 0.03);
    if (fine) { ctx.fillStyle = '#5a3d22'; ctx.fillRect(px + s * 0.44, py + s * 0.68, s * 0.12, s * 0.2); ctx.fillStyle = '#7ec0e8'; ctx.fillRect(px + s * 0.34, py + s * 0.58, s * 0.08, s * 0.1); ctx.fillRect(px + s * 0.58, py + s * 0.58, s * 0.08, s * 0.1); }
  } else if (kind === 'windmill') {
    const cx = px + s * 0.5, cy = py + s * 0.35;
    ctx.fillStyle = '#9d907a'; ctx.beginPath(); ctx.moveTo(cx - s * 0.14, py + s * 0.9); ctx.lineTo(cx + s * 0.14, py + s * 0.9); ctx.lineTo(cx + s * 0.07, cy); ctx.lineTo(cx - s * 0.07, cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7a4a3a'; tri(cx, cy - s * 0.14, s * 0.1, s * 0.14);
    const a = (fine ? now / 900 : 0.4) + h;
    ctx.strokeStyle = '#b9a785'; ctx.lineWidth = Math.max(PX, s * 0.035);
    for (let k = 0; k < 4; k++) { const ang = a + k * 1.5708; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * s * 0.38, cy + Math.sin(ang) * s * 0.38); ctx.stroke(); }
  }
}

// The moving parts of a pixel building: windmill sails, chimney smoke, the forge fire (one art pixel = PX)
function buildingLife(kind, sp, px, py, h, now) {
  const q = PX, x0 = px + sp.x * q, y0 = py + sp.y * q;
  const smoke = (cx, cy, rgb, a0, per) => { // a little square puff that rises and fades (the layer dithers it away)
    const u = (now / per + (h & 7) / 8) % 1, r = Math.round(2 + u * 2) * q;
    ctx.fillStyle = 'rgba(' + rgb + ',' + (a0 * (1 - u)) + ')'; ctx.fillRect(cx - r / 2 + Math.round(Math.sin(u * 5 + h)) * q, cy - u * 9 * q - r, r, r);
  };
  if (kind === 'windmill') {
    const cx = x0 + 7.5 * q, cy = y0 + 2 * q, a = now / 900 + h;
    for (let k = 0; k < 4; k++) { // each sail: weathered canvas on a dark wooden spar
      const ang = a + k * 1.5708, ex = cx + Math.cos(ang) * 7 * q, ey = cy + Math.sin(ang) * 7 * q;
      ctx.strokeStyle = '#b9a785'; ctx.lineWidth = q * 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * 2 * q, cy + Math.sin(ang) * 2 * q); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = q; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
    }
    ctx.fillStyle = '#4f3420'; ctx.fillRect(cx - q, cy - q, 2 * q, 2 * q);
  } else if (kind === 'bakery') smoke(x0 + 11 * q, y0, '235,235,235', 0.6, 1700);
  else if (kind === 'smithy') {
    smoke(x0 + 12 * q, y0, '70,70,70', 0.6, 1500);
    if (Math.sin(now / 130 + h) > 0) { ctx.fillStyle = '#ffd24a'; ctx.fillRect(x0 + 4 * q, y0 + 8 * q, 2 * q, 2 * q); }
  } else if (kind === 'tavern') smoke(x0 + 4 * q, y0, '90,90,90', 0.45, 2000);
  else if (kind === 'house' && (h & 3) === 1) smoke(x0 + 10 * q, y0, '120,120,120', 0.35, 2300);
}

// A destroyed house: broken walls in the house's own colour, a few stones and weeds on slightly trodden ground (not a dark
// patch); it smoulders for the first years
function drawRuin(px, py, s, age, h, now) {
  if (artOn && s >= 16) { const sp = spriteCanvas('b_ruin' + (h & 1), null, WALLS[(h >>> 2) & 3]); drawSprite(sp, px + sp.x * PX, py + sp.y * PX, PX, (h >>> 4) & 1); }
  else {
    ctx.fillStyle = 'rgba(74,52,32,0.5)'; ctx.fillRect(px + s * 0.06, py + s * 0.5, s * 0.88, s * 0.45); // burnt, trodden ground
    ctx.fillStyle = WALLS[(h >>> 2) & 3]; ctx.fillRect(px + s * 0.14, py + s * 0.3, s * 0.14, s * 0.5); ctx.fillRect(px + s * 0.14, py + s * 0.66, s * 0.38, s * 0.14); // a broken wall
    ctx.fillStyle = '#9b958a';
    for (let k = 0; k < 4; k++) { const hh = hash(h + k); ctx.fillRect(px + s * (0.08 + (hh & 7) * 0.1), py + s * (0.6 + ((hh >>> 3) & 3) * 0.08), s * 0.14, s * 0.1); } // rubble
    ctx.fillStyle = '#2e2218'; ctx.fillRect(px + s * 0.6, py + s * 0.35, s * 0.07, s * 0.45); ctx.fillRect(px + s * 0.5, py + s * 0.72, s * 0.32, s * 0.07); // charred beams
  }
  if (age < 6) { // still burning
    for (let k = 0; k < 3; k++) {
      const fl = 0.6 + 0.4 * Math.sin(now / 90 + h + k * 2), fx = px + s * (0.25 + k * 0.25), fh = s * 0.32 * fl;
      ctx.fillStyle = '#e8541c'; tri(fx, py + s * 0.62 - fh, s * 0.1, fh);
      ctx.fillStyle = '#ffd24a'; tri(fx, py + s * 0.62 - fh * 0.6, s * 0.05, fh * 0.6);
    }
    const u = (now / 1400 + (h & 255) / 255) % 1;
    ctx.fillStyle = `rgba(60,60,60,${0.4 * (1 - u)})`; disc(px + s * 0.5, py + s * 0.3 - u * s * 0.7, s * (0.1 + u * 0.12));
  }
}

function drawPerson(x, y, s, col, h, now) {
  const u = Math.max(3, s * 0.28), bob = Math.sin(now / 110 + h) * u * 0.08;
  if (artOn) { drawSprite(spriteCanvas('person', col), x - 1.5 * PX, y - 5 * PX + (bob > u * 0.04 ? -PX : 0), PX); return; }
  ctx.fillStyle = col; ctx.fillRect(x - u * 0.3, y - u * 0.7 + bob, u * 0.6, u * 0.7);
  ctx.fillStyle = '#f0d2a8'; ctx.fillRect(x - u * 0.22, y - u * 1.1 + bob, u * 0.44, u * 0.4);
}
const PERSON_COLORS = ['#2f5d8a', '#6b8e3d', '#b08a4a', '#8a4a6b'];

// Fishing boats sail out from their harbor along a water route (a breadth-first path over the same body of water, up to maxD
// tiles away) and back again, so they get a long way out instead of circling the pier. Render-only.
// Places on open water for a port's own craft and for escorts: `least` to `most` tiles from the dock, at least `gap` apart, never close to a harbor; in an order that looks random but stays
const seaSpots = new Map(); let seaSpotsOf = null;
function seaPlaces(dock, least, most, gap, count) {
  if (seaSpotsOf !== world) { seaSpots.clear(); seaSpotsOf = world; } const N = world.size, s0 = dock.y * N + dock.x, key = s0 + '|' + least + '|' + count, old = seaSpots.get(key); if (old) return old;
  const depth = new Map([[s0, 0]]), q = [s0], docks = state.cities.filter(c => c.dock).map(c => c.dock), ok = [], out = [];
  for (let h = 0; h < q.length; h++) { const i = q[h], d = depth.get(i), x = i % N, y = (i / N) | 0; if (d >= most * 1.5) continue; for (const [dx, dy] of DIRS8) { const X = x + dx, Y = y + dy, j = Y * N + X; if (X < 1 || Y < 1 || X >= N - 1 || Y >= N - 1 || depth.has(j) || !isWater(world, X, Y) || Math.hypot(X - dock.x, Y - dock.y) > most) continue; depth.set(j, d + 1); q.push(j); } }
  for (const i of q) { const x = i % N, y = (i / N) | 0; if (Math.hypot(x - dock.x, y - dock.y) < least || docks.some(o => Math.hypot(o.x - x, o.y - y) < 8.5)) continue; if (DIRS8.every(([a, b]) => isWater(world, x + a, y + b))) ok.push([hash(i * 7 + s0) >>> 0, x, y]); }
  ok.sort((a, b) => a[0] - b[0]); for (const [, x, y] of ok) { if (out.length >= count) break; if (out.every(o => Math.hypot(o.x - x, o.y - y) >= gap)) out.push({ x, y }); }
  seaSpots.set(key, out); return out;
}
function fishRoutes(c, dock, maxD) {
  if (c._fr && c._fr.dock === dock && c._fr.far) return c._fr.routes;
  const size = world.size, start = dock.y * size + dock.x, comp = world.waterComp[start];
  const par = new Map([[start, -1]]), depth = new Map([[start, 0]]), q = [start];
  for (let h = 0; h < q.length; h++) {
    const i = q[h], d = depth.get(i);
    if (d >= maxD) continue;
    const x = i % size, y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (par.has(j) || !isWater(world, nx, ny) || world.waterComp[j] !== comp) continue;
      par.set(j, i); depth.set(j, d + 1); q.push(j);
    }
  }
  // At sea every boat has a fishing ground of its own, far out and well apart from the others (all of them once worked within a few tiles of the harbor)
  const far = q.filter(i => depth.get(i) >= Math.min(maxD, 4)), pool = far.length ? far : q, routes = [], L = c.dock === dock ? seaPlaces(dock, 9, 16, 4.5, 8) : [];
  for (let k = 0; k < Math.max(5, L.length); k++) {
    const end = pool[hash(c.x * 31 + c.y * 17 + k * 101) % pool.length], path = seaPath(world, dock, L.length ? L[k % L.length] : { x: end % size, y: (end / size) | 0 }) || [start]; // (straight out, at any angle)
    routes.push(path.map(i => [i % size, (i / size) | 0]));
  }
  c._fr = { dock, routes, far: true };
  return routes;
}
function drawFishingBoats(c, dock, n, maxD, s, fine, now) {
  const W = canvas.width, H = canvas.height, routes = fishRoutes(c, dock, maxD);
  for (let k = 0; k < n; k++) {
    const route = routes[k % routes.length], len = route.length - 1, h = hash(c.x * 71 + c.y * 13 + k);
    if (len < 1) continue;
    const ph = (now / ((15000 + (h % 7000)) * Math.max(1, len / 9)) + (h % 97) / 97) % 1, tri = ph < 0.5 ? ph * 2 : 2 - ph * 2, f = tri * tri * (3 - 2 * tri) * len; // out and back, slowing at both ends
    const i = Math.min(len - 1, Math.floor(f)), u = f - i, wx = route[i][0] + (route[i + 1][0] - route[i][0]) * u, wy = route[i][1] + (route[i + 1][1] - route[i][1]) * u;
    const bx = (wx - cam.x) * s + W / 2 + s / 2, by = (wy - cam.y) * s + H / 2 + s * 0.6 + Math.sin(now / 700 + h) * s * 0.02;
    if (bx < -s * 2 || by < -s * 2 || bx > W + s * 2 || by > H + s * 2) continue;
    const back = ph >= 0.5, sx = route[i + 1][0] - route[i][0], sy = route[i + 1][1] - route[i][1]; // sailing out, or back home
    shipSprite('sloop', bx, by, s * 0.55, '#c9b78a', fine, now, h, true, back ? dir8(-sx, -sy) : dir8(sx, sy));
    if (fine) { ctx.strokeStyle = 'rgba(235,235,235,0.55)'; ctx.lineWidth = Math.max(PX, s * 0.015); ctx.beginPath(); ctx.arc(bx - s * 0.3, by + s * 0.12, s * 0.22, 0.3, 2.6); ctx.stroke(); } // the net
  }
}

function drawPort(c, s, fine, now) {
  const W = canvas.width, H = canvas.height;
  const dx = (c.dock.x - cam.x) * s + W / 2, dy = (c.dock.y - cam.y) * s + H / 2;
  ctx.fillStyle = '#7a5230'; ctx.fillRect(dx + s * 0.1, dy + s * 0.1, s * 0.8, s * 0.3); ctx.fillRect(dx + s * 0.4, dy + s * 0.1, s * 0.2, s * 0.8); // pier
  if (fine) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 1; k < 7; k++) ctx.fillRect(dx + s * 0.4, dy + s * (0.1 + k * 0.1), s * 0.2, Math.max(PX, s * 0.01));
    ctx.fillStyle = '#3b2a1a'; for (let k = 0; k < 3; k++) { ctx.fillRect(dx + s * 0.35, dy + s * (0.2 + k * 0.25), s * 0.05, s * 0.05); ctx.fillRect(dx + s * 0.6, dy + s * (0.2 + k * 0.25), s * 0.05, s * 0.05); }
    ctx.fillStyle = '#a07a45'; ctx.fillRect(dx + s * 0.12, dy + s * 0.14, s * 0.13, s * 0.13); ctx.fillRect(dx + s * 0.28, dy + s * 0.2, s * 0.1, s * 0.1);
    ctx.fillStyle = '#6b4a2b'; disc(dx + s * 0.7, dy + s * 0.3, s * 0.06); disc(dx + s * 0.82, dy + s * 0.28, s * 0.06);
    if (c.size >= 20) { // crane
      ctx.strokeStyle = '#4b3320'; ctx.lineWidth = Math.max(PX, s * 0.03);
      const sw = Math.sin(now / 1500 + c.x) * s * 0.08;
      ctx.beginPath(); ctx.moveTo(dx + s * 0.15, dy + s * 0.4); ctx.lineTo(dx + s * 0.15, dy - s * 0.2); ctx.lineTo(dx + s * 0.55 + sw, dy - s * 0.2); ctx.lineTo(dx + s * 0.55 + sw, dy + s * 0.05); ctx.stroke();
    }
    // dock workers carry crates up and down the pier
    for (let k = 0; k < 2; k++) {
      const u = ((now / 5000) + k * 0.5) % 1, v = u < 0.5 ? u * 2 : 2 - u * 2;
      drawPerson(dx + s * 0.5, dy + s * (0.15 + v * 0.7), s, PERSON_COLORS[k], c.x + k, now);
    }
  } else { ctx.fillStyle = '#a07a45'; ctx.fillRect(dx + s * 0.15, dy + s * 0.15, s * 0.12, s * 0.12); }
  // moored ships (more in big or trading ports)
  const m = Math.min(c.berths.length, 1 + Math.floor(c.size / 10) + (c.industry === 'Trade' ? 2 : 0));
  for (let k = 0; k < m; k++) {
    const b = c.berths[k], h = hash(c.x * 131 + c.y * 17 + k), type = (h & 1) ? TRADE_TYPES[h % 3] : WAR_TYPES[h % 3];
    shipSprite(type, (b.x - cam.x) * s + W / 2 + s / 2, (b.y - cam.y) * s + H / 2 + s * 0.6, s * 0.9, '#c9b78a', fine, now, h, false, (h >>> 3) & 1 ? 0 : 4);
  }
  if (c.industry === 'Fish' && c.berths.length > 3) drawFishingBoats(c, c.dock, 3 + (c.size >= 25 ? 1 : 0), 9, s, fine, now); // fishing boats sail well out to sea
}

// A fishing harbor on a lake: a little pier and fishing boats that drift over the lake and trail nets (they never leave the lake)
function drawLakePort(c, s, fine, now) {
  const W = canvas.width, H = canvas.height, d = c.lakeDock;
  const dx = (d.x - cam.x) * s + W / 2, dy = (d.y - cam.y) * s + H / 2;
  ctx.fillStyle = '#7a5230'; ctx.fillRect(dx + s * 0.25, dy + s * 0.15, s * 0.5, s * 0.14); ctx.fillRect(dx + s * 0.4, dy + s * 0.1, s * 0.16, s * 0.6);
  if (fine) { ctx.fillStyle = '#a07a45'; ctx.fillRect(dx + s * 0.28, dy + s * 0.18, s * 0.1, s * 0.1); ctx.fillStyle = '#3b2a1a'; ctx.fillRect(dx + s * 0.34, dy + s * 0.5, s * 0.04, s * 0.04); ctx.fillRect(dx + s * 0.58, dy + s * 0.5, s * 0.04, s * 0.04); }
  drawFishingBoats(c, d, Math.min(4, 2 + Math.floor(c.size / 20)), 8, s, fine, now); // across the whole lake
}

// A pixel street or road piece on the ground (main canvas, close-up): a line of wd x wd squares from art pixel (ax, ay) to
// (bx, by) (world x 16), drawn with the current fill colour on the art grid
function pixSeg(ax, ay, bx, by, wd, s) {
  const q = s / ART, ox = canvas.width / 2 - cam.x * s, oy = canvas.height / 2 - cam.y * s, o = wd >> 1;
  const dx = Math.abs(bx - ax), dy = -Math.abs(by - ay), sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
  let e = dx + dy, x = ax, y = ay;
  for (let guard = 0; guard < 2000; guard++) {
    const X = Math.round(ox + (x - o) * q), Y = Math.round(oy + (y - o) * q);
    ctx.fillRect(X, Y, Math.round(ox + (x - o + wd) * q) - X, Math.round(oy + (y - o + wd) * q) - Y);
    if (x === bx && y === by) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x += sx; }
    if (e2 <= dx) { e += dx; y += sy; }
  }
}

// Cities occupy a terrain-shaped footprint with roads and different kinds of buildings
// How much of street piece e (index into c.streets) is laid, 0..1 (layLanes in cities.js)
// (as far as the pictures of the town show it: `lanes` of its moment, not of today, or far and near differ)
const laneLaid = (c, e) => { const n = Homes.noteOf(c), l = (n && n.lanes) || c.laneLaid; return l && l.length === c.streets.length / 3 ? l[e / 3] ?? 1 : 1; }; // (streets that only the town plan has are always there)
// How far a battle line can stretch to each side of (x, y) along (nx, ny), up to `half` tiles, before its soldiers would stand
// in the sea, in a river, on a castle wall, on mountains or in the land of a third country (neither the corps'
// own nation nor the enemy it faces): [to the left, to the right]. The line is drawn only over that ground. Where the corps
// itself stands on a mountain, that kind of ground does not stop it.
function lineRoom(x, y, nx, ny, half, nation = -1, enemy = -1) {
  const size = world.size, ix0 = clamp(Math.floor(x), 0, size - 1), iy0 = clamp(Math.floor(y), 0, size - 1), i0 = iy0 * size + ix0, out = [half, half];
  const high = (t) => t === T.MOUNTAIN || t === T.SNOW, onHigh = high(world.tiles[iy0][ix0]);
  for (let side = 0; side < 2; side++) {
    const sg = side ? 1 : -1;
    for (let d = 0.25; d <= half + 1e-6; d += 0.25) {
      const X = Math.floor(x + nx * d * sg), Y = Math.floor(y + ny * d * sg);
      if (X === ix0 && Y === iy0) continue;
      const i = Y * size + X;
      const o = X < 0 || Y < 0 || X >= size || Y >= size ? -2 : state.owner[i];
      if (o === -2 || isWater(world, X, Y) || (state.wallBlock && state.wallBlock.has(i)) || world.river[i]
        || (!onHigh && high(world.tiles[Y][X])) || (nation >= 0 && o >= 0 && o !== nation && o !== enemy)) { out[side] = Math.max(0, d - 0.25); break; }
    }
  }
  return out;
}
function drawCities(lod, now, pass) { // pass: 'ground' (built-up ground and streets), 'objects' (the rest) or 'all'
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size;
  const tileX = (i) => ((i % size) - cam.x) * s + W / 2, tileY = (i) => (((i / size) | 0) - cam.y) * s + H / 2;
  for (const c of state.cities) {
    const id = state.owner[c.y * size + c.x];
    if (id < 0 || Settlers.coming(c)) continue;
    const px = (c.x - cam.x) * s + W / 2, py = (c.y - cam.y) * s + H / 2, m = 14 * s + 40;
    if (px < -m || py < -m || px > W + m || py > H + m) continue;
    const col = state.nations[id].color;
    if (lod === 1) {
      const sz = Math.max(3, Math.min(s, 3) /* (a mark, not a town: it does not grow for ever when the player keeps level 1 close up) */ * (1 + Math.sqrt(homesDone(state, c)) * 0.45) + (c.level >= 3 ? 1 : 0)), cx = px + s / 2, cy = py + s / 2;
      ctx.fillStyle = '#000'; ctx.fillRect(cx - sz / 2 - 1, cy - sz / 2 - 1, sz + 2, sz + 2);
      ctx.fillStyle = col; ctx.fillRect(cx - sz / 2, cy - sz / 2, sz, sz);
      continue;
    }
    if (pass !== 'objects') {
      ctx.fillStyle = lod === 4 ? 'rgba(110, 90, 60, 0.22)' : 'rgba(110, 90, 60, 0.4)'; // built-up ground shows the city's shape
      for (let n = 1; n < c.size; n++) { if (c.kinds[n] === 'bridge') continue; const h = c.footprint[n]; ctx.fillRect(tileX(h), tileY(h), s + 0.5, s + 0.5); }
    }
    if (lod === 2) {
      const d = Math.max(1.5 * PX, s * 0.55), o = (s - d) / 2, sz = Math.max(3, s * (c.level >= 3 ? 2 : 1.4));
      for (let n = 1; n < c.size; n++) { const h = c.footprint[n]; if (c.ruins.has(h)) continue; ctx.fillStyle = c.kinds[n] === 'bridge' ? '#8a6a3f' : '#f1e6c8'; ctx.fillRect(tileX(h) + o, tileY(h) + o, d, d); }
      ctx.fillStyle = '#000'; ctx.fillRect(px + s / 2 - sz / 2 - 1, py + s / 2 - sz / 2 - 1, sz + 2, sz + 2);
      ctx.fillStyle = col; ctx.fillRect(px + s / 2 - sz / 2, py + s / 2 - sz / 2, sz, sz);
      if (c.dock) { ctx.fillStyle = '#7a5230'; ctx.fillRect((c.dock.x - cam.x) * s + W / 2, (c.dock.y - cam.y) * s + H / 2, Math.max(2, s * 0.8), Math.max(2, s * 0.8)); }
      else if (c.lakeDock) { ctx.fillStyle = '#9a7a55'; ctx.fillRect((c.lakeDock.x - cam.x) * s + W / 2, (c.lakeDock.y - cam.y) * s + H / 2, Math.max(2, s * 0.6), Math.max(2, s * 0.6)); }
      continue;
    }
    const fine = lod === 4;
    // streets: the city's street plan (grid, ring, winding and branching streets); main streets are paved
    const sts = c.streets;
    if (pass !== 'objects' && fine) { // close-up: streets laid out pixel by pixel on the art grid, with a darker kerb
      for (let pass2 = 0; pass2 < 2; pass2++)
        for (let e = 0; e < sts.length; e += 3) {
          const lp = laneLaid(c, e);
          if (sts[e + 1] >= c.size || lp <= 0) continue;
          const ta = c.footprint[sts[e]], tb = c.footprint[sts[e + 1]], paved = sts[e + 2] === 1, wd = paved ? 4 : 3;
          ctx.fillStyle = pass2 ? (paved ? '#a8a39a' : '#b79f6e') : (paved ? '#7f7b73' : '#8f7a52');
          const ax = (ta % size) * ART + 8, ay = ((ta / size) | 0) * ART + 8, bx = (tb % size) * ART + 8, by = ((tb / size) | 0) * ART + 8; // a lane being dug reaches only part way
          pixSeg(ax, ay, Math.round(ax + (bx - ax) * lp), Math.round(ay + (by - ay) * lp), wd + (pass2 ? 0 : 2), s);
        }
      if (pass === 'ground') continue;
    } else if (pass !== 'objects') {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let e = 0; e < sts.length; e += 3) {
        const lp = laneLaid(c, e);
        if (sts[e + 1] >= c.size || lp <= 0) continue;
        const ta = c.footprint[sts[e]], tb = c.footprint[sts[e + 1]], paved = sts[e + 2] === 1;
        ctx.strokeStyle = paved ? '#a8a39a' : '#b79f6e'; ctx.lineWidth = Math.max(PX, s * (paved ? 0.2 : 0.13));
        const ax = tileX(ta) + s / 2, ay = tileY(ta) + s / 2;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + (tileX(tb) + s / 2 - ax) * lp, ay + (tileY(tb) + s / 2 - ay) * lp); ctx.stroke();
      }
      if (pass === 'ground') continue;
    }
    for (let n = 1; n < c.size; n++) {
      const h = c.footprint[n], hh = hash(h), bx = tileX(h), by = tileY(h);
      if (c.ruins.has(h)) { drawRuin(bx, by, s, state.year - c.ruins.get(h), hh, now); continue; }
      drawBuilding(c.kinds[n], bx, by, s, col, hh, fine, now, h, c.industry);
    }
    if (fine && artOn) { const sp = spriteCanvas(c.capital ? 'b_keep' : 'b_hall', col, null, '#7a4a3a'); drawSprite(sp, px + sp.x * PX, py + sp.y * PX, PX); } // close-up: pixel keep or town hall
    else if (c.capital) { // the capital has a castle with a flag
      ctx.fillStyle = '#b9b2a3'; ctx.fillRect(px + s * 0.1, py + s * 0.3, s * 0.8, s * 0.65);
      for (let b = 0; b < 3; b++) ctx.fillRect(px + s * (0.1 + b * 0.3), py + s * 0.18, s * 0.2, s * 0.15);
      ctx.fillStyle = '#4b3320'; ctx.fillRect(px + s * 0.47, py - s * 0.35, Math.max(PX, s * 0.06), s * 0.55);
      ctx.fillStyle = col; ctx.fillRect(px + s * 0.53, py - s * 0.35 + (fine ? Math.sin(now / 300) * s * 0.01 : 0), s * 0.35, s * 0.22);
      if (fine) { ctx.fillStyle = '#3b2a1a'; ctx.fillRect(px + s * 0.4, py + s * 0.62, s * 0.2, s * 0.33); ctx.fillStyle = '#2a2a2a'; ctx.fillRect(px + s * 0.18, py + s * 0.45, s * 0.1, s * 0.14); ctx.fillRect(px + s * 0.72, py + s * 0.45, s * 0.1, s * 0.14); }
    } else {
      ctx.fillStyle = '#d9cfb8'; ctx.fillRect(px + s * 0.15, py + s * 0.4, s * 0.7, s * 0.55);
      ctx.fillStyle = '#a4472f'; tri(px + s * 0.5, py + s * 0.05, s * 0.5, s * 0.4);
      ctx.fillStyle = col; ctx.fillRect(px + s * 0.42, py + s * 0.62, s * 0.16, s * 0.33);
    }
    // townsfolk: tiny dots at the near level, walking people and carts when close
    const agents = Math.min(c.size - 1, fine ? 18 : 10);
    for (let a = 0; a < agents; a++) {
      const hh = hash(c.x * 977 + c.y * 31 + a), ne = sts.length / 3, e = (hh % Math.max(1, ne)) * 3;
      if (!ne || sts[e + 1] >= c.size || c.ruins.has(c.footprint[sts[e + 1]]) || laneLaid(c, e) < 1) continue; // people walk along the (finished) streets
      const p = c.footprint[sts[e]], t = c.footprint[sts[e + 1]], sp = 6000 + ((hh >>> 4) % 5000);
      let u = ((now / sp) + ((hh >> 9) & 255) / 255) % 1; u = u < 0.5 ? u * 2 : 2 - u * 2;
      const x0 = tileX(p) + s / 2, y0 = tileY(p) + s / 2, ax = x0 + (tileX(t) + s / 2 - x0) * u, ay = y0 + (tileY(t) + s / 2 - y0) * u;
      if (!fine) { ctx.fillStyle = (hh & 1) ? '#2f5d8a' : '#f0d2a8'; ctx.fillRect(ax - 1, ay - 1, 2, 2); continue; }
      if ((hh & 7) === 5) { // a cart
        ctx.fillStyle = '#6b4a2b'; ctx.fillRect(ax - s * 0.09, ay - s * 0.07, s * 0.18, s * 0.09); ctx.fillStyle = '#2a2a2a'; disc(ax - s * 0.05, ay + s * 0.03, s * 0.03); disc(ax + s * 0.05, ay + s * 0.03, s * 0.03);
      } else drawPerson(ax, ay, s, (hh & 3) === 0 ? col : PERSON_COLORS[hh & 3], hh, now);
    }
    if (c.dock) drawPort(c, s, fine, now); else if (c.lakeDock) drawLakePort(c, s, fine, now);
  }
}

// ---------- castles ----------
// Wall rings with towers (open tops with archers) and gates, built piece by piece. Hit points show as cracks, missing
// battlements and rubble. During a siege the gates are shut and archers shoot at the besiegers. Pieces are drawn row by row
// from the top of the map to the bottom, so lower pieces cover the ones behind them.
const STONE = '#8f8b82', STONE_LIGHT = '#aaa69b', STONE_DARK = '#6d6a63';
function castleRows(cs) { if (!cs.byY) cs.byY = cs.segs.slice().sort((a, b) => a.y - b.y || a.x - b.x); return cs.byY; }

// The flag of the nation that owns the castle (its real flag picture, waving); a plain patch if there is no picture
let castleFlag = null;
function drawBanner(x, y, w, h, col, pole) { // a flag on its own flagpole (the pole is pole x the flag's height long); the flag hangs still
  const pw = Math.max(PX, w * 0.06);
  ctx.fillStyle = '#4b3320'; ctx.fillRect(x - pw, y - h * 0.15, pw, h * (pole || 2.2));
  const cv = castleFlag;
  if (!cv) { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); return; }
  if (artOn) { const fw = Math.max(3, Math.round(w / PX)), fh = Math.max(2, Math.round(h / PX)); drawSprite({ cv: flagPixels(cv, fw, fh), w: fw, h: fh }, x, y, PX); return; } // one flag pixel = one art pixel
  ctx.drawImage(cv, x, y, w, h);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = Math.max(PX, h * 0.05); ctx.strokeRect(x, y, w, h);
}

function drawArcher(x, y, u, col, tx, ty) { // a small archer; u = size in px, he aims at (tx, ty)
  ctx.fillStyle = col; ctx.fillRect(x - u * 0.25, y - u * 0.7, u * 0.5, u * 0.7);
  ctx.fillStyle = '#f0d2a8'; ctx.fillRect(x - u * 0.2, y - u * 1.1, u * 0.4, u * 0.4);
  const dx = tx - x, dy = ty - y, l = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx);
  ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = Math.max(PX, u * 0.12);
  ctx.beginPath(); ctx.arc(x + dx / l * u * 0.5, y - u * 0.45 + dy / l * u * 0.5, u * 0.5, a - 1.1, a + 1.1); ctx.stroke();
}

function drawArrow(x0, y0, x1, y1, t, s) { // an arrow on its way, flying in an arc
  const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t - Math.sin(Math.PI * t) * s * 0.9;
  ctx.fillStyle = '#3b2a1a'; ctx.fillRect(x, y, Math.max(2, s * 0.09), Math.max(PX, s * 0.025));
}

function drawCrack(px, py, s, h) {
  ctx.strokeStyle = '#2b2926'; ctx.lineWidth = Math.max(PX, s * 0.035);
  const x = px + s * (0.2 + (h & 3) * 0.16);
  ctx.beginPath(); ctx.moveTo(x, py + s * 0.3); ctx.lineTo(x + s * 0.08, py + s * 0.5); ctx.lineTo(x - s * 0.05, py + s * 0.68); ctx.lineTo(x + s * 0.06, py + s * 0.9); ctx.stroke();
}

function drawRubbleSeg(g, px, py, s, fine, now) {
  if (fine && artOn) drawSprite(spriteCanvas('w_rubble'), px, py + 9 * PX, PX, g.i & 1); // pixel heap of fallen stones
  else ctx.fillStyle = STONE_DARK, ctx.fillRect(px + s * 0.06, py + s * 0.72, s * 0.88, s * 0.28);
  if (!(fine && artOn)) for (let k = 0; k < 6; k++) { const h = hash(g.i * 7 + k); ctx.fillStyle = (h & 1) ? STONE : '#58544d'; ctx.fillRect(px + ((h >> 3) & 7) / 8 * s * 0.8 + s * 0.05, py + s * 0.55 + ((h >> 6) & 3) * s * 0.1, s * 0.16, s * 0.14); }
  if (fine && state.year - (g.fell ?? -99) < 3) { // freshly fallen: smoke and flames
    const u = (now / 1100 + (g.i % 7) / 7) % 1;
    ctx.fillStyle = 'rgba(70,70,70,' + (0.5 * (1 - u)) + ')'; disc(px + s * 0.5, py + s * 0.5 - u * s * 0.7, s * (0.15 + u * 0.2));
    const fl = 0.6 + 0.4 * Math.sin(now / 90 + g.i); ctx.fillStyle = '#e8541c'; tri(px + s * 0.4, py + s * 0.72 - s * 0.3 * fl, s * 0.1, s * 0.3 * fl);
  }
}

// Pixel castle (close-up, sprites.js w_*): a front wall between columns c0 and c1 of the tile (merlons shot away as hit points drop)
function pixWallH(px, py, h, hpF, c0, c1) {
  const q = PX;
  drawSpritePart(spriteCanvas('w_h'), px, py + 5 * q, c0, 0, c1, 11, q);
  [1, 6, 11].forEach((mx, k) => { if (hpF > 0.6 || ((h >> k) & 1)) drawSpritePart(spriteCanvas('w_merlon'), px + mx * q, py + 2 * q, Math.max(0, c0 - mx), 0, Math.min(4, c1 - mx), 3, q); });
  wallHurt(px, py, h, hpF, c0, c1, 5);
}
// a side wall (north-south) from row r0 to r1 of the tile: the wall walk seen from above, merlons on both parapets
function pixWallV(px, py, h, hpF, r0, r1) {
  const q = PX;
  drawSpritePart(spriteCanvas('w_v'), px + 2 * q, py, 0, r0, 11, r1, q);
  [0, 4, 8, 12].forEach((my, k) => {
    if (my < r0 || my + 3 > r1) return;
    if (hpF > 0.6 || ((h >> k) & 1)) drawSprite(spriteCanvas('w_mv'), px + 2 * q, py + my * q, q);       // west parapet
    if (hpF > 0.6 || ((h >> (k + 4)) & 1)) drawSprite(spriteCanvas('w_mv'), px + 11 * q, py + my * q, q); // east parapet
  });
  wallHurt(px, py, h, hpF, 4, 12, Math.max(r0, 3));
}
function wallHurt(px, py, h, hpF, c0, c1, top) { // cracks below 60% hit points, a missing chunk below 30%
  const q = PX;
  if (hpF < 0.6) { const cx = c0 + 1 + (h & 3) * Math.max(1, Math.floor((c1 - c0 - 4) / 3)); if (cx + 3 <= c1) drawSpritePart(spriteCanvas('w_crack'), px + cx * q, py + top * q, 0, 0, 3, Math.min(9, 16 - top), q); }
  if (hpF < 0.3) { ctx.fillStyle = '#4a4540'; const a = Math.max(c0, c1 - 6); ctx.fillRect(px + a * q, py + (top + 1) * q, (Math.min(c1, a + 5) - a) * q, 4 * q); }
}

function drawWallBody(g, px, py, s, fine, h, hpF) {
  if (fine && artOn) { pixWallH(px, py, h, hpF, 0, 16); return; }
  ctx.fillStyle = STONE; ctx.fillRect(px, py + s * 0.3, s + 0.5, s * 0.7);
  ctx.fillStyle = STONE_LIGHT; ctx.fillRect(px, py + s * 0.3, s + 0.5, s * 0.1);
  for (let k = 0; k < 3; k++) if (hpF > 0.6 || ((h >> k) & 1)) { ctx.fillStyle = STONE_LIGHT; ctx.fillRect(px + s * (0.05 + k * 0.34), py + s * 0.15, s * 0.24, s * 0.17); } // battlements (some are shot away)
  if (fine) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(px, py + s * 0.55, s, Math.max(PX, s * 0.02)); ctx.fillRect(px, py + s * 0.78, s, Math.max(PX, s * 0.02));
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) ctx.fillRect(px + s * (0.18 + k * 0.33 + r * 0.16), py + s * (0.4 + r * 0.23), Math.max(PX, s * 0.02), s * 0.15);
  }
  if (hpF < 0.6) drawCrack(px, py, s, h);
  if (hpF < 0.3) { ctx.fillStyle = '#4a4540'; ctx.fillRect(px + s * 0.5, py + s * 0.3, s * 0.35, s * 0.3); } // a chunk is gone
}

// A wall that runs north-south runs away from the viewer, so it is seen from above: the lit wall walk in the middle between two
// parapets, with merlons on both parapets one behind the other like the rungs of a ladder (like a real wall seen in 3D).
// (An east-west wall is seen from the front: a tall face with battlements on top. The two are separate models.)
function drawWallV(px, py, s, fine, h, hpF, y0, y1) {
  if (fine && artOn) { pixWallV(px, py, h, hpF, Math.round(y0 * 16), Math.round(y1 * 16)); return; }
  const x = px + s * 0.14, w = s * 0.7, top = py + s * y0, len = s * (y1 - y0) + 0.5;
  ctx.fillStyle = STONE; ctx.fillRect(x, top, w, len);                                     // the parapets
  ctx.fillStyle = STONE_DARK; ctx.fillRect(x + w * 0.2, top, w * 0.6, len);                // their shaded inner edges
  ctx.fillStyle = STONE_LIGHT; ctx.fillRect(x + w * 0.27, top, w * 0.46, len);             // the wall walk
  for (let k = 0; k < 4; k++) { // merlons on both parapets (some are shot away)
    const my = py + s * k * 0.25;
    if (my < top - s * 0.01 || my + s * 0.16 > top + len + s * 0.01) continue;
    ctx.fillStyle = STONE_LIGHT;
    if (hpF > 0.6 || ((h >> k) & 1)) ctx.fillRect(x, my, w * 0.2, s * 0.12);
    if (hpF > 0.6 || ((h >> (k + 4)) & 1)) ctx.fillRect(x + w * 0.8, my, w * 0.2, s * 0.12);
  }
  if (fine) { ctx.fillStyle = 'rgba(0,0,0,0.16)'; for (let k = 1; k < 5; k++) ctx.fillRect(x, py + s * k * 0.2, w, Math.max(PX, s * 0.015)); }
  if (hpF < 0.6) { ctx.strokeStyle = '#2b2926'; ctx.lineWidth = Math.max(PX, s * 0.035); const y = py + s * (0.2 + (h & 3) * 0.16); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.5, y + s * 0.07); ctx.lineTo(x + w * 0.3, y + s * 0.16); ctx.lineTo(x + w, y + s * 0.2); ctx.stroke(); }
  if (hpF < 0.3) { ctx.fillStyle = '#4a4540'; ctx.fillRect(x + w * 0.1, py + s * 0.35, w * 0.8, s * 0.22); }
}

// One wall piece: by its orientation a front wall (h), a side wall (v) or a corner/junction (c) made of both
// A corner (or junction) of the wall: a square buttress post where the arms meet. Only the arms that really exist are drawn
// (a front face towards west and/or east, a side wall towards north and/or south), so every corner looks different.
function drawWallCorner(g, px, py, s, fine, h, hpF) {
  const a = g.arms || {};
  if (fine && artOn) { // the arms that exist, then the square post with its two corner merlons
    const q = PX;
    if (a.l || a.r) pixWallH(px, py, h, hpF, a.l ? 0 : 4, a.r ? 16 : 12);
    if (a.u || a.d) pixWallV(px, py, h, hpF, a.u ? 0 : 7, a.d ? 16 : 11);
    drawSprite(spriteCanvas('w_post'), px + 2 * q, py, q);
    if (hpF > 0.5 || (h & 1)) drawSprite(spriteCanvas('w_pm'), px + 2 * q, py, q);
    if (hpF > 0.5 || (h & 2)) drawSprite(spriteCanvas('w_pm'), px + 11 * q, py, q);
    wallHurt(px, py, h, hpF, 3, 13, 4);
    return;
  }
  if (a.l || a.r) { // the front faces end at the post (or run out through the tile)
    const x0 = a.l ? 0 : 0.28, x1 = a.r ? 1 : 0.72;
    ctx.save(); ctx.beginPath(); ctx.rect(px + s * x0, py, s * (x1 - x0) + 0.5, s); ctx.clip();
    drawWallBody(g, px, py, s, fine, h, hpF);
    ctx.restore();
  }
  if (a.u || a.d) drawWallV(px, py, s, fine, h, hpF, a.u ? 0 : 0.42, a.d ? 1 : 0.7);
  const x = px + s * 0.2, w = s * 0.6;                                      // the post
  ctx.fillStyle = STONE; ctx.fillRect(x, py + s * 0.2, w, s * 0.75);
  ctx.fillStyle = STONE_DARK; ctx.fillRect(x + w * 0.8, py + s * 0.2, w * 0.2, s * 0.75);
  ctx.fillStyle = STONE_LIGHT; ctx.fillRect(x - s * 0.03, py + s * 0.1, w + s * 0.06, s * 0.14);     // the top
  if (hpF > 0.5 || (h & 1)) ctx.fillRect(x - s * 0.03, py - s * 0.02, s * 0.16, s * 0.14);          // merlons on its corners
  if (hpF > 0.5 || (h & 2)) ctx.fillRect(x + w - s * 0.13, py - s * 0.02, s * 0.16, s * 0.14);
  if (fine) { ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(x, py + s * 0.45, w, Math.max(PX, s * 0.02)); ctx.fillRect(x, py + s * 0.7, w, Math.max(PX, s * 0.02)); }
  if (hpF < 0.6) drawCrack(px, py, s, h);
  if (hpF < 0.3) { ctx.fillStyle = '#4a4540'; ctx.fillRect(x + w * 0.1, py + s * 0.25, w * 0.5, s * 0.3); }
}

function drawWallPiece(g, px, py, s, fine, h, hpF) {
  const a = g.arms || {}, hor = a.l || a.r, ver = a.u || a.d;
  if (g.orient === 'v') { drawWallV(px, py, s, fine, h, hpF, 0, 1); return; }
  if (g.orient === 'h' || !ver) { drawWallBody(g, px, py, s, fine, h, hpF); return; }
  if (!hor) { drawWallV(px, py, s, fine, h, hpF, a.u ? 0 : 0.3, a.d ? 1 : 0.8); return; }
  drawWallCorner(g, px, py, s, fine, h, hpF);                               // corners, junctions: their own model
}

// A gate in a north-south wall works like any gate (roads, caravans and the siege use it), but seen from above and the south its
// opening faces east or west and cannot be seen: it is drawn as a plain stretch of the wall.
function drawGateV(g, px, py, s, fine, h, hpF, col, besieged) {
  drawWallV(px, py, s, fine, h, hpF, 0, 1);
}
function drawTowerSeg(g, px, py, s, fine, now, col, besieged, aim) {
  const h = hash(g.i), hpF = g.hp / g.max;
  if (fine && artOn) { // pixel tower (sprites.js w_tower) with its merlons
    drawSprite(spriteCanvas('w_tower'), px, py - 10 * PX, PX);
    [0, 4, 9, 13].forEach((mx, k) => { if (hpF > 0.5 || ((h >> k) & 1)) drawSprite(spriteCanvas('w_tm'), px + mx * PX, py - 10 * PX, PX); });
  } else {
  ctx.fillStyle = STONE; ctx.fillRect(px + s * 0.08, py - s * 0.35, s * 0.84, s * 1.35);
  ctx.fillStyle = 'rgba(0,0,0,0.13)'; ctx.fillRect(px + s * 0.66, py - s * 0.35, s * 0.26, s * 1.35);
  ctx.fillStyle = STONE_LIGHT; ctx.fillRect(px + s * 0.02, py - s * 0.5, s * 0.96, s * 0.18);
  for (let k = 0; k < 4; k++) if (hpF > 0.5 || ((h >> k) & 1)) ctx.fillRect(px + s * (0.02 + k * 0.25), py - s * 0.66, s * 0.17, s * 0.17); // battlements
  ctx.fillStyle = '#1d1a17'; ctx.fillRect(px + s * 0.44, py + s * 0.05, s * 0.12, s * 0.28); // arrow slit
  }
  if (fine && !artOn) { ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(px + s * 0.08, py + s * 0.4, s * 0.84, Math.max(PX, s * 0.02)); ctx.fillRect(px + s * 0.08, py + s * 0.7, s * 0.84, Math.max(PX, s * 0.02)); }
  drawBanner(px + s * 0.5, py - s * 1.1, s * 0.42, s * 0.28, col, 2.2); // the nation's flag on its pole
  if (hpF < 0.5) drawCrack(px, py - s * 0.2, s * 1.2, h);
  if (hpF < 0.25) { ctx.fillStyle = '#4a4540'; ctx.fillRect(px + s * 0.1, py - s * 0.35, s * 0.5, s * 0.4); }
  if (s >= 7 && hpF > 0.2) { // archers are always on watch on the tower; they shoot when the castle is besieged
    const idleX = px + s * 0.5 + (px + s * 0.5 > aim[2] ? 1 : -1) * s * 3, idleY = py - s * 0.5;
    const tx = besieged ? aim[0] : idleX, ty = besieged ? aim[1] : idleY;
    drawArcher(px + s * 0.5, py - s * 0.5, s * 0.34, col, tx, ty);
    if (fine) drawArcher(px + s * 0.22, py - s * 0.5, s * 0.3, col, tx, ty);
  }
}

function drawGateSeg(g, px, py, s, fine, now, col, besieged) {
  const h = hash(g.i), hpF = g.hp / g.max;
  if (g.orient === 'v') { drawGateV(g, px, py, s, fine, h, hpF, col, besieged); return; }
  if (fine && artOn) { // pixel gatehouse: open with the portcullis raised, or shut with barred doors when besieged
    drawSprite(spriteCanvas(besieged ? 'w_gate_shut' : 'w_gate'), px, py + 2 * PX, PX);
    if (hpF < 0.6) wallHurt(px, py, h, hpF, 0, 4, 5);
    drawBanner(px + s * 0.38, py - s * 0.22, s * 0.36, s * 0.24, col, 2);
    return;
  }
  drawWallBody(g, px, py, s, fine, h, hpF);
  ctx.fillStyle = '#1d1a17'; ctx.fillRect(px + s * 0.26, py + s * 0.55, s * 0.48, s * 0.45); // the archway
  ctx.beginPath(); ctx.arc(px + s * 0.5, py + s * 0.55, s * 0.24, Math.PI, 0); ctx.fill();
  if (besieged) { // shut: wooden doors with iron bands
    ctx.fillStyle = '#6b4a2b'; ctx.fillRect(px + s * 0.3, py + s * 0.58, s * 0.4, s * 0.42); ctx.beginPath(); ctx.arc(px + s * 0.5, py + s * 0.58, s * 0.2, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#2b2b2b'; ctx.fillRect(px + s * 0.3, py + s * 0.7, s * 0.4, Math.max(PX, s * 0.03)); ctx.fillRect(px + s * 0.3, py + s * 0.85, s * 0.4, Math.max(PX, s * 0.03)); ctx.fillRect(px + s * 0.49, py + s * 0.4, Math.max(PX, s * 0.03), s * 0.6);
  } else if (fine) { ctx.strokeStyle = '#555'; ctx.lineWidth = Math.max(PX, s * 0.02); for (let k = 0; k < 4; k++) { const x = px + s * (0.32 + k * 0.12); ctx.beginPath(); ctx.moveTo(x, py + s * 0.5); ctx.lineTo(x, py + s * 0.62); ctx.stroke(); } } // raised portcullis
  drawBanner(px + s * 0.38, py - s * 0.22, s * 0.36, s * 0.24, col, 2); // the nation's flag above the gate
}

function drawScaffold(px, py, s) {
  if (artOn && s >= 16) { drawSprite(spriteCanvas('w_scaffold'), px, py + 2 * PX, PX); return; }
  ctx.strokeStyle = '#8a6a3f'; ctx.lineWidth = Math.max(PX, s * 0.05);
  ctx.beginPath(); ctx.moveTo(px + s * 0.1, py + s); ctx.lineTo(px + s * 0.1, py + s * 0.2); ctx.moveTo(px + s * 0.9, py + s); ctx.lineTo(px + s * 0.9, py + s * 0.2);
  ctx.moveTo(px + s * 0.1, py + s * 0.5); ctx.lineTo(px + s * 0.9, py + s * 0.5); ctx.moveTo(px + s * 0.1, py + s * 0.8); ctx.lineTo(px + s * 0.9, py + s * 0.2); ctx.stroke();
}


function drawCastles(lod, now) {
  if (lod < 2) return;
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size;
  for (const c of state.cities) {
    const cs = c.castle;
    if (!cs) continue;
    const id = state.owner[c.y * size + c.x];
    if (id < 0 || Settlers.coming(c)) continue;
    const cx = (c.x + 0.5 - cam.x) * s + W / 2, cy = (c.y + 0.5 - cam.y) * s + H / 2, m = (cs.R + 3) * s + 30;
    if (cx < -m || cy < -m || cx > W + m || cy > H + m) continue;
    const col = state.nations[id].color, besieged = castleBesieged(state, c);
    castleFlag = state.nations[id].canvas || null;
    if (lod === 2) { // small stone dots round the city; a flashing frame when it is besieged
      const d = Math.max(1.5 * PX, s * 0.8);
      for (const g of cs.segs) {
        if (!g.on) continue;
        ctx.fillStyle = g.hp <= 0 ? '#3c3834' : g.type === 'tower' ? '#d4cebf' : g.type === 'gate' ? '#7a5230' : STONE;
        ctx.fillRect((g.x - cam.x) * s + W / 2 + (s - d) / 2, (g.y - cam.y) * s + H / 2 + (s - d) / 2, d, d);
      }
      if (besieged) { ctx.strokeStyle = (now / 300) % 1 < 0.5 ? '#ff4a4a' : '#ffd24a'; ctx.lineWidth = Math.max(2, PX); const r = (cs.R + 1) * s; ctx.strokeRect(cx - r, cy - r, 2 * r, 2 * r); }
      continue;
    }
    const fine = lod === 4;
    let aim = [cx, cy + s * 6, cx]; // where the archers shoot: at the nearest besieger (the third number is the city's middle, for 'outward')
    if (besieged && state.corps) {
      let bd = Infinity;
      for (const k of state.corps) { if (k.nation === id || k.sortie) continue; const d = Math.hypot(k.x - c.x, k.y - c.y); if (d < bd && d < cs.R + 8 && state.wars.has(pairKey(k.nation, id))) { bd = d; aim = [((k.vx ?? k.x) - cam.x) * s + W / 2, ((k.vy ?? k.y) - cam.y) * s + H / 2, cx]; } }
    }
    const next = cs.progress < cs.segs.length ? cs.order[cs.progress] : null;
    for (const g of castleRows(cs)) {
      const px = (g.x - cam.x) * s + W / 2, py = (g.y - cam.y) * s + H / 2;
      if (px < -s * 2 || py < -s * 2 || px > W + s * 2 || py > H + s * 2) continue;
      if (!g.on) { if (g === next) drawScaffold(px, py, s); continue; }
      if (g.hp <= 0) drawRubbleSeg(g, px, py, s, fine, now);
      else if (g.type === 'tower') drawTowerSeg(g, px, py, s, fine, now, col, besieged, aim);
      else if (g.type === 'gate') drawGateSeg(g, px, py, s, fine, now, col, besieged);
      else {
        drawWallPiece(g, px, py, s, fine, hash(g.i), g.hp / g.max);
        if (s >= 7 && g.hp > g.max * 0.3 && g.i % 3 === 0) { // archers are always posted on the battlements: they pace to and fro in peace, and shoot when besieged
          const v = g.orient === 'v', walk = besieged ? 0 : Math.sin(now / 1700 + g.i) * s * 0.18;
          const ax = px + s * (v ? 0.3 : 0.5) + (v ? 0 : walk), ay = py + s * (v ? 0.5 : 0.32) + (v ? walk : 0);
          const ox = (g.x - c.x) || 0, oy = (g.y - c.y) || 0, ol = Math.hypot(ox, oy) || 1;
          drawArcher(ax, ay, s * 0.3, col, besieged ? aim[0] : ax + ox / ol * s * 3, besieged ? aim[1] : ay + oy / ol * s * 3);
        }
      }
      if (fine && besieged && g.type !== 'gate' && g.hp > 0 && (g.i % 5) === 0) { // arrows fly at the besiegers
        const t = ((now / 800) + (g.i % 11) / 11) % 1;
        drawArrow(px + s * 0.5, py + s * 0.3, aim[0] + ((g.i * 7) % 5 - 2) * s * 0.2, aim[1], t, s);
      }
    }
  }
}


// ---------- ships ----------
// type: cog / caravel / sloop (merchants), galleon / longship / sloop (war ships)
const SHIP_SCALE = 0.74; // all ship sprites are drawn at this share of their tile-based size
// Map direction (0 = east, 1 = south-east, 2 = south ... 7 = north-east) of a vector
const dir8 = (dx, dy) => ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
// dir = the way the ship sails (dir8); the hand-made sprites have a view for each of the 8 directions (shipView, sprites.js)
function shipSprite(type, cx, y, w, col, fine, now, seed, moving, dir = 4) {
  w *= SHIP_SCALE;
  const hh = w * (type === 'longship' ? 0.2 : 0.3), hw = type === 'longship' ? w * 1.35 : w;
  y += fine ? Math.sin(now / 400 + seed) * w * 0.02 : 0;
  if (artOn) { // the hand-made pixel ship (sprites.js), deck row on the hull top; at mid zoom (fewer art pixels per tile) the same sprite, shrunk
    const v = shipView(type === 'sloop' && w < cam.scale * 0.5 ? 'boat' : SPRITES[type] ? type : 'cog', dir), f = Math.min(1, cam.scale / ART);
    let sp = spriteCanvas(v.name, col);
    if (f < 0.97) sp = spriteScaled(sp, f);
    if (moving) pixWake(cx - sp.w * PX / 2, y + (sp.h - sp.deck - 1) * PX, sp.w, now, seed);
    drawSprite(sp, cx - sp.w * PX / 2, y - sp.deck * PX, PX, v.flip);
    return;
  }
  // the simple drawn ship (mid zoom): mirrored when it sails east, narrower when seen from the bow or the stern
  const d = ((dir | 0) % 8 + 8) % 8, flip = d === 0 || d === 1 || d === 7, narrow = d === 2 || d === 6 ? 0.6 : d % 2 ? 0.85 : 1;
  if (!flip && narrow === 1) { shipShape(type, cx, y, w, col, fine, now, seed, moving, hh, hw); return; }
  ctx.save(); ctx.translate(cx, 0); ctx.scale(flip ? -narrow : narrow, 1); ctx.translate(-cx, 0);
  try { shipShape(type, cx, y, w, col, fine, now, seed, moving, hh, hw); } finally { ctx.restore(); }
}
function shipShape(type, cx, y, w, col, fine, now, seed, moving, hh, hw) {
  if (moving) { // a short pale ripple on both sides of the hull
    const t = (now / 1500 + seed * 0.37) % 1, d = hw * (0.05 + t * 0.12), len = hw * 0.16 * (1 - t * 0.6);
    ctx.fillStyle = t < 0.5 ? '#d6ecf2' : '#a9d0dc';
    ctx.fillRect(cx - hw * 0.45 - d - len, y + hh * 0.8, len, Math.max(PX, w * 0.04)); ctx.fillRect(cx + hw * 0.45 + d, y + hh * 0.8, len, Math.max(PX, w * 0.04));
  }
  ctx.fillStyle = type === 'longship' ? '#6b4a2b' : type === 'galleon' ? '#3b2a1a' : '#7a5230';
  ctx.beginPath(); ctx.moveTo(cx - hw / 2, y); ctx.lineTo(cx + hw / 2, y); ctx.lineTo(cx + hw * 0.38, y + hh); ctx.lineTo(cx - hw * 0.38, y + hh); ctx.closePath(); ctx.fill();
  ctx.fillStyle = col; ctx.fillRect(cx - hw / 2, y, hw, Math.max(PX, hh * 0.18)); // nation stripe
  const flag = (mx, top) => { ctx.fillStyle = col; ctx.fillRect(mx, top, w * 0.22, Math.max(PX, w * 0.1)); };
  const mast = (mx, top) => { ctx.fillStyle = '#4b3320'; ctx.fillRect(mx - w * 0.02, top, Math.max(PX, w * 0.04), y - top); };
  if (type === 'cog') {
    mast(cx, y - w * 0.95);
    ctx.fillStyle = '#f5f0e1'; ctx.fillRect(cx - w * 0.32, y - w * 0.9, w * 0.64, w * 0.55);
    ctx.fillStyle = col; ctx.fillRect(cx - w * 0.32, y - w * 0.68, w * 0.64, w * 0.1); flag(cx, y - w * 1.02);
  } else if (type === 'caravel') {
    mast(cx - w * 0.2, y - w * 0.9); mast(cx + w * 0.22, y - w * 0.7);
    ctx.fillStyle = '#d8b45a'; tri(cx - w * 0.2, y - w * 0.88, w * 0.28, w * 0.8); tri(cx + w * 0.22, y - w * 0.68, w * 0.22, w * 0.6); flag(cx - w * 0.2, y - w * 1.0);
  } else if (type === 'sloop') {
    mast(cx, y - w * 0.85);
    ctx.fillStyle = '#f5f0e1'; tri(cx + w * 0.05, y - w * 0.82, w * 0.3, w * 0.8); flag(cx, y - w * 0.95);
  } else if (type === 'galleon') {
    ctx.fillStyle = '#3b2a1a'; ctx.fillRect(cx + hw * 0.18, y - hh * 0.9, hw * 0.3, hh * 0.9); // stern castle
    mast(cx - w * 0.22, y - w * 1.0); mast(cx + w * 0.08, y - w * 0.85);
    ctx.fillStyle = '#f5f0e1'; ctx.fillRect(cx - w * 0.42, y - w * 0.95, w * 0.4, w * 0.35); ctx.fillRect(cx - w * 0.42, y - w * 0.55, w * 0.4, w * 0.3); ctx.fillRect(cx - w * 0.1, y - w * 0.8, w * 0.36, w * 0.5);
    flag(cx - w * 0.22, y - w * 1.12);
    if (fine) { ctx.fillStyle = '#000'; for (let k = 0; k < 4; k++) ctx.fillRect(cx - hw * 0.32 + k * hw * 0.18, y + hh * 0.45, w * 0.05, w * 0.05); }
  } else if (type === 'barge') { // river barge: flat hull, crates and a small sail
    ctx.fillStyle = '#8a6a3f'; for (let k = 0; k < 3; k++) ctx.fillRect(cx - w * 0.35 + k * w * 0.25, y - w * 0.16, w * 0.2, w * 0.16);
    mast(cx + w * 0.2, y - w * 0.7); ctx.fillStyle = '#efe6d0'; tri(cx + w * 0.2, y - w * 0.68, w * 0.22, w * 0.5); flag(cx + w * 0.2, y - w * 0.78);
  } else { // longship
    ctx.fillStyle = '#6b4a2b'; ctx.fillRect(cx - hw / 2, y - hh * 0.9, w * 0.06, hh * 0.9); ctx.fillRect(cx + hw / 2 - w * 0.06, y - hh * 0.9, w * 0.06, hh * 0.9); // prows
    mast(cx, y - w * 0.8);
    for (let k = 0; k < 4; k++) { ctx.fillStyle = k % 2 ? '#f5f0e1' : col; ctx.fillRect(cx - w * 0.34 + k * w * 0.17, y - w * 0.75, w * 0.17, w * 0.5); }
    if (fine) {
      for (let k = 0; k < 5; k++) { ctx.fillStyle = k % 2 ? '#c9b78a' : '#a63d2f'; ctx.fillRect(cx - hw * 0.4 + k * hw * 0.2, y + hh * 0.1, w * 0.08, w * 0.08); }
      ctx.strokeStyle = '#4b3320'; ctx.lineWidth = Math.max(PX, w * 0.02);
      for (let k = 0; k < 4; k++) { const ox = cx - hw * 0.3 + k * hw * 0.2, sw = Math.sin(now / 250 + k) * w * 0.05; ctx.beginPath(); ctx.moveTo(ox, y + hh * 0.4); ctx.lineTo(ox + sw, y + hh * 1.3); ctx.stroke(); }
    }
  }
  if (fine) { // a few crew members on deck
    for (let k = 0; k < 2; k++) { ctx.fillStyle = '#f0d2a8'; ctx.fillRect(cx - hw * 0.2 + k * hw * 0.25 + Math.sin(now / 700 + seed + k) * w * 0.04, y - w * 0.12, Math.max(PX, w * 0.05), Math.max(PX, w * 0.1)); }
  }
}

// The wake of a moving pixel ship: short strokes of foam and ripple at the waterline that run out from bow and stern and
// fade from white foam to pale blue, staggered so the water seems to move (solid colours, so they are not dithered into dots)
function pixWake(x0, wy, sw, now, seed) {
  const q = PX;
  for (let k = 0; k < 3; k++) {
    const ph = (now / 1700 + k / 3 + (seed % 7) / 7) % 1, d = Math.floor(ph * 5), len = Math.max(1, 3 - Math.floor(ph * 3)), yy = wy - (k === 1 ? q : 0);
    ctx.fillStyle = ph < 0.35 ? 'rgba(238,248,250,' + SOFT + ')' : ph < 0.7 ? 'rgba(196,227,236,' + SOFT + ')' : 'rgba(156,201,216,' + SOFT + ')';
    ctx.fillRect(x0 - (d + len) * q, yy, len * q, q);
    ctx.fillRect(x0 + (sw + d) * q, yy, len * q, q);
  }
  if (((now / 260 + seed) | 0) % 3) { ctx.fillStyle = 'rgba(214,236,242,' + SOFT + ')'; ctx.fillRect(x0 + 3 * q, wy + q, (sw - 6) * q, q); } // foam under the hull, flickering
}

// Each ship on the map is shown as a small fleet: the ship itself plus 0-3 escorts of mixed types (decoration, the simulation has one ship).
// How they move is render-only and meant to look heavy. A ship keeps the trail of tiles the simulation took it over and runs along a
// smooth curve through them like a mass on a soft spring: it gathers way, carries it and loses it slowly, and its bow swings round at
// a limited rate. Under way the escorts sail in line astern on the same curve; at rest they drift to their own places round the leader.
// In a battle both sides form a line and trade broadsides. Everything is kept in `shipMoves` (a WeakMap), so saves stay clean.
const FIRE_SHIP = [-1.35, 0.5]; // the burning boat drifts right up to the enemy
const FLEET_SLOTS = [[-2.7, 1.3], [2.9, 1.5], [-1.0, -2.6], [2.5, -2.4]]; // places at rest, tiles from the leader
const BATTLE_SLOTS = [[0.15, 2.1], [0.2, -2.1], [1.7, 1.1], [1.7, -1.1]];  // places in the line of battle: away from the enemy, along the line
// the same for the tactics (tactics.js) that do not lie in a plain line, and how far the leader itself lies off the middle of the fight
const TACTIC_SLOTS = {
  crescent: [[-0.2, 2.3], [-0.2, -2.3], [-1.1, 3.1], [-1.1, -3.1]], ram: [[0.9, 1.1], [0.9, -1.1], [1.9, 1.9], [1.9, -1.9]],
  board: [[0.1, 1.7], [0.1, -1.7], [1.3, 1.0], [1.3, -1.0]], cross: [[1.8, 0.1], [-1.8, 0.1], [2.9, 0.9], [-2.9, 0.9]], fire: [[1.5, 1.2], [0.4, -2.1], [1.7, 1.9], [1.7, -1.1]],
};
// How fast a ship may be seen to sail (tiles a second): the simulation takes it over five a second, which close by looks like a dash. It stays behind then,
// and leaves out what it cannot make up: a loop in its course (it is where it will be again), or, far behind, it takes the straight way to where the ship
// is now (`reroute`). It never fades or leaps while it is under way
const shipPace = () => 2.8 * (1 + 0.4 * clamp(Math.log2(40 / cam.scale) / 2.3, 0, 1)), SHIP_GAIN = 0.8; // (tiles a second; SHIP_GAIN = how much faster it may get within a second)
let sailMost = 9; // (a ship far behind once went at twice its speed, all at once)
const SHIP_WAY = 3.2, SHIP_TURN = 1.15, shipMoves = new WeakMap();         // stiffness of the spring (1/s), quickest turn (rad/s)
const shipBerths = new WeakMap();                                          // ship -> its berth in the port it lies in { x, y, a } (set by TownLife)
const shipSpeed = (o) => (shipMoves.get(o) || { v: 0 }).v;                 // tiles per second a ship or an escort is making on screen
const placeOnView = (x, y, m) => Math.abs(x - cam.x) * cam.scale < canvas.width / 2 + m * cam.scale && Math.abs(y - cam.y) * cam.scale < canvas.height / 2 + m * cam.scale;
const shipOnView = (sh, m) => placeOnView(sh.x, sh.y, m) || (sh.vx !== undefined && placeOnView(sh.vx, sh.vy, Math.min(m, 5))) || !!(sh.mates && sh.mates.some(e => placeOnView(e.px, e.py, 4))); // (the drawn ship lags behind: as long as it or one of its escorts is to be seen it sails on)
const mateBerths = new WeakMap();                                          // escort -> where it rides at anchor while its leader lies in port (set by TownLife)
// The way over water between two places, pulled straight wherever it can be: [[x, y], ...] or null. At most one search every now and then
let courseAt = 0;
function courseTo(x0, y0, x1, y1) {
  const N = world.size, wet = (x, y) => x >= 0 && y >= 0 && x < N && y < N && isWater(world, x, y), tile = (x, y) => { x = Math.round(x); y = Math.round(y); if (wet(x, y)) return { x, y }; for (const [a, b] of DIRS8) if (wet(x + a, y + b)) return { x: x + a, y: y + b }; return null; };
  let a = tile(x0, y0), ad = 9; const b = tile(x1, y1); if (a && !SeaRoom.clear(x0, y0, a.x, a.y, 0.15)) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const x = Math.round(x0) + i, y = Math.round(y0) + j, d = Math.hypot(x - x0, y - y0); if (d < ad && wet(x, y) && SeaRoom.clear(x0, y0, x, y, 0.15)) { ad = d; a = { x, y }; } } /* (the nearest tile may lie on the other side of a cape) */ if (!a || !b || world.waterComp[a.y * N + a.x] !== world.waterComp[b.y * N + b.x]) return null; const p = seaPath(world, a, b); if (!p) return null;
  const at = (i) => ({ x: p[i] % N, y: (p[i] / N) | 0 }), out = [SeaRoom.open(a.x, a.y, 0.6)]; let i = 0; while (i < p.length - 1) { let j = i + 1; for (let k = Math.min(p.length - 1, i + 14); k > i + 1; k--) if (waterBetween(world, at(i), at(k)) && SeaRoom.clear(at(i).x, at(i).y, at(k).x, at(k).y, 0.55)) { j = k; break; } const q = at(j); out.push(SeaRoom.open(q.x, q.y, 0.8)); i = j; } if (out.length > 1 && SeaRoom.clear(x0, y0, out[1][0], out[1][1], 0.3)) out.shift(); return out;
}
const angleOff = (a, b) => { const d = (a - b) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };

function newShipMove(o, x, y, a) { const m = { tr: [x, y, 0], u: 0, v: 0, gv: 0, a, w: 0, x, y, ox: 0, oy: 0, fx: 0, fy: 0, cx: 0, cy: 0, st: 0, bt: 0, seen: -1e9 }; shipMoves.set(o, m); return m; }
function trailAt(tr, u, out) { // the point u tiles along the trail
  let i = tr.length - 6; if (i < 0 || u >= tr[tr.length - 1]) { out[0] = tr[tr.length - 3]; out[1] = tr[tr.length - 2]; return; }
  while (i > 0 && tr[i + 2] > u) i -= 3;
  const f = Math.max(0, Math.min(1, (u - tr[i + 2]) / (tr[i + 5] - tr[i + 2]))); out[0] = tr[i] + (tr[i + 3] - tr[i]) * f; out[1] = tr[i + 1] + (tr[i + 4] - tr[i + 1]) * f;
}
const trailP = [0, 0];
// Ports in view (set by TownLife): their charts say how much room there is between piers, mole and shore, and `way` leads round them
let portCharts = [], portVer = 0;
const portRoom = (x, y) => { let d = TownHarbor.FAR; for (const C of portCharts) d = Math.min(d, TownHarbor.room(C, x, y)); return d; };
const portSlack = (x, y) => Math.max(0, portRoom(x, y) - TownHarbor.HULL) / TOWN_ART; // how far a ship may stray from here without touching anything (tiles)
function trailSmooth(tr, u, out, port) { // the same, on a curve that rounds off the zigzag of the tiles (in a port only as wide as there is room)
  let r = 0.55; trailAt(tr, u, trailP); r = Math.min(r, Math.max(0.05, SeaRoom.room(trailP[0], trailP[1])) / 3); /* (never farther from it than there is water: round the tip of a cape the curve once led over land) */ if (port) r = Math.min(r, portSlack(trailP[0], trailP[1]) / 3);
  let x = 0, y = 0; for (let k = -3; k <= 3; k++) { const w = 4 - Math.abs(k); trailAt(tr, u + k * r, trailP); x += trailP[0] * w; y += trailP[1] * w; }
  out[0] = x / 16; out[1] = y / 16;
}
function steer(m, to, dt, max) { // the bow swings toward an angle: it starts and stops turning gently
  m.w += (Math.max(-max, Math.min(max, angleOff(to, m.a) * 2.6)) - m.w) * (1 - Math.exp(-dt * 5)); m.a += m.w * dt;
}

const shipQ = [0, 0], shipR = [0, 0];
// A ship goes only where its bow points. It is told a place (gx, gy) that moves along its course, turns toward it at a limited rate and makes
// way ahead; pointing the wrong way it slows down and comes round first. Close to its place it lies still, so nothing slides sideways.
// Coming too near the shore it turns toward open water, and what would take it on land is left out of its way: it goes along the coast instead
const SHORE = 0.5;
function sail(r, x, y, gx, gy, dt) { // moves r.x, r.y from x, y
  if (!dt) { r.x = x; r.y = y; return; } const here = SeaRoom.room(x, y), need = Math.min(SHORE, Math.max(0.1, SeaRoom.room(gx, gy))); // (a berth may lie nearer to the land)
  let sx = 0, sy = 0; if (r.v > 0.1 && here < 3) { const d = Math.hypot(gx - x, gy - y), l = Math.min(d, 0.5 + r.v * 0.6), ax = x + Math.cos(r.a) * l, ay = y + Math.sin(r.a) * l, w = clamp((need + 0.15 - SeaRoom.room(ax, ay)) / 0.3, 0, 1) * clamp((l - 0.3) / 0.2, 0, 1); if (w > 0) { const [ox, oy] = SeaRoom.open(ax, ay, need + 0.35); sx = (ox - ax) * 1.5 * w; sy = (oy - ay) * 1.5 * w; } }
  const f = 1 - Math.exp(-dt / 0.18); if (r.px === undefined || r.idle) { r.px = gx; r.py = gy; r.gx = r.gy = r.sx = r.sy = 0; r.idle = false; } const e = 1 - Math.exp(-dt / 0.25); r.sx = (r.sx || 0) + (sx - (r.sx || 0)) * e; r.sy = (r.sy || 0) + (sy - (r.sy || 0)) * e;
  if (Math.hypot(gx - r.px, gy - r.py) > Math.max(0.6, 12 * dt)) { r.px = gx; r.py = gy; } // (another place to go to, not one that moves fast: what it does not know of made the bow swing to and fro)
  r.gx += ((gx - r.px) / dt - r.gx) * f; r.gy += ((gy - r.py) / dt - r.gy) * f; r.px = gx; r.py = gy;
  const dx = gx + r.sx - x, dy = gy + r.sy - y, d = Math.hypot(dx, dy), g = Math.hypot(r.gx, r.gy); r.under = r.under ? d > 0.25 || g > 0.2 : d > 0.75 || g > 0.45;
  const ux = r.gx + dx * 1.3, uy = r.gy + dy * 1.3, u = r.under ? Math.hypot(ux, uy) : 0, most = Math.max(SHIP_TURN, Math.min(9, g / 3.2)); let way = 0;
  if (u > 0.05) { const to = Math.atan2(uy, ux), e = angleOff(to, r.a); steer(r, to, dt, most); way = Math.min(u, g * 1.7 + 2.2, sailMost) * Math.max(0.16, Math.cos(e)); } else steer(r, r.a, dt, 1);
  r.v += Math.min(SHIP_GAIN * 1.2 * dt, (way - r.v) * (1 - Math.exp(-dt * 3))); if (r.v < 0.01) r.v = 0;
  let mx = Math.cos(r.a) * r.v * dt, my = Math.sin(r.a) * r.v * dt; const then = SeaRoom.room(x + mx, y + my);
  const keep = then < need && SeaRoom.clear(x, y, gx, gy, 0.1) ? Math.min(need, 0.14) : need; // (its way through a strait is open: the shores on both sides once pushed it back out of the narrowest place, for good)
  if (then < keep) { const [ux, uy] = SeaRoom.away(x, y), into = mx * ux + my * uy, off = clamp(Math.max((keep - then) / 0.3, (0.14 - then) / 0.08), 0, 1); if (into < 0) { mx -= ux * into * off; my -= uy * into * off; r.v *= Math.exp(-dt * 1.5 * off * Math.max(0, -into) / (r.v * dt || 1)); } const s = Math.max(0, Math.min((keep - here) * 0.5, 0.5 * off * dt)); mx += ux * s; my += uy * s; const end = SeaRoom.room(x + mx, y + my); if (end < 0.1 && end < here) { mx = my = 0; r.v *= Math.exp(-dt * 4); } } // (the last word: never farther onto the land)
  r.x = x + mx; r.y = y + my;
}
// The way to a place beside or behind another hull, when a headland lies in between: back along the course that hull took, as far as it takes to see it
function inSight(tr, u, x, y, out, port, m) {
  if (m && m.su > tr[2] && m.su <= u) { let v = m.su; trailSmooth(tr, v, out, port); if (SeaRoom.clear(x, y, out[0], out[1], 0.3)) { trailSmooth(tr, Math.min(u, v + 0.12), out, port); if (SeaRoom.clear(x, y, out[0], out[1], 0.3)) m.su = v = Math.min(u, v + 0.12); else trailSmooth(tr, v, out, port); return true; } } // (the place it makes for moves on bit by bit, it does not hop to and fro)
  for (let k = 0; k < 24; k++) { trailSmooth(tr, u - k * 0.6, out, port); if (SeaRoom.clear(x, y, out[0], out[1], 0.3)) { if (m) m.su = u - k * 0.6; return true; } if (u - k * 0.6 < tr[2]) break; } return false; }
// A sea battle in the picture. The simulation lets two ships fight as soon as they are within two tiles of each other, but the drawn ships lag behind
// it, so the picture keeps its own time: both sail up to the place, the guns speak only when they are there (`met`), they fight for FIGHT_MS at
// least, and only then the loser goes down (its wreck waits). Out of view the simulation's own time counts. Render-only.
const FLEET_MS = 10000, FIGHT_MS = 4500, FIGHT_WAIT = 16000, seaFights = new Map(), fighting = new WeakMap(); // battle -> its picture, ship -> its battle in the picture
function endFight(F) { seaFights.delete(F.bt); for (const s of seaSides(F.bt)) if (fighting.get(s) === F.bt) fighting.delete(s); }
function fightOf(sh, now) {
  const b = sh.battle; let F = seaFights.get(fighting.get(sh));
  if (lodOf(cam.scale) < 3 || !shipOnView(sh, 16)) return F ? F.bt : b; // (dropped by stepFights when nobody looks)
  if (b && (!F || F.bt !== b)) { for (const s of seaSides(b)) { if (b.fleet && s.battle !== b) continue; const o = seaFights.get(fighting.get(s)); if (o) endFight(o); fighting.set(s, b); } F = { bt: b, met: 0, p: 0, over: 0, seen: now, t0: now }; seaFights.set(b, F); }
  if (F) F.seen = now; return F ? F.bt : null;
}
function stepFights(now) {
  for (const F of [...seaFights.values()]) {
    const { a, b, loser, winner } = F.bt; if (now - F.seen > 1500) { endFight(F); continue; }
    if (F.bt.fleet) { stepFleetFight(F, now); continue; }
    if (!F.met && Math.hypot(a.vx - b.vx, a.vy - b.vy) < 2.5) F.met = now;
    F.p = F.met ? Math.min(F.bt.over ? 1 : clamp((state.year - F.bt.start) / F.bt.dur, 0, 1), (now - F.met) / FIGHT_MS) : 0; if (!F.bt.over) continue;
    const w = state.wrecks.find(q => q.ship === loser); if (!w && loser.nation !== winner.nation) { endFight(F); continue; } // (peace: nobody was lost)
    F.over = F.over || now; if (w) w.t0 = now; if (F.p >= 1 || now - F.over > FIGHT_WAIT) endFight(F);
  }
}
function stepFleetFight(F, now) { // the same for whole fleets: ship after ship goes down at its moment (`sunk`), its wreck waits for that
  const bt = F.bt; if (!F.met && (FleetView.ready(bt) > 0.7 || now - F.t0 > 9000)) F.met = now; if (bt.off) { endFight(F); return; }
  F.p = F.met ? Math.max(F.p, Math.min(bt.over ? 1 : clamp((state.year - bt.start) / bt.dur, 0, 1), (now - F.met) / FLEET_MS)) : 0; if (bt.over) F.over = F.over || now; const end = bt.over && (F.p >= 1 || now - F.over > FIGHT_WAIT * 1.5);
  for (const q of bt.sunk) if (!q.take && q.ship.dead && fighting.get(q.ship) === bt) { const w = state.wrecks.find(w => w.ship === q.ship); if (w) w.t0 = now; if (F.p >= q.at || end) fighting.delete(q.ship); } if (end) endFight(F);
}
const fightPicture = (sh) => seaFights.get(fighting.get(sh));
let shipFrame = 0, shipFrameBefore = 0; // the play clock of this frame and of the one before it
function nextOf(r, x, y) { if (!r.at0 || shipFrame - r.at0 > 4000) { r.at0 = shipFrame; r.x0 = x; r.y0 = y; } else if (shipFrame - r.at0 > 1600) { if (r.way && r.way.length && Math.hypot(x - r.x0, y - r.y0) < 0.15) { r.other = !r.other; r.wayAt = 0; } r.at0 = shipFrame; r.x0 = x; r.y0 = y; } // (it does not get on: it looks for another way)
  const w = r.way, free = (q) => SeaRoom.clear(x, y, q[0], q[1], 0.3) && !portCharts.some(C => !TownHarbor.clearWay(C, x, y, q[0], q[1])); while (w && w.length) { const d = Math.hypot(w[0][0] - x, w[0][1] - y); if (d < 0.35 || (d < 2.5 && (w[1] ? free(w[1]) : d < 0.9))) w.shift(); else break; } } // (not before it can see the next one; it looks well ahead, as it creeps toward a place close by)
// A hull of a fleet sails to its place (FleetView): a way of its own when it is far off or a pier lies between, and at the place it turns the way it should
function takePlace(r, x, y, S, now, dt, fresh, port) {
  if (fresh) { r.x = S.x; r.y = S.y; r.a = S.a; r.v = r.w = 0; r.idle = true; r.way = null; return; }
  const far = Math.hypot(S.x - x, S.y - y), shut = port && far > 0.8 && portCharts.find(C => !TownHarbor.clearWay(C, x, y, S.x, S.y)); let gx = S.x, gy = S.y; sailMost = shipPace() * 1.12;
  if (shut || far > 5 || !SeaRoom.clear(x, y, S.x, S.y, 0.3)) {
    if ((!r.way || now - r.wayAt > 2500) && now - courseAt > 40) { courseAt = now; r.wayAt = now; r.way = (shut && far < 14 && !r.other && TownHarbor.way(shut, x, y, S.x, S.y)) || courseTo(x, y, S.x, S.y) || []; }
    nextOf(r, x, y); if (r.way && r.way.length) { [gx, gy] = r.way[0]; r.under = true; } // (it has to get there, be it ever so near: it once lay still just before it for good)
  } else r.way = null;
  sail(r, x, y, gx, gy, dt);
  if (far < 1.7 && r.v < 0.4) { steer(r, S.a, dt, 0.8); const dx = S.x - r.x, dy = S.y - r.y, d = Math.hypot(dx, dy), q = Math.min(1, 0.3 * dt / (d || 1)) * Math.min(1, d * 2); r.x += dx * q; r.y += dy * q; }
}
// River barges (render-only) keep to the drawn river, not to the middles of its tiles: their trail is the very curve of `riverCourses`, the hull lies along it, two that meet
// keep to their right as far as there is room, and at the end of its way a barge turns round before it goes back
let riverLinks = null, riverLinksOf = null; const BARGE_PACE = 1.5;
function riverTrail(a, b, add) { // from river tile a to its neighbour b
  if (riverLinksOf !== world) { riverLinksOf = world; riverLinks = new Map(); for (const c of riverCourses()) for (let k = 0; k < c.tiles.length - 1; k++) { riverLinks.set(c.tiles[k] * 65536 + c.tiles[k + 1], [c, k, 1]); riverLinks.set(c.tiles[k + 1] * 65536 + c.tiles[k], [c, k + 1, -1]); } }
  const l = riverLinks.get(a * 65536 + b); if (!l) return; for (let j = 0; j <= 4; j++) { const q = routePoint(l[0].pts, l[1] + l[2] * j / 4), k = Math.min(l[0].wd.length - 1, l[1]); add(q[0] - 0.5, q[1] - 0.6, l[0].wd[k]); }
}
function bargeSail(sh, m, now, dt, near) {
  const tr = m.tr, L = tr[tr.length - 1], close = near && lodOf(cam.scale) >= 3, fresh = close && now - m.seen > 1000 && !(m.seen === shipFrameBefore && now - m.seen < 5000); if (close) m.seen = now; if (fresh || !close) m.u = Math.max(m.u, L - 6);
  const ahead = () => { trailAt(tr, m.u - 0.15, shipR); trailAt(tr, m.u + 0.45, shipQ); return Math.hypot(shipQ[0] - shipR[0], shipQ[1] - shipR[1]) > 0.12 ? Math.atan2(shipQ[1] - shipR[1], shipQ[0] - shipR[0]) : m.a; };
  if (L - m.u > 5) { trailAt(tr, m.u, shipQ); for (let i = tr.length - 3; i > 0 && tr[i + 2] > m.u + 3; i -= 3) if (Math.hypot(tr[i] - shipQ[0], tr[i + 1] - shipQ[1]) < 0.15) { m.u = tr[i + 2]; break; } } // (it is far behind and will be here again: it leaves the loop out)
  let to = ahead(); if (fresh || !close) { m.a = to; m.w = 0; } else steer(m, to, dt, 1.5);
  const want = Math.min(BARGE_PACE * shipPace() / 2.8 * (1 + 0.5 * clamp((L - m.u - 4) / 10, 0, 1)), (L - m.u) * 0.9) * (close ? clamp((Math.cos(angleOff(to, m.a)) - 0.55) / 0.35, 0, 1) : 1); m.gv += clamp(want - m.gv, -2.5 * dt, SHIP_GAIN * dt); m.v = m.gv; m.u = Math.min(L, m.u + m.gv * dt); trailAt(tr, m.u, shipQ);
  let side = 0; if (close) for (const o of state.ships) if (o !== sh && o.river && o.vx !== undefined && Math.hypot(o.vx - sh.vx, o.vy - sh.vy) < 1.4) { side = Math.max(0.04, Math.min(0.24, (m.wide || 0.4) / 2 - 0.13)); break; }
  m.lat = (m.lat || 0) + (side - (m.lat || 0)) * (1 - Math.exp(-dt * 2)); m.x = sh.vx = shipQ[0] - Math.sin(m.a) * m.lat; m.y = sh.vy = shipQ[1] + Math.cos(m.a) * m.lat; m.idle = true; m.hide = 0;
  sh.hx = Math.cos(m.a); sh.hy = Math.sin(m.a); const cur = sh.vdir; if (cur === undefined || Math.abs(angleOff(m.a, cur * Math.PI / 4)) > Math.PI / 8 + 0.12) sh.vdir = dir8(sh.hx, sh.hy);
}
function updateShipVisual(sh, now) {
  if (now !== shipFrame) { shipFrameBefore = shipFrame; shipFrame = now; }
  const dt = Math.min(0.35, Math.max(0, (now - (sh.vt || now)) / 1000)); sh.vt = now;
  const trade = sh.kind === 'trade', id = sh.id || 0, bt = fightOf(sh, now);
  if (!sh.mates) {
    sh.vx = sh.x; sh.vy = sh.y; sh.mates = [];
    const types = trade ? TRADE_TYPES : WAR_TYPES, n = sh.river ? 1 : (trade ? 1 : 2) + (id % 3);
    for (let k = 1; k < n && k <= FLEET_SLOTS.length; k++) { const slot = FLEET_SLOTS[k - 1]; const [px, py] = SeaRoom.reach(sh.x, sh.y, sh.x + slot[0], sh.y + slot[1], 0.5); sh.mates.push({ slot, type: types[hash(id * 7 + k) % 3], px, py }); }
  }
  const m = shipMoves.get(sh) || newShipMove(sh, sh.x, sh.y, sh.hx === undefined ? (id % 2 ? Math.PI : 0) : Math.atan2(sh.hy, sh.hx)), tr = m.tr;
  // the trail: every tile the ship has been on (several years between two pictures: also the tiles of its route in between)
  const near = shipOnView(sh, 16), port = near && lodOf(cam.scale) >= 3 && portCharts.length > 0 && !sh.river, fresh = near && lodOf(cam.scale) >= 3 && now - m.seen > 1000 && !(m.seen === shipFrameBefore && now - m.seen < 5000); // (one slow frame is no reason to put a ship somewhere else)
  let lx = tr[tr.length - 3], ly = tr[tr.length - 2];
  const add = (x, y) => { const d = Math.hypot(x - lx, y - ly); if (d > 0.01) { tr.push(x, y, tr[tr.length - 1] + d); lx = x; ly = y; } };
  const go = (x, y, stay) => { // in a port it goes round the piers and the mole; places close to them are passed over unless it stays there
    if (!port) { add(x, y); return; } if (!stay && portRoom(x, y) < 40 && Math.hypot(x - lx, y - ly) < 4) { m.wait = now; return; } m.wait = 0;
    for (const C of portCharts) if (!TownHarbor.clearWay(C, lx, ly, x, y)) { const w = TownHarbor.way(C, lx, ly, x, y); if (w) { for (const q of w) add(q[0], q[1]); if (portRoom(x, y) < TownHarbor.HULL) return; } break; }
    add(x, y);
  };
  const step = (x, y) => { if (!sh.river && (!port || portRoom(x, y) >= TownHarbor.FAR)) [x, y] = SeaRoom.open(x, y, 0.8); go(x, y); }; // (the course keeps off the shore where there is room)
  const rest = (x, y) => { for (const C of portCharts) if (TownHarbor.room(C, x, y) < 44) [x, y] = TownHarbor.open(C, x, y, 44); go(x, y, true); }; // it stays there: where there is room to swing
  if (port && (fresh || m.pv !== portVer)) { // the port has come into view, or it has grown: the trail is laid round it
    const old = tr.splice(0), U = m.u; let to = -1, P = [old[0], old[1]]; for (const C of portCharts) if (TownHarbor.room(C, P[0], P[1]) < TownHarbor.HULL) P = TownHarbor.open(C, P[0], P[1]); tr.push(P[0], P[1], old[2]); lx = P[0]; ly = P[1]; m.u = old[2];
    for (let i = 3; i < old.length; i += 3) { const a = tr[tr.length - 1]; if (i === old.length - 3 && !shipBerths.get(sh)) rest(old[i], old[i + 1]); else go(old[i], old[i + 1], !fresh || i === old.length - 3); const b = tr[tr.length - 1]; if (U > old[i - 1]) m.u = a + (b - a) * Math.min(1, (U - old[i - 1]) / (old[i + 2] - old[i - 1] || 1)); if (m.land && m.land.u > old[i - 1] && m.land.u <= old[i + 2]) to = b; }
    if (m.land && to >= 0) m.land.u = to;
    m.pv = portVer; m.at = null;
  }
  if (sh.river) {
    const N = world.size, i1 = sh.y * N + sh.x; if (m.li === undefined) { const at = []; for (const b of [world.riverDown[i1], i1 - 1, i1 + 1, i1 - N, i1 + N]) if (b >= 0 && riverLink(world, i1, b)) { riverTrail(i1, b, (x, y, w) => at.push(x, y, w)); if (at.length) break; } if (at.length) { if (!(m.hold > now)) { tr.length = 0; tr.push(at[0], at[1], 0); m.u = 0; } else add(at[0], at[1]); lx = at[0]; ly = at[1]; m.wide = at[2]; } m.li = i1; }
    if (m.li !== i1) { const P = riverPath(world, { x: m.li % N, y: (m.li / N) | 0 }, { x: sh.x, y: sh.y }) || []; for (let k = 1; k < P.length; k++) riverTrail(P[k - 1], P[k], (x, y, w) => { add(x, y); m.wide = w; }); m.li = i1; if (tr.length > 900) tr.splice(0, 300); }
    if (m.hold > now) { m.seen = now; return; } bargeSail(sh, m, now, dt, near); return;
  }
  const hx = m.lx ?? lx, hy = m.ly ?? ly; if ((sh.x !== hx || sh.y !== hy) && !(m.land && m.land.re)) {
    if (Math.hypot(sh.x - hx, sh.y - hy) > 1.5 && sh.path) { let i = -1, j = -1; for (let q = Math.max(0, sh.i - 12); q <= Math.min(sh.path.length - 1, sh.i + 1); q++) { const c = sh.path[q]; if (c === hy * world.size + hx) i = q; if (c === sh.y * world.size + sh.x) j = q; } if (i >= 0) for (let q = i + 1; q < j; q++) step(sh.path[q] % world.size, (sh.path[q] / world.size) | 0); }
    step(sh.x, sh.y); m.lx = sh.x; m.ly = sh.y;
    if (tr.length > 900) tr.splice(0, 300);
  }
  if (m.land && m.land.u === undefined) m.land.u = tr[tr.length - 1]; // settlers are landed here (Settlers.watch): first it sails all the way to the coast, then it turns home
  if (near && lodOf(cam.scale) >= 3 && !fresh && !bt && !sh.river && now > (m.again || 0) && now - courseAt > 300) { // far behind, or cut off from its course: the straight way from where it is drawn
    const Z = m.land, zx = Z ? Z.x : sh.x, zy = Z ? Z.y : sh.y, lag = (Z ? Z.u : tr[tr.length - 1]) - m.u, off = m.astray && now - m.astray > 3000; if (lag > 13 || off) {
      m.again = now + 2500; courseAt = now; const P = courseTo(m.x, m.y, zx, zy); let l = 0; if (P) P.forEach((q, k) => { const o = k ? P[k - 1] : [m.x, m.y]; l += Math.hypot(q[0] - o[0], q[1] - o[1]); });
      if (P && P.length && (off || l < lag * 0.8)) { tr.length = 0; tr.push(m.x, m.y, 0); lx = m.x; ly = m.y; m.u = 0; m.wait = 0; m.astray = 0; m.at = null; P.forEach((q, k) => go(q[0], q[1], k === P.length - 1 && !shipBerths.get(sh))); if (Z) { Z.u = tr[tr.length - 1]; Z.re = true; } }
    }
  }
  if (m.hold > now) { m.seen = now; m.hide = 0.94; for (const e of sh.mates) { const b = mateBerths.get(e) || sh.home; e.px = b.x; e.py = b.y; } return; } // it is still on the slipway or sliding down (TownLife); its escorts wait before the port
  const place = near && lodOf(cam.scale) >= 3 ? FleetView.spot(sh, now) : null; // its place in a fleet; the flag ship under way has none, it leads along its own course
  if (place) {
    m.placed = true; m.u = tr[tr.length - 1]; m.gv = 0; m.bt = bt ? 1 : 0; m.at = null; m.tied = false; m.hide = fresh ? 0 : (m.hide || 0) * Math.exp(-dt * 1.5); m.seen = now; takePlace(m, m.x, m.y, place, now, dt, fresh, port); sh.vx = m.x; sh.vy = m.y; sh.hx = Math.cos(m.a); sh.hy = Math.sin(m.a);
    if (sh.vdir === undefined || Math.abs(angleOff(m.a, sh.vdir * Math.PI / 4)) > Math.PI / 8 + 0.12) sh.vdir = dir8(sh.hx, sh.hy); inPlace(sh, m, now, dt, fresh, port); return;
  }
  if (m.placed) { m.placed = false; m.idle = true; if (near && !fresh) { const P = courseTo(m.x, m.y, sh.x, sh.y); tr.length = 0; tr.push(m.x, m.y, 0); lx = m.x; ly = m.y; m.u = 0; m.gv = m.v; m.wait = 0; m.astray = 0; if (P && P.length) P.forEach((q, k) => go(q[0], q[1], k === P.length - 1 && !shipBerths.get(sh))); } } // it goes its own way again, from where it is drawn
  const berth = port && !bt && !m.land && !sh.fleet ? shipBerths.get(sh) : null; // lying at home: on to its berth, as part of the same course
  if (!berth) m.at = null; else if (m.at !== berth) { m.at = berth; m.wait = 0; go(berth.x, berth.y, true); add(berth.x, berth.y); m.turn = undefined; }
  if (m.wait && now - m.wait > 1200) rest(sh.x, sh.y);
  // way along it: a point runs along the trail like a mass on a spring, the ship steers after it
  let L = tr[tr.length - 1]; if (bt && sh.vx !== undefined) { if (m.fb !== bt) { m.fb = bt; m.fl = L; } L = Math.min(L, m.fl); } // (whatever the ship does after the battle: in the picture it stays till that is over)
  if (m.land) L = Math.min(L, m.land.u);
  const close = near && lodOf(cam.scale) >= 3, pace = close ? shipPace() * (1 + 0.15 * clamp((L - m.u - 5) / 10, 0, 1)) : 99; let most = pace; sailMost = pace * 1.12;
  if (close && !bt && !fresh) { trailAt(tr, m.u, shipQ); const d = Math.hypot(shipQ[0] - m.x, shipQ[1] - m.y); most *= clamp((6 - d) / 3, 0, 1); m.astray = d > 4.5 ? m.astray || now : 0; } else m.astray = 0; // (its place on the course waits for it)
  for (let left = dt; left > 0; left -= 0.05) { const h = Math.min(0.05, left); m.gv = Math.min(most, m.gv + Math.min(close ? SHIP_GAIN : 1e9, SHIP_WAY * SHIP_WAY * (L - m.u) - 2 * SHIP_WAY * m.gv) * h); m.u += m.gv * h; }
  if (m.u > L) { m.u = L; m.gv = 0; } if (!close) { if (m.u < L - 14) m.u = L - 14; }
  else {
    if (L - m.u > 5 && now > (m.cut || 0)) { m.cut = now + 400; trailAt(tr, m.u, shipQ); for (let i = tr.length - 3; i > 0 && tr[i + 2] > m.u + 3; i -= 3) if (tr[i + 2] <= L && Math.hypot(tr[i] - shipQ[0], tr[i + 1] - shipQ[1]) < 0.7) { m.u = tr[i + 2]; break; } }
  }
  if (m.land && m.u > m.land.u - 0.8 && (!close || Math.hypot(m.land.x - m.x, m.land.y - m.y) < 2.5)) { if (m.land.re) { m.astray = now - 4000; m.again = 0; } m.land = null; }
  if (port && L - m.u < 8 && m.gv > 1.7) { trailAt(tr, m.u, shipQ); m.gv += (1.7 - m.gv) * clamp((90 - portRoom(shipQ[0], shipQ[1])) / 40, 0, 1); } // slowly among the piers
  m.bt += ((bt && (!near || lodOf(cam.scale) < 3 || Math.hypot(bt.cx - m.x, bt.cy - m.y) < 4.5) ? 1 : 0) - m.bt) * (1 - Math.exp(-dt * 1.6));
  if (!near || lodOf(cam.scale) < 3) { // out of sight or a dot on the far map: only the place
    trailAt(tr, m.u, shipQ); sh.vx = shipQ[0]; sh.vy = shipQ[1]; const S = bt && bt.fleet && FleetView.spot(sh, now); if (S) { sh.vx += (S.x - sh.vx) * m.bt; sh.vy += (S.y - sh.vy) * m.bt; for (const e of sh.mates) { const z = FleetView.spot(e, now); if (z) { e.px = z.x; e.py = z.y; } } } else if (bt) { sh.vx += (bt.cx + (sh === bt.a ? -0.8 : 0.8) - sh.vx) * m.bt; sh.vy += (bt.cy - sh.vy) * m.bt; }
    trailAt(tr, m.u - 1.5, shipR); if (Math.hypot(shipQ[0] - shipR[0], shipQ[1] - shipR[1]) > 0.2) { m.a = Math.atan2(shipQ[1] - shipR[1], shipQ[0] - shipR[0]); m.w = 0; }
    m.v = m.gv; m.idle = true; m.x = sh.vx; m.y = sh.vy; sh.hx = Math.cos(m.a); sh.hy = Math.sin(m.a); return;
  }
  m.seen = now;
  const side = bt ? (sh === bt.a ? -1 : 1) : 0;
  if (bt && !m.along) m.along = Math.sin(m.a) >= 0 ? 1 : -1; else if (!bt) m.along = 0; // sails up or down the line, whichever is nearer to its course
  const tac = bt ? (sh === bt.a ? bt.ta : bt.tb) || 'line' : '', theirs = bt ? (sh === bt.a ? bt.tb : bt.ta) || 'line' : '', prog = bt ? (fightPicture(sh) || { p: 0 }).p : 0;
  let head = m.along * Math.PI / 2;
  if (bt) {
    const close = tac === 'board' || theirs === 'board' ? 0.85 - 0.45 * clamp(prog * 3, 0, 1) : tac === 'ram' ? 0.95 - 0.35 * Math.max(0, Math.sin(now / 2600 + id)) : 0.85; // alongside with grapples; a ram draws back and charges
    m.sx = bt.cx + side * (close + (tac === 'board' || theirs === 'board' ? 0 : 0.12 * Math.sin(now / 2900 + id))); m.sy = bt.cy + (tac === 'board' || theirs === 'board' ? 0.1 : 0.45) * Math.sin(now / 4300 + id) * m.along;
    if (tac === 'cross' && theirs !== 'board' && theirs !== 'cross') { m.sx = bt.cx + side * 0.25; m.sy = bt.cy - 1.35 * (id & 1 ? 1 : -1); head = Math.cos(m.a) >= 0 ? 0 : Math.PI; } // across the enemy's bow
    if (tac === 'ram') head = side < 0 ? 0 : Math.PI; // bow on
    [m.sx, m.sy] = SeaRoom.reach(...SeaRoom.open(bt.cx, bt.cy, 0.5), m.sx, m.sy, 0.5); if (port) for (const C of portCharts) if (TownHarbor.room(C, m.sx, m.sy) < 44) [m.sx, m.sy] = TownHarbor.open(C, m.sx, m.sy, 44);
  }
  const charted = (x, y) => port && portRoom(x, y) < TownHarbor.FAR;
  const drift = (o, x, y) => { if (!port) return 1; const d = Math.hypot(o.ox, o.oy), s = portSlack(x, y); return d > s ? s / d : 1; }; // pushed aside by others no farther than there is room
  const slip = (r, gx, gy, most) => { const dx = gx - r.x, dy = gy - r.y, d = Math.hypot(dx, dy), q = Math.min(1, most * dt / (d || 1)) * Math.min(1, d * 2); r.x += dx * q; r.y += dy * q; }; // a slow drift, whatever way the bow points
  if (fresh && m.at) m.u = L; trailSmooth(tr, m.u, shipQ, port); const od = m.at ? 0 : drift(m, shipQ[0], shipQ[1]); let [x, y] = SeaRoom.reach(shipQ[0], shipQ[1], shipQ[0] + m.ox * od, shipQ[1] + m.oy * od, 0.7); // (pushed aside by others, but not past the shore)
  if (!fresh && !m.at && !SeaRoom.clear(m.x, m.y, x, y, 0.25)) { if (inSight(tr, m.u, m.x, m.y, shipQ, port, m)) { x = shipQ[0]; y = shipQ[1]; } else m.astray = Math.min(m.astray || now, now - 2500); } else m.su = -1; // (a headland between it and its place on the course: it goes round by the course)
  if (fresh) { trailSmooth(tr, m.u - 0.8, shipR, port); if (Math.hypot(shipQ[0] - shipR[0], shipQ[1] - shipR[1]) > 0.2) m.a = Math.atan2(shipQ[1] - shipR[1], shipQ[0] - shipR[0]); m.w = 0; m.v = m.gv; m.x = x; m.y = y; m.idle = true; if (m.at) { m.x = m.at.x; m.y = m.at.y; m.a = m.at.a; m.v = 0; } }
  const ties = m.at && L - m.u < 0.35 && Math.hypot(m.at.x - m.x, m.at.y - m.y) < 0.8; m.tied = false;
  if (ties) { // alongside: it comes to rest and is warped in
    if (m.turn === undefined) m.turn = Math.abs(angleOff(m.at.a, m.a)) < Math.PI / 2 ? m.at.a : m.at.a + Math.PI;
    steer(m, m.turn, dt, 0.8); m.v *= Math.exp(-dt * 3); slip(m, m.at.x, m.at.y, 0.4); m.idle = true; m.tied = Math.hypot(m.at.x - m.x, m.at.y - m.y) < 0.12 && Math.abs(angleOff(m.turn, m.a)) < 0.25;
  } else if (bt && Math.hypot(m.sx - m.x, m.sy - m.y) < 1.1) { // in the line of battle: broadside to the enemy, drifting along
    steer(m, head + 0.2 * Math.sin(now / 3100 + id * 2), dt, 0.9); m.v *= Math.exp(-dt * 1.5); m.x += Math.cos(m.a) * m.v * dt; m.y += Math.sin(m.a) * m.v * dt; slip(m, m.sx, m.sy, 0.3); m.idle = true;
  } else if (bt && Math.hypot(m.sx - m.x, m.sy - m.y) < 4) sail(m, m.x, m.y, m.sx, m.sy, dt); else sail(m, m.x, m.y, x, y, dt);
  const ashore = (r, u) => { const dry = !(r.way && r.way.length) && charted(r.x, r.y) && portRoom(r.x, r.y) <= 11; /* (not one that is on a way of its own: this pulled it back to the course of its leader as fast as it sailed on, for good) */ r.off = (r.off || 0) + ((dry ? 1 : 0) - (r.off || 0)) * (1 - Math.exp(-dt / 0.35)); if (r.off > 0.02) { trailAt(tr, u, shipR); slip(r, shipR[0], shipR[1], (0.6 + r.v * 0.2) * r.off); } }; // too near the works of a port: eased off, softly on and off (`sail` keeps it off the shore)
  if (!ties) ashore(m, m.u);
  x = sh.vx = m.x; y = sh.vy = m.y; sh.hx = Math.cos(m.a); sh.hy = Math.sin(m.a);
  const ang = m.a, cur = sh.vdir; if (cur === undefined || Math.abs(angleOff(ang, cur * Math.PI / 4)) > Math.PI / 8 + 0.12) sh.vdir = dir8(sh.hx, sh.hy); // a little past the half-way angle, so it does not flip back and forth
  // escorts: st = 1 in line astern, 0 at their places round the leader
  const st = bt ? 0 : Math.min(1, m.gv / 1.6); m.st = fresh ? st : m.st + (st - m.st) * (1 - Math.exp(-dt * (st > m.st ? 1.3 : 0.5)));
  m.hide = fresh ? 0 : (m.hide || 0) * Math.exp(-dt * 1.5); // (only the escorts of a ship that is just being launched are not there yet)
  const tight = port && !bt ? clamp((150 - portRoom(x, y)) / 80, 0, 1) : 0, f = Math.max(tight, m.st * m.st * (3 - 2 * m.st)), form = fleetForm(state, sh);
  if (sh.mates.length && FleetView.spot(sh.mates[0], now)) { inPlace(sh, m, now, dt, fresh, port); return; } // (the escorts of a flag ship)
  sh.mates.forEach((e, k) => {
    const r = shipMoves.get(e) || newShipMove(e, e.px, e.py, m.a), ph = id * 1.7 + k * 2.3, B = bt && tac === 'fire' && k === 0 && prog > 0.12 ? FIRE_SHIP : (bt && TACTIC_SLOTS[tac] || BATTLE_SLOTS)[k], q = m.bt;
    let bx = x, by = y, tx = x + e.slot[0] + ((side || (m.sx > x ? -1 : 1)) * B[0] - e.slot[0]) * q, ty = y + e.slot[1] + (B[1] - e.slot[1]) * q;
    if (f > 0.001) {
      const pair = 1 + (k >> 1), d = (form === 'wedge' ? 0.2 + pair * 1.35 : form === 'abreast' ? 0.3 + pair * 0.35 : 2.3 + k * 2.15) + 0.25 * Math.sin(now / 7000 + ph), u = m.u - d; trailSmooth(tr, u, shipQ, port); trailSmooth(tr, u - 0.6, shipR, port);
      const dx = shipQ[0] - shipR[0], dy = shipQ[1] - shipR[1], l = Math.hypot(dx, dy) || 1, lat = (k & 1 ? 1 : -1) * Math.min(port ? portSlack(shipQ[0], shipQ[1]) : 9, (form === 'wedge' ? pair * 1.15 : form === 'abreast' ? pair * 1.6 : 0.5) * Math.min(1, l * 2)); tx += (shipQ[0] - dy / l * lat - tx) * f; ty += (shipQ[1] + dx / l * lat - ty) * f; if (f > 0.5) { bx = shipQ[0]; by = shipQ[1]; }
    }
    const moor = m.at && mateBerths.get(e); if (moor) { tx = moor.x; ty = moor.y; } // it does not follow in between the piers, it rides at anchor before the port
    else { const rd = drift(r, tx, ty); [tx, ty] = SeaRoom.reach(bx, by, tx + r.ox * rd, ty + r.oy * rd, 0.6); if (port && portRoom(tx, ty) < TownHarbor.HULL) { if (r.good) [tx, ty] = r.good; } else r.good = [tx, ty]; }
    if (fresh || m.hide > 0.9) { e.px = r.x = tx; e.py = r.y = ty; r.a = moor ? moor.a : m.a; r.w = 0; r.v = moor ? 0 : m.v; r.idle = true; r.way = null; }
    else {
      // left behind, or with a pier between it and its place: it finds its own way there, and never fades or leaps
      const far = Math.hypot(tx - e.px, ty - e.py), shut = port && far > 0.8 && portCharts.find(C => !TownHarbor.clearWay(C, e.px, e.py, tx, ty)); let gx = tx, gy = ty;
      if (shut || far > 5 || (!moor && !SeaRoom.clear(e.px, e.py, tx, ty, 0.25))) {
        if ((!r.way || now - r.wayAt > 2500) && now - courseAt > 40) { courseAt = now; r.wayAt = now; r.way = (shut && far < 14 && !r.other && TownHarbor.way(shut, e.px, e.py, tx, ty)) || courseTo(e.px, e.py, tx, ty) || []; }
        nextOf(r, e.px, e.py); if (r.way && r.way.length) { [gx, gy] = r.way[0]; r.under = true; } // (it has to get there, be it ever so near: it once lay still just before it for good)
      } else r.way = null;
      sail(r, e.px, e.py, gx, gy, dt); if (bt && r.v < 0.5) steer(r, m.a, dt, 0.5);
      if (!moor) ashore(r, m.u - 1.5);
      e.px = r.x; e.py = r.y;
    }
    e.hx = Math.cos(r.a); e.hy = Math.sin(r.a);
  });
}

function inPlace(sh, m, now, dt, fresh, port) { // the escorts of a ship of a fleet, each to its own place
  for (const e of sh.mates) { const S = FleetView.spot(e, now), r = shipMoves.get(e) || newShipMove(e, e.px, e.py, m.a); if (S) { takePlace(r, e.px, e.py, S, now, dt, fresh || m.hide > 0.9, port); e.px = r.x; e.py = r.y; e.hx = Math.cos(r.a); e.hy = Math.sin(r.a); } }
}

// Cannon fire, hits and fire on a ship that is fighting. dir = side the enemy is on, dmg = damage so far (0-1).
function fightFx(cx, y, w, dmg, now, seed, dir, s) {
  const ph = (now / (300 + (seed * 53) % 220) + (seed % 7) / 7) % 1;
  if (ph < 0.16) { ctx.fillStyle = '#fff2b0'; disc(cx + dir * w * 0.55, y + w * 0.1, s * 0.13); ctx.fillStyle = 'rgba(90,90,90,0.55)'; disc(cx + dir * w * 0.78, y - w * 0.05, s * 0.2); }
  const span = 0.12 + dmg * 0.25, hit = (now / 520 + (seed % 11) / 11) % 1;
  if (dmg > 0.15 && hit < span) drawBoom(cx + ((seed % 7) - 3) * w * 0.08, y + w * 0.1, hit / span, s * 0.35, s); // hits on the hull
  if (dmg > 0.45) { // fire and smoke on deck grow with the damage
    for (let k = 0; k < 2; k++) {
      const fl = 0.6 + 0.4 * Math.sin(now / 90 + seed + k * 2), fx = cx - w * 0.2 + k * w * 0.35, fh = w * 0.3 * dmg * fl;
      ctx.fillStyle = '#e8541c'; tri(fx, y - fh, w * 0.1, fh); ctx.fillStyle = '#ffd24a'; tri(fx, y - fh * 0.6, w * 0.05, fh * 0.6);
    }
    const u = (now / 1300 + (seed % 13) / 13) % 1;
    ctx.fillStyle = `rgba(55,55,55,${0.5 * (1 - u) * dmg})`; disc(cx, y - w * 0.4 - u * s * 0.9, s * (0.15 + u * 0.2));
  }
  const sp = (now / 700 + (seed % 5) / 5) % 1;
  if (sp < 0.3) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(cx + dir * w * 0.1 + ((seed % 9) - 4) * w * 0.12, y + w * 0.25 - sp * s * 0.5, Math.max(2, s * 0.06), s * 0.2 * (1 - sp * 2)); }
}

// Ships that crowd together make room for each other: every hull in view is a particle of a thick, slow fluid (pressure where it is
// crowded, viscosity that makes neighbours move alike). The flow only builds up a small, slowly changing shift (ox, oy) that
// updateShipVisual adds to a ship's own course, so nothing is ever bounced away. Render-only: the simulation never sees it.
const CROWD = { hSame: 2.1, hOther: 3.4, rho0: 0.05, K: 110, nu: 6, drag: 2.5, vmax: 0.9, back: 0.25, most: 3 };
let crowdT = 0;
function crowdShips(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - crowdT) / 1000)), L = [], cells = new Map(), C = CROWD; crowdT = now;
  const add = (o, x, y, fixed, f) => { const m = shipMoves.get(o); if (!m) return; const p = { m, x, y, fixed, f, n: L.length, rho: 0, ax: 0, ay: 0, c: Math.floor(x / C.hOther) + Math.floor(y / C.hOther) * 512 }; const l = cells.get(p.c); if (l) l.push(p); else cells.set(p.c, [p]); L.push(p); };
  for (const sh of state.ships) if (!sh.river && !unborn.has(sh) && shipOnView(sh, 6)) { const f = fighting.has(sh); add(sh, sh.vx, sh.vy, f, sh); for (const e of sh.mates) add(e, e.px, e.py, f, sh); }
  const pairs = []; for (const a of L) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const b of cells.get(a.c + i + j * 512) || []) { if (b === a || (a.f !== b.f && a.f.fleet && a.f.fleet === b.f.fleet) || (b.c === a.c ? b.n < a.n : b.c < a.c)) continue; const h = a.f === b.f ? C.hSame : C.hOther, dx = b.x - a.x, dy = b.y - a.y, r = Math.hypot(dx, dy); if (r >= h) continue; const q = 1 - r / h; a.rho += q * q; b.rho += q * q; pairs.push([a, b, r > 0.01 ? dx / r : Math.cos(pairs.length), r > 0.01 ? dy / r : Math.sin(pairs.length), q, h]); }
  for (const [a, b, ux, uy, q, h] of pairs) {
    const f = C.K * (a.fixed !== b.fixed ? 2.5 : 1) * (Math.max(0, a.rho - C.rho0) + Math.max(0, b.rho - C.rho0)) * q / h, n = C.nu * q, vx = (b.m.fx - a.m.fx) * n, vy = (b.m.fy - a.m.fy) * n;
    a.ax += vx - ux * f; a.ay += vy - uy * f; b.ax += ux * f - vx; b.ay += uy * f - vy;
  }
  const damp = Math.exp(-C.drag * dt), back = Math.exp(-C.back * dt);
  for (const { m, ax, ay, fixed } of L) {
    let vx = fixed ? 0 : (m.fx + ax * dt) * damp, vy = fixed ? 0 : (m.fy + ay * dt) * damp; const v = Math.hypot(vx, vy); if (v > C.vmax) { vx *= C.vmax / v; vy *= C.vmax / v; }
    m.fx = vx; m.fy = vy; m.ox = (m.ox + vx * dt) * back; m.oy = (m.oy + vy * dt) * back; const o = Math.hypot(m.ox, m.oy); if (o > C.most) { m.ox *= C.most / o; m.oy *= C.most / o; }
  }
}

// Render-only: a new ship fades in at its dock. A ship that leaves service without sinking (retired, laid up, scuttled, gone with its nation) becomes a
// ghost, and so does each of its escorts: all of them sail to a port and are taken apart there (`haul` in townlife.js, `ashore` on the far map), none
// fades away and none is hauled up a shore that belongs to nobody. With no port on its water a hull goes down (`sinkGhost`). Ships sunk in battle are left to drawWrecks. Nothing here is stored in `state` (WeakMap and a module list), so saves are not touched.
const SHIP_FADE = 1500, shipFirst = new WeakMap(), shipGhosts = [];
let shipPrev = null, shipPrevState = null, shipPrevYear = -1;
let shipPrevList = null, shipPrevCount = 0;
// Ships nobody has seen yet: launched in the simulation while their port, or a free slipway, is still missing in the picture (at a high speed the picture is some hundred years
// behind). They once faded in before a bare shore. They are not drawn, have no place (`vx`) and no escorts until `ready` lets them down the slipway (townlife.js
// `launch`); who fights or sails out of the picture meanwhile is a ship like any other from then on.
const unborn = new Set();
function midwife(now) {
  const s = cam.scale, W = canvas.width / 2 / s + 4, H = canvas.height / 2 / s + 4;
  for (const sh of unborn) {
    const away = Math.abs(sh.x - cam.x) > W || Math.abs(sh.y - cam.y) > H; if (!away && !sh.battle) { if (!TownHarbor.ready(sh.slip) || (lodOf(s) < 3 && Math.hypot(sh.x - sh.home.x, sh.y - sh.home.y) > 3)) continue; }
    unborn.delete(sh); shipFirst.set(sh, away ? -Infinity : now);
  }
}
function trackShips(now) {
  if (unborn.size && shipPrevState === state) midwife(now);
  if (shipPrevState !== state) { // a new or loaded world: the ships that are there now were always there
    shipPrevState = state; shipPrevYear = state.year; shipGhosts.length = 0; unborn.clear(); shipPrev = new Set(state.ships);
    for (const sh of state.ships) shipFirst.set(sh, -Infinity);
    return;
  }
  if (state.year === shipPrevYear && shipPrevList === state.ships && shipPrevCount === state.ships.length) return; // ships only come and go in a tick
  shipPrevYear = state.year; shipPrevList = state.ships; shipPrevCount = state.ships.length;
  const broken = new Map((state.yards || []).filter(y => y.breaking).map(y => [y.id, y])), cur = new Set(state.ships), sunk = new Set(state.wrecks.map(w => w.ship));
  for (const sh of shipPrev) if (!cur.has(sh) && !sunk.has(sh) && sh.vx !== undefined) {
    const col = (state.nations[sh.nation] || {}).color || '#888888', own = shipMoves.get(sh), port = (broken.get(sh.id) || sh).city; shipGhosts.push({ sh, yard: broken.get(sh.id), port, t0: now, col });
    if (!own || (own.hide || 0) < 0.5) (sh.mates || []).forEach((m, q) => { shipGhosts.push({ sh: { id: (sh.id || 0) * 5 + q + 1, kind: sh.kind, type: m.type, nation: sh.nation, x: Math.round(m.px), y: Math.round(m.py), vx: m.px, vy: m.py, hx: m.hx ?? sh.hx, hy: m.hy ?? sh.hy, vdir: sh.vdir, mates: [] }, key: m, lone: true, port, t0: now, col }); });
    sh.mates = [];
  }
  for (const sh of unborn) if (!cur.has(sh)) unborn.delete(sh);
  for (const sh of cur) if (!shipFirst.has(sh)) { shipFirst.set(sh, now); if (sh.slip && !TownHarbor.ready(sh.slip)) unborn.add(sh); }
  if (shipGhosts.length > 600) shipGhosts.splice(0, shipGhosts.length - 600);
  shipPrev = cur;
}
// The harbors a hull at (x, y) can go to, the best first: its own port, the nearest ones of its nation, the nearest of anybody (lakes: the fishing harbors)
function harborsFor(x, y, port, nation) {
  const N = world.size, comps = new Set(), at = (c) => state.owner[c.y * N + c.x]; x = Math.round(x); y = Math.round(y);
  for (let r = 0; r < 4 && !comps.size; r++) for (let b = y - r; b <= y + r; b++) for (let a = x - r; a <= x + r; a++) if (a >= 0 && b >= 0 && a < N && b < N && isWater(world, a, b)) comps.add(world.waterComp[b * N + a]);
  return state.cities.map(c => ({ c, dock: c.dock || c.lakeDock })).filter(h => h.dock && at(h.c) >= 0 && comps.has(world.waterComp[h.dock.y * N + h.dock.x])).map(h => ({ ...h, d: Math.hypot(h.dock.x - x, h.dock.y - y) + (h.c === port ? -1e4 : at(h.c) === nation ? 0 : 1e3) })).sort((a, b) => a.d - b.d).slice(0, 4);
}
// The way over the water from where a hull is drawn to a tile of water: [[x, y], ...] or null
function hullWay(x, y, to) {
  let a = Math.round(x), b = Math.round(y); const N = world.size, comp = world.waterComp[to[1] * N + to[0]], ok = (u, v) => u >= 0 && v >= 0 && u < N && v < N && isWater(world, u, v) && world.waterComp[v * N + u] === comp;
  if (!ok(a, b)) { let bd = 1e9; const p = a, q = b; for (let v = q - 3; v <= q + 3; v++) for (let u = p - 3; u <= p + 3; u++) { const d = Math.hypot(u - x, v - y); if (d < bd && ok(u, v)) { bd = d; a = u; b = v; } } if (bd > 1e8) return null; }
  const w = seaPath(world, { x: a, y: b }, { x: to[0], y: to[1] }); return w && w.map(i => [i % N, (i / N) | 0]);
}
function sinkGhost(G, now) { state.wrecks.push({ ship: G.sh, key: G.key, t0: now, dir: 1, fire: false }); } // (`wrecks` is a list for the picture only)
// The way over water from a tile to the nearest place where `land(x, y)` finds something (render-only, a search tile by tile): { path: [[x, y], ...], hit } or null
let shoreMark = null, shoreFrom = null, shoreRun = 0;
function shoreWay(x0, y0, land, max = 9000, river = false) {
  const N = world.size, float = (x, y) => x >= 0 && y >= 0 && x < N && y < N && (isWater(world, x, y) || (river && !!world.river[y * N + x])); x0 = Math.max(0, Math.min(N - 1, x0)); y0 = Math.max(0, Math.min(N - 1, y0));
  if (!shoreMark || shoreMark.length !== N * N) { shoreMark = new Int32Array(N * N); shoreFrom = new Int32Array(N * N); } const run = ++shoreRun, list = [y0 * N + x0]; shoreMark[list[0]] = run; shoreFrom[list[0]] = -1;
  for (let q = 0; q < list.length && q < max; q++) {
    const i = list[q], x = i % N, y = (i / N) | 0; let edge = river; for (const [dx, dy] of DIRS8) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < N && b < N && !isWater(world, a, b)) edge = true; }
    const hit = edge && land(x, y); if (hit) { const path = []; for (let k = i; k >= 0; k = shoreFrom[k]) path.push([k % N, (k / N) | 0]); return { path: path.reverse(), hit }; }
    for (const [dx, dy] of DIRS8) { const a = x + dx, b = y + dy, j = b * N + a; if (!float(a, b) || shoreMark[j] === run || (dx && dy && !(float(a, y) && float(x, b)))) continue; shoreMark[j] = run; shoreFrom[j] = i; list.push(j); }
  }
  return null;
}
// The same on the far map (LOD 1-2), where a ship is a few pixels: it goes to the shore of a port, lies on it and gets less and less
function ashore(G, now) {
  const sh = G.sh; if (!G.far) {
    const N = world.size, land = (x, y) => DIRS8.map(([a, b]) => [x + a, y + b]).find(([a, b]) => a >= 0 && b >= 0 && a < N && b < N && !isWater(world, a, b) && !world.river[b * N + a] && state.owner[b * N + a] >= 0); let P = null;
    if (sh.river) { const w = shoreWay(Math.round(sh.vx), Math.round(sh.vy), land, 400, true); if (w) P = [[sh.vx, sh.vy], ...w.path.slice(1), w.hit]; }
    else for (const h of harborsFor(sh.vx, sh.vy, G.port, sh.nation)) { const w = shoreWay(h.dock.x, h.dock.y, land, 260), way = w && hullWay(sh.vx, sh.vy, w.path[w.path.length - 1]); if (way) { P = [[sh.vx, sh.vy], ...way.slice(1), w.hit]; break; } }
    if (!P) { sinkGhost(G, now); return 0; } G.far = { P, t0: now };
  }
  const { P, t0 } = G.far, d = (now - t0) / 1000 * 3.2, i = Math.floor(d), n = P.length - 1; if (i < n) { const f = d - i, a = P[i], b = P[i + 1]; sh.vx = a[0] + (b[0] - a[0]) * f; sh.vy = a[1] + (b[1] - a[1]) * f; if (dir8) sh.vdir = dir8(b[0] - a[0], b[1] - a[1]); return 1; }
  sh.vx = P[n][0]; sh.vy = P[n][1]; G.far.up = true; return 1 - Math.floor((d - n) / 3.2 * 2) / 6; // (three seconds, in steps)
}
const easeFade = (u) => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);

function drawShips(lod, now) {
  const W = canvas.width, H = canvas.height, s = cam.scale;
  trackShips(now); FleetView.arrange(now);
  for (const sh of state.ships) if (!unborn.has(sh)) updateShipVisual(sh, now);
  if (lod >= 3) crowdShips(now);
  for (const sh of state.ships) {
    if (unborn.has(sh)) continue;
    const px = (sh.vx - cam.x) * s + W / 2, py = (sh.vy - cam.y) * s + H / 2;
    if (px < -s * 4 || py < -s * 4 || px > W + s * 4 || py > H + s * 4) continue;
    drawShipNow(sh, state.nations[sh.nation].color, lod, now, px, py, easeFade((now - (shipFirst.get(sh) ?? -Infinity)) / SHIP_FADE), false);
  }
  for (let g = shipGhosts.length - 1; g >= 0; g--) { // ships leaving service
    const G = shipGhosts[g], left = ashore(G, now);
    if (left <= 0) { shipGhosts.splice(g, 1); continue; }
    const px = (G.sh.vx - cam.x) * s + W / 2, py = (G.sh.vy - cam.y) * s + H / 2;
    if (px < -s * 4 || py < -s * 4 || px > W + s * 4 || py > H + s * 4) continue;
    ctx.save(); ctx.translate(px + s / 2, py + s / 2); ctx.scale(left, left); ctx.translate(-px - s / 2, -py - s / 2); try { drawShipNow(G.sh, G.col, lod, now, px, py, 1, true); } finally { ctx.restore(); }
  }
}
// One ship with its escorts. a = how far it is there (0..1): below 1 it is fading in (new) or out (ghost: leaving service)
function drawShipNow(sh, col, lod, now, px, py, a, ghost) {
  if (a <= 0.02) return;
  const s = cam.scale, W = canvas.width, H = canvas.height, trade = sh.kind === 'trade', bt = ghost ? null : sh.battle;
  if (a < 1) ctx.globalAlpha = a; // fading in or out (in the pixel-art layer this becomes an ordered dither)
  try { drawShipBody(sh, col, lod, now, px, py, a, ghost, s, W, H, trade, bt); } finally { ctx.globalAlpha = 1; }
}
function drawShipBody(sh, col, lod, now, px, py, a, ghost, s, W, H, trade, bt) {
  {
    if (lod < 3) {
      if (bt) { ctx.fillStyle = (now / 260) % 1 < 0.5 ? '#ff9a2a' : '#fff2b0'; ctx.fillRect(px - 5, py - 5, 11, 11); } // fighting: flashing
      if (trade) { ctx.fillStyle = col; ctx.fillRect(px - 2, py - 2, 4, 4); ctx.fillStyle = '#fff'; ctx.fillRect(px - 1, py - 1, 2, 2); }
      else {
        if (sh.mission || sh.invasion) { ctx.fillStyle = sh.invasion ? '#ff4a4a' : '#fff'; ctx.fillRect(px - 4, py - 4, 9, 9); } // carrying settlers (white) or an army (red)
        ctx.fillStyle = '#000'; ctx.fillRect(px - 2, py - 2, 5, 5); ctx.fillStyle = col; ctx.fillRect(px - 1, py - 1, 3, 3);
      }
      return;
    }
    const fine = lod === 4, w = s * (sh.river ? 0.75 : trade ? 1.3 : 1.2), id = sh.id || 0;
    const members = [{ x: sh.vx, y: sh.vy, type: sh.type, sc: 1, k: 0 }];
    (sh.mates || []).forEach((m, k) => members.push({ x: m.px, y: m.py, type: m.type, sc: 0.8, k: k + 1 }));
    members.sort((a, b) => a.y - b.y);
    let p = 0, dir = 1;
    if (bt) { p = Math.min(1, (state.year - bt.start) / bt.dur); dir = sh === bt.a ? 1 : -1; } // the enemy is on the other side
    const dmg = bt ? (sh === bt.loser ? p : p * 0.4) : 0;
    for (const m of members) {
      const mx = (m.x - cam.x) * s + W / 2 + s / 2, my = (m.y - cam.y) * s + H / 2 + s * 0.65, mw = w * m.sc;
      shipSprite(m.type, mx, my, mw, col, fine, now, id + m.k * 3, !bt && !ghost && a >= 1, sh.vdir); // escorts sail the same way as their leader
      if (bt) fightFx(mx, my, mw, dmg * (m.k ? 0.8 : 1), now, id * 5 + m.k, dir, s);
    }
    if (ghost) return;
    // people on deck stand along the deck as the ship is seen: in a row from bow to stern from the side, a shorter row on a
    // diagonal, and two abreast (the ones further back a little higher) when the ship sails toward or away from the viewer
    const cx = px + s / 2, base = py + s * 0.65, d = ((sh.vdir ?? 4) % 8 + 8) % 8, endOn = d === 2 || d === 6, span = endOn ? 0.2 : d % 2 ? 0.42 : 0.6;
    const crew = (n, colr, wd, ht) => {
      ctx.fillStyle = colr;
      const m = endOn ? Math.min(n, 4) : n;
      for (let k = 0; k < m; k++) {
        const x = endOn ? cx + ((k % 2) - 0.5) * w * span : cx + (m > 1 ? k / (m - 1) - 0.5 : 0) * w * span, y = base - ht - (endOn ? ((k / 2) | 0) * s * 0.08 : 0);
        ctx.fillRect(x - wd / 2, y, wd, ht);
      }
    };
    if (sh.mission) crew(3, '#ffd9a0', Math.max(1.5 * PX, s * 0.12), Math.max(2, s * 0.2)); // settlers on deck
    if ((sh.troops || 0) >= 60) crew(Math.min(5, Math.ceil(sh.troops / 80)), '#cfd4da', Math.max(1.5 * PX, s * 0.1), Math.max(2, s * 0.22)); // soldiers on deck (they drown if the ship sinks)
  }
}

// A ship that lost its fight goes down with its escorts: explosions first, then tilting and sinking (real time, ~3 s)
function drawWrecks(lod, now) {
  const W = canvas.width, H = canvas.height, s = cam.scale;
  state.wrecks = state.wrecks.filter(w => now - w.t0 < WRECK_LIFE);
  for (const w of state.wrecks) {
    const sh = w.ship, t = (now - w.t0) / 3200;
    if (sh.vx === undefined || t >= 1) continue;
    const col = state.nations[sh.nation].color;
    const members = [{ x: sh.vx, y: sh.vy, type: sh.type, sc: 1 }].concat((sh.mates || []).map(m => ({ x: m.px, y: m.py, type: m.type, sc: 0.8 })));
    members.forEach((m, k) => {
      const mx = (m.x - cam.x) * s + W / 2 + s / 2, my = (m.y - cam.y) * s + H / 2 + s * 0.65;
      if (mx < -s * 4 || my < -s * 4 || mx > W + s * 4 || my > H + s * 4) return;
      if (lod < 3 && !w.fire) { const r = Math.max(2, s) * (1 - t); ctx.fillStyle = 'rgba(232,246,250,0.7)'; disc(mx, my, r * 1.6); ctx.fillStyle = col; ctx.fillRect(mx - r / 2, my - r / 2, r, r); return; } // foundered: it only goes down
      if (lod < 3) { drawBoom(mx, my, Math.min(1, t * 1.6), Math.max(4, s * 1.2), s, (sh.id || 0) + k); return; }
      ctx.save();
      ctx.translate(mx, my); ctx.rotate(t * 0.9 * w.dir * (k % 2 ? 0.8 : 1)); ctx.translate(0, t * s * 0.8);
      ctx.globalAlpha = Math.max(0, 1 - t * t * 0.9);
      shipSprite(m.type, 0, 0, s * 1.0 * m.sc, col, lod === 4, now, 7 + k, false, sh.vdir);
      ctx.restore(); ctx.globalAlpha = 1;
      if (t < 0.5) drawBoom(mx + (k - 1) * s * 0.1, my - s * 0.1, t / 0.5, s * 0.6, s, (sh.id || 0) * 7 + k);
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; // bubbles
      for (let b = 0; b < 4; b++) disc(mx + Math.sin(now / 300 + b * 2 + k) * s * 0.3, my + s * 0.1 - ((t * 2 + b * 0.25) % 1) * s * 0.5, s * 0.05);
    });
  }
}

// How the armies move on the map (render-only: a.vx, a.vy place, a.vfx, a.vfy facing, a.vtr soldiers). A guide walks the way the corps
// took in the simulation, with every needless zigzag pulled straight (never across water, a river or a wall). The army follows the guide
// like a heavy mass on a soft spring, so it sets off, stops and rounds a corner gradually. It turns the same way: the turn itself speeds
// up and slows down, a wide line wheels slower than a column. It looks where it walks, and to the enemy at its post and in battle.
const armyMoves = new WeakMap();
const ARMY_TURN = 1.15, ARMY_SWING = 2.2, TURN_PACE = 2.6, ARMY_GAIN = 3.2; // radians per second at most, and how fast that rate may change; tiles a second at which the outermost man (`m.reach` tiles from the pivot, townlife.js) walks round; how quickly an army gains speed (tiles a second, each second)
// Is this place (tiles) on a bridge? The deck of a bridge runs from the middle of its river tile to the middle of the tiles it leads to (r = half its width).
function onBridge(x, y, r) {
  const N = world.size, X = Math.floor(x), Y = Math.floor(y), b = state.bridgeTiles; if (!b || !b.get) return false;
  const shut = deckShut(); for (const [t, own] of [[Y * N + X, true], [Y * N + X + 1], [Y * N + X - 1], [Y * N + X + N], [Y * N + X - N]]) {
    const l = b.get(t); if (!l || shut.has(t)) continue; const ax = t % N + 0.5, ay = ((t / N) | 0) + 0.5;
    for (const j of l) { if (!own && j !== Y * N + X) continue; const dx = (j % N) + 0.5 - ax, dy = ((j / N) | 0) + 0.5 - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1); if (Math.hypot(x - ax - dx * u, y - ay - dy * u) <= r) return true; }
  }
  return false;
}
const inStream = (x, y) => TownGround.river(x * TOWN_ART, y * TOWN_ART, 0) && !onBridge(x, y, 0.24); // in the drawn river, not on a bridge
function walkableLine(a, x0, y0, x1, y1) { // like lineClear of corps.js, but in steps so short that no corner of a wall or shore is cut
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.1), size = world.size, first = Math.floor(y0) * size + Math.floor(x0); let last = first;
  for (let k = 1; k <= n; k++) {
    const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n, ix = Math.floor(x), iy = Math.floor(y), i = iy * size + ix;
    if (world.river[i] && i !== first && !onBridge(x, y, 0.3)) return false; if (i === last) continue;
    if (ix < 0 || iy < 0 || ix >= size || iy >= size || isWater(world, ix, iy) || !crossOk(world, state, last, i) || corpsBlocked(state, a, ix, iy)) return false; last = i;
  }
  return true;
}
// The way an army has come (newest place last, a step about every WAY_STEP tiles): a marching column follows it like a snake, so nobody
// cuts a corner through a house. For an army seen for the first time a likely way is found backwards from where it stands; one that
// has just left its town has none yet, its men come out one after another.
const WAY_STEP = 0.12, WAY_MAX = 130;
function firstWay(a) {
  const way = [[a.x, a.y]]; if (state.year - a.born < 3) return way;
  let ang = Math.atan2(a.fy, a.fx) + Math.PI, x = a.x, y = a.y;
  for (let k = 0; k < WAY_MAX; k++) {
    let ok = false; for (const t of [0, 0.3, -0.3, 0.7, -0.7, 1.2, -1.2]) { const nx = x + Math.cos(ang + t) * WAY_STEP, ny = y + Math.sin(ang + t) * WAY_STEP; if (walkableLine(a, x, y, nx + Math.cos(ang + t) * 0.3, ny + Math.sin(ang + t) * 0.3)) { x = nx; y = ny; ang += t; ok = true; break; } }
    if (!ok) break; way.unshift([x, y]);
  }
  return way;
}
// Where an army that walks home is drawn: on the middle of the drawn road, or a little beside the straight way through open country
function strollAt(x, y) {
  const N = world.size, i = Math.floor(y) * N + Math.floor(x), l = waysAt().get(i); if (l) { let b = null, bd = 0.9; for (let q = 0; q < l.length; q += 2) { if (l[q].old) continue; const p = routeCurve(l[q])[l[q + 1]], d = p ? Math.hypot(p[0] - x, p[1] - y) : 9; if (d < bd) { bd = d; b = p; } } if (b) return [b[0], b[1]]; }
  for (const j of [0, 1, -1, N, -N]) if (world.river[i + j]) return null; return [x + (Pix3D.soft(x, y, 3.1, 331) - 0.5) * 1.3, y + (Pix3D.soft(x, y, 3.1, 332) - 0.5) * 1.3];
}
// What an army still has before it in the picture (it runs behind the simulation, which may have it at home already)
function armyAhead(a) { const m = armyMoves.get(a); return m ? m.trail.slice(1).concat([[m.gx, m.gy]], m.pts) : []; }
function armyWay(a) { const m = armyMoves.get(a); return m ? m.way : null; }
// An army that has just been raised sets out from the training ground of its town (TownLife.setOut), along the streets and out to where the
// corps began: `lead` = how many places of that way are still before it, `from` = where its men come from.
const LEAD_PACE = 4.5; // tiles a second in the streets; outside it makes up for the time
function armyLead(a) { const m = armyMoves.get(a); return m && m.from ? m.from : null; }
// How fast an army is drawn at most (tiles a second of the play clock): the simulation makes one tile a year, so it is a little more than the years that pass in
// a second. An army that was held up (a bridge, the streets of its town) makes up for it bit by bit; it once raced after its corps at 40 tiles a second
const pace = { year: -1, at: 0, v: 5, of: null };
function marchPace() { return Math.max(6, pace.v * 1.3); }
function moveArmies(now) {
  if (pace.of !== state || state.year < pace.year || now - pace.at > 2000) { pace.of = state; pace.year = state.year; pace.at = now; }
  else if (now - pace.at >= 500) { pace.v += (clamp((state.year - pace.year) / (now - pace.at) * 1000, 3, 13) - pace.v) * 0.4; pace.year = state.year; pace.at = now; }
  const top = marchPace();
  for (const a of state.corps) {
    let m = armyMoves.get(a);
    if (!m || now - m.t > 1500) { // new, or out of sight for a while
      const f = Math.atan2(a.fy, a.fx) || 0; m = { t: now, pts: [], v: 0, a: f, w: 0, gx: a.x, gy: a.y, sx: 0, sy: 0, k: 0, trail: [], hid: 0, at: now, gap: 100, walks: false, way: firstWay(a) }; armyMoves.set(a, m);
      a.vx = a.x; a.vy = a.y; a.vtr = a.troops; a.vfx = Math.cos(f); a.vfy = Math.sin(f);
      const L = state.year - a.born < 3 && !a.sortie && a.mode !== 'home' ? TownLife.setOut(a) : null;
      if (L) { const q = L.pts[0], e = L.pts[1] || [a.x, a.y]; m.from = L; m.pts = L.pts.slice(1).concat([[a.x, a.y]]); m.lead = m.pts.length - 1; a.vx = m.gx = q[0]; a.vy = m.gy = q[1]; m.a = Math.atan2(e[1] - q[1], e[0] - q[0]); a.vfx = Math.cos(m.a); a.vfy = Math.sin(m.a); m.way = [[q[0], q[1]]]; }
      continue;
    }
    const dt = Math.min(0.6, (now - m.t) / 1000), pts = m.pts, n = pts.length; m.t = now; if (!dt) continue;
    const calm = !m.lead && (a.mode === 'home' || a.mode === 'transfer');
    if (calm) { // on its way home it keeps to the drawn road, and in open country it winds a little: every step of its way is kept
      if (m.rx !== a.x || m.ry !== a.y) { m.gap += (clamp(now - m.at, 16, 500) - m.gap) * 0.25; m.at = now; m.rx = a.x; m.ry = a.y; const l = pts[n - 1] || [m.gx, m.gy], q = strollAt(a.x, a.y); if (q && walkableLine(a, l[0], l[1], q[0], q[1]) && walkableLine(a, q[0], q[1], a.x, a.y)) pts.push(q); else pts.push([a.x, a.y]); }
    } else if (n ? pts[n - 1][0] !== a.x || pts[n - 1][1] !== a.y : m.gx !== a.x || m.gy !== a.y) {
      m.gap += (clamp(now - m.at, 16, 500) - m.gap) * 0.25; m.at = now; pts.push([a.x, a.y]);
      if (!m.lead && walkableLine(a, m.gx, m.gy, a.x, a.y)) pts.splice(0, pts.length - 1);
      else while (pts.length > (m.lead || 0) + 2 && walkableLine(a, pts[pts.length - 3][0], pts[pts.length - 3][1], a.x, a.y)) pts.splice(pts.length - 2, 1);
    }
    let left = 0, px = m.gx, py = m.gy; for (const q of pts) { left += Math.hypot(q[0] - px, q[1] - py); px = q[0]; py = q[1]; }
    const lag = 0.45 + m.gap / 1000; m.v += Math.min((left / lag - m.v) * (1 - Math.exp(-dt * 4 / lag)), ARMY_GAIN * dt); // (after a battle it does not leap away)
    if (m.lead) m.v = Math.min(m.v, a.fight ? 9 : LEAD_PACE); else if (pts.length > 1 && !calm) { const c = 2 + Math.hypot(pts[0][0] - m.gx, pts[0][1] - m.gy) * 3; if (m.v > c) m.v += (c - m.v) * (1 - Math.exp(-dt / 0.1)); } // (corners left in the way go round water or a wall: slow down before them)
    m.v = Math.min(m.v, top);
    let go = Math.min(left, m.v * dt * (1 - 0.6 * m.k)); const todo = deckShut();
    if (todo.size && pts.length) { // a bridge that is not finished in the picture yet: they wait on the bank
      const at = (x, y) => Math.floor(y) * world.size + Math.floor(x), [qx, qy] = pts[0], n = Math.ceil(Math.hypot(qx - m.gx, qy - m.gy) / 0.1); if (!todo.has(at(m.gx, m.gy))) for (let k = 1; k <= Math.min(n, 12); k++) if (todo.has(at(m.gx + (qx - m.gx) * k / n, m.gy + (qy - m.gy) * k / n))) { go = Math.min(go, Math.max(0, Math.hypot(qx - m.gx, qy - m.gy) * (k - 1) / n - 0.25)); m.v = Math.min(m.v, 1); break; }
    }
    while (pts.length && go > 0) { const q = pts[0], d = Math.hypot(q[0] - m.gx, q[1] - m.gy); if (d <= go + 1e-6) { m.gx = q[0]; m.gy = q[1]; go -= d; pts.shift(); if (m.lead) m.lead--; } else { m.gx += (q[0] - m.gx) / d * go; m.gy += (q[1] - m.gy) / d * go; go = 0; } }
    // the army on its spring (critically damped, exact for any frame time) is drawn to the guide, or round a corner to the farthest place of the guide's way that it can walk to straight
    const tr = m.trail; let gx = m.gx, gy = m.gy, free = false; const clear = walkableLine(a, a.vx, a.vy, gx, gy);
    if (clear) tr.length = 0;
    if (!tr.length || Math.hypot(tr[tr.length - 1][0] - gx, tr[tr.length - 1][1] - gy) > 0.25) tr.push([gx, gy]);
    if (!clear) {
      let q = tr.length - 1; while (q > 0 && !walkableLine(a, a.vx, a.vy, tr[q][0], tr[q][1])) q--;
      if (!q) { // no straight way ahead: step by step where the corps itself went, so it never gets caught for good
        m.hid = walkableLine(a, a.vx, a.vy, tr[0][0], tr[0][1]) ? 0 : m.hid + dt; free = m.hid > 0.3;
        if (tr.length > 1 && Math.hypot(tr[0][0] - a.vx, tr[0][1] - a.vy) < 0.15) { q = 1; free = true; }
      } else m.hid = 0;
      gx = tr[q][0]; gy = tr[q][1]; tr.splice(0, q);
    }
    m.k += ((clear ? 0 : 1) - m.k) * (1 - Math.exp(-dt / 0.1));
    m.soft = (m.soft ?? 0) + ((calm ? 1 : 0) - (m.soft ?? 0)) * (1 - Math.exp(-dt / 0.4)); const k = 7 + m.k * 3 + m.soft * 6, e = Math.exp(-k * dt), dx = a.vx - gx, dy = a.vy - gy, qx = (m.sx + k * dx) * dt, qy = (m.sy + k * dy) * dt;
    let x = gx + (dx + qx) * e, y = gy + (dy + qy) * e; m.sx = (m.sx - k * qx) * e; m.sy = (m.sy - k * qy) * e;
    { const l = Math.hypot(x - a.vx, y - a.vy), c = top * 1.15 * dt; if (l > c) { x = a.vx + (x - a.vx) * c / l; y = a.vy + (y - a.vy) * c / l; m.sx = (x - a.vx) / dt; m.sy = (y - a.vy) / dt; } }
    const shut = (x, y) => { const X = Math.floor(x), Y = Math.floor(y); return isWater(world, X, Y) || corpsBlocked(state, a, X, Y) || (world.river[Y * world.size + X] === 1 && !onBridge(x, y, 0.3)); };
    if (!free && shut(x, y) && !shut(a.vx, a.vy) && !shut(a.x, a.y)) { if (!shut(x, a.vy)) { y = a.vy; m.sy = 0; } else if (!shut(a.vx, y)) { x = a.vx; m.sx = 0; } else { x = a.vx; y = a.vy; m.sx = m.sy = 0; } } // it slides along a wall or a shore
    a.vx = x; a.vy = y;
    { const w = m.way, l = w[w.length - 1]; if (Math.hypot(l[0] - x, l[1] - y) >= WAY_STEP) { w.push([x, y]); if (w.length > WAY_MAX) w.shift(); } }
    const o = a.fight && (a.fight.a === a ? a.fight.b : a.fight.a), sp = Math.hypot(m.sx, m.sy), post = a.front && a.nx !== undefined && Math.hypot(a.tx - a.vx, a.ty - a.vy) < 2.5;
    m.walks = !post && sp > (m.walks ? 0.25 : 0.6);
    let tx = a.fx, ty = a.fy; if (o) { tx = (o.vx ?? o.x) - a.vx; ty = (o.vy ?? o.y) - a.vy; } else if (m.walks) { tx = m.sx; ty = m.sy; }
    let d = tx || ty ? Math.atan2(ty, tx) - m.a : 0; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > 2.5 && d * m.w < 0 && Math.abs(m.w) > 0.2) d += d < 0 ? Math.PI * 2 : -Math.PI * 2; // about face: go on the way it already turns
    const most = Math.min(post || o ? clamp(4 / Math.max(1, a.front || 0), 0.6, ARMY_TURN) : ARMY_TURN, m.reach ? Math.max(0.3, TURN_PACE / m.reach) : 9), want = Math.abs(d) < 0.03 ? 0 : clamp(d * 1.8, -most, most), step = ARMY_SWING * dt;
    m.w += clamp((want - m.w) * (1 - Math.exp(-dt / 0.14)), -step, step); m.a += m.w * dt;
    a.vfx = Math.cos(m.a); a.vfy = Math.sin(m.a);
    a.vtr += (a.troops - a.vtr) * (1 - Math.exp(-dt / (a.troops > a.vtr ? 1.6 : 0.4))); // (men who join come up one after the other) // the soldiers drawn follow the real number smoothly
  }
}
// ---------- armies on the front ----------
// Corps (field armies from corps.js): they march in a column, and two enemy corps that meet stand face to face and fight.
// More troops show more soldiers. Positions glide between ticks (render-only fields vx, vy).
function easedFront(a, now) { // the width of a battle line grows and shrinks, it does not switch
  const m = armyMoves.get(a); if (!m) return a.front;
  if (m.fr === undefined || now - m.ft > 1500) m.fr = Math.min(1.2, a.front); else m.fr += (a.front - m.fr) * (1 - Math.exp(-(now - m.ft) / 900));
  m.ft = now; return m.fr;
}
// Armies on the far map: a block of men in the nation's colour, as wide as their line, its point toward where they march. It keeps a size that can
// be seen however far one is away; the light rim sets it off from land of the same colour.
const armyMark = (men, s) => 5 + Math.min(s, 16) * 0.7 + Math.min(5, Math.sqrt(men) * 0.075); // depth in screen pixels
function drawArmyMark(x, y, fx, fy, d, wide, shift, col, glow) {
  const tip = Math.min(wide / 2, d * 0.62), shape = (e) => { // e: how far outside the block
    const w = wide / 2 + e, back = d * 0.42 + e, front = d * 0.12 + e, t = tip + e * 0.6; ctx.beginPath();
    ctx.moveTo(-w, back); ctx.lineTo(-w, -front); ctx.lineTo(-t, -front); ctx.lineTo(0, -front - d * 0.6 - e * 0.5); ctx.lineTo(t, -front); ctx.lineTo(w, -front); ctx.lineTo(w, back); ctx.closePath(); ctx.fill();
  };
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(fx, -fy)); ctx.translate(shift, 0);
  if (glow) { ctx.fillStyle = glow; shape(4.5); } ctx.fillStyle = '#15110d'; shape(2.4); ctx.fillStyle = '#f6ecd0'; shape(1.2); ctx.fillStyle = col; shape(0);
  ctx.fillStyle = 'rgba(20,14,8,0.45)'; for (let k = 1; k < 3; k++) ctx.fillRect(-wide / 2, d * (0.42 - k * 0.18) - 0.5, wide, 1); // the ranks
  ctx.restore();
}
// Over every army of the near views waves the flag of its nation on a pole, so it is found among trees and houses
function drawStandards(lod) {
  const s = cam.scale; if (lod < 3 || lod > 4 || !state.corps) return; const W = canvas.width, H = canvas.height, k = lod === 4 ? clamp((TOWN_ZOOM - 2 - s) / 6, 0, 1) : 1; if (!k) return; const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false; ctx.globalAlpha = k;
  for (const a of state.corps) {
    const cv = state.nations[a.nation]?.canvas; if (!cv || a.vx === undefined) continue; const x = Math.round((a.vx - cam.x) * s + W / 2), y = Math.round((a.vy - cam.y) * s + H / 2 - (0.65 * s + (lod === 4 && s >= 16 ? 19 : 14))); if (x < -30 || y < -30 || x > W + 30 || y > H + 40) continue; ctx.globalAlpha = corpsForm(state, a) === 'lurk' ? k * 0.45 : k; // (faint: it hides)
    ctx.fillStyle = '#15110d'; ctx.fillRect(x - 10, y - 14, 3, SETTINGS.armyCounts ? 16 : 26); ctx.fillStyle = '#c9a25e'; ctx.fillRect(x - 9, y - 13, 1, SETTINGS.armyCounts ? 14 : 24); ctx.fillStyle = '#15110d'; ctx.fillRect(x - 8, y - 13, 17, 12); ctx.drawImage(cv, x - 7, y - 12, 15, 10);
  }
  ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = sm;
}
function drawArmies(lod, now) {
  const corps = state.corps;
  if (!corps || !corps.length) return;
  const W = canvas.width, H = canvas.height, s = cam.scale;
  moveArmies(now);
  for (const a of corps) {
    const cx0 = (a.vx - cam.x) * s + W / 2, cy0 = (a.vy - cam.y) * s + H / 2;
    if (cx0 < -s * 3 || cy0 < -s * 3 || cx0 > W + s * 3 || cy0 > H + s * 3) continue;
    const col = state.nations[a.nation].color, fighting = !!a.fight, stranded = a.mode === 'stranded';
    if (stranded) ctx.globalAlpha = 0.55 + 0.25 * Math.sin(now / 400 + a.id); // starving: pale and flickering
    const lurks = corpsForm(state, a) === 'lurk'; if (lurks) ctx.globalAlpha = 0.5; // in hiding: a pale mark
    const d = armyMark(a.vtr, s) * (a.raid ? 0.8 : 1); let wide = d * 1.35, sh = 0;
    if (lod === 2 && a.front && a.mode === 'march' && !a.sortie && a.nx !== undefined) { // in a battle line: stretched along the border, but only over land
      const half = easedFront(a, now) * clamp(a.vtr / Math.max(a.vtr, a.peak || a.vtr), 0.15, 1) / 2, rm = lineRoom(a.vx, a.vy, -a.vfy, a.vfx, half, a.nation, a.enemy ?? -1), w = (rm[0] + rm[1]) * s;
      if (w > wide) { wide = w; sh = (rm[1] - rm[0]) / 2 * s; }
    }
    drawArmyMark(cx0, cy0, a.vfx, a.vfy, d, wide, sh, col, fighting ? ((now / 200) % 1 < 0.5 ? '#ff9a2a' : '#fff2b0') : null);
    ctx.globalAlpha = 1;
  }
}

// Troops that leave the map: soldiers walk into their city one by one and vanish at the gate; troops that fell, starved or
// surrendered fade out where they stood. Render-only (state.fades is never read by the simulation).
// Men who come home to a walled town fade inside of its walls. The way in from (x, y): middles of tiles through a gate, a breach or a gap where the wall is not up
// yet, to the first ground inside; empty when he is in already, null when there is no wall or no way in.
function gateWay(c, x, y) {
  const cs = c && c.castle; if (!cs || !cs.segs.some(g => g.on && g.hp > 0)) return null;
  const N = world.size, inside = castleInside(c), wall = state.wallBlock || new Set(), S = Math.floor(y) * N + Math.floor(x); if (inside.has(S)) return [];
  const r = Math.max(cs.R + 6, Math.abs(x - c.x) + 3, Math.abs(y - c.y) + 3), cost = new Map([[S, 0]]), from = new Map(), H = new MinHeap(), done = new Set(); H.push(0, S);
  while (H.size) {
    const i = H.pop(); if (done.has(i)) continue; done.add(i); if (inside.has(i)) { const L = []; for (let j = i; j !== S; j = from.get(j)) L.push([j % N + 0.5, Math.floor(j / N) + 0.5]); return L.reverse(); }
    const a = i % N, b = (i / N) | 0;
    for (let d = 0; d < 8; d++) {
      const dx = DX8[d], dy = DY8[d], X = a + dx, Y = b + dy, j = Y * N + X; if (X < 0 || Y < 0 || X >= N || Y >= N || Math.abs(X - c.x) > r || Math.abs(Y - c.y) > r || done.has(j) || wall.has(j) || isWater(world, X, Y)) continue;
      if (dx && dy && (wall.has(b * N + X) || wall.has(Y * N + a))) continue; if (!crossOk(world, state, i, j)) continue; const e = cost.get(i) + (dx && dy ? 1.414 : 1); if (cost.has(j) && cost.get(j) <= e) continue; cost.set(j, e); from.set(j, i); H.push(e, j);
    }
  }
  return null;
}
// The same for the distant views: the whole way from where the army was to a house inside, with its length up to each point
const homeLines = new WeakMap();
// Men who lay down their arms far from home (`f.off`) go to the nearest town or village that can be reached dry-shod: the way there, and the place in `f.city`
const offWays = new WeakMap();
function wayOff(f) {
  let w = offWays.get(f); if (w !== undefined) return w; w = null; const N = world.size, A0 = { x: Math.floor(f.x), y: Math.floor(f.y) }, shut = deckShut(), dry = (t) => (world.river[t] && (shut.has(t) || !(state.bridgeTiles.get && state.bridgeTiles.get(t))) ? 1e6 : 1);
  if (!isWater(world, A0.x, A0.y)) for (const c of TownPlan.towns().filter(c => Math.hypot(c.x - f.x, c.y - f.y) < 70).sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y)).slice(0, 4)) {
    const at = new Set(c.footprint.slice(0, Math.max(1, c.size))), L = landPath(world, state, A0, { x: c.x, y: c.y }, dry); if (!L || L.length > 110 || L.some(t => dry(t) > 1)) continue;
    let n = L.findIndex(t => at.has(t)); if (n < 0) n = L.length - 1; w = []; for (let k = 1; k <= n; k++) { const a = L[k], b = L[Math.min(n, k + 1)]; w.push([(a % N + b % N) / 2 + 0.5, (Math.floor(a / N) + Math.floor(b / N)) / 2 + 0.5]); } f.city = c; break; // (the middles between two tiles: the corners are cut)
  }
  offWays.set(f, w); return w;
}
function homeLine(f) { // the way of men who leave an army, for the distant views: they are gone only when they are there
  let L = homeLines.get(f); if (L !== undefined) return L; L = null; if (f.fell) { homeLines.set(f, L); return L; } const off = f.off ? wayOff(f) : null, pts = [[f.x, f.y]].concat(off || (f.corps && f.city ? armyAhead(f.corps).map(p => [p[0], p[1]]) : [])), last = pts[pts.length - 1], way = f.city && f.city.castle ? gateWay(f.city, last[0], last[1]) : null;
  if (way) pts.push(...way); else if (!off) pts.push([f.tx, f.ty]);
  if (f.city) {
    const [x, y] = pts[pts.length - 1], c = f.city, N = world.size, inside = way ? castleInside(c) : null; let b = null, bd = 1e9; // (a house a few steps on)
    c.footprint.forEach((t, k) => { if (k >= c.size || (inside && !inside.has(t)) || world.river[t]) return; const d = Math.abs(Math.hypot(t % N + 0.5 - x, Math.floor(t / N) + 0.5 - y) - 1.5); if (d < bd && !wallBetween(state, x, y, t % N + 0.5, Math.floor(t / N) + 0.5)) { bd = d; b = [t % N + 0.5, Math.floor(t / N) + 0.5]; } });
    if (b) pts.push(b);
  }
  let len = 0; for (let k = 0; k < pts.length; k++) { if (k) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); pts[k][2] = len; }
  if (len > 0.01) { L = pts; f.dur = Math.max(f.dur, len * 600); }
  homeLines.set(f, L); return L;
}
function alongLine(L, u) { const l = L[L.length - 1][2] * u; let k = 1; while (k < L.length - 1 && L[k][2] < l) k++; const a = L[k - 1], b = L[k], q = b[2] > a[2] ? (l - a[2]) / (b[2] - a[2]) : 1; return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, b[0] - a[0], b[1] - a[1]]; }
function drawFades(lod, now) {
  const fades = state.fades;
  if (!fades || !fades.length || !lod) return;
  const W = canvas.width, H = canvas.height, s = cam.scale;
  state.fades = fades.filter(f => now - f.t0 < f.dur);
  for (const f of state.fades) {
    const line = homeLine(f), t = (now - f.t0) / f.dur, col = state.nations[f.nation] ? state.nations[f.nation].color : '#888';
    const moving = !f.fell && (line || f.tx !== f.x || f.ty !== f.y);
    if (TownLife.isHome(f)) continue;
    const at = line ? alongLine(line, Math.min(1, t * 1.1)) : [f.x + (f.tx - f.x) * t, f.y + (f.ty - f.y) * t], px = (at[0] - cam.x) * s + W / 2, py = (at[1] - cam.y) * s + H / 2, d = armyMark(f.troops, s) * 0.8;
    if (px < -s || py < -s || px > W + s || py > H + s) continue;
    if (moving) { ctx.globalAlpha = line ? 1 - clamp((t - 0.88) / 0.12, 0, 1) : 1 - t; ctx.fillStyle = col; ctx.fillRect(px - d / 2, py - d / 2, d, d); }
    else { ctx.globalAlpha = 1 - clamp((t - 0.6) / 0.4, 0, 1); ctx.fillStyle = t < 0.12 ? col : '#7a1a1a'; ctx.fillRect(px - d / 2, py - d / 2, d, d * (t < 0.12 ? 1 : 0.45)); } // the fallen: the dot turns dark red and flattens
    ctx.globalAlpha = 1;
  }
}

// ---------- explosions, fallen soldiers, naval battles ----------
// An explosion, t = 0..1 of its life: a white flash, a lumpy fireball that swells and burns down from white through yellow
// and orange to dark red, a shock ring, burning debris thrown out in arcs that fall back, and smoke puffs that rise, grow and
// thin out (see-through parts become a dither in the pixel-art layer). seed varies the shape.
const BOOM_FIRE = ['#fff7d6', '#ffe08a', '#ffb340', '#f07a22', '#c9461a', '#7e2a14'];
// In the pixel-art layer an explosion is not drawn shape by shape every frame (each disc became dozens of pixel rows, and a
// battle with many shots made the near view lag): its look at BOOM_FRAMES moments is painted once into a small picture
// per size and shape (6 shapes), cached (least recently used dropped) and stamped like a sprite.
const BOOM_FRAMES = 24, boomCache = new Map();
let boomBaking = false;
function bakedBoom(x, y, t, r0, s, seed) {
  const k = artK, ra = Math.max(2, Math.round(r0 * k)), sa = Math.max(1, Math.round(s * k)), fr = Math.min(BOOM_FRAMES - 1, Math.floor(t * BOOM_FRAMES)), sd = ((seed % 6) + 6) % 6;
  const key = ra + '|' + sa + '|' + sd + '|' + fr;
  let e = boomCache.get(key);
  if (e) boomCache.delete(key);
  else {
    const R = Math.ceil(ra * 2.3) + 4, cv = document.createElement('canvas'); cv.width = cv.height = 2 * R;
    const c2 = cv.getContext('2d', { willReadFrequently: true }); pixelizeContext(c2);
    const keep = ctx, keepPX = PX; ctx = c2; PX = 1; boomBaking = true;
    try { drawBoom(R, R, (fr + 0.5) / BOOM_FRAMES, ra, sa, sd * 7919 + 13); } finally { ctx = keep; PX = keepPX; boomBaking = false; }
    e = { cv, R };
    if (boomCache.size > 700) boomCache.delete(boomCache.keys().next().value);
  }
  boomCache.set(key, e);
  const X = (Math.round((x - e.R / k) * k + artTx) - artTx) / k, Y = (Math.round((y - e.R / k) * k + artTy) - artTy) / k;
  ctx.drawImage(e.cv, X, Y, e.cv.width / k, e.cv.height / k);
}
function drawBoom(x, y, t, r0, s, seed = 0) {
  if (t >= 1) return;
  if (artOn && !boomBaking) { bakedBoom(x, y, t, r0, s, seed | 0); return; }
  const hs = (k) => hash((seed * 131 + k * 977) | 0) >>> 0, small = r0 < 6, q = Math.max(PX, s * 0.05);
  // smoke first, so the fire is drawn over it
  if (t > 0.12) {
    const n = small ? 2 : 7;
    for (let k = 0; k < n; k++) { // each puff: a body and a lighter top, rising, drifting, growing and thinning out
      const h = hs(k), u = (t - 0.12 - k * 0.035) / 0.88;
      if (u <= 0) continue;
      const sx = x + ((h & 15) - 7.5) / 7.5 * r0 * 0.45 + Math.sin(u * 3 + k) * r0 * 0.12 + u * r0 * 0.25, sy = y - r0 * (0.15 + u * (0.9 + (h >>> 4 & 7) * 0.07));
      const g = Math.round(70 + u * 60), pr = r0 * (0.16 + u * 0.3 + (h >>> 8 & 3) * 0.03);
      ctx.globalAlpha = Math.max(0, 0.7 * (1 - u) * Math.min(1, u * 6));
      ctx.fillStyle = 'rgb(' + g + ',' + (g - 5) + ',' + (g - 10) + ')'; disc(sx, sy, pr);
      ctx.fillStyle = 'rgb(' + (g + 28) + ',' + (g + 24) + ',' + (g + 18) + ')'; disc(sx - pr * 0.25, sy - pr * 0.3, pr * 0.6);
    }
    ctx.globalAlpha = 1;
  }
  // shock ring
  if (t < 0.3 && !small) {
    ctx.globalAlpha = 1 - t / 0.3; ctx.strokeStyle = '#ffe3a3'; ctx.lineWidth = Math.max(PX, s * 0.04);
    ctx.beginPath(); ctx.arc(x, y, r0 * (0.5 + t * 4), 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1;
  }
  // fireball: a few overlapping blobs that swell fast, then shrink and cool down
  if (t < 0.6) {
    const u = t / 0.6, grow = 1 - Math.pow(1 - Math.min(1, t / 0.18), 3), size = r0 * (0.25 + 0.75 * grow) * (1 - u * u * 0.7);
    const heat = Math.min(BOOM_FIRE.length - 1, Math.floor(u * 4)); // 0 = white hot ... cooler as it burns down
    for (let layer = 0; layer < 3; layer++) { // outer fringe, body, hot core: each a cluster of blobs, the hotter ones higher up
      ctx.fillStyle = BOOM_FIRE[Math.min(BOOM_FIRE.length - 1, heat + 2 - layer)];
      const lr = size * (1 - layer * 0.3), up = layer * size * 0.12 + u * r0 * 0.3;
      if (small) { disc(x, y - up, lr); continue; }
      for (let k = 0; k < 6; k++) {
        const h = hs(10 + k + layer * 7), a = (h & 255) / 255 * 6.283, d = k ? lr * (0.3 + (h >>> 8 & 7) * 0.04) : 0;
        disc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8 - up, lr * (k ? 0.5 + (h >>> 12 & 3) * 0.06 : 0.8));
      }
    }
  }
  if (t < 0.08) { ctx.fillStyle = '#ffffff'; disc(x, y, r0 * 0.45 * (1 - t / 0.08)); } // the first flash
  // debris and embers: thrown out on arcs, they fall back and cool from yellow to dark
  if (!small) {
    for (let k = 0; k < 9; k++) {
      const h = hs(30 + k), a = -0.3 - (h & 255) / 255 * 2.55, v = r0 * (1.1 + (h >>> 8 & 7) * 0.12), u = Math.min(1, t * 1.4);
      const dx = Math.cos(a) * v * u, dy = Math.sin(a) * v * u + r0 * 1.6 * u * u; // gravity
      if (u >= 1) continue;
      ctx.fillStyle = k % 3 === 0 ? '#2a1d14' : u < 0.35 ? '#ffd24a' : u < 0.7 ? '#e8742a' : '#7e2a14';
      ctx.fillRect(x + dx, y + dy, q, q);
    }
  }
}

function drawNavalBattle(e, x, y, lod, t, now) {
  const s = cam.scale, side = e.seed < 0.5 ? 1 : -1, sink = Math.max(0, (t - 0.4) / 0.6);
  if (lod < 3) { drawBoom(x - 4, y, t, Math.max(4, s * 1.2), s); drawBoom(x + 4, y - 3, Math.min(1, t + 0.2), Math.max(4, s * 1.0), s); return; }
  const wc = state.nations[e.win].color, lc = state.nations[e.lose].color, fine = lod === 4, w = s * 1.0;
  const fleet = (n, col, dir, lose) => {
    for (let k = 0; k < n; k++) {
      const hh = hash(Math.floor(e.seed * 1e6) + k + (lose ? 99 : 0)), gx = dir * (1.1 + (k % 4) * 0.85) * s, gy = (Math.floor(k / 4) - 0.6) * s * 0.9 + ((hh & 7) - 3.5) * s * 0.04;
      const type = WAR_TYPES[hh % 3], flagship = lose && k === 0;
      ctx.save();
      ctx.translate(x + gx, y + gy);
      if (flagship) { ctx.rotate(sink * 0.9 * -dir); ctx.translate(0, sink * s * 0.5); ctx.globalAlpha = 1 - sink * 0.8; }
      shipSprite(type, 0, 0, w, col, fine, now, hh, false, dir > 0 ? 4 : 0); // broadside to the other fleet (it lies on the other side)
      ctx.restore(); ctx.globalAlpha = 1;
      // cannon flashes and splashes between the fleets
      const ph = (now / 420 + hh / 255) % 1;
      if (ph < 0.18 && t < 0.85) { ctx.fillStyle = '#fff2b0'; disc(x + gx - dir * w * 0.6, y + gy, s * 0.14); ctx.fillStyle = 'rgba(80,80,80,0.5)'; disc(x + gx - dir * w * 0.8, y + gy - s * 0.15, s * 0.16); }
      if (ph > 0.55 && ph < 0.75) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; const sx = x + dir * (-0.3 * s) + ((hh >> 3) & 7) * s * 0.06 * -dir, sy = y + gy; ctx.fillRect(sx, sy - s * 0.1, Math.max(2, s * 0.06), s * 0.15 * (1 - (ph - 0.55) * 4)); }
    }
  };
  fleet(e.nw, wc, -side, false); fleet(e.nl, lc, side, true);
  if (t > 0.35) { ctx.fillStyle = `rgba(60,60,60,${0.5 * (1 - t)})`; disc(x + side * s * 1.5, y - s * (0.4 + t), s * 0.5); }
}

function drawEffects(lod, now) {
  if (!state.effects.length) return;
  const W = canvas.width, H = canvas.height, s = cam.scale;
  for (const e of state.effects) {
    const age = now - e.t0, life = EFFECT_LIFE[e.kind];
    if (age >= life) continue;
    const x = (e.x - cam.x) * s + W / 2, y = (e.y - cam.y) * s + H / 2;
    if (x < -s * 6 || y < -s * 6 || x > W + s * 6 || y > H + s * 6) continue;
    const t = age / life;
    if (e.kind === 'boom') drawBoom(x, y, t, Math.max(3, s * 0.9), s, Math.floor(e.seed * 1e6));
    else if (e.kind === 'fallen') {
      if (lod < 3) continue;
      ctx.globalAlpha = t > 0.8 ? (1 - t) * 5 : 1;
      for (let k = 0; k < 3; k++) {
        const hh = hash(Math.floor(e.seed * 1e6) + k), fx = x + ((hh & 7) - 3.5) * s * 0.1, fy = y + (((hh >> 3) & 7) - 3.5) * s * 0.1, u = Math.max(3, s * 0.2);
        ctx.fillStyle = '#6f6a62'; ctx.fillRect(fx - u * 0.5, fy, u, u * 0.3);            // fallen soldier
        ctx.fillStyle = '#f0d2a8'; ctx.fillRect(fx - u * 0.7, fy, u * 0.25, u * 0.3);
        ctx.fillStyle = '#7a1f1f'; ctx.fillRect(fx, fy + u * 0.25, u * 0.3, u * 0.1);     // blood
      }
      ctx.globalAlpha = 1;
    } else if (e.kind === 'naval') drawNavalBattle(e, x, y, lod, t, now);
  }
}

// ---------- flags ----------
function drawLabels() {
  const W = canvas.width, H = canvas.height, s = cam.scale;
  const fs = clamp(s * 2.2, 10, 18);
  ctx.textAlign = 'center'; ctx.font = `bold ${fs}px sans-serif`; ctx.lineJoin = 'round';
  // every nation gets a flag on each separate piece of its land, however small
  const shown = Settlers.owners();
  for (const g of state.nations) {
    if (g.tiles === 0) continue;
    for (const sp of g.spots || []) {
      if (shown !== state.owner && shown[sp.y * world.size + sp.x] < 0 && state.owner[sp.y * world.size + sp.x] >= 0) continue; // (its settlers are not there yet)
      const px = (sp.x + 0.5 - cam.x) * s + W / 2, py = (sp.y + 0.5 - cam.y) * s + H / 2;
      if (px < -80 || py < -80 || px > W + 80 || py > H + 80) continue;
      const z = clamp(Math.round(s * 3 / 15), 2, 3), fw = g.canvas.width * z, fh = g.canvas.height * z; // the pixel flag at a whole-number scale, with a dark frame
      const fx = Math.round(px - fw / 2), fy = Math.round(py - fh - 2);
      ctx.fillStyle = '#16110c'; ctx.fillRect(fx - z, fy - z, fw + 2 * z, fh + 2 * z);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(g.canvas, fx, fy, fw, fh); ctx.imageSmoothingEnabled = true;
      pixText(g.name, px, py + fs, fs, '#fff', true);
      if (g.rebel && s >= 1.6) pixText('rebels against ' + g.rebel.of.name, px, py + fs + 13, 10, '#ffb08a');
      const lord = state.vassals.get(g.id);
      if (lord && s >= 1.6) {
        const txt = 'colony of ' + state.nations[lord.lord].name;
        pixText(txt, px, py + fs + 13, 10, '#ffd88a');
      }
    }
  }
}

// The pictures of this file, painted again from what they are made of when the browser has thrown them away (heal.js)
Heal.module({
  probe(add) {
    if (fineGround.world === world) for (const b of fineGround.blocks) add(b.cv, 1, 1); if (terrainCache.all) add(terrainCache.all.cv, 1, 1); let n = 0;
    for (const ch of treeChunks.map.values()) { if (!ch.cv || !ch.n || !ch.px || n >= 60) continue; const dim = ch.cv.width; if (ch.dot === undefined || ch.px.c[ch.dot] >>> 24 < 250) ch.dot = ch.px.c.findIndex(v => v >>> 24 > 250); if (ch.dot >= 0) { add(ch.cv, ch.dot % dim, (ch.dot / dim) | 0); n++; } }
  },
  heal() {
    const fg = fineGround, n = world.size / FINE_BLOCK, S = FINE_BLOCK * FINE_K; if (fg.blocks && fg.img) fg.blocks.forEach((b, k) => b.c.putImageData(fg.img, -(k % n) * S, -((k / n) | 0) * S, (k % n) * S, ((k / n) | 0) * S, S, S));
    if (fg.rockCv && fg.rock) Heal.put(fg.rockCv, fg.rock); fg.loVer = -1; for (const l of [terrainCache.all, terrainCache.tint]) if (l) l.ctx.putImageData(l.img, 0, 0);
    for (const ch of treeChunks.map.values()) if (ch.px && ch.cv) forestShow(ch, ch.cv.width); forestVer++; // (the smallest woods look after themselves: `Heal.pixels`)
    stillLayers.clear(); stillSpare = null; pixTextCache.clear(); boomCache.clear();
  },
});
