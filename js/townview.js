// ---------- TownView: level of detail 5, the town view (from TOWN_ZOOM px per tile) ----------
// Puts the layers together: ground chunks -> surf -> nation tint and borders -> walkers, animals, carts, armies
// -> object chunks (houses, trees, walls) -> smoke, sails, gulls, ships, battles -> names. It does not use the pixel-art layer
// (reading that back at this size would be far too slow): everything is a ready-made picture at 1 art pixel = scale / 64.
const TOWN_ZOOM = 36;
const TownView = (() => {
  let ready = false;
  function draw(now) {
    const s = cam.scale;
    ctx.imageSmoothingEnabled = false;
    ensureTerrainCache();
    drawGroundCache(-1); ready = TownGround.update(ready ? 10 : 24);
    if (!TownGround.whole) { drawGroundCache(0); safeDraw(TownMini.draw, 'm', 16); } // the coarser ground and small towns show wherever a chunk is not ready yet
    if (TownGround.whole) drawStill('ground', TownGround.version(), () => TownGround.draw('g', now)); else TownGround.draw('g', now);
    TownGround.draw('surf', now);
    const N = world.size, x = -cam.x * s + canvas.width / 2, y = -cam.y * s + canvas.height / 2;
    ctx.globalAlpha = Math.min(1, 0.07 * SETTINGS.tint); ctx.drawImage(terrainCache.tint.cv, x, y, N * s, N * s); ctx.globalAlpha = 1;
    borders(s);
    safeDraw(TownLife.under, now);
    if (TownGround.whole) drawStill('tall', TownGround.version(), () => TownGround.draw('o', now)); else TownGround.draw('o', now);
    safeDraw(TownLife.over, now);
    if (!ready) requestDraw();
  }
  function borders(s) { // borders between two nations as rows of painted stones (not along the sea or free land)
    const b = terrainCache.borders, N = world.size, w = Math.max(2, Math.round(s / 24)), col = ['#d8cfb8', '#e0483a', '#e0b43c'], q = s / 4;
    for (let k = 0; k < b.length; k += 3) {
      const i = b[k], x = i % N, y = (i / N) | 0, j = b[k + 1] ? i + N : i + 1, px = (x - cam.x) * s + canvas.width / 2, py = (y - cam.y) * s + canvas.height / 2;
      if (px < -s || py < -s || px > canvas.width || py > canvas.height || state.owner[i] < 0 || state.owner[j] < 0 || isWater(world, x, y) || isWater(world, j % N, (j / N) | 0)) continue;
      for (let e = 0; e < 4; e++) { const X = Math.round(b[k + 1] ? px + (e + 0.3) * q : px + s - w / 2), Y = Math.round(b[k + 1] ? py + s - w / 2 : py + (e + 0.3) * q); ctx.fillStyle = '#2a241c'; ctx.fillRect(X - 1, Y - 1, w + 2, w + 2); ctx.fillStyle = col[b[k + 2]]; ctx.fillRect(X, Y, w, w); }
    }
  }
  function prebake() { if (cam.scale > TOWN_ZOOM * 0.8) TownGround.update(6); } // start painting shortly before the level is reached
  return { draw, prebake, get ready() { return ready; } };
})();
