// ---- sound: every sound is made live with the Web Audio API (no sound files), so the game stays one small static folder ----
// Sound is decoration only: it reads the simulation and the camera but never changes them. It uses its own random numbers
// (never Math.random, which the simulation shares), so a seed gives the same world with sound on or off.
// Browsers keep audio locked until the player clicks, touches or presses a key once; `unlockAudio` does that on the first gesture.
let AC = null, masterGain = null, noiseBuf = null, ambience = null, activeVoices = 0;
let sndSeed = 12345;
function sndRand() { sndSeed = (sndSeed * 1664525 + 1013904223) >>> 0; return sndSeed / 4294967296; }
const SOUND_COOLDOWN = { clash: 250, boom: 140, fallen: 500, naval: 600, horn: 3000, chime: 1500, coins: 900, bell: 1500, doom: 3000, click: 40, march: 2500, build: 1200, splash: 400, fire: 1200, sail: 2500 };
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
  splash(t, o) { sndNoise(t, 0.5, 'bandpass', 2500, 700, 0.8, 0.5, o, 0.02); },
  horn(t, o) { // a war horn: two low notes with a rough tone
    sndTone(t, 130, 130, 1.2, 'sawtooth', 0.35, o, 0.15); sndTone(t, 131.5, 131.5, 1.2, 'square', 0.15, o, 0.15);
    sndTone(t + 1.0, 98, 98, 1.6, 'sawtooth', 0.35, o, 0.15); sndTone(t + 1.0, 99.2, 99.2, 1.6, 'square', 0.15, o, 0.15);
  },
  chime(t, o) { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => sndTone(t + i * 0.16, f, f, 1.4, 'sine', 0.3, o, 0.01)); }, // peace and treaties: a rising bell arpeggio
  coins(t, o) { [1568, 2093, 1760].forEach((f, i) => sndTone(t + i * 0.07, f, f, 0.3, 'triangle', 0.22, o, 0.002)); },
  bell(t, o) { sndTone(t, 392, 392, 2.2, 'sine', 0.45, o, 0.005); sndTone(t, 784 * 1.01, 784 * 1.01, 1.6, 'sine', 0.2, o, 0.005); sndTone(t, 1180, 1180, 1.0, 'sine', 0.12, o, 0.005); },
  doom(t, o) { [196, 164.8, 130.8].forEach((f, i) => sndTone(t + i * 0.55, f, f * 0.98, 1.3, 'triangle', 0.4, o, 0.03)); }, // a nation falls: three falling notes
  build(t, o) { for (let i = 0; i < 3; i++) { sndNoise(t + i * 0.18, 0.08, 'bandpass', 1400, 900, 2, 0.3, o, 0.002); sndTone(t + i * 0.18, 220, 160, 0.08, 'square', 0.12, o, 0.002); } }, // hammering
  fire(t, o) { for (let i = 0; i < 6; i++) sndNoise(t + i * 0.11, 0.08, 'highpass', 3000 + sndRand() * 3000, 3000, 1, 0.2, o, 0.002); },
  march(t, o) { for (let i = 0; i < 4; i++) sndTone(t + i * 0.28, 90, 70, 0.12, 'sine', 0.3, o, 0.003); }, // drum steps
  sail(t, o) { sndNoise(t, 1.6, 'bandpass', 400, 700, 0.6, 0.18, o, 0.4); }, // a gust in the sails
  click(t, o) { sndTone(t, 880, 660, 0.06, 'square', 0.12, o, 0.002); },
};

