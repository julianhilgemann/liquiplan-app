#!/usr/bin/env node
// The yardstick for the optimiser's monthly model: optimises plans in a built page (the optimiser, not FIFORev), or takes
// plans given as files, and counts each plan by the day (ledger.mjs). Command line, kept stable for other builds:
//
//   node scripts/day-ledger/measure.mjs --dist <dist/index.html> --out <dir>
//        [--set presets|reporter|random|edge|breaker|long|heavy|attack|all] [--leads 0,1,2,3] [--state key=value ...]
//        [--seed N] [--count N] [--ov month|act365|app] [--jobs N] [--only <regex>] [--reporter <file>]
//        [--plan <file> ...] [--offline] [--embedded] [--browser chromium|firefox|webkit] [--report-only]
//   node scripts/day-ledger/measure.mjs --compare <dirA> <dirB> [--out <dir>]
//
// --set        one set or a comma-separated list; default presets (none when --plan is given). presets: g, demo,
//              ruhestand, zinsfalle at each lead of --leads; reporter: a plan file from outside the repository (--reporter <file>) at each
//              lead; random: --count plans from --seed (default 100 from seed 1), each at a lead drawn from --leads; edge:
//              the named edge cases at their own leads (only those in --leads when --leads is given); breaker: --count
//              wider random plans (plans.mjs breakerState) from --seed; long: the same with horizons of 120 to 360 months;
//              heavy: the same with amounts up to a thousandfold, denominations 1 to 1000 and many products;
//              attack: named cases. all = presets, reporter, random, edge.
// --plan       a plan given as a file, judged as it stands (no optimiser run): `<file>` holding { state, placements }
//              (a per-plan output of this script is one), or `<state.json>:<placements.json>` (placements: an array of
//              { t, k, amount }, the chosen deposits; pins come from the state). A file with a state and no placements
//              is optimised like a set's plan. Repeatable. T is the simulator's T* of the plan.
// --offline    no browser: plans given with placements are judged with the built page's LP.core and LP.sim run in Node
//              (offline.mjs); a plan to optimise is an error.
// --state      sets a key on every plan's state before it is optimised or judged (value read as JSON when it parses,
//              else as text; a dotted key sets a nested one, e.g. tax.on=true).
// --ov         the overnight-interest convention of the ledger G1 and the daily balances come from (default month).
//              G2 always uses 'month'; act365 is reported as information. The reproduction of the page uses 'month';
//              'app' is the convention of version 1.8, for judging a build of 1.8 (its reproduction uses 'app').
// --jobs       pages in parallel (default 1). Each has a browser context of its own.
// --embedded   no worker and no HiGHS: the page's main-thread fallback (the embedded solver for every LP and MILP).
// --browser    chromium (default), firefox or webkit.
// Output: <out>/<set>--<id>-L<lead>.json per plan, <out>/summary.json and <out>/summary.md.
// A plan fails when it has a G1 chosen failure or a harmed pin, a G2 failure, could not be
// optimised or judged, or the page's own verify rejects it. Exit code 1 when a plan fails (--report-only: 0).
// --compare lists per plan what moved between two runs (digest, T*, interest up to the common month, deposits, solve
// time, G1, G2, the verdict) and writes compare.md to --out when given; it always exits 0.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadLP, measure } from './ledger.mjs';
import { presets, reporter, random, edges, breaker, attack, planName, REPORTER } from './plans.mjs';

const argv = process.argv.slice(2), opt = { state: [], plan: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--compare') { opt.compare = [argv[++i], argv[++i]]; continue; }
  if (a === '--report-only') { opt.reportOnly = true; continue; }
  if (a === '--embedded') { opt.embedded = true; continue; } // the page's main-thread fallback: the embedded solver for every LP too
  if (a === '--offline') { opt.offline = true; continue; }
  if (a === '--state') { opt.state.push(argv[++i]); continue; }
  if (a === '--plan') { opt.plan.push(argv[++i]); continue; }
  const m = /^--([a-z-]+)(?:=(.*))?$/.exec(a); if (!m) { console.error('unknown argument ' + a); process.exit(2); }
  opt[m[1]] = m[2] != null ? m[2] : argv[++i];
}

