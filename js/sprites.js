// Hand-made pixel sprites (render-only). Each sprite is a list of rows, one character per pixel ('.' = empty); the
// letters are looked up in SPR_PAL, and 'T'/'t' (team colour and its shade), 'W'/'w' (wall) and 'R'/'r' (roof) are
// filled in per call. A sprite is painted once into a tiny canvas per colour set (spriteCanvas) and stamped with one
// drawImage. In the close-up the objects are drawn into the pixel-art layer (render.js), where one sprite pixel is one
// art pixel and the layer adds the dark outline; trees are drawn on the ground, so their outline ('o') is part of the sprite.
const SPR_PAL = {
  L: '#a8784a', B: '#7a5230', b: '#4f3420', k: '#22170e', // wood light / mid / dark, dark lines and gun ports
  X: '#f3ecd8', x: '#cfc4a8', Y: '#e0bc62', y: '#b38c3a', // white and yellow sails with their shade
  Q: '#b08a52', q: '#7a5a30', // crates
  G: '#f5e6a8', D: '#4a321c', C: '#7d6b52', // window light, door, chimney
  M: '#b8bec6', m: '#6f767e', P: '#f0d2a8', h: '#5a3d22', // metal light / dark, skin, hair
  F: '#5aaa44', f: '#2f7a2c', g: '#1d5420', n: '#5a3d22', o: '#0f240f', // tree leaves light / mid / dark, trunk, tree outline
  J: '#3f8a3a', j: '#1d5a26', i: '#123a17', // dense forest leaves
};
const SPRITES = {
  // ships: 16 art px wide (the longship 20, the barge 14, the fishing boat 8); `deck` = the row drawn at the hull top
  cog: { deck: 11, rows: ['.......bTTT.....', '.......bTT......', '..XXXXXbXXXXX...', '..XXXXXbXXXXx...', '..TTTTTbTTTTt...', '..XXXXXbXXXXx...', '..XXXXXbXXXXx...', '...xxxxbxxxx....', '.......b........', '.......b........', '.LLL...b...LLLL.', '.BBBBBBBBBBBBBB.', '.TTTTTTTTTTTTTT.', '..BBkBBBkBBBkB..', '...bbbbbbbbbb...', '.....bbbbbb.....'] },
  caravel: { deck: 9, rows: ['....bTT.........', '....bYY.....bT..', '....bYYY....bYY.', '....bYYYY...bYYy', '....bYYYYy..bYYy', '....bYYYYYy.bYyy', '....byyyyyy.b...', '....b.......b...', 'LL..b.......bLL.', 'BBBBBBBBBBBBBBBB', 'TTTTTTTTTTTTTTTT', '.BBkBBBBkBBBBkB.', '..bbbbbbbbbbbb..', '....bbbbbbbb....'] },
  sloop: { deck: 9, rows: ['.......bTT......', '.......bX.......', '......XbXX......', '......XbXXX.....', '.....XXbXXXx....', '.....XXbXXXXx...', '....XXXbXXXXXx..', '....xxxbxxxxxx..', '.......b........', '..BBBBBBBBBBBB..', '..TTTTTTTTTTTT..', '...bbbbbbbbbb...', '.....bbbbbb.....'] },
  galleon: { deck: 10, rows: ['....bTT....bTT..', '..XXbXX...XXbXX.', '..XXbXX...XXbXx.', '..xxbxx...xxbxx.', '.XXXbXXX.XXXbXXx', '.XXXbXXX.XXXbXXx', '.TTTbTTT.TTTbTTt', '.xxxbxxx.xxxbxxx', '....b......b.LLL', 'LL..b......bLLLL', 'bbbbbbbbbbbbbbbb', 'TTTTTTTTTTTTTTTT', 'bkbbkbbkbbkbbkbb', '.bbbbbbbbbbbbbb.', '...bbbbbbbbbb...'] },
  longship: { deck: 8, rows: ['.........bTT........', '.....TTXXbTTXX......', '.....TTXXbTTXX......', '.....TTXXbTTXX......', '.....ttxxbttxx......', '.........b..........', '.B.......b........B.', '.BB......b.......BB.', '..BBBBBBBBBBBBBBBB..', '..BMTMTMTMTMTMTMBB..', '...bbbbbbbbbbbbbb...', '.....bbbbbbbbbb.....'] },
  barge: { deck: 7, rows: ['.........bT...', '.........bX...', '........XbXX..', '.......XXbXXX.', '.......xxbxxx.', '.QQqQQ...b....', '.QqQQq.QQb....', 'BBBBBBBBBBBBBB', 'TTTTTTTTTTTTTT', '.bbbbbbbbbbbb.'] },
  boat: { deck: 4, rows: ['....b...', '....bX..', '...XbXX.', '...xbxx.', 'BBBBBBBB', '.bbbbbb.'] },
  // cottages, 7 px wide, bottom row = the ground
  house0: { rows: ['...r.C.', '..RRrC.', '.RRRRr.', 'RRRRRRr', 'WWWWWWw', 'WGWDWGw', 'WWWDWWw'] },
  house1: { rows: ['...R...', '..RRr..', '.RRRRr.', 'RRRRRRr', 'bWWbWWb', 'bGWbWGb', 'bWWDWWb', 'bbbDbbb'] },
  house2: { rows: ['.C.....', '.CRRRr.', 'RRRRRRr', 'rrrrrrr', 'WGWWDWw', 'WWWWDWw'] },
  // a soldier (feet on the bottom row) and a townsperson
  soldier: { rows: ['.mM.', '.PP.', 'TTTT', 'TttT', '.tt.', '.b.b'] },
  person: { rows: ['.h.', '.P.', 'TTT', 'TtT', 'b.b'] },
  // trees with their outline baked in (they are drawn on the ground, outside the pixel-art layer)
  tree: { rows: ['..oooo..', '.oFFffo.', 'oFFfffgo', 'oFfffggo', 'offfgggo', '.oggggo.', '..onno..', '..onno..', '...oo...'] },
  pine: { rows: ['...oo...', '..oFfo..', '..offo..', '.oFffgo.', '.offggo.', 'oFfffggo', 'ooggggoo', '..onno..', '...oo...'] },
  treeD: { rows: ['..oooo..', '.oJJjjo.', 'oJJjjjio', 'oJjjjiio', 'ojjjiiio', '.oiiiio.', '..onno..', '..onno..', '...oo...'] },
  pineD: { rows: ['...oo...', '..oJjo..', '..ojjo..', '.oJjjio.', '.ojjiio.', 'oJjjjiio', 'ooiiiioo', '..onno..', '...oo...'] },
};

