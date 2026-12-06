// ---- sound: every sound is made live with the Web Audio API (no sound files), so the game stays one small static folder ----
// Sound is decoration only: it reads the simulation and the camera but never changes them. It uses its own random numbers
// (never Math.random, which the simulation shares), so a seed gives the same world with sound on or off.
// Browsers keep audio locked until the player clicks, touches or presses a key once; `unlockAudio` does that on the first gesture.
let AC = null, masterGain = null, noiseBuf = null, ambience = null, activeVoices = 0;
let sndSeed = 12345;
function sndRand() { sndSeed = (sndSeed * 1664525 + 1013904223) >>> 0; return sndSeed / 4294967296; }
const SOUND_COOLDOWN = { clash: 250, boom: 140, fallen: 500, naval: 600, march: 2500, sail: 2500, wake: 1800, cannon: 220, splinter: 700, shout: 900 };
const soundLast = {};

function unlockAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    AC = new Ctx();
    masterGain = AC.createGain(); masterGain.gain.value = SETTINGS.volume;
    const comp = AC.createDynamicsCompressor(); // many sounds at once must not clip
    masterGain.connect(comp); comp.connect(AC.destination);
    noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = sndRand() * 2 - 1;
    applySound();
  } catch (e) { AC = null; }
}
['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, unlockAudio, { passive: true }));

function applySound() { // called when a sound setting changes
  if (!AC) return;
  masterGain.gain.value = SETTINGS.sound ? SETTINGS.volume : 0;
  if (SETTINGS.sound && SETTINGS.ambience) startAmbience(); else stopAmbience();
}

// ---- building blocks ----
function sndEnv(g, t, a, peak, dur) { // fast attack, exponential fall
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function sndOut(node, pan, vol, open) { // volume, muffling (open 0..1: far away sounds lose their high tones) and left-right position, then to the master
  const g = AC.createGain(); g.gain.value = vol;
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500 + 15000 * (open === undefined ? 1 : open * open);
  node.connect(lp); lp.connect(g);
  let last = g;
  if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = pan; g.connect(p); last = p; }
  last.connect(masterGain);
  return g;
}
function sndTone(t, f0, f1, dur, type, peak, out, atk = 0.005) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  sndEnv(g, t, atk, peak, dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
}
function sndNoise(t, dur, filt, f0, f1, q, peak, out, atk = 0.005) {
  const s = AC.createBufferSource(); s.buffer = noiseBuf;
  const f = AC.createBiquadFilter(), g = AC.createGain();
  f.type = filt; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  sndEnv(g, t, atk, peak, dur);
  s.connect(f); f.connect(g); g.connect(out);
  s.start(t, sndRand() * 1.5, dur + 0.05);
}

// ---- the sounds ----
const SOUNDS = {
  boom(t, o) { // crack, fireball roar, deep thump, a late rumble and falling debris
    sndNoise(t, 0.06, 'highpass', 2500, 2500, 0.7, 0.9, o, 0.001);
    sndNoise(t, 1.3, 'lowpass', 2200, 70, 0.8, 1.0, o, 0.004);
    sndTone(t, 140, 28, 0.9, 'sine', 1.1, o, 0.003);
    sndNoise(t + 0.15, 1.8, 'lowpass', 220, 50, 1.2, 0.7, o, 0.15);
    for (let i = 0; i < 4; i++) sndNoise(t + 0.4 + sndRand() * 0.8, 0.07, 'bandpass', 1500 + sndRand() * 2000, 800, 2, 0.18, o, 0.002);
  },
  clash(t, o) { // swords and shields: a few metallic hits and a shout of noise
    for (let i = 0; i < 3 + (sndRand() * 3 | 0); i++) {
      const tt = t + sndRand() * 0.6, f = 1800 + sndRand() * 2600;
      sndTone(tt, f, f * 0.97, 0.18, 'square', 0.07, o, 0.001); sndTone(tt, f * 1.51, f * 1.5, 0.12, 'sine', 0.08, o, 0.001);
      sndNoise(tt, 0.05, 'bandpass', 3500, 3000, 1.5, 0.25, o, 0.001);
    }
    sndNoise(t, 0.7, 'bandpass', 700, 500, 0.7, 0.12, o, 0.2);
  },
  fallen(t, o) { sndTone(t, 150, 60, 0.35, 'triangle', 0.5, o); sndNoise(t, 0.3, 'lowpass', 400, 120, 0.5, 0.4, o); },
  naval(t, o) { sndNoise(t, 0.9, 'lowpass', 1400, 120, 0.8, 0.9, o); sndTone(t, 90, 40, 0.6, 'sine', 0.9, o); sndNoise(t + 0.35, 0.7, 'bandpass', 1800, 600, 1, 0.3, o); },
  march(t, o) { for (let i = 0; i < 4; i++) sndTone(t + i * 0.28, 90, 70, 0.12, 'sine', 0.3, o, 0.003); }, // drum steps
  wake(t, o) { sndNoise(t, 1.6, 'bandpass', 500, 1100, 0.9, 0.35, o, 0.5); sndNoise(t + 0.2, 1.2, 'highpass', 2500, 1800, 0.5, 0.06, o, 0.4); }, // water running along a hull
  cannon(t, o) { // a broadside: sharp bang, deep thump, smoke hiss, and the splash of the shot
    sndNoise(t, 0.05, 'highpass', 2000, 2000, 0.7, 0.8, o, 0.001); sndNoise(t, 0.5, 'lowpass', 1800, 100, 0.8, 0.9, o, 0.002);
    sndTone(t, 120, 40, 0.4, 'sine', 0.9, o, 0.002); sndNoise(t + 0.5 + sndRand() * 0.5, 0.5, 'bandpass', 2200, 700, 0.8, 0.25, o, 0.02);
  },
  splinter(t, o) { // timber cracking and tearing
    sndNoise(t, 0.25, 'bandpass', 900, 300, 3, 0.7, o, 0.002);
    for (let i = 0; i < 4; i++) sndTone(t + i * 0.05 + sndRand() * 0.04, 250 + sndRand() * 300, 120, 0.1, 'sawtooth', 0.25, o, 0.001);
    sndNoise(t + 0.1, 0.6, 'lowpass', 500, 120, 0.6, 0.4, o, 0.05);
  },
  shout(t, o) { for (let i = 0; i < 3; i++) { const f = 180 + sndRand() * 150, tt = t + i * 0.22 + sndRand() * 0.1; sndTone(tt, f, f * 0.75, 0.35, 'sawtooth', 0.09, o, 0.05); sndNoise(tt, 0.3, 'bandpass', f * 4, f * 3, 1.5, 0.08, o, 0.05); } }, // crews calling out
  sail(t, o) { sndNoise(t, 1.6, 'bandpass', 400, 700, 0.6, 0.18, o, 0.4); }, // a gust in the sails
};

// playSound(name, x, y): x, y in tiles; no position = the same loudness everywhere (interface and nation-wide sounds).
function playSound(name, x, y) {
  if (!AC || !SETTINGS.sound || AC.state !== 'running' || !SOUNDS[name] || activeVoices > 28) return;
  if ((name === 'boom' || name === 'naval' || name === 'cannon' || name === 'splinter' || name === 'shout' || name === 'clash' || name === 'fallen') && !SETTINGS.battleSounds) return;
  const now = performance.now();
  if (now - (soundLast[name] || 0) < (SOUND_COOLDOWN[name] || 100)) return;
  let vol = SETTINGS.sfxVolume, pan = 0, open = 1;
  if (typeof x === 'number' && SETTINGS.spatial && typeof cam !== 'undefined' && canvas) { // far from the camera or off screen: quieter or silent
    const W = canvas.width, H = canvas.height, sx = (x - cam.x) * cam.scale, sy = (y - cam.y) * cam.scale;
    if (Math.abs(sx) > W / 2 + 80 || Math.abs(sy) > H / 2 + 80) return;
    pan = Math.max(-0.9, Math.min(0.9, sx / (W / 2)));
    const close = Math.min(1, cam.scale / 12), off = Math.min(1, Math.hypot(sx / W, sy / H) * 1.4); // close = zoom, off = distance from the screen middle
    vol *= (0.02 + 0.98 * close * close) * (1 - 0.4 * off); // zoomed far out the world is almost silent, close up it is loud
    open = 0.1 + 0.9 * close * (1 - 0.5 * off); // and muffled
  }
  if (typeof speed === 'number' && speed > 2) vol *= 2 / speed + 0.25; // fast forward: fewer and softer
  soundLast[name] = now;
  activeVoices++;
  setTimeout(() => { activeVoices--; }, 1500);
  const bus = AC.createGain(); sndOut(bus, pan, vol * 0.8, open); // all parts of one sound feed this bus
  SOUNDS[name](AC.currentTime + 0.01, bus);
}

// ---- ambience: wind that follows the zoom, waves near the sea, a few birds when close to the ground ----
function startAmbience() {
  if (ambience || !AC) return;
  const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 0.6;
  const g = AC.createGain(); g.gain.value = 0;
  src.connect(f); f.connect(g); g.connect(masterGain); src.start();
  const timer = setInterval(ambienceStep, 1500);
  ambience = { src, g, f, timer };
}
function stopAmbience() {
  if (!ambience) return;
  clearInterval(ambience.timer);
  try { ambience.src.stop(); } catch (e) { /* already stopped */ }
  ambience = null;
}
function ambienceStep() {
  if (!ambience || !AC || !SETTINGS.sound || typeof cam === 'undefined' || typeof world === 'undefined' || !world) return;
  const near = Math.min(1, cam.scale / 16);
  let sea = 0; // share of water in a small window round the camera
  const cx = Math.floor(cam.x), cy = Math.floor(cam.y), r = 6;
  for (let dy = -r; dy <= r; dy += 3) for (let dx = -r; dx <= r; dx += 3) {
    const x = cx + dx, y = cy + dy;
    if (x < 0 || y < 0 || x >= world.size || y >= world.size) continue;
    const k = world.tiles[y][x]; if (k === T.DEEP || k === T.SHALLOW) sea++;
  }
  sea /= 25;
  const t = AC.currentTime;
  ambience.g.gain.linearRampToValueAtTime((0.005 + 0.1 * near * near + 0.08 * sea * near * near) * SETTINGS.ambienceVolume * 2, t + 1.4);
  ambience.f.frequency.linearRampToValueAtTime(350 + 500 * sea + 300 * near, t + 1.4);
  if (sea > 0 && near > 0.2 && sndRand() < 0.35 + sea) { // sea near the camera: waves breaking, louder close up
    const b = AC.createGain(); b.gain.value = 0.5 * near * near * Math.min(1, 0.3 + sea) * SETTINGS.ambienceVolume * 2;
    const pan = sndRand() * 1.2 - 0.6; if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = pan; b.connect(p); p.connect(masterGain); } else b.connect(masterGain);
    SOUNDS.wave(t + sndRand() * 0.5, b);
  }
  if (near > 0.5 && sea < 0.3 && sndRand() < 0.5 && SOUNDS.bird) SOUNDS.bird(t + sndRand(), (() => { const b = AC.createGain(); b.gain.value = 0.25 * near * SETTINGS.ambienceVolume * 2; b.connect(masterGain); return b; })());
}
SOUNDS.wave = (t, o) => { sndNoise(t, 3.2, 'lowpass', 500, 1500, 0.7, 0.5, o, 1.2); sndNoise(t + 1.2, 2.4, 'bandpass', 1800, 500, 0.6, 0.18, o, 0.3); }; // a wave rolls in and washes out
SOUNDS.bird = (t, o) => { const f = 2200 + sndRand() * 1200; for (let i = 0; i < 2 + (sndRand() * 3 | 0); i++) sndTone(t + i * 0.12, f, f * 1.25, 0.08, 'sine', 0.2, o, 0.005); };

