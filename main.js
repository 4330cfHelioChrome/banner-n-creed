const MAP_SIZE = 128;
const TICK_MS = 100; // 1 tick = 1 year
const MAX_SCALE = 48;

const COLORS = {
  [T.DEEP]: '#1f4e79', [T.SHALLOW]: '#3a7ca5', [T.BEACH]: '#e3d5a1', [T.PLAIN]: '#7fae52',
  [T.FOREST]: '#4f8a3c', [T.DESERT]: '#d9b868', [T.MOUNTAIN]: '#8a8a85', [T.SNOW]: '#f1f4f6',
};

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
  canvas.height = Math.min(640, Math.round(window.innerHeight * 0.7));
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
function peak(cx, baseY, w) {
  ctx.fillStyle = '#5c5c58'; tri(cx, baseY - w * 1.1, w / 2, w * 1.1);
  ctx.fillStyle = '#f1f4f6'; tri(cx, baseY - w * 1.1, w * 0.15, w * 0.3);
}
function drawDetail(t, px, py, s) {
  if (t === T.FOREST) for (const [fx, fy] of [[0.25, 0.4], [0.7, 0.35], [0.45, 0.8]]) tree(px + fx * s, py + fy * s, s * 0.2);
  else if (t === T.MOUNTAIN) { peak(px + s * 0.3, py + s * 0.85, s * 0.5); peak(px + s * 0.7, py + s * 0.9, s * 0.4); }
}

function draw() {
  const W = canvas.width, H = canvas.height, s = cam.scale, size = world.size;
  ctx.fillStyle = '#0f1316'; ctx.fillRect(0, 0, W, H);

  // Level of detail: zoomed out = big chunky blocks, zoomed in = single tiles with icons
  const step = s < 4 ? 4 : s < 8 ? 2 : 1, bs = step * s, half = step >> 1;
  const x0 = Math.max(0, Math.floor(cam.x - W / 2 / s)), x1 = Math.min(size, Math.ceil(cam.x + W / 2 / s));
  const y0 = Math.max(0, Math.floor(cam.y - H / 2 / s)), y1 = Math.min(size, Math.ceil(cam.y + H / 2 / s));
  const at = (x, y) => Math.min(size - 1, y) * size + Math.min(size - 1, x);

  for (let y = y0 - (y0 % step); y < y1; y += step) {
    for (let x = x0 - (x0 % step); x < x1; x += step) {
      const i = at(x + half, y + half);
      const t = world.tiles[(i / size) | 0][i % size];
      const px = (x - cam.x) * s + W / 2, py = (y - cam.y) * s + H / 2;
      ctx.fillStyle = COLORS[t]; ctx.fillRect(px, py, bs + 1, bs + 1);
      if (step <= 2 && world.river[i]) { ctx.fillStyle = '#4a90c2'; ctx.fillRect(px + bs * 0.2, py + bs * 0.2, bs * 0.6, bs * 0.6); }
      if (s >= 14) drawDetail(t, px, py, s);

      const id = viewMode === 'nation' ? state.owner[i] : state.religion[i];
      if (id >= 0) {
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = viewMode === 'nation' ? state.nations[id].color : state.religions[id].color;
        ctx.fillRect(px, py, bs + 1, bs + 1);
        ctx.globalAlpha = 1;
      }

      // Borders between different owners
      const o = state.owner[i];
      ctx.fillStyle = '#111';
      if (x + step < size) {
        const or = state.owner[at(x + step + half, y + half)];
        if (or !== o && (o >= 0 || or >= 0)) ctx.fillRect(px + bs - 1, py, 2, bs);
      }
      if (y + step < size) {
        const ob = state.owner[at(x + half, y + step + half)];
        if (ob !== o && (o >= 0 || ob >= 0)) ctx.fillRect(px, py + bs - 1, bs, 2);
      }
    }
  }
  drawLabels();
}

function drawLabels() {
  const W = canvas.width, H = canvas.height, s = cam.scale;
  const fs = clamp(s * 2.2, 10, 18);
  ctx.textAlign = 'center'; ctx.font = `bold ${fs}px sans-serif`; ctx.lineJoin = 'round';
  const items = viewMode === 'nation'
    ? state.nations.filter(n => n.tiles >= 15)
    : state.religions.filter(r => r.tiles >= 15);
  for (const it of items) {
    const px = (it.cx + 0.5 - cam.x) * s + W / 2, py = (it.cy + 0.5 - cam.y) * s + H / 2;
    if (px < -80 || py < -80 || px > W + 80 || py > H + 80) continue;
    const fw = clamp(s * 3, 20, 44), fh = fw * 0.66;
    ctx.drawImage(it.canvas, px - fw / 2, py - fh - 2, fw, fh);
    ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(it.name, px, py + fs);
    ctx.fillStyle = '#fff'; ctx.fillText(it.name, px, py + fs);
  }
  if (viewMode === 'nation' && s >= 4) {
    ctx.fillStyle = '#fff';
    for (const n of state.nations) if (n.tiles > 0) ctx.fillRect((n.capital.x - cam.x) * s + W / 2 + s * 0.2, (n.capital.y - cam.y) * s + H / 2 + s * 0.2, s * 0.6, s * 0.6);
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
    `<div>Territory: ${n.tiles} tiles</div><div>Population: ${(n.pop * 100).toLocaleString()}</div>` +
    `<div>Army: ${n.army.toLocaleString()}</div><div>Treasury: ${Math.round(n.gold).toLocaleString()} gold</div>` +
    `<div>Main industry: ${n.industry}</div><div>Resources: ${top || 'none'}</div>` +
    rel('Allies', mine(state.alliances.keys())) + rel('At war', mine(state.wars)) + rel('Trade', mine(state.trades));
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
function tick() {
  if (paused) return;
  stepNations(world, state);
  stepEvents(world, state);
  draw(); updateLegend(); updateInfo(); updateLog(); updateBet();
}

function newWorld(seedText) {
  const text = (seedText || '').trim() || String(Math.floor(Math.random() * 1000000));
  document.getElementById('seed').value = text;
  world = generateMap(MAP_SIZE, seedFrom(text));
  state = createNations(world);
  selected = -1; bet = null; lastLine = null; betKey = '';
  logEvent(state, `World created (seed ${text}) with ${state.nations.length} nations: ` + state.nations.map(n => n.name).join(', '));
  cam.x = cam.y = MAP_SIZE / 2; cam.scale = minScale();
  draw(); updateLegend(); updateInfo(); updateLog(); updateBet();
  clearInterval(timer); timer = setInterval(tick, TICK_MS);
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
