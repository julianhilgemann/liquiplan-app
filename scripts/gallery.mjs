#!/usr/bin/env node
// Writes the component gallery, dist/gallery.html: one page that shows the design system as it is in the code.
//
//   node scripts/gallery.mjs            write dist/gallery.html (open it from file://; it needs no network)
//   node scripts/gallery.mjs --quiet    without the list of classes that have no specimen
//
// The page is made of:
//   1. the app's stylesheets, read in the order of the "@include styles/…" lines of src/index.html (the same cascade as
//      the app), plus a copy of every rule with :hover, :active, :focus-visible, :focus or :focus-within in which that
//      state is a class: .is-hover, .is-active, .is-focus, .is-focus-within. A specimen shows a state with that class
//      (<button class="btn is-hover">), so hover, pressed and focus can be seen side by side without a pointer;
//   2. the tokens, parsed from src/styles/tokens.css: every custom property, sorted by kind (colours as swatches by
//      source line, radius steps as shapes, spacing steps as bars, type steps as lines of text, control heights,
//      fonts, shadows, the rest as values). The values shown are read in the page (getComputedStyle), so they follow
//      the theme. A token added to tokens.css appears without a change here;
//   3. the specimens, design/gallery/*.html in file-name order, one group per file;
//   4. at the end, and on stdout, the classes of each stylesheet that no specimen uses: first the ones still to be shown,
//      then the ones that need no specimen, with the reason (NO_SPECIMEN below).
//
// Theme: the switch at the top sets data-theme on <html> as the app does (light, dark, or none = follow the system);
// the URL hash #light or #dark picks one on load (scripts/shots.mjs uses it).
//
// A specimen file is plain HTML. Its first line is a comment that says which stylesheet it shows:
//   <!-- Shows src/styles/controls.css: buttons -->
// then an <h2> with the group's name, then the app's real markup with its real classes (copied from src/markup/ or from
// what the scripts in src/app/ generate). Helpers of the gallery, all prefixed gx-:
//   <div class="gx-row"> … </div>                         a row of specimens that wraps
//   <div class="gx-item" data-label="hover"> … </div>     one specimen with its caption below
//   <div class="gx-panel"> … </div>                       a surface (white tile / dark surface) to put a specimen on
//   <div class="gx-stage" style="height:…"> … </div>     a box that holds position: fixed and absolute parts (dialogs,
//                                                          menus, toasts) inside it
//   <div class="gx-bleed"> … </div>                       as wide as the window (the toolbar)
//   <p class="gx-note"> … </p>                             a line of explanation
// No scripts in specimens; ids may repeat where a rule of the app needs one.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const SPEC_DIR = join(ROOT, 'design', 'gallery');
const OUT = join(ROOT, 'dist', 'gallery.html');
const quiet = process.argv.includes('--quiet');

// ---------- 1. the stylesheets, in the app's order ----------
const index = readFileSync(join(SRC, 'index.html'), 'utf8');
const sheets = [...index.matchAll(/<!-- @include (styles\/\S+\.css) -->/g)].map((m) => m[1]);
if (!sheets.length) throw new Error('no "@include styles/…" line found in src/index.html');
const css = sheets.map((f) => ({ file: f, text: readFileSync(join(SRC, f), 'utf8') }));
for (const s of css) if (/<\/style/i.test(s.text)) throw new Error(`src/${s.file} contains "</style"`);

