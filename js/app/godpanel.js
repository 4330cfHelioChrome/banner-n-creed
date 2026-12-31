// ---- god mode, the panel over the map (UI only; the laws themselves are in js/world/god.js) ----
// It lies at the side of the map and leaves the world running, so that one sees what a changed law does. Loaded before main.js.
const GodPanel = (() => {
  const el = (id) => document.getElementById(id), root = el('god'), form = el('godForm'), btn = el('godBtn');
  const text = (d) => { const v = godValue(d.key); return d.kind === 'n' ? String(v) : d.kind === 'd' ? (v > 0 ? '+' : '') + v : v + '%'; };
  const near = (d) => { const s = godStops(d), v = godValue(d.key); let k = 0; for (let i = 1; i < s.length; i++) if (Math.abs(s[i] - v) < Math.abs(s[k] - v)) k = i; return k; }; // (an address may name a value between two stops)
  function build() {
    let group = '';
    form.innerHTML = GOD_DEFS.map(d => {
      const head = d.group === group ? '' : `<p class="set head"><b>${t('god_' + (group = d.group) + (d.group === 'war' ? '_' : ''))}</b></p>`, id = 'god-' + d.key;
      return head + `<div class="set"><span><label for="${id}">${t('god_' + d.key)}</label><button type="button" class="val" data-back="${d.key}"></button></span><input type="range" id="${id}" data-law="${d.key}" min="0" max="${godStops(d).length - 1}" step="1"></div>`;
    }).join('');
    show();
  }
  function show() { // the numbers and sliders as the laws are now
    let any = false;
    for (const d of GOD_DEFS) {
      const s = el('god-' + d.key), b = form.querySelector(`[data-back="${d.key}"]`), on = godChanged(d.key); any = any || on;
      s.value = near(d); s.setAttribute('aria-valuetext', text(d)); b.textContent = text(d); b.disabled = !on; b.title = on ? t('godBack') : '';
    }
    el('godReset').disabled = !any; btn.classList.toggle('bent', any);
  }
  const noted = () => history.replaceState(null, '', worldAddress()); // the address names the laws, too
  function toggle(on = root.hidden) { root.hidden = !on; btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); if (on) build(); }
  form.addEventListener('input', e => { const d = godDef(e.target.dataset.law); if (d) { setGod(d.key, godStops(d)[Number(e.target.value)]); show(); } });
  form.addEventListener('change', noted); // (once a slider is let go: browsers do not like an address that changes all the time)
  form.addEventListener('click', e => { const k = e.target.dataset.back; if (k) { setGod(k, godDef(k).def); show(); noted(); el('god-' + k).focus(); } });
  el('godReset').addEventListener('click', () => { resetGod(); show(); noted(); });
  el('godClose').addEventListener('click', () => toggle(false));
  btn.addEventListener('click', () => toggle());
  return { toggle, build, get open() { return !root.hidden; } };
})();
