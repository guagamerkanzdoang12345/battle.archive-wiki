/* =====================================================================
   Liquid Glass — scroll effects (only active while <html class="lg">)
     1. smooth wheel scrolling (inertia)
     2. motion blur proportional to scroll speed (directional where supported)
     3. zoom-in + blur reveal, once per element, as new content scrolls up from below
   Turned off by prefers-reduced-motion.
   ===================================================================== */
(() => {
  'use strict';
  const BA = (window.BA = window.BA || {});
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const chromium = /Chrome\/|Chromium\//.test(navigator.userAgent);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  if (reduce) { BA.glassFx = { on() {}, off() {} }; return; }

  let enabled = false, mb = null, mbBlur = null;

  /* ---------------------------------------------------------- motion-blur overlay */
  function buildOverlay() {
    if (mb) return;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;pointer-events:none';
    svg.innerHTML = '<filter id="lgMB" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feGaussianBlur id="lgMBb" stdDeviation="0 0"/></filter>';
    document.body.appendChild(svg);
    mbBlur = svg.querySelector('#lgMBb');
    mb = document.createElement('div');
    mb.className = 'lg-mb'; mb.setAttribute('aria-hidden', 'true');
    document.body.appendChild(mb);
  }

  /* ---------------------------------------------------------- smooth scroll + velocity loop */
  let target = 0, cur = 0, lastSet = -1, smoothing = false, raf = 0, tPrev = 0, yPrev = 0, bs = 0, idle = 0, shown = false;
  const maxY = () => Math.max(0, root.scrollHeight - innerHeight);

  function onWheel(e) {
    if (!enabled || e.ctrlKey || e.metaKey || e.defaultPrevented || e.deltaX && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    for (let n = e.target; n && n !== document.body && n !== root; n = n.parentElement) {       // let inner scrollers scroll themselves
      if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return;
    }
    e.preventDefault();
    if (!smoothing) { cur = target = scrollY; }
    const k = e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? innerHeight : 1;
    target = clamp(target + e.deltaY * k, 0, maxY());
    smoothing = true; kick();
  }
  function onScroll() {
    if (!enabled) return;
    if (!smoothing || Math.abs(scrollY - lastSet) > 3) { cur = target = scrollY; smoothing = false; }   // keyboard / scrollbar / anchor
    kick();
  }
  function kick() { idle = 0; if (!raf) { tPrev = performance.now(); yPrev = scrollY; raf = requestAnimationFrame(loop); } }

  function loop(t) {
    const dt = clamp((t - tPrev) / 1000, .001, .05); tPrev = t;
    if (smoothing) {
      cur += (target - cur) * (1 - Math.pow(1 - .115, dt * 60));
      if (Math.abs(target - cur) < .35) { cur = target; smoothing = false; }
      lastSet = cur; scrollTo({ top: cur, behavior: 'instant' });
    }
    /* velocity -> blur */
    const y = scrollY, v = Math.abs(y - yPrev) / dt; yPrev = y;
    const want = (coarse || !mb) ? 0 : clamp(v / 520, 0, 7.5);
    bs += (want - bs) * (want > bs ? .35 : .16);
    if (mb) {
      if (bs > .3) {
        if (!shown) { mb.classList.add('is-on'); shown = true; }
        if (chromium) { mbBlur.setAttribute('stdDeviation', '0 ' + bs.toFixed(2)); mb.style.backdropFilter = mb.style.webkitBackdropFilter = 'url(#lgMB)'; }
        else { mb.style.backdropFilter = mb.style.webkitBackdropFilter = 'blur(' + (bs * .7).toFixed(2) + 'px)'; }
      } else if (shown) { mb.classList.remove('is-on'); shown = false; }
    }
    idle = (smoothing || v > 2 || bs > .3) ? 0 : idle + dt;
    raf = idle > .15 ? 0 : requestAnimationFrame(loop);
  }

  /* ---------------------------------------------------------- zoom-in blur reveal (once per element) */
  const SKIP = '.hero,.nav,.lany__stage,.lg-backdrop,.lg-lens,.lg-edge,.lg-mb,.settings,.toast,.loader,.progress,.glow,[aria-hidden="true"],[data-scrub],script,style,svg,canvas,video,noscript';
  const GLASS = '.about__main,.engine__text,.file,.feat__stage,.stats,.tl,.plat__list li,.indie,.lany__copy,.lany__hints,.foot,.browser,.btn--ghost,.roster li,.chips li,.tiers li';
  const seen = new WeakSet();
  let io = null;

  function walk(el, out) {
    if (el.nodeType !== 1 || el.matches(SKIP)) return;
    if (el.matches(GLASS)) { out.push(el); return; }              // a glass panel animates as one unit
    if (el.querySelector(GLASS)) { for (const c of el.children) walk(c, out); return; }
    out.push(el);                                                 // plain content block
  }
  function reveal(el, i) {
    el.classList.remove('lg-pre'); seen.add(el);
    el.style.setProperty('--zd', Math.min(i * 0.08, 0.32) + 's');
    el.classList.add('lg-in');
    const done = ev => { if (ev && ev.target !== el) return; el.classList.remove('lg-in'); el.style.removeProperty('--zd'); el.removeEventListener('animationend', done); };
    el.addEventListener('animationend', done); setTimeout(done, 1800);
  }
  function prep() {
    if (!io) io = new IntersectionObserver(es => {
      let i = 0;
      es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); reveal(e.target, i++); } });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.02 });
    const list = []; document.querySelectorAll('section.sec, footer.foot').forEach(s => (s.matches(GLASS) ? list.push(s) : Array.from(s.children).forEach(c => walk(c, list))));
    list.forEach(el => {
      if (seen.has(el) || el.classList.contains('lg-pre')) return;
      if (el.getBoundingClientRect().top < innerHeight * 0.93) { seen.add(el); return; }   // already on screen or above: no animation
      el.classList.add('lg-pre'); io.observe(el);
    });
  }

  /* ---------------------------------------------------------- on / off */
  function on() {
    if (enabled) return; enabled = true;
    buildOverlay();
    cur = target = scrollY;
    addEventListener('wheel', onWheel, { passive: false });
    addEventListener('scroll', onScroll, { passive: true });
    prep();
  }
  function off() {
    enabled = false; smoothing = false;
    removeEventListener('wheel', onWheel); removeEventListener('scroll', onScroll);
    if (mb) { mb.classList.remove('is-on'); shown = false; bs = 0; }
  }
  const sync = () => (root.classList.contains('lg') ? on() : off());
  addEventListener('ba:glass', sync);
  BA.glassFx = { on, off, prep, blur: () => bs, force(px) { bs = px; if (mb) { mb.classList.add('is-on'); shown = true; mbBlur.setAttribute('stdDeviation', '0 ' + px); mb.style.backdropFilter = mb.style.webkitBackdropFilter = chromium ? 'url(#lgMB)' : 'blur(' + px + 'px)'; } } };
  sync();
})();
