/* ===== views/waterfall.js: cash-flow waterfall, per year or per month ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var charts = V.charts, chart = V.chart, axisStyle = V.axisStyle, tipStyle = V.tipStyle, compact = V.compact; // shared.js

  var wf = { mode: 'y', idx: 0 };

  function wfPeriods() {
    var v = A.view, P = v.P, out = [], i;
    if (wf.mode === 'm') { for (i = 0; i < P.H; i++) out.push({ label: A.monthLabel(P.months[i]), a: i, b: i }); return out; }
    var cur = null;
    for (i = 0; i < P.H; i++) { if (!cur || cur.y !== P.months[i].y) { cur = { y: P.months[i].y, label: String(P.months[i].y), a: i, b: i }; out.push(cur); } else cur.b = i; }
    return out;
  }
  // the money of month i by row, each amount positive in the row's own direction; FIFORev's plan counts what was paid.
  // What the deposits pay (trCash) is split into the interest (fg) and the amount that had been placed (mat). The interest
  // counts when it is paid out: realizedInterest is the running total of all interest paid, overnight money included, so a
  // compounding deposit's interest arrives at its maturity (intFG has it on the day it is added to the deposit)
  function wfAt(i) {
    var P = A.view.P, sim = A.view.sim, f = sim.fifo, fg = sim.realizedInterest[i] - (i ? sim.realizedInterest[i - 1] : 0) - sim.intTG[i];
    return { in: f ? sim.actualIn[i] : P.inflow[i], int: sim.intTG[i], fg: fg, mat: sim.trCash[i] - fg, need: f ? sim.paidNeed[i] : P.need[i] + P.extraNeed[i],
      out: f ? sim.paidOut[i] : P.recOut[i] + P.oneOut[i], place: sim.place[i], tax: sim.tax[i], transit: f ? sim.transitChange[i] : 0 };
  }
  function wfSums(p, abs) {
    var o = { in: 0, int: 0, fg: 0, mat: 0, need: 0, out: 0, place: 0, tax: 0, transit: 0 };
    for (var i = p.a; i <= p.b; i++) { var m = wfAt(i); for (var k in o) o[k] += abs ? Math.abs(m[k]) : m[k]; }
    return o;
  }
  /* What a bar's colour says. The kind: money that comes in (green), money that is spent (red), money that only moves between
     the owner's accounts (the deposits' blue). The shade: three steps, each ten times the one before, because a plan's amounts
     run from a few euros of interest to a deposit of tens of thousands and even steps would leave most bars in the palest. The
     strongest step starts at the power of ten just below the largest income or expense any period of this mode has, so it is
     the same for every period, and a large deposit does not push the income and the expenses into the pale steps. */
  function wfTop(ps) {
    var max = 0, top = 100;
    ps.forEach(function (p) { var s = wfSums(p); ['in', 'int', 'fg', 'need', 'out', 'tax'].forEach(function (k) { max = Math.max(max, Math.round(Math.abs(s[k]))); }); });
    while (top * 10 <= max) top *= 10;
    return top;
  }
  function wfShade(amount, top) { var x = Math.round(Math.abs(amount)); return x >= top ? 3 : x >= top / 10 ? 2 : 1; } // whole euros, as the label shows them
  var KIND = { in: 'wf_up', out: 'wf_down', move: 'wf_move', tot: 'wf_tot' }; // the words of the legend and the tooltip
  function wfLegend(leg, moves, top) {
    ['in', 'out', 'move', 'tot'].forEach(function (k) { if (k !== 'move' || moves) leg.appendChild(el('span', null, el('i', { class: 'key wf-' + k }), t(KIND[k]))); });
    if (top) leg.appendChild(el('span', { text: t('wf_shades', { a: A.eur(top / 10), b: A.eur(top) }) }));
  }
  // horizontal waterfall: one row per step, each bar floats from the running total before to the one after,
  // a hairline connects it to the next step, the signed amount sits at the end the money moves to
  function renderWf() {
    var v = A.view, sel = $('wfSel'), leg = $('wfLegend'); sel.innerHTML = ''; leg.innerHTML = ''; $('wfSum').textContent = '';
    $('wfYear').setAttribute('aria-pressed', wf.mode === 'y'); $('wfMonth').setAttribute('aria-pressed', wf.mode === 'm');
    $('wfPrev').setAttribute('aria-label', t('w_back')); $('wfNext').setAttribute('aria-label', t('w_next')); sel.setAttribute('aria-label', t(wf.mode === 'm' ? 'perMonth' : 'perYear'));
    if (!v) { wfLegend(leg, true); var c0 = chart('chartWf'); if (c0) c0.clear(); return; }
    var ps = wfPeriods(); wf.idx = Math.max(0, Math.min(ps.length - 1, wf.idx));
    ps.forEach(function (p, i) { sel.appendChild(el('option', { value: i, text: p.label })); }); sel.value = String(wf.idx);
    var P = v.P, sim = v.sim, p = ps[wf.idx], open = p.a === 0 ? P.s0 : sim.s[p.a - 1], close = sim.s[p.b];
    // a row stays whenever it carries money somewhere in the horizon, so switching periods never reshuffles the chart
    var sums = wfSums(p), any = wfSums({ a: 0, b: P.H - 1 }, true), top = wfTop(ps);
    var steps = [['wf_open', open, 'tot', 1], ['wf_in', sums.in, '', any.in], ['wf_int', sums.int, '', any.int], ['wf_intFG', sums.fg, '', any.fg], ['wf_mat', sums.mat, 'move', any.mat], ['wf_need', -sums.need, '', any.need],
      ['wf_out', -sums.out, '', any.out], ['wf_place', -sums.place, 'move', any.place], ['wf_tax', -sums.tax, '', any.tax], ['fre_wfTransit', sums.transit, 'move', any.transit], ['wf_close', close, 'tot', 1]].filter(function (s) { return s[3] > 0.005; });
    wfLegend(leg, any.mat + any.place + any.transit > 0.005, top);
    var rows = [], run = 0;
    steps.forEach(function (s) {
      var r = { name: t(s[0]), raw: s[1], zero: Math.abs(s[1]) <= 0.005 };
      if (s[2] === 'tot') { r.kind = r.flow = 'tot'; r.lo = Math.min(0, s[1]); r.hi = Math.max(0, s[1]); run = s[1]; }
      else { r.kind = s[1] >= 0 ? 'up' : 'down'; r.flow = s[2] || (s[1] >= 0 ? 'in' : 'out'); r.lo = Math.min(run, run + s[1]); r.hi = Math.max(run, run + s[1]); run += s[1]; }
      r.fill = A.css(s[2] === 'tot' ? '--c-tot' : '--c-' + r.flow + '-' + wfShade(s[1], top));
      r.end = run; rows.push(r);
    });
    var d = close - open;
    $('wfSum').innerHTML = '<strong>' + esc(p.label) + ':</strong> ' + esc(t('wf_open')) + ' ' + esc(A.eur(open)) + ' → ' + esc(t('wf_close')) + ' <strong>' + esc(A.eur(close)) + '</strong> (' + esc((d < 0 ? '−' : '+') + A.eur(Math.abs(d))) + ')';
    if(sim.fifo){var unpaid=sim.unpaid.slice(p.a,p.b+1).reduce(function(a,b){return a+b;},0);$('wfSum').appendChild(document.createTextNode('. '+t('fre_wfUnpaid',{a:A.eur2(unpaid)})));}
    var host = $('chartWf'), hNew = Math.max(260, rows.length * 40 + 40) + 'px';
    if (host.style.height !== hNew) { host.style.height = hNew; if (charts.chartWf) charts.chartWf.resize(); }
    var ch = chart('chartWf'); if (!ch) return;
    var ax = axisStyle(), fam = A.css('--font'), fs = V.px('--fs-sm'), ink = A.css('--ink'), ink2 = A.css('--ink-2'), lineC = A.css('--axis');
    var narrow = window.matchMedia('(max-width: 720px)').matches, neg = rows.some(function (r) { return r.lo < 0; });
    var measure = document.createElement('canvas').getContext('2d'); measure.font = '600 ' + fs + 'px ' + fam;
    function textWidth(s) { return measure ? measure.measureText(s).width : s.length * 7; }
    function lab(r) { return r.kind === 'tot' ? A.eur(r.raw) : (r.zero ? '–' : (r.raw < 0 ? '−' : '+') + A.eur(Math.abs(r.raw))); }
    ch.setOption({
      animation: false, grid: { left: 0, right: 28, top: 0, bottom: 0, containLabel: true },
      yAxis: Object.assign({ type: 'category', inverse: true, data: rows.map(function (r) { return r.name; }) }, ax, { axisLine: { show: false }, splitLine: { show: false },
        axisLabel: Object.assign({}, ax.axisLabel, { color: ink2, fontSize: fs, lineHeight: 15 }, narrow ? { width: 84, overflow: 'break' } : { width: 150, overflow: 'truncate' }) }),
      xAxis: Object.assign({ type: 'value', boundaryGap: [neg ? '18%' : 0, narrow ? '30%' : '18%'] /* room for the amount beside the bar that reaches furthest */, splitNumber: narrow ? 2 : 5 }, ax, { axisLine: { show: false }, axisLabel: Object.assign({}, ax.axisLabel, { formatter: compact, hideOverlap: true }) }),
      tooltip: Object.assign({ trigger: 'item', formatter: function (q) { var r = rows[q.dataIndex]; return '<strong>' + esc(lab(r)) + '</strong><br><span style="color:' + ink2 + '">' + esc(r.name) + ', ' + esc(p.label) + (r.zero || r.kind === 'tot' ? '' : '<br><i class="key" style="background:' + r.fill + '"></i> ' + esc(t(KIND[r.flow]))) + '</span>'; } }, tipStyle()),
      series: [{
        type: 'custom', encode: { x: [0, 1], y: 2 }, data: rows.map(function (r, k) { return [r.lo, r.hi, k]; }),
        renderItem: function (params, api) {
          var k = params.dataIndex, r = rows[k], a = api.coord([r.lo, k]), b = api.coord([r.hi, k]), h = Math.min(18, Math.max(10, api.size([0, 1])[1] * 0.5)), left = r.kind === 'down';
          if (left && a[0] - 8 - textWidth(lab(r)) < params.coordSys.x) left = false; // no room left of the bar (phones): the amount goes to its right, clear of the row's name
          var w = r.zero ? 0 : Math.max(2, b[0] - a[0]); // a floating bar: both ends are data ends, so both are round; a short bar stays a bar, not a dot
          var kids = [{ type: 'rect', shape: { x: a[0], y: a[1] - h / 2, width: w, height: h, r: Math.min(h / 2, w / 4) }, style: { fill: r.fill } },
            { type: 'text', silent: true, x: left ? a[0] - 8 : b[0] + 8, y: a[1], style: { text: lab(r), fill: r.kind === 'tot' ? ink : ink2, font: (r.kind === 'tot' ? '600 ' : '') + fs + 'px ' + fam, align: left ? 'right' : 'left', verticalAlign: 'middle' } }];
          if (k < rows.length - 1) { var c1 = api.coord([r.end, k]), c2 = api.coord([r.end, k + 1]); kids.push({ type: 'line', silent: true, shape: { x1: c1[0], y1: c1[1] + h / 2, x2: c2[0], y2: c2[1] - h / 2 }, style: { stroke: lineC, lineWidth: 1 } }); }
          return { type: 'group', children: kids };
        }
      }]
    }, true);
  }

  // the switch between years and months keeps the time on screen: a year opens its first month, a month its year
  A.wfMode = function (mode) {
    if (wf.mode === mode) return;
    var at = A.view ? wfPeriods()[wf.idx] : null; wf.mode = mode; wf.idx = 0;
    if (at) wfPeriods().some(function (p, i) { if (at.a < p.a || at.a > p.b) return false; wf.idx = i; return true; });
    renderWf();
  };
  A.renderWf = renderWf; A.wf = wf;

  V.renderWf = renderWf;
})();
