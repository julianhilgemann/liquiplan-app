#!/usr/bin/env node
// Screenshots of the app for design work: builds it, drives dist/index.html in headless Chromium and writes one PNG per
// view, width, theme and language, plus a contact sheet that shows the pictures of the run side by side.
//
//   node scripts/shots.mjs [--views=<list>|all] [--widths=360,768,1440] [--themes=light,dark] [--langs=de,en] [--preset=demo] [--out=dist/shots] [--no-build]
//
//   --views    comma-separated view names (default: overview), or all. The views:
//                overview     the page after Optimieren, from the toolbar to the section navigation (top of the results)
//                <section>    one per result section in #main (id "sec-…"), found at run time and named after its file in
//                             src/markup/sections/ (timeline, strategies, ladder, waterfall, actions, scenarios, grid,
//                             methodology, and any section added later); the picture is the section with a margin.
//                             "all" leaves out selftest (the self-test card); name it to get it
//                menu         the phone's menu open above its two round buttons (widths up to 720 px; it does not exist on wider ones)
//                inputs       the inputs drawer open (the viewport, made as tall as the drawer's content)
//                blank        the start without data
//                wizard       the setup wizard; replay: the step-by-step view; handbook: the handbook's start page
//                gallery      the component gallery (node scripts/gallery.mjs is run first), dist/gallery.html; it has no
//                             words of its own, so it is taken once, under the first language of --langs
//   --widths   viewport widths in px (default 360,768,1440); the height is 900 px. Device scale factor 2 at 360 px, 1 otherwise.
//              The browser's locale is de-DE in both languages (date fields show 04.01.2027), the pointer a mouse
//   --themes   light, dark (default both): the system setting the page sees (prefers-color-scheme), as the app follows it
//   --langs    de, en (default de)
//   --preset   the example loaded before Optimieren: a key of LP.presets (demo, g, ruhestand, zinsfalle; default demo, the
//              example the app itself offers first). It is chosen in the toolbar's example select, as a person chooses it,
//              so the toolbar shows its name; g is not offered there and is loaded as own data
//   --out      folder for the pictures and the contact sheet (default dist/shots)
//   --no-build do not run node build.mjs first
//
// Pictures: <out>/<view>-<width>-<theme>-<lang>.png; the contact sheet: <out>/index.html (this run's pictures only, grouped
// by view, light and dark next to each other). Section views, inputs and overview are clipped; blank, wizard, replay,
// handbook and gallery are full-page pictures.
//
// On stdout one line per picture: view, width, theme, language, scrollWidth against the viewport width, page errors.
// Exit code 1 when a picture shows a sideways overflow (scrollWidth larger than the viewport) or a page error occurred
// while it was prepared, or a step of the tool failed for a picture (the line says TOOL FAILED); 2 when the tool itself could not run (no Playwright, the build failed, an unknown view).
//
// Needs Playwright with Chromium, installed globally (npm i -g playwright; npx playwright install chromium), and the
// network: the page loads ECharts, HiGHS and MathJax from jsDelivr. Charts are canvas: each picture waits until every
// visible chart has no animation running.

import { execSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes('--' + name);
const opt = (name, dflt) => { const a = args.find((x) => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : dflt; };
const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);

const WIDTHS = list(opt('widths', '360,768,1440')).map(Number);
const THEMES = list(opt('themes', 'light,dark'));
const LANGS = list(opt('langs', 'de'));
const PRESET = opt('preset', 'demo');
const OUT = (() => { const o = opt('out', 'dist/shots'); return isAbsolute(o) ? o : join(ROOT, o); })();
const VIEWS_ARG = opt('views', 'overview');
const HEIGHT = 900;
const FIXED = ['overview', 'menu', 'inputs', 'blank', 'wizard', 'replay', 'handbook', 'gallery'];
const NOT_IN_ALL = ['selftest'];

function fail(msg) { console.error(msg); process.exit(2); }
if (WIDTHS.some((w) => !(w > 0))) fail('--widths: whole numbers, e.g. --widths=360,768,1440');
if (THEMES.some((t) => t !== 'light' && t !== 'dark')) fail('--themes: light and/or dark');
if (LANGS.some((l) => l !== 'de' && l !== 'en')) fail('--langs: de and/or en');

// the section files: id "sec-…" → the file's name, so the picture is named as the source is
const SECTIONS = {};
for (const f of readdirSync(join(ROOT, 'src/markup/sections')).filter((f) => f.endsWith('.html')).sort()) {
  const m = /<section\b[^>]*\bid="(sec-[\w-]+)"/.exec(readFileSync(join(ROOT, 'src/markup/sections', f), 'utf8'));
  if (m) SECTIONS[m[1]] = basename(f, '.html');
}

// ---------- build ----------
if (!flag('no-build')) {
  const b = spawnSync(process.execPath, [join(ROOT, 'build.mjs')], { cwd: ROOT, encoding: 'utf8' });
  if (b.status !== 0) fail('node build.mjs failed: ' + (b.stderr || b.stdout).trim());
}
const DIST = join(ROOT, 'dist', 'index.html');
if (!existsSync(DIST)) fail('dist/index.html is missing: run without --no-build');

const pw = loadPlaywright();
const browser = await pw.chromium.launch({ args: ['--lang=de-DE'] }); // date fields follow the browser's language, not the context's locale
const shots = []; // { view, width, theme, lang, file, sw, errors, note }
let views = null; // resolved once the sections are known
mkdirSync(OUT, { recursive: true });

try {
  // one context per device scale factor (it is fixed per context); in each, the page is optimised once
  const byDpr = new Map();
  for (const w of WIDTHS) { const d = w <= 360 ? 2 : 1; if (!byDpr.has(d)) byDpr.set(d, []); byDpr.get(d).push(w); }
  for (const [dpr, widths] of byDpr) await inContext(dpr, widths);
  if (views && views.includes('gallery')) await gallery();
} finally {
  await browser.close();
}
writeSheet();
const bad = shots.filter((s) => s.sw > s.width || s.errors.length || s.failed);
const shown = (p) => { const r = relative(ROOT, p); return r && !r.startsWith('..') ? r : p; };
console.log(`\n${shots.length} pictures in ${shown(OUT)}; contact sheet ${shown(join(OUT, 'index.html'))}` +
  (bad.length ? `; ${bad.length} with a sideways overflow, page errors or a failed step` : ''));
process.exit(bad.length ? 1 : 0);

// ==================================================================================================================

function loadPlaywright() {
  let root = '';
  try { root = execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* npm missing */ }
  try { return createRequire(import.meta.url)(join(root, 'playwright')); } catch {
    fail('Playwright was not found in the global node_modules (' + (root || 'npm root -g failed') + ').\n' +
      'Install it once with:  npm install -g playwright && npx playwright install chromium');
  }
}

function resolveViews(sectionNames) {
  const known = [...FIXED.slice(0, 1), ...sectionNames, ...FIXED.slice(1)];
  if (VIEWS_ARG === 'all') return known.filter((v) => !NOT_IN_ALL.includes(v));
  const want = list(VIEWS_ARG), unknown = want.filter((v) => !known.includes(v));
  if (unknown.length) fail(`unknown view(s): ${unknown.join(', ')}. Known: ${known.join(', ')}`);
  return known.filter((v) => want.includes(v)); // in the page's order
}

function line(s) {
  const over = s.sw > s.width, flags = [over ? `OVERFLOW ${s.sw - s.width}px` : '', s.errors.length ? 'PAGE ERRORS: ' + s.errors.map((e) => e.split('\n')[0].slice(0, 160)).join(' | ') : '', s.note || ''].filter(Boolean).join('  ');
  console.log(`${s.view.padEnd(12)} ${String(s.width).padStart(5)}  ${s.theme.padEnd(5)}  ${s.lang}  scrollWidth ${String(s.sw).padStart(5)} / ${String(s.width).padEnd(5)}  errors ${s.errors.length}${flags ? '  ' + flags : ''}`);
}

async function inContext(dpr, widths) {
  const ctx = await browser.newContext({ viewport: { width: widths[0], height: HEIGHT }, deviceScaleFactor: dpr, colorScheme: THEMES[0], locale: 'de-DE' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  const settle = (ms = 150) => page.waitForTimeout(ms);
  // a click in the page (not through the pointer: an open drawer or dialog would take a pointer click)
  const press = (id) => page.evaluate((x) => document.getElementById(x).click(), id);
  const appClass = (c, on) => page.waitForFunction(([c, on]) => document.getElementById('app').classList.contains(c) === on, [c, on], { timeout: 15000 }).catch(() => {});

  try {
    await page.goto(pathToFileURL(DIST).href);
    await page.waitForFunction(() => !!(window.LP && LP.app && LP.app.wizard && LP.app.handbook), null, { timeout: 30000 });
    await page.waitForFunction(() => !!window.echarts, null, { timeout: 30000 }).catch(() => console.log('note  ECharts did not load (no network?): charts are missing from the pictures'));
    if (!views) {
      const ids = await page.evaluate(() => Array.from(document.querySelectorAll('#main > section[id^="sec-"]')).map((s) => s.id));
      views = resolveViews(ids.map((id) => SECTIONS[id] || id.slice(4)));
      views.sectionIds = Object.fromEntries(ids.map((id) => [SECTIONS[id] || id.slice(4), id]));
      console.log(`views: ${views.join(', ')}\n`);
    }
    if (!await page.evaluate((p) => !!LP.presets[p], PRESET)) fail(`--preset=${PRESET}: no such example (${await page.evaluate(() => Object.keys(LP.presets).join(', '))})`);

    // the start without data comes first: once an example is loaded the page keeps it in localStorage
    if (views.includes('blank')) await each(widths, (w, theme, lang) => take('blank', w, theme, lang, 'full'));

    const others = views.filter((v) => v !== 'blank' && v !== 'gallery');
    if (!others.length) return;
    // the example as a person loads it: from the start, "Beispiel laden"; then the example select in the toolbar, so the
    // page shows the example's name and its note. An example the select does not offer (g) goes through the import
    // path and shows as own data.
    await page.evaluate((p) => {
      const ex = document.getElementById('emptyExample'), s = document.getElementById('selPreset');
      if (ex && ex.offsetParent) ex.click();
      if ((LP.presetIds || []).includes(p) && [...s.options].some((o) => o.value === p)) { s.value = p; s.dispatchEvent(new Event('change')); }
      else LP.app.applyState(LP.presets[p]());
    }, PRESET); await settle(300);
    await page.click('#btnOptimize');
    const ok = await page.waitForFunction(() => LP.app.view && !LP.app.busy && !LP.app.stale, null, { timeout: 300000 }).then(() => true, () => false);
    if (!ok) fail('no result within 5 minutes after Optimieren');
    await settle(300);

    await each(widths, async (w, theme, lang) => {
      for (const v of others) {
        if (v === 'overview') await take(v, w, theme, lang, 'overview');
        else if (v === 'menu') { if (w <= 720) await take(v, w, theme, lang, 'viewport', () => press('btnTools'), () => press('btnTools')); }
        else if (v === 'inputs') await take(v, w, theme, lang, 'inputs');
        else if (v === 'wizard') await take(v, w, theme, lang, 'full', async () => { await press('btnWizard'); await appClass('wiz', true); }, async () => { await press('btnWizard'); await appClass('wiz', false); });
        else if (v === 'replay') await take(v, w, theme, lang, 'full', async () => { await press('btnReplay'); await appClass('rp', true); }, async () => { await page.keyboard.press('Escape'); await appClass('rp', false); });
        else if (v === 'handbook') await take(v, w, theme, lang, 'full', async () => { await page.evaluate(() => { location.hash = '#handbuch'; }); await appClass('hb', true); }, async () => { await press('btnHandbook'); await appClass('hb', false); });
        else await take(v, w, theme, lang, 'section');
      }
    });
  } finally {
    await ctx.close();
  }

  // runs fn for every language, theme and width, setting each on the page
  async function each(ws, fn) {
    for (const lang of LANGS) {
      await page.evaluate((l) => document.getElementById(l === 'de' ? 'langDe' : 'langEn').click(), lang); await settle(150);
      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme }); await settle(150);
        for (const w of ws) { await page.setViewportSize({ width: w, height: HEIGHT }); await settle(350); await fn(w, theme, lang); }
      }
    }
  }

  // one picture; a step that fails is reported on its line (and makes the exit code 1), and the page is put back
  async function take(view, width, theme, lang, kind, open, close) {
    const from = errors.length;
    try { await shoot(view, width, theme, lang, kind, open, close, from); } catch (e) {
      const s = { view, width, theme, lang, file: '', sw: 0, errors: errors.slice(from), note: 'TOOL FAILED: ' + e.message.split('\n')[0], failed: true };
      shots.push(s); line(s);
      await page.setViewportSize({ width, height: HEIGHT }).catch(() => {});
      await page.evaluate(() => { const a = document.getElementById('app'), A = LP.app; if (a.classList.contains('wiz')) document.getElementById('btnWizard').click(); if (a.classList.contains('rp')) A.replay.close(); if (a.classList.contains('hb')) A.handbook.close(); document.getElementById('shell').classList.remove('drawer'); }).catch(() => {});
      await settle(300);
    }
  }
  async function shoot(view, width, theme, lang, kind, open, close, from) {
    let note = '';
    await page.evaluate(() => window.scrollTo(0, 0));
    if (open) { await open(); await settle(300); }
    let restore = null;
    if (kind === 'inputs') {
      const narrow = await page.evaluate(() => window.matchMedia('(max-width: 1100px)').matches);
      const isOpen = () => page.evaluate((n) => { const s = document.getElementById('shell'); return n ? s.classList.contains('drawer') : !s.classList.contains('side-off'); }, narrow);
      if (!await isOpen()) { await press('btnInputs'); await settle(400); restore = () => press('btnInputs'); }
      const h = await page.evaluate(() => { const s = document.getElementById('side'); return Math.ceil(s.scrollHeight + (s.getBoundingClientRect().top > 0 ? s.getBoundingClientRect().top : 0) + 40); });
      await page.setViewportSize({ width, height: Math.min(6000, Math.max(HEIGHT, h)) }); await settle(350);
    }
    // a phone's page has its buttons and bars fixed to the bottom of the window: a picture taller than the window is taken in
    // a window as tall as the picture, or they would stand in the middle of it
    const tall = width <= 720 && (kind === 'full' || kind === 'overview');
    if (tall) {
      const h = await page.evaluate((k) => { const n = k === 'overview' && document.getElementById('nav'); return Math.ceil(n && n.offsetParent ? n.getBoundingClientRect().bottom + window.scrollY + 16 : document.documentElement.scrollHeight); }, kind);
      await page.setViewportSize({ width, height: Math.min(12000, Math.max(HEIGHT, h)) }); await settle(350);
    }
    await page.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }); // no focus ring left by the last step
    await chartsDrawn(page);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    const file = `${view}-${width}-${theme}-${lang}.png`, path = join(OUT, file);
    if (kind === 'full' || kind === 'inputs' || kind === 'viewport') await page.screenshot({ path, fullPage: kind === 'full' });
    else {
      const box = await page.evaluate(([kind, id]) => {
        const n = kind === 'overview' ? document.getElementById('nav') : document.getElementById(id);
        if (!n || !n.offsetParent) return null;
        const r = n.getBoundingClientRect(), y = r.top + window.scrollY, pad = 12;
        if (kind === 'overview') return { x: 0, y: 0, width: window.innerWidth, height: Math.max(window.innerHeight, Math.ceil(y + r.height + 16)) };
        const x0 = Math.max(0, r.left - pad), y0 = Math.max(0, y - pad);
        return { x: x0, y: y0, width: Math.min(document.documentElement.scrollWidth, r.right + pad) - x0, height: Math.ceil(y + r.height + pad - y0) };
      }, [kind, views.sectionIds[view]]);
      if (box) await page.screenshot({ path, fullPage: true, clip: box });
      else { note = 'not shown on the page: viewport picture instead'; await page.screenshot({ path }); }
    }
    if (restore) await restore();
    if (kind === 'inputs' || tall) { await page.setViewportSize({ width, height: HEIGHT }); await settle(250); }
    if (close) { await close(); await settle(250); }
    const s = { view, width, theme, lang, file, sw, errors: errors.slice(from), note };
    shots.push(s); line(s);
  }
}

