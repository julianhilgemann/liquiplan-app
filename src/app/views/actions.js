/* ===== views/actions.js: action list (what to do, and when) ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t, esc = A.esc;

  /* An account of a FIFORev plan in words (views/fiforev-result.js gives references, so that a change of language needs no
     new calculation): the bank, "· Tagesgeld" for its overnight account, "· product · term" for a new deposit; the current
     account the engine adds when no bank holds it is "Girokonto". Without a reference, the engine's own text. */
  function freAccount(ref, fallback) {
    if (!ref) return fallback == null || fallback === '' ? '–' : String(fallback);
    var bank = ref.bank == null ? t('fre_nameGiro') : ref.bank;
    if (ref.savings) return ref.bank == null ? t('fre_nameSavings') : V.depName(bank, t('fre_nameSavings'));
    if (ref.product) return V.depName(bank, ref.product.label) + (ref.product.term ? ' · ' + ref.product.term + ' ' + t('months_short') : '');
    return bank;
  }
  V.freAccount = freAccount;

  /* The action list of either method, in reading order: { type, when, sort, text, amount, rate, … }. `type` is one of
     FIFORev's kinds (place, mat, transfer, top-up, withdrawal, closure, remains); the optimiser's plan uses place, mat,
     transfer and remains, and `income` with a neutral tag where the deposits of a month need that month's own income
     (milpActions); with the order-date rule `income` is a pinned tranche that the money on its order date does not cover
     (`pinGap`, a warning tag). The page groups consecutive rows with the same `when`. */
  function buildActions(v) {
    if (v.engine === 'fifo') return v.plannedActions.map(function (r) { // FIFORev: dated instructions; from/to keep the engine's own words for the JSON export
      var d = C.parseISO(r[0]), type = r[1] === 'placement' ? 'place' : r[1] === 'maturity' ? 'mat' : r[1] === 'top up funds' ? 'top-up' : r[1], meta = r[7] || {};
      var from = freAccount(meta.fromRef, r[2]), to = meta.external ? t('fre_outside') : freAccount(meta.toRef, r[3]), via = (meta.viaRefs || []).map(function (x) { return freAccount(x); }).join(' → ');
      if (via && !meta.external) to = t('fre_via', { p: to, v: via });
      return Object.assign({ type: type, action: r[1], sort: d, when: A.dateStr(d, false), date: r[0], amount: r[4], rate: r[5] == null ? null : r[5] / 100, product: to, bank: from, from: r[2], to: r[3], due: '', locked: r[6] }, meta,
        { text: t('fre_action_' + type) + ' ' + A.eur2(r[4]) + ' · ' + from + (to !== '–' ? ' → ' + to : '') });
    });
    return milpActions(v);
  }
  /* The optimiser's plan as rows of the same kinds as FIFORev's (moves.js derives them from the plan and the routes of
     the run's inputs): per order date the payouts there by then, per bank the transfer and its deposits, and what stays
     liquid. from/to and the lines of `dates` are the table's words; product, bank and due keep their meaning from before
     for the export. */
  function milpActions(v) {
    var P = v.P, M = LP.moves.derive(P, v.sim, v.routes || LP.moves.routes(A.state)), out = [], day = function (s) { return A.dateStr(C.parseISO(s)); };
    var pool = t('mv_pool', { g: V.depName(M.pools.giro, t('fre_nameGiro')), o: V.depName(M.pools.tg, t('fre_nameSavings')) });
    var via = function (p, list) { return list && list.length ? t('fre_via', { p: p, v: list.join(' → ') }) : p; };
    // a new deposit as freAccount writes it, with the term kept on one line ("36 M")
    var account = function (bank, p) { return V.depName(bank == null ? t('fre_nameGiro') : bank, p.label || t('fg')) + (p.term ? ' · ' + p.term + '\u00a0' + t('months_short') : ''); };
    var sentence = function (type, a, from, to) { return t('fre_action_' + type) + ' ' + a + ' · ' + from + ' → ' + to; };
    M.groups.forEach(function (g) {
      var gd = C.parseISO(g.date), when = g.kind !== 'order' ? A.dateStr(gd, true) : t(g.now ? 'a_now' : 'a_until', { d: A.dateStr(gd, true) });
      g.rows.forEach(function (r) {
        var row = { type: r.type, sort: gd, when: when, date: g.date, amount: r.amount, rate: r.rate == null ? null : r.rate }, deposit;
        if (r.type === 'mat') {
          deposit = r.source === 'existing' ? V.depName(r.bank, r.label || t('d_existing')) : account(r.bank, r.product);
          var dest = V.depName(r.toHome ? M.pools.giro : '', t('fre_nameGiro'));
          Object.assign(row, { from: deposit, to: via(dest, r.toHome ? r.route.slice(0, -1) : r.route), via: r.toHome ? r.route.slice(0, -1) : r.route, maturity: r.maturity, arrival: r.arrival,
            dates: [t('mv_dDue', { d: day(r.maturity) }), t('mv_dArrive', { d: day(r.arrival) })], bank: r.bank, due: '',
            product: r.source === 'existing' ? (r.label && r.label !== r.bank ? r.label : t('seriesEx')) : t('fg') + ' ' + r.product.term + ' ' + t('months_short') + (r.product.label ? ' · ' + r.product.label : '') });
          row.text = sentence('mat', A.eur2(r.amount), row.from, row.to);
        } else if (r.type === 'transfer') {
          Object.assign(row, { from: pool, to: via(r.bank || '–', r.via), via: r.via, bank: r.bank, send: r.send, by: r.by, dates: [t('mv_dSend', { d: day(r.send) }), t('mv_dBy', { d: day(r.by) })] });
          row.text = sentence('transfer', A.eur(r.amount), row.from, row.to);
        } else if (r.type === 'place') {
          deposit = V.depName(r.bank, r.product.label);
          Object.assign(row, { pinned: r.pinned, from: r.bank || '–', to: account(r.bank, r.product), order: r.order, value: r.value, maturity: r.due,
            dates: [t('mv_dValue', { d: day(r.value) }), t('mv_dDue', { d: day(r.due) })], bank: r.bank, due: day(r.due),
            product: t('fg') + ' ' + r.product.term + ' ' + t('months_short') + (r.product.label ? ' · ' + r.product.label : ''),
            text: t('mv_place', { a: A.eur(r.amount), L: r.product.term, b: deposit || '–', r: A.pct(r.rate * 100), d: day(r.due) }) });
        } else if (r.type === 'remains') {
          // the money on the account at the end of the order date less the deposits (moves.js)
          Object.assign(row, { from: pool, to: t('mv_stay'), asOf: r.asOf, buffer: r.buffer,
            // the plan checks the buffer at the month's end, after the month's income; what stays until then may be less
            dates: [t('mv_dOrderCash', { d: day(r.asOf) }), t('mv_dRemains')].concat(r.amount < r.buffer - 0.005 ? [t('mv_dBuffer', { b: A.eur(r.buffer) })] : []) });
          row.text = sentence('remains', A.eur2(r.amount), row.from, row.to);
        } else if (r.type === 'income') {
          /* Only pinned tranches can cost more than the money on their order date (sim.js verify, warning 'order_pins'):
             the user's own order, which the money on the account does not cover on that date */
          var od = day(r.asOf);
          Object.assign(row, { pinGap: true, from: t('mv_pinFrom', { d: od }), to: t('mv_pinTo'), asOf: r.asOf, before: r.before, pins: r.pins,
            dates: [t('mv_pinOwn'), t('mv_pinHad', { b: A.eur2(r.before) })],
            text: t('mv_pinText', { a: A.eur2(r.amount), d: od }) });
        }
        out.push(row);
      });
    });
    return out;
  }
  function renderActions() {
    var v = A.view, box = $('acts'), st = $('actStanding'); box.innerHTML = ''; st.innerHTML = '';
    if (!v) { st.classList.add('hide'); box.appendChild(el('div', { class: 'empty', text: A.lastError ? t('v_hint') : A.busy ? V.busyText() : t('k_notRun') })); return; }
    st.classList.remove('hide');
    // the monthly transfer: on the first order date that is not "now" (core.js placementDates), the need of that month
    var P = v.P, pd = C.placementDates(P, 0), d0 = pd.order, mi = 0;
    if (pd.now) { d0 = C.placementDates(P, 1).order; mi = Math.min(1, P.H - 1); }
    st.innerHTML = A.term('t1', 'T+1') + ' · ' + esc(t('a_standing', { d: A.dateStr(d0, true), a: A.eur(P.outflow[mi]) }));
    if(v.engine==='fifo')st.textContent=t('fre_actionNote');
    // one table, grouped by date: a header row per date with its sums, then one row per action in fixed columns
    var groups = [], g = null, showMat = $('actShowMat').checked;
    buildActions(v).forEach(function (a) {
      if (a.type === 'mat' && !showMat) return;
      if (!g || g.when !== a.when) { g = { when: a.when, items: [] }; groups.push(g); }
      g.items.push(a);
    });
    if (!groups.length) { box.appendChild(el('div', { class: 'empty', text: t('a_none') })); return; }
    // the same columns for both methods; the last one holds FIFORev's locked total or the optimiser's dates
    var fifo = v.engine === 'fifo', cols = [['c_type', 'l'], ['c_amount', ''], ['fre_from', 'l'], ['fre_to', 'l'], ['c_rate', ''], [fifo ? 'fre_locked' : 'mv_c_dates', '']];
    var tbl = el('table', { class: 'tbl acts-tbl' + (fifo ? '' : ' acts-milp') }), body = el('tbody');
    tbl.appendChild(el('thead', null, el('tr', null, cols.map(function (c,i) { return el('th', { class: c[1], scope: 'col', text: t(c[0]) }); }))));
    groups.forEach(function (gr) {
      var sp = 0, sm = 0, np=0, nm=0; gr.items.forEach(function (a) { if (a.type === 'place') {sp += a.amount;np++;} else if(a.type==='mat') {sm += a.amount;nm++;} });
      var sum = [(!fifo?sp:np>1) ? t('sum_place', { a: fifo?A.eur2(sp):A.eur(sp) }) : '', (!fifo?sm:nm>1) ? t('sum_mat', { a: fifo?A.eur2(sm):A.eur(sm) }) : ''].filter(Boolean).join(' · ');
      body.appendChild(el('tr', { class: 'grp' }, el('td', { colspan: cols.length }, el('span', { class: 'grp-when', text: gr.when }), el('span', { class: 'grp-sum', text: sum }))));
      gr.items.forEach(function (a) {
        // whole euros for the optimiser's deposits and the transfers that pay them; cents for payouts and what remains
        var cents = fifo || a.type === 'mat' || a.type === 'remains' || a.type === 'income';
        body.appendChild(el('tr', { class: a.type },
          el('td', { class: 'l', 'data-l': t('c_type') }, el('span', { class: a.pinGap ? 'tag tag-warn' : 'tag', text: t(a.pinGap ? 'mv_pinShort' : 'fre_action_' + a.type) }), a.pinned ? el('span', { class: 'tag', text: t('t_pinned') }) : null),
          el('td', { class: 'amt', 'data-l': t('c_amount'), text: cents ? A.eur2(a.amount) : A.eur(a.amount) }),
          el('td', { class: 'l', 'data-l': t('fre_from'), text: fifo ? a.bank : a.from || '–' }),
          el('td', { class: 'l', 'data-l': t('fre_to'), text: fifo ? a.product : a.to || '–' }),
          el('td', { 'data-l': t('c_rate'), text: a.rate ? A.pct(a.rate * 100) : '–' }),
          fifo ? el('td', { 'data-l': t(cols[5][0]), text: A.eur2(a.locked) })
            : el('td', { class: 'dates', 'data-l': t(cols[5][0]) }, (a.dates || ['–']).map(function (s) { return el('span', { class: a.type === 'remains' || a.type === 'income' ? 'mv-text' : null, text: s }); }))));
      });
    });
    tbl.appendChild(body); box.appendChild(tbl);
  }

  A.renderActions = renderActions; A.buildActions = buildActions;

  V.buildActions = buildActions; V.renderActions = renderActions;
})();
