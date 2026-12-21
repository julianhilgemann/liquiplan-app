/* ===== views/grid.js: monthly grid with overrides for single months ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t, esc = A.esc;

  function renderGrid() {
    var v = A.view, tb = $('gridTable'), st = A.state, focusId = document.activeElement && document.activeElement.id;
    tb.innerHTML = '';
    var P = v ? v.P : null, sim = v ? v.sim : null;
    if (!P) { try { P = C.prepare(st); } catch (e) { tb.appendChild(el('tbody', null, el('tr', null, el('td', { class: 'l muted', text: t('err_title') })))); return; } } // inputs that cannot be calculated: the box above the tiles says why
    var heads = ['g_month', 'g_recIn', 'g_recOut', 'g_one', 'g_mat', 'g_need', 'g_xNeed', 'g_xIn', 'g_min', 'g_net', 'g_liq', 'g_lock', 'g_status'];
    tb.appendChild(el('thead', null, el('tr', null, heads.map(function (h) { return el('th', { html: h === 'g_min' ? A.term('sockel', t(h)) : esc(t(h)) }); }))));
    var body = el('tbody');
    // a figure, or a dash where there is none
    function num(v, cls) { var none = !v || Math.abs(v) < 0.5; return el('td', { class: none ? 'nil' : cls, text: none ? '–' : A.n0(v) }); }
    function cell(key, fieldName, val, ph) {
      var ov = (st.overrides[key] || {})[fieldName], has = ov != null && ov !== '' && isFinite(+ov) && (fieldName === 'minLiq' || +ov !== 0);
      var inp = A.numField({ id: 'ov-' + key + '-' + fieldName, min: 0, eur: true, value: has ? ov : null, ph: ph, empty: null, label: t(fieldName === 'extraNeed' ? 'g_xNeed' : fieldName === 'extraIn' ? 'g_xIn' : 'g_min') + ' ' + key }, function (v) { setOv(key, fieldName, v); });
      var rs = el('button', { type: 'button', class: 'rs', title: t('reset'), 'aria-label': t('reset'), html: '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>', onclick: function () { setOv(key, fieldName, null); } });
      return el('td', { class: 'in' + (has ? ' is-set' : '') }, inp, rs);
    }
    for (var i = 0; i < P.H; i++) {
      var key = P.months[i].key, ok = sim ? sim.ok[i] : true;
      var tr = el('tr', { class: (sim && !ok ? 'short' : '') + (sim && i === sim.Tstar && i < P.H - 1 ? ' tstar' : '') },
        el('td', { text: A.monthLabel(P.months[i]) }), num(P.recIn[i]), num(P.recOut[i]), num(P.oneIn[i] - P.oneOut[i]), num(sim && sim.trCash[i]), num(P.need[i]),
        cell(key, 'extraNeed', P.extraNeed[i], '0'), cell(key, 'extraIn', P.extraIn[i], '0'), cell(key, 'minLiq', P.manualMin[i], A.n0(P.buffer)),
        num(P.net[i]), num(sim && sim.s[i], 'liq'), num(sim && sim.locked[i]),
        // covered is the rule and stays quiet; only a shortfall takes a colour
        !sim ? el('td', { class: 'nil', text: '–' }) : ok ? el('td', { class: 'nil', text: t('g_ok') }) : el('td', null, el('span', { class: 'pill bad', text: t('g_short') })));
      body.appendChild(tr);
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
    renderGrid();
  }
  A.resetOverrides = function () { A.touch(function (st) { st.overrides = {}; }); renderGrid(); };

  /* A frame that holds more to the right than it shows fades at that edge (.frame.more, tables.css) until it is scrolled to
     its end: on a phone the only sign that the month grid goes on. Follows scrolling and changes of size. */
  function scrollCue(frame) {
    var sync = function () { frame.classList.toggle('more', frame.scrollWidth - frame.clientWidth - frame.scrollLeft > 2); };
    frame.addEventListener('scroll', sync, { passive: true });
    if (window.ResizeObserver) { var ro = new ResizeObserver(sync); ro.observe(frame); if (frame.firstElementChild) ro.observe(frame.firstElementChild); }
    return frame;
  }
  Array.prototype.forEach.call(document.querySelectorAll('.main .frame'), scrollCue);

  V.renderGrid = renderGrid; V.scrollCue = scrollCue;
})();
