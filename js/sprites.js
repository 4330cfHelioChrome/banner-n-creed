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
// Castle pieces (one tile = 16 x 16). Brick walls are built from row patterns; gates are carved out of a wall.
const castleArt = (() => {
  const face = ['ZZZZZZZZZZZZZZZZ', 'SSSSSSSSSSSSSSSS', 'SSSOSSSSSSSOSSSS', 'OOOOOOOOOOOOOOOO', 'SSSSSSSOSSSSSSSO', 'SSSSSSSOSSSSSSSO', 'OOOOOOOOOOOOOOOO', 'SSSOSSSSSSSOSSSS', 'SSSOSSSSSSSOSSSS', 'OOOOOOOOOOOOOOOO', 'ssssssssssssssss'];
  const set = (rows, r, c, ch) => { rows[r] = rows[r].slice(0, c) + ch + rows[r].slice(c + 1); };
  const gate = (shut) => { // a front wall (merlons included) with an arched gateway; drawn 2 px below the tile top
    const rows = ['.ZZZZ.ZZZZ.ZZZZ.', '.SSSs.SSSs.SSSs.', '.SSSs.SSSs.SSSs.'].concat(face);
    for (let y = 6; y < 16; y++) {
      const a = y === 6 ? 6 : y === 7 ? 5 : 4, b = 15 - a;
      for (let x = a; x <= b; x++) {
        let ch = 'K';
        if (shut) ch = (y === 10 || y === 13) ? 'k' : (x === 7 && y >= 8) ? 'b' : 'B';
        else if (y >= 7 && y <= 9 && (x === 5 || x === 7 || x === 9)) ch = 'm'; // the raised portcullis
        set(rows, y - 2, x, ch);
      }
    }
    return rows;
  };
  const tower = []; // 16 x 26, drawn 10 px above the tile top (the merlons are separate, some are shot away)
  tower.push('................', '................', 'ZZZZZZZZZZZZZZZZ', 'ZZZZZZZZZZZZZZZZ', 'ZZZZZZZZZZZZZZZZ', '.ssssssssssssss.');
  for (let k = 0; k < 19; k++) tower.push(k % 4 === 3 ? '.OOOOOOOOOOOOOs.' : '.ZSSSSSSSSSSsss.');
  tower.push('.ssssssssssssss.');
  for (let y = 11; y <= 15; y++) { set(tower, y, 7, 'K'); set(tower, y, 8, 'K'); }
  const post = ['............', '............', 'ZZZZZZZZZZZZ', 'ZZZZZZZZZZZZ'];
  for (let k = 0; k < 11; k++) post.push(k % 4 === 2 ? '.OOOOOOOOOs.' : '.SSSSSSSSss.');
  post.push('.ssssssssss.');
  // A north-south wall seen from above and the south, as it runs away from the viewer: the lit wall walk in the middle between
  // two parapets with a shaded inner edge (the merlons, w_mv, stand on both parapets in a row like the rungs of a ladder)
  const v = []; for (let y = 0; y < 16; y++) v.push(y % 4 === 3 ? 'ssOZZZZZOss' : 'SSOZZZZZOSS');
  const scaffold = [];
  for (let y = 0; y < 14; y++) {
    let r = '.B............B.';
    if (y === 3 || y === 9) r = '.BLLLLLLLLLLLLB.';
    const dx = 13 - Math.round(y * 11 / 13);
    if (dx > 1 && dx < 14 && r[dx] === '.') r = r.slice(0, dx) + 'b' + r.slice(dx + 1);
    scaffold.push(r);
  }
  return {
    w_h: { rows: face }, w_merlon: { rows: ['ZZZZ', 'SSSs', 'SSSs'] }, w_v: { rows: v }, w_mv: { rows: ['ZZ', 'ZZ', 'ss'] },
    w_post: { rows: post }, w_pm: { rows: ['ZZZ', 'SSs'] }, w_tower: { rows: tower }, w_tm: { rows: ['ZZZ', 'SSs', 'SSs'] },
    w_gate: { rows: gate(false) }, w_gate_shut: { rows: gate(true) },
    w_crack: { rows: ['k..', '.k.', '.k.', '..k', '.k.', 'k..', '.k.', '.k.', '..k'] },
    w_rubble: { rows: ['......SS........', '..SS.sSSs..ss...', '.sSSsSSSSs.sSs..', '.ssSSSOSSSSSSSs.', 'sSSSsSSSSsSSSSSs', 'sSSSSSSsSSSSsSSs', 'ssssssssssssssss'] },
    w_scaffold: { rows: scaffold },
  };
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
  // The other views of every ship (the side views above face west, bow on the left). _f: bow toward the viewer (sailing south),
  // _b: stern toward the viewer (north), _df: sailing south-west (bow lower left, deck seen from above), _db: sailing north-west
  // (stern lower right). East, south-east and north-east are these mirrored (shipView in sprites.js).
  cog_f: { deck: 11, rows: ['.....bTTT..', '.....bTT...', '.XXXXbXXXX.', '.XXXXbXXXx.', '.TTTTbTTTt.', '.XXXXbXXXx.', '.XXXXbXXXx.', '.xxxxbxxxx.', '.....b.....', '.....b.....', '..LLLLLLL..', '.BBBBBBBBB.', '.TTTTTTTTT.', '..BBBkBBB..', '...bbbbb...', '....bbb....'] },
  cog_b: { deck: 11, rows: ['.....bTTT..', '.....bTT...', '.xxxxbxxxx.', '.xxxxbxxxx.', '.ttttbtttt.', '.xxxxbxxxx.', '.xxxxbxxxx.', '.xxxxbxxxx.', '.....b.....', '.LLLLLLLLL.', '.LGLLLLLGL.', 'BBBBBBBBBBB', 'TTTTTTTTTTT', '.BkBBBBBkB.', '..bbbbbbb..', '....bbb....'] },
  cog_df: { deck: 12, rows: ['........bTTT..', '........bTT...', '....XXXXbXXX..', '....XXXXbXXx..', '....TTTTbTTt..', '....XXXXbXXx..', '....XXXXbXXx..', '....xxxxbxxx..', '........b.....', '........b.....', '..LL....b.LLL.', '.Bppppppppppp.', 'BBBBBBBBBBBBB.', 'TTTTTTTTTTTT..', '.BBkBBBkBBB...', '..bbbbbbbb....'] },
  cog_db: { deck: 12, rows: ['.....bTTT.....', '.....bTT......', '..xxxbxxxx....', '..xxxbxxxx....', '..tttbtttt....', '..xxxbxxxx....', '..xxxbxxxx....', '..xxxbxxxx....', '.....b........', '.....b..LLLL..', '.LL..b..LGLL..', '.ppppppppppppB', '..BBBBBBBBBBBB', '...TTTTTTTTTTT', '....BBkBBBkBB.', '.....bbbbbbbb.'] },
  caravel_f: { deck: 9, rows: ['.....bTT...', '....YbYY...', '...YYbYYY..', '..YYYbYYYy.', '..YYYbYYYy.', '.YYYYbYYYyy', '.yyyybyyyyy', '.....b.....', '..LLLLLLL..', '.BBBBBBBBB.', '.TTTTTTTTT.', '..BBBkBBB..', '...bbbbb...', '....bbb....'] },
  caravel_b: { deck: 9, rows: ['.....bTT...', '....ybyy...', '...yybyyy..', '..yyybyyyy.', '..yyybyyyy.', '.yyyybyyyyy', '.yyyybyyyyy', '.....b.....', '.LLLLLLLLL.', 'BBBBBBBBBBB', 'TTTTTTTTTTT', '.BkBBBBBkB.', '..bbbbbbb..', '....bbb....'] },
  caravel_df: { deck: 9, rows: ['....bTT.......', '....bYY....bT.', '....bYYY...bYY', '....bYYYY..bYy', '....bYYYYy.bYy', '....byyyyy.b..', '....b......b..', '.L..b......bL.', '.Bppppppppppp.', 'BBBBBBBBBBBBB.', 'TTTTTTTTTTTT..', '.BBkBBBkBBB...', '..bbbbbbbb....', '....bbbbb.....'] },
  caravel_db: { deck: 9, rows: ['...bTT........', '...byy....bt..', '...byyy...byy.', '...byyyy..byy.', '...byyyyy.byy.', '...byyyyy.b...', '...b......b...', '.L.b......bLL.', '.ppppppppppppB', '..BBBBBBBBBBBB', '...TTTTTTTTTTT', '....BBkBBBkBB.', '.....bbbbbbbb.', '.......bbbbb..'] },
  sloop_f: { deck: 9, rows: ['....bTT..', '....bX...', '...XbXX..', '...XbXX..', '..XXbXXx.', '..XXbXXx.', '.XXXbXXXx', '.xxxbxxxx', '....b....', '.BBBBBBB.', '.TTTTTTT.', '..bbbbb..', '...bbb...'] },
  sloop_b: { deck: 9, rows: ['....bTT..', '....bx...', '...xbxx..', '...xbxx..', '..xxbxxx.', '..xxbxxx.', '.xxxbxxxx', '.xxxbxxxx', '....b....', 'BBBBBBBBB', 'TTTTTTTTT', '.BkbbbkB.', '...bbb...'] },
  sloop_df: { deck: 9, rows: ['......bTT....', '......bX.....', '.....XbXX....', '.....XbXXX...', '....XXbXXXx..', '....XXbXXXXx.', '...XXXbXXXXx.', '...xxxbxxxxx.', '.Bppppppppp..', 'BBBBBBBBBBB..', 'TTTTTTTTTT...', '.bbbbbbbb....', '...bbbbb.....'] },
  sloop_db: { deck: 9, rows: ['....bTT......', '....bx.......', '....bxx......', '....bxxx.....', '...xbxxxx....', '...xbxxxxx...', '..xxbxxxxxx..', '..xxbxxxxxx..', '..ppppppppppB', '..BBBBBBBBBBB', '...TTTTTTTTTT', '....bbbbbbbb.', '.....bbbbb...'] },
  galleon_f: { deck: 10, rows: ['......bTT....', '...XXXbXXX...', '...XXXbXXX...', '...xxxbxxx...', '.XXXXXbXXXXX.', '.XXXXXbXXXXX.', '.TTTTTbTTTTT.', '.xxxxxbxxxxx.', '......b......', '..LLLLLLLLL..', '.bbbbbbbbbbb.', '.TTTTTTTTTTT.', '..bkbbbbbkb..', '...bbbbbbb...', '.....bbb.....'] },
  galleon_b: { deck: 10, rows: ['......bTT....', '...xxxbxxx...', '...xxxbxxx...', '...xxxbxxx...', '.xxxxxbxxxxx.', '.xxxxxbxxxxx.', '.tttttbttttt.', '.xxxxxbxxxxx.', '.LLLLLLLLLLL.', '.LGLLGLGLLGL.', 'bbbbbbbbbbbbb', 'TTTTTTTTTTTTT', '.bkbbkbkbbkb.', '..bbbbbbbbb..', '....bbbbb....'] },
  galleon_df: { deck: 11, rows: ['.....bTT...bTT.', '...XXbXX.XXbXX.', '...XXbXX.XXbXx.', '...xxbxx.xxbxx.', '..XXXbXXXXXbXXx', '..XXXbXXXXXbXXx', '..TTTbTTTTTbTTt', '..xxxbxxxxxbxxx', '.....b.....b.LL', '.L...b.....bLLL', '.bppppppppppppb', 'bbbbbbbbbbbbbb.', 'TTTTTTTTTTTTT..', '.bkbbkbbkbbkb..', '..bbbbbbbbbb...', '....bbbbbbb....'] },
  galleon_db: { deck: 11, rows: ['..bTT...bTT....', '.xbxx.xxbxxx...', '.xbxx.xxbxxx...', '.xbxx.xxbxxx...', 'xxbxxxxxbxxxx..', 'xxbxxxxxbxxxx..', 'ttbtttttbtttt..', 'xxbxxxxxbxxxx..', '..b.....b.LLLL.', 'L.b.....bLLGLL.', 'bppppppppppppb.', '.bbbbbbbbbbbbbb', '..TTTTTTTTTTTTT', '...bkbbkbbkbbkb', '....bbbbbbbbbb.', '......bbbbbbb..'] },
  longship_f: { deck: 8, rows: ['....bTT..', 'TTXXbTTXX', 'TTXXbTTXX', 'TTXXbTTXX', 'ttxxbttxx', '....b....', '...BBB...', '..BBBBB..', '.BMBMBMB.', '.BBBBBBB.', '..bbbbb..', '...bbb...'] },
  longship_b: { deck: 8, rows: ['....bTT..', 'ttxxbttxx', 'ttxxbttxx', 'ttxxbttxx', 'ttxxbttxx', '....b....', '...BBB...', '..BBBBB..', '.BMBMBMB.', '.BBBBBBB.', '..bbbbb..', '...bbb...'] },
  longship_df: { deck: 8, rows: ['.......bTT......', '....TTXbTTXX....', '....TTXbTTXX....', '....TTXbTTXX....', '....ttxbttxx....', '.......b........', 'B......b......B.', 'BB.....b.....BB.', '.BpppppppppppB..', 'BMTMTMTMTMTMB...', '.bbbbbbbbbbb....', '...bbbbbbb......'] },
  longship_db: { deck: 8, rows: ['......bTT.......', '....ttxbttxx....', '....ttxbttxx....', '....ttxbttxx....', '....ttxbttxx....', '.......b........', '.B.....b......B.', '.BB....b.....BB.', '..BpppppppppppB.', '...BMTMTMTMTMTMB', '....bbbbbbbbbbb.', '......bbbbbbb...'] },
  barge_f: { deck: 7, rows: ['....bT..', '....bX..', '...XbXX.', '..XXbXXX', '..xxbxxx', '.QQqbQQ.', '.QqQbqQ.', 'BBBBBBBB', 'TTTTTTTT', '.bbbbbb.'] },
  barge_b: { deck: 7, rows: ['....bT..', '....bx..', '...xbxx.', '..xxbxxx', '..xxbxxx', '.QQqbQQ.', '.QqQbqQ.', 'BBBBBBBB', 'TTTTTTTT', '.bbbbbb.'] },
  barge_df: { deck: 7, rows: ['........bT..', '........bX..', '.......XbXX.', '......XXbXXX', '......xxbxxx', '.QQqQQ..b...', 'QqQQqQQ.b...', 'BBBBBBBBBBB.', 'TTTTTTTTTT..', '.bbbbbbbb...'] },
  barge_db: { deck: 7, rows: ['..bT........', '..bx........', '.xbxx.......', 'xxbxxx......', 'xxbxxx......', '..b...QQqQQ.', '..b.QqQQqQQQ', '.BBBBBBBBBBB', '..TTTTTTTTTT', '...bbbbbbbb.'] },
  boat_f: { deck: 4, rows: ['..b..', '..bX.', '.XbXX', '.xbxx', 'BBBBB', '.bbb.'] },
  boat_b: { deck: 4, rows: ['..b..', '..bx.', '.xbxx', '.xbxx', 'BBBBB', '.bbb.'] },
  boat_df: { deck: 4, rows: ['....b..', '....bX.', '...XbXX', '...xbxx', '.BBBBBB', 'BBBBBB.', '.bbbb..'] },
  boat_db: { deck: 4, rows: ['..b....', '..bx...', '.xbxx..', '.xbxx..', 'BBBBBB.', '.BBBBBB', '..bbbb.'] },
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
  b_windmill: { rows: ['......rRr.......', '.....rRRRr......', '.....LpppB......', '.....LpppB......', '....LpppppB.....', '....LpKpppB.....', '....LpppppB.....', '...ZSSSSSSSs....', '...ZSOSSSOSs....', '...ZSSDDSSSs....', '..ZSSSDDSSSSs...', '..sssssssssss...'] }, // timber cap over a stone base
  // what is left of a destroyed house: broken walls (the house's wall colour), a charred beam, stones and weeds
  b_ruin0: { rows: ['..W.......k.....', '..Ww......b.....', '.WWw.W....b.....', '.WkW.Ww..bk..S..', '.WWWsWwk.bB.SSa.', 'hSWWWWwhSqBSSsSh', 'SsSSkSSsSSkSsSaS', 'hssSShhsSssSShsh', '.hhhhDhhhhDhhhh.'] },
  b_ruin1: { rows: ['.........W......', '..k......WW.....', '..bb.....WWw....', '...b..S..WkWw...', '.a.bBkSS.WWWw.a.', 'hSSqBSSsSWWWWSSh', 'SSsSkhSSsSSkSsSS', 'hssSShsSSsshSshs', '.hhDhhhhhhDhhhh.'] },
  // camps on the front: a tent in the nation's colour (pegged, with a dark door) and a barracks hut
  tent: { rows: ['....b....', '...TIt...', '..TTItt..', '.TTTKttt.', 'TTTKKKttt', 'TTTKKKttt', 'b.......b'] },
  hut: { rows: ['.bbbbbbbbb.', 'bBBBBBBBBBb', 'bbbbbbbbbbb', '.pppKKpppp.', '.pppKKpppp.'] },
  // the middle of a city: the capital's keep (with the nation's flag) or a town hall
  b_keep: { rows: ['.......bTTT.....', '.......bTTt.....', '.......b........', '....Z.ZbZ.Z.....', '....ZZZZZZZ.....', '....SSSSSSs.....', '....SSKSKSs.....', '....SSSSSSs.....', 'Z.Z.SSSSSSsZ.Z.Z', 'ZZZZSSSSSSsZZZZZ', 'SSSSSSKKSSsSSSSs', 'SSSSSSKKSSsSSSSs', 'SSKSSSKKSSsSSKSs', 'SSSSSSKKSSsSSSSs', 'ssssssssssssssss'] },
  b_hall: { rows: ['.......rr.......', '......rRRr......', '.....rRRRRr.....', '....rRRRRRRr....', '...rRRRRRRRRr...', '..rrrrrrrrrrrr..', '...ZZZZZZZZZs...', '...ZVVZZZZVVs...', '...ZZZZTTZZZs...', '...ZZZZDDZZZs...', '...ZZZZDDZZZs...', '...ssssDDssss...'] },
};

Object.assign(SPRITES, castleArt);

const spriteCache = new Map();
// The sprite `name` painted with the given colours: { cv, w, h, deck, x, y }. `col` = team colour, `wall`/`roof` for houses.
function spriteCanvas(name, col, wall, roof) {
  const key = name + '|' + (col || '') + '|' + (wall || '') + '|' + (roof || '');
  let sp = spriteCache.get(key);
  if (sp) return sp;
  const def = SPRITES[name], rows = def.rows, h = rows.length, w = rows[0].length;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true }), team = col || '#888888';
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
// A ship seen from one of 8 directions (0 = east, 1 = south-east, 2 = south, ... 7 = north-east, clockwise as on the map):
// which sprite to use and whether to mirror it. The side views face west, the _df/_db views face south-west/north-west.
const SHIP_VIEWS = [['', 1], ['_df', 1], ['_f', 0], ['_df', 0], ['', 0], ['_db', 0], ['_b', 0], ['_db', 1]];
function shipView(type, dir) {
  const v = SHIP_VIEWS[((dir | 0) % 8 + 8) % 8], name = type + v[0];
  return { name: SPRITES[name] ? name : type, flip: v[1] };
}
// Stamp a sprite with its top-left corner at (x, y) (screen coordinates); one sprite pixel = `px` screen pixels.
// Inside the pixel-art layer the corner is snapped to the art pixel grid, so the sprite pixels match the layer's pixels.
function drawSprite(sp, x, y, px, flip) {
  if (artOn) { x = (Math.round(x * artK + artTx) - artTx) / artK; y = (Math.round(y * artK + artTy) - artTy) / artK; }
  if (!flip) { ctx.drawImage(sp.cv, x, y, sp.w * px, sp.h * px); return; }
  ctx.save(); ctx.translate(x + sp.w * px, y); ctx.scale(-1, 1); ctx.drawImage(sp.cv, 0, 0, sp.w * px, sp.h * px); ctx.restore();
}
// A sprite shrunk to f of its size (0 < f < 1) by picking pixels (no blending), cached per size: the mid zoom draws the same
// hand-made ships as the close-up, only smaller, so both levels look alike
function spriteScaled(sp, f) {
  const w = Math.max(3, Math.round(sp.w * f)), h = Math.max(3, Math.round(sp.h * f)), key = w + 'x' + h;
  if (!sp.scaled) sp.scaled = {};
  let o = sp.scaled[key];
  if (!o) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d', { willReadFrequently: true }), src = sp.cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sp.w, sp.h).data, img = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = Math.min(sp.w - 1, Math.floor((x + 0.5) * sp.w / w)), sy = Math.min(sp.h - 1, Math.floor((y + 0.5) * sp.h / h)), i = (sy * sp.w + sx) * 4, j = (y * w + x) * 4;
      img.data[j] = src[i]; img.data[j + 1] = src[i + 1]; img.data[j + 2] = src[i + 2]; img.data[j + 3] = src[i + 3];
    }
    c.putImageData(img, 0, 0);
    o = sp.scaled[key] = { cv, w, h, deck: Math.round(sp.deck * h / sp.h), x: 0, y: 0 };
  }
  return o;
}
// Stamp only the part of a sprite from column c0 to c1 and row r0 to r1 (exclusive); (x, y) is where the whole sprite's corner would be
function drawSpritePart(sp, x, y, c0, r0, c1, r1, px) {
  if (c1 <= c0 || r1 <= r0) return;
  if (artOn) { x = (Math.round(x * artK + artTx) - artTx) / artK; y = (Math.round(y * artK + artTy) - artTy) / artK; }
  ctx.drawImage(sp.cv, c0, r0, c1 - c0, r1 - r0, x + c0 * px, y + r0 * px, (c1 - c0) * px, (r1 - r0) * px);
}
// A flag picture sampled down to w x h pixels (cached per picture), for flags drawn in the pixel-art layer
const smallFlags = new WeakMap();
function flagPixels(cv, w, h) {
  let m = smallFlags.get(cv);
  if (!m) { m = {}; smallFlags.set(cv, m); }
  const k = w + 'x' + h;
  if (!m[k]) {
    const o = document.createElement('canvas'); o.width = w; o.height = h;
    const c = o.getContext('2d', { willReadFrequently: true }); c.imageSmoothingEnabled = false; c.drawImage(cv, 0, 0, w, h);
    m[k] = o;
  }
  return m[k];
}

