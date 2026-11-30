const MAP_SIZE = 256;
const TICK_MS = 100; // 1 tick = 1 year
const MAX_SCALE = 48;

// Three levels of detail by zoom:
// 1 far  - big 4x4 blocks: terrain, borders, one marker per city, flags
// 2 mid  - finer blocks / single tiles, rivers, cities as simple dots over a tinted footprint
// 3 near - every tile as a textured block (cliff faces on mountains), pixel trees, houses, harbors, ship sprites
const LOD_NAMES = ['far', 'mid', 'near'];
const lodOf = (s) => (s < 1.6 ? 1 : s < 5 ? 2 : 3);
let lastLod = 0;

const COLORS = {
  [T.DEEP]: '#1f4e79', [T.SHALLOW]: '#3a7ca5', [T.BEACH]: '#e3d5a1', [T.PLAIN]: '#9cc45f',
  [T.FOREST]: '#4a7f3a', [T.DESERT]: '#d9b868', [T.MOUNTAIN]: '#8a8a85', [T.SNOW]: '#f1f4f6',
};

function mixColor(a, b, t) {
  const parse = h => [1, 3, 5].map(k => parseInt(h.substr(k, 2), 16));
  const A = parse(a), B = parse(b);
  return 'rgb(' + A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(',') + ')';
}
// Forest ground gets darker where trees are denser
const FOREST_SHADE = Array.from({ length: 8 }, (_, k) => mixColor('#76a850', '#2c6430', k / 7));

// Mountains: brighter with height, snow-covered near the top
let mtnLo = 0.7, mtnHi = 1;
const MTN_SHADE = Array.from({ length: 16 }, (_, k) => k < 11
  ? mixColor('#4f4b46', '#9a968c', k / 10) : mixColor('#9a968c', '#f4f6f8', (k - 10) / 5));
const mtnIdx = (i) => Math.max(0, Math.min(15, Math.floor((world.height[i] - mtnLo) / (mtnHi - mtnLo) * 15.99)));

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const stage = document.getElementById('stage');
const infoEl = document.getElementById('info');
const legendEl = document.getElementById('legend');

let world = null, state = null, timer = null;
let paused = false, viewMode = 'nation', selected = -1;
const cam = { x: MAP_SIZE / 2, y: MAP_SIZE / 2, scale: 5 }; // x,y = tile at screen center, scale = pixels per tile

// clamp() comes from map.js
const minScale = () => Math.min(canvas.width, canvas.height) / MAP_SIZE;

function resize() {
  canvas.width = stage.clientWidth;
  // fill the visible window below the controls so the bottom of the map frame is never cut off
  const top = stage.getBoundingClientRect().top + window.scrollY;
  canvas.height = Math.max(360, Math.min(1000, window.innerHeight - top - 20));
  canvas.style.height = canvas.height + 'px';
  cam.scale = clamp(cam.scale, minScale(), MAX_SCALE);
}

