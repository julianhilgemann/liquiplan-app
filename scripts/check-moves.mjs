#!/usr/bin/env node
// The money moves behind a plan of the optimiser (src/app/moves.js): what the action list shows before each new deposit.
// Runs in Node on the built page's src-core and src-presets blocks plus sim.js and moves.js; one "ok" line per check.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), ctx = vm.createContext({});
const html = readFileSync(resolve(root, 'dist/index.html'), 'utf8');
for (const id of ['src-core', 'src-presets']) vm.runInContext(html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1], ctx);
for (const f of ['src/solver/model.js', 'src/app/sim.js', 'src/app/moves.js']) vm.runInContext(readFileSync(resolve(root, f), 'utf8'), ctx, { filename: f });
const { core: C, sim: S, moves: MV } = ctx.LP, LP = ctx.LP;
const clone = (x) => JSON.parse(JSON.stringify(x));
let count = 0;
function test(name, f) { f(); console.log('ok ' + (++count) + ' ' + name); }
const deq = (a, b, m) => assert.deepEqual(clone(a), b, m);
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 0.005, `${what}: ${a} differs from ${b}`);
const isoOf = (d) => C.iso(d.y, d.m, d.d);

/* The reporter's shape of issue 18, with neutral names: deposits at Bank A pay out to Bank B (a platform), Bank B to
   Bank D, which holds the overnight money, and Bank D to the current account at the Hausbank. Bank C pays out
   directly. Bank A and Bank B take one working day to send money on. */
function state(over) {
  const s = clone(ctx.LP.presets.demo());
  Object.assign(s, { startDate: '2027-01-01', needStart: '2027-02-01', horizon: 14, giro: 50000, tg: 0, tgRate: 1, need: 1000, needIdx: 0, buffer: 0, lead: 0, denom: 100,
    bankCap: { on: false }, rateScenario: 'current', rateEvents: [], streams: [], oneoffs: [], pins: [], overrides: {}, tax: { on: false }, tgBankId: 'demo-d', giroBankId: 'demo-home' });
  s.banks.forEach((b) => delete b.cap);
  Object.assign(s.banks.find((b) => b.id === 'demo-a'), { referenceBankId: 'demo-b', outgoingDays: 1 });
  Object.assign(s.banks.find((b) => b.id === 'demo-b'), { referenceBankId: 'demo-d', outgoingDays: 1 });
  s.products = [
    { id: 'p1', bankId: 'demo-a', label: 'Plus', term: 3, rate: 3, min: 100, max: 50000, conv: 'simple', on: true },
    { id: 'p2', bankId: 'demo-c', label: '', term: 1, rate: 2, min: 100, max: 50000, conv: 'simple', on: true },
    { id: 'p3', bankId: 'demo-a', label: 'Kurz', term: 1, rate: 2.5, min: 100, max: 50000, conv: 'simple', on: true }];
  s.existing = [{ id: 'x1', bankId: 'demo-a', label: 'Alt', type: 'festgeld', amount: 10000, rate: 2, maturity: '2027-02-10', procDays: 1 }];
  Object.assign(s, over || {});
  C.syncBanks(s);
  return s;
}
const k = (P, id) => P.products.find((p) => p.id === id).k;
function run(s, plan) {
  const P = C.prepare(s), placements = plan(P), sim = S.run(P, S.withPins(P, placements));
  return { P, placements, sim, moves: MV.derive(P, sim, MV.routes(s)), ver: S.verify(P, { T: 13, integer: true, placements }) };
}
const basePlan = (P) => [{ t: 0, k: k(P, 'p1'), amount: 5000 }, { t: 0, k: k(P, 'p2'), amount: 3000 }, { t: 2, k: k(P, 'p1'), amount: 8000 }, { t: 2, k: k(P, 'p3'), amount: 1000 }];

