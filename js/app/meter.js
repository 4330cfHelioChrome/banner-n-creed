// ---------- Meter: how many frames a second the map makes (UI only) ----------
// Switched on in the settings. Two lines to begin with, one for the graphics card (gpu.js) and one for the usual way (batch.js): the one in use counts, the other keeps its last numbers, so
// the two can be compared on the very same battle. A click changes from one to the other. fps = frames in a second, ms = time of one draw, max = longest gap between two frames (in brackets: how
// much of it was drawing; the rest is the browser, the card or the simulation). The third line says where the time goes: level and zoom, drawing + pictures made on the way, one tick of the simulation, drawLoad.
const Meter = (() => {
  const SPAN = 3000, WARM = 1200; let el = null, mode = null, since = 0, shown = 0, last = 0; const marks = [], got = { gpu: null, cpu: null }; // marks: [time, cost, gap] of the last frames
  function open() { el = document.createElement('button'); el.id = 'meter'; el.type = 'button'; el.addEventListener('click', () => { SETTINGS.gpu = !SETTINGS.gpu; saveSettings(); const box = document.getElementById('set-gpu'); if (box) box.checked = SETTINGS.gpu; requestDraw(); show(); }); stage.appendChild(el); }
  const now = () => (SETTINGS.gpu && GpuBatch.state === 'ok' ? 'gpu' : 'cpu');
  function note(t0, t1) { // a frame has been drawn
    if (!SETTINGS.meter) return; const m = now(); if (m !== mode) { mode = m; since = t1; marks.length = 0; last = 0; } // (the first moment after a change is not counted: all pictures go to the card then)
    if (t1 - since > WARM) { marks.push([t1, t1 - t0, last ? t1 - last : 0]); while (marks.length && marks[0][0] < t1 - SPAN) marks.shift(); } last = t1; if (t1 - shown > 400) show();
  }
  function show() {
    if (!SETTINGS.meter) { if (el) { el.remove(); el = null; } mode = null; marks.length = 0; return; } if (!el) open(); shown = performance.now(); const m = now();
    if (m === mode && marks.length > 4) { const long = marks[marks.length - 1][0] - marks[0][0], cost = marks.reduce((s, q) => s + q[1], 0) / marks.length, worst = marks.slice(1).reduce((a, q) => (q[2] > a[2] ? q : a)), gap = worst[2]; if (long > 600) got[m] = `${Math.round((marks.length - 1) * 1000 / long)} fps  ${cost.toFixed(1)} ms  max ${Math.round(gap)} (${Math.round(worst[1])})`; }
    const none = SETTINGS.gpu && m === 'cpu'; el.title = t('meterTip'); el.innerHTML = ['gpu', 'cpu'].map(k => `<span class="${k === m ? 'on' : ''}"><b>${k.toUpperCase()}</b>${k === 'gpu' && none ? t('noGpu') : got[k] || '-'}</span>`).join('') + `<span class="on"><b>L${lodOf(cam.scale)}</b>${cam.scale.toFixed(1)}px  ${pureMs.toFixed(1)}+${Math.max(0, drawMs - pureMs).toFixed(1)}  sim ${yearMs.toFixed(1)}  load ${drawLoad}</span>`;
  }
  return { note, show, get numbers() { return got; } };
})();
