const MAP_SIZE = 256;
const TICK_MS = 200; // 1 tick = 1 month (yearNo in map.js). At 100 the ships of the simulation were twice as fast as a ship can be drawn, and the picture lagged behind
const MAX_SCALE = 320; // zoom range reaches the town view (LOD 5)

const canvas = document.getElementById('map');
let ctx = canvas.getContext('2d'); // render.js points this at the pixel-art layer while it draws the objects
const stage = document.getElementById('stage');
const infoEl = document.getElementById('info');
const legendEl = document.getElementById('legend');

let world = null, state = null, timer = null;
let paused = false, selected = -1, selectedCity = null;
const cam = { x: MAP_SIZE / 2, y: MAP_SIZE / 2, scale: 5 }; // x,y = tile at screen center, scale = pixels per tile

// clamp() comes from map.js
const minScale = () => Math.min(canvas.width, canvas.height) / MAP_SIZE;

// How many screen pixels wide one pixel of the map is: 1, but 2 on a very big screen (4K at 100%), where drawing every pixel by itself is too much work.
// Everything in the canvas is reckoned in map pixels; `dotAt` turns a place of the mouse into them
const MOST_DOTS = 4.5e6; let DOT = 1;
function dotAt(cx, cy) { const r = canvas.getBoundingClientRect(); return [(cx - r.left) / DOT, (cy - r.top) / DOT]; }
const fits = () => getComputedStyle(document.documentElement).getPropertyValue('--fit').trim() === '1'; // does the page fit the window (side panel beside the map), or is it stacked and scrolls? css/style.css decides
function resize() {
  if (fits()) { // the page fits the window and the stage takes what is left of it (see css/style.css)
    const w = stage.clientWidth, h = Math.max(1, stage.clientHeight); DOT = w * h > MOST_DOTS ? 2 : 1;
    canvas.width = Math.ceil(w / DOT); canvas.style.width = canvas.width * DOT + 'px'; canvas.style.height = Math.ceil(h / DOT) * DOT + 'px';
    canvas.height = Math.ceil(h / DOT); // (never more than there is: the picture would be squeezed and clicks would miss)
  } else { // phones: fill the visible window below the controls so the bottom of the map frame is never cut off
    DOT = 1; canvas.width = stage.clientWidth; canvas.style.width = '100%';
    const top = stage.getBoundingClientRect().top + window.scrollY;
    canvas.height = Math.max(240, Math.min(1400, window.innerHeight - top - 20));
    canvas.style.height = canvas.height + 'px';
  }
  cam.scale = clamp(cam.scale, minScale(), MAX_SCALE); setLods(canvas.width, canvas.height);
}

function seedFrom(text) {
  if (/^\d+$/.test(text)) return parseInt(text, 10) >>> 0;
  let h = 2166136261;
  for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Draw at most once per screen frame: dragging, zooming and ticks only ask for a redraw
let drawQueued = false;
canvas.addEventListener('contextrestored', () => { Heal.heal(); requestDraw(); Heal.soon(); }); // (heal.js)
function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; timedDraw(); refreshTip(); });
}
// Draw cost is measured (smoothed) so the animation and the yearly redraw back off on a slow machine instead of piling up
// drawMs = all of it, pureMs = without the pictures that were made on the way (`paintUsed`, render.js): only that says how slow the machine is. Counted together, a machine that was fast enough
// was taken for a slow one while many towns had no picture yet, drew half as many frames from then on, and remembered it for the next visit
let drawMs = 8, pureMs = 8, usualMs = 8 /* (an ordinary frame: one that is late now and then hardly counts) */, yearMs = 0 /* (work on one tick of the simulation) */, lastDrawAt = 0, slowRun = 0;
const LOAD_KEY = 'banner-and-creed-load-2'; // (a slow machine is remembered: else every visit began with ten seconds of far too much, and armies met then kept all their men)
let drawLoad = 0, loadAt = 0; try { drawLoad = clamp((Number(localStorage.getItem(LOAD_KEY)) | 0) - 1, 0, 2); } catch (e) { /* (no storage) */ }
const keepLoad = () => { try { localStorage.setItem(LOAD_KEY, String(drawLoad)); } catch (e) { /* (no storage) */ } }; // 0-3: how much too slow drawing is on this machine. Fewer soldiers stand for an army then (townlife.js). It rises within seconds and falls only after a long quiet time, so that the ranks do not form anew again and again
function timedDraw() {
  const t0 = performance.now();
  draw();
  BoxSelect.place(); if (shownWorld !== world) { lastDrawAt = performance.now(); return; } // (work on a new world says nothing about how slow drawing is)
  const t1 = performance.now();
  drawMs += (Math.min(200, t1 - t0) - drawMs) * 0.25; pureMs += (clamp(t1 - t0 - paintUsed, 0, 200) - pureMs) * 0.25; usualMs += (Math.min(t1 - t0, usualMs * 1.5 + 1) - usualMs) * 0.1; lastDrawAt = t1; Meter.note(t0, t1);
  if (pureMs > (drawLoad < 2 ? 26 : 42) && drawLoad < 3 && t1 - loadAt > 3000) { drawLoad++; loadAt = t1; keepLoad(); } else if (pureMs < 12 && drawLoad && t1 - loadAt > 20000) { drawLoad--; loadAt = t1; keepLoad(); }
  if (lodOf(cam.scale) === 3) { // if frames stay slow, leave out the finishing of the pixel-art layer; bring it back once they are clearly fast
    slowRun = t1 - t0 > 30 ? slowRun + 1 : t1 - t0 < 11 ? Math.max(-80, slowRun - 1) : Math.max(0, slowRun - 1);
    if (!artLow && slowRun >= 6) { artLow = true; slowRun = 0; } else if (artLow && slowRun <= -60) { artLow = false; slowRun = 0; }
  }
}

