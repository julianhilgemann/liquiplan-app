/* ===== ui/format.js: i18n and formatting (texts, numbers, dates, number fields, toasts) ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, C = LP.core, $ = A.$, el = A.el, esc = A.esc;

  A.lang = A.state.lang === 'en' ? 'en' : 'de';
  function t(key, vars) {
    var d = LP.i18n[A.lang], s = d[key] != null ? d[key] : (LP.i18n.de[key] != null ? LP.i18n.de[key] : key);
    if (vars) for (var k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  }
  A.t = t;
  A.term = function (key, text) { var g = LP.i18n.gloss[key]; return '<span class="term" role="button" tabindex="0" data-term="' + key + '">' + esc(text || (g ? g[A.lang === 'de' ? 0 : 2] : key)) + '</span>'; };
  var NF0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }), NF1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    NF2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // for reading: a minus sign (U+2212) as wide as the plus and the digits, and none before a value that rounds to zero.
  // Values inside fields go through A.numStr and keep the keyboard's hyphen; A.parseNum reads both
  function sign(s) { return s.replace(/^-(?=0(?:,0+)?$)/, '').replace('-', '\u2212'); }
  /* One rule for every number that is read, in both languages. Money: whole euros (A.eur), rounded once, from the exact
     value. Percentages (A.pct) and percentage points (A.pp): two decimals. Seconds (A.secs): one. A.eur2 has two decimals
     and is only for a sentence whose point is an amount that can be smaller than a euro (a deviation, a missing amount).
     The sign never stands alone on the next line: a no-break space before it. */
  A.eur = function (v) { return sign(NF0.format(Math.round(v))) + '\u00a0€'; };
  A.eur2 = function (v) { return sign(NF2.format(v)) + '\u00a0€'; };
  // one amount that is there: "< 1 €" instead of "0 €" while it is not zero
  A.eurSome = function (v) { return v >= 0.005 && v < 0.5 ? '<\u00a01\u00a0€' : A.eur(v); };
  A.pct = function (v) { return A.n2(v) + '\u00a0%'; };
  A.n2 = function (v) { return sign(NF2.format(v)); };
  A.secs = function (ms) { return NF1.format(ms / 1000) + '\u00a0s'; };
  A.n0 = function (v) { return sign(NF0.format(v)); };
  A.pp = function (v) { return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + A.n2(Math.abs(v)) + '\u00a0' + t('unit_pp'); }; // a change in percentage points, with its sign
  /* Numbers typed by hand. Number fields are plain text fields read by this parser, because <input type="number">
     follows the language of the browser: one set to English rejects "3,12", one set to German rejects "3.12", and
     the rejected text arrives here as an empty field. Both decimal signs are accepted everywhere.
     `eur` marks amounts: there a single sign followed by exactly three digits is a thousands separator ("10.000" and
     "10,000" are ten thousand); in rates it is the decimal sign ("3,125" is 3.125).
     Returns a number, null for an empty field, or NaN for text that is not a number. */
  A.parseNum = function (str, eur) {
    var s = String(str == null ? '' : str).replace(/[\s\u00a0\u202f'\u2019\u20ac%]/g, '').replace(/[\u2212\u2013]/g, '-');
    if (s === '') return null;
    var m = /^([+-]?)([\d.,]+)$/.exec(s);
    if (!m || !/\d/.test(m[2])) return NaN;
    var b = m[2], dots = b.split('.').length - 1, commas = b.split(',').length - 1, dec = '', other = '';
    if (dots && commas) { dec = b.lastIndexOf('.') > b.lastIndexOf(',') ? '.' : ','; other = dec === '.' ? ',' : '.'; }
    else if (dots + commas === 1) {
      var parts = b.split(/[.,]/);
      if (eur && parts[1].length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && +parts[0] !== 0) other = dots ? '.' : ',';
      else dec = dots ? '.' : ',';
    } else if (dots + commas > 1) other = dots ? '.' : ',';
    var whole = dec ? b.slice(0, b.lastIndexOf(dec)) : b, frac = dec ? b.slice(b.lastIndexOf(dec) + 1) : '';
    if (dec && (frac.indexOf('.') >= 0 || frac.indexOf(',') >= 0 || whole.indexOf(dec) >= 0)) return NaN;
    if (other && whole.indexOf(other) >= 0) { // thousands groups must be groups: 1 to 3 digits, then threes
      var g = whole.split(other), i;
      if (!/^\d{1,3}$/.test(g[0])) return NaN;
      for (i = 1; i < g.length; i++) if (!/^\d{3}$/.test(g[i])) return NaN;
      whole = g.join('');
    }
    var v = +((whole || '0') + (frac ? '.' + frac : ''));
    return isFinite(v) ? (m[1] === '-' ? -v : v) : NaN;
  };
  /* How a number is shown inside a field: the app's number format, and all that is stored. `kind`: 'eur' (or true), an amount:
     whole, or with both cents ("1.500", "1.234,50"); 'rate', a rate or percentage: at least two decimals ("2,50", "3,125");
     without a kind, a count: the decimals it has ("12", "3,5"). A.kindOf reads the kind from a field's options. */
  var NFI = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 6, useGrouping: false }), NFR = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 6, useGrouping: false });
  A.kindOf = function (o) { return o.eur ? 'eur' : o.rate ? 'rate' : ''; };
  A.numStr = function (v, kind) {
    if (v == null || v === '' || !isFinite(+v)) return '';
    if (kind === 'rate') return NFR.format(+v);
    return (!kind ? NFI : Math.abs(v - Math.round(v)) < 0.005 ? NF0 : NF2).format(+v);
  };
  function loc() { return A.lang === 'de' ? 'de-DE' : 'en-GB'; }
  A.monthLabel = function (ym, long) { return new Intl.DateTimeFormat(loc(), { month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(ym.y, ym.m - 1, 1))); };
  A.dateStr = function (d, wd) {
    var s = C.pad(d.d) + '.' + C.pad(d.m) + '.' + d.y;
    if (!wd) return s;
    return new Intl.DateTimeFormat(loc(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(d.y, d.m - 1, d.d))).replace('.', '') + ' ' + s;
  };
  A.css = function (name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); };
  /* A number field. o: { id, value, min, max, eur (an amount), rate (a rate or percentage), ph, label, blank (show the value as empty), empty (value of an empty field),
     noNeg (refuse a negative number instead of raising it to min), bad (key of the message for refused text, default n_bad) }.
     A valid entry is echoed back in the app's format; an amount is stored in whole cents, so the field shows what is stored.
     Refused text is flagged and never stored: the last valid value stays. */
  A.numField = function (o, set) {
    var inp = el('input', { type: 'text', id: o.id, inputmode: o.min != null && o.min >= 0 ? 'decimal' : null, autocomplete: 'off', spellcheck: 'false', placeholder: o.ph, 'aria-label': o.label, value: o.blank ? '' : A.numStr(o.value, A.kindOf(o)) });
    inp.addEventListener('change', function () {
      var v = A.parseNum(inp.value, o.eur);
      if (v !== v || (o.noNeg && v < 0)) { inp.setAttribute('aria-invalid', 'true'); A.toast(t(o.bad || 'n_bad', { v: inp.value.slice(0, 24) }), true); return; }
      if (o.noNeg && v === 0) v = 0; // "-0" is the limit 0
      inp.removeAttribute('aria-invalid');
      if (v == null) v = o.empty;
      else { if (o.min != null && v < o.min) v = +o.min; if (o.max != null && v > o.max) v = +o.max; if (o.eur) v = Math.round(v * 100) / 100; inp.value = A.numStr(v, A.kindOf(o)); }
      set(v);
    });
    return inp;
  };
  /* A short message over the page. `action` { label, run }: a button in it that takes the message away and calls run(); such
     a message stays 10 seconds, and longer while the button has the keyboard's focus or the mouse rests on the message.
     Returns { close(), button }. */
  A.toast = function (msg, isErr, action) {
    var n = el('div', { class: 'toast' + (isErr ? ' err' : '') }, el('span', { text: msg })), b = null;
    function close() { n.remove(); }
    function end() {
      if (b && n.isConnected && (b.matches(':focus-visible') || (window.matchMedia('(hover: hover)').matches && n.matches(':hover')))) setTimeout(end, 2000); else close();
    }
    if (action) {
      b = el('button', { class: 'btn sm', type: 'button', text: action.label, onclick: function () { close(); action.run(); } });
      b.addEventListener('keydown', function (e) { if (e.repeat) e.preventDefault(); }); // a key still held from the button that led here presses nothing
      n.appendChild(b);
    }
    $('toasts').appendChild(n); setTimeout(end, action ? 10000 : isErr ? 9000 : 4000);
    return { close: close, button: b };
  };
})();
