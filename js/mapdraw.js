// ---------- MapDraw: the window in which the player draws a map (UI only) ----------
// "Draw map" opens it. The drawing is a sketch (js/sketch.js): 128 x 128 cells of sea and kinds of land. "Create world" hands it to `newWorld` (main.js),
// which makes the full world from it. The drawing is kept while the page is open, so one can go back, change it and create it again.
const MapDraw = (() => {
  const S = SKETCH_SIZE, el = (id) => document.getElementById(id), root = el('mapdraw'), cv = el('drawCanvas'), c = cv.getContext('2d'), img = c.createImageData(S, S), px = new Uint32Array(img.data.buffer);
  const LOOK = [ // order of the brushes: kind, colour, second colour of its pattern, text
    [SKETCH.LAND, 0xb9c48a, 0xa3b478, 'd_land'], [SKETCH.GRASS, 0x8fd04f, 0x84c445, 'd_grass'], [SKETCH.FOREST, 0x3d7a34, 0x2f682b, 'd_forest'], [SKETCH.DESERT, 0xe2b765, 0xd6a955, 'd_desert'],
    [SKETCH.SNOW, 0xe2ebf2, 0xa9c4c6, 'd_snow'], [SKETCH.SNOW_BARE, 0xfafcff, 0xf0f5fa, 'd_snowbare'], [SKETCH.SNOW_WOOD, 0xb4cdc6, 0x7ea59a, 'd_snowwood'], [SKETCH.MOUNTAIN, 0x8d8b88, 0x73716f, 'd_mountain'], [SKETCH.SEA, 0x2c6394, 0x2c6394, 'd_sea']];
  const abgr = (v) => (0xff000000 | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0, tone = []; for (const [k, a, b] of LOOK) tone[k] = [abgr(a), abgr(b)];
  // Shapes of the brush: name -> is the cell (i, j) under it? u, v = its place from the middle of the brush, -1 to 1; r = half its size in cells
  const dice = (i, j, s) => (hash(i * 7919 + j * 104729 + s * 31) & 1023) / 1023;
  const SHAPES = {
    round: (u, v) => u * u + v * v <= 1, square: (u, v) => Math.abs(u) <= 0.9 && Math.abs(v) <= 0.9, diamond: (u, v) => Math.abs(u) + Math.abs(v) <= 1.1,
    flat: (u, v, r) => Math.abs(u) <= 1 && Math.abs(v) <= Math.max(0.28, 0.6 / r), upright: (u, v, r) => Math.abs(v) <= 1 && Math.abs(u) <= Math.max(0.28, 0.6 / r), slant: (u, v, r) => Math.abs(u + v) <= Math.max(0.36, 0.8 / r) && Math.abs(u - v) <= 1.5,
    ragged: (u, v, r, i, j) => { const a = Math.atan2(v, u); return Math.hypot(u, v) <= 0.74 + 0.16 * Math.sin(a * 3 + spin) + 0.1 * Math.sin(a * 7 - spin * 2) + (dice(i, j, 1) - 0.5) * 0.2; },
    spray: (u, v, r, i, j) => u * u + v * v <= 1 && dice(i, j, dabs) < 0.1 * (1.25 - Math.hypot(u, v)),
  };
  const ICONS = { round: '<path d="M5 2h6v1h2v2h1v6h-1v2h-2v1H5v-1H3v-2H2V5h1V3h2z"/>', square: '<path d="M2 2h12v12H2z"/>', diamond: '<path d="M7 1h2v2h2v2h2v2h2v2h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1V7h2V5h2V3h2z"/>', flat: '<path d="M1 6h14v4H1z"/>', upright: '<path d="M6 1h4v14H6z"/>', slant: '<path d="M11 1h4v4h-2v2h-2v2H9v2H7v2H5v2H1v-4h2V9h2V7h2V5h2V3h2z"/>', ragged: '<path d="M4 2h3v1h3V2h2v2h2v3h-1v3h2v2h-3v2H9v-1H6v1H3v-3H1V8h2V5h1z"/>', spray: '<path d="M7 2h2v2H7zM3 4h2v2H3zM11 4h2v2h-2zM6 7h1v1H6zM9 6h1v2H9zM2 9h2v1H2zM7 10h2v2H7zM12 9h2v2h-2zM4 12h2v2H4zM10 13h2v1h-2z"/>' };
  let shape = 'round', dabs = 0, spin = 0, hover = null;
  let sk = new Uint8Array(S * S), kind = SKETCH.LAND, fill = false, last = null, wasPaused = false, touched = false; const undo = [];
  function show() {
    for (let i = 0; i < sk.length; i++) { const x = i % S, y = (i / S) | 0; px[i] = tone[sk[i]][(x * 7 + y * 13 + ((x * y) & 5)) % 5 === 0 ? 1 : 0]; } c.putImageData(img, 0, 0); mark();
    const few = sketchLand(sk) < SKETCH_MIN_LAND; el('drawMake').disabled = few; el('drawUndo').disabled = !undo.length; el('drawNote').textContent = t(few && touched ? 'drawFew' : 'drawNote');
  }
  function remember() { undo.push(sk.slice()); if (undo.length > 40) undo.shift(); touched = true; }
  const radius = () => Number(el('drawSize').value) / 2;
  function cells(x, y, fn) { const r = radius(), is = SHAPES[shape]; for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(S - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(S - 1, x + r); i++) if (is((i + 0.5 - x) / r, (j + 0.5 - y) / r, r, i, j)) fn(j * S + i); }
  function dab(x, y) { dabs++; spin += 0.35; cells(x, y, i => { sk[i] = kind; }); }
  function mark() { // the outline of the brush under the mouse
    if (!hover || fill) return; const on = new Set(); if (shape === 'spray') { shape = 'round'; cells(...hover, i => on.add(i)); shape = 'spray'; } else cells(...hover, i => on.add(i));
    c.fillStyle = 'rgba(20,16,10,.55)'; for (const i of on) { const x = i % S; if (!on.has(i - S) || !on.has(i + S) || x === 0 || x === S - 1 || !on.has(i - 1) || !on.has(i + 1)) c.fillRect(x, (i / S) | 0, 1, 1); }
  }
  function line(a, b) { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(0.5, radius() * (['flat', 'upright', 'slant'].includes(shape) ? 0.15 : 0.5)))); for (let k = 0; k <= n; k++) dab(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); }
  function pour(x, y) { // everything of one kind that hangs together
    x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= S || y >= S) return; const from = sk[y * S + x]; if (from === kind) return; const todo = [y * S + x]; sk[todo[0]] = kind;
    while (todo.length) { const i = todo.pop(), u = i % S; for (const j of [u > 0 ? i - 1 : -1, u < S - 1 ? i + 1 : -1, i - S, i + S]) if (j >= 0 && j < sk.length && sk[j] === from) { sk[j] = kind; todo.push(j); } }
  }
  const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * S, (e.clientY - r.top) / r.height * S]; };
  cv.addEventListener('pointerdown', e => {
    if (e.button || last) return; e.preventDefault(); const p = at(e); remember(); if (fill) { pour(...p); show(); return; }
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* (the pointer is gone already) */ } last = { id: e.pointerId, p }; dab(...p); show();
  });
  cv.addEventListener('pointerleave', () => { hover = null; if (!root.hidden) show(); });
  cv.addEventListener('pointermove', e => {
    hover = e.pointerType === 'touch' ? null : at(e); if (!last) { show(); return; } if (!last || e.pointerId !== last.id) return; for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) { const p = at(q); line(last.p, p); last.p = p; } show();
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(n, e => { if (last && e.pointerId === last.id) last = null; });
  function brushes() {
    el('drawBrushes').innerHTML = LOOK.map(([k, a, b, key]) => `<button type="button" data-kind="${k}" aria-pressed="${k === kind}"><i style="background:#${a.toString(16).padStart(6, '0')};box-shadow:inset -3px -3px 0 #${b.toString(16).padStart(6, '0')}"></i>${t(key)}</button>`).join('');
    el('drawShapes').innerHTML = Object.keys(SHAPES).map(k => `<button type="button" data-shape="${k}" aria-pressed="${k === shape}" title="${t('b_' + k)}" aria-label="${t('b_' + k)}"><svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${ICONS[k]}</svg></button>`).join('');
    el('drawFill').setAttribute('aria-pressed', String(fill));
  }
  el('drawBrushes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { kind = Number(b.dataset.kind); brushes(); el('drawBrushes').querySelector(`[data-kind="${kind}"]`).focus(); } });
  el('drawShapes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { shape = b.dataset.shape; fill = false; brushes(); el('drawShapes').querySelector(`[data-shape="${shape}"]`).focus(); } });
  el('drawFill').addEventListener('click', () => { fill = !fill; brushes(); });
  const back = () => { if (undo.length && !last) { sk = undo.pop(); show(); } };
  el('drawUndo').addEventListener('click', back);
  el('drawClear').addEventListener('click', () => { remember(); sk = new Uint8Array(S * S); show(); });
  el('drawWorld').addEventListener('click', () => { remember(); sk = sketchOf(world, (x, y) => TownGround.taiga(x, y)); show(); });
  el('drawMake').addEventListener('click', () => { if (sketchLand(sk) < SKETCH_MIN_LAND) return; close(); newWorld('', sk.slice()); });
  el('drawClose').addEventListener('click', () => close());
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
  function open() { if (currentSketch && !touched) sk = currentSketch.slice(); wasPaused = paused; setPaused(true); root.hidden = false; brushes(); show(); }
  function close() { if (root.hidden) return; root.hidden = true; last = null; setPaused(wasPaused); }
  function key(e) { // true when the window has dealt with the key
    if (root.hidden) return false; if (e.key === 'Escape') close(); else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); back(); } return true;
  }
  el('drawMap').addEventListener('click', open);
  return { open, close, key };
})();
