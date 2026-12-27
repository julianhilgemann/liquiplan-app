/* ===== views/replay.js: "Rechenweg", a page mode (like the wizard) that replays the steps the optimiser took for the plan on screen =====
   The steps are the trace of the run (A.view.res.trace, written by solver/optimize.js). Two steps are added here: the
   path without new deposits first, and the final plan as the independent simulator recomputed it last. The balances
   of a step's plan are simulated here with LP.sim, once per step.
   The page holds still from step to step: reserve() measures what changes over all steps of the plan and keeps the largest
   height for each part, the chart keeps one plot and one value axis (drawPlan, fitAxis), and hold() keeps the page long
   enough for the scroll position when a step's last card is shorter. */
(function () {
  'use strict';
  var LP = window.LP, A = LP.app, V = LP.views, SIM = LP.sim, $ = A.$, el = A.el, t = A.t, esc = A.esc;
  var hasData = V.hasData, mLabel = V.mLabel, chart = V.chart, axisStyle = V.axisStyle, tipStyle = V.tipStyle, compact = V.compact, toggleLegend = V.toggleLegend; // shared.js
  var SERIES = V.SERIES, balances = V.balances, balanceItems = V.balanceItems, balanceOption = V.balanceOption; // timeline.js

  /* With a limit on new deposits the trace has two more kinds: 'limit' (the plan found holds more deposits than allowed;
     it carries that plan) and 'cap' (is there a plan up to a month within the limit?). Steps with `limit` belong to the
     search within the limit, steps with `more` (the number of the round) to the search without a time limit.
     The order rule (solver/optimize.js, optimizeOrder) adds 'again' here, after the start: the first search's plan
     ordered deposits before their money was on the account; it was trimmed until it kept the rule, twice (stages.orderRepair:
     { used, cut, shift }, repOf): with the money taken off kept liquid ('cut') and moved into the same product a month
     later ('shift'); the search ran again with the rule from the better of the two, and the steps shown are those of
     that second search (res.stages.orderRule 'again', orderFirst, orderMonths). With
     overnight interest by the day the first probe asks about the starting month itself (`hint`): the model confirms
     what the simulator found; where it does not (res.hintMiss), the search looks below that month, and A.solveState
     keeps its plan only if the simulator finds it reaching the hint (else the note 'hint_beyond_model'). */
  var GROUP = { again: 'start', start: 'start', probe: 'find', wealthLP: 'build', tieLP: 'build', milp: 'build', widen: 'build', ask: 'build', back: 'build', tie: 'build', limit: 'build', cap: 'build', slack: 'check', verify: 'check' };
  var NO_PLAN = { again: 1, probe: 1, back: 1, slack: 1 }; // kinds that never carry a plan of their own
  var TARGET = { wealthLP: 1, tieLP: 1, milp: 1, widen: 1, back: 1, tie: 1 }; // kinds whose month is the month being planned for
  // on: the page is shown; i: current step; view: the result the steps were built from; menu: phone list view;
  // y: page scroll when entering; listY: page scroll when the phone list was opened; want: run id to open after;
  // mode: 'search' | 'plan' for this step; off: hidden legend series; zoom: the reader's part of the time axis;
  // stacks: balances of every plan among the steps; keys: legend entries any step needs; kept: what reserve() measured for
  var S = { on: false, i: 0, view: null, steps: null, menu: false, y: 0, listY: 0, want: null, mode: null, off: {}, drawn: null, zoom: null, stacks: null, keys: null, kept: '', w: 0 };
  var R = A.replay = {};

  function narrow() { return window.matchMedia('(max-width: 720px)').matches; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function mon(T, long) { return T == null ? '–' : mLabel(S.view.P, T, long); }
  function months(n) { return n === 1 ? t('rp_mo1') : t('rp_moN', { n: A.n0(n) }); }
  function plural(key, n) { var p = t(key).split('|'); return A.n0(n) + ' ' + (n === 1 ? p[0] : (p[1] || p[0])); }
  // a text as HTML: the template is escaped, the values are inserted as given (escape them, or pass A.term(...))
  function h(key, vars) { var s = esc(t(key)); if (vars) for (var k in vars) s = s.split('{' + k + '}').join(vars[k]); return s; }
  var NF1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  function termFmt(v) { return v == null ? '–' : NF1.format(v) + '\u00a0' + t('months_short'); }
  var EVEN = 0.005; // a gap below half a cent is none
  // how far a plan stays below the best case: the difference of the two amounts as they are shown beside it, in whole euros,
  // so that the three add up; "< 1 €" where they read the same and are not
  function gapText(best, have) { var d = Math.round(best) - Math.round(have); return d >= 1 ? A.eur(d) : best - have >= EVEN ? '<\u00a01\u00a0€' : A.eur(0); }

  // ---------- the steps ----------
  function build(v) {
    var tr = v && v.res && v.res.trace;
    if (!tr || !Array.isArray(tr.steps)) return null;
    var P = v.P, H = P.H, sim0 = SIM.run(P, SIM.withPins(P, []));
    var list = [{ kind: 'start', T: sim0.Tstar, ok: null, plan: [], sim: sim0 }];
    var stg = v.res.stages || {};
    if (stg.orderRule === 'again') list.push({ kind: 'again', T: null, first: stg.orderFirst || null, months: Array.isArray(stg.orderMonths) ? stg.orderMonths : [], repair: repOf(stg.orderRepair) });
    tr.steps.forEach(function (s) { if (s && GROUP[s.kind] && s.kind !== 'start' && s.kind !== 'verify' && s.kind !== 'again') list.push(Object.assign({}, s)); });
    list.push({ kind: 'verify', T: v.sim.Tstar, ok: true, plan: v.res.placements || [], sim: v.sim, solves: [] });
    var known = {}, last = 0, target = null, lo = sim0.Tstar, hi = sim0.Tstar;
    list.forEach(function (s, i) {
      s.i = i; s.group = s.more ? 'more' : GROUP[s.kind]; s.T = num(s.T); s.from = num(s.from);
      // the hint check: no other probe asks about the month the path without new deposits reaches (optimize.js gallops from it)
      if (s.kind === 'probe' && s.T != null && s.T === sim0.Tstar && !list.slice(0, i).some(function (p) { return p.kind === 'probe'; })) s.hint = true;
      if (s.kind === 'probe' && !s.hint && list.slice(0, i).some(function (p) { return p.hint && p.ok === false; })) s.belowHint = true; // the search below a missed hint
      if (s.kind === 'limit') Object.keys(known).forEach(function (k) { if (known[k] === 'yes' && +k > sim0.Tstar) delete known[k]; }); // from here on a month counts as reachable only within the limit
      s.own = !NO_PLAN[s.kind] && Array.isArray(s.plan);
      s.prev = last; // the latest step before this one with a plan of its own (the first step always has one)
      if (s.own) last = i;
      if (s.kind === 'ask' && s.ok === true && target != null && s.T != null && s.T > target) s.jump = true; // a month given up earlier is reachable after all
      if (TARGET[s.kind] && s.T != null) target = s.T;
      if (s.kind === 'ask' && s.T != null) target = s.T;
      // what is known about the months after this step: the latest verdict for each month asked about
      if (s.T != null) {
        if (s.kind === 'probe' && s.ok != null && !(s.hint && !s.ok)) known[s.T] = s.ok ? 'yes' : 'no'; // the start's month stays the start when the model misses it by cents
        if ((s.kind === 'milp' || s.kind === 'widen' || s.kind === 'ask') && s.ok === true) known[s.T] = 'yes';
        if (s.kind === 'ask' && s.ok === false) known[s.T] = 'no';
        if (s.kind === 'cap' && s.ok != null) known[s.T] = s.ok ? 'yes' : 'no';
        if (s.kind === 'milp' && s.climb && s.ok === false && s.status === 'infeasible') known[s.T] = 'no';
        if (s.kind === 'verify' && s.T >= 0) known[s.T] = 'yes';
      }
      if (s.kind === 'back' && s.from != null && !s.limit) known[s.from] = 'no';
      s.known = Object.assign({}, known);
      [s.T, s.from].forEach(function (m) { if (m != null) { lo = Math.min(lo, m); hi = Math.max(hi, m); } });
    });
    // the horizon strip: from just before the starting reach to just after the latest month asked about (at least six months)
    lo = Math.max(-1, lo - 1); hi = Math.min(H - 1, hi + 1);
    while (hi - lo < 5 && (lo > -1 || hi < H - 1)) { if (hi < H - 1) hi++; if (hi - lo < 5 && lo > -1) lo--; }
    S.lo = lo; S.hi = hi;
    var top = Math.max(hi - 1, sim0.Tstar, v.sim.Tstar);
    S.zoomEnd = top >= 0 && top < H - 13 ? top + 13 : H;
    return list;
  }
  /* stages.orderRepair (solver/optimize.js): { used: 'none' | 'no' | 'start:cut' | 'start:shift' | 'result:cut' |
     'result:shift', cut, shift: { T, n, wealth } or null }. The trimmed plan meant ('used', else the better of the two:
     months first, then wealth, the cut one on a tie), what became of it ('start', 'result', 'no'), and the other form. */
  function repOf(r) {
    if (!r || !(r.cut || r.shift)) return null;
    var u = String(r.used || '').split(':'), kind = u[1], c = r.cut, sh = r.shift;
    if (!kind) kind = c && (!sh || c.T > sh.T || (c.T === sh.T && !(sh.wealth > c.wealth + 0.005))) ? 'cut' : 'shift';
    var p = r[kind]; if (!p) return null;
    return { kind: kind, how: u[0], T: p.T, n: p.n, wealth: p.wealth, other: r[kind === 'cut' ? 'shift' : 'cut'] || null };
  }
  function simOf(s) {
    if (s.sim) return s.sim;
    var P = S.view.P, sim = SIM.run(P, SIM.withPins(P, s.plan)), t, ok = true;
    if (s.kind === 'wealthLP' || s.kind === 'tieLP') {
      /* Unrounded plans reach the buffer exactly in many months; with their amounts in cents the simulator then finds
         a few cents missing there. That is rounding, not a shortfall: below 1 € a month counts as covered. */
      sim.Tstar = -1; sim.firstShort = -1;
      for (t = 0; t < P.H; t++) {
        if (!sim.ok[t] && P.floor[t] - sim.avail[t] < 1) sim.ok[t] = true;
        if (!sim.ok[t] && ok) { ok = false; sim.firstShort = t; }
        if (ok) sim.Tstar = t;
      }
    }
    return (s.sim = sim);
  }
  function termOf(plan) { // amount-weighted average term, and the euro-months locked, of a list of placements
    var P = S.view.P, a = 0, w = 0, n = 0;
    (plan || []).forEach(function (p) { var pr = P.products[p.k]; if (!pr || !(p.amount > 0.5)) return; a += p.amount; w += p.amount * pr.term; n++; });
    return { n: n, mm: w, avg: a > 0 ? w / a : null };
  }
  function bound(s) { // the best case for this step's month: its own bound, else the latest wealthLP before it
    if (num(s.bound) != null) return s.bound;
    for (var i = s.i - 1; i >= 0; i--) { var p = S.steps[i]; if (p.kind === 'wealthLP' && p.T === s.T && num(p.obj) != null) return p.obj; }
    return null;
  }
  function seedOf(s) { for (var i = s.i - 1; i >= 0; i--) { var p = S.steps[i]; if ((p.kind === 'ask' || p.kind === 'widen') && p.ok === true) return i; } return null; }
  function horizon(known, T0) { // reachable through `reach`, not reachable from `notFrom` (null: nothing ruled out yet)
    var reach = T0, notFrom = null, ks = Object.keys(known);
    ks.forEach(function (k) { var m = +k; if (known[k] === 'yes' && m > reach) reach = m; });
    ks.forEach(function (k) { var m = +k; if (known[k] === 'no' && m > reach && (notFrom == null || m < notFrom)) notFrom = m; });
    return { reach: reach, notFrom: notFrom };
  }
  function markOf(s) { // the mark in the list: yes, no, or a neutral dash (a tie-break that changed nothing is no failure)
    if (s.kind === 'verify') return ['ok', t('rp_checked')];
    if (s.ok === true) return ['ok', t('rp_yes')];
    if (s.ok === false) return s.kind === 'tie' ? ['dash', t('rp_same')] : ['bad', s.kind === 'milp' && s.status === 'unknown' ? t('rp_notFound') : t('rp_no')];
    if (s.kind === 'ask') return ['dash', t('rp_noAnswer')];
    if (s.kind === 'cap') return ['dash', t('rp_notFound')];
    return null;
  }

  // ---------- question and answer ----------
  function qa(s) {
    var st = S.steps, P = S.view.P, H = P.H, T0 = st[0].T, m = esc(mon(s.T, true)), a = [], q = '', pill = null;
    var YES = { cls: 'ok', text: t('rp_yes') }, NO = { cls: 'bad', text: t('rp_no') }, eur = function (x) { return esc(A.eur(x)); }, some = function (x) { return esc(A.eurSome(x)); };
    var div = A.term('lprel', t('rp_w_div')), cap = P.trancheCap || {}, capN = String(cap.left);
    switch (s.kind) {
      case 'limit':
        q = t('rp_q_limit', { n: capN }); pill = NO;
        a.push(h('rp_a_limit', { k: esc(A.n0(s.n)), n: capN }));
        if (P.pins.length) a.push(h('rp_a_limitPins', { p: String(P.pins.length), N: String(cap.max), n: capN }));
        break;
      case 'cap':
        q = t('rp_q_cap', { m: mon(s.T, true), n: capN });
        if (s.ok === true) { pill = YES; a.push(h('rp_a_capYes', { k: esc(A.n0(termOf(s.plan).n)), m: m })); }
        else if (s.ok === false) { pill = NO; a.push(h('rp_a_capNo', { m: m, n: capN })); }
        else { pill = { cls: 'warn', text: t('rp_notFound') }; a.push(h('rp_a_capUnknown')); }
        if (st[s.i + 1] && st[s.i + 1].kind === 'cap') a.push(h('rp_a_next', { m: esc(mon(st[s.i + 1].T, true)) }));
        break;
      case 'start':
        q = t('rp_q_start');
        if (s.T < 0) a.push(h('rp_a_startNone', { m: esc(mon(0, true)) }));
        else if (s.T >= H - 1) a.push(h('rp_a_startAll', { m: m }));
        else a.push(h('rp_a_start', { m: m, sockel: A.term('sockel', t('rp_w_sockel')) }));
        break;
      case 'again':
        var f0 = s.first || {}, known0 = s.months.filter(function (x) { return typeof x === 'number'; }).map(function (x) { return esc(mon(x, true)); });
        q = t('rp_q_again');
        a.push(h(f0.T != null ? 'rp_a_again' : 'rp_a_againNoT', { m: esc(mon(f0.T, true)), n: esc(A.n0(f0.n || 0)) }));
        a.push(!known0.length ? h('rp_a_againMonth0') : known0.length > 4 ? h('rp_a_againMonthsN', { n: esc(A.n0(known0.length)), list: known0.slice(0, 3).join(', ') })
          : h('rp_a_againMonths', { list: known0.join(', ') }));
        // the first plan trimmed until it keeps the rule (model.js repairOrder), and what became of it (optimize.js)
        var rp = s.repair;
        if (!rp) a.push(h('rp_a_againNoRepair'));
        else {
          a.push(h(rp.kind === 'shift' ? 'rp_a_againShift' : 'rp_a_againCut', { m: esc(mon(rp.T, true)), n: esc(A.n0(rp.n || 0)) }));
          var ot = rp.kind === 'shift' && rp.other; // the money moved on was the better trimmed plan: what keeping it liquid gave
          if (ot) a.push(ot.T < rp.T ? h('rp_a_againCutShorter', { m: esc(mon(ot.T, true)) }) : h('rp_a_againCutPoorer', { m: esc(mon(ot.T, true)), n: esc(A.n0(ot.n || 0)) }));
          a.push(h(rp.how === 'result' ? 'rp_a_againResult' : rp.how === 'start' ? 'rp_a_againStart' : 'rp_a_againOwn'));
        }
        break;
      case 'probe':
        if (s.hint) { // the model checks the simulator's starting month first (overnight interest by the day)
          q = t('rp_q_hint', { m: mon(s.T, true) });
          if (s.ok) { pill = YES; a.push(h('rp_a_hintYes', { m: m })); if (st[s.i + 1] && st[s.i + 1].kind === 'probe') a.push(h('rp_a_next', { m: esc(mon(st[s.i + 1].T, true)) })); }
          else { // the search looks below the month; what stands in the end is decided by the simulator (A.solveState)
            pill = NO; a.push(h('rp_a_hintNo', { m: m }));
            a.push((S.view.res.notes || []).indexOf('hint_beyond_model') >= 0 ? h('rp_a_hintNoNone', { m: m }) : (S.view.sim.Tstar > s.T ? h('rp_a_hintNoKept', { m: m, r: esc(mon(S.view.sim.Tstar, true)) }) : h('rp_a_hintNoKeptAt', { m: m })));
          }
          break;
        }
        q = t('rp_q_probe', { m: mon(s.T, true) });
        if (s.ok) { pill = YES; a.push(h('rp_a_probeYes', { m: m, div: div })); } else { pill = NO; a.push(h('rp_a_probeNo', { m: m, div: div })); }
        var nx = st[s.i + 1];
        if (nx && nx.kind === 'probe') a.push(h('rp_a_next', { m: esc(mon(nx.T, true)) }));
        else if (s.belowHint) { // below a missed hint: the latest month the model confirmed
          var rb = -1; st.forEach(function (p) { if (p.belowHint && p.ok === true && p.T > rb) rb = p.T; });
          a.push(rb < 0 ? h('rp_a_foundNone') : h('rp_a_foundBelow', { m: esc(mon(rb, true)) }));
        }
        else { var r = horizon(s.known, T0).reach; a.push(r >= H - 1 ? h('rp_a_foundAll') : r < 0 ? h('rp_a_foundNone') : h('rp_a_found', { m: esc(mon(r, true)) })); }
        break;
      case 'wealthLP':
        q = t('rp_q_wealthLP', { m: mon(s.T, true) });
        a.push(num(s.obj) != null ? h('rp_a_wealthLP', { a: eur(s.obj), div: div }) : h('rp_a_wealthLPno'));
        break;
      case 'tieLP':
        q = t('rp_q_tieLP');
        a.push(s.own ? h('rp_a_tieLP') : h('rp_a_tieLPno'));
        break;
      case 'milp':
        q = s.more ? t(s.climb ? 'rp_q_moreMonth' : 'rp_q_more', { m: mon(s.T, true), r: String(s.more) }) : t(s.limit ? 'rp_q_milpLimit' : 'rp_q_milp', { m: mon(s.T, true), n: capN });
        if (s.ok) {
          pill = YES;
          var bd = bound(s), w = num(s.obj), g = bd != null && w != null ? Math.max(0, bd - w) : null, gap = g == null ? '' : esc(gapText(bd, w));
          if (w == null) w = 0;
          var tl = Array.isArray(s.trail) && s.trail.length;
          a.push(g == null ? h('rp_a_milpYesB', { a: eur(w) }) : g < EVEN ? h('rp_a_milpYes0', { a: eur(w) }) : h('rp_a_milpYes', { a: eur(w), g: gap }));
          if (s.status === 'optimal' && tl) a.push(h('rp_a_optimal'));
          else if (s.status === 'feasible' && g != null && g >= EVEN) a.push(h('rp_a_feasible', { g: gap }));
        } else {
          pill = s.status === 'unknown' ? { cls: 'warn', text: t('rp_notFound') } : NO;
          a.push(s.status === 'infeasible' ? (s.limit ? h('rp_a_capNo', { m: m, n: capN }) : h('rp_a_milpNo', { m: m, denom: A.term('denom', t('rp_w_denom')) })) : h('rp_a_milpUnknown', { m: m }));
        }
        break;
      case 'widen':
        q = t('rp_q_widen');
        if (s.ok) { pill = YES; a.push(h('rp_a_widenYes', { m: m })); }
        else { pill = NO; a.push((s.status === 'feasible' || s.status === 'optimal') && num(s.obj) != null && s.obj > 0.005 ? h('rp_a_widenShort', { m: m, a: some(s.obj) }) : h('rp_a_widenNo', { m: m })); }
        break;
      case 'ask':
        q = t('rp_q_ask', { m: mon(s.T, true) });
        if (s.ok === true) { pill = YES; a.push(s.jump ? h('rp_a_askBack', { m: m }) : h('rp_a_askYes')); }
        else if (s.ok === false) { pill = NO; a.push(h('rp_a_askNo', { m: m })); }
        else { pill = { cls: 'warn', text: t('rp_noAnswer') }; a.push(h('rp_a_askNull')); }
        break;
      case 'back':
        q = t(s.limit ? 'rp_q_backLimit' : 'rp_q_back', { m: mon(s.T, true), m2: mon(s.from, true) });
        var pv = st[s.i - 1];
        a.push(s.limit ? h('rp_a_backLimit', { n: capN }) : h(pv && (pv.kind === 'milp' || pv.kind === 'widen' || pv.kind === 'ask') ? 'rp_a_backWhy' : 'rp_a_backWhy0', { m2: esc(mon(s.from, true)) }));
        a.push(s.T > T0 ? h('rp_a_back') : s.T >= 0 ? h('rp_a_backStart', { m: m }) : h('rp_a_backNone'));
        break;
      case 'tie':
        q = t('rp_q_tie');
        if (s.ok && s.own) {
          pill = YES;
          var b0 = termOf(st[s.prev].plan), b1 = termOf(s.plan);
          a.push(b0.avg != null && b1.avg != null && b1.avg < b0.avg - 0.05 ? h('rp_a_tieYes') : b1.mm < b0.mm - 0.5 ? h('rp_a_tieYesSum') : h('rp_a_tieYesEq'));
        } else { pill = { cls: 'neutral', text: t('rp_same') }; a.push(h('rp_a_tieNo')); }
        break;
      case 'slack':
        q = t('rp_q_slack', { m: mon(s.T, true) });
        var lp = num(s.slackLP) != null ? s.slackLP : num(s.obj), real = num(s.obj) != null ? s.obj : lp;
        if (lp == null) a.push(h('rp_a_wealthLPno'));
        else if (lp > 0.005) { a.push(h('rp_a_slack', { a: some(lp), m: m, div: div })); if (real > lp + 0.5) a.push(h('rp_a_slackReal', { b: some(real) })); }
        else a.push(real > 0.005 ? h('rp_a_slack0Real', { b: some(real) }) : h('rp_a_slack0'));
        break;
      case 'verify':
        q = t('rp_q_verify'); pill = { cls: 'ok', text: t('rp_checked') };
        a.push(s.T < 0 ? h('rp_a_verifyNone') : s.T >= H - 1 ? h('rp_a_verifyAll', { m: m }) : h('rp_a_verify', { m: m }));
        if (S.view.sim.ordCash && S.view.sim.place.some(function (x) { return x > 0; })) a.push(h((S.view.warnings || []).length ? 'rp_a_verifyOrderPins' : 'rp_a_verifyOrder')); // the order rule (sim.js verify)
        if ((S.view.res.notes || []).indexOf('hint_beyond_model') >= 0) a.push(h('rp_a_verifyHint'));
        var ag = S.steps.filter(function (p) { return p.kind === 'again'; })[0];
        if (ag && (S.view.res.notes || []).indexOf('order_repair') >= 0) a.push(h('rp_a_verifyRepair', { n: String(ag.i + 1) })); // the trimmed first plan stands
        break;
    }
    return { q: q, a: a.join(' '), pill: pill };
  }
  // what the search went through, for the card below the chart: longer than an answer, and not needed to follow the steps
  function story(s) {
    if (s.kind === 'wealthLP' && num(s.obj) != null) return h('rp_h_wealth');
    if (s.kind !== 'milp' || !s.ok) return '';
    var a = [], bd = bound(s), tl = Array.isArray(s.trail) && s.trail.length ? s.trail : null, sd = s.seeded ? seedOf(s) : null;
    if (tl) {
      var lt = tl[tl.length - 1], N = num(s.nodes) != null ? Math.max(s.nodes, lt.n) : lt.n;
      if (lt.n === 0) a.push(N > 0 ? h('rp_a_trail0', { N: esc(A.n0(N)) }) : h('rp_a_trailRoot'));
      else a.push(h(tl.length === 1 ? 'rp_a_trail1' : 'rp_a_trailN', { n: esc(A.n0(tl.length)), k: esc(A.n0(lt.n)), N: esc(A.n0(N)) }));
    }
    if (sd != null) a.push(h(tl ? 'rp_a_seeded' : 'rp_a_seededKept', { n: String(sd + 1) }));
    if (s.status === 'feasible' && tl) a.push(h('rp_a_budget'));
    if (s.limit && bd != null && num(s.obj) != null && bd - s.obj >= EVEN) a.push(h('rp_a_milpLimit'));
    return a.join(' ');
  }

  // ---------- rendering ----------
  function renderMenu() {
    var ol = $('rpSteps'), grp = null; ol.innerHTML = '';
    S.steps.forEach(function (s, i) {
      if (s.group !== grp) { grp = s.group; ol.appendChild(el('li', { class: 'group-l', text: t('rp_g_' + grp) })); }
      var mk = markOf(s);
      ol.appendChild(el('li', null, el('button', { type: 'button', class: 'step', id: 'rpStep' + i, 'aria-current': i === S.i ? 'step' : null, onclick: function () { go(i); } },
        el('span', { class: 'no', text: String(i + 1) }), el('span', { class: 'tt', text: t(s.hint ? 'rp_l_hint' : 'rp_l_' + s.kind) }),
        el('span', { class: 'meta' }, el('span', { text: s.T == null ? '' : mon(s.T) }),
          mk ? el('span', { class: 'mark ' + mk[0], title: mk[1] }, el('span', { class: 'sr', text: mk[1] })) : el('span', { class: 'mark' })), // without a mark: its place, so the months line up
        el('span', { class: 'chev', 'aria-hidden': 'true' }))));
    });
  }
  function menuToCurrent() { // keeps the current row visible inside the menu's own scroll area
    var menu = $('rpMenu'), cur = $('rpStep' + S.i); if (!cur || menu.scrollHeight <= menu.clientHeight) return;
    var mr = menu.getBoundingClientRect(), cr = cur.getBoundingClientRect();
    if (cr.top < mr.top + 8) menu.scrollTop -= mr.top + 8 - cr.top; else if (cr.bottom > mr.bottom - 8) menu.scrollTop += cr.bottom - mr.bottom + 8;
  }
  function renderQ(box, s) {
    var x = qa(s); box.innerHTML = '';
    box.appendChild(el('div', { class: 'head' }, el('h2', { text: x.q }), el('p', { class: 'sub', text: t('rp_pos', { n: s.i + 1, N: S.steps.length }) })));
    box.appendChild(el('p', { class: 'rp-answer' }, x.pill ? el('span', { class: 'pill ' + x.pill.cls, text: x.pill.text }) : null, el('span', { html: x.a })));
  }
  function reachText(s) { // what the strip shows, in one sentence; .rp-open is left to the strip on a phone
    var H = S.view.P.H, hz = horizon(s.known, S.steps[0].T), gap = hz.notFrom != null ? hz.notFrom - hz.reach - 1 : 0, p = el('p', { class: 'sub' });
    p.textContent = hz.notFrom != null ? (hz.reach >= 0 ? t('rp_z_both', { a: mon(hz.reach), b: mon(hz.notFrom) }) : t('rp_z_noOnly', { b: mon(hz.notFrom) }))
      : hz.reach >= H - 1 ? t('rp_z_all') : hz.reach < 0 ? t('rp_z_noneYet') : t('rp_z_yesOnly', { a: mon(hz.reach) });
    if (gap > 0) p.appendChild(el('span', { class: 'rp-open', text: ' ' + (gap === 1 ? t('rp_z_open1', { c: mon(hz.reach + 1) }) : t('rp_z_openN', { n: A.n0(gap) })) }));
    return p;
  }
  function hzHead(s) { return el('div', { class: 'head' }, el('h2', { text: t('rp_z_label', { n: s.i + 1 }) }), reachText(s)); }
  function renderStrip(box, s) {
    var P = S.view.P, H = P.H, T0 = S.steps[0].T, lo = S.lo, hi = S.hi, n = hi - lo + 1, hz = horizon(s.known, T0);
    var at = function (m) { return ((m - lo + 0.5) / n * 100).toFixed(3) + '%'; };
    box.innerHTML = '';
    var leg = el('div', { class: 'legend' });
    [['start', 'rp_z_start'], ['yes', 'rp_z_yes'], ['no', 'rp_z_no'], ['open', 'rp_z_open'], ['cur', 'rp_z_cur']].forEach(function (k) {
      leg.appendChild(el('span', null, el('i', { class: 'key rp-mk ' + k[0], 'aria-hidden': 'true' }), t(k[1])));
    });
    var track = el('div', { class: 'rp-hz-track', 'aria-hidden': 'true' });
    var o0 = Math.max(lo, hz.reach + 1), o1 = Math.min(hi, (hz.notFrom != null ? hz.notFrom : hi + 1) - 1);
    if (o1 >= o0) track.appendChild(el('span', { class: 'rp-mk open', style: 'left:' + ((o0 - lo) / n * 100).toFixed(3) + '%;width:' + ((o1 - o0 + 1) / n * 100).toFixed(3) + '%' }));
    if (s.T != null && s.T >= lo && s.T <= hi) track.appendChild(el('span', { class: 'rp-mk cur', style: 'left:' + at(s.T) + ';--w:' + (100 / n).toFixed(3) + '%' }));
    if (T0 >= lo && T0 <= hi) track.appendChild(el('span', { class: 'rp-mk start', style: 'left:' + at(T0) }));
    Object.keys(s.known).forEach(function (k) { var m = +k; if (m >= lo && m <= hi) track.appendChild(el('span', { class: 'rp-mk ' + s.known[k], style: 'left:' + at(m) })); });
    // month axis: labels as dense as the width allows, on calendar steps (every month, 2, 3, 6 months, years)
    var ax = el('div', { class: 'rp-hz-ax', 'aria-hidden': 'true' }), wpx = Math.max(0, box.clientWidth - 48), maxL = Math.max(2, Math.floor(wpx / 80));
    var tickAt = function (m, k) { if (m < 0) return k === 1; var ym = P.months[m]; return k < 12 ? (ym.m - 1) % k === 0 : ym.m === 1 && ym.y % (k / 12) === 0; };
    var STEPS = [1, 2, 3, 6, 12, 24, 60, 120], stp = 120, j, m;
    for (j = 0; j < STEPS.length; j++) { var c = 0; for (m = lo; m <= hi; m++) if (tickAt(m, STEPS[j])) c++; if (c <= maxL) { stp = STEPS[j]; break; } }
    for (m = lo; m <= hi; m++) {
      if (n <= 72) ax.appendChild(el('i', { style: 'left:' + at(m) }));
      if (tickAt(m, stp)) ax.appendChild(el('span', { style: 'left:' + at(m), text: m < 0 ? t('start') : stp >= 12 ? String(P.months[m].y) : A.monthLabel(P.months[m]) }));
    }
    box.appendChild(hzHead(s));
    box.appendChild(leg);
    box.appendChild(el('div', null, track, ax));
  }
  function canSearch(s) { return s.kind === 'milp' && s.ok === true && Array.isArray(s.trail) && s.trail.length >= 3 && num(s.obj) != null; }
  function searchMode(s) { return canSearch(s) && S.mode !== 'plan'; }
  function renderVisual(s) {
    var ok = canSearch(s), search = searchMode(s), x = visHead(s, search);
    $('rpVis').classList.toggle('two', ok); // two views to choose from: their names stand where the title stands on a narrow page
    $('rpSegSearch').setAttribute('aria-pressed', search ? 'true' : 'false'); $('rpSegPlan').setAttribute('aria-pressed', search ? 'false' : 'true');
    $('rpVisTitle').textContent = x[0]; $('rpCap').textContent = x[1];
    if (search) drawSearch(s); else drawPlan(s);
    renderFigs($('rpFigs'), s);
  }
  var TITLE = { start: 'rp_v_start', again: 'rp_v_start', probe: 'rp_v_start', widen: 'rp_v_found', ask: 'rp_v_found', cap: 'rp_v_found', verify: 'rp_v_final' };
  var CAPTION = { start: 'rp_v_startCap', again: 'rp_v_probe', probe: 'rp_v_probe', wealthLP: 'rp_v_lpCap', tieLP: 'rp_v_lpCap', milp: 'rp_v_planCap', tie: 'rp_v_planCap', widen: 'rp_v_foundCap', ask: 'rp_v_foundCap', cap: 'rp_v_foundCap', limit: 'rp_v_freeCap', verify: 'rp_v_finalCap' };
  function faded(s) { return !s.own && s.kind !== 'probe' && s.kind !== 'again'; } // no plan of its own: the last one, pale
  function visHead(s, search) { // the chart's title and the line about it, in every step
    if (search) return [t('rp_v_search'), t('rp_v_searchCap')];
    if (faded(s)) return [t('rp_v_last'), t('rp_v_faded', { n: s.prev + 1 })];
    return [t(TITLE[s.kind] || 'rp_v_plan'), t(CAPTION[s.kind])];
  }
  /* The balances of every plan among the steps (a step without one shows another step's), and the legend entries any of
     them needs: the value axis and the legend are those of the whole plan, so neither changes from step to step. */
  function survey() {
    var P = S.view.P, any = {}; S.stacks = [];
    S.steps.forEach(function (s) {
      if (!s.own) return;
      var sim = simOf(s), rows = balances(P, sim, {}, 'chartReplay').series; s.has = { floor: true, short: sim.firstShort >= 0 };
      S.stacks.push(SERIES.map(function (d, k) { s.has[d[0]] = rows[k].data.some(function (x) { return x > 0; }); return rows[k].data; }));
      Object.keys(s.has).forEach(function (k) { if (s.has[k]) any[k] = true; });
    });
    S.keys = any;
  }
  function entries() { return balanceItems().filter(function (it) { return S.keys[it.key]; }); }
  // a value axis between round numbers: { min, max, interval, label(v) }
  function axisFor(lo, hi) {
    var step = V.niceStep(Math.max(0.01, (hi - lo) / 6)), a = Math.floor(lo / step + 1e-9) * step, b = Math.max(a + step, Math.ceil(hi / step - 1e-9) * step);
    var short = step % 1000 === 0 || (step % 1 === 0 && b < 10000), whole = step % 1 === 0;
    return { min: a, max: b, interval: step, label: function (v) { return short ? compact(v) : whole ? A.n0(v) : A.n2(v); } };
  }
  function planAxis(from, to) { // over the months from … to, for all steps and the series that are switched on
    var P = S.view.P, hi = 0, lo = 0;
    S.stacks.forEach(function (st) {
      for (var i = from; i <= to; i++) { var sum = 0; for (var k = 0; k < st.length; k++) if (!S.off[SERIES[k][0]]) sum += st[k][i] || 0; if (sum > hi) hi = sum; if (sum < lo) lo = sum; }
    });
    if (!S.off.floor) for (var i = Math.max(1, from); i <= to; i++) hi = Math.max(hi, P.floor[i - 1] || 0);
    return axisFor(lo, hi || 1);
  }
  function searchAxis(s) { var bd = bound(s), v = s.trail.map(function (p) { return p.v; }).concat(bd == null ? [] : [bd]); return axisFor(Math.min.apply(null, v), Math.max.apply(null, v)); }
  var pen = null;
  function textWidth(x) { if (!pen) pen = document.createElement('canvas').getContext('2d'); pen.font = A.css('--fs-xs') + ' ' + A.css('--font'); return pen.measureText(x).width; }
  function widest(ax) { var w = 0; for (var v = ax.min; v <= ax.max + ax.interval / 2; v += ax.interval) w = Math.max(w, textWidth(ax.label(v))); return w; }
  /* The plot: the same rectangle for the balances and for the search. Left, room for the widest value of any axis; above, the
     name of a mark; at the right, half of the last month's name; below, the axis' names and the slider. */
  function plot(ax) {
    var w = widest(ax); if (S.full == null) { S.full = widest(planAxis(0, S.view.P.H)); S.steps.forEach(function (s) { if (canSearch(s)) S.full = Math.max(S.full, widest(searchAxis(s))); }); }
    return { left: Math.ceil(Math.max(w, S.full)) + V.px('--sp-3'), right: 28, top: 28, bottom: 68, containLabel: false };
  }
  function yAxis(ax) { var st = axisStyle(); return Object.assign({ type: 'value', min: ax.min, max: ax.max, interval: ax.interval }, st, { axisLine: { show: false }, axisLabel: Object.assign({}, st.axisLabel, { formatter: ax.label }) }); }
  function keepZoom() { // the reader's zoom, kept over all steps, also over one that shows the search
    var ch = V.charts.chartReplay; if (!ch || S.drawn !== 'plan') return;
    try { var z = ch.getOption().dataZoom[0]; if (z && z.start != null) S.zoom = { start: z.start, end: z.end, from: z.startValue, to: z.endValue }; } catch (e) { /* default zoom */ }
  }
  function canvas() { // the chart at its present width: it may have been hidden while the window changed, and the years to name depend on the width
    var ch = chart('chartReplay'); if (ch && ch.getWidth() !== $('chartReplay').clientWidth) ch.resize();
    return ch;
  }
  function drawPlan(s) {
    var P = S.view.P, H = P.H, st = S.steps, T0 = st[0].T, pale = faded(s), src = s.kind === 'probe' || s.kind === 'again' ? st[0] : pale ? st[s.prev] : s;
    $('rpVis').classList.toggle('faded', pale);
    $('chartReplay').setAttribute('aria-label', t('chartTitle'));
    var sim = simOf(src), b = balances(P, sim, S.off, 'chartReplay'), shortName = t('shortfall'), ask = s.kind === 'probe' && s.T != null;
    // every step has the same legend; what this step's chart does not hold keeps its place, pale
    var items = entries(), legendOpt = toggleLegend($('rpLegend'), 'chartReplay', items, S.off), lg = $('rpLegend').querySelectorAll('.lg');
    items.forEach(function (it, i) { lg[i].disabled = !src.has[it.key] || (it.key === 'short' && ask); });
    var ch = canvas(); if (!ch) return;
    if (pale) b.look.opacity = 0.3;
    // the month a step asks about: a line drawn like the shortfall's (V.markShort), its answer above it, the months tinted
    var mark = function (name, x, ink, text, area) {
      return { name: name, type: 'line', symbol: 'none', data: b.none, silent: true, z: 6, markArea: area,
        markLine: { silent: true, symbol: 'none', lineStyle: { color: ink, width: 1.5, type: 'solid' }, data: [{ xAxis: x }],
          label: { formatter: text, position: 'end', distance: 6, color: ink, fontFamily: A.css('--font'), fontWeight: 600, fontSize: V.px('--fs-xs') } } };
    };
    b.series.forEach(function (se) { if (se.name === shortName && se.markArea) { se.markArea.label.show = false; if (ask) se.markArea.data = []; } });
    if (ask) { // the path without new deposits, the months asked about tinted in a neutral tone: the critical one is the shortfall's
      var good = s.ok === true;
      b.series.push(mark('__probe', s.T + 1, A.css(good ? '--good' : '--c-crit'), t(good ? 'rp_t_yes' : 'rp_t_no', { m: mon(s.T) }),
        { silent: true, itemStyle: { color: A.css('--fill'), opacity: 1 }, data: [[{ xAxis: Math.max(0, T0 + 1) }, { xAxis: s.T + 1 }]] }));
    } else V.markShort(b.series, P, sim, S.zoomEnd);
    var opt = balanceOption(b, legendOpt(), S.zoomEnd), z = S.zoom, ax = planAxis(z ? z.from : 0, z ? z.to : Math.min(H, S.zoomEnd));
    if (z) opt.dataZoom.forEach(function (d) { delete d.startValue; delete d.endValue; d.start = z.start; d.end = z.end; });
    opt.yAxis = yAxis(ax); opt.grid = plot(ax);
    V.yearAxis(ch, P, opt, S.zoomEnd);
    var years = ch.lpZoom; ch.lpZoom = function () { // after a zoom and after a series was switched: the months' names, the value axis, the mark's name
      if (S.drawn !== 'plan') return;
      years(); keepZoom();
      var now = S.zoom ? planAxis(S.zoom.from, S.zoom.to) : ax;
      if (now.max !== ax.max || now.min !== ax.min) { ax = now; ch.setOption({ yAxis: yAxis(ax), grid: plot(ax) }); }
      V.fitMark(ch, b.series, ask ? '__probe' : shortName);
    };
    S.drawn = 'plan'; ch.setOption(opt, true); ch.lpZoom(); // the kept zoom decides between years and months, and on which side of its line the mark's name stands
  }
  function searchLegend(box, s) {
    var key = function (cls, color, name) { box.appendChild(el('span', null, el('i', { class: 'key ln' + cls, style: 'border-top-color:' + color }), name)); };
    box.innerHTML = ''; key('', A.css('--c-opt'), t('rp_s_best')); if (bound(s) != null) key(' dash', A.css('--ink'), t('rp_s_bound'));
  }
  function drawSearch(s) { // wealth of the best plan so far over the search nodes, against the best case
    var tl = s.trail, bd = bound(s), lt = tl[tl.length - 1], N = Math.max(1, num(s.nodes) || 0, lt.n), c = A.css('--c-opt'), ink = A.css('--ink'), ax = axisStyle(), surface = A.css('--surface'), val = searchAxis(s);
    keepZoom();
    $('rpVis').classList.remove('faded');
    $('chartReplay').setAttribute('aria-label', t('rp_v_search'));
    searchLegend($('rpLegend'), s);
    var ch = canvas(); if (!ch) return;
    var data = tl.map(function (p) { return { value: [Math.max(1, p.n), p.v] }; });
    if (N > data[data.length - 1].value[0]) data.push({ value: [N, lt.v], symbol: 'none' });
    var series = [{ name: t('rp_s_best'), type: 'line', step: 'end', data: data, symbol: 'circle', symbolSize: 7, showSymbol: true, z: 4,
      lineStyle: { width: 2, color: c }, itemStyle: { color: c, borderColor: surface, borderWidth: 1.5 }, emphasis: { scale: 1.4 } }];
    if (bd != null) {
      var gap = Math.max(0, bd - lt.v);
      series.push({ name: t('rp_s_bound'), type: 'line', data: [[1, bd], [N, bd]], symbol: 'none', silent: true, z: 3, lineStyle: { opacity: 0 }, tooltip: { show: false },
        markArea: gap >= EVEN ? { silent: true, itemStyle: { color: c, opacity: 0.08 }, data: [[{ yAxis: lt.v }, { yAxis: bd }]] } : undefined,
        markLine: { silent: true, symbol: 'none', lineStyle: { color: ink, width: 1.5, type: 'dashed' }, label: { position: 'insideEndTop', color: A.css('--ink-2'), fontFamily: A.css('--font'), fontSize: V.px('--fs-xs'), fontWeight: 600, formatter: gap >= EVEN ? t('rp_s_gap', { g: gapText(bd, lt.v) }) : t('rp_s_atBound') }, data: [{ yAxis: bd }] } });
    }
    ch.setOption({
      animation: false, grid: plot(val),
      xAxis: Object.assign({ type: 'log', logBase: 10, min: 1, max: N, name: t('rp_s_axis'), nameLocation: 'middle', nameGap: 28, nameTextStyle: { color: A.css('--muted'), fontFamily: A.css('--font'), fontSize: V.px('--fs-xs') } }, ax,
        { splitLine: { show: false }, axisLabel: Object.assign({}, ax.axisLabel, { formatter: function (x) { return A.n0(x); } }) }),
      yAxis: yAxis(val),
      tooltip: Object.assign({ trigger: 'item', formatter: function (p) { var i = p.dataIndex; if (p.seriesIndex !== 0 || i >= tl.length) return ''; return esc(t('rp_s_tip', { n: A.n0(tl[i].n), v: A.eur(tl[i].v) })); } }, tipStyle()),
      series: series
    }, true);
    S.drawn = 'search';
  }
  function renderFigs(box, s) {
    var st = S.steps, v = S.view, P = v.P, H = P.H, T0 = st[0].T, f = [], E = A.eur, L = function (k, vars) { return esc(t(k, vars)); };
    var arrow = function (a, b) { return a === b ? b : a + ' → ' + b; }, bd, b0, b1;
    switch (s.kind) {
      case 'start':
        f.push([L('rp_f_reach'), s.T < 0 ? t('k_none') : (s.T >= H - 1 ? '≥ ' : '') + mon(s.T)]);
        if (s.sim.firstShort >= 0) { f.push([L('rp_f_first'), mon(s.sim.firstShort)]); f.push([L('rp_f_short'), A.eurSome(s.sim.shortfall)]); }
        break;
      case 'again':
        if (s.first && s.first.T != null) { f.push([L('rp_f_firstT'), s.first.T < 0 ? t('k_none') : mon(s.first.T)]); f.push([L('rp_f_firstN'), A.n0(s.first.n || 0)]); }
        if (s.months.length) f.push([L('rp_f_early'), A.n0(s.months.length)]);
        if (s.repair && s.repair.T != null) { f.push([L('rp_f_repT'), s.repair.T < 0 ? t('k_none') : mon(s.repair.T)]); f.push([L('rp_f_repN'), A.n0(s.repair.n || 0)]); }
        break;
      case 'probe':
        f.push([L('rp_f_asked'), mon(s.T)]);
        if (s.T != null && s.T > T0) f.push([L('rp_f_beyond'), '+' + months(s.T - T0)]);
        break;
      case 'wealthLP':
        if (num(s.obj) != null) f.push([A.term('lprel', t('rp_f_best')), E(s.obj)]);
        if (s.own) { b1 = termOf(s.plan); f.push([L('rp_f_tr'), A.n0(b1.n)]); f.push([L('rp_f_term'), termFmt(b1.avg)]); }
        break;
      case 'tieLP':
        bd = bound(s); if (bd != null) f.push([A.term('lprel', t('rp_f_best')), E(bd)]);
        if (s.own) { b0 = termOf(st[s.prev].plan); b1 = termOf(s.plan); f.push([L('rp_f_term'), arrow(termFmt(b0.avg), termFmt(b1.avg))]); f.push([L('rp_f_tr'), arrow(A.n0(b0.n), A.n0(b1.n))]); }
        break;
      case 'milp':
        bd = bound(s);
        if (s.ok && num(s.obj) != null) {
          f.push([L('rp_f_wealth'), E(s.obj)]);
          if (bd != null) { var g = Math.max(0, bd - s.obj); f.push([A.term('lprel', t('rp_f_best')), E(bd)]); f.push([L('rp_f_gap'), gapText(bd, s.obj), bd > 0 ? A.pct(100 * g / bd) : null]); }
        } else if (bd != null) f.push([A.term('lprel', t('rp_f_best')), E(bd)]);
        if (s.own) f.push([L('rp_f_tr'), A.n0(termOf(s.plan).n)]);
        break; // the search nodes and the plans found on the way are below, under the hood
      case 'widen':
        if (!s.ok && num(s.obj) != null && s.obj > 0.005) f.push([L('rp_f_short2', { m: mon(s.T) }), A.eurSome(s.obj)]);
        if (s.own) f.push([L('rp_f_tr'), A.n0(termOf(s.plan).n)]);
        if (num(s.nodes) != null) f.push([L('rp_f_nodes'), A.n0(s.nodes)]);
        break;
      case 'ask':
        if (s.own) f.push([L('rp_f_tr'), A.n0(termOf(s.plan).n)]);
        break;
      case 'limit':
        f.push([L('rp_f_tr'), A.n0(num(s.n) != null ? s.n : termOf(s.plan).n)]); f.push([A.term('maxdep', t('rp_f_allowed')), A.n0((P.trancheCap || {}).left || 0)]);
        break;
      case 'cap':
        f.push([L('rp_f_asked'), mon(s.T)]);
        if (s.own) f.push([L('rp_f_tr'), A.n0(termOf(s.plan).n)]);
        f.push([A.term('maxdep', t('rp_f_allowed')), A.n0((P.trancheCap || {}).left || 0)]);
        if (num(s.nodes) != null) f.push([L('rp_f_nodes'), A.n0(s.nodes)]);
        break;
      case 'back':
        f.push([L('rp_f_given'), mon(s.from)]); f.push([L('rp_f_target'), s.T > T0 ? mon(s.T) : mon(s.T) + ' (' + t('rp_g_start') + ')']);
        break;
      case 'tie':
        b0 = termOf(st[s.prev].plan); b1 = s.own ? termOf(s.plan) : b0;
        f.push([L('rp_f_term'), arrow(termFmt(b0.avg), termFmt(b1.avg))]); f.push([L('rp_f_tr'), arrow(A.n0(b0.n), A.n0(b1.n))]);
        if (num(s.nodes) != null) f.push([L('rp_f_nodes'), A.n0(s.nodes)]);
        break;
      case 'slack':
        var lp = num(s.slackLP) != null ? s.slackLP : num(s.obj);
        if (lp != null) f.push([A.term('slack', t('rp_f_slackLP')), A.eurSome(lp), t('rp_f_slackSub')]);
        if (num(s.obj) != null && lp != null && s.obj > lp + 0.5) f.push([L('rp_f_slackReal'), A.eurSome(s.obj)]);
        break;
      case 'verify':
        f.push([L('rp_f_reach'), s.T < 0 ? t('k_none') : (s.T >= H - 1 ? '≥ ' : '') + mon(s.T)]);
        if (num(v.res.wealth) != null) f.push([L('rp_f_wealth'), E(v.res.wealth)]);
        f.push([L('rp_f_newDep'), A.n0(termOf(v.res.placements).n)]);
        f.push([A.term('tstar', V.interestLabel(s.T, H)), E(s.sim.interestToT)]);
        break;
    }
    box.innerHTML = '';
    f.forEach(function (x) { box.appendChild(el('div', { class: 'fig sm' }, el('span', { class: 'lab', html: x[0] }), el('span', { class: 'val', text: x[1] }), x[2] ? el('span', { class: 'sub', text: x[2] }) : null)); });
  }
  function solverName(n) { return /^Eingebettet/.test(n || '') ? t('rp_emb') : (n || '–'); }
  function statusWord(kind, sk, st) {
    if (st === 'optimal') return t(kind === 'probe' ? 'rp_s_optimalP' : 'rp_s_optimal');
    if (st === 'feasible') return t(sk === 'ask' ? 'rp_s_feasibleA' : 'rp_s_feasible');
    if (st === 'infeasible') return t('rp_s_infeasible');
    if (st === 'unknown' || st == null) return t('rp_s_unknown');
    return String(st);
  }
  function mixText(mix, pre) { // "189 monthly balances, 16 tax years" from { b: 189, x: 16 }; zero counts are left out
    var out = [], other = 0, order = pre === 'r' ? 'boxdmkwc' : 'unyqzev'; // d, e, v: the order-date rule (model.js)
    Object.keys(mix || {}).forEach(function (k) { if (order.indexOf(k) < 0) other += +mix[k] || 0; });
    order.split('').forEach(function (k) { if (+(mix || {})[k] > 0) out.push(plural('rp_' + pre + '_' + k, +mix[k])); });
    if (other > 0) out.push(plural('rp_' + pre + '_other', other));
    return out.join(', ');
  }
  function renderHood(s) {
    var box = $('rpHood'), sv = Array.isArray(s.solves) ? s.solves.filter(Boolean) : [], more = story(s);
    box.innerHTML = ''; box.classList.remove('hide');
    box.appendChild(el('div', { class: 'head' }, el('h2', { text: t('rp_h_title') }), el('p', { class: 'sub', text: sv.length ? t('rp_h_explain') : s.kind === 'back' ? t('rp_h_back') : t('rp_h_sim') })));
    if (s.kind === 'start' || s.kind === 'verify') return;
    if (more) box.appendChild(el('p', { class: 'rp-answer', html: more }));
    if (!sv.length) { box.classList.toggle('hide', s.kind !== 'back'); return; }
    // one block per kind of call (LP, search, yes/no question); repeated calls of one kind (bank caps added on demand) show the last
    var groups = [];
    sv.forEach(function (c) { var g = groups[groups.length - 1]; if (g && g.kind === c.kind && g.solver === c.solver) { g.n++; g.last = c; } else groups.push({ kind: c.kind, solver: c.solver, n: 1, last: c }); });
    groups.forEach(function (g) {
      var c = g.last, dl = el('dl', { class: 'kvs rp-facts' }), row = function (k, v) { dl.appendChild(el('div', { class: 'kv' }, el('dt', { class: 'k', text: k }), el('dd', { class: 'v', text: v }))); };
      if (groups.length > 1) box.appendChild(el('h3', { text: t('rp_k_' + c.kind) || c.kind }));
      row(t('rp_h_solver'), solverName(c.solver) + (groups.length > 1 ? '' : ', ' + t('rp_k_' + c.kind)));
      if (num(c.rows) != null && num(c.cols) != null) row(t('rp_h_sizeL'), t('rp_h_sizeV', { r: A.n0(c.rows), c: A.n0(c.cols) }));
      var mr = mixText(c.mixR, 'r'), mc = mixText(c.mixC, 'c');
      if (mr) row(t('rp_h_rows'), mr);
      if (mc) row(t('rp_h_cols'), mc);
      if (c.kind !== 'ask') row(t('rp_h_pivots'), num(c.pivots) != null ? A.n0(c.pivots) : t(/highs/i.test(c.solver || '') ? 'rp_h_noPivots' : 'rp_h_noPivots2'));
      if (num(c.card) != null) row(t('rp_h_card'), t('rp_h_cardV', { n: A.n0(c.card) }));
      if (num(c.nodes) != null) row(t('rp_h_nodes'), A.n0(c.nodes));
      row(t('rp_h_status'), statusWord(s.kind, c.kind, c.status));
      if (g.n > 1) row(t('rp_h_calls'), t(s.limit && s.kind === 'milp' ? 'rp_h_callsLimit' : 'rp_h_callsSub', { n: A.n0(g.n) }));
      box.appendChild(dl);
    });
    // the rows and columns of the order-date rule (model.js d<t>, de, dm, dz; e<t>, v<t>), in one sentence
    if (sv.some(function (c) { return (c.mixR && c.mixR.d) || (c.mixC && (c.mixC.e || c.mixC.v)); })) box.appendChild(el('p', { class: 'rp-expl', text: t('rp_h_order') }));
  }
  function renderFoot() {
    var n = S.steps ? S.steps.length : 0, last = !n || S.i >= n - 1;
    $('rpBack').disabled = !n || S.i === 0;
    $('rpNext').textContent = last ? t('rp_finish') : t('w_next');
  }
  function lead() { var pid = A.state.presetId; return t('rp_lead', { p: LP.presetIds.indexOf(pid) >= 0 ? t('p_' + pid) : t('p_custom'), s: t('sc_' + A.state.rateScenario) }); }
  /* Room for the longest content of all steps, so that nothing moves from one step to the next: every step's texts, legend
     and figures are laid out once in a hidden copy of the cards at the present width and language, and the largest height
     of each part becomes the part's least height (custom properties on #replay, used in replay.css). */
  function reserve() {
    var main = $('rpMain'), key = [main.clientWidth, A.lang, SERIES.map(function (d) { return S.off[d[0]] ? 1 : 0; }).join(''), S.off.floor, S.off.short].join();
    if (!main.clientWidth || S.kept === key) return;
    var box = el('div', { class: 'rp-gauge', 'aria-hidden': 'true' }), parts = { q: [], a: [], z: [], t: [], c: [], leg: [], figs: [] };
    var card = function (cls) { return box.appendChild(el('div', { class: 'card ' + cls })); }, put = function (k, n) { parts[k].push(n); return n; };
    var vis = card('rp-vis'), leg = put('leg', vis.appendChild(el('div', { class: 'legend' })));
    toggleLegend(leg, '', entries(), S.off);
    S.steps.forEach(function (s) {
      var q = card('rp-q'), z = card('rp-hz').appendChild(hzHead(s)), ok = canSearch(s);
      renderQ(q, s); put('q', q.querySelector('h2')); put('a', q.querySelector('.rp-answer')); put('z', z.querySelector('.sub'));
      (ok ? [false, true] : [false]).forEach(function (search) {
        var x = visHead(s, search), c = card('rp-vis' + (ok ? ' two' : ''));
        c.appendChild(el('div', { class: 'head' }, put('t', el('h2', { text: x[0] })), put('c', el('p', { class: 'sub', text: x[1] })), el('div', { class: 'tools' }, $('rpSeg').cloneNode(true))));
        if (search) searchLegend(put('leg', c.appendChild(el('div', { class: 'legend' }))), s);
      });
      renderFigs(put('figs', card('rp-vis').appendChild(el('div', { class: 'figs' }))), s);
    });
    main.appendChild(box);
    var css = $('replay').style, tall = {};
    Object.keys(parts).forEach(function (k) { tall[k] = Math.max.apply(null, parts[k].map(function (n) { return n.getBoundingClientRect().height; })); });
    main.removeChild(box);
    Object.keys(tall).forEach(function (k) { css.setProperty('--rp-' + k, tall[k].toFixed(2) + 'px'); });
    S.kept = key;
  }
  /* The last card's length differs from step to step. Where it leaves the page too short for the scroll position, #rpRest
     makes up the difference, so the browser does not move the page; it goes again as the reader scrolls up. */
  function hold(y, spare) {
    var n = $('rpRest'), doc = document.documentElement, now = n.offsetHeight;
    var need = Math.max(0, y > 0 ? Math.ceil(y + Math.max(window.innerHeight, doc.clientHeight) - (doc.scrollHeight - now)) : 0) + (spare || 0);
    if (need !== now) n.style.height = need + 'px';
  }
  function render() {
    if (!S.on) return;
    if (S.view !== A.view || S.res !== (A.view && A.view.res)) { // a new result: build its steps (a result without a trace, or a broken one, gets the note instead)
      S.view = A.view; S.res = A.view && A.view.res; S.i = 0; S.mode = null; S.drawn = null; S.zoom = null; S.kept = ''; S.full = null;
      try { S.steps = A.view ? build(A.view) : null; if (S.steps) survey(); } catch (e) { S.steps = null; }
    }
    var ok = !!(S.steps && S.steps.length), rp = $('replay'), y = window.pageYOffset || 0;
    rp.classList.toggle('rp-empty', !ok); rp.classList.toggle('show-menu', ok && S.menu && narrow());
    $('rpMenu').setAttribute('aria-label', t('rp_menu'));
    $('rpLead').textContent = A.view ? lead() : '';
    $('rpNone').classList.toggle('hide', ok);
    S.w = window.innerWidth;
    renderFoot();
    if (!ok) return;
    if (y) hold(y, $('replay').offsetHeight); // while the cards are redrawn the page must not get shorter than it was
    var s = S.steps[S.i];
    reserve();
    renderMenu(); renderStrip($('rpHz'), s); renderQ($('rpQ'), s); renderVisual(s); renderHood(s);
    menuToCurrent(); hold(y);
  }
  function go(i) { // the page stays where it is; from the phone's list it goes back to where it was, if the question is in view there
    if (!S.steps) return;
    var back = S.menu && narrow();
    S.menu = false; S.i = Math.max(0, Math.min(S.steps.length - 1, i)); S.mode = null;
    render();
    if (!back) return;
    var bar = document.querySelector('.top'), top = bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0, q = $('rpQ').getBoundingClientRect(), y = S.listY, d = window.pageYOffset - y;
    if (q.bottom + d <= top || q.top + d >= $('rpFoot').getBoundingClientRect().top) y = 0;
    hold(y); window.scrollTo(0, y);
  }

  // ---------- entering and leaving ----------
  /* Step by step belongs to the optimiser's plans. Why it is not available now, or null: with a current result from
     FIFORev on screen (pointing to "Angezeigtes Ergebnis" when the same comparison holds the optimiser's), and without a
     current result when the next run would not include the optimiser (method FIFORev), and with nothing entered yet.
     Otherwise a current result of the optimiser opens at once, and without one "Optimieren" runs first. */
  function blocked() {
    if (!hasData(A.state)) return 'rp_noData';
    if (A.view && !A.stale) return A.view.engine === 'fifo' ? (A.comparisonHas && A.comparisonHas('milp') ? 'fre_rpSwitch' : 'fre_rpFifo') : null;
    return A.engineChoice && A.engineChoice() === 'fifo' ? 'fre_rpMethod' : null;
  }
  function reason(why) { return t(why, { m: t('fre_optMilp'), b: t('fre_both'), v: t('fre_view') }); } // the option and control names as the toolbar shows them
  function sync() { // the toolbar's entry, and the links with the class rp-link (result tile, handbook): state, what a click will do
    var b = $('btnReplay'); if (!b) return;
    /* Not available: the entry keeps its place, stays focusable and says why, on hover and on a tap (touch devices have
       no hover), as the ladder's download does. Its word is the same in every mode (toolbar.html). */
    var why = S.on ? null : blocked();
    var need = (!A.view || !!A.stale) && !why && !S.on;
    b.setAttribute('aria-disabled', why ? 'true' : 'false');
    if (why) { b.title = reason(why); b.setAttribute('aria-label', t('rp_btn') + '. ' + reason(why)); }
    else if (need) { b.title = t('rp_btnRun'); b.setAttribute('aria-label', t('rp_btnRun')); }
    else { b.removeAttribute('title'); b.removeAttribute('aria-label'); }
    var others = Array.prototype.slice.call(document.querySelectorAll('.rp-link'));
    others.forEach(function (n) {
      n.setAttribute('aria-disabled', why ? 'true' : 'false');
      if (why) { n.title = reason(why); n.setAttribute('aria-label', t('rp_see') + '. ' + reason(why)); }
      else { n.removeAttribute('aria-label'); if (need) n.title = t('rp_btnRun'); else n.removeAttribute('title'); }
    });
  }
  function show() {
    if (!S.on) { S.y = window.pageYOffset || 0; S.on = true; }
    S.menu = false; S.i = 0; S.mode = null; S.drawn = null; S.zoom = null;
    $('app').classList.add('rp'); $('replay').classList.remove('hide');
    sync(); render(); window.scrollTo(0, 0);
    var ch = V.charts.chartReplay; if (ch) ch.resize();
    try { (narrow() ? $('rpQ') : $('rpTitle')).focus({ preventScroll: true }); } catch (e) { /* ignore */ } // phones show the step, not the title
    $('rpMenu').scrollTop = 0;
  }
  function close() {
    if (!S.on) return;
    S.on = false; S.menu = false;
    $('app').classList.remove('rp'); $('replay').classList.add('hide');
    sync(); A.resizeCharts();
    window.scrollTo(0, S.y);
    var a = document.activeElement, b = $('btnReplay'); // focus was on the page just hidden: back to the toolbar, as the handbook does
    if ((!a || a === document.body || $('replay').contains(a)) && b && b.offsetParent) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  function open() {
    if (S.on) { go(0); return; }
    var why = blocked(); if (why) { A.toast(reason(why)); return; } // not for this plan or this method, or nothing to plan with: say why
    if (A.handbook.isOpen()) { // from the handbook: leave it, and the wizard where it was opened from there. Back returns to the chapter
      A.handbook.close();
      if (A.wizard.open) A.wizard.finish();
    }
    if (A.view && !A.stale && !A.busy) { show(); return; }
    if (A.busy) return;
    A.run(); S.want = A.runId; // optimise first (a comparison too); runDone opens the page on the optimiser's plan once the whole run has finished
  }
  function runDone(id) { // called after a run completed (not after a cancelled or failed one), by the pipeline and by a comparison
    if (S.want == null || S.want !== id) return;
    S.want = null;
    setTimeout(function () { if (A.runId === id && A.view && A.view.engine !== 'fifo' && !A.stale && !A.busy && !S.on && !(A.wizard && A.wizard.open)) show(); }, 500); // after the progress dialog has closed
  }

  $('btnReplay').onclick = function () { if (S.on) close(); else open(); };
  $('rpBack').onclick = function () { go(S.i - 1); };
  $('rpNext').onclick = function () { if (!S.steps || S.i >= S.steps.length - 1) close(); else go(S.i + 1); };
  $('rpToMenu').onclick = function () {
    S.listY = window.pageYOffset || 0; S.menu = true; render(); window.scrollTo(0, 0);
    var cur = $('rpStep' + S.i); if (cur && cur.getBoundingClientRect().bottom > window.innerHeight) cur.scrollIntoView({ block: 'center' });
  };
  $('rpLegend').addEventListener('click', function () { // a series was switched: "show all" may need a line of its own, and the value axis follows what is shown
    var ch = V.charts.chartReplay; if (!S.on || !S.steps || S.drawn !== 'plan') return;
    reserve(); if (ch && ch.lpZoom) ch.lpZoom();
  });
  $('rpSegSearch').onclick = function () { S.mode = 'search'; renderVisual(S.steps[S.i]); };
  $('rpSegPlan').onclick = function () { S.mode = 'plan'; renderVisual(S.steps[S.i]); };
  document.addEventListener('keydown', function (e) {
    if (!S.on || e.defaultPrevented || $('modal').classList.contains('open') || !$('runSheet').classList.contains('hide')) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !S.steps) return;
    var k = e.key, n = S.steps.length, tg = e.target;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Home' && k !== 'End') return;
    if (tg && tg.closest && tg.closest('input, select, textarea, [contenteditable], [role="slider"], [role="listbox"], [role="menu"], [role="tablist"]')) return; // controls that use the arrows themselves
    e.preventDefault();
    var to = k === 'ArrowLeft' ? S.i - 1 : k === 'ArrowRight' ? S.i + 1 : k === 'Home' ? 0 : n - 1;
    if (to >= 0 && to < n && to !== S.i) go(to);
  });
  window.addEventListener('scroll', function () { if (S.on && $('rpRest').offsetHeight) hold(window.pageYOffset || 0); }, { passive: true });
  var rz = null;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (S.on && window.innerWidth !== S.w) render(); }, 160); }); // the strip's labels and the phone list follow the width

  R.open = open; R.close = close; R.render = render; R.isOpen = function () { return S.on; }; R.sync = sync; R.runDone = runDone;
  R.pending = function () { return S.want; }; // the run after which the page is to open (a comparison then shows the optimiser's result)
})();
