// Save and load. The map (`world`) is generated again from the seed, so only the seed text and the whole `state` are stored.
// `state` is a graph (cities, nations, ships and corps point to each other, there are Maps, Sets and typed arrays),
// so it is written with a small object-graph encoder that keeps shared references and cycles. Render-only lists
// (effects, wrecks, fades) and the flag canvases are not saved (flags are drawn again on load).
const SAVE_VERSION = 1;
const SAVE_TYPED = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };

function bytesToB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
}
function b64ToBytes(b) {
  const s = typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary');
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

function encodeGraph(root) {
  const ids = new Map();
  let next = 0;
  function enc(v) {
    if (v === null) return null;
    const t = typeof v;
    if (t === 'number') return Number.isFinite(v) ? v : { $: 'n', v: String(v) };
    if (t === 'string' || t === 'boolean') return v;
    if (t !== 'object') return { $: 'u' }; // undefined, functions
    if (typeof HTMLElement !== 'undefined' && v instanceof HTMLElement) return { $: 'u' }; // canvases
    if (ids.has(v)) return { $: 'r', i: ids.get(v) };
    const id = next++;
    ids.set(v, id);
    if (ArrayBuffer.isView(v)) return { $: 'T', i: id, t: v.constructor.name, d: bytesToB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    if (Array.isArray(v)) { const e = new Array(v.length); for (let k = 0; k < v.length; k++) e[k] = enc(v[k]); return { $: 'A', i: id, e }; }
    if (v instanceof Map) return { $: 'M', i: id, e: [...v].map(([k, x]) => [enc(k), enc(x)]) };
    if (v instanceof Set) return { $: 'S', i: id, e: [...v].map(enc) };
    const o = {};
    for (const k of Object.keys(v)) o[k] = enc(v[k]);
    return { $: 'O', i: id, o };
  }
  return enc(root);
}

function decodeGraph(data) {
  const objs = [];
  function dec(d) {
    if (d === null || typeof d !== 'object') return d;
    switch (d.$) {
      case 'u': return undefined;
      case 'n': return Number(d.v);
      case 'r': return objs[d.i];
      case 'T': { const u = b64ToBytes(d.d), a = new SAVE_TYPED[d.t](u.buffer); objs[d.i] = a; return a; }
      case 'A': { const a = new Array(d.e.length); objs[d.i] = a; for (let k = 0; k < d.e.length; k++) a[k] = dec(d.e[k]); return a; }
      case 'M': { const m = new Map(); objs[d.i] = m; for (const [k, x] of d.e) { const key = dec(k); m.set(key, dec(x)); } return m; }
      case 'S': { const s = new Set(); objs[d.i] = s; for (const x of d.e) s.add(dec(x)); return s; }
      case 'O': { const o = {}; objs[d.i] = o; for (const k of Object.keys(d.o)) o[k] = dec(d.o[k]); return o; }
    }
    throw new Error('Bad save data');
  }
  return dec(data);
}

// Returns the save as a JSON string. extra = anything small that the page wants back (camera, speed, seed text).
function serializeGame(state, extra) {
  const keep = { effects: state.effects, wrecks: state.wrecks, fades: state.fades }; // render-only, time stamps of the old page are meaningless
  state.effects = []; state.wrecks = []; state.fades = [];
  try {
    return JSON.stringify({ game: 'banner-and-creed', version: SAVE_VERSION, extra: extra || {}, corpsId: typeof corpsId === 'number' ? corpsId : 1, state: encodeGraph(state) });
  } finally { Object.assign(state, keep); }
}

// Returns { state, extra }. The caller must build `world` from extra.seedText first and then call finishLoadedState.
function deserializeGame(text) {
  const data = JSON.parse(text);
  if (!data || data.game !== 'banner-and-creed') throw new Error('This is not a Banner & Creed save');
  if (data.version !== SAVE_VERSION) throw new Error('This save has another version (' + data.version + ')');
  const state = decodeGraph(data.state);
  if (typeof corpsId === 'number') corpsId = Math.max(corpsId, data.corpsId || 1, ...state.corps.map(c => c.id + 1));
  return { state, extra: data.extra || {} };
}

// What cannot be stored is made again: the beachhead camps' `army` alias and the flag pictures
function finishLoadedState(state, land = typeof world !== 'undefined' ? world : null) { // land: the world made from the seed; what has grown or dried up since is laid over it
  if (land && typeof Forest !== 'undefined') Forest.lay(land, state);
  if (land && typeof rebuildBridges !== 'undefined') rebuildBridges(land, state);
  for (const b of state.landings || []) if (b.barracks) {
    Object.defineProperty(b, 'army', { get() { return this.troops; }, set(v) { this.troops = v; }, enumerable: true, configurable: true });
  }
  if (land && typeof landStyle !== 'undefined') for (const c of [...state.cities, ...(state.villages || []), ...(state.remains || [])]) {
    if (c.landStyle && state.styled) continue; const q = landStyle(land, c.x, c.y, c.footprint || c.ground, c.dock), harsh = (k) => k === 'snow' || k === 'desert'; if (!c.landStyle || (q !== c.landStyle && (harsh(q) || harsh(c.landStyle)))) c.landStyle = q;
  } // (saves from before it was noted, or from when villages in the snow were built like the green country beside them: put right once)
  state.styled = true;
  if (land && typeof riverLink !== 'undefined') state.ships = state.ships.filter(s => !s.river || (s.path && s.path.every((i, k) => !k || riverLink(land, s.path[k - 1], i)))); // (older saves: barges whose way led over land)
  for (const n of state.nations) if (n && n.flag) {
    n.canvas = makeFlagCanvas(n.flag);
    n.url = n.canvas ? n.canvas.toDataURL() : '';
  }
  state.effects = state.effects || []; state.wrecks = state.wrecks || []; state.fades = state.fades || []; state.villages = state.villages || [];
  return state;
}
