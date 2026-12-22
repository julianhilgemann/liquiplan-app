/* ===== views/actions.js: action list (what to do, and when) ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var trancheDates = V.trancheDates, trancheTotals = V.trancheTotals; // ladder.js
  var trancheBank = V.trancheBank; // shared.js

  /* An account of a FIFORev plan in words (views/fiforev-result.js gives references, so that a change of language needs no
     new calculation): the bank, with "Tagesgeld" for its overnight account, with the product's name and term for a new deposit; the current
     account the engine adds when no bank holds it is "Girokonto". Without a reference, the engine's own text. */
  function freAccount(ref, fallback) {
    if (!ref) return fallback == null || fallback === '' ? '–' : String(fallback);
    var bank = ref.bank == null ? t('fre_nameGiro') : ref.bank;
    if (ref.savings) return ref.bank == null ? t('fre_nameSavings') : V.depName(bank, t('fre_nameSavings'));
    if (ref.product) return V.depName(bank, ref.product.label) + (ref.product.term ? ', ' + ref.product.term + '\u00a0' + t('months_short') : '');
    return bank;
  }
  V.freAccount = freAccount;

  function buildActions(v) {
    var P = v.P, sim = v.sim, out = [];
    if (v.engine === 'fifo') return v.plannedActions.map(function (r) { // FIFORev: dated instructions; from/to keep the engine's own words for the JSON export
      var d = C.parseISO(r[0]), type = r[1] === 'placement' ? 'place' : r[1] === 'maturity' ? 'mat' : r[1] === 'top up funds' ? 'top-up' : r[1], meta = r[7] || {};
      var from = freAccount(meta.fromRef, r[2]), to = meta.external ? t('fre_outside') : freAccount(meta.toRef, r[3]), via = (meta.viaRefs || []).map(function (x) { return freAccount(x); }).join(' → ');
      if (via && !meta.external) to = t('fre_via', { p: to, v: via });
      return Object.assign({ type: type, action: r[1], sort: d, when: A.dateStr(d, false), date: r[0], amount: r[4], rate: r[5] == null ? null : r[5] / 100, product: to, bank: from, from: r[2], to: r[3], due: '', locked: r[6] }, meta,
        { text: t('fre_action_' + type) + ' ' + A.eur2(r[4]) + ', ' + from + (to !== '–' ? ' → ' + to : '') });
    });
    sim.tranches.forEach(function (tr) {
      var d = trancheDates(P, tr), tot = trancheTotals(tr);
      if (tr.kind !== 'existing') {
        var label = String((P.products[tr.k] || {}).label || '').trim(), name = trancheBank(P, tr); // name: bank and product name, for the sentences
        var kind = t('fg') + ' ' + tr.term + '\u00a0' + t('months_short');
        var prod = kind + (label ? ', ' + label : ''); // the table's Product column, beside its Bank column
        out.push({ type: 'place', sort: d.order, pinned: tr.pinned, when: d.now ? t('a_now', { d: A.dateStr(d.order, true) }) : t('a_until', { d: A.dateStr(d.order, true) }),
          text: t('a_place', { a: A.eur(tr.amount), L: tr.term, b: name || '–', r: A.pct(tr.rate * 100), d: A.dateStr(d.due) }),
          amount: tr.amount, product: prod, kind: kind, label: label, bank: tr.bank, rate: tr.rate, due: A.dateStr(d.due) });
        if (tr.due < P.H) { var pay = tr.conv === 'annual' ? tr.amount * (1 + tr.rate * (tr.term - 12 * Math.floor((tr.term - 1) / 12)) / 12) : tot.payout;
          out.push({ type: 'mat', sort: d.due, when: A.dateStr(d.due, true), text: t('a_mature', { p: kind + ' (' + (name || '–') + ')', a: A.eur2(pay) }), amount: pay, product: prod, bank: tr.bank, rate: tr.rate, due: '' }); }
      } else if (tr.due < P.H && d.due) out.push({ type: 'mat', sort: d.due, when: A.dateStr(d.due, true), text: t('a_matEx', { l: tr.label || t('d_existing'), b: tr.bank || '–', a: A.eur2(tr.final==null?tot.payout:tr.final) }),
        amount: tr.final==null?tot.payout:tr.final, product: tr.label && tr.label !== tr.bank ? tr.label : t('seriesEx'), bank: tr.bank, rate: tr.rate, due: '' });
    });
    out.sort(function (a, b) { return C.cmpDate(a.sort, b.sort) || (a.type === 'mat' ? -1 : 1); });
    return out;
  }
  var shown = null; // the result whose list is on screen
  function renderActions() {
    var v = A.view, box = $('acts'), st = $('actStanding'), fifo = !!v && v.engine === 'fifo'; box.innerHTML = ''; st.innerHTML = '';
    $('actNote').textContent = fifo ? t('fre_actionNote') : ''; $('actCount').textContent = ''; st.classList.toggle('hide', !v || fifo);
    if (!v) { box.appendChild(el('div', { class: 'empty', text: A.lastError ? t('v_hint') : A.busy ? V.busyText() : t('k_notRun') })); return; }
    // the one task that comes back every month, above the dated ones; FIFORev lists its transfers one by one
    var P = v.P, prev = C.ymOf(P.idx0 - 1), d0 = C.penultimateBusinessDay(prev.y, prev.m), mi = 0;
    if (C.cmpDate(d0, P.start) < 0) { var cur = C.ymOf(P.idx0); d0 = C.penultimateBusinessDay(cur.y, cur.m); mi = Math.min(1, P.H - 1); }
    if (!fifo) st.appendChild(el('ul', { class: 'kvs plain lg' }, el('li', { class: 'kv' },
      el('span', { class: 'k' }, el('span', { text: t('a_standing') }), el('small', { html: esc(t('a_standingBy', { d: A.dateStr(d0, true).replace(' ', '\u00a0'), t: '{t}' })).replace('{t}', function () { return A.term('t1', t('a_takes')); }) })), // the term explains itself where the sentence uses it
      el('span', { class: 'v', text: A.eur(P.outflow[mi]) }))));
    // one table, grouped by date: a header row per date with its sums, then one row per action in fixed columns
    var groups = [], g = null, n = 0, end = null, showMat = $('actShowMat').checked;
    buildActions(v).forEach(function (a) {
      if (a.type === 'mat' && !showMat) return;
      if (!g || g.when !== a.when) { g = { when: a.when, items: [] }; groups.push(g); }
      g.items.push(a); n++; end = a.sort;
    });
    if (n > 1) $('actCount').textContent = t('a_count', { n: n, m: A.monthLabel(end, true) }); // how far the list goes below what the frame shows
    if (!groups.length) { box.appendChild(el('div', { class: 'empty', text: t('a_none') })); return; }
    // the amount comes last, right-aligned under the sum of its group; the classes place the cells on a phone (actions.css)
    var cols = fifo ? [['c_type', 'l'], ['fre_from', 'l'], ['fre_to', 'l'], ['c_rate', ''], ['fre_locked', ''], ['c_amount', '']]
      : [['c_type', 'l'], ['c_product', 'l'], ['c_bank', 'l'], ['c_rate', ''], ['c_due', ''], ['c_amount', '']];
    var tbl = el('table', { class: 'tbl acts-tbl' + (fifo ? ' fifo' : '') });
    tbl.appendChild(el('thead', null, el('tr', null, cols.map(function (c,i) { return el('th', { class: c[1], scope: 'col', text: t(c[0]) }); }))));
    groups.forEach(function (gr) {
      var sp = 0, sm = 0, np=0, nm=0; gr.items.forEach(function (a) { if (a.type === 'place') {sp += a.amount;np++;} else if(a.type==='mat') {sm += a.amount;nm++;} });
      var sum = [(fifo?np>1:sp) ? t('sum_place', { a: A.money(sp) }) : '', (fifo?nm>1:sm) ? t('sum_mat', { a: A.money(sm) }) : ''].filter(Boolean).join(', ');
      var body = el('tbody', null, el('tr', { class: 'grp' }, el('td', { colspan: 3 }, el('span', { class: 'grp-when', text: gr.when })), el('td', { colspan: 3, text: sum })));
      gr.items.forEach(function (a) {
        var end = fifo ? (a.locked == null ? '' : A.money(a.locked)) : a.due;
        var cell = function (cls, val) { return el('td', { class: cls + (val ? '' : ' nil'), text: val || '–' }); };
        var last = cell('end', end); last.setAttribute('data-l', t(cols[4][0]));
        body.appendChild(el('tr', { class: a.type },
          el('td', { class: 'l' }, el('span', { class: a.type === 'place' && !a.pinned ? null : 'tag', text: fifo ? t('fre_action_' + a.type) : t(a.type === 'mat' ? 't_mature' : a.pinned ? 't_pinned' : 't_place') })), // the usual kind is plain text
          cell('l p', fifo ? a.bank : a.product), cell('l to', fifo ? a.product : a.bank), cell('', a.rate ? A.pct(a.rate * 100) : ''), last,
          el('td', { class: 'amt', text: A.money(a.amount) })));
      });
      tbl.appendChild(body);
    });
    box.appendChild(tbl);
    if (shown !== v) { shown = v; box.scrollTop = 0; } // a new plan is read from its first date
  }

  A.renderActions = renderActions; A.buildActions = buildActions;

  V.buildActions = buildActions; V.renderActions = renderActions;
})();
