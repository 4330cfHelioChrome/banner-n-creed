// ---- sound: every sound is made by the workshop in soundlab.js (no sound files), so the game stays one small static folder ----
// Sound is decoration only: it reads the simulation, the camera and what the town view draws, but never changes them. It uses its own random numbers
// (never Math.random, which the simulation shares), so a seed gives the same world with sound on or off.
// Browsers keep audio locked until the player clicks, touches or presses a key once; `unlockAudio` does that on the first gesture.
// The way of a sound: soundlab (worker thread) -> a take kept in `soundLib` -> muffling, loudness, left-right -> master, and a part of it through the echo of the land.
let AC = null, masterGain = null, echoIn = null, soundWorker = null, soundShop = null, activeVoices = 0;
let sndSeed = 12345;
function sndRand() { sndSeed = (sndSeed * 1664525 + 1013904223) >>> 0; return sndSeed / 4294967296; }
function sndPick(list) { return list[(sndRand() * list.length) | 0]; }

function unlockAudio() {
  if (AC) { if (AC.state === 'suspended' && !document.hidden) AC.resume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    AC = new Ctx();
    masterGain = AC.createGain(); masterGain.gain.value = SETTINGS.volume;
    const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2; // many sounds at once must not clip
    masterGain.connect(comp); comp.connect(AC.destination);
    echoIn = AC.createConvolver(); echoIn.buffer = landEcho(); const back = AC.createGain(); back.gain.value = 0.7; echoIn.connect(back); back.connect(masterGain);
    openWorkshop(); applySound();
  } catch (e) { AC = null; }
}
['pointerdown', 'keydown', 'touchend'].forEach(ev => window.addEventListener(ev, unlockAudio, { passive: true }));
document.addEventListener('visibilitychange', () => { if (AC) { if (document.hidden) AC.suspend(); else AC.resume(); } }); // nothing sounds from a hidden tab

function applySound() { // called when a sound setting changes
  if (AC) masterGain.gain.value = SETTINGS.sound ? SETTINGS.volume : 0;
}
function landEcho() { // how walls, woods and hills answer: a few early echoes, then a soft tail that loses its high tones first
  const sr = AC.sampleRate, n = (sr * 1.9) | 0, b = AC.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let y = 0, e = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, k = 0.55 * Math.exp(-t * 2.4) + 0.05; y += ((sndRand() * 2 - 1) - y) * k; d[i] = y * Math.exp(-t * 3.6) * Math.min(1, t * 25); e += d[i] * d[i]; }
    for (let q = 0; q < 6; q++) d[((0.017 + q * 0.021 + sndRand() * 0.016) * sr) | 0] += 0.9 * Math.pow(0.7, q) * (q & 1 ? -1 : 1);
    for (let i = 0, k = 0.9 / Math.sqrt(e + 1.6); i < n; i++) d[i] *= k;
  }
  return b;
}

// ---- the store of takes: made when first wanted, the ones not heard for longest are dropped again ----
const soundLib = new Map(), soundQueue = []; let soundBusy = false, soundBytes = 0;
const SOUND_STORE = 45e6; // bytes
function openWorkshop() { // a worker thread, so that making sounds never holds up the picture; without one the sounds are made in idle moments
  soundShop = soundLab();
  try {
    soundWorker = new Worker(URL.createObjectURL(new Blob(['(' + soundWorkerMain + ')(' + soundLab + ')'], { type: 'text/javascript' })));
    soundWorker.onmessage = (e) => takeReady(e.data); soundWorker.onerror = () => { soundWorker = null; soundBusy = false; nextTake(); };
  } catch (e) { soundWorker = null; }
}
function soundWorkerMain(lab) { const L = lab(); self.onmessage = (e) => { const { key, name, v } = e.data, r = v < 0 ? L.loop(name) : L.make(name, v); self.postMessage({ key, data: r.data, rate: r.rate }, [r.data.buffer]); }; }
function takeOf(name, v, wanted) { // v = which take (-1 = a bed); returns the buffer or null, and then orders it
  const key = name + v, l = soundLib.get(key);
  if (l) { l.used = performance.now(); if (wanted) l.want = wanted; return l.buf; }
  soundLib.set(key, { buf: null, used: performance.now(), want: wanted }); soundQueue.push({ key, name, v }); nextTake(); return null;
}
function nextTake() {
  if (soundBusy || !soundQueue.length) return; soundBusy = true; const q = soundQueue.pop(); // the latest wish first: it is what is in view now
  if (soundWorker) soundWorker.postMessage(q);
  else (window.requestIdleCallback || ((f) => setTimeout(f, 60)))(() => { const r = q.v < 0 ? soundShop.loop(q.name) : soundShop.make(q.name, q.v); takeReady({ key: q.key, data: r.data, rate: r.rate }); });
}
function takeReady({ key, data, rate }) {
  soundBusy = false; const l = soundLib.get(key);
  if (l && AC) {
    l.buf = AC.createBuffer(1, data.length, rate); l.buf.copyToChannel(data, 0); soundBytes += data.byteLength; l.bytes = data.byteLength;
    if (l.want && performance.now() - l.want.t < 900) startSound(l.want.name, l.buf, l.want.x, l.want.y); l.want = null;
    if (soundBytes > SOUND_STORE) for (const [k, o] of [...soundLib].sort((a, b) => a[1].used - b[1].used)) { if (soundBytes < SOUND_STORE * 0.8) break; if (!o.buf || k.endsWith('-1')) continue; soundBytes -= o.bytes; soundLib.delete(k); }
  }
  nextTake();
}

