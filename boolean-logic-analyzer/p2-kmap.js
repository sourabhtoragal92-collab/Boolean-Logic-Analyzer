/* ==========================================================================
   p2-kmap.js  -  Interactive K-map Learning Mode (UI)
   Separate from the solver's K-map. Group checking and neighbour maths are in
   p2-core.js; the "solver's groups" button simply calls the original
   Quine-McCluskey code (simplify / findPrimeImplicants in script.js).
   ========================================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const P2 = window.BLA_P2, h = P2.h, B = () => window.BLA2;
  if (!$('kmGrid')) return;

  const FILL = ['#bfe8dc', '#ffdcae', '#d3dbff', '#f9cadc', '#e6d8f7', '#dcebab'];
  const DOT = ['#0f9d7a', '#e8890c', '#4a5fe0', '#d6336c', '#8e5bd1', '#7aa11a'];
  const MODE_HELP = {
    edit: 'Click a cell to change it: 0 → 1 → X (don\'t-care) → 0. The minterm boxes above update to match.',
    explore: 'Click or hover a cell to see its neighbours. Neighbours differ in exactly one variable, and the edges wrap around.',
    group: 'Click cells to select them, then press "Add selected cells as a group". Groups may only contain 1s and X, in a rectangle of 1, 2, 4, 8 or 16 cells.',
  };

  const S = { n: 4, vals: [], mode: 'edit', sel: new Set(), groups: [], focus: null, hl: new Set(), solver: null };
  let geo = null;

  function reset(n) { S.n = n; S.vals = new Array(1 << n).fill(0); S.sel = new Set(); S.groups = []; S.focus = null; S.hl = new Set(); S.solver = null; geo = B().kmGeometry(n); }

  function msg(text, level) {
    const m = $('kmMsg');
    if (!text) { m.hidden = true; return; }
    m.textContent = text; m.className = 'msg ' + (level === 'warn' ? 'warn' : 'error'); m.hidden = false;
  }

  function syncInputs() {
    const f = B().kmFunction(S.n, S.vals);
    $('kmMin').value = f.minterms.join(',');
    $('kmDc').value = f.dontCares.join(',');
  }

  /* ----- grid ----- */
  function cellLabel(m) {
    const bits = B().kmBin(m, S.n);
    const v = S.vals[m];
    return `m${m}, ${geo.vars.map((x, i) => x + '=' + bits[i]).join(' ')}, value ${v === 'X' ? "don't care" : v}`;
  }

  function renderGrid() {
    const t = $('kmGrid'); t.replaceChildren();
    const head = h('tr', null, h('th', { class: 'corner' }, geo.rowVars.join('') + '\\' + geo.colVars.join('')), ...geo.colLabels.map((c) => h('th', { scope: 'col' }, c)));
    t.appendChild(h('thead', null, head));
    const tb = h('tbody');
    const nbs = S.focus != null ? B().kmNeighbors(geo, S.n, S.focus) : [];
    const nbSet = new Set(nbs.map((x) => x.m));
    geo.grid.forEach((row, r) => {
      const tr = h('tr', null, h('th', { scope: 'row' }, geo.rowLabels[r]));
      row.forEach((m) => {
        const v = S.vals[m];
        const inGroups = S.groups.map((g, i) => (g.cells.includes(m) ? i : -1)).filter((i) => i >= 0);
        const cls = ['kl-cell', 'v' + (v === 'X' ? 'x' : v)];
        if (S.sel.has(m)) cls.push('sel');
        if (S.focus === m) cls.push('focus');
        if (nbSet.has(m)) cls.push('nb');
        if (S.hl.has(m)) cls.push('hl');
        const btn = h('button', { type: 'button', class: cls.join(' '), 'data-m': String(m), 'aria-label': cellLabel(m), 'aria-pressed': S.sel.has(m) ? 'true' : 'false' },
          h('span', { class: 'k-idx' }, 'm' + m), h('span', { class: 'k-val' }, v === 'X' ? 'X' : String(v)));
        if (inGroups.length) {
          const dots = h('span', { class: 'k-dots' });
          inGroups.forEach((i) => dots.appendChild(h('i', { style: 'background:' + DOT[i % DOT.length] })));
          btn.appendChild(dots);
          btn.style.boxShadow = 'inset 0 0 0 3px ' + DOT[inGroups[0] % DOT.length];
        }
        btn.addEventListener('click', () => onCell(m));
        btn.addEventListener('mouseenter', () => { if (S.mode === 'explore' && S.focus !== m) { S.focus = m; paintMarks(); renderInfo(); } });
        btn.addEventListener('focus', () => { if (S.mode === 'explore' && S.focus !== m) { S.focus = m; paintMarks(); renderInfo(); } });
        tr.appendChild(h('td', { class: 'kl-td' }, btn));
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
  }
  /* Update highlight classes in place (no rebuild), so hovering never replaces the element under the mouse. */
  function paintMarks() {
    const nbs = S.focus != null ? B().kmNeighbors(geo, S.n, S.focus) : [];
    const nbSet = new Set(nbs.map((x) => x.m));
    $('kmGrid').querySelectorAll('.kl-cell').forEach((b) => {
      const m = Number(b.getAttribute('data-m'));
      b.classList.toggle('sel', S.sel.has(m));
      b.classList.toggle('focus', S.focus === m);
      b.classList.toggle('nb', nbSet.has(m));
      b.classList.toggle('hl', S.hl.has(m));
      b.setAttribute('aria-pressed', S.sel.has(m) ? 'true' : 'false');
    });
  }
  function restoreFocus(m) { const b = $('kmGrid').querySelector('[data-m="' + m + '"]'); if (b) b.focus({ preventScroll: true }); }

  /* ----- info panel ----- */
  function renderInfo() {
    const box = $('kmInfo'); box.replaceChildren();
    if (S.mode === 'edit') {
      const f = B().kmFunction(S.n, S.vals);
      box.append(h('h3', { class: 'p2-h3' }, 'How cells are numbered'),
        h('p', null, 'Each cell is a minterm number. Its variables read as binary: with ' + geo.vars.join(', ') + ', cell m' + (S.n === 2 ? 2 : S.n === 3 ? 5 : 11) + ' is ' + B().kmBin(S.n === 2 ? 2 : S.n === 3 ? 5 : 11, S.n) + ', so ' + geo.vars.map((x, i) => x + '=' + B().kmBin(S.n === 2 ? 2 : S.n === 3 ? 5 : 11, S.n)[i]).join(', ') + '.'),
        h('p', null, 'Labels on the sides go ', h('code', null, geo.colLabels.join(', ')), ' (Gray code), not in counting order, so neighbouring cells differ in only one variable.'),
        h('p', { class: 'km-count' }, `Map has ${f.minterms.length} one${f.minterms.length === 1 ? '' : 's'} and ${f.dontCares.length} don't-care${f.dontCares.length === 1 ? '' : 's'}.`));
    } else if (S.mode === 'explore') {
      if (S.focus == null) { box.append(h('h3', { class: 'p2-h3' }, 'Neighbours'), h('p', null, 'Pick a cell to see which cells are next to it.')); return; }
      const m = S.focus, bits = B().kmBin(m, S.n);
      const nbs = B().kmNeighbors(geo, S.n, m);
      box.append(h('h3', { class: 'p2-h3' }, `m${m} = ${bits}`),
        h('p', null, geo.vars.map((x, i) => x + '=' + bits[i]).join(', ')),
        h('p', null, `It has ${nbs.length} neighbours. Each one differs from m${m} in exactly one variable:`));
      const ul = h('ul', { class: 'km-nb' });
      nbs.forEach((x) => ul.appendChild(h('li', null, h('strong', null, 'm' + x.m), ' (' + B().kmBin(x.m, S.n) + ') changes ' + x.variable, x.wrap ? h('span', { class: 'km-wrap' }, ' — across the edge (wrap-around)') : null)));
      box.append(ul, h('p', { class: 'hint' }, 'Two neighbouring 1s can be merged: the variable that changes disappears from the term.'));
    } else {
      const cells = [...S.sel].sort((a, b) => a - b);
      box.append(h('h3', { class: 'p2-h3' }, 'Selection'));
      if (!cells.length) { box.append(h('p', null, 'No cells selected yet. Click cells to select them.')); return; }
      const info = B().kmCheckGroup(geo, S.n, cells, S.vals);
      box.append(h('p', null, `${cells.length} cell${cells.length === 1 ? '' : 's'}: ` + cells.map((m) => 'm' + m).join(', ')));
      if (info.ok) {
        box.append(h('p', { class: 'km-ok' }, '✔ Valid group of ' + info.size + (info.wraps ? ' (wraps around the edge)' : '') + '.'),
          h('p', null, 'Term: ', h('code', null, info.term)),
          h('p', { class: 'hint' }, `Variables that stay constant: ${info.constants.map((c) => c.name + '=' + c.value).join(', ') || 'none'}. Variables that change (and disappear): ${info.changing.join(', ') || 'none'}.`));
      } else {
        const ul = h('ul', { class: 'km-bad' });
        info.reasons.forEach((r) => ul.appendChild(h('li', null, r)));
        box.append(h('p', { class: 'km-no' }, '✖ Not a valid group yet:'), ul);
      }
    }
  }

  /* ----- groups list and answer ----- */
  function termTable(g) {
    const rows = geo.vars.map((v) => {
      const c = g.constants.find((x) => x.name === v);
      return h('tr', null, h('td', null, v), h('td', null, c ? String(c.value) : 'changes'), h('td', null, c ? (c.value ? v : v + "'") + ' stays in the term' : 'dropped from the term'));
    });
    return h('table', { class: 'data-table km-vt', 'aria-label': 'Which variables stay constant' }, h('thead', null, h('tr', null, h('th', null, 'Variable'), h('th', null, 'In this group'), h('th', null, 'Effect'))), h('tbody', null, ...rows));
  }
  function renderGroups() {
    const ul = $('kmGroups'); ul.replaceChildren();
    if (!S.groups.length) ul.appendChild(h('li', { class: 'km-empty' }, 'No groups yet. Switch to "Make groups", select cells and add a group.'));
    S.groups.forEach((g, i) => {
      const det = h('details', { class: 'km-gdet' }, h('summary', null, 'Which variables stay constant?'), termTable(g),
        h('p', { class: 'hint' }, `A group of ${g.size} cells removes ${g.changing.length} variable${g.changing.length === 1 ? '' : 's'} (${g.changing.join(', ') || 'none'}), because ${g.changing.length ? 'they take both values inside the group' : 'every variable is fixed'}.` + (g.wraps ? ' This group wraps around the edge of the map.' : '')));
      const li = h('li', { class: 'km-g', tabindex: '0', style: '--gc:' + DOT[i % DOT.length], 'aria-label': 'Group ' + (i + 1) + ', term ' + g.term },
        h('div', { class: 'km-ghead' }, h('span', { class: 'km-sw', style: 'background:' + DOT[i % DOT.length] }), h('strong', null, 'Group ' + (i + 1)),
          h('span', null, g.cells.map((m) => 'm' + m).join(', ') + ` (${g.size})`), h('span', { class: 'km-term' }, '→ ' + g.term),
          h('button', { type: 'button', class: 'btn small', 'aria-label': 'Remove group ' + (i + 1), onclick: () => { S.groups.splice(i, 1); refresh(); } }, 'Remove')), det);
      const on = () => { S.hl = new Set(g.cells); paintMarks(); };
      const off = () => { S.hl = new Set(); paintMarks(); };
      li.addEventListener('mouseenter', on); li.addEventListener('mouseleave', off);
      li.addEventListener('focusin', on); li.addEventListener('focusout', off);
      ul.appendChild(li);
    });
  }

  function renderAnswer() {
    const box = $('kmAnswer'); box.replaceChildren();
    const f = B().kmFunction(S.n, S.vals);
    if (!f.minterms.length) { box.appendChild(h('p', null, 'Put at least one 1 on the map to start.')); return; }
    const u = B().kmUserAnswer(S.n, S.vals, S.groups);
    if (!S.groups.length) box.appendChild(h('p', null, `Cover all ${f.minterms.length} one${f.minterms.length === 1 ? '' : 's'} with the fewest, largest groups.`));
    else {
      box.appendChild(h('p', { class: 'big mono' }, 'F = ' + u.expression));
      if (u.uncovered.length) box.appendChild(h('p', { class: 'km-no' }, 'Not covered yet: ' + u.uncovered.map((m) => 'm' + m).join(', ') + '. Every 1 must be in at least one group.'));
      else {
        const sol = B().kmSolve(S.n, S.vals);
        const solLits = B().literalsOf ? sol.groups.reduce((s, g) => s + (g.term === '1' ? 0 : B().literalsOf(g.term)), 0) : 0;
        const better = u.terms.length > sol.groups.length || (u.terms.length === sol.groups.length && u.literals > solLits);
        if (!better) box.appendChild(h('p', { class: 'km-ok' }, '✔ All 1s are covered, and your answer is as small as the solver\'s minimal form.'));
        else box.appendChild(h('p', { class: 'km-warn' }, `All 1s are covered, so your answer is correct, but it can be smaller. The solver's minimal form needs ${sol.groups.length} term${sol.groups.length === 1 ? '' : 's'} (yours has ${u.terms.length}). Try larger groups, and let groups overlap if that makes them bigger.`));
        if (u.redundant.length) box.appendChild(h('p', { class: 'hint' }, 'Tip: a group whose 1s are all covered by other groups is redundant and can be removed.'));
      }
    }
    if (S.solver) {
      const s = S.solver;
      const ul = h('ul', { class: 'km-solver' });
      s.groups.forEach((g, i) => {
        const li = h('li', { tabindex: '0' }, h('span', { class: 'km-sw', style: 'background:' + DOT[i % DOT.length] }), h('strong', null, g.term), ' covers ' + g.covers.map((m) => 'm' + m).join(', '));
        const on = () => { S.hl = new Set(g.covers); paintMarks(); }; const off = () => { S.hl = new Set(); paintMarks(); };
        li.addEventListener('mouseenter', on); li.addEventListener('mouseleave', off); li.addEventListener('focusin', on); li.addEventListener('focusout', off);
        ul.appendChild(li);
      });
      box.append(h('div', { class: 'km-solver-box' }, h('h3', { class: 'p2-h3' }, 'Solver\'s answer (Quine-McCluskey)'), h('p', { class: 'big mono' }, 'F = ' + s.simplified), ul));
    }
  }

  function refresh() { renderGrid(); renderInfo(); renderGroups(); renderAnswer(); const hasM = B().kmFunction(S.n, S.vals).minterms.length; void hasM; }

  /* ----- interactions ----- */
  function revalidateGroups() {
    const keep = [], dropped = [];
    S.groups.forEach((g) => {
      const info = B().kmCheckGroup(geo, S.n, g.cells, S.vals);
      if (info.ok) keep.push(Object.assign(g, info)); else dropped.push(g);
    });
    S.groups = keep;
    if (dropped.length) msg(`${dropped.length} group${dropped.length === 1 ? ' was' : 's were'} removed because the map changed and ${dropped.length === 1 ? 'it is' : 'they are'} no longer valid.`, 'warn');
    S.solver = null;
  }
  function onCell(m) {
    msg('');
    if (S.mode === 'edit') {
      S.vals[m] = S.vals[m] === 0 ? 1 : S.vals[m] === 1 ? 'X' : 0;
      syncInputs(); revalidateGroups(); refresh(); restoreFocus(m);
    } else if (S.mode === 'explore') {
      S.focus = m; paintMarks(); renderInfo();
    } else {
      if (S.sel.has(m)) S.sel.delete(m); else S.sel.add(m);
      paintMarks(); renderInfo();
    }
  }

  function addGroup() {
    msg('');
    const cells = [...S.sel].sort((a, b) => a - b);
    const info = B().kmCheckGroup(geo, S.n, cells, S.vals);
    if (!info.ok) { msg(info.reasons.join(' '), 'error'); P2.toast('That is not a valid group', 'error', 2200); return; }
    if (S.groups.some((g) => g.cells.join() === cells.join())) { msg('You already added exactly that group.', 'warn'); return; }
    S.groups.push(Object.assign({ cells }, info));
    S.sel = new Set(); S.solver = null;
    P2.toast('Group added: ' + info.term, 'success', 1600);
    refresh();
  }

  function applyText() {
    msg('');
    try {
      const mins = B().parseList($('kmMin').value, S.n, 'Minterms');
      const dcs = B().parseList($('kmDc').value, S.n, "Don't-cares");
      const both = mins.filter((m) => dcs.includes(m));
      if (both.length) throw Object.assign(new Error(`${both.join(', ')} appear${both.length === 1 ? 's' : ''} in both minterms and don't-cares.`), { kmMsg: true });
      S.vals = new Array(1 << S.n).fill(0);
      mins.forEach((m) => { S.vals[m] = 1; }); dcs.forEach((m) => { S.vals[m] = 'X'; });
      S.groups = []; S.sel = new Set(); S.solver = null;
      refresh();
      P2.toast('Map updated', 'success', 1300);
    } catch (e) {
      if (B().isBooleanError(e) || e.kmMsg) msg(e.message, 'error'); else { console.error(e); msg('Could not read the minterms: ' + e.message, 'error'); }
    }
  }

  function setN(n, keepText) {
    const mins = $('kmMin').value, dcs = $('kmDc').value;
    reset(n);
    document.querySelectorAll('#kmN [data-n]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.getAttribute('data-n')) === n)));
    if (keepText) {
      try {
        B().parseList(mins, n, 'Minterms').forEach((m) => { S.vals[m] = 1; });
        B().parseList(dcs, n, "Don't-cares").forEach((m) => { if (S.vals[m] !== 1) S.vals[m] = 'X'; });
      } catch (e) { S.vals = new Array(1 << n).fill(0); }
    }
    syncInputs(); refresh();
  }
  function setMode(mode) {
    S.mode = mode; S.sel = new Set(); S.focus = null; S.hl = new Set();
    document.querySelectorAll('#kmMode [data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.getAttribute('data-mode') === mode)));
    $('kmModeHelp').textContent = MODE_HELP[mode];
    $('kmGroupTools').hidden = mode !== 'group';
    msg(''); refresh();
  }
  function loadExample(spec, mode) {
    const [n, mins, dcs] = spec.split('|');
    reset(Number(n));
    document.querySelectorAll('#kmN [data-n]').forEach((b) => b.setAttribute('aria-checked', String(b.getAttribute('data-n') === n)));
    $('kmMin').value = mins; $('kmDc').value = dcs || '';
    applyText();
    if (mode) setMode(mode);
  }

  function hint() {
    msg('');
    const f = B().kmFunction(S.n, S.vals);
    if (!f.minterms.length) { msg('Put some 1s on the map first.', 'warn'); return; }
    const u = B().kmUserAnswer(S.n, S.vals, S.groups);
    if (!u.uncovered.length) { P2.toast('Every 1 is covered. Can any group be made bigger?', 'info', 2600); return; }
    const m = u.uncovered[0];
    const best = B().kmPrimesFor(S.n, S.vals, m)[0];
    msg(`Hint: m${m} is not covered yet. The biggest group that contains it has ${best.size} cell${best.size === 1 ? '' : 's'} (${best.covers.map((c) => 'm' + c).join(', ')}) and gives the term ${best.term}. They are highlighted on the map.`, 'warn');
    S.hl = new Set(best.covers); paintMarks();
    setTimeout(() => { S.hl = new Set(); paintMarks(); }, 4500);
  }

  function showSolver() {
    const f = B().kmFunction(S.n, S.vals);
    if (!f.minterms.length) { msg('Put some 1s on the map first.', 'warn'); return; }
    S.solver = B().kmSolve(S.n, S.vals);
    renderAnswer();
    P2.toast('Solver\'s groups shown below', 'info', 1800);
  }

  /* ----- "why" explanations ----- */
  function renderWhy() {
    const items = [
      ['Why are adjacent cells grouped?', 'Two neighbouring cells differ in exactly one variable. If the function is 1 in both, that variable does not matter: X·Y + X·Y\' = X. So the pair becomes one shorter term and the changing variable disappears.', null],
      ['Why must group sizes be powers of two?', 'Each time you merge neighbours you remove one variable, which doubles the number of cells the term covers: 1 cell = all variables, 2 cells = one variable fewer, 4 cells = two fewer, 8 = three fewer. A term with k variables removed always covers exactly 2^k cells, so a group of 3 or 6 cells cannot be a single product term.', '3|0,1,3|'],
      ['Why are larger groups better?', 'A group of 4 removes two variables, giving a much shorter term than two groups of 2. Fewer, shorter terms mean fewer logic gates and fewer inputs.', '4|0,1,2,3,4,5|'],
      ['How does wrap-around work?', 'The labels run 00, 01, 11, 10, so the last column is next to the first (they differ in one bit) and the top row is next to the bottom row. On a 4-variable map the four corners are all neighbours and form one group of 4.', '4|0,2,8,10|'],
      ['Why can overlapping groups help?', 'A cell may be used in more than one group. Overlap lets each group grow as big as possible. For Σm(3,5,6,7), m7 is shared by three groups of 2, and the answer AB + AC + BC is smaller than any answer without overlap.', '3|3,5,6,7|'],
    ];
    const box = $('kmWhy'); box.replaceChildren();
    items.forEach(([q, a, ex]) => {
      const d = h('details', { class: 'guide-item' }, h('summary', null, q), h('p', null, a));
      if (ex) d.appendChild(h('p', null, h('button', { type: 'button', class: 'btn small', onclick: () => { loadExample(ex, 'group'); window.scrollTo({ top: $('kmGrid').getBoundingClientRect().top + window.scrollY - 140, behavior: 'smooth' }); } }, 'Try this on the map')));
      box.appendChild(d);
    });
  }

  document.querySelectorAll('#kmN [data-n]').forEach((b) => b.addEventListener('click', () => setN(Number(b.getAttribute('data-n')), true)));
  document.querySelectorAll('#kmMode [data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.getAttribute('data-mode'))));
  $('kmApply').addEventListener('click', applyText);
  [$('kmMin'), $('kmDc')].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyText(); }));
  $('kmClear').addEventListener('click', () => { $('kmMin').value = ''; $('kmDc').value = ''; reset(S.n); msg(''); refresh(); P2.toast('Map cleared', 'info', 1300); });
  $('kmAddGroup').addEventListener('click', addGroup);
  $('kmClearSel').addEventListener('click', () => { S.sel = new Set(); paintMarks(); renderInfo(); });
  $('kmHint').addEventListener('click', hint);
  $('kmShowSolver').addEventListener('click', showSolver);
  $('kmClearGroups').addEventListener('click', () => { S.groups = []; S.solver = null; msg(''); refresh(); });
  document.querySelectorAll('[data-km]').forEach((b) => b.addEventListener('click', () => loadExample(b.getAttribute('data-km'))));

  reset(4); renderWhy(); $('kmModeHelp').textContent = MODE_HELP.edit; refresh();
  loadExample('4|0,2,8,10|', null);
})();
