/* ===== views/render.js: static parts (texts, selects, section navigation) and renderAll, which draws every view from A.view ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, C = LP.core, $ = A.$, el = A.el, t = A.t;
  var charts = V.charts, hasData = V.hasData; // shared.js
  var renderKpis = V.renderKpis; // kpis.js
  var renderStrat = V.renderStrat; // strategies.js
  var renderLadder = V.renderLadder; // ladder.js
  var renderWf = V.renderWf; // waterfall.js
  var renderActions = V.renderActions; // actions.js
  var renderScen = V.renderScen; // scenarios.js
  var renderGrid = V.renderGrid; // grid.js

  var SECTIONS = ['zeit', 'ladder', 'waterfall', 'actions', 'comp', 'grid']; // in the page's order

  // the pill stands in the bar that is pinned (.nav-bar, organisms.css). Its first entry, the overview, never moves; the
  // sections beside it are a row of their own (.nav-more), which scrolls and fades at its ends where the pill is too narrow
  var over = el('button', { type: 'button', onclick: function () { toOverview(); } }), row = el('div', { class: 'nav-more' });
  $('nav').appendChild(el('div', { class: 'nav' }, over, row)); V.edgeCue(row);
  function glide() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; }
  /* To the top of the page, where the overview is: the navigation's first entry, the title (main.js) and, in a low window,
     the round button (.to-top). `atOnce`: without the way there, when the reader comes from another page. */
  function toOverview(atOnce) { window.scrollTo({ top: 0, behavior: atOnce ? 'auto' : glide() }); }
  A.toOverview = toOverview;

  A.fillSelects = function () {
    var sp = $('selPreset'), ss = $('selScenario'); sp.innerHTML = ''; ss.innerHTML = '';
    LP.presetIds.forEach(function (id) { sp.appendChild(el('option', { value: id, text: t('p_' + id) })); });
    if (LP.presetIds.indexOf(A.state.presetId) < 0) sp.appendChild(el('option', { value: 'custom', text: t('p_custom') }));
    sp.value = LP.presetIds.indexOf(A.state.presetId) < 0 ? 'custom' : A.state.presetId;
    C.scenariosFor(A.state).forEach(function (sc) { ss.appendChild(el('option', { value: sc, text: t('sc_' + sc) })); });
    ss.value = A.state.rateScenario;
    syncNote(!!A.view);
  };
  /* The example's note stands above the navigation. With the first change the inputs are the reader's own, but the results on
     screen are still the example's: the note stays with them (keep), so that changing an input moves nothing, and goes with
     the next result. */
  var noteOf = '';
  function syncNote(keep) {
    var pid = A.state.presetId, note = $('presetNote');
    if (LP.presetIds.indexOf(pid) >= 0) noteOf = pid; else if (!keep) noteOf = '';
    note.classList.toggle('hide', !noteOf); note.textContent = noteOf ? t('note_' + noteOf) + (noteOf === 'ruhestand' ? ' ' + t('examplesOnly') : '') : '';
  }
  A.renderStatic = function () {
    document.documentElement.lang = A.lang;
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n]'), function (n) { n.textContent = t(n.getAttribute('data-i18n')); });
    $('langDe').setAttribute('aria-pressed', A.lang === 'de'); $('langEn').setAttribute('aria-pressed', A.lang === 'en');
    $('themeSwitch').setAttribute('aria-label', t('th_group'));
    [['themeLight', 'th_light'], ['themeDark', 'th_dark']].forEach(function (x) { $(x[0]).setAttribute('aria-label', t(x[1])); $(x[0]).title = t(x[1]); });
    $('btnInputs').setAttribute('aria-label', t('inputs')); $('btnInputs').title = t('inputs');
    A.fillSelects();
    [$('btnHome'), $('btnTop')].forEach(function (b) { b.title = t('nav_over'); }); $('btnTop').setAttribute('aria-label', t('nav_over'));
    over.textContent = t('nav_over'); row.innerHTML = '';
    SECTIONS.forEach(function (k) {
      row.appendChild(el('button', { type: 'button', text: t('nav_' + k), onclick: function () { $('sec-' + k).scrollIntoView({ behavior: glide(), block: 'start' }); } }));
    });
    watchSections();
  };
  // the navigation names what is in view: the last section whose top has passed a line at a third of the window, or the last of
  // the page once its foot shows (it is too short to reach the line); before the first section, and always at the very top of the
  // page, the overview. Hidden sections (no result yet, a page mode) do not count.
  var spy = null, top = true;
  function atTop() { return window.pageYOffset <= 1; }
  function markSection() {
    var cur = null, start = atTop(), foot = $('appFoot').getBoundingClientRect(), end = foot.height > 0 && foot.bottom <= window.innerHeight + 1;
    if (!start) SECTIONS.forEach(function (k) { var s = $('sec-' + k), r = s.getBoundingClientRect(); if (r.height > 0 && (end || r.top <= window.innerHeight / 3 + 1)) cur = k; });
    if (cur) over.removeAttribute('aria-current');
    else if (!over.hasAttribute('aria-current')) { over.setAttribute('aria-current', 'true'); row.scrollLeft = 0; }
    Array.prototype.forEach.call(row.children, function (b, i) {
      if (SECTIONS[i] !== cur) b.removeAttribute('aria-current');
      else if (!b.hasAttribute('aria-current')) { b.setAttribute('aria-current', 'true'); row.scrollLeft = b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2; } // in view where the row is wider than the page
    });
  }
  function watchSections() {
    if (window.IntersectionObserver && !spy) {
      spy = [new IntersectionObserver(markSection, { rootMargin: '-33.3% 0px -66.6% 0px' }), new IntersectionObserver(markSection, { threshold: 1 })];
      SECTIONS.forEach(function (k) { spy[0].observe($('sec-' + k)); }); spy[1].observe($('appFoot'));
      window.addEventListener('scroll', function () { if (atTop() !== top) { top = !top; markSection(); } }, { passive: true }); // in a tall window the first section has passed the line before the page moves
    }
    if (spy) markSection();
  }
  function renderAll() {
    var empty = !hasData(A.state), ready = !empty && !A.view && !A.lastError, gate = empty || ready;
    $('main').classList.toggle('is-empty', gate); $('emptyState').classList.toggle('hide', !gate); $('emptyState').classList.toggle('ready', ready);
    $('app').classList.toggle('blank', empty); $('btnOptimize').disabled = empty; // blank slate: only the (inactive) Optimise, language and theme stay up top
    if (A.replay) A.replay.sync();
    syncNote(!!A.view && !!A.stale);
    if (ready) { var pid = A.state.presetId; $('readyText').textContent = (LP.presetIds.indexOf(pid) >= 0 ? t('e_readyEx', { p: t('p_' + pid) }) : t('e_readyOwn')) + ' ' + t('e_readyRun'); }
    $('btnOptimize').classList.toggle('due', !A.busy && !empty && (ready || !!A.stale)); // dot = a calculation is waiting: no result yet, or one older than the inputs
    renderKpis(); if (gate) { if (!A.busy) V.badgeDone(); return; } // the result views stay hidden until there is a result
    V.renderZeit(); renderLadder(); renderWf(); renderActions(); renderStrat(); renderScen(); renderGrid();
  }
  A.renderAll = renderAll;
  A.resizeCharts = function () { Object.keys(charts).forEach(function (k) { var c = charts[k]; c.resize(); if (c.lpZoom && (c.getOption() || {}).dataZoom) c.lpZoom(); }); V.renderZeit(true); if (A.view) renderLadder(); };

  V.renderAll = renderAll;
})();
