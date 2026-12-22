#!/usr/bin/env node
// A self-check of the yardstick: plans with a known verdict go through measure.mjs --offline (no browser, no network)
// and every verdict must come out as stated here. One "ok" line per check; exit 1 when one does not.
//
//   node scripts/day-ledger/selfcheck.mjs [--dist <dist/index.html>]     (default: builds this checkout's dist first)
//
// The cases (states from plans.mjs, placements from fixtures/known-plans.json or written here):
//   chosen failure     moves-test8 with a deposit of 10.000 € in March 2027, ordered on 25.02., paid by a payout of 26.02.;
//                      the page's verify rejects it as well
//   chosen in a pin month   pins at lead 0, the breaker's plan with 1.500 € chosen beside the September pin: a chosen
//                      failure of 1.498,71 € (version 1 called it a pin case)
//   harmed pin         pinguard-mismatch: the optimiser's deposits of earlier months leave the December pin short
//   pin warning        pin-unpayable at lead 0 with no deposit of the optimiser: the pin is short, as short as alone
//   uncovered pin below zero   openpin-neg: a pin with the balance below zero on its order date, no chosen deposit in
//                      that month: a warning, not a chosen failure (version 1 called it chosen)
//   clean              pins at lead 0 with no deposit of the optimiser
//   a plan of 1.8      the optimiser's plan of version 1.8 for moves-test8 at lead 0, which counted the month-end before
//                      the order date, judged with this build: March 2027, 9.999,92 € short; the page's verify rejects it
// The ledger reproduces every month-end and every month's overnight interest of the page by the day ('month').
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLP, setup, run, fixedFlows, holdings } from './ledger.mjs';
import { edges, attack } from './plans.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..', '..');
const argv = process.argv.slice(2), at = argv.indexOf('--dist');
let DIST = at >= 0 ? resolve(argv[at + 1]) : join(ROOT, 'dist', 'index.html');
if (at < 0) execFileSync(process.execPath, [join(ROOT, 'build.mjs')], { cwd: ROOT, stdio: 'ignore' });
const LP = loadLP(DIST), known = JSON.parse(readFileSync(join(HERE, 'fixtures', 'known-plans.json'), 'utf8'));
const find = (list, id, lead) => { const p = list.find((x) => x.id === id && x.lead === lead); if (!p) throw Error(`no plan ${id} at lead ${lead}`); return JSON.parse(JSON.stringify(p.state)); };
const prod = (state, id) => { const P = LP.core.prepare(JSON.parse(JSON.stringify(state))); return P.products.find((q) => q.id === id).k; };

let count = 0, failed = 0;
const ok = (cond, name, detail) => { count++; if (cond) console.log('ok ' + count + ' ' + name); else { failed++; console.log('NOT OK ' + count + ' ' + name + (detail ? ' — ' + detail : '')); } };

// ----- 1. the ledger's day counts on a constant balance (no browser, no plan) -----
{
  const st = { startDate: '2027-01-01', horizon: 12, giro: 10000, tg: 0, tgRate: 2.4, need: 0, buffer: 0, lead: 0, banks: [], products: [], existing: [], streams: [], oneoffs: [], pins: [], overrides: {} };
  const S = setup(LP.core, st), f = fixedFlows(S), h = holdings(S).flows, m = run(S, [], f, h, 'month'), a = run(S, [], f, h, 'app', null);
  ok(Math.abs(m.ovInt[0] - 20) < 1e-9 && Math.abs(m.ovInt[1] - a.ovInt[1]) < 1e-9, "'month' gives rTG/12 on a constant balance, as the app's convention");
  const st2 = Object.assign({}, st, { giro: 0, oneoffs: [{ id: 'o', date: '2027-01-11', amount: -3100 }, { id: 'p', date: '2027-01-21', amount: 3100 }] });
  const S2 = setup(LP.core, st2), f2 = fixedFlows(S2), n2 = run(S2, [], f2, [], 'month'), c2 = run(S2, [], f2, [], 'month', null, true);
  ok(n2.ovInt[0] === 0 && Math.abs(c2.ovInt[0] + 3100 * 0.024 / 12 * 10 / 31) < 1e-9, 'days below zero earn nothing, and cost their interest when charged (the margin of version 2)');
}