// ---- side panels ----
let lastLegend = '', lastUi = 0;
function updateLegend() {
  const sorted = state.nations.filter(n => n.tiles > 0).sort((a, b) => b.tiles - a.tiles);
  const html = sorted.map(n => {
    return `<li data-id="${n.id}"${n.id === selected ? ' class="sel"' : ''}${n.rebel ? ` title="${t('inRevolt', { n: n.rebel.of.name, y: yearNo(n.rebel.since) })}"` : ''}><img class="flag" src="${n.url}" alt=""><span>${n.name}${n.rebel ? ' &#9876;' : ''}</span><b>${n.tiles}</b></li>`;
  }).join('');
  if (html !== lastLegend) { lastLegend = html; legendEl.innerHTML = html; } // only touch the page when something changed
  document.getElementById('year').textContent = t('year', { n: yearNo(state.year) }) + ' · ' + monthName(state.year);
}

// Population trend: average of the last 10 ticks compared with the 10 ticks before
function popTrend(n) {
  const h = n.popHist || [];
  if (h.length < 12) return '–';
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const change = (avg(h.slice(-10)) - avg(h.slice(-20, -10))) / avg(h.slice(-20, -10)) * 100;
  if (Math.abs(change) < 0.1) return '– ' + t('stable');
  return (change > 0 ? '▲ +' : '▼ ') + change.toFixed(1) + '%';
}

function updateInfo() {
  if (BoxSelect.on) { infoEl.innerHTML = BoxSelect.html(); return; } // the box drawn over the map (boxselect.js)
  if (selected < 0) { infoEl.innerHTML = `<i>${t('clickNation')}</i>`; return; }
  if (selectedCity && !state.cities.includes(selectedCity)) selectedCity = null;
  if (selectedCity) { // a viewed city that changed hands: the panel follows it to its new nation
    const o = state.owner[selectedCity.y * state.size + selectedCity.x];
    if (o >= 0 && o !== selected) { selected = o; lastLegend = ''; updateLegend(); }
  }
  const n = state.nations[selected];
  const top = n.res.map((c, k) => [k, c]).filter(([k, c]) => k && c)
    .sort((a, b) => b[1] * RES_VALUE[b[0]] - a[1] * RES_VALUE[a[0]]).slice(0, 4)
    .map(([k, c]) => `${term(RES_NAMES[k])} ${c}`).join(', ');
  infoEl.innerHTML = cityBlock() +
    `<img class="flag big" src="${n.url}" alt=""><h3>${n.name}</h3>` +
    `<div>${t('territory', { n: n.tiles })}</div><div>${t('population')}: ${Math.round(n.pop).toLocaleString()} ${popTrend(n)}</div>` +
    `<div>${t('army')}: ${Math.round(n.army).toLocaleString()}</div><div>${t('treasury', { g: Math.round(n.gold).toLocaleString(), w: Math.round(n.wealth || n.gold).toLocaleString() })}</div>` +
    `<div>${t('mainIndustry')}: ${term(n.industry)}</div><div>${t('resources')}: ${top || t('none')}</div>` +
    revoltLine() + vassalLine() + planLine() + cityLine() + rel(t('allies'), mine(state.alliances.keys())) + rel(t('atWar'), mine(state.wars)) + rel(t('trade'), mine(state.trades));
  function cityBlock() { // details of the clicked city: its people, army, money, goods
    const c = selectedCity;
    if (!c || state.owner[c.y * state.size + c.x] !== n.id) return '';
    if (c.fort) { // a small castle: a garrison and walls, no town
      const h = castleHealth(c);
      return `<div class="citybox"><h3>${c.name} (${t('fortress')})</h3><div>${t('garrison')}: ${Math.round(c.army).toLocaleString()}</div><div>${t('castle', { w: Math.round(h.wall * 100), t: Math.round(h.towers * 100), g: c.castle.segs.filter(g => g.type === 'gate').length })}${castleBesieged(state, c) ? ' &mdash; <b>' + t('underSiege') + '</b>' : ''}${c.castle.progress < c.castle.segs.length ? ' (' + t('underConstruction') + ')' : ''}</div></div>`;
    }
    const goods = [];
    for (let r = 1; r < 8; r++) if (c.stock[r] > 0.5) goods.push(`${term(RES_NAMES[r])} ${c.stock[r].toFixed(0)} (${t('price', { p: cityPrice(c, r).toFixed(0) })})`);
    return `<div class="citybox"><h3>${c.name}${c.capital ? ' &#9813; ' + t('capital') : ''}${c.merged ? ' (' + t('metropolis') + ')' : ''}${c.decline ? ' (' + t('declining') + ')' : ''}</h3>` +
      `<div>${t('population')}: ${Math.round(c.pop).toLocaleString()} &middot; ${t('army')}: ${Math.round(c.army).toLocaleString()}</div>` +
      `<div>${t('training', { n: Math.round(c.recruits || 0).toLocaleString(), k: trainingYards(c) })}</div>` +
      `<div>${t('cityTreasury', { g: Math.round(c.gold).toLocaleString(), i: Math.round(c.income * TICKS_A_YEAR).toLocaleString() })}</div>` +
      `<div>${t('mainIndustry')}: ${term(c.industry)}${c.dock ? ', ' + t('harbor') : c.lakeDock ? ', ' + t('fishingHarbor') : ''}${c.rdock ? ', ' + t('riverPort') : ''}</div>` +
      `<div>${t('goods')}: ${goods.length ? goods.join(', ') : t('none')}</div>` +
      (c.damage > 0.05 ? `<div>${t('warDamage')}: ${Math.round(c.damage * 100)}%</div>` : '') +
      (c.castle && c.castle.open ? `<div>${t('openCastle')}</div>` : '') + (c.castle ? `<div>${t('castle', { w: Math.round(castleHealth(c).wall * 100), t: Math.round(castleHealth(c).towers * 100), g: c.castle.segs.filter(g => g.type === 'gate').length })}${castleBesieged(state, c) ? ' &mdash; <b>' + t('underSiege') + '</b>' : ''}${c.castle.progress < c.castle.segs.length ? ' (' + t('underConstruction') + ')' : ''}</div>` : '') + `</div>`;
  }
  function planLine() { // the strategy of a nation at war (tactics.js)
    const l = [n.plan, n.seaPlan].filter(Boolean).map(p => t('p_' + p.kind));
    return l.length ? `<div>${t('strategy')}: ${l.join(' &middot; ')}</div>` : '';
  }
  function revoltLine() {
    const r = rebelsOf(state, n.id).map(q => q.name);
    return (n.rebel ? `<div><b>${t('inRevolt', { n: n.rebel.of.name, y: yearNo(n.rebel.since) })}</b></div>` : '') + (r.length ? `<div><b>${t('civilWar')}: ${r.join(', ')}</b></div>` : '');
  }
  function vassalLine() {
    const v = state.vassals.get(n.id);
    const subjects = [...state.vassals].filter(([, o]) => o.lord === n.id).map(([vid]) => state.nations[vid].name);
    let out = '';
    if (v) out += `<div>${t('colonyOf', { lord: state.nations[v.lord].name, y: yearNo(v.since), g: Math.round((v.rate || 0) * TICKS_A_YEAR).toLocaleString() })}${n.industry && n.industry !== 'None' ? ' (+ ' + term(n.industry) + ')' : ''}</div>`;
    if (subjects.length) out += `<div>${t('colonies')}: ${subjects.join(', ')}</div>`;
    return out;
  }
  function cityLine() {
    const mineC = state.cities.filter(c => !c.fort && state.owner[c.y * state.size + c.x] === n.id);
    const top = [...mineC].sort((a, b) => b.pop - a.pop).slice(0, 3).map(c => `${c.name} ${Math.round(c.pop).toLocaleString()} (${term(c.industry)})`).join('; ');
    return (top ? `<div>${t('topCities')}: ${top}</div>` : '') + `<div>${t('citiesLine', { c: mineC.length, p: mineC.filter(c => c.dock).length, w: state.ships.filter(sh => sh.nation === n.id && sh.kind !== 'trade').length, m: state.ships.filter(sh => sh.nation === n.id && sh.kind === 'trade').length })}</div>`;
  }
  function rel(label, ids) { return `<div>${label}: ${ids.length ? ids.map(i => state.nations[i].name).join(', ') : t('none')}</div>`; }
  function mine(keys) { return [...keys].filter(k => pairIds(k).includes(n.id)).map(k => pairIds(k).find(i => i !== n.id)); }
}

