#!/usr/bin/env node
// Checks the app before a pull request: builds it, then drives dist/index.html in a headless browser.
//
//   node scripts/check.mjs                     Chromium, everything
//   node scripts/check.mjs --browser=webkit    or firefox, or all (one after the other)
//   node scripts/check.mjs --quick             without the in-app consistency check
//   node scripts/check.mjs --update-baseline   write the plans of this build to scripts/baseline.json
//   node scripts/check.mjs --strict-links      README links that miss their symbol fail the check (otherwise warnings)
//
// What it checks:
//   1. the build (node build.mjs) succeeds;
//   2. in Node: de.js and en.js have the same keys, and no file in src/app/views/ writes words of its own as
//      tr('…', '…') or A.lang === 'de' ? '…' : '…' (a choice of locale such as 'de-DE' : 'en-GB' is fine);
//   3. in Node, two at a time, one line each with its count: the bank input model, the FIFORev adapter, FIFORev's
//      reference cases, the financial checks of both methods, FIFORev's output projection and its full 120-month demo,
//      the money moves of the optimiser's action list (check-moves.mjs) and the yardstick's self-check
//      (day-ledger/selfcheck.mjs); beside them the yardstick itself (day-ledger/measure.mjs) on the built page in
//      Chromium: the optimiser's plans of the examples at safety leads 0 to 3, each counted by the day; a plan that
//      fails it fails the check;
//   4. in the browser: the page loads from file:// without errors; the bank input, bank editor and import suites;
//   5. FIFORev's three browser suites (engine integration, rate comparison, the full demo through its worker), each in a
//      page of its own with the network blocked, as scripts/check-fre.mjs runs them: they swap the charts for stand-ins
//      and change the page's settings, and were written for the page without HiGHS;
//   6. every handbook chapter in both languages has no unresolved markup ([[key]], {term}, raw TeX), no broken #handbuch
//      link, no MathJax error, and the same section ids in both languages; a few fixed searches find what they should, and
//      the addresses of sections that moved lead to where their subject is now;
//   7. every example (LP.presetIds) is optimised; its plan must pass the app's own verification, and its T* and placements
//      must equal scripts/baseline.json (skipped with a note when HiGHS did not load: the fallback solver may differ).
//      Three examples are optimised a second time with a limit on the number of new deposits (LIMITS): the plan must keep
//      it, must not reach a later month than the plan without the limit, and must equal its own baseline entry. The demo
//      is optimised once more with its first holding maturing on 29 April 2027 with 3 processing days (PROC): verified,
//      equal to its baseline entry, and the payout lands in May; and once with a safety lead of 0 months (LEAD0):
//      verified, equal to its baseline entry, and every month's deposits are paid from the closing cash of the month
//      before above its buffer (month 0: the opening balance and the payouts dated by the first order date), counted
//      here, not by the app. After every one of these plans, the action list: in the table as drawn, each deposit is
//      preceded in its group by transfers to its bank that add up to at least its amount, the rows fit the plan's
//      dates (LP.moves.audit), no remaining balance is negative, no chosen deposit needs more than the money on its order
//      date and none at a safety lead of 0 leaves the month before below its buffer, and the tile shows the first
//      transfer; pinned tranches the money does not cover are a note;
//   8. the search without a time limit: one run that ends by itself with the plan of the usual budgets, and one that is
//      ended by hand and must keep a verified plan;
//   9. FIFORev (#freEngine "fifo"): every example it accepts is planned with it and must equal its entry under "fifo" in
//      scripts/baseline.json (T*, its own count, new deposits, digest, interest up to T* in cents) with a monthly waterfall
//      that reconciles, and the amount of "Als Nächstes" must be what the action list places on that date (nextStep,
//      dayCounts); an example it refuses yields no result, a refusal box with the reasons in German and English, and a
//      badge that shows no failure;
//  10. the comparison ("both") on the demo: both results arrive, the picker switches without a new calculation, the
//      details panel is open by itself and shows the months of each single run and FIFORev's own count, and both plans
//      equal their single runs;
//  11. runs that end otherwise, in a page of their own: a cancel (button and Escape) for each method, with and without an
//      earlier result, shows no error and puts the badge back; inputs prepare() refuses end every method's run with the
//      holding named in German and English, the earlier result kept, and the next press calculating; an out-of-date
//      FIFORev result goes quiet with its notes, in colour only, and nothing moves; step by step (the toolbar's button and the link in the handbook's methodology
//      chapter) says why it is not available for a FIFORev plan or the method FIFORev, and with "both" runs and opens on the optimiser's result; the retirement example with "both" (FIFORev
//      refuses it) is the optimiser's run with its rate scenarios;
//  12. no sideways overflow at 360, 768 and 1440 px in the analysis, the wizard, the step-by-step view, the handbook, the
//      analysis with a FIFORev result, with FIFORev's refusal box and with the comparison's details panel open (German
//      and English), and in the toolbar while comparing at 1280 px in both languages; the toolbar is one row from 1360
//      to 1920 px and two rows from 721 to 1359 px, for one method and for two, in both languages; its navigation, its
//      settings and the height of its first row are the same in the analysis, the handbook, the wizard, the step-by-step
//      view and while comparing (sameBar); over all steps of the demo the step-by-step view keeps the
//      place and height of its parts, the chart's plot and value axis and the scroll position (1440 and 390 px, both
//      languages); on a phone Optimieren is as wide as the page with the status
//      as a lamp on it, and the inputs and a menu are two round buttons that stay at the window's bottom right; the menu
//      opens from the keyboard, closes with Escape and returns the focus, language and appearance in it look the same, and
//      the example's note stands below the tiles; no gap
//      between the handbook's pinned title and search
//      while a chapter scrolls; a click on an entry of the pinned section navigation brings that section's title into view
//      below it; its first entry, the overview, is in view from the last section and leads to the top of the page at every
//      width, and so does the title, out of the handbook too, and the round button of a window lower than 500 px; from a
//      scrolled handbook chapter the first entry of the menu (390 px) and the button at the bottom (1024 px) lead there;
//      up to 1100 px the inputs drawer keeps the focus and the page behind it is out of reach only while it is open;
//      every number on the pages above, in the inputs and in the charts' tooltips is written by one rule (oddNumbers,
//      numberFields): money in whole euros, percentages and percentage points with two decimals, seconds with one, in the
//      analysis of both methods, the comparison's details, the wizard and every step of the step-by-step view, in German
//      and English; a field shows what is stored;
//      on a touch phone (Chromium and WebKit, onTouch): the waterfall's switch and pager, the maturities' checkbox and the
//      comparison's switch move nothing below them, at 360, 393 and 440 px, with either method; every
//      legend stands below its chart (there and at 1440 px); the navigation lies over an open tooltip, which goes on
//      scrolling and on a tap elsewhere; a finger that starts on a chart scrolls the page;
//      undo after changed inputs brings back those of the result without a run, and "restore" the changes (undoes(), with
//      the optimiser's result here and with FIFORev's in 11.); the assistant leads to the analysis after loading the demo;
//  13. the in-app consistency check (the last group of the inputs) passes every line;
//  14. README links into the code such as [`name()`](src/app/x.js#L42) point at a line that contains the name;
//  15. CHANGELOG.md and the README's "What's new" are what scripts/changelog.mjs writes from the app's changelog.
//
// --update-baseline rewrites both parts of scripts/baseline.json (the optimiser's "presets" and FIFORev's "fifo"); with
// --browser=all every browser must give the same plans. scripts/check-fre.mjs is a quicker, offline run of the suites of
// 3. and 5. alone, in Chromium.
//
// Needs Playwright with its browsers, installed globally (npm i -g playwright; npx playwright install). The page loads its
// libraries (ECharts, HiGHS, MathJax, ExcelJS) from jsDelivr, so the check needs the network.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { atMost, loadPlaywright, openBrowser, still } from './headless.mjs';
import { bankUiSmoke } from './check-bank-ui.mjs';
import { bankEditorSmoke } from './check-bank-editor.mjs';
import { bankImportSmoke } from './check-bank-import.mjs';
import { freBrowserSmoke } from './check-fre-browser.mjs';
import { fre07Demo } from './check-fre07-browser.mjs';
import { rateComparisonSmoke } from './check-rate-comparison.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist', 'index.html');
const BASELINE = join(ROOT, 'scripts', 'baseline.json');
const args = process.argv.slice(2);
const flag = (name) => args.includes('--' + name);
const opt = (name, dflt) => { const a = args.find((x) => x.startsWith('--' + name + '=')); return a ? a.split('=')[1] : dflt; };
const BROWSERS = opt('browser', 'chromium') === 'all' ? ['chromium', 'firefox', 'webkit'] : [opt('browser', 'chromium')];
const WIDTHS = [360, 768, 1440];
const LIMITS = { g: 4, demo: 6, ruhestand: 6 }; // examples that are also optimised with a limit on the number of new deposits
// an example optimised once more with its first holding moved and given processing days: the payout's month index
const PROC = { demo: { maturity: '2027-04-29', procDays: 3, start: '2027-01', due: 4 } };
const LEAD0 = { demo: true }; // an example optimised once more with a safety lead of 0 months (issue 17)
const OFFLINE_SUITES = [['FIFORev engine integration', freBrowserSmoke], ['Rate comparison', rateComparisonSmoke], ['FIFORev full demo', fre07Demo]];

// ---------- reporting ----------
const failures = [], warnings = [], notes = [];
let passed = 0;
function section(title) { console.log('\n' + title); }
function check(ok, what, detail) {
  if (ok) { passed++; console.log('  ok    ' + what); } else { failures.push(what + (detail ? ': ' + detail : '')); console.log('  FAIL  ' + what + (detail ? ': ' + detail : '')); }
  return ok;
}
function note(text) { notes.push(text); console.log('  note  ' + text); }

// ---------- 1. build ----------
section('Build');
const build = spawnSync(process.execPath, [join(ROOT, 'build.mjs')], { cwd: ROOT, encoding: 'utf8' });
if (!check(build.status === 0, 'node build.mjs', (build.stderr || build.stdout).trim())) finish();
console.log('        ' + build.stdout.trim());

// ---------- 2. translations and the words of the views ----------
section('Translations');
{
  const sandbox = {}; sandbox.self = sandbox; vm.createContext(sandbox);
  for (const f of ['de', 'en']) vm.runInContext(readFileSync(join(ROOT, 'src/app/i18n', f + '.js'), 'utf8'), sandbox, { filename: f + '.js' });
  const { de, en } = sandbox.LP.i18n, dk = Object.keys(de), ek = Object.keys(en);
  const onlyDe = dk.filter((k) => !(k in en)), onlyEn = ek.filter((k) => !(k in de));
  check(!onlyDe.length && !onlyEn.length, `de.js and en.js have the same ${dk.length} keys`, [onlyDe.length && 'only in de: ' + onlyDe.join(', '), onlyEn.length && 'only in en: ' + onlyEn.join(', ')].filter(Boolean).join('; '));
  const views = readdirSync(join(ROOT, 'src/app/views')).filter((f) => f.endsWith('.js')).sort(), found = [];
  for (const f of views) found.push(...inlineLanguage(readFileSync(join(ROOT, 'src/app/views', f), 'utf8')).map((x) => `${f}:${x.line}: ${x.text}`));
  check(!found.length, `the ${views.length} files in src/app/views/ take their words from the language files (no tr('…','…'), no A.lang === 'de' ? '…' : '…')`, found.slice(0, 5).join('; ') + (found.length > 5 ? ` and ${found.length - 5} more` : ''));
}

// ---------- 3. the Node suites (no browser) ----------
// Two at a time; each is one line with the number of its "ok" lines. A suite that fails shows its last lines.
section('Node suites');
{
  const SUITES = [['bank input model', 'check-bank-model.mjs'], ['FIFORev adapter', 'check-fiforev-adapter.mjs'], ['FIFORev reference cases', 'check-fiforev.mjs'],
    ['financial checks of both methods','check-fre-financial.mjs'], ['FIFORev output projection', 'check-fre-output.mjs'], ['FIFORev full demo and work budgets', 'check-fiforev-performance.mjs'], ['money moves of the action list', 'check-moves.mjs'],
    ['the yardstick\'s self-check', 'day-ledger/selfcheck.mjs', ['--dist', DIST]]];
  // the yardstick on the built page, beside the suites: the examples at leads 0 to 3 (scripts/day-ledger)
  const yardOut = mkdtempSync(join(tmpdir(), 'liquiplan-yardstick-'));
  const yard = runNode('day-ledger/measure.mjs', ['--dist', DIST, '--out', yardOut, '--set', 'presets', '--leads', '0,1,2,3', '--jobs', '4']);
  const results = await atMost(2, SUITES.map(([, file, extra]) => () => runNode(file, extra)));
  SUITES.forEach(([label, file], i) => {
    const r = results[i], lines = r.out.split('\n'), n = lines.filter((l) => /^ok\b/.test(l)).length, skipped = lines.filter((l) => /^skip\b/.test(l)).length;
    const tail = (r.err.trim() || r.out.trim()).split('\n').slice(-4).join(' | ');
    check(r.code === 0 && n > 0, `${label} (${file}): ${n} checks${skipped ? `, ${skipped} skipped` : ''}, ${(r.ms / 1000).toFixed(1)} s`, r.code === 0 ? 'no "ok" line' : `exit ${r.code}: ${tail}`);
    if (skipped) note(`${file}: ${skipped} checks skipped (${(lines.find((l) => /^skip\b/.test(l)) || '').replace(/^skip\s+/, '')})`);
  });
  const y = await yard, summary = existsSync(join(yardOut, 'summary.json')) ? JSON.parse(readFileSync(join(yardOut, 'summary.json'), 'utf8')) : null;
  const rows = summary ? summary.rows : [], bad = rows.filter((r) => r.error || (r.verdict && r.verdict.fail));
  check(y.code === 0 && rows.length > 0 && !bad.length, `the yardstick (day-ledger/measure.mjs) on the built page: ${rows.length} plans of the examples at leads 0 to 3, counted by the day, none fails, ${(y.ms / 1000).toFixed(1)} s`,
    bad.length ? bad.slice(0, 4).map((r) => `${r.name}: ${r.error || r.verdict.why.join('; ')}`).join(' | ') : `exit ${y.code}: ${(y.err.trim() || y.out.trim()).split('\n').slice(-3).join(' | ')}`);
  rmSync(yardOut, { recursive: true, force: true });
}

// ---------- 4.–13. in the browser ----------
const pw = loadPlaywright();
const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : null;
// "fifo" comes before "presets" so that adding it left every line of the optimiser's entries as it was
const fresh = { note: 'T* and a digest (FNV-1a of JSON.stringify(res.placements)) per example under its default rate scenario, solved with HiGHS; "+maxN" is the same example with at most N new deposits. Rewrite with: node scripts/check.mjs --update-baseline',
  fifo: { note: 'FIFORev (#freEngine "fifo") per example under its default rate scenario: T* by the app\'s rule (view.sim.Tstar), FIFORev\'s own count of months (nativeRunway), new deposits, the digest of res.placements as above and the realised interest up to T* in cents; "refused" lists the blocking issues of an example FIFORev does not plan. The same in every browser.', presets: {} },
  presets: {} };
for (const name of BROWSERS) await inBrowser(name);
if (flag('update-baseline')) {
  if (Object.keys(fresh.presets).length && Object.keys(fresh.fifo.presets).length) { writeFileSync(BASELINE, JSON.stringify(fresh, null, 2) + '\n'); note('wrote ' + BASELINE.slice(ROOT.length + 1)); }
  else check(false, 'update the baseline', `${Object.keys(fresh.presets).length} plans solved with HiGHS, ${Object.keys(fresh.fifo.presets).length} FIFORev results: nothing written`);
}

// ---------- 14. README links ----------
section('README links into the code' + (flag('strict-links') ? '' : ' (warnings only; --strict-links makes them fail)'));
readmeLinks();

// ---------- 15. the changelog on GitHub ----------
section('Changelog in CHANGELOG.md and the README');
{
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'changelog.mjs'), '--check'], { cwd: ROOT, encoding: 'utf8' });
  check(r.status === 0, (r.stdout.trim() || 'CHANGELOG.md and README.md match src/app/i18n/changelog.js'), r.stderr.trim());
}
finish();

// ==================================================================================================================