// ---- one sound at one place ----
const BATTLE_SOUNDS = new Set(['boom', 'naval', 'cannon', 'musket', 'splinter', 'shout', 'clash', 'fallen', 'blade', 'shield', 'spear', 'armor', 'hit', 'cry', 'warcry', 'horn', 'trumpet', 'drum', 'arrow', 'bow', 'hooves', 'neigh', 'banner', 'ram', 'catapult', 'ballista', 'crumble', 'gate', 'fire', 'whoosh', 'sink', 'toll', 'alarm']);
const MOVE_SOUNDS = new Set(['march', 'sail', 'wake', 'hooves', 'armor', 'banner']); // armies and ships on the way: always
const NATURE_SOUNDS = new Set(['wave', 'songbird', 'blackbird', 'cuckoo', 'crow', 'gull', 'wolf', 'frog', 'cricket', 'leaves', 'woodpecker']); // go with the ambience switch and its loudness
const SOUND_COOLDOWN = { // ms before the same sound may be heard again (100 when not named)
  boom: 140, fallen: 700, naval: 600, cannon: 220, musket: 260, splinter: 700, shout: 1100, clash: 300, blade: 190, shield: 240, spear: 260, armor: 900, hit: 220, cry: 900, warcry: 2600, horn: 5000, trumpet: 6000, drum: 2100, arrow: 1500, bow: 400, hooves: 1900, neigh: 3500, snort: 3000, banner: 2500, march: 1700, drill: 1700,
  ram: 700, catapult: 1300, ballista: 800, crumble: 1700, gate: 900, collapse: 2500, fire: 900, whoosh: 1500, sink: 1500, bell: 7500, hymn: 9500, toll: 9000, alarm: 6000, shipbell: 9000, shiphorn: 14000,
  hammer: 1500, build: 1300, saw: 2600, chop: 1800, pick: 1200, mill: 3200, well: 7000, crate: 1500, steps: 900, stepsdirt: 1000, chat: 1500, laugh: 6000, children: 5000, market: 3300, tavern: 4500, cart: 1500, wheels: 1500, clop: 1300, plod: 1500,
  dog: 5000, rooster: 16000, chicken: 3500, cow: 7000, sheep: 3500, pig: 6000, gull: 3500, crow: 6000, songbird: 2600, blackbird: 5000, cuckoo: 17000, woodpecker: 7000, wolf: 24000, frog: 4500, cricket: 4000, splash: 1500, row: 2600, wake: 1500, wave: 2300, sail: 2500, creak: 2600, leaves: 3500,
};
const CLOSE_AT = { steps: 80, stepsdirt: 80, chat: 72, laugh: 50, children: 44, chicken: 48, pig: 44, crate: 48, build: 36, clop: 48, plod: 44, wheels: 44, cart: 36, well: 44, hymn: 44, row: 40, snort: 48, drill: 30, armor: 24, cricket: 40, frog: 34, bow: 24, sheep: 30, market: 26, tavern: 36, saw: 26, creak: 24, bell: 9, toll: 8, horn: 8, boom: 9, naval: 9, cannon: 9, crumble: 9 }; // px per tile from which it has its full strength (12 when not named)
const CARRIES = { bell: 0.7, toll: 0.8, alarm: 0.5, horn: 0.7, trumpet: 0.5, shiphorn: 0.7, boom: 0.6, cannon: 0.6, naval: 0.6, musket: 0.5, ram: 0.4, crumble: 0.4, hymn: 1, wolf: 0.8, cuckoo: 0.7, drum: 0.4, warcry: 0.4, rooster: 0.4, dog: 0.3, woodpecker: 0.4 }; // share that goes through the echo
const soundLast = {}, lastTake = {};
let tapSound = null; // tests set this to see what is played

