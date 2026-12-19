/* ===== views/shared.js: what the result views share (chart instances and their styling, switchable legends, month labels) ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views = {}, $ = A.$, el = A.el, t = A.t, esc = A.esc;

  var charts = {};
  A.view = null; A.busy = false;

  function hasData(s) { // something to plan with: money to start from, or money going in or out
    var money = +s.giro > 0 || +s.tg > 0 || (s.existing || []).some(function (x) { return +x.amount > 0; });
    var flows = +s.need > 0 || (s.streams || []).some(function (r) { return +r.amount !== 0; }) || (s.oneoffs || []).some(function (o) { return +o.amount !== 0; });
    return money || flows;
  }
  A.hasData = hasData;

  function mLabel(P, tt, long) { return tt < 0 ? t('start') : A.monthLabel(P.months[Math.floor(Math.min(P.H - 1, tt))], long); }
  function bucketOf(term) { return term <= 6 ? 'f1' : term <= 12 ? 'f2' : term <= 36 ? 'f3' : 'f4'; }
  var SERIES = [['giro', 'seriesGiro', '--c-giro'], ['tg', 'seriesTG', '--c-tg'], ['f1', 'seriesF1', '--c-f1'], ['f2', 'seriesF2', '--c-f2'], ['f3', 'seriesF3', '--c-f3'], ['f4', 'seriesF4', '--c-f4'], ['ex', 'seriesEx', '--c-ex']];
  function chart(id) {
    if (!window.echarts) { var n = $(id); if (!n.firstChild) n.appendChild(el('div', { class: 'empty', text: t('chartsOff') })); return null; }
    if (!charts[id]) {
      /* data-drawn on the chart's node: set when ECharts has finished drawing, removed while new options are applied,
         so a script (scripts/shots.mjs, a check) can wait for [data-drawn] instead of reading ECharts' internals */
      var node = $(id), inst = window.echarts.init(node, null, { renderer: 'canvas' }), set = inst.setOption;
      inst.setOption = function () { node.removeAttribute('data-drawn'); return set.apply(inst, arguments); };
      if (inst.on) inst.on('finished', function () { node.setAttribute('data-drawn', ''); });
      charts[id] = inst;
    }
    return charts[id];
  }
  function px(token) { return parseFloat(A.css(token)) || 0; } // a size token ("11.5px") as a number for ECharts
  /* The colour a chart stands on: the background of the nearest ancestor that has one (a white tile in light, the page in
     dark). Stacked areas are separated by a line of it, and markers wear a ring of it, so they read as gaps, not strokes. */
  function ground(id) {
    for (var n = id ? $(id) : null; n && n.nodeType === 1; n = n.parentNode) {
      var c = getComputedStyle(n).backgroundColor;
      if (c && c !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return A.css('--bg');
  }
  // axes: no ticks, a hairline grid, labels in the tertiary text colour at the label size
  function axisStyle() {
    return { axisLine: { lineStyle: { color: A.css('--axis'), width: 1 } }, axisTick: { show: false }, axisLabel: { color: A.css('--muted'), fontFamily: A.css('--font'), fontSize: px('--fs-xs') }, splitLine: { lineStyle: { color: A.css('--grid'), width: 1, type: 'solid' } } };
  }
  // the tooltip: a popover (surface, popover radius and shadow), text at the small size
  function tipStyle() {
    return { transitionDuration: 0, padding: [px('--sp-2'), px('--sp-3')], backgroundColor: A.css('--surface'), borderWidth: 0, textStyle: { color: A.css('--ink'), fontFamily: A.css('--font'), fontSize: px('--fs-sm') },
      extraCssText: 'border-radius:' + A.css('--r') + ';box-shadow:' + A.css('--shadow-pop') + ';max-width:300px;white-space:normal;' };
  }
  // the zoom slider under a time chart: a quiet track with the series' outline, the window in the neutral fill, round handles
  function zoomSlider(endValue) {
    var line2 = A.css('--line-2');
    return { type: 'slider', startValue: 0, endValue: endValue, height: 20, bottom: 8, brushSelect: false, borderColor: A.css('--line'), borderRadius: px('--r-sm'), backgroundColor: 'transparent',
      fillerColor: A.css('--fill'), textStyle: { color: A.css('--muted'), fontFamily: A.css('--font'), fontSize: px('--fs-xs') },
      handleStyle: { color: A.css('--surface'), borderColor: A.css('--field-line'), borderWidth: 1 }, moveHandleStyle: { color: line2, opacity: 1 },
      emphasis: { handleStyle: { borderColor: A.css('--ink-2') }, moveHandleStyle: { color: A.css('--muted') } },
      dataBackground: { lineStyle: { color: line2, width: 1 }, areaStyle: { color: A.css('--line'), opacity: 1 } },
      selectedDataBackground: { lineStyle: { color: A.css('--muted'), width: 1 }, areaStyle: { color: A.css('--fill-2'), opacity: 1 } } };
  }
  function compact(v) { return Math.abs(v) >= 10000 ? A.n0(v / 1000) + ' Tsd.' : A.n0(v); }
  // tooltip key, as in the legends: a short stroke for a line, a round key for an area or a bar (with a hairline ring, so
  // the lightest series still shows on the tooltip's ground)
  function sw(color, line) {
    return line ? '<span style="display:inline-block;width:12px;height:0;border-top:2px solid ' + color + ';border-radius:1px;margin-right:7px;vertical-align:middle"></span>'
      : '<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + color + ';box-shadow:inset 0 0 0 1px var(--line);margin:0 8px 0 1px;vertical-align:-1px"></span>';
  }

  function solverNote(res) { return res.solver && !/^FIFORev(?:\s|$)/.test(res.solver) && res.solver !== 'HiGHS' ? '<br>' + esc(t('k_fallback')) : ''; } // the LP solver decides which plan is found
  function gridNote(res) { var g = 0; (res.notes || []).forEach(function (n) { if (n.indexOf('grid_') === 0) g = +n.slice(5); }); return g > 1 ? '<br>' + esc(t('k_grid', { n: g })) : ''; }

  // The name of a deposit, the same in every view and both spreadsheets: "<bank> · <product name>";
  // the bank alone when the product has no name, the product name alone when the bank has none.
  function depName(bank, label) {
    bank = String(bank || '').trim(); label = String(label || '').trim();
    return bank && label && bank !== label ? bank + ' · ' + label : bank || label;
  }
  // a tranche of the plan by that rule: a new deposit takes its product's name, a holding its own label;
  // `own === false` leaves the holding's label out where the place already shows it beside the name
  function trancheBank(P, tr, own) {
    var label = tr.kind === 'existing' ? (own === false ? '' : tr.label) : (P.products[tr.k] || {}).label;
    return depName(tr.bank, label);
  }

  // ---------- legend whose entries switch series on and off (state survives re-renders) ----------
  // items: [{ key, name, color, mark: 'area' | 'line' | 'dash' }], off: { key: true } for hidden series
  function toggleLegend(box, chartId, items, off) {
    box.innerHTML = '';
    var btns = items.map(function (it) {
      var sw = el('i', { class: it.mark === 'area' ? '' : 'ln' + (it.mark === 'dash' ? ' dash' : ''), style: it.mark === 'area' ? 'background:' + it.color : 'border-top-color:' + it.color });
      var b = el('button', { type: 'button', class: 'lg', onclick: function () { off[it.key] = !off[it.key]; sync(); } }, sw, el('span', { text: it.name }));
      box.appendChild(b); return b;
    });
    var all = el('button', { type: 'button', class: 'lg-all', text: t('showAll'), onclick: function () { items.forEach(function (it) { off[it.key] = false; }); sync(); } });
    box.appendChild(all);
    function sync() {
      items.forEach(function (it, i) { btns[i].setAttribute('aria-pressed', off[it.key] ? 'false' : 'true'); });
      all.classList.toggle('hide', !items.some(function (it) { return off[it.key]; }));
      var ch = charts[chartId]; if (!ch) return;
      var sel = {}; items.forEach(function (it) { sel[it.name] = !off[it.key]; });
      ch.setOption({ legend: { selected: sel } }); // merge: keeps the zoom; the value axis rescales to the visible series
    }
    sync();
    return function () { var sel = {}; items.forEach(function (it) { sel[it.name] = !off[it.key]; }); return { show: false, data: items.map(function (it) { return it.name; }), selected: sel }; };
  }

  V.charts = charts; V.hasData = hasData; V.mLabel = mLabel; V.bucketOf = bucketOf; V.SERIES = SERIES; V.chart = chart; V.axisStyle = axisStyle;
  V.tipStyle = tipStyle; V.zoomSlider = zoomSlider; V.ground = ground; V.px = px; V.compact = compact; V.sw = sw; V.solverNote = solverNote; V.gridNote = gridNote; V.toggleLegend = toggleLegend;
  V.depName = depName; V.trancheBank = trancheBank;
  /* The plan on screen in legends, cards and columns: the optimiser's words for its own plans, the method's for a plan
     from FIFORev ("Optimiert" → "FIFORev", "T* optimiert" → "T* FIFORev", the scenario card's hint). */
  var FIFO_WORDS = { leg_opt: 'fre_nameFifo', sc_T: 'fre_scT', scenHint: 'fre_scenHint' };
  V.planLabel = function (key) { return FIFO_WORDS[key] && A.view && A.view.engine === 'fifo' ? A.t(FIFO_WORDS[key]) : A.t(key); };
  // what the views say while a run is under way: the optimiser "optimises", FIFORev and a comparison "calculate"
  V.busyText = function () { return A.t(A.runKind === 'fifo' ? 'fre_busyFifo' : A.runKind === 'both' ? 'fre_busyBoth' : 's_solving'); };
  // "1 Monat", "52 Monate"
  V.monthsText = function (n) { return n === 1 ? A.t('rp_mo1') : A.t('k_months', { n: n }); };
})();
