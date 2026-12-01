/* ==========================================================================
   b2-core.js  -  Phase 2 Batch 2: logic engine, part 1 (no DOM)
   Boolean-algebra laws engine, SOP/POS conversion, equivalence comparison and
   the 2-6 variable K-map engine (layered 4-variable maps for 5 and 6 variables).

   It is built ON TOP of the original solver (script.js): the tokenizer, parser,
   evaluator and Quine-McCluskey (findPrimeImplicants / simplify) are the
   original functions, passed in as `S`. Nothing in script.js is changed.

   Works in the browser (window.BLA_B2) and in Node (tests/b2-harness.js).
   ========================================================================== */
(function (root) {
  'use strict';

  function create(S, A) {
    const B = { S, A };
    const MAXV = 8;                         // most variables the Batch 2 tools accept (K-map: 6)
    B.MAXV = MAXV;
    const isErr = (e) => e instanceof S.BooleanError;
    B.isBooleanError = isErr;
    const bad = (msg, level) => new S.BooleanError(msg, level);

    /* ------------------------------------------------------------------
       Parsing / printing / truth tables (uses the ORIGINAL tokenizer + parser)
       ------------------------------------------------------------------ */
    B.compile = function (src, maxVars) {
      const lim = maxVars || MAXV;
      const tokens = S.tokenize(src);
      S.checkParentheses(tokens);
      const ast = S.parse(tokens);
      const vars = S.collectVars(tokens);
      if (vars.length > lim) {
        throw bad(`This tool supports up to ${lim} variables. This expression uses ${vars.length} (${vars.join(', ')}).`, 'warning');
      }
      return { ast, vars };
    };

    const V = (name) => ({ type: 'var', name });
    const C = (value) => ({ type: 'const', value: !!value });
    const NOT = (a) => ({ type: 'not', operand: a });
    const AND = (l, r) => ({ type: 'and', left: l, right: r });
    const OR = (l, r) => ({ type: 'or', left: l, right: r });
    const XOR = (l, r) => ({ type: 'xor', left: l, right: r });
    B.V = V; B.C = C; B.NOT = NOT; B.AND = AND; B.OR = OR; B.XOR = XOR;

    function eq(a, b) {
      if (a.type !== b.type) return false;
      switch (a.type) {
        case 'var': return a.name === b.name;
        case 'const': return a.value === b.value;
        case 'not': return eq(a.operand, b.operand);
        default: return eq(a.left, b.left) && eq(a.right, b.right);
      }
    }
    B.same = eq;

    const PREC = { or: 1, xor: 2, and: 3, not: 4, var: 5, const: 5 };
    /* Same notation as the solver: + OR, juxtaposition (or .) AND, ^ XOR, ' NOT.
       Grouping is kept visible: (AB)C and A(BC) print differently, so the
       Associative Law can be shown. The output can always be parsed back. */
    function pr(n, spaced) {
      switch (n.type) {
        case 'var': return n.name;
        case 'const': return n.value ? '1' : '0';
        case 'not': {
          const o = n.operand;
          if (o.type === 'var' || o.type === 'const' || o.type === 'not') return pr(o, spaced) + "'";
          return '(' + pr(o, spaced) + ")'";
        }
        default: {
          let ls = pr(n.left, spaced), rs = pr(n.right, spaced);
          if (PREC[n.left.type] < PREC[n.type]) ls = '(' + ls + ')';
          if (PREC[n.right.type] <= PREC[n.type]) rs = '(' + rs + ')';
          if (n.type === 'and') return (/[01]$/.test(ls) || /^[01]/.test(rs)) ? ls + '.' + rs : ls + rs;
          const sym = n.type === 'or' ? '+' : '^';
          return spaced ? `${ls} ${sym} ${rs}` : ls + sym + rs;
        }
      }
    }
    B.print = pr;

    B.truth = function (ast, vars) {
      const total = 1 << vars.length, out = [];
      for (let i = 0; i < total; i++) out.push(S.evaluate(ast, S.envFor(vars, i)) ? 1 : 0);
      return out;
    };
    B.astVars = function (ast, set) {
      set = set || new Set();
      if (ast.type === 'var') set.add(ast.name);
      else if (ast.type === 'not') B.astVars(ast.operand, set);
      else if (ast.type !== 'const') { B.astVars(ast.left, set); B.astVars(ast.right, set); }
      return [...set].sort();
    };
    const unionVars = (a, b) => [...new Set([...a, ...b])].sort();
    B.unionVars = unionVars;
    /* Real evaluation of two ASTs over the union of their variables. */
    B.equivalent = function (a, b) {
      const vars = unionVars(B.astVars(a), B.astVars(b));
      const ta = B.truth(a, vars), tb = B.truth(b, vars);
      const mism = [];
      ta.forEach((v, i) => { if (v !== tb[i]) mism.push(i); });
      return { equal: mism.length === 0, vars, ta, tb, mismatches: mism };
    };
    B.parseText = (s) => B.compile(s).ast;
    const bin = (i, n) => i.toString(2).padStart(n, '0');
    B.bin = bin;

    /* tiny seeded random generator (mulberry32) so tests are reproducible */
    B.makeRng = function (seed) {
      let a = (seed >>> 0) || 1;
      const next = () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      return {
        next,
        int: (n) => Math.floor(next() * n),
        pick(arr) { return arr[Math.floor(next() * arr.length)]; },
        chance: (p) => next() < p,
        shuffle(arr) { const x = arr.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; },
      };
    };

    /* ==================================================================
       FEATURE 6 - BOOLEAN ALGEBRA LAWS
       Rewrite rules are patterns over the parser's own AST. X, Y, Z in a
       pattern stand for any sub-expression.
       ================================================================== */
    const P = (s) => S.parse(S.tokenize(s));
    const RULES = [];
    function R(law, label, lhs, rhs, comm) { RULES.push({ id: RULES.length, law, label, lhsText: lhs, rhsText: rhs, lhs: P(lhs), rhs: P(rhs), comm: !!comm }); }
    R('identity', 'X + 0 = X', 'X+0', 'X', true);
    R('identity', 'X · 1 = X', 'X.1', 'X', true);
    R('null', 'X + 1 = 1', 'X+1', '1', true);
    R('null', 'X · 0 = 0', 'X.0', '0', true);
    R('idempotent', 'X + X = X', 'X+X', 'X');
    R('idempotent', 'X · X = X', 'X.X', 'X');
    R('complement', "X + X' = 1", "X+X'", '1', true);
    R('complement', "X · X' = 0", "X.X'", '0', true);
    R('double_negation', "X'' = X", "X''", 'X');
    R('commutative', 'X + Y = Y + X', 'X+Y', 'Y+X');
    R('commutative', 'X · Y = Y · X', 'X.Y', 'Y.X');
    R('associative', '(X + Y) + Z = X + (Y + Z)', '(X+Y)+Z', 'X+(Y+Z)');
    R('associative', 'X + (Y + Z) = (X + Y) + Z', 'X+(Y+Z)', '(X+Y)+Z');
    R('associative', '(X · Y) · Z = X · (Y · Z)', '(X.Y).Z', 'X.(Y.Z)');
    R('associative', 'X · (Y · Z) = (X · Y) · Z', 'X.(Y.Z)', '(X.Y).Z');
    R('distributive', 'X(Y + Z) = XY + XZ', 'X.(Y+Z)', 'X.Y+X.Z');
    R('distributive', '(Y + Z)X = YX + ZX', '(Y+Z).X', 'Y.X+Z.X');
    R('distributive', 'XY + XZ = X(Y + Z)', 'X.Y+X.Z', 'X.(Y+Z)', true);
    R('distributive', 'X + YZ = (X + Y)(X + Z)', 'X+Y.Z', '(X+Y).(X+Z)', true);
    R('distributive', '(X + Y)(X + Z) = X + YZ', '(X+Y).(X+Z)', 'X+Y.Z', true);
    R('absorption', 'X + XY = X', 'X+X.Y', 'X', true);
    R('absorption', 'X(X + Y) = X', 'X.(X+Y)', 'X', true);
    R('demorgan', "(XY)' = X' + Y'", "(X.Y)'", "X'+Y'");
    R('demorgan', "(X + Y)' = X'Y'", "(X+Y)'", "X'.Y'");
    R('demorgan', "X' + Y' = (XY)'", "X'+Y'", "(X.Y)'");
    R('demorgan', "X'Y' = (X + Y)'", "X'.Y'", "(X+Y)'");
    B.RULES = RULES;

    function matchAll(p, n, b, comm) {
      if (p.type === 'var') {
        if (b[p.name]) return eq(b[p.name], n) ? [b] : [];
        return [Object.assign({}, b, { [p.name]: n })];
      }
      if (p.type === 'const') return n.type === 'const' && n.value === p.value ? [b] : [];
      if (p.type === 'not') return n.type === 'not' ? matchAll(p.operand, n.operand, b, comm) : [];
      if (n.type !== p.type) return [];
      const res = [];
      for (const b1 of matchAll(p.left, n.left, b, comm)) res.push(...matchAll(p.right, n.right, b1, comm));
      if (comm) for (const b1 of matchAll(p.left, n.right, b, comm)) res.push(...matchAll(p.right, n.left, b1, comm));
      return res;
    }
    function subst(p, b) {
      switch (p.type) {
        case 'var': return b[p.name];
        case 'const': return C(p.value);
        case 'not': return NOT(subst(p.operand, b));
        default: return { type: p.type, left: subst(p.left, b), right: subst(p.right, b) };
      }
    }
    function nodeAt(ast, path) { let n = ast; for (const s of path) n = s === 'L' ? n.left : s === 'R' ? n.right : n.operand; return n; }
    function replaceAt(ast, path, rep) {
      if (!path.length) return rep;
      const [s, ...rest] = path;
      if (s === 'O') return { type: 'not', operand: replaceAt(ast.operand, rest, rep) };
      if (s === 'L') return { type: ast.type, left: replaceAt(ast.left, rest, rep), right: ast.right };
      return { type: ast.type, left: ast.left, right: replaceAt(ast.right, rest, rep) };
    }
    B.nodeAt = nodeAt; B.replaceAt = replaceAt;

    /* Every transformation that can be applied right now, anywhere in the expression. */
    B.findApplications = function (ast) {
      const out = [], seen = new Set();
      (function walk(n, path) {
        RULES.forEach((rule) => {
          matchAll(rule.lhs, n, {}, rule.comm).forEach((bind) => {
            const rep = subst(rule.rhs, bind);
            if (eq(rep, n)) return;
            const whole = replaceAt(ast, path, rep);
            const key = rule.id + '|' + path.join('') + '|' + pr(whole);
            if (seen.has(key)) return;
            seen.add(key);
            out.push({ ruleId: rule.id, law: rule.law, label: rule.label, path: path.slice(), before: pr(n), after: pr(rep), resultAst: whole, result: pr(whole), atRoot: path.length === 0 });
          });
        });
        if (n.type === 'not') walk(n.operand, path.concat('O'));
        else if (n.type !== 'var' && n.type !== 'const') { walk(n.left, path.concat('L')); walk(n.right, path.concat('R')); }
      })(ast, []);
      return out;
    };

    /* The expression text split around the sub-expression at `path`, so the UI can highlight it. */
    B.printMarked = function (ast, path) {
      const whole = pr(ast);
      if (!path.length) return { before: '', mark: whole, after: '' };
      const sub = pr(nodeAt(ast, path));
      const T = pr(replaceAt(ast, path, V('\u00a7')));
      const i = T.indexOf('\u00a7');
      let pre = T.slice(0, i), post = T.slice(i + 1);
      if (pre + sub + post !== whole) { pre += '('; post = ')' + post; }
      return { before: pre, mark: sub, after: post, ok: pre + sub + post === whole };
    };

    /* Apply one transformation and PROVE it by evaluating both sides on every input. */
    B.applyTransformation = function (ast, app) {
      const check = B.equivalent(ast, app.resultAst);
      if (!check.equal) throw new Error('Internal check failed: "' + app.label + '" changed the function.');
      return { ast: app.resultAst, text: app.result, check };
    };

    const LAW_INFO = [
      { key: 'identity', name: 'Identity Law', forms: ['A + 0 = A', 'A · 1 = A'],
        plain: 'Adding 0 (OR with 0) or multiplying by 1 (AND with 1) changes nothing, just like adding 0 or multiplying by 1 in ordinary arithmetic. 0 and 1 are the "do nothing" values.',
        examples: [['B+0', 'B'], ['(A+C).1', 'A+C']] },
      { key: 'null', name: 'Null (Domination) Law', forms: ['A + 1 = 1', 'A · 0 = 0'],
        plain: 'OR with 1 is always 1, and AND with 0 is always 0. The constant "wins" no matter what the other input is.',
        examples: [['A+1', '1'], ['BC.0', '0']] },
      { key: 'idempotent', name: 'Idempotent Law', forms: ['A + A = A', 'A · A = A'],
        plain: 'Repeating the same input in an OR or AND gives the same input. Saying "A or A" is just "A".',
        examples: [['B+B', 'B'], ['(A+B)(A+B)', 'A+B']] },
      { key: 'complement', name: 'Complement Law', forms: ["A + A' = 1", "A · A' = 0"],
        plain: 'A signal and its opposite: "A or not A" is always true (1) and "A and not A" can never be true (0).',
        examples: [["C+C'", '1'], ["(A+B)(A+B)'", '0']] },
      { key: 'double_negation', name: 'Double Negation Law', forms: ["(A')' = A"],
        plain: 'Inverting twice brings you back to the original value. Two NOT gates in a row cancel each other.',
        examples: [["B''", 'B'], ["(A+B)''", 'A+B']] },
      { key: 'commutative', name: 'Commutative Law', forms: ['A + B = B + A', 'A · B = B · A'],
        plain: 'The order of the inputs of an OR or AND does not matter. It only reorders the terms, which helps to put matching terms next to each other.',
        examples: [['A+B', 'B+A'], ['AB', 'BA']] },
      { key: 'associative', name: 'Associative Law', forms: ['(A + B) + C = A + (B + C)', '(A · B) · C = A · (B · C)'],
        plain: 'When the same operator is repeated, it does not matter which pair you group first. Brackets can be moved freely.',
        examples: [['A+B+C', 'A+(B+C)'], ['ABC', 'A(BC)']] },
      { key: 'distributive', name: 'Distributive Law', forms: ['A(B + C) = AB + AC', 'A + BC = (A + B)(A + C)'],
        plain: 'AND spreads over OR like multiplication over addition. Unlike ordinary algebra, OR also spreads over AND. It can be used forwards (expand) or backwards (factor).',
        examples: [['A(B+C)', 'AB+AC'], ['A+BC', '(A+B)(A+C)'], ['AB+AC', 'A(B+C)']] },
      { key: 'absorption', name: 'Absorption Law', forms: ['A + AB = A', 'A(A + B) = A'],
        plain: 'If A already makes the whole thing true, adding a term that needs A as well (AB) adds nothing: A absorbs it.',
        examples: [['A+AB', 'A'], ['A(A+B)', 'A'], ['B+AB', 'B']] },
      { key: 'demorgan', name: "De Morgan's Laws", forms: ["(AB)' = A' + B'", "(A + B)' = A'B'"],
        plain: 'Breaking the bar: the NOT of an AND is the OR of the NOTs, and the NOT of an OR is the AND of the NOTs. Every NOT is pushed inside and the operator flips.',
        examples: [["(AB)'", "A'+B'"], ["(A+B)'", "A'B'"], ["A'+B'", "(AB)'"]] },
    ];
    B.LAW_INFO = LAW_INFO;
    B.lawName = (key) => (LAW_INFO.find((l) => l.key === key) || {}).name || key;

    /* A random application of a chosen law, for drills. Returns before/after and the
       set of laws that can produce exactly that result (so a "name the law" answer is unambiguous). */
    B.lawDrill = function (rng, opts) {
      opts = opts || {};
      const level = opts.level || 1;
      const allowed = opts.laws || LAW_INFO.map((l) => l.key);
      for (let attempt = 0; attempt < 200; attempt++) {
        const law = rng.pick(allowed);
        const rules = RULES.filter((r) => r.law === law);
        const rule = rng.pick(rules);
        const names = rng.shuffle(['A', 'B', 'C', 'D']);
        const lit = (nm) => (rng.chance(level > 1 ? 0.25 : 0.1) ? NOT(V(nm)) : V(nm));
        const operand = (nm, other) => {
          if (level > 1 && rng.chance(level > 2 ? 0.45 : 0.25)) { const a = lit(nm), b = V(other); return rng.chance(0.5) ? AND(a, b) : OR(a, b); }
          return lit(nm);
        };
        const bind = { X: operand(names[0], names[3]), Y: operand(names[1], names[3]), Z: operand(names[2], names[3]) };
        const before = subst(rule.lhs, bind), after = subst(rule.rhs, bind);
        const apps = B.findApplications(before);
        const producers = [...new Set(apps.filter((a) => a.result === pr(after)).map((a) => a.law))];
        if (!producers.length || !producers.includes(law)) continue;
        if (pr(before) === pr(after)) continue;
        return { law, ruleLabel: rule.label, before, after, beforeText: pr(before), afterText: pr(after), producers };
      }
      throw new Error('could not build a law drill');
    };

    /* ------------------------------------------------------------------
       minimize(): sum-of-products minimisation.
       Up to 4 variables it calls the ORIGINAL simplify() unchanged. For 5-6
       variables the original exhaustive cover search can take many seconds on
       dense functions, so the same prime implicants (from the original
       findPrimeImplicants) are covered with a bounded branch-and-bound search
       (most-constrained minterm first, greedy upper bound). If the search budget
       runs out the result is still a valid cover and is flagged `approximate`.
       ------------------------------------------------------------------ */
    const pcount = (x) => { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; };
    B.minimize = function (vars, ones, dcs, opts) {
      const n = vars.length;
      dcs = dcs || [];
      if (n <= 4) { const r = S.simplify(vars, ones, dcs); r.approximate = false; return r; }
      if (!ones.length) return { groups: [], simplified: '0', approximate: false };
      const budget = (opts && opts.budget) || 250000;
      const primes = S.findPrimeImplicants(ones, dcs);
      const care = new Set(ones);
      const cand = primes.map((p) => Object.assign({}, p, { cc: p.covers.filter((m) => care.has(m)) })).filter((p) => p.cc.length);
      const lits = (p) => n - pcount(p.mask);
      const chosen = [];
      for (const m of ones) { const cov = cand.filter((p) => p.cc.includes(m)); if (cov.length === 1 && !chosen.includes(cov[0])) chosen.push(cov[0]); }
      const rem0 = new Set(ones); chosen.forEach((p) => p.cc.forEach((m) => rem0.delete(m)));
      const cost = (arr) => [arr.length, arr.reduce((t, p) => t + lits(p), 0)];
      const better = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
      // greedy upper bound
      let best = null;
      { const rem = new Set(rem0), pick = [];
        while (rem.size) { let bp = null, bc = -1; for (const p of cand) { const c = p.cc.filter((m) => rem.has(m)).length; if (c > bc || (c === bc && lits(p) < lits(bp))) { bc = c; bp = p; } } pick.push(bp); bp.cc.forEach((m) => rem.delete(m)); }
        best = { cost: cost(pick), picked: pick }; }
      let nodes = 0, exceeded = false;
      (function search(rem, picked) {
        if (exceeded) return;
        if (!rem.size) { const c = cost(picked); if (better(c, best.cost)) best = { cost: c, picked: picked.slice() }; return; }
        if (picked.length + 1 > best.cost[0]) return;
        if (++nodes > budget) { exceeded = true; return; }
        let bm = null, bl = null;
        for (const m of rem) { const l = cand.filter((p) => p.cc.includes(m)); if (!bl || l.length < bl.length) { bm = m; bl = l; if (l.length === 1) break; } }
        void bm;
        bl.slice().sort((a, b) => b.cc.filter((m) => rem.has(m)).length - a.cc.filter((m) => rem.has(m)).length).forEach((p) => {
          const next = new Set([...rem].filter((x) => !p.cc.includes(x)));
          picked.push(p); search(next, picked); picked.pop();
        });
      })(rem0, []);
      const selected = chosen.concat(best.picked);
      const groups = selected.map((p) => {
        let term = '';
        for (let k = 0; k < n; k++) { const bit = n - 1 - k; if ((p.mask >> bit) & 1) continue; term += ((p.value >> bit) & 1) ? vars[k] : vars[k] + "'"; }
        return { value: p.value, mask: p.mask, covers: p.covers, term: term || '1' };
      });
      const firstPos = (g) => { for (let k = 0; k < n; k++) if (!((g.mask >> (n - 1 - k)) & 1)) return k; return 0; };
      groups.sort((a, b) => { const d = firstPos(a) - firstPos(b); if (d) return d; return a.term < b.term ? -1 : a.term > b.term ? 1 : 0; });
      return { groups, simplified: groups.length === 1 && groups[0].term === '1' ? '1' : groups.map((g) => g.term).join('+'), approximate: exceeded };
    };

    /* ==================================================================
       FEATURE 7 - SOP / POS
       ================================================================== */
    const minText = (i, vars) => vars.map((v, k) => (((i >> (vars.length - 1 - k)) & 1) ? v : v + "'")).join('');
    const maxText = (i, vars) => '(' + vars.map((v, k) => (((i >> (vars.length - 1 - k)) & 1) ? v + "'" : v)).join('+') + ')';
    B.minTermText = minText; B.maxTermText = maxText;

    function posFromGroups(groups, vars) {
      const n = vars.length;
      const sums = groups.map((g) => {
        const lits = [];
        for (let k = 0; k < n; k++) {
          const bit = n - 1 - k;
          if ((g.mask >> bit) & 1) continue;
          lits.push(((g.value >> bit) & 1) ? vars[k] + "'" : vars[k]);
        }
        return lits;
      });
      return sums;
    }

    /* input: {mode:'expr', src} | {mode:'minterms', n, minterms, dontCares} | {mode:'maxterms', n, maxterms, dontCares} */
    B.sopPos = function (input) {
      let vars, cells, ast = null, srcText = '';
      const dcs = [];
      if (input.mode === 'expr') {
        const c = B.compile(input.src, 6);
        vars = c.vars; ast = c.ast; srcText = pr(c.ast);
        if (!vars.length) {   // constant expression: still handle it, with no variables
          throw bad('This expression has no variables. Add at least one variable, for example A+A\'.');
        }
        cells = B.truth(ast, vars);
      } else {
        const n = input.n;
        if (!Number.isInteger(n) || n < 2 || n > 6) throw bad('Use between 2 and 6 variables.');
        vars = 'ABCDEF'.slice(0, n).split('');
        const total = 1 << n;
        const dc = new Set(input.dontCares || []);
        const given = new Set(input.mode === 'maxterms' ? input.maxterms : input.minterms);
        for (const v of given) if (dc.has(v)) throw bad(`${v} is listed both as a ${input.mode === 'maxterms' ? 'maxterm' : 'minterm'} and as a don't-care.`);
        cells = [];
        for (let i = 0; i < total; i++) {
          if (dc.has(i)) { cells.push('X'); dcs.push(i); }
          else if (input.mode === 'maxterms') cells.push(given.has(i) ? 0 : 1);
          else cells.push(given.has(i) ? 1 : 0);
        }
        srcText = input.mode === 'maxterms' ? `ΠM(${[...given].sort((a, b) => a - b).join(', ')})` : `Σm(${[...given].sort((a, b) => a - b).join(', ')})`;
        if (dcs.length) srcText += ` + d(${dcs.join(', ')})`;
      }
      const n = vars.length;
      const minterms = [], maxterms = [];
      cells.forEach((v, i) => { if (v === 1) minterms.push(i); else if (v === 0) maxterms.push(i); });

      const canonSOP = minterms.length ? minterms.map((m) => minText(m, vars)).join('+') : '0';
      const canonPOS = maxterms.length ? maxterms.map((m) => maxText(m, vars)).join('') : '1';

      const sopS = B.minimize(vars, minterms, dcs);
      const sopGroups = sopS.groups;
      const simpSOP = sopS.simplified;

      const posS = B.minimize(vars, maxterms, dcs);   // simplify F' (the zeros), then De Morgan
      let simpPOS, posSums, fComplement;
      if (!maxterms.length) { simpPOS = '1'; posSums = []; fComplement = '0'; }
      else if (posS.groups.length === 1 && posS.groups[0].term === '1') { simpPOS = '0'; posSums = []; fComplement = '1'; }
      else {
        posSums = posFromGroups(posS.groups, vars);
        simpPOS = posSums.map((l) => (l.length > 1 ? '(' + l.join('+') + ')' : l[0])).join('');
        fComplement = posS.simplified;
      }

      /* Verify every produced form on every care row by really evaluating it. */
      const check = (text, label) => {
        const a = B.parseText(text);
        const bad2 = [];
        for (let i = 0; i < (1 << n); i++) {
          if (cells[i] === 'X') continue;
          const got = S.evaluate(a, S.envFor(vars, i)) ? 1 : 0;
          if (got !== cells[i]) bad2.push(i);
        }
        return { label, text, ok: bad2.length === 0, badRows: bad2 };
      };
      const verification = [check(canonSOP, 'Canonical SOP'), check(canonPOS, 'Canonical POS'), check(simpSOP, 'Simplified SOP'), check(simpPOS, 'Simplified POS')];

      const fmtList = (l) => (l.length ? l.join(', ') : '—');
      const steps = [];
      steps.push({ title: 'Truth table', text: `F has ${n} variable${n > 1 ? 's' : ''} (${vars.join(', ')}), so the truth table has ${1 << n} rows. F = 1 on ${minterms.length} row${minterms.length === 1 ? '' : 's'}, F = 0 on ${maxterms.length}${dcs.length ? `, and ${dcs.length} row${dcs.length === 1 ? ' is' : 's are'} don't-care (X)` : ''}.` });
      steps.push({ title: 'Minterms (rows where F = 1)', text: 'A minterm is the AND of all variables for one row: a variable appears plain if its bit is 1 and complemented if its bit is 0.',
        lines: minterms.map((m) => `m${m} = ${bin(m, n)} → ${minText(m, vars)}`) });
      steps.push({ title: 'Canonical SOP', text: `OR the minterms together: F = Σm(${fmtList(minterms)}). "Canonical" means every term contains every variable. It is a complete listing, not a simplified answer.`, result: canonSOP });
      steps.push({ title: 'Maxterms (rows where F = 0)', text: 'A maxterm is the OR of all variables for one row where F = 0: a variable appears plain if its bit is 0 and complemented if its bit is 1 (the opposite of a minterm), so that the sum is 0 exactly on that row.',
        lines: maxterms.map((m) => `M${m} = ${bin(m, n)} → ${maxText(m, vars)}`) });
      steps.push({ title: 'Canonical POS', text: `AND the maxterms together: F = ΠM(${fmtList(maxterms)}). Minterm numbers and maxterm numbers are complementary: every row index not used by Σm is used by ΠM${dcs.length ? " (don't-care rows appear in neither list)" : ''}.`, result: canonPOS });
      steps.push({ title: 'Simplified SOP (Quine-McCluskey)', text: minterms.length
        ? `Merge minterms (and don't-cares) that differ in one bit, then choose the smallest set of prime implicants that covers every minterm.` : 'There are no minterms, so F is the constant 0.',
        lines: sopGroups.map((g) => `${g.term}  covers ${g.covers.map((c) => 'm' + c).join(', ')}`), result: simpSOP });
      if (!maxterms.length) steps.push({ title: 'Simplified POS', text: 'F is never 0 on a care row, so F = 1 and the product of sums is empty (= 1).', result: simpPOS });
      else if (simpPOS === '0') steps.push({ title: 'Simplified POS', text: 'F is 0 on every care row, so F = 0.', result: simpPOS });
      else steps.push({ title: 'Simplified POS (simplify F′, then De Morgan)', text: `Simplify the zeros as if they were ones: F' = ${fComplement}. Then complement both sides using De Morgan's laws: every product term of F' becomes a sum of complemented literals.`,
        lines: posS.groups.map((g, i) => `${g.term}  →  (${posSums[i].join('+')})`), result: simpPOS });
      if (dcs.length) steps.push({ title: "Note on don't-cares", text: "Don't-care rows may be treated as 1 or 0, whichever gives the simpler answer, separately for the SOP and the POS. The two simplified forms therefore agree on every care row but can differ on don't-care rows. The canonical forms never include don't-care rows." });

      return {
        mode: input.mode, source: srcText, vars, n, cells, minterms, maxterms, dontCares: dcs,
        sigma: `Σm(${fmtList(minterms)})`, pi: `ΠM(${fmtList(maxterms)})`,
        canonicalSOP: canonSOP, canonicalPOS: canonPOS, simplifiedSOP: simpSOP, simplifiedPOS: simpPOS,
        sopGroups, posGroups: posS.groups, posSums, steps, verification, allVerified: verification.every((v) => v.ok),
        canonicalLiterals: { sop: minterms.length * n, pos: maxterms.length * n }, approximate: !!(sopS.approximate || posS.approximate),
      };
    };

    /* ==================================================================
       FEATURE 11 - EQUIVALENCE
       ================================================================== */
    B.compare = function (srcA, srcB) {
      const a = B.compile(srcA), b = B.compile(srcB);
      const vars = unionVars(a.vars, b.vars);
      const ta = B.truth(a.ast, vars), tb = B.truth(b.ast, vars);
      const mismatches = [];
      ta.forEach((v, i) => { if (v !== tb[i]) mismatches.push(i); });
      const n = vars.length;
      const rows = ta.map((v, i) => ({ index: i, bits: bin(i, n), a: v, b: tb[i], match: v === tb[i] }));
      const envOf = (i) => { const o = {}; vars.forEach((x, k) => { o[x] = (i >> (n - 1 - k)) & 1; }); return o; };
      return {
        vars, varsA: a.vars, varsB: b.vars, onlyInA: a.vars.filter((v) => !b.vars.includes(v)), onlyInB: b.vars.filter((v) => !a.vars.includes(v)),
        textA: pr(a.ast), textB: pr(b.ast), astA: a.ast, astB: b.ast, ta, tb, rows, mismatches,
        equivalent: mismatches.length === 0,
        counterexample: mismatches.length ? { index: mismatches[0], env: envOf(mismatches[0]), a: ta[mismatches[0]], b: tb[mismatches[0]] } : null,
        diffCount: mismatches.length, total: 1 << n,
      };
    };

    /* ==================================================================
       FEATURE 9 - 2..6 VARIABLE K-MAPS
       n <= 4: one map. n = 5: two 4-variable maps (layer variable A).
       n = 6: four 4-variable maps (layer variables AB in Gray order 00,01,11,10).
       Cell index = binary number of the variables (first variable = MSB).
       ================================================================== */
    const gray = (k) => (k === 0 ? [''] : k === 1 ? ['0', '1'] : ['00', '01', '11', '10']);
    B.kmGeo = function (n, names) {
      if (!Number.isInteger(n) || n < 2 || n > 6) throw new Error('K-map supports 2 to 6 variables');
      const vars = names ? names.slice() : 'ABCDEF'.slice(0, n).split('');
      const L = n > 4 ? n - 4 : 0, m4 = n - L;
      const rv = m4 === 2 ? 1 : m4 === 3 ? 1 : 2, cv = m4 - rv;
      const layerLabels = gray(L), rowLabels = gray(rv), colLabels = gray(cv);
      const layers = layerLabels.map((ll) => ({ label: ll, grid: rowLabels.map((rl) => colLabels.map((cl) => parseInt(ll + rl + cl, 2))) }));
      const posOf = {};
      layers.forEach((ly, li) => ly.grid.forEach((row, r) => row.forEach((m, c) => { posOf[m] = { layer: li, r, c }; })));
      return { n, vars, L, rv, cv, layerVars: vars.slice(0, L), rowVars: vars.slice(L, L + rv), colVars: vars.slice(L + rv), layerLabels, rowLabels, colLabels, layers, posOf, total: 1 << n };
    };
    /* neighbours of cell m: flip each variable once. */
    B.kmNeighbors = function (geo, m) {
      const out = [];
      const p = geo.posOf[m];
      for (let vi = geo.n - 1; vi >= 0; vi--) {       // vi = index in vars, 0 = MSB
        const nm = m ^ (1 << (geo.n - 1 - vi));
        const q = geo.posOf[nm];
        const type = vi < geo.L ? 'layer' : vi < geo.L + geo.rv ? 'row' : 'col';
        const d = type === 'layer' ? Math.abs(p.layer - q.layer) : type === 'row' ? Math.abs(p.r - q.r) : Math.abs(p.c - q.c);
        out.push({ m: nm, variable: geo.vars[vi], type, wrap: d > 1 });
      }
      return out;
    };
    B.kmLayerAdjacency = function (geo) {
      const labels = geo.layerLabels, out = [];
      if (geo.L === 0) return out;
      for (let i = 0; i < labels.length; i++) {
        const j = (i + 1) % labels.length;
        if (labels.length === 2 && i === 1) break;
        out.push({ a: labels[i], b: labels[j], wrap: j === 0 && labels.length > 2 });
      }
      return out;
    };

    const popc = (x) => { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; };
    /* subcube check for a user-chosen set of cells */
    B.kmCheckGroup = function (geo, cells, ones, dcs) {
      const n = geo.n;
      const set = [...new Set(cells)].sort((a, b) => a - b);
      const size = set.length;
      if (!size) return { ok: false, reason: 'Select at least one cell.' };
      const oneSet = new Set(ones), dcSet = new Set(dcs || []);
      if ((size & (size - 1)) !== 0) return { ok: false, size, reason: `A group must contain 1, 2, 4, 8, 16, 32 or 64 cells. ${size} is not a power of 2.` };
      const zeros = set.filter((c) => !oneSet.has(c) && !dcSet.has(c));
      if (zeros.length) return { ok: false, size, reason: `The group contains cell${zeros.length > 1 ? 's' : ''} ${zeros.join(', ')} where F = 0. A group may only contain 1s and don't-cares.` };
      let diff = 0;
      set.forEach((c) => { diff |= c ^ set[0]; });
      if (size !== (1 << popc(diff))) return { ok: false, size, reason: 'These cells are not a block of mutually adjacent cells: they do not form a rectangle (also across wrap-around edges and between maps) in which only the same variables change.' };
      const mask = diff, value = set[0] & ~diff;
      const term = [];
      geo.vars.forEach((v, k) => { const bit = n - 1 - k; if (!((mask >> bit) & 1)) term.push(((value >> bit) & 1) ? v : v + "'"); });
      const usefulOnes = set.filter((c) => oneSet.has(c)).length;
      const primes = S.findPrimeImplicants(ones, dcs || []);
      const isPrime = primes.some((p) => p.value === value && p.mask === mask);
      return { ok: true, size, term: term.join('') || '1', value, mask, ones: usefulOnes, dcs: size - usefulOnes, prime: isPrime, onlyDontCares: usefulOnes === 0 };
    };

    B.kmSolve = function (geo, ones, dcs) {
      dcs = dcs || [];
      const n = geo.n;
      const sol = B.minimize(geo.vars, ones, dcs);
      const primes = ones.length ? S.findPrimeImplicants(ones, dcs) : [];
      const careSet = new Set(ones);
      const coverCount = {};
      ones.forEach((m) => { coverCount[m] = primes.filter((p) => p.covers.includes(m)).length; });
      const groups = sol.groups.map((g, gi) => {
        const cells = g.covers.slice().sort((a, b) => a - b);
        const eliminated = [], fixed = [];
        geo.vars.forEach((v, k) => { const bit = n - 1 - k; if ((g.mask >> bit) & 1) eliminated.push(v); else fixed.push({ v, val: (g.value >> bit) & 1 }); });
        const layersTouched = [...new Set(cells.map((c) => geo.posOf[c].layer))].sort((a, b) => a - b);
        const rowsPos = [...new Set(cells.map((c) => geo.posOf[c].r))].sort((a, b) => a - b);
        const colsPos = [...new Set(cells.map((c) => geo.posOf[c].c))].sort((a, b) => a - b);
        const wrapSet = (arr, len) => len === 4 && arr.length === 2 && arr[0] === 0 && arr[1] === 3;
        const wrapRows = wrapSet(rowsPos, geo.rowLabels.length), wrapCols = wrapSet(colsPos, geo.colLabels.length), wrapLayers = wrapSet(layersTouched, geo.layerLabels.length);
        const essential = g.covers.some((m) => careSet.has(m) && coverCount[m] === 1);
        const careCells = cells.filter((c) => careSet.has(c)), dcCells = cells.filter((c) => !careSet.has(c));
        return { index: gi, value: g.value, mask: g.mask, term: g.term, cells, careCells, dcCells, size: cells.length, eliminated, fixed, layers: layersTouched, wrapRows, wrapCols, wrapLayers, essential };
      });
      return { simplified: sol.simplified, groups, primes: primes.length, vars: geo.vars, approximate: !!sol.approximate };
    };

    B.kmExplainGroup = function (geo, g) {
      const parts = [];
      const cellsTxt = g.cells.map((c) => 'm' + c).join(', ');
      parts.push(`Group of ${g.size} cell${g.size === 1 ? '' : 's'} (${cellsTxt})${g.dcCells.length ? `, including don't-care cell${g.dcCells.length > 1 ? 's' : ''} ${g.dcCells.map((c) => 'm' + c).join(', ')}` : ''}.`);
      if (g.eliminated.length) parts.push(`${g.eliminated.join(', ')} ${g.eliminated.length > 1 ? 'take' : 'takes'} both values 0 and 1 inside the group, so ${g.eliminated.length > 1 ? 'they drop' : 'it drops'} out.`);
      else parts.push('No variable changes inside the group.');
      if (g.fixed.length) parts.push(`${g.fixed.map((f) => `${f.v} = ${f.val}`).join(', ')} stay${g.fixed.length === 1 ? 's' : ''} constant, giving the product term ${g.term}.`);
      else parts.push('Every variable drops out, so the term is 1 (the function is 1 everywhere).');
      if (geo.L > 0) {
        const labs = g.layers.map((l) => geo.layerLabels[l]);
        if (g.layers.length === 1) parts.push(`It lies entirely inside the map ${geo.layerVars.join('')} = ${labs[0]}.`);
        else if (g.layers.length === geo.layerLabels.length) parts.push(`It spans all ${g.layers.length} maps, so ${geo.layerVars.join(' and ')} drop${geo.layerVars.length === 1 ? 's' : ''} out.`);
        else parts.push(`It spans the maps ${labs.map((l) => geo.layerVars.join('') + ' = ' + l).join(' and ')}. Cells in neighbouring maps are adjacent when they sit at the same row and column and the map labels differ in exactly one bit.`);
        if (g.wrapLayers) parts.push('The two end maps (' + labs.join(' and ') + ') are adjacent because the map labels wrap around like a ring (00 and 10 differ in one bit).');
      }
      const wraps = [];
      if (g.wrapRows) wraps.push('top and bottom edges');
      if (g.wrapCols) wraps.push('left and right edges');
      if (wraps.length) parts.push(`It wraps around the ${wraps.join(' and ')} of the map (Gray code makes the first and last row/column neighbours).`);
      parts.push(g.essential ? 'It is essential: it is the only prime group covering at least one of its 1-cells.' : 'It is not essential, but it is part of the cover chosen by Quine-McCluskey (smallest number of terms, then fewest literals).');
      return parts.join(' ');
    };

    B.kmFromExpression = function (src) {
      const c = B.compile(src, 6);
      if (c.vars.length < 2) throw bad('Use at least two variables for a K-map.');
      const t = B.truth(c.ast, c.vars);
      const ones = [], zeros = [];
      t.forEach((v, i) => (v ? ones : zeros).push(i));
      return { vars: c.vars, ones, text: pr(c.ast), truth: t };
    };

    return B;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { create };
  else root.BLA_B2_CREATE = create;
})(typeof window !== 'undefined' ? window : this);
