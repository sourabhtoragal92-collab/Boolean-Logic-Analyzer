// Batch 2 logic tests (Node). Every check really executes; nothing is assumed.
const { S, A, B } = require('./b2-harness.js');
let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, extra) { if (cond) pass++; else { fail++; failures.push(name + (extra ? ' :: ' + extra : '')); console.log('FAIL', name, extra || ''); } }
function section(t) { console.log('\n== ' + t); }
const SO = require('../script.js');
const rng = B.makeRng(12345);
const sameArr = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
// independent brute-force evaluator straight on the ORIGINAL solver
const tvOf = (text, vars) => { const c = S.compile ? null : null; const t = S.tokenize(text); const ast = S.parse(t); const out = []; for (let i = 0; i < (1 << vars.length); i++) out.push(S.evaluate(ast, S.envFor(vars, i)) ? 1 : 0); return out; };
const randAst = (vars, d) => { if (d === 0 || rng.chance(0.2)) { const v = B.V(rng.pick(vars)); return rng.chance(0.3) ? B.NOT(v) : v; } return { type: rng.pick(['and', 'or', 'xor', 'and', 'or']), left: randAst(vars, d - 1), right: randAst(vars, d - 1) }; };

section('Laws: catalogue');
ok(B.LAW_INFO.length === 10, 'ten laws present');
['identity', 'null', 'idempotent', 'complement', 'double_negation', 'commutative', 'associative', 'distributive', 'absorption', 'demorgan'].forEach((k) => ok(B.LAW_INFO.some((l) => l.key === k) && B.RULES.some((r) => r.law === k), 'law has rules: ' + k));
B.LAW_INFO.forEach((l) => l.examples.forEach(([b, a]) => {
  const apps = B.findApplications(B.parseText(b)).filter((x) => x.law === l.key && x.result === a);
  ok(apps.length > 0, `example ${l.key}: ${b} -> ${a}`);
  ok(B.equivalent(B.parseText(b), B.parseText(a)).equal, `example equivalent ${l.key}: ${b} = ${a}`);
}));
section('Laws: every rule is a true identity (brute force on random bindings)');
B.RULES.forEach((r) => {
  let allOk = true;
  for (let k = 0; k < 40; k++) {
    const vars = ['A', 'B', 'C', 'D'];
    const bind = { X: randAst(vars, 2), Y: randAst(vars, 2), Z: randAst(vars, 2) };
    const sub = (p) => p.type === 'var' ? bind[p.name] : p.type === 'const' ? B.C(p.value) : p.type === 'not' ? B.NOT(sub(p.operand)) : { type: p.type, left: sub(p.left), right: sub(p.right) };
    if (!B.equivalent(sub(r.lhs), sub(r.rhs)).equal) allOk = false;
  }
  ok(allOk, 'rule identity ' + r.label);
});
section('Laws: print/parse round trip and applications on random expressions');
let rt = 0, rtBad = 0, appsTotal = 0, appsBad = 0;
for (let k = 0; k < 400; k++) {
  const a = randAst(['A', 'B', 'C', 'D'], 3);
  const txt = B.print(a); const b = B.parseText(txt);
  rt++; if (!B.same(a, b)) rtBad++;
  B.findApplications(a).forEach((ap) => { appsTotal++; if (!B.equivalent(a, ap.resultAst).equal) appsBad++; if (B.print(ap.resultAst) !== ap.result) appsBad++; });
}
ok(rtBad === 0, `print->parse keeps structure (${rt} expressions)`);
ok(appsTotal > 500 && appsBad === 0, `all ${appsTotal} transformations preserve equivalence`);
const bogus = { resultAst: B.parseText('A'), label: 'bogus', result: 'A' };
let threw = false; try { B.applyTransformation(B.parseText('A+B'), bogus); } catch (e) { threw = true; }
ok(threw, 'applyTransformation rejects a non-equivalent rewrite');
ok(B.findApplications(B.parseText("(A+B)'")).some((a) => a.law === 'demorgan' && a.result === "A'B'"), "De Morgan on (A+B)'");
ok(B.findApplications(B.parseText('A+AB')).some((a) => a.law === 'absorption' && a.result === 'A'), 'absorption A+AB');
ok(!B.findApplications(B.parseText('A+B')).some((a) => a.law === 'absorption'), 'no absorption on A+B');
ok(!B.findApplications(B.parseText('A+B')).some((a) => a.law === 'idempotent'), 'no idempotent on A+B');
ok(B.findApplications(B.parseText("AA'")).some((a) => a.result === '0'), "complement AA'");
ok(B.findApplications(B.parseText('(AB)C')).some((a) => a.law === 'associative' && a.result === 'A(BC)'), 'associative (AB)C');
ok(B.print(B.parseText('A(BC)')) === 'A(BC)' && B.print(B.parseText('(AB)C')) === 'ABC', 'grouping visible in print');
// drills
let drillBad = 0;
for (let k = 0; k < 300; k++) { const d = B.lawDrill(B.makeRng(k + 1), { level: 1 + (k % 3) }); if (!B.equivalent(d.before, d.after).equal || !d.producers.includes(d.law)) drillBad++; }
ok(drillBad === 0, 'law drills: before = after and law is a producer (300)');

