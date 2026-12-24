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
  if (!AC || !SETTINGS.sound || AC.state !== 'running' || !SOUNDS[name] || activeVoices > 20 || document.hidden) return;
  if (BATTLE_SOUNDS.has(name) ? !SETTINGS.battleSounds : (name !== 'march' && name !== 'sail' && name !== 'wake' && name !== 'wave' && name !== 'bird' && !SETTINGS.lifeSounds)) return; // battle sounds and town/country sounds have their own switches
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

// ---- more building blocks ----
function sndBell(t, f, dur, peak, o) { // a struck bell: a hum, a strike tone and inharmonic overtones, the high ones dying first
  for (const [r, a] of [[0.5, 0.6], [1, 1], [1.19, 0.5], [1.5, 0.35], [2, 0.5], [2.74, 0.3], [3.9, 0.15]]) sndTone(t, f * r, f * r * 0.998, dur / (0.6 + r * 0.5), 'sine', peak * a, o, 0.002);
}
function sndVoice(t, f0, f1, dur, peak, o, atk) { // a rough human voice: a buzzing tone and breathy noise on the same pitch
  sndTone(t, f0, f1, dur, 'sawtooth', peak, o, atk); sndNoise(t, dur, 'bandpass', f0 * 5, f1 * 5, 1.5, peak * 0.8, o, atk);
}
function sndPick(list) { return list[(sndRand() * list.length) | 0]; }

// ---- land battle: single sounds that battleStep mixes (blades, shields, spears, mail, blows, cries, drums, horns, arrows, hooves) ----
Object.assign(SOUNDS, {
  blade(t, o) { const f = 1500 + sndRand() * 2200; sndTone(t, f, f * 0.99, 0.5, 'sine', 0.13, o, 0.001); sndTone(t, f * 2.76, f * 2.74, 0.25, 'sine', 0.07, o, 0.001); sndNoise(t, 0.04, 'highpass', 4000, 4000, 0.7, 0.3, o, 0.001); }, // one sword ringing on another
  shield(t, o) { sndTone(t, 200, 90, 0.12, 'triangle', 0.5, o, 0.002); sndNoise(t, 0.09, 'bandpass', 900, 500, 1.2, 0.5, o, 0.001); sndTone(t + 0.01, 620, 600, 0.2, 'square', 0.05, o, 0.001); }, // a blow on a wooden shield with a metal rim
  spear(t, o) { sndNoise(t, 0.05, 'bandpass', 2500, 1800, 2, 0.4, o, 0.001); sndTone(t, 320, 160, 0.08, 'sawtooth', 0.18, o, 0.001); sndTone(t + 0.04, 130, 70, 0.1, 'sine', 0.3, o, 0.002); }, // a spear point striking
  armor(t, o) { for (let i = 0; i < 5; i++) sndNoise(t + i * 0.035 + sndRand() * 0.02, 0.03, 'bandpass', 3000 + sndRand() * 1500, 3500, 4, 0.16, o, 0.001); }, // mail and plates jingling
  hit(t, o) { sndTone(t, 110, 55, 0.14, 'sine', 0.7, o, 0.002); sndNoise(t, 0.08, 'lowpass', 700, 200, 0.7, 0.4, o, 0.001); }, // a heavy blow
  cry(t, o) { const f = 240 + sndRand() * 140; sndVoice(t, f, f * 0.55, 0.7, 0.1, o, 0.04); }, // a soldier crying out as he falls
  warcry(t, o) { for (let i = 0; i < 5; i++) { const f = 110 + sndRand() * 90, tt = t + sndRand() * 0.25; sndVoice(tt, f, f * 1.15, 0.9, 0.07, o, 0.12); } }, // a line of men roaring
  horn(t, o) { // a war horn: two long low notes
    const f = sndRand() < 0.5 ? 98 : 110;
    sndTone(t, f, f, 1.5, 'sawtooth', 0.2, o, 0.25); sndTone(t, f * 1.5, f * 1.5, 1.5, 'sawtooth', 0.09, o, 0.3);
    sndTone(t + 1.0, f * 1.19, f * 1.19, 1.8, 'sawtooth', 0.2, o, 0.2); sndTone(t + 1.0, f * 1.78, f * 1.78, 1.8, 'sawtooth', 0.08, o, 0.25);
  },
  drum(t, o) { for (const [d, a] of [[0, 1], [0.3, 0.7], [0.6, 1], [0.78, 0.6]]) { sndTone(t + d, 120, 50, 0.3, 'sine', 0.7 * a, o, 0.002); sndNoise(t + d, 0.1, 'lowpass', 800, 200, 0.7, 0.3 * a, o, 0.001); } }, // a war drum
  arrow(t, o) { // a volley: a rising hiss, then many thuds into shields and ground
    for (let i = 0; i < 8; i++) sndNoise(t + sndRand() * 0.25, 0.3, 'bandpass', 2600 + sndRand() * 800, 1400, 2, 0.1, o, 0.12);
    for (let i = 0; i < 7; i++) { const tt = t + 0.6 + sndRand() * 0.5; sndTone(tt, 150, 70, 0.06, 'sine', 0.25, o, 0.001); sndNoise(tt, 0.04, 'lowpass', 1200, 400, 0.7, 0.2, o, 0.001); }
  },
  hooves(t, o) { for (let i = 0; i < 9; i++) { const tt = t + i * 0.12 + (i % 2 ? 0.035 : 0); sndNoise(tt, 0.05, 'bandpass', 500 + sndRand() * 300, 400, 1.5, 0.25, o, 0.001); sndTone(tt, 120, 80, 0.06, 'sine', 0.18, o, 0.001); } }, // a gallop
  neigh(t, o) { sndTone(t, 520, 900, 0.3, 'sawtooth', 0.09, o, 0.03); sndTone(t + 0.3, 900, 620, 0.25, 'sawtooth', 0.09, o, 0.01); sndTone(t + 0.55, 620, 420, 0.4, 'sawtooth', 0.07, o, 0.01); sndNoise(t, 0.9, 'bandpass', 2500, 1800, 1, 0.05, o, 0.1); },
  banner(t, o) { for (let i = 0; i < 3; i++) sndNoise(t + i * 0.22, 0.3, 'bandpass', 500 + i * 120, 700, 0.8, 0.14, o, 0.06); }, // a flag snapping in the wind
});

