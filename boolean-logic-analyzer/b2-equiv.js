/* ==========================================================================
   b2-equiv.js  -  Logic Circuit Equivalence Checker (UI)
   Both expressions are really evaluated on every input row (B.compare);
   no text matching is involved.
   ========================================================================== */
(function () {
  'use strict';
  const UI = window.BLA_B2UI, B = window.BLA_B2, P2 = window.BLA_P2;
  if (!UI || !B || !UI.$('eqGo')) return;
  const $ = UI.$, h = P2.h;

  function run() {
    const msg = $('eqMsg'); UI.hide(msg);
    try {
      B.wordOperatorCheck($('eqA').value); B.wordOperatorCheck($('eqB').value);
      let r;
      try { r = B.compare($('eqA').value, $('eqB').value); }
      catch (e) { if (B.isBooleanError(e)) { const which = /./.test(e.message) ? '' : ''; void which; } throw e; }
      render(r);
    } catch (e) { $('eqOut').hidden = true; UI.fail(msg, e); }
  }

  function envText(vars, env) { return vars.map((v) => `${v} = ${env[v]}`).join(', '); }

  function render(r) {
    const out = $('eqOut'); out.replaceChildren(); out.hidden = false;
    const same = r.equivalent;
    out.appendChild(h('div', { class: 'card b2-verdict ' + (same ? 'yes' : 'no'), role: 'status' },
      h('p', { class: 'verdict ' + (same ? 'yes' : 'no') }, same ? '✓ Equivalent: the two circuits always give the same output.' : '✗ Not equivalent: the circuits give different outputs for some inputs.'),
      UI.line('Circuit 1', 'F₁ = ' + r.textA), UI.line('Circuit 2', 'F₂ = ' + r.textB),
      h('p', { class: 'hint' }, `Variables identified: ${r.vars.join(', ') || 'none'} (${r.vars.length}), so ${r.total} input combination${r.total === 1 ? '' : 's'} were checked.`)));

    // explanation
    const expl = h('div', { class: 'card' }, h('h2', null, 'Explanation'));
    if (same) {
      expl.appendChild(h('p', null, `Every one of the ${r.total} rows gives the same output for both expressions. ${r.textA === r.textB ? 'The two expressions are written identically.' : 'They are written differently, but that does not matter: equivalence is decided by what they output, not by how they look.'}`));
    } else {
      const c = r.counterexample;
      expl.appendChild(h('p', null, `The outputs differ on ${r.diffCount} of ${r.total} rows. The first input where they disagree is ${envText(r.vars, c.env)}: Circuit 1 outputs ${c.a} while Circuit 2 outputs ${c.b}.`));
    }
    if (r.onlyInA.length || r.onlyInB.length) {
      expl.appendChild(h('p', { class: 'hint' }, `${r.onlyInA.length ? `Only Circuit 1 uses ${r.onlyInA.join(', ')}. ` : ''}${r.onlyInB.length ? `Only Circuit 2 uses ${r.onlyInB.join(', ')}. ` : ''}A variable that one expression ignores simply does not change its output, so both are still compared over all variables together.`));
    }
    out.appendChild(expl);

    if (!same) {
      const c = r.counterexample;
      out.appendChild(h('div', { class: 'card b2-counter' }, h('h2', null, 'Counterexample'),
        h('p', null, 'An input combination where the two circuits disagree:'),
        h('div', { class: 'b2-ce' }, ...r.vars.map((v) => h('span', { class: 'b2-ce-v' }, h('strong', null, v), ' = ', h('span', { class: 'bit b' + c.env[v] }, String(c.env[v]))))),
        h('p', null, 'Circuit 1 → ', h('span', { class: 'bit b' + c.a }, String(c.a)), '   Circuit 2 → ', h('span', { class: 'bit b' + c.b }, String(c.b))),
        h('div', { class: 'p2-actions' }, UI.copyBtn(() => `Counterexample: ${envText(r.vars, c.env)} -> F1 = ${c.a}, F2 = ${c.b}`, 'Copy counterexample'))));
    }

    // table
    const tableHost = h('div', null);
    const mark = new Set(r.mismatches);
    const draw = (only) => {
      tableHost.replaceChildren(UI.truthTable(r.vars, [{ head: 'F₁', vals: r.ta }, { head: 'F₂', vals: r.tb }, { head: 'Match', vals: r.rows.map((x) => (x.match ? '✓' : '✗ differs')) }],
        { rowNumbers: true, mark, only: only ? mark : null, label: 'Truth tables of both circuits with differing rows highlighted' }));
    };
    const card = h('div', { class: 'card' }, h('h2', null, 'Truth tables side by side'));
    if (!same) {
      const cb = h('input', { type: 'checkbox', id: 'eqOnly' });
      cb.addEventListener('change', () => draw(cb.checked));
      card.appendChild(h('label', { class: 'b2-inline', for: 'eqOnly' }, cb, ` Show only the ${r.diffCount} differing row${r.diffCount === 1 ? '' : 's'}`));
    }
    card.appendChild(tableHost);
    card.appendChild(h('p', { class: 'hint small-note' }, same ? 'Every row matches.' : 'Rows marked ✗ are highlighted in red where the outputs differ.'));
    out.appendChild(card);
    draw(false);
    out.scrollIntoView && out.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  /* ----- take a circuit from the existing Diagram Generator / Simulator ----- */
  function fromDiagram() { const v = ($('dgInput') || {}).value; return v && v.trim() ? v.trim() : null; }
  function fromSim() {
    const el = document.querySelector('#cbResult .sim-line');
    if (!el || !/Output\s*=/.test(el.textContent)) return null;
    return el.textContent.replace(/^\s*Output\s*=\s*/, '').replace(/·/g, '.').replace(/⊕/g, '^').trim();
  }
  document.querySelectorAll('[data-eq-from]').forEach((b) => b.addEventListener('click', () => {
    const src = b.dataset.eqFrom === 'diagram' ? fromDiagram() : fromSim();
    if (!src) { P2.toast(b.dataset.eqFrom === 'diagram' ? 'The Diagram Generator has no expression yet. Generate a diagram first.' : 'The Simulator has no built circuit yet. Add gates under "Build a circuit" first.', 'warn'); return; }
    $(b.dataset.eqSlot === 'A' ? 'eqA' : 'eqB').value = src;
    P2.toast(`Loaded ${b.dataset.eqFrom === 'diagram' ? 'the Diagram' : 'the Simulator'} circuit: ${src}`, 'success');
  }));

  $('eqGo').addEventListener('click', run);
  ['eqA', 'eqB'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); }));
  $('eqSwap').addEventListener('click', () => { const t = $('eqA').value; $('eqA').value = $('eqB').value; $('eqB').value = t; if (!$('eqOut').hidden) run(); });
  $('eqClear').addEventListener('click', () => { $('eqA').value = ''; $('eqB').value = ''; $('eqOut').hidden = true; UI.hide($('eqMsg')); $('eqA').focus(); });
  document.querySelectorAll('[data-eq]').forEach((b) => b.addEventListener('click', () => { const [a, c] = b.dataset.eq.split('|'); $('eqA').value = a; $('eqB').value = c; run(); }));
})();
