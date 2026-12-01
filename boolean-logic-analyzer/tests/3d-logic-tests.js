// 3D Logic Studio - logic/geometry tests (Node, no browser). Uses the ORIGINAL solver as the reference.
const assert = require('assert'), path = require('path');
const root = path.resolve(__dirname, '..');
const { S, A } = require('./p2-harness.js');
const L = require(path.join(root, '3d-logic.js')), E = require(path.join(root, '3d-engine.js')), G = require(path.join(root, '3d-gates.js'));
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '-', e.message); } };
const eq = (a, b, m) => assert.deepStrictEqual(a, b, m);

console.log('== gate truth tables');
const EXP = { AND: [0,0,0,1], OR: [0,1,1,1], NAND: [1,1,1,0], NOR: [1,0,0,0], XOR: [0,1,1,0], XNOR: [1,0,0,1] };
Object.keys(EXP).forEach((g) => t(g + ' table', () => eq(L.truthTable(g, 2).map((r) => r.out), EXP[g])));
t('NOT table', () => eq(L.truthTable('NOT', 1).map((r) => r.out), [1, 0]));
t('all 7 gates have info', () => L.GATES.forEach((g) => { const i = L.INFO[g]; assert(i.title && i.expr && i.rule && i.plain); }));
t('gateFn agrees with existing GATE_FN (n-ary)', () => L.GATES.forEach((g) => { for (let n = 1; n <= 4; n++) { if (g === 'NOT' && n > 1) continue; for (let i = 0; i < (1 << n); i++) { const ins = []; for (let k = 0; k < n; k++) ins.push(!!((i >> k) & 1)); assert.strictEqual(L.gateFn(g, ins), A.GATE_FN[g](ins), g + n + ':' + i); } } }));

console.log('== model: build, connect, cycle, evaluate');
t('build AND-OR', () => { const m = L.newModel(3); const a = L.addGate(m, 'AND').id, o = L.addGate(m, 'OR').id; L.connect(m, a, 0, 'A'); L.connect(m, a, 1, 'B'); L.connect(m, o, 0, a); L.connect(m, o, 1, 'C'); L.setOutput(m, o);
  eq(L.modelTable(m).map((r) => r.out), [0,1,0,1,0,1,1,1]); });
t('cycle refused', () => { const m = L.newModel(2); const a = L.addGate(m, 'AND').id, b = L.addGate(m, 'OR').id; L.connect(m, b, 0, a); const r = L.connect(m, a, 0, b); assert(!r.ok && /loop|itself/.test(r.error)); assert(!L.connect(m, a, 0, a).ok); });
t('open pins reported and read as 0', () => { const m = L.newModel(2); const a = L.addGate(m, 'OR').id; L.connect(m, a, 0, 'A'); L.setOutput(m, a); const r = L.evaluate(m, { A: false, B: true }); eq(r.open, [{ gate: a, pin: 1 }]); assert.strictEqual(r.out, false); });
t('no output -> null', () => { const m = L.newModel(2); assert.strictEqual(L.evaluate(m, {}).out, null); });
t('gate limit', () => { const m = L.newModel(2); for (let i = 0; i < L.MAX_GATES; i++) assert(L.addGate(m, 'AND').ok); assert(!L.addGate(m, 'AND').ok); });
t('remove gate disconnects users', () => { const m = L.newModel(2); const a = L.addGate(m, 'AND').id, o = L.addGate(m, 'NOT').id; L.connect(m, o, 0, a); L.setOutput(m, o); L.removeGate(m, a); eq(L.findGate(m, o).ins, [null]); });
t('invalid ids refused', () => { const m = L.newModel(2); const a = L.addGate(m, 'AND').id; assert(!L.connect(m, a, 0, 'Q').ok); assert(!L.connect(m, a, 5, 'A').ok); assert(!L.setOutput(m, 'zz').ok); assert(!L.addGate(m, 'FOO').ok); });
t('input count change drops stale wires', () => { const m = L.newModel(4); const a = L.addGate(m, 'AND').id; L.connect(m, a, 0, 'D'); L.setInputCount(m, 2); eq(L.findGate(m, a).ins[0], null); });
t('levels and layout', () => { const m = L.newModel(3); const a = L.addGate(m, 'AND').id, o = L.addGate(m, 'OR').id; L.connect(m, o, 0, a); const lay = L.layout(m); assert.strictEqual(lay.levels[a], 1); assert.strictEqual(lay.levels[o], 2); assert(lay.pos.Y.x > lay.pos[o].x); });

