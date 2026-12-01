/* ==========================================================================
   Boolean Logic Analyzer & K-map Solver  -  script.js
   --------------------------------------------------------------------------
   Part 1: Core logic (tokenizer, parser, evaluator, Quine-McCluskey, K-map)
   Part 2: User interface (rendering and event handling)
   The core logic has no DOM dependency, so it can also be run in Node.js.
   ========================================================================== */
'use strict';

const MAX_VARS = 4;                    // K-map visualisation limit
const VAR_NAMES = ['A', 'B', 'C', 'D']; // used in minterm mode

/* Error type used for every user-facing problem (bad input, limits, ...). */
class BooleanError extends Error {
  constructor(message, level) {
    super(message);
    this.name = 'BooleanError';
    this.level = level || 'error';      // 'error' or 'warning'
  }
}

/* ==========================================================================
   PART 1 - CORE LOGIC
   ========================================================================== */

/* Convert the expression text into a list of tokens.
   Accepts letters, 0/1, + (OR), . or * (AND), ^ (XOR), ' (NOT), ( ).
   Throws a BooleanError for empty input or invalid characters. */
function tokenize(src) {
  if (typeof src !== 'string' || src.trim() === '') {
    throw new BooleanError('Please enter a Boolean expression.');
  }
  // Phone keyboards often insert a curly apostrophe; treat it as NOT.
  src = src.replace(/[’‘´`]/g, "'");

  const tokens = [];
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (/\s/.test(ch)) continue;
    if (/[A-Za-z]/.test(ch)) tokens.push({ type: 'VAR', value: ch.toUpperCase(), text: ch });
    else if (ch === '0' || ch === '1') tokens.push({ type: 'CONST', value: ch === '1', text: ch });
    else if (ch === '+') tokens.push({ type: 'OR', text: ch });
    else if (ch === '.' || ch === '*') tokens.push({ type: 'AND', text: ch });
    else if (ch === '^') tokens.push({ type: 'XOR', text: ch });
    else if (ch === "'") tokens.push({ type: 'NOT', text: ch });
    else if (ch === '(') tokens.push({ type: 'LPAREN', text: ch });
    else if (ch === ')') tokens.push({ type: 'RPAREN', text: ch });
    else {
      throw new BooleanError(
        `Invalid character '${ch}' at position ${i + 1}. ` +
        `Use letters, 0, 1 and the operators + . ^ ' ( )`
      );
    }
  }
  return tokens;
}

/* Make sure every '(' has a matching ')'. */
function checkParentheses(tokens) {
  let depth = 0;
  for (const t of tokens) {
    if (t.type === 'LPAREN') depth++;
    else if (t.type === 'RPAREN') {
      depth--;
      if (depth < 0) {
        throw new BooleanError("Unbalanced parentheses: found a ')' without a matching '('.");
      }
    }
  }
  if (depth > 0) {
    throw new BooleanError(
      `Unbalanced parentheses: ${depth} '(' ${depth === 1 ? 'is' : 'are'} not closed.`
    );
  }
}

/* Recursive-descent parser. Precedence (high to low): NOT, AND, XOR, OR.
   Writing two factors next to each other (AB) means AND.
   Returns an abstract syntax tree (AST). */
