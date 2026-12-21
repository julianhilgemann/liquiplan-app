#!/usr/bin/env node
// v35.3 quality regression against the six v35.2 reference results. Full-result hashes intentionally differ.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import vm from 'node:vm';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(resolve(root,p),'utf8');
const sha = s => createHash('sha256').update(s).digest('hex');
const html = read('dist/index.html');
function script(id) { const m = html.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)</script>')); assert.ok(m,id); return m[1]; }
const context = vm.createContext({});
vm.runInContext(['src-core','src-presets','src-solver','src-fiforev'].map(script).join('\n'), context);
const LP = context.LP;
assert.equal(LP.fifoRev.version,35.3);
assert.equal(typeof LP.solve.optimize,'function');
assert.equal(sha(read('src/core/presets.js')), 'dcd01dfd328e95957ed8bd72e3e03169f88d26bbf7f09079622d4c5c382151f6','upstream preset source changed; review demo baseline before updating this hash');
const demo = LP.presets.demo();
assert.equal(demo.banks.length,5); assert.equal(demo.products.length,9); assert.equal(demo.existing.length,3);
const cases = JSON.parse(read('scripts/fixtures/fiforev-v35.2-inputs.json'));
for (const {id,input,expected} of cases) {
  const result = LP.fifoRev.plan(input);
  assert.ok(result.runway>=expected.runway,id+' runway quality');
  if(result.runway===expected.runway)assert.ok(result.interest>=expected.interestCents,id+' realized interest quality');
  assert.ok(result.search.diagnostics.computation.searchLedgerDays<=result.search.diagnostics.computation.ledgerDayBudget,id+' work budget');
  assert.equal(result.reconciliation,0,id+' conservation');
  assert.equal(result.errors.length,0,id+' replay errors');
  console.log(`ok ${id}: ${result.runway} months, ${result.interest} cents interest, ${result.actions.length} internal actions`);
}
assert.throws(()=>LP.fifoRev.plan({}),/valid date|Missing|Bank0|Monthly need/);
console.log(`${cases.length} runway/interest reference cases passed; invalid input rejected; upstream demo unchanged.`);

