/* =====================================================================
   Battle Archive Wiki — behaviour
   Settings you may want to change are at the top.
   ===================================================================== */
(() => {
  'use strict';

  /* ---------- settings ---------- */
  const LOADER_MS   = 3000;  // skeleton shimmer length (plays once per session)
  const LOADER_FADE = 420;   // last part of LOADER_MS is the fade-out
  const VIDEO_DIP_S = 0.7;   // seconds before the end where the loop fades out/in

  clearTimeout(window.__baSafe);

  const root   = document.documentElement;
  const $      = (s, c = document) => c.querySelector(s);
  const $$     = (s, c = document) => Array.from(c.querySelectorAll(s));
  const clamp  = (v, a, b) => Math.min(b, Math.max(a, v));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. skeleton loader: 3 seconds, once ---------- */
  const loader = $('#loader');
  const startIntro = () => root.classList.add('intro-on');

  if (!loader || root.classList.contains('no-loader')) {
    if (loader) loader.remove();
    setTimeout(startIntro, 80);
  } else {
    try { sessionStorage.setItem('ba_loader_seen', '1'); } catch (e) {}
    setTimeout(() => { loader.classList.add('is-leaving'); startIntro(); }, LOADER_MS - LOADER_FADE);
    setTimeout(() => { loader.remove(); root.classList.remove('is-loading'); }, LOADER_MS);
  }

  /* ---------- 2. background video ---------- */
  const vid  = $('#heroVideo');
  const vctl = $('#vctl');
  let userPaused = reduce;      // reduced motion: start paused
  let heroVisible = true;

  const setVctl = () => {
    if (!vctl) return;
    vctl.setAttribute('aria-pressed', String(userPaused));
    $('b', vctl).textContent = userPaused ? 'Play video' : 'Pause video';
  };
  const tryPlay = () => { if (vid && !userPaused && (heroVisible || root.classList.contains('lg')) && !document.hidden) { const p = vid.play(); if (p && p.catch) p.catch(() => {}); } };

  if (vid) {
    if (reduce) { vid.removeAttribute('autoplay'); vid.pause(); }
    setVctl();

    // soft loop: fade out near the end, fade back in at the start (no hard cut)
    const checkDip = () => {
      if (!vid.duration || !isFinite(vid.duration)) return;
      vid.classList.toggle('is-dip', vid.duration - vid.currentTime < VIDEO_DIP_S);
    };
    let dipRaf = 0;
    const dipLoop = () => { checkDip(); dipRaf = requestAnimationFrame(dipLoop); };  // per-frame while playing
    vid.addEventListener('playing', () => { cancelAnimationFrame(dipRaf); dipRaf = requestAnimationFrame(dipLoop); });
    vid.addEventListener('pause',   () => cancelAnimationFrame(dipRaf));
    vid.addEventListener('timeupdate', checkDip);
    vid.addEventListener('ended', () => { vid.classList.remove('is-dip'); vid.currentTime = 0; tryPlay(); });

    // autoplay can be blocked (battery saver etc.): retry on the first touch/click
    const unlock = () => { tryPlay(); removeEventListener('pointerdown', unlock); removeEventListener('touchstart', unlock); };
    addEventListener('pointerdown', unlock, { passive: true });
    addEventListener('touchstart', unlock, { passive: true });

    // don't burn GPU while the hero is off-screen / tab hidden
    new IntersectionObserver(([e]) => {
      heroVisible = e.isIntersecting;
      (heroVisible || root.classList.contains('lg')) ? tryPlay() : vid.pause();
    }).observe($('#top'));
    addEventListener('ba:glass', () => (heroVisible || root.classList.contains('lg')) ? tryPlay() : vid.pause());
    document.addEventListener('visibilitychange', () => document.hidden ? vid.pause() : tryPlay());

    vctl && vctl.addEventListener('click', () => {
      userPaused = !userPaused;
      userPaused ? vid.pause() : tryPlay();
      setVctl();
    });
  }

  /* ---------- 3. glow that follows the hand / cursor ---------- */
  const glow = $('#glow');
  if (glow && !reduce) {
    let gx = innerWidth / 2, gy = innerHeight / 2, tx = gx, ty = gy, raf = 0, idle = 0;
    const loop = () => {
      gx += (tx - gx) * 0.16; gy += (ty - gy) * 0.16;
      glow.style.transform = `translate3d(${gx.toFixed(1)}px,${gy.toFixed(1)}px,0)`;
      raf = (Math.abs(tx - gx) + Math.abs(ty - gy) > 0.3) ? requestAnimationFrame(loop) : 0;
    };
    const move = (x, y, touch) => {
      tx = x; ty = y;
      glow.classList.add('is-on');
      if (!raf) raf = requestAnimationFrame(loop);
      clearTimeout(idle);
      if (touch) idle = setTimeout(() => glow.classList.remove('is-on'), 1300);
    };
    addEventListener('pointermove', e => { if (e.pointerType !== 'touch') move(e.clientX, e.clientY, false); }, { passive: true });
    addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') move(e.clientX, e.clientY, false); }, { passive: true });
    // fingers: touch events keep firing while the page scrolls
    const t = e => { const p = e.touches[0]; if (p) { if (!raf && !glow.classList.contains('is-on')) { gx = tx = p.clientX; gy = ty = p.clientY; } move(p.clientX, p.clientY, true); } };
    addEventListener('touchstart', t, { passive: true });
    addEventListener('touchmove', t, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => glow.classList.remove('is-on'));
  }

  /* card spotlights */
  document.addEventListener('pointermove', e => {
    const el = e.target.closest && e.target.closest('[data-spot]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    el.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  /* ---------- 4. buttons: press + blur ripple ---------- */
  $$('.btn').forEach(b => {
    const fx = document.createElement('span');
    fx.className = 'btn__fx';
    fx.setAttribute('aria-hidden', 'true');
    b.appendChild(fx);

    b.addEventListener('pointerdown', e => {
      const r = b.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2.4;
      const i = document.createElement('i');
      i.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left}px;top:${e.clientY - r.top}px`;
      fx.appendChild(i);
      i.addEventListener('animationend', () => i.remove());
    });
    b.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') { b.classList.add('is-pressed'); setTimeout(() => b.classList.remove('is-pressed'), 170); }
    });
  });

  /* ---------- 5. toast (download buttons are placeholders for now) ---------- */
  const toast = $('#toast');
  let toastT = 0;
  const showToast = msg => {
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toast.classList.remove('is-on'), 3200);
  };
  $$('[data-toast]').forEach(b => b.addEventListener('click', () => showToast(b.dataset.toast || 'Downloads open at launch, planned for early to mid 2027.')));

  /* ---------- 6. scroll engine ---------- */
  const nav     = $('#nav');
  const prog    = $('#progress');
  const dim     = $('#heroDim');
  const inner   = $('#heroInner');
  const hud     = $('#hud');
  const scrubs  = $$('[data-scrub]');
  let mx = 0, my = 0, ticking = false;

  const frame = () => {
    ticking = false;
    const y = scrollY, vh = innerHeight;
    const max = root.scrollHeight - vh;

    prog.style.transform = `scaleX(${max > 0 ? (y / max).toFixed(4) : 0})`;
    nav.classList.toggle('is-stuck', y > 40);

    // hero: content drifts slower than the page, video dims, rings turn
    if (y < vh * 1.4) {
      const hp = clamp(y / (vh * 0.9), 0, 1);
      dim.style.opacity = (hp * 0.92).toFixed(3);
      inner.style.transform = `translate3d(0,${(y * 0.16).toFixed(1)}px,0)`;
      inner.style.opacity = clamp(1 - hp * 1.25, 0, 1).toFixed(3);
      hud.style.transform = `translate3d(${mx.toFixed(1)}px,${(my + y * 0.08).toFixed(1)}px,0) rotate(${(y * 0.05).toFixed(2)}deg)`;
    }

    // generic scroll-linked progress -> --p (0..1)
    for (const el of scrubs) {
      const r = el.getBoundingClientRect();
      let p;
      if (el.dataset.scrub === 'span') {
        p = clamp((vh * 0.62 - r.top) / r.height, 0, 1);
      } else {
        const s = vh * parseFloat(el.dataset.start || 0.9);
        const e = vh * parseFloat(el.dataset.end || 0.4);
        p = clamp((s - r.top) / (s - e), 0, 1);
      }
      el.style.setProperty('--p', p.toFixed(4));
    }
  };
  const request = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  frame();

  // rings lean slightly toward the pointer
  if (!reduce) {
    addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      mx = (e.clientX / innerWidth - 0.5) * -26;
      my = (e.clientY / innerHeight - 0.5) * -26;
      request();
    }, { passive: true });
  }

  /* ---------- 7. reveal on scroll + count-up ---------- */
  const ease = t => 1 - Math.pow(1 - t, 3);
  const count = el => {
    const to = +el.dataset.count;
    if (reduce) { el.textContent = to; return; }
    const t0 = performance.now(), dur = 1500;
    const step = now => {
      const k = clamp((now - t0) / dur, 0, 1);
      el.textContent = Math.round(to * ease(k));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  $$('[data-count]').forEach(el => { el.textContent = '0'; });

  const io = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.classList.add('is-in');
      $$('[data-count]', en.target).forEach(count);
      io.unobserve(en.target);
    }
  }, { threshold: 0.15, rootMargin: '0px 0px -7% 0px' });
  $$('[data-reveal]').forEach(el => io.observe(el));

  /* ---------- 8. nav: active section + mobile menu ---------- */
  const links = $$('[data-spy]');
  const spy = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      links.forEach(a => a.classList.toggle('is-active', a.dataset.spy === en.target.id));
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main > section[id]').forEach(s => spy.observe(s));

  const burger = $('#burger');
  const setMenu = open => {
    nav.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  burger.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  $$('#navLinks a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

  /* ---------- 9. feature tabs ---------- */
  const tabs   = $$('[role="tab"]');
  const panels = $$('[role="tabpanel"]');
  const select = (i, focus) => {
    tabs.forEach((t, j) => { t.setAttribute('aria-selected', String(i === j)); t.tabIndex = i === j ? 0 : -1; });
    panels.forEach((p, j) => { p.hidden = i !== j; p.classList.toggle('is-active', i === j); });
    if (focus) tabs[i].focus();
    const bar = tabs[i].parentElement;
    if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: tabs[i].offsetLeft - 24, behavior: 'smooth' });
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(i));
    t.addEventListener('keydown', e => {
      const k = e.key, n = tabs.length;
      let to = null;
      if (k === 'ArrowDown' || k === 'ArrowRight') to = (i + 1) % n;
      else if (k === 'ArrowUp' || k === 'ArrowLeft') to = (i - 1 + n) % n;
      else if (k === 'Home') to = 0;
      else if (k === 'End') to = n - 1;
      if (to !== null) { e.preventDefault(); select(to, true); }
    });
  });

  // 100 achievement cells; every 10th is a "milestone"
  const g = $('#grid100');
  if (g) {
    const frag = document.createDocumentFragment();
    for (let n = 0; n < 100; n++) {
      const c = document.createElement('i');
      c.style.setProperty('--n', n);
      if (n % 10 === 9) c.className = 'is-hot';
      frag.appendChild(c);
    }
    g.appendChild(frag);
  }

  // Auto / Manual demo toggle
  $$('.seg .btn').forEach(b => b.addEventListener('click', () => {
    $$('.seg .btn').forEach(o => { const on = o === b; o.classList.toggle('is-on', on); o.setAttribute('aria-pressed', String(on)); });
  }));
})();
