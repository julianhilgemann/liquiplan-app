/* ===== selftest.js: the consistency check (solver, simulator and Excel export checked against each other); its place is the last group of the inputs (ui/drawer.js) ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, $ = A.$, el = A.el, t = A.t;
  var xlsxCtx = A.xlsxCtx; // export.js

  A.selftest = async function () {
    var box = $('tests'), btn = $('btnSelftest'), pass = 0, total = 0;
    box.innerHTML = ''; btn.disabled = true;
    setTimeout(function () { btn.scrollIntoView({ block: 'start' }); }, 0); // the rows appear below the button
    /* A row: its state and its words. The words are functions, so that the rows on screen can be written again in the other
       language (A.selftest.words). Texts are taken from t() inside them, never before. */
    var rows = [];
    function write(r) { r.st.className = 'pill ' + (r.state === 'st_run' ? 'warn' : r.state === 'st_fail' ? 'bad' : 'ok'); r.st.textContent = r.count || t(r.state); r.tx.textContent = r.say(); }
    function row(r, tag) { r.st = el('span'); r.tx = el(tag); rows.push(r); box.appendChild(el('div', null, r.st, r.tx)); write(r); return r; }
    A.selftest.words = function () { rows.forEach(write); };
    function line(say) { var r = row({ state: 'st_run', say: say }, 'span'); return { done: function (ok, say) { total++; if (ok) pass++; r.state = ok ? 'st_pass' : 'st_fail'; if (say) r.say = say; write(r); } }; }
    function lab(P, T) { return LP.views.monthsText(T + 1) + (T < 0 ? '' : ' (' + A.monthLabel(P.months[Math.min(P.H - 1, T)]) + ')'); }
    function months(r) { return LP.views.monthsText(r.sim.Tstar + 1); }
    // a changed input or Optimieren stops whatever the solver is doing (cancelAll): the step that was running is done again
    async function solve(state) {
      state = A.normalize(JSON.parse(JSON.stringify(state)));
      for (;;) { try { return await A.solveState(state, null, 0.5); } catch (e) { if (!e || e.message !== 'cancelled') throw e; } }
    }
    var results = {};
    async function example(id) { // a function of its own: the rows keep this example's values
      var l1 = line(function () { return t('st_sim', { p: t('p_' + id), m: '…' }); }), r = await solve(LP.presets[id]());
      results[id] = r;
      l1.done(r.ver.ok && r.sim.Tstar >= r.res.T, function () { return t('st_sim', { p: t('p_' + id), m: lab(r.P, r.sim.Tstar) }); });
      var l2 = line(function () { return ''; }); l2.done(r.ver.ok && r.sim.Tstar >= r.base.tg.Tstar, function () { return t('st_tg', { p: t('p_' + id), a: lab(r.P, r.sim.Tstar), b: lab(r.P, r.base.tg.Tstar) }); });
    }
    try {
      for (var i = 0; i < LP.presetIds.length; i++) await example(LP.presetIds[i]);
      var o = await solve(LP.presets.g()), z = results.zinsfalle;
      line(function () { return ''; }).done(o.ver.ok && z.ver.ok && z.sim.Tstar >= o.sim.Tstar, function () { return t('st_trap', { a: months(o), b: months(z) }); });
      var lp = line(function () { return t('st_monoP', { a: '…', b: '…' }); }), sp = LP.presets.g();
      sp.products.push({ id: 'pX', term: 15, rate: 3.6, bank: 'Bank E', min: 1000, max: 0, conv: 'simple', on: true });
      var rp = await solve(sp); lp.done(rp.ver.ok && rp.sim.Tstar >= o.sim.Tstar, function () { return t('st_monoP', { a: months(o), b: months(rp) }); });
      var li = line(function () { return t('st_monoI', { a: '…', b: '…' }); }), si = LP.presets.g();
      si.oneoffs.push({ id: 'oX', date: '2027-09-15', amount: 6000, label: 'Zufluss' });
      var ri = await solve(si); li.done(ri.ver.ok && ri.sim.Tstar >= o.sim.Tstar, function () { return t('st_monoI', { a: months(o), b: months(ri) }); });
      // a safety lead of 0 months (issue 17): the demo's deposits are paid from the month before (sim.js orderGap), the plan passes
      var l0 = line(function () { return t('st_lead0', { p: t('p_demo'), n: '…', a: '…' }); }), s0 = LP.presets.demo(); s0.lead = 0;
      var r0 = await solve(s0), m0 = 0, ok0 = r0.ver.ok && r0.P.lead === 0 && r0.sim.Tstar >= r0.res.T;
      for (var t0 = 0; t0 <= r0.res.T; t0++) if (r0.sim.place[t0] > 0) { m0++; if (r0.sim.orderGap[t0] > 0.005) ok0 = false; }
      l0.done(ok0 && m0 > 0, function () { return t('st_lead0', { p: t('p_demo'), n: m0, a: lab(r0.P, r0.sim.Tstar) }); });
      // the limit on new deposits: example G with at most four, and a limit with room to spare, which must leave the plan as it is
      var nF = o.res.placements.length, lm = line(function () { return t('st_max', { p: t('p_g'), n: 4, k: '…', a: '…', f: nF, b: months(o) }); }), sm = LP.presets.g();
      sm.trancheCap = { on: true, max: 4 };
      var rm = await solve(sm);
      lm.done(rm.ver.ok && rm.res.placements.length <= 4 && rm.sim.Tstar <= o.sim.Tstar && rm.sim.Tstar >= rm.base.tg.Tstar, function () { return t('st_max', { p: t('p_g'), n: 4, k: rm.res.placements.length, a: months(rm), f: nF, b: months(o) }); });
      var lf = line(function () { return t('st_maxFree', { n: nF + 5, k: '…' }); }), sf = LP.presets.g();
      sf.trancheCap = { on: true, max: nF + 5 };
      var rf = await solve(sf);
      lf.done(rf.ver.ok && JSON.stringify(rf.res.placements) === JSON.stringify(o.res.placements), function () { return t('st_maxFree', { n: nF + 5, k: rf.res.placements.length }); });
      /* the workbook of example G, read back: interest (Liquidity!E) and closing balance (N) in every month, and in every
         month with deposits the money at the end of the order date (AC) and what the deposits exceed it by (AF), against
         the simulation. G starts on 30 November, so a day before the first plan month is counted too and month 0's
         deposits are ordered "now". */
      var lxd = line(function () { return t('st_xlsxDay', { i: '…', d: '…', o: '…', e: '…' }); });
      try {
        await A.xlsxLibs();
        var bd = await LP.xlsx.build(xlsxCtx({ P: o.P, sim: o.sim, res: o.res, base: o.base, scen: {} }, A.normalize(LP.presets.g())), window.ExcelJS, window.JSZip);
        var wbd = new window.ExcelJS.Workbook(); await wbd.xlsx.load(bd.data);
        var wsd = wbd.getWorksheet('Liquidity'), dI = 0, dS = 0, n;
        var cached = function (a) { var x = wsd.getCell(a).value; x = x && typeof x === 'object' ? x.result : x; return x == null ? 0 : x; }; // a cached 0 reads back as undefined
        var dO = 0, nO = 0;
        for (n = 0; n < o.P.H; n++) {
          dI = Math.max(dI, Math.abs(cached('E' + (6 + n)) - o.sim.intTG[n])); dS = Math.max(dS, Math.abs(cached('N' + (6 + n)) - o.sim.s[n]));
          if (cached('AD' + (6 + n)) > 0) { nO++; dO = Math.max(dO, Math.abs(cached('AC' + (6 + n)) - o.sim.ordCash[n]), Math.abs(cached('AF' + (6 + n)) - o.sim.ordGap[n])); }
        }
        var reachD = cached('F2'), expD = o.sim.firstShort >= 0 ? o.sim.firstShort : o.P.H;
        lxd.done(!!wbd.getWorksheet('Days') && nO > 0 && dI <= 0.01 && dS <= 0.01 && dO <= 0.01 && reachD === expD,
          function () { return t('st_xlsxDay', { i: A.eur2(dI), d: A.eur2(dS), o: A.eur2(dO) + ' (' + nO + ')', e: reachD + ' = ' + expD }); });
      } catch (e4) { lxd.done(false, function () { return t('st_xlsxDay', { i: '–', d: '–', o: '–', e: String(e4 && e4.message || e4) }); }); }
      // the ladder spreadsheet, read back: per month the tranches' closing balances add up to the locked capital, the cash lines match
      var lq = line(function () { return t('lx_st', { d: '…', n: '…' }); });
      try {
        var lb = await LP.ladderXlsx.build(A.ladderCtx({ P: o.P, sim: o.sim }), window.ExcelJS), lw = new window.ExcelJS.Workbook(); await lw.xlsx.load(lb.data);
        var ms = lw.worksheets[1], RW = LP.ladderXlsx.ROWS, c0 = LP.ladderXlsx.C0, nM = lb.schedule.M, dev = 0, chk = true;
        var eopRows = lb.schedule.rows.map(function (rw, i) { return lb.rows.blockRow[i] + 1 + rw.lines.indexOf('eop'); });
        var num = function (r, k) { var x = ms.getCell(r, c0 + k).value; x = x && typeof x === 'object' ? x.result : x; return typeof x === 'number' ? x : 0; }; // a cached 0 reads back as undefined
        for (n = 0; n < o.P.H; n++) {
          if (n >= nM) { dev = Math.max(dev, Math.abs(o.sim.locked[n]), Math.abs(o.sim.place[n]), Math.abs(o.sim.trCash[n])); continue; } // nothing after the last maturity
          var sumE = eopRows.reduce(function (a, r) { return a + num(r, n); }, 0);
          dev = Math.max(dev, Math.abs(sumE - o.sim.locked[n]), Math.abs(num(RW.eop, n) - o.sim.locked[n]), Math.abs(-num(RW.cPl, n) - o.sim.place[n]),
            Math.abs(num(RW.cRep, n) + num(RW.cInt, n) - o.sim.trCash[n]), Math.abs(num(RW.int, n) + num(RW.cap, n) - o.sim.intFG[n]));
          if (num(RW.chk, n) !== 0) chk = false;
        }
        lq.done(dev <= 0.01 && chk && eopRows.length === o.sim.tranches.length, function () { return t('lx_st', { d: A.eur2(dev), n: nM }); });
      } catch (e3) { lq.done(false, function () { return t('lx_st', { d: '–', n: String(e3 && e3.message || e3) }); }); }
    } catch (e2) { line(function () { return String(e2 && e2.message || e2); }).done(false); }
    row({ state: pass === total ? 'st_pass' : 'st_fail', count: pass + '/' + total, say: function () { return t('st_done', { p: pass, n: total }); } }, 'strong');
    btn.disabled = false; A.toast(t('st_done', { p: pass, n: total }), pass !== total); // the last row can be far below the button, and the drawer closed
    return { pass: pass, total: total };
  };
})();