console.log('== expression import vs ORIGINAL solver (every row)');
const EXPRS = ['A+B', 'A.B', "A'", '(A.B)+C', "A'B+AB'", '(A+B)(A+C)', 'A^B', 'A^B^C', "(A.B)'", "((A+B)'+C)'", 'AB+CD', "A'B'C'D'+ABCD", 'A+A', 'A', '1', '0', "A+1", 'A.0', "AB+A'C+BC", '(A+B+C+D)(A\'+B\')', "A'^B", "A(B+C)'"];
EXPRS.forEach((x) => t('import ' + x, () => {
  const c = A.circuitFromExpression(x), m = L.fromTree(c.tree, c.vars);
  const chk = L.crossCheck(m, (vals) => S.evaluate(c.parsed, vals));
  assert(chk.ok, 'mismatch ' + JSON.stringify(chk.mismatch));
  assert.strictEqual(chk.rows, 1 << c.vars.length);
}));
t('random expressions (300) all match solver', () => {
  const rng = E.hex ? (() => { let s = 12345; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })() : Math.random;
  const vs = ['A', 'B', 'C', 'D'];
  const gen = (d) => { if (d === 0 || rng() < 0.25) { const v = vs[Math.floor(rng() * 4)]; return rng() < 0.3 ? v + "'" : v; } const l = gen(d - 1), r = gen(d - 1), op = ['+', '.', '^'][Math.floor(rng() * 3)]; return rng() < 0.2 ? '(' + l + op + r + ")'" : '(' + l + op + r + ')'; };
  let n = 0;
  for (let i = 0; i < 300; i++) { const x = gen(3); let c; try { c = A.circuitFromExpression(x); } catch (e) { continue; } let m; try { m = L.fromTree(c.tree, c.vars); } catch (e) { continue; } assert(L.crossCheck(m, (v) => S.evaluate(c.parsed, v)).ok, x); n++; }
  assert(n > 250, 'only ' + n);
});
t('too-big expression rejected cleanly', () => { const c = A.circuitFromExpression("AB+A'C+BC+CD+AD+A'D'+B'C'+A'B'C'D'+ABCD+A'BCD+AB'CD+ABC'D+ABCD'+A'B'CD+AB'C'D+A'BC'D'"); try { L.fromTree(c.tree, c.vars); } catch (e) { assert.strictEqual(e.message, 'TOO_BIG'); return; } });
t('existing generator rejects 5 variables (message, no crash)', () => { assert.throws(() => A.circuitFromExpression('A+B+C+D+E'), /maximum 4/); });
t('bad syntax throws (UI shows message)', () => { ['A++', '(A+B', '', 'A B C D E F'].forEach((x) => { let m = null; try { A.circuitFromExpression(x); } catch (e) { m = e && e.message; } assert(m && m.length > 3, 'no message for ' + x); }); });
t('model count matches existing gate count', () => { const c = A.circuitFromExpression('(A.B)+C'); assert.strictEqual(L.fromTree(c.tree, c.vars).gates.length, A.countGates(c.tree)); });

