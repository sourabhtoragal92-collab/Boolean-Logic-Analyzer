# Boolean Logic Analyzer & K-map Solver  (Phase 1 + Phase 2 Batch 1)

**Phase 2 Batch 1** adds a dashboard, Learn/Explore, Step-by-Step Explainer, Logic Diagram Generator, K-map Learning Mode and Circuit Simulator. See `PHASE2_BATCH1_REPORT.md`.


HTML + CSS + vanilla JavaScript. No build step, no framework.

## Run it
**Quickest (guest mode, works offline except fonts):** double-click `index.html`.

**Recommended (needed for Google/GitHub sign-in):**
```
cd boolean-logic-analyzer
python -m http.server 8000      # or python3
```
then open http://localhost:8000

## Files
| File | Purpose |
|---|---|
| `index.html` | Welcome page + solver + dialogs |
| `style.css` | Original styles (unchanged, byte-identical) |
| `enhancements.css` | Phase 1 styles: landing, dark/light theme, toasts, dialogs, history |
| `script.js` | Original solver (+5 tiny `announce()` hooks) |
| `features.js` | Navigation, theme, notifications, Quick Guide, history, copy/CSV export |
| `auth.js` | Firebase Google/GitHub sign-in |
| `firebase-config.js` | **Your** Firebase settings + `REQUIRE_LOGIN` (default `false`) |
| `SETUP_AUTH.md` | Firebase setup guide |
| `p2-*.js`, `phase2.css` | Phase 2 Batch 1 features (`p2-core.js` holds the logic) |
| `tests/` | `solver-regression.js` (Node), `browser-tests.py` (Playwright) |
| `../original-backup/` | Untouched original three files |

## Demo flow
Welcome page -> *Continue as Guest* -> try the example chips -> Copy / Export CSV -> *Recent Solutions* -> theme toggle -> *Quick Guide*.

## Tests
```
node tests/solver-regression.js                       # original solver core, 30 checks
python3 tests/browser-tests.py                        # needs: pip install playwright; playwright install chromium; server on :8765
```
See `IMPLEMENTATION_AND_TESTING_REPORT.md` for results and what still needs manual checking.

## Phase 2 – Batch 2 (features 6–12)
Laws Playground, SOP/POS Converter, NAND/NOR Converter, 5/6-variable K-maps, Practice Arena, Equivalence Checker, Verilog Generator – new files `b2-*.js`, `b2.css`. See `PHASE2_BATCH2_REPORT.md`.
```
node tests/b2-logic-tests.js
NODE_PATH=$(npm root -g) node tests/b2-browser-tests.js   # server on :8766
```

## 3D Logic Studio (upgrade)
New section `#studio-3d` (dashboard card "3D Logic Studio" + "3D Studio" link in the tools bar): rotatable 3D models of all seven gates, a 3D circuit builder, and "show an expression in 3D".
New files: `3d-studio.js` (tiny loader, the only 3D file loaded up front), `3d-logic.js`, `3d-engine.js`, `3d-gates.js`, `3d-ui.js` (loaded only when the section is opened), `3d-studio.css`, `tests/3d-logic-tests.js`, `tests/3d-browser-tests.js`, `THREE_D_UPGRADE_REPORT.md`.
No internet or external library is needed for the 3D part. Run with VS Code Live Server (right-click `index.html` -> Open with Live Server) or `python3 -m http.server`.
```
node tests/3d-logic-tests.js
node tests/3d-browser-tests.js      # needs: python3 -m http.server 8770 in this folder, Playwright + Chromium
```
