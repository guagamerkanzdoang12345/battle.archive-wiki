/* =====================================================================
   Background music (controls live in the Settings panel)
   - 5 songs play in order: 1 -> 2 -> 3 -> 4 -> 5 -> back to 1.
   - "Play only one song" ON: pick a song, press OK, and only that song repeats.
     Press Queue to pick a different song.
   - Volume 0-100% with a mute / unmute icon button on its right.
   - Browsers block sound until the visitor touches or clicks the page,
     so playback starts on the first tap / click / key press.
   To change the songs, edit the TRACKS list below (keep the files in assets/audio/).
   ===================================================================== */
(() => {
  'use strict';

  const TRACKS = [
    { title: 'Constant Moderato', file: 'assets/audio/bgm_lobby_constant_moderato.mp3' },
    { title: 'Shooting Stars',    file: 'assets/audio/bgm_title_shooting_stars.mp3' },
    { title: 'Sunset Memory',     file: 'assets/audio/bgm_defeat_sunset_memory.mp3' },
    { title: 'OST 339',           file: 'assets/audio/bgm_extra_ost339.mp3' },
    { title: 'Unwelcome School',  file: 'assets/audio/bgm_boss_unwelcome_school.mp3' }
  ];
  const N = TRACKS.length, KEY = 'ba_music_v1', DEFAULT_VOL = 50;

  const $ = id => document.getElementById(id);
  const el = {
    eq: $('musicEq'), title: $('musicTitle'), sub: $('musicSub'),
    vol: $('musicVol'), pct: $('musicPct'), mute: $('musicMute'),
    one: $('musicOne'), pick: $('musicPick'), list: $('pickList'), ok: $('pickOk'), cancel: $('pickCancel'),
    qRow: $('musicQueueRow'), qName: $('queueName'), qBtn: $('musicQueue')
  };
  if (!el.vol || !el.one || !el.list) return;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- saved state ---------- */
  const st = { vol: DEFAULT_VOL, muted: false, one: false, pick: 0 };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (Number.isFinite(+s.vol)) st.vol = clamp(Math.round(+s.vol), 0, 100);
    st.muted = !!s.muted; st.one = !!s.one;
    if (Number.isInteger(s.pick)) st.pick = clamp(s.pick, 0, N - 1);
  } catch (_) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (_) {} };
  let lastVol = st.vol > 0 ? st.vol : DEFAULT_VOL;

  /* ---------- audio ---------- */
  const audio = new Audio();
  audio.preload = 'auto';
  let cur = st.one ? st.pick : 0;
  let picking = false, pickMode = 'enable', warmed = false, warm = null, fails = 0;

  // iPhone/iPad ignore audio.volume, so there the volume goes through a Web Audio gain node instead
  const nativeVolume = (() => { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; })();
  let gain = null, ctx = null;
  function ensureGain() {
    if (nativeVolume || gain) { if (ctx && ctx.state === 'suspended') ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      gain = ctx.createGain();
      ctx.createMediaElementSource(audio).connect(gain);
      gain.connect(ctx.destination);
      ctx.resume();
      applyVolume();
    } catch (_) { gain = null; }
  }
  function applyVolume() {
    const v = st.vol / 100;
    if (nativeVolume) audio.volume = v;
    else if (gain) gain.gain.value = st.muted ? 0 : v;
    audio.muted = st.muted || (!nativeVolume && !gain && st.vol === 0);
  }

  function load(i, autoplay) {
    cur = ((i % N) + N) % N;
    audio.src = TRACKS[cur].file;
    audio.loop = st.one;
    warmed = false;
    paint();
    if (autoplay) play();
  }
  function play() {
    ensureGain();
    const p = audio.play();
    if (p && p.catch) p.catch(armGesture);
  }

  // sound is blocked until the visitor interacts: start on the first tap / click / key
  let armed = false;
  const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'];
  function armGesture() {
    if (armed) return;
    armed = true;
    const go = () => {
      armed = false;
      GESTURES.forEach(t => removeEventListener(t, go, true));
      if (audio.paused) play();
    };
    GESTURES.forEach(t => addEventListener(t, go, { capture: true, passive: true }));
  }

  audio.addEventListener('ended', () => {
    if (st.one) { audio.currentTime = 0; play(); } else load(cur + 1, true);   // song 5 -> back to song 1
  });
  audio.addEventListener('playing', () => { fails = 0; paintEq(); });
  audio.addEventListener('pause', paintEq);
  audio.addEventListener('error', () => {                  // missing file: skip it (stop if every song fails)
    if (++fails >= N) return;
    setTimeout(() => load(cur + 1, true), 400);
  });
  audio.addEventListener('timeupdate', () => {             // warm up the next song so there is no gap
    if (warmed || st.one || !audio.duration || audio.currentTime / audio.duration < 0.5) return;
    warmed = true;
    warm = new Audio(); warm.preload = 'auto'; warm.src = TRACKS[(cur + 1) % N].file;
  });

  /* ---------- UI ---------- */
  const pad = n => String(n + 1).padStart(2, '0');
  const radios = [];
  TRACKS.forEach((t, i) => {
    const lab = document.createElement('label');
    lab.className = 'pick__item';
    lab.innerHTML = '<input type="radio" name="ba-song" value="' + i + '"><span class="pick__n">' + pad(i) + '</span><span class="pick__t"></span><span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
    lab.querySelector('.pick__t').textContent = t.title;
    const r = lab.querySelector('input');
    r.addEventListener('change', () => paintPick());
    el.list.appendChild(lab);
    radios.push(r);
  });
  const selected = () => { const r = radios.find(x => x.checked); return r ? +r.value : cur; };

  function paintEq() {
    const on = !audio.paused && !st.muted && st.vol > 0;
    el.eq.classList.toggle('is-on', on);
    radios.forEach((r, i) => r.closest('.pick__item').querySelector('.eq').classList.toggle('is-on', on && i === cur));
  }
  function paintPick() {
    radios.forEach((r, i) => { const row = r.closest('.pick__item'); row.classList.toggle('is-sel', r.checked); row.classList.toggle('is-cur', i === cur); });
  }
  function paint() {
    el.title.textContent = TRACKS[cur].title;
    el.sub.textContent = st.one ? 'Repeating this song \u00b7 track ' + (cur + 1) + ' of ' + N
                                : 'Track ' + (cur + 1) + ' of ' + N + ' \u00b7 plays in order, then starts over';
    el.qName.textContent = TRACKS[cur].title;
    el.one.setAttribute('aria-checked', String(st.one || (picking && pickMode === 'enable')));
    el.pick.hidden = !picking;
    el.qRow.hidden = !(st.one && !picking);
    paintPick(); paintEq();
  }
  function paintVol() {
    const shownMuted = st.muted || st.vol === 0;
    el.vol.value = st.vol;
    el.vol.style.setProperty('--v', st.vol + '%');
    el.pct.textContent = st.vol + '%';
    el.vol.setAttribute('aria-valuetext', st.vol + '%');
    el.mute.setAttribute('aria-pressed', String(shownMuted));
    el.mute.setAttribute('aria-label', shownMuted ? 'Unmute music' : 'Mute music');
    applyVolume(); paintEq();
  }

  /* volume + mute */
  el.vol.addEventListener('input', () => {
    st.vol = clamp(+el.vol.value || 0, 0, 100);
    if (st.vol > 0) { lastVol = st.vol; st.muted = false; }
    paintVol(); save();
  });
  el.mute.addEventListener('click', () => {
    if (st.muted || st.vol === 0) { st.muted = false; if (st.vol === 0) st.vol = lastVol; }
    else st.muted = true;
    paintVol(); save();
  });

  /* play only one song */
  function openPick(mode) {
    picking = true; pickMode = mode;
    radios.forEach((r, i) => { r.checked = i === cur; });
    paint();
    const r = radios[cur]; if (r) r.focus({ preventScroll: true });
    // the panel can be taller than the screen: bring the whole song list + OK button into view
    el.pick.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function closePick() { picking = false; paint(); }

  el.one.addEventListener('click', () => {
    if (picking && pickMode === 'enable') { closePick(); return; }   // turned off again while choosing
    if (st.one) { st.one = false; audio.loop = false; paint(); save(); return; }   // back to 1 -> 5, continuing from this song
    openPick('enable');
  });
  el.qBtn.addEventListener('click', () => openPick('change'));       // Queue: choose another song
  el.cancel.addEventListener('click', () => closePick());
  el.ok.addEventListener('click', () => {
    const i = selected();
    st.one = true; st.pick = i; picking = false;
    if (i !== cur || !audio.src) load(i, true);
    else { audio.loop = true; paint(); play(); }
    save();
  });

  /* ---------- start ---------- */
  load(cur, false);
  paintVol();
  armGesture();            // starts on the first interaction
  play();                  // plays right away if the browser already allows sound
})();
