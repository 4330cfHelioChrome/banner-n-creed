// ---- player settings: how the world is shown and controlled, kept in the browser (localStorage) ----
// Settings only change drawing and controls, never the simulation, so a seed gives the same world with any settings.
const SETTINGS_KEY = 'banner-and-creed-settings';
const LANG_NAMES = { en: 'English', ko: '한국어', es: 'Español', ja: '日本語', fr: 'Français', de: 'Deutsch', pt: 'Português', zh: '中文 (简体)' }; // texts in js/lang/i18n.js
const SETTING_DEFS = [ // labels come from i18n.js ('s_' + key)
  { key: 'lang', label: 'Language', type: 'select', options: Object.keys(LANG_NAMES), def: 'en', fmt: v => LANG_NAMES[v] },
  { key: 'zoomStep', label: 'Zoom step (mouse wheel)', type: 'range', min: 1.05, max: 1.6, step: 0.05, def: 1.2, fmt: v => 'x' + v.toFixed(2) },
  { key: 'lod2', label: 'Level 2: roads and small towns from', type: 'range', min: 0.5, max: 320, log: true, def: 1.6, fmt: v => t('pxPerTile', { n: v }), head: 'lodHead' }, // levels of detail: from how many pixels per tile each one is drawn (lodOf in render.js)
  { key: 'lod3', label: 'Level 3: ships and armies from', type: 'range', min: 0.5, max: 320, log: true, def: 6, fmt: v => t('pxPerTile', { n: v }) },
  { key: 'lod4', label: 'Level 4: people in the streets from', type: 'range', min: 0.5, max: 320, log: true, def: 16, fmt: v => t('pxPerTile', { n: v }) },
  { key: 'lod5', label: 'Level 5: town view from', type: 'range', min: 0.5, max: 320, log: true, def: 36, fmt: v => t('pxPerTile', { n: v }) + (v < TOWN_ZOOM ? ' ' + t('lodHere', { n: TOWN_ZOOM }) : '') },
  { key: 'treeZoom', label: 'Show single trees from zoom', type: 'range', min: 6, max: 30, step: 1, def: 10, fmt: v => t('pxPerTile', { n: v }) },
  { key: 'tint', label: 'Nation colour strength', type: 'range', min: 0, max: 2, step: 0.1, def: 1, fmt: v => Math.round(v * 100) + '%' },
  { key: 'startSpeed', label: 'Speed of a new world', type: 'select', options: [0.25, 0.5, 1, 2, 4, 8], def: 1, fmt: v => v + 'x' },
  { key: 'logLines', label: 'Lines in the event log', type: 'range', min: 20, max: 300, step: 10, def: 80, fmt: v => String(v) },
  { key: 'cityNames', label: 'City names', type: 'check', def: true },
  { key: 'nationLabels', label: 'Nation flags and names', type: 'check', def: true },
  { key: 'armyCounts', label: 'Soldier numbers over armies', type: 'check', def: true },
  { key: 'effects', label: 'Explosions and battle effects', type: 'check', def: true },
  { key: 'sound', label: 'Sound', type: 'check', def: true },
  { key: 'volume', label: 'Master volume', type: 'range', min: 0, max: 1, step: 0.05, def: 0.6, fmt: v => Math.round(v * 100) + '%' },
  { key: 'sfxVolume', label: 'Effects volume', type: 'range', min: 0, max: 1, step: 0.05, def: 1, fmt: v => Math.round(v * 100) + '%' },
  { key: 'ambience', label: 'Ambient wind, sea and birds', type: 'check', def: true },
  { key: 'ambienceVolume', label: 'Ambience volume', type: 'range', min: 0, max: 1, step: 0.05, def: 0.5, fmt: v => Math.round(v * 100) + '%' },
  { key: 'battleSounds', label: 'Explosions and battle sounds', type: 'check', def: true },
  { key: 'lifeSounds', label: 'Town, harbour and countryside sounds', type: 'check', def: true },
  { key: 'spatial', label: 'Sound follows camera (distance, zoom, left-right)', type: 'check', def: true },
  { key: 'gpu', label: 'Draw people and armies with the graphics card', type: 'check', def: true }, // js/draw/gpu.js (without a real card js/draw/batch.js paints them)
  { key: 'meter', label: 'Show frames per second', type: 'check', def: false }, // js/app/meter.js
  { key: 'tooltips', label: 'Tooltips over ships and armies', type: 'check', def: true },
];
const SETTINGS = {};
function settingValue(def, v) { // a stored value is used only if it still fits the setting, else the default
  if (def.type === 'check') return typeof v === 'boolean' ? v : def.def;
  if (def.type === 'select') return def.options.includes(v) ? v : def.def;
  return typeof v === 'number' && isFinite(v) ? Math.min(def.max, Math.max(def.min, v)) : def.def;
}
function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch (e) { saved = {}; } // no storage (private mode, file://) or broken text: defaults
  for (const d of SETTING_DEFS) SETTINGS[d.key] = settingValue(d, saved[d.key]);
  orderLods();
}
// A slider with `log` moves in even ratios, so that 1 px and 300 px can both be set with care: its place (0 to LOG_STEPS) <-> the value
const LOG_STEPS = 200;
function logPlace(def, v) { return Math.round(Math.log(v / def.min) / Math.log(def.max / def.min) * LOG_STEPS); }
function logValue(def, p) { const v = def.min * (def.max / def.min) ** (p / LOG_STEPS); return v < 10 ? Math.round(v * 10) / 10 : Math.round(v); }
// The levels always follow one another: the one that was just changed (`key`) keeps its value and pushes its neighbours along. Two may begin at the same zoom: the lower one is then left out
function orderLods(key = 'lod3') {
  const K = ['lod2', 'lod3', 'lod4', 'lod5'], at = Math.max(0, K.indexOf(key));
  for (let k = at + 1; k < 4; k++) SETTINGS[K[k]] = Math.max(SETTINGS[K[k]], SETTINGS[K[k - 1]]);
  for (let k = at - 1; k >= 0; k--) SETTINGS[K[k]] = Math.min(SETTINGS[K[k]], SETTINGS[K[k + 1]]);
}
// The zoom (pixels per tile) from which levels 2-5 are drawn. The town view keeps about 1 MB of pictures for every 8 tiles in view, so on a very big screen it does not
// begin earlier than TOWN_TILES tiles fill it (never later than the default because of this)
const LOD_AT = [0, 0, 1.6, 6, 16, 36], TOWN_TILES = 5500; let TOWN_ZOOM = 36;
function setLods(w, h) { // the size of the map on the screen; true when something changed
  const old = LOD_AT.join(); for (let k = 2; k < 5; k++) LOD_AT[k] = SETTINGS['lod' + k]; LOD_AT[5] = TOWN_ZOOM = Math.max(SETTINGS.lod5, Math.min(36, Math.ceil(Math.sqrt(w * h / TOWN_TILES)))); return old !== LOD_AT.join();
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS)); } catch (e) { /* storage is off: the settings last until the page closes */ }
}
function resetSettings() {
  for (const d of SETTING_DEFS) SETTINGS[d.key] = d.def;
  try { localStorage.removeItem(SETTINGS_KEY); } catch (e) { /* nothing stored */ }
}
loadSettings();
