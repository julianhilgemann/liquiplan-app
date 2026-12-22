/* ===== views/timeline.js: month-end balances as stacked areas, a step per month as in the
   timeline (zeitachse.js), the chart of the step-by-step view ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, $ = A.$, t = A.t, esc = A.esc;
  var bucketOf = V.bucketOf, SERIES = V.SERIES, chart = V.chart, axisStyle = V.axisStyle, tipStyle = V.tipStyle, compact = V.compact, sw = V.sw; // shared.js

  // ---------- month-end balances of one simulated plan ----------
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
  /* The stacked areas, drawn by the timeline's rule (zeitachse.js, band 1): a month is the slot from index j - 1 to j at the
     height of its month-end balance. Between two areas runs a hairline of the ground, only where the lower one is at least
     2 px thick, and finer where a month is narrower than 6 px. ECharts' own stepped areas drop steps under a pixel, which
     frays the edges of a long plan, so one custom series draws them all, asked again at every zoom, change of the value
     axis and switch in the legend. rows: bottom to top, each { key, color, data }; look.opacity: of the areas. */
  function stack(rows, x, off, ground, look) {
    return { name: '__stack', type: 'custom', silent: true, clip: true, z: 2, itemStyle: { color: ground }, data: x.map(function (l, j) { return [j, 0]; }),
      renderItem: function (params, api) {
        if (params.dataIndexInside) return null; // the first month in view draws the whole picture
        var n = x.length, box = params.coordSys, X = [], cum = [], areas = [], edges = [], j, Y = function (v) { return api.coord([0, v])[1]; };
        for (j = 0; j < n; j++) { X.push(api.coord([j, 0])[0]); cum.push(0); }
        var width = X[1] - X[0] < 6 ? 0.4 : 0.75;
        rows.forEach(function (r) {
          if (off[r.key]) return;
          var top = [], low = [], edge = [], close = function () { if (edge.length) edges.push({ type: 'polyline', shape: { points: edge }, style: { fill: null, stroke: ground, lineWidth: width } }); edge = []; };
          for (j = 1; j < n; j++) {
            var y0 = Y(cum[j]), y1 = Y(cum[j] += Math.max(0, r.data[j]));
            if (X[j - 1] < box.x - 0.5 || X[j] > box.x + box.width + 0.5) continue; // outside the zoom
            top.push([X[j - 1], y1], [X[j], y1]); low.push([X[j - 1], y0], [X[j], y0]);
            if (y0 - y1 >= 2) edge.push([X[j - 1], y1], [X[j], y1]); else close();
          }
          close();
          areas.push({ type: 'polygon', shape: { points: top.concat(low.reverse()) }, style: { fill: r.color, opacity: look.opacity } });
        });
        return { type: 'group', children: areas.concat(edges) };
      } };
  }
  /* The chart parts of `sim` (a run of LP.sim): x labels (Start, then one per month), the series (one per kind of money,
     which carries the data for legend, tooltip and slider; the picture of them all; buffer line, shortfall band), the
     tooltip and look (stack). Index i is the end of month i - 1; the balance at the start is in the tooltip only. off: the series hidden in the legend, which the tooltip leaves out. */
  function balances(P, sim, off, chartId) { // chartId: where the chart stands, for the colour of the gaps
    var H = P.H, x = [t('start')], data = { giro: [P.giro0], tg: [P.tg0], f1: [0], f2: [0], f3: [0], f4: [0], ex: [0] }, floor = [P.floor[0]], i, k;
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
    var look = { opacity: 1 }, fs = V.px('--fs-xs');
    var seriesDefs = sim.fifo ? SERIES.concat([['transit', 'fre_seriesTransit', '--muted']]) : SERIES;
    var nameOf = function (s) { return sim.fifo && s[0] === 'giro' ? t('fre_seriesCash') : t(s[1]); };
    var series = seriesDefs.map(function (s) {
      return { name: nameOf(s), type: 'line', stack: 'all', symbol: 'none', data: data[s[0]], lineStyle: { width: 0 }, itemStyle: { color: A.css(s[2]) }, emphasis: { disabled: true } };
    });
    series.push(stack(seriesDefs.map(function (s) { return { key: s[0], color: A.css(s[2]), data: data[s[0]] }; }), x, off, V.ground(chartId), look));
    var none = x.map(function () { return null; });
    series.push({ name: t('seriesFloor'), type: 'line', symbol: 'none', data: floor, step: 'start', lineStyle: V.floorLine(), itemStyle: { color: A.css('--ink') }, z: 5 });
    series.push({ name: t('shortfall'), type: 'line', symbol: 'none', data: none, itemStyle: { color: A.css('--c-crit') }, silent: true,
      markArea: { silent: true, itemStyle: { color: A.css('--c-crit-band'), opacity: 1 }, label: { show: areas.length > 0, position: 'insideTop', distance: 8, color: A.css('--crit'), fontFamily: A.css('--font'), fontSize: fs, formatter: t('shortfall') }, data: areas } });
    function tip(ps) {
      var idx = ps[0].dataIndex, tt = idx - 1, html = '<strong>' + esc(x[idx]) + '</strong>', head = html, liqSum = 0, lockSum = 0;
      seriesDefs.forEach(function (s, si) { var val = data[s[0]][idx]; if (si < 2) liqSum += val; else if(s[0]!=='transit')lockSum += val; if (val && !off[s[0]]) html += V.tipRow(sw(A.css(s[2])), nameOf(s), A.eur(val)); });
      html += (html === head ? '<br>' : '') + '<span style="color:' + A.css('--ink-2') + '">' + esc(t('g_liq')) + ': ' + A.eur(liqSum) + '<br>' + esc(t('g_lock')) + ': ' + A.eur(lockSum) + '</span>';
      if (tt >= 0) html += '<br><span style="color:' + A.css('--ink-2') + '">' + esc(t('seriesFloor')) + ': ' + A.eur(P.floor[tt]) + '<br>' + esc(t('need')) + ': ' + A.eur(P.need[tt] + P.extraNeed[tt]) + '</span>' + (sim.ok[tt] ? '' : '<br><strong style="color:' + A.css('--crit') + '">' + esc(t('shortfall')) + '</strong>');
      return html;
    }
    return { x: x, none: none, series: series, tip: tip, look: look };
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

  V.balances = balances; V.balanceItems = balanceItems; V.balanceOption = balanceOption;
})();
