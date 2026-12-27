#!/usr/bin/env node
// Contrast of the design system's colour pairs, computed from src/styles/tokens.css for both themes.
//
//   node scripts/contrast.mjs           every pair in light and dark, and with Increase Contrast; exit 1 when one fails
//   node scripts/contrast.mjs --fails   only the rows that fail
//
// How it works: the script reads tokens.css, takes the declarations of its top-level :root blocks, sets the theme switches
// (--if-light, --if-dark) the way the page sets them for each theme, resolves every var() with its fallback, composites a
// translucent colour over the ground it sits on, and computes the WCAG 2 contrast ratio. It also fails when the token file
// is out of shape: a theme block that sets more than the switches, two dark blocks that set them differently, or a colour
// token that does not resolve to a colour in one of the themes.
//
// PAIRS below is the list of what is checked. A row: [text or mark, ground, minimum, where it is used, options].
//   text and ground are token names; a ground can be a list, read bottom-up: ['--surface', '--chip-place'] is the chip's
//   tint laid over a surface. The text is composited over the top of that stack when it is translucent.
//   minimum: 4.5 for text, 3 for figures of 24 px and more, for the outline of a field and for chart marks.
//   options.opacity: a token holding the opacity of the whole control (a disabled button): text and ground are drawn at
//   that opacity over the bottom of the stack.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEXT = 4.5, LARGE = 3, MARK = 3, DISABLED = 3;
const CARD = ['--bg', '--card-bg']; // a result section: a white tile in light, the black page in dark
const PAIRS = [
  // text on the grounds of the page
  ['--ink', '--bg', TEXT, 'text on the page'],
  ['--ink-2', '--bg', TEXT, 'secondary text on the page'],
  ['--muted', '--bg', TEXT, 'tertiary text on the page'],
  ['--ink', '--surface', TEXT, 'text on a tile'],
  ['--ink-2', '--surface', TEXT, 'secondary text on a tile'],
  ['--muted', '--surface', TEXT, 'tertiary text on a tile'],
  ['--ink', '--surface-2', TEXT, 'text on a lifted panel'],
  ['--muted', '--surface-2', TEXT, 'tertiary text on a lifted panel'],
  ['--muted', CARD, TEXT, 'axis labels and notes in a result section'],
  ['--ink', ['--bg', '--bar'], TEXT, 'text in the toolbar'],
  ['--muted', ['--bg', '--bar'], TEXT, 'tertiary text in the toolbar'],
  ['--input', '--surface', TEXT, 'text in a field'],
  ['--input', '--override', TEXT, 'an overridden input'],
  ['--link', '--bg', TEXT, 'a link on the page'],
  ['--link', '--surface', TEXT, 'a link on a tile'],
  ['--ink', ['--surface', '--fill'], TEXT, 'a neutral button on a tile'],
  ['--ink', ['--bg', '--fill'], TEXT, 'a neutral button on the page'],
  ['--ink', ['--surface', '--fill-3'], TEXT, 'a neutral button pressed'],
  ['--ink', ['--bg', '--fill-2'], TEXT, 'a neutral button on the page, hover; a quiet one (.btn.ghost) pressed'],
  ['--crit', '--crit-bg', TEXT, 'a quiet red button under the pointer (.btn.ghost.danger)'],
  ['--muted', ['--bg', '--bar', '--fill'], TEXT, 'the name in a select of the toolbar'],
  ['--ink-2', ['--bg', '--bar', '--fill-2'], TEXT, 'the name in a select of the toolbar, hover'],
  ['--muted', [...CARD, '--fill'], TEXT, 'the date in a step of a menu, hover (.step > .meta)'],
  ['--ink-2', [...CARD, '--fill-2'], TEXT, 'the date in the current step (.step[aria-current] > .meta), the path of the selected search result'],
  ['--ink', ['--surface', '--fill'], DISABLED, 'a disabled button (3:1: legible, visibly off)', { opacity: '--o-disabled' }],
  ['--ink', ['--bg', '--fill'], DISABLED, 'a disabled button on the page', { opacity: '--o-disabled' }],
  ['--field-line', '--surface', MARK, 'the outline of a field'],
  ['--field-line', '--bg', MARK, 'the outline of a field on the page'],
  ['--focus', '--bg', MARK, 'the focus outline'],
  ['--focus', '--surface', MARK, 'the focus outline on a tile'],
  // brand, main action, neutral action
  ['--brand-ink', '--brand', TEXT, 'text on the brand'],
  ['--brand-muted', '--brand', TEXT, 'secondary text on the brand'],
  ['--brand-text', '--bg', TEXT, 'the brand as text on the page'],
  ['--brand-text', '--surface', TEXT, 'the brand as text on a tile'],
  ['--brand-text', ['--surface', '--brand-soft'], TEXT, 'the brand as text on its tint'],
  ['--cta-ink', '--cta', TEXT, 'Optimieren'],
  ['--cta-ink', '--cta-hover', TEXT, 'Optimieren, hover'],
  ['--cta-ink', '--cta-active', TEXT, 'Optimieren, pressed'],
  ['--cta', '--bg', MARK, 'Optimieren as a shape on the page'],
  ['--cta', ['--bg', '--bar'], MARK, 'Optimieren as a shape in the toolbar'],
  ['--cta-hover', ['--bg', '--bar'], MARK, 'Optimieren as a shape in the toolbar, hover'],
  ['--cta-active', ['--bg', '--bar'], MARK, 'Optimieren as a shape in the toolbar, pressed'],
  ['--lamp-ok', '--cta-ink', MARK, 'the lamp on Optimieren: verified'],
  ['--lamp-due', '--cta-ink', MARK, 'the lamp on Optimieren: a calculation is due'],
  ['--lamp-err', '--cta-ink', MARK, 'the lamp on Optimieren: failed'],
  ['--lamp-idle', '--cta-ink', MARK, 'the lamp on Optimieren: running, not calculated'],
  ['--accent-ink', '--accent', TEXT, 'the strongest neutral button'],
  ['--accent-ink', '--accent-hover', TEXT, 'the strongest neutral button, hover'],
  // the headline tile and the opposite tile
  ['--hero-ink', ['--bg', '--hero-bg'], TEXT, 'the headline tile: figure, label and link'],
  ['--hero-muted', ['--bg', '--hero-bg'], TEXT, 'the headline tile: secondary line and notes'],
  ['--muted', ['--bg', '--crit-bg'], TEXT, 'the headline tile without a plan: secondary line'],
  ['--hero-ink', ['--bg', '--hero-bg'], MARK, 'the focus outline on the headline tile'],
  ['--hero-off', ['--bg', '--hero-bg'], MARK, 'the headline tile: the ring of a month that is not covered'],
  ['--inverse-ink', '--inverse', TEXT, 'text on the opposite tile'],
  ['--inverse-muted', '--inverse', TEXT, 'secondary text on the opposite tile'],
  ['--inverse-ink', ['--inverse', '--inverse-line'], TEXT, 'the quiet button on the opposite tone (undo, a toast\'s action)'],
  ['--inverse-ink', ['--inverse', '--inverse-line', '--fill-3'], TEXT, 'the same, pressed'],
  ['--inverse', '--inverse-ink', TEXT, 'the button on the opposite tile (.btn.on-inverse)'],
  ['--inverse', ['--inverse-ink', '--fill-2'], TEXT, 'the button on the opposite tile, hover'],
  ['--inverse', ['--inverse-ink', '--fill-3'], TEXT, 'the button on the opposite tile, pressed'],
  ['--bg', '--ink', TEXT, 'the number badge of the current item (wizard, step-by-step view, handbook)'],
  ['--attention', '--surface', MARK, 'the dot on Optimieren: a calculation is due'],
  ['--attention', '--bg', MARK, 'the dot on Optimieren, on the page'],
  // states
  ['--good', '--good-bg', TEXT, 'good on its ground'],
  ['--warn', '--warn-bg', TEXT, 'warning on its ground'],
  ['--crit', '--crit-bg', TEXT, 'critical on its ground'],
  ['--crit-ink', '--crit', TEXT, 'text on the critical colour: the error toast, an armed delete'],
  ['--good', '--surface', TEXT, 'good as text on a tile'],
  ['--crit', '--surface', TEXT, 'critical as text on a tile'],
  ['--crit', CARD, TEXT, 'critical as text in a result section'],
  ['--crit', [...CARD, '--c-crit-band'], TEXT, 'the shortfall label on its band'],
  // chips: the tint over a result section's ground
  ['--chip-place-ink', [...CARD, '--chip-place'], TEXT, 'chip: placement'],
  ['--chip-mat-ink', [...CARD, '--chip-mat'], TEXT, 'chip: maturity'],
  ['--chip-withdrawal-ink', [...CARD, '--chip-withdrawal'], TEXT, 'chip: withdrawal'],
  ['--chip-transfer-ink', [...CARD, '--chip-transfer'], TEXT, 'chip: transfer'],
  ['--chip-top-up-ink', [...CARD, '--chip-top-up'], TEXT, 'chip: top-up'],
  ['--chip-closure-ink', [...CARD, '--chip-closure'], TEXT, 'chip: closure'],
  ['--chip-place-ink', ['--surface', '--chip-place'], TEXT, 'chip: placement, on a tile'],
  ['--chip-mat-ink', ['--surface', '--chip-mat'], TEXT, 'chip: maturity, on a tile'],
  // labels inside chart fills (the ladder's bars)
  ['--c-giro-ink', '--c-giro', TEXT, 'label on the current account'],
  ['--c-tg-ink', '--c-tg', TEXT, 'label on call money'],
  ['--c-f1-ink', '--c-f1', TEXT, 'label on a deposit up to 6 months'],
  ['--c-f2-ink', '--c-f2', TEXT, 'label on a deposit of 7 to 12 months'],
  ['--c-f3-ink', '--c-f3', TEXT, 'label on a deposit of 13 to 36 months'],
  ['--c-f4-ink', '--c-f4', TEXT, 'label on a deposit of 37 months and more'],
  ['--c-ex-ink', '--c-ex', TEXT, 'label on an existing holding'],
  // chart marks on the ground they are drawn on
  ['--c-opt', CARD, MARK, 'line: the optimised ladder'],
  ['--c-tg', CARD, MARK, 'line: all in call money'],
  ['--c-naive', CARD, MARK, 'line: the naive plan'],
  ['--c-up', CARD, MARK, 'timeline: money back'],
  ['--c-down', CARD, MARK, 'timeline: money placed'],
  ['--c-tot', CARD, MARK, 'waterfall: balance'],
  ['--c-in-1', CARD, MARK, 'waterfall: income, small amount'],
  ['--c-in-2', CARD, MARK, 'waterfall: income, medium amount'],
  ['--c-in-3', CARD, MARK, 'waterfall: income, large amount'],
  ['--c-out-1', CARD, MARK, 'waterfall: expense, small amount'],
  ['--c-out-2', CARD, MARK, 'waterfall: expense, medium amount'],
  ['--c-out-3', CARD, MARK, 'waterfall: expense, large amount'],
  ['--c-move-1', CARD, MARK, 'waterfall: move between own accounts, small amount'],
  ['--c-move-2', CARD, MARK, 'waterfall: move between own accounts, medium amount'],
  ['--c-move-3', CARD, MARK, 'waterfall: move between own accounts, large amount'],
  ['--ink-2', '--surface', TEXT, 'tooltip text'],
];

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'src', 'styles', 'tokens.css');
const onlyFails = process.argv.includes('--fails');

