/* ==========================================================================
   b2-laws.js  -  Boolean Algebra Laws Playground (UI)
   Transformations come from B.findApplications(); each one is proved equal
   on every input row by B.applyTransformation() before it is accepted.
   ========================================================================== */
(function () {
  'use strict';
  const UI = window.BLA_B2UI, B = window.BLA_B2, P2 = window.BLA_P2;
  if (!UI || !B || !UI.$('lwInput')) return;
  const $ = UI.$, h = P2.h;

  const st = { start: null, cur: null, history: [], filter: 'all', last: null, showTable: false };

  /* ---------- tabs ---------- */
  const show = UI.tabs([
    { key: 'ref', btn: $('lwTabRef'), panel: $('lwPanelRef') },
    { key: 'play', btn: $('lwTabPlay'), panel: $('lwPanelPlay') },
    { key: 'prac', btn: $('lwTabPrac'), panel: $('lwPanelPrac') },
  ], (k) => { if (k === 'prac' && !quiz.q) nextQuestion(); });

  /* ---------- reference cards ---------- */
  function buildCards() {
    const grid = $('lwCards'); grid.replaceChildren();
    B.LAW_INFO.forEach((l, i) => {
      const card = h('article', { class: 'card b2-law' },
        h('h3', { class: 'b2-law-name' }, h('span', { class: 'ex-num' }, String(i + 1)), l.name),
        h('div', { class: 'b2-forms' }, ...l.forms.map((f) => h('code', { class: 'ex-code' }, f))),
        h('p', { class: 'b2-plain' }, l.plain),
        h('p', { class: 'b2-ex-head' }, 'Before and after'),
        ...l.examples.map(([b, a]) => h('div', { class: 'b2-ex' },
          h('code', { class: 'ex-code' }, b), h('span', { class: 'b2-arrow', 'aria-label': 'becomes' }, '→'), h('code', { class: 'ex-code ex-result-code' }, a),
          h('button', { type: 'button', class: 'btn small ghost', 'aria-label': `Try ${b} in the playground`, onclick: () => { $('lwInput').value = b; load(b); show('play'); $('lwInput').focus(); } }, 'Try it'))));
      grid.appendChild(card);
    });
  }

  /* ---------- playground ---------- */
  function lawOptions() {
    const sel = $('lwFilter'); sel.replaceChildren(h('option', { value: 'all' }, 'All laws'));
    B.LAW_INFO.forEach((l) => sel.appendChild(h('option', { value: l.key }, l.name)));
    sel.value = st.filter;
  }
  function load(src) {
    const msg = $('lwMsg'); UI.hide(msg);
    try {
      B.wordOperatorCheck(src);
      const c = B.compile(src, 8);
      st.start = c.ast; st.cur = c.ast; st.history = []; st.last = null; st.showTable = false;
      $('lwWork').hidden = false;
      render();
    } catch (e) { $('lwWork').hidden = true; UI.fail(msg, e); }
  }
  function marked(parts) {
    return h('span', { class: 'b2-marked' }, parts.before, h('mark', null, parts.mark), parts.after);
  }
  function render() {
    $('lwCurrent').textContent = 'F = ' + B.print(st.cur, true);
    $('lwUndo').disabled = !st.history.length;
    $('lwReset').disabled = !st.history.length;

    // what just changed
    const ch = $('lwChange'); ch.replaceChildren();
    const v = $('lwVerify');
    if (st.last) {
      const L = st.last;
      ch.appendChild(h('div', { class: 'ex-step b2-last' },
        h('div', { class: 'ex-step-head' }, h('span', { class: 'ex-law' }, B.lawName(L.app.law)), h('code', { class: 'ex-code' }, L.app.label)),
        h('div', { class: 'ex-line' }, h('span', { class: 'ex-k' }, 'Before'), h('code', { class: 'ex-code' }, marked(L.pBefore))),
        h('div', { class: 'ex-line ex-result' }, h('span', { class: 'ex-k' }, 'After'), h('code', { class: 'ex-code' }, marked(L.pAfter))),
        h('p', { class: 'ex-why' }, h('strong', null, 'What changed: '), `${L.app.before}  became  ${L.app.after}.`)));
      const c = L.check;
      v.className = 'status tautology';
      v.textContent = `✓ Verified: before and after give the same output on all ${1 << c.vars.length} input combination${c.vars.length === 0 ? '' : 's'} (variables: ${c.vars.join(', ') || 'none'}).`;
      const tbtn = h('button', { type: 'button', class: 'btn small ghost', 'aria-expanded': String(st.showTable), onclick: () => { st.showTable = !st.showTable; render(); } }, st.showTable ? 'Hide truth table' : 'Show truth table');
      ch.appendChild(h('p', null, tbtn));
      if (st.showTable) ch.appendChild(UI.truthTable(c.vars, [{ head: 'Before', vals: c.ta }, { head: 'After', vals: c.tb }], { label: 'Before and after truth tables' }));
    } else {
      v.className = 'status'; v.textContent = 'This is your starting expression. Choose a law below to transform it.';
    }

    // applicable transformations
    const box = $('lwApps'); box.replaceChildren();
    let apps = B.findApplications(st.cur);
    if (st.filter !== 'all') apps = apps.filter((a) => a.law === st.filter);
    if (!apps.length) {
      box.appendChild(h('p', { class: 'hint' }, st.filter === 'all' ? 'None of the ten laws matches anywhere in this expression right now. It may already be as simple as these laws can make it, or you can undo a step and try a different one.'
        : `The ${B.lawName(st.filter)} does not match anywhere in this expression. Choose "All laws" to see what can be applied.`));
    }
    B.LAW_INFO.forEach((law) => {
      const mine = apps.filter((a) => a.law === law.key);
      if (!mine.length) return;
      const grp = h('div', { class: 'b2-app-group' }, h('h3', { class: 'p2-h3' }, law.name));
      const list = h('div', { class: 'b2-app-list' });
      mine.forEach((a) => {
        const b = h('button', { type: 'button', class: 'b2-app', 'aria-label': `${law.name}: ${a.label}. Change ${a.before} into ${a.after}` },
          h('span', { class: 'b2-app-rule' }, a.label),
          h('span', { class: 'b2-app-change' }, h('code', null, a.before), h('span', { 'aria-hidden': 'true' }, ' → '), h('code', null, a.after)));
        b.addEventListener('click', () => apply(a));
        list.appendChild(b);
      });
      grp.appendChild(list); box.appendChild(grp);
    });

    // history
    const hist = $('lwHistory'); hist.replaceChildren();
    if (!st.history.length) hist.appendChild(h('li', { class: 'hint' }, 'No steps yet.'));
    st.history.forEach((s, i) => hist.appendChild(h('li', { class: 'ex-step' },
      h('div', { class: 'ex-step-head' }, h('span', { class: 'ex-num' }, String(i + 1)), h('span', { class: 'ex-law' }, B.lawName(s.app.law)), h('code', { class: 'ex-code' }, s.app.label)),
      UI.line('Before', B.print(s.beforeAst, true)), UI.line('After', B.print(s.afterAst, true), 'ex-result'))));
  }
  function apply(app) {
    try {
      const beforeAst = st.cur;
      const r = B.applyTransformation(beforeAst, app);          // throws if it were not equivalent
      st.history.push({ app, beforeAst, afterAst: r.ast });
      st.last = { app, check: r.check, pBefore: B.printMarked(beforeAst, app.path), pAfter: B.printMarked(r.ast, app.path) };
      st.cur = r.ast; st.showTable = false;
      render();
      $('lwCurrent').focus && $('lwCurrent').setAttribute('tabindex', '-1');
    } catch (e) { UI.fail($('lwMsg'), e); }
  }
  function undo() {
    if (!st.history.length) return;
    const s = st.history.pop();
    st.cur = s.beforeAst;
    const prev = st.history[st.history.length - 1];
    st.last = prev ? { app: prev.app, check: B.equivalent(prev.beforeAst, prev.afterAst), pBefore: B.printMarked(prev.beforeAst, prev.app.path), pAfter: B.printMarked(prev.afterAst, prev.app.path) } : null;
    st.showTable = false; render();
  }

  $('lwLoad').addEventListener('click', () => load($('lwInput').value));
  $('lwInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') load($('lwInput').value); });
  $('lwClear').addEventListener('click', () => { $('lwInput').value = ''; $('lwWork').hidden = true; UI.hide($('lwMsg')); $('lwInput').focus(); });
  $('lwUndo').addEventListener('click', undo);
  $('lwReset').addEventListener('click', () => { st.cur = st.start; st.history = []; st.last = null; render(); });
  $('lwCopy').addEventListener('click', () => P2.copy(B.print(st.cur), 'Copied: ' + B.print(st.cur)));
  $('lwFilter').addEventListener('change', (e) => { st.filter = e.target.value; render(); });
  document.querySelectorAll('[data-lw]').forEach((b) => b.addEventListener('click', () => { $('lwInput').value = b.dataset.lw; load(b.dataset.lw); }));

  /* ---------- practice: generated "name the law" questions ---------- */
  const quiz = { level: 1, q: null, right: 0, total: 0, seed: (Date.now() >>> 0) % 1000003, locked: false };
  const lvl = UI.seg($('lwLevel'), [{ value: 1, label: 'Beginner' }, { value: 2, label: 'Intermediate' }, { value: 3, label: 'Advanced' }], 1, (v) => { quiz.level = Number(v); nextQuestion(); });
  function score() { $('lwScore').textContent = `Score ${quiz.right} / ${quiz.total}`; }
  function nextQuestion() {
    quiz.seed = (quiz.seed * 1103515245 + 12345) >>> 0;
    const q = B.genQuestion(B.makeRng(quiz.seed), 'laws', quiz.level, 'lw');
    const err = B.validateQuestion(q);
    if (err) { console.error('question check failed', err); return nextQuestion(); }
    quiz.q = q; quiz.answered = false;
    const body = $('lwQuiz'); body.replaceChildren();
    const view = UI.question(q, (ans) => {
      const res = B.checkAnswer(q, ans);
      quiz.total++; if (res.correct) quiz.right++;
      score();
      body.appendChild(h('p', null, h('button', { type: 'button', class: 'btn primary', id: 'lwNext', onclick: nextQuestion }, 'Next question')));
      setTimeout(() => { const n = $('lwNext'); if (n) n.focus(); }, 0);
      return res;
    });
    body.appendChild(view.el);
    score();
  }

  buildCards(); lawOptions(); score();
})();
