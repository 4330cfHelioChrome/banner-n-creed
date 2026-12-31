// ---------- boxselect.js: a box drawn over the map with the mouse, and what is inside it ----------
// Right-drag, Shift + drag, or the button beside the gear and then a normal drag (also with one finger). The box is kept in map tiles, so it
// stays on its piece of land while the camera moves; the side panel counts what is inside again with every refresh. It only reads `state`.
const BoxSelect = (() => {
  const LINES = 12, el = document.getElementById('box'), btn = document.getElementById('boxBtn');
  let box = null, from = null, armed = false, countedAt = 0; // box: { x0, y0, x1, y1 } in tiles; from: where the drag began; armed: the next drag draws a box
  const at = (cx, cy) => { const [mx, my] = dotAt(cx, cy); return [clamp((mx - canvas.width / 2) / cam.scale + cam.x, 0, MAP_SIZE), clamp((my - canvas.height / 2) / cam.scale + cam.y, 0, MAP_SIZE)]; };
  function arm(on) { armed = on; btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); canvas.style.cursor = on ? 'crosshair' : ''; }
  function begin(cx, cy) { const [x, y] = at(cx, cy); from = { x, y, cx, cy, moved: false }; hideTip(); }
  function move(cx, cy) {
    if (!from.moved && Math.hypot(cx - from.cx, cy - from.cy) < 5) return;
    from.moved = true; const [x, y] = at(cx, cy); box = { x0: Math.min(x, from.x), y0: Math.min(y, from.y), x1: Math.max(x, from.x), y1: Math.max(y, from.y) }; place();
    if (performance.now() - countedAt > 120) { countedAt = performance.now(); show(); }
  }
  function end() { const moved = from && from.moved; from = null; if (moved) { arm(false); show(); } else if (box) { clear(); updateInfo(); } return moved; }
  function show() { selected = -1; selectedCity = null; lastLegend = ''; updateLegend(); updateInfo(); }
  function clear() { box = from = null; arm(false); place(); }
  function place() { // lays the frame over its piece of the map (called after every draw)
    if (!box) { el.style.display = 'none'; return; }
    const W = canvas.width, H = canvas.height, s = cam.scale, X = (v) => Math.round(clamp((v - cam.x) * s + W / 2, -8, W + 8)), Y = (v) => Math.round(clamp((v - cam.y) * s + H / 2, -8, H + 8)), x = X(box.x0), y = Y(box.y0);
    el.style.display = 'block'; el.style.left = x * DOT + 'px'; el.style.top = y * DOT + 'px'; el.style.width = (X(box.x1) - x) * DOT + 'px'; el.style.height = (Y(box.y1) - y) * DOT + 'px';
  }
  const inside = (x, y) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
  function share(tiles, n) { // how much of a town lies in the box (0-1), by its built tiles
    let k = 0; n = Math.min(n, tiles.length); for (let i = 0; i < n; i++) if (inside(tiles[i] % MAP_SIZE + 0.5, ((tiles[i] / MAP_SIZE) | 0) + 0.5)) k++; return n ? k / n : 0;
  }
  function count() {
    const N = MAP_SIZE, o = { land: new Map(), res: new Array(8).fill(0), towns: [], villages: 0, townPop: 0, ruralPop: 0, garrison: 0, trades: new Map(), corps: [], camps: [], field: 0, ships: [], aboard: 0 };
    for (let y = Math.max(0, Math.ceil(box.y0 - 0.5)); y < N && y + 0.5 <= box.y1; y++) for (let x = Math.max(0, Math.ceil(box.x0 - 0.5)); x < N && x + 0.5 <= box.x1; x++) { const i = y * N + x, w = state.owner[i]; if (w >= 0) o.land.set(w, (o.land.get(w) || 0) + 1); o.res[world.res[i]]++; }
    const work = (name, people) => { if (name && name !== 'None') o.trades.set(name, (o.trades.get(name) || 0) + people); };
    for (const c of state.cities) {
      const q = share(c.footprint, c.size); if (!q) continue; const pop = c.pop * q, army = c.army * q;
      o.towns.push({ c, q, pop, army }); o.townPop += pop; o.garrison += army; if (!c.fort) work(c.industry, pop);
    }
    for (const v of state.villages || []) { const q = share(v.ground, villageSize(v)); if (!q) continue; o.villages++; o.ruralPop += v.pop * q; work(RES_NAMES[v.res], v.pop * q); }
    for (const a of state.corps || []) if (inside(a.vx ?? a.x, a.vy ?? a.y)) { const men = Math.round(a.vtr ?? a.troops); o.corps.push({ a, men }); o.field += men; }
    for (const l of state.landings || []) if (inside(l.x + 0.5, l.y + 0.5)) { o.camps.push(l); o.field += l.troops; }
    for (const sh of state.ships) if (inside((sh.vx ?? sh.x) + 0.5, (sh.vy ?? sh.y) + 0.5)) { const men = sh.kind === 'trade' ? 0 : Math.round(sh.troops || 0); o.ships.push({ sh, men }); o.aboard += men; }
    o.towns.sort((p, q) => q.pop - p.pop || q.army - p.army); o.corps.sort((p, q) => q.men - p.men); o.ships.sort((p, q) => q.men - p.men);
    return o;
  }
  const num = (v) => Math.round(v).toLocaleString(), flag = (id) => { const n = state.nations[id]; return n ? `<img class="flag" src="${n.url}" alt="${n.name}" title="${n.name}"> ` : ''; };
  const spot = (x, y) => `${t('near', { c: nearestCityName(state, x, y) })} (${Math.floor(x)}, ${Math.floor(y)})`;
  function group(title, rows, total = rows.length) { return rows.length ? `<div class="group"><b>${title} (${total})</b>${rows.slice(0, LINES).map(r => `<div class="line">${r}</div>`).join('')}${total > LINES ? `<div class="line"><i>${t('boxMore', { n: total - LINES })}</i></div>` : ''}</div>` : ''; }
  function html() {
    const o = count(), people = o.townPop + o.ruralPop, land = [...o.land].sort((p, q) => q[1] - p[1]), trades = [...o.trades].sort((p, q) => q[1] - p[1]).slice(0, 3), sum = [...o.trades.values()].reduce((p, q) => p + q, 0);
    const res = o.res.map((c, k) => [k, c]).filter(([k, c]) => k && c).sort((p, q) => q[1] * RES_VALUE[q[0]] - p[1] * RES_VALUE[p[0]]).slice(0, 4).map(([k, c]) => `${term(RES_NAMES[k])} ${c}`).join(', ');
    return `<h3>${t('boxTitle')}</h3><div>${t('boxSize', { w: Math.round(box.x1 - box.x0), h: Math.round(box.y1 - box.y0) })}</div>` +
      `<div>${t('population')}: ${num(people)}<br><i>${t('boxPeople', { c: num(o.townPop), v: num(o.ruralPop), k: o.villages })}</i></div>` +
      `<div>${t('army')}: ${num(o.garrison + o.field + o.aboard)}<br><i>${t('boxForces', { g: num(o.garrison), f: num(o.field), s: num(o.aboard) })}</i></div>` +
      `<div>${t('mainIndustry')}: ${trades.filter(([, v]) => v / sum >= 0.005).map(([k, v]) => `${term(k)} ${Math.round(v / sum * 100)}%`).join(', ') || t('none')}</div><div>${t('resources')}: ${res || t('none')}</div>` +
      group(t('nations'), land.map(([id, k]) => `${flag(id)}${state.nations[id].name} · ${t('boxTiles', { n: k })}`)) +
      group(t('boxTowns'), o.towns.map(({ c, q, pop, army }) => `${flag(state.owner[c.y * MAP_SIZE + c.x])}${c.name}${c.fort ? ' (' + t('fortress') + ')' : ''}${q < 0.995 ? ' <i>' + t('boxShare', { p: Math.max(1, Math.round(q * 100)) }) + '</i>' : ''}<br>${c.fort ? '' : `${t('population')} ${num(pop)} · `}${t('army')} ${num(army)}${c.fort ? '' : ' · ' + term(c.industry)}`)) +
      group(t('boxArmies'), [...o.corps.map(({ a, men }) => `${flag(a.nation)}${t('soldiers')} ${num(men)}<br>${spot(a.vx ?? a.x, a.vy ?? a.y)}<br>→ ${corpsGoal(a)}`), ...o.camps.map(l => `${flag(l.nation)}${t('boxCamp')} · ${t('soldiers')} ${num(l.troops)}<br>${spot(l.x, l.y)}`)]) +
      group(t('boxShips'), o.ships.map(({ sh, men }) => { const to = shipGoal(sh); return `${flag(sh.nation)}${shipType(sh)}${sh.kind === 'trade' ? '' : ` · ${t('soldiers')} ${num(men)}`}<br>${spot(sh.vx ?? sh.x, sh.vy ?? sh.y)}${to ? '<br>→ ' + to : ''}`; }));
  }
  btn.addEventListener('click', () => { arm(!armed); btn.blur(); });
  return { begin, move, end, clear, place, html, get on() { return !!box; }, get dragging() { return !!from; }, get armed() { return armed; } };
})();
