/* ===== views/zeitachse.js: the timeline (Zeitachse). Three bands on one month axis, drawn as one SVG so that every band
   uses the same x positions: month-end balances stacked by kind, a step per month, with the minimum liquidity and the shortfall, the ladder
   with one rung per deposit, and per month the money coming back (up) and newly placed (down) on a square-root scale. One
   cursor runs through all three (pointer, touch, arrow keys; a click, a tap or a key holds its month); the readout beside
   or above the bands tells what that month holds. ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, $ = A.$, t = A.t, esc = A.esc;
  var bucketOf = V.bucketOf, SERIES = V.SERIES, compact = V.compact, niceStep = V.niceStep; // shared.js

  // st.model: what the bands show (from A.view); st.geo: the drawing's positions; st.cur: the cursor (null, or 0 = start, j = end of month j - 1)
  // st.pin: the month held by a click, a tap or the keys (null: none); st.press: the press under way
  var st = { view: null, model: null, geo: null, w: 0, cur: null, pin: null, press: null, rungs: [], bars: [], svg: null, liveT: 0, wired: false };
  var LIQ = { giro: 1, tg: 1 }, LOCK = { f1: 1, f2: 1, f3: 1, f4: 1, ex: 1 };

  // ---------- the model ----------
  /* Month-end balances by kind (index 0 = start, j = end of month j - 1), the rungs packed into lanes, the flows per
     month, the shortfall runs, and the span shown: the whole horizon for a plan that never runs short, otherwise up to
     the first month not covered or the last maturity, whichever is later, and a few months more. */
  function model(v) {
    var P = v.P, sim = v.sim, H = P.H, fifo = !!sim.fifo, i, k;
    var keys = SERIES.map(function (s) { return s[0]; }); if (fifo) keys.push('transit');
    var d = {}; keys.forEach(function (key) { d[key] = new Array(H + 1); for (i = 0; i <= H; i++) d[key][i] = 0; });
    d.giro[0] = P.giro0; d.tg[0] = P.tg0;
    d.ex[0] = fifo ? sim.initialLocked : P.existing.reduce(function (n, e) { return n + e.amount; }, 0);
    for (i = 0; i < H; i++) {
      var liq = sim.s[i];
      d.giro[i + 1] = liq > 0 ? sim.giro[i] : 0; d.tg[i + 1] = liq > 0 ? Math.max(0, sim.tg[i]) : 0;
      for (k = 0; k < P.products.length; k++) d[bucketOf(P.products[k].term)][i + 1] += sim.lockedByK[k][i];
      d.ex[i + 1] = sim.lockedExisting[i];
      if (fifo) d.transit[i + 1] = Math.max(0, sim.transit[i] || 0);
    }
    var trs = sim.tranches.slice().sort(function (a, b) { return a.start - b.start || a.due - b.due; }), lastDue = 0, first = sim.firstShort;
    trs.forEach(function (tr) { lastDue = Math.max(lastDue, Math.min(H, Math.ceil(tr.due))); });
    var end = Math.max(lastDue, first + 1), M = first < 0 ? H : Math.min(H, Math.max(12, end + Math.max(3, Math.round(end * 0.06))));
    // rungs, in order of their start; draw() packs them into lanes at the width it draws
    var rungs = [];
    trs.forEach(function (tr) {
      if (tr.start >= M) return;
      rungs.push({ b: tr.kind === 'existing' ? 'ex' : bucketOf(tr.term), a: tr.start, z: Math.min(M, tr.due), due: tr.due, existing: tr.kind === 'existing' });
    });
    var up = [], dn = [], need = [], gaps = [], a0 = -1;
    for (i = 0; i < M; i++) { up.push(Math.max(0, sim.trCash[i] || 0)); dn.push(Math.max(0, sim.place[i] || 0)); need.push((P.need[i] || 0) + (P.extraNeed[i] || 0)); }
    for (i = 0; i <= M; i++) { var bad = i < M && !sim.ok[i]; if (bad && a0 < 0) a0 = i; if (!bad && a0 >= 0) { gaps.push([a0, i]); a0 = -1; } }
    var total = [], shown = keys.filter(function (key) { if (LIQ[key]) return true; for (var j = 0; j <= M; j++) if (d[key][j] > 0.5) return true; return false; });
    for (i = 0; i <= M; i++) total.push(keys.reduce(function (n, key) { return n + d[key][i]; }, 0));
    return { v: v, P: P, sim: sim, fifo: fifo, M: M, keys: keys, shown: shown, d: d, total: total, rungs: rungs, count: trs.length, up: up, dn: dn, need: need, gaps: gaps, first: first };
  }
  function running(m, j) { var n = 0; m.rungs.forEach(function (r) { if (active(r, j)) n++; }); return n; }
  function active(r, j) { return j === 0 ? r.existing : Math.floor(r.a) <= j - 1 && Math.floor(r.due) > j - 1; }
  // what is missing in month i, as the headline counts it: the payment not made in full (FIFORev), else liquid money below the minimum
  function gapOf(m, i) {
    var row = m.fifo && m.v.audit && m.v.audit.rows && m.v.audit.rows[i];
    if (row) return row.mandatoryGap > 0.005 ? { a: row.mandatoryGap, pay: true } : { a: row.floorGap };
    return { a: Math.max(0, m.P.floor[i] - m.sim.avail[i]) };
  }
  function seriesName(m, key) {
    if (key === 'transit') return t('fre_seriesTransit');
    if (key === 'giro' && m.fifo) return t('fre_seriesCash');
    for (var i = 0; i < SERIES.length; i++) if (SERIES[i][0] === key) return t(SERIES[i][1]);
    return key;
  }

  // ---------- drawing ----------
  var measureCtx = null;
  function textW(s, px, weight) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = (weight || 400) + ' ' + px + 'px ' + (A.css('--font') || 'sans-serif');
    return measureCtx.measureText(s).width;
  }
  var ARROW = 20; // an arrow (8 px) and the space that sets the next word apart from it
  function arrows(s) { return s.split(/([▲▼])/).map(function (p) { return p.trim(); }).filter(Boolean); } // a label's words and arrows, in order
  function r1(x) { return Math.round(x * 10) / 10; }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  // a bar from the baseline y0 with height h (up when dir is -1, down when 1) and round far corners
  function bar(x, y0, w, h, dir) {
    if (h <= 0) return '';
    var r = Math.min(2, w / 2, h), y1 = y0 + dir * h, s = dir < 0 ? 1 : 0;
    return 'M' + r1(x) + ' ' + r1(y0) + 'V' + r1(y1 - dir * r) + 'A' + r + ' ' + r + ' 0 0 ' + s + ' ' + r1(x + r) + ' ' + r1(y1) + 'H' + r1(x + w - r) + 'A' + r + ' ' + r + ' 0 0 ' + s + ' ' + r1(x + w) + ' ' + r1(y1 - dir * r) + 'V' + r1(y0) + 'Z';
  }
  // a triangle at the end y of the cursor's line, pointing along it (down at the top, dir 1; up at the bottom, dir -1)
  function pinHead(y, dir) { return 'M-5 ' + r1(y - 6 * dir) + 'h10L0 ' + r1(y) + 'Z'; }
  var RUNG_MIN = 12; // px: the shortest rung drawn
  var ONE_ROW = 40; // up to this many deposits each has a row of its own, as in the ladder (views/ladder.js); more are packed
  /* The flows band's scale: the height of a bar grows with the square root of its amount. The largest month in either
     direction fills its side of the band; a month of a quarter of that amount is half as tall, one of a hundredth a tenth.
     h(x) is the height of a bar of x, up the room above the base line, note the label the band carries. */
  function flowScale(m, h3) {
    var su = Math.sqrt(Math.max.apply(null, m.up.concat([0]))), sd = Math.sqrt(Math.max.apply(null, m.dn.concat([0])));
    if (!(su + sd)) return { up: h3 / 2, h: function () { return 0; }, note: '' };
    var sq = h3 / (su + sd);
    return { up: su * sq, h: function (x) { return x > 0 ? Math.sqrt(x) * sq : 0; }, note: t('za_sqrt') };
  }
  function ground() { // the colour behind the chart: the card's ground, or the page where the card has none
    var g = A.css('--card-bg');
    if (!g || g === 'transparent' || /^rgba\(.*,\s*0\)$/.test(g)) g = A.css('--bg');
    return g;
  }

  function draw(W) {
    var m = st.model, P = m.P, M = m.M, d = m.d, narrow = W < 520, fs = parseFloat(A.css('--fs-xs')) || 11.5, i, j, out = [];
    // band 1's value lines; their labels take a gutter on the left, as in the other charts, so they never sit on the data
    var top = 1; for (j = 0; j <= M; j++) top = Math.max(top, m.total[j], j > 0 ? m.P.floor[j - 1] || 0 : 0);
    var step = niceStep(top / 3), ticks = [], gutter = 0; top = Math.max(top * 1.06, step);
    for (var gv = step; gv < top; gv += step) { ticks.push(gv); gutter = Math.max(gutter, textW(compact(gv), fs)); }
    var padX = Math.ceil(gutter) + 8, R = W, inner = R - padX, X = function (x) { return padX + inner * x / M; };
    // band 1: balances
    var t1 = 24, h1 = clamp(Math.round(W * 0.3), 150, 250), b1 = t1 + h1;
    var Y = function (val) { return b1 - h1 * val / top; };
    // band 2: the ladder. A rung starts at its true start and is at least RUNG_MIN px long, so a deposit that is back within
    // days (holdings due at the start) is still seen; up to ONE_ROW deposits stand one below the other in the order of their start;
    // more are packed at the drawn lengths, a lane is free again after its rung
    var laneEnd = [], pack = m.rungs.length > ONE_ROW, spans = m.rungs.map(function (r) {
      var x0 = X(r.a) + 1, w = Math.max(RUNG_MIN, X(r.z) - X(r.a) - 2), li = pack ? 0 : laneEnd.length;
      while (li < laneEnd.length && laneEnd[li] > x0 - 1 + 1e-6) li++;
      laneEnd[li] = x0 + w;
      return { x0: x0, w: w, lane: li };
    });
    // rows of 3 to 10 px, the band at most 140 px (narrow) or 200 px high, taller only past 3 px a row
    var nl = laneEnd.length, pitch = nl ? clamp(Math.floor((narrow ? 140 : 200) / nl), 3, 10) : 0, rh = pitch >= 6 ? pitch - 2 : pitch - 1;
    var t2 = b1 + 34, h2 = nl ? nl * pitch : 24, b2 = t2 + h2;
    // band 3: flows, on a square-root scale: one large month (the first placement, a large maturity) leaves the ordinary
    // months readable and is still clearly the largest; the band's label says so, the readout carries the amounts
    // The name of the scale follows the label, or takes a row of its own where it would run across the shortfall's line
    var flowW = arrows(t('za_bandFlow')).reduce(function (n, s) { return n + (s === '▲' || s === '▼' ? ARROW : textW(s, fs, 600) + 5); }, 0), gx = m.first >= 0 && m.first < M ? X(m.first) : -1;
    var noteBelow = gx >= 0 && m.up.concat(m.dn).some(function (x) { return x > 0; }) && gx < flowW + textW(t('za_sqrt'), fs) + 4;
    var t3 = b2 + (noteBelow ? 48 : 34), h3 = clamp(Math.round(W * 0.12), 64, 112), b3 = t3 + h3, Ht = b3 + 28;
    var fh = flowScale(m, h3), base3 = r1(t3 + fh.up);

    // grid: a line at every January through all bands, the value lines of band 1
    var grid = '';
    var slot = inner / M, ppy = 12 * slot, every = ppy >= 38 ? 1 : ppy * 2 >= 38 ? 2 : 5; // years labelled (and lined): each, every second or every fifth
    for (i = 1; i < M; i++) if (P.months[i].m === 1 && !(P.months[i].y % every)) grid += 'M' + r1(X(i)) + ' ' + (t1 - 4) + 'V' + (b3 + 4);
    ticks.forEach(function (v) { grid += 'M' + padX + ' ' + r1(Y(v)) + 'H' + R; });
    out.push('<path class="za-grid-l" d="' + grid + '"/>');
    // shortfall: the months not covered, through all bands
    m.gaps.forEach(function (g) { out.push('<rect class="za-gap" x="' + r1(X(g[0])) + '" y="' + (t1 - 8) + '" width="' + r1(X(g[1]) - X(g[0])) + '" height="' + (b3 - t1 + 12) + '"/>'); });
    /* band 1: stacked areas, bottom to top in the fixed order of the series. A month is a step, the slot from its first to its
       last day at the height of its month-end balance, so an area ends where its rung ends and nothing slopes; the balance
       at the start has no slot, the readout states it. Between two areas runs a hairline of the ground, only where the
       lower one is thick enough to stay seen beside it, and finer where a month is narrow (a phone, a long plan). */
    var cum = [], edges = []; for (j = 0; j <= M; j++) cum.push(0);
    m.keys.forEach(function (key) {
      var any = false, on = false, upP = '', dnP = '', edge = '';
      for (j = 1; j <= M; j++) if (d[key][j] > 0.5) { any = true; break; }
      if (!any) return;
      var lo = cum.slice();
      for (j = 1; j <= M; j++) {
        cum[j] += Math.max(0, d[key][j]);
        var y1 = r1(Y(cum[j])); upP += (j > 1 ? 'V' : 'M' + r1(X(0)) + ' ') + y1 + 'H' + r1(X(j));
        if (Y(lo[j]) - Y(cum[j]) >= 2) { edge += (on ? 'V' : 'M' + r1(X(j - 1)) + ' ') + y1 + 'H' + r1(X(j)); on = true; } else on = false;
      }
      for (j = M; j >= 1; j--) dnP += 'V' + r1(Y(lo[j])) + 'H' + r1(X(j - 1));
      out.push('<path class="za-area za-k-' + key + '" d="' + upP + dnP + 'Z"/>'); edges.push('<path class="za-edge' + (slot < 6 ? ' fine' : '') + '" d="' + edge + '"/>');
    });
    out.push(edges.join(''));
    out.push('<path class="za-base" d="M' + padX + ' ' + r1(b1) + 'H' + R + '"/>');
    // the minimum liquidity, month by month
    var fl = '', anyFloor = false;
    for (i = 0; i < M; i++) { var fy = r1(Y(P.floor[i] || 0)); if (P.floor[i] > 0) anyFloor = true; fl += (i ? 'V' + fy : 'M' + r1(X(0)) + ' ' + fy) + 'H' + r1(X(i + 1)); }
    if (anyFloor) out.push('<path class="za-floor" d="' + fl + '"/>');
    ticks.forEach(function (v) { if (Y(v) >= t1 + fs / 2) out.push('<text x="' + (padX - 8) + '" y="' + r1(Y(v) + fs * 0.35) + '" text-anchor="end">' + esc(compact(v)) + '</text>'); });

    // band 2: one rung per deposit
    var rungs = m.rungs.map(function (r, k) {
      var s = spans[k];
      return '<rect class="za-rung za-k-' + r.b + '" x="' + r1(s.x0) + '" y="' + r1(t2 + s.lane * pitch) + '" width="' + r1(s.w) + '" height="' + rh + '" rx="' + r1(rh / 2) + '"/>';
    });
    out.push('<g>' + rungs.join('') + '</g>');
    if (!nl) out.push('<text class="za-note" x="' + (padX + 6) + '" y="' + (t2 + 15) + '">' + esc(m.count ? '' : t('za_noRungs')) + '</text>');

    // band 3: per month, money back up and money placed down
    var bw = slot > 8 ? slot - 3 : slot > 4 ? slot - 2 : slot > 2 ? slot - 1 : Math.max(0.8, slot), bars = [];
    for (i = 0; i < M; i++) {
      var bx = X(i) + (slot - bw) / 2, hu = fh.h(m.up[i]), hd = fh.h(m.dn[i]);
      if (hu > 0 && hu < 1) hu = 1; if (hd > 0 && hd < 1) hd = 1;
      bars.push('<g class="za-bar">' + (hu ? '<path class="za-up" d="' + bar(bx, base3 - 0.5, bw, hu, -1) + '"/>' : '') + (hd ? '<path class="za-dn" d="' + bar(bx, base3 + 0.5, bw, hd, 1) + '"/>' : '') + '</g>');
    }
    out.push('<g>' + bars.join('') + '</g>');
    out.push('<path class="za-base" d="M' + padX + ' ' + base3 + 'H' + R + '"/>');

    // the shortfall's line and the cursor go below the labels: the labels' halo keeps them readable where a line crosses
    // both are a line through each band, open between them where the bands' labels stand
    var through = function (cls, x) { return [[t1 - 8, b1], [t2 - 4, b2], [t3, b3 + 4]].map(function (c) { return '<rect class="' + cls + '" x="' + r1(x - 0.75) + '" y="' + r1(c[0]) + '" width="1.5" height="' + r1(c[1] - c[0]) + '"/>'; }).join(''); };
    if (gx >= 0) out.push(through('za-gap-line', gx));
    // the cursor has a dot on the total; a pinned month adds a head at the top and at the bottom
    out.push('<g class="za-cur" id="zaCur">' + through('za-cur-line', 0) +
      '<path class="za-cur-pin" d="' + pinHead(t1 - 8, 1) + pinHead(b3 + 4, -1) + '"/><circle class="za-cur-dot" id="zaCurDot" cx="0" cy="0" r="4.5"/></g>');
    // band labels, then the shortfall's label beside its line where it does not meet them
    var lab = [[t('za_bandBal'), 14], [t('za_bandLad'), t2 - 10], [t('za_bandFlow'), t3 - (noteBelow ? 24 : 10)]];
    // they start at the title's edge. An arrow in a label is drawn in the colour of its bars, so the label is their legend;
    // the flows band's label names its scale, quieter
    lab.forEach(function (l, k) {
      var x = 0, y = r1(l[1]);
      arrows(l[0]).forEach(function (s) {
        if (s === '▲' || s === '▼') { out.push(s === '▲' ? '<path class="za-up" d="M' + r1(x) + ' ' + (y - 1) + 'h8l-4 -7Z"/>' : '<path class="za-dn" d="M' + r1(x) + ' ' + (y - 8) + 'h8l-4 7Z"/>'); x += ARROW; return; }
        out.push('<text class="za-band-l za-halo" x="' + r1(x) + '" y="' + y + '">' + esc(s) + '</text>'); x += textW(s, fs, 600) + 5;
      });
      if (k === 2 && fh.note) out.push('<text class="za-halo" x="' + (noteBelow ? 0 : r1(x)) + '" y="' + (noteBelow ? r1(y + 14) : y) + '">' + esc(fh.note) + '</text>');
    });
    if (gx >= 0) {
      var gl = t('za_gapFrom', { m: A.monthLabel(P.months[m.first], true) }), glw = textW(gl, fs, 600), bandW = textW(lab[0][0], fs, 600);
      // in the row of the band labels: left of the line, right of it, or at the right edge; inside the band only where none fits
      var free = bandW + 16, gxl = gx - 6 - glw >= free ? [gx - 6, 'end', 14] : gx + 6 >= free && gx + 6 + glw <= W ? [gx + 6, 'start', 14]
        : W - glw >= free ? [W, 'end', 14] : [Math.min(R, Math.max(gx + 6 + glw, padX + glw)), 'end', t1 + 16];
      out.push('<text class="za-gap-l za-halo" x="' + r1(gxl[0]) + '" y="' + gxl[2] + '" text-anchor="' + gxl[1] + '">' + esc(gl) + '</text>');
    }
    // years along the bottom, at their January; every second or fifth year when the months are narrow
    var yl = textW('2030', fs) + 4, lastX = -1e9;
    for (i = 0; i < M; i++) {
      var mo = P.months[i], lead = i === 0 && mo.m !== 1;
      if (mo.m !== 1 && !lead) continue;
      if (!lead && every > 1 && mo.y % every) continue;
      if (lead) { var toJan = (13 - mo.m) % 12; if (toJan * slot < yl + 8) continue; }
      var lx = X(i); if (lx + yl / 2 > W || lx < lastX + yl + 4) continue;
      out.push('<text x="' + r1(lx) + '" y="' + (b3 + 22) + '" text-anchor="middle">' + mo.y + '</text>'); lastX = lx;
    }

    var plot = $('zaPlot');
    plot.innerHTML = '<svg class="za-svg" viewBox="0 0 ' + W + ' ' + Ht + '" width="' + W + '" height="' + Ht + '" aria-hidden="true" focusable="false" style="--za-ground:' + ground() + '">' + out.join('') + '</svg>';
    st.svg = plot.firstChild;
    st.geo = { W: W, padX: padX, inner: inner, M: M, X: X, Y: Y };
    st.rungs = Array.prototype.slice.call(st.svg.querySelectorAll('.za-rung'));
    st.bars = Array.prototype.slice.call(st.svg.querySelectorAll('.za-bar'));
    st.w = W;
    paintCursor();
  }

  // ---------- the cursor and the readout ----------
  /* st.cur is the month shown (null: none, the readout shows the start); st.pin the month held (null: none). A click, a tap
     or a step with the keys holds a month: the pointer no longer moves the cursor, leaving the bands or the section keeps
     it, and a click on the same month, Escape or the readout's button lets it go. Without a held month the cursor follows
     a mouse and goes when it leaves. */
  function paintCursor() {
    var m = st.model, g = st.geo, j = st.cur, svg = st.svg; if (!m || !g || !svg) return;
    svg.classList.toggle('on', j != null);
    svg.classList.toggle('pin', j != null && j === st.pin);
    if (j != null) {
      $('zaCur').setAttribute('transform', 'translate(' + r1(g.X(j)) + ' 0)');
      $('zaCurDot').setAttribute('cy', r1(g.Y(m.total[j])));
      m.rungs.forEach(function (r, i) { if (st.rungs[i]) st.rungs[i].classList.toggle('at', active(r, j)); });
      st.bars.forEach(function (b, i) { b.classList.toggle('at', i === j - 1); });
    }
  }
  function when(m, j) { return j === 0 ? t('za_atStart', { d: A.dateStr(m.P.start) }) : t('za_atEnd', { m: A.monthLabel(m.P.months[j - 1], true) }); }
  function stateLine(m, j) { // the minimum liquidity of that month, or what is missing in it
    if (j > 0 && !m.sim.ok[j - 1]) { var gap = gapOf(m, j - 1); return { bad: true, text: gap.a > 0.5 ? t(gap.pay ? 'za_gapPay' : 'za_gap', { a: A.eur(gap.a) }) : t('shortfall') }; }
    var f = m.P.floor[Math.max(0, j - 1)] || 0; return { bad: false, text: t('za_floor', { a: A.eur(f) }) };
  }
  function liquid(m, j) { var n = 0; m.keys.forEach(function (key) { if (LIQ[key]) n += m.d[key][j]; }); return n; }
  /* The readout in two parts: the key (the month, its total, available against locked, covered or not; held in view on a
     phone while a finger drags on the bands) and the rest (the series, the month's flows). */
  function readout() {
    var m = st.model, box = $('zaRead'); if (!m) { box.innerHTML = ''; return; }
    var j = st.cur == null ? 0 : st.cur, d = m.d, liq = liquid(m, j), lock = 0, n, s = stateLine(m, j), pinned = st.cur != null && st.cur === st.pin;
    m.keys.forEach(function (key) { if (LOCK[key]) lock += d[key][j]; });
    n = st.cur == null ? m.count : running(m, j);
    var runText = st.cur == null ? (n === 1 ? t('za_inPlan1') : t('za_inPlan', { n: n })) : n === 0 ? t('za_run0') : n === 1 ? t('za_run1') : t('za_run', { n: n });
    var rows = m.shown.map(function (key) {
      var val = d[key][j];
      return '<li class="kv' + (val > 0.5 ? '' : ' zero') + '"><i class="key za-k-' + key + '"></i><span class="k">' + esc(seriesName(m, key)) + '</span><span class="v">' + (val > 0.5 ? A.eur(val) : '–') + '</span></li>';
    }).join('');
    var i = j - 1, fmt = function (x, sign) { return i >= 0 && x > 0.5 ? sign + A.eur(x) : '–'; };
    var flows = [[t('za_back'), fmt(i >= 0 ? m.up[i] : 0, '+')], [t('za_placed'), fmt(i >= 0 ? m.dn[i] : 0, '−')], [t('za_need'), fmt(i >= 0 ? m.need[i] : 0, '−')]].map(function (f) {
      return '<li class="kv' + (f[1] === '–' ? ' zero' : '') + '"><span class="k">' + esc(f[0]) + '</span><span class="v">' + f[1] + '</span></li>';
    }).join('');
    box.classList.toggle('gap', m.first >= 0 && m.first < m.M); // room for the two-line "not covered" line, kept in every month
    box.innerHTML = '<div class="za-r-key"><div class="fig"><span class="lab">' + esc(when(m, j)) + '</span><span class="val">' + A.eur(m.total[j]) + '</span>' +
      '<span class="sub">' + esc(t('za_split', { a: A.eur(liq), b: A.eur(lock) })) + '</span><span class="sub za-r-state' + (s.bad ? ' bad' : '') + '">' + esc(s.text) + '</span></div>' +
      (pinned ? '<button type="button" class="btn sm" id="zaUnpin" aria-label="' + esc(t('za_unpin')) + '">' + esc(t('za_pinned')) + '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>' : '') + '</div>' +
      '<div class="za-r-more"><ul class="kvs">' + rows + '</ul>' +
      '<div class="za-r-flows"><p class="group-l"><span>' + esc(i >= 0 ? t('za_inMonth', { m: A.monthLabel(m.P.months[i], true) }) : t('za_month')) + '</span> <span>' + esc(runText) + '</span></p>' +
      '<ul class="kvs">' + flows + '</ul></div></div>';
  }
  /* The slider's name, value and value text. Its value text names the month and nothing else; with no month chosen it says
     so and that the readout shows the start, which is what the page shows: no cursor, the start in the readout. */
  function aria() {
    var m = st.model, plot = $('zaPlot'); plot.setAttribute('aria-label', t('za_aria')); if (!m) return;
    var j = st.cur == null ? 0 : st.cur;
    plot.setAttribute('aria-valuemax', String(m.M)); plot.setAttribute('aria-valuenow', String(j));
    plot.setAttribute('aria-valuetext', st.cur == null ? t('za_none', { d: A.dateStr(m.P.start) }) : when(m, j));
  }
  /* What a screen reader hears after a step with the keys, once the steps pause: what the value text cannot say, the
     month's total, the money available and whether the month is covered. The month itself is the value text's. */
  function announce() {
    clearTimeout(st.liveT);
    st.liveT = setTimeout(function () {
      var m = st.model; if (!m || st.cur == null) return;
      var j = st.cur, s = stateLine(m, j);
      $('zaLive').textContent = t('za_live', { a: A.eur(m.total[j]), b: A.eur(liquid(m, j)), s: s.bad ? s.text : t('za_covered') });
    }, 500);
  }
  function setCur(j, byKey) {
    if (!byKey) clearTimeout(st.liveT);
    if (j == null) { clearTimeout(st.liveT); $('zaLive').textContent = ''; }
    var pinShown = st.svg && st.svg.classList.contains('pin');
    if (j === st.cur && pinShown === (j != null && j === st.pin)) return;
    st.cur = j; paintCursor(); readout(); aria();
    if (byKey && j != null) announce();
  }
  function hold(j, byKey) { st.pin = j; setCur(j, byKey); }
  function release(j) { st.pin = null; setCur(j); }
  function jAt(e) {
    var g = st.geo, r = st.svg.getBoundingClientRect(), x = (e.clientX - r.left) * (g.W / (r.width || g.W));
    return clamp(Math.round((x - g.padX) / g.inner * g.M), 0, g.M);
  }
  function keyFocus() { var p = $('zaPlot'); try { return document.activeElement === p && p.matches(':focus-visible'); } catch (e) { return document.activeElement === p; } }
  function wire() {
    if (st.wired) return; st.wired = true;
    var plot = $('zaPlot');
    // a press holds its month; a press on the month already held lets it go when it ends without a drag; a drag moves
    // the held month; a gesture the browser takes over (a vertical swipe that scrolls the page) puts back what was held
    plot.addEventListener('pointerdown', function (e) {
      if (!st.geo || !st.svg || (e.pointerType === 'mouse' && e.button !== 0)) return;
      var j = jAt(e); st.press = { j: j, prev: st.pin, moved: false, release: st.pin === j };
      if (!st.press.release) hold(j);
    });
    plot.addEventListener('pointermove', function (e) {
      if (!st.geo || !st.svg) return;
      var j = jAt(e);
      if (st.press && e.buttons) { if (j !== st.press.j) st.press.moved = true; if (st.press.moved) hold(j); }
      else if (e.pointerType === 'mouse' && st.pin == null) setCur(j);
    });
    plot.addEventListener('pointerup', function (e) {
      var p = st.press; st.press = null; if (!p || !st.geo || !st.svg) return;
      if (p.release && !p.moved) release(e.pointerType === 'mouse' ? jAt(e) : null);
    });
    plot.addEventListener('pointercancel', function () {
      var p = st.press; st.press = null; if (!p) return;
      if (p.prev != null) hold(p.prev); else release(null);
    });
    plot.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'mouse' || st.press) return;
      setCur(st.pin != null ? st.pin : keyFocus() ? (st.cur == null ? 0 : st.cur) : null);
    });
    plot.addEventListener('focus', function () { if (st.geo && st.cur == null) setCur(st.pin != null ? st.pin : 0); });
    plot.addEventListener('blur', function () { if (st.pin == null) setCur(null); });
    plot.addEventListener('keydown', function (e) {
      if (!st.geo) return;
      var j = st.cur == null ? 0 : st.cur, M = st.geo.M, k = e.key, next;
      if (k === 'ArrowRight' || k === 'ArrowUp') next = j + 1; else if (k === 'ArrowLeft' || k === 'ArrowDown') next = j - 1;
      else if (k === 'PageUp') next = j + 12; else if (k === 'PageDown') next = j - 12; else if (k === 'Home') next = 0; else if (k === 'End') next = M;
      else if (k === 'Escape') { if (st.cur != null || st.pin != null) { release(null); e.stopPropagation(); } return; }
      else return;
      e.preventDefault(); hold(clamp(next, 0, M), true);
    });
    // the readout's button lets the held month go
    $('zaRead').addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#zaUnpin')) release(null); });
    if (window.ResizeObserver) new ResizeObserver(function () { renderZeit(true); }).observe(plot);
  }

  // ---------- render ----------
  /* Draws the timeline from A.view. resizeOnly: called on a change of size, redraws only when the width changed. */
  function renderZeit(resizeOnly) {
    var plot = $('zaPlot'); if (!plot) return;
    wire();
    var v = A.view, W = Math.floor(plot.clientWidth);
    if (resizeOnly && v === st.view && (W === st.w || W < 120)) return;
    if (v !== st.view) { st.cur = null; st.pin = null; st.press = null; st.view = v; st.model = null; }
    plot.setAttribute('aria-label', t('za_aria'));
    if (!v) {
      st.model = null; st.geo = null; st.svg = null; st.w = 0;
      plot.innerHTML = ''; plot.appendChild(A.el('div', { class: 'empty', text: A.lastError ? t('v_hint') : A.busy ? V.busyText() : t('k_notRun') }));
      $('zaRead').innerHTML = ''; return;
    }
    try {
      if (!st.model) st.model = model(v);
      if (W < 120) { st.w = 0; readout(); aria(); return; } // hidden: drawn when the section gets its width
      draw(W); readout(); aria();
    } catch (err) { // a result this view cannot read: say so in place of the bands, and keep the page working
      if (window.console) console.error(err);
      st.model = null; st.geo = null; st.svg = null; st.w = 0;
      plot.innerHTML = ''; plot.appendChild(A.el('div', { class: 'empty', text: t('za_fail') })); $('zaRead').innerHTML = '';
    }
  }

  V.renderZeit = renderZeit;
})();
