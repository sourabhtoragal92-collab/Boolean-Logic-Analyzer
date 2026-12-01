/* ==========================================================================
   features.js  -  Phase 1 additions (loaded after script.js)
   Welcome page + navigation, light/dark theme, notifications, Quick Guide
   dialog, recent-solutions history, copy and CSV export.

   It talks to the original solver only through:
     - the 'bla:solved' / 'bla:cleared' events fired by script.js
     - normal DOM actions (setting input values and clicking the real buttons)
   so the solver algorithms are never touched.
   ========================================================================== */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Shared auth state (filled in by auth.js). */
  const STATE = (window.BLA_STATE = { configured: false, canSignIn: false, ready: false, user: null, note: '' });

  /* ---------- safe localStorage ---------- */
  const store = {
    get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };

  /* ==========================================================================
     Notifications
     ========================================================================== */
  function toast(message, type, ms) {
    const box = $('toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = 'toast ' + (type || 'info');
    t.setAttribute('role', type === 'error' ? 'alert' : 'status');
    const span = document.createElement('span');
    span.textContent = message;
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.textContent = '\u00d7';
    t.append(span, close);
    box.appendChild(t);
    while (box.children.length > 4) box.firstElementChild.remove();
    let gone = false;
    const remove = () => {
      if (gone) return; gone = true;
      t.classList.add('out');
      setTimeout(() => t.remove(), reduceMotion() ? 0 : 250);
    };
    close.addEventListener('click', remove);
    setTimeout(remove, ms || (type === 'error' ? 5500 : 3000));
  }

  /* ==========================================================================
     Theme (dark / light) - saved in localStorage, defaults to the OS setting
     ========================================================================== */
  function currentTheme() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070d1f' : '#e6ecfa');
    document.querySelectorAll('.theme-toggle').forEach((b) => {
      b.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      b.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      b.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    });
  }

  function initTheme() {
    applyTheme(currentTheme());
    document.querySelectorAll('.theme-toggle').forEach((b) =>
      b.addEventListener('click', () => {
        const next = currentTheme() === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        store.set('bla.theme', next);
        toast(next === 'dark' ? 'Dark mode on' : 'Light mode on', 'info', 1600);
      }));
    // Follow the OS setting live, but only while the user has not chosen a theme.
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: light)');
      const onChange = (e) => { if (!store.get('bla.theme')) applyTheme(e.matches ? 'light' : 'dark'); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  /* ==========================================================================
     Dialogs (native <dialog>: focus trap + Esc come for free)
     ========================================================================== */
  function openDialog(id) {
    const d = $(id);
    if (!d) return;
    if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); }
    else d.setAttribute('open', '');
  }
  function closeDialog(id) {
    const d = $(id);
    if (!d) return;
    if (typeof d.close === 'function') { if (d.open) d.close(); }
    else d.removeAttribute('open');
  }
  function initDialogs() {
    document.querySelectorAll('dialog.modal').forEach((d) => {
      d.addEventListener('click', (e) => { if (e.target === d) closeDialog(d.id); });   // click on backdrop
    });
    document.querySelectorAll('[data-close-dialog]').forEach((b) =>
      b.addEventListener('click', () => closeDialog(b.closest('dialog').id)));
    document.querySelectorAll('[data-open-guide]').forEach((b) =>
      b.addEventListener('click', () => openDialog('guideDialog')));
  }
  function openSignIn() {
    const st = $('authStatus');
    if (st) { st.textContent = ''; st.className = 'auth-status'; }
    // Say up front if sign-in cannot work yet.
    if (!STATE.configured) setAuthStatus('Sign-in is not configured yet. Follow SETUP_AUTH.md, or continue as a guest.', 'error');
    else if (STATE.note) setAuthStatus(STATE.note, 'error');
    openDialog('signinDialog');
  }
  function setAuthStatus(text, kind) {
    const st = $('authStatus');
    if (!st) return;
    st.textContent = text || '';
    st.className = 'auth-status' + (kind ? ' ' + kind : '');
  }

  /* ==========================================================================
     Views: welcome page  <->  solver
     ========================================================================== */
  function requiresLogin() {
    const cfg = window.APP_CONFIG || {};
    // Only enforce when sign-in can actually work, so a half-configured site never locks you out.
    return cfg.REQUIRE_LOGIN === true && STATE.canSignIn;
  }
  function canEnterApp() { return !requiresLogin() || !!STATE.user; }

  /* Phase 2: more views. hash -> view name (the original two are '#home' and '#app'). */
  const HASH_VIEW = { '#app': 'app', '#dashboard': 'dashboard', '#learn': 'learn', '#explainer': 'explainer',
    '#diagram': 'diagram', '#kmap-lab': 'kmaplab', '#simulator': 'simulator',
    '#laws': 'laws', '#sop-pos': 'sopos', '#nand-nor': 'nandnor', '#kmap-5-6': 'kmap56', '#arena': 'arena',
    '#equivalence': 'equiv', '#verilog': 'verilog', '#studio-3d': 'studio3d' };
  const VIEW_HASH = { landing: '#home', app: '#app', dashboard: '#dashboard', learn: '#learn', explainer: '#explainer',
    diagram: '#diagram', kmaplab: '#kmap-lab', simulator: '#simulator',
    laws: '#laws', sopos: '#sop-pos', nandnor: '#nand-nor', kmap56: '#kmap-5-6', arena: '#arena', equiv: '#equivalence', verilog: '#verilog', studio3d: '#studio-3d' };
  const VIEW_TITLE = { landing: 'Boolean Logic Analyzer & K-map Solver', app: 'Solver - Boolean Logic Analyzer & K-map Solver',
    dashboard: 'Dashboard - Boolean Logic Analyzer', learn: 'Learn / Explore - Boolean Logic Analyzer',
    explainer: 'Step-by-Step Explainer - Boolean Logic Analyzer', diagram: 'Logic Diagram Generator - Boolean Logic Analyzer',
    kmaplab: 'K-map Learning Mode - Boolean Logic Analyzer', simulator: 'Circuit Simulator - Boolean Logic Analyzer',
    laws: 'Laws Playground - Boolean Logic Analyzer', sopos: 'SOP / POS Converter - Boolean Logic Analyzer', nandnor: 'NAND / NOR Converter - Boolean Logic Analyzer',
    kmap56: '5- and 6-variable K-maps - Boolean Logic Analyzer', arena: 'Practice Arena - Boolean Logic Analyzer', equiv: 'Equivalence Checker - Boolean Logic Analyzer', verilog: 'Verilog Generator - Boolean Logic Analyzer', studio3d: '3D Logic Studio - Boolean Logic Analyzer' };

  let lastView = null;
  function showView(name, focus) {
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-' + name; });
    document.title = VIEW_TITLE[name] || VIEW_TITLE.landing;
    if (lastView !== name) {
      window.scrollTo(0, 0);
      if (focus) {
        const view = $('view-' + name);
        const h = $(name === 'app' ? 'appTitle' : name === 'landing' ? 'landingTitle' : name + 'Title') || (view && view.querySelector('h1'));
        if (h) h.focus({ preventScroll: true });
      }
    }
    lastView = name;
    document.dispatchEvent(new CustomEvent('bla:view', { detail: { name } }));
  }

  /* Decide what to show from the URL hash: #app = solver, #dashboard / #learn / ... = tools, anything else = welcome page. */
  function route(focus) {
    const target = HASH_VIEW[location.hash];
    if (target && requiresLogin() && !STATE.ready) { showView('landing', false); return; }   // waiting for auth check
    if (target && canEnterApp()) { showView(target, focus); return; }
    if (target && !canEnterApp()) { toast('Please sign in to open the solver.', 'warn'); }
    showView('landing', focus);
  }
  function go(name) {
    const target = VIEW_HASH[name] || '#home';
    if (location.hash === target) route(true);
    else location.hash = target;      // triggers hashchange -> route
  }

  /* Update every piece of UI that depends on who is signed in. */
  function renderAuthUI() {
    const user = STATE.user;
    const req = requiresLogin();

    // Landing page buttons
    $('landingSignIn').hidden = !!user;
    $('landingOpen').hidden = !user;
    $('landingGuest').hidden = req || !!user;
    $('navSignIn').hidden = !!user;

    const note = $('landingAuthNote');
    note.className = 'auth-note';
    note.replaceChildren();
    if (user) {
      note.append('Signed in as ');
      const s = document.createElement('strong');
      s.textContent = user.name || user.email || 'your account';
      note.appendChild(s);
      note.append('.');
    } else if (!STATE.configured) {
      note.classList.add('warn');
      note.textContent = 'Sign-in is not configured yet (see SETUP_AUTH.md). Guest access works fully.';
    } else if (STATE.note) {
      note.classList.add('warn');
      note.textContent = STATE.note + (req ? '' : ' You can still continue as a guest.');
    } else if (req && !STATE.ready) {
      note.textContent = 'Checking sign-in status\u2026';
    } else if (req) {
      note.textContent = 'Please sign in to use the solver.';
    }

    // App bar
    $('userChip').hidden = !user;
    $('guestChip').hidden = !!user;
    $('appSignIn').hidden = !!user;
    $('signOutBtn').hidden = !user;
    if (user) {
      $('userName').textContent = user.name || 'Signed in';
      $('userEmail').textContent = user.email || '';
      const av = $('userAvatar');
      av.replaceChildren();
      const initial = (user.name || user.email || '?').trim().charAt(0).toUpperCase();
      if (user.photo) {
        const img = document.createElement('img');
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => { av.replaceChildren(document.createTextNode(initial)); });
        img.src = user.photo;
        av.appendChild(img);
      } else av.textContent = initial;
    }
    route(false);
  }

  function initViews() {
    window.addEventListener('hashchange', () => route(true));
    $('landingGuest').addEventListener('click', () => go('dashboard'));
    $('landingOpen').addEventListener('click', () => go('dashboard'));
    $('landingSignIn').addEventListener('click', openSignIn);
    $('navSignIn').addEventListener('click', openSignIn);
    $('appSignIn').addEventListener('click', openSignIn);
    $('signinGuestBtn').addEventListener('click', () => {
      if (requiresLogin()) { setAuthStatus('Sign-in is required on this site.', 'error'); return; }
      closeDialog('signinDialog'); go('dashboard');
    });
    $('signinGuestBtn').hidden = false;
    $('goHistoryBtn').addEventListener('click', () => {
      const c = $('historyCard');
      c.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    });
    // Brand links: keep them as real links but avoid a stale "#home" when already there.
    document.querySelectorAll('a.brand').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault(); go('landing');
    }));
  }

  /* ==========================================================================
     Last solved result (for copy / export)
     ========================================================================== */
  let LAST = null;

  function truthRows(a) {
    const rows = [['m'].concat(a.vars, ['F'])];
    a.cells.forEach((val, i) => {
      const env = envFor(a.vars, i);                 // envFor comes from script.js
      rows.push([String(i)].concat(a.vars.map((v) => (env[v] ? '1' : '0')), [String(val)]));
    });
    return rows;
  }
  const mintermText = (a) => {
    const name = a.vars.length ? 'F(' + a.vars.join(',') + ')' : 'F';
    let t = name + ' = \u03a3m(' + a.minterms.join(',') + ')';
    if (a.dontCares.length) t += ' + \u03a3d(' + a.dontCares.join(',') + ')';
    return t;
  };

  async function copyText(text, okMessage) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        legacyCopy(text);
      }
      toast(okMessage, 'success');
    } catch (e) {
      try { legacyCopy(text); toast(okMessage, 'success'); }
      catch (e2) { toast('Could not copy automatically. Please select the text and copy it manually.', 'error'); }
    }
  }
  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand && document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('copy failed');
  }

  function downloadCsv() {
    if (!LAST || !LAST.analysis) { toast('Solve an expression first.', 'warn'); return; }
    const csv = truthRows(LAST.analysis).map((r) => r.join(',')).join('\r\n') + '\r\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'truth-table.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Truth table exported as truth-table.csv', 'success');
  }

  function initCopyExport() {
    $('copySimplifiedBtn').addEventListener('click', () => {
      if (!LAST || !LAST.analysis) return toast('Nothing to copy yet.', 'warn');
      copyText(LAST.analysis.simplified, 'Copied: ' + LAST.analysis.simplified);
    });
    $('copyMintermsBtn').addEventListener('click', () => {
      if (!LAST || !LAST.analysis) return toast('Nothing to copy yet.', 'warn');
      copyText(mintermText(LAST.analysis), 'Minterms copied');
    });
    $('copyTableBtn').addEventListener('click', () => {
      if (!LAST || !LAST.analysis) return toast('Nothing to copy yet.', 'warn');
      copyText(truthRows(LAST.analysis).map((r) => r.join('\t')).join('\n'), 'Truth table copied (tab-separated)');
    });
    $('exportCsvBtn').addEventListener('click', downloadCsv);
    $('copyEqBtn').addEventListener('click', () => {
      if (!LAST || LAST.mode !== 'eq') return toast('Nothing to copy yet.', 'warn');
      const r = LAST.result;
      let t = LAST.a + '  vs  ' + LAST.b + ' : ' + (r.equivalent ? 'Equivalent' : 'Not equivalent');
      if (!r.equivalent) t += ' (differ in ' + r.diffs.length + ' of ' + r.total + ' input combinations)';
      copyText(t, 'Equivalence result copied');
    });
  }

  /* ==========================================================================
     Recent-solutions history
     ========================================================================== */
  const HKEY = 'bla.history.v1';
  const HMAX = 20;
  const clip = (s, n) => String(s).slice(0, n);

  function loadHistory() {
    const raw = store.get(HKEY);
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.filter((e) => e && typeof e === 'object' && ['expr', 'min', 'eq'].includes(e.mode)
        && typeof e.result === 'string' && typeof e.ts === 'number'
        && (e.mode !== 'expr' || typeof e.input === 'string')
        && (e.mode !== 'min' || (Number.isInteger(e.n) && typeof e.m === 'string' && typeof e.d === 'string'))
        && (e.mode !== 'eq' || (typeof e.a === 'string' && typeof e.b === 'string'))).slice(0, HMAX);
    } catch (err) { return []; }
  }
  function saveHistory(list) {
    if (!store.set(HKEY, JSON.stringify(list.slice(0, HMAX)))) toast('Could not save history (browser storage is unavailable).', 'warn');
  }
  const entryKey = (e) => e.mode + '|' + (e.input || '') + '|' + (e.n || '') + '|' + (e.m || '') + '|' + (e.d || '') + '|' + (e.a || '') + '|' + (e.b || '');

  function addHistory(detail) {
    let e;
    if (detail.mode === 'expr') {
      if (!detail.input) return;
      e = { mode: 'expr', input: clip(detail.input, 200), result: 'F = ' + clip(detail.analysis.simplified, 200) };
    } else if (detail.mode === 'min') {
      const a = detail.analysis;
      e = { mode: 'min', n: detail.n, m: a.minterms.join(','), d: a.dontCares.join(','), result: 'F = ' + clip(a.simplified, 200) };
    } else if (detail.mode === 'eq') {
      if (!detail.a || !detail.b) return;
      e = { mode: 'eq', a: clip(detail.a, 200), b: clip(detail.b, 200), result: detail.result.equivalent ? 'Equivalent' : 'Not equivalent' };
    } else return;
    e.ts = Date.now();
    const list = loadHistory().filter((x) => entryKey(x) !== entryKey(e));   // de-duplicate, newest first
    list.unshift(e);
    saveHistory(list);
    renderHistory();
  }

  function entryTitle(e) {
    if (e.mode === 'expr') return e.input;
    if (e.mode === 'eq') return e.a + '  vs  ' + e.b;
    return '\u03a3m(' + e.m + ')' + (e.d ? ' + d(' + e.d + ')' : '') + '  [' + e.n + ' vars]';
  }
  const MODE_LABEL = { expr: 'Expr', min: 'Minterms', eq: 'Equiv' };

  function renderHistory() {
    const list = loadHistory();
    const ul = $('historyList');
    ul.replaceChildren();
    $('historyEmpty').hidden = list.length > 0;
    $('clearHistoryBtn').hidden = list.length === 0;
    list.forEach((e) => {
      const li = document.createElement('li');
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'hist-open';
      open.setAttribute('aria-label', 'Reopen solution: ' + entryTitle(e));
      const badge = document.createElement('span'); badge.className = 'hist-badge'; badge.textContent = MODE_LABEL[e.mode];
      const main = document.createElement('span'); main.className = 'hist-main';
      const inn = document.createElement('span'); inn.className = 'hist-in'; inn.textContent = entryTitle(e);
      const out = document.createElement('span'); out.className = 'hist-out'; out.textContent = e.result;
      main.append(inn, out);
      const time = document.createElement('span'); time.className = 'hist-time';
      try { time.textContent = new Date(e.ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (x) { /* ignore */ }
      open.append(badge, main, time);
      open.addEventListener('click', () => reopen(e));

      const del = document.createElement('button');
      del.type = 'button'; del.className = 'hist-del';
      del.setAttribute('aria-label', 'Remove from history: ' + entryTitle(e));
      del.textContent = '\u00d7';
      del.addEventListener('click', () => {
        saveHistory(loadHistory().filter((x) => entryKey(x) !== entryKey(e)));
        renderHistory();
        toast('Removed from history', 'info', 1800);
      });
      li.append(open, del);
      ul.appendChild(li);
    });
  }

  /* Reopen = put the saved inputs back and press the real Solve button,
     so the result is always freshly computed by the original solver. */
  function reopen(e) {
    const tab = (name) => { const b = document.querySelector('.tab[data-tab="' + name + '"]'); if (b) b.click(); };
    if (e.mode === 'expr') {
      tab('expr'); $('exprInput').value = e.input; $('solveBtn').click();
    } else if (e.mode === 'min') {
      tab('min'); $('varCount').value = String(e.n); $('mintermInput').value = e.m; $('dcInput').value = e.d; $('solveMintermBtn').click();
    } else {
      tab('eq'); $('eqExpr1').value = e.a; $('eqExpr2').value = e.b; $('checkEqBtn').click();
    }
    toast('Reopened previous solution', 'info', 1800);
    const first = document.querySelector('.tabs');
    if (first) first.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  function initHistory() {
    $('clearHistoryBtn').addEventListener('click', () => {
      if (!loadHistory().length) return;
      store.del(HKEY);
      renderHistory();
      toast('History cleared', 'success');
    });
    renderHistory();
  }

  /* ==========================================================================
     Hooks from the solver
     ========================================================================== */
  function scrollToResult(id) {
    const node = $(id);
    if (!node || node.hidden) return;
    const r = node.getBoundingClientRect();
    if (r.top > window.innerHeight * 0.6 || r.top < 0) {
      window.scrollTo({ top: window.scrollY + r.top - 80, behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
  }
  function initSolverHooks() {
    document.addEventListener('bla:solved', (ev) => {
      const d = ev.detail;
      if (!d || !d.mode) return;
      LAST = d;
      try { addHistory(d); } catch (e) { console.error(e); }
      scrollToResult(d.mode === 'eq' ? 'eqResult' : 'results');
    });
    document.addEventListener('bla:cleared', () => { LAST = null; });
  }

  /* ==========================================================================
     Landing page: live preview computed by the real solver
     ========================================================================== */
  function initPreview() {
    const picker = $('pvPicker');
    const samples = ["A+A'B", "AB+AB'", 'A^B'];
    function show(i) {
      let a;
      try { a = analyzeExpression(samples[i]); } catch (e) { return; }   // analyzeExpression comes from script.js
      $('pvInput').textContent = samples[i];
      $('pvOutput').textContent = a.simplified;
      const t = $('pvTable');
      t.replaceChildren();
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['m'].concat(a.vars, ['F']).forEach((h) => { const th = document.createElement('th'); th.textContent = h; hr.appendChild(th); });
      thead.appendChild(hr); t.appendChild(thead);
      const tb = document.createElement('tbody');
      a.cells.forEach((val, k) => {
        const tr = document.createElement('tr');
        if (val === 1) tr.className = 'one';
        const env = envFor(a.vars, k);
        [String(k)].concat(a.vars.map((v) => (env[v] ? '1' : '0')), [String(val)]).forEach((txt, ci, arr) => {
          const td = document.createElement('td'); td.textContent = txt;
          if (ci === arr.length - 1) td.className = 'out';
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      picker.querySelectorAll('button').forEach((b, bi) => b.setAttribute('aria-pressed', bi === i ? 'true' : 'false'));
    }
    if (typeof analyzeExpression !== 'function') return;
    samples.forEach((s, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = s;
      b.addEventListener('click', () => show(i));
      picker.appendChild(b);
    });
    show(0);
  }

  /* ---------- start ---------- */
  function init() {
    initTheme();
    initDialogs();
    initViews();
    initCopyExport();
    initHistory();
    initSolverHooks();
    initPreview();
    renderAuthUI();          // also runs route() for the initial URL
  }

  window.BLA_UI = { toast, go, openSignIn, closeSignIn: () => closeDialog('signinDialog'), setAuthStatus, renderAuthUI, route };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
