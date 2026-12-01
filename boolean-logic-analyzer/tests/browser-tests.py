"""Browser tests (Playwright / Chromium). Run from the project folder: python3 -m http.server 8765 &  then  python3 tests/browser-tests.py"""
import json, re, sys, os
from playwright.sync_api import sync_playwright, expect

BASE = "http://localhost:8765/index.html"
HERE = os.path.dirname(os.path.abspath(__file__))
FILE_URL = "file://" + os.path.join(HERE, "..", "index.html")
SHOTS = os.path.join(HERE, "screenshots"); os.makedirs(SHOTS, exist_ok=True)
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond), extra))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if (extra and not cond) else ""))

IGNORE = re.compile(r"fonts\.(googleapis|gstatic)|ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|CONNECTION|FAILED|BLOCKED|TUNNEL)|Failed to load resource|gstatic\.com/firebasejs", re.I)
def attach(pg, bucket):
    pg.on("pageerror", lambda e: bucket.append("PAGEERROR: " + str(e)))
    pg.on("console", lambda m: bucket.append("CONSOLE: " + m.text) if m.type == "error" and not IGNORE.search(m.text) else None)

MOCK_APP = "export function initializeApp(c){return {c}}"
MOCK_AUTH = """
let user = JSON.parse(sessionStorage.getItem('mockuser')||'null'); const ls=[];
export function getAuth(){return {}}
export class GoogleAuthProvider{constructor(){this.providerId='google.com'} setCustomParameters(){}}
export class GithubAuthProvider{constructor(){this.providerId='github.com'}}
export function onAuthStateChanged(a,cb){ls.push(cb); setTimeout(()=>cb(user),20); return ()=>{}}
export async function signInWithPopup(a,p){
  if(window.__mockFail){const e=new Error('x'); e.code=window.__mockFail; throw e;}
  user={uid:'u1',displayName:'Test <b>User</b>',email:'test@example.com',photoURL:'',providerData:[{providerId:p.providerId}]};
  sessionStorage.setItem('mockuser',JSON.stringify(user)); ls.forEach(l=>l(user)); return {user}}
export async function signOut(){user=null; sessionStorage.removeItem('mockuser'); ls.forEach(l=>l(null))}
"""
def mock_firebase(ctx, require_login=False, configured=True):
    def cfg(route):
        body = ("window.APP_CONFIG={REQUIRE_LOGIN:%s};" % ("true" if require_login else "false")) + (
            "window.FIREBASE_CONFIG={apiKey:'k',authDomain:'x.firebaseapp.com',projectId:'x',appId:'1'};" if configured else
            "window.FIREBASE_CONFIG={apiKey:'YOUR_API_KEY',authDomain:'YOUR_PROJECT_ID.firebaseapp.com',projectId:'YOUR_PROJECT_ID',appId:'YOUR_APP_ID'};")
        route.fulfill(status=200, content_type="application/javascript", body=body)
    ctx.route("**/firebase-config.js", cfg)
    hdr = {"access-control-allow-origin": "*"}
    ctx.route("**/firebasejs/**/firebase-app.js", lambda r: r.fulfill(status=200, content_type="application/javascript", headers=hdr, body=MOCK_APP))
    ctx.route("**/firebasejs/**/firebase-auth.js", lambda r: r.fulfill(status=200, content_type="application/javascript", headers=hdr, body=MOCK_AUTH))

