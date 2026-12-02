/* ==========================================================================
   auth-email.js  -  Email/Password registration, login and password reset.

   - Uses the SAME Firebase app/auth instance as auth.js (BLA_AUTH.loadFirebase),
     so there is one initialisation and one onAuthStateChanged listener.
   - Passwords are only ever passed to Firebase Authentication. They are never
     stored in Firestore, localStorage or anywhere else.
   - Google / GitHub / Guest are untouched.
   ========================================================================== */
(function () {
  'use strict';
  const UI = window.BLA_UI, STATE = window.BLA_STATE, A = window.BLA_AUTH;
  if (!UI || !STATE || !A) return;
  const $ = (id) => document.getElementById(id);
  if (!$('emailAuth')) return;

  const TEXT = {
    login:    { title: 'Log in with email', btn: 'Log in' },
    register: { title: 'Create a new account', btn: 'Create account' },
    reset:    { title: 'Reset your password', btn: 'Send reset email' },
  };
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const MIN_PASS = 6;      // Firebase's own minimum
  let mode = 'login';
  let busy = false;

  const MSG = Object.assign({}, A.ERRORS, {
    'auth/email-already-in-use': 'An account with this email already exists. Log in instead, or use "Forgot password?". If you signed up with Google, use "Continue with Google".',
    'auth/invalid-email': 'That email address is not valid.',
    'auth/weak-password': 'Password is too weak. Use at least ' + MIN_PASS + ' characters.',
    'auth/user-not-found': 'No account was found for this email. Check the address or create a new account.',
    'auth/wrong-password': 'Incorrect password. Try again or use "Forgot password?".',
    'auth/invalid-credential': 'Incorrect email or password. If you have no account yet, choose "Create new account".',
    'auth/invalid-login-credentials': 'Incorrect email or password. If you have no account yet, choose "Create new account".',
    'auth/missing-password': 'Please enter your password.',
    'auth/user-disabled': 'This account has been disabled.',
    'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
    'auth/operation-not-allowed': 'Email/Password sign-in is not enabled in the Firebase console (Authentication > Sign-in method).',
  });

  function status(text, kind) {
    const el = $('eaStatus');
    el.textContent = text || '';
    el.className = 'ea-status' + (kind ? ' ' + kind : '');
  }
  function setMode(m) {
    mode = m;
    $('emailAuth').dataset.mode = m;
    $('eaTitle').textContent = TEXT[m].title;
    $('eaSubmit').textContent = TEXT[m].btn;
    $('eaNameRow').hidden = m !== 'register';
    $('eaConfirmRow').hidden = m !== 'register';
    $('eaPassRow').hidden = m === 'reset';
    $('eaForgot').hidden = m !== 'login';
    $('eaToRegister').hidden = m === 'register';
    $('eaToLogin').hidden = m === 'login';
    $('eaPass').autocomplete = m === 'register' ? 'new-password' : 'current-password';
    status('', '');
  }
  function busyState(b) {
    busy = b;
    $('eaSubmit').disabled = b;
    $('eaSubmit').setAttribute('aria-busy', b ? 'true' : 'false');
  }
  function friendly(e) {
    console.error('Email auth error:', e && e.code, e);
    if (e && MSG[e.code]) return MSG[e.code];
    if (e && e.code && /^auth\//.test(e.code)) return 'Something went wrong (' + e.code + ').';
    return 'Could not load Firebase. Check your internet connection and try again.';
  }

  function validate() {
    const name = $('eaName').value.trim(), email = $('eaEmail').value.trim();
    const pass = $('eaPass').value, conf = $('eaConfirm').value;
    if (mode === 'register' && !name) return ['Please enter your full name or a username.', 'eaName'];
    if (mode === 'register' && name.length < 2) return ['Your name must have at least 2 characters.', 'eaName'];
    if (!email) return ['Please enter your email address.', 'eaEmail'];
    if (!EMAIL_RE.test(email)) return ['That email address does not look valid (example: name@example.com).', 'eaEmail'];
    if (mode === 'reset') return null;
    if (!pass) return ['Please enter your password.', 'eaPass'];
    if (mode === 'register') {
      if (pass.length < MIN_PASS) return ['Password must be at least ' + MIN_PASS + ' characters.', 'eaPass'];
      if (!conf) return ['Please confirm your password.', 'eaConfirm'];
      if (pass !== conf) return ['The two passwords do not match.', 'eaConfirm'];
    }
    return null;
  }

  async function submit(ev) {
    ev.preventDefault();
    if (busy) return;
    UI.setAuthStatus('', '');
    status('', '');
    if (!A.configured) { status('Firebase is not configured yet (see SETUP_AUTH.md). You can continue as a guest.', 'error'); return; }
    if (!A.httpOk) { status(STATE.note || 'Sign-in needs http://localhost or https://.', 'error'); return; }
    const bad = validate();
    if (bad) { status(bad[0], 'error'); $(bad[1]).focus(); return; }
    const email = $('eaEmail').value.trim(), pass = $('eaPass').value;
    busyState(true);
    try {
      const f = await A.loadFirebase();
      if (mode === 'register') {
        status('Creating your account…', '');
        const cred = await f.createUserWithEmailAndPassword(f.auth, email, pass);
        await f.updateProfile(cred.user, { displayName: $('eaName').value.trim() });
        // onAuthStateChanged ran before the name was saved, so refresh what the UI shows.
        STATE.user = A.toUser(f.auth.currentUser);
        UI.renderAuthUI();
        finish('Account created. Welcome, ' + $('eaName').value.trim() + '!');
      } else if (mode === 'login') {
        status('Logging in…', '');
        await f.signInWithEmailAndPassword(f.auth, email, pass);
        finish('Logged in successfully.');
      } else {
        status('Sending…', '');
        await f.sendPasswordResetEmail(f.auth, email);
        // Firebase may not reveal whether the address is registered, so the wording stays neutral.
        status('If an account exists for ' + email + ', a password reset email has been sent. Check your inbox and spam folder.', 'ok');
        UI.toast('Password reset email requested.', 'success');
      }
    } catch (e) {
      status(friendly(e), 'error');
    } finally {
      busyState(false);
    }
  }
  function finish(msg) {
    ['eaName', 'eaEmail', 'eaPass', 'eaConfirm'].forEach((id) => { $(id).value = ''; });   // never keep the password in the page
    status('', '');
    UI.closeSignIn();
    UI.toast(msg, 'success');
    UI.go('dashboard');
  }

  $('eaForm').addEventListener('submit', submit);
  $('eaToRegister').addEventListener('click', () => setMode('register'));
  $('eaToLogin').addEventListener('click', () => setMode('login'));
  $('eaForgot').addEventListener('click', () => {
    const typed = $('eaEmail').value;
    setMode('reset');
    $('eaEmail').value = typed;
  });
  setMode('login');
})();
