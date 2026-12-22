/* ===== views/kpis.js: the overview tiles at the top of the results =====
   Three kinds of tile (.tile, organisms.css) in #kpis: the headline ("Liquidität gesichert bis", .hero, or .bad without a
   plan, with one dot per month of the horizon), the next step (.inverse, "Als Nächstes"), and three figure tiles (interest,
   locked capital, months gained). Each has a .fig at the top. Before a result (an example loaded, not yet calculated, a run
   under way, a plan the method refused) the same five tiles stand without a tone and without dots.
   The long notes on a result sit in a disclosure (.disclosure, controls.css) on the headline tile. */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var hasData = V.hasData, mLabel = V.mLabel, solverNote = V.solverNote, gridNote = V.gridNote; // shared.js
  var NEXT_ROWS = 4, NEXT_MIN = 2; // placements "Als Nächstes" lists: under the headline tile, and at least beside it (there as many as fit)
  var notesOpen = false; // the notes disclosure stays open across re-renders

  function sk(w) { return '<span class="sk" style="width:' + w + '"></span>'; }
  function div(cls, html) { return el('div', { class: cls, html: html }); }
  // one figure (.fig, molecules.css): label, value, and the lines about it
  function figure(cls, lab, val, subs) {
    return el('div', { class: 'fig' + cls }, lab ? div('lab', lab) : null, val == null ? null : typeof val === 'string' ? div('val', val) : val, (subs || []).map(function (s) { return s ? div('sub', s) : null; }));
  }
  function sg(n) { return n < 0 ? '\u2212' + -n : (n > 0 ? '+' : '') + n; } // a signed number, with the minus sign
  function monthsGained(n) { return esc(sg(n).replace(/\d+$/, '') + V.monthsText(Math.abs(n))).replace(/ (.+)$/, ' <span class="small">$1</span>'); } // "+2 Monate", the unit smaller than the number
  function years(n) { var y = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(n / 12); return y === '1' ? t('k_years1') : t('k_years', { y: y }); }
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
    var box = el('div', { class: 'ov-dots ' + (rows.length > 20 ? 's3' : rows.length > 12 ? 's2' : 's1'), role: 'img', 'aria-label': label, style: '--n:' + rows.length + ';--half:' + Math.ceil(rows.length / 2) });
    rows.forEach(function (r) {
      var row = el('div', { class: 'ov-dr' }, el('span', { text: String(r.y) }));
      for (var c = 0; c < 12; c++) row.appendChild(el('i', { class: 'd ' + (r.cells[c] || 'e') }));
      box.appendChild(row);
    });
    return box;
  }

  // the headline tile; o: { lab, val, line, sub, months, T, covered, notes, see, bad }
  function hero(o) {
    var f = figure(' hero', o.lab, o.val, [o.sub]), n = el('div', { class: 'tile ov-main ' + (o.bad ? 'bad' : 'hero') }, f);
    if (o.line) f.insertBefore(el('div', { html: o.line }), f.querySelector('.val').nextSibling); // body text in the tile's ink, above the quiet line
    if (o.months) {
      var H = o.months.length;
      n.appendChild(el('div', { class: 'foot ov-hz' }, dots(o.months, o.T, t('ov_dotsAlt', { n: o.covered, h: H })), div('small', esc(t('ov_dotsCap', { n: o.covered, h: H })))));
    }
    if (o.notes && o.notes.length) {
      var d = el('details', { class: 'disclosure small', ontoggle: function () { notesOpen = d.open; fitNext(); } },
        el('summary', { text: o.notes.length === 1 ? t('ov_notes1') : t('ov_notes', { n: o.notes.length }) }),
        el('ul', { class: 'muted' }, o.notes.map(function (h) { return el('li', { html: h }); })));
      if (notesOpen) d.open = true;
      n.appendChild(d);
    }
    return n;
  }

  // a figure tile: the figure, and a small chart at its foot (beside it where the grid has three columns)
  function fig(cls, title, val, subs, viz) {
    return el('div', { class: 'tile ov-fig ' + cls }, figure('', title, val, subs), viz ? el('div', { class: 'foot' }, viz) : null);
  }

  // the covered months, grouped by calendar year: [{ y: 2027, at: [0, 1, …] }]
  function coveredYears(v) {
    var ys = [], P = v.P;
    for (var i = 0; i <= v.sim.Tstar && i < P.H; i++) {
      if (!ys.length || ys[ys.length - 1].y !== P.months[i].y) ys.push({ y: P.months[i].y, at: [] });
      ys[ys.length - 1].at.push(i);
    }
    return ys;
  }
  // one bar per calendar year; o: { label (what the bars show, for a screen reader), full (the value of a bar of full height),
  // say(value), top: write the largest value above its bar, track: draw the whole column behind the bar }. With many years
  // only the first and the last are named, and what is written stays within the chart's edges
  function yearBars(ys, o) {
    var few = ys.length <= 6, last = ys.length - 1, best = 0;
    ys.forEach(function (x, k) { if (x.v > ys[best].v) best = k; });
    return el('div', { class: 'ov-bars' + (few ? '' : ' many'), role: 'img', 'aria-label': o.label + ': ' + ys.map(function (x) { return x.y + ' ' + o.say(x.v); }).join('; ') }, ys.map(function (x, k) {
      var edge = k === 0 && last > 0 ? ' first' : k === last && last > 0 ? ' last' : '', h = Math.max(o.track ? 0 : 2, Math.min(100, 100 * x.v / o.full));
      return el('div', { class: 'ov-yc' + edge, title: x.y + ': ' + o.say(x.v) },
        o.top ? el('span', { class: 'ov-yt' }, k === best ? el('span', { text: o.say(x.v), style: few ? null : 'transform:translateX(-' + Math.round(100 * k / last) + '%)' }) : null) : null,
        el('span', { class: 'ov-ya' + (o.track ? ' track' : '') }, el('i', { class: 'ov-yb', style: 'height:' + h.toFixed(1) + '%' })),
        el('span', { class: 'ov-yl' }, few || k === 0 || k === last ? el('span', { text: shortYear(x.y) }) : null));
    }));
  }
  // interest per calendar year up to the last secured month; the largest carries its amount
  function interestBars(v) {
    var s = v.sim, ys = coveredYears(v), max = 0;
    if (!s.intTG || !s.intFG) return null;
    ys.forEach(function (x) { x.v = x.at.reduce(function (sum, i) { return sum + (+s.intTG[i] || 0) + (+s.intFG[i] || 0); }, 0); max = Math.max(max, x.v); });
    return max > 0 ? yearBars(ys, { label: t(s.Tstar >= v.P.H - 1 ? 'ov_intYearsAll' : 'ov_intYears'), full: max, say: A.eur, top: true }) : null;
  }
  // the share locked in deposits, on average per calendar year, in a column that stands for all the money
  function lockBars(v) {
    var s = v.sim, ys = coveredYears(v);
    if (!ys.length || !s.locked || !s.s) return null;
    ys.forEach(function (x) {
      x.v = x.at.reduce(function (sum, i) { var all = s.s[i] + s.locked[i] + (s.transit ? s.transit[i] : 0); return sum + (all > 0 ? s.locked[i] / all : 0); }, 0) / x.at.length;
    });
    return yearBars(ys, { label: t('ov_lockYears'), full: 1, say: function (x) { return A.pct(100 * x, 0); }, track: true });
  }

  // how far each of the three plans reaches, as bars on the horizon, each in its plan's colour as the strategy charts draw
  // it; r[2] names the plan: opt, tg or nv
  function runs(P, list) {
    return el('ul', { class: 'kvs plain ov-runs' }, list.map(function (r) {
      var n = Math.max(0, r[1]);
      return el('li', { class: 'kv' }, el('span', { class: 'k', text: r[0] }), el('span', { class: 'v', text: V.monthsText(n) }),
        el('span', { class: 'ov-rh', 'aria-hidden': 'true' }, n ? el('i', { class: 'ov-rb p-' + r[2], style: 'width:' + (100 * Math.min(n, P.H) / P.H).toFixed(1) + '%' }) : null)); // no month: no bar
    }));
  }

  // the new deposits of the optimiser's plan in the order they are due to be made
  function placements(v) {
    return v.sim.tranches.filter(function (tr) { return tr.kind !== 'existing'; }).map(function (tr) {
      var d = V.trancheDates(v.P, tr);
      return { sort: d.order, when: t(d.now ? 'a_now' : 'a_until', { d: A.dateStr(d.order, true) }), amount: tr.amount, title: V.trancheName(v.P, tr), sub: [V.trancheBank(v.P, tr), A.pct(tr.rate * 100), tr.pinned ? t('t_pinned') : ''].filter(Boolean).join(', ') };
    }).sort(function (a, b) { return LP.core.cmpDate(a.sort, b.sort); });
  }
  // a FIFORev account without its bank: "Premium, 36 M", "Tagesgeld"
  function accountIn(ref) {
    if (ref.savings) return t('fre_nameSavings');
    return ref.product ? [ref.product.label, ref.product.term ? ref.product.term + '\u00a0' + t('months_short') : ''].filter(Boolean).join(', ') : '';
  }

  /* What the headline of "Als Nächstes" counts: { sum, deposits (how many the sum goes into; 0: only transfers), orders }.
     A date that places deposits counts these alone, as the action list's sum "Anlagen" does: the transfers of that date
     bring the money there. Without deposits it is the money that moves between the own accounts: what an account passes on
     from a transfer that has arrived there by then was counted when it set out. */
  function dayMoney(day) {
    var cents = function (a) { return Math.round(100 * (+a.amount || 0)); }, add = function (n, a) { return n + cents(a); };
    var made = day.filter(function (a) { return a.type === 'place'; });
    if (made.length) return { sum: made.reduce(add, 0) / 100, deposits: made.length, orders: day.length };
    var left = {}, taken = 0; // left: what has arrived at an account and was not passed on
    day.filter(function (a) { return a.fromId != null; }).sort(function (a, b) { return String(a.debitDate).localeCompare(String(b.debitDate)); }).forEach(function (a) {
      if (!left[a.fromId]) left[a.fromId] = day.filter(function (b) { return b.toId === a.fromId; }).map(function (b) { return { by: String(b.settlementDate), n: cents(b) }; });
      var n = cents(a);
      left[a.fromId].forEach(function (x) { var k = x.by <= String(a.debitDate) ? Math.min(n, x.n) : 0; n -= k; x.n -= k; taken += k; });
    });
    var largest = day.reduce(function (n, a) { return Math.max(n, cents(a)); }, 0); // money that goes there and back moved all the same
    return { sum: Math.max(day.reduce(add, 0) - taken, largest) / 100, deposits: 0, orders: day.length };
  }

  // "Als Nächstes": the first date with something to do, its sum, its placements, how many follow, the way to the list.
  // box._rows(n) lists the first n placements, those of a later date under that date; fitNext() picks n by the room beside
  // the headline tile. box._day: how many the first date has, box._max: all of them
  function nextTile(v) {
    var fifo = v.engine === 'fifo', box = el('div', { class: 'tile inverse ov-next' });
    var list = fifo ? V.buildActions(v).filter(function (a) {
      return ['place', 'transfer', 'top-up', 'closure'].indexOf(a.type) >= 0 && a.role !== 'automatic-interest'; // a withdrawal pays what the inputs ask for, interest moves by itself
    }) : placements(v);
    if (!list.length) { // nothing to place (FIFORev: no instruction at all): say so, on a quiet tile, and offer no way to an empty list
      box.classList.remove('inverse');
      box.appendChild(figure('', esc(t('ov_next')), esc(t(fifo ? 'ov_noneFifo' : 'ov_none')), [esc(t(fifo ? 'ov_noneFifoSub' : 'ov_noneSub'))]));
      return box;
    }
    var group = list.filter(function (a) { return a.when === list[0].when; }), k = group.length, m = dayMoney(group), n = m.deposits || k;
    var says = !fifo ? 'ov_nextSum' : m.deposits ? 'ov_nextFifo' : m.sum ? 'ov_nextMove' : 'ov_nextEmpty'; // the sentence says what the sum counts; an account that is closed empty has none
    var f = box.appendChild(figure('', esc(t('ov_next')), esc(!m.sum ? t('fre_action_' + group[0].type) : fifo ? A.eur2(m.sum) : A.eur(m.sum)), [esc(t(says + (n === 1 && m.sum ? '1' : ''), { n: n }))]));
    f.firstChild.classList.add('ov-when'); f.firstChild.innerHTML = '<span>' + esc(t('ov_next')) + '</span><span class="small">' + esc(list[0].when) + '</span>'; // the date in the label's row
    var ul = box.appendChild(el('ul', { class: 'kvs lg' })), more = box.appendChild(div('small muted', ''));
    function row(a) {
      var title, sub;
      if (fifo) { // from where to where; within one bank the bank is named once: "Bank B → Premium, 36 M"
        var from = String(a.bank || '–'), to = a.product && a.product !== '–' ? String(a.product) : '';
        if (to && a.fromRef && a.toRef && a.fromRef.bank != null && a.fromRef.bank === a.toRef.bank && !(a.viaRefs || []).length) to = accountIn(a.toRef) || to;
        title = t('fre_action_' + a.type); sub = from + (to ? ' → ' + to : '');
      } else { title = a.title; sub = a.sub; }
      return el('li', { class: 'kv' }, el('span', { class: 'k' }, title, sub ? el('small', { text: sub }) : null), el('span', { class: 'v', text: fifo ? A.eur2(a.amount) : A.eur(a.amount) }));
    }
    box._day = k; box._max = list.length;
    box._rows = function (n) {
      n = Math.max(1, Math.min(list.length, n)); ul.innerHTML = '';
      list.slice(0, n).forEach(function (a, i) {
        if (i && a.when !== list[i - 1].when) ul.appendChild(el('li', { class: 'group-l', text: a.when }));
        ul.appendChild(row(a));
      });
      var rest = k - n, later = list.slice(Math.max(k, n)), parts = [];
      if (rest > 0) parts.push(t(rest > 1 ? 'ov_sameDay' : fifo ? 'ov_sameDayFifo1' : 'ov_sameDay1', { n: rest }));
      if (later.length) parts.push(t((fifo ? 'ov_laterFifo' : 'ov_later') + (later.length === 1 ? '1' : ''), { n: later.length, d: A.dateStr(later[later.length - 1].sort, false) }));
      more.textContent = parts.join(' '); more.classList.toggle('hide', !parts.length);
    };
    box._rows(Math.min(k, NEXT_ROWS));
    box.appendChild(el('button', { type: 'button', class: 'btn on-inverse foot', 'aria-controls': 'sec-actions', text: t('ov_all'), onclick: function () {
      var s = $('sec-actions'); if (s) s.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    } }));
    return box;
  }

  // "Als Nächstes" beside the headline tile lists as many placements as the row's height has room for; its button stands at the
  // foot (.foot), so both tiles end on one line; when the first date has fewer, the next dates follow. Under the headline tile
  // (narrow widths) it lists the first date's, at most NEXT_ROWS. A new width can move
  // the tiles, so the observer fits again when the width of #kpis changes.
  var fitWidth = -1, fitObs = null;
  function fitNext() {
    var box = $('kpis'), h = box.querySelector('.ov > .ov-main'), n = box.querySelector('.ov > .ov-next');
    fitWidth = box.clientWidth;
    if (!fitObs && window.ResizeObserver) { fitObs = new ResizeObserver(function () { if (box.clientWidth !== fitWidth) fitNext(); }); fitObs.observe(box); }
    if (!h || !n || !n._rows) return;
    var few = Math.min(n._day, NEXT_MIN), under = Math.min(n._day, NEXT_ROWS); n._rows(few);
    var room = h.offsetHeight; // the row as high as the headline tile, or as the figures beside it, need
    if (!room || n.offsetTop >= h.offsetTop + room) { n._rows(under); return; } // hidden, or under the headline tile
    n.style.alignSelf = 'start'; // measured at its own height
    for (var k = few + 1; k <= n._max; k++) { n._rows(k); if (n.offsetHeight > room) { n._rows(k - 1); break; } }
    n.style.alignSelf = '';
  }

  // the notes on a result: the limit on new deposits, a search without a time limit, the LP bound, the grid, the fallback solver
  function resultNotes(v) {
    var P = v.P, res = v.res, T = v.sim.Tstar, out = [], c = P.trancheCap, f = res.free, n = (res.placements || []).length + P.pins.length;
    if (T >= 0 && T < P.H - 1) { // the bound is measured against the plan without a limit
      var open = (res.notes || []).some(function (x) { return x.indexOf('milp_timeout_at_') === 0; }); // the search budget ran out at some month: nothing was proven
      if (res.TLP > (f ? f.T : T)) out.push(A.term('lprel', t(open ? 'k_boundOpen' : 'k_bound', { m: mLabel(P, res.TLP) })));
    }
    /* the search's note 'hint_beyond_model' (solver/optimize.js): the model could not confirm the month the simulator reaches
       without new deposits, so the plan is the one without them; 'order_repair' (optimizeOrder): the first plan, trimmed until
       it kept the order rule, is the result */
    if ((res.notes || []).indexOf('hint_beyond_model') >= 0) out.push(esc(t('k_hintModel')));
    if ((res.notes || []).indexOf('order_repair') >= 0) out.push(esc(t('k_orderRepair')));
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

  /* Above the tiles: what the verification notes about a plan of the optimiser that passes (A.view.warnings, sim.js
     verify). 'order_pins': pinned tranches of a month whose money is not on the account at the end of their order date;
     the plan keeps them (they are the user's own orders) and the optimiser adds nothing of its own in that month. A
     FIFORev view carries no warnings, so the box stays hidden for it. */
  function renderPlanNote() {
    var n = $('planNote'), v = A.view, P = v && v.P, list = v && v.engine === 'milp' && !A.lastError ? (v.warnings || []).filter(function (w) { return w.code === 'order_pins'; }) : [];
    n.replaceChildren(); n.classList.toggle('hide', !list.length);
    if (!list.length) return;
    n.appendChild(el('strong', { text: t('pn_title') }));
    list.forEach(function (w) {
      var pins = P.pins.filter(function (p) { return p.t === w.month; }).map(function (p) {
        var pr = P.products[p.k] || {};
        return t('pn_pinItem', { a: A.eur(p.amount), b: V.depName(pr.bank, pr.label) || t('fg'), L: pr.term });
      });
      n.appendChild(el('p', { text: t(pins.length === 1 ? 'pn_pins1' : 'pn_pinsN', { m: mLabel(P, w.month, true), list: pins.join('; '), d: A.dateStr(w.date, true), a: A.eur2(w.missing) }) }));
    });
    n.appendChild(el('p', { text: t('pn_fix') }));
  }
  V.renderPlanNote = renderPlanNote;

  function renderKpis() {
    var box = $('kpis'); box.innerHTML = ''; box.setAttribute('aria-label', t('ov_label'));
    renderPlanNote();
    var grid = box.appendChild(el('div', { class: 'ov' })), v = A.view, add = function (n) { return grid.appendChild(n); };
    var safe = A.term('tstar', t('k_safe'));
    if (!hasData(A.state) || (!v && !A.lastError)) { // before a result (also while the first run is under way): the tiles that will appear, quiet, without numbers
      box.classList.add('skeleton');
      add(fig('ov-main', esc(t('k_safe')), sk('11rem'), [sk('16rem'), sk('12rem')]));
      add(fig('ov-next', esc(t('ov_next')), sk('7rem'), [sk('10rem'), sk('14rem')]));
      add(fig('k-int', esc(t('k_interest')), sk('6rem'), [sk('8rem')]));
      add(fig('k-lock', esc(t('k_locked')), sk('4rem'), [sk('7rem')]));
      add(fig('k-gain', esc(t('k_gain')), sk('5rem'), [sk('8rem')]));
      return;
    }
    box.classList.remove('skeleton');
    if (!v) { add(hero({ lab: safe, val: '–', sub: esc(t('v_hint')), bad: true })); return; } // the last run failed
    var P = v.P, T = v.sim.Tstar, H = P.H, res = v.res, fifo = v.engine === 'fifo', g1 = T - v.base.tg.Tstar, g2 = T - v.base.naive.Tstar;
    var o = { lab: safe, months: horizonMonths(P), T: T, covered: Math.max(0, Math.min(H, T + 1)), notes: fifo || T < 0 ? [] : resultNotes(v) };
    if (T >= 0) o.line = esc([V.monthsText(T + 1), T + 1 < 12 ? '' : years(T + 1), t(g1 > 0 ? 'ov_more' : g1 < 0 ? 'ov_fewer' : 'ov_same', { n: Math.abs(g1) })].filter(Boolean).join(', '));
    if (T < 0) { o.val = esc(t('k_none')); o.bad = true; }
    else if (T >= H - 1) { o.val = '≥ ' + esc(mLabel(P, T, true)); o.sub = esc(t('k_safeAll')); }
    else if (fifo) { // what falls short first: the minimum liquidity at month end, or a payment
      var sm = v.sim, fs = sm.firstShort;
      o.val = esc(mLabel(P, T, true));
      o.sub = esc(t('za_gapFrom', { m: mLabel(P, T + 1, true) })) + (fs >= 0 ? ', ' + esc(sm.shortKind === 'payment' ? t('fre_shortPay', { a: A.eur(sm.shortfall) }) : t('fre_shortFloor', { b: A.eur(sm.shortBalance), f: A.eur(P.floor[fs]) })) : '');
    } else {
      var slack = res.slack != null && res.slack > 0.005 ? res.slack : (res.slackLP != null && res.slackLP > 0.005 ? res.slackLP : null);
      o.val = esc(mLabel(P, T, true));
      o.sub = esc(t('za_gapFrom', { m: mLabel(P, T + 1, true) })) + ', ' + A.term('slack', slack != null ? t('k_slack', { a: A.eur(slack) }) : t('k_slackPlan', { a: A.eur(v.sim.shortfall) }));
    }
    var h = add(hero(o));
    if (!fifo) { h.appendChild(el('button', { type: 'button', class: 'rp-link', 'aria-controls': 'replay', text: t('rp_see'), onclick: function () { A.replay.open(); } })); A.replay.sync(); } // the step-by-step view of this result
    add(nextTile(v));
    // the total counts overnight money and deposits; the line below says how much the deposits earn (the ladder spreadsheet holds only those)
    add(fig('k-int', esc(V.interestLabel(T, H)), esc(A.eur(v.sim.interestToT)), [esc(t('k_interestDep', { d: A.eur(v.sim.interestDepToT) })), esc(t('k_interestSub', { t: A.eur(v.sim.taxToT) }))], interestBars(v)));
    add(fig('k-lock', esc(t('k_locked')), esc(A.pct(100 * v.sim.lockShareAvg, 0)), [esc(t(T >= H - 1 ? 'k_lockedSubAll' : 'k_lockedSub')), esc(t('k_lockedPeak', { p: A.pct(100 * v.sim.lockSharePeak, 0) }))], lockBars(v)));
    add(fig('k-gain', A.term('base', t('k_gain')), el('div', { class: 'figs ov-duo' }, figure('', '', monthsGained(g1), [esc(t('k_gainTG'))]), figure('', '', monthsGained(g2), [esc(t('k_gainNaive'))])),
      [fifo ? esc(t('fre_gainNote')) : ''], // FIFORev plans by date, the comparison plans by month
      runs(P, [[V.planLabel('leg_opt'), T + 1, 'opt'], [t('leg_tg'), v.base.tg.Tstar + 1, 'tg'], [t('leg_naive'), v.base.naive.Tstar + 1, 'nv']])));
    fitNext();
  }

  V.renderKpis = renderKpis; V.dayMoney = dayMoney;
})();
