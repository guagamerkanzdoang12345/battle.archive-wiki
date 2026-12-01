/* =====================================================================
   Battle Archive Wiki — interactive 3D lanyard
   Plain WebGL (no libraries). Verlet rope physics for the strap,
   a rigid pendant (clasp + ring + ID card) that can swing, spin and flip.

   Public API:  window.BA.lanyard.setEnabled(true|false)
                window.BA.lanyard.debug()          (for testing)
   ===================================================================== */
(() => {
  'use strict';

  const BA = (window.BA = window.BA || {});
  const stage  = document.getElementById('lanyStage');
  const canvas = document.getElementById('lanyCanvas');
  const hit    = document.getElementById('lanyHit');
  if (!stage || !canvas || !hit) return;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ------------------------------------------------------------ tunables */
  const GRAV      = 26;     // world units / s^2  (1 unit ≈ the width of the card)
  const DAMP      = 0.9972; // velocity kept per physics step
  const STEP      = 1 / 120;
  const ITER      = 12;     // constraint iterations per step
  const VIS_H     = 3.9;    // world height visible in the stage
  const FOV       = 28 * PI / 180;
  const SEG       = 16;     // segments per strap strand
  const STRAND_L  = 1.8;    // length of each strand
  const STRAP_W   = 0.2;
  const ANCHOR_X  = 0.55, ANCHOR_Y = 2.6;

  // card (units: 1 = nominal card width)
  const CARD_W = 0.95, CARD_H = 1.47, CARD_T = 0.034;
  const TOP_OFF = 0.14, HOLE_R = 0.058, HOLE_Y = -0.715;  // pendant-local y of the hole centre
  const PEND_LEN = -(HOLE_Y + TOP_OFF - CARD_H);          // J -> bottom of card
  const CARD_MID = -(HOLE_Y + TOP_OFF - CARD_H / 2);      // J -> card centre

  /* ------------------------------------------------------------ small vector / matrix helpers */
  const v3 = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  };
  const m4 = {
    perspective(fovy, aspect, n, f) {
      const t = 1 / Math.tan(fovy / 2), nf = 1 / (n - f);
      return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]);
    },
    mul(a, b) { // a * b, column-major
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    basis(x, y, z, t) { return new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, t[0], t[1], t[2], 1]); },
    translate(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); },
    identity() { return m4.translate(0, 0, 0); },
  };

  /* ------------------------------------------------------------ camera */
  const TAN = Math.tan(FOV / 2);
  const CAM_Z = (VIS_H / 2) / TAN;
  let W = 1, H = 1, DPR = 1, ASPECT = 1;
  const project = (x, y, z) => {            // world -> css px inside the stage
    const dz = CAM_Z - z;
    return [((x / (dz * TAN * ASPECT)) * 0.5 + 0.5) * W, (1 - ((y / (dz * TAN)) * 0.5 + 0.5)) * H];
  };
  const unproject = (px, py, z) => {        // css px -> world on the plane at depth z
    const dz = CAM_Z - z;
    return [((px / W) * 2 - 1) * dz * TAN * ASPECT, -((py / H) * 2 - 1) * dz * TAN, z];
  };

  /* ------------------------------------------------------------ textures (drawn with canvas 2D) */
  const F_DISPLAY = '"Barlow Condensed","Arial Narrow","Roboto Condensed",Impact,sans-serif';
  const F_MONO    = '"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace';
  const F_BODY    = '"Zen Maru Gothic","Hiragino Maru Gothic ProN",system-ui,sans-serif';

  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // Card front: an original "Battle Archive" access pass (design space 640 x 992)
  function drawFront(c) {
    const Wd = 640, Hd = 992;
    let g = c.createLinearGradient(0, 0, Wd, Hd);
    g.addColorStop(0, '#0e1f46'); g.addColorStop(0.55, '#0a1531'); g.addColorStop(1, '#070e24');
    c.fillStyle = g; c.fillRect(0, 0, Wd, Hd);
    // blueprint grid
    c.strokeStyle = 'rgba(120,180,255,.07)'; c.lineWidth = 1;
    for (let x = 0; x <= Wd; x += 40) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, Hd); c.stroke(); }
    for (let y = 0; y <= Hd; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(Wd, y); c.stroke(); }
    // header: slanted sky band + three stripes
    c.fillStyle = '#4aa8ff'; c.beginPath(); c.moveTo(-10, 168); c.lineTo(470, 168); c.lineTo(446, 226); c.lineTo(-10, 226); c.closePath(); c.fill();
    c.fillStyle = '#ffc531'; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(488 + i * 40, 168); c.lineTo(512 + i * 40, 168); c.lineTo(488 + i * 40, 226); c.lineTo(464 + i * 40, 226); c.closePath(); c.globalAlpha = 1 - i * 0.28; c.fill(); }
    c.globalAlpha = 1;
    c.fillStyle = '#071231'; c.font = '600 26px ' + F_MONO; c.textBaseline = 'middle'; c.textAlign = 'left';
    try { c.letterSpacing = '5px'; } catch (e) {}
    c.fillText('ARCHIVE PASS', 40, 198);
    try { c.letterSpacing = '0px'; } catch (e) {}
    // emblem: ring + ticks + arc + monogram
    const cx = 320, cy = 470;
    c.save(); c.translate(cx, cy);
    c.strokeStyle = 'rgba(160,210,255,.95)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 176, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(190,225,255,.6)'; c.lineWidth = 18; c.setLineDash([2.2, 17.8]); c.beginPath(); c.arc(0, 0, 150, 0, TAU); c.stroke(); c.setLineDash([]);
    c.strokeStyle = '#ffc531'; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, 124, -2.4, -0.7); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 104, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(160,210,255,.7)'; c.lineWidth = 2;
    [[-208, 0, -186, 0], [186, 0, 208, 0], [0, -208, 0, -186], [0, 186, 0, 208]].forEach(l => { c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(l[2], l[3]); c.stroke(); });
    c.fillStyle = '#ffc531'; c.beginPath(); c.moveTo(0, -196); c.lineTo(9, -178); c.lineTo(-9, -178); c.closePath(); c.fill();
    c.fillStyle = '#fff'; c.font = 'italic 800 118px ' + F_DISPLAY; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.save(); c.transform(1, 0, -0.18, 1, 0, 0); c.fillText('BA', 0, 6); c.restore();
    c.restore();
    // title
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#fff'; c.font = 'italic 800 118px ' + F_DISPLAY;
    c.fillText('BATTLE', 44, 752); c.fillText('ARCHIVE', 44, 850);
    const bw = c.measureText('BATTLE').width, chipX = Math.min(44 + bw + 30, 760);   // WIKI chip sits beside BATTLE, never over ARCHIVE
    c.fillStyle = '#4aa8ff'; c.save(); c.transform(1, 0, -0.18, 1, 0.18 * 726, 0);   // skew pivots on the chip's own centre line
    c.fillRect(chipX, 706, 96, 40); c.restore();
    c.fillStyle = '#071231'; c.font = 'italic 800 34px ' + F_DISPLAY; c.save(); c.transform(1, 0, -0.18, 1, 0.18 * 726, 0); c.fillText('WIKI', chipX + 10, 738); c.restore();
    // footer band
    c.fillStyle = '#ffc531'; c.beginPath(); c.moveTo(-10, 904); c.lineTo(650, 904); c.lineTo(650, 1000); c.lineTo(-10, 1000); c.closePath(); c.fill();
    c.fillStyle = '#071231'; c.font = '600 21px ' + F_MONO; c.textBaseline = 'middle';
    try { c.letterSpacing = '3px'; } catch (e) {}
    c.fillText('OMNIX DEV STUDIO  /  PROTOTYPE  /  2027', 36, 944);
    try { c.letterSpacing = '0px'; } catch (e) {}
    c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 2; rr(c, 14, 14, Wd - 28, Hd - 28, 30); c.stroke();
  }

  // Card back: holder details + a decorative code block + the legal line
  function drawBack(c) {
    const Wd = 640, Hd = 992;
    c.fillStyle = '#eef4ff'; c.fillRect(0, 0, Wd, Hd);
    c.fillStyle = '#0a1531'; c.fillRect(0, 0, Wd, 232);
    c.fillStyle = '#4aa8ff'; c.beginPath(); c.moveTo(0, 232); c.lineTo(Wd, 232); c.lineTo(Wd, 252); c.lineTo(0, 252); c.closePath(); c.fill();
    c.fillStyle = '#fff'; c.font = 'italic 800 64px ' + F_DISPLAY; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    c.fillText('BATTLE ARCHIVE', 44, 192);
    const rows = [['HOLDER', 'Commander'], ['DEVELOPER', 'Fendi'], ['STUDIO', 'Omnix Dev Studio'], ['SERIAL', 'BA-001'], ['ISSUED', 'Prototype build']];
    rows.forEach((r, i) => {
      const y = 318 + i * 72;
      c.fillStyle = '#5a76a3'; c.font = '500 19px ' + F_MONO; try { c.letterSpacing = '3px'; } catch (e) {}
      c.fillText(r[0], 44, y); try { c.letterSpacing = '0px'; } catch (e) {}
      c.fillStyle = '#0a1531'; c.font = '700 34px ' + F_BODY; c.fillText(r[1], 44, y + 38);
      c.strokeStyle = 'rgba(10,21,49,.18)'; c.setLineDash([6, 6]); c.lineWidth = 2; c.beginPath(); c.moveTo(44, y + 54); c.lineTo(Wd - 44, y + 54); c.stroke(); c.setLineDash([]);
    });
    // decorative code block (not a real QR code)
    const N = 21, S = 8, ox = 44, oy = 700; let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    c.fillStyle = '#0a1531';
    const finder = (fx, fy) => { c.fillRect(ox + fx * S, oy + fy * S, 7 * S, 7 * S); c.clearRect?.(0, 0, 0, 0); c.fillStyle = '#eef4ff'; c.fillRect(ox + (fx + 1) * S, oy + (fy + 1) * S, 5 * S, 5 * S); c.fillStyle = '#0a1531'; c.fillRect(ox + (fx + 2) * S, oy + (fy + 2) * S, 3 * S, 3 * S); };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const inF = (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9);
      if (!inF && rnd() > 0.52) c.fillRect(ox + x * S, oy + y * S, S - 1, S - 1);
    }
    finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
    c.fillStyle = '#5a76a3'; c.font = '400 17px ' + F_BODY;
    const legal = ['Independent project inspired by Blue Archive.', 'Not affiliated with or endorsed by', 'Nexon Games or Yostar.'];
    legal.forEach((t, i) => c.fillText(t, 236, 744 + i * 26));
    c.fillStyle = '#ffc531'; c.fillRect(0, 960, Wd, 32);
  }

  // Strap: royal-blue satin webbing with a repeating print (128 x 1024, v runs along the strap)
  function drawStrap(c) {
    const Wd = 128, Hd = 1024;
    let g = c.createLinearGradient(0, 0, Wd, 0);
    g.addColorStop(0, '#1636a8'); g.addColorStop(0.18, '#2358e6'); g.addColorStop(0.5, '#2f6bff'); g.addColorStop(0.82, '#2358e6'); g.addColorStop(1, '#1636a8');
    c.fillStyle = g; c.fillRect(0, 0, Wd, Hd);
    for (let y = 0; y < Hd; y += 2) { c.fillStyle = 'rgba(255,255,255,.045)'; c.fillRect(0, y, Wd, 1); c.fillStyle = 'rgba(0,0,40,.05)'; c.fillRect(0, y + 1, Wd, 1); }
    c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 2; c.setLineDash([7, 6]);
    [9, Wd - 9].forEach(x => { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, Hd); c.stroke(); }); c.setLineDash([]);
    [256, 768].forEach(yc => {
      c.save(); c.translate(Wd / 2, yc); c.rotate(PI / 2);
      c.fillStyle = 'rgba(255,255,255,.95)'; c.font = 'italic 800 46px ' + F_DISPLAY; c.textAlign = 'center'; c.textBaseline = 'middle';
      try { c.letterSpacing = '4px'; } catch (e) {}
      c.fillText('BATTLE ARCHIVE', -40, 2);
      c.fillStyle = '#ffc531'; c.beginPath(); c.arc(138, 0, 7, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,255,255,.85)'; c.font = '500 26px ' + F_MONO; c.fillText('WIKI', 206, 2);
      c.restore();
    });
  }

  /* ------------------------------------------------------------ geometry builders (non-indexed triangles, stride 11) */
  // vertex = pos(3) nor(3) uv(2) tan(3)
  class Builder {
    constructor() { this.a = []; }
    v(p, n, uv, t) { this.a.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], t[0], t[1], t[2]); }
    tri(p0, p1, p2, n0, n1, n2, uv0, uv1, uv2, t) { this.v(p0, n0, uv0, t); this.v(p1, n1, uv1, t); this.v(p2, n2, uv2, t); }
    get count() { return this.a.length / 11; }
  }

  function buildCard() {
    const hw = CARD_W / 2, top = TOP_OFF, bot = TOP_OFF - CARD_H, r = 0.075, T2 = CARD_T / 2, oy = HOLE_Y;
    const pts = [];
    const arc = (cx, cy, a0, a1, n) => { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
    const edge = (x0, y0, x1, y1) => { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(L / 0.05)); for (let i = 1; i < n; i++) pts.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]); };
    arc(-hw + r, bot + r, PI, 1.5 * PI, 9); edge(-hw + r, bot, hw - r, bot);
    arc(hw - r, bot + r, 1.5 * PI, 2 * PI, 9); edge(hw, bot + r, hw, top - r);
    arc(hw - r, top - r, 0, 0.5 * PI, 9); edge(hw - r, top, -hw + r, top);
    arc(-hw + r, top - r, 0.5 * PI, PI, 9); edge(-hw, top - r, -hw, bot + r);
    const K = pts.length;
    const hole = pts.map(p => { const l = Math.hypot(p[0], p[1]); return [p[0] / l * HOLE_R, p[1] / l * HOLE_R]; });
    const front = new Builder(), back = new Builder(), side = new Builder();
    const T = [1, 0, 0];
    const P3 = (p, z) => [p[0], p[1] + oy, z];
    const uvF = p => [(p[0] + hw) / CARD_W, (top - p[1]) / CARD_H];
    const uvB = p => [1 - (p[0] + hw) / CARD_W, (top - p[1]) / CARD_H];
    const nF = [0, 0, 1], nB = [0, 0, -1];
    for (let k = 0; k < K; k++) {
      const k1 = (k + 1) % K;
      const P0 = pts[k], P1 = pts[k1], H0 = hole[k], H1 = hole[k1];
      // front (CCW seen from +z)
      front.tri(P3(P0, T2), P3(P1, T2), P3(H0, T2), nF, nF, nF, uvF(P0), uvF(P1), uvF(H0), T);
      front.tri(P3(P1, T2), P3(H1, T2), P3(H0, T2), nF, nF, nF, uvF(P1), uvF(H1), uvF(H0), T);
      // back (reverse winding)
      back.tri(P3(P1, -T2), P3(P0, -T2), P3(H0, -T2), nB, nB, nB, uvB(P1), uvB(P0), uvB(H0), T);
      back.tri(P3(H1, -T2), P3(P1, -T2), P3(H0, -T2), nB, nB, nB, uvB(H1), uvB(P1), uvB(H0), T);
      // outer wall
      const dx = P1[0] - P0[0], dy = P1[1] - P0[1], dl = Math.hypot(dx, dy) || 1;
      const no = [dy / dl, -dx / dl, 0];
      side.tri(P3(P0, T2), P3(P0, -T2), P3(P1, -T2), no, no, no, [0, 0], [0, 0], [0, 0], T);
      side.tri(P3(P0, T2), P3(P1, -T2), P3(P1, T2), no, no, no, [0, 0], [0, 0], [0, 0], T);
      // hole wall (normals point to the hole axis)
      const ni0 = [-H0[0] / HOLE_R, -H0[1] / HOLE_R, 0], ni1 = [-H1[0] / HOLE_R, -H1[1] / HOLE_R, 0];
      side.tri(P3(H0, T2), P3(H1, -T2), P3(H0, -T2), ni0, ni1, ni0, [0, 0], [0, 0], [0, 0], T);
      side.tri(P3(H0, T2), P3(H1, T2), P3(H1, -T2), ni0, ni1, ni1, [0, 0], [0, 0], [0, 0], T);
    }
    // outline corners for hit-testing (card-local, pendant frame)
    const corners = [[-hw, bot + oy], [hw, bot + oy], [hw, top + oy], [-hw, top + oy]];
    return { front, back, side, corners };
  }

  // tube along a planar path
  function buildTube(path, closed, radius, seg, planeN, out) {
    const n = path.length, rings = [];
    for (let i = 0; i < n; i++) {
      const pa = path[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)], pb = path[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
      const t = v3.norm(v3.sub(pb, pa)), b = v3.norm(v3.cross(t, planeN));
      const ring = [];
      for (let j = 0; j < seg; j++) { const a = TAU * j / seg, d = v3.add(v3.mul(b, Math.cos(a)), v3.mul(planeN, Math.sin(a))); ring.push({ p: v3.add(path[i], v3.mul(d, radius)), n: d, t }); }
      rings.push(ring);
    }
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const A = rings[i], B = rings[(i + 1) % n];
      for (let j = 0; j < seg; j++) {
        const j1 = (j + 1) % seg, a = A[j], b = A[j1], c = B[j], d = B[j1];
        out.tri(a.p, c.p, b.p, a.n, c.n, b.n, [0, 0], [0, 0], [0, 0], a.t);
        out.tri(b.p, c.p, d.p, b.n, c.n, d.n, [0, 0], [0, 0], [0, 0], a.t);
      }
    }
  }
  function catmullClosed(ctrl, per) {
    const n = ctrl.length, out = [];
    for (let i = 0; i < n; i++) {
      const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
      for (let s = 0; s < per; s++) {
        const t = s / per, t2 = t * t, t3 = t2 * t;
        out.push([0, 1, 2].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    return out;
  }
  function buildBox(cx, cy, cz, sx, sy, sz, out) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, T = [1, 0, 0];
    const faces = [[[1, 0, 0], [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]]], [[-1, 0, 0], [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]],
      [[0, 1, 0], [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]]], [[0, -1, 0], [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]]],
      [[0, 0, 1], [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]], [[0, 0, -1], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]]];
    faces.forEach(([n, q]) => { const p = q.map(a => [a[0] + cx, a[1] + cy, a[2] + cz]); out.tri(p[0], p[1], p[2], n, n, n, [0, 0], [1, 0], [1, 1], T); out.tri(p[0], p[2], p[3], n, n, n, [0, 0], [1, 1], [0, 1], T); });
  }
  function buildCylinder(cx, y0, y1, r, seg, out) {
    const T = [0, 1, 0];
    for (let j = 0; j < seg; j++) {
      const a0 = TAU * j / seg, a1 = TAU * (j + 1) / seg;
      const p = (a, y) => [cx + Math.cos(a) * r, y, Math.sin(a) * r], n = a => [Math.cos(a), 0, Math.sin(a)];
      out.tri(p(a0, y0), p(a1, y0), p(a1, y1), n(a0), n(a1), n(a1), [0, 0], [0, 0], [0, 0], T);
      out.tri(p(a0, y0), p(a1, y1), p(a0, y1), n(a0), n(a1), n(a0), [0, 0], [0, 0], [0, 0], T);
      out.tri([cx, y1, 0], p(a1, y1), p(a0, y1), [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 0], [0, 0], [0, 0], T);
      out.tri([cx, y0, 0], p(a0, y0), p(a1, y0), [0, -1, 0], [0, -1, 0], [0, -1, 0], [0, 0], [0, 0], [0, 0], T);
    }
  }
  function buildEllipsoid(cx, cy, cz, rx, ry, rz, out) {
    const LAT = 10, LON = 16, T = [0, 1, 0];
    const P = (i, j) => { const th = PI * i / LAT, ph = TAU * j / LON; const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; return { p: [cx + n[0] * rx, cy + n[1] * ry, cz + n[2] * rz], n }; };
    for (let i = 0; i < LAT; i++) for (let j = 0; j < LON; j++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i, j + 1), d = P(i + 1, j + 1);
      out.tri(a.p, c.p, b.p, a.n, c.n, b.n, [0, 0], [0, 0], [0, 0], T);
      out.tri(c.p, d.p, b.p, c.n, d.n, b.n, [0, 0], [0, 0], [0, 0], T);
    }
  }

  /* ------------------------------------------------------------ shaders */
  const VS = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec2 aUv; attribute vec3 aTan;
