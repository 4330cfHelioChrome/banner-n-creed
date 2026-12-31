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
  // drawn back toward open water until the whole hull floats, and off the works of a port
  function afloat(sh, bx, by, x, y) {
    if (!hullOnWater(sh, x, y, 1.1)) { let lo = 0, hi = 1; for (let k = 0; k < 5; k++) { const q = (lo + hi) / 2; if (hullOnWater(sh, bx + (x - bx) * q, by + (y - by) * q, 1.1)) lo = q; else hi = q; } x = bx + (x - bx) * lo; y = by + (y - by) * lo; }
    for (const C of portCharts) if (TownHarbor.room(C, x, y) < 40) [x, y] = TownHarbor.open(C, x, y, 40); P[0] = x; P[1] = y; return P;
  }
  function march(F, now) {
    const f = F.ships[0], m = shipMoves.get(f); if (!m || !f.mates || f.battle || fighting.has(f)) return; const bait = F.wile && F.wile.bait || [], H = [];
    for (const s of F.ships) if (s.mates && !bait.includes(s) && !s.battle && !fighting.has(s)) { H.push([s, s]); for (const e of s.mates) H.push([e, s]); } const form = fleetMarch(F), tr = m.tr;
    H.forEach(([o, sh], q) => {
      if (!q) return; const [lat, back] = marchShip(form, q, H.length), u = m.u - back, over = Math.max(0, tr[2] - u), v = Math.max(u, tr[2]); trailSmooth(tr, v, P, false); trailSmooth(tr, v + 0.7, Q, false); let dx = Q[0] - P[0], dy = Q[1] - P[1], l = Math.hypot(dx, dy); if (l < 0.15) { dx = Math.cos(m.a); dy = Math.sin(m.a); l = 1; } dx /= l; dy /= l;
      const bx = P[0], by = P[1], [x, y] = afloat(sh, bx, by, bx - dx * over - dy * lat, by - dy * over + dx * lat); put(o, now, x, y, Math.atan2(dy, dx), null);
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
    let there = 0, all = 0; for (const e of L) {
      if (e.gone) continue; const [x, y] = afloat(e.sh, bt.cx, bt.cy, e.x, e.y), s = put(e.o, now, x, y, e.a, bt); s.burn = e.burn; all++; if (Math.hypot(X(e.o) - x, Y(e.o) - y) < 2.4) there++;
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
