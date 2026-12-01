/* ==========================================================================
   p2-core.js  -  Phase 2 Batch 1: shared logic (no DOM code in here)
   --------------------------------------------------------------------------
   Uses the ORIGINAL solver (script.js) for parsing, truth tables and
   Quine-McCluskey. Nothing in script.js is changed or re-implemented.

   1. step-by-step simplifier  (every step is machine-checked on all inputs)
   2. circuit trees, layout and SVG drawing (logic gate symbols)
   3. K-map learning helpers (neighbours, group checking, terms)
   4. simulator helpers (gate functions, small netlists, SR latch)

   Browser:  window.BLA2        Node tests:  require('./p2-core.js').create(deps)
   ========================================================================== */
(function (root) {
  'use strict';

  function create(S) {
    const A = {};

    /* ======================================================================
       1. EXPRESSION TREE + PRINTING
       n-ary nodes: {t:'and'|'or'|'xor'|'not', args:[...]}, leaves {t:'var',n} {t:'const',v}
       ====================================================================== */
    const V = (n) => ({ t: 'var', n });
    const K = (v) => ({ t: 'const', v: !!v });
    const NOT = (x) => ({ t: 'not', args: [x] });

    function mk(t, args) {
      if (t === 'and' || t === 'or') {
        const flat = [];
        args.forEach((a) => { if (a.t === t) flat.push(...a.args); else flat.push(a); });
        if (flat.length === 0) return K(t === 'and');
        if (flat.length === 1) return flat[0];
        return { t, args: flat };
      }
      return { t, args };
    }

    /* parser AST (script.js) -> n-ary tree (same-operator chains merged) */
    function conv(a) {
      switch (a.type) {
        case 'var': return V(a.name);
        case 'const': return K(a.value);
        case 'not': return NOT(conv(a.operand));
        case 'and': return mk('and', [conv(a.left), conv(a.right)]);
        case 'or': return mk('or', [conv(a.left), conv(a.right)]);
        case 'xor': return { t: 'xor', args: [conv(a.left), conv(a.right)] };
        default: throw new Error('Unknown node ' + a.type);
      }
    }

    function key(n) {
      switch (n.t) {
        case 'var': return n.n;
        case 'const': return n.v ? '1' : '0';
        case 'not': return '!' + key(n.args[0]);
        default: {
          const ks = n.args.map(key);
          if (n.t !== 'xor' || true) ks.sort();
          return n.t + '(' + ks.join(',') + ')';
        }
      }
    }

    const PREC = { or: 1, xor: 2, and: 3, not: 4, var: 5, const: 5 };
    function print(n) {
      switch (n.t) {
        case 'var': return n.n;
        case 'const': return n.v ? '1' : '0';
        case 'not': {
          const a = n.args[0];
          return (PREC[a.t] >= 4 ? print(a) : '(' + print(a) + ')') + "'";
        }
        case 'and': {
          const hasConst = n.args.some((x) => x.t === 'const');
          const parts = n.args.map((x) => (PREC[x.t] > PREC.and ? print(x) : '(' + print(x) + ')'));
          return parts.join(hasConst ? '.' : '');
        }
        case 'or': return n.args.map(print).join('+');
        case 'xor': return n.args.map((x) => (PREC[x.t] > PREC.xor ? print(x) : '(' + print(x) + ')')).join('^');
        default: return '?';
      }
    }
    /* print the ORIGINAL grouping of a parser AST (keeps brackets such as A+(B+C)) */
    function printBin(a, top) {
      const P = { or: 1, xor: 2, and: 3 };
      const wrap = (child, parentType, right) => {
        const s = printBin(child);
        const cp = P[child.type] || 9;
        const pp = P[parentType];
        return (cp < pp || (cp === pp && right)) ? '(' + s + ')' : s;
      };
      switch (a.type) {
        case 'var': return a.name;
        case 'const': return a.value ? '1' : '0';
        case 'not': {
          const c = a.operand;
          return (c.type === 'var' || c.type === 'const' || c.type === 'not' ? printBin(c) : '(' + printBin(c) + ')') + "'";
        }
        case 'and': {
          const hasConst = [a.left, a.right].some((x) => x.type === 'const');
          return wrap(a.left, 'and', false) + (hasConst ? '.' : '') + wrap(a.right, 'and', true);
        }
        case 'or': return wrap(a.left, 'or', false) + '+' + wrap(a.right, 'or', true);
        case 'xor': return wrap(a.left, 'xor', false) + '^' + wrap(a.right, 'xor', true);
        default: return '?';
      }
    }

    function ev(n, env) {
      switch (n.t) {
        case 'var': return !!env[n.n];
        case 'const': return n.v;
        case 'not': return !ev(n.args[0], env);
        case 'and': return n.args.every((x) => ev(x, env));
        case 'or': return n.args.some((x) => ev(x, env));
        case 'xor': return n.args.reduce((s, x) => s !== ev(x, env), false);
        default: throw new Error('bad node');
      }
    }
    function varsOf(n, set) {
      set = set || new Set();
      if (n.t === 'var') set.add(n.n); else if (n.args) n.args.forEach((x) => varsOf(x, set));
      return set;
    }
    function sameFunction(a, b, vars) {
      const total = 1 << vars.length;
      for (let i = 0; i < total; i++) {
        const env = S.envFor(vars, i);
        if (ev(a, env) !== ev(b, env)) return false;
      }
      return true;
    }
    function literalCount(n) {
      if (n.t === 'var') return 1;
      if (n.t === 'const') return 0;
      return n.args.reduce((s, x) => s + literalCount(x), 0);
    }

    /* ======================================================================
       2. RULES  (each returns the FIRST applicable rewrite at one node)
       ====================================================================== */
    const isNotOf = (a, b) => a.t === 'not' && key(a.args[0]) === key(b);
    const complementary = (a, b) => isNotOf(a, b) || isNotOf(b, a);
    const termSet = (x, t) => (x.t === t ? x.args.map(key) : [key(x)]);   // factors of a product / terms of a sum
    const isSubset = (a, b) => a.length < b.length && a.every((k) => b.includes(k));
    const neg = (x) => (x.t === 'not' ? x.args[0] : NOT(x));
    const P = print;

    function ruleAt(node) {
      const t = node.t;
      const args = node.args || [];

      if (t === 'not') {
        const a = args[0];
        if (a.t === 'not') {
          return { law: 'Double Negation Law', why: `Two NOTs cancel each other: (${P(a.args[0])})'' = ${P(a.args[0])}.`, whole: a.args[0] };
        }
        if (a.t === 'const') {
          return { law: 'Complement Law', why: `The complement of the constant ${a.v ? 1 : 0} is ${a.v ? 0 : 1}.`, whole: K(!a.v) };
        }
        if (a.t === 'and' || a.t === 'or') {
          const to = a.t === 'and' ? 'or' : 'and';
          return {
            law: "De Morgan's Laws",
            why: a.t === 'and'
              ? `De Morgan: the complement of a product is the sum of the complements, (XY)' = X' + Y'. Here every factor of ${P(a)} gets its own NOT and AND becomes OR.`
              : `De Morgan: the complement of a sum is the product of the complements, (X+Y)' = X'Y'. Here every term of ${P(a)} gets its own NOT and OR becomes AND.`,
            whole: mk(to, a.args.map((x) => NOT(x))),
          };
        }
        return null;
      }

      if (t === 'xor') {
        const [a, b] = args;
        return {
          law: 'XOR definition (extra rule, not one of the 10 laws)',
          why: `XOR is 1 when exactly one input is 1, so X^Y = X.Y' + X'.Y. This rewrites ${P(node)} using only AND, OR and NOT so the ten laws can be applied.`,
          whole: mk('or', [mk('and', [a, NOT(b)]), mk('and', [NOT(a), b])]),
        };
      }

      if (t !== 'and' && t !== 'or') return null;
      const isAnd = t === 'and';
      const absorb = isAnd ? K(false) : K(true);     // 0 for AND, 1 for OR
      const ident = isAnd ? K(true) : K(false);      // 1 for AND, 0 for OR
      const sym = isAnd ? '.' : '+';

      // Null law: A.0 = 0 , A+1 = 1
      const nul = args.find((x) => x.t === 'const' && x.v === absorb.v);
      if (nul) {
        return { law: 'Null Law', why: isAnd ? 'Anything AND 0 is 0 (X.0 = 0), so the whole product is 0.' : 'Anything OR 1 is 1 (X+1 = 1), so the whole sum is 1.', whole: absorb };
      }
      // Identity law: A.1 = A , A+0 = A
      const ids = args.filter((x) => x.t === 'const' && x.v === ident.v);
      if (ids.length) {
        return { law: 'Identity Law', why: isAnd ? 'ANDing with 1 changes nothing (X.1 = X), so the 1 can be dropped.' : 'ORing with 0 changes nothing (X+0 = X), so the 0 can be dropped.', matched: ids, insert: [], involved: [] };
      }
      // Idempotent: A.A = A , A+A = A
      for (let i = 0; i < args.length; i++) {
        for (let j = i + 1; j < args.length; j++) {
          if (key(args[i]) === key(args[j])) {
            return { law: 'Idempotent Law', why: `${P(args[i])} appears twice and ${isAnd ? 'X.X = X' : 'X+X = X'}, so one copy is enough.`, matched: [args[j]], insert: [], involved: [args[i], args[j]] };
          }
        }
      }
      // Complement: A.A' = 0 , A+A' = 1
      for (let i = 0; i < args.length; i++) {
        for (let j = i + 1; j < args.length; j++) {
          if (complementary(args[i], args[j])) {
            const p = isNotOf(args[i], args[j]) ? args[j] : args[i];
            return { law: 'Complement Law', why: `${P(p)} and ${P(NOT(p))} are complements, and ${isAnd ? 'X.X\' = 0' : 'X+X\' = 1'}, so the whole ${isAnd ? 'product is 0' : 'sum is 1'}.`, whole: absorb, involved: [args[i], args[j]] };
          }
        }
      }
      // Absorption: A+AB = A , A(A+B) = A   (factor/term sets: subset absorbs superset)
      const other = isAnd ? 'or' : 'and';
      for (let i = 0; i < args.length; i++) {
        for (let j = 0; j < args.length; j++) {
          if (i === j) continue;
          const si = termSet(args[i], other), sj = termSet(args[j], other);
          if (isSubset(si, sj)) {
            return {
              law: 'Absorption Law',
              why: isAnd
                ? `${P(args[i])} already forces the factor ${P(args[j])} to be redundant: X(X+Y) = X, so ${P(args[j])} is absorbed.`
                : `${P(args[i])} already covers the term ${P(args[j])}: X + XY = X, so ${P(args[j])} is absorbed.`,
              matched: [args[j]], insert: [], involved: [args[i], args[j]],
            };
          }
        }
      }
      // Redundancy:  A + A'B = A + B   /   A(A'+B) = AB   (derived with Distributive + Complement + Identity)
      for (let i = 0; i < args.length; i++) {
        for (let j = 0; j < args.length; j++) {
          if (i === j) continue;
          const x = args[i], o = args[j];
          if (o.t !== other) continue;
          const nx = neg(x);
          const hit = o.args.find((y) => key(y) === key(nx));
          if (!hit) continue;
          const rest = o.args.filter((y) => y !== hit);
          if (!rest.length) continue;
          const restNode = mk(other, rest);
          const inner = isAnd
            ? mk('or', [mk('and', [x, nx]), mk('and', [x, restNode])])        // x(x'+r) = x x' + x r
            : mk('and', [mk('or', [x, nx]), mk('or', [x, restNode])]);        // x + x'r = (x+x')(x+r)
          return {
            law: 'Distributive Law',
            why: isAnd
              ? `${P(x)} meets ${P(o)} which contains ${P(nx)}. Distribute: X(X'+Y) = X.X' + X.Y, which exposes the complement X.X'.`
              : `${P(x)} meets ${P(o)} which contains ${P(nx)}. Distribute: X + X'Y = (X+X')(X+Y), which exposes the complement X+X'.`,
            matched: [x, o], insert: [inner], involved: [x, o],
          };
        }
      }
      // Merge neighbours: AB + AB' = A(B+B')   /   (A+B)(A+B') = A + BB'
      if (!isAnd) {
        for (let i = 0; i < args.length; i++) {
          for (let j = i + 1; j < args.length; j++) {
            const a = args[i], b = args[j];
            const fa = a.t === 'and' ? a.args : [a], fb = b.t === 'and' ? b.args : [b];
            if (fa.length !== fb.length || fa.length < 2) continue;
            const onlyA = fa.filter((x) => !fb.some((y) => key(y) === key(x)));
            const onlyB = fb.filter((x) => !fa.some((y) => key(y) === key(x)));
            if (onlyA.length === 1 && onlyB.length === 1 && complementary(onlyA[0], onlyB[0])) {
              const common = fa.filter((x) => !onlyA.includes(x));
              const p = onlyA[0], q = onlyB[0];
              return {
                law: 'Distributive Law',
                why: `${P(a)} and ${P(b)} share ${P(mk('and', common))} and differ only in ${P(p)} versus ${P(q)}. Factor it out: XY + XY' = X(Y + Y').`,
                matched: [a, b], insert: [mk('and', [...common, mk('or', [p, q])])], involved: [a, b],
              };
            }
          }
        }
      } else {
        // (x+y)(x+z) = x + yz   (Distributive law, OR over AND)
        for (let i = 0; i < args.length; i++) {
          for (let j = i + 1; j < args.length; j++) {
            const a = args[i], b = args[j];
            if (a.t !== 'or' || b.t !== 'or') continue;
            const common = a.args.filter((x) => b.args.some((y) => key(y) === key(x)));
            if (!common.length) continue;
            const ra = a.args.filter((x) => !common.includes(x));
            const rb = b.args.filter((y) => !common.some((x) => key(x) === key(y)));
            if (!ra.length || !rb.length) continue;
            return {
              law: 'Distributive Law',
              why: `${P(a)} and ${P(b)} share ${P(mk('or', common))}. Use X + YZ = (X+Y)(X+Z) backwards: the shared part is pulled out and the rest are multiplied.`,
              matched: [a, b], insert: [mk('or', [...common, mk('and', [mk('or', ra), mk('or', rb)])])], involved: [a, b],
            };
          }
        }
        // expand: X(Y+Z) = XY + XZ
        const sum = args.find((x) => x.t === 'or');
        if (sum && args.length >= 2) {
          const rest = args.filter((x) => x !== sum);
          return {
            law: 'Distributive Law',
            why: `Multiply ${P(mk('and', rest))} into each term of ${P(sum)}: X(Y+Z) = XY + XZ.`,
            matched: args.slice(), insert: [mk('or', sum.args.map((y) => mk('and', [...rest, y])))], involved: [],
          };
        }
      }
      return null;
    }

    /* apply a rule's change to a node */
    function applyRule(node, r) {
      if (r.whole) return r.whole;
      const matched = new Set(r.matched);
      const out = [];
      let firstDone = false;
      node.args.forEach((x) => {
        if (matched.has(x)) {
          if (!firstDone) { firstDone = true; out.push(...r.insert); }
        } else out.push(x);
      });
      return mk(node.t, out);
    }
    function replaceAt(root, path, node) {
      if (!path.length) return node;
      const [i, ...rest] = path;
      const args = root.args.slice();
      args[i] = replaceAt(root.args[i], rest, node);
      return mk(root.t, args);   // re-flattens, which is only a regrouping (Associative Law)
    }
    function findRule(node, path) {
      if (node.args) {
        for (let i = 0; i < node.args.length; i++) {
          const f = findRule(node.args[i], path.concat(i));
          if (f) return f;
        }
      }
      const r = ruleAt(node);
      return r ? { path, node, r } : null;
    }
    function nodeAt(root, path) { return path.reduce((n, i) => n.args[i], root); }

    const MAX_STEPS = 80;

    /* Main entry: explain how `src` simplifies. Never invents steps: each one is
       checked to leave the truth table unchanged, otherwise an error is thrown. */
    A.explain = function (src) {
      const tokens = S.tokenize(src);
      S.checkParentheses(tokens);
      const parsed = S.parse(tokens);
      const vars = S.collectVars(tokens);
      if (vars.length > S.MAX_VARS) {
        throw new S.BooleanError(`Warning: maximum ${S.MAX_VARS} variables supported. This expression uses ${vars.length} (${vars.join(', ')}).`, 'warning');
      }
      let root = conv(parsed);
      const original = printBin(parsed);
      const steps = [];
      const seen = new Set([key(root)]);
      let truncated = false;

      function push(law, why, before, after, from, to, newRoot) {
        if (!sameFunction(root, newRoot, vars)) throw new Error('Internal check failed: step "' + law + '" changed the function.');
        steps.push({ law, why, before, after, from, to });
        root = newRoot;
      }

      // grouping of the user's text vs the flat form
      if (printBin(parsed) !== print(root)) {
        push('Associative Law', 'Operands of the same operator can be regrouped freely, (X+Y)+Z = X+(Y+Z) and (XY)Z = X(YZ), so the brackets can be removed.',
          printBin(parsed), print(root), printBin(parsed), print(root), root);
      }

      while (steps.length < MAX_STEPS) {
        const f = findRule(root, []);
        if (!f) break;
        let { path, node, r } = f;

        // bring the involved operands next to each other first (Commutative Law)
        if (r.involved && r.involved.length > 1) {
          const idx = r.involved.map((x) => node.args.indexOf(x)).sort((a, b) => a - b);
          const contiguous = idx.every((v, k) => k === 0 || v === idx[k - 1] + 1);
          if (!contiguous) {
            const inv = node.args.filter((x) => r.involved.includes(x));
            const rest = node.args.filter((x) => !r.involved.includes(x));
            const reordered = { t: node.t, args: inv.concat(rest) };
            const nr = replaceAt(root, path, reordered);
            push('Commutative Law', `The order of ${node.t === 'and' ? 'AND' : 'OR'} operands does not matter (X${node.t === 'and' ? '.' : '+'}Y = Y${node.t === 'and' ? '.' : '+'}X). Move ${inv.map(P).join(' and ')} next to each other.`,
              print(root), print(nr), print(node), print(reordered), nr);
            node = reordered;
            r = Object.assign({}, r);          // identity of children is unchanged, so the rule still applies
          }
        }
        const replacement = applyRule(node, r);
        const nr = replaceAt(root, path, replacement);
        push(r.law, r.why, print(root), print(nr), print(node), print(replacement), nr);
        const k = key(root);
        if (seen.has(k)) { truncated = true; break; }
        seen.add(k);
      }
      if (steps.length >= MAX_STEPS && findRule(root, [])) truncated = true;

      // compare with the Quine-McCluskey result of the main solver
      const an = S.analyzeExpression(src);
      const finalText = print(root);
      const minimal = an.simplified;
      const minLits = S.tokenize(minimal).filter((t) => t.type === 'VAR').length;
      const finLits = literalCount(root);
      let verdict;   // 'minimal' | 'longer' | 'already'
      if (finLits <= minLits) verdict = steps.length ? 'minimal' : 'already';
      else verdict = 'longer';

      return { src, vars, original, steps, final: finalText, minimal, finalLiterals: finLits, minimalLiterals: minLits, verdict, truncated, status: an.status };
    };
    A.ruleCheck = { print, conv, sameFunction };

    /* ======================================================================
       3. CIRCUIT TREES, LAYOUT, SVG
       tree: {t:'var',n} | {t:'const',v} | {t:'gate', g:'AND'.., ins:[...]}
       ====================================================================== */
    const GATE_FN = {
      AND: (a) => a.every(Boolean),
      OR: (a) => a.some(Boolean),
      NOT: (a) => !a[0],
      NAND: (a) => !a.every(Boolean),
      NOR: (a) => !a.some(Boolean),
      XOR: (a) => a.reduce((s, x) => s !== !!x, false),
      XNOR: (a) => !a.reduce((s, x) => s !== !!x, false),
    };
    A.GATE_FN = GATE_FN;
    const G = (g, ins) => ({ t: 'gate', g, ins });
    A.G = G; A.Vv = V; A.Kk = K;
    A.Lv = (n) => ({ t: 'var', n });

    function toCircuit(n) {
      switch (n.t) {
        case 'var': return { t: 'var', n: n.n };
        case 'const': return { t: 'const', v: n.v };
        case 'not': return G('NOT', [toCircuit(n.args[0])]);
        case 'and': return G('AND', n.args.map(toCircuit));
        case 'or': return G('OR', n.args.map(toCircuit));
        case 'xor': return G('XOR', n.args.map(toCircuit));
        default: throw new Error('bad node');
      }
    }
    /* expression text -> circuit tree */
    A.circuitFromExpression = function (src) {
      const tokens = S.tokenize(src);
      S.checkParentheses(tokens);
      const parsed = S.parse(tokens);
      const vars = S.collectVars(tokens);
      if (vars.length > S.MAX_VARS) {
        throw new S.BooleanError(`Warning: maximum ${S.MAX_VARS} variables supported. This expression uses ${vars.length} (${vars.join(', ')}).`, 'warning');
      }
      return { tree: toCircuit(conv(parsed)), vars, text: printBin(parsed), parsed };
    };
    function evalCircuit(t, env) {
      if (t.t === 'var') return !!env[t.n];
      if (t.t === 'const') return t.v;
      return GATE_FN[t.g](t.ins.map((x) => evalCircuit(x, env)));
    }
    A.evalCircuit = evalCircuit;
    function circuitVars(t, set) {
      set = set || new Set();
      if (t.t === 'var') set.add(t.n); else if (t.ins) t.ins.forEach((x) => circuitVars(x, set));
      return set;
    }
    A.circuitVars = (t) => [...circuitVars(t)].sort();
    function countGates(t) { return t.t === 'gate' ? 1 + t.ins.reduce((s, x) => s + countGates(x), 0) : 0; }
    A.countGates = countGates;
    function gateCounts(t, acc) {
      acc = acc || {};
      if (t.t === 'gate') { acc[t.g] = (acc[t.g] || 0) + 1; t.ins.forEach((x) => gateCounts(x, acc)); }
      return acc;
    }
    A.gateCounts = gateCounts;

    /* ---- geometry of one gate symbol ---- */
    const BUBBLE = 8;
    function gateSize(g, n) {
      if (g === 'NOT') return { w: 44, h: 32 };
      return { w: 64, h: n <= 2 ? 44 : 16 * (n + 1) };
    }
    const orInset = (f, w) => 2 * f * (1 - f) * (w * 0.4);   // how far the curved back of OR-type gates is from x at height fraction f
    function pinX(g, f, w) {
      return (g === 'OR' || g === 'NOR' || g === 'XOR' || g === 'XNOR') ? orInset(f, w) : 0;
    }
    /* returns svg path strings (+ bubble) for a gate placed with its top-left corner at (x,y) */
    function symbol(g, x, y, w, h) {
      const bubble = (g === 'NAND' || g === 'NOR' || g === 'XNOR' || g === 'NOT');
      const bw = bubble ? w - BUBBLE : w;                   // body width without the bubble
      const paths = [];
      let bub = null;
      if (g === 'NOT') {
        paths.push(`M${x},${y} L${x + bw},${y + h / 2} L${x},${y + h} Z`);
      } else if (g === 'AND' || g === 'NAND') {
        const r = h / 2, flat = Math.max(0, bw - r);
        paths.push(`M${x},${y} H${x + flat} A${r},${r} 0 0 1 ${x + flat},${y + h} H${x} Z`);
      } else {
        const sh = (g === 'XOR' || g === 'XNOR') ? 7 : 0;
        const bx = x + sh, ww = bw - sh;
        paths.push(`M${bx},${y} Q${bx + ww * 0.55},${y} ${bx + ww},${y + h / 2} Q${bx + ww * 0.55},${y + h} ${bx},${y + h} Q${bx + ww * 0.4},${y + h / 2} ${bx},${y} Z`);
        if (sh) paths.push(`M${x},${y} Q${x + ww * 0.4},${y + h / 2} ${x},${y + h}`);
      }
      if (bubble) bub = { cx: x + bw + BUBBLE / 2, cy: y + h / 2, r: BUBBLE / 2 };
      return { paths, bub };
    }
    A.gateGeom = { gateSize, pinX, symbol };

    /* ---- layout: tree, one input slot per variable occurrence ---- */
    A.layoutCircuit = function (tree) {
      const vars = A.circuitVars(tree);
      let maxH = 44;
      (function scan(t) { if (t.t === 'gate') { maxH = Math.max(maxH, gateSize(t.g, t.ins.length).h); t.ins.forEach(scan); } })(tree);
      const gap = Math.max(58, maxH + 14);
      const top = 40, railX0 = 52, railStep = 22;
      const railsEnd = railX0 + railStep * Math.max(vars.length - 1, 0) + 40;
      const colW = 64 + 78;
      let slot = 0, maxDepth = 0;
      const nodes = [];
      function place(t) {
        const o = { t, kids: [], depth: 0 };
        if (t.t === 'gate') {
          o.kids = t.ins.map(place);
          o.depth = 1 + Math.max(...o.kids.map((k) => k.depth));
          o.y = o.kids.reduce((s, k) => s + k.y, 0) / o.kids.length;
          const sz = gateSize(t.g, t.ins.length); o.w = sz.w; o.h = sz.h;
        } else { o.y = top + slot * gap; slot++; }
        maxDepth = Math.max(maxDepth, o.depth);
        nodes.push(o);
        return o;
      }
      const rootNode = place(tree);
      nodes.forEach((o) => { if (o.t.t === 'gate') o.x = railsEnd + 30 + (o.depth - 1) * colW; });
      const height = top + Math.max(slot, 1) * gap + 6;
      const outX = rootNode.t.t === 'gate' ? rootNode.x + rootNode.w + 56 : railsEnd + 40 + 70;
      const width = Math.max(outX + 60, 300);
      return { root: rootNode, vars, railX0, railStep, railsEnd, width, height, top, gap, outX };
    };

    /* ---- SVG ---- */
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    A.PALETTE_LIGHT = { bg: '#ffffff', line: '#334155', on: '#0e9a8a', off: '#94a3b8', fill: '#e8f6f4', stroke: '#0b3b57', text: '#0f172a', accent: '#0e9a8a' };
    A.PALETTE_DARK = { bg: '#0d1930', line: '#8aa0c4', on: '#3ad6f0', off: '#4a5f85', fill: '#12304a', stroke: '#7fe6f5', text: '#e6eefb', accent: '#5ff0c8' };

    /* env (optional): {A:true,...} colours wires by value and writes the output value */
    A.renderCircuitSVG = function (lay, pal, env, opts) {
      opts = opts || {};
      const id = (t) => (env ? evalCircuit(t, env) : null);
      const wc = (v) => (v === null ? pal.line : v ? pal.on : pal.off);
      const ww = (v) => (v ? 2.6 : 1.8);
      const out = [];
      const wire = (d, v) => out.push(`<path d="${d}" fill="none" stroke="${wc(v)}" stroke-width="${ww(v)}" stroke-linecap="round" stroke-linejoin="round"/>`);
      const dot = (x, y, v) => out.push(`<circle cx="${x}" cy="${y}" r="3.4" fill="${wc(v)}"/>`);
      const railOf = (name) => lay.railX0 + lay.railStep * lay.vars.indexOf(name);
      const firstY = lay.top, lastY = lay.height - 10;

      // variable rails with labels
      lay.vars.forEach((v) => {
        const x = railOf(v);
        const val = env ? !!env[v] : null;
        out.push(`<text x="${x}" y="${firstY - 20}" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="15" font-weight="700" fill="${pal.text}">${esc(v)}</text>`);
        if (env) out.push(`<text x="${x}" y="${firstY - 6}" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="10" font-weight="700" fill="${val ? pal.on : pal.off}">${val ? 1 : 0}</text>`);
        out.push(`<path d="M${x},${firstY - 2} V${lastY}" stroke="${wc(val)}" stroke-width="${ww(val)}" fill="none" stroke-linecap="round"/>`);
      });

      function drawNode(o) {
        const t = o.t;
        if (t.t !== 'gate') return;
        o.kids.forEach(drawNode);
        const n = o.kids.length;
        const gy = o.y - o.h / 2;
        // input wires
        o.kids.forEach((k, i) => {
          const f = (i + 1) / (n + 1);
          const py = gy + o.h * f;
          const px = o.x + pinX(t.g, f, o.w);
          const jx = o.x - 12 - 7 * i;
          const v = id(k.t);
          if (k.t.t === 'gate') {
            const sx = k.x + k.w, sy = k.y;
            wire(sy === py ? `M${sx},${sy} H${px}` : `M${sx},${sy} H${jx} V${py} H${px}`, v);
          } else if (k.t.t === 'var') {
            const rx = railOf(k.t.n), sy = k.y;
            wire(sy === py ? `M${rx},${sy} H${px}` : `M${rx},${sy} H${jx} V${py} H${px}`, v);
            dot(rx, sy, v);
          } else {
            const bx = lay.railsEnd - 16, sy = k.y;
            out.push(`<rect x="${bx - 14}" y="${sy - 10}" width="22" height="20" rx="4" fill="${pal.fill}" stroke="${pal.stroke}"/>`);
            out.push(`<text x="${bx - 3}" y="${sy + 5}" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="13" font-weight="700" fill="${pal.text}">${k.t.v ? 1 : 0}</text>`);
            wire(sy === py ? `M${bx + 8},${sy} H${px}` : `M${bx + 8},${sy} H${jx} V${py} H${px}`, v);
          }
        });
        const sym = symbol(t.g, o.x, gy, o.w, o.h);
        const ov = id(t);
        sym.paths.forEach((d, i) => out.push(`<path d="${d}" fill="${i === 0 ? pal.fill : 'none'}" stroke="${pal.stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`));
        if (sym.bub) out.push(`<circle cx="${sym.bub.cx}" cy="${sym.bub.cy}" r="${sym.bub.r}" fill="${pal.bg}" stroke="${pal.stroke}" stroke-width="2"/>`);
        out.push(`<title>${esc(t.g)} gate</title>`);
        if (opts.labels !== false) out.push(`<text x="${o.x + (o.w - (sym.bub ? BUBBLE : 0)) / 2 + (t.g === 'NOT' ? -6 : 0)}" y="${o.y + 4}" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="${t.g === 'NOT' ? 8 : 10}" font-weight="700" fill="${pal.accent}" opacity="0.9">${t.g === 'NOT' ? '' : t.g}</text>`);
        void ov;
      }
      const r = lay.root;
      drawNode(r);
      // output
      const ov = id(r.t);
      let ox, oy;
      if (r.t.t === 'gate') { ox = r.x + r.w; oy = r.y; wire(`M${ox},${oy} H${lay.outX}`, ov); }
      else if (r.t.t === 'var') { ox = railOf(r.t.n); oy = r.y; wire(`M${ox},${oy} H${lay.outX}`, ov); dot(ox, oy, ov); }
      else { ox = lay.railsEnd - 8; oy = r.y; out.push(`<rect x="${ox - 14}" y="${oy - 10}" width="22" height="20" rx="4" fill="${pal.fill}" stroke="${pal.stroke}"/><text x="${ox - 3}" y="${oy + 5}" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="13" font-weight="700" fill="${pal.text}">${r.t.v ? 1 : 0}</text>`); wire(`M${ox + 8},${oy} H${lay.outX}`, ov); }
      out.push(`<circle cx="${lay.outX}" cy="${oy}" r="5" fill="${ov === null ? pal.bg : ov ? pal.on : pal.off}" stroke="${pal.stroke}" stroke-width="2"/>`);
      out.push(`<text x="${lay.outX + 14}" y="${oy + 5}" font-family="Inter,Arial,sans-serif" font-size="16" font-weight="700" fill="${pal.text}">${esc(opts.outLabel || 'F')}${env ? ' = ' + (ov ? 1 : 0) : ''}</text>`);
      const w = lay.width + (env ? 20 : 0);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${lay.height}" width="${w}" height="${lay.height}" role="img" aria-label="${esc(opts.aria || 'Logic circuit diagram')}"><rect width="100%" height="100%" fill="${pal.bg}"${opts.transparent ? ' fill-opacity="0"' : ''}/>${out.join('')}</svg>`;
    };

    /* tiny standalone gate symbol for cards / buttons */
    A.gateSymbolSVG = function (g, pal, size) {
      const n = g === 'NOT' ? 1 : 2;
      const sz = gateSize(g, n);
      const pad = 18, wTot = sz.w + pad * 2, hTot = sz.h + 16;
      const y = 8, x = pad;
      const sym = symbol(g, x, y, sz.w, sz.h);
      const parts = [];
      const line = (x1, y1, x2, y2) => parts.push(`<path d="M${x1},${y1} H${x2}" stroke="${pal.line}" stroke-width="2" stroke-linecap="round"/>`);
      if (n === 1) line(2, y + sz.h / 2, x, 0);
      else [1 / 3, 2 / 3].forEach((f) => line(2, y + sz.h * f, x + pinX(g, f, sz.w), 0));
      line(x + sz.w, y + sz.h / 2, wTot - 2, 0);
      sym.paths.forEach((d, i) => parts.push(`<path d="${d}" fill="${i === 0 ? pal.fill : 'none'}" stroke="${pal.stroke}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`));
      if (sym.bub) parts.push(`<circle cx="${sym.bub.cx}" cy="${sym.bub.cy}" r="${sym.bub.r}" fill="${pal.bg}" stroke="${pal.stroke}" stroke-width="2.2"/>`);
      const sc = size || 1;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wTot} ${hTot}" width="${wTot * sc}" height="${hTot * sc}" role="img" aria-label="${g} gate symbol"><g>${parts.join('')}</g></svg>`;
    };

    /* ======================================================================
       4. K-MAP LEARNING HELPERS
       ====================================================================== */
    const pop = (x) => { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; };
    const NAMES = ['A', 'B', 'C', 'D'];
    A.kmGeometry = function (n) {
      const vars = NAMES.slice(0, n);
      const km = S.buildKmap(vars, new Array(1 << n).fill(0));
      return { vars, rowVars: km.rowVars, colVars: km.colVars, rowLabels: km.rowLabels, colLabels: km.colLabels, grid: km.grid.map((r) => r.map((c) => c.m)) };
    };
    A.kmPos = function (geo, m) {
      for (let r = 0; r < geo.grid.length; r++) { const c = geo.grid[r].indexOf(m); if (c >= 0) return { r, c }; }
      return null;
    };
    const bin = (m, n) => m.toString(2).padStart(n, '0');
    A.kmBin = bin;
    /* neighbours: flip exactly one variable; wrap = the neighbour is on the opposite edge */
    A.kmNeighbors = function (geo, n, m) {
      const res = [];
      const p = A.kmPos(geo, m);
      for (let k = 0; k < n; k++) {
        const nb = m ^ (1 << k);
        const q = A.kmPos(geo, nb);
        const varName = geo.vars[n - 1 - k];
        const rows = geo.grid.length, cols = geo.grid[0].length;
        const dr = Math.abs(p.r - q.r), dc = Math.abs(p.c - q.c);
        const wrap = (dr > 1 && dr === rows - 1) || (dc > 1 && dc === cols - 1);
        res.push({ m: nb, variable: varName, wrap });
      }
      return res;
    };
    const contiguous = (arr) => { const s = [...new Set(arr)].sort((a, b) => a - b); return s.every((v, i) => i === 0 || v === s[i - 1] + 1); };
    /* check a user-selected group */
    A.kmCheckGroup = function (geo, n, cells, vals) {
      const reasons = [];
      const sel = [...new Set(cells)].sort((a, b) => a - b);
      if (!sel.length) return { ok: false, reasons: ['Select at least one cell first.'], cells: sel };
      const bad0 = sel.filter((m) => vals[m] === 0);
      if (bad0.length) reasons.push(`m${bad0.join(', m')} ${bad0.length === 1 ? 'is a 0' : 'are 0s'}. A group may contain only 1s and don't-cares.`);
      const size = sel.length;
      const pow2 = (size & (size - 1)) === 0;
      if (!pow2) reasons.push(`${size} cells selected. A group must contain 1, 2, 4, 8 or 16 cells (a power of two).`);
      const diff = sel.reduce((d, m) => d | (m ^ sel[0]), 0);
      const sub = (1 << pop(diff)) === size;
      if (pow2 && !sub) reasons.push('These cells are not all neighbours of each other. A group must be a rectangle of adjacent cells (the edges wrap around), not a diagonal or scattered shape.');
      if (!vals.length || !sel.some((m) => vals[m] === 1)) { if (!bad0.length) reasons.push('A group made only of don\'t-cares does not cover any 1, so it is not needed.'); }
      const ok = reasons.length === 0;
      const info = { ok, reasons, cells: sel, size };
      if (pow2 && sub) {
        const constants = [], changing = [];
        let term = '';
        for (let k = 0; k < n; k++) {
          const bit = n - 1 - k;
          const name = geo.vars[k];
          if ((diff >> bit) & 1) changing.push(name);
          else { const b = (sel[0] >> bit) & 1; constants.push({ name, value: b }); term += b ? name : name + "'"; }
        }
        info.term = term || '1'; info.constants = constants; info.changing = changing;
        const ps = sel.map((m) => A.kmPos(geo, m));
        info.wraps = !contiguous(ps.map((q) => q.r)) || !contiguous(ps.map((q) => q.c));
      }
      return info;
    };
    A.kmFunction = function (n, vals) {
      const minterms = [], dontCares = [];
      vals.forEach((v, i) => { if (v === 1) minterms.push(i); else if (v === 'X') dontCares.push(i); });
      return { minterms, dontCares };
    };
    /* the original solver's answer for the same map */
    A.kmSolve = function (n, vals) {
      const { minterms, dontCares } = A.kmFunction(n, vals);
      const vars = NAMES.slice(0, n);
      const r = S.simplify(vars, minterms, dontCares);
      return { simplified: r.simplified, groups: r.groups.map((g) => ({ term: g.term, covers: g.covers.slice(), value: g.value, mask: g.mask })), minterms, dontCares };
    };
    /* all largest groups that contain cell m (for hints) */
    A.kmPrimesFor = function (n, vals, m) {
      const { minterms, dontCares } = A.kmFunction(n, vals);
      const vars = NAMES.slice(0, n);
      const primes = S.findPrimeImplicants(minterms, dontCares).filter((p) => p.covers.includes(m));
      const term = (p) => { let s = ''; for (let k = 0; k < n; k++) { const bit = n - 1 - k; if ((p.mask >> bit) & 1) continue; s += ((p.value >> bit) & 1) ? vars[k] : vars[k] + "'"; } return s || '1'; };
      const out = primes.map((p) => ({ covers: p.covers.slice(), size: p.covers.length, term: term(p) }));
      out.sort((a, b) => b.size - a.size);
      return out;
    };
    A.kmUserAnswer = function (n, vals, groups) {
      const { minterms } = A.kmFunction(n, vals);
      const covered = new Set();
      groups.forEach((g) => g.cells.forEach((m) => covered.add(m)));
      const uncovered = minterms.filter((m) => !covered.has(m));
      const terms = groups.map((g) => g.term);
      const lits = groups.reduce((s, g) => s + (n - g.changing.length), 0);
      const redundant = groups.filter((g, i) => g.cells.filter((m) => vals[m] === 1).every((m) => groups.some((h, j) => j !== i && h.cells.includes(m))));
      return { uncovered, terms, expression: terms.length ? terms.join('+') : '0', literals: lits, redundant };
    };
    A.parseList = (text, n, label) => S.parseIndexList(text, n, label);
    A.isBooleanError = (e) => e instanceof S.BooleanError;
    A.literalsOf = (text) => S.tokenize(text).filter((t) => t.type === 'VAR').length;

    /* ======================================================================
       5. SIMULATOR HELPERS
       ====================================================================== */
    A.GATES = {
      AND: { n: 2, expr: (a, b) => `${a}.${b}`, name: 'AND' },
      OR: { n: 2, expr: (a, b) => `${a}+${b}`, name: 'OR' },
      NOT: { n: 1, expr: (a) => `${a}'`, name: 'NOT' },
      NAND: { n: 2, expr: (a, b) => `(${a}.${b})'`, name: 'NAND' },
      NOR: { n: 2, expr: (a, b) => `(${a}+${b})'`, name: 'NOR' },
      XOR: { n: 2, expr: (a, b) => `${a}⊕${b}`, name: 'XOR' },
      XNOR: { n: 2, expr: (a, b) => `(${a}⊕${b})'`, name: 'XNOR' },
    };
    A.gateOut = (g, ins) => (GATE_FN[g](ins.map(Boolean)) ? 1 : 0);
    A.gateTable = function (g) {
      const n = A.GATES[g].n, rows = [];
      for (let i = 0; i < (1 << n); i++) {
        const ins = []; for (let k = n - 1; k >= 0; k--) ins.push((i >> k) & 1);
        rows.push({ ins, out: A.gateOut(g, ins) });
      }
      return rows;
    };
    /* netlist: {inputs:['A','B'], gates:[{id:'G1',type:'AND',ins:['A','B']}, ...]} (gates may only use inputs / earlier gates) */
    A.netlistValidate = function (nl) {
      const known = new Set(nl.inputs);
      for (const g of nl.gates) {
        const need = A.GATES[g.type].n;
        if (g.ins.length !== need) return `${g.id}: ${g.type} needs ${need} input${need > 1 ? 's' : ''}.`;
        for (const s of g.ins) if (!known.has(s)) return `${g.id}: input "${s}" is not available yet.`;
        known.add(g.id);
      }
      return null;
    };
    A.netlistRun = function (nl, inputs) {
      const val = Object.assign({}, inputs);
      nl.gates.forEach((g) => { val[g.id] = A.gateOut(g.type, g.ins.map((s) => val[s])); });
      return val;
    };
    A.netlistTree = function (nl, id) {
      if (nl.inputs.includes(id)) return { t: 'var', n: id };
      const g = nl.gates.find((x) => x.id === id);
      return G(g.type, g.ins.map((s) => A.netlistTree(nl, s)));
    };
    A.netlistExpr = function (nl, id) {
      if (nl.inputs.includes(id)) return id;
      const g = nl.gates.find((x) => x.id === id);
      const parts = g.ins.map((s) => {
        const e = A.netlistExpr(nl, s);
        return nl.inputs.includes(s) ? e : '(' + e + ')';
      });
      const t = g.type;
      const a = parts[0], b = parts[1];
      if (t === 'NOT') return nl.inputs.includes(g.ins[0]) ? a + "'" : a + "'";
      if (t === 'AND') return `${a}·${b}`;
      if (t === 'OR') return `${a} + ${b}`;
      if (t === 'XOR') return `${a} ⊕ ${b}`;
      if (t === 'NAND') return `(${a}·${b})'`;
      if (t === 'NOR') return `(${a} + ${b})'`;
      return `(${a} ⊕ ${b})'`;
    };
    /* SR latch from two cross-coupled NOR gates */
    A.srLatch = function (s, r, q, qn) {
      let a = q ? 1 : 0, b = qn ? 1 : 0, seen = new Set();
      for (let i = 0; i < 8; i++) {
        const na = A.gateOut('NOR', [r, b]);
        const nb = A.gateOut('NOR', [s, na]);
        if (na === a && nb === b) return { q: a, qn: b, invalid: !!(s && r), stable: true };
        const k = na + '' + nb; if (seen.has(k)) return { q: a, qn: b, invalid: !!(s && r), stable: false };
        seen.add(k); a = na; b = nb;
      }
      return { q: a, qn: b, invalid: !!(s && r), stable: false };
    };

    return A;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { create };
  else {
    root.BLA2 = create({
      tokenize, checkParentheses, parse, evaluate, collectVars, envFor, compileExpression,
      findPrimeImplicants, simplify, buildKmap, analyzeExpression, parseIndexList, BooleanError, MAX_VARS,
    });
  }
})(typeof window !== 'undefined' ? window : this);
