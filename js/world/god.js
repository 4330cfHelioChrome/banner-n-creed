// ---- god mode: the laws of a world that the player may bend (no DOM) ----
// Each law belongs to the world, not to the player: it goes into saves (`extra.god`) and into the address (`&god=...`), unlike the settings (settings.js), which only change
// the picture. GOD.<key> is what the simulation multiplies with (or adds): 1 (or 0) = the world as it always was, to the last digit.
// kind: 'x' = a share in percent, GOD holds 1 for 100; 'n' = a plain number; 'd' = a shift from -100 to 100, GOD holds -1 to 1. stops: where the slider rests (else every `step`)
const GOD_STOPS = [0, 10, 25, 50, 75, 100, 125, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000];
const GOD_DEFS = [
  { key: 'growth', group: 'people', kind: 'x', min: 0, max: 500, def: 100 },    // how fast the people of a town become more
  { key: 'city', group: 'people', kind: 'x', min: 50, max: 300, def: 100 },     // how many people and houses the land feeds in one town
  { key: 'towns', group: 'people', kind: 'x', min: 25, max: 300, def: 100 },    // towns a nation of a given size has room for
  { key: 'villages', group: 'people', kind: 'x', min: 0, max: 200, def: 100 },
  { key: 'plague', group: 'people', kind: 'x', min: 0, max: 2000, def: 100 },
  { key: 'nations', group: 'realms', kind: 'n', min: 1, max: 32, step: 1, def: 24 }, // no rising makes a new nation beyond this (32 = colours there are; ids have to stay below 128)
  { key: 'claim', group: 'realms', kind: 'x', min: 0, max: 500, def: 100 },     // how fast free land is taken
  { key: 'revolt', group: 'realms', kind: 'x', min: 0, max: 1000, def: 100 },
  { key: 'ally', group: 'realms', kind: 'x', min: 0, max: 1000, def: 100 },
  { key: 'treaty', group: 'realms', kind: 'x', min: 0, max: 1000, def: 100 },   // trade deals
  { key: 'colony', group: 'realms', kind: 'x', min: 0, max: 1000, def: 100 },   // ships with settlers
  { key: 'war', group: 'war', kind: 'x', min: 0, max: 1000, def: 100 },         // chance of a declaration of war
  { key: 'warlen', group: 'war', kind: 'x', min: 10, max: 500, def: 100 },
  { key: 'army', group: 'war', kind: 'x', min: 10, max: 500, def: 100 },        // soldiers a town of a given size keeps
  { key: 'march', group: 'war', kind: 'x', min: 25, max: 100, def: 100 },       // (never faster: an army may not go more than one tile a tick, or it leaps over walls and rivers)
  { key: 'toll', group: 'war', kind: 'x', min: 0, max: 500, def: 100 },         // deaths on the march
  { key: 'battle', group: 'war', kind: 'x', min: 25, max: 500, def: 100 },      // length of a battle on land
  { key: 'wiles', group: 'war', kind: 'x', min: 0, max: 500, def: 100 },
  { key: 'siege', group: 'war', kind: 'x', min: 10, max: 1000, def: 100 },      // what siege engines do to walls
  { key: 'castles', group: 'war', kind: 'x', min: 0, max: 400, def: 100 },
  { key: 'fleet', group: 'sea', kind: 'x', min: 0, max: 300, def: 100 },        // war ships a nation keeps
  { key: 'shiplife', group: 'sea', kind: 'x', min: 25, max: 1000, def: 100 },
  { key: 'goods', group: 'wealth', kind: 'x', min: 10, max: 500, def: 100 },    // what fields, mines and waters yield
  { key: 'tax', group: 'wealth', kind: 'x', min: 0, max: 100, step: 5, def: 35 }, // share of a town's income that goes to the treasury; the town keeps the rest
  { key: 'price', group: 'wealth', kind: 'x', min: 10, max: 1000, def: 100 },   // everything a nation pays for
  { key: 'rain', group: 'nature', kind: 'd', min: -100, max: 100, step: 10, def: 0 },
  { key: 'warm', group: 'nature', kind: 'd', min: -100, max: 100, step: 10, def: 0 },
  { key: 'swing', group: 'nature', kind: 'x', min: 0, max: 500, def: 100 },     // how far the climate swings
  { key: 'woods', group: 'nature', kind: 'x', min: 0, max: 500, def: 100 },     // seeds that live, and woods that come back after a fire
  { key: 'fire', group: 'nature', kind: 'x', min: 0, max: 500, def: 100 },      // how easily fire goes from tree to tree
];
const GOD = {};
const godDef = (key) => GOD_DEFS.find(d => d.key === key);
const godValue = (key) => { const d = godDef(key); return d.kind === 'n' ? GOD[key] : Math.round(GOD[key] * 100); }; // as it is shown and written: a whole number
function setGod(key, v) { // false = no such law or no number
  const d = godDef(key); if (!d || !Number.isFinite(v)) return false;
  v = Math.min(d.max, Math.max(d.min, Math.round(v))); GOD[key] = d.kind === 'n' ? v : v / 100; return true;
}
function resetGod() { for (const d of GOD_DEFS) setGod(d.key, d.def); }
const godChanged = (key) => godValue(key) !== godDef(key).def;
// As text, only the laws that were changed: "war300.rain-40"; '' = none
const encodeGod = () => GOD_DEFS.filter(d => godChanged(d.key)).map(d => d.key + godValue(d.key)).join('.');
function decodeGod(text) { // sets all laws: what is not named (or not known) is as ever
  resetGod(); for (const p of String(text || '').split('.')) { const m = /^([a-z]+)(-?\d{1,5})$/.exec(p); if (m) setGod(m[1], Number(m[2])); }
}
function godStops(d) { if (!d.step) return GOD_STOPS.filter(v => v >= d.min && v <= d.max); const out = []; for (let v = d.min; v <= d.max; v += d.step) out.push(v); return out; }
resetGod();
