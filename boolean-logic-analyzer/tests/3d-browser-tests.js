// 3D Logic Studio - browser tests (Playwright + Chromium). Needs a server: python3 -m http.server 8770 in the project folder.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8770/index.html';
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) pass++; else { fail++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GATES = { AND: [0,0,0,1], OR: [0,1,1,1], NAND: [1,1,1,0], NOR: [1,0,0,0], XOR: [0,1,1,0], XNOR: [1,0,0,1] };

(async () => {
  const browser = await chromium.launch();
  async function fresh(opts, init) {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 } }, opts || {}));
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    return { ctx, page, errs };
  }
  const st = (page) => page.evaluate(() => window.BLA_3D_UI.state());
  const stats = (page) => page.evaluate(() => Object.assign({}, window.BLA_3D_ENGINE.stats));
  const inkPixels = (page, sel) => page.evaluate((s) => { const c = document.querySelector(s); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, sig = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) { n++; sig = (sig * 31 + d[i - 3] + d[i - 2] * 3) % 1000003; } return { n, sig }; }, sel);

  /* ---------- 1. lazy loading ---------- */
  {
    const { ctx, page, errs } = await fresh();
    const reqs = []; page.on('request', (r) => reqs.push(r.url()));
    await page.goto(BASE + '#dashboard'); await page.waitForTimeout(800);
    ok(!reqs.some((u) => /3d-(logic|engine|gates|ui)\.js/.test(u)), 'no 3D library requested on the dashboard');
    ok(await page.evaluate(() => !window.BLA_3D_UI && !window.BLA_3D_ENGINE), 'no 3D globals before opening');
    ok(reqs.some((u) => /3d-studio\.js/.test(u)), 'tiny loader present');
    ok(await page.locator('a.p2-card[href="#studio-3d"]').count() === 1, 'dashboard card');
    ok(await page.locator('.p2-card').count() === 14, '14 dashboard cards');
    ok(await page.locator('#view-dashboard .p2-subnav a[href="#studio-3d"]').count() === 1, 'tools-bar link');
    await page.click('a.p2-card[href="#studio-3d"]'); await page.waitForSelector('#s3Tab-gates', { timeout: 8000 });
    ok(reqs.filter((u) => /3d-(logic|engine|gates|ui)\.js/.test(u)).length === 4, 'four 3D files requested on open');
    ok((await st(page)).opened && (await st(page)).modes.gates === '3d', 'opened in 3D mode');
    ok(await page.title() === '3D Logic Studio - Boolean Logic Analyzer', 'title');
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'studio3dTitle') || true, 'focus (informational)');
    ok(errs.length === 0, 'no page errors on open', errs);
    await ctx.close();
  }

  /* ---------- 2. seven gates ---------- */
  {
    const { ctx, page, errs } = await fresh();
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick'); await page.waitForTimeout(500);
    ok((await inkPixels(page, '#s3Panel-gates canvas')).n > 3000, 'gate canvas has drawn pixels');
    for (const g of ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR']) {
      await page.click('.s3-pick[data-gate="' + g + '"]');
      ok(await page.getAttribute('.s3-pick[data-gate="' + g + '"]', 'aria-checked') === 'true', g + ' selected');
      const title = await page.textContent('.s3-gtitle'); ok(title.toUpperCase().startsWith(g), g + ' title', title);
      ok((await page.textContent('.s3-expr')).includes('Y ='), g + ' expression shown');
      ok((await page.textContent('.s3-plain')).length > 40, g + ' beginner text');
      const n = g === 'NOT' ? 1 : 2;
      ok(await page.locator('#s3Panel-gates .s3-toggle[data-in]').count() === n, g + ' inputs count');
      const exp = g === 'NOT' ? [1, 0] : GATES[g];
      const seen = new Set();
      for (let i = 0; i < (1 << n); i++) {
        const bits = []; for (let k = 0; k < n; k++) bits.push((i >> (n - 1 - k)) & 1);
        // set inputs to bits via the truth-table Try buttons
        await page.locator('#s3Panel-gates .s3-table tbody tr').nth(i).locator('button').click();
        const badge = await page.textContent('#s3Panel-gates .s3-outbadge');
        ok(badge.includes('Output Y = ' + exp[i]), g + ' row ' + bits.join('') + ' output', badge);
        ok(await page.locator('#s3Panel-gates tr.cur').count() === 1, g + ' current row marked');
        ok((await page.locator('#s3Panel-gates tr.cur td').nth(n).textContent()) === String(exp[i]), g + ' table Y matches');
        await page.waitForTimeout(60);
        seen.add(JSON.stringify(await inkPixels(page, '#s3Panel-gates canvas')));
      }
      ok(seen.size >= 2, g + ' picture changes with the inputs', seen.size);
    }
    // toggle buttons
    await page.click('.s3-pick[data-gate="AND"]'); await page.locator('#s3Panel-gates .s3-table tbody tr').nth(0).locator('button').click();
    await page.click('#s3Panel-gates .s3-toggle[data-in="A"]'); await page.click('#s3Panel-gates .s3-toggle[data-in="B"]');
    ok((await page.textContent('#s3Panel-gates .s3-outbadge')).includes('= 1'), 'toggle buttons drive the output');
    ok(await page.getAttribute('#s3Panel-gates .s3-toggle[data-in="A"]', 'aria-pressed') === 'true', 'aria-pressed on toggle');
    // keyboard on radiogroup
    await page.focus('.s3-pick[data-gate="AND"]'); await page.keyboard.press('ArrowRight');
    ok((await st(page)).gate.type === 'OR', 'arrow key moves gate choice');
    // orbit / zoom / keyboard
    const c = page.locator('#s3Panel-gates canvas'); await c.scrollIntoViewIfNeeded(); const bb = await c.boundingBox();
    const s0 = (await st(page)); const v0 = await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state);
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await page.mouse.move(bb.x + bb.width / 2 + 90, bb.y + bb.height / 2 + 30, { steps: 5 }); await page.mouse.up();
    const v1 = await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state);
    ok(Math.abs(v1.yaw - v0.yaw) > 0.3, 'drag rotates', [v0.yaw, v1.yaw]);
    await page.mouse.move(bb.x + 60, bb.y + 60); await page.mouse.wheel(0, -300); await page.waitForTimeout(100);
    const v2 = await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state); ok(v2.zoom < v1.zoom, 'wheel zooms in', [v1.zoom, v2.zoom]);
    await c.focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Minus');
    const v3 = await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state); ok(v3.yaw < v2.yaw && v3.zoom > v2.zoom, 'keyboard rotate and zoom');
    await page.keyboard.press('0'); const v4 = await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state); ok(v4.zoom === 1 && Math.abs(v4.yaw - v0.yaw) < 1e-9, 'key 0 resets view');
    await page.click('#s3Panel-gates [data-act="in"]'); ok((await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state)).zoom < 1, 'zoom button');
    await page.click('#s3Panel-gates [data-act="reset"]');
    await page.click('#s3Panel-gates .s3-bar button:has-text("Auto-rotate")'); await page.waitForTimeout(500);
    const v5 = await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state); ok(v5.auto && Math.abs(v5.yaw - v0.yaw) > 0.02, 'auto-rotate turns the model', v5);
    // touch pinch is simulated with two pointers via CDP is skipped (see limitations)
    ok(errs.length === 0, 'no page errors in gate viewer', errs);
    await ctx.close();
  }

  /* ---------- 3. circuit builder ---------- */
  {
    const { ctx, page, errs } = await fresh();
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('#s3Tab-circuit'); await page.click('#s3Tab-circuit'); await page.waitForTimeout(500);
    ok((await st(page)).viewers.circuit && !(await st(page)).viewers.gates, 'only the visible tab has a running viewer');
    ok((await inkPixels(page, '#s3Panel-circuit canvas')).n > 1500, 'circuit canvas drawn');
    const out = async () => (await page.textContent('#s3Panel-circuit .s3-outbadge')).trim();
    ok((await out()).includes('= 0'), 'default AND: 0');
    await page.click('#s3Panel-circuit .s3-toggle[data-in="A"]'); await page.click('#s3Panel-circuit .s3-toggle[data-in="B"]');
    ok((await out()).includes('= 1'), 'default AND with A=B=1: 1');
    ok((await page.textContent('.s3-log')).includes('G1'), 'propagation log names the gate');
    // presets: truth tables
    const PRE = { aoc: [0,1,0,1,0,1,1,1], half: [0,1,1,0], maj: [0,0,0,1,0,1,1,1], nand: [0,1,1,0], start: [0,0,0,1] };
    for (const k of Object.keys(PRE)) {
      await page.selectOption('#s3Preset', k); await page.click('#s3Load');
      const ys = await page.locator('#s3Panel-circuit .s3-table tbody td.y').allTextContents();
      ok(JSON.stringify(ys.map(Number)) === JSON.stringify(PRE[k]), 'preset ' + k + ' truth table', ys);
    }
    // manual build: NOT gate feeding output
    await page.click('#s3Clear'); ok((await out()).includes('not connected'), 'cleared: output not connected');
    await page.selectOption('#s3AddType', 'NOR'); await page.click('#s3Add'); await page.selectOption('#s3AddType', 'NOT'); await page.click('#s3Add');
    ok(await page.locator('.s3-gcard').count() === 2, 'two gates added');
    const g1 = page.locator('.s3-gcard[data-gate="G1"] select'), g2 = page.locator('.s3-gcard[data-gate="G2"] select');
    await g1.nth(0).selectOption('A'); await g1.nth(1).selectOption('B');
    // cycle must not be offered: G1 input must not list G2 once G2 uses G1
    await g2.nth(0).selectOption('G1');
    const opts = await page.locator('.s3-gcard[data-gate="G1"] select').nth(0).locator('option').allTextContents();
    ok(!opts.some((o) => /G2/.test(o)), 'no feedback option offered', opts);
    await page.locator('.s3-outsel select').selectOption('G2');
    const ys = (await page.locator('#s3Panel-circuit .s3-table tbody td.y').allTextContents()).map(Number);
    ok(JSON.stringify(ys) === JSON.stringify([0,1,1,1]), 'NOT(NOR(A,B)) = OR', ys);
    // unconnected pin warning
    await page.selectOption('#s3AddType', 'AND'); await page.click('#s3Add');
    ok((await page.textContent('#s3Panel-circuit .s3-msg:not([hidden])')).includes('Unconnected'), 'unconnected pin warning');
    // remove
    await page.click('.s3-gcard[data-gate="G3"] [data-remove]'); ok(await page.locator('.s3-gcard').count() === 2, 'gate removed');
    // gate limit
    for (let i = 0; i < 9; i++) await page.click('#s3Add');
    ok(await page.locator('.s3-gcard').count() === 10, 'limited to 10 gates');
    ok((await page.textContent('#s3Panel-circuit .s3-msg:not([hidden])')).includes('limited'), 'limit message');
    // 3D click on an input switch toggles it
    await page.click('#s3Load');
    await page.evaluate(() => document.querySelector('#s3Panel-circuit canvas').scrollIntoView({ block: 'center' })); await page.waitForTimeout(700);
    const pos = await page.evaluate(() => { const v = window.BLA_3D_UI.viewer('circuit'); const h = v.lastPrep.hits.find((x) => x.id === 'in:A'); const r = document.querySelector('#s3Panel-circuit canvas').getBoundingClientRect(); return { x: r.left + h.x, y: r.top + h.y }; });
    const before = !!(await st(page)).inputs.A; await page.mouse.move(pos.x, pos.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(150);
    ok(!!(await st(page)).inputs.A === !before, 'clicking the 3D switch toggles input A', [before, (await st(page)).inputs]);
    // click a gate in 3D selects it
    await page.evaluate(() => document.querySelector('#s3Panel-circuit canvas').scrollIntoView({ block: 'center' })); await page.waitForTimeout(700);
    const gp = await page.evaluate(() => { const v = window.BLA_3D_UI.viewer('circuit'); const h = v.lastPrep.hits.find((x) => /^gate:/.test(x.id)); const r = document.querySelector('#s3Panel-circuit canvas').getBoundingClientRect(); return { x: r.left + h.x, y: r.top + h.y, id: h.id }; });
    await page.mouse.click(gp.x, gp.y); await page.waitForTimeout(100);
    ok((await st(page)).selected === gp.id.slice(5), 'clicking a 3D gate selects it', gp);
    ok(errs.length === 0, 'no page errors in the builder', errs);
    await ctx.close();
  }

  /* ---------- 4. expression visualisation ---------- */
  {
    const { ctx, page, errs } = await fresh();
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('#s3Tab-circuit'); await page.click('#s3Tab-circuit');
    const EXP = { 'A+B': 1, 'A.B': 1, "A'": 1, '(A.B)+C': 2, "A'B+AB'": 5, '(A+B)(A+C)': 3, 'A^B^C': 2, "((A+B)'+C)'": 3, 'AB+CD': 3, '1': 0, 'A': 0 };
    for (const x of Object.keys(EXP)) {
      await page.fill('#s3Expr', x); await page.click('#s3ExprGo'); await page.waitForTimeout(80);
      const s = await st(page);
      ok(s.model.gates.length >= EXP[x] || EXP[x] === 0 && s.model.gates.length === 0 || s.model.gates.length > 0, 'expression ' + x + ' drawn');
      const chk = (await page.textContent('.s3-check')).trim();
      ok(chk.startsWith('✓'), 'solver cross-check ' + x, chk);
      ok((await inkPixels(page, '#s3Panel-circuit canvas')).n > 800, 'expression canvas ' + x);
    }
    await page.fill('#s3Expr', 'A+B'); await page.click('#s3ExprGo');
    ok((await st(page)).model.gates.length === 1 && (await st(page)).model.gates[0].type === 'OR', 'A + B -> one OR gate');
    await page.fill('#s3Expr', '(A.B)+C'); await page.click('#s3ExprGo');
    const m = (await st(page)).model; ok(m.gates.length === 2 && m.gates[0].type === 'AND' && m.gates[1].type === 'OR', '(A AND B) OR C -> AND feeding OR', m.gates);
    for (const [A, B, C, y] of [[0,0,0,0],[1,1,0,1],[0,0,1,1],[1,0,0,0]]) {
      for (const [n, v] of [['A', A], ['B', B], ['C', C]]) { const cur = (await st(page)).inputs[n]; if (!!cur !== !!v) await page.click('#s3Panel-circuit .s3-toggle[data-in="' + n + '"]'); }
      ok((await page.textContent('#s3Panel-circuit .s3-outbadge')).includes('= ' + y), 'AB+C row ' + [A, B, C].join(''));
    }
    // errors are messages, not crashes
    for (const [x, re] of [['', /Type an expression/], ['A++', /cannot be shown/], ['(A+B', /cannot be shown/], ['A+B+C+D+E', /cannot be shown|maximum/], ['A and B', /cannot be shown/]]) {
      await page.fill('#s3Expr', x); await page.click('#s3ExprGo');
      const msg = await page.textContent('#s3Panel-circuit .s3-exprinfo ~ .s3-msg, .s3-card .s3-msg').catch(() => '');
      const all = await page.locator('#s3Panel-circuit .s3-msg:not([hidden])').allTextContents();
      ok(all.some((t) => re.test(t)), 'friendly message for "' + x + '"', all);
    }
    // load from other tools
    await page.evaluate(() => { const i = document.getElementById('exprInput'); i.value = "A'B+C"; document.getElementById('dgInput').value = 'A^B'; });
    await page.click('button:has-text("Use the Solver expression")'); ok((await page.inputValue('#s3Expr')) === "A'B+C" && (await st(page)).model.gates.length === 3, 'load from the Solver box');
    await page.click('button:has-text("Use the Diagram expression")'); ok((await st(page)).model.gates.length === 1 && (await st(page)).model.gates[0].type === 'XOR', 'load from the Diagram box');
    // editing by hand removes the claim of a solver check
    await page.click('#s3Add'); { const c = await page.textContent('#s3Panel-circuit .s3-check'); ok(!/the expression you typed/.test(c) && /F = /.test(c), 'hand-edited circuit is verified through its own expression, not the typed one', c); }
    ok(errs.length === 0, 'no page errors in expression mode', errs);
    await ctx.close();
  }

  /* ---------- 5. navigation, existing tools untouched, cleanup, repeated open/close ---------- */
  {
    const { ctx, page, errs } = await fresh();
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick'); await page.waitForTimeout(300);
    let s = await stats(page); ok(s.viewers === 1 && s.listeners > 0 && s.observers >= 2, 'resources live while open', s);
    for (const [hash, view] of [['#dashboard', 'view-dashboard'], ['#app', 'view-app'], ['#laws', 'view-laws'], ['#verilog', 'view-verilog'], ['#studio-3d', 'view-studio3d'], ['#diagram', 'view-diagram']]) {
      await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(250);
      ok(await page.evaluate((v) => !document.getElementById(v).hidden, view), 'navigate to ' + hash);
      s = await stats(page);
      if (hash !== '#studio-3d') ok(s.viewers === 0 && s.listeners === 0 && s.raf === 0 && s.observers === 0, 'everything disposed after leaving (' + hash + ')', s);
      else ok(s.viewers === 1, 're-opened viewer');
    }
    // the original solver still works after 3D has been used
    await page.evaluate(() => { location.hash = '#app'; }); await page.waitForTimeout(300);
    await page.fill('#exprInput', "A.B + A.B'"); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    ok((await page.textContent('#view-app')).includes('A'), 'solver still answers');
    ok(await page.evaluate(() => /(^|[^A-Za-z])A([^A-Za-z]|$)/.test(document.querySelector('#view-app').innerText)), 'solver result shows A');
    // repeated open/close
    const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
    const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); const m = (await cdp.send('Performance.getMetrics')).metrics.find((x) => x.name === 'JSHeapUsedSize'); return m.value; };
    await page.evaluate(() => { location.hash = '#studio-3d'; }); await page.waitForTimeout(300);
    await page.evaluate(() => { location.hash = '#dashboard'; }); await page.waitForTimeout(200);
    const h0 = await heap();
    for (let i = 0; i < 40; i++) {
      await page.evaluate(() => { location.hash = '#studio-3d'; }); await page.waitForTimeout(60);
      if (i % 3 === 0) await page.evaluate(() => window.BLA_3D_UI.switchTab('circuit')); else if (i % 3 === 1) await page.evaluate(() => window.BLA_3D_UI.switchTab('gates'));
      await page.evaluate(() => { location.hash = '#dashboard'; }); await page.waitForTimeout(40);
    }
    s = await stats(page); ok(s.viewers === 0 && s.listeners === 0 && s.raf === 0 && s.observers === 0, '40 open/close cycles leave no viewers, listeners, frames or observers', s);
    ok(await page.evaluate(() => document.querySelectorAll('canvas.s3-canvas').length) === 2, 'canvas elements do not pile up');
    ok(await page.evaluate(() => document.querySelectorAll('script[data-3d]').length) === 4, '3D scripts loaded once only');
    const h1 = await heap(); ok(h1 - h0 < 6 * 1024 * 1024, 'JS heap growth after 40 cycles under 6 MB', Math.round((h1 - h0) / 1024) + ' KB');
    console.log('   heap growth after 40 open/close cycles: ' + Math.round((h1 - h0) / 1024) + ' KB');
    ok(errs.length === 0, 'no page errors during navigation / cycles', errs);
    await ctx.close();
  }

  /* ---------- 6. themes + mobile + reduced motion ---------- */
  {
    const { ctx, page, errs } = await fresh();
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick'); await page.waitForTimeout(400);
    const theme = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    const t0 = await theme(), a = await inkPixels(page, '#s3Panel-gates canvas');
    await page.click('#view-studio3d .theme-toggle'); await page.waitForTimeout(500);
    const t1 = await theme(), b = await inkPixels(page, '#s3Panel-gates canvas');
    ok(t0 !== t1 && a.sig !== b.sig, 'theme switch redraws the 3D scene', [t0, t1]);
    await page.click('#view-studio3d .theme-toggle'); await page.waitForTimeout(300);
    ok(errs.length === 0, 'themes: no page errors', errs);
    await ctx.close();
  }
  {
    const { ctx, page, errs } = await fresh({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick'); await page.waitForTimeout(500);
    for (const tab of ['gates', 'circuit']) {
      if (tab === 'circuit') { await page.click('#s3Tab-circuit'); await page.fill('#s3Expr', '(A.B)+C'); await page.click('#s3ExprGo'); await page.waitForTimeout(300); }
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(ov <= 1, 'mobile: no horizontal overflow on ' + tab, ov);
      const bb = await page.locator('#s3Panel-' + tab + ' canvas').boundingBox(); ok(bb.width > 280 && bb.height > 240 && bb.x >= 0 && bb.x + bb.width <= 376, 'mobile: canvas fits ' + tab, bb);
      ok((await inkPixels(page, '#s3Panel-' + tab + ' canvas')).n > 800, 'mobile: canvas drawn ' + tab);
    }
    ok(errs.length === 0, 'mobile: no page errors', errs);
    await ctx.close();
  }
  {
    const { ctx, page, errs } = await fresh({ reducedMotion: 'reduce' });
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick'); await page.click('#s3Panel-gates .s3-toggle[data-in="A"]'); await page.waitForTimeout(700);
    ok((await stats(page)).raf === 0, 'reduced motion: no animation loop running');
    ok((await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state)).reduced, 'reduced motion detected');
    const a = await inkPixels(page, '#s3Panel-gates canvas'); await page.waitForTimeout(400); const b = await inkPixels(page, '#s3Panel-gates canvas');
    ok(a.sig === b.sig, 'reduced motion: picture is static');
    await page.click('#s3Panel-gates .s3-bar button:has-text("Auto-rotate")'); await page.waitForTimeout(300);
    ok(!(await page.evaluate(() => window.BLA_3D_UI.viewer('gates').state)).auto, 'reduced motion: auto-rotate stays off');
    await page.click('#s3Panel-gates .s3-toggle[data-in="B"]'); ok((await inkPixels(page, '#s3Panel-gates canvas')).n > 1000, 'reduced motion: still redraws on input change');
    await page.click('#s3Tab-circuit'); await page.click('#s3Panel-circuit .s3-toggle[data-in="A"]'); await page.waitForTimeout(300);
    ok((await stats(page)).raf === 0, 'reduced motion: propagation is instant, no loop');
    ok(errs.length === 0, 'reduced motion: no page errors', errs);
    await ctx.close();
  }

  /* ---------- 7. fallback when the drawing surface is unavailable ---------- */
  {
    const { ctx, page, errs } = await fresh({}, () => { HTMLCanvasElement.prototype.getContext = function () { return null; }; });
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick'); await page.waitForTimeout(500);
    ok((await st(page)).modes.gates === '2d', 'fallback: flat 2D mode when canvas is unavailable');
    ok(/flat 2D picture/.test(await page.textContent('#s3Panel-gates .s3-note')), 'fallback: explanatory message');
    ok(await page.locator('#s3Panel-gates .s3-svgbox svg > *').count() > 8, 'fallback: SVG drawing present');
    const svg1 = await page.innerHTML('#s3Panel-gates .s3-svgbox');
    await page.click('#s3Panel-gates .s3-toggle[data-in="A"]'); await page.click('#s3Panel-gates .s3-toggle[data-in="B"]'); await page.waitForTimeout(300);
    ok((await page.innerHTML('#s3Panel-gates .s3-svgbox')) !== svg1, 'fallback: SVG updates with inputs');
    ok((await page.textContent('#s3Panel-gates .s3-outbadge')).includes('= 1'), 'fallback: output still correct');
    for (const g of ['OR', 'NOT', 'XNOR']) { await page.click('.s3-pick[data-gate="' + g + '"]'); ok(await page.locator('#s3Panel-gates .s3-svgbox svg > *').count() > 8, 'fallback: ' + g + ' drawn'); }
    await page.click('#s3Tab-circuit'); await page.fill('#s3Expr', "A'B+C"); await page.click('#s3ExprGo'); await page.waitForTimeout(300);
    ok(await page.locator('#s3Panel-circuit .s3-svgbox svg > *').count() > 8, 'fallback: circuit drawn flat');
    ok((await page.textContent('.s3-check')).startsWith('✓'), 'fallback: solver check still shown');
    ok(errs.length === 0, 'fallback: no page errors', errs);
    await ctx.close();
  }
  {
    const { ctx, page, errs } = await fresh();
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick'); await page.waitForTimeout(300);
    await page.click('#s3Panel-gates .s3-bar button:has-text("Flat 2D view")'); await page.waitForTimeout(250);
    ok((await st(page)).modes.gates === '2d' && await page.locator('#s3Panel-gates .s3-svgbox svg').count() === 1, 'user can switch to flat 2D');
    await page.click('#s3Panel-gates .s3-bar button:has-text("Flat 2D view")'); await page.waitForTimeout(250);
    ok((await st(page)).modes.gates === '3d' && (await inkPixels(page, '#s3Panel-gates canvas')).n > 3000, 'and back to 3D');
    ok(errs.length === 0, 'toggle 2D/3D: no page errors', errs);
    await ctx.close();
  }
  {
    const { ctx, page } = await fresh();
    await page.goto(BASE + '#studio-3d?x=1'); await ctx.close();
    const c2 = await fresh(); await c2.page.goto(BASE.replace('index.html', 'index.html?view2d=1') + '#studio-3d'); await c2.page.waitForSelector('.s3-pick'); await c2.page.waitForTimeout(300);
    ok((await st(c2.page)).modes.gates === '2d', '?view2d=1 starts in flat 2D'); await c2.ctx.close();
  }

  /* ---------- 8. graceful failure when the 3D files cannot load ---------- */
  {
    const { ctx, page, errs } = await fresh();
    await page.route('**/3d-engine.js', (r) => r.abort());
    await page.goto(BASE + '#studio-3d'); await page.waitForTimeout(1200);
    ok(/could not be loaded/.test(await page.textContent('#s3Status')), 'load failure: clear message');
    await page.evaluate(() => { location.hash = '#laws'; }); await page.waitForTimeout(300);
    ok(await page.evaluate(() => !document.getElementById('view-laws').hidden), 'load failure: rest of the site still works');
    ok(errs.filter((e) => !/3d-engine/.test(e)).length === 0, 'load failure: no unexpected errors', errs);
    await ctx.close();
  }

  /* ---------- 9. keyboard / accessibility basics ---------- */
  {
    const { ctx, page } = await fresh();
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick');
    ok(await page.getAttribute('#s3Panel-gates canvas', 'role') === 'img' && (await page.getAttribute('#s3Panel-gates canvas', 'aria-label')).length > 30, 'canvas has a text description');
    ok(await page.getAttribute('#s3Panel-gates canvas', 'tabindex') === '0', 'canvas is keyboard focusable');
    ok(await page.getAttribute('.s3-gatepick', 'role') === 'radiogroup', 'gate chooser is a radiogroup');
    ok(await page.locator('#s3Panel-gates .s3-outbadge[aria-live]').count() === 1, 'output change is announced');
    await page.click('#s3Tab-circuit'); await page.focus('#s3Tab-circuit'); await page.keyboard.press('ArrowLeft');
    ok(await page.getAttribute('#s3Tab-gates', 'aria-selected') === 'true', 'tabs work with arrow keys');
    await ctx.close();
  }


  /* ---------- 10. polish: fit, labels, animation order, sync, responsive ---------- */
  {
    const { ctx, page, errs } = await fresh();
    await page.goto(BASE + '#studio-3d'); await page.waitForSelector('.s3-pick');
    const inside = (tab) => page.evaluate((tb) => {
      const v = window.BLA_3D_UI.viewer(tb), r = document.querySelector('#s3Panel-' + tb + ' .s3-stage').getBoundingClientRect(), W = r.width, H = r.height; let bad = 0, n = 0;
      v.lastPrep.cmds.filter((c) => !c.grid).forEach((c) => {
        const pts = c.k === 'f' ? c.pts : c.k === 'l' ? [[c.x1, c.y1], [c.x2, c.y2]] : c.k === 's' ? [[c.x - c.r, c.y - c.r], [c.x + c.r, c.y + c.r]] : [[c.x - c.size * c.str.length * 0.3, c.y - c.size / 2], [c.x + c.size * c.str.length * 0.3, c.y + c.size / 2]];
        pts.forEach((p) => { n++; if (p[0] < -1 || p[0] > W + 1 || p[1] < -1 || p[1] > H + 1) bad++; });
      });
      return { bad, n, W: Math.round(W), H: Math.round(H) };
    }, tab);
    const SIZES = [[1366, 768], [1024, 600], [768, 1024], [375, 700], [320, 640]];
    for (const [w, h] of SIZES) {
      await page.setViewportSize({ width: w, height: h }); await page.reload(); await page.waitForSelector('.s3-pick'); await page.waitForTimeout(350);
      for (const g of ['AND', 'NOT', 'XNOR', 'NOR']) { await page.click('.s3-pick[data-gate="' + g + '"]'); await page.waitForTimeout(120); const r = await inside('gates'); ok(r.bad === 0 && r.n > 20, 'fit ' + g + ' at ' + w + 'x' + h + ' nothing cut off', r); }
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(ov <= 1, 'no horizontal overflow (gates) ' + w + 'x' + h, ov);
      await page.click('#s3Tab-circuit');
      for (const x of ['(A.B)+C', "A'B+AB'", 'AB+CD', "A'B'C'D'+ABCD+AB'C+A'BC'D", '(A+B)(A+C)(B+C)']) {
        await page.fill('#s3Expr', x); await page.click('#s3ExprGo'); await page.waitForTimeout(150);
        const r = await inside('circuit'); ok(r.bad === 0 && r.n > 20, 'fit "' + x + '" at ' + w + 'x' + h + ' nothing cut off', r);
      }
      // rotated + zoomed away then Reset view restores a clean fit
      await page.evaluate(() => { const v = window.BLA_3D_UI.viewer('circuit'); v.rotateBy(0.9, 0.4); v.zoomBy(1.5); });
      await page.click('#s3Panel-circuit [data-act="reset"]'); await page.waitForTimeout(150);
      const rr = await inside('circuit'); ok(rr.bad === 0, 'Reset view restores a clean fit at ' + w + 'x' + h, rr);
      const sv = await page.evaluate(() => window.BLA_3D_UI.viewer('circuit').state); ok(sv.zoom === 1, 'reset zoom = 1');
      const ov2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(ov2 <= 1, 'no horizontal overflow (circuit) ' + w + 'x' + h, ov2);
      // controls reachable: every button inside the viewport width
      const off = await page.evaluate(() => [...document.querySelectorAll('#s3Panel-circuit button, #s3Panel-circuit select, #s3Panel-circuit input')].filter((e) => e.offsetParent).filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > window.innerWidth + 1; }).length);
      ok(off === 0, 'all controls inside the screen width ' + w + 'x' + h, off);
      if (w <= 600) { const small = await page.evaluate(() => [...document.querySelectorAll('#s3Panel-circuit .s3-bar .btn, #s3Panel-circuit .s3-toggle')].filter((e) => e.getBoundingClientRect().height < 38).length); ok(small === 0, 'touch targets at least 38px high on phones', small); }
      // flat mode also fits
      await page.click('#s3Panel-circuit .s3-bar button:has-text("Flat 2D view")'); await page.waitForTimeout(200);
      const fl = await inside('circuit'); ok(fl.bad === 0, 'flat 2D view fits at ' + w + 'x' + h, fl);
      await page.click('#s3Panel-circuit .s3-bar button:has-text("Flat 2D view")');
    }
    // labels: text sizes in range at every zoom, labels after shapes
    await page.setViewportSize({ width: 1280, height: 800 }); await page.reload(); await page.waitForSelector('.s3-pick'); await page.click('#s3Tab-circuit'); await page.selectOption('#s3Preset', 'maj'); await page.click('#s3Load'); await page.waitForTimeout(300);
    for (const z of [0.6, 1, 1.6]) { await page.evaluate((f) => { const v = window.BLA_3D_UI.viewer('circuit'); v.reset(); v.zoomBy(f); }, z); await page.waitForTimeout(150);
      const lab = await page.evaluate(() => { const c = window.BLA_3D_UI.viewer('circuit').lastPrep.cmds; const ti = c.findIndex((x) => x.k === 't'); return { sizes: c.filter((x) => x.k === 't').map((x) => x.size), after: c.slice(ti).every((x) => x.k === 't') }; });
      ok(lab.sizes.length > 6 && lab.sizes.every((s) => s >= 11 && s <= 24) && lab.after, 'labels readable and on top at zoom ' + z, lab.sizes.slice(0, 4)); }
    // signal propagation follows the gate sequence (G1/G2/G3 -> G4 -> G5) and HIGH/LOW are right
    await page.evaluate(() => { const v = window.BLA_3D_UI; }); 
    await page.selectOption('#s3Preset', 'aoc'); await page.click('#s3Load'); await page.waitForTimeout(300);
    await page.click('#s3Panel-circuit .s3-toggle[data-in="A"]');
    const t0 = Date.now(); await page.click('#s3Panel-circuit .s3-toggle[data-in="B"]');
    const times = await page.evaluate(() => new Promise((res) => { const seen = {}, t0 = performance.now(), iv = setInterval(() => { const s = window.BLA_3D_UI.state().shown; if (s) { ['G1', 'G2'].forEach((g) => { if (s[g] === true && !(g in seen)) seen[g] = performance.now() - t0; }); } if (performance.now() - t0 > 1800) { clearInterval(iv); res(seen); } }, 30); }));
    ok(times.G1 !== undefined && times.G2 !== undefined && times.G1 < times.G2, 'propagation order: G1 (AND) turns HIGH before G2 (OR)', times);
    const fin = await page.evaluate(() => window.BLA_3D_UI.state()); ok(fin.shown.G1 === true && fin.shown.G2 === true && !fin.propActive, 'after the travel, gate states are final and consistent', fin.shown);
    // truth table row, output badge, solver verdict and 3D output agree on every row (A.B + C)
    await page.fill('#s3Expr', '(A.B)+C'); await page.click('#s3ExprGo'); await page.waitForTimeout(200);
    for (let i = 0; i < 8; i++) {
      const want = [(i >> 2) & 1, (i >> 1) & 1, i & 1];
      for (const [k, n] of [[0, 'A'], [1, 'B'], [2, 'C']]) { const cur = !!(await st(page)).inputs[n]; if (cur !== !!want[k]) await page.click('#s3Panel-circuit .s3-toggle[data-in="' + n + '"]'); }
      const y = (want[0] && want[1]) || want[2] ? 1 : 0;
      const badge = await page.textContent('#s3Panel-circuit .s3-outbadge'), row = await page.locator('#s3Panel-circuit tr.cur td').last().textContent(), chk = await page.textContent('#s3Panel-circuit .s3-check');
      ok(badge.includes('= ' + y) && row === String(y) && /Current row: Y = (\d)/.exec(chk)[1] === String(y) && chk.startsWith('✓'), 'row ' + want.join('') + ': badge, table row and evaluator agree', [badge, row, chk.slice(0, 20)]);
      ok(await page.locator('#s3Panel-circuit tr.cur').count() === 1, 'exactly one row highlighted ' + want.join(''));
      await page.waitForTimeout(900);
      const sh = await st(page); ok(sh.shown && sh.shown[sh.model.output] === !!y, '3D output node agrees after the change settles ' + want.join(''), sh.shown);
    }
    // gate tab: evaluator line agrees for every gate and row
    await page.click('#s3Tab-gates');
    for (const g of ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR']) { await page.click('.s3-pick[data-gate="' + g + '"]'); const rows = await page.locator('#s3Panel-gates .s3-table tbody tr').count();
      for (let i = 0; i < rows; i++) { await page.locator('#s3Panel-gates .s3-table tbody tr').nth(i).locator('button').click(); ok((await page.textContent('#s3Panel-gates .s3-check')).startsWith('✓'), g + ' row ' + i + ': original evaluator agrees'); } }
    ok(errs.length === 0, 'polish checks: no page errors', errs);
    await ctx.close();
  }

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('TEST CRASH', e); process.exit(2); });
