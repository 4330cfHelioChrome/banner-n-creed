// Hand-made pixel sprites (render-only). Each sprite is a list of rows, one character per pixel ('.' = empty); the
// letters are looked up in SPR_PAL, and 'T'/'t' (team colour and its shade), 'W'/'w' (wall) and 'R'/'r' (roof) are
// filled in per call. A sprite is painted once into a tiny canvas per colour set (spriteCanvas) and stamped with one
// drawImage. In the close-up the objects are drawn into the pixel-art layer (render.js), where one sprite pixel is one
// art pixel (1/16 tile) and the layer adds the dark outline; trees are drawn on the ground, so their outline ('o') is
// part of the sprite. Buildings ('b_' + kind) are placed on their tile: centred, standing on the tile's bottom row
// (taller ones reach up into the tile above), unless the sprite gives its own x/y.
const SPR_PAL = {
  L: '#a8784a', B: '#7a5230', b: '#4f3420', k: '#22170e', p: '#8a7355', // wood light / mid / dark, dark lines, planks
  X: '#f3ecd8', x: '#cfc4a8', Y: '#e0bc62', y: '#b38c3a', z: '#efe6d0', // sails and cloth
  Q: '#b08a52', q: '#7a5a30', // crates
  G: '#f5e6a8', D: '#4a321c', C: '#7d6b52', V: '#7ec0e8', K: '#1d1a17', // window light, door, chimney, glass, dark opening
  M: '#b8bec6', m: '#6f767e', P: '#f0d2a8', h: '#5a3d22', // metal light / dark, skin, hair
  S: '#9b958a', s: '#6d6a63', Z: '#c4bfb2', O: '#837d72', // stone, stone shade, stone light, mortar
  A: '#f2c94c', E: '#e0a030', H: '#d9c36a', I: '#ece6d6', '3': '#e8b86a', // gold, orange, hay, off-white, bread
  U: '#a63d2f', u: '#6b2a20', d: '#c0392b', '1': '#ff9a2a', '2': '#ffd24a', // barn red / dark, red, fire
  N: '#8fbf4a', l: '#d8c060', a: '#3d8a35', c: '#c9b78a', e: '#5a8fb8', // field green, wheat, leaves, plaza, water
  F: '#5aaa44', f: '#2f7a2c', g: '#1d5420', n: '#5a3d22', o: '#0f240f', // tree leaves light / mid / dark, trunk, tree outline
  J: '#3f8a3a', j: '#1d5a26', i: '#123a17', // dense forest leaves
};
const orchardRows = (() => { // 3 x 3 fruit trees on grass
  const t = ['NaaN', 'aada', 'aEaa', 'NaaN', 'NnNN'], rows = [];
  for (let band = 0; band < 3; band++) for (const r of t) rows.push('N' + r + 'N' + r + 'N' + r + 'N');
  rows.push('NNNNNNNNNNNNNNNN');
  return rows;
})();
const SPRITES = {
  // ships: 16 art px wide (the longship 20, the barge 14, the fishing boat 8); `deck` = the row drawn at the hull top
  cog: { deck: 11, rows: ['.......bTTT.....', '.......bTT......', '..XXXXXbXXXXX...', '..XXXXXbXXXXx...', '..TTTTTbTTTTt...', '..XXXXXbXXXXx...', '..XXXXXbXXXXx...', '...xxxxbxxxx....', '.......b........', '.......b........', '.LLL...b...LLLL.', '.BBBBBBBBBBBBBB.', '.TTTTTTTTTTTTTT.', '..BBkBBBkBBBkB..', '...bbbbbbbbbb...', '.....bbbbbb.....'] },
  caravel: { deck: 9, rows: ['....bTT.........', '....bYY.....bT..', '....bYYY....bYY.', '....bYYYY...bYYy', '....bYYYYy..bYYy', '....bYYYYYy.bYyy', '....byyyyyy.b...', '....b.......b...', 'LL..b.......bLL.', 'BBBBBBBBBBBBBBBB', 'TTTTTTTTTTTTTTTT', '.BBkBBBBkBBBBkB.', '..bbbbbbbbbbbb..', '....bbbbbbbb....'] },
  sloop: { deck: 9, rows: ['.......bTT......', '.......bX.......', '......XbXX......', '......XbXXX.....', '.....XXbXXXx....', '.....XXbXXXXx...', '....XXXbXXXXXx..', '....xxxbxxxxxx..', '.......b........', '..BBBBBBBBBBBB..', '..TTTTTTTTTTTT..', '...bbbbbbbbbb...', '.....bbbbbb.....'] },
  galleon: { deck: 10, rows: ['....bTT....bTT..', '..XXbXX...XXbXX.', '..XXbXX...XXbXx.', '..xxbxx...xxbxx.', '.XXXbXXX.XXXbXXx', '.XXXbXXX.XXXbXXx', '.TTTbTTT.TTTbTTt', '.xxxbxxx.xxxbxxx', '....b......b.LLL', 'LL..b......bLLLL', 'bbbbbbbbbbbbbbbb', 'TTTTTTTTTTTTTTTT', 'bkbbkbbkbbkbbkbb', '.bbbbbbbbbbbbbb.', '...bbbbbbbbbb...'] },
  longship: { deck: 8, rows: ['.........bTT........', '.....TTXXbTTXX......', '.....TTXXbTTXX......', '.....TTXXbTTXX......', '.....ttxxbttxx......', '.........b..........', '.B.......b........B.', '.BB......b.......BB.', '..BBBBBBBBBBBBBBBB..', '..BMTMTMTMTMTMTMBB..', '...bbbbbbbbbbbbbb...', '.....bbbbbbbbbb.....'] },
  barge: { deck: 7, rows: ['.........bT...', '.........bX...', '........XbXX..', '.......XXbXXX.', '.......xxbxxx.', '.QQqQQ...b....', '.QqQQq.QQb....', 'BBBBBBBBBBBBBB', 'TTTTTTTTTTTTTT', '.bbbbbbbbbbbb.'] },
  boat: { deck: 4, rows: ['....b...', '....bX..', '...XbXX.', '...xbxx.', 'BBBBBBBB', '.bbbbbb.'] },
  // a soldier (feet on the bottom row; the shield and spear are added by drawSoldier) and a townsperson
  soldier: { rows: ['.mMm.', '.mMm.', '.PPP.', 'tTTTt', 'PTTTP', '.TtT.', '.b.b.', '.k.k.'] },
  person: { rows: ['.h.', '.P.', 'TTT', 'TtT', 'b.b'] },
  // trees with their outline baked in (they are drawn on the ground, outside the pixel-art layer)
  tree: { rows: ['..oooo..', '.oFFffo.', 'oFFfffgo', 'oFfffggo', 'offfgggo', '.oggggo.', '..onno..', '..onno..', '...oo...'] },
  pine: { rows: ['...oo...', '..oFfo..', '..offo..', '.oFffgo.', '.offggo.', 'oFfffggo', 'ooggggoo', '..onno..', '...oo...'] },
  treeD: { rows: ['..oooo..', '.oJJjjo.', 'oJJjjjio', 'oJjjjiio', 'ojjjiiio', '.oiiiio.', '..onno..', '..onno..', '...oo...'] },
  pineD: { rows: ['...oo...', '..oJjo..', '..ojjo..', '.oJjjio.', '.ojjiio.', 'oJjjjiio', 'ooiiiioo', '..onno..', '...oo...'] },

  // ---------- buildings (one tile = 16 x 16) ----------
  b_house0: { rows: ['.........CC..', '.....rr..CC..', '....rRRr.CC..', '...rRRRRrCC..', '..rRRRRRRrC..', '.rRRRRRRRRr..', 'rRRRRRRRRRRr.', 'rrrrrrrrrrrr.', '.WWWWWWWWWw..', '.WGGWWWWGGw..', '.WGGWDDWGGw..', '.WWWWDDWWWw..', '.wwwwDDwwww..'] },
  b_house1: { rows: ['.....r.....', '....rRr....', '...rRRRr...', '..rRRRRRr..', '.rRRRRRRRr.', 'rrrrrrrrrrr', 'bWWbWWWbWWb', 'bGWbWGWbWGb', 'bbbbbbbbbbb', 'bWWbWDWbWWb', 'bWGbWDWbGWb', 'bbbbbDbbbbb'] },
  b_house2: { rows: ['..CC..........', '..CCrrrrrrrr..', '..rRRRRRRRRRr.', '.rRRRRRRRRRRRr', 'rrrrrrrrrrrrrr', '.WWWWWWWWWWWw.', '.WGGWWDDWWGGw.', '.WGGWWDDWWGGw.', '.wwwwwDDwwwww.'] },
  b_house3: { rows: ['....rr......', '...rRRr.....', '..rRRRRr....', '.rRRRRRRr...', 'rrrrrrrrrr..', '.WWWWWWWw...', '.WGWDWGWw.aa', '.WWWDWWWwaaa', '.wwwDwwwwbab', 'B.B.B.B.B.B.', 'LLLLLLLLLLLL'] },
  b_townhouse: { rows: ['....rRRr..CC', '...rRRRRr.CC', '..rRRRRRRrCC', '.rRRRRRRRRr.', 'rRRRRRRRRRRr', 'rrrrrrrrrrrr', '.WWWWWWWWWw.', '.WGGWWWWGGw.', '.WGGWWWWGGw.', '.hhhhhhhhhh.', '.WGGWWWWGGw.', '.WGGWDDWGGw.', '.WWWWDDWWWw.', '.wwwwDDwwww.'] },
  b_longhouse: { rows: ['..rrrrrrrrrrrr..', '.rRRRRRRRRRRRRr.', 'rRRRRRRRRRRRRRRr', 'rrrrrrrrrrrrrrrr', '.WWWWWWWWWWWWWw.', '.WGGWWWDDWWWGGw.', '.WWWWWWDDWWWWWw.', '.wwwwwwDDwwwwww.'] },
  b_tavern: { rows: ['...bbbbbbbbbb...', '..bBBBBBBBBBBb..', '.bBBBBBBBBBBBBb.', 'bbbbbbbbbbbbbbbb', '.WWWWWWWWWWWWWwB', '.WGGWWWWWWWGGWwE', '.WGGWWWWWWWGGWwE', '.WWWWWWDDWWWWWw.', '.WWWWWWDDWWWWWw.', '.wwwwwwDDwwwwww.'] },
  b_bakery: { rows: ['..........ss....', '..........ss....', '.....rr...ss....', '....rRRr..ss....', '...rRRRRr.ss....', '..rRRRRRRrss....', '.rRRRRRRRRRr....', '.rrrrrrrrrrr....', '..WWWWWWWWw.....', '..W11WWGGWw..33.', '..W11WWGGWw.3333', '..WWWWDDWWw.BBBB', '..wwwwDDwww.B..B'] },
  b_sawmill: { rows: ['...bbbbbbb....', '..bBBBBBBBb...', '.bBBBBBBBBBb..', 'bbbbbbbbbbbbb.', '.pBpppppBp....', '.pBpMMMpBp.LL.', '.pBpMkMpBpLnnL', '.pBpMMMpBpLnnL', '.pBpppppBp.LL.', '.ppppppppLLLLL', '.........LnLnL'] },
  b_fishery: { rows: ['.b....b.......', '.bbbbbbb......', '.bIEIEIb......', '.bIEIEIb......', '.b.....b...bb.', '.bbbbbbb..bBBb', '.bEIEIEb.bBBBB', '.bEIEIEbbbbbbb', '.b.....b.pppp.', '.b.....b.pKKp.', 'IIIIIII..pKKp.', 'I.I.I.I..pppp.', 'IIIIIII.......'] },
  b_ranch: { rows: ['B...B...B...B..B', 'LLLLLLLLLLLLLLLL', 'BNNNNNNNNNNNNNNB', 'BNNIIIkNNNNNNNNB', 'LNkIkIIINNNNNNNL', 'BNNINNINNNNnnnhB', 'BNNNNNNNNNNnnnnB', 'LNNNNNNNNNNnNNnL', 'BNNNNNNNNNNNNNNB', 'BNNNNIIINNNNNNNB', 'BNNNkIkIINNNNNNB', 'LNNNNINNINNNNNNL', 'BNNNNNNNNNNNNNNB', 'LLLLLLLLLLLLLLLL', 'B...B...B...B..B'] },
  b_mine: { rows: ['......ss........', '.....sSSs...bb..', '....sSZSSs..bMb.', '...sSZZSSSs..b..', '..sSZZSSSSSs.b..', '..sSSbbbbSSSsb..', '.sSSSbKKbSSSSb..', '.sSSSbKKbSSSSSb.', 'sSSSSbKKbSSSSSSs', '.....BBBB.......', '.TT..B..B.......', 'TtTT.B..B.......', 'TTtTT...........'] },
  b_plantation: { rows: ['.dfEfdfEfdfEfdf.', '.ffffffffffffff.', '................', '.EfdfEfdfEfdfEf.', '.ffffffffffffff.', '................', '.dfEfdf....rRr..', '.fffffff..rRRRr.', '.........rRRRRRr', '..........WWDWw.', '.EfdfEf...WGDWw.', '.fffffff..wwwww.'] },
  b_smithy: { rows: ['...........ss...', '...........ss...', '....bbbbbbbss...', '...bBBBBBBBssb..', '..bBBBBBBBBssBb.', '.bbbbbbbbbbbbbbb', '..pppppppppppp..', '..pKKKKpppGGpp..', '..pK11KpppGGpp..', '..pK12KppppDDp..', '..pKKKKppppDDp..', '..pppppppppDDp..', '.............mm.', '............mmmm'] },
  b_church: { rows: ['.......A........', '......AAA.......', '.......A........', '.......R........', '......rRR.......', '......rRR.......', '.....rRRRR......', '.....rRRRR......', '....rrrrrrr.....', '.....ZZZZs......', '.....ZKKKs......', '.....ZKAKs......', '..rRRZZZZsRRr...', '.rRRRZZZZsRRRr..', 'rRRRRZZZZsRRRRr.', 'rrrrrZZZZsrrrrr.', '.ZZZZZZZZZZZZZs.', '.ZVVZZZDDZZZVVs.', '.ZVVZZZDDZZZVVs.', '.ZZZZZZDDZZZZZs.', '.ssssssssssssss.'] },
  b_chapel: { rows: ['.......A........', '......AAA.......', '.......A........', '......rRr.......', '.....rRRRr......', '....rRRRRRr.....', '...rRRRRRRRr....', '..rrrrrrrrrrr...', '...ZZZZZZZZs....', '...ZZVZZZVZs....', '...ZZVZDZVZs....', '...ZZZZDZZZs....', '...ssssDssss....'] },
  b_tower: { rows: ['.......bTTT.....', '.......bTTt.....', '.......b........', '....Z.Z.Z.Z.....', '....ZZZZZZZ.....', '....SSSSSSs.....', '....SSSKSSs.....', '....SSSKSSs.....', '....SSSSSSs.....', '....OOOOOOO.....', '....SSSSSSs.....', '....SSKKSSs.....', '....SSKKSSs.....', '....SSKKSSs.....', '...sssssssss....'] },
  b_market: { rows: ['cccccccccccccccc', 'cdIdIcIdIdcdIdIc', 'cdIdIcIdIdcdIdIc', 'cBBBBcBBBBcBBBBc', 'cBEaBcBdEBcBaEBc', 'cBBBBcBBBBcBBBBc', 'cbccbcbccbcbccbc', 'cccccccccccccccc', 'ccccccZZZZcccccc', 'cccccZeeeeZccccc', 'cccccZeIeeZccccc', 'cccccZeeeeZccccc', 'ccccccZZZZcccccc', 'cccccccccccccccc', 'cccccccccccccccc', 'cccccccccccccccc'] },
  b_warehouse: { rows: ['.bbbbbbbbbbbbbb.', 'bBBBBBBBBBBBBBBb', 'bbbbbbbbbbbbbbbb', '.ppBppppppppBpp.', '.ppBppKKKKppBpp.', '.ppBppKKKKppBpp.', '.ppBppKbbKppBpp.', '.ppBppKbbKppBpp.', '.pppppppppppppp.', 'QQq..........QqQ', 'qQQ..........qQq'] },
  b_farm: { rows: ['NNNNNNNNNNNNNNNN', 'llllllllllllllll', 'NNNNNNNNNNNNNNNN', 'llllllllllllllll', 'NNNNNNNNNNNNNNNN', 'llllllllllllllll', '..........uu....', '.........uUUu...', '........uUUUUu..', '.......uuuuuuuu.', '........UUIIUU..', '........UUIIUU..', '........UUIIUU..'] },
  b_stable: { rows: ['.bbbbbbbbbbbbbb.', 'bBBBBBBBBBBBBBBb', 'bbbbbbbbbbbbbbbb', '.pppppppppppppp.', '.pKKKKKKppppppp.', '.pKKhhhKpppHHHp.', '.pKhhhhKppHHHHp.', '.pKhKKhKppHHHHp.', '.pppppppppppppp.'] },
  b_granary: { rows: ['.....bbbb.......', '....bBBBBb......', '...bBBBBBBb.....', '..bbbbbbbbbb....', '...pppppppp.....', '...ppKKpppp.....', '...ppKKpppp.....', '...bbbbbbbb.....', '...b...b..b.....', '...b...b..b..II.', '...b...b..b.IIII', '............IIII'] },
  b_barn: { rows: ['.......uu.......', '......uUUu......', '.....uUUUUu.....', '....uUUUUUUu....', '...uUUUIIUUUu...', '..uUUUUIIUUUUu..', '.uuuuuuuuuuuuuu.', '..UUUUUUUUUUUU..', '..UUUIIIIIIUUU..', '..UUUIIuuIIUUU..', '..UUUIuIIuIUUU..', '..UUUIuIIuIUUU..', '..UUUIIuuIIUUU..', '..uuuIIIIIIuuu..'] },
  b_orchard: { rows: orchardRows },
  b_guildhall: { rows: ['.......rr.......', '.....rrRRrr.....', '...rrRRRRRRrr...', '.rrRRRRRRRRRRrr.', 'ssssssssssssssss', '.ZZZZZZZZZZZZZZ.', '.ZIZZIZTTZIZZIZ.', '.ZIZZIZTTZIZZIZ.', '.ZIZZIZttZIZZIZ.', '.ZIZZIZKKZIZZIZ.', '.ZIZZIZKKZIZZIZ.', '.ssssssssssssss.', '...ZZZZZZZZZZ...', '..ZZZZZZZZZZZZ..'] },
  b_well: { rows: ['cccccccccccccccc', 'cccccccccccccccc', 'cccccccrrccccccc', 'ccccccrRRrcccccc', 'cccccrRRRRrccccc', 'ccccrrrrrrrrcccc', 'ccccbccccccbcccc', 'ccccbccccccbcccc', 'ccccbccccccbcccc', 'cccSSSSSSSSSSccc', 'ccSSeeeeeeeeSScc', 'ccSeeeeIeeeeeScc', 'ccSSeeeeeeeeSScc', 'cccSSSSSSSSSSccc', 'cccccccccccccccc', 'cccccccccccccccc'] },
  b_windmill: { rows: ['......rRr.......', '.....rRRRr......', '.....IIIIx......', '.....IIIIx......', '....IIIIIIx.....', '....IIKIIIx.....', '....IIIIIIx.....', '...IIIIIIIIx....', '...IIIIIIIIx....', '...IIIDDIIIx....', '..IIIIDDIIIIx...', '..xxxxxxxxxxx...'] },
  // the middle of a city: the capital's keep (with the nation's flag) or a town hall
  b_keep: { rows: ['.......bTTT.....', '.......bTTt.....', '.......b........', '....Z.ZbZ.Z.....', '....ZZZZZZZ.....', '....SSSSSSs.....', '....SSKSKSs.....', '....SSSSSSs.....', 'Z.Z.SSSSSSsZ.Z.Z', 'ZZZZSSSSSSsZZZZZ', 'SSSSSSKKSSsSSSSs', 'SSSSSSKKSSsSSSSs', 'SSKSSSKKSSsSSKSs', 'SSSSSSKKSSsSSSSs', 'ssssssssssssssss'] },
  b_hall: { rows: ['.......rr.......', '......rRRr......', '.....rRRRRr.....', '....rRRRRRRr....', '...rRRRRRRRRr...', '..rrrrrrrrrrrr..', '...ZZZZZZZZZs...', '...ZVVZZZZVVs...', '...ZZZZTTZZZs...', '...ZZZZDDZZZs...', '...ZZZZDDZZZs...', '...ssssDDssss...'] },
};

const spriteCache = new Map();
// The sprite `name` painted with the given colours: { cv, w, h, deck, x, y }. `col` = team colour, `wall`/`roof` for houses.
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
  sp = { cv, w, h, deck: def.deck || 0, x: def.x ?? Math.floor((16 - w) / 2), y: def.y ?? 16 - h };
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
// A flag picture sampled down to w x h pixels (cached per picture), for flags drawn in the pixel-art layer
const smallFlags = new WeakMap();
function flagPixels(cv, w, h) {
  let m = smallFlags.get(cv);
  if (!m) { m = {}; smallFlags.set(cv, m); }
  const k = w + 'x' + h;
  if (!m[k]) {
    const o = document.createElement('canvas'); o.width = w; o.height = h;
    const c = o.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(cv, 0, 0, w, h);
    m[k] = o;
  }
  return m[k];
}