// playSound(name, x, y): x, y in tiles; no position = the same loudness everywhere.
function playSound(name, x, y) {
  if (!AC || !SETTINGS.sound || AC.state !== 'running' || document.hidden || activeVoices >= (BATTLE_SOUNDS.has(name) ? 20 : 11)) return false;
  if (!(MOVE_SOUNDS.has(name) || (NATURE_SOUNDS.has(name) ? SETTINGS.ambience : BATTLE_SOUNDS.has(name) ? SETTINGS.battleSounds : SETTINGS.lifeSounds))) return false; // battle sounds, nature and town life have their own switches
  const now = performance.now(), n = soundShop.variants(name);
  if (!n || now - (soundLast[name] || -1e9) < (SOUND_COOLDOWN[name] || 100) || !soundPlace(name, x, y)) return false;
  soundLast[name] = now;
  let v = (sndRand() * n) | 0; if (v === lastTake[name] && n > 1) v = (v + 1) % n; // never the same take twice running
  let buf = takeOf(name, v); if (!buf) { for (let q = 0; q < n && !buf; q++) buf = soundLib.get(name + q)?.buf; if (!buf) { takeOf(name, v, { name, x, y, t: now }); return true; } } else lastTake[name] = v;
  startSound(name, buf, x, y); return true;
}
function soundPlace(name, x, y) { // how loud, how clear and from which side something is heard, or null
  let vol = NATURE_SOUNDS.has(name) ? SETTINGS.ambienceVolume * 2 : SETTINGS.sfxVolume, pan = 0, open = 1;
  if (typeof x === 'number' && SETTINGS.spatial && typeof cam !== 'undefined' && canvas) {
    const W = canvas.width, H = canvas.height, sx = (x - cam.x) * cam.scale / (W / 2), sy = (y - cam.y) * cam.scale / (H / 2), off = Math.hypot(sx, sy); // 1 = the edge of the screen
    if (Math.max(Math.abs(sx), Math.abs(sy)) > 1.35) return null;
    const close = Math.min(1, cam.scale / 12), own = Math.min(1, cam.scale / (CLOSE_AT[name] || 12)); // zoomed far out the world is almost silent; small sounds are heard only from near by
    pan = Math.max(-0.9, Math.min(0.9, sx * 0.85)); vol *= (0.02 + 0.98 * close * close) * own * own / (1 + off * off * 1.3); if (vol < 0.004) return null;
    open = (0.12 + 0.88 * close) * (0.45 + 0.55 * own) * (1 - 0.35 * Math.min(1, off)); // and muffled
  }
  if (typeof speed === 'number' && speed > 2) vol *= 2 / speed + 0.25; // fast forward: softer
  return { vol, pan, open };
}
function startSound(name, buf, x, y) {
  const at = soundPlace(name, x, y); if (!at || AC.state !== 'running') return;
  const s = AC.createBufferSource(), lp = AC.createBiquadFilter(), g = AC.createGain(), e = AC.createGain(); s.buffer = buf; s.playbackRate.value = name === 'hymn' || name === 'bell' ? 1 : 0.94 + sndRand() * 0.12;
  lp.type = 'lowpass'; lp.Q.value = 0.3; lp.frequency.value = 500 + 15000 * at.open * at.open; g.gain.value = at.vol; e.gain.value = (0.1 + (CARRIES[name] || 0)) * (1.3 - 0.6 * at.open);
  s.connect(lp); lp.connect(g); let out = g; if (AC.createStereoPanner) { out = AC.createStereoPanner(); out.pan.value = at.pan; g.connect(out); } out.connect(masterGain); g.connect(e); e.connect(echoIn);
  activeVoices++; s.onended = () => { activeVoices--; for (const q of [s, lp, g, e, out]) q.disconnect(); }; s.start(AC.currentTime + 0.005); if (tapSound) tapSound(name, x, y, at);
}