// ---------- reading the token file ----------
const css = readFileSync(FILE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const problems = [];
function blocks(text) { // top-level rules: { prelude, body } with nested rules kept inside body
  const out = []; let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i); if (open < 0) break;
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    out.push({ prelude: text.slice(i, open).trim(), body: text.slice(open + 1, j - 1) }); i = j;
  }
  return out;
}
function decls(body) { // "--a: x; --b: y" -> { '--a': 'x', ... }, splitting at semicolons outside parentheses
  const o = {}; let depth = 0, cur = '';
  const push = () => { const k = cur.indexOf(':'); if (k > 0) o[cur.slice(0, k).trim()] = cur.slice(k + 1).trim(); cur = ''; };
  for (const ch of body) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ';' && !depth) push(); else cur += ch; }
  if (cur.trim()) push();
  return o;
}
const base = {}; let more = {}; const switches = {};
for (const b of blocks(css)) {
  if (b.prelude === ':root') { const d = decls(b.body); if ('--if-light' in d) switches.light = d; else Object.assign(base, d); }
  else if (b.prelude === ':root[data-theme="dark"]') switches.dark = decls(b.body);
  else if (/^@media\s*\(prefers-color-scheme:\s*dark\)/.test(b.prelude)) { const inner = blocks(b.body); if (inner.length !== 1 || inner[0].prelude !== ':root:not([data-theme="light"])') problems.push('the dark media query must hold exactly one :root:not([data-theme="light"]) block'); else switches.system = decls(inner[0].body); }
  else if (/^@media\s*\(prefers-contrast:\s*more\)/.test(b.prelude)) { for (const r of blocks(b.body)) if (r.prelude === ':root') more = decls(r.body); }
  else problems.push('unexpected rule in tokens.css: ' + b.prelude);
}
const SWITCH_KEYS = ['--if-light', '--if-dark', 'color-scheme'];
for (const [name, d] of Object.entries(switches)) {
  const extra = Object.keys(d).filter((k) => !SWITCH_KEYS.includes(k));
  if (extra.length) problems.push(`the ${name} theme block sets ${extra.join(', ')}: a theme block only sets the switches; write the value into the token as var(--if-light, …) var(--if-dark, …)`);
}
if (!switches.light || !switches.dark || !switches.system) problems.push('missing a theme block (light :root, dark by switch, dark by system setting)');
else if (JSON.stringify(switches.dark) !== JSON.stringify(switches.system)) problems.push('the two dark blocks set the switches differently: ' + JSON.stringify(switches.dark) + ' / ' + JSON.stringify(switches.system));

