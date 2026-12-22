// A day-by-day ledger of an optimiser plan: the yardstick for the two gaps in the optimiser's monthly model.
//
//   import { loadLP, measure } from './ledger.mjs'
//   const LP = loadLP('dist/index.html');               // LP.core (and LP.presets) of the build under test
//   const m = measure(LP.core, state, app, { ov: 'month' });
//
// Independent of the code under test: it takes from the app only LP.core's calendar (placementDates, settlementDate,
// nextBusinessDay, daysInMonth, ...), prepare's plain monthly inputs (P.need, P.extraNeed, P.extraIn, P.rTG, P.floor,
// P.existing, P.products without `release`, P.pins, P.tax, P.creditMonths, P.s0, P.start, P.months) and the raw state.
// It rebuilds every date and every flow itself and never reads P.flows, P.products[].release, LP.sim, LP.model or LP.moves;
// P.flows and P.products[].release are only compared with its own (checks.flows, checks.release). `app` holds the page's
// figures of the plan (see measure.mjs: placements, sim.s, sim.intTG, sim.ok, sim.Tstar, the tranches' months) and is
// used only to compare with.
//
// Conventions (fixed for every worker of the run, see the brief):
// - one pool of liquid money; every flow is on the account from the end of its day; balances are end-of-day balances;
//   the ledger starts on P.start with P.s0 and ends on the last day of plan month H-1;
// - fixed flows: need and extra need of a month on the 1st; extra income on the last day; a stream on the day of the
//   month of its start date (a 31st: the last day of a shorter month), without a start date an income on the last day
//   and an expense on the 1st; a one-off on its date, before the start date on the start date;
// - a new deposit (chosen or pinned) of plan month t is ordered on placementDates(P, t).order, leaves on .value, its final
//   payout is back on settlementDate(due), due = `term` months after the value date (same day, clamped to the month's
//   length) on the next business day; an annual product pays its yearly interest on the value date's day 12, 24, ...
//   months on; compound and quarterly products capitalise on those anniversaries (taxable, no cash). Amounts as the app's
//   unitFlows / sim.run (r*L/12 etc., computed in sim.run's order of operations so that 'app' matches to the bit);
// - an existing holding pays P.existing[].final on its release date (settlementDate of its maturity, before the start
//   date on the start date), its annual coupons on the anniversaries of its opening date (from the start date on);
// - overnight interest:
//     'month'  accrues each day on the positive end-of-day balance at rTG[t] / 12 / (days of that calendar month);
//     'act365' accrues each day at rTG[t] / 365;
//     'app'    the convention of version 1.8 of the app: on the 1st of plan month t, rTG[t] / 12 on the app's closing
//              balance of month t-1 (P.s0 for t = 0), no accrual by the day (for judging a build of 1.8);
//   credited on the last day of the month (with P.creditMonths: of a credit month only; until then it is held and earns
//   nothing). Days before the 1st of plan month 0 earn at rTG[0], belong to plan month 0 and are credited at the end of
//   their calendar month (with a credit schedule: held until the first credit month);
// - tax (when on): on interest realised (overnight interest credited, coupons, capitalisations, final interest) in the
//   year of the plan month it belongs to, above the allowance, debited on 31 December of a plan month;
// - within a day: the day's flows; then the day's interest accrues on the resulting balance (if positive); then, on the
//   last day of a month, the credit; then, on 31 December, the tax.
//
// G1, the order test: per month with new deposits up to T*, on the order date's
// end-of-day balance (before the month's own deposits): a chosen failure when the chosen deposits exceed
// max(0, balance - pins); a harmed pin when the pins' shortfall exceeds their shortfall with the pins alone by more than
// the margin (pins-alone balance counted this ledger's way less the same with days below zero charged); otherwise a pin
// short is a warning. G2, the interest test: the 'month' ledger against the page's overnight interest and month-ends.
// The reproduction: the 'month' ledger must give every month-end and every month's overnight interest of the page (the
// app counts by the day); with opts.ov 'app' (a build of 1.8) the 'app' ledger must give them.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export const CENT = 0.005;