section('SOP / POS: exhaustive 2- and 3-variable functions');
let sopBad = 0, sopN = 0;
for (const n of [2, 3]) {
  for (let f = 1; f < (1 << (1 << n)) - 1; f++) {
    const ones = []; for (let i = 0; i < (1 << n); i++) if ((f >> i) & 1) ones.push(i);
    const r = B.sopPos({ mode: 'minterms', n, minterms: ones, dontCares: [] });
    sopN++;
    const vars = r.vars;
    const truth = Array.from({ length: 1 << n }, (_, i) => ((f >> i) & 1));
    // independent re-evaluation of the produced strings on the ORIGINAL solver
    const forms = [r.canonicalSOP, r.canonicalPOS, r.simplifiedSOP, r.simplifiedPOS];
    if (!forms.every((t) => sameArr(tvOf(t, vars), truth))) sopBad++;
    // canonical = every term has all variables, count = number of rows
    if (r.canonicalSOP.split('+').length !== ones.length) sopBad++;
    if (!r.canonicalSOP.split('+').every((t) => (t.match(/[A-F]/g) || []).length === n)) sopBad++;
    if (!r.canonicalPOS.match(/\([^)]*\)/g).every((t) => (t.match(/[A-F]/g) || []).length === n)) sopBad++;
    if (r.maxterms.length + r.minterms.length !== (1 << n)) sopBad++;
    if (!r.allVerified) sopBad++;
    // simplified is never longer than canonical
    if (B.literalCount(r.simplifiedSOP) > B.literalCount(r.canonicalSOP)) sopBad++;
  }
}
ok(sopBad === 0, `SOP/POS correct for all ${sopN} 2- and 3-variable functions`);
section('SOP / POS: specific cases');
let r = B.sopPos({ mode: 'expr', src: "AB+A'C" });
ok(r.canonicalSOP === "A'B'C+A'BC+ABC'+ABC" || r.canonicalSOP === "A'B'C+A'BC+ABC'+ABC", 'canonical SOP of AB+A\'C');
ok(r.sigma === 'Σm(1, 3, 6, 7)' && r.pi === 'ΠM(0, 2, 4, 5)', 'sigma/pi lists');
ok(r.simplifiedSOP === "A'C+AB" || r.simplifiedSOP === "AB+A'C", 'simplified SOP AB+A\'C', r.simplifiedSOP);
ok(r.simplifiedPOS === "(A+C)(A'+B)", 'simplified POS', r.simplifiedPOS);
ok(r.canonicalSOP !== r.simplifiedSOP && r.canonicalPOS !== r.simplifiedPOS, 'canonical differs from simplified');
r = B.sopPos({ mode: 'maxterms', n: 3, maxterms: [0, 2, 4, 5], dontCares: [] });
ok(sameArr(r.minterms, [1, 3, 6, 7]), 'maxterm input gives complementary minterms');
r = B.sopPos({ mode: 'minterms', n: 4, minterms: [1, 3, 7, 11, 15], dontCares: [0, 2, 5] });
const an = S.analyzeExpression ? null : null;
ok(r.simplifiedSOP === S.simplify(['A', 'B', 'C', 'D'], [1, 3, 7, 11, 15], [0, 2, 5]).simplified, "don't-care SOP equals solver QM");
ok(r.allVerified, "don't-care forms verified on care rows");
ok(!r.canonicalSOP.includes('A\'B\'C\'D\'') , "canonical excludes don't-care rows");
r = B.sopPos({ mode: 'minterms', n: 2, minterms: [], dontCares: [] });
ok(r.canonicalSOP === '0' && r.simplifiedSOP === '0' && r.simplifiedPOS === '0' && r.allVerified, 'constant 0');
r = B.sopPos({ mode: 'minterms', n: 2, minterms: [0, 1, 2, 3], dontCares: [] });
ok(r.canonicalPOS === '1' && r.simplifiedPOS === '1' && r.simplifiedSOP === '1' && r.allVerified, 'constant 1');
let t1 = false; try { B.sopPos({ mode: 'minterms', n: 3, minterms: [1], dontCares: [1] }); } catch (e) { t1 = B.isBooleanError(e); }
ok(t1, 'minterm that is also don-t-care rejected');
// expression mode vs original solver, 4 variables
let cmpBad = 0;
for (let k = 0; k < 150; k++) {
  const a = randAst(['A', 'B', 'C', 'D'], 3), txt = B.print(a);
  const vars = B.astVars(a); if (vars.length < 2) continue;
  const mine = B.sopPos({ mode: 'expr', src: txt });
  const orig = S.analyzeExpression(txt);
  if (mine.simplifiedSOP !== orig.simplified) cmpBad++;
  if (!mine.allVerified) cmpBad++;
}
ok(cmpBad === 0, 'expression mode: simplified SOP equals original solver (150 random)');
// 5/6 variables with don't-cares, timing
let big = 0, bigBad = 0; const t0 = Date.now();
for (let k = 0; k < 60; k++) {
  const n = 5 + (k % 2), total = 1 << n;
  const ones = [], dcs = [];
  for (let i = 0; i < total; i++) { const x = rng.next(); if (x < 0.35) ones.push(i); else if (x < 0.45) dcs.push(i); }
  if (!ones.length) continue;
  const rr = B.sopPos({ mode: 'minterms', n, minterms: ones, dontCares: dcs }); big++;
  if (!rr.allVerified) bigBad++;
}
ok(bigBad === 0 && big > 40, `5/6-variable SOP/POS verified (${big} functions, ${Date.now() - t0} ms)`);
console.log('   time for 60 large functions:', Date.now() - t0, 'ms');

