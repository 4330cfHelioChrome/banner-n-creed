// ---- player settings: how the world is shown and controlled, kept in the browser (localStorage) ----
// Settings only change drawing and controls, never the simulation, so a seed gives the same world with any settings.
const SETTINGS_KEY = 'banner-and-creed-settings';
const LANG_NAMES = { en: 'English', ko: '한국어', es: 'Español', ja: '日本語', fr: 'Français', de: 'Deutsch', pt: 'Português', zh: '中文 (简体)' }; // texts in js/i18n.js
const SETTING_DEFS = [ // labels come from i18n.js ('s_' + key)
  { key: 'lang', label: 'Language', type: 'select', options: Object.keys(LANG_NAMES), def: 'en', fmt: v => LANG_NAMES[v] },
  { key: 'zoomStep', label: 'Zoom step (mouse wheel)', type: 'range', min: 1.05, max: 1.6, step: 0.05, def: 1.2, fmt: v => 'x' + v.toFixed(2) },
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
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS)); } catch (e) { /* storage is off: the settings last until the page closes */ }
}
function resetSettings() {
  for (const d of SETTING_DEFS) SETTINGS[d.key] = d.def;
  try { localStorage.removeItem(SETTINGS_KEY); } catch (e) { /* nothing stored */ }
}
loadSettings();
