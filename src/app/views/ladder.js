/* ===== views/ladder.js: ladder (Gantt), per year or for the whole horizon, and the calendar dates of a tranche ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var mLabel = V.mLabel, bucketOf = V.bucketOf, trancheBank = V.trancheBank; // shared.js

  function trancheName(P, tr) { return tr.kind === 'existing' ? (tr.label || t('d_existing')) : t('fg') + ' ' + tr.term + ' ' + t('months_short'); }
  // the detail's Product field, beside its Bank field: a new deposit adds its product's name to the term
  function trancheProduct(P, tr) { var l = tr.kind === 'existing' ? '' : String((P.products[tr.k] || {}).label || '').trim(); return trancheName(P, tr) + (l ? ' · ' + l : ''); }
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
    var hold = function (x) { return x.label || t('newExist'); }, prod = function (p) { return V.depName(p.bank, p.label) || t('fg') + ' ' + p.term + ' ' + t('months_short'); };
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
    var v = A.view, g = $('gantt'), leg = $('ladderLegend'); g.innerHTML = ''; leg.innerHTML = ''; $('trancheDetail').innerHTML = ''; $('ladYears').innerHTML = '';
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
  var pen = null;
  function textW(s, weight) { // the width of a line of the ladder's small type
    if (!pen) pen = document.createElement('canvas').getContext('2d');
    pen.font = weight + ' ' + A.css('--fs-xs') + ' ' + A.css('--font'); return pen.measureText(s.replace(/\d/g, '0')).width; // tabular figures: every digit as wide as a zero
  }
  // the planned span on one time axis: from the start to the last maturity or T* + 1, not the whole horizon
  function ladderAll(P, sim, trs, g) {
    var H = P.H, end = 0;
    trs.forEach(function (tr) { end = Math.max(end, Math.min(H, tr.due)); });
    if (sim.Tstar >= 0 && sim.Tstar < H - 1) end = Math.max(end, sim.Tstar + 2);
    var M = Math.min(H, Math.max(12, end + 1)); // months shown
    var wrapW = Math.max(640, g.clientWidth || 800), ppm = Math.max(7, wrapW / M), W = Math.floor(ppm * M);
    g.style.width = W + 'px';
    var axis = el('div', { class: 'g-axis' }), xT = (sim.Tstar >= 0 && sim.Tstar < H - 1) ? (sim.Tstar + 1) * ppm : -1;
    // the T* flag stands right of its line, or left of it near the end; an axis label that it, the line or the edge would cut is left out
    var flag = 'T* ' + mLabel(P, sim.Tstar), flagW = xT >= 0 ? textW(flag, 600) + 12 : 0, flip = xT + flagW > W;
    var clash = function (x, s, w) { var e = x + textW(s, w) + 8; return e > W || (xT >= 0 && e > (flip ? xT - flagW : xT) && x < (flip ? xT : xT + flagW)); }, qOK = ppm * 3 >= 34;
    var mfmt = new Intl.DateTimeFormat(A.lang === 'de' ? 'de-DE' : 'en-GB', { month: 'short', timeZone: 'UTC' });
    for (var i = 0; i < M; i++) {
      var mo = P.months[i], x = i * ppm, toJan = 13 - mo.m;
      if (mo.m === 1 || i === 0) { // year boundary (and the year the plan starts in, when there is room before the next January)
        if (i > 0) g.appendChild(el('div', { class: 'g-grid', style: 'left:' + x + 'px' }));
        if (!clash(x, String(mo.y), 600) && (i > 0 || toJan * ppm >= 44) && (ppm * 12 >= 44 || mo.y % 2 === 0)) axis.appendChild(el('span', { class: i ? 'y' : 'y s', style: 'left:' + x + 'px', text: String(mo.y) }));
      } else if (qOK && (mo.m - 1) % 3 === 0) { // quarters, when they fit
        g.appendChild(el('div', { class: 'g-grid q', style: 'left:' + x + 'px' }));
        var ml = mfmt.format(new Date(Date.UTC(mo.y, mo.m - 1, 1))).replace('.', '');
        if (!clash(x, ml, 400)) axis.appendChild(el('span', { style: 'left:' + x + 'px', text: ml }));
      }
    }
    g.appendChild(axis);
    var lanes = [], laneEnd = [];
    trs.forEach(function (tr, ri) {
      var b = kindOf(tr), x0 = tr.start * ppm, x1 = Math.min(M, tr.due) * ppm, w = Math.max(12, x1 - x0 - 2);
      var li = 0; while (li < laneEnd.length && laneEnd[li] > tr.start) li++;
      if (li === laneEnd.length) { lanes.push(el('div', { class: 'g-row' })); g.appendChild(lanes[li]); }
      laneEnd[li] = Math.max(tr.due, tr.start + Math.ceil((w + 4) / ppm));
      // the longest label that fits between the round ends: amount, rate and bank, then without the bank, then the amount alone, or none
      var amt = A.money(tr.amount), full = amt + ' · ' + A.pct(tr.rate * 100), bank = trancheBank(P, tr), title = trancheTitle(P, tr);
      var label = [bank ? full + ' · ' + bank : full, full, amt, ''].filter(function (s) { return !s || textW(s, 500) + 11 <= w; })[0];
      var bar = el('button', { type: 'button', class: 'g-bar' + (tr.pinned ? ' pin' : '') + (lad.open === ri ? ' sel' : ''), style: 'left:' + x0 + 'px;width:' + w + 'px;background:var(--c-' + b + ');color:var(--c-' + b + '-ink)', title: title, 'aria-label': title,
        onclick: function () { lad.open = ri; Array.prototype.forEach.call(g.querySelectorAll('.g-bar.sel'), function (n) { n.classList.remove('sel'); }); bar.classList.add('sel'); var box = $('trancheDetail'); box.innerHTML = ''; box.appendChild(trancheDetail(tr)); } }, label);
      lanes[li].appendChild(bar);
    });
    if (sim.Tstar >= 0 && sim.Tstar < H - 1) g.appendChild(el('div', { class: 'g-line', style: 'left:' + ((sim.Tstar + 1) * ppm) + 'px' }, el('span', { class: flip ? 'flip' : null, text: flag })));
    if (lad.open != null && trs[lad.open]) $('trancheDetail').appendChild(trancheDetail(trs[lad.open]));
  }
  // the selected year stands in the middle of its row, clear of both faded edges; at either end the row stops there
  function showYear() {
    var box = $('ladYears'), b = box.querySelector('[aria-pressed="true"]'); if (!b) return;
    var r = b.getBoundingClientRect(), o = box.getBoundingClientRect();
    box.scrollLeft += r.left + r.width / 2 - o.left - o.width / 2;
  }
  /* The edge fade (.more, .more-l, .more-b in organisms.css) on what scrolls outside a card's frame: a row of pill tabs to
     both sides, the drawer and a page's menu below. V.scrollCue (views/grid.js) does the same for a frame, whose first
     column stays at the left edge. Follows scrolling, changes of size and new content. */
  function edgeCue(box) {
    var sync = function () {
      box.classList.toggle('more', box.scrollWidth - box.clientWidth - box.scrollLeft > 2); box.classList.toggle('more-l', box.scrollLeft > 2);
      box.classList.toggle('more-b', box.scrollHeight - box.clientHeight - box.scrollTop > 2);
    };
    box.addEventListener('scroll', sync, { passive: true });
    if (window.ResizeObserver) { var ro = new ResizeObserver(sync); ro.observe(box); Array.prototype.forEach.call(box.children, function (n) { ro.observe(n); }); }
    if (window.MutationObserver) new MutationObserver(sync).observe(box, { childList: true });
    sync(); return box;
  }
  edgeCue($('nav')); edgeCue($('ladYears')); edgeCue($('side'));
  Array.prototype.forEach.call(document.querySelectorAll('.page-menu'), edgeCue);
  if (window.ResizeObserver) new ResizeObserver(showYear).observe($('ladYears')); // drawn while hidden, or the window turned
  // one calendar year per page, twelve month columns, every tranche with a readable caption (no hover needed)
  function ladderYear(P, sim, trs, g) {
    var H = P.H, y0 = P.months[0].y, lastM = 0;
    trs.forEach(function (tr) { lastM = Math.max(lastM, Math.min(H - 1, tr.due)); });
    var yLast = P.months[Math.floor(Math.min(H - 1, Math.max(lastM, sim.Tstar >= 0 ? sim.Tstar : 0)))].y, years = [], y;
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
    var tsIn = sim.Tstar >= 0 && sim.Tstar < H - 1 && sim.Tstar >= j0 && sim.Tstar < j0 + 12, tsPos = tsIn ? (sim.Tstar + 1 - j0) / 12 * 100 : -1;
    for (m = 0; m < 12; m++) head.appendChild(el('span', { class: (j0 + m < 0 || j0 + m >= H) ? 'off' : (tsIn && j0 + m === sim.Tstar ? 'ts' : ''), text: fmt.format(new Date(Date.UTC(lad.year, m, 1))).replace('.', '').slice(0, 3) }));
    g.appendChild(head);
    var rowsBox = el('div', { class: 'yv-rows' }), nAct = 0, placed = 0, matured = 0;
    trs.forEach(function (tr, ri) {
      if (tr.kind !== 'existing' && tr.start >= j0 && tr.start < j0 + 12) placed += tr.amount;
      if (tr.due >= j0 && tr.due < j0 + 12 && tr.due < H) matured += tr.amount;
      var a0 = Math.max(tr.start, j0), a1 = Math.min(tr.due, j0 + 12);
      if (a1 <= a0) return;
      nAct++;
      var b = kindOf(tr), before = tr.start < j0, after = tr.due > j0 + 12;
      var cap = el('div', { class: 'yv-cap' }, el('span', { class: 'yv-main', text: A.money(tr.amount) + ' · ' + trancheName(P, tr) + ' · ' + A.pct(tr.rate * 100) }),
        el('span', { class: 'yv-side', text: (trancheBank(P, tr, false) ? trancheBank(P, tr, false) + ' · ' : '') + (tr.exactDates ? (tr.exactDates.value||t('start'))+' → '+tr.exactDates.due : mLabel(P, tr.start) + ' → ' + (tr.due < H ? mLabel(P, tr.due) : '> ' + mLabel(P, H - 1))) + (tr.pinned ? ' · ' + t('d_pinned') : '') }));
      var bar = el('span', { class: 'yv-bar' + (before ? ' cut-l' : '') + (after ? ' cut-r' : '') + (tr.pinned ? ' pin' : ''), style: 'left:' + ((a0 - j0) / 12 * 100) + '%;width:' + ((a1 - a0) / 12 * 100) + '%;background:var(--c-' + b + ')' });
      var row = el('button', { type: 'button', class: 'yv-row' + (lad.open === ri ? ' sel' : ''), 'aria-expanded': lad.open === ri ? 'true' : 'false', 'aria-label': trancheTitle(P, tr),
        onclick: function () { lad.open = lad.open === ri ? null : ri; renderLadder(); } }, cap, el('span', { class: 'yv-track' }, bar, tsIn ? el('i', { class: 'yv-t', style: 'left:' + tsPos + '%' }) : null));
      rowsBox.appendChild(row);
      if (lad.open === ri) rowsBox.appendChild(trancheDetail(tr));
    });
    if (!nAct) rowsBox.appendChild(el('div', { class: 'empty', text: t('l_none') }));
    g.appendChild(rowsBox);
    g.appendChild(el('p', { class: 'yv-sum small muted', text: t(nAct === 1 ? 'l_sum1' : 'l_sum', { y: lad.year, n: nAct, a: A.eur(placed), b: A.eur(matured) }) + (tsIn ? ' · ' + t('l_ts', { m: mLabel(P, sim.Tstar) }) : '') }));
  }
  function trancheTitle(P, tr) { var b = trancheBank(P, tr, false); return trancheName(P, tr) + (b ? ' · ' + b : '') + ' · ' + A.money(tr.amount) + ' · ' + A.pct(tr.rate * 100) + ' · ' + (tr.exactDates ? (tr.exactDates.value||t('start'))+' → '+tr.exactDates.due : mLabel(P, tr.start) + ' → ' + (tr.due < P.H ? mLabel(P, tr.due) : '> ' + mLabel(P, P.H - 1))); }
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

  V.trancheDates = trancheDates; V.trancheTotals = trancheTotals; V.lad = lad; V.renderLadder = renderLadder; V.edgeCue = edgeCue;
})();
