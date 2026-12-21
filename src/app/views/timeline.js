/* ===== views/timeline.js: main chart (month-end balances as stacked areas) ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, $ = A.$, t = A.t, esc = A.esc;
  var bucketOf = V.bucketOf, SERIES = V.SERIES, chart = V.chart, axisStyle = V.axisStyle, tipStyle = V.tipStyle, compact = V.compact, sw = V.sw, toggleLegend = V.toggleLegend; // shared.js

  // ---------- month-end balances of one simulated plan; shared by the main chart and the step-by-step view ----------
  /* Legend entries: the stacked areas, the buffer line, the shortfall. With P only what that plan has: a kind of money that
     is never there, a minimum of zero and a shortfall that never comes are left out. */
  function balanceItems(sim, P) {
    var items = SERIES.map(function (s) { return { key: s[0], name: t(s[1]), color: A.css(s[2]), mark: 'area' }; });
    if (sim && sim.fifo) { items[0].name = t('fre_seriesCash'); items.push({ key: 'transit', name: t('fre_seriesTransit'), color: A.css('--muted'), mark: 'area' }); } // FIFORev: settled bank balances, and money on its way between banks
    items.push({ key: 'floor', name: t('seriesFloor'), color: A.css('--ink'), mark: 'dash' });
    items.push({ key: 'short', name: t('shortfall'), color: A.css('--c-crit'), mark: 'area' });
    if (!sim || !P) return items;
    var some = function (a) { return !!a && Array.prototype.some.call(a, function (x) { return x > 0.5; }); }, has = { giro: true, tg: true, transit: some(sim.transit), floor: some(P.floor), short: sim.firstShort >= 0 };
    has.ex = some(sim.lockedExisting) || P.existing.some(function (e) { return e.amount > 0.5; });
    P.products.forEach(function (p, k) { if (some(sim.lockedByK[k])) has[bucketOf(p.term)] = true; });
    return items.filter(function (it) { return has[it.key]; });
  }
  /* The chart parts of `sim` (a run of LP.sim): x labels (Start, then one per month), the series (stacked areas, buffer
     line, shortfall band) and the tooltip. off: the series hidden in the legend, which the tooltip leaves out. */
  function balances(P, sim, off, chartId) { // chartId: where the chart stands, for the colour of the gaps (the main chart by default)
    var H = P.H, x = [t('start')], data = { giro: [P.giro0], tg: [P.tg0], f1: [0], f2: [0], f3: [0], f4: [0], ex: [0] }, floor = [null], i, k;
    P.existing.forEach(function (e) { data.ex[0] += e.amount; });if(sim.fifo){data.ex[0]=sim.initialLocked;data.transit=[0];}
    for (i = 0; i < H; i++) {
      x.push(A.monthLabel(P.months[i]));
      var liq = sim.s[i];
      data.giro.push(liq > 0 ? Math.round(sim.giro[i]) : 0); data.tg.push(liq > 0 ? Math.round(Math.max(0, sim.tg[i])) : 0);
      var b = { f1: 0, f2: 0, f3: 0, f4: 0 };
      for (k = 0; k < P.products.length; k++) b[bucketOf(P.products[k].term)] += sim.lockedByK[k][i];
      data.f1.push(Math.round(b.f1)); data.f2.push(Math.round(b.f2)); data.f3.push(Math.round(b.f3)); data.f4.push(Math.round(b.f4));
      if(sim.fifo)data.transit.push(Math.round(sim.transit[i]));data.ex.push(Math.round(sim.lockedExisting[i])); floor.push(P.floor[i]);
    }
    var areas = [], a0 = -1;
    for (i = 0; i <= H; i++) { var bad = i < H && !sim.ok[i]; if (bad && a0 < 0) a0 = i; if (!bad && a0 >= 0) { areas.push([{ xAxis: a0 }, { xAxis: i }]); a0 = -1; } }
    var gap = V.ground(chartId || 'chartMain'), fs = V.px('--fs-xs');
    var seriesDefs = sim.fifo ? SERIES.concat([['transit', 'fre_seriesTransit', '--muted']]) : SERIES;
    var nameOf = function (s) { return sim.fifo && s[0] === 'giro' ? t('fre_seriesCash') : t(s[1]); };
    var series = seriesDefs.map(function (s) {
      // each area in its full colour; the top edge is a 1.5 px line of the ground, so neighbours meet at a gap, not a stroke
      return { name: nameOf(s), type: 'line', stack: 'all', symbol: 'none', data: data[s[0]], lineStyle: { width: 1.5, color: gap, join: 'round' }, areaStyle: { color: A.css(s[2]), opacity: 1 }, itemStyle: { color: A.css(s[2]) }, emphasis: { disabled: true } };
    });
    var none = x.map(function () { return null; });
    series.push({ name: t('seriesFloor'), type: 'line', symbol: 'none', data: floor, step: 'end', lineStyle: V.floorLine(), itemStyle: { color: A.css('--ink') }, z: 5 });
    series.push({ name: t('shortfall'), type: 'line', symbol: 'none', data: none, itemStyle: { color: A.css('--c-crit') }, silent: true,
      markArea: { silent: true, itemStyle: { color: A.css('--c-crit-band'), opacity: 1 }, label: { show: areas.length > 0, position: 'insideTop', distance: 8, color: A.css('--crit'), fontFamily: A.css('--font'), fontSize: fs, formatter: t('shortfall') }, data: areas } });
    function tip(ps) {
      var idx = ps[0].dataIndex, tt = idx - 1, html = '<strong>' + esc(x[idx]) + '</strong>', liqSum = 0, lockSum = 0;
      seriesDefs.forEach(function (s, si) { var val = data[s[0]][idx]; if (si < 2) liqSum += val; else if(s[0]!=='transit')lockSum += val; if (val && !off[s[0]]) html += '<br>' + sw(A.css(s[2])) + '<span style="color:' + A.css('--ink-2') + '">' + esc(nameOf(s)) + '</span><strong style="float:right;margin-left:16px">' + A.eur(val) + '</strong>'; });
      html += '<br><span style="color:' + A.css('--ink-2') + '">' + esc(t('g_liq')) + ': ' + A.eur(liqSum) + '<br>' + esc(t('g_lock')) + ': ' + A.eur(lockSum) + '</span>';
      if (tt >= 0) html += '<br><span style="color:' + A.css('--ink-2') + '">' + esc(t('seriesFloor')) + ': ' + A.eur(P.floor[tt]) + '<br>' + esc(t('need')) + ': ' + A.eur(P.need[tt] + P.extraNeed[tt]) + '</span>' + (sim.ok[tt] ? '' : '<br><strong style="color:' + A.css('--crit') + '">' + esc(t('shortfall')) + '</strong>');
      return html;
    }
    return { x: x, none: none, series: series, tip: tip };
  }
  // the chart options around those parts: axes, tooltip, zoom (inside and the slider below) up to index zoomEnd
  function balanceOption(b, legend, zoomEnd) {
    var ax = axisStyle();
    return {
      animation: false, legend: legend, grid: { left: 0, right: 8, top: 24, bottom: 46, containLabel: true },
      xAxis: Object.assign({ type: 'category', boundaryGap: false, data: b.x }, ax, { splitLine: { show: false } }),
      yAxis: Object.assign({ type: 'value' }, ax, { axisLine: { show: false }, axisLabel: Object.assign({}, ax.axisLabel, { formatter: compact }) }),
      tooltip: Object.assign({ trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: A.css('--muted'), width: 1, type: 'solid' } }, formatter: b.tip }, tipStyle()),
      dataZoom: [{ type: 'inside', startValue: 0, endValue: zoomEnd }, V.zoomSlider(zoomEnd)],
      series: b.series
    };
  }

  var mainOff = {};
  function renderMain() {
    var v = A.view;
    var legendOpt = v ? toggleLegend($('chartLegend'), 'chartMain', balanceItems(v.sim, v.P), mainOff) : null; if (!v) $('chartLegend').innerHTML = '';
    var ch = chart('chartMain'); if (!ch) return;
    if (!v) { ch.clear(); return; }
    var P = v.P, sim = v.sim, H = P.H, b = balances(P, sim, mainOff), zoomEnd = sim.Tstar >= 0 && sim.Tstar < H - 13 ? sim.Tstar + 13 : H;
    V.markShort(b.series, P, sim, zoomEnd);
    var opt = balanceOption(b, legendOpt(), zoomEnd); V.yearAxis(ch, P, opt, zoomEnd);
    ch.setOption(opt, true);
  }

  V.renderMain = renderMain; V.balances = balances; V.balanceItems = balanceItems; V.balanceOption = balanceOption;
})();
