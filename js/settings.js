/* =====================================================================
   Settings panel: 3D Lanyard on/off, Liquid Glass on/off (saved in this browser)
   URL overrides for testing/sharing:  ?glass=1   ?lanyard=0
   ===================================================================== */
(() => {
  'use strict';
  const BA = (window.BA = window.BA || {});
  const root = document.documentElement;
  const KEY = 'ba_settings_v1';
  const gear = document.getElementById('gear');
  const panel = document.getElementById('settings');
  if (!gear || !panel) return;

  const state = { lanyard: true, glass: false };
  try { Object.assign(state, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {}
  const q = new URLSearchParams(location.search);
  if (q.has('glass')) state.glass = q.get('glass') !== '0';
  if (q.has('lanyard')) state.lanyard = q.get('lanyard') !== '0';

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {} };
  const switches = Array.from(panel.querySelectorAll('[role="switch"][data-setting]'));
  const paint = () => switches.forEach(s => s.setAttribute('aria-checked', String(!!state[s.dataset.setting])));

  function apply(key, on, origin) {
    state[key] = on;
    if (key === 'lanyard') {
      root.classList.toggle('lany-off', !on);
      BA.lanyard && BA.lanyard.setEnabled(on);
    } else if (key === 'glass') {
      BA.glass && BA.glass.set(on, origin);
    }
    paint(); save();
  }

  switches.forEach(s => s.addEventListener('click', e => {
    const r = s.getBoundingClientRect();
    apply(s.dataset.setting, !state[s.dataset.setting], { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }));

  /* open / close */
  const open = on => {
    panel.classList.toggle('is-open', on);
    gear.setAttribute('aria-expanded', String(on));
    if (on) setTimeout(() => switches[0] && switches[0].focus({ preventScroll: true }), 60);
  };
  gear.addEventListener('click', e => { e.stopPropagation(); open(!panel.classList.contains('is-open')); });
  panel.querySelector('.settings__x').addEventListener('click', () => { open(false); gear.focus(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && panel.classList.contains('is-open')) { open(false); gear.focus(); } });
  document.addEventListener('pointerdown', e => {
    if (panel.classList.contains('is-open') && !panel.contains(e.target) && !gear.contains(e.target)) open(false);
  });
  panel.querySelector('.settings__reset').addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect(), o = { x: r.left, y: r.top };
    apply('glass', false, o); apply('lanyard', true, o);
  });

  /* initial state */
  paint();
  root.classList.toggle('lany-off', !state.lanyard);
  BA.lanyard && BA.lanyard.setEnabled(state.lanyard);
  if (state.glass && !root.classList.contains('lg')) BA.glass && BA.glass.set(true);
  document.getElementById('lanyStage') && document.getElementById('lanyStage').addEventListener('lanyard:unsupported', () => {
    const s = switches.find(x => x.dataset.setting === 'lanyard'); if (s) { s.disabled = true; s.style.opacity = .4; }
  });
})();
