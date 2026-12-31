// ---------- TradeModels: where the villages work (render-only) ----------
// The places of work of the trades that belong to one kind of country (VILLAGE_TRADES in rural.js, WORKPLACES in townplan.js), in the same form as in
// models.js: kind: [width, depth, smallest town, height of its shadow, draw(f, e, n)], f = frame (local +y = front), e = style of the place.
// Use only functions of Pix3D and the tools: the building site, the frame, the ruin and the heap of each are made from the same drawing (homes.js).
// PENS: where beasts stand in them (townlife.js `penned`): kind of beast, how many, and the rectangle (x0, y0, x1, y1).
const PENS = {
  sheepfold: ['sheep', 6, -15, 2, 15, 10], stud: ['horse', 3, -17, 1, 17, 11], camelyard: ['camel', 4, -14, 0, 16, 10], herdcamp: ['reindeer', 4, 3, -3, 17, 10], dairy: ['goat', 4, -15, 4, 6, 10],
};
const TradeModels = (tools) => {
  const { h2, mul, mix, box, gable, gableY, hip, drum, dome, pt, line, dot, poly, MAT } = Pix3D;
  const { W, R, roofOf, chimney, crates, tree, stoneW, PLANK } = tools;
  const wallOf = (e, w, o) => W(Object.assign({ k: e.walls[0], base: e.baseC[0], trim: e.trimC[0], w, seed: 7 }, o));
  const boards = (c, w, o) => W(Object.assign({ k: 'plank', base: c, trim: mul(c, 0.6), w }, o)), LOG = (w, o) => W(Object.assign({ k: 'log', base: 0x7b5531, trim: 0x3f2917, w, seed: 9 }, o));
  const roof = (e, r, sd) => (e.rk === 'flat' ? R('thatch', 0xc7a44f, sd) : roofOf(e, r, sd));
  const post = (f, x, y, h, c = 0x6b4b2c, r = 1) => line(pt(f, x, y, 0), pt(f, x, y, h), c, r), beam = (f, x0, y0, z0, x1, y1, z1, c = 0x6b4b2c, r = 1) => line(pt(f, x0, y0, z0), pt(f, x1, y1, z1), c, r);
  const ground = (f, x0, y0, x1, y1, a, b, q = 0.25) => box(f, x0, y0, x1, y1, 0, 0.3, null, (u, v) => (h2(u / 2 | 0, v / 2 | 0) < q ? b : a));
  const lump = (f, x, y, z, c, r = 1) => dot(...pt(f, x, y, z).slice(0, 3), c, r);
  function fence(f, x0, y0, x1, y1, gate = 99, c = 0x7a5a38) { // rails on posts round a yard; gate = the middle of the opening in its front
    const run = (ax, ay, bx, by) => { const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 4)); for (let q = 0; q <= n; q++) post(f, ax + (bx - ax) * q / n, ay + (by - ay) * q / n, 4, c); for (const z of [1.6, 3.2]) beam(f, ax, ay, z, bx, by, z, mul(c, 1.15)); };
    run(x0, y0, x1, y0); run(x0, y0, x0, y1); run(x1, y0, x1, y1); if (gate > x1) run(x0, y1, x1, y1); else { run(x0, y1, gate - 3, y1); run(gate + 3, y1, x1, y1); }
  }
  const tent = (f, x, y, r, h, c) => { drum(f, x, y, r, 0.5, 9, 0, h, (u, v) => ((u | 0) % 4 === 0 ? mul(c, 0.82) : v < 1.4 ? mul(c, 0.7) : c)); for (const a of [0.4, 2.5, 4.4]) beam(f, x, y, h - 1, x + Math.cos(a) * 1.8, y + Math.sin(a) * 1.2, h + 2.6, 0x5a3f26); box(f, x - 1.1, y + r - 1.3, x + 1.1, y + r - 0.6, 0, 4, 0x2a211a, null); };
  const jar = (f, x, y, c = 0xb4643c, r = 1.5) => { drum(f, x, y, r * 0.7, r, 8, 0, 2, c); drum(f, x, y, r, r * 0.55, 8, 2, 3.8, mul(c, 1.08), 0x3a221a); };
  const pile = (f, x, y, r, h, a, b) => drum(f, x, y, r, r * 0.18, 10, 0, h, (u, v) => (h2(u | 0, v | 0, x * 3 | 0) < 0.3 ? b : a), a);

  const MODELS = {
    // ---- hills and plains ----
    sheepfold: [36, 26, 0, 12, (f, e) => { // a long low shed, wool hung out, a yard for the flock
      ground(f, -17, 0, 17, 12, 0xa9a868, 0x8f9a56); box(f, -17, -12, 10, -3, 0, 6, stoneW(e, 27, { door: 3, dh: 5, noWin: 1 }), null); gable(f, -17, -12, 10, -3, 6, 6, 1.4, R('thatch', 0xbf9d4c, 81), PLANK);
      for (const y of [-10, -5]) { post(f, 12, y, 7); post(f, 17, y, 7); beam(f, 12, y, 7, 17, y, 7); box(f, 12.6, y, 16.4, y + 0.4, 3, 7, (u, v) => (h2(u | 0, v | 0, y) < 0.3 ? 0xdcd6c4 : 0xf2eee2), 0xf2eee2); } fence(f, -17, 0, 17, 12, 8);
    }],
    stud: [40, 28, 0, 14, (f, e) => { // loose boxes with half doors, a paddock, a trough
      ground(f, -19, -1, 19, 13, 0x9db45e, 0xb09a62); box(f, -19, -13, 19, -4, 0, 8, boards(0x9a6a44, 38, { noWin: 1 }), null); gable(f, -19, -13, 19, -4, 8, 6, 1.6, roof(e, 0.3, 82), PLANK);
      for (let q = 0; q < 5; q++) { const x = -15 + q * 7.5; box(f, x - 2, -4, x + 2, -3.6, 0, 6.4, (u, v) => (v < 3.2 ? 0x7a2f28 : 0x241a12), null); } box(f, 8, 8, 15, 10, 0, 2, 0x7a5a38, 0x5a9cc0); fence(f, -19, -1, 19, 13, -6, 0xe0d8c4);
    }],
    dairy: [36, 26, 0, 16, (f, e) => { // cheeses ripen on shelves under the eaves, goats before the door
      box(f, -17, -12, 6, -1, 0, 9, [stoneW(e, 23, { door: 2, dh: 6 }), stoneW(e, 11), stoneW(e, 23), stoneW(e, 11)], null); gable(f, -17, -12, 6, -1, 9, 8, 2, roof(e, 0.5, 83), PLANK); chimney(f, -11, -8, 9, 22, 0x8a8478);
      for (const x of [8, 17]) for (const y of [-11, -3]) post(f, x, y, 9, 0x5a3f26, 2); for (const z of [2, 5]) { box(f, 8, -10, 17, -4, z - 0.6, z, 0x8a6236, 0xa97b45); for (let q = 0; q < 3; q++) for (let r = 0; r < 2; r++) drum(f, 9.8 + q * 2.8, -8.4 + r * 3, 1.2, 1.2, 8, z, z + 1.4, 0xd8a83a, 0xf0cc6a); } gable(f, 7, -12, 18, -2, 9, 4, 0.8, roof(e, 0.5, 83), PLANK);
      for (let q = 0; q < 3; q++) drum(f, 10 + q * 3, 5, 1.1, 1.3, 7, 0, 3.4, 0xb8bcc0, 0xf4f2ea); fence(f, -17, 2, 7, 12, -4);
    }],
    vineyard: [38, 26, 0, 6, (f) => { // terraces of vines on their stakes, baskets at the end of the rows
      ground(f, -19, -13, 19, 13, 0xa98a5a, 0x8f7248); for (let y = -11; y < 12; y += 4.4) { for (let x = -17; x <= 17; x += 6.8) post(f, x, y, 5.4, 0x7a5a38); beam(f, -17, y, 4, 17, y, 4, 0x8a6a45); for (let x = -17; x < 17; x += 1.4) { const q = h2(x * 5 | 0, y | 0, 1); lump(f, x, y, 2.2 + q * 2.6, q < 0.28 ? 0x6a2f58 : q < 0.6 ? 0x4f8238 : 0x74a448, 2); } }
      for (const [x, y] of [[-12, 12], [3, 12], [14, 12]]) drum(f, x, y, 1.3, 1.8, 8, 0, 2.6, 0xa88448, 0x6a2f58);
    }],
    winepress: [30, 24, 0, 16, (f, e) => { // the great beam presses the grapes, the must runs into tubs, casks wait
      box(f, -14, -11, 0, 0, 0, 9, wallOf(e, 14, { door: 2.6, dh: 7 }), null); gable(f, -14, -11, 0, 0, 9, 7, 1.4, roof(e, 0.15, 84), e.baseC[0]); drum(f, 8, -4, 4.2, 4.2, 12, 0, 4, (u) => ((u | 0) % 3 ? 0x8a6236 : 0x5a3f26), 0x6a2f58); for (const x of [2.6, 13.4]) post(f, x, -4, 13, 0x5a3f26, 2); beam(f, 1.6, -4, 12, 14.4, -4, 12, 0x6b4b2c, 2); beam(f, 8, -4, 4, 8, -4, 12, 0xb0a080, 2);
      drum(f, 8, 4, 2.2, 2.4, 9, 0, 2.2, 0x7a5432, 0x7a2f4a); for (let q = 0; q < 6; q++) drum(f, -12.6 + (q % 4) * 4.4, 5 + (q >> 2) * 4.4, 1.9, 1.9, 9, 0, 4.2, (u, v) => (v < 0.8 || v > 3.2 ? 0x4a4e54 : 0x9a6a3a), 0xb98f58);
    }],
    // ---- warm country ----
    tearoom: [34, 26, 0, 18, (f, e) => { // leaves wither on trays in the sun and dry over the stove of an airy house
      box(f, -16, -12, 4, 0, 0, 1.6, stoneW(e, 20, { noWin: 1 }), 0xa8895c); box(f, -15, -11, 3, -1, 1.6, 9, (u, v) => (v < 5.4 && (u | 0) % 6 > 1 ? 0xf0e8d0 : 0x6d4a2c), null); hip(f, -15, -11, 3, -1, 9, 7, 2.6, roof(e, 0.8, 85), 0.35); chimney(f, -11, -8, 11, 21, 0x8a7a68);
      for (let q = 0; q < 6; q++) { const x = -14 + (q % 3) * 11, y = 4 + (q / 3 | 0) * 5; if (q % 3 === 2 && q < 3) continue; box(f, x, y, x + 8, y + 3.6, 1.2, 1.7, 0x9a7a4a, (u, v) => (u < 0.8 || v < 0.8 || u > 7.2 || v > 2.8 ? 0xc8a468 : h2(u | 0, v | 0, q) < 0.35 ? 0x3f6a34 : 0x5f8f44)); for (const a of [0.6, 7.4]) post(f, x + a, y + 2, 1.4); }
      for (let q = 0; q < 4; q++) box(f, 7 + (q & 1) * 4.6, -10 + (q >> 1) * 4.6, 10.6 + (q & 1) * 4.6, -6.4 + (q >> 1) * 4.6, 0, 3.4, 0xb08a54, (u, v) => (Math.abs(u - v) < 0.7 ? 0x7a3a2a : 0xc8a468));
    }],
    silkhouse: [38, 26, 0, 22, (f, e) => { // worms are fed on mulberry leaves in the lofts, the reels stand before the house
      box(f, -18, -12, 12, 0, 0, 14, wallOf(e, 30, { door: 2.4, gap: 4 }), null); gable(f, -18, -12, 12, 0, 14, 8, 2, roof(e, 0.35, 86), e.baseC[0]); for (const x of [-10, -3, 4]) box(f, x - 1.6, -8, x + 1.6, -4, 20, 23, 0x6d4a2c, 0x8a6a45);
      for (let q = 0; q < 3; q++) { const x = -14 + q * 9; for (const s of [-1.8, 1.8]) post(f, x + s, 5, 4); for (let a = 0; a < 6.3; a += 0.35) lump(f, x + Math.cos(a) * 1.9, 5, 4 + Math.sin(a) * 1.9, 0xf2e6b8); } for (let q = 0; q < 4; q++) drum(f, -14 + q * 4, 10, 1.5, 1.5, 8, 0, 1.4, 0xa88448, 0xf6f0dc); tree(f, 15, -4, 'mulberry3', 5); tree(f, 14, 11, 'mulberry2', 8);
    }],
    oilpress: [32, 24, 0, 16, (f, e) => { // a stone roller in its basin, jars of oil along the wall
      box(f, -15, -11, 3, -1, 0, 10, stoneW(e, 18, { door: 2.2, base: mix(e.stoneC, 0xfff0d0, 0.4) }), 0xc8a878); if (e.rk !== 'flat') hip(f, -15, -11, 3, -1, 10, 5, 1.4, roof(e, 0.2, 87)); drum(f, 9.4, -3, 5, 5, 14, 0, 2.4, 0xa9a292, (u, v) => (Math.hypot(u, v) > 4.1 ? 0xbab4a4 : 0x6f7038)); post(f, 9.4, -3, 8, 0x5a3f26, 2); beam(f, 9.4, -3, 4.6, 15.4, 3, 4.6, 0x7a5a38); drum(f, 11.4, -1, 2, 2, 10, 2.4, 6, 0xc2bcac, 0xd2ccbc);
      for (let q = 0; q < 7; q++) jar(f, -13 + q * 3.7, 3 + (q & 1) * 2.6, q % 3 ? 0xb4643c : 0xc88a54); tree(f, -12, 10, 'olive3', 3); tree(f, 13, 10.6, 'olive2', 6);
    }],
    beehouse: [32, 22, 0, 12, (f) => { // hives in tiers behind painted boards under one roof
      ground(f, -16, -2, 16, 11, 0x86b050, 0xd8a8c8, 0.14); box(f, -14, -10, 8, -4, 0, 10, (u, v) => (v > 9 || v < 1 ? 0x7a5a38 : ((u / 3.6) | 0) !== (((u + 0.9) / 3.6) | 0) || (v | 0) % 4 === 0 ? 0x6b4b2c : (v | 0) % 4 === 2 && Math.abs((u % 3.6) - 1.4) < 0.8 ? 0x241a12 : [0xd9a53a, 0x5a80b0, 0xc05a50, 0x7aa850, 0xe8dcc0][(((u / 3.6) | 0) + ((v / 4) | 0) * 2) % 5]), null); gable(f, -14, -10, 8, -4, 10, 4, 1.8, R('thatch', 0xbf9d4c, 88), PLANK);
      for (const [x, y] of [[-10, 3], [-3, 5], [5, 3], [12, -5], [12, 4]]) { box(f, x - 2, y - 1.4, x + 2, y + 1.4, 0, 1.2, 0x7a5a38, 0x9a7548); drum(f, x, y, 1.9, 1.6, 9, 1.2, 3, 0xd6b65c); dome(f, x, y, 1.6, 3, 1.8, 0xe0c46c); lump(f, x, y + 1.8, 2, 0x3a2a1a); } for (let q = 0; q < 4; q++) jar(f, -13 + q * 3, 9, 0xd8a040, 1.1);
    }],
    datery: [36, 30, 0, 8, (f) => { // palms round a pool, dates drying on mats
      ground(f, -18, -15, 18, 15, 0xc8b878, 0x9aae5c, 0.35); drum(f, 3, -4, 6.4, 6.4, 14, 0, 0.8, 0xc9ad78, (u, v) => (Math.hypot(u, v) > 5.4 ? 0xdcc496 : h2(u | 0, v | 0) < 0.12 ? 0xbfe4ee : 0x4f9cb8)); for (const [x, y, w] of [[-15, 4, 9], [-3, 7, 10], [9, 6, 7]]) box(f, x, y, x + w, y + 5, 0.3, 0.7, null, (u, v) => (u < 0.8 || v < 0.8 || u > w - 0.8 || v > 4.2 ? 0xd8c08a : h2(u | 0, v | 0, x) < 0.6 ? 0x7a3a1e : 0xa85a2a));
      for (const [x, y, s] of [[-13, -8, 4], [-6, -11, 3], [11, -10, 4], [14, 1, 3], [-8, 1, 5]]) tree(f, x, y, 'palm' + s, (x * 7 + y) & 15); for (let q = 0; q < 3; q++) drum(f, -14 + q * 3.6, 12, 1.3, 1.7, 8, 0, 2.4, 0xb08a50, 0x8a4422);
    }],
    camelyard: [38, 28, 0, 12, (f, e, n) => { // a mud wall round the yard, an awning, saddles, a trough
      const w = W({ k: 'sand', base: 0xdcbd88, trim: 0x8a5a33, w: 38, noWin: 1 }); ground(f, -18, -13, 18, 13, 0xd8bd86, 0xc4a570); box(f, -19, -14, 19, -12, 0, 7, w, 0xecd6aa); box(f, -19, -12, -17, 13, 0, 7, w, 0xecd6aa); box(f, 17, -12, 19, 13, 0, 7, w, 0xecd6aa); box(f, -17, 12, -5, 13.4, 0, 7, w, 0xecd6aa); box(f, 5, 12, 17, 13.4, 0, 7, w, 0xecd6aa);
      for (const x of [-15, -8, -1]) post(f, x, -4, 8, 0x5a3f26); poly([pt(f, -17, -12, 9, 0, 0), pt(f, 1, -12, 9, 18, 0), pt(f, 1, -3.4, 7.6, 18, 9), pt(f, -17, -3.4, 7.6, 0, 9)], (u) => ((u / 3 | 0) & 1 ? 0xe8dcc0 : 0xb04a3a)); box(f, 5, -10, 15, -8, 0, 2, 0xb89a68, 0x5a9cc0);
      for (let q = 0; q < 3; q++) { const x = -14 + q * 5; box(f, x - 1.6, -9, x + 1.6, -7, 0, 2, 0x7a4a2c, n.col); } drum(f, 14, 8, 2.8, 1.4, 9, 0, 4, R('thatch', 0xd6b65c), 0xe0c46c);
    }],
    incense: [36, 26, 0, 14, (f, e) => { // crooked trees weep their resin, it dries on cloths and is weighed in the little house
      ground(f, -18, -13, 18, 13, 0xd8bd86, 0xc4a570); box(f, -16, -12, -5, -3, 0, 9, W({ k: 'sand', base: e.baseC[0], trim: 0x8a5a33, w: 11, door: 1.6 }), 0xe8d2a4); dome(f, -10.5, -7.5, 3.6, 9, 3.2, 0xeed9ac); for (const [x, y, s] of [[4, -9, 3], [13, -6, 4], [3, 1, 2], [14, 6, 3]]) tree(f, x, y, 'dry' + s, (x * 5 + y) & 15);
      for (const [x, y] of [[-15, 1], [-6, 2], [-13, 8]]) box(f, x, y, x + 7, y + 4.6, 0.3, 0.6, null, (u, v) => (u < 0.8 || v < 0.8 || u > 6.2 || v > 3.8 ? 0xb04a3a : h2(u | 0, v | 0, x) < 0.5 ? 0xf0dca0 : 0xe8c878)); for (let q = 0; q < 4; q++) jar(f, -2 + q * 3.2, 10, 0xa85a34, 1.2);
    }],
    // ---- woods and snow ----
    tarkiln: [30, 26, 0, 9, (f) => { // a funnel of turf in which pine roots smoulder; the tar runs out into a trough
      ground(f, -15, -13, 15, 13, 0x9a8258, 0x7a6644, 0.35); drum(f, -2, -4, 9, 7, 14, 0, 4, (u, v) => (h2(u | 0, v | 0) < 0.3 ? 0x6f8a48 : 0x7a6a48), null); drum(f, -2, -4, 7, 1, 14, 4, 8.6, (u, v) => (h2(u | 0, v | 0, 3) < 0.2 ? 0x7a6a48 : 0x4a4034), 0x1c1815); box(f, -3, 4, -1, 11, 0.8, 1.8, 0x6b4b2c, 0x14110f); drum(f, -2, 11.4, 1.9, 1.9, 9, 0, 2.4, 0x6b4b2c, 0x14110f);
      for (let q = 0; q < 5; q++) drum(f, 5 + (q % 3) * 4, 7 + (q / 3 | 0) * 4, 1.7, 1.7, 9, 0, 3.8, (u, v) => (v < 0.8 || v > 3 ? 0x2a2622 : 0x5a4028), 0x1c1815); for (let q = 0; q < 4; q++) for (let r = 0; r < 4 - q; r++) beam(f, 9, -11 + r * 2.4 + q * 1.2, 1 + q * 1.9, 14.6, -11 + r * 2.4 + q * 1.2, 1 + q * 1.9, q & 1 ? 0xb07a4c : 0x8a5a34, 2);
    }],
    trapper: [32, 24, 0, 14, (f, e) => { // a hut of logs, pelts stretched on hoops, a sledge
      box(f, -15, -11, 1, -1, 0, 7, LOG(16, { door: 1.6, dh: 5 }), null); gable(f, -15, -11, 1, -1, 7, 6, 1.8, roof(e, 0.4, 89), LOG(10, { noWin: 1 })); chimney(f, -11, -8, 8, 17, 0x7a746a); for (let q = 0; q < 4; q++) { const x = -12 + q * 7, c = [0x8a5a34, 0xe8e4dc, 0x5a4a40, 0xb8743c][q]; for (const s of [-2.2, 2.2]) post(f, x + s, 4, 7); for (const z of [1, 7]) beam(f, x - 2.2, 4, z, x + 2.2, 4, z); poly([pt(f, x - 1.6, 4.3, 6.4), pt(f, x + 1.6, 4.3, 6.4), pt(f, x + 1.9, 4.3, 3.4), pt(f, x, 4.3, 1.4), pt(f, x - 1.9, 4.3, 3.4)], c); }
      for (const s of [8.6, 11.4]) { beam(f, 3, s, 0.6, 13, s, 0.6, 0x8a6236); beam(f, 13, s, 0.6, 15, s, 2.4, 0x8a6236); } box(f, 4, 8.6, 11, 11.4, 1, 1.8, 0x9a7548, 0xb98f58); box(f, 5, 9, 9, 11, 1.8, 3.6, 0x8a5a34, 0xb8743c); for (let q = 0; q < 3; q++) for (let r = 0; r < 3 - q; r++) beam(f, 5, -10 + r * 2 + q, 1 + q * 1.6, 13, -10 + r * 2 + q, 1 + q * 1.6, q & 1 ? 0x8a5f36 : 0xa9794a, 1.5);
    }],
    herdcamp: [38, 28, 0, 14, (f) => { // tents of hide, a pen of birch poles, a sledge and antlers
      tent(f, -13, 1, 6, 13, 0xb89a72); tent(f, -2.6, -7, 4.6, 10, 0xa88a64); fence(f, 3, -4, 18, 11, 10, 0xb8b0a0); for (const x of [4, 14]) { post(f, x, -11, 7, 0xb8b0a0); } beam(f, 4, -11, 7, 14, -11, 7, 0xb8b0a0); for (let q = 0; q < 5; q++) box(f, 5 + q * 1.8, -11, 6 + q * 1.8, -10.7, 3.4, 7, q & 1 ? 0x9a4a34 : 0xb86a44, 0xb86a44);
      for (const x of [3, 18]) for (const s of [-1, 1]) { beam(f, x, 11, 4, x + s * 2, 11, 7.6, 0xe8dcc0); beam(f, x + s, 11, 5.8, x + s * 0.8, 11, 8, 0xe8dcc0); } for (const s of [11.8, 13.4]) beam(f, -4, s, 0.5, 5, s, 0.5, 0x8a6236); box(f, -3, 11.8, 3, 13.4, 0.8, 1.6, 0x9a7548, 0xb98f58);
    }],
    // ---- rivers, bogs and shores ----
    claypit: [34, 26, 0, 4, (f) => { // steps cut into the bank, wet clay, planks for the barrows
      box(f, -17, -13, 17, 13, 0, 0.4, null, (u, v) => { const x = (u - 17) / 15, y = (v - 12) / 11, d = Math.hypot(x, y) + (h2(u / 3 | 0, v / 3 | 0) - 0.5) * 0.12; return d > 1 ? (h2(u | 0, v | 0) < 0.2 ? 0x9a7a4e : 0xa88a5a) : d > 0.94 ? 0xd08a5c : d > 0.7 ? (h2(u | 0, v | 0) < 0.2 ? 0xa85a38 : 0xb8683f) : d > 0.64 ? 0x8a4228 : d > 0.34 ? 0x9a4f30 : h2(u | 0, v | 0) < 0.15 ? 0xa8bcb4 : 0x6f8a86; });
      box(f, -2, 2, 0.4, 13, 0.4, 0.9, null, (u, v) => ((v | 0) % 5 === 0 ? 0x7a5a38 : 0xa98250)); for (const [x, y] of [[-12, 9], [9, -9], [12, 8]]) pile(f, x, y, 3.4, 3.4, 0xb8683f, 0x9a4f30); for (let q = 0; q < 4; q++) box(f, 5 + (q & 1) * 2.6, 9 + (q >> 1) * 1.8, 7.2 + (q & 1) * 2.6, 10.4 + (q >> 1) * 1.8, 0, 1.3, 0xb8683f, 0xc87a50);
    }],
    pottery: [32, 24, 0, 18, (f, e) => { // a workshop open to the front, a beehive kiln, pots drying in rows
      box(f, -15, -11, 3, -7, 0, 9, wallOf(e, 18, { noWin: 1 }), null); for (const x of [-14, -6, 2]) post(f, x, 0, 8, 0x5a3f26, 2); gable(f, -15.6, -11.6, 3.6, 0.6, 9, 6, 0.8, roof(e, 0.4, 90), PLANK); for (const x of [-10, -2]) { drum(f, x, -3, 1.6, 1.6, 9, 0, 2, 0x7a5a38, 0x9a7548); drum(f, x, -3, 0.8, 1.2, 8, 2, 3.8, 0xb8683f, 0x7a3a22); }
      drum(f, 10, -5, 5, 4.4, 13, 0, 6, W({ k: 'brick', base: 0xb4694a, trim: 0x4a2a20, w: 32, door: 1.6, noWin: 1 })); dome(f, 10, -5, 4.4, 6, 4.6, 0xb4694a); drum(f, 10, -5, 1.4, 1.2, 8, 10, 15, 0x8d4a35, 0x1a1210); for (let y = 0; y < 2; y++) { box(f, -14, 4 + y * 4.4, 14, 6 + y * 4.4, 0.8, 1.4, 0x8a6236, 0xa97b45); for (let q = 0; q < 9; q++) { const x = -12.6 + q * 3.1, c = [0xb4643c, 0xc8855a, 0xd8c8a8, 0x5a80a0][(q * 3 + y) & 3]; drum(f, x, 5 + y * 4.4, 0.8, 1.2, 7, 1.4, 3.6, c, 0x3a221a); } }
    }],
    peatery: [36, 26, 0, 5, (f) => { // black trenches full of brown water, turves in little stacks to dry
      box(f, -18, -13, 18, 13, 0, 0.4, null, (u, v) => { const k = v % 8.6; return u > 3 && u < 25 && k > 1.6 && k < 5.4 ? (k < 2.4 ? 0x2a1f16 : k < 3 ? 0x3f2f20 : h2(u | 0, v | 0) < 0.08 ? 0x8a9a9a : 0x3f4a46) : h2(u / 2 | 0, v / 2 | 0) < 0.3 ? 0x7a7a42 : h2(u | 0, v | 0, 2) < 0.08 ? 0xb87a8a : 0x8f9150; });
      for (let q = 0; q < 9; q++) { const x = 9.6 + (q % 3) * 3.2, y = -10 + (q / 3 | 0) * 7.6; for (let r = 0; r < 3; r++) box(f, x - 1.3 + r * 0.25, y - 1.3 + r * 0.25, x + 1.3 - r * 0.25, y + 1.3 - r * 0.25, 0.3 + r * 1.2, 1.4 + r * 1.2, r & 1 ? 0x4a3626 : 0x5a4430, 0x6b5238); } beam(f, -14, 11, 0.8, -8, 9, 0.8, 0x8a6236); box(f, -8.6, 8, -6.8, 9.4, 0.4, 0.9, 0x9aa2aa, 0xb8c0c8);
    }],
    oysterbeds: [36, 24, 0, 10, (f) => { // a hut on the shore, heaps of shells, racks and baskets
      ground(f, -18, -12, 18, 12, 0xd8c89c, 0xc4b488); box(f, -16, -11, -4, -2, 0, 7, boards(0x8aa0a8, 12, { door: 1.8, dh: 6 }), null); gable(f, -16, -11, -4, -2, 7, 5, 1.2, R('thatch', 0xbfae7a, 91), 0x8aa0a8); pile(f, 5, -6, 5.6, 5, 0xe0dcd4, 0xb0b4c0); pile(f, 12.6, -3.4, 3.8, 3.4, 0xd4d0cc, 0xf2e6ea);
      for (const y of [3, 8.4]) { for (let x = -15; x <= 9; x += 6) post(f, x, y, 5, 0x5f5648); beam(f, -15, y, 5, 9, y, 5, 0x5f5648); for (let x = -14; x < 9; x += 1.8) { beam(f, x, y, 5, x, y, 2.2, 0x8a8a80); lump(f, x, y, 3.4, 0x6f7480, 2); lump(f, x, y, 2, 0xa8acb4, 1); } } for (const x of [12, 15.4]) drum(f, x, 7, 1.4, 1.8, 8, 0, 2.6, 0xa88448, 0xc8ccd4);
    }],
    kelpracks: [38, 24, 0, 8, (f) => { // seaweed on lines, a slow fire that turns it to ash
      ground(f, -19, -12, 19, 12, 0xd4c69c, 0xbcae84); for (const y of [-9, -3, 3]) { for (let x = -17; x <= 9; x += 6.5) post(f, x, y, 6.4, 0x6f6250); beam(f, -17, y, 6.4, 9, y, 6.4, 0x8a7a62); for (let x = -16; x < 9; x += 1.5) { const q = h2(x * 7 | 0, y | 0, 4); beam(f, x, y + 0.2, 6.4, x, y + 0.2, 1.6 + q * 2.4, q < 0.4 ? 0x3f5a34 : q < 0.7 ? 0x5a6a32 : 0x6a4a34, 1); } }
      pile(f, 14, -7, 3.8, 3.6, 0x4a5a34, 0x6a5a38); drum(f, 14, 3, 3, 3, 10, 0, 1.6, 0x8a8478, (u, v) => (Math.hypot(u, v) > 2.2 ? 0x9a9488 : h2(u | 0, v | 0) < 0.4 ? 0xff9a3a : 0x3a3430)); for (let q = 0; q < 4; q++) box(f, -16 + q * 5, 8, -12.6 + q * 5, 10.4, 0, 2.2, 0x9b7443, 0x4a5a34);
    }],
  };
  return { MODELS };
};