const spriteCache = new Map();
// The sprite `name` painted with the given colours: { cv, w, h }. `col` = team colour, `wall`/`roof` for cottages.
function spriteCanvas(name, col, wall, roof) {
  const key = name + '|' + (col || '') + '|' + (wall || '') + '|' + (roof || '');
  let sp = spriteCache.get(key);
  if (sp) return sp;
  const def = SPRITES[name], rows = def.rows, h = rows.length, w = rows[0].length;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d'), team = col || '#888888';
  const pal = Object.assign({}, SPR_PAL, { T: team, t: mixColor(team, '#000000', 0.35), W: wall || '#e6d9b8', w: mixColor(wall || '#e6d9b8', '#5a4a30', 0.3), R: roof || '#a4472f', r: mixColor(roof || '#a4472f', '#000000', 0.35) });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      c.fillStyle = pal[ch]; c.fillRect(x, y, 1, 1);
    }
  sp = { cv, w, h, deck: def.deck || 0 };
  spriteCache.set(key, sp);
  return sp;
}
// Stamp a sprite with its top-left corner at (x, y) (screen coordinates); one sprite pixel = `px` screen pixels.
// Inside the pixel-art layer the corner is snapped to the art pixel grid, so the sprite pixels match the layer's pixels.
function drawSprite(sp, x, y, px, flip) {
  if (artOn) { x = (Math.round(x * artK + artTx) - artTx) / artK; y = (Math.round(y * artK + artTy) - artTy) / artK; }
  if (!flip) { ctx.drawImage(sp.cv, x, y, sp.w * px, sp.h * px); return; }
  ctx.save(); ctx.translate(x + sp.w * px, y); ctx.scale(-1, 1); ctx.drawImage(sp.cv, 0, 0, sp.w * px, sp.h * px); ctx.restore();
}
