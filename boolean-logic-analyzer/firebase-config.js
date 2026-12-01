/* ==========================================================================
   firebase-config.js  -  the ONLY file you edit to turn on real sign-in.
   See SETUP_AUTH.md for the step-by-step Firebase setup.

   SECURITY NOTES
   - The values below are Firebase *web app* settings. They identify your
     project and are safe to be public (security comes from Firebase's
     "Authorized domains" list), but keep them in this file only.
   - NEVER put a GitHub client secret (or any secret) in this file or in any
     frontend code. The GitHub secret is pasted into the Firebase Console only.
   ========================================================================== */

/* If true, visitors must sign in before the solver opens (no guest access).
   Keep this FALSE until Google/GitHub sign-in has been configured and tested.
   (Even when set to true, it is ignored while Firebase is not configured, so
   the site never locks you out.) */
window.APP_CONFIG = {
  REQUIRE_LOGIN: false
};

/* Replace each YOUR_... value with the one from Firebase Console ->
   Project settings -> General -> Your apps -> Web app -> SDK setup (Config).
   While the values still start with "YOUR_", the site shows a "sign-in is not
   configured" message and guest access keeps working. */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyBSB0zj6QN1b0CdtBGAGV05CXrWPUPuhj8",
  authDomain: "boolean-logic-analyzer.firebaseapp.com",
  projectId: "boolean-logic-analyzer",
  storageBucket: "boolean-logic-analyzer.firebasestorage.app",
  messagingSenderId: "707878045433",
  appId: "1:707878045433:web:8bd0ecaef423ea4b8bc428",
  measurementId: "G-C7DQXWXFSZ"
  // storageBucket, messagingSenderId, measurementId are not needed for sign-in.
};
