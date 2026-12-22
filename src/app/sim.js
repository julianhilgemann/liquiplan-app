/* ===== sim.js: independent month-by-month simulator (main thread) =====
   Deliberately shares no code with the solver model: it walks through the calendar and keeps the state of
   every tranche (principal, age), books interest, tax and cash flows, and judges each month.
   Used to verify every plan before it is shown, and for the two baselines. */
(function (root) {
  'use strict';
  var LP = root.LP = root.LP || {};
  var CENT = 0.005;

  function run(P, placements, opts) {
    // opts.chargeNeg (the margin of a pin month, verify): days below zero charged interest, as the model counts them
    var chargeNeg = !!(opts && opts.chargeNeg);
    opts = opts || {};
    var H = P.H, t, i;
    var res = {
      s: new Float64Array(H), giro: new Float64Array(H), tg: new Float64Array(H), locked: new Float64Array(H),
      lockedByK: P.products.map(function () { return new Float64Array(H); }), lockedExisting: new Float64Array(H),
      matPay: new Float64Array(H), place: new Float64Array(H), intTG: new Float64Array(H), intFG: new Float64Array(H), realizedInterest:new Float64Array(H),
      tax: new Float64Array(H), avail: new Float64Array(H), trCash: new Float64Array(H), ok: [], tranches: [], Tstar: -1, firstShort: -1,
      orderCash: new Float64Array(H), orderGap: new Float64Array(H)
    };
    /* With a safety lead of 0 months the deposits chosen for month t (not the pinned ones, which are the user's own
       orders) are paid from the liquidity at the end of month t-1 above its buffer; in month 0 from the opening balance
       plus the holdings' payouts that reach the current account by the first order date, after the pins of month 0,
       above the buffer, and at least 0 (model.js, the order rows). orderCash[t]: that amount after the chosen deposits;
       orderGap[t]: by how much the chosen deposits exceed what the rule allows. Both are set for months with chosen
       deposits; verify reports a gap as the error 'order'. */
    var orders = P.lead === 0, early0 = 0;
    if (orders) P.existing.forEach(function (x) { if (x.early && x.t === 0) early0 += x.final; });
    var byMonth = {};
    (placements || []).forEach(function (p) { (byMonth[p.t] = byMonth[p.t] || []).push(p); });
    /* The order rule: the money on the account at the end of each order date, counted forwards by the day from the end
       of the month before the order date's month: every amount of that month with its day (fixed flows of P.flows,
       payouts on their release day, coupons, the deposits of that month on their value date), plus the overnight
       interest term below. dayItems[t]: [{ date, amount, own }] of month t; see orderDate() after the loop. */
    var dayItems = [], C = LP.core;
    for (t = 0; t < H; t++) dayItems.push([]);
    P.flows.forEach(function (f) { if (f.t < H) dayItems[f.t].push({ date: f.date, amount: f.amount }); });
    res.ordCash = new Float64Array(H); res.ordGap = new Float64Array(H); res.ordPinGap = new Float64Array(H);
    function dayItem(t, date, amount, own) { dayItems[t].push({ date: date, amount: amount, own: own }); }
    var liq = P.s0, taxableYTD = 0, active = [], uncredited=0;
    if(P.creditMonths)res.uncredited=new Float64Array(H);
    /* Overnight interest by the day (core.js prepare): every amount is on the account from the end of its day; each day earns rTG[t]/12/(days in the month) on its end-of-day balance if positive; the month's
       interest is credited on its last day (with a credit schedule: collected and credited in a credit month), after
       the day's flows and before December's tax. Days before plan month 0 (from the start date) earn at rTG[0], are
       credited at the end of their month (collected with a credit schedule) and count in month 0.
       ovEv: the dated amounts of the month being simulated, [day number, amount]; ovLate: amounts booked in an
       earlier month whose day is still to come (a payout booked in the month before its money arrives).
       res.ovMin[t] / res.ovNeg[t]: the lowest end-of-day balance of month t and the number of its days below zero. */
    var ovEv = [], ovLate = [], ovFlows = [];
    function dayNo(d) { return Date.UTC(d.y, d.m - 1, d.d) / 864e5; }
    res.ovMin = new Float64Array(H); res.ovNeg = new Int32Array(H);
    for (t = 0; t < H; t++) ovFlows.push([]);
    P.flows.forEach(function (f) { ovFlows[f.t].push([dayNo(f.date), f.amount]); });
    function ovPush(d, amount) { ovEv.push([Math.max(dayNo(d), dayNo(P.start)), amount]); }
    // the overnight interest of month t by the day, from the closing balance `open` of month t-1 (month 0: P.s0)
    function ovMonth(t, open) {
      var m = P.months[t], first = dayNo({ y: m.y, m: m.m, d: 1 }), N = LP.core.daysInMonth(m.y, m.m), last = first + N - 1;
      var ev = ovEv.concat(ovFlows[t]), keep = [], j, b = open, pre = 0, low = Infinity, neg = 0;
      for (j = 0; j < ovLate.length; j++) { b -= ovLate[j][1]; if (ovLate[j][0] <= last) ev.push(ovLate[j]); else keep.push(ovLate[j]); }
      for (j = 0; j < ev.length; j++) if (ev[j][0] > last) keep.push(ev[j]);
      ovLate = keep; ovEv = [];
      ev.sort(function (x, y) { return x[0] - y[0]; });
      var at = 0, n, acc;
      if (t === 0 && dayNo(P.start) < first) { // the days from the start date to the end of its month
        var s = P.start, Np = LP.core.daysInMonth(s.y, s.m);
        for (n = dayNo(s), acc = 0; n < first; n++) {
          while (at < ev.length && ev[at][0] <= n) b += ev[at++][1];
          if (b > 0 || chargeNeg) acc += b; if (b < low) low = b; if (b < -CENT) neg++;
        }
        pre = acc * P.rTG[0] / 12 / Np; res.ovPre = pre; // (the order test reads it: credited at the end of the start's month)
        if (!P.creditMonths) b += pre;
      }
      for (n = first, acc = 0; n <= last; n++) {
        while (at < ev.length && ev[at][0] <= n) b += ev[at++][1];
        if (b > 0 || chargeNeg) acc += b; if (b < low) low = b; if (b < -CENT) neg++;
      }
      res.ovMin[t] = low; res.ovNeg[t] = neg;
      return pre + acc * P.rTG[t] / 12 / N;
    }
    // holdings that already exist at the start
    P.existing.forEach(function (x, xi) {
      var tr = { ovI: xi, kind: 'existing', label: x.label, bank: x.bank, start: 0, term: x.t, due: x.t, amount: x.amount, principal: x.amount, rate: x.rate, conv: x.conv, k: -1, interest: 0, payout: 0, open: true, id: x.id,
        final: x.final, finalInterest: x.finalInterest, payoutMode: x.payoutMode, contractT: x.contractT, interim: x.interim };
      active.push(tr); res.tranches.push(tr);
    });
    var allOK = true;
    for (t = 0; t < H; t++) {
      // 1) the month's opening balance, from which the overnight interest is counted by the day (4b)
      var ovOpen = liq, iTG;
      // 2) tranche events at the start of the month
      var mat = 0, iFG = 0, cashIn = 0, realized = 0;
      for (i = 0; i < active.length; i++) {
        var tr = active[i]; if (!tr.open) continue;
        var age = t - tr.start;
        if (tr.kind === 'existing') {
          for (var e = 0; e < (tr.interim || []).length; e++) { // annual coupons of a holding with a known opening date
            var cp = tr.interim[e]; if (cp.t !== t) continue;
            tr.interest += cp.amount; tr.payout += cp.amount; liq += cp.amount; cashIn += cp.amount; iFG += cp.amount; taxableYTD += cp.amount; realized += cp.amount;
            var hd = P.holdDates[tr.ovI]; // the days of a holding (core.js), read by the interest and the order rule
            dayItem(t, hd.interim[e], cp.amount);
            ovPush(hd.interim[e], cp.amount);
          }
          // the payout reaches the current account in month `due` (after processing days and the route)
          if (t === tr.due) { var ie = tr.finalInterest; tr.interest += ie; tr.payout += tr.final; liq += tr.final; mat += tr.final; cashIn += tr.final; iFG += ie; taxableYTD += ie; realized += ie; tr.open = false; dayItem(t, P.holdDates[tr.ovI].release, tr.final); ovPush(P.holdDates[tr.ovI].release, tr.final); }
          continue;
        }
        var period = tr.conv === 'quarterly' ? 3 : 12;
        if (t === tr.due) { // maturity: the money reaches the current account `due - start - term` months after the term ends
          var lastPeriods = Math.floor((tr.term - 1) / period), stub = tr.term - period * lastPeriods, fin;
          if (tr.conv === 'simple') fin = tr.amount * tr.rate * tr.term / 12; else fin = tr.principal * tr.rate * stub / 12;
          tr.interest += fin; iFG += fin; taxableYTD += fin;
          var cash = tr.principal + fin; realized += cash - tr.amount; tr.payout += cash; liq += cash; mat += cash; cashIn += cash; tr.open = false;
          dayItem(t, P.products[tr.k].release[tr.start], cash);
          ovPush(P.products[tr.k].release[tr.start], cash); // the day the payout is back on the account
        } else if (age > 0 && age < tr.term && age % period === 0 && tr.conv !== 'simple') { // anniversary (each quarter for quarterly)
          var ia = tr.conv === 'quarterly' ? tr.principal * tr.rate / 4 : tr.principal * tr.rate; tr.interest += ia; iFG += ia; taxableYTD += ia;
          if (tr.conv === 'annual') {
            realized += ia; liq += ia; tr.payout += ia; cashIn += ia;
            var vd = P.placeDates[tr.start].value, mo = P.months[t], vday = { y: mo.y, m: mo.m, d: Math.min(vd.d, LP.core.daysInMonth(mo.y, mo.m)) }; // on the value date's day
            dayItem(t, vday, ia);
            ovPush(vday, ia);
          } else tr.principal += ia;
        }
      }
      // 3) one-off and recurring flows of the month
      liq += P.inflow[t] - P.outflow[t];
      // 4) new placements (from the plan, or decided by a baseline policy)
      var todays = byMonth[t] || [], chosen = 0, pinned = 0, floorO = P.floor[t > 0 ? t - 1 : 0];
      for (i = 0; i < todays.length; i++) if (todays[i].pinned) pinned += todays[i].amount;
      var onOrder = t > 0 ? res.s[t - 1] : P.s0 + early0 - pinned, allowed = t > 0 ? onOrder - floorO : Math.max(0, onOrder - floorO);
      // a policy (the naive plan) gets what it may spend: at lead 0 what the order rule leaves above both buffers
      if (opts.policy) { var spare = liq - mat; for (i = 1; i < P.lead; i++) if (t - i >= 0) spare -= res.matPay[t - i]; if (P.lead === 0) spare = Math.min(liq, onOrder - Math.max(0, floorO - P.floor[t])); todays = todays.concat(opts.policy(t, spare, P) || []); }
      for (i = 0; i < todays.length; i++) {
        var p = todays[i], pr = P.products[p.k];
        var nt = { kind: 'new', pinned: !!p.pinned, pinId: p.pinId, bank: pr.bank, start: t, term: pr.term, due: t + pr.term + ((pr.releaseOffsets || [])[t] || 0), amount: p.amount, principal: p.amount, rate: pr.rate[t], conv: pr.conv, k: p.k, interest: 0, payout: 0, open: true };
        dayItem(t, P.placeDates[t].value, -p.amount, true);
        liq -= p.amount; res.place[t] += p.amount; active.push(nt); res.tranches.push(nt);
        ovPush(P.placeDates[t].value, -p.amount); // leaves the pool on the value date
        if (!p.pinned) chosen += p.amount;
      }
      if (orders && chosen > 0) { res.orderCash[t] = onOrder - chosen; res.orderGap[t] = Math.max(0, chosen - allowed); }
      // 4b) by the day: the overnight interest of the month, credited on its last day (with a schedule: in a credit month)
      iTG = ovMonth(t, ovOpen);
      if (P.creditMonths) { uncredited += iTG; iTG = P.creditMonths[t] ? uncredited : 0; if (P.creditMonths[t]) uncredited = 0; res.uncredited[t] = uncredited; }
      liq += iTG; taxableYTD += iTG; realized += iTG; res.intTG[t] = iTG;
      // 5) tax: settled once a year in December on the interest above the allowance
      if (P.tax.on && P.isDec[t]) { var tx = P.tax.rate * Math.max(0, taxableYTD - P.tax.allowance); liq -= tx; res.tax[t] = tx; }
      if (P.isDec[t]) taxableYTD = 0;
      // 6) month-end records
      res.realizedInterest[t]=(t?res.realizedInterest[t-1]:0)+realized;
      res.s[t] = liq; res.matPay[t] = mat; res.intFG[t] = iFG; res.trCash[t] = cashIn;
      var lock = 0;
      for (i = 0; i < active.length; i++) { var a = active[i]; if (!a.open) continue; lock += a.principal; if (a.k >= 0) res.lockedByK[a.k][t] += a.principal; else res.lockedExisting[t] += a.principal; }
      res.locked[t] = lock;
      var nextOut = t + 1 < H ? P.outflow[t + 1] : P.outflow[t];
      res.giro[t] = Math.max(0, Math.min(liq, nextOut)); res.tg[t] = liq - res.giro[t];
      // 7) judge the month: maturities of the last `lead` months do not count yet
      var notYet = 0; for (i = 0; i < P.lead; i++) if (t - i >= 0) notYet += res.matPay[t - i];
      res.avail[t] = liq - notYet;
      var ok = res.avail[t] >= P.floor[t] - CENT;
      res.ok.push(ok);
      if (!ok && allOK) { allOK = false; res.firstShort = t; }
      if (allOK) res.Tstar = t;
    }
    for (t = 0; t < H; t++) if (byMonth[t]) orderDate(t);
    /* The order rule: month t's deposits against the money at the end of their order date d. ordCash[t]: that money
       (before month t's own deposits); ordGap[t]: what the chosen and pinned deposits exceed it by, ordPinGap[t]: what
       the pins alone exceed it by (the warning). */
    function orderDate(t) {
      var m = t > 0 ? t - 1 : 0, d = P.placeDates[t].order, cash = m > 0 ? res.s[m - 1] : P.s0, chosen = 0, pinned = 0;
      dayItems[m].forEach(function (e) { if (!(e.own && m === t) && C.cmpDate(e.date, d) <= 0) cash += e.amount; });
      // ===== the overnight interest on the account by d: ONE TERM =====
      // credited on the month's last day (4b): month m's is not there yet, the days before month 0 are, credited at the
      // end of the start's month: on an order date that is that last day too
      var m1 = P.months[m];
      if (m === 0 && !P.creditMonths && C.cmpDate(d, C.addDays({ y: m1.y, m: m1.m, d: 1 }, -1)) >= 0) cash += res.ovPre || 0;
      byMonth[t].forEach(function (p) { if (p.pinned) pinned += p.amount; else chosen += p.amount; });
      res.ordCash[t] = cash; res.ordGap[t] = Math.max(0, chosen + pinned - cash); res.ordPinGap[t] = pinned > 0 ? Math.max(0, pinned - cash) : 0; // a month without pins has no pin gap, even below zero
    }
    // sums up to the last secured month
    var gi = 0, gd = 0, gt = 0, lockShare = 0, n = 0, peak = 0;
    for (t = 0; t <= res.Tstar; t++) { gi += res.intTG[t] + res.intFG[t]; gd += res.intFG[t]; gt += res.tax[t]; var tot = res.s[t] + res.locked[t]; if (tot > 0) { var sh = res.locked[t] / tot; lockShare += sh; n++; if (sh > peak) peak = sh; } }
    // interestToT: all interest (overnight money and deposits); interestDepToT: the deposits' share of it
    res.interestToT = gi; res.interestDepToT = gd; res.taxToT = gt; res.lockShareAvg = n ? lockShare / n : 0; res.lockSharePeak = peak;
    res.shortfall = res.firstShort >= 0 ? Math.max(0, P.floor[res.firstShort] - res.avail[res.firstShort]) : 0;
    return res;
  }

  function withPins(P, placements) {
    var out = (placements || []).map(function (p) { return { t: p.t, k: p.k, amount: p.amount }; });
    P.pins.forEach(function (pn) { out.push({ t: pn.t, k: pn.k, amount: pn.amount, pinned: true, pinId: pn.id }); });
    return out;
  }

  // baseline (a): everything stays in Tagesgeld
  function allTagesgeld(P) { return run(P, []); }
  // baseline (b): naive interest maximiser, always buys the product with the highest rate with all spare cash
  function naive(P) {
    return run(P, [], {
      policy: function (t, liq, P) { // liq = cash that is reliably available this month
        if (!P.products.length) return [];
        var best = -1, br = 0;
        P.products.forEach(function (pr) { if (pr.rate[t] > br + 1e-12 || (Math.abs(pr.rate[t] - br) <= 1e-12 && best >= 0 && pr.term > P.products[best].term)) { br = pr.rate[t]; best = pr.k; } });
        if (best < 0 || br <= P.rTG[t]) return [];
        var pr = P.products[best];
        var reserve = P.floor[t] + P.naiveReserve * P.need[Math.min(P.H - 1, Math.max(t + 1, P.needStartIdx))];
        var units = Math.floor((liq - reserve) / P.denom + 1e-9), amt = Math.min(units * P.denom, Math.floor(pr.max / P.denom) * P.denom);
        if (amt < Math.max(pr.min, P.denom)) return [];
        return [{ t: t, k: best, amount: amt }];
      }
    });
  }

  // checks a solver result independently; returns {ok, errors, sim}
  function verify(P, result) {
    var errors = [], D = P.denom;
    (result.placements || []).forEach(function (p) {
      var pr = P.products[p.k];
      if (!pr) { errors.push({ code: 'product', p: p }); return; }
      if (!(p.amount > 0) || p.t < 0 || p.t >= P.H) errors.push({ code: 'range', p: p });
      if (result.integer !== false) {
        if (Math.abs(p.amount / D - Math.round(p.amount / D)) > 1e-6) errors.push({ code: 'denomination', p: p });
        if (p.amount < pr.min - 1e-6) errors.push({ code: 'min', p: p });
      }
      if (p.amount > pr.max + 1e-6) errors.push({ code: 'max', p: p });
      if (!(pr.rate[p.t] > 0)) errors.push({ code: 'rate', p: p });
    });
    if (P.trancheCap && P.trancheCap.on && (result.placements || []).length > P.trancheCap.left) errors.push({ code: 'count', n: (result.placements || []).length, max: P.trancheCap.left });
    var sim = run(P, withPins(P, result.placements));
    // lead 0: the deposits chosen for a month within the plan's horizon must be paid from the month before (run, orderGap)
    for (var to = 0; to <= result.T && to < P.H; to++) if (sim.orderGap[to] > CENT) { errors.push({ code: 'order', month: to, gap: sim.orderGap[to], date: LP.core.placementDates(P, to).order }); break; }
    /* The order rule, at every lead: the deposits of a month are paid from the money on the account at the end of their
       order date (run, ordCash). Chosen deposits that it does not cover beside the month's pins are the
       error 'order' (rule 'date'). Pins (the pin rule): a pin month's shortfall may not exceed its shortfall
       with the pins alone plus its margin plus a cent; within that it is the warning 'order_pins' (the plan is shown),
       beyond it the error 'order' (rule 'pin'; `alone`: the shortfall with the pins alone). The margin: the money on the order date with the pins alone, counted the
       simulator's way, less the same money with days below zero charged interest (as the model counts them). */
    var warnings = [];
    var pinsOnly = withPins(P, []), alone = P.pins.length ? run(P, pinsOnly) : null, aloneC = alone ? run(P, pinsOnly, { chargeNeg: true }) : null;
    var firstOrder = function (e) { return e.code === 'order'; };
    for (var tw = 0; tw <= result.T && tw < P.H; tw++) {
      if (!(sim.ordGap[tw] > CENT)) continue;
      var chosenAt = (result.placements || []).some(function (p) { return p.t === tw; });
      var dd = P.placeDates[tw].order;
      if (sim.ordPinGap[tw] > CENT) {
        var margin = alone ? Math.max(0, alone.ordCash[tw] - aloneC.ordCash[tw]) : 0, allowed = (alone ? alone.ordPinGap[tw] : 0) + margin + 0.01;
        if (sim.ordPinGap[tw] <= allowed) warnings.push({ code: 'order_pins', month: tw, date: dd, missing: sim.ordPinGap[tw] });
        else if (!errors.some(firstOrder)) errors.push({ code: 'order', rule: 'pin', month: tw, gap: sim.ordPinGap[tw], allowed: allowed, alone: alone ? alone.ordPinGap[tw] : 0, date: dd });
      }
      if (chosenAt && !errors.some(firstOrder)) errors.push({ code: 'order', rule: 'date', month: tw, gap: sim.ordGap[tw], date: dd });
    }
    if (sim.Tstar < result.T) errors.push({ code: 'horizon', claimed: result.T, simulated: sim.Tstar, month: sim.firstShort });
    if (LP.core.hasBankCaps(P)) {
      var byBank = Object.create(null), fresh = Object.create(null);
      sim.tranches.forEach(function (tr) {
        // a deposit counts towards its bank's limit and its protection group's, until its money has left the bank
        LP.core.capKeysFor(P, tr.bank).forEach(function (name) {
          var arr = byBank[name] = byBank[name] || new Float64Array(P.H), fr = fresh[name] = fresh[name] || new Float64Array(P.H);
          for (var t = tr.start; t < Math.min(P.H, tr.due); t++) { arr[t] += tr.amount; if (tr.kind === 'new' && !tr.pinned) fr[t] += tr.amount; }
        });
      });
      Object.keys(byBank).forEach(function (b) { var cap = LP.core.bankLimit(P, b); if (cap === null) return; for (var t = 0; t <= result.T; t++) if (fresh[b][t] > 0.01 && byBank[b][t] > cap + 0.01) { errors.push({ code: 'bankcap', bank: b, t: t, amount: byBank[b][t] }); break; } });
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings, sim: sim };
  }

  // Cross-engine audit over the shared monthly calendar, not a reconstruction of physical routes.
  // Native verification remains mandatory. This audit tests the same month-end cash floor and mandatory payment coverage.
  function monthlyAudit(P,kind,raw){
    var rows=[], first=P.months[0]?.key, gapByMonth=Object.create(null);
    if(kind==='fifo')for(var g of raw.gaps||[]){var key=g.date.slice(0,7);gapByMonth[key]=(gapByMonth[key]||0)+g.gap/100;}
    for(var i=0;i<P.H;i++){
      var m=P.months[i].key, balance, gap, interest, calendarOk=true;
      if(kind==='fifo'){
        var r=raw.monthly[i];calendarOk=!!r&&r.date.slice(0,7)===m&&r.amount===Math.round(P.need[i]*100);
        balance=r?.end?.allCash/100;gap=gapByMonth[m]||0;interest=r?.end?.realizedInterest/100;
      }else{balance=raw.s[i];gap=Math.max(0,-balance);interest=raw.realizedInterest[i];}
      var floor=P.floor[i], floorGap=Math.max(0,floor-balance);
      rows.push({month:m,calendarOk,settledCash:balance,mandatoryGap:gap,floor,floorGap,realizedInterest:interest,ok:calendarOk&&Number.isFinite(balance)&&gap<=0.005&&floorGap<=0.005});
    }
    var firstFail=rows.findIndex(r=>!r.ok);return {first,months:firstFail<0?rows.length:firstFail,rows};
  }
  LP.sim = { monthlyAudit:monthlyAudit, run: run, withPins: withPins, allTagesgeld: allTagesgeld, naive: naive, verify: verify };
})(typeof self !== 'undefined' ? self : globalThis);