function parse(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const describe = (t) => (t ? `'${t.text}'` : 'the end of the expression');

  function parseOr() {
    let left = parseXor();
    while (peek() && peek().type === 'OR') {
      pos++;
      left = { type: 'or', left, right: parseXor() };
    }
    return left;
  }

  function parseXor() {
    let left = parseAnd();
    while (peek() && peek().type === 'XOR') {
      pos++;
      left = { type: 'xor', left, right: parseAnd() };
    }
    return left;
  }

  function parseAnd() {
    let left = parseNot();
    for (;;) {
      const t = peek();
      if (!t) break;
      if (t.type === 'AND') {                       // explicit AND
        pos++;
        left = { type: 'and', left, right: parseNot() };
      } else if (t.type === 'VAR' || t.type === 'CONST' || t.type === 'LPAREN') {
        left = { type: 'and', left, right: parseNot() };   // implicit AND, e.g. AB
      } else break;
    }
    return left;
  }

  function parseNot() {
    let node = parsePrimary();
    while (peek() && peek().type === 'NOT') {       // postfix  A'  or  (A+B)'
      pos++;
      node = { type: 'not', operand: node };
    }
    return node;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new BooleanError('Incomplete expression: an operand is missing at the end.');
    if (t.type === 'VAR') { pos++; return { type: 'var', name: t.value }; }
    if (t.type === 'CONST') { pos++; return { type: 'const', value: t.value }; }
    if (t.type === 'LPAREN') {
      pos++;
      const inner = parseOr();
      if (!peek() || peek().type !== 'RPAREN') {
        throw new BooleanError("Syntax error: expected ')' to close the bracket.");
      }
      pos++;
      return inner;
    }
    throw new BooleanError(
      `Syntax error: unexpected ${describe(t)}; expected a variable, 0, 1 or '('.`
    );
  }

  const ast = parseOr();
  if (pos < tokens.length) {
    throw new BooleanError(`Syntax error: unexpected ${describe(tokens[pos])}.`);
  }
  return ast;
}

/* Evaluate an AST for one assignment of variables (env = { A: true, ... }). */
function evaluate(node, env) {
  switch (node.type) {
    case 'var':   return env[node.name];
    case 'const': return node.value;
    case 'not':   return !evaluate(node.operand, env);
    case 'and':   return evaluate(node.left, env) && evaluate(node.right, env);
    case 'or':    return evaluate(node.left, env) || evaluate(node.right, env);
    case 'xor':   return evaluate(node.left, env) !== evaluate(node.right, env);
    default:      throw new Error('Unknown node type: ' + node.type);
  }
}

/* Sorted list of distinct variables used in the token list. */
function collectVars(tokens) {
  const set = new Set();
  tokens.forEach((t) => { if (t.type === 'VAR') set.add(t.value); });
  return [...set].sort();
}

/* Build the variable assignment for row number `index` of the truth table.
   The first variable is the most significant bit. */
function envFor(vars, index) {
  const n = vars.length;
  const env = {};
  vars.forEach((v, k) => { env[v] = Boolean((index >> (n - 1 - k)) & 1); });
  return env;
}

/* Compile an expression string: tokens -> checks -> AST. */
function compileExpression(src) {
  const tokens = tokenize(src);
  checkParentheses(tokens);
  const ast = parse(tokens);
  const vars = collectVars(tokens);
  if (vars.length > MAX_VARS) {
    throw new BooleanError(
      `Warning: maximum ${MAX_VARS} variables supported. ` +
      `This expression uses ${vars.length} (${vars.join(', ')}).`,
      'warning'
    );
  }
  return { ast, vars };
}

/* ---------------------------- Quine-McCluskey ---------------------------- */

function popcount(x) {
  let c = 0;
  while (x) { c += x & 1; x >>= 1; }
  return c;
}

/* Text for one product term, e.g. value=0b0011, mask=0b1100 -> "A'B'". */
function termString(imp, vars) {
  const n = vars.length;
  let s = '';
  for (let k = 0; k < n; k++) {
    const bit = n - 1 - k;
    if ((imp.mask >> bit) & 1) continue;                 // variable eliminated
    s += ((imp.value >> bit) & 1) ? vars[k] : vars[k] + "'";
  }
  return s || '1';
}

/* Step 1: find all prime implicants by repeatedly merging terms that differ
   in exactly one bit. Don't-cares take part in merging. */
function findPrimeImplicants(minterms, dontCares) {
  const all = [...new Set([...minterms, ...dontCares])].sort((a, b) => a - b);
  let current = all.map((m) => ({ value: m, mask: 0, covers: [m] }));
  const primes = [];

  while (current.length) {
    const used = new Set();
    const next = new Map();
    for (let i = 0; i < current.length; i++) {
      for (let j = i + 1; j < current.length; j++) {
        const a = current[i], b = current[j];
        if (a.mask !== b.mask) continue;
        const diff = a.value ^ b.value;
        if (diff === 0 || (diff & (diff - 1)) !== 0) continue;   // need exactly one differing bit
        const value = a.value & ~diff;
        const mask = a.mask | diff;
        const key = value + '-' + mask;
        if (!next.has(key)) {
          const covers = [...new Set([...a.covers, ...b.covers])].sort((x, y) => x - y);
          next.set(key, { value, mask, covers });
        }
        used.add(i); used.add(j);
      }
    }
    current.forEach((imp, idx) => { if (!used.has(idx)) primes.push(imp); });
    current = [...next.values()];
  }
  return primes;
}