async function inBrowser(name) {
  const tag = (s) => `${s} [${name}]`;
  let browser;
  try { browser = await openBrowser(name, {}, pw); } catch (e) { section(tag('Browser')); check(false, 'launch ' + name, e.message.split('\n')[0]); return; }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  const url = pathToFileURL(DIST).href;
  const settle = async (ms = 150) => { await page.waitForTimeout(ms); await still(page); }; // and no transition half way
  const typeset = () => page.waitForFunction(() => { const b = document.querySelector('#hbBody .th-body'); return !b || !b.classList.contains('th-wait'); }, null, { timeout: 30000 }).catch(() => {});
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const widths = async (what, prepare) => {
    const over = [];
    for (const w of WIDTHS) { await page.setViewportSize({ width: w, height: 900 }); await settle(250); if (prepare) await prepare(w); const o = await overflow(); if (o > 0) over.push(`${w}px: ${o}px too wide`); }
    await page.setViewportSize({ width: 1280, height: 900 }); await settle(200);
    check(!over.length, tag(`no sideways overflow in ${what} at ${WIDTHS.join(', ')} px`), over.join(', '));
  };

  try {
    section(tag('Page'));
    await page.goto(url); await settle(600);
    check(await page.evaluate(() => !!(window.LP && LP.app && LP.app.handbook)), tag('dist/index.html starts from file://'));
    const start = await page.evaluate(() => { const b = document.getElementById('btnReplay'), w = LP.app.t('rp_noData'); return { ids: Array.from(document.querySelectorAll('#modes > .btn')).filter((n) => n.offsetParent).map((n) => n.id).join(), disabled: b.disabled, aria: b.getAttribute('aria-disabled'), says: b.title === w && b.getAttribute('aria-label').includes(w) }; });
    check(start.ids === 'btnAnalysis,btnWizard,btnReplay,btnHandbook' && !start.disabled && start.aria === 'true' && start.says, tag('on the blank start the toolbar has every entry; step by step stays reachable and says why it is not available'), JSON.stringify(start));

    section(tag('Bank input model UI'));
    for (const r of await page.evaluate(bankUiSmoke)) check(r.ok, tag(r.name));
    section(tag('Bank editor'));
    for (const r of await page.evaluate(bankEditorSmoke)) check(r.ok, tag(r.name));
    section(tag('Bank and holdings import'));
    for (const r of await page.evaluate(bankImportSmoke)) check(r.ok, tag(r.name));

    // ----- FIFORev's browser suites: each in a page of its own, offline -----
    // They replace window.echarts with stand-ins that record the chart options, stop and restart the solver's worker,
    // patch A.solveState and leave the page in English with other settings changed: in the page of this check that
    // would break every chart and step after them. They were written against the page without network (no HiGHS: the
    // optimiser is the embedded solver), so they run as scripts/check-fre.mjs runs them: a fresh context, network blocked.
    for (const [label, suite] of OFFLINE_SUITES) {
      section(tag(label + ' (offline)'));
      const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await c.route(/^https?:\/\//, (route) => route.abort());
      const p = await c.newPage(), errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      try {
        await p.goto(url); await p.waitForFunction(() => !!(window.LP && LP.app && LP.app.wizard), null, { timeout: 30000 });
        const out = await p.evaluate(suite), rows = Array.isArray(out) ? out : out.results;
        if (!check(Array.isArray(rows) && rows.length > 0, tag(`${label}: assertions returned`), 'none')) continue;
        for (const r of rows) check(r.ok, tag(`${label}: ${r.name.split('\n')[0]}`), r.ok ? '' : r.name.split('\n').slice(1, 3).join(' | '));
        check(!errs.length, tag(`${label}: no page errors`), errs.slice(0, 3).join(' | '));
      } catch (e) { check(false, tag(label), e.message.split('\n')[0]); } finally { await c.close(); }
    }

    // ----- handbook: every chapter, both languages -----
    section(tag('Handbook'));
    await page.evaluate(() => { location.hash = '#handbuch'; }); await settle(300);
    const ids = {};
    for (const lang of ['de', 'en']) {
      await page.evaluate((l) => document.getElementById(l === 'de' ? 'langDe' : 'langEn').click(), lang); await settle(200);
      const chapters = await page.evaluate(() => LP.app.handbook.chapters().map((c) => ({ id: c.id, kind: c.kind, sections: c.sections.map((s) => s.id) })));
      const known = new Map(chapters.map((c) => [c.id, new Set(c.sections)]));
      const problems = [];
      ids[lang] = chapters.map((c) => c.id + ': ' + c.sections.slice().sort().join(' ')).join('\n'); // sorted: the glossary is alphabetical per language
      for (const c of chapters) {
        await page.evaluate((id) => { location.hash = '#handbuch/' + id; }, c.id); await settle(60);
        if (c.kind === 'extra') await typeset();
        const r = await page.evaluate(() => {
          const body = document.getElementById('hbBody'), copy = body.cloneNode(true);
          copy.querySelectorAll('mjx-container, .th-eq, .th-m, code, kbd, .th-fig').forEach((n) => n.remove());
          const raw = copy.textContent.match(/\[\[[^\]]*\]\]|\{\w+(\|[^{}]*)?\}|\$[^$\s][^$]*\$|\\\(|\\\[/g) || [];
          const links = Array.from(document.querySelectorAll('#handbook a[href^="#handbuch"]')).map((a) => a.getAttribute('href'));
          const terms = Array.from(body.querySelectorAll('.term')).filter((n) => !LP.i18n.gloss[n.getAttribute('data-term')]).map((n) => n.getAttribute('data-term'));
          return { raw: raw.slice(0, 3), links, terms, mjErr: body.querySelectorAll('mjx-merror, [data-mjx-error]').length, mjFail: !!body.querySelector('.th-raw'), title: document.getElementById('hbChTitle').textContent };
        });
        if (r.raw.length) problems.push(`${c.id}: unresolved markup ${r.raw.join(' ')}`);
        if (r.terms.length) problems.push(`${c.id}: glossary terms without an entry ${r.terms.join(' ')}`);
        if (r.mjErr) problems.push(`${c.id}: ${r.mjErr} MathJax error(s)`);
        if (r.mjFail) problems.push(`${c.id}: MathJax did not load (no network?), the TeX stayed`);
        for (const href of new Set(r.links)) {
          const m = /^#handbuch(?:\/([a-z0-9-]+))?(?:\/([a-z0-9-]+))?\/?$/.exec(href);
          const a = m && m[1], b = m && m[2], inChapter = (id) => [...known.values()].some((s) => s.has(id));
          const fine = m && (!a || (known.has(a) ? (!b || known.get(a).has(b)) : (!b && inChapter(a))));
          if (!fine) problems.push(`${c.id}: broken link ${href}`);
        }
      }
      check(!problems.length, tag(`${chapters.length} chapters in ${lang === 'de' ? 'German' : 'English'}: markup, links, terms, formulas`), problems.join('; '));
    }
    check(ids.de === ids.en, tag('the same chapter and section ids in both languages'), diffLines(ids.de, ids.en));

    // ----- searches -----
    const SEARCHES = [['de', 'Download', 'howto/howto-ladder'], ['de', 'Simplex', 'th-lp/'], ['de', 'ueberlebenshorizont', 'faq/faq-tstar'], ['de', 'gesichert bis', 'glossary/gl-tstar'], ['de', 'Mindestliquidität', 'glossary/gl-sockel'], ['de', 'Sockel', 'glossary/gl-sockel'], ['de', 'thesaurierend', 'glossary/gl-conv'], ['de', 'xqzvw', null],
      ['de', 'Methodik', 'method/'], ['de', 'Greedy-Heuristik', 'method/method-stages'], ['de', 'Selbsttest', 'inputs/results-selftest'], ['en', 'Methodology', 'method/'], ['en', 'candidate set', 'method/method-limits'],
      ['en', 'spreadsheet', 'howto/howto-ladder'], ['en', 'minimum liquidity', 'glossary/gl-sockel'], ['en', 'buffer', 'glossary/gl-sockel'], ['en', 'Simplex', 'th-lp/'], ['en', 'zzqqx', null]];
    const missed = [];
    for (const [lang, q, want] of SEARCHES) {
      await page.evaluate((l) => document.getElementById(l === 'de' ? 'langDe' : 'langEn').click(), lang); await settle(60);
      await page.fill('#hbQ', q); await settle(120);
      const r = await page.evaluate(() => { const h = LP.app.handbook.search(document.getElementById('hbQ').value.trim()); return { top: h[0] ? h[0].e.c.id + '/' + (h[0].e.s ? h[0].e.s.id : '') : null, empty: !document.getElementById('hbNone').classList.contains('hide') }; });
      if (want ? !(r.top && r.top.startsWith(want)) : !(r.top === null && r.empty)) missed.push(`${lang} "${q}" gave ${r.top || 'nothing'}, expected ${want || 'the empty state'}`);
    }
    await page.fill('#hbQ', ''); await page.evaluate(() => document.getElementById('langDe').click()); await settle(100);
    check(!missed.length, tag(`${SEARCHES.length} fixed searches`), missed.join('; '));
    // sections that moved: [address, chapter, section in view]
    const MOVED = [['results-method', 'method', null], ['results/results-method', 'method', null], ['results/results-selftest', 'inputs', 'results-selftest'], ['method/method-solver', 'method', 'method-solver']], lost = [];
    for (const [at, chapter, sec] of MOVED) {
      await page.evaluate((h) => { location.hash = '#handbuch/' + h; }, at); await settle(120);
      const r = await page.evaluate(() => ({ cur: (document.querySelector('#hbSteps [aria-current]') || { getAttribute: () => '' }).getAttribute('href'), focus: document.activeElement.id }));
      if (r.cur !== '#handbuch/' + chapter || r.focus !== (sec ? sec + '-h' : 'hbChTitle')) lost.push(`${at} led to ${r.cur}, ${r.focus}`);
    }
    check(!lost.length, tag('addresses of moved handbook sections lead to their new place'), lost.join('; '));
    await widths('the handbook (a theory chapter with its chart)', async () => { await page.evaluate(() => { location.hash = '#handbuch/th-lp'; }); await typeset(); });
    // the pinned blocks must meet or overlap: a gap of a fraction of a pixel lets the scrolling chapter show through
    const slits = [];
    for (const w of [768, 1440]) {
      await page.setViewportSize({ width: w, height: 900 }); await settle(250);
      await page.evaluate(() => { location.hash = '#handbuch/th-lp'; }); await typeset(); await page.evaluate(() => window.scrollTo(0, 700)); await settle(150);
      const g = await page.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect(), top = r('.top'), head = r('.hb-head'), bar = r('.hb-bar');
        return { bar: bar.top - head.bottom, head: getComputedStyle(document.querySelector('.top')).position === 'sticky' ? head.top - top.bottom : 0 };
      });
      if (g.bar > 0.01) slits.push(`${w}px: ${g.bar.toFixed(2)}px between the title and the search`);
      if (g.head > 0.01) slits.push(`${w}px: ${g.head.toFixed(2)}px between the toolbar and the title`);
    }
    await page.evaluate(() => window.scrollTo(0, 0)); await page.setViewportSize({ width: 1280, height: 900 }); await settle(200);
    check(!slits.length, tag('no gap between the pinned blocks of the handbook while a chapter scrolls'), slits.join(', '));
    await page.click('#btnAnalysis'); await settle(300); // back to the analysis

    // ----- the examples: optimise, verify, compare with the baseline -----
    section(tag('Plans'));
    const presets = await page.evaluate(() => ['g'].concat(LP.presetIds));
    const loadLegacyG = async () => { await page.evaluate(() => LP.app.applyState(LP.presets.g())); await settle(200); };
    await page.click('#emptyExample'); await settle(300);
    /* The optimiser's action list (issue 18, src/app/moves.js): in the table as drawn, every deposit is preceded in its
       group by transfers to its bank that add up to at least its amount, and the rows fit the plan's dates (the audit's
       codes unpaid, early, value, month); no remaining balance is below zero. The order rule: no chosen deposit needs
       more than the money on its order date (audit "income") and, at a safety lead of 0, none leaves the month before
       below its buffer (audit "buffer"); both fail the check. Pinned tranches the money does not cover (audit "pins")
       are the user's own orders: their row comes after the group's payouts and before its first transfer, and they are
       a note. The tile "Als Nächstes" shows the sum of the deposits of the first date that places any. */
    const actionList = async (key) => {
      await page.evaluate(() => { const c = document.getElementById('actShowMat'); if (!c.checked) { c.checked = true; LP.app.renderActions(); } });
      const r = await page.evaluate(() => {
        const v = LP.app.view, M = LP.moves.derive(v.P, v.sim, v.routes), audit = LP.moves.audit(v.P, v.sim, M), num = (s) => +s.replace(/[^\d,-]/g, '').replace(',', '.');
        const problems = []; let sent = {}, places = 0, rows = 0, income = 0, moved = false;
        for (const tr of document.querySelectorAll('#acts .acts-tbl tbody tr')) {
          if (tr.classList.contains('grp')) { sent = {}; moved = false; continue; }
          rows++; const td = tr.children, type = tr.className, to = td[2].textContent.replace(/ \(.*$/, ''), said = tr.querySelector('.amt').textContent, amount = num(said); // type, from, to, rate, dates, amount
          if (type === 'transfer') sent[to] = (sent[to] || 0) + amount;
          if (type === 'remains' && amount < 0) problems.push(`a remaining balance of ${said}`);
          if (type === 'income') { income++; if (!(amount > 0)) problems.push(`income row with ${said}`); if (moved) problems.push(`income row with ${said} after a transfer`); }
          if (type === 'transfer' || type === 'place') moved = true;
          if (type === 'mat' && moved) problems.push(`a payout of ${said} after a transfer`);
          if (type === 'place') { places++; const bank = td[1].textContent; sent[bank] = (sent[bank] || 0) - amount; if (!(sent[bank] >= -0.005)) problems.push(`${said} at ${bank} without a transfer before it`); }
        }
        const next = document.querySelector('#kpis .ov-next'), when = next.querySelector('.ov-when > .small'), day = when && [...document.querySelectorAll('#acts tbody')].find((b) => b.querySelector('.grp-when').textContent === when.textContent);
        const placed = day ? [...day.querySelectorAll('tr.place .amt')].reduce((n, x) => n + num(x.textContent), 0) : 0, tile = places ? placed > 0 && Math.abs(num(next.querySelector('.val').textContent) - placed) < 0.005 : !when;
        const expected = audit.filter((a) => a.code === 'income' || a.code === 'pins').length;
        if (income !== expected) problems.push(`${income} rows short of the money on their order date, the audit counts ${expected}`);
        return { problems, places, rows, deposits: v.sim.tranches.filter((t) => t.kind === 'new').length, audit, tile };
      });
      const hard = r.audit.filter((a) => ['unpaid', 'early', 'value', 'month', 'negative', 'income', 'buffer'].includes(a.code));
      check(!r.problems.length && !hard.length && r.places === r.deposits && r.tile, tag(`${key}: the action list puts transfers that pay for them before all ${r.places} deposits (${r.rows} rows), its dates fit the plan, the tile shows the sum of the first date's deposits`),
        r.problems.concat(hard.map((a) => JSON.stringify(a))).slice(0, 4).join('; ') + (r.places !== r.deposits ? `; ${r.places} deposit rows for ${r.deposits} deposits` : '') + (r.tile ? '' : '; the tile does not show the sum of the first date\'s deposits'));
      const soft = r.audit.filter((a) => !hard.includes(a));
      if (soft.length) note(tag(`${key}: pinned tranches the money on their order date does not cover: ${soft.map((a) => JSON.stringify(a)).slice(0, 3).join('; ')}${soft.length > 3 ? ` and ${soft.length - 3} more` : ''}`));
    };
    // optimises what is loaded and checks the plan; `limit`: the highest number of new deposits it may hold
    const plan = async (id, key, limit) => {
      await page.click('#btnOptimize');
      const done = await page.waitForFunction(() => LP.app.view && !LP.app.busy && !LP.app.stale, null, { timeout: 300000 }).then(() => true, () => false);
      if (!check(done, tag(`${key}: optimised`), 'no result within 5 minutes')) return;
      const r = await page.evaluate(() => {
        const v = LP.app.view, s = JSON.stringify(v.res.placements); let h = 2166136261;
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
        return { scenario: LP.app.state.rateScenario, solver: v.res.solver, Tstar: v.sim.Tstar, T: v.res.T, placements: v.res.placements.length, digest: h.toString(16).padStart(8, '0'), verified: LP.sim.verify(v.P, v.res).ok, free: v.res.free || null };
      });
      check(r.verified, tag(`${key} (${r.scenario}): the plan passes the verification, T* ${r.Tstar}, ${r.placements} placements, ${r.solver}`));
      if (limit != null) check(r.placements <= limit && (!r.free || r.Tstar <= r.free.T), tag(`${key}: at most ${limit} new deposits, and no later month than the plan without the limit` + (r.free ? ` (${r.free.n} deposits, T* ${r.free.T})` : '')), `${r.placements} deposits, T* ${r.Tstar}`);
      await actionList(key);
      if (r.solver !== 'HiGHS') { note(tag(`${key}: solved by ${r.solver}, not HiGHS; baseline comparison skipped`)); return; }
      const entry = { rateScenario: r.scenario, Tstar: r.Tstar, T: r.T, placements: r.placements, digest: r.digest }, prev = fresh.presets[key];
      if (prev && JSON.stringify(prev) !== JSON.stringify(entry)) check(false, tag(`${key}: the same plan in every browser of this run`), `before ${JSON.stringify(prev)}, now ${JSON.stringify(entry)}`);
      fresh.presets[key] = entry;
      if (flag('update-baseline')) return;
      const b = baseline && baseline.presets[key];
      if (!b) { check(false, tag(`${key}: baseline`), 'no entry in scripts/baseline.json (run with --update-baseline)'); return; }
      check(b.rateScenario === r.scenario && b.Tstar === r.Tstar && b.digest === r.digest, tag(`${key}: same plan as the baseline`),
        `baseline T* ${b.Tstar} digest ${b.digest} (${b.rateScenario}), now T* ${r.Tstar} digest ${r.digest} (${r.scenario})`);
    };
    for (const id of presets) {
      if(id === 'g') await loadLegacyG(); else { await page.selectOption('#selPreset', id); await settle(200); }
      await plan(id, id, null);
      if (LIMITS[id]) { // the same example with a limit on the number of new deposits
        await page.evaluate((n) => LP.app.touch((st) => { st.trancheCap = { on: true, max: n }; }, true), LIMITS[id]); await settle(200);
        await plan(id, `${id}+max${LIMITS[id]}`, LIMITS[id]);
      }
      const pd = PROC[id];
      if (pd) { // the example again, its first holding maturing on pd.maturity with pd.procDays processing days
        const key = `${id}+proc${pd.procDays}`;
        await page.evaluate((x) => { LP.app.applyState(LP.presets[x.id]()); LP.app.touch((st) => { st.existing[0].maturity = x.maturity; st.existing[0].procDays = x.procDays; }, true); }, { id, ...pd }); await settle(200);
        await plan(id, key, null);
        const d = await page.evaluate(() => {
          const v = LP.app.view, x = LP.app.state.existing[0], tr = v && v.sim.tranches.find((t) => t.kind === 'existing' && t.id === x.id), e = v && v.P.existing.find((h) => h.id === x.id);
          return { start: LP.app.state.startDate, maturity: x.maturity, procDays: x.procDays, due: tr ? tr.due : null, contractT: e ? e.contractT : null, release: e && e.releaseDate ? LP.core.iso(e.releaseDate.y, e.releaseDate.m, e.releaseDate.d) : null };
        });
        check(d.start.startsWith(pd.start) && d.maturity === pd.maturity && d.procDays === pd.procDays && d.due === pd.due && d.contractT === pd.due - 1,
          tag(`${key}: the holding maturing on ${pd.maturity} pays out in month ${pd.due} of a plan from ${pd.start} (released ${d.release}), not in the month it matures`),
          `start ${d.start}, maturity ${d.maturity}, ${d.procDays} processing days, payout in month ${d.due}, contract month ${d.contractT}`);
      }
      if (LEAD0[id]) { // lead 0: a month's deposits are paid from the month before (model.js, the order rows)
        const key = `${id}+lead0`;
        await page.evaluate((x) => { LP.app.applyState(LP.presets[x]()); LP.app.touch((st) => { st.lead = 0; }, true); }, id); await settle(200);
        await plan(id, key, null);
        // an own count of the rule: the deposits the optimiser chose for month t (v.res.placements, no pins) are at most the
        // closing cash of month t-1 above its buffer; for month 0 the opening balance plus the holdings' payouts dated on
        // or before the first order date, less the pins of month 0, above the buffer of month 0 (and at least 0)
        const c = await page.evaluate(() => {
          const A = LP.app, v = A.view, P = v.P, C = LP.core, chosen = new Float64Array(P.H), first = C.placementDates(P, 0).order;
          v.res.placements.forEach((p) => { chosen[p.t] += p.amount; });
          let early = 0; P.existing.forEach((x) => { if (C.cmpDate(x.releaseDate, first) <= 0) early += x.final; });
          const pins0 = P.pins.filter((p) => p.t === 0).reduce((a, p) => a + p.amount, 0), miss = [];
          const allowed = (t) => t ? v.sim.s[t - 1] - P.floor[t - 1] : Math.max(0, P.s0 + early - pins0 - P.floor[0]);
          for (let t = 0; t <= v.sim.Tstar; t++) if (chosen[t] > allowed(t) + 0.005) miss.push(t);
          return { lead: P.lead, months: v.sim.Tstar + 1, deposits: v.res.placements.length, miss };
        });
        check(c.lead === 0 && c.deposits > 0 && !c.miss.length, tag(`${key}: every month's deposits are paid from the month before, above its buffer (month 0: opening balance and the payouts there by the first order date, after its pins; ${c.months} months)`),
          `lead ${c.lead}; ${c.deposits} deposits; short in months ${c.miss.join(', ') || '–'}`);
      }
    }

    // ----- the search without a time limit: one that ends by itself, one that is ended by hand -----
    section(tag('Search without a time limit'));
    const result = () => page.waitForFunction(() => LP.app.view && !LP.app.busy && !LP.app.stale, null, { timeout: 300000 }).then(() => true, () => false);
    const state = () => page.evaluate(() => {
      const v = LP.app.view, s = JSON.stringify(v.res.placements); let h = 2166136261;
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
      return { solver: v.res.solver, Tstar: v.sim.Tstar, digest: h.toString(16).padStart(8, '0'), verified: LP.sim.verify(v.P, v.res).ok, ended: (v.res.stages || {}).unlimited || null, steps: v.res.trace ? v.res.trace.steps.length : 0 };
    });
    await loadLegacyG();
    await page.evaluate((n) => LP.app.touch((st) => { st.trancheCap = { on: true, max: n }; st.unlimited = true; }, true), LIMITS.g); await settle(200);
    await page.click('#btnOptimize');
    if (check(await result(), tag(`g+max${LIMITS.g}, without a time limit: ended by itself`), 'no result within 5 minutes')) {
      const r = await state(), b = baseline && baseline.presets[`g+max${LIMITS.g}`];
      check(r.verified && r.ended === 'complete' && (r.solver !== 'HiGHS' || flag('update-baseline') || !b || b.digest === r.digest), tag('the search was completed and the plan is the one of the usual budgets (it was proven best there already)'), `ended: ${r.ended}, digest ${r.digest}`);
    }
    await page.evaluate(() => LP.app.touch((st) => { st.trancheCap.on = false; }, true)); await settle(200);
    await page.click('#btnOptimize');
    const keep = await page.waitForFunction(() => !document.getElementById('runKeep').classList.contains('hide'), null, { timeout: 180000 }).then(() => true, () => false);
    if (check(keep, tag('g, without a time limit: the plan of the usual budgets is offered while the search goes on'), 'the button to keep the plan did not appear')) {
      await settle(2500); await page.click('#runKeep');
      if (check(await result(), tag('g: ended by hand'), 'no result within 5 minutes')) {
        const r = await state(), b = baseline && baseline.presets.g;
        check(r.verified && r.ended === 'stopped' && r.steps > 0 && (!b || r.Tstar >= b.Tstar), tag(`the best plan was kept: verified, T* ${r.Tstar}, with its step-by-step record`), `ended: ${r.ended}, verified ${r.verified}, T* ${r.Tstar}`);
      }
    }

    // ----- layout of the analysis, the wizard and the step-by-step view (with a result on screen) -----
    section(tag('Layout'));
    await widths('the analysis');
    // the section navigation stays in view: after a click on each section's entry the section's title stands below it, the entry
    // is marked, alone, and in view in its row, and the pill starts at the cards' left edge, never wider than they. From each section the first entry, the
    // overview, is whole at the pill's left end and nothing lies over it; from the last one it leads to the top and is marked
    const covered = [], away = [];
    const stopped = async () => { let y = -1, same = 0; for (let k = 0; k < 40; k++) { await settle(100); const now = await page.evaluate(() => window.scrollY); same = now === y ? same + 1 : 0; if (same === 3) break; y = now; } return y; }; // until the page has stood still for 300 ms: a smooth scroll in Firefox rests on its last pixel for about 100
    for (const [w, h] of [[360, 740], [768, 900], [1360, 768], [1440, 900]]) {
      await page.setViewportSize({ width: w, height: h }); await settle(300);
      const n = await page.evaluate(() => document.querySelectorAll('#nav button').length);
      const secs = await page.evaluate(() => document.querySelectorAll('#main > section[id^="sec-"]').length);
      if (n !== secs + 1) covered.push(`${w}px: ${n} entries for the overview and ${secs} sections`);
      for (let i = 1; i < n; i++) {
        await page.evaluate(() => window.scrollTo(0, 0)); await page.locator('#nav button').nth(i).click(); await stopped();
        const r = await page.evaluate((i) => {
          const all = document.querySelectorAll('#nav button'), b = all[i], o = all[0].getBoundingClientRect(), pill = document.querySelector('#nav .nav').getBoundingClientRect(), row = b.parentElement.getBoundingClientRect(), q = b.getBoundingClientRect(), s = document.querySelectorAll('#main > section[id^="sec-"]')[i - 1], t = s.querySelector('h2').getBoundingClientRect();
          return { name: b.textContent, title: t.top >= pill.bottom && t.bottom <= window.innerHeight, pinned: pill.top >= 0 && pill.top < 100, marked: b.hasAttribute('aria-current') && document.querySelectorAll('#nav [aria-current]').length === 1, inRow: q.left >= row.left - 1 && q.right <= row.right + 1, placed: ((c, m) => Math.abs(pill.left - c.left) < 1 && pill.right <= c.right + 1 && (m.scrollWidth <= m.clientWidth + 1 || Math.abs(pill.right - c.right) < 1))(s.getBoundingClientRect(), b.parentElement), // at the section's left edge, as wide as its words or, where they do not fit, as the section
            overview: o.left >= pill.left && o.right <= row.left + 1 && [0.05, 0.5, 0.95].every((k) => document.elementFromPoint(o.left + o.width * k, o.top + o.height / 2) === all[0]) };
        }, i);
        const miss = ['title', 'pinned', 'marked', 'inRow', 'placed', 'overview'].filter((k) => !r[k]);
        if (miss.length) covered.push(`${w}px, ${r.name}: not ${miss.join(', ')}`);
      }
      const from = await page.evaluate(() => window.scrollY); await page.locator('#nav button').first().click(); const to = await stopped();
      const marked = await page.evaluate(() => { const c = document.querySelectorAll('#nav [aria-current]'); return c.length === 1 && c[0] === document.querySelector('#nav button') && c[0].textContent === LP.app.t('nav_over'); });
      if (!(from > 500 && to === 0 && marked)) away.push(`${w}px: the overview's entry, from ${from} to ${to}, marked ${marked}`);
      // the title: a button in the heading; from the last section, and out of the handbook opened there, to the top of the analysis
      for (const hb of [false, true]) {
        await page.evaluate(() => document.querySelector('#main > section[id^="sec-"]:last-of-type').scrollIntoView()); await settle(150);
        if (hb) { await page.evaluate(() => { location.hash = '#handbuch'; }); await page.waitForFunction(() => document.getElementById('app').classList.contains('hb'), null, { timeout: 5000 }); await settle(150); }
        await page.focus('#btnHome'); await page.keyboard.press('Enter'); const y = await stopped();
        const s = await page.evaluate(() => ({ mode: ['hb', 'rp', 'wiz'].filter((c) => document.getElementById('app').classList.contains(c)).join(), hash: location.hash, shown: !!document.getElementById('kpis').offsetParent, heading: !!document.querySelector('h1 > #btnHome') }));
        if (y !== 0 || s.mode || s.hash || !s.shown || !s.heading) away.push(`${w}px: the title${hb ? ' in the handbook' : ''}, at ${y}, ${JSON.stringify(s)}`);
      }
    }
    // a phone held sideways, below and above the width of the phone's layout: the navigation is not pinned, the button is
    for (const [w, h] of [[667, 375], [844, 390]]) {
      await page.setViewportSize({ width: w, height: h }); await settle(300);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await settle(150);
      const seen = await page.locator('#btnTop').isVisible(); if (seen) await page.locator('#btnTop').click(); const y = await stopped();
      if (!seen || y !== 0) away.push(`${w} x ${h}px: the round button ${seen ? 'stopped at ' + y : 'is not shown'}`);
    }
    // a handbook chapter scrolled so far that the title is out of view: on a phone the first entry of the menu, up to the width
    // at which the toolbar is pinned the button at the bottom, which is not there before
    for (const [w, h] of [[390, 844], [1024, 768]]) {
      await page.setViewportSize({ width: w, height: h }); await settle(200);
      await page.evaluate(() => { document.querySelector('#main > section[id^="sec-"]:last-of-type').scrollIntoView(); location.hash = '#handbuch/results'; });
      await page.waitForFunction(() => document.getElementById('app').classList.contains('hb') && document.getElementById('hbBody').offsetHeight > 2000, null, { timeout: 5000 }); await settle(200);
      const early = await page.locator('#btnTop').isVisible();
      await page.evaluate(() => window.scrollTo(0, 1500)); await settle(250);
      const at = await page.evaluate(() => ({ title: document.getElementById('btnHome').getBoundingClientRect().bottom > 0, over: document.querySelector('#toolsMenu').firstElementChild.id }));
      if (w <= 720) await page.click('#btnTools');
      const way = page.locator(w <= 720 ? '#btnOver' : '#btnTop'), seen = await way.isVisible(), name = seen ? (await way.innerText()).trim() : '';
      if (seen) await way.click(); const y = await stopped();
      const s = await page.evaluate(() => ({ hb: document.getElementById('app').classList.contains('hb'), hash: location.hash, focus: document.activeElement.id, menu: document.querySelector('.dock').classList.contains('open'), word: LP.app.t('nav_over') }));
      if (early || at.title || at.over !== 'btnOver' || !seen || name !== s.word || y !== 0 || s.hb || s.hash || s.menu || s.focus !== 'btnHome') { away.push(`${w}px, a scrolled handbook chapter: ${JSON.stringify({ early, ...at, seen, name, y, ...s })}`); await page.evaluate(() => LP.app.handbook.close()); }
    }
    await page.evaluate(() => window.scrollTo(0, 0)); await page.setViewportSize({ width: 1280, height: 900 }); await settle(200);
    check(!covered.length, tag('the section navigation stays in view, the overview first and whole in it, and covers no section title after a click, at 360, 768, 1360 and 1440 px'), covered.join('; '));
    check(!away.length, tag('the overview is one click away: its entry in the navigation from the last section, the title from there and from the handbook, at 360, 768, 1360 and 1440 px, the round button in a window lower than 500 px, and from a scrolled handbook chapter the first entry of the menu at 390 px and the button at the bottom at 1024 px'), away.join('; '));
    // the phone: the title and Optimieren across the width at the top, the status a lamp on it whose words stay in the
    // accessibility tree; the inputs and the menu in the dock at the window's bottom right, wherever the page stands; the
    // keyboard opens and closes the menu. The note is hidden with own data (g is loaded here); its place in the document is
    // the place it is seen in
    const bad = [];
    for (const w of [320, 360, 390]) {
      await page.setViewportSize({ width: w, height: 844 }); await settle(200);
      const at = () => page.evaluate(() => {
        const q = (id) => document.getElementById(id), r = (n) => n.getBoundingClientRect(), f = document.activeElement, dock = document.querySelector('.dock'), d = r(dock), o = r(q('btnOptimize')), words = r(q('solverText')), pad = parseFloat(getComputedStyle(document.querySelector('.top-in')).paddingLeft);
        // what can be tapped where a button of the dock stands (the button itself left out)
        const under = []; for (const b of dock.querySelectorAll(':scope > .btn')) { const x = r(b); if (!x.width) continue; for (const [i, k] of [[0.1, 0.5], [0.5, 0.1], [0.5, 0.5], [0.5, 0.9], [0.9, 0.5]]) { const n = document.elementsFromPoint(x.left + x.width * i, x.top + x.height * k).find((n) => !dock.contains(n)), t = n && n.closest('a, button, input, select, summary, [tabindex="0"]'); if (t) under.push(t.id || t.textContent.slice(0, 20)); } }
        const look = (id) => { const c = getComputedStyle(q(id)), b = getComputedStyle(q(id).querySelector('[aria-pressed="true"]')), z = r(q(id)); return [Math.round(z.width), Math.round(z.height), c.backgroundColor, c.borderRadius, b.backgroundColor, b.boxShadow, b.minHeight, b.color].join('|'); };
        return { top: Math.round(r(document.querySelector('.top')).height), wide: Math.abs(o.width - (window.innerWidth - 2 * pad)) < 1 && o.height >= 44, right: Math.round(window.innerWidth - d.right), bottom: Math.round(window.innerHeight - d.bottom),
          size: ['btnInputs', 'btnTools'].every((id) => dock.contains(q(id)) && r(q(id)).width >= 44 && r(q(id)).height >= 44), under, exp: q('btnTools').getAttribute('aria-expanded'), focus: f && f.id,
          words: !!q('solverText').textContent && words.width <= 1 && words.height <= 1 && getComputedStyle(q('solverBadge')).visibility === 'visible', sideways: document.documentElement.scrollWidth - window.innerWidth,
          menu: ['btnOver', 'btnWizard', 'btnReplay', 'btnHandbook', 'selPreset', 'selScenario', 'freEngine', 'langSeg', 'themeSwitch', 'btnMenu'].filter((id) => q(id).offsetParent).length, segs: look('langSeg') === look('themeSwitch'),
          inside: ((m) => !m.width || (m.left >= 0 && m.right <= window.innerWidth && m.top >= 0 && m.bottom <= d.top))(r(document.querySelector('.dock-pop'))),
          note: (!q('presetNote').offsetParent || r(q('presetNote')).top >= r(q('kpis')).bottom) && !!(q('kpis').compareDocumentPosition(q('presetNote')) & 4) && !!(q('presetNote').compareDocumentPosition(q('nav')) & 4) };
      });
      const say = (ok, what, s) => { if (!ok) bad.push(`${w}px: ${what} ${JSON.stringify(s)}`); };
      const inCorner = (s) => s.right === 16 && s.bottom === 16 && s.size && s.sideways <= 0;
      await page.evaluate(() => window.scrollTo(0, 0)); await settle(100);
      let s = await at(); say(s.top <= 125 && s.wide && s.words && s.menu === 0 && s.exp === 'false' && inCorner(s), 'at the top', s); say(s.note, "the example's note is not between the tiles and the navigation", s);
      const role = await page.getByRole('status').filter({ hasText: await page.evaluate(() => document.getElementById('solverText').textContent) }).count(); say(role >= 1, 'the status is not in the accessibility tree', role);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2)); await settle(150);
      s = await at(); say(inCorner(s), 'in the middle of the page', s);
      await page.focus('#btnTools'); await page.keyboard.press('Enter'); await settle(100);
      s = await at(); say(s.menu === 10 && s.exp === 'true' && s.focus === 'btnOver' && s.segs && s.inside && inCorner(s), 'open', s);
      await page.keyboard.press('Escape'); await settle(100);
      s = await at(); say(s.menu === 0 && s.exp === 'false' && s.focus === 'btnTools', 'after Escape', s);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await settle(150);
      s = await at(); say(inCorner(s) && !s.under.length, 'at the end of the page', s);
    }
    await page.evaluate(() => window.scrollTo(0, 0)); await page.setViewportSize({ width: 1280, height: 900 }); await settle(200);
    check(!bad.length, tag("on a phone Optimieren is as wide as the page with the status as a lamp (its words for screen readers), the inputs and the menu stay at the window's bottom right and cover nothing at the end, the menu opens, closes with Escape and returns the focus, language and appearance look the same, and the example's note stands below the tiles"), bad.join('; '));
    // the overview's tiles when the inputs drawer closes and opens again: the grid changes its columns, and every tile keeps
    // its figure (a tile that is a container of its own is left empty by Chromium). The example's note is hidden here (own data)
    await page.setViewportSize({ width: 1440, height: 900 }); await settle(200);
    const tiles = [];
    for (const step of ['before', 'after one click', 'after two clicks']) {
      if (step !== 'before') { await page.click('#btnInputs'); await settle(300); }
      tiles.push(await page.evaluate((step) => ({ step, kpis: document.getElementById('kpis').clientWidth, gone: Array.from(document.querySelectorAll('#kpis .tile')).filter((n) => { const v = n.querySelector('.val').getBoundingClientRect(); return !(v.width > 0 && v.height > 0); }).map((n) => n.className) }), step));
    }
    check(tiles.every((x) => !x.gone.length) && tiles[0].kpis !== tiles[1].kpis && tiles[0].kpis === tiles[2].kpis, tag('every tile of the overview keeps its figure when the inputs drawer is closed and opened again'), JSON.stringify(tiles));
    // the inputs drawer over the page (up to 1100 px): it takes the focus, the page behind it is out of reach, and however it
    // closes the page is within reach again and the focus is not lost: by its button, a tap beside it, Escape, a wider
    // window (and back), another page, and with a dialog opened and closed over it
    const stuck = [];
    for (const w of [1024, 390]) {
      const reach = () => page.evaluate(() => { const f = document.activeElement; return { inert: ['.top', '#main', '#shell', '#wizard', '#btnTop'].filter((s) => document.querySelector(s).inert).join(' '), open: document.getElementById('shell').classList.contains('drawer'), focus: f === document.body ? '' : f.id, inside: document.getElementById('side').contains(f) }; });
      const ways = {
        'its button': ['btnInputs', () => page.click('#btnCloseSide')],
        'a tap beside it': ['btnInputs', () => page.mouse.click(w - 4, 450)],
        Escape: ['btnInputs', () => page.keyboard.press('Escape')],
        'a wider window': [null, async () => { await page.setViewportSize({ width: 1280, height: 900 }); await settle(200); }],
        'the handbook': [null, () => page.evaluate(() => { location.hash = '#handbuch'; })],
        'a dialog over it, then Escape twice': ['btnInputs', async () => {
          await page.evaluate(() => LP.app.openJsonModal('x', '', '{}', 'x.json', null)); await settle(100);
          const s = await reach(); if (s.inert !== '.top #main #shell #wizard #btnTop') stuck.push(`${w}px, a dialog over the drawer: ${JSON.stringify(s)}`);
          await page.evaluate(() => document.getElementById('modalClose').click()); await settle(100);
          const b = await reach(); if (b.inert !== '.top #main #btnTop' || !b.open) stuck.push(`${w}px, the dialog closed again: ${JSON.stringify(b)}`);
          await page.keyboard.press('Escape');
        }],
      };
      for (const [how, [focus, close]] of Object.entries(ways)) {
        await page.setViewportSize({ width: w, height: 900 }); await settle(200);
        await page.click('#btnInputs'); await settle(300);
        const s = await reach(); if (s.inert !== '.top #main #btnTop' || s.focus !== 'btnCloseSide' || !s.open) stuck.push(`${w}px, open: ${JSON.stringify(s)}`);
        await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
        const k = await reach(); if (!k.inside) stuck.push(`${w}px: Tab leaves the drawer for ${k.focus || 'the page'}`);
        await close(); await settle(300);
        if (how === 'a wider window') { await page.setViewportSize({ width: w, height: 900 }); await settle(200); }
        const c = await reach(); if (c.inert || c.open || (focus && c.focus !== focus)) stuck.push(`${w}px, closed by ${how}: ${JSON.stringify(c)}`);
        if (how === 'the handbook') { await page.evaluate(() => LP.app.handbook.close()); await settle(200); const h = await reach(); if (h.inert || h.open) stuck.push(`${w}px, back from the handbook: ${JSON.stringify(h)}`); }
      }
    }
    check(!stuck.length, tag('up to 1100 px the inputs drawer takes the focus and keeps Tab, the page behind it is out of reach, and it is within reach again however the drawer closes: its button, a tap beside it, Escape, a wider window, the handbook, a dialog in between; at 1024 and 390 px'), stuck.join('; '));
    await page.setViewportSize({ width: 1280, height: 900 }); await settle(200);
    await page.click('#btnWizard'); await settle(300);
    await widths('the wizard');
    await page.click('#btnAnalysis'); await settle(400);
    await page.click('#btnReplay'); await settle(500);
    await widths('the step-by-step view');
    await page.keyboard.press('Escape'); await settle(300);
    await sameBar(page, tag, settle);
    // the step-by-step view holds still: over all steps of the demo its parts keep their place and height, the chart its plot
    // and (while it shows balances) its value axis, and the page does not scroll by itself, also from its very end
    const moved = [];
    await page.selectOption('#selPreset', 'demo'); await settle(200); await page.click('#btnOptimize');
    await page.waitForFunction(() => LP.app.view && !LP.app.busy && !LP.app.stale && !LP.views.RS.open, null, { timeout: 300000 }); await settle(200);
    for (const l of ['de', 'en']) {
      await page.evaluate((x) => document.getElementById(x === 'de' ? 'langDe' : 'langEn').click(), l); await settle(200);
      for (const [w, h] of [[1440, 900], [390, 844]]) {
        await page.setViewportSize({ width: w, height: h }); await settle(300);
        await page.evaluate(() => LP.app.replay.open()); await settle(300);
        moved.push(...await page.evaluate(async ([l, w]) => {
          const out = [], q = (id) => document.getElementById(id), n = document.querySelectorAll('#rpSteps .step').length, frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const at = () => {
            const o = {}; for (const id of ['rpHz', 'rpQ', 'rpVis', 'chartReplay', 'rpLegend', 'rpFigs']) { const r = q(id).getBoundingClientRect(); o[id + ' top'] = r.top + window.scrollY; o[id + ' height'] = r.height; }
            const c = LP.views.charts.chartReplay.getOption(), g = c.grid[0]; ['left', 'right', 'top', 'bottom'].forEach((k) => { o['plot ' + k] = g[k]; }); if (c.dataZoom && c.dataZoom.length) o['axis max'] = c.yAxis[0].max;
            return o;
          };
          const first = at(); if (n < 5 || !(first['rpHz height'] > 0 && first['rpFigs height'] > 0)) out.push(`${l} ${w}px: ${n} steps, ${JSON.stringify(first)}`);
          const same = (step) => { const now = at(); for (const k of Object.keys(now)) if (k in first && Math.abs(now[k] - first[k]) > 1) out.push(`${l} ${w}px, step ${step}: ${k} ${Math.round(now[k])} instead of ${Math.round(first[k])}`); };
          for (let i = 2; i <= n; i++) { q('rpNext').click(); await frame(); same(i); }
          for (const y of [300, 1e6]) { // back and forth from a scrolled page; 1e6: the end of the longest step
            let best = 0, high = 0; for (let i = 0; i < n; i++) { q('rpStep' + i).click(); const h = document.documentElement.scrollHeight; if (h > high) { high = h; best = i; } }
            q('rpStep' + best).click(); window.scrollTo(0, y); await frame(); const y0 = window.scrollY, wrong = [];
            for (const go of ['Home', 'ArrowRight', 'End', 'ArrowLeft']) { document.dispatchEvent(new KeyboardEvent('keydown', { key: go, bubbles: true, cancelable: true })); await frame(); if (window.scrollY !== y0) wrong.push(`${go} ${window.scrollY}`); }
            if (!(y0 > 200) || wrong.length) out.push(`${l} ${w}px: scrolled to ${y0}, then ${wrong.join(', ')}`);
            window.scrollTo(0, 0); await frame();
          }
          return out;
        }, [l, w]));
        await page.evaluate(() => LP.app.replay.close()); await settle(150);
      }
    }
    await page.evaluate(() => document.getElementById('langDe').click()); await page.setViewportSize({ width: 1280, height: 900 }); await settle(300);
    check(!moved.length, tag('step by step holds still: over all steps of the demo at 1440 and 390 px, German and English, every part keeps its place and height, the chart its plot and value axis, and the page its scroll position'), moved.slice(0, 8).join('; '));

    // ----- one rule for the numbers (src/app/ui/format.js), with the optimiser's result of the demo on screen -----
    const odd = [];
    const fieldsBad = await numberFields(page);
    check(!fieldsBad.length, tag('number fields: amounts whole or with both cents, rates with at least two decimals and all that were typed, counts as they are; the formats for reading round as they should'), fieldsBad.join('; '));
    for (const l of ['de', 'en']) {
      await page.evaluate((x) => document.getElementById(x === 'de' ? 'langDe' : 'langEn').click(), l); await settle(150);
      odd.push(...await oddNumbers(page, `${l}, the optimiser's analysis`));
      await page.evaluate(() => LP.app.replay.open()); await settle(150);
      for (let i = 0, n = await page.locator('#rpSteps .step').count(); i < n; i++) { await page.evaluate((i) => document.getElementById('rpStep' + i).click(), i); odd.push(...await oddNumbers(page, `${l}, step ${i + 1}`)); }
      await page.evaluate(() => { LP.app.replay.close(); document.getElementById('btnWizard').click(); });
      for (let i = 0; i < 6; i++) { await page.evaluate((i) => LP.app.wizard.go(i), i); odd.push(...await oddNumbers(page, `${l}, the wizard's chapter ${i + 1}`)); }
      await page.click('#btnAnalysis'); await settle(150);
    }
    await page.evaluate(() => document.getElementById('langDe').click()); await settle(200);
    // undo, and the assistant's way on after the demo was loaded: to the analysis, here with the earlier result and its note
    await undoes(page, tag, settle, "the optimiser's result");
    await page.click('#btnWizard'); await settle(300); await page.click('#wizExample'); await settle(200);
    const onward = await page.evaluate(() => { const q = (id) => document.getElementById(id), r = q('wizToAnalysis').getBoundingClientRect(); return { shown: r.height > 0 && r.bottom <= window.innerHeight, said: q('wizSays').textContent === LP.app.t('w_exampleLoaded') }; });
    await page.click('#wizToAnalysis'); await settle(300);
    const landed = await page.evaluate(() => { const A = LP.app, q = (id) => document.getElementById(id); return { analysis: !A.wizard.open && !q('app').classList.contains('wiz') && A.state.wizDone, demo: A.state.presetId === 'demo', note: !!q('btnStaleRun').offsetParent, idle: !A.busy, gone: q('wizLoaded').classList.contains('hide') && !A.wizard.loaded }; });
    check(Object.values(onward).concat(Object.values(landed)).every(Boolean), tag('the assistant, after loading the demo: a confirmation in view, announced, whose button leads to the analysis; it is gone afterwards'), JSON.stringify({ onward, landed }));
    await page.click('#btnStaleUndo'); await settle(200);

    // ----- FIFORev: every example it accepts, compared with its own baseline; the ones it refuses -----
    section(tag('FIFORev plans'));
    const lang = (l) => page.evaluate((x) => document.getElementById(x === 'de' ? 'langDe' : 'langEn').click(), l).then(() => settle(150));
    const engine = async (kind) => { await page.selectOption('#freEngine', kind); await settle(100); };
    const pick = (kind) => page.click(`#freView button[value="${kind}"]`); // which of two results is on screen
    const load = async (id) => { if (id === 'g') await loadLegacyG(); else { await page.selectOption('#selPreset', id); await settle(200); } };
    const runAll = async () => { // starts a run and waits until it has finished (FIFORev, a comparison or a refusal)
      await page.click('#btnOptimize');
      return page.waitForFunction(() => !LP.app.busy, null, { timeout: 300000 }).then(() => true, () => false);
    };
    const single = {}; // this browser's FIFORev plans, for the comparison
    // records the entry for --update-baseline (the same in every browser of the run), else compares it with the baseline
    const baselineFifo = (id, entry) => {
      const prev = fresh.fifo.presets[id];
      if (prev && JSON.stringify(prev) !== JSON.stringify(entry)) check(false, tag(`${id}: FIFORev gives the same plan in every browser of this run`), `before ${JSON.stringify(prev)}, now ${JSON.stringify(entry)}`);
      fresh.fifo.presets[id] = entry;
      if (flag('update-baseline')) return;
      const b = baseline && baseline.fifo && baseline.fifo.presets[id];
      if (!b) { check(false, tag(`${id}: FIFORev baseline`), 'no entry under "fifo" in scripts/baseline.json (run with --update-baseline)'); return; }
      const diff = [...new Set([...Object.keys(b), ...Object.keys(entry)])].filter((k) => JSON.stringify(b[k]) !== JSON.stringify(entry[k])).map((k) => `${k}: baseline ${JSON.stringify(b[k])}, now ${JSON.stringify(entry[k])}`);
      check(!diff.length, tag(`${id}: FIFORev's result is the baseline's` + (entry.refused ? ` (refused: ${entry.refused.join(', ')})` : ` (T* ${entry.Tstar}, own count ${entry.nativeRunway}, ${entry.placements} deposits, digest ${entry.digest})`)), diff.join('; '));
    };
    await engine('fifo');
    for (const id of presets) {
      await load(id);
      const blocked = await page.evaluate(() => { try { return LP.fifoRevAdapter.adapt(LP.app.state, { deferEngineValidation: true }).report.issues.filter((i) => i.severity === 'blocking').map((i) => i.code); } catch (e) { return ['unreadable: ' + e.message]; } });
      if (blocked.length) { // refused: nothing runs, the box above the tiles says why in the page's language, the badge is no failure
        await page.evaluate(() => { window.__before = LP.app.view; });
        await runAll(); await settle(200);
        const seen = [];
        for (const l of ['de', 'en']) {
          await lang(l);
          seen.push(await page.evaluate((l) => {
            const A = LP.app, box = document.getElementById('freRefusal'), badge = document.getElementById('solverBadge'), text = box.textContent;
            const issues = LP.fifoRevAdapter.adapt(A.state, { deferEngineValidation: true }).report.issues.filter((i) => i.severity === 'blocking');
            const other = LP.i18n[l === 'de' ? 'en' : 'de'];
            return { l, shown: !box.classList.contains('hide') && text.includes(A.t('fre_refuseTitle')) && issues.every((i) => text.includes(LP.views.freIssueText(i))),
              tax: !issues.some((i) => i.code === 'tax') || text.includes(A.t('fre_bl_tax', { g: A.t('f_taxOn') })), foreign: text.includes(other.fre_refuseTitle),
              noResult: A.view === window.__before && (!A.view || A.stale) && document.getElementById('runSheet').classList.contains('hide'),
              badge: !badge.classList.contains('err') && document.getElementById('solverText').textContent !== A.t('s_failed') && document.getElementById('verifyError').classList.contains('hide'), text: text.slice(0, 160) };
          }, l));
        }
        await lang('de');
        const bad = seen.filter((s) => !(s.shown && s.tax && !s.foreign && s.noResult && s.badge));
        check(!bad.length, tag(`${id}: refused by FIFORev (${blocked.join(', ')}); no result, the reasons in German and in English, the badge shows no failure`),
          bad.map((s) => `${s.l}: box ${s.shown}, tax reason ${s.tax}, other language ${s.foreign}, no result ${s.noResult}, badge ${s.badge}: "${s.text}"`).join('; '));
        baselineFifo(id, { refused: blocked });
        continue;
      }
      const ok = await runAll() && await page.waitForFunction(() => LP.app.view && LP.app.view.engine === 'fifo' && !LP.app.stale, null, { timeout: 5000 }).then(() => true, () => false);
      if (!check(ok, tag(`${id}: planned with FIFORev`), await page.evaluate(() => (document.getElementById('verifyError').textContent || 'no FIFORev result').slice(0, 200)))) continue;
      const r = await readPlan(page);
      single[id] = r;
      check(r.reconciles, tag(`${id} (${r.scenario}): FIFORev's monthly waterfall reconciles; ${r.Tstar + 1} months by the app's rule, ${r.nativeRunway} by its own count, ${r.placements} new deposits, interest ${(r.interestCents / 100).toFixed(2)}`));
      baselineFifo(id, { rateScenario: r.scenario, Tstar: r.Tstar, nativeRunway: r.nativeRunway, placements: r.placements, digest: r.digest, interestCents: r.interestCents });
      const step = await nextStep(page);
      check(!step.bad.length, tag(`${id}: "Als Nächstes" and the action list agree: ${step.when}, ${step.val}, ${step.sub}; the same count on all ${step.days} dates of the plan`), step.bad.slice(0, 5).join('; '));
    }
    // #20: the demo with FIFORev's new deposits rounded up to whole euros, chosen in the inputs; its own baseline entry
    if (single.demo) {
      await load('demo');
      const round = (v) => page.evaluate((v) => { const s = document.getElementById('in-fre-round'); s.value = v; s.dispatchEvent(new Event('change')); return LP.app.state.placementRounding || ''; }, v);
      const set = await round('CEILING');
      const ok = set === 'CEILING' && await runAll() && await page.waitForFunction(() => LP.app.view && LP.app.view.engine === 'fifo' && !LP.app.stale, null, { timeout: 5000 }).then(() => true, () => false);
      if (check(ok, tag('demo, FIFORev rounding new deposits up to whole euros: planned'), 'setting ' + set)) {
        const r = await readPlan(page), d = await page.evaluate(() => { const A = LP.app, x = A.view.diagnostics.notes.rounding, text = document.getElementById('frePanels').textContent;
          // the notes' parts add up to every new deposit (the table's row) and the others to the deposit rows with cents in the action list
          const rows = A.view.plannedActions.filter((w) => w[1] === 'placement'), cents = rows.filter((w) => Math.round(w[4] * 100) % 100).length;
          return { x, table: A.view.sim.tranches.filter((y) => y.kind === 'new').length, rows: rows.length, cents,
            said: !!x && text.includes(A.t('fre_roundNote', { w: A.n0(x.whole), n: A.n0(x.placements) })) && text.includes(A.t(x.placements - x.whole === 1 ? 'fre_roundRest1' : 'fre_roundRest', { r: A.n0(x.placements - x.whole), list: '' }).split(':')[0]),
            whole: A.view.compatibility.issues.some((i) => i.code === 'denomination' && i.params.rounding === 'CEILING') }; });
        const x = d.x || {}, sum = x.whole + x.second + x.payout + x.cents;
        check(r.reconciles && x.placements > 0 && sum === x.placements && x.placements === d.table && d.rows === d.table && x.placements - x.whole === d.cents && d.said && d.whole,
          tag(`demo, rounded up to whole euros: ${x.whole} whole + ${x.second} second in a row + ${x.payout} reinvest a payout + ${x.cents} fell back to cents = ${sum} new deposits, as in the table (${d.table}); ${d.cents} rows with cents in the action list; the notes say so; ${r.Tstar + 1} months, ${r.placements} deposits`), JSON.stringify(d));
        baselineFifo('demo+ceiling', { rateScenario: r.scenario, Tstar: r.Tstar, nativeRunway: r.nativeRunway, placements: r.placements, digest: r.digest, interestCents: r.interestCents });
      }
      check(await round('') === '' && !Object.prototype.hasOwnProperty.call(await page.evaluate(() => LP.app.state), 'placementRounding'), tag('back to the cent: the saved inputs no longer carry the setting'));
      const read = await page.evaluate(() => ['ceiling', 'Ceiling', 'CEILING', 'cents', 'NEAREST', 1].map((v) => LP.app.normalize({ placementRounding: v }).placementRounding || ''));
      check(read.join() === 'CEILING,CEILING,CEILING,,,', tag('a plan file with "ceiling" in any case is read as whole euros; any other value as to the cent'), read.join());
    }
    const counts = await dayCounts(page);
    check(!counts.length, tag('"Als Nächstes" counts no money twice: deposits with the transfers that bring the money, transfers alone, a chain through a third account, a transfer there and back, a closure'), counts.join('; '));
    // with a FIFORev result on screen; then with the refusal box (the example FIFORev refuses, loaded and run again)
    if (!await page.evaluate(() => !!(LP.app.view && LP.app.view.engine === 'fifo' && !LP.app.stale))) { await load(presets.find((id) => single[id]) || 'demo'); await runAll(); await settle(300); }
    await widths('the analysis with a FIFORev result');
    const refused = presets.find((id) => fresh.fifo.presets[id] && fresh.fifo.presets[id].refused);
    if (refused) {
      await load(refused); await runAll(); await settle(200);
      check(await page.evaluate(() => !document.getElementById('freRefusal').classList.contains('hide')), tag(`${refused}: the refusal box is showing`));
      await widths('the analysis with the refusal box');
    }

    // ----- the comparison: both methods in one run -----
    section(tag('Comparison of both methods'));
    await load('demo'); await engine('both');
    /* issue 22: while both methods calculate, the progress dialog keeps its width, at 320 px (the sheet across the
       window) and at 768 px (the 440 px box): no sideways scroll inside it, the heading's timer and the bar inside it */
    await page.setViewportSize({ width: 320, height: 900 }); await settle(150);
    await page.click('#btnOptimize');
    const fit = [];
    for (const w of [320, 768]) {
      if (w !== 320) await page.setViewportSize({ width: w, height: 900 });
      const m = await page.waitForFunction(() => {
        const A = LP.app, h = document.getElementById('runTitle'); if (!LP.views.RS.visible || h.textContent !== A.t('fre_runTitleBoth')) return false;
        const r = document.getElementById('runIn'), box = r.getBoundingClientRect(), right = (id) => document.getElementById(id).getBoundingClientRect().right;
        return { sw: r.scrollWidth, cw: r.clientWidth, time: right('runTime'), bar: right('runBar'), box: box.right };
      }, null, { timeout: 20000, polling: 'raf' }).then((h) => h.jsonValue(), () => null);
      if (!m) fit.push(`${w}px: the dialog was not open with both methods calculating`);
      else if (!(m.sw <= m.cw && m.time <= m.box && m.bar <= m.box)) fit.push(`${w}px: content ${m.sw}px in ${m.cw}px, timer to ${Math.round(m.time)}, bar to ${Math.round(m.bar)}, box to ${Math.round(m.box)}`);
    }
    const both = await page.waitForFunction(() => !LP.app.busy, null, { timeout: 300000 }).then(() => true, () => false);
    await page.setViewportSize({ width: 1280, height: 900 }); await settle(200);
    check(!fit.length, tag('while both methods calculate, the progress dialog keeps its width at 320 and 768 px: no sideways scroll, the timer and the bar inside it'), fit.join('; '));
    if (check(both && await page.evaluate(() => !LP.app.stale && !!LP.app.view), tag('demo with both methods: the run finished with a result'))) {
      const table = () => page.evaluate(() => {
        const A = LP.app, rows = {}, on = !document.getElementById('freViewControl').classList.contains('hide');
        for (const tr of document.querySelectorAll('#frePanels tbody tr')) rows[tr.querySelector('th').textContent] = Array.from(tr.querySelectorAll('td')).map((td) => td.textContent);
        const col = Array.from(document.querySelectorAll('#frePanels thead th')).slice(1).map((th) => th.textContent);
        return { rows, col, options: on ? Array.from(document.querySelectorAll('#freView button')).map((o) => o.value) : [], months: rows[A.t('fre_rowMonths')], own: rows[A.t('fre_rowOwn')], status: rows[A.t('fre_rowStatus')],
          names: { milp: A.t('fre_nameMilp'), fifo: A.t('fre_nameFifo') } };
      });
      const t0 = await table();
      check(t0.options.join() === 'milp,fifo' && !t0.status && t0.months && t0.months.length === 2 && t0.months.every((s) => /\d/.test(s)), tag('both results arrived: the picker offers both, the details panel has the months of both and no row for a method that did not finish'), `picker ${t0.options.join()}, months ${t0.months}, status ${t0.status}`);
      // the details are open by themselves; folded by hand they stay folded while the picker switches the result
      const unfolded = await page.evaluate(() => { const d = document.getElementById('freResults'), was = d.open; d.open = false; return was; });
      // the picker switches the result on screen without a new calculation
      const sw = await page.evaluate(() => { window.__milpView = LP.app.view; return { engine: LP.app.view.engine || 'milp', runId: LP.app.runId }; });
      await pick('fifo'); await settle(300);
      const fifoInCmp = await readPlan(page);
      const sw2 = await page.evaluate(() => ({ engine: LP.app.view.engine, runId: LP.app.runId, busy: LP.app.busy, sheet: !document.getElementById('runSheet').classList.contains('hide') }));
      await pick('milp'); await settle(300);
      const milpInCmp = await readPlan(page);
      const sw3 = await page.evaluate(() => ({ same: LP.app.view === window.__milpView, runId: LP.app.runId, busy: LP.app.busy }));
      check(sw.engine === 'milp' && sw2.engine === 'fifo' && sw3.same && sw.runId === sw2.runId && sw2.runId === sw3.runId && !sw2.busy && !sw2.sheet && !sw3.busy,
        tag('the picker switches between the two results without a new calculation'), JSON.stringify({ sw, sw2, sw3 }));
      check(unfolded && await page.evaluate(() => !document.getElementById('freResults').open), tag('the details of the comparison are open by themselves, and stay folded once folded by hand while the result is switched'), `open after the run: ${unfolded}`);
      // the details panel: the months of each single run, FIFORev's own count
      await page.evaluate(() => { document.getElementById('freResults').open = true; }); await settle(150);
      const months = await page.evaluate((x) => { const A = LP.app; return { milp: A.t('k_months', { n: x.milp }), fifo: A.t('k_months', { n: x.fifo }), own: A.t('k_months', { n: x.own }) }; },
        { milp: (fresh.presets.demo || (baseline && baseline.presets.demo) || {}).Tstar + 1, fifo: single.demo ? single.demo.Tstar + 1 : -1, own: single.demo ? single.demo.nativeRunway : -1 });
      const t1 = await table();
      check(t1.col.join() === [t1.names.milp, t1.names.fifo].join() && t1.months && t1.months[0] === months.milp && t1.months[1] === months.fifo && t1.own && t1.own[1] === months.own,
        tag(`the details panel shows the months of the single runs (optimiser ${months.milp}, FIFORev ${months.fifo}) and FIFORev's own count (${months.own})`),
        `columns ${t1.col}, months ${t1.months}, own count ${t1.own}`);
      const ref = flag('update-baseline') ? fresh.presets.demo : baseline && baseline.presets.demo, fref = single.demo;
      check(!!ref && milpInCmp.Tstar === ref.Tstar && milpInCmp.digest === ref.digest && milpInCmp.placements === ref.placements,
        tag("the optimiser's plan in the comparison is the demo's baseline plan"), `baseline T* ${ref && ref.Tstar} digest ${ref && ref.digest}, comparison T* ${milpInCmp.Tstar} digest ${milpInCmp.digest}`);
      check(!!fref && fifoInCmp.digest === fref.digest && fifoInCmp.Tstar === fref.Tstar && fifoInCmp.nativeRunway === fref.nativeRunway && fifoInCmp.interestCents === fref.interestCents,
        tag("FIFORev's plan in the comparison is the one of its single run"), `single ${fref && fref.digest}, comparison ${fifoInCmp.digest}`);
      await pick('fifo'); await settle(300);
      for (const l of ['de', 'en']) { await lang(l); await page.evaluate(() => { document.getElementById('freResults').open = true; }); odd.push(...await oddNumbers(page, `${l}, FIFORev's analysis and the comparison`)); }
      await pick('milp'); await lang('de');
      // layout: the details panel open; the toolbar with the fourth select at 1280 px in both languages
      for (const l of ['de', 'en']) {
        await lang(l);
        await widths(`the comparison with its details panel open (${l === 'de' ? 'German' : 'English'})`, async () => { await page.evaluate(() => { document.getElementById('freResults').open = true; }); await settle(100); });
      }
      const bar = [];
      for (const l of ['de', 'en']) {
        await lang(l); await page.setViewportSize({ width: 1280, height: 900 }); await settle(250);
        const o = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - window.innerWidth, cmp: document.getElementById('app').classList.contains('cmp'),
          out: Array.from(document.querySelectorAll('.top button, .top select, .top label')).filter((n) => n.offsetParent && n.getBoundingClientRect().right > window.innerWidth + 0.5).map((n) => n.id || n.textContent.trim().slice(0, 20)) }));
        if (!o.cmp) bar.push(`${l}: the toolbar is not in comparison mode`);
        if (o.over > 0) bar.push(`${l}: ${o.over}px too wide`);
        if (o.out.length) bar.push(`${l}: past the right edge: ${o.out.join(', ')}`);
      }
      await lang('de');
      check(!bar.length, tag('no sideways overflow of the toolbar while comparing at 1280 px, in German and English'), bar.join('; '));
      await page.evaluate(() => { document.getElementById('freResults').open = false; });
      // where the toolbar is pinned it is one row: from 1360 px up to wide screens (the page is at most 1680 px wide),
      // for one method and while two are compared, in both languages
      const rows = [];
      for (const l of ['de', 'en']) {
        await lang(l);
        for (const e of ['both', 'milp']) {
          await page.selectOption('#freEngine', e); await settle(100);
          for (const w of [1360, 1440, 1599, 1600, 1680, 1920]) {
            await page.setViewportSize({ width: w, height: 900 }); await settle(120);
            const g = await page.evaluate(() => { const ys = Array.from(document.querySelectorAll('#modes, .top .ctl > *, .top .sets > *')).filter((n) => n.offsetParent).map((n) => { const r = n.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2); }); return { lines: new Set(ys).size, h: Math.round(document.querySelector('.top').getBoundingClientRect().height) }; });
            if (g.lines > 1) rows.push(`${l}, ${e}, ${w} px: the controls stand on ${g.lines} lines (toolbar ${g.h} px high)`);
          }
        }
      }
      check(!rows.length, tag('the toolbar is one row from 1360 to 1920 px, for one method and for two, in German and English'), rows.join('; '));
      // below that the title, the navigation and the settings are the first row and the analysis's own controls the second,
      // comparing included: one more select never adds a third
      const tall = [];
      for (const l of ['de', 'en']) {
        await lang(l);
        for (const e of ['both', 'milp']) {
          await page.selectOption('#freEngine', e);
          for (const w of [721, 768, 900, 1100, 1280, 1359]) {
            await page.setViewportSize({ width: w, height: 900 }); await settle(350);
            // the charts follow the window 150 ms later, on a busy machine later still; what stays too wide fails below
            await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth, null, { timeout: 3000 }).catch(() => {});
            const g = await page.evaluate(() => {
              const lines = (s) => new Set(Array.from(document.querySelectorAll(s)).filter((n) => n.offsetParent).map((n) => { const r = n.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2); }));
              const r = (s) => document.querySelector(s).getBoundingClientRect(), first = [r('.top .brand'), r('#modes'), r('.top .sets')];
              return { one: new Set(first.map((x) => Math.round(x.bottom))).size === 1 && first.every((x) => x.width > 0), own: lines('.top .ctl > *').size, below: r('.top .ctl').top >= first[1].bottom, over: document.documentElement.scrollWidth - window.innerWidth };
            });
            if (!g.one || g.own !== 1 || !g.below || g.over > 0) tall.push(`${l}, ${e}, ${w} px: ${JSON.stringify(g)}`);
          }
        }
      }
      await lang('de'); await page.selectOption('#freEngine', 'both'); await page.setViewportSize({ width: 1280, height: 900 }); await settle(200);
      check(!tall.length, tag('from 721 to 1359 px the toolbar is two rows, the title, the navigation and the settings above the analysis\'s own controls, for one method and for two, in German and English'), tall.join('; '));
    }
    await engine('milp');
    check(!odd.length, tag('every number follows one rule: whole euros, two decimals for percentages and percentage points, one for seconds, in the analysis of both methods, the comparison, the wizard and every step of the step-by-step view, in German and English'), odd.slice(0, 8).join('; ') + (odd.length > 8 ? ` and ${odd.length - 8} more` : ''));

    // ----- runs that are cancelled, that fail, and step by step with each method: a page of their own -----
    await runEnds(browser, url, tag);

    // ----- a phone that is touched: a page of its own (Playwright's Firefox has no such page) -----
    if (name === 'firefox') note(tag('the touch checks are skipped: no touch phone in Firefox')); else await onTouch(browser, url, tag);

    // ----- the in-app consistency check: the last group of the inputs, closed until it is opened -----
    if (flag('quick')) note(tag('consistency check skipped (--quick)'));
    else {
      section(tag('Consistency check'));
      if (!await page.locator('#side').isVisible()) { await page.click('#btnInputs'); await settle(300); }
      check(await page.evaluate(() => { const g = document.getElementById('grp-selftest'); return g === document.getElementById('sideBody').lastElementChild && !g.open; }), tag('the consistency check is the last group of the inputs, closed'));
      await page.click('#grp-selftest > summary'); await settle(200); await page.click('#btnSelftest');
      const done = await page.waitForFunction(() => { const b = document.getElementById('tests'), l = b.lastElementChild; return l && /^\d+\/\d+$/.test((l.querySelector('.pill') || {}).textContent || ''); }, null, { timeout: 400000 }).then(() => true, () => false);
      const r = await page.evaluate(() => { const rows = Array.from(document.getElementById('tests').children); const sum = rows.pop(); return { sum: sum ? sum.textContent : '', bad: rows.filter((n) => !n.querySelector('.pill.ok')).map((n) => n.textContent) }; });
      check(done && !r.bad.length, tag('in-app consistency check: ' + (/(\d+\/\d+)/.exec(r.sum) || ['', 'did not finish'])[1]), r.bad.join('; '));
    }
    check(!errors.length, tag('no page errors'), errors.slice(0, 5).join(' | '));
  } catch (e) {
    check(false, tag('the browser run'), e.message.split('\n')[0]);
  } finally {
    await browser.close();
  }
}

