// Burning houses (render-only, drawn by townlife.js at LOD 3-5). The simulation only says that a tile of a town burnt down (`homes`, realm.js).
// Here the fire takes its time: it catches at one corner, eats through roof and walls, the house falls in with a shower of sparks, low
// fires are left in the rubble, then embers and thin smoke. All of it follows from the clock and fixed hashes, nothing is stored in the state.
const HouseFire = (() => {
  const A = 64, TAU = Math.PI * 2, { h2, mul, mix, target, outline } = Pix3D, clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const FALL = 9, DOWN = 9.8, LOW = 16, END = 34, STEPS = 12; // seconds: the roof falls in, all is down, the last flames, the last smoke; pictures of a burning house
  function canvasOf(w, h, c) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(c.buffer), w, h), 0, 0); return Heal.pixels(cv, c); }
  const rgba = (v, a = 255) => ((a << 24) | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0;
  // Flames: heat rises from a few restless hot spots in the embers, drifts and cools, row by row (three sizes, FRAMES pictures each that run in a loop)
  const FRAMES = 24, SIZE = [[13, 22], [23, 38], [35, 60]], HOT = [0x7a1a10, 0xa82a10, 0xcf4012, 0xe85c16, 0xf57c1e, 0xfb9c2a, 0xffbc3e, 0xffd65e, 0xffeb94, 0xfffad8], flames = [];
  function flame(sz, tick) {
    let L = flames[sz]; if (!L) {
      L = flames[sz] = []; const [w, h] = SIZE[sz], m = (w - 1) / 2, cool = 1.55 / h, W2 = w + 2; let heat = new Float32Array(W2 * (h + 2)), next = heat.slice(), sd = 7717 + sz * 131;
      const rnd = () => { sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const spots = Array.from({ length: 3 + sz }, (_, q) => ({ x: (q + 0.5) / (3 + sz) * w * 0.8 + w * 0.1, p: rnd() * TAU, v: 0.05 + rnd() * 0.09, r: w * (0.1 + rnd() * 0.07) }));
      for (let f = -40; f < FRAMES; f++) {
        for (let n = 0; n < 3; n++) {
          const t = f * 3 + n, gust = Math.sin(t * 0.09) * 0.22 + Math.sin(t * 0.23) * 0.12;
          for (let x = 0; x < w; x++) { const e = Math.abs(x - m) / m; let v = 0.22 * (1 - e * e); for (const p of spots) { const d = (x - p.x - Math.sin(t * p.v + p.p * 2) * w * 0.07) / p.r; v += Math.exp(-d * d) * (0.56 + 0.46 * Math.sin(t * p.v * 2.1 + p.p)); } heat[(h + 1) * W2 + x + 1] = heat[h * W2 + x + 1] = Math.min(1.15, v * (0.85 + rnd() * 0.3)) * (1 - e ** 4); }
          for (let y = 0; y < h; y++) for (let x = 1; x <= w; x++) { const r = rnd() + gust * (1 - y / h), s = r < 0.16 ? 1 : r > 0.84 ? -1 : 0, q = (y + 1) * W2 + x, e = Math.abs(x - 1 - m) / m, up = 1 - y / h; next[y * W2 + x] = Math.max(0, heat[q + s] * 0.42 + heat[q] * 0.38 + (heat[q - 1] + heat[q + 1]) * 0.1 - cool * (0.3 + rnd() * 0.5 + e * e * up * 1.6)); }
          next.set(heat.subarray(h * W2), h * W2); [heat, next] = [next, heat];
        }
        if (f < 0) continue; const c = new Uint32Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.abs(x - m) / m, root = (h - 1 - y) / (h * (0.04 + 0.13 * e * e)); let v = heat[y * W2 + x + 1]; if (root < 1) v *= root < 0.4 + ((x * 7 + f * 3) % 5) * 0.1 ? 0 : 0.75; if (v > 0.1) c[y * w + x] = rgba(HOT[Math.min(HOT.length - 1, Math.floor((v - 0.1) * 11.5))], v < 0.16 ? 140 : 255); }
        L.push({ cv: canvasOf(w, h, c), px: c, w, h, ax: m | 0, ay: h - 2 });
      }
    }
    return L[((tick % FRAMES) + FRAMES) % FRAMES];
  }
  // Smoke: lumps of cloud, six sizes, four tones: lit from below by the fire, black, dark grey, pale
  const TONE = [[0x5a3a26, 0x7a4524, 0xa85a24, 0x33261f], [0x4a4542, 0x37332f, 0x2a2725, 0x1d1b1a], [0x77716b, 0x5f5a55, 0x4d4945, 0x403c39], [0xb4aea6, 0x9c968e, 0x88827b, 0x77716a]], clouds = new Map();
  function cloud(tone, size, kind) {
    const key = tone * 100 + size * 10 + kind; let p = clouds.get(key); if (p) return p; const r = [4, 7, 10, 14, 18, 23][size], R = Math.ceil(r * 1.5), w = R * 2 + 1, c = new Uint32Array(w * w), T = TONE[tone], bits = [[0, 0, 0.78]];
    for (let q = 0; q < 6; q++) { const a = (q + h2(q, kind, 5) * 0.8) / 6 * TAU, d = 0.45 + h2(q, kind, 6) * 0.3; bits.push([Math.cos(a) * d, Math.sin(a) * d * 0.85, 0.36 + h2(q, kind, 7) * 0.24]); }
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      let best = -1, lit = 0; for (const [bx, by, br] of bits) { const dx = x / r - bx, dy = y / r - by, d = 1 - Math.hypot(dx, dy) / br; if (d > best) { best = d; lit = -(dx * 0.5 + dy) / br; } }
      if (best <= 0) continue; const soft = best < 0.16 && ((x + y) & 1); if (soft) continue; const v = lit + (h2(x >> 1, y >> 1, kind + 11) - 0.5) * 0.5; c[(y + R) * w + x + R] = rgba(tone ? (v > 0.45 ? T[0] : v > 0 ? T[1] : v > -0.5 ? T[2] : T[3]) : (v > 0.4 ? T[3] : v > 0 ? T[0] : v > -0.45 ? T[1] : T[2]), best < 0.3 ? 190 : 240);
    }
    p = { cv: canvasOf(w, w, c), px: c, w, h: w, ax: R, ay: R }; clouds.set(key, p); return p;
  }
  const sparkPics = [0xfff0b0, 0xffc04a, 0xff8a2e, 0xd8481c].map(v => { let p = null; return () => p || (p = { cv: canvasOf(2, 2, new Uint32Array(4).fill(rgba(v))), px: new Uint32Array(4).fill(rgba(v)), w: 2, h: 2, ax: 1, ay: 1 }); });

  // The house in the course of the fire: the whole house is painted once, then eaten away pixel by pixel behind a glowing edge, from the top down
  function bodyOf(f) {
    const { it, p } = f, R = Math.ceil(Math.hypot(it.w, it.d) / 2) + 6, H = it.t === 'lm' ? 74 : 46, w = R * 2, h = R * 2 + H, x0 = Math.round(it.x) - R, y0 = Math.round(it.y) - R - H, t = target(w, h, x0, y0);
    TownPlan.drawItem(p, it, f.c, f.nat, 1); outline(w, h, t.c, t.z); let top = 1; for (let q = 0; q < w * h; q++) if (t.c[q] && t.z[q] > top) top = t.z[q];
    return { c: t.c, z: t.z, w, h, x0, y0, top, pics: [] };
  }
  function picture(f, step) {
    const B = f.body || (f.body = bodyOf(f)); let P = B.pics[step]; if (P) return P; const { w, h, c, z, top } = B, out = new Uint32Array(w * h), b = Math.min(1, step / (STEPS - 3)), lim = step > STEPS - 3 ? top * [0.55, 0.25][step - STEPS + 2] : 1e9, sd = f.id, X0 = f.from[0] - B.x0, Y0 = f.from[1] - B.y0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const q = y * w + x, v = c[q]; if (!v || !(v >>> 24)) continue; const up = clamp(z[q] / top); if (z[q] > lim * (0.75 + h2(x >> 1, sd, 4) * 0.5)) continue;
      const n = h2(x >> 2, y >> 2, sd) * 0.45 + h2(x >> 1, y >> 1, sd + 1) * 0.35 + h2(x, y, sd + 2) * 0.2, far = Math.hypot(x - X0, y + z[q] - Y0) / w, k = b * 2.05 - far * 0.75 - (1 - up) * 0.4 - n * 0.55; // how long this pixel has been burning
      const col = ((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255); if (k < 0) { out[q] = k > -0.12 && b ? rgba(mix(col, 0x6a3a1c, 0.35)) : v; continue; }
      if (up > 0.42 && k > 0.42 + n * 0.5) continue; // burnt through
      out[q] = rgba(k < 0.05 ? 0xffe68a : k < 0.11 ? 0xffb038 : k < 0.18 ? 0xe8601a : k < 0.26 ? 0x8f2c14 : h2(x, y, sd + step) < 0.035 ? 0xe0591c : mix(mul(col, 0.3), 0x1a1411, 0.55));
    }
    const s = Math.abs(Math.sin(f.it.a)) * f.it.w / 2 + Math.abs(Math.cos(f.it.a)) * f.it.d / 2; f.foot = (f.it.y + s) / A;
    P = B.pics[step] = { cv: canvasOf(w, h, out), px: out /* (without its pixels it could not go into the one picture of all figures, see batch.js: every burning house sent the whole screen up once more) */, w, h, ax: Math.round(f.it.x) - B.x0, ay: Math.round(f.it.y + s) - B.y0 }; return P;
  }

  // ---- which houses burn ----
  let list = [], of = null; const known = new WeakMap(), looked = new WeakMap(); // known: per place, tile -> the year in which it burnt (as seen here)
  const tileOf = (c, i) => c.footprint[Math.min(Math.max(i.k + 1, i.k > 0 && i.min ? i.min : 0), c.footprint.length) - 1];
  function scan(plans, now) {
    if (of !== state) { of = state; list = []; }
    for (const p of plans) {
      const c = p.c, o = c.village || c; if (looked.get(o) === state.year || !o.homes) continue; looked.set(o, state.year);
      let K = known.get(o); const first = !K; if (first) known.set(o, K = new Map()); let hot = null;
      for (const [t, m] of o.homes) if (m[1] === HOME_BURNT && K.get(t) !== m[0]) { K.set(t, m[0]); const age = state.year - m[0]; if (age < (first ? 60 : 200)) (hot = hot || new Map()).set(t, first ? age * 100 : 0); }
      if (!hot || list.length > 260) continue; const nat = state.nations[state.owner[c.y * world.size + c.x]];
      for (const it of p.items) {
        if ((it.t !== 'house' && it.t !== 'lm') || it.sub || !hot.has(tileOf(c, it)) || (Homes.now(() => Homes.stage(c, it)) & 15) !== Homes.BURNT) continue; /* (the picture itself follows a little later) */
        const id = (Math.round(it.x) * 31 + Math.round(it.y) * 1009) | 0, a = h2(id, 1, 41) * TAU, f = { c, p, it, nat, id, t0: now - hot.get(tileOf(c, it)) + h2(id, 2, 41) * 5200, from: [it.x + Math.cos(a) * it.w * 0.45, it.y + Math.sin(a) * it.d * 0.45], fell: false, body: null };
        const n = Math.max(6, Math.min(13, Math.round(it.w * it.d / 42))), cs = Math.cos(it.a), sn = Math.sin(it.a); f.spots = [];
        for (let q = 0; q < n; q++) { const u = ((q + 0.5) / n - 0.5) * it.w * 0.9, v = (h2(id, q, 42) - 0.5) * it.d * 0.8, x = it.x + cs * u - sn * v, y = it.y + sn * u + cs * v; f.spots.push({ x, y, up: 0.3 + h2(id, q, 43) * 0.55, big: h2(id, q, 44), at: 0.3 + Math.hypot(x - f.from[0], y - f.from[1]) / Math.max(12, it.w) * 4 + h2(id, q, 45) * 0.8, q }); }
        f.spots.sort((g, k) => g.y - k.y); list.push(f);
      }
    }
    list = list.filter(f => now - f.t0 < END * 1000);
  }
  const inPicture = (f) => (cam.scale >= TOWN_ZOOM ? TownGround.shows(f.it, Homes.BURNT, Homes.BURNT) : TownMini.shows(f.c, f.it, Homes.BURNT, Homes.BURNT));
  let many = 1, baked = 0;
  // the houses themselves: they stand among the people and houses round them
  function under(now, plans, { stand, seen }) {
    scan(plans, now); let n = 0; baked = 0; for (const f of list) { f.on = seen(f.it.x / A, f.it.y / A, 2); if (f.on) n++; } many = clamp(26 / Math.max(1, n));
    for (const f of list) {
      const t = (now - f.t0) / 1000; if (t > DOWN && (f.gone ||= !f.on || inPicture(f))) { f.body = null; continue; } if (!f.on) continue; // (its ruin lies there until the picture of the town holds it, or the house would stand again for a moment)
      let step = t < 0 ? 0 : t < FALL ? Math.floor(t / FALL * (STEPS - 2)) : STEPS - 2 + Math.min(1, Math.floor((t - FALL) / (DOWN - FALL) * 2));
      if (!f.body || !f.body.pics[step]) { if (baked >= 3) { step = f.step ?? -1; } else baked++; } if (step < 0) continue; // a few new pictures per frame
      f.step = step; const P = picture(f, step); stand(P, f.it.x / A, f.foot, 0);
    }
  }
  // fire, sparks and smoke over them. far = LOD 3: no sparks, less smoke
  function over(now, { put, seen, glow }, far = false) {
    const wind = 0.75 + 0.35 * Math.sin(now / 9000), smokes = [];
    for (const f of list) {
      const t = (now - f.t0) / 1000; if (t < 0 || !f.on) continue; const { it, id } = f, X = it.x / A, Y = it.y / A, top = it.t === 'lm' ? 30 : 17, down = clamp((t - FALL) / (DOWN - FALL)), force = clamp(t / 4) * (1 - clamp((t - DOWN) / (LOW - DOWN)) ** 0.8);
      if (force > 0.05 && h2(id, 3, 71) < 0.25 + many * 1.5) { glow(X, Y, 0.62 + it.w / 90, force * 0.42, now, id); heard('fire', X, Y); }
      if (t >= FALL && !f.fell) { f.fell = true; f.at = now; if (t < FALL + 1) playSound('collapse', X, Y); }
      if (t < LOW) for (const s of f.spots) {
        const age = t - s.at; if (age < 0 || (far && s.q & 1) || h2(id, s.q, 70) > 0.3 + many) continue; /* fewer flames per house when half a town burns */ const life = LOW - 0.5 - s.big * 4, end = clamp((life - t) / 2.5); if (end <= 0) continue;
        const g = clamp(age / 2.2) * (1 - down * 0.45), sz = Math.max(0, Math.min(2, Math.floor((g * (1.2 + s.big * 1.25)) * (t > DOWN ? 0.3 + end * 0.6 : 1)))); put(flame(sz, Math.floor(now / 62 + s.big * 90) + s.q * 7), s.x / A, s.y / A, (t < 1.2 ? 2 : s.up * top) * (1 - down * 0.9), (s.q & 1) === 1);
      }
      smokes.push([f, t, top, force]);
    }
    for (const [f, t, top, force] of smokes) {
      const { it, id } = f, X = it.x / A, Y = it.y / A, w = it.w / A, much = t < DOWN ? clamp((t - 0.4) / 3) : t < LOW ? 1 - (t - DOWN) / (LOW - DOWN) * 0.65 : 0.35 * (1 - clamp((t - LOW) / (END - LOW))), K = Math.max(2, Math.round((far ? 5 : 15) * (0.22 + 0.78 * many)));
      if (much > 0.02) for (let q = K - 1; q >= 0; q--) { // the column of smoke: lit by the fire at its foot, black, then grey and torn by the wind
        const c = now / 5600 + q / K + h2(id, 5, 46), gen = Math.floor(c), u = c - gen, r = h2(id + q, gen, 47); if (r > much * 1.15 || u * 5.6 > t) continue;
        const up = 9 + Math.pow(u, 0.85) * (70 + 60 * much), x = X + (h2(id + q, gen, 48) - 0.5) * w * 0.55 * (1 - u * 0.3) + wind * (u * 0.18 + u * u * 0.95), size = Math.min(5, Math.floor((0.12 + u * 0.75) * (2.4 + much * 4) * (0.8 + r * 0.4))), tone = u < 0.13 && force > 0.3 ? 0 : u < 0.5 && much > 0.45 ? 1 : u < 0.78 ? 2 : 3;
        ctx.globalAlpha = Math.min(1, u * 9) * Math.pow(1 - u, 0.75) * (0.45 + 0.45 * much); put(cloud(tone, size, (id + q + gen) & 3), x, Y, top * (t < FALL ? 0.7 : 0.15) + up, (gen + q) % 2 === 0);
      }
      ctx.globalAlpha = 1; if (far) continue;
      const N = Math.round((t < LOW ? 13 * force : 0) * (0.3 + 0.7 * many)); for (let q = 0; q < N; q++) { // sparks that dance up in the heat
        const c = now / (1300 + h2(q, id, 49) * 1200) + h2(q, id, 50), u = c % 1, g = Math.floor(c); put(sparkPics[Math.min(3, Math.floor(u * 3.4 + h2(q, g, 52)))](), X + (h2(q + id, g, 51) - 0.5) * w * 0.9 + Math.sin(u * 8 + q * 2) * 0.06 + wind * u * u * 0.55, Y, top * 0.6 + u * (46 + h2(q, id, 53) * 50));
      }
      if (f.fell && t < FALL + 1.6) { const u = (t - FALL) / 1.6; for (let q = 0; q < 46 * (0.4 + 0.6 * many); q++) { const a = h2(q, id, 54) * TAU, v = 0.25 + h2(q, id, 55) * 0.95, z = Math.max(0, top * 0.6 + (40 + h2(q, id, 56) * 80) * u - 120 * u * u); put(sparkPics[Math.min(3, Math.floor(u * 3 + h2(q, id, 57)))](), X + Math.cos(a) * v * u, Y + Math.sin(a) * v * u * 0.6, z); } // the roof falls in
        for (let q = 0; q < 9; q++) { const a = q / 9 * TAU + id, r = 0.2 + u * (0.45 + h2(q, id, 58) * 0.3); ctx.globalAlpha = 0.75 * (1 - u); put(cloud(2, Math.min(4, 1 + Math.floor(u * 3)), q & 3), X + Math.cos(a) * r, Y + Math.sin(a) * r * 0.55, 3 + u * 12); } ctx.globalAlpha = 1; }
      if (t > DOWN) { const g = 1 - clamp((t - LOW) / (END - LOW)); for (let q = 0; q < 16; q++) { const blink = 0.5 + 0.5 * Math.sin(now / (300 + h2(q, id, 59) * 500) + q * 2); ctx.globalAlpha = g * blink; put(sparkPics[2 + (q & 1)](), X + (h2(q, id, 60) - 0.5) * w * 0.85, Y + (h2(q, id, 61) - 0.5) * it.d / A * 0.8, 1 + h2(q, id, 62) * 3); } ctx.globalAlpha = 1; } // embers in the rubble
    }
  }
  // Woods on fire: flames of all sizes that jump up and die down in the crowns, and low dark smoke. One tile.
  function wood(i, x, y, now, { put, glow }, far) {
    glow(x + 0.5, y + 0.6, 0.9, 0.3, now, i); if (!far) heard('fire', x + 0.5, y + 0.5);
    for (let k = 0; k < (far ? 4 : 8); k++) { const c = now / (2600 + h2(i, k, 63) * 1800) + h2(i, k, 64), g = Math.floor(c), u = c - g, s = Math.sin(Math.PI * u), sz = Math.floor(s * (1.3 + h2(i + k, g, 65) * 1.4)); if (s < 0.12) continue; put(flame(Math.min(2, sz), Math.floor(now / 62) + k * 5), x + 0.08 + h2(i + k, g, 66) * 0.84, y + 0.16 + k * (far ? 0.2 : 0.1), 2 + h2(i + k, g, 67) * 12, k & 1); }
    for (let k = 0; k < (far ? 2 : 4); k++) { const c = now / 4600 + k / 4 + h2(i, 5, 68), g = Math.floor(c), u = c - g; ctx.globalAlpha = 0.7 * Math.min(1, u * 8) * (1 - u); put(cloud(u < 0.16 ? 0 : u < 0.6 ? 1 : 2, Math.min(5, 1 + Math.floor(u * 5)), (g + k) & 3), x + 0.2 + h2(i + k, g, 69) * 0.6 + u * u * 0.9, y + 0.5, 16 + u * 90); } ctx.globalAlpha = 1;
  }
  return { under, over, wood, flame, get burning() { return list; } };
})();