/* Step 2: choose the smallest set of prime implicants that covers every
   minterm (essential primes first, then an exhaustive search for the rest). */
function selectCover(primes, minterms, n) {
  const care = new Set(minterms);
  const cand = primes
    .map((p) => ({ ...p, careCovers: p.covers.filter((m) => care.has(m)) }))
    .filter((p) => p.careCovers.length > 0);

  const chosen = [];
  for (const m of minterms) {
    const cov = cand.filter((p) => p.careCovers.includes(m));
    if (cov.length === 1 && !chosen.includes(cov[0])) chosen.push(cov[0]);
  }

  const remaining = new Set(minterms);
  chosen.forEach((p) => p.careCovers.forEach((m) => remaining.delete(m)));

  const literals = (p) => n - popcount(p.mask);
  let best = null;

  function search(rem, picked) {
    if (rem.size === 0) {
      const cost = [picked.length, picked.reduce((s, p) => s + literals(p), 0)];
      if (!best || cost[0] < best.cost[0] || (cost[0] === best.cost[0] && cost[1] < best.cost[1])) {
        best = { cost, picked: picked.slice() };
      }
      return;
    }
    if (best && picked.length >= best.cost[0]) return;     // cannot improve
    const m = Math.min(...rem);
    for (const p of cand.filter((c) => c.careCovers.includes(m))) {
      const next = new Set([...rem].filter((x) => !p.careCovers.includes(x)));
      picked.push(p);
      search(next, picked);
      picked.pop();
    }
  }
  search(remaining, []);
  return chosen.concat(best ? best.picked : []);
}

/* Simplify a function given as minterms and don't-cares.
   Returns { groups, simplified } where groups are the chosen implicants. */
function simplify(vars, minterms, dontCares) {
  const n = vars.length;
  if (minterms.length === 0) return { groups: [], simplified: '0' };

  const primes = findPrimeImplicants(minterms, dontCares);
  const selected = selectCover(primes, minterms, n);

  const groups = selected.map((p) => ({
    value: p.value,
    mask: p.mask,
    covers: p.covers,
    term: termString(p, vars),
  }));

  // Display order: terms that start with earlier variables come first.
  const firstPos = (g) => {
    for (let k = 0; k < n; k++) if (!((g.mask >> (n - 1 - k)) & 1)) return k;
    return 0;
  };
  groups.sort((a, b) => {
    const d = firstPos(a) - firstPos(b);
    if (d !== 0) return d;
    return a.term < b.term ? -1 : a.term > b.term ? 1 : 0;
  });

  const simplified = groups.length === 1 && groups[0].term === '1'
    ? '1'
    : groups.map((g) => g.term).join('+');
  return { groups, simplified };
}

/* ------------------------------- K-map ----------------------------------- */

/* Gray code labels for k variables: 1 -> 0,1   2 -> 00,01,11,10 */
function grayCodes(k) {
  if (k === 0) return [''];
  if (k === 1) return ['0', '1'];
  return ['00', '01', '11', '10'];
}

/* Lay the 2^n cells out in a K-map grid. */
function buildKmap(vars, cells) {
  const n = vars.length;
  if (n === 0) return null;
  const rv = n === 1 ? 0 : n === 2 ? 1 : n === 3 ? 1 : 2;   // variables on the rows
  const rowVars = vars.slice(0, rv);
  const colVars = vars.slice(rv);
  const rowLabels = grayCodes(rv);
  const colLabels = grayCodes(n - rv);
  const grid = rowLabels.map((rl) =>
    colLabels.map((cl) => {
      const m = parseInt(rl + cl, 2);
      return { m, val: cells[m] };
    })
  );
  return { rowVars, colVars, rowLabels, colLabels, grid };
}

