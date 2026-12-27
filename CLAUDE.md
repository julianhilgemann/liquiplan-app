# Liquiplan

A single-file web app that plans a deposit ladder (Festgeld-Leiter). German UI by default, English by toggle, everything computed in the browser. `main` deploys to https://julianhilgemann.github.io/liquiplan-app/ through GitHub Pages.

README.md is the developer documentation. Read its **Code guide** before adding or moving a source file, its **Function reference** before changing a function other files call, and its **State format** before touching saved inputs.

## Commands

```sh
node build.mjs           # src/ → dist/index.html; open that file from file://
node build.mjs --watch   # rebuild on every change in src/
node scripts/changelog.mjs   # the app's changelog → CHANGELOG.md and the README's "What's new"
node scripts/check.mjs   # build, then drive the app in a headless browser (see "Checking a change")
node scripts/shots.mjs   # screenshots of the demo's overview: three widths, both themes; --views=all --langs=de,en for every view (about five minutes); dist/shots/index.html shows the run; exit 1 on sideways overflow or a page error
node scripts/gallery.mjs # dist/gallery.html: every token and component as the code has them
node scripts/contrast.mjs  # text on its ground in both themes and with Increase Contrast; the pairs are listed at the top of the script
node scripts/design-lint.mjs   # colour values outside src/styles/tokens.css and hover rules outside @media (hover: hover), against design/lint-baseline.json; --update lowers the baseline after literals were removed
```

## What the code relies on

- **One file ships.** The page has five script blocks: `src-core`, `src-presets`, `src-solver`, `src-fiforev` and `src-app`. The solver worker is started from the text of `src-core` and `src-solver`, the FIFORev worker from `src-core` and `src-fiforev`, and *HTML herunterladen* writes the style block, `A.skeleton` (the markup inside `#app`) and the five script blocks back out. So everything the page needs lives in those blocks, and the block a file is included in decides where it runs: `src/core/core.js` and everything in `src/solver/` run in a worker and stay free of DOM access.
- **Two calculation methods.** The optimiser (`src/solver/` without the `fiforev` files) is the app's own. FIFORev (`src/solver/fiforev.js`) is a contributor's engine and is changed only together with its author; what connects it to the app is `src/solver/fiforev-adapter.js` (inputs), `src/app/views/fiforev-result.js` (its ledger as a view) and `src/app/views/fiforev-comparison.js` (choice of method, runs, comparison). Both results are counted by one rule, `LP.sim.monthlyAudit`, and reach the page as `A.view`; `A.view.engine` says which method it came from. A feature that reads `A.view` works for both or says why not for FIFORev.
- **Include order is load order.** A new source file takes effect through its `<!-- @include … -->` line in `src/index.html`. Every `.js` file is an IIFE on the global `LP` (`A` is `LP.app`).
- **Build guards.** `build.mjs` rejects `</script` and `<!--` in `.js` files and `</style` in `.css` files; write such text as two joined strings.
- **Libraries** load from jsDelivr at pinned versions listed in `A.CDN` (`src/app/ui/dom.js`). A new one goes there and into the README's dependency table.
- **Two languages, always.** Short UI strings are keys in `src/app/i18n/de.js` and `en.js`; a view takes every word from there, and the check rejects text written into `src/app/views/` as `tr('…', '…')` or `A.lang === 'de' ? '…' : '…'`. A key missing in English silently shows the German text, so add both in the same edit. German is neutral (no "du"); English uses British spelling. Numbers are formatted the German way in both languages and with one precision (`A.eur` whole euros, `A.pct` two decimals; the rule is at the head of `src/app/ui/format.js`).
- **Tokens, both themes.** Colours, radii, spacing and type steps come from `src/styles/tokens.css`, where each colour is written once with its light and dark value side by side (`var(--if-light, …) var(--if-dark, …)`); charts read them with `A.css('--token')` when they draw and are redrawn on a theme change.
- **Full-page views are page modes.** The wizard (`#app.wiz`), the step-by-step view (`#app.rp`) and the handbook (`#app.hb`) each put a class on `#app`, hide the workspace and the analysis's own controls; the toolbar's navigation and settings stay where they are, in every mode the same (the check compares them). A new full-page view follows that pattern.
- **Plans are deterministic.** The same inputs give the same plan on every machine, with either method. The one exception is a search without a time limit that was ended by hand (`stages.unlimited === 'stopped'`). A change outside `src/core/` and `src/solver/` leaves every plan identical; a change inside them, or in `src/app/views/fiforev-result.js` for FIFORev's plans, states which plans move and why, and rewrites `scripts/baseline.json` with `node scripts/check.mjs --update-baseline` (the check compares every example's plan of both methods with it; FIFORev's entries must be the same in every browser).
- **Results render from `A.view`** and only after *Optimieren*. A control bound to results follows `A.view`, `A.stale` and `A.busy`.

## Design system

`design/DESIGN.md` is the design system: the direction and the owner's criteria, the layers (tokens, components, views, charts), the role of every token group, and the decisions that are settled or open. Read it before changing anything a user sees and before briefing a worker who will.

