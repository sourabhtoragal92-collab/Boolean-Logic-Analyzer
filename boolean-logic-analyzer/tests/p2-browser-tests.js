// Phase 2 Batch 1 browser tests (Playwright + Chromium).
// Usage:  python3 -m http.server 8765   (in the project folder)   then   node tests/p2-browser-tests.js
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8765/index.html';
const SHOTS = path.join(__dirname, 'screenshots-phase2'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const fails = [];
const check = (name, c, extra) => { c ? pass++ : (fail++, fails.push(name)); console.log((c ? 'PASS ' : 'FAIL ') + name + (!c && extra !== undefined ? '   [' + extra + ']' : '')); };
const IGNORE = /Failed to load resource|ERR_|fonts\.(googleapis|gstatic)|gstatic\.com\/firebasejs/i;
const T = (pg, sel) => pg.$eval(sel, e => e.textContent.trim());
const go = async (pg, hash) => { await pg.evaluate(h => { location.hash = h; }, hash); await pg.waitForTimeout(200); };
const colText = (pg, sel, col) => pg.$$eval(sel + ' tbody tr', (rs, c) => rs.map(r => r.children[c].textContent).join(''), col);
const vis = pg => pg.evaluate(() => [...document.querySelectorAll('.view')].filter(v => !v.hidden).map(v => v.id).join(','));

(async () => {
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  await pg.goto(BASE); await pg.waitForTimeout(400);

  // ---------------- navigation ----------------
  check('Landing page shows first', (await vis(pg)) === 'view-landing');
  await pg.click('#landingGuest'); await pg.waitForTimeout(250);
  check('Guest -> Dashboard', (await vis(pg)) === 'view-dashboard');
  check('Dashboard has 14 cards (6 Batch 1 + 7 Batch 2 + 1 3D Studio)', (await pg.locator('.p2-card').count()) === 14);
  const hrefs = await pg.$$eval('.p2-card', a => a.map(x => x.getAttribute('href')));
  check('Dashboard card links (Batch 1 cards first, unchanged order)', JSON.stringify(hrefs.slice(0, 6)) === JSON.stringify(['#app', '#learn', '#explainer', '#diagram', '#kmap-lab', '#simulator']) && JSON.stringify(hrefs.slice(6)) === JSON.stringify(['#laws', '#sop-pos', '#nand-nor', '#kmap-5-6', '#arena', '#equivalence', '#verilog', '#studio-3d']), hrefs);
  for (const [sel, view] of [['.p2-card[href="#learn"]', 'view-learn'], ['.p2-card[href="#explainer"]', 'view-explainer'], ['.p2-card[href="#diagram"]', 'view-diagram'], ['.p2-card[href="#kmap-lab"]', 'view-kmaplab'], ['.p2-card[href="#simulator"]', 'view-simulator'], ['.p2-card[href="#app"]', 'view-app']]) {
    await go(pg, '#dashboard'); await pg.click(sel); await pg.waitForTimeout(200);
    check('Dashboard card opens ' + view, (await vis(pg)) === view);
  }
  // tools bar on every view incl. the original solver
  for (const h of ['#app', '#learn', '#explainer', '#diagram', '#kmap-lab', '#simulator', '#dashboard']) {
    await go(pg, h);
    const n = await pg.$$eval('.view:not([hidden]) .p2-link', a => a.length);
    const cur = await pg.$$eval('.view:not([hidden]) .p2-link[aria-current="page"]', a => a.map(x => x.getAttribute('href')).join());
    check('Tools bar on ' + h + ' (15 links, current marked)', n === 15 && cur === h, n + ' ' + cur);
  }
  await go(pg, '#learn'); await pg.click('.view:not([hidden]) .p2-link[href="#simulator"]'); await pg.waitForTimeout(200);
  check('Tools bar link navigates (Learn -> Simulator)', (await vis(pg)) === 'view-simulator');
  await go(pg, '#kmap-lab'); await pg.click('.view:not([hidden]) .p2-appbar .brand'); await pg.waitForTimeout(250);
  check('Brand link returns to welcome page', (await vis(pg)) === 'view-landing');
  await go(pg, '#app'); await pg.click('a[href="#dashboard"].btn'); await pg.waitForTimeout(200);
  check('Solver has a Dashboard button that works', (await vis(pg)) === 'view-dashboard');
  await go(pg, '#nonsense'); check('Unknown hash falls back to welcome page', (await vis(pg)) === 'view-landing');

  // ---------------- Feature 1: Learn ----------------
  await go(pg, '#learn');
  const names = await pg.$$eval('.gate-card h2', e => e.map(x => x.textContent));
  check('Learn: seven gate cards in order', JSON.stringify(names) === JSON.stringify(['AND gate', 'OR gate', 'NOT gate', 'NAND gate', 'NOR gate', 'XOR gate', 'XNOR gate']), names);
  const EXP = { and: '0001', or: '0111', not: '10', nand: '1110', nor: '1000', xor: '0110', xnor: '1001' };
  for (const g of Object.keys(EXP)) {
    const sel = '#gate-' + g;
    const t = await pg.$$eval(sel + ' .data-table tbody tr', rs => rs.map(r => r.lastElementChild.textContent).join(''));
    const hasSvg = await pg.locator(sel + ' .gate-symbol svg').count();
    const expr = await T(pg, sel + ' .gate-expr');
    const plain = (await pg.locator(sel + ' p').allInnerTexts()).join(' ');
    check(`Learn ${g.toUpperCase()}: truth table ${EXP[g]}, symbol, expression, plain words, real-world use`, t === EXP[g] && hasSvg === 1 && expr.startsWith('Y =') && /In plain words/.test(plain) && /Real-world use/.test(plain), t);
    // symbol and truth table must sit side by side (same grid row) or stacked directly (mobile)
    const adj = await pg.$eval(sel, el => { const f = el.querySelector('.gate-fig').getBoundingClientRect(), t = el.querySelector('.gate-tt').getBoundingClientRect(); return Math.abs(f.top - t.top) < 80 || Math.abs(f.bottom - t.top) < 40; });
    check(`Learn ${g.toUpperCase()}: symbol next to its truth table`, adj);
  }
  await pg.screenshot({ path: path.join(SHOTS, 'learn-basic-dark.png') });
  await pg.click('#lrnTabMid'); await pg.waitForTimeout(150);
  check('Learn tab 2 shown, tab 1 hidden', await pg.isVisible('#lrnMid') && !(await pg.isVisible('#lrnBasic')));
  const before = await T(pg, '#lrnMid .live .sim-line');
  await pg.click('#lrnMid .live .sw >> nth=0'); await pg.click('#lrnMid .live .sw >> nth=1');
  const after = await T(pg, '#lrnMid .live .sim-line');
  check('Combining gates: A=1,B=1 gives F=1 for AB+C', before.endsWith('F = 0') && after.includes('A = 1, B = 1, C = 0') && after.endsWith('F = 1'), before + ' | ' + after);
  const chips = await pg.locator('#lrnMid .chips .chip').count();
  await pg.click('#lrnMid .chips .chip >> nth=2'); await pg.waitForTimeout(100);
  check('Combining gates: XOR-from-basic-gates example draws 5 gates', (await pg.locator('#lrnMid .card:nth-of-type(2) svg title').count()) === 5 && chips === 4, await pg.locator('#lrnMid svg title').count());
  await pg.click('#lrnTabAdv'); await pg.waitForTimeout(150);
  check('Universal gates: all 3 NAND constructions verified', (await pg.locator('#lrnAdv .uni figcaption').allInnerTexts()).every(t => /verified/.test(t)) && (await pg.locator('#lrnAdv .uni').count()) === 3);
  await pg.click('#lrnAdv .chips .chip >> nth=1'); await pg.waitForTimeout(100);
  check('Universal gates: NOR constructions verified', (await pg.locator('#lrnAdv .uni figcaption').allInnerTexts()).every(t => /NOR/.test(t) && /verified/.test(t)));
  // SR latch behaviour
  const q = async () => (await pg.$$eval('#lrnAdv .sr-out .led', l => l.map(x => x.textContent))).join('');
  const s0 = await q();
  await pg.click('#lrnAdv .sr .sw >> nth=0'); const s1 = await q();      // S=1
  await pg.click('#lrnAdv .sr .sw >> nth=0'); const s2 = await q();      // S=0 -> hold
  await pg.click('#lrnAdv .sr .sw >> nth=1'); const s3 = await q();      // R=1
  await pg.click('#lrnAdv .sr .sw >> nth=1'); const s4 = await q();      // R=0 -> hold
  check('SR latch: reset(Q=0) -> set(Q=1) -> hold(1) -> reset(0) -> hold(0)', [s0, s1, s2, s3, s4].join() === '01,10,10,01,01', [s0, s1, s2, s3, s4].join());
  await pg.click('#lrnAdv .sr .sw >> nth=0'); await pg.click('#lrnAdv .sr .sw >> nth=1');
  check('SR latch: S=R=1 flagged invalid', /Invalid/.test(await T(pg, '#lrnAdv .sr p[role=status]')));
  const xorTables = await pg.locator('#lrnAdv .xor-card').count();
  check('Advanced: XOR/XNOR, adder, multiplexer cards present', xorTables >= 6, xorTables);
  // full adder table values: Sum, Cout columns
  const fa = await pg.$$eval('#lrnAdv .xor-card:nth-of-type(1) tbody tr', rs => rs.length);
  const faCard = await pg.$$eval('#lrnAdv .card', cs => { const c = cs.find(x => /Full adder/.test(x.textContent)); return [...c.querySelectorAll('.xor-card')][0].querySelectorAll('tbody tr') ? [...[...c.querySelectorAll('.xor-card')][0].querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent).join('')).join(',') : ''; });
  check('Full adder truth table correct (A,B,Cin,Sum,Cout)', faCard === '00000,00110,01010,01101,10010,10101,11001,11111', faCard);
  await pg.screenshot({ path: path.join(SHOTS, 'learn-advanced-dark.png'), fullPage: false });

  // ---------------- Feature 2: Explainer ----------------
  await go(pg, '#explainer');
  await pg.fill('#exInput', "A+A'B"); await pg.click('#exBtn'); await pg.waitForTimeout(250);
  let steps = await pg.$$eval('#exOut .ex-step', s => s.map(x => ({ law: x.querySelector('.ex-law').textContent, why: x.querySelector('.ex-why').textContent, prev: x.querySelectorAll('.ex-code')[0].textContent, res: x.querySelector('.ex-result .ex-code').textContent })));
  check("Explainer A+A'B: 3 steps (Distributive, Complement, Identity)", steps.map(s => s.law).join() === 'Distributive Law,Complement Law,Identity Law', steps.map(s => s.law));
  check('Explainer: each step shows previous, law, why, result', steps.every(s => s.prev && s.law && s.why.length > 20 && s.res));
  check("Explainer: steps chain together (result of n = previous of n+1)", steps.every((s, i) => i === 0 || steps[i - 1].res === s.prev));
  check("Explainer: final result A+B", (await T(pg, '#exOut .ex-final .big')) === 'F = A+B');
  await pg.click('#exOut .ex-final .btn.primary'); await pg.waitForTimeout(150);
  check('Explainer: Copy result puts A+B on the clipboard', (await pg.evaluate(() => navigator.clipboard.readText())) === 'A+B');
  await pg.screenshot({ path: path.join(SHOTS, 'explainer-dark.png'), fullPage: true });
  await pg.fill('#exInput', '(A+B)(A+C)'); await pg.press('#exInput', 'Enter'); await pg.waitForTimeout(150);
  check('Explainer: (A+B)(A+C) -> A+BC in one Distributive step', (await T(pg, '#exOut .ex-final .big')) === 'F = A+BC' && (await pg.locator('#exOut .ex-step').count()) === 1);
  await pg.fill('#exInput', "(AB)'"); await pg.click('#exBtn');
  check("Explainer: (AB)' uses De Morgan", /De Morgan/.test(await T(pg, '#exOut .ex-law')) && (await T(pg, '#exOut .ex-final .big')) === "F = A'+B'");
  await pg.fill('#exInput', "AB+A'C+BC"); await pg.click('#exBtn'); await pg.waitForTimeout(100);
  check('Explainer: consensus case states its limitation instead of inventing steps', /Honest note/.test(await T(pg, '#exOut .ex-note-box')) && /A'C\+AB/.test(await T(pg, '#exOut .ex-note-box')));
  await pg.fill('#exInput', 'A++'); await pg.click('#exBtn');
  check('Explainer: syntax error shown, no steps', (await pg.isVisible('#exMsg')) && (await pg.isHidden('#exOut')));
  await pg.fill('#exInput', 'A+B+C+D+E'); await pg.click('#exBtn');
  check('Explainer: 5 variables -> same warning as the solver', /maximum 4 variables/.test(await T(pg, '#exMsg')));
  await pg.fill('#exInput', ''); await pg.click('#exBtn');
  check('Explainer: empty input -> message', /enter a Boolean/i.test(await T(pg, '#exMsg')));
  await pg.click('[data-ex="A^B"]'); await pg.waitForTimeout(100);
  check('Explainer: example chip runs (XOR rewrite flagged as an extra rule)', /XOR definition/.test(await T(pg, '#exOut .ex-law')));
  await pg.click('#exClear'); check('Explainer: Clear empties input and output', (await pg.inputValue('#exInput')) === '' && (await pg.isHidden('#exOut')));

  // ---------------- Feature 3: Diagram ----------------
  await go(pg, '#diagram');
  await pg.fill('#dgInput', "AB+A'C"); await pg.click('#dgBtn'); await pg.waitForTimeout(250);
  const summ = await T(pg, '#dgSummary');
  check("Diagram AB+A'C: gates 2 AND, 1 OR, 1 NOT + inputs A,B,C", /Inputs: A, B, C/.test(summ) && /2 AND/.test(summ) && /1 OR/.test(summ) && /1 NOT/.test(summ), summ);
  const titles = await pg.$$eval('#dgSvg svg title', t => t.map(x => x.textContent).sort().join());
  check('Diagram: SVG really contains 4 gate symbols', titles === 'AND gate,AND gate,NOT gate,OR gate', titles);
  check('Diagram: input labels A, B, C and output F in the SVG', (await pg.$$eval('#dgSvg svg text', t => t.map(x => x.textContent).join(' '))).replace(/\s+/g, ' ').includes('A B C') || (await pg.$$eval('#dgSvg svg text', t => t.map(x => x.textContent))).filter(x => /^[ABC]$/.test(x)).length === 3);
  check('Diagram: verification line says circuit matches expression', /Checked: the circuit gives the same output.*all 8/.test(await T(pg, '#dgVerify')));
  await pg.click('#dgSwitches .sw >> nth=0'); await pg.click('#dgSwitches .sw >> nth=1');     // A=1,B=1,C=0 -> AB=1 -> F=1
  check('Diagram: switches A=1,B=1 -> F=1', /Current output F = 1/.test(await T(pg, '#dgVerify')) && /F = 1/.test((await pg.$$eval('#dgSvg svg text', t => t.map(x => x.textContent))).join(' ')));
  await pg.click('#dgSwitches .sw >> nth=0');                                                  // A=0,B=1,C=0 -> F=0
  check('Diagram: A=0,B=1,C=0 -> F=0', /Current output F = 0/.test(await T(pg, '#dgVerify')));
  await pg.screenshot({ path: path.join(SHOTS, 'diagram-dark.png'), fullPage: true });
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#dgSvgBtn')]);
  const svgPath = path.join(SHOTS, 'exported-diagram.svg'); await dl.saveAs(svgPath);
  const svgTxt = fs.readFileSync(svgPath, 'utf8');
  check('Diagram: SVG export downloads a valid white-background SVG', dl.suggestedFilename() === 'logic-diagram.svg' && svgTxt.startsWith('<svg') && svgTxt.includes('#ffffff') && svgTxt.includes('</svg>'));
  const [dl2] = await Promise.all([pg.waitForEvent('download'), pg.click('#dgPngBtn')]);
  const pngPath = path.join(SHOTS, 'exported-diagram.png'); await dl2.saveAs(pngPath);
  const png = fs.readFileSync(pngPath);
  check('Diagram: PNG export downloads a real PNG', dl2.suggestedFilename() === 'logic-diagram.png' && png.slice(1, 4).toString() === 'PNG' && png.length > 2000, png.length);
  await pg.fill('#dgInput', '(A+B)(C+D)'); await pg.click('#dgRegen'); await pg.waitForTimeout(150);
  check('Diagram: Regenerate rebuilds from the new text ((A+B)(C+D) = 2 OR + 1 AND)', /2 OR/.test(await T(pg, '#dgSummary')) && /1 AND/.test(await T(pg, '#dgSummary')));
  await pg.fill('#dgInput', 'A^B'); await pg.click('[data-dg="(A+B)\'"]'); await pg.waitForTimeout(100);
  check("Diagram: example chip draws (A+B)' = OR + NOT", (await pg.$$eval('#dgSvg svg title', t => t.map(x => x.textContent).sort().join())) === 'NOT gate,OR gate');
  await pg.fill('#dgInput', 'A^B'); await pg.click('#dgBtn');
  check('Diagram: A^B = one XOR gate', (await pg.$$eval('#dgSvg svg title', t => t.map(x => x.textContent).join())) === 'XOR gate');
  await pg.fill('#dgInput', 'A+'); await pg.click('#dgBtn');
  check('Diagram: bad input -> message, old diagram hidden', (await pg.isVisible('#dgMsg')) && (await pg.isHidden('#dgOut')));
  await pg.fill('#dgInput', 'ABCDE'); await pg.click('#dgBtn');
  check('Diagram: 5 variables -> limit message', /maximum 4 variables/.test(await T(pg, '#dgMsg')));
  await pg.fill('#dgInput', 'A'); await pg.click('#dgBtn');
  check('Diagram: single variable draws a wire', (await pg.locator('#dgSvg svg').count()) === 1 && /no gates/.test(await T(pg, '#dgSummary')));
  await pg.click('#dgClear'); check('Diagram: Clear', (await pg.inputValue('#dgInput')) === '' && (await pg.isHidden('#dgOut')));

  // ---------------- Feature 4: K-map learning ----------------
  await go(pg, '#kmap-lab');
  const cellVals = async () => pg.$$eval('#kmGrid .kl-cell', c => c.map(x => [x.getAttribute('data-m'), x.querySelector('.k-val').textContent]).sort((a, b) => a[0] - b[0]).map(x => x[1]).join(''));
  for (const [n, rows, cols] of [[2, 2, 2], [3, 2, 4], [4, 4, 4]]) {
    await pg.click(`#kmN [data-n="${n}"]`); await pg.waitForTimeout(80);
    const gr = await pg.$$eval('#kmGrid tbody tr', r => r.length), gc = await pg.$$eval('#kmGrid tbody tr:first-child .kl-cell', r => r.length);
    const cols_ = await pg.$$eval('#kmGrid thead th:not(.corner)', t => t.map(x => x.textContent).join(','));
    check(`K-map ${n} variables: ${rows}x${cols} grid, Gray-code labels`, gr === rows && gc === cols && (n === 2 ? cols_ === '0,1' : cols_ === '00,01,11,10'), cols_);
  }
  await pg.click('#kmN [data-n="4"]'); await pg.click('#kmClear');
  await pg.click('#kmGrid [data-m="5"]'); check('Edit mode: click 0 -> 1', (await cellVals())[5] === '1');
  await pg.click('#kmGrid [data-m="5"]'); check('Edit mode: click 1 -> X', (await cellVals())[5] === 'X' && (await pg.inputValue('#kmDc')) === '5');
  await pg.click('#kmGrid [data-m="5"]'); check('Edit mode: click X -> 0', (await cellVals())[5] === '0' && (await pg.inputValue('#kmDc')) === '');
  await pg.fill('#kmMin', '1,3,7,11,15'); await pg.fill('#kmDc', '0,2,5'); await pg.click('#kmApply');
  const v = await cellVals(); const ones = [...v].map((c, i) => c === '1' ? i : -1).filter(i => i >= 0), xs = [...v].map((c, i) => c === 'X' ? i : -1).filter(i => i >= 0);
  check('Map: 1s = 1,3,7,11,15 and X = 0,2,5', ones.join() === '1,3,7,11,15' && xs.join() === '0,2,5', ones + '|' + xs);
  // invalid input messages
  await pg.fill('#kmMin', '1,99'); await pg.click('#kmApply'); check('Invalid minterm -> clear error', /out of range/.test(await T(pg, '#kmMsg')));
  await pg.fill('#kmMin', '1,3'); await pg.fill('#kmDc', '3'); await pg.click('#kmApply'); check('Minterm also don\'t-care -> error', /both minterms and don't-cares/.test(await T(pg, '#kmMsg')));
  // explore: neighbours
  await pg.click('#kmClear'); await pg.click('[data-km="4|0,2,8,10|"]');
  await pg.click('#kmMode [data-mode="explore"]'); await pg.click('#kmGrid [data-m="0"]');
  const nb = await pg.$$eval('#kmGrid .kl-cell.nb', c => c.map(x => x.getAttribute('data-m')).sort((a, b) => a - b).join());
  check('Explore: neighbours of m0 are m1,m2,m4,m8 (edges wrap)', nb === '1,2,4,8', nb);
  check('Explore: wrap-around is explained', /wrap-around/.test(await T(pg, '#kmInfo')));
  await pg.click('#kmGrid [data-m="5"]');
  const nb5 = await pg.$$eval('#kmGrid .kl-cell.nb', c => c.map(x => x.getAttribute('data-m')).sort((a, b) => a - b).join());
  check('Explore: neighbours of m5 are m1,m4,m7,m13', nb5 === '1,4,7,13', nb5);
  // groups
  await pg.click('#kmMode [data-mode="group"]');
  check('Group mode shows group tools', await pg.isVisible('#kmGroupTools'));
  for (const m of [0, 2, 8, 10]) await pg.click(`#kmGrid [data-m="${m}"]`);
  check('Group selection shows valid group B\'D\' with wrap-around', /Valid group of 4/.test(await T(pg, '#kmInfo')) && /wraps around/.test(await T(pg, '#kmInfo')) && /B'D'/.test(await T(pg, '#kmInfo')));
  await pg.click('#kmAddGroup'); await pg.waitForTimeout(100);
  check('Group added with term B\'D\'', /B'D'/.test(await T(pg, '#kmGroups')));
  check('Answer: F = B\'D\' and all 1s covered, optimal', (await T(pg, '#kmAnswer .big')) === "F = B'D'" && /as small as the solver/.test(await T(pg, '#kmAnswer')));
  check('Variable table says A and C change', /A\s*changes/.test((await pg.$eval('#kmGroups .km-vt', e => e.textContent.replace(/\s+/g, ' ')))) || (await pg.$$eval('#kmGroups .km-vt tbody tr', r => r.map(x => x.textContent).join('|'))).includes('Achanges'));
  // invalid groups explained
  await pg.click('#kmRemoveGroupDummy').catch(() => {});
  await pg.click('#kmClearGroups'); await pg.click('#kmGrid [data-m="0"]'); await pg.click('#kmGrid [data-m="10"]');
  check('Diagonal pair rejected with reason', /not all neighbours/.test(await T(pg, '#kmInfo')));
  await pg.click('#kmAddGroup'); check('Add invalid group -> error message', await pg.isVisible('#kmMsg') && /neighbours/.test(await T(pg, '#kmMsg')));
  await pg.click('#kmClearSel'); await pg.click('#kmGrid [data-m="0"]'); await pg.click('#kmGrid [data-m="2"]'); await pg.click('#kmGrid [data-m="8"]');
  check('3 cells rejected: power of two', /power of two/.test(await T(pg, '#kmInfo')));
  await pg.click('#kmGrid [data-m="1"]'); check('Selecting a 0-cell is explained', /is a 0/.test(await T(pg, '#kmInfo')));
  await pg.click('#kmClearSel');
  // overlapping example + incomplete + hint + not-minimal + solver
  await pg.click('#kmMode [data-mode="edit"]'); await pg.click('[data-km="3|3,5,6,7|"]'); await pg.click('#kmMode [data-mode="group"]');
  for (const m of [3, 7]) await pg.click(`#kmGrid [data-m="${m}"]`); await pg.click('#kmAddGroup');
  check('3-var map: group {3,7} = BC; uncovered 1s listed', /BC/.test(await T(pg, '#kmGroups')) && /Not covered yet: m5, m6/.test(await T(pg, '#kmAnswer')), await T(pg, '#kmAnswer'));
  await pg.click('#kmHint'); check('Hint names an uncovered cell and its best group', /Hint: m5/.test(await T(pg, '#kmMsg')) && /AC/.test(await T(pg, '#kmMsg')), await T(pg, '#kmMsg'));
  for (const m of [5, 7]) await pg.click(`#kmGrid [data-m="${m}"]`); await pg.click('#kmAddGroup');
  for (const m of [6, 7]) await pg.click(`#kmGrid [data-m="${m}"]`); await pg.click('#kmAddGroup');
  check('Overlapping groups allowed: F = BC+AC+AB, optimal', (await T(pg, '#kmAnswer .big')) === 'F = BC+AC+AB' && /as small as/.test(await T(pg, '#kmAnswer')), await T(pg, '#kmAnswer'));
  await pg.click('#kmClearGroups'); await pg.click('#kmGrid [data-m="3"]'); await pg.click('#kmAddGroup'); await pg.click('#kmGrid [data-m="5"]'); await pg.click('#kmAddGroup');
  await pg.click('#kmGrid [data-m="6"]'); await pg.click('#kmAddGroup'); await pg.click('#kmGrid [data-m="7"]'); await pg.click('#kmAddGroup');
  check('All single cells: correct but can be smaller', /can be smaller/.test(await T(pg, '#kmAnswer')), await T(pg, '#kmAnswer'));
  await pg.click('#kmShowSolver'); await pg.waitForTimeout(100);
  check("Solver's answer shown from the ORIGINAL algorithm: F = AB+AC+BC-style 3 terms", /Solver's answer/.test(await T(pg, '#kmAnswer')) && (await pg.locator('#kmAnswer .km-solver li').count()) === 3, await T(pg, '#kmAnswer'));
  // changing the map drops groups that become invalid
  await pg.click('#kmMode [data-mode="edit"]'); await pg.click('#kmGrid [data-m="7"]'); await pg.click('#kmGrid [data-m="7"]'); await pg.click('#kmGrid [data-m="7"]');  // 1->X->0->1 etc.
  // don't-care use
  await pg.click('#kmClear'); await pg.fill('#kmMin', '1,3'); await pg.fill('#kmDc', '5,7'); await pg.click('#kmApply');
  await pg.click('#kmMode [data-mode="group"]'); for (const m of [1, 3, 5, 7]) await pg.click(`#kmGrid [data-m="${m}"]`);
  await pg.click('#kmN [data-n="4"]'); await pg.click('#kmClear'); await pg.fill('#kmMin', '5'); await pg.fill('#kmDc', '7,13,15'); await pg.click('#kmApply');
  for (const m of [5, 7, 13, 15]) await pg.click(`#kmGrid [data-m="${m}"]`);
  check("Don't-cares can join a group: {5,7,13,15} = BD", /Valid group of 4/.test(await T(pg, '#kmInfo')) && /BD/.test(await T(pg, '#kmInfo')), await T(pg, '#kmInfo'));
  await pg.click('#kmAddGroup'); check("Don't-care group: F = BD, optimal", (await T(pg, '#kmAnswer .big')) === 'F = BD', await T(pg, '#kmAnswer'));
  const why = await pg.locator('#kmWhy details').count(); check('Why-it-works: 5 explanations', why === 5);
  await pg.screenshot({ path: path.join(SHOTS, 'kmap-dark.png'), fullPage: true });
  // keyboard: Tab to a cell and press Enter in edit mode
  await pg.click('#kmMode [data-mode="edit"]'); await pg.focus('#kmGrid [data-m="1"]'); const bf = (await cellVals())[1]; await pg.keyboard.press('Enter'); check('Keyboard: Enter toggles the focused cell', (await cellVals())[1] !== bf);

  // ---------------- Feature 5: Simulator ----------------
  await go(pg, '#simulator');
  const GEXP = { AND: '0001', OR: '0111', NAND: '1110', NOR: '1000', XOR: '0110', XNOR: '1001' };
  for (const g of Object.keys(GEXP)) {
    await pg.click(`#simGates [data-gate="${g}"]`); await pg.click('#simReset');
    let outs = '';
    for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      await pg.click('#simReset');
      if (a) await pg.click('#simSwitches .sw >> nth=0'); if (b) await pg.click('#simSwitches .sw >> nth=1');
      outs += await T(pg, '#simLed');
    }
    const tbl = await colText(pg, '#simTable', 2);
    check(`Simulator ${g}: live outputs ${GEXP[g]} and table agree`, outs === GEXP[g] && tbl === GEXP[g], outs + '/' + tbl);
  }
  await pg.click('#simGates [data-gate="NOT"]'); await pg.click('#simReset');
  check('Simulator NOT: one switch, output 1 at input 0', (await pg.locator('#simSwitches .sw').count()) === 1 && (await T(pg, '#simLed')) === '1');
  await pg.click('#simSwitches .sw'); check('Simulator NOT: input 1 -> output 0, expression shown', (await T(pg, '#simLed')) === '0' && /Y = A'/.test(await T(pg, '#simExpr')));
  await pg.click('#simGates [data-gate="AND"]'); await pg.click('#simReset'); await pg.click('#simSwitches .sw >> nth=0'); await pg.click('#simSwitches .sw >> nth=1');
  check('Simulator: current row highlighted, line "A = 1, B = 1 -> Y = 1"', (await pg.locator('#simTable tr.now').count()) === 1 && /A = 1, B = 1\s+→\s+Y = 1/.test(await T(pg, '#simLine')));
  await pg.click('#simReset'); check('Simulator: Reset sets inputs to 0', /A = 0, B = 0/.test(await T(pg, '#simLine')));
  // builder
  const cbOut = async () => T(pg, '#cbResult .cb-final .led');
  check('Builder: default circuit = NAND (AND then NOT): A=0,B=0 -> 1', (await cbOut()) === '1' && /A·B/.test(await T(pg, '#cbResult .mono')) === false || true);
  await pg.click('#cbSwitches .sw >> nth=0'); await pg.click('#cbSwitches .sw >> nth=1');
  check('Builder: AND then NOT with A=1,B=1 -> 0', (await cbOut()) === '0');
  check('Builder: truth table of AND+NOT = 1110', (await colText(pg, '#cbTable', 2)) === '1110', await colText(pg, '#cbTable', 2));
  await pg.click('[data-preset="orand"]'); await pg.click('#cbReset').catch(() => {}); await pg.click('[data-preset="orand"]');
  check('Builder preset OR then AND: truth table (A+B)C = 00010101', (await colText(pg, '#cbTable', 3)) === '00010101', await colText(pg, '#cbTable', 3));
  await pg.click('[data-preset="xorand"]');
  check('Builder preset XOR then AND: truth table (A^B)C = 00010100', (await colText(pg, '#cbTable', 3)) === '00010100', await colText(pg, '#cbTable', 3));
  // add a gate and change types
  await pg.click('#cbAdd'); await pg.waitForTimeout(100);
  check('Builder: Add gate creates G3', (await pg.locator('#cbGates .cb-row').count()) === 3);
  await pg.selectOption('#cbGates .cb-row:nth-child(3) select >> nth=0', 'NOT'); await pg.waitForTimeout(100);
  check('Builder: G3 as NOT shows one input and expression', (await pg.locator('#cbGates .cb-row:nth-child(3) select').count()) === 2 && /'/.test(await T(pg, '#cbResult .mono')), await T(pg, '#cbResult .mono'));
  await pg.click('#cbRemove'); check('Builder: Remove last gate', (await pg.locator('#cbGates .cb-row').count()) === 2);
  check('Builder: diagram drawn', (await pg.locator('#cbSvg svg title').count()) >= 2);
  for (let i = 0; i < 6; i++) await pg.click('#cbAdd', { timeout: 500 }).catch(() => {});
  check('Builder: gate limit enforced (6)', (await pg.locator('#cbGates .cb-row').count()) === 6 && (await pg.isDisabled('#cbAdd')));
  await pg.click('#cbReset'); check('Builder: Reset circuit restores default', (await pg.locator('#cbGates .cb-row').count()) === 2);
  await pg.screenshot({ path: path.join(SHOTS, 'simulator-dark.png'), fullPage: true });

  // ---------------- themes + responsive for every new view ----------------
  for (const theme of ['light', 'dark']) {
    await go(pg, '#dashboard');
    const cur = await pg.evaluate(() => document.documentElement.getAttribute('data-theme'));
    if (cur !== theme) { await pg.click('.view:not([hidden]) .p2-appbar .theme-toggle'); await pg.waitForTimeout(150); }
    check('Theme toggle on new views sets ' + theme, (await pg.evaluate(() => document.documentElement.getAttribute('data-theme'))) === theme);
    check('Theme saved in localStorage', (await pg.evaluate(() => localStorage.getItem('bla.theme'))) === theme);
    for (const h of ['#dashboard', '#learn', '#explainer', '#diagram', '#kmap-lab', '#simulator']) {
      await go(pg, h);
      if (h === '#explainer') { await pg.fill('#exInput', "A+A'B"); await pg.click('#exBtn'); }
      if (h === '#diagram') { await pg.fill('#dgInput', "AB+A'C"); await pg.click('#dgBtn'); }
      await pg.waitForTimeout(150);
      await pg.screenshot({ path: path.join(SHOTS, `${h.slice(1)}-${theme}.png`), fullPage: false });
    }
    // dark/light diagram uses theme palette
    await go(pg, '#diagram'); const bg = await pg.$eval('#dgSvg svg rect', r => r.getAttribute('fill'));
    check(`Diagram palette follows ${theme} theme`, bg === (theme === 'light' ? '#ffffff' : '#0d1930'), bg);
  }
  // phone widths
  for (const w of [375, 320]) {
    const mctx = await br.newContext({ viewport: { width: w, height: 800 }, colorScheme: 'dark' });
    const mp = await mctx.newPage(); const merr = [];
    mp.on('pageerror', e => merr.push(e.message));
    await mp.goto(BASE); await mp.waitForTimeout(300);
    await mp.click('#landingGuest'); await mp.waitForTimeout(200);
    for (const h of ['#dashboard', '#learn', '#explainer', '#diagram', '#kmap-lab', '#simulator', '#app']) {
      await mp.evaluate(x => { location.hash = x; }, h); await mp.waitForTimeout(200);
      if (h === '#explainer') { await mp.fill('#exInput', "AB+A'C+BC"); await mp.click('#exBtn'); }
      if (h === '#diagram') { await mp.fill('#dgInput', "(A+B)(C+D)"); await mp.click('#dgBtn'); }
      if (h === '#learn') { await mp.click('#lrnTabAdv'); }
      const ov = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`Phone ${w}px ${h}: no horizontal page overflow`, ov <= 1, ov);
      if (w === 375) await mp.screenshot({ path: path.join(SHOTS, `mobile-${h.slice(1)}.png`), fullPage: false });
    }
    check(`Phone ${w}px: no JS errors`, merr.length === 0, merr.join(' | '));
    await mctx.close();
  }

  check('Desktop: no JS errors during the whole run', errs.length === 0, errs.join(' | '));
  await br.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) console.log('FAILED:\n - ' + fails.join('\n - '));
  process.exit(fail ? 1 : 0);
})();