section('Equivalence checker');
const eqs = [["(AB)'", "A'+B'", true], ["(A+B)'", "A'B'", true], ['A+BC', '(A+B)(A+C)', true], ['A+B', 'AB', false], ['A+AB', 'A', true], ["A+A'B", 'A+B', true], ['A^B', "AB'+A'B", true], ['A', 'A+B', false], ['AB+AC', 'A(B+C)', true], ['A', 'B', false], ["AA'", '0', true], ['A+1', '1', true]];
eqs.forEach(([a, b, e]) => { const c = B.compare(a, b); ok(c.equivalent === e, `compare ${a} vs ${b} = ${e}`); if (!e) { const ce = c.counterexample; ok(!!ce && tvOf(a, c.vars)[ce.index] !== tvOf(b, c.vars)[ce.index], `counterexample really differs: ${a} vs ${b}`); } });
let eqBad = 0;
for (let k = 0; k < 300; k++) {
  const a = B.print(randAst(['A', 'B', 'C', 'D'], 3)), b = B.print(randAst(['A', 'B', 'C', 'D'], 3));
  const mine = B.compare(a, b);
  const orig = SO.checkEquivalence(a, b);
  const origEq = orig.equivalent !== undefined ? orig.equivalent : orig.equal;
  if (origEq !== undefined && origEq !== mine.equivalent) eqBad++;
  const vars = mine.vars; const ta = tvOf(a, vars), tb = tvOf(b, vars);
  if (mine.equivalent !== sameArr(ta, tb)) eqBad++;
  if (mine.mismatches.length !== ta.filter((v, i) => v !== tb[i]).length) eqBad++;
}
ok(eqBad === 0, 'compare agrees with brute force and with the original solver (300 random pairs)');
let c8 = B.compare('ABCDEFGH', 'A.B.C.D.E.F.G.H'); ok(c8.equivalent && c8.total === 256, '8-variable comparison');
let tooMany = false; try { B.compare('ABCDEFGHI', 'A'); } catch (e) { tooMany = B.isBooleanError(e); } ok(tooMany, '9 variables flagged');
let cv = B.compare('A+AB', 'A'); ok(cv.vars.join('') === 'AB' && cv.onlyInA.join('') === 'B' && cv.onlyInB.length === 0 && cv.equivalent && B.compare('A', 'B').onlyInA.join('') === 'A' && B.compare('A', 'B').onlyInB.join('') === 'B', 'union and per-expression variables');
cv = B.compare("A+A'", 'B+B\''); ok(cv.equivalent, 'tautologies over different variables are equivalent');