// ---- sieges and fire: engines, falling masonry, burning timber ----
Object.assign(SOUNDS, {
  ram(t, o) { sndTone(t, 70, 35, 0.5, 'sine', 1.0, o, 0.003); sndNoise(t, 0.4, 'lowpass', 500, 100, 0.8, 0.8, o, 0.002); sndTone(t + 0.1, 190, 120, 0.4, 'sawtooth', 0.07, o, 0.05); }, // the ram hitting a gate
  catapult(t, o) { // creak of the arm, the throw, the stone whistling in, the impact
    sndTone(t, 120, 210, 0.6, 'sawtooth', 0.09, o, 0.3); sndNoise(t, 0.6, 'bandpass', 300, 600, 3, 0.1, o, 0.3);
    sndTone(t + 0.6, 85, 38, 0.35, 'sine', 0.8, o, 0.003); sndNoise(t + 0.6, 0.2, 'lowpass', 900, 200, 0.7, 0.5, o, 0.002);
    sndTone(t + 0.7, 950, 320, 0.9, 'sine', 0.06, o, 0.2);
    sndNoise(t + 1.6, 0.8, 'lowpass', 1100, 120, 0.9, 0.7, o, 0.003); sndTone(t + 1.6, 65, 30, 0.7, 'sine', 0.9, o, 0.003);
  },
  ballista(t, o) { sndTone(t, 330, 170, 0.35, 'sawtooth', 0.2, o, 0.001); sndTone(t, 660, 350, 0.3, 'sine', 0.1, o, 0.001); sndNoise(t + 0.05, 0.3, 'bandpass', 3000, 1500, 1.5, 0.15, o, 0.02); sndTone(t + 0.55, 140, 60, 0.1, 'sine', 0.3, o, 0.001); },
  crumble(t, o) { // masonry falling
    sndNoise(t, 2.0, 'lowpass', 1200, 100, 0.8, 0.7, o, 0.05); sndTone(t, 50, 28, 1.6, 'sine', 0.8, o, 0.02);
    for (let i = 0; i < 9; i++) sndNoise(t + 0.2 + sndRand() * 1.7, 0.06, 'bandpass', 700 + sndRand() * 1800, 500, 2, 0.2, o, 0.001);
  },
  gate(t, o) { sndNoise(t, 0.5, 'bandpass', 400, 150, 1, 0.9, o, 0.003); sndTone(t, 95, 45, 0.5, 'sawtooth', 0.3, o, 0.003); for (let i = 0; i < 4; i++) sndTone(t + 0.05 + i * 0.05, 250 + sndRand() * 300, 120, 0.1, 'sawtooth', 0.2, o, 0.001); },
  fire(t, o) { sndNoise(t, 1.4, 'highpass', 2000, 2500, 0.5, 0.06, o, 0.3); for (let i = 0; i < 9; i++) sndNoise(t + sndRand() * 1.2, 0.02 + sndRand() * 0.04, 'highpass', 2500 + sndRand() * 2000, 3000, 0.7, 0.1 + sndRand() * 0.3, o, 0.001); }, // crackle
  whoosh(t, o) { sndNoise(t, 0.9, 'lowpass', 600, 2500, 0.7, 0.35, o, 0.2); }, // flames catching
  sink(t, o) { // a ship going down: timber groaning, air bubbling out, then deep water
    sndTone(t, 150, 90, 1.2, 'sawtooth', 0.08, o, 0.3);
    for (let i = 0; i < 12; i++) { const f = 300 + sndRand() * 500; sndTone(t + 0.3 + i * 0.13 + sndRand() * 0.08, f, f * 1.6, 0.07, 'sine', 0.12, o, 0.005); }
    sndNoise(t + 0.2, 2.4, 'lowpass', 500, 90, 0.7, 0.4, o, 0.4);
  },
});

