// Batch: many small pictures (people, soldiers, carts, flames, smoke) put together in memory and brought to the screen as one. Handing the browser every
// figure (and every strip of a half hidden one) on its own took up to 1800 calls a frame from hundreds of little canvases; here their pixels are copied into one
// buffer of the size of the screen, and only the rows in use go to the screen, a band at a time. Decoration only, no simulation state.
const Batch = (() => {
  const BAND = 64; let W = 0, H = 0, buf = null, img = null, cvs = [], turn = 0, on = false, lo = [], hi = [], count = 0; // lo, hi: the used columns of each band
  let G = false; // the graphics card does it (gpu.js): only where the picture goes straight to the screen, as the pixel-art layer lies in normal memory
  function begin(w, h) {
    G = SETTINGS.gpu && ctx.canvas === canvas && GpuBatch.begin(w, h); if (G) { on = true; return; }
    if (!cvs.length) for (let k = 0; k < 4; k++) { const cv = document.createElement('canvas'); cvs.push({ cv, c: cv.getContext('2d', { willReadFrequently: true }) }); }
    if (w !== W || h !== H || !buf) { W = w; H = h; for (const q of cvs) { q.cv.width = w; q.cv.height = h; } img = new ImageData(w, h); buf = new Uint32Array(img.data.buffer); lo = new Array(Math.ceil(h / BAND)).fill(1e9); hi = lo.map(() => -1); } else if (on) wipe(); // (left over from an error)
    on = true; count = 0;
  }
  function wipe() { for (let b = 0; b < lo.length; b++) if (hi[b] >= 0) { for (let y = b * BAND, e = Math.min(H, y + BAND); y < e; y++) buf.fill(0, y * W + lo[b], y * W + hi[b]); lo[b] = 1e9; hi[b] = -1; } }
  // The pixels of a picture (`px`, its own size w x h) at the size it has on the screen, kept until the zoom changes; shrunk by mean values, enlarged by the nearest pixel
  function scaled(p, q, flip, soft) {
    let m = p.bt; if (!m || m.q !== q || m.soft !== soft) m = p.bt = { q, soft, w: Math.max(1, Math.ceil(p.w * q)), h: Math.max(1, Math.ceil(p.h * q)), a: null, b: null }; const have = flip ? m.b : m.a; if (have) return m;
    const { w, h } = m, out = new Uint32Array(w * h), s = p.px, pw = p.w, ph = p.h, kx = pw / w, ky = ph / h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      if (!soft || (kx <= 1 && ky <= 1)) { const u = Math.min(pw - 1, ((x + 0.5) * kx) | 0); v = s[Math.min(ph - 1, ((y + 0.5) * ky) | 0) * pw + (flip ? pw - 1 - u : u)]; }
      else {
        const x0 = x * kx, x1 = Math.min(pw, x0 + kx), y0 = y * ky, y1 = Math.min(ph, y0 + ky); let r = 0, g = 0, b = 0, a = 0, n = 0;
        for (let j = y0 | 0; j < y1; j++) { const fy = Math.min(j + 1, y1) - Math.max(j, y0); for (let i = x0 | 0; i < x1; i++) { const f = fy * (Math.min(i + 1, x1) - Math.max(i, x0)), t = s[j * pw + (flip ? pw - 1 - i : i)], ta = (t >>> 24) * f; n += f; if (!ta) continue; a += ta; r += (t & 255) * ta; g += (t >> 8 & 255) * ta; b += (t >> 16 & 255) * ta; } }
        if (a > 0) v = (Math.round(a / n) << 24 | Math.round(b / a) << 16 | Math.round(g / a) << 8 | Math.round(r / a)) >>> 0;
      }
      out[y * w + x] = v;
    }
    if (flip) m.b = out; else m.a = out; return m;
  }
  function blit(s, sw, u0, v0, u1, v1, X, Y, al) { // the part (u0, v0)-(u1, v1) of a picture whose corner lies at (X, Y)
    if (X + u0 < 0) u0 = -X; if (Y + v0 < 0) v0 = -Y; if (X + u1 > W) u1 = W - X; if (Y + v1 > H) v1 = H - Y; if (u0 >= u1 || v0 >= v1) return;
    for (let b = (Y + v0) / BAND | 0, e = (Y + v1 - 1) / BAND | 0; b <= e; b++) { if (X + u0 < lo[b]) lo[b] = X + u0; if (X + u1 > hi[b]) hi[b] = X + u1; }
    const A = al >= 0.998 ? 256 : Math.round(al * 256);
    for (let v = v0; v < v1; v++) for (let i = v * sw + u0, e = v * sw + u1, d = (Y + v) * W + X + u0; i < e; i++, d++) {
      const t = s[i], ta = t >>> 24; if (!ta) continue; if (ta === 255 && A === 256) { buf[d] = t; continue; }
      const a = ta * A >> 8, o = buf[d], oa = o >>> 24; if (!oa) { buf[d] = (a << 24 | (t & 0xffffff)) >>> 0; continue; }
      const n = a + ((oa * (255 - a) + 127) / 255 | 0); if (!n) continue; const f = (a << 8) / n | 0, g = 256 - f; // (whole numbers: f of 256 parts are the new colour)
      buf[d] = (n << 24 | ((t & 0xff00ff) * f + (o & 0xff00ff) * g >>> 8 & 0xff00ff) | ((t >> 8 & 255) * f + (o >> 8 & 255) * g & 0xff00)) >>> 0;
    }
  }
  // Put a whole picture down; false: it has no pixels of its own (then it is drawn by itself, after `flush`)
  function put(p, q, flip, soft, X, Y, al) { if (!on || !p.px) return false; if (G) return GpuBatch.put(p, q, flip, soft, X, Y, al); const m = scaled(p, q, flip, soft); blit(flip ? m.b : m.a, m.w, 0, 0, m.w, m.h, X, Y, al); count++; return true; }
  function part(p, q, flip, soft, X, Y, al, u0, v0, u1, v1) { const m = scaled(p, q, flip, soft); blit(flip ? m.b : m.a, m.w, u0, v0, Math.min(m.w, u1), Math.min(m.h, v1), X, Y, al); count++; } // the part (u0, v0)-(u1, v1), in screen pixels
  // A figure that is partly behind something: hid[k] = 1 where its pixel k (w x h, as on the screen) is covered; ghost = how much of it still shines through there
  function masked(p, q, flip, soft, X, Y, al, hid, ghost) {
    const m = scaled(p, q, flip, soft), s = flip ? m.b : m.a, w = m.w, u0 = Math.max(0, -X), v0 = Math.max(0, -Y), u1 = Math.min(w, W - X), v1 = Math.min(m.h, H - Y); if (u0 >= u1 || v0 >= v1) return; count++;
    for (let b = (Y + v0) / BAND | 0, e = (Y + v1 - 1) / BAND | 0; b <= e; b++) { if (X + u0 < lo[b]) lo[b] = X + u0; if (X + u1 > hi[b]) hi[b] = X + u1; }
    const A0 = al >= 0.998 ? 256 : Math.round(al * 256), A1 = Math.round(ghost * 256);
    for (let v = v0; v < v1; v++) for (let i = v * w + u0, e = v * w + u1, d = (Y + v) * W + X + u0; i < e; i++, d++) {
      const t = s[i], ta = t >>> 24; if (!ta) continue; const A = hid[i] ? A1 : A0; if (!A) continue; if (ta === 255 && A === 256) { buf[d] = t; continue; }
      const a = ta * A >> 8, o = buf[d], oa = o >>> 24; if (!oa) { buf[d] = (a << 24 | (t & 0xffffff)) >>> 0; continue; }
      const n = a + ((oa * (255 - a) + 127) / 255 | 0); if (!n) continue; const f = (a << 8) / n | 0, g = 256 - f;
      buf[d] = (n << 24 | ((t & 0xff00ff) * f + (o & 0xff00ff) * g >>> 8 & 0xff00ff) | ((t >> 8 & 255) * f + (o >> 8 & 255) * g & 0xff00)) >>> 0;
    }
  }
  function rect(x, y, w, h, v, al = 1) { // a plain rectangle; v = 0xBBGGRR
    if (G) return GpuBatch.rect(x, y, w, h, v, al);
    if (x < 0) { w += x; x = 0; } if (y < 0) { h += y; y = 0; } w = Math.min(w, W - x); h = Math.min(h, H - y); if (w <= 0 || h <= 0) return; count++; const A = Math.round(al * 255), t = (A << 24 | v) >>> 0;
    for (let b = y / BAND | 0, e = (y + h - 1) / BAND | 0; b <= e; b++) { if (x < lo[b]) lo[b] = x; if (x + w > hi[b]) hi[b] = x + w; }
    for (let j = y; j < y + h; j++) for (let d = j * W + x, e = d + w; d < e; d++) {
      const o = buf[d], oa = o >>> 24; if (A === 255 || !oa) { buf[d] = t; continue; } const n = A + ((oa * (255 - A) + 127) / 255 | 0), f = (A << 8) / n | 0, g = 256 - f;
      buf[d] = (n << 24 | ((v & 0xff00ff) * f + (o & 0xff00ff) * g >>> 8 & 0xff00ff) | ((v >> 8 & 255) * f + (o >> 8 & 255) * g & 0xff00)) >>> 0;
    }
  }
  function flush() { // everything that has been put down so far goes to the screen
    if (on && G) return GpuBatch.flush(); if (!on || !count) return; count = 0; const al = ctx.globalAlpha, sm = ctx.imageSmoothingEnabled; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false;
    let x0 = W, x1 = 0, y0 = H, y1 = 0; for (let b = 0; b < lo.length; b++) if (hi[b] >= 0) { x0 = Math.min(x0, lo[b]); x1 = Math.max(x1, hi[b]); y0 = Math.min(y0, b * BAND); y1 = Math.min(H, (b + 1) * BAND); }
    const q = cvs[turn = (turn + 1) % cvs.length]; q.c.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0); ctx.drawImage(q.cv, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0); // (what the last frames left outside of this part is not drawn)
    ctx.globalAlpha = al; ctx.imageSmoothingEnabled = sm; wipe();
  }
  function end() { flush(); on = G = false; }
  return { begin, put, part, masked, rect, flush, end, get on() { return on; }, get gpu() { return G; } };
})();
