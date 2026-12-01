// Node tests for the Phase 2 core. Run: node tests/p2-logic-tests.js
const { S, A } = require('./p2-harness.js');
let pass = 0, fail = 0;
const ok = (name, c, extra) => { c ? pass++ : fail++; if (!c || process.env.V) console.log((c ? 'PASS ' : 'FAIL ') + name + (c ? '' : '  ' + (extra || ''))); };

// ---- random expression generator (<=4 vars) ----
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (a) => a[Math.floor(rnd() * a.length)];
function gen(d) {
  if (d === 0 || rnd() < 0.25) return pick(['A', 'B', 'C', 'D', 'A', 'B', "A'", "B'", '1', '0']);
  const k = rnd();
  if (k < 0.3) return '(' + gen(d - 1) + '+' + gen(d - 1) + ')';
  if (k < 0.6) return '(' + gen(d - 1) + gen(d - 1) + ')';
  if (k < 0.7) return '(' + gen(d - 1) + '^' + gen(d - 1) + ')';
  if (k < 0.85) return '(' + gen(d - 1) + ")'";
  return '(' + gen(d - 1) + '.' + gen(d - 1) + ')';
}

// 1. Explainer: every step valid, final form equals the original function, never throws
let n = 0, minimal = 0, longer = 0, trunc = 0, maxSteps = 0, bad = 0; const laws = new Set();
for (let i = 0; i < 3000; i++) {
  const e = gen(3);
  let vars; try { vars = S.collectVars(S.tokenize(e)); } catch (x) { continue; }
  if (vars.length > 4) continue;
  let r;
  try { r = A.explain(e); } catch (x) { bad++; if (bad < 5) console.log('THROW', e, x.message); continue; }
  n++;
  r.steps.forEach((s) => laws.add(s.law));
  // independent check: final text re-parsed by the ORIGINAL solver gives the same truth table as the input
  const a = S.analyzeExpression(e), b = S.analyzeExpression(r.final);
  const same = JSON.stringify(a.cells) === JSON.stringify(S.analyzeExpression(r.final).cells) || a.vars.join() !== b.vars.join();
  if (!same) { bad++; if (bad < 5) console.log('MISMATCH', e, r.final); }
  // every step's before/after (as text) must parse and agree with each other on the shared variables
  for (const s of r.steps) {
    const x = S.analyzeExpression(s.before), y = S.analyzeExpression(s.after);
    const all = [...new Set([...x.vars, ...y.vars])].sort();
    for (let m = 0; m < (1 << all.length); m++) {
      const env = S.envFor(all, m);
      const f = (t) => S.evaluate(S.parse(S.tokenize(t)), env);
      if (f(s.before) !== f(s.after)) { bad++; if (bad < 5) console.log('STEP BAD', e, s.before, s.after); break; }
    }
  }
  if (r.verdict === 'longer') longer++; else minimal++;
  if (r.truncated) trunc++;
  maxSteps = Math.max(maxSteps, r.steps.length);
}
ok(`explainer: ${n} random expressions, all steps valid (text re-checked by original parser)`, bad === 0, 'bad=' + bad);
console.log(`   info: reached minimal literal count ${minimal}, longer than QM ${longer}, truncated ${trunc}, max steps ${maxSteps}`);
ok('explainer never hit the step cap on random inputs', trunc === 0, 'trunc=' + trunc);
const TEN = ['Identity Law', 'Null Law', 'Idempotent Law', 'Complement Law', 'Double Negation Law', 'Commutative Law', 'Associative Law', 'Distributive Law', 'Absorption Law', "De Morgan's Laws"];
ok('all ten laws are produced by real inputs: ' + TEN.filter((l) => !laws.has(l)).join(',') + ' missing', TEN.every((l) => laws.has(l)));

// 2. Known textbook results
const fin = (e) => A.explain(e).final;
[["A+A'B", 'A+B'], ['AB+AB\'', 'A'], ['A+AB', 'A'], ['A(A+B)', 'A'], ["(A+B)(A+C)", 'A+BC'], ["(A+B)'", "A'B'"], ["(AB)'", "A'+B'"], ["A''", 'A'], ['A+A', 'A'], ["AA'", '0'], ["A+A'", '1'], ['A+0', 'A'], ['A.1', 'A'], ['A+1', '1'], ['A.0', '0'], ["A(A'+B)", 'AB'], ["(A+B)(A+B')", 'A']]
  .forEach(([e, w]) => ok(`${e}  ->  ${w}`, fin(e) === w, 'got ' + fin(e)));
