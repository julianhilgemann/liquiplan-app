// The plans the yardstick measures: the built-in examples, the reporter's file, seeded random plans and named edge cases.
// Each plan is { set, id, lead, state }; the name of its output file is `${set}--${id}-L${lead}`.
import { existsSync, readFileSync } from 'node:fs';

// a plan file from outside the repository, given with --reporter <file> or in LIQUIPLAN_REPORTER: read where it lies, never copied here
export const REPORTER = process.env.LIQUIPLAN_REPORTER || '';

const clone = (x) => JSON.parse(JSON.stringify(x));
export const planName = (p) => `${p.set}--${p.id}-L${p.lead}`;

export function presets(LP, leads) {
  const out = [];
  for (const id of ['g'].concat(LP.presetIds)) for (const lead of leads) out.push({ set: 'presets', id, lead, state: Object.assign(LP.presets[id](), { lead }) });
  return out;
}

export function reporter(leads, file = REPORTER) {
  if (!file || !existsSync(file)) { console.warn(file ? `reporter's file not found: ${file}; set skipped` : 'no reporter\'s file given (--reporter <file> or LIQUIPLAN_REPORTER); set skipped'); return []; }
  const raw = JSON.parse(readFileSync(file, 'utf8')), st = raw.state && typeof raw.state === 'object' ? raw.state : raw;
  return leads.map((lead) => ({ set: 'reporter', id: 'file', lead, state: Object.assign(clone(st), { lead }) }));
}

