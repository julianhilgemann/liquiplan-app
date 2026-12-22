/* ===== ui/tooltip.js: glossary tooltip ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, $ = A.$, esc = A.esc;

  (function () {
    var tip = $('tip'), cur = null, since = 0;
    /* key: the term was reached with the keyboard. The reader is about to fill in the field the term labels, so the tip
       stands above the term, and without room there below the field. */
    function show(n, key) {
      var g = LP.i18n.gloss[n.getAttribute('data-term')]; if (!g) return;
      if (cur !== n) { hide(); since = Date.now(); }
      cur = n; n.setAttribute('aria-describedby', 'tip'); // read out with the term while it is shown
      tip.innerHTML = '<strong>' + esc(g[A.lang === 'de' ? 0 : 2]) + '</strong><br>' + esc(g[A.lang === 'de' ? 1 : 3]);
      tip.style.display = 'block';
      var r = n.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      var x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)), y = r.bottom + 6;
      if (key && r.top - h - 6 >= 8) y = r.top - h - 6;
      else if (key && n.closest('label')) y = n.closest('label').getBoundingClientRect().bottom + 6;
      else if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 6);
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    }
    function hide() { if (cur) cur.removeAttribute('aria-describedby'); cur = null; tip.style.display = 'none'; }
    document.addEventListener('mouseover', function (e) { var n = e.target.closest && e.target.closest('.term'); if (n) show(n); });
    document.addEventListener('mouseout', function (e) { if (e.target.closest && e.target.closest('.term')) hide(); });
    document.addEventListener('focusin', function (e) { var n = e.target.closest && e.target.closest('.term'); if (n) show(n, n.matches(':focus-visible')); });
    document.addEventListener('focusout', function (e) { if (e.target.closest && e.target.closest('.term')) hide(); });
    // a tap sends mouseover and focus right before its click: that click must not take back what they just showed
    document.addEventListener('click', function (e) { var n = e.target.closest && e.target.closest('.term'); if (n) { if (cur === n && Date.now() - since > 600) hide(); else show(n); } else hide(); });
    /* Enter and the space bar show and hide it, Escape hides it. Where the keyboard is on the term, that is all Escape does:
       the drawer or the page around it stays open */
    document.addEventListener('keydown', function (e) {
      var n = e.target.closest && e.target.closest('.term');
      if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (cur === n) hide(); else show(n, true); }
      else if (cur && e.key === 'Escape') { if (n === cur) e.stopPropagation(); hide(); }
    }, true);
    window.addEventListener('scroll', hide, true);
  })();
})();
