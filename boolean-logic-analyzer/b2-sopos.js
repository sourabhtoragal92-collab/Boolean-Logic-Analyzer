/* ==========================================================================
   b2-sopos.js  -  SOP / POS Converter (UI)
   All forms come from B.sopPos(); each is re-evaluated on every care row.
   ========================================================================== */
(function () {
  'use strict';
  const UI = window.BLA_B2UI, B = window.BLA_B2, P2 = window.BLA_P2;
  if (!UI || !B || !UI.$('spGo')) return;
  const $ = UI.$, h = P2.h;
  let mode = 'expr';

  const seg = UI.seg($('spMode'), [{ value: 'expr', label: 'Expression' }, { value: 'min', label: 'Minterms Σm' }, { value: 'max', label: 'Maxterms ΠM' }], 'expr', setMode);
  function setMode(v) {
    mode = v;
    $('spExprBox').hidden = v !== 'expr';
    $('spListBox').hidden = v === 'expr';
    $('spListLabel').textContent = v === 'max' ? 'Maxterms' : 'Minterms';
    $('spList').placeholder = v === 'max' ? 'e.g. 0,2,4,5' : 'e.g. 1,3,6,7';
  }

  function run() {
    const msg = $('spMsg'); UI.hide(msg);
    try {
      let input;
      if (mode === 'expr') {
        B.wordOperatorCheck($('spExpr').value);
        input = { mode: 'expr', src: $('spExpr').value };
      } else {
        const n = Number($('spN').value);
        const list = B.S.parseIndexList($('spList').value, n, mode === 'max' ? 'Maxterms' : 'Minterms');
        const dc = B.S.parseIndexList($('spDc').value, n, "Don't-cares");
        input = mode === 'max' ? { mode: 'maxterms', n, maxterms: list, dontCares: dc } : { mode: 'minterms', n, minterms: list, dontCares: dc };
      }
      render(B.sopPos(input));
    } catch (e) { $('spOut').hidden = true; UI.fail(msg, e); }
  }

  function tile(title, kind, text, lits, note) {
    return h('div', { class: 'b2-result-tile' },
      h('div', { class: 'b2-tile-head' }, h('strong', null, title), h('span', { class: 'b2-badge ' + (kind === 'Canonical' ? 'canon' : 'simp') }, kind)),
      h('p', { class: 'mono b2-expr b2-wrapcode' }, 'F = ' + text),
      h('p', { class: 'hint' }, lits),
      note ? h('p', { class: 'hint' }, note) : null,
      h('div', { class: 'p2-actions' }, UI.copyBtn(() => text, 'Copy', 'Copied: ' + title)));
  }

  function render(r) {
    const out = $('spOut'); out.replaceChildren(); out.hidden = false;
    const fmtL = (l) => (l.length ? l.join(', ') : 'none');

    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'Your function'),
      UI.line('Input', r.source), UI.line('Variables', r.vars.join(', ')),
      UI.line('Minterms', r.sigma), UI.line('Maxterms', r.pi),
      r.dontCares.length ? UI.line("Don't-cares", `d(${fmtL(r.dontCares)})`) : null,
      h('div', { class: 'p2-actions' }, UI.copyBtn(() => `${r.sigma}\n${r.pi}`, 'Copy minterm and maxterm lists', 'Copied minterm and maxterm lists'))));

    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'Four forms'),
      h('p', { class: 'hint' }, 'Canonical forms list every variable in every term and mirror the truth table. Simplified forms are the shortest equivalent forms.'),
      h('div', { class: 'b2-tiles' },
        tile('Canonical SOP', 'Canonical', r.canonicalSOP, `${r.minterms.length} minterm${r.minterms.length === 1 ? '' : 's'}, ${B.literalCount(r.canonicalSOP)} literals`),
        tile('Canonical POS', 'Canonical', r.canonicalPOS, `${r.maxterms.length} maxterm${r.maxterms.length === 1 ? '' : 's'}, ${B.literalCount(r.canonicalPOS)} literals`),
        tile('Simplified SOP', 'Simplified', r.simplifiedSOP, `${B.literalCount(r.simplifiedSOP)} literals`, r.simplifiedSOP === r.canonicalSOP ? 'No term could be merged, so the simplified form is the same as the canonical form.' : null),
        tile('Simplified POS', 'Simplified', r.simplifiedPOS, `${B.literalCount(r.simplifiedPOS)} literals`, r.simplifiedPOS === r.canonicalPOS ? 'No sum could be merged, so the simplified form is the same as the canonical form.' : null)),
      h('div', { class: 'p2-actions' }, UI.copyBtn(() => `Canonical SOP: F = ${r.canonicalSOP}\nCanonical POS: F = ${r.canonicalPOS}\nSimplified SOP: F = ${r.simplifiedSOP}\nSimplified POS: F = ${r.simplifiedPOS}`, 'Copy all four forms', 'Copied all four forms'))));

    const cells = r.cells.map((v) => (v === 'X' ? 'X' : v));
    const lab = r.cells.map((v, i) => (v === 1 ? 'm' + i : v === 0 ? 'M' + i : 'd' + i));
    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'Truth table'),
      UI.truthTable(r.vars, [{ head: 'F', vals: cells }, { head: 'Term', vals: lab }], { rowNumbers: true, hi: new Set(r.minterms), label: 'Truth table with minterm and maxterm numbers' }),
      h('p', { class: 'hint small-note' }, 'Highlighted rows are minterms (F = 1). The others are maxterms (F = 0)' + (r.dontCares.length ? " or don't-cares (X)." : '.'))));

    const ol = h('ol', { class: 'ex-steps' });
    r.steps.forEach((s, i) => ol.appendChild(h('li', { class: 'ex-step' },
      h('div', { class: 'ex-step-head' }, h('span', { class: 'ex-num' }, String(i + 1)), h('span', { class: 'ex-law' }, s.title)),
      h('p', { class: 'ex-why' }, s.text),
      s.lines && s.lines.length ? h('ul', { class: 'b2-lines' }, ...s.lines.map((l) => h('li', null, h('code', null, l)))) : null,
      s.result ? UI.line('Result', 'F = ' + s.result, 'ex-result') : null)));
    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'Steps'), ol));

    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'How the conversion works'),
      h('ul', { class: 'p2-list' },
        h('li', null, h('strong', null, 'SOP '), '(sum of products) is an OR of AND terms. Each row where F = 1 gives one product (a minterm).'),
        h('li', null, h('strong', null, 'POS '), '(product of sums) is an AND of OR terms. Each row where F = 0 gives one sum (a maxterm), written so that it is 0 on exactly that row.'),
        h('li', null, h('strong', null, 'Canonical '), 'means complete: every term contains every variable. It is long, but it is unique for a function.'),
        h('li', null, h('strong', null, 'Simplified '), 'forms merge terms. The SOP is found by grouping the 1s (Quine-McCluskey); the POS is found by grouping the 0s and complementing with De Morgan\'s laws.'),
        h('li', null, 'Σm and ΠM lists always use complementary row numbers.'))));

    const vlist = h('ul', { class: 'b2-checks' });
    r.verification.forEach((v) => vlist.appendChild(h('li', { class: v.ok ? 'ok' : 'no' }, h('span', { 'aria-hidden': 'true' }, v.ok ? '✓ ' : '✗ '), `${v.label}: ${v.ok ? 'matches the function on all' : 'MISMATCH on'} ${v.ok ? (r.cells.length - r.dontCares.length) + ' care row' + (r.cells.length - r.dontCares.length === 1 ? '' : 's') : v.badRows.join(', ')}`)));
    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'Checked by evaluation'), vlist,
      h('p', { class: 'hint small-note' }, 'Each form above was typed back into the solver\'s parser and evaluated row by row.')));
    out.scrollIntoView && out.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  $('spGo').addEventListener('click', run);
  ['spExpr', 'spList', 'spDc'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); }));
  $('spClear').addEventListener('click', () => { ['spExpr', 'spList', 'spDc'].forEach((id) => { $(id).value = ''; }); $('spOut').hidden = true; UI.hide($('spMsg')); });
  document.querySelectorAll('[data-sp]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sp;
    seg.set(k); setMode(k);
    if (k === 'expr') $('spExpr').value = b.dataset.v;
    else { $('spN').value = b.dataset.n; $('spList').value = b.dataset.l; $('spDc').value = b.dataset.d || ''; }
    run();
  }));
  setMode('expr');
})();