// ---- towns, harbours and the countryside ----
Object.assign(SOUNDS, {
  hammer(t, o) { for (let i = 0; i < 4; i++) { const tt = t + i * 0.3 + sndRand() * 0.05, f = 1000 + (i % 2) * 320; sndTone(tt, f, f * 0.98, 0.4, 'sine', 0.16, o, 0.001); sndTone(tt, f * 2.4, f * 2.4, 0.15, 'sine', 0.07, o, 0.001); sndNoise(tt, 0.03, 'highpass', 3000, 3000, 0.7, 0.3, o, 0.001); } }, // a smith at the anvil
  saw(t, o) { for (let i = 0; i < 5; i++) sndNoise(t + i * 0.28, 0.26, 'bandpass', 2300 + (i % 2) * 900, 3300 - (i % 2) * 900, 3, 0.12, o, 0.1); },
  chop(t, o) { for (let i = 0; i < 3; i++) { const tt = t + i * 0.5 + sndRand() * 0.1; sndTone(tt, 210, 90, 0.09, 'triangle', 0.4, o, 0.001); sndNoise(tt, 0.06, 'bandpass', 1000, 600, 1.5, 0.3, o, 0.001); } }, // an axe in wood
  pick(t, o) { for (let i = 0; i < 3; i++) { const tt = t + i * 0.45 + sndRand() * 0.08; sndTone(tt, 2300, 2250, 0.12, 'sine', 0.13, o, 0.001); sndNoise(tt, 0.04, 'highpass', 3500, 3500, 0.7, 0.3, o, 0.001); sndTone(tt + 0.02, 130, 80, 0.07, 'sine', 0.2, o, 0.001); } }, // a pick on stone
  market(t, o) { for (let i = 0; i < 7; i++) { const f = 130 + sndRand() * 130, tt = t + sndRand() * 1.4; sndVoice(tt, f, f * (0.8 + sndRand() * 0.5), 0.2 + sndRand() * 0.2, 0.025, o, 0.05); } }, // the murmur of a crowd
  bell(t, o) { for (let i = 0; i < 3; i++) sndBell(t + i * 1.5, 520, 2.6, 0.18, o); }, // a church bell
  toll(t, o) { for (let i = 0; i < 3; i++) sndBell(t + i * 2.0, 190, 3.5, 0.3, o); }, // slow and low: plague or a fallen nation
  alarm(t, o) { for (let i = 0; i < 7; i++) sndBell(t + i * 0.2, 720, 0.9, 0.14, o); }, // fast: a city sees the enemy
  shipbell(t, o) { sndBell(t, 1100, 1.4, 0.12, o); sndBell(t + 0.7, 1100, 1.4, 0.1, o); },
  shiphorn(t, o) { sndTone(t, 110, 110, 1.6, 'sawtooth', 0.2, o, 0.15); sndTone(t, 165, 165, 1.6, 'sawtooth', 0.11, o, 0.2); },
  mill(t, o) { sndTone(t, 90, 105, 1.6, 'sawtooth', 0.04, o, 0.4); for (let i = 0; i < 4; i++) sndNoise(t + i * 0.45, 0.4, 'lowpass', 350, 200, 0.7, 0.25, o, 0.15); }, // sails turning, the creak of the shaft
  dog(t, o) { for (let i = 0; i < 2 + (sndRand() * 2 | 0); i++) { const tt = t + i * 0.32; sndTone(tt, 480, 260, 0.13, 'sawtooth', 0.12, o, 0.005); sndNoise(tt, 0.1, 'bandpass', 1300, 800, 1.2, 0.15, o, 0.005); } },
  rooster(t, o) { for (const [d, a, b, l] of [[0, 520, 900, 0.2], [0.22, 900, 720, 0.24], [0.48, 720, 1050, 0.2], [0.7, 1050, 450, 0.55]]) sndTone(t + d, a, b, l, 'sawtooth', 0.07, o, 0.02); },
  chicken(t, o) { for (let i = 0; i < 4; i++) sndTone(t + i * 0.1 + sndRand() * 0.03, 650 + sndRand() * 250, 520, 0.05, 'square', 0.05, o, 0.002); },
  cow(t, o) { sndVoice(t, 135, 105, 1.3, 0.1, o, 0.25); sndTone(t, 270, 210, 1.3, 'sine', 0.04, o, 0.3); }, // a low moo
  cart(t, o) { sndTone(t, 300, 250, 0.7, 'sawtooth', 0.05, o, 0.3); for (let i = 0; i < 6; i++) { const tt = t + i * 0.11; sndNoise(tt, 0.05, 'bandpass', 250, 200, 1, 0.2, o, 0.002); sndTone(tt, 75, 60, 0.07, 'sine', 0.2, o, 0.002); } }, // a wheel creaking over the road
  gull(t, o) { for (let i = 0; i < 2 + (sndRand() * 2 | 0); i++) { const tt = t + i * 0.45; sndTone(tt, 1600, 2300, 0.18, 'sine', 0.1, o, 0.02); sndTone(tt + 0.18, 2300, 1500, 0.22, 'sine', 0.1, o, 0.01); } },
  creak(t, o) { sndTone(t, 150, 240, 0.6, 'sawtooth', 0.06, o, 0.2); sndTone(t + 0.6, 240, 140, 0.5, 'sawtooth', 0.05, o, 0.1); sndNoise(t, 1.1, 'bandpass', 400, 500, 2, 0.05, o, 0.2); }, // rope and timber working
  splash(t, o) { sndNoise(t, 0.5, 'bandpass', 1100, 500, 0.8, 0.3, o, 0.01); sndNoise(t + 0.1, 0.3, 'highpass', 3000, 2000, 0.6, 0.08, o, 0.02); },
  leaves(t, o) { sndNoise(t, 1.8, 'bandpass', 3200, 2200, 0.7, 0.1, o, 0.6); },
  woodpecker(t, o) { for (let i = 0; i < 8; i++) { const tt = t + i * 0.07; sndNoise(tt, 0.02, 'bandpass', 1800, 1500, 2, 0.25, o, 0.001); sndTone(tt, 900, 800, 0.03, 'sine', 0.08, o, 0.001); } },
  cricket(t, o) { for (let g = 0; g < 3; g++) for (let i = 0; i < 3; i++) sndTone(t + g * 0.35 + i * 0.06, 4300, 4200, 0.035, 'sine', 0.035, o, 0.004); },
});
Object.assign(SOUND_COOLDOWN, {
  blade: 180, shield: 200, spear: 250, armor: 600, hit: 200, cry: 600, warcry: 1600, horn: 4000, drum: 1500, arrow: 1500, hooves: 2000, neigh: 3000, banner: 2500,
  ram: 500, catapult: 1200, ballista: 700, crumble: 1500, gate: 900, fire: 350, whoosh: 1200, sink: 1500,
  hammer: 1200, saw: 2000, chop: 1500, pick: 900, market: 2500, bell: 12000, toll: 9000, alarm: 6000, shipbell: 6000, shiphorn: 9000, mill: 4000, dog: 5000, rooster: 9000, chicken: 3000, cow: 7000, cart: 1800, gull: 3500, creak: 2500, splash: 1500, leaves: 2500, woodpecker: 5000, cricket: 3000,
});
const BATTLE_SOUNDS = new Set(['boom', 'naval', 'cannon', 'splinter', 'shout', 'clash', 'fallen', 'blade', 'shield', 'spear', 'armor', 'hit', 'cry', 'warcry', 'horn', 'drum', 'arrow', 'hooves', 'neigh', 'banner', 'ram', 'catapult', 'ballista', 'crumble', 'gate', 'fire', 'whoosh', 'sink', 'toll', 'alarm']);
SOUNDS.bird = (t, o) => { const f = 2200 + sndRand() * 1200; for (let i = 0; i < 2 + (sndRand() * 3 | 0); i++) sndTone(t + i * 0.12, f, f * 1.25, 0.08, 'sine', 0.2, o, 0.005); };