// The month of a tick, short, in the language of the page
const monthName = (tick) => new Date(2000, tick % TICKS_A_YEAR, 15).toLocaleString(SETTINGS.lang || 'en', { month: 'short' });

// ---- event log text box ----
// One line per event: the year is dimmed, wars and disasters are red, treaties and growth are green
const escapeHtml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function logHtml(line) { // (the number in the line counts ticks)
  const m = /^\[Year (\d+)\] (.*)$/.exec(line), year = m ? String(yearNo(+m[1])) : '', raw = m ? m[2] : line, text = escapeHtml(translateLog(raw)); // stored in English, shown in the chosen language
  const cls = /war|battle|ambush|hidden fleet|hides a fleet|gives chase|has lured|raiders|sets fire|perish|siege|sinks|storm|revolt|rising|decline|deserted|desert spreads|give way|burns|pulls down|exhausted|plague|famine|overrun|surrender|falls|razed|ERROR/i.test(raw) ? 'bad' : /peace|alliance|trad|road|harbor|founded|colony|merge|castle|finished|turns green|Woods spread/i.test(raw) ? 'good' : '';
  return `<div class="ln ${cls}">${year ? `<span class="yr">${year}</span>` : ''}${text}</div>`;
}

let lastLine = null;
const logCache = new Map(); let logLang = ''; // lines already translated: going through all patterns for every line of the box took longer than anything else in the page
function logLine(line) {
  if (logLang !== SETTINGS.lang || logCache.size > 1200) { logCache.clear(); logLang = SETTINGS.lang; }
  let h = logCache.get(line); if (h === undefined) logCache.set(line, h = logHtml(line)); return h;
}
function updateLog() {
  const last = state.log[state.log.length - 1];
  if (last === lastLine) return;
  lastLine = last;
  const el = document.getElementById('log');
  el.innerHTML = state.log.slice(-SETTINGS.logLines).map(logLine).join('');
  el.scrollTop = el.scrollHeight;
}

// ---- simulation loop ----
// One tick per (TICK_MS / speed) ms. Every tick (called a year here) is a task of its own at any speed: eight of them in one go kept the page from drawing for 100 ms and more
let speed = 1;
function restartTimer() {
  clearTimeout(timer);
  const gap = TICK_MS / speed;
  const run = () => { if (shownWorld !== world && !document.hidden) { timer = setTimeout(run, 60); return; } /* (the world is still being made) */ // the next year is planned after this one ends, so slow years never queue up and the page keeps time to draw and take input
    const t0 = performance.now(); let spent = 0;
    const part = () => { // the parts of a year are tasks of their own: a whole year in one go made many frames late
      const t = performance.now(); let more = false; // events first, then the cities and ships together with the beginning of the next year: `state.year` changes in the same moment as they do, and the picture looks for what is new or gone once a year
      if (paused) finishYear(); else { if (!yearPart || yearState !== state) partYear(); do partYear(); while (yearPart && performance.now() - t < PIECE_MS); /* (small pieces together, a big one alone) */ more = yearPart > 0; if (!more) partYear(); } const t1 = performance.now(); spent += t1 - t;
      if (!more) yearMs += (spent - yearMs) * 0.2; timer = more ? setTimeout(part, 0) : setTimeout(run, Math.max(gap - (t1 - t0), spent * ((speed > 1 ? 0.5 : 1.2) + drawLoad * 0.35)));
    };
    part();
  };
  timer = setTimeout(run, gap);
}

