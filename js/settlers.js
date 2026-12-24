// ---------- Settlers: how a new town begins (render-only, LOD 2-5) ----------
// The simulation knows where a train of settlers is (`state.treks`, realm.js). Here it is drawn as people, carts and cattle that walk there one after the
// other, and, once they have arrived, as the camp in which they live until the first houses stand: tents round a fire, the carts, people at work.
const Settlers = (() => {
  const { h2 } = Pix3D, A = TOWN_ART, CANVAS = [0xb8a582, 0xa8906a, 0xc4b494], CARTS = [['cover', 0.55], ['timber', 1.45], ['cover', 2.35]], LENGTH = 4.2;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  let trains = [], forState = null, last = -1, seed = 0;
  // Everybody in the train: [how far behind its head, aside, what]
  const crowd = Array.from({ length: 24 }, (_, k) => { const h = h2(k, 1, 301); return [k < 3 ? k * 0.12 : 0.3 + k * 0.155 + h * 0.08, (k & 1 ? 1 : -1) * (0.1 + h2(k, 2, 301) * 0.08), k > 19 ? (k & 1 ? 'cow' : 'goat') : h < 0.36 ? 'woman' : h < 0.54 ? 'child' : 'man']; });

  // How many tiles of the way lie in the old town (they are not drawn among its houses)
  function edge(t) { const c = t.from, own = new Set(c.footprint.slice(0, c.size).concat((c.castle && c.castle.region) || [])); let k = 0; for (let i = 0; i < t.path.length - 6; i++) if (own.has(t.path[i])) k = i; return k; }
  function step(now) { // the picture follows the simulation softly; whoever has arrived in it still walks the rest of the way in the picture
    if (now === last && forState === state) return; const dt = Math.min(0.4, Math.max(0, (now - last) / 1000)); last = now; if (forState !== state) { forState = state; trains = []; }
    const live = new Set(state.treks || []); for (const t of live) if (!trains.some(e => e.t === t)) trains.push({ t, out: edge(t), id: seed = (seed + 37) % 9973, d: t.i > 1.5 ? t.i : 0, v: 0, gone: 0, al: 1 });
    trains = trains.filter(e => {
      const n = e.t.path.length - 1, on = live.has(e.t); if (!on && !e.t.city) { e.al -= dt * 0.8; return e.al > 0; }
      const to = on ? e.t.i : n + LENGTH, want = clamp((to - e.d) * 1.6, -3, 3); e.v += (want - e.v) * Math.min(1, dt * 2.5); e.d += e.v * dt; e.gone += Math.min(Math.abs(e.v), 0.45 / Math.max(1, playRate())) * dt; return on || e.d < n + LENGTH - 0.05;
    });
  }
  // A place u tiles along the way
  const at = (e, u) => routePoint(routeCurve(e.t), clamp(u, 0, e.t.path.length - 1)), near = (e, seen) => { const p = at(e, e.d); return seen(p[0], p[1], LENGTH + 1); };
  const fade = (e, u) => e.al * clamp((u - e.out) * 1.6) * clamp((e.t.path.length - 1.35 - u) * 2.2); // they come out at the edge of the old town and spread out at the new place

  function draw(now, plans, tools) {
    step(now); const { stand, seen, beast } = tools, put = (q, x, y) => stand(q, x, y, 0, false), figure = TownFolk.figure;
    for (const e of trains) {
      if (!near(e, seen)) continue; const sd = e.t.back ? -1 : 1, moving = Math.abs(e.v) > 0.05, legs = e.gone * A / 2.1;
      for (const [cargo, off] of CARTS) {
        const u = e.d - off, al = fade(e, u); if (al <= 0) continue; ctx.globalAlpha = al; const r = Wagons.drive(put, (d) => at(e, u - d * sd), cargo, 1, e.gone, e.id + off * 9 | 0, moving); if (r) heard('cart', r.x, r.y);
      }
      crowd.forEach(([off, side, what], k) => {
        const u = e.d - off, al = fade(e, u); if (al <= 0) return; const a = at(e, u), b = at(e, u + 0.2), c = at(e, u - 0.2), dx = (b[0] - c[0]) * sd, dy = (b[1] - c[1]) * sd, l = Math.hypot(dx, dy) || 1, x = a[0] - dy / l * side, y = a[1] + dx / l * side; if (!seen(x, y, 0.4)) return;
        ctx.globalAlpha = al; const st = moving ? Math.floor(legs + k * 1.7) & 3 : 4, view = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 2) : 0; heard('stepsdirt', x, y);
        if (what === 'cow' || what === 'goat') stand(beast(what, st & 1), x, y, 0, dx > 0);
        else stand(figure((h2(e.id, k, 302) * 160) | 0, view, st, what === 'child' ? '' : ['staff', 'pack', 'sack', 'basket', 'wood'][k % 5], what), x, y, 0, view === 0 && dx < 0);
      });
    }
    ctx.globalAlpha = 1; for (const p of plans) if (!p.c.village && !p.c.fort) camp(p, now, tools);
  }
  // The camp: it is pitched tent by tent when they arrive and taken down again one by one as the houses are finished
  const UP = 55, DOWN = 190, year = () => state.year;
  const camping = (c) => c.level < 3 && c.born > 0 && c.gone === undefined && year() - c.born < DOWN && !c.ruins.size;
  function camp(p, now, tools) {
    const c = p.c; if (!camping(c) || !tools.seen(c.x + 0.5, c.y + 0.5, 2) || castleBesieged(state, c)) return; const { stand, beast, tent, smoke } = tools, y0 = year() - c.born, X = p.plaza.x / A, Y = p.plaza.y / A, sd = p.seed, figure = TownFolk.figure;
    const dry = (x, y) => TownGround.wetness(x * A, y * A) < 0.4 && !TownGround.river(x * A, y * A, 4), show = (k, n) => clamp((y0 - 4 - k / n * UP * 0.6) / 5) * clamp((DOWN - 70 + k / n * 66 - y0) / 6);
    const tents = [[-0.3, -0.2, 0], [0.3, -0.22, 1], [-0.36, 0.17, 1], [0.35, 0.2, 0], [0.02, -0.34, 2]];
    tents.forEach(([dx, dy, v], k) => { const al = show(k, 5); if (al <= 0 || !dry(X + dx, Y + dy)) return; ctx.globalAlpha = al; stand(tent(CANVAS[(k + sd) % 3 | 0], v), X + dx, Y + dy); });
    [['cover', -0.62, 0.02], ['timber', 0.62, 0.02]].forEach(([cargo, dx, dy], k) => { const al = show(k, 2), x = X + dx, y = Y + dy; if (al <= 0 || !dry(x, y)) return; ctx.globalAlpha = al; Wagons.drive((q, a, b) => stand(q, a, b, 0, false), (d) => [x - d * Math.sign(dx) * 0.4, y - d * 0.9], cargo, 1, 0, sd % 97 + k, false); });
    const al = show(0.5, 1); if (al <= 0) { ctx.globalAlpha = 1; return; } ctx.globalAlpha = al; if (dry(X, Y + 0.05)) { stand(HouseFire.flame(0, Math.floor(now / 62) + sd), X, Y + 0.05); smoke(X, Y + 0.05, 12, (now / 2600) % 1); }
    // people: some sit talking by the fire, the others fetch and carry between the carts and the edge of the camp
    for (let k = 0; k < 9; k++) {
      const h = h2(sd, k, 303), look = (h * 160) | 0, sort = h < 0.35 ? 'woman' : h < 0.5 ? 'child' : 'man'; if (k < 3) { const a = k * 2.1 + h; ctx.globalAlpha = al; stand(figure(look, a % 6.28 > 3.14 ? 1 : 2, 4, '', sort), X + Math.cos(a) * 0.13, Y + 0.05 + Math.sin(a) * 0.1); continue; }
      const T = 5200 + h * 3800, w = now / T + h * 9, q = Math.floor(w), f = clamp((w - q) * 1.7), spot = (m) => (m & 1 ? [X + (k & 1 ? 0.5 : -0.5), Y + 0.02 + h2(k, m, 304) * 0.1] : [X + (h2(k, m, 305) - 0.5) * 1.5, Y + (h2(k, m, 306) < 0.5 ? -0.42 : 0.4) + h2(k, m, 307) * 0.12]), a = spot(q), b = spot(q + 1), x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, go = f < 1; if (!dry(x, y)) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], view = go && Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : 2) : 0, work = !go && !(q & 1) && sort === 'man'; if (work) heard('build', x, y);
      ctx.globalAlpha = al; stand(figure(look, view, go ? Math.floor(f * Math.hypot(dx, dy) * A / 2.1) & 3 : work ? (Math.floor(now / 330 + k) & 1 ? 5 : 6) : 4, go && q & 1 && sort !== 'child' ? ['wood', 'sack', 'basket'][k % 3] : '', sort), x, y, 0, view === 0 && dx < 0);
    }
    if (dry(X + 0.5, Y + 0.32)) stand(beast('cow', 0), X + 0.52, Y + 0.33, 0, sd & 1 === 1); ctx.globalAlpha = 1;
  }
  // The distant views: carts (LOD 3) or dots (LOD 2)
  function far(lod, now) {
    step(now); const s = cam.scale, W = canvas.width / 2, H = canvas.height / 2;
    for (const e of trains) for (const [cargo, off] of CARTS) {
      const u = e.d - off, al = fade(e, u); if (al <= 0) continue; const p = at(e, u), q = at(e, u + 0.3 * (e.t.back ? -1 : 1)), x = (p[0] - cam.x) * s + W, y = (p[1] - cam.y) * s + H; if (x < -20 || y < -20 || x > W * 2 + 20 || y > H * 2 + 20) continue; ctx.globalAlpha = al;
      if (lod === 2) { ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); ctx.fillStyle = '#f4ead0'; ctx.fillRect(x - 0.5, y - 0.5, 2, 1); } else drawFarCart(cargo, 1, Math.atan2(q[1] - p[1], q[0] - p[0]), x, y, e.gone);
    }
    ctx.globalAlpha = 1;
  }
  return { draw, far, camping, get trains() { return trains; } };
})();