// ---- what lies under everything: wind, sea, river, forest, meadow, the hum of a town, the roar of a battle, burning woods ----
// Each is one long take that goes round and round; `bedStep` only turns it louder or softer with what is on the screen.
const soundBeds = {}; 
function setBed(name, level, pan = 0) {
  let b = soundBeds[name];
  if (!b) { if (level < 0.004) return; const buf = takeOf(name, -1); if (!buf) return; const s = AC.createBufferSource(), g = AC.createGain(), p = AC.createStereoPanner ? AC.createStereoPanner() : null; s.buffer = buf; s.loop = true; g.gain.value = 0; s.connect(g); if (p) { g.connect(p); p.connect(masterGain); } else g.connect(masterGain); s.start(0, sndRand() * buf.duration); b = soundBeds[name] = { s, g, p, quiet: 0 }; }
  b.level = level; b.g.gain.setTargetAtTime(level, AC.currentTime, 0.5); if (b.p) b.p.pan.setTargetAtTime(pan, AC.currentTime, 0.5);
  if (level < 0.004) { if (++b.quiet > 12) { b.s.stop(); b.g.disconnect(); if (b.p) b.p.disconnect(); delete soundBeds[name]; } } else b.quiet = 0;
}
function bedStep() {
  if (!AC || AC.state !== 'running' || typeof world === 'undefined' || !world || typeof state === 'undefined' || !state || !canvas) return;
  const on = SETTINGS.sound, amb = on && SETTINGS.ambience ? SETTINGS.ambienceVolume * 2 : 0, z = cam.scale, near = Math.min(1, z / 16), n2 = near * near, N = world.size, hw = Math.min(9, canvas.width / z / 2), hh = Math.min(7, canvas.height / z / 2);
  let sea = 0, wood = 0, field = 0, high = 0, dry = 0, all = 0, river = 0, rx = 0;
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
    const x = Math.floor(cam.x + i / 4 * hw), y = Math.floor(cam.y + j / 4 * hh), w = 1.4 - Math.hypot(i, j) / 5; if (x < 0 || y < 0 || x >= N || y >= N || w <= 0) continue; all += w;
    const k = world.tiles[y][x]; if (k === T.DEEP || k === T.SHALLOW) sea += w; else if (k === T.FOREST) wood += w; else if (k === T.PLAIN) field += w; else if (k === T.MOUNTAIN || k === T.SNOW) high += w; else if (k === T.DESERT) dry += w;
    if (world.river[y * N + x]) { river += w; rx += w * i / 4; }
  }
  if (!all) all = 1; const inV = viewTest();
  setBed('wind', amb * (0.012 + n2 * (0.09 + 0.5 * high / all + 0.25 * dry / all + 0.12 * sea / all)));
  setBed('sea', amb * n2 * 0.95 * Math.min(1, sea / all * 1.4)); setBed('forest', amb * n2 * 0.42 * wood / all);
  setBed('meadow', amb * Math.min(1, z / 30) ** 2 * 0.2 * field / all); setBed('river', amb * Math.min(1, z / 34) ** 2 * Math.min(0.75, river / all * 3), river ? rx / river * 0.7 : 0);
  let town = 0, tp = 0; const tz = Math.min(1, Math.max(0, (z - 7) / 30)); if (tz > 0 && SETTINGS.lifeSounds) for (const c of state.cities) { if (c.fort || !inV(c.x, c.y, 2) || (c.castle && c.castle.siege)) continue; const dx = (c.x + 0.5 - cam.x) / hw, d = Math.hypot(dx, (c.y + 0.5 - cam.y) / hh), a = Math.min(1, 0.25 + c.size / 45) / (1 + d * d * 1.5); if (a > town) { town = a; tp = Math.max(-0.6, Math.min(0.6, dx * 0.5)); } }
  setBed('town', amb * tz * tz * 0.55 * town, tp);
  let war = 0, wp = 0, sum = 0; if (on && SETTINGS.battleSounds) for (const f of state.fights || []) { if (f.over || !inV(f.x, f.y, 2)) continue; const m = Math.min(1, Math.log10(Math.max(10, (f.a.troops || 0) + (f.b.troops || 0))) / 4), dx = (f.x - cam.x) / hw; sum += m / (1 + dx * dx * 0.4); wp += dx * m; war += m; }
  setBed('battle', SETTINGS.sfxVolume * n2 * Math.min(1, sum) * 0.75, war ? Math.max(-0.7, Math.min(0.7, wp / war * 0.6)) : 0);
  let fires = 0; if (on && SETTINGS.battleSounds && state.fires) for (const i of state.fires.keys()) if (inV(i % N, (i / N) | 0, 0)) fires++;
  setBed('fires', SETTINGS.sfxVolume * n2 * Math.min(1, fires / 14) * 0.6);
  // single voices of nature
  const cx = Math.floor(cam.x), cy = Math.floor(cam.y); if (!amb || z < 5 || cx < 0 || cy < 0 || cx >= N || cy >= N) return; const spot = () => [cam.x + (sndRand() - 0.5) * hw * 1.7, cam.y + (sndRand() - 0.5) * hh * 1.7], r = sndRand();
  const say = (l, chance) => { if (sndRand() < chance * near) { const [x, y] = spot(); playSound(sndPick(l), x, y); } };
  if (sea / all > 0.12) say(['wave'], 0.35); if (sea / all > 0.05 && sea / all < 0.95 && r < 0.4) say(['gull'], 0.35); // birds of the shore
  if (wood / all > 0.15) say(['songbird', 'songbird', 'blackbird', 'leaves', 'woodpecker', 'cuckoo', 'crow'], 0.3 * wood / all + 0.05); else if (field / all > 0.25) say(['songbird', 'songbird', 'blackbird', 'cricket', 'crow'], 0.16);
  if (river > 0 && z > 14) say(['frog', 'frog', 'splash'], 0.07);
}
setInterval(bedStep, 500);

