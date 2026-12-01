/* ==========================================================================
   3d-logic.js  -  3D Logic Studio: logic model (no DOM, no drawing)
   Gate functions, truth tables, beginner explanations and the small circuit
   model used by the 3D Circuit Builder. It is a *visualisation* helper: for
   typed expressions the existing solver stays the source of truth and the
   result of this model is only cross-checked against it.
   ========================================================================== */
(function (root) {
  'use strict';
  const GATES = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR'];
  const MAX_GATES = 10;          // manual builder limit
  const MAX_IMPORT_GATES = 24;   // typed expression limit
  const LETTERS = ['A', 'B', 'C', 'D'];

  function gateFn(type, ins) {
    const v = ins.map(Boolean);
    const ones = v.filter(Boolean).length;
    switch (type) {
      case 'AND': return v.length > 0 && ones === v.length;
      case 'OR': return ones > 0;
      case 'NOT': return !v[0];
      case 'NAND': return !(v.length > 0 && ones === v.length);
      case 'NOR': return ones === 0;
      case 'XOR': return ones % 2 === 1;
      case 'XNOR': return ones % 2 === 0;
      default: throw new Error('Unknown gate ' + type);
    }
  }
  const arity = (type) => (type === 'NOT' ? 1 : 2);

  function truthTable(type, n) {
    n = n || arity(type);
    const rows = [];
    for (let i = 0; i < (1 << n); i++) {
      const ins = [];
      for (let k = 0; k < n; k++) ins.push((i >> (n - 1 - k)) & 1);
      rows.push({ ins, out: gateFn(type, ins) ? 1 : 0 });
    }
    return rows;
  }

  const INFO = {
    AND: { title: 'AND gate', expr: 'Y = A · B', alt: 'also written Y = AB',
      rule: 'The output is HIGH (1) only when every input is HIGH.',
      plain: 'Think of two switches wired one after the other. The lamp lights only if both switches are closed. If either one is open, the lamp stays off.' },
    OR: { title: 'OR gate', expr: 'Y = A + B', alt: 'the + sign means OR here, not addition',
      rule: 'The output is HIGH (1) when at least one input is HIGH.',
      plain: 'Think of two switches wired side by side. The lamp lights if the first, the second, or both switches are closed. It is off only when both are open.' },
    NOT: { title: 'NOT gate (inverter)', expr: "Y = A'", alt: 'also written Y = ¬A or Y = Ā',
      rule: 'The output is always the opposite of the input.',
      plain: 'It flips the signal. Put in a 1 and you get a 0; put in a 0 and you get a 1. It is the only gate here with a single input.' },
    NAND: { title: 'NAND gate', expr: "Y = (A · B)'", alt: 'AND followed by NOT',
      rule: 'The output is LOW (0) only when every input is HIGH; otherwise it is HIGH.',
      plain: 'It is an AND gate with an inverter on its output (the small circle on the nose of the symbol). It does exactly the opposite of AND. NAND is called a universal gate because any circuit can be built from NAND gates alone.' },
    NOR: { title: 'NOR gate', expr: "Y = (A + B)'", alt: 'OR followed by NOT',
      rule: 'The output is HIGH (1) only when every input is LOW.',
      plain: 'It is an OR gate with an inverter on its output. The lamp is on only when nothing is switched on. NOR is also a universal gate.' },
    XOR: { title: 'XOR gate (exclusive OR)', expr: 'Y = A ⊕ B', alt: "also written Y = A'B + AB'",
      rule: 'The output is HIGH (1) when the inputs are different.',
      plain: 'It is like OR, but "both on" does not count. The extra curved line at the back of the symbol is how you tell it from OR. It is used in adders and parity checkers.' },
    XNOR: { title: 'XNOR gate (equivalence)', expr: 'Y = (A ⊕ B)\'', alt: "also written Y = AB + A'B'",
      rule: 'The output is HIGH (1) when the inputs are the same.',
      plain: 'It is an XOR gate with an inverter on its output, so it tells you whether two bits are equal. Both 0 or both 1 gives 1; different gives 0.' },
  };

  /* ---------------- circuit model ----------------
     { inputs:['A','B'], gates:[{id:'G1',type:'AND',ins:['A','B']}], output:'G1'|null, nextId, source }
     A source id is an input name, a gate id, or 'C0' / 'C1' (fixed constants). */
  function newModel(nInputs) {
    const n = Math.max(1, Math.min(4, nInputs || 2));
    return { inputs: LETTERS.slice(0, n), gates: [], output: null, nextId: 1, source: null };
  }
  const isConst = (id) => id === 'C0' || id === 'C1';
  const findGate = (m, id) => m.gates.find((g) => g.id === id);
  const isSource = (m, id) => m.inputs.includes(id) || isConst(id) || !!findGate(m, id);

  function addGate(m, type) {
    if (!GATES.includes(type)) return { ok: false, error: 'Unknown gate type.' };
    if (m.gates.length >= MAX_GATES) return { ok: false, error: 'The builder is limited to ' + MAX_GATES + ' gates to keep the 3D view clear.' };
    const id = 'G' + m.nextId++;
    m.gates.push({ id, type, ins: new Array(arity(type)).fill(null) });
    m.source = null;
    return { ok: true, id };
  }

  function dependsOn(m, id, target) {   // does `id` (transitively) use `target`?
    if (id === target) return true;
    const g = findGate(m, id);
    return !!g && g.ins.some((s) => s != null && dependsOn(m, s, target));
  }
  function wouldCycle(m, gateId, srcId) {
    return srcId != null && !!findGate(m, srcId) && dependsOn(m, srcId, gateId);
  }
  function connect(m, gateId, pin, srcId) {
    const g = findGate(m, gateId);
    if (!g) return { ok: false, error: 'No such gate.' };
    if (pin < 0 || pin >= g.ins.length) return { ok: false, error: 'No such input pin.' };
    if (srcId != null) {
      if (!isSource(m, srcId)) return { ok: false, error: 'No such signal.' };
      if (wouldCycle(m, gateId, srcId)) return { ok: false, error: 'That would feed a gate back into itself. Feedback loops are not supported in this builder.' };
    }
    g.ins[pin] = srcId == null ? null : srcId;
    m.source = null;
    return { ok: true };
  }
  function setOutput(m, srcId) {
    if (srcId != null && !isSource(m, srcId)) return { ok: false, error: 'No such signal.' };
    m.output = srcId == null ? null : srcId;
    m.source = null;
    return { ok: true };
  }
  function removeGate(m, id) {
    const i = m.gates.findIndex((g) => g.id === id);
    if (i < 0) return { ok: false, error: 'No such gate.' };
    m.gates.splice(i, 1);
    m.gates.forEach((g) => { g.ins = g.ins.map((s) => (s === id ? null : s)); });
    if (m.output === id) m.output = null;
    m.source = null;
    return { ok: true };
  }
  function setInputCount(m, n) {
    n = Math.max(1, Math.min(4, n));
    m.inputs = LETTERS.slice(0, n);
    m.gates.forEach((g) => { g.ins = g.ins.map((s) => (s != null && !isSource(m, s) ? null : s)); });
    if (m.output != null && !isSource(m, m.output)) m.output = null;
    m.source = null;
  }

  /* values: { A:true, ... }  ->  { nodes:{id:bool}, out:bool|null, open:[{gate,pin}], order:[gate ids in evaluation order] } */
  function evaluate(m, values) {
    const memo = {}, order = [], open = [];
    m.inputs.forEach((i) => { memo[i] = !!(values && values[i]); });
    memo.C0 = false; memo.C1 = true;
    function val(id, stack) {
      if (id == null) return false;
      if (id in memo) return memo[id];
      const g = findGate(m, id);
      if (!g) return false;
      if (stack.includes(id)) throw new Error('Feedback loop at ' + id);
      const ins = g.ins.map((s) => val(s, stack.concat(id)));
      memo[id] = gateFn(g.type, ins);
      order.push(id);
      return memo[id];
    }
    m.gates.forEach((g) => {
      g.ins.forEach((s, i) => { if (s == null) open.push({ gate: g.id, pin: i }); });
      val(g.id, []);
    });
    const out = m.output == null ? null : val(m.output, []);
    return { nodes: memo, out, open, order };
  }

  function levels(m) {
    const memo = {};
    function lv(id) {
      if (id == null || m.inputs.includes(id) || isConst(id)) return 0;
      if (id in memo) return memo[id];
      const g = findGate(m, id);
      if (!g) return 0;
      memo[id] = 0;                                   // guards against a loop
      memo[id] = 1 + Math.max(0, ...g.ins.map(lv));
      return memo[id];
    }
    m.gates.forEach((g) => lv(g.id));
    return memo;
  }

  function usedConsts(m) {
    const s = new Set();
    m.gates.forEach((g) => g.ins.forEach((x) => { if (isConst(x)) s.add(x); }));
    if (isConst(m.output)) s.add(m.output);
    return [...s].sort();
  }

  /* world positions (x to the right, y up, z toward the viewer) */
  function layout(m) {
    const lvl = levels(m);
    const maxL = Math.max(0, ...m.gates.map((g) => lvl[g.id]));
    const DX = 8, DY = 4.2, GAP = 2.4;
    const pos = {};
    const col0 = m.inputs.concat(usedConsts(m));
    const heightOf = (id) => { const g = findGate(m, id); if (!g) return 1.7; return g.type === 'NOT' ? 2.4 : (g.ins.length <= 4 ? 3 : 0.8 * g.ins.length + 0.6); };
    /* stack each column using the real gate heights plus a gap for the labels, so nothing overlaps */
    const place = (ids, col) => {
      const hs = ids.map(heightOf), total = hs.reduce((a, b) => a + b, 0) + GAP * (ids.length - 1);
      let top = total / 2;
      ids.forEach((id, k) => {
        const y = top - hs[k] / 2; top -= hs[k] + GAP;
        pos[id] = { x: col * DX, y, z: (k % 2 ? 1 : -1) * 0.7 * (col > 0 ? 1 : 0.4) };
      });
    };
    place(col0, 0);
    for (let c = 1; c <= maxL; c++) place(m.gates.filter((g) => lvl[g.id] === c).map((g) => g.id), c);
    pos.Y = { x: (maxL + 1) * DX, y: 0, z: 0 };
    return { pos, levels: lvl, maxLevel: maxL, DX, DY };
  }

  /* expression tree from the existing generator ({t:'var'|'const'|'gate'}) -> model */
  function fromTree(tree, vars) {
    const m = { inputs: vars.slice(), gates: [], output: null, nextId: 1, source: null };
    let count = 0;
    function walk(n) {
      if (n.t === 'var') { if (!m.inputs.includes(n.n)) m.inputs.push(n.n); return n.n; }
      if (n.t === 'const') return n.v ? 'C1' : 'C0';
      if (n.t !== 'gate' || !GATES.includes(n.g)) throw new Error('Unsupported node');
      if (++count > MAX_IMPORT_GATES) throw new Error('TOO_BIG');
      const ins = n.ins.map(walk);
      const id = 'G' + m.nextId++;
      m.gates.push({ id, type: n.g, ins });
      return id;
    }
    m.output = walk(tree);
    return m;
  }

  /* all rows: [{ins:[0,1..], out:0|1|null}] */
  function modelTable(m) {
    const n = m.inputs.length, rows = [];
    for (let i = 0; i < (1 << n); i++) {
      const vals = {}, ins = [];
      m.inputs.forEach((name, k) => { const b = (i >> (n - 1 - k)) & 1; vals[name] = !!b; ins.push(b); });
      const r = evaluate(m, vals);
      rows.push({ ins, out: r.out == null ? null : (r.out ? 1 : 0), vals });
    }
    return rows;
  }

  /* compare the model with the existing solver on every row. evalExisting(vals)->bool */
  function crossCheck(m, evalExisting) {
    const rows = modelTable(m);
    let bad = null;
    rows.forEach((r) => { if (!bad && (r.out === 1) !== !!evalExisting(r.vals)) bad = r; });
    return { rows: rows.length, ok: !bad, mismatch: bad };
  }

  /* Boolean text of a node, written in the original parser's notation, so the original evaluator can check the drawing */
  function toExpression(m, id, depth) {
    depth = depth || 0;
    if (depth > 40) throw new Error('too deep');
    if (id == null) return '0';
    if (id === 'C0') return '0';
    if (id === 'C1') return '1';
    if (m.inputs.includes(id)) return id;
    const g = findGate(m, id);
    if (!g) return '0';
    const ins = g.ins.map((s) => toExpression(m, s, depth + 1));
    const j = (op) => ins.map((x) => '(' + x + ')').join(op);
    switch (g.type) {
      case 'AND': return '(' + j('.') + ')';
      case 'OR': return '(' + j('+') + ')';
      case 'NOT': return "(" + ins[0] + ")'";
      case 'NAND': return "(" + j('.') + ")'";
      case 'NOR': return "(" + j('+') + ")'";
      case 'XOR': return '(' + j('^') + ')';
      case 'XNOR': return "(" + j('^') + ")'";
      default: throw new Error('Unknown gate');
    }
  }

  function clone(m) { return JSON.parse(JSON.stringify(m)); }

  const API = { GATES, MAX_GATES, MAX_IMPORT_GATES, LETTERS, gateFn, arity, truthTable, INFO, newModel, addGate, connect, setOutput,
    removeGate, setInputCount, wouldCycle, evaluate, levels, layout, fromTree, modelTable, crossCheck, toExpression, usedConsts, isConst, findGate, clone };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.BLA_3D_LOGIC = API;
})(typeof window !== 'undefined' ? window : globalThis);
