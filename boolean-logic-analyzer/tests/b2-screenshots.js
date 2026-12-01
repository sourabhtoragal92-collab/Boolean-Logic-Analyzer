// Takes the Batch 2 screenshots in a real dark theme and a light theme. Run with the server on 8766.
const { chromium } = require('playwright'); const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8766/index.html', OUT = path.join(__dirname, 'screenshots-batch2');
(async () => {
  const b = await chromium.launch();
  for (const theme of ['dark', 'light']) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript((t) => { try { localStorage.setItem('bla.theme', t); } catch (e) {} }, theme);
    const p = await ctx.newPage(); await p.goto(BASE); await p.waitForTimeout(400);
    const go = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(250); };
    const th = await p.evaluate(() => document.documentElement.getAttribute('data-theme')); console.log(theme, '->', th);
    await go('#dashboard'); await p.screenshot({ path: `${OUT}/dashboard-${theme}.png`, fullPage: true });
    await go('#laws'); await p.click('#lwTabPlay'); await p.fill('#lwInput', "(AB)'+C"); await p.click('#lwLoad'); await p.locator('#lwApps .b2-app', { hasText: "(XY)' = X' + Y'" }).first().click(); await p.screenshot({ path: `${OUT}/laws-${theme}.png`, fullPage: true });
    await go('#sop-pos'); await p.fill('#spExpr', "AB+A'C"); await p.click('#spGo'); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/sopos-${theme}.png`, fullPage: true });
    await go('#nand-nor'); await p.fill('#nnInput', "AB+A'C"); await p.click('#nnGo'); await p.click('#nnOut .seg button[data-value="cmp"]'); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/nandnor-compare-${theme}.png`, fullPage: true });
    await go('#kmap-5-6'); await p.locator('[data-k5="5|0,1,16,17,5|"]').click(); await p.waitForTimeout(300); await p.locator('#k5Out .b2-cell[data-m="13"]').click(); await p.screenshot({ path: `${OUT}/kmap5-${theme}.png`, fullPage: true });
    await go('#arena'); await p.click('#arStart'); await p.waitForTimeout(300); await p.locator('#arPlay .b2-opt, #arPlay .b2-answer').first().click(); await p.screenshot({ path: `${OUT}/arena-${theme}.png`, fullPage: true });
    await go('#equivalence'); await p.locator('[data-eq="A+B|AB"]').click(); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/equiv-${theme}.png`, fullPage: true });
    await go('#verilog'); await p.fill('#vgInput', "AB+A'C"); await p.click('#vgGo'); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/verilog-${theme}.png`, fullPage: true });
    await ctx.close();
  }
  await b.close();
})();