const r2 = (x) => Math.round(x * 100) / 100;
const eur = (x) => x == null || !isFinite(x) ? '–' : (Math.round(x * 100) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

if (opt.compare) { compare(opt.compare[0], opt.compare[1], opt.out); process.exit(0); }

if (!opt.dist || !opt.out) { console.error('usage: measure.mjs --dist <dist/index.html> --out <dir> [...] | --compare <dirA> <dirB>'); process.exit(2); }
const DIST = resolve(opt.dist), OUT = resolve(opt.out), OV = opt.ov || 'month';
if (!['month', 'act365', 'app'].includes(OV)) { console.error('--ov month|act365|app'); process.exit(2); }
const leadsGiven = opt.leads != null, LEADS = (opt.leads || '0,1,2,3').split(',').map(Number);
const sets = (opt.set || (opt.plan.length ? '' : 'presets')).split(',').filter(Boolean).flatMap((s) => (s === 'all' ? ['presets', 'reporter', 'random', 'edge'] : [s]));
mkdirSync(OUT, { recursive: true });
const LP = loadLP(DIST), C = LP.core;

// ----- the plans -----
let plans = [];
for (const s of sets) {
  if (s === 'presets') plans.push(...presets(LP, LEADS));
  else if (s === 'reporter') plans.push(...reporter(LEADS, opt.reporter || REPORTER));
  else if (s === 'random') plans.push(...random(LP, { seed: +(opt.seed || 1), count: +(opt.count || 100), leads: LEADS }));
  else if (s === 'edge') plans.push(...edges(LP).filter((p) => !leadsGiven || LEADS.includes(p.lead)));
  else if (s === 'breaker' || s === 'long' || s === 'heavy') plans.push(...breaker(LP, { seed: +(opt.seed || 1), count: +(opt.count || 100), leads: LEADS, long: s === 'long', heavy: s === 'heavy' }));
  else if (s === 'attack') plans.push(...attack(LP).filter((p) => !leadsGiven || LEADS.includes(p.lead)));
  else { console.error('unknown set ' + s); process.exit(2); }
}
for (const spec of opt.plan) plans.push(planFile(spec));
if (opt.only) { const re = new RegExp(opt.only); plans = plans.filter((p) => re.test(planName(p))); }
const setKey = (obj, path, v) => { const ks = path.split('.'); let o = obj; ks.slice(0, -1).forEach((k) => { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }); o[ks.at(-1)] = v; };
const extra = opt.state.map((kv) => { const i = kv.indexOf('='); const k = kv.slice(0, i), s = kv.slice(i + 1); let v; try { v = JSON.parse(s); } catch (e) { v = s; } return [k, v]; });
plans.forEach((p) => { p.state.unlimited = false; extra.forEach(([k, v]) => setKey(p.state, k, v)); });

/* A plan given as a file: { state, placements } (also a per-plan output of this script), a bare state, or
   "<state.json>:<placements.json>". */
function planFile(spec) {
  const [a, b] = spec.split(':'), j = JSON.parse(readFileSync(a, 'utf8'));
  const state = j.state && typeof j.state === 'object' && !j.startDate ? j.state : j;
  let placements = b ? JSON.parse(readFileSync(b, 'utf8')) : Array.isArray(j.placements) ? j.placements : null;
  if (placements && !Array.isArray(placements)) placements = Object.values(placements);
  const id = basename(b || a).replace(/\.json$/, '').replace(/-L\d$/, '').replace(/[^\w.+-]+/g, '_');
  return { set: 'file', id, lead: Math.max(0, Math.min(3, Math.round(+state.lead || 0))), state: JSON.parse(JSON.stringify(state)), placements };
}

// the fingerprint of prepare's output, computed the same way in the page and here: the page's P must be the ledger's
function pFingerprint(P) {
  const pick = { H: P.H, idx0: P.idx0, s0: P.s0, lead: P.lead, denom: P.denom, need: P.need, extraNeed: P.extraNeed, extraIn: P.extraIn, inflow: P.inflow, outflow: P.outflow,
    floor: P.floor, rTG: P.rTG, creditMonths: P.creditMonths || null, tax: P.tax, pins: P.pins, trancheCap: P.trancheCap,
    existing: P.existing.map((x) => [x.id, x.t, x.final, x.finalInterest, x.releaseDate, x.interim]),
    products: P.products.map((p) => [p.id, p.k, p.term, p.conv, p.rate, p.releaseOffsets, p.minU, p.maxU]) };
  const s = JSON.stringify(pick); let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// ----- the page -----
let pw = null;
async function openPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(DIST).href);
  await page.waitForFunction(() => !!(window.LP && LP.app && LP.app.solver), null, { timeout: 60000 });
  await page.evaluate((main) => { if (LP.app.wizard && LP.app.wizard.hide) LP.app.wizard.hide(); if (main) LP.app.solver.toMain('measure --embedded'); if (!LP.app.solver.worker && !LP.app.solver.mainOnly) LP.app.solver.start(); }, !!opt.embedded);
  await page.waitForFunction(() => LP.app.solver.ready, null, { timeout: 90000 }).catch(() => {});
  return { ctx, page, errors };
}
// optimises the plan's state, or (plan.placements given) judges those placements as the page's check does
async function solve(slot, plan) {
  const r = await slot.page.evaluate(async ({ state, given, fp }) => {
    const A = LP.app, fpf = new Function('return ' + fp)();
    const st = A.normalize(JSON.parse(JSON.stringify(state)));
    const t0 = performance.now();
    let out;
    if (given) {
      const P = LP.core.prepare(st), pl = given.filter((p) => !p.pinned).map((p) => ({ t: p.t, k: p.k, amount: p.amount }));
      const res = { placements: pl, T: LP.sim.run(P, LP.sim.withPins(P, pl)).Tstar, integer: true, solver: 'given' }, ver = LP.sim.verify(P, res);
      out = { P, res, ver, sim: ver.sim };
    } else out = await A.solveState(st, null, 1, null, false);
    const ms = performance.now() - t0, { P, res, sim, ver } = out;
    const s = JSON.stringify(res.placements); let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    let audit = null; try { audit = LP.moves.audit(P, sim, LP.moves.derive(P, sim, LP.moves.routes(st))).map((a) => ({ code: a.code, t: a.t, amount: a.amount, late: a.late, order: a.order })); } catch (e) { audit = { error: String(e.message) }; }
    return { state: st, solver: res.solver, demoted: A.solver.info.demoted.slice(), ms, T: res.T, Tstar: sim.Tstar, wealth: res.wealth, placements: res.placements, digest: h.toString(16).padStart(8, '0'),
      verified: ver.ok, verifyErrors: ver.errors.map((e) => ({ code: e.code, rule: e.rule, month: e.month, gap: e.gap })), verifyWarnings: (ver.warnings || []).map((w) => ({ code: w.code, month: w.month, missing: w.missing })),
      stages: res.stages, notes: res.notes, pins: P.pins,
      interestToT: sim.interestToT, s: Array.from(sim.s), intTG: Array.from(sim.intTG), intFG: Array.from(sim.intFG), ok: sim.ok.slice(), tax: Array.from(sim.tax),
      orderGap: Array.from(sim.orderGap || []), tranches: sim.tranches.map((x) => ({ kind: x.kind, start: x.start, k: x.k, amount: x.amount, due: x.due, pinned: !!x.pinned })), fp: fpf(P), audit };
  }, { state: plan.state, given: plan.placements || null, fp: pFingerprint.toString() });
  r.pageErrors = slot.errors.splice(0);
  return r;
}

