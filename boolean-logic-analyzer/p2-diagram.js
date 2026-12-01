/* ==========================================================================
   p2-diagram.js  -  Logic Gate Diagram Generator (UI)
   The circuit is built from the parsed expression (BLA2.circuitFromExpression),
   laid out and drawn as SVG by BLA2.renderCircuitSVG. The page also checks the
   finished circuit against the original parser on every input combination.
   ========================================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const P2 = window.BLA_P2, h = P2.h, B = () => window.BLA2;
  if (!$('dgInput')) return;

  let st = null;           // { tree, lay, vars, text, env|null, last }
  let lastEnv = {};

  function showMsg(text, level) { const m = $('dgMsg'); m.textContent = text; m.className = 'msg ' + (level === 'warning' ? 'warn' : 'error'); m.hidden = false; }
  function hideMsg() { $('dgMsg').hidden = true; }

  function draw() {
    if (!st) return;
    $('dgSvg').innerHTML = B().renderCircuitSVG(st.lay, P2.pal(), st.env, { aria: 'Logic circuit for ' + st.text });
  }

  function renderSwitches() {
    const box = $('dgSwitches'); box.replaceChildren();
    st.vars.forEach((v) => {
      const on = !!(st.env && st.env[v]);
      const b = h('button', { type: 'button', class: 'sw' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': 'Input ' + v },
        h('span', { class: 'sw-name' }, v), h('span', { class: 'sw-val' }, st.env ? (on ? '1' : '0') : '–'));
      b.addEventListener('click', () => {
        st.env = Object.assign({}, st.env || lastEnv);
        st.env[v] = !st.env[v];
        lastEnv = st.env;
        renderSwitches(); draw(); updateOut();
      });
      box.appendChild(b);
    });
    $('dgNoTest').hidden = !st.env;
  }

  function updateOut() {
    if (st.env) {
      const out = B().evalCircuit(st.tree, st.env);
      $('dgVerify').className = 'status';
      $('dgVerify').textContent = verifyText() + '  Current output F = ' + (out ? 1 : 0) + '.';
    } else $('dgVerify').textContent = verifyText();
  }
  function verifyText() { return st.verify; }

  function generate() {
    hideMsg();
    let c;
    try { c = B().circuitFromExpression($('dgInput').value); }
    catch (e) {
      $('dgOut').hidden = true; st = null;
      if (B().isBooleanError(e)) showMsg(e.message, e.level); else { console.error(e); showMsg('Could not build the circuit: ' + e.message, 'error'); }
      return;
    }
    const lay = B().layoutCircuit(c.tree);
    // independent check: circuit gate-by-gate vs. the original parser/evaluator
    let ok = true;
    const total = 1 << c.vars.length;
    for (let m = 0; m < total; m++) {
      const env = envFor(c.vars, m);
      if (B().evalCircuit(c.tree, env) !== evaluate(c.parsed, env)) { ok = false; break; }
    }
    const counts = B().gateCounts(c.tree);
    const gcText = Object.keys(counts).map((g) => counts[g] + ' ' + g).join(', ') || 'no gates (the output is wired straight to the input)';
    st = { tree: c.tree, lay, vars: c.vars, text: c.text, env: null,
      verify: ok ? `Checked: the circuit gives the same output as the expression for all ${total} input combination${total === 1 ? '' : 's'}.` : 'Warning: the circuit did not match the expression.' };
    $('dgSummary').textContent = `F = ${c.text}.  Inputs: ${c.vars.join(', ') || 'none'}.  Gates: ${gcText}.`;
    $('dgOut').hidden = false;
    lastEnv = {}; c.vars.forEach((v) => { lastEnv[v] = false; });
    renderSwitches(); draw(); updateOut();
    P2.toast('Diagram generated', 'success', 1500);
  }

  function reset() { $('dgInput').value = ''; $('dgOut').hidden = true; st = null; hideMsg(); $('dgInput').focus(); }

  function svgText(light) {
    return B().renderCircuitSVG(st.lay, light ? B().PALETTE_LIGHT : P2.pal(), null, { aria: 'Logic circuit for ' + st.text });
  }
  function exportSvg() {
    if (!st) return P2.toast('Generate a diagram first.', 'warn');
    P2.download('logic-diagram.svg', new Blob([svgText(true)], { type: 'image/svg+xml;charset=utf-8' }));
    P2.toast('Saved logic-diagram.svg', 'success');
  }
  function exportPng() {
    if (!st) return P2.toast('Generate a diagram first.', 'warn');
    const svg = svgText(true);
    const img = new Image();
    img.onload = () => {
      try {
        const sc = 2, cv = document.createElement('canvas');
        cv.width = img.width * sc; cv.height = img.height * sc;
        const cx = cv.getContext('2d'); cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height); cx.scale(sc, sc); cx.drawImage(img, 0, 0);
        cv.toBlob((b) => { if (!b) return P2.toast('PNG export is not supported here. Use Download SVG.', 'error'); P2.download('logic-diagram.png', b); P2.toast('Saved logic-diagram.png', 'success'); }, 'image/png');
      } catch (e) { P2.toast('PNG export is not supported here. Use Download SVG.', 'error'); }
    };
    img.onerror = () => P2.toast('PNG export failed. Use Download SVG.', 'error');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  $('dgBtn').addEventListener('click', generate);
  $('dgRegen').addEventListener('click', generate);       // rebuilds from the current text and resets the test inputs
  $('dgClear').addEventListener('click', reset);
  $('dgInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') generate(); });
  $('dgSvgBtn').addEventListener('click', exportSvg);
  $('dgPngBtn').addEventListener('click', exportPng);
  $('dgNoTest').addEventListener('click', () => { if (!st) return; lastEnv = st.env || lastEnv; st.env = null; renderSwitches(); draw(); updateOut(); });
  document.querySelectorAll('[data-dg]').forEach((b) => b.addEventListener('click', () => { $('dgInput').value = b.getAttribute('data-dg'); generate(); }));
  P2.onTheme(draw);
  P2.openDiagram = (expr) => { $('dgInput').value = expr; generate(); };
})();