// LP.core and LP.presets of a built page (its src-core and src-presets blocks), or of a core.js file
export function loadLP(file) {
  const text = readFileSync(file, 'utf8'), ctx = vm.createContext({});
  if (/\.html?$/.test(file)) {
    for (const id of ['src-core', 'src-presets']) {
      const m = text.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</' + 'script>'));
      if (!m) throw Error(`no <script id="${id}"> in ${file}`);
      vm.runInContext(m[1], ctx, { filename: id + '.js' });
    }
  } else vm.runInContext(text, ctx, { filename: file });
  return ctx.LP;
}

const num = (v, d = 0) => { v = +v; return isFinite(v) ? v : d; };
const clone = (x) => JSON.parse(JSON.stringify(x));
export const dnum = (d) => Date.UTC(d.y, d.m - 1, d.d) / 864e5;
export const fromNum = (n) => { const t = new Date(n * 864e5); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
const pad = (n) => (n < 10 ? '0' : '') + n;
export const iso = (d) => d.y + '-' + pad(d.m) + '-' + pad(d.d);
const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };
const ymIdx = (y, m) => y * 12 + m - 1;
const ymOf = (i) => ({ y: Math.floor(i / 12), m: (i % 12 + 12) % 12 + 1 });
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const monthAdd = (d, n) => { const y = ymOf(ymIdx(d.y, d.m) + n); return { y: y.y, m: y.m, d: Math.min(d.d, dim(y.y, y.m)) }; };
const powi = (b, n) => { let r = 1; for (let i = 0; i < n; i++) r *= b; return r; };
const r2 = (x) => Math.round(x * 100) / 100;

/* The plan's inputs as the ledger needs them. */
export function setup(C, state) {
  const st = clone(state);
  C.syncBanks(st);
  const P = C.prepare(st);
  const bankById = Object.create(null); (st.banks || []).forEach((b) => { if (b) bankById[b.id] = b; });
  const prodById = Object.create(null); (st.products || []).forEach((p) => { if (p) prodById[p.id] = p; });
  const homeId = C.homeBankId(st);
  const startN = dnum(P.start), last = P.months[P.H - 1], endN = dnum({ y: last.y, m: last.m, d: dim(last.y, last.m) });
  const planMonth = (d) => ymIdx(d.y, d.m) - P.idx0; // -1 for the days before plan month 0
  return { C, st, P, bankById, prodById, homeId, startN, endN, planMonth };
}

/* The fixed flows, rebuilt from the conventions: [{ t, date, amount, kind }] */
export function fixedFlows(S) {
  const { st, P } = S, out = [];
  const day = (t, d) => { const m = P.months[t]; return { y: m.y, m: m.m, d: Math.min(d, dim(m.y, m.m)) }; };
  const undatedIncome = (t) => day(t, 31);
  for (let t = 0; t < P.H; t++) {
    if (P.need[t]) out.push({ t, date: day(t, 1), amount: -P.need[t], kind: 'need' });
    if (P.extraNeed[t]) out.push({ t, date: day(t, 1), amount: -P.extraNeed[t], kind: 'extra' });
    if (P.extraIn[t]) out.push({ t, date: undatedIncome(t), amount: P.extraIn[t], kind: 'extra' });
  }
  (st.streams || []).forEach((s) => {
    const amt = num(s.amount); if (!amt) return;
    const per = s.freq === 'q' ? 3 : s.freq === 'y' ? 12 : 1, sd = parse(s.start), ed = parse(s.end);
    const sIdx = sd ? ymIdx(sd.y, sd.m) - P.idx0 : 0, eIdx = ed ? ymIdx(ed.y, ed.m) - P.idx0 : Infinity, base = Math.max(sIdx, 0);
    for (let t = Math.max(0, sIdx); t < P.H && t <= eIdx; t++) {
      if (((t - sIdx) % per + per) % per !== 0) continue;
      const v = amt * powi(1 + num(s.idx) / 100, Math.floor((t - base) / 12));
      out.push({ t, date: sd ? day(t, sd.d) : v >= 0 ? undatedIncome(t) : day(t, 1), amount: v, kind: 'stream' });
    }
  });
  (st.oneoffs || []).forEach((o) => {
    const d = parse(o.date), amt = num(o.amount); if (!d || !amt) return;
    let t = ymIdx(d.y, d.m) - P.idx0; if (t < 0) t = 0; if (t >= P.H) return;
    out.push({ t, date: dnum(d) < S.startN ? P.start : d, amount: amt, kind: 'oneoff' });
  });
  return out;
}