// ----- one plan: the verdict -----
function verdict(r) {
  if (r.error) return { fail: true, why: ['no plan: ' + r.error] };
  const why = [];
  if (!r.verified) why.push('verify rejects (' + r.verifyErrors.join(', ') + ')');
  if (r.g1.chosen.n) why.push(`G1 chosen ${r.g1.chosen.n}`);
  if (r.g1.harmed.n) why.push(`G1 pin harmed ${r.g1.harmed.n}`);
  if (r.g2.fail) why.push('G2');
  return { fail: why.length > 0, why };
}
function summarise(plan, app, m, err) {
  const row = { name: planName(plan), set: plan.set, id: plan.id, lead: plan.lead, given: !!plan.placements };
  if (err) return Object.assign(row, { error: err, verdict: verdict({ error: err }) });
  Object.assign(row, {
    solver: app.solver, demoted: app.demoted.length, ms: Math.round(app.ms), digest: app.digest, T: app.T, Tstar: app.Tstar, H: m.H, n: app.placements.length, pins: app.pins.length,
    verified: app.verified, verifyErrors: app.verifyErrors.map((e) => e.code + (e.rule ? ':' + e.rule : '')), verifyWarnings: (app.verifyWarnings || []).map((w) => w.code),
    fpSame: app.fp == null || app.fp === pFingerprint(C.prepare(JSON.parse(JSON.stringify(app.state)))),
    interestToT: r2(app.interestToT), appCum: m.cum.app, ledgerCum: m.cum.ledger,
    repro: { mode: m.repro.mode, ok: m.repro.ok, max: r2(m.repro.maxDiffOwn), count: m.repro.count, first: m.repro.first },
    checks: { flows: m.checks.flows.length, net: m.checks.net.length, release: m.checks.release.length, holdings: m.checks.holdings.length, payoutMonth: m.checks.payoutMonth.length },
    g1: { version: 2, ov: m.g1.ov, months: m.g1.months, chosen: m.g1.chosen, harmed: m.g1.harmed, warning: m.g1.warning, v1: m.g1.v1, aboveBuffer: m.g1.aboveBuffer, negDays: m.g1.negDays,
      minBalance: m.g1.minBalance, minDate: m.g1.minDate, lowBelowZero: m.g1.lowBelowZero, beyondT: m.g1.beyondT },
    g2: { appIntToT: m.g2.appIntToT, ledgerIntToT: m.g2.ledgerIntToT, diff: m.g2.diff, act365IntToT: m.g2.act365IntToT, diff365: m.g2.diff365, maxDInt: m.g2.maxDInt, maxDS: m.g2.maxDS, intFailMonths: m.g2.intFailMonths, unsafe: m.g2.unsafe, worstUnsafe: m.g2.worstUnsafe, fail: m.g2.fail },
    audit: Array.isArray(app.audit) ? [...new Set(app.audit.map((a) => a.code))] : app.audit
  });
  row.verdict = verdict(row);
  return row;
}
function line(name, r) {
  if (r.error) return `  ${name}: ERROR ${r.error}`;
  const g = r.g1, v = r.verdict;
  return `  ${name}: ${v.fail ? 'FAIL' : 'pass'} T* ${r.Tstar} n ${r.n} ${(r.ms / 1000).toFixed(1)} s ${r.digest}${r.verified ? '' : ' VERIFY ' + r.verifyErrors.join(',')}${r.verifyWarnings.length ? ' warn ' + r.verifyWarnings.join(',') : ''}`
    + ` | G1 chosen ${g.chosen.n}/${eur(g.chosen.sum)} harmed ${g.harmed.n}/${eur(g.harmed.sum)} pin warning ${g.warning.n}/${eur(g.warning.sum)} (v1 chosen ${g.v1.chosen.n} pin ${g.v1.pin.n})`
    + ` | G2 ${eur(r.g2.appIntToT)}/${eur(r.g2.ledgerIntToT)} unsafe ${r.g2.unsafe}${r.repro.ok ? '' : ` | repro(${r.repro.mode}) NO ${r.repro.max}`}${r.solver !== 'HiGHS' && r.solver !== 'given' ? ' SOLVER ' + r.solver : ''}`;
}

