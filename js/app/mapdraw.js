// ---------- MapDraw: the map editor (UI only) ----------
// "Edit map" opens it. Two modes: `edit` = the map of the present world: what is painted is a layer of changes over it (all else stays EDIT_KEEP, `under` = what is there), and
// the nations may be placed anew; `draw` = a new map from nothing. Each mode has its own work (`work`). The drawing is a sketch (js/world/sketch.js): 128 x 128 cells of sea and kinds of land. "Create world" hands it to `newWorld` (main.js),
// which makes the full world from it. The drawing is kept while the page is open, so one can go back, change it and create it again.
const MapDraw = (() => {
  const S = SKETCH_SIZE, el = (id) => document.getElementById(id), root = el('mapdraw'), cv = el('drawCanvas'), c = cv.getContext('2d'), img = c.createImageData(S, S), px = new Uint32Array(img.data.buffer);
  const LOOK = [ // order of the brushes: kind, colour, second colour of its pattern, text
    [SKETCH.LAND, 0xb9c48a, 0xa3b478, 'd_land'], [SKETCH.GRASS, 0x8fd04f, 0x84c445, 'd_grass'], [SKETCH.FOREST, 0x3d7a34, 0x2f682b, 'd_forest'], [SKETCH.DESERT, 0xe2b765, 0xd6a955, 'd_desert'],
    [SKETCH.SNOW, 0xe2ebf2, 0xa9c4c6, 'd_snow'], [SKETCH.SNOW_BARE, 0xfafcff, 0xf0f5fa, 'd_snowbare'], [SKETCH.SNOW_WOOD, 0xb4cdc6, 0x7ea59a, 'd_snowwood'], [SKETCH.MOUNTAIN, 0x8d8b88, 0x73716f, 'd_mountain'], [SKETCH.SEA, 0x2c6394, 0x2c6394, 'd_sea'], [EDIT_KEEP, 0x6b6353, 0xc9b98a, 'd_keep']];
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
  // The nations: how many there are, and flags on the map for those whose start is chosen. Flags beyond the number are kept, but do not show
  const PIN_GAP = START_GAP / 2, layer = el('drawPins'), slider = el('drawCount'); let count = NATION_COUNT, pins = [], placing = false, held = null, said = '';
  const starts = () => (count === NATION_COUNT && !pins.length ? null : { count, at: pins.slice(0, count) }), spot = (i) => [i % S + 0.5, Math.floor(i / S) + 0.5];
  const kindAt = (i) => (sk[i] === EDIT_KEEP ? under[i] : sk[i]), whole = () => sk.map((v, i) => kindAt(i));
  const room = (i, but = -1) => !kindAt(i) ? 'drawPlaceSea' : pins.slice(0, count).some((q, k) => k !== but && Math.hypot(spot(q)[0] - spot(i)[0], spot(q)[1] - spot(i)[1]) < PIN_GAP) ? 'drawPlaceNear' : ''; // why not here?
  const cellAt = (p) => clamp(Math.floor(p[1]), 0, S - 1) * S + clamp(Math.floor(p[0]), 0, S - 1);
  function flags() {
    layer.innerHTML = pins.slice(0, count).map((i, k) => { const [x, y] = spot(i); return `<b class="${kindAt(i) ? '' : 'wet'}${held && held.k === k ? ' held' : ''}" style="left:${x / S * 100}%;top:${y / S * 100}%"><i></i>${k + 1}</b>`; }).join('');
    slider.value = String(count); el('drawCountN').textContent = String(count); el('drawPlace').setAttribute('aria-pressed', String(placing)); el('drawPlaceAuto').disabled = !pins.length; cv.classList.toggle('placing', placing);
  }
  function takePin(p, id, touch) { // a flag is picked up, or a new one is put down (and can be moved on at once)
    pins.length = Math.min(pins.length, count); said = ''; const u = cv.getBoundingClientRect().width / S, more = touch ? 6 : 0; let k = -1, bd = 1e9; pins.forEach((q, n) => { const [x, y] = spot(q), dx = (p[0] - x) * u, dy = (p[1] - y) * u, d = Math.hypot(dx - 8, dy + 14); if (dx > -6 - more && dx < 24 + more && dy > -28 - more && dy < 6 + more && d < bd) { bd = d; k = n; } }); /* (the flag as it is on the screen) */ const i = cellAt(p);
    if (k < 0) { said = pins.length >= MAX_NATIONS ? 'drawPlaceMax' : room(i); if (said) return; remember(); pins.push(i); count = Math.max(count, pins.length); held = { k: pins.length - 1, id, fresh: true }; }
    else held = { k, id, from: p, was: pins[k] };
  }
  function movePin(p) { if (held.from && !held.moved && Math.hypot(p[0] - held.from[0], p[1] - held.from[1]) < 1.5) return; if (!held.moved && !held.fresh) remember(); held.moved = true; const i = cellAt(p); said = room(i, held.k); if (!said) pins[held.k] = i; }
  function dropPin(off) { if (off && !held.moved && !held.fresh) { remember(); pins.splice(held.k, 1); } held = null; said = ''; show(); } // (a click on a flag takes it away)
  const blank = (mode) => ({ sk: new Uint8Array(S * S).fill(mode === 'edit' ? EDIT_KEEP : 0), pins: [], count: NATION_COUNT, undo: [], touched: false });
  let sk = new Uint8Array(S * S), kind = SKETCH.LAND, fill = false, last = null, wasPaused = false, touched = false, undo = [], mode = 'draw', under = sk, rivers = null, seen = null; const work = { edit: blank('edit'), draw: blank('draw') };
  function turnTo(m) { work[mode] = { sk, pins, count, undo, touched }; mode = m; ({ sk, pins, count, undo, touched } = work[m]); if (m === 'draw' && kind === EDIT_KEEP) kind = SKETCH.LAND; said = ''; placing = false; }
  function take() { // the present world into the editor, if it is another one than last time
    if (seen === world) return; seen = world; const st = currentStarts ? { count: currentStarts.count, pins: currentStarts.at.slice() } : {}, mine = mode === 'edit'; under = world.plain || sketchOf(world, null, true);
    rivers = new Uint8Array(S * S); const k = S / world.size; for (const i of world.riverList) rivers[Math.floor(Math.floor(i / world.size) * k) * S + Math.floor((i % world.size) * k)] = 1;
    work.edit = { ...blank('edit'), ...st, ...(currentEdit ? { sk: currentEdit.slice() } : {}) }; if (mine) ({ sk, pins, count, undo, touched } = work.edit);
    if (currentSketch && !currentEdit && !(mine ? work.draw.touched : touched)) { work.draw = { ...blank('draw'), ...st, sk: currentSketch.slice() }; if (!mine) ({ sk, pins, count, undo, touched } = work.draw); }
  }
  function show() {
    for (let i = 0; i < sk.length; i++) { const x = i % S, y = (i / S) | 0; px[i] = sk[i] === EDIT_KEEP && rivers[i] && under[i] ? tone[0][0] : tone[kindAt(i)][(x * 7 + y * 13 + ((x * y) & 5)) % 5 === 0 ? 1 : 0]; } c.putImageData(img, 0, 0); mark();
    flags(); const land = sketchLand(whole()), few = land < SKETCH_MIN_LAND, crowded = land * MAP_SIZE * MAP_SIZE < count * 220; el('drawMake').disabled = few; el('drawUndo').disabled = !undo.length; el('drawNote').textContent = t(said || (few && touched ? 'drawFew' : crowded && touched ? 'drawCrowded' : placing ? 'drawPlaceNote' : mode === 'edit' ? 'drawEditNote' : 'drawNote'));
    for (const m of ['edit', 'draw']) el(m === 'edit' ? 'drawWorld' : 'drawNew').setAttribute('aria-pressed', String(mode === m));
  }
  function remember() { undo.push({ sk: sk.slice(), pins: pins.slice(), count }); if (undo.length > 40) undo.shift(); touched = true; }
  const radius = () => Number(el('drawSize').value) / 2;
  function cells(x, y, fn) { const r = radius(), is = SHAPES[shape]; for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(S - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(S - 1, x + r); i++) if (is((i + 0.5 - x) / r, (j + 0.5 - y) / r, r, i, j)) fn(j * S + i); }
  function dab(x, y) { dabs++; spin += 0.35; cells(x, y, put); }
  function put(i) { sk[i] = mode === 'edit' && kind === under[i] ? EDIT_KEEP : kind; } // (painting a place as it is already changes nothing)
  function mark() { // the outline of the brush under the mouse
    if (!hover || fill || placing) return; const on = new Set(); if (shape === 'spray') { shape = 'round'; cells(...hover, i => on.add(i)); shape = 'spray'; } else cells(...hover, i => on.add(i));
    c.fillStyle = 'rgba(20,16,10,.55)'; for (const i of on) { const x = i % S; if (!on.has(i - S) || !on.has(i + S) || x === 0 || x === S - 1 || !on.has(i - 1) || !on.has(i + 1)) c.fillRect(x, (i / S) | 0, 1, 1); }
  }
  function line(a, b) { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(0.5, radius() * (['flat', 'upright', 'slant'].includes(shape) ? 0.15 : 0.5)))); for (let k = 0; k <= n; k++) dab(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); }
  function pour(x, y) { // everything of one kind that hangs together
    x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= S || y >= S) return; const was = whole(), old = sk.slice(), same = kind === EDIT_KEEP ? (j) => old[j] !== EDIT_KEEP : (j) => was[j] === was[y * S + x]; if (!same(y * S + x) || was[y * S + x] === kind) return; const todo = [y * S + x], done = new Uint8Array(S * S); done[todo[0]] = 1; /* ("as it was": a whole changed place) */
    while (todo.length) { const i = todo.pop(), u = i % S; put(i); for (const j of [u > 0 ? i - 1 : -1, u < S - 1 ? i + 1 : -1, i - S, i + S]) if (j >= 0 && j < sk.length && !done[j] && same(j)) { done[j] = 1; todo.push(j); } }
  }
  const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * S, (e.clientY - r.top) / r.height * S]; };
  cv.addEventListener('pointerdown', e => {
    if (e.button || last || held) return; e.preventDefault(); const p = at(e); if (placing) { takePin(p, e.pointerId, e.pointerType === 'touch'); if (held) try { cv.setPointerCapture(e.pointerId); } catch (err) { /* (gone already) */ } show(); return; } remember(); if (fill) { pour(...p); show(); return; }
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* (the pointer is gone already) */ } last = { id: e.pointerId, p }; dab(...p); show();
  });
  cv.addEventListener('pointerleave', () => { hover = null; if (!root.hidden) show(); });
  cv.addEventListener('pointermove', e => {
    hover = e.pointerType === 'touch' ? null : at(e); if (held) { if (e.pointerId === held.id) { movePin(at(e)); show(); } return; } if (placing) return; if (!last) { show(); return; } if (!last || e.pointerId !== last.id) return; for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) { const p = at(q); line(last.p, p); last.p = p; } show();
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(n, e => { if (held && e.pointerId === held.id) dropPin(n === 'pointerup'); if (last && e.pointerId === last.id) last = null; });
  function brushes() {
    el('drawBrushes').innerHTML = LOOK.filter(q => mode === 'edit' || q[0] !== EDIT_KEEP).map(([k, a, b, key]) => `<button type="button" data-kind="${k}" aria-pressed="${k === kind && !placing}"><i style="background:#${a.toString(16).padStart(6, '0')};box-shadow:inset -3px -3px 0 #${b.toString(16).padStart(6, '0')}"></i>${t(key)}</button>`).join('');
    el('drawShapes').innerHTML = Object.keys(SHAPES).map(k => `<button type="button" data-shape="${k}" aria-pressed="${k === shape && !placing}" title="${t('b_' + k)}" aria-label="${t('b_' + k)}"><svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${ICONS[k]}</svg></button>`).join('');
    el('drawFill').setAttribute('aria-pressed', String(fill && !placing));
  }
  el('drawBrushes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { kind = Number(b.dataset.kind); placing = false; said = ''; brushes(); show(); el('drawBrushes').querySelector(`[data-kind="${kind}"]`).focus(); } });
  el('drawShapes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { shape = b.dataset.shape; fill = placing = false; said = ''; brushes(); show(); el('drawShapes').querySelector(`[data-shape="${shape}"]`).focus(); } });
  el('drawFill').addEventListener('click', () => { fill = placing || !fill; placing = false; said = ''; brushes(); show(); });
  slider.max = String(MAX_NATIONS); slider.addEventListener('input', () => { count = Number(slider.value); said = ''; touched = true; show(); });
  el('drawPlace').addEventListener('click', () => { placing = !placing; said = ''; brushes(); show(); });
  el('drawPlaceAuto').addEventListener('click', () => { remember(); pins = []; said = ''; show(); });
  const back = () => { if (undo.length && !last && !held) { const u = undo.pop(); sk = u.sk; pins = u.pins; count = u.count; said = ''; show(); } };
  el('drawUndo').addEventListener('click', back);
  el('drawClear').addEventListener('click', () => { remember(); sk = blank(mode).sk; pins = []; show(); });
  for (const [id, m] of [['drawWorld', 'edit'], ['drawNew', 'draw']]) el(id).addEventListener('click', () => { if (mode !== m) turnTo(m); brushes(); show(); });
  el('drawMake').addEventListener('click', () => { if (sketchLand(whole()) < SKETCH_MIN_LAND) return; close(); if (mode === 'draw') newWorld('', sk.slice(), starts()); else newWorld(currentSeedText, currentSketch, starts(), currentGen, sk.some(v => v !== EDIT_KEEP) ? sk.slice() : null); });
  el('drawClose').addEventListener('click', () => close());
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
  function open() { take(); if (mode !== 'edit') turnTo('edit'); said = ''; placing = false; wasPaused = paused; setPaused(true); root.hidden = false; brushes(); show(); }
  function close() { if (root.hidden) return; root.hidden = true; last = held = null; setPaused(wasPaused); }
  function key(e) { // true when the window has dealt with the key
    if (root.hidden) return false; if (e.key === 'Escape') close(); else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); back(); } return true;
  }
  el('drawMap').addEventListener('click', open);
  return { open, close, key };
})();