/* The holdings: final payout on the release date, annual coupons on the anniversaries of the opening date. */
export function holdings(S) {
  const { C, st, P } = S, out = [], diffs = [];
  P.existing.forEach((x) => {
    const sx = (st.existing || []).find((e) => e.id === x.id), mat = parse(sx.maturity);
    const rel = C.settlementDate(mat, sx.bankId, num(sx.procDays), S.bankById, S.homeId);
    if (iso(rel) !== iso(x.releaseDate)) diffs.push({ id: x.id, what: 'release date', ledger: iso(rel), P: iso(x.releaseDate) });
    const date = dnum(rel) < S.startN ? P.start : rel;
    out.push({ kind: 'holding', id: x.id, date, amount: x.final, interest: x.finalInterest, payout: true, appMonth: x.t });
    const coupons = [];
    if (sx.startDate && sx.conv === 'annual') {
      const opened = parse(sx.startDate);
      for (let k = 12; dnum(monthAdd(opened, k)) < dnum(mat); k += 12) {
        const a = monthAdd(opened, k); if (dnum(a) < S.startN) continue;
        const c = Math.round(num(sx.amount) * num(sx.rate)) / 100;
        coupons.push(c); out.push({ kind: 'coupon', id: x.id, date: a, amount: c, interest: c });
      }
    }
    const pc = (x.interim || []).map((c) => c.amount);
    if (JSON.stringify(pc) !== JSON.stringify(coupons)) diffs.push({ id: x.id, what: 'coupons', ledger: coupons, P: pc });
  });
  return { flows: out, diffs };
}

/* A new deposit of plan month t: its dates and cash flows. */
export function deposit(S, p) {
  const { C, P } = S, pr = P.products[p.k], sp = S.prodById[pr.id], L = pr.term, r = pr.rate[p.t], A = p.amount;
  const pd = C.placementDates(P, p.t), dm = ymOf(P.idx0 + p.t + L);
  const due = C.nextBusinessDay({ y: dm.y, m: dm.m, d: Math.min(pd.value.d, dim(dm.y, dm.m)) });
  const rel = C.settlementDate(due, sp.bankId, num(sp.procDays), S.bankById, S.homeId);
  const flows = [{ date: pd.value, amount: -A, interest: 0, kind: 'value' }];
  const period = pr.conv === 'quarterly' ? 3 : 12;
  let principal = A, fin;
  if (pr.conv !== 'simple') {
    for (let age = period; age < L; age += period) {
      const ia = pr.conv === 'quarterly' ? principal * r / 4 : principal * r;
      if (pr.conv === 'annual') flows.push({ date: monthAdd(pd.value, age), amount: ia, interest: ia, kind: 'coupon' });
      else { principal += ia; flows.push({ date: monthAdd(pd.value, age), amount: 0, interest: ia, kind: 'capitalised' }); }
    }
    const stub = L - period * Math.floor((L - 1) / period);
    fin = principal * r * stub / 12;
  } else fin = A * r * L / 12;
  flows.push({ date: rel, amount: principal + fin, interest: fin, kind: 'payout', payout: true });
  return { t: p.t, k: p.k, amount: A, pinned: !!p.pinned, rate: r, term: L, conv: pr.conv, bank: pr.bank, order: pd.order, value: pd.value, due, release: rel, flows };
}

/* Day by day: end-of-day balances, month-end balances, overnight interest per plan month. `ov`: 'month', 'act365' or
   'app'; `appS`: the app's month-end balances (needed for 'app' only). `charge`: days below zero accrue negative
   interest at the same rate (the model's way, for the margin of the order test), instead of earning nothing. */