async function main() {
  const t0 = Date.now(), jobs = Math.max(1, +(opt.jobs || 1)), rows = new Array(plans.length);
  console.log(`${plans.length} plans, ${opt.offline ? 'offline' : jobs + ' page(s)'}, dist ${DIST}, ledger ${OV}${extra.length ? ', state ' + opt.state.join(' ') : ''}`);
  const record = (i, plan, app, m, err) => {
    const name = planName(plan);
    rows[i] = summarise(plan, app, m, err);
    const file = { name, set: plan.set, id: plan.id, lead: plan.lead, dist: DIST, ov: OV, stateKeys: Object.fromEntries(extra), error: err, row: rows[i] };
    if (app) Object.assign(file, { state: app.state, placements: app.placements, digest: app.digest, solver: app.solver, demoted: app.demoted, ms: app.ms, pageErrors: app.pageErrors,
      app: { T: app.T, Tstar: app.Tstar, wealth: app.wealth, interestToT: app.interestToT, verified: app.verified, verifyErrors: app.verifyErrors, verifyWarnings: app.verifyWarnings, stages: app.stages, notes: app.notes, audit: app.audit,
        s: app.s, intTG: app.intTG, intFG: app.intFG, ok: app.ok, tax: app.tax, orderGap: app.orderGap, tranches: app.tranches } });
    if (m) file.measure = m;
    writeFileSync(join(OUT, name + '.json'), JSON.stringify(file));
    console.log(line(name, rows[i]));
  };
  if (opt.offline) {
    const { loadApp, judgePlan } = await import('./offline.mjs'), LPA = loadApp(DIST);
    plans.forEach((plan, i) => {
      let app = null, m = null, err = null;
      try {
        if (!plan.placements) throw Error('--offline judges given plans only; this one needs the optimiser');
        app = judgePlan(LPA, plan.state, plan.placements); delete app.P; app.fp = null;
        m = measure(C, app.state, app, { ov: OV });
      } catch (e) { err = String(e && e.message || e).split('\n')[0]; }
      record(i, plan, app, m, err);
    });
  } else {
    pw = createRequire(import.meta.url)(execSync('npm root -g', { encoding: 'utf8' }).trim() + '/playwright');
    const browser = await pw[opt.browser || 'chromium'].launch();
    let next = 0;
    async function worker() {
      let slot = await openPage(browser);
      while (next < plans.length) {
        const i = next++, plan = plans[i];
        let app = null, m = null, err = null;
        try {
          app = await solve(slot, plan);
          m = measure(C, app.state, app, { ov: OV });
        } catch (e) {
          err = String(e && e.message || e).split('\n')[0];
          try { await slot.ctx.close(); } catch (e2) { /* gone */ }
          slot = await openPage(browser);
        }
        record(i, plan, app, m, err);
      }
      await slot.ctx.close();
    }
    await Promise.all(Array.from({ length: Math.min(jobs, plans.length) }, worker));
    await browser.close();
  }
  const summary = { dist: DIST, ov: OV, sets, plans: opt.plan, leads: LEADS, state: Object.fromEntries(extra), seed: +(opt.seed || 1), count: +(opt.count || 100), jobs, offline: !!opt.offline, seconds: Math.round((Date.now() - t0) / 1000), rows };
  summary.totals = totals(rows);
  writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
  writeFileSync(join(OUT, 'summary.md'), markdown(summary));
  console.log(`\n${join(OUT, 'summary.md')} (${summary.seconds} s)`);
  const bad = rows.filter((r) => r.verdict.fail);
  console.log(`${bad.length} of ${rows.length} plans fail the yardstick (G1 chosen or harmed pin, G2, rejected by the page's verify, or no plan)${bad.length ? ': ' + bad.map((r) => `${r.name} [${r.verdict.why.join('; ')}]`).join(', ') : ''}`);
  process.exit(bad.length && !opt.reportOnly ? 1 : 0);
}