function seedFrom(text) {
  if (/^\d+$/.test(text)) return parseInt(text, 10) >>> 0;
  let h = 2166136261;
  for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---- drawing helpers ----
function tri(cx, topY, halfW, h) {
  ctx.beginPath(); ctx.moveTo(cx, topY); ctx.lineTo(cx + halfW, topY + h); ctx.lineTo(cx - halfW, topY + h); ctx.closePath(); ctx.fill();
}
function tree(cx, cy, r) {
  ctx.fillStyle = '#6b4a2b'; ctx.fillRect(cx - r * 0.15, cy, r * 0.3, r * 0.6);
  ctx.fillStyle = '#2c5a24'; tri(cx, cy - r, r * 0.8, r * 1.2);
}
function drawDetail(t, px, py, s, i) {
  if (t === T.FOREST) {
    // pixel trees at random spots; denser forest = more trees
    const d = world.dens[i], n = 1 + (d >> 6), ts = Math.max(2, Math.round(s * 0.32));
    let h = (i * 2654435761) >>> 0;
    for (let k = 0; k < n; k++) {
      h = (Math.imul(h, 1103515245) + 12345) >>> 0;
      const fx = ((h >>> 8) & 255) / 255, fy = ((h >>> 16) & 255) / 255;
      const x = px + fx * (s - ts), y = py + fy * (s - ts * 1.4);
      ctx.fillStyle = '#5a3d22'; ctx.fillRect(x + ts * 0.4, y + ts, Math.max(1, ts * 0.2), ts * 0.4);
      ctx.fillStyle = d > 150 ? '#1b4a1f' : '#2f6b2a'; ctx.fillRect(x, y, ts, ts);
      ctx.fillStyle = '#3d8a35'; ctx.fillRect(x, y, ts, Math.max(1, ts * 0.3));
    }
  }
}

// Minecraft-style look for the nearest zoom: faint per-block texture, and cliff faces on mountains
// where the ground steps down to the south
function blockLook(t, i, px, py, s, size) {
  const h = Math.imul(i, 2654435761) >>> 24;
  ctx.fillStyle = h & 1 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
  ctx.fillRect(px, py, s, s);
  if (t === T.MOUNTAIN || t === T.SNOW) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(px, py, s, Math.max(1, s * 0.08)); // lit top edge
    if (((i / size) | 0) + 1 < size) {
      const d = Math.floor(world.height[i] * 24) - Math.floor(world.height[i + size] * 24);
      if (d > 0) { const f = 0.22 * Math.min(2, d); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(px, py + s * (1 - f), s, s * f); }
    }
  }
}

// Rivers are one tile wide at every zoom, so they look thin when zoomed out
function drawRivers() {
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size, w = Math.max(1, s);
  ctx.fillStyle = COLORS[T.SHALLOW];
  for (const i of world.riverList) {
    const px = ((i % size) - cam.x) * s + W / 2, py = (((i / size) | 0) - cam.y) * s + H / 2;
    if (px < -w || py < -w || px > W || py > H) continue;
    ctx.fillRect(px, py, w + 0.5, w + 0.5);
  }
}

function draw() {
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size;
  ctx.fillStyle = '#0f1316'; ctx.fillRect(0, 0, W, H);

  // Level of detail: zoomed out = big chunky blocks, zoomed in = single tiles with icons
  const lod = lodOf(s), step = lod === 1 ? 4 : s < 3 ? 2 : 1, bs = step * s, half = step >> 1, bt = bs < 5 ? 1 : 2;
  if (lod !== lastLod) { lastLod = lod; document.getElementById('lod').textContent = `LOD ${lod}/3 (${LOD_NAMES[lod - 1]})`; }
  const x0 = Math.max(0, Math.floor(cam.x - W / 2 / s)), x1 = Math.min(size, Math.ceil(cam.x + W / 2 / s));
  const y0 = Math.max(0, Math.floor(cam.y - H / 2 / s)), y1 = Math.min(size, Math.ceil(cam.y + H / 2 / s));
  const at = (x, y) => Math.min(size - 1, y) * size + Math.min(size - 1, x);

  for (let y = y0 - (y0 % step); y < y1; y += step) {
    for (let x = x0 - (x0 % step); x < x1; x += step) {
      const i = at(x + half, y + half);
      const t = world.tiles[(i / size) | 0][i % size];
      const px = (x - cam.x) * s + W / 2, py = (y - cam.y) * s + H / 2;
      ctx.fillStyle = t === T.FOREST ? FOREST_SHADE[world.dens[i] >> 5] : t === T.MOUNTAIN ? MTN_SHADE[mtnIdx(i)] : COLORS[t];
      ctx.fillRect(px, py, bs + 1, bs + 1);

      const id = viewMode === 'nation' ? state.owner[i] : state.religion[i];
      if (id >= 0) {
        ctx.globalAlpha = lod === 3 ? 0.3 : 0.45; // lighter tint when zoomed in so block detail stays visible
        ctx.fillStyle = viewMode === 'nation' ? state.nations[id].color : state.religions[id].color;
        ctx.fillRect(px, py, bs + 1, bs + 1);
        ctx.globalAlpha = 1;
      }

      // block texture and trees are drawn over the territory tint so they stay visible
      if (lod === 3) { blockLook(t, i, px, py, s, size); drawDetail(t, px, py, s, i); }

      // Borders between different owners
      const o = state.owner[i];
      if (x + step < size) {
        const or = state.owner[at(x + step + half, y + half)];
        if (or !== o && (o >= 0 || or >= 0)) { const w = o >= 0 && or >= 0 && state.wars.has(pairKey(o, or)); ctx.fillStyle = w ? '#ff2a2a' : '#111'; ctx.fillRect(px + bs - bt, py, bt, bs); }
      }
      if (y + step < size) {
        const ob = state.owner[at(x + half, y + step + half)];
        if (ob !== o && (o >= 0 || ob >= 0)) { const w = o >= 0 && ob >= 0 && state.wars.has(pairKey(o, ob)); ctx.fillStyle = w ? '#ff2a2a' : '#111'; ctx.fillRect(px, py + bs - bt, bs, bt); }
      }
    }
  }
  drawRivers(); drawCities(); drawShips(); drawLabels();
}

