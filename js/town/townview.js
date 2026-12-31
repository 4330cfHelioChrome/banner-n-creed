// ---------- TownView: level of detail 5, the town view (from TOWN_ZOOM px per tile) ----------
// Puts the layers together: ground chunks -> surf -> nation tint and borders -> walkers, animals, carts, armies
// -> object chunks (houses, trees, walls) -> smoke, sails, gulls, ships, battles -> names. It does not use the pixel-art layer
// (reading that back at this size would be far too slow): everything is a ready-made picture at 1 art pixel = scale / 64.
const TownView = (() => {
  let ready = false; const stones = { of: null, n: 0 };
  function draw(now) {
    const s = cam.scale;
    ctx.imageSmoothingEnabled = false;
    ensureTerrainCache();
    if (fineGround.world !== world) drawGroundCache(-1); { const t0 = performance.now(); const go = framePaint(); ready = TownGround.update(share(paintTime()), true); if (go) spent(t0); } if (!ready) unfinished('ground', ms => cam.scale >= TOWN_ZOOM && !TownGround.update(ms)); else if (stillFor > 3) { idleWork('ahead', ms => cam.scale >= TOWN_ZOOM && (TownGround.ahead(ms) || woodsAhead(ms))); idleWork('towns', ms => cam.scale >= TOWN_ZOOM && TownMini.follow(ms)); } // (the far picture of the town keeps up, for whoever zooms out again)
    if (!TownGround.whole) safeDraw(TownMini.update, false); // no picture of a town at all yet: a small one is ready long before its ground
    if (!TownGround.whole) { // the level before shows wherever a chunk is not ready yet: only there while one zooms, else painted once (`drawStill`)
      if (zooming) { ctx.save(); ctx.clip(TownGround.gaps()); before(s, now); ctx.restore(); } else drawStill('before', fineGround.ver + '|' + forestVer + '|' + TownMini.version(), () => before(s, now), 900);
    }
    const wait = TownGround.whole ? 0 : 200; const at = performance.now(); drawStill('ground', TownGround.version(), () => TownGround.draw('g', now), wait, parts('g', now, at));
    Batch.begin(canvas.width, canvas.height); safeDraw(RiverFlow.draw, 5, now); safeDraw(RiverFlow.lap, 5, now); Batch.end(); TownGround.draw('surf', now);
    const N = world.size, x = -cam.x * s + canvas.width / 2, y = -cam.y * s + canvas.height / 2;
    ctx.globalAlpha = Math.min(1, 0.07 * SETTINGS.tint); ctx.imageSmoothingEnabled = true; /* (no hard squares on the water of a mouth) */ ctx.drawImage(terrainCache.tint.cv, x, y, N * s, N * s); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false;
    if (stones.of !== terrainCache.borders) { stones.of = terrainCache.borders; stones.n++; } drawStill('stones', stones.n + '', () => borders(s), 400); // (hundreds of stones that never move: one picture)
    safeDraw(TownLife.under, now);
    drawStill('tall', TownGround.version(), () => TownGround.draw('o', now), wait, parts('o', now, at));
    safeDraw(TownLife.over, now);
  }
  // (at: one time for both layers. Each looked at the clock for itself, so the ground of a chunk could show without its houses)
  const parts = (layer, now, at) => ({ at, now: TownGround.version, due: (since) => TownGround.whole && TownGround.came() > since /* (nothing lies under the gaps any more: a chunk that filled one has to show at once, or the place is black) */, paint: (since) => TownGround.draw(layer, now, since) });
  function before(s, now) { drawGroundCache(0); safeDraw(drawRoutes, 4, now); safeDraw(forest, s); safeDraw(TownMini.draw, 'm'); }
  function forest(s) { const w = canvas.width / 2 / s, h = canvas.height / 2 / s, N = world.size; if (s >= SETTINGS.treeZoom) drawForest(Math.max(0, Math.floor(cam.x - w) - 1), Math.min(N - 1, Math.ceil(cam.x + w)), Math.max(0, Math.floor(cam.y - h) - 1), Math.min(N - 1, Math.ceil(cam.y + h)), s, 4, null); } // the woods of the level before, until the chunks are ready
  function borders(s) { // borders between two nations as rows of painted stones (not along the sea or free land)
    const b = terrainCache.borders, N = world.size, w = Math.max(2, Math.round(s / 24)), col = ['#d8cfb8', '#e0483a', '#e0b43c', '#e0483a'], q = s / 4;
    for (let k = 0; k < b.length; k += 3) {
      const i = b[k], x = i % N, y = (i / N) | 0, j = b[k + 1] ? i + N : i + 1, px = (x - cam.x) * s + canvas.width / 2, py = (y - cam.y) * s + canvas.height / 2;
      if (px < -s || py < -s || px > canvas.width || py > canvas.height || state.owner[i] < 0 || state.owner[j] < 0 || isWater(world, x, y) || isWater(world, j % N, (j / N) | 0)) continue;
      for (let e = 0; e < 4; e++) { if (b[k + 2] === 3 && e & 1) continue; const X = Math.round(b[k + 1] ? px + (e + 0.3) * q : px + s - w / 2), Y = Math.round(b[k + 1] ? py + s - w / 2 : py + (e + 0.3) * q); ctx.fillStyle = '#2a241c'; ctx.fillRect(X - 1, Y - 1, w + 2, w + 2); ctx.fillStyle = col[b[k + 2]]; ctx.fillRect(X, Y, w, w); }
    }
  }
  // While the camera rests at the level before, the middle of the screen is painted for this one between the frames, so it is there when one zooms in
  function prebake() { if (cam.scale > TOWN_ZOOM * 0.7) TownGround.ahead(6); else if (stillFor > 3 && !laterJobs.size) idleWork('ahead', ms => lodOf(cam.scale) === 4 && stillFor > 3 && TownGround.ahead(ms)); }
  return { draw, prebake, get ready() { return ready; } };
})();