- **The loop** for a change to the look is the `ui-change` skill: token, component in the gallery, view, screenshots, check. A piece of interface work is finished when its screenshots have been looked at.
- **The gallery** shows the system as the code has it. A component exists when it has a specimen in `design/gallery/`; hover, pressed and focus are shown there with the classes `.is-hover`, `.is-active` and `.is-focus`, and the page ends with the classes that have no specimen yet.
- **A hook** (`.claude/settings.json` → `scripts/hooks/after-edit.mjs`) rebuilds `dist/index.html` after every edit under `src/` and runs the design lint on the edited file; its message says what to fix. The lint is a ratchet: a file may hold fewer literals than its baseline, never more.
- **Skills for design work:** `ui-change` (this repository) for every change; `dataviz` before a chart colour or mark; `unslop` for polish.
- **The mockups** the direction comes from are kept out of git in `design/reference/` of the main checkout; a worker in a worktree reads them by absolute path.

**A larger change to the look** is iterated locally on a branch and shown to the owner before it is released; the changelog, the handbook and the README follow once the owner has settled it. Version 2.0 (22 December 2026) was built that way.

## Three documents move with the code

A user-visible change is complete when all three agree with the app:

1. **Changelog**: an item in `src/app/i18n/changelog.js`, German and English, under the release being built. When the top entry is already live, start a new one; the version scheme is in that file's header. The app shows the top entry's version. Then run `node scripts/changelog.mjs`: it writes the list to `CHANGELOG.md` and to the README's version line and *What's new* section, where GitHub shows it. Those lines are never edited by hand, and the check fails while they differ from `changelog.js`.
2. **Handbook**: the section that describes the changed behaviour, in `src/app/i18n/handbook-de.js` and `handbook-en.js` (theory chapters: `src/app/handbook/theory-de.js` and `theory-en.js`). UI labels are written as `[[key]]` so they cannot drift from the app; the markup is explained at the top of `src/app/handbook.js`.
3. **README**: the feature table, *Using the app*, the code guide and the function reference, wherever the change shows. Its links into the code carry line numbers; `scripts/check.mjs` reports the ones that no longer point at their symbol.

## Checking a change

`node scripts/check.mjs` must pass before a pull request (about four minutes in Chromium); before a release run it with `--browser=all --strict-links` (about fifteen minutes; the flags and the list of what is checked are at the top of the script). It is the one command for both methods: it runs FIFORev's Node and browser suites, compares the plans of both methods with `scripts/baseline.json` (the optimiser's under `presets`, FIFORev's under `fifo`), and checks the comparison run and the layout with FIFORev results. `--quick` skips only the in-app self-test. `node scripts/check-fre.mjs` (about 40 seconds, offline) is a quick run of FIFORev's suites alone while working on that code; it must keep passing but is not the gate. It needs Playwright, which is installed globally on this machine with Chromium, Firefox and WebKit, and the network, because the page loads its libraries from jsDelivr. For UI work, also look at screenshots at 360, 768 and 1440 px, in light and dark, in German and English, and compare `document.documentElement.scrollWidth` with the viewport to catch sideways overflow.

**Headless browsers share the machine.** Every script starts its browser through `openBrowser` in `scripts/headless.mjs`: low priority, and at most two browsers at once over all worktrees; a further run waits for its turn and says so. A scratch script imports it by absolute path and never calls Playwright's `launch` itself. Keep runs small: only the views and widths a change touches, one page reused for many steps, `browser.close()` in a `finally`, no browser left open between runs. While several workers build, each takes its own screenshots and runs `check.mjs --quick` once at its end; the full check runs on the integrated build.

This machine has no Excel and no LibreOffice. Verify a workbook by reading it back with ExcelJS and recalculating its formulas with HyperFormula in a temporary directory outside the repository, and say in the report that it was not opened in Excel or Google Sheets.

## Releasing

1. Branch from `main`. Features built in one run and tested together ship as one pull request.
2. Open the pull request with `gh pr create`, then squash-merge it.
3. The push to `main` starts the Pages workflow; wait for it with `gh run watch`.
4. Open the live site in a headless browser and repeat the feature's key steps there. The release is done when the live site shows the change.

## Tracking a run

Every run that delegates work or has more than a few steps is tracked on the user's **Agent Run Tracker**, a private artifact they read on the phone. Create the run before the first worker starts, update it after every step, and close it (`status: done`, `finishedAt`, final metrics and links) as the last action of the run. Its URL and write recipe are in the memory note `run-tracker-artifact`; on a machine without that note, find the artifact by its title with the Artifact tool's `list` action and read its "How to update this tracker" section. The tracker's text is for the user: plain sentences, no internal labels.

## Delegating

The orchestrator scopes, briefs, tracks, integrates and releases; workers execute. Every piece of work a worker can do is delegated, and independent pieces run in parallel.

- Workers run on Opus (`model: "opus"`), each in its own worktree (`isolation: "worktree"`) on its own branch, and commit there without pushing. Interface work goes to the `ui-builder` agent and the look at an integrated build to `design-qa` (`.claude/agents/`).
- A worktree starts from the commit the orchestrator's checkout is on: commit what the workers share (token names, section ids, the brief's interfaces) before the first one starts.
- Each worker owns a list of files; what it needs elsewhere it reports as a request.
- A brief carries the user's own words, what done looks like, the constraints from this file, how to verify, and the report expected back.
- Where two workers' code meets, the orchestrator fixes the interface in both briefs, word for word, before either starts.
- Each worker updates its own row on the tracker; the orchestrator owns the run, the milestones and the checks.
- Workers leave README.md, CLAUDE.md and the changelog to the orchestrator and report what those need to say.
- After the merge, a separate QA worker tests the integrated build before the pull request.