// ---- the sound of battle and movement: land fights and naval battles near the camera make clashes whose rate follows how close the camera is and how many fights it sees ----
function battleStep() {
  if (!AC || !SETTINGS.sound || AC.state !== 'running' || typeof state === 'undefined' || !state || typeof cam === 'undefined' || !canvas) return;
  const W = canvas.width / cam.scale, H = canvas.height / cam.scale; // the visible part of the map in tiles
  let near = 0, nx = 0, ny = 0;
  const spots = [];
  for (const f of state.fights || []) spots.push([f.x, f.y, 1]);
  
  for (const [x, y, w] of spots) {
    if (Math.abs(x - cam.x) > W / 2 + 4 || Math.abs(y - cam.y) > H / 2 + 4) continue;
    near += w; nx = x; ny = y;
  }
  if (cam.scale >= 6 && sndRand() < 0.5) { // movement: marching armies and sailing ships in view (only when zoomed in)
    const list = sndRand() < 0.5 ? state.corps : state.ships, name = list === state.corps ? 'march' : 'sail';
    for (let k = 0; k < 6 && list && list.length; k++) {
      const u = list[(sndRand() * list.length) | 0];
      if (u && typeof u.x === 'number' && !u.fight && Math.abs(u.x - cam.x) < W / 2 && Math.abs(u.y - cam.y) < H / 2) { playSound(name, u.x, u.y); break; }
    }
  }
  if (cam.scale >= 4 && state.ships && sndRand() < 0.6) { // ships under way push water aside
    for (let k = 0; k < 6; k++) {
      const u = state.ships[(sndRand() * state.ships.length) | 0];
      if (u && typeof u.x === 'number' && u.path && !u.battle && Math.abs(u.x - cam.x) < W / 2 && Math.abs(u.y - cam.y) < H / 2) { playSound('wake', u.x, u.y); break; }
    }
  }
  if (SETTINGS.battleSounds) for (const bt of state.battles || []) { // ships fighting: every battle in view fires, splinters and shouts, near or far
    const ax = (bt.a.x + bt.b.x) / 2, ay = (bt.a.y + bt.b.y) / 2;
    if (Math.abs(ax - cam.x) > W / 2 + 4 || Math.abs(ay - cam.y) > H / 2 + 4) continue;
    const spread = () => (sndRand() - 0.5) * 2.5, big = bt.dur > 20 ? 1 : 0.5; // a long battle is a big one
    if (sndRand() < 0.55 * big + 0.2) playSound('cannon', bt.a.x + spread(), bt.a.y + spread());
    if (sndRand() < 0.35 * big + 0.1) playSound('cannon', bt.b.x + spread(), bt.b.y + spread());
    if (sndRand() < 0.2) playSound('splinter', ax + spread(), ay + spread());
    if (sndRand() < 0.15) playSound('shout', ax + spread(), ay + spread());
  }
  if (!near || !SETTINGS.battleSounds) return;
  const chance = Math.min(1, 0.25 + near * 0.25) * Math.min(1, 0.3 + cam.scale / 10);
  if (sndRand() < chance) playSound('clash', nx + (sndRand() - 0.5) * 3, ny + (sndRand() - 0.5) * 3);
}
setInterval(battleStep, 450);