section('K-map engine 2-6 variables');
for (let n = 2; n <= 6; n++) {
  const g = B.kmGeo(n);
  const seen = new Set(); g.layers.forEach((l) => l.grid.forEach((row) => row.forEach((m) => seen.add(m))));
  ok(seen.size === (1 << n), `n=${n}: every cell index appears once`);
  // independent geometric adjacency: same-grid neighbours with wrap + same position in cyclically adjacent layers
  let geoBad = 0;
  for (let m = 0; m < (1 << n); m++) {
    const p = g.posOf[m]; const R = g.rowLabels.length, Cc = g.colLabels.length, Ln = g.layerLabels.length;
    const exp = new Set();
    const at = (l, r, c) => g.layers[((l % Ln) + Ln) % Ln].grid[((r % R) + R) % R][((c % Cc) + Cc) % Cc];
    if (R > 1) { exp.add(at(p.layer, p.r + 1, p.c)); exp.add(at(p.layer, p.r - 1, p.c)); }
    if (Cc > 1) { exp.add(at(p.layer, p.r, p.c + 1)); exp.add(at(p.layer, p.r, p.c - 1)); }
    if (Ln > 1) { exp.add(at(p.layer + 1, p.r, p.c)); exp.add(at(p.layer - 1, p.r, p.c)); }
    exp.delete(m);
    const got = new Set(B.kmNeighbors(g, m).map((x) => x.m));
    const ham = new Set([...Array(1 << n).keys()].filter((x) => { const d = x ^ m; return d && !(d & (d - 1)); }));
    if (!(sameArr([...exp].sort((a, b) => a - b), [...got].sort((a, b) => a - b)))) geoBad++;
    if (!(sameArr([...ham].sort((a, b) => a - b), [...got].sort((a, b) => a - b)))) geoBad++;
    if (B.kmNeighbors(g, m).length !== n) geoBad++;
  }
  ok(geoBad === 0, `n=${n}: neighbours = grid/wrap/layer adjacency = Hamming distance 1`);
  if (n <= 4) {
    const km = S.buildKmap(g.vars, new Array(1 << n).fill(0));
    ok(JSON.stringify(km.grid.map((r) => r.map((c) => c.m))) === JSON.stringify(g.layers[0].grid), `n=${n}: layout identical to original K-map`);
  }
}
const g5 = B.kmGeo(5), g6 = B.kmGeo(6);
ok(g5.layers.length === 2 && g6.layers.length === 4 && g6.layerLabels.join() === '00,01,11,10', 'layers: 2 maps for 5 vars, 4 maps (Gray order) for 6 vars');
ok(B.kmLayerAdjacency(g6).length === 4 && B.kmLayerAdjacency(g6).some((x) => x.wrap), '6-var layer ring has wrap pair');
ok(B.kmNeighbors(g6, 0).some((x) => x.type === 'layer' && x.wrap && x.m === 32), 'm0 - m32 adjacent across end maps (wrap)');
ok(!B.kmNeighbors(g6, 0).some((x) => x.m === 48), 'm0 - m48 NOT adjacent (differs in 2 bits)');
ok(g5.layers[1].grid[0][0] === 16, '5-var second map starts at m16');
// solving
let kBad = 0, kN = 0;
for (let k = 0; k < 120; k++) {
  const n = 2 + (k % 5), total = 1 << n, g = B.kmGeo(n);
  const ones = [], dcs = [];
  const dens = [0.15, 0.4, 0.7][k % 3];
  for (let i = 0; i < total; i++) { const x = rng.next(); if (x < dens) ones.push(i); else if (k % 2 && x < dens + 0.1) dcs.push(i); }
  const sol = B.kmSolve(g, ones, dcs); kN++;
  const care = new Set(ones), dc = new Set(dcs);
  const covered = new Set();
  sol.groups.forEach((gr) => {
    if (gr.size & (gr.size - 1)) kBad++;
    if (!gr.cells.every((c) => care.has(c) || dc.has(c))) kBad++;
    const chk = B.kmCheckGroup(g, gr.cells, ones, dcs); if (!chk.ok || chk.term !== gr.term) kBad++;
    gr.cells.forEach((c) => covered.add(c));
    if (!B.kmExplainGroup(g, gr).length) kBad++;
  });
  if (!ones.every((m) => covered.has(m))) kBad++;
  // expression really matches on care rows
  const e = sol.simplified; const vars = g.vars; const tv = tvOf(e, vars.length ? vars : ['A']);
  for (let i = 0; i < total; i++) { if (dc.has(i)) continue; if (tv[i] !== (care.has(i) ? 1 : 0)) kBad++; }
  if (n <= 4) { const o = S.simplify(g.vars, ones, dcs); if (o.simplified !== sol.simplified) kBad++; }
}
ok(kBad === 0, `kmSolve: valid groups, full cover, correct expression, equals original QM for n<=4 (${kN} functions)`);
ok(B.kmSolve(g5, [], []).simplified === '0', 'no ones -> 0');
ok(B.kmSolve(g5, [...Array(32).keys()], []).simplified === '1', 'all ones -> 1');
ok(B.kmSolve(g6, [...Array(64).keys()], []).groups[0].size === 64, 'six-variable all ones is one group of 64');
let cb = B.kmSolve(g5, [...Array(32).keys()].filter((i) => (B.bin(i, 5).split('').filter((c) => c === '1').length % 2) === 0), []);
ok(cb.groups.length === 16 && cb.groups.every((x) => x.size === 1), '5-var parity function: 16 single-cell groups');
let ov = B.kmSolve(g5, [0, 1, 2, 3, 5, 7, 16, 17, 18, 19], []);
ok(ov.groups.length >= 2, 'overlapping groups produced');
let wr = B.kmSolve(g6, [0, 32], []); ok(wr.groups.length === 1 && wr.groups[0].size === 2 && wr.groups[0].layers.join() === '0,3' && wr.groups[0].wrapLayers, 'm0+m32 6-var group spans end maps by wrap: ' + wr.simplified);
ok(B.kmSolve(g6, [0, 32], []).simplified === "B'C'D'E'F'", 'm0,m32 -> B\'C\'D\'E\'F\'');
ok(B.kmSolve(g6, [0, 16], []).simplified === "A'C'D'E'F'", 'm0,m16 -> A\'C\'D\'E\'F\'');
let dcOnly = B.kmSolve(g5, [3], [0, 1, 2]); ok(dcOnly.simplified === "A'B'C'", "don't-cares enlarge group: m3 with d0,1,2 -> A'B'C'", dcOnly.simplified);
let c1 = B.kmCheckGroup(g5, [0, 16], [0, 16], []); ok(c1.ok && c1.size === 2 && c1.term === "B'C'D'E'" , 'check group across maps', JSON.stringify(c1));
ok(!B.kmCheckGroup(g5, [0, 1, 2], [0, 1, 2], []).ok, 'size 3 rejected');
ok(!B.kmCheckGroup(g5, [0, 3], [0, 3], []).ok, 'non-adjacent pair rejected');
ok(!B.kmCheckGroup(g5, [0, 1], [0], []).ok, 'group with a 0 rejected');
ok(!B.kmCheckGroup(g5, [0, 1, 2, 4], [0, 1, 2, 4], []).ok, 'four cells not a subcube rejected');
ok(B.kmCheckGroup(g5, [0, 1], [0], [1]).ok, "group may use a don't-care");
ok(B.kmCheckGroup(g5, [1], [0], [1]).onlyDontCares, "group of only don't-cares flagged");
ok(B.kmCheckGroup(g5, [0, 2], [0, 2], []).ok && B.kmCheckGroup(g5, [0, 2], [0, 2], []).term === "A'B'C'E'", 'wrap pair in a row');
ok(B.kmCheckGroup(g5, [0, 4], [0, 4], []).ok, 'row neighbours 0 and 4 (ABCDE: C changes)');
ok(B.kmCheckGroup(g5, [0, 12], [0, 12], []).ok === false, 'm0, m12 differ in two bits');
ok(B.kmCheckGroup(g5, [0, 8], [0, 8], []).ok, 'm0,m8 wrap rows (B changes)');
ok(B.kmCheckGroup(g5, [0, 1, 2, 3], [0, 1, 2, 3], []).ok, 'four in a row');
ok(B.kmCheckGroup(g5, [0, 2, 8, 10], [0, 2, 8, 10], []).ok, 'four corners of one map form a group');
const kfe = B.kmFromExpression("A'B'C'D'E+AB"); ok(kfe.vars.length === 5, 'expression -> 5 variable map');