// Cities occupy a terrain-shaped footprint. far: one marker sized by the city; mid: simple dots over a tinted
// footprint; near: houses, castle/hall and harbor pier.
const ROOFS = ['#a4472f', '#8f3b2a', '#b5653a', '#7a4a3a'];
function drawCities() {
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size, lod = lodOf(s);
  const tileX = (i) => ((i % size) - cam.x) * s + W / 2, tileY = (i) => (((i / size) | 0) - cam.y) * s + H / 2;
  for (const c of state.cities) {
    const id = state.owner[c.y * size + c.x];
    if (id < 0) continue;
    const px = (c.x - cam.x) * s + W / 2, py = (c.y - cam.y) * s + H / 2, m = 14 * s + 40;
    if (px < -m || py < -m || px > W + m || py > H + m) continue;
    const col = state.nations[id].color;
    if (lod === 1) {
      const sz = Math.max(3, s * (1 + Math.sqrt(c.size) * 0.45) + (c.level >= 3 ? 1 : 0)), cx = px + s / 2, cy = py + s / 2;
      ctx.fillStyle = '#000'; ctx.fillRect(cx - sz / 2 - 1, cy - sz / 2 - 1, sz + 2, sz + 2);
      ctx.fillStyle = col; ctx.fillRect(cx - sz / 2, cy - sz / 2, sz, sz);
      continue;
    }
    ctx.fillStyle = 'rgba(110, 90, 60, 0.4)'; // built-up ground shows the city's shape
    for (let n = 1; n < c.size; n++) { const h = c.footprint[n]; ctx.fillRect(tileX(h), tileY(h), s + 0.5, s + 0.5); }
    if (lod === 2) {
      const d = Math.max(1.5, s * 0.55), o = (s - d) / 2, sz = Math.max(3, s * (c.level >= 3 ? 2 : 1.4));
      ctx.fillStyle = '#f1e6c8';
      for (let n = 1; n < c.size; n++) { const h = c.footprint[n]; ctx.fillRect(tileX(h) + o, tileY(h) + o, d, d); }
      ctx.fillStyle = '#000'; ctx.fillRect(px + s / 2 - sz / 2 - 1, py + s / 2 - sz / 2 - 1, sz + 2, sz + 2);
      ctx.fillStyle = col; ctx.fillRect(px + s / 2 - sz / 2, py + s / 2 - sz / 2, sz, sz);
      if (c.dock) { ctx.fillStyle = '#7a5230'; ctx.fillRect((c.dock.x - cam.x) * s + W / 2, (c.dock.y - cam.y) * s + H / 2, Math.max(2, s * 0.8), Math.max(2, s * 0.8)); }
      continue;
    }
    for (let n = 1; n < c.size; n++) {
      const h = c.footprint[n], hx = tileX(h), hy = tileY(h), k = ((h * 2654435761) >>> 0) & 3;
      const bw = s * (0.5 + k * 0.04);
      ctx.fillStyle = '#e6d9b8'; ctx.fillRect(hx + (s - bw) / 2, hy + s * 0.45, bw, s * 0.4);
      ctx.fillStyle = ROOFS[k]; tri(hx + s / 2, hy + s * 0.15, bw * 0.75, s * 0.32);
    }
    if (c.level >= 3) { // castle with a flag
      ctx.fillStyle = '#b9b2a3'; ctx.fillRect(px + s * 0.1, py + s * 0.3, s * 0.8, s * 0.65);
      for (let b = 0; b < 3; b++) ctx.fillRect(px + s * (0.1 + b * 0.3), py + s * 0.18, s * 0.2, s * 0.15);
      ctx.fillStyle = '#4b3320'; ctx.fillRect(px + s * 0.47, py - s * 0.35, Math.max(1, s * 0.06), s * 0.55);
      ctx.fillStyle = col; ctx.fillRect(px + s * 0.53, py - s * 0.35, s * 0.35, s * 0.22);
    } else {
      ctx.fillStyle = '#d9cfb8'; ctx.fillRect(px + s * 0.15, py + s * 0.4, s * 0.7, s * 0.55);
      ctx.fillStyle = '#a4472f'; tri(px + s * 0.5, py + s * 0.05, s * 0.5, s * 0.4);
      ctx.fillStyle = col; ctx.fillRect(px + s * 0.42, py + s * 0.62, s * 0.16, s * 0.33);
    }
    if (c.dock) { // harbor pier
      const dx = (c.dock.x - cam.x) * s + W / 2, dy = (c.dock.y - cam.y) * s + H / 2;
      ctx.fillStyle = '#7a5230'; ctx.fillRect(dx + s * 0.1, dy + s * 0.1, s * 0.8, s * 0.3); ctx.fillRect(dx + s * 0.4, dy + s * 0.1, s * 0.2, s * 0.8);
    }
  }
}