// ---- what the camera hears: battleStep (war, movement, fire) every 450 ms and lifeStep (towns, harbours, roads, countryside, news) every 900 ms ----
// Both only read the simulation. What plays depends on what is in view and on the zoom (playSound makes far and wide shots quiet).
const seenFights = new WeakSet(), seenSieges = new WeakSet(), seenWrecks = new WeakSet();
const LAND_MIX = ['clash', 'clash', 'blade', 'blade', 'blade', 'shield', 'shield', 'spear', 'hit', 'hit', 'cry', 'armor', 'arrow', 'warcry', 'drum', 'hooves', 'banner'];
function viewTest() { // is a point (tiles) inside the screen, with a margin?
  const W = canvas.width / cam.scale, H = canvas.height / cam.scale;
  return (x, y, m = 4) => Math.abs(x - cam.x) <= W / 2 + m && Math.abs(y - cam.y) <= H / 2 + m;
}
function battleStep() {
  if (!AC || !SETTINGS.sound || AC.state !== 'running' || typeof state === 'undefined' || !state || typeof cam === 'undefined' || !canvas) return;
  const inV = viewTest(), size = state.size, sp = () => (sndRand() - 0.5) * 3, zoom = Math.min(1, 0.3 + cam.scale / 10);
  if (SETTINGS.battleSounds) {
    // land battles: every fight in view makes its own mix; a bigger fight is busier. A new one opens with a horn or a roar
    for (const f of state.fights || []) {
      if (f.over || !inV(f.x, f.y)) continue;
      if (!seenFights.has(f)) { seenFights.add(f); playSound(sndRand() < 0.5 ? 'horn' : 'warcry', f.x, f.y); }
      const men = (f.a.troops || 0) + (f.b.troops || 0), rate = Math.min(1, 0.35 + Math.log10(Math.max(10, men)) * 0.15) * zoom;
      for (let k = 0; k < 3; k++) if (sndRand() < rate * (k === 0 ? 1 : k === 1 ? 0.6 : 0.3)) playSound(sndPick(LAND_MIX), f.x + sp(), f.y + sp());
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
      if (foes.length && sndRand() < 0.4 * zoom) playSound('arrow', cx + sp() * 2, cy + sp() * 2);
      if (foes.length && sndRand() < 0.15 * zoom) playSound('warcry', cx + sp() * 2, cy + sp() * 2);
      if (cs.breached && sndRand() < 0.15 * zoom) playSound(sndRand() < 0.5 ? 'crumble' : 'gate', cx + sp() * 2, cy + sp() * 2);
    }
    // fire (forests burning where armies fought) and camp fires of landed armies
    if (state.fires && state.fires.size && cam.scale >= 3) {
      let n = 0;
      for (const i of state.fires.keys()) {
        const x = (i % size) + 0.5, y = ((i / size) | 0) + 0.5;
        if (!inV(x, y, 1)) continue;
        if (sndRand() < 0.4 * zoom) { playSound('fire', x, y); n++; }
        if (sndRand() < 0.05) playSound('whoosh', x, y);
        if (n >= 2) break;
      }
    }
    for (const L of state.landings || []) if (inV(L.x, L.y, 2) && sndRand() < 0.25 * zoom) playSound(sndRand() < 0.7 ? 'fire' : 'armor', L.x, L.y);
    // a ship that goes down in view
    for (const w of state.wrecks || []) {
      if (seenWrecks.has(w)) continue;
      seenWrecks.add(w);
      if (w.ship && typeof w.ship.x === 'number' && inV(w.ship.x, w.ship.y, 2)) playSound('sink', w.ship.x, w.ship.y);
    }
  }
  if (cam.scale >= 6 && sndRand() < 0.5) { // movement: marching armies and sailing ships in view (only when zoomed in)
    const land = sndRand() < 0.5, list = land ? state.corps : state.ships;
    for (let k = 0; k < 6 && list && list.length; k++) {
      const u = list[(sndRand() * list.length) | 0];
      if (!u || typeof u.x !== 'number' || u.fight || !inV(u.x, u.y, 0)) continue;
      const name = land ? sndPick(u.engines ? ['march', 'cart', 'cart', 'armor'] : ['march', 'march', 'armor', 'hooves', 'banner', 'neigh']) : sndPick(['sail', 'sail', 'creak', 'splash']);
      playSound(name, u.x, u.y); break;
    }
  }
  if (cam.scale >= 4 && state.ships && sndRand() < 0.6) { // ships under way push water aside
    for (let k = 0; k < 6; k++) {
      const u = state.ships[(sndRand() * state.ships.length) | 0];
      if (u && typeof u.x === 'number' && u.path && !u.battle && inV(u.x, u.y, 0)) { playSound('wake', u.x, u.y); break; }
    }
  }
  if (SETTINGS.battleSounds) for (const bt of state.battles || []) { // ships fighting: every battle in view fires, splinters and shouts, near or far
    const ax = (bt.a.x + bt.b.x) / 2, ay = (bt.a.y + bt.b.y) / 2;
    if (!inV(ax, ay)) continue;
    const spread = () => (sndRand() - 0.5) * 2.5, big = bt.dur > 20 ? 1 : 0.5; // a long battle is a big one
    if (sndRand() < 0.55 * big + 0.2) playSound('cannon', bt.a.x + spread(), bt.a.y + spread());
    if (sndRand() < 0.35 * big + 0.1) playSound('cannon', bt.b.x + spread(), bt.b.y + spread());
    if (sndRand() < 0.2) playSound('splinter', ax + spread(), ay + spread());
    if (sndRand() < 0.15) playSound('shout', ax + spread(), ay + spread());
  }
}
setInterval(battleStep, 450);

