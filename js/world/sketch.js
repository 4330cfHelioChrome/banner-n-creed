// ---------- Sketch: a map drawn by the player (js/app/mapdraw.js) turned into the fields a world is made of ----------
// A sketch is a Uint8Array of SKETCH_SIZE x SKETCH_SIZE cells, each one of SKETCH (0 = sea). It never sets terrain itself: it bends the height, moisture and
// temperature that generateMap (map.js) makes from the seed toward what was drawn. So coasts fray, beaches, shallow water, rivers, ores and woods
// come by themselves, and the climate (forest.js) goes on from the same fields. The same seed and sketch always give the same world. No DOM here.
const SKETCH_SIZE = 128;
const SKETCH = { SEA: 0, LAND: 1, GRASS: 2, FOREST: 3, DESERT: 4, SNOW: 5, MOUNTAIN: 6, SNOW_BARE: 7, SNOW_WOOD: 8 }; // LAND = land whose kind is left to nature; SNOW = open snow and woods mixed, as nature has it
const SKETCH_KINDS = 9, EDIT_KEEP = 9; // EDIT_KEEP: a cell the player has not changed (only in layers of changes)
// As text for the address bar and for saves: runs of equal cells, a capital letter for the kind and the length in base 36 ("A2sB1k...")
function encodeSketch(sk) {
  let out = ''; for (let i = 0; i < sk.length;) { let n = 1; while (i + n < sk.length && sk[i + n] === sk[i]) n++; out += String.fromCharCode(65 + sk[i]) + (n > 1 ? n.toString(36) : ''); i += n; } return out;
}
function decodeSketch(text, edit = false) { // null if it is none; edit: a layer of changes, with cells left as they are (EDIT_KEEP)
  if (typeof text !== 'string' || !(edit ? /^([A-J][0-9a-z]{0,4})+$/ : /^([A-I][0-9a-z]{0,4})+$/).test(text)) return null; const sk = new Uint8Array(SKETCH_SIZE * SKETCH_SIZE); let at = 0;
  for (const run of text.match(/[A-J][0-9a-z]*/g)) { const n = run.length > 1 ? parseInt(run.slice(1), 36) : 1; if (at + n > sk.length) return null; sk.fill(run.charCodeAt(0) - 65, at, at + n); at += n; }
  return at === sk.length ? sk : null;
}
// Where the nations of a map start: {count, at}: how many there are (1 to MAX_NATIONS) and the cells of the first ones; the others find a place by themselves.
// As text: the count, "_", and three signs in base 36 for each cell. null = as ever (NATION_COUNT nations, all by themselves)
const START_GAP = 11; // tiles between two starts at least: a town never stands closer to another one (addCity)
const encodeStarts = (st) => (st ? st.count + '_' + st.at.map(i => i.toString(36).padStart(3, '0')).join('') : '');
function decodeStarts(text) { // null if it is none
  const m = /^(\d{1,2})_((?:[0-9a-z]{3})*)$/.exec(text || ''); if (!m) return null; const count = Number(m[1]), at = (m[2].match(/.{3}/g) || []).map(q => parseInt(q, 36));
  return count >= 1 && count <= MAX_NATIONS && at.length <= count && at.every(i => i < SKETCH_SIZE * SKETCH_SIZE) ? { count, at } : null;
}
// The tile of the world for a chosen cell: the nearest dry land (coasts fray, rivers come by themselves), rather no mountain; null when there is none near by
function startTile(world, cell, others) {
  const N = world.size, k = N / SKETCH_SIZE, cx = ((cell % SKETCH_SIZE) + 0.5) * k, cy = (Math.floor(cell / SKETCH_SIZE) + 0.5) * k; let best = null, bv = 40;
  for (let y = Math.max(0, Math.floor(cy - 40)); y < Math.min(N, cy + 40); y++) for (let x = Math.max(0, Math.floor(cx - 40)); x < Math.min(N, cx + 40); x++) {
    const q = world.tiles[y][x]; if (q === T.DEEP || q === T.SHALLOW || world.river[y * N + x]) continue; const v = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + (q === T.MOUNTAIN ? 6 : 0);
    if (v < bv && others.every(o => Math.hypot(o.x - x, o.y - y) >= START_GAP)) { bv = v; best = { x, y }; }
  } return best;
}
const sketchLand = (sk) => { let n = 0; for (const v of sk) if (v !== SKETCH.SEA) n++; return n / sk.length; }; // share of land
const SKETCH_MIN_LAND = 0.02; // less land than this holds no nations
function sketchHash(sk) { let h = 2166136261; for (const v of sk) h = Math.imul(h ^ v, 16777619); return h >>> 1; }
// What a world looks like as a sketch (to go on drawing from it)
function sketchOf(world, wooded = null, first = false) { // wooded(x, y): how much wood there is on a snowy place, 0-1 (TownGround.taiga); first: as it was in the first year, before woods and deserts moved
  const S = SKETCH_SIZE, k = world.size / S, sk = new Uint8Array(S * S), of = { [T.DEEP]: 0, [T.SHALLOW]: 0, [T.BEACH]: 2, [T.PLAIN]: 2, [T.FOREST]: 3, [T.DESERT]: 4, [T.SNOW]: 5, [T.MOUNTAIN]: 6 };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = Math.floor((x + 0.5) * k), Y = Math.floor((y + 0.5) * k), i = Y * world.size + X; sk[y * S + x] = of[first ? biomeOf(world.height[i], world.moist[i], world.temp[i]) : world.tiles[Y][X]] ?? 2; }
  if (wooded) for (let i = 0; i < sk.length; i++) if (sk[i] === SKETCH.SNOW) { const v = wooded(((i % S) + 0.5) * k, (((i / S) | 0) + 0.5) * k); sk[i] = v < 0.25 ? SKETCH.SNOW_BARE : v > 0.7 ? SKETCH.SNOW_WOOD : SKETCH.SNOW; } return sk;
}
// The fields: at(x, y, h0, m0, t0) bends what the seed gives for a tile (h0 = its height noise 0-1, t0 = without the cold of high ground) and returns [height, moisture, temperature, snow]; snow: -1 = without trees, 1 = wooded, 0 = as nature has it
function sketchFields(sk, size, noise) {
  const S = SKETCH_SIZE, k = S / size, mix = (a, b, u) => a + (b - a) * u;
  const blur = (src, r) => { // box blur in both directions; beyond the edge the map goes on as it ends
    const row = (a, step, line) => { const out = new Float32Array(S * S); for (let l = 0; l < S; l++) { const o = l * line; let sum = 0; for (let j = -r; j <= r; j++) sum += a[o + clamp(j, 0, S - 1) * step]; for (let i = 0; i < S; i++) { out[o + i * step] = sum / (2 * r + 1); sum += a[o + Math.min(S - 1, i + r + 1) * step] - a[o + Math.max(0, i - r) * step]; } } return out; };
    return row(row(src, 1, S), S, 1);
  };
  const share = (kind) => { const a = new Float32Array(S * S); let any = false; for (let i = 0; i < a.length; i++) if (sk[i] === kind) { a[i] = 1; any = true; } return any ? blur(blur(a, 1), 1) : null; };
  const kinds = []; for (let v = 1; v < SKETCH_KINDS; v++) kinds[v] = share(v); const solid = Float32Array.from(sk, v => (v ? 1 : 0)), near = blur(blur(solid, 1), 1), wide = blur(blur(solid, 7), 7);
  const read = (a, x, y) => { const X = clamp(x, 0, S - 1.001), Y = clamp(y, 0, S - 1.001), i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, o = j * S + i; return mix(mix(a[o], a[o + 1], u), mix(a[o + S], a[o + S + 1], u), v); };
  const w = new Float32Array(SKETCH_KINDS), out = [0, 0, 0, 0];
  return (x, y, h0, m0, t0) => {
    // lines wander off the drawn ones by a few tiles, so that a stroke of the brush becomes a coast
    const f = 0.045 * 256 / size, wx = (fbm(noise, x * f + 71, y * f + 13, 4) - 0.5) * 9, wy = (fbm(noise, x * f + 17, y * f + 97, 4) - 0.5) * 9, X = (x + 0.5) * k - 0.5 + wx, Y = (y + 0.5) * k - 0.5 + wy;
    const l = read(near, X, Y), far = read(wide, X, Y), n = h0 - 0.5;
    if (l < 0.5) { out[0] = clamp(0.43 - (0.5 - l) * 0.08 - Math.max(0, 0.5 - far) * 0.22 + n * 0.05, 0.05, 0.4295); out[1] = m0; out[2] = t0; out[3] = 0; return out; } // the sea, deeper farther out
    let sum = 0; for (let v = 1; v < SKETCH_KINDS; v++) sum += w[v] = kinds[v] ? read(kinds[v], X + wx, Y + wy) ** 2 : 0; /* (kinds of land mingle more than a coast frays) */ for (let v = 1; v < SKETCH_KINDS; v++) w[v] /= sum || 1;
    const up = 0.43 + (l - 0.5) * 0.24, low = Math.min(0.7, up + 0.02 + (far * 0.5 + n) * 0.12), free = Math.min(up + 0.05 + Math.max(0, n - 0.01) * 1.5, 0.98), high = Math.min(up + 0.1 + clamp(0.17 + n * 0.5, 0.15, 0.4), 0.98); // plains, land left to nature, mountains
    const bare = w[SKETCH.SNOW_BARE], firs = w[SKETCH.SNOW_WOOD], snow = w[SKETCH.SNOW] + bare + firs, hill = w[SKETCH.MOUNTAIN], h = l < 0.62 ? up : mix(mix(low, free, w[SKETCH.LAND]), high, clamp(hill * 1.6 - 0.3));
    const wet = w[SKETCH.LAND] * m0 + w[SKETCH.GRASS] * clamp(0.47 + (m0 - 0.5) * 0.2, 0.43, 0.515) + w[SKETCH.FOREST] * Math.max(0.54, 0.6 + (m0 - 0.5) * 0.5) + w[SKETCH.DESERT] * Math.min(0.4, 0.34 + (m0 - 0.5) * 0.3) + w[SKETCH.SNOW] * mix(0.5, m0, 0.6) + bare * mix(0.46, m0, 0.3) + firs * mix(0.6, m0, 0.4) + hill * m0;
    const mild = Math.max(0.36, t0); // whoever draws a wood in the far north gets a wood
    const warm = w[SKETCH.LAND] * clamp(t0 - Math.max(0, h - 0.6) * 0.8) + (w[SKETCH.GRASS] + w[SKETCH.FOREST] + hill) * mild + w[SKETCH.DESERT] * Math.max(0.64, t0) + snow * Math.min(0.18, t0);
    out[0] = Math.max(h, 0.4305); out[1] = wet; out[2] = warm; out[3] = snow > 0 ? clamp((firs - bare) / snow, -1, 1) : 0; return out;
  };
}
// A world the player has changed: only what lies under changed cells of the layer `edit` (and a soft seam round it) is bent toward what was painted; all other land, its rivers and ores stay the very same.
// Used by generateMap, so that seed + sketch + edit always give the same world. `plain` = the kinds of land before the change (the map editor goes back to them)
function changeMap(was, edit, noise) {
  const S = SKETCH_SIZE, size = was.size, M = size * size, k = S / size, plain = sketchOf(was, null, true), full = plain.slice(); for (let i = 0; i < full.length; i++) if (edit[i] !== EDIT_KEEP) full[i] = edit[i];
  const bend = sketchFields(full, size, noise), height = was.height, moist = was.moist, temp = was.temp, firs = was.firs || new Float32Array(M), tiles = was.tiles.map(r => r.slice()), dens = was.dens, mix = (a, b, u) => a + (b - a) * u;
  let on = Float32Array.from(edit, v => (v === EDIT_KEEP ? 0 : 1)); for (let q = 0; q < 2; q++) { const o = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let sum = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += on[clamp(y + j, 0, S - 1) * S + clamp(x + i, 0, S - 1)]; o[y * S + x] = sum / 9; } on = o; }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const X = clamp((x + 0.5) * k - 0.5, 0, S - 1.001), Y = clamp((y + 0.5) * k - 0.5, 0, S - 1.001), a = Math.floor(X), b = Math.floor(Y), o = b * S + a, v = mix(mix(on[o], on[o + 1], X - a), mix(on[o + S], on[o + S + 1], X - a), Y - b); if (v < 0.2) continue;
    const i = y * size + x, u = clamp((v - 0.2) / 0.4), f = 0.04 * 128 / size, [h, m, t, s] = bend(x, y, fbm(noise, x * f, y * f, 6), moist[i], clamp(temp[i] + Math.max(0, height[i] - 0.6) * 0.8));
    height[i] = mix(height[i], h, u); moist[i] = mix(moist[i], m, u); temp[i] = mix(temp[i], t, u); firs[i] = mix(firs[i], s, u); const q = tiles[y][x] = biomeOf(height[i], moist[i], temp[i]); dens[i] = q === T.FOREST ? Math.round(clamp((moist[i] - 0.52) / 0.15) * 255) : 0;
  }
  const { river, down: riverDown, acc: riverFlow, wind, least } = makeRivers(tiles, height, size, null, was), riverList = []; for (let i = 0; i < M; i++) if (river[i]) riverList.push(i);
  const res = makeResources(tiles, size, mulberry32((was.seed ^ sketchHash(edit)) >>> 0)); for (let i = 0; i < M; i++) if (tiles[(i / size) | 0][i % size] === was.tiles[(i / size) | 0][i % size]) res[i] = was.res[i];
  const water = labelWater(tiles, size), rc = labelRivers(river, size);
  return { ...was, drawn: true, plain, firs, tiles, river, riverList, res, waterComp: water.comp, waterSize: water.sizes, riverComp: rc.comp, riverSize: rc.sizes, riverDown, riverFlow, wind, least };
}