with sync_playwright() as p:
    br = p.chromium.launch()

    # =====================================================================
    # A. Default state: Firebase NOT configured, guest flow, solver features
    # =====================================================================
    ctx = br.new_context(viewport={"width": 1280, "height": 900}, color_scheme="dark", accept_downloads=True,
                         permissions=["clipboard-read", "clipboard-write"])
    errs = []; pg = ctx.new_page(); attach(pg, errs)
    pg.goto(BASE); pg.wait_for_timeout(400)

    check("Landing visible first", pg.locator("#view-landing").is_visible() and not pg.locator("#view-app").is_visible())
    h = pg.inner_text("#landingTitle")
    check("Landing headline text exact", "Every complex logic problem has a simpler solution." in h and "Turn Boolean complexity into logical clarity." in h)
    check("Three feature cards (Understand/Visualize/Simplify)", pg.locator(".f-card h3").all_inner_texts() == ["Understand", "Visualize", "Simplify"])
    check("Sign in + Continue as Guest present", pg.locator("#landingSignIn").is_visible() and pg.locator("#landingGuest").is_visible())
    check("Not-configured note shown on landing", "not configured" in pg.inner_text("#landingAuthNote").lower())
    check("Live preview computed by solver (A+A'B -> A+B)", pg.inner_text("#pvOutput").strip() == "A+B" and pg.locator("#pvTable tbody tr").count() == 4)
    pg.locator("#pvPicker button").nth(2).click()
    check("Preview picker switches example (A^B)", pg.inner_text("#pvOutput").strip() == "A'B+AB'")
    pg.screenshot(path=f"{SHOTS}/landing-dark-desktop.png", full_page=True)

    # Sign-in dialog when not configured
    pg.click("#landingSignIn"); pg.wait_for_timeout(200)
    check("Sign-in dialog opens", pg.locator("#signinDialog").evaluate("d=>d.open"))
    check("Dialog warns Firebase not configured", "not configured" in pg.inner_text("#authStatus").lower())
    pg.click("#googleBtn"); pg.wait_for_timeout(200)
    check("Google button gives clear setup message (no fake login)", "not configured" in pg.inner_text("#authStatus").lower() and pg.locator("#view-app").is_hidden())
    pg.click("#githubBtn"); pg.wait_for_timeout(200)
    check("GitHub button gives clear setup message (no fake login)", "not configured" in pg.inner_text("#authStatus").lower() and pg.locator("#view-app").is_hidden())
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    check("Dialog closes with Esc", not pg.locator("#signinDialog").evaluate("d=>d.open"))

    # Guest
    pg.click("#landingGuest"); pg.wait_for_timeout(300)
    check("Guest -> dashboard opens (Phase 2), hash #dashboard", pg.locator("#view-dashboard").is_visible() and pg.url.endswith("#dashboard"))
    pg.click('.p2-card[href="#app"]'); pg.wait_for_timeout(300)
    check("Dashboard -> solver opens, hash #app", pg.locator("#view-app").is_visible() and pg.url.endswith("#app"))
    check("Guest chip shown, sign-out hidden", pg.locator("#guestChip").is_visible() and pg.locator("#signOutBtn").is_hidden())
    check("Original hero + tabs still present", pg.locator(".site-header h1").is_visible() and pg.locator(".tab").count() == 3)
    check("Animated background canvas still created", pg.locator("#bgCanvas").count() == 1)
    pg.wait_for_timeout(1500)
    check("Original header typing demo still runs", pg.locator("#demoFrom").inner_text() != "")

    # Expression solver
    pg.fill("#exprInput", "A+A'B"); pg.click("#solveBtn"); pg.wait_for_timeout(300)
    check("Expression solver: A+A'B -> F = A+B", pg.inner_text("#resSimplified").strip() == "F = A+B")
    check("Truth table 4 rows", pg.locator("#truthTable tbody tr").count() == 4)
    check("K-map rendered with groups", pg.locator("#kmapTable td.k-cell").count() == 4 and pg.locator("#resGroups li").count() >= 1)
    check("History got first entry", pg.locator("#historyList li").count() == 1)

    # Copy
    pg.click("#copySimplifiedBtn"); pg.wait_for_timeout(200)
    check("Copy simplified -> clipboard 'A+B'", pg.evaluate("navigator.clipboard.readText()") == "A+B")
    check("Success toast shown for copy", "Copied" in pg.inner_text("#toasts"))
    pg.click("#copyMintermsBtn"); pg.wait_for_timeout(150)
    check("Copy minterms", pg.evaluate("navigator.clipboard.readText()") == "F(A,B) = \u03a3m(1,2,3)")
    pg.click("#copyTableBtn"); pg.wait_for_timeout(150)
    check("Copy truth table (TSV)", pg.evaluate("navigator.clipboard.readText()") == "m\tA\tB\tF\n0\t0\t0\t0\n1\t0\t1\t1\n2\t1\t0\t1\n3\t1\t1\t1")
    with pg.expect_download() as dl:
        pg.click("#exportCsvBtn")
    d = dl.value; csv = open(d.path(), "rb").read().decode()
    check("CSV download filename", d.suggested_filename == "truth-table.csv")
    check("CSV content correct", csv == "m,A,B,F\r\n0,0,0,0\r\n1,0,1,1\r\n2,1,0,1\r\n3,1,1,1\r\n", repr(csv))
    pg.screenshot(path=f"{SHOTS}/app-dark-desktop-results.png", full_page=True)

    # Minterm solver with don't cares
    pg.click("#tabMin"); pg.click('.chip[data-kind="minterm"]:first-of-type'); pg.wait_for_timeout(300)
    check("Minterm solver + don't-cares: F = A'B'+CD", pg.inner_text("#resSimplified").strip() == "F = A'B'+CD", pg.inner_text("#resSimplified"))
    check("Minterm result line shows d(...)", "\u03a3d(0,2,5)" in pg.inner_text("#resMinterms"))
    check("16-row truth table, 16 K-map cells", pg.locator("#truthTable tbody tr").count() == 16 and pg.locator("#kmapTable td.k-cell").count() == 16)
    check("Don't-care rows marked 'X'", pg.locator("#truthTable tr.dc").count() == 3)
    with pg.expect_download() as dl2:
        pg.click("#exportCsvBtn")
    csv2 = open(dl2.value.path(), "rb").read().decode().splitlines()
    check("CSV for 4-var table w/ don't cares (header + 16 rows, X kept)", csv2[0] == "m,A,B,C,D,F" and len(csv2) == 17 and csv2[1].endswith(",X"), csv2[:2])
    pg.click("#tabMin"); pg.click('.chip[data-m="0,2,8,10"]'); pg.wait_for_timeout(200)
    check("K-map corner grouping: F = B'D'", pg.inner_text("#resSimplified").strip() == "F = B'D'")

    # Equivalence
    pg.click("#tabEq"); pg.click('.chip[data-kind="eq"]:nth-of-type(1)'); pg.wait_for_timeout(300)
    check("Equivalence: (AB)' vs A'+B' -> Equivalent", pg.inner_text("#eqVerdict").strip() == "Equivalent")
    pg.click('.chip[data-a="A+B"]'); pg.wait_for_timeout(300)
    check("Equivalence: A+B vs AB -> Not Equivalent + diff table", pg.inner_text("#eqVerdict").strip() == "Not Equivalent" and pg.locator("#eqDiffTable tbody tr").count() == 2)
    pg.click("#copyEqBtn"); pg.wait_for_timeout(150)
    check("Copy equivalence result", "Not equivalent" in pg.evaluate("navigator.clipboard.readText()"))

    # Errors are not saved
    n_before = pg.locator("#historyList li").count()
    pg.click("#tabExpr"); pg.fill("#exprInput", "A+$"); pg.click("#solveBtn"); pg.wait_for_timeout(200)
    check("Invalid input shows error message", pg.locator("#message").is_visible() and "Invalid character" in pg.inner_text("#message"))
    pg.fill("#exprInput", "A+B+C+D+E"); pg.click("#solveBtn"); pg.wait_for_timeout(150)
    check("5-variable input -> warning (limit preserved)", "maximum 4" in pg.inner_text("#message"))
    pg.fill("#exprInput", ""); pg.click("#solveBtn"); pg.wait_for_timeout(150)
    check("Empty input -> error message", "enter a Boolean expression" in pg.inner_text("#message"))
    check("Broken/incomplete inputs NOT saved to history", pg.locator("#historyList li").count() == n_before)

    # History
    stored = json.loads(pg.evaluate("localStorage.getItem('bla.history.v1')"))
    check("History persisted in localStorage (5 entries: expr, 2x min, 2x eq)", len(stored) == 5 and stored[0]["mode"] == "eq", len(stored))
    pg.click("#clearBtn"); pg.wait_for_timeout(200)
    check("Clear button hides results (original behaviour)", pg.locator("#results").is_hidden())
    pg.locator(".hist-open", has_text="A+A'B").click(); pg.wait_for_timeout(400)
    check("Reopen from history re-solves (expression)", pg.inner_text("#resSimplified").strip() == "F = A+B")
    check("Reopen switches to correct tab + restores input", pg.input_value("#exprInput") == "A+A'B" and pg.locator("#panel-expr").is_visible())
    pg.locator(".hist-open", has_text="d(0,2,5)").click(); pg.wait_for_timeout(400)
    check("Reopen minterm entry (restores vars, minterms, d-cares)", pg.input_value("#mintermInput") == "1,3,7,11,15" and pg.input_value("#dcInput") == "0,2,5" and pg.input_value("#varCount") == "4" and pg.inner_text("#resSimplified").strip() == "F = A'B'+CD")
    pg.locator(".hist-open", has_text="vs").first.click(); pg.wait_for_timeout(400)
    check("Reopen equivalence entry", pg.locator("#eqResult").is_visible() and pg.input_value("#eqExpr1") != "")
    c0 = pg.locator("#historyList li").count()
    pg.locator(".hist-del").first.click(); pg.wait_for_timeout(150)
    check("Delete single history entry", pg.locator("#historyList li").count() == c0 - 1)
    pg.click("#clearHistoryBtn"); pg.wait_for_timeout(200)
    check("Clear history empties list + storage", pg.locator("#historyList li").count() == 0 and pg.locator("#historyEmpty").is_visible() and pg.evaluate("localStorage.getItem('bla.history.v1')") is None)

    # Corrupt storage tolerance
    pg.evaluate("localStorage.setItem('bla.history.v1','{not json')"); pg.reload(); pg.wait_for_timeout(300)
    check("Corrupt history in storage ignored (no crash)", pg.locator("#historyList li").count() == 0 and pg.locator("#view-app").is_visible())

    # Guide
    pg.click(".appbar [data-open-guide]"); pg.wait_for_timeout(250)
    check("Quick Guide opens", pg.locator("#guideDialog").evaluate("d=>d.open"))
    check("Guide covers 6 topics + how-to", pg.locator("#guideDialog details").count() == 7)
    txt = pg.inner_text("#guideDialog").lower()
    check("Guide mentions Boolean algebra, expressions, minterms, truth tables, K-map, simplification",
          all(k in txt for k in ["boolean algebra", "boolean expression", "minterm", "truth table", "karnaugh", "simplif"]))
    pg.screenshot(path=f"{SHOTS}/guide-dark.png")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    check("Guide closes with Esc", not pg.locator("#guideDialog").evaluate("d=>d.open"))

    # Navigation: Home, back, forward
    pg.click(".appbar .brand"); pg.wait_for_timeout(300)
    check("Brand/Home -> landing", pg.locator("#view-landing").is_visible() and pg.locator("#view-app").is_hidden())
    pg.go_back(); pg.wait_for_timeout(300)
    check("Browser Back returns to solver", pg.locator("#view-app").is_visible())
    pg.goto(BASE + "#app"); pg.wait_for_timeout(300)
    check("Deep link #app opens solver", pg.locator("#view-app").is_visible())

    # Theme
    pg.goto(BASE); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(300)
    check("Theme: OS dark -> default dark", pg.evaluate("document.documentElement.dataset.theme") == "dark")
    pg.locator("#view-landing .theme-toggle").click(); pg.wait_for_timeout(200)
    check("Theme toggle -> light", pg.evaluate("document.documentElement.dataset.theme") == "light")
    check("Theme saved in localStorage", pg.evaluate("localStorage.getItem('bla.theme')") == "light")
    pg.screenshot(path=f"{SHOTS}/landing-light-desktop.png", full_page=True)
    pg.reload(); pg.wait_for_timeout(300)
    check("Theme persists after reload", pg.evaluate("document.documentElement.dataset.theme") == "light")
    check("aria-pressed/label update", pg.locator("#view-landing .theme-toggle").get_attribute("aria-label") == "Switch to dark mode")
    pg.goto(BASE + "#app"); pg.wait_for_timeout(300)
    pg.fill("#exprInput", "AB+A'C+BC"); pg.click("#solveBtn"); pg.wait_for_timeout(500)
    pg.screenshot(path=f"{SHOTS}/app-light-desktop-results.png", full_page=True)
    bg = pg.evaluate("getComputedStyle(document.body).backgroundColor"); 
    pg.locator("#view-app .theme-toggle").click(); pg.wait_for_timeout(200)
    check("Theme toggle works inside solver (-> dark) and persists", pg.evaluate("document.documentElement.dataset.theme") == "dark" and pg.evaluate("localStorage.getItem('bla.theme')") == "dark")
    pg.fill("#exprInput", "AB+A'C+BC"); pg.click("#solveBtn"); pg.wait_for_timeout(400)
    pg.click("#tabMin"); pg.click('.chip[data-kind="minterm"]:first-of-type'); pg.wait_for_timeout(500)
    pg.screenshot(path=f"{SHOTS}/app-dark-kmap.png", full_page=True)
    check("No JS errors in main flow (unconfigured, http)", not errs, errs)
    ctx.close()

    # OS light default
    c2 = br.new_context(color_scheme="light"); p2 = c2.new_page(); p2.goto(BASE); p2.wait_for_timeout(200)
    check("Theme: OS light -> default light", p2.evaluate("document.documentElement.dataset.theme") == "light")
    c2.close()

    # =====================================================================
    # B. file:// (double-click) - guest must work, no errors
    # =====================================================================
    c3 = br.new_context(viewport={"width": 1280, "height": 800}); e3 = []; p3 = c3.new_page(); attach(p3, e3)
    p3.goto(FILE_URL); p3.wait_for_timeout(400); p3.click("#landingGuest"); p3.wait_for_timeout(300); p3.click('.p2-card[href="#app"]'); p3.wait_for_timeout(300)
    p3.fill("#exprInput", "A^B"); p3.click("#solveBtn"); p3.wait_for_timeout(300)
    check("file:// guest flow solves", p3.inner_text("#resSimplified").strip() == "F = A'B+AB'")
    check("file:// no JS errors", not e3, e3)
    c3.close()

    # =====================================================================
    # C. Reduced motion
    # =====================================================================
    c4 = br.new_context(reduced_motion="reduce"); p4 = c4.new_page(); p4.goto(BASE); p4.wait_for_timeout(300)
    anim = p4.evaluate("getComputedStyle(document.querySelector('.brand-logo')).animationName")
    p4.click("#landingGuest"); p4.wait_for_timeout(200); p4.click('.p2-card[href="#app"]'); p4.wait_for_timeout(200)
    anim2 = p4.evaluate("getComputedStyle(document.querySelector('.logo')).animationName")
    check("Reduced-motion disables animations (incl. original float)", anim2 == "none", anim2)
    c4.close()

    # =====================================================================
    # D. Auth flow with MOCKED Firebase SDK (tests my code paths, NOT real OAuth)
    # =====================================================================
    c5 = br.new_context(viewport={"width": 1280, "height": 800}); mock_firebase(c5, require_login=False)
    e5 = []; p5 = c5.new_page(); attach(p5, e5)
    p5.goto(BASE); p5.wait_for_timeout(500)
    check("[mock] configured: no 'not configured' note", "not configured" not in p5.inner_text("#landingAuthNote").lower())
    p5.click("#landingSignIn"); p5.click("#googleBtn"); p5.wait_for_timeout(500)
    check("[mock] Google sign-in -> dashboard opens", p5.locator("#view-dashboard").is_visible())
    p5.click('.p2-card[href="#app"]'); p5.wait_for_timeout(300)
    check("[mock] Google sign-in -> solver opens from dashboard", p5.locator("#view-app").is_visible())
    check("[mock] user chip shows name (HTML escaped, not injected)", p5.inner_text("#userName") == "Test <b>User</b>" and p5.locator("#userName b").count() == 0)
    check("[mock] email shown, Sign out visible, guest chip hidden", p5.inner_text("#userEmail") == "test@example.com" and p5.locator("#signOutBtn").is_visible() and p5.locator("#guestChip").is_hidden())
    check("[mock] success toast", "Signed in" in p5.inner_text("#toasts"))
    p5.reload(); p5.wait_for_timeout(600)
    check("[mock] session restored after reload (user chip back)", p5.locator("#userChip").is_visible())
    p5.click("#signOutBtn"); p5.wait_for_timeout(400)
    check("[mock] sign out -> landing, user cleared", p5.locator("#view-landing").is_visible() and p5.locator("#landingSignIn").is_visible())
    for code, frag in [("auth/popup-closed-by-user", "closed"), ("auth/popup-blocked", "blocked"), ("auth/unauthorized-domain", "Authorized domains"), ("auth/account-exists-with-different-credential", "different sign-in method")]:
        p5.evaluate(f"window.__mockFail='{code}'"); p5.click("#landingSignIn"); p5.click("#githubBtn"); p5.wait_for_timeout(300)
        check(f"[mock] error {code} -> friendly message", frag in p5.inner_text("#authStatus") and p5.locator("#view-app").is_hidden())
        p5.keyboard.press("Escape")
    check("[mock] no JS errors in auth flow", not e5, e5)
    c5.close()

    # REQUIRE_LOGIN true + configured (mock)
    c6 = br.new_context(); mock_firebase(c6, require_login=True); p6 = c6.new_page(); e6 = []; attach(p6, e6)
    p6.goto(BASE + "#app"); p6.wait_for_timeout(600)
    check("[mock] REQUIRE_LOGIN=true: deep link #app blocked -> landing", p6.locator("#view-landing").is_visible())
    check("[mock] REQUIRE_LOGIN=true: guest button hidden", p6.locator("#landingGuest").is_hidden())
    p6.click("#landingSignIn"); p6.click("#googleBtn"); p6.wait_for_timeout(500)
    p6.click('.p2-card[href="#app"]'); p6.wait_for_timeout(300)
    check("[mock] REQUIRE_LOGIN=true: sign-in opens solver", p6.locator("#view-app").is_visible())
    c6.close()

    # REQUIRE_LOGIN true but NOT configured -> must not lock out
    c7 = br.new_context(); mock_firebase(c7, require_login=True, configured=False); p7 = c7.new_page(); p7.goto(BASE); p7.wait_for_timeout(400)
    check("REQUIRE_LOGIN=true but unconfigured: guest still allowed (no lock-out)", p7.locator("#landingGuest").is_visible())
    c7.close()

    # configured but SDK unreachable (real offline behaviour in this sandbox)
    c8 = br.new_context(); 
    c8.route("**/firebase-config.js", lambda r: r.fulfill(status=200, content_type="application/javascript", body="window.APP_CONFIG={REQUIRE_LOGIN:true};window.FIREBASE_CONFIG={apiKey:'k',authDomain:'x.firebaseapp.com',projectId:'x',appId:'1'};"))
    c8.route("**/firebasejs/**", lambda r: r.abort())
    p8 = c8.new_page(); p8.goto(BASE); p8.wait_for_timeout(900)
    check("SDK unreachable: clear message + guest not locked out", "Could not load the Firebase" in p8.inner_text("#landingAuthNote") and p8.locator("#landingGuest").is_visible())
    c8.close()

    # =====================================================================
    # E. Responsive: mobile screenshots + no horizontal overflow
    # =====================================================================
    for theme in ["dark", "light"]:
        cm = br.new_context(viewport={"width": 375, "height": 812}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme=theme)
        pm = cm.new_page(); em = []; attach(pm, em)
        pm.goto(BASE); pm.wait_for_timeout(400)
        ov = pm.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check(f"Mobile landing ({theme}): no horizontal overflow", ov <= 1, ov)
        pm.screenshot(path=f"{SHOTS}/landing-{theme}-mobile.png", full_page=True)
        pm.click("#landingGuest"); pm.wait_for_timeout(300); pm.click('.p2-card[href="#app"]'); pm.wait_for_timeout(300)
        pm.click("#tabMin"); pm.click('.chip[data-kind="minterm"]:first-of-type'); pm.wait_for_timeout(500)
        ov = pm.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check(f"Mobile solver+results ({theme}): no horizontal overflow", ov <= 1, ov)
        pm.screenshot(path=f"{SHOTS}/app-{theme}-mobile.png", full_page=True)
        pm.click(".appbar [data-open-guide]"); pm.wait_for_timeout(300)
        pm.screenshot(path=f"{SHOTS}/guide-{theme}-mobile.png")
        check(f"Mobile ({theme}): no JS errors", not em, em)
        cm.close()
    # strict overflow check (fixed 375px layout viewport, results + history populated)
    for theme in ["dark", "light"]:
        cs = br.new_context(viewport={"width": 375, "height": 812}, color_scheme=theme); ps = cs.new_page()
        ps.goto(BASE + "#app"); ps.wait_for_timeout(300)
        ps.click("#tabMin"); ps.click('.chip[data-kind="minterm"]:first-of-type'); ps.wait_for_timeout(300)
        ps.click("#tabEq"); ps.click('.chip[data-kind="eq"]:nth-of-type(3)'); ps.wait_for_timeout(300)
        sw = ps.evaluate("document.documentElement.scrollWidth")
        check(f"Strict 375px overflow check, solver+history ({theme})", sw <= 375, sw)
        cs.close()
    br.close()

fails = [r for r in results if not r[1]]
print(f"\n{len(results)-len(fails)} passed, {len(fails)} failed")
sys.exit(1 if fails else 0)