// Everyday life: a few sounds per step from the buildings, harbours, caravans and road works in view, and from the land under the camera.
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
    else if ((m = /^\[Year \d+\] (.+?) \(.+\) has finished its castle walls$/.exec(line)) && (p = citySpot(m[1]))) playSound('hammer', p[0], p[1]);
    else if ((m = /^\[Year \d+\] (.+?) \(.+\) begins to build castle walls$/.exec(line)) && (p = citySpot(m[1]))) playSound('pick', p[0], p[1]);
    else if ((m = /, a city of .+, has grown to the coast and built a harbor$/.exec(line))) { const cn = /^\[Year \d+\] (.+?), a city/.exec(line); p = cn && citySpot(cn[1]); if (p) playSound('shiphorn', p[0], p[1]); }
  }
}
const KIND_SOUND = { church: ['bell'], chapel: ['bell'], windmill: ['mill'], tavern: ['market', 'market', 'dog'], stable: ['neigh', 'neigh', 'hooves'], barn: ['cow', 'chicken', 'rooster'], farm: ['rooster', 'cow', 'chicken', 'dog'], granary: ['chicken', 'cart'], orchard: ['chicken', 'leaves'], ranch: ['cow', 'cow', 'neigh'], smithy: ['hammer'], sawmill: ['saw', 'chop'], mine: ['pick', 'pick', 'hammer'], fishery: ['splash', 'gull'], warehouse: ['cart', 'chop'], plantation: ['leaves', 'chicken'], guildhall: ['market', 'hammer'], bakery: ['market', 'dog'], well: ['splash', 'market'], townhouse: ['market', 'dog'], house: ['dog', 'chicken', 'market'] };
function lifeStep() {
  if (!AC || !SETTINGS.sound || AC.state !== 'running' || typeof state === 'undefined' || !state || !world || typeof cam === 'undefined' || !canvas) return;
  newsSounds();
  if (!SETTINGS.lifeSounds || cam.scale < 5) return;
  const inV = viewTest(), size = state.size, near = Math.min(1, cam.scale / 12);
  let budget = 3;
  const go = (name, x, y) => { if (budget > 0) { budget--; playSound(name, x, y); } };
  for (const c of state.cities) { // buildings: one random building of each town in view makes its sound now and then
    if (budget <= 0) break;
    if (!inV(c.x, c.y, 3) || state.owner[c.y * size + c.x] < 0) continue;
    if (sndRand() < 0.35 * near && c.size > 0 && c.footprint && c.kinds) {
      const n = (sndRand() * Math.min(c.size, c.footprint.length)) | 0, t = c.footprint[n], list = KIND_SOUND[c.kinds[n]];
      if (list) go(sndPick(list), (t % size) + 0.5, ((t / size) | 0) + 0.5);
    }
    if (c.dock && sndRand() < 0.2 * near) go(sndPick(['gull', 'gull', 'creak', 'shipbell', 'splash', 'shiphorn']), c.x + 0.5, c.y + 0.5);
    if (c.castle && !c.castle.siege && sndRand() < 0.1 * near) go(sndPick(['hammer', 'armor', 'banner', 'hooves']), c.x + 0.5, c.y + 0.5);
  }
  for (const car of state.caravans || []) { // caravans: wheels and oxen
    if (budget <= 0) break;
    const i = car.route && car.route.path[car.idx];
    if (i === undefined) continue;
    const x = (i % size) + 0.5, y = ((i / size) | 0) + 0.5;
    if (inV(x, y, 1) && sndRand() < 0.25 * near) go(sndPick(['cart', 'cart', 'cow']), x, y);
  }
  for (const r of state.routes || []) { // roads being laid: picks, axes and hammers at the two working ends
    if (budget <= 0) break;
    if (typeof roadDone !== 'function' || roadDone(r) || !r.path) continue;
    const k = Math.min(r.path.length - 1, Math.floor((r.laid || 0) / 2)), e = sndRand() < 0.5 ? r.path[k] : r.path[r.path.length - 1 - k];
    const x = (e % size) + 0.5, y = ((e / size) | 0) + 0.5;
    if (inV(x, y, 1) && sndRand() < 0.5 * near) go(sndPick(['pick', 'chop', 'hammer', 'pick']), x, y);
  }
  if (cam.scale >= 9 && budget > 0 && sndRand() < 0.5) { // the land under the camera
    const cx = Math.floor(cam.x), cy = Math.floor(cam.y);
    if (cx >= 0 && cy >= 0 && cx < size && cy < size) {
      const k = world.tiles[cy][cx];
      if (k === T.FOREST) go(sndPick(['leaves', 'woodpecker', 'leaves', 'cricket']), cam.x + (sndRand() - 0.5) * 6, cam.y + (sndRand() - 0.5) * 4);
      else if (k === T.PLAIN) go(sndPick(['cricket', 'cricket', 'leaves', 'dog']), cam.x + (sndRand() - 0.5) * 8, cam.y + (sndRand() - 0.5) * 5);
      else if (k === T.BEACH) go('gull', cam.x + (sndRand() - 0.5) * 8, cam.y + (sndRand() - 0.5) * 5);
    }
  }
}
setInterval(lifeStep, 900);