function totals(rows) {
  const by = {};
  for (const r of rows) {
    const t = by[r.set] = by[r.set] || { plans: 0, fail: 0, errors: 0, notHiGHS: 0, notVerified: 0, reproFail: 0, reproMode: null, checkDiffs: 0, fpDiff: 0,
      g1: { plans: 0, chosen: 0, chosen1: 0, sum: 0, worst: null, harmedPlans: 0, harmed: 0, harmedSum: 0, harmedWorst: null, warnPlans: 0, warn: 0, warnSum: 0,
        v1chosen: 0, v1pin: 0, aboveBuffer: 0, negDaysPlans: 0, negDays: 0 },
      g2: { app: 0, ledger: 0, act365: 0, plansUnsafe: 0, unsafe: 0, intFailPlans: 0, maxDInt: 0, worstUnsafe: null }, ms: 0, deposits: 0 };
    t.plans++;
    if (r.verdict.fail) t.fail++;
    if (r.error) { t.errors++; continue; }
    if ((r.solver !== 'HiGHS' && r.solver !== 'given') || r.demoted) t.notHiGHS++;
    if (!r.verified) t.notVerified++;
    if (!r.repro.ok) t.reproFail++;
    t.reproMode = t.reproMode && t.reproMode !== r.repro.mode ? 'mixed' : r.repro.mode;
    if (!r.fpSame) t.fpDiff++;
    if (Object.values(r.checks).some((n) => n > 0)) t.checkDiffs++;
    t.ms += r.ms; t.deposits += r.n;
    const g = t.g1;
    if (r.g1.chosen.n) { g.plans++; g.chosen += r.g1.chosen.n; g.chosen1 += r.g1.chosen.n1 || 0; g.sum += r.g1.chosen.sum; const w = r.g1.chosen.worst; if (w && (!g.worst || w.chosenShort > g.worst.amount)) g.worst = { plan: r.name, month: w.month, order: w.order, amount: w.chosenShort }; }
    if (r.g1.harmed.n) { g.harmedPlans++; g.harmed += r.g1.harmed.n; g.harmedSum += r.g1.harmed.sum; const w = r.g1.harmed.worst; if (w && (!g.harmedWorst || w.pin.excess > g.harmedWorst.amount)) g.harmedWorst = { plan: r.name, month: w.month, order: w.order, amount: w.pin.excess }; }
    if (r.g1.warning.n) { g.warnPlans++; g.warn += r.g1.warning.n; g.warnSum += r.g1.warning.sum; }
    g.v1chosen += r.g1.v1.chosen.n; g.v1pin += r.g1.v1.pin.n;
    g.aboveBuffer += r.g1.aboveBuffer.n; if (r.g1.negDays) { g.negDaysPlans++; g.negDays += r.g1.negDays; }
    const h = t.g2;
    h.app += r.g2.appIntToT; h.ledger += r.g2.ledgerIntToT; h.act365 += r.g2.act365IntToT; h.maxDInt = Math.max(h.maxDInt, r.g2.maxDInt);
    if (r.g2.unsafe) { h.plansUnsafe++; h.unsafe += r.g2.unsafe; const w = r.g2.worstUnsafe; if (w && (!h.worstUnsafe || w.floor - w.avail > h.worstUnsafe.amount)) h.worstUnsafe = { plan: r.name, month: w.month, amount: r2(w.floor - w.avail) }; }
    if (r.g2.intFailMonths) h.intFailPlans++;
  }
  for (const t of Object.values(by)) { t.g1.sum = r2(t.g1.sum); t.g1.harmedSum = r2(t.g1.harmedSum); t.g1.warnSum = r2(t.g1.warnSum); t.g2.app = r2(t.g2.app); t.g2.ledger = r2(t.g2.ledger); t.g2.act365 = r2(t.g2.act365); t.seconds = Math.round(t.ms / 1000); }
  return by;
}