console.log('== engine maths');
t('projection centre', () => { const cam = E.makeCamera({ yaw: 0, pitch: 0, dist: 10 }); const p = E.project(cam, [0, 0, 0], 800, 600); assert(Math.abs(p.x - 400) < 1e-6 && Math.abs(p.y - 300) < 1e-6); });
t('nearer is bigger', () => { const cam = E.makeCamera({ yaw: 0, pitch: 0, dist: 10 }); assert(E.project(cam, [1, 0, 3], 800, 600).k > E.project(cam, [1, 0, -3], 800, 600).k); });
t('behind camera clipped', () => { const cam = E.makeCamera({ yaw: 0, pitch: 0, dist: 5 }); assert.strictEqual(E.project(cam, [0, 0, 9], 800, 600), null); });
t('box shows <=3 faces and culls the rest', () => { const cam = E.makeCamera({ dist: 12 }); const faces = E.box(0, 0, 0, 2, 2, 2, { fill: [100, 100, 100] }); assert.strictEqual(faces.length, 6); const p = E.prepare(faces, cam, 600, 400, E.palette(true)); assert(p.cmds.length >= 1 && p.cmds.length <= 3, 'visible ' + p.cmds.length); });
t('rotating 180deg shows the opposite faces', () => { const f = E.box(0, 0, 0, 2, 2, 2, { fill: [1, 1, 1] }); const a = E.prepare(f, E.makeCamera({ yaw: 0, pitch: 0, dist: 12 }), 600, 400, E.palette(true)); const b = E.prepare(f, E.makeCamera({ yaw: Math.PI, pitch: 0, dist: 12 }), 600, 400, E.palette(true)); assert.strictEqual(a.cmds.length, 1); assert.strictEqual(b.cmds.length, 1); });
t('depth sort far-first', () => { const cam = E.makeCamera({ yaw: 0, pitch: 0, dist: 10 }); const p = E.prepare([{ k: 's', c: [0, 0, 3], r: 1, color: [1, 1, 1] }, { k: 's', c: [0, 0, -3], r: 1, color: [1, 1, 1] }], cam, 800, 600, E.palette(true)); assert(p.cmds[0].d > p.cmds[1].d); });
t('hit test picks nearest target', () => { const cam = E.makeCamera({ yaw: 0, pitch: 0, dist: 10 }); const p = E.prepare([{ k: 'h', c: [0, 0, 0], r: 1, id: 'x' }, { k: 'h', c: [3, 0, 0], r: 1, id: 'y' }], cam, 800, 600, E.palette(true)); assert.strictEqual(E.hitTest(p, 400, 300), 'x'); assert.strictEqual(E.hitTest(p, 5, 5), null); });
t('extrude gives caps + sides, ccw-fixed', () => { const o = [[0, 0], [0, 1], [1, 1], [1, 0]]; assert.strictEqual(E.extrude(o, 0, 1, {}).length, 6); });
t('svg output escapes text', () => { const cam = E.makeCamera({}); const pal = E.palette(true); const p = E.prepare([{ k: 't', p: [0, 0, 0], str: '<A&>', size: 1 }], cam, 400, 300, pal); const s = E.toSVG(p, 400, 300, pal); assert(s.includes('&lt;A&amp;&gt;') && !s.includes('<A&>')); });