// Caravans: an ox pulling a cart in eight directions: from the side (`car_<cargo>_s`, faces east; mirrored for west), from
// the front (`_f`, walking south toward the viewer), from the back (`_b`, walking north), three-quarter front (`_fd`,
// walking south-east, the ox low on the right; mirrored for south-west) and three-quarter back (`_bd`, walking north-east,
// the ox high on the right; mirrored for north-west). The load on the cart shows what the
// caravan carries (`CARAVAN_CARGO`, from the trade good: render.js `caravanCargo`).
const CARAVAN_CARGO = ['cover', 'fish', 'timber', 'grain', 'cattle', 'iron', 'gold', 'spice', 'empty', 'fruit', 'stone', 'salt', 'charcoal']; // the last five: carts of the villages
(() => {
  const load = (kind, w, end) => { // 5 rows of cargo, w wide; end = seen end-on (front or back)
    const rows = [];
    for (let r = 0; r < 5; r++) {
      let row = '';
      for (let c = 0; c < w; c++) {
        let ch = '.';
        if (kind === 'empty') ch = '.';
        else if (kind === 'fruit') ch = r === 4 ? 'L' : r >= 2 ? ((c * 5 + r * 3) % 4 === 0 ? 'E' : (c + r) % 3 ? 'd' : 'q') : r === 1 && c % 3 === 1 ? 'd' : '.';
        else if (kind === 'stone' || kind === 'salt') ch = r >= 2 && !(r === 2 && (c + 1) % 3 === 0) ? (c % 3 === 2 ? 'k' : kind === 'salt' ? 'X' : 'M') : '.';
        else if (kind === 'charcoal') ch = r >= 3 || (r === 2 && c % 2) ? ((c + r) % 3 ? 'K' : 'k') : '.';
        else if (kind === 'cover' || kind === 'spice') {
          const a = kind === 'cover' ? 'X' : 'U', b = kind === 'cover' ? 'x' : 'u';
          if (r === 0) ch = c >= 2 && c < w - 2 ? a : '.';
          else if (r === 1) ch = c >= 1 && c < w - 1 ? a : '.';
          else ch = c === w - 1 ? b : (kind === 'spice' && r === 2 ? 'E' : a);
        } else if (kind === 'fish') {
          if (r === 1) ch = c % 3 === 0 ? 'M' : '.';
          else if (r >= 2) ch = c % 3 === 2 ? '.' : r === 3 ? 'k' : 'p';
        } else if (kind === 'timber') {
          if (end) ch = r >= 2 ? ((c + r) % 2 ? 'B' : 'L') : '.';
          else if (r === 1) ch = c >= 1 && c < w - 1 ? 'L' : '.';
          else if (r >= 2) ch = r % 2 ? (c === w - 1 ? 'B' : 'L') : 'B';
        } else if (kind === 'grain') {
          if (r === 1) ch = c % 3 === 1 ? 'q' : '.';
          else if (r === 2) ch = c % 3 === 2 ? '.' : 'c';
          else if (r >= 3) ch = r === 4 ? 'H' : 'c';
        } else if (kind === 'cattle') {
          if (r === 0) ch = (end ? c === (w >> 1) : c >= w - 2) ? 'I' : '.';
          else if (r <= 3) ch = c === 0 && !end ? '.' : (c * 7 + r * 3) % 5 === 0 ? 'K' : 'I';
          else ch = c % 3 === 1 ? 'K' : '.';
        } else if (kind === 'iron') {
          if (r === 2) ch = c % 3 === 1 ? 'M' : '.';
          else if (r === 3) ch = c % 2 ? 'm' : 'M';
          else if (r === 4) ch = 'm';
        } else if (kind === 'gold') {
          if (r === 1) ch = c === (w >> 1) ? 'A' : '.';
          else if (r === 2) ch = c >= 1 && c < w - 1 ? 'Q' : '.';
          else if (r === 3) ch = c === (w >> 1) ? 'A' : 'q';
          else if (r === 4) ch = 'Q';
        }
        row += ch;
      }
      rows.push(row);
    }
    return rows;
  };
  const put = (base, rows, r0, c0) => { for (let r = 0; r < rows.length; r++) { const b = base[r0 + r]; let o = ''; for (let c = 0; c < b.length; c++) { const ch = rows[r][c - c0]; o += ch && ch !== '.' && c >= c0 ? ch : b[c]; } base[r0 + r] = o; } };
  for (const kind of CARAVAN_CARGO) {
    const side = ['.................', '.................', '.................', '.................', '...............I.', '.LLLLLLLLL..hhhhh', '.BBBBBBBBBkkhhhhK', '.bbkkkbbbb..hhhh.', '...kBk......h..h.', '...kkk......h..h.'];
    put(side, load(kind, 9, false), 0, 1);
    const front = ['.........', '.........', '.........', '.........', '.........', '.LLLLLLL.', 'kBBBBBBBk', 'kbbbbbbbk', 'k...k...k', '..I...I..', '..hhhhh..', '..hKhKh..', '...hhh...', '...hph...'];
    put(front, load(kind, 7, true), 0, 1);
    const back = ['..I...I..', '..hhhhh..', '..hhhhh..', '...hhh...', '...hkh...', '.........', '.........', '.........', '.........', '.........', '.LLLLLLL.', 'kBBBBBBBk', 'kbbbbbbbk', 'k.......k'];
    put(back, load(kind, 7, true), 5, 1);
    SPRITES['car_' + kind + '_s'] = { rows: side, x: 0, y: 0 };
    SPRITES['car_' + kind + '_f'] = { rows: front, x: 0, y: 0 };
    SPRITES['car_' + kind + '_b'] = { rows: back, x: 0, y: 0 };
    const fd = ['................', '................', '................', '................', '................',
      '.LLLLLLLL.......', '.BBBBBBBBL......', '.bbbbbbbbB......', '..kBk..kBkk.....', '..kkk..kkk.hh...',
      '..........hhhh..', '..........hhhhhI', '...........h.hKh', '...........h.hhp'];
    put(fd, load(kind, 8, false), 0, 1);
    const bd = ['............I.I.', '............hhhh', '...........hhhhh', '...........hhhh.', '..........hhhh..',
      '..........h.h...', '.........k......', '.........k......', '.........k......', '.LLLLLLLLk......',
      '.BBBBBBBBL......', '.bbbbbbbbB......', '..kBk..kBk......', '..kkk..kkk......'];
    put(bd, load(kind, 8, false), 4, 1);
    SPRITES['car_' + kind + '_fd'] = { rows: fd, x: 0, y: 0 };
    SPRITES['car_' + kind + '_bd'] = { rows: bd, x: 0, y: 0 };
  }
  // Bridges: a plank deck between two rails, laid across the river. A bridge looks the same from both ends, so four
  // pieces cover all eight directions: br_h (east-west), br_v (north-south), br_d ('\', mirrored for '/').
  const h = [], v = [], d = [];
  for (let y = 0; y < 8; y++) { let row = ''; for (let x = 0; x < 20; x++) row += y === 0 || y === 7 ? (x % 4 === 1 ? 'b' : '.') : y === 1 || y === 6 ? 'B' : x % 3 === 2 ? 'p' : 'L'; h.push(row); }
  for (let y = 0; y < 20; y++) { const post = y % 4 === 1 ? 'b' : '.'; v.push(post + 'B' + (y % 3 === 2 ? 'pppp' : 'LLLL') + 'B' + post); }
  for (let y = 0; y < 20; y++) {
    let row = '';
    for (let x = 0; x < 20; x++) {
      const a = Math.abs(x - y), l = x + y;
      row += l < 6 || l > 32 ? '.' : a <= 3 ? (l % 4 === 0 ? 'p' : 'L') : a === 4 ? 'B' : a === 5 && l % 6 === 3 ? 'b' : '.';
    }
    d.push(row);
  }
  SPRITES.br_h = { rows: h, x: 0, y: 0 }; SPRITES.br_v = { rows: v, x: 0, y: 0 }; SPRITES.br_d = { rows: d, x: 0, y: 0 };
})();
