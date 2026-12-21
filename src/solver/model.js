/* ===== model.js: MILP model of the deposit ladder (solver side only) =====
   Monthly grid t = 0..T. Variables:
     u[t]  = s[t] - R[t]  liquidity at month end minus maturities still inside the safety lead (>= floor[t])
     n[j]  = units (denomination steps) placed into candidate j = (month tau, product k)
     y[j]  = 1 if candidate j is used (only for minimum amounts, MILP)
     q[y]  = taxable interest of calendar year y above the allowance
     z     = slack of the first month after T* (stage 4)
     a[t], i[t] = overnight interest carried / credited (only with a credit schedule, P.creditMonths)
   Balance: s[t] = s[t-1](1+rTG/12) + net[t] + payouts[t] - placements[t] - tax[t]
   (with a credit schedule: s[t] = s[t-1] + i[t] + ...). A payout counts in the month its money reaches the current
   account: for existing holdings P.existing[].t, for products term + releaseOffsets[tau] months after placement.
   Order rows (safety lead 0 only, see orderRows below): the deposits the optimiser chooses for month tau are paid from
   the liquidity at the end of month tau-1 above that month's buffer; what arrives during month tau counts at its end.
     tau >= 1:  u[tau-1] - D * sum_k n[tau,k] >= floor[tau-1]
     tau = 0:   D * sum_k n[0,k] <= max(0, s0 + early - floor[0] - pins[0])
   early: the final payouts of existing holdings that reach the current account by the first order date (core.js
   placementDates, P.existing[].early); pins[0]: the pinned placements of month 0. A pin is never refused by these rows:
   in month 0 the limit is a constant, so the pins can be subtracted from it exactly, while in a later month a pin in
   the row could make it fail with nothing placed, so there pins stay out. One row 'o<tau>' for every month with a
   candidate; with none used it is the bound u[tau-1] >= floor[tau-1] (or 0 <= rhs), so it never makes a model
   infeasible that is feasible without it.
   Overnight interest by the day (see ovWeights): the interest of month t is
     rho[t] * (s[t-1] + W[t]),  W[t] = sum over the amounts booked in month t of amount * (share of the month's days on the account)
   so a new deposit stops earning on its value date, the need of the 1st earns nothing and a payout or an income earns
   from its day. In the balance row (or the interest row ia<t> with a credit schedule, and the tax rows) every dated
   amount gets rho[t] * weight more: on the columns, and as constants for fixed flows, holdings and pins.

   Order-date rows (the order rule). At every lead, the deposits of month tau, chosen and pinned, are at most the money
   on the account at the end of their order date d = P.placeDates[tau].order:
     OC[tau] = s[tau-1] - late[tau] + tax[tau-1] + int[tau]          (tau >= 1; month 0: a constant, ordFixed0)
   s[tau-1] = u[tau-1] + R[tau-1] is the month end the model already has; late[tau] is what it books in month tau-1 but
   reaches the account after d (fixed flows of P.flows dated after d, holdings' payouts and coupons, pins' and the
   candidates' final payouts released after d: P.products[k].release); tax[tau-1] is December's tax, debited on 31
   December, after every December order date; int[tau] is the overnight interest term (ordInterest, one place).
     chosen[tau] + pins[tau] <= OC[tau]   if anything is chosen in month tau; nothing if not.
   That set is not convex (a month without orders may have OC < 0, e.g. income on its last day), so where it matters it
   is a disjunction with a switch v[tau] in {0,1} and a slack e[tau] >= 0:
     d<tau>:  OC[tau] - D*sum n[tau,k] + e[tau] >= pins[tau]
     de<tau>: e[tau] - lateVar[tau](x) <= E0[tau]       valid for every plan with nothing chosen (s >= floor, tax >= 0)
     dm<tau>: e[tau] / Me[tau] + v[tau] <= 1             v = 1: the row holds exactly
     dz<tau>: sum n[tau,k] / N[tau] - v[tau] <= 0        v = 0: nothing chosen
   E0 = max(0, pins - floor[tau-1] + lateFix) bounds what the row can miss when nothing is chosen.
   Where E0 = 0 and no candidate's payout is late in tau-1 the row alone is exact: no v, no e. The relaxation (v
   continuous) keeps de, i.e. chosen <= s[tau-1] - floor[tau-1] + tax + lateOut: the lead-0 rule above, at every lead.
   A pin is never refused: with v = 0 the row is free. Month 0 has no variable part: chosen[0] <= max(0, OC[0] - pins[0]).
   The rows are built with opt.ruleRows (optimize.js: the search after a first plan that breaks the rule), together
   with the rows of the pin months (P.pinGuard). Without it the model has none of them; M.meta.ordInfo carries the
   money on every order date either way, so that ordViolations can test a solution against the rule.
   */
