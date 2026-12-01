/* ==========================================================================
   3d-ui.js  -  3D Logic Studio: screen, controls and life-cycle
   Loaded only when the 3D Studio is opened (see 3d-studio.js). open() builds
   the controls and starts the viewers, close() disposes every viewer, loop,
   observer and listener so leaving the section leaves nothing running.
   ========================================================================== */
(function () {
  'use strict';
  const P2 = window.BLA_P2, E = window.BLA_3D_ENGINE, L = window.BLA_3D_LOGIC, G = window.BLA_3D_GATES;
  if (!P2 || !E || !L || !G) return;
  const h = P2.h, $ = (id) => document.getElementById(id);
  const now = () => performance.now() / 1000;
  const urlFlat = (() => { try { return new URLSearchParams(location.search).get('view2d') === '1'; } catch (e) { return false; } })();
  const REDUCED = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const palNow = () => E.palette(document.documentElement.getAttribute('data-theme') !== 'light');

  const S = { opened: false, built: false, tab: 'gates', flat: urlFlat, flow: true,
    gate: { type: 'AND', vals: [false, false] },
    model: null, cvals: {}, solverEv: null, shown: null, prop: null, selected: null, exprMsg: null, check: null, log: '', notice: '' };
  const V = { gates: null, circuit: null };
  const STEP = 0.4;   // seconds per gate level while a change travels through the circuit
  const els = {};
  let failedOnce = false;

  /* ---------- tiny helpers ---------- */
  function setText(el, t) { if (el) el.textContent = t; }
  function say(el, text, kind) { if (!el) return; el.textContent = text || ''; el.className = (el.getAttribute('data-base') || 's3-msg') + (kind ? ' ' + kind : ''); el.hidden = !text; }
  function safeScene(fn, kind) {
    return (t) => {
      try { return fn(t); } catch (err) {
        if (!failedOnce) { failedOnce = true; say($('s3Status'), 'Something went wrong while drawing the ' + kind + ' (' + (err && err.message) + '). The rest of the site is not affected. Try switching to the flat 2D view.', 'error'); }
        return { items: [], radius: 8 };
      }
    };
  }

  /* ---------- the stage: canvas + control bar ---------- */
  function makeStage(kind, label) {
    const canvas = h('canvas', { class: 's3-canvas', tabindex: '0', role: 'img', 'aria-label': label + ' Use the arrow keys to rotate, plus and minus to zoom, 0 to reset.' });
    const wrap = h('div', { class: 's3-stage' }, canvas);
    const note = h('p', { class: 's3-note', 'data-base': 's3-note', role: 'status', hidden: true });
    const btnAuto = h('button', { type: 'button', class: 'btn small', 'aria-pressed': 'false' }, 'Auto-rotate');
    const btnFlat = h('button', { type: 'button', class: 'btn small', 'aria-pressed': S.flat ? 'true' : 'false' }, 'Flat 2D view');
    const btnFlow = h('button', { type: 'button', class: 'btn small', 'aria-pressed': S.flow ? 'true' : 'false' }, 'Signal flow');
    const bar = h('div', { class: 's3-bar', role: 'group', 'aria-label': '3D view controls' },
      h('button', { type: 'button', class: 'btn small', 'data-act': 'reset' }, 'Reset view'),
      h('button', { type: 'button', class: 'btn small', 'data-act': 'in', 'aria-label': 'Zoom in' }, 'Zoom +'),
      h('button', { type: 'button', class: 'btn small', 'data-act': 'out', 'aria-label': 'Zoom out' }, 'Zoom −'),
      btnAuto, btnFlow, btnFlat);
    const hint = h('p', { class: 's3-hint' }, 'Drag to rotate · scroll or pinch to zoom · click a switch or gate to interact · keyboard: arrow keys, + / −, 0 to reset.');
    const root = h('div', { class: 's3-stagecol' }, wrap, bar, note, hint);
    const stage = { kind, root, wrap, canvas, bar, note, btnAuto, btnFlat, btnFlow };
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || !V[kind]) return;
      const v = V[kind], a = b.getAttribute('data-act');
      if (a === 'reset') v.reset(); else if (a === 'in') v.zoomBy(1 / 1.2); else if (a === 'out') v.zoomBy(1.2);
    });
    btnAuto.addEventListener('click', () => { const v = V[kind]; if (!v) return; const on = v.toggleAuto(); btnAuto.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    btnFlow.addEventListener('click', () => { S.flow = !S.flow; document.querySelectorAll('.s3-bar [aria-pressed]').forEach((b) => { if (b.textContent === 'Signal flow') b.setAttribute('aria-pressed', S.flow ? 'true' : 'false'); }); invalidateAll(); });
    btnFlat.addEventListener('click', () => {
      S.flat = !S.flat;
      document.querySelectorAll('.s3-bar [aria-pressed]').forEach((b) => { if (b.textContent === 'Flat 2D view') b.setAttribute('aria-pressed', S.flat ? 'true' : 'false'); });
      Object.keys(V).forEach((k) => V[k] && V[k].setForce2d(S.flat));
    });
    return stage;
  }
  function invalidateAll() { Object.keys(V).forEach((k) => V[k] && V[k].invalidate()); }

  function startViewer(kind) {
    stopViewer(kind);
    const st = els[kind + 'Stage'];
    try {
      V[kind] = E.createViewer({
        canvas: st.canvas, force2d: S.flat, autoRotate: false,
        cam: kind === 'gates' ? { yaw: -0.5, pitch: 0.3 } : { yaw: -0.35, pitch: 0.42 },
        getScene: safeScene(kind === 'gates' ? gateScene : circuitScene, kind === 'gates' ? 'gate' : 'circuit'),
        onHit: kind === 'circuit' ? onCircuitHit : null,
        onMode: (mode, noCanvas) => {
          say(st.note, mode === '2d' ? (noCanvas ? 'Your browser could not start the 3D drawing surface, so a flat 2D picture is shown instead. Every control still works.' : 'Flat 2D view is on. Press “Flat 2D view” again to return to 3D.') : '', 'info');
          st.btnAuto.disabled = mode === '2d';
          st.canvas.setAttribute('aria-hidden', mode === '2d' ? 'true' : 'false');
        },
      });
    } catch (err) {
      V[kind] = null;
      say(st.note, 'The 3D view could not start (' + err.message + '). You can still use every control and read the truth tables.', 'error');
    }
  }
  function stopViewer(kind) { if (V[kind]) { V[kind].dispose(); V[kind] = null; } }

  /* =====================================================================
     TAB 1 - 3D GATES
     ===================================================================== */
  function gateScene(t) {
    const g = S.gate, pal = palNow();
    return G.gateScene(g.type, g.vals, pal, t, S.flow);
  }
  function currentOut() { const n = L.arity(S.gate.type); return L.gateFn(S.gate.type, S.gate.vals.slice(0, n)); }

  function buildGatesPanel() {
    const stage = makeStage('gates', 'Interactive 3D model of a logic gate.');
    els.gatesStage = stage;
    els.gSelect = h('div', { class: 's3-gatepick', role: 'radiogroup', 'aria-label': 'Choose a logic gate' });
    L.GATES.forEach((t) => {
      const b = h('button', { type: 'button', role: 'radio', class: 'btn s3-pick', 'data-gate': t, 'aria-checked': 'false', tabindex: '-1' }, t);
      b.addEventListener('click', () => { S.gate.type = t; refreshGate(); });
      els.gSelect.appendChild(b);
    });
    els.gSelect.addEventListener('keydown', (e) => {
      const i = L.GATES.indexOf(S.gate.type);
      let j = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % L.GATES.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i + L.GATES.length - 1) % L.GATES.length;
      if (j < 0) return;
      e.preventDefault(); S.gate.type = L.GATES[j]; refreshGate();
      els.gSelect.querySelector('[data-gate="' + L.GATES[j] + '"]').focus();
    });
    els.gToggles = h('div', { class: 's3-toggles' });
    els.gOut = h('div', { class: 's3-outbadge', role: 'status', 'aria-live': 'polite' });
    els.gTitle = h('h3', { class: 's3-gtitle' });
    els.gExpr = h('p', { class: 's3-expr' });
    els.gRule = h('p', { class: 's3-rule' });
    els.gPlain = h('p', { class: 's3-plain' });
    els.gTable = h('div', { class: 's3-tablewrap' });
    els.gCheck = h('p', { class: 's3-check', role: 'status' });
    const info = h('div', { class: 's3-info' },
      h('h2', null, 'Choose a gate'), els.gSelect,
      els.gTitle, els.gExpr, els.gRule, els.gPlain,
      h('h3', null, 'Set the inputs'), els.gToggles, els.gOut, els.gCheck,
      h('h3', null, 'Truth table'), els.gTable);
    els.gatesPanel.replaceChildren(h('div', { class: 's3-grid' }, stage.root, info));
    refreshGate();
  }

  function refreshGate() {
    const g = S.gate, n = L.arity(g.type), info = L.INFO[g.type], out = currentOut();
    els.gSelect.querySelectorAll('.s3-pick').forEach((b) => { const on = b.getAttribute('data-gate') === g.type; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; b.classList.toggle('on', on); });
    setText(els.gTitle, info.title);
    els.gExpr.replaceChildren(h('code', null, info.expr), ' ', h('span', { class: 's3-alt' }, '(' + info.alt + ')'));
    setText(els.gRule, info.rule);
    setText(els.gPlain, info.plain);
    els.gToggles.replaceChildren();
    for (let i = 0; i < n; i++) {
      const name = n === 1 ? 'A' : (i ? 'B' : 'A'), v = !!g.vals[i];
      const b = h('button', { type: 'button', class: 'btn s3-toggle' + (v ? ' on' : ''), 'aria-pressed': v ? 'true' : 'false', 'data-in': name }, 'Input ' + name + ' = ' + (v ? '1 (HIGH)' : '0 (LOW)'));
      b.addEventListener('click', () => { g.vals[i] = !g.vals[i]; refreshGate(); });
      els.gToggles.appendChild(b);
    }
    els.gOut.className = 's3-outbadge ' + (out ? 'hi' : 'lo');
    els.gOut.replaceChildren(h('span', { class: 's3-lamp', 'aria-hidden': 'true' }), 'Output Y = ' + (out ? '1 (HIGH)' : '0 (LOW)'));
    { const gm = L.newModel(n); const id = L.addGate(gm, g.type).id; for (let i = 0; i < n; i++) L.connect(gm, id, i, gm.inputs[i]); L.setOutput(gm, id);
      const vals = {}; gm.inputs.forEach((nm, i) => { vals[nm] = !!g.vals[i]; });
      const vd = solverVerdict(gm, vals, false);
      if (vd && !vd.na) { els.gCheck.textContent = (vd.ok && vd.current === out ? '✓ ' : '✗ ') + 'Original evaluator (' + vd.label + '): Y = ' + (vd.current ? 1 : 0) + '.'; els.gCheck.className = 's3-check' + (vd.ok && vd.current === out ? ' ok' : ' bad'); }
      else { els.gCheck.textContent = ''; els.gCheck.className = 's3-check'; } }
    const rows = L.truthTable(g.type, n);
    const names = n === 1 ? ['A'] : ['A', 'B'];
    const table = h('table', { class: 's3-table' }, h('caption', { class: 'sr-only' }, info.title + ' truth table'),
      h('thead', null, h('tr', null, ...names.map((x) => h('th', { scope: 'col' }, x)), h('th', { scope: 'col' }, 'Y'), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Try this row')))),
      h('tbody', null, ...rows.map((r) => {
        const cur = r.ins.every((b, i) => !!b === !!g.vals[i]);
        const btn = h('button', { type: 'button', class: 'btn small ghost' }, 'Try');
        btn.setAttribute('aria-label', 'Set inputs to ' + r.ins.join(' '));
        btn.addEventListener('click', () => { r.ins.forEach((b, i) => { g.vals[i] = !!b; }); refreshGate(); });
        return h('tr', { class: cur ? 'cur' : '', 'aria-current': cur ? 'true' : false }, ...r.ins.map((b) => h('td', null, String(b))), h('td', { class: 'y' + (r.out ? ' one' : '') }, String(r.out)), h('td', null, btn));
      })));
    els.gTable.replaceChildren(table);
    if (V.gates) V.gates.invalidate();
  }

  /* =====================================================================
     TAB 2 - 3D CIRCUIT BUILDER (+ expression import)
     ===================================================================== */
  const PRESETS = {
    start: { label: 'Single AND gate', build: () => { const m = L.newModel(2); const a = L.addGate(m, 'AND').id; L.connect(m, a, 0, 'A'); L.connect(m, a, 1, 'B'); L.setOutput(m, a); return m; } },
    aoc: { label: '(A AND B) OR C', build: () => { const m = L.newModel(3); const a = L.addGate(m, 'AND').id, o = L.addGate(m, 'OR').id; L.connect(m, a, 0, 'A'); L.connect(m, a, 1, 'B'); L.connect(m, o, 0, a); L.connect(m, o, 1, 'C'); L.setOutput(m, o); return m; } },
    half: { label: 'Half adder (sum with XOR)', build: () => { const m = L.newModel(2); const x = L.addGate(m, 'XOR').id; L.connect(m, x, 0, 'A'); L.connect(m, x, 1, 'B'); L.setOutput(m, x); return m; } },
    maj: { label: 'Majority of three', build: () => { const m = L.newModel(3); const g1 = L.addGate(m, 'AND').id, g2 = L.addGate(m, 'AND').id, g3 = L.addGate(m, 'AND').id, o1 = L.addGate(m, 'OR').id, o2 = L.addGate(m, 'OR').id;
      L.connect(m, g1, 0, 'A'); L.connect(m, g1, 1, 'B'); L.connect(m, g2, 0, 'B'); L.connect(m, g2, 1, 'C'); L.connect(m, g3, 0, 'A'); L.connect(m, g3, 1, 'C');
      L.connect(m, o1, 0, g1); L.connect(m, o1, 1, g2); L.connect(m, o2, 0, o1); L.connect(m, o2, 1, g3); L.setOutput(m, o2); return m; } },
    nand: { label: 'XOR from four NAND gates', build: () => { const m = L.newModel(2); const n1 = L.addGate(m, 'NAND').id, n2 = L.addGate(m, 'NAND').id, n3 = L.addGate(m, 'NAND').id, n4 = L.addGate(m, 'NAND').id;
      L.connect(m, n1, 0, 'A'); L.connect(m, n1, 1, 'B'); L.connect(m, n2, 0, 'A'); L.connect(m, n2, 1, n1); L.connect(m, n3, 0, 'B'); L.connect(m, n3, 1, n1);
      L.connect(m, n4, 0, n2); L.connect(m, n4, 1, n3); L.setOutput(m, n4); return m; } },
  };

  /* Check a model against the ORIGINAL evaluator: the circuit is turned into a Boolean expression, read by the original
     parser and evaluated by the original evaluate(). For an imported expression the typed expression itself is used. */
  function solverVerdict(m, vals, useSource) {
    if (m.output == null) return null;
    const B2 = window.BLA_B2;
    if (!B2 || !B2.S || !B2.parseText) return { na: true };
    try {
      let ev, label, text = null;
      if (useSource && m.source && S.solverEv) { ev = S.solverEv; label = 'the expression you typed'; }
      else { text = L.toExpression(m, m.output); const ast = B2.parseText(text); ev = (v) => B2.S.evaluate(ast, v); label = 'F = ' + (text.length > 40 ? text.slice(0, 37) + '…' : text); }
      const chk = L.crossCheck(m, ev);
      return { ok: chk.ok, rows: chk.rows, label, current: !!ev(vals), mismatch: chk.mismatch };
    } catch (e) { return { na: true }; }
  }

  function evalNow() { try { return L.evaluate(S.model, S.cvals); } catch (e) { return { nodes: {}, out: null, open: [], order: [] }; } }

  function circuitScene(t) {
    const pal = palNow(), r = evalNow();
    let nodes = r.nodes;
    let propActive = false;
    if (S.prop) {
      const el = now() - S.prop.start, lv = S.prop.lv;
      nodes = {};
      Object.keys(S.prop.next).forEach((id) => { const step = lv[id] || 0; nodes[id] = el >= step * STEP ? S.prop.next[id] : S.prop.prev[id]; });
      if (el > (S.prop.max + 1) * STEP + 0.15) S.prop = null; else propActive = true;
    }
    S.shown = nodes;
    const sc = G.circuitScene(S.model, nodes, { pal, t, animate: S.flow, selected: S.selected, open: r.open });
    if (propActive) sc.animated = true;
    return sc;
  }

  function setCircuitInput(name, v) {
    const before = evalNow();
    S.cvals[name] = v;
    const after = evalNow();
    const lay = L.layout(S.model);
    const changed = after.order.filter((id) => !!before.nodes[id] !== !!after.nodes[id]);
    S.log = name + ' changed ' + (v ? '0 → 1' : '1 → 0') + '. ' + (changed.length ? 'The change travels through ' + changed.map((id) => id + ' (' + L.findGate(S.model, id).type + ')').join(' → ') + '. ' : 'No gate output changed. ') +
      (after.out == null ? 'The output is not connected yet.' : 'Output Y is now ' + (after.out ? '1 (HIGH)' : '0 (LOW)') + '.');
    if (!REDUCED() && S.flow && V.circuit) S.prop = { start: now(), prev: before.nodes, next: after.nodes, lv: lay.levels, max: lay.maxLevel };
    else S.prop = null;
    renderCircuitPanel(true);
  }

  function onCircuitHit(id) {
    if (id.indexOf('in:') === 0) { const n = id.slice(3); setCircuitInput(n, !S.cvals[n]); }
    else if (id.indexOf('gate:') === 0) { S.selected = id.slice(5); renderCircuitPanel(); const c = els.gateList.querySelector('[data-gate="' + S.selected + '"]'); if (c) c.scrollIntoView({ block: 'nearest', behavior: REDUCED() ? 'auto' : 'smooth' }); }
    else if (id === 'out') { setText(els.cMsg, ''); }
  }

  function sourceOptions(m, g) {
    const opts = [{ v: '', t: '— not connected —' }];
    m.inputs.forEach((i) => opts.push({ v: i, t: 'Input ' + i }));
    opts.push({ v: 'C0', t: 'Constant 0' }, { v: 'C1', t: 'Constant 1' });
    m.gates.forEach((o) => { if (!g || (o.id !== g.id && !L.wouldCycle(m, g.id, o.id))) opts.push({ v: o.id, t: 'Output of ' + o.id + ' (' + o.type + ')' }); });
    return opts;
  }
  function selectEl(opts, cur, label, onchange) {
    const s = h('select', { 'aria-label': label });
    opts.forEach((o) => { const op = h('option', { value: o.v }, o.t); if ((cur == null ? '' : cur) === o.v) op.selected = true; s.appendChild(op); });
    s.addEventListener('change', () => onchange(s.value === '' ? null : s.value));
    return s;
  }

  function modelEdited(res) {
    if (res && !res.ok) { S.notice = res.error; renderCircuitPanel(); return; }
    S.notice = ''; S.check = null; S.exprMsg = null;
    renderCircuitPanel(true);
  }

  function buildCircuitPanel() {
    const stage = makeStage('circuit', 'Interactive 3D logic circuit with gates and wires.');
    els.circuitStage = stage;
    els.expr = h('input', { id: 's3Expr', type: 'text', placeholder: "e.g. (A.B)+C   or   A^B   or   (A+B)'", autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Boolean expression to show in 3D' });
    els.exprMsg = h('p', { class: 's3-msg', role: 'status', hidden: true });
    els.exprInfo = h('div', { class: 's3-exprinfo', hidden: true });
    const go = h('button', { type: 'button', class: 'btn primary', id: 's3ExprGo' }, 'Show in 3D');
    go.addEventListener('click', () => visualize(els.expr.value));
    els.expr.addEventListener('keydown', (e) => { if (e.key === 'Enter') visualize(els.expr.value); });
    const chips = h('div', { class: 's3-chips', role: 'group', 'aria-label': 'Example expressions' });
    ['A+B', '(A.B)+C', "A'B+AB'", '(A+B)(A+C)', 'A^B^C', "(A.B)'"].forEach((x) => { const b = h('button', { type: 'button', class: 'chip s3-chip' }, x); b.addEventListener('click', () => { els.expr.value = x; visualize(x); }); chips.appendChild(b); });
    const fromSolver = h('button', { type: 'button', class: 'btn small ghost' }, 'Use the Solver expression');
    fromSolver.addEventListener('click', () => { const i = $('exprInput'); if (!i || !i.value.trim()) { say(els.exprMsg, 'The Solver expression box is empty. Type an expression there first, or here.', 'info'); return; } els.expr.value = i.value; visualize(i.value); });
    const fromDiagram = h('button', { type: 'button', class: 'btn small ghost' }, 'Use the Diagram expression');
    fromDiagram.addEventListener('click', () => { const i = $('dgInput'); if (!i || !i.value.trim()) { say(els.exprMsg, 'The Diagram expression box is empty. Type an expression there first, or here.', 'info'); return; } els.expr.value = i.value; visualize(i.value); });
    const exprCard = h('section', { class: 'card' },
      h('h2', null, 'Show an expression in 3D'),
      h('p', { class: 'hint' }, 'Up to 4 variables, the same rules as the Diagram tool: + OR, . AND (or write letters together), \' NOT, ^ XOR, brackets. The expression is read by the original parser; this view only draws it.'),
      h('div', { class: 'row' }, els.expr, go), chips, h('div', { class: 's3-row' }, fromSolver, fromDiagram), els.exprMsg, els.exprInfo);

    els.cToggles = h('div', { class: 's3-toggles' });
    els.cOut = h('div', { class: 's3-outbadge', role: 'status' });
    els.cLog = h('p', { class: 's3-log', role: 'status', 'aria-live': 'polite' });
    els.cMsg = h('p', { class: 's3-msg', role: 'status', hidden: true });
    els.nInputs = h('select', { id: 's3NIn', 'aria-label': 'Number of inputs' }, ...[2, 3, 4].map((n) => h('option', { value: String(n) }, n + ' inputs')));
    els.nInputs.addEventListener('change', () => { L.setInputCount(S.model, +els.nInputs.value); S.cvals = {}; modelEdited(); });
    els.addType = h('select', { id: 's3AddType', 'aria-label': 'Gate type to add' }, ...L.GATES.map((t) => h('option', { value: t }, t)));
    const add = h('button', { type: 'button', class: 'btn', id: 's3Add' }, 'Add gate');
    add.addEventListener('click', () => { const r = L.addGate(S.model, els.addType.value); if (r.ok) S.selected = r.id; modelEdited(r); });
    els.preset = h('select', { id: 's3Preset', 'aria-label': 'Example circuit' }, ...Object.keys(PRESETS).map((k) => h('option', { value: k }, PRESETS[k].label)));
    const load = h('button', { type: 'button', class: 'btn', id: 's3Load' }, 'Load example');
    load.addEventListener('click', () => { S.model = PRESETS[els.preset.value].build(); S.cvals = {}; S.selected = null; S.check = null; S.exprMsg = null; say(els.cMsg, ''); S.log = ''; S.notice = ''; renderCircuitPanel(true); });
    const clear = h('button', { type: 'button', class: 'btn ghost', id: 's3Clear' }, 'Clear all');
    clear.addEventListener('click', () => { S.model = L.newModel(+els.nInputs.value || 2); S.cvals = {}; S.selected = null; S.check = null; S.exprMsg = null; say(els.cMsg, ''); S.log = ''; S.notice = ''; renderCircuitPanel(true); });
    els.gateList = h('div', { class: 's3-gatelist' });
    els.outSel = h('div', { class: 's3-outsel' });
    els.cTable = h('div', { class: 's3-tablewrap' });
    els.cCheck = h('p', { class: 's3-check', role: 'status' });
    const side = h('div', { class: 's3-info' },
      h('h2', null, 'Inputs and output'), els.cToggles, els.cOut, els.cLog, els.cMsg, els.cCheck,
      h('h3', null, 'Build'), h('div', { class: 's3-row' }, els.nInputs), h('div', { class: 's3-row' }, els.addType, add), h('div', { class: 's3-row' }, els.preset, load, clear),
      h('h3', null, 'Gates and wires'), h('p', { class: 'hint' }, 'Choose what feeds each gate input. The list only offers connections that do not create a loop.'), els.gateList, els.outSel,
      h('h3', null, 'Truth table of this circuit'), els.cTable);
    els.circuitPanel.replaceChildren(exprCard, h('section', { class: 'card' }, h('div', { class: 's3-grid s3-wide' }, stage.root, side)));
    renderCircuitPanel();
  }

  function renderCircuitPanel(redraw) {
    const m = S.model, r = evalNow(), imported = !!m.source;
    m.inputs.forEach((n) => { if (!(n in S.cvals)) S.cvals[n] = false; });
    // inputs
    els.cToggles.replaceChildren();
    if (!m.inputs.length) els.cToggles.appendChild(h('p', { class: 'hint' }, 'This expression has no variables, so there are no inputs to switch.'));
    m.inputs.forEach((n) => {
      const v = !!S.cvals[n];
      const b = h('button', { type: 'button', class: 'btn s3-toggle' + (v ? ' on' : ''), 'aria-pressed': v ? 'true' : 'false', 'data-in': n }, 'Input ' + n + ' = ' + (v ? '1 (HIGH)' : '0 (LOW)'));
      b.addEventListener('click', () => setCircuitInput(n, !S.cvals[n]));
      els.cToggles.appendChild(b);
    });
    els.nInputs.disabled = imported; if (!imported) els.nInputs.value = String(m.inputs.length);
    // output
    const out = r.out;
    els.cOut.className = 's3-outbadge ' + (out == null ? 'none' : out ? 'hi' : 'lo');
    els.cOut.replaceChildren(h('span', { class: 's3-lamp', 'aria-hidden': 'true' }), out == null ? 'Output Y is not connected yet' : 'Output Y = ' + (out ? '1 (HIGH)' : '0 (LOW)'));
    setText(els.cLog, S.log);
    // gates
    els.gateList.replaceChildren();
    if (!m.gates.length) els.gateList.appendChild(h('p', { class: 'hint' }, 'No gates yet. Add one above, or load an example.'));
    m.gates.forEach((g) => {
      const card = h('div', { class: 's3-gcard' + (S.selected === g.id ? ' sel' : ''), 'data-gate': g.id },
        h('div', { class: 's3-ghead' }, h('strong', null, g.id + ' · ' + g.type),
          h('div', { class: 's3-row' }, h('button', { type: 'button', class: 'btn small ghost', 'data-select': g.id }, 'Highlight'), h('button', { type: 'button', class: 'btn small ghost', 'data-remove': g.id, 'aria-label': 'Remove gate ' + g.id }, 'Remove'))));
      g.ins.forEach((s, i) => {
        const lab = h('label', { class: 's3-conn' }, h('span', null, g.ins.length === 1 ? 'Input' : 'Input ' + (i + 1)), selectEl(sourceOptions(m, g), s, 'Gate ' + g.id + ' input ' + (i + 1) + ' comes from', (val) => modelEdited(L.connect(m, g.id, i, val))));
        card.appendChild(lab);
      });
      card.querySelector('[data-remove]').addEventListener('click', () => { if (S.selected === g.id) S.selected = null; modelEdited(L.removeGate(m, g.id)); });
      card.querySelector('[data-select]').addEventListener('click', () => { S.selected = S.selected === g.id ? null : g.id; renderCircuitPanel(true); });
      els.gateList.appendChild(card);
    });
    els.outSel.replaceChildren(h('label', { class: 's3-conn' }, h('span', null, 'Output Y comes from'), selectEl(sourceOptions(m, null), m.output, 'Output Y comes from', (val) => modelEdited(L.setOutput(m, val)))));
    // warnings
    const warn = (S.notice ? S.notice + ' ' : '') + (r.open.length ? 'Unconnected gate inputs (shown in amber with “?”) are treated as 0: ' + r.open.map((o) => o.gate + ' input ' + (o.pin + 1)).join(', ') + '.' : '');
    say(els.cMsg, warn, 'warning');
    // table
    const rows = L.modelTable(m);
    if (m.output == null) els.cTable.replaceChildren(h('p', { class: 'hint' }, 'Connect the output Y to a gate or input to see the truth table.'));
    else els.cTable.replaceChildren(h('table', { class: 's3-table' }, h('caption', { class: 'sr-only' }, 'Truth table of the circuit'),
      h('thead', null, h('tr', null, ...m.inputs.map((n) => h('th', { scope: 'col' }, n)), h('th', { scope: 'col' }, 'Y'))),
      h('tbody', null, ...rows.map((rw) => { const cur = rw.ins.every((b, i) => !!b === !!S.cvals[m.inputs[i]]); return h('tr', { class: cur ? 'cur' : '', 'aria-current': cur ? 'true' : false }, ...rw.ins.map((b) => h('td', null, String(b))), h('td', { class: 'y' + (rw.out ? ' one' : '') }, String(rw.out))); }))));
    // solver cross-check
    const vd = solverVerdict(m, S.cvals, true);
    if (!vd) { els.cCheck.textContent = ''; els.cCheck.className = 's3-check'; }
    else if (vd.na) { els.cCheck.textContent = 'The original-evaluator check is not available in this browser session.'; els.cCheck.className = 's3-check'; }
    else if (vd.ok) { els.cCheck.textContent = '✓ Checked with the original evaluator (' + vd.label + ') on all ' + vd.rows + ' input combinations: the 3D circuit gives the same output on every row. Current row: Y = ' + (vd.current ? 1 : 0) + '.'; els.cCheck.className = 's3-check ok'; }
    else { els.cCheck.textContent = '✗ The 3D circuit disagrees with the original evaluator on inputs ' + JSON.stringify(vd.mismatch && vd.mismatch.ins) + '. The evaluator’s result is the correct one.'; els.cCheck.className = 's3-check bad'; }
    if (redraw && V.circuit) V.circuit.invalidate();
  }

  function visualize(src) {
    const msg = els.exprMsg; say(msg, ''); els.exprInfo.hidden = true;
    if (!String(src).trim()) { say(msg, 'Type an expression first, for example (A.B)+C.', 'info'); return; }
    let c;
    try { if (window.BLA_B2 && window.BLA_B2.wordOperatorCheck) window.BLA_B2.wordOperatorCheck(src); c = window.BLA2.circuitFromExpression(src); }
    catch (e) { say(msg, 'This expression cannot be shown: ' + ((e && e.message) || 'it could not be read.').replace(/^(Error|Warning|Invalid)[: ]*/i, ''), 'warning'); return; }
    let m;
    try { m = L.fromTree(c.tree, c.vars); }
    catch (e) { say(msg, e.message === 'TOO_BIG' ? 'This expression needs more than ' + L.MAX_IMPORT_GATES + ' gates, which is too many to show clearly in 3D. Try a smaller expression.' : 'This expression contains something the 3D view cannot draw.', 'warning'); return; }
    const B2 = window.BLA_B2, solver = B2 && B2.S;
    const ev = solver ? (vals) => solver.evaluate(c.parsed, vals) : (vals) => window.BLA2.evalCircuit(c.tree, vals);
    m.source = { text: src };
    S.model = m; S.cvals = {}; m.inputs.forEach((n) => { S.cvals[n] = false; }); S.selected = null; S.prop = null; S.log = '';
    S.solverEv = ev; S.check = L.crossCheck(m, ev);
    S.exprMsg = src;
    S.notice = '';
    els.exprInfo.hidden = false;
    els.exprInfo.replaceChildren(h('p', null, h('strong', null, 'Showing: '), h('code', null, 'F = ' + c.text)), h('p', { class: 'hint' }, m.gates.length + (m.gates.length === 1 ? ' gate' : ' gates') + ' · ' + (m.inputs.length ? 'inputs ' + m.inputs.join(', ') : 'no inputs') + '. Switch the inputs on the right, then rotate the circuit.'));
    renderCircuitPanel(true);
    if (V.circuit) V.circuit.reset();
  }

  /* =====================================================================
     life-cycle
     ===================================================================== */
  function buildOnce(mount) {
    if (S.built) return;
    els.tabs = h('div', { class: 'p2-tabs s3-tabs', role: 'tablist', 'aria-label': '3D Logic Studio sections' });
    [['gates', '3D Logic Gates'], ['circuit', '3D Circuit Builder & Expressions']].forEach(([k, label]) => {
      const b = h('button', { type: 'button', role: 'tab', class: 'p2-tab', id: 's3Tab-' + k, 'data-tab': k, 'aria-controls': 's3Panel-' + k, 'aria-selected': 'false', tabindex: '-1' }, label);
      b.addEventListener('click', () => switchTab(k));
      els.tabs.appendChild(b);
    });
    els.tabs.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); const k = S.tab === 'gates' ? 'circuit' : 'gates'; switchTab(k); $('s3Tab-' + k).focus();
    });
    els.gatesPanel = h('div', { id: 's3Panel-gates', role: 'tabpanel', 'aria-labelledby': 's3Tab-gates', class: 'p2-panel' });
    els.circuitPanel = h('div', { id: 's3Panel-circuit', role: 'tabpanel', 'aria-labelledby': 's3Tab-circuit', class: 'p2-panel', hidden: true });
    S.model = PRESETS.start.build();
    buildGatesPanel(); buildCircuitPanel();
    els.gatesCard = h('section', { class: 'card s3-gatecard' }, els.gatesPanel);
    mount.replaceChildren(els.tabs, els.gatesCard, els.circuitPanel);
    S.built = true;
  }
  function switchTab(k) {
    S.tab = k;
    els.tabs.querySelectorAll('.p2-tab').forEach((b) => { const on = b.getAttribute('data-tab') === k; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
    els.gatesPanel.hidden = k !== 'gates'; els.circuitPanel.hidden = k !== 'circuit';
    els.gatesCard.hidden = k !== 'gates';
    if (S.opened) { stopViewer(k === 'gates' ? 'circuit' : 'gates'); startViewer(k); }
  }

  function open() {
    if (S.opened) return;
    const mount = $('s3Mount'); if (!mount) return;
    buildOnce(mount);
    S.opened = true; failedOnce = false;
    say($('s3Status'), '');
    switchTab(S.tab);
  }
  function close() {
    if (!S.opened) return;
    S.opened = false;
    stopViewer('gates'); stopViewer('circuit');
    S.prop = null;
  }

  window.BLA_3D_UI = { open, close,
    state: () => ({ opened: S.opened, tab: S.tab, flat: S.flat, gate: S.gate, model: S.model, inputs: Object.assign({}, S.cvals), selected: S.selected, check: S.check, shown: S.shown ? Object.assign({}, S.shown) : null, propActive: !!S.prop, viewers: { gates: !!V.gates, circuit: !!V.circuit }, modes: { gates: V.gates && V.gates.mode, circuit: V.circuit && V.circuit.mode } }),
    viewer: (k) => V[k], stats: E.stats, switchTab, visualize };
})();