export function run(S, deposits, fixed, held, ov, appS, charge) {
  const { P, startN, endN } = S, H = P.H, n = endN - startN + 1;
  const book = new Map(), add = (date, amount, interest, payout) => {
    let i = dnum(date) - startN; if (i < 0) i = 0; if (i >= n) return;
    const e = book.get(i) || { a: 0, i: 0, pay: 0 }; e.a += amount; e.i += interest || 0; if (payout) e.pay += amount; book.set(i, e);
  };
  fixed.forEach((f) => add(f.date, f.amount, 0));
  held.forEach((f) => add(f.date, f.amount, f.interest, f.payout));
  deposits.forEach((d) => d.flows.forEach((f) => add(f.date, f.amount, f.interest, f.payout)));
  const bal = new Float64Array(n), mEnd = new Float64Array(H).fill(NaN), ovInt = new Float64Array(H), accrued = new Float64Array(H);
  const depInt = new Float64Array(H), tax = new Float64Array(H), payouts = new Float64Array(H);
  let b = P.s0, acc = 0, heldInt = 0, taxable = 0;
  for (let i = 0; i < n; i++) {
    const d = fromNum(startN + i), pm = S.planMonth(d), t = Math.max(0, pm), D = dim(d.y, d.m), lastDay = d.d === D;
    if (ov === 'app' && d.d === 1 && pm >= 0) {
      const base = pm === 0 ? P.s0 : appS ? appS[pm - 1] : mEnd[pm - 1];
      let it = (charge ? base : Math.max(0, base)) * P.rTG[pm] / 12;
      if (P.creditMonths) { heldInt += it; it = P.creditMonths[pm] ? heldInt : 0; if (P.creditMonths[pm]) heldInt = 0; }
      b += it; ovInt[pm] += it; accrued[pm] += it; taxable += it;
    }
    const e = book.get(i);
    if (e) { b += e.a; depInt[t] += e.i; taxable += e.i; payouts[t] += e.pay; }
    if (ov !== 'app') {
      const rate = P.rTG[t], a = (charge ? b : Math.max(0, b)) * (ov === 'act365' ? rate / 365 : rate / 12 / D);
      acc += a; accrued[t] += a;
      if (lastDay) {
        const credit = !P.creditMonths || (pm >= 0 && P.creditMonths[pm]);
        if (credit) { b += acc; ovInt[t] += acc; taxable += acc; acc = 0; }
      }
    }
    if (lastDay && d.m === 12 && pm >= 0) {
      if (P.tax.on) { const tx = P.tax.rate * Math.max(0, taxable - P.tax.allowance); b -= tx; tax[pm] += tx; }
      taxable = 0;
    }
    bal[i] = b;
    if (lastDay && pm >= 0) mEnd[pm] = b;
  }
  return { ov, startN, n, bal, mEnd, ovInt, accrued, depInt, tax, payouts, uncredited: acc };
}

const sumTo = (arr, T) => { let s = 0; for (let t = 0; t <= T && t < arr.length; t++) s += arr[t]; return s; };
const cumul = (arr) => { const out = []; let s = 0; for (const x of arr) { s += x; out.push(r2(s)); } return out; };

/* Everything about one plan. `app`: { placements, s, intTG, intFG, ok, Tstar, tranches: [{ kind, start, k, amount, due, pinned }] }.
   opts.ov: the ledger G1 and the daily balances are taken from ('month' by default). */