console.log('== gate scenes (all 7 gates, all input rows)');
L.GATES.forEach((g) => { const n = L.arity(g); for (let i = 0; i < (1 << n); i++) t(g + ' scene row ' + i, () => {
  const ins = []; for (let k = 0; k < n; k++) ins.push(!!((i >> (n - 1 - k)) & 1));
  const sc = G.gateScene(g, ins, E.palette(true), 0.5, true);
  assert(sc.items.length > 30); assert.strictEqual(sc.out, L.gateFn(g, ins));
  const prep = E.prepare(sc.items, E.makeCamera({ dist: E.fitDistance(E.makeCamera({}), sc.radius, 600, 400) }), 600, 400, E.palette(true));
  assert(prep.cmds.length > 20);
  assert(prep.cmds.every((c) => Object.values(c).every((v) => typeof v !== 'number' || isFinite(v))), 'non-finite coordinate');
  const hasGlow = sc.items.some((it) => it.glow); assert.strictEqual(hasGlow, !!sc.out || ins.some(Boolean));
}); } );
t('HIGH and LOW look different', () => { const a = G.gateScene('AND', [true, true], E.palette(true), 0, false), b = G.gateScene('AND', [false, false], E.palette(true), 0, false); assert(JSON.stringify(a.items) !== JSON.stringify(b.items)); });
t('inverting gates have a bubble, others do not', () => { ['NOT', 'NAND', 'NOR', 'XNOR'].forEach((g) => assert(G.shape(g, L.arity(g)).bubble)); ['AND', 'OR', 'XOR'].forEach((g) => assert(!G.shape(g, 2).bubble)); assert(G.shape('XOR', 2).extra && G.shape('XNOR', 2).extra && !G.shape('OR', 2).extra); });
t('pin counts', () => { eq(G.pins('NOT', 1).ins.length, 1); eq(G.pins('AND', 4).ins.length, 4); eq(G.pins('OR', 8).ins.length, 8); });
t('circuit scenes (all presets & imports) build and project', () => {
  ['A+B', '(A.B)+C', "A'B+AB'", 'AB+CD', "((A+B)'+C)'", '1', 'A'].forEach((x) => { const c = A.circuitFromExpression(x), m = L.fromTree(c.tree, c.vars); const vals = {}; c.vars.forEach((v) => { vals[v] = true; });
    const r = L.evaluate(m, vals); const sc = G.circuitScene(m, r.nodes, { pal: E.palette(false), t: 1, animate: true, open: r.open });
    const prep = E.prepare(sc.items, E.makeCamera({ dist: 30 }), 600, 400, E.palette(false)); assert(prep.cmds.length > 5, x); assert(isFinite(sc.radius), x); });
});
t('empty model scene builds', () => { const m = L.newModel(2); const r = L.evaluate(m, {}); const sc = G.circuitScene(m, r.nodes, { pal: E.palette(true), t: 0, animate: false, open: [] }); assert(sc.items.length > 5); });