// playSound(name, x, y): x, y in tiles; no position = the same loudness everywhere (interface and nation-wide sounds).
function playSound(name, x, y) {
  if (!AC || !SETTINGS.sound || AC.state !== 'running' || !SOUNDS[name] || activeVoices > 28) return;
  if (name === 'click' && !SETTINGS.uiSounds) return;
  if ((name === 'boom' || name === 'naval' || name === 'clash' || name === 'fallen') && !SETTINGS.battleSounds) return;
  const now = performance.now();
  if (now - (soundLast[name] || 0) < (SOUND_COOLDOWN[name] || 100)) return;
  let vol = SETTINGS.sfxVolume, pan = 0, open = 1;
  if (typeof x === 'number' && SETTINGS.spatial && typeof cam !== 'undefined' && canvas) { // far from the camera or off screen: quieter or silent
    const W = canvas.width, H = canvas.height, sx = (x - cam.x) * cam.scale, sy = (y - cam.y) * cam.scale;
    if (Math.abs(sx) > W / 2 + 80 || Math.abs(sy) > H / 2 + 80) return;
    pan = Math.max(-0.9, Math.min(0.9, sx / (W / 2)));
    const close = Math.min(1, cam.scale / 12), off = Math.min(1, Math.hypot(sx / W, sy / H) * 1.4); // close = zoom, off = distance from the screen middle
    vol *= (0.2 + 0.8 * close) * (1 - 0.4 * off); // zoomed far out the world is quiet, close up it is loud
    open = 0.25 + 0.75 * close * (1 - 0.5 * off); // and muffled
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
  ambience.g.gain.linearRampToValueAtTime((0.03 + 0.08 * near + 0.08 * sea * near) * SETTINGS.ambienceVolume * 2, t + 1.4);
  ambience.f.frequency.linearRampToValueAtTime(350 + 500 * sea + 300 * near, t + 1.4);
  if (near > 0.5 && sea < 0.3 && sndRand() < 0.5 && SOUNDS.bird) SOUNDS.bird(t + sndRand(), (() => { const b = AC.createGain(); b.gain.value = 0.25 * near * SETTINGS.ambienceVolume * 2; b.connect(masterGain); return b; })());
}
SOUNDS.bird = (t, o) => { const f = 2200 + sndRand() * 1200; for (let i = 0; i < 2 + (sndRand() * 3 | 0); i++) sndTone(t + i * 0.12, f, f * 1.25, 0.08, 'sine', 0.2, o, 0.005); };

// ---- event log lines that deserve a sound (the log is stored in English, so these patterns match the English text) ----
const LOG_SOUNDS = [
  [/declares war|lays siege/, 'horn'],
  [/make peace|form an alliance|ally against/, 'chime'],
  [/start trading|open (sea|river) trade|buys .* tiles|A road now links/, 'coins'],
  [/has fallen|collapses: no city|merges into|surrenders to/, 'doom'],
  [/breached|storms and takes|devastated|Plague|overrun/, 'bell'],
  [/begins to build castle|finished its castle|founds the settlement|fishing harbor/, 'build'],
  [/lands .* soldiers|sends a (warship|wave)/, 'sail'],
];
function logSound(text) { // called by logEvent: the sound has no position, a log line has none either
  for (const [re, name] of LOG_SOUNDS) if (re.test(text)) { playSound(name); return; }
}

// ---- interface clicks: every button gets a small click ----
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button, select, .nation-row, #legend li')) playSound('click'); }, true);

// ---- the sound of battle: land fights and naval battles near the camera make clashes whose rate follows how close the camera is and how many fights it sees ----
function battleStep() {
  if (!AC || !SETTINGS.sound || !SETTINGS.battleSounds || AC.state !== 'running' || typeof state === 'undefined' || !state || typeof cam === 'undefined' || !canvas) return;
  const W = canvas.width / cam.scale, H = canvas.height / cam.scale; // the visible part of the map in tiles
  let near = 0, nx = 0, ny = 0;
  const spots = [];
  for (const f of state.fights || []) spots.push([f.x, f.y, 1]);
  for (const b of state.battles || []) spots.push([b.cx, b.cy, 0.6]);
  for (const [x, y, w] of spots) {
    if (Math.abs(x - cam.x) > W / 2 + 4 || Math.abs(y - cam.y) > H / 2 + 4) continue;
    near += w; nx = x; ny = y;
  }
  if (!near) return;
  const chance = Math.min(1, 0.25 + near * 0.25) * Math.min(1, 0.3 + cam.scale / 10);
  if (sndRand() < chance) playSound('clash', nx + (sndRand() - 0.5) * 3, ny + (sndRand() - 0.5) * 3);
}
setInterval(battleStep, 450);