function drawShips() {
  const W = canvas.width, H = canvas.height, s = cam.scale;
  for (const sh of state.ships) {
    const px = (sh.x - cam.x) * s + W / 2, py = (sh.y - cam.y) * s + H / 2;
    if (px < -20 || py < -20 || px > W + 20 || py > H + 20) continue;
    const col = state.nations[sh.nation].color, trade = sh.kind === 'trade';
    if (lodOf(s) < 3) {
      if (trade) { ctx.fillStyle = col; ctx.fillRect(px - 2, py - 2, 4, 4); ctx.fillStyle = '#fff'; ctx.fillRect(px - 1, py - 1, 2, 2); }
      else {
        if (sh.mission) { ctx.fillStyle = '#fff'; ctx.fillRect(px - 4, py - 4, 9, 9); } // carrying settlers
        ctx.fillStyle = '#000'; ctx.fillRect(px - 2, py - 2, 5, 5); ctx.fillStyle = col; ctx.fillRect(px - 1, py - 1, 3, 3);
      }
      continue;
    }
    const w = Math.max(5, s * (trade ? 1.4 : 1.2)), cx = px + s / 2, base = py + s * 0.6;
    ctx.fillStyle = trade ? '#7a5230' : '#3b2a1a'; ctx.fillRect(cx - w / 2, base, w, Math.max(2, s * (trade ? 0.4 : 0.3)));
    ctx.fillStyle = trade ? '#d8b45a' : '#f5f0e1'; tri(cx, base - w * 0.9, w * 0.4, w * 0.9);
    ctx.fillStyle = col; ctx.fillRect(cx, base - w * 0.95, w * 0.3, Math.max(1, w * 0.14));
    if (trade) ctx.fillRect(cx - w / 2, base, w, Math.max(1, s * 0.1)); // nation-colored stripe
    if (sh.mission) { ctx.fillStyle = '#ffd9a0'; for (let k = 0; k < 3; k++) ctx.fillRect(cx - w * 0.3 + k * w * 0.25, base - Math.max(2, s * 0.2), Math.max(1.5, s * 0.12), Math.max(2, s * 0.2)); } // settlers on deck
  }
}

