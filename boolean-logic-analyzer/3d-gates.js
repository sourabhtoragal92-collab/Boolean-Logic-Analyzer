/* ==========================================================================
   3d-gates.js  -  3D Logic Studio: gate models and scenes (no DOM)
   Builds the 3D parts for the seven gates, the circuit workspace and the
   signal pulses. Output is a plain list of items for 3d-engine.js.
   ========================================================================== */
(function (root) {
  'use strict';
  const E = typeof module !== 'undefined' && module.exports ? require('./3d-engine.js') : root.BLA_3D_ENGINE;
  const L = typeof module !== 'undefined' && module.exports ? require('./3d-logic.js') : root.BLA_3D_LOGIC;

  const BUBBLE_R = 0.3, HALF_W = 2, TERM_X = 3.4;
  const INVERTED = { NOT: 1, NAND: 1, NOR: 1, XNOR: 1 };

  const gateHeight = (type, n) => (type === 'NOT' ? 2.4 : n <= 4 ? 3 : 0.8 * n + 0.6);
  const pinStep = (n) => (n <= 2 ? 1.2 : n <= 4 ? 2.4 / (n - 1) : 0.8);
  const pinY = (n, i) => (n === 1 ? 0 : ((n - 1) / 2 - i) * pinStep(n));

  function quad(p0, c, p1, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); }
    return pts;
  }

  /* Outline of the gate body (x from -2), plus where the back and nose are. Gate is centred on (0,0). */
  function shape(type, n) {
    const h = gateHeight(type, n), hh = h / 2, inv = !!INVERTED[type];
    const bodyR = inv ? HALF_W - 2 * BUBBLE_R : HALF_W;       // x of the nose of the body
    const out = { h, hh, bodyR, bubble: inv ? { cx: bodyR + BUBBLE_R, cy: 0, r: BUBBLE_R } : null, extra: null, backX: () => -HALF_W, noseX: HALF_W };
    if (type === 'NOT') {
      out.pts = [[-HALF_W, hh], [bodyR, 0], [-HALF_W, -hh]];
    } else if (type === 'AND' || type === 'NAND') {
      const rx = Math.min(hh, (bodyR + HALF_W) * 0.6), flat = bodyR - rx, pts = [[-HALF_W, hh], [flat, hh]];
      for (let i = 1; i < 16; i++) { const a = Math.PI / 2 - (i / 16) * Math.PI; pts.push([flat + rx * Math.cos(a), hh * Math.sin(a)]); }
      pts.push([flat, -hh], [-HALF_W, -hh]);
      out.pts = pts;
    } else {                                                  // OR, NOR, XOR, XNOR
      const x0 = (type === 'XOR' || type === 'XNOR') ? -HALF_W + 0.32 : -HALF_W;
      const top = quad([x0, hh], [x0 + (bodyR - x0) * 0.55, hh], [bodyR, 0], 14);
      const bot = quad([bodyR, 0], [x0 + (bodyR - x0) * 0.55, -hh], [x0, -hh], 14).slice(1);
      const back = quad([x0, -hh], [x0 + 1.2, 0], [x0, hh], 14).slice(1, -1);
      out.pts = top.concat(bot, back);
      out.backX = (y) => { const t = (y / hh + 1) / 2; return x0 + 2.4 * t * (1 - t); };
      if (type === 'XOR' || type === 'XNOR') {
        const bx = -HALF_W, c1 = quad([bx, -hh], [bx + 1.2, 0], [bx, hh], 14);
        out.extra = c1.concat(c1.slice().reverse().map((p) => [p[0] - 0.17, p[1]]));
        out.backX = (y) => { const t = (y / hh + 1) / 2; return bx + 2.4 * t * (1 - t) - 0.17; };
      }
    }
    return out;
  }

  /* pin positions in the gate's local frame */
  function pins(type, n) {
    const s = shape(type, n), ins = [];
    for (let i = 0; i < n; i++) { const y = pinY(n, i); ins.push({ x: -TERM_X, y, stubTo: s.backX(y) }); }
    return { ins, out: { x: TERM_X, y: 0, from: HALF_W }, shape: s };
  }

  /* ---------- colours for a signal ---------- */
  const sigColor = (pal, v) => (v ? pal.hi : pal.wireLo);
  const glowOf = (pal, v) => (v ? 'rgb(' + pal.hi.map(Math.round).join(',') + ')' : null);

  /* a stub / wire along a polyline, with optional pulses.
     pts: [[x,y,z]..]  value: bool  flowing: animate pulses  t: seconds  */
  function wire(pts, value, pal, o) {
    o = o || {};
    const items = [], w = o.w || 0.09;
    for (let i = 0; i < pts.length - 1; i++) {
      items.push({ k: 'l', a: pts[i], b: pts[i + 1], w, color: sigColor(pal, value), glow: value ? glowOf(pal, true) : null, bias: -0.3 });
    }
    if (value && o.pulses !== false) {
      let total = 0; const segs = [];
      for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]); segs.push(l); total += l; }
      const count = Math.max(1, Math.min(4, Math.round(total / 3)));
      for (let k = 0; k < count; k++) {
        const ph = o.animate ? (((o.t || 0) * 0.45 + k / count) % 1) : (k + 0.5) / count;
        let d = ph * total, i = 0;
        while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i++; }
        const f = segs[i] ? d / segs[i] : 0;
        const p = [0, 1, 2].map((a) => pts[i][a] + (pts[i + 1][a] - pts[i][a]) * f);
        items.push({ k: 's', c: p, r: 0.17, color: pal.dark ? [220, 255, 255] : [255, 255, 255], glow: glowOf(pal, true) });
      }
    }
    return items;
  }

  /* One gate. o: { at:[x,y,z], ins:[bool], out:bool, open:[bool], pal, t, animate, labels:'ab'|'node', selected, id, nameLabel } */
  function gateItems(type, n, o) {
    const pal = o.pal, at = o.at || [0, 0, 0], p = pins(type, n), s = p.shape, items = [];
    const depth = 1.1, z0 = -depth / 2, z1 = depth / 2;
    const hot = !!o.out;
    const base = E.mix(pal.body, pal.hi, hot ? 0.38 : 0);
    const style = { fill: base, stroke: pal.edge, lw: 1.1, glow: hot ? glowOf(pal, true) : null };
    E.extrude(s.pts, z0, z1, style, at).forEach((f) => items.push(f));
    if (s.bubble) E.extrude(E.circle(s.bubble.cx, 0, s.bubble.r, 20), -0.3, 0.3, { fill: E.mix(pal.body, pal.hi, hot ? 0.55 : 0.15), stroke: pal.edge, lw: 1 }, at).forEach((f) => items.push(f));
    if (s.extra) E.extrude(s.extra, -0.3, 0.3, { fill: pal.metal, stroke: pal.edge, lw: 1 }, at).forEach((f) => items.push(f));
    const P = (x, y, z) => [at[0] + x, at[1] + y, at[2] + (z || 0)];
    p.ins.forEach((pin, i) => {
      const v = !!(o.ins && o.ins[i]), open = !!(o.open && o.open[i]);
      const col = open ? pal.warn : sigColor(pal, v);
      items.push(...wire([P(pin.x, pin.y), P(pin.stubTo, pin.y)], v && !open, pal, { animate: o.animate, t: o.t, w: 0.08 }));
      items.push({ k: 's', c: P(pin.x, pin.y), r: open ? 0.28 : 0.26, color: col, glow: v && !open ? glowOf(pal, true) : null, id: o.id ? 'pin:' + o.id + ':' + i : undefined });
      if (o.pinText) items.push({ k: 't', p: P(pin.x - 0.9, pin.y), str: o.pinText[i], size: 0.62 });
      if (o.valueText) items.push({ k: 't', p: P(pin.x, pin.y + 0.62), str: open ? '?' : (v ? '1' : '0'), size: 0.5, color: open ? 'rgb(' + pal.warn.join(',') + ')' : (v ? pal.hiText : pal.text) });
    });
    const outEnd = s.bubble ? s.bubble.cx + s.bubble.r : HALF_W;
    items.push(...wire([P(outEnd, 0), P(TERM_X, 0)], hot, pal, { animate: o.animate, t: o.t, w: 0.08 }));
    items.push({ k: 's', c: P(TERM_X, 0), r: 0.28, color: sigColor(pal, hot), glow: hot ? glowOf(pal, true) : null });
    if (o.outText) items.push({ k: 't', p: P(TERM_X + 0.95, 0), str: o.outText, size: 0.62 });
    if (o.valueText) items.push({ k: 't', p: P(TERM_X, 0.62), str: hot ? '1' : '0', size: 0.5, color: hot ? pal.hiText : pal.text });
    if (o.nameLabel) items.push({ k: 't', p: P(0, s.hh + 0.7, 0), str: o.nameLabel, size: 0.62 });
    if (o.selected) items.push(...E.extrude(E.circle(0, 0, Math.max(2.6, s.hh + 0.6), 36).map((q) => [q[0] * 1.15, q[1]]), -0.05, 0.05, { fill: pal.hi, alpha: 0.18, cull: false, bias: 40 }, [at[0], at[1], at[2] - 0.9]).slice(0, 2));
    if (o.id) items.push({ k: 'h', c: at, r: 2.3, id: 'gate:' + o.id });
    return { items, pins: { ins: p.ins.map((q) => [at[0] + q.x, at[1] + q.y, at[2]]), out: [at[0] + TERM_X, at[1], at[2]] }, shape: s };
  }

  /* Scene for the single-gate viewer */
  function gateScene(type, inputs, pal, t, animate) {
    const n = L.arity(type), ins = inputs.slice(0, n).map(Boolean), out = L.gateFn(type, ins);
    const g = gateItems(type, n, { at: [0, 0, 0], ins, out, pal, t, animate, pinText: n === 1 ? ['A'] : ['A', 'B'], outText: 'Y', valueText: true });
    const items = E.floorGrid(-2.9, 7, 1.4).concat(g.items);
    return { items, radius: 5.0, target: [0, 0, 0], animated: !!animate && (out || ins.some(Boolean)), out };
  }

  /* Scene for the circuit workspace.
     m: model, vals: {A:true..}, nodes: map id->bool as currently shown, o: { pal, t, animate, selected, open } */
  function circuitScene(m, nodes, o) {
    const pal = o.pal, lay = L.layout(m), pos = lay.pos, items = [], val = (id) => !!nodes[id];
    let minY = 0, maxX = 0, maxY = 0, anyHot = false;
    const outPin = {};
    const openMap = {}; (o.open || []).forEach((q) => { (openMap[q.gate] = openMap[q.gate] || [])[q.pin] = true; });

    /* inputs and constants: a switch plate with a knob */
    m.inputs.concat(L.usedConsts(m)).forEach((id) => {
      const q = pos[id], v = val(id), fixed = L.isConst(id);
      items.push(...E.box(q.x, q.y, q.z, 1.7, 1.7, 0.7, { fill: E.mix(pal.body, pal.hi, v ? 0.3 : 0), stroke: pal.edge, lw: 1, glow: v ? glowOf(pal, true) : null }));
      items.push({ k: 's', c: [q.x, q.y + (v ? 0.2 : -0.2), q.z + 0.55], r: 0.38, color: sigColor(pal, v), glow: v ? glowOf(pal, true) : null, id: fixed ? undefined : 'in:' + id });
      if (!fixed) items.push({ k: 'h', c: [q.x, q.y, q.z], r: 1.3, id: 'in:' + id });
      items.push({ k: 't', p: [q.x - 1.5, q.y, q.z], str: fixed ? (v ? '1' : '0') : id, size: 0.8 });
      items.push({ k: 't', p: [q.x, q.y - 1.35, q.z], str: v ? '1' : '0', size: 0.55, color: v ? pal.hiText : pal.text });
      outPin[id] = [q.x + 0.85, q.y, q.z];
      minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y);
    });

    /* gates */
    const wiresToDraw = [];
    m.gates.forEach((g) => {
      const q = pos[g.id], n = g.ins.length;
      const insV = g.ins.map((s) => (s == null ? false : val(s)));
      const built = gateItems(g.type, n, { at: [q.x, q.y, q.z], ins: insV, out: val(g.id), open: openMap[g.id], pal, t: o.t, animate: o.animate,
        valueText: false, nameLabel: g.id + ' · ' + g.type, selected: o.selected === g.id, id: g.id });
      items.push(...built.items);
      outPin[g.id] = built.pins.out;
      g.ins.forEach((s, i) => { if (s != null) wiresToDraw.push({ from: s, to: built.pins.ins[i], v: val(s), key: g.id + i }); });
      minY = Math.min(minY, q.y - built.shape.hh); maxY = Math.max(maxY, q.y + built.shape.hh);
    });

    /* output bulb */
    const yq = pos.Y, outV = m.output == null ? false : val(m.output);
    items.push({ k: 's', c: [yq.x, yq.y, yq.z], r: 0.95, color: outV ? pal.hi : pal.wireLo, glow: outV ? glowOf(pal, true) : null, id: 'out' });
    items.push({ k: 'h', c: [yq.x, yq.y, yq.z], r: 1.2, id: 'out' });
    items.push({ k: 't', p: [yq.x, yq.y + 1.6, yq.z], str: 'Y', size: 0.85 });
    items.push({ k: 't', p: [yq.x, yq.y - 1.6, yq.z], str: m.output == null ? '?' : (outV ? '1' : '0'), size: 0.7, color: outV ? pal.hiText : pal.text });
    if (m.output != null && outPin[m.output]) wiresToDraw.push({ from: m.output, to: [yq.x - 0.95, yq.y, yq.z], v: outV, key: 'Y' });
    anyHot = Object.keys(nodes).some((k) => nodes[k]);
    maxX = yq.x;

    /* wires: out pin -> (bend) -> in pin, 3D polyline */
    wiresToDraw.forEach((w, idx) => {
      const a = outPin[w.from]; if (!a) return;
      const b = w.to, bend = a[0] + (b[0] - a[0]) * (0.38 + ((idx * 0.07) % 0.26));
      items.push(...wire([a, [bend, a[1], a[2]], [bend, b[1], b[2]], b], w.v, pal, { animate: o.animate, t: o.t, w: 0.1 }));
    });

    const floorY = minY - 3.4, halfX = maxX / 2 + 5, halfZ = 6;
    const grid = E.floorGrid(floorY, halfX, 2.4, null, halfZ).map((it) => ({ ...it, a: [it.a[0] + maxX / 2, it.a[1], it.a[2]], b: [it.b[0] + maxX / 2, it.b[1], it.b[2]] }));
    const cy = (minY + maxY) / 2;
    return { items: grid.concat(items), radius: Math.max(6, Math.hypot(maxX / 2 + 2.6, (maxY - minY) / 2 + 2.2)), target: [maxX / 2, cy, 0], animated: !!o.animate && anyHot, layout: lay };
  }

  const API = { shape, pins, gateItems, gateScene, circuitScene, wire, gateHeight, pinY, TERM_X, HALF_W, BUBBLE_R };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.BLA_3D_GATES = API;
})(typeof window !== 'undefined' ? window : globalThis);
