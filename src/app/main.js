/* ===== main.js: JSON dialogs, event wiring and start-up ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, $ = A.$, t = A.t;
  var stamp = A.stamp; // export.js

  // ---------- JSON dialogs ----------
  var modalApply = null, modalName = 'daten.json';
  // onApply: an import, which takes a file or a text; without it an export, which shows a text to save or copy
  function openModal(title, hint, text, fileName, onApply) {
    $('modalBankSelect').classList.add('hide'); $('modalTitle').textContent = title; $('modalHint').textContent = hint; $('modalText').value = text; modalApply = onApply; modalName = fileName;
    $('modalApply').classList.toggle('hide', !onApply); $('modalFile').classList.toggle('hide', !onApply); $('modalFile').value = ''; modalError('');
    $('modalCopy').classList.toggle('hide', !!onApply); $('modalSave').classList.toggle('hide', !!onApply);
    $('modal').classList.add('open'); syncInert(); $(onApply ? 'modalFile' : 'modalText').focus();
  }
  A.openJsonModal = openModal;
  // why the text was not taken, below it; '' takes the message away (on typing, with a new file, on closing)
  function modalError(msg) { $('modalErr').textContent = msg; $('modalErr').classList.toggle('hide', !msg); if (msg) { $('modalErr').scrollIntoView({ block: 'nearest' }); } }
  /* Where a text stops being JSON, as "line, character". The browsers' own messages are English and give the place in
     different ways or not at all, so the text is read once more here: one token at a time, with what may follow it. */
  function jsonFault(s) {
    var tok = /[{}\[\],:]|"(?:[^"\\\u0000-\u001f]|\\(?:["\\\/bfnrt]|u[\da-fA-F]{4}))*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;
    var ws = /[ \t\r\n]*/y, open = [], want = 'value', at = 0, m, c, before;
    for (;;) {
      ws.lastIndex = at; at += ws.exec(s)[0].length;
      tok.lastIndex = at; m = tok.exec(s); if (!m) break;
      c = m[0];
      if (want === 'value' || want === 'first') { // first: right after "[", where the list may also end
        if (c === '{') { open.push(c); want = 'name1'; }
        else if (c === '[') { open.push(c); want = 'first'; }
        else if (c === ']' && want === 'first') { open.pop(); want = 'next'; }
        else if (/[}\],:]/.test(c.charAt(0))) break;
        else want = 'next';
      } else if (want === 'name' || want === 'name1') {
        if (c === '}' && want === 'name1') { open.pop(); want = 'next'; }
        else if (c.charAt(0) === '"') want = 'colon';
        else break;
      } else if (want === 'colon') { if (c !== ':') break; want = 'value'; }
      else if (!open.length) break; // something follows the end
      else if (c === ',') want = open[open.length - 1] === '{' ? 'name' : 'value';
      else if (c === (open[open.length - 1] === '{' ? '}' : ']')) open.pop();
      else break;
      at += c.length;
    }
    before = s.slice(0, at).split(/\r\n|\r|\n/);
    return { l: before.length, c: before[before.length - 1].length + 1 };
  }
  /* What lies behind is out of reach (inert): everything behind a dialog (this one, or the progress dialog), and up to 1100 px
     the toolbar and the results behind the inputs drawer. Worked out from what is open now, never remembered: whoever opens
     or closes one of them calls this, and nothing can stay out of reach once it is closed. */
  function syncInert() {
    var dialog = $('modal').classList.contains('open') || !$('runSheet').classList.contains('hide'), drawer = drawerOpen();
    document.querySelector('.top').inert = $('btnTop').inert = dialog || drawer;
    $('wizard').inert = $('shell').inert = dialog; $('main').inert = drawer;
  }
  A.syncInert = syncInert;
  function closeModal() {
    if (!$('modal').classList.contains('open')) return;
    $('modal').classList.remove('open'); syncInert(); modalError('');
    try { ($('btnMenu').offsetParent ? $('btnMenu') : $('btnTools')).focus(); } catch (e) { /* ignore */ } // back to where the dialog was opened from (on a phone the menu around that button is closed)
  }
  /* ---------- why an import was refused, in the reader's language ----------
     The core throws errors with an English message, a `code` and `info` (names, not ids); the app's own refusals
     carry a text key. Each code has a key "imp_<code>" in de.js and en.js. */
  function refusal(key, vars) { var e = new Error(key); e.key = key; e.vars = vars; return e; }
  function fileKind(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return '';
    if (obj.format === 'liquiplan-bank-catalogue') return 'catalogue';
    if (obj.format === 'liquiplan-holdings') return 'holdings';
    if (LP.core.isLegacyRates(obj)) return 'rates';
    if (LP.wizardJson.is(obj) || (obj.format == null && (Array.isArray(obj.products) || (obj.state && typeof obj.state === 'object')))) return 'plan';
    return '';
  }
  function quote(s) { return t('imp_q', { s: s }); } // a name in the language's quotation marks
  function productName(p) {
    if (!p) return quote(t('imp_unknownProduct'));
    var label = String(p.label || '').trim();
    return quote(LP.views.depName(p.bank || t('bim_unassigned'), label) + (p.term ? ', ' + (p.term === 1 ? t('imp_month') : t('imp_months', { n: p.term })) : ''));
  }
  function holdingName(h) {
    if (!h) return quote(t('imp_unknownHolding'));
    var label = String(h.label || '').trim(), parts = label ? [label] : [];
    if (h.bank) parts.push(h.bank);
    if (h.amount != null) parts.push(A.eur(h.amount));
    return quote(parts.join(', ') || t('imp_unknownHolding'));
  }
  function monthName(s) { var d = LP.core.parseISO(s); return d && d.m >= 1 && d.m <= 12 ? A.monthLabel({ y: d.y, m: d.m }, true) : String(s || '?'); }
  function choices(keys) { return keys.map(function (k) { return quote(t(k)); }).join(', '); } // what a select of the app offers, by its labels
  function explain(e) {
    if (e && e.key) return t(e.key, e.vars);
    var i = (e && e.info) || {}, key = e && e.code ? 'imp_' + e.code : '';
    if (key && !i.name && LP.i18n.de[key + 'Anon'] != null) key += 'Anon'; // a bank entry without a usable name
    if (key && LP.i18n.de[key] != null) return t(key, { name: quote(i.name || ''), bank: quote(i.bank || t('bim_unassigned')), product: productName(i.product), holding: holdingName(i.holding), month: monthName(i.month), merge: t('bim_importMerge'), banks: t('bim_banksProducts'),
      date: i.date ? A.dateStr(LP.core.parseISO(i.date)) : '', convs: choices(['conv_simple', 'conv_annual', 'conv_compound', 'conv_quarterly']), freqs: choices(['fre_monthly', 'fre_quarterly', 'fre_annual']) });
    if (e && e.name === 'Error' && e.message) return e.message; // a plain error without a code: its own words
    return t('imp_badFile'); // a JavaScript error (TypeError and the like) is never shown as such
  }
  function applyState(obj, ask) { // accepts our own state or the wizard JSON of specification G; nothing is changed unless the whole input is valid
    var kind = fileKind(obj);
    if (kind === 'catalogue' || kind === 'rates') throw refusal('imp_isCatalogue', { a: t('bim_importMerge'), b: t('bim_importReplace') });
    if (kind === 'holdings') throw refusal('imp_isHoldings', { a: t('bim_holdImport') });
    if (LP.wizardJson.is(obj)) {
      // version 1 (or none) of the predecessor's format is read as 1.5 read it; later versions are a different format
      if (obj.version != null && String(obj.version) !== '1') throw refusal('bim_wrongSpec', { v: String(obj.version).slice(0, 20) });
      obj = LP.wizardJson.read(obj);
    } else if (obj && obj.state && typeof obj.state === 'object') obj = obj.state;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !Array.isArray(obj.products)) throw refusal('imp_badPlan');
    var next;
    try { next = A.normalize(JSON.parse(JSON.stringify(obj))); next.lang = A.lang; next.wizDone = A.state.wizDone; }
    catch (e) { throw planError(e); }
    if (ask) { // asked only once the file has been read and shown without error; No changes nothing
      try { renders(next); } catch (e2) { throw planError(e2); }
      if (!ask()) return false;
    }
    try { commit(next); } catch (e3) { throw planError(e3); }
  }
  function planError(e) { return e && typeof e.code === 'string' ? e : refusal('imp_badPlan'); } // a plan that cannot be read or shown: one clear message
  A.applyState = function (obj) { applyState(obj); }; // from code: no question
  // The blank start is replaced without a question. Anything entered or loaded counts as data, a changed setting and a parked record included;
  // the language, the start date (today's on a blank start) and the wizard's own switches do not.
  function isBlank(s) {
    var skip = { lang: 1, wizDone: 1, presetId: 1, startDate: 1, sec: 1, stash: 1 }, stash = s.stash || {};
    function sorted(v) { return Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.keys(v).sort().reduce(function (o, k) { o[k] = sorted(v[k]); return o; }, {}) : v; }
    function inputs(x) { var o = {}; Object.keys(x).forEach(function (k) { if (!skip[k]) o[k] = x[k]; }); return JSON.stringify(sorted(o)); }
    function empty(v) { return !v || (Array.isArray(v) ? !v.length : typeof v === 'object' ? Object.keys(v).every(function (k) { return !v[k]; }) : false); }
    return inputs(s) === inputs(A.blankState(s.lang)) && Object.keys(stash).every(function (k) { return empty(stash[k]); });
  }
  function importPlan(obj) { return applyState(obj, function () { return isBlank(A.state) || window.confirm(t('imp_planConfirm')); }); }
  function renders(next) { // shows `next` and then the current state again, so that a state that cannot be shown is refused before any question
    var prev = A.state; A.state = next;
    try { A.renderStatic(); A.renderSide(); A.wizard.render(); }
    finally { A.state = prev; A.renderStatic(); A.renderSide(); A.wizard.render(); }
  }
  // Partial imports are validated against a copy of the current state before it is replaced.
  function applyPartial(next) { commit(next); }
  // An import replaces the state only if the new state also renders; otherwise the previous state comes back and nothing is saved.
  function commit(next) {
    var prev = A.state;
    if (LP.presetIds.indexOf(next.presetId) >= 0) next.presetId = 'custom';
    A.state = next; A.wizard.loaded = false;
    try { A.renderStatic(); A.renderSide(); A.wizard.render(); }
    catch (e) { A.state = prev; A.renderStatic(); A.renderSide(); A.wizard.render(); throw e; }
    A.save(); A.markStale(); // imported inputs wait for "Optimieren" like any other change
  }
  function exportBanks(id) {
    var b = A.state.banks.find(function (q) { return q.id === id; });
    openModal(t(b ? 'bim_exportBank' : 'bim_exportAll'), t('bim_exportHint'),
      JSON.stringify(LP.core.bankCatalogue(A.state, id), null, 2),
      b ? 'liquiplan-bank-' + (b.name.replace(/[^a-zA-Z0-9_-]+/g, '-') || b.id) + '.json' : 'liquiplan-banks.json', null);
  }
  function selectBankExport() {
    if (!A.state.banks.length) { A.toast(t('bim_noBanks'), true); return; }
    openModal(t('bim_exportBank'), t('bim_chooseBank'), '', 'liquiplan-bank.json', null);
    var select = $('modalBankSelect'); select.innerHTML = '';
    A.bankOptions().forEach(function (b) {
      var o = document.createElement('option'); o.value = b[0]; o.textContent = b[1]; select.appendChild(o);
    });
    select.setAttribute('aria-label', t('f_bank')); select.classList.remove('hide');
    function update() {
      var b = A.state.banks.find(function (q) { return q.id === select.value; });
      $('modalText').value = JSON.stringify(LP.core.bankCatalogue(A.state, b.id), null, 2);
      modalName = 'liquiplan-bank-' + (b.name.replace(/[^a-zA-Z0-9_-]+/g, '-') || b.id) + '.json';
    }
    select.onchange = update; update();
  }
  // How many banks and products of `old` come out of an import with other values (a product's parked or active place is not a value).
  function overwritten(old, next) {
    function bank(b) { return JSON.stringify([b.name, b.cap == null ? null : +b.cap,b.referenceBankId||null,b.incomingDays||0,b.outgoingDays||0,b.dayConvention||'WEEKDAY',b.groupId||null,b.groupCap==null?null:+b.groupCap]); }
    function product(p) { return JSON.stringify([p.bankId, p.label || '', +p.term || 0, +p.rate || 0, +p.min || 0, +p.max || 0, p.conv || 'simple', p.on !== false, +p.procDays || 0]); }
    function all(s) { return s.products.concat((s.stash && s.stash.offers) || []); }
    function count(a, b, sig) { return a.filter(function (x) { var y = b.filter(function (q) { return q.id === x.id; })[0]; return y && sig(x) !== sig(y); }).length; }
    return { b: count(old.banks, next.banks, bank), p: count(all(old), all(next), product) };
  }
  function importBanks(mode) {
    openModal(t(mode === 'merge' ? 'bim_importMerge' : 'bim_importReplace'),
      t(mode === 'merge' ? 'bim_mergeHint' : 'bim_replaceHint'), '', 'liquiplan-banks.json', function (obj) {
        var kind = fileKind(obj);
        if (kind === 'holdings') throw refusal('imp_isHoldings', { a: t('bim_holdImport') });
        if (kind === 'plan') throw refusal('imp_isPlan', { a: t('imJson') });
        var legacy = kind === 'rates';
        if (legacy) obj = LP.core.legacyRatesCatalogue(A.state, obj);
        var next = LP.core.importBankCatalogue(A.state, obj, mode), renamed = obj.banks.filter(function (b) {
          return A.state.banks.some(function (x) { return x.id === b.id && x.name !== b.name; });
        }).map(function (b) {
          return A.state.banks.find(function (x) { return x.id === b.id; }).name + ' → ' + b.name;
        });
        if (legacy) { // one question that says what a 1.5 rates file changes and what it leaves alone
          if (!window.confirm(t(mode === 'merge' ? 'imp_ratesMerge' : 'imp_ratesReplace') + (renamed.length ? '\n\n' + t('imp_ratesRename') + '\n' + renamed.join('\n') : ''))) return false;
        } else if (mode === 'merge') { // one question, and only when the file changes a record that is already there
          var ch = overwritten(A.state, next);
          if ((ch.b || ch.p) && !window.confirm(t('bim_confirmMerge', ch) + (renamed.length ? '\n\n' + t('bim_confirmRename') + '\n' + renamed.join('\n') : ''))) return false;
        } else {
          if (renamed.length && !window.confirm(t('bim_confirmRename') + '\n' + renamed.join('\n'))) return false;
          if (!window.confirm(t('bim_confirmReplace'))) return false;
        }
        applyPartial(next);
      });
  }

  // ---------- a saved plan that could not be read (ui/state.js set it aside) ----------
  function asideKey() { return A.unreadableSave || A.setAside.list()[0] || null; }
  // Why a copy was set aside, when this version can say it: saved inputs that the plan's rule refuses (core.checkPlan,
  // through A.normalize) are named like a refused import. Not JSON, another version, or a fault without a code: no reason.
  function asideReason(k) {
    var o; try { o = JSON.parse(A.setAside.text(k) || ''); } catch (e) { return ''; }
    if (!o || typeof o !== 'object' || o.v !== 1) return '';
    try { A.normalize(o); } catch (e2) { return e2 && typeof e2.code === 'string' ? t('imp_asideWhy', { e: explain(e2) }) : ''; }
    return '';
  }
  function syncAside() {
    var k = asideKey(), p = $('asideNote').querySelector('p'), key = k === A.setAside.HELD ? 'unr_textHeld' : 'unr_text';
    p.setAttribute('data-i18n', key); p.textContent = t(key); $('asideNote').classList.toggle('hide', !k);
    var why = $('asideWhy'), reason = k ? asideReason(k) : '';
    if (!why) { why = document.createElement('p'); why.id = 'asideWhy'; p.insertAdjacentElement('afterend', why); }
    why.textContent = reason; why.classList.toggle('hide', !reason);
    return k;
  }
  A.syncAside = syncAside; // for the checks (scripts/check-bank-import.mjs)
  function saveAside() {
    var k = asideKey(); if (!k) return;
    var text = A.setAside.text(k) || '', json = true, when = String(k.split(':unreadable:')[1] || new Date().toISOString()).replace(/\D/g, '').slice(0, 12); // yyyymmddhhmm of setting it aside
    try { JSON.parse(text); } catch (e) { json = false; }
    A.saveFile(t('unr_file') + '_' + when + (json ? '.json' : '.txt'), text, json ? 'application/json' : 'text/plain');
  }
  function dropAside() { // the autosave may still hold the same unreadable text: the current plan takes its place, or the next start would set it aside again
    var k = asideKey(); if (!k || !window.confirm(t('unr_confirm'))) return;
    A.setAside.drop(k); A.save(true); syncAside();
  }

  // ---------- events ----------
  var NARROW = '(max-width: 1100px)'; // the inputs lie over the page (shell.css)
  function isNarrow() { return window.matchMedia(NARROW).matches; }
  function drawerOpen() { return isNarrow() && $('shell').classList.contains('drawer') && !pageMode() && !$('app').classList.contains('blank'); }
  // the drawer goes without a word from the reader: the window has become wide (there it stands beside the results), another
  // page opened, or the last input was cleared
  function dropDrawer() { $('shell').classList.remove('drawer'); syncInert(); syncInputsBtn(); }
  function syncInputsBtn() { var sh = $('shell'), open = isNarrow() ? sh.classList.contains('drawer') : !sh.classList.contains('side-off'); $('btnInputs').setAttribute('aria-expanded', open ? 'true' : 'false'); }
  function toggleSide(force) {
    var sh = $('shell'), was = drawerOpen(), on;
    if (isNarrow()) { // over the page: it takes the focus, and gives it back to the button that opens it
      on = force != null ? force : !was; sh.classList.toggle('drawer', on); syncInert();
      if (on !== was) $(on ? 'btnCloseSide' : 'btnInputs').focus({ preventScroll: true });
    } else sh.classList.toggle('side-off', force != null ? !force : !sh.classList.contains('side-off'));
    syncInputsBtn();
    A.resizeCharts();
  }
  function setLang(l) { A.lang = l; A.state.lang = l; A.save(); A.renderStatic(); A.renderSide(); A.renderAll(); A.onSolverInfo(); A.wizard.render(); A.replay.render(); A.handbook.render(); syncAside(); toolbarNames(); }
  function toolbarNames() { $('modes').setAttribute('aria-label', t('tb_modes')); $('btnMenu').title = t('exportMenu'); $('btnStaleUndo').title = t('undo_title'); } // names renderStatic does not set
  /* ---------- the toolbar (toolbar.css) ----------
     Where one can go (.modes) and the settings (.sets) are the same in every mode; the current page is marked. The analysis's
     own controls (.ctl) stand between them where the bar is one row (from 1360 px) and below them where it is two.
     On a phone (up to 720 px) the title, Optimieren with the status on it and, in a page mode, "Analyse" stay at the top;
     the inputs and the menu are the dock's two round buttons at the bottom right, and everything else is in that menu. So
     that Tab and a screen reader meet the controls in the order they are seen in, the same elements are put there and back;
     the example's note goes with them (above the tiles, on a phone below them). Ids, texts and events stay with the elements. */
  var phone = window.matchMedia('(max-width: 720px)'), oneRow = window.matchMedia('(min-width: 1360px)'), dock = document.querySelector('.top > .dock');
  function pageMode() { return ['hb', 'rp', 'wiz'].filter(function (c) { return $('app').classList.contains(c); })[0] || ''; } // the handbook can lie over the wizard
  function markPage() { // on a phone the analysis's entry in the menu is the overview
    var now = { hb: 'btnHandbook', rp: 'btnReplay', wiz: 'btnWizard' }[pageMode()] || 'btnAnalysis';
    ['btnAnalysis', 'btnWizard', 'btnReplay', 'btnHandbook', 'btnOver'].forEach(function (id) {
      if (id === now || (id === 'btnOver' && now === 'btnAnalysis')) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current');
    });
  }
  function toolsOpen(on, back) { // back: the focus returns to the button
    var b = $('btnTools'), list = $('toolsMenu'), first;
    dock.classList.toggle('open', on); b.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) {
      list.scrollTop = 0;
      first = Array.prototype.filter.call(list.querySelectorAll('button, select'), function (n) { return !n.disabled && n.offsetParent; })[0];
      if (first) first.focus({ preventScroll: true });
    } else if (back) b.focus({ preventScroll: true });
  }
  function wireTools() {
    var bar = document.querySelector('.top'), row = bar.querySelector('.top-in'), list = $('toolsMenu');
    var ctl = row.querySelector('.ctl'), sets = row.querySelector('.sets'), groups = [$('modes'), ctl, sets].map(function (g) { return { at: g, kids: Array.prototype.slice.call(g.children) }; });
    var narrow = [$('btnWizard'), $('btnReplay'), $('btnHandbook')].concat(groups[1].kids.filter(function (n) { return n.tagName === 'LABEL'; }), $('langSeg'), $('themeSwitch'), $('menuExport'));
    function place() {
      var f = document.activeElement;
      toolsOpen(false);
      if (phone.matches) {
        narrow.forEach(function (n) { list.append(n); });
        dock.insertBefore($('btnInputs'), $('btnTools'));
      } else {
        groups.forEach(function (g) { g.kids.forEach(function (n) { g.at.append(n); }); });
      }
      if (oneRow.matches) row.append(ctl, sets); else row.append(sets, ctl);
      if (f && f !== document.activeElement && bar.contains(f)) f.focus({ preventScroll: true }); // an element that is moved loses it
    }
    place(); markPage();
    phone.addEventListener('change', place); oneRow.addEventListener('change', place);
    LP.views.edgeCue(list);
    $('btnTools').onclick = function () { toolsOpen(!dock.classList.contains('open'), true); };
    // the step-by-step view opens over the analysis: from the wizard, that is left first. Where the view is not available the
    // entry says why (replay.js) and the wizard stays; sync() brings that up to date with what was just entered
    bar.addEventListener('click', function (e) {
      if (!A.wizard.open || A.handbook.isOpen() || !e.target.closest('#btnReplay')) return;
      A.replay.sync(); if ($('btnReplay').getAttribute('aria-disabled') !== 'true') A.wizard.finish();
    }, true);
    // choosing a page, the inputs, Optimieren or an export closes the menu, and so does a tap beside it (on the dimmed page,
    // which belongs to the dock); a select, the language and the appearance leave it open, and so does a page that is not
    // available (the button says why)
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('#btnOver, #btnWizard, #btnReplay, #btnHandbook, #btnInputs, #btnOptimize, .menu-pop button');
      if (e.target === dock) toolsOpen(false, true);
      else if (b && b.getAttribute('aria-disabled') !== 'true') toolsOpen(false);
    });
    // Tab past its end closes it: the focus never goes on under the dimmed page
    dock.addEventListener('focusout', function (e) { if (dock.classList.contains('open') && e.relatedTarget && !dock.contains(e.relatedTarget)) toolsOpen(false); });
    // Export / Import unfolds at the menu's end: its entries come into view
    $('btnMenu').addEventListener('click', function () { if (phone.matches && $('menuExport').classList.contains('open')) list.scrollTop += $('menuExport').getBoundingClientRect().top - list.getBoundingClientRect().top - parseFloat(getComputedStyle(list).paddingTop); });
    document.addEventListener('keydown', function (e) { // Escape closes the innermost: a dialog, Export / Import, then the menu, then what the page does with it
      var exp = $('menuExport').classList.contains('open');
      if (e.key !== 'Escape' || bar.inert || !(exp || dock.classList.contains('open'))) return;
      e.stopPropagation();
      if (exp) { $('btnMenu').click(); $('btnMenu').focus(); } else toolsOpen(false, true);
    }, true);
    // another page: mark it. On a phone the entry pressed is in the menu that closes and cannot keep the focus: "Analyse" at
    // the top takes it, and back in the analysis the menu's button
    var was = pageMode();
    new MutationObserver(function () {
      var now = pageMode(), a; if (now === was) return;
      was = now; markPage(); if (!phone.matches) return;
      toolsOpen(false); a = document.activeElement;
      if (!a || a === document.body || !a.offsetParent) $(now ? 'btnAnalysis' : 'btnTools').focus({ preventScroll: true });
    }).observe($('app'), { attributes: true, attributeFilter: ['class'] });
  }
  /* A page mode is left through its own way out: the handbook gives its address back (it can lie over the wizard), the wizard
     keeps what was entered. In the analysis there is nothing to leave, and "Analyse" does nothing. */
  function toAnalysis() {
    var mode = pageMode();
    if (A.handbook.isOpen()) A.handbook.close();
    if (A.replay.isOpen()) A.replay.close();
    if (A.wizard.open) A.wizard.finish();
    if (mode && $('btnAnalysis').offsetParent) $('btnAnalysis').focus({ preventScroll: true }); // the handbook gave it to its own entry
    return mode;
  }
  // to the overview from everywhere: the title, the first entry of a phone's menu, and .to-top (shell.css)
  function home() {
    var menu = dock.classList.contains('open'), mode = toAnalysis();
    A.toOverview(!!mode);
    if (mode || menu) $('btnHome').focus({ preventScroll: true }); // what had it is hidden now, or it went to that mode's button
  }
  function wire() {
    ['btnHome', 'btnOver', 'btnTop'].forEach(function (id) { $(id).onclick = home; }); $('btnAnalysis').onclick = toAnalysis;
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { $('btnTop').classList.toggle('away', !es[es.length - 1].isIntersecting); }).observe($('btnHome'));
    $('btnInputs').onclick = function () { toggleSide(); };
    $('btnCloseSide').onclick = function () { toggleSide(false); $('btnInputs').focus({ preventScroll: true }); }; // the focus goes back to what opens it
    $('scrim').onclick = function () { toggleSide(false); };
    window.matchMedia(NARROW).addEventListener('change', function () {
      var had = $('shell').classList.contains('drawer'); dropDrawer();
      if (had && $('shell').classList.contains('side-off')) $('btnInputs').focus({ preventScroll: true }); // the panel is closed there
    });
    new MutationObserver(function () { if ($('shell').classList.contains('drawer') && !drawerOpen()) dropDrawer(); }).observe($('app'), { attributes: true, attributeFilter: ['class'] });
    $('selPreset').onchange = function () {
      var id = $('selPreset').value; if (LP.presetIds.indexOf(id) < 0) return;
      var keep = { lang: A.lang, done: A.state.wizDone };
      A.state = A.normalize(LP.presets[id]()); A.state.lang = keep.lang; A.state.wizDone = keep.done;
      A.save(); A.fillSelects(); A.renderSide(); A.wizard.render(); A.markStale();
    };
    $('selScenario').onchange = function () { A.state.rateScenario = $('selScenario').value; A.save(); A.markStale(); };
    $('btnOptimize').onclick = function () { A.run(); }; $('btnStaleRun').onclick = function () { A.run(); };
    $('btnStaleUndo').onclick = function (e) { A.undoInputs(!e.detail); }; // no click count: pressed from the keyboard
    $('readyRun').onclick = function () { $('btnOptimize').focus({ preventScroll: true }); A.run(); }; // its card goes with the result: the focus returns to the toolbar's button
    $('emptyWizard').onclick = function () { A.wizard.show(0); };
    $('asideSave').onclick = saveAside; $('asideDrop').onclick = dropAside;
    $('emptyExample').onclick = function () { // load the demo scenario; the analysis waits for "Optimieren"
      var keep = A.lang; A.state = A.normalize(LP.presets.demo()); A.state.lang = keep; A.state.wizDone = true;
      A.save(); A.renderStatic(); A.renderSide(); A.markStale(); // ready to calculate; "Optimieren" starts it
    };
    $('langDe').onclick = function () { setLang('de'); }; $('langEn').onclick = function () { setLang('en'); };
    var THEME = 'liquiditaetsplaner:theme';
    var sysDark = window.matchMedia('(prefers-color-scheme: dark)');
    function isDark() { var a = document.documentElement.getAttribute('data-theme'); return a ? a === 'dark' : sysDark.matches; }
    function syncTheme() { $('themeLight').setAttribute('aria-pressed', isDark() ? 'false' : 'true'); $('themeDark').setAttribute('aria-pressed', isDark() ? 'true' : 'false'); }
    function setTheme(next) { // choosing what the system shows means "follow the system" from then on
      var sys = sysDark.matches ? 'dark' : 'light';
      if (next === sys) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', next);
      try { if (next === sys) window.localStorage.removeItem(THEME); else window.localStorage.setItem(THEME, next); } catch (e) { /* not remembered */ }
      syncTheme(); // the charts re-read their colours through the data-theme observer below
    }
    $('themeLight').onclick = function () { setTheme('light'); }; $('themeDark').onclick = function () { setTheme('dark'); };
    try { sysDark.addEventListener('change', syncTheme); } catch (e) { /* ignore */ }
    syncTheme();
    var menu = $('menuExport');
    function closeMenu() { menu.classList.remove('open'); $('btnMenu').setAttribute('aria-expanded', 'false'); } // the button's state follows the menu
    $('btnMenu').onclick = function (e) { e.stopPropagation(); var op = menu.classList.toggle('open'); $('btnMenu').setAttribute('aria-expanded', op); };
    document.addEventListener('click', function (e) { if (!menu.contains(e.target)) closeMenu(); });
    $('btnDlHtml').onclick = function () { closeMenu(); A.saveFile('Liquiplan_' + stamp() + '.html', A.buildHtml(), 'text/html'); };
    $('btnDlXlsx').onclick = function () { closeMenu(); A.exportXlsx(); };
    $('btnDlResultJson').onclick = function () { closeMenu(); A.exportResultJson(); };
    $('btnDlJson').onclick = function () { closeMenu(); openModal(t('stateExport'), t('stateExportHint'), JSON.stringify(A.state, null, 2), 'Liquiplan_' + stamp() + '.json', null); };
    $('btnImJson').onclick = function () { closeMenu(); openModal(t('stateImport'), t('stateImportHint'), '', 'Liquiplan.json', importPlan); };
    $('btnBankMerge').onclick=function(){closeMenu();importBanks('merge');};
    $('btnBankReplace').onclick=function(){closeMenu();importBanks('replace');};
    $('btnBankExport').onclick=function(){closeMenu();exportBanks();};
    $('btnBankSingle').onclick=function(){closeMenu();selectBankExport();};
    $('btnHoldingsExport').onclick=function(){closeMenu();openModal(t('bim_holdExport'),t('bim_holdHint'),JSON.stringify(LP.core.holdingsJSON(A.state),null,2),'liquiplan-holdings.json',null);};
    $('btnHoldingsImport').onclick=function(){closeMenu();openModal(t('bim_holdImport'),t('bim_holdImportHint'),'','liquiplan-holdings.json',function(obj){
      var kind = fileKind(obj);
      if (kind === 'catalogue' || kind === 'rates') throw refusal('imp_isCatalogue', { a: t('bim_importMerge'), b: t('bim_importReplace') });
      if (kind === 'plan') throw refusal('imp_isPlan', { a: t('imJson') });
      var next=LP.core.importHoldings(A.state,obj);if(!window.confirm(t('bim_holdConfirm')))return false;applyPartial(next);});};
    $('modalClose').onclick = closeModal;
    $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) closeModal(); });
    $('modalCopy').onclick = function () {
      var ta = $('modalText');
      function fallback() { ta.select(); try { document.execCommand('copy'); A.toast(t('copied')); } catch (e) { /* the text stays selected for a manual copy */ } }
      try { navigator.clipboard.writeText(ta.value).then(function () { A.toast(t('copied')); }, fallback); } catch (e) { fallback(); }
    };
    $('modalSave').onclick = function () { A.saveFile(modalName, $('modalText').value, 'application/json'); };
    $('modalApply').onclick = function () {
      var obj;
      try { obj = JSON.parse($('modalText').value); } catch (e) { modalError(t('badJson', jsonFault($('modalText').value))); return; } // not JSON at all
      try { if (modalApply(obj) === false) return; } catch (e2) { modalError(t('imp_refused', { e: explain(e2) })); return; } // read, then refused: nothing changed
      closeModal(); A.toast(t('imported'));
    };
    $('modalText').addEventListener('input', function () { modalError(''); });
    $('modalFile').onchange = function () { var f = $('modalFile').files[0]; if (!f) return; modalError(''); var rd = new FileReader(); rd.onload = function () { $('modalText').value = String(rd.result || ''); }; rd.readAsText(f); };
    $('wfYear').onclick = function () { A.wfMode('y'); }; $('wfMonth').onclick = function () { A.wfMode('m'); };
    $('wfSel').onchange = function () { A.wf.idx = +$('wfSel').value; A.renderWf(); };
    $('wfPrev').onclick = function () { A.wf.idx = Math.max(0, A.wf.idx - 1); A.renderWf(); }; $('wfNext').onclick = function () { A.wf.idx++; A.renderWf(); };
    $('actShowMat').onchange = function () { A.renderActions(); };
    $('ladYear').onclick = function () { A.lad.mode = 'year'; A.lad.open = null; A.renderLadder(); }; $('ladAll').onclick = function () { A.lad.mode = 'all'; A.lad.open = null; A.renderLadder(); };
    $('ladXlsx').onclick = function () { A.exportLadderXlsx(); };
    $('btnResetOv').onclick = function () { A.resetOverrides(); };
    wireTools();
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeModal(); closeMenu(); if (isNarrow()) toggleSide(false); } });
    var rz = null; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(A.resizeCharts, 150); });
    // re-colour the charts when the viewer switches between light and dark
    var th = null, recolor = function () { clearTimeout(th); th = setTimeout(function () { A.renderAll(); A.replay.render(); }, 60); };
    try { new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); } catch (e) { /* ignore */ }
    try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor); } catch (e2) { /* ignore */ }
  }

  // ---------- start ----------
  wire();
  window.__echartsReady = function () { A.renderAll(); };
  A.renderStatic(); A.renderSide(); A.renderAll(); syncAside(); toolbarNames();
  if (isNarrow()) $('shell').classList.remove('drawer');
  syncInputsBtn(); window.addEventListener('resize', syncInputsBtn);
  A.solver.start(); // warms up the solver only; nothing is calculated until "Optimieren" is pressed
})();