(function (root) {
  'use strict';
  var LP = root.LP = root.LP || {};

  var powi = LP.core.powi;

  // cash-flow coefficients of 1 EUR placed in a product with rate r (decimal) and term L months
  function unitFlows(conv, r, L) {
    var ev = [], n = Math.floor((L - 1) / 12), f = L - 12 * n, j;
    if (conv === 'annual') {
      for (j = 1; 12 * j < L; j++) ev.push({ dt: 12 * j, cash: r, tax: r, fin: false });
      ev.push({ dt: L, cash: 1 + r * f / 12, tax: r * f / 12, fin: true });
    } else if (conv === 'quarterly') {
      var q = Math.floor((L - 1) / 3), rem = L - 3 * q;
      for (j = 1; j <= q; j++) ev.push({ dt: 3 * j, cash: 0, tax: r / 4 * powi(1 + r / 4, j - 1), fin: false });
      var gq = powi(1 + r / 4, q);
      ev.push({ dt: L, cash: gq * (1 + r * rem / 12), tax: gq * r * rem / 12, fin: true });
    } else if (conv === 'compound') {
      for (j = 1; 12 * j < L; j++) ev.push({ dt: 12 * j, cash: 0, tax: r * powi(1 + r, j - 1), fin: false });
      var g = powi(1 + r, n);
      ev.push({ dt: L, cash: g * (1 + r * f / 12), tax: g * r * f / 12, fin: true });
    } else {
      ev.push({ dt: L, cash: 1 + r * L / 12, tax: r * L / 12, fin: true });
    }
    return ev;
  }
  // value (principal + accrued, unpaid interest) of 1 EUR after e elapsed months, 1 <= e <= L
  function unitAccrued(conv, r, e) {
    var n = Math.floor((e - 1) / 12), f = e - 12 * n;
    if (conv === 'annual') return 1 + r * f / 12;
    // as in unitFlows: a quarter that ends at e is the stub (so unitAccrued(L) is the payout at maturity, to the bit)
    if (conv === 'quarterly') { var q = Math.floor((e - 1) / 3); return powi(1 + r / 4, q) * (1 + r * (e - 3 * q) / 12); }
    if (conv === 'compound') return powi(1 + r, n) * (1 + r * f / 12);
    return 1 + r * e / 12;
  }

  /* Overnight interest by the day. An amount booked in plan month b that is on the account from the end of `date`
     changes the interest of the months around b, against a month-end count (the closing balance of the month before
     earns the whole month), by rho[m] times the weights this passes to add(m, w), for the months m <= T:
       date in month b          w = (N - d + 1) / N: the share of the month's N days it is on the account (day d itself
                                counts: balances are end-of-day balances); 1 on the 1st, 1/N on the last day
       date before month 0      (b = 0) the days from date to the end of its month earn at rTG[0]: w = 1 + share there,
                                times 1 + rho[0] without a credit schedule, as that interest is credited at the end of
                                its month and earns in month 0 as well
       date in a later month a  (a payout booked before its money arrives): 0 in month b, -1 in the months between,
                                share - 1 in month a, as the balance rows count it from the end of month b
     A date before the start date counts from the start date. `base`: the amount already earns the whole of month 0 in
     the balance row (the opening balance), so only the days before month 0 are added. */
  function ovWeights(P, T, b, date, rho, creditMode, add, base) {
    var C = LP.core;
    if (C.cmpDate(date, P.start) < 0) date = P.start;
    var a = C.ymIdx(date.y, date.m) - P.idx0, N = C.daysInMonth(date.y, date.m), share = (N - date.d + 1) / N;
    if (a < 0) { if (b === 0 && T >= 0) add(0, (base ? 0 : 1) + (creditMode ? 1 : 1 + rho[0]) * share); return; }
    if (a <= b) { if (b <= T) add(b, base ? share - 1 : a === b ? share : 1); return; }
    for (var m = b + 1; m < a && m <= T; m++) add(m, -1);
    if (a <= T) add(a, share - 1);
  }
  /* The dated cash events of a deposit of product pr placed in month tau (unitFlows `ev`, per 1 EUR) for ovWeights:
     the final payout on pr.release[tau], booked in month tau + term + off; a yearly interest payment of an annual
     product on the value date's day of its month (the last day of a shorter month). cb(m, w, cash). */
  function ovEvents(P, pr, tau, ev, off, T, rho, creditMode, cb) {
    var C = LP.core;
    ev.forEach(function (e) {
      if (!e.cash) return;
      var m = tau + e.dt + (e.fin ? off : 0); if (m > T) return;
      var date = e.fin ? pr.release[tau] : { y: P.months[m].y, m: P.months[m].m, d: Math.min(P.placeDates[tau].value.d, C.daysInMonth(P.months[m].y, P.months[m].m)) };
      ovWeights(P, T, m, date, rho, creditMode, function (mm, w) { cb(mm, w, e.cash); });
    });
  }

  function Model(sense) { this.sense = sense || 'min'; this.cols = []; this.rows = []; this.objConst = 0; this.byName = {}; }
  Model.prototype.col = function (name, lb, ub, isInt, obj) {
    var c = { name: name, lb: lb, ub: ub, int: !!isInt, obj: obj || 0, semi: 0 };
    this.byName[name] = this.cols.length; this.cols.push(c); return this.cols.length - 1;
  };
  Model.prototype.row = function (name, lb, ub) { this.rows.push({ name: name, lb: lb, ub: ub, idx: [], val: [] }); return this.rows.length - 1; };
  Model.prototype.add = function (r, c, v) { if (v !== 0 && Math.abs(v) > 1e-11) { var R = this.rows[r]; R.idx.push(c); R.val.push(v); } };

  /* opt: { obj:'none'|'wealth'|'term'|'slack', integer:bool, nativeSemi:bool, allowBeyond:bool,
            cand: null | {key:1}, wealthMin: number|null, maxNew: number|null, inPlan: null | {key:1}, ruleRows:bool }
     ruleRows: the order-date rows and the pin months' rows (see the header).
     inPlan: candidates that must be used, at least at their minimum amount (the local search of optimize.js).
     maxNew: the plan may use at most this many candidates (integer models only; a relaxation cannot count).
       nativeSemi: no rows or columns for it. M.card = { cols, w, max } tells the embedded branch-and-bound, which
         enforces the limit by branching (w: months of term per column, to rank the placements).
       otherwise: a switch y per candidate (n <= maxU * y) and one row 'c': the sum of all switches <= maxNew. */
  function buildModel(P, T, opt) {
    var INF = Infinity, D = P.denom, lead = P.lead, K = P.products.length;
    var slack = opt.obj === 'slack';
    var limited = !!opt.integer && opt.maxNew != null && isFinite(opt.maxNew), cardCols = [], cardW = [], cardY = [];
    var M = new Model(opt.obj === 'wealth' ? 'max' : 'min');
    var rho = [], t, i, j, k;
    for (t = 0; t <= T; t++) rho.push(P.rTG[t] / 12);

    // ----- fixed tranches: existing holdings and pinned placements -----
    var Fcash = new Float64Array(T + 2), Fmat = new Float64Array(T + 2), Fint = new Float64Array(T + 2), Fplace = new Float64Array(T + 2);
    var Fopen = 0, bankIdx = Object.create(null), banks = [], Fbank = [];
    function bankOf(name) { if (!(name in bankIdx)) { bankIdx[name] = banks.length; banks.push(name); Fbank.push(new Float64Array(T + 1)); } return bankIdx[name]; }
    // the exposure rows a deposit at `bank` adds to: the bank's own and its protection group's
    function exposureKeys(bank) { var keys = [bank]; if (P.groupByBank && P.groupByBank[bank]) keys.push(P.groupByBank[bank]); return keys; }
    // months from placement in month tau until the money of product pr is back: the term, then the route (core.js)
    function offsetOf(pr, tau) { return (pr.releaseOffsets || [])[tau] || 0; }
    P.existing.forEach(function (x) {
      exposureKeys(x.bank).forEach(function (key) { var b = bankOf(key); for (var tt = 0; tt <= T && tt < x.t; tt++) Fbank[b][tt] += x.amount; });
      (x.interim || []).forEach(function (e) { if (e.t <= T) { Fcash[e.t] += e.amount; Fint[e.t] += e.amount; } });
      if (x.t <= T) { Fcash[x.t] += x.final; Fmat[x.t] += x.final; Fint[x.t] += x.finalInterest; }
      else if (x.contractT <= T) Fopen += x.final; // matured, its money still on the way: what will arrive
      else Fopen += x.payoutMode === 'legacy' ? x.amount * (1 + x.rate * (T + 1) / 12) : x.amount;
    });
    P.pins.forEach(function (pn) {
      if (pn.t > T) return;
      var pr = P.products[pn.k], r = pr.rate[pn.t], off = offsetOf(pr, pn.t);
      Fplace[pn.t] += pn.amount;
      exposureKeys(pr.bank).forEach(function (key) { var b = bankOf(key); for (var tt = pn.t; tt <= T && tt < pn.t + pr.term + off; tt++) Fbank[b][tt] += pn.amount; });
      unitFlows(pr.conv, r, pr.term).forEach(function (e) {
        var m = pn.t + e.dt + (e.fin ? off : 0); if (m > T) return;
        Fcash[m] += pn.amount * e.cash; Fint[m] += pn.amount * e.tax; if (e.fin) Fmat[m] += pn.amount * e.cash;
      });
      if (pn.t + pr.term + off > T) Fopen += pn.amount * unitAccrued(pr.conv, r, Math.min(pr.term, T - pn.t + 1));
    });
    var FR = new Float64Array(T + 2);
    for (t = 0; t <= T; t++) for (i = 0; i < lead; i++) if (t - i >= 0) FR[t] += Fmat[t - i];
    /* ----- overnight interest by the day (core.js prepare) -----
       The interest of month t is rho[t] * (s[t-1] + W[t]): the closing balance of t-1 earns the whole month, and
       W[t] = sum of the amounts booked in month t, each times the share of the month's days it is on the account
       (ovWeights). It is linear in the plan, so the balance rows keep their form: W[t] adds rho[t] * weight to the
       coefficient of every dated amount, on the columns (value date, payouts, yearly interest) and as constants (ovK:
       fixed flows, holdings, pins, the opening balance's days before month 0). A day below zero counts with its negative
       balance here, while the simulator counts it as 0: the model is the cautious side and never finds more interest. */
    var creditMode = Array.isArray(P.creditMonths), ovK = new Float64Array(T + 1);
    var addK = function (amt) { return function (m, w) { ovK[m] += amt * w; }; };
    ovWeights(P, T, 0, P.start, rho, creditMode, addK(P.s0), true);
    P.flows.forEach(function (f) { if (f.t <= T) ovWeights(P, T, f.t, f.date, rho, creditMode, addK(f.amount)); });
    P.existing.forEach(function (x, xi) {
      var oh = P.holdDates[xi];
      (x.interim || []).forEach(function (e, ei) { if (e.t <= T) ovWeights(P, T, e.t, oh.interim[ei], rho, creditMode, addK(e.amount)); });
      if (x.t <= T) ovWeights(P, T, x.t, oh.release, rho, creditMode, addK(x.final));
    });
    P.pins.forEach(function (pn) {
      if (pn.t > T) return;
      var pr = P.products[pn.k];
      ovWeights(P, T, pn.t, P.placeDates[pn.t].value, rho, creditMode, addK(-pn.amount));
      ovEvents(P, pr, pn.t, unitFlows(pr.conv, pr.rate[pn.t], pr.term), offsetOf(pr, pn.t), T, rho, creditMode, function (m, w, cash) { ovK[m] += pn.amount * cash * w; });
    });
    /* ----- order rows (see the header): whether they exist. This is the one condition: `true` would give every lead its
       order rows, as u[tau-1] already leaves out the payouts held by the lead and `early` is 0 under a lead. */
    var orderRows = lead === 0, ordColsL0 = {};
    var early = 0; // month 0: the holdings' payouts on the account by the first order date (none count under a lead)
    if (lead === 0) P.existing.forEach(function (x) { if (x.early && x.t === 0) early += x.final; });
    /* ----- the fixed parts of the order-date rows (see the header) -----
       ordLate[tau]: what the model books in month tau-1 that reaches the account after the order date of tau (signed:
       income > 0); ordFixed0: the money on the account at the end of the first order date. */
    var ruleRows = !!opt.ruleRows, ordLate = new Float64Array(T + 2), ordFixed0 = 0, ordVar = [], dCols = [], ordVz = [];
    // the pins (P.pinGuard, model.js pinGuard): with the rows, a protected pin month has its row, hard, and an open one no
    // candidates; without them the plan is tested against them afterwards (ordViolations)
    var pg = ruleRows && P.pinGuard ? P.pinGuard : null, prot = function (t) { return !!(pg && pg.level[t] != null); }; // a pin month: its row
    // the day rule: the days before month 0 earn interest credited at the end of their own month (ordPre, see ordInterest)
    var m00 = P.months[0], first0 = { y: m00.y, m: m00.m, d: 1 }, ordPre = 0;
    var preShare = function (date) { // the share of its month an amount dated before month 0 is on the account (0 from month 0 on)
      if (LP.core.cmpDate(date, first0) >= 0) return 0;
      if (LP.core.cmpDate(date, P.start) < 0) date = P.start;
      var N = LP.core.daysInMonth(date.y, date.m); return (N - date.d + 1) / N;
    };
    var after = function (date, tau) { return LP.core.cmpDate(date, P.placeDates[tau].order) > 0; };
    for (t = 0; t <= T + 1; t++) { ordVar.push([]); dCols.push([]); }
    var booked = function (m, date, amount) { // an amount the model books in month m, on the account at the end of `date`
      if (m === 0 && !after(date, 0)) ordFixed0 += amount;
      if (m === 0 && !creditMode) ordPre += P.rTG[0] / 12 * amount * preShare(date);
      if (m + 1 <= T && after(date, m + 1)) ordLate[m + 1] += amount;
    };
    P.flows.forEach(function (f) { if (f.t <= T) booked(f.t, f.date, f.amount); });
    P.existing.forEach(function (x, xi) { // the days of P.holdDates (core.js), the same the interest by the day reads
      var hd = P.holdDates[xi];
      if (x.t <= T) booked(x.t, hd.release, x.final);
      (x.interim || []).forEach(function (e, ei) { if (e.t <= T) booked(e.t, hd.interim[ei], e.amount); });
    });
    P.pins.forEach(function (pn) { // a pin's final payout; yearly interest is paid on the value date's day, early in a month
      var pr = P.products[pn.k], ev = unitFlows(pr.conv, pr.rate[pn.t], pr.term), fin = ev[ev.length - 1], m = pn.t + pr.term + offsetOf(pr, pn.t);
      if (m <= T) booked(m, pr.release[pn.t], pn.amount * fin.cash);
    });
    if (!creditMode) ordPre += P.rTG[0] / 12 * P.s0 * preShare(P.start);
    ordFixed0 += P.s0 + ordInterest(0).k;
    /* ===== the overnight interest in the money on the order date of month tau (in month tau-1): ONE TERM =====
       Returns { k: constant added to OC[tau], late: [[column, coefficient]]: amounts in s[tau-1] not yet on the account
       (subtracted, each >= 0 in every plan), credit: the month whose credited interest (M.meta.credit) is subtracted
       whole, or -1 }.
       The interest of month tau-1 is credited on its last day (with a credit schedule: on the last day of a credit
       month), after every order date in that month, so none of credit[tau-1] is there; the interest of earlier months
       is in s[tau-2] and so in s[tau-1]. Only the days before month 0 are credited at the end of their own month
       (ordPre, none with a credit schedule): there by the order dates in month 0. */
    function ordInterest(tau) {
      if (tau > 0) return { k: tau === 1 ? ordPre : 0, late: [], credit: tau - 1 };
      return { k: LP.core.cmpDate(P.placeDates[0].order, LP.core.addDays(first0, -1)) >= 0 ? ordPre : 0, late: [], credit: -1 }; // credited at the end of the start's month, that day too
    }
    /* an upper bound of credit[m] in every plan (for the switch rows of the order-date rule: what the row may miss with
       nothing chosen): the month's rate on capBound, with a credit schedule the months collected since the last credit */
    function creditMax(m) {
      if (m < 0) return 0;
      if (!creditMode) return (m === 0 ? 2 : 1) * rho[m] * capTo[m];
      if (!P.creditMonths[m]) return 0;
      var sr = rho[m] * (m === 0 ? 2 : 1); for (var j = m - 1; j >= 0 && !P.creditMonths[j]; j--) sr += rho[j] * (j === 0 ? 2 : 1);
      return sr * capTo[m];
    }

    // ----- columns: liquidity -----
    var uCol = [];
    for (t = 0; t <= T; t++) uCol.push(M.col('u' + t, P.floor[t], INF, false, 0));
    // ----- tax years (a year is taxed in its December; only years whose December lies within 0..T) -----
    var taxOn = P.tax.on && P.tax.rate > 0, qCol = {}, qRow = {}, decOf = {};
    if (taxOn) for (t = 0; t <= T; t++) if (P.isDec[t]) { decOf[P.year[t]] = t; }
    // ----- balance rows -----
    // with a credit schedule (P.creditMonths) overnight interest reaches the balance only in a credit month:
    // a[t] = interest accrued but not yet credited at the end of month t, i[t] = interest credited in month t
    var bRow = [], aCol = [], iCol = [], iRow = [];
    if (creditMode) for (t = 0; t <= T; t++) {
      aCol[t] = M.col('a' + t, 0, P.creditMonths[t] ? 0 : INF, false, 0);
      iCol[t] = M.col('i' + t, 0, P.creditMonths[t] ? INF : 0, false, 0);
    }
    for (t = 0; t <= T; t++) {
      var factor = creditMode ? 1 : 1 + rho[t];
      var rhs = P.net[t] + Fcash[t] - FR[t] + factor * (t > 0 ? FR[t - 1] : P.s0) - Fplace[t];
      if (!creditMode) rhs += rho[t] * ovK[t];
      var r0 = M.row('b' + t, rhs, rhs); bRow.push(r0);
      M.add(r0, uCol[t], 1); if (t > 0) M.add(r0, uCol[t - 1], -factor);
      if (creditMode) {
        // interest of the month is credited (i[t], into the balance) or carried (a[t]): a[t] + i[t] = a[t-1] + rho[t] * s[t-1]
        M.add(r0, iCol[t], -1);
        var rhsI = rho[t] * (t > 0 ? FR[t - 1] : P.s0);
        rhsI += rho[t] * ovK[t];
        var ri = M.row('ia' + t, rhsI, rhsI); iRow[t] = ri;
        M.add(ri, aCol[t], 1); M.add(ri, iCol[t], 1);
        if (t > 0) { M.add(ri, aCol[t - 1], -1); M.add(ri, uCol[t - 1], -rho[t]); }
      }
    }
    if (taxOn) {
      Object.keys(decOf).forEach(function (ys) {
        var y = +ys, c = M.col('q' + y, 0, INF, false, 0); qCol[y] = c;
        var konst = -P.tax.allowance;
        var rr = M.row('x' + y, 0, INF); qRow[y] = rr;
        M.add(rr, c, 1);
        for (var tt = 0; tt <= decOf[y]; tt++) {
          if (P.year[tt] !== y) continue;
          konst += Fint[tt] + (creditMode?0:(tt > 0 ? rho[tt] * FR[tt - 1] : rho[0] * P.s0));
          if (!creditMode) konst += rho[tt] * ovK[tt];
          if (creditMode) M.add(rr, iCol[tt], -1);
          else if (tt > 0) M.add(rr, uCol[tt - 1], -rho[tt]);
        }
        M.rows[rr].lb = konst;
        M.add(bRow[decOf[y]], c, P.tax.rate);
      });
    }
    // ----- stage-4 slack: u[T] + z >= floor[T]  (u[T] here already means u' = u + z) -----
    var zCol = -1;
    if (slack) { zCol = M.col('z', 0, INF, false, 1); M.add(bRow[T], zCol, -1); }

    // ----- candidate placements -----
    var cands = [], capBound = P.s0, wealthIdx = [], wealthVal = [], crIdx = [], crVal = [];
    for (t = 0; t <= T; t++) { crIdx.push([]); crVal.push([]); }
    for (t = 0; t <= T; t++) capBound += P.inflow[t];
    P.existing.forEach(function (x) {
      capBound += x.payoutMode === 'legacy' ? x.amount * (1 + x.rate * x.contractT / 12) : x.final;
      (x.interim || []).forEach(function (e) { capBound += e.amount; });
    });
    capBound *= 1.6;
    /* capTo[t] = capBound counted up to month t (what can be on the account by the end of t, with the same allowance
       for interest): the constants of the switch rows (N, Me, creditMax) per month, not for the whole horizon. With
       denomination 1 the global one is tens of millions of units, the relaxation of a switch v = chosen / N then is
       next to zero and leaves the row free. */
    var capTo = new Float64Array(T + 1), inTo = new Float64Array(T + 1), atM = function (m) { return Math.max(0, m); };
    for (t = 0; t <= T; t++) inTo[t] += P.inflow[t];
    P.existing.forEach(function (x) {
      if (x.t <= T) inTo[atM(x.t)] += x.payoutMode === 'legacy' ? x.amount * (1 + x.rate * x.contractT / 12) : x.final;
      (x.interim || []).forEach(function (e) { if (e.t <= T) inTo[atM(e.t)] += e.amount; });
    });
    for (t = 0, i = P.s0; t <= T; t++) { i += inTo[t]; capTo[t] = Math.min(capBound, 1.6 * i); }
    /* with a credit schedule: a month's interest rho[t] * (s[t-1] + W[t]) is negative when the days below zero
       outweigh the rest (the simulator counts those days as 0), so a[t] and i[t] are signed, as the interest in the
       balance rows without a schedule already is. Lower bound: 4 * capBound on the rates collected since the last
       credit, below anything a plan reaches (|s[t-1] + W[t]| stays within capBound / 1.6 times the largest day weight,
       2 before month 0); simplex.js takes no free column. A negative credit only adds to the money on an order date,
       so creditMax stays an upper bound. */
    if (creditMode) for (var sr = 0, ta = 0; ta <= T; ta++) {
      sr += Math.abs(rho[ta]) * (ta === 0 ? 2 : 1);
      if (P.creditMonths[ta]) { M.cols[iCol[ta]].lb = -4 * sr * capBound; sr = 0; } else M.cols[aCol[ta]].lb = -4 * sr * capBound;
    }
    var bankTerms = null;
    var capOn = LP.core.hasBankCaps(P);
    if (capOn) { bankTerms = {}; }
    for (var tau = 0; tau <= T; tau++) {
      for (k = 0; k < K; k++) {
        var pr = P.products[k], r = pr.rate[tau], L = pr.term;
        if (!(r > 0) || pr.maxU < pr.minU) continue;
        var releaseOffset = offsetOf(pr, tau);
        if (!opt.allowBeyond && tau + L + releaseOffset + lead > T) continue;
        if (opt.cand && !opt.cand[tau + '_' + k]) continue;
        if (pg && pg.open[tau]) continue; // a pin the money does not cover even alone: no deposit of the optimiser beside it
        if (opt.grid > 1 && tau % opt.grid !== 0 && !(opt.gridEv && opt.gridEv[tau])) continue; // coarse placement grid (large models in the embedded solver)
        var maxU = Math.min(pr.maxU, Math.max(pr.minU, Math.ceil(capBound / D)));
        var objc = opt.obj === 'term' ? D * L / 1000 : 0;
        var c = M.col('n' + tau + '_' + k, opt.inPlan && opt.inPlan[tau + '_' + k] ? Math.max(1, pr.minU) : 0, maxU, !!opt.integer, objc);
        M.cols[c].ubImplied = maxU < pr.maxU;
        var semi = pr.minU > 1, yc = -1;
        if (semi && opt.integer) {
          if (opt.nativeSemi) M.cols[c].semi = pr.minU;
          else {
            yc = M.col('y' + tau + '_' + k, 0, 1, true, 0);
            var ra = M.row('ma' + c, 0, INF); M.add(ra, c, 1); M.add(ra, yc, -pr.minU);
            var rb = M.row('mb' + c, -INF, 0); M.add(rb, c, 1); M.add(rb, yc, -maxU);
          }
        }
        if (limited) {
          if (opt.nativeSemi) { cardCols.push(c); cardW.push(L); }
          else {
            if (yc < 0) { yc = M.col('y' + tau + '_' + k, 0, 1, true, 0); var rc = M.row('mb' + c, -INF, 0); M.add(rc, c, 1); M.add(rc, yc, -maxU); }
            cardY.push(yc);
          }
        }
        var co = {}; // balance-row coefficients
        var tx = {}; // tax-row coefficients by year
        var ia = creditMode ? {} : null; // interest-row coefficients by month (with a credit schedule)
        var ci = {}; // the column's part in the overnight interest credited in month m (M.meta.credit, no credit schedule)
        if (orderRows) (ordColsL0[tau] = ordColsL0[tau] || []).push(c);
        dCols[tau].push(c);
        co[tau] = D;
        var ev = unitFlows(pr.conv, r, L), wcoef = 0;
        for (i = 0; i < ev.length; i++) {
          var m = tau + ev[i].dt + (ev[i].fin?releaseOffset:0);
          if (m <= T) {
            co[m] = (co[m] || 0) - D * ev[i].cash;
            if (taxOn && ev[i].tax && decOf[P.year[m]] != null) tx[P.year[m]] = (tx[P.year[m]] || 0) - D * ev[i].tax;
          }
          if (ev[i].fin) {
            // the payout is in s[m]; it is late for the order date of month m+1 if it is released after it
            if (m + 1 <= T && after(pr.release[tau], m + 1)) ordVar[m + 1].push([c, -D * ev[i].cash, true]);
            for (var q = 0; q < lead; q++) {
              var tR = m + q; if (tR > T) break;
              var Rc = D * ev[i].cash;
              if (tR + 1 <= T) ordVar[tR + 1].push([c, Rc, false]); // part of s[tR] = u[tR] + R[tR]
              co[tR] = (co[tR] || 0) + Rc;
              if (tR + 1 <= T) {
                co[tR + 1] = (co[tR + 1] || 0) - (creditMode ? 1 : 1 + rho[tR + 1]) * Rc;
                if (ia) ia[tR + 1] = (ia[tR + 1] || 0) - rho[tR + 1] * Rc;
                else if (creditMode) M.add(iRow[tR + 1], c, -rho[tR + 1] * Rc);
                else if (taxOn && decOf[P.year[tR + 1]] != null) tx[P.year[tR + 1]] = (tx[P.year[tR + 1]] || 0) - rho[tR + 1] * Rc;
                if (!creditMode) ci[tR + 1] = (ci[tR + 1] || 0) + rho[tR + 1] * Rc;
              }
              if (tR === T) wcoef += Rc;
            }
          }
        }
        if (tau + L + releaseOffset > T) wcoef += D * unitAccrued(pr.conv, r, Math.min(L, T - tau + 1));
        // interest by the day: rho[m] times the weight of each dated amount (ovWeights), in the interest of month m
        var ovc = {}, ovAdd = function (m, w, cash) { ovc[m] = (ovc[m] || 0) + D * cash * w; };
        ovWeights(P, T, tau, P.placeDates[tau].value, rho, creditMode, function (m, w) { ovAdd(m, w, -1); });
        ovEvents(P, pr, tau, ev, releaseOffset, T, rho, creditMode, ovAdd);
        for (var om in ovc) {
          var oc = -rho[+om] * ovc[om];
          if (ia) ia[om] = (ia[om] || 0) + oc;
          else {
            co[om] = (co[om] || 0) + oc; ci[om] = (ci[om] || 0) - oc;
            if (taxOn && decOf[P.year[+om]] != null) tx[P.year[+om]] = (tx[P.year[+om]] || 0) + oc;
          }
        }
        for (var ik in ia) M.add(iRow[+ik], c, ia[ik]);
        for (var key in co) M.add(bRow[+key], c, co[key]);
        for (var ck in ci) if (ci[ck]) { crIdx[+ck].push(c); crVal[+ck].push(ci[ck]); }
        for (var ky in tx) M.add(qRow[+ky], c, tx[ky]);
        if (wcoef) { wealthIdx.push(c); wealthVal.push(wcoef); }
        if (capOn) LP.core.capKeysFor(P, pr.bank).forEach(function (name) {
          var b = bankOf(name);
          (bankTerms[b] = bankTerms[b] || []).push({ c: c, from: tau, to: Math.min(T, tau + L + releaseOffset - 1) });
        });
        cands.push({ col: c, t: tau, k: k });
      }
      // the switch and slack of month tau, right after its candidates (the search branches in column order)
      if (ruleRows && tau >= 1 && dCols[tau].length && !prot(tau)) {
        var lateVar = ordVar[tau].filter(function (a) { return a[2]; }).concat(ordInterest(tau).late.map(function (a) { return [a[0], -a[1], true]; }));
        var E0 = Math.max(0, Fplace[tau] - P.floor[tau - 1] + ordLate[tau] - ordInterest(tau).k + creditMax(ordInterest(tau).credit));
        if (E0 > 1e-9 || lateVar.length) {
          var Me = E0, Nt = 0, uTo = Math.ceil(capTo[tau - 1] / D); // chosen <= money on the order date <= capTo[tau-1]
          lateVar.forEach(function (a) { Me += -a[1] * Math.min(M.cols[a[0]].ub, uTo); });
          dCols[tau].forEach(function (c2) { Nt += M.cols[c2].ub; });
          Nt = Math.min(Nt, uTo);
          ordVz[tau] = { e: M.col('e' + tau, 0, INF, false, 0), v: M.col('v' + tau, 0, 1, !!opt.integer, 0), E0: E0, Me: Me, N: Nt, late: lateVar };
          M.cols[ordVz[tau].v].sw = dCols[tau].slice(); // simplex.js polish: on exactly when a column of the month is used
        }
      }
    }
    /* credit[t] = { c, idx, val }: the overnight interest credited at the end of month t as a linear expression of the
       columns, c + sum val[j] * x[idx[j]] (for the order rows: none of it is on the account before the month's last day).
       With a credit schedule it is the column i[t]; else rho[t] * (s[t-1] + W[t]) with s[t-1] = u[t-1] + R[t-1]. */
    var credit = [];
    for (t = 0; t <= T; t++) {
      if (creditMode) { credit.push({ c: 0, idx: [iCol[t]], val: [1] }); continue; }
      credit.push({ c: rho[t] * ((t > 0 ? FR[t - 1] : P.s0) + ovK[t]), idx: (t > 0 ? [uCol[t - 1]] : []).concat(crIdx[t]), val: (t > 0 ? [rho[t]] : []).concat(crVal[t]) });
    }
    // ----- order rows (see the header): one per month with a candidate -----
    if (orderRows) for (t = 0; t <= T; t++) if (ordColsL0[t]) {
      var oRow = t > 0 ? M.row('o' + t, P.floor[t - 1], INF) : M.row('o0', -Math.max(0, P.s0 + early - P.floor[0] - Fplace[0]), INF);
      if (t > 0) M.add(oRow, uCol[t - 1], 1);
      ordColsL0[t].forEach(function (c) { M.add(oRow, c, -D); });
    }
    /* ----- the order-date rows (see the header). ordInfo[tau] = OC[tau] as constant + terms, for every month with a
       candidate or a pin (also without rows, so that ordViolations can test them) ----- */
    var ordInfo = [];
    for (t = 0; t <= T; t++) {
      if (!dCols[t].length && !(Fplace[t] > 0)) continue;
      var need = Fplace[t], info = { t: t, cols: dCols[t], need: need, pins: Fplace[t], k: 0, terms: [] };
      if (P.pinGuard && P.pinGuard.level[t] != null) info.level = Math.min(need, P.pinGuard.level[t]); // the pin rule: what the month's order date keeps
      if (t === 0) info.k = ordFixed0;
      else {
        var it = ordInterest(t);
        info.k = FR[t - 1] - ordLate[t] + it.k;
        info.terms.push([uCol[t - 1], 1]);
        ordVar[t].forEach(function (a) { info.terms.push([a[0], a[1]]); });
        it.late.forEach(function (a) { info.terms.push([a[0], -a[1]]); });
        if (it.credit >= 0) { var cr = credit[it.credit]; info.k -= cr.c; cr.idx.forEach(function (c, j) { info.terms.push([c, -cr.val[j]]); }); } // not credited yet
        if (taxOn && P.isDec[t - 1] && decOf[P.year[t - 1]] === t - 1) info.terms.push([qCol[P.year[t - 1]], P.tax.rate]); // debited on 31 December
      }
      ordInfo.push(info);
      if (!ruleRows) continue;
      if (!dCols[t].length && !(t > 0 && prot(t))) continue; // nothing chosen and no pin: no row
      if (t === 0) { var r0d = M.row('d0', -INF, Math.max(0, info.k - need)); dCols[0].forEach(function (c) { M.add(r0d, c, D); }); continue; }
      // a pin month (the pin rule): at least min(the pins' cost, the money with the pins alone), never more
      var rd = M.row('d' + t, (prot(t) ? Math.min(need, pg.level[t]) : need) - info.k, INF), vz = ordVz[t];
      var dco = {}; info.terms.forEach(function (a) { dco[a[0]] = (dco[a[0]] || 0) + a[1]; }); // one coefficient per column
      dCols[t].forEach(function (c) { dco[c] = (dco[c] || 0) - D; });
      Object.keys(dco).map(Number).sort(function (a, b) { return a - b; }).forEach(function (c) { M.add(rd, c, dco[c]); });
      if (vz) {
        M.add(rd, vz.e, 1);
        var rde = M.row('de' + t, -INF, vz.E0); M.add(rde, vz.e, 1); vz.late.forEach(function (a) { M.add(rde, a[0], a[1]); });
        // dm and dz divided by their constants: the switch and the row's slack carry 1, as they must for the simplex
        // to move a switch (unscaled, the slack's pivot in the switch's row is 1/N, below the pivot tolerance at
        // denomination 1, and a node that needs the switch on would be found infeasible)
        var rdm = M.row('dm' + t, -INF, 1); M.add(rdm, vz.e, 1 / vz.Me); M.add(rdm, vz.v, 1);
        var rdz = M.row('dz' + t, -INF, 0); dCols[t].forEach(function (c) { M.add(rdz, c, 1 / vz.N); }); M.add(rdz, vz.v, -1);
      }
    }
    // ----- optional limit on the number of new placements -----
    if (limited) {
      if (opt.nativeSemi) M.card = { cols: cardCols, w: cardW, max: Math.max(0, Math.floor(opt.maxNew)) };
      else if (cardY.length) { var cr = M.row('c', -INF, Math.max(0, Math.floor(opt.maxNew))); for (i = 0; i < cardY.length; i++) M.add(cr, cardY[i], 1); }
    }
    // ----- wealth at T: s[T] + open deposits incl. accrued interest -----
    var wConst = FR[T] + Fopen;
    if (creditMode) { wealthIdx.push(aCol[T]); wealthVal.push(1); } // interest accrued, not yet credited
    if (opt.obj === 'wealth') {
      M.cols[uCol[T]].obj = 1;
      for (i = 0; i < wealthIdx.length; i++) M.cols[wealthIdx[i]].obj = wealthVal[i];
      M.objConst = wConst;
    }
    if (opt.wealthMin != null) {
      var wr = M.row('w', opt.wealthMin - wConst, INF);
      M.add(wr, uCol[T], 1);
      for (i = 0; i < wealthIdx.length; i++) M.add(wr, wealthIdx[i], wealthVal[i]);
    }
    // ----- optional cap per bank (deposit guarantee); rows are added lazily via opt.capKeys ('bank|month') -----
    var capInfo = null;
    if (capOn) {
      capInfo = { names: banks, terms: bankTerms, fixed: Fbank, caps: banks.map(function (name) { return LP.core.bankLimit(P, name); }), D: D, T: T };
      for (var bn in bankTerms) {
        var list = bankTerms[bn], fb = Fbank[+bn], months = [];
        if (opt.capKeys) { for (var tk = 0; tk <= T; tk++) if (opt.capKeys[banks[+bn] + '|' + tk]) months.push(tk); }
        else {
          // only months at which a tranche starts can be the first month of a new maximum
          var starts = { 0: 1 }; list.forEach(function (e) { starts[e.from] = 1; });
          for (var tb = 1; tb <= T; tb++) if (fb[tb] > fb[tb - 1]) starts[tb] = 1;
          months = Object.keys(starts).map(Number);
        }
        for (var mi = 0; mi < months.length; mi++) {
          var tt = months[mi], rr = M.row('k' + bn + '_' + tt, -INF, Math.max(0, (capInfo.caps[+bn] - fb[tt]) / D)), cnt = 0;
          for (var a = 0; a < list.length; a++) if (list[a].from <= tt && tt <= list[a].to) { M.add(rr, list[a].c, 1); cnt++; }
          if (!cnt) M.rows.pop();
        }
      }
    }
    var taxMonth = {}; for (var yk in decOf) taxMonth['x' + yk] = decOf[yk];
    M.meta = { T: T, taxMonth: taxMonth, credit: credit, cands: cands, uCol: uCol, zCol: zCol, D: D, wConst: wConst, wealthIdx: wealthIdx, wealthVal: wealthVal, capInfo: capInfo, ordInfo: ordInfo };
    return M;
  }

  function wealthOf(M, x) {
    var w = M.meta.wConst + x[M.meta.uCol[M.meta.T]];
    for (var i = 0; i < M.meta.wealthIdx.length; i++) w += M.meta.wealthVal[i] * x[M.meta.wealthIdx[i]];
    return w;
  }
  function objOf(M, x) { var o = M.objConst; for (var j = 0; j < M.cols.length; j++) if (M.cols[j].obj) o += M.cols[j].obj * x[j]; return o; }

  // generic feasibility check of a solution vector against the model (bounds, rows, integrality)
  function checkSolution(M, x, tol) {
    tol = tol || 1e-5;
    var worst = 0, j, i;
    for (j = 0; j < M.cols.length; j++) {
      var c = M.cols[j], v = x[j];
      if (!(v === v)) return { ok: false, worst: Infinity };
      var sc = 1 + Math.abs(v);
      if (v < c.lb) worst = Math.max(worst, (c.lb - v) / sc);
      if (v > c.ub) worst = Math.max(worst, (v - c.ub) / sc);
      if (c.int) {
        worst = Math.max(worst, Math.abs(v - Math.round(v)));
        if (c.semi && Math.round(v) > 0 && Math.round(v) < c.semi) worst = Math.max(worst, 1);
      }
    }
    for (i = 0; i < M.rows.length; i++) {
      var R = M.rows[i], a = 0, mag = 1;
      for (j = 0; j < R.idx.length; j++) { var p = R.val[j] * x[R.idx[j]]; a += p; mag += Math.abs(p); }
      if (a < R.lb) worst = Math.max(worst, (R.lb - a) / mag);
      if (a > R.ub) worst = Math.max(worst, (a - R.ub) / mag);
    }
    return { ok: worst <= tol, worst: worst };
  }

  /* The pin rule. The plan with the pins alone (no deposit of the optimiser), month ends solved forwards
     from the model's own rows (fixedPath; days below zero charged, as the model counts), its money on each pin month's
     order date (ordInfo, money[t]). Every pin month gets a hard row: the optimiser's deposits, in it and before it,
     leave at least level[t] = min(the pins' cost, money[t]) on that day.
     Where money[t] does not cover the pins (open[t]) the optimiser places nothing in that month and the pins keep their
     warning (sim.js verify). Decided once, on the whole horizon, before the search: it does not depend on T. The plan with
     the pins alone keeps every row, so no row makes a model infeasible. Returns null without pins. */
  function pinGuard(P) {
    if (!P.pins.length) return null;
    var M = buildModel(Object.assign({}, P, { pinGuard: null }), P.H - 1, { obj: 'none', integer: false, cand: {}, allowBeyond: true });
    var x = fixedPath(M), out = { level: {}, open: {}, money: {} };
    M.meta.ordInfo.forEach(function (o) {
      if (!(o.pins > 0)) return;
      var oc = o.k; o.terms.forEach(function (a) { oc += a[1] * x[a[0]]; });
      out.money[o.t] = oc;
      // the level the row keeps (the pin rule): the pins' cost where the pins alone cover it, else the money with
      // the pins alone less a fifth of a cent (so that the plan with the pins alone stays inside the row): an absolute
      // amount, well inside the cent verify (sim.js) allows on top of the margin, whatever the amounts
      if (oc >= o.need) out.level[o.t] = o.need; else { out.level[o.t] = oc - 0.002; out.open[o.t] = true; }
    });
    return out;
  }
  /* The model's balance rows (b), interest rows (ia, with a credit schedule) and tax rows (x) solved forwards month by
     month, bounds left aside (the floor too): the month ends of the plan with the fixed tranches and, given `units`
     ({ column name: value }), those candidates; without, the fixed tranches only. */
  function fixedPath(M, units) {
    var x = new Float64Array(M.cols.length), mt = M.meta, byName = M.byName, rowOf = {}, taxAt = {};
    M.rows.forEach(function (R, i) { rowOf[R.name] = i; });
    if (mt.taxMonth) for (var rn in mt.taxMonth) if (rowOf[rn] != null) (taxAt[mt.taxMonth[rn]] = taxAt[mt.taxMonth[rn]] || []).push(rn);
    if (units) for (var un in units) if (byName[un] != null) x[byName[un]] = units[un];
    var solve = function (rName, cName) {
      var R = M.rows[rowOf[rName]], col = byName[cName], a = R.lb, cf = 0;
      for (var j = 0; j < R.idx.length; j++) { if (R.idx[j] === col) cf += R.val[j]; else a -= R.val[j] * x[R.idx[j]]; }
      return a / cf;
    };
    for (var t = 0; t <= mt.T; t++) {
      if (rowOf['ia' + t] != null) { var cm = M.cols[byName['i' + t]].ub > 0; x[byName[cm ? 'i' + t : 'a' + t]] = solve('ia' + t, cm ? 'i' + t : 'a' + t); }
      (taxAt[t] || []).forEach(function (xn) { x[byName['q' + xn.slice(1)]] = Math.max(0, solve(xn, 'q' + xn.slice(1))); });
      x[mt.uCol[t]] = solve('b' + t, 'u' + t);
    }
    return x;
  }
  /* A deterministic repair of a plan that breaks the order rule, by the model's own count (no solver). `pl`:
     placements { t, k, amount } of P's products, found for month T without the rule's rows (the first search,
     optimize.js). The plan's month ends come from fixedPath on the model of month T with the plan's candidates only
     (without the rule's rows: the order-date counts with the pins' levels, and the lead-0 rows o<t>). Then, as long as
     one of them breaks, at the earliest month t that does:
       the rule (chosen + pins > money on the order date), the row o<t> or a pin month's level, and month t has chosen
         deposits: those are cut, the lowest rate first (then the product's order), by the gap rounded up to whole
         denominations; a deposit left below its minimum goes altogether;
       a pin month's level with nothing chosen in t: the deposits of earlier months still fixed on t's order date are cut
         the same way, the latest month first (null if there is none left to cut);
       the floor of month t (a cut costs the interest the deposit would have earned, and a month end the first plan
         reached by a few euros may miss it then): the deposits still fixed at the end of month t, those of t first,
         then the latest month first; with none left the plan ends before t.
     In a month, the order date comes before the month end. A cut only adds money to the months from its own on until
     its payout, and takes at most the lost interest after it, so the months before t stay as they were and every round
     removes a denomination at least: the loop ends.
     With `shift` a month's own cut is not lost: it goes into the same product a month later, the first
     day the money is there (the deposit there grows, or a new one starts if it reaches the minimum and the limit on new
     deposits allows); what breaks the rule there is cut and moved on again. Shifted money pays out a month later, which
     the floor rounds then see. The bank caps are not counted here: the caller tests them.
     Returns { units: { column name: units }, placements, T: the last month whose month ends all keep their floor, with
     every month before it } or null (nothing to cut where a pin needs it). The caller tests the plan in its own model
     (simplex.js polish) before it uses it. */
  function repairOrder(P, T, pl, shift) {
    var cand = {}, units = {}, D = P.denom;
    pl.forEach(function (p) { if (p.t <= T) { cand[p.t + '_' + p.k] = 1; if (shift) for (var u = p.t + 1; u <= T; u++) cand[u + '_' + p.k] = 1; } });
    var M = buildModel(P, T, { obj: 'none', integer: false, cand: cand, allowBeyond: true });
    var colOf = {}; M.meta.cands.forEach(function (c) { colOf[c.t + '_' + c.k] = c; });
    pl.forEach(function (p) { if (colOf[p.t + '_' + p.k]) units['n' + p.t + '_' + p.k] = (units['n' + p.t + '_' + p.k] || 0) + Math.round(p.amount / D); });
    var rowsAt = {}; M.rows.forEach(function (R) { var m = /^([od])(\d+)$/.exec(R.name); if (m) (rowsAt[+m[2]] = rowsAt[+m[2]] || []).push(R); });
    var rate = function (c) { return P.products[c.k].rate[c.t]; };
    var cut = function (list, g, moved) { // cut `list` (in that order) by g euros, rounded up to whole denominations
      var need = Math.ceil(g / D - 1e-9);
      for (var i = 0; i < list.length && need > 0; i++) {
        var nm = 'n' + list[i].t + '_' + list[i].k, take = Math.min(units[nm], need);
        units[nm] -= take; need -= take;
        if (units[nm] > 0 && units[nm] < P.products[list[i].k].minU) { need -= units[nm]; take += units[nm]; units[nm] = 0; }
        if (moved && take > 0) moved.push({ c: list[i], u: take });
      }
      return need <= 0;
    };
    // shift: what a month's own cut takes goes into the same product a month later (into its deposit there, or as a new
    // one of at least the minimum; within the column's bound and the limit on new deposits), where the money is
    var newLeft = P.trancheCap && P.trancheCap.on ? P.trancheCap.left : null;
    var count = function () { var n = 0; for (var nm in units) if (units[nm] > 0) n++; return n; };
    var moveOn = function (moved) {
      moved.forEach(function (mv) {
        var nm = 'n' + (mv.c.t + 1) + '_' + mv.c.k, j = M.byName[nm];
        if (mv.c.t + 1 > T || j == null) return;
        var room = M.cols[j].ub - (units[nm] || 0), u = Math.min(mv.u, room);
        if (!(units[nm] > 0) && (u < P.products[mv.c.k].minU || (newLeft != null && count() >= newLeft))) return;
        if (u > 0) units[nm] = (units[nm] || 0) + u;
      });
    };
    var infoAt = {}; M.meta.ordInfo.forEach(function (o) { infoAt[o.t] = o; });
    var back = function (c) { var pr = P.products[c.k]; return c.t + pr.term + ((pr.releaseOffsets || [])[c.t] || 0) + P.lead; }; // first month end that counts its payout
    for (var round = 0; round < 100000; round++) {
      var x = fixedPath(M, units), worst = null;
      for (var t = 0; t <= T && !worst; t++) {
        var o = infoAt[t];
        if (o) {
          var chosen = 0, oc = o.k, g = 0;
          o.cols.forEach(function (c) { chosen += D * x[c]; });
          o.terms.forEach(function (a) { oc += a[1] * x[a[0]]; });
          if (chosen > 0.5 * D) g = chosen + o.need - oc;
          if (o.level != null) g = Math.max(g, o.level - (oc - chosen)); // a pin month: its level (the pin rule)
          (rowsAt[t] || []).forEach(function (R) { // without chosen deposits the row o<t> is the floor of t-1 (below)
            if (R.name[0] === 'o' && !(chosen > 0.5 * D)) return;
            var v = 0; R.idx.forEach(function (c, j) { v += R.val[j] * x[c]; }); g = Math.max(g, R.lb - v, v - R.ub);
          });
          if (g > 1e-5) { worst = { t: t, g: g, kind: chosen > 0.5 * D ? 'chosen' : 'pin' }; break; } // a thousandth of a cent: rounding
        }
        var gf = P.floor[t] - x[M.meta.uCol[t]];
        if (gf > 1e-5) worst = { t: t, g: gf, kind: 'floor' };
      }
      if (!worst) break;
      var wt = worst.t, list;
      if (worst.kind === 'chosen') list = M.meta.cands.filter(function (c) { return c.t === wt && units['n' + c.t + '_' + c.k] > 0; })
        .sort(function (p, q) { return (rate(p) - rate(q)) || (p.k - q.k); });
      else if (worst.kind === 'pin') {
        var od = P.placeDates[wt].order;
        list = M.meta.cands.filter(function (c) { return c.t < wt && units['n' + c.t + '_' + c.k] > 0 && LP.core.cmpDate(P.products[c.k].release[c.t], od) > 0; })
          .sort(function (p, q) { return (q.t - p.t) || (rate(p) - rate(q)) || (p.k - q.k); });
      } else list = M.meta.cands.filter(function (c) { return c.t <= wt && back(c) > wt && units['n' + c.t + '_' + c.k] > 0; })
        .sort(function (p, q) { return (q.t - p.t) || (rate(p) - rate(q)) || (p.k - q.k); });
      if (worst.kind === 'chosen') { var mv = shift ? [] : null; cut(list, worst.g, mv); if (mv) moveOn(mv); } // all of them, if need be: a month without chosen deposits keeps the rule
      else if (worst.kind === 'pin') { if (!list.length || !cut(list, worst.g)) return null; }
      else if (!list.length) break; // nothing left to cut: the plan ends before month wt (below)
      else cut(list, worst.g);
    }
    x = fixedPath(M, units);
    var reach = -1; while (reach < T && x[M.meta.uCol[reach + 1]] >= P.floor[reach + 1] - 0.001) reach++;
    var out = {}, place = [];
    M.meta.cands.forEach(function (c) { var nm = 'n' + c.t + '_' + c.k; if (units[nm] > 0 && c.t <= reach) { out[nm] = units[nm]; place.push({ t: c.t, k: c.k, amount: units[nm] * D }); } });
    return { units: out, placements: place, T: reach };
  }
  /* The months whose deposits a solution chooses although the money on their order date (ordInfo, see buildModel) is
     short of them and the pins, and the pin months whose money on the order date is below their level (the pin rule,
     pinGuard): the test of the first plan (optimize.js) and of every plan posted during a search. */
  function ordViolations(M, x) {
    var out = [], D = M.meta.D;
    (M.meta.ordInfo || []).forEach(function (o) {
      var chosen = 0, oc = o.k; o.cols.forEach(function (c) { chosen += D * x[c]; });
      if (!(chosen > 1e-6 * D) && o.level == null) return;
      o.terms.forEach(function (a) { oc += a[1] * x[a[0]]; });
      var tol = 0.001 + 1e-12 * Math.abs(oc); // a tenth of a cent (and float rounding): verify (sim.js) allows half a cent
      if ((chosen > 1e-6 * D && chosen + o.need > oc + tol) || (o.level != null && oc - chosen < o.level - tol)) out.push(o.t); // the rule; a pin month's level
    });
    return out;
  }
  // months in which the open deposits at a bank exceed the cap (for the lazy cap rows)
  function capViolations(M, x) {
    var ci = M.meta.capInfo, out = [];
    if (!ci) return out;
    for (var bn in ci.terms) {
      var list = ci.terms[bn], fb = ci.fixed[+bn], expo = new Float64Array(ci.T + 1), peak = new Uint8Array(ci.T + 1), a, t;
      // the exposure can only rise in a month in which a tranche starts: only those months need a row
      for (a = 0; a < list.length; a++) { var v = x[list[a].c]; if (v > 1e-9) { peak[list[a].from] = 1; for (t = list[a].from; t <= list[a].to; t++) expo[t] += v * ci.D; } }
      for (t = 1; t <= ci.T; t++) if (fb[t] > fb[t - 1]) peak[t] = 1;
      for (t = 0; t <= ci.T; t++) if (peak[t] && expo[t] > 1e-6 && expo[t] + fb[t] > Math.max(ci.caps[+bn], fb[t]) + 1e-6 * (1 + ci.caps[+bn])) out.push(ci.names[+bn] + '|' + t);
    }
    return out;
  }

  function placementsOf(M, x, integer) {
    var out = [], D = M.meta.D;
    M.meta.cands.forEach(function (c) {
      var v = x[c.col]; if (integer) v = Math.round(v);
      if (v > 1e-7) out.push({ t: c.t, k: c.k, amount: integer ? v * D : Math.round(v * D * 100) / 100 });
    });
    return out;
  }

  // ----- CPLEX LP format (for HiGHS) -----
  function fmt(v) { var s = String(+v.toPrecision(15)); return s; }
  function toLPString(M) {
    var out = [], i, j, line, cnt;
    out.push(M.sense === 'max' ? 'Maximize' : 'Minimize');
    line = ' obj:'; cnt = 0;
    for (j = 0; j < M.cols.length; j++) {
      var o = M.cols[j].obj; if (!o) continue;
      line += (o < 0 ? ' - ' : ' + ') + fmt(Math.abs(o)) + ' ' + M.cols[j].name;
      if (++cnt % 6 === 0) { out.push(line); line = ' '; }
    }
    if (cnt === 0) line += ' 0 ' + M.cols[0].name;
    out.push(line);
    out.push('Subject To');
    for (i = 0; i < M.rows.length; i++) {
      var R = M.rows[i]; line = ' ' + R.name + ':'; cnt = 0;
      for (j = 0; j < R.idx.length; j++) {
        var v = R.val[j];
        line += (v < 0 ? ' - ' : ' + ') + fmt(Math.abs(v)) + ' ' + M.cols[R.idx[j]].name;
        if (++cnt % 6 === 0) { out.push(line); line = ' '; }
      }
      if (R.lb === R.ub) line += ' = ' + fmt(R.lb);
      else if (R.lb > -Infinity) line += ' >= ' + fmt(R.lb);
      else line += ' <= ' + fmt(R.ub);
      out.push(line);
    }
    out.push('Bounds');
    var gens = [], bins = [];
    for (j = 0; j < M.cols.length; j++) {
      var c = M.cols[j];
      if (c.int && c.lb === 0 && c.ub === 1) { bins.push(c.name); continue; }
      if (c.int) gens.push(c.name);
      if (c.lb === -Infinity && c.ub === Infinity) out.push(' ' + c.name + ' free');
      else if (c.ub === Infinity) { if (c.lb !== 0) out.push(' ' + c.name + ' >= ' + fmt(c.lb)); }
      else out.push(' ' + fmt(c.lb) + ' <= ' + c.name + ' <= ' + fmt(c.ub));
    }
    function list(title, arr) { if (!arr.length) return; out.push(title); for (var a = 0; a < arr.length; a += 8) out.push(' ' + arr.slice(a, a + 8).join(' ')); }
    list('General', gens); list('Binary', bins);
    out.push('End');
    return out.join('\n');
  }

  LP.model = { unitFlows: unitFlows, unitAccrued: unitAccrued, buildModel: buildModel, toLPString: toLPString, checkSolution: checkSolution, placementsOf: placementsOf, capViolations: capViolations, ordViolations: ordViolations, pinGuard: pinGuard, fixedPath: fixedPath, repairOrder: repairOrder, wealthOf: wealthOf, objOf: objOf };
})(typeof self !== 'undefined' ? self : globalThis);
