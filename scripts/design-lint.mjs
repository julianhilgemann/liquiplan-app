#!/usr/bin/env node
// Keeps the design system's values in src/styles/tokens.css: finds values written as literals elsewhere.
//
//   node scripts/design-lint.mjs [file …]      # no file: all of src/styles, src/app and src/markup
//   node scripts/design-lint.mjs --update      # rewrite design/lint-baseline.json from the code as it is
//
// Prints one line per finding, path:line: message, and exits 1 when there is one, 0 otherwise.
//
// It is a ratchet. design/lint-baseline.json records, per file and rule, how many literals the file has; a file fails
// only when it has more than that. The lines printed for such a file are the literals that are not in the file as
// committed (git HEAD), or all of them when that cannot tell. A file with fewer than its baseline is noted (not a
// failure), and --update lowers the number. The last lines are the totals, one per rule, "colour literals outside tokens.css: N in M files".
//
// Rules (one entry each in RULES below; a rule is added there and nowhere else):
//   colour  a colour written as a literal: hex, rgb()/rgba()/hsl()/hsla()/hwb()/lab()/lch()/oklab()/oklch()/color(),
//           or a named colour used as a value (white, black, red …; not transparent, currentColor, inherit).
//           In .css files: every declaration value, including colours inside SVG data URIs (url("data:image/svg+xml,…"),
//           decoded and searched for fill/stroke/stop-color colours and hex). In .js files under src/app/: string
//           literals used as colours: a string that is a colour, or a colour after "color:", "background:", "fill:",
//           "stroke:", "border…:", "box-shadow:" and the like inside a string (inline styles), and any rgb()/hsl() in a
//           string. Exempt: src/styles/tokens.css (where the values live), src/app/xlsx.js and src/app/ladder-xlsx.js
//           (spreadsheet colours are ARGB strings for ExcelJS, not CSS).
//   size    a type size, a radius, a margin, a padding or a gap written in px (above 2px, which is optical) in a stylesheet
//           other than tokens.css: it takes a step of the scale (--fs-…, --r-…, --sp-…, --inset, --stack).
//   type    font-size or font set in a view's stylesheet: text belongs to a part (molecules.css, organisms.css, controls.css).
//           Some views draw text that exists nowhere else, so this one only ever goes down; it is not expected to reach 0.
//   dot     a middle dot (the character, \\u00b7 or &middot;) in a text a user reads: a string in src/app, the markup, a
//           stylesheet's content. Write a comma, a sentence or two elements instead (design/DESIGN.md, Wording). It is the
//           multiplication sign in formulas, so the files that hold formulas are exempt, and so is the changelog's history.
//   hover   a rule with :hover outside "@media (hover: hover)" in a stylesheet: iOS keeps the state after a tap. A selector
//           for another state (:active, .sel, :focus-visible) stands in a rule of its own, outside that query.
//
// Paths may be absolute or relative and may lie in another git worktree of this repository: each file's repository
// root is the nearest folder above it that holds build.mjs, and that root's baseline is used. A file outside
// these folders (or exempt) is skipped without a word, so an editor hook can pass any edited file.
// No dependencies; one file takes a few tens of milliseconds.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = 'design/lint-baseline.json';
const SCOPE = ['src/styles/', 'src/app/', 'src/markup/'];
const EXEMPT = { colour: ['src/styles/tokens.css', 'src/app/xlsx.js', 'src/app/ladder-xlsx.js'],
  dot: ['src/app/i18n/changelog.js', 'src/app/handbook/theory.js', 'src/app/i18n/methodology.js', 'src/app/handbook/theory-de.js', 'src/app/handbook/theory-en.js'] };

// ---------- colours ----------
const NAMED = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue ' +
  'chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ' +
  'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise ' +
  'darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod ' +
  'gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral ' +
  'lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey ' +
  'lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
  'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive ' +
  'olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
  'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow ' +
  'springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const FUNC = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*[^)]*\)/gi;