// a small CSS reader: rules and group at-rules (@media, @supports …) with their preludes
function parseCss(text) {
  const t = text.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  function block() {
    const out = [];
    while (i < t.length) {
      let j = i, depth = 0;
      while (j < t.length) {
        const c = t[j];
        if (c === '"' || c === "'") { j = skipStr(j); continue; }
        if (c === '(') depth++; else if (c === ')') depth--;
        else if (depth === 0 && (c === '{' || c === ';' || c === '}')) break;
        j++;
      }
      const prelude = t.slice(i, j).trim(), c = t[j];
      if (c === '}' || j >= t.length) { i = j + 1; return out; }
      if (c === ';') { if (prelude) out.push({ type: 'stmt', text: prelude }); i = j + 1; continue; }
      i = j + 1; // past "{"
      if (/^@(media|supports|layer|container|document)\b/i.test(prelude)) out.push({ type: 'group', prelude, children: block() });
      else { const start = i; let d = 1; while (i < t.length && d) { const x = t[i]; if (x === '"' || x === "'") { i = skipStr(i); continue; } if (x === '{') d++; else if (x === '}') d--; i++; } out.push({ type: 'rule', sel: prelude, body: t.slice(start, i - 1) }); }
    }
    return out;
  }
  function skipStr(k) { const q = t[k]; k++; while (k < t.length && t[k] !== q) { if (t[k] === '\\') k++; k++; } return k + 1; }
  return block();
}

// the copies of the interactive states as classes
const STATES = [[/:focus-visible\b/g, '.is-focus'], [/:focus-within\b/g, '.is-focus-within'], [/:focus\b(?!-)/g, '.is-focus'], [/:hover\b/g, '.is-hover'], [/:active\b/g, '.is-active']];
function stateCopies(nodes) {
  let out = '';
  for (const n of nodes) {
    // hover rules hold only for a pointer that hovers; their copies show on every screen
    if (n.type === 'group') { const inner = stateCopies(n.children); if (inner) out += /^@media\s*\(hover:\s*hover\)$/.test(n.prelude) ? inner : `${n.prelude} {\n${inner}}\n`; }
    else if (n.type === 'rule' && !n.sel.startsWith('@')) {
      const parts = splitSel(n.sel).map((s) => { let x = s; for (const [re, cls] of STATES) x = x.replace(re, cls); return x === s ? null : x; }).filter(Boolean);
      if (parts.length) out += `${parts.join(', ')} {${n.body}}\n`;
    }
  }
  return out;
}
function splitSel(sel) { const out = []; let depth = 0, cur = ''; for (const c of sel) { if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--; if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += c; } if (cur.trim()) out.push(cur.trim()); return out; }
function classesOf(nodes, set = new Set()) {
  for (const n of nodes) {
    if (n.type === 'group') classesOf(n.children, set);
    else if (n.type === 'rule' && !n.sel.startsWith('@')) for (const m of n.sel.replace(/\[[^\]]*\]/g, '').matchAll(/\.(-?[a-zA-Z_][\w-]*)/g)) set.add(m[1]);
  }
  return set;
}
const parsed = css.map((s) => ({ ...s, nodes: parseCss(s.text) }));
const states = parsed.map((s) => stateCopies(s.nodes)).join('');

