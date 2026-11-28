const NATION_COUNT = 8;
const RELIGION_COUNT = 4;

const NATION_NAMES = ['Aldoria', 'Brennmark', 'Cael', 'Dunhaven', 'Eskara', 'Valtoria', 'Garrow', 'Hollin'];
const NATION_COLORS = ['#d94f4f', '#4f7fd9', '#e0b43c', '#9b59b6', '#2ecc9a', '#e67e22', '#e84f9c', '#a3c93a'];
const RELIGION_COLORS = ['#f2c94c', '#56ccf2', '#bb6bd9', '#6fcf97'];

// Chance per tick that a nation claims a neighboring free tile, by terrain
const GROWTH = {
  [T.DEEP]: 0, [T.SHALLOW]: 0,
  [T.BEACH]: 0.08, [T.PLAIN]: 0.10, [T.FOREST]: 0.06,
  [T.DESERT]: 0.03, [T.MOUNTAIN]: 0.02, [T.SNOW]: 0.02,
};

function isLand(terrain) {
  return terrain !== T.DEEP && terrain !== T.SHALLOW;
}

// owner[y*size+x] = nation id or -1, religion[...] = religion id or -1
function createNations(world) {
  const size = world.size;
  const owner = new Int8Array(size * size).fill(-1);
  const religion = new Int8Array(size * size).fill(-1);

  // Collect good capital spots: plain or forest tiles
  const spots = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = world.tiles[y][x];
      if (t === T.PLAIN || t === T.FOREST) spots.push({ x, y });
    }
  }

  // Pick capitals far from each other; relax the distance if the map is crowded
  const nations = [];
  let minDist = 24;
  while (nations.length < NATION_COUNT && minDist >= 4) {
    for (let tries = 0; tries < 400 && nations.length < NATION_COUNT; tries++) {
      const s = spots[Math.floor(Math.random() * spots.length)];
      if (!s) break;
      const farEnough = nations.every(n => Math.hypot(n.capital.x - s.x, n.capital.y - s.y) >= minDist);
      if (farEnough) {
        const id = nations.length;
        nations.push({
          id,
          name: NATION_NAMES[id],
          color: NATION_COLORS[id],
          religion: id % RELIGION_COUNT,
          capital: s,
          tiles: 1,
        });
        owner[s.y * size + s.x] = id;
        religion[s.y * size + s.x] = id % RELIGION_COUNT;
      }
    }
    minDist -= 4;
  }

  return { nations, owner, religion, size, year: 0 };
}

// One simulation tick: every nation tries to expand into free neighboring land
function stepNations(world, state) {
  const { size, owner, religion, nations } = state;
  const claims = []; // [index, nationId]
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const id = owner[y * size + x];
      if (id < 0) continue;
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const ni = ny * size + nx;
        if (owner[ni] !== -1) continue;
        if (Math.random() < GROWTH[world.tiles[ny][nx]]) claims.push([ni, id]);
      }
    }
  }

  // Apply claims after scanning so growth does not favor scan order
  for (let i = claims.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [claims[i], claims[j]] = [claims[j], claims[i]];
  }
  for (const [index, id] of claims) {
    if (owner[index] !== -1) continue;
    owner[index] = id;
    religion[index] = nations[id].religion;
    nations[id].tiles++;
  }
  state.year++;
}