test('core: payoutRoute walks the reference banks to the current account, homeBankId finds it', () => {
  const s = state(), byId = Object.fromEntries(s.banks.map((b) => [b.id, b]));
  deq(clone(C.payoutRoute('demo-a', byId, 'demo-home')), ['demo-b', 'demo-d', 'demo-home']);
  deq(clone(C.payoutRoute('demo-c', byId, 'demo-home')), ['demo-home']);
  deq(clone(C.payoutRoute('demo-home', byId, 'demo-home')), []);
  deq(clone(C.payoutRoute('demo-a', byId, null)), ['demo-b', 'demo-d']);
  assert.equal(C.homeBankId(s), 'demo-home');
  assert.equal(C.homeBankId(Object.assign(clone(s), { giroBankId: null })), 'demo-home', 'the one bank named Hausbank');
  byId['demo-d'] = Object.assign({}, byId['demo-d'], { referenceBankId: 'demo-a' });
  assert.throws(() => C.payoutRoute('demo-a', byId, 'demo-home'), /Reference bank cycle/);
});

test('the plan is valid for the optimiser\'s own rules, and deriving the rows changes nothing in it', () => {
  const s = state(), P = C.prepare(s), placements = basePlan(P), sim = S.run(P, S.withPins(P, placements));
  assert.equal(S.verify(P, { T: 13, integer: true, placements }).errors.length, 0);
  const before = JSON.stringify([P, sim, s]);
  MV.audit(P, sim, MV.derive(P, sim, MV.routes(s)));
  assert.equal(JSON.stringify([P, sim, s]), before);
});

test('an order date: per bank the transfer, then its deposits; what remains last', () => {
  const { P, sim, moves } = run(state(), basePlan);
  const g = moves.groups[0];
  assert.equal(g.kind, 'order'); assert.equal(g.t, 0); assert.equal(g.now, true); assert.equal(g.date, '2027-01-04'); assert.equal(g.value, '2027-01-04');
  deq(g.rows.map((r) => r.type + ':' + (r.bank || '') + ':' + r.amount), ['transfer:Bank A:5000', 'place:Bank A:5000', 'transfer:Bank C:3000', 'place:Bank C:3000', 'remains::42000']);
  const tr = g.rows[0];
  deq(clone(tr.via), ['Bank B'], 'in through Bank B; Bank D holds the overnight money and is part of the pool');
  assert.equal(tr.send, '2027-01-04'); assert.equal(tr.by, '2027-01-04');
  deq(clone(tr.from), { pool: true, giro: 'Hausbank', tg: 'Bank D' });
  deq(clone(g.rows[2].via), []);
  const place = g.rows[1];
  assert.equal(place.order, '2027-01-04'); assert.equal(place.value, '2027-01-04'); assert.equal(place.due, '2027-04-05', '4 April 2027 is a Sunday: the next business day');
  close(g.rows[4].amount, P.s0 - 8000, 'remains in month 0: the opening balance less the deposits');
  assert.equal(g.rows[4].buffer, P.floor[0], 'remains carries the buffer of its month, which the plan checks at its end');
  assert.equal(MV.audit(P, sim, moves).length, 0);
});

test('a payout: route, arrival on settlementDate\'s day, listed under the first order date on or after it', () => {
  const { P, sim, moves } = run(state(), basePlan);
  const x = P.existing[0], all = moves.groups.flatMap((g) => g.rows.map((r) => Object.assign({ group: g.date, kind: g.kind }, r)));
  const pay = all.find((r) => r.type === 'mat' && r.source === 'existing');
  // matures Wed 10.02.2027; 1 processing day: Thu 11.02; Bank A sends in 1 working day: Fri 12.02 at Bank B; Bank B in 1: Mon 15.02
  assert.equal(pay.maturity, '2027-02-10'); assert.equal(pay.arrival, '2027-02-15'); assert.equal(pay.arrival, isoOf(x.releaseDate));
  deq(clone(pay.route), ['Bank B', 'Bank D', 'Hausbank']);
  assert.equal(pay.group, '2027-02-25', 'the order date of March: the penultimate business day of February');
  const g = moves.groups.find((h) => h.date === '2027-02-25');
  // Bank C's one-month deposit pays out directly on Thu 04.02.2027, before the holding: both are there by 25.02
  deq(g.rows.map((r) => r.type + ':' + r.bank + ':' + r.arrival), ['mat:Bank C:2027-02-04', 'mat:Bank A:2027-02-15', 'transfer:Bank A:undefined', 'place:Bank A:undefined', 'place:Bank A:undefined', 'remains:undefined:undefined'],
    'payouts by arrival, then Bank A\'s two deposits after one transfer');
  close(g.rows[0].amount, 3000 * (1 + 0.02 / 12), 'the payout of the one-month deposit');
  close(g.rows[2].amount, 9000, 'the transfer to Bank A');
  close(g.rows.at(-1).amount, sim.ordCash[2] - 9000, 'remains: the money at the end of 25.02 less the deposits of March');
  assert.equal(g.rows.at(-1).asOf, '2027-02-25');
  // the deposits of March at Bank A pay out in April and June; no order date after them has deposits: groups of their own.
  // The one-month deposit matures Thu 01.04.2027 and passes Bank A (Fri 02.04) and Bank B (Mon 05.04); the three-month
  // deposit of January matures Mon 05.04 and arrives Wed 07.04.
  const own = moves.groups.filter((h) => h.kind === 'arrival');
  deq(own.map((h) => h.date + ':' + h.rows.map((r) => r.type + ':' + r.bank + ':' + r.maturity).join()), ['2027-04-05:mat:Bank A:2027-04-01', '2027-04-07:mat:Bank A:2027-04-05', '2027-06-03:mat:Bank A:2027-06-01']);
  assert.ok(moves.groups.indexOf(own[0]) > moves.groups.indexOf(g), 'groups in date order');
});

