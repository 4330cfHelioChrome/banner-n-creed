// ---------- Morph: how a finished picture turns into a newer one (render-only) ----------
// The pictures of woods, towns and ground are painted whole (townground.js, townmini.js, drawForest). Were the new one shown at once, or faded in, all
// trees and houses on it would change in one lump. So every pixel knows whose it is (`owner`, a number made of the place of a tree, a house, a
// piece of wall), and every owner has a pace of its own and its own moment in a round of SPAN ms that goes on for ever: one tree after the other
// grows, one house after the other rises from the ground up (what goes, goes from the top down). Pictures side by side agree on it, as the number
// comes from the place alone, and a still newer picture may come at any time: whoever has not had its turn yet has it at the same moment.
const Morph = (() => {
  const { h2, soft } = Pix3D, SPAN = 5600, SLOTS = 64, FULL = 64; // SLOTS: steps of the whole change (one byte per pixel); FULL: height over which something rises
  const span = () => Math.max(2600, SPAN / Math.sqrt(Math.max(1, typeof speed === 'number' ? speed : 1)));
  const hot = new Set(); // owners that change at once: what fire or guns have broken does not wait
  // What is being built changes slowly enough to be seen, and has a shorter round of its own (WORK steps, about as long as it takes until the next picture is there): were all
  // begun with the new picture, dozens of houses of a growing town came up in the same second and then none for a long time. rising: until when (ms) an owner counts as being built, noted whenever it is painted unfinished
  const rising = new Float64Array(65536), KEEP = 14000, WORK = 56; let nowAt = 0; const builds = (id) => rising[id] > nowAt;
  function owner(x, y, now = false, unfinished = false) { const id = 1 + ((h2(Math.round(x * 4), Math.round(y * 4), 211) * 65534) | 0); if (now) hot.add(id); else if (hot.size) hot.delete(id); if (unfinished) rising[id] = performance.now() + KEEP; return id; }
  const first = new Uint8Array(65536), pace = new Uint8Array(65536); for (let i = 1; i < 65536; i++) { first[i] = 2 + h2(i, 3, 212) * 46; pace[i] = 3 + h2(i, 4, 213) * 11; }
  const STEPS = SLOTS + 14, late = (id, up) => (up * (builds(id) ? 12 + (pace[id] & 7) : pace[id])) | 0; // up: 0-1, how late within its own change. (One that begins at the end of the round goes on beyond it)
  // (lead: ms until it shall begin. Pictures side by side need the same one, or whoever stands on the edge changes in one of them a round later)
  // The clock of the rounds: `begin()` is taken when a change is worked out, `slot(b)` = how many steps have gone by since then (all is done at STEPS)
  const begin = (lead = 0) => { const ms = span(); return { ms, at: Math.floor(performance.now() / ms * SLOTS) + Math.min(40, Math.ceil(lead / ms * SLOTS)) }; }, slot = (b) => Math.floor(performance.now() / b.ms * SLOTS) - b.at;
  let at0 = 0, run = 0; const after = (s) => 1 + ((s - at0) % SLOTS + SLOTS) % SLOTS, goes = new Uint32Array(65536), waits = new Uint32Array(65536);
  // An owner whose moment is just now is asked: is the rest of an earlier change still to come (then it goes on), or does something new begin? Something
  // new waits for the next round. Else the battlements would come now and the wall under them a round later
  const lasts = (id) => (builds(id) ? 12 + (pace[id] & 7) : pace[id]), since = (id) => { const r = builds(id) ? WORK : SLOTS; return ((at0 - first[id]) % r + r) % r; }; // (since: steps since its last moment began)
  function ask(id, up, pending) { const e = since(id); if (!e || e > lasts(id)) return; if (late(id, up) < e) waits[id] = run; else if (pending) goes[id] = run; }
  function turn(id, up) { if (hot.has(id)) return 1; const e = since(id), l = late(id, up); return goes[id] === run && waits[id] !== run && l >= e ? 1 + l - e : 1 + (e ? (builds(id) ? WORK : SLOTS) - e : 0) + l; }
  // A house rises from the ground up, but a tree is whole at every size: built up like a wall it would stand there with its top cut off. So the pixels of
  // a plant carry an order of their own (1-255, in the bits above the owner): how far out they lie from its foot, against the edge of its shape in that
  // direction. It grows out from the foot on all sides, and shrinks back the same way
  const RAYS = 180;
  function order(p) { // p = a picture {c, w, h, ax, ay}: foot at (ax, ay)
    if (p.ord) return p.ord; const { c, w, h, ax, ay } = p, far = new Float32Array(RAYS), o = p.ord = new Uint8Array(w * h), mod = (r) => ((r % RAYS) + RAYS) % RAYS;
    const each = (fn) => { for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (c[i] >>> 24) { const X = x - ax, Y = y - ay - 1; fn(i, Math.hypot(X, Y), (Math.atan2(Y, X) / 6.2832 + 0.5) * RAYS); } };
    each((i, d, r) => { const a = 0.6 / Math.max(1, d) / 6.2832 * RAYS; for (let k = Math.round(r - a); k <= Math.round(r + a); k++) if (d > far[mod(k)]) far[mod(k)] = d; }); // (a pixel covers a wide angle near the foot, a narrow one far out)
    each((i, d, r) => { o[i] = Math.max(1, Math.min(255, Math.ceil(d / (far[mod(Math.round(r))] || 1) * 255))); });
    return o;
  }
  // Outlines are drawn after everything else and belong to nobody yet: they go with what they surround
  function spread(c, who, w, h) { for (let i = 0, n = w * h; i < n; i++) if (c[i] && !who[i]) who[i] = who[i + 1] || who[i + w] || who[i - 1] || who[i - w] || 0; }
  let T = new Uint8Array(0); const count = new Uint32Array(STEPS + 1);
  function sorted(n) { // the changed pixels in the order of their moments
    count.fill(0); let all = 0; for (let i = 0; i < n; i++) if (T[i]) { count[T[i]]++; all++; } const at = new Uint32Array(STEPS + 1), idx = new Uint32Array(all); let s = 0; for (let k = 1; k <= STEPS; k++) { at[k - 1] = s; s += count[k]; } at[STEPS] = s;
    const p = at.slice(); for (let i = 0; i < n; i++) if (T[i]) idx[p[T[i] - 1]++] = i; return { at, idx, n: all };
  }
  function moment(a, b, i, v0, v1, pending, asking) {
    const W0 = a.who[i], W1 = b.who[i], w0 = W0 & 65535, w1 = W1 & 65535, z0 = v0 && w0 ? a.z[i] : -1, z1 = v1 && w1 ? b.z[i] : -1, comes = z1 >= z0 || w0 === w1, id = (comes ? w1 : w0) || w1 || w0, o = (comes ? W1 || W0 : W0 || W1) >>> 16, u = o ? o / 255 : Math.min(1, Math.max(z0, z1, 0) / FULL); // whoever stands in front has changed
    return asking ? ask(id, comes ? u : 1 - u, pending) : turn(id, comes ? u : 1 - u);
  }
  function rest(a, b, c0, c1, n, left) { // the pixels an earlier change has not come to yet
    if (!left || left.cur.length !== n) return; const { at, idx } = left.plan; for (let k = at[left.k]; k < idx.length; k++) { const i = idx[k]; if (c0[i] !== c1[i] && (a.who[i] || b.who[i])) moment(a, b, i, c0[i], c1[i], true, true); }
  }
  // a, b = pictures {c: colours, who, z: height over the ground} before and after; left = the layer of an earlier change that this one breaks off, if there is one
  function things(a, b, n, t, left) { at0 = t.at; run++; nowAt = performance.now();
    if (T.length < n) T = new Uint8Array(n); const c0 = a.c, c1 = b.c;
    for (let i = 0; i < n; i++) if (c0[i] !== c1[i]) moment(a, b, i, c0[i], c1[i], false, true); rest(a, b, c0, c1, n, left);
    for (let i = 0; i < n; i++) {
      T[i] = c0[i] === c1[i] ? 0 : moment(a, b, i, c0[i], c1[i]);
    }
    return sorted(n);
  }
  // (a, b with heights: a picture with ground and things in one)
  function floor(c0, c1, a, b, w, h, X, Y, q, t, left, soon) { at0 = t.at; run++; nowAt = performance.now(); // the ground: shadows go with what casts them (it stands to their left), the rest creeps over it in patches. q: art pixels per pixel
    const n = w * h; if (T.length < n) T = new Uint8Array(n);
    if (a.z) { for (let i = 0; i < n; i++) if (c0[i] !== c1[i] && (a.who[i] || b.who[i])) moment(a, b, i, c0[i], c1[i], false, true); rest(a, b, c0, c1, n, left); }
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (c0[i] === c1[i]) { T[i] = 0; continue; } let id = 0; if (soon && soon[i]) { T[i] = soon[i] > 1 ? after(soon[i] - 2) : 1 + (h2(X + x, Y + y, 216) * 15 | 0); continue; } /* a new road, or (2-62) a field that is ploughed and sown furrow by furrow */ if (a.z && (a.who[i] || b.who[i])) { T[i] = moment(a, b, i, c0[i], c1[i]); continue; } for (let k = 0; k <= 15 && !id; k += q) { const g = k / q, X1 = x - g, y1 = y - ((g * 0.3) | 0); if (X1 < 0 || y1 < 0) break; const j = y1 * w + X1; id = (b.who[j] || a.who[j]) & 65535; }
      T[i] = id ? turn(id, 0.3) : after((soft(X + x * q, Y + y * q, 30, 214) * 0.8 + h2((X + x * q) | 0, (Y + y * q) | 0, 215) * 0.2) * 60 | 0);
    }
    return sorted(n);
  }
  // A picture on its way: cv = its canvas, cur = the pixels shown on it (changed in place), also = more arrays to bring along [[now, new], ...]
  const view = (c, w, h) => new ImageData(new Uint8ClampedArray(c.buffer, c.byteOffset, w * h * 4), w, h);
  const layer = (cv, cur, next, w, h, plan, also = []) => ({ c2: cv.getContext('2d'), img: view(cur, w, h), cur, next, w, plan, also, k: 0 });
  function step(l, slot) { // bring a layer to this slot; true when something changed
    if (slot < 1) return false;    const { at, idx } = l.plan, a = at[l.k], b = at[Math.min(STEPS, slot)]; if (b <= a) { l.k = Math.max(l.k, Math.min(STEPS, slot)); return false; }
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let k = a; k < b; k++) { const i = idx[k], x = i % l.w, y = (i / l.w) | 0; l.cur[i] = l.next[i]; for (const [p, q] of l.also) p[i] = q[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    l.k = Math.min(STEPS, slot); l.c2.putImageData(l.img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1); return true;
  }
  // The picture beside this one is new already: whoever reaches over to it (side 0 left, 1 right, 2 top, 3 bottom) changes at once, and the ground near the edge runs into the other
  function settle(things, floor, S, side) {
    const at = (u, q) => (side < 2 ? u * S + (side ? S - 1 - q : q) : (side === 3 ? S - 1 - q : q) * S + u), c = things.cur, n = things.next, [w0, w1] = things.also[0], who = new Set();
    for (let q = 0; q < 3; q++) for (let u = 0; u < S; u++) { const i = at(u, q); if (c[i] !== n[i]) { if (w0[i]) who.add(w0[i] & 65535); if (w1[i]) who.add(w1[i] & 65535); } }
    if (who.size) { for (let i = 0; i < c.length; i++) if (c[i] !== n[i] && (who.has(w0[i] & 65535) || who.has(w1[i] & 65535))) { c[i] = n[i]; for (const [p, q] of things.also) p[i] = q[i]; } things.c2.putImageData(things.img, 0, 0); }
    let any = false; for (let q = 0; q < 26; q++) for (let u = 0; u < S; u++) { const i = at(u, q); if (floor.cur[i] !== floor.next[i] && h2(u, q, 217) > q / 26) { floor.cur[i] = floor.next[i]; any = true; } } if (any) floor.c2.putImageData(floor.img, 0, 0);
  }
  // What a picture shows (`open`) once the changes are over that a newer picture broke into (`olds`: { open, at }). In a growing town one change follows
  // the other for ever: before this it was never brought up to date, and no builder was to be seen at the first houses
  const seen = (p) => { while (p.olds && p.olds.length && slot(p.olds[0].at) >= STEPS) p.open = p.olds.shift().open; return p; };
  return { seen, STEPS, order, settle, begin, slot, owner, spread, things, floor, layer, view, step };
})();
