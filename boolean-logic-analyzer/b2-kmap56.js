/* ==========================================================================
   b2-kmap56.js  -  5- and 6-variable K-maps (UI)
   5 variables = two 4-variable maps (map variable A = 0 / 1).
   6 variables = four 4-variable maps (map variables AB = 00, 01, 11, 10).
   Cells at the same row/column in neighbouring maps are adjacent.
   Grouping and the expression come from B.kmSolve() (original Quine-McCluskey).
   ========================================================================== */
(function () {
  'use strict';
  const UI = window.BLA_B2UI, B = window.BLA_B2, P2 = window.BLA_P2;
  if (!UI || !B || !UI.$('k5Go')) return;
  const $ = UI.$, h = P2.h;
  const COLORS = 8;
  const st = { n: 5, mode: 'list', res: null, hi: -1, tool: 'explore', focus: null, pick: new Set(), cells: {} };

  const segN = UI.seg($('k5N'), [{ value: 5, label: '5 variables (2 maps)' }, { value: 6, label: '6 variables (4 maps)' }], 5, (v) => { st.n = Number(v); });
  const segM = UI.seg($('k5Mode'), [{ value: 'list', label: 'Minterm list' }, { value: 'expr', label: 'Expression' }], 'list', (v) => { st.mode = v; $('k5ListBox').hidden = v !== 'list'; $('k5ExprBox').hidden = v !== 'expr'; });

  function run() {
    const msg = $('k5Msg'); UI.hide(msg);
    try {
      let geo, ones, dcs = [];
      if (st.mode === 'expr') {
        B.wordOperatorCheck($('k5Expr').value);
        const f = B.kmFromExpression($('k5Expr').value);
        if (f.vars.length < 5) throw new B.S.BooleanError(`This expression has ${f.vars.length} variables. This page is for 5 or 6; for 2-4 variables use the Solver or the K-map Lab.`, 'warning');
        st.n = f.vars.length; segN.set(st.n);
        geo = B.kmGeo(st.n, f.vars); ones = f.ones;
      } else {
        geo = B.kmGeo(st.n);
        ones = B.S.parseIndexList($('k5Min').value, st.n, 'Minterms');
        dcs = B.S.parseIndexList($('k5Dc').value, st.n, "Don't-cares");
        const both = ones.filter((x) => dcs.includes(x));
        if (both.length) throw new B.S.BooleanError(`Cell ${both.join(', ')} is listed as both a minterm and a don't-care.`);
      }
      const sol = B.kmSolve(geo, ones, dcs);
      st.res = { geo, ones, dcs, sol }; st.hi = -1; st.focus = null; st.pick = new Set();
      render();
    } catch (e) { $('k5Out').hidden = true; UI.fail(msg, e); }
  }

  const val = (m) => (st.res.ones.includes(m) ? '1' : st.res.dcs.includes(m) ? 'X' : '0');

  function mapTable(geo, li) {
    const ly = geo.layers[li];
    const t = h('table', { class: 'kmap b2-kmap', role: 'grid', 'aria-label': `Map ${geo.layerVars.join('')} = ${ly.label}` });
    t.appendChild(h('thead', null, h('tr', null, h('th', { class: 'corner' }, geo.rowVars.join('') + '\\' + geo.colVars.join('')), ...geo.colLabels.map((c) => h('th', { scope: 'col' }, c)))));
    const tb = h('tbody', null);
    ly.grid.forEach((row, r) => {
      const tr = h('tr', null, h('th', { scope: 'row' }, geo.rowLabels[r]));
      row.forEach((m) => {
        const v = val(m);
        const dots = st.res.sol.groups.filter((g) => g.cells.includes(m));
        const b = h('button', { type: 'button', class: 'b2-cell v' + v.toLowerCase(), 'data-m': String(m), 'aria-label': `Cell m${m}, binary ${B.bin(m, geo.n)}, value ${v}${dots.length ? ', in group' + (dots.length > 1 ? 's ' : ' ') + dots.map((g) => g.index + 1).join(', ') : ''}` },
          h('span', { class: 'b2-km-idx' }, String(m)), h('span', { class: 'b2-km-val' }, v),
          h('span', { class: 'b2-dots', 'aria-hidden': 'true' }, ...dots.map((g) => h('i', { class: 'gc g' + (g.index % COLORS) }))));
        if (dots.length) b.classList.add('ingroup', 'g' + (dots[0].index % COLORS));
        b.addEventListener('click', () => cellClick(m));
        st.cells[m] = b;
        tr.appendChild(h('td', { class: 'b2-td', role: 'gridcell' }, b));
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    return t;
  }

  function paint() {
    const { geo, sol } = st.res;
    const grp = st.hi >= 0 ? sol.groups[st.hi] : null;
    const nb = st.focus !== null ? new Map(B.kmNeighbors(geo, st.focus).map((x) => [x.m, x])) : null;
    Object.keys(st.cells).forEach((k) => {
      const m = Number(k), c = st.cells[k];
      c.classList.toggle('hl', !!grp && grp.cells.includes(m));
      c.classList.toggle('dim', !!grp && !grp.cells.includes(m));
      c.classList.toggle('focus', st.focus === m);
      c.classList.toggle('nb', !!nb && nb.has(m));
      c.classList.toggle('picked', st.pick.has(m));
      c.setAttribute('aria-pressed', st.tool === 'select' ? String(st.pick.has(m)) : st.focus === m ? 'true' : 'false');
    });
    const info = $('k5Info'); if (!info) return;
    info.replaceChildren();
    if (st.tool === 'explore') {
      if (st.focus === null) info.appendChild(h('p', { class: 'hint' }, 'Select any cell to see its neighbours. In a 5-variable map every cell has 5 neighbours and in a 6-variable map 6, one for each variable that can be flipped.'));
      else {
        const m = st.focus;
        info.appendChild(h('p', null, h('strong', null, `m${m}`), ` = ${B.bin(m, geo.n)} (${geo.vars.join('')}). Its ${geo.n} neighbours differ in exactly one variable:`));
        const ul = h('ul', { class: 'b2-lines' });
        B.kmNeighbors(geo, m).forEach((x) => {
          const where = x.type === 'layer' ? `in the map ${geo.layerVars.join('')} = ${geo.layerLabels[geo.posOf[x.m].layer]} (same row and column)${x.wrap ? ', reached by wrapping around the ring of maps' : ''}`
            : `in the same map, ${x.type === 'row' ? 'one row' : 'one column'} away${x.wrap ? ' by wrapping around the edge' : ''}`;
          ul.appendChild(h('li', null, h('code', null, `m${x.m}`), ` (${val(x.m)}): ${x.variable} flips, ${where}.`));
        });
        info.appendChild(ul);
      }
    } else {
      info.appendChild(h('p', { class: 'hint' }, `Select the cells of a group you want to test, then press "Check group". ${st.pick.size} cell${st.pick.size === 1 ? '' : 's'} selected${st.pick.size ? ': ' + [...st.pick].sort((a, b) => a - b).map((x) => 'm' + x).join(', ') : ''}.`));
    }
  }

  function cellClick(m) {
    if (st.tool === 'select') { if (st.pick.has(m)) st.pick.delete(m); else st.pick.add(m); const r = $('k5Check'); if (r) r.replaceChildren(); }
    else st.focus = st.focus === m ? null : m;
    paint();
  }

  function checkPick() {
    const r = $('k5Check'); r.replaceChildren();
    const { geo, ones, dcs } = st.res;
    const c = B.kmCheckGroup(geo, [...st.pick], ones, dcs);
    if (!c.ok) { r.appendChild(h('div', { class: 'b2-fb bad' }, h('strong', null, 'Not a valid group.'), h('p', null, c.reason))); return; }
    r.appendChild(h('div', { class: 'b2-fb good' }, h('strong', null, `Valid group of ${c.size} cell${c.size === 1 ? '' : 's'}: term ${c.term}`),
      h('p', null, c.onlyDontCares ? "This group only contains don't-cares, so it covers no 1 and would not be used." : `It covers ${c.ones} of the 1-cells${c.dcs ? ` and ${c.dcs} don't-care cell${c.dcs === 1 ? '' : 's'}` : ''}. ${c.prime ? 'It is a prime implicant: it cannot be made larger.' : 'It is valid but not as large as it could be: a bigger group exists that contains it.'}`)));
  }

  function render() {
    const { geo, ones, dcs, sol } = st.res;
    st.cells = {};
    const out = $('k5Out'); out.replaceChildren(); out.hidden = false;

    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'Simplified expression'),
      h('p', { class: 'big mono b2-expr' }, 'F = ' + sol.simplified),
      h('p', { class: 'hint' }, `${geo.n} variables (${geo.vars.join(', ')}); ${ones.length} minterm${ones.length === 1 ? '' : 's'}${dcs.length ? `, ${dcs.length} don't-care${dcs.length === 1 ? '' : 's'}` : ''}; ${sol.groups.length} group${sol.groups.length === 1 ? '' : 's'} chosen from ${sol.primes} prime implicant${sol.primes === 1 ? '' : 's'}.`),
      h('div', { class: 'p2-actions' }, UI.copyBtn(() => sol.simplified, 'Copy expression', 'Copied: ' + sol.simplified))));

    // maps
    const maps = h('div', { class: 'b2-maps' });
    geo.layers.forEach((ly, li) => maps.appendChild(h('figure', { class: 'b2-map' }, h('figcaption', null, geo.L ? `Map ${geo.layerVars.join('')} = ${ly.label}` : 'K-map'), h('div', { class: 'scroll' }, mapTable(geo, li)))));
    const ring = B.kmLayerAdjacency(geo);
    const ringEl = h('div', { class: 'b2-ring', 'aria-label': 'Which maps are neighbours' },
      h('span', { class: 'b2-ring-label' }, 'Neighbouring maps:'),
      ...ring.map((p) => h('span', { class: 'b2-pair' }, h('span', { class: 'b2-pill' }, p.a), h('span', { 'aria-hidden': 'true' }, ' ↔ '), h('span', { class: 'b2-pill' }, p.b), p.wrap ? h('em', null, ' (wrap-around)') : null)));
    const toolSeg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Cell click action' });
    const check = h('div', { class: 'b2-check-box', hidden: st.tool !== 'select' },
      h('button', { type: 'button', class: 'btn small primary', onclick: checkPick }, 'Check group'),
      h('button', { type: 'button', class: 'btn small', onclick: () => { st.pick = new Set(); $('k5Check').replaceChildren(); paint(); } }, 'Clear selection'));
    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'Karnaugh map'),
      h('p', { class: 'hint' }, `Rows and columns use Gray code (00, 01, 11, 10), so cells next to each other differ in one variable, and the first and last row or column are also neighbours.${geo.L ? ` The maps themselves are labelled the same way: cells at the same position in neighbouring maps are adjacent.` : ''} Small number = minterm index; coloured dots show the groups a cell belongs to.`),
      toolSeg, maps, geo.L ? ringEl : null, check, h('div', { id: 'k5Check', 'aria-live': 'polite' }), h('div', { id: 'k5Info', class: 'km-info', 'aria-live': 'polite' })));
    UI.seg(toolSeg, [{ value: 'explore', label: 'Explore neighbours' }, { value: 'select', label: 'Test your own group' }], st.tool, (v) => { st.tool = v; st.pick = new Set(); st.focus = null; check.hidden = v !== 'select'; $('k5Check').replaceChildren(); paint(); });

    // groups
    const list = h('div', { class: 'b2-groups' });
    if (!sol.groups.length) list.appendChild(h('p', null, ones.length ? 'No groups.' : 'There are no minterms, so F = 0 and no groups are needed.'));
    sol.groups.forEach((g) => {
      const b = h('button', { type: 'button', class: 'btn small', 'aria-pressed': 'false', onclick: () => { st.hi = st.hi === g.index ? -1 : g.index; list.querySelectorAll('button[aria-pressed]').forEach((x) => x.setAttribute('aria-pressed', 'false')); if (st.hi >= 0) b.setAttribute('aria-pressed', 'true'); paint(); } }, 'Highlight on map');
      list.appendChild(h('article', { class: 'b2-group' },
        h('div', { class: 'b2-group-head' }, h('i', { class: 'gc big g' + (g.index % COLORS), 'aria-hidden': 'true' }), h('strong', null, `Group ${g.index + 1}: `), h('code', { class: 'ex-code' }, g.term),
          h('span', { class: 'b2-badge' }, `${g.size} cell${g.size === 1 ? '' : 's'}`), g.essential ? h('span', { class: 'b2-badge canon' }, 'essential') : null,
          geo.L ? h('span', { class: 'b2-badge' }, g.layers.length === 1 ? `1 map` : `${g.layers.length} maps`) : null, b),
        h('p', null, B.kmExplainGroup(geo, g))));
    });
    out.appendChild(h('div', { class: 'card' }, h('h2', null, 'Groups'), h('p', { class: 'hint' }, 'Groups are rectangles of 1s and don\'t-cares whose size is a power of two (1, 2, 4, 8, 16, 32 or 64). Groups may overlap. The chosen set covers every 1 using the fewest groups, then the fewest literals.'), list));

    // how adjacency works
    const how = h('div', { class: 'card' }, h('h2', null, 'How adjacency works here'),
      h('ul', { class: 'p2-list' },
        h('li', null, h('strong', null, 'Inside one map: '), 'a 4-variable map. Neighbours share an edge, and the top/bottom and left/right edges wrap around because the Gray code 00, 01, 11, 10 is circular.'),
        geo.L === 1 ? h('li', null, h('strong', null, 'Between maps (5 variables): '), `the two maps are ${geo.layerVars[0]} = 0 and ${geo.layerVars[0]} = 1. A cell is adjacent to the cell in the same row and column of the other map, since only ${geo.layerVars[0]} changes. Imagine laying one map exactly on top of the other.`) : null,
        geo.L === 2 ? h('li', null, h('strong', null, 'Between maps (6 variables): '), `the four maps are labelled ${geo.layerVars.join('')} = 00, 01, 11, 10 in Gray order, so each map is adjacent to the next one and the last is adjacent to the first (00 and 10 differ in one bit). 00 and 11 are not neighbours. A cell is adjacent to the same-position cell in each neighbouring map.`) : null,
        h('li', null, `Every cell has exactly ${geo.n} neighbours, one for each variable that can be flipped. That is why groups of 2, 4, 8, 16, 32 and 64 cells can reach across maps.`)));
    out.appendChild(how);
    paint();
    if (matchMedia && !matchMedia('(prefers-reduced-motion: reduce)').matches) out.scrollIntoView({ behavior: 'smooth', block: 'start' }); else out.scrollIntoView();
  }

  $('k5Go').addEventListener('click', run);
  ['k5Min', 'k5Dc', 'k5Expr'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); }));
  $('k5Clear').addEventListener('click', () => { ['k5Min', 'k5Dc', 'k5Expr'].forEach((id) => { $(id).value = ''; }); $('k5Out').hidden = true; st.res = null; UI.hide($('k5Msg')); });
  document.querySelectorAll('[data-k5]').forEach((b) => b.addEventListener('click', () => {
    const [n, m, d] = b.dataset.k5.split('|');
    st.n = Number(n); segN.set(st.n); segM.set('list'); st.mode = 'list'; $('k5ListBox').hidden = false; $('k5ExprBox').hidden = true;
    $('k5Min').value = m; $('k5Dc').value = d || ''; run();
  }));
})();
