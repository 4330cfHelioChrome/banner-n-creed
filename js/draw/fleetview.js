// ---- fleets in the picture (render-only) ----
// Every hull of a fleet, war ship or escort, has a place of its own: under way in the formation of the fleet, along the course the flag ship really sailed, in a battle
// in the shape of its side's tactic (`marchShip` and `seaShape` in tactics.js are the shapes). Here only the places are worked out, once a frame (`arrange`, called before the ships
// are moved); `updateShipVisual` in render.js lets each hull sail there by itself (`takePlace`), with the pace and the turning circle of any other ship.
// spot(hull) = { t (frame), x, y, a (heading), bt, foe (hull it fires at), burn (a fire ship) } or null
const FleetView = (() => {
  const spots = new WeakMap(), plans = new WeakMap(), P = [0, 0], Q = [0, 0];
  const X = (o) => o.px ?? o.vx, Y = (o) => o.py ?? o.vy;
  const put = (o, now, x, y, a, bt) => { let s = spots.get(o); if (!s) spots.set(o, s = { foe: null, look: 0 }); if (s.bt !== bt) { s.foe = null; s.burn = false; } s.t = now; s.x = x; s.y = y; s.a = a; s.bt = bt; return s; };
  const spot = (o, now) => { const s = spots.get(o); return s && s.t === now ? s : null; };
  // as far toward its place as there is water (bx, by = where the hulls come from), and off the works of a port
  function afloat(sh, bx, by, x, y) {
    [x, y] = SeaRoom.reach(bx, by, x, y, 0.6);
    for (const C of portCharts) if (TownHarbor.room(C, x, y) < 40) [x, y] = TownHarbor.open(C, x, y, 40); P[0] = x; P[1] = y; return P;
  }
  // In a strait or before a port the places of a whole fleet may shrink to one and the same spot, and eight hulls pushed each other about there for good. Who finds his place taken gets
  // the nearest free one on open water round it (`alt` = which one, kept as long as it will do, so that nobody hops to and fro).
  const ROUND = []; for (const [r, n] of [[1.5, 8], [3, 14], [4.5, 20], [6, 26]]) for (let k = 0; k < n; k++) ROUND.push([Math.cos(k / n * 2 * Math.PI + r) * r, Math.sin(k / n * 2 * Math.PI + r) * r]);
  function room(o, now, p, taken) {
    const free = (x, y, r) => !taken.some(t => Math.abs(t[0] - x) < r && Math.hypot(t[0] - x, t[1] - y) < r), s = spots.get(o), was = s && now - s.t < 3000 && s.alt || 0, good = (k, r) => { const x = p[0] + ROUND[k][0], y = p[1] + ROUND[k][1]; return free(x, y, r) && SeaRoom.room(x, y) > 0.5 && SeaRoom.clear(p[0], p[1], x, y, 0.15) && !portCharts.some(C => TownHarbor.room(C, x, y) < 30) ? [x, y] : null; };
    let alt = 0, q = p; if (!free(p[0], p[1], was ? 0.7 : 0.35)) { if (was && (q = good(was - 1, 1))) alt = was; else { q = null; for (let k = 0; k < ROUND.length && !q; k++) if ((q = good(k, 1.4))) alt = k + 1; q = q || p; } } taken.push(q); return [q, alt];
  }
  function march(F, now) {
    const f = F.ships[0], m = shipMoves.get(f); if (!m || !f.mates || f.battle || fighting.has(f)) return; const bait = F.wile && F.wile.bait || [], H = [];
    for (const s of F.ships) if (s.mates && !bait.includes(s) && !s.battle && !fighting.has(s)) { H.push([s, s]); for (const e of s.mates) H.push([e, s]); } const form = fleetMarch(F), tr = m.tr, taken = [[X(f), Y(f)]];
    H.forEach(([o, sh], q) => {
      if (!q) return; const [lat, back] = marchShip(form, q, H.length), u = m.u - back, over = Math.max(0, tr[2] - u), v = Math.max(u, tr[2]); trailSmooth(tr, v, P, false); trailSmooth(tr, v + 0.7, Q, false); let dx = Q[0] - P[0], dy = Q[1] - P[1], l = Math.hypot(dx, dy); if (l < 0.15) { dx = Math.cos(m.a); dy = Math.sin(m.a); l = 1; } dx /= l; dy /= l;
      const bx = P[0], by = P[1], [[x, y], alt] = room(o, now, afloat(sh, bx, by, bx - dx * over - dy * lat, by - dy * over + dx * lat).slice(), taken); put(o, now, x, y, Math.atan2(dy, dx), null).alt = alt;
    });
  }
  const RANKED = { scales: 1, wedge: 1, column: 1, ring: 1, wheel: 1 }; // these are filled from the flag ship outward, the others from the left wing to the right
  function lineUp(ships) { const L = [], R = [], all = []; ships.forEach((s, k) => { const h = [s, ...s.mates].map(o => [o, s]); all.push(...h); if (!k) L.push(...h); else if (k & 1) R.push(...h); else L.unshift(...h.reverse()); }); return { rank: all, line: [...L, ...R] }; }
  function battle(bt, now) {
    let W = plans.get(bt); if (!W) { if (seaSides(bt).some(s => !s.mates || s.vx === undefined)) return; const way = (s, fx, fy) => { const m = shipMoves.get(s), d = m ? -Math.cos(m.a) * fy + Math.sin(m.a) * fx : 1; return d < 0 ? -1 : 1; }; plans.set(bt, W = { S: [lineUp(bt.A), lineUp(bt.B)], sd: [way(bt.a, bt.ux, bt.uy), way(bt.b, -bt.ux, -bt.uy)], g: 7, t: now }); }
    const F = seaFights.get(bt), p = F ? F.p : clamp((state.year - bt.start) / bt.dur, 0, 1), dt = Math.min(0.3, Math.max(0, (now - W.t) / 1000)), L = []; W.t = now; if (!F || F.met) W.g += (3 - W.g) * (1 - Math.exp(-dt * 0.9)); const g = W.g;
    for (let q = 0; q < 2; q++) {
      const E = W.S[1 - q].line.length, e = RANKED[q ? bt.ta : bt.tb] ? Math.min(3.5, E * 0.35) : (E / (E > 18 ? 3 : E > 9 ? 2 : 1) - 1) * 0.97, form = q ? bt.tb : bt.ta, other = q ? bt.ta : bt.tb, H = RANKED[form] ? W.S[q].rank : W.S[q].line, d = q ? -1 : 1, fx = bt.ux * d, fy = bt.uy * d; let mate = 0;
      H.forEach(([o, sh], k) => {
        const [sx, ahead, h] = seaShape(form, k, H.length, p, W.sd[q], other === 'board' && form === 'board' ? g * 0.6 + 0.5 : g, e); let y = ahead; const burn = form === 'fire' && o !== sh && mate++ < 2; if (burn) y += formEase(p, 0.06, 0.4) * (g - 0.8 - y);
        const f = y - g / 2, x = bt.cx + fx * f - fy * sx, z = bt.cy + fy * f + fx * sx; L.push({ o, sh, q, burn, close: form === 'board' || other === 'board' || burn, x, y: z, a: Math.atan2(fy * Math.cos(h) + fx * Math.sin(h), fx * Math.cos(h) - fy * Math.sin(h)), gone: F ? fighting.get(sh) !== bt : sh.dead });
      });
    }
    for (let it = 0; it < 4; it++) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { // two never have the same place
      const a = L[i], b = L[j]; if (a.gone || b.gone) continue; const r = a.q === b.q ? 1.4 : a.close || b.close ? 0.85 : 1.8; let dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) > r || Math.abs(dy) > r) continue; const l = Math.hypot(dx, dy) || 0.01; if (l >= r) continue; const k = (r - l) / l * 0.5; dx *= k; dy *= k; a.x -= dx; a.y -= dy; b.x += dx; b.y += dy;
    }
    let there = 0, all = 0; const [mx, my] = SeaRoom.open(bt.cx, bt.cy, 0.7); for (const e of L) {
      if (e.gone) continue; const [x, y] = afloat(e.sh, mx, my, e.x, e.y), s = put(e.o, now, x, y, e.a, bt); s.burn = e.burn; all++; if (Math.hypot(X(e.o) - x, Y(e.o) - y) < 2.4) there++;
      const f = s.foe && L.find(z => z.o === s.foe); if (!f || f.gone || now > s.look) { s.look = now + 1600 + (all * 137) % 700; let best = null, bd = 1e9; for (const z of L) if (z.q !== e.q && !z.gone) { const d = Math.hypot(X(z.o) - X(e.o), Y(z.o) - Y(e.o)) - (z.o === s.foe ? 0.7 : 0); if (d < bd) { bd = d; best = z.o; } } s.foe = best; }
    }
    W.ready = all ? there / all : 1;
  }
  function arrange(now) {
    const done = new Set(); for (const bt of seaFights.keys()) if (bt.fleet) { done.add(bt); battle(bt, now); } for (const bt of state.battles) if (bt.fleet && !done.has(bt)) battle(bt, now);
    if (lodOf(cam.scale) >= 3) for (const F of state.fleets || []) if (F.ships.length > 1 && F.ships.some(s => shipOnView(s, 16))) march(F, now);
  }
  return { arrange, spot, ready: (bt) => (plans.get(bt) || { ready: 0 }).ready || 0 };
})();