export function measure(C, state, app, opts = {}) {
  const ov = opts.ov || 'month', S = setup(C, state), { P } = S, H = P.H, T = Math.min(app.Tstar, H - 1);
  const fixed = fixedFlows(S), hold = holdings(S);
  const plan = (app.placements || []).map((p) => ({ t: p.t, k: p.k, amount: p.amount })).concat(P.pins.map((p) => ({ t: p.t, k: p.k, amount: p.amount, pinned: true })));
  const deps = plan.map((p) => deposit(S, p));

  // ----- checks of the shared helpers: P.flows and P.products[].release against the ledger's own -----
  const key = (f) => `${f.t}|${iso(f.date)}|${f.kind}|${r2(f.amount).toFixed(2)}`;
  const mine = fixed.map(key).sort(), theirs = (P.flows || []).map(key).sort();
  const flowDiffs = [];
  { const a = new Map(), b = new Map(); mine.forEach((k) => a.set(k, (a.get(k) || 0) + 1)); theirs.forEach((k) => b.set(k, (b.get(k) || 0) + 1));
    for (const k of new Set([...a.keys(), ...b.keys()])) if ((a.get(k) || 0) !== (b.get(k) || 0)) flowDiffs.push({ flow: k, ledger: a.get(k) || 0, P: b.get(k) || 0 }); }
  if (!P.flows) flowDiffs.unshift({ flow: 'P.flows is missing' });
  const sumNet = []; for (let t = 0; t < H; t++) sumNet.push(0); fixed.forEach((f) => { sumNet[f.t] += f.amount; });
  const netDiffs = []; for (let t = 0; t < H; t++) if (Math.abs(sumNet[t] - P.net[t]) > 1e-6) netDiffs.push({ t, ledger: sumNet[t], P: P.net[t] });
  const releaseDiffs = [];
  P.products.forEach((pr) => {
    for (let t = 0; t < H; t++) {
      const mineR = deposit(S, { t, k: pr.k, amount: 1 }).release, theirR = pr.release && pr.release[t];
      if (!theirR || iso(mineR) !== iso(theirR)) releaseDiffs.push({ product: pr.id, t, ledger: iso(mineR), P: theirR ? iso(theirR) : null });
    }
  });
  // the month the page counts a payout in, against the month of its release date
  const monthDiffs = [];
  const newTr = (app.tranches || []).filter((x) => x.kind === 'new').map((x) => Object.assign({ used: false }, x));
  deps.forEach((d) => {
    const tr = newTr.find((x) => !x.used && x.start === d.t && x.k === d.k && Math.abs(x.amount - d.amount) < 1e-9 && !!x.pinned === d.pinned);
    if (!tr) { monthDiffs.push({ what: 'deposit not found among the app\'s tranches', t: d.t, k: d.k, amount: d.amount }); return; }
    tr.used = true;
    const relMonth = Math.max(0, S.planMonth(d.release));
    if (relMonth !== tr.due) monthDiffs.push({ what: 'deposit', t: d.t, product: P.products[d.k].id, amount: d.amount, release: iso(d.release), releaseMonth: relMonth, appMonth: tr.due });
  });
  hold.flows.filter((f) => f.kind === 'holding').forEach((f) => {
    const m = Math.max(0, S.planMonth(f.date)); if (m !== f.appMonth) monthDiffs.push({ what: 'holding', id: f.id, release: iso(f.date), releaseMonth: m, appMonth: f.appMonth });
  });

  // ----- the three ledgers -----
  const L = { month: run(S, deps, fixed, hold.flows, 'month'), act365: run(S, deps, fixed, hold.flows, 'act365'), app: run(S, deps, fixed, hold.flows, 'app', app.s) };
  // The reproduction of the page: the page counts by the day, so the 'month' ledger must give every month-end of the
  // page; a build of 1.8 (opts.ov 'app') counts on the month-end before, and the ledger in 'app' mode on its own
  // month-ends must give them. Either is the proof that the ledger reads the plan as the page does.
  const appOwn = run(S, deps, fixed, hold.flows, 'app', null);
  const reproMode = ov === 'app' ? 'app' : 'month', RL = reproMode === 'month' ? L.month : appOwn;
  const repro = { mode: reproMode, maxDiff: 0, maxDiffOwn: 0, months: [] };
  for (let t = 0; t < H; t++) {
    const d = Math.abs(app.s[t] - L.app.mEnd[t]), d2 = Math.abs(app.s[t] - RL.mEnd[t]), di = Math.abs(app.intTG[t] - RL.ovInt[t]);
    repro.maxDiff = Math.max(repro.maxDiff, d); repro.maxDiffOwn = Math.max(repro.maxDiffOwn, d2, di);
    if (d2 > CENT || di > CENT) repro.months.push({ t, month: P.months[t].key, app: r2(app.s[t]), ledger: r2(RL.mEnd[t]), diff: r2(app.s[t] - RL.mEnd[t]), appInt: r2(app.intTG[t]), ledgerInt: r2(RL.ovInt[t]) });
  }
  repro.ok = repro.maxDiffOwn <= CENT;
  repro.first = repro.months[0] || null; repro.count = repro.months.length; repro.months = repro.months.slice(0, 12);

  // ----- G1, the order test, on the chosen ledger -----
  /* chosen failure: the chosen deposits of a month exceed max(0, balance on the order date - the month's pins);
     pin harmed (a failure): the pins' shortfall max(0, pins - balance) exceeds their shortfall in the pins-alone ledger
     by more than the margin + 0.005; the margin of a pin month is the pins-alone balance on the order date counted the
     ledger's way less the same counted with days below zero charged; pin warning: pins short, not harmed.
     Version 1's verdicts (a month short by no more than its pins is a "pin" case, else "chosen") stay as information. */
  const G = L[ov], balOf = (R, d) => R.bal[Math.max(0, dnum(d) - S.startN)];
  const pinDeps = deps.filter((d) => d.pinned);
  const A1 = pinDeps.length ? run(S, pinDeps, fixed, hold.flows, ov, null) : null;
  const A2 = pinDeps.length ? run(S, pinDeps, fixed, hold.flows, ov, null, true) : null;
  const byMonth = new Map(); deps.forEach((d) => { const e = byMonth.get(d.t) || { chosen: 0, pinned: 0, deps: [] }; e[d.pinned ? 'pinned' : 'chosen'] += d.amount; e.deps.push(d); byMonth.set(d.t, e); });
  const g1rows = [];
  for (const [t, e] of [...byMonth.entries()].sort((a, b) => a[0] - b[0])) {
    const d0 = e.deps[0], od = d0.order, vd = d0.value, all = e.chosen + e.pinned;
    // before any debit of these deposits: only when the order date is their value date
    const sameDay = (only) => e.deps.filter((d) => dnum(d.value) === dnum(od) && (!only || d.pinned)).reduce((s, d) => s + d.amount, 0);
    const balance = balOf(G, od) + sameDay(false), short = all - balance, floorPrev = P.floor[Math.max(0, t - 1)];
    let low = Infinity, lowDate = null;
    for (let x = dnum(od); x <= dnum(vd); x++) { const v = G.bal[x - S.startN]; if (v < low) { low = v; lowDate = iso(fromNum(x)); } }
    // version 1 (information)
    const v1viol = short > CENT, v1pin = v1viol && short <= e.pinned + CENT;
    // version 2
    const chosenShort = e.chosen > 0 ? Math.max(0, e.chosen - Math.max(0, balance - e.pinned)) : 0, chosenFail = chosenShort > CENT;
    let pin = null;
    if (e.pinned > 0) {
      const alone = balOf(A1, od) + sameDay(true), aloneCh = balOf(A2, od) + sameDay(true), margin = alone - aloneCh;
      const pinShort = Math.max(0, e.pinned - balance), pinShortAlone = Math.max(0, e.pinned - alone), excess = pinShort - pinShortAlone - margin;
      pin = { alone: r2(alone), aloneCharged: r2(aloneCh), margin: r2(margin), short: r2(pinShort), shortAlone: r2(pinShortAlone), excess: r2(Math.max(0, excess)),
        verdict: excess > CENT ? 'harmed' : pinShort > CENT ? 'warning' : null };
    }
    g1rows.push({ t, month: P.months[t].key, order: iso(od), value: iso(vd), chosen: r2(e.chosen), pinned: r2(e.pinned), balance: r2(balance),
      chosenShort: r2(chosenShort), chosenFail, pin, verdict: chosenFail ? 'chosen' : pin && pin.verdict === 'harmed' ? 'harmed' : pin && pin.verdict === 'warning' ? 'warning' : null,
      v1: { short: r2(Math.max(0, short)), violation: v1viol ? (v1pin ? 'pin' : 'chosen') : null, chosenShort: v1viol && !v1pin ? r2(short - e.pinned) : 0 },
      shortAboveBuffer: r2(Math.max(0, all - (balance - floorPrev))), floorPrev, low: r2(low), lowDate, appPrevEnd: t > 0 ? r2(app.s[t - 1]) : null, inT: t <= T });
  }
  const inT = g1rows.filter((r) => r.inT), ch = inT.filter((r) => r.chosenFail), hm = inT.filter((r) => r.pin && r.pin.verdict === 'harmed'), wn = inT.filter((r) => r.pin && r.pin.verdict === 'warning');
  const ch1 = inT.filter((r) => r.v1.violation === 'chosen'), pin1 = inT.filter((r) => r.v1.violation === 'pin');
  let negDays = 0, minBal = Infinity, minDate = null;
  if (T >= 0) { const m = P.months[T], end = dnum({ y: m.y, m: m.m, d: dim(m.y, m.m) }) - S.startN; for (let i = 0; i <= end; i++) { if (G.bal[i] < -CENT) negDays++; if (G.bal[i] < minBal) { minBal = G.bal[i]; minDate = iso(fromNum(S.startN + i)); } } }
  const worst = (rows, f) => rows.reduce((w, r) => (!w || f(r) > f(w) ? r : w), null);
  const g1 = { version: 2, ov, T, rows: g1rows,
    months: inT.length,
    chosen: { n: ch.length, n1: ch.filter((r) => r.chosenShort > 1).length, sum: r2(ch.reduce((s, r) => s + r.chosenShort, 0)), worst: worst(ch, (r) => r.chosenShort) },
    harmed: { n: hm.length, sum: r2(hm.reduce((s, r) => s + r.pin.excess, 0)), worst: worst(hm, (r) => r.pin.excess) },
    warning: { n: wn.length, sum: r2(wn.reduce((s, r) => s + r.pin.short, 0)), worst: worst(wn, (r) => r.pin.short) },
    v1: { chosen: { n: ch1.length, sum: r2(ch1.reduce((s, r) => s + r.v1.chosenShort, 0)) }, pin: { n: pin1.length, sum: r2(pin1.reduce((s, r) => s + r.v1.short, 0)) } },
    fail: ch.length > 0 || hm.length > 0,
    aboveBuffer: { n: inT.filter((r) => r.shortAboveBuffer > CENT).length, sum: r2(inT.reduce((s, r) => s + r.shortAboveBuffer, 0)) },
    beyondT: g1rows.filter((r) => !r.inT).length, negDays, minBalance: T >= 0 ? r2(minBal) : null, minDate,
    lowBelowZero: inT.filter((r) => r.low < -CENT).length };

  // ----- G2, the interest test, day count 'month' -----
  const M = L.month, heldBack = (t) => { let s = 0; for (let i = 0; i < P.lead; i++) if (t - i >= 0) s += M.payouts[t - i]; return s; };
  const g2rows = []; let maxDInt = 0, maxDS = 0;
  for (let t = 0; t <= T; t++) {
    const dInt = app.intTG[t] - M.ovInt[t], dS = app.s[t] - M.mEnd[t], avail = M.mEnd[t] - heldBack(t);
    const unsafe = !!app.ok[t] && avail < P.floor[t] - CENT;
    maxDInt = Math.max(maxDInt, Math.abs(dInt)); maxDS = Math.max(maxDS, Math.abs(dS));
    g2rows.push({ t, month: P.months[t].key, appInt: r2(app.intTG[t]), ledgerInt: r2(M.ovInt[t]), dInt: r2(dInt), appS: r2(app.s[t]), ledgerS: r2(M.mEnd[t]), dS: r2(dS), avail: r2(avail), floor: P.floor[t], unsafe });
  }
  const unsafe = g2rows.filter((r) => r.unsafe), intFail = g2rows.filter((r) => Math.abs(r.dInt) > 0.01 + 1e-9);
  const g2 = { T, appIntToT: r2(sumTo(app.intTG, T)), ledgerIntToT: r2(sumTo(M.ovInt, T)), act365IntToT: r2(sumTo(L.act365.ovInt, T)),
    maxDInt: r2(maxDInt), maxDS: r2(maxDS), intFailMonths: intFail.length, unsafe: unsafe.length, unsafeRows: unsafe.slice(0, 20),
    worstUnsafe: worst(unsafe, (r) => r.floor - r.avail), fail: unsafe.length > 0 || intFail.length > 0, rows: g2rows };
  g2.diff = r2(g2.appIntToT - g2.ledgerIntToT); g2.diff365 = r2(g2.appIntToT - g2.act365IntToT);

  // ----- cost figures and the series a comparison needs -----
  const appCum = cumul(app.intTG.map((x, t) => x + app.intFG[t]));
  const ledgerCum = cumul(Array.from(M.ovInt).map((x, t) => x + M.depInt[t]));
  const daily = { start: iso(P.start), ov, cents: Array.from(G.bal, (x) => Math.round(x * 100)) };
  return {
    T, H, lead: P.lead, months0: P.months[0].key,
    checks: { flows: flowDiffs, net: netDiffs, release: releaseDiffs, holdings: hold.diffs, payoutMonth: monthDiffs },
    repro, g1, g2,
    ledger: { monthEnd: { month: Array.from(M.mEnd, r2), act365: Array.from(L.act365.mEnd, r2), app: Array.from(appOwn.mEnd, r2) },
      overnight: { month: Array.from(M.ovInt, r2), act365: Array.from(L.act365.ovInt, r2), app: Array.from(appOwn.ovInt, r2) },
      depositInterest: Array.from(M.depInt, r2), tax: Array.from(M.tax, r2), uncreditedAtEnd: r2(M.uncredited) },
    cum: { app: appCum, ledger: ledgerCum },
    deposits: deps.map((d) => ({ t: d.t, product: P.products[d.k].id, amount: d.amount, pinned: d.pinned, order: iso(d.order), value: iso(d.value), due: iso(d.due), release: iso(d.release) })),
    daily
  };
}