const WORD = /(?<![\w-])[a-zA-Z]+(?![\w-])/g;
// properties whose value is (or holds) a colour, for colours inside JS strings and SVG markup
const COLOUR_PROP = /(?:^|[\s;{"'])(?:color|background(?:-color)?|fill|stroke|stop-color|flood-color|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|box-shadow|text-shadow|caret-color|accent-color|text-decoration-color|column-rule-color)\s*[:=]\s*["']?([^;"'}]*)/gi;

// colours in a CSS value (strings, var() and comments already removed by the caller)
function coloursInValue(v) {
  const out = [];
  for (const m of v.matchAll(HEX)) out.push(m[0]);
  for (const m of v.matchAll(FUNC)) out.push(m[0].replace(/\s+/g, ' '));
  const words = v.replace(FUNC, ' ').replace(/\b[a-z-]+\(/gi, ' ('); // function names (url, linear-gradient …) are not colours
  for (const m of words.matchAll(WORD)) if (NAMED.has(m[0].toLowerCase())) out.push(m[0]);
  return out;
}

// ---------- CSS: every declaration value, with its line ----------
function cssColours(text) {
  const found = [];
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')); // comments out, lines kept
  const lineAt = lineIndex(clean);
  // declarations: "prop: value" up to ; or } , found inside braces; selectors are skipped because they precede a {
  let depth = 0, i = 0, start = 0;
  const n = clean.length;
  while (i < n) {
    const c = clean[i];
    if (c === '"' || c === "'") { i = skipString(clean, i); continue; }
    if (c === '(') { i = skipParens(clean, i); continue; }
    if (c === '{') { depth++; start = i + 1; i++; continue; }
    if (c === '}' || c === ';') { if (depth > 0) decl(start, i); if (c === '}') depth--; start = i + 1; i++; continue; }
    i++;
  }
  return found;
  function decl(a, b) {
    const s = clean.slice(a, b), colon = s.indexOf(':');
    if (colon < 0 || /^\s*[^:]*\{/.test(s)) return;
    const prop = s.slice(0, colon).trim();
    if (!/^-{0,2}[a-zA-Z][\w-]*$/.test(prop)) return; // a nested selector such as "a:hover" before its "{" is not a declaration
    const at = a + colon + 1, value = s.slice(colon + 1);
    // SVG data URIs: decode and look at the markup's colours
    for (const m of value.matchAll(/url\(\s*(?:"(data:image\/svg\+xml[^"]*)"|'(data:image\/svg\+xml[^']*)'|(data:image\/svg\+xml[^)]*))\s*\)/gi)) {
      let svg = m[1] || m[2] || m[3]; try { svg = decodeURIComponent(svg.replace(/^data:image\/svg\+xml(;[^,]*)?,/i, '')); } catch { /* keep as is */ }
      for (const col of new Set([...svgColours(svg)])) found.push({ line: lineAt(at + m.index), value: col, where: 'in an SVG data URI' });
    }
    const v = value.replace(/url\([^)]*\)/gi, ' ').replace(/"[^"]*"|'[^']*'/g, ' ').replace(/var\(\s*--[\w-]+/g, ' ');
    const base = at + (value.length - value.trimStart().length);
    for (const col of coloursInValue(v)) {
      const off = value.indexOf(col);
      found.push({ line: lineAt(off >= 0 ? at + off : base), value: col, where: `in ${prop}` });
    }
  }
}
function svgColours(svg) {
  const out = [];
  for (const m of svg.matchAll(/(?:fill|stroke|stop-color|color)\s*=\s*["']([^"']+)["']/gi)) out.push(...coloursInValue(m[1]));
  for (const m of svg.matchAll(COLOUR_PROP)) out.push(...coloursInValue(m[1]));
  return [...new Set(out)];
}

// ---------- JS: string literals used as colours ----------
function jsColours(text) {
  const found = [], lineAt = lineIndex(text);
  for (const s of jsStrings(text)) {
    const body = s.text.replace(/var\(\s*--[\w-]+[^)]*\)/g, ' ');
    const cols = [];
    const whole = body.trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(whole) && [3, 4, 6, 8].includes(whole.length - 1)) cols.push(whole);
    else if (NAMED.has(whole.toLowerCase()) && /^[a-z]+$/i.test(whole) && s.colourContext) cols.push(whole);
    else {
      for (const m of body.matchAll(FUNC)) cols.push(m[0].replace(/\s+/g, ' '));
      for (const m of body.matchAll(COLOUR_PROP)) for (const c of coloursInValue(m[1].replace(FUNC, ' '))) if (!c.includes('(')) cols.push(c);
    }
    for (const c of cols) { const off = s.text.indexOf(c); found.push({ line: lineAt(s.start + (off >= 0 ? off : 0)), value: c, where: 'in a string' }); }
  }
  return found;
}
// string literals of a JS file, with their offset; colourContext: the string is a value given to a colour property
// (color: 'white', backgroundColor: 'red', fill = 'black'), so a bare named colour counts
function jsStrings(t) {
  const out = []; let i = 0, prev = '';
  const n = t.length;
  while (i < n) {
    const c = t[i], d = t[i + 1];
    if (c === '/' && d === '/') { i = t.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && d === '*') { i = t.indexOf('*/', i + 2); if (i < 0) break; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const end = skipString(t, i), before = t.slice(Math.max(0, i - 40), i);
      out.push({ start: i + 1, text: t.slice(i + 1, end - 1), colourContext: /(?:colou?r|background(?:Color)?|fill|stroke|border(?:Top|Right|Bottom|Left)?Color|stopColor|shadowColor|textBorderColor|borderColor)['"]?\s*[:=]\s*$/i.test(before) });
      i = end; prev = 'x'; continue;
    }
    if (c === '/' && (prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /\b(?:return|typeof|case|in|of)\s*$/.test(t.slice(Math.max(0, i - 8), i)))) { // a regex literal
      let j = i + 1, cls = false;
      while (j < n && t[j] !== '\n') { const x = t[j]; if (x === '\\') { j += 2; continue; } if (x === '[') cls = true; else if (x === ']') cls = false; else if (x === '/' && !cls) break; j++; }
      i = j + 1; prev = 'x'; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

// ---------- shared helpers ----------
function skipString(t, i) { const q = t[i]; let j = i + 1; while (j < t.length && t[j] !== q) { if (t[j] === '\\') j++; j++; } return j + 1; }
function skipParens(t, i) { let depth = 0, j = i; while (j < t.length) { const c = t[j]; if (c === '"' || c === "'") { j = skipString(t, j); continue; } if (c === '(') depth++; else if (c === ')') { depth--; if (!depth) return j + 1; } j++; } return j; }
function lineIndex(text) {
  const starts = [0]; for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (off) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; } return lo + 1; };
}

// ---------- CSS: declarations with their line, for the rules about sizes and parts ----------
const SIZED = /^(?:font-size|border-radius|border-(?:top|bottom)-(?:left|right)-radius|(?:margin|padding)(?:-(?:top|right|bottom|left))?|(?:row-|column-)?gap)$/;
const PARTS = ['tokens', 'base', 'controls', 'molecules', 'organisms'].map((f) => `src/styles/${f}.css`); // where a part is defined
function cssDecls(text) {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')), lineAt = lineIndex(clean), out = [];
  for (const m of clean.matchAll(/(?<=[{;]\s*)([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/g)) out.push({ prop: m[1], value: m[2], line: lineAt(m.index) });
  return out;
}

// ---------- :hover outside a query for a pointer that hovers ----------
function looseHovers(text) {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')), lineAt = lineIndex(clean), out = [], open = [];
  let from = 0;
  for (const m of clean.matchAll(/[{};]/g)) {
    const head = clean.slice(from, m.index); from = m.index + 1;
    if (m[0] === '}') { open.pop(); continue; }
    if (m[0] === ';') continue;
    const at = head.search(/:hover\b/);
    if (at >= 0 && !head.trimStart().startsWith('@') && !open.some((q) => /^@media\b.*\(\s*hover\s*:\s*hover\s*\)/.test(q))) out.push({ line: lineAt(m.index - head.length + at), value: head.trim().replace(/\s+/g, ' ').slice(0, 60), where: '' });
    open.push(head.trim());
  }
  return out;
}

// ---------- the middle dot in text ----------
const DOT = /·|\\u00b7|&middot;|&#183;|&#xb7;/gi;
function dots(text, rel) {
  const lineAt = lineIndex(text), near = (s, i) => '"' + s.slice(Math.max(0, i - 18), i + 18).replace(/\s+/g, ' ').trim() + '"';
  if (rel.endsWith('.js')) return jsStrings(text).flatMap((s) => [...s.text.matchAll(DOT)].map((m) => ({ line: lineAt(s.start + m.index), value: near(s.text, m.index), where: 'in a string' })));
  const clean = text.replace(rel.endsWith('.css') ? /\/\*[\s\S]*?\*\//g : /<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
  return [...clean.matchAll(DOT)].map((m) => ({ line: lineAt(m.index), value: near(clean, m.index), where: 'in the text' }));
}

// ---------- the rules: add a rule here ----------
// applies(rel): whether the rule looks at the file (rel: path from the repository root, with /);
// find(text, rel): [{ line, value, where }], one per literal; total: the words of the summary line
const RULES = [
  { id: 'colour', label: 'colour literal', total: 'colour literals outside tokens.css',
    applies: (rel) => !EXEMPT.colour.includes(rel) && (rel.startsWith('src/styles/') && rel.endsWith('.css') || rel.startsWith('src/app/') && rel.endsWith('.js')),
    find: (text, rel) => rel.endsWith('.css') ? cssColours(text) : jsColours(text) },
  { id: 'size', label: 'size literal', total: 'type sizes, radii and distances off the scale',
    applies: (rel) => rel.startsWith('src/styles/') && rel.endsWith('.css') && rel !== 'src/styles/tokens.css',
    find: (text) => cssDecls(text).flatMap((d) => SIZED.test(d.prop) ? [...d.value.matchAll(/(?<![\w.-])-?(\d*\.?\d+)px/g)].filter((m) => +m[1] > 2).map((m) => ({ line: d.line, value: m[0], where: `in ${d.prop}` })) : []) },
  { id: 'type', label: 'type set in a view', total: 'type set in a view instead of a part', fix: 'use a part, see Parts in design/DESIGN.md',
    applies: (rel) => rel.startsWith('src/styles/') && rel.endsWith('.css') && !PARTS.includes(rel),
    find: (text) => cssDecls(text).filter((d) => d.prop === 'font-size' || d.prop === 'font').map((d) => ({ line: d.line, value: d.value.trim(), where: `in ${d.prop}` })) },
  { id: 'hover', label: ':hover rule for every pointer', total: 'hover rules outside @media (hover: hover)', fix: 'put it under @media (hover: hover), with its other states in a rule of their own',
    applies: (rel) => rel.startsWith('src/styles/') && rel.endsWith('.css'), find: looseHovers },
  { id: 'dot', label: 'middle dot', total: 'middle dots in text outside formulas', fix: 'write a comma, a sentence or two elements, see Wording in design/DESIGN.md',
    applies: (rel) => !EXEMPT.dot.includes(rel) && /\.(?:js|css|html)$/.test(rel), find: dots },
];

// ==================================================================================================================

const args = process.argv.slice(2);
const update = args.includes('--update');
const fileArgs = args.filter((a) => !a.startsWith('--'));

function rootOf(file) {
  let d = dirname(resolve(file));
  for (;;) { if (existsSync(join(d, 'build.mjs')) && existsSync(join(d, 'src'))) return d; const up = dirname(d); if (up === d) return null; d = up; }
}
function walk(dir, ext, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, ext, out); else if (ext.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}
const toRel = (root, f) => relative(root, f).split(sep).join('/');
const show = (root, rel) => { const abs = join(root, rel), r = relative(process.cwd(), abs); return r.startsWith('..') ? abs : r; };

// the files to check, by repository root
const byRoot = new Map();
const add = (root, abs) => { if (!byRoot.has(root)) byRoot.set(root, new Set()); byRoot.get(root).add(abs); };
if (update || !fileArgs.length) {
  const root = fileArgs.length ? rootOf(fileArgs[0]) || SELF_ROOT : SELF_ROOT;
  for (const f of [...walk(join(root, 'src/styles'), ['.css']), ...walk(join(root, 'src/app'), ['.js']), ...walk(join(root, 'src/markup'), ['.html'])]) add(root, f);
} else {
  for (const f of fileArgs) {
    const abs = resolve(f);
    if (!existsSync(abs) || !statSync(abs).isFile()) { console.error(`${f}: no such file`); process.exitCode = 2; continue; }
    const root = rootOf(abs); if (!root) continue;
    const rel = toRel(root, abs); if (SCOPE.some((s) => rel.startsWith(s))) add(root, abs);
  }
}

let findings = 0;
for (const [root, files] of byRoot) {
  const counts = {}, lists = {};
  for (const abs of files) {
    const rel = toRel(root, abs), text = readFileSync(abs, 'utf8');
    for (const r of RULES) {
      if (!r.applies(rel)) continue;
      const f = r.find(text, rel);
      (counts[rel] ||= {})[r.id] = f.length; (lists[rel] ||= {})[r.id] = f;
    }
  }
  const bpath = join(root, BASELINE);
  if (update) {
    const files = {};
    for (const rel of Object.keys(counts).sort()) { const c = Object.fromEntries(Object.entries(counts[rel]).filter(([, n]) => n > 0)); if (Object.keys(c).length) files[rel] = c; }
    mkdirSync(dirname(bpath), { recursive: true });
    const note = 'Per file and rule, the number of design-system literals written outside src/styles/tokens.css when this was last updated. A file may not have more. Rewrite with: node scripts/design-lint.mjs --update';
    const rows = Object.entries(files).map(([f, c]) => `    ${JSON.stringify(f)}: ${JSON.stringify(c).replace(/,/g, ', ').replace(/:/g, ': ')}`); // one file per line
    writeFileSync(bpath, `{\n  "note": ${JSON.stringify(note)},\n  "files": {\n${rows.join(',\n')}\n  }\n}\n`);
    console.log(`wrote ${show(root, BASELINE)}`);
  } else {
    let base = {};
    try { base = JSON.parse(readFileSync(bpath, 'utf8')).files || {}; } catch { if (existsSync(bpath)) console.error(`${show(root, BASELINE)}: unreadable, every literal counts`); }
    for (const rel of Object.keys(counts).sort()) {
      for (const r of RULES) {
        const n = counts[rel][r.id]; if (n == null) continue;
        const b = (base[rel] || {})[r.id] || 0;
        if (n > b) {
          const all = lists[rel][r.id], fresh = newSince(root, rel, r, all);
          for (const f of (fresh.length ? fresh : all)) {
            console.log(`${show(root, rel)}:${f.line}: ${r.id}: ${r.label} ${f.value} ${f.where} (the file has ${n}, its baseline ${b}; ${r.fix || 'use a token from src/styles/tokens.css'})`);
            findings++;
          }
        } else if (n < b) console.log(`note: ${show(root, rel)}: ${n} ${r.label}s, baseline ${b}: lower it with node scripts/design-lint.mjs --update`);
      }
    }
  }
  for (const r of RULES) {
    const per = Object.values(counts).map((c) => c[r.id] || 0), files = per.filter((x) => x > 0).length, total = per.reduce((a, x) => a + x, 0);
    console.log(`${r.total}: ${total} in ${files} file${files === 1 ? '' : 's'}${fileArgs.length && !update ? ' (of the files given)' : ''}`);
  }
}
if (findings) process.exitCode = 1;

// the literals that the committed file (git HEAD) does not have, by value; [] when git cannot tell
function newSince(root, rel, rule, all) {
  const r = spawnSync('git', ['show', 'HEAD:' + rel], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  if (r.status !== 0) return [];
  const old = new Map();
  for (const f of rule.find(r.stdout, rel)) old.set(f.value, (old.get(f.value) || 0) + 1);
  return all.filter((f) => { const k = old.get(f.value) || 0; if (k > 0) { old.set(f.value, k - 1); return false; } return true; });
}