uniform mat4 uM; uniform mat4 uVP;
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vT;
void main(){
  vec4 w = uM * vec4(aPos, 1.0);
  vP = w.xyz; vN = mat3(uM) * aNor; vT = mat3(uM) * aTan; vUv = aUv;
  gl_Position = uVP * w;
}`;
  const FS = `
precision highp float;
uniform sampler2D uTex; uniform vec3 uCam; uniform float uTime;
uniform float uMat;      // 0 card face, 1 satin strap, 2 metal, 3 plain plastic
uniform vec3  uColor; uniform float uGlint; uniform float uPress; uniform float uFace;
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec3 vT;

vec3 env(vec3 d){
  float y = d.y;
  vec3 col = mix(vec3(.07,.10,.19), vec3(.62,.76,.97), smoothstep(-.7,.95,y));
  col += vec3(1.9,1.85,1.8) * smoothstep(.78,.93, dot(d, normalize(vec3(-.5,.8,.4))));
  col += vec3(.8,1.0,1.4)  * smoothstep(.86,.97, dot(d, normalize(vec3(.9,.25,.5))));
  col += vec3(1.2,.9,.55)  * smoothstep(.90,.99, dot(d, normalize(vec3(-.2,-.2,1.0)))) * .6;
  col += vec3(.25,.18,.10) * smoothstep(-.1,-.9,y) * .7;
  return col;
}
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vP);
  if (uMat > .5 && uMat < 1.5 && !gl_FrontFacing) N = -N;
  vec3 L1 = normalize(vec3(-.45,.75,.65)), L2 = normalize(vec3(.8,.15,.55));
  float d1 = max(dot(N,L1),0.), d2 = max(dot(N,L2),0.);
  vec3 H = normalize(L1 + V);
  vec3 R = reflect(-V, N);
  float ndv = max(dot(N,V),0.);
  float fres = pow(1. - ndv, 5.);
  vec3 col;
  if (uMat < .5) {                                   // ---- printed PVC card
    vec3 base = texture2D(uTex, vUv).rgb;
    vec3 diff = base * (.62 + .5*d1 + .2*d2);
    float sp = pow(max(dot(N,H),0.), 160.) * .9;
    vec3 refl = env(R) * (.07 + .95*(.04 + .96*fres)) * .62;
    // holographic foil over the emblem and the footer strip
    float emb = 1. - smoothstep(.255, .275, length(vec2(vUv.x-.5, (vUv.y-.474)*1.55)));
    float strip = smoothstep(.903,.909,vUv.y) * (1.-smoothstep(.985,.99,vUv.y));
    float holoM = max(emb*.55, strip*.7) * uFace;
    float t = dot(N,V)*1.6 + vUv.y*.9 + vUv.x*.6 + uTime*.04;
    vec3 holo = .5 + .5*cos(6.2831*(vec3(0.,.33,.67) + t));
    col = diff + refl + sp + holo * holoM * (.22 + .5*(1.-ndv));
    // glint sweep when flipped / pressed
    float band = abs((vUv.x*.8 + vUv.y*.6) - uGlint);
    col += vec3(.9,.95,1.) * (1. - smoothstep(0., .09, band)) * .35 * step(.001, uGlint) * step(uGlint, 1.6);
    col += uPress * vec3(.05,.09,.16);
  } else if (uMat < 1.5) {                           // ---- satin webbing
    vec3 base = texture2D(uTex, vUv).rgb;
    vec3 T = normalize(vT);
    float th = dot(T, H); float aniso = pow(sqrt(max(1. - th*th, 0.)), 70.);
    vec3 diff = base * (.55 + .55*d1 + .22*d2);
    col = diff + vec3(.55,.68,1.) * aniso * .55 * (.4 + d1) + vec3(.25,.35,.6) * fres * .5;
  } else if (uMat < 2.5) {                           // ---- metal
    vec3 e = env(R);
    float sp = pow(max(dot(N,H),0.), 110.);
    col = uColor * (.12 + .95*e) + vec3(1.) * sp * .8 + fres * .25;
  } else {                                           // ---- plain plastic edge
    col = uColor * (.55 + .55*d1 + .25*d2) + env(R) * .05 + pow(max(dot(N,H),0.),60.)*.25;
  }
  col = col / (1. + max(col - .92, 0.) * .8);
  gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
}`;

  /* ------------------------------------------------------------ state */
  let gl = null, prog = null, loc = {};
  let enabled = true, inited = false, running = false, visible = false, raf = 0;
  let tex = {}, meshes = {}, ribbonVBO = null, ribbonBuf = null, ribbonVerts = 0;
  let lastT = 0, acc = 0, simT = 0;

  // particles: A strand [0..SEG-1], B strand [SEG..2SEG-1], J = 2SEG, Q = 2SEG+1
  const NP = SEG * 2 + 2, iJ = SEG * 2, iQ = SEG * 2 + 1;
  const pos = new Float32Array(NP * 3), prv = new Float32Array(NP * 3), invM = new Float32Array(NP), pinned = new Uint8Array(NP);
  const cons = [];
  const SEGL = STRAND_L / SEG;
  for (let i = 0; i < NP; i++) invM[i] = 1;
  invM[iJ] = 0.8; invM[iQ] = 0.2;
  pinned[0] = 1; pinned[SEG] = 1; invM[0] = 0; invM[SEG] = 0;
  for (let s = 0; s < 2; s++) {
    const o = s * SEG;
    for (let i = 0; i < SEG - 1; i++) cons.push({ a: o + i, b: o + i + 1, len: SEGL, k: 0.92, min: false });
    cons.push({ a: o + SEG - 1, b: iJ, len: SEGL, k: 0.92, min: false });
    for (let i = 0; i < SEG - 2; i++) cons.push({ a: o + i, b: o + i + 2, len: SEGL * 2 * 0.93, k: 0.08, min: true });
    cons.push({ a: o + SEG - 2, b: iJ, len: SEGL * 2 * 0.93, k: 0.08, min: true });
  }
  cons.push({ a: iJ, b: iQ, len: PEND_LEN, k: 1, min: false });

  let psi = 0, psiT = 0, omega = 0, flips = 0;          // card yaw (spin around its vertical axis)
  let glint = 0, press = 0, hover = false, dragging = false, grab = null, used = false, dropped = false;
  let gust = 0, lastScrollY = scrollY, tilt = 0;
  const ptr = { x: 0, y: 0, vx: 0, vy: 0, inside: false, t: 0 };

  function idx(i) { return i * 3; }
  function setP(i, x, y, z) { const k = idx(i); pos[k] = prv[k] = x; pos[k + 1] = prv[k + 1] = y; pos[k + 2] = prv[k + 2] = z; }
  function getP(i) { const k = idx(i); return [pos[k], pos[k + 1], pos[k + 2]]; }

  function resetPose(settled) {
    const rnd = () => Math.random() - 0.5;
    for (let s = 0; s < 2; s++) {
      const ax = s === 0 ? -ANCHOR_X : ANCHOR_X;
      for (let i = 0; i < SEG; i++) {
        const f = i / SEG;
        setP(s * SEG + i, ax * (1 - f), ANCHOR_Y + f * 1.7, rnd() * 0.02);
      }
    }
    setP(iJ, 0.0, ANCHOR_Y + 1.72, 0);
    setP(iQ, 0.06, ANCHOR_Y + 1.72 - PEND_LEN, 0);
    // a little sideways kick so the fall is not perfectly symmetric
    prv[idx(iQ)] -= 0.004; prv[idx(iJ)] += 0.002;
    psi = psiT = 0; omega = reduce ? 0 : 4; flips = 0; glint = 0; press = 0; gust = 0; simT = 0;
    if (settled) for (let i = 0; i < 700; i++) { omega = 0; stepPhys(STEP); }
    omega = 0;
  }

  /* ------------------------------------------------------------ physics */
  function stepPhys(dt) {
    simT += dt;
    const g = -GRAV * dt * dt;
    const wind = reduce ? 0 : (Math.sin(simT * 0.9) * 0.5 + Math.sin(simT * 2.1 + 1) * 0.25 + gust) * 0.55 * dt * dt;
    const windZ = reduce ? 0 : Math.sin(simT * 0.63 + 2) * 0.3 * dt * dt;
    for (let i = 0; i < NP; i++) {
      if (pinned[i]) continue;
      const k = idx(i);
      for (let c = 0; c < 3; c++) {
        let v = (pos[k + c] - prv[k + c]) * DAMP;
        const lim = 0.09; v = clamp(v, -lim, lim);
        prv[k + c] = pos[k + c];
        pos[k + c] += v + (c === 1 ? g : c === 0 ? wind * (i >= iJ ? 1 : 0.6) : windZ);
      }
      // keep everything near the z=0 plane (soft), unless it is being held
      if (!(grab && (i === iJ || i === iQ))) pos[k + 2] *= 0.985;
    }
    // pointer grab: translate the whole pendant toward the target
    if (grab) {
      const J = getP(iJ), Q = getP(iQ), f = CARD_MID / PEND_LEN;
      const C = [J[0] + (Q[0] - J[0]) * f, J[1] + (Q[1] - J[1]) * f, J[2] + (Q[2] - J[2]) * f];
      let d = [grab.tx - C[0], grab.ty - C[1], grab.tz - C[2]];
      const dl = v3.len(d); if (dl > 0.3) d = v3.mul(d, 0.3 / dl);
      const s = 0.28;
      for (const i of [iJ, iQ]) { const k = idx(i); pos[k] += d[0] * s; pos[k + 1] += d[1] * s; pos[k + 2] += d[2] * s; }
    }
    // constraints
    for (let it = 0; it < ITER; it++) {
      for (let ci = 0; ci < cons.length; ci++) {
        const c = cons[ci], a = idx(c.a), b = idx(c.b);
        const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
        const dist = Math.hypot(dx, dy, dz) || 1e-6;
        if (c.min && dist >= c.len) continue;
        const wsum = invM[c.a] + invM[c.b]; if (wsum === 0) continue;
        const diff = ((dist - c.len) / dist) * c.k / wsum;
        pos[a] += dx * diff * invM[c.a]; pos[a + 1] += dy * diff * invM[c.a]; pos[a + 2] += dz * diff * invM[c.a];
        pos[b] -= dx * diff * invM[c.b]; pos[b + 1] -= dy * diff * invM[c.b]; pos[b + 2] -= dz * diff * invM[c.b];
      }
      // pins
      setPin(0, -ANCHOR_X); setPin(SEG, ANCHOR_X);
    }
    // soft side walls (only matters while dragging)
    const xm = (VIS_H * ASPECT) / 2 - 0.45;
    for (let i = 0; i < NP; i++) { if (pinned[i]) continue; const k = idx(i); if (pos[k] > xm) pos[k] = xm; if (pos[k] < -xm) pos[k] = -xm; if (pos[k + 1] < -VIS_H / 2 - 0.5) pos[k + 1] = -VIS_H / 2 - 0.5; }

    // yaw (spin) — damped spring with a little coupling to the sideways swing
    const J = getP(iJ), Q = getP(iQ);
    const swingV = (Q[0] - (prv[idx(iQ)]));
    omega += ((psiT + tilt - psi) * 62 - omega * 8.2) * dt + clamp(swingV, -0.05, 0.05) * 6 * dt * 60 * 0.02;
    psi += omega * dt;
    glint = glint > 0 ? glint + dt * 1.8 : 0; if (glint > 1.7) glint = 0;
    press += ((grab && !dragging ? 1 : 0) - press) * Math.min(1, dt * 14);
    gust *= Math.pow(0.5, dt * 2);
  }
  function setPin(i, x) { const k = idx(i); pos[k] = x; pos[k + 1] = ANCHOR_Y; pos[k + 2] = 0; }
  setPin(0, -ANCHOR_X); setPin(SEG, ANCHOR_X);

  function impulse(i, dx, dy, dz) { const k = idx(i); prv[k] -= dx; prv[k + 1] -= dy; prv[k + 2] -= dz; }

  /* ------------------------------------------------------------ frames */
  function pendantFrame() {
    const J = getP(iJ), Q = getP(iQ);
    const up = v3.norm(v3.sub(J, Q));
    let n0 = v3.sub([0, 0, 1], v3.mul(up, up[2])); n0 = v3.norm(n0);
    const x0 = v3.norm(v3.cross(up, n0));
    const c = Math.cos(psi), s = Math.sin(psi);
    const x = v3.add(v3.mul(x0, c), v3.mul(n0, s));
    const n = v3.add(v3.mul(x0, -s), v3.mul(n0, c));
    return { M: m4.basis(x, up, n, J), x, up, n, J };
  }
  function crimpFrame() {
    const J = getP(iJ);
    const a = getP(SEG - 1), b = getP(SEG * 2 - 1);
    const u = v3.norm(v3.sub([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], J));
    const n = v3.norm(v3.sub([0, 0, 1], v3.mul(u, u[2])));
    const x = v3.norm(v3.cross(u, n));
    return m4.basis(x, u, n, J);
  }

  /* ------------------------------------------------------------ GL setup */
  function compile(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }

  function makeTexture(c, repeatT) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeatT ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  }
  function paintTextures() {
    const f = makeCanvas(1024, 2048), fc = f.getContext('2d'); fc.scale(1024 / 640, 2048 / 992); drawFront(fc);
    const b = makeCanvas(1024, 2048), bc = b.getContext('2d'); bc.scale(1024 / 640, 2048 / 992); drawBack(bc);
    const s = makeCanvas(128, 1024), sc = s.getContext('2d'); drawStrap(sc);
    return { f, b, s };
  }
  function uploadTextures() {
    const c = paintTextures();
    ['front', 'back', 'strap'].forEach(k => { if (tex[k]) gl.deleteTexture(tex[k]); });
    tex.front = makeTexture(c.f, false); tex.back = makeTexture(c.b, false); tex.strap = makeTexture(c.s, true);
  }

  function vbo(builder) {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(builder.a), gl.STATIC_DRAW);
    return { b, n: builder.count };
  }

  function initGL() {
    const opts = { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' };
    gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
    if (!gl) throw new Error('no webgl');
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    ['aPos', 'aNor', 'aUv', 'aTan'].forEach((n, i) => gl.bindAttribLocation(prog, i, n));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    ['uM', 'uVP', 'uTex', 'uCam', 'uTime', 'uMat', 'uColor', 'uGlint', 'uPress', 'uFace'].forEach(n => { loc[n] = gl.getUniformLocation(prog, n); });

    // static meshes (pendant frame: origin = swivel point J, +y up)
    const card = buildCard();
    meshes.cardFront = vbo(card.front); meshes.cardBack = vbo(card.back); meshes.cardSide = vbo(card.side);
    meshes.corners = card.corners;
    const clasp = new Builder();
    buildCylinder(0, -0.158, -0.012, 0.03, 18, clasp);                                   // swivel barrel
    const loop = catmullClosed([[0, -0.15, 0], [0.058, -0.2, 0], [0.118, -0.33, 0], [0.138, -0.47, 0], [0.09, -0.6, 0], [0, -0.645, 0], [-0.09, -0.6, 0], [-0.138, -0.47, 0], [-0.118, -0.33, 0], [-0.058, -0.2, 0]], 9);
    buildTube(loop, true, 0.027, 12, [0, 0, 1], clasp);                                    // snap-hook loop
    buildEllipsoid(-0.128, -0.4, 0, 0.026, 0.07, 0.024, clasp);                            // trigger
    meshes.clasp = vbo(clasp);
    const ring = new Builder();
    const ringPath = []; for (let i = 0; i < 40; i++) { const a = TAU * i / 40; ringPath.push([0, HOLE_Y + 0.075 + Math.cos(a - PI / 2) * 0.075 + 0.0, Math.sin(a - PI / 2) * 0.075]); }
    buildTube(ringPath, true, 0.0165, 10, [1, 0, 0], ring);                                // jump ring through the hole
    meshes.ring = vbo(ring);
    const crimp = new Builder();
    buildBox(0, 0.075, 0, 0.27, 0.15, 0.05, crimp);
    const eye = []; for (let i = 0; i < 24; i++) { const a = TAU * i / 24; eye.push([Math.cos(a) * 0.04, Math.sin(a) * 0.04 - 0.004, 0]); }
    buildTube(eye, true, 0.011, 8, [0, 0, 1], crimp);
    meshes.crimp = vbo(crimp);

    // dynamic ribbons
    ribbonVerts = 2 * SEG * 6;                       // two strands, SEG quads (SEG+1 points), 6 verts each
    ribbonBuf = new Float32Array(ribbonVerts * 11);
    ribbonVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ribbonVBO);
    gl.bufferData(gl.ARRAY_BUFFER, ribbonBuf.byteLength, gl.DYNAMIC_DRAW);

    uploadTextures();
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0, 0, 0, 0);
  }

  function bindAttribs(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const S = 44;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, S, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, S, 32);
  }

  function fillRibbons() {
    let o = 0;
    const period = 1.6;                              // texture repeat along the strap, in world units
    const put = (p, n, u, v, t) => { const a = ribbonBuf; a[o++] = p[0]; a[o++] = p[1]; a[o++] = p[2]; a[o++] = n[0]; a[o++] = n[1]; a[o++] = n[2]; a[o++] = u; a[o++] = v; a[o++] = t[0]; a[o++] = t[1]; a[o++] = t[2]; };
    for (let s = 0; s < 2; s++) {
      const pts = []; for (let i = 0; i < SEG; i++) pts.push(getP(s * SEG + i)); pts.push(getP(iJ));
      const L = [], R = [], Tn = [], Nn = [], Vv = []; let dist = s * 0.37;
      for (let i = 0; i <= SEG; i++) {
        const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, SEG)];
        const t = v3.norm(v3.sub(b, a));
        let sd = v3.norm(v3.cross(t, [0, 0, 1]));
        const n = v3.norm(v3.cross(sd, t));
        L.push(v3.sub(pts[i], v3.mul(sd, STRAP_W / 2))); R.push(v3.add(pts[i], v3.mul(sd, STRAP_W / 2)));
        Tn.push(t); Nn.push(n);
        if (i > 0) dist += v3.len(v3.sub(pts[i], pts[i - 1]));
        Vv.push(dist / period);
      }
      for (let i = 0; i < SEG; i++) {
        put(L[i], Nn[i], 0, Vv[i], Tn[i]); put(R[i], Nn[i], 1, Vv[i], Tn[i]); put(L[i + 1], Nn[i + 1], 0, Vv[i + 1], Tn[i + 1]);
        put(R[i], Nn[i], 1, Vv[i], Tn[i]); put(R[i + 1], Nn[i + 1], 1, Vv[i + 1], Tn[i + 1]); put(L[i + 1], Nn[i + 1], 0, Vv[i + 1], Tn[i + 1]);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbonVBO);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ribbonBuf);
  }

  let VP = null;
  function setMat(id, color, texture, face) {
    gl.uniform1f(loc.uMat, id); gl.uniform3fv(loc.uColor, color || [1, 1, 1]); gl.uniform1f(loc.uFace, face === undefined ? 1 : face);
    if (texture) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1i(loc.uTex, 0); }
  }
  function render(now) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog);
    const P = m4.perspective(FOV, ASPECT, 0.5, 40);
    const V = m4.translate(0, 0, -CAM_Z);
    VP = m4.mul(P, V);
    gl.uniformMatrix4fv(loc.uVP, false, VP);
    gl.uniform3f(loc.uCam, 0, 0, CAM_Z);
    gl.uniform1f(loc.uTime, now * 0.001);
    gl.uniform1f(loc.uPress, press);
    gl.uniform1f(loc.uGlint, glint > 0 ? glint - 0.3 : 0);
    gl.disable(gl.CULL_FACE);

    // strap
    gl.uniformMatrix4fv(loc.uM, false, m4.identity());
    fillRibbons(); bindAttribs(ribbonVBO); setMat(1, null, tex.strap);
    gl.drawArrays(gl.TRIANGLES, 0, ribbonVerts);

    const steel = [0.86, 0.9, 0.97], dark = [0.34, 0.37, 0.44];
    // crimp + eyelet
    const CM = crimpFrame();
    gl.uniformMatrix4fv(loc.uM, false, CM);
    bindAttribs(meshes.crimp.b); setMat(2, dark); gl.drawArrays(gl.TRIANGLES, 0, meshes.crimp.n);

    // pendant: clasp, ring, card
    const fr = pendantFrame();
    gl.uniformMatrix4fv(loc.uM, false, fr.M);
    bindAttribs(meshes.clasp.b); setMat(2, steel); gl.drawArrays(gl.TRIANGLES, 0, meshes.clasp.n);
    bindAttribs(meshes.ring.b); setMat(2, steel); gl.drawArrays(gl.TRIANGLES, 0, meshes.ring.n);
    bindAttribs(meshes.cardFront.b); setMat(0, null, tex.front, 1); gl.drawArrays(gl.TRIANGLES, 0, meshes.cardFront.n);
    bindAttribs(meshes.cardBack.b); setMat(0, null, tex.back, 0); gl.drawArrays(gl.TRIANGLES, 0, meshes.cardBack.n);
    bindAttribs(meshes.cardSide.b); setMat(3, [0.93, 0.96, 1.0]); gl.drawArrays(gl.TRIANGLES, 0, meshes.cardSide.n);
    return fr;
  }

  /* ------------------------------------------------------------ hit proxy / interaction */
  let frameCache = null, quad = [[0, 0], [0, 0], [0, 0], [0, 0]];
  function updateHit(fr) {
    // project the card corners (and the clasp) to css pixels and fit the proxy around them
    const pts = [];
    const m = fr.M;
    const tf = (x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
    const cs = meshes.corners.map(c => { const w = tf(c[0], c[1], 0); return project(w[0], w[1], w[2]); });
    quad = cs;
    const top = tf(0, -0.1, 0); pts.push(project(top[0], top[1], top[2]));
    cs.forEach(c => pts.push(c));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    pts.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    const pad = 6;
    hit.style.transform = `translate(${(x0 - pad).toFixed(1)}px,${(y0 - pad).toFixed(1)}px)`;
    hit.style.width = Math.max(10, x1 - x0 + pad * 2).toFixed(1) + 'px';
    hit.style.height = Math.max(10, y1 - y0 + pad * 2).toFixed(1) + 'px';
  }
  function pointerWorld(e, z) { const r = stage.getBoundingClientRect(); return unproject(e.clientX - r.left, e.clientY - r.top, z); }

  let down = null;
  hit.addEventListener('pointerdown', e => {
    if (!enabled || e.button > 0) return;
    e.preventDefault();
    hit.setPointerCapture(e.pointerId);
    const w = pointerWorld(e, 0);
    const J = getP(iJ), Q = getP(iQ), f = CARD_MID / PEND_LEN;
    const C = [J[0] + (Q[0] - J[0]) * f, J[1] + (Q[1] - J[1]) * f, 0];
    down = { x: e.clientX, y: e.clientY, t: performance.now(), offx: C[0] - w[0], offy: C[1] - w[1] };
    grab = { tx: C[0], ty: C[1], tz: 0 };
    dragging = false; markUsed();
    impulse(iQ, 0, 0, -0.012);                                  // press: dent the card into the page
    hit.classList.add('is-down');
  });
  hit.addEventListener('pointermove', e => {
    if (!down) return;
    if (!dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) dragging = true;
    if (dragging) { const w = pointerWorld(e, 0); grab.tx = w[0] + down.offx; grab.ty = w[1] + down.offy; grab.tz = 0.35; }
  });
  const release = e => {
    if (!down) return;
    const wasDrag = dragging;
    down = null; grab = null; dragging = false;
    hit.classList.remove('is-down');
    if (!wasDrag) flip();
    try { hit.releasePointerCapture(e.pointerId); } catch (_) {}
  };
  hit.addEventListener('pointerup', release);
  hit.addEventListener('pointercancel', e => { down = null; grab = null; dragging = false; hit.classList.remove('is-down'); });
  hit.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hover = true; });
  hit.addEventListener('pointerleave', () => { hover = false; tilt = 0; });
  hit.addEventListener('pointermove', e => {
    if (!hover || down) return;
    const r = hit.getBoundingClientRect(); tilt = clamp(((e.clientX - r.left) / r.width - 0.5) * 0.9, -0.45, 0.45);
  });
  hit.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); markUsed(); }
    else if (e.key.startsWith('Arrow')) { e.preventDefault(); const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; impulse(iQ, d[0] * 0.05, d[1] * 0.03, 0); markUsed(); }
  });

  function flip() {
    flips++; psiT += PI; omega += (flips % 2 ? 1 : -1) * 3; glint = 0.001;
    impulse(iQ, (Math.random() - 0.5) * 0.02, 0, -0.014);
    try { navigator.vibrate && navigator.vibrate(12); } catch (_) {}
    stage.dispatchEvent(new CustomEvent('lanyard:flip', { detail: { flipped: flips % 2 === 1 } }));
  }
  function markUsed() { if (!used) { used = true; (stage.parentElement || stage).classList.add('is-used'); } }

  // sweep the pointer across the strap / card to make it swing
  addEventListener('pointermove', e => {
    if (!enabled || !running || e.pointerType === 'touch') return;
    const r = stage.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const now = performance.now(), dt = Math.max(8, now - ptr.t);
    const vx = (px - ptr.x) / dt, vy = (py - ptr.y) / dt;   // px/ms
    ptr.x = px; ptr.y = py; ptr.t = now;
    if (down || px < 0 || py < 0 || px > r.width || py > r.height) return;
    const speed = Math.hypot(vx, vy); if (speed < 0.25) return;
    const w = unproject(px, py, 0), ppu = H / VIS_H;                 // pixels per world unit
    const wvx = (vx / ppu) * 8.33, wvy = (-vy / ppu) * 8.33;          // world units per physics step
    for (let i = 0; i < NP; i++) {
      if (pinned[i]) continue;
      const p = getP(i), d = Math.hypot(p[0] - w[0], p[1] - w[1]);
      if (d < 0.5) { const fall = 1 - d / 0.5; impulse(i, wvx * fall * 0.5, wvy * fall * 0.5, -fall * 0.002 * Math.min(speed, 3)); }
    }
  }, { passive: true });

  // scrolling sways the lanyard
  addEventListener('scroll', () => {
    const dy = scrollY - lastScrollY; lastScrollY = scrollY;
    if (!enabled || !running || reduce) return;
    gust += clamp(dy, -80, 80) * 0.0012;
    impulse(iQ, 0, clamp(dy, -60, 60) * 0.00005, 0);
  }, { passive: true });

  /* ------------------------------------------------------------ loop */
  function frame(now) {
    raf = 0;
    if (!running) return;
    if (!lastT) lastT = now;
    let dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    acc += dt;
    let n = 0; while (acc >= STEP && n < 6) { stepPhys(STEP); acc -= STEP; n++; }
    if (n === 6) acc = 0;
    frameCache = render(now);
    updateHit(frameCache);
    raf = requestAnimationFrame(frame);
  }
  function start() { if (running || !inited || !enabled || !visible || document.hidden) return; running = true; lastT = 0; acc = 0; raf = requestAnimationFrame(frame); }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }

  function size() {
    const r = stage.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    DPR = Math.min(window.devicePixelRatio || 1, 2); ASPECT = W / H;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  }

  function init() {
    if (inited) return;
    try { size(); initGL(); } catch (err) {
      console.warn('3D lanyard unavailable:', err.message);
      stage.classList.add('is-unsupported'); BA.lanyardSupported = false; document.documentElement.classList.add('no-webgl');
      stage.dispatchEvent(new CustomEvent('lanyard:unsupported')); return;
    }
    BA.lanyardSupported = true; inited = true;
    resetPose(reduce);                                           // reduced motion: start already hanging
    if (document.fonts && document.fonts.load) {                 // redraw the textures once the web fonts are in
      Promise.race([Promise.all([document.fonts.load('italic 800 40px "Barlow Condensed"'), document.fonts.load('500 20px "IBM Plex Mono"'), document.fonts.load('700 20px "Zen Maru Gothic"')]), new Promise(r => setTimeout(r, 3500))])
        .then(() => { if (gl) uploadTextures(); }).catch(() => {});
    }
    start();
  }

  new ResizeObserver(() => { if (inited) size(); }).observe(stage);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && enabled) {
      if (!inited) init();
      if (inited && !dropped) { dropped = true; resetPose(reduce); }
      start();
    } else stop();
  }, { threshold: 0.18 }).observe(stage);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());

  BA.lanyard = {
    setEnabled(on) {
      enabled = !!on;
      if (!enabled) { stop(); return; }
      if (inited) { dropped = true; resetPose(reduce); }          // re-play the drop when switched back on
      requestAnimationFrame(() => { size(); start(); });
    },
    flip, markUsed,
    debug() { return { enabled, inited, running, visible, dropped, psi, flips, J: getP(iJ), Q: getP(iQ), W, H, quad, hit: hit.getBoundingClientRect().toJSON() }; },
    poke(dx, dy, dz) { impulse(iQ, dx, dy, dz); },
  };
})();
