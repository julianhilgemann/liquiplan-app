/* ===== views/scenarios.js: every rate scenario against the benchmark, the plan with everything in overnight money: chart and table ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var chart = V.chart, axisStyle = V.axisStyle, tipStyle = V.tipStyle, sw = V.sw; // shared.js
  var diff = V.diff, reachText = V.reachText; // strategies.js

  function missingScenarios() {
    return C.scenariosFor(A.state).filter(function (sc) { var r = A.view && A.view.scen[sc]; return sc !== A.state.rateScenario && (!r || r.fail || r.aborted); });
  }
  // "Calculate the missing scenarios": only where rows are missing (cancelled, failed, or not asked for with FIFORev)
  function syncCompareButton() {
    var miss = !!A.view && missingScenarios().length > 0;
    $('scenMore').classList.toggle('hide', !miss || A.busy);
    $('btnCompareRates').disabled = !miss || A.stale || A.busy;
  }
  // why a scenario has no figures: calculating, not calculated, cancelled or failed; '' when it has them
  function gap(sc, r) {
    if (!r) return t(V.RS.phase === 'scen' && V.RS.open && A.busy && A.activeRateScenario === sc ? 'sc_run' : 'sc_notCalculated');
    if (r.aborted) return t('sc_notCalculated');
    return r.fail ? t(r.workerRequired ? 'sc_workerRequired' : r.error ? 'sc_error' : 'sc_fail') : '';
  }
  function scenRows() {
    return C.scenariosFor(A.state).map(function (sc) { var r = A.view.scen[sc]; return { sc: sc, name: t('sc_' + sc), here: sc === A.state.rateScenario, r: r, gap: gap(sc, r) }; });
  }
  function until(r) { return A.monthLabel(A.view.P.months[Math.min(A.view.P.H - 1, r.T)]); } // the last month the plan secures
  function renderScen() {
    syncCompareButton();
    var v = A.view, tb = $('scenTable'); tb.innerHTML = '';
    $('scenHint').textContent = V.planLabel('scenHint'); // FIFORev's rows are calculated, not optimised
    if (!v) { var ch = chart('chartScen'); if (ch) ch.clear(); return; }
    var rows = scenRows(), P = v.P, done = rows.filter(function (x) { return !x.gap; });
    // the note counts the interest until a shortfall as soon as one row runs into one
    var never = done.length > 0 && done.every(function (x) { return x.r.T >= x.r.H - 1; }), plan = V.planLabel('sc_T');
    $('scenHint').textContent += ' ' + t(never ? 'sc_intNoteAll' : 'sc_intNote', { p: plan });
    // the differences lead, then the months they come from: two groups of columns, each with its name above
    function th(text, o) { return el('th', Object.assign({ scope: 'col', text: text }, o)); }
    tb.appendChild(el('thead', null,
      el('tr', null, th(t('sc_col'), { class: 'l', rowspan: 2 }), th(t('sc_gLonger', { p: plan }), { class: 'g', scope: 'colgroup', colspan: 2 }), th(t('sc_gReach'), { class: 'g', scope: 'colgroup', colspan: 3 }), th(t('sc_cInt'), { class: 'g', rowspan: 2 })),
      el('tr', null, th(t('sc_cTG'), { class: 'g' }), th(t('sc_Tnv')), th(plan, { class: 'g' }), th(t('sc_cTG')), th(t('sc_Tnv')))));
    tb.appendChild(el('tbody', null, rows.map(function (x) {
      var r = x.r, name = el('td', null, x.name + ' ', x.here ? el('span', { class: 'pill neutral', text: t('f_on') }) : null); // the scenario the page is calculated with is marked
      if (x.gap) return el('tr', null, name, el('td', { colspan: 6, class: 'l' + (r && r.fail ? '' : ' muted'), text: x.gap }));
      return el('tr', null, name, el('td', { class: 'lead g', text: diff(r.T, r.Ttg, r.H, true).text }), el('td', { class: 'lead', text: diff(r.T, r.Tnv, r.H, true).text }),
        el('td', { class: 'g' }, reachText(r.T, r.H, true), r.T >= 0 ? el('span', { class: 'when', text: ' (' + until(r) + ')' }) : null), el('td', { text: reachText(r.Ttg, r.H, true) }), el('td', { text: reachText(r.Tnv, r.H, true) }), el('td', { class: 'g', text: A.eur(r.interest) }));
    })));
    drawScen(rows);
  }

  /* The chart: zero is the benchmark in the same scenario, one bar per plan, to the right for months more, to the left for
     months fewer, all on one linear axis. A gain of a month can stand beside a loss of forty, so the plot takes the whole
     width: the name of a scenario, and how far the benchmark reaches in it, stand above its bars, and every value stands at
     the right of its bar, where a bar to the left leaves the room free. A plan switched off in the legend gives its part
     of the axis to the others. */
  var BAR = 10, pen = null, drawnW = 0, drawnH = 0;
  function textWidth(s, weight) {
    if (!pen) pen = document.createElement('canvas').getContext('2d');
    pen.font = (weight || 400) + ' ' + A.css('--fs-xs') + ' ' + A.css('--font'); return Math.ceil(pen.measureText(s).width);
  }
  function drawScen(rows) {
    var ch = chart('chartScen'); if (!ch) return;
    var off = V.planOff, plans = [{ key: 'opt', T: 'T', name: V.planLabel('leg_opt'), color: A.css('--c-opt') }, { key: 'nv', T: 'Tnv', name: t('leg_naive'), color: A.css('--c-naive') }].filter(function (p) { return !off[p.key]; });
    var box = $('chartScen'), W = drawnW = box.clientWidth || 400, H = drawnH = box.clientHeight || 360, top = 36, bottom = 40, gapPx = 6, lo = 0, hi = 0, k = Infinity;
    plans.forEach(function (p) {
      p.d = rows.map(function (x) { var d = x.gap ? null : diff(x.r[p.T], x.r.Ttg, x.r.H); if (d && d.n != null) { lo = Math.min(lo, d.n); hi = Math.max(hi, d.n); } return d; });
    });
    if (hi - lo < 6) hi = lo + 6; // differences of a month or two do not fill the plot
    // the largest scale at which every value still fits at the right of its bar; with no bar to the left, zero stands clear of the edge
    var pad = lo < 0 ? 0 : BAR;
    plans.forEach(function (p) { p.d.forEach(function (d) { if (d) k = Math.min(k, (W - pad - 2 * gapPx - BAR / 2 - textWidth(d.text)) / (Math.max(0, d.n || 0) - lo || 1)); }); });
    k = Math.min(k, (W - pad) / (hi - lo)); lo -= pad / k;
    var max = lo + W / k, step = Math.max(1, V.niceStep((max - lo) / (W < 420 ? 4 : 6))), band = (H - top - bottom) / rows.length, ax = axisStyle(), fs = V.px('--fs-xs'), font = A.css('--font');
    if (step === 2.5) step = 5;
    var ticks = []; for (var n = Math.ceil(lo / step) * step; n <= max; n += step) ticks.push(n || 0); // zero is always one of them
    function signed(n) { return (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n); }
    function fits(n) { var x = (n - lo) * k, w = textWidth(signed(n)) / 2; return x >= w && x + w <= W; }
    // the benchmark's name over its line, moved in from the edge where it would be cut
    var x0 = -lo * k, half = textWidth(t('leg_tg'), 600) / 2, shift = Math.max(0, half - x0) - Math.max(0, x0 + half - W);
    var zero = { silent: true, symbol: 'none', animation: false, lineStyle: { color: A.css(off.tg ? '--muted' : '--c-tg'), width: 2, type: 'solid' }, data: [{ xAxis: 0 }],
      label: { position: 'start', distance: 8, offset: [shift, 0], color: A.css('--ink-2'), fontFamily: font, fontSize: fs, fontWeight: 600, formatter: t('leg_tg') } };
    var series = plans.map(function (p) {
      // bars grow from zero: square there, round at the end the value is read from
      return { name: p.name, type: 'bar', barWidth: BAR, barGap: '60%', color: p.color, data: p.d.map(function (d) { return d ? { value: d.n || 0, text: d.text, dot: d.n === 0, itemStyle: { borderRadius: d.n < 0 ? [BAR / 2, 0, 0, BAR / 2] : [0, BAR / 2, BAR / 2, 0] }, label: { position: d.n < 0 ? 'insideRight' : 'right', distance: d.n < 0 ? -gapPx : d.n === 0 ? -BAR / 2 : d.n == null ? BAR / 2 + gapPx : gapPx, align: 'left' } } : null; }),
        emphasis: { disabled: true }, label: { show: true, color: A.css('--ink'), fontFamily: font, fontSize: fs, rich: { dot: { width: BAR, height: BAR, borderRadius: BAR / 2, backgroundColor: p.color }, x: { padding: [0, 0, 0, gapPx], color: A.css('--ink'), fontFamily: font, fontSize: fs } },
          formatter: function (q) { return !q.data ? '' : q.data.dot ? '{dot|}{x|' + q.data.text + '}' : q.data.text; } } }; // the same length: a dot on the line
    });
    // the benchmark's line hangs on a series of its own, so it stays with both plans switched off; its empty bar moves the
    // others off the name above them
    series.unshift({ name: t('leg_tg'), type: 'bar', data: rows.map(function () { return null; }), barWidth: 2, barGap: '60%', markLine: zero, z: 4 });
    // the line of text above a row's bars, on the card's ground so that no line of the chart runs through it; in short where
    // the longest would be cut. With no bar to the left it stands right of the benchmark's line, which stays in one
    // piece, where the text of a row without a bar starts too
    function base(x, short) { return !x.gap ? t('cmp_base', { m: reachText(x.r.Ttg, x.r.H, short) }) : x.r && x.r.workerRequired ? t('sc_notCalculated') : x.gap; } // the table says why
    var left = pad ? pad + BAR / 2 + gapPx : 0, short = rows.some(function (x) { return left + textWidth(x.name, 600) + BAR + textWidth(base(x)) > W; }), ground = { backgroundColor: V.ground('chartScen'), fontSize: fs, fontFamily: font };
    ch.setOption({
      animation: false, grid: { left: 0, right: 0, top: top, bottom: bottom },
      yAxis: Object.assign({ type: 'category', data: rows.map(function (x) { return x.sc; }), inverse: true, z: 6 }, ax, { axisLine: { show: false }, splitLine: { show: false }, axisLabel: Object.assign({}, ax.axisLabel, {
        inside: true, margin: left, interval: 0, padding: [0, 0, band - fs - 12, 0], // five pixels into its row: nearer to its bars than to the row above
        formatter: function (sc, i) { return '{' + (rows[i].here ? 'h' : 'n') + '|' + rows[i].name + '}{gap|}{b|' + base(rows[i], short) + '}'; },
        rich: { h: Object.assign({ color: A.css('--ink'), fontWeight: 600 }, ground), n: Object.assign({ color: A.css('--ink'), fontWeight: 500 }, ground), b: Object.assign({ color: A.css('--muted') }, ground), gap: { width: BAR } } }) }),
      xAxis: Object.assign({ type: 'value', min: lo, max: max, interval: step, name: t('cmp_axis'), nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: A.css('--muted'), fontFamily: font, fontSize: fs } }, ax, { axisLine: { show: false }, axisTick: { show: false, customValues: ticks },
        axisLabel: Object.assign({}, ax.axisLabel, { customValues: ticks, formatter: function (n) { return fits(n) ? signed(n) : ''; } }) }),
      tooltip: Object.assign({ trigger: 'axis', axisPointer: { type: 'none' }, formatter: function (ps) {
        var x = rows[ps[0].dataIndex], r = x.r, html = '<strong>' + esc(x.name) + '</strong>'; if (x.gap) return html + '<br>' + esc(x.gap);
        return html + '<br>' + sw(A.css('--c-tg')) + esc(t('leg_tg')) + ': ' + esc(reachText(r.Ttg, r.H)) + plans.map(function (p) { return '<br>' + sw(p.color) + esc(p.name) + ': <span style="white-space:nowrap">' + esc(reachText(r[p.T], r.H) + (p.key === 'opt' && r.T >= 0 ? ' (' + until(r) + ')' : '')) + ', ' + esc(p.d[ps[0].dataIndex].text) + '</span>'; }).join('');
      } }, tipStyle()),
      series: series
    }, true);
  }
  // the scale depends on the width: drawn while hidden, or the window or the inputs' column changed it
  if (window.ResizeObserver) new ResizeObserver(function () { var ch = V.charts.chartScen, n = $('chartScen'), w = n.clientWidth; if (A.view && ch && w > 0 && (w !== drawnW || n.clientHeight !== drawnH)) { ch.resize(); drawScen(scenRows()); } }).observe($('chartScen'));

  V.renderScen = renderScen;
  V.missingScenarios = missingScenarios; V.syncCompareButton = syncCompareButton;
  $('btnCompareRates').onclick = function () { A.compareRemainingRates(); };
})();