const PIECE_MS = 5; let lastTickError = '', yearPart = 0, yearRest = null, yearState = null; // yearPart: which step of the year comes next (0 = no year is begun); yearRest: what is left of a step that comes in pieces
const YEAR_STEPS = [(w, s) => stepNations(w, s), (w, s) => eventYear(w, s, false), (w, s) => Forest.step(w, s), (w, s) => cityYear(w, s)];
function partYear() {
  if (yearState !== state) { yearState = state; yearPart = 0; yearRest = null; } // (another world was made or loaded in between)
  try { yearRest = yearRest || YEAR_STEPS[yearPart](world, state); if (yearRest && yearRest.next && !yearRest.next().done) return; yearRest = null; yearPart = (yearPart + 1) % YEAR_STEPS.length; } catch (e) { // a bug in one year must not freeze the whole world: report it once and go on with the next year
    yearPart = 0; yearRest = null; if (e.message !== lastTickError) { lastTickError = e.message; console.error('tick error in year ' + state.year, e); }
  }
  if (!yearPart) yearDone();
}
function finishYear() { while (yearPart && yearState === state) partYear(); } // before the game is paused or saved
function tick(steps = 1) { // whole years in one go (tests)
  if (paused) return; finishYear(); for (let k = 0; k < steps; k++) do partYear(); while (yearPart);
}
function yearDone() {
  const now = performance.now(); // the side panels are rebuilt at most about 3 times a second, not on every tick
  if (now - lastUi > 300 * (1 + drawLoad)) { lastUi = now; updateLegend(); updateInfo(); updateLog(); }
}

// Height range of the mountain tiles, for shading
function computeMountainRange() {
  mtnLo = 1; mtnHi = 0;
  for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++)
    if (world.tiles[y][x] === T.MOUNTAIN) { const h = world.height[y * MAP_SIZE + x]; mtnLo = Math.min(mtnLo, h); mtnHi = Math.max(mtnHi, h); }
  if (mtnHi - mtnLo < 0.05) { mtnLo = 0.7; mtnHi = 1; }
}

let currentGen = MAP_GEN; // the way the map of this world was made (map.js: older saves keep the older one)
let currentSketch = null, currentEdit = null, currentStarts = null; // the drawn map this world was made from, what was changed on its map later, and where its nations started (js/world/sketch.js), or null
// The address names this world, so it can be shared or loaded again
const worldAddress = () => '#seed=' + encodeURIComponent(currentSeedText) + (currentSketch ? '&map=' + encodeSketch(currentSketch) : '') + (currentEdit ? '&edit=' + encodeSketch(currentEdit) : '') + (currentStarts ? '&start=' + encodeStarts(currentStarts) : '') + '&gen=' + currentGen + (encodeGod() ? '&god=' + encodeGod() : '');
// (the laws of god mode, god.js, stay as they are: a new world is made under the same ones)
function newWorld(seedText, sketch = null, starts = null, gen = MAP_GEN, edit = null) {
  const text = (seedText || '').trim() || String(Math.floor(Math.random() * 1000000));
  document.getElementById('seed').value = text; currentSeedText = text;
  currentGen = gen; currentSketch = sketch; currentEdit = edit; currentStarts = starts; history.replaceState(null, '', worldAddress());
  world = generateMap(MAP_SIZE, seedFrom(text), sketch, gen, edit); seaField(world); /* (made now, while the page waits anyway) */
  state = createNations(world, currentStarts);
  updateFlagSpots(state);
  computeMountainRange();
  selected = -1; lastLine = null; BoxSelect.clear();
  logEvent(state, `World created (seed ${text}) with ${state.nations.length} nations: ` + state.nations.map(n => n.name).join(', '));
  cam.x = cam.y = MAP_SIZE / 2; cam.scale = minScale();
  speed = SETTINGS.startSpeed; document.getElementById('speed').value = String(speed);
  draw(); updateLegend(); updateInfo(); updateLog();
  restartTimer();
}

// ---- input: drag to pan, wheel to zoom, click to select ----
function zoomAt(mx, my, factor) {
  const W = canvas.width, H = canvas.height;
  const bx = (mx - W / 2) / cam.scale + cam.x, by = (my - H / 2) / cam.scale + cam.y;
  cam.scale = clamp(cam.scale * factor, minScale(), MAX_SCALE);
  cam.x = clamp(bx - (mx - W / 2) / cam.scale, 0, MAP_SIZE);
  cam.y = clamp(by - (my - H / 2) / cam.scale, 0, MAP_SIZE);
  requestDraw();
}

let drag = null;
canvas.addEventListener('contextmenu', e => e.preventDefault()); // the right button draws a box (boxselect.js)
canvas.addEventListener('mousedown', e => {
  if (BoxSelect.dragging || drag) return; // another button is held already
  if (e.button === 2 || (e.button === 0 && (e.shiftKey || BoxSelect.armed))) { e.preventDefault(); BoxSelect.begin(e.clientX, e.clientY); return; }
  drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
});
window.addEventListener('mousemove', e => {
  if (BoxSelect.dragging) { if (e.buttons) BoxSelect.move(e.clientX, e.clientY); else BoxSelect.end(); return; } // (no button: it was let go outside the window)
  if (!drag) return;
  const dx = Math.round((e.clientX - drag.x) / DOT), dy = Math.round((e.clientY - drag.y) / DOT); // whole pixels, so that the pictures on the screen can be moved along (`drawStill`)
  cam.x = clamp(cam.x - dx / cam.scale, 0, MAP_SIZE);
  cam.y = clamp(cam.y - dy / cam.scale, 0, MAP_SIZE);
  drag.x += dx * DOT; drag.y += dy * DOT;
  requestDraw();
});
window.addEventListener('mouseup', e => {
  if (BoxSelect.dragging) { if (!(e.buttons & 3)) BoxSelect.end(); return; }
  if (drag && e.target === canvas && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) {
    selectAt(e.clientX, e.clientY);
  }
  drag = null;
});

