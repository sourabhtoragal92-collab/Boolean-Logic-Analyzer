/* ==========================================================================
   auth.js  -  real Firebase Authentication (Google + GitHub popup sign-in; email/password lives in auth-email.js)

   - Reads its settings from firebase-config.js (never contains secrets).
   - The Firebase SDK is loaded from Google's CDN only when the config has been
     filled in, so the site works fully offline / unconfigured as a guest.
   - Nothing here fakes a login: if Firebase is not configured, or the page is
     opened as a plain file, it says so and keeps guest access working.
   - OAuth sign-in needs http://localhost or https:// (not file://).
   ========================================================================== */
(function () {
  'use strict';

  const UI = window.BLA_UI;
  const STATE = window.BLA_STATE;
  if (!UI || !STATE) { console.error('auth.js: features.js did not load.'); return; }

  const $ = (id) => document.getElementById(id);
  const cfg = window.FIREBASE_CONFIG || {};
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

  const isPlaceholder = (v) => !v || /^\s*$/.test(v) || /^YOUR_|YOUR_PROJECT_ID|^<|REPLACE/i.test(String(v));
  const configured = !['apiKey', 'authDomain', 'projectId', 'appId'].some((k) => isPlaceholder(cfg[k]));
  const httpOk = location.protocol === 'http:' || location.protocol === 'https:';

  STATE.configured = configured;
  STATE.canSignIn = configured && httpOk;
  if (configured && !httpOk) {
    STATE.note = 'Sign-in needs http://localhost or https://, but this page was opened as a file. Run a local server (see README.md).';
  }

  let fb = null;          // loaded Firebase modules + auth instance
  let loading = null;

  function loadFirebase() {
    if (fb) return Promise.resolve(fb);
    if (loading) return loading;
    loading = Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js')])
      .then(([appM, authM]) => {
        const app = appM.initializeApp(cfg);
        fb = Object.assign({ auth: authM.getAuth(app) }, authM);
        return fb;
      })
      .catch((e) => { loading = null; throw e; });
    return loading;
  }

  function toUser(u) {
    if (!u) return null;
    const p = (u.providerData && u.providerData[0]) || {};
    return {
      uid: u.uid,
      name: u.displayName || p.displayName || '',
      email: u.email || p.email || '',
      photo: u.photoURL || p.photoURL || '',
      provider: p.providerId || '',
    };
  }

  const ERRORS = {
    'auth/popup-closed-by-user': 'The sign-in window was closed before finishing.',
    'auth/cancelled-popup-request': 'Another sign-in window was already open. Please try again.',
    'auth/popup-blocked': 'Your browser blocked the sign-in pop-up. Allow pop-ups for this site and try again.',
    'auth/unauthorized-domain': 'This domain is not authorised in Firebase. Add it under Authentication > Settings > Authorized domains (see SETUP_AUTH.md).',
    'auth/operation-not-allowed': 'This sign-in method is not enabled in the Firebase console yet (Authentication > Sign-in method).',
    'auth/account-exists-with-different-credential': 'An account with this email already exists using a different sign-in method. Sign in with the method you used first (for example Google).',
    'auth/network-request-failed': 'Network error. Check your internet connection and try again.',
    'auth/invalid-api-key': 'The Firebase API key in firebase-config.js is not valid.',
    'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'The Firebase API key in firebase-config.js is not valid.',
    'auth/configuration-not-found': 'Firebase Authentication has not been set up for this project yet (click "Get started" in Authentication).',
    'auth/internal-error': 'Firebase reported an internal error. Check firebase-config.js and the OAuth settings in SETUP_AUTH.md.',
    'auth/web-storage-unsupported': 'This browser blocks the storage Firebase needs. Enable cookies / site data and try again.',
  };

  function setBusy(busy) {
    ['googleBtn', 'githubBtn', 'eaSubmit'].forEach((id) => { $(id).disabled = busy; $(id).setAttribute('aria-busy', busy ? 'true' : 'false'); });
  }

  async function signIn(kind) {
    UI.setAuthStatus('', '');
    if (!configured) {
      UI.setAuthStatus('Firebase is not configured yet. Open firebase-config.js and follow SETUP_AUTH.md. You can continue as a guest meanwhile.', 'error');
      UI.toast('Sign-in is not configured yet.', 'warn');
      return;
    }
    if (!httpOk) {
      UI.setAuthStatus(STATE.note, 'error');
      return;
    }
    setBusy(true);
    UI.setAuthStatus('Opening ' + (kind === 'google' ? 'Google' : 'GitHub') + '\u2026', '');
    try {
      const f = await loadFirebase();
      const provider = kind === 'google' ? new f.GoogleAuthProvider() : new f.GithubAuthProvider();
      if (kind === 'google') provider.setCustomParameters({ prompt: 'select_account' });
      await f.signInWithPopup(f.auth, provider);
      // onAuthStateChanged updates STATE.user and the UI.
      UI.closeSignIn();
      UI.toast('Signed in successfully.', 'success');
      UI.go('dashboard');
    } catch (e) {
      console.error('Sign-in error:', e && e.code, e);
      const msg = (e && ERRORS[e.code]) || (e && e.code && /^auth\//.test(e.code)
        ? 'Sign-in failed (' + e.code + ').'
        : 'Could not load Firebase. Check your internet connection and try again.');
      UI.setAuthStatus(msg, 'error');
      UI.toast(msg, 'error', 6500);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    try {
      if (fb) await fb.signOut(fb.auth);
      UI.toast('Signed out.', 'success');
      UI.go('landing');
    } catch (e) {
      console.error(e);
      UI.toast('Could not sign out. Please try again.', 'error');
    }
  }

  $('googleBtn').addEventListener('click', () => signIn('google'));
  $('githubBtn').addEventListener('click', () => signIn('github'));
  $('signOutBtn').addEventListener('click', signOut);
  // loadFirebase/toUser are shared with auth-email.js so there is only ONE Firebase app and ONE auth listener.
  window.BLA_AUTH = { signIn, signOut, loadFirebase, toUser, configured, httpOk, ERRORS };

  /* ---- start-up: restore a previous session if Firebase is usable ---- */
  if (!STATE.canSignIn) {
    STATE.ready = true;
    UI.renderAuthUI();
  } else {
    loadFirebase().then((f) => {
      f.onAuthStateChanged(f.auth, (u) => {
        STATE.user = toUser(u);
        STATE.ready = true;
        STATE.note = '';
        UI.renderAuthUI();
      }, (err) => {
        console.error(err);
        STATE.ready = true;
        STATE.note = 'Could not check sign-in status.';
        UI.renderAuthUI();
      });
    }).catch((e) => {
      console.error('Firebase SDK failed to load:', e);
      STATE.ready = true;
      STATE.canSignIn = false;      // never lock people out because the CDN is unreachable
      STATE.note = 'Could not load the Firebase sign-in library (are you offline?).';
      UI.renderAuthUI();
    });
  }
})();