// ---------- placementRounding (issue 20): CENTS, the default, or CEILING (whole currency units) ----------
const plan = (input, mode) => LP.fifoRev.plan(mode ? { ...input, placementRounding: mode } : input);
const firstLegs = r => r.actions.filter(a => a.kind === 'chain').map(a => a.legs[0]);
const strip = r => { const x = { ...r }; delete x.placementRounding; return JSON.stringify(x); };
// One withdrawal of 10,000.00 on 1 August 2027, a six-month deposit at Bank A; the opening cash pays for it.
function small({ cash = 10000, need = 10000, products } = {}) {
  const overrides = []; for (let k = 0; k < 12; k++) { const d = new Date(Date.UTC(2027, k, 1)).toISOString().slice(0, 10); overrides.push({ id: 'n' + k, date: d, amount: d === '2027-08-01' ? need : 0 }); }
  return { planningStartDate: '2027-01-01', monthlyNeed: 1, inflationPercent: 0, horizonMonths: 12, searchBudget: 0, minBank0Transfer: 1, overrides,
    banks: [{ id: 'bank0', name: 'Bank0', openingCash: cash, dayConvention: 'WEEKDAY' }, { id: 'a', name: 'Bank A', openingCash: 0, dayConvention: 'WEEKDAY', referenceBankId: 'bank0' }],
    products: products || [{ id: 'p6', bankId: 'a', name: 'Six', termMonths: 6, ratePercent: 3, minDeposit: 1000, maxDeposit: null }] };
}
const six = (min, max) => [{ id: 'p6', bankId: 'a', name: 'Six', termMonths: 6, ratePercent: 3, minDeposit: min, maxDeposit: max }];
let rn = 0; const rok = name => console.log('ok rounding ' + (++rn) + ' ' + name);
{
  assert.equal(LP.fifoRev.normalize(small()).placementRounding, 'CENTS');
  assert.throws(() => plan(small(), 'NEAREST'), /Invalid placement rounding mode/);
  for (const { id, input } of cases) {
    const a = plan(input), b = plan(input, 'CENTS');
    assert.equal(a.placementRounding, 'CENTS', id); assert.equal(strip(a), strip(b), id + ': CENTS is the default');
    assert.equal(a.placementRoundingSummary, undefined, id); assert.equal(a.search.diagnostics.placementRoundingFallbacks, undefined, id);
  }
  rok('CENTS is the default, gives the same result as before when named, and other modes are refused');
}
{
  const c = plan(small()), w = plan(small(), 'CEILING'), lc = firstLegs(c)[0], lw = firstLegs(w)[0];
  assert.equal(lc.principal, 985223); assert.equal(lw.principal, 985300, 'the smallest whole euro amount whose payout covers 10,000.00 plus one cent');
  assert.ok(lw.final >= 1000001 && lw.final - 1000001 < 100 * 1.03);
  assert.deepEqual(JSON.parse(JSON.stringify(w.placementRoundingSummary)), { placements: 1, wholeUnits: 1, notWhole: [], fallbacks: [] });
  assert.ok(w.assumptions.some(x => x.startsWith('Placement rounding: round up to whole currency unit.')));
  // the overflow matures with the contract: its interest is in the maturity booked in the ledger and stays as cash
  const due = w.ledger.find(e => e.type === 'local maturity available' && e.positionId === lw.id);
  assert.equal(due.amount, lw.final);
  const extra = (lw.final - lw.principal) - (lc.final - lc.principal);
  assert.ok(extra >= 1, 'interest on the overflow'); assert.equal(w.interest - c.interest, extra);
  assert.equal(w.monthly[7].after - c.monthly[7].after, extra, 'the overflow and its interest are carried forward as cash');
  assert.equal(w.runway, 12); assert.equal(w.gaps.length, 0); assert.equal(w.reconciliation, 0); assert.equal(w.errors.length, 0);
  rok('a whole-unit ceiling covers the target; the overflow and its interest mature into cash and are in the ledger');
}
{
  // maximum below the ceiling: the largest allowed whole unit (5,000.00, not the maximum 5,000.50)
  let w = plan(small({ products: six(1000, 5000.5) }), 'CEILING');
  assert.ok(firstLegs(w).every(l => l.principal % 100 === 0)); assert.equal(firstLegs(w)[0].principal, 500000);
  assert.deepEqual(JSON.parse(JSON.stringify(w.search.diagnostics.placementRoundingFallbacks.map(f => [f.fallback, f.reason, f.principal]))), [['floor', 'maxDeposit', 500000]]);
  // no whole unit between the minimum 1,000.10 and the maximum 1,000.50: cents
  w = plan(small({ cash: 5000, need: 1010, products: six(1000.1, 1000.5) }), 'CEILING');
  assert.equal(firstLegs(w)[0].principal, 100010); assert.equal(w.placementRoundingSummary.notWhole.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(w.search.diagnostics.placementRoundingFallbacks.map(f => [f.fallback, f.reason]))), [['cents', 'maxDeposit']]);
  rok('maximum deposit: the largest allowed whole unit, then cents, each recorded');
}
{
  // 9,852.50 of cash: the ceiling 9,853.00 does not fit, the floor 9,852.00 does; the 0.50 left pays the rest of the withdrawal
  let c = plan(small({ cash: 9852.5 })), w = plan(small({ cash: 9852.5 }), 'CEILING');
  assert.equal(firstLegs(w)[0].principal, 985200);
  assert.deepEqual(JSON.parse(JSON.stringify(w.search.diagnostics.placementRoundingFallbacks.map(f => [f.fallback, f.reason, f.centsCover]))), [['floor', 'available', true]]);
  assert.equal(w.monthly[7].gap, 0); assert.equal(c.monthly[7].gap, 0);
  // 1,000.37 of cash and a minimum of 1,000.10: no whole unit fits, cents
  w = plan(small({ cash: 1000.37, need: 1010, products: six(1000.1, null) }), 'CEILING');
  assert.equal(firstLegs(w)[0].principal, 100010);
  assert.deepEqual(JSON.parse(JSON.stringify(w.search.diagnostics.placementRoundingFallbacks.map(f => [f.fallback, f.reason]))), [['cents', 'available']]);
  rok('available cash: the floor, then cents, each recorded');
}
{
  // a minimum of 1,000.50 above the need: the minimum's own ceiling, 1,001.00
  const w = plan(small({ need: 1010, products: six(1000.5, null) }), 'CEILING');
  assert.equal(firstLegs(w)[0].principal, 100100); assert.equal(w.search.diagnostics.placementRoundingFallbacks, undefined);
  rok('minimum deposit: kept, and rounded up to a whole unit');
}
{
  // only a three-month product: two legs; the first is whole, the second is the first one's payout
  const w = plan(small({ products: [{ id: 'p3', bankId: 'a', name: 'Three', termMonths: 3, ratePercent: 3, minDeposit: 1000, maxDeposit: null }] }), 'CEILING');
  const a = w.actions.find(x => x.kind === 'chain'); assert.equal(a.legs.length, 2);
  assert.equal(a.legs[0].principal, 985200); assert.equal(a.legs[1].principal, a.legs[0].final); assert.notEqual(a.legs[1].principal % 100, 0);
  assert.equal(w.placementRoundingSummary.wholeUnits, 1);
  rok('two legs: the first leg is rounded, the second is the first payout');
}
{
  // an increment of 0.30: the unit is 3.00, the least common multiple of the increment and one currency unit
  const w = plan(small({ products: [{ id: 'p6', bankId: 'a', name: 'Six', termMonths: 6, ratePercent: 3, minDeposit: 1000, maxDeposit: null, increment: 0.3 }] }), 'CEILING');
  assert.equal(firstLegs(w)[0].principal, 985500); assert.equal(w.placementRoundingSummary.wholeUnits, 1);
  rok('a product increment: rounded up to the common multiple of the increment and one unit');
}
for (const { id, input } of cases) {
  const c = plan(input), w = plan(input, 'CEILING');
  assert.equal(w.errors.length, 0, id); assert.equal(w.reconciliation, 0, id);
  const s = w.placementRoundingSummary, byId = new Map(w.actions.map(a => [a.legs?.[0].id, a]));
  assert.equal(s.placements, firstLegs(w).length, id);
  // a first leg that is not whole reinvests a payout (built from a second leg), or comes from a cents fallback
  for (const l of s.notWhole) assert.equal(l.reason, byId.get(l.id).reinvested ? 'payout' : 'cents', id + ': ' + l.id);
  assert.ok(s.notWhole.filter(l => l.reason === 'cents').length <= s.fallbacks.filter(f => f.fallback === 'cents').length, id + ': a principal in cents without a fallback');
  // nothing that was met with cents is missed with the ceiling
  const met = new Map(c.monthly.map(x => [x.id, x.gap])); for (const x of w.monthly) assert.ok(met.get(x.id) > 0 || x.gap === 0, id + ': withdrawal ' + x.id);
  const chk = new Map(c.fundingChecks.map(x => [x.id, x.gap])); for (const x of w.fundingChecks) assert.ok((chk.get(x.id) ?? 0) > 0 || x.gap === 0, id + ': checkpoint ' + x.id);
  const caps = new Set(c.capFlags.map(x => x.id)); for (const x of w.capFlags) assert.ok(caps.has(x.id), id + ': cap ' + x.id);
  console.log(`ok rounding ${id}: ${s.wholeUnits} of ${s.placements} first legs whole, ${s.fallbacks.length} fallbacks; runway ${c.runway} → ${w.runway}`);
}
console.log(rn + ' placement rounding checks passed; the reference cases planned with CEILING keep every withdrawal, checkpoint and cap.');
