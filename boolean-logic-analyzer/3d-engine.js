/* ==========================================================================
   3d-engine.js  -  3D Logic Studio: small dependency-free 3D renderer
   Real 3D geometry (points in x/y/z), a perspective camera you can orbit and
   zoom, face culling, simple lighting and depth sorting. It draws with the
   2D canvas (no WebGL, no downloads). If the canvas is not available, or the
   user asks for it, the very same scene is drawn as a flat SVG instead.
   The maths part (prepare / svg) has no DOM and is tested in Node; the
   viewer part owns the canvas, events and the animation loop and can be
   disposed completely.
   ========================================================================== */
(function (root) {
  'use strict';

  /* counters used by the tests to prove nothing is left behind after closing */
  const stats = { viewers: 0, listeners: 0, raf: 0, observers: 0 };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rgb = (c, k) => { k = k == null ? 1 : k; return 'rgb(' + Math.round(clamp(c[0] * k, 0, 255)) + ',' + Math.round(clamp(c[1] * k, 0, 255)) + ',' + Math.round(clamp(c[2] * k, 0, 255)) + ')'; };
  const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- camera ---------------- */
  function makeCamera(o) { return Object.assign({ yaw: -0.55, pitch: 0.32, dist: 16, target: [0, 0, 0], fov: 0.9 }, o || {}); }
  function rot(cam, p) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x = p[0] * cy + p[2] * sy, z = -p[0] * sy + p[2] * cy, y = p[1];
    return [x, y * cp - z * sp, y * sp + z * cp];
  }
  function fitDistance(cam, radius, W, H) {
    return radius * H / (Math.tan(cam.fov / 2) * Math.min(W, H) * 0.9);
  }
  /* world point -> screen {x,y,d,k}; null when behind the camera */
  function project(cam, p, W, H) {
    const q = rot(cam, [p[0] - cam.target[0], p[1] - cam.target[1], p[2] - cam.target[2]]);
    const d = cam.dist - q[2];
    if (d < 0.3) return null;
    const f = (H / 2) / Math.tan(cam.fov / 2), k = f / d;
    return { x: W / 2 + q[0] * k, y: H / 2 - q[1] * k, d, k, q };
  }

  /* ---------------- palette ---------------- */
  function palette(dark) {
    return dark
      ? { dark: true, body: hex('#2a4a78'), edge: 'rgba(160,225,255,0.75)', hi: hex('#3ad6f0'), hiText: '#5ff0c8', lo: hex('#4a5d80'), warn: hex('#ffb454'),
          wireLo: hex('#3b4f75'), grid: 'rgba(90,150,210,0.22)', text: '#e6eefb', halo: 'rgba(6,11,26,0.85)', metal: hex('#7f93b8') }
      : { dark: false, body: hex('#8db8e6'), edge: 'rgba(10,60,110,0.7)', hi: hex('#0ea5c4'), hiText: '#047a63', lo: hex('#8795ab'), warn: hex('#d98a1e'),
          wireLo: hex('#a2b0c6'), grid: 'rgba(40,90,150,0.2)', text: '#0d1f3c', halo: 'rgba(255,255,255,0.9)', metal: hex('#6f87aa') };
  }

  /* ---------------- scene items ----------------
     {k:'f', pts:[[x,y,z]..], fill:[r,g,b], stroke?, lw?, emit?, glow?, cull?}   a flat face
     {k:'s', c:[x,y,z], r, color:[r,g,b], glow?, id?}                           a sphere
     {k:'l', a:[..], b:[..], w, color, glow?}                                   a thick line segment
     {k:'t', p:[..], str, color, size, id?}                                     a text label that always faces the viewer
     {k:'h', c:[..], r, id}                                                     an invisible click target                      */
  function newell(pts) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  const LIGHT = (() => { const v = [0.35, 0.75, 0.55]; const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();

  /* project every item and return depth-sorted draw commands (far first) plus click targets */
  function prepare(items, cam, W, H, pal) {
    const cmds = [], hits = [];
    for (const it of items) {
      if (it.k === 'f') {
        const pr = it.pts.map((p) => project(cam, p, W, H));
        if (pr.some((p) => !p)) continue;
        const qs = pr.map((p) => p.q);
        const n = newell(qs);
        const cx = qs.reduce((s, q) => s + q[0], 0) / qs.length, cy = qs.reduce((s, q) => s + q[1], 0) / qs.length, cz = qs.reduce((s, q) => s + q[2], 0) / qs.length;
        const facing = n[0] * (0 - cx) + n[1] * (0 - cy) + n[2] * (cam.dist - cz);
        if (it.cull !== false && facing <= 0) continue;
        const lam = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
        const shade = it.emit ? 1 : 0.5 + 0.55 * lam;
        cmds.push({ k: 'f', d: pr.reduce((s, p) => s + p.d, 0) / pr.length + (it.bias || 0), pts: pr.map((p) => [p.x, p.y]),
          fill: rgb(it.fill, shade), stroke: it.stroke || null, lw: it.lw || 1, glow: it.glow || null, alpha: it.alpha == null ? 1 : it.alpha });
      } else if (it.k === 's') {
        const p = project(cam, it.c, W, H); if (!p) continue;
        cmds.push({ k: 's', d: p.d, x: p.x, y: p.y, r: Math.max(1.5, it.r * p.k), color: it.color, glow: it.glow || null });
        if (it.id) hits.push({ id: it.id, x: p.x, y: p.y, r: Math.max(14, it.r * p.k * 1.4) });
      } else if (it.k === 'l') {
        const a = project(cam, it.a, W, H), b = project(cam, it.b, W, H); if (!a || !b) continue;
        cmds.push({ k: 'l', d: (a.d + b.d) / 2 + (it.bias || 0), x1: a.x, y1: a.y, x2: b.x, y2: b.y, w: Math.max(1, it.w * (a.k + b.k) / 2), color: it.color, glow: it.glow || null, alpha: it.alpha == null ? 1 : it.alpha, grid: !!it.gridColor });
      } else if (it.k === 't') {
        const p = project(cam, it.p, W, H); if (!p) continue;
        cmds.push({ k: 't', d: p.d - 1.2, x: p.x, y: p.y, str: it.str, color: it.color || (pal && pal.text) || '#fff', size: clamp(it.size * p.k, 11, 24), halo: it.halo !== false });
        if (it.id) hits.push({ id: it.id, x: p.x, y: p.y, r: 18 });
      } else if (it.k === 'h') {
        const p = project(cam, it.c, W, H); if (!p) continue;
        hits.push({ id: it.id, x: p.x, y: p.y, r: Math.max(14, it.r * p.k) });
      }
    }
    cmds.sort((a, b) => b.d - a.d);
    /* labels are drawn after all shapes so a gate or wire never hides them */
    const shapes = cmds.filter((c) => c.k !== 't'), texts = cmds.filter((c) => c.k === 't');
    return { cmds: shapes.concat(texts), hits };
  }

  /* bounding box of the real content (floor grid excluded) */
  function sceneBounds(items) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const add = (p, pad) => { for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a] - pad); hi[a] = Math.max(hi[a], p[a] + pad); } };
    for (const it of items) {
      if (it.gridColor) continue;
      if (it.k === 'f') it.pts.forEach((p) => add(p, 0));
      else if (it.k === 's') add(it.c, it.r);
      else if (it.k === 'l') { add(it.a, it.w); add(it.b, it.w); }
      else if (it.k === 't') add(it.p, Math.max(0.9, it.size * (String(it.str).length * 0.42 + 0.3)));
    }
    if (lo[0] === Infinity) return { lo: [-1, -1, -1], hi: [1, 1, 1] };
    return { lo, hi };
  }
  /* smallest camera distance at which the whole box is inside the view (with a margin) for the given angles */
  function fitDistanceBox(cam, box, W, H, margin) {
    margin = margin || 0.9;
    const c = [(box.lo[0] + box.hi[0]) / 2, (box.lo[1] + box.hi[1]) / 2, (box.lo[2] + box.hi[2]) / 2];
    const corners = [];
    for (let i = 0; i < 8; i++) corners.push(rot(cam, [(i & 1 ? box.hi[0] : box.lo[0]) - c[0], (i & 2 ? box.hi[1] : box.lo[1]) - c[1], (i & 4 ? box.hi[2] : box.lo[2]) - c[2]]));
    const f = (H / 2) / Math.tan(cam.fov / 2);
    const fits = (d) => corners.every((q) => { const dd = d - q[2]; return dd > 0.3 && Math.abs(q[0]) * f / dd <= W / 2 * margin && Math.abs(q[1]) * f / dd <= H / 2 * margin; });
    let lo = 0.5, hi = 800;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    return { dist: hi, center: c };
  }

  /* pick the nearest click target to a screen point */
  function hitTest(prep, x, y) {
    let best = null, bd = Infinity;
    for (const h of prep.hits) {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d <= h.r && d < bd) { bd = d; best = h; }
    }
    return best ? best.id : null;
  }

  function drawCanvas(ctx, prep, W, H, pal) {
    ctx.clearRect(0, 0, W, H);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const c of prep.cmds) {
      if (c.k === 'f') {
        ctx.globalAlpha = c.alpha;
        ctx.beginPath(); c.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
        ctx.fillStyle = c.fill;
        ctx.fill();
        if (c.stroke) { ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lw; ctx.stroke(); }
        ctx.globalAlpha = 1;
      } else if (c.k === 's') {
        const g = ctx.createRadialGradient(c.x - c.r * 0.35, c.y - c.r * 0.35, c.r * 0.1, c.x, c.y, c.r);
        g.addColorStop(0, rgb(c.color, 1.5)); g.addColorStop(1, rgb(c.color, 0.7));
        if (c.glow) { ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(c.x, c.y, c.r * 1.8, 0, 6.2832); ctx.fillStyle = c.glow; ctx.fill(); ctx.globalAlpha = 1; }
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 6.2832); ctx.fillStyle = g; ctx.fill();
      } else if (c.k === 'l') {
        ctx.globalAlpha = c.alpha;
        if (c.glow) { ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x2, c.y2); ctx.strokeStyle = c.glow; ctx.lineWidth = c.w * 2.4; ctx.stroke(); ctx.globalAlpha = c.alpha; }
        ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x2, c.y2);
        ctx.strokeStyle = rgb(c.color); ctx.lineWidth = c.w; ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (c.k === 't') {
        ctx.font = '700 ' + c.size.toFixed(1) + 'px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (c.halo) { ctx.lineWidth = 5; ctx.strokeStyle = pal.halo; ctx.strokeText(c.str, c.x, c.y); }
        ctx.fillStyle = c.color; ctx.fillText(c.str, c.x, c.y);
      }
    }
  }

  const f1 = (n) => n.toFixed(1);
  function toSVG(prep, W, H, pal) {
    const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%" role="img" focusable="false">'];
    for (const c of prep.cmds) {
      if (c.k === 'f') {
        out.push('<polygon points="' + c.pts.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' ') + '" fill="' + c.fill + '"' + (c.stroke ? ' stroke="' + c.stroke + '" stroke-width="' + c.lw + '"' : '') + (c.alpha < 1 ? ' opacity="' + c.alpha + '"' : '') + ' stroke-linejoin="round"/>');
      } else if (c.k === 's') {
        if (c.glow) out.push('<circle cx="' + f1(c.x) + '" cy="' + f1(c.y) + '" r="' + f1(c.r * 1.7) + '" fill="' + c.glow + '" opacity="0.28"/>');
        out.push('<circle cx="' + f1(c.x) + '" cy="' + f1(c.y) + '" r="' + f1(c.r) + '" fill="' + rgb(c.color) + '"/>');
      } else if (c.k === 'l') {
        if (c.glow) out.push('<line x1="' + f1(c.x1) + '" y1="' + f1(c.y1) + '" x2="' + f1(c.x2) + '" y2="' + f1(c.y2) + '" stroke="' + c.glow + '" stroke-width="' + f1(c.w * 2.4) + '" opacity="0.25" stroke-linecap="round"/>');
        out.push('<line x1="' + f1(c.x1) + '" y1="' + f1(c.y1) + '" x2="' + f1(c.x2) + '" y2="' + f1(c.y2) + '" stroke="' + rgb(c.color) + '" stroke-width="' + f1(c.w) + '" stroke-linecap="round"' + (c.alpha < 1 ? ' opacity="' + c.alpha + '"' : '') + '/>');
      } else if (c.k === 't') {
        out.push('<text x="' + f1(c.x) + '" y="' + f1(c.y) + '" font-size="' + f1(c.size) + '" font-family="JetBrains Mono, monospace" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="' + c.color + '"' + (c.halo ? ' stroke="' + pal.halo + '" stroke-width="3" paint-order="stroke"' : '') + '>' + esc(c.str) + '</text>');
      }
    }
    out.push('</svg>');
    return out.join('');
  }

  /* ---------------- geometry helpers ---------------- */
  const signedArea = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const ccw = (pts) => (signedArea(pts) < 0 ? pts.slice().reverse() : pts);
  const add3 = (p, o) => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];

  /* a 2D outline (x,y) pushed along z from z0 to z1 (z1 > z0), moved by `at` */
  function extrude(outline, z0, z1, style, at) {
    const o = ccw(outline), at3 = at || [0, 0, 0], faces = [];
    const P = (p, z) => add3([p[0], p[1], z], at3);
    faces.push(Object.assign({ k: 'f', pts: o.map((p) => P(p, z1)) }, style));
    faces.push(Object.assign({ k: 'f', pts: o.slice().reverse().map((p) => P(p, z0)) }, style));
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length];
      faces.push(Object.assign({ k: 'f', pts: [P(a, z0), P(b, z0), P(b, z1), P(a, z1)] }, style));
    }
    return faces;
  }
  const circle = (cx, cy, r, n) => { const p = []; for (let i = 0; i < (n || 20); i++) { const a = (i / (n || 20)) * 6.2832; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return p; };
  const box = (cx, cy, cz, w, h, d, style) => extrude([[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]], cz - d / 2, cz + d / 2, style);

  function floorGrid(y, half, step, color, halfZ) {
    const items = [], hz = halfZ || half;
    for (let v = -half; v <= half + 0.001; v += step) items.push({ k: 'l', a: [v, y, -hz], b: [v, y, hz], w: 0.02, color: [0, 0, 0], alpha: 0, bias: 50, gridColor: color || 1 });
    for (let v = -hz; v <= hz + 0.001; v += step) items.push({ k: 'l', a: [-half, y, v], b: [half, y, v], w: 0.02, color: [0, 0, 0], alpha: 0, bias: 50, gridColor: color || 1 });
    return items;
  }

  /* ---------------- viewer (canvas + events + animation loop) ---------------- */
  /* opts: canvas, getScene(timeSeconds) -> {items, radius, target?, animated?}, onHit(id), force2d, cam, autoRotate, label */
  function createViewer(opts) {
    const canvas = opts.canvas, wrap = canvas.parentNode;
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const st = { cam: makeCamera(opts.cam), zoom: 1, W: 0, H: 0, dirty: true, disposed: false, raf: 0, last: 0, auto: !!opts.autoRotate, reduced: !!(mq && mq.matches), mode: '3d', lastSceneRadius: 8, svgLast: 0, lastPrep: null };
    const offs = [];
    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); stats.listeners++; offs.push(() => { t.removeEventListener(ev, fn, o); stats.listeners--; }); };
    stats.viewers++;

    let ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
    let svgBox = null;
    function setMode(force2d) {
      const want2d = !!force2d || !ctx;
      st.mode = want2d ? '2d' : '3d';
      if (want2d) {
        if (!svgBox) { svgBox = document.createElement('div'); svgBox.className = 's3-svgbox'; svgBox.setAttribute('aria-hidden', 'true'); wrap.insertBefore(svgBox, canvas); }
        canvas.style.visibility = 'hidden';
        svgBox.hidden = false;
      } else {
        canvas.style.visibility = '';
        if (svgBox) svgBox.hidden = true;
      }
      st.dirty = true; request();
      if (opts.onMode) opts.onMode(st.mode, !ctx);
    }

    function size() {
      const r = wrap.getBoundingClientRect();
      const W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height));
      if (W === st.W && H === st.H) return;
      st.W = W; st.H = H;
      const dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      st.dirty = true;
    }

    function render(t) {
      size();
      if (!st.W || !st.H) return;
      const scene = opts.getScene(st.reduced ? 0 : t) || { items: [], radius: 8 };
      st.lastSceneRadius = scene.radius || 8;
      const cam = st.cam;
      let useCam = cam;
      if (st.mode === '2d') useCam = Object.assign({}, cam, { yaw: 0, pitch: 0 });
      const box = scene.bounds || sceneBounds(scene.items);
      const def = makeCamera(opts.cam), ref = st.mode === '2d' ? { yaw: 0, pitch: 0, fov: cam.fov } : { yaw: def.yaw, pitch: def.pitch, fov: cam.fov };
      const fit = fitDistanceBox(ref, box, st.W, st.H, 0.93);
      cam.target = fit.center; useCam.target = fit.center;
      useCam.dist = fit.dist * st.zoom;
      cam.dist = useCam.dist;
      const pal = palette(document.documentElement.getAttribute('data-theme') !== 'light');
      const items = scene.items.map((it) => (it.gridColor ? Object.assign({}, it, { color: [0, 0, 0] }) : it));
      const prep = prepare(items, useCam, st.W, st.H, pal);
      // grid lines carry their own colour
      prep.cmds.forEach((c) => { if (c.k === 'l' && c.alpha === 0) { c.alpha = 1; c.color = pal.dark ? [60, 100, 150] : [150, 175, 205]; c.w = 1; } });
      st.lastPrep = prep;
      if (st.mode === '3d') drawCanvas(ctx, prep, st.W, st.H, pal);
      else if (svgBox) svgBox.innerHTML = toSVG(prep, st.W, st.H, pal);
      st.animated = !!scene.animated;
    }

    function request() {
      if (st.disposed || st.raf) return;
      st.raf = requestAnimationFrame(frame); stats.raf++;
    }
    function frame(ts) {
      st.raf = 0; stats.raf--;
      if (st.disposed) return;
      if (!document.hidden) {
        const dt = st.last ? Math.min(0.1, (ts - st.last) / 1000) : 0;
        st.last = ts;
        const motion = !st.reduced;
        if (st.auto && motion && st.mode === '3d') { st.cam.yaw += dt * 0.35; st.dirty = true; }
        const svgDue = st.mode === '3d' || ts - st.svgLast > 120;
        if ((st.dirty || (motion && st.animated)) && svgDue) { st.svgLast = ts; render(ts / 1000); st.dirty = false; }
        if (motion && (st.animated || st.auto)) request();
      } else {
        st.last = 0;
      }
    }

    /* ---- input ---- */
    const ptrs = new Map();
    let moved = 0, downAt = 0, pinch = 0;
    on(canvas, 'pointerdown', (e) => {
      if (st.mode !== '3d') return;
      try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* not critical */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) { moved = 0; downAt = Date.now(); }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    on(canvas, 'pointermove', (e) => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 5) { st.cam.yaw += dx * 0.009; st.cam.pitch = clamp(st.cam.pitch + dy * 0.009, -1.25, 1.35); st.dirty = true; request(); }
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) { st.zoom = clamp(st.zoom * (pinch / d), 0.35, 2.2); st.dirty = true; request(); }
        pinch = d; moved = 99;
      }
    });
    const up = (e) => {
      const had = ptrs.has(e.pointerId);
      ptrs.delete(e.pointerId);
      if (had && ptrs.size === 0 && moved <= 5 && Date.now() - downAt < 600 && opts.onHit && st.lastPrep) {
        const r = canvas.getBoundingClientRect();
        const id = hitTest(st.lastPrep, e.clientX - r.left, e.clientY - r.top);
        if (id) opts.onHit(id);
      }
      pinch = 0;
    };
    on(canvas, 'pointerup', up);
    on(canvas, 'pointercancel', (e) => { ptrs.delete(e.pointerId); pinch = 0; });
    on(canvas, 'wheel', (e) => {
      if (st.mode !== '3d') return;
      e.preventDefault();
      st.zoom = clamp(st.zoom * Math.exp(e.deltaY * 0.0012), 0.35, 2.2); st.dirty = true; request();
    }, { passive: false });
    on(canvas, 'keydown', (e) => {
      const K = e.key; let used = true;
      if (K === 'ArrowLeft') st.cam.yaw -= 0.12;
      else if (K === 'ArrowRight') st.cam.yaw += 0.12;
      else if (K === 'ArrowUp') st.cam.pitch = clamp(st.cam.pitch - 0.1, -1.25, 1.35);
      else if (K === 'ArrowDown') st.cam.pitch = clamp(st.cam.pitch + 0.1, -1.25, 1.35);
      else if (K === '+' || K === '=') st.zoom = clamp(st.zoom / 1.12, 0.35, 2.2);
      else if (K === '-' || K === '_') st.zoom = clamp(st.zoom * 1.12, 0.35, 2.2);
      else if (K === '0' || K === 'Home') API_V.reset();
      else used = false;
      if (used) { e.preventDefault(); st.dirty = true; request(); }
    });
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => { st.dirty = true; request(); });
      ro.observe(wrap); stats.observers++;
      offs.push(() => { ro.disconnect(); stats.observers--; });
    } else on(window, 'resize', () => { st.dirty = true; request(); });
    if (mq) {
      const fn = () => { st.reduced = mq.matches; if (st.reduced) st.auto = false; st.dirty = true; request(); };
      if (mq.addEventListener) { mq.addEventListener('change', fn); stats.listeners++; offs.push(() => { mq.removeEventListener('change', fn); stats.listeners--; }); }
    }
    on(document, 'visibilitychange', () => { if (!document.hidden) { st.dirty = true; request(); } });
    const mo = new MutationObserver(() => { st.dirty = true; request(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); stats.observers++;
    offs.push(() => { mo.disconnect(); stats.observers--; });

    const API_V = {
      invalidate() { st.dirty = true; request(); },
      reset() { const d = makeCamera(opts.cam); st.cam.yaw = d.yaw; st.cam.pitch = d.pitch; st.zoom = 1; st.dirty = true; request(); },
      zoomBy(f) { st.zoom = clamp(st.zoom * f, 0.35, 2.2); st.dirty = true; request(); },
      rotateBy(dy, dp) { st.cam.yaw += dy; st.cam.pitch = clamp(st.cam.pitch + dp, -1.25, 1.35); st.dirty = true; request(); },
      toggleAuto() { st.auto = !st.auto && !st.reduced; st.dirty = true; request(); return st.auto; },
      setForce2d(b) { setMode(b); },
      get mode() { return st.mode; },
      get state() { return { yaw: st.cam.yaw, pitch: st.cam.pitch, zoom: st.zoom, auto: st.auto, reduced: st.reduced, mode: st.mode, canvasOk: !!ctx }; },
      get lastPrep() { return st.lastPrep; },
      dispose() {
        if (st.disposed) return;
        st.disposed = true;
        if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; stats.raf--; }
        offs.splice(0).forEach((f) => f());
        ptrs.clear();
        if (svgBox) { svgBox.remove(); svgBox = null; }
        canvas.width = 1; canvas.height = 1;          // release the backing bitmap
        ctx = null; st.lastPrep = null; opts.getScene = null; opts.onHit = null;
        stats.viewers--;
      },
    };
    setMode(!!opts.force2d);
    request();
    return API_V;
  }

  const API = { stats, makeCamera, project, rot, prepare, hitTest, drawCanvas, toSVG, palette, newell, extrude, box, circle, floorGrid, signedArea, ccw, fitDistance, fitDistanceBox, sceneBounds, createViewer, mix, rgb, hex, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.BLA_3D_ENGINE = API;
})(typeof window !== 'undefined' ? window : globalThis);
