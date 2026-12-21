/* ===== views/kpis.js: KPI strip ===== */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var hasData = V.hasData, mLabel = V.mLabel, solverNote = V.solverNote, gridNote = V.gridNote; // shared.js

  /* Above the tiles: what the verification notes about a plan of the optimiser that passes (A.view.warnings, sim.js
     verify). 'order_pins': pinned tranches of a month whose money is not on the account at the end of their order date;
     the plan keeps them (they are the user's own orders) and the optimiser adds nothing of its own in that month. A
     FIFORev view carries no warnings, so the box stays hidden for it. */
  function renderPlanNote() {
    var n = $('planNote'), v = A.view, P = v && v.P, list = v && v.engine === 'milp' && !A.lastError ? (v.warnings || []).filter(function (w) { return w.code === 'order_pins'; }) : [];
    n.replaceChildren(); n.classList.toggle('hide', !list.length);
    if (!list.length) return;
    n.appendChild(el('strong', { text: t('pn_title') }));
    list.forEach(function (w) {
      var pins = P.pins.filter(function (p) { return p.t === w.month; }).map(function (p) {
        var pr = P.products[p.k] || {};
        return t('pn_pinItem', { a: A.eur(p.amount), b: V.depName(pr.bank, pr.label) || t('fg'), L: pr.term });
      });
      n.appendChild(el('p', { text: t(pins.length === 1 ? 'pn_pins1' : 'pn_pinsN', { m: mLabel(P, w.month, true), list: pins.join('; '), d: A.dateStr(w.date, true), a: A.eur2(w.missing) }) }));
    });
    n.appendChild(el('p', { text: t('pn_fix') }));
  }
  V.renderPlanNote = renderPlanNote;

  function renderKpis() {
    var box = $('kpis'); box.innerHTML = '';
    var v = A.view;
    renderPlanNote();
    function tile(cls, lab, val, sub, valCls) { return box.appendChild(el('div', { class: 'kpi ' + (cls || '') }, el('div', { class: 'lab', html: lab }), el('div', { class: 'val ' + (valCls || ''), html: val }), sub ? el('div', { class: 'sub', html: sub }) : null)); }
    if (!hasData(A.state) || (!v && !A.lastError)) { // skeleton: the tiles that will appear, without numbers
      var sk = function (w) { return '<span class="sk" style="width:' + w + '"></span>'; };
      tile('hero', esc(t('k_safe')), sk('11rem'), sk('16rem')); tile('', esc(t('k_runway')), sk('6rem'), sk('4rem')); tile('', esc(t('k_interest')), sk('5rem'), sk('6rem'));
      tile('wide', esc(t('k_gain')), sk('5rem'), sk('8rem')); tile('k-lock', esc(t('k_locked')), sk('4rem'), sk('7rem')); tile('full', esc(t('k_next')), sk('20rem'), '', 'sm');
      box.classList.add('skeleton'); return;
    }
    box.classList.remove('skeleton');
    if (!v && A.lastError) { tile('hero bad', A.term('tstar', t('k_safe')), '–', esc(t('v_hint'))); return; }
    if (!v) { // no result yet: same tiles as the result, so nothing jumps when it arrives
      tile('hero', A.term('tstar', t('k_safe')), '–', esc(A.busy ? V.busyText() : t('k_notRun'))); tile('', esc(t('k_runway')), '–', '&nbsp;'); tile('', esc(t('k_interest')), '–', '&nbsp;<br>&nbsp;');
      tile('wide', A.term('base', t('k_gain')), '–', '&nbsp;'); tile('k-lock', esc(t('k_locked')), '–', '&nbsp;'); tile('full', esc(t('k_next')), '–', '', 'sm'); return;
    }
    var P = v.P, T = v.sim.Tstar, H = P.H, res = v.res, sub;
    var limitNote = function () { // the limit on new deposits: kept with room to spare, or what it costs against the plan without it
      var c = P.trancheCap, f = res.free, n = (res.placements || []).length + P.pins.length, out = '';
      if (c && c.on) {
        if (!f) out = t(n === 1 ? 'k_maxFree1' : 'k_maxFree', { n: c.max, k: n });
        else {
          out = t('k_max', { n: c.max });
          if (f.T > res.T) out += ' ' + t('k_maxT', { m: mLabel(P, f.T), f: f.n + P.pins.length }) + ((res.notes || []).some(function (x) { return x.indexOf('cap_timeout_at_') === 0; }) ? ' ' + t('k_maxOpen', { m: mLabel(P, res.T + 1) }) : '');
          else if (f.wealth != null && res.wealth != null && f.wealth - res.wealth >= 0.005) out += ' ' + t('k_maxW', { f: f.n + P.pins.length, d: f.wealth - res.wealth < 1000 ? A.eur2(f.wealth - res.wealth) : A.eur(f.wealth - res.wealth) });
          else out += ' ' + t('k_maxSame', { f: f.n + P.pins.length });
        }
      }
      var u = res.stages && res.stages.unlimited;
      return (out ? '<br>' + esc(out) : '') + (u ? '<br>' + esc(t(u === 'stopped' ? 'k_moreStopped' : 'k_moreDone')) : '');
    };
    /* the search's note 'hint_beyond_model' (solver/optimize.js): the model could not confirm the month the simulator reaches
       without new deposits, so the plan is the one without them */
    var hintNote = (res.notes || []).indexOf('hint_beyond_model') >= 0 ? '<br>' + esc(t('k_hintModel')) : '';
    // the note 'order_repair' (optimize.js, optimizeOrder): the first plan trimmed until it kept the order rule is the result
    if ((res.notes || []).indexOf('order_repair') >= 0) hintNote += '<br>' + esc(t('k_orderRepair'));
    var seeHow = function (n) { if(v.engine==='fifo')return; n.appendChild(el('button', { type: 'button', class: 'rp-link', 'aria-controls': 'replay', text: t('rp_see'), onclick: function () { A.replay.open(); } })); A.replay.sync(); }; // the step-by-step view of this result
    if (T < 0) seeHow(tile('hero bad', A.term('tstar', t('k_safe')), esc(t('k_none')), ''));
    else if (T >= H - 1) seeHow(tile('hero', A.term('tstar', t('k_safe')), '≥ ' + esc(mLabel(P, T, true)), esc(t('k_safeAll')) + hintNote + limitNote() + gridNote(res) + solverNote(res)));
    else if (v.engine === 'fifo') { // what falls short first: the minimum liquidity at month end, or a payment
      var sm = v.sim, fs = sm.firstShort;
      sub = esc(t('k_firstGap', { m: mLabel(P, T + 1, true) })) + (fs >= 0 ? ' · ' + esc(sm.shortKind === 'payment' ? t('fre_shortPay', { a: A.eur(sm.shortfall) }) : t('fre_shortFloor', { b: A.eur(sm.shortBalance), f: A.eur(P.floor[fs]) })) : '');
      tile('hero', A.term('tstar', t('k_safe')), esc(mLabel(P, T, true)), sub);
    }
    else {
      var slack = res.slack != null && res.slack > 0.005 ? res.slack : (res.slackLP != null && res.slackLP > 0.005 ? res.slackLP : null);
      sub = esc(t('k_firstGap', { m: mLabel(P, T + 1, true) })) + ' · ' + A.term('slack', slack != null ? t('k_slack', { a: A.eur(slack) }) : t('k_slackPlan', { a: A.eur(v.sim.shortfall) }));
      var open = (res.notes || []).some(function (n) { return n.indexOf('milp_timeout_at_') === 0; }); // the search budget ran out at some month: nothing was proven
      if (res.TLP > (res.free ? res.free.T : T)) sub += '<br>' + A.term('lprel', t(open ? 'k_boundOpen' : 'k_bound', { m: mLabel(P, res.TLP) })); // with a limit: the bound is measured against the plan without it
      sub += hintNote + limitNote() + gridNote(res) + solverNote(res);
      seeHow(tile('hero', A.term('tstar', t('k_safe')), esc(mLabel(P, T, true)), sub));
    }
    tile('', esc(t('k_runway')), esc(V.monthsText(T + 1)), esc(t('k_years', { y: new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format((T + 1) / 12) })));
    var g1 = T - v.base.tg.Tstar, g2 = T - v.base.naive.Tstar, sg = function (n) { return (n > 0 ? '+' : '') + n; };
    box.appendChild(el('div', { class: 'kpi wide' }, el('div', { class: 'lab', html: A.term('base', t('k_gain')) }), el('div', { class: 'duo' },
      el('div', null, el('div', { class: 'val', text: sg(g1) + ' M' }), el('div', { class: 'sub', text: t('k_gainTG') })),
      el('div', null, el('div', { class: 'val', text: sg(g2) + ' M' }), el('div', { class: 'sub', text: t('k_gainNaive') }))),
      v.engine === 'fifo' ? el('div', { class: 'sub', text: t('fre_gainNote') }) : null)); // FIFORev plans by date, the comparison plans by month
    // the total counts overnight money and deposits; the line below says how much the deposits earn (the ladder spreadsheet holds only those)
    tile('', esc(t('k_interest')), esc(A.eur(v.sim.interestToT)), esc(t('k_interestDep', { d: A.eur(v.sim.interestDepToT) })) + '<br>' + esc(t('k_interestSub', { t: A.eur(v.sim.taxToT) })));
    tile('k-lock', esc(t('k_locked')), esc(A.pct(100 * v.sim.lockShareAvg, 0)), esc(t('k_lockedSub', { p: A.pct(100 * v.sim.lockSharePeak, 0) })));
    var acts = V.buildActions(v), first = null;
    for (var i = 0; i < acts.length; i++) if (v.engine==='fifo' ? ['place','transfer','withdrawal','top-up','closure'].includes(acts[i].type)&&!['automatic-interest','external-payment'].includes(acts[i].role) : ['transfer','place'].includes(acts[i].type)) { first = acts[i]; break; } // the first thing to do: for the optimiser the first transfer
    tile('full', esc(t('k_next')), first ? '<strong>' + esc(first.when) + ':</strong> ' + esc(first.text) : esc(t('k_noAction')), '', 'sm');
  }

  V.renderKpis = renderKpis;
})();