// ----- 2. plans with a known verdict, through measure.mjs --offline -----
const cases = [];
const add = (name, state, placements, expect) => cases.push({ name, state, placements, expect });
{
  const s = find(edges(LP), 'moves-test8', 0);
  add('chosen', s, [{ t: 2, k: prod(s, 'p1'), amount: 10000 }], { fail: true, verified: false, chosen: 1, harmed: 0, warning: 0, month: '2027-03', minShort: 8000 });
  add('chosen-beside-pin', find(edges(LP), 'pins', 0), known['pins-breakpin-L0'], { fail: true, verified: false, chosen: 1, harmed: 0, warning: 0, month: '2027-09', short: 1498.71, v1pin: 1 });
  add('pin-harmed', find(attack(LP), 'pinguard-mismatch', 0), known['pinguard-mismatch-L0'], { fail: true, verified: false, chosen: 0, harmed: 1, warning: 0, month: '2027-12' });
  add('pin-warning', find(edges(LP), 'pin-unpayable', 0), [], { fail: false, verified: true, chosen: 0, harmed: 0, warning: 1, month: '2027-06' });
  add('pin-below-zero', find(attack(LP), 'openpin-neg', 0), known['openpin-neg-L0'], { fail: false, verified: true, chosen: 0, harmed: 0, warning: 1, month: '2027-06', v1chosen: 1 });
  add('clean', find(edges(LP), 'pins', 0), [], { fail: false, verified: true, chosen: 0, harmed: 0, warning: 0 });
  add('moves-test8-L0-1.8', find(edges(LP), 'moves-test8', 0), known['moves-test8-L0'], { fail: true, verified: false, harmed: 0, warning: 0, month: '2027-03', short: 9999.92 });
}
const tmp = mkdtempSync(join(tmpdir(), 'day-ledger-selfcheck-')), args = ['--dist', DIST, '--out', join(tmp, 'out'), '--offline', '--report-only'];
mkdirSync(join(tmp, 'plans'));
for (const c of cases) { const f = join(tmp, 'plans', c.name + '.json'); writeFileSync(f, JSON.stringify({ state: c.state, placements: c.placements })); args.push('--plan', f); }
const r = spawnSync(process.execPath, [join(HERE, 'measure.mjs'), ...args], { encoding: 'utf8' });
ok(r.status === 0, 'measure.mjs --offline runs the plans given as files', (r.stderr || r.stdout).slice(-400));
const rows = r.status === 0 ? JSON.parse(readFileSync(join(tmp, 'out', 'summary.json'), 'utf8')).rows : [];
const near = (a, b) => Math.abs(a - b) <= 0.01;
for (const c of cases) {
  const row = rows.find((x) => x.id === c.name), e = c.expect;
  if (!row || row.error) { ok(false, c.name, row ? row.error : 'no result'); continue; }
  const file = JSON.parse(readFileSync(join(tmp, 'out', row.name + '.json'), 'utf8')), g = row.g1, rowsG1 = file.measure.g1.rows.filter((x) => x.inT);
  const hit = e.month ? rowsG1.find((x) => x.month === e.month) : null, problems = [];
  if (e.fail != null && row.verdict.fail !== e.fail) problems.push(`verdict ${row.verdict.fail ? 'FAIL' : 'pass'} [${row.verdict.why.join('; ')}]`);
  if (e.verified != null && row.verified !== e.verified) problems.push(`verify ${row.verified} (${row.verifyErrors.join(',')})`);
  for (const k of ['chosen', 'harmed', 'warning']) if (e[k] != null && g[k].n !== e[k]) problems.push(`${k} ${g[k].n}, expected ${e[k]}`);
  if (e.v1pin != null && g.v1.pin.n !== e.v1pin) problems.push(`version 1 pin cases ${g.v1.pin.n}, expected ${e.v1pin}`);
  if (e.v1chosen != null && g.v1.chosen.n !== e.v1chosen) problems.push(`version 1 chosen ${g.v1.chosen.n}, expected ${e.v1chosen}`);
  if (e.month && !hit) problems.push(`no order date in ${e.month}`);
  if (hit) {
    const kind = e.harmed ? 'harmed' : e.warning ? 'warning' : 'chosen', amount = kind === 'chosen' ? hit.chosenShort : kind === 'harmed' ? hit.pin.excess : hit.pin.short;
    if (hit.verdict !== kind) problems.push(`${e.month}: verdict ${hit.verdict}, expected ${kind}`);
    if (e.short != null && !near(amount, e.short)) problems.push(`${e.month}: short ${amount}, expected ${e.short}`);
    if (e.minShort != null && !(amount >= e.minShort)) problems.push(`${e.month}: short ${amount}, expected at least ${e.minShort}`);
    if (e.order && hit.order !== e.order) problems.push(`order date ${hit.order}, expected ${e.order}`);
    if (e.chosenAmount != null && !near(hit.chosen, e.chosenAmount)) problems.push(`chosen ${hit.chosen}, expected ${e.chosenAmount}`);
    if (e.appPrevEnd != null && !near(hit.appPrevEnd, e.appPrevEnd)) problems.push(`app month-end before ${hit.appPrevEnd}, expected ${e.appPrevEnd}`);
  }
  ok(!problems.length, `${c.name}: ${row.verdict.fail ? 'FAIL' : 'pass'}, verify ${row.verified ? 'ok' : row.verifyErrors.join(',')}, chosen ${g.chosen.n}, harmed ${g.harmed.n}, pin warning ${g.warning.n}${hit ? ` (${hit.month}, order ${hit.order})` : ''}`, problems.join('; '));
  // the reproduction of the page: the ledger by the day ('month')
  ok(row.repro.ok && row.repro.mode === 'month', `${c.name}: the ledger reproduces every month-end of the page (${row.repro.mode})`, `largest difference ${row.repro.max}`);
}
rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} of ${count} checks failed` : `all ${count} checks passed`);
process.exit(failed ? 1 : 0);