/* The numbers on the page that do not follow the app's one rule (the head of src/app/ui/format.js): money with cents,
   percentages or percentage points without exactly two decimals, seconds and average terms without one, and any other
   number with one or more than two; read from every visible text, the words for hovering and for screen readers, one
   tooltip of each chart, and the fields (after a comma at least two decimals). The inputs are drawn with every fold open.
   Left out: what the app says with cents on purpose (the consistency check, a rejected plan, FIFORev's threshold), names of
   the rate scenarios ("um 1 Pp"), church tax, planning years, and the handbook, whose prose also cites laws and history. */
function oddNumbers(page, where) {
  return page.evaluate((where) => {
    const A = LP.app, bad = new Set(), charts = Object.values(LP.views.charts).filter((c) => c && c.getDom && c.getDom().offsetParent), i18n = Object.values(LP.i18n).filter((d) => d.sc_events);
    const names = i18n.flatMap((d) => Object.keys(d).filter((k) => /^sc_/.test(k)).map((k) => d[k])).filter((s) => /\d/.test(s));
    const allowed = i18n.map((d) => d.fre_work.split('{q}')[0].split('{n}')[1]); // "… plan variants calculated; interest differences below 1,00 €"
    const open = Array.from(document.querySelectorAll('details:not([open])')); open.forEach((d) => { d.open = true; });
    charts.forEach((c) => { try { c.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 }); } catch (e) { /* a chart without that point */ } });
    const read = (text) => {
      if (!/\d/.test(text) || allowed.some((s) => text.includes(s))) return;
      let s = text.replace(/\s+/g, ' '); names.forEach((n) => { s = s.split(n.replace(/\s+/g, ' ')).join(''); });
      for (const m of s.matchAll(/(\d[\d.]*)(?:,(\d+))? ?(€|%|Pp\b|pp\b|s\b|M\b|m\b|Jahre\b|years\b)?/g)) {
        const unit = m[3] || '', dec = (m[2] || '').length, ok = unit === '€' ? !dec : /%|pp/i.test(unit) ? dec === 2 : unit === 's' ? dec === 1 : /^(M|m|Jahre|years)$/.test(unit) ? dec <= 1 : dec === 0 || dec === 2;
        if (!ok) bad.add(`${m[0]} in "${s.trim().slice(0, 70)}"`);
      }
    };
    const seen = (e) => e && e.checkVisibility({ visibilityProperty: true }) && !e.closest('script, style, code, .toasts, #tests, #verifyError, #handbook, #in-church');
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (walk.nextNode()) if (seen(walk.currentNode.parentElement)) read(walk.currentNode.nodeValue);
    for (const e of document.querySelectorAll('[title], [aria-label], [aria-valuetext]')) if (seen(e)) for (const a of ['title', 'aria-label', 'aria-valuetext']) read(e.getAttribute(a) || '');
    for (const e of document.querySelectorAll('input[type="text"]')) if (seen(e) && e.id !== 'wq06') for (const s of [e.value, e.placeholder]) if (/^[+-]?[\d.]+,\d$/.test(s)) bad.add(`the field ${e.id} with ${s}`);
    charts.forEach((c) => c.dispatchAction({ type: 'hideTip' })); open.forEach((d) => { d.open = false; });
    return Array.from(bad).map((s) => `${where}: ${s}`);
  }, where);
}
/* What the formats make of single values, and one field of each kind: what is typed is echoed in the field's format and
   stored as shown; leaving a field without typing stores nothing. The inputs of the page are not changed. */
