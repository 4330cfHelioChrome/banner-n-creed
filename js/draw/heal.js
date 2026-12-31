// ---------- Heal: pictures the browser has thrown away ----------
// While a tab lies in the background for long (a phone above all), the browser may take back the memory of its canvases: they come back empty and nobody says so.
// All that is painted once and kept (ground, trees, towns, sprites) was black then, and came back only where something happened to change. So every kept picture
// says here how it is painted again: `pixels` from the numbers it was made of (they lie in normal memory and are never lost), `by` with a function. When the page
// comes back `check` looks at a few pictures known to be painted; if one of them is empty all are painted again at once, before the next frame.
const Heal = (() => {
  let all = [], most = 4000; const how = new WeakMap(), parts = []; // all: WeakRefs, oldest first (a picture made from another one comes after it)
  function note(cv, fn) { if (!how.has(cv)) { all.push(new WeakRef(cv)); if (all.length > most) { all = all.filter(r => r.deref()); most = Math.max(4000, all.length * 2); } } how.set(cv, fn); return cv; }
  const put = (cv, c) => { if (c.length >= cv.width * cv.height) cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(c.buffer, c.byteOffset, cv.width * cv.height * 4), cv.width, cv.height), 0, 0); };
  const pixels = (cv, c) => note(cv, c), by = (cv, paint) => note(cv, paint);
  // Modules with pictures of their own: { probe(add): add(canvas, x, y) names places that are never empty, heal(): paint everything again }
  const module = (m) => parts.push(m);
  let probe = null;
  function lost() { // is one of the pictures empty? One pixel of each is copied into a small canvas, which is read once
    const L = []; for (const m of parts) if (m.probe) m.probe((cv, x, y) => { if (cv && cv.width && L.length < 256) L.push([cv, x, y]); }); if (!L.length) return false;
    if (!probe) { probe = document.createElement('canvas'); probe.width = 256; probe.height = 1; } const c = probe.getContext('2d'); if (c.isContextLost && c.isContextLost()) return false; // (nothing can be painted yet: asked again later)
    c.clearRect(0, 0, 256, 1); c.imageSmoothingEnabled = false; L.forEach(([cv, x, y], k) => c.drawImage(cv, x, y, 1, 1, k, 0, 1, 1)); const d = c.getImageData(0, 0, L.length, 1).data;
    for (let k = 0; k < L.length; k++) if (d[k * 4 + 3] < 128) return true; return false;
  }
  function heal() {
    for (const r of all) { const cv = r.deref(), h = cv && how.get(cv); if (!h) continue; try { if (typeof h === 'function') { const c = cv.getContext('2d'); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); h(cv); c.restore(); } else put(cv, h); } catch (e) { console.error('heal', e); } }
    for (const m of parts) { try { m.heal(); } catch (e) { console.error('heal', e); } } api.count++;
  }
  function check() { if (document.hidden || !lost()) return; heal(); if (typeof draw === 'function') draw(); }
  // The memory may be taken a moment after the page has come back, so it is looked at some times
  let timers = []; const soon = () => { timers.forEach(clearTimeout); timers = [0, 250, 1000, 3000, 8000].map(ms => setTimeout(check, ms)); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(); }); addEventListener('pageshow', (e) => { if (e.persisted) soon(); }); addEventListener('focus', soon);
  const api = { pixels, by, module, heal, check, soon, put, count: 0 }; return api;
})();