test('every deposit is preceded by transfers to its bank that add up to at least its amount (audit "unpaid")', () => {
  const { P, sim, moves } = run(state(), basePlan);
  const broken = clone(moves); broken.groups[0].rows.splice(0, 1);
  deq(MV.audit(P, sim, broken).map((a) => a.code), ['unpaid']);
});

test('the routes are taken from the inputs of the run: a later edit of the banks does not change the rows', () => {
  const s = state(), P = C.prepare(s), placements = basePlan(P), sim = S.run(P, S.withPins(P, placements)), R = MV.routes(s);
  const before = JSON.stringify(MV.derive(P, sim, R));
  s.banks.find((b) => b.id === 'demo-a').referenceBankId = null; s.banks.find((b) => b.id === 'demo-b').name = 'Other';
  assert.equal(JSON.stringify(MV.derive(P, sim, R)), before);
});

test('without a current account bank the route ends with the last reference bank', () => {
  const s = state({ giroBankId: null }); s.banks.find((b) => b.id === 'demo-home').name = 'Bank Z';
  const { moves } = run(s, basePlan);
  const pay = moves.groups.flatMap((g) => g.rows).find((r) => r.type === 'mat' && r.source === 'existing');
  assert.equal(pay.toHome, false); deq(clone(pay.route), ['Bank B', 'Bank D']); assert.equal(moves.pools.giro, null);
});

test('a pinned deposit keeps its pin, and the order date of a later month is the penultimate business day before it', () => {
  const s = state(); s.pins = [{ id: 'pin1', month: '2027-05-01', productId: 'p2', amount: 2000 }];
  const P = C.prepare(s), placements = basePlan(P), sim = S.run(P, S.withPins(P, placements)), moves = MV.derive(P, sim, MV.routes(s));
  const g = moves.groups.find((h) => h.t === 4);
  assert.equal(g.date, '2027-04-29'); assert.equal(g.value, '2027-05-03');
  deq(g.rows.filter((r) => r.type === 'place').map((r) => [r.pinned, r.pinId, r.amount]), [[true, 'pin1', 2000]]);
  assert.equal(MV.audit(P, sim, moves).length, 0);
});

test('every built-in example with a deposit in each of its first six months, at its own safety lead and at 0: rows add up and fit the plan\'s dates', () => {
  for (const id of ctx.LP.presetIds.concat(['g'])) {
    for (const lead of [null, 0]) {
      const s = clone(ctx.LP.presets[id]()); if (lead != null) s.lead = lead;
      const P = C.prepare(s);
      // one deposit of the first product in each of the first months, where the plan has the money; an audit of the rows only
      const placements = [];
      for (let t = 0; t < Math.min(P.H, 6); t++) if (P.products.length) placements.push({ t, k: 0, amount: Math.max(P.products[0].min, P.denom) });
      const sim = S.run(P, S.withPins(P, placements)), moves = MV.derive(P, sim, MV.routes(s));
      const rows = moves.groups.flatMap((g) => g.rows);
      assert.equal(rows.filter((r) => r.type === 'place').length, sim.tranches.filter((t) => t.kind === 'new').length, id + ': every deposit once');
      const codes = MV.audit(P, sim, moves).map((a) => a.code).filter((c) => c === 'unpaid' || c === 'early' || c === 'value' || c === 'month');
      deq(codes, [], id + ' lead ' + P.lead + ': ' + codes.join(', '));
    }
  }
});