function numberFields(page) {
  return page.evaluate(() => {
    const A = LP.app, bad = [], flat = (s) => s.replace(/\u00a0/g, ' '), is = (what, got, want) => { if (got !== want) bad.push(`${what}: ${got} instead of ${want}`); };
    for (const [v, kind, want] of [[1500, 'eur', '1.500'], [1234.5, 'eur', '1.234,50'], [-300, 'eur', '-300'], [0, 'eur', '0'], [2.5, 'rate', '2,50'], [2.75, 'rate', '2,75'], [3.125, 'rate', '3,125'], [2, 'rate', '2,00'], [-0.25, 'rate', '-0,25'], [12, '', '12'], [3.5, '', '3,5'], [null, 'eur', '']]) is(`${v} in a field`, A.numStr(v, kind), want);
    for (const [got, want] of [[A.eur(9306.36), '9.306 €'], [A.eur(-0.2), '0 €'], [A.eurSome(0), '0 €'], [A.eurSome(0.3), '< 1 €'], [A.eurSome(0.5), '1 €'], [A.eur2(0.3), '0,30 €'], [A.pct(76.4), '76,40 %'], [A.pp(0.25), '+0,25 ' + A.t('unit_pp')], [A.pp(-1), '\u22121,00 ' + A.t('unit_pp')], [A.secs(2000), '2,0 s']]) is('for reading', flat(got), want);
    for (const [o, typed, shown, stored] of [[{ eur: true, value: 1234.567 }, '1234,567', '1.234,57', 1234.57], [{ eur: true, value: 5 }, '99,5', '99,50', 99.5], [{ rate: true, value: 2.5 }, '3,125', '3,125', 3.125], [{ rate: true, value: 2.5 }, '3', '3,00', 3], [{ value: 6 }, '7', '7', 7]]) {
      const got = [], inp = A.numField(Object.assign({ id: 'check-number' }, o), (v) => got.push(v)); document.body.appendChild(inp);
      inp.focus(); inp.blur(); if (got.length) bad.push(`${JSON.stringify(o)}: ${got} stored without typing`);
      inp.value = typed; inp.dispatchEvent(new Event('change')); is(`${typed} typed`, inp.value, shown); is(`${typed} stored`, got.join(), String(stored)); inp.remove();
    }
    return bad;
  });
}
/* What a phone does under a finger, on the demo; the page of an iPhone 14 Pro (393 px, a coarse pointer that does not hover). */
async function onTouch(browser, url, tag) {
  section(tag('Touch'));
  const { defaultBrowserType, ...phone } = pw.devices['iPhone 14 Pro'], ctx = await browser.newContext({ ...phone, locale: 'de-DE' }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const settle = async (ms = 200) => { await page.waitForTimeout(ms); await still(page); };
  const run = async () => { await page.evaluate(() => document.getElementById('btnOptimize').click()); await page.waitForFunction(() => LP.app.view && !LP.app.busy && !LP.app.stale, null, { timeout: 200000, polling: 100 }); await settle(400); };
  // the places below each switch, in every state it has: one entry each when nothing moves
  const places = () => page.evaluate(() => {
    const q = (id) => document.getElementById(id), A = LP.app, out = {};
    const at = (sec, ...ids) => ids.map((id) => { const r = q(id).getBoundingClientRect(); return Math.round(r.top - q(sec).getBoundingClientRect().top) + '+' + Math.round(r.height); }).join(' ');
    const add = (k, v) => { (out[k] = out[k] || new Set()).add(v); }, below = (chart, leg) => q(leg).getBoundingClientRect().top >= q(chart).getBoundingClientRect().bottom;
    for (const m of ['wfMonth', 'wfYear']) { q(m).click(); const n = q('wfSel').options.length; for (let i = 0; i < n; i++) { add('waterfall', at('sec-waterfall', 'wfYear', 'chartWf', 'wfLegend')); q('wfNext').click(); } A.wf.idx = 0; }
    for (let i = 0; i < 2; i++) { q('actShowMat').click(); add('actions', at('sec-actions', 'actShowMat') + ' ' + Math.round(q('acts').getBoundingClientRect().top - q('sec-actions').getBoundingClientRect().top)); }
    for (const m of ['strTot', 'strLiq']) { q(m).click(); add('comparison', at('sec-comp', 'chartStrat', 'cmpLegend', 'chartScen', 'scenTable')); }
    const moved = Object.entries(out).filter(([, v]) => v.size > 1).map(([k, v]) => k + ' ' + [...v].join(' or '));
    const above = [['chartWf', 'wfLegend'], ['gantt', 'ladderLegend'], ['chartStrat', 'cmpLegend']].filter(([c, l]) => !below(c, l)).map(([, l]) => l);
    if (innerWidth < 720 && !(q('cmpLegend').getBoundingClientRect().bottom <= q('chartScen').getBoundingClientRect().top)) above.push('cmpLegend not between the charts');
    if (innerWidth > 1000 && !below('chartScen', 'cmpLegend')) above.push('cmpLegend beside chartScen');
    return { moved, above, box: q('actShowMat').parentNode.offsetHeight };
  });
  const tip = (id) => page.evaluate((id) => { const n = [...document.getElementById(id).children].find((x) => x.style.zIndex); return !!n && n.style.visibility !== 'hidden' && n.style.display !== 'none'; }, id);
  const to = (id, y) => page.evaluate(([id, y]) => window.scrollTo({ top: document.getElementById(id).getBoundingClientRect().top + window.scrollY - y, behavior: 'instant' }), [id, y]).then(() => settle(300));
  const tapAt = async (id, x, y) => { const r = await page.locator('#' + id).boundingBox(); await page.touchscreen.tap(r.x + x, r.y + y); await settle(200); };
  try {
    await page.goto(url); await page.waitForFunction(() => !!(window.LP && LP.app && LP.app.wizard && window.echarts), null, { timeout: 30000 });
    await page.evaluate(() => document.getElementById('emptyExample').click()); await settle(400);
    const moved = [], above = [], small = [];
    for (const kind of ['milp', 'fifo']) {
      await page.evaluate((k) => { const n = document.getElementById('freEngine'); n.value = k; n.dispatchEvent(new Event('change', { bubbles: true })); }, kind); await settle(200); await run();
      for (const [w, l] of kind === 'milp' ? [[360, 'de'], [360, 'en'], [393, 'de'], [440, 'en'], [1440, 'de']] : [[360, 'de'], [393, 'en']]) {
        await page.setViewportSize({ width: w, height: 760 }); await page.evaluate((x) => document.getElementById(x === 'de' ? 'langDe' : 'langEn').click(), l); await settle(300);
        const r = await places(), on = `${kind} ${l} ${w}px: `;
        moved.push(...r.moved.map((x) => on + x)); above.push(...r.above.map((x) => on + x)); if (w < 720 && r.box < 44) small.push(on + r.box);
      }
    }
    check(!moved.length, tag('the waterfall in every year and month, the action list with and without maturities and the comparison\'s two charts keep the place of everything below their switches: 360 to 1440 px, with either method'), moved.join('; '));
    check(!above.length, tag('every legend stands below its chart; on a phone the comparison\'s stands between its two'), above.join('; '));
    check(!small.length, tag('the maturities\' checkbox is a row of 44 px on a phone'), small.join('; '));

    await page.setViewportSize({ width: 393, height: 660 }); await page.evaluate(() => document.getElementById('langDe').click()); await settle(400);
    const wrong = [];
    await to('chartWf', 200); await tapAt('chartWf', 180, 20); if (await tip('chartWf')) wrong.push('a tap opens the waterfall\'s tooltip');
    await to('chartStrat', -75); await tapAt('chartStrat', 170, 215);
    if (!await tip('chartStrat')) wrong.push('a tap opens no tooltip in the line chart');
    const cover = await page.evaluate(() => {
      const box = [...document.getElementById('chartStrat').children].find((x) => x.style.zIndex); box.style.pointerEvents = 'auto'; // ECharts lets the pointer through it, and elementFromPoint would too
      const t = box.getBoundingClientRect(), n = document.querySelector('#nav .nav').getBoundingClientRect(), y = Math.max(t.top, n.top) + 4;
      return { over: Math.min(t.bottom, n.bottom) - Math.max(t.top, n.top), nav: [0.1, 0.5, 0.9].every((k) => !!document.elementFromPoint(n.left + n.width * k, y).closest('#nav')) };
    });
    if (!(cover.over > 8) || !cover.nav) wrong.push('the navigation over an open tooltip: ' + JSON.stringify(cover));
    await page.evaluate(() => window.scrollBy({ top: 40, behavior: 'instant' })); await settle(300); if (await tip('chartStrat')) wrong.push('the tooltip stays while the page scrolls');
    await to('chartStrat', 200); await tapAt('chartStrat', 170, 100); const open = await tip('chartStrat'); await tapAt('chartStrat', 60, -100); if (!open || await tip('chartStrat')) wrong.push('the tooltip stays after a tap outside its chart');
    const held = await page.evaluate(() => ['chartStrat'].filter((id) => LP.views.charts[id].getOption().dataZoom.some((z) => z.type === 'inside'))); if (held.length) wrong.push(held + ' takes a finger\'s drag');
    if (browser.browserType().name() === 'chromium') { // a real swipe, which WebKit's driver does not have
      const cdp = await ctx.newCDPSession(page), r = await page.locator('#chartStrat').boundingBox(), y0 = await page.evaluate(() => window.scrollY); let y = r.y + 200;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + 170, y }] });
      for (let k = 0; k < 8; k++) { y -= 15; await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: r.x + 170, y }] }); await page.waitForTimeout(12); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await settle(400);
      const by = await page.evaluate(() => window.scrollY) - y0; if (!(by > 60) || await tip('chartStrat')) wrong.push(`a swipe on the line chart scrolled ${by}px, tooltip ${await tip('chartStrat')}`);
    }
    check(!wrong.length, tag('a chart under a finger: a tap opens a tooltip below the navigation, scrolling and a tap elsewhere close it, a swipe scrolls the page, and the waterfall has none'), wrong.join('; '));
    check(!errors.length, tag('no page errors on the touch phone'), errors.slice(0, 3).join(' | '));
  } catch (e) { check(false, tag('the touch checks'), e.message.split('\n')[0]); } finally { await ctx.close(); }
}

