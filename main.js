const MAP_SIZE = 128;
const CELL = 6; // pixels per tile
const TICK_MS = 100; // simulation speed: 1 tick = 1 year

const COLORS = {
  [T.DEEP]: '#1f4e79',
  [T.SHALLOW]: '#3a7ca5',
  [T.BEACH]: '#e3d5a1',
  [T.PLAIN]: '#7fae52',
  [T.FOREST]: '#4f8a3c',
  [T.DESERT]: '#d9b868',
  [T.MOUNTAIN]: '#8a8a85',
  [T.SNOW]: '#f1f4f6',
};

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
canvas.width = MAP_SIZE * CELL;
canvas.height = MAP_SIZE * CELL;

let world = null;
let state = null;
let paused = false;
let viewMode = 'nation'; // 'nation' or 'religion'
let timer = null;

function drawIcon(terrain, px, py) {
  if (terrain === T.FOREST) {
    ctx.fillStyle = '#2c5a24';
    ctx.beginPath();
    ctx.moveTo(px + CELL / 2, py + 1);
    ctx.lineTo(px + CELL - 1, py + CELL - 1);
    ctx.lineTo(px + 1, py + CELL - 1);
    ctx.closePath();
    ctx.fill();
  } else if (terrain === T.MOUNTAIN) {
    ctx.fillStyle = '#5c5c58';
    ctx.beginPath();
    ctx.moveTo(px + CELL / 2, py);
    ctx.lineTo(px + CELL, py + CELL);
    ctx.lineTo(px, py + CELL);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f1f4f6';
    ctx.fillRect(px + CELL / 2 - 1, py + 1, 2, 2);
  }
}

function draw() {
  const size = world.size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const terrain = world.tiles[y][x];
      const px = x * CELL, py = y * CELL;
      ctx.fillStyle = COLORS[terrain];
      ctx.fillRect(px, py, CELL, CELL);
      drawIcon(terrain, px, py);

      // Overlay: nation color or religion color, semi-transparent
      const i = y * size + x;
      const id = viewMode === 'nation' ? state.owner[i] : state.religion[i];
      if (id >= 0) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = viewMode === 'nation' ? NATION_COLORS[id] : RELIGION_COLORS[id];
        ctx.fillRect(px, py, CELL, CELL);
        ctx.globalAlpha = 1;
      }
    }
  }
  // Capitals as small white squares
  ctx.fillStyle = '#ffffff';
  for (const n of state.nations) {
    ctx.fillRect(n.capital.x * CELL + 1, n.capital.y * CELL + 1, CELL - 2, CELL - 2);
  }
}

function updateLegend() {
  const sorted = [...state.nations].sort((a, b) => b.tiles - a.tiles);
  document.getElementById('legend').innerHTML = sorted.map(n =>
    `<li><span class="dot" style="background:${n.color}"></span>${n.name} <b>${n.tiles}</b>` +
    `<span class="dot" style="background:${RELIGION_COLORS[n.religion]}"></span></li>`
  ).join('');
  document.getElementById('year').textContent = 'Year ' + state.year;
}

function tick() {
  if (paused) return;
  stepNations(world, state);
  draw();
  updateLegend();
}

function newWorld() {
  const seed = Math.floor(Math.random() * 1000000);
  world = generateMap(MAP_SIZE, seed);
  state = createNations(world);
  document.getElementById('seedLabel').textContent = 'Seed: ' + seed;
  draw();
  updateLegend();
  clearInterval(timer);
  timer = setInterval(tick, TICK_MS);
}

document.getElementById('newMap').addEventListener('click', newWorld);
document.getElementById('pause').addEventListener('click', (e) => {
  paused = !paused;
  e.target.textContent = paused ? 'Resume' : 'Pause';
});
document.getElementById('view').addEventListener('click', (e) => {
  viewMode = viewMode === 'nation' ? 'religion' : 'nation';
  e.target.textContent = viewMode === 'nation' ? 'Show religions' : 'Show nations';
  draw();
});
newWorld();