/* The order rule: at every safety lead the deposits of a month, chosen and pinned, are paid from the money on the
   account at the end of their order date, counted by the day (sim.js ordCash; model.js order-date rows). The
   verification reports chosen deposits it does not cover as the error "order" (rule "date"), pins it does not cover as a
   warning; the action list's pool before the deposits is that money. */
test('order-date rule: a payout after the order date and a month\'s own income do not pay its deposits', () => {
  // a holding that arrives on Fri 26.02.2027, after the order date of March (Thu 25.02)
  const s = state({ giro: 1000, need: 0 });
  s.existing = [{ id: 'x2', bankId: 'demo-c', label: 'Spät', type: 'festgeld', amount: 10000, rate: 0, maturity: '2027-02-26' }];
  C.syncBanks(s);
  const { P, sim, moves, ver } = run(s, (P) => [{ t: 2, k: k(P, 'p1'), amount: 10000 }]);
  deq(ver.errors.map((e) => e.code + ':' + e.rule + '@' + e.month), ['order:date@2']);
  assert.equal(isoOf(ver.errors[0].date), '2027-02-25');
  close(sim.ordCash[2], sim.s[1] - 10000 - sim.intTG[1], 'the money on 25.02: the end of February without the holding and February\'s interest, credited on its last day');
  // the rows of such a plan: an "income" row before the transfer for what the money on the order date does not hold,
  // which the audit names (no pins: chosen deposits)
  const gi = moves.groups.find((h) => h.t === 2);
  deq(gi.rows.map((r) => r.type), ['income', 'transfer', 'place'], 'the holding arrives after the order date: not in the group');
  close(gi.rows[0].amount, 10000 - sim.ordCash[2], 'what the money on the order date did not hold'); assert.equal(gi.rows[0].asOf, '2027-02-25');
  deq(MV.audit(P, sim, moves).map((a) => a.code), ['income']);
  // what the money on the order date covers passes, and the rows read the order date
  const ok = run(s, (P) => [{ t: 2, k: k(P, 'p1'), amount: 1000 }]);
  deq(ok.ver.errors, []); deq(ok.ver.warnings, []);
  const g = ok.moves.groups.find((h) => h.t === 2), rem = g.rows.at(-1);
  assert.equal(rem.type, 'remains'); assert.equal(rem.asOf, '2027-02-25'); close(rem.amount, ok.sim.ordCash[2] - 1000, 'remains: the money on the order date less the deposit');
  deq(MV.audit(ok.P, ok.sim, ok.moves).map((a) => a.code), []);
  // the same at a safety lead of 1 month: the month's one-off (15.03) does not pay a deposit valued on 01.03
  const s1 = state({ giro: 1000, need: 0, lead: 1 });
  s1.existing = []; s1.oneoffs = [{ id: 'o1', date: '2027-03-15', amount: 10000, label: 'Erbschaft' }]; C.syncBanks(s1);
  const r1 = run(s1, (P) => [{ t: 2, k: k(P, 'p1'), amount: 8000 }]);
  deq(r1.ver.errors.map((e) => e.code + '@' + e.month), ['order@2']);
});