/* The tile "Als Nächstes" of the FIFORev result on screen against the action list, both read from the page: where the first
   date places deposits, the tile's amount is the sum of the list's deposits of that date, from their cents, in whole euros
   (its "Anlagen", where it writes one) and its sentence names as many. The count behind the tile (LP.views.dayMoney) is compared on every date of the plan. */
function nextStep(page) {
  return page.evaluate(() => {
    const A = LP.app, bad = [], tile = document.querySelector('#kpis .ov-next'), text = (s) => tile.querySelector(s).textContent;
    const val = text('.val'), sub = text('.fig > .sub'), when = text('.ov-when > .small'), made = A.buildActions(A.view).filter((a) => a.type === 'place' && a.when === when);
    const body = Array.from(document.querySelectorAll('#acts tbody')).find((b) => b.querySelector('.grp-when').textContent === when);
    const listed = body ? Array.from(body.querySelectorAll('tr.place .amt')).map((n) => n.textContent) : [], sum = A.eurSome(made.reduce((n, a) => n + Math.round(100 * a.amount), 0) / 100), head = body ? body.querySelector('.grp').lastElementChild.textContent : '';
    if (!body) bad.push(`the list has no ${when}`);
    if (listed.join() !== made.map((a) => A.eurSome(a.amount)).join()) bad.push(`${when}: the list shows ${listed.join(', ')}`);
    if (listed.length) {
      if (val !== sum) bad.push(`${when}: the tile says ${val}, the list places ${sum}`);
      if (listed.length > 1 && !head.includes(A.t('sum_place', { a: sum }))) bad.push(`${when}: the tile says ${val}, the list's head "${head}"`);
      if (sub !== A.t(listed.length === 1 ? 'ov_nextFifo1' : 'ov_nextFifo', { n: listed.length })) bad.push(`${when}: ${listed.length} deposits in the list, the tile says "${sub}"`);
    }
    const days = {}, cents = (l) => l.reduce((n, a) => n + Math.round(100 * a.amount), 0);
    for (const a of A.buildActions(A.view)) if (['place', 'transfer', 'top-up', 'closure'].includes(a.type) && a.role !== 'automatic-interest') (days[a.date] = days[a.date] || []).push(a);
    for (const [d, l] of Object.entries(LP.views.dayMoney ? days : {})) {
      const m = LP.views.dayMoney(l), got = Math.round(100 * m.sum), made = l.filter((a) => a.type === 'place');
      if (made.length ? got !== cents(made) || m.deposits !== made.length : got > cents(l) || l.some((a) => cents([a]) > got) || m.deposits) bad.push(`${d}: ${JSON.stringify(m)}, the list ${l.map((a) => a.type + ' ' + a.amount).join(', ')}`);
    }
    return { val, sub, when, bad, days: Object.keys(days).length };
  });
}
/* The same count on made-up dates, one for each kind of first date the examples do not have. */
function dayCounts(page) {
  return page.evaluate(() => {
    if (!LP.views.dayMoney) return ['LP.views.dayMoney is missing'];
    const move = (fromId, toId, amount, debitDate = '2027-01-07', settlementDate = debitDate, type = 'transfer') => ({ type, fromId, toId, amount, debitDate, settlementDate }), place = (amount) => ({ type: 'place', amount });
    return [
      ['a transfer and the two deposits made from it', [move('s', 'b', 21068.62), place(9306.36), place(11762.26)], 21068.62, 2],
      ['a deposit beside a transfer that has nothing to do with it', [move('s', 'g', 300), place(1000)], 1000, 1],
      ['one transfer', [move('s', 'g', 300)], 300, 0],
      ['two transfers from two accounts, a top-up among them', [move('s', 'g', 300.1), move('a', 's2', 50.2, undefined, undefined, 'top-up')], 350.3, 0],
      ['a chain through a third account, listed backwards', [move('b', 'c', 100), move('a', 'b', 100)], 100, 0],
      ['a chain in which the third account adds money of its own', [move('a', 'b', 100), move('b', 'c', 150)], 150, 0],
      ['a closed account whose rest is passed on in two parts', [move('a', 'b', 100, undefined, undefined, 'closure'), move('b', 'c', 60), move('b', 'd', 40)], 100, 0],
      ['a transfer that arrives only after the next account has paid', [move('a', 'b', 100, '2027-01-07', '2027-01-12'), move('b', 'c', 100, '2027-01-08')], 200, 0],
      ['a transfer there and back', [move('a', 'b', 100), move('b', 'a', 40)], 100, 0],
      ['an account that is closed empty', [{ type: 'closure', amount: 0 }], 0, 0],
    ].map(([name, day, sum, deposits]) => { const m = LP.views.dayMoney(day); return m.sum === sum && m.deposits === deposits ? '' : `${name}: ${JSON.stringify(m)} instead of ${sum}`; }).filter(Boolean);
  });
}

