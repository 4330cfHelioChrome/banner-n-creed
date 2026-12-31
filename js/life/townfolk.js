// ---------- TownFolk: the people of the towns and villages, their carts and the travellers on the roads (LOD 4-5, render-only) ----------
// Everybody has a home, a trade and errands: water from the well, the market, a day's work at the smithy, a service in the church, a chat on
// the way, the fields, a journey. They find their way through the streets that are there, go in and out at the doors, keep to the right and
// stop to talk. Carts come in by the country roads, unload where their goods are wanted and leave again. Nothing here touches `state`; the dice
// are its own (`dice`), so no outcome can depend on what is on the screen.
const TownFolk = (() => {
  const A = 64, { h2, mul, outline } = Pix3D, TAU = Math.PI * 2; // (A = TOWN_ART)
  let seed0 = 123456789; const dice = () => { seed0 = (Math.imul(seed0, 1664525) + 1013904223) | 0; return (seed0 >>> 8) / 16777216; }, pick = (l) => l[(dice() * l.length) | 0];
  // ---- pictures: figures seen from the front, the back and the side ----
  const CLOTH = [0x9a4a3a, 0x3f6a94, 0x6a8a4a, 0xb88a3a, 0x7a5a8a, 0x8a7a5a, 0x4a7a78, 0xb86a4a, 0x5a6478, 0xa89468, 0x7a3a4a, 0x4a5a3a], SKIN = [0xf0cfa4, 0xe2b98a, 0xc99668, 0x9a6a44], HAIR = [0x3a2618, 0x6b4424, 0xa87838, 0x20180f, 0xb0aaa0, 0x8a3a1c];
  const HATS = ['', '', 'straw', 'cap', 'kerchief', 'hood', '', 'felt'], pics = new Map(); let clock = 0;
  // look = a number; view: 0 side (looking right), 1 front, 2 back; step 0-3 walking, 4 standing, 5/6 working; carry: what is in the hands
  function figure(look, view, step, carry, sort) {
    const key = look + '|' + view + '|' + step + '|' + carry + '|' + sort; let p = pics.get(key); clock++; if (p) { p.t = clock; return p; }
    const w = 17, h = 18, X = 8, c = new Uint32Array(w * h), set = (x, y, v) => { if (x >= 0 && y >= 0 && x < w && y < h) c[y * w + x] = (0xff000000 | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0; }, rect = (x, y, a, b, v) => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) set(x + i, y + j, v); };
    const q = (k) => h2(look, k, 91), child = sort === 'child', woman = sort === 'woman' || (child && q(1) < 0.5), cl = sort === 'monk' ? 0x6a4e36 : sort === 'guard' ? 0x7a8088 : CLOTH[(q(2) * CLOTH.length) | 0], cl2 = woman ? CLOTH[(q(3) * CLOTH.length) | 0] : [0x5a4632, 0x4a4438, 0x6a5a44][(q(3) * 3) | 0], sk = SKIN[(q(4) ** 1.5 * 4) | 0], hr = HAIR[(q(5) * 6) | 0], hat = sort === 'monk' ? 'hood' : sort === 'guard' ? 'helm' : child ? '' : HATS[(q(6) * 8) | 0], old = q(7) < 0.12 && !child;
    const foot = 15, top = foot - (child ? 6 : 8), bob = step === 1 || step === 3 ? -1 : 0, y = top + (child ? 0 : 0), walk = step < 4, dark = mul(cl, 0.76), apron = woman && q(8) < 0.5 ? 0xe8e0cc : 0;
    // legs or skirt
    const ly = foot - 1; if (woman) { rect(X - 1, ly - 1, 3, 1, cl2); rect(X - 2, ly, 5, 1, mul(cl2, 0.85)); if (apron && view === 1) rect(X, ly - 1, 1, 2, apron); if (walk && (step & 1)) set(X + (step === 1 ? -1 : 1), foot, 0x3a2a1c); else { set(X - 1, foot, 0x3a2a1c); set(X + 1, foot, 0x3a2a1c); } }
    else if (sort === 'monk') { rect(X - 1, ly - 1, 3, 2, dark); rect(X - 1, ly, 3, 1, dark); set(X - 1, foot, 0x2a2018); set(X + 1, foot, 0x2a2018); }
    else if (view === 0) { const s = [1, 0, 1, 0][step] ?? 0; if (step > 3) { rect(X - 1, ly - 1, 1, 2, cl2); rect(X, ly - 1, 1, 2, mul(cl2, 0.8)); set(X - 1, foot, 0x2a2018); set(X, foot, 0x2a2018); } else if (s) { set(X - 1, ly, cl2); set(X + 1, ly, mul(cl2, 0.8)); rect(X - 1, ly - 1, 3, 1, cl2); set(X - 2 + (step === 0 ? 0 : 1), foot, 0x2a2018); set(X + 1 + (step === 0 ? 0 : 1), foot, 0x2a2018); } else { rect(X, ly - 1, 1, 2, cl2); set(X - 1, ly - 1, mul(cl2, 0.8)); set(X, foot, 0x2a2018); if (step === 1) set(X - 1, ly, mul(cl2, 0.8)); } }
    else { rect(X - 1, ly - 1, 1, 2, cl2); rect(X + 1, ly - 1, 1, 2, cl2); set(X, ly - 1, cl2); if (step === 1) set(X - 1, foot, 0x2a2018); else if (step === 3) set(X + 1, foot, 0x2a2018); else { set(X - 1, foot, 0x2a2018); set(X + 1, foot, 0x2a2018); } }
    // body and arms
    const by = y + 3 + (child ? 0 : 0), bh = Math.max(1, ly - 1 - by); rect(X - 1, by, 3, bh, cl); if (view === 0) rect(X - 1, by, 1, bh, dark); if (apron && view === 1) set(X, by + bh - 1, apron); if (sort === 'monk') rect(X - 1, by + 1, 3, 1, 0xd8c8a0); if (sort === 'guard') { rect(X - 1, by + 1, 3, 1, 0xa03a34); }
    const arm = (x, d) => { set(x, by, dark); set(x, by + 1, dark); set(x + d, by + 2 - (child ? 1 : 0), sk); };
    if (step === 5) { set(X + 2, by, dark); set(X + 3, by - 1, sk); for (let k = 0; k < 4; k++) set(X + 3 + (k >> 1), by - 2 - k, 0x8a6236); rect(X + 4, by - 6, 2, 1, 0xa8b0b8); set(X - 2, by, dark); } else if (step === 6) { set(X + 2, by + 1, dark); set(X + 3, by + 2, sk); for (let k = 0; k < 4; k++) set(X + 3 + k, by + 2 + (k >> 1), 0x8a6236); rect(X + 7, by + 3, 1, 2, 0xa8b0b8); set(X - 2, by + 1, dark); }
    else if (carry === 'sack' || carry === 'jar') { set(X + (view === 0 ? 1 : 2), by, sk); set(X + (view === 0 ? 1 : 2), by - 1, sk); if (view) arm(X - 2, 0); }
    else if (view === 0) { const s = walk ? [1, 0, -1, 0][step] : 0; set(X, by + 1, dark); set(X + s, by + 2, sk); } else { const s = walk ? [0, 1, 0, -1][step] : 0; set(X - 2, by, dark); set(X + 2, by, dark); set(X - 2, by + 1, s > 0 ? sk : dark); set(X + 2, by + 1, s < 0 ? sk : dark); if (s <= 0) set(X - 2, by + 2, sk); if (s >= 0) set(X + 2, by + 2, sk); }
    // head
    const hy = y + (walk && !woman ? 0 : 0); rect(X - 1, hy + 1, 3, 2, view === 2 ? hr : sk); rect(X - 1, hy, 3, 1, hr); if (view === 0) { set(X - 1, hy + 1, hr); if (woman) set(X - 1, hy + 2, hr); } else if (view === 1) { if (woman) { set(X - 1, hy + 1, hr); set(X + 1, hy + 1, hr); } else if (old || q(9) < 0.3) set(X, hy + 2, hr); } else { rect(X - 1, hy + 2, 3, 1, woman ? hr : sk); }
    if (hat === 'straw') { rect(X - 2, hy, 5, 1, 0xd8b860); rect(X - 1, hy - 1, 3, 1, 0xe8cc7a); } else if (hat === 'cap') { rect(X - 1, hy, 3, 1, mul(cl2, 1.1)); if (view === 0) set(X + 2, hy, mul(cl2, 0.9)); } else if (hat === 'felt') { rect(X - 2, hy, 5, 1, 0x5a4230); rect(X - 1, hy - 1, 3, 1, 0x6e5238); } else if (hat === 'kerchief') { rect(X - 1, hy, 3, 1, 0xe8dcc8); if (view !== 1) rect(X - 1, hy + 1, view === 2 ? 3 : 1, 1, 0xd8ccb4); } else if (hat === 'hood') { rect(X - 1, hy, 3, 1, dark); set(X - 1, hy + 1, dark); if (view !== 0) set(X + 1, hy + 1, dark); if (view === 2) rect(X - 1, hy + 1, 3, 2, dark); } else if (hat === 'helm') { rect(X - 1, hy - 1, 3, 2, 0xb8c2ca); rect(X - 2, hy, 5, 1, 0x98a2aa); }
    // what is carried
    if (carry === 'sack') { rect(X - 3, hy, 3, 3, 0xcdb98a); set(X - 3, hy, 0xb09c6c); set(X - 1, hy + 2, 0xb09c6c); } else if (carry === 'jar') { rect(X - 1, hy - 3, 3, 3, 0xb0683c); set(X, hy - 4, 0xc88450); } else if (carry === 'basket') { rect(X + 2, by + 2, 3, 2, 0x9b7443); rect(X + 2, by + 1, 3, 1, pick2(look, [0xc8503a, 0x7aa83e, 0xe8c25a, 0xf0ece0])); } else if (carry === 'pails') { rect(X - 5, by - 1, 11, 1, 0x7a5a38); for (const s of [-5, 5]) { set(X + s, by, 0xb8a888); rect(X + s - (s > 0 ? 1 : 0), by + 1, 2, 2, 0x8a6a45); set(X + s, by + 1, 0x7fb4d8); } } else if (carry === 'wood') { rect(X - 4, hy, 2, 5, 0x7a5636); rect(X - 3, hy - 1, 2, 5, 0x9a7048); } else if (carry === 'hoe') { for (let k = 0; k < 8; k++) set(X + 2 - (k >> 1), by + 1 - k, 0x8a6236); rect(X - 3, by - 7, 3, 1, 0xa8b0b8); } else if (carry === 'spear') { rect(X + 3, hy - 4, 1, 12, 0x7a5a38); set(X + 3, hy - 5, 0xdfe5ea); set(X + 3, hy - 4, 0xb8c0c8); } else if (carry === 'staff') { rect(X + 3, hy + 1, 1, 7, 0x7a5a38); } else if (carry === 'pack') { rect(X - 3, by - 1, 2, 4, 0x8a5a38); set(X - 3, by - 1, 0xc8a468); if (view === 2) rect(X - 1, by, 3, 3, 0x8a5a38); } else if (carry === 'bread') { rect(X + 2, by + 1, 3, 1, 0xd8a050); rect(X + 2, by, 2, 1, 0xe8b868); } else if (carry === 'child') { rect(X + 2, by - 1, 2, 1, HAIR[look % 3]); rect(X + 2, by, 2, 1, sk); rect(X + 2, by + 1, 2, 1, 0xe8dcc8); }
    if (bob && !child && view !== 0) { /* the head keeps still: at this size a bob is only a flicker */ }
    outline(w, h, c, new Float32Array(w * h)); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(c.buffer), w, h), 0, 0); Heal.pixels(cv, c);
    p = { cv, px: c, w, h, ax: X, ay: foot, t: clock }; pics.set(key, p); if (pics.size > 3000) { const l = [...pics].sort((a, b) => a[1].t - b[1].t); for (let k = 0; k < 1000; k++) pics.delete(l[k][0]); } return p;
  }
  const laid = new Map(); // somebody who lies on the ground
  function lying(look, sort) { const key = look + sort; let p = laid.get(key); if (p) return p; const f = figure(look, 0, 4, '', sort), cv = document.createElement('canvas'); cv.width = f.h; cv.height = f.w; const g = cv.getContext('2d'); g.translate(f.h, 0); g.rotate(Math.PI / 2); g.drawImage(f.cv, 0, 0); const px = new Uint32Array(f.w * f.h); for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) px[x * f.h + f.h - 1 - y] = f.px[y * f.w + x]; Heal.pixels(cv, px); p = { cv, px, w: f.h, h: f.w, ax: 8, ay: 11, t: 0 }; if (laid.size > 400) laid.clear(); laid.set(key, p); return p; }
  // ---- war comes to a town or village: who is out runs home, some leave with what they can carry, some are killed ----
  function alarm(T, c, siege, now, tools) {
    if (now > (T.watch || 0)) {
      T.watch = now + 400; const o = state.owner[c.y * world.size + c.x], R = c.village ? 3.2 : Math.sqrt(c.size / Math.PI) + 2.6; T.foes = [];
      for (const k of state.corps) if (!k.dead && k.nation !== o && state.wars.has(pairKey(k.nation, o))) { const x = k.vx ?? k.x, y = k.vy ?? k.y; if (Math.hypot(x - c.x - 0.5, y - c.y - 0.5) < R) T.foes.push([x, y]); }
      const hurt = c.village ? c.village.burnt ?? -1 : c.ruins ? c.ruins.size : 0; if (T.hurt !== undefined && hurt > T.hurt) T.sack = now; T.hurt = hurt; if (T.foes.length || now - (T.sack ?? -1e9) < 14000) { if (now > (T.till || 0)) { T.alarm = now; if (!siege) flight(c, T, now, tools); } T.till = now + 5000; }
    }
    return now < (T.till || 0);
  }
  // Refugees go to the nearest place that is safe, town or village alike, along the roads and tracks that are there (across country when none leads anywhere), and round every house on the way.
  const flights = []; // on the country roads: { cv: places a quarter of a tile apart, n: length in tiles, t0, many, id, fixed, off }
  const STEP = 0.25, evenly = (L) => { const out = [L[0]]; let left = STEP; for (let i = 1; i < L.length; i++) { const [ax, ay] = L[i - 1], dx = L[i][0] - ax, dy = L[i][1] - ay, l = Math.hypot(dx, dy); let u = left; for (; u <= l; u += STEP) out.push([ax + dx / l * u, ay + dy / l * u]); left = u - l; } if (out.length < 2) out.push(L[L.length - 1]); return out; };
  function refuge(c, T) { // the way to the nearest other town or village: { L: places, to } or null
    const N = world.size, own = state.owner[c.y * N + c.x], place = new Map(), tilesOf = (q) => (q.village ? q.village.ground.slice(0, Math.max(1, c.village === q.village ? 99 : q.size)) : q.footprint.slice(0, Math.max(1, q.size)));
    for (const q of TownPlan.towns()) { if (q === c) continue; const o = state.owner[q.y * N + q.x]; if (o < 0 || (o !== own && state.wars.has(pairKey(o, own))) || (q.village ? q.village.ruin > 0.3 : castleBesieged(state, q)) || state.corps.some(k => !k.dead && k.nation !== o && state.wars.has(pairKey(k.nation, o)) && Math.hypot(k.x - q.x, k.y - q.y) < 4)) continue; for (const t of tilesOf(q)) place.set(t, q); }
    const at = new Map(); for (const r of roadLines()) { if (r.old) continue; for (let k = 0; k < r.path.length; k++) if (roadPass(r, k)) { let l = at.get(r.path[k]); if (!l) at.set(r.path[k], l = []); l.push(r, k); } }
    const dist = new Map(), from = new Map(), todo = []; let far = 0; const reach = (t, d, f) => { if (d >= (dist.get(t) ?? 1e9)) return; dist.set(t, d); from.set(t, f); const b = Math.floor(d * 2); (todo[b] ||= []).push(t); far = Math.max(far, b); }; // (a shelf for every half tile of way)
    for (const t of new Set(tilesOf(c).concat(c.y * N + c.x))) if (at.has(t)) reach(t, Math.hypot(t % N - c.x, ((t / N) | 0) - c.y), null);
    for (let b = 0; b <= far && b < 400; b++) for (let q = 0; todo[b] && q < todo[b].length; q++) {
      const t = todo[b][q], d = dist.get(t); if (Math.floor(d * 2) !== b) continue;
      if (place.has(t)) { const L = []; let k = t, last = null; for (const seen = new Set(); k !== undefined && !seen.has(k);) { seen.add(k); const f = from.get(k), cv = f ? routeCurve(f.r) : last; if (f) { L.push(cv[f.k]); last = routeCurve(f.r)[f.p]; k = f.t; } else { if (last) L.push(last); break; } } return { L: L.length ? L.reverse() : [[t % N + 0.5, ((t / N) | 0) + 0.5]], to: place.get(t) }; }
      const l = at.get(t); for (let i = 0; i < l.length; i += 2) for (const s of [1, -1]) { const r = l[i], k = l[i + 1] + s, j = r.path[k]; if (j === undefined || !at.has(j)) continue; const x = j % N + 0.5, y = ((j / N) | 0) + 0.5; reach(j, d + Math.hypot(j % N - t % N, ((j / N) | 0) - ((t / N) | 0)) + (T.foes.some(f => Math.hypot(f[0] - x, f[1] - y) < 1.6) ? 14 : 0), { t, r, k, p: k - s }); } // (rather not through the enemy)
    }
    return crossCountry(c, T.foes, place, new Set(tilesOf(c).concat(c.y * N + c.x)));
  }
  // No road leads to a safe place: they go across country, along whatever road there is on the way. Never through water, over a river without a bridge or through a wall.
  // Where nobody can be reached at all (an islet, a river all round) they flee as far from the enemy as they can. Only a picture: no road or track comes of it
  const HARD = { [T.FOREST]: 1.7, [T.DESERT]: 1.3, [T.MOUNTAIN]: 4, [T.SNOW]: 1.6 };
  function crossCountry(c, foes, place, starts) {
    const N = world.size, w = world.tiles, wall = (t) => !!((state.wallBlock && state.wallBlock.has(t)) || (state.wallSite && state.wallSite.has(t))), roads = state.roadTiles || new Map(), dist = new Map(), from = new Map(), todo = [], done = []; let far = 0, goal = -1;
    const reach = (t, d, f) => { if (d >= (dist.get(t) ?? 1e9)) return; dist.set(t, d); from.set(t, f); const b = Math.floor(d * 2); (todo[b] ||= []).push(t); far = Math.max(far, b); }, bare = (x, y) => x >= 0 && y >= 0 && x < N && y < N && !isWater(world, x, y) && !world.river[y * N + x];
    for (const t of starts) if (bare(t % N, (t / N) | 0) && !wall(t)) reach(t, Math.hypot(t % N - c.x, ((t / N) | 0) - c.y), -1);
    for (let b = 0; b <= far && b < 240 && goal < 0; b++) for (let q = 0; todo[b] && q < todo[b].length; q++) {
      const t = todo[b][q], d = dist.get(t), x = t % N, y = (t / N) | 0; if (Math.floor(d * 2) !== b) continue; if (place.has(t)) { goal = t; break; } done.push(t);
      for (const [dx, dy] of DIRS8) {
        const X = x + dx, Y = y + dy, j = Y * N + X; if (X < 0 || Y < 0 || X >= N || Y >= N || isWater(world, X, Y) || wall(j) || !crossOk(world, state, t, j) || deckShut().has(j) || (dx && dy && !(bare(X, y) && bare(x, Y)))) continue;
        reach(j, d + Math.hypot(dx, dy) * (roads.has(j) ? 0.7 : HARD[w[Y][X]] || 1.1) + (foes.some(f => Math.hypot(f[0] - X - 0.5, f[1] - Y - 0.5) < 1.6) ? 14 : 0), t);
      }
    }
    if (goal < 0) { let best = 0; for (const t of done) { const x = t % N + 0.5, y = ((t / N) | 0) + 0.5, d = Math.hypot(x - c.x - 0.5, y - c.y - 0.5); if (d < 2.5 || d > 14 || world.river[t]) continue; const v = d + 0.5 * Math.min(10, ...foes.map(f => Math.hypot(f[0] - x, f[1] - y))) + (w[(t / N) | 0][t % N] === T.FOREST ? 3 : 0); if (v > best) { best = v; goal = t; } } if (goal < 0) return null; }
    const raw = []; for (let t = goal; t >= 0; t = from.get(t)) raw.push([t % N + 0.5, ((t / N) | 0) + 0.5]); raw.reverse();
    // pulled straight where the ground is open, then the corners are rounded
    const dry = (x, y) => { const X = Math.floor(x), Y = Math.floor(y); return X >= 0 && Y >= 0 && X < N && Y < N && !isWater(world, X, Y) && !wall(Y * N + X) && TownGround.wetness(x * A, y * A) < 0.4 && !TownGround.river(x * A, y * A, 6); };
    const clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.15), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ox = -(b[1] - a[1]) / l * 0.25, oy = (b[0] - a[0]) / l * 0.25; for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; if (!dry(x, y) || !dry(x + ox, y + oy) || !dry(x - ox, y - oy)) return false; } return true; };
    const L = [raw[0]]; for (let i = 0; i < raw.length - 1;) { let j = i + 1; for (let k = Math.min(raw.length - 1, i + 7); k > i + 1; k--) if (clear(raw[i], raw[k])) { j = k; break; } L.push(raw[j]); i = j; }
    let P = evenly(L); for (let n = 0; n < 4; n++) P = P.map((q, k) => { if (!k || k === P.length - 1) return q; const m = [(P[k - 1][0] + q[0] * 2 + P[k + 1][0]) / 4, (P[k - 1][1] + q[1] * 2 + P[k + 1][1]) / 4]; return dry(m[0], m[1]) ? m : q; });
    return { L: P, to: place.get(goal) || null };
  }
  // Leads a way (places in tiles) round houses, gardens and walls: every stretch that crosses one is searched anew on a net of 5 art pixels
  function roundHouses(L, { around, open }, from = 0) {
    const free = (x, y) => open(x, y) && open(x + 0.04, y) && open(x - 0.04, y); let out = L.slice(0, from); const G = 5 / A; let near = null;
    const look = (q) => { if (!near || Math.hypot(q[0] - near[0], q[1] - near[1]) > 5) around(...(near = q), 16); };
    for (let i = from; i < L.length; i++) {
      look(L[i]); if (free(L[i][0], L[i][1])) { out.push(L[i]); continue; }
      let j = i; while (j < L.length && (look(L[j]), !free(L[j][0], L[j][1]))) j++; if (j >= L.length) break; // (it ends in a house: they are there)
      if (!out.length) { i = j - 1; continue; } const a = out[out.length - 1], b = L[j], X0 = Math.min(a[0], b[0]) - 2.2, Y0 = Math.min(a[1], b[1]) - 2.2, w = Math.ceil((Math.abs(a[0] - b[0]) + 4.4) / G), h = Math.ceil((Math.abs(a[1] - b[1]) + 4.4) / G); if (w * h > 60000) { i = j - 1; continue; }
      around((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 16); near = null; const S = Math.round((a[1] - Y0) / G) * w + Math.round((a[0] - X0) / G), E = Math.round((b[1] - Y0) / G) * w + Math.round((b[0] - X0) / G), prev = new Int32Array(w * h).fill(-1), list = [S]; prev[S] = S;
      for (let q = 0; q < list.length && prev[E] < 0; q++) { const t = list[q], x = t % w, y = (t / w) | 0; for (const [dx, dy] of DIRS8) { const X = x + dx, Y = y + dy, n = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || prev[n] >= 0) continue; const wx = X0 + X * G, wy = Y0 + Y * G; if (n !== E && (!free(wx, wy) || TownGround.wetness(wx * A, wy * A) > 0.4 || (inStream(wx, wy) && !onBridge(wx, wy, 0.15)))) { prev[n] = 1e9; continue; } prev[n] = t; list.push(n); } }
      if (prev[E] < 0 || prev[E] === 1e9) { i = j - 1; continue; } const way = []; for (let t = E; t !== S; t = prev[t]) way.push([X0 + (t % w) * G, Y0 + ((t / w) | 0) * G]); way.reverse();
      const line = (p, q) => { const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.04); for (let k = 1; k < n; k++) if (!free(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n)) return false; return true; }; let p = a; for (let k = 0; k < way.length;) { let e = k; for (let f = Math.min(way.length - 1, k + 40); f > k; f--) if (line(p, way[f])) { e = f; break; } out.push(p = way[e]); k = e + 1; }
      i = j;
    }
    return out;
  }
  function flight(c, T, now, tools) {
    if (now < (T.fled || 0) || flights.length > 11) return; T.fled = now + 45000; const w = refuge(c, T); T.road = null; if (!w) return;
    // out of the town by its streets, and on into the place where they are taken in
    const lane = (q, at, most) => { const p = TownPlan.peek(q); if (!p) return []; const g = net(p), n = g.mid < 0 ? -1 : g.near(at[0] * A, at[1] * A, 130), l = n < 0 ? null : way(g, n, g.mid), out = []; let s = 0; if (l) for (let k = 0; k < l.length && s < most; k++) { if (k) s += Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1]) / A; out.push([l[k][0] / A, l[k][1] / A]); } return out; };
    const whole = [...lane(c, w.L[0], 3).reverse(), ...w.L, ...(w.to ? lane(w.to, w.L[w.L.length - 1], 2.5) : [])].filter((q, k, l) => !k || Math.hypot(q[0] - l[k - 1][0], q[1] - l[k - 1][1]) > 0.02), cv = evenly(roundHouses(evenly(whole), tools)); if (cv.length < 3) return; T.road = cv.slice(0, 40); const plans = TownPlan.towns().filter(q => cv.some(p => Math.hypot(p[0] - q.x, p[1] - q.y) < 9));
    flights.push({ cv, n: (cv.length - 1) * STEP, t0: now, many: c.village ? 7 + (dice() * 7 | 0) : 12 + (dice() * 14 | 0), id: (dice() * 1e6) | 0, from: c, to: w.to, unknown: plans.filter(q => !TownPlan.peek(q)), off: [] });
  }
  function refugees(now, tools) {
    const { stand, seen, beast, around, open, spot } = tools; for (let q = flights.length - 1; q >= 0; q--) {
      const f = flights[q]; let on = false, near = null; const lead = (now - f.t0) / 1000 * 0.48;
      if (f.unknown.length && f.unknown.some(c => TownPlan.peek(c))) { f.unknown = f.unknown.filter(c => !TownPlan.peek(c)); const keep = Math.min(f.cv.length, Math.ceil(lead / STEP) + 4); f.cv = f.cv.slice(0, keep).concat(evenly(roundHouses(f.cv, tools, keep).slice(Math.max(0, keep - 1))).slice(1)); f.n = (f.cv.length - 1) * STEP; } // the plan of a town farther on is known now
      for (let k = 0; k < f.many; k++) {
        const h = h2(f.id, k, 95), t = (now - f.t0) / 1000 - 1.5 - k * 0.55 - h * 0.6, d = t * (0.4 + h2(f.id, k, 96) * 0.07); if (d < f.n) on = true; if (d < 0 || d > f.n) continue; const a = routePoint(f.cv, d / STEP); if (!seen(a[0], a[1], 0.4)) continue;
        const b = routePoint(f.cv, clamp(d + 0.2, 0, f.n) / STEP), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, off = 0.03 + h2(f.id, k, 97) * 0.07; if (!near || Math.hypot(a[0] - near[0], a[1] - near[1]) > 4) around(...(near = a), 14);
        const o = f.off[k] || (f.off[k] = { r: 0, t: now }), e = Math.min(1, (now - o.t) / 300), side = (r) => [a[0] - dy / l * r, a[1] + dx / l * r]; o.t = now; let r = off; for (const v of [off, off / 2, 0]) { r = v; if (open(...side(v))) break; } o.r += (r - o.r) * e; let [x, y] = side(o.r); // beside the middle of the way, as far as there is room
        const av = Traffic.avoid(x, y, null, 0, [-dy / l, dx / l]); if (av && open(x + av[0], y + av[1])) { x += av[0]; y += av[1]; } if (!open(x, y)) { const s = spot(); x = s[0]; y = s[1]; }
        const view = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 2) : 0, step = Math.floor(d * A / 2.1 + k) & 3; if (f.seen) f.seen(x, y, k);
        ctx.globalAlpha = clamp(Math.min(d, f.n - d) * 2, 0, 1); heard('stepsdirt', x, y); if (h > 0.9) { stand(beast(h > 0.95 ? 'cow' : 'goat', step & 1), x, y, 0, dx > 0); continue; }
        const sort = h < 0.42 ? 'woman' : h < 0.6 ? 'child' : 'man'; stand(figure((h2(f.id, k, 98) * 160) | 0, view, step, sort === 'child' ? '' : ['sack', 'pack', sort === 'woman' ? 'child' : 'sack', 'basket'][k & 3], sort), x, y, 0, view === 0 && dx < 0);
      }
      if (!on) flights.splice(q, 1);
    } ctx.globalAlpha = 1;
  }
  const pick2 = (n, l) => l[(h2(n, 17, 5) * l.length) | 0];
  // ---- the ways of a town: a net of points on all streets, lanes and roads that are there ----
  const nets = new WeakMap();
  function lineClear(p, x, y, X, Y) { const n = Math.max(1, Math.ceil(Math.hypot(X - x, Y - y) / 3)); for (let k = 1; k <= n; k++) if (solid(p, x + (X - x) * k / n, y + (Y - y) * k / n)) return false; return true; }
  const solid = (p, x, y) => { const gx = ((x - p.ox) / 2) | 0, gy = ((y - p.oy) / 2) | 0; return x < p.ox || y < p.oy || gx >= p.gw || gy >= p.gh ? false : p.occ[gy * p.gw + gx] >= 4; };
  function net(p) {
    const had = nets.get(p), t = performance.now(); if (had && t - had.at < 400) return had; // (whether it still holds is looked up now and then only)
    const decks = streetDecks(p), shut = decks.filter(d => { const v = streetSeen(p, d); return v < DECK_KEEP || (streetDone(p, d, v), !deckOpen(d)); }); // (nobody walks over a bridge that is not finished)
    const c = p.c, mine = c.village ? (c.village.track ? [c.village.track] : []) : state.routes.filter(r => (r.a === c || r.b === c) && roadDone(r)).concat((state.villages || []).filter(v => v.track && v.track.city === c && v.track.laid >= v.track.path.length).map(v => v.track)), open = mine.map(roadOpen), key = shut.map(d => decks.indexOf(d)).join() + '|' + open.filter(q => !q).length + '|' + p.rev + '|' + c.size + '|' + TownPlan.level(c) + '|' + Math.floor(state.year / 24) + '|' + (c.village ? Farm.cartWays(c.village).length : 0); let g = had; if (g && g.key === key) { g.at = t; return g; }
    const pts = [], adj = [], grid = new Map(), cell = (x, y) => ((y / 24) | 0) * 100000 + ((x / 24) | 0), exits = [], fields = [];
    const near = (x, y, r, line = -1) => { let b = -1, bd = r; const R = Math.ceil(r / 24); for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) for (const i of grid.get(cell(x + k * 24, y + j * 24)) || []) { if (pts[i][2] === line || (joined && !joined[i])) continue; const d = Math.hypot(pts[i][0] - x, pts[i][1] - y); if (d < bd) { bd = d; b = i; } } return b; };
    const node = (x, y, line) => { const i = pts.length; pts.push([x, y, line]); adj.push([]); const k = cell(x, y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); return i; }, join = (a, b, cost = 1, main = 0) => { if (a === b || a < 0 || b < 0 || adj[a].some(e => e[0] === b) || wades(pts[a], pts[b])) return; const d = Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]) * cost; adj[a].push([b, d, main]); adj[b].push([a, d, main]); };
    const wet = c.footprint.some(t => world.river[t]) || riverNear(world, c.x, c.y, 9) > 0, dry = wet ? decks.filter(d => !shut.includes(d)).concat(...mine.filter((r, k) => open[k]).map(roadDecks)).flatMap(d => d.pts).filter(q => Math.hypot(q[0] - c.x, q[1] - c.y) < 16) : [];
    const wades = (a, b) => { if (!wet) return false; const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 4)); for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; if (TownGround.river(x, y, -2) && !dry.some(q => (q[0] * A - x) ** 2 + (q[1] * A - y) ** 2 < 196)) return true; } return false; }; // (over a river only where a bridge is)
    let joined = null; const corner = new Map(); let id = 0; // (joined: once known, only points that hang together with the middle of the town count: from a loose piece of lane nobody gets anywhere)
    for (const s of p.streets) { if (Homes.street(c, s.k, s.pts[4][0], s.pts[4][1], laneLaid(c, s.e * 3) > 0.9) < 0.3) continue; id++; let prev = -1; s.pts.forEach((q, k) => { const end = k === 0 ? s.a : k === 8 ? s.b : -1; let i = end >= 0 ? corner.get(end) : undefined; if (i === undefined) { i = node(q[0], q[1], id); if (end >= 0) corner.set(end, i); } if (!shut.some(d => d.s === s && k > d.k0 && k <= d.k1 + 1)) join(prev, i, s.main ? 1 : 1.25, s.main ? 1 : 0); prev = i; }); }
    const line = (list, reach, cost) => { id++; let prev = -1, first = -1; for (const q of list) { if (prev >= 0 && Math.hypot(q[0] - pts[prev][0], q[1] - pts[prev][1]) < 9) continue; const i = node(q[0], q[1], id); if (first < 0) first = i; join(prev, i, cost); join(i, near(q[0], q[1], prev < 0 ? reach : 13, id), 1.1); prev = i; } if (prev >= 0) join(prev, near(pts[prev][0], pts[prev][1], reach, id), 1.1); return [first, prev]; };
    const R = Math.sqrt(c.footprint.length / Math.PI) + (c.village ? 2.5 : 4), roads = mine.filter((r, k) => open[k]);
    for (const r of roads) { const cv = routeCurve(r), n = cv.length - 1, rev = Math.hypot(cv[0][0] - c.x, cv[0][1] - c.y) > Math.hypot(cv[n][0] - c.x, cv[n][1] - c.y), l = []; for (let u = 0; u <= n; u += 0.2) { const q = routePoint(cv, rev ? n - u : u); l.push([q[0] * A, q[1] * A]); if (u > 3 && Math.hypot(q[0] - c.x - 0.5, q[1] - c.y - 0.5) > R) break; } const e = line(l, 60, 1); if (e[1] >= 0) exits.push(e[1]); }
    for (const l of p.lanes) if (TownPlan.laneShown(c, l) > 0.3 && !shut.some(d => d.s === l)) line(l.pts, 40, 1.3);
    if (c.village) { Farm.cartWays(c.village).slice(0, 6).forEach(w => { const l = []; for (let u = 0; u <= w.length - 1; u += 0.25) { const q = routePoint(w, u); l.push([q[0] * A, q[1] * A]); } const e = line(l, 60, 1); if (e[1] >= 0) fields.push(e[1]); }); if (!p.lanes.length && p.walks[0]) p.walks.forEach(w => line(w.pts, 40, 1)); }
    // the doors: of houses and of public buildings, by the way that passes them
    const doors = [], homes = [], works = new Map(), sites = [];
    for (const i of p.items) {
      if (i.t !== 'house' && i.t !== 'lm') continue; const st = TownPlan.stage(c, i) & 15; if (!st) continue; const d = i.d / 2 + 3, x = i.x - Math.sin(i.a) * d, y = i.y + Math.cos(i.a) * d;
      if (st >= Homes.SITE && st <= Homes.DOWN) { sites.push({ i, x, y }); continue; } if (st !== Homes.WHOLE) continue; const n = near(x, y, i.t === 'lm' ? 90 : 56); if (n < 0) continue; const ok = lineClear(p, x, y, pts[n][0], pts[n][1]); if (!ok && i.t === 'house') continue;
      const o = { i, x, y, n, ok }; doors.push(o); if (i.t === 'house') homes.push(o); else if (ok) { if (!works.has(i.kind)) works.set(i.kind, []); works.get(i.kind).push(o); }
    }
    // the parts that hang together with the middle of the town
    const mid = p.plaza ? near(p.plaza.x, p.plaza.y, 80) : near(p.P[0][0], p.P[0][1], 160), part = new Uint8Array(pts.length); if (mid >= 0) { const q = [mid]; part[mid] = 1; while (q.length) for (const [b] of adj[q.pop()]) if (!part[b]) { part[b] = 1; q.push(b); } }
    if (mid >= 0) { joined = part; for (const o of doors) if (!part[o.n]) { const n = near(o.x, o.y, o.i.t === 'lm' ? 90 : 56); if (n >= 0) { o.n = n; o.ok = lineClear(p, o.x, o.y, pts[n][0], pts[n][1]); } } } const inPart = (o) => part[o.n]; g = { key, at: t, pts, adj, near, part, mid, homes: homes.filter(inPart), works: new Map([...works].map(([k, l]) => [k, l.filter(inPart)]).filter(e => e[1].length)), exits: exits.filter(i => part[i]), fields: fields.filter(i => part[i]), sites, dist: new Float64Array(pts.length), from: new Int32Array(pts.length), mark: new Int32Array(pts.length), run: 0 };
    nets.set(p, g); return g;
  }
  // The shortest way from node a to node b (list of points), not beginning toward `not` (a wagon cannot turn on the spot).
  // Wagons keep to the main streets. Who walks has a `taste`: ways of their own that they like, and rather a back lane than the crowd
  function way(g, a, b, not = -1, taste = 0) {
    if (a < 0 || b < 0) return null; if (a === b) return [g.pts[a]]; const run = ++g.run, { dist, from, mark, pts, adj } = g, heap = [[0, a]], tx = pts[b][0], ty = pts[b][1]; dist[a] = 0; mark[a] = run; from[a] = -1;
    const up = (e) => { let i = heap.length; heap.push(e); while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= e[0]) break; heap[i] = heap[q]; i = q; } heap[i] = e; }, pop = () => { const t = heap[0], e = heap.pop(), n = heap.length; if (n) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= e[0]) break; heap[i] = heap[k]; i = k; } heap[i] = e; } return t; };
    let guard = 0; while (heap.length && guard++ < 6000) { const [, u] = pop(); if (u === b) { const out = []; for (let k = b; k >= 0; k = from[k]) out.push(pts[k]); return out.reverse(); } for (const [v, w, main] of adj[u]) { if (u === a && v === not) continue; const d = dist[u] + (taste ? w * (main ? 1.45 : 1) * (1 + h2((u + v) >> 3, taste, 91) * 0.7) : w); if (mark[v] === run && dist[v] <= d) continue; mark[v] = run; dist[v] = d; from[v] = u; up([d + Math.hypot(pts[v][0] - tx, pts[v][1] - ty), v]); } }
    return null;
  }
  // ---- the people ----
  const towns = new WeakMap(); let budget = 0;
  const CRAFT = ['smithy', 'sawmill', 'brewery', 'kiln', 'mine', 'granary', 'windmill', 'watermill', 'warehouse', 'fishery', 'shipyard', 'mint', 'quarry', 'saltworks', 'ranch', 'greenhouse', 'stable', 'adit', 'smelter', 'cistern', 'hospital', 'library', 'customs', 'bakery', 'tannery', 'weaver', 'wheelwright', 'cooper', 'armoury', 'school', 'exchange', 'winery', 'fishmarket', 'ropewalk', 'sailloft', 'smokehouse', 'furrier', 'foundry', 'stonecutter', 'apiary', 'sheepfold', 'stud', 'dairy', 'vineyard', 'winepress', 'tearoom', 'silkhouse', 'oilpress', 'beehouse', 'datery', 'camelyard', 'incense', 'tarkiln', 'trapper', 'herdcamp', 'claypit', 'pottery', 'peatery', 'oysterbeds', 'kelpracks'], OUTDOOR = new Set(['tannery', 'weaver', 'wheelwright', 'cooper', 'winery', 'ropewalk', 'furrier', 'foundry', 'stonecutter', 'apiary', 'smithy', 'sawmill', 'kiln', 'quarry', 'saltworks', 'adit', 'spoil', 'shipyard', 'mine', 'smelter', 'sheepfold', 'stud', 'dairy', 'vineyard', 'winepress', 'tearoom', 'silkhouse', 'oilpress', 'beehouse', 'datery', 'camelyard', 'incense', 'tarkiln', 'trapper', 'herdcamp', 'claypit', 'pottery', 'peatery', 'oysterbeds', 'kelpracks']), CHURCH = ['church', 'cathedral', 'mosque', 'stave', 'chapel', 'monastery', 'temple', 'shrine'], INNS = ['inn', 'brewery', 'longhall', 'lodge', 'caravanserai'], LOADS = ['sack', 'basket', 'jar', 'wood', 'bread'];
  const service = (p, now) => { const T = 170000, u = (now + h2(p.seed, 5, 71) * T) % T; return u < 26000 ? 1 : u < 60000 ? 2 : 0; }; // 1: the bells call, 2: the service
  const ringing = (now, what = 1) => { for (const p of current) if (service(p, now) === what) { const l = nets.get(p)?.works; const o = l && (l.get('church') || l.get('cathedral') || l.get('stave') || l.get('monastery')); if (o) return o[0]; } return null; };
  let current = [];
  const some = (g, kinds) => { const l = []; for (const k of kinds) if (g.works.has(k)) l.push(...g.works.get(k)); return l.length ? pick(l) : null; };
  function near2(g, kinds, o) { let b = null, bd = 1e9; for (const k of kinds) for (const w of g.works.get(k) || []) { const d = Math.hypot(w.x - o.x, w.y - o.y) * (0.7 + dice() * 0.6); if (d < bd) { bd = d; b = w; } } return b; }
  const square = (p) => { const z = p.plaza; for (let q = 0; q < 8; q++) { const a = dice() * TAU, r = 0.45 + dice() * 0.5, x = z.x + Math.cos(a) * z.rx * r, y = z.y + Math.sin(a) * z.ry * r; if (!solid(p, x, y) && Math.hypot(x - z.x, y - z.y - 6) > 13) return [x, y]; } return null; };
  function person(p, g) { const home = pick(g.homes), v = dice(), vil = !!p.c.village, r = dice(), sort = v < 0.42 ? 'woman' : v < 0.56 ? 'child' : v < 0.585 && some(g, CHURCH) ? 'monk' : v < 0.61 && !vil && p.c.size > 14 ? 'guard' : 'man'; return { look: (dice() * 100000) | 0, sort, home, trade: sort === 'monk' ? 'monk' : sort === 'guard' ? 'guard' : sort === 'child' ? 'child' : vil && r < 0.55 ? 'farmer' : r < 0.42 ? 'craft' : r < 0.62 ? 'porter' : r < 0.72 ? 'pedlar' : r < 0.8 ? 'traveller' : 'home', craft: null, x: home.x, y: home.y, px: home.x, py: home.y, dir: 0, view: 1, mode: 'in', until: 0, plan: [], at: home, carry: '', pace: 12 + dice() * 6 - (r > 0.93 ? 4 : 0), side: 1.5 + dice() * 2.6, al: 0, s: 0, gone: dice() * 9, dog: sort !== 'child' && dice() < 0.07 }; }
  // A step of the day: { to: door | [x, y] | 'exit', stay: [from, to] ms, how: in / stand / work / walk, take: carried from then on }
  function errand(a, p, g, now) {
    const S = (to, how, lo, hi, take = '') => to && a.plan.push({ to, how, lo, hi, take }), home = (take) => S(a.home, 'in', 9000, 46000, take), mk = () => (p.plaza && dice() < 0.55 ? square(p) : some(g, ['market', 'bazaar', 'fishmarket']) || (p.plaza && square(p))), v = dice(); a.carry = '';
    const sv = service(p, now); if (sv === 1 && a.trade !== 'guard' && dice() < 0.5) { const ch = near2(g, CHURCH, a.home); if (ch) { S(ch, 'in', 61000 - (now + h2(p.seed, 5, 71) * 170000) % 170000 + dice() * 4000, 64000 - (now + h2(p.seed, 5, 71) * 170000) % 170000 + dice() * 9000); if (dice() < 0.4) S(mk(), 'stand', 4000, 11000); home(); return; } }
    switch (a.trade) {
      case 'craft': { a.craft = a.craft && [...(g.works.get(a.craft) || [])].length ? a.craft : (some(g, CRAFT)?.i.kind || null); const w = a.craft ? near2(g, [a.craft], a.home) : null; if (!w) { a.trade = 'home'; break; } S(w, OUTDOOR.has(a.craft) && dice() < 0.65 ? 'work' : 'in', 18000, 60000); if (dice() < 0.35) S(near2(g, INNS, w), 'in', 12000, 34000); else if (dice() < 0.3) S(mk(), 'stand', 4000, 9000, 'bread'); home(); return; }
      case 'porter': { const w = some(g, ['warehouse', 'granary', 'customs', 'windmill', 'sawmill', 'brewery', 'fishery']), q = some(g, ['market', 'inn', 'smithy', 'warehouse']) || (p.plaza && mk()); if (!w || !q) break; for (let k = 0; k < 2; k++) { S(w, 'in', 1500, 5000, pick(['sack', 'sack', 'jar', 'wood'])); S(q, 'in', 1500, 5000); } if (dice() < 0.5) S(near2(g, INNS, a.home), 'in', 10000, 28000); home(); return; }
      case 'pedlar': S(mk(), 'stand', 5000, 12000, 'pack'); for (let k = 0; k < 3; k++) { const h = pick(g.homes); S(h, 'stand', 2500, 6000, 'pack'); } home('pack'); a.carry = 'pack'; return;
      case 'traveller': if (!g.exits.length) break; a.carry = 'pack'; S('exit', 'gone', 5000, 40000, dice() < 0.5 ? 'pack' : 'staff'); S(some(g, INNS) || mk(), 'in', 9000, 40000, 'staff'); if (dice() < 0.6) S(mk(), 'stand', 5000, 9000, 'pack'); return;
      case 'farmer': { const f = g.fields.length ? pick(g.fields) : -1; if (f < 0) break; const q = g.pts[f]; let to = null; for (let k = 0; k < 14 && !to; k++) { const x = q[0] + (dice() - 0.5) * 70, y = q[1] + (dice() - 0.5) * 60; if (Farm.worked(x, y) && Farm.worked(x - 5, y) && Farm.worked(x + 5, y)) to = [x, y, f]; } if (!to) break; /* (nothing grows there: something else today) */ a.carry = 'hoe'; S(to, 'work', 16000, 52000, dice() < 0.4 ? 'sack' : 'hoe'); home(); return; }
      case 'monk': S(near2(g, CHURCH, a.home), 'in', 20000, 50000); S(some(g, ['hospital', 'cemetery', 'library', 'garden', 'inn']) || mk(), 'stand', 5000, 14000); S(near2(g, CHURCH, a.home), 'in', 20000, 50000); return;
      case 'guard': a.carry = 'spear'; for (let k = 0; k < 4; k++) { const q = k === 1 && p.plaza ? square(p) : g.exits.length && dice() < 0.5 ? g.pts[pick(g.exits)] : pick(g.homes); S(Array.isArray(q) ? [q[0], q[1]] : q, 'stand', 3000, 9000, 'spear'); } S(some(g, ['barracks', 'townhall', 'palace', 'keep']) || a.home, 'in', 12000, 30000, ''); return;
      case 'child': for (let k = 0; k < 5; k++) { const h = k & 1 && p.plaza && dice() < 0.4 ? square(p) : [a.home.x + (dice() - 0.5) * 40, a.home.y + 3 + dice() * 14]; if (h && !solid(p, h[0], h[1])) S(h, 'stand', 300, 2600); } if (dice() < 0.4) S(pick(g.homes), 'in', 6000, 20000); home(); return;
    }
    // the errands of a household: water, market, a visit, a stroll, sitting before the door
    if (v < 0.24) { const w = near2(g, ['well', 'fountain', 'cistern'], a.home); if (w) { a.carry = 'pails'; S(w, 'stand', 4000, 8000, 'pails'); home(); return; } }
    if (v < 0.55) { S(mk(), 'stand', 4000, 9000); S(mk(), 'stand', 3000, 8000, a.sort === 'woman' ? pick(['basket', 'basket', 'jar', 'bread']) : pick(LOADS)); home(); a.carry = a.sort === 'woman' && dice() < 0.5 ? 'child' : ''; return; }
    if (v < 0.72) { S(pick(g.homes), dice() < 0.6 ? 'in' : 'stand', 7000, 24000); home(); return; }
    if (v < 0.8) { S(some(g, ['park', 'garden', 'monument', 'cemetery', 'fountain', 'pavilion', 'arch', 'ziggurat', 'clocktower']) || mk(), 'stand', 6000, 18000); home(); return; }
    if (v < 0.9) { S([a.home.x + (dice() - 0.5) * 8, a.home.y + 3], 'stand', 9000, 26000); home(); return; }
    if (v < 0.95 && p.c.village && g.exits.length) { S('exit', 'gone', 4000, 12000, 'wood'); home(); return; } S(near2(g, INNS, a.home) || pick(g.homes), 'in', 15000, 40000); home();
  }
  function go(a, p, g, now) { // set out for the next place of the plan
    if (!a.plan.length) errand(a, p, g, now); const e = a.plan[0]; if (!e) { a.until = now + 5000; return; } if (budget-- <= 0) { a.until = now + 60 + dice() * 200; return; }
    let to = e.to, end, n; if (to === 'exit') { n = pick(g.exits); if (n === undefined) { a.plan.shift(); return; } end = g.pts[n]; } else if (Array.isArray(to)) { n = to[2] ?? g.near(to[0], to[1], 70); end = to; } else { n = to.n; end = [to.x + (e.how === 'in' ? 0 : (dice() - 0.5) * 9), to.y + (e.how === 'in' ? 0 : 1 + dice() * 3)]; }
    const near = Math.hypot(end[0] - a.x, end[1] - a.y); let path; if (near < 46 && lineClear(p, a.x, a.y, end[0], end[1])) path = [[a.x, a.y], end]; else { let s = a.at && a.at.n !== undefined && Math.hypot(a.at.x - a.x, a.at.y - a.y) < 12 ? a.at.n : g.near(a.x, a.y, 90); const w = way(g, s, n, -1, a.look + 1); if (!w) { a.plan.shift(); a.until = now + 1500; if ((a.lost = (a.lost || 0) + 1) > 2) { a.lost = 0; a.mode = 'in'; a.plan = []; a.at = a.home; a.x = a.home.x; a.y = a.home.y; a.until = now + 6000; } return; } a.lost = 0; path = [[a.x, a.y], ...w, end]; if (path.length > 3 && Math.hypot(path[2][0] - a.x, path[2][1] - a.y) < Math.hypot(path[2][0] - path[1][0], path[2][1] - path[1][1]) && lineClear(p, a.x, a.y, path[2][0], path[2][1])) path.splice(1, 1); if (path.length > 3) { const L = path.length, u = path[L - 3], v = path[L - 2]; if (Math.hypot(end[0] - u[0], end[1] - u[1]) < Math.hypot(u[0] - v[0], u[1] - v[1]) && lineClear(p, u[0], u[1], end[0], end[1])) path.splice(L - 2, 1); } }
    a.path = path; a.i = 1; a.u = 0; a.len = seg(path, 1); a.mode = 'walk'; a.at = null; a.left = 0; for (let k = 1; k < path.length; k++) a.left += seg(path, k);
  }
  // round the fountain or monument in the middle of the square, not through it
  function round(p, x, y, r) { const z = p.plaza; if (!z || p.c.fort) return [x, y]; const dx = x - z.x, dy = (y - z.y - 6) * 1.15, d = Math.hypot(dx, dy); if (d >= r) return [x, y]; const k = d < 0.5 ? 0 : r / d; return k ? [z.x + dx * k, z.y + 6 + dy * k / 1.15] : [x + r, y]; }
  const seg = (l, k) => Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1]) || 0.001;
  function arrive(a, p, now) {
    const e = a.plan.shift(); a.path = null; if (!e) { a.mode = 'stand'; a.until = now + 2000; return; } a.mode = e.how; a.until = now + (e.lo + dice() * (e.hi - e.lo)) * (e.how === 'stand' ? 0.5 : 1); a.take = e.take; a.at = e.to !== 'exit' && !Array.isArray(e.to) ? e.to : null;
    if (e.how === 'stand' || e.how === 'work') a.view = a.at ? (dice() < 0.7 ? 2 : 0) : (dice() * 3) | 0; a.face = dice() < 0.5; if (e.how === 'in' || e.how === 'gone') a.carry = '';
  }
  function step(a, p, g, now, dt) {
    if (a.mode === 'walk') {
      const run = a.rush > now ? 2.1 : a.sort === 'child' ? 1.7 : a.mind ? 0.6 : 1, d = (a.hold > now ? 0 : a.pace * run * (0.92 + 0.12 * Math.sin(now / 1900 + a.look))) * dt; a.u += d; a.gone += d; a.left -= d;
      while (a.u >= a.len) { a.u -= a.len; if (++a.i >= a.path.length) { const q = a.path[a.path.length - 1]; if (Math.hypot(a.x - q[0], a.y - q[1]) < 4) { arrive(a, p, now); return; } a.i = a.path.length - 1; a.u = a.len; break; } a.len = seg(a.path, a.i); }
      const q = a.path[a.i - 1], r = a.path[a.i], f = Math.min(1, a.u / a.len), dx = (r[0] - q[0]) / a.len, dy = (r[1] - q[1]) / a.len, ends = Math.min(1, Math.max(0, a.left - 3) / 14, (a.i === 1 ? a.u : 20) / 12), off = ends * (a.side + Math.sin(a.gone / 17 + a.look) * 0.9); // to the right of the way, wavering a little
      let tx = q[0] + (r[0] - q[0]) * f - dy * off, ty = q[1] + (r[1] - q[1]) * f + dx * off; if (off > 1 && solid(p, tx, ty)) { tx += dy * off; ty -= dx * off; }
      [tx, ty] = round(p, tx, ty, 11); const k = Math.min(1, dt * 3.2), ox = a.x, oy = a.y; a.x += (tx - a.x) * k; a.y += (ty - a.y) * k; const mx = a.x - ox, my = a.y - oy; a.hx = (a.hx || 0) * 0.86 + mx * 0.14; a.hy = (a.hy || 0) * 0.86 + my * 0.14;
      const X = Math.abs(a.hx), Y = Math.abs(a.hy); if (X + Y > 0.004) { if (a.view === 0 ? Y > X * 1.35 : Y > X * 0.95) a.view = a.hy > 0 ? 1 : 2; else { a.view = 0; a.face = a.hx < 0; } }
      return;
    }
    if (now < a.until) { if (a.mode === 'stand' && dice() < dt * 0.22) { a.view = (dice() * 3) | 0; a.face = dice() < 0.5; if (!a.mate && dice() < 0.3 && a.at === null) a.until += 900; } return; }
    if (a.mode === 'talk') { a.mode = 'walk'; a.mate = null; a.chat = now + 25000; return; }
    if (a.mode === 'in' && a.at && a.at.i && cam.scale >= TOWN_ZOOM && TownGround.hides(a.at.i)) { a.until = now + 1500; return; } // (nobody comes out of a house that is not in the picture yet)
    if (a.take) { a.carry = a.take; a.take = ''; } a.mate = null; go(a, p, g, now);
  }
  function meet(list, now) { // two who pass each other now and then stop for a word
    const grid = new Map(); for (const a of list) { if (a.mode !== 'walk' || a.trade === 'child' || a.left < 30 || (a.chat || 0) > now) continue; const k = ((a.y / 11) | 0) * 9999 + ((a.x / 11) | 0), b = grid.get(k); if (!b) { grid.set(k, a); continue; } if (dice() > 0.05) { a.chat = now + 8000; continue; }
      const t = now + 2500 + dice() * 4000; for (const [m, o] of [[a, b], [b, a]]) { m.mode = 'talk'; m.until = t; m.mate = o; m.view = 0; m.face = o.x < m.x; } if (Math.abs(a.x - b.x) < 5) { const m = a.x < b.x ? -1 : 1; a.nx = m * 2.5; b.nx = -m * 2.5; } }
  }
  // ---- carts in the town ----
  const WANT = { fish: ['fishmarket', 'smokehouse', 'market', 'fishery', 'warehouse'], timber: ['sawmill', 'shipyard', 'warehouse'], grain: ['granary', 'bakery', 'windmill', 'market', 'brewery'], hay: ['stable', 'ranch', 'inn'], cattle: ['market', 'ranch'], iron: ['smithy', 'foundry', 'armoury', 'warehouse'], gold: ['mint', 'palace', 'townhall'], spice: ['market', 'bazaar', 'caravanserai', 'warehouse'], fruit: ['market'], stone: ['cathedral', 'church', 'townhall', 'palace'], salt: ['market', 'warehouse'], charcoal: ['smithy', 'kiln', 'brewery'], wool: ['weaver', 'market', 'warehouse'], casks: ['inn', 'brewery', 'shipyard', 'warehouse'], jars: ['market', 'bakery', 'inn', 'warehouse'], bales: ['market', 'exchange', 'weaver', 'warehouse'], furs: ['furrier', 'market', 'warehouse'], turf: ['smithy', 'bakery', 'brewery', 'warehouse'], kelp: ['market', 'warehouse'], cover: ['inn', 'market', 'warehouse'], hand: ['market', 'inn', 'well', 'warehouse', 'smithy'] };
  function wagon(p, g, now, W) { // a new cart sets out: from a road into the town, or a handcart from a door
    const hand = !g.exits.length || dice() < 0.4, cargo = hand ? 'hand' : pick(Object.keys(WANT).slice(0, -1)), dest = some(g, WANT[cargo]) || some(g, ['market', 'inn', 'warehouse', 'smithy', 'granary']); if (!dest || !dest.ok) return; let a = hand ? pick(g.homes) : null, s = hand ? a.n : pick(g.exits); const w = way(g, s, dest.n); if (!w || w.length < 5) return;
    W.push({ cargo, load: 1 + ((dice() * 4) | 0), path: hand ? [[a.x, a.y], ...w] : keepRight(smooth(w), p), s: 0, dest, n: w.length, state: 'come', id: (dice() * 1000) | 0, al: 0, look: (dice() * 9999) | 0, pace: hand ? 7 : 8 + dice() * 3 }); const o = W[W.length - 1]; if (hand) o.path = keepRight(smooth(o.path), p); measure(o, p);
  }
  const smooth = (l) => { if (l.length < 4) return l.slice(); const out = [l[0]]; for (let k = 0; k < l.length - 1; k++) { const a = l[k], b = l[k + 1]; out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } out.push(l[l.length - 1]); return out; };
  const keepRight = (l, p) => l.map((q, k) => { const a = l[Math.max(0, k - 1)], b = l[Math.min(l.length - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, x = q[0] - dy / d * 3.4, y = q[1] + dx / d * 3.4; return solid(p, x, y) ? q : [x, y]; }); // carts that meet pass each other
  function measure(o, p) { o.path = o.path.map(q => round(p, q[0], q[1], 14)); o.acc = [0]; for (let k = 1; k < o.path.length; k++) o.acc.push(o.acc[k - 1] + seg(o.path, k)); o.L = o.acc[o.acc.length - 1]; o.k = 1; }
  function at(o, s) { // the place s art pixels along its way (null before its start)
    if (s < 0) { const a = o.path[0], b = o.path[1], l = seg(o.path, 1); return [a[0] + (b[0] - a[0]) / l * s, a[1] + (b[1] - a[1]) / l * s]; } let lo = 1, hi = o.acc.length - 1; if (s >= o.L) return o.path[hi]; while (lo < hi) { const m = (lo + hi) >> 1; if (o.acc[m] < s) lo = m + 1; else hi = m; } const a = o.path[lo - 1], b = o.path[lo], f = (s - o.acc[lo - 1]) / (o.acc[lo] - o.acc[lo - 1] || 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  function wagons(p, g, T, now, dt, siege) {
    const W = T.wagons, want = siege ? 0 : p.c.village ? 0 : Math.min(6, 1 + Math.floor(p.c.size / 16)); if (W.length < want && now > T.cart && budget-- > 0) { T.cart = now + 1500 + dice() * 5000; wagon(p, g, now, W); }
    for (const o of W) {
      if (o.state === 'unload') { Traffic.join(o, o.path, o.s, 0); if (Traffic.waits(o, now)) o.until = Math.min(o.until, now + 1200); if (now > o.until) { o.load = 0; if (o.cargo === 'hand' && dice() < 0.5) o.load = 1 + ((dice() * 4) | 0); const last = o.path[o.path.length - 1], a = g.near(last[0], last[1], 20), before = at(o, o.L - 16), nb = a < 0 ? -1 : (g.adj[a].map(e => e[0]).sort((u, v) => Math.hypot(g.pts[u][0] - before[0], g.pts[u][1] - before[1]) - Math.hypot(g.pts[v][0] - before[0], g.pts[v][1] - before[1]))[0] ?? -1), goal = o.cargo === 'hand' ? pick(g.homes).n : pick(g.exits), w = a < 0 || goal === undefined ? null : way(g, a, goal, nb); if (!w || w.length < 3) { o.state = 'fade'; continue; } const tail = []; for (let s = Math.max(0, o.L - 60); s < o.L - 2; s += 6) tail.push(at(o, s)); const len = Math.min(60, o.L); o.path = tail.concat(keepRight(smooth(w), p)); measure(o, p); o.s = Math.max(0, len - 1); o.base = (o.base || 0); o.state = 'leave'; } continue; }
      if (o.state === 'fade') { o.al -= dt * 0.8; continue; }
      const me = at(o, o.s), turn = Traffic.join(o, o.path, o.s, o.v || 0); if (!turn.out) { o.al = 0; o.me = me; continue; } /* (it waits outside until there is room on the road) */ const stop = o.yield > now;
      const pace = o.pace * (o.cargo === 'hand' ? 1.7 : 2.4) * (Traffic.waits(o, now) ? 1.6 : 1); o.v = (o.v || 0) + ((stop || siege ? 0 : Math.min(pace, o.pace * 0.35 + (o.L - o.s) * 0.9, turn.free * A * 2.2)) - (o.v || 0)) * Math.min(1, dt * 2); o.s += Math.min(o.v * dt, turn.free * A); o.base = (o.base || 0) + Math.min(o.v, 29 / Math.max(1, playRate())) * dt; const nx = at(o, o.s + 3), l = Math.hypot(nx[0] - me[0], nx[1] - me[1]) || 1; o.hd = o.s < o.L - 4 ? [(nx[0] - me[0]) / l, (nx[1] - me[1]) / l] : o.hd; o.me = me;
      const e = Math.min(1, (o.L - o.s) / 26); o.al = o.state === 'come' ? Math.min(1, o.al + dt) : o.cargo === 'hand' || o.L - o.s < 26 ? Math.min(o.al, Math.max(0, e)) : 1; if (o.s >= o.L - 1) { if (o.state === 'come') { o.state = 'unload'; o.until = now + 9000 + dice() * 9000; } else o.al = 0; }
    }
    T.wagons = W.filter(o => o.al > 0 || o.state === 'come');
  }
  // The masons at the walls of a castle that are going up
  function masons(c, now, stand, seen) {
    const cs = c.castle; if (!cs || c.gone !== undefined || (cs.progress >= cs.segs.length && cs.segs.every(s => TownCastle.stage(c, s) > 6))) return; const g = TownCastle.geo(c);
    cs.segs.forEach((s, k) => {
      const st = TownCastle.stage(c, s); if (!st || st > 6 || h2(s.i, 1, 81) < 0.35) return; const n = g.out[k], e = h2(s.i, 2, 81) < 0.5 ? 1 : -1, x = g.P[k][0], y = g.P[k][1]; if (!seen(x / A, y / A, 1)) return; heard('build', x / A, y / A);
      for (let q = 0; q < 2; q++) { const h = h2(s.i, q, 82), o = e * (17 + q * 5), t = (h - 0.5) * 24, X = x + n[0] * o - n[1] * t, Y = y + n[1] * o + n[0] * t; if (TownGround.river(X, Y, 3)) continue; const on = Math.floor(now / 8000 + h * 9) % 4 !== 0; stand(figure((h * 160) | 0, 0, on ? (Math.floor(now / (320 + h * 130) + q) % 2 ? 5 : 6) : 4, '', 'man'), X / A, Y / A, 0, h2(s.i, q, 83) < 0.5); }
    });
  }
  // Builders at the houses that are going up, being done up or taken down
  function portHands(p, now, stand, seen) { // the men who build the piers, the quay, the slipways and the breakwater
    if (!p.harbor || p.c.gone !== undefined) return; TownHarbor.hands(p).forEach(([x, y, z], k) => { if (!seen(x / A, y / A, 0.5)) return; const h = h2(x | 0, k, 84), on = Math.floor(now / 8500 + h * 7) % 4 !== 0; if (!k) heard('build', x / A, y / A); stand(figure((h * 160) | 0, 0, on ? (Math.floor(now / (310 + h * 120) + k) % 2 ? 5 : 6) : 4, '', 'man'), x / A, y / A, z, h < 0.5); });
  }
  function builders(c, g, now, stand, seen, small) {
    for (const s of g.sites) { if (!seen(s.x / A, s.y / A, 0.5) || !(small ? TownMini.works(c, s.i) : TownGround.works(s.i))) continue; const n = s.i.t === 'lm' ? 4 : 2; heard((s.i.k + Math.floor(now / 9000)) % 5 === 0 ? 'saw' : 'build', s.x / A, s.y / A); for (let k = 0; k < n; k++) { const h = h2(s.i.k * 97 + (s.i.x | 0), k, 61), on = Math.floor(now / 9000 + h * 7) % 4 !== 0; stand(figure((h * 160) | 0, 0, on ? (Math.floor(now / (300 + h * 120) + k) % 2 ? 5 : 6) : 4, '', 'man'), (s.x + (h - 0.5) * s.i.w * 1.1) / A, (s.y + 2 + k) / A, 0, h2(k, s.i.k, 62) < 0.5); } }
  }
  // Whoever is out of doors when a place is given up does not vanish with it: they turn their back on it and walk away over the land
  const seenTowns = new Map(), strays = [];
  function moveOut(T, now) {
    for (const a of T.folk) if (a.al > 0.1 && a.mode !== 'in' && a.mode !== 'gone' && strays.length < 150) {
      const x = a.x / A, y = a.y / A; let to = null, bd = 60; for (const q of TownPlan.towns()) { if (q === T.c) continue; const d = Math.hypot(q.x - x, q.y - y); if (d > 2 && d < bd) { bd = d; to = q; } }
      strays.push({ x, y, to: to && [to.x + 0.5, to.y + 0.5], h: (to ? Math.atan2(to.y - y, to.x - x) : dice() * TAU) + (dice() - 0.5) * 0.7, v: a.pace / A, look: a.look % 160, sort: a.sort, t: now, till: now + 9000 + dice() * 9000, al: a.al, gone: a.gone, carry: a.sort === 'child' ? '' : pick(['sack', 'pack', 'staff', 'basket']) });
    }
    T.folk = [];
  }
  function strayers(now, dt, { stand, seen, around, open }) {
    let near = '';
    for (let q = strays.length - 1; q >= 0; q--) {
      const s = strays[q]; if (now - s.t > 1500) { strays.splice(q, 1); continue; } s.t = now; let ok = false; const k = (s.x >> 3) + '|' + (s.y >> 3); if (k !== near) { near = k; around((s.x >> 3) * 8 + 4, (s.y >> 3) * 8 + 4, 13); } const free = open(s.x, s.y); // (who stands in a doorway may come out)
      if (s.to) s.h += clamp(Math.atan2(Math.sin(Math.atan2(s.to[1] - s.y, s.to[0] - s.x) - s.h), Math.cos(Math.atan2(s.to[1] - s.y, s.to[0] - s.x) - s.h)), -0.5 * dt, 0.5 * dt);
      let wait = false; for (const b of [0, 0.5, -0.5, 1.1, -1.1, 1.8, -1.8, 2.6, -2.6]) { const X = s.x + Math.cos(s.h + b) * 0.2, Y = s.y + Math.sin(s.h + b) * 0.2; if (TownGround.wetness(X * A, Y * A) > 0.4 || inStream(X, Y) || (free && !(open(X, Y) && open((s.x + X) / 2, (s.y + Y) / 2)))) continue; s.h += b * Math.min(1, dt * 4); ok = !b || !free || open(s.x + Math.cos(s.h) * 0.08, s.y + Math.sin(s.h) * 0.08); wait = !ok; break; }
      if (ok) { s.x += Math.cos(s.h) * s.v * dt; s.y += Math.sin(s.h) * s.v * dt; s.gone += s.v * A * dt; } else if (!wait) s.till = Math.min(s.till, now);
      s.al = Math.min(1, s.al + dt * (now > s.till ? -0.6 : 1)); if (s.al <= 0) { strays.splice(q, 1); continue; } if (!seen(s.x, s.y, 0.3)) continue; const dx = Math.cos(s.h), dy = Math.sin(s.h), view = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 2) : 0;
      ctx.globalAlpha = s.al; stand(figure(s.look, view, ok ? Math.floor(s.gone / 2.1) & 3 : 4, s.carry, s.sort), s.x, s.y, 0, view === 0 && dx < 0);
    } ctx.globalAlpha = 1;
  }
  // ---- drawing ----
  let lastNow = 0;
  function draw(now, plans, tools) { // tools: stand, seen, beast from townlife.js
    const { stand, seen, beast } = tools; let dt = Math.min(0.35, Math.max(0, (now - lastNow) / 1000)); lastNow = now; budget = 6; current = plans; const small = cam.scale < TOWN_ZOOM, put = (q, x, y) => stand(q, x, y, 0, false);
    for (const p of plans) {
      const c = p.c, siege = castleBesieged(state, c) || (c.village && c.village.ruin > 0.6); let T = towns.get(c); const g = net(p); if (!T || T.world !== world) towns.set(c, T = { c, world, folk: [], wagons: [], cart: 0, g, at: -1e9, come: 0 }); const fresh = now - T.at > 1500; /* it just came into view: its people are out and about already */ T.at = now; seenTowns.set(c, T); const peril = alarm(T, c, siege, now, tools), shut = siege || peril; if (!shut) { masons(c, now, stand, seen); portHands(p, now, stand, seen); builders(c, g, now, stand, seen, small); } if (!g.homes.length || g.mid < 0) { moveOut(T, now); T.g = g; continue; } /* (nobody lives there yet, but the first houses are being built) */
      if (T.g !== g) { T.g = g; for (const a of T.folk) { if (!g.homes.includes(a.home)) a.home = g.homes.find(h => h.i.x === a.home.i.x && h.i.y === a.home.i.y) || pick(g.homes); a.plan = []; if (a.mode !== 'walk') a.at = null; else a.plan = [{ to: a.home, how: 'in', lo: 4000, hi: 20000 }]; if (a.mode === 'walk') { a.mode = 'stand'; a.until = 0; } } }
      const want = Math.min((small ? 90 : 150) * [1, 1, 0.7, 0.45][drawLoad], c.village ? 2 + Math.round(c.size * 1.2) : 12 + Math.round(c.size * 3.2), g.homes.length * 3); /* (nobody lives in a house that is not finished) */ while (T.folk.length < want && (fresh || now > T.come)) { const a = person(p, g); a.until = now + dice() * (fresh ? 30000 : 9000); if (!fresh) T.come = now + 150 + dice() * 350; /* who moves in while we look on comes out at a door sooner or later */ if (fresh && dice() < 0.75) { a.al = 1; const n = (dice() * g.pts.length) | 0, q = g.pts[n]; if (g.part[n] && g.adj[n].length && !solid(p, q[0], q[1])) { a.x = q[0]; a.y = q[1]; a.mode = 'stand'; a.until = now + dice() * 1800; } } T.folk.push(a); } if (T.folk.length > want + (c.village ? 3 : 30)) { const k = T.folk.findIndex(a => a.mode === 'in' || a.mode === 'gone'); if (k >= 0) T.folk.splice(k, 1); } /* (whoever is indoors stays there) */
      if (now > (T.meet || 0)) { T.meet = now + 600; meet(T.folk, now); } safe(() => wagons(p, g, T, now, dt, siege));
      for (const a of T.folk) {
        if (peril && a.fear !== T.alarm) { a.fear = T.alarm; const r = dice(); a.flee = !siege && g.exits.length > 0 && r < (a.mode === 'in' ? 0.1 : c.village ? 0.45 : 0.25) && a.mode !== 'gone'; if (a.flee) { const f = T.foes[0]; let n = pick(g.exits); if (T.road) { let bd = 1e9; for (const e of g.exits) for (const q of T.road) { const d = Math.hypot(g.pts[e][0] / A - q[0], g.pts[e][1] / A - q[1]); if (d < bd) { bd = d; n = e; } } } /* the way the others take */ else if (f) for (const e of g.exits) if (Math.hypot(g.pts[e][0] / A - f[0], g.pts[e][1] / A - f[1]) > Math.hypot(g.pts[n][0] / A - f[0], g.pts[n][1] / A - f[1])) n = e; if (a.mode === 'in') a.until = now + dice() * 5000; else { a.mode = 'stand'; a.until = 0; } a.mate = null; a.plan = [{ to: [g.pts[n][0], g.pts[n][1], n], how: 'gone', lo: 30000, hi: 70000 }]; a.carry = a.sort === 'child' ? '' : pick(['sack', 'pack', 'basket', 'sack']); a.take = ''; } } else if (!peril) a.flee = false;
        if (peril) { a.rush = now + 300; if (a.mode !== 'in' && a.mode !== 'gone' && a.al > 0.8) { const close = T.foes.some(f => Math.hypot(f[0] - a.x / A, f[1] - a.y / A) < 1.1); if (dice() < dt * (close ? 0.22 : now - (T.sack ?? -1e9) < 14000 ? (c.village ? 0.09 : 0.03) : 0)) { tools.lay(a.x / A, a.y / A, { look: a.look % 160, sort: a.sort }, 0, now, 4300 + dice() * 1500, a.face); heard('cry', a.x / A, a.y / A); a.mode = 'in'; a.at = a.home; a.x = a.home.x; a.y = a.home.y; a.plan = []; a.path = null; a.al = 0; a.flee = false; a.until = now + 40000 + dice() * 40000; continue; } } }
        if (shut && !a.flee && a.mode !== 'in' && a.mode !== 'gone') { if (a.mode !== 'walk' || a.plan[0]?.to !== a.home) { a.plan = [{ to: a.home, how: 'in', lo: 15000, hi: 40000 }]; if (budget > 0) go(a, p, g, now); } a.hold = 0; } if (!(shut && (a.mode === 'gone' || (a.mode === 'in' && !a.flee)))) step(a, p, g, now, dt);
        const hidden = a.mode === 'in' || a.mode === 'gone'; let av = hidden ? null : Traffic.avoid(a.x / A, a.y / A, a.keep || (a.keep = {})); if (av && solid(p, a.x + av[0] * A, a.y + av[1] * A)) { const o = -a.keep.side, w = a.keep.side; a.keep.side = o; const v = Traffic.avoid(a.x / A, a.y / A, a.keep); if (v && !solid(p, a.x + v[0] * A, a.y + v[1] * A)) { av[0] = v[0]; av[1] = v[1]; } else { a.keep.side = w; let q = 0.75; while (q > 0 && solid(p, a.x + av[0] * A * q, a.y + av[1] * A * q)) q -= 0.25; av[0] *= q; av[1] *= q; Traffic.giveWay(a.keep, now); a.rush = now + 500; } } else if (av && av[2]) { Traffic.giveWay(a.keep, now); a.rush = now + 500; } const ek = Math.min(1, dt * 7); a.ex = (a.ex || 0) + ((av ? av[0] : 0) - (a.ex || 0)) * ek; a.ey = (a.ey || 0) + ((av ? av[1] : 0) - (a.ey || 0)) * ek; const X = a.x / A + a.ex /* (no room on either side: the wagon stops, he presses himself to the wall and hurries past: nobody vanishes) */, Y = a.y / A + a.ey; a.al = Math.max(0, Math.min(1, a.al + (hidden ? -dt * 3 : dt * 3))); if (a.al <= 0 || !seen(X, Y, 0.3)) continue;
        a.nx2 = (a.nx2 || 0) + ((a.mode === 'talk' ? a.nx || 0 : 0) - (a.nx2 || 0)) * Math.min(1, dt * 3); const st = a.mode === 'walk' ? Math.floor(a.gone / 2.1) & 3 : a.mode === 'work' ? (Math.floor(now / 420 + a.look) % 3 === 0 ? 5 : 6) : 4, view = a.mode === 'work' ? 0 : a.view;
        if (a.mode === 'talk') heard(a.look % 11 === 0 ? 'laugh' : 'chat', X, Y); else if (a.sort === 'child') heard('children', X, Y); else if (a.mode === 'walk' && !(a.hold > now)) heard(c.village ? 'stepsdirt' : 'steps', X, Y); if (a.dog) heard('dog', X, Y);
        ctx.globalAlpha = a.al; stand(figure(a.look % 160, view, st, a.mode === 'work' ? '' : a.carry, a.sort), X + a.nx2 / A, Y, 0, view === 0 && !!a.face);
        if (a.dog) { const h = a.dx === undefined ? (a.dx = a.x) : a.dx; a.dy = a.dy ?? a.y; const k = Math.min(1, dt * 1.6), tx = a.x + Math.sin(now / 2600 + a.look) * 9, ty = a.y + Math.cos(now / 3100 + a.look) * 6, mx = tx - a.dx, my = ty - a.dy, far = Math.hypot(mx, my) > 2.5; if (far) { a.dx += mx * k; a.dy += my * k; } if (Math.hypot(a.dx - a.x, a.dy - a.y) > 60) { a.dx = a.x; a.dy = a.y; } if (!solid(p, a.dx, a.dy)) stand(beast('dog', far ? Math.floor(now / 160) & 1 : 0), a.dx / A, a.dy / A, 0, mx > 0); }
      }
      ctx.globalAlpha = 1;
      for (const o of T.wagons) { const m = o.me || at(o, o.s); if (!seen(m[0] / A, m[1] / A, 1)) continue; ctx.globalAlpha = Math.max(0, Math.min(1, o.al)); const hand = o.cargo === 'hand', moving = o.state !== 'unload' && o.state !== 'fade' && o.v > 0.6;
        const r = Wagons.drive(put, (d) => { const q = at(o, o.s - d * A); return q && [q[0] / A, q[1] / A]; }, o.cargo, o.load, (o.base || 0) / A, o.id, moving); if (!r) continue; { const e = at(o, o.s - Wagons.length(o.cargo) * A), h = o.hd || [Math.cos(r.h), Math.sin(r.h)]; Traffic.rig(o, [(m[0] + h[0] * (hand ? 3 : 2)) / A, (m[1] + h[1] * (hand ? 3 : 2)) / A], [e[0] / A, e[1] / A], hand ? 0.075 : undefined, hand ? 0.075 : undefined); } if (moving) { heard(hand || c.village ? 'cart' : 'wheels', r.x, r.y); if (!hand) heard(c.village ? 'plod' : 'clop', r.x, r.y); } else if (o.state === 'unload') heard('crate', r.x, r.y); const st = moving ? Math.floor((o.base || 0) / 2.1) & 3 : 4, hx = Math.cos(r.h), hy = Math.sin(r.h), view = Math.abs(hy) > Math.abs(hx) ? (hy > 0 ? 1 : 2) : 0;
        if (hand) stand(figure(o.look % 160, view, st, '', 'man'), m[0] / A, m[1] / A, 0, view === 0 && hx < 0); else if (!['cover', 'spice', 'gold'].includes(o.cargo)) stand(figure(o.look % 160, view, st, 'staff', 'man'), (m[0] - hx * 6) / A + r.side[0] * 0.1, (m[1] - hy * 6) / A + r.side[1] * 0.1, 0, view === 0 && hx < 0);
        if (o.state === 'unload') for (let k = 0; k < 2; k++) { const u = (now / 5200 + k * 0.5 + h2(o.id, k)) % 1, f = u < 0.5 ? u * 2 : 2 - u * 2, bx = r.x - Math.cos(r.a) * 0.17, by = r.y - Math.sin(r.a) * 0.17, px = bx + (o.dest.x / A - bx) * f, py = by + (o.dest.y / A - by) * f, v = Traffic.avoid(px, py, null, k ? 1 : -1) || [0, 0]; stand(figure((o.look + 31 * k + 7) % 160, Math.abs(o.dest.x / A - bx) > Math.abs(o.dest.y / A - by) ? 0 : (o.dest.y / A > by) === u < 0.5 ? 1 : 2, f > 0.97 || f < 0.03 ? 4 : Math.floor(now / 200 + k) & 3, u < 0.5 ? 'sack' : '', 'man'), px + v[0], py + v[1], 0, (o.dest.x / A < bx) === u < 0.5); } }
      ctx.globalAlpha = 1;
      // hens, pigs and cats about the yards
      const yard = g.homes.length; if (yard && (c.village || c.size > 3)) for (let k = 0; k < Math.min(c.village ? 7 : 18, yard >> 1); k++) { const o = g.homes[(h2(p.seed, k, 63) * yard) | 0], T2 = 7000 + h2(k, 1, 64) * 6000, u = now / T2 + h2(k, 2, 64) * 9, n = Math.floor(u), f = Math.min(1, (u - n) * 2.4), P = (q) => [o.x + (h2(k, q, 65) - 0.5) * 26, o.y + 3 + h2(k, q, 66) * 11], a = P(n), b = P(n + 1), x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; if (solid(p, x, y) || !seen(x / A, y / A, 0.3)) continue; heard(k % 5 === 4 ? 'pig' : 'chicken', x / A, y / A); stand(beast(k % 5 === 4 ? 'pig' : 'hen', f < 1 ? Math.floor(now / 150) & 1 : 0), x / A, y / A, 0, b[0] > a[0]); }
    }
    for (const [c, T] of seenTowns) if (T.at !== now) { seenTowns.delete(c); if (now - T.at < 1500 && !plans.some(p => p.c === c) && !TownPlan.towns().includes(c)) moveOut(T, now); } // the place has been given up
    strayers(now, dt, tools); travellers(now, stand, seen, beast); refugees(now, tools);
  }
  const safe = (fn) => safeDraw(fn);
  // On the country roads: people on foot with packs and staffs, pilgrims in a row, a rider, a shepherd with his flock. Each walks one way, from town to town
  const walks = new Map(); let walksOf = null, unready = new WeakSet();
  function travellers(now, stand, seen, beast) {
    const W = 11, sec = now / 1000; if (walksOf !== state) { walks.clear(); flights.length = 0; strays.length = 0; seenTowns.clear(); unready = new WeakSet(); walksOf = state; }
    // Whoever is on a road that is given up or gets another way still walks it to its end; on a new one they set out from its ends (`from`, `to`: seconds)
    const ways = state.routes.slice(); for (const r of roadLines()) if (r.rural && !r.old) ways.push(r); // the tracks of the villages and the ways to the gates have a few people too
    for (const r of ways) {
      const ok = roadDone(r) && roadOpen(r) && roadWear(r) >= 0.5 && r.path.length > (r.rural ? 3 : 8), e = walks.get(r); if (e && ok && e.path === r.path) { e.live = now; e.wear = roadWear(r); continue; } if (!ok) { unready.add(r); continue; }
      if (e || unready.has(r)) { if (!Traffic.roadShown(r.path)) { if (e) e.live = now; continue; } } if (e) { walks.set({}, e); e.to = sec; } walks.set(r, { r, path: r.path, cv: routeCurve(r), id: r.rural ? (r.path[0] * 7 + r.path[r.path.length - 1]) | 0 : (r.a.x * 131 + r.a.y * 17 + r.b.x * 7 + r.b.y) | 0, few: r.rural ? 0.72 : 0.5, from: e || unready.has(r) ? sec : -1e9, to: 1e12, live: now }); unready.delete(r);
    }
    for (const [key, { path, cv, id, few, from, to, live }] of walks) {
      const n = path.length - 1; if (live !== now && to > sec) walks.get(key).to = sec; if (sec > to + n * 5.5) { walks.delete(key); continue; } const mx = (cv[0][0] + cv[n][0]) / 2, my = (cv[0][1] + cv[n][1]) / 2; if (!seen(mx, my, n * 0.75 + 4)) continue; const many = Math.ceil(n / W);
      for (let q = 0; q < many; q++) for (const dir of [1, -1]) {
        const h = h2(id, q, dir + 70), fast = h < 0.12, v = fast ? 0.5 : 0.19 + h2(id, q, 72) * 0.07, L = n + 4, t = now / 1000 * v + h2(id, q * 2 + (dir > 0 ? 1 : 0), 73) * L, round = Math.floor(t / L), d = t - round * L - 2, out = sec - (d + 2) / v; if (out < from || out > to || d < 0 || d > n || h2(id + round, q, dir + 74) < few) continue; const u0 = dir > 0 ? d : n - d, group = fast ? 1 : h > 0.86 ? 6 : h > 0.7 ? 3 : 1;
        for (let k = 0; k < group; k++) {
          const flock = h > 0.93 && k > 0, u = u0 - dir * k * (flock ? 0.1 + h2(k, q) * 0.06 : 0.16); if (u < 0 || u > n) continue; const a = routePoint(cv, u); if (!seen(a[0], a[1], 0.4)) continue; const b = routePoint(cv, clamp(u + dir * 0.2, 0, n)), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, off = 0.05 + (flock ? (h2(k, q, 3) - 0.5) * 0.16 : h2(k, id, 75) * 0.05), x0 = a[0] - dy / l * off, y0 = a[1] + dx / l * off, av = Traffic.avoid(x0, y0, null, 0, [-dy / l, dx / l]), x = av ? x0 + av[0] : x0, y = av ? y0 + av[1] : y0, view = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 2) : 0, look = (h2(id, q * 7 + k, round & 1023) * 160) | 0, step = Math.floor(d * A / 2.1 + k * 1.7) & 3;
          heard(flock ? 'sheep' : fast ? 'plod' : 'stepsdirt', x, y); ctx.globalAlpha = Math.max(0, Math.min(1, Math.min(u, n - u) * 1.5)); if (flock) stand(beast('sheep', step & 1), x, y, 0, dx > 0);
          else if (fast) { stand(Wagons.animal('horse', look, Math.atan2(dy, dx), Math.floor(d * A / 3) & 3), x, y); stand(figure(look, view, 4, '', h < 0.05 ? 'guard' : 'man'), x, y + 0.004, 5, view === 0 && dx < 0); } else stand(figure(look, view, step, k === 0 && group > 2 ? 'staff' : ['pack', 'staff', 'sack', 'pack', 'basket', ''][(look + k) % 6], h > 0.86 && h < 0.93 ? 'monk' : look % 3 === 0 ? 'woman' : 'man'), x, y, 0, view === 0 && dx < 0);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  return { lying, draw, flight, flights, figure, net, way, towns, service, ringing };
})();
