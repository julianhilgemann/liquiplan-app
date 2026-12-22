/* ===== views/grid.js: monthly grid with overrides for single months ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t, esc = A.esc;

  /* The columns in the order they are read: what flows, what comes of it. Where the frame is too narrow for all of them the
     results come first, so that a month, its liquidity and its status are seen without scrolling, on a phone too. */
  var FLOW = ['g_month', 'g_recIn', 'g_recOut', 'g_one', 'g_mat', 'g_need', 'g_xNeed', 'g_xIn', 'g_min', 'g_net', 'g_liq', 'g_lock', 'g_status'];
  var RESULT = ['g_month', 'g_liq', 'g_status', 'g_lock', 'g_net', 'g_need', 'g_mat', 'g_xNeed', 'g_xIn', 'g_min', 'g_recIn', 'g_recOut', 'g_one'];
  var FIELDS = ['g_xNeed', 'g_xIn', 'g_min'], FITS = 720; // px of the table's frame: below it the results come first. Only narrow screens: opening the drawer must not reorder the columns
  var frame = $('gridTable').parentNode, narrow = false;
  function isNarrow() { return frame.clientWidth ? frame.clientWidth < FITS : narrow; } // no width while a page mode hides the section

  function renderGrid() {
    var v = A.view, tb = $('gridTable'), st = A.state, focusId = document.activeElement && document.activeElement.id;
    syncReset(); $('gridLine').textContent = '';
    tb.innerHTML = ''; narrow = isNarrow();
    var P = v ? v.P : null, sim = v ? v.sim : null;
    if (!P) { try { P = C.prepare(st); } catch (e) { tb.appendChild(el('tbody', null, el('tr', null, el('td', { class: 'l muted', text: t('err_title') })))); return; } } // inputs that cannot be calculated: the box above the tiles says why
    var cols = narrow ? RESULT : FLOW, last = sim && sim.Tstar >= 0 && sim.Tstar < P.H - 1 ? sim.Tstar : -1; // last: the last covered month, when a shortfall follows
    if (last >= 0) $('gridLine').textContent = t('gridLine');
    tb.appendChild(el('thead', null, el('tr', null, cols.map(function (h) { return el('th', { class: FIELDS.indexOf(h) >= 0 ? 'in' : null, scope: 'col', html: h === 'g_min' ? A.term('sockel', t(h)) : esc(t(h)) }); }))));
    var body = el('tbody');
    // a figure, or a dash where there is none
    function num(v, cls) { var none = !v || Math.abs(v) < 0.5; return el('td', { class: none ? 'nil' : cls, text: none ? '–' : A.n0(v) }); }
    function cell(key, fieldName, ph) {
      var inp = A.numField({ id: 'ov-' + key + '-' + fieldName, min: 0, eur: true, value: given(key, fieldName), ph: ph, empty: null, label: t(fieldName === 'extraNeed' ? 'g_xNeed' : fieldName === 'extraIn' ? 'g_xIn' : 'g_min') + ' ' + key }, set);
      var rs = el('button', { type: 'button', class: 'rs', title: t('reset'), 'aria-label': t('reset'), html: '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>', onclick: function (e) { set(null); if (!e.detail) inp.focus(); } }); // by keyboard: the button is gone, its field is next
      var box = el('td', { class: 'in' }, inp, rs);
      // only this cell changes: the figures are those of the last calculation, and Tab finds the next field where it was
      function set(v) { setOv(key, fieldName, v); show(); syncReset(); }
      function show() { var v = given(key, fieldName); inp.value = A.numStr(v, true); box.classList.toggle('is-set', v != null); }
      show(); return box;
    }
    for (var i = 0; i < P.H; i++) {
      var key = P.months[i].key, ok = sim ? sim.ok[i] : true;
      var td = {
        g_month: el('td', { text: A.monthLabel(P.months[i]) }), g_recIn: num(P.recIn[i]), g_recOut: num(P.recOut[i]), g_one: num(P.oneIn[i] - P.oneOut[i]), g_mat: num(sim && sim.trCash[i]), g_need: num(P.need[i]),
        g_xNeed: cell(key, 'extraNeed', '–'), g_xIn: cell(key, 'extraIn', '–'), g_min: cell(key, 'minLiq', A.n0(P.buffer)),
        g_net: num(P.net[i]), g_liq: num(sim && sim.s[i], 'liq'), g_lock: num(sim && sim.locked[i]),
        // covered is the rule and stays quiet; only a shortfall takes a colour. The line below the last covered month in words
        g_status: !sim ? el('td', { class: 'nil', text: '–' }) : !ok ? el('td', null, el('span', { class: 'pill bad', text: t('g_short') }))
          : i === last ? el('td', { class: 'nil last', title: t('g_last') }, el('span', { text: t('g_ok') }), el('span', { class: 'sr', text: ', ' + t('g_last') })) : el('td', { class: 'nil', text: t('g_ok') })
      };
      body.appendChild(el('tr', { class: (sim && !ok ? 'short' : '') + (i === last ? ' tstar' : '') }, cols.map(function (h) { return td[h]; })));
    }
    tb.appendChild(body);
    if (focusId && focusId.indexOf('ov-') === 0 && $(focusId)) $(focusId).focus();
  }
  function setOv(key, fieldName, val) {
    A.touch(function (st) {
      var o = st.overrides[key] || {};
      if (val == null || (fieldName !== 'minLiq' && val === 0)) delete o[fieldName]; else o[fieldName] = val;
      if (Object.keys(o).length) st.overrides[key] = o; else delete st.overrides[key];
    });
  }
  function given(key, fieldName) { // the value entered for a month, or null; an extra of 0 is none
    var ov = (A.state.overrides[key] || {})[fieldName];
    return ov != null && ov !== '' && isFinite(+ov) && (fieldName === 'minLiq' || +ov !== 0) ? +ov : null;
  }
  function syncReset() { // the button is there while there is something to reset
    var btn = $('btnResetOv'), none = !Object.keys(A.state.overrides).length;
    if (none && document.activeElement === btn) frame.focus({ preventScroll: true }); // it is about to go
    btn.parentNode.classList.toggle('hide', none);
  }
  A.resetOverrides = function () { A.touch(function (st) { st.overrides = {}; }); renderGrid(); };

  // the frame crossed the width all columns need (a turned phone, the drawer opened): the other order. What is being typed is entered first
  function reorder() {
    if (isNarrow() === narrow) return;
    var f = document.activeElement, id = f && frame.contains(f) && f.id;
    if (id) f.blur();
    renderGrid();
    if (id && $(id)) $(id).focus();
  }
  if (window.ResizeObserver) new ResizeObserver(function () { requestAnimationFrame(reorder); }).observe(frame);
  Array.prototype.forEach.call(document.querySelectorAll('.main .frame'), V.scrollCue);

  V.renderGrid = renderGrid;
})();