/* The toolbar is the same in every mode: at 1440, 1024 and 390 px, in German and English, the title, the navigation and the
   settings have the same left edge, width, place in their row and words in the analysis, the handbook, the wizard and the
   step-by-step view (at 1440 px also while two methods are compared), and the first row is as high. The current page, and it
   alone, is marked. On a phone these entries are in the dock's menu, which is opened for it; "Analyse" stands at the top of
   the page modes. Needs a current result of the optimiser on screen. */
async function sameBar(page, tag, settle) {
  const moved = [], modes = {
    analysis: ['', () => {}, () => {}],
    handbook: ['btnHandbook', () => { location.hash = '#handbuch'; }, () => LP.app.handbook.close()],
    wizard: ['btnWizard', () => document.getElementById('btnWizard').click(), () => document.getElementById('btnAnalysis').click()],
    'step by step': ['btnReplay', () => document.getElementById('btnReplay').click(), () => LP.app.replay.close()],
    comparing: ['', () => { const s = document.getElementById('freEngine'); s.value = 'both'; s.dispatchEvent(new Event('change')); }, () => { const s = document.getElementById('freEngine'); s.value = 'milp'; s.dispatchEvent(new Event('change')); }],
  };
  const look = () => page.evaluate(() => {
    const phone = window.innerWidth <= 720, q = (id) => document.getElementById(id), px = (v) => Math.round(v * 10) / 10, out = {};
    const row = document.querySelector('.top-in'), ctl = row.querySelector('.ctl');
    window.scrollTo(0, 0);
    if (phone) q('btnTools').click();
    const from = phone ? q('toolsMenu').getBoundingClientRect() : row.getBoundingClientRect(); // on a phone the menu ends at the dock: it is higher with the selects in it
    for (const id of (phone ? ['btnOver', 'btnWizard', 'btnReplay', 'btnHandbook'] : ['btnAnalysis', 'btnWizard', 'btnReplay', 'btnHandbook']).concat('langSeg', 'btnMenu', 'themeSwitch')) {
      const n = q(id), r = n.getBoundingClientRect(), name = n.id === 'btnMenu' || n.classList.contains('btn') ? n.textContent.trim() : n.textContent.trim() + n.getAttribute('aria-label');
      out[id] = [px(r.left), px(r.width), n.classList.contains('btn') && id !== 'btnMenu' || !phone ? px(r.top - from.top) : '', name, getComputedStyle(n).visibility].join(' ');
    }
    out.marked = Array.from(document.querySelectorAll('.top [aria-current="page"]')).filter((n) => n.offsetParent).map((n) => n.id).join();
    if (phone) q('btnTools').click();
    const t = q('btnHome').getBoundingClientRect(); out.title = [px(t.left), px(t.width), px(t.top)].join(' ');
    // the first row: where the bar is two rows it ends where the second begins, else at its lower padding
    const css = getComputedStyle(row), own = ctl.getBoundingClientRect(), box = row.getBoundingClientRect(), two = own.height > 0 && own.top >= q('btnHome').getBoundingClientRect().bottom;
    out.row = px(two ? own.top - parseFloat(css.rowGap) - box.top : box.height - parseFloat(css.paddingBottom));
    return out;
  });
  for (const lang of ['langDe', 'langEn']) {
    await page.evaluate((id) => document.getElementById(id).click(), lang); await settle(150);
    for (const w of [1440, 1024, 390]) {
      await page.setViewportSize({ width: w, height: 900 }); await settle(250);
      let first = null;
      for (const [name, [own, enter, leave]] of Object.entries(modes)) {
        if (name === 'comparing' && w !== 1440) continue;
        await page.evaluate(enter); await settle(300);
        const at = await look(); if (!first) first = at;
        const diff = Object.keys(at).filter((k) => k !== 'marked' && at[k] !== first[k]), want = own || (w <= 720 ? 'btnOver' : 'btnAnalysis');
        if (diff.length || at.marked !== want) moved.push(`${lang === 'langDe' ? 'de' : 'en'}, ${w} px, ${name}: ${diff.map((k) => `${k} ${at[k]}, in the analysis ${first[k]}`).concat(at.marked === want ? [] : [`marked ${at.marked || 'nothing'}`]).join('; ')}`);
        await page.evaluate(leave); await settle(300);
      }
    }
  }
  await page.evaluate(() => document.getElementById('langDe').click()); await page.setViewportSize({ width: 1280, height: 900 }); await settle(200);
  check(!moved.length, tag('the toolbar is the same in the analysis, the handbook, the wizard and the step-by-step view, at 1440 px also while comparing: place, width and words of every entry, the height of its first row, the current page marked; at 1440, 1024 and 390 px, in German and English'), moved.join(' | '));
}

