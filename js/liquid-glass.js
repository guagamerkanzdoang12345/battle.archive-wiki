/* =====================================================================
   Liquid Glass — behaviour (styles live in css/glass.css)
   API: window.BA.glass.set(true|false, {x,y})
   ===================================================================== */
(() => {
  'use strict';
  const BA = (window.BA = window.BA || {});
  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const PANELS = '.about__main,.engine__text,.file,.feat__stage,.stats,.tl,.plat__list li,.indie,.lany__copy,.lany__hints,.foot,.nav__in,.settings';

  let built = false, backdrop = null, lens = null, lx = -200, ly = -200, tx = -200, ty = -200, raf = 0, hot = 1;

  function build() {
    if (built) return; built = true;
    backdrop = document.createElement('div');
    backdrop.className = 'lg-backdrop'; backdrop.setAttribute('aria-hidden', 'true');
    backdrop.innerHTML = '<i class="lg-orb lg-orb--1"></i><i class="lg-orb lg-orb--2"></i><i class="lg-orb lg-orb--3"></i>';
    ($('#heroMedia') || document.body).appendChild(backdrop);
    $$(PANELS).forEach(el => el.setAttribute('data-spot', ''));    // lets main.js feed --mx/--my to them
    if (fine && !reduce) {
      lens = document.createElement('div'); lens.className = 'lg-lens'; lens.setAttribute('aria-hidden', 'true'); document.body.appendChild(lens);
      root.classList.add('lg-lens-on');
    }
    const edge = document.createElement('div'); edge.className = 'lg-edge'; edge.setAttribute('aria-hidden', 'true'); document.body.appendChild(edge);   // Tahoe "scroll edge" blur under the nav
    refractAll();
  }

  /* ---------- edge refraction (Chromium): an SVG displacement map bends the backdrop near each panel's rim ---------- */
  const CAN_REFRACT = /Chrome\/|Chromium\//.test(navigator.userAgent) && !reduce;
  const REF = '.about__main,.engine__text,.file,.feat__stage,.stats,.tl,.plat__list li,.indie,.lany__copy,.lany__hints,.foot,.nav__in,.settings,.browser';
  let defs = null, rid = 0; const refMap = new WeakMap(); let ro = null;
  function mapURI(w, h, ex, ey, A, linear) {
    const stops = (axis, ch, len, e) => {
      const lo = `rgb(${128 + A},0,0)`, hi = `rgb(${128 - A},0,0)`, mid = '128,0,0';
      const c = v => ch === 'r' ? `rgb(${v},0,0)` : `rgb(0,${v},0)`;
      return linear ? `<stop offset="0" stop-color="${c(128 + A)}"/><stop offset="1" stop-color="${c(128 - A)}"/>`
        : `<stop offset="0" stop-color="${c(128 + A)}"/><stop offset="${(e / len).toFixed(4)}" stop-color="${c(128)}"/><stop offset="${(1 - e / len).toFixed(4)}" stop-color="${c(128)}"/><stop offset="1" stop-color="${c(128 - A)}"/>`;
    };
    const s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>` +
      `<linearGradient id="x" x1="0" y1="0" x2="${w}" y2="0" gradientUnits="userSpaceOnUse">${stops('x', 'r', w, ex)}</linearGradient>` +
      `<linearGradient id="y" x1="0" y1="0" x2="0" y2="${h}" gradientUnits="userSpaceOnUse">${stops('y', 'g', h, ey)}</linearGradient></defs>` +
      `<rect width="${w}" height="${h}" fill="#000"/><rect width="${w}" height="${h}" fill="url(#y)"/><rect width="${w}" height="${h}" fill="url(#x)" style="mix-blend-mode:screen"/></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  }
  function ensureDefs() {
    if (defs) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;pointer-events:none';
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs'); svg.appendChild(defs); document.body.appendChild(svg);
  }
  function writeFilter(id, w, h, edge, amp, scale, linear) {
    let f = defs.querySelector('#' + id);
    if (!f) { f = document.createElementNS('http://www.w3.org/2000/svg', 'filter'); f.id = id; defs.appendChild(f); }
    f.setAttribute('filterUnits', 'userSpaceOnUse'); f.setAttribute('x', 0); f.setAttribute('y', 0); f.setAttribute('width', w); f.setAttribute('height', h);
    f.setAttribute('color-interpolation-filters', 'sRGB');
    const ex = Math.min(edge, w / 2 - 1), ey = Math.min(edge, h / 2 - 1);
    f.innerHTML = `<feImage href="${mapURI(w, h, ex, ey, amp, linear)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/>` +
      `<feDisplacementMap in="SourceGraphic" in2="m" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/>`;
  }
  function refractEl(el) {
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (w < 40 || h < 30) return;
    let id = refMap.get(el); if (!id) { id = 'lgf' + (++rid); refMap.set(el, id); el.style.setProperty('--lgf', `url(#${id})`); }
    const m = Math.min(w, h), edge = clamp(m * 0.16, 14, 34), scale = clamp(m * 0.27, 30, 96);
    writeFilter(id, w, h, edge, 104, scale, false);
  }
  function refractAll() {
    if (!CAN_REFRACT) return;
    ensureDefs();
    root.classList.add('lg-refract');
    if (!ro) ro = new ResizeObserver(es => es.forEach(e => { const t = e.target; if (t.__lw !== t.offsetWidth || t.__lh !== t.offsetHeight) { t.__lw = t.offsetWidth; t.__lh = t.offsetHeight; refractEl(t); } }));
    $$(REF).forEach(el => { if (!refMap.has(el)) ro.observe(el); refractEl(el); });
    if (lens) { writeFilter('lgLens', 78, 78, 0, 120, 20, true); lens.style.setProperty('--lgf', 'url(#lgLens)'); }
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* pointer: highlight angle, lens position, orb parallax */
  let pend = null;
  addEventListener('pointermove', e => {
    if (!root.classList.contains('lg') || e.pointerType === 'touch') return;
    tx = e.clientX; ty = e.clientY;
    if (lens) { lens.classList.add('is-on'); if (!raf) raf = requestAnimationFrame(tick); }
    pend = e;
    if (!pend._q) { pend._q = 1; requestAnimationFrame(applyPointer); }
  }, { passive: true });
  function applyPointer() {
    const e = pend; if (!e) return; pend = null;
    backdrop && (backdrop.style.setProperty('--px', (e.clientX / innerWidth - 0.5).toFixed(3)), backdrop.style.setProperty('--py', (e.clientY / innerHeight - 0.5).toFixed(3)));
    const el = e.target.closest && e.target.closest('[data-spot]');
    if (el) { const r = el.getBoundingClientRect(); el.style.setProperty('--ang', (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI + 90).toFixed(1) + 'deg'); }
    hot = e.target.closest && e.target.closest('a,button,[role="tab"],[role="switch"],.lany__hit') ? 1.28 : 1;
  }
  document.documentElement.addEventListener('mouseleave', () => lens && lens.classList.remove('is-on'));
  addEventListener('scroll', () => { if (backdrop) backdrop.style.setProperty('--sy', scrollY); }, { passive: true });

  function tick() {
    lx += (tx - lx) * 0.2; ly += (ty - ly) * 0.2;
    const dx = tx - lx, dy = ty - ly, sp = Math.hypot(dx, dy);
    const stretch = 1 + Math.min(sp / 70, 0.55), squash = 1 / Math.sqrt(stretch), a = Math.atan2(dy, dx);
    lens.style.transform = `translate3d(${lx.toFixed(1)}px,${ly.toFixed(1)}px,0) rotate(${a.toFixed(3)}rad) scale(${(stretch * hot).toFixed(3)},${(squash * hot).toFixed(3)})`;
    raf = (sp > 0.3 && root.classList.contains('lg')) ? requestAnimationFrame(tick) : 0;
  }

  /* switching on/off (circular reveal where supported) */
  function set(on, origin) {
    on = !!on;
    if (root.classList.contains('lg') === on) return;
    const run = () => { if (on) build(); root.classList.toggle('lg', on); window.dispatchEvent(new Event('ba:glass')); };
    if (document.startViewTransition && !reduce) {
      const x = origin && origin.x != null ? origin.x : innerWidth - 60, y = origin && origin.y != null ? origin.y : 60;
      try {
        const t = document.startViewTransition(run);
        t.ready.then(() => {
          const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
          root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
            { duration: 750, easing: 'cubic-bezier(.2,.7,.2,1)', pseudoElement: '::view-transition-new(root)' });
        }).catch(() => {});
        return;
      } catch (_) { /* fall through */ }
    }
    run();
  }

  BA.glass = { set, isOn: () => root.classList.contains('lg') };
  if (root.classList.contains('lg')) { build(); window.dispatchEvent(new Event('ba:glass')); }   // was saved as ON
})();