function env(theme, hc) { return Object.assign({}, base, theme === 'dark' ? switches.dark : switches.light, hc ? more : {}); }
function resolve(value, E, seen = new Set()) {
  let out = '', i = 0;
  while (i < value.length) {
    const k = value.indexOf('var(', i); if (k < 0) { out += value.slice(i); break; }
    out += value.slice(i, k);
    let depth = 1, j = k + 4; while (j < value.length && depth) { if (value[j] === '(') depth++; else if (value[j] === ')') depth--; j++; }
    const inner = value.slice(k + 4, j - 1), comma = inner.indexOf(','), name = (comma < 0 ? inner : inner.slice(0, comma)).trim(), fb = comma < 0 ? null : inner.slice(comma + 1);
    const v = E[name];
    if (v === undefined || v.trim() === 'initial' || seen.has(name)) { if (fb === null) return null; const r = resolve(fb, E, seen); if (r === null) return null; out += r; }
    else { const r = resolve(v, E, new Set([...seen, name])); if (r === null) { if (fb === null) return null; out += resolve(fb, E, seen) ?? ''; } else out += r; }
    i = j;
  }
  return out.trim();
}
function colour(s) {
  if (s == null) return null; s = s.trim().toLowerCase();
  if (s === 'transparent') return [0, 0, 0, 0];
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) { let h = m[1]; if (h.length <= 4) h = h.split('').map((c) => c + c).join(''); const n = [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255)); return [n[0], n[1], n[2], n[3] / 255]; }
  m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
  return null;
}
const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); }; // under is opaque
const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

