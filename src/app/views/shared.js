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
  /* Whether the pointer hovers (a mouse, a trackpad). With a finger a chart answers a tap: its tooltip opens on it, and the
     finger that starts on a chart and moves scrolls the page. Asked at every drawing, as in the stylesheets (@media (hover: hover)). */
  function hovers() { return window.matchMedia('(hover: hover)').matches; }
  /* What a tap opened in a chart, its tooltip and the line at the month, goes when the page scrolls and on a tap anywhere
     else; a mouse closes it by leaving the chart. ECharts also counts a short swipe that scrolled the page as a tap, so a touch
     that scrolled closes at its end what it opened. The touchstart listener has a second use: iOS Safari shows a pressed state
     (:active) only on a page that listens for touches. */
  var touch = { on: false, scrolled: false };
  function closeTips(except) {
    Object.keys(charts).forEach(function (id) {
      var c = charts[id]; if (id === except || !c.dispatchAction) return;
      c.dispatchAction({ type: 'hideTip' }); c.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' });
    });
  }
  document.addEventListener('touchstart', function (e) {
    var box = e.target.closest && e.target.closest('.chart'); touch.on = true; touch.scrolled = false; closeTips(box && box.id);
  }, { passive: true });
  document.addEventListener('touchend', function () { if (touch.scrolled) closeTips(); }, { passive: true }); // after the chart's own listener
  document.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') touch.on = false; }, { passive: true });
  window.addEventListener('scroll', function () { if (touch.on) { touch.scrolled = true; closeTips(); } }, { passive: true, capture: true });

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
  // one line of a tooltip: key and name, the amount at the right, never apart
  function tipRow(key, name, amount) { return '<div class="tip-row">' + key + '<span>' + esc(name) + '</span><strong>' + amount + '</strong></div>'; }
  function tipStyle() {
    return { transitionDuration: 0, confine: true, triggerOn: hovers() ? 'mousemove|click' : 'click', padding: [px('--sp-2'), px('--sp-3')], backgroundColor: A.css('--surface'), borderWidth: 0, textStyle: { color: A.css('--ink'), fontFamily: A.css('--font'), fontSize: px('--fs-sm') },
      extraCssText: 'border-radius:' + A.css('--r') + ';box-shadow:' + A.css('--shadow-pop') + ';max-width:300px;white-space:normal;' };
  }
  // the zoom slider under a time chart: a quiet track with the series' outline, the window in the neutral fill, round handles
  function zoomSlider(endValue) {
    var line2 = A.css('--line-2');
    return { type: 'slider', startValue: 0, endValue: endValue, height: 20, bottom: 2, brushSelect: false, borderColor: A.css('--line'), borderRadius: px('--r-sm'), backgroundColor: 'transparent',
      fillerColor: A.css('--fill'), textStyle: { color: A.css('--muted'), fontFamily: A.css('--font'), fontSize: px('--fs-xs') },
      handleStyle: { color: A.css('--surface'), borderColor: A.css('--field-line'), borderWidth: 1 }, moveHandleStyle: { color: line2, opacity: 1 },
      emphasis: { handleStyle: { borderColor: A.css('--ink-2') }, moveHandleStyle: { color: A.css('--muted') } },
      dataBackground: { lineStyle: { color: line2, width: 1 }, areaStyle: { color: A.css('--line'), opacity: 1 } },
      selectedDataBackground: { lineStyle: { color: A.css('--muted'), width: 1 }, areaStyle: { color: A.css('--fill-2'), opacity: 1 } } };
  }
  /* The zoom of a time chart: the slider and, with a pointer that hovers, the wheel and a drag inside the chart. A finger's
     drag there scrolls the page. */
  function zooms(endValue) { return (hovers() ? [{ type: 'inside', startValue: 0, endValue: endValue }] : []).concat(zoomSlider(endValue)); }
  function compact(v) { return (v < 0 ? '\u2212' : '') + (Math.abs(v) >= 10000 ? t('ax_k', { n: A.n0(Math.abs(v) / 1000) }) : A.n0(Math.abs(v))); } // an axis value, with a true minus sign
  function niceStep(x) { var p = Math.pow(10, Math.floor(Math.log(x) / Math.LN10)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; } // a round distance between value lines, at least x
  function floorLine() { return { width: 1.5, type: [4, 3], color: A.css('--ink') }; } // the minimum liquidity: one dash pattern everywhere (.za-floor in zeitachse.css draws the same)
  /* The shortfall in a chart of month-end balances, as the timeline draws it: a line in the critical colour where the first
     month not covered begins, its name in the row above the plot, and the band behind the months not covered (balances() in
     timeline.js puts the band there; its own label goes, the line names it). It hangs on the shortfall's series, so the
     legend switches line and band together. zoomEnd: the last index shown, which decides the side the name stands on. */
  function markShort(series, P, sim, zoomEnd) {
    var i = sim.firstShort, name = t('shortfall'), s = series.filter(function (x) { return x.name === name; })[0];
    if (!s || !(i >= 0)) return;
    var left = i > 0.4 * zoomEnd;
    if (s.markArea) s.markArea.label = { show: false };
    s.markLine = { silent: true, symbol: 'none', lineStyle: { color: A.css('--c-crit'), width: 1.5, type: 'solid' }, data: [{ xAxis: i }],
      label: { position: 'end', distance: 6, align: left ? 'right' : 'left', padding: left ? [0, 6, 0, 0] : [0, 0, 0, 6], color: A.css('--crit'), fontFamily: A.css('--font'), fontSize: px('--fs-xs'), fontWeight: 600, formatter: t('za_gapFrom', { m: A.monthLabel(P.months[i], true) }) } };
  }
  /* The name of a mark in a time chart (V.markShort, the month a step asks about), placed by its measured width once the
     chart is drawn: at the right of the line where it fits, else at its left, else moved in from the nearer edge, so that
     it is never cut. name: the mark's series, whose markLine has one entry. Called again when the zoom moves the line. */
  var pen = null;
  function fitMark(ch, series, name) {
    var s = series.filter(function (x) { return x.name === name; })[0], m = s && s.markLine; if (!m) return;
    if (!pen) pen = document.createElement('canvas').getContext('2d');
    pen.font = '600 ' + A.css('--fs-xs') + ' ' + A.css('--font');
    var x = ch.convertToPixel({ xAxisIndex: 0 }, m.data[0].xAxis), w = Math.ceil(pen.measureText(m.label.formatter).width), W = ch.getWidth(), gap = 6;
    var left = x + gap + w > W && x - gap - w >= 0, shift = left ? gap : Math.min(gap, W - x - w);
    ch.setOption({ series: [{ name: name, markLine: { label: { align: left ? 'right' : 'left', padding: left ? [0, shift, 0, 0] : [0, 0, 0, shift] } } }] });
  }
  /* The month axis of a chart with zoom, as the timeline has it: a year and a hairline at every January. Zoomed in to
     30 months or fewer it names months instead. opt: the options about to be set; changes its x axis and follows the zoom. */
  function yearAxis(ch, P, opt, zoomEnd) {
    var line = axisStyle().splitLine, years = zoomEnd > 30;
    function jan(i) { var m = P.months[i]; return !!m && (m.m === 1 || (i === 0 && m.m <= 8)); } // index i = the start of month i
    // every year is named, or every second, third …, so that the names keep a gap at the width and zoom at hand
    var y0 = P.months[0].y;
    function every(span) { var w = ch.getWidth ? ch.getWidth() : 0; return w > 0 ? Math.max(1, Math.ceil(span / 12 * 5 * px('--fs-xs') / Math.max(1, w - 80))) : 1; }
    var nth = every(zoomEnd);
    function part(on) {
      return on ? { axisLabel: { interval: function (i) { return jan(i) && (P.months[i].y - y0) % nth === 0; }, hideOverlap: true, formatter: function (s, i) { return P.months[i] ? String(P.months[i].y) : ''; } }, splitLine: Object.assign({}, line, { show: true, interval: function (i) { return i > 0 && jan(i); } }) }
        : { axisLabel: { interval: 'auto', hideOverlap: true, formatter: function (s) { return s; } }, splitLine: { show: false } };
    }
    var p = part(years); Object.assign(opt.xAxis, { axisLabel: Object.assign({}, opt.xAxis.axisLabel, p.axisLabel), splitLine: p.splitLine });
    if (!ch.lpZoom && ch.on) ch.on('datazoom', function () { ch.lpZoom(); });
    ch.lpZoom = function () {
      var z = ch.getOption().dataZoom[0], span = z.endValue - z.startValue, on = span > 30, n = every(span);
      if (on !== years || n !== nth) { years = on; nth = n; ch.setOption({ xAxis: part(on) }); }
    };
  }
  // tooltip key, as in the legends: a short stroke for a line, a round key for an area or a bar (with a hairline ring, so
  // the lightest series still shows on the tooltip's ground)
  function sw(color, line) {
    return line ? '<i class="key ln tip-k" style="border-top-color:' + color + '"></i>' : '<i class="key tip-k" style="background:' + color + '"></i>';
  }

  function solverNote(res) { return res.solver && !/^FIFORev(?:\s|$)/.test(res.solver) && res.solver !== 'HiGHS' ? '<br>' + esc(t('k_fallback')) : ''; } // the LP solver decides which plan is found
  /* the placement grid of the embedded solver (solver/optimize.js): the last 'grid_<n>' note counts; 'grid_1' after a
     coarser one (overnight interest by the day) means the plan was built on the monthly grid again */
  function gridNote(res) {
    var g = 0, c = 0; (res.notes || []).forEach(function (n) { if (n.indexOf('grid_') === 0) { g = +n.slice(5); if (g > 1) c = g; } });
    return g > 1 ? '<br>' + esc(t('k_grid', { n: g })) : g === 1 && c > 1 ? '<br>' + esc(t('k_grid1', { n: c })) : '';
  }

  // The name of a deposit, the same in every view and both spreadsheets: "<bank> <product name>";
  // the bank alone when the product has no name, the product name alone when the bank has none.
  function depName(bank, label) {
    bank = String(bank || '').trim(); label = String(label || '').trim();
    return bank && label && bank !== label ? bank + ' ' + label : bank || label;
  }
  // a tranche of the plan by that rule: a new deposit takes its product's name, a holding its own label;
  // `own === false` leaves the holding's label out where the place already shows it beside the name
  function trancheBank(P, tr, own) {
    var label = tr.kind === 'existing' ? (own === false ? '' : tr.label) : (P.products[tr.k] || {}).label;
    return depName(tr.bank, label);
  }

  // ---------- legend whose entries switch series on and off (state survives re-renders) ----------
  // items: [{ key, name, color, mark: 'area' | 'line' | 'dash', absent }], off: { key: true } for hidden series. absent: the
  // chart does not draw it now; its entry keeps its place, pale, so that the legend is the same in every mode of the chart
  function toggleLegend(box, chartId, items, off) {
    box.innerHTML = '';
    var btns = items.map(function (it) {
      var sw = el('i', { class: 'key' + (it.mark === 'area' ? '' : ' ln') + (it.mark === 'dash' ? ' dash' : ''), style: it.mark === 'area' ? 'background:' + it.color : 'border-top-color:' + it.color });
      var b = el('button', { type: 'button', class: 'lg', disabled: it.absent ? true : null, onclick: function () { off[it.key] = !off[it.key]; sync(); } }, sw, el('span', { text: it.name }));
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
    return function () { var sel = {}, drawn = items.filter(function (it) { return !it.absent; }); drawn.forEach(function (it) { sel[it.name] = !off[it.key]; }); return { show: false, data: drawn.map(function (it) { return it.name; }), selected: sel }; };
  }

  /* A frame that holds more than it shows fades at that edge (.more right, .more-l left, .more-b below) until it is scrolled to
     its end: the only sign that the month grid and the action list go on. The left fade starts beside what stands still there:
     the pinned first column (tables.css), the ladder's open details (ladder.css). Follows scrolling, changes of size and new
     content (the action list replaces its table). */
  function scrollCue(frame) {
    var sync = function () {
      frame.classList.toggle('more', frame.scrollWidth - frame.clientWidth - frame.scrollLeft > 2); frame.classList.toggle('more-l', frame.scrollLeft > 2);
      frame.classList.toggle('more-b', frame.scrollHeight - frame.clientHeight - frame.scrollTop > 2);
    };
    var ro = A.onSize(sync);
    var watch = function () { if (ro) { ro.disconnect(); ro.observe(frame); if (frame.firstElementChild) ro.observe(frame.firstElementChild); } sync(); };
    frame.addEventListener('scroll', sync, { passive: true });
    if (window.MutationObserver) new MutationObserver(watch).observe(frame, { childList: true });
    watch(); return frame;
  }
  /* The edge fade (.more, .more-l, .more-b in organisms.css) on what scrolls outside a card's frame: a row of pill tabs to
     both sides, the drawer and a page's menu below. scrollCue does the same for a frame. Follows scrolling, changes of size and new content. */
  function edgeCue(box) {
    var sync = function () {
      box.classList.toggle('more', box.scrollWidth - box.clientWidth - box.scrollLeft > 2); box.classList.toggle('more-l', box.scrollLeft > 2);
      box.classList.toggle('more-b', box.scrollHeight - box.clientHeight - box.scrollTop > 2);
    };
    box.addEventListener('scroll', sync, { passive: true });
    A.onSize(sync, [box].concat(Array.prototype.slice.call(box.children)));
    if (window.MutationObserver) new MutationObserver(sync).observe(box, { childList: true });
    sync(); return box;
  }
  V.scrollCue = scrollCue; V.edgeCue = edgeCue;
  V.charts = charts; V.hasData = hasData; V.mLabel = mLabel; V.bucketOf = bucketOf; V.SERIES = SERIES; V.chart = chart; V.axisStyle = axisStyle;
  V.tipStyle = tipStyle; V.tipRow = tipRow; V.zooms = zooms; V.hovers = hovers; V.ground = ground; V.px = px; V.compact = compact; V.niceStep = niceStep; V.floorLine = floorLine; V.markShort = markShort; V.fitMark = fitMark; V.yearAxis = yearAxis; V.sw = sw; V.solverNote = solverNote; V.gridNote = gridNote; V.toggleLegend = toggleLegend;
  V.depName = depName; V.trancheBank = trancheBank;
  /* The plan on screen in legends, cards and columns: the optimiser's words for its own plans, the method's for a plan
     from FIFORev ("Optimiert" → "FIFORev", also as a column of the scenario table; the scenario card's hint). */
  var FIFO_WORDS = { leg_opt: 'fre_nameFifo', sc_T: 'fre_scT', scenHint: 'fre_scenHint' };
  V.planLabel = function (key) { return FIFO_WORDS[key] && A.view && A.view.engine === 'fifo' ? A.t(FIFO_WORDS[key]) : A.t(key); };
  // what the views say while a run is under way: the optimiser "optimises", FIFORev and a comparison "calculate"
  V.busyText = function () { return A.t(A.runKind === 'fifo' ? 'fre_busyFifo' : A.runKind === 'both' ? 'fre_busyBoth' : 's_solving'); };
  /* The interest up to the last secured month T has one name in every view and both spreadsheets: until the shortfall, or,
     for a plan that never runs short within the horizon of H months, until its end. */
  V.interestLabel = function (T, H) { return A.t(T >= H - 1 ? 'k_interestAll' : 'k_interest'); };
  // "1 Monat", "52 Monate"
  V.monthsText = function (n) { return n === 1 ? A.t('rp_mo1') : A.t('k_months', { n: n }); };
})();