section('NAND-only / NOR-only conversion');
let uBad = 0, uN = 0;
const exprs = ['A', "A'", 'AB', 'A+B', 'A^B', "AB+A'C", "(A+B)(C+D)", "A^B^C", "(A+B)'+C'D", "AB'C+A'BC'+ABC", 'A+B+C+D', 'ABCD', "((A^B)C)+D'", 'A+1', 'A.0', 'A+0', "AA'", "A^1", "ABCDEF+A'", "A'B'C'D'E'F'"];
for (let k = 0; k < 100; k++) exprs.push(B.print(randAst(['A', 'B', 'C', 'D', 'E'], 3)));
exprs.forEach((e) => ['NAND', 'NOR'].forEach((kind) => [0, 2].forEach((fan) => {
  let res; try { res = B.toUniversal(e, kind, { maxFanin: fan }); } catch (x) { uBad++; console.log('ERR', e, x.message); return; } uN++;
  const vars = B.compile(e).vars;
  const orig = tvOf(e, vars);
  if (res.constant !== null) { if (!orig.every((x) => x === res.constant)) uBad++; return; }
  // only the requested gate type, in both direct and reduced
  const types = (t, set) => { set = set || new Set(); if (t.t === 'gate') { set.add(t.g); t.ins.forEach((x) => types(x, set)); } return set; };
  if ([...types(res.reduced)].some((g) => g !== kind) || [...types(res.direct)].some((g) => g !== kind)) uBad++;
  if (!sameArr(B.treeTruth(res.reduced, vars), orig) || !sameArr(B.treeTruth(res.direct, vars), orig)) uBad++;
  if (!sameArr(tvOf(res.boolText, vars), orig)) uBad++;
  if (!res.verified || !res.verifiedExpr) uBad++;
  if (res.counts.reduced > res.counts.direct) uBad++;
  if (fan === 2) { const mx = (t) => (t.t === 'gate' ? Math.max(t.ins.length, ...t.ins.map(mx)) : 0); if (mx(res.reduced) > 2 && !res.notes.length) uBad++; }
})));
ok(uBad === 0, `NAND-only and NOR-only implement the original on every row (${uN} conversions, direct + reduced + text)`);
let u = B.toUniversal('A+B', 'NAND'); ok(u.exprText === 'NAND(NAND(A, A), NAND(B, B))' && u.counts.reduced === 3, 'A+B -> 3 NANDs', u.exprText);
u = B.toUniversal('AB', 'NAND'); ok(u.exprText === 'NAND(NAND(A, B), NAND(A, B))' && u.counts.reduced === 2, 'AB -> 2 NANDs', u.exprText);
u = B.toUniversal("AB+CD", 'NAND'); ok(u.exprText === 'NAND(NAND(A, B), NAND(C, D))' && u.counts.reduced === 3, 'AB+CD -> NAND-NAND, 3 gates', u.exprText);
u = B.toUniversal('A+B', 'NOR'); ok(u.exprText === 'NOR(NOR(A, B), NOR(A, B))' && u.counts.reduced === 2, 'A+B -> 2 NORs', u.exprText);
u = B.toUniversal('AB', 'NOR'); ok(u.counts.reduced === 3, 'AB -> 3 NORs');
u = B.toUniversal("A'", 'NAND'); ok(u.exprText === 'NAND(A, A)' && u.counts.reduced === 1, "A' -> 1 NAND");
u = B.toUniversal('A', 'NAND'); ok(u.reduced.t === 'var' && u.counts.reduced === 0, 'A -> a wire');
u = B.toUniversal('A+1', 'NOR'); ok(u.constant === 1, 'constant 1 detected');
u = B.toUniversal('A^B', 'NAND'); ok(u.counts.reduced === 5 || u.counts.reduced === 4 || u.counts.reduced === 6, 'XOR NAND count', String(u.counts.reduced));
let wordErr = false; try { B.toUniversal('A AND B', 'NAND'); } catch (e) { wordErr = B.isBooleanError(e); } ok(wordErr, 'word operators flagged');
let sevenVars = false; try { B.toUniversal('ABCDEFG', 'NAND'); } catch (e) { sevenVars = B.isBooleanError(e); } ok(sevenVars, '7 variables flagged for the diagram tools');