/* Runs that end otherwise than with a result, in a page of their own (the demo, 1280 px):
   - cancel (Abbrechen, and Escape for a comparison) for each method, without and with an earlier result: no error box,
     the badge as before the run, the earlier result still on screen;
   - an out-of-date FIFORev result: all of it, its notes included, goes quiet by one rule, and nothing moves;
   - inputs prepare() refuses (a holding whose contract opening lies after its maturity), for each method: the run ends,
     not busy, no dialog, the badge says it failed, the box names the holding in German and in English, the earlier
     result stays; once the inputs are corrected the next press calculates;
   - step by step: with a current FIFORev result and with the method FIFORev it says why and runs nothing; with "both" it
     runs the comparison and opens on the optimiser's result; then, with FIFORev's result picked, it points to the picker;
   - the retirement example with "both" (FIFORev refuses it): the optimiser runs alone and goes on to the rate scenarios;
   - a comparison in which FIFORev fails: the optimiser's plan, and the failed method named above the key figures;
   - a start date that does not fit a plan's balance date: refused at the field. */
/* Undo of changed inputs, with a result on the page: a field, the rate scenario and a month of the grid are changed; one
   press puts all of them back and the result is current without a run; the toast's button brings the changes back, and the
   last press leaves the page as it was found. */
async function undoes(page, tag, settle, what) {
  const look = () => page.evaluate(() => {
    const A = LP.app, q = (id) => document.getElementById(id);
    const plain = (s) => JSON.stringify(Object.assign({}, s, { sec: null })); // sec: which chapters of the wizard are answered with yes, filled in as they are shown; not an input
    return { inputs: plain(A.state), saved: plain(JSON.parse(localStorage.getItem('liquiditaetsplaner:' + A.docId))), run: A.runId, idle: !A.busy && !LP.views.RS.open, stale: A.stale, quiet: q('main').classList.contains('stale'), note: q('staleNote').getClientRects().length > 0, badge: q('solverBadge').className + ' ' + q('solverText').textContent,
      due: q('btnOptimize').classList.contains('due'), selects: q('selPreset').value + ' ' + q('selScenario').value, field: q('in-giro').value, months: document.querySelectorAll('#gridTable .is-set').length, line: q('freResultLine').className, panel: q('freResults').className,
      fifo: A.comparisonHas('fifo'), rates: q('btnCompareRates').disabled, step: q('btnReplay').getAttribute('aria-disabled'), y: window.scrollY };
  });
  const back = () => page.click('.toast .btn'), undo = () => page.click('#btnStaleUndo');
  const same = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => `${k} ${String(b[k]).slice(0, 60)} instead of ${String(a[k]).slice(0, 60)}`);
  await page.evaluate(() => { LP.app.save(true); window.__view = LP.app.view; }); const before = await look();
  await page.evaluate(() => {
    const q = (id) => document.getElementById(id), set = (n, v) => { n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); };
    set(q('in-giro'), '7.777'); set(q('selScenario'), Array.from(q('selScenario').options).find((o) => o.value !== LP.app.state.rateScenario).value); set(document.querySelector('#gridTable input'), '500');
  }); await settle(500);
  const changed = await look(); await undo(); await settle(500);
  const undone = await look(); await back(); await settle(500);
  const restored = await look(); await undo(); await settle(500);
  const end = await look(), kept = await page.evaluate(() => LP.app.view === window.__view), bad = [];
  if (!(before.idle && !before.stale && changed.stale && changed.note && changed.field === '7.777' && changed.months === before.months + 1 && changed.inputs !== before.inputs)) bad.push('the changes: ' + JSON.stringify({ ...changed, inputs: '', saved: '' }));
  bad.push(...same(before, undone).map((x) => 'undone: ' + x), ...same(changed, restored).map((x) => 'restored: ' + x), ...same(before, end).map((x) => 'undone again: ' + x));
  check(kept && !bad.length, tag(`undo with ${what}: the inputs, the fields, the badge and all that belongs to the result are as before the changes, no run starts; "restore" brings the changes back`), (kept ? '' : 'another result; ') + bad.slice(0, 6).join('; '));
}

