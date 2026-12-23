// ---------- Flora: painted trees, bushes, rocks and small plants for the town view (LOD 5) ----------
// Every kind is painted by code into small pixel pictures (a few variants each), shaded from the upper left, and stamped into
// the ground chunks by Pix3D. Render-only.
const Flora = (() => {
  const { h2, hex, mul, stamp } = Pix3D, cache = new Map(), VAR = 6;
  const abgr = (c) => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0;
  function sheet(w, h, ax, ay) { return { w, h, ax, ay, c: new Uint32Array(w * h) }; }
  const set = (s, x, y, c) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < s.w && y < s.h) s.c[y * s.w + x] = abgr(c); };
  // a leafy crown of overlapping balls; pal = 5 colours dark to light, extra(x, y) may return another colour (fruit, blossom)
  function crown(s, blobs, pal, sd, extra) {
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      let best = -1, li = 0;
      for (const [bx, by, r] of blobs) { const dx = x + 0.5 - bx, dy = y + 0.5 - by, q = r * r - dx * dx - dy * dy * 1.15; if (q <= 0) continue; const z = Math.sqrt(q) - by * 0.12; if (z > best) { best = z; li = (-dx * 0.5 - dy * 0.75 + Math.sqrt(q) * 0.45) / r; } }
      if (best < 0) continue;
      const k = Math.max(0, Math.min(4, Math.floor(2.1 + li * 2.1 + (h2(x >> 1, y >> 1, sd) - 0.5) * 1.8)));
      set(s, x, y, (extra && extra(x, y, k)) || pal[k]);
    }
  }
  // a trunk that widens at its foot and ends in a few roots (toes of uneven length, not a flat edge)
  const trunk = (s, x, y0, y1, w, c, root = 1) => {
    for (let y = y0; y <= y1; y++) { const e = root && y >= y1 - 2 ? (y === y1 - 2 ? 0 : root) : 0; for (let k = -e; k < w + e; k++) set(s, x + k, y, k <= 0 ? mul(c, 1.25) : k >= w - 1 ? mul(c, 0.75) : c); if (root && y === y1 - 2) set(s, x - 1, y, mul(c, 1.1)); }
    if (root) { set(s, x - root - 1, y1, mul(c, 1.05)); set(s, x + w + root, y1, mul(c, 0.68)); if (w > 2) { set(s, x - root - 2, y1 + 1, mul(c, 0.95)); set(s, x + (w >> 1), y1 + 1, mul(c, 0.85)); set(s, x + w + root + 1, y1 + 1, mul(c, 0.62)); } else set(s, x, y1 + 1, mul(c, 0.85)); }
  };
  const P = (...a) => a.map(hex);
  const LEAF = { oak: P('#2c5a2a', '#3a7032', '#4b873b', '#62a049', '#83ba5c'), beech: P('#3b6424', '#4e7c2c', '#649538', '#80ae49', '#a4c865'), maple: P('#7d2d1c', '#a03e20', '#c05528', '#d97a35', '#eea353'), gold: P('#8a6416', '#aa8020', '#c89c2c', '#e0b93f', '#f3d568'), birch: P('#54802e', '#6d993a', '#87b04a', '#a4c65f', '#c4db82'), willow: P('#48702f', '#5f893b', '#78a14a', '#94b85f', '#b4ce7f'), apple: P('#2f6330', '#407b38', '#549243', '#6fab52', '#92c56c'), cherry: P('#a85f7c', '#c67c98', '#dd9bb2', '#eebbcb', '#fadbe3'), bush: P('#31602c', '#417737', '#558e43', '#6fa654', '#90be6c'), dry: P('#77713a', '#8c8646', '#a39b54', '#b9b067', '#cfc680') };
  const CONE = { pine: P('#1f4530', '#2a583a', '#387046', '#4c8856'), spruce: P('#1b3c36', '#265048', '#34665a', '#497e6e'), cypress: P('#23482a', '#2f5c34', '#3e7340', '#548a50') };
  const BARK = hex('#5e4229');
  const PAINT = {
    round(kind, sd, R) { // broad-leaved trees
      const s = sheet(2 * R + 6, 2 * R + 10, R + 3, 2 * R + 8), cx = R + 3, cy = R + 1, bl = [[cx, cy, R * 0.8]], pal = LEAF[kind];
      for (let q = 0; q < 6; q++) { const a = q / 6 * 6.283 + h2(sd, q) * 0.8; bl.push([cx + Math.cos(a) * R * 0.48, cy + Math.sin(a) * R * 0.4, R * (0.45 + h2(sd, q, 1) * 0.17)]); }
      trunk(s, cx - 1, cy + (R >> 1), s.ay, R > 8 ? 3 : 2, kind === 'birch' ? 0xd9d5c8 : BARK);
      if (kind === 'birch') for (let y = cy + (R >> 1); y < s.ay; y += 3) set(s, cx, y, 0x4a4640);
      crown(s, bl, pal, sd, kind === 'apple' ? (x, y, k) => (k > 0 && h2(x, y, sd + 3) < 0.07 ? 0xd23c30 : 0) : null); return s;
    },
    cone(kind, sd, H, snow) { // conifers in tiers
      const w = H * 0.62 | 1, s = sheet(w + 4, H + 5, (w >> 1) + 2, H + 3), cx = s.ax, pal = CONE[kind], tiers = kind === 'cypress' ? 1 : 4 + (H > 22 ? 1 : 0);
      trunk(s, cx - 1, H - 2, s.ay, H > 20 ? 3 : 2, BARK);
      for (let y = 0; y < H; y++) {
        const u = y / H, tr = u * tiers, tf = tr - Math.floor(tr), hw = kind === 'cypress' ? Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.82) * H * 0.16 + 0.6 : (0.35 + 0.65 * tf) * (0.18 + u * 0.82) * w / 2 + 0.5;
        for (let x = Math.ceil(cx - hw); x <= cx + hw; x++) { const e = (x - cx) / hw, k = Math.max(0, Math.min(3, Math.floor(1.9 - e * 1.3 - tf * 0.9 + (h2(x, y, sd) - 0.4) * 1.5))); set(s, x, y + 1, snow && tf < 0.55 && h2(x, y >> 1, sd + 4) < 0.85 - Math.max(0, e) * 0.4 ? (e > 0.2 ? 0xd3e1ec : 0xf5f9fc) : pal[k]); }
      } return s;
    },
    palm(sd) {
      const H = 17 + (h2(sd, 1) * 7 | 0), s = sheet(26, H + 10, 13, H + 8), lean = (h2(sd, 2) - 0.5) * 7; let tx = 13;
      for (let y = 0; y <= H; y++) { const u = y / H; tx = 13 + lean * u * u; set(s, tx, s.ay - y, y % 3 ? 0x9a7448 : 0x7a5834); set(s, tx + 1, s.ay - y, 0x6d4e2e); if (y < 2) { set(s, tx - 1, s.ay - y, 0x8a6a40); set(s, tx + 2, s.ay - y, 0x5d4226); } }
      const ty = s.ay - H, G = P('#3a6f2e', '#4f8a38', '#6aa547', '#8abf5c');
      for (let q = 0; q < 8; q++) { const a = q / 8 * 6.283 + h2(sd, q), l = 8 + h2(sd, q, 1) * 3; for (let k = 0; k < l; k++) { const u = k / l, x = tx + Math.cos(a) * k, y = ty + Math.sin(a) * k * 0.45 - Math.sin(u * 2.4) * 3 + u * u * 5; const g = G[Math.min(3, (Math.sin(a) < 0 ? 0 : 1) + (u < 0.6 ? 2 : 1))]; set(s, x, y, g); set(s, x, y + 1, G[0]); if (k > 2 && k % 2) set(s, x + 1, y + 2, G[1]); } }
      set(s, tx, ty + 1, 0x8a5a2c); set(s, tx + 1, ty + 2, 0x8a5a2c); return s;
    },
    willow(sd, R = 10) { const s = PAINT.round('willow', sd, R), G = LEAF.willow; for (let x = 3; x < s.w - 3; x++) { const l = 6 + h2(x, sd) * 9; if (Math.abs(x - s.ax) < 3) continue; for (let y = 0; y < l; y++) set(s, x, R + 1 + y, G[(x & 1) + (y < 4 ? 2 : 1)]); } return s; },
    poplar(sd) { const s = sheet(11, 30, 5, 28); trunk(s, 4, 20, 28, 2, BARK); crown(s, [[5, 6, 3.4], [5, 11, 4.4], [5, 16, 4.6], [5, 21, 4]], LEAF.beech, sd); return s; },
    dead(sd) { const s = sheet(16, 20, 8, 18); trunk(s, 7, 6, 18, 2, hex('#6d6258')); for (let q = 0; q < 5; q++) { const d = q & 1 ? 1 : -1, l = 3 + h2(sd, q) * 4, y = 12 - q * 2; for (let k = 0; k < l; k++) set(s, 7 + d * (k + 1), y - k * 0.8, hex('#7d7268')); } return s; },
    bush(sd, k = 'bush') { const r = 3 + h2(sd, 1) * 2, s = sheet(14, 10, 7, 8), f = [0, 0xd0405a, 0xf0d060, 0x6a4a9a][(h2(sd, 2) * 4) | 0]; crown(s, [[5, 5, r], [9, 5, r * 0.85], [7, 4, r]], LEAF[k], sd, f ? (x, y, q) => (q > 1 && h2(x, y, sd) < 0.1 ? f : 0) : null); return s; },
    cactus(sd) { const s = sheet(12, 16, 6, 14), h = 8 + (h2(sd, 1) * 5 | 0), g = [0x3f7a48, 0x57965a]; for (let y = 0; y < h; y++) { set(s, 5, 14 - y, g[1]); set(s, 6, 14 - y, g[0]); } for (const [d, a] of [[-1, 4], [1, 6]]) if (h2(sd, d) < 0.8) { for (let k = 1; k < 4; k++) set(s, 5.5 + d * k, 14 - a, g[0]); for (let k = 0; k < 4; k++) set(s, 5.5 + d * 3, 14 - a - k, g[1]); } return s; },
    rock(sd, base = 0x8d8a82) { const r = 2.5 + h2(sd, 1) * 4, s = sheet(16, 12, 8, 10); crown(s, [[8, 10 - r * 0.7, r], [8 + (h2(sd, 2) - 0.5) * 6, 10 - r * 0.45, r * 0.7]], [mul(base, 0.55), mul(base, 0.72), mul(base, 0.9), base, mul(base, 1.25)], sd); return s; },
    log(sd) { const s = sheet(16, 7, 8, 5); for (let x = 2; x < 14; x++) for (let y = 1; y < 5; y++) set(s, x, y, x > 11 ? (y === 2 || y === 3 ? 0xd9b07a : 0xb98a52) : y === 1 ? (h2(x, sd) < 0.4 ? 0x6f9a4a : 0x8a6644) : y === 4 ? 0x4a3220 : 0x6d4c30); return s; },
    stump(sd) { const s = sheet(8, 7, 4, 5); for (let x = 1; x < 7; x++) for (let y = 1; y < 6; y++) set(s, x, y, y < 3 ? (x === 3 && y === 1 ? 0xa87a48 : 0xd2a870) : x < 3 ? 0x8a6644 : 0x5e4229); return s; },
    char(sd) { const s = sheet(8, 8, 4, 6), h = 2 + (h2(sd, 1) * 4 | 0); for (let x = 2; x < 6; x++) for (let y = 6 - h; y < 7; y++) set(s, x, y, y === 6 - h ? 0x5a4a3e : x < 4 ? 0x3a302a : 0x241d19); return s; },
    burnt(sd) { const s = PAINT.dead(sd); for (let i = 0; i < s.c.length; i++) if (s.c[i]) s.c[i] = abgr(h2(i, sd) < 0.3 ? 0x3e352f : 0x2a2320); return s; },
    fern(sd) { const s = sheet(10, 7, 5, 6); for (let q = 0; q < 6; q++) { const d = (q - 2.5) / 2.5; for (let k = 0; k < 5; k++) set(s, 5 + d * k, 5 - k * (1 - Math.abs(d) * 0.6) + (k > 3 ? 1 : 0), k & 1 ? 0x4f8a3e : 0x6fa850); } return s; },
    shroom(sd) { const s = sheet(8, 5, 4, 4), c = h2(sd, 1) < 0.5 ? 0xc8402e : 0xa9743e; for (const [x, y] of [[2, 2], [5, 3]]) { set(s, x, y + 1, 0xefe6d2); set(s, x - 1, y, c); set(s, x, y, c); set(s, x + 1, y, c); set(s, x, y - 1, mul(c, 1.25)); } return s; },
    reed(sd) { const s = sheet(10, 11, 5, 10); for (let q = 0; q < 6; q++) { const x = 1 + q * 1.5, h = 5 + h2(sd, q) * 5; for (let k = 0; k < h; k++) set(s, x, 10 - k, k & 1 ? 0x7f9a48 : 0x5f7f3a); if (q & 1) { set(s, x, 10 - h, 0x6d4526); set(s, x, 11 - h, 0x6d4526); } } return s; },
    hay(sd) { const s = sheet(13, 11, 6, 9); crown(s, [[6, 6, 4.6], [6, 4, 3.4]], P('#a07a2c', '#b98f36', '#cfa744', '#e0bd58', '#f0d47a'), sd); return s; },
    scare(sd) { const s = sheet(9, 12, 4, 11); for (let y = 3; y < 12; y++) set(s, 4, y, 0x6b4b2c); for (let x = 1; x < 8; x++) set(s, x, 5, 0x8a6a45); for (let y = 5; y < 9; y++) for (let x = 3; x < 6; x++) set(s, x, y, [0x9a3e34, 0x3f648c, 0x6f7a3a][sd % 3]); for (let x = 3; x < 6; x++) { set(s, x, 3, 0xd8b878); set(s, x, 2, 0xc9a040); } set(s, 4, 1, 0xc9a040); return s; },
  };
  // An age may follow the name of a tree (oak0 sapling, oak1 young, oak2 grown, oak3 old): it sets the size. Without one it is about grown.
  const SIZE = { oak: [5, 8, 10, 13], beech: [5, 8, 10, 12], maple: [5, 7, 9, 11], gold: [4, 6, 8, 9], birch: [4, 6, 7, 8], apple: [4, 6, 7, 8], cherry: [4, 6, 7, 8], dry: [4, 6, 7, 9], willow: [6, 8, 10, 12], pine: [11, 18, 24, 30], spruce: [11, 18, 25, 32], snowspruce: [10, 16, 23, 28], cypress: [12, 18, 23, 26] };
  function make(kind, v) {
    const sd = v * 17 + 5, big = v % 3, age = kind.charCodeAt(kind.length - 1) - 48;
    if (age >= 0 && age < 4) { const k = kind.slice(0, -1), z = SIZE[k][age] + (age && v & 1 ? (SIZE[k][0] > 9 ? 2 : 1) : 0); return k === 'pine' || k === 'spruce' || k === 'cypress' ? PAINT.cone(k, sd, z) : k === 'snowspruce' ? PAINT.cone('spruce', sd, z, true) : k === 'willow' && age > 1 ? PAINT.willow(sd, z) : PAINT.round(k, sd, z); }
    switch (kind) {
      case 'oak': case 'beech': case 'maple': case 'gold': return PAINT.round(kind, sd, 9 + big);
      case 'birch': return PAINT.round('birch', sd, 6 + big);
      case 'apple': case 'cherry': return PAINT.round(kind, sd, 7 + (big > 1 ? 1 : 0));
      case 'dry': return PAINT.round('dry', sd, 6 + big);
      case 'pine': return PAINT.cone('pine', sd, 20 + big * 4);
      case 'spruce': return PAINT.cone('spruce', sd, 21 + big * 4);
      case 'snowspruce': return PAINT.cone('spruce', sd, 20 + big * 4, true);
      case 'cypress': return PAINT.cone('cypress', sd, 22 + big * 2);
      case 'sandrock': return PAINT.rock(sd, 0xc09a66);
      case 'snowrock': return PAINT.rock(sd, 0xc4ced6);
      default: return PAINT[kind](sd);
    }
  }
  function get(kind, seed) { const v = (h2(seed | 0, 77) * VAR) | 0, key = kind + v; let s = cache.get(key); if (!s) { s = make(kind, v); s.shadow = Math.min(9, s.w * 0.34); cache.set(key, s); } return s; }
  function put(kind, seed, x, y) { const s = get(kind, seed); stamp(s, x, y, 0, h2(seed | 0, 78) < 0.5 && kind !== 'log'); return s; }
  return { put, get };
})();
