// Regression tests for the ORIGINAL solver core (runs in Node, no browser needed).
// Usage: node tests/solver-regression.js
const path = require('path');
const S = require(path.resolve(process.argv[2] || path.join(__dirname, '..'), 'script.js'));
let pass = 0, fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : `\n   got:  ${JSON.stringify(got)}\n   want: ${JSON.stringify(want)}`));
}
const simp = (e) => S.analyzeExpression(e).simplified;
const mins = (e) => S.analyzeExpression(e).minterms;

// --- expression solver ---
eq("A+A'B  -> A+B", simp("A+A'B"), 'A+B');
eq("AB+AB' -> A", simp("AB+AB'"), 'A');
eq("(A+B)' -> A'B'", simp("(A+B)'"), "A'B'");
eq('A^B -> A\'B+AB\'', simp('A^B'), "A'B+AB'");
eq("AB+A'C+BC -> A'C+AB (consensus term dropped)", simp("AB+A'C+BC"), "A'C+AB");
eq('A+A\' tautology', S.analyzeExpression("A+A'").status, 'tautology');
eq("A.A' contradiction", S.analyzeExpression("A.A'").status, 'contradiction');
eq('A+BC minterms', mins('A+BC'), [3, 4, 5, 6, 7]);
eq('curly apostrophe accepted', simp('A’+A'), '1');
eq('implicit AND binds tighter than XOR: AB^C', mins('AB^C'), [1, 3, 5, 6]);
eq('constants 1', simp('A+1'), '1');
// --- truth table ---
const t = S.analyzeExpression('A.B');
eq('truth table cells A.B', t.cells, [0, 0, 0, 1]);
eq('truth table vars', t.vars, ['A', 'B']);
// --- minterm solver + don't cares ---
{ // tie between A'B'+CD and A'D+CD: verify semantically instead of by string
  const r = S.analyzeMinterms(4, '1,3,7,11,15', '0,2,5');
  const cov = new Set(); r.groups.forEach((g) => g.covers.forEach((m) => cov.add(m)));
  const care = [1,3,7,11,15], dc = [0,2,5];
  const okAll = care.every((m) => cov.has(m));
  const okZero = [...cov].every((m) => care.includes(m) || dc.includes(m));
  eq('Σm(1,3,7,11,15)+d(0,2,5): covers all minterms, no zeros, 2 terms', [okAll, okZero, r.groups.length], [true, true, 2]);
}
eq('Σm(0,2,8,10) -> B\'D\'', S.analyzeMinterms(4, '0,2,8,10', '').simplified, "B'D'");
eq('Σm(3,5,6,7) 3 vars', S.analyzeMinterms(3, '3,5,6,7', '').simplified, 'AB+AC+BC');
// --- K-map ---
const k = S.analyzeMinterms(4, '0,2,8,10', '').kmap;
eq('kmap row labels (gray)', k.rowLabels, ['00', '01', '11', '10']);
eq('kmap col labels (gray)', k.colLabels, ['00', '01', '11', '10']);
eq('kmap corner cells wrap (m0,m2,m8,m10 are 1)', [k.grid[0][0].val, k.grid[0][3].val, k.grid[3][0].val, k.grid[3][3].val], [1, 1, 1, 1]);
const g = S.analyzeMinterms(4, '0,2,8,10', '').groups;
eq('one group covering four corners', g.map((x) => x.covers), [[0, 2, 8, 10]]);
// --- equivalence ---
eq("De Morgan (AB)' == A'+B'", S.checkEquivalence("(AB)'", "A'+B'").equivalent, true);
eq('A+B vs AB not equivalent', S.checkEquivalence('A+B', 'AB').equivalent, false);
eq('A+B vs AB differences', S.checkEquivalence('A+B', 'AB').diffs.map((d) => d.index), [1, 2]);
eq('Distributive A+BC == (A+B)(A+C)', S.checkEquivalence('A+BC', '(A+B)(A+C)').equivalent, true);
// --- error handling ---
const throwsBE = (f) => { try { f(); return false; } catch (e) { return e.name === 'BooleanError'; } };
eq('empty input -> BooleanError', throwsBE(() => S.analyzeExpression('')), true);
eq('bad char -> BooleanError', throwsBE(() => S.analyzeExpression('A+$')), true);
eq('unbalanced paren -> BooleanError', throwsBE(() => S.analyzeExpression('(A+B')), true);
eq('5 variables -> warning BooleanError', throwsBE(() => S.analyzeExpression('A+B+C+D+E')), true);
eq('minterm out of range -> BooleanError', throwsBE(() => S.analyzeMinterms(3, '9', '')), true);
eq('minterm/dc overlap -> BooleanError', throwsBE(() => S.analyzeMinterms(3, '1', '1')), true);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
