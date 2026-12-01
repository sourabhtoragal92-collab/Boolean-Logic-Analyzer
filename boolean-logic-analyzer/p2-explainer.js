/* ==========================================================================
   p2-explainer.js  -  Step-by-Step Boolean Algebra Explainer (UI)
   The steps come from BLA2.explain() in p2-core.js; every one is verified
   against the truth table before it is shown.
   ========================================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const P2 = window.BLA_P2, h = P2.h;
  if (!$('exInput')) return;

  function showMsg(text, level) {
    const m = $('exMsg');
    m.textContent = text; m.className = 'msg ' + (level === 'warning' ? 'warn' : 'error'); m.hidden = false;
  }
  function hideMsg() { $('exMsg').hidden = true; }

  function exprLine(label, text, cls) {
    return h('div', { class: 'ex-line ' + (cls || '') }, h('span', { class: 'ex-k' }, label), h('code', { class: 'ex-code' }, text));
  }

  function render(r) {
    const out = $('exOut');
    out.replaceChildren();
    out.hidden = false;

    // summary
    const sum = h('div', { class: 'card ex-summary' },
      h('h2', null, 'Your expression'),
      exprLine('F =', r.original),
      h('p', { class: 'hint' }, `Variables: ${r.vars.join(', ') || 'none'}. Every step below was checked on all ${1 << r.vars.length} input combination${r.vars.length === 0 ? '' : 's'} to be sure it does not change the function.`));
    out.appendChild(sum);

    // steps
    const card = h('div', { class: 'card' }, h('h2', null, r.steps.length ? `Steps (${r.steps.length})` : 'Steps'));
    if (!r.steps.length) {
      card.appendChild(h('p', null, r.verdict === 'already'
        ? 'No law applies: this expression is already in its simplest form.'
        : 'None of the ten Boolean-algebra laws applies directly to this expression.'));
    } else {
      const ol = h('ol', { class: 'ex-steps' });
      r.steps.forEach((s, i) => {
        const li = h('li', { class: 'ex-step' },
          h('div', { class: 'ex-step-head' }, h('span', { class: 'ex-num' }, String(i + 1)), h('span', { class: 'ex-law' }, s.law)),
          exprLine('Previous', s.before),
          s.from !== s.before ? h('div', { class: 'ex-line ex-focus' }, h('span', { class: 'ex-k' }, 'Applied to'), h('code', { class: 'ex-code' }, s.from + '  →  ' + s.to)) : null,
          h('p', { class: 'ex-why' }, h('strong', null, 'Why: '), s.why),
          exprLine('Result', s.after, 'ex-result'));
        ol.appendChild(li);
      });
      card.appendChild(ol);
      card.appendChild(h('p', { class: 'hint small-note' }, 'Brackets around the same operator, such as A+(B+C), are merged using the Associative Law without a separate step each time. "Commutative Law" steps only reorder operands so that a law can be applied to neighbours.'));
    }
    out.appendChild(card);

    // result
    const res = h('div', { class: 'card ex-final' }, h('h2', null, 'Simplified result'));
    res.appendChild(h('p', { class: 'big mono' }, 'F = ' + r.final));
    const actions = h('div', { class: 'p2-actions' },
      h('button', { type: 'button', class: 'btn small primary', onclick: () => P2.copy(r.final, 'Copied: ' + r.final) }, 'Copy result'),
      h('button', { type: 'button', class: 'btn small', onclick: () => { P2.go('#diagram'); setTimeout(() => P2.openDiagram && P2.openDiagram(r.final), 0); } }, 'Draw this circuit'));
    res.appendChild(actions);

    if (r.truncated) {
      res.appendChild(h('p', { class: 'msg warn ex-note' }, 'Stopped early: the explainer reached its safety limit of steps. The steps shown are all valid, but the result may not be fully simplified.'));
    }
    if (r.verdict === 'longer') {
      res.appendChild(h('div', { class: 'ex-note-box' },
        h('p', null, h('strong', null, 'Honest note: '), `the basic algebra laws stopped at ${r.final} (${r.finalLiterals} literals). The solver's Quine-McCluskey method finds a shorter equivalent form:`),
        h('p', { class: 'mono' }, 'F = ' + r.minimal + `  (${r.minimalLiterals} literals)`),
        h('p', { class: 'hint' }, 'Reaching it by algebra needs extra ideas such as the consensus theorem, which are not among the ten laws, so no invented steps are shown. You can see the grouping in the Solver or in the K-map Learning Mode.'),
        h('div', { class: 'p2-actions' },
          h('button', { type: 'button', class: 'btn small', onclick: () => P2.copy(r.minimal, 'Copied: ' + r.minimal) }, 'Copy minimal form'),
          h('button', { type: 'button', class: 'btn small', onclick: () => { P2.go('#app'); setTimeout(() => { $('tabExpr').click(); $('exprInput').value = r.src; $('solveBtn').click(); }, 60); } }, 'Open in Solver'))));
    } else if (r.verdict === 'minimal') {
      res.appendChild(h('p', { class: 'status tautology' }, 'This is as small as the solver\'s minimal form (same number of literals).'));
    }
    if (r.status === 'tautology') res.appendChild(h('p', { class: 'status tautology' }, 'The expression is a tautology: it is 1 for every input.'));
    if (r.status === 'contradiction') res.appendChild(h('p', { class: 'status tautology' }, 'The expression is a contradiction: it is 0 for every input.'));
    out.appendChild(res);
  }

  function run() {
    hideMsg();
    try {
      const r = window.BLA2.explain($('exInput').value);
      render(r);
      P2.toast('Explained in ' + r.steps.length + ' step' + (r.steps.length === 1 ? '' : 's'), 'success', 1800);
      const t = $('exOut').getBoundingClientRect().top;
      if (t > window.innerHeight * 0.6) window.scrollTo({ top: window.scrollY + t - 90, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } catch (e) {
      $('exOut').hidden = true;
      if (window.BLA2.isBooleanError(e)) showMsg(e.message, e.level);
      else { console.error(e); showMsg('Sorry, something went wrong while explaining this expression: ' + e.message, 'error'); }
    }
  }

  $('exBtn').addEventListener('click', run);
  $('exInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  $('exClear').addEventListener('click', () => { $('exInput').value = ''; $('exOut').hidden = true; $('exOut').replaceChildren(); hideMsg(); $('exInput').focus(); });
  document.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => { $('exInput').value = b.getAttribute('data-ex'); run(); }));
  P2.openExplainer = (expr) => { $('exInput').value = expr; run(); };
})();