function drawLabels() {
  const W = canvas.width, H = canvas.height, s = cam.scale;
  const fs = clamp(s * 2.2, 10, 18);
  ctx.textAlign = 'center'; ctx.font = `bold ${fs}px sans-serif`; ctx.lineJoin = 'round';
  // every nation (or faith) gets a flag on each separate piece of its land, however small
  const groups = viewMode === 'nation' ? state.nations : state.religions;
  for (const g of groups) {
    if (viewMode === 'nation' && g.tiles === 0) continue;
    for (const sp of g.spots || []) {
      const px = (sp.x + 0.5 - cam.x) * s + W / 2, py = (sp.y + 0.5 - cam.y) * s + H / 2;
      if (px < -80 || py < -80 || px > W + 80 || py > H + 80) continue;
      const fw = clamp(s * 3, 20, 44), fh = fw * 0.66;
      ctx.drawImage(g.canvas, px - fw / 2, py - fh - 2, fw, fh);
      ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(g.name, px, py + fs);
      ctx.fillStyle = '#fff'; ctx.fillText(g.name, px, py + fs);
    }
  }
}

// ---- side panels ----
function updateLegend() {
  const sorted = state.nations.filter(n => n.tiles > 0).sort((a, b) => b.tiles - a.tiles);
  legendEl.innerHTML = sorted.map(n => {
    const r = state.religions[n.religion];
    return `<li><img class="flag" src="${n.url}" alt=""> ${n.name} <b>${n.tiles}</b>` +
           ` <img class="flag" src="${r.url}" alt=""> <span class="faith">${r.name}</span></li>`;
  }).join('');
  document.getElementById('year').textContent = 'Year ' + state.year;
  document.getElementById('crusade').textContent = state.crusade ? `Holy war: ${state.religions[state.crusade.faith].name} until year ${state.crusade.until}` : '';
}

// Population trend: average of the last 10 ticks compared with the 10 ticks before
function popTrend(n) {
  const h = n.popHist || [];
  if (h.length < 12) return '–';
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const change = (avg(h.slice(-10)) - avg(h.slice(-20, -10))) / avg(h.slice(-20, -10)) * 100;
  if (Math.abs(change) < 0.1) return '– stable';
  return (change > 0 ? '▲ +' : '▼ ') + change.toFixed(1) + '%';
}

function updateInfo() {
  if (selected < 0) { infoEl.innerHTML = '<i>Click a nation on the map</i>'; return; }
  const n = state.nations[selected], r = state.religions[n.religion];
  const top = n.res.map((c, k) => [k, c]).filter(([k, c]) => k && c)
    .sort((a, b) => b[1] * RES_VALUE[b[0]] - a[1] * RES_VALUE[a[0]]).slice(0, 4)
    .map(([k, c]) => `${RES_NAMES[k]} ${c}`).join(', ');
  infoEl.innerHTML =
    `<img class="flag big" src="${n.url}" alt=""><h3>${n.name}</h3>` +
    `<div>Faith: <img class="flag" src="${r.url}" alt=""> ${r.name}</div>` +
    `<div>Territory: ${n.tiles} tiles</div><div>Population: ${Math.round(n.pop * 100).toLocaleString()} ${popTrend(n)}</div>` +
    `<div>Army: ${n.army.toLocaleString()}</div><div>Treasury: ${Math.round(n.gold).toLocaleString()} gold</div>` +
    `<div>Main industry: ${n.industry}</div><div>Resources: ${top || 'none'}</div>` +
    cityLine() + rel('Allies', mine(state.alliances.keys())) + rel('At war', mine(state.wars)) + rel('Trade', mine(state.trades));
  function cityLine() {
    const mineC = state.cities.filter(c => state.owner[c.y * state.size + c.x] === n.id);
    const top = [...mineC].sort((a, b) => b.pop - a.pop).slice(0, 3).map(c => `${Math.round(c.pop).toLocaleString()} (${c.industry}, ${c.size} tiles)`).join('; ');
    return (top ? `<div>Top cities: ${top}</div>` : '') + `<div>Cities: ${mineC.length} (${mineC.filter(c => c.dock).length} ports), Ships: ${state.ships.filter(sh => sh.nation === n.id && sh.kind !== 'trade').length} war, ${state.ships.filter(sh => sh.nation === n.id && sh.kind === 'trade').length} merchant</div>`;
  }
  function rel(label, ids) { return `<div>${label}: ${ids.length ? ids.map(i => state.nations[i].name).join(', ') : 'none'}</div>`; }
  function mine(keys) { return [...keys].filter(k => pairIds(k).includes(n.id)).map(k => pairIds(k).find(i => i !== n.id)); }
}

