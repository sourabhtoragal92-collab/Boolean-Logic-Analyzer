/* ==========================================================================
   p2-sim.js  -  Interactive Logic Circuit Simulator (UI)
   Part 1: one gate with input switches.  Part 2: a small circuit built by
   chaining gates. All outputs are calculated by BLA2 from the switch values.
   ========================================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const P2 = window.BLA_P2, h = P2.h, B = () => window.BLA2;
  if (!$('simGates')) return;
  const GATES = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR'];

  function makeSwitch(name, on, onToggle) {
    const b = h('button', { type: 'button', class: 'sw' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': 'Input ' + name + ' is ' + (on ? 1 : 0) },
      h('span', { class: 'sw-name' }, name), h('span', { class: 'sw-val' }, on ? '1' : '0'));
    b.addEventListener('click', onToggle);
    return b;
  }

  /* ---------------------------- Part 1: one gate ---------------------------- */
  const one = { gate: 'AND', vals: { A: 0, B: 0 } };

  function names(g) { return g === 'NOT' ? ['A'] : ['A', 'B']; }

  function renderGateButtons() {
    const box = $('simGates'); box.replaceChildren();
    GATES.forEach((g) => {
      const b = h('button', { type: 'button', role: 'radio', 'aria-checked': g === one.gate ? 'true' : 'false', 'data-gate': g, title: g + ' gate' },
        h('span', { class: 'sim-gico', html: B().gateSymbolSVG(g, P2.pal(), 0.42) }), h('span', null, g));
      b.addEventListener('click', () => { one.gate = g; names(g).forEach((n) => { if (!(n in one.vals)) one.vals[n] = 0; }); renderOne(); renderGateButtons(); });
      box.appendChild(b);
    });
  }

  function renderOne() {
    const g = one.gate, ns = names(g);
    const sw = $('simSwitches'); sw.replaceChildren();
    ns.forEach((n) => sw.appendChild(makeSwitch(n, !!one.vals[n], () => { one.vals[n] = one.vals[n] ? 0 : 1; renderOne(); })));
    const ins = ns.map((n) => one.vals[n]);
    const y = B().gateOut(g, ins);
    // live diagram of the selected gate, coloured by the real values
    const tree = B().G(g, ns.map((n) => B().Lv(n)));
    const env = {}; ns.forEach((n) => { env[n] = !!one.vals[n]; });
    $('simSymbol').innerHTML = B().renderCircuitSVG(B().layoutCircuit(tree), P2.pal(), env, { outLabel: 'Y', aria: g + ' gate with inputs ' + ns.map((n) => n + '=' + one.vals[n]).join(', ') + ' and output ' + y, labels: false });
    const led = $('simLed'); led.textContent = String(y); led.className = 'led ' + (y ? 'on' : 'off');
    led.setAttribute('aria-label', 'Output Y is ' + y);
    $('simLine').textContent = ns.map((n) => n + ' = ' + one.vals[n]).join(', ') + '   →   Y = ' + y;
    $('simExpr').textContent = 'Boolean expression:  Y = ' + (ns.length === 1 ? B().GATES[g].expr('A') : B().GATES[g].expr('A', 'B'));
    // truth table with the current row marked
    const t = $('simTable'); t.replaceChildren();
    t.appendChild(h('thead', null, h('tr', null, ...ns.map((n) => h('th', null, n)), h('th', { class: 'out' }, 'Y'))));
    const tb = h('tbody');
    B().gateTable(g).forEach((r) => {
      const now = r.ins.every((v, i) => v === one.vals[ns[i]]);
      tb.appendChild(h('tr', { class: (r.out ? 'one ' : '') + (now ? 'now' : ''), 'aria-current': now ? 'true' : false }, ...r.ins.map((v) => h('td', null, String(v))), h('td', { class: 'out' }, String(r.out))));
    });
    t.appendChild(tb);
  }

  $('simReset').addEventListener('click', () => { one.vals = { A: 0, B: 0 }; renderOne(); P2.toast('Inputs reset to 0', 'info', 1400); });

  /* ------------------------- Part 2: build a circuit ------------------------- */
  const INPUTS = ['A', 'B', 'C', 'D'];
  const MAX_GATES = 6;
  const cb = { gates: [], vals: { A: 0, B: 0, C: 0, D: 0 } };

  const PRESETS = {
    nand: [{ type: 'AND', ins: ['A', 'B'] }, { type: 'NOT', ins: ['G1'] }],
    orand: [{ type: 'OR', ins: ['A', 'B'] }, { type: 'AND', ins: ['G1', 'C'] }],
    xorand: [{ type: 'XOR', ins: ['A', 'B'] }, { type: 'AND', ins: ['G1', 'C'] }],
  };
  function setPreset(k) { cb.gates = PRESETS[k].map((g) => ({ type: g.type, ins: g.ins.slice() })); renderCb(); }

  function netlist() {
    return { inputs: INPUTS, gates: cb.gates.map((g, i) => ({ id: 'G' + (i + 1), type: g.type, ins: g.ins.slice() })) };
  }

  function sourcesFor(i) { return INPUTS.concat(cb.gates.slice(0, i).map((g, k) => 'G' + (k + 1))); }

  function renderGateRows() {
    const box = $('cbGates'); box.replaceChildren();
    cb.gates.forEach((g, i) => {
      const need = B().GATES[g.type].n;
      while (g.ins.length < need) g.ins.push(sourcesFor(i)[Math.min(g.ins.length, sourcesFor(i).length - 1)]);
      g.ins.length = need;
      const src = sourcesFor(i);
      const typeSel = h('select', { 'aria-label': 'Gate G' + (i + 1) + ' type' }, ...GATES.map((t) => h('option', { value: t, selected: t === g.type }, t)));
      typeSel.addEventListener('change', () => { g.type = typeSel.value; renderCb(); });
      const row = h('div', { class: 'cb-row' }, h('strong', { class: 'cb-id' }, 'G' + (i + 1)), typeSel, h('span', { class: 'cb-of' }, 'of'));
      g.ins.forEach((s, k) => {
        if (!src.includes(s)) g.ins[k] = src[0];
        const sel = h('select', { 'aria-label': 'Gate G' + (i + 1) + ' input ' + (k + 1) }, ...src.map((o) => h('option', { value: o, selected: o === g.ins[k] }, o)));
        sel.addEventListener('change', () => { g.ins[k] = sel.value; renderCb(); });
        row.appendChild(sel);
      });
      box.appendChild(row);
    });
    $('cbAdd').disabled = cb.gates.length >= MAX_GATES;
    $('cbAdd').textContent = cb.gates.length >= MAX_GATES ? 'Gate limit reached (' + MAX_GATES + ')' : 'Add gate';
    let rm = $('cbRemove');
    if (!rm) { rm = h('button', { type: 'button', class: 'btn', id: 'cbRemove' }, 'Remove last gate'); rm.addEventListener('click', () => { cb.gates.pop(); renderCb(); }); $('cbAdd').after(rm); }
    rm.disabled = cb.gates.length <= 1;
  }

  function renderCb() {
    renderGateRows();
    const sw = $('cbSwitches'); sw.replaceChildren();
    INPUTS.forEach((n) => sw.appendChild(makeSwitch(n, !!cb.vals[n], () => { cb.vals[n] = cb.vals[n] ? 0 : 1; renderCb(); })));
    const msg = $('cbMsg');
    const nl = netlist();
    const err = cb.gates.length ? B().netlistValidate(nl) : 'Add at least one gate.';
    if (err) { msg.textContent = err; msg.className = 'msg error'; msg.hidden = false; $('cbResult').replaceChildren(); $('cbSvg').replaceChildren(); $('cbTable').replaceChildren(); return; }
    msg.hidden = true;
    const outId = 'G' + nl.gates.length;
    const vals = B().netlistRun(nl, cb.vals);
    const tree = B().netlistTree(nl, outId);
    const used = B().circuitVars(tree).length ? B().circuitVars(tree) : [];
    const env = {}; INPUTS.forEach((n) => { env[n] = !!cb.vals[n]; });

    // gate-by-gate values
    const res = $('cbResult'); res.replaceChildren();
    const list = h('ul', { class: 'cb-values' });
    nl.gates.forEach((g) => list.appendChild(h('li', null, h('strong', null, g.id), ` = ${g.type}(${g.ins.map((s) => s + '=' + vals[s]).join(', ')})  →  `, h('span', { class: 'bit b' + vals[g.id] }, String(vals[g.id])))));
    res.appendChild(list);
    res.appendChild(h('p', { class: 'cb-final' }, h('span', null, 'Output  '), h('span', { class: 'led ' + (vals[outId] ? 'on' : 'off'), role: 'status', 'aria-label': 'Circuit output is ' + vals[outId] }, String(vals[outId]))));
    res.appendChild(h('p', { class: 'mono sim-line' }, 'Output = ' + B().netlistExpr(nl, outId)));

    // diagram built from the netlist, coloured by the live values
    $('cbSvg').innerHTML = B().renderCircuitSVG(B().layoutCircuit(tree), P2.pal(), env, { outLabel: 'Out', aria: 'Circuit diagram. Output is ' + vals[outId] });

    // truth table over the inputs the circuit actually uses
    const t = $('cbTable'); t.replaceChildren();
    t.appendChild(h('thead', null, h('tr', null, ...used.map((n) => h('th', null, n)), h('th', { class: 'out' }, 'Out'))));
    const tb = h('tbody');
    for (let m = 0; m < (1 << used.length); m++) {
      const row = {}; INPUTS.forEach((n) => { row[n] = 0; });
      used.forEach((n, k) => { row[n] = (m >> (used.length - 1 - k)) & 1; });
      const o = B().netlistRun(nl, row)[outId];
      const now = used.every((n) => row[n] === cb.vals[n]);
      tb.appendChild(h('tr', { class: (o ? 'one ' : '') + (now ? 'now' : ''), 'aria-current': now ? 'true' : false }, ...used.map((n) => h('td', null, String(row[n]))), h('td', { class: 'out' }, String(o))));
    }
    t.appendChild(tb);
  }

  $('cbAdd').addEventListener('click', () => {
    if (cb.gates.length >= MAX_GATES) return;
    const last = cb.gates.length ? 'G' + cb.gates.length : 'A';
    cb.gates.push({ type: 'AND', ins: [last, 'B'] });
    renderCb();
  });
  $('cbReset').addEventListener('click', () => { cb.vals = { A: 0, B: 0, C: 0, D: 0 }; setPreset('nand'); P2.toast('Circuit reset', 'info', 1400); });
  document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => { setPreset(b.getAttribute('data-preset')); P2.toast('Loaded: ' + b.textContent, 'info', 1600); }));

  P2.onTheme(() => { renderGateButtons(); renderOne(); renderCb(); });
  P2.openSim = (g) => { if (GATES.includes(g)) { one.gate = g; names(g).forEach((n) => { if (!(n in one.vals)) one.vals[n] = 0; }); renderGateButtons(); renderOne(); } };
  renderGateButtons(); renderOne(); setPreset('nand');
})();
