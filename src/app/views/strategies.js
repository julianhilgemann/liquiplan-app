/* ===== views/strategies.js: strategy comparison (the optimised ladder and the naive rate maximiser against the benchmark, "all in overnight money") ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var mLabel = V.mLabel, chart = V.chart, axisStyle = V.axisStyle, tipStyle = V.tipStyle, compact = V.compact, sw = V.sw, toggleLegend = V.toggleLegend; // shared.js

  var strat = { mode: 'liq' }, stratOff = { nv: true }; // the naive plan starts switched off: its loss of many months would press the small differences flat
  var STRATS = [['opt', 'leg_opt', '--c-opt', 'str_opt_d'], ['tg', 'leg_tg', '--c-tg', 'str_tg_d'], ['nv', 'leg_naive', '--c-naive', 'str_nv_d']];

  /* How far a plan reaches and how that compares with the benchmark, the same words in the columns, the chart and the
     table. T: the last secured month (0-based, -1 for none), H: the months of the horizon. A plan covered to the end of
     the horizon reaches at least that far, so a difference to it is a bound, and between two such plans it is unknown. */
  function toEnd(T, H) { return T >= H - 1; }
  function months(n, short) { return short ? n + '\u00a0' + t('months_short') : V.monthsText(n); }
  function reachText(T, H, short) { return (toEnd(T, H) ? '≥ ' : '') + months(T + 1, short); }
  // { n: signed months to draw, null when unknown; text } of a plan that reaches T beside one that reaches T0
  function diff(T, T0, H, short) {
    var n = T - T0, a = toEnd(T, H), b = toEnd(T0, H), m = months(Math.abs(n), short);
    if (a && b) return { n: null, text: t('cmp_bothEnd') };
    if (a || b) return { n: n, text: t(n > 0 ? 'cmp_atLeastMore' : 'cmp_atLeastLess', { m: m }) };
    return { n: n, text: n === 0 ? t('cmp_same') : (n > 0 ? '+' : '\u2212') + m };
  }
  V.reachText = reachText; V.diff = diff; V.planOff = stratOff; // scenarios.js; the legend switches a plan in both charts

  function renderStrat() {
    var v = A.view, box = $('strats'); box.innerHTML = '';
    $('strLiq').setAttribute('aria-pressed', strat.mode === 'liq'); $('strTot').setAttribute('aria-pressed', strat.mode === 'tot');
    $('strLiq').onclick = function () { strat.mode = 'liq'; renderStrat(); }; $('strTot').onclick = function () { strat.mode = 'tot'; renderStrat(); };
    var items = STRATS.map(function (s) { return { key: s[0], name: V.planLabel(s[1]), color: A.css(s[2]), mark: 'line' }; });
    // the minimum liquidity is no part of the total wealth: there its entry stays, pale, so that the switch moves nothing
    if (v && v.P.floor.some(function (f) { return f > 0; })) items.push({ key: 'floor', name: t('seriesFloor'), color: A.css('--ink'), mark: 'dash', absent: strat.mode === 'tot' });
    var legendOpt = toggleLegend($('cmpLegend'), 'chartStrat', items, stratOff);
    if (!v) $('cmpLegend').innerHTML = '';
    var P = v && v.P, sims = v ? { opt: v.sim, tg: v.base.tg, nv: v.base.naive } : null, desc = {};
    if (P) { // what the naive plan buys today: the highest rate above overnight money, longer term on ties (as in the simulator)
      var best = null; P.products.forEach(function (pr) { if (!best || pr.rate[0] > best.rate[0] + 1e-12 || (Math.abs(pr.rate[0] - best.rate[0]) <= 1e-12 && pr.term > best.term)) best = pr; });
      desc.opt = v.engine === 'fifo' ? t('fre_strat') : t('str_opt_d'); desc.tg = t('str_tg_d', { r: A.pct(P.rTG[0] * 100) });
      desc.nv = t('str_nv_d', { n: P.naiveReserve, p: best && best.rate[0] > P.rTG[0] ? (V.depName(best.bank, best.label) ? V.depName(best.bank, best.label) + ', ' : '') + best.term + '\u00a0' + t('months_short') + ', ' + A.pct(best.rate[0] * 100) : t('str_nv_none') });
      if (v.engine === 'fifo') { desc.tg += ' ' + t('fre_monthlyRef'); desc.nv += ' ' + t('fre_monthlyRef'); } // the comparison plans stay monthly beside FIFORev's dated plan
    }
    $('strCaps').textContent = P && LP.core.hasBankCaps(P) ? t('bim_naiveUnconstrained') : ''; // once, in the note at the section's end
    STRATS.forEach(function (s) {
      var sm = sims && sims[s[0]], T = sm ? sm.Tstar : null, H = P ? P.H : 0;
      var side = !sm ? '' : s[0] === 'tg' ? t('cmp_yard') : diff(T, sims.tg.Tstar, H).text;
      var reach = !sm ? '' : T < 0 ? t('k_none') : t('str_reach') + ' ' + (toEnd(T, H) ? '≥ ' : '') + mLabel(P, T, true);
      box.appendChild(el('div', { class: 'strat' },
        el('div', { class: 'fig' }, el('span', { class: 'lab' }, el('i', { class: 'key ln', style: 'border-top-color:' + A.css(s[2]) }), el('span', { text: V.planLabel(s[1]) })),
          el('span', { class: 'val' }, sm ? reachText(T, H) : '–', side ? el('span', { class: 'pill neutral', text: side }) : null), el('span', { class: 'sub', text: reach || '\u00a0' })),
        el('ul', { class: 'kvs' }, el('li', { class: 'kv' }, el('span', { class: 'k', text: sm ? V.interestLabel(T, H) : t('k_interest') }), el('span', { class: 'v', text: sm ? A.eur(sm.interestToT) : '–' }))),
        el('p', { class: 'small muted', text: desc[s[0]] || t(s[3], { r: '…', n: A.state.naiveReserve, p: '…' }) })));
    });
    var ch = chart('chartStrat'); if (!ch) return;
    if (!v) { ch.clear(); return; }
    var H = P.H, tot = strat.mode === 'tot', ex0 = 0, x = [t('start')], data = { opt: [], tg: [], nv: [] }, floor = [null], i;
    P.existing.forEach(function (e) { ex0 += e.amount; });
    STRATS.forEach(function (s) { data[s[0]].push(Math.round(tot ? P.s0 + ex0 : P.s0)); });
    for (i = 0; i < H; i++) {
      x.push(A.monthLabel(P.months[i])); floor.push(P.floor[i]);
      STRATS.forEach(function (s) { var sm = sims[s[0]]; data[s[0]].push(Math.round(tot ? sm.s[i] + sm.locked[i]+(sm.transit?sm.transit[i]:0) : sm.s[i])); });
    }
    var ring = V.ground('chartStrat'), ax = axisStyle(), last = 0;
    STRATS.forEach(function (s) { last = Math.max(last, sims[s[0]].Tstar); });
    var zoomEnd = last >= 0 && last < H - 13 ? last + 13 : H, top = 0, low = 0;
    STRATS.forEach(function (s) { data[s[0]].forEach(function (y) { if (y > top) top = y; if (y < low) low = y; }); });
    // a plan that runs far into the red would press the rest flat: the axis ends at most half the top value below zero, on a value line
    var cut = top > 0 && low < -0.5 * top, step = cut ? V.niceStep(1.5 * top / 5) : null, yMin = cut ? -Math.max(1, Math.floor(0.5 * top / step)) * step : null;
    var series = STRATS.map(function (s, si) {
      var c = A.css(s[2]), fs = sims[s[0]].firstShort;
      return { name: V.planLabel(s[1]), type: 'line', symbol: 'none', data: data[s[0]], z: 4 - si, lineStyle: { width: 2, color: c, cap: 'round', join: 'round' }, itemStyle: { color: c }, emphasis: { disabled: true },
        markPoint: fs >= 0 ? { silent: true, symbol: 'circle', symbolSize: 10, itemStyle: { color: c, borderColor: ring, borderWidth: 2 }, label: { show: false }, data: [{ coord: [fs + 1, data[s[0]][fs + 1]] }] } : undefined };
    });
    if (!tot) series.push({ name: t('seriesFloor'), type: 'line', symbol: 'none', data: floor, step: 'end', lineStyle: V.floorLine(), itemStyle: { color: A.css('--ink') }, z: 5 });
    var opt = {
      animation: false, legend: legendOpt(), grid: { left: 0, right: 8, top: 28, bottom: 46, containLabel: true },
      xAxis: Object.assign({ type: 'category', boundaryGap: false, data: x }, ax, { splitLine: { show: false } }),
      yAxis: Object.assign({ type: 'value', min: yMin, max: cut ? function (x) { return Math.ceil(x.max / step) * step; } : null, interval: step, name: t(tot ? 'str_axis_tot' : 'str_axis_liq'), nameLocation: 'end', nameTextStyle: { color: A.css('--muted'), fontFamily: A.css('--font'), fontSize: V.px('--fs-xs'), align: 'left' } }, ax, { axisLine: { show: false }, axisLabel: Object.assign({}, ax.axisLabel, { formatter: compact }) }),
      tooltip: Object.assign({ trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: A.css('--muted'), width: 1, type: 'solid' } }, formatter: function (ps) {
        var idx = ps[0].dataIndex, tt = idx - 1, html = '<strong>' + esc(x[idx]) + '</strong>';
        STRATS.forEach(function (s) { if (stratOff[s[0]]) return; var sm = sims[s[0]], bad = tt >= 0 && !sm.ok[tt];
          html += V.tipRow(sw(A.css(s[2]), true), V.planLabel(s[1]) + (bad ? ', ' + t('shortfall') : ''), A.eur(data[s[0]][idx])); });
        if (!tot && tt >= 0 && !stratOff.floor) html += V.tipRow('', t('seriesFloor'), A.eur(P.floor[tt]));
        return html;
      } }, tipStyle()),
      dataZoom: V.zooms(zoomEnd),
      series: series
    };
    V.yearAxis(ch, P, opt, zoomEnd);
    ch.setOption(opt, true);
  }

  $('cmpLegend').addEventListener('click', function () { V.renderScen(); }); // after the entry's own click has switched the plan in the line chart
  V.renderStrat = renderStrat;
})();