// waits until every visible ECharts instance has drawn: no animation clip running and nothing waiting to be painted,
// twice in a row 120 ms apart (at most 8 s). ECharts keeps that state in zrender's animation list (_head) and _needsRefresh.
async function chartsDrawn(page) {
  let calm = 0;
  for (let i = 0; i < 60 && calm < 2; i++) {
    const idle = await page.evaluate(() => {
      if (!window.echarts) return true;
      return Array.from(document.querySelectorAll('[_echarts_instance_]')).filter((n) => n.offsetParent).every((n) => {
        const c = window.echarts.getInstanceByDom(n); if (!c || c.isDisposed()) return true;
        const zr = c.getZr(), an = zr.animation;
        return !zr._needsRefresh && !(an && (an._head || (an._clips && an._clips.length)));
      });
    });
    calm = idle ? calm + 1 : 0;
    await page.waitForTimeout(120);
  }
}

async function gallery() {
  const g = spawnSync(process.execPath, [join(ROOT, 'scripts', 'gallery.mjs')], { cwd: ROOT, encoding: 'utf8' });
  if (g.status !== 0) { console.log('gallery: node scripts/gallery.mjs failed: ' + (g.stderr || g.stdout).trim()); shots.push({ view: 'gallery', width: 0, theme: '-', lang: '-', file: '', sw: 0, errors: ['gallery.mjs failed'] }); return; }
  const url = pathToFileURL(join(ROOT, 'dist', 'gallery.html')).href, lang = LANGS[0];
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width, height: HEIGHT }, deviceScaleFactor: width <= 360 ? 2 : 1, locale: 'de-DE' });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    try {
      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(url + '#' + theme); await page.waitForTimeout(250);
        const from = errors.length, sw = await page.evaluate(() => document.documentElement.scrollWidth);
        const file = `gallery-${width}-${theme}-${lang}.png`;
        await page.screenshot({ path: join(OUT, file), fullPage: true });
        const s = { view: 'gallery', width, theme, lang, file, sw, errors: errors.slice(from), note: '' };
        shots.push(s); line(s);
      }
    } finally { await ctx.close(); }
  }
}

