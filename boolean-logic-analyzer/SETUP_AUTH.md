# Setting up real Google + GitHub sign-in (Firebase Authentication)

Until you do this, the site works fully **as a guest** and shows
"Sign-in is not configured yet". Nothing is faked. Allow ~15 minutes.

## Security rules (read first)
- **Never** put a GitHub *client secret* in any `.js`/`.html` file. It is pasted into the Firebase Console only.
- The Firebase web config in `firebase-config.js` (apiKey, projectId...) is **not secret**; it only identifies your project. Protection comes from Firebase's *Authorized domains* list.
- OAuth pop-ups only work on **`http://localhost`** or **`https://`**, not when double-clicking `index.html` (`file://`).

## 1. Create the Firebase project
1. Go to https://console.firebase.google.com -> **Add project** (Analytics not needed).
2. **Build -> Authentication -> Get started**.
3. Project settings (gear) -> **General** -> *Your apps* -> **Web (`</>`)** -> register an app (no hosting needed).
4. Copy the `firebaseConfig` values into **`firebase-config.js`**: `apiKey`, `authDomain`, `projectId`, `appId`.

## 2. Enable Google
Authentication -> **Sign-in method** -> **Google** -> Enable -> choose a support email -> Save.

## 3. Enable GitHub
1. On GitHub: **Settings -> Developer settings -> OAuth Apps -> New OAuth App**.
   - Homepage URL: `http://localhost:8000` (or your real site later)
   - **Authorization callback URL:** copy it from the Firebase GitHub provider dialog. It looks like
     `https://YOUR_PROJECT_ID.firebaseapp.com/__/auth/handler`
2. Create the app, copy the **Client ID**, click **Generate a new client secret**, copy the **Client secret**.
3. Firebase -> Authentication -> Sign-in method -> **GitHub** -> Enable -> paste Client ID + Client secret -> Save.
   (The secret lives only inside Firebase. Do not put it anywhere in this project.)

## 4. Authorized domains
Authentication -> **Settings -> Authorized domains**. `localhost` is there by default.
When you publish the site, add its domain (e.g. `yourname.github.io`).

## 5. Run locally and test
```
cd boolean-logic-analyzer
python -m http.server 8000        # (or: python3 ...)
```
Open **http://localhost:8000** -> *Sign in* -> *Continue with Google / GitHub*.
After success you land in the solver and your name/email appear in the top bar; *Sign out* returns to the welcome page.

## 6. Optional: require login
In `firebase-config.js` set `REQUIRE_LOGIN: true`. Guest access is then hidden and `#app` is blocked until sign-in.
It is **ignored while Firebase is unconfigured** (so you can never lock yourself out). Keep it `false` for the demo unless you have tested sign-in.

## Troubleshooting
| Message | Fix |
|---|---|
| "Sign-in is not configured yet" | `firebase-config.js` still has `YOUR_...` values |
| `auth/unauthorized-domain` | Add the domain in Authorized domains |
| `auth/operation-not-allowed` | Enable that provider in Sign-in method |
| `auth/popup-blocked` | Allow pop-ups for the site |
| `auth/account-exists-with-different-credential` | Same email already used with the other provider; sign in with that one |
| GitHub: "redirect_uri mismatch" | Callback URL on GitHub must exactly equal the one Firebase shows |
| "Could not load the Firebase sign-in library" | No internet / CDN blocked; guest access still works |

---

## Email / Password sign-in (Assignment 12)

Registration, login and "Forgot password?" are in the same sign-in dialog (code: `auth-email.js`, style: `auth-email.css`).

1. Firebase Console -> Authentication -> Sign-in method -> **Email/Password** must be enabled (it already is for this project).
2. Registration uses `createUserWithEmailAndPassword()` and then `updateProfile()` to save the name. New accounts appear in Authentication -> Users.
3. Login uses `signInWithEmailAndPassword()`; "Forgot password?" uses `sendPasswordResetEmail()`.
4. Passwords are only sent to Firebase Authentication. They are not stored in Firestore, localStorage or anywhere in this site.
5. `firebase-config.js` is unchanged by this upgrade. Keep your real values there (the same ones Google sign-in already uses).
6. Tests: `node tests/auth-email-browser-tests.js` (uses a mocked Firebase, so it needs no network or real account).