// ---- event log text box (mirrors console.log) ----
let lastLine = null;
function updateLog() {
  const last = state.log[state.log.length - 1];
  if (last === lastLine) return;
  lastLine = last;
  const el = document.getElementById('log');
  el.textContent = state.log.slice(-80).join('\n');
  el.scrollTop = el.scrollHeight;
}

// ---- prediction bet: pick the nation with the most land 100 years from now ----
let bet = null, score = 0, betKey = '';
function updateBet() {
  const liveNations = state.nations.filter(n => n.tiles > 0);
  const key = liveNations.map(n => n.id).join(',');
  const sel = document.getElementById('betNation');
  if (key !== betKey) {
    const prev = sel.value;
    betKey = key;
    sel.innerHTML = liveNations.map(n => `<option value="${n.id}">${n.name}</option>`).join('');
    if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
  }
  if (bet && state.year >= bet.deadline) {
    const winner = [...liveNations].sort((a, b) => b.tiles - a.tiles)[0];
    const ok = winner.id === bet.id;
    if (ok) score++;
    logEvent(state, `Bet result: ${winner.name} is the largest nation. ${ok ? 'You win!' : 'You lose.'} Score: ${score}`);
    bet = null;
  }
  document.getElementById('betStatus').textContent =
    (bet ? `Bet on ${state.nations[bet.id].name} until year ${bet.deadline}. ` : '') + `Score ${score}`;
}

// ---- simulation loop ----
// speed < 1: one year per (100 / speed) ms; speed >= 1: `speed` years per 100 ms, drawn once
let speed = 1;
function restartTimer() {
  clearInterval(timer);
  const steps = speed > 1 ? speed : 1;
  timer = setInterval(() => tick(steps), speed < 1 ? TICK_MS / speed : TICK_MS);
}

function tick(steps = 1) {
  if (paused) return;
  for (let k = 0; k < steps; k++) {
    stepNations(world, state);
    stepEvents(world, state);
    stepCities(world, state);
  }
  draw(); updateLegend(); updateInfo(); updateLog(); updateBet();
}

function newWorld(seedText) {
  const text = (seedText || '').trim() || String(Math.floor(Math.random() * 1000000));
  document.getElementById('seed').value = text;
  world = generateMap(MAP_SIZE, seedFrom(text));
  state = createNations(world);
  updateFlagSpots(state);
  mtnLo = 1; mtnHi = 0; // height range of mountain tiles, for shading
  for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++)
    if (world.tiles[y][x] === T.MOUNTAIN) { const h = world.height[y * MAP_SIZE + x]; mtnLo = Math.min(mtnLo, h); mtnHi = Math.max(mtnHi, h); }
  if (mtnHi - mtnLo < 0.05) { mtnLo = 0.7; mtnHi = 1; }
  selected = -1; bet = null; lastLine = null; betKey = '';
  logEvent(state, `World created (seed ${text}) with ${state.nations.length} nations: ` + state.nations.map(n => n.name).join(', '));
  cam.x = cam.y = MAP_SIZE / 2; cam.scale = minScale();
  draw(); updateLegend(); updateInfo(); updateLog(); updateBet();
  restartTimer();
}

// ---- input: drag to pan, wheel to zoom, click to select ----
function zoomAt(mx, my, factor) {
  const W = canvas.width, H = canvas.height;
  const bx = (mx - W / 2) / cam.scale + cam.x, by = (my - H / 2) / cam.scale + cam.y;
  cam.scale = clamp(cam.scale * factor, minScale(), MAX_SCALE);
  cam.x = clamp(bx - (mx - W / 2) / cam.scale, 0, MAP_SIZE);
  cam.y = clamp(by - (my - H / 2) / cam.scale, 0, MAP_SIZE);
  draw();
}