// ---- hover: what a ship or an army is doing (type, soldiers, where from, where to, when built) ----
const tipEl = document.getElementById('tip');
let tipMouse = null; // last mouse position over the map while a tooltip is open, so each year can check it again
function hideTip() { tipEl.style.display = 'none'; tipMouse = null; }
function refreshTip() { if (tipMouse) hoverAt(tipMouse); } // the ship/army may be sunk, retired or gone home: then the tooltip closes
function placeName(tile) { // a city's name, or "near <city>" for any other tile
  if (tile === undefined || tile === null) return '?';
  const x = tile % MAP_SIZE, y = (tile / MAP_SIZE) | 0, c = state.cities.find(c => c.x === x && c.y === y);
  return c ? c.name : t('near', { c: nearestCityName(state, x, y) });
}
function tipRows(title, n, rows) {
  return `<b>${title}</b> <span class="k">·</span> ${n ? n.name : '?'}` + rows.filter(r => r[1] !== undefined && r[1] !== null && r[1] !== '').map(([k, v]) => `<div><span class="k">${k}:</span> ${v}</div>`).join('');
}
const shipType = (sh) => t(sh.kind === 'trade' ? (sh.river ? 'riverBarge' : 'tradeShip') : sh.mission ? 'settlerShip' : sh.invasion ? 'invasionShip' : sh.transfer ? 'troopTransport' : 'warship');
const shipFrom = (sh) => (sh.kind === 'trade' ? sh.from && sh.from.name : sh.city && sh.city.name);
function fleetGoalText(sh, F) { // what a fleet is up to (fleets.js)
  const W = F.wile, at = (o) => placeName(o.y * MAP_SIZE + o.x); if (F.phase === 'muster' || !F.goal) return t('gGather', { p: at(F.goal || sh) });
  if (W && W.bait && W.bait.includes(sh)) return t(W.phase === 'run' ? 'gRun' : 'gBait'); if (W) return t(W.since === null ? 'gHideGo' : 'gHide', { p: at(W) });
  return t(F.chase ? 'gChase' : F.pounce ? 'gPounce' : 'gCruise', { p: at(F.goal) });
}
function shipGoal(sh) { // where it is going, or what it does
  let to;
  if (sh.battle) to = t('inSeaBattle');
  else if (sh.kind === 'trade') to = sh.to && sh.to.name;
  else if (sh.mission) to = t('newLand', { p: placeName(sh.mission.target) });
  else if (sh.invasion) to = placeName(sh.invasion.target) + (state.nations[sh.invasion.enemy] ? ' (' + state.nations[sh.invasion.enemy].name + ')' : '');
  else if (sh.transfer) to = sh.transfer.city && sh.transfer.city.name;
  else if (sh.fleet) to = fleetGoalText(sh, sh.fleet);
  else if (sh.station) to = t('blockading', { c: sh.station.city.name });
  else if (sh.path && sh.path.length) to = placeName(sh.path[sh.path.length - 1]);
  else to = t('onGuard', { p: shipFrom(sh) || t('itsPort') });
  return to;
}
function shipTip(sh) {
  const n = state.nations[sh.nation], trade = sh.kind === 'trade';
  const bt = sh.battle, tac = bt ? seaTactic(bt, sh) : '', F = sh.fleet && sh.fleet.ships.length > 1 ? sh.fleet : null;
  return tipRows(shipType(sh), n, [[t('tactic'), tac && !trade ? t('st_' + tac) : null], [t('formation'), !bt && !trade && (sh.path || F) ? t('f_' + fleetForm(state, sh)) : null], [t('fleet'), F ? t('fleetShips', { k: F.ships.length, c: shipFrom(F.ships[0]) || '?' }) : null], [t('soldiers'), trade ? null : Math.round(sh.troops || 0)], [t('from'), shipFrom(sh)], [t('to'), shipGoal(sh)], [t('built'), sh.born !== undefined ? t('builtYear', { y: yearNo(sh.born) }) : null]]);
}
function corpsGoal(a) {
  const enemy = state.nations[a.enemy];
  let to;
  if (a.fight) to = t('inBattleNear', { c: nearestCityName(state, a.x, a.y) });
  else if (a.mode === 'transfer') to = a.dest ? a.dest.name : '?';
  else if (a.mode === 'home') to = t('homeNearest');
  else if (a.mode === 'stranded') to = t('cutOff');
  else if (a.sortie) to = t('sortie');
  else if (a.flee) to = t('wFlee');
  else if (a.raid) to = t(a.raid.phase === 'lurk' ? 'wRaidLurk' : 'wRaid') + (enemy ? ' (' + t('vs', { n: enemy.name }) + ')' : '');
  else if (a.pounce) to = t('wPounce');
  else if (a.wait) to = t(a.wait.since == null ? 'wGo' : a.wait.kind === 'camp' ? 'wCamp' : a.wait.kind === 'hill' ? 'wHill' : 'wWood');
  else to = t('frontNear', { c: nearestCityName(state, a.tx, a.ty) }) + (enemy && a.enemy >= 0 ? ' (' + t('vs', { n: enemy.name }) + ')' : '');
  return to;
}
function corpsTip(a) {
  const n = state.nations[a.nation];
  return tipRows(t(a.mode === 'transfer' ? 'armyMoving' : 'armyT'), n, [[t('tactic'), a.fight && a.fight.ta ? t('lt_' + (a.fight.a === a ? a.fight.ta : a.fight.tb)) : null], [t('formation'), t('f_' + corpsForm(state, a))], [t('soldiers'), Math.round(a.vtr ?? a.troops)], [t('from'), a.home && a.home.name], [t('to'), corpsGoal(a)]]);
}
function hoverAt(e) {
  if (!SETTINGS.tooltips) { hideTip(); return; }
  const [mx, my] = dotAt(e.clientX, e.clientY), s = cam.scale;
  const wx = (mx - canvas.width / 2) / s + cam.x, wy = (my - canvas.height / 2) / s + cam.y, near = s >= 6;
  let best = null, bd = Math.max(0.7, 9 / s), html = '';
  for (const sh of state.ships) {
    if (sh.vx === undefined) continue;
    const pts = [[sh.vx, sh.vy]];
    if (near) for (const m of sh.mates || []) pts.push([m.px, m.py]);
    for (const [px, py] of pts) { const d = Math.hypot(px + (near ? 0.5 : 0) - wx, py + (near ? 0.55 : 0) - wy); if (d < bd) { bd = d; best = sh; html = ''; } }
  }
  for (const a of state.corps || []) {
    const d = Math.hypot((a.vx ?? a.x) - wx, (a.vy ?? a.y) - wy - (near ? 0.1 : 0));
    if (d < bd) { bd = d; best = a; html = 'corps'; }
  }
  if (!best) { hideTip(); return; }
  tipMouse = { clientX: e.clientX, clientY: e.clientY };
  tipEl.innerHTML = html === 'corps' ? corpsTip(best) : shipTip(best);
  tipEl.style.display = 'block';
  const tw = tipEl.offsetWidth, th = tipEl.offsetHeight; // keep it inside the map
  tipEl.style.left = Math.min(mx * DOT + 14, canvas.width * DOT - tw - 4) + 'px';
  tipEl.style.top = (my * DOT + 16 + th > canvas.height * DOT ? my * DOT - th - 10 : my * DOT + 16) + 'px';
}
canvas.addEventListener('mousemove', e => { if (drag || BoxSelect.dragging) hideTip(); else hoverAt(e); });
canvas.addEventListener('mouseleave', hideTip);