function markdown(S) {
  const L = [];
  L.push(`# Day ledger: ${S.rows.length} plans`, '', `Build: \`${S.dist}\`  `, `Ledger for G1: \`${S.ov}\`; G2 with \`month\`. State keys: ${Object.keys(S.state).length ? '`' + JSON.stringify(S.state) + '`' : 'none'}. ${S.offline ? 'Offline' : S.jobs + ' page(s)'}, ${S.seconds} s.`, '');
  L.push('Verdict: a plan fails on a G1 chosen failure or a harmed pin, a G2 failure, a plan the page\'s verify rejects, or no plan. G1 order test, version 2: per order date up to T*, the end-of-day balance before the month\'s deposits. "chosen n/sum/worst": months whose chosen deposits exceed max(0, balance − pins) (in brackets: how many by more than 1 €). "harmed": pins left shorter than with the pins alone, beyond the margin. "pin warn": pins short, not harmed (information). "v1": version 1\'s chosen / pin cases (information). "buf": order dates short above the buffer of the month before. "neg": days below zero up to T*. G2: overnight interest up to T*, app / ledger (`month`) / act365; "max d": the largest difference of one month; "unsafe": months the app calls safe whose ledger month-end less the payouts the lead holds back misses the buffer. "repro": the ledger reproduces every month-end of the page (`month` convention: interest by the day as the page counts it); shown only where it does not.', '');
  L.push('| plan | verdict | T* | dep | s | digest | verify | G1 chosen n / sum / worst | harmed n / sum | pin warn n / sum | v1 chosen / pin | buf | neg | G2 app / ledger / act365 | max d | unsafe | checks |');
  L.push('|---|---|---:|---:|---:|---|---|---|---|---|---|---:|---:|---|---:|---:|---|');
  for (const r of S.rows) {
    if (r.error) { L.push(`| ${r.name} | FAIL | error: ${r.error.replace(/\|/g, '/')} ||||||||||||||`); continue; }
    const g = r.g1, ch = g.chosen, hm = g.harmed, wn = g.warning;
    const ck = Object.entries(r.checks).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).concat(r.fpSame ? [] : ['P differs']).concat(r.repro.ok ? [] : [`repro(${r.repro.mode}) ${r.repro.max}`])
      .concat((r.solver !== 'HiGHS' && r.solver !== 'given') || r.demoted ? [`solver ${r.solver}${r.demoted ? ' demoted' : ''}`] : []).join(', ');
    L.push(`| ${r.name} | ${r.verdict.fail ? 'FAIL' : 'pass'} | ${r.Tstar} | ${r.n} | ${(r.ms / 1000).toFixed(1)} | ${r.digest} | ${r.verified ? 'ok' : r.verifyErrors.join(' ')}${r.verifyWarnings.length ? ' (' + r.verifyWarnings.join(' ') + ')' : ''} | ${ch.n ? `${ch.n}${ch.n1 !== ch.n ? ` (${ch.n1} > 1 €)` : ''} / ${eur(ch.sum)} / ${eur(ch.worst.chosenShort)} (${ch.worst.month})` : '0'} | ${hm.n ? `${hm.n} / ${eur(hm.sum)} (${hm.worst.month})` : '0'} | ${wn.n ? `${wn.n} / ${eur(wn.sum)}` : '0'} | ${g.v1.chosen.n} / ${g.v1.pin.n} | ${g.aboveBuffer.n} | ${g.negDays} | ${eur(r.g2.appIntToT)} / ${eur(r.g2.ledgerIntToT)} / ${eur(r.g2.act365IntToT)} | ${eur(r.g2.maxDInt)} | ${r.g2.unsafe} | ${ck} |`);
  }
  L.push('', '## Totals per set', '');
  L.push('| set | plans | fail | errors | not verified | G1 chosen: plans / months (>1 €), sum, worst | harmed pins: plans / months, sum, worst | pin warnings: plans / months, sum | v1 chosen / pin months | above buffer | plans with negative days (days) | G2 interest app / ledger / act365 | months called safe that are not (plans) | worst unsafe | plans with a month > 1 ct | repro fails | check diffs | solve s |');
  L.push('|---|---:|---:|---:|---:|---|---|---|---|---:|---|---|---|---|---:|---|---:|---:|');
  for (const [set, t] of Object.entries(S.totals)) {
    const w = t.g1.worst, hw = t.g1.harmedWorst, u = t.g2.worstUnsafe;
    L.push(`| ${set} | ${t.plans} | ${t.fail} | ${t.errors} | ${t.notVerified} | ${t.g1.plans} / ${t.g1.chosen} (${t.g1.chosen1}), ${eur(t.g1.sum)}${w ? `, worst ${eur(w.amount)} (${w.plan} ${w.month}, order ${w.order})` : ''} | ${t.g1.harmedPlans} / ${t.g1.harmed}, ${eur(t.g1.harmedSum)}${hw ? `, worst ${eur(hw.amount)} (${hw.plan} ${hw.month})` : ''} | ${t.g1.warnPlans} / ${t.g1.warn}, ${eur(t.g1.warnSum)} | ${t.g1.v1chosen} / ${t.g1.v1pin} | ${t.g1.aboveBuffer} | ${t.g1.negDaysPlans} (${t.g1.negDays}) | ${eur(t.g2.app)} / ${eur(t.g2.ledger)} / ${eur(t.g2.act365)} | ${t.g2.unsafe} (${t.g2.plansUnsafe}) | ${u ? `${eur(u.amount)} (${u.plan} ${u.month})` : '–'} | ${t.g2.intFailPlans} | ${t.reproFail} (${t.reproMode || '–'}) | ${t.checkDiffs}${t.fpDiff ? `, P ${t.fpDiff}` : ''} | ${t.seconds} |`);
  }
  return L.join('\n') + '\n';
}

