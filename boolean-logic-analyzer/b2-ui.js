/* ==========================================================================
   b2-ui.js  -  Phase 2 Batch 2: builds the engine in the browser and provides
   small UI helpers shared by the seven new tools (window.BLA_B2, BLA_B2UI).
   ========================================================================== */
(function () {
  'use strict';
  const P2 = window.BLA_P2, h = P2.h;
  if (!P2 || !window.BLA_B2_CREATE || !window.BLA2) return;

  const S = { tokenize, checkParentheses, parse, evaluate, collectVars, envFor, compileExpression, findPrimeImplicants, simplify, buildKmap, analyzeExpression, parseIndexList, BooleanError, MAX_VARS };
  const B = window.BLA_B2_CREATE(S, window.BLA2);
  window.BLA_B2_EXTEND(B, S, window.BLA2);
  window.BLA_B2 = B;
  const A = window.BLA2;

  const UI = (window.BLA_B2UI = {});
  const $ = (id) => document.getElementById(id);
  UI.$ = $;

  UI.msg = function (el, text, level) {
    el.textContent = text; el.className = 'msg ' + (level === 'warning' ? 'warn' : 'error'); el.hidden = false;
  };
  UI.hide = (el) => { el.hidden = true; };
  /* show an engine/parse error: BooleanErrors are user mistakes, anything else is a bug worth seeing */
  UI.fail = function (el, e) {
    if (B.isBooleanError(e)) UI.msg(el, e.message, e.level);
    else { UI.msg(el, 'Something unexpected went wrong: ' + e.message, 'error'); console.error(e); }
  };

  /* radiogroup of buttons (uses the existing .seg style). Arrow keys move the selection. */
  UI.seg = function (container, items, value, onChange) {
    container.replaceChildren();
    const btns = items.map((it) => {
      const b = h('button', { type: 'button', role: 'radio', 'data-value': String(it.value), 'aria-checked': String(it.value) === String(value) ? 'true' : 'false', tabindex: String(it.value) === String(value) ? '0' : '-1' }, it.label);
      container.appendChild(b); return b;
    });
    const set = (v, fire) => {
      btns.forEach((b) => { const on = b.dataset.value === String(v); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
      if (fire) onChange(items.find((i) => String(i.value) === String(v)).value);
    };
    btns.forEach((b, i) => {
      b.addEventListener('click', () => set(b.dataset.value, true));
      b.addEventListener('keydown', (e) => {
        let j = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % btns.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + btns.length) % btns.length;
        if (j !== null) { e.preventDefault(); btns[j].focus(); set(btns[j].dataset.value, true); }
      });
    });
    return { set: (v) => set(v, false), get: () => (btns.find((b) => b.getAttribute('aria-checked') === 'true') || {}).dataset.value };
  };

  /* p2-tab style tabs with panels. tabs: [{key, btn, panel}] */
  UI.tabs = function (items, onShow) {
    const show = (key) => {
      items.forEach((t) => {
        const on = t.key === key;
        t.btn.classList.toggle('active', on); t.btn.setAttribute('aria-selected', on ? 'true' : 'false'); t.btn.tabIndex = on ? 0 : -1;
        t.panel.hidden = !on;
      });
      if (onShow) onShow(key);
    };
    items.forEach((t, i) => {
      t.btn.addEventListener('click', () => show(t.key));
      t.btn.addEventListener('keydown', (e) => {
        let j = null;
        if (e.key === 'ArrowRight') j = (i + 1) % items.length; else if (e.key === 'ArrowLeft') j = (i - 1 + items.length) % items.length;
        if (j !== null) { e.preventDefault(); items[j].btn.focus(); show(items[j].key); }
      });
    });
    return show;
  };

  UI.code = (text, cls) => h('code', { class: 'ex-code ' + (cls || '') }, text);
  UI.line = (label, text, cls) => h('div', { class: 'ex-line ' + (cls || '') }, h('span', { class: 'ex-k' }, label), UI.code(text));
  UI.copyBtn = (getText, label, okMsg) => h('button', { type: 'button', class: 'btn small', onclick: () => P2.copy(typeof getText === 'function' ? getText() : getText, okMsg || 'Copied') }, label || 'Copy');

  /* truth table: columns [{head, vals}] after the input columns. markRows: Set of row indexes to highlight */
  UI.truthTable = function (vars, cols, opts) {
    opts = opts || {};
    const n = vars.length, total = 1 << n;
    const t = h('table', { class: 'data-table b2-tt', 'aria-label': opts.label || 'Truth table' });
    const head = h('tr', null);
    if (opts.rowNumbers) head.appendChild(h('th', { scope: 'col' }, '#'));
    vars.forEach((v) => head.appendChild(h('th', { scope: 'col' }, v)));
    cols.forEach((c) => head.appendChild(h('th', { scope: 'col' }, c.head)));
    t.appendChild(h('thead', null, head));
    const body = h('tbody', null);
    for (let i = 0; i < total; i++) {
      if (opts.only && !opts.only.has(i)) continue;
      const tr = h('tr', { class: (opts.mark && opts.mark.has(i) ? 'b2-bad ' : '') + (opts.hi && opts.hi.has(i) ? 'b2-hi' : '') });
      if (opts.rowNumbers) tr.appendChild(h('td', { class: 'b2-rownum' }, String(i)));
      for (let k = 0; k < n; k++) tr.appendChild(h('td', null, String((i >> (n - 1 - k)) & 1)));
      cols.forEach((c) => { const v = c.vals[i]; tr.appendChild(h('td', { class: v === 'X' ? 'b2-x' : v === 1 ? 'b2-one' : '' }, String(v))); });
      body.appendChild(tr);
    }
    t.appendChild(body);
    return h('div', { class: 'scroll' }, t);
  };

  /* circuit drawing from a gate tree (Batch 1 renderer) */
  UI.circuitSVG = function (tree, env, opts) {
    const lay = A.layoutCircuit(tree);
    return A.renderCircuitSVG(lay, P2.pal(), env || null, Object.assign({ aria: 'Logic circuit diagram' }, opts || {}));
  };
  UI.circuitBox = function (tree, env, opts) {
    const d = h('div', { class: 'dg-svg scroll', tabindex: '0', 'aria-label': (opts && opts.aria) || 'Logic circuit diagram' });
    d.innerHTML = UI.circuitSVG(tree, env, opts);
    return d;
  };
  /* input switches (Batch 1 .sw style). onChange(env) is called with {A:true,...} */
  UI.switches = function (vars, onChange) {
    const env = {}; vars.forEach((v) => { env[v] = false; });
    const row = h('div', { class: 'sw-row', role: 'group', 'aria-label': 'Input switches' });
    vars.forEach((v) => {
      const val = h('span', { class: 'sw-val' }, '0');
      const b = h('button', { type: 'button', class: 'sw', 'aria-pressed': 'false', 'aria-label': `Input ${v}: 0. Press to toggle.` }, h('span', null, v), val);
      b.addEventListener('click', () => {
        env[v] = !env[v];
        b.classList.toggle('on', env[v]); b.setAttribute('aria-pressed', env[v] ? 'true' : 'false'); val.textContent = env[v] ? '1' : '0';
        b.setAttribute('aria-label', `Input ${v}: ${env[v] ? 1 : 0}. Press to toggle.`);
        onChange(env);
      });
      row.appendChild(b);
    });
    return { el: row, env };
  };

  /* modules register a repaint so circuits follow the light/dark theme */
  UI.themeHooks = [];
  UI.onTheme = (f) => { UI.themeHooks.push(f); };
  P2.onTheme(() => UI.themeHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } }));

  /* ---------- figures and questions (used by the Laws practice and the Arena) ---------- */
  UI.figure = function (fig) {
    if (!fig) return null;
    if (fig.kind === 'table') {
      const t = h('table', { class: 'data-table b2-tt', 'aria-label': 'Truth table' });
      t.appendChild(h('thead', null, h('tr', null, ...fig.headers.map((x) => h('th', { scope: 'col' }, x)))));
      t.appendChild(h('tbody', null, ...fig.rows.map((r) => h('tr', null, ...r.map((c) => h('td', null, c))))));
      return h('div', { class: 'b2-fig scroll' }, t);
    }
    if (fig.kind === 'kmap') {
      const g = B.kmGeo(fig.n), grid = g.layers[0].grid;
      const t = h('table', { class: 'kmap b2-mini-kmap', 'aria-label': `${fig.n}-variable K-map` });
      t.appendChild(h('thead', null, h('tr', null, h('th', { class: 'corner' }, g.rowVars.join('') + '\\' + g.colVars.join('')), ...g.colLabels.map((c) => h('th', { scope: 'col' }, c)))));
      t.appendChild(h('tbody', null, ...grid.map((row, r) => h('tr', null, h('th', { scope: 'row' }, g.rowLabels[r]),
        ...row.map((m) => { const v = fig.ones.includes(m) ? '1' : fig.dcs && fig.dcs.includes(m) ? 'X' : '0'; return h('td', { class: v === '1' ? 'b2-km1' : '' }, h('span', { class: 'b2-km-idx' }, String(m)), h('span', { class: 'b2-km-val' }, v)); })))));
      return h('div', { class: 'b2-fig scroll' }, t);
    }
    if (fig.kind === 'circuit') {
      const box = UI.circuitBox(fig.tree, null, { aria: 'Circuit diagram for the question', outLabel: 'F' });
      UI.onTheme(() => { if (box.isConnected) box.innerHTML = UI.circuitSVG(fig.tree, null, { aria: 'Circuit diagram for the question', outLabel: 'F' }); });
      return box;
    }
    return null;
  };

  /* returns { el, reveal(result) }. onSubmit(answer) must return the result of B.checkAnswer (or null when invalid). */
  UI.question = function (q, onSubmit, locked) {
    const root = h('div', { class: 'b2-q' });
    const cat = (B.ARENA_CATEGORIES.find((c) => c.key === q.category) || {}).label || q.category;
    root.appendChild(h('p', { class: 'b2-q-meta' }, h('span', { class: 'b2-badge' }, cat), h('span', { class: 'b2-badge lvl' + q.level }, B.ARENA_LEVELS[q.level]), h('span', { class: 'b2-pts' }, q.points + (q.points === 1 ? ' point' : ' points'))));
    root.appendChild(h('p', { class: 'b2-q-prompt' }, q.prompt));
    const fig = UI.figure(q.figure); if (fig) root.appendChild(fig);
    const fb = h('div', { class: 'b2-feedback', 'aria-live': 'polite' });
    let done = false;
    const btns = [];
    let input = null;
    const finish = (res) => {
      done = true;
      btns.forEach((b, i) => {
        b.disabled = true;
        if (q.type === 'mcq') {
          if (i === q.answer) { b.classList.add('good'); b.appendChild(h('span', { class: 'b2-mark' }, ' \u2713 correct answer')); }
          else if (i === res.chosen) { b.classList.add('bad'); b.appendChild(h('span', { class: 'b2-mark' }, ' \u2717 your answer')); }
        }
      });
      if (input) { input.disabled = true; sub.disabled = true; }
      fb.replaceChildren(h('div', { class: 'b2-fb ' + (res.correct ? 'good' : 'bad') },
        h('strong', null, res.correct ? `Correct! +${res.points} point${res.points === 1 ? '' : 's'}` : 'Not quite. No points for this one.'),
        res.note ? h('p', null, res.note) : null,
        q.type === 'input' && !res.correct ? h('p', null, 'A correct answer: ', h('code', { class: 'ex-code' }, q.expectedText)) : null,
        h('p', null, q.explanation)));
    };
    let sub = null;
    if (q.type === 'mcq') {
      const list = h('div', { class: 'b2-opts-list', role: 'group', 'aria-label': 'Answer options' });
      q.options.forEach((o, i) => {
        const b = h('button', { type: 'button', class: 'b2-opt' }, h('span', { class: 'b2-opt-k' }, String.fromCharCode(65 + i)), h('span', { class: 'b2-opt-t' }, o));
        b.addEventListener('click', () => {
          if (done) return;
          const res = onSubmit(i); if (!res) return;
          res.chosen = i; finish(res);
        });
        btns.push(b); list.appendChild(b);
      });
      root.appendChild(list);
    } else {
      input = h('input', { type: 'text', class: 'b2-answer', placeholder: q.placeholder || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer' });
      const msg = h('div', { class: 'msg', role: 'alert', hidden: true });
      const go = () => {
        if (done) return;
        const res = onSubmit(input.value);
        if (!res) return;
        if (res.valid === false) { UI.msg(msg, res.message, 'warning'); return; }
        msg.hidden = true; finish(res);
      };
      sub = h('button', { type: 'button', class: 'btn primary', onclick: go }, 'Check answer');
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      root.appendChild(h('div', { class: 'row' }, input, sub));
      root.appendChild(msg);
    }
    root.appendChild(fb);
    return { el: root, focus: () => { if (input) input.focus(); else if (btns[0]) btns[0].focus(); } };
  };

  UI.ready = true;
})();
