// ---------- TownModels: more public buildings for the towns and villages (render-only) ----------
// townplan.js holds the older models and the tools they are made with; this file adds those every town may have (a bakery, a school, a tannery...) and
// those that belong to one kind of country (a caravanserai in the desert, a mead hall in the snow...). One line of the table:
//   kind: [width, depth, smallest town, height of its shadow, draw(f, e, n)]   f = frame (local +y = front), e = style of the town, n = nation
// Use only functions of Pix3D and the tools: building sites, ruins and heaps are made from the same drawing (homes.js).
const TownModels = (tools) => {
  const { h2, mul, mix, box, gable, gableY, hip, drum, dome, pt, line, dot, poly, MAT } = Pix3D;
  const { W, R, roofOf, parapet, crenels, chimney, pole, awning, stoneW, columns, spire, clock, crates, PLANK } = tools;
  const wallOf = (e, w, o) => W(Object.assign({ k: e.walls[0], base: e.baseC[0], trim: e.trimC[0], w, seed: 7 }, o)); // walls as the houses of the place have them
  // A house block with a saddle roof along x (hall) or toward the front (hallY); in the desert a flat roof with a parapet
  const flatTop = (f, e, x0, y0, x1, y1, h) => { const c = e.baseC[1]; box(f, x0, y0, x1, y1, h, h + 0.3, null, R('flat', mul(c, 0.96), 3)); parapet(f, x0, y0, x1, y1, h, mul(c, 1.05)); };
  const hall = (f, e, x0, y0, x1, y1, h, rise, wall, roof, gab = wall) => { box(f, x0, y0, x1, y1, 0, h, wall, null); if (e.rk === 'flat') flatTop(f, e, x0, y0, x1, y1, h); else gable(f, x0, y0, x1, y1, h, rise, 1.4, roof, gab); };
  const hallY = (f, e, x0, y0, x1, y1, h, rise, wall, roof, gab = wall) => { box(f, x0, y0, x1, y1, 0, h, wall, null); if (e.rk === 'flat') flatTop(f, e, x0, y0, x1, y1, h); else gableY(f, x0, y0, x1, y1, h, rise, 1.2, roof, gab); };
  const post = (f, x, y, h, c = 0x5a3f26, r = 1) => line(pt(f, x, y, 0), pt(f, x, y, h), c, r);
  const rail = (f, x0, y0, x1, y1, h, c = 0x6b4b2c) => line(pt(f, x0, y0, h), pt(f, x1, y1, h), c);
  const cask = (f, x, y, r = 2, h = 4) => drum(f, x, y, r, r, 8, 0, h, 0x8a5a30, 0xb98f58);
  const vat = (f, x, y, r, c) => drum(f, x, y, r, r, 9, 0, 2.8, 0x7a5432, (u, v) => (Math.hypot(u, v) > r - 1 ? 0x9a7044 : c));
  const wheel = (f, x, y, r) => { for (let a = 0; a < 6.3; a += 0.3) { const p = pt(f, x, y, 0); dot(p[0] + Math.cos(a) * r, p[1], r + Math.sin(a) * r, 0x6b4b2c); } line(pt(f, x - r, y, r), pt(f, x + r, y, r), 0x8a6236); line(pt(f, x, y, 0), pt(f, x, y, r * 2), 0x8a6236); };
  const BRICK = (w, o) => W(Object.assign({ k: 'brick', base: 0xa9604a, trim: 0xe0d0b0, w }, o)), SAND = (w, o) => W(Object.assign({ k: 'sand', base: 0xe2c48f, trim: 0x8a5a33, w, seed: 5 }, o)), LOG = (w, o) => W(Object.assign({ k: 'log', base: 0x7b5531, trim: 0x3f2917, w, seed: 9 }, o));
  const ground = (f, x0, y0, x1, y1, a, b) => box(f, x0, y0, x1, y1, 0, 0.3, null, (u, v) => (h2(u / 2 | 0, v / 2 | 0) < 0.25 ? b : a));

  const MODELS = {
    // ---- in any country ----
    bakery: [26, 20, 5, 18, (f, e) => { // a shop with a great round oven at its side
      hall(f, e, -13, -9, 4, 6, 10, 7, wallOf(e, 17, { door: 1.7 }), roofOf(e, 0.3, 51), e.baseC[0]); awning(f, -12, 3, 6, 8, 0xd9a53a, 0xf2ead8); box(f, -11, 8, -4, 10, 0, 2.6, 0x8a6236, 0xd9a55a);
      drum(f, 8.4, -2, 4.6, 4.4, 11, 0, 5, 0xb06a4c); dome(f, 8.4, -2, 4.6, 5, 4.4, 0xc08a68); box(f, 7, 2, 10, 3.4, 0, 3, 0x2a1c16, 0x5a3a2c); chimney(f, 8.4, -4.4, 6, 20); crates(f, 4, 7, 2, 8);
    }],
    tannery: [34, 24, 12, 14, (f, e) => { // sheds round the vats, hides on their frames
      hall(f, e, -17, -12, 5, -3, 8, 6, W({ k: 'plank', base: 0x8d6a44, trim: 0x4f3822, w: 22, door: 2 }), roofOf(e, 0.7, 52), PLANK);
      [[-13, 3, 0x8a5a34], [-6, 3, 0x6b3f28], [1, 3, 0xa8885a], [-13, 9.5, 0xb8a684], [-6, 9.5, 0x7a4a2c]].forEach(([x, y, c]) => vat(f, x, y, 2.9, c));
      for (const [y, c] of [[-7, 0xc99a68], [1, 0xb07c4c], [9, 0xdcc09a]]) { post(f, 8.5, y, 9); post(f, 15.5, y, 9); rail(f, 8, y, 16, y, 9); poly([pt(f, 9.5, y, 8.4), pt(f, 14.5, y, 8.4), pt(f, 14, y, 2), pt(f, 12, y, 1.2), pt(f, 10, y, 2)], c); }
    }],
    weaver: [34, 24, 14, 20, (f, e, n) => { // the dye works: cloth of all colours on long lines
      hall(f, e, -17, -12, 7, -2, 14, 7, wallOf(e, 24, { door: 2, gap: 4 }), roofOf(e, 0.45, 53), e.baseC[0]);
      const C = [0xb23a3a, 0x3f64a8, 0xd9a53a, 0x4c8a4a, 0x7a4a90, n.col]; [[-13, 3], [-6.5, 3], [0, 3]].forEach(([x, y], q) => vat(f, x, y, 2.7, C[q]));
      for (const y of [7.4, 11]) { for (const x of [-16, -5, 6, 16]) post(f, x, y, 9); rail(f, -16, y, 16, y, 9); for (let q = 0; q < 7; q++) { const x = -15 + q * 4.5; if ((q + y | 0) % 4) box(f, x, y, x + 3.4, y + 0.4, 2.6, 9, MAT.stripes(C[(q + (y > 9 ? 2 : 0)) % 6], mul(C[(q + (y > 9 ? 2 : 0)) % 6], 0.86), 1), 0xf0e8d8); } }
      for (const x of [10, 16]) for (const y of [-10, -2]) post(f, x, y, 8); poly([pt(f, 8, -11, 11, 0, 0), pt(f, 8, -1, 11, 10, 0), pt(f, 17, -1, 8, 10, 9), pt(f, 17, -11, 8, 0, 9)], R('tile', 0x7a5a40));
    }],
    wheelwright: [28, 22, 8, 14, (f, e) => { // an open shed full of wheels and half a cart
      hall(f, e, -14, -10, -1, 4, 9, 6, W({ k: 'plank', base: 0x9a7548, trim: 0x5a3f26, w: 13, door: 2.6, dh: 7 }), roofOf(e, 0.6, 54), PLANK); for (const y of [-9, 3]) post(f, 12, y, 7, 0x5a3f26, 2);
      poly([pt(f, -1, -11, 10, 0, 0), pt(f, -1, 5, 10, 16, 0), pt(f, 13, 5, 6.5, 16, 14), pt(f, 13, -11, 6.5, 0, 14)], R('thatch', 0xbf9d4c)); for (const x of [-11, -5, 2]) wheel(f, x, 6.4, 2.6); wheel(f, 6, 9, 2.6); box(f, 2, 6, 12, 9, 2.4, 3.4, 0x8a6236, 0xb98f58); line(pt(f, 12, 7.5, 3), pt(f, 14, 10, 0.5), 0x8a6236);
    }],
    school: [30, 20, 18, 26, (f, e) => { // a long classroom, a porch and a little bell
      const w = wallOf(e, 30, { gap: 4, fh: 11, tall: 1 }), rf = roofOf(e, 0.25, 55); hall(f, e, -15, -9, 15, 5, 12, 8, w, rf, e.baseC[0]); hallY(f, e, -4, 3, 4, 10, 9, 4, wallOf(e, 8, { door: 1.8, noWin: 1 }), rf, e.baseC[1]);
      box(f, -2.4, -4.4, 2.4, 0.4, 17, 24, 0xf0e8d8, null); dot(...pt(f, 0, 0.8, 20).slice(0, 2), 20, 0xd8a83a, 2); spire(f, 0, -2, 3.8, 24, 31, rf);
    }],
    almshouse: [44, 22, 20, 14, (f, e) => { // a row of small dwellings under one roof, each with its door, chimney and strip of garden
      const w = W({ k: 'brick', base: 0xb0705a, trim: 0xe8dcc0, w: 44, gap: 7 }); hall(f, e, -22, -11, 22, 0, 9, 6, w, roofOf(e, 0.55, 56), 0xb0705a);
      for (let q = 0; q < 5; q++) { const x = -17.6 + q * 8.8; box(f, x - 1.4, 0, x + 1.4, 0.8, 0, 6, [0x2f5747, 0x7a2f28, 0x35507a][q % 3], 0xe8dcc0); chimney(f, x + 3.6, -7, 9, 20); box(f, x - 3.6, 3, x + 3.6, 9.4, 0, 0.6, 0x6d4f30, (u, v) => ((v | 0) % 2 ? 0x6d4f30 : h2(u | 0, v | 0, q) < 0.6 ? 0x6fa04a : 0xd06a5a)); if (q) box(f, x - 4.8, 1, x - 4, 10.4, 0, 3, 0x9a7a50, 0xb8966a); }
    }],
    clocktower: [16, 16, 28, 50, (f, e, n) => {
      box(f, -7, -7, 7, 7, 0, 4, MAT.slabs(mul(e.stoneC, 0.95), 3), mul(e.stoneC, 1.08)); box(f, -5, -5, 5, 5, 4, 34, stoneW(e, 10, { gap: 10, door: 1.8, base: mix(e.stoneC, 0xffffff, 0.2) }), null); box(f, -6, -6, 6, 6, 34, 36, mul(e.stoneC, 1.1), mul(e.stoneC, 1.15));
      box(f, -4.6, -4.6, 4.6, 4.6, 36, 46, (u) => (Math.abs(u - 4.6) < 2 ? 0x2a2622 : e.stoneC), null); clock(f, 0, 5.2, 29); spire(f, 0, 0, 7, 46, 60, roofOf(e, 0.05, 57)); pole(f, 0, 0, 60, 67, n.col);
    }],
    arch: [36, 14, 44, 30, (f, e, n) => { // a gate of honour for some victory
      const c = mix(e.stoneC, 0xfff4dc, 0.4), w = (u, v) => ((v | 0) % 5 === 4 ? mul(c, 0.86) : h2(u / 4 | 0, v / 5 | 0) < 0.25 ? mul(c, 1.06) : c);
      for (const x of [-15, -4.5, 6.5]) box(f, x, -5, x + 8.5, 5, 0, x === -4.5 ? 0.1 : 20, x === -4.5 ? null : w, null); box(f, -15, -5, 15, 5, 14, 28, (u, v) => { const a = Math.abs(u - 15); return a < 6.5 && v < 5 - a * a / 9 ? 0x4a4238 : v > 10 ? ((u | 0) % 3 ? mul(c, 0.8) : c) : w(u, v); }, mul(c, 1.1));
      columns(f, -13.5, 13.5, 6, 0, 18, 4); box(f, -16, -6, 16, 6, 28, 30, c, mul(c, 1.12)); pole(f, 0, 0, 30, 44, n.col);
    }],
    pavilion: [20, 20, 14, 16, (f, e) => { // a round summer house where music is played
      drum(f, 0, 0, 8.6, 8.6, 10, 0, 2, mul(e.stoneC, 0.95), 0xc9b48a); for (let q = 0; q < 8; q++) { const a = q / 8 * 6.283, p = pt(f, Math.cos(a) * 7, Math.sin(a) * 7, 2); line(p, [p[0], p[1], 11], 0xf0e8d8); } drum(f, 0, 0, 9, 0, 10, 11, 18, roofOf(e, 0.4, 58)); dot(f.x, f.y, 19, 0xe9c65a, 2);
    }],
    dovecote: [14, 14, 8, 22, (f, e) => { // a round tower full of holes for the doves
      drum(f, 0, 0, 5.4, 5, 12, 0, 16, (u, v) => (v > 5 && (v | 0) % 3 === 0 && (u | 0) % 3 === 0 ? 0x3a3028 : v < 6 && u > 7 && u < 10 ? 0x5a3a22 : mix(e.stoneC, 0xffffff, 0.35))); drum(f, 0, 0, 6.6, 0, 12, 16, 23, roofOf(e, 0.65, 59)); drum(f, 0, 0, 1.6, 0, 7, 22, 26, 0x8a7a62);
      for (const [x, y] of [[4, 6], [-5, 5], [6, 1]]) dot(...pt(f, x, y, 1).slice(0, 3), 0xf4f2ec, 1);
    }],
    armoury: [32, 24, 26, 22, (f, e, n) => { // stone, iron doors, shields along the wall
      const st = stoneW(e, 32, { base: mul(e.stoneC, 0.88), door: 3.4, dh: 8, dcol: 0x4a4a52, gap: 8 }); box(f, -16, -12, 16, 7, 0, 17, st, 0x7a746a); crenels(f, -16, -12, 16, 7, 17, mul(e.stoneC, 0.9)); for (const x of [-16, 16]) { drum(f, x, 7, 4, 3.8, 10, 0, 24, st, 0x7a746a); }
      for (const x of [-11, -7, 7, 11]) { const p = pt(f, x, 7.4, 0); for (let j = -1; j <= 2; j++) for (let k = -1; k <= 1; k++) if (j < 2 || !k) dot(p[0] + k, p[1], 9 - j, k ? n.col : 0xf0e8d0); } for (let q = 0; q < 4; q++) line(pt(f, -6 + q * 1.6, 11, 0), pt(f, -5.4 + q * 1.6, 9, 9), 0xb8c0c8); box(f, 6, 9.4, 12, 11.4, 0, 3, 0x6b4b2c, 0x8a8f98); pole(f, 0, -2, 17, 32, n.col);
    }],
    chapel: [14, 20, 4, 22, (f, e) => { const w = e.rk === 'flat' ? SAND(12, { door: 1.6, base: 0xf0dfb8 }) : stoneW(e, 12, { door: 1.6, fh: 11, tall: 1, glass: 0x4b6fb0 }); hallY(f, e, -6, -9, 6, 8, 11, 7, w, roofOf(e, 0.5, 60)); if (e.rk === 'flat') dome(f, 0, -2, 4.6, 11, 5, 0x36a0a6); else { box(f, -2, 4, 2, 7.6, 14, 22, stoneW(e, 4, { noWin: 1 }), null); spire(f, 0, 5.8, 3.4, 22, 30, roofOf(e, 0.5, 60)); } }],
    monastery: [52, 44, 34, 34, (f, e) => { // a cloister: a church on the north side, three wings with arcades round a garden
      const st = (w, o) => stoneW(e, w, Object.assign({ base: mix(e.stoneC, 0xfff4dc, 0.25), gap: 5 }, o)), rf = roofOf(e, 0.5, 61), arc = (u, v) => (v < 7 && Math.abs(((u % 5) + 5) % 5 - 2.5) < 1.5 ? 0x4a4238 : mix(e.stoneC, 0xffffff, 0.3));
      hall(f, e, -26, -22, 20, -10, 18, 9, st(46, { fh: 15, tall: 1, glass: 0x4b6fb0 }), rf); box(f, 16, -21, 26, -11, 0, 32, st(10, { gap: 10 }), null); if (e.rk === 'flat') dome(f, 21, -16, 5, 32, 6, 0x36a0a6); else spire(f, 21, -16, 7, 32, 48, rf);
      hallY(f, e, -26, -10, -17, 20, 10, 5, [st(9), arc, st(9), st(30)], rf); hallY(f, e, 17, -10, 26, 20, 10, 5, [st(9), st(30), st(9), arc], rf); hall(f, e, -17, 12, 17, 20, 10, 5, st(34, { door: 2.6, dh: 8 }), rf);
      ground(f, -17, -10, 17, 12, 0x7fae58, 0x74a050); drum(f, 0, 1, 2.6, 2.6, 10, 0, 2.6, 0xc9c0aa, 0x5a9cc0); for (const [x, y] of [[-10, -4], [9, -4], [-10, 7], [9, 7]]) box(f, x - 3, y - 2, x + 3, y + 2, 0, 1, 0x5a7a3a, h2(x, y) < 0.5 ? 0xb06a90 : 0x8fae4a);
    }],
    exchange: [34, 24, 36, 26, (f, e, n) => { // merchants meet under its arcade
      const c = mix(e.stoneC, 0xfff0d4, 0.45); box(f, -17, -12, 17, 8, 0, 11, (u, v) => { const a = Math.abs(((u % 6.8) + 6.8) % 6.8 - 3.4); return v < 8 - a * a / 3 && a < 2.5 ? 0x4a3f34 : v > 9.6 ? mul(c, 1.1) : c; }, null); box(f, -17, -12, 17, 8, 11, 24, W({ k: 'plaster', base: c, trim: 0xb08a4a, w: 34, fh: 11, tall: 1, gap: 5 }), null);
      if (e.rk === 'flat') flatTop(f, e, -17, -12, 17, 8, 24); else hip(f, -17, -12, 17, 8, 24, 8, 1.6, roofOf(e, 0.15, 62), 0.4); box(f, -4, 5, 4, 10, 0, 26, W({ k: 'plaster', base: mul(c, 1.05), trim: 0xb08a4a, w: 8, door: 2.4, dh: 8, noWin: 1 }), null); gableY(f, -4, 5, 4, 10, 26, 4, 0.6, roofOf(e, 0.15, 62), mul(c, 1.05)); dot(...pt(f, 0, 10.4, 20).slice(0, 2), 20, 0xe0b840, 3); pole(f, -12, 6, 24, 38, n.col); pole(f, 12, 6, 24, 38, n.col);
    }],
    apiary: [24, 18, 5, 5, (f) => { ground(f, -12, -9, 12, 9, 0x7fae50, 0xd0b04a); for (let y = 0; y < 2; y++) for (let q = 0; q < 4; q++) { const x = -8.5 + q * 5.6, Y = -4 + y * 7; box(f, x - 2.2, Y - 1.4, x + 2.2, Y + 1.4, 0, 1.4, 0x7a5a38, 0x9a7548); drum(f, x, Y, 1.9, 1.6, 8, 1.4, 3.4, 0xd6b65c); dome(f, x, Y, 1.6, 3.4, 1.8, 0xe0c46c); } for (const s of [-1, 1]) for (let x = -12; x <= 12; x += 4) { post(f, x, s * 9, 3, 0x8a6a45); if (x < 12) rail(f, x, s * 9, x + 4, s * 9, 2.4, 0x8a6a45); } }],
    cooper: [28, 20, 9, 14, (f, e) => { hall(f, e, -14, -10, 4, 3, 9, 7, W({ k: 'plank', base: 0xa07848, trim: 0x5a3f26, w: 18, door: 2.4, dh: 7 }), roofOf(e, 0.75, 63), PLANK); for (let q = 0; q < 5; q++) cask(f, -12 + q * 4.4, 7, 2, 4.2); for (const [x, y, z] of [[7, -7, 0], [11.4, -7, 0], [7, -2.6, 0], [11.4, -2.6, 0], [9.2, -4.6, 4.2]]) drum(f, x, y, 2, 2, 8, z, z + 4.2, 0x94632f, 0xb98f58); for (let q = 0; q < 5; q++) line(pt(f, 8 + q, 3, 0), pt(f, 9 + q * 0.6, 2, 8), 0xc79a5e); }],

    // ---- of one kind of country ----
    winery: [40, 28, 9, 18, (f, e) => { // a press house and its vines
      hall(f, e, -20, -14, 2, -2, 11, 8, wallOf(e, 22, { door: 3, dh: 8 }), roofOf(e, 0.1, 64), e.baseC[0]); drum(f, 8, -8, 4, 4, 11, 0, 5, 0x7a5432, 0x7a2f4a); post(f, 8, -8, 13, 0x5a3f26, 2); rail(f, 3, -8, 13, -8, 12); for (let q = 0; q < 3; q++) cask(f, -17 + q * 4.6, 1.6, 2, 4);
      for (let y = 3; y < 14; y += 3.6) { for (let x = -18; x <= 18; x += 6) post(f, x, y, 5, 0x7a5a38); for (let x = -18; x < 18; x += 1.5) { const p = pt(f, x, y, 0); dot(p[0], p[1], 3 + h2(x * 2 | 0, y | 0) * 2.4, h2(x * 2 | 0, y | 0, 2) < 0.3 ? 0x6a3560 : h2(x * 2 | 0, y | 0, 3) < 0.5 ? 0x5a8a3c : 0x6f9f48, 2); } }
    }],
    fishmarket: [36, 22, 8, 12, (f, e) => { // long roof on posts over tables of ice and fish
      for (let x = -15; x <= 15; x += 6) for (const y of [-7, 4]) box(f, x - 0.7, y - 0.7, x + 0.7, y + 0.7, 0, 8, 0xe8e4d8, 0xe8e4d8); for (const y of [-5, 1]) box(f, -14, y - 1.4, 14, y + 1.4, 0, 2.8, 0x7a6a54, (u, v) => (h2(u | 0, v | 0, y) < 0.3 ? 0x8fb0c4 : h2(u | 0, v | 0) < 0.15 ? 0xd87a5a : 0xdfeaf0));
      gable(f, -17, -9, 17, 6, 8, 5, 1, MAT.stripes(0x3f74a8, 0xe8eef2, 3), 0x3f74a8); for (let q = 0; q < 5; q++) { const x = -15 + q * 7; box(f, x, 8, x + 4, 10.6, 0, 1.8, 0x9b7443, q & 1 ? 0xa9c4d0 : 0xe0a080); }
    }],
    ropewalk: [60, 12, 18, 10, (f, e) => { // a very long shed where ropes are laid
      box(f, -30, -5, 24, 2, 0, 6, (u, v) => (v < 5 && (u | 0) % 8 > 2 ? 0x3a2c20 : 0x8a6a48), null); gable(f, -30, -5, 24, 2, 6, 4, 1, e.rk === 'flat' ? R('thatch', 0xc7a44f) : roofOf(e, 0.55, 65), PLANK); for (const x of [24.6, 29]) post(f, x, -2, 6, 0x5a3f26, 2); for (const y of [-3, -1]) rail(f, 24, y, 29, y, 5, 0xd8c8a0); for (let q = 0; q < 6; q++) drum(f, -25 + q * 9, 4.6, 2, 2, 9, 0, 1.6, 0xc8b484, 0xdcc99a);
    }],
    sailloft: [28, 22, 14, 26, (f, e) => { // sailmakers above, boats below; new sails hang out to dry
      hallY(f, e, -13, -11, 3, 6, 18, 8, W({ k: 'plank', base: 0x8aa0a8, trim: 0xe8e4d8, w: 16, door: 3, dh: 8, gap: 5 }), roofOf(e, 0.2, 66), 0x8aa0a8); for (const x of [6, 13]) post(f, x, -4, 17, 0x6b4b2c); rail(f, 5, -4, 14, -4, 17); poly([pt(f, 6.5, -4, 16.4), pt(f, 13, -4, 16.4), pt(f, 13, -3.6, 5), pt(f, 7, -3.4, 4)], (u, v) => 0xf2ead6);
      poly([pt(f, 5, 8, 0.8), pt(f, 8, 5.4, 2.4), pt(f, 13, 6, 2.4), pt(f, 13, 9, 2.4), pt(f, 8, 10, 2.4)], 0x7a5a38); drum(f, -8, 9, 2, 2, 9, 0, 1.6, 0xc8b484, 0xdcc99a); crates(f, -4, 7, 2, 3);
    }],
    smokehouse: [18, 16, 4, 20, (f, e) => { // tall and black, fish and hams under its roof
      box(f, -7, -7, 5, 4, 0, 13, W({ k: 'plank', base: 0x5a4636, trim: 0x33271f, w: 12, door: 1.6, noWin: 1 }), null); gableY(f, -7, -7, 5, 4, 13, 7, 1, e.rk === 'flat' ? R('thatch', 0xc7a44f) : roofOf(e, 0.85, 67), 0x5a4636); box(f, -3, -5, 1, 1, 19, 22, 0x4a3a2e, 0x2a221c); for (const x of [-7, 8]) post(f, x, 7, 7); rail(f, -7, 7, 8, 7, 7); for (let q = 0; q < 8; q++) line(pt(f, -6 + q * 1.8, 7, 7), pt(f, -6 + q * 1.8, 7, 4), q & 1 ? 0xc88a54 : 0xa9b4ba); for (let q = 0; q < 3; q++) line(pt(f, 6.6, -6 + q * 1.8, 1 + q), pt(f, 6.6, 3, 1 + q), 0x8a5f36, 2);
    }],
    lodge: [34, 24, 8, 20, (f, e) => { // hunters: logs, a deep roof, antlers over the door
      box(f, -16, -11, 12, 5, 0, 11, LOG(28, { door: 2 }), null); gable(f, -16, -11, 12, 5, 11, 10, 2.4, roofOf(e, 0.3, 68), LOG(16, { noWin: 1 })); box(f, -8, 5, 4, 9, 0, 1.4, 0x7a5a38, 0x9a7548); for (const x of [-7.4, 3.4]) post(f, x, 8.6, 9, 0x5a3f26, 2); poly([pt(f, -9, 5, 12, 0, 0), pt(f, 5, 5, 12, 14, 0), pt(f, 5, 10, 8.6, 14, 5), pt(f, -9, 10, 8.6, 0, 5)], roofOf(e, 0.3, 68));
      for (const s of [-1, 1]) { line(pt(f, -2, 10, 10), pt(f, -2 + s * 3.4, 10, 14), 0xe8dcc0); line(pt(f, -2 + s * 2, 10, 12), pt(f, -2 + s * 1.6, 10, 14.4), 0xe8dcc0); } chimney(f, 8, -5, 11, 26); post(f, 14.4, 2, 7); post(f, 14.4, 10, 7); line(pt(f, 14.4, 2, 7), pt(f, 14.4, 10, 7), 0x6b4b2c); for (const y of [4, 7]) line(pt(f, 14.4, y, 7), pt(f, 14.4, y, 3), 0x9a5a34, 2);
    }],
    stave: [24, 30, 5, 44, (f, e) => { // a church of tarred staves, roof above roof
      const D = 0x5a3c24, w = W({ k: 'plank', base: D, trim: 0x2f1e12, w: 18, door: 1.8, noWin: 1 }), rf = R(e.rk === 'snow' ? 'snow' : 'tile', e.rk === 'snow' ? 0xeef4f8 : 0x4a3a2c, 69), low = (x0, y0, x1, y1, z, r) => hip(f, x0, y0, x1, y1, z, r, 1.4, rf, 0.3);
      box(f, -10, -13, 10, 11, 0, 7, w, null); low(-10, -13, 10, 11, 7, 6); box(f, -6, -10, 6, 7, 10, 18, w, null); gableY(f, -6, -10, 6, 7, 18, 9, 1.6, rf, D); box(f, -3, -5, 3, 1, 24, 30, w, null); gableY(f, -3, -5, 3, 1, 30, 5, 1, rf, D); spire(f, 0, -2, 2.6, 34, 48, rf); box(f, -3, 9, 3, 14, 0, 6, w, null); gableY(f, -3, 9, 3, 14, 6, 5, 1, rf, D);
      for (const y of [7.6, 15]) { const z = y > 9 ? 11 : 27; line(pt(f, 0, y, z), pt(f, 0, y + 2, z + 3), 0x8a6236, 1); }
    }],
    longhall: [50, 22, 6, 22, (f, e, n) => { // a mead hall: a roof like a ship upside down, crossed beams at its ends, shields along the wall
      const rf = R(e.rk === 'snow' ? 'snow' : 'thatch', e.rk === 'snow' ? 0xeef4f8 : 0xb89a50, 70); box(f, -23, -9, 23, 6, 0, 7, LOG(46, { door: 2.6, dh: 6, gap: 9 }), null); gable(f, -23, -9, 23, 6, 7, 12, 1.8, rf, LOG(15, { noWin: 1 })); for (const x of [-24.6, 24.6]) for (const s of [-1, 1]) line(pt(f, x, -1.5, 18.4), pt(f, x, -1.5 + s * 3, 22.6), 0x8a5a30, 2);
      for (let q = 0; q < 8; q++) { const x = -20 + q * 5.6; if (Math.abs(x) < 4) continue; const p = pt(f, x, 7, 0); for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) dot(p[0] + k, p[1], 4.4 + j, !j && !k ? 0xe0c060 : q & 1 ? n.col : 0xe8dcc0); } for (const x of [-9, 0, 9]) box(f, x - 2, -2.6, x + 2, -0.4, 17, 20.4, 0x5a4636, 0x3a2c22); for (const x of [-6, 6]) { post(f, x, 9.6, 6); dot(...pt(f, x, 9.6, 7).slice(0, 3), 0xff9a3a, 2); }
    }],
    sauna: [20, 16, 5, 11, (f, e) => { box(f, -9, -6, 4, 4, 0, 7, LOG(13, { door: 1.5, noWin: 1 }), null); gable(f, -9, -6, 4, 4, 7, 5, 1.4, R(e.rk === 'snow' ? 'snow' : 'thatch', e.rk === 'snow' ? 0xeef4f8 : 0xb89a50, 71), LOG(10, { noWin: 1 })); chimney(f, -5, -3, 7, 16, 0x7a746a); drum(f, 7.4, 2, 2.6, 2.6, 9, 0, 2.6, 0x7a5432, 0x6aa8c4); for (let q = 0; q < 3; q++) for (let r = 0; r < 3; r++) line(pt(f, 5.6 + r * 1.4, -6, 1 + q * 1.6), pt(f, 5.6 + r * 1.4, -2, 1 + q * 1.6), q & 1 ? 0x8a5f36 : 0xa9794a, 1.5); }],
    furrier: [28, 20, 8, 16, (f, e) => { hall(f, e, -14, -10, 4, 3, 10, 7, LOG(18, { door: 1.8 }), roofOf(e, 0.4, 72), LOG(13, { noWin: 1 })); const C = [0x8a5a34, 0xe8e4dc, 0x5a4a40, 0xb8743c]; for (const [y, k] of [[6.4, 0], [9, 2]]) { for (const x of [-13, 12]) post(f, x, y, 7); rail(f, -13, y, 12, y, 7); for (let q = 0; q < 5; q++) { const x = -11 + q * 5; box(f, x, y, x + 2.8, y + 0.3, 2.6, 7, C[(q + k) & 3], C[(q + k) & 3]); dot(...pt(f, x + 1.4, y + 0.4, 2).slice(0, 3), C[(q + k) & 3]); } } for (let q = 0; q < 3; q++) box(f, 6.4, -9 + q * 3.6, 11, -6.2 + q * 3.6, 0, 2.4, 0x7a5a38, C[q]); }],
    caravanserai: [50, 42, 12, 18, (f, e, n) => { // a walled court for caravans: arcades, corner towers, a high gate
      const a = (w) => (u, v) => { const x = Math.abs(((u % 6) + 6) % 6 - 3); return v > 1 && v < 7.4 - x * x / 2.4 && x < 2.2 ? 0x5a4430 : v > 10.4 ? 0xf0dcae : h2(u / 3 | 0, v / 3 | 0) < 0.2 ? 0xd4b47c : 0xe2c48f; }, s = SAND(50, { noWin: 1 }), top = 0xd8bd88;
      ground(f, -17, -12, 17, 13, 0xd8bd86, 0xcbae78); box(f, -23, -19, 23, -11, 0, 13, [a(46), s, s, s], top); box(f, -23, -11, -16, 13, 0, 13, [s, a(24), s, s], top); box(f, 16, -11, 23, 13, 0, 13, [s, s, s, a(24)], top); box(f, -23, 13, -6, 19, 0, 13, s, top); box(f, 6, 13, 23, 19, 0, 13, s, top); crenels(f, -23, -19, 23, 19, 13, 0xe8cf9c, 4, 2);
      box(f, -6, 12, 6, 20, 0, 19, SAND(12, { door: 3.4, dh: 11, noWin: 1, base: 0xecd6aa, trim: 0x2f8a90 }), top); crenels(f, -6, 12, 6, 20, 19, 0xf0dcae, 4, 2.4); for (const [x, y] of [[-23, -19], [23, -19], [-23, 19], [23, 19]]) { drum(f, x, y, 3.8, 3.4, 10, 0, 17, 0xe2c48f, top); dome(f, x, y, 3.2, 17, 3, 0x36a0a6); }
      drum(f, 0, 0, 3, 3, 10, 0, 2.4, 0xc9b48a, 0x5a9cc0); pole(f, 0, 16, 19, 30, n.col); crates(f, -13, -7, 4, 3); crates(f, 7, 5, 3, 6);
    }],
    bazaar: [42, 28, 7, 16, (f, e) => { // covered lanes: rows of little domes, awnings all along the front
      const w = (u, v) => { const a = Math.abs(((u % 7) + 7) % 7 - 3.5); return v < 7 - a * a / 3 && a < 2.5 ? 0x4f3a28 : v > 8.6 ? 0x2f8a90 : 0xe6cc98; }; box(f, -21, -14, 21, 7, 0, 10, w, 0xd8bd88); for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) dome(f, -17.5 + i * 7, -10.5 + j * 7, 2.9, 10, 3, (i + j) % 4 ? 0xeed9ac : 0x3f9aa0);
      const cs = [[0xc6463a, 0xf2ead8], [0xd9a53a, 0xf2ead8], [0x2f7f86, 0xf3e3b0], [0x7a4a90, 0xf2ead8]]; for (let q = 0; q < 5; q++) { const x = -20 + q * 8.2; awning(f, x, x + 7, 7, 7.6, ...cs[q & 3]); box(f, x + 0.6, 10, x + 6.4, 12.4, 0, 2.4, 0x8a6236, [0xd05a3c, 0xe0b040, 0xa04a90, 0x6fa04a, 0xd8d0c0][q]); }
    }],
    icehouse: [24, 24, 12, 24, (f) => { // a stepped cone over a deep pit keeps ice through the summer; a high wall gives it shade
      let r = 10.4; for (let q = 0; q < 7; q++) { const z = q * 3.1; drum(f, 0, 1, r, r - 0.5, 16, z, z + 3.1, q & 1 ? 0xdcbd84 : 0xe6cb96, 0xcfae74); r -= 1.35; } drum(f, 0, 1, 1.4, 1.2, 8, 21.7, 24, 0x8a5a33, 0x3a2a1c); box(f, -2, 9.6, 2, 12, 0, 5, 0x4f3a28, 0xe6cb96); box(f, -12, -12, 12, -10.4, 0, 14, 0xd8b981, 0xecd6aa);
    }],
    ziggurat: [48, 42, 30, 32, (f, e, n) => { // terraces with trees, a long stair, a blue shrine on top
      const b = (u, v) => ((v | 0) % 3 === 2 ? 0xb88b55 : (u | 0) % 9 === 0 ? 0xc49a62 : 0xd8b27a); [[23, 20, 0, 9], [17, 14, 9, 17], [11, 9, 17, 24]].forEach(([x, y, z, t]) => box(f, -x, -y - 1, x, y - 2, z, t, b, 0xdcc08c)); box(f, -5.5, -6, 5.5, 3, 24, 32, (u, v) => (Math.abs(u - 5.5) < 1.6 && v < 6 ? 0x3a2a1c : (u + v | 0) % 4 ? 0x2f7f9a : 0xd8b24a), 0x3f9aa0); pole(f, 0, -2, 32, 42, n.col);
      for (let q = 0; q < 12; q++) box(f, -3, 19 - q * 1.35, 3, 20.6 - q * 1.35, 0, 1.8 + q * 2, 0xe6cb96, 0xf0dcae); for (const [x, y, z] of [[-20, 14, 9], [20, 14, 9], [-14, 8.6, 17], [14, 8.6, 17], [-20, -4, 9], [20, -4, 9]]) { const p = pt(f, x, y, z); dot(p[0], p[1], z + 1.6, 0x5f8f3a, 3); dot(p[0] + 1, p[1], z + 3.6, 0x7aa84a, 2); }
    }],
    foundry: [40, 28, 16, 28, (f, e) => { // two blast furnaces, a casting floor, a great water-driven hammer
      box(f, -20, -14, 2, -2, 0, 13, stoneW(e, 22, { door: 3, dh: 8, base: mul(e.stoneC, 0.86) }), null); gable(f, -20, -14, 2, -2, 13, 8, 1.4, roofOf(e, 0.5, 74), PLANK); for (const x of [8, 16]) { drum(f, x, -8, 4.6, 3.2, 11, 0, 18, 0x8d5a48, 0x3a2620); drum(f, x, -8, 2, 1.8, 8, 18, 27, 0x6a4438, 0x1a1210); box(f, x - 1.6, -4, x + 1.6, -2.6, 0, 3.4, 0xffa040, 0xffc860); }
      ground(f, 3, 0, 19, 12, 0x6a5f52, 0x4a4038); for (let q = 0; q < 4; q++) box(f, 5 + q * 3.4, 3, 6.8 + q * 3.4, 9, 0.3, 1.1, 0xb0743c, q & 1 ? 0xff9a3a : 0x8a8f98); drum(f, -14, 6, 5, 0.8, 10, 0, 5, 0x2e2a28); post(f, -4, 2, 9, 0x5a3f26, 2); post(f, -4, 10, 9, 0x5a3f26, 2); line(pt(f, -4, 6, 8), pt(f, 1, 6, 3), 0x7a5a38, 2); box(f, 0, 4.6, 3, 7.4, 0, 2.6, 0x3d4148, 0x6a7078);
    }],
    stonecutter: [34, 24, 7, 12, (f, e) => { // blocks, column drums and a half finished lion under a lean roof
      for (const x of [-15, -3]) for (const y of [-9, 1]) post(f, x, y, 9, 0x5a3f26, 2); gable(f, -16, -10, -2, 2, 9, 5, 1, roofOf(e, 0.6, 75), PLANK); box(f, -13, -6, -6, -2, 0, 3, 0xb5ae9e, 0xd2ccbc); for (let q = 0; q < 7; q++) { const x = 2 + (q % 3) * 5, y = -10 + (q / 3 | 0) * 5.4; box(f, x, y, x + 4, y + 3.4, 0, 3, 0xa9a292, 0xcac4b4); if (q < 3) box(f, x + 0.5, y, x + 3.6, y + 3, 3, 5.6, 0xb5ae9e, 0xd2ccbc); }
      for (const x of [-12, -7, -2]) drum(f, x, 8, 2, 2, 10, 0, 4, (u) => ((u | 0) % 2 ? 0xd8d0bd : 0xbab29e), 0xe4dcc8); box(f, 5, 7, 12, 10, 0, 2, 0x9a9384, 0xc2bbaa); box(f, 6, 7.6, 10, 9.4, 2, 5, 0xd8d0bd, 0xe4dcc8); drum(f, 10.6, 8.6, 1.6, 1.4, 8, 3, 7, 0xd8d0bd, 0xe4dcc8);
    }],
    temple: [42, 36, 18, 30, (f, e, n) => { // a mountain temple on terraces, roof above roof
      const c = mul(e.stoneC, 0.96), rf = R('tile', 0x6a3a34, 76); box(f, -21, -17, 21, 13, 0, 5, MAT.slabs(c, 4), mul(c, 1.08)); for (let q = 0; q < 4; q++) box(f, -4, 12 + q * 1.4, 4, 13.6 + q * 1.4, 0, 5 - q * 1.2, mul(c, 1.05), mul(c, 1.15)); box(f, -14, -13, 14, 6, 5, 16, W({ k: 'plaster', base: 0xe8dcc4, trim: 0x8a2f2a, w: 28, door: 2.4, dh: 7, fh: 11 }), null); hip(f, -14, -13, 14, 6, 16, 7, 3, rf, 0.45);
      box(f, -8, -9, 8, 2, 20, 28, W({ k: 'plaster', base: 0xe8dcc4, trim: 0x8a2f2a, w: 16 }), null); hip(f, -8, -9, 8, 2, 28, 7, 2.6, rf, 0.2); dot(...pt(f, 0, -3.5, 36).slice(0, 2), 36, 0xe9c65a, 2); columns(f, -12, 12, 9, 5, 9, 5); for (const x of [-18, 18]) { drum(f, x, 9, 1.8, 1.4, 8, 5, 10, 0xb5ae9e, 0xd2ccbc); dot(...pt(f, x, 9, 0).slice(0, 2), 11, 0xffb84a, 2); }
      for (let q = 0; q < 9; q++) dot(...pt(f, -16 + q * 4, 12, 0).slice(0, 2), 10 - Math.sin(q / 8 * 3.14) * 2, [0xc6463a, 0xe0b040, 0x3f74a8, 0xf0ece0][q & 3], 2); 
    }],
    shrine: [14, 14, 4, 14, (f, e) => { box(f, -6, -6, 6, 6, 0, 2, MAT.slabs(e.stoneC, 3), mul(e.stoneC, 1.1)); box(f, -3.4, -4, 3.4, 2, 2, 8, stoneW(e, 7, { door: 1.3, dh: 4, noWin: 1 }), null); gableY(f, -3.4, -4, 3.4, 2, 8, 4.4, 1.2, R('tile', 0x55606c, 77), e.stoneC); for (const x of [-4.6, 4.6]) { drum(f, x, 4.4, 0.9, 0.8, 6, 2, 5, 0xb5ae9e, 0xd2ccbc); dot(...pt(f, x, 4.4, 0).slice(0, 2), 6, 0xffb84a); } }],
  };
  // Those of one country (the first one or two are in nearly every town there), and those any town may have
  const LAND = {
    plain: ['winery', 'dovecote', 'weaver', 'bakery'], coast: ['fishmarket', 'ropewalk', 'sailloft', 'smokehouse'], forest: ['lodge', 'cooper', 'apiary', 'longhall'],
    desert: ['caravanserai', 'bazaar', 'ziggurat', 'icehouse'], mountain: ['temple', 'foundry', 'stonecutter', 'shrine'], snow: ['longhall', 'furrier', 'sauna', 'smokehouse'],
  };
  const ANY = ['bakery', 'tannery', 'weaver', 'wheelwright', 'school', 'almshouse', 'clocktower', 'arch', 'pavilion', 'dovecote', 'armoury', 'chapel', 'exchange', 'cooper'];
  const VILLAGE = { plain: ['dovecote', 'bakery', 'apiary', 'chapel'], coast: ['smokehouse', 'chapel', 'dovecote'], forest: ['apiary', 'smokehouse', 'cooper', 'sauna'], desert: ['icehouse', 'chapel', 'bakery'], mountain: ['shrine', 'stonecutter', 'dovecote'], snow: ['sauna', 'smokehouse', 'furrier'] };
  // What a town of this country (`seed` decides) has beside the usual: [kind, wished distance from its middle]. First what belongs to the country
  // (it looks for its place early, or there is no room left for the big ones), then what only some towns have
  const native = (env, seed) => (LAND[env] || LAND.plain).map((k, q) => [k, 80 + q * 45]).filter((k, q) => q < 2 || h2(seed, q, 401) < 0.75).concat(h2(seed, 406) < 0.3 && env !== 'desert' ? [['monastery', 170]] : []);
  const extras = (env, seed) => ANY.map((k, q) => [k, 70 + h2(seed, q, 403) * 170]).filter(([k], q) => h2(seed, q, 402) < 0.5 && !(LAND[env] || LAND.plain).includes(k));
  return { MODELS, native, extras, village: (env, seed) => { const l = VILLAGE[env] || VILLAGE.plain; return l[(h2(seed, 404) * l.length) | 0]; } };
};