test('order-date rule: a pin is never refused; one the money does not cover is a warning, and no chosen deposit may stand beside it', () => {
  // the money for the pin arrives on 26.02, a day after the order date of March
  const s = state({ giro: 1000, need: 0 }); s.existing = []; s.oneoffs = [{ id: 'o1', date: '2027-02-26', amount: 5000, label: 'Spät' }];
  s.pins = [{ id: 'pin1', month: '2027-03-01', productId: 'p2', amount: 3000 }]; C.syncBanks(s);
  const a = run(s, () => []);
  deq(a.ver.errors, []); deq(a.ver.warnings.map((w) => w.code + '@' + w.month), ['order_pins@2']);
  close(a.ver.warnings[0].missing, 3000 - a.sim.ordCash[2], 'the missing amount');
  deq(MV.audit(a.P, a.sim, a.moves).map((x) => x.code), ['pins']);
  const b = run(s, (P) => [{ t: 2, k: k(P, 'p1'), amount: 100 }]);
  deq(b.ver.errors.map((e) => e.code + '@' + e.month), ['order@2']);
  // month 0: a pin larger than the opening balance
  const s0 = state({ giro: 1000, need: 0 }); s0.existing = []; s0.oneoffs = [{ id: 'o1', date: '2027-01-20', amount: 5000, label: 'Später' }];
  s0.pins = [{ id: 'pin0', month: '2027-01-01', productId: 'p2', amount: 5000 }]; C.syncBanks(s0);
  const c = run(s0, () => []);
  deq(c.ver.errors, []); deq(c.ver.warnings.map((w) => w.code + '@' + w.month), ['order_pins@0']); close(c.ver.warnings[0].missing, 4000, 'month 0: 5000 against 1000 (the overnight interest of January is credited on its last day)');
});

test('order-date rule (pins): the optimiser leaves a pin month at least min(the pins, the money with the pins alone)', () => {
  // 6000 on the account, a pin of 5000 in March: covered with nothing else placed
  const s = state({ giro: 6000, need: 0 }); s.existing = []; s.oneoffs = [];
  s.pins = [{ id: 'pin1', month: '2027-03-01', productId: 'p2', amount: 5000 }]; C.syncBanks(s);
  const a = run(s, () => []);
  deq(a.ver.errors, []); deq(a.ver.warnings, []);
  // 3000 chosen in January for three months leave 3000 on the order date of March: the protected pin is short, an error
  const b = run(s, (P) => [{ t: 0, k: k(P, 'p1'), amount: 3000 }]);
  deq(b.ver.errors.filter((e) => e.code === 'order').map((e) => e.code + '@' + e.month + ':' + e.rule), ['order@2:pin']); deq(b.ver.warnings, []);
  // the solver decides the same once before the search (model.js pinGuard): month 2 protected
  const g = LP.model.pinGuard(a.P); deq(Object.keys(g.level), ['2']); assert.equal(g.level[2], 5000); deq(Object.keys(g.open), []);
  close(g.money[2], a.sim.ordCash[2], 'the money on the order date of the pin month, by the model and by the simulator');
  // the pin of test 13 (its money arrives a day late): open, and the solver puts no candidate beside it
  const s2 = state({ giro: 1000, need: 0 }); s2.existing = []; s2.oneoffs = [{ id: 'o1', date: '2027-02-26', amount: 5000, label: 'Spät' }];
  s2.pins = [{ id: 'pin1', month: '2027-03-01', productId: 'p2', amount: 3000 }]; C.syncBanks(s2);
  const g2 = LP.model.pinGuard(C.prepare(s2)); deq(Object.keys(g2.open), ['2']); assert.ok(g2.level[2] < 3000 && g2.level[2] > g2.money[2] - 0.01, 'an open pin month keeps the money of the pins alone');
});

/* The error 'order' (rule 'pin') carries `alone`, the pins' shortfall with the pins alone: the page says "covered alone"
   (v_orderPin) when it is a cent at most, else how short they are alone and what the plan adds (v_orderPinAlone). A month
   without pins has no pin gap, even with the money below zero on its order date: its deposits are the error 'date'. */
