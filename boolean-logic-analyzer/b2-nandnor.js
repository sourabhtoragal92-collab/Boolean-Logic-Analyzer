/* ==========================================================================
   b2-nandnor.js  -  NAND-only / NOR-only Converter (UI)
   Circuits come from B.toUniversal(); both the gate tree and the printed
   expression are evaluated against the original on every input row.
   ========================================================================== */
(function () {
  'use strict';
  const UI = window.BLA_B2UI, B = window.BLA_B2, P2 = window.BLA_P2;
  if (!UI || !B || !UI.$('nnGo')) return;
  const $ = UI.$, h = P2.h;
  let data = null, view = 'nand', env = {}, boxes = {};

  function run() {
    const msg = $('nnMsg'); UI.hide(msg);
    try {
      const src = $('nnInput').value;
      const opts = { maxFanin: Number($('nnFan').value) };
      const nand = B.toUniversal(src, 'NAND', opts), nor = B.toUniversal(src, 'NOR', opts);
      data = { nand, nor, vars: nand.vars, src };
      view = 'nand'; env = {}; nand.vars.forEach((v) => { env[v] = false; });
      render();
    } catch (e) { $('nnOut').hidden = true; UI.fail(msg, e); }
  }

  function counts(c) { const k = Object.keys(c || {}); return k.length ? k.map((g) => `${c[g]} ${g}`).join(', ') : 'none'; }
  const baseOf = (d) => d.base;

  function circuitCard(title, tree, caption) {
    const box = UI.circuitBox(tree, env, { outLabel: 'F', aria: title });
    return { box, node: h('figure', { class: 'b2-circ' }, h('figcaption', null, h('strong', null, title), caption ? h('span', { class: 'hint' }, ' ' + caption) : null), box), tree, title };
  }
  function repaint() {
    Object.values(boxes).forEach((c) => { c.box.innerHTML = UI.circuitSVG(c.tree, env, { outLabel: 'F', aria: c.title }); });
    const f = $('nnLive'); if (f) fillLive(f);
  }
  function fillLive(f) {
    const vals = [['Original', baseOf(data.nand)], ['NAND-only', data.nand.reduced], ['NOR-only', data.nor.reduced]].map(([n, t]) => `${n} = ${B.evalTree(t, env) ? 1 : 0}`);
    f.textContent = 'Outputs for the current switches: ' + vals.join('   ');
  }

  function stepsCard(res) {
    const ol = h('ol', { class: 'ex-steps' });
    res.steps.forEach((s, i) => ol.appendChild(h('li', { class: 'ex-step' },
      h('div', { class: 'ex-step-head' }, h('span', { class: 'ex-num' }, String(i + 1)), h('span', { class: 'ex-law' }, s.title)),
      h('p', { class: 'ex-why' }, s.text),
      s.lines && s.lines.length ? h('ul', { class: 'b2-lines' }, ...s.lines.map((l) => h('li', null, h('code', null, l)))) : null,
      s.result ? UI.line('Result', s.result, 'ex-result') : null)));
    return ol;
  }

  function universalPane(res) {
    const kind = res.kind;
    const pane = h('div', null);
    if (res.constant !== null) {
      pane.appendChild(h('div', { class: 'card' }, h('h2', null, `${kind}-only implementation`), h('p', null, `The expression is the constant ${res.constant}: no ${kind} gates are needed. Tie the output to logic ${res.constant}.`), stepsCard(res)));
      return pane;
    }
    const c = circuitCard(`${kind}-only circuit`, res.reduced, `(${res.counts.reduced} ${kind} gate${res.counts.reduced === 1 ? '' : 's'})`);
    boxes[kind] = c;
    pane.appendChild(h('div', { class: 'card' }, h('h2', null, `${kind}-only circuit`),
      h('p', { class: 'hint' }, `A ${kind} gate with a single wire entering it has both inputs tied together, so it works as an inverter.`),
      c.node,
      h('div', { class: 'b2-facts' },
        h('div', { class: 'ex-line' }, h('span', { class: 'ex-k' }, 'Gates'), `${res.counts.reduced} ${kind} (${res.counts.direct} before cancelling double inverters)`),
        h('div', { class: 'ex-line' }, h('span', { class: 'ex-k' }, 'Original'), `${res.counts.base} gate${res.counts.base === 1 ? '' : 's'} (${counts(res.baseCounts)})`))));
    pane.appendChild(h('div', { class: 'card' }, h('h2', null, 'Equivalent expression'),
      UI.line(`${kind} form`, res.exprText), UI.line('Boolean form', 'F = ' + res.boolText),
      h('p', { class: 'hint' }, `Both lines describe the same ${kind}-only circuit. The second uses the usual bar notation: ${kind === 'NAND' ? "(XY)' means NAND(X, Y)" : "(X+Y)' means NOR(X, Y)"}.`),
      h('div', { class: 'p2-actions' }, UI.copyBtn(() => res.exprText, `Copy ${kind} form`), UI.copyBtn(() => 'F = ' + res.boolText, 'Copy Boolean form'))));
    pane.appendChild(h('div', { class: 'card' }, h('h2', null, 'Transformation steps'), stepsCard(res)));
    pane.appendChild(h('div', { class: 'card' }, h('h2', null, `Why this is valid`),
      h('p', null, kind === 'NAND'
        ? "NAND(X, X) = (X·X)' = X', so NAND works as NOT. AND is a NAND followed by that inverter, because (XY)'' = XY (Double Negation). OR follows from De Morgan: X + Y = (X'·Y')' = NAND(X', Y'). Since NOT, AND and OR can all be built, any expression can."
        : "NOR(X, X) = (X + X)' = X', so NOR works as NOT. OR is a NOR followed by that inverter, because (X+Y)'' = X+Y (Double Negation). AND follows from De Morgan: X·Y = (X' + Y')' = NOR(X', Y'). Since NOT, AND and OR can all be built, any expression can."),
      h('p', { class: res.verified && res.verifiedExpr ? 'status tautology' : 'status', role: 'status' },
        res.verified && res.verifiedExpr ? `✓ Checked: the ${kind}-only circuit and its expression give the same output as your original on all ${1 << res.vars.length} input combination${res.vars.length === 1 ? '' : 's'}.` : '✗ Mismatch found. Please report this expression.'),
      ...res.notes.map((n) => h('p', { class: 'hint small-note' }, n))));
    return pane;
  }

  function comparePane() {
    const pane = h('div', null);
    const n = data.nand, r = data.nor;
    if (n.constant !== null) { pane.appendChild(h('div', { class: 'card' }, h('p', null, `The expression is the constant ${n.constant}, so there is nothing to compare.`))); return pane; }
    const o = circuitCard('Original', n.base, `(${n.counts.base} gates)`);
    const a = circuitCard('NAND-only', n.reduced, `(${n.counts.reduced} gates)`);
    const b = circuitCard('NOR-only', r.reduced, `(${r.counts.reduced} gates)`);
    boxes.cmpO = o; boxes.cmpA = a; boxes.cmpB = b;
    pane.appendChild(h('div', { class: 'card' }, h('h2', null, 'Compare circuits'),
      h('p', { class: 'hint' }, 'The same switches drive all three circuits. Their outputs always agree.'),
      h('div', { class: 'b2-circ-grid' }, o.node, a.node, b.node),
      h('p', { id: 'nnLive', class: 'status', role: 'status' })));
    const total = 1 << data.vars.length;
    const col = (t) => Array.from({ length: total }, (_, i) => (B.evalTree(t, B.S.envFor(data.vars, i)) ? 1 : 0));
    const co = col(n.base), ca = col(n.reduced), cb = col(r.reduced);
    const agree = co.every((v, i) => v === ca[i] && v === cb[i]);
    pane.appendChild(h('div', { class: 'card' }, h('h2', null, 'Truth table of all three'),
      UI.truthTable(data.vars, [{ head: 'Original', vals: co }, { head: 'NAND-only', vals: ca }, { head: 'NOR-only', vals: cb }], { label: 'Outputs of the original, NAND-only and NOR-only circuits' }),
      h('p', { class: agree ? 'status tautology' : 'status', role: 'status' }, agree ? `✓ All three columns are identical on all ${total} rows.` : '✗ The columns differ.')));
    const rows = [['Original', counts(n.baseCounts), n.counts.base], ['NAND-only', counts(n.reducedCounts), n.counts.reduced], ['NOR-only', counts(r.reducedCounts), r.counts.reduced]];
    const t = h('table', { class: 'data-table', 'aria-label': 'Gate counts' }, h('thead', null, h('tr', null, h('th', null, 'Circuit'), h('th', null, 'Gates used'), h('th', null, 'Total'))),
      h('tbody', null, ...rows.map((x) => h('tr', null, h('td', null, x[0]), h('td', null, x[1]), h('td', null, String(x[2]))))));
    pane.appendChild(h('div', { class: 'card' }, h('h2', null, 'Gate count'), h('div', { class: 'scroll' }, t),
      h('p', { class: 'hint small-note' }, 'Converting to one gate type usually needs more gates, but one gate type is easier to manufacture and wire.')));
    return pane;
  }

  function render() {
    const out = $('nnOut'); out.replaceChildren(); out.hidden = false; boxes = {};
    const head = h('div', { class: 'card' }, h('h2', null, 'Result'),
      UI.line('Original', 'F = ' + data.nand.original),
      data.nand.folded !== data.nand.original ? UI.line('After constants', 'F = ' + data.nand.folded) : null,
      UI.line('Variables', data.vars.join(', ')));
    out.appendChild(head);
    const items = [{ value: 'nand', label: 'NAND-only' }, { value: 'nor', label: 'NOR-only' }, { value: 'cmp', label: 'Compare' }];
    const segEl = h('div', { class: 'seg seg-wide', role: 'radiogroup', 'aria-label': 'View' });
    out.appendChild(segEl);
    if (data.nand.constant === null) {
      const sw = UI.switches(data.vars, (e) => { env = e; repaint(); });
      env = sw.env;
      out.appendChild(h('div', { class: 'card' }, h('div', { class: 'dg-test' }, h('span', { class: 'dg-test-label' }, 'Test inputs:'), sw.el)));
    }
    const pane = h('div', { id: 'nnPane' });
    out.appendChild(pane);
    const draw = (v) => {
      view = v; boxes = {}; pane.replaceChildren(v === 'nand' ? universalPane(data.nand) : v === 'nor' ? universalPane(data.nor) : comparePane());
      repaint();
    };
    UI.seg(segEl, items, view, draw);
    draw(view);
  }
  UI.onTheme(() => { if (data) repaint(); });

  $('nnGo').addEventListener('click', run);
  $('nnInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  $('nnFan').addEventListener('change', () => { if (data) run(); });
  $('nnClear').addEventListener('click', () => { $('nnInput').value = ''; $('nnOut').hidden = true; data = null; UI.hide($('nnMsg')); $('nnInput').focus(); });
  document.querySelectorAll('[data-nn]').forEach((b) => b.addEventListener('click', () => { $('nnInput').value = b.dataset.nn; run(); }));
})();