// ---------- 2. the tokens ----------
const tokText = readFileSync(join(SRC, 'styles', 'tokens.css'), 'utf8');
const tokens = new Map(); // name → { name, line, value (first block), comment }
{
  const lines = tokText.split('\n'); let comment = '', depth = 0;
  lines.forEach((ln, k) => {
    const c = /\/\*\s*([\s\S]*?)\s*\*\//.exec(ln); if (c && depth > 0 && !/--[\w-]+\s*:/.test(ln.replace(c[0], ''))) comment = c[1];
    for (const m of ln.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) if (!tokens.has(m[1])) tokens.set(m[1], { name: m[1], line: k + 1, value: m[2].trim(), comment: depth > 0 ? comment : '' });
    depth += (ln.match(/\{/g) || []).length - (ln.match(/\}/g) || []).length;
    if (depth === 0) comment = '';
  });
}
const NAMED = /^(transparent|white|black|red|green|blue|gray|grey|orange|yellow|currentColor)$/i;
function resolved(v, seen = new Set()) { const sw = /^var\(--if-light,\s*(.+?)\)\s+var\(--if-dark,/.exec(v); if (sw) return resolved(sw[1].trim(), seen); // a colour in both themes: its kind is that of the light half
  const m = /^var\((--[\w-]+)\)$/.exec(v); if (!m || seen.has(m[1]) || !tokens.has(m[1])) return v; seen.add(m[1]); return resolved(tokens.get(m[1]).value, seen); }
function kind(t) {
  const n = t.name, v = resolved(t.value);
  if (/^--(r|radius)(-|$)/.test(n)) return 'radius';
  if (/^--sp-/.test(n)) return 'space';
  if (/^--fs-/.test(n)) return 'type';
  if (/^--h-/.test(n)) return 'height';
  if (/^--shadow/.test(n)) return 'shadow';
  if (/^--(font|mono)/.test(n)) return 'font';
  if (/^(#[0-9a-f]{3,8}|(rgba?|hsla?|oklch|oklab|lab|lch|color)\(.*\))$/i.test(v) || NAMED.test(v)) return 'colour';
  return 'other';
}
const toks = [...tokens.values()].map((t) => ({ ...t, kind: kind(t) }));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const val = (name) => `<code class="gx-val" data-tok="${esc(name)}">${esc(tokens.get(name).value)}</code>`;

function tokenPart() {
  const by = (k) => toks.filter((t) => t.kind === k);
  let h = '<section class="gx-group" id="g-tokens"><h2>Tokens</h2><p class="gx-src">src/styles/tokens.css · values as computed in the current theme</p>';
  // colours, one row per source line, under the comment that opens their group
  h += '<h3>Colours</h3>';
  let lastLine = -1, lastComment = null;
  const rows = [];
  for (const t of by('colour')) { if (t.line !== lastLine) rows.push({ line: t.line, comment: t.comment, items: [] }); rows.at(-1).items.push(t); lastLine = t.line; }
  for (const r of rows) {
    if (r.comment && r.comment !== lastComment) h += `<p class="gx-note">${esc(r.comment)}</p>`;
    lastComment = r.comment;
    h += `<div class="gx-swatches" title="tokens.css line ${r.line}">` + r.items.map((t) => `<div class="gx-sw"><i style="background: var(${t.name})"></i><b>${esc(t.name)}</b>${val(t.name)}</div>`).join('') + '</div>';
  }
  h += '<h3>Radius</h3><div class="gx-row">' + by('radius').map((t) => `<div class="gx-item gx-tok"><i class="gx-shape" style="border-radius: var(${t.name})"></i><b>${esc(t.name)}</b>${val(t.name)}</div>`).join('') + '</div>';
  h += '<h3>Spacing</h3><div class="gx-bars">' + by('space').map((t) => `<div class="gx-bar"><b>${esc(t.name)}</b><i style="width: var(${t.name})"></i>${val(t.name)}</div>`).join('') + '</div>';
  h += '<h3>Type</h3><div class="gx-types">' + by('type').map((t) => `<div class="gx-type"><b>${esc(t.name)}</b>${val(t.name)}<span style="font-size: var(${t.name})">Liquidität gesichert bis März 2031, 4.946 €</span></div>`).join('') + '</div>';
  h += '<h3>Control heights</h3><div class="gx-row">' + by('height').map((t) => `<div class="gx-item gx-tok"><i class="gx-hbar" style="height: var(${t.name})"></i><b>${esc(t.name)}</b>${val(t.name)}</div>`).join('') + '</div>';
  h += '<h3>Fonts</h3><div class="gx-types">' + by('font').map((t) => `<div class="gx-type"><b>${esc(t.name)}</b><span class="gx-long" style="font-family: var(${t.name}); font-size: var(--fs-lg, 17px)">Festgeld-Leiter 0123456789 € % → ·</span><code class="gx-val gx-long" data-tok="${esc(t.name)}"></code></div>`).join('') + '</div>';
  h += '<h3>Shadows</h3><div class="gx-row">' + by('shadow').map((t) => `<div class="gx-item gx-tok"><i class="gx-shadow" style="box-shadow: var(${t.name})"></i><b>${esc(t.name)}</b></div>`).join('') + '</div>';
  const other = by('other');
  if (other.length) h += '<h3>Other values</h3><div class="gx-row">' + other.map((t) => `<div class="gx-item gx-tok"><b>${esc(t.name)}</b>${val(t.name)}</div>`).join('') + '</div>';
  return h + '</section>';
}

// ---------- 3. the specimens ----------
const specFiles = existsSync(SPEC_DIR) ? readdirSync(SPEC_DIR).filter((f) => f.endsWith('.html')).sort() : [];
const specs = specFiles.map((f) => {
  const text = readFileSync(join(SPEC_DIR, f), 'utf8');
  const first = /^\s*<!--\s*([\s\S]*?)\s*-->/.exec(text);
  const title = (/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(text) || [, f])[1].replace(/<[^>]+>/g, '');
  return { file: f, id: 'g-' + f.replace(/\.html$/, '').replace(/[^\w-]/g, '-'), note: first ? first[1] : '', title, body: first ? text.slice(first[0].length) : text };
});
const used = new Set();
for (const s of specs) for (const m of s.body.matchAll(/\bclass\s*=\s*"([^"]*)"/g)) for (const c of m[1].split(/\s+/)) if (c) used.add(c);

// ---------- 4. classes without a specimen ----------
// what needs none, and why; every other class that no specimen uses is listed as still to be shown
const NO_SPECIMEN = [
  ['a state of the whole page (on #app, .shell, .page or .main), nothing to look at by itself', /^(blank|cmp|hb|rp|wiz|shell|side-off|drawer|scrim|is-empty|show-menu|searching|rp-empty)$/],
  ['hides something, or shows it to a screen reader only', /^(hide|sr|progress|compact-status|num)$/],
  ['the box a chart library draws in, and the key in its tooltip', /^(chart|tip-k)$/],
  ['a highlight that fades, and the closer spacing of the glossary', /^hb-(target|gloss)$/],
  ['the same rule as .s2, which is shown', /^s3$/],
  ['the marks of the timeline, one SVG drawn by src/app/views/zeitachse.js: see the picture of the view (shots.mjs --views=zeitachse)', /^(za(-.*)?|on|at)$/, 'zeitachse.css'],
  ['the formulas and the simplex figure, drawn by src/app/handbook/: see the theory chapters', /^(th-.*|on|drag)$/, 'handbook-theory.css'],
];
const whyNone = (file, c) => (NO_SPECIMEN.find(([, re, only]) => re.test(c) && (!only || file.endsWith('/' + only))) || [])[0];
const unused = parsed.filter((s) => s.file !== 'styles/tokens.css').map((s) => ({ file: s.file, classes: [...classesOf(s.nodes)].filter((c) => !used.has(c) && !/^is-(hover|active|focus|focus-within)$/.test(c)).sort() }));
const missing = unused.map((s) => ({ file: s.file, classes: s.classes.filter((c) => !whyNone(s.file, c)) })).filter((s) => s.classes.length);
const needNone = NO_SPECIMEN.map(([why]) => ({ why, classes: [...new Set(unused.flatMap((s) => s.classes.filter((c) => whyNone(s.file, c) === why)))].sort() })).filter((n) => n.classes.length);

// ---------- the page ----------
const CHROME = `
html { scroll-padding-top: 64px; }
body.gx { margin: 0; container-type: inline-size; }
.gx-top { position: sticky; top: 0; z-index: 200; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 10px 20px; background: var(--bar); border-bottom: 1px solid var(--line); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }
.gx-top h1 { margin-right: auto; }
.gx-toc { display: flex; flex-wrap: wrap; gap: 4px 12px; padding: 12px 20px 0; max-width: 1280px; margin: 0 auto; font-size: 13px; }
.gx-toc a, .gx-src a { color: var(--link); text-decoration: none; }
.gx-main { max-width: 1280px; margin: 0 auto; padding: 8px 20px 60px; display: grid; gap: 16px; }
.gx-group { display: grid; gap: 12px; padding: 20px 0 8px; border-top: 1px solid var(--line); min-width: 0; }
.gx-group > h2 { font-size: 22px; }
.gx-group > h3 { font-size: 13px; color: var(--muted); font-weight: 600; margin-top: 8px; }
.gx-src { margin: -6px 0 0; font: 12px/1.4 var(--mono); color: var(--muted); }
.gx-note { margin: 0; font-size: 12.5px; color: var(--muted); max-width: 80ch; }
.gx-row { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 18px 16px; min-width: 0; }
.gx-item { display: grid; justify-items: start; align-content: start; gap: 6px; min-width: 0; max-width: 100%; }
.gx-item[data-label]::after { content: attr(data-label); font: 11.5px/1.3 var(--mono); color: var(--muted); }
.gx-panel { background: var(--surface); border: 1px solid var(--card-line); border-radius: var(--r-lg); padding: 16px; min-width: 0; }
.gx-stage { position: relative; transform: translateZ(0); overflow: hidden; border: 1px dashed var(--line-2); border-radius: var(--r); min-height: 120px; min-width: 0; }
.gx-bleed { width: 100cqw; margin-inline: calc(50% - 50cqw); }
.gx-swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px 12px; }
.gx-sw { display: grid; grid-template-columns: 36px minmax(0, 1fr); column-gap: 8px; align-items: center; font-size: 12px; min-width: 0; }
.gx-sw i { grid-row: span 2; width: 36px; height: 36px; border-radius: var(--r-sm); box-shadow: inset 0 0 0 1px var(--line-2); position: relative; }
.gx-sw i { background-image: linear-gradient(45deg, var(--fill) 25%, transparent 25%, transparent 75%, var(--fill) 75%), linear-gradient(45deg, var(--fill) 25%, transparent 25%, transparent 75%, var(--fill) 75%); background-size: 10px 10px; background-position: 0 0, 5px 5px; }
.gx-sw b, .gx-tok b, .gx-bar b, .gx-type b { font: 600 11.5px/1.3 var(--mono); overflow-wrap: anywhere; }
.gx-val { font: 11px/1.3 var(--mono); color: var(--muted); overflow-wrap: anywhere; }
.gx-tok { font-size: 12px; }
.gx-shape { width: 72px; height: 56px; background-color: var(--surface); box-shadow: inset 0 0 0 1.5px var(--ink-2); }
.gx-hbar { width: 120px; background: var(--fill-2); border-radius: 4px; }
.gx-shadow { width: 96px; height: 56px; border-radius: var(--r); background-color: var(--surface); }
.gx-bars { display: grid; gap: 6px; }
.gx-bar { display: grid; grid-template-columns: 9em auto 1fr; align-items: center; gap: 10px; }
.gx-bar i { height: 14px; background: var(--brand); border-radius: 2px; }
.gx-types { display: grid; gap: 10px; }
.gx-type { display: grid; grid-template-columns: 9em 7em minmax(0, 1fr); align-items: baseline; gap: 4px 12px; min-width: 0; }
.gx-type span { min-width: 0; overflow-wrap: anywhere; }
.gx-long { grid-column: 2 / -1; }
.gx-missing { columns: 2 280px; font: 12px/1.6 var(--mono); color: var(--ink-2); }
.gx-missing b { display: block; color: var(--ink); break-after: avoid; margin-top: 6px; }
@media (max-width: 720px) { .gx-type { grid-template-columns: minmax(0, 1fr) auto; } .gx-type span, .gx-long { grid-column: 1 / -1; } .gx-bar { grid-template-columns: 7.5em auto 1fr; } .gx-main, .gx-toc { padding-left: 16px; padding-right: 16px; } }
`;
const SCRIPT = `
(function () {
  var root = document.documentElement, mq = window.matchMedia('(prefers-color-scheme: dark)');
  function current() { return root.getAttribute('data-theme') || 'system'; }
  function refresh() {
    var cs = getComputedStyle(root);
    Array.prototype.forEach.call(document.querySelectorAll('[data-tok]'), function (n) { n.textContent = cs.getPropertyValue(n.getAttribute('data-tok')).trim(); });
    Array.prototype.forEach.call(document.querySelectorAll('#gxTheme button'), function (b) { b.setAttribute('aria-pressed', b.value === current() ? 'true' : 'false'); });
  }
  function set(t) { if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t); else root.removeAttribute('data-theme'); refresh(); }
  function fromHash() { var h = location.hash.replace('#', ''); if (h === 'light' || h === 'dark' || h === 'system') set(h); }
  Array.prototype.forEach.call(document.querySelectorAll('#gxTheme button'), function (b) { b.onclick = function () { history.replaceState(null, '', '#' + b.value); set(b.value); }; });
  window.addEventListener('hashchange', fromHash);
  try { mq.addEventListener('change', refresh); } catch (e) { /* old browsers */ }
  fromHash(); refresh();
})();
`;
const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Liquiplan · design system</title>
<style id="css">
${css.map((s) => `/* ===== src/${s.file} ===== */\n${s.text}`).join('\n')}
</style>
<style id="gx-states">
/* the states of the rules above as classes (.is-hover, .is-active, .is-focus, .is-focus-within) */
${states}</style>
<style id="gx">${CHROME}</style>
</head>
<body class="gx">
<header class="gx-top"><h1>Liquiplan · design system</h1>
<div class="seg" role="group" aria-label="Theme" id="gxTheme"><button type="button" value="system" aria-pressed="true">System</button><button type="button" value="light" aria-pressed="false">Light</button><button type="button" value="dark" aria-pressed="false">Dark</button></div></header>
<nav class="gx-toc"><a href="#g-tokens">Tokens</a>${specs.map((s) => `<a href="#${s.id}">${esc(s.title)}</a>`).join('')}${missing.length + needNone.length ? '<a href="#g-missing">Without a specimen</a>' : ''}</nav>
<main class="gx-main">
${tokenPart()}
${specs.map((s) => { const src = `<p class="gx-src">design/gallery/${esc(s.file)}${s.note ? ' · ' + esc(s.note) : ''}</p>`; return `<section class="gx-group" id="${s.id}">\n${/<\/h2>/.test(s.body) ? s.body.replace(/<\/h2>/, '</h2>\n' + src) : src + s.body}\n</section>`; }).join('\n')}
${missing.length + needNone.length ? `<section class="gx-group" id="g-missing"><h2>Without a specimen</h2>${missing.length ? `<p class="gx-note">Still to be shown: classes in the stylesheets that no file in design/gallery/ uses.</p><div class="gx-missing">${missing.map((m) => `<b>src/${esc(m.file)}</b>${m.classes.map(esc).join(' ')}`).join('')}</div>` : ''}${needNone.length ? `<p class="gx-note">Need none:</p><div class="gx-missing">${needNone.map((n) => `<b>${esc(n.why)}</b>${n.classes.map(esc).join(' ')}`).join('')}</div>` : ''}</section>` : ''}
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html);
console.log(`dist/gallery.html  ${(Buffer.byteLength(html) / 1024).toFixed(1)} kB: ${sheets.length} stylesheets, ${toks.length} tokens, ${specs.length} specimen files`);
if (!quiet && missing.length) {
  console.log(`classes without a specimen (${missing.reduce((a, m) => a + m.classes.length, 0)}):`);
  for (const m of missing) console.log(`  src/${m.file}: ${m.classes.join(' ')}`);
}
if (!quiet) for (const n of needNone) console.log(`needs none (${n.classes.length}), ${n.why}`);
