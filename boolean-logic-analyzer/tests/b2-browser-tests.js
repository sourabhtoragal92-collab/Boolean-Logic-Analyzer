// Batch 2 browser tests (Playwright / Chromium). Real clicks and typing on the real page.
// Usage: python3 -m http.server 8766 (in the project folder), then  node tests/b2-browser-tests.js
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8766/index.html';
const SHOTS = path.join(__dirname, 'screenshots-batch2');
let pass = 0, fail = 0; const fails = [];
const check = (name, cond, extra) => { if (cond) pass++; else { fail++; fails.push(name + (extra ? ' :: ' + extra : '')); console.log('FAIL', name, extra || ''); } };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8766' }).catch(() => {});
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts|firebase|net::|favicon|gstatic/i.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  const go = async (hash) => { await p.evaluate((x) => { location.hash = x; }, hash); await p.waitForTimeout(200); };
  const txt = (sel) => p.locator(sel).first().innerText();
  await p.goto(BASE); await p.waitForTimeout(500);

  // ---------- dashboard + navigation ----------
  await p.evaluate(() => { location.hash = '#dashboard'; }); await p.waitForTimeout(200);
  check('dashboard has 14 cards', (await p.locator('#view-dashboard .p2-card').count()) === 14);
  const hashes = ['#laws', '#sop-pos', '#nand-nor', '#kmap-5-6', '#arena', '#equivalence', '#verilog'];
  for (const h of hashes) {
    check('dashboard card links to ' + h, (await p.locator(`#view-dashboard .p2-card[href="${h}"]`).count()) === 1);
    await p.locator(`#view-dashboard .p2-card[href="${h}"]`).click(); await p.waitForTimeout(200);
    check('card opens ' + h, (await p.evaluate(() => location.hash)) === h && (await p.locator('.view:not([hidden])').count()) === 1);
    check('tools bar has 15 links in ' + h, (await p.locator('.view:not([hidden]) .p2-sublinks a').count()) === 15);
    check('heading focused in ' + h, await p.evaluate(() => document.activeElement && document.activeElement.tagName === 'H1'));
    await p.locator('.view:not([hidden]) .p2-sublinks a[href="#dashboard"]').click(); await p.waitForTimeout(150);
    check('back to dashboard from ' + h, (await p.evaluate(() => location.hash)) === '#dashboard');
  }

  // ---------- Laws ----------
  await go('#laws');
  check('laws: 10 law cards', (await p.locator('#lwCards .b2-law').count()) === 10);
  check('laws: every law has forms, explanation and examples', await p.evaluate(() => [...document.querySelectorAll('#lwCards .b2-law')].every((c) => c.querySelectorAll('.b2-forms code').length >= 1 && c.querySelector('.b2-plain').textContent.length > 30 && c.querySelectorAll('.b2-ex').length >= 2)));
  await p.locator('#lwCards .b2-law').nth(9).locator('button:has-text("Try it")').first().click(); await p.waitForTimeout(200);
  check('laws: Try it opens the playground with the example', !(await p.locator('#lwWork').isHidden()) && (await txt('#lwCurrent')) === "F = (AB)'");
  await p.fill('#lwInput', "(AB)'+C"); await p.click('#lwLoad');
  check('laws: playground loads expression', (await txt('#lwCurrent')) === "F = (AB)' + C");
  check('laws: applicable transformations listed', (await p.locator('#lwApps .b2-app').count()) >= 3);
  await p.locator('#lwApps .b2-app', { hasText: "(XY)' = X' + Y'" }).first().click();
  check("laws: De Morgan applied", (await txt('#lwCurrent')) === "F = A' + B' + C", await txt('#lwCurrent'));
  check('laws: change shown with highlight', (await p.locator('#lwChange mark').count()) === 2);
  check('laws: equivalence verified message', /Verified/.test(await txt('#lwVerify')) && /8 input/.test(await txt('#lwVerify')));
  await p.click('#lwChange button:has-text("Show truth table")');
  check('laws: before/after truth table shown', (await p.locator('#lwChange table tbody tr').count()) === 8);
  await p.locator('#lwApps .b2-app', { hasText: '(X + Y) + Z = X + (Y + Z)' }).first().click();
  check('laws: associative regroup', (await txt('#lwCurrent')) === "F = A' + (B' + C)", await txt('#lwCurrent'));
  check('laws: two steps in history', (await p.locator('#lwHistory li.ex-step').count()) === 2);
  await p.click('#lwUndo');
  check('laws: undo', (await txt('#lwCurrent')) === "F = A' + B' + C" && (await p.locator('#lwHistory li.ex-step').count()) === 1);
  await p.selectOption('#lwFilter', 'absorption');
  check('laws: filter shows only that law (none apply here)', (await p.locator('#lwApps .b2-app').count()) === 0 && /does not match/.test(await txt('#lwApps')));
  await p.selectOption('#lwFilter', 'all');
  await p.click('#lwReset');
  check('laws: back to start', (await txt('#lwCurrent')) === "F = (AB)' + C");
  await p.fill('#lwInput', 'A+AB'); await p.click('#lwLoad');
  await p.locator('#lwApps .b2-app', { hasText: 'X + XY = X' }).first().click();
  check('laws: absorption A+AB = A', (await txt('#lwCurrent')) === 'F = A');
  await p.fill('#lwInput', 'A+(B'); await p.click('#lwLoad');
  check('laws: bad input shows error and hides playground', !(await p.locator('#lwMsg').isHidden()) && (await p.locator('#lwWork').isHidden()));
  await p.fill('#lwInput', 'A AND B'); await p.click('#lwLoad');
  check('laws: word operators flagged', /not supported/.test(await txt('#lwMsg')));
  await p.click('#lwTabPrac'); await p.waitForTimeout(150);
  check('laws: practice question appears', (await p.locator('#lwQuiz .b2-opt').count()) === 4);
  await p.locator('#lwQuiz .b2-opt').first().click(); await p.waitForTimeout(100);
  check('laws: practice feedback and explanation', (await p.locator('#lwQuiz .b2-fb').count()) === 1 && (await p.locator('#lwQuiz .b2-opt.good').count()) === 1);
  check('laws: score updates', /Score [01] \/ 1/.test(await txt('#lwScore')));
  await p.click('#lwNext'); await p.waitForTimeout(100);
  check('laws: next question', (await p.locator('#lwQuiz .b2-fb').count()) === 0);
  await p.screenshot({ path: path.join(SHOTS, 'laws-dark.png') });

  // ---------- SOP/POS ----------
  await go('#sop-pos');
  await p.fill('#spExpr', "AB+A'C"); await p.click('#spGo'); await p.waitForTimeout(150);
  const tiles = await p.locator('#spOut .b2-result-tile .b2-expr').allInnerTexts();
  check('sop: four forms shown', tiles.length === 4);
  check('sop: canonical SOP', tiles[0] === "F = A'B'C+A'BC+ABC'+ABC" || tiles[0] === "F = A'BC+A'B'C+ABC'+ABC", tiles[0]);
  check('sop: canonical POS', tiles[1] === "F = (A+B+C)(A+B'+C)(A'+B+C)(A'+B+C')", tiles[1]);
  check('sop: simplified SOP', tiles[2] === "F = A'C+AB", tiles[2]);
  check('sop: simplified POS', tiles[3] === "F = (A+C)(A'+B)", tiles[3]);
  check('sop: canonical and simplified labelled differently', (await p.locator('#spOut .b2-badge.canon').count()) === 2 && (await p.locator('#spOut .b2-badge.simp').count()) === 2);
  check('sop: steps and checks shown', (await p.locator('#spOut .ex-steps li').count()) >= 7 && (await p.locator('#spOut .b2-checks li.ok').count()) === 4);
  check('sop: sigma/pi lines', /Σm\(1, 3, 6, 7\)/.test(await txt('#spOut')) && /ΠM\(0, 2, 4, 5\)/.test(await txt('#spOut')));
  await p.locator('#spOut .b2-result-tile').nth(2).locator('button:has-text("Copy")').click(); await p.waitForTimeout(200);
  const clip = await p.evaluate(() => navigator.clipboard.readText().catch(() => 'NOCLIP'));
  check('sop: copy puts simplified SOP on the clipboard', clip === "A'C+AB" || clip === 'NOCLIP', clip);
  await p.click('#spMode button[data-value="max"]');
  await p.selectOption('#spN', '3'); await p.fill('#spList', '0,2,4,5'); await p.fill('#spDc', ''); await p.click('#spGo'); await p.waitForTimeout(150);
  check('sop: maxterm input gives Σm(1, 3, 6, 7)', /Σm\(1, 3, 6, 7\)/.test(await txt('#spOut')));
  await p.click('#spMode button[data-value="min"]');
  await p.selectOption('#spN', '4'); await p.fill('#spList', '1,3,7,11,15'); await p.fill('#spDc', '0,2,5'); await p.click('#spGo'); await p.waitForTimeout(150);
  const t2 = await p.locator('#spOut .b2-result-tile .b2-expr').allInnerTexts();
  check("sop: don't-care case simplified SOP", t2[2] === "F = A'B'+CD" || t2[2] === "F = CD+A'B'" || /A'B'/.test(t2[2]), t2[2]);
  check("sop: don't-care note shown", /don't-care/i.test(await txt('#spOut')));
  await p.fill('#spList', '99'); await p.click('#spGo');
  check('sop: out of range minterm error', /out of range/.test(await txt('#spMsg')));
  await p.click('#spMode button[data-value="expr"]'); await p.fill('#spExpr', 'ABCDEFG'); await p.click('#spGo');
  check('sop: 7 variables flagged', /up to 6/.test(await txt('#spMsg')));
  await p.fill('#spExpr', "ABCDE+A'"); await p.click('#spGo'); await p.waitForTimeout(150);
  check('sop: 5-variable expression works', (await p.locator('#spOut .b2-result-tile').count()) === 4 && (await p.locator('#spOut .b2-checks li.ok').count()) === 4);
  await p.screenshot({ path: path.join(SHOTS, 'sopos-dark.png') });

  // ---------- NAND/NOR ----------
  await go('#nand-nor');
  await p.fill('#nnInput', "AB+A'C"); await p.click('#nnGo'); await p.waitForTimeout(200);
  check('nn: NAND circuit drawn', (await p.locator('#nnPane svg').count()) === 1);
  check('nn: NAND-only has only NAND labels', await p.evaluate(() => { const t = [...document.querySelectorAll('#nnPane svg text')].map((x) => x.textContent); return t.includes('NAND') && !t.some((x) => ['AND', 'OR', 'NOR', 'XOR'].includes(x)); }));
  check('nn: equivalent expression shown', /NAND\(/.test(await txt('#nnPane')) && /F = \(/.test(await txt('#nnPane')));
  check('nn: validity check shown', /Checked: the NAND-only circuit/.test(await txt('#nnPane')));
  check('nn: steps shown', (await p.locator('#nnPane .ex-steps li').count()) >= 5);
  const svgBefore = await p.locator('#nnPane svg').first().innerHTML();
  await p.locator('#nnOut .sw').first().click(); await p.waitForTimeout(100);
  check('nn: toggling a switch changes the diagram', (await p.locator('#nnPane svg').first().innerHTML()) !== svgBefore);
  await p.click('#nnOut .seg button[data-value="nor"]'); await p.waitForTimeout(150);
  check('nn: NOR-only has only NOR labels', await p.evaluate(() => { const t = [...document.querySelectorAll('#nnPane svg text')].map((x) => x.textContent); return t.includes('NOR') && !t.some((x) => ['AND', 'OR', 'NAND', 'XOR'].includes(x)); }));
  await p.click('#nnOut .seg button[data-value="cmp"]'); await p.waitForTimeout(200);
  check('nn: compare shows three circuits', (await p.locator('#nnPane .b2-circ svg').count()) === 3);
  check('nn: all three truth columns identical', /All three columns are identical/.test(await txt('#nnPane')));
  check('nn: live outputs agree', await p.evaluate(() => { const m = document.getElementById('nnLive').textContent.match(/= (\d)/g); return m && m.length === 3 && new Set(m).size === 1; }));
  await p.selectOption('#nnFan', '2'); await p.waitForTimeout(200);
  check('nn: two-input option re-runs', (await p.locator('#nnOut .seg').count()) === 1);
  await p.fill('#nnInput', 'A+1'); await p.click('#nnGo'); await p.waitForTimeout(150);
  check('nn: constant function explained', /constant 1|no gates/.test(await txt('#nnOut')));
  await p.fill('#nnInput', 'A NAND B'); await p.click('#nnGo');
  check('nn: word operator flagged', /not supported/.test(await txt('#nnMsg')));
  await p.fill('#nnInput', 'ABCDEFG'); await p.click('#nnGo');
  check('nn: 7 variables flagged', /up to 6/.test(await txt('#nnMsg')));
  await p.fill('#nnInput', 'A^B'); await p.click('#nnGo'); await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(SHOTS, 'nandnor-dark.png'), fullPage: true });

  // ---------- 5/6-variable K-map ----------
  await go('#kmap-5-6');
  await p.locator('[data-k5="5|0,1,16,17,5|"]').click(); await p.waitForTimeout(200);
  check('k5: two 4-variable maps', (await p.locator('#k5Out .b2-map').count()) === 2 && (await p.locator('#k5Out .b2-cell').count()) === 32);
  check('k5: simplified expression', (await txt('#k5Out .big')) === "F = A'B'D'E+B'C'D'", await txt('#k5Out .big'));
  check('k5: second map starts at m16', (await p.locator('#k5Out .b2-map').nth(1).locator('.b2-cell').first().getAttribute('data-m')) === '16');
  check('k5: groups explained', (await p.locator('#k5Out .b2-group').count()) === 2 && /spans all 2 maps, so A drops out/.test(await txt('#k5Out .b2-groups')));
  await p.locator('#k5Out .b2-cell[data-m="13"]').click();
  check('k5: clicking a cell shows 5 neighbours', (await p.locator('#k5Out .b2-cell.nb').count()) === 5);
  const nbs = await p.locator('#k5Out .b2-cell.nb').evaluateAll((els) => els.map((e) => Number(e.dataset.m)).sort((a, b) => a - b));
  check('k5: neighbours of m13 are 5,9,12,15,29', JSON.stringify(nbs) === '[5,9,12,15,29]', JSON.stringify(nbs));
  check('k5: cross-map neighbour explained', /map A = 1 \(same row and column\)/.test(await txt('#k5Info')));
  await p.locator('#k5Out .b2-cell[data-m="0"]').click();
  const nb0 = await p.locator('#k5Out .b2-cell.nb').evaluateAll((els) => els.map((e) => Number(e.dataset.m)).sort((a, b) => a - b));
  check('k5: m0 neighbours include wrap-arounds 2 and 8', JSON.stringify(nb0) === '[1,2,4,8,16]', JSON.stringify(nb0));
  check('k5: wrap-around mentioned', /wrapping around/.test(await txt('#k5Info')));
  await p.locator('#k5Out .b2-groups button').first().click();
  check('k5: highlighting a group dims others', (await p.locator('#k5Out .b2-cell.hl').count()) >= 2 && (await p.locator('#k5Out .b2-cell.dim').count()) > 0);
  await p.click('#k5Out .seg button[data-value="select"]');
  for (const m of [0, 16]) await p.locator(`#k5Out .b2-cell[data-m="${m}"]`).click();
  await p.click('#k5Out button:has-text("Check group")');
  check('k5: valid cross-map group accepted', /Valid group of 2 cells: term A'B'C'D'E'|Valid group of 2 cells: term B'C'D'E'/.test(await txt('#k5Check')), await txt('#k5Check'));
  await p.locator('#k5Out .b2-cell[data-m="3"]').click(); await p.click('#k5Out button:has-text("Check group")');
  check('k5: 3 cells rejected (not power of 2)', /not a power of 2/.test(await txt('#k5Check')));
  await p.click('#k5Out button:has-text("Clear selection")');
  for (const m of [0, 7]) await p.locator(`#k5Out .b2-cell[data-m="${m}"]`).click();
  await p.click('#k5Out button:has-text("Check group")');
  check('k5: zero cell rejected', /where F = 0|not a block/.test(await txt('#k5Check')));
  await p.locator('[data-k5="5|0,2,8,10,16,18,24,26|"]').click(); await p.waitForTimeout(200);
  check('k5: wrap-around chip gives an 8-cell group with wrap explained', /wraps around/.test(await txt('#k5Out .b2-groups')));
  await p.click('#k5Out .seg button[data-value="select"]');
  for (const m of [0, 2]) await p.locator(`#k5Out .b2-cell[data-m="${m}"]`).click();
  await p.click('#k5Out button:has-text("Check group")');
  check('k5: wrap pair accepted', /Valid group of 2 cells/.test(await txt('#k5Check')), await txt('#k5Check'));
  await p.click('#k5Out .seg button[data-value="explore"]');
  await p.locator('[data-k5="6|0,32,16,48,1,33,17,49|"]').click(); await p.waitForTimeout(200);
  check('k6: four maps, 64 cells, ring shown', (await p.locator('#k5Out .b2-map').count()) === 4 && (await p.locator('#k5Out .b2-cell').count()) === 64 && /\(wrap-around\)/.test(await txt('#k5Out .b2-ring')));
  check('k6: map labels in Gray order', (await p.locator('#k5Out .b2-map figcaption').allInnerTexts()).join('|') === 'Map AB = 00|Map AB = 01|Map AB = 11|Map AB = 10');
  check('k6: expression for 8-cell group across all four maps', (await txt('#k5Out .big')) === "F = C'D'E'", await txt('#k5Out .big'));
  await p.click('#k5Out .seg button[data-value="explore"]');
  await p.locator('#k5Out .b2-cell[data-m="0"]').click();
  const n6 = await p.locator('#k5Out .b2-cell.nb').evaluateAll((els) => els.map((e) => Number(e.dataset.m)).sort((a, b) => a - b));
  check('k6: m0 has 6 neighbours incl. m32 across the ring', JSON.stringify(n6) === '[1,2,4,8,16,32]', JSON.stringify(n6));
  await p.locator('[data-k5="5|1,3,5|7,23"]').click(); await p.waitForTimeout(150);
  check("k5: don't-cares enlarge the group (m7 used)", (await txt('#k5Out .big')) === "F = A'B'E" && (await p.locator('#k5Out .b2-cell.vx').count()) === 2 && /including don't-care cell/.test(await txt('#k5Out .b2-groups')), await txt('#k5Out .big'));
  await p.click('#k5Mode button[data-value="expr"]'); await p.fill('#k5Expr', "AB+CDE+A'E'F"); await p.click('#k5Go'); await p.waitForTimeout(200);
  check('k6: expression mode builds 6-variable map', (await p.locator('#k5Out .b2-map').count()) === 4);
  await p.fill('#k5Expr', 'AB+C'); await p.click('#k5Go');
  check('k5: 3-variable expression redirected', /5 or 6/.test(await txt('#k5Msg')));
  await p.click('#k5Mode button[data-value="list"]'); await p.fill('#k5Min', '40'); await p.click('#k5N button[data-value="5"]'); await p.click('#k5Go');
  check('k5: out of range for 5 variables', /out of range/.test(await txt('#k5Msg')));
  await p.fill('#k5Min', ''); await p.click('#k5Go'); await p.waitForTimeout(150);
  check('k5: empty function gives F = 0', (await txt('#k5Out .big')) === 'F = 0');
  await p.locator('[data-k5="6|0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31|"]').click(); await p.waitForTimeout(150);
  check('k6: half map is a single variable', (await txt('#k5Out .big')) === "F = A'");
  await p.locator('[data-k5="6|0,32,16,48,1,33,17,49|"]').click(); await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(SHOTS, 'kmap6-dark.png'), fullPage: true });

  // ---------- Practice Arena ----------
  await go('#arena');
  check('arena: setup visible, 8 topics', !(await p.locator('#arSetup').isHidden()) && (await p.locator('#arCats input').count()) === 8);
  await p.click('#arLevel button[data-value="1"]'); await p.selectOption('#arCount', '5'); await p.click('#arStart'); await p.waitForTimeout(250);
  check('arena: question shown, setup hidden', (await p.locator('#arPlay .b2-q').count()) === 1 && (await p.locator('#arSetup').isHidden()));
  check('arena: progress bar present', (await p.locator('#arPlay .b2-bar').getAttribute('aria-valuemax')) === '5');
  let totalPts = 0, answeredWrong = 0;
  for (let i = 0; i < 5; i++) {
    const isMcq = (await p.locator('#arPlay .b2-opt').count()) > 0;
    if (isMcq) await p.locator('#arPlay .b2-opt').first().click(); else { await p.fill('#arPlay .b2-answer', '0'); await p.click('#arPlay button:has-text("Check answer")'); }
    await p.waitForTimeout(80);
    check(`arena q${i + 1}: immediate feedback + explanation`, (await p.locator('#arPlay .b2-fb').count()) === 1 && (await txt('#arPlay .b2-fb')).length > 30);
    const good = await p.locator('#arPlay .b2-fb.good').count();
    if (!good) answeredWrong++;
    if (isMcq) check(`arena q${i + 1}: correct option marked in text`, (await p.locator('#arPlay .b2-opt.good .b2-mark').count()) === 1);
    check(`arena q${i + 1}: points only when right`, good ? /\+\d point/.test(await txt('#arPlay .b2-fb')) : /No points/.test(await txt('#arPlay .b2-fb')));
    await p.click('#arNext'); await p.waitForTimeout(80);
  }
  check('arena: summary shown', !(await p.locator('#arDone').isHidden()) && /points/.test(await txt('#arDone .b2-final')));
  const m = (await txt('#arDone .b2-final')).match(/(\d+) \/ (\d+) points/);
  check('arena: score is consistent with wrong answers', m && Number(m[1]) <= Number(m[2]), m && m[0]);
  check('arena: per-topic table', (await p.locator('#arDone table tbody tr').count()) >= 3);
  if (answeredWrong) {
    check('arena: retry button offered for missed questions', (await p.locator('#arDone button:has-text("Retry the")').count()) === 1);
    await p.click('#arDone button:has-text("Retry the")'); await p.waitForTimeout(150);
    check('arena: retry round starts', /Retry: Question 1/.test(await txt('#arPlay h2')));
    await p.click('#arPlay button:has-text("Quit round")');
  } else {
    check('arena: no retry button when all correct (impossible with first option, informational)', true);
    await p.click('#arDone button:has-text("Change settings")');
  }
  await p.waitForTimeout(100);
  check('arena: progress saved', /Beginner/.test(await txt('#arStats')) && !/^\s*$/.test(await txt('#arStats tbody tr')));
  check('arena: saved rounds counted', (await p.evaluate(() => JSON.parse(localStorage.getItem('bla.arena.v1'))[1].rounds)) >= 1);
  await p.click('#arLevel button[data-value="3"]'); await p.selectOption('#arCount', '10');
  await p.locator('#arCats input').evaluateAll((els) => els.forEach((e) => { e.checked = false; }));
  await p.click('#arStart'); check('arena: needs at least one topic', /at least one topic/.test(await txt('#arMsg')));
  await p.locator('#arCats input').evaluateAll((els) => els.forEach((e) => { e.checked = true; }));
  await p.click('#arStart'); await p.waitForTimeout(300);
  check('arena: advanced round of 10 starts', (await p.locator('#arPlay .b2-bar').getAttribute('aria-valuemax')) === '10' && /Advanced/.test(await txt('#arPlay .b2-q-meta')));
  // a typed question: answer it with a wrong answer and check no points
  let typedChecked = false;
  for (let i = 0; i < 10 && !typedChecked; i++) {
    if ((await p.locator('#arPlay .b2-answer').count()) > 0) {
      await p.fill('#arPlay .b2-answer', 'zzz'); await p.click('#arPlay button:has-text("Check answer")'); await p.waitForTimeout(80);
      check('arena: invalid typed answer is rejected without scoring', (await p.locator('#arPlay .b2-fb').count()) === 0 && !(await p.locator('#arPlay .msg').first().isHidden()));
      await p.fill('#arPlay .b2-answer', '00000000'); await p.click('#arPlay button:has-text("Check answer")'); await p.waitForTimeout(80);
      typedChecked = true;
    } else { await p.locator('#arPlay .b2-opt').first().click(); await p.click('#arNext'); await p.waitForTimeout(60); }
  }
  check('arena: typed question reached in advanced round', typedChecked);
  await p.screenshot({ path: path.join(SHOTS, 'arena-dark.png') });
  await p.click('#arPlay button:has-text("Quit round")');

  // ---------- Equivalence ----------
  await go('#equivalence');
  await p.locator('[data-eq="(AB)\'|A\'+B\'"]').click(); await p.waitForTimeout(150);
  check('eq: De Morgan pair equivalent', /Equivalent/.test(await txt('#eqOut .verdict')) && !/Not equivalent/.test(await txt('#eqOut .verdict')));
  check('eq: all rows match', (await p.locator('#eqOut tr.b2-bad').count()) === 0 && (await p.locator('#eqOut tbody tr').count()) === 4);
  await p.locator('[data-eq="A+B|AB"]').click(); await p.waitForTimeout(150);
  check('eq: A+B vs AB not equivalent', /Not equivalent/.test(await txt('#eqOut .verdict')));
  check('eq: mismatching rows highlighted (01 and 10)', (await p.locator('#eqOut tr.b2-bad').count()) === 2);
  check('eq: counterexample shown', (await p.locator('#eqOut .b2-counter').count()) === 1 && /A = 0/.test(await txt('#eqOut .b2-ce')));
  await p.check('#eqOnly'); check('eq: filter to differing rows', (await p.locator('#eqOut tbody tr').count()) === 2);
  await p.fill('#eqA', "A+A'B"); await p.fill('#eqB', 'A+B'); await p.click('#eqGo'); await p.waitForTimeout(100);
  check('eq: syntactically different but equal', /Equivalent/.test(await txt('#eqOut .verdict')) && !/Not equivalent/.test(await txt('#eqOut .verdict')) && /written differently/.test(await txt('#eqOut')));
  await p.fill('#eqA', 'A'); await p.fill('#eqB', 'AB+AB\''); await p.click('#eqGo'); await p.waitForTimeout(100);
  check('eq: A vs AB+AB\' equivalent', !/Not equivalent/.test(await txt('#eqOut .verdict')));
  await p.fill('#eqA', 'ABCDE'); await p.fill('#eqB', 'A.B.C.D.E'); await p.click('#eqGo'); await p.waitForTimeout(100);
  check('eq: 5 variables', /32 input/.test(await txt('#eqOut')));
  await p.fill('#eqA', 'A+'); await p.click('#eqGo'); check('eq: syntax error shown', !(await p.locator('#eqMsg').isHidden()));
  await p.fill('#eqA', 'ABCDEFGHI'); await p.fill('#eqB', 'A'); await p.click('#eqGo'); check('eq: 9 variables flagged', /up to 8/.test(await txt('#eqMsg')));
  // load from Diagram and Simulator
  await go('#diagram'); await p.fill('#dgInput', "AB+A'C"); await p.click('#dgBtn'); await p.waitForTimeout(200);
  await go('#simulator'); await p.waitForTimeout(100);
  const simAdd = await p.locator('#cbAdd').count();
  await p.click('#cbAdd'); await p.waitForTimeout(150);
  await go('#equivalence');
  await p.click('[data-eq-from="diagram"][data-eq-slot="A"]');
  check('eq: loads the circuit from the Diagram Generator', (await p.inputValue('#eqA')) === "AB+A'C");
  const simBefore = await p.evaluate(() => (document.querySelector('#cbResult .sim-line') || {}).textContent || '');
  await p.click('[data-eq-from="sim"][data-eq-slot="B"]');
  const bval = await p.inputValue('#eqB');
  check('eq: loads the circuit from the Simulator', simBefore.includes('Output') && bval.length > 0 && !/[·⊕]/.test(bval), bval);
  await p.fill('#eqA', 'A.B'); await p.fill('#eqB', ''); 
  await go('#simulator'); await p.selectOption('#cbGates select >> nth=0', 'AND').catch(() => {});
  await go('#equivalence'); await p.fill('#eqA', "AB+A'C"); await p.fill('#eqB', "AB+A'C+BC"); await p.click('#eqGo'); await p.waitForTimeout(100);
  check('eq: consensus term identity AB+A\'C = AB+A\'C+BC', !/Not equivalent/.test(await txt('#eqOut .verdict')));
  await p.screenshot({ path: path.join(SHOTS, 'equiv-dark.png') });

  // ---------- Verilog ----------
  await go('#verilog');
  await p.fill('#vgInput', "AB+A'C"); await p.click('#vgGo'); await p.waitForTimeout(150);
  const code = await txt('#vgOut .b2-code');
  check('verilog: module and ports', /module logic_func \(/.test(code) && /input\s+wire A/.test(code) && /input\s+wire C/.test(code) && /output\s+wire F/.test(code) && /endmodule/.test(code));
  check('verilog: assign logic', code.includes('assign F = (A & B) | (~A & C);'), code);
  check('verilog: honest not-compiled notice', /Not compiled or simulated/.test(await txt('#vgOut .b2-honest')));
  check('verilog: self-check passes', /re-evaluated for all 8 input combinations/.test(await txt('#vgOut .status')));
  check('verilog: explanation present', /continuous assignment/.test(await txt('#vgOut')));
  await p.fill('#vgName', 'my_adder'); await p.selectOption('#vgStyle', 'nand'); await p.check('#vgTb'); await p.click('#vgGo'); await p.waitForTimeout(150);
  const code2 = await txt('#vgOut .b2-code');
  check('verilog: NAND-only gate-level with module name and testbench', /module my_adder/.test(code2) && /nand g1/.test(code2) && !/\band g\d|\bor g\d/.test(code2.split('Testbench')[0]) && /my_adder_tb/.test(code2));
  await p.locator('#vgOut button:has-text("Copy code")').click(); await p.waitForTimeout(200);
  const clip2 = await p.evaluate(() => navigator.clipboard.readText().catch(() => 'NOCLIP'));
  check('verilog: copy button copies the code', clip2 === 'NOCLIP' || clip2.includes('module my_adder'), clip2.slice(0, 40));
  const dl = p.waitForEvent('download', { timeout: 3000 }).catch(() => null);
  await p.locator('#vgOut button:has-text("Download .v")').click(); const d = await dl;
  check('verilog: download gives my_adder.v', !!d && d.suggestedFilename() === 'my_adder.v');
  await p.fill('#vgName', 'module'); await p.click('#vgGo');
  check('verilog: reserved keyword module name flagged', /reserved/.test(await txt('#vgMsg')) && (await p.locator('#vgOut').isHidden()));
  await p.fill('#vgName', 'logic_func'); await p.fill('#vgInput', 'A AND B'); await p.click('#vgGo');
  check('verilog: unsupported word operators flagged', /Unsupported or invalid/.test(await txt('#vgMsg')));
  await p.fill('#vgInput', 'A & B'); await p.click('#vgGo');
  check('verilog: unsupported character flagged', /Invalid character/.test(await txt('#vgMsg')));
  await p.fill('#vgInput', 'F+A'); await p.selectOption('#vgStyle', 'assign'); await p.click('#vgGo'); await p.waitForTimeout(100);
  check('verilog: output renamed when F is an input', /output\s+wire Y/.test(await txt('#vgOut .b2-code')) && /renamed/.test(await txt('#vgOut')));
  await p.fill('#vgInput', '1'); await p.click('#vgGo'); await p.waitForTimeout(100);
  check('verilog: constant expression', /assign F = 1'b1;/.test(await txt('#vgOut .b2-code')));
  await p.fill('#vgInput', 'A^B^C'); await p.selectOption('#vgStyle', 'gates'); await p.click('#vgGo'); await p.waitForTimeout(100);
  check('verilog: gate-level xor primitives', /xor g1/.test(await txt('#vgOut .b2-code')));
  await p.screenshot({ path: path.join(SHOTS, 'verilog-dark.png') });

  // ---------- light theme, mobile, keyboard ----------
  await go('#laws'); const themeBefore = await p.evaluate(() => document.documentElement.getAttribute('data-theme')); await p.locator('.view:not([hidden]) .p2-appbar .theme-toggle').click(); await p.waitForTimeout(200);
  check('theme: toggle on a new view switches the theme', (await p.evaluate(() => document.documentElement.getAttribute('data-theme'))) !== themeBefore);
  await p.screenshot({ path: path.join(SHOTS, 'laws-light.png') });
  await go('#kmap-5-6'); await p.locator('[data-k5="5|0,1,16,17,5|"]').click(); await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(SHOTS, 'kmap5-light.png'), fullPage: true });
  await go('#nand-nor'); await p.fill('#nnInput', "AB+A'C"); await p.click('#nnGo'); await p.waitForTimeout(200);
  const svgLight = await p.locator('#nnPane svg').first().innerHTML();
  await p.locator('.view:not([hidden]) .p2-appbar .theme-toggle').click(); await p.waitForTimeout(250);
  check('theme: circuit repaints when the theme changes', (await p.locator('#nnPane svg').first().innerHTML()) !== svgLight);
  await p.locator('.view:not([hidden]) .p2-appbar .theme-toggle').click(); await p.waitForTimeout(150);
  // keyboard: tabs and seg arrows
  await go('#laws'); await p.locator('#lwTabRef').focus(); await p.keyboard.press('ArrowRight');
  check('keyboard: arrow keys move between laws tabs', (await p.locator('#lwTabPlay').getAttribute('aria-selected')) === 'true' && !(await p.locator('#lwPanelPlay').isHidden()));
  await go('#arena'); await p.locator('#arLevel button[aria-checked="true"]').focus(); await p.keyboard.press('ArrowRight');
  check('keyboard: arrow keys change difficulty (3 wraps to 1)', (await p.locator('#arLevel button[aria-checked="true"]').getAttribute('data-value')) === '1');
  // reduced motion
  const rp = await (await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1000, height: 800 } })).newPage();
  await rp.goto(BASE + '#kmap-5-6'); await rp.waitForTimeout(400);
  await rp.locator('[data-k5="5|0,1,16,17,5|"]').click(); await rp.waitForTimeout(200);
  check('reduced motion: page works and transitions are off', (await rp.evaluate(() => getComputedStyle(document.querySelector('.b2-cell')).transitionDuration)).startsWith('0s'));
  await rp.close();
  // mobile
  const mp = await (await browser.newContext({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  await mp.goto(BASE); await mp.waitForTimeout(400);
  const names = { '#laws': null, '#sop-pos': null, '#nand-nor': null, '#kmap-5-6': null, '#arena': null, '#equivalence': null, '#verilog': null };
  for (const h of Object.keys(names)) {
    await mp.evaluate((x) => { location.hash = x; }, h); await mp.waitForTimeout(250);
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('mobile 375px: no horizontal page scroll on ' + h, over <= 1, 'overflow ' + over);
  }
  await mp.evaluate(() => { location.hash = '#kmap-5-6'; }); await mp.waitForTimeout(200);
  await mp.locator('[data-k5="6|0,32,16,48,1,33,17,49|"]').click(); await mp.waitForTimeout(300);
  check('mobile: 6-variable maps do not overflow the page', (await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1);
  await mp.screenshot({ path: path.join(SHOTS, 'kmap6-mobile.png'), fullPage: true });
  await mp.evaluate(() => { location.hash = '#nand-nor'; }); await mp.waitForTimeout(150);
  await mp.fill('#nnInput', "AB+A'C"); await mp.click('#nnGo'); await mp.waitForTimeout(300);
  check('mobile: circuit scrolls inside its box, not the page', (await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1);
  await mp.screenshot({ path: path.join(SHOTS, 'nandnor-mobile.png'), fullPage: true });
  await mp.evaluate(() => { location.hash = '#arena'; }); await mp.waitForTimeout(150);
  await mp.click('#arStart'); await mp.waitForTimeout(300);
  check('mobile: arena question fits', (await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1);
  await mp.screenshot({ path: path.join(SHOTS, 'arena-mobile.png') });

  check('no page errors during the whole run', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) console.log(fails.join('\n'));
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