function selectAt(cx, cy) {
  BoxSelect.clear();
  const [mx, my] = dotAt(cx, cy);
  const tx = Math.floor((mx - canvas.width / 2) / cam.scale + cam.x);
  const ty = Math.floor((my - canvas.height / 2) / cam.scale + cam.y);
  if (tx >= 0 && ty >= 0 && tx < MAP_SIZE && ty < MAP_SIZE) {
    const t = ty * MAP_SIZE + tx;
    selectedCity = state.cities.find(c => c.footprint.slice(0, c.size).includes(t)) || null; // clicking a city shows the city
    selected = state.owner[t];
    updateInfo();
  }
}

// Touch (mobile): one finger drags, two fingers pinch-zoom, a short tap selects a nation
let touch = null;
const touchDist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  const t = e.touches;
  if (BoxSelect.dragging) { BoxSelect.end(); touch = { moved: true }; return; } // a second finger ends the box
  if (t.length === 1 && BoxSelect.armed) { BoxSelect.begin(t[0].clientX, t[0].clientY); return; }
  if (t.length === 1) touch = { x: t[0].clientX, y: t[0].clientY, sx: t[0].clientX, sy: t[0].clientY, moved: false };
  else if (t.length === 2) touch = { pinch: touchDist(t), moved: true };
}, { passive: false });
canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  const t = e.touches;
  if (BoxSelect.dragging) { BoxSelect.move(t[0].clientX, t[0].clientY); return; }
  if (!touch) return;
  if (t.length === 2 && touch.pinch) {
    const d = touchDist(t);
    zoomAt(...dotAt((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2), d / touch.pinch);
    touch.pinch = d;
  } else if (t.length === 1 && !touch.pinch && touch.x !== undefined) {
    const dx = Math.round((t[0].clientX - touch.x) / DOT), dy = Math.round((t[0].clientY - touch.y) / DOT); // (whole pixels, see mousemove)
    cam.x = clamp(cam.x - dx / cam.scale, 0, MAP_SIZE);
    cam.y = clamp(cam.y - dy / cam.scale, 0, MAP_SIZE);
    touch.x += dx * DOT; touch.y += dy * DOT;
    if (Math.hypot(touch.x - touch.sx, touch.y - touch.sy) > 8) touch.moved = true;
    requestDraw();
  }
}, { passive: false });
canvas.addEventListener('touchend', e => {
  e.preventDefault();
  if (BoxSelect.dragging) { BoxSelect.end(); return; }
  if (touch && !touch.moved && e.touches.length === 0) selectAt(touch.sx, touch.sy);
  if (e.touches.length === 0) touch = null;
}, { passive: false });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  zoomAt(...dotAt(e.clientX, e.clientY), e.deltaY < 0 ? SETTINGS.zoomStep : 1 / SETTINGS.zoomStep);
}, { passive: false });
window.addEventListener('error', e => { if (state) logEvent(state, 'ERROR: ' + e.message); });
let sizeW = window.innerWidth, sizeH = window.innerHeight;
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight, typing = document.activeElement && document.activeElement.id === 'seed';
  if (!fits() && w === sizeW && window.matchMedia('(pointer: coarse)').matches && (typing || Math.abs(h - sizeH) < 130)) return; // (a phone: only its address bar or keyboard came or went)
  sizeW = w; sizeH = h; resize(); draw();
});
if (window.ResizeObserver) new ResizeObserver(() => { if (state && (canvas.width !== Math.ceil(stage.clientWidth / DOT) || (fits() && canvas.height !== Math.ceil(stage.clientHeight / DOT)))) { resize(); draw(); /* (at once: a new size empties the canvas, and this comes after the frames of the page have been drawn: the map was black for one of them) */ } }).observe(stage); // the stage also changes size when the side panels reflow

