// ---------- TownPlan: the detailed town behind every city, for the town view (LOD 5) ----------
// A city of the simulation is a set of tiles with a street graph (cities.js). TownPlan turns it into a real town at
// TOWN_ART (64) art pixels per tile: curved streets, a paved square, some forty kinds of public buildings, rows of houses
// that face their street (turned to its angle), yards, gardens, and farmland around it. The whole town (all 90 footprint
// tiles) is planned at once from fixed hashes, and every item remembers the footprint tile it belongs to (`k`), so a town
// grows item by item (only items with k < city.size are drawn) and a house never moves when the city grows.
// Render-only: plans live in a WeakMap, never in `state`; the simulation never reads them.
const TOWN_ART = 64;
const TownPlan = (() => {
  const A = TOWN_ART, { h2, mul, mix, hex, box, gable, gableY, hip, drum, dome, frame, pt, line, dot, poly, MAT } = Pix3D;
  const plans = new WeakMap();
  // Every place with a plan: the cities, and each village as a tiny city object of its own (render-only, made from the village once a year)
  const hamlets = new WeakMap(); let townList = [], townState = null, townYear = -1, townCount = -1;
  function hamlet(v) { let c = hamlets.get(v); if (!c) hamlets.set(v, c = { village: v, streets: [], styles: [], ruins: new Map(), castle: null, dock: null, capital: false, industry: v.kind, name: '' }); c.x = v.x; c.y = v.y; c.footprint = v.ground; c.size = v.gone !== undefined ? v.left : villageSize(v); c.gone = v.gone; c.camp = v.camp; c.pop = v.pop; c.homes = v.homes; if (c.sore !== v.ruin) { c.sore = v.ruin; c.ruins = new Map(); if (v.homes) for (const [t, m] of v.homes) if (m[1] === HOME_BURNT) c.ruins.set(t, m[0]); } return c; }
  function towns() { if (townState !== state || townYear !== state.year || townCount !== placesKey()) { townState = state; townYear = state.year; townCount = placesKey(); swallowed(); const here = (c) => !Settlers.coming(c); townList = state.cities.filter(here).concat((state.villages || []).filter(here).map(hamlet)); allList = (state.remains || []).map(r => (r.ground ? hamlet(r) : r)).concat(townList); } return townList; }
  // plans of towns that have just been swallowed by a neighbour: the bigger town keeps their houses
  let lately = [], known = [], knownIn = null;
  function swallowed() { if (knownIn !== state) { knownIn = state; lately = []; } else for (const c of known) if (c.gone === undefined && !state.cities.includes(c)) { const p = plans.get(c); if (p && p.world === world) lately.push(p); if (lately.length > 6) lately.shift(); } known = state.cities.slice(); }
  let allList = []; const all = () => { towns(); return allList; }; // with the ruins of those that were given up (`gone`)
  // ---- surroundings decide what a town is built of ----
  const STYLES = {
    plain: { walls: ['timber', 'timber', 'plaster', 'brick', 'timber'], base: ['#efe2c4', '#e8d6ae', '#f3ead6', '#dcc59a', '#e6cfc0'], trim: ['#5b3b22', '#4a2f1c', '#6d4a2c'], roofs: ['#a8482f', '#b75a37', '#8f3d2b', '#9b6a3c', '#7d4a35'], rk: 'tile', thatch: 0.3, pave: '#a39c8f', dirt: '#b39a6b', stone: '#b5ad9d' },
    coast: { walls: ['plaster', 'plaster', 'timber', 'brick'], base: ['#f6f2e6', '#f0e6d2', '#e3edf0', '#f4dcc4', '#dce9e0'], trim: ['#3f6d8c', '#4b6b57', '#6a4a30'], roofs: ['#46708c', '#c0593a', '#b5492f', '#3f7d7f', '#5b7f9a'], rk: 'tile', thatch: 0.1, pave: '#aaa79c', dirt: '#c0ab7e', stone: '#c4bdaf' },
    forest: { walls: ['log', 'timber', 'log', 'plank'], base: ['#8d643c', '#9c7447', '#7b5531', '#e2d3b0', '#a37d50'], trim: ['#3f2917', '#4a331d'], roofs: ['#5c6b3c', '#6d5236', '#4e5d40', '#7a5a38', '#5e4a36'], rk: 'tile', thatch: 0.25, pave: '#8f8a7c', dirt: '#957f57', stone: '#9a9584' },
    desert: { walls: ['sand', 'sand', 'sand', 'brick'], base: ['#e2c48f', '#d9b67c', '#ecd6aa', '#cfa66c', '#f1e4c6'], trim: ['#8a5a33', '#a06a3a', '#2f7f86'], roofs: ['#d8b981', '#c9a56c', '#e4cc9b', '#b88b55'], rk: 'flat', thatch: 0, pave: '#d2b888', dirt: '#d6b678', stone: '#d9c096' },
    mountain: { walls: ['stone', 'stone', 'timber', 'log'], base: ['#a7a294', '#b6b0a2', '#938f85', '#dccfb2', '#8a6a45'], trim: ['#4a4038', '#5d4630'], roofs: ['#55606c', '#647079', '#4b5058', '#6b5b50'], rk: 'tile', thatch: 0.08, pave: '#8d8980', dirt: '#94866b', stone: '#a29d92' },
    snow: { walls: ['log', 'log', 'stone', 'plank'], base: ['#8a6440', '#77532f', '#9f9a90', '#a5764a'], trim: ['#3c2818', '#e6eef4'], roofs: ['#eef4f8', '#dfe9f1', '#f6fafc', '#6d5a4c'], rk: 'snow', thatch: 0, pave: '#b7bcc0', dirt: '#b3a78f', stone: '#a9a8a4' },
  };
  const surroundings = (c) => (c.village || c).landStyle || 'plain'; // noted when the place was founded (landStyle in cities.js), so that a town is of one style for good
  // The trees people plant in their yards, gardens and along their lanes: those that grow in this country (its style and how warm it is there), never oaks in the snow
  const PLANTED = { snow: [['snowspruce', 'spruce', 'snowspruce', 'pine']], desert: [['palm', 'palm', 'olive', 'dry']], mountain: [['spruce', 'pine', 'birch'], ['pine', 'spruce', 'maple', 'birch'], ['pine', 'cypress', 'oak']],
    coast: [['pine', 'birch', 'spruce'], ['pine', 'oak', 'apple', 'birch'], ['cypress', 'olive', 'palm', 'pine']], forest: [['spruce', 'pine', 'birch'], ['beech', 'oak', 'maple', 'birch'], ['oak', 'cypress', 'willow']], plain: [['birch', 'spruce', 'gold', 'pine'], ['oak', 'apple', 'cherry', 'maple'], ['oak', 'olive', 'cypress']] };
  const plantedAt = (c) => { const L = PLANTED[surroundings(c)], q = clamp((world.temp[c.y * world.size + c.x] - 0.28) / 0.58); return L[Math.min(L.length - 1, q < 0.3 ? 0 : q < 0.72 ? 1 : 2)]; };

  // ---- buildings. Each model draws itself with Pix3D around its frame f (local +y = front). e = the town's style ----
  const W = MAT.wall, R = MAT.roof;
  const roofOf = (e, r, sd) => (e.rk === 'flat' ? R('flat', e.roofC[(r * e.roofC.length) | 0], sd) : e.rk === 'snow' ? R(r < 0.8 ? 'snow' : 'tile', e.roofC[(r * e.roofC.length) | 0], sd) : R('tile', e.roofC[(r * e.roofC.length) | 0], sd));
  const parapet = (f, x0, y0, x1, y1, z, col, h = 2) => { box(f, x0, y0, x1, y0 + 1.5, z, z + h, col, col); box(f, x0, y0, x0 + 1.5, y1, z, z + h, col, col); box(f, x1 - 1.5, y0, x1, y1, z, z + h, col, col); box(f, x0, y1 - 1.5, x1, y1, z, z + h, col, col); };
  const crenels = (f, x0, y0, x1, y1, z, col, st = 5, h = 3) => { // battlements round a flat top
    for (let x = x0; x < x1 - 1; x += st) { box(f, x, y0, x + 2.6, y0 + 1.8, z, z + h, col, mul(col, 1.1)); box(f, x, y1 - 1.8, x + 2.6, y1, z, z + h, col, mul(col, 1.1)); }
    for (let y = y0 + st; y < y1 - 2; y += st) { box(f, x0, y, x0 + 1.8, y + 2.6, z, z + h, col, mul(col, 1.1)); box(f, x1 - 1.8, y, x1, y + 2.6, z, z + h, col, mul(col, 1.1)); }
  };
  const chimney = (f, x, y, z0, z1, col = 0x8d5b48) => {
    const b = Pix3D.mode(), tex = MAT.wall({ k: 'brick', base: col, trim: col, w: 3, noWin: 1 }); if (b && b.plan) return; // (in a ruin the stack often stands alone, down to the hearth)
    if (b) { if (b.stack > 3) Pix3D.whole(() => { const h = Math.min(z1, b.stack); box(f, x - 1.4, y - 1.4, x + 1.4, y + 1.4, 0, h, tex, 0x2b2320); box(f, x - 2.4, y - 1.2, x + 2.4, y + 2.6, 0, 2.6, mul(col, 0.85), 0x3a2e28); }); } else box(f, x - 1.4, y - 1.4, x + 1.4, y + 1.4, z0, z1, tex, 0x2b2320);
  };
  const pole = (f, x, y, z0, z1, col) => { // a flag pole with a flag
    const a = pt(f, x, y, z0), b = pt(f, x, y, z1); line(a, b, 0x4b3a2a);
    for (let j = 0; j < 4; j++) for (let k = 1; k < 7; k++) dot(b[0] + k, b[1], b[2] - j - (k > 3 ? 1 : 0), j === 1 || j === 2 ? mul(col, 1.15) : col);
  };
  const awning = (f, x0, x1, y, z, c1, c2) => poly([pt(f, x0, y, z, 0, 0), pt(f, x1, y, z, x1 - x0, 0), pt(f, x1, y + 5, z - 3, x1 - x0, 5), pt(f, x0, y + 5, z - 3, 0, 5)], MAT.stripes(c1, c2));

  // Houses: 20 shapes x wall kinds x colours x roofs x 1-4 storeys. b = {w, d, sh: shape, r: 5 random numbers, fl}
  const SHAPES = 20;
  // The colour of its walls: the paint of the place, or what the walls are made of
  function wallColour(b, e) {
    const r = b.r, k = e.walls[(r[0] * e.walls.length) | 0]; let base = e.baseC[(r[1] * e.baseC.length) | 0];
    if (k === 'log' || k === 'plank') { if (((base >> 8) & 255) > 150) base = 0x94693f; } else if (k === 'brick') base = r[3] < 0.5 ? 0xb06a4c : 0xc08a60; else if (((base >> 8) & 255) < 115 && k !== 'stone') base = 0xe6d8b8; return base;
  }
  function house(f, b, e, fl) {
    const r = b.r, hw = b.w / 2, hd = b.d / 2, k = e.walls[(r[0] * e.walls.length) | 0], sd = b.sd, fh = 8;
    const base = wallColour(b, e);
    const trim = e.trimC[(r[2] * e.trimC.length) | 0], flat = e.rk === 'flat', shape = flat ? [7, 17, 7, 12, 18][b.sh % 5] : { 7: 0, 12: 15, 17: 14, 18: 16 }[b.sh] ?? b.sh; // (four shapes are only built in the desert)
    const shut = [0x4c7a5a, 0x3f648c, 0x9a3e34, 0xb08a3c][(r[4] * 4) | 0], wt = (w, door, o) => W(Object.assign({ k, base, trim, w, fh, door, seed: sd, shut, dcol: [0x5a3a22, 0x2f5747, 0x7a2f28, 0x35507a][(r[3] * 4) | 0] }, o));
    const thatch = fl === 1 && r[3] < e.thatch, roof = thatch ? R('thatch', 0xc7a44f, sd) : roofOf(e, r[4], sd), gb = W({ k: k === 'stone' || k === 'sand' ? k : k === 'timber' ? 'timber' : 'plank', base: k === 'log' ? base : mul(base, 0.95), trim, w: b.d, noWin: 1, seed: sd });
    const h = fl * fh, rise = Math.max(5, hd * (shape === 8 ? 1.35 : 0.95)) * (e.rk === 'snow' ? 1.2 : 1), walls = [wt(b.w, 1.7), wt(b.d, 0), wt(b.w, 0), wt(b.d, 0)];
    if (shape === 1) { box(f, -hw, -hd, hw, hd, 0, h, walls, null); gableY(f, -hw, -hd, hw, hd, h, hw * 1.05, 1.6, roof, gb); } // gable to the street
    else if (shape === 2) { box(f, -hw, -hd, hw, hd, 0, h, walls, null); hip(f, -hw, -hd, hw, hd, h, Math.min(hw, hd) * 0.95, 1.6, roof); }
    else if (shape === 3) { // L-shape: a wing at the back
      box(f, -hw, -1, hw, hd, 0, h, walls, null); gable(f, -hw, -1, hw, hd, h, rise * 0.62, 1.4, roof, gb);
      box(f, -hw, -hd, -hw + b.w * 0.48, 0, 0, h, walls, null); gableY(f, -hw, -hd, -hw + b.w * 0.48, 1, h, b.w * 0.24, 1.2, roof, gb);
    } else if (shape === 4 && fl > 1) { // upper floors jut out over the street
      box(f, -hw + 1, -hd + 1, hw - 1, hd - 2, 0, fh, W({ k: 'stone', base: e.stoneC, trim, w: b.w - 2, door: 1.7, seed: sd }), null);
      box(f, -hw, -hd, hw, hd, fh, h, walls.map((t, i) => wt(i & 1 ? b.d : b.w, 0)), null); gable(f, -hw, -hd, hw, hd, h, rise, 1.6, roof, gb);
    } else if (shape === 5) { // dormer windows
      box(f, -hw, -hd, hw, hd, 0, h, walls, null); gable(f, -hw, -hd, hw, hd, h, rise, 1.6, roof, gb);
      for (const x of b.w > 15 ? [-hw * 0.45, hw * 0.45] : [0]) { box(f, x - 2.5, hd * 0.2, x + 2.5, hd * 0.75, h, h + 5, W({ k: 'plaster', base, trim, w: 5, gap: 5, fh: 6, seed: sd }), null); gableY(f, x - 2.5, -1, x + 2.5, hd * 0.75, h + 5, 3, 0.8, roof, base); }
    } else if (shape === 6) { // a stair tower at the corner
      box(f, -hw, -hd, hw, hd, 0, h, walls, null); gable(f, -hw, -hd, hw, hd, h, rise, 1.4, roof, gb);
      drum(f, hw - 1, hd - 3, 3.6, 3.6, 10, 0, h + 5, W({ k: k === 'log' ? 'stone' : k, base: k === 'log' ? e.stoneC : base, trim, w: 22, seed: sd }), null); drum(f, hw - 1, hd - 3, 4.6, 0, 10, h + 5, h + 14, roof);
    } else if (shape === 7) { // flat roof with a parapet, a roof terrace and an outside stair
      box(f, -hw, -hd, hw, hd, 0, h, walls, R('flat', mul(base, 0.96), sd)); parapet(f, -hw, -hd, hw, hd, h, mul(base, 1.05));
      if (r[2] > 0.5) { box(f, -hw + 2, -hd + 2, -1, 0, h, h + 7, wt(hw - 1, 0), R('flat', base, sd)); } else for (const x of [-hw + 3, 0]) { line(pt(f, x, -2, h), pt(f, x, -2, h + 6), trim); }
      if (r[2] <= 0.5) poly([pt(f, -hw + 2, -hd + 2, h + 6, 0, 0), pt(f, 1, -hd + 2, h + 6, hw, 0), pt(f, 1, 0, h + 6, hw, hd), pt(f, -hw + 2, 0, h + 6, 0, hd)], MAT.stripes(shut, 0xf0e4c8));
    } else if (shape === 8) { box(f, -hw, -hd, hw, hd, 0, h, walls, null); gable(f, -hw, -hd, hw, hd, h, rise, 2.2, roof, gb); } // steep
    else if (shape === 9) { // shop with an awning and goods in front
      box(f, -hw, -hd, hw, hd, 0, h, walls, null); gable(f, -hw, -hd, hw, hd, h, rise, 1.4, roof, gb);
      awning(f, -hw + 1, hw - 1, hd, 8, shut, 0xf2ead8);
      for (let q = 0; q < 4; q++) { const x = -hw + 2 + q * (b.w - 4) / 3.4; if (Math.abs(x) > 2) box(f, x, hd + 1.5, x + 2.6, hd + 4, 0, 2.6, 0x8a6236, [0xd05a3c, 0xe0b040, 0x6fa04a, 0xb07ab0][(q + (r[0] * 4 | 0)) & 3]); }
    } else if (shape === 10) { // twin gables
      box(f, -hw, -hd, hw, hd, 0, h, walls, null); gableY(f, -hw, -hd, 0, hd, h, hw * 0.55, 0.8, roof, gb); gableY(f, 0, -hd, hw, hd, h, hw * 0.55, 0.8, roof, gb);
    } else if (shape === 11) { // mansard town house
      box(f, -hw, -hd, hw, hd, 0, h, walls, null); hip(f, -hw, -hd, hw, hd, h, 6, 1.2, roof, 0.45);
    } else if (shape === 12) { // domed house
      box(f, -hw, -hd, hw, hd, 0, h, walls, R('flat', mul(base, 0.96), sd)); parapet(f, -hw, -hd, hw, hd, h, mul(base, 1.05)); dome(f, 0, 0, Math.min(hw, hd) * 0.62, h, Math.min(hw, hd) * 0.6, r[2] < 0.5 ? 0x3f9aa0 : 0xf0e6d0);
    } else if (shape === 13) { // lean-to at the side
      box(f, -hw, -hd, hw * 0.45, hd, 0, h, walls, null); gable(f, -hw, -hd, hw * 0.45, hd, h, rise, 1.4, roof, gb);
      box(f, hw * 0.45, -hd * 0.7, hw, hd * 0.8, 0, 6, W({ k: 'plank', base: 0x8a6540, trim, w: 8, noWin: 1 }), null); poly([pt(f, hw * 0.45, -hd * 0.8, 10, 0, 0), pt(f, hw * 0.45, hd * 0.9, 10, b.d, 0), pt(f, hw + 1, hd * 0.9, 5, b.d, 7), pt(f, hw + 1, -hd * 0.8, 5, 0, 7)], roof);
    } else if (shape === 14) { // a round house under a cone
      const q = Math.min(hw, hd), H = Math.min(h, 13); drum(f, 0, 0, q, q, 14, 0, H, wt(q * 6.2, 0), null); box(f, -1.8, q - 1, 1.8, q + 1, 0, 6.6, 0x4a3220, trim); drum(f, 0, 0, q + 2, 0, 14, H, H + q * 1.25 + 2, e.rk === 'snow' ? roof : R('thatch', 0xbf9d4c, sd));
    } else if (shape === 15) { // a wing across the front, two ridges that meet
      box(f, -hw, -hd, hw, 1, 0, h, walls, null); gable(f, -hw, -hd, hw, 1, h, rise * 0.7, 1.4, roof, gb); box(f, -b.w * 0.24, 0, b.w * 0.24, hd, 0, h, walls, null); gableY(f, -b.w * 0.24, -hd * 0.5, b.w * 0.24, hd, h, b.w * 0.24, 1.2, roof, gb);
    } else if (shape === 16) { // low walls under a great roof that nearly touches the ground
      box(f, -hw, -hd, hw, hd, 0, 6, wt(b.w, 1.5, { fh: 9 }), null); gableY(f, -hw, -hd, hw, hd, 6, hw * 1.7, 2, e.rk === 'snow' ? roof : R('thatch', r[2] < 0.4 ? 0x7f9a4a : 0xb89a50, sd), wt(b.w, 0, { fh: 7 }));
    } else if (shape === 17) { // rooms round a small court with a tree
      const q = Math.min(hw, hd) * 0.42, top = R('flat', mul(base, 0.96), sd); box(f, -hw, -hd, hw, -q, 0, h, walls, top); box(f, -hw, q, hw, hd, 0, h, walls, top); box(f, -hw, -q, -q, q, 0, h, walls, top); box(f, q, -q, hw, q, 0, h, walls, top); parapet(f, -hw, -hd, hw, hd, h, mul(base, 1.05)); tree(f, 0, 0, 'bush', sd);
    } else if (shape === 18) { // a tower that catches the wind and cools the rooms below
      box(f, -hw, -hd, hw, hd, 0, h, walls, R('flat', mul(base, 0.96), sd)); parapet(f, -hw, -hd, hw, hd, h, mul(base, 1.05)); const x = r[2] < 0.5 ? -hw + 1 : hw - 6; box(f, x, -hd + 1, x + 5, -hd + 6, 0, h + 13, (u, v) => (v > h + 6 && v < h + 12 && (u | 0) % 2 ? 0x4a3826 : base), mul(base, 1.08));
    } else if (shape === 19) { // a gallery on posts along the front
      box(f, -hw, -hd, hw, hd - 4, 0, h, walls, null); gable(f, -hw, -hd, hw, hd - 4, h, rise * 0.85, 1.4, roof, gb); for (let q = 0; q < 4; q++) line(pt(f, -hw + 0.5 + q * (b.w - 1) / 3, hd - 0.6, 0), pt(f, -hw + 0.5 + q * (b.w - 1) / 3, hd - 0.6, h - 1), trim);
      if (fl > 1) { box(f, -hw, hd - 4, hw, hd, 7.4, 8.4, trim, 0xb08a58); line(pt(f, -hw, hd - 0.4, 11), pt(f, hw, hd - 0.4, 11), trim); } poly([pt(f, -hw - 1, hd - 5, h + 1.6, 0, 0), pt(f, hw + 1, hd - 5, h + 1.6, b.w + 2, 0), pt(f, hw + 1, hd + 0.8, h - 1.4, b.w + 2, 6), pt(f, -hw - 1, hd + 0.8, h - 1.4, 0, 6)], roof);
    } else { box(f, -hw, -hd, hw, hd, 0, h, walls, null); gable(f, -hw, -hd, hw, hd, h, rise, 1.6, roof, gb); }
    if (!flat && shape !== 14 && shape !== 16 && r[1] > 0.25) chimney(f, (r[2] - 0.5) * b.w * 0.6, -hd * 0.35, h, h + rise + 4);
  }

  // Public buildings: [w, d, smallest city size, height for the shadow, draw(f, e, n)]
  const stoneW = (e, w, o) => W(Object.assign({ k: 'stone', base: e.stoneC, trim: mul(e.stoneC, 1.15), w, fh: 10, seed: 3 }, o));
  const colW = (e, w, o) => W(Object.assign({ k: 'plaster', base: mix(e.stoneC, 0xffffff, 0.45), trim: mul(e.stoneC, 1.1), w, fh: 12, tall: 1, seed: 5 }, o));
  const columns = (f, x0, x1, y, z, h, n) => { for (let k = 0; k < n; k++) { const x = x0 + (x1 - x0) * k / (n - 1); box(f, x - 1.1, y - 1.1, x + 1.1, y + 1.1, z, z + h, (u) => (u < 1 ? 0xf4efe2 : 0xd8d0bd), 0xf4efe2); } };
  const spire = (f, x, y, r, z0, z1, tex, n = 4) => { drum(f, x, y, r, 0, n, z0, z1, tex); const p = pt(f, x, y, z1); dot(p[0], p[1], z1 + 1, 0xe9c65a, 2); dot(p[0], p[1], z1 + 3, 0xe9c65a); };
  const clock = (f, x, y, z) => { const p = pt(f, x, y, z); for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) if (j * j + k * k < 6) dot(p[0] + k, p[1] + 0.6, z + j, (k === 0 && j >= 0) || (j === 0 && k > 0) ? 0x2a2420 : 0xf6efd8); };
  const crates = (f, x, y, n, sd) => { for (let q = 0; q < n; q++) { const a = x + h2(q, sd) * 9, b = y + h2(q, sd, 2) * 7, s = 1.6 + h2(q, sd, 3) * 1.4; if (h2(q, sd, 4) < 0.4) drum(f, a, b, s, s, 7, 0, 3.6, 0x8a5a30, 0xa97b45); else box(f, a - s, b - s, a + s, b + s, 0, s * 1.8, MAT.stripes(0x9b7443, 0x805c33), 0xb98f58); } };
  const tree = (f, x, y, kind, sd) => { const p = pt(f, x, y, 0), m = Pix3D.mode(); if (m && m.young !== undefined) kind = Flora.young(kind, m.young); Flora.put(kind, sd, p[0], p[1]); }; // (young: homes.js `works`)
  const PLANK = W({ k: 'plank', base: 0x8d6a44, trim: 0x5b4127, w: 20, noWin: 1 });
  const MODELS = {
    townhall: [44, 26, 8, 46, (f, e, n) => {
      const w = colW(e, 44, { door: 3, dh: 9 }), rf = roofOf(e, 0.1, 1);
      box(f, -22, -13, 22, 10, 0, 24, [w, colW(e, 23), colW(e, 44), colW(e, 23)], null); hip(f, -22, -13, 22, 10, 24, 11, 2, rf);
      box(f, -7, -2, 7, 13, 0, 28, colW(e, 14, { door: 3, dh: 9 }), null); gableY(f, -7, -2, 7, 13, 28, 7, 1, rf, mix(e.stoneC, 0xffffff, 0.45));
      box(f, -4.5, -8, 4.5, 1, 24, 48, stoneW(e, 9, { gap: 9 }), null); clock(f, 0, 1, 42); spire(f, 0, -3.5, 7, 48, 64, rf); pole(f, -18, 0, 34, 48, n.col); pole(f, 18, 0, 34, 48, n.col);
    }],
    palace: [56, 46, 1, 60, (f, e, n) => { // the capital: a keep with four towers, a great hall and a forecourt
      const st = (w, o) => stoneW(e, w, Object.assign({ base: mix(e.stoneC, 0xffffff, 0.25) }, o)), rf = roofOf(e, 0.05, 2), tw = (x, y, r, h) => { drum(f, x, y, r, r, 12, 0, h, st(40), 0x8a8478); drum(f, x, y, r + 1.4, r + 1.4, 12, h, h + 4, st(40, { noWin: 1 }), 0x8a8478); spire(f, x, y, r + 2.4, h + 4, h + 20, rf, 12); };
      box(f, -28, -23, 28, 23, 0, 9, st(56, { noWin: 1, door: 4, dh: 8 }), 0xb9ad93); crenels(f, -28, -23, 28, 23, 9, e.stoneC);
      box(f, -24, -19, 24, 19, 9, 9.2, null, MAT.slabs(0xc3b69a));
      tw(-24, -19, 6, 34); tw(24, -19, 6, 34);
      box(f, -17, -18, 17, 4, 9, 38, [st(34, { door: 3, dh: 9 }), st(22), st(34), st(22)], 0x9a9384); crenels(f, -17, -18, 17, 4, 38, e.stoneC); hip(f, -13, -15, 13, 1, 38, 12, 0, rf);
      box(f, -6, -14, 6, -3, 38, 58, st(12), 0x9a9384); crenels(f, -6, -14, 6, -3, 58, e.stoneC, 4); spire(f, 0, -8.5, 6, 58, 76, rf, 8); pole(f, 0, -8, 76, 88, n.col);
      box(f, -24, 6, -14, 18, 9, 20, W({ k: e.walls[0], base: e.baseC[0], trim: e.trimC[0], w: 10 }), null); gableY(f, -24, 6, -14, 18, 20, 6, 1, rf, e.baseC[0]);
      box(f, 14, 6, 24, 18, 9, 20, W({ k: e.walls[0], base: e.baseC[1], trim: e.trimC[0], w: 10 }), null); gableY(f, 14, 6, 24, 18, 20, 6, 1, rf, e.baseC[1]);
      tw(-26, 21, 5, 22); tw(26, 21, 5, 22); pole(f, -8, 24, 9, 24, n.col); pole(f, 8, 24, 9, 24, n.col);
    }],
    cathedral: [34, 54, 26, 60, (f, e) => { // nave to the front with two towers, transept, spire over the crossing
      const st = (w, o) => stoneW(e, w, Object.assign({ base: mix(e.stoneC, 0xfff4dc, 0.35), fh: 16, tall: 1, glass: 0x4b6fb0 }, o)), rf = roofOf(e, 0.3, 4);
      box(f, -8, -24, 8, 22, 0, 28, [st(16), st(46), st(16), st(46)], null); gableY(f, -8, -24, 8, 22, 28, 12, 1, rf, st(16, { noWin: 1 }));
      box(f, -13, -20, 13, 20, 0, 14, [st(26), st(40, { fh: 13 }), st(26), st(40, { fh: 13 })], R('metal', 0x7b8a86));
      box(f, -17, -14, 17, 0, 0, 28, [st(34), st(14), st(34), st(14)], null); gable(f, -17, -14, 17, 0, 28, 11, 1, rf, st(14, { noWin: 1 }));
      drum(f, 0, -7, 4, 4, 8, 28, 44, st(20)); spire(f, 0, -7, 5, 44, 70, rf, 8);
      for (const x of [-12, 12]) { box(f, x - 5, 16, x + 5, 27, 0, 46, st(10, { gap: 10 }), 0x9a9384); spire(f, x, 21.5, 7.4, 46, 68, rf); }
      box(f, -7, 22, 7, 27, 0, 30, st(14, { door: 3, dh: 10, noWin: 1 }), 0xbab09a);
      const p = pt(f, 0, 27.4, 21); for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) if (j * j + k * k < 18) dot(p[0] + k, p[1], 21 + j, j * j + k * k > 11 ? 0xe8dfc8 : [0x4b7fd0, 0xd05a50, 0xe8c04a, 0x5aa070][(Math.abs(k) + Math.abs(j)) & 3]);
      for (let y = -16; y < 14; y += 7) for (const x of [-15, 15]) box(f, x - 1, y, x + 1, y + 2, 0, 12, e.stoneC, mul(e.stoneC, 1.1)); // buttresses
    }],
    church: [20, 30, 5, 40, (f, e) => {
      const st = (w, o) => stoneW(e, w, Object.assign({ fh: 12, tall: 1, glass: 0x4b6fb0 }, o)), rf = roofOf(e, 0.5, 6);
      box(f, -7, -15, 7, 8, 0, 15, [st(14), st(23), st(14), st(23)], null); gableY(f, -7, -15, 7, 8, 15, 9, 1.2, rf, st(14, { noWin: 1 }));
      box(f, -4.5, 6, 4.5, 15, 0, 28, st(9, { door: 2, dh: 7, gap: 9 }), null); spire(f, 0, 10.5, 6.6, 28, 48, rf);
      box(f, 7, -10, 11, -2, 0, 8, st(8), R('metal', 0x7b8a86));
    }],
    mosque: [30, 30, 5, 40, (f, e) => { // desert towns pray under domes
      const w = W({ k: 'sand', base: 0xf0dfb8, trim: 0x2f8a90, w: 26, fh: 14, tall: 1, door: 3, dh: 9 });
      box(f, -13, -13, 13, 11, 0, 16, w, 0xe2cd9c); parapet(f, -13, -13, 13, 11, 16, 0xf3e6c6); drum(f, 0, -1, 9, 9, 14, 16, 21, 0xf0dfb8); dome(f, 0, -1, 9.5, 21, 11, MAT.stripes(0x36a0a6, 0x2b8489, 3), 0.1); { const p = pt(f, 0, -1, 32); dot(p[0], p[1], 34, 0xe9c65a, 2); }
      for (const [x, y] of [[-13, 11], [13, 11], [13, -13]]) { drum(f, x, y, 2.6, 2.2, 10, 0, 38, MAT.stripes(0xf3e6c6, 0xe0c996, 3)); drum(f, x, y, 3.6, 3.6, 10, 30, 32, 0x2f8a90, 0xe0c996); dome(f, x, y, 2.6, 38, 5, 0x36a0a6, 0.15); }
    }],
    court: [38, 26, 24, 30, (f, e) => { // court of law: steps, columns, pediment
      const w = 0xe9e2d0; box(f, -19, -13, 19, 13, 0, 3, MAT.slabs(0xd2c9b4, 3), 0xe0d8c4); box(f, -17, -12, 17, 5, 3, 20, colW(e, 34, { door: 3, dh: 9 }), null);
      columns(f, -16, 16, 10, 3, 16, 7); box(f, -18, -13, 18, 12, 19, 22, w, null); gableY({ x: f.x, y: f.y, c: f.c, s: f.s, a: f.a }, -18, -13, 18, 12, 22, 8, 0.5, roofOf(e, 0.4, 8), (u, v) => (v > 1.5 && Math.abs(u - 18) < 9 - v && h2(u | 0, v | 0) < 0.4 ? 0xb9ae94 : w));
      const p = pt(f, 0, 12, 31); line([p[0] - 3, p[1], 34], [p[0] + 3, p[1], 34], 0xd8b24a); line([p[0], p[1], 30], [p[0], p[1], 35], 0xd8b24a); dot(p[0] - 3, p[1], 32.5, 0xd8b24a, 2); dot(p[0] + 3, p[1], 32.5, 0xd8b24a, 2);
    }],
    guildhall: [34, 22, 12, 36, (f, e, n) => {
      const w = (o) => W(Object.assign({ k: e.walls[0] === 'log' ? 'timber' : e.walls[0], base: e.baseC[2 % e.baseC.length], trim: e.trimC[0], w: 34, fh: 10, shut: n.col }, o)), rf = roofOf(e, 0.7, 9);
      box(f, -17, -11, 17, 9, 0, 10, stoneW(e, 34, { door: 3, dh: 7, gap: 5 }), null); box(f, -17, -11, 17, 11, 10, 30, w({ gap: 5 }), null);
      for (const x of [-11.3, 0, 11.3]) gableY(f, x - 5.7, -11, x + 5.7, 11, 30, 10, 0.6, rf, w({ w: 11, noWin: 1 })); pole(f, 0, 11, 40, 52, n.col);
    }],
    market: [36, 24, 6, 14, (f, e) => { // open market hall on posts, stalls round it
      for (let x = -14; x <= 14; x += 7) for (const y of [-8, 6]) box(f, x - 0.8, y - 0.8, x + 0.8, y + 0.8, 0, 9, 0x6a4a2c, 0x6a4a2c);
      crates(f, -11, -6, 5, 1); crates(f, 3, -6, 5, 7); hip(f, -15, -10, 15, 7, 9, 8, 1.5, roofOf(e, 0.2, 12));
      const cs = [[0xc6463a, 0xf2ead8], [0x3f74a8, 0xf2ead8], [0x4c8a4a, 0xf3e3b0], [0xd9a53a, 0xf2ead8]];
      for (let q = 0; q < 4; q++) { const x = -17 + q * 9; box(f, x, 12, x + 7, 14, 0, 3, 0x8a6236, [0xd05a3c, 0xe0b040, 0x6fa04a, 0xd8d0c0][q]); line(pt(f, x, 15, 0), pt(f, x, 15, 6), 0x5a3f26); line(pt(f, x + 7, 15, 0), pt(f, x + 7, 15, 6), 0x5a3f26); awning(f, x - 0.5, x + 7.5, 10.5, 9, cs[q][0], cs[q][1]); }
    }],
    library: [36, 30, 34, 28, (f, e) => { // college round a court
      const w = (n) => stoneW(e, n, { fh: 9, gap: 5 }), rf = roofOf(e, 0.55, 13);
      box(f, -18, -15, 18, -7, 0, 18, w(36), null); gable(f, -18, -15, 18, -7, 18, 5, 1, rf, w(8));
      box(f, -18, -7, -10, 15, 0, 18, w(22), null); gableY(f, -18, -7, -10, 15, 18, 5, 1, rf, w(8)); box(f, 10, -7, 18, 15, 0, 18, w(22), null); gableY(f, 10, -7, 18, 15, 18, 5, 1, rf, w(8));
      box(f, -10, 11, 10, 15, 0, 10, W({ k: 'stone', base: e.stoneC, trim: 0xe0d8c4, w: 20, door: 3, dh: 8, noWin: 1 }), e.stoneC); crenels(f, -10, 11, 10, 15, 10, e.stoneC, 4, 2);
      box(f, -10, -7, 10, 11, 0, 0.3, null, 0x7fae58); drum(f, 0, 1, 3, 3, 10, 0, 2, 0xc9c0aa, 0x5a9cc0); dome(f, 0, -11, 5, 20, 6, 0x4f8f86); 
    }],
    arena: [48, 42, 50, 20, (f, e) => { // round theatre with rows of seats
      const o = MAT.wall({ k: 'stone', base: mix(e.stoneC, 0xfff0d0, 0.3), trim: 0x4a4238, glass: 0x4a4238, w: 150, fh: 9, gap: 6, tall: 1 });
      drum(f, 0, 0, 21, 21, 26, 0, 19, o); for (let q = 0; q < 6; q++) drum(f, 0, 0, 21 - q * 2, 19 - q * 2, 26, 19 - q * 3, 19 - q * 3 - 0.01, (q & 1) ? 0xc4b797 : 0xd9ccac);
      for (let q = 0; q < 6; q++) drum(f, 0, 0, 19 - q * 2, 19 - q * 2, 26, 16 - q * 3, 19 - q * 3, 0xb0a284); drum(f, 0, 0, 9, 9, 20, 0, 0.5, null, 0xe0c98c);
    }],
    baths: [32, 24, 40, 20, (f, e) => {
      box(f, -16, -12, 16, 12, 0, 11, colW(e, 32, { door: 2.5, dh: 8 }), 0xd9d0ba); parapet(f, -16, -12, 16, 12, 11, 0xe6dfcd);
      dome(f, -8, -3, 6, 11, 6, 0x4f9a96); dome(f, 7, -3, 7.5, 11, 8, 0x4f9a96); box(f, -13, 4, 13, 10, 11, 11.2, null, (u, v) => (h2(u | 0, v | 0) < 0.2 ? 0xa8dce8 : 0x5fb4cc)); columns(f, -14, 14, 11, 0, 11, 6);
    }],
    drill: [72, 48, 7, 4, (f, e, n) => { // the training ground: sand, a rail, dummies along the back, archery butts on the right, racks of weapons
      box(f, -36, -24, 36, 24, 0, 0.3, null, (u, v) => { const r = h2(u | 0, v | 0); return u < 1.5 || v < 1.5 || u > 70.5 || v > 46.5 ? 0x9a8458 : r < 0.1 ? 0xa58d62 : r > 0.95 ? 0xcdb888 : (v | 0) % 9 === 4 && u > 12 && u < 52 && v > 14 && h2(u >> 2, v | 0) < 0.6 ? 0xad9566 : 0xb99f70; });
      const rail = (x0, y0, x1, y1) => { const m = Math.round(Math.hypot(x1 - x0, y1 - y0) / 6); for (let q = 0; q <= m; q++) { const x = x0 + (x1 - x0) * q / m, y = y0 + (y1 - y0) * q / m; line(pt(f, x, y, 0), pt(f, x, y, 4), 0x5f4428); } line(pt(f, x0, y0, 3), pt(f, x1, y1, 3), 0x7a5a38); };
      rail(-35, -23, 35, -23); rail(-35, -23, -35, 23); rail(35, -23, 35, 23); rail(-35, 23, -8, 23); rail(8, 23, 35, 23);
      for (let x = -24; x < 16; x += 8) { line(pt(f, x, -17, 0), pt(f, x, -17, 8), 0x6b4b2c); line(pt(f, x - 3, -17, 6), pt(f, x + 3, -17, 6), 0x8a6236); const p = pt(f, x, -17, 3); dot(p[0], p[1], 7, 0xd8b878, 2); }
      for (const y of [-14, -4, 6]) { box(f, 28, y - 3, 31, y + 3, 0, 7, 0xd8bc72, 0xe4cc88); const p = pt(f, 28, y, 4); dot(p[0], p[1], 5, 0xf0ece0, 1.6); dot(p[0], p[1], 6, 0xc23a2e, 0.8); }
      for (const y of [-8, 6]) { line(pt(f, -32, y, 0), pt(f, -32, y, 5), 0x5f4428); line(pt(f, -32, y + 8, 0), pt(f, -32, y + 8, 5), 0x5f4428); line(pt(f, -32, y, 4), pt(f, -32, y + 8, 4), 0x7a5a38); for (let q = 1; q < 8; q += 2) line(pt(f, -31, y + q, 0), pt(f, -32, y + q, 9), 0xb8c0c8); }
      pole(f, -12, 22, 0, 22, n.col); pole(f, 12, 22, 0, 22, n.col);
    }],
    drillS: [44, 32, 7, 4, (f, e, n) => { // a small one: sand, a rail, three dummies and one butt
      box(f, -22, -16, 22, 16, 0, 0.3, null, (u, v) => { const r = h2(u | 0, v | 0); return u < 1.5 || v < 1.5 || u > 42.5 || v > 30.5 ? 0x9a8458 : r < 0.1 ? 0xa58d62 : r > 0.95 ? 0xcdb888 : 0xb99f70; });
      const rail = (x0, y0, x1, y1) => { const m = Math.round(Math.hypot(x1 - x0, y1 - y0) / 6); for (let q = 0; q <= m; q++) { const x = x0 + (x1 - x0) * q / m, y = y0 + (y1 - y0) * q / m; line(pt(f, x, y, 0), pt(f, x, y, 4), 0x5f4428); } line(pt(f, x0, y0, 3), pt(f, x1, y1, 3), 0x7a5a38); };
      rail(-21, -15, 21, -15); rail(-21, -15, -21, 15); rail(21, -15, 21, 15); rail(-21, 15, -6, 15); rail(6, 15, 21, 15);
      for (let x = -14; x < 8; x += 8) { line(pt(f, x, -10, 0), pt(f, x, -10, 8), 0x6b4b2c); line(pt(f, x - 3, -10, 6), pt(f, x + 3, -10, 6), 0x8a6236); const p = pt(f, x, -10, 3); dot(p[0], p[1], 7, 0xd8b878, 2); }
      box(f, 15, -11, 18, -5, 0, 7, 0xd8bc72, 0xe4cc88); const p = pt(f, 15, -8, 4); dot(p[0], p[1], 5, 0xf0ece0, 1.6); dot(p[0], p[1], 6, 0xc23a2e, 0.8); pole(f, -8, 14, 0, 20, n.col);
    }],
    barracks: [44, 30, 20, 18, (f, e, n) => {
      const w = stoneW(e, 44, { fh: 9 }), rf = roofOf(e, 0.9, 15);
      box(f, -22, -15, 22, -5, 0, 14, w, null); gable(f, -22, -15, 22, -5, 14, 6, 1.4, rf, w); box(f, -22, -5, -14, 13, 0, 11, w, null); gableY(f, -22, -5, -14, 13, 11, 5, 1.2, rf, w);
      box(f, -14, -5, 22, 14, 0, 0.3, null, (u, v) => (h2(u | 0, v | 0) < 0.12 ? 0xa58d62 : 0xb99f70)); for (let x = -13; x < 22; x += 3) line(pt(f, x, 14, 0), pt(f, x, 14, 5), 0x6b4b2c); line(pt(f, -13, 14, 3), pt(f, 22, 14, 3), 0x6b4b2c);
      for (const x of [-4, 4, 12]) { line(pt(f, x, 4, 0), pt(f, x, 4, 6), 0x8a6236); line(pt(f, x - 2, 4, 4), pt(f, x + 2, 4, 4), 0x8a6236); const p = pt(f, x, 4, 0); dot(p[0], p[1], 7, 0xd8b878, 2); } // training dummies
      for (const x of [2, 14]) { drum(f, x, -3, 2.2, 2.2, 10, 1, 1.5, 0xd8d0c0, 0xd8d0c0); } pole(f, 18, 0, 0, 24, n.col);
    }],
    prison: [22, 22, 30, 30, (f, e) => { const w = stoneW(e, 22, { base: mul(e.stoneC, 0.8), gap: 7, glass: 0x15120f }); box(f, -11, -11, 11, 11, 0, 20, w, 0x5d584e); crenels(f, -11, -11, 11, 11, 20, mul(e.stoneC, 0.8)); drum(f, 6, -6, 4.5, 4.5, 10, 0, 32, w, 0x5d584e); }],
    hospital: [34, 22, 28, 22, (f, e) => { const w = W({ k: 'plaster', base: 0xf1ece0, trim: 0xb7a98c, w: 34, fh: 10, door: 2 }), rf = roofOf(e, 0.15, 17); box(f, -17, -11, 17, 1, 0, 20, w, null); gable(f, -17, -11, 17, 1, 20, 7, 1.4, rf, w); box(f, -5, 0, 5, 11, 0, 16, w, null); gableY(f, -5, 0, 5, 11, 16, 6, 1, rf, 0xf1ece0); const p = pt(f, 0, 11.5, 18); dot(p[0], p[1], 19, 0xc03a34, 2); line([p[0] - 2, p[1], 18], [p[0] + 2, p[1], 18], 0xc03a34); line([p[0], p[1], 15], [p[0], p[1], 21], 0xc03a34); }],
    mint: [26, 20, 36, 22, (f, e) => { box(f, -13, -10, 13, 10, 0, 18, stoneW(e, 26, { door: 2.4, dh: 8, gap: 5 }), null); hip(f, -13, -10, 13, 10, 18, 8, 1.4, R('metal', 0xb08d3c), 0.4); const p = pt(f, 0, 10.5, 13); for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) if (j * j + k * k < 6) dot(p[0] + k, p[1], 13 + j, j * j + k * k < 2 ? 0xb8862a : 0xf0cc58); chimney(f, 8, -5, 18, 34); }],
    inn: [28, 20, 5, 28, (f, e, n) => { const w = (x, o) => W(Object.assign({ k: e.walls[0], base: e.baseC[1], trim: e.trimC[0], w: x, shut: 0x9a3e34 }, o)), rf = roofOf(e, 0.35, 18); box(f, -14, -10, 14, 8, 0, 18, [w(28, { door: 2 }), w(18), w(28), w(18)], null); if (e.rk === 'flat') parapet(f, -14, -10, 14, 8, 18, e.baseC[1]); gable(f, -14, -10, 14, 8, 18, 9, 1.6, rf, w(18, { noWin: 1 })); gableY(f, -5, 0, 5, 9, 18, 7, 0.8, rf, w(10, {})); line(pt(f, 11, 8, 12), pt(f, 11, 12, 12), 0x3a2a1a); { const p = pt(f, 11, 12, 0); for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) dot(p[0] + k - 1, p[1], 11 - j, (j + k) & 1 ? 0xd8b24a : 0x9a3e34); } chimney(f, -9, -4, 18, 34); for (const x of [-9, 6]) { drum(f, x, 12, 2.4, 2.4, 8, 3, 3.5, 0x8a6236, 0xa97b45); } }],
    smithy: [24, 18, 4, 16, (f, e) => { box(f, -12, -9, 3, 8, 0, 11, stoneW(e, 15, { door: 2 }), null); gable(f, -12, -9, 3, 8, 11, 7, 1.4, roofOf(e, 0.8, 19), 0x8d6a44); for (const [x, y] of [[11, -7], [11, 7]]) line(pt(f, x, y, 0), pt(f, x, y, 8), 0x5a3f26, 2); box(f, 4, -7, 8, -2, 0, 6, 0x6d5a50, 0xff8a2a); poly([pt(f, 3, -9, 11, 0, 0), pt(f, 3, 8, 11, 17, 0), pt(f, 13, 8, 8, 17, 10), pt(f, 13, -9, 8, 0, 10)], R('tile', 0x6a5648)); box(f, 6, 9, 10, 11, 0, 3, 0x3d4148, 0x6a7078); chimney(f, -2, -6, 11, 28); crates(f, -9, 11, 3, 4); }],
    warehouse: [34, 22, 14, 22, (f, e) => { const w = W({ k: 'plank', base: 0x8d6a44, trim: 0x4f3822, w: 34, fh: 11, door: 4, dh: 9, gap: 11 }); box(f, -17, -11, 17, 8, 0, 15, w, null); gable(f, -17, -11, 17, 8, 15, 9, 1.6, roofOf(e, 0.6, 21), PLANK); line(pt(f, 0, 8, 20), pt(f, 0, 13, 20), 0x4f3822, 2); line(pt(f, 0, 13, 20), pt(f, 0, 13, 9), 0xd0c0a0); { const p = pt(f, 0, 13, 0); dot(p[0], p[1], 7, 0xb98f58, 4); } crates(f, -15, 12, 7, 5); crates(f, 6, 12, 6, 9); }],
    granary: [24, 22, 6, 22, (f) => { for (const [x, y] of [[-6, -5], [6, -5], [0, 5]]) { drum(f, x, y, 5, 5.4, 12, 0, 14, W({ k: 'plank', base: 0xb78f56, trim: 0x6b4b2c, w: 32, noWin: 1 })); drum(f, x, y, 6.6, 0, 12, 14, 23, R('thatch', 0xcfae58)); } }],
    windmill: [18, 18, 6, 34, (f, e) => { drum(f, 0, 0, 7, 4.6, 12, 0, 24, W({ k: 'plaster', base: 0xeee4cc, trim: 0x6b4b2c, w: 40, door: 2, fh: 9 })); drum(f, 0, 0, 5.8, 0, 12, 24, 31, R('tile', 0x7a4a35)); }],
    watermill: [24, 18, 9, 22, (f, e) => { box(f, -12, -9, 6, 8, 0, 14, stoneW(e, 18, { door: 2 }), null); gable(f, -12, -9, 6, 8, 14, 9, 1.4, roofOf(e, 0.45, 23), PLANK); for (let q = 0; q < 12; q++) { const a = q / 12 * 6.283; line(pt(f, 9, 0, 7), pt(f, 9, Math.cos(a) * 7, 7 + Math.sin(a) * 7), 0x6b4b2c); line(pt(f, 9, Math.cos(a) * 7, 7 + Math.sin(a) * 7), pt(f, 9, Math.cos(a + 0.52) * 7, 7 + Math.sin(a + 0.52) * 7), 0x8a6236, 2); } }],
    sawmill: [36, 24, 5, 14, (f, e) => { for (const x of [-14, 0, 14]) for (const y of [-9, 4]) line(pt(f, x, y, 0), pt(f, x, y, 9), 0x5a3f26, 2); box(f, -10, -4, 8, -1, 0, 4, 0x8a6236, 0xc99a5a); { const p = pt(f, 0, 0, 0); for (let a = 0; a < 6.3; a += 0.25) dot(p[0] + Math.cos(a) * 3, p[1], 5 + Math.sin(a) * 3, 0xc8ced4); } gable(f, -15, -10, 15, 5, 9, 7, 1.4, roofOf(e, 0.6, 25), PLANK); for (let q = 0; q < 3; q++) for (let r = 0; r < 3 - q; r++) { const y = 9 + r * 3 + q * 1.5; line(pt(f, -16, y, 1.5 + q * 2.6), pt(f, -2, y, 1.5 + q * 2.6), 0x8a5f36, 3); { const p = pt(f, -2, y, 0); dot(p[0], p[1], 1.5 + q * 2.6, 0xe0b878, 2); } } box(f, 4, 8, 16, 14, 0, 4, MAT.stripes(0xd0a468, 0xb58a50, 1), 0xdcb478); }],
    keep: [46, 42, 1, 56, (f, e, n) => { // the tower of a small castle: a square keep with corner turrets, a hall built against it, a well house
      const st = stoneW(e, 54, { door: 3, dh: 9 }), top = 0xb4aa98; box(f, -12, -16, 14, 8, 0, 36, st, 0x9a9184); for (let q = 0; q < 6; q++) for (const y of [-16, 7]) box(f, -12 + q * 4.6, y, -9.6 + q * 4.6, y + 1.4, 36, 39, top, 0xcfc6b4); for (let q = 0; q < 6; q++) for (const x of [-12, 12.6]) box(f, x, -16 + q * 4.4, x + 1.4, -13.6 + q * 4.4, 36, 39, top, 0xcfc6b4);
      for (const [x, y] of [[-12, -16], [14, -16], [-12, 8], [14, 8]]) { drum(f, x, y, 4, 3.8, 10, 0, 41, stoneW(e, 24, { noWin: 1 })); drum(f, x, y, 4.8, 0, 10, 41, 49, roofOf(e, 0.3, 41)); }
      box(f, -23, 0, -12, 17, 0, 11, stoneW(e, 11, { door: 2 }), null); gable(f, -23, 0, -12, 17, 11, 7, 1.2, roofOf(e, 0.55, 42), PLANK); pole(f, 1, -4, 36, 56, n.col); crates(f, 16, 14, 5, 6);
    }],
    adit: [38, 30, 5, 22, (f) => { // a gallery into the hill: a mound of rock, a timbered mouth, rails and an ore cart
      const rock = (u, v) => [0x8a8376, 0x7a7468, 0x968f80, 0x6b665c][(h2(u / 3 | 0, v / 3 | 0) * 4) | 0]; drum(f, 0, -7, 18, 9, 11, 0, 12, rock, 0x8f8878); drum(f, -2, -8, 9, 3, 9, 12, 20, rock, 0x7d8a5a);
      box(f, -5, 2, 5, 9, 0, 10, 0x14100d, 0x5a4028); for (const x of [-5, 5]) line(pt(f, x, 9.4, 0), pt(f, x, 9.4, 11), 0x8a6236, 2); line(pt(f, -7, 9.4, 11), pt(f, 7, 9.4, 11), 0x9b7443, 3);
      for (const x of [-2, 2]) line(pt(f, x, 9, 0.5), pt(f, x + 4, 15, 0.5), 0x4a4a50); box(f, 1, 10, 7, 14, 1, 5, 0x5b4630, 0xc08a3c); for (let q = 0; q < 4; q++) dot(...pt(f, 2 + q * 1.4, 12, 6).slice(0, 3), [0xd09a4a, 0x9a9488][q & 1], 2);
    }],
    spoil: [36, 28, 4, 14, (f) => { // heaps of waste rock, the fresh one with a plank way up to it
      const rub = (a, b) => (u, v) => (h2(u / 2 | 0, v / 2 | 0) < 0.22 ? b : h2(u | 0, v | 0, 3) < 0.4 ? mul(a, 0.88) : a); drum(f, -8, -4, 10, 1.5, 11, 0, 12, rub(0x8a8174, 0xa89c86)); drum(f, 8, -6, 8, 1.2, 10, 0, 9, rub(0x7c7266, 0xb8763c)); drum(f, 2, 7, 7, 1, 9, 0, 6, rub(0x968a78, 0x6b6258)); line(pt(f, 16, 10, 0), pt(f, -4, -1, 11), 0xa98a5a, 2); box(f, -1, 0, 3, 3, 9, 12, 0x5b4630, 0x8f8878);
    }],
    smelter: [30, 24, 6, 26, (f) => { // a smelting house: a furnace with a tall chimney, charcoal and bars
      box(f, -14, -11, 3, 4, 0, 10, W({ k: 'brick', base: 0x9a5a44, trim: 0x4a2a20, w: 17, door: 3, noWin: 1 }), null); gable(f, -14, -11, 3, 4, 10, 6, 1.2, R('tile', 0x5f4a40), 0x9a5a44); drum(f, 8, -4, 6, 4, 12, 0, 15, 0x8d5a48, 0x3a2620); drum(f, 8, -4, 2.8, 2.4, 9, 15, 27, 0x7a4a3a, 0x1a1210); box(f, 6, 1.5, 10, 3, 0, 4, 0xffa040, 0xffc860);
      drum(f, -9, 9, 4, 0.6, 9, 0, 4, 0x2e2a28); for (let q = 0; q < 4; q++) box(f, 1 + q * 2.6, 7, 2.8 + q * 2.6, 11, 0, 2, 0xb0743c, 0xd89a58);
    }],
    mine: [34, 28, 5, 24, (f) => { for (const [x, y] of [[-5, -6], [5, -6], [-5, 4], [5, 4]]) line(pt(f, x, y, 0), pt(f, x * 0.35, -1, 24), 0x6b4b2c, 2); line(pt(f, -4, -1, 12), pt(f, 4, -1, 12), 0x6b4b2c, 2); for (let a = 0; a < 6.3; a += 0.2) { const p = pt(f, 0, -1, 0); dot(p[0] + Math.cos(a) * 3.6, p[1], 25 + Math.sin(a) * 3.6, 0x3a3a3e); } box(f, -4, -4, 4, 3, 0, 2, 0x4f3822, 0x120e0b); drum(f, -12, 6, 7, 1, 9, 0, 7, (u, v) => (h2(u / 2 | 0, v / 2 | 0) < 0.25 ? 0xb8763c : 0x7d7468)); line(pt(f, 6, 8, 0.5), pt(f, 17, 12, 0.5), 0x4a4a50); box(f, 9, 7, 14, 11, 1, 4, 0x5b4630, 0xc08a3c); box(f, 7, -13, 17, -4, 0, 9, PLANK, null); gable(f, 7, -13, 17, -4, 9, 5, 1, R('tile', 0x6a5648), PLANK); }],
    kiln: [22, 18, 16, 20, (f) => { for (const x of [-6, 5]) { drum(f, x, -2, 6, 3, 12, 0, 13, W({ k: 'brick', base: 0xb4694a, trim: 0x4a2a20, w: 36, door: 2, noWin: 1 })); drum(f, x, -2, 2.4, 2.4, 8, 13, 18, 0x8d4a35, 0x1a1210); } for (let q = 0; q < 6; q++) box(f, -10 + q * 3.4, 6, -7.4 + q * 3.4, 8.5, 0, 2 + (q & 1) * 2, 0xb4694a, 0xc98060); }],
    ranch: [38, 26, 4, 16, (f, e) => { box(f, -19, -13, 2, -2, 0, 11, W({ k: 'plank', base: 0x9a3f32, trim: 0xe8dcc4, w: 21, door: 3.5, dh: 8 }), null); hip(f, -19, -13, 2, -2, 11, 9, 1.4, roofOf(e, 0.65, 27), 0.3); for (let x = -19; x <= 19; x += 4) { line(pt(f, x, 13, 0), pt(f, x, 13, 4), 0x7a5a38); } for (let y = -1; y <= 13; y += 4) { line(pt(f, 19, y, 0), pt(f, 19, y, 4), 0x7a5a38); line(pt(f, -19, y, 0), pt(f, -19, y, 4), 0x7a5a38); } line(pt(f, -19, 13, 3), pt(f, 19, 13, 3), 0x8a6a45); line(pt(f, 19, -1, 3), pt(f, 19, 13, 3), 0x8a6a45); line(pt(f, -19, -1, 3), pt(f, -19, 13, 3), 0x8a6a45); drum(f, 11, -8, 4, 4, 10, 0, 16, W({ k: 'plank', base: 0xb9a88a, trim: 0x6b4b2c, w: 25, noWin: 1 })); dome(f, 11, -8, 4.4, 16, 4, 0x8a4a3a); for (const x of [-12, -4, 6]) drum(f, x, 7, 2.6, 1.6, 8, 0, 3.4, R('thatch', 0xd6b65c), 0xe0c46c); }],
    greenhouse: [34, 22, 8, 12, (f) => { for (const y of [-7, 2]) { box(f, -16, y - 3, 16, y + 3, 0, 5, MAT.stripes(0xdff0f0, 0x9cc8c4, 2), null); gable(f, -16, y - 3, 16, y + 3, 5, 3.4, 0, (u, v) => (Math.floor(u) % 5 === 0 ? 0xf0f6f4 : h2(u / 2 | 0, v | 0) < 0.4 ? 0x7fb87a : 0xa8d8d0), 0xc8e4e0); } for (let q = 0; q < 8; q++) drum(f, -14 + q * 4, 9, 1.4, 1.8, 7, 0, 2.6, 0xb4643c, [0xd05a3c, 0xe0b040, 0xa04a90][q % 3]); }],
    fishery: [30, 22, 4, 14, (f, e) => { box(f, -15, -11, 0, 0, 0, 9, W({ k: 'plank', base: 0x7fa0ac, trim: 0xe8e4d8, w: 15, door: 2 }), null); gable(f, -15, -11, 0, 0, 9, 7, 1.4, roofOf(e, 0.4, 29), PLANK); for (const y of [4, 9]) { for (let x = -13; x <= 13; x += 6.5) line(pt(f, x, y, 0), pt(f, x, y, 7), 0x6b4b2c); line(pt(f, -13, y, 7), pt(f, 13, y, 7), 0x6b4b2c); for (let x = -12; x < 13; x += 2) line(pt(f, x, y, 7), pt(f, x, y, 4), x % 4 ? 0xaebcc4 : 0x8fa0ac); } crates(f, 3, -9, 6, 6); }],
    park: [40, 36, 16, 6, (f, e) => { const g = e.rk === 'flat' ? 0x9ab05c : 0x74aa50; box(f, -20, -18, 20, 18, 0, 0.3, null, (u, v) => { const a = Math.abs(u - 20), b = Math.abs(v - 18), d = Math.hypot(a, b * 1.1); return a < 1.6 || b < 1.6 || (d > 8 && d < 11) ? (h2(u | 0, v | 0) < 0.2 ? 0xcdb98e : 0xd9c79c) : d < 8 ? (h2(u | 0, v | 0) < 0.07 ? 0xbfe4ee : 0x58a2c4) : h2(u | 0, v | 0) < 0.05 ? [0xe06a6a, 0xf0d060, 0xe8e8f4, 0xb070c0][(u + v) & 3] : h2(u / 2 | 0, v / 2 | 0) < 0.3 ? mul(g, 0.92) : g; }); for (const [x, y] of [[-15, -13], [15, -13], [-15, 13], [15, 13], [-16, 1], [16, 0], [0, -15]]) tree(f, x, y, e.tree, (x * 7 + y) & 15); for (const [x, y] of [[-9, 14], [9, 14]]) box(f, x - 3, y - 1, x + 3, y + 1, 0, 2.4, 0x7a5a38, 0x9a7548); drum(f, 0, 0, 1.6, 1.2, 8, 0, 6, 0xd8d0bd); dome(f, 0, 0, 2.6, 6, 1.4, 0xbfe4ee); }],
    garden: [30, 30, 30, 5, (f) => { box(f, -15, -15, 15, 15, 0, 0.3, null, (u, v) => (h2(u | 0, v | 0) < 0.15 ? 0xcdb98e : 0xd9c79c)); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = -13 + i * 15, y = -13 + j * 15, hg = 0x3f7a3a; for (const [a, b, c, d] of [[0, 0, 11, 1.6], [0, 9.4, 11, 11], [0, 0, 1.6, 11], [9.4, 0, 11, 11], [3.6, 3.6, 7.4, 7.4]]) box(f, x + a, y + b, x + c, y + d, 0, 3, mul(hg, 0.85), hg); for (let q = 0; q < 14; q++) { const p = pt(f, x + 2 + h2(q, i, 1) * 7, y + 2 + h2(q, j, 2) * 7, 0); dot(p[0], p[1], 1, [0xe05a5a, 0xf0d060, 0xffffff, 0xc070c0][(i + j * 2 + q % 2) & 3]); } } }],
    cemetery: [30, 24, 10, 6, (f) => { box(f, -15, -12, 15, 12, 0, 0.3, null, (u, v) => (h2(u / 2 | 0, v / 2 | 0) < 0.3 ? 0x6d9450 : 0x7ba35a)); for (let x = -12; x < 13; x += 5) for (let y = -8; y < 9; y += 5) if (h2(x, y) < 0.8) { box(f, x, y, x + 2, y + 0.8, 0, 3, 0xb4b0a6, 0xd0ccc0); } for (const s of [-1, 1]) { box(f, -15, s * 12 - 0.6, 15, s * 12 + 0.6, 0, 3, 0x8d887c, 0xa8a294); box(f, s * 15 - 0.6, -12, s * 15 + 0.6, 12, 0, 3, 0x8d887c, 0xa8a294); } tree(f, 10, -6, 'cypress', 3); tree(f, -11, 7, 'cypress', 5); }],
    quarry: [40, 30, 0, 12, (f) => { box(f, -19, -13, 8, 6, 0, 0.3, null, (u, v) => (h2(u / 2 | 0, v / 2 | 0) < 0.3 ? 0x8f897c : 0xa9a292)); for (const [x, y, w, h] of [[-19, -13, 27, 9], [-19, -8, 9, 6], [2, -8, 6, 4]]) box(f, x, y, x + w, y + 5, 0, h, MAT.stripes(0xa9a292, 0x8f897c, 3), 0xc2bbaa); for (let q = 0; q < 7; q++) { const x = -14 + (q % 4) * 7, y = 2 + (q >> 2) * 6; box(f, x, y, x + 5, y + 3.4, 0, 3, 0xb5ae9e, 0xd2ccbc); if (q % 3 === 0) box(f, x + 0.6, y, x + 4.6, y + 3, 3, 5.6, 0xb5ae9e, 0xd2ccbc); } line(pt(f, 14, 2, 0), pt(f, 14, 2, 17), 0x6b4b2c, 2); line(pt(f, 14, 2, 17), pt(f, 3, 4, 13), 0x7a5a38, 2); line(pt(f, 3, 4, 13), pt(f, 3, 4, 6), 0xd8c8a0); line(pt(f, 18, 8, 0), pt(f, 14, 2, 15), 0x6b4b2c); }],
    saltworks: [46, 30, 0, 5, (f) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const x = -22 + i * 11.4, y = -14 + j * 11; box(f, x, y, x + 10.4, y + 10, 0, 1, 0xb79a68, (u, v) => { const e = Math.min(u - 0.6, v - 0.6, 9.8 - u, 9.4 - v); return e < 1 ? 0xc9ad78 : (i + j) & 1 ? (h2(u | 0, v | 0, i) < 0.45 ? 0xffffff : 0xdfe9ea) : h2(u | 0, v | 0, i) < 0.12 ? 0xeaf6f8 : 0x9fc6cf; }); } for (let q = 0; q < 5; q++) drum(f, -18 + q * 9, 11, 3.2, 0.5, 10, 0, 4.4, 0xf4f4ee); }],
    aqueduct: [58, 10, 44, 24, (f, e) => { box(f, -29, -2.5, 29, 2.5, 0, 24, (u, v) => { const a = ((u % 9.67) + 9.67) % 9.67 - 4.83; return v < 15 && Math.abs(a) < 3.2 && (v < 11 || a * a + (v - 11) * (v - 11) < 10) ? (v < 1 ? 0x4a4238 : 0x57503f) : (v | 0) % 4 === 3 ? 0xa59a80 : v > 20 ? 0xd9ceb2 : 0xc6baa0; }, 0x5aa6c8); }],
    monument: [16, 16, 18, 26, (f, e, n) => { box(f, -6, -6, 6, 6, 0, 3, 0xc9c0aa, 0xdcd4c0); box(f, -3.5, -3.5, 3.5, 3.5, 3, 9, 0xd8d0bd, 0xe8e0cc); drum(f, 0, 0, 1.8, 1.4, 8, 9, 22, 0xd0c8b4); const p = pt(f, 0, 0, 0); dot(p[0], p[1], 25, 0x6f9a86, 3); dot(p[0], p[1], 28, 0x7fae98, 2); line([p[0] + 2, p[1], 24], [p[0] + 4, p[1], 30], 0xd8b24a); }],
    cistern: [18, 18, 20, 22, (f) => { for (const [x, y] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) line(pt(f, x, y, 0), pt(f, x, y, 13), 0x5a3f26, 2); line(pt(f, -4, 4, 2), pt(f, 4, 4, 12), 0x6b4b2c); drum(f, 0, 0, 6.6, 6.6, 12, 13, 21, W({ k: 'plank', base: 0x94704a, trim: 0x4f3822, w: 42, noWin: 1 })); drum(f, 0, 0, 7.6, 0, 12, 21, 26, R('tile', 0x6a5648)); }],
    observatory: [22, 22, 60, 36, (f, e) => { drum(f, 0, 0, 9, 8.4, 14, 0, 26, stoneW(e, 54, { door: 2 })); drum(f, 0, 0, 9.4, 9.4, 14, 26, 28, 0xe0d8c4, 0xb0a890); dome(f, 0, 0, 7.6, 28, 8, R('metal', 0x5f8f8a)); line(pt(f, 1, 3, 33), pt(f, 7, 9, 42), 0xc99a3c, 2); }],
    gallows: [16, 14, 32, 14, (f) => { box(f, -7, -5, 7, 5, 0, 4, PLANK, 0xa07a4c); line(pt(f, -4, 0, 4), pt(f, -4, 0, 16), 0x5a3f26, 2); line(pt(f, -4, 0, 16), pt(f, 4, 0, 16), 0x5a3f26, 2); line(pt(f, 3, 0, 16), pt(f, 3, 0, 11), 0xd8c8a0); }],
    well: [12, 12, 3, 8, (f, e) => { drum(f, 0, 0, 3.6, 3.6, 10, 0, 3.4, 0xa9a396, 0x274a66); line(pt(f, -3.4, 0, 3), pt(f, -3.4, 0, 8), 0x5a3f26); line(pt(f, 3.4, 0, 3), pt(f, 3.4, 0, 8), 0x5a3f26); gable(f, -4, -3, 4, 3, 8, 3.4, 0.6, roofOf(e, 0.2, 31), 0x8d6a44); }],
    fountain: [18, 18, 10, 8, (f) => { drum(f, 0, 0, 8, 8, 14, 0, 2.6, 0xc9c0aa, (u, v) => (Math.hypot(u, v) > 6.6 ? 0xe4dcc8 : h2(u | 0, v | 0) < 0.15 ? 0xd4f0f6 : 0x5aa8cc)); drum(f, 0, 0, 1.6, 1.2, 8, 0, 7, 0xd8d0bd); drum(f, 0, 0, 2, 3.8, 10, 7, 8.4, 0xd8d0bd, 0x8fd0e4); }],
    stable: [28, 16, 7, 14, (f, e) => { box(f, -14, -8, 14, 3, 0, 9, W({ k: 'plank', base: 0x9a7548, trim: 0x5a3f26, w: 28, noWin: 1 }), null); gable(f, -14, -8, 14, 3, 9, 6, 1.6, R('thatch', 0xbf9d4c), PLANK); for (let q = 0; q < 4; q++) { const p = pt(f, -10.5 + q * 7, 3.4, 0); for (let j = 0; j < 6; j++) for (let k = -2; k <= 2; k++) dot(p[0] + k, p[1], j + 1, j < 3 ? 0x7a5a38 : 0x241a12); if (q & 1) dot(p[0], p[1] + 1, 5, 0x7a4a2a, 3); } drum(f, 9, 7, 2.6, 1.4, 8, 0, 4, R('thatch', 0xd6b65c), 0xe0c46c); }],
    brewery: [28, 20, 22, 26, (f, e) => { box(f, -14, -10, 14, 7, 0, 16, W({ k: 'brick', base: 0xa9604a, trim: 0xe0d0b0, w: 28, door: 2.6, dh: 8 }), null); gable(f, -14, -10, 14, 7, 16, 8, 1.4, roofOf(e, 0.5, 33), 0xa9604a); drum(f, 8, -3, 4, 4, 10, 16, 26, R('metal', 0xc07a40)); dome(f, 8, -3, 4, 26, 4, 0xd08a4c); chimney(f, -8, -5, 16, 36); for (let q = 0; q < 5; q++) drum(f, -11 + q * 4, 11, 1.8, 1.8, 8, 0, 4, 0x8a5a30, 0xb98f58); }],
    lighthouse: [20, 20, 12, 50, (f) => { box(f, -8, -8, 8, 8, 0, 4, 0xa9a396, 0xc0b8a6); drum(f, 0, 0, 6, 4, 12, 4, 40, (u, v) => (Math.floor(v / 9) & 1 ? 0xc8483a : 0xf4efe2)); drum(f, 0, 0, 5.4, 5.4, 12, 40, 42, 0x4a4a50, 0x5a5a60); drum(f, 0, 0, 3, 3, 10, 42, 48, 0xffe48a, 0xffe48a); drum(f, 0, 0, 4.4, 0, 12, 48, 54, 0x8a3a30); }],
    customs: [30, 20, 14, 26, (f, e, n) => { box(f, -15, -10, 15, 8, 0, 18, W({ k: 'plaster', base: 0xf0e4c8, trim: 0x3f6d8c, w: 30, door: 2.4, gap: 5 }), null); hip(f, -15, -10, 15, 8, 18, 8, 1.6, roofOf(e, 0.02, 35)); box(f, -3, -4, 3, 2, 22, 32, 0xf0e4c8, null); spire(f, 0, -1, 4.6, 32, 38, roofOf(e, 0.02, 35)); pole(f, 12, 5, 18, 34, n.col); crates(f, -13, 11, 6, 8); }],
    shipyard: [60, 30, 30, 20, (f) => { for (let q = 0; q <= 10; q++) { const x = -24 + q * 4.4, w = 9 * Math.sin(Math.PI * (q + 1) / 12.4); for (const s of [-1, 1]) { line(pt(f, x, s * w * 0.5, 2), pt(f, x, s * w, 8), 0xb98f58); line(pt(f, x, s * w, 8), pt(f, x, s * w, 14), 0xb98f58); } line(pt(f, x, -w * 0.5, 2), pt(f, x, w * 0.5, 2), 0x8a6236, 2); } line(pt(f, -26, 0, 3), pt(f, 24, 0, 3), 0x6b4b2c, 2); for (const x of [-20, 0, 18]) for (const s of [-12, 12]) line(pt(f, x, s, 0), pt(f, x, s, 18), 0x7a5a38, 2); for (const s of [-12, 12]) line(pt(f, -20, s, 12), pt(f, 18, s, 12), 0x8a6a45, 2); crates(f, 20, 5, 8, 3); }],
  };
  const More = TownModels({ W, R, roofOf, parapet, crenels, chimney, pole, awning, stoneW, columns, spire, clock, crates, PLANK }); Object.assign(MODELS, More.MODELS); // (models.js)
  Object.assign(MODELS, TradeModels({ W, R, roofOf, chimney, crates, tree, stoneW, PLANK }).MODELS); // (workplaces.js)
  // What the walls of a public building are made of, for as long as it is being built (homes.js `raise`): those not named here have a frame of timber
  const MAKES = {}; for (const [make, l] of [['stone', 'townhall palace cathedral church court guildhall library arena baths barracks prison hospital mint smithy watermill keep aqueduct monument observatory lighthouse customs school clocktower arch armoury chapel monastery exchange dovecote foundry temple shrine windmill dairy oilpress sheepfold'], ['brick', 'pottery camelyard incense mosque smelter kiln brewery bakery almshouse caravanserai bazaar icehouse ziggurat'], ['log', 'lodge longhall sauna furrier trapper'], ['ground', 'vineyard datery claypit peatery kelpracks camelyard saltworks']]) for (const k of l.split(' ')) MAKES[k] = make;
  const makeOf = (it, e) => { if (it.t === 'lm') { const m = MAKES[it.kind]; return m === 'stone' && e.rk === 'flat' ? 'brick' : m || 'frame'; } const k = e.walls[(it.r[0] * e.walls.length) | 0]; return k === 'stone' ? 'stone' : k === 'brick' || k === 'sand' ? 'brick' : k === 'log' ? 'log' : 'frame'; };
  const INDUSTRY = { Timber: ['sawmill', 'sawmill', 'warehouse', 'kiln'], Fish: ['fishery', 'fishery', 'warehouse'], Cattle: ['ranch', 'ranch', 'stable', 'granary'], Iron: ['mine', 'smithy', 'smithy', 'kiln'], Gold: ['mine', 'mint', 'smithy'], Spice: ['greenhouse', 'greenhouse', 'warehouse'], Grain: ['granary', 'granary', 'windmill', 'windmill', 'granary'], Trade: ['warehouse', 'warehouse', 'customs', 'inn', 'warehouse'], Crafts: ['smithy', 'kiln', 'brewery', 'smithy'] };

  // ---- the plan ----
  const tall = (i) => (i.t === 'prop' && i.v < 0.55 ? 56 : i.h + (i.t === 'lm' ? 38 : i.t === 'house' ? 18 : 8)); // how high a thing reaches above its foot (trees; roofs, flags and scaffolds of the houses)
  const FREE = 0, STREET = 1, MAIN = 2, ROAD = 3, SOLID = 4, BLOCK = 5, Q = 2; // occupancy grid cells of Q art pixels (a lane may be closed for a big building, a main street only for the town hall, a country road and the square never)
  // Suburbs: the open land just outside the gates of a walled city and along its roads. Tile -> steps from the gate. Looked up once a year.
  const suburbs = new WeakMap();
  function suburb(c) {
    const cs = c.castle; if (!cs || cs.open || c.fort || cs.progress < cs.segs.length * 0.9) return null; const old = suburbs.get(c); if (old && old.segs === cs.segs && old.year === state.year && old.world === world) return old;
    const N = world.size, set = new Map(), region = new Set(cs.region), near = state.cities.filter(o => o !== c && Math.hypot(o.x - c.x, o.y - c.y) < cs.R + 26), other = new Set(); for (const s of cs.segs) region.add(s.i);
    for (const o of near) { for (const t of o.footprint) other.add(t); if (o.castle) for (const g of o.castle.segs) for (const d of [0, 1, -1, N, -N, N + 1, N - 1, 1 - N, -1 - N]) other.add(g.i + d); if (o.castle) for (const t of o.castle.region) other.add(t); }
    const ok = (x, y) => x > 1 && y > 1 && x < N - 2 && y < N - 2 && [T.PLAIN, T.FOREST, T.DESERT].includes(world.tiles[y][x]) && !region.has(y * N + x) && !other.has(y * N + x), road = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (state.roadTiles.has((y + dy) * N + x + dx)) return true; return false; };
    let ring = cs.segs.filter(s => s.type === 'gate').map(s => s.i);
    for (let d = 1; d <= 7; d++) { const next = []; for (const i of ring) for (const [dx, dy] of DIRS) { const x = i % N + dx, y = ((i / N) | 0) + dy, j = y * N + x; if (set.has(j) || !ok(x, y) || (d > 3 && !road(x, y)) || (d === 1 && dx && dy)) continue; set.set(j, d); next.push(j); } ring = next; }
    let h = set.size; for (const t of set.keys()) h = Math.imul(h ^ t, 16777619) + 13 | 0;
    const r = old && old.h === h && old.segs === cs.segs && old.world === world ? old : { set, h, segs: cs.segs, world }; r.year = state.year; suburbs.set(c, r); return r;
  }
  let roadYear = -1, roadState = null, roadsAt = null; // which roads run over a town's ground (looked up once a year)
  function roadsOf(c) {
    if (roadYear !== state.year || roadState !== state) { roadYear = state.year; roadState = state; roadsAt = new Map(); for (const r of roadLines()) if (!r.old && !(r.a && !state.routes.includes(r))) for (const t of r.path) { let l = roadsAt.get(t); if (!l) roadsAt.set(t, l = []); if (!l.includes(r)) l.push(r); } }
    const out = new Set(), sub = suburb(c); for (const t of sub ? c.footprint.concat([...sub.set.keys()]) : c.footprint) { const l = roadsAt.get(t); if (l) for (const r of l) if (!r.rural || r.gate || c.village) out.add(r); } return out;
  }
  const PALACE_SIZE = 32, stately = (c) => grown(c) >= PALACE_SIZE; // a capital has a town hall like any town until it is big: nobody builds a palace among tents
  function planKey(c) {
    let touch = 0; const sub = suburb(c), here = new Set(c.footprint); if (sub) for (const t of sub.set.keys()) here.add(t);
    for (const r of roadsOf(c)) { let h = 7; for (const t of r.path) if (here.has(t)) h = Math.imul(h ^ t, 16777619) | 0; touch = touch + h | 0; } // only the part of the road in this town: elsewhere it may change its way
    return c.x + ',' + c.y + ',' + c.footprint.length + ',' + c.footprint[c.footprint.length - 1] + ',' + c.streets.length + ',' + (c.castle ? c.castle.segs.length + (c.castle.open ? 'o' : '') : 0) + ',' + (suburb(c)?.h || 0) + ',' + touch + ',' + (c.capital ? (stately(c) ? 2 : 1) : 0) + ',' + c.industry + ',' + (c.dock ? c.dock.x + '/' + c.dock.y : c.lakeDock ? 'l' + c.lakeDock.x + '/' + c.lakeDock.y : '');
  }
  function get(c) {
    adopt(c); let p = plans.get(c);
    if (p && (p.year === state.year || p.world !== world)) { if (p.world === world) return p; p = null; }
    const key = planKey(c);
    for (let q = 0; (!p || p.key !== key) && q < 2; q++) { const d = start(c, key); while (!d.run.next().done); adopt(c); p = plans.get(c); } // (the first may be one begun in an earlier year)
    p.year = state.year;
    return p;
  }
  // A plan is made piece by piece (`make` is a generator). `get` finishes it at once, `need` goes on step by step until there is one (an older one will
  // do), `peek` gives what is there (an older plan, or null) and has a new one made in the background. A plan that has been begun is always
  // finished, though its town has changed meanwhile: begun anew every time, it was never ready while the years ran.
  const FRESH = 1600, doing = new WeakMap(); // FRESH: so many years after it was begun a new thing may still be unfinished in the pictures (they lag far behind at a high speed)
  function start(c, key) { let d = doing.get(c); if (!d || d.world !== world) doing.set(c, d = { world, run: build(c, key) }); d.want = key; d.year = state.year; return d; }
  function* build(c, key) { const w = world, began = state.year, p = yield* make(c); p.key = key; p.began = began; p.world = w; p.at = performance.now(); p.rev = ++revs; if (w === world) { compare(c, p); if (shownPlan(c) && Homes.known(c) !== undefined) coming.set(c, p); else { coming.delete(c); plans.set(c, p); } } doing.delete(c); }
  // What a new plan has that was not in the one before (or in that of a town that has just grown into this one) is new in the town, too: it is built (Homes.anew)
  function compare(c, p) {
    const now = newest(c), q = Homes.known(c) !== undefined && shownPlan(c) || now; p.toks = []; p.fresh = p.items.filter(i => i.own && state.year - i.since < FRESH); if (!q) return; const id = (i) => i.t + (i.kind || '') + '|' + Math.round(i.x) + '|' + Math.round(i.y), had = new Map(), last = q.year ?? q.began ?? state.year, year = state.year - last < 60 ? state.year : last; /* (began: a plan that was replaced before anybody had asked whether it still holds has no `year`. What came after it was then new since nobody knew when, and stood there finished) */
    const cells = new Map(), cell = (x, y) => Math.floor(x / 16) * 4096 + Math.floor(y / 16); // (the same kind of thing a few steps away is the old one)
    for (const o of [...lately, q]) for (const i of o.items) { had.set(id(i), i); const k = cell(i.x, i.y), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); }
    const waits = new Map(); if (now && now !== q) for (const i of now.items) if (i.since !== undefined) waits.set(id(i), i); // (what counts is what the pictures show: a plan that is still waiting to be shown only tells since when)
    const tok = {}, many = [], near = (i) => { for (let a = -16; a <= 16; a += 16) for (let b = -16; b <= 16; b += 16) for (const o of cells.get(cell(i.x + a, i.y + b)) || []) if (o.t === i.t && o.kind === i.kind && Math.abs(o.x - i.x) + Math.abs(o.y - i.y) < 16) return o; };
    for (const i of p.items) { if (i.own) continue; const o = had.get(id(i)) || near(i); if (!o) { const w = waits.get(id(i)); i.since = w ? w.since : year; i.tok = (w && w.tok) || tok; if (i.k < c.size && (i.t === 'house' || i.t === 'lm')) many.push(i); } else if (o.since !== undefined) { i.since = o.since; i.spread = o.spread; i.tok = o.tok; } if (i.tok && i.tok.first === undefined && !p.toks.includes(i.tok)) p.toks.push(i.tok); /* (tok.first: the year of the first picture that shows it, Homes.ages) */ if (i.since !== undefined && state.year - i.since < FRESH) p.fresh.push(i); }
    for (const i of many) i.spread = Math.max(40, Math.min(240, many.length * 5)); // (the more there is to be built, the longer it takes until all are begun: a town does not raise dozens of houses in one go)
  }
  // a number that changes with everything in this town that is being built apart from the growth of its tiles (for the far picture)
  function rising(c, p) {
    let h = 5; const add = (i) => { h = Math.imul(h ^ Homes.stage(c, i), 16777619) + 7 | 0; }; for (const i of p.fresh || []) if (!i.sub) add(i);
    if (c.castle && Homes.goneOf(c) === undefined) { const l = levelOf(c); if (state.year - l.at < FRESH) { for (const i of p.items) if (i.sub) add(i); } else for (const i of p.fresh || []) if (i.sub) add(i); }
    return p.harbor ? h + TownHarbor.mark(p) | 0 : h;
  }
  function current(c) { // is the plan of this town up to date? (else its new key)
    const p = newest(c); if (p && p.world === world && p.year === state.year) return true; const d = doing.get(c); if (d && d.world === world && d.year === state.year) return d.want;
    const key = planKey(c); if (p && p.world === world && p.key === key) { p.year = state.year; return true; } start(c, key); return key;
  }
  // A new plan waits (`coming`) until the pictures of its town go on to a newer year, far and near ones together (Homes.show, Homes.wind): with the plan of the day in
  // one of them, some houses stood elsewhere as soon as one zoomed in. Whoever paints for the new year (Homes.as) gets the new one already
  const coming = new WeakMap(), valid = (p) => (p && p.world === world ? p : null), shownPlan = (c) => valid(plans.get(c)), newest = (c) => valid(coming.get(c)) || shownPlan(c);
  const old = (c) => (Homes.ahead(c) ? newest(c) : shownPlan(c));
  function adopt(c, p = valid(coming.get(c))) { if (!p || p.world !== world) return; if (coming.get(c) === p) coming.delete(c); plans.set(c, p); }
  function* finish(c) { for (let tries = 0; ;) { let d = doing.get(c); if (!d || d.world !== world) { const key = current(c); if (key === true) return; d = start(c, key); } /* (one that has been begun goes on: its key is not worked out anew at every step) */ try { if (d.run.next().done) return; } catch (e) { doing.delete(c); if (++tries > 3) throw e; } yield; } } // (a town that merged in the middle of it: once more)
  function* need(c) { while (!old(c)) yield* finish(c); }
  function peek(c) { const q = newest(c); const now = performance.now(); if (q && (now - q.at < 14000 || now - q.seen < 1500)) return old(c); if (current(c) !== true) later(c, () => finish(c)); else if (q) q.seen = now; return old(c); } // (looked at once in a while: the key goes over all tiles of the town and its roads)
  let revs = 0;
  // where the streets of a city cross on footprint tile k (art pixels)
  function corner(c, k) { const N = world.size, t = c.footprint[k], seed = (c.x * 977 + c.y * 31) | 0, st = c.styles[k], j = k === 0 || world.river[t] || (c.castle && c.castle.segs.some(g => g.i === t)) ? 0 : st === 'G' ? 4 : st === 'R' ? 12 : 26; return [(t % N + 0.5) * A + (h2(t, 1, seed) - 0.5) * j, (((t / N) | 0) + 0.5) * A + (h2(t, 2, seed) - 0.5) * j]; }
  // The city's street graph joins nearly every tile with all its neighbours in places (the rings of a radial town), which leaves a net of
  // paving and no room for houses. Kept are the streets that join each tile to the town (so every size of it hangs together) and those
  // that save a long way round; never two that cross. Returns a flag per street piece.
  function thinStreets(c, N) {
    const shut = new Set(c.castle && (c.castle.open || c.fort) ? c.castle.segs.filter(g => g.type !== 'gate').map(g => g.i) : []); // no street runs through the wall of a castle in the middle of the town
    const n = c.footprint.length, m = c.streets.length / 3, keep = new Uint8Array(m), from = new Int32Array(n).map((_, i) => i), root = (i) => { while (from[i] !== i) i = from[i] = from[from[i]]; return i; }, adj = Array.from({ length: n }, () => []), X = (k) => c.footprint[k] % N, Y = (k) => (c.footprint[k] / N) | 0, cross = new Set();
    const list = []; for (let e = 0; e < m; e++) { const a = c.streets[e * 3], b = c.streets[e * 3 + 1]; if (shut.size && (shut.has(c.footprint[a]) || shut.has(c.footprint[b]))) continue; const l = Math.hypot(X(a) - X(b), Y(a) - Y(b)); list.push({ e, a, b, l, k: Math.max(a, b), diag: l > 1.2 && l < 1.6 ? Math.min(X(a), X(b)) + ',' + Math.min(Y(a), Y(b)) : null, main: c.streets[e * 3 + 2] === 1 }); }
    list.sort((p, q) => p.k - q.k || p.l - q.l || q.main - p.main || p.e - q.e);
    const add = (s) => { keep[s.e] = 1; adj[s.a].push([s.b, s.l]); adj[s.b].push([s.a, s.l]); if (s.diag) cross.add(s.diag); };
    for (const s of list) { const a = root(s.a), b = root(s.b); if (a !== b) { from[a] = b; add(s); } }
    const far = (a, b, max) => { // is the way from a to b longer than max?
      const best = new Map([[a, 0]]), todo = [[a, 0]]; while (todo.length) { const [i, d] = todo.shift(); for (const [j, l] of adj[i]) { const v = d + l; if (v >= max || v >= (best.get(j) ?? 1e9)) continue; if (j === b) return false; best.set(j, v); todo.push([j, v]); } } return true;
    };
    for (const s of list) if (!keep[s.e] && !(s.diag && cross.has(s.diag)) && far(s.a, s.b, s.main ? 6.5 : 7.5)) add(s);
    return keep;
  }
  function* make(c) {
    const N = world.size, fp = c.fort && c.castle ? [...new Set([...c.footprint, ...c.castle.region])] /* a small castle: everything within its walls is building land */ : c.footprint, n = fp.length, seed = (c.x * 977 + c.y * 31) | 0, env = surroundings(c), S = STYLES[env];
    const e = Object.assign({ name: env }, S, { baseC: S.base.map(hex), trimC: S.trim.map(hex), roofC: S.roofs.map(hex), stoneC: hex(S.stone), trees: plantedAt(c), tree: plantedAt(c)[0] });
    let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
    for (const t of fp) { const x = t % N, y = (t / N) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const sub = suburb(c)?.set || new Map(); for (const t of sub.keys()) { const x = t % N, y = (t / N) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0--; y0--; x1 += 2; y1 += 2;
    const gw = (x1 - x0) * A / Q, gh = (y1 - y0) * A / Q, occ = new Uint8Array(gw * gh), ox = x0 * A, oy = y0 * A, idx = new Map(fp.map((t, k) => [t, k]));
    const wallT = new Set(c.castle && !c.fort ? c.castle.segs.map(g => g.i) : []);
    // The edge of the town does not follow the tiles: corners are cut round, and it winds a little (else the houses stand in rows along the squares of the map)
    const inside = (x, y) => { const t = y * N + x; return idx.has(t) || sub.has(t); };
    const ragged = c.fort ? () => false : (wx, wy) => {
      const tx = Math.floor(wx / A), ty = Math.floor(wy / A), u = wx / A - tx, v = wy / A - ty, sx = u < 0.5 ? -1 : 1, sy = v < 0.5 ? -1 : 1, a = !inside(tx + sx, ty), b = !inside(tx, ty + sy), du = u < 0.5 ? u : 1 - u, dv = v < 0.5 ? v : 1 - v;
      if (!a && !b || state.roadTiles.has(ty * N + tx)) return false; const n = 0.13 + 0.13 * Math.sin(wx / 37 + seed) * Math.cos(wy / 41 + seed * 0.7); // (0-0.26 tiles)
      return (a && du < n) || (b && dv < n) || (a && b && du < 0.5 && dv < 0.5 && Math.hypot(0.5 - du, 0.5 - dv) > 0.5 - n * 0.4);
    };
    // ground that cannot be built on: water, rivers, castle walls and everything outside the footprint
    for (let gy = 0; gy < gh; gy++) { if ((gy & 15) === 15) yield; for (let gx = 0; gx < gw; gx++) {
      const wx = ox + gx * Q + 1, wy = oy + gy * Q + 1, t = ((wy / A) | 0) * N + ((wx / A) | 0);
      if ((!idx.has(t) && !sub.has(t)) || wallT.has(t) || (gx % 4 === 0 && gy % 4 === 0 ? false : occ[(gy - gy % 4) * gw + gx - gx % 4] === BLOCK)) { occ[gy * gw + gx] = BLOCK; continue; }
      if ((gx % 4 === 0 && gy % 4 === 0 && (TownGround.wet(wx + 3, wy + 3) || ragged(wx + 3, wy + 3))) || TownGround.river(wx, wy, 5)) occ[gy * gw + gx] = BLOCK;
    } }
    if (c.fort && c.castle) { // a small castle has no ground to spare: its yard reaches right up to the walls as they are drawn (more is kept free behind the front wall, which hides what stands close to it)
      const { P: W, nb, out } = TownCastle.geo(c); for (let gy = 0; gy < gh; gy++) { if ((gy & 15) === 15) yield; for (let gx = 0; gx < gw; gx++) {
        if (occ[gy * gw + gx] === BLOCK) continue; const x = ox + gx * Q + 1, y = oy + gy * Q + 1; let bd = 1e9, in2 = false, room = 0;
        W.forEach((p, k) => { for (const j of nb[k].length ? nb[k] : [k]) { const dx = W[j][0] - p[0], dy = W[j][1] - p[1], u = Math.max(0, Math.min(0.5, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))), a = x - p[0] - dx * u, b = y - p[1] - dy * u, d = a * a + b * b; if (d < bd) { bd = d; in2 = a * out[k][0] + b * out[k][1] < 0; room = 15 + Math.max(0, out[k][1]) * 16; } } });
        if (!in2 || bd < room * room) occ[gy * gw + gx] = BLOCK;
      } }
    }
    if (c.castle && c.castle.open) for (const p of TownCastle.geo(c).P) { const r = 30; for (let gy = Math.max(0, ((p[1] - r - oy) / Q) | 0); gy < Math.min(gh, (p[1] + r - oy) / Q); gy++) for (let gx = Math.max(0, ((p[0] - r - ox) / Q) | 0); gx < Math.min(gw, (p[0] + r - ox) / Q); gx++) if (Math.hypot(ox + gx * Q - p[0], oy + gy * Q - p[1]) < r) occ[gy * gw + gx] = BLOCK; } // room for the wall and its ditch
    yield;
    // streets: the city's own street graph, with crossings moved off the tile grid and bent in between
    const P = fp.map((t, k) => {
      const st = c.styles[k], j = k === 0 || world.river[t] || wallT.has(t) ? 0 : st === 'G' ? 4 : st === 'R' ? 12 : 26;
      return [(t % N + 0.5) * A + (h2(t, 1, seed) - 0.5) * j, (((t / N) | 0) + 0.5) * A + (h2(t, 2, seed) - 0.5) * j];
    });
    const streets = [], keep = thinStreets(c, N); yield;
    for (let q = 0; q < c.streets.length; q += 3) {
      if (!keep[q / 3]) continue;
      const a = c.streets[q], b = c.streets[q + 1], main = c.streets[q + 2] === 1, p = P[a], r = P[b], dx = r[0] - p[0], dy = r[1] - p[1], len = Math.hypot(dx, dy) || 1;
      const bend = c.styles[a] === 'G' && c.styles[b] === 'G' ? 0 : (h2(a, b, seed) - 0.5) * 18, mx = (p[0] + r[0]) / 2 - dy / len * bend, my = (p[1] + r[1]) / 2 + dx / len * bend;
      const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t; pts.push([p[0] * u * u + 2 * mx * u * t + r[0] * t * t, p[1] * u * u + 2 * my * u * t + r[1] * t * t]); }
      streets.push({ a, b, k: Math.max(a, b), e: q / 3, main, w: main ? (Math.min(a, b) < 6 ? 14 : 12) : 8, pts, len });
    }
    if (c.castle && c.castle.open) { // the wall has cut streets: the parts of the town are joined again, round it or through its gates
      const ring = new Set(c.castle.segs.filter(g => g.type !== 'gate').map(g => g.i)), from = fp.map((_, i) => i), root = (i) => { while (from[i] !== i) i = from[i] = from[from[i]]; return i; }, open = (a, b) => { for (let t = 0; t <= 1; t += 0.04) { const x = P[a][0] + (P[b][0] - P[a][0]) * t, y = P[a][1] + (P[b][1] - P[a][1]) * t; if (ring.has(((y / A) | 0) * N + ((x / A) | 0)) || TownGround.wet(x, y)) return false; } return true; };
      const byK = new Map(); for (const s of streets) { if (!byK.has(s.k)) byK.set(s.k, []); byK.get(s.k).push(s); }
      for (let k = 1; k < n; k++) { // tile by tile, as the town grows, so that it hangs together at every size
        for (const s of byK.get(k) || []) from[root(s.a)] = root(s.b); if (ring.has(fp[k]) || TownGround.wet(P[k][0], P[k][1])) continue;
        const near = []; for (let a = 0; a < k; a++) if (!ring.has(fp[a]) && root(a) !== root(k)) { const d = Math.hypot(P[a][0] - P[k][0], P[a][1] - P[k][1]); if (d < 420) near.push([d, a]); }
        near.sort((p, q) => p[0] - q[0]); for (const [len, a] of near) if (root(a) !== root(k) && open(a, k)) { from[root(a)] = root(k); const pts = []; for (let q = 0; q <= 8; q++) pts.push([P[a][0] + (P[k][0] - P[a][0]) * q / 8, P[a][1] + (P[k][1] - P[a][1]) * q / 8]); streets.push({ a, b: k, k, e: 100000 + streets.length, main: false, w: 8, pts, len }); }
      }
    }
    streets.sort((a, b) => a.k - b.k || a.e - b.e);
    const disc = (x, y, r, v) => { const gx0 = Math.max(0, ((x - r - ox) / Q) | 0), gx1 = Math.min(gw - 1, ((x + r - ox) / Q) | 0), gy0 = Math.max(0, ((y - r - oy) / Q) | 0), gy1 = Math.min(gh - 1, ((y + r - oy) / Q) | 0); for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) if (Math.hypot(ox + gx * Q + 1 - x, oy + gy * Q + 1 - y) <= r && occ[gy * gw + gx] !== BLOCK) occ[gy * gw + gx] = v; };
    for (const main of [false, true]) for (const s of streets) if (s.main === main) { if ((s.e & 15) === 0) yield; for (let k = 0; k < 8; k++) for (let j = 0; j < 4; j++) { const t = j / 4; disc(s.pts[k][0] + (s.pts[k + 1][0] - s.pts[k][0]) * t, s.pts[k][1] + (s.pts[k + 1][1] - s.pts[k][1]) * t, s.w / 2 + 1, s.main ? MAIN : STREET); } }
    yield;
    for (const r of roadsOf(c)) { // country roads keep their way through the town
      const cv = routeCurve(r); for (let k = 0; k < cv.length - 1; k++) { if (!idx.has(r.path[k]) && !sub.has(r.path[k])) continue; for (let j = 0; j < 8; j++) { const q = routePoint(cv, k + j / 8); disc(q[0] * A, q[1] * A, 7, ROAD); } }
    }
    // Every gate that no country road passes is joined to the nearest street: on the inside, and in an open castle on the outside too. (Outside the town
    // render.js `gateWays` does it; a small castle has its own ways, see `yardWays`)
    const gateLanes = []; if (c.castle && !c.fort) {
      const g = TownCastle.geo(c), segs = c.castle.segs, roads = [...roadsOf(c)].filter(r => !r.gate), through = new Set(); for (const r of roads) for (const t of r.path) through.add(t);
      const points = []; for (const s of streets) for (const q of [0, 2, 4, 6, 8]) points.push([s.pts[q][0], s.pts[q][1], s.k >= c.size ? 900 : s.main ? 0 : 25, s]);
      for (const r of roads) { const cv = routeCurve(r); for (let k = 0; k < cv.length; k++) if (idx.has(r.path[k]) && !wallT.has(r.path[k])) points.push([cv[k][0] * A, cv[k][1] * A, 0, null]); }
      const lines = []; segs.forEach((s, k) => { for (const j of g.nb[k]) if (j > k) lines.push([g.P[k], g.P[j]]); });
      const clear = (pts) => pts.every(p => !TownGround.wet(p[0], p[1]) && !TownGround.river(p[0], p[1], 4) && lines.every(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], u = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)); return Math.hypot(p[0] - a[0] - dx * u, p[1] - a[1] - dy * u) > 17; }));
      const lay = (pts, seg) => { let len = 0; for (let k = 1; k < 9; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); gateLanes.push({ pts, len, w: 9, k: 0, sd: 300 + gateLanes.length, gate: seg }); for (let k = 0; k < 8; k++) for (let j = 0; j < 6; j++) disc(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * j / 6, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * j / 6, 6, ROAD); };
      for (let k = 0; k < segs.length; k++) if (segs[k].type === 'gate' && !through.has(segs[k].i)) for (const d of c.castle.open ? [-1, 1] : [-1]) {
        yield; const [x, y] = g.P[k], nx = g.out[k][0] * d, ny = g.out[k][1] * d, ex = x + nx * 34, ey = y + ny * 34, near = points.map(p => [Math.hypot(p[0] - ex, p[1] - ey), p]).filter(q => q[0] < 330 && (q[1][0] - x) * nx + (q[1][1] - y) * ny > 30).sort((a, b) => a[0] + a[1][2] - b[0] - b[1][2]).slice(0, 40);
        for (const [far, t] of near) { const b = far * 0.35, pts = Array.from({ length: 9 }, (_, q) => { const u = q / 8, v = 1 - u; return [ex * v * v + 2 * (ex + nx * b) * u * v + t[0] * u * u, ey * v * v + 2 * (ey + ny * b) * u * v + t[1] * u * u]; }); if (!clear(pts)) continue;
          lay(Array.from({ length: 9 }, (_, q) => [x + nx * 34 * q / 8, y + ny * 34 * q / 8]), segs[k]); if (far > 2) lay(pts, segs[k]); if (t[3]) t[3].gate = true; break; }
      }
    }
    // does a turned rectangle fit? (allow = highest cell value it may cover)
    const PROBE = [[0, 0], [-0.6, -0.6], [0.6, 0.6], [0.6, -0.6], [-0.6, 0.6]], cells = []; let top = 0; // the cells of the last fit, and the last of the tiles under it to be built
    const fits = (x, y, a, w, d, allow) => {
      const cs = Math.cos(a), sn = Math.sin(a), hw = w / 2, hd = d / 2, ex = Math.abs(hw * cs) + Math.abs(hd * sn), ey = Math.abs(hw * sn) + Math.abs(hd * cs);
      const gx0 = Math.floor((x - ex - ox) / Q), gx1 = Math.floor((x + ex - ox) / Q), gy0 = Math.floor((y - ey - oy) / Q), gy1 = Math.floor((y + ey - oy) / Q);
      cells.length = 0; top = 0; if (gx0 < 0 || gy0 < 0 || gx1 >= gw || gy1 >= gh) return false;
      if (hw > 4 && hd > 4) for (const [i, j] of PROBE) { const px = x + i * hw * cs - j * hd * sn, py = y + i * hw * sn + j * hd * cs; if (occ[(((py - oy) / Q) | 0) * gw + (((px - ox) / Q) | 0)] > allow) return false; } // most places are taken: seen at once
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
        const px = ox + gx * Q + 1 - x, py = oy + gy * Q + 1 - y;
        if (Math.abs(px * cs + py * sn) > hw || Math.abs(-px * sn + py * cs) > hd) continue;
        if (occ[gy * gw + gx] > allow) return false; cells.push(gy * gw + gx);
      }
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const k = tileK(x + i * hw * cs - j * hd * sn, y + i * hw * sn + j * hd * cs); if (k > top) top = k; }
      return cells.length > 0;
    };
    // a big building may close back lanes: they are given up when every part of the town can still be reached without them
    const closeLanes = (x, y, w, d, mains = false, force = false) => { // the building's middle and size (it stands straight)
      const hw = w / 2 + 5, hd = d / 2 + 5, hit = streets.filter(s => (mains || !s.main || s.gate) && !s.closed && s.pts.some((p, i) => { const q = s.pts[Math.min(8, i + 1)]; for (let j = 0; j < 3; j++) if (Math.abs(p[0] + (q[0] - p[0]) * j / 3 - x) < hw && Math.abs(p[1] + (q[1] - p[1]) * j / 3 - y) < hd) return true; return false; }));
      if (!hit.length) return true; if (!force && hit.some(s => s.gate)) return false; // (a way from a gate ends there)
      const from = new Int32Array(n).map((_, i) => i), root = (i) => { while (from[i] !== i) i = from[i] = from[from[i]]; return i; };
      for (const s of streets) if (!s.closed && !hit.includes(s)) from[root(s.a)] = root(s.b); if (!force && hit.some(s => root(s.a) !== root(s.b))) return false;
      for (const s of hit) s.closed = true; return true;
    };
    const take = (v = SOLID) => { for (const i of cells) occ[i] = v; };
    const items = [], tileK = (x, y) => idx.get(((y / A) | 0) * N + ((x / A) | 0));
    const cx = P[0][0], cy = P[0][1];
    const put = (kind, x, y, a, k) => { const m = MODELS[kind]; items.push({ t: 'lm', kind, x, y, a, w: m[0], d: m[1], h: m[3], k, min: m[2], big: Math.max(m[0], m[1]) }); };
    if (c.village) return villagePlan(c, { N, seed, e, env, disc, fits, take, items, put, P, gw, gh, ox, oy, occ, topOf: () => top, pave: hex(S.pave), dirt: hex(S.dirt), box: [x0 * A, y0 * A, x1 * A, y1 * A] });
    yield; const harbor = TownHarbor.plan(c, seed, e, items, put); yield; // first, so that no house stands on the quay
    if (harbor) for (const q of harbor.slips) for (let u = 0; u < q.l; u += 6) disc(q.x + Math.cos(q.a) * u, q.y + Math.sin(q.a) * u, 21, SOLID);
    if (harbor) for (const q of harbor.quay) for (let u = 0; u <= 1; u += 0.05) disc(q.a[0] + (q.b[0] - q.a[0]) * u, q.a[1] + (q.b[1] - q.a[1]) * u, 10, SOLID);
    // the middle: the main square with a fountain or monument, and the town hall or palace beside it (north of it when there is room)
    const guard = c.castle && c.castle.open ? castleInside(c) : null, plaza = { x: cx, y: cy + 8, rx: 34, ry: 26, k: 0 };
    let mid = null; if (c.fort) for (let q = 0; q < 90 && !mid; q++) { const r = q * 0.7, an = q * 2.4, x = cx + Math.cos(an) * r, y = cy - 14 + Math.sin(an) * r, m = MODELS.keep; if (fits(x, y, 0, m[0] + 2, m[1] + 2, ROAD)) { mid = [x, y]; plaza.y = y + 44; plaza.rx = 24; plaza.ry = 12; } } // the keep stands in the middle, its yard before it
    if (mid) { take(); closeLanes(mid[0], mid[1], MODELS.keep[0] - 6, MODELS.keep[1] - 6, true, true); }
    for (let gy = Math.max(0, ((plaza.y - plaza.ry - oy) / Q) | 0); gy < Math.min(gh, (plaza.y + plaza.ry - oy) / Q); gy++) for (let gx = Math.max(0, ((cx - plaza.rx - ox) / Q) | 0); gx < Math.min(gw, (cx + plaza.rx - ox) / Q); gx++) if (Math.abs((ox + gx * Q - cx) / plaza.rx) ** 3 + Math.abs((oy + gy * Q - plaza.y) / plaza.ry) ** 3 <= 1 && occ[gy * gw + gx] < SOLID) occ[gy * gw + gx] = ROAD;
    const centre = c.fort ? 'keep' : (c.capital && stately(c)) || c.castle ? 'palace' : 'townhall', cands = guard ? [...new Set(['palace', 'keep'])] : [centre]; let cm = MODELS[centre], seat = centre;
    { const o = newest(c), m = o && !c.fort && !guard && o.mid && o.items.find(i => i.t === 'lm' && i.x === o.mid[0] && i.y === o.mid[1]); if (m) { const M = MODELS[centre]; if (Math.hypot(m.x - cx, m.y - cy) < 300 && fits(m.x, m.y, 0, M[0] + 2, M[1] + 2, MAIN) && closeLanes(m.x, m.y, M[0] + 2, M[1] + 2, true)) { cm = M; mid = [m.x, m.y]; } } } // (the town hall stays where it is)
    for (const kind of cands) for (const [allow, from, to] of [[FREE, 0, 92], [STREET, 0, 92], [MAIN, 0, 92], [STREET, 92, 460]]) for (let q = from; q < to && !mid; q++) { // from the north side round the square, then further out
      cm = MODELS[seat = kind];
      const r = 1 + (q / 23 | 0) * 0.16, j = q % 23, an = -Math.PI / 2 + (j & 1 ? 1 : -1) * ((j + 1) >> 1) * 0.273, x = cx + Math.cos(an) * (34 + cm[0] / 2) * r, y = plaza.y + Math.sin(an) * (22 + cm[1] / 2) * r;
      if (guard && !guard.has(((y / A) | 0) * N + ((x / A) | 0))) continue; if (fits(x, y, 0, cm[0] + 2, cm[1] + 2, allow) && (allow === FREE || closeLanes(x, y, cm[0] + 2, cm[1] + 2, allow === MAIN))) mid = [x, y];
    }
    if (guard && !mid) for (const allow of [STREET, MAIN]) for (let q = 0; q < 700 && !mid; q++) { // a narrow castle: the streets end at its keep
      const r = 26 + q * 0.2, an = q * 2.4 - 1.57, x = cx + Math.cos(an) * r, y = cy + Math.sin(an) * r; cm = MODELS[seat = 'keep']; if (guard.has(((y / A) | 0) * N + ((x / A) | 0)) && fits(x, y, 0, cm[0], cm[1], allow) && closeLanes(x, y, cm[0] - 6, cm[1] - 6, allow === MAIN, true)) mid = [x, y];
    }
    if (mid) { if (!c.fort) take(); put(seat, mid[0], mid[1], 0, c.fort || guard ? 0 : Math.min(n - 1, (seat === 'palace' ? PALACE_SIZE : MODELS.townhall[2]) - 1)); if (c.fort) { items[items.length - 1].since = c.castle.since - 40; items[items.length - 1].own = true; } } // (first the houses: the hall comes when the town has grown to it, the keep of a small castle just before its walls)
    if (!c.fort && fits(cx, cy + 14, 0, 18, 16, ROAD)) put(c.capital ? 'monument' : 'fountain', cx, cy + 14, 0, 1);
    // public buildings: each looks for the free site nearest to where it would like to stand
    const kirk = env === 'desert' ? 'mosque' : (env === 'forest' || env === 'snow') && h2(seed, 405) < 0.65 ? 'stave' : 'church';
    const want = [[kirk, 60], ['market', 50], ['inn', 55], ['well', 70], ['smithy', 90], ['guildhall', 60]];
    want.push(...INDUSTRY[c.industry].map((k, q) => [k, 130 + q * 50]));
    if (c.dock) want.push(['customs', 70], ['warehouse', 90], ['warehouse', 110], ['fishery', 120]);
    { const l = More.native(env, seed), wide = ([k]) => MODELS[k][0] > 38; want.splice(1, 0, ...l.filter(wide)); want.push(...l.filter((e) => !wide(e))); } // what belongs to its country (models.js); the widest look for room first
    want.unshift(['drill', 120]); want.push(['drill', 210], ['drill', 290], ['stable', 120], ['cemetery', 150], ['park', 90], ['barracks', 130], ['brewery', 110], ['court', 70], [env === 'desert' ? 'mosque' : 'cathedral', 75], ['well', 160], ['hospital', 140], ['cistern', 150], ['garden', 110], ['prison', 170], ['library', 100], ['mint', 80], ['gallows', 150], ['baths', 110], ['aqueduct', 170], ['inn', 190], ['arena', 180], ['granary', 200], ['monument', 160], [env === 'desert' ? 'mosque' : 'church', 220], ['observatory', 230], ['park', 220], ['smithy', 240], ['cemetery', 260], ['stable', 250]);
    want.push(...More.extras(env, seed)); // what only some towns have
    if (c.fort) want.splice(0, want.length, ['barracks', 110], [env === 'desert' ? 'mosque' : 'church', 90], ['stable', 100], ['drillS', 95], ['granary', 110], ['smithy', 90], ['well', 50], ['brewery', 110], ['stable', 120], ['barracks', 120], ['garden', 100]);
    const yardWays = []; if (c.fort && mid) { // the ways of a small castle: round the keep, and one to every gate
      const rx = MODELS.keep[0] / 2 + 13, ry = MODELS.keep[1] / 2 + 13, lay = (pts, sd) => { let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); yardWays.push({ pts, len, w: 8, k: 0, sd }); for (let k = 0; k < 8; k++) for (let j = 0; j < 4; j++) disc(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * j / 4, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * j / 4, 5, STREET); };
      const on = (an) => [mid[0] + Math.cos(an) * rx, mid[1] + 2 + Math.sin(an) * ry], doors = c.castle.segs.map((g, k) => [g, TownCastle.geo(c).out[k]]).filter(q => q[0].type === 'gate').map(([g, o]) => [(g.x + 0.5) * A, (g.y + 0.5) * A, o]), gates = doors.map(([x, y, o]) => [x - o[0] * 28, y - o[1] * 28]) /* straight in, then they turn */, look = (h2(seed, 41) * 5) | 0, front = [mid[0], mid[1] + ry + 3];
      const bend = (a, b, k) => { const dx = b[0] - a[0], dy = b[1] - a[1]; lay(Array.from({ length: 9 }, (_, q) => { const u = q / 8, s = Math.sin(u * Math.PI) * k; return [a[0] + dx * u - dy * s, a[1] + dy * u + dx * s]; }), 4 + yardWays.length); };
      const past = (a, k) => { // from a gate to the yard before the keep, round the keep where it is in the way
        const sd = a[0] < mid[0] ? -1 : 1, w = [mid[0] + sd * (rx + 1), mid[1] + 4]; if (a[1] < mid[1] + ry - 6) { bend(a, w, k); bend(w, front, -sd * 0.25); } else bend(a, front, k); };
      if (look === 0) { for (let q = 0; q < 4; q++) lay(Array.from({ length: 9 }, (_, k) => on((q + k / 8) * Math.PI / 2)), q); for (const g of gates) bend(g, on(Math.atan2((g[1] - mid[1]) / ry, (g[0] - mid[0]) / rx)), 0); } // a ring round the keep
      else if (look === 1) { const X = rx + 1, Y = ry + 1, k = [[-X, -Y], [X, -Y], [X, Y], [-X, Y]].map(p => [mid[0] + p[0], mid[1] + 2 + p[1]]); for (let q = 0; q < 4; q++) bend(k[q], k[(q + 1) & 3], 0); for (const g of gates) { const p = [clamp(g[0], k[0][0], k[1][0]), clamp(g[1], k[0][1], k[2][1])]; bend(g, p, 0); } } // a square court
      else if (look === 2) for (const g of gates) past(g, 0); // straight to the yard
      else if (look === 3) gates.forEach((g, q) => past(g, (h2(seed, q, 42) < 0.5 ? -1 : 1) * (0.16 + h2(seed, q, 43) * 0.14))); // winding ways
      else { const sd = h2(seed, 44) < 0.5 ? -1 : 1, w = [mid[0] + sd * (rx + 1), mid[1] + 4]; for (const g of gates) { const far = Math.sign(g[0] - mid[0]) === -sd && Math.abs(g[1] - mid[1]) < ry + 20; if (far) past(g, 0.08); else bend(g, w, (h2(seed, g[0] | 0, 45) - 0.5) * 0.3); } bend(w, front, -sd * 0.3); } // one street past the keep
      if (look < 2) for (let q = 0; q < 4; q++) yardWays[q].court = true; const root = yardWays.length; doors.forEach((d, q) => lay(Array.from({ length: 9 }, (_, k) => [d[0] + (gates[q][0] - d[0]) * k / 8, d[1] + (gates[q][1] - d[1]) * k / 8]), 90 + q)); if (look > 1) for (let q = 0, m = 0; q < 24 && m < 2 + (h2(seed, 46) * 2 | 0); q++) { // alleys to the quarters of the garrison
        const from = yardWays[(h2(seed, q, 47) * root) | 0]; if (!from) break; const p = from.pts[2 + ((h2(seed, q, 48) * 5) | 0)], an = h2(seed, q, 49) * 6.283, r = 45 + h2(seed, q, 50) * 45, e = [p[0] + Math.cos(an) * r, p[1] + Math.sin(an) * r]; let ok = true; for (let u = 0.1; u <= 1.25 && ok; u += 0.1) { const x = p[0] + (e[0] - p[0]) * u, y = p[1] + (e[1] - p[1]) * u; ok = tileK(x, y) !== undefined && !(Math.abs(x - mid[0]) < rx - 2 && Math.abs(y - mid[1]) < ry - 2); } if (ok) { bend(p, e, (h2(seed, q, 51) - 0.5) * 0.3); m++; }
      }
    }
    const inner = c.castle && c.castle.open ? castleInside(c) : null, WITHIN = new Set(['church', 'cathedral', 'mosque', 'court', 'mint', 'barracks', 'library', 'prison', 'guildhall', 'monument', 'stave', 'chapel', 'clocktower', 'armoury', 'temple']), astray = (kind, x, y, strict) => inner && (strict || !WITHIN.has(kind)) && inner.has(((y / A) | 0) * N + ((x / A) | 0)) !== WITHIN.has(kind); // a castle in the middle holds what matters; markets, trades and yards lie outside it
    const place = ([kind, dist], q) => {
      const m = MODELS[kind], a0 = h2(q, 3, seed) * 6.283; let best = null, bv = 1e9;
      for (let ring = 0; ring < 9; ring++) for (let j = 0; j < 14; j++) {
        const rr = 34 + ring * 26, an = a0 + j / 14 * 6.283 + ring * 0.3, x = cx + Math.cos(an) * rr, y = cy + Math.sin(an) * rr, tk = tileK(x, y);
        if (tk === undefined || tk >= Math.max(10, m[2] + 26) || astray(kind, x, y, true)) continue;
        const v = Math.abs(rr - dist) + tk * 1.5 + h2(j, ring, seed + q) * 30; if (v >= bv) continue;
        if (fits(x, y, 0, m[0] + 3, m[1] + 4, FREE)) { bv = v; best = [x, y, Math.max(tk, top)]; }
      }
      if (!best) for (let k = 1; k < Math.min(n, m[2] + 30) && !best; k++) for (let j = 0; j < 9; j++) { // tight town: big buildings may close a back lane
        const x = ((fp[k] % N) + 0.2 + (j % 3) * 0.3) * A, y = (((fp[k] / N) | 0) + 0.2 + ((j / 3) | 0) * 0.3) * A;
        if (astray(kind, x, y, false)) continue; const lanes = m[0] > 26 && k > 4; if (fits(x, y, 0, m[0] + 2, m[1] + 2, lanes ? STREET : FREE) && (!lanes || closeLanes(x, y, m[0] + 2, m[1] + 2))) { best = [x, y, Math.max(k, top)]; break; }
      }
      if (!best) return kind === 'drill' ? place(['drillS', dist], q) : undefined; // no room for the big training ground: a small one
      fits(best[0], best[1], 0, m[0] + 2, m[1] + 2, STREET); take(); put(kind, best[0], best[1], 0, Math.max(best[2], 0)); if (c.fort) items[items.length - 1].min = 0;
    };
    // What stood there under the plan before (this town's, or that of a town that has grown into it) stays where it can: houses do not move because a road came or two towns became one
    const before = [newest(c), ...lately].filter(p => p && p.items.length && p.box[0] < x1 * A && p.box[2] > x0 * A && p.box[1] < y1 * A && p.box[3] > y0 * A), same = before[0] && before[0].c === c && before[0].last === fp[n - 1] && before[0].n === n, spare = new Map();
    for (const p of before) for (const i of p.items) if (i.t === 'lm' && !i.sub) { if (!spare.has(i.kind)) spare.set(i.kind, []); spare.get(i.kind).push(i); }
    const keepHouses = function* (standing) { if (!c.fort) for (const p of before) { const own = p === before[0] && p.c === c; let q = 0; for (const i of p.items) if (i.t === 'house' && !i.sub && (own && i.k >= c.size) !== standing) { if ((++q & 63) === 0) yield; if (fits(i.x, i.y, i.a, i.w + 1, i.d + 1, FREE)) { take(); items.push(Object.assign({}, i, { k: same ? Math.max(i.k, top) : top })); } } } };
    // First the public buildings that stay where they are, then the houses that stand, and only then what is new or has lost its place: a church that had to
    // make way for a road once came down on houses that were just being built, and they began anew elsewhere
    const lost = []; for (let q = 0; q < want.length; q++) {
      const [kind] = want[q], m = MODELS[kind], l = spare.get(kind); let done = false;
      while (l && l.length && !done) { const i = l.shift(), lanes = m[0] > 26; if (!astray(kind, i.x, i.y, false) && fits(i.x, i.y, 0, m[0] + 2, m[1] + 2, lanes ? STREET : FREE) && (!lanes || closeLanes(i.x, i.y, m[0] + 2, m[1] + 2))) { fits(i.x, i.y, 0, m[0] + 2, m[1] + 2, STREET); take(); put(kind, i.x, i.y, 0, same ? Math.max(i.k, top) : top); if (c.fort) items[items.length - 1].min = 0; done = true; } }
      if (!done) lost.push(q); yield;
    }
    yield* keepHouses(true); for (const q of lost) { place(want[q], q); yield; }
    // houses along both sides of every street, the front door to the street
    const house = (x, y, a, w, d, k, q, dist) => { const sd = (Math.imul(k + 1, 7919) + q * 131 + seed) | 0, r = [h2(sd, 1), h2(sd, 2), h2(sd, 3), h2(sd, 4), h2(sd, 5)]; items.push({ t: 'house', x, y, a, w, d, k, sd, r, sh: (h2(sd, 6) * SHAPES) | 0, dist, big: Math.max(w, d), h: 24 }); };
    if (c.fort && mid) for (let q = 0, many = 0; q < 1200 && many < 18; q++) { // the quarters of the garrison and its families, with their backs to the wall
      const an = h2(q, 31, seed) * 6.283, r = 150 - (q % 90) * 1.1, x = cx + Math.cos(an) * r * 1.1, y = cy + Math.sin(an) * r, w = 12 + (h2(q, 32, seed) * 7 | 0), d = 12 + (h2(q, 33, seed) * 4 | 0), a = Math.round((Math.atan2(mid[1] - y, mid[0] - x) - Math.PI / 2) / (Math.PI / 2)) * Math.PI / 2;
      if (tileK(x, y) !== undefined && fits(x, y, a, w + 2, d + 4, FREE)) { take(); house(x, y, a, w, d, 0, 9500 + q, 4); many++; }
    }
    yield* keepHouses(false);
    for (const s of streets) {
      if (s.closed || c.fort) continue; if ((s.e & 7) === 0) yield;
      const t = fp[s.k], dist = Math.hypot((t % N) - c.x, ((t / N) | 0) - c.y), core = dist < 3.2, gapM = core ? 1.2 : dist < 6 ? 4 : 11;
      for (const sg of [1, -1]) {
        let u = 5 + h2(s.e, sg, seed) * 5, q = 0;
        while (u < s.len - 5) {
          const w = (core ? 11 : 13) + ((h2(s.e, q, seed + sg) * 9) | 0), d = 13 + ((h2(s.e, q, seed + sg + 7) * 7) | 0), um = Math.min(0.999, (u + w / 2) / s.len) * 8, i = um | 0, ft = um - i, p = s.pts[i], r = s.pts[i + 1];
          const dx = r[0] - p[0], dy = r[1] - p[1], l = Math.hypot(dx, dy) || 1, off = s.w / 2 + d / 2 + 2, x = p[0] + dx * ft - dy / l * off * sg, y = p[1] + dy * ft + dx / l * off * sg;
          let a = Math.atan2(dy, dx) + (sg > 0 ? Math.PI : 0); a = Math.round(a / (Math.PI / 24)) * (Math.PI / 24);
          if (fits(x, y, a, w + 1, d + 1, FREE)) { take(); house(x, y, a, w, d, Math.max(s.k, top), s.e * 40 + q * 2 + (sg > 0 ? 1 : 0), dist); u += w + 1 + h2(s.e, q, seed + 9) * gapM; } else u += 4;
          if (++q > 14) break;
        }
      }
    }
    // the inside of the blocks: back houses, sheds, gardens, trees, wood piles, washing lines
    for (let k = 1; k < n; k++) {
      if ((k & 3) === 0) yield; const t = fp[k], tx = (t % N) * A, ty = ((t / N) | 0) * A, dist = Math.hypot((t % N) - c.x, ((t / N) | 0) - c.y);
      for (let q = 0; q < 53; q++) {
        const x = tx + h2(t, q, 11) * A, y = ty + h2(t, q, 12) * A, r = h2(t, q, 13);
        if (q < 16) { if (!c.fort && r < (dist < 7 ? 0.9 : dist < 11 ? 0.6 : 0.35)) { const w = 11 + (h2(t, q, 14) * 6 | 0), d = 11 + (h2(t, q, 15) * 4 | 0), a = (h2(t, q, 16) < 0.5 ? 0 : Math.PI) + (Math.round((h2(t, q, 17) - 0.5) * 6) * Math.PI / 24); if (fits(x, y, a, w + 2, d + 3, FREE)) { take(); house(x, y, a, w, d, Math.max(k, top), 9000 + q, dist + 2); } } }
        else if (q < 23) { const w = 9 + (r * 9 | 0), d = 8 + (h2(t, q, 14) * 8 | 0); if (fits(x, y, 0, w + 1, d + 1, FREE)) { take(); items.push({ t: 'plot', x, y, a: 0, w, d, k: Math.max(k, top), sd: t * 7 + q, big: w, h: 2, v: (h2(t, q, 15) * 5) | 0 }); } }
        else if (fits(x, y, 0, 5, 5, FREE)) { take(); items.push({ t: 'prop', x, y, a: 0, w: 5, d: 5, k: Math.max(k, top), sd: t * 7 + q, big: 14, h: r < 0.55 ? 0 : 3, v: r }); }
      }
    }
    yield; const lanes = sub.size ? suburbPlan(c, sub, { N, seed, e, env, disc, fits, take, items, put, house }) : []; yield;
    lanes.push(...yardWays, ...gateLanes); if (c.fort) for (const i of items) { i.k = 0; i.min = 0; }
    items.sort((a, b) => a.y - b.y);
    // walks through the streets for the townsfolk: each is a chain of street pieces
    { // no street ends over the river: a way that goes nowhere from there is given up
      const onRoad = new Set(); for (const r of roadsOf(c)) for (const t of r.path) onRoad.add(t); const over = (k) => TownGround.river(P[k][0], P[k][1], 0) && !onRoad.has(fp[k]);
      for (let again = true; again;) { again = false; const deg = new Map(), open = streets.filter(s => !s.closed); for (const s of open) for (const k of [s.a, s.b]) deg.set(k, (deg.get(k) || 0) + 1); for (const s of open) if ((deg.get(s.a) === 1 && over(s.a)) || (deg.get(s.b) === 1 && over(s.b))) { s.closed = true; again = true; } }
    }
    const adj = new Map(); for (const s of streets) if (!s.closed) { for (const [p, q] of [[s.a, s.b], [s.b, s.a]]) { if (!adj.has(p)) adj.set(p, []); adj.get(p).push([s, q]); } }
    const walks = [];
    for (let q = 0; q < 150; q++) {
      let at = Math.min(n - 1, (h2(q, 21, seed) ** 1.6 * n * 0.95) | 0), prev = -1, kmax = at, L = 0; const line2 = [];
      for (let j = 0; j < 9; j++) { const o = (adj.get(at) || []).filter(v => v[1] !== prev && v[0].k <= Math.max(kmax, 6 + q * 0.6)); if (!o.length) break; const [s, to] = o[(h2(q, j, seed + 5) * o.length) | 0], pp = s.a === at ? s.pts : s.pts.slice().reverse(); for (let k = line2.length ? 1 : 0; k < pp.length; k++) line2.push(pp[k]); L += s.len; prev = at; at = to; kmax = Math.max(kmax, s.k); }
      if (line2.length > 3) walks.push({ pts: line2, len: L, k: kmax, sd: q });
    }
    for (const l of lanes) walks.push({ pts: l.pts, len: l.len, k: 0, sub: l.sub, sd: 200 + l.sd }); // (`sub` is missing for the ways within a small castle)
    return { c, n, last: fp[n - 1], env, e, seed, lanes, P, streets: streets.filter(s => !s.closed), items, plaza, mid: mid && [mid[0], mid[1], cm[0] / 2 + 5, cm[1] / 2 + 5], walks, occ, gw, gh, ox, oy, harbor, pave: hex(S.pave), dirt: hex(S.dirt), box: [x0 * A, y0 * A, x1 * A, y1 * A] };
  }
  // A village: lanes from tile to tile, cottages with gardens strung loosely along them and along the track, a well, and what the people live
  // from: a mill and barns, a cattle yard, a sawmill, kilns, fishing huts, salt pans, a quarry, a pit. Items carry `k`, the tile that must be settled.
  const WORKPLACES = { rice: ['granary', 'watermill'], grain: ['windmill', 'granary'], orchard: ['granary', 'market'], cattle: ['ranch', 'stable'], spice: ['greenhouse', 'warehouse'], timber: ['sawmill', 'sawmill'], charcoal: ['kiln', 'kiln'], fish: ['fishery', 'fishery'], salt: ['saltworks', 'saltworks'], quarry: ['quarry', 'quarry'], mine: ['mine', 'spoil', 'smithy'],
    wool: ['sheepfold', 'weaver'], horse: ['stud', 'stable'], cheese: ['dairy', 'sheepfold'], wine: ['winepress', 'vineyard'], tea: ['tearoom', 'warehouse'], silk: ['silkhouse', 'weaver'], olive: ['oilpress', 'granary'], honey: ['beehouse', 'apiary'], date: ['datery', 'datery'], camel: ['camelyard', 'warehouse'],
    incense: ['incense', 'incense'], tar: ['tarkiln', 'tarkiln'], fur: ['trapper', 'furrier'], reindeer: ['herdcamp', 'smokehouse'], clay: ['pottery', 'claypit'], peat: ['peatery', 'peatery'], oyster: ['oysterbeds', 'fishery'], kelp: ['kelpracks', 'kelpracks'] };
  const MINE_WORKS = [['mine', 0], ['adit', 0], ['spoil', 1], ['smelter', 1], ['well', 1], ['inn', 1], ['spoil', 2], ['smithy', 2], ['mine', 3], ['smelter', 3], ['adit', 4], ['spoil', 4], ['warehouse', 4]]; // a mining town: pits, galleries, heaps of waste and smelting houses everywhere
  function villagePlan(c, o) {
    const { N, seed, e, env, disc, fits, take, items, put, P } = o, fp = c.footprint, n = fp.length, lanes = [], ways = [];
    const at = (x, y) => fp.indexOf(((y / A) | 0) * N + ((x / A) | 0));
    for (const r of roadsOf(c)) { const cv = routeCurve(r); let run = null; for (let u = 0; u <= cv.length - 1; u += 0.125) { const q = routePoint(cv, u), x = q[0] * A, y = q[1] * A; if (at(x, y) < 0) { run = null; continue; } if (!run) ways.push(run = { pts: [], w: 8 }); run.pts.push([x, y]); } }
    const add = (it) => { items.push(it); return true; };
    // the places of work, the first in the middle of things
    const work = (c.village.town ? MINE_WORKS : WORKPLACES[c.village.kind].map((kind, q) => [kind, q ? 2 : 0])).concat(c.village.town ? [[env === 'desert' ? 'mosque' : 'church', 4]] : [['well', 1], [env === 'desert' ? 'mosque' : (env === 'forest' || env === 'snow') && h2(seed, 405) < 0.65 ? 'stave' : 'church', 4], [More.village(env, seed), 2]]);
    const was = newest(c), kept = new Set(); // what stood there under the plan before stays where it can, as in a town
    const reach = c.village.town ? n : Math.max(2, Math.min(n, 1 + Math.floor(VILLAGE_TRADES[c.village.kind].cap * 0.9 / 80))); /* so many tiles it will have houses on when it is grown: what lies beyond them would never be built */ let door = null; const build = ([kind, from], q) => { const m = MODELS[kind]; let best = null, bv = 1e9; const o1 = was && was.items.find(i => i.t === 'lm' && i.kind === kind && !kept.has(i)); if (o1) { kept.add(o1); if (at(o1.x, o1.y) >= 0 && (q > 1 || o1.k < reach) && fits(o1.x, o1.y, 0, m[0] + 3, m[1] + 4, FREE)) best = [o1.x, o1.y, Math.max(from, o.topOf())]; } if (!best) for (let t = 0; t < (c.village.town ? 420 : 130); t++) { const k = c.village.town ? (h2(t, q, seed + 2) * n) | 0 : Math.min(n - 1, from + (h2(t, q, seed + 2) * 2 | 0)), x = P[k][0] + (h2(t, q, seed + 3) - 0.5) * 100, y = P[k][1] + (h2(t, q, seed + 4) - 0.5) * 100, v = Math.hypot(x - P[k][0], y - P[k][1]) + k * 20; if (v < bv && at(x, y) >= 0 && fits(x, y, 0, m[0] + 4, m[1] + 5, FREE)) { bv = v; best = [x, y, Math.max(from, o.topOf())]; } } if (!c.village.town && q < 2 && (!best || best[2] >= reach)) { // the trade a village lives from has to have its place: look all over its ground
        best = null; bv = 1e9; for (let k = 0; k < reach; k++) for (let y = 4; y < A; y += 6) for (let x = 4; x < A; x += 6) { const X = (fp[k] % N) * A + x, Y = ((fp[k] / N) | 0) * A + y, v = Math.hypot(X - P[0][0], Y - P[0][1]) + k * 8; if (v < bv && fits(X, Y, 0, m[0] + 3, m[1] + 4, FREE) && o.topOf() < reach) { bv = v; best = [X, Y, Math.max(from, o.topOf())]; } }
      } else if (best && !c.village.town && best[2] > from + 2) return; if (!best) return; fits(best[0], best[1], 0, m[0] + 3, m[1] + 4, FREE); take(); put(kind, best[0], best[1], 0, best[2]); items[items.length - 1].min = 0; if (!q) door = [best[0], best[1] + m[1] / 2 + 6]; };
    if (!c.village.town) build(work[0], 0); // before the lanes, which go round it
    const yard = !c.village.town && items[0], inYard = (p, m) => yard && Math.abs(p[0] - yard.x) < yard.w / 2 + m && Math.abs(p[1] - yard.y) < yard.d / 2 + m;
    const beside = (p) => { if (!inYard(p, 7)) return p; const w = yard.w / 2 + 8, d = yard.d / 2 + 8; return [[p[0], yard.y + d], [yard.x - w, p[1]], [yard.x + w, p[1]], [p[0], yard.y - d]].map((q, k) => [q, (at(q[0], q[1]) < 0 ? 999 : 0) + (k ? 0 : -8) + Math.hypot(q[0] - p[0], q[1] - p[1])]).sort((q, w2) => q[1] - w2[1])[0][0]; }; // a lane does not end in the yard but before it
    const line2 = (a, b, k, sd) => { a = beside(a); b = beside(b); for (const more of [0, 30, -30, 55, -55, 80, -80]) { const l = curve(a, b, k, sd, more); if (l.pts.every(p => !inYard(p, 4))) { lanes.push(l); ways.push(l); return; } } };
    const curve = (a, b, k, sd, more) => { const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, bend = (h2(k, sd, seed) - 0.5) * 24 + more, mx = (a[0] + b[0]) / 2 - dy / len * bend, my = (a[1] + b[1]) / 2 + dx / len * bend, pts = []; for (let q = 0; q <= 8; q++) { const t = q / 8, u = 1 - t; pts.push([a[0] * u * u + 2 * mx * u * t + b[0] * t * t, a[1] * u * u + 2 * my * u * t + b[1] * t * t]); } const l = { pts, len, w: 6, k, sd }; return l; };
    const covered = (p) => ways.some(w => w.w === 8 && w.pts.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 16)); // a road leads there already
    for (let k = 1; k < n; k++) { let b = 0, bd = 1e9; for (let j = 0; j < k; j++) { const d = Math.hypot(P[j][0] - P[k][0], P[j][1] - P[k][1]); if (d < bd) { bd = d; b = j; } } if (!covered(P[k])) line2(P[b], P[k], k, 1); }
    { const a = h2(seed, 41) * 6.283; for (let j = 0; j < 8; j++) { const an = a + j * 2.4, q = [P[0][0] + Math.cos(an) * 28, P[0][1] + Math.sin(an) * 28]; if (at(q[0], q[1]) >= 0 && !covered(q)) { line2(P[0], q, 0, 2); break; } } } // the first houses stand on a short lane of their own
    for (const l of lanes) for (let k = 0; k < 8; k++) for (let j = 0; j < 4; j++) disc(l.pts[k][0] + (l.pts[k + 1][0] - l.pts[k][0]) * j / 4, l.pts[k][1] + (l.pts[k + 1][1] - l.pts[k][1]) * j / 4, 4, STREET);
    work.forEach((w, q) => { if (q || c.village.town) build(w, q); });
    const home = (x, y, a, sd, dist) => {
      const w = 13 + (h2(sd, 1, seed) * 7 | 0), d = 12 + (h2(sd, 2, seed) * 5 | 0); if (at(x, y) < 0 || !fits(x, y, a, w + 5, d + 5, FREE)) return; take(); const k = Math.max(at(x, y), o.topOf()), r = [h2(sd, 1), h2(sd, 2), h2(sd, 3), 0.2, h2(sd, 5)]; add({ t: 'house', x, y, a, w, d, k, sd, r, sh: (h2(sd, 6) * SHAPES) | 0, dist: 9, big: Math.max(w, d), h: 24 });
      for (let t = 0, got = 0; t < 4 && got < 2; t++) { const g = a + [-Math.PI / 2, 0, Math.PI, Math.PI / 2][t], gw = 13 + (h2(sd, t, seed + 21) * 13 | 0), gd = 11 + (h2(sd, t, seed + 22) * 9 | 0), R = 5 + Math.max(w, d) / 2 + Math.max(gw, gd) / 2, X = x + Math.cos(g) * R, Y = y + Math.sin(g) * R; if (at(X, Y) >= 0 && h2(sd, t, seed + 23) < 0.7 && fits(X, Y, 0, gw + 2, gd + 2, FREE)) { take(); got++; add({ t: 'plot', x: X, y: Y, a: 0, w: gw, d: gd, k: Math.max(k, o.topOf()), sd: sd * 7 + t, big: gw, h: 2, v: (h2(sd, t, seed + 24) * 5) | 0 }); } }
    };
    if (was) for (const t of ['house', 'plot']) for (const i of was.items) if (i.t === t && at(i.x, i.y) >= 0 && fits(i.x, i.y, i.a, i.w + 2, i.d + 2, FREE)) { take(); add(Object.assign({}, i, { k: Math.max(at(i.x, i.y), o.topOf()) })); }
    let id = 0; for (const w of ways) for (const sg of [1, -1]) for (let k = 0; k < w.pts.length - 1; k++) {
      const p = w.pts[k], q = w.pts[k + 1]; id++; if (h2(id, sg, seed + 31) > 0.62) continue; const a = Math.atan2(q[1] - p[1], q[0] - p[0]), off = w.w / 2 + 11 + h2(id, sg, seed + 32) * 8;
      home(p[0] - Math.sin(a) * off * sg, p[1] + Math.cos(a) * off * sg, Math.round((a + (sg > 0 ? Math.PI : 0) + (h2(id, 5, seed) - 0.5) * 0.4) / (Math.PI / 24)) * (Math.PI / 24), (id * 131 + seed * 7 + (sg > 0 ? 1 : 0)) | 0);
    }
    fp.forEach((t, k) => { const tx = (t % N) * A, ty = ((t / N) | 0) * A; for (let q = 0; q < 3; q++) if (h2(t, q, seed + 41) < 0.5) home(tx + h2(t, q, 2) * A, ty + h2(t, q, 3) * A, (Math.round((h2(t, q, 4) - 0.5) * 6)) * Math.PI / 24, (t * 13 + q) | 0);
      for (let q = 0; q < 12; q++) { const x = tx + h2(t, q, 51) * A, y = ty + h2(t, q, 52) * A, r = h2(t, q, 53); if (!fits(x, y, 0, 6, 6, FREE)) continue; take(); add({ t: 'prop', x, y, a: 0, w: 5, d: 5, k: Math.max(k, o.topOf()), sd: t * 7 + q, big: 14, h: r < 0.6 ? 0 : 3, v: r < 0.6 ? r * 0.8 : 0.55 + (r - 0.6) }); } });
    items.sort((a, b) => a.y - b.y);
    const walks = ways.filter(w => w.pts.length > 3).map((w, q) => { let len = 0; for (let k = 1; k < w.pts.length; k++) len += Math.hypot(w.pts[k][0] - w.pts[k - 1][0], w.pts[k][1] - w.pts[k - 1][1]); return { pts: w.pts, len, k: w.k || 0, sd: q * 5 + (seed & 31) }; });
    return { c, env, e, seed, lanes, P, streets: [], items, plaza: null, mid: null, door: door && [[P[0][0] / A, P[0][1] / A], [(P[0][0] + door[0]) / 2 / A, (P[0][1] + door[1]) / 2 / A], [door[0] / A, door[1] / A]], walks, occ: o.occ, gw: o.gw, gh: o.gh, ox: o.ox, oy: o.oy, harbor: null, pave: o.pave, dirt: o.dirt, box: o.box };
  }
  const outerLane = (c, s) => { const l = levelOf(c), y = Homes.yearOf(c); return s <= l.n ? (l.up[s] === undefined || y > l.up[s] ? 1 : 0) : l.off[s] === undefined ? 0 : Math.round(clamp(1 - (y - l.off[s] - 60) / 120) * 20) / 20; };
  const laneSeen = (c, l) => (l.court && Homes.yearOf(c) < c.castle.since - 40 ? 0 : laneShown(c, l)); // as it is painted: the paving round a keep comes with the keep (an empty square looked like a castle begun before the houses)
  const laneShown = (c, l) => (l.gate && Homes.goneOf(c) === undefined && !TownCastle.stage(c, l.gate) ? 0 : l.sub === undefined || Homes.goneOf(c) !== undefined ? Homes.street(c, l.sub === undefined ? l.k : 0, l.pts[4][0], l.pts[4][1]) : outerLane(c, l.sub)); // how well kept it is, 0 = not there
  // The suburbs: cottages with gardens strung along the roads from the gates, a few back lanes, an inn and a mill, thinner with every step from
  // the wall. Everything carries `sub`, the level (see `level`) from which it stands.
  function suburbPlan(c, sub, { N, seed, e, env, disc, fits, take, items, put, house }) {
    for (const p of TownCastle.geo(c).P) disc(p[0], p[1], 36, BLOCK); // room for the moat and the foot of the wall
    const at = (x, y) => sub.get(((y / A) | 0) * N + ((x / A) | 0)), lanes = [], ways = [], need = (d, r) => Math.max(1, Math.min(6, Math.round(d * 0.6 + r * 3.2 - 0.6)));
    const mark = (from, s) => { for (let q = from; q < items.length; q++) items[q].sub = s; };
    for (const r of roadsOf(c)) { const cv = routeCurve(r); let run = null; for (let u = 0; u < cv.length - 1; u += 0.125) { const q = routePoint(cv, u), x = q[0] * A, y = q[1] * A; if (at(x, y) === undefined) { run = null; continue; } if (!run) ways.push(run = { pts: [], w: 12 }); run.pts.push([x, y]); } }
    const lane = (x, y, a, len, s) => { const pts = [], b = (h2(x | 0, y | 0, seed) - 0.5) * 0.9; for (let k = 0; k <= 8; k++) { pts.push([x, y]); x += Math.cos(a) * len / 8; y += Math.sin(a) * len / 8; a += b / 8; } if (pts.slice(1).some(p => at(p[0], p[1]) === undefined || TownGround.river(p[0], p[1], 8) || TownGround.wet(p[0], p[1]))) return; const l = { pts, len, w: 6, sub: s, sd: lanes.length }; lanes.push(l); ways.push(l); };
    for (const w of ways.slice()) for (let k = 8, q = 0; k < w.pts.length - 6; k += 11 + (h2(k, q, seed + 3) * 9 | 0), q++) { const p = w.pts[k], n = w.pts[k + 1], a = Math.atan2(n[1] - p[1], n[0] - p[0]) + (h2(k, q, seed + 4) < 0.5 ? 1 : -1) * (1.2 + h2(k, q, seed + 5) * 0.7); lane(p[0], p[1], a, 60 + h2(k, q, seed + 6) * 90, need(at(p[0], p[1]), h2(k, q, seed + 7))); }
    for (const l of lanes) for (let k = 0; k < 8; k++) for (let j = 0; j < 4; j++) disc(l.pts[k][0] + (l.pts[k + 1][0] - l.pts[k][0]) * j / 4, l.pts[k][1] + (l.pts[k + 1][1] - l.pts[k][1]) * j / 4, 4, STREET);
    // the few bigger buildings, a little back from a road
    const big = [['inn', 2], ['stable', 3], [env === 'desert' ? 'well' : 'windmill', 3], ['smithy', 4], ['well', 2], [env === 'desert' ? 'mosque' : 'church', 6]].filter(b => MODELS[b[0]]);
    big.forEach(([kind, s], q) => { const m = MODELS[kind]; for (let t = 0; t < 60; t++) { const w = ways[(h2(q, t, seed + 11) * ways.length) | 0]; if (!w) return; const p = w.pts[(h2(q, t, seed + 12) * w.pts.length) | 0], a = h2(q, t, seed + 13) * 6.283, r = 14 + Math.max(m[0], m[1]) * 0.6 + h2(q, t, seed + 14) * 14, x = p[0] + Math.cos(a) * r, y = p[1] + Math.sin(a) * r; if (at(x, y) === undefined || !fits(x, y, 0, m[0] + 8, m[1] + 8, FREE)) continue; take(); const n = items.length; put(kind, x, y, 0, 0); mark(n, s); return; } });
    // cottages: the front to the way, a garden behind or beside it
    const home = (x, y, a, s, sd) => { const w = 12 + (h2(sd, 1, seed) * 7 | 0), d = 12 + (h2(sd, 2, seed) * 5 | 0); if (at(x, y) === undefined || !fits(x, y, a, w + 6, d + 6, FREE)) return false; take(); const n = items.length; house(x, y, a, w, d, 0, 20000 + sd, 12);
      for (let t = 0; t < 4; t++) { const g = a + [-Math.PI / 2, 0, Math.PI, Math.PI / 2][t], gw = 12 + (h2(sd, t, seed + 21) * 12 | 0), gd = 10 + (h2(sd, t, seed + 22) * 8 | 0), r = 6 + Math.max(w, d) / 2 + Math.max(gw, gd) / 2, X = x + Math.cos(g) * r, Y = y + Math.sin(g) * r; if (at(X, Y) !== undefined && h2(sd, t, seed + 23) < 0.7 && fits(X, Y, 0, gw + 2, gd + 2, FREE)) { take(); items.push({ t: 'plot', x: X, y: Y, a: 0, w: gw, d: gd, k: 0, sd: sd * 7 + t, big: gw, h: 2, v: (h2(sd, t, seed + 24) * 5) | 0 }); if (t > 1) break; } }
      mark(n, s); return true; };
    let id = 0; for (const w of ways) for (const sg of [1, -1]) for (let k = 1; k < w.pts.length - 1; k++) {
      const p = w.pts[k], n = w.pts[k + 1], d = at(p[0], p[1]); id++; if (d === undefined || h2(id, sg, seed + 31) > (w.w > 6 ? 0.42 : 0.6) - d * 0.035) continue;
      const a = Math.atan2(n[1] - p[1], n[0] - p[0]), off = w.w / 2 + 12 + h2(id, sg, seed + 32) * 9, s = Math.max(w.sub || 1, need(d, h2(id, sg, seed + 33)));
      home(p[0] - Math.sin(a) * off * sg, p[1] + Math.cos(a) * off * sg, Math.round((a + (sg > 0 ? Math.PI : 0) + (h2(id, 5, seed) - 0.5) * 0.4) / (Math.PI / 24)) * (Math.PI / 24), s, id);
    }
    for (const [t, d] of sub) { // single farms off the ways, then orchard trees, bushes and wood piles
      const tx = (t % N) * A, ty = ((t / N) | 0) * A; if (h2(t, 1, seed + 41) < 0.3) home(tx + h2(t, 2, seed) * A, ty + h2(t, 3, seed) * A, (Math.round((h2(t, 4, seed) - 0.5) * 6)) * Math.PI / 24, need(d + 1, h2(t, 5, seed)), 5000 + (t % 9973));
      for (let q = 0; q < 7; q++) { const x = tx + h2(t, q, 51) * A, y = ty + h2(t, q, 52) * A, r = h2(t, q, 53); if (!fits(x, y, 0, 6, 6, FREE)) continue; take(); items.push({ t: 'prop', x, y, a: 0, w: 5, d: 5, k: 0, sub: 1, sd: t * 7 + q, big: 14, h: r < 0.72 ? 0 : 3, v: r < 0.72 ? r * 0.7 : 0.55 + (r - 0.72) * 1.1 }); }
    }
    return lanes;
  }
  // Suburbs outside the walls grow and shrink with the people of the city: 0 (none) to 6
  const levels = new WeakMap();
  // (n = the level, up / off = since when each one is being built or given up, as far as it was seen here; at = when it changed last)
  const NOLEVEL = { n: 0, up: [], off: [], was: [], at: -1e9 };
  function levelOf(c) { return Homes.levelOf(c) || levelNow(c); } // (the pictures of a town keep the level of their moment)
  function levelNow(c) {
    if (!c.castle || c.castle.open || c.fort) return NOLEVEL; const l = levels.get(c), v = c.castle.progress < c.castle.segs.length * 0.9 ? 0 : clamp((c.pop - 40000) / 25000, 1, 6); if (l && (v ? l.n && Math.abs(v - l.n - 0.5) < 0.8 : !l.n)) return l; const n = Math.floor(v);
    if (!l) { const m = { n, up: [], off: [], was: [], at: -1e9 }; levels.set(c, m); return m; } if (n === l.n) return l;
    for (let s = l.n + 1; s <= n; s++) { l.up[s] = state.year + (s - l.n - 1) * 14; l.off[s] = undefined; } for (let s = n + 1; s <= l.n; s++) { l.off[s] = state.year; l.was[s] = l.up[s]; l.up[s] = undefined; } /* (was: some of it may not have been finished) */ l.n = n; l.at = state.year; return l;
  }
  const level = (c) => levelOf(c).n;
  const stage = Homes.stage, burnt = (c, i) => (stage(c, i) & 15) !== Homes.WHOLE; // is it anything but a whole house?
  const shown = (c, i) => stage(c, i) > 0; // does this part of the plan stand yet?
  // Is this spot (art pixels) covered by a street or a building of the plan? (trees and animals keep off)
  function taken(p, x, y) { const gx = ((x - p.ox) / Q) | 0, gy = ((y - p.oy) / Q) | 0; if (x < p.ox || y < p.oy || gx >= p.gw || gy >= p.gh) return 0; const v = p.occ[gy * p.gw + gx]; return v === BLOCK ? 0 : v; }

  const tall2 = (city) => (city.footprint ? Homes.sizeOf(city) : city.size), floors = (city, it, n = tall2(city)) => Math.max(1, Math.min(3, 1 + (n > 9 && it.dist < 4.6 ? 1 : 0) + (n > 34 && it.dist < 2.8 && it.r[2] > 0.45 ? 1 : 0) - (it.dist > 2.2 && it.r[3] < 0.4 ? 1 : 0)));
  const NOBODY = { col: 0x9a9080 }; // (a place that belongs to nobody any more flies a faded flag)
  // Draw one item in the stage of its life it is in (homes.js; 1 = whole)
  function drawItem(p, it, city, nat, st = 1) {
    const f = frame(it.x, it.y, it.a), e = p.e, s = st & 15, g = st >> 7, burnt = s === Homes.BURNT; if (!s) return;
    if (it.t === 'house' && s !== Homes.BARE && s !== Homes.SPARS) it = Homes.look(it, (st >> 4) & 7);
    if ((it.t === 'house' || it.t === 'lm') && s > 1) { // (S: the building itself, so that what is left of it, or begun of it, has its shape)
      const big = it.t === 'lm', w = big ? it.w * 0.9 : it.w, d = big ? it.d * 0.9 : it.d, h = big ? Math.min(20, it.h * 0.6) : 9, sd = big ? it.k * 7 + it.w : it.sd, base = big ? e.stoneC : wallColour(it, e), fl = big ? 1 : floors(city, it), kind = Homes.country(it.x, it.y, e.name);
      const S = { f, w, d, big, h: big ? MODELS[it.kind][3] : fl * 8 + 6, kind: it.kind, make: makeOf(it, e), draw: big ? () => MODELS[it.kind][4](f, e, nat || NOBODY) : () => house(f, it, e, fl) };
      if (burnt) { Homes.ruin(f, w, d, sd, base, S, kind); return; }
      if (s === Homes.BARE || s === Homes.SPARS) { Homes[s === Homes.BARE ? 'bare' : 'spars'](f, w, d, h, sd, (st >> 4) & 7, g, base, kind, S); return; }
      if (s === Homes.POLES) { drawItem(p, it, city, nat, g ? Homes.WORN | (g - 1) << 7 : 1); Homes.poles(f, w, d, big ? h : 8, sd, g, kind); return; }
      if (s === Homes.WORN || s === Homes.SCAFFOLD) { drawItem(p, it, city, nat, 1); if (s === Homes.WORN) { if (!Homes.taken(f, it.w, it.d, it.h + 20, sd, s, g, base, kind, S)) Homes.age(f, it.w, it.d, it.h + 20, sd, g); } else Homes.scaffold(f, w, d, big ? h : 8, g); return; }
      if ((s === Homes.FALLEN || s === Homes.HEAP || s === Homes.WEEDS) && Homes.taken(f, w, d, h, sd, s, g, base, kind, S)) return;
      if (s === Homes.WEEDS) Homes.weeds(f, w, d, sd, 0.7, g, S); else if (s === Homes.SITE) Homes.site(f, w, d, sd, g, S); else if (s === Homes.FRAME) Homes.beams(f, w, d, sd, g, base, S); else (s === Homes.FALLEN ? Homes.fallen : s === Homes.HEAP ? Homes.heap : Homes.torn)(f, w, d, sd, base, g, S, s === Homes.DOWN ? kind : false); if (s === Homes.FALLEN || (s === Homes.HEAP && g < 2)) Relics.lay(S, f, w, d, sd, kind); return;
    }
    if (s === Homes.SITE) { if (it.t === 'plot') Homes.patch(f, it, g); else youngProp(p, it, g, f); return; }
    if (it.t === 'plot' && s > 2) { if (!Homes.garden(f, it, g, Homes.country(it.x, it.y, e.name))) Homes.weeds(f, it.w, it.d, it.sd, 0.8 + g * 0.3, g); return; }
    if (it.t === 'house') {
      house(f, it, e, floors(city, it));
    } else if (it.t === 'lm') MODELS[it.kind][4](f, e, nat || NOBODY);
    else if (it.t === 'plot') {
      const v = it.v, g = [0x6d4f30, 0x6d4f30, 0x7aa850, 0x5f4429, 0x8a7a50][v];
      box(f, -it.w / 2, -it.d / 2, it.w / 2, it.d / 2, 0, 0.3, null, (u, w) => (v === 2 ? (h2(u | 0, w | 0, it.sd) < 0.12 ? [0xe06a6a, 0xf0d060, 0xffffff, 0xb070c0][(u + w * 3) & 3] : g) : (w | 0) % 3 === 0 ? (h2(u | 0, w | 0, it.sd) < 0.65 ? [0x5f9a3e, 0x86b04a, 0, 0x4f8a4a, 0xc0a040][v] : g) : g));
      for (let x = -it.w / 2; x <= it.w / 2; x += 3) { line(pt(f, x, it.d / 2, 0), pt(f, x, it.d / 2, 2.4), 0x9a7a50); line(pt(f, x, -it.d / 2, 0), pt(f, x, -it.d / 2, 2.4), 0x9a7a50); }
    } else {
      const v = it.v, x = it.x, y = it.y;
      if (burnt) { dot(x, y, 1, 0x2a221c, 2); return; }
      if (v < 0.55) Flora.put(yardTree(e, it), it.sd, x, y);
      else if (v < 0.65) for (let q = 0; q < 3; q++) box(f, -4, -1 + q * 0.4, 4, 1 + q * 0.4, q * 1.4, q * 1.4 + 1.3, MAT.stripes(0x8a5f36, 0xb98a55, 1), 0x9b7040); // fire wood
      else if (v < 0.75) crates(f, -3, -2, 3, it.sd);
      else if (v < 0.83) { line([x - 5, y, 0], [x - 5, y, 7], 0x6b4b2c); line([x + 5, y, 0], [x + 5, y, 7], 0x6b4b2c); line([x - 5, y, 7], [x + 5, y, 7], 0xe0d8c8); [0xf4f0e8, 0xc05a50, 0x5a80b0].forEach((cl, q) => box(frame(x - 3 + q * 3, y), -1, 0, 1, 0.2, 3.6, 7, cl, cl)); }
      else if (v < 0.9) drum(f, 0, 0, 3, 2, 8, 0, 4, MAT.roof('thatch', 0xd6b65c), 0xe0c46c);
      else { drum(f, 0, 0, 1.4, 1.4, 7, 0, 3, 0x8a5a30, 0x4a86a8); }
    }
  }
  const yardTree = (e, it) => (it.v >= 0.4 && it.v < 0.48 ? 'bush' : it.v >= 0.48 && e.name === 'desert' ? 'cactus' : e.trees[(h2(it.sd, 41) * e.trees.length) | 0]);
  function youngProp(p, it, g, f) { // what stands in the yards comes piece by piece: a tree is planted and grows, wood and sheaves pile up, the posts stand before the line
    const v = it.v, x = it.x, y = it.y, e = p.e; if (v < 0.55) { const k = yardTree(e, it); Flora.put(k === 'bush' ? (g < 2 ? 'fern' : 'bush') : k.replace(/[0-5]$/, '') + Math.min(3, g), it.sd, x, y); }
    else if (v < 0.65) for (let q = 0; q < 1 + (g > 1); q++) box(f, -4, -1 + q * 0.4, g < 1 ? 0 : 4, 1 + q * 0.4, q * 1.4, q * 1.4 + 1.3, MAT.stripes(0x8a5f36, 0xb98a55, 1), 0x9b7040);
    else if (v < 0.75) box(f, -2, -2, 1, 1, 0, 1 + g * 0.7, MAT.stripes(0x9b7443, 0x805c33), 0xb98f58);
    else if (v < 0.83) { line([x - 5, y, 0], [x - 5, y, 7], 0x6b4b2c); if (g > 0) line([x + 5, y, 0], [x + 5, y, 7], 0x6b4b2c); if (g > 2) line([x - 5, y, 7], [x + 5, y, 7], 0xe0d8c8); }
    else if (v < 0.9) drum(f, 0, 0, 1.5 + g * 0.4, 1.5 + g * 0.4, 8, 0, 1 + g * 0.8, MAT.roof('thatch', 0xd6b65c), 0xe0c46c); else drum(f, 0, 0, 1.4, 1.4, 7, 0, 0.8 + g * 0.6, 0x8a5a30, 0x3d2b1c);
  }
  // Farmland: fields on the open land around the villages, and a belt of them round every town.
  // Tile -> { ind (what is grown), seed, wet, city, m, q }. m = [year, what, how far gone then] as for the houses (realm.js: HOME_UP cleared for
  // the plough, HOME_LEFT given up; missing: always been there), q = how much of the tile is field now, 0-16. Fields stay where they are: a
  // new look at the land (`layFarms`) only clears new ones when many are missing and gives up the farthest when there are far too many.
  const FIELD = { Grain: 2.6, Cattle: 1.8, Spice: 1.7 }, CROPS = { rice: 'Rice', grain: 'Corn', orchard: 'Orchard', cattle: 'Cattle', spice: 'Spice', wool: 'Sheep', horse: 'Horse', wine: 'Vine', tea: 'Tea', silk: 'Mulberry', olive: 'Olive' };
  let farmYear = -1, farmAt = 0, farmState = null, farms = null, farmAge = 0, agedAt = 0, agedYear = -1; const farmSeeds = new WeakMap(); // (what is built meanwhile is kept clear by Farm itself)
  function farmland() {
    if (farms && farmState === state) { ageFarms(); if (state.year >= farmYear && state.year - farmYear < 12 || performance.now() - farmAt < 15000 / Math.max(1, speed / 2)) return farms; /* (by years, not by the clock on the wall: at 8x half a century went by in 15 s) */ later('farms', layFarms); return farms; }
    farms = null; for (const run = layFarms(); !run.next().done;); return farms;
  }
  // (a field is cleared, ploughed and sown over FIELD_YEARS, slower than a house is built: one shall see the people at work)
  const FIELD_YEARS = 260, fieldWear = (m, year) => (m[1] === HOME_UP ? Math.max(0, m[2] - Math.max(0, year - m[0]) / FIELD_YEARS) : homeWear(m, year)), START = 0.9;
  const farmWear = (f, x, y) => Math.round(fieldWear(f.m, Homes.when(x, y)) * 32) / 32; // in steps, so that all pictures agree
  const givenUp = (f, year, since = year) => ({ q0: f.q, half: f.m && f.q < 15 ? f.q : undefined /* given up half made: bare soil, no corn */, m: [since, HOME_LEFT, f.m ? fieldWear(f.m, since) : 0, 0] });
  function ageFarms() { // how far the fields that come and go have got
    if (agedYear === state.year || performance.now() - agedAt < 900) return; agedYear = state.year; agedAt = performance.now(); const N = world.size; let some = false;
    // The fields of a place that was given up lie idle from that very year. They once waited for the next look at the land (`layFarms`, half a minute later: up to 80 years at 8x) and stood there in full corn beside the ruins
    for (const f of farms.values()) { const g = (f.city.village || f.city).gone; if (g !== undefined && !(f.m && f.m[1] === HOME_LEFT)) { Object.assign(f, givenUp(f, state.year, g)); some = true; } }
    for (const [i, f] of farms) if (f.m) { const w = farmWear(f, i % N, (i / N) | 0), q = Math.round(f.m[1] === HOME_LEFT ? clamp((f.q0 ?? 16) / 16 - (w - f.m[2]) / 0.2) * 16 : clamp(1 - (w - 0.04) / (START - 0.04)) * 16); /* (weeds take a field within a few generations; the wood needs far longer) */ if (w !== f.w) { f.w = w; f.q = q; some = true; } if (f.m[1] === HOME_UP && w <= 0) f.m = null; } if (some) farmAge++;
  }
  function* layFarms() {
    const st = state, N = world.size, out = new Map(), built = builtTiles(), old = farmState === state && farms, bySeed = new Map(), year = state.year;
    if (old) for (const [i, f] of old) { let l = bySeed.get(f.seed); if (!l) bySeed.set(f.seed, l = []); l.push([i, f]); }
    const sound = (i) => world.tiles[(i / N) | 0][i % N] === T.PLAIN && !built.has(i), leave = (i, f) => { if (f.m && f.m[1] === HOME_LEFT) { if (homeWear(f.m, year) < 1) out.set(i, f); } else out.set(i, Object.assign({}, f, givenUp(f, year))); };
    let nr = 0; for (const c of towns().slice().sort((a, b) => !!b.village - !!a.village)) { // the villages first: the land is theirs
      if ((++nr & 7) === 0) { yield; if (st !== state) return; } const o = state.owner[c.y * N + c.x], v = c.village; if (o < 0 || (v && !CROPS[v.kind])) continue;
      let seed = farmSeeds.get(c); if (seed === undefined) farmSeeds.set(c, seed = (c.x * 977 + c.y * 31) | 0); // (a town whose middle moves keeps its fields)
      const had = bySeed.get(seed) || [], live = had.filter(([i, f]) => sound(i) && !(f.m && f.m[1] === HOME_LEFT)), first = live.length ? live[0][1] : null; bySeed.delete(seed);
      const ind = first ? first.ind : v ? CROPS[v.kind] : c.industry, wet = first ? first.wet : ind === 'Rice' || c.industry === 'Grain' || (!v && riverNear(world, c.x, c.y, 6) > 0), young = old || (v ? v.born : c.born) > year - 20;
      const max = v ? Math.round(VILLAGE_TRADES[v.kind].land * (0.45 + 0.55 * Math.min(1, v.pop / 250))) : Math.round(c.size * (FIELD[c.industry] || 0.8)) + 3;
      for (const [i, f] of had) if (sound(i) && f.m && f.m[1] === HOME_LEFT) leave(i, f);
      if (live.length > max * 1.25) { const far = ([i]) => Math.hypot(i % N - c.x, ((i / N) | 0) - c.y); live.sort((a, b) => far(a) - far(b)); for (const [i, f] of live.splice(max)) leave(i, f); }
      for (const [i, f] of live) { f.city = c; out.set(i, f); } if (live.length > max * 0.85) continue;
      let left = max - live.length, turn = 0; /* one field after the other, the nearest first */ const seen = new Set(), qu = []; for (let k = 0; k < c.size; k++) { seen.add(c.footprint[k]); qu.push(c.footprint[k]); }
      for (let q = 0; q < qu.length && left > 0; q++) {
        const x = qu[q] % N, y = (qu[q] / N) | 0;
        for (const [dx, dy] of DIRS) {
          const X = x + dx, Y = y + dy, j = Y * N + X; if (X < 0 || Y < 0 || X >= N || Y >= N || seen.has(j)) continue; seen.add(j); const was = out.get(j) || (old && old.get(j));
          if (was && was.seed === seed && out.has(j) && !(was.m && was.m[1] === HOME_LEFT)) { qu.push(j); continue; }
          if (world.tiles[Y][X] !== T.PLAIN || state.owner[j] !== o || built.has(j) || (was && was.seed !== seed)) { if (state.roadTiles.has(j)) qu.push(j); continue; }
          if (world.river[j]) { if (state.roadTiles.has(j)) qu.push(j); continue; } /* nobody tills beyond a river without a bridge */ qu.push(j); if (left-- <= 0) continue;
          out.set(j, { ind, seed, wet, city: c, q: 16, m: was ? [year, HOME_UP, 0.04 + (START - 0.04) * (1 - was.q / 16), 0] : young ? [year + Math.min(800, turn++ * 14), HOME_UP, 1, 0] : null });
        }
      }
    }
    yield; { // scraps of one to three tiles far from the houses are given up: no way leads there
      const seen = new Set(), own = (i, f) => { const g = out.get(i); return g && g.seed === f.seed && !(g.m && g.m[1] === HOME_LEFT); }; for (const [s, f] of [...out]) {
        if (seen.has(s) || (f.m && f.m[1] === HOME_LEFT)) continue; const q = [s]; seen.add(s); for (let k = 0; k < q.length; k++) for (const d of [1, -1, N, -N, N + 1, N - 1, 1 - N, -1 - N]) if (!seen.has(q[k] + d) && own(q[k] + d, f)) { seen.add(q[k] + d); q.push(q[k] + d); }
        const c = f.city; if (q.length > 3 || c.footprint.slice(0, c.size).some(t => Math.max(Math.abs(t % N - s % N), Math.abs(((t / N) | 0) - ((s / N) | 0))) < 4)) continue; for (const i of q) { const g = out.get(i); if (g.m || old) leave(i, g); else out.delete(i); }
      }
    }
    for (const l of bySeed.values()) for (const [i, f] of l) if (sound(i) && !out.has(i)) leave(i, f); // nobody works them any more
    farms = out; farmYear = state.year; farmState = state; farmAt = performance.now(); agedYear = -1; agedAt = 0; ageFarms();
  }
  // What a street is made of: 0 trodden earth, 1 gravel, 2 rough cobbles, 3 dressed stone. Every town begins with earth; as it grows its streets get
  // better one after another, the oldest (k: how late a street was built, 0 = the square) in the middle first. Back lanes get gravel at the most
  // (a town that shrinks keeps its stones until they wear away: what counts is how far it once reached, as long as traces of it are left)
  const reach = new WeakMap();
  function grown(c) {
    const s = Homes.sizeOf(c), h = Homes.homesOf(c), o = reach.get(c); if (o && o.y === state.year && o.s === s && o.h === h) return o.n; /* (as the picture knows the town: by its present size the streets were of stone in one picture and still of earth in the other) */
    let n = s; if (h && h.size) for (let k = Math.min(c.footprint.length, 200) - 1; k >= n; k--) { const m = h.get(c.footprint[k]); if (m && m[1] === HOME_LEFT) { n = k + 1; break; } }
    reach.set(c, { y: state.year, s, h, n }); return n;
  }
  function grade(p, k = 0, main = true) { const n = grown(p.c); return !main ? (n >= 40 + k * 0.7 ? 1 : 0) : n >= 50 + k * 0.7 ? 3 : n >= 31 + k * 0.55 ? 2 : n >= 17 + k * 0.4 ? 1 : 0; }
  const between = (a, b, q) => [16, 8, 0].reduce((v, z) => v | Math.round(((a >> z) & 255) + (((b >> z) & 255) - ((a >> z) & 255)) * q) << z, 0);
  const surface = (p, g, main = true) => (g === 0 ? mul(p.dirt, main ? 1.04 : 1.06) : between(p.dirt, p.pave, g === 1 ? 0.4 : g === 2 ? 0.8 : 1));
  return { plantedAt, tall, get, old, newest, adopt, shownPlan, peek, need, grade, surface, towns, hamlet, corner, laneShown, laneSeen, drawItem, taken, farmland, get farmAge() { return farmAge; }, seedOf: (c) => farmSeeds.get(c), level, levelOf, levelNow, rising, shown, burnt, suburb, all, stage, MODELS, MAKES, STYLES, SHAPES };
})();