// ----- seeded random plans -----
function mulberry32(a) {
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pad = (n) => (n < 10 ? '0' : '') + n;
const isoYMD = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const dimOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const addMonths = (y, m, n) => { const i = y * 12 + m - 1 + n; return { y: Math.floor(i / 12), m: i % 12 + 1 }; };

/* One random plan: valid inputs the app accepts (checked with LP.core.checkPlan and prepare), a horizon short enough to
   solve in seconds. Everything is drawn from the PRNG; nothing depends on the date or the machine. */
function randomState(rnd, leads) {
  const R = (a, b) => a + rnd() * (b - a), I = (a, b) => Math.floor(R(a, b + 1)), pick = (arr) => arr[Math.floor(rnd() * arr.length)], chance = (p) => rnd() < p;
  const step = (a, b, s) => Math.round(R(a, b) / s) * s;
  const y0 = pick([2027, 2028]), m0 = I(1, 12), d0 = chance(0.3) ? 1 : I(2, dimOf(y0, m0));
  const H = I(18, 40), first = d0 === 1 ? { y: y0, m: m0 } : addMonths(y0, m0, 1);
  const dateIn = (lo, hi, day) => { const a = addMonths(first.y, first.m, I(lo, hi)); return isoYMD(a.y, a.m, day == null ? I(1, dimOf(a.y, a.m)) : Math.min(day, dimOf(a.y, a.m))); };
  const nb = I(2, 4), banks = [];
  const home = chance(0.6);
  if (home) banks.push({ id: 'r-home', name: 'Hausbank' });
  for (let i = 0; i < nb; i++) {
    const b = { id: 'r-b' + i, name: 'Bank ' + 'ABCDE'[i] };
    if (chance(0.3)) b.cap = step(10000, 60000, 5000);
    if (chance(0.35)) { b.outgoingDays = I(0, 2); b.incomingDays = I(0, 2); if (chance(0.3)) b.dayConvention = pick(['CALENDAR', 'WEEKDAY']); }
    if (i > 0 && chance(0.25)) b.referenceBankId = 'r-b' + I(0, i - 1);
    banks.push(b);
  }
  const terms = [1, 2, 3, 6, 9, 12, 18, 24], np = I(2, 6), products = [];
  for (let i = 0; i < np; i++) {
    const term = pick(terms), conv = term > 12 ? pick(['simple', 'annual', 'compound', 'simple']) : term > 3 && chance(0.15) ? 'quarterly' : 'simple';
    const p = { id: 'r-p' + i, bankId: 'r-b' + I(0, nb - 1), label: 'P' + i, term, rate: +(R(1.0, 4.0)).toFixed(2), min: pick([0, 500, 1000, 1000, 5000, 10000]), max: pick([0, 10000, 20000, 50000, 100000]), conv, on: true };
    if (chance(0.25)) p.procDays = I(1, 3);
    if (p.max && p.max < p.min) p.max = p.min * 2;
    products.push(p);
  }
  const existing = [], ne = I(0, 3);
  for (let i = 0; i < ne; i++) {
    const x = { id: 'r-e' + i, bankId: 'r-b' + I(0, nb - 1), label: 'E' + i, type: 'festgeld', amount: step(5000, 50000, 500), rate: +(R(0.5, 3.5)).toFixed(2), maturity: dateIn(0, Math.min(H - 1, 30)) };
    if (chance(0.3)) x.procDays = I(1, 3);
    if (chance(0.25)) { x.conv = 'annual'; const mt = x.maturity.split('-').map(Number); x.startDate = isoYMD(mt[0] - I(2, 4), mt[1], Math.min(mt[2], 28)); }
    existing.push(x);
  }
  const streams = [], ns = I(0, 3);
  for (let i = 0; i < ns; i++) {
    const income = chance(0.6), freq = pick(['m', 'm', 'm', 'q', 'y']);
    const s = { id: 'r-s' + i, name: 'S' + i, kind: income ? 'income' : 'other', amount: income ? step(100, 2500, 50) : -step(50, 800, 50), freq, start: chance(0.8) ? dateIn(-2, 6, chance(0.3) ? 31 : null) : '', end: chance(0.2) ? dateIn(10, H) : '', idx: pick([0, 0, 1, 2]) };
    streams.push(s);
  }
  const oneoffs = [], no = I(0, 3);
  for (let i = 0; i < no; i++) oneoffs.push({ id: 'r-o' + i, date: dateIn(-1, H - 1), amount: chance(0.5) ? step(1000, 20000, 500) : -step(1000, 15000, 500), label: 'O' + i });
  const overrides = {};
  if (chance(0.3)) for (let i = 0, n = I(1, 3); i < n; i++) { const a = addMonths(first.y, first.m, I(0, H - 1)); overrides[`${a.y}-${pad(a.m)}`] = chance(0.5) ? { extraIn: step(500, 8000, 100) } : { extraNeed: step(500, 5000, 100) }; }
  const pins = [];
  if (chance(0.2)) { const p = pick(products), a = addMonths(first.y, first.m, I(0, Math.min(H - 1, 8))); pins.push({ id: 'r-pin', month: isoYMD(a.y, a.m, 1), productId: p.id, amount: Math.max(p.min, step(1000, 15000, 100)) }); }
  const st = {
    v: 1, lang: 'de', presetId: 'custom', rateScenario: 'current', startDate: isoYMD(y0, m0, d0), horizon: H,
    giro: step(1000, 20000, 500), tg: step(0, 80000, 1000), tgRate: chance(0.1) ? 0 : +(R(0.5, 3.0)).toFixed(2), weekly: { on: true, nextDate: '' }, baseRate: 2.5, rateEvents: [],
    need: step(500, 3000, 50), needIdx: pick([0, 2, 3]), needStart: chance(0.3) ? dateIn(1, 4, 1) : '', buffer: step(0, 5000, 500), lead: pick(leads), denom: pick([100, 100, 100, 500, 1000]),
    tax: { on: chance(0.25), church: 0, allowance: pick([0, 1000, 2000]) }, bankCap: { on: chance(0.2), cap: step(20000, 80000, 5000) }, trancheCap: { on: chance(0.15), max: I(2, 6) },
    naiveReserve: 3, unlimited: false, banks, products, existing, streams, oneoffs, overrides, pins, stash: {}
  };
  if (home) st.giroBankId = 'r-home';
  if (chance(0.25)) { st.payoutFrequency = pick(['MONTHLY', 'QUARTERLY', 'ANNUAL']); st.nextCreditDate = dateIn(0, 11, chance(0.5) ? 1 : null); }
  return st;
}

export function random(LP, { seed = 1, count = 100, leads = [0, 1, 2, 3] } = {}) {
  const out = [];
  for (let i = 0; i < count; i++) {
    let st = null;
    for (let k = 0; k < 50 && !st; k++) { // a draw the app would refuse is drawn again, from a seed of its own
      const cand = randomState(mulberry32(seed * 100003 + i * 101 + k), leads);
      try { const c = clone(cand); LP.core.syncBanks(c); LP.core.checkPlan(c); LP.core.prepare(c); st = cand; } catch (e) { /* drawn again */ }
    }
    if (st) out.push({ set: 'random', id: `s${seed}-${String(i).padStart(3, '0')}`, lead: st.lead, state: st });
  }
  return out;
}

// ----- edge cases -----
/* A small base: one month of need, short terms, a buffer; each edge case changes what it is about. Start Monday
   2027-03-01 unless a case says otherwise; horizon 24. */
function edgeBase(over) {
  const s = {
    v: 1, lang: 'de', presetId: 'custom', rateScenario: 'current', startDate: '2027-03-01', horizon: 24,
    giro: 3000, tg: 20000, tgRate: 2.0, weekly: { on: true, nextDate: '' }, baseRate: 2.5, rateEvents: [],
    need: 1500, needIdx: 0, needStart: '', buffer: 1000, lead: 0, denom: 100,
    tax: { on: false, church: 0, allowance: 1000 }, bankCap: { on: false, cap: 100000 }, trancheCap: { on: false, max: 6 }, naiveReserve: 3, unlimited: false,
    banks: [{ id: 'e-home', name: 'Hausbank' }, { id: 'e-a', name: 'Bank A' }, { id: 'e-b', name: 'Bank B' }], giroBankId: 'e-home',
    products: [
      { id: 'e-p1', bankId: 'e-a', label: '1M', term: 1, rate: 2.6, min: 0, max: 0, conv: 'simple', on: true },
      { id: 'e-p3', bankId: 'e-a', label: '3M', term: 3, rate: 3.0, min: 0, max: 0, conv: 'simple', on: true },
      { id: 'e-p6', bankId: 'e-b', label: '6M', term: 6, rate: 3.2, min: 0, max: 0, conv: 'simple', on: true },
      { id: 'e-p12', bankId: 'e-b', label: '12M', term: 12, rate: 3.4, min: 0, max: 0, conv: 'simple', on: true }],
    existing: [], streams: [], oneoffs: [], overrides: {}, pins: [], stash: {}
  };
  return Object.assign(s, over || {});
}

export function edges(LP) {
  const E = [], add = (id, leads, f) => leads.forEach((lead) => { const s = f(); s.lead = lead; E.push({ set: 'edge', id, lead, state: s }); });
  // check-moves.mjs test 8: a payout after the order date but before the month end pays the deposit ordered just before
  add('moves-test8', [0, 1], () => {
    const s = clone(LP.presets.demo());
    Object.assign(s, { startDate: '2027-01-01', needStart: '2027-02-01', horizon: 14, giro: 1000, tg: 0, tgRate: 1, need: 0, needIdx: 0, buffer: 0, denom: 100,
      bankCap: { on: false }, rateScenario: 'current', rateEvents: [], streams: [], oneoffs: [], pins: [], overrides: {}, tax: { on: false }, tgBankId: 'demo-d', giroBankId: 'demo-home' });
    s.banks.forEach((b) => delete b.cap);
    Object.assign(s.banks.find((b) => b.id === 'demo-a'), { referenceBankId: 'demo-b', outgoingDays: 1 });
    Object.assign(s.banks.find((b) => b.id === 'demo-b'), { referenceBankId: 'demo-d', outgoingDays: 1 });
    s.products = [
      { id: 'p1', bankId: 'demo-a', label: 'Plus', term: 3, rate: 3, min: 100, max: 50000, conv: 'simple', on: true },
      { id: 'p2', bankId: 'demo-c', label: '', term: 1, rate: 2, min: 100, max: 50000, conv: 'simple', on: true },
      { id: 'p3', bankId: 'demo-a', label: 'Kurz', term: 1, rate: 2.5, min: 100, max: 50000, conv: 'simple', on: true }];
    s.existing = [{ id: 'x2', bankId: 'demo-c', label: 'Spät', type: 'festgeld', amount: 10000, rate: 0, maturity: '2027-02-26' }];
    return s;
  });
  // payouts on the last business day of a month (Wed 2027-06-30) and on the penultimate (the order date, Tue 2027-06-29)
  add('payout-last-bd', [0, 1], () => edgeBase({ tg: 4000, existing: [{ id: 'x1', bankId: 'e-a', label: 'L', type: 'festgeld', amount: 25000, rate: 2, maturity: '2027-06-30' }] }));
  add('payout-order-day', [0, 1], () => edgeBase({ tg: 4000, existing: [{ id: 'x1', bankId: 'e-a', label: 'L', type: 'festgeld', amount: 25000, rate: 2, maturity: '2027-06-29' }] }));
  // a payout on the last business day that reaches the current account only after transfer days (route)
  add('payout-route', [0, 1], () => edgeBase({ tg: 4000, banks: [{ id: 'e-home', name: 'Hausbank' }, { id: 'e-a', name: 'Bank A', outgoingDays: 1 }, { id: 'e-b', name: 'Bank B', incomingDays: 1, dayConvention: 'CALENDAR' }],
    existing: [{ id: 'x1', bankId: 'e-a', label: 'L', type: 'festgeld', amount: 25000, rate: 2, maturity: '2027-06-28', procDays: 1 }] }));
  // a salary on the 31st (shorter months: their last day), the need on the 1st
  add('salary-31st', [0, 1, 2], () => edgeBase({ giro: 2000, tg: 6000, need: 2500, streams: [{ id: 's1', name: 'Gehalt', kind: 'income', amount: 2400, freq: 'm', start: '2027-03-31', end: '', idx: 0 }] }));
  // one-offs in the middle of a month, in and out
  add('oneoff-mid', [0, 1, 2], () => edgeBase({ tg: 8000, oneoffs: [{ id: 'o1', date: '2027-08-15', amount: 30000, label: 'Erbe' }, { id: 'o2', date: '2028-02-14', amount: -12000, label: 'Auto' }, { id: 'o3', date: '2027-05-20', amount: 6000, label: 'Bonus' }] }));
  // undated extra income (overrides) and a stream without a start date
  add('undated-income', [0, 1], () => edgeBase({ tg: 8000, overrides: { '2027-05': { extraIn: 15000 }, '2027-11': { extraIn: 8000 }, '2028-01': { extraNeed: 4000 } },
    streams: [{ id: 's1', name: 'Rente', kind: 'income', amount: 900, freq: 'm', start: '', end: '', idx: 0 }, { id: 's2', name: 'Abo', kind: 'other', amount: -120, freq: 'm', start: '', end: '', idx: 0 }] }));
  // pins: payable ones, and one that cannot be paid on its order date
  add('pins', [0, 1], () => edgeBase({ pins: [{ id: 'pin1', month: '2027-05-01', productId: 'e-p6', amount: 5000 }, { id: 'pin2', month: '2027-09-01', productId: 'e-p3', amount: 3000 }] }));
  add('pin-unpayable', [0, 1], () => edgeBase({ tg: 4000, oneoffs: [{ id: 'o1', date: '2027-06-15', amount: 30000, label: 'Erbe' }], pins: [{ id: 'pin1', month: '2027-06-01', productId: 'e-p12', amount: 20000 }] }));
  // tax on, with interest well above the allowance
  add('tax', [0, 1], () => edgeBase({ tg: 150000, need: 2500, startDate: '2027-10-15', tax: { on: true, church: 8, allowance: 1000 }, horizon: 30 }));
  // a credit schedule for the overnight money
  add('credit-quarterly', [0, 1], () => edgeBase({ tg: 60000, payoutFrequency: 'QUARTERLY', nextCreditDate: '2027-04-01' }));
  add('credit-annual', [0], () => edgeBase({ tg: 60000, payoutFrequency: 'ANNUAL', nextCreditDate: '2027-12-31' }));
  // bank limits (own and fallback) and a protection group
  add('bank-limits', [0, 1], () => edgeBase({ tg: 90000, bankCap: { on: true, cap: 30000 }, banks: [{ id: 'e-home', name: 'Hausbank' }, { id: 'e-a', name: 'Bank A', cap: 15000 }, { id: 'e-b', name: 'Bank B' }] }));
  // a limit on the number of new deposits
  add('max-deposits', [0, 1], () => edgeBase({ tg: 60000, trancheCap: { on: true, max: 3 } }));
  // products with minimum amounts above what a month has
  add('min-amounts', [0, 1], () => edgeBase({ tg: 30000, products: [
    { id: 'e-p3', bankId: 'e-a', label: '3M', term: 3, rate: 3.0, min: 10000, max: 0, conv: 'simple', on: true },
    { id: 'e-p12', bankId: 'e-b', label: '12M', term: 12, rate: 3.4, min: 15000, max: 0, conv: 'simple', on: true },
    { id: 'e-p24', bankId: 'e-b', label: '24M', term: 24, rate: 3.6, min: 5000, max: 0, conv: 'annual', on: true }] }));
  // routes: reference banks with transfer days and processing days on the products
  add('routes', [0, 1], () => edgeBase({ tg: 40000, banks: [{ id: 'e-home', name: 'Hausbank' }, { id: 'e-a', name: 'Bank A', referenceBankId: 'e-b', outgoingDays: 2 }, { id: 'e-b', name: 'Bank B', incomingDays: 1, outgoingDays: 1, dayConvention: 'CALENDAR' }],
    products: [
      { id: 'e-p1', bankId: 'e-a', label: '1M', term: 1, rate: 2.6, min: 0, max: 0, conv: 'simple', on: true, procDays: 3 },
      { id: 'e-p3', bankId: 'e-a', label: '3M', term: 3, rate: 3.0, min: 0, max: 0, conv: 'simple', on: true, procDays: 2 },
      { id: 'e-p6', bankId: 'e-b', label: '6M', term: 6, rate: 3.2, min: 0, max: 0, conv: 'simple', on: true, procDays: 5 }] }));
  /* long processing days: prepare's releaseOffsets count them from the raw maturity (a weekend), depositDates from the
     next business day, so some payouts reach the account a month later than the page counts them (e.g. placed 2028-03,
     1 month: due Mon 2028-04-03, 20 weekdays on: 2028-05-01; the page books April) */
  add('procdays-20', [0, 1], () => edgeBase({ startDate: '2027-01-01', horizon: 30, tg: 40000, products: [
    { id: 'e-p1', bankId: 'e-a', label: '1M', term: 1, rate: 3.6, min: 0, max: 0, conv: 'simple', on: true, procDays: 20 },
    { id: 'e-p3', bankId: 'e-a', label: '3M', term: 3, rate: 3.0, min: 0, max: 0, conv: 'simple', on: true, procDays: 21 },
    { id: 'e-p12', bankId: 'e-b', label: '12M', term: 12, rate: 3.4, min: 0, max: 0, conv: 'simple', on: true }] }));
  // annual, compound and quarterly products (coupons, capitalisations)
  add('conventions', [0, 1], () => edgeBase({ tg: 80000, horizon: 36, tax: { on: true, church: 0, allowance: 500 }, products: [
    { id: 'e-q', bankId: 'e-a', label: 'Q', term: 9, rate: 3.0, min: 0, max: 0, conv: 'quarterly', on: true },
    { id: 'e-an', bankId: 'e-b', label: 'A', term: 24, rate: 3.5, min: 0, max: 0, conv: 'annual', on: true },
    { id: 'e-co', bankId: 'e-b', label: 'C', term: 24, rate: 3.4, min: 0, max: 0, conv: 'compound', on: true },
    { id: 'e-p1', bankId: 'e-a', label: '1M', term: 1, rate: 2.6, min: 0, max: 0, conv: 'simple', on: true }] }));
  // the start date in the middle of a month: days before plan month 0, a one-off and a payout in them
  add('start-mid', [0, 1], () => edgeBase({ startDate: '2027-03-17', oneoffs: [{ id: 'o1', date: '2027-03-20', amount: 5000, label: 'früh' }],
    existing: [{ id: 'x1', bankId: 'e-a', label: 'früh', type: 'festgeld', amount: 10000, rate: 2, maturity: '2027-03-25' }, { id: 'x2', bankId: 'e-b', label: 'alt', type: 'festgeld', amount: 8000, rate: 2, maturity: '2027-02-10' }] }));
  // the start on the last days of a year: order dates around Christmas, the first tax year
  add('start-december', [0, 1], () => edgeBase({ startDate: '2027-12-28', tax: { on: true, church: 0, allowance: 0 }, tg: 50000 }));
  // a holding with annual coupons from a known opening date
  add('holding-coupons', [0, 1], () => edgeBase({ existing: [{ id: 'x1', bankId: 'e-b', label: 'J', type: 'festgeld', amount: 40000, rate: 3, maturity: '2028-06-15', startDate: '2024-06-15', conv: 'annual' }] }));
  return E;
}

// ----- the breaker's sets: inputs the random set above does not draw -----
/* A wider random plan: rate scenarios and central-bank steps, protection groups, exact maturity values, minLiq
   overrides, many products and pins (consecutive ones, month 0), start dates on the 1st, a month's last day, a holiday
   or late December, a buffer or an opening balance of 0, months with more going out than coming in, huge one-offs, a
   later need start, credit schedules of every interval with tax, amounts scaled up to a hundredfold. `long`: horizons of
   120 to 360 months. `heavy`: amounts ten to a thousand times, denominations 1 to 1000, 6 to 16 products with large
   minimum amounts. */
function breakerState(rnd, leads, long, heavy) {
  const R = (a, b) => a + rnd() * (b - a), I = (a, b) => Math.floor(R(a, b + 1)), pick = (arr) => arr[Math.floor(rnd() * arr.length)], chance = (p) => rnd() < p;
  const scale = heavy ? pick([10, 100, 100, 1000]) : pick([1, 1, 1, 10, 100]), step = (a, b, s) => Math.round(R(a, b) / s) * s * scale;
  const y0 = pick([2027, 2028, 2029]);
  const startKind = pick(['first', 'last', 'holiday', 'dec', 'any', 'any']);
  let m0 = I(1, 12), d0;
  if (startKind === 'first') d0 = 1;
  else if (startKind === 'last') d0 = dimOf(y0, m0);
  else if (startKind === 'holiday') { const h = pick([[12, 24], [12, 25], [12, 31], [1, 1], [5, 1], [10, 3], [12, 26]]); m0 = h[0]; d0 = h[1]; }
  else if (startKind === 'dec') { m0 = 12; d0 = I(18, 31); }
  else d0 = I(2, dimOf(y0, m0));
  const H = long ? pick([120, 180, 240, 360]) : I(12, 48), first = d0 === 1 ? { y: y0, m: m0 } : addMonths(y0, m0, 1);
  const dateIn = (lo, hi, day) => { const a = addMonths(first.y, first.m, I(lo, hi)); return isoYMD(a.y, a.m, day == null ? I(1, dimOf(a.y, a.m)) : Math.min(day, dimOf(a.y, a.m))); };
  const nb = I(1, 6), banks = [], home = chance(0.7);
  if (home) banks.push({ id: 'b-home', name: 'Hausbank' });
  const groups = chance(0.3) ? ['g1', 'g2'].slice(0, I(1, 2)) : [], gcap = {};
  groups.forEach((g) => { gcap[g] = step(20000, 120000, 5000); });
  for (let i = 0; i < nb; i++) {
    const b = { id: 'b-' + i, name: 'Bank ' + 'ABCDEFG'[i] };
    if (chance(0.3)) b.cap = step(10000, 80000, 5000);
    if (chance(0.35)) { b.outgoingDays = I(0, 3); b.incomingDays = I(0, 3); if (chance(0.3)) b.dayConvention = pick(['CALENDAR', 'WEEKDAY']); }
    if (i > 0 && chance(0.25)) b.referenceBankId = 'b-' + I(0, i - 1);
    if (groups.length && chance(0.6)) { b.groupId = pick(groups); b.groupCap = gcap[b.groupId]; }
    banks.push(b);
  }
  const terms = [1, 2, 3, 4, 6, 9, 12, 18, 24, 36, 48, 60], np = heavy ? I(6, 16) : chance(0.2) ? I(8, 12) : I(1, 6), products = [];
  for (let i = 0; i < np; i++) {
    const term = pick(terms), conv = term > 12 ? pick(['simple', 'annual', 'compound', 'simple']) : term >= 6 && chance(0.2) ? 'quarterly' : 'simple';
    const p = { id: 'p-' + i, bankId: 'b-' + I(0, nb - 1), label: 'P' + i, term, rate: +(R(0.5, 4.5)).toFixed(2), min: heavy ? pick([0, 5000, 10000, 25000, 50000, 100000]) * (chance(0.5) ? scale / 10 : 1) : pick([0, 0, 500, 1000, 5000, 10000]) * (chance(0.5) ? scale : 1), max: pick([0, 0, 10000, 50000, 100000]) * scale, conv, on: true };
    if (chance(0.25)) p.procDays = I(1, 5);
    if (p.max && p.max < p.min) p.max = p.min * 2;
    products.push(p);
  }
  const existing = [], ne = I(0, 4);
  for (let i = 0; i < ne; i++) {
    const near = chance(0.3); // around the first order date: just before or after it
    const mat = near ? (() => { const a = addMonths(first.y, first.m, -1), dd = dimOf(a.y, a.m); return isoYMD(a.y, a.m, Math.max(1, dd - I(0, 5))); })() : dateIn(-1, Math.min(H - 1, 40));
    const x = { id: 'x-' + i, bankId: 'b-' + I(0, nb - 1), label: 'E' + i, type: pick(['festgeld', 'festgeld', 'spar']), amount: step(2000, 60000, 500), rate: +(R(0.5, 3.5)).toFixed(2), maturity: mat };
    if (chance(0.3)) x.procDays = I(1, 3);
    if (chance(0.25)) { x.conv = pick(['annual', 'compound', 'quarterly']); const mt = x.maturity.split('-').map(Number); x.startDate = isoYMD(mt[0] - I(2, 4), mt[1], Math.min(mt[2], 28)); }
    if (chance(0.25)) x.maturityValue = Math.round(x.amount * (1 + R(0, 0.08)) * 100) / 100;
    existing.push(x);
  }
  const streams = [], ns = I(0, 4);
  for (let i = 0; i < ns; i++) {
    const income = chance(0.55), freq = pick(['m', 'm', 'm', 'q', 'y']);
    const s = { id: 's-' + i, name: 'S' + i, kind: income ? 'income' : 'other', amount: income ? step(100, 4000, 50) : -step(50, 2500, 50), freq, start: chance(0.85) ? dateIn(-2, 6, pick([1, 15, 28, 30, 31, null])) : '', end: chance(0.2) ? dateIn(6, H) : '', idx: pick([0, 0, 1, 2]) };
    streams.push(s);
  }
  const oneoffs = [], no = I(0, 4);
  for (let i = 0; i < no; i++) {
    const huge = chance(0.15), a = addMonths(first.y, first.m, I(-1, H - 1));
    const day = pick(['pen', 'last', 'first', 'any']), dd = dimOf(a.y, a.m);
    const d = day === 'last' ? dd : day === 'first' ? 1 : day === 'pen' ? Math.max(1, dd - I(1, 3)) : I(1, dd);
    oneoffs.push({ id: 'o-' + i, date: isoYMD(a.y, a.m, d), amount: (chance(0.5) ? 1 : -1) * (huge ? step(100000, 500000, 1000) : step(1000, 25000, 500)), label: 'O' + i });
  }
  const overrides = {};
  if (chance(0.4)) for (let i = 0, n = I(1, 4); i < n; i++) {
    const a = addMonths(first.y, first.m, I(0, H - 1)), k = `${a.y}-${pad(a.m)}`, w = pick(['in', 'need', 'min', 'min0']);
    overrides[k] = w === 'in' ? { extraIn: step(500, 10000, 100) } : w === 'need' ? { extraNeed: step(500, 8000, 100) } : { minLiq: w === 'min0' ? 0 : step(2000, 20000, 500) };
  }
  const pins = [];
  if (chance(0.35)) {
    const n = I(1, 6), consecutive = chance(0.5); let mi = chance(0.3) ? 0 : I(0, Math.min(H - 1, 10));
    for (let i = 0; i < n && mi < H; i++) {
      const p = pick(products), a = addMonths(first.y, first.m, mi);
      pins.push({ id: 'pin-' + i, month: isoYMD(a.y, a.m, 1), productId: p.id, amount: Math.max(p.min, step(500, 20000, 100)) });
      mi += consecutive ? 1 : I(1, 6);
    }
  }
  const s0zero = chance(0.12);
  const st = {
    v: 1, lang: 'de', presetId: 'custom', rateScenario: 'current', startDate: isoYMD(y0, m0, d0), horizon: H,
    giro: s0zero ? 0 : step(0, 20000, 500), tg: s0zero ? 0 : step(0, 100000, 1000), tgRate: chance(0.1) ? 0 : +(R(0.5, 3.5)).toFixed(2), weekly: { on: true, nextDate: '' }, baseRate: 2.5, rateEvents: [],
    need: step(0, 4000, 50), needIdx: pick([0, 2, 3]), needStart: chance(0.3) ? dateIn(1, Math.min(12, H - 1), pick([1, 15])) : '', buffer: chance(0.35) ? 0 : step(0, 8000, 500), lead: pick(leads), denom: heavy ? pick([1, 10, 50, 500, 1000]) : pick([1, 100, 100, 500, 1000]),
    tax: { on: chance(0.35), church: pick([0, 8, 9]), allowance: pick([0, 1000, 2000]) }, bankCap: { on: chance(0.2), cap: step(20000, 100000, 5000) }, trancheCap: { on: chance(0.15), max: I(1, 8) },
    naiveReserve: 3, unlimited: false, banks, products, existing, streams, oneoffs, overrides, pins, stash: {}
  };
  if (s0zero && !streams.some((s) => s.amount > 0)) streams.push({ id: 's-in', name: 'Lohn', kind: 'income', amount: step(1000, 5000, 100), freq: 'm', start: dateIn(0, 0, pick([1, 28, 31])), end: '', idx: 0 });
  if (chance(0.4)) {
    st.rateScenario = pick(['events', 'fall2028', 'rise', 'inverse', 'events']);
    for (let i = 0, n = I(1, 3); i < n; i++) st.rateEvents.push({ id: 'ev' + i, date: dateIn(0, H - 1, pick([1, 15, null])), change: pick([-0.5, -0.25, 0.25, 0.5, -1]) });
  }
  if (home) st.giroBankId = 'b-home';
  if (chance(0.35)) { st.payoutFrequency = pick(['MONTHLY', 'QUARTERLY', 'ANNUAL']); st.nextCreditDate = dateIn(-1, 11, pick([1, 15, 31, null])); }
  return st;
}

export function breaker(LP, { seed = 1, count = 100, leads = [0, 1, 2, 3], long = false, heavy = false } = {}) {
  const out = [];
  for (let i = 0; i < count; i++) {
    let st = null;
    for (let k = 0; k < 50 && !st; k++) {
      const cand = breakerState(mulberry32(seed * 7919 + i * 131 + k * 17 + (long ? 5 : 0) + (heavy ? 3 : 0)), leads, long, heavy);
      try { const c = clone(cand); LP.core.syncBanks(c); LP.core.checkPlan(c); LP.core.prepare(c); st = cand; } catch (e) { /* drawn again */ }
    }
    if (st) out.push({ set: long ? 'long' : heavy ? 'heavy' : 'breaker', id: `${heavy ? 'h' : 'b'}${seed}-${String(i).padStart(3, '0')}`, lead: st.lead, state: st });
  }
  return out;
}

/* Named cases aimed at the two rules: where the model's day interest and the simulator's differ (days below zero), a
   credit schedule on top of that, large amounts against relative tolerances, pins whose cover is decided by cents. */
export function attack(LP) {
  const E = [], add = (id, leads, f) => leads.forEach((lead) => { const s = f(); s.lead = lead; E.push({ set: 'attack', id, lead, state: s }); });
  const salary = (amount, day) => ({ id: 's-sal', name: 'Gehalt', kind: 'income', amount, freq: 'm', start: '2027-03-' + pad(day), end: '', idx: 0 });
  // the need leaves on the 1st and the salary comes on the last day: the pool is below zero most days of the early months
  // (the model charges those days, the simulator counts them as 0); a large one-off later is the money worth placing
  const negDays = (over) => edgeBase(Object.assign({ giro: 500, tg: 0, need: 3000, buffer: 0, streams: [salary(3300, 31)],
    oneoffs: [{ id: 'o-big', date: '2027-09-10', amount: 80000, label: 'Erbe' }], horizon: 36 }, over));
  add('negdays', [0, 1], () => negDays({}));
  add('negdays-credit-q', [0, 1], () => negDays({ payoutFrequency: 'QUARTERLY', nextCreditDate: '2027-06-30' }));
  add('negdays-credit-m', [0, 1], () => negDays({ payoutFrequency: 'MONTHLY', nextCreditDate: '2027-03-31' }));
  add('negdays-credit-a', [0], () => negDays({ payoutFrequency: 'ANNUAL', nextCreditDate: '2027-12-31' }));
  add('negdays-tax', [0, 1], () => negDays({ tax: { on: true, church: 0, allowance: 0 } }));
  // the same at a hundred times the amounts
  const big = (s) => { s.giro *= 100; s.tg *= 100; s.need *= 100; s.buffer *= 100; s.streams.forEach((x) => { x.amount *= 100; }); s.oneoffs.forEach((x) => { x.amount *= 100; }); (s.existing || []).forEach((x) => { x.amount *= 100; }); (s.pins || []).forEach((x) => { x.amount *= 100; }); s.denom = 1; return s; };
  add('big-lead0', [0, 1], () => big(edgeBase({ tg: 30000, buffer: 0, streams: [salary(2000, 31)], oneoffs: [{ id: 'o1', date: '2027-06-29', amount: 20000, label: 'a' }] })));
  add('big-payouts', [0, 2], () => big(edgeBase({ tg: 6000, buffer: 0, existing: [{ id: 'x1', bankId: 'e-a', label: 'L', type: 'festgeld', amount: 40000, rate: 2, maturity: '2027-06-30' }, { id: 'x2', bankId: 'e-b', label: 'M', type: 'festgeld', amount: 25000, rate: 2, maturity: '2027-09-29' }] })));
  // a pin whose order-date money is close to the pin: the simulator and the model decide by cents whether it is covered
  const pinTight = (gap) => edgeBase({ giro: 0, tg: 6000, need: 1500, buffer: 0, streams: [salary(1500, 31)],
    pins: [{ id: 'pin1', month: '2027-06-01', productId: 'e-p3', amount: 6000 + gap }], oneoffs: [{ id: 'o1', date: '2027-04-10', amount: 30000, label: 'x' }] });
  add('pin-tight-minus', [0, 1], () => pinTight(-5));
  add('pin-tight-plus', [0, 1], () => pinTight(5));
  add('pin-tight-zero', [0, 1], () => pinTight(0));
  // a pin covered by the simulator but charged by the model for days below zero before its order date
  add('pin-negdays', [0, 1], () => negDays({ pins: [{ id: 'pin1', month: '2027-12-01', productId: 'e-p12', amount: 75000 }] }));
  // consecutive pins from month 0, the first beside holdings that arrive just before and just after the first order date
  add('pins-run', [0, 1, 2, 3], () => edgeBase({ startDate: '2027-03-01', tg: 9000, buffer: 500,
    existing: [{ id: 'x1', bankId: 'e-a', label: 'v', type: 'festgeld', amount: 8000, rate: 2, maturity: '2027-02-25' }, { id: 'x2', bankId: 'e-b', label: 'n', type: 'festgeld', amount: 8000, rate: 2, maturity: '2027-03-02' }],
    pins: [0, 1, 2, 3, 4].map((i) => ({ id: 'pin' + i, month: '2027-' + pad(3 + i) + '-01', productId: i % 2 ? 'e-p1' : 'e-p3', amount: 4000 })) }));
  // start dates: on a holiday, on the last day of a month, on 31 December; order dates around Christmas; February
  add('start-dec31', [0, 1, 2], () => edgeBase({ startDate: '2027-12-31', tg: 40000, tax: { on: true, church: 0, allowance: 0 }, streams: [salary(1200, 30)] }));
  add('start-dec24', [0, 1], () => edgeBase({ startDate: '2027-12-24', tg: 40000, payoutFrequency: 'ANNUAL', nextCreditDate: '2027-12-31', tax: { on: true, church: 0, allowance: 0 } }));
  add('start-lastday', [0, 1], () => edgeBase({ startDate: '2027-04-30', tg: 25000, oneoffs: [{ id: 'o1', date: '2027-04-30', amount: 10000, label: 'x' }] }));
  add('start-feb', [0, 1, 3], () => edgeBase({ startDate: '2028-02-29', tg: 25000, streams: [salary(1800, 29)] }));
  // nothing at the start, income only
  add('s0-zero', [0, 1], () => edgeBase({ giro: 0, tg: 0, buffer: 0, need: 1000, streams: [salary(2500, 28)] }));
  // a need start later than the plan start, a minLiq override of 0 and a high one, a stretch of rent without income
  add('needstart-minliq', [0, 1, 2], () => edgeBase({ tg: 30000, needStart: '2027-09-15', overrides: { '2027-06': { minLiq: 0 }, '2027-11': { minLiq: 25000 }, '2028-01': { extraNeed: 9000 } },
    streams: [{ id: 's-o', name: 'Miete', kind: 'other', amount: -2200, freq: 'm', start: '2027-05-01', end: '2027-12-31', idx: 0 }] }));
  // a protection group, central-bank steps and the 'events' scenario
  add('groups-events', [0, 1], () => edgeBase({ tg: 120000, rateScenario: 'events', rateEvents: [{ id: 'e1', date: '2027-07-01', change: -0.5 }, { id: 'e2', date: '2028-01-15', change: 0.75 }],
    banks: [{ id: 'e-home', name: 'Hausbank' }, { id: 'e-a', name: 'Bank A', groupId: 'g', groupCap: 50000 }, { id: 'e-b', name: 'Bank B', groupId: 'g', groupCap: 50000 }] }));
  // an exact maturity value and a holding paying on an order date
  add('exact-value', [0, 1], () => edgeBase({ tg: 3000, existing: [{ id: 'x1', bankId: 'e-a', label: 'X', type: 'festgeld', amount: 20000, rate: 2, maturity: '2027-05-27', maturityValue: 20517.33 }] }));
  // the pin guard and the simulator disagree: the model charges the days below zero and calls the pin open, the simulator
  // covers it by 10 €; a 1-month deposit at 6 % then takes the pin's money across its order date (page: plan rejected)
  add('pinguard-mismatch', [0], () => { const s = negDays({ pins: [{ id: 'pin1', month: '2027-12-01', productId: 'e-p12', amount: 80116.21 }] });
    s.products.find((p) => p.id === 'e-p1').rate = 6; return s; });
  // income short of the need: the rule's search reaches one month less than the day plan repaired by hand
  add('decline', [0], () => edgeBase({ giro: 0, tg: 20100, need: 3000, buffer: 0, streams: [salary(2500, 31)], horizon: 60 }));
  // an open pin in a month whose order date is below zero: the app warns, the yardstick counts a chosen violation
  add('openpin-neg', [0], () => edgeBase({ giro: 0, tg: 0, need: 3000, buffer: 0, streams: [salary(3300, 31)], horizon: 24,
    pins: [{ id: 'pin1', month: '2027-06-01', productId: 'e-p3', amount: 500 }] }));
  // a pin its order date's money does not cover, tens of millions on the account in whole euros: the level of
  // its row (pinGuard) lies 1e-7 of the money below it, more than the cent verify allows (page: plan rejected)
  const pinSlack = (m) => edgeBase({ giro: 0, tg: m, tgRate: 0, need: 0, buffer: 0, denom: 1, horizon: 12,
    oneoffs: [{ id: 'o1', date: '2027-08-31', amount: m / 5, label: 'late' }], pins: [{ id: 'pin1', month: '2027-09-01', productId: 'e-p12', amount: m * 1.2 }] });
  add('pin-slack-20m', [0], () => pinSlack(20e6));
  add('pin-slack-50m', [0], () => pinSlack(50e6));
  // savings running down with only 4- and 5-year products: the model misses the simulator's hint by the days below zero
  // and no deposit can help (the search below a missed hint, optimize.js hintMiss)
  const declineAt = (tg, products) => edgeBase(Object.assign({ giro: 0, tg, need: 3000, buffer: 0, streams: [salary(2500, 31)], horizon: 60 }, products ? { products } : {}));
  add('hint-long-products', [0], () => declineAt(19042, [{ id: 'e-p48', bankId: 'e-a', label: '4J', term: 48, rate: 3.6, min: 0, max: 0, conv: 'annual', on: true },
    { id: 'e-p60', bankId: 'e-b', label: '5J', term: 60, rate: 3.8, min: 0, max: 0, conv: 'annual', on: true }]));
  // the same with products whose minimum exceeds the savings: the LP reaches the hint, the integer search does not, and
  // the result's T is one month below the plan without deposits (the page shows the simulator's T*); day interest alone too
  add('hint-min-amounts', [0], () => { const s = declineAt(19042); s.products.forEach((p) => { p.min = 25000; }); return s; });
  return E;
}