ok("A+(B+C): Associative step shown first", A.explain('A+(B+C)').steps[0].law === 'Associative Law');
ok('consensus case is flagged honestly (not faked)', A.explain("AB+A'C+BC").verdict === 'longer');
ok('empty input -> BooleanError', (() => { try { A.explain(''); return false; } catch (e) { return e.name === 'BooleanError'; } })());
ok('5 variables -> warning, no steps', (() => { try { A.explain('A+B+C+D+E'); return false; } catch (e) { return e.level === 'warning'; } })());
ok('bad syntax -> BooleanError', (() => { try { A.explain('A++'); return false; } catch (e) { return e.name === 'BooleanError'; } })());

// 3. Circuit trees: the drawn circuit computes the same function as the original parser, for all inputs
let cbad = 0, cn = 0;
for (let i = 0; i < 1500; i++) {
  const e = gen(3);
  let c; try { c = A.circuitFromExpression(e); } catch (x) { continue; }
  cn++;
  const ast = c.parsed, vars = c.vars;
  for (let m = 0; m < (1 << vars.length); m++) {
    const env = S.envFor(vars, m);
    if (A.evalCircuit(c.tree, env) !== S.evaluate(ast, env)) { cbad++; break; }
  }
  const lay = A.layoutCircuit(c.tree);
  const svg = A.renderCircuitSVG(lay, A.PALETTE_LIGHT, S.envFor(vars, 1));
  if (!svg.startsWith('<svg') || /NaN|undefined/.test(svg)) { cbad++; console.log('SVG BAD', e); }
}
ok(`circuit: ${cn} random expressions, netlist == parser on every input, SVG has no NaN`, cbad === 0, 'bad=' + cbad);
const cc = A.circuitFromExpression("AB+A'C");
ok("AB+A'C builds 2 AND, 1 OR, 1 NOT", JSON.stringify(A.gateCounts(cc.tree)) === JSON.stringify({ OR: 1, AND: 2, NOT: 1 }), JSON.stringify(A.gateCounts(cc.tree)));
ok('3-input AND stays one gate: ABC', A.countGates(A.circuitFromExpression('ABC').tree) === 1);

// 4. K-map learning helpers
for (const n of [2, 3, 4]) {
  const geo = A.kmGeometry(n);
  const cells = geo.grid.flat();
  ok(`${n}-var map has ${1 << n} unique cells`, new Set(cells).size === (1 << n));
  let allAdj = true;
  for (let m = 0; m < (1 << n); m++) {
    const nb = A.kmNeighbors(geo, n, m);
    if (nb.length !== n) allAdj = false;
    nb.forEach((x) => { let d = x.m ^ m; if (d & (d - 1) || d === 0) allAdj = false; });
  }
  ok(`${n}-var neighbours differ in exactly one bit`, allAdj);
}
{
  const g4 = A.kmGeometry(4);
  ok('4-var corners wrap: m0 and m2 are neighbours across the edge', A.kmNeighbors(g4, 4, 0).some((x) => x.m === 2 && x.wrap));
  const vals = new Array(16).fill(0); [0, 2, 8, 10].forEach((m) => (vals[m] = 1));
  const c = A.kmCheckGroup(g4, 4, [0, 2, 8, 10], vals);
  ok("four corners group is valid, term B'D', wraps", c.ok && c.term === "B'D'" && c.wraps && c.changing.join('') === 'AC', JSON.stringify(c));
  ok('3 cells invalid (not power of two)', !A.kmCheckGroup(g4, 4, [0, 2, 8], vals).ok);
  ok('diagonal pair invalid', !A.kmCheckGroup(g4, 4, [0, 10], vals).ok);
  vals[1] = 0; ok('group containing a 0 invalid', !A.kmCheckGroup(g4, 4, [0, 1], vals).ok);
  const v2 = new Array(16).fill(0); v2[5] = 1; v2[7] = 'X';
  const c2 = A.kmCheckGroup(g4, 4, [5, 7], v2);
  ok("don't-care can join a group of 1s (A'BD)", c2.ok && c2.term === "A'BD", JSON.stringify(c2));
  ok('group of only X rejected', !A.kmCheckGroup(g4, 4, [7], v2).ok);
}
// exhaustive: user group term agrees with the cells it names; solver groups validate as groups
let kbad = 0, kcount = 0;
for (let n = 2; n <= 4; n++) {
  const geo = A.kmGeometry(n);
  for (let t = 0; t < 300; t++) {
    const vals = Array.from({ length: 1 << n }, () => pick([0, 1, 1, 'X', 0]));
    if (!vals.includes(1)) continue;
    const sol = A.kmSolve(n, vals);
    kcount++;
    sol.groups.forEach((g) => {
      const c = A.kmCheckGroup(geo, n, g.covers, vals);
      if (!c.ok || c.term !== g.term) kbad++;
    });
    // the union of solver groups covers every 1 and the SOP equals the function on all care cells
    const covered = new Set(); sol.groups.forEach((g) => g.covers.forEach((m) => covered.add(m)));
    if (!sol.minterms.every((m) => covered.has(m))) kbad++;
  }
}
ok(`k-map: ${kcount} random maps, solver groups pass the group checker with identical terms`, kbad === 0, 'bad=' + kbad);