document.getElementById('generate').addEventListener('click', () => newWorld(document.getElementById('seed').value));
document.getElementById('seed').addEventListener('keydown', e => { // Enter in the seed box builds that world
  if (e.key === 'Enter') { e.preventDefault(); newWorld(e.target.value); e.target.blur(); }
});
document.getElementById('random').addEventListener('click', () => newWorld(''));
// ---- save / load (js/app/save.js) ----
let currentSeedText = '';
const gzipOk = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
async function saveToFile() {
  if (!state) return;
  finishYear(); const text = serializeGame(state, { seedText: currentSeedText, gen: currentGen, sketch: currentSketch ? encodeSketch(currentSketch) : undefined, edit: currentEdit ? encodeSketch(currentEdit) : undefined, starts: currentStarts ? encodeStarts(currentStarts) : undefined, god: encodeGod() || undefined, cam: { x: cam.x, y: cam.y, scale: cam.scale }, speed });
  const blob = gzipOk ? await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob() : new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `banner-and-creed-year-${yearNo(state.year)}.json${gzipOk ? '.gz' : ''}`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function loadFromFile(file) {
  try {
    const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    const text = head[0] === 0x1f && head[1] === 0x8b // gzip
      ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await file.text();
    const { state: loaded, extra } = deserializeGame(text);
    const drawn = extra.sketch ? decodeSketch(extra.sketch) : null; const changed = extra.edit ? decodeSketch(extra.edit, true) : null; if ((extra.sketch && !drawn) || (extra.edit && !changed)) throw new Error('bad map');
    currentGen = Math.min(MAP_GEN, extra.gen || 1); currentSeedText = extra.seedText || ''; currentSketch = drawn; currentEdit = changed; currentStarts = decodeStarts(extra.starts); decodeGod(extra.god); GodPanel.build();
    world = generateMap(MAP_SIZE, seedFrom(currentSeedText), drawn, currentGen, changed); seaField(world); /* (made now, while the page waits anyway) */
    state = finishLoadedState(loaded);
    computeMountainRange();
    selected = -1; selectedCity = null; lastLine = null; lastLegend = ''; BoxSelect.clear();
    document.getElementById('seed').value = currentSeedText;
    history.replaceState(null, '', worldAddress());
    if (extra.cam) { cam.x = extra.cam.x; cam.y = extra.cam.y; cam.scale = clamp(extra.cam.scale, minScale(), MAX_SCALE); }
    if (SPEEDS.includes(extra.speed)) { speed = extra.speed; document.getElementById('speed').value = String(speed); }
    logEvent(state, 'Game loaded');
    draw(); updateLegend(); updateInfo(); updateLog(); restartTimer();
  } catch (e) { alert(t('loadFail', { msg: e.message })); }
}
document.getElementById('save').addEventListener('click', saveToFile);
document.getElementById('load').addEventListener('click', () => document.getElementById('loadFile').click());
document.getElementById('loadFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadFromFile(f); });

document.getElementById('speed').addEventListener('change', e => { speed = Number(e.target.value); restartTimer(); });
function setPaused(p) { if (p) finishYear(); paused = p; const b = document.getElementById('pause'); b.dataset.i18n = paused ? 'resume' : 'pause'; b.textContent = t(b.dataset.i18n); }
document.getElementById('pause').addEventListener('click', () => setPaused(!paused));

// Click a nation in the list: select it and move the camera to its capital
legendEl.addEventListener('click', e => {
  const li = e.target.closest('li[data-id]');
  if (!li || !state) return;
  BoxSelect.clear();
  selected = Number(li.dataset.id); selectedCity = null;
  const cap = state.nations[selected].capital;
  if (cap) { cam.x = clamp(cap.x, 0, MAP_SIZE); cam.y = clamp(cap.y, 0, MAP_SIZE); cam.scale = Math.max(cam.scale, 4); }
  lastLegend = ''; updateLegend(); updateInfo(); requestDraw();
});

// ---- settings panel (values in js/app/settings.js, kept in localStorage) ----
const settingsEl = document.getElementById('settings'), settingsForm = document.getElementById('settingsForm');
const lodNow = () => t('lodNow', { n: +cam.scale.toFixed(1), l: lodOf(cam.scale) }); // how near the camera is right now
function buildSettingsForm() {
  settingsForm.innerHTML = SETTING_DEFS.map(d => {
    const v = SETTINGS[d.key], id = 'set-' + d.key;
    const label = t('s_' + d.key), head = d.head ? `<p class="set head"><b>${t(d.head)}</b><output id="lodNow">${lodNow()}</output></p>` : '';
    if (d.type === 'check') return `<label class="set check" for="${id}"><input type="checkbox" id="${id}" data-key="${d.key}"${v ? ' checked' : ''}> ${label}</label>`;
    const out = `<output id="${id}-v">${d.fmt(v)}</output>`;
    if (d.type === 'select') return `<label class="set sel" for="${id}"><span>${label}</span><select id="${id}" data-key="${d.key}">${d.options.map(o => `<option value="${o}"${o === v ? ' selected' : ''}>${d.fmt(o)}</option>`).join('')}</select></label>`;
    return head + `<label class="set" for="${id}"><span>${label} ${out}</span><input type="range" id="${id}" data-key="${d.key}" ${d.log ? `min="0" max="${LOG_STEPS}" step="1" value="${logPlace(d, v)}" aria-valuetext="${d.fmt(v)}"` : `min="${d.min}" max="${d.max}" step="${d.step}" value="${v}"`}></label>`;
  }).join('');
}
function applySettings() { // everything that has to follow a changed setting at once
  applyStaticText(); GodPanel.build(); lastLegend = ''; updateLegend(); updateInfo();
  lastLine = null; updateLog();
  if (!SETTINGS.tooltips) hideTip();
  applySound(); Meter.show();
  if (setLods(canvas.width, canvas.height)) { dropStill(); const el = document.getElementById('lodNow'); if (el) el.textContent = lodNow(); }
  requestDraw();
}
function openSettings() { buildSettingsForm(); settingsEl.hidden = false; }
function closeSettings() { settingsEl.hidden = true; }
settingsForm.addEventListener('input', e => {
  const d = SETTING_DEFS.find(d => d.key === e.target.dataset.key);
  if (!d) return;
  SETTINGS[d.key] = settingValue(d, d.type === 'check' ? e.target.checked : d.type === 'select' ? d.options.find(o => String(o) === e.target.value) : d.log ? logValue(d, Number(e.target.value)) : Number(e.target.value));
  if (/^lod/.test(d.key)) orderLods(d.key);
  saveSettings(); applySettings();
  for (const q of SETTING_DEFS) { // (a level may have pushed its neighbours)
    const out = document.getElementById('set-' + q.key + '-v'), el = document.getElementById('set-' + q.key); if (!out) continue;
    out.textContent = q.fmt(SETTINGS[q.key]); if (q !== d) el.value = q.log ? logPlace(q, SETTINGS[q.key]) : SETTINGS[q.key]; if (q.log) el.setAttribute('aria-valuetext', out.textContent);
  }
  if (d.key === 'lang') { buildSettingsForm(); document.getElementById('set-lang').focus(); } // the panel itself changes language too
});
document.getElementById('settingsBtn').addEventListener('click', openSettings);
document.getElementById('settingsClose').addEventListener('click', closeSettings);
document.getElementById('settingsReset').addEventListener('click', () => { resetSettings(); applySettings(); buildSettingsForm(); });
settingsEl.addEventListener('click', e => { if (e.target === settingsEl) closeSettings(); }); // a click outside the box closes it

// Keyboard: Space pause, + / - speed, Esc clears the selection, N new random world (not while typing in the seed box)
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];
window.addEventListener('keydown', e => {
  if (MapDraw.key(e)) return;
  if (e.key === 'Escape' && !settingsEl.hidden) { closeSettings(); return; }
  if (e.key === 'Escape' && GodPanel.open) { GodPanel.toggle(false); return; }
  if (e.target.tagName === 'INPUT' || !settingsEl.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  const sel = document.getElementById('speed');
  if (e.key === ' ') { e.preventDefault(); setPaused(!paused); }
  else if (e.key === '+' || e.key === '=' || e.key === '-') {
    const k = clamp(SPEEDS.indexOf(speed) + (e.key === '-' ? -1 : 1), 0, SPEEDS.length - 1);
    speed = SPEEDS[k]; sel.value = String(speed); restartTimer();
  } else if (e.key === 'Escape') { BoxSelect.clear(); selected = -1; selectedCity = null; lastLegend = ''; updateLegend(); updateInfo(); }
  else if (e.key === 'n' || e.key === 'N') newWorld('');
});

applyStaticText();
resize();
function worldFromAddress() { // the address may name a world: #seed=... and, for a drawn or changed one, &map=... and &edit=..., the starts of its nations &start=..., the version of the generator &gen=... (missing: an address from before version 3) and the laws of god mode (&god=...)
  const m = /^#seed=([^&]+)(?:&map=(\w+))?(?:&edit=(\w+))?(?:&start=(\w+))?(?:&gen=(\d))?(?:&god=([\w.-]+))?/.exec(location.hash) || [], drawn = m[2] ? decodeSketch(m[2]) : null, changed = m[3] ? decodeSketch(m[3], true) : null; let seed = ''; try { seed = decodeURIComponent(m[1] || ''); } catch (e) { /* (not an address of ours) */ }
  decodeGod(m[6]); GodPanel.build(); newWorld(seed, drawn && sketchLand(drawn) >= SKETCH_MIN_LAND ? drawn : null, decodeStarts(m[4]), m[1] ? clamp(+m[5] || 2, 1, MAP_GEN) : MAP_GEN, changed);
}
worldFromAddress();
window.addEventListener('hashchange', worldFromAddress); // another address was put in while the page is open (our own changes of it do not come here)
window.addEventListener('load', () => { resize(); draw(); });

// Animation loop: effects (explosions, naval battles) and the close-up views keep moving between simulation ticks
let lastAnim = 0;
let quick = false; // drawing costs next to nothing here: every frame of the screen instead of every second one
// Does the loop draw by itself? Then nobody asks for frames of his own: on top of those of the loop they left no time between two frames, and all that was to be done there went into the frames
const animating = () => lodOf(cam.scale) >= 3 || !paused;
function animLoop(now) {
  requestAnimationFrame(animLoop);
  quick = usualMs < (quick ? 14 : 11) && drawLoad < 3; const gapMs = (quick ? 16.6 : Math.max(33, drawMs * 1.25)) - 5; // a slow draw spaces the animation out (at most about 80% of the time is spent drawing; 5 ms less, as the screen shows a frame only every 17 ms: one that was due a moment later waited for a whole one more)
  if (!state || now - lastAnim < gapMs || now - lastDrawAt < gapMs * 0.6 || document.hidden) return;
  refreshTip(); // an open tooltip follows the numbers as they change (the drawn army count eases between years)
  const lod = lodOf(cam.scale), t = playNow();
  state.effects = state.effects.filter(e => t - e.t0 < EFFECT_LIFE[e.kind]);
  if (animating() || (lod >= 2 && (state.effects.length || state.corps.length || state.fades.length || state.fires.size || state.wrecks.length || state.battles.length))) { lastAnim = now; timedDraw(); }
}
requestAnimationFrame(animLoop);
