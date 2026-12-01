%/* =====================================================================
   Download (Android APK)
   - Phones / tablets: the button opens a beta notice, then downloads the APK.
   - Desktop computers: the button is locked (APK is for phones and tablets only).
   - The APK lives in downloads/android/. To update the game, delete the old .apk there
     and put the new one in (same name is the safest; see README.txt). No code to edit.
   Test on a PC with  ?device=mobile  or  ?device=desktop  at the end of the URL.
   ===================================================================== */
(() => {
  'use strict';

  const DIR      = 'https://github.com/guagamerkanzdoang12345/battle.archive-wiki/releases/download/game/';   // folder that holds the APK
  const FALLBACK = 'https://github.com/guagamerkanzdoang12345/battle.archive-wiki/releases/download/game/Battle%20Archive.apk';  // used when the server can't list the folder

  const $ = id => document.getElementById(id);
  const btn = $('dlAndroid'), dlg = $('dl');
  if (!btn || !dlg) return;
  const root = document.documentElement;
  const go = $('dlGo'), fileEl = $('dlFile'), sizeEl = $('dlSize'), tipEl = $('dlTip'), iosEl = $('dlIos'), goneEl = $('dlGone');
  const label = el => el.querySelector('span:not(.btn__fx)');

  /* ---------- toast (same element the site already uses) ---------- */
  const toastEl = $('toast'); let toastT = 0;
  const toast = msg => {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('is-on'), 3800);
  };

  /* ---------- is this a phone / tablet? ---------- */
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);   // iPadOS poses as a Mac
  const detect = () => {
    const force = new URLSearchParams(location.search).get('device');
    if (force === 'mobile') return true;
    if (force === 'desktop') return false;
    if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|PlayBook|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return true;
    if (navigator.userAgentData && navigator.userAgentData.mobile === true) return true;
    if (isIOS) return true;
    // "Desktop site" mode on a tablet: touch-only device with no mouse
    return navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  };
  const allowed = detect();

  if (!allowed) {
    btn.classList.add('btn--ghost', 'is-locked');
    btn.setAttribute('aria-disabled', 'true');
    label(btn).textContent = 'Phone & tablet only';
  }

  /* ---------- find the APK (no code edits needed when it changes) ---------- */
  let info = null;
  const safeDecode = s => { try { return decodeURIComponent(s); } catch (_) { return s; } };
  const fmtSize = n => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : Math.round(n / 1e6) + ' MB';

  async function resolveApk() {
    if (info) return info;
    const base = new URL(DIR, location.href);
    let url = new URL(FALLBACK, base).href, name = FALLBACK, size = 0, missing = false;

    // 1) if the server lists the folder, use whichever .apk is in it (highest name wins if there are several)
    try {
      const r = await fetch(base.href, { cache: 'no-store' });
      if (r.ok && /text\/html/i.test(r.headers.get('content-type') || '')) {
        const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
        const found = Array.from(doc.querySelectorAll('a[href]'))
          .map(a => { try { return new URL(a.getAttribute('href'), base); } catch (_) { return null; } })
          .filter(u => u && u.origin === base.origin && u.pathname.startsWith(base.pathname) && /\.apk$/i.test(u.pathname))
          .map(u => ({ href: u.href, name: safeDecode(u.pathname.split('/').pop()) }))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
        if (found.length) { url = found[found.length - 1].href; name = found[found.length - 1].name; }
      }
    } catch (_) {}

    // 2) size + "is it really there?" (only possible over http/https)
    if (/^https?:$/.test(location.protocol)) {
      try {
        const h = await fetch(url, { method: 'HEAD', cache: 'no-store' });
        const type = h.headers.get('content-type') || '';
        if (h.status === 404 || /text\/html/i.test(type)) missing = true;
        else { const n = parseInt(h.headers.get('content-length'), 10); if (n > 0) size = n; }
      } catch (_) {}
    }
    return (info = { url, name, size, missing });
  }

  /* ---------- dialog ---------- */
  let lastFocus = null;
  const focusables = () => Array.from(dlg.querySelectorAll('button:not([disabled])'));

  async function openDialog() {
    lastFocus = document.activeElement;
    fileEl.textContent = FALLBACK; sizeEl.textContent = '…';
    iosEl.hidden = !isIOS; tipEl.hidden = isIOS; goneEl.hidden = true; go.disabled = false;
    dlg.setAttribute('aria-hidden', 'false');
    root.classList.add('dl-open');
    requestAnimationFrame(() => { dlg.classList.add('is-open'); go.focus({ preventScroll: true }); });

    const i = await resolveApk();
    fileEl.textContent = i.name;
    sizeEl.textContent = i.missing ? 'Unavailable' : (i.size ? fmtSize(i.size) : '—');
    if (i.missing) { goneEl.hidden = false; go.disabled = true; }
  }
  function closeDialog() {
    dlg.classList.remove('is-open');
    dlg.setAttribute('aria-hidden', 'true');
    root.classList.remove('dl-open');
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  btn.addEventListener('click', () => {
    if (!allowed) { toast('The Android build can only be downloaded on a phone or tablet. Open this page on your device.'); return; }
    openDialog();
  });
  dlg.addEventListener('click', e => { if (e.target.closest('[data-dl-close]')) closeDialog(); });
  addEventListener('keydown', e => {
    if (!dlg.classList.contains('is-open')) return;
    if (e.key === 'Escape') { e.stopPropagation(); closeDialog(); return; }
    if (e.key === 'Tab') {                              // keep focus inside the dialog
      const f = focusables(); if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  }, true);

  go.addEventListener('click', async () => {
    const i = await resolveApk();
    if (i.missing) { goneEl.hidden = false; go.disabled = true; return; }
    const a = document.createElement('a');
    a.href = i.url; a.download = i.name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    closeDialog();
    toast('Your download is starting…');
  });
})();