// ---- what the town view shows is what is heard ----
// The drawing code calls `heard(name, x, y)` for people, carts and beasts it draws; of all calls between two steps one place for each sound is kept by chance.
const heardNow = new Map(), HEARD_RATE = { steps: 0.75, stepsdirt: 0.6, chat: 0.6, laugh: 0.12, children: 0.3, wheels: 0.8, clop: 0.8, plod: 0.7, cart: 0.8, crate: 0.6, build: 0.8, saw: 0.25, chop: 0.5, pick: 0.8, chicken: 0.3, pig: 0.2, dog: 0.12, cow: 0.2, sheep: 0.35, wolf: 0.3, snort: 0.12, neigh: 0.1, drill: 0.8, drum: 0.3, bow: 0.4, crow: 0.2, gull: 0.3, row: 0.4, armor: 0.3, blade: 0.25 };
function heard(name, x, y) { if (!AC || !SETTINGS.sound || paused) return; const h = heardNow.get(name); if (!h) heardNow.set(name, [x, y, 1]); else if (sndRand() * ++h[2] < 1) { h[0] = x; h[1] = y; } }

// ---- what the camera hears of the simulation: battleStep (war, movement, fire) every 450 ms and lifeStep (towns, harbours, roads, news) every 600 ms ----
// Both only read. What plays depends on what is in view and on the zoom (soundPlace makes far and wide shots quiet).
const seenFights = new WeakSet(), seenSieges = new WeakSet(), seenWrecks = new WeakSet(), soundWas = new WeakMap(), houseWas = new WeakMap();
const LAND_MIX = ['clash', 'clash', 'blade', 'blade', 'shield', 'shield', 'spear', 'hit', 'hit', 'cry', 'shout', 'armor', 'arrow', 'bow', 'musket', 'musket', 'warcry', 'drum', 'hooves', 'neigh', 'banner', 'trumpet'];
function viewTest() { // is a point (tiles) inside the screen, with a margin?
  const W = canvas.width / cam.scale, H = canvas.height / cam.scale;
  return (x, y, m = 4) => Math.abs(x - cam.x) <= W / 2 + m && Math.abs(y - cam.y) <= H / 2 + m;
}
function onTheMove(u) { // has it changed its place within the last second and a half?
  const now = performance.now(), w = soundWas.get(u); if (!w) { soundWas.set(u, { x: u.x, y: u.y, t: -1e9 }); return false; }
  if (w.x !== u.x || w.y !== u.y) { w.x = u.x; w.y = u.y; w.t = now; } return now - w.t < 1500;
}
const soundReady = () => AC && SETTINGS.sound && AC.state === 'running' && !document.hidden && typeof state !== 'undefined' && state && typeof world !== 'undefined' && world && typeof cam !== 'undefined' && canvas;
function battleStep() {
  if (!soundReady() || paused) return; // (nothing moves while the game is paused)
  const inV = viewTest(), sp = () => (sndRand() - 0.5) * 3, zoom = Math.min(1, 0.3 + cam.scale / 10);
  if (SETTINGS.battleSounds) {
    // land battles: over the roar (bed `battle`) every fight in view makes its own mix; a bigger fight is busier. A new one opens with a horn or a roar
    for (const f of state.fights || []) {
      if (f.over || !inV(f.x, f.y)) continue;
      if (!seenFights.has(f)) { seenFights.add(f); playSound(sndPick(['horn', 'warcry', 'trumpet']), f.x, f.y); }
      const men = (f.a.troops || 0) + (f.b.troops || 0), rate = Math.min(1, 0.35 + Math.log10(Math.max(10, men)) * 0.13) * zoom;
      for (let k = 0; k < 3; k++) if (sndRand() < rate * [1, 0.6, 0.3][k]) playSound(sndPick(LAND_MIX), f.x + sp(), f.y + sp());
    }
    // sieges: engines batter the walls, archers shoot from the towers, the walls fall
    for (const c of state.cities) {
      const cs = c.castle;
      if (!cs || !cs.siege || !inV(c.x, c.y, 8)) continue;
      const cx = c.x + 0.5, cy = c.y + 0.5;
      if (!seenSieges.has(cs.siege)) { seenSieges.add(cs.siege); playSound('horn', cx, cy); playSound('alarm', cx, cy); }
      let foes = []; try { foes = besiegersOf(state, c); } catch (e) { foes = []; }
      for (const k of foes) {
        const e = k.engines; if (!e || k.fight) continue;
        const px = k.x + (cx - k.x) * 0.3, py = k.y + (cy - k.y) * 0.3; // the engines stand between the army and the walls
        if (e.ram && sndRand() < 0.35 * zoom) playSound('ram', px, py);
        if (e.cat && sndRand() < 0.25 * zoom) playSound('catapult', px + sp(), py + sp());
        if (e.bal && sndRand() < 0.3 * zoom) playSound('ballista', px + sp(), py + sp());
      }
      if (foes.length && sndRand() < 0.5 * zoom) playSound(sndPick(['arrow', 'arrow', 'bow', 'shout']), cx + sp() * 2, cy + sp() * 2);
      if (foes.length && sndRand() < 0.1 * zoom) playSound(sndPick(['warcry', 'alarm', 'drum']), cx + sp() * 2, cy + sp() * 2);
      if (cs.breached && sndRand() < 0.15 * zoom) playSound(sndRand() < 0.5 ? 'crumble' : 'gate', cx + sp() * 2, cy + sp() * 2);
    }
    if (state.fires && state.fires.size && cam.scale >= 3) for (const i of state.fires.keys()) { const x = (i % state.size) + 0.5, y = ((i / state.size) | 0) + 0.5; if (inV(x, y, 1) && sndRand() < 0.12) { playSound(sndRand() < 0.8 ? 'fire' : 'whoosh', x, y); break; } }
    for (const L of state.landings || []) if (inV(L.x, L.y, 2) && sndRand() < 0.2 * zoom) playSound(sndPick(['fire', 'fire', 'armor', 'neigh']), L.x, L.y);
    for (const w of state.wrecks || []) { // a ship that goes down in view
      if (seenWrecks.has(w)) continue;
      seenWrecks.add(w);
      if (w.ship && typeof w.ship.x === 'number' && inV(w.ship.x, w.ship.y, 2)) { playSound('sink', w.ship.x, w.ship.y); if (w.fire) playSound('splinter', w.ship.x, w.ship.y); }
    }
    for (const bt of state.battles || []) { // ships fighting: every battle in view fires, splinters and shouts
      const one = (L, s) => (bt.fleet ? L[Math.floor(sndRand() * L.length)] : s), a = one(bt.A, bt.a), b = one(bt.B, bt.b), ax = bt.fleet ? bt.cx : (a.x + b.x) / 2, ay = bt.fleet ? bt.cy : (a.y + b.y) / 2;
      if (!inV(ax, ay)) continue;
      const spread = () => (sndRand() - 0.5) * 2.5, big = bt.dur > 20 ? 1 : 0.5; // a long battle is a big one
      if (sndRand() < 0.5 * big + 0.15) playSound('cannon', a.x + spread(), a.y + spread());
      if (sndRand() < 0.3 * big + 0.1) playSound('cannon', b.x + spread(), b.y + spread());
      if (sndRand() < 0.4) playSound(sndPick(['splinter', 'shout', 'musket', 'splash', 'fire']), ax + spread(), ay + spread());
    }
  }
  if (cam.scale >= 6) { // marching armies and ships under way (only when zoomed in): one of each that is in view and really moves
    const one = (list) => { let b = null, n = 0; for (const u of list || []) if (typeof u.x === 'number' && inV(u.x, u.y, 0) && onTheMove(u) && !u.fight && !u.battle && sndRand() * ++n < 1) b = u; return b; };
    const c = one(state.corps), s = one(state.ships);
    if (c) { playSound('march', c.x, c.y); if (sndRand() < 0.3) playSound(sndPick(c.engines ? ['cart', 'plod', 'armor', 'creak'] : ['drum', 'armor', 'hooves', 'banner', 'neigh', 'snort']), c.x, c.y); }
    if (s) { playSound('wake', s.x, s.y); if (sndRand() < 0.3) playSound(sndPick(['sail', 'sail', 'creak', 'splash']), s.x, s.y); }
  }
}
setInterval(battleStep, 450);