section('Verilog generator');
const vexprs = ['AB', "A+B'", "AB+A'C", 'A^B', "(A+B)'", 'A', "A'", 'A+1', 'A.0', "A'B'C'D'+ABCD", 'A^B^C', "((A^B)C)+D'", 'ABCDEFGH', "(A+B)(C+D)(E+F)"];
for (let k = 0; k < 80; k++) vexprs.push(B.print(randAst(['A', 'B', 'C', 'D', 'E'], 3)));
let vBad = 0, vN = 0;
vexprs.forEach((e) => ['assign', 'gates', 'nand', 'nor'].forEach((style) => {
  const r = B.verilog(e, { style, moduleName: 'my_func', testbench: style === 'assign' });
  vN++;
  if (!r.ok) { vBad++; console.log('verilog fail', e, style, r.unsupported); return; }
  const code = r.code;
  if (!/^module my_func \(/m.test(code) || !/\nendmodule/.test(code)) vBad++;
  if ((code.match(/\(/g) || []).length !== (code.match(/\)/g) || []).length) vBad++;
  r.vars.forEach((v) => { if (!new RegExp('input\\s+wire\\s+' + v + '\\b').test(code)) vBad++; });
  if (!new RegExp('output\\s+wire\\s+' + r.outName + '\\b').test(code)) vBad++;
  if (!r.check.ok) { vBad++; console.log('selfcheck', e, style, r.check.why); }
  if (/compiled and verified|simulated successfully/i.test(code)) vBad++;
  if (style === 'nand' && /\b(and|or|xor|nor|not)\s+g\d/.test(code.split('// Testbench')[0])) vBad++;
  if (style === 'nor' && /\b(and|or|xor|nand|not)\s+g\d/.test(code.split('// Testbench')[0])) vBad++;
}));
ok(vBad === 0, `generated Verilog well-formed and logic-correct in ${vN} cases (4 styles)`);
// checker is sensitive: corrupt code must fail
let vr = B.verilog("AB+A'C", { style: 'assign' });
ok(!B.verilogSelfCheck(vr.code.replace('|', '&'), vr.vars, vr.outName, vr.truth).ok, 'self-check detects a corrupted operator');
ok(!B.verilogSelfCheck(vr.code.replace('~A', 'A'), vr.vars, vr.outName, vr.truth).ok, 'self-check detects a dropped inversion');
vr = B.verilog("AB+A'C", { style: 'assign', moduleName: 'f1' });
ok(vr.code.includes('assign F = (A & B) | (~A & C);'), 'exact assign line', vr.code);
vr = B.verilog('F+A', { style: 'assign' }); ok(vr.ok && vr.outName === 'Y' && /output\s+wire\s+Y/.test(vr.code), 'output renamed when F is an input');
vr = B.verilog('AB', { moduleName: 'module' }); ok(!vr.ok && /reserved/.test(vr.unsupported), 'keyword module name rejected');
vr = B.verilog('AB', { moduleName: '1abc' }); ok(!vr.ok, 'bad module name rejected');
vr = B.verilog('AB', { moduleName: 'a b' }); ok(!vr.ok, 'name with space rejected');
vr = B.verilog('A NAND B'); ok(!vr.ok && /not supported/.test(vr.unsupported), 'word operators flagged unsupported');
vr = B.verilog('A & B'); ok(!vr.ok, 'ampersand input flagged (not in the expression language)');
vr = B.verilog('ABCDEFGHI'); ok(!vr.ok && /8 variables/.test(vr.unsupported), '9 variables flagged');
vr = B.verilog('A+(B'); ok(!vr.ok, 'unbalanced input flagged');
vr = B.verilog(''); ok(!vr.ok, 'empty input flagged');
vr = B.verilog('1'); ok(vr.ok && vr.vars.length === 0 && /assign F = 1'b1;/.test(vr.code) && vr.check.ok, 'constant expression, no inputs');
vr = B.verilog('A', { style: 'gates' }); ok(vr.ok && /assign F = A;/.test(vr.code) && vr.check.ok, 'wire-through function');
ok(!/compiled|simulated/.test(B.verilog('AB').code.replace(/Not compiled or simulated by this tool/, '')), 'code never claims compile/simulation');

section('Practice Arena');
let qN = 0, qBad = 0; const cats = {}; const prompts = new Set();
for (const level of [1, 2, 3]) {
  for (let seed = 1; seed <= 120; seed++) {
    const quiz = B.genQuiz(B.makeRng(seed * 7 + level), { level, count: 10 });
    ok(quiz.length === 10, `quiz of 10 (level ${level}, seed ${seed})`);
    quiz.forEach((q) => {
      qN++; cats[q.category] = (cats[q.category] || 0) + 1; prompts.add(q.prompt);
      const err = B.validateQuestion(q); if (err) { qBad++; console.log('QBAD', q.category, level, q.prompt, err); }
      if (q.level !== level || q.points !== level) qBad++;
      // a wrong answer never scores, the right one always does
      if (q.type === 'mcq') {
        q.options.forEach((o, i) => { const res = B.checkAnswer(q, i); if (i === q.answer ? (!res.correct || res.points !== q.points) : (res.correct || res.points !== 0)) qBad++; });
      } else {
        const res = B.checkAnswer(q, q.expectedText === '—' ? '' : q.expectedText);
        if (!res.valid || !res.correct) { qBad++; console.log('typed expected fails', q.prompt, q.expectedText, JSON.stringify(res)); }
      }
    });
  }
}
ok(qBad === 0, `${qN} generated questions: exactly one correct option, answers re-verified, scoring correct`);
ok(Object.keys(cats).length === 8, 'all eight categories generated: ' + JSON.stringify(cats));
ok(prompts.size > 400, `varied questions (${prompts.size} distinct prompts)`);
// independent re-check of option semantics using only the ORIGINAL solver (not the generator's judge)
let indepBad = 0, indepN = 0;
for (let seed = 1; seed <= 60; seed++) {
  B.genQuiz(B.makeRng(seed * 13), { level: 1 + (seed % 3), count: 10, categories: ['expr', 'circuit', 'kmap'] }).forEach((q) => {
    if (q.type !== 'mcq' || !q.figure || !q.vars) return;
    let target = null;
    if (q.figure.kind === 'table') target = q.figure.rows.map((r) => Number(r[r.length - 1]));
    else if (q.figure.kind === 'kmap') target = [...Array(1 << q.figure.n).keys()].map((i) => (q.figure.ones.includes(i) ? 1 : 0));
    else if (q.figure.kind === 'circuit') target = B.treeTruth(q.figure.tree, q.vars);
    if (!target || !/expression|represent/.test(q.prompt)) return;
    indepN++;
    const good = q.options.filter((o) => { try { const t = S.tokenize(o); const ast = S.parse(t); return sameArr(Array.from({ length: target.length }, (_, i) => (S.evaluate(ast, S.envFor(q.vars, i)) ? 1 : 0)), target); } catch (e) { return false; } });
    if (good.length !== 1 || q.options.indexOf(good[0]) !== q.answer) indepBad++;
  });
}
ok(indepBad === 0 && indepN > 50, `independent truth-table re-check of ${indepN} expression/K-map/circuit questions`);
// typed answers
const tq = { type: 'input', kind: 'bits', expected: '01101001', points: 3 };
ok(B.checkAnswer(tq, '0110 1001').correct && !B.checkAnswer(tq, '01101000').correct && !B.checkAnswer(tq, '0110').valid, 'bits answer: right, wrong, invalid');
const tm = { type: 'input', kind: 'minterms', n: 3, expected: [1, 4, 6], points: 2 };
ok(B.checkAnswer(tm, '6, 1,4').correct && !B.checkAnswer(tm, '1,4').correct && !B.checkAnswer(tm, '9').valid && B.checkAnswer(tm, '1,4').points === 0, 'minterm answer: right, wrong, out of range');
const sq = { type: 'input', kind: 'expr', vars: ['A', 'B', 'C'], careRows: [0, 1, 2, 3, 4, 5, 6, 7], onesList: [0, 1, 2, 3], maxLiterals: 1, points: 3 };
ok(B.checkAnswer(sq, "A'").correct && !B.checkAnswer(sq, "A'B'+A'B").correct && !B.checkAnswer(sq, 'A').correct && !B.checkAnswer(sq, 'A+').valid, 'expression answer: minimal, not minimal, wrong, invalid');
ok(B.checkAnswer({ type: 'mcq', answer: 1, points: 2 }, 0).points === 0, 'no points for a wrong choice');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log(failures.slice(0, 30).join('\n')); process.exit(1); }
