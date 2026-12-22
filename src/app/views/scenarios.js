/* ===== views/scenarios.js: scenario comparison ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var chart = V.chart, axisStyle = V.axisStyle, tipStyle = V.tipStyle, sw = V.sw; // shared.js

  function missingScenarios() {
    return C.scenariosFor(A.state).filter(function (sc) { var r = A.view && A.view.scen[sc]; return sc !== A.state.rateScenario && (!r || r.fail || r.aborted); });
  }
  // "Calculate the missing scenarios": only where rows are missing (cancelled, failed, or not asked for with FIFORev)
  function syncCompareButton() {
    var miss = !!A.view && missingScenarios().length > 0;
    $('scenMore').classList.toggle('hide', !miss || A.busy);
    $('btnCompareRates').disabled = !miss || A.stale || A.busy;
  }
  function renderScen() {
    syncCompareButton();
    var v = A.view, leg = $('scenLegend'), tb = $('scenTable'); leg.innerHTML = ''; tb.innerHTML = '';
    $('scenHint').textContent = V.planLabel('scenHint'); // FIFORev's rows are calculated, not optimised
    var cols = [['leg_opt', '--c-opt'], ['leg_tg', '--c-tg'], ['leg_naive', '--c-naive']];
    cols.forEach(function (c) { leg.appendChild(el('span', { html: '<i class="key" style="background:' + A.css(c[1]) + '"></i> ' + esc(V.planLabel(c[0])) })); });
    $('scenCaps').textContent = v && C.hasBankCaps(v.P) ? t('bim_naiveUnconstrained') : '';
    var ch = chart('chartScen');
    if (!v) { if (ch) ch.clear(); return; }
    // the interest column is named for a shortfall as soon as one row runs into one
    var rows = C.scenariosFor(A.state).map(function (sc) { return v.scen[sc]; }).filter(function (r) { return r && !r.aborted && !r.fail; });
    var never = rows.length > 0 && rows.every(function (r) { return r.T >= r.H - 1; });
    var head = el('tr', null, [t('sc_col'), V.planLabel('sc_T'), t('sc_Ttg'), t('sc_Tnv'), V.interestLabel(never ? v.P.H : -1, v.P.H), t('sc_gTG'), t('sc_gNv')].map(function (h, i) { return el('th', { class: i ? '' : 'l', text: h }); }));
    tb.appendChild(el('thead', null, head));
    var body = el('tbody'), names = [], d = [[], [], []], P = v.P;
    function mm(T, H) { return T < 0 ? '0 M' : (T >= H - 1 ? '≥ ' : '') + (T + 1) + ' M'; }
    C.scenariosFor(A.state).forEach(function (sc) {
      var r = v.scen[sc], here = sc === A.state.rateScenario;
      // the row's name; the scenario the page is calculated with is marked
      var name = function () { return el('td', null, t('sc_' + sc) + ' ', here ? el('span', { class: 'pill neutral', text: t('f_on') }) : null); };
      names.push(t('sc_' + sc));
      if (!r) { body.appendChild(el('tr', null, name(), el('td', { colspan: 6, class: 'l muted', text: t(V.RS.phase === 'scen' && V.RS.open && A.busy && A.activeRateScenario === sc ? 'sc_run' : 'sc_notCalculated') }))); d[0].push(null); d[1].push(null); d[2].push(null); return; }
      if (r.aborted) { body.appendChild(el('tr', null, name(), el('td', { colspan: 6, class: 'l muted', text: t('sc_notCalculated') }))); d[0].push(null); d[1].push(null); d[2].push(null); return; }
      if (r.fail) { body.appendChild(el('tr', null, name(), el('td', { colspan: 6, class: 'l', text: t(r.workerRequired ? 'sc_workerRequired' : r.error ? 'sc_error' : 'sc_fail') }))); d[0].push(null); d[1].push(null); d[2].push(null); return; }
      d[0].push(r.T + 1); d[1].push(r.Ttg + 1); d[2].push(r.Tnv + 1);
      var sg = function (n) { return (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n) + ' M'; };
      body.appendChild(el('tr', null, name(), el('td', { text: mm(r.T, r.H) + (r.T >= 0 ? ' (' + A.monthLabel(P.months[Math.min(P.H - 1, r.T)]) + ')' : '') }), el('td', { text: mm(r.Ttg, r.H) }), el('td', { text: mm(r.Tnv, r.H) }),
        el('td', { text: A.eur(r.interest) }), el('td', { text: sg(r.T - r.Ttg) }), el('td', { text: sg(r.T - r.Tnv) })));
    });
    tb.appendChild(body);
    if (!ch) return;
    var ax = axisStyle(), fs = V.px('--fs-xs'), bar = 12;
    ch.setOption({
      animation: false, grid: { left: 0, right: 72, top: 0, bottom: 20, containLabel: true },
      yAxis: Object.assign({ type: 'category', data: names, inverse: true }, ax, { splitLine: { show: false }, axisLabel: Object.assign({}, ax.axisLabel, { width: 120, overflow: 'break', color: A.css('--ink-2') }) }),
      xAxis: Object.assign({ type: 'value', splitNumber: $('chartScen').clientWidth < 480 ? 3 : 5, name: t('monthsAxis'), nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: A.css('--muted'), fontFamily: A.css('--font'), fontSize: fs } }, ax, { axisLine: { show: false } }),
      tooltip: Object.assign({ trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: A.css('--fill') } }, formatter: function (ps) { return '<strong>' + esc(ps[0].name) + '</strong>' + ps.map(function (q) { return '<br>' + sw(q.color) + esc(q.seriesName) + ': ' + (q.value == null ? '…' : V.monthsText(q.value)); }).join(''); } }, tipStyle()),
      // bars grow from the axis: square there, round at the end the value is read from
      series: cols.map(function (c, i) { return { name: V.planLabel(c[0]), type: 'bar', data: d[i], barMaxWidth: bar, barGap: '30%', itemStyle: { color: A.css(c[1]), borderRadius: [0, bar / 2, bar / 2, 0] }, label: { show: true, position: 'right', color: A.css('--ink-2'), fontFamily: A.css('--font'), fontSize: fs, formatter: function (q) { return q.value == null ? '' : V.monthsText(q.value); } } }; })
    }, true);
  }

  V.renderScen = renderScen;
  V.missingScenarios = missingScenarios; V.syncCompareButton = syncCompareButton;
  $('btnCompareRates').onclick = function () { A.compareRemainingRates(); };
})();
