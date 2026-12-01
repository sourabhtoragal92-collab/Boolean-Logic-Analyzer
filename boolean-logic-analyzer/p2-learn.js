/* ==========================================================================
   p2-learn.js  -  Learn / Explore section (UI)
   All truth tables and circuit diagrams on this page are computed by BLA2
   (gate functions and the circuit renderer), not typed in by hand.
   ========================================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const P2 = window.BLA_P2, h = P2.h, B = () => window.BLA2;
  if (!$('lrnBasic')) return;

  const GATE_INFO = [
    { g: 'AND', expr: 'Y = A · B', plain: 'The output is 1 only when every input is 1. Picture two switches in a row (in series): the lamp lights only if both are closed.',
      use: 'Safety interlock: a machine starts only when the guard is closed AND the start button is pressed.' },
    { g: 'OR', expr: 'Y = A + B', plain: 'The output is 1 when at least one input is 1. Picture two switches side by side (in parallel): closing either one lights the lamp.',
      use: 'House alarm: the siren sounds if the door sensor OR the window sensor is triggered.' },
    { g: 'NOT', expr: "Y = A'", plain: 'The inverter. It has one input and flips it: 0 becomes 1 and 1 becomes 0. The small circle on the symbol means "inverted".',
      use: 'Night light: the lamp should be ON when the light sensor says it is NOT bright.' },
    { g: 'NAND', expr: "Y = (A · B)'", plain: 'AND followed by NOT. The output is 0 only when every input is 1, and 1 in all other cases.',
      use: 'Used everywhere inside chips (for example flash memory and CMOS logic) because it is cheap to build and can make any other gate.' },
    { g: 'NOR', expr: "Y = (A + B)'", plain: 'OR followed by NOT. The output is 1 only when every input is 0.',
      use: 'The Apollo Guidance Computer was built almost entirely from NOR gates. Also handy for "nothing is active" checks.' },
    { g: 'XOR', expr: "Y = A ⊕ B = A'B + AB'", plain: 'Exclusive OR. The output is 1 when the inputs are different (exactly one input is 1).',
      use: 'Adders (the sum bit), parity checks, and a staircase light where flipping either switch toggles the lamp.' },
    { g: 'XNOR', expr: "Y = (A ⊕ B)'", plain: 'Exclusive NOR. The output is 1 when the inputs are the same.',
      use: 'Equality comparator: it outputs 1 when two bits match, the building block of "are these two numbers equal?".' },
  ];

  const rerender = [];
  const reg = (fn) => { rerender.push(fn); fn(); };
  P2.onTheme(() => rerender.forEach((f) => f()));

  function tableOf(headers, rows, outCols) {
    outCols = outCols || [headers.length - 1];
    return h('table', { class: 'data-table' },
      h('thead', null, h('tr', null, ...headers.map((x, i) => h('th', { class: outCols.includes(i) ? 'out' : '' }, x)))),
      h('tbody', null, ...rows.map((r) => h('tr', { class: outCols.some((i) => r[i] === 1 || r[i] === '1') ? 'one' : '' }, ...r.map((c, i) => h('td', { class: outCols.includes(i) ? 'out' : '' }, String(c)))))));
  }
  const bits = (n) => { const out = []; for (let m = 0; m < (1 << n); m++) out.push(Array.from({ length: n }, (_, k) => (m >> (n - 1 - k)) & 1)); return out; };

  /* --------------------------------- Basic --------------------------------- */
  function buildBasic() {
    const root = $('lrnBasic');
    root.appendChild(h('p', { class: 'p2-intro' }, 'A logic gate takes one or more inputs, each 0 or 1, and produces one output. Here are the seven basic gates. In every card the symbol sits next to its truth table, so you can see which pattern of inputs makes the output 1.'));
    GATE_INFO.forEach((info) => {
      const rows = B().gateTable(info.g).map((r) => r.ins.concat([r.out]));
      const ns = info.g === 'NOT' ? ['A'] : ['A', 'B'];
      const symbol = h('div', { class: 'gate-symbol' });
      reg(() => { symbol.innerHTML = B().gateSymbolSVG(info.g, P2.pal(), 1.25); });
      const card = h('article', { class: 'card gate-card', id: 'gate-' + info.g.toLowerCase() },
        h('header', { class: 'gate-head' }, h('h2', null, info.g + ' gate'), h('code', { class: 'gate-expr' }, info.expr)),
        h('div', { class: 'gate-body' },
          h('div', { class: 'gate-fig' }, symbol, h('p', { class: 'gate-cap' }, info.g + ' symbol')),
          h('div', { class: 'gate-tt' }, h('div', { class: 'scroll' }, tableOf(ns.concat(['Y']), rows)))),
        h('p', null, h('strong', null, 'In plain words: '), info.plain),
        h('p', null, h('strong', null, 'Real-world use: '), info.use),
        h('div', { class: 'p2-actions' },
          h('button', { type: 'button', class: 'btn small', onclick: () => { P2.go('#simulator'); setTimeout(() => P2.openSim && P2.openSim(info.g), 0); } }, 'Try it in the simulator')));
      root.appendChild(card);
    });
  }

  /* ------------------- reusable "live circuit" widget -------------------- */
  function liveCircuit(expr, opts) {
    opts = opts || {};
    const c = B().circuitFromExpression(expr);
    const lay = B().layoutCircuit(c.tree);
    const env = {}; c.vars.forEach((v) => { env[v] = false; });
    const svgBox = h('div', { class: 'dg-svg scroll', tabindex: '0', 'aria-label': 'Circuit for ' + c.text });
    const sw = h('div', { class: 'sw-row', role: 'group', 'aria-label': 'Inputs' });
    const out = h('p', { class: 'mono sim-line', 'aria-live': 'polite' });
    function draw() {
      svgBox.innerHTML = B().renderCircuitSVG(lay, P2.pal(), env, { aria: 'Circuit for ' + c.text });
      sw.replaceChildren();
      c.vars.forEach((v) => {
        const b = h('button', { type: 'button', class: 'sw' + (env[v] ? ' on' : ''), role: 'switch', 'aria-checked': env[v] ? 'true' : 'false', 'aria-label': 'Input ' + v },
          h('span', { class: 'sw-name' }, v), h('span', { class: 'sw-val' }, env[v] ? '1' : '0'));
        b.addEventListener('click', () => { env[v] = !env[v]; draw(); });
        sw.appendChild(b);
      });
      out.textContent = c.vars.map((v) => v + ' = ' + (env[v] ? 1 : 0)).join(', ') + '   →   F = ' + (B().evalCircuit(c.tree, env) ? 1 : 0);
    }
    reg(draw);
    const wrap = h('div', { class: 'live' }, h('code', { class: 'gate-expr' }, 'F = ' + c.text), sw, svgBox, out);
    if (opts.steps !== false) {
      // evaluate inner-to-outer: one line per gate, computed from the tree
      const list = h('ol', { class: 'inner-out' });
      (function walk(t) {
        if (t.t !== 'gate') return;
        t.ins.forEach(walk);
        const txt = (x) => (x.t === 'var' ? x.n : x.t === 'const' ? String(+x.v) : '(' + sub(x) + ')');
        list.appendChild(h('li', null, h('code', null, sub(t)), ' — ' + t.g + ' gate' + (t.ins.some((x) => x.t === 'gate') ? ' (uses the output of an earlier gate)' : '')));
        function sub(n) {
          if (n.t === 'var') return n.n;
          if (n.t === 'const') return String(+n.v);
          const parts = n.ins.map(txt);
          const m = { AND: parts.join('·'), OR: parts.join(' + '), NOT: parts[0] + "'", NAND: "(" + parts.join('·') + ")'", NOR: '(' + parts.join(' + ') + ")'", XOR: parts.join(' ⊕ '), XNOR: '(' + parts.join(' ⊕ ') + ")'" };
          return m[n.g];
        }
      })(c.tree);
      wrap.append(h('p', { class: 'hint' }, 'Gates in the order they are calculated (inner to outer):'), list);
    }
    const acts = h('div', { class: 'p2-actions' },
      h('button', { type: 'button', class: 'btn small', onclick: () => { P2.go('#diagram'); setTimeout(() => P2.openDiagram && P2.openDiagram(expr), 0); } }, 'Open in Diagram Generator'),
      h('button', { type: 'button', class: 'btn small', onclick: () => { P2.go('#explainer'); setTimeout(() => P2.openExplainer && P2.openExplainer(expr), 0); } }, 'Explain simplification'));
    wrap.appendChild(acts);
    return wrap;
  }

  /* ------------------------------ Combining ------------------------------- */
  function buildMid() {
    const root = $('lrnMid');
    root.appendChild(h('p', { class: 'p2-intro' }, 'Real circuits are made by connecting gates: the output of one gate becomes an input of the next. Every Boolean expression describes such a circuit, and every circuit can be written as an expression.'));
    const ex = [
      ['A·B + C', 'AB+C', 'AND, then OR', 'The AND gate makes A·B. Its output is wired into one input of the OR gate, and C goes into the other.'],
      ["(A + B)'·C", "(A+B)'C", 'OR, then NOT, then AND', 'The OR gate feeds a NOT gate (together they act like a NOR). That result is ANDed with C.'],
      ["A·B' + A'·B", "AB'+A'B", 'Building XOR from basic gates', 'Two NOT gates, two AND gates and one OR gate together do exactly what a single XOR gate does.'],
      ["A·B + C'·D", "AB+C'D", 'Two products added together', 'Two separate AND gates work in parallel and their outputs meet in an OR gate. This "sum of products" shape is what the K-map solver produces.'],
    ];
    const tabs = h('div', { class: 'chips' }, h('span', { class: 'chips-label' }, 'Example:'));
    const view = h('div', { class: 'card' });
    function show(i) {
      tabs.querySelectorAll('.chip').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      view.replaceChildren(h('h2', null, ex[i][2]), h('p', null, ex[i][3]), liveCircuit(ex[i][1]));
    }
    ex.forEach((e, i) => tabs.appendChild(h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => show(i) }, e[0])));
    root.append(h('div', { class: 'card' }, h('h2', null, 'Using one gate\'s output as another gate\'s input'), tabs, h('p', { class: 'hint' }, 'Flip the input switches. The wires turn bright when they carry a 1, so you can follow the signal from left to right.')), view);
    show(0);

    root.appendChild(h('div', { class: 'card' },
      h('h2', null, 'How complex expressions are constructed'),
      h('ol', { class: 'p2-steps-text' },
        h('li', null, h('strong', null, 'Start with the order of operations. '), 'NOT is done first, then AND, then XOR, then OR. Brackets override this.'),
        h('li', null, h('strong', null, 'Find the innermost parts. '), 'In ', h('code', null, "AB + C'D"), ' the innermost parts are ', h('code', null, 'AB'), ', ', h('code', null, "C'"), ' and then ', h('code', null, "C'D"), '.'),
        h('li', null, h('strong', null, 'Give each operation a gate. '), 'One AND for AB, one NOT for C′, one AND for C′D, and finally one OR joining the two products.'),
        h('li', null, h('strong', null, 'Connect from the inside out. '), 'Each gate\'s output goes to the input of the gate for the next operation outward, until a single output F remains.')),
      h('p', { class: 'hint' }, 'Going the other way, you read a circuit from the inputs to the output and write down what each gate does. This nesting is exactly what the Diagram Generator automates.')));
  }

  /* ------------------------------- Advanced -------------------------------- */
  function universal(kind) {
    const G = B().G, L = B().Lv, a = L('A'), b = L('B');
    const U = (x, y) => G(kind, y ? [x, y] : [x, x]);
    const d = kind === 'NAND'
      ? [['NOT', U(a), (x) => !x, ['A']], ['AND', U(U(a, b), U(a, b)), (x, y) => x && y, ['A', 'B']], ['OR', U(U(a), U(b)), (x, y) => x || y, ['A', 'B']]]
      : [['NOT', U(a), (x) => !x, ['A']], ['OR', U(U(a, b), U(a, b)), (x, y) => x || y, ['A', 'B']], ['AND', U(U(a), U(b)), (x, y) => x && y, ['A', 'B']]];
    const wrap = h('div', { class: 'uni-grid' });
    d.forEach(([name, tree, f, vs]) => {
      let ok = true;
      for (let m = 0; m < (1 << vs.length); m++) {
        const env = { A: !!((m >> (vs.length - 1)) & 1), B: !!(m & 1) };
        const x = vs.length === 1 ? env.A : env.A, y = env.B;
        if (B().evalCircuit(tree, env) !== !!(vs.length === 1 ? f(x) : f(x, y))) ok = false;
      }
      const box = h('div', { class: 'dg-svg scroll', tabindex: '0' });
      const lay = B().layoutCircuit(tree);
      reg(() => { box.innerHTML = B().renderCircuitSVG(lay, P2.pal(), null, { outLabel: name, aria: name + ' built only from ' + kind + ' gates', labels: false }); });
      wrap.appendChild(h('figure', { class: 'uni' }, h('figcaption', null, h('strong', null, name), ' using only ' + kind + (ok ? '  ✔ verified' : '')), box));
    });
    return wrap;
  }

  function buildAdv() {
    const root = $('lrnAdv');

    // 1. universal gates
    const uniBody = h('div');
    const tabs = h('div', { class: 'chips' }, h('span', { class: 'chips-label' }, 'Build everything from:'));
    ['NAND', 'NOR'].forEach((k, i) => tabs.appendChild(h('button', { type: 'button', class: 'chip', 'aria-pressed': String(i === 0), onclick: (e) => { tabs.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); uniBody.replaceChildren(universal(k)); } }, k + ' only')));
    uniBody.appendChild(universal('NAND'));
    root.appendChild(h('div', { class: 'card' },
      h('h2', null, 'Universal gates: NAND and NOR'),
      h('p', null, 'A gate is called ', h('strong', null, 'universal'), ' if every other gate (and so every circuit) can be built using only that gate. NAND and NOR are universal because each can make NOT, and also AND and OR, which are enough to build any Boolean expression.'),
      h('ul', { class: 'p2-list' },
        h('li', null, h('strong', null, 'NOT from NAND: '), 'tie both inputs together. NAND(A, A) = A′.'),
        h('li', null, h('strong', null, 'AND from NAND: '), 'a NAND followed by a NAND used as an inverter.'),
        h('li', null, h('strong', null, 'OR from NAND: '), 'invert both inputs first, then NAND them (De Morgan: A′·B′ negated is A + B).'),
        h('li', null, 'The same ideas work for NOR with AND and OR swapped.')),
      h('p', null, 'Chip makers like this: one gate type is easy to build in large numbers, and the whole design can be made from it. The diagrams below are drawn by the same engine as the Diagram Generator and each one is checked against its truth table.'),
      tabs, uniBody));

    // 2. XOR / XNOR applications
    const xorTbl = (title, headers, rows, note) => h('div', { class: 'xor-card' }, h('h3', { class: 'p2-h3' }, title), h('div', { class: 'scroll' }, tableOf(headers, rows, [headers.length - 1])), h('p', { class: 'hint' }, note));
    const parityRows = bits(3).map((r) => r.concat([r[0] ^ r[1] ^ r[2]]));
    const halfRows = bits(2).map((r) => [r[0], r[1], r[0] ^ r[1], r[0] & r[1]]);
    const cmpRows = bits(2).map((r) => r.concat([r[0] === r[1] ? 1 : 0]));
    const data = [1, 0, 1, 1], key = [0, 1, 1, 0], enc = data.map((d, i) => d ^ key[i]), dec = enc.map((d, i) => d ^ key[i]);
    root.appendChild(h('div', { class: 'card' },
      h('h2', null, 'XOR and XNOR in practice'),
      h('p', null, 'XOR answers "are these two bits different?". That simple question turns up all over digital design.'),
      h('div', { class: 'xor-grid' },
        xorTbl('Parity bit (error detection)', ['A', 'B', 'C', 'Parity'], parityRows, 'A ⊕ B ⊕ C is 1 when an odd number of inputs are 1. Sending this extra bit lets the receiver notice a single flipped bit.'),
        xorTbl('Half adder (adds two bits)', ['A', 'B', 'Sum', 'Carry'], halfRows, 'Sum = A ⊕ B and Carry = A · B. This is how a computer adds binary numbers.'),
        xorTbl('Equality comparator (XNOR)', ['A', 'B', 'Equal?'], cmpRows, 'XNOR is 1 when the bits match. Comparing every bit pair and ANDing the results tells you whether two numbers are equal.'),
        h('div', { class: 'xor-card' }, h('h3', { class: 'p2-h3' }, 'Simple XOR cipher'),
          h('p', { class: 'mono' }, 'data   ' + data.join(' ')), h('p', { class: 'mono' }, 'key    ' + key.join(' ')), h('p', { class: 'mono' }, 'cipher ' + enc.join(' ') + '   (data ⊕ key)'), h('p', { class: 'mono' }, 'back   ' + dec.join(' ') + '   (cipher ⊕ key)'),
          h('p', { class: 'hint' }, 'XOR-ing with the same key twice gives the original data back, because A ⊕ K ⊕ K = A.'))),
      h('p', null, 'Another trick: A ⊕ 1 = A′ and A ⊕ 0 = A, so an XOR gate can act as a "controlled inverter" that flips a signal only when a control input is 1.')));

    // 3. combinational logic
    const fa = bits(3).map((r) => { const s = r[0] + r[1] + r[2]; return r.concat([s & 1, s >> 1]); });
    const mux = bits(3).map((r) => r.concat([r[0] ? r[2] : r[1]]));   // S, I0, I1 -> Y
    const comb = h('div', { class: 'card' },
      h('h2', null, 'Basic combinational logic'),
      h('p', null, 'In a ', h('strong', null, 'combinational'), ' circuit the output depends only on the inputs right now, with no memory of the past. Everything built from the gates above is combinational.'),
      h('div', { class: 'xor-grid' },
        xorTbl('Full adder (adds A + B + carry-in)', ['A', 'B', 'Cin', 'Sum', 'Cout'], fa, 'Sum = A ⊕ B ⊕ Cin. Cout = AB + Cin(A ⊕ B). Chain full adders to add numbers of any width.'),
        xorTbl('2-to-1 multiplexer (data selector)', ['S', 'I0', 'I1', 'Y'], mux, 'S chooses which input is passed on: Y = S′·I0 + S·I1. A multiplexer is a digital switch.')),
      h('div', { class: 'p2-actions' },
        h('button', { type: 'button', class: 'btn small', onclick: () => { P2.go('#diagram'); setTimeout(() => P2.openDiagram && P2.openDiagram('A^B^C'), 0); } }, 'Draw the full-adder sum'),
        h('button', { type: 'button', class: 'btn small', onclick: () => { P2.go('#diagram'); setTimeout(() => P2.openDiagram && P2.openDiagram("S'A+SB"), 0); } }, 'Draw the multiplexer')));
    root.appendChild(comb);

    // 4. sequential logic: interactive SR latch
    const sr = { s: 0, r: 0, q: 0, qn: 1 };
    const srBox = h('div', { class: 'sr' });
    const srSym = h('div', { class: 'sr-sym' });
    reg(() => { srSym.innerHTML = '<div class="sr-gates">' + B().gateSymbolSVG('NOR', P2.pal(), 0.9) + B().gateSymbolSVG('NOR', P2.pal(), 0.9) + '</div>'; });
    function drawSR() {
      const res = B().srLatch(sr.s, sr.r, sr.q, sr.qn);
      sr.q = res.q; sr.qn = res.qn;
      const state = res.invalid ? 'Invalid input: S and R are both 1, so Q and Q′ are both 0. When both return to 0 the result is unpredictable. Avoid this.'
        : sr.s ? 'Set: S = 1 forces Q to 1.' : sr.r ? 'Reset: R = 1 forces Q to 0.' : 'Hold: S = R = 0, so the latch remembers its last value. This is memory.';
      srBox.replaceChildren(
        h('div', { class: 'sw-row', role: 'group', 'aria-label': 'Latch inputs' },
          ...['s', 'r'].map((k) => h('button', { type: 'button', class: 'sw' + (sr[k] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!sr[k]), 'aria-label': 'Input ' + k.toUpperCase(), onclick: () => { sr[k] = sr[k] ? 0 : 1; drawSR(); } }, h('span', { class: 'sw-name' }, k.toUpperCase()), h('span', { class: 'sw-val' }, String(sr[k]))))),
        h('div', { class: 'sr-out' }, h('span', null, 'Q'), h('span', { class: 'led ' + (sr.q ? 'on' : 'off') }, String(sr.q)), h('span', null, 'Q′'), h('span', { class: 'led ' + (sr.qn ? 'on' : 'off') }, String(sr.qn))),
        h('p', { class: res.invalid ? 'km-no' : 'km-ok', role: 'status' }, state),
        h('p', { class: 'hint' }, 'Try: press S (Q becomes 1), release S (Q stays 1: memory!), then press R (Q becomes 0).'));
    }
    drawSR();
    root.appendChild(h('div', { class: 'card' },
      h('h2', null, 'Introduction to sequential logic'),
      h('p', null, 'A ', h('strong', null, 'sequential'), ' circuit has memory: its output depends on the inputs and also on what happened before. Memory comes from feeding an output back into an input.'),
      h('ul', { class: 'p2-list' },
        h('li', null, h('strong', null, 'Latch: '), 'the simplest memory cell, made from two cross-coupled gates (below).'),
        h('li', null, h('strong', null, 'Flip-flop: '), 'a latch that only changes on a clock edge, so a whole circuit can change in step.'),
        h('li', null, h('strong', null, 'Register: '), 'a row of flip-flops that stores a number (for example one CPU value).'),
        h('li', null, h('strong', null, 'Counter: '), 'flip-flops wired so the stored value goes up by one on every clock pulse.')),
      h('h3', { class: 'p2-h3' }, 'Try it: SR latch built from two NOR gates'),
      h('p', null, 'Each NOR gate\'s output feeds the other gate\'s input: Q = NOR(R, Q′) and Q′ = NOR(S, Q).'),
      srSym, srBox));

    // 5. applications
    const apps = [
      ['Processors', 'The arithmetic unit in a CPU is built from adders (XOR, AND, OR) and multiplexers.'],
      ['Memory', 'Every bit in a register or cache is a latch or flip-flop made of gates.'],
      ['Traffic and elevator control', 'Sensors and timers feed combinational logic that decides which light or door is active.'],
      ['Digital locks', 'A keypad lock compares the typed code with the stored code using XNOR gates and an AND gate.'],
      ['Error detection', 'Parity bits and checksums use XOR gates to catch corrupted data.'],
      ['Home appliances', 'Washing machines and microwaves use logic to combine door, timer and temperature signals safely.'],
    ];
    root.appendChild(h('div', { class: 'card' }, h('h2', null, 'Where digital logic is used'), h('div', { class: 'app-grid' }, ...apps.map((a) => h('div', { class: 'app-item' }, h('strong', null, a[0]), h('p', null, a[1]))))));
  }

  /* ---- tabs ---- */
  function initTabs() {
    const tabs = document.querySelectorAll('.p2-tab');
    function select(level) {
      tabs.forEach((t) => { const on = t.getAttribute('data-level') === level; t.classList.toggle('active', on); t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
      $('lrnBasic').hidden = level !== 'basic'; $('lrnMid').hidden = level !== 'mid'; $('lrnAdv').hidden = level !== 'adv';
    }
    tabs.forEach((t) => {
      t.addEventListener('click', () => select(t.getAttribute('data-level')));
      t.addEventListener('keydown', (e) => {
        const list = [...tabs]; const i = list.indexOf(t);
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = list[(i + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]; n.focus(); n.click(); e.preventDefault(); }
      });
    });
    select('basic');
  }

  buildBasic(); buildMid(); buildAdv(); initTabs();
})();