// the contact sheet: one block per view, one row per width and language, light and dark side by side
function writeSheet() {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const order = [...new Set(shots.map((s) => s.view))];
  const blocks = order.map((view) => {
    const mine = shots.filter((s) => s.view === view && s.file);
    const rows = [...new Set(mine.map((s) => s.width + '|' + s.lang))].sort((a, b) => +a.split('|')[0] - +b.split('|')[0] || a.localeCompare(b));
    return `<section><h2 id="${esc(view)}">${esc(view)}</h2>` + rows.map((r) => {
      const [w, lang] = r.split('|');
      const cells = THEMES.map((theme) => mine.find((s) => String(s.width) === w && s.lang === lang && s.theme === theme)).filter(Boolean).map((s) => {
        const over = s.sw > s.width, flag = [over ? `overflow ${s.sw - s.width} px` : '', s.errors.length ? `${s.errors.length} page error(s)` : '', s.note].filter(Boolean).join(' · ');
        return `<figure class="${s.theme}${flag ? ' bad' : ''}"><a href="${esc(s.file)}"><img src="${esc(s.file)}" loading="lazy" alt="${esc(s.file)}"></a>` +
          `<figcaption><b>${s.width} px</b> · ${s.theme} · ${s.lang}${flag ? ` <span class="flag">${esc(flag)}</span>` : ''}</figcaption></figure>`;
      }).join('');
      return `<div class="row w${w}">${cells}</div>`;
    }).join('') + '</section>';
  }).join('\n');
  const when = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Liquiplan screenshots</title>
<style>
body { margin: 0; padding: 20px 24px 60px; font: 14px/1.45 system-ui, sans-serif; background: #e8e8ed; color: #1d1d1f; }
header { display: flex; flex-wrap: wrap; gap: 6px 18px; align-items: baseline; margin-bottom: 8px; }
h1 { font-size: 18px; margin: 0; } nav a { margin-right: 10px; color: #0066cc; }
h2 { font-size: 16px; margin: 28px 0 10px; padding-top: 10px; border-top: 1px solid #c7c7cc; }
.row { display: flex; gap: 16px; align-items: flex-start; margin-bottom: 18px; }
figure { margin: 0; flex: 1 1 0; min-width: 0; max-width: 720px; }
.row.w360 figure, .row.w375 figure, .row.w390 figure { max-width: 380px; }
.row.w768 figure { max-width: 560px; }
figure img { display: block; width: 100%; height: auto; border-radius: 6px; box-shadow: 0 0 0 1px rgba(0,0,0,.15); background: #fff; }
figure.dark img { background: #000; }
figcaption { font-size: 12.5px; padding: 4px 2px; color: #48484c; }
.bad img { box-shadow: 0 0 0 3px #c0302f; } .flag { color: #c0302f; font-weight: 600; }
</style></head><body>
<header><h1>Liquiplan screenshots</h1><span>${shots.length} pictures · ${esc(when)} UTC · preset ${esc(PRESET)}</span>
<nav>${order.map((v) => `<a href="#${esc(v)}">${esc(v)}</a>`).join('')}</nav></header>
${blocks}
</body></html>
`;
  writeFileSync(join(OUT, 'index.html'), html);
}