async function runEnds(browser, url, tag) {
  section(tag('Runs that are cancelled or fail, and step by step'));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  const settle = async (ms = 150) => { await page.waitForTimeout(ms); await still(page); }; // and no transition half way
  const idle = (ms = 120000) => page.waitForFunction(() => !LP.app.busy && !LP.views.RS.open, null, { timeout: ms, polling: 100 }).then(() => true, () => false);
  const engine = async (kind, mode) => { await page.selectOption('#freEngine', kind); if (mode) await page.selectOption('#freMode', mode); await settle(100); };
  const pick = (kind) => page.click(`#freView button[value="${kind}"]`); // which of two results is on screen
  const look = () => page.evaluate(() => {
    const A = LP.app, b = document.getElementById('solverBadge'), box = document.getElementById('verifyError');
    return { busy: A.busy, open: LP.views.RS.open, sheet: !document.getElementById('runSheet').classList.contains('hide'), badge: document.getElementById('solverText').textContent, badgeClass: b.className,
      box: box.classList.contains('hide') ? '' : box.textContent, same: A.view === window.__view, stale: A.stale, engine: A.view ? A.view.engine : null, noPlan: !!document.querySelector('#kpis .tile.bad') };
  });
  try {
    await page.goto(url); await page.waitForFunction(() => !!(window.LP && LP.app && LP.app.wizard), null, { timeout: 30000 });
    await page.click('#emptyExample'); await settle(400);

    // cancel, without an earlier result and then with one
    const cancel = async (kind, how) => {
      await engine(kind, kind === 'both' ? 'sequential' : null);
      const before = await page.evaluate(() => { window.__view = LP.app.view; return document.getElementById('solverText').textContent; });
      await page.click('#btnOptimize');
      await page.waitForFunction(() => LP.views.RS.visible, null, { timeout: 10000, polling: 20 }).catch(() => {});
      if (how === 'escape') await page.keyboard.press('Escape'); else await page.evaluate(() => document.getElementById('runAbort').click());
      const ended = await idle(30000); await settle(200);
      const s = await look();
      return { kind, how, ok: ended && !s.busy && !s.sheet && !s.box && s.badge === before && s.same && !s.noPlan, detail: `${kind} (${how}): ended ${ended}, badge "${before}" → "${s.badge}", box "${s.box.slice(0, 120)}", same result ${s.same}, "no plan" tile ${s.noPlan}` };
    };
    const runs = [['milp', 'button'], ['fifo', 'button'], ['both', 'button'], ['both', 'escape']];
    let bad = [];
    for (const [k, h] of runs) { const r = await cancel(k, h); if (!r.ok) bad.push(r.detail); }
    check(!bad.length, tag('a cancelled run without an earlier result (optimiser, FIFORev, both, both by Escape): no error, the badge as before'), bad.join('; '));
    await engine('fifo'); await page.click('#btnOptimize');
    const got = await idle() && await page.evaluate(() => !!(LP.app.view && LP.app.view.engine === 'fifo' && !LP.app.stale));
    if (check(got, tag('demo planned with FIFORev for what follows'))) {
      bad = [];
      for (const [k, h] of runs) { const r = await cancel(k, h); if (!r.ok) bad.push(r.detail); }
      check(!bad.length, tag('a cancelled run with a result on screen (optimiser, FIFORev, both, both by Escape): no error, the badge as before, the result stays'), bad.join('; '));

      // an out-of-date result: the colour goes quiet by one rule for everything that belongs to it, FIFORev's notes and the
      // timeline included, the text keeps its strength, the two strong tiles are quiet ones, and nothing moves
      const places = () => page.evaluate(() => Array.from(document.querySelectorAll('#main *')).filter((n) => n.offsetParent && !n.closest('#staleNote, .sr')).map((n) => { const r = n.getBoundingClientRect(); return [(n.id || n.className || n.tagName) + '', ...[r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2)].join(' '); }));
      const before = await places();
      await page.evaluate(() => LP.app.touch((st) => { st.need += 1; })); await settle(200);
      const after = await places(), shifted = after.filter((x, i) => x !== before[i]);
      check(before.length > 100 && before.length === after.length && !shifted.length, tag('changing an input moves nothing in the results'), `${before.length} parts before, ${after.length} after; ${shifted.slice(0, 4).join('; ')}`);
      const quiet = await page.evaluate(() => {
        const css = (n) => getComputedStyle(n), seen = ['kpis', 'sec-zeit', 'sec-ladder', 'sec-waterfall', 'sec-actions', 'sec-comp', 'freNote', 'freResultLine', 'freResults'].map((id) => document.getElementById(id)).filter((n) => !n.classList.contains('hide'));
        const pale = Array.from(document.querySelectorAll('#main > :not(#staleNote), #main .tile, #main .tile > *')).filter((n) => n.offsetParent && +css(n).opacity < 1).map((n) => n.id || n.className);
        return { rule: [...new Set(seen.map((n) => css(n).filter))], note: seen.some((n) => n.id === 'freNote'), pale, tiles: [...new Set(Array.from(document.querySelectorAll('#kpis .tile')).map((n) => css(n).backgroundColor))] };
      });
      check(quiet.rule.length === 1 && quiet.rule[0] !== 'none' && quiet.note && !quiet.pale.length && quiet.tiles.length === 1, tag("an out-of-date FIFORev result: the tiles, the timeline, every section and FIFORev's notes go quiet by one rule, in colour and not in opacity, and the tiles have one ground"), JSON.stringify(quiet));
      await page.click('#btnStaleUndo'); await settle(200);
      await undoes(page, tag, settle, "FIFORev's result");
      await page.evaluate(() => LP.app.touch(() => {})); await settle(200); // out of date again, with the inputs of the result

      // inputs that prepare() refuses
      await page.evaluate(() => { window.__view = LP.app.view; LP.app.touch((st) => { st.existing[0].startDate = '2099-01-01'; }); }); await settle(200);
      bad = [];
      for (const kind of ['milp', 'fifo', 'both']) {
        await engine(kind, kind === 'both' ? 'concurrent' : null);
        for (const press of [1, 2]) { // the second press must run again and end the same way
          await page.click('#btnOptimize');
          const ended = await idle(60000); await settle(150);
          const s = await look(), want = await page.evaluate(() => { const A = LP.app, x = A.state.existing[0]; return { title: A.t('err_title'), line: A.t('err_openingMat', { p: A.t('imp_q', { s: x.label || A.t('newExist') }) }), failed: A.t('s_failed') }; });
          if (!(ended && !s.busy && !s.sheet && s.badgeClass.includes('err') && !s.badgeClass.includes('busy') && s.badge === want.failed && s.box.includes(want.title) && s.box.includes(want.line) && s.same && s.stale))
            bad.push(`${kind}, press ${press}: ended ${ended}, busy ${s.busy}, dialog ${s.sheet}, badge "${s.badge}" (${s.badgeClass}), box "${s.box.slice(0, 160)}", earlier result ${s.same}, out of date ${s.stale}`);
        }
      }
      await page.evaluate(() => document.getElementById('langEn').click()); await settle(200);
      const en = await page.evaluate(() => { const A = LP.app, box = document.getElementById('verifyError').textContent; return { box, ok: box.includes(A.t('err_title')) && box.includes(A.t('err_openingMat', { p: A.t('imp_q', { s: A.state.existing[0].label } ) })) && !box.includes(LP.i18n.de.err_title) }; });
      if (!en.ok) bad.push(`English: "${en.box.slice(0, 160)}"`);
      await page.evaluate(() => document.getElementById('langDe').click()); await settle(200);
      check(!bad.length, tag('inputs prepare() refuses, with each method and twice: the run ends with the holding named in German and English, the earlier result stays'), bad.join('; '));
      await page.evaluate(() => LP.app.touch((st) => { delete st.existing[0].startDate; })); await settle(200);
      await engine('fifo'); await page.click('#btnOptimize');
      const again = await idle() && await look();
      check(!!again && again.engine === 'fifo' && !again.stale && !again.box && !again.badgeClass.includes('err'), tag('once the inputs are corrected, the next press calculates'), JSON.stringify(again));
    }

    // step by step and the method of the next run
    const rp = () => page.evaluate(() => { const b = document.getElementById('btnReplay'); return { dis: b.getAttribute('aria-disabled'), title: b.title, rp: document.getElementById('app').classList.contains('rp'), busy: LP.app.busy, open: LP.views.RS.open }; });
    const press = async () => { const n = await page.evaluate(() => document.querySelectorAll('.toast').length); await page.evaluate(() => document.getElementById('btnReplay').click()); await settle(300); return page.evaluate((n) => Array.from(document.querySelectorAll('.toast')).slice(n).map((x) => x.textContent).join(' | '), n); };
    // the link in the handbook's methodology chapter: its state, and what a tap on it does
    const rpLink = async () => {
      const n = await page.evaluate(() => { location.hash = '#handbuch/method-steps'; return document.querySelectorAll('.toast').length; }); await settle(250);
      const l = await page.evaluate(() => { const b = document.querySelector('#hbBody .rp-link'), r = { dis: b.getAttribute('aria-disabled'), title: b.title }; b.click(); return r; }); await settle(300);
      Object.assign(l, await page.evaluate((n) => { const a = document.getElementById('app').classList; return { toast: Array.from(document.querySelectorAll('.toast')).slice(n).map((x) => x.textContent).join(' | '), hb: a.contains('hb'), rp: a.contains('rp') }; }, n));
      await page.evaluate(() => { if (LP.app.handbook.isOpen()) LP.app.handbook.close(); else LP.app.replay.close(); }); await settle(200);
      return l;
    };
    const says = (l, w) => l.dis === 'true' && l.title === w && l.toast.includes(w) && l.hb && !l.rp;
    const why = (key) => page.evaluate((k) => LP.app.t(k, { m: LP.app.t('fre_optMilp'), b: LP.app.t('fre_both'), v: LP.app.t('fre_view') }), key);
    bad = [];
    let s = await rp(), toast = await press(), after = await rp(), w = await why('fre_rpFifo');
    if (!(s.dis === 'true' && s.title === w && toast.includes(w) && !after.rp && !after.busy && !after.open)) bad.push(`a FIFORev result on screen: ${JSON.stringify(s)}, toast "${toast}"`);
    let link = await rpLink();
    if (!says(link, w)) bad.push(`the link in the methodology chapter, a FIFORev result on screen: ${JSON.stringify(link)}`);
    await page.evaluate(() => LP.app.touch((st) => { st.need += 1; })); await settle(200);
    s = await rp(); toast = await press(); after = await rp(); w = await why('fre_rpMethod');
    if (!(s.dis === 'true' && s.title === w && toast.includes(w) && !after.rp && !after.busy && !after.open)) bad.push(`method FIFORev without a current result: ${JSON.stringify(s)}, toast "${toast}"`);
    await engine('both', 'concurrent');
    s = await rp(); await page.evaluate(() => document.getElementById('btnReplay').click());
    const opened = await page.waitForFunction(() => document.getElementById('app').classList.contains('rp'), null, { timeout: 120000 }).then(() => true, () => false);
    const shown = await page.evaluate(() => ({ engine: LP.app.view && LP.app.view.engine, picked: Array.from(document.querySelectorAll('#freView button[aria-pressed="true"]')).map((o) => o.value).join(), both: document.getElementById('freViewControl').classList.contains('hide') ? '' : Array.from(document.querySelectorAll('#freView button')).map((o) => o.value).join() }));
    if (!(s.dis === 'false' && opened && shown.engine === 'milp' && shown.picked === 'milp' && shown.both === 'milp,fifo')) bad.push(`method "both" without a current result: before ${JSON.stringify(s)}, opened ${opened}, ${JSON.stringify(shown)}`);
    await page.keyboard.press('Escape'); await settle(300);
    link = await rpLink();
    if (!(link.dis === 'false' && link.rp && !link.hb)) bad.push(`the link in the methodology chapter, the optimiser's result on screen: ${JSON.stringify(link)}`);
    await pick('fifo'); await settle(300);
    s = await rp(); w = await why('fre_rpSwitch');
    if (!(s.dis === 'true' && s.title === w)) bad.push(`FIFORev's result picked in a comparison: ${JSON.stringify(s)}`);
    link = await rpLink();
    if (!says(link, w)) bad.push(`the link in the methodology chapter, FIFORev's result picked in a comparison: ${JSON.stringify(link)}`);
    check(!bad.length, tag('step by step, from the toolbar and from the methodology chapter: not for a FIFORev plan or the method FIFORev (it says why on a tap); with "both" it runs and opens on the optimiser\'s result'), bad.join('; '));

    // the retirement example with "both": FIFORev refuses, the optimiser runs alone, rate scenarios included
    await page.selectOption('#selPreset', 'ruhestand'); await settle(300);
    await page.click('#btnOptimize');
    const scen = await page.waitForFunction(() => { const A = LP.app, RS = LP.views.RS; return A.view && !A.stale && A.view.engine === 'milp' && ((RS.open && RS.phase === 'scen') || (!A.busy && Object.keys(A.view.scen).length > 1)); }, null, { timeout: 300000, polling: 100 }).then(() => true, () => false);
    const m12 = await page.evaluate(() => ({ refusal: !document.getElementById('freRefusal').classList.contains('hide'), engines: !!LP.views.RS.engines, phase: LP.views.RS.phase, rows: Object.keys(LP.app.view ? LP.app.view.scen : {}).length }));
    check(scen && m12.refusal && !m12.engines, tag('ruhestand with "both": FIFORev refuses, the optimiser runs alone and compares the rate scenarios by itself'), JSON.stringify(m12));
    await page.evaluate(() => LP.app.abortRun()); await idle(60000);

    // a comparison in which FIFORev fails and the optimiser gives a plan: the reason stands above the key figures too
    await page.evaluate(() => { const st = LP.presets.demo(); st.products[0].rate = 150; LP.app.applyState(st); }); await settle(300);
    await engine('both', 'concurrent'); await page.click('#btnOptimize'); await settle(300);
    const half = await idle() && await page.evaluate(() => { const A = LP.app, box = document.getElementById('freRefusal'), txt = box.classList.contains('hide') ? '' : box.textContent;
      return { engine: A.view && A.view.engine, box: txt.slice(0, 200), ok: txt.includes(A.t('fre_nameFifo') + ': ' + A.t('fre_st_failed')) && txt.includes(A.t('fre_failShown')), err: !document.getElementById('verifyError').classList.contains('hide') }; });
    check(!!half && half.engine === 'milp' && half.ok && !half.err, tag('a comparison in which FIFORev fails: the optimiser\'s plan is shown and the box above the key figures says which method failed'), JSON.stringify(half));

    // a plan file's balance date (no field in the app): a start date before it, or more than ten years after it, is
    // refused at the field with that reason, and what the editor leaves is a plan the next start reads
    await page.evaluate(() => { const st = LP.presets.demo(); st.balanceAsOfDate = st.startDate; LP.app.applyState(st); }); await settle(300);
    const setStart = (v) => page.evaluate((v) => { const A = LP.app, i = document.getElementById('in-start'); if (!i) return { none: true }; i.value = v; i.dispatchEvent(new Event('change', { bubbles: true }));
      const e = document.getElementById('in-start-err'), want = A.t('fre_badStartBalance', { d: A.dateStr(LP.core.parseISO(A.state.balanceAsOfDate)) });
      let plan = ''; try { LP.core.checkPlan(JSON.parse(JSON.stringify(A.state))); } catch (x) { plan = x.message; }
      return { start: A.state.startDate, field: i.value, invalid: i.getAttribute('aria-invalid') === 'true', said: !!e && e.textContent === want, plan }; }, v);
    const d0 = await page.evaluate(() => LP.app.state.startDate), early = await setStart('2026-11-01'), late = await setStart('2038-01-01'), fine = await setStart('2027-06-01');
    bad = [];
    for (const [name, r] of [['before the balance date', early], ['more than ten years after it', late]]) if (!(r.start === d0 && r.field === d0 && r.invalid && r.said && !r.plan)) bad.push(`${name}: ${JSON.stringify(r)}`);
    if (!(fine.start === '2027-06-01' && !fine.invalid && !fine.plan)) bad.push(`a later start date: ${JSON.stringify(fine)}`);
    check(!bad.length, tag('a start date that does not fit the plan\'s balance date is refused at the field with the reason, and the plan stays readable'), bad.join('; '));
    check(!errors.length, tag('runs that are cancelled or fail: no page errors'), errors.slice(0, 3).join(' | '));
  } catch (e) {
    check(false, tag('runs that are cancelled or fail'), e.message.split('\n')[0]);
  } finally { await ctx.close(); }
}

function readmeLinks() {
  const file = join(ROOT, 'README.md');
  if (!existsSync(file)) { note('README.md not found'); return; }
  const lines = readFileSync(file, 'utf8').split('\n'), cache = {};
  const LINK = /\[([^\]]*)\]\(((?:src|scripts)\/[^)#\s]+)(?:#L(\d+)(?:-L?\d+)?)?\)/g;
  let total = 0;
  lines.forEach((text, i) => {
    for (const m of text.matchAll(LINK)) {
      total++;
      const [whole, label, path, lineNo] = m, where = `README.md:${i + 1}`;
      const abs = join(ROOT, path);
      if (!existsSync(abs)) { warnings.push(`${where}: ${whole}: ${path} does not exist`); continue; }
      if (statSync(abs).isDirectory()) continue;
      const src = cache[path] || (cache[path] = readFileSync(abs, 'utf8').split('\n'));
      const code = /`([^`]+)`/.exec(label);
      if (!lineNo || !code) continue; // only links that name a symbol and a line are checked against each other
      // The name: `A.render(x)` is found as "A.render" or "render", as a whole word and ignoring case. A tag such as
      // `<script id="embedded-state">` is found by its id="…" in an HTML file; a tag linked to line 1, or to a file that is
      // not HTML, points at the first file of its block and names no symbol.
      const tag = /^<\w+\b[^>]*\bid="([^"]+)"/.exec(code[1]);
      if (tag && (lineNo === '1' || !path.endsWith('.html'))) continue;
      const full = tag ? `id="${tag[1]}"` : code[1].replace(/\(.*$/, '').trim(), last = tag ? full : full.split('.').filter(Boolean).pop() || full;
      const matches = (l, needle) => /^[\w$]+$/.test(needle) ? new RegExp('(^|[^\\w$])' + needle.replace(/\$/g, '\\$') + '([^\\w$]|$)', 'i').test(l) : l.toLowerCase().includes(needle.toLowerCase());
      const has = (l) => l != null && (matches(l, full) || matches(l, last));
      if (has(src[+lineNo - 1])) continue;
      const found = src.findIndex(has);
      warnings.push(`${where}: ${whole}: line ${lineNo} of ${path} does not contain "${last}"` + (found >= 0 ? ` (first found at line ${found + 1})` : ' (not found in the file)'));
    }
  });
  if (!warnings.length) console.log(`  ok    ${total} links checked`);
  else {
    console.log(`  ${warnings.length} of ${total} links miss their symbol:`);
    warnings.forEach((w) => console.log('  warn  ' + w));
    if (flag('strict-links')) failures.push(`${warnings.length} README links miss their symbol`);
  }
}

// The result on screen: its T*, the digest of its placements (as the baseline has it) and, for FIFORev, its own count, the
// realised interest up to T* in cents and whether its monthly waterfall reconciles
function readPlan(page) {
  return page.evaluate(() => {
    const v = LP.app.view, m = v.sim, s = JSON.stringify(v.res.placements); let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    const fifo = v.engine === 'fifo';
    const reconciles = fifo ? m.s.every((x, i) => Math.abs(x - ((i ? m.s[i - 1] : v.P.s0) + m.actualIn[i] + m.intTG[i] + m.trCash[i] - m.paidNeed[i] - m.paidOut[i] - m.place[i] + m.transitChange[i])) < 0.005) : null;
    return { engine: v.engine || 'milp', scenario: LP.app.state.rateScenario, Tstar: m.Tstar, nativeRunway: fifo ? m.nativeRunway : null, placements: v.res.placements.length,
      digest: h.toString(16).padStart(8, '0'), interestCents: Math.round(m.interestToT * 100), reconciles };
  });
}

// A Node script in scripts/: its output, exit code and run time
function runNode(file, extra) {
  return new Promise((resolve) => {
    const start = Date.now(), p = spawn(process.execPath, [join(ROOT, 'scripts', file)].concat(extra || []), { cwd: ROOT });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { err += e.message; });
    p.on('close', (code) => resolve({ code, out, err, ms: Date.now() - start }));
  });
}

// Words a view writes itself instead of taking them from de.js / en.js, in the two forms FIFORev's first version used:
// tr('…', '…') and A.lang === 'de' ? '…' : '…' with string literals. A choice between two locale names for number and
// date formatting (A.lang === 'de' ? 'de-DE' : 'en-GB') is not text and passes.
function inlineLanguage(src) {
  const STR = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|` + '`(?:[^`\\\\$]|\\\\.)*`';
  const TR = new RegExp(String.raw`\btr\s*\(\s*(?:${STR})`, 'g');
  const LANG = new RegExp(String.raw`\blang\s*[!=]==?\s*(?:'[a-z]{2}'|"[a-z]{2}")\s*\?\s*(${STR})\s*:\s*(${STR})`, 'g');
  const locale = (s) => /^.[a-z]{2}-[A-Z]{2}.$/.test(s);
  const hits = [], at = (i) => src.slice(0, i).split('\n').length;
  for (const m of src.matchAll(TR)) hits.push({ line: at(m.index), text: m[0] });
  for (const m of src.matchAll(LANG)) if (!(locale(m[1]) && locale(m[2]))) hits.push({ line: at(m.index), text: m[0] });
  return hits.sort((a, b) => a.line - b.line).map((h) => ({ line: h.line, text: h.text.length > 70 ? h.text.slice(0, 67) + '...' : h.text }));
}

function diffLines(a, b) {
  const x = a.split('\n'), y = b.split('\n');
  return x.map((l, i) => (l !== y[i] ? `de "${l}" / en "${y[i]}"` : null)).filter(Boolean).slice(0, 3).join('; ');
}

function finish() {
  console.log('\nSummary');
  console.log(`  ${passed} passed, ${failures.length} failed` + (warnings.length ? `, ${warnings.length} README link warnings` : '') + (notes.length ? `, ${notes.length} notes` : ''));
  failures.forEach((f) => console.log('  FAIL  ' + f));
  notes.forEach((n) => console.log('  note  ' + n));
  process.exit(failures.length ? 1 : 0);
}
