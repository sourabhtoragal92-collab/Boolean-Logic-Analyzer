/* ==========================================================================
   b2-tools.js  -  Phase 2 Batch 2: logic engine, part 2 (no DOM)
   NAND-only / NOR-only conversion, Verilog generation (+ a self-check that
   re-reads the generated text) and the Practice Arena question generator.
   Extends the object built by b2-core.js:  extend(B, S, A).
   ========================================================================== */
(function (root) {
  'use strict';

  function extend(B, S, A) {
    const { V, C, NOT, AND, OR, XOR } = B;
    const pr = B.print;
    const bad = (m, l) => new S.BooleanError(m, l);
    const litCount = (text) => S.tokenize(text).filter((t) => t.type === 'VAR').length;
    B.literalCount = litCount;

    /* words such as AND / NOT would silently be read as products of letters, so flag them */
    B.wordOperatorCheck = function (src) {
      const m = /\b(nand|nor|xnor|and|or|not|xor)\b/i.exec(String(src));
      if (m) throw bad(`"${m[0]}" is not supported as a word. Write operators with symbols: + (OR), . or juxtaposition (AND), ^ (XOR), ' (NOT). Variables are single letters.`, 'warning');
    };

    /* ---------- gate-level trees (same shape as the Batch 1 circuit trees) ---------- */
    const G = (g, ins) => ({ t: 'gate', g, ins });
    const GF = {
      AND: (a) => a.every(Boolean), OR: (a) => a.some(Boolean), NOT: (a) => !a[0],
      NAND: (a) => !a.every(Boolean), NOR: (a) => !a.some(Boolean),
      XOR: (a) => a.reduce((s, x) => s !== !!x, false), XNOR: (a) => !a.reduce((s, x) => s !== !!x, false),
    };
    B.GATE_FN = GF;
    function evalTree(t, env) {
      if (t.t === 'var') return !!env[t.n];
      if (t.t === 'const') return !!t.v;
      return GF[t.g](t.ins.map((x) => evalTree(x, env)));
    }
    B.evalTree = evalTree;
    const clone = (t) => JSON.parse(JSON.stringify(t));
    function treeTruth(t, vars) {
      const out = [];
      for (let i = 0; i < (1 << vars.length); i++) out.push(evalTree(t, S.envFor(vars, i)) ? 1 : 0);
      return out;
    }
    B.treeTruth = treeTruth;
    const countGates = (t) => (t.t === 'gate' ? 1 + t.ins.reduce((s, x) => s + countGates(x), 0) : 0);
    function gateCounts(t, acc) { acc = acc || {}; if (t.t === 'gate') { acc[t.g] = (acc[t.g] || 0) + 1; t.ins.forEach((x) => gateCounts(x, acc)); } return acc; }
    B.countGates = countGates; B.gateCounts = gateCounts;

    function constProp(n) {
      switch (n.type) {
        case 'var': case 'const': return n;
        case 'not': { const o = constProp(n.operand); return o.type === 'const' ? C(!o.value) : NOT(o); }
        default: {
          const l = constProp(n.left), r = constProp(n.right);
          if (n.type === 'and') { if ((l.type === 'const' && !l.value) || (r.type === 'const' && !r.value)) return C(false); if (l.type === 'const') return r; if (r.type === 'const') return l; return AND(l, r); }
          if (n.type === 'or') { if ((l.type === 'const' && l.value) || (r.type === 'const' && r.value)) return C(true); if (l.type === 'const') return r; if (r.type === 'const') return l; return OR(l, r); }
          if (l.type === 'const' && r.type === 'const') return C(l.value !== r.value);
          if (l.type === 'const') return l.value ? NOT(r) : r;
          if (r.type === 'const') return r.value ? NOT(l) : l;
          return XOR(l, r);
        }
      }
    }
    B.constProp = constProp;

    /* AST -> tree of AND/OR/NOT/XOR gates. flatten=true merges A+B+C into one 3-input OR. */
    function baseTree(n, flatten) {
      switch (n.type) {
        case 'var': return { t: 'var', n: n.name };
        case 'const': return { t: 'const', v: n.value };
        case 'not': return G('NOT', [baseTree(n.operand, flatten)]);
        case 'xor': return G('XOR', [baseTree(n.left, flatten), baseTree(n.right, flatten)]);
        default: {
          const ops = [];
          (function collect(x) {
            if (flatten && x.type === n.type) { collect(x.left); collect(x.right); } else ops.push(x);
          })(n);
          const kids = flatten ? ops : [n.left, n.right];
          return G(n.type === 'and' ? 'AND' : 'OR', kids.map((k) => baseTree(k, flatten)));
        }
      }
    }
    B.baseTree = baseTree;

    /* ==================================================================
       FEATURE 8 - NAND-only / NOR-only
       ================================================================== */
    function toUniversal(tree, kind, reduce) {
      const gate = (ins) => G(kind, ins);
      const inv = (t) => (reduce && t.t === 'gate' && t.g === kind && t.ins.length === 1 ? t.ins[0] : gate([t]));
      const isN = kind === 'NAND';
      function conv(t) {
        if (t.t !== 'gate') return t;
        if (t.g === 'NOT') return inv(conv(t.ins[0]));
        const ins = t.ins.map(conv);
        if (t.g === 'AND') return isN ? inv(gate(ins)) : gate(ins.map(inv));
        if (t.g === 'OR') return isN ? gate(ins.map(inv)) : inv(gate(ins));
        if (t.g === 'XOR') {
          const [a, b] = ins;
          return isN ? gate([gate([clone(a), inv(clone(b))]), gate([inv(clone(a)), clone(b)])])
            : gate([gate([inv(clone(a)), inv(clone(b))]), gate([clone(a), clone(b)])]);
        }
        throw new Error('unsupported gate ' + t.g);
      }
      return conv(tree);
    }
    function uniText(t, kind) {
      if (t.t === 'var') return t.n;
      if (t.t === 'const') return t.v ? '1' : '0';
      const ins = t.ins.map((x) => uniText(x, kind));
      if (ins.length === 1) ins.push(ins[0]);
      return kind + '(' + ins.join(', ') + ')';
    }
    function uniBool(t, kind) {
      if (t.t === 'var') return t.n;
      if (t.t === 'const') return t.v ? '1' : '0';
      const ins = t.ins.map((x) => uniBool(x, kind));
      if (ins.length === 1) ins.push(ins[0]);
      return '(' + ins.join(kind === 'NAND' ? '.' : '+') + ")'";
    }
    function baseText(t) {
      if (t.t === 'var') return t.n;
      if (t.t === 'const') return t.v ? '1' : '0';
      return t.g + '(' + t.ins.map(baseText).join(', ') + ')';
    }
    B.gateText = baseText;

    const IDENT = {
      NAND: {
        NOT: ["A' = (A·A)'", 'Tie both inputs of a NAND together: (A·A)\' = A\'.'],
        AND: ["A·B = ((A·B)')'", 'A NAND followed by a NAND-inverter: double negation cancels the bar.'],
        OR: ["A + B = (A'·B')'", "De Morgan: invert both inputs (NAND-inverters), then NAND them."],
        XOR: ["A ⊕ B = ((A·B')'·(A'·B)')'", 'XOR is AB\' + A\'B; write each product and the sum with NAND (AND-OR = NAND-NAND).'],
      },
      NOR: {
        NOT: ["A' = (A + A)'", 'Tie both inputs of a NOR together: (A+A)\' = A\'.'],
        OR: ["A + B = ((A + B)')'", 'A NOR followed by a NOR-inverter: double negation cancels the bar.'],
        AND: ["A·B = (A' + B')'", "De Morgan: invert both inputs (NOR-inverters), then NOR them."],
        XOR: ["A ⊕ B = ((A' + B')' + (A + B)')'", 'XOR = AB + A\'B\'  complemented: NOR(AB, A\'B\') where AB = NOR(A\',B\') and A\'B\' = NOR(A,B).'],
      },
    };

    /* src -> NAND-only and NOR-only implementations, with proofs */
    B.toUniversal = function (src, kind, opts) {
      opts = opts || {};
      const flatten = opts.maxFanin === 2 ? false : true;
      B.wordOperatorCheck(src);
      const c = B.compile(src, 6);
      const ast = constProp(c.ast);
      const vars = c.vars;
      const truth = B.truth(c.ast, vars);
      const res = { kind, vars, original: pr(c.ast), source: src, folded: pr(ast), constant: null, steps: [], notes: [] };
      if (ast.type === 'const') {
        res.constant = ast.value ? 1 : 0;
        res.base = { t: 'const', v: ast.value }; res.direct = res.base; res.reduced = res.base;
        res.steps.push({ title: 'Constant function', text: `The expression always equals ${res.constant}, so no gates are needed: tie the output to ${res.constant}.` });
        res.verified = true; res.verifiedExpr = true; res.counts = { base: 0, direct: 0, reduced: 0 }; res.exprText = String(res.constant); res.boolText = String(res.constant);
        return res;
      }
      if (pr(ast) !== pr(c.ast)) res.notes.push(`Constants were folded first (${pr(c.ast)} → ${pr(ast)}) using the Identity and Null laws.`);
      const base = baseTree(ast, flatten);
      const direct = toUniversal(base, kind, false), reduced = toUniversal(base, kind, true);
      res.base = base; res.direct = direct; res.reduced = reduced;
      res.baseCounts = gateCounts(base); res.reducedCounts = gateCounts(reduced);
      res.counts = { base: countGates(base), direct: countGates(direct), reduced: countGates(reduced) };
      res.exprText = uniText(reduced, kind);
      res.boolText = uniBool(reduced, kind);
      const sameT = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
      res.verified = sameT(treeTruth(base, vars), truth) && sameT(treeTruth(direct, vars), truth) && sameT(treeTruth(reduced, vars), truth);
      const parsed = B.compile(res.boolText, 8);
      res.verifiedExpr = sameT(B.truth(parsed.ast, vars), truth);

      /* narrated steps */
      const ops = Object.keys(res.baseCounts);
      res.steps.push({ title: 'Original expression', text: `F = ${res.original}`, result: res.original });
      res.steps.push({ title: `Why ${kind} alone is enough`, text: `${kind} is a universal gate. Each of NOT, AND and OR (and so every expression) can be written with ${kind} only, using these identities. De Morgan's laws and the Double Negation law prove them:`,
        lines: (ops.length ? ops : ['NOT']).filter((o) => IDENT[kind][o]).map((o) => IDENT[kind][o][0] + '   — ' + IDENT[kind][o][1]) });
      res.steps.push({ title: 'Break the expression into gates', text: 'The expression becomes a tree of AND / OR / NOT' + (ops.includes('XOR') ? ' / XOR' : '') + ' gates:', result: baseText(base) });
      const lines = [];
      (function walk(t) {
        if (t.t !== 'gate') return;
        t.ins.forEach(walk);
        lines.push(`${baseText(t)}   →   ${uniText(toUniversal(t, kind, false), kind)}`);
      })(base);
      res.steps.push({ title: `Replace every gate with ${kind} gates`, text: `Using the identities above, gate by gate (a ${kind} with one wire drawn into it means both inputs are tied together, so it acts as an inverter):`, lines });
      const removed = res.counts.direct - res.counts.reduced;
      res.steps.push({ title: 'Cancel double inversions', text: removed > 0
        ? `Two inverters in a row cancel (X'' = X, Double Negation law). Removing ${removed} such inverter${removed === 1 ? '' : 's'} reduces the circuit from ${res.counts.direct} to ${res.counts.reduced} ${kind} gate${res.counts.reduced === 1 ? '' : 's'}.`
        : `No back-to-back inverters appear, so the circuit stays at ${res.counts.reduced} ${kind} gate${res.counts.reduced === 1 ? '' : 's'}.`, result: res.exprText });
      res.steps.push({ title: 'Equivalent Boolean expression', text: `Writing each ${kind} as a complemented ${kind === 'NAND' ? 'product' : 'sum'} gives an expression that uses only ${kind} operations:`, result: 'F = ' + res.boolText });
      if (ops.includes('XOR')) res.notes.push('XOR is built from two (or more) copies of its operands. If an operand is itself a large sub-circuit, that sub-circuit is repeated in the drawing; real hardware could share it with a branching wire.');
      return res;
    };

    /* ==================================================================
       FEATURE 12 - VERILOG
       ================================================================== */
    const KEYWORDS = new Set('always and assign automatic begin buf case casex casez cell deassign default defparam design disable edge else end endcase endconfig endfunction endgenerate endmodule endprimitive endspecify endtable endtask event for force forever fork function generate genvar if ifnone initial inout input instance integer join large liblist library localparam macromodule medium module nand negedge nmos nor not notif0 notif1 or output parameter pmos posedge primitive pull0 pull1 pulldown pullup rcmos real realtime reg release repeat rnmos rpmos rtran rtranif0 rtranif1 scalared signed small specify specparam strong0 strong1 supply0 supply1 table task time tran tranif0 tranif1 tri tri0 tri1 triand trior trireg unsigned use vectored wait wand weak0 weak1 while wire wor xnor xor'.split(' '));
    B.checkModuleName = function (name) {
      if (!name) return 'Enter a module name.';
      if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name)) return 'A Verilog identifier must start with a letter or underscore and contain only letters, digits, _ or $.';
      if (name.length > 64) return 'Keep the module name under 64 characters.';
      if (KEYWORDS.has(name)) return `"${name}" is a reserved Verilog keyword. Choose another name.`;
      return null;
    };
    function pickOutName(vars, preferred) {
      const taken = new Set(vars);
      for (const c of [preferred, 'F', 'Y', 'OUT', 'F_out', 'result']) if (c && !taken.has(c) && !KEYWORDS.has(c)) return c;
      return 'out_' + Date.now();
    }
    function vexpr(n) {
      switch (n.type) {
        case 'var': return n.name;
        case 'const': return n.value ? "1'b1" : "1'b0";
        case 'not': return '~' + (n.operand.type === 'var' || n.operand.type === 'const' || n.operand.type === 'not' ? vexpr(n.operand) : '(' + vexpr(n.operand) + ')');
        default: {
          const sym = { and: '&', or: '|', xor: '^' }[n.type];
          let l = vexpr(n.left), r = vexpr(n.right);
          const isBin = (x) => x.type === 'and' || x.type === 'or' || x.type === 'xor';
          if (isBin(n.left) && n.left.type !== n.type) l = '(' + l + ')';
          if (isBin(n.right)) r = '(' + r + ')';
          return l + ' ' + sym + ' ' + r;
        }
      }
    }
    const PRIM = { AND: 'and', OR: 'or', NOT: 'not', NAND: 'nand', NOR: 'nor', XOR: 'xor', XNOR: 'xnor' };
    function netlist(tree, outName) {
      const gates = []; let w = 0;
      function walk(t, isRoot) {
        if (t.t === 'var') return t.n;
        if (t.t === 'const') return t.v ? "1'b1" : "1'b0";
        const ins = t.ins.map((x) => walk(x, false));
        if (ins.length === 1 && t.g !== 'NOT') ins.push(ins[0]);
        const out = isRoot ? outName : 'w' + (++w);
        gates.push({ prim: PRIM[t.g], out, ins });
        return out;
      }
      const r = walk(tree, true);
      return { gates, wires: gates.filter((g) => g.out !== outName).map((g) => g.out), root: r };
    }

    B.verilog = function (src, opts) {
      opts = opts || {};
      const style = opts.style || 'assign';
      const result = { ok: false, style, notes: [], unsupported: null };
      try {
        B.wordOperatorCheck(src);
        const c = B.compile(src, 8);
        const vars = c.vars;
        const modName = opts.moduleName || 'logic_func';
        const nameErr = B.checkModuleName(modName);
        if (nameErr) { result.unsupported = nameErr; result.nameError = nameErr; return result; }
        if (vars.includes(modName)) { result.unsupported = `The module name "${modName}" clashes with an input name. Choose another.`; return result; }
        const out = pickOutName(vars, opts.outName);
        const ast = c.ast;
        const lines = [];
        lines.push('// Generated by Boolean Logic Analyzer & K-map Solver');
        lines.push('// F = ' + pr(ast, true));
        lines.push('// Not compiled or simulated by this tool; check it with your own Verilog tool.');
        const ports = vars.map((v) => `    input  wire ${v}`).concat([`    output wire ${out}`]);
        lines.push(`module ${modName} (`); lines.push(ports.join(',\n')); lines.push(');');
        let body = [];
        let tree = null;
        if (style === 'assign') {
          body.push(`    assign ${out} = ${vexpr(ast)};`);
        } else {
          const folded = constProp(ast);
          const base = baseTree(folded, true);
          tree = style === 'nand' ? toUniversal(base, 'NAND', true) : style === 'nor' ? toUniversal(base, 'NOR', true) : base;
          const nl = netlist(tree, out);
          if (nl.wires.length) body.push('    wire ' + nl.wires.join(', ') + ';');
          nl.gates.forEach((g, i) => body.push(`    ${g.prim} g${i + 1} (${[g.out].concat(g.ins).join(', ')});`));
          if (!nl.gates.length) body.push(`    assign ${out} = ${nl.root};`);
          if (style === 'nand' || style === 'nor') result.notes.push(`Gate-level ${style.toUpperCase()}-only version: ${nl.gates.length} ${style} primitive${nl.gates.length === 1 ? '' : 's'}. An inverter is a ${style} primitive with both inputs tied to the same signal.`);
        }
        lines.push(...body); lines.push('endmodule');
        let code = lines.join('\n');
        if (opts.testbench) {
          const n = vars.length, tb = [];
          tb.push(`module ${modName}_tb;`);
          if (n) tb.push(`    reg ${vars.join(', ')};`);
          tb.push(`    wire ${out};`);
          tb.push(`    ${modName} dut (${vars.map((v) => `.${v}(${v})`).concat([`.${out}(${out})`]).join(', ')});`);
          if (n) {
            tb.push('    integer i;');
            tb.push('    initial begin');
            tb.push(`        for (i = 0; i < ${1 << n}; i = i + 1) begin`);
            tb.push(n === 1 ? `            ${vars[0]} = i[0];` : `            {${vars.join(', ')}} = i[${n - 1}:0];`);
            tb.push('            #10;');
            tb.push(`            $display("${vars.map(() => '%b').join('')} -> ${out} = %b", ${vars.join(', ')}, ${out});`);
            tb.push('        end');
            tb.push('        $finish;');
            tb.push('    end');
          } else { tb.push('    initial begin #10; $display("' + out + ' = %b", ' + out + '); $finish; end'); }
          tb.push('endmodule');
          result.testbench = tb.join('\n');
          code += '\n\n' + result.testbench.replace(/^/, '// Testbench (also not compiled or simulated here)\n');
        }
        result.ok = true; result.code = code; result.moduleName = modName; result.vars = vars; result.outName = out;
        result.expression = pr(ast, true); result.truth = B.truth(ast, vars); result.tree = tree;
        if (!vars.length) result.notes.push('The expression has no variables, so the module has no inputs and drives a constant.');
        if (style === 'assign') result.notes.push('~ is NOT, & is AND, | is OR, ^ is XOR. Parentheses are added wherever different operators are mixed, so the grouping is unambiguous.');
        result.check = B.verilogSelfCheck(code.split('\n// Testbench')[0], vars, out, result.truth);
        return result;
      } catch (e) {
        if (B.isBooleanError(e)) { result.unsupported = e.message; return result; }
        throw e;
      }
    };

    /* Re-reads the generated Verilog text (assign statements and gate primitives) with a
       small independent evaluator and compares it with the truth table. This checks the
       logic of the text; it is NOT a compiler run. */
    function evalVerilogRhs(text, env) {
      const toks = text.match(/1'b[01]|[A-Za-z_][A-Za-z0-9_$]*|[~&|^()]/g) || [];
      let p = 0;
      const peek = () => toks[p];
      function orE() { let v = xorE(); while (peek() === '|') { p++; v = xorE() | v; } return v; }
      function xorE() { let v = andE(); while (peek() === '^') { p++; v = andE() ^ v; } return v; }
      function andE() { let v = un(); while (peek() === '&') { p++; v = un() & v; } return v; }
      function un() {
        const t = toks[p++];
        if (t === '~') return un() ? 0 : 1;
        if (t === '(') { const v = orE(); if (toks[p++] !== ')') throw new Error('missing )'); return v; }
        if (t === "1'b0") return 0; if (t === "1'b1") return 1;
        if (!(t in env)) throw new Error('unknown signal ' + t);
        return env[t] ? 1 : 0;
      }
      const v = orE();
      if (p !== toks.length) throw new Error('trailing tokens');
      return v;
    }
    B.verilogSelfCheck = function (code, vars, out, truth) {
      try {
        const body = code.split('\n').filter((l) => !/^\s*\/\//.test(l));
        const decl = body.join('\n');
        if (!/^module\s+[A-Za-z_]\w*\s*\(/m.test(decl) || !/endmodule\s*$/.test(decl.trim())) return { ok: false, why: 'module/endmodule structure missing' };
        for (let i = 0; i < truth.length; i++) {
          const env = {};
          vars.forEach((v, k) => { env[v] = (i >> (vars.length - 1 - k)) & 1; });
          body.forEach((line) => {
            let m = /^\s*assign\s+(\w+)\s*=\s*(.+);\s*$/.exec(line);
            if (m) { env[m[1]] = evalVerilogRhs(m[2], env); return; }
            m = /^\s*(and|or|not|nand|nor|xor|xnor)\s+\w+\s*\(([^)]*)\)\s*;\s*$/.exec(line);
            if (m) {
              const parts = m[2].split(',').map((s) => s.trim());
              const ins = parts.slice(1).map((s) => evalVerilogRhs(s, env));
              const f = { and: (a) => a.every(Boolean), or: (a) => a.some(Boolean), not: (a) => !a[0], nand: (a) => !a.every(Boolean), nor: (a) => !a.some(Boolean), xor: (a) => a.reduce((s, x) => s !== !!x, false), xnor: (a) => !a.reduce((s, x) => s !== !!x, false) }[m[1]];
              env[parts[0]] = f(ins) ? 1 : 0;
            }
          });
          if (env[out] !== truth[i]) return { ok: false, why: `row ${i}: text gives ${env[out]}, expected ${truth[i]}` };
        }
        return { ok: true, why: `The generated logic text was re-evaluated for all ${truth.length} input combination${truth.length === 1 ? '' : 's'} and matches the expression. (This is not a compiler run.)` };
      } catch (e) { return { ok: false, why: e.message }; }
    };

    /* ==================================================================
       FEATURE 10 - PRACTICE ARENA (question generator)
       ================================================================== */
    B.ARENA_CATEGORIES = [
      { key: 'gates', label: 'Logic gates' }, { key: 'truth', label: 'Truth tables' }, { key: 'expr', label: 'Boolean expressions' },
      { key: 'laws', label: 'Boolean algebra laws' }, { key: 'simplify', label: 'Simplification' }, { key: 'kmap', label: 'K-maps' },
      { key: 'sopos', label: 'SOP / POS' }, { key: 'circuit', label: 'Circuit interpretation' },
    ];
    B.ARENA_LEVELS = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' };
    const NAMES = 'ABCDEF'.split('');
    const sameArr = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

    function randAst(rng, vars, depth, xorOk) {
      if (depth === 0 || rng.chance(0.2)) { const v = V(rng.pick(vars)); return rng.chance(0.3) ? NOT(v) : v; }
      const t = rng.pick(xorOk ? ['and', 'or', 'and', 'or', 'xor'] : ['and', 'or']);
      const l = randAst(rng, vars, depth - 1, xorOk), r = randAst(rng, vars, depth - 1, xorOk);
      return { type: t, left: l, right: r };
    }
    function randNonTrivial(rng, vars, depth, xorOk, minVars) {
      for (let i = 0; i < 300; i++) {
        const a = randAst(rng, vars, depth, xorOk);
        const used = B.astVars(a);
        if (used.length < (minVars || vars.length)) continue;
        const t = B.truth(a, used);
        if (t.every((x) => x === 1) || t.every((x) => x === 0)) continue;
        return a;
      }
      throw new Error('no expression');
    }
    function funcFromTruth(vars, tv) {
      const ones = []; tv.forEach((v, i) => { if (v) ones.push(i); });
      return { ones, text: B.minimize(vars, ones, []).simplified };
    }
    function ttFigure(vars, tv) { return { kind: 'table', headers: vars.concat(['F']), rows: tv.map((v, i) => B.bin(i, vars.length).split('').concat([String(v)])) }; }
    const defProp = (q, name, fn) => Object.defineProperty(q, name, { value: fn, enumerable: false });
    const judgeTruth = (vars, tv) => (text) => {
      try { const c = B.compile(text, 8); if (c.vars.some((v) => !vars.includes(v))) return false; return sameArr(B.truth(c.ast, vars), tv); } catch (e) { return false; }
    };

    /* build an MCQ from a correct text, distractor texts and a judge */
    function mcq(rng, base, correct, distractors, judge, explanation) {
      const seen = new Set([correct]);
      const ds = [];
      for (const d of distractors) if (!seen.has(d)) { seen.add(d); ds.push(d); }
      if (ds.length < 3) return null;
      const options = rng.shuffle([correct].concat(ds.slice(0, 3)));
      const q = Object.assign({ type: 'mcq', options, answer: options.indexOf(correct), explanation }, base);
      defProp(q, 'judge', judge);
      const oks = options.filter((o) => judge(o));
      return oks.length === 1 && judge(correct) ? q : null;
    }
    function perturb(rng, vars, tv, count) {
      const out = [];
      for (let t = 0; t < 40 && out.length < count; t++) {
        const nt = tv.slice(); const k = 1 + (rng.chance(0.3) ? 1 : 0);
        for (let j = 0; j < k; j++) { const i = rng.int(nt.length); nt[i] ^= 1; }
        if (nt.every((x) => x === 0) || nt.every((x) => x === 1) || sameArr(nt, tv)) continue;
        const f = funcFromTruth(vars, nt);
        if (!out.some((o) => o.text === f.text)) out.push({ text: f.text, tv: nt });
      }
      return out;
    }
    const asList = (a) => (a.length ? a.join(', ') : '—');

    const GEN = {};

    /* ----- gates ----- */
    GEN.gates = function (rng, level, id) {
      const base = { id, category: 'gates', level, points: level, vars: ['A', 'B'] };
      const names6 = ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'];
      if (level === 1) {
        if (rng.chance(0.5)) {
          const g = rng.pick(names6);
          const tv = [0, 1, 2, 3].map((i) => (GF[g]([!!(i >> 1 & 1), !!(i & 1)]) ? 1 : 0));
          const judge = (name) => GF[name] && sameArr([0, 1, 2, 3].map((i) => (GF[name]([!!(i >> 1 & 1), !!(i & 1)]) ? 1 : 0)), tv);
          return mcq(rng, Object.assign({}, base, { prompt: 'Which two-input gate has this truth table?', figure: ttFigure(['A', 'B'], tv) }), g, names6.filter((x) => x !== g), judge,
            `${g} gives ${tv.join('')} for AB = 00, 01, 10, 11. ${{ AND: 'AND is 1 only when both inputs are 1.', OR: 'OR is 1 when at least one input is 1.', NAND: 'NAND is the opposite of AND: 0 only when both inputs are 1.', NOR: 'NOR is the opposite of OR: 1 only when both inputs are 0.', XOR: 'XOR is 1 when the inputs differ.', XNOR: 'XNOR is 1 when the inputs are equal.' }[g]}`);
        }
        const g = rng.pick(names6), a = rng.int(2), b = rng.int(2);
        const out = GF[g]([!!a, !!b]) ? 1 : 0;
        const judge = (o) => (o === '1') === GF[g]([!!a, !!b]);
        return mcq2(rng, Object.assign({}, base, { prompt: `A ${g} gate has inputs A = ${a} and B = ${b}. What is its output?` }), String(out), judge, `${g}(${a}, ${b}) = ${out}.`);
      }
      if (level === 2) {
        const g = rng.pick(['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR']);
        if (rng.chance(0.5)) {
          const ins = [rng.int(2), rng.int(2), rng.int(2)];
          const out = GF[g](ins.map(Boolean)) ? 1 : 0;
          return mcq2(rng, Object.assign({}, base, { vars: ['A', 'B', 'C'], prompt: `A 3-input ${g} gate has A = ${ins[0]}, B = ${ins[1]}, C = ${ins[2]}. What is its output?` }), String(out), (o) => (o === '1') === GF[g](ins.map(Boolean)), `${g} of (${ins.join(', ')}) = ${out}.${g === 'XOR' ? ' A 3-input XOR is 1 when an odd number of inputs are 1.' : ''}`);
        }
        const cnt = [...Array(8).keys()].filter((i) => GF[g]([!!(i >> 2 & 1), !!(i >> 1 & 1), !!(i & 1)])).length;
        const cand = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((x) => x !== cnt);
        return mcq(rng, Object.assign({}, base, { vars: ['A', 'B', 'C'], prompt: `For how many of the 8 input combinations is the output of a 3-input ${g} gate equal to 1?` }), String(cnt), rng.shuffle(cand).map(String),
          (o) => Number(o) === [...Array(8).keys()].filter((i) => GF[g]([!!(i >> 2 & 1), !!(i >> 1 & 1), !!(i & 1)])).length, `Counting the rows of the 3-input ${g} truth table with output 1 gives ${cnt}.`);
      }
      /* advanced: NAND-only / NOR-only form of a basic function */
      const kind = rng.pick(['NAND', 'NOR']);
      const targets = { 'A·B': AND(V('A'), V('B')), 'A + B': OR(V('A'), V('B')), 'A ⊕ B': XOR(V('A'), V('B')), "A'": NOT(V('A')), "(A·B)'": NOT(AND(V('A'), V('B'))), "(A + B)'": NOT(OR(V('A'), V('B'))) };
      const keys = Object.keys(targets);
      const tk = rng.pick(keys.filter((k) => k !== "A'"));
      const vars = ['A', 'B'];
      const txt = (k) => uniBool(toUniversal(baseTree(constProp(targets[k]), true), kind, true), kind);
      const tTruth = B.truth(targets[tk], vars);
      const ds = rng.shuffle(keys.filter((k) => k !== tk && !sameArr(B.truth(targets[k], B.astVars(targets[k]).length === 1 ? ['A'] : vars), tTruth))).map(txt);
      const judge = judgeTruth(vars, tTruth);
      return mcq(rng, Object.assign({}, base, { prompt: `Which expression uses only ${kind} operations and equals F = ${tk}?` }), txt(tk), ds, judge,
        `Using ${kind === 'NAND' ? "A' = (A·A)', A·B = ((A·B)')' and A + B = (A'·B')'" : "A' = (A+A)', A + B = ((A+B)')' and A·B = (A'+B')'"}, F = ${tk} becomes ${txt(tk)}. The other options implement different functions.`);
    };
    /* two-option MCQ (0/1) */
    function mcq2(rng, base, correct, judge, explanation) {
      const options = ['0', '1'];
      const q = Object.assign({ type: 'mcq', options, answer: options.indexOf(correct), explanation }, base);
      defProp(q, 'judge', judge);
      return options.filter((o) => judge(o)).length === 1 ? q : null;
    }

    /* ----- truth tables ----- */
    GEN.truth = function (rng, level, id) {
      const base = { id, category: 'truth', level, points: level };
      const nv = level === 1 ? 2 : 3;
      const vars = NAMES.slice(0, nv);
      const ast = randNonTrivial(rng, vars, level === 1 ? 2 : 2, level > 1, nv);
      const text = pr(ast, true), tv = B.truth(ast, vars);
      if (level === 1) {
        const row = rng.int(1 << nv); const bits = B.bin(row, nv);
        const out = tv[row];
        return mcq2(rng, Object.assign({}, base, { vars, prompt: `F = ${text}. What is F when ${vars.map((v, k) => `${v} = ${bits[k]}`).join(', ')}?` }), String(out),
          (o) => (o === '1') === !!S.evaluate(ast, S.envFor(vars, parseInt(bits, 2))), `Substitute ${vars.map((v, k) => `${v} = ${bits[k]}`).join(', ')} into ${text}: the result is ${out}.`);
      }
      if (level === 2 && rng.chance(0.6)) {
        const cnt = tv.filter(Boolean).length;
        const cand = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((x) => x !== cnt);
        return mcq(rng, Object.assign({}, base, { vars, prompt: `How many of the 8 rows of the truth table of F = ${text} have F = 1?` }), String(cnt), rng.shuffle(cand).map(String),
          (o) => Number(o) === B.truth(ast, vars).filter(Boolean).length, `Evaluating F on all 8 rows gives the output column ${tv.join('')}, which contains ${cnt} ones.`);
      }
      if (level === 2) {
        const ones = []; tv.forEach((v, i) => { if (v) ones.push(i); });
        const q = { id, category: 'truth', level, points: level, type: 'input', kind: 'minterms', n: nv, vars, prompt: `F = ${text}. Enter the minterm numbers (rows where F = 1), separated by commas. Row number = binary ${vars.join('')} (A is the most significant bit).`, placeholder: 'e.g. 1, 4, 6', expected: ones, expectedText: asList(ones),
          explanation: `Evaluating F for rows 0 to 7 gives the output column ${tv.join('')}. The rows with 1 are ${asList(ones)}.` };
        defProp(q, 'selfcheck', () => sameArr(ones, [...Array(8).keys()].filter((i) => S.evaluate(ast, S.envFor(vars, i)))));
        return q;
      }
      const v3 = NAMES.slice(0, 3);
      const q = { id, category: 'truth', level, points: level, type: 'input', kind: 'bits', n: 3, vars: v3, prompt: `Complete the truth table of F = ${text}. Type the 8 output values for ABC = 000, 001, 010, … 111 in order, for example 01101001.`, placeholder: '8 digits of 0/1', expected: tv.join(''), expectedText: tv.join(''),
        explanation: `Row by row (ABC = 000 … 111) the output of ${text} is ${tv.join('')}.` };
      defProp(q, 'selfcheck', () => [...Array(8).keys()].map((i) => (S.evaluate(ast, S.envFor(v3, i)) ? 1 : 0)).join('') === tv.join(''));
      return q;
    };

    /* ----- expressions from truth tables ----- */
    GEN.expr = function (rng, level, id) {
      const nv = level === 1 ? 2 : level === 2 ? 3 : 4;
      const vars = NAMES.slice(0, nv);
      for (let t = 0; t < 40; t++) {
        const ast = randNonTrivial(rng, vars, level === 1 ? 1 : 2, level > 1, nv);
        const tv = B.truth(ast, vars);
        const f = funcFromTruth(vars, tv);
        const ds = perturb(rng, vars, tv, 6).map((d) => d.text);
        const q = mcq(rng, { id, category: 'expr', level, points: level, vars, prompt: nv <= 3 ? 'Which expression matches this truth table?' : `Which expression matches this truth table? (output column for ${vars.join('')} = 0000 … 1111)`, figure: ttFigure(vars, tv) },
          f.text, ds, judgeTruth(vars, tv), `Reading the rows with F = 1 (${asList(f.ones)}) and simplifying gives F = ${f.text}. Each other option gives a different output on at least one row.`);
        if (q) return q;
      }
      return null;
    };

    /* ----- laws ----- */
    GEN.laws = function (rng, level, id) {
      for (let t = 0; t < 50; t++) {
        const d = B.lawDrill(rng, { level });
        const base = { id, category: 'laws', level, points: level };
        if (level === 1 || rng.chance(0.5)) {
          const names = B.LAW_INFO.map((l) => l.name);
          const correct = B.lawName(d.law);
          const judge = (name) => {
            const key = (B.LAW_INFO.find((l) => l.name === name) || {}).key;
            return B.findApplications(B.parseText(d.beforeText)).some((a) => a.law === key && a.result === d.afterText);
          };
          const q = mcq(rng, Object.assign({}, base, { prompt: `Which law changes  ${d.beforeText}  into  ${d.afterText}  ?` }), correct, rng.shuffle(names.filter((n) => !d.producers.map(B.lawName).includes(n))), judge,
            `${d.ruleLabel} is a case of the ${correct}. Replacing the matching part of the expression gives ${d.afterText}; both sides are equal on every input.`);
          if (q) return q;
        } else {
          const vars = B.astVars(d.before);
          const tv = B.truth(d.before, B.unionVars(vars, B.astVars(d.after)));
          const allVars = B.unionVars(vars, B.astVars(d.after));
          const ds = [];
          for (let k = 0; k < 30 && ds.length < 5; k++) {
            const m = mutate(rng, d.after);
            const txt = pr(m);
            if (!B.equivalent(d.before, m).equal && txt !== d.afterText && !ds.includes(txt)) ds.push(txt);
          }
          const q = mcq(rng, Object.assign({}, base, { prompt: `Using the ${B.lawName(d.law)}, which expression is equal to  ${d.beforeText}  ?` }), d.afterText, ds, judgeTruth(allVars, tv),
            `The ${B.lawName(d.law)} (${d.ruleLabel}) turns ${d.beforeText} into ${d.afterText}. The other options are not equal to it for at least one input.`);
          if (q) return q;
        }
      }
      return null;
    };
    function mutate(rng, n) {
      const nodes = [];
      (function walk(x, path) { nodes.push(path); if (x.type === 'not') walk(x.operand, path.concat('O')); else if (x.type !== 'var' && x.type !== 'const') { walk(x.left, path.concat('L')); walk(x.right, path.concat('R')); } })(n, []);
      const path = rng.pick(nodes), node = B.nodeAt(n, path);
      let rep;
      if (node.type === 'var') rep = rng.chance(0.6) ? NOT(node) : V(rng.pick(['A', 'B', 'C', 'D']));
      else if (node.type === 'not') rep = node.operand;
      else if (node.type === 'and') rep = OR(node.left, node.right);
      else if (node.type === 'or') rep = AND(node.left, node.right);
      else if (node.type === 'xor') rep = OR(node.left, node.right);
      else rep = NOT(node);
      return B.replaceAt(n, path, rep);
    }

    /* ----- simplification ----- */
    function mintermsFor(rng, nv, level) {
      for (let t = 0; t < 100; t++) {
        const total = 1 << nv;
        const k = nv === 2 ? 2 + rng.int(2) : nv === 3 ? 3 + rng.int(3) : 5 + rng.int(4);
        const ones = rng.shuffle([...Array(total).keys()]).slice(0, k).sort((a, b) => a - b);
        if (ones.length && ones.length < total) return ones;
      }
      return [1];
    }
    function sopCost(text) { return text === '0' || text === '1' ? [0, 0] : [text.split('+').length, litCount(text)]; }
    GEN.simplify = function (rng, level, id) {
      const nv = level === 1 ? 3 : 4;
      const vars = NAMES.slice(0, nv);
      for (let t = 0; t < 60; t++) {
        const ones = mintermsFor(rng, nv, level);
        const rest = [...Array(1 << nv).keys()].filter((i) => !ones.includes(i));
        const dcs = level === 3 ? rng.shuffle(rest).slice(0, 1 + rng.int(3)).sort((a, b) => a - b) : [];
        const sol = S.simplify(vars, ones, dcs);
        const care = [...Array(1 << nv).keys()].filter((i) => !dcs.includes(i));
        const minCost = sopCost(sol.simplified);
        const judge = (text) => {
          try {
            const c = B.compile(text, 8); if (c.vars.some((v) => !vars.includes(v))) return false;
            const tv = B.truth(c.ast, vars);
            if (!care.every((i) => tv[i] === (ones.includes(i) ? 1 : 0))) return false;
            const [terms, lits] = sopCost(text.replace(/\s/g, ''));
            return terms < minCost[0] || (terms === minCost[0] && lits <= minCost[1]);
          } catch (e) { return false; }
        };
        const given = `Σm(${ones.join(', ')})` + (dcs.length ? ` + d(${dcs.join(', ')})` : '');
        const base = { id, category: 'simplify', level, points: level, vars };
        if (level === 3 && rng.chance(0.4)) {
          const q = { ...base, type: 'input', kind: 'expr', n: nv, prompt: `Simplify F(${vars.join(',')}) = ${given} to a minimal sum of products. Type your answer, e.g. A'B+CD.`, placeholder: "e.g. A'B+CD", expected: sol.simplified, expectedText: sol.simplified, careRows: care, onesList: ones, maxLiterals: minCost[1],
            explanation: `Group the 1s (using don't-cares where they help). The minimal sum of products is ${sol.simplified}. Any equivalent expression with no more literals than this is also accepted.` };
          defProp(q, 'selfcheck', () => judge(sol.simplified));
          return q;
        }
        const ds = [];
        perturbSop(rng, vars, ones, dcs, 8).forEach((d) => { if (!judge(d)) ds.push(d); });
        const q = mcq(rng, { ...base, prompt: `Find the simplified sum of products of F(${vars.join(',')}) = ${given}.` }, sol.simplified, ds, judge,
          `Quine-McCluskey / K-map grouping gives F = ${sol.simplified} (${sol.groups.map((g) => g.term + ' covers ' + g.covers.map((c) => 'm' + c).join(',')).join('; ')}). The other options miss a 1 or include a 0.`);
        if (q) return q;
      }
      return null;
    }
    function perturbSop(rng, vars, ones, dcs, count) {
      const out = [];
      const total = 1 << vars.length;
      for (let t = 0; t < 60 && out.length < count; t++) {
        const set = new Set(ones);
        const i = rng.int(total);
        if (set.has(i)) set.delete(i); else set.add(i);
        const o = [...set].sort((a, b) => a - b);
        if (!o.length || o.length === total) continue;
        const txt = S.simplify(vars, o, dcs.filter((d) => !set.has(d))).simplified;
        if (!out.includes(txt)) out.push(txt);
      }
      return out;
    }

    /* ----- K-maps ----- */
    GEN.kmap = function (rng, level, id) {
      const base = { id, category: 'kmap', level, points: level };
      if (level === 1) {
        const nv = rng.chance(0.5) ? 2 : 3;
        const vars = NAMES.slice(0, nv);
        const ones = mintermsFor(rng, nv, 1);
        const tv = [...Array(1 << nv).keys()].map((i) => (ones.includes(i) ? 1 : 0));
        const f = funcFromTruth(vars, tv);
        const ds = perturb(rng, vars, tv, 6).map((d) => d.text);
        return mcq(rng, { ...base, vars, prompt: `Which simplified expression does this ${nv}-variable K-map represent?`, figure: { kind: 'kmap', n: nv, ones, dcs: [] } }, f.text, ds, judgeTruth(vars, tv),
          `Group adjacent 1s in powers of two. The groups give F = ${f.text}.`);
      }
      if (level === 2) {
        if (rng.chance(0.5)) {
          const m = rng.int(16);
          const geo = B.kmGeo(4);
          const neigh = B.kmNeighbors(geo, m).map((x) => x.m);
          const non = [...Array(16).keys()].filter((x) => x !== m && !neigh.includes(x));
          const c = rng.pick(neigh);
          const judge = (o) => { const x = Number(o.replace('m', '')); return x !== m && ((x ^ m) & ((x ^ m) - 1)) === 0; };
          const wrapNote = B.kmNeighbors(geo, m).find((x) => x.m === c).wrap ? ' (this neighbour is reached by wrapping around the edge of the map)' : '';
          return mcq(rng, { ...base, vars: NAMES.slice(0, 4), prompt: `In a 4-variable K-map (ABCD, minterm numbers), which cell is adjacent to m${m}?` }, 'm' + c, rng.shuffle(non).map((x) => 'm' + x), judge,
            `Cells are adjacent when their binary numbers differ in exactly one bit: m${m} = ${B.bin(m, 4)} and m${c} = ${B.bin(c, 4)}${wrapNote}. The other options differ in two or more bits.`);
        }
        const vars = NAMES.slice(0, 4);
        const ones = mintermsFor(rng, 4, 2);
        const prime = S.findPrimeImplicants(ones, []);
        const big = Math.max(...prime.map((p) => p.covers.length));
        const cand = [1, 2, 4, 8, 16].filter((x) => x !== big);
        return mcq(rng, { ...base, vars, prompt: `F = Σm(${ones.join(', ')}) for ABCD. What is the size of the largest valid group of 1s on its K-map?`, figure: { kind: 'kmap', n: 4, ones, dcs: [] } }, String(big), rng.shuffle(cand).map(String),
          (o) => Number(o) === Math.max(...S.findPrimeImplicants(ones, []).map((p) => p.covers.length)), `The biggest prime implicant covers ${big} cell${big === 1 ? '' : 's'}. Group sizes must be 1, 2, 4, 8 or 16.`);
      }
      const r = rng.int(3);
      if (r === 0) {
        const geo = B.kmGeo(5);
        const m = rng.int(32);
        const across = m ^ 16;
        const others = [...Array(32).keys()].filter((x) => x !== m && x !== across && ((x ^ m) & ((x ^ m) - 1)) !== 0);
        const judge = (o) => { const x = Number(o.replace('m', '')); const p = geo.posOf[m], q = geo.posOf[x]; return p.r === q.r && p.c === q.c && p.layer !== q.layer; };
        return mcq(rng, { ...base, vars: NAMES.slice(0, 5), prompt: `A 5-variable K-map is drawn as two 4-variable maps (A = 0 and A = 1). Which cell is adjacent to m${m} in the OTHER map?` }, 'm' + across, rng.shuffle(others).map((x) => 'm' + x), judge,
          `Cells in the two maps are neighbours when they sit at the same row and column. Only A differs: m${m} = ${B.bin(m, 5)} and m${across} = ${B.bin(across, 5)}.`);
      }
      if (r === 1) {
        const geo = B.kmGeo(6);
        const n6 = B.kmNeighbors(geo, rng.int(64)).length;
        return mcq(rng, { ...base, vars: NAMES.slice(0, 6), prompt: 'In a 6-variable K-map, how many cells are adjacent to any single cell (counting neighbours in other maps and across wrap-around edges)?' }, String(n6), ['3', '4', '5', '8'],
          (o) => Number(o) === B.kmNeighbors(B.kmGeo(6), 0).length, 'Each of the 6 variables can be flipped once, giving exactly 6 neighbours: 2 along the columns, 2 along the rows and 2 in other maps.');
      }
      const nv = 5;
      const vars = NAMES.slice(0, nv);
      for (let t = 0; t < 40; t++) {
        const ones = [...new Set([0, 1, 16, 17].concat([rng.int(32), rng.int(32), rng.int(32)]))].sort((a, b) => a - b);
        const tv = [...Array(32).keys()].map((i) => (ones.includes(i) ? 1 : 0));
        const f = funcFromTruth(vars, tv);
        const ds = perturb(rng, vars, tv, 6).map((d) => d.text);
        const q = mcq(rng, { ...base, vars, prompt: `Find the simplified expression of the 5-variable function F = Σm(${ones.join(', ')}) (ABCDE).` }, f.text, ds, judgeTruth(vars, tv),
          `m0, m1, m16, m17 form a group of 4 that spans both maps (A drops out) and gives B'C'D'. The full simplified result is ${f.text}.`);
        if (q) return q;
      }
      return null;
    };

    /* ----- SOP / POS ----- */
    GEN.sopos = function (rng, level, id) {
      const nv = level === 1 ? 2 : 3;
      const vars = NAMES.slice(0, nv);
      const total = 1 << nv;
      for (let t = 0; t < 60; t++) {
        const ones = rng.shuffle([...Array(total).keys()]).slice(0, 1 + rng.int(total - 2)).sort((a, b) => a - b);
        if (!ones.length || ones.length === total) continue;
        const zeros = [...Array(total).keys()].filter((i) => !ones.includes(i));
        const base = { id, category: 'sopos', level, points: level, vars };
        const cs = B.sopPos({ mode: 'minterms', n: nv, minterms: ones, dontCares: [] });
        if (level === 1) {
          const judge = (text) => {
            const terms = text.split('+');
            const idx = terms.map((tm) => { const lits = tm.match(/[A-Z]'?/g) || []; if (lits.map((l) => l[0]).join('') !== vars.join('')) return -1; return parseInt(lits.map((l) => (l.length === 2 ? '0' : '1')).join(''), 2); });
            return !idx.includes(-1) && sameArr(idx.slice().sort((a, b) => a - b), ones);
          };
          const ds = [cs.simplifiedSOP];
          for (let k = 0; k < 10; k++) { const o2 = ones.slice(); const i = rng.int(total); if (o2.includes(i)) o2.splice(o2.indexOf(i), 1); else o2.push(i); if (!o2.length) continue; o2.sort((a, b) => a - b); ds.push(o2.map((m) => B.minTermText(m, vars)).join('+')); }
          const q = mcq(rng, { ...base, prompt: `Which is the CANONICAL sum of products (SOP) of F = Σm(${ones.join(', ')}) for ${vars.join(', ')}?` }, cs.canonicalSOP, ds, judge,
            `Canonical SOP = one full minterm (all variables) per row where F = 1: ${cs.canonicalSOP}. A simplified form such as ${cs.simplifiedSOP} is equal but not canonical because its terms do not contain every variable.`);
          if (q) return q;
        } else if (level === 2) {
          const judge = (text) => { const m = (text.match(/\d+/g) || []).map(Number).sort((a, b) => a - b); return sameArr(m, zeros) && /^ΠM\(/.test(text); };
          const fmt = (l) => `ΠM(${l.join(', ')})`;
          const ds = [fmt(ones)];
          for (let k = 0; k < 10; k++) { const z2 = zeros.slice(); const i = rng.int(total); if (z2.includes(i)) z2.splice(z2.indexOf(i), 1); else z2.push(i); if (!z2.length) continue; z2.sort((a, b) => a - b); ds.push(fmt(z2)); }
          const q = mcq(rng, { ...base, prompt: `F = Σm(${ones.join(', ')}) for ${vars.join(', ')}. Which maxterm list is the same function?` }, fmt(zeros), ds, judge,
            `Maxterms are the rows where F = 0, i.e. every row number NOT in Σm: ${zeros.join(', ')}. So F = ${fmt(zeros)}.`);
          if (q) return q;
        } else {
          const nv3 = 3, v3 = NAMES.slice(0, 3);
          const ones3 = rng.shuffle([...Array(8).keys()]).slice(0, 3 + rng.int(3)).sort((a, b) => a - b);
          const zeros3 = [...Array(8).keys()].filter((i) => !ones3.includes(i));
          const r3 = B.sopPos({ mode: 'minterms', n: nv3, minterms: ones3, dontCares: [] });
          if (!r3.posSums.length) continue;
          const tv3 = [...Array(8).keys()].map((i) => (ones3.includes(i) ? 1 : 0));
          const minLits = litCount(r3.simplifiedPOS);
          const judge = (text) => { try { const c = B.compile(text, 8); if (c.vars.some((v) => !v3.includes(v))) return false; return sameArr(B.truth(c.ast, v3), tv3) && litCount(text) <= minLits; } catch (e) { return false; } };
          const ds = [];
          perturb(rng, v3, tv3, 8).forEach((d) => { const rr = B.sopPos({ mode: 'minterms', n: 3, minterms: d.tv.map((v, i) => (v ? i : -1)).filter((i) => i >= 0), dontCares: [] }); if (rr.posSums.length) ds.push(rr.simplifiedPOS); });
          ds.push(r3.simplifiedSOP);
          const q = mcq(rng, { ...base, vars: v3, prompt: `Find the simplified product of sums (POS) of F = Σm(${ones3.join(', ')}) for A, B, C.` }, r3.simplifiedPOS, ds, judge,
            `Simplify the zeros (${zeros3.join(', ')}) to get F' = ${r3.posGroups.map((g) => g.term).join('+')}, then complement with De Morgan: F = ${r3.simplifiedPOS}. A sum of products such as ${r3.simplifiedSOP} is not a product of sums.`);
          if (q) return q;
        }
      }
      return null;
    };

    /* ----- circuits ----- */
    GEN.circuit = function (rng, level, id) {
      const vars = NAMES.slice(0, level === 1 ? 2 : 3);
      for (let t = 0; t < 60; t++) {
        const ast = randNonTrivial(rng, vars, level === 1 ? 1 : 2, level > 1, vars.length);
        const baseT = baseTree(constProp(ast), false);
        const base = { id, category: 'circuit', level, points: level, vars };
        if (level === 1) {
          const env = {}; const bits = vars.map(() => rng.int(2));
          vars.forEach((v, k) => { env[v] = !!bits[k]; });
          const out = evalTree(baseT, env) ? 1 : 0;
          const q = mcq2(rng, { ...base, prompt: `For ${vars.map((v, k) => `${v} = ${bits[k]}`).join(', ')}, what is the output F of this circuit?`, figure: { kind: 'circuit', tree: baseT, vars } }, String(out), (o) => (o === '1') === evalTree(baseT, env), `Follow the signals gate by gate from the inputs to the output: F = ${out}. The circuit implements F = ${pr(ast)}.`);
          if (q) return q;
        } else {
          const tree = level === 3 ? toUniversal(baseTree(constProp(ast), true), rng.pick(['NAND', 'NOR']), true) : baseT;
          const tv = treeTruth(tree, vars);
          const f = funcFromTruth(vars, tv);
          const ds = perturb(rng, vars, tv, 6).map((d) => d.text);
          const q = mcq(rng, { ...base, prompt: level === 3 ? 'This circuit uses only one kind of universal gate. Which expression does it implement?' : 'Which expression does this circuit implement?', figure: { kind: 'circuit', tree, vars } }, f.text, ds, judgeTruth(vars, tv),
            `Reading the circuit gives F = ${pr(ast)}, which simplifies to ${f.text}. The other options have a different truth table.`);
          if (q) return q;
        }
      }
      return null;
    };

    B.genQuestion = function (rng, category, level, id) {
      for (let k = 0; k < 40; k++) {
        const q = GEN[category](rng, level, id || 'q');
        if (q) return q;
      }
      throw new Error('could not generate ' + category + ' level ' + level);
    };
    B.genQuiz = function (rng, opts) {
      const level = opts.level, count = opts.count || 10;
      const cats = (opts.categories && opts.categories.length ? opts.categories : B.ARENA_CATEGORIES.map((c) => c.key));
      const out = [], seen = new Set();
      let order = rng.shuffle(cats), ci = 0;
      while (out.length < count) {
        if (ci >= order.length) { order = rng.shuffle(cats); ci = 0; }
        const cat = order[ci++];
        let q = null;
        for (let k = 0; k < 15; k++) {
          const cand = B.genQuestion(rng, cat, level, 'q' + (out.length + 1));
          const key = cand.prompt + JSON.stringify(cand.figure ? (cand.figure.tree ? B.gateText(cand.figure.tree) : cand.figure) : '');
          if (!seen.has(key)) { seen.add(key); q = cand; break; }
        }
        if (q) out.push(q);
      }
      return out;
    };

    /* Check an answer. mcq: index; input: text. Wrong or invalid answers never score. */
    B.checkAnswer = function (q, answer) {
      if (q.type === 'mcq') {
        const ok = Number(answer) === q.answer;
        return { valid: true, correct: ok, points: ok ? q.points : 0 };
      }
      const text = String(answer == null ? '' : answer).trim();
      if (!text) return { valid: false, message: 'Type an answer first.', points: 0 };
      try {
        if (q.kind === 'bits') {
          const b = text.replace(/[\s,]/g, '');
          if (!/^[01]+$/.test(b) || b.length !== q.expected.length) return { valid: false, message: `Enter exactly ${q.expected.length} digits, each 0 or 1.`, points: 0 };
          const ok = b === q.expected; return { valid: true, correct: ok, points: ok ? q.points : 0 };
        }
        if (q.kind === 'minterms') {
          const l = B.S.parseIndexList(text.replace(/[mΣ()]/g, ' '), q.n, 'Minterms');
          const ok = sameArr(l, q.expected); return { valid: true, correct: ok, points: ok ? q.points : 0 };
        }
        const c = B.compile(text, 8);
        if (c.vars.some((v) => !q.vars.includes(v))) return { valid: false, message: `Use only the variables ${q.vars.join(', ')}.`, points: 0 };
        const tv = B.truth(c.ast, q.vars);
        const careOk = q.careRows.every((i) => tv[i] === (q.onesList.includes(i) ? 1 : 0));
        if (!careOk) return { valid: true, correct: false, points: 0, note: 'Your expression gives the wrong output on at least one row.' };
        const lit = litCount(text);
        if (lit > q.maxLiterals) return { valid: true, correct: false, points: 0, note: `Your expression is correct but not simplified enough: it has ${lit} literals and the minimal form needs only ${q.maxLiterals}.` };
        return { valid: true, correct: true, points: q.points };
      } catch (e) {
        if (B.isBooleanError(e)) return { valid: false, message: e.message, points: 0 };
        throw e;
      }
    };

    /* independent structural check used by the tests and by the UI before a question is shown */
    B.validateQuestion = function (q) {
      if (q.type === 'mcq') {
        if (new Set(q.options).size !== q.options.length) return 'duplicate options';
        const oks = q.options.map((o, i) => (q.judge(o) ? i : -1)).filter((i) => i >= 0);
        if (oks.length !== 1) return 'not exactly one correct option: ' + oks.join(',');
        if (oks[0] !== q.answer) return 'marked answer differs from judged answer';
        return null;
      }
      return q.selfcheck && q.selfcheck() ? null : 'typed answer self-check failed';
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { extend };
  else root.BLA_B2_EXTEND = extend;
})(typeof window !== 'undefined' ? window : this);