test('order-date rule: the pin error names the shortfall with the pins alone; a month without pins has no pin gap', () => {
  // covered alone (6000 against a pin of 5000), short by 2000 after 3000 chosen in January
  const s = state({ giro: 6000, need: 0 }); s.existing = []; s.oneoffs = [];
  s.pins = [{ id: 'pin1', month: '2027-03-01', productId: 'p2', amount: 5000 }]; C.syncBanks(s);
  const b = run(s, (P) => [{ t: 0, k: k(P, 'p1'), amount: 3000 }]), eb = b.ver.errors.find((e) => e.code === 'order');
  assert.equal(eb.rule, 'pin'); assert.ok(eb.alone <= 0.01, 'covered with the pins alone: ' + eb.alone);
  // short alone (the money arrives a day after the order date of March); 500 chosen in January for three months add to it
  const s2 = state({ giro: 1000, need: 0 }); s2.existing = []; s2.oneoffs = [{ id: 'o1', date: '2027-02-26', amount: 5000, label: 'Spät' }];
  s2.pins = [{ id: 'pin1', month: '2027-03-01', productId: 'p2', amount: 3000 }]; C.syncBanks(s2);
  const alone = run(s2, () => []), c = run(s2, (P) => [{ t: 0, k: k(P, 'p1'), amount: 500 }]), ec = c.ver.errors.find((e) => e.code === 'order');
  assert.equal(ec.rule, 'pin'); close(ec.alone, alone.sim.ordPinGap[2], 'alone: the shortfall of the pins-alone plan'); assert.ok(ec.alone > 1000, 'short alone');
  assert.ok(ec.gap - ec.alone >= 500 && ec.gap - ec.alone < 501, 'the plan adds its 500 (and the interest they would have earned): ' + (ec.gap - ec.alone));
  assert.ok(ec.gap > ec.allowed && ec.allowed >= ec.alone + 0.01, 'allowed: alone, the margin and a cent');
  // no pins, the money below zero on the order date of February (5000 paid on 20.01): the deposits of February are 'date'
  const s3 = state({ giro: 1000, need: 0, lead: 1 }); s3.existing = []; s3.oneoffs = [{ id: 'o1', date: '2027-01-20', amount: -5000, label: 'Früh' }]; C.syncBanks(s3);
  const d = run(s3, (P) => [{ t: 1, k: k(P, 'p2'), amount: 100 }]);
  assert.ok(d.sim.ordCash[1] < 0, 'below zero on the order date'); assert.equal(d.sim.ordPinGap[1], 0);
  deq(d.ver.errors.filter((e) => e.code === 'order').map((e) => e.rule + '@' + e.month), ['date@1']);
});

/* What the action list shows (views/actions.js reads these fields): "remains" is the money on the account at the end
   of the order date less the deposits ordered, dated on the order date, at every lead; the row in place of "remains"
   appears only for pinned tranches the money does not cover, with the order date and what the pins cost, and its
   amount is the verification's `missing`. */
test('order-date rule: "remains" is the money at the end of the order date less the deposits; the pin row carries its date and the pins', () => {
  for (const lead of [0, 1]) {
    const s = state({ lead }), r = run(s, basePlan);
    const rem = r.moves.groups.filter((g) => g.kind === 'order').map((g) => [g, g.rows.at(-1)]);
    assert.ok(rem.length >= 2);
    for (const [g, x] of rem) {
      assert.equal(x.type, 'remains', `lead ${lead}: month ${g.t} ends with what remains`);
      assert.equal(x.asOf, g.date, 'dated on the order date');
      close(x.amount, r.sim.ordCash[g.t] - r.sim.place[g.t], `lead ${lead}: month ${g.t}, the simulator's order-date money less the deposits`);
      close(x.before, r.sim.ordCash[g.t], 'the money before the deposits');
      close(x.monthEnd, g.t > 0 ? r.sim.s[g.t - 1] : r.P.s0, 'and the end of the month before, for the lead-0 rule');
    }
  }
  // the pin of test 13, whose money arrives a day after the order date: the warning's amount, dated, with the pins' cost
  const s = state({ giro: 1000, need: 0 }); s.existing = []; s.oneoffs = [{ id: 'o1', date: '2027-02-26', amount: 5000, label: 'Spät' }];
  s.pins = [{ id: 'pin1', month: '2027-03-01', productId: 'p2', amount: 3000 }]; C.syncBanks(s);
  const a = run(s, () => []), g = a.moves.groups.find((h) => h.t === 2), pin = g.rows.find((x) => x.type === 'income');
  deq(g.rows.map((x) => x.type), ['income', 'transfer', 'place']);
  assert.equal(pin.asOf, '2027-02-25'); close(pin.pins, 3000, 'what the pinned tranches cost');
  close(pin.amount, a.ver.warnings[0].missing, 'the amount is the warning\'s missing money'); close(pin.before, a.sim.ordCash[2], 'the money on the order date');
});