/* ------------------------- Complete analysis ------------------------------ */

/* cells[i] is 1, 0 or 'X' (don't care) for truth-table row i. */
function buildAnalysis(vars, cells) {
  const minterms = [];
  const dontCares = [];
  cells.forEach((v, i) => {
    if (v === 1) minterms.push(i);
    else if (v === 'X') dontCares.push(i);
  });
  const { groups, simplified } = simplify(vars, minterms, dontCares);

  let status = 'normal';
  if (dontCares.length === 0 && minterms.length === cells.length) status = 'tautology';
  else if (dontCares.length === 0 && minterms.length === 0) status = 'contradiction';

  return {
    vars, n: vars.length, cells, minterms, dontCares,
    groups, simplified, status,
    kmap: buildKmap(vars, cells),
  };
}

/* Analyse a typed Boolean expression. */
function analyzeExpression(src) {
  const { ast, vars } = compileExpression(src);
  const total = 1 << vars.length;
  const cells = [];
  for (let i = 0; i < total; i++) cells.push(evaluate(ast, envFor(vars, i)) ? 1 : 0);
  return buildAnalysis(vars, cells);
}

/* Turn "1, 3 7" into a sorted list of unique numbers within range. */
function parseIndexList(text, n, label) {
  const total = 1 << n;
  const parts = String(text || '').split(/[\s,;]+/).filter(Boolean);
  const out = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) {
      throw new BooleanError(`${label}: '${p}' is not a valid number.`);
    }
    const v = Number(p);
    if (v >= total) {
      throw new BooleanError(`${label}: ${v} is out of range for ${n} variables (valid range 0 to ${total - 1}).`);
    }
    out.push(v);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/* Analyse a function given as minterms (+ optional don't-cares). */
function analyzeMinterms(n, mintermText, dontCareText) {
  if (!Number.isInteger(n) || n < 2 || n > MAX_VARS) {
    throw new BooleanError('Please choose 2, 3 or 4 variables.');
  }
  const minterms = parseIndexList(mintermText, n, 'Minterms');
  const dontCares = parseIndexList(dontCareText, n, "Don't-cares");
  if (minterms.length === 0) {
    throw new BooleanError('Please enter at least one minterm.');
  }
  const overlap = minterms.filter((m) => dontCares.includes(m));
  if (overlap.length) {
    throw new BooleanError(`${overlap.join(', ')} appear${overlap.length === 1 ? 's' : ''} in both minterms and don't-cares.`);
  }
  const cells = new Array(1 << n).fill(0);
  minterms.forEach((m) => { cells[m] = 1; });
  dontCares.forEach((d) => { cells[d] = 'X'; });
  return buildAnalysis(VAR_NAMES.slice(0, n), cells);
}

/* Compare two expressions on every input combination. */
function checkEquivalence(srcA, srcB) {
  const wrap = (label, fn) => {
    try { return fn(); }
    catch (e) {
      if (e instanceof BooleanError) throw new BooleanError(`${label}: ${e.message}`, e.level);
      throw e;
    }
  };
  const a = wrap('Expression 1', () => compileExpression(srcA));
  const b = wrap('Expression 2', () => compileExpression(srcB));

  const vars = [...new Set([...a.vars, ...b.vars])].sort();
  if (vars.length > MAX_VARS) {
    throw new BooleanError(
      `Warning: maximum ${MAX_VARS} variables supported. ` +
      `Together the expressions use ${vars.length} (${vars.join(', ')}).`,
      'warning'
    );
  }
  const total = 1 << vars.length;
  const diffs = [];
  for (let i = 0; i < total; i++) {
    const env = envFor(vars, i);
    const x = evaluate(a.ast, env) ? 1 : 0;
    const y = evaluate(b.ast, env) ? 1 : 0;
    if (x !== y) diffs.push({ index: i, bits: vars.map((v) => (env[v] ? 1 : 0)), a: x, b: y });
  }
  return { vars, total, diffs, equivalent: diffs.length === 0 };
}