// ---------- every colour token resolves to a colour in both themes ----------
const THEMES = [['light', false], ['dark', false], ['light', true], ['dark', true]];
for (const [th, hc] of THEMES.slice(0, 2)) {
  const E = env(th, hc);
  for (const [k, v] of Object.entries(base)) {
    if (!/var\(--if-/.test(v)) continue; // tokens without the switches are the same in both themes (sizes, fonts, shared colours)
    const r = resolve(v, E);
    if (!r) problems.push(`${k} is empty in ${th}: give it a value for both themes`);
    else if (/^(#|rgb|transparent)/.test(r) && !colour(r)) problems.push(`${k} in ${th} is not a colour this script reads: ${r}`);
  }
}

// ---------- the pairs ----------
function measure(pair, th, hc) {
  const [fgName, bgSpec, , , opt = {}] = pair, E = env(th, hc), stack = [].concat(bgSpec);
  const get = (n) => { const r = resolve(E[n] === undefined ? '' : `var(${n})`, E); const c = colour(r); if (!c) throw new Error(`${n} does not resolve to a colour in ${th}: ${r}`); return c; };
  // the ground under everything: options.over, else the first entry of the stack; laid over the page in case it is translucent
  const behind = over(get(opt.over || stack[0]), get('--bg'));
  let ground = behind;
  for (const n of opt.over ? stack : stack.slice(1)) ground = over(get(n), ground);
  let fg = over(get(fgName), ground);
  if (opt.opacity) { // the whole control faded: its text and its ground both mix with what is behind it
    const a = parseFloat(resolve(`var(${opt.opacity})`, E)); if (!(a > 0 && a <= 1)) throw new Error(`${opt.opacity} is not an opacity in ${th}`);
    fg = over([...fg.slice(0, 3), a], behind); ground = over([...ground.slice(0, 3), a], behind);
  }
  return { r: ratio(fg, ground), fg: hex(fg), bg: hex(ground) };
}
const rows = [];
let fails = 0;
for (const p of PAIRS) {
  const cells = THEMES.map(([th, hc]) => { try { return measure(p, th, hc); } catch (e) { problems.push(e.message); return null; } });
  const bad = cells.map((c) => !c || c.r < p[2] - 1e-9);
  if (bad.some(Boolean)) fails++;
  rows.push({ p, cells, bad });
}

const name = (p) => `${p[0]} on ${[].concat(p[1]).join(' + ')}`;
const W = Math.max(...rows.map((r) => name(r.p).length));
const head = `${'pair'.padEnd(W)}  min   light          dark           light+hc  dark+hc   where`;
const out = [head, '-'.repeat(head.length + 20)];
for (const r of rows) {
  if (onlyFails && !r.bad.some(Boolean)) continue;
  const c = r.cells.map((x, i) => (x ? (x.r.toFixed(2) + (r.bad[i] ? ' FAIL' : '')).padEnd(i < 2 ? 15 : 10) : 'n/a'.padEnd(i < 2 ? 15 : 10)));
  out.push(`${name(r.p).padEnd(W)}  ${r.p[2].toFixed(1)}  ${c.join('')}${r.p[3]}`);
}
console.log(out.join('\n'));
console.log(`\n${PAIRS.length} pairs in light and dark, and with Increase Contrast (hc): ${fails ? fails + ' fail' : 'all pass'}.`);
if (problems.length) console.log('\nThe token file:\n  ' + [...new Set(problems)].join('\n  '));
process.exit(fails || problems.length ? 1 : 0);
