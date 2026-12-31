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
  LEAF.olive = P('#4c5f44', '#617556', '#78896a', '#929f80', '#b2ba9b'); LEAF.mulberry = P('#2f6a2c', '#418336', '#579c42', '#76b652', '#9ccf6c');
  const CONE = { pine: P('#1f4530', '#2a583a', '#387046', '#4c8856'), spruce: P('#1b3c36', '#265048', '#34665a', '#497e6e'), cypress: P('#23482a', '#2f5c34', '#3e7340', '#548a50') };
  const BARK = hex('#5e4229');
  const PAINT = {
    cone(kind, sd, H, snow) { // conifers in tiers
      const w = H * 0.62 | 1, s = sheet(w + 4, H + 5, (w >> 1) + 2, H + 3), cx = s.ax, pal = CONE[kind], tiers = kind === 'cypress' ? 1 : 4 + (H > 22 ? 1 : 0);
      trunk(s, cx - 1, H - 2, s.ay, H > 20 ? 3 : 2, BARK);
      for (let y = 0; y < H; y++) {
        const u = y / H, tr = u * tiers, tf = tr - Math.floor(tr), hw = kind === 'cypress' ? Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.82) * H * 0.16 + 0.6 : (0.35 + 0.65 * tf) * (0.18 + u * 0.82) * w / 2 + 0.5;
        for (let x = Math.ceil(cx - hw); x <= cx + hw; x++) { const e = (x - cx) / hw, k = Math.max(0, Math.min(3, Math.floor(1.9 - e * 1.3 - tf * 0.9 + (h2(x, y, sd) - 0.4) * 1.5))); set(s, x, y + 1, snow && tf < 0.55 && h2(x, y >> 1, sd + 4) < 0.85 - Math.max(0, e) * 0.4 ? (e > 0.2 ? 0xd3e1ec : 0xf5f9fc) : pal[k]); }
      } return s;
    },
    dead(sd) { const s = sheet(16, 20, 8, 18); trunk(s, 7, 6, 18, 2, hex('#6d6258')); for (let q = 0; q < 5; q++) { const d = q & 1 ? 1 : -1, l = 3 + h2(sd, q) * 4, y = 12 - q * 2; for (let k = 0; k < l; k++) set(s, 7 + d * (k + 1), y - k * 0.8, hex('#7d7268')); } return s; },
    bush(sd, k = 'bush') { const r = 3 + h2(sd, 1) * 2, s = sheet(14, 10, 7, 8), f = [0, 0xd0405a, 0xf0d060, 0x6a4a9a][(h2(sd, 2) * 4) | 0]; crown(s, [[5, 5, r], [9, 5, r * 0.85], [7, 4, r]], LEAF[k], sd, f ? (x, y, q) => (q > 1 && h2(x, y, sd) < 0.1 ? f : 0) : null); return s; },
    rock(sd, base = 0x8d8a82) { const r = 2.5 + h2(sd, 1) * 4, s = sheet(16, 12, 8, 10); crown(s, [[8, 10 - r * 0.7, r], [8 + (h2(sd, 2) - 0.5) * 6, 10 - r * 0.45, r * 0.7]], [mul(base, 0.55), mul(base, 0.72), mul(base, 0.9), base, mul(base, 1.25)], sd); return s; },
    log(sd) { const s = sheet(16, 7, 8, 5); for (let x = 2; x < 14; x++) for (let y = 1; y < 5; y++) set(s, x, y, x > 11 ? (y === 2 || y === 3 ? 0xd9b07a : 0xb98a52) : y === 1 ? (h2(x, sd) < 0.4 ? 0x6f9a4a : 0x8a6644) : y === 4 ? 0x4a3220 : 0x6d4c30); return s; },
    stump(sd) { const s = sheet(8, 7, 4, 5); for (let x = 1; x < 7; x++) for (let y = 1; y < 6; y++) set(s, x, y, y < 3 ? (x === 3 && y === 1 ? 0xa87a48 : 0xd2a870) : x < 3 ? 0x8a6644 : 0x5e4229); return s; },
    char(sd) { const s = sheet(8, 8, 4, 6), h = 2 + (h2(sd, 1) * 4 | 0); for (let x = 2; x < 6; x++) for (let y = 6 - h; y < 7; y++) set(s, x, y, y === 6 - h ? 0x5a4a3e : x < 4 ? 0x3a302a : 0x241d19); return s; },
    burnt(sd) { const s = PAINT.dead(sd); for (let i = 0; i < s.c.length; i++) if (s.c[i]) s.c[i] = abgr(h2(i, sd) < 0.3 ? 0x3e352f : 0x2a2320); return s; },
    tuft(sd) { // tall grass, nettles or thistles, one closed clump
      const w = 6 + (h2(sd, 1) * 4 | 0), s = sheet(w + 4, 12, (w >> 1) + 2, 10), k = h2(sd, 2), c = k < 0.55 ? [0x4d7d38, 0x6b9c48, 0x92bd62] : [0x5b7a3a, 0x86984c, 0xb3b066], fl = k < 0.2 ? 0xe8dfe8 : k < 0.3 ? 0xb06ab0 : k > 0.85 ? 0xe6cf5a : 0;
      for (let q = 0; q < w; q++) { const e = 1 - Math.abs(q - (w - 1) / 2) / (w / 2), h = 2 + e * 4 + h2(sd, q, 3) * 2.5 | 0, lean = q < w * 0.3 ? -1 : q > w * 0.7 ? 1 : 0; for (let z = 0; z <= h; z++) set(s, q + 2 + (z > h * 0.6 ? lean : 0), 10 - z, z >= h - 1 ? c[2] : (q + z) % 3 ? c[1] : c[0]); if (fl && h2(sd, q, 4) < 0.3) set(s, q + 2 + lean, 9 - h, fl); }
      return s; },
    fern(sd) { const s = sheet(10, 7, 5, 6); for (let q = 0; q < 6; q++) { const d = (q - 2.5) / 2.5; for (let k = 0; k < 5; k++) set(s, 5 + d * k, 5 - k * (1 - Math.abs(d) * 0.6) + (k > 3 ? 1 : 0), k & 1 ? 0x4f8a3e : 0x6fa850); } return s; },
    shroom(sd) { const s = sheet(8, 5, 4, 4), c = h2(sd, 1) < 0.5 ? 0xc8402e : 0xa9743e; for (const [x, y] of [[2, 2], [5, 3]]) { set(s, x, y + 1, 0xefe6d2); set(s, x - 1, y, c); set(s, x, y, c); set(s, x + 1, y, c); set(s, x, y - 1, mul(c, 1.25)); } return s; },
    reed(sd) { const s = sheet(10, 11, 5, 10); for (let q = 0; q < 6; q++) { const x = 1 + q * 1.5, h = 5 + h2(sd, q) * 5; for (let k = 0; k < h; k++) set(s, x, 10 - k, k & 1 ? 0x7f9a48 : 0x5f7f3a); if (q & 1) { set(s, x, 10 - h, 0x6d4526); set(s, x, 11 - h, 0x6d4526); } } return s; },
    hay(sd) { // haycocks, tall stacks round a pole, long ricks; fresh ones are greenish, old ones grey
      const w = h2(sd, 1), z = 0.8 + h2(sd, 2) * 0.45, pal = [P('#a07a2c', '#b98f36', '#cfa744', '#e0bd58', '#f0d47a'), P('#8f7a30', '#a8923c', '#bfa94c', '#d2bf62', '#e4d483'), P('#8d7140', '#a4864e', '#b99b60', '#ccb078', '#dcc692')][(h2(sd, 3) * 3) | 0];
      if (w < 0.4) { const s = sheet(16, 14, 8, 12); crown(s, [[8, 12 - 4 * z, 4.4 * z], [8, 12 - 6.4 * z, 3 * z]], pal, sd); return s; }
      if (w < 0.7) { const s = sheet(16, 20, 8, 18), h = 7 + 4 * z; for (let y = 18 - h - 3; y < 18 - h + 1; y++) set(s, 8, y, 0x6b4b2c); crown(s, [[8, 18 - 4 * z, 4.6 * z], [8, 18 - h * 0.62, 3.7 * z], [8, 18 - h * 0.88, 2.2 * z]], pal, sd); return s; }
      const s = sheet(24, 14, 12, 12), l = 3 + z * 2; crown(s, [[12 - l, 12 - 3.6 * z, 3.8 * z], [12, 12 - 4 * z, 4.1 * z], [12 + l, 12 - 3.5 * z, 3.7 * z]], pal, sd); return s;
    },
    scare(sd) { const s = sheet(9, 12, 4, 11); for (let y = 3; y < 12; y++) set(s, 4, y, 0x6b4b2c); for (let x = 1; x < 8; x++) set(s, x, 5, 0x8a6a45); for (let y = 5; y < 9; y++) for (let x = 3; x < 6; x++) set(s, x, y, [0x9a3e34, 0x3f648c, 0x6f7a3a][sd % 3]); for (let x = 3; x < 6; x++) { set(s, x, 3, 0xd8b878); set(s, x, 2, 0xc9a040); } set(s, 4, 1, 0xc9a040); return s; },
  };
  // ---- trees in the six ages of their life ----
  // A number after the name is the age: 0 seedling, 1 sapling, 2 young, 3 grown, 4 mature, 5 ancient. Without one it is grown. Every kind has its
  // own habit: r = half the width of the crown at ages 2-5, tall = its height against its width, leg = how much trunk shows below it.
  const HABIT = {
    oak: { r: [6, 10, 13, 15], tall: [1.15, 0.92, 0.8, 0.72], leg: 0.45 }, beech: { r: [6, 9, 12, 13], tall: [1.35, 1.15, 1.05, 0.95], leg: 0.4, bark: '#8b8579' }, maple: { r: [5, 8, 10, 11], tall: [1.3, 1.1, 1, 0.95], leg: 0.45 },
    gold: { r: [4, 6, 8, 9], tall: [1.7, 1.45, 1.3, 1.2], leg: 0.5, bark: '#a59a80' }, birch: { r: [4, 6, 7, 8], tall: [1.8, 1.6, 1.5, 1.4], leg: 0.95, bark: '#c4beae' }, willow: { r: [6, 9, 11, 13], tall: [1, 0.85, 0.8, 0.75], leg: 0.5 },
    apple: { r: [5, 7, 8, 9], tall: [1, 0.85, 0.78, 0.72], leg: 0.55 }, cherry: { r: [5, 7, 8, 9], tall: [1.05, 0.9, 0.85, 0.8], leg: 0.5, bark: '#6a4038' }, olive: { r: [4, 6, 7, 8], tall: [1, 0.82, 0.74, 0.7], leg: 0.65, bark: '#7d7362' }, mulberry: { r: [5, 6, 8, 9], tall: [1, 0.9, 0.85, 0.8], leg: 0.6 }, dry: { r: [5, 7, 9, 11], tall: [0.8, 0.55, 0.45, 0.4], leg: 1.1, bark: '#7a6247' }, poplar: { r: [3, 4, 5, 5], tall: [2.4, 2.9, 3, 3], leg: 0.8 },
  };
  LEAF.poplar = LEAF.beech;
  const NEEDLE = { pine: [7, 12, 18, 25, 32, 33], spruce: [6, 12, 19, 26, 33, 36], cypress: [6, 11, 17, 23, 27, 29] };
  const tint = (pal, k) => pal.map(c => mul(c, k));
  function limb(s, x, y, dx, dy, n, c) { for (let k = 0; k <= n; k++) { set(s, x + dx * k, y + dy * k, c); if (k < n * 0.5) set(s, x + dx * k + 1, y + dy * k, mul(c, 0.8)); } }
  function shoot(k, sd, age, needles) { // a seedling (a few leaves on a stem) or a sapling (a thin rod with tufts)
    const r = (q, n) => h2(sd, q, n), pal = needles ? CONE[k] : LEAF[k], n = pal.length - 1, h = age ? 9 + (r(1, 1) * 4 | 0) : 4 + (r(1, 1) * 2 | 0), s = sheet(13, h + 5, 6, h + 3), stem = needles ? 0x6b5236 : k === 'birch' ? 0xcfc8b8 : 0x7a6a3e;
    for (let y = 0; y < h; y++) set(s, 6 + (age && y > h * 0.6 ? (r(1, 2) < 0.5 ? 1 : 0) : 0), h + 3 - y, stem);
    if (needles) { for (let y = 0; y <= h; y++) { const w = Math.round((h - y) * (age ? 0.36 : 0.5) + (y & 1 ? 0 : 0.7)); for (let x = -w; x <= w; x++) if (Math.abs(x) < 2 || (x + y) & 1 || r(x + 9, y) < 0.5) set(s, 6 + x, h + 2 - y, pal[x < 0 ? n - (y & 1) : 1]); } set(s, 6, 1, pal[n]); return s; }
    if (!age) { for (let q = 0; q < 5; q++) { const d = q & 1 ? 1 : -1, y = h + 2 - (q >> 1) * 2 - 1; set(s, 6 + d, y, pal[n - 1]); set(s, 6 + d * 2, y - (r(q, 3) < 0.5 ? 1 : 0), pal[q & 2 ? n : n - 2]); } set(s, 6, 3, pal[n]); set(s, 6, 2, pal[n]); return s; }
    const tufts = k === 'poplar' ? [[6, 3, 2], [6, 6, 2.2], [6, 9, 2]] : [[6, 4, 2.8], [4, 6, 2.1], [9, 6, 2.2], [6, 8, 1.8]]; crown(s, tufts, tint(pal, 1.08), sd); return s;
  }
  function leafy(k, sd, age) {
    if (age < 2) return shoot(k, sd, age); const H = HABIT[k], a = age - 2, r = (q, n) => h2(sd, q, n), R = H.r[a] + (r(0, 1) * 2 - 0.6), rx = R, ry = R * H.tall[a], leg = Math.max(3, Math.round(R * H.leg * (age === 2 ? 1.1 : 1))), w = Math.ceil(rx) * 2 + 9, h = Math.ceil(ry * 2 + leg) + 9, s = sheet(w, h, w >> 1, h - 3), cx = s.ax, cy = s.ay - leg - ry * 0.78, bark = H.bark ? hex(H.bark) : BARK, th = age === 5 ? (R > 9 ? 6 : 4) : age === 4 ? (R > 9 ? 4 : 3) : age === 3 && R > 7 ? 3 : 2;
    let pal = LEAF[k]; pal = age === 2 ? tint(pal, 1.09) : age === 5 ? tint(pal, 0.9) : pal; const small = Math.min(rx, ry), bl = [], n = age === 2 ? 4 : age === 3 ? 6 : 8;
    if (ry > rx * 1.25) for (let q = 0, m = Math.ceil(ry / rx * 2.2); q <= m; q++) { const u = q / m; bl.push([cx + (r(q, 4) - 0.5) * rx * 0.5, cy - ry + rx * 0.7 + u * (2 * ry - rx * 1.4), rx * (0.62 + Math.sin(u * 2.6 + 0.3) * 0.34)]); } // tall and slender
    else { if (age < 5) bl.push([cx, cy, small * 0.82]); for (let q = 0; q < n; q++) { const g = q / n * 6.283 + r(q, 2) * 0.8; if (age === 5 && r(q, 5) < 0.2) continue; const z = small * (age === 5 ? 0.36 : 0.44) + r(q, 3) * small * 0.18; bl.push([cx + Math.cos(g) * (rx - z), cy + Math.sin(g) * (ry - z) * 0.92, z]); } if (age > 3) for (let q = 0; q < 3; q++) bl.push([cx + (q - 1) * rx * 0.42, cy - ry * 0.12 + r(q, 6) * 2, small * 0.5]); }
    const top = Math.round(cy); const pale = k === 'birch'; trunk(s, cx - (th >> 1), top, s.ay, pale ? Math.min(th, 4) : th, bark, pale ? 0 : age > 3 ? 2 : 1); // (a birch stands straight and slender: its white foot must not spread, or it looks like a thorn)
    if (age > 2 && !pale) for (const d of [-1, 1]) limb(s, cx, s.ay - leg * 0.55, d * 0.8, -0.8, R * 0.55, bark); // it forks into the crown
    if (pale) { // dark scars all the way up, and the old bark at the foot is black and cracked
      const l = cx - (th >> 1), w = Math.min(th, 4); for (let y = top; y < s.ay - 1; y += 3) { const q = r(y, 15) * w | 0; set(s, l + q, y, 0x4a4640); if (w > 2 && r(y, 16) < 0.5) set(s, l + (q + 1) % w, y, 0x6a645a); }
      for (let x = 0; x < w; x++) for (let y = 0; y < (age > 3 ? 3 : 2); y++) if (y < 1 || r(x + y * 5, 17) < 0.55) set(s, l + x, s.ay - y, x < w - 1 ? 0x6b6358 : 0x4a443c); set(s, l - 1, s.ay, 0x6b6358); set(s, l + w, s.ay, 0x4a443c);
    }
    crown(s, bl, pal, sd, k === 'apple' && age > 2 ? (x, y, q) => (q > 0 && h2(x, y, sd + 3) < 0.07 ? 0xd23c30 : 0) : null);
    if (k === 'willow' && age > 2) for (let x = Math.ceil(cx - rx); x < cx + rx; x++) { const e = Math.abs(x - cx) / rx, y0 = ry * 0.7 * Math.sqrt(1 - e * e), l = (0.45 + Math.sin(e * 2.6) * 0.5) * (s.ay - cy) * (0.45 + r(x >> 1, 7) * 0.45 + r(x, 14) * 0.15) - y0; if (e < 0.18) continue; for (let y = 0; y < l; y++) set(s, x, cy + y0 + y, pal[(x & 1) + (y < 4 ? 2 : 1)]); }
    if (age === 5) { // dead boughs reach out of the thin crown, the trunk is hollow
      const old = pale ? 0x8f887a : mul(bark, 1.12); for (let q = 0; q < 1 + r(3, 8) * 2.4; q++) { const d = r(q, 12) < 0.5 ? -1 : 1, l = small * (0.45 + r(q, 8) * 0.5), up = r(q, 9); limb(s, cx + d * rx * (0.15 + r(q, 13) * 0.45), cy - ry * (0.55 - up * 0.3), d * (0.9 - up * 0.7), -0.35 - up * 0.5, l, old); } for (let y = 0; y < Math.min(5, leg - 1); y++) set(s, cx + (y & 1 && th > 4 ? 1 : 0), s.ay - 2 - y, 0x2a1e16); if (th > 4) set(s, cx + 1, s.ay - 4, 0x2a1e16);
      for (let q = 0; q < 4; q++) set(s, cx - (th >> 1) + r(q, 10) * th, s.ay - 1 - r(q, 11) * leg, 0x6f8f4a);
    }
    return s;
  }
  function needled(k, sd, age, snow) {
    if (age < 2) { const s = shoot(k, sd, age, true); if (snow) for (let q = 0; q < s.c.length; q++) if (s.c[q] && h2(q, sd) < 0.3) s.c[q] = abgr(0xf5f9fc); return s; }
    const r = (q, n) => h2(sd, q, n), H = NEEDLE[k][age] + (r(0, 1) * 3 | 0), pal = tint(CONE[k], age === 2 ? 1.1 : age === 5 ? 0.92 : 1), red = 0x9a5c38;
    if (k !== 'pine' || age < 4) { const s = PAINT.cone(k, sd, H, snow); if (age === 2) for (let q = 0; q < s.c.length; q++) if (s.c[q]) { const c = s.c[q]; s.c[q] = (0xff000000 | Math.min(255, ((c >>> 16) & 255) * 1.08) << 16 | Math.min(255, ((c >>> 8) & 255) * 1.12) << 8 | Math.min(255, (c & 255) * 1.12)) >>> 0; }
      if (age === 5) { for (let y = 5; y < H; y++) for (let x = 0; x < s.w; x++) { const i = y * s.w + x; if (s.c[i] && Math.abs(x - s.ax) > 1 && r((y / 3 | 0) * 31 + (x < s.ax ? 0 : 1), 5) < 0.24) s.c[i] = 0; } for (let y = 0; y < H * 0.9; y++) if (!s.c[y * s.w + s.ax]) set(s, s.ax, y, 0x7d6e5e); for (let q = 0; q < 14; q++) { const x = r(q, 6) * s.w | 0, y = (0.35 + r(q, 7) * 0.6) * H | 0; if (s.c[y * s.w + x]) { set(s, x, y, 0x9db08a); set(s, x, y + 1, 0x8a9c78); } } if (k !== 'cypress') for (let q = 0; q < 4; q++) set(s, s.ax, q, 0x8a7a68); } return s; }
    // an old pine: a tall reddish trunk, the crown in cushions at the top; the oldest flat and broken
    const w = age === 5 ? 27 : 21, s = sheet(w, H + 9, w >> 1, H + 6), cx = s.ax, P5 = [pal[0], pal[0], pal[1], pal[2], pal[3]], bl = age === 5 ? [[cx - 7, 11, 5], [cx + 6, 9, 5.5], [cx, 7, 4.5], [cx + 9, 16, 3.6], [cx - 9, 18, 3]] : [[cx, 8, 4.8], [cx - 4, 12, 5], [cx + 4, 13, 5.4], [cx - 1, 17, 5], [cx + 6, 19, 3.4], [cx - 6, 20, 3.2]]; // (three rows of air above the crown, or it looks cut off)
    trunk(s, cx - 1, 5, s.ay, 3, red); for (let y = s.ay - 7; y < s.ay; y++) { set(s, cx - 1, y, 0x7a5236); set(s, cx, y, 0x6a452e); } for (const [x, y] of bl) { const d = Math.sign(x - cx) || 1; for (let q = 0; q < Math.abs(x - cx); q++) set(s, cx + d * q, y + 4 - q * 0.4, red); } crown(s, bl, P5, sd);
    if (age === 5) for (const [d, y] of [[1, H * 0.62], [-1, H * 0.72]]) limb(s, cx, y, d, -0.25, 5, 0x8a7058); return s;
  }
  function palm(sd, age) { // first a fan on the ground, then the trunk pushes it up; an old one keeps a skirt of dry leaves
    const H = [0, 2, 8, 16, 21, 24][age] + (age ? h2(sd, 1) * 4 | 0 : 0), L = [5, 7, 8, 9, 10, 9][age], s = sheet(28, H + 13, 14, H + 10), lean = (h2(sd, 2) - 0.5) * H * 0.4, G = P('#3a6f2e', '#4f8a38', '#6aa547', '#8abf5c'); let tx = 14;
    for (let y = 0; y <= H; y++) { const u = y / (H || 1); tx = 14 + lean * u * u; if (!H) break; set(s, tx, s.ay - y, y % 3 ? 0x9a7448 : 0x7a5834); set(s, tx + 1, s.ay - y, 0x6d4e2e); if (y < 2 && age > 2) { set(s, tx - 1, s.ay - y, 0x8a6a40); set(s, tx + 2, s.ay - y, 0x5d4226); } }
    const ty = s.ay - H; if (age === 5) for (let q = 0; q < 7; q++) for (let k = 1; k < 7; k++) set(s, tx - 3 + q, ty + k + (q & 1), k & 1 ? 0xa98a52 : 0x8a6c3c);
    for (let q = 0; q < (age ? 8 : 5); q++) { const a = q / (age ? 8 : 5) * 6.283 + h2(sd, q), l = L + h2(sd, q, 1) * 3; for (let k = 0; k < l; k++) { const u = k / l, up = age < 2 ? 5 : 3, x = tx + Math.cos(a) * k * (age < 2 ? 0.7 : 1), y = ty + Math.sin(a) * k * 0.45 - Math.sin(u * 2.4) * up + u * u * 5 * (age < 2 ? 0.4 : 1); const g = G[Math.min(3, (Math.sin(a) < 0 ? 0 : 1) + (u < 0.6 ? 2 : 1))]; set(s, x, y, g); if (age) set(s, x, y + 1, G[0]); if (k > 2 && k % 2 && age > 1) set(s, x + 1, y + 2, G[1]); } }
    if (age > 2) { set(s, tx, ty + 1, 0x8a5a2c); set(s, tx + 1, ty + 2, 0x8a5a2c); } return s;
  }
  function cactus(sd, age) { // a ball, a post, then one arm after the other, in the end in flower
    const h = [2, 4, 7, 10, 13, 16][age] + (h2(sd, 1) * 2 | 0), s = sheet(16, h + 5, 8, h + 3), g = [0x3f7a48, 0x57965a, 0x6fae68], fat = age > 3 ? 3 : 2, put = (x, y, c) => set(s, x, s.ay - y, c);
    if (age < 2) { crown(s, [[8, s.ay - h * 0.4, 2 + age * 0.8], [8, s.ay - h * 0.7, 1.4 + age * 0.7]], [g[0], g[0], g[1], g[2], g[2]], sd); return s; }
    for (let y = 0; y < h; y++) for (let k = 0; k < fat; k++) put(7 + k, y, k === 0 ? g[y % 3 ? 1 : 2] : k === fat - 1 ? g[0] : g[1]); const arms = [0, 0, 1, 2, 3, 4][age];
    for (let q = 0; q < arms; q++) { const d = q & 1 ? 1 : -1, y = Math.round(h * (0.3 + 0.13 * q + h2(sd, q, 2) * 0.08)), l = 3 + (h2(sd, q, 3) * age * 0.7 | 0), o = d < 0 ? 7 : 6 + fat, far = 3 + (q >> 1); for (let k = 1; k <= far; k++) put(o + d * k, y, g[0]); for (let k = 0; k < l; k++) { put(o + d * far, y + k, g[1]); if (age > 3) put(o + d * far + 1, y + k, g[0]); } if (age > 4) put(o + d * far, y + l, 0xe86a7a); }
    if (age > 3) { put(8, h, 0xe86a7a); put(7, h, 0xf0b0a0); } return s;
  }
  function snag(sd) { // a dead conifer: a grey pole with the stumps of its boughs
    const H = 20 + (h2(sd, 1) * 9 | 0), s = sheet(15, H + 5, 7, H + 3); trunk(s, 7, 3, s.ay, 2, 0x82776a); set(s, 7, 2, 0x958a7c); for (let y = 6; y < H - 3; y += 2) { const d = (y >> 1) & 1 ? 1 : -1, l = 1 + h2(sd, y) * (y / H) * 6; for (let k = 1; k <= l; k++) set(s, 7 + (d > 0 ? 1 : 0) + d * k, y + k * 0.5, k & 1 ? 0x8f8374 : 0x73685c); } return s;
  }
  function make(kind, v) {
    const sd = v * 17 + 5, last = kind.charCodeAt(kind.length - 1) - 48, aged = last >= 0 && last < 6, k = aged ? kind.slice(0, -1) : kind, age = aged ? last : v % 3 ? 3 : 4;
    if (HABIT[k]) return leafy(k, sd, age); if (NEEDLE[k]) return needled(k, sd, age); if (k === 'snowspruce') return needled('spruce', sd, age, true); if (k === 'palm') return palm(sd, age); if (k === 'cactus') return cactus(sd, age);
    return k === 'snag' ? snag(sd) : k === 'sandrock' ? PAINT.rock(sd, 0xc09a66) : k === 'snowrock' ? PAINT.rock(sd, 0xc4ced6) : PAINT[k](sd);
  }
  function get(kind, seed) { const v = (h2(seed | 0, 77) * VAR) | 0, key = kind + '_' + v; let s = cache.get(key); if (!s) { s = make(kind, v); s.shadow = Math.min(9, s.w * 0.34); Morph.order(s); cache.set(key, s); } return s; }
  function put(kind, seed, x, y) { const s = get(kind, seed); stamp(s, x, y, 0, h2(seed | 0, 78) < 0.5 && kind !== 'log'); return s; }
  // What comes up where nobody keeps the ground free any more: at first seedlings, then the trees of the place (kind) in their young years.
  // d = how long this spot has been left, 0-1
  const young = (kind, d) => { if (!kind || !/^[a-z]+[0-5]$/.test(kind)) return kind === 'rock' || kind === 'stump' || kind === 'log' ? null : kind === 'bush' && d < 0.12 ? 'fern' : kind; const top = Math.floor(d * 7); return kind.charCodeAt(kind.length - 1) - 48 > top ? kind.slice(0, -1) + top : kind; };
  // The mean colour of a kind of tree and how much of the ground it hides (art pixels): for pictures in which no single tree can be seen
  const means = new Map();
  function mean(kind) { let m = means.get(kind); if (!m) { let r = 0, g = 0, b = 0, n = 0; for (let v = 0; v < 4; v++) for (const c of get(kind, v).c) if (c) { r += c & 255; g += (c >>> 8) & 255; b += (c >>> 16) & 255; n++; } means.set(kind, m = [r / n * 0.93, g / n * 0.93, b / n * 0.93, n / 4]); } return m; } // (0.93: the dark outline)
  return { put, get, young, mean };
})();