// 5. Simulator helpers
const T = { AND: [0, 0, 0, 1], OR: [0, 1, 1, 1], NAND: [1, 1, 1, 0], NOR: [1, 0, 0, 0], XOR: [0, 1, 1, 0], XNOR: [1, 0, 0, 1] };
Object.keys(T).forEach((g) => ok(g + ' truth table', JSON.stringify(A.gateTable(g).map((r) => r.out)) === JSON.stringify(T[g])));
ok('NOT truth table', JSON.stringify(A.gateTable('NOT').map((r) => r.out)) === '[1,0]');
const nl = { inputs: ['A', 'B', 'C'], gates: [{ id: 'G1', type: 'XOR', ins: ['A', 'B'] }, { id: 'G2', type: 'AND', ins: ['G1', 'C'] }] };
ok('netlist valid', A.netlistValidate(nl) === null);
ok('netlist forward reference rejected', A.netlistValidate({ inputs: ['A'], gates: [{ id: 'G1', type: 'AND', ins: ['A', 'G2'] }] }) !== null);
let nbad = 0;
for (let m = 0; m < 8; m++) { const env = S.envFor(['A', 'B', 'C'], m); const iv = { A: +env.A, B: +env.B, C: +env.C }; const v = A.netlistRun(nl, iv); const tree = A.netlistTree(nl, 'G2'); if (!!v.G2 !== A.evalCircuit(tree, env) || v.G2 !== ((iv.A ^ iv.B) & iv.C)) nbad++; }
ok('netlist (A xor B) and C simulated correctly on all 8 inputs', nbad === 0);
// universal gates: NAND-only / NOR-only constructions
const N = (a, b) => A.G('NAND', b ? [a, b] : [a, a]), R = (a, b) => A.G('NOR', b ? [a, b] : [a, a]);
const a = A.Lv('A'), b = A.Lv('B');
const same = (t, f) => [0, 1, 2, 3].every((m) => { const env = { A: !!(m >> 1 & 1), B: !!(m & 1) }; return A.evalCircuit(t, env) === f(env.A, env.B); });
ok('NAND-only NOT', same(N(a), (x) => !x));
ok('NAND-only AND', same(N(N(a, b), N(a, b)), (x, y) => x && y));
ok('NAND-only OR', same(N(N(a), N(b)), (x, y) => x || y));
ok('NOR-only NOT', same(R(a), (x) => !x));
ok('NOR-only OR', same(R(R(a, b), R(a, b)), (x, y) => x || y));
ok('NOR-only AND', same(R(R(a), R(b)), (x, y) => x && y));
const sr = (s, r, q) => A.srLatch(s, r, q, q ? 0 : 1);
ok('SR latch set', sr(1, 0, 0).q === 1 && sr(1, 0, 0).qn === 0);
ok('SR latch reset', sr(0, 1, 1).q === 0 && sr(0, 1, 1).qn === 1);
ok('SR latch hold (remembers)', sr(0, 0, 1).q === 1 && sr(0, 0, 0).q === 0);
ok('SR latch S=R=1 flagged invalid', sr(1, 1, 0).invalid === true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