// Everyday life: the news of the log, the buildings, harbours, caravans and road works in view, and all that `heard` has gathered.
let lastLogLine = null;
function newLogLines() { // the log lines written since the last look (none on the first look or after a new world)
  const log = state.log;
  if (!log || !log.length) { lastLogLine = null; return []; }
  const last = log[log.length - 1];
  if (lastLogLine === null) { lastLogLine = last; return []; }
  if (last === lastLogLine) return [];
  let k = log.length - 1;
  while (k >= 0 && log[k] !== lastLogLine) k--;
  lastLogLine = last;
  return k < 0 ? [] : log.slice(k + 1);
}
function nationSpot(name) { const n = state.nations.find(q => q.name === name); const c = n && (n.capital || state.cities.find(q => state.owner[q.y * state.size + q.x] === n.id)); return c ? [c.x + 0.5, c.y + 0.5] : null; }
function citySpot(name) { const c = state.cities.find(q => q.name === name); return c ? [c.x + 0.5, c.y + 0.5] : null; }
function newsSounds() { // events in the log that have a sound and a place: heard only when the camera is near
  for (const line of newLogLines()) {
    let m, p;
    if ((m = / lays siege to (.+)$/.exec(line)) && (p = citySpot(m[1]))) { playSound('horn', p[0], p[1]); playSound('alarm', p[0], p[1]); }
    else if ((m = /The walls of (.+) are breached$/.exec(line)) && (p = citySpot(m[1]))) { playSound('crumble', p[0], p[1]); playSound('warcry', p[0], p[1]); }
    else if ((m = / storms and takes the castle of (.+?) from /.exec(line)) && (p = citySpot(m[1]))) { playSound('gate', p[0], p[1]); playSound('warcry', p[0], p[1]); }
    else if ((m = /^\[Year \d+\] Civil war in .+?: (.+?) rises against /.exec(line)) && (p = nationSpot(m[1]))) playSound('horn', p[0], p[1]);
    else if ((m = /^\[Year \d+\] (.+?) declares war on /.exec(line)) && (p = nationSpot(m[1]))) playSound('horn', p[0], p[1]);
    else if ((m = /Plague strikes (.+)$/.exec(line)) && (p = nationSpot(m[1]))) playSound('toll', p[0], p[1]);
    else if ((m = /^\[Year \d+\] (.+) has fallen$/.exec(line)) && (p = nationSpot(m[1]))) playSound('toll', p[0], p[1]);
    else if ((m = /^\[Year \d+\] (.+?) \(.+\) has finished its castle walls$/.exec(line)) && (p = citySpot(m[1]))) playSound('trumpet', p[0], p[1]);
    else if ((m = /^\[Year \d+\] (.+?) \(.+\) begins to build castle walls$/.exec(line)) && (p = citySpot(m[1]))) playSound('pick', p[0], p[1]);
    else if ((m = /, a city of .+, has grown to the coast and built a harbor$/.exec(line))) { const cn = /^\[Year \d+\] (.+?), a city/.exec(line); p = cn && citySpot(cn[1]); if (p) playSound('shiphorn', p[0], p[1]); }
  }
}
const KIND_SOUND = { windmill: ['mill'], tavern: ['tavern', 'laugh'], stable: ['neigh', 'snort', 'clop'], barn: ['cow', 'chicken', 'rooster', 'sheep'], farm: ['rooster', 'cow', 'chicken', 'dog', 'sheep'], granary: ['chicken', 'crate'], orchard: ['chicken', 'songbird'], ranch: ['cow', 'cow', 'neigh', 'sheep'], smithy: ['hammer'], sawmill: ['saw', 'chop'], mine: ['pick', 'pick', 'cart'], fishery: ['splash', 'gull'], warehouse: ['crate', 'cart'], plantation: ['songbird', 'chicken'], guildhall: ['market', 'build'], bakery: ['chat', 'dog'], well: ['well'], townhouse: ['chat', 'dog'], house: ['dog', 'chicken', 'children', 'songbird'], church: ['bell'], chapel: ['bell'] }; // far out: by the plain kinds of the simulation
const PLACE_SOUND = { windmill: ['mill'], watermill: ['mill', 'splash'], smithy: ['hammer', 'hammer', 'snort'], smelter: ['hammer', 'fire'], mint: ['hammer'], sawmill: ['saw', 'chop'], shipyard: ['saw', 'build', 'chop'], kiln: ['fire', 'crate'], brewery: ['tavern', 'crate'], inn: ['tavern', 'tavern', 'laugh', 'dog'], market: ['market'], stable: ['neigh', 'snort'], ranch: ['cow', 'neigh', 'sheep'], granary: ['crate', 'chicken'], warehouse: ['crate'], customs: ['crate', 'shout'], fishery: ['gull', 'splash'], mine: ['pick', 'cart'], quarry: ['pick'], adit: ['pick'], saltworks: ['pick', 'splash'], well: ['well'], fountain: ['splash'], bakery: ['fire', 'crate'], wheelwright: ['build', 'saw'], cooper: ['build', 'hammer'], stonecutter: ['pick', 'hammer'], foundry: ['hammer', 'fire'], ropewalk: ['creak'], sailloft: ['creak', 'gull'], fishmarket: ['market', 'gull'], bazaar: ['market', 'market', 'shout'], caravanserai: ['snort', 'market'], longhall: ['tavern', 'laugh'], lodge: ['dog', 'tavern'], tannery: ['splash'], weaver: ['splash'], sauna: ['fire'], smokehouse: ['fire'], school: ['laugh'], winery: ['crate'], sheepfold: ['sheep', 'sheep', 'dog'], stud: ['neigh', 'snort', 'clop'], dairy: ['sheep', 'crate'], winepress: ['creak', 'crate'], tearoom: ['crate', 'fire'], silkhouse: ['creak'], oilpress: ['creak', 'crate'], datery: ['splash', 'crate'], camelyard: ['snort', 'shout'], tarkiln: ['fire', 'chop'], trapper: ['dog', 'chop'], herdcamp: ['snort', 'dog'], claypit: ['pick', 'splash'], pottery: ['fire', 'crate'], peatery: ['pick', 'splash'], oysterbeds: ['splash', 'gull'], kelpracks: ['gull', 'fire'] }; // close up: by the buildings of the town plan
const placesOf = new WeakMap();
function lifeStep() {
  if (!soundReady()) return;
  newsSounds();
  const spots = [...heardNow]; heardNow.clear(); if (cam.scale < 5 || paused) return;
  const inV = viewTest(), size = state.size, z = cam.scale, near = Math.min(1, z / 12), now = performance.now();
  spots.sort(() => sndRand() - 0.5); let few = sndRand() < 0.45 ? 2 : 1; for (const [name, [x, y, n]] of spots) if (few > 0 && sndRand() < (HEARD_RATE[name] || 0.3) * Math.min(0.8, 0.45 + n / 100) && playSound(name, x, y)) few--; // a few at a time, with pauses: a place is a murmur, not a din
  let budget = 1; const go = (name, x, y) => { if (budget > 0 && playSound(name, x, y)) budget--; };
  for (const c of state.cities) {
    if (!inV(c.x, c.y, 6) || state.owner[c.y * size + c.x] < 0) continue; const siege = c.castle && c.castle.siege, plan = z >= 14 ? TownPlan.peek(c) : null;
    if (plan) { // close up: a building that stands on the screen, and houses that fall down
      let L = placesOf.get(plan); if (!L) placesOf.set(plan, L = plan.items.filter(i => i.t === 'lm' && PLACE_SOUND[i.kind])); const l = siege ? [] : L.filter(i => inV(i.x / 64, i.y / 64, 0.5) && !TownPlan.burnt(c, i));
      if (l.length && sndRand() < 0.3) { const i = sndPick(l); go(sndPick(PLACE_SOUND[i.kind]), i.x / 64, i.y / 64); }
      for (const i of plan.items) { if (i.t !== 'house' && i.t !== 'lm') continue; const s = Homes.stage(c, i) & 15, was = houseWas.get(i); houseWas.set(i, s); if (was !== undefined && was !== s && (s === Homes.FALLEN || s === Homes.HEAP || s === Homes.SPARS) && was !== Homes.FALLEN && inV(i.x / 64, i.y / 64, 0)) playSound('collapse', i.x / 64, i.y / 64); }
    } else if (!siege && sndRand() < 0.3 * near && c.size > 0 && c.footprint && c.kinds) { const n = (sndRand() * Math.min(c.size, c.footprint.length)) | 0, t = c.footprint[n], list = KIND_SOUND[c.kinds[n]]; if (list) go(sndPick(list), (t % size) + 0.5, ((t / size) | 0) + 0.5); }
    if (c.dock && inV(c.x, c.y, 1) && sndRand() < 0.13 * near) go(sndPick(['gull', 'gull', 'creak', 'shipbell', 'splash', 'row', 'crate', 'shiphorn']), c.x + 0.5, c.y + 0.5);
    if (c.recruits > 1 && z < 16 && sndRand() < 0.08 * near) go('drill', c.x + 0.5, c.y + 0.5);
  }
  if (z >= 16) { const b = TownFolk.ringing(now), m = TownFolk.ringing(now, 2); if (b) playSound('bell', b.x / 64, b.y / 64); if (m) playSound('hymn', m.x / 64, m.y / 64); } // the bells call to church, then they sing
  if (z < 16) for (const m of Traffic.list) if (inV(m.x, m.y, 1) && sndRand() < 0.06 * near) { go(sndPick(['cart', 'cart', 'cow']), m.x, m.y); break; } // farther out: wheels and oxen on the roads
  if (z < 16) for (const r of state.routes || []) { // roads being laid: picks, axes and hammers at the two working ends
    if (roadDone(r) || !r.path) continue; const ends = roadEnds(r); if (!ends.length) continue; const e = r.path[Math.round(ends[(sndRand() * ends.length) | 0][0])], x = (e % size) + 0.5, y = ((e / size) | 0) + 0.5; if (inV(x, y, 1) && sndRand() < 0.4 * near) { go(sndPick(['pick', 'chop', 'build', 'pick']), x, y); break; }
  }
}
setInterval(lifeStep, 600);
