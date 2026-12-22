/* ===== moves.js: the money moves behind a plan of the optimiser, derived after the plan is fixed (no DOM, no words) =====
   The optimiser counts in months and keeps one pool of liquid money: the current account and the overnight money
   together, all at the overnight rate. Its plan says which deposits start in which month and when each payout reaches
   the current account (core.js settlementDate, along the route of reference banks). This file turns that into the rows
   of the action list, in reading order, without changing anything in the plan:

     mat       a payout: from the deposit's bank along its route to the current account; `maturity` and `arrival` are
               the dates the plan was verified with (ladder.js trancheDates, prepare's releaseDate).
     transfer  the money for the new deposits at one bank, from the pool to that bank, sent on the order date and there
               by the value date (core.js placementDates). The plan has no travel time into a bank, only that gap.
     place     a new deposit, as before.
     remains   what stays liquid once the deposits of an order date are paid: the money on the account at the end of
               the order date, counted by the day (sim.js ordCash, the figure the simulator's order test reads), less
               those deposits. The plan leaves it in the pool at the overnight rate until the next order. `asOf` is the
               order date, `monthEnd` the pool at the end of the month before (month 0: the opening balance and the
               payouts there by the first order date), which the lead-0 rule reads, and `buffer` the month's buffer,
               which the plan checks at the month's end, after its income: what remains may lie below it.
     income    in place of `remains` when the deposits cost more than the money on their order date: `amount` is the
               difference. Only pinned tranches can be short of it (the verification's warning 'order_pins'); the row
               carries `asOf` (the order date), `pins` (what the group's pinned tranches cost), the month's income
               `inflow` and its one-offs by name, and the page words it as the user's own order that the money does not
               cover.

   Groups. Every month with new deposits is one group, under its order date: the payouts that reach the current account
   after the previous order date and by this one (so they are there when the money is sent), then the `income` row if
   there is one, then per bank the transfer followed by its deposits, then what remains. A payout whose next order
   date has no deposits forms a group of its own under its arrival date.

   routes(state) takes what the rows need from the inputs (banks and routes, the current account's and the overnight
   money's bank, each product's and holding's bank, the one-off inflows by name); the view keeps it from the run, so a later edit of the inputs does
   not change the rows of a plan on screen. derive(P, sim, routes) returns { groups: [{ date, kind: 'order'|'arrival',
   t, now, rows }] } with ISO dates; audit(P, sim, moves) lists what in those rows does not fit the plan's own figures. */