// one plan's G1 figures for a comparison, from a summary of this version or of version 1 (before the order test v2)
function g1Of(r) {
  const g = r.g1;
  if (g.version === 2) return { chosen: `${g.chosen.n}/${eur(g.chosen.sum)}`, pin: `${g.harmed.n}h ${g.warning.n}w` };
  return { chosen: `v1 ${g.chosen.n}/${eur(g.chosen.sum)}`, pin: `v1 ${g.pin.n}` };
}
function failOf(r) { return r.verdict ? r.verdict.fail : !!(r.error || r.g1.chosen.n > 0 || r.g2.fail); }

function compare(dirA, dirB, out) {
  const read = (d) => JSON.parse(readFileSync(join(d, 'summary.json'), 'utf8'));
  const A = read(dirA), B = read(dirB), byB = new Map(B.rows.map((r) => [r.name, r]));
  const run = (S) => `ledger ${S.ov}, state ${Object.keys(S.state || {}).length ? JSON.stringify(S.state) : 'none'}, ${S.dist}`;
  const L = [`# ${dirA} → ${dirB}`, '', `A: ${run(A)}  `, `B: ${run(B)}`, '', 'Per plan: verdict, digest, T*, interest up to the common month X = min(T*A, T*B) by the app (and by the ledger), new deposits, solve time, G1 chosen months / sum, G1 pins (h: harmed, w: warning; v1: version 1\'s pin cases), G2 overnight interest app − ledger up to T*, unsafe months.', '',
    '| plan | verdict | digest | T* | X | interest app A → B | ledger A → B | dep | s | G1 chosen | G1 pin | G2 app−ledger | unsafe |', '|---|---|---|---|---:|---|---|---|---|---|---|---|---|'];
  let same = 0, moved = 0, onlyA = 0;
  const arrow = (a, b, f = (x) => x) => (a === b ? `${f(a)}` : `${f(a)} → ${f(b)}`);
  for (const a of A.rows) {
    const b = byB.get(a.name);
    if (!b) { onlyA++; continue; }
    const vd = arrow(failOf(a) ? 'FAIL' : 'pass', failOf(b) ? 'FAIL' : 'pass');
    if (a.error || b.error) { L.push(`| ${a.name} | ${vd} | ${a.error ? 'A: ' + a.error : ''} ${b.error ? 'B: ' + b.error : ''} |||||||||||`); continue; }
    const X = Math.min(a.Tstar, b.Tstar), at = (arr) => (X >= 0 ? arr[X] : 0), ga = g1Of(a), gb = g1Of(b);
    if (a.digest === b.digest) same++; else moved++;
    L.push(`| ${a.name} | ${vd} | ${a.digest === b.digest ? 'same' : `${a.digest} → ${b.digest}`} | ${arrow(a.Tstar, b.Tstar)} | ${X} | ${arrow(at(a.appCum), at(b.appCum), eur)} | ${arrow(at(a.ledgerCum), at(b.ledgerCum), eur)} | ${arrow(a.n, b.n)} | ${(a.ms / 1000).toFixed(1)} → ${(b.ms / 1000).toFixed(1)} | ${arrow(ga.chosen, gb.chosen)} | ${arrow(ga.pin, gb.pin)} | ${arrow(eur(a.g2.diff), eur(b.g2.diff))} | ${arrow(a.g2.unsafe, b.g2.unsafe)} |`);
  }
  const onlyB = B.rows.filter((b) => !A.rows.some((a) => a.name === b.name)).map((b) => b.name);
  L.push('', `${same} plans the same, ${moved} moved; ${onlyA} only in A, ${onlyB.length} only in B${onlyB.length ? ': ' + onlyB.join(', ') : ''}.`);
  const text = L.join('\n') + '\n';
  console.log(text);
  if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'compare.md'), text); }
}

main().catch((e) => { console.error(e); process.exit(2); });
