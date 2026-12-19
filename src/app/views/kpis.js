/* ===== views/kpis.js: the overview tiles at the top of the results =====
   Three kinds of tile in #kpis: the headline ("Liquidität gesichert bis", with one dot per month of the horizon), the next
   step in the opposite tone ("Als Nächstes"), and three figure tiles (interest, locked capital, months gained). Every state
   with a result draws them in place. Before a result (an example loaded, not yet calculated, a run under way, a plan the
   method refused) the same five tiles stand as quiet placeholders on the card ground: no brand, no opposite tone, no dots.
   The long notes on a result sit in a disclosure (.disclosure, controls.css) on the headline tile. */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var hasData = V.hasData, mLabel = V.mLabel, solverNote = V.solverNote, gridNote = V.gridNote; // shared.js
  var NEXT_ROWS = 4; // placements "Als Nächstes" lists at least; beside the headline tile, as many as its height has room for
  var notesOpen = false; // the notes disclosure stays open across re-renders

  function sk(w) { return '<span class="sk" style="width:' + w + '"></span>'; }
  function div(cls, html) { return el('div', { class: cls, html: html }); }
  function sg(n) { return (n > 0 ? '+' : '') + n; }
  function years(n) { return t('k_years', { y: new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(n / 12) }); }
  function shortYear(y) { return '’' + String(y).slice(2); }

  // the months of the horizon, from the first plan month (the start date's month when it is the 1st, else the next one)
  function horizonMonths(P) { return P.months.slice(0, P.H); }

  // one dot per month, a row per calendar year: filled up to T, the first uncovered month marked, the rest hollow
  function dots(months, T, label) {
    var rows = [], cur = null;
    months.forEach(function (ym, i) {
      if (!cur || cur.y !== ym.y) { cur = { y: ym.y, cells: [] }; rows.push(cur); }
      cur.cells[ym.m - 1] = i <= T ? 'f' : i === T + 1 ? 'x' : 'o';
    });
    var box = el('div', { class: 'ov-dots ' + (rows.length > 20 ? 's3' : rows.length > 12 ? 's2' : 's1'), role: 'img', 'aria-label': label });
    rows.forEach(function (r) {
      var row = el('div', { class: 'ov-dr' }, el('span', { class: 'ov-dy', text: String(r.y) }));
      for (var c = 0; c < 12; c++) row.appendChild(el('i', { class: 'd ' + (r.cells[c] || 'e') }));
      box.appendChild(row);
    });
    return box;
  }

  // the headline tile; o: { lab, val, line, sub, months, T, covered, notes, see, bad }
  function hero(o) {
    var n = el('div', { class: 'kpi hero' + (o.bad ? ' bad' : '') }, div('lab', o.lab), div('val', o.val),
      o.line ? div('ov-line', o.line) : null, o.sub ? div('sub', o.sub) : null);
    if (o.months) {
      var H = o.months.length;
      n.appendChild(dots(o.months, o.T, t('ov_dotsAlt', { n: o.covered, h: H })));
      n.appendChild(div('ov-cap', esc(t('ov_dotsCap', { n: o.covered, h: H }))));
    }
    if (o.notes && o.notes.length) {
      var d = el('details', { class: 'disclosure ov-notes', ontoggle: function () { notesOpen = d.open; } },
        el('summary', { text: o.notes.length === 1 ? t('ov_notes1') : t('ov_notes', { n: o.notes.length }) }),
        el('ul', null, o.notes.map(function (h) { return el('li', { html: h }); })));
      if (notesOpen) d.open = true;
      n.appendChild(d);
    }
    return n;
  }

  // a figure tile: the text on one side, a small chart on the other (side by side or stacked, as the grid allows)
  function fig(cls, title, val, subs, viz) {
    return el('div', { class: 'kpi ov-fig ' + cls },
      el('div', { class: 'ov-txt' }, div('lab', title), val, (subs || []).map(function (s) { return s ? div('sub', s) : null; })),
      viz ? el('div', { class: 'ov-viz' }, viz) : null);
  }

  // interest per calendar year up to T*, as bars; the largest carries its amount
  function interestBars(v) {
    var P = v.P, s = v.sim, T = s.Tstar, ys = [], cur = null, i;
    if (T < 0 || !s.intTG || !s.intFG) return null;
    for (i = 0; i <= T && i < P.H; i++) {
      var y = P.months[i].y;
      if (!cur || cur.y !== y) { cur = { y: y, v: 0 }; ys.push(cur); }
      cur.v += (+s.intTG[i] || 0) + (+s.intFG[i] || 0);
    }
    var max = 0, best = 0; ys.forEach(function (x, k) { if (x.v > max) { max = x.v; best = k; } });
    if (!(max > 0)) return null;
    var few = ys.length <= 6, last = ys.length - 1;
    var box = el('div', { class: 'ov-bars', role: 'img', 'aria-label': t('ov_intYears') + ': ' + ys.map(function (x) { return x.y + ' ' + A.eur(x.v); }).join('; ') });
    ys.forEach(function (x, k) {
      var edge = k === 0 && last > 0 ? ' first' : k === last && last > 0 ? ' last' : '';
      box.appendChild(el('div', { class: 'ov-yc' + edge, title: x.y + ': ' + A.eur(x.v) },
        el('span', { class: 'ov-yt' }, k === best ? el('span', { text: A.eur(x.v) }) : null),
        el('span', { class: 'ov-ya' }, el('i', { class: 'ov-yb' + (k === best ? ' max' : ''), style: 'height:' + Math.max(2, 100 * x.v / max).toFixed(1) + '%' })),
        el('span', { class: 'ov-yl' }, few || k === 0 || k === last ? el('span', { text: shortYear(x.y) }) : null)));
    });
    return box;
  }

  // the share locked in deposits: the average as a bar, the peak as a mark
  function lockMeter(avg, peak) {
    return el('div', { class: 'ov-meter', 'aria-hidden': 'true' },
      el('i', { class: 'ov-mf', style: 'width:' + Math.max(0, Math.min(100, avg)).toFixed(1) + '%' }),
      el('i', { class: 'ov-mk', style: 'left:' + Math.max(0, Math.min(100, peak)).toFixed(1) + '%' }));
  }

  // how far each of the three plans reaches, as bars on the horizon, each in its plan's colour as the strategy charts draw
  // it; r[2] names the plan: opt, tg or nv
  function runs(P, list) {
    return el('div', { class: 'ov-runs' }, list.map(function (r) {
      var n = Math.max(0, r[1]);
      return el('div', { class: 'ov-run' + (r[2] === 'opt' ? ' me' : '') }, el('span', { class: 'ov-rn', text: r[0] }), el('span', { class: 'ov-rv', text: V.monthsText(n) }),
        el('i', { class: 'ov-rb p-' + r[2], 'aria-hidden': 'true', style: 'width:' + (100 * Math.min(n, P.H) / P.H).toFixed(1) + '%' }));
    }));
  }

  // "Als Nächstes": the first date with something to do, its sum, its placements, how many follow, the way to the list.
  // box._rows(n) lists the first n placements of that date; fitNext() picks n by the room beside the headline tile
  function nextTile(v) {
    var fifo = v.engine === 'fifo', box = el('div', { class: 'kpi ov-next' });
    var list = V.buildActions(v).filter(function (a) {
      return fifo ? ['place', 'transfer', 'withdrawal', 'top-up', 'closure'].indexOf(a.type) >= 0 && ['automatic-interest', 'external-payment'].indexOf(a.role) < 0 : a.type === 'place';
    });
    box.appendChild(el('div', { class: 'ov-nh' }, div('lab', esc(t('ov_next'))), list.length ? el('span', { class: 'ov-nd', text: list[0].when }) : null));
    if (!list.length) { // nothing to place (FIFORev: no instruction at all): say so, and offer no way to an empty list
      box.appendChild(div('val', esc(t(fifo ? 'ov_noneFifo' : 'ov_none'))));
      box.appendChild(div('sub', esc(t(fifo ? 'ov_noneFifoSub' : 'ov_noneSub'))));
      return box;
    }
    var group = list.filter(function (a) { return a.when === list[0].when; }), sum = 0, k = group.length, later = list.slice(k);
    group.forEach(function (a) { sum += +a.amount || 0; });
    box.appendChild(el('div', { class: 'val', text: fifo ? A.eur2(sum) : A.eur(sum) }));
    box.appendChild(el('div', { class: 'sub', text: fifo ? t(k === 1 ? 'ov_nextFifo1' : 'ov_nextFifo', { n: k }) : t(k === 1 ? 'ov_nextSum1' : 'ov_nextSum', { n: k }) }));
    var ul = box.appendChild(el('ul', { class: 'ov-rows' })), more = box.appendChild(div('sub ov-more', ''));
    function row(a) {
      var title, sub;
      if (fifo) { // from where to where; within one bank the bank is named once, by V.depName's rule: "Bank B → Premium · 36 M"
        var from = String(a.bank || '–'), to = a.product && a.product !== '–' ? String(a.product) : '';
        var bk = a.fromRef && a.fromRef.bank != null ? String(a.fromRef.bank) : from, same = !(a.toRef && a.toRef.bank != null && String(a.toRef.bank) !== bk);
        if (to && same && to.indexOf(bk + ' · ') === 0) to = to.slice(bk.length + 3);
        title = t('fre_action_' + a.type); sub = from + (to ? ' → ' + to : '');
      } else {
        var p = String(a.product || ''), cut = p.indexOf(' · '); // "Festgeld 6 M · Flex": the kind, then the product's name
        title = cut < 0 ? p : p.slice(0, cut);
        sub = [V.depName(a.bank, cut < 0 ? '' : p.slice(cut + 3)), a.rate ? A.pct(a.rate * 100) : '', a.pinned ? t('t_pinned') : ''].filter(Boolean).join(' · ');
      }
      return el('li', { class: 'ov-row' }, el('span', { class: 'ov-rl' }, el('span', { class: 'ov-rt', text: title }), sub ? el('span', { class: 'ov-rs', text: sub }) : null),
        el('span', { class: 'ov-ra', text: fifo ? A.eur2(a.amount) : A.eur(a.amount) }));
    }
    box._max = k;
    box._rows = function (n) {
      n = Math.max(1, Math.min(k, n)); ul.innerHTML = '';
      group.slice(0, n).forEach(function (a) { ul.appendChild(row(a)); });
      var rest = k - n, parts = [];
      if (rest > 0) parts.push(t(rest > 1 ? 'ov_sameDay' : fifo ? 'ov_sameDayFifo1' : 'ov_sameDay1', { n: rest }));
      if (later.length) parts.push(t((fifo ? 'ov_laterFifo' : 'ov_later') + (later.length === 1 ? '1' : ''), { n: later.length, d: A.dateStr(later[later.length - 1].sort, false) }));
      more.textContent = parts.join(' '); more.classList.toggle('hide', !parts.length);
    };
    box._rows(NEXT_ROWS);
    box.appendChild(el('button', { type: 'button', class: 'btn on-inverse ov-all', 'aria-controls': 'sec-actions', text: t('ov_all'), onclick: function () {
      var s = $('sec-actions'); if (s) s.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    } }));
    return box;
  }

  // "Als Nächstes" beside the headline tile lists as many placements as the headline tile's height has room for, and ends where
  // its list ends (kpis.css: it does not stretch); under the headline tile (narrow widths) it lists NEXT_ROWS. A new width can
  // move the tiles, so the observer fits again when the width of #kpis changes.
  var fitWidth = -1, fitObs = null;
  function fitNext() {
    var box = $('kpis'), h = box.querySelector('.ov > .hero'), n = box.querySelector('.ov > .ov-next');
    fitWidth = box.clientWidth;
    if (!fitObs && window.ResizeObserver) { fitObs = new ResizeObserver(function () { if (box.clientWidth !== fitWidth) fitNext(); }); fitObs.observe(box); }
    if (!h || !n || !n._rows) return;
    n._rows(NEXT_ROWS);
    var room = h.offsetHeight;
    if (!room || n.offsetTop >= h.offsetTop + room) return; // hidden, or under the headline tile
    for (var k = NEXT_ROWS + 1; k <= n._max; k++) { n._rows(k); if (n.offsetHeight > room) { n._rows(k - 1); break; } }
  }

  // the notes on a result: the limit on new deposits, a search without a time limit, the LP bound, the grid, the fallback solver
  function resultNotes(v) {
    var P = v.P, res = v.res, T = v.sim.Tstar, out = [], c = P.trancheCap, f = res.free, n = (res.placements || []).length + P.pins.length;
    if (T >= 0 && T < P.H - 1) { // the bound is measured against the plan without a limit
      var open = (res.notes || []).some(function (x) { return x.indexOf('milp_timeout_at_') === 0; }); // the search budget ran out at some month: nothing was proven
      if (res.TLP > (f ? f.T : T)) out.push(A.term('lprel', t(open ? 'k_boundOpen' : 'k_bound', { m: mLabel(P, res.TLP) })));
    }
    if (c && c.on) { // the limit on new deposits: kept with room to spare, or what it costs against the plan without it
      var s;
      if (!f) s = t(n === 1 ? 'ov_maxFree1' : 'k_maxFree', { n: c.max, k: n });
      else {
        s = t('k_max', { n: c.max });
        if (f.T > res.T) s += ' ' + t('k_maxT', { m: mLabel(P, f.T), f: f.n + P.pins.length }) + ((res.notes || []).some(function (x) { return x.indexOf('cap_timeout_at_') === 0; }) ? ' ' + t('k_maxOpen', { m: mLabel(P, res.T + 1) }) : '');
        else if (f.wealth != null && res.wealth != null && f.wealth - res.wealth >= 0.005) s += ' ' + t('k_maxW', { f: f.n + P.pins.length, d: f.wealth - res.wealth < 1000 ? A.eur2(f.wealth - res.wealth) : A.eur(f.wealth - res.wealth) });
        else s += ' ' + t('k_maxSame', { f: f.n + P.pins.length });
      }
      out.push(esc(s));
    }
    var u = res.stages && res.stages.unlimited;
    if (u) out.push(esc(t(u === 'stopped' ? 'k_moreStopped' : 'k_moreDone')));
    [gridNote(res), solverNote(res)].forEach(function (h) { if (h) out.push(h.replace(/^<br>/, '')); });
    return out;
  }

  function renderKpis() {
    var box = $('kpis'); box.innerHTML = ''; box.setAttribute('aria-label', t('ov_label'));
    var grid = box.appendChild(el('div', { class: 'ov' })), v = A.view, add = function (n) { return grid.appendChild(n); };
    var safe = A.term('tstar', t('k_safe'));
    if (!hasData(A.state) || (!v && !A.lastError)) { // before a result (also while the first run is under way): the tiles that will appear, quiet, without numbers
      box.classList.add('skeleton');
      add(el('div', { class: 'kpi hero quiet' }, div('lab', esc(t('k_safe'))), div('val', sk('11rem')), div('ov-line', sk('16rem')), div('sub', sk('12rem'))));
      add(el('div', { class: 'kpi ov-next quiet' }, div('lab', esc(t('ov_next'))), div('val', sk('7rem')), div('sub', sk('10rem')), div('sub', sk('14rem'))));
      add(fig('k-int', esc(t('k_interest')), div('val', sk('6rem')), [sk('8rem')]));
      add(fig('k-lock', esc(t('k_locked')), div('val', sk('4rem')), [sk('7rem')]));
      add(fig('k-gain', esc(t('k_gain')), div('val', sk('5rem')), [sk('8rem')]));
      return;
    }
    box.classList.remove('skeleton');
    if (!v) { add(hero({ lab: safe, val: '–', sub: esc(t('v_hint')), bad: true })); return; } // the last run failed
    var P = v.P, T = v.sim.Tstar, H = P.H, res = v.res, fifo = v.engine === 'fifo', g1 = T - v.base.tg.Tstar, g2 = T - v.base.naive.Tstar;
    var o = { lab: safe, months: horizonMonths(P), T: T, covered: Math.max(0, Math.min(H, T + 1)), notes: fifo || T < 0 ? [] : resultNotes(v) };
    if (T >= 0) o.line = esc([V.monthsText(T + 1), years(T + 1), t('ov_gainTG', { n: sg(g1) })].join(' · '));
    if (T < 0) { o.val = esc(t('k_none')); o.bad = true; }
    else if (T >= H - 1) { o.val = '≥ ' + esc(mLabel(P, T, true)); o.sub = esc(t('k_safeAll')); }
    else if (fifo) { // what falls short first: the minimum liquidity at month end, or a payment
      var sm = v.sim, fs = sm.firstShort;
      o.val = esc(mLabel(P, T, true));
      o.sub = esc(t('k_firstGap', { m: mLabel(P, T + 1, true) })) + (fs >= 0 ? ' · ' + esc(sm.shortKind === 'payment' ? t('fre_shortPay', { a: A.eur(sm.shortfall) }) : t('fre_shortFloor', { b: A.eur(sm.shortBalance), f: A.eur(P.floor[fs]) })) : '');
    } else {
      var slack = res.slack != null && res.slack > 0.005 ? res.slack : (res.slackLP != null && res.slackLP > 0.005 ? res.slackLP : null);
      o.val = esc(mLabel(P, T, true));
      o.sub = esc(t('k_firstGap', { m: mLabel(P, T + 1, true) })) + ' · ' + A.term('slack', slack != null ? t('k_slack', { a: A.eur(slack) }) : t('k_slackPlan', { a: A.eur(v.sim.shortfall) }));
    }
    var h = add(hero(o));
    if (!fifo) { h.appendChild(el('button', { type: 'button', class: 'rp-link', 'aria-controls': 'replay', text: t('rp_see'), onclick: function () { A.replay.open(); } })); A.replay.sync(); } // the step-by-step view of this result
    add(nextTile(v));
    // the total counts overnight money and deposits; the line below says how much the deposits earn (the ladder spreadsheet holds only those)
    add(fig('k-int', esc(t('k_interest')), div('val', esc(A.eur(v.sim.interestToT))), [esc(t('k_interestDep', { d: A.eur(v.sim.interestDepToT) })), esc(t('k_interestSub', { t: A.eur(v.sim.taxToT) }))], interestBars(v)));
    add(fig('k-lock', esc(t('k_locked')), div('val', esc(A.pct(100 * v.sim.lockShareAvg, 0))), [esc(t('k_lockedSub', { p: A.pct(100 * v.sim.lockSharePeak, 0).replace(' ', '\u00a0') }))], lockMeter(100 * v.sim.lockShareAvg, 100 * v.sim.lockSharePeak)));
    add(fig('k-gain', A.term('base', t('k_gain')), el('div', { class: 'ov-duo' },
      el('div', null, el('div', { class: 'val', text: sg(g1) + ' M' }), el('div', { class: 'sub', text: t('k_gainTG') })),
      el('div', null, el('div', { class: 'val', text: sg(g2) + ' M' }), el('div', { class: 'sub', text: t('k_gainNaive') }))),
      [fifo ? esc(t('fre_gainNote')) : ''], // FIFORev plans by date, the comparison plans by month
      runs(P, [[V.planLabel('leg_opt'), T + 1, 'opt'], [t('leg_tg'), v.base.tg.Tstar + 1, 'tg'], [t('leg_naive'), v.base.naive.Tstar + 1, 'nv']])));
    fitNext();
  }

  V.renderKpis = renderKpis;
})();