(function (root) {
  'use strict';
  var LP = root.LP = root.LP || {};
  var CENT = 0.005;

  function routes(state) {
    var C = LP.core, banks = {}, products = {}, existing = {};
    (state.banks || []).forEach(function (b) {
      if (b && b.id) banks[b.id] = { id: b.id, name: String(b.name || ''), referenceBankId: b.referenceBankId || null, incomingDays: b.incomingDays || 0, outgoingDays: b.outgoingDays || 0, dayConvention: b.dayConvention || null };
    });
    (state.products || []).forEach(function (p) { if (p && p.id != null) products[p.id] = { bankId: p.bankId || null, procDays: +p.procDays || 0 }; });
    (state.existing || []).forEach(function (x) { if (x && x.id != null) existing[x.id] = { bankId: x.bankId || null }; });
    // one-off inflows with their labels, so that a row can name the income of a month (prepare keeps only the sums)
    var oneoffs = (state.oneoffs || []).filter(function (o) { return o && C.parseISO(o.date) && +o.amount > 0; })
      .map(function (o) { return { label: String(o.label || ''), date: o.date, amount: +o.amount }; });
    var home = C.homeBankId(state);
    return { banks: banks, homeId: home && banks[home] ? home : null, tgBankId: state.tgBankId && banks[state.tgBankId] ? state.tgBankId : null, products: products, existing: existing, oneoffs: oneoffs };
  }

  function derive(P, sim, R) {
    var C = LP.core, iso = function (d) { return C.iso(d.y, d.m, d.d); }, banks = R.banks;
    var nameOf = function (id) { return id && banks[id] ? banks[id].name : null; };
    // the banks between a deposit's bank and the current account, in the order a payout passes them
    function routeOf(bankId) { try { return C.payoutRoute(bankId, banks, R.homeId); } catch (e) { return []; } }
    var pools = { giro: nameOf(R.homeId), tg: nameOf(R.tgBankId) };
    // inbound: the deposit bank's reference banks in the order the money passes them on its way in, without the banks of the pool
    function inbound(bankId) { return routeOf(bankId).filter(function (id) { return id !== R.homeId && id !== R.tgBankId; }).reverse().map(nameOf); }
    var places = [], pays = [];
    sim.tranches.forEach(function (tr, i) {
      if (tr.kind === 'existing') {
        var x = null; P.existing.forEach(function (e) { if (e.id === tr.id) x = e; });
        if (!x || tr.due >= P.H) return;
        var xb = (R.existing[tr.id] || {}).bankId || null;
        pays.push({ type: 'mat', source: 'existing', tranche: i, id: tr.id, label: tr.label || '', bank: tr.bank || nameOf(xb) || '', bankId: xb, amount: x.final,
          rate: tr.rate, t: tr.due, maturity: iso(x.date), arrival: iso(x.releaseDate), route: routeOf(xb).map(nameOf), toHome: !!R.homeId });
        return;
      }
      var pr = P.products[tr.k] || {}, pb = R.products[pr.id] || {}, bankId = pb.bankId || null, pd = C.placementDates(P, tr.start);
      // the maturity date as the ladder and the list show it (ladder.js trancheDates): the value date's day, term months on, next business day
      var dm = C.ymOf(P.idx0 + tr.start + tr.term), due = C.nextBusinessDay({ y: dm.y, m: dm.m, d: Math.min(pd.value.d, C.daysInMonth(dm.y, dm.m)) });
      var product = { label: String(pr.label || '').trim(), term: tr.term };
      places.push({ type: 'place', tranche: i, t: tr.start, k: tr.k, productId: pr.id, bank: tr.bank, bankId: bankId, product: product, amount: tr.amount, rate: tr.rate, conv: tr.conv,
        pinned: !!tr.pinned, pinId: tr.pinId, order: iso(pd.order), now: pd.now, value: iso(pd.value), due: iso(due) });
      if (tr.due < P.H) {
        // annual: the yearly interest was paid out on each anniversary, the last payout is the principal and the stub's interest
        var pay = tr.conv === 'annual' ? tr.amount * (1 + tr.rate * (tr.term - 12 * Math.floor((tr.term - 1) / 12)) / 12) : LP.moves.payout(tr);
        var arrival = C.settlementDate(due, bankId, pb.procDays || 0, banks, R.homeId);
        pays.push({ type: 'mat', source: 'new', tranche: i, bank: tr.bank, bankId: bankId, product: product, amount: pay, rate: tr.rate, t: tr.due,
          maturity: iso(due), arrival: iso(arrival), route: routeOf(bankId).map(nameOf), toHome: !!R.homeId });
      }
    });
    // months with new deposits and their order dates
    var months = {}, order = function (t) { return C.placementDates(P, t); };
    places.forEach(function (p) { (months[p.t] = months[p.t] || []).push(p); });
    var groups = Object.keys(months).map(Number).sort(function (a, b) { return a - b; }).map(function (t) {
      var pd = order(t); return { kind: 'order', t: t, date: iso(pd.order), now: pd.now, value: iso(pd.value), pays: [], places: months[t] };
    });
    var byT = {}; groups.forEach(function (g) { byT[g.t] = g; });
    var alone = {};
    pays.forEach(function (p) {
      var a = C.parseISO(p.arrival), t = 0;
      while (C.cmpDate(order(t).order, a) < 0) t++; // the first order date on or after the arrival
      p.next = t; p.nextOrder = iso(order(t).order);
      if (byT[t]) byT[t].pays.push(p);
      else (alone[p.arrival] = alone[p.arrival] || { kind: 'arrival', date: p.arrival, pays: [] }).pays.push(p);
    });
    Object.keys(alone).forEach(function (d) { groups.push(alone[d]); });
    groups.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.kind === 'arrival' ? -1 : 1; });
    groups.forEach(function (g) {
      g.pays.sort(function (a, b) { return a.arrival < b.arrival ? -1 : a.arrival > b.arrival ? 1 : a.maturity < b.maturity ? -1 : a.maturity > b.maturity ? 1 : a.tranche - b.tranche; });
      g.rows = g.pays.slice();
      if (g.kind !== 'order') return;
      // per bank, in the order the banks first appear: the transfer, then its deposits
      var seen = [], at = {};
      g.places.forEach(function (p) { var key = p.bankId || '#' + p.bank; if (!at[key]) { at[key] = []; seen.push(key); } at[key].push(p); });
      var placed = g.places.reduce(function (s, p) { return s + p.amount; }, 0);
      // the pool before these deposits: the money on the account at the end of the order date, counted by the day
      // (sim.js ordCash); `monthEnd`: the end of the month before, which the lead-0 rule reads
      var before = sim.ordCash[g.t];
      var common = { t: g.t, before: before, placed: placed, floor: P.floor[g.t > 0 ? g.t - 1 : 0], from: { pool: true, giro: pools.giro, tg: pools.tg },
        monthEnd: g.t > 0 ? sim.s[g.t - 1] : P.s0 + g.pays.reduce(function (s, p) { return s + p.amount; }, 0) };
      if (before - placed < -CENT) {
        // the deposits cost more than the money on their order date: only pinned tranches can (sim.js verify, the warning
        // 'order_pins'); `asOf` is that date and `pins` what the group's pinned tranches cost. Listed before the
        // transfers, with the month's income and its one-offs by name.
        var ym = C.ymOf(P.idx0 + g.t);
        g.rows.push(Object.assign({ type: 'income', amount: placed - before, month: C.iso(ym.y, ym.m, 1), inflow: P.inflow[g.t],
          oneoffs: (R.oneoffs || []).filter(function (o) { var d = C.parseISO(o.date); return Math.max(0, C.ymIdx(d.y, d.m) - P.idx0) === g.t; }) }, common,
          { asOf: g.date, pins: g.places.reduce(function (s, p) { return s + (p.pinned ? p.amount : 0); }, 0) }));
      }
      seen.forEach(function (key) {
        var list = at[key], sum = list.reduce(function (s, p) { return s + p.amount; }, 0), first = list[0];
        g.rows.push({ type: 'transfer', t: g.t, amount: sum, from: { pool: true, giro: pools.giro, tg: pools.tg }, bank: first.bank, bankId: first.bankId, via: inbound(first.bankId),
          send: g.date, by: g.value, places: list.map(function (p) { return p.tranche; }) });
        g.rows = g.rows.concat(list);
      });
      // what stays liquid: that pool less the deposits; `buffer` is the month's, which the plan checks at its end
      if (before - placed >= -CENT) g.rows.push(Object.assign({ type: 'remains', amount: before - placed, rate: P.rTG[g.t], buffer: P.floor[g.t], asOf: g.date }, common));
      delete g.places;
    });
    groups.forEach(function (g) { delete g.pays; });
    return { groups: groups, pools: pools };
  }
  // the payout of a new deposit over its whole life (ladder.js trancheTotals), for the conventions other than annual
  function payout(tr) {
    var r = tr.rate, L = tr.term, n = Math.floor((L - 1) / 12), f = L - 12 * n;
    if (tr.conv === 'quarterly') { var q = Math.floor(L / 3); return tr.amount * (Math.pow(1 + r / 4, q) * (1 + r * (L - 3 * q) / 12)); }
    if (tr.conv === 'compound') return tr.amount * (Math.pow(1 + r, n) * (1 + r * f / 12));
    return tr.amount * (1 + r * L / 12);
  }

  /* What in the rows does not fit the plan's own figures, as a list of { code, ... } (empty: everything fits):
       unpaid     a deposit without a transfer to its bank before it in its group, or transfers that add up to less;
       early      a payout listed under an order date it arrives after;
       month      a payout whose arrival lies in another month than the one the simulator counts it in;
       value      a deposit's order or value date that is not core.js placementDates';
       income     chosen deposits of an order date that the money on it does not cover (the `income` row);
       pins       the `income` row of pinned tranches alone, which the money on their order date does not cover (the
                  verification's warning 'order_pins'; the page words that row as the user's own order);
       negative   a `remains` row below zero (derive writes an `income` row instead, so this flags a broken derivation);
       buffer     with a safety lead of 0: the end of the month before less the deposits is below that month's buffer
                  (pins excluded, as in the lead-0 rows of model.js). */
  function audit(P, sim, M) {
    var C = LP.core, out = [];
    M.groups.forEach(function (g) {
      var sent = {};
      g.rows.forEach(function (r) {
        var key = r.bankId || '#' + r.bank;
        if (r.type === 'transfer') sent[key] = (sent[key] || 0) + r.amount;
        if (r.type === 'place') {
          sent[key] = (sent[key] || 0) - r.amount;
          if (!(sent[key] >= -CENT)) out.push({ code: 'unpaid', t: r.t, bank: r.bank, amount: r.amount });
          var pd = C.placementDates(P, r.t);
          if (r.order !== iso(pd.order) || r.value !== iso(pd.value) || g.date !== r.order) out.push({ code: 'value', t: r.t, order: r.order, value: r.value });
        }
        if (r.type === 'mat') {
          if (g.kind === 'order' && r.arrival > g.date) out.push({ code: 'early', t: g.t, arrival: r.arrival, order: g.date, amount: r.amount });
          var a = C.parseISO(r.arrival), m = Math.max(0, C.ymIdx(a.y, a.m) - P.idx0);
          if (m !== r.t) out.push({ code: 'month', arrival: r.arrival, counted: r.t, month: m, amount: r.amount, bank: r.bank });
        }
        var pins = 0; g.rows.forEach(function (x) { if (x.type === 'place' && x.pinned) pins += x.amount; });
        // what the pins alone cannot pay is the warning 'pins'; chosen deposits beside it are 'income'
        if (r.type === 'income') out.push(r.placed - pins < CENT ? { code: 'pins', t: r.t, order: g.date, amount: r.amount } : { code: 'income', t: r.t, order: g.date, amount: r.amount, inflow: r.inflow });
        if (r.type === 'remains' && r.amount < -CENT) out.push({ code: 'negative', t: r.t, amount: r.amount });
        // the lead-0 rule reads the end of the month before (`monthEnd`)
        if ((r.type === 'remains' || r.type === 'income') && P.lead === 0 && r.monthEnd - r.placed + pins < r.floor - CENT) out.push({ code: 'buffer', t: r.t, amount: r.monthEnd - r.placed, floor: r.floor });
      });
    });
    return out;
    function iso(d) { return C.iso(d.y, d.m, d.d); }
  }

  LP.moves = { routes: routes, derive: derive, audit: audit, payout: payout };
})(typeof self !== 'undefined' ? self : globalThis);
