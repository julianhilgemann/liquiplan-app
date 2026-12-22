/* ===== views/render.js: static parts (texts, selects, section navigation) and renderAll, which draws every view from A.view ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t;
  var charts = V.charts, hasData = V.hasData; // shared.js
  var renderKpis = V.renderKpis; // kpis.js
  var renderMain = V.renderMain; // timeline.js
  var renderStrat = V.renderStrat; // strategies.js
  var renderLadder = V.renderLadder; // ladder.js
  var renderWf = V.renderWf; // waterfall.js
  var renderActions = V.renderActions; // actions.js
  var renderScen = V.renderScen; // scenarios.js
  var renderGrid = V.renderGrid; // grid.js

  var SECTIONS = ['zeit', 'chart', 'strat', 'ladder', 'waterfall', 'actions', 'scen', 'grid', 'method', 'test']; // in the page's order

  // the row of pills stands in the bar that is pinned (.nav-bar, organisms.css): the row's ends fade, the bar's ground must not
  var row = $('nav').appendChild(el('div', { class: 'nav' })); V.edgeCue(row);

  A.fillSelects = function () {
    var sp = $('selPreset'), ss = $('selScenario'); sp.innerHTML = ''; ss.innerHTML = '';
    LP.presetIds.forEach(function (id) { sp.appendChild(el('option', { value: id, text: t('p_' + id) })); });
    if (LP.presetIds.indexOf(A.state.presetId) < 0) sp.appendChild(el('option', { value: 'custom', text: t('p_custom') }));
    sp.value = LP.presetIds.indexOf(A.state.presetId) < 0 ? 'custom' : A.state.presetId;
    C.scenariosFor(A.state).forEach(function (sc) { ss.appendChild(el('option', { value: sc, text: t('sc_' + sc) })); });
    ss.value = A.state.rateScenario;
    var note = $('presetNote');
    if (LP.presetIds.indexOf(A.state.presetId) >= 0) { note.classList.remove('hide'); note.textContent = t('note_' + A.state.presetId) + (A.state.presetId === 'ruhestand' ? ' ' + t('examplesOnly') : ''); } else note.classList.add('hide');
  };
  A.renderStatic = function () {
    document.documentElement.lang = A.lang;
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n]'), function (n) { n.textContent = t(n.getAttribute('data-i18n')); });
    $('langDe').setAttribute('aria-pressed', A.lang === 'de'); $('langEn').setAttribute('aria-pressed', A.lang === 'en');
    $('themeSwitch').setAttribute('aria-label', t('th_group'));
    [['themeLight', 'th_light'], ['themeDark', 'th_dark']].forEach(function (x) { $(x[0]).setAttribute('aria-label', t(x[1])); $(x[0]).title = t(x[1]); });
    $('btnInputs').setAttribute('aria-label', t('inputs')); $('btnInputs').title = t('inputs');
    A.fillSelects();
    row.innerHTML = '';
    SECTIONS.forEach(function (k) {
      row.appendChild(el('button', { type: 'button', text: t('nav_' + k), onclick: function () { $('sec-' + k).scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); } }));
    });
    watchSections();
    $('methodBody').innerHTML = LP.i18n.method[A.lang].map(function (p) { return p.replace(/\{(\w+)(?:\|([^{}]+))?\}/g, function (m, k, txt) { return LP.i18n.gloss[k] ? A.term(k, txt) : m; }); }).join('');
  };
  // the navigation names the section in view: the last one whose top has passed a line at a third of the window, or the last of
  // the page once its foot shows (it is too short to reach the line). Hidden sections (no result yet, a page mode) do not count.
  var spy = null;
  function markSection() {
    var cur = null, foot = $('appFoot').getBoundingClientRect(), end = foot.height > 0 && foot.bottom <= window.innerHeight + 1;
    SECTIONS.forEach(function (k) { var s = $('sec-' + k), r = s.getBoundingClientRect(); if (r.height > 0 && (end || r.top <= window.innerHeight / 3 + 1)) cur = k; });
    Array.prototype.forEach.call(row.children, function (b, i) {
      if (SECTIONS[i] !== cur) b.removeAttribute('aria-current');
      else if (!b.hasAttribute('aria-current')) { b.setAttribute('aria-current', 'true'); row.scrollLeft = b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2; } // in view where the row is wider than the page
    });
  }
  function watchSections() {
    if (window.IntersectionObserver && !spy) {
      spy = [new IntersectionObserver(markSection, { rootMargin: '-33.3% 0px -66.6% 0px' }), new IntersectionObserver(markSection, { threshold: 1 })];
      SECTIONS.forEach(function (k) { spy[0].observe($('sec-' + k)); }); spy[1].observe($('appFoot'));
    }
    if (spy) markSection();
  }
  function renderAll() {
    var empty = !hasData(A.state), ready = !empty && !A.view && !A.lastError, gate = empty || ready;
    $('main').classList.toggle('is-empty', gate); $('emptyState').classList.toggle('hide', !gate); $('emptyState').classList.toggle('ready', ready);
    $('app').classList.toggle('blank', empty); $('btnOptimize').disabled = empty; // blank slate: only the (inactive) Optimise, language and theme stay up top
    if (A.replay) A.replay.sync();
    if (ready) { var pid = A.state.presetId; $('readyText').textContent = (LP.presetIds.indexOf(pid) >= 0 ? t('e_readyEx', { p: t('p_' + pid) }) : t('e_readyOwn')) + ' ' + t('e_readyRun'); }
    $('btnOptimize').classList.toggle('due', !A.busy && !empty && (ready || !!A.stale)); // dot = a calculation is waiting: no result yet, or one older than the inputs
    renderKpis(); if (gate) { if (!A.busy) V.badgeDone(); return; } // the result views stay hidden until there is a result
    V.renderZeit(); renderMain(); renderStrat(); renderLadder(); renderWf(); renderActions(); renderScen(); renderGrid();
  }
  A.renderAll = renderAll;
  A.resizeCharts = function () { Object.keys(charts).forEach(function (k) { charts[k].resize(); }); V.renderZeit(true); if (A.view) renderLadder(); };

  V.renderAll = renderAll;
})();
