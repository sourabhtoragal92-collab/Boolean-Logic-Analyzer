/* ==========================================================================
   p2-nav.js  -  Phase 2 Batch 1: navigation shared by all views
   Adds an app bar to the new views and a tools bar (links to every section)
   to the new views and to the original solver view. It does not change any
   existing button; theme, guide and sign-in/out just forward to the originals.
   ========================================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  /* ---------- shared helpers for the Phase 2 modules (window.BLA_P2) ---------- */
  const P2 = (window.BLA_P2 = window.BLA_P2 || {});
  P2.theme = () => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  P2.pal = () => (P2.theme() === 'light' ? window.BLA2.PALETTE_LIGHT : window.BLA2.PALETTE_DARK);
  const themeCbs = [];
  P2.onTheme = (f) => themeCbs.push(f);
  P2.toast = (m, t, ms) => { if (window.BLA_UI) window.BLA_UI.toast(m, t, ms); };
  /* tiny element builder: h('div', {class:'x', onclick:fn}, child, 'text', ...) */
  P2.h = function (tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach((k) => {
      const v = attrs[k];
      if (v === false || v == null) return;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (let i = 2; i < arguments.length; i++) {
      const c = arguments[i];
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  };
  P2.copy = async function (text, okMsg) {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else throw new Error('no clipboard api');
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand && document.execCommand('copy');
        ta.remove();
        if (!ok) throw new Error('copy failed');
      } catch (e2) { P2.toast('Could not copy automatically. Please select the text and copy it manually.', 'error'); return false; }
    }
    P2.toast(okMsg || 'Copied', 'success');
    return true;
  };
  P2.download = function (name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  P2.go = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
  const LINKS = [
    ['#dashboard', 'Dashboard'], ['#app', 'Solver'], ['#learn', 'Learn'], ['#explainer', 'Explainer'],
    ['#diagram', 'Diagram'], ['#kmap-lab', 'K-map Lab'], ['#simulator', 'Simulator'],
    ['#laws', 'Laws'], ['#sop-pos', 'SOP/POS'], ['#nand-nor', 'NAND/NOR'], ['#kmap-5-6', '5-6 var K-map'],
    ['#arena', 'Practice'], ['#equivalence', 'Equivalence'], ['#verilog', 'Verilog'],
    ['#studio-3d', '3D Studio'],
  ];
  const BRAND = '<svg viewBox="0 0 48 48" fill="none" stroke="#5ff0c8" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14h8M6 34h8M34 24h8"/><path d="M14 10h10a14 14 0 0 1 0 28H14z" stroke="#3ad6f0"/></svg>';
  const SUN = '<svg class="ico-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg class="ico-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  function subnav() {
    const nav = document.createElement('nav');
    nav.className = 'p2-subnav';
    nav.setAttribute('aria-label', 'Sections');
    const ul = document.createElement('div');
    ul.className = 'p2-sublinks';
    LINKS.forEach(([href, label]) => {
      const a = document.createElement('a');
      a.href = href; a.textContent = label; a.className = 'p2-link';
      ul.appendChild(a);
    });
    nav.appendChild(ul);
    return nav;
  }

  function appbar() {
    const bar = document.createElement('nav');
    bar.className = 'appbar p2-appbar';
    bar.setAttribute('aria-label', 'Application');
    bar.innerHTML =
      '<a class="brand" href="#home" aria-label="Back to the welcome page"><span class="brand-logo" aria-hidden="true">' + BRAND + '</span><span class="brand-text">Boolean Logic Analyzer</span></a>' +
      '<div class="appbar-actions">' +
      '<button type="button" class="btn small ghost" data-p2-guide><span class="lbl-long">Quick </span>Guide</button>' +
      '<button type="button" class="btn small theme-toggle" aria-label="Switch theme" aria-pressed="false">' + SUN + MOON + '</button>' +
      '<span class="p2-account"></span></div>';
    return bar;
  }

  function build() {
    document.querySelectorAll('.p2-view').forEach((view) => {
      view.insertBefore(subnav(), view.firstChild);
      view.insertBefore(appbar(), view.firstChild);
    });
    // original solver view: add the tools bar under its own app bar
    const app = $('view-app');
    const bar = app && app.querySelector('.appbar');
    if (bar) bar.after(subnav());

    // brand links go to the welcome page like the original ones do
    document.querySelectorAll('.p2-appbar .brand').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      if (location.hash === '#home') window.scrollTo(0, 0); else location.hash = '#home';
    }));
    // forward to the original, already-wired controls
    document.querySelectorAll('[data-p2-guide]').forEach((b) => b.addEventListener('click', () => {
      const g = document.querySelector('[data-open-guide]'); if (g) g.click();
    }));
    document.querySelectorAll('.p2-appbar .theme-toggle').forEach((b) => b.addEventListener('click', () => {
      const t = document.querySelector('#view-landing .theme-toggle'); if (t) t.click();
    }));
    syncTheme();
    renderAccount();
    markActive();
  }

  function syncTheme() {
    const dark = document.documentElement.getAttribute('data-theme') !== 'light';
    document.querySelectorAll('.p2-appbar .theme-toggle').forEach((b) => {
      b.setAttribute('aria-pressed', dark ? 'true' : 'false');
      b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      b.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    });
  }

  /* Account area: mirrors the original sign-in state and forwards clicks */
  function renderAccount() {
    const user = window.BLA_STATE && window.BLA_STATE.user;
    document.querySelectorAll('.p2-account').forEach((slot) => {
      slot.replaceChildren();
      if (user) {
        const chip = document.createElement('span');
        chip.className = 'p2-user';
        const name = document.createElement('strong');
        name.textContent = user.name || user.email || 'Signed in';
        chip.appendChild(name);
        const out = document.createElement('button');
        out.type = 'button'; out.className = 'btn small'; out.textContent = 'Sign out';
        out.addEventListener('click', () => { const b = $('signOutBtn'); if (b) b.click(); });
        slot.append(chip, out);
      } else {
        const g = document.createElement('span'); g.className = 'guest-chip'; g.textContent = 'Guest';
        const inn = document.createElement('button');
        inn.type = 'button'; inn.className = 'btn small'; inn.textContent = 'Sign in';
        inn.addEventListener('click', () => { const b = $('appSignIn'); if (b) b.click(); });
        slot.append(g, inn);
      }
    });
  }

  function markActive() {
    const h = location.hash || '#home';
    document.querySelectorAll('.p2-link').forEach((a) => {
      if (a.getAttribute('href') === h) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  function init() {
    build();
    window.addEventListener('hashchange', markActive);
    new MutationObserver(() => { syncTheme(); themeCbs.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    // sign-in state changes are reflected by the original user chip
    const chip = $('userChip');
    if (chip) new MutationObserver(renderAccount).observe(chip, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });
    document.addEventListener('bla:view', () => { renderAccount(); markActive(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
