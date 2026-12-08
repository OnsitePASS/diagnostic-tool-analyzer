# Diagnostic Tool Analyzer (DTA)

**Version in this branch: 2.5.2** (compact top bar). `main` is 2.5.1, the version that is live today.

DTA is OnsitePASS's browser app for looking at scope captures and scan-tool data: In-Cylinder Pressure, CKP/CMP firing, 8-channel scope, Power Stroke, Ford IDS recordings, CAN, CSV viewer, Ignition and Electronics analysis.

It is **one single HTML file**. It runs fully offline in your browser. Nothing you load is uploaded anywhere.

- **Live app:** https://onsitepass-tools.netlify.app/scope/
- **Preview of this repo (main branch):** https://onsitepass.github.io/diagnostic-tool-analyzer/
- **Preview of any other branch:** `https://onsitepass.github.io/diagnostic-tool-analyzer/branches/<branch-name>/` (a `/` in a branch name becomes `-`)

The source is split into many small files (`*.js`, `tab*.html`, `template.html`). `build.py` glues them together into one `index.html`.

## What you need

- **Python 3.8 or newer** (built and tested with Python 3.13). No extra packages: `build.py` only uses what comes with Python.
- **VS Code** (free) from https://code.visualstudio.com
- A web browser (Chrome, Edge, Safari or Firefox)
- Optional, only to run the tests: Node.js 18+, and Python with Playwright.

Check Python: open a terminal and type `python3 --version` (Mac/Linux) or `py --version` (Windows).

## Clone and open in VS Code

1. In VS Code press `Cmd+Shift+P` (Mac) or `Ctrl+Shift+P` (Windows), type **Git: Clone**, press Enter.
2. Paste `https://github.com/OnsitePASS/diagnostic-tool-analyzer.git` and pick a folder on your computer.
3. When VS Code asks **Open cloned repository?**, click **Open**.
4. If VS Code asks to install recommended extensions, click **Install** (optional).

## GitHub Desktop

1. In GitHub Desktop choose **File > Clone repository...**, then the **GitHub.com** tab.
2. Pick **OnsitePASS/diagnostic-tool-analyzer** and click **Clone**.
3. Click **Open in Visual Studio Code** (the button in the middle of the screen, or press `Cmd+Shift+A` on Mac / `Ctrl+Shift+A` on Windows). If you do not see the button, go to GitHub Desktop **Settings > Integrations** and pick Visual Studio Code.
4. To try a different version, use the **Current Branch** menu at the top of GitHub Desktop (for example `v2.5.2`). VS Code shows that branch's files right away.
5. After you change something: in GitHub Desktop type a short summary, click **Commit**, then **Push origin**.

## Build

In VS Code:

1. Press `Cmd+Shift+B` (Mac) or `Ctrl+Shift+B` (Windows/Linux). It runs the task **Build DTA**.
2. Wait for "index.html ... bytes" in the terminal at the bottom.
3. To open the result: `Cmd+Shift+P` / `Ctrl+Shift+P`, type **Tasks: Run Task**, pick **Open built page**.

Without VS Code, open a terminal **inside the repo folder** and run:

- Mac / Linux: `python3 build.py`
- Windows: `py build.py`

**Where the output goes:** `index.html` in the repo folder (the same folder as `build.py`). It is not saved to GitHub (it is in `.gitignore`); GitHub builds its own copy for the preview. Double-click `index.html` to run the app.

To write the build somewhere else: set `DTA_OUT`, for example `DTA_OUT=/tmp/dta.html python3 build.py`.

Expected size for 2.5.1: about 1.5 MB (1,521,490 bytes), SHA-256 starts with `45ad71bf46e2f807`.

## How the GitHub preview works

`.github/workflows/pages.yml` runs `build.py` on every push. It builds `main` and every other branch, puts them in one site, and publishes it to GitHub Pages. Main is at the top address; each branch is under `/branches/<name>/`. The live Netlify site is never touched by this repo.

One-time setup (only the repo owner can do it): **Settings > Pages > Build and deployment > Source: GitHub Actions**.

## What is in the repo

| Path | What it is |
|---|---|
| `build.py` | Builds `index.html` from the pieces |
| `template.html` | Page shell, styles, wiring |
| `tab*.html`, `*-ui.js`, `*-engine.js`, ... | One piece per page or feature |
| `tests23/`, `tests251/`, `verify-*.mjs`, `browser_test*.py` | Tests and checks |
| `testdata/` | Small sample CSVs used by tests |
| `docs/MATH-SOURCES.md` | Formulas and sources for the Ford IDS math channels |

## About the tests

The tests were written on OnsitePASS's build box and read real capture files from folders like `/workspace/scope-analyzer-test/`. Those capture files (`.mat`, `.ddl`, ...) are large and are **not** in this repo, so most browser tests will not run on another computer without the captures and a path change. `build.py` and the app itself need none of that.

## Not in this repo (on purpose)

Built `index.html`, zips, screenshots, test output files, captured data, desktop installers, and anything secret-looking.