let drag = null;
canvas.addEventListener('mousedown', e => { drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }; });
window.addEventListener('mousemove', e => {
  if (!drag) return;
  cam.x = clamp(cam.x - (e.clientX - drag.x) / cam.scale, 0, MAP_SIZE);
  cam.y = clamp(cam.y - (e.clientY - drag.y) / cam.scale, 0, MAP_SIZE);
  drag.x = e.clientX; drag.y = e.clientY;
  draw();
});
window.addEventListener('mouseup', e => {
  if (drag && e.target === canvas && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) {
    selectAt(e.clientX, e.clientY);
  }
  drag = null;
});

function selectAt(cx, cy) {
  const r = canvas.getBoundingClientRect();
  const tx = Math.floor((cx - r.left - canvas.width / 2) / cam.scale + cam.x);
  const ty = Math.floor((cy - r.top - canvas.height / 2) / cam.scale + cam.y);
  if (tx >= 0 && ty >= 0 && tx < MAP_SIZE && ty < MAP_SIZE) { selected = state.owner[ty * MAP_SIZE + tx]; updateInfo(); }
}

// Touch (mobile): one finger drags, two fingers pinch-zoom, a short tap selects a nation
let touch = null;
const touchDist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  const t = e.touches;
  if (t.length === 1) touch = { x: t[0].clientX, y: t[0].clientY, sx: t[0].clientX, sy: t[0].clientY, moved: false };
  else if (t.length === 2) touch = { pinch: touchDist(t), moved: true };
}, { passive: false });
canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  const t = e.touches;
  if (!touch) return;
  if (t.length === 2 && touch.pinch) {
    const r = canvas.getBoundingClientRect(), d = touchDist(t);
    zoomAt((t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top, d / touch.pinch);
    touch.pinch = d;
  } else if (t.length === 1 && !touch.pinch) {
    cam.x = clamp(cam.x - (t[0].clientX - touch.x) / cam.scale, 0, MAP_SIZE);
    cam.y = clamp(cam.y - (t[0].clientY - touch.y) / cam.scale, 0, MAP_SIZE);
    touch.x = t[0].clientX; touch.y = t[0].clientY;
    if (Math.hypot(touch.x - touch.sx, touch.y - touch.sy) > 8) touch.moved = true;
    draw();
  }
}, { passive: false });
canvas.addEventListener('touchend', e => {
  e.preventDefault();
  if (touch && !touch.moved && e.touches.length === 0) selectAt(touch.sx, touch.sy);
  if (e.touches.length === 0) touch = null;
}, { passive: false });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 0.87);
}, { passive: false });
window.addEventListener('error', e => { console.log('ERROR: ' + e.message); if (state) logEvent(state, 'ERROR: ' + e.message); });
document.getElementById('bet').addEventListener('click', () => {
  const id = Number(document.getElementById('betNation').value);
  if (Number.isNaN(id)) return;
  bet = { id, deadline: state.year + 100 };
  logEvent(state, `You bet that ${state.nations[id].name} will be the largest nation in year ${bet.deadline}`);
  updateBet(); updateLog();
});
window.addEventListener('resize', () => { resize(); draw(); });

document.getElementById('generate').addEventListener('click', () => newWorld(document.getElementById('seed').value));
document.getElementById('random').addEventListener('click', () => newWorld(''));
document.getElementById('speed').addEventListener('change', e => { speed = Number(e.target.value); restartTimer(); });
document.getElementById('zoomIn').addEventListener('click', () => zoomAt(canvas.width / 2, canvas.height / 2, 1.4));
document.getElementById('zoomOut').addEventListener('click', () => zoomAt(canvas.width / 2, canvas.height / 2, 0.7));
document.getElementById('pause').addEventListener('click', e => { paused = !paused; e.target.textContent = paused ? 'Resume' : 'Pause'; });
document.getElementById('view').addEventListener('click', e => {
  viewMode = viewMode === 'nation' ? 'religion' : 'nation';
  e.target.textContent = viewMode === 'nation' ? 'Show religions' : 'Show nations';
  draw();
});

resize();
newWorld('');
window.addEventListener('load', () => { resize(); draw(); });
