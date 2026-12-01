/* ==========================================================================
   3d-studio.js  -  3D Logic Studio loader (the only 3D file loaded up front)
   Tiny on purpose. The heavy files (3d-logic, 3d-engine, 3d-gates, 3d-ui) are
   fetched only when the #studio-3d section is opened, and everything they
   start is stopped again when you leave it. If they cannot be loaded the
   section shows a message and the rest of the site is unaffected.
   ========================================================================== */
(function () {
  'use strict';
  const VIEW = 'studio3d', FILES = ['3d-logic.js', '3d-engine.js', '3d-gates.js', '3d-ui.js'];
  let loaded = false, loading = null, active = false;
  const $ = (id) => document.getElementById(id);

  function status(text, kind) {
    const el = $('s3Status'); if (!el) return;
    el.textContent = text || ''; el.className = 's3-msg' + (kind ? ' ' + kind : ''); el.hidden = !text;
    if (kind === 'loading') { const sp = document.createElement('span'); sp.className = 's3-spin'; sp.setAttribute('aria-hidden', 'true'); el.prepend(sp); }
  }
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = false; s.setAttribute('data-3d', '1');
      s.onload = resolve; s.onerror = () => { s.remove(); reject(new Error('could not load ' + src)); };
      document.head.appendChild(s);
    });
  }
  function ensure() {
    if (loaded) return Promise.resolve();
    if (!loading) {
      loading = FILES.reduce((p, f) => p.then(() => loadScript(f)), Promise.resolve())
        .then(() => { if (!window.BLA_3D_UI) throw new Error('the 3D files did not start'); loaded = true; })
        .catch((e) => { loading = null; throw e; });
    }
    return loading;
  }
  function open() {
    active = true;
    if (!loaded) status('Loading the 3D Studio…', 'loading');
    ensure().then(() => { if (!active) return; status(''); window.BLA_3D_UI.open(); })
      .catch((e) => { if (active) status('The 3D Studio could not be loaded (' + e.message + '). Check that all project files are in the same folder. The rest of the site still works.', 'error'); });
  }
  function close() {
    active = false;
    if (window.BLA_3D_UI) window.BLA_3D_UI.close();
  }
  document.addEventListener('bla:view', (e) => { if (e.detail && e.detail.name === VIEW) open(); else if (active) close(); });
  const v = $('view-' + VIEW);
  if (v && !v.hidden) open();
  window.BLA_3D_LOADER = { isLoaded: () => loaded, isActive: () => active };
})();