/* Allow the core logic to be tested from Node.js. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    BooleanError, tokenize, parse, evaluate, analyzeExpression,
    analyzeMinterms, checkEquivalence, simplify, buildKmap,
  };
}

/* ==========================================================================
   PART 2 - USER INTERFACE
   ========================================================================== */

if (typeof document !== 'undefined') {

  const GROUP_FILL = ['#bfe8dc', '#ffdcae', '#d3dbff', '#f9cadc', '#e6d8f7', '#dcebab'];
  const GROUP_DOT  = ['#0f9d7a', '#e8890c', '#4a5fe0', '#d6336c', '#8e5bd1', '#7aa11a'];

  const $ = (id) => document.getElementById(id);

  /* Small helper to create an element with optional class and text. */
  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /* Restart the CSS entrance animation on an element (see style.css, .enter). */
  function replayEnter(node) {
    node.classList.remove('enter');
    void node.offsetWidth;
    node.classList.add('enter');
  }

  /* Phase 1 hook: tell the extra features (history, copy/export) that something
     was solved. Purely informational - the solver does not depend on it. */
  function announce(type, detail) {
    try { document.dispatchEvent(new CustomEvent('bla:' + type, { detail })); } catch (e) { /* ignore */ }
  }

  /* ---- messages ---- */
  function showMessage(text, level) {
    const box = $('message');
    box.textContent = text;
    box.className = 'msg ' + (level === 'warning' ? 'warn' : 'error');
    box.hidden = false;
    replayEnter(box);
  }
  function hideMessage() {
    const box = $('message');
    box.textContent = '';
    box.hidden = true;
  }
  function handleError(e) {
    if (e instanceof BooleanError) showMessage(e.message, e.level);
    else {
      console.error(e);
      showMessage('Something went wrong. Please check your input and try again.', 'error');
    }
  }

  /* ---- results ---- */
  function hideResults() {
    $('results').hidden = true;
    $('eqResult').hidden = true;
  }

  function renderTruthTable(a) {
    const table = $('truthTable');
    table.replaceChildren();
    const thead = el('thead');
    const hr = el('tr');
    hr.appendChild(el('th', '', 'm'));
    a.vars.forEach((v) => hr.appendChild(el('th', '', v)));
    hr.appendChild(el('th', 'out', 'F'));
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = el('tbody');
    a.cells.forEach((val, i) => {
      const tr = el('tr', val === 1 ? 'one' : val === 'X' ? 'dc' : '');
      tr.appendChild(el('td', 'idx', String(i)));
      const env = envFor(a.vars, i);
      a.vars.forEach((v) => tr.appendChild(el('td', '', env[v] ? '1' : '0')));
      tr.appendChild(el('td', 'out', String(val)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
  }

  function renderKmap(a) {
    const card = $('kmapCard');
    const table = $('kmapTable');
    const legend = $('resGroups');
    table.replaceChildren();
    legend.replaceChildren();

    if (!a.kmap) { card.hidden = true; return; }
    card.hidden = false;

    const k = a.kmap;
    const thead = el('thead');
    const hr = el('tr');
    const corner = k.rowVars.length
      ? k.rowVars.join('') + ' \\ ' + k.colVars.join('')
      : k.colVars.join('');
    hr.appendChild(el('th', 'corner', corner));
    k.colLabels.forEach((l) => hr.appendChild(el('th', '', l)));
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = el('tbody');
    k.grid.forEach((row, r) => {
      const tr = el('tr');
      tr.appendChild(el('th', '', k.rowLabels[r] || ''));
      row.forEach((cell) => {
        const td = el('td', 'k-cell');
        td.dataset.m = String(cell.m);
        td.title = 'Minterm m' + cell.m;
        const inGroups = [];
        a.groups.forEach((g, gi) => { if (g.covers.includes(cell.m)) inGroups.push(gi); });
        if (inGroups.length) td.style.background = GROUP_FILL[inGroups[0] % GROUP_FILL.length];

        td.appendChild(el('span', 'k-val', String(cell.val)));
        td.appendChild(el('span', 'k-idx', String(cell.m)));
        if (inGroups.length) {
          const dots = el('span', 'k-dots');
          inGroups.forEach((gi) => {
            const d = el('i');
            d.style.background = GROUP_DOT[gi % GROUP_DOT.length];
            dots.appendChild(d);
          });
          td.appendChild(dots);
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    if (a.groups.length === 0) {
      legend.appendChild(el('li', '', 'No groups: the function is always 0.'));
    }
    a.groups.forEach((g, gi) => {
      const li = el('li');
      const dot = el('i', 'swatch');
      dot.style.background = GROUP_DOT[gi % GROUP_DOT.length];
      li.appendChild(dot);
      li.appendChild(el('strong', '', g.term));
      li.appendChild(el('span', '', '  covers cells ' + g.covers.join(', ')));
      legend.appendChild(li);
    });
  }

  function renderAnalysis(a) {
    const name = a.vars.length ? `F(${a.vars.join(',')})` : 'F';
    let text = `${name} = Σm(${a.minterms.join(',')})`;
    if (a.dontCares.length) text += ` + Σd(${a.dontCares.join(',')})`;
    $('resMinterms').textContent = text;
    $('resSimplified').textContent = 'F = ' + a.simplified;

    const total = a.cells.length;
    let status;
    if (a.status === 'tautology') status = 'Tautology: the output is always 1.';
    else if (a.status === 'contradiction') status = 'Contradiction: the output is always 0.';
    else status = `The output is 1 for ${a.minterms.length} of ${total} input combinations.`;
    const st = $('resStatus');
    st.textContent = status;
    st.className = 'status ' + a.status;

    renderTruthTable(a);
    renderKmap(a);
    $('results').hidden = false;
    replayEnter($('results'));
  }

  function renderEquivalence(r) {
    const verdict = $('eqVerdict');
    verdict.textContent = r.equivalent ? 'Equivalent' : 'Not Equivalent';
    verdict.className = 'verdict ' + (r.equivalent ? 'yes' : 'no');
    $('eqDetail').textContent = r.equivalent
      ? `Both expressions give the same output for all ${r.total} input combinations.`
      : `The expressions differ in ${r.diffs.length} of ${r.total} input combinations (shown below).`;

    const table = $('eqDiffTable');
    table.replaceChildren();
    if (!r.equivalent) {
      const thead = el('thead');
      const hr = el('tr');
      r.vars.forEach((v) => hr.appendChild(el('th', '', v)));
      hr.appendChild(el('th', '', 'Expr 1'));
      hr.appendChild(el('th', '', 'Expr 2'));
      thead.appendChild(hr);
      table.appendChild(thead);
      const tbody = el('tbody');
      r.diffs.forEach((d) => {
        const tr = el('tr');
        d.bits.forEach((b) => tr.appendChild(el('td', '', String(b))));
        tr.appendChild(el('td', '', String(d.a)));
        tr.appendChild(el('td', '', String(d.b)));
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
    }
    $('eqResult').hidden = false;
    replayEnter($('eqResult'));
  }

  /* ---- actions ---- */
  function onSolveExpression() {
    hideMessage(); hideResults();
    try {
      const analysis = analyzeExpression($('exprInput').value);
      renderAnalysis(analysis);
      announce('solved', { mode: 'expr', input: $('exprInput').value.trim(), analysis });
    } catch (e) { handleError(e); }
  }

  function onSolveMinterms() {
    hideMessage(); hideResults();
    try {
      const n = parseInt($('varCount').value, 10);
      const analysis = analyzeMinterms(n, $('mintermInput').value, $('dcInput').value);
      renderAnalysis(analysis);
      announce('solved', { mode: 'min', n, analysis });
    } catch (e) { handleError(e); }
  }

  function onCheckEquivalence() {
    hideMessage(); hideResults();
    try {
      const result = checkEquivalence($('eqExpr1').value, $('eqExpr2').value);
      renderEquivalence(result);
      announce('solved', { mode: 'eq', a: $('eqExpr1').value.trim(), b: $('eqExpr2').value.trim(), result });
    } catch (e) { handleError(e); }
  }

  /* Reset every input and output on the page. */
  function onClear() {
    ['exprInput', 'mintermInput', 'dcInput', 'eqExpr1', 'eqExpr2'].forEach((id) => { $(id).value = ''; });
    $('varCount').value = '4';
    hideMessage(); hideResults();
    $('truthTable').replaceChildren();
    $('kmapTable').replaceChildren();
    $('resGroups').replaceChildren();
    $('resMinterms').textContent = '';
    $('resSimplified').textContent = '';
    $('resStatus').textContent = '';
    $('eqVerdict').textContent = '';
    $('eqDetail').textContent = '';
    $('eqDiffTable').replaceChildren();
    announce('cleared', {});
  }

  function showTab(name) {
    document.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach((p) => { p.hidden = p.id !== 'panel-' + name; });
    hideMessage(); hideResults();
  }

  function initUI() {
    document.querySelectorAll('.tab').forEach((b) =>
      b.addEventListener('click', () => showTab(b.dataset.tab)));

    $('solveBtn').addEventListener('click', onSolveExpression);
    $('solveMintermBtn').addEventListener('click', onSolveMinterms);
    $('checkEqBtn').addEventListener('click', onCheckEquivalence);
    ['clearBtn', 'clearMintermBtn', 'clearEqBtn'].forEach((id) => $(id).addEventListener('click', onClear));

    // Press Enter inside a box to run that panel's action.
    const enter = (ids, fn) => ids.forEach((id) =>
      $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') fn(); }));
    enter(['exprInput'], onSolveExpression);
    enter(['mintermInput', 'dcInput'], onSolveMinterms);
    enter(['eqExpr1', 'eqExpr2'], onCheckEquivalence);

    // Clickable examples.
    document.querySelectorAll('.chip').forEach((chip) =>
      chip.addEventListener('click', () => {
        if (chip.dataset.kind === 'expr') {
          $('exprInput').value = chip.dataset.expr;
          onSolveExpression();
        } else if (chip.dataset.kind === 'minterm') {
          $('varCount').value = chip.dataset.n;
          $('mintermInput').value = chip.dataset.m;
          $('dcInput').value = chip.dataset.d || '';
          onSolveMinterms();
        } else if (chip.dataset.kind === 'eq') {
          $('eqExpr1').value = chip.dataset.a;
          $('eqExpr2').value = chip.dataset.b;
          onCheckEquivalence();
        }
      }));

    showTab('expr');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUI);
  else initUI();
}

/* ==========================================================================
   PART 3 - VISUAL EFFECTS (decorative only; the solver works without them)
   Animated Boolean-symbol background, custom cursor, button ripple and the
   rotating example in the page header.
   ========================================================================== */

if (typeof document !== 'undefined') {
  (function effects() {
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fineMouse = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    /* ---- 1. Background canvas: slowly rising 0 / 1 and Boolean symbols ---- */
    function startBackground() {
      const canvas = document.createElement('canvas');
      canvas.id = 'bgCanvas';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.prepend(canvas);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const GLYPHS = ['0', '1', '0', '1', 'A', 'B', '+', '·', "'", '⊕'];
      const COLORS = ['18,181,162', '58,214,240', '15,127,166'];
      let w = 0, h = 0, dpr = 1, particles = [];

      function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        w = window.innerWidth; h = window.innerHeight;
        canvas.width = w * dpr; canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const count = Math.max(24, Math.min(70, Math.round((w * h) / 26000)));
        particles = Array.from({ length: count }, () => spawn(true));
      }
      function spawn(anywhere) {
        return {
          x: Math.random() * w,
          y: anywhere ? Math.random() * h : h + 20,
          size: 12 + Math.random() * 20,
          speed: 0.15 + Math.random() * 0.45,
          drift: (Math.random() - 0.5) * 0.25,
          alpha: 0.10 + Math.random() * 0.18,
          glyph: GLYPHS[(Math.random() * GLYPHS.length) | 0],
          color: COLORS[(Math.random() * COLORS.length) | 0],
        };
      }
      function draw() {
        ctx.clearRect(0, 0, w, h);
        for (const p of particles) {
          ctx.font = '600 ' + p.size + 'px "JetBrains Mono", ui-monospace, monospace';
          ctx.fillStyle = 'rgba(' + p.color + ',' + p.alpha + ')';
          ctx.fillText(p.glyph, p.x, p.y);
        }
      }
      function tick() {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.y -= p.speed; p.x += p.drift;
          if (p.y < -30) particles[i] = spawn(false);
        }
        draw();
        if (!document.hidden) requestAnimationFrame(tick);
      }
      resize();
      window.addEventListener('resize', resize);
      if (reduceMotion) { draw(); return; }
      requestAnimationFrame(tick);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(tick); });
    }

    /* ---- 2. Custom cursor: dot + ring that follows the mouse ---- */
    function startCursor() {
      if (!fineMouse) return;
      const dot = document.createElement('div'); dot.id = 'cursorDot';
      const ring = document.createElement('div'); ring.id = 'cursorRing';
      document.body.append(ring, dot);
      let mx = -100, my = -100, rx = -100, ry = -100;

      const INTERACTIVE = 'button, .btn, .tab, .chip, select, label[for], a';
      const TEXTFIELD = 'input[type="text"], textarea';
      function setMode(target) {
        const t = target instanceof Element ? target : null;
        document.body.classList.toggle('cursor-text', !!(t && t.closest(TEXTFIELD)));
        document.body.classList.toggle('cursor-cell', !!(t && t.closest('.k-cell')));
        document.body.classList.toggle('cursor-hover', !!(t && t.closest(INTERACTIVE)));
      }
      window.addEventListener('mousemove', (e) => {
        mx = e.clientX; my = e.clientY;
        dot.style.transform = 'translate(' + mx + 'px,' + my + 'px)';
        document.body.classList.add('cursor-on');
        setMode(e.target);
      }, { passive: true });
      document.addEventListener('mouseleave', () => document.body.classList.remove('cursor-on'));
      window.addEventListener('mousedown', () => document.body.classList.add('cursor-down'));
      window.addEventListener('mouseup', () => document.body.classList.remove('cursor-down'));

      (function follow() {
        rx += (mx - rx) * 0.2; ry += (my - ry) * 0.2;
        ring.style.transform = 'translate(' + rx + 'px,' + ry + 'px)';
        requestAnimationFrame(follow);
      })();
    }

    /* ---- 3. Ripple on buttons, tabs and chips ---- */
    function startRipple() {
      document.addEventListener('pointerdown', (e) => {
        const t = e.target instanceof Element ? e.target.closest('.btn, .tab, .chip') : null;
        if (!t || reduceMotion) return;
        const r = t.getBoundingClientRect();
        const size = Math.max(r.width, r.height);
        const s = document.createElement('span');
        s.className = 'ripple';
        s.style.width = s.style.height = size + 'px';
        s.style.left = (e.clientX - r.left - size / 2) + 'px';
        s.style.top = (e.clientY - r.top - size / 2) + 'px';
        t.appendChild(s);
        setTimeout(() => s.remove(), 650);
      });
    }

    /* ---- 4. Header demo: types an expression, then shows its real simplified form ---- */
    function startHeroDemo() {
      const from = document.getElementById('demoFrom');
      const to = document.getElementById('demoTo');
      if (!from || !to) return;
      const samples = ["A+A'B", "AB+AB'", "(A+B)'", "A^B", "AB+A'C+BC"];
      const answers = samples.map((s) => { try { return analyzeExpression(s).simplified; } catch (e) { return ''; } });
      let i = 0;
      function show(k) { from.textContent = samples[k]; to.textContent = answers[k]; }
      if (reduceMotion) { show(0); return; }
      function typeNext() {
        const src = samples[i], ans = answers[i];
        let n = 0;
        from.textContent = ''; to.textContent = '';
        const typer = setInterval(() => {
          n++;
          from.textContent = src.slice(0, n);
          if (n >= src.length) {
            clearInterval(typer);
            setTimeout(() => { to.textContent = ans; }, 350);
            setTimeout(() => { i = (i + 1) % samples.length; typeNext(); }, 2800);
          }
        }, 130);
      }
      typeNext();
    }

    function init() { startBackground(); startCursor(); startRipple(); startHeroDemo(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  })();
}