console.log('== polish: camera fit, label order, layout spacing, evaluator expression');
const SIZES = [[1100, 520], [820, 460], [520, 440], [375, 300], [320, 260], [1280, 480]];
const polishScenes = () => {
  const out = [];
  L.GATES.forEach((g) => out.push([g, G.gateScene(g, [true, false], E.palette(true), 0, true)]));
  ['A+B', '(A.B)+C', "A'B+AB'", '(A+B)(A+C)', 'AB+CD', "((A+B)'+C)'", 'A^B^C', "A'B'C'D'+ABCD+AB'C+A'BC'D", 'A', '1'].forEach((x) => {
    const c = A.circuitFromExpression(x), m = L.fromTree(c.tree, c.vars), vals = {}; c.vars.forEach((v) => { vals[v] = true; });
    const r = L.evaluate(m, vals); out.push([x, G.circuitScene(m, r.nodes, { pal: E.palette(true), t: 0.7, animate: true, open: r.open })]);
  });
  return out;
};
t('every scene fits inside the view at the default camera (no cut-off), all sizes', () => {
  polishScenes().forEach(([name, sc]) => SIZES.forEach(([W, H]) => {
    const box = E.sceneBounds(sc.items), cam = E.makeCamera({});
    const fit = E.fitDistanceBox(cam, box, W, H, 0.9); cam.target = fit.center; cam.dist = fit.dist;
    const prep = E.prepare(sc.items, cam, W, H, E.palette(true));
    prep.cmds.filter((c) => !c.grid).forEach((c) => {
      const pts = c.k === 'f' ? c.pts : c.k === 'l' ? [[c.x1, c.y1], [c.x2, c.y2]] : c.k === 's' ? [[c.x - c.r, c.y - c.r], [c.x + c.r, c.y + c.r]] : [[c.x - c.size * c.str.length * 0.3, c.y - c.size / 2], [c.x + c.size * c.str.length * 0.3, c.y + c.size / 2]];
      pts.forEach((p) => { assert(p[0] >= -0.5 && p[0] <= W + 0.5 && p[1] >= -0.5 && p[1] <= H + 0.5, name + ' ' + W + 'x' + H + ' ' + c.k + ' at ' + p.map(Math.round)); });
    });
  }));
});
t('fit also works for the flat (front-on) camera', () => { polishScenes().forEach(([name, sc]) => { const box = E.sceneBounds(sc.items), cam = E.makeCamera({ yaw: 0, pitch: 0 }); const fit = E.fitDistanceBox(cam, box, 400, 300, 0.9); cam.target = fit.center; cam.dist = fit.dist; const prep = E.prepare(sc.items, cam, 400, 300, E.palette(true)); assert(prep.cmds.filter((c) => !c.grid && c.k === 'f').every((c) => c.pts.every((p) => p[0] >= 0 && p[0] <= 400 && p[1] >= 0 && p[1] <= 300)), name); }); });
t('floor grid is excluded from the fit box', () => { const sc = G.gateScene('AND', [true, true], E.palette(true), 0, false), b = E.sceneBounds(sc.items); assert(b.hi[0] < 6 && b.lo[0] > -6 && b.lo[1] > -3.2, JSON.stringify(b)); });
t('labels are drawn after all shapes', () => { polishScenes().forEach(([name, sc]) => { const prep = E.prepare(sc.items, E.makeCamera({ dist: 30 }), 600, 400, E.palette(true)); const firstText = prep.cmds.findIndex((c) => c.k === 't'); assert(firstText > 0 && prep.cmds.slice(firstText).every((c) => c.k === 't'), name); }); });
t('label text never smaller than 11 px or larger than 24 px', () => { polishScenes().forEach(([name, sc]) => [8, 40, 120].forEach((d) => { const prep = E.prepare(sc.items, E.makeCamera({ dist: d, target: [0, 0, 0] }), 600, 400, E.palette(true)); prep.cmds.filter((c) => c.k === 't').forEach((c) => assert(c.size >= 11 && c.size <= 24, name + ' ' + c.size)); })); });
t('gates in one column never overlap (real heights + gap)', () => {
  ['AB+CD', "A'B'C'D'+ABCD+AB'C+A'BC'D", '(A+B)(A+C)(B+C)(A+D)', 'A^B^C^D'].forEach((x) => {
    const c = A.circuitFromExpression(x), m = L.fromTree(c.tree, c.vars), lay = L.layout(m), cols = {};
    m.gates.forEach((g) => { const hgt = g.type === 'NOT' ? 2.4 : (g.ins.length <= 4 ? 3 : 0.8 * g.ins.length + 0.6); (cols[lay.pos[g.id].x] = cols[lay.pos[g.id].x] || []).push({ y: lay.pos[g.id].y, h: hgt, id: g.id }); });
    Object.values(cols).forEach((arr) => { arr.sort((a, b) => b.y - a.y); for (let i = 1; i < arr.length; i++) assert(arr[i - 1].y - arr[i - 1].h / 2 - (arr[i].y + arr[i].h / 2) >= 2.3, x + ' ' + arr[i - 1].id + '/' + arr[i].id); });
    m.inputs.forEach((n, i) => { if (i) assert(lay.pos[m.inputs[i - 1]].y - lay.pos[n].y >= 3.5, 'inputs spaced'); });
  });
});
t('toExpression is read by the ORIGINAL parser/evaluator and matches the model (presets, imports, random)', () => {
  const { B } = require('./b2-harness.js');
  const check = (m) => { if (m.output == null) return; const text = L.toExpression(m, m.output), ast = B.parseText(text); const r = L.crossCheck(m, (v) => B.S.evaluate(ast, v)); assert(r.ok, text); };
  ['A+B', '(A.B)+C', "A'B+AB'", 'A^B^C', "((A+B)'+C)'", 'AB+CD', '1', 'A'].forEach((x) => { const c = A.circuitFromExpression(x); check(L.fromTree(c.tree, c.vars)); });
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 200; i++) { const m = L.newModel(2 + Math.floor(rnd() * 3)); const n = 1 + Math.floor(rnd() * 6); for (let k = 0; k < n; k++) { const ty = L.GATES[Math.floor(rnd() * 7)], id = L.addGate(m, ty).id; const srcs = m.inputs.concat(m.gates.map((g) => g.id).filter((x) => x !== id), ['C0', 'C1', null]); for (let p = 0; p < L.arity(ty); p++) L.connect(m, id, p, srcs[Math.floor(rnd() * srcs.length)]); } L.setOutput(m, m.gates[m.gates.length - 1].id); check(m); }
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
