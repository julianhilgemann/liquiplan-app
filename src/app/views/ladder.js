/* ===== views/ladder.js: ladder (Gantt), per year or for the whole horizon, and the calendar dates of a tranche ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var mLabel = V.mLabel, bucketOf = V.bucketOf, trancheBank = V.trancheBank; // shared.js

  function trancheName(P, tr) { return tr.kind === 'existing' ? (tr.label || t('d_existing')) : t('fg') + ' ' + tr.term + '\u00a0' + t('months_short'); }
  // the detail's Product field, beside its Bank field: a new deposit adds its product's name to the term
  function trancheProduct(P, tr) { var l = tr.kind === 'existing' ? '' : String((P.products[tr.k] || {}).label || '').trim(); return trancheName(P, tr) + (l ? ', ' + l : ''); }
  function amountAt(tr) { return t('l_at', { a: A.money(tr.amount), r: A.pct(tr.rate * 100) }); } // "3.000 € zu 3,25 %"
  function trancheDates(P, tr) {
    if(tr.exactDates){var e=tr.exactDates;return {order:e.order?C.parseISO(e.order):null,value:e.value?C.parseISO(e.value):null,due:C.parseISO(e.due),release:C.parseISO(e.release),arrival:e.arrival?C.parseISO(e.arrival):null,now:false};}
    var idx0 = P.idx0, pm = C.ymOf(idx0 + tr.start), dm = C.ymOf(idx0 + (tr.kind==='new'?tr.start+tr.term:tr.due)), out = {};
    if (tr.kind === 'existing') { out.due = findExisting(P, tr) || { y: dm.y, m: dm.m, d: 1 }; return out; }
    out.value = C.firstBusinessDay(pm.y, pm.m);
    var prev = C.ymOf(idx0 + tr.start - 1), ord = C.penultimateBusinessDay(prev.y, prev.m);
    out.now = C.cmpDate(ord, P.start) < 0; out.order = out.now ? C.nextBusinessDay(P.start) : ord;
    if (out.now && C.cmpDate(out.order, out.value) > 0) out.value = out.order;
    out.due = C.nextBusinessDay({ y: dm.y, m: dm.m, d: Math.min(out.value.d, C.daysInMonth(dm.y, dm.m)) });
    return out;
  }
  function findExisting(P, tr) { for (var i = 0; i < P.existing.length; i++) if (P.existing[i].id === tr.id) return P.existing[i].date; return null; }
  function trancheTotals(tr) { // payout and interest over the full life (also for tranches still open at the end of the horizon)
    var r = tr.rate, L = tr.term, n = Math.floor((L - 1) / 12), f = L - 12 * n, interest;
    if(tr.exactDates) interest=tr.final-tr.amount+(tr.interim||[]).reduce(function(n,e){return n+e.amount;},0);
    else if (tr.kind === 'existing') interest = tr.final!=null?tr.final-tr.amount+(tr.interim||[]).reduce(function(n,e){return n+e.amount;},0):tr.amount*r*L/12;
    else if (tr.conv === 'annual') interest = tr.amount * r * (n + f / 12);
    else if (tr.conv === 'quarterly') {var q=Math.floor(L/3);interest=tr.amount*(Math.pow(1+r/4,q)*(1+r*(L-3*q)/12)-1);}
    else if (tr.conv === 'compound') interest = tr.amount * (Math.pow(1 + r, n) * (1 + r * f / 12) - 1);
    else interest = tr.amount * r * L / 12;
    return { interest: interest, payout: tr.amount + interest, yield: L > 0 ? Math.pow(1 + interest / tr.amount, 12 / L) - 1 : 0 };
  }
  A.trancheTotals = trancheTotals; A.trancheDates = trancheDates;
  var lad = { mode: null, year: null, open: null };
  A.lad = lad;
  // the spreadsheet download (export.js) is offered only for a result that matches the inputs; otherwise the button says why
  /* What in a plan of the optimiser neither spreadsheet can show yet, as sentences that name the products and holdings:
     a product compounding quarterly; a payout that reaches the current account only in a later month than its
     maturity (processing or transfer days); credit dates for the overnight money; a holding with its own contract
     opening or final payout. Empty when the spreadsheets can show the plan. */
  function xlsxPending(P) {
    var out = [], names = function (list) { return list.map(function (s) { return t('imp_q', { s: s }); }).filter(function (s, i, a) { return a.indexOf(s) === i; }).join(', '); };
    var hold = function (x) { return x.label || t('newExist'); }, prod = function (p) { return V.depName(p.bank, p.label) || t('fg') + ' ' + p.term + '\u00a0' + t('months_short'); };
    var q = P.products.filter(function (p) { return p.conv === 'quarterly'; }).map(prod);
    var late = P.products.filter(function (p) { return (p.releaseOffsets || []).some(Boolean); }).map(prod).concat(P.existing.filter(function (x) { return x.contractT !== x.t; }).map(hold));
    var open = P.existing.filter(function (x) { return x.payoutMode === 'contract'; }).map(hold), paid = P.existing.filter(function (x) { return x.payoutMode === 'exact'; }).map(hold);
    if (q.length) out.push(t('fre_xlsxQuarterly', { p: names(q) }));
    if (late.length) out.push(t('fre_xlsxRelease', { p: names(late) }));
    if (P.creditMonths) out.push(t('fre_xlsxCredit'));
    if (open.length) out.push(t('fre_xlsxOpening', { p: names(open) }));
    if (paid.length) out.push(t('fre_xlsxPayout', { p: names(paid) }));
    return out;
  }
  function xlsxBlock() { if (A.view && A.view.engine === 'fifo') return 'fre_xlsxFifo'; if (A.view && xlsxPending(A.view.P).length) return 'fre_xlsxPending'; return A.busy ? 'lx_busy' : !A.view ? (A.lastError ? 'v_hint' : 'lx_none') : A.stale ? 'lx_stale' : null; }
  // the reason in words: for a plan the spreadsheets cannot show yet, the lead-in and what in this plan is the cause
  function xlsxWhy(why) { if (why !== 'fre_xlsxPending') return t(why); var c = xlsxPending(A.view.P); return t('fre_xlsxPending') + ' ' + t(c.length > 1 ? 'fre_xlsxWhyN' : 'fre_xlsxWhy', { c: c.join('; ') }); }
  function syncXlsx() {
    var b = $('ladXlsx'); if (!b) return;
    var why = xlsxBlock(), text = why && xlsxWhy(why);
    b.setAttribute('aria-disabled', why ? 'true' : 'false'); b.title = why ? text : t('lx_aria');
    b.setAttribute('aria-label', why ? t('lx_aria') + '. ' + text : t('lx_aria'));
    var m = $('btnDlXlsx'), no = why === 'fre_xlsxFifo' || why === 'fre_xlsxPending'; // the full workbook in the menu: the same reason
    if (m) { m.setAttribute('aria-disabled', no ? 'true' : 'false'); if (no) m.title = text; else m.removeAttribute('title'); }
  }
  A.ladXlsxBlock = xlsxBlock; A.syncLadXlsx = syncXlsx; A.ladXlsxWhy = function () { var why = xlsxBlock(); return why ? xlsxWhy(why) : ''; };
  /* export.js (included after the views) refuses both downloads with the key above as its toast. For a plan the
     spreadsheets cannot show yet, the toast names the cause instead: both downloads are wrapped once the page's
     script has run. */
  Promise.resolve().then(function () {
    ['exportXlsx', 'exportLadderXlsx'].forEach(function (k) {
      var f = A[k]; if (typeof f !== 'function') return;
      A[k] = function () { if (xlsxBlock() === 'fre_xlsxPending') { A.toast(xlsxWhy('fre_xlsxPending'), true); return Promise.resolve(); } return f.apply(this, arguments); };
    });
  });
  function kindOf(tr) { return tr.kind === 'existing' ? 'ex' : bucketOf(tr.term); } // the chart series a deposit belongs to
  function renderLadder() {
    syncXlsx();
    var v = A.view, g = $('gantt'), leg = $('ladderLegend'); g.innerHTML = ''; leg.innerHTML = ''; $('ladYears').innerHTML = '';
    // only what the ladder shows is listed
    var has = function (k) { return v.sim.tranches.some(function (tr) { return k === 'pin' ? tr.pinned : kindOf(tr) === k; }); };
    [['f1', 'seriesF1'], ['f2', 'seriesF2'], ['f3', 'seriesF3'], ['f4', 'seriesF4'], ['ex', 'seriesEx']].forEach(function (s) { if (!v || has(s[0])) leg.appendChild(el('span', null, el('i', { class: 'key', style: 'background:var(--c-' + s[0] + ')' }), t(s[1]))); });
    if (!v || has('pin')) leg.appendChild(el('span', { html: '<i class="key" style="box-shadow:inset 0 0 0 2px var(--ink)"></i>' + A.term('pin', t('d_pinned')) }));
    if (!lad.mode) lad.mode = window.matchMedia('(max-width: 900px)').matches ? 'year' : 'all';
    $('ladYear').setAttribute('aria-pressed', lad.mode === 'year'); $('ladAll').setAttribute('aria-pressed', lad.mode === 'all');
    $('ladPager').classList.toggle('hide', lad.mode !== 'year' || !v);
    g.style.width = ''; g.className = 'gantt' + (lad.mode === 'year' ? ' yv' : '');
    if (!v) { g.appendChild(el('div', { class: 'empty', text: A.lastError ? t('v_hint') : A.busy ? V.busyText() : t('k_notRun') })); return; }
    var P = v.P, sim = v.sim, trs = sim.tranches.slice().sort(function (a, b) { return a.start - b.start || a.due - b.due; });
    if (!trs.length) { $('ladPager').classList.add('hide'); g.appendChild(el('div', { class: 'empty', text: P.products.length ? t('a_none') : t('noProducts') })); return; }
    if (lad.mode === 'year') ladderYear(P, sim, trs, g); else ladderAll(P, sim, trs, g);
  }
  function gapText(P, i) { return t('za_gapFrom', { m: mLabel(P, i, true) }); } // the shortfall's name, the same in every view
  var pen = null;
  function textW(s, weight) { // the width of a line of the ladder's small type
    if (!pen) pen = document.createElement('canvas').getContext('2d');
    pen.font = weight + ' ' + A.css('--fs-xs') + ' ' + A.css('--font'); return pen.measureText(s.replace(/\d/g, '0')).width; // tabular figures: every digit as wide as a zero
  }
  var ROWS = 40; // up to this many deposits each has a row of its own, as a rung in the timeline; more share rows
  // the planned span on one time axis: from the start to the last maturity or the first month not covered, not the whole horizon
  function ladderAll(P, sim, trs, g) {
    var H = P.H, end = 0, gap = sim.firstShort; // the first month not covered; -1 without a shortfall
    trs.forEach(function (tr) { end = Math.max(end, Math.min(H, tr.due)); });
    if (gap >= 0) end = Math.max(end, gap + 1);
    var M = Math.min(H, Math.max(12, end + 1)); // months shown
    var wrapW = Math.max(640, g.clientWidth || 800), jGap = gap >= 0 ? gap + 1 - P.months[gap].m : 0; // January of the shortfall's year
    while (jGap > 0 && M < H && (M - jGap) * Math.max(7, wrapW / M) < 40) M++; // as many months more as the label of that year needs
    var ppm = Math.max(7, wrapW / M), W = Math.floor(ppm * M);
    g.style.width = W + 'px';
    g.classList.toggle('has-gap', gap >= 0);
    var axis = el('div', { class: 'g-axis' }), xT = gap >= 0 ? gap * ppm : -1;
    // the shortfall as V.markShort draws it in a chart: its name stands in a row of its own above the axis, right of the line, or left of it near the end
    var flag = gap >= 0 ? gapText(P, gap) : '', flip = xT >= 0 && xT + textW(flag, 600) + 12 > W;
    // an axis label the right edge would cut is left out; so is a month the line runs through, while a year stands over the line
    var axLab = function (x, s, y, cls) {
      var e = x + textW(s, y ? 600 : 400) + 8, hit = xT > x && xT < e;
      if (e <= W && (y || !hit)) axis.appendChild(el('span', { class: (cls || '') + (hit ? ' over' : ''), style: 'left:' + x + 'px', text: s }));
    }, qOK = ppm * 3 >= 34;
    var mfmt = new Intl.DateTimeFormat(A.lang === 'de' ? 'de-DE' : 'en-GB', { month: 'short', timeZone: 'UTC' });
    for (var i = 0; i < M; i++) {
      var mo = P.months[i], x = i * ppm, toJan = 13 - mo.m;
      if (mo.m === 1 || i === 0) { // year boundary (and the year the plan starts in, when there is room before the next January)
        if (i > 0) g.appendChild(el('div', { class: 'g-grid', style: 'left:' + x + 'px' }));
        if (i > 0 || toJan * ppm >= 44) axLab(x, String(mo.y), true, i ? 'y' : 'y s');
      } else if (qOK && (mo.m - 1) % 3 === 0) { // quarters, when they fit
        g.appendChild(el('div', { class: 'g-grid q', style: 'left:' + x + 'px' }));
        axLab(x, mfmt.format(new Date(Date.UTC(mo.y, mo.m - 1, 1))).replace('.', ''), false);
      }
    }
    g.appendChild(axis);
    var own = trs.length <= ROWS, lanes = [], laneEnd = [], bars = [];
    /* Every bar has its text, the longest of amount, rate and bank for which there is room: inside, 8 px from either round
       end, else beside the bar, clear of the shortfall's line and of the right edge. With a row of its own a deposit keeps the full
       text beside a short bar; where deposits share a row only the amount stands beside it, and the row is taken up to its end. */
    var place = function (tr, x0, w) {
      var full = amountAt(tr), bank = trancheBank(P, tr), txt = [bank ? full + ', ' + bank : full, full, A.money(tr.amount)], e = x0 + w, out = null;
      var fit = function (side, s) {
        var n = textW(s, 500), a, b;
        if (side === 'in') return n + 16 <= w && (out = { side: side, text: s, from: x0, to: e + 2 });
        a = side === 'r' ? e : x0 - n - 10; b = a + n + 10; // the text, its distance from the bar and its padding
        return a >= 0 && b <= W && !(xT > a - 2 && xT < b) && (out = { side: side, text: s, from: Math.min(a, x0), to: Math.max(b + 6, e + 2) });
      };
      (own ? ['in0', 'r0', 'in1', 'r1', 'in2', 'r2', 'l0', 'l1', 'l2'] : ['in0', 'in1', 'in2', 'r2', 'l2']).some(function (c) { return fit(c.slice(0, -1), txt[+c.slice(-1)]); });
      return out || { side: 'r', text: txt[2], from: x0, to: e + textW(txt[2], 500) + 16 };
    };
    // the details open under the row of their deposit, as in the year; a second click closes them
    var showOpen = function () {
      var old = g.querySelector('.lad-d'); if (old) old.remove();
      bars.forEach(function (b, k) { b.classList.toggle('sel', k === lad.open); b.setAttribute('aria-expanded', k === lad.open ? 'true' : 'false'); });
      if (bars[lad.open]) bars[lad.open].parentNode.after(trancheDetail(trs[lad.open]));
    };
    trs.forEach(function (tr, ri) {
      var b = kindOf(tr), x0 = tr.start * ppm, x1 = Math.min(M, tr.due) * ppm, w = Math.max(12, x1 - x0 - 2), lab = place(tr, x0, w), title = trancheTitle(P, tr);
      var li = own ? ri : 0; while (li < laneEnd.length && laneEnd[li] > lab.from + 0.5) li++;
      if (li === lanes.length) { lanes.push(el('div', { class: 'g-row' })); g.appendChild(lanes[li]); }
      laneEnd[li] = lab.to;
      bars.push(el('button', { type: 'button', class: 'g-bar' + (tr.pinned ? ' pin' : '') + (lab.side === 'in' ? '' : ' out'), style: 'left:' + x0 + 'px;width:' + w + 'px;background:var(--c-' + b + ');color:var(--c-' + b + '-ink)', title: title, 'aria-label': title,
        onclick: function () { lad.open = lad.open === ri ? null : ri; showOpen(); } }, lab.side === 'in' ? lab.text : el('span', { class: 'g-lab' + (lab.side === 'l' ? ' l' : ''), text: lab.text })));
      lanes[li].appendChild(bars[ri]);
    });
    if (gap >= 0) g.appendChild(el('div', { class: 'g-line', style: 'left:' + xT + 'px' }, el('span', { class: flip ? 'flip' : null, text: flag })));
    g.appendChild(el('div', { class: 'g-fade', 'aria-hidden': 'true' }, el('i'), el('i'))); // what scrolls fades at both edges, under the open details (ladder.css)
    showOpen();
  }
  // the selected year stands in the middle of its row, clear of both faded edges; at either end the row stops there
  function showYear() {
    var box = $('ladYears'), b = box.querySelector('[aria-pressed="true"]'); if (!b) return;
    var r = b.getBoundingClientRect(), o = box.getBoundingClientRect();
    box.scrollLeft += r.left + r.width / 2 - o.left - o.width / 2;
  }
  V.edgeCue($('ladYears')); V.edgeCue($('side')); // what scrolls outside a frame fades at its edges
  Array.prototype.forEach.call(document.querySelectorAll('.page-menu'), V.edgeCue);
  if (window.ResizeObserver) new ResizeObserver(showYear).observe($('ladYears')); // drawn while hidden, or the window turned
  // one calendar year per page, twelve month columns, every tranche with a readable caption (no hover needed)
  function ladderYear(P, sim, trs, g) {
    var H = P.H, y0 = P.months[0].y, lastM = 0, gap = sim.firstShort; // the first month not covered; -1 without a shortfall
    trs.forEach(function (tr) { lastM = Math.max(lastM, Math.min(H - 1, tr.due)); });
    var yLast = P.months[Math.floor(Math.min(H - 1, Math.max(lastM, gap, sim.Tstar, 0)))].y, years = [], y;
    for (y = y0; y <= yLast; y++) years.push(y);
    if (lad.year == null || years.indexOf(lad.year) < 0) lad.year = years[0];
    var box = $('ladYears');
    years.forEach(function (yy) { box.appendChild(el('button', { type: 'button', 'aria-pressed': yy === lad.year ? 'true' : 'false', text: String(yy), onclick: function () { lad.year = yy; lad.open = null; renderLadder(); } })); });
    showYear();
    $('ladPrev').disabled = years.indexOf(lad.year) <= 0; $('ladNext').disabled = years.indexOf(lad.year) >= years.length - 1;
    $('ladPrev').onclick = function () { lad.year = years[Math.max(0, years.indexOf(lad.year) - 1)]; lad.open = null; renderLadder(); };
    $('ladNext').onclick = function () { lad.year = years[Math.min(years.length - 1, years.indexOf(lad.year) + 1)]; lad.open = null; renderLadder(); };
    // month index of January of the selected year (may lie before the plan start)
    var j0 = C.ymIdx(lad.year, 1) - P.idx0, head = el('div', { class: 'yv-head' }), m;
    var fmt = new Intl.DateTimeFormat(A.lang === 'de' ? 'de-DE' : 'en-GB', { month: 'short', timeZone: 'UTC' });
    var gapIn = gap >= 0 && gap >= j0 && gap < j0 + 12, gapPos = gapIn ? (gap - j0) / 12 * 100 : -1;
    for (m = 0; m < 12; m++) head.appendChild(el('span', { class: (j0 + m < 0 || j0 + m >= H) ? 'off' : (gapIn && j0 + m === gap ? 'gap' : ''), text: fmt.format(new Date(Date.UTC(lad.year, m, 1))).replace('.', '').slice(0, 3) }));
    g.appendChild(head);
    var rowsBox = el('div', { class: 'yv-rows' }), nAct = 0, placed = 0, matured = 0;
    trs.forEach(function (tr, ri) {
      if (tr.kind !== 'existing' && tr.start >= j0 && tr.start < j0 + 12) placed += tr.amount;
      if (tr.due >= j0 && tr.due < j0 + 12 && tr.due < H) matured += tr.amount;
      var a0 = Math.max(tr.start, j0), a1 = Math.min(tr.due, j0 + 12);
      if (a1 <= a0) return;
      nAct++;
      var b = kindOf(tr), before = tr.start < j0, after = tr.due > j0 + 12;
      // two captions, one shown at a time (ladder-years.css): with product and both dates; on a phone one line whose bank gives way before the month it runs until
      var bank = trancheBank(P, tr, false), name = trancheBank(P, tr), dueYm = tr.exactDates ? C.parseISO(tr.exactDates.due) : null;
      var till = tr.due < H ? t('l_till', { m: dueYm ? A.monthLabel(dueYm) : mLabel(P, tr.due) }) : t('l_tillAfter', { m: mLabel(P, H - 1) });
      var cap = el('div', { class: 'yv-cap' }, el('span', { class: 'yv-main' }, amountAt(tr), el('span', { class: 'yv-wide', text: ', ' + trancheName(P, tr) })),
        el('span', { class: 'yv-side yv-wide', text: (bank ? bank + ', ' : '') + (tr.exactDates ? (tr.exactDates.value||t('start'))+' → '+tr.exactDates.due : mLabel(P, tr.start) + ' → ' + (tr.due < H ? mLabel(P, tr.due) : '> ' + mLabel(P, H - 1))) + (tr.pinned ? ', ' + t('d_pinned') : '') }),
        el('span', { class: 'yv-side yv-short' }, el('span', { class: 'yv-bank', text: name }), el('span', { class: 'yv-till', text: till })));
      var bar = el('span', { class: 'yv-bar' + (before ? ' cut-l' : '') + (after ? ' cut-r' : '') + (tr.pinned ? ' pin' : ''), style: 'left:' + ((a0 - j0) / 12 * 100) + '%;width:' + ((a1 - a0) / 12 * 100) + '%;background:var(--c-' + b + ')' });
      var row = el('button', { type: 'button', class: 'yv-row' + (lad.open === ri ? ' sel' : ''), 'aria-expanded': lad.open === ri ? 'true' : 'false', 'aria-label': trancheTitle(P, tr),
        onclick: function () { lad.open = lad.open === ri ? null : ri; renderLadder(); } }, cap, el('span', { class: 'yv-track' }, bar, gapIn ? el('i', { class: 'yv-t', style: 'left:' + gapPos + '%' }) : null));
      rowsBox.appendChild(row);
      if (lad.open === ri) rowsBox.appendChild(trancheDetail(tr));
    });
    if (!nAct) rowsBox.appendChild(el('div', { class: 'empty', text: t('l_none') }));
    g.appendChild(rowsBox);
    g.appendChild(el('p', { class: 'yv-sum small muted' }, t(nAct === 1 ? 'l_sum1' : 'l_sum', { y: lad.year, n: nAct, a: A.eur(placed), b: A.eur(matured) }), gapIn ? ', ' : null, gapIn ? el('strong', { text: gapText(P, gap) }) : null));
  }
  function trancheTitle(P, tr) { var b = trancheBank(P, tr, false); return trancheName(P, tr) + (b ? ', ' + b : '') + ', ' + amountAt(tr) + ', ' + (tr.exactDates ? (tr.exactDates.value||t('start'))+' → '+tr.exactDates.due : mLabel(P, tr.start) + ' → ' + (tr.due < P.H ? mLabel(P, tr.due) : '> ' + mLabel(P, P.H - 1))); }
  function trancheDetail(tr) {
    var v = A.view, P = v.P, d = trancheDates(P, tr), tot = trancheTotals(tr);
    function kv(k, val) { return el('li', { class: 'kv' }, el('span', { class: 'k', text: k }), el('span', { class: 'v', text: val })); }
    function kvs(rows) { return el('ul', { class: 'kvs plain wrap' }, rows); }
    // what it is, its dates, what it pays
    var what = [kv(t('d_product'), trancheProduct(P, tr) + (tr.pinned ? ' (' + t('d_pinned') + ')' : '')), kv(t('d_bank'), tr.bank || '–'), kv(t('d_amount'), A.money(tr.amount)), kv(t('d_rate'), A.pct(tr.rate * 100))], when = [];
    if (tr.kind !== 'existing') { when.push(kv(t('d_order'), d.now ? t('a_now', { d: A.dateStr(d.order, true) }) : A.dateStr(d.order, true))); when.push(kv(t('d_placed'), A.dateStr(d.value, true))); }
    else if (tr.exactDates && d.value) when.push(kv(t('d_placed'), A.dateStr(d.value, true)));
    when.push(kv(t('d_due'), d.due ? A.dateStr(d.due, true) : '–'));
    if (tr.exactDates && d.release) when.push(kv(t('fre_release'), A.dateStr(d.release, true)));
    if (tr.exactDates && d.arrival) when.push(kv(t('fre_arrival'), A.dateStr(d.arrival, true)));
    var pays = [kv(t('d_conv'), t('conv_' + tr.conv)), kv(t('d_interest'), A.eur2(tot.interest)), kv(t('d_payout'), A.eur2(tot.payout)), kv(t('d_yield'), A.pct(tot.yield * 100))];
    var btn = null;
    if (tr.kind !== 'existing' && !tr.exactDates) {
      if (tr.pinned) btn = el('button', { class: 'btn sm', type: 'button', text: t('d_unpin'), onclick: function () { A.touch(function (st) { st.pins = st.pins.filter(function (p) { return p.id !== tr.pinId; }); }, true); } });
      else btn = el('button', { class: 'btn sm', type: 'button', text: t('d_pin'), onclick: function () { A.touch(function (st) { st.pins.push({ id: 'n' + Date.now().toString(36), month: P.months[tr.start].key, productId: P.products[tr.k].id, amount: tr.amount }); }, true); } });
    }
    return el('div', { class: 'inset lad-d' }, kvs(what), kvs(when), kvs(pays), btn);
  }

  A.renderLadder = renderLadder;

  V.trancheName = trancheName; V.trancheDates = trancheDates; V.trancheTotals = trancheTotals; V.lad = lad; V.renderLadder = renderLadder;
})();
