#!/usr/bin/env node
// Pure Node regression checks for the bank input model. No browser or network required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['src/core/core.js','src/core/presets.js','src/solver/model.js','src/app/sim.js'];
const loadWith = (read, extra = []) => {
  const ctx = vm.createContext({});
  for (const f of FILES.concat(extra)) vm.runInContext(read(f),ctx,{filename:f});
  return ctx.LP;
};
const load = (dir, extra) => loadWith(f => readFileSync(resolve(dir,f),'utf8'), extra);
// Release 1.6 (697ed1e): a plan that uses none of the fields added since must be calculated exactly as there.
// Its sources come from a checkout given as the first argument, else from git; without either those tests are skipped.
const REF16 = '697ed1e';
function load16() {
  if (process.argv[2]) return load(process.argv[2]);
  try { return loadWith(f => execFileSync('git', ['show', REF16 + ':' + f], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); }
  catch { return null; }
}
// this build also loads FIFORev's engine and adapter: a plan that an import accepts must get through them as well
const LP = load(root, ['src/solver/fiforev.js', 'src/solver/fiforev-adapter.js']), C = LP.core, M = LP.model, S = LP.sim, old = load16();
const plain = x => JSON.parse(JSON.stringify(x));
const copy = plain;
// Fields added since 1.6 may appear in the output; every field 1.6 had must be identical, numbers to the last bit.
const legacyView = (value, old) => old !== null && typeof old === 'object'
  ? (Array.isArray(old) ? value.map((x, i) => legacyView(x, old[i])) : Object.fromEntries(Object.keys(old).map(k => [k, legacyView(value[k], old[k])])))
  : value;
const assertSame16 = (old, next, label) => { const a = plain(old); assert.deepEqual(legacyView(plain(next), a), a, label); };
let n = 0;
function test(name, fn) { fn(); n++; console.log('ok  ' + name); }
const state = () => ({startDate:'2027-01-01', horizon:12, giro:200000, tg:0, tgRate:0, need:0, needIdx:0, lead:0, denom:100, buffer:0,
  bankCap:{on:true,cap:10000}, products:[{id:'p1',bank:'A',term:6,rate:3,min:100},{id:'p2',bank:'A',term:12,rate:3,min:100},{id:'p3',bank:'B',term:6,rate:3,min:100}],
  existing:[{id:'e1',bank:'A',amount:2000,rate:1,maturity:'2027-07-01'}], pins:[]});
test('legacy names become unique banks, retaining product order and holding terms', () => {
  const s = state(), before = copy(s); C.syncBanks(s);
  assert.equal(s.banks.length,2); assert.equal(s.products[0].bankId,s.products[1].bankId); assert.equal(s.existing[0].bankId,s.products[0].bankId);
  assert.equal(s.existing[0].rate,before.existing[0].rate); assert.deepEqual(s.products.map(p=>p.id),before.products.map(p=>p.id));
  const snapshot = copy(s); C.syncBanks(s); assert.deepEqual(copy(s),snapshot);
});
test('stable IDs survive renaming, reordering and JSON roundtrip', () => {
  const s=state(); C.syncBanks(s); const id=s.products[0].bankId; s.banks.find(b=>b.id===id).name='A renamed'; s.banks.reverse(); C.syncBanks(s);
  const r=copy(s); C.syncBanks(r); assert.equal(r.products[0].bankId,id); assert.equal(r.products[0].bank,'A renamed'); assert.equal(r.existing[0].bank,'A renamed');
});
test('holdings retain their contractual rate after a product rate change',()=>{
  const s=state(); C.syncBanks(s); s.products[0].rate=9; C.syncBanks(s); assert.equal(s.existing[0].rate,1);
});
test('individual caps override both lower and higher global caps',()=>{
  const s=state(); C.syncBanks(s); s.banks[0].cap=15000; s.banks[1].cap=5000;
  const p=C.prepare(s); assert.equal(C.bankLimit(p,'A'),15000); assert.equal(C.bankLimit(p,'B'),5000);
});
test('undefined / null cap falls back; disabled or undefined global cap means uncapped',()=>{
  const s=state(); C.syncBanks(s); s.banks[0].cap=null;
  assert.equal(C.bankLimit(C.prepare(s),'A'),10000); s.bankCap.on=false;
  assert.equal(C.bankLimit(C.prepare(s),'A'),null); s.bankCap={on:true}; assert.equal(C.bankLimit(C.prepare(s),'A'),null);
  assert.equal(C.hasBankCaps(C.prepare(s)),false);
});
test('explicit zero cap is real, including with global cap disabled',()=>{
  const s=state(); C.syncBanks(s); s.bankCap.on=false; s.banks[0].cap=0;
  const p=C.prepare(s); assert.equal(C.bankLimit(p,'A'),0); assert.equal(C.bankLimit(p,'B'),null); assert.equal(C.hasBankCaps(p),true);
});
test('invalid cap, duplicate name, dangling bank ID fail migration',()=>{
  let s=state(); C.syncBanks(s); s.banks[0].cap=-1; assert.throws(()=>C.syncBanks(s),/Invalid bank cap/);
  s=state(); C.syncBanks(s); s.banks[1].name='A'; assert.throws(()=>C.syncBanks(s),/Duplicate/);
  s=state(); C.syncBanks(s); s.products[0].bankId='missing'; assert.throws(()=>C.syncBanks(s),/Unknown bank ID/);
});
test('model and verifier aggregate same-bank products and existing holdings, with per-bank caps',()=>{
  const s=state(); C.syncBanks(s); s.banks[0].cap=15000; s.banks[1].cap=5000; const p=C.prepare(s);
  const model=M.buildModel(p,5,{obj:'none',integer:false,allowBeyond:true});
  const ci=model.meta.capInfo, a=ci.names.indexOf('A'), b=ci.names.indexOf('B');
  assert.equal(ci.caps[a],15000); assert.equal(ci.caps[b],5000);
  const rowA=model.rows.find(r=>r.name==='k'+a+'_0'), rowB=model.rows.find(r=>r.name==='k'+b+'_0');
  assert.equal(rowA.ub,130); assert.equal(rowA.idx.length,2); assert.equal(rowB.ub,50);
  const ok=[{t:0,k:p.products.find(q=>q.id==='p1').k,amount:9000},{t:0,k:p.products.find(q=>q.id==='p2').k,amount:4000},{t:0,k:p.products.find(q=>q.id==='p3').k,amount:5000}];
  assert.equal(S.verify(p,{T:5,placements:ok,integer:true}).ok,true);
  const bad=copy(ok); bad[1].amount+=100; bad[2].amount+=100;
  assert.deepEqual(plain(S.verify(p,{T:5,placements:bad,integer:true}).errors.filter(e=>e.code==='bankcap').map(e=>e.bank)).sort(),['A','B']);
  const x=new Float64Array(model.cols.length); bad.forEach(p=>{const c=model.meta.cands.find(c=>c.t===p.t&&c.k===p.k);x[c.col]=p.amount/100;});
  assert.deepEqual(plain(M.capViolations(model,x)).sort(),['A|0','B|0']);
});
test('unlimited bank gets no constraint rows, zero-cap bank gets zero headroom',()=>{
  const s=state(); C.syncBanks(s); s.bankCap.on=false; s.banks[0].cap=0; const p=C.prepare(s), model=M.buildModel(p,5,{obj:'none',integer:false,allowBeyond:true});
  const ci=model.meta.capInfo; assert.equal(ci.names.includes('B'),false); assert.equal(model.rows.find(r=>r.name==='k'+ci.names.indexOf('A')+'_0').ub,0);
  assert.equal(S.verify(p,{T:5,placements:[{t:0,k:p.products.find(q=>q.id==='p3').k,amount:100000}],integer:true}).ok,true);
  assert.equal(S.verify(p,{T:5,placements:[{t:0,k:p.products.find(q=>q.id==='p1').k,amount:100}],integer:true}).errors.some(e=>e.code==='bankcap'),true);
});
test('pinned and existing commitments retain legacy treatment',()=>{
  const s=state(); C.syncBanks(s); s.banks[0].cap=1000; s.pins=[{id:'pin',productId:'p1',month:'2027-01',amount:1000}]; const p=C.prepare(s);
  assert.equal(S.verify(p,{T:5,placements:[],integer:true}).ok,true);
  assert.equal(S.verify(p,{T:5,placements:[{t:0,k:p.products.find(q=>q.id==='p1').k,amount:100}],integer:true}).errors.some(e=>e.code==='bankcap'),true);
});
test('all built-in presets prepare and simulate identically before and after migration',()=>{
  for(const id of LP.presetIds){ const s=LP.presets[id](), p=C.prepare(s), v=plain(S.run(p,[])); C.syncBanks(s); assert.deepEqual(plain(C.prepare(s)),plain(p),id); assert.deepEqual(plain(S.run(C.prepare(s),[])),v,id); }
});
// Comparison with release 1.6 (see load16): input preparation, every model row and column, and the simulator. Since
// then overnight interest is counted by the day and the order rule holds at every lead; with the overnight rate at 0 on
// both sides (zeroOv, after prepare) neither changes a figure, so everything else must still be as in 1.6, to the bit.
const zeroOv = (p) => { p.rTG = p.rTG.map(() => 0); return p; };
function test16(name, fn) { if (old) test(name, fn); else console.log('skip ' + name + ' (no 1.6 sources: pass a checkout of ' + REF16 + ')'); }
const OPTS16 = [{obj:'wealth',integer:true,allowBeyond:true},{obj:'wealth',integer:true,allowBeyond:true,nativeSemi:true},{obj:'wealth',integer:false,allowBeyond:true},
  {obj:'none',integer:false,allowBeyond:false},{obj:'term',integer:true,allowBeyond:true,wealthMin:1000},{obj:'slack',integer:false},{obj:'wealth',integer:true,allowBeyond:true,maxNew:3}];
test16('legacy presets: original and new model rows, columns and cash simulation identical',()=>{
  for(const id of ['g','ruhestand','zinsfalle']) for(const on of [false,true]){
    const s=LP.presets[id](); s.bankCap={on,cap:100000}; const p0=zeroOv(old.core.prepare(copy(s))); C.syncBanks(s); const p1=zeroOv(C.prepare(s));
    const a=old.model.buildModel(p0,11,{obj:'wealth',integer:true,allowBeyond:true}), b=M.buildModel(p1,11,{obj:'wealth',integer:true,allowBeyond:true});
    assert.deepEqual(plain(b.rows),plain(a.rows),id+' rows '+on); assert.deepEqual(plain(b.cols),plain(a.cols),id+' cols '+on); assertSame16(old.sim.run(p0,[]),S.run(p1,[]),id+' cash '+on);
  }
});
test16('legacy original inputs: model and both baseline simulators agree across scenarios, with and without global caps',()=>{
  for(const id of ['g','ruhestand','zinsfalle']) for(const scenario of old.core.scenariosFor(old.presets[id]())) for(const on of [false,true]){
    const s=old.presets[id](); s.bankCap={on,cap:100000}; const legacy=copy(s); C.syncBanks(s);
    const p0=zeroOv(old.core.prepare(legacy,{rateScenario:scenario})), p1=zeroOv(C.prepare(s,{rateScenario:scenario}));
    const T=Math.min(p0.H-1,36), opts={obj:'wealth',integer:true,allowBeyond:true};
    for(const nativeSemi of [false,true]){
      const a=old.model.buildModel(p0,T,{...opts,nativeSemi}),b=M.buildModel(p1,T,{...opts,nativeSemi});
      assert.deepEqual(plain(b.rows),plain(a.rows),id+' '+scenario+' rows '+on);
      assert.deepEqual(plain(b.cols),plain(a.cols),id+' '+scenario+' cols '+on);
    }
    for(const fn of ['allTagesgeld','naive']) assertSame16(old.sim[fn](p0),S[fn](p1),id+' '+scenario+' '+fn+' '+on);
  }
});
test16('every shipped example, scenario and model variant: prepared inputs, model, simulator and verifier as in 1.6, to the bit',()=>{
  const ids=[...new Set(['g',...old.presetIds,...LP.presetIds])];
  for(const id of ids) for(const scenario of old.core.scenariosFor(old.presets[id]())) for(const variant of ['as shipped','tax and lead','caps']){
    const s=old.presets[id]();
    if(variant==='tax and lead'){ s.tax={on:true,church:9,allowance:1000}; s.lead=2; }
    if(variant==='caps'){ s.bankCap={on:true,cap:20000}; s.pins=[{id:'pin',productId:s.products[0].id,month:s.startDate.slice(0,7),amount:1000}]; }
    const p0=old.core.prepare(copy(s),{rateScenario:scenario}), p1=C.prepare(copy(s),{rateScenario:scenario}), label=id+' '+scenario+' '+variant;
    assertSame16(p0,p1,label+' prepare'); zeroOv(p0); zeroOv(p1);
    for(const T of [5,Math.min(p0.H-1,40)]) for(const o of OPTS16){
      const a=old.model.buildModel(p0,T,o), b=M.buildModel(p1,T,o);
      assert.deepEqual(plain(b.rows),plain(a.rows),label+' rows T='+T+' '+JSON.stringify(o));
      assert.deepEqual(plain(b.cols),plain(a.cols),label+' cols T='+T+' '+JSON.stringify(o));
      assert.equal(b.objConst,a.objConst,label+' objective constant');
      assert.deepEqual(plain(b.meta.wealthVal),plain(a.meta.wealthVal),label+' wealth');
      assert.deepEqual(plain(b.meta.capInfo),plain(a.meta.capInfo),label+' caps');
    }
    for(const fn of ['allTagesgeld','naive']) assertSame16(old.sim[fn](p0),S[fn](p1),label+' '+fn);
    const n0=old.sim.naive(p0), placements=n0.tranches.filter(x=>x.kind==='new').map(x=>({t:x.start,k:x.k,amount:x.amount}));
    const v0=old.sim.verify(p0,{T:Math.max(0,n0.Tstar),integer:true,placements}), v1=S.verify(p1,{T:Math.max(0,n0.Tstar),integer:true,placements});
    assertSame16(v0,v1,label+' verify');
  }
});
test('demo uses stable fictional banks, multiple products, and both cap paths',()=>{
  const s=LP.presets.demo(), p=C.prepare(s);
  assert.equal(s.banks.length,5); assert.equal(s.products.length,9); assert.equal(s.existing.length,3);
  assert.equal(C.bankLimit(p,'Bank A'),15000); assert.equal(C.bankLimit(p,'Bank B'),40000); assert.equal(C.bankLimit(p,'Bank C'),25000);
  assert.equal(s.products.filter(q=>q.bankId==='demo-b').length,3);
});
test('catalogue export excludes holdings and single-bank export includes only its products',()=>{
  const s=LP.presets.demo(), all=C.bankCatalogue(s), one=C.bankCatalogue(s,'demo-b');
  assert.equal(all.banks.length,5); assert.equal(all.products.length,9);
  assert.equal(one.banks.length,1); assert.equal(one.products.length,3);
  for(const key of ['giro','tg','existing','need','bankCap']) assert.equal(key in all,false);
});
test('catalogue update preserves unrelated records, balances, contracts and global fallback',()=>{
  const s=LP.presets.demo(), one=C.bankCatalogue(s,'demo-b'); one.products[0].rate=6;
  const updated=C.importBankCatalogue(s,one,'merge');
  assert.equal(updated.products.length,9); assert.equal(updated.products.find(p=>p.id===one.products[0].id).rate,6);
  assert.deepEqual(plain(updated.existing),plain(s.existing)); assert.equal(updated.giro,s.giro); assert.deepEqual(plain(updated.bankCap),plain(s.bankCap));
  assert.notEqual(s.products.find(p=>p.id===one.products[0].id).rate,6);
});
test('replace rejects orphaned holdings and pinned placements without mutating state',()=>{
  const s=LP.presets.demo(), before=copy(s), one=C.bankCatalogue(s,'demo-b');
  assert.throws(()=>C.importBankCatalogue(s,one,'replace'),/orphan/); assert.deepEqual(plain(s),before);
  const all=C.bankCatalogue(s); s.pins=[{id:'pin',productId:all.products[0].id,month:'2027-01',amount:1000}]; all.products.shift();
  assert.throws(()=>C.importBankCatalogue(s,all,'replace'),/pinned/);
});
test('holdings export and restore preserves contracts, keeps catalogue and planning inputs',()=>{
  const s=LP.presets.demo(), h=C.holdingsJSON(s), other=copy(s); other.giro=1; other.need=900; other.products[0].rate=9;
  const restored=C.importHoldings(other,h); assert.equal(restored.giro,s.giro); assert.equal(restored.need,900); assert.equal(restored.products[0].rate,9); assert.deepEqual(plain(restored.existing),plain(s.existing));
  const bad=copy(h);bad.existing[0].maturity='2027-02-31';assert.throws(()=>C.importHoldings(other,bad),/Invalid/);
});
test('the bank of the current account: in the holdings file as tgBankId is, checked against the banks, restored or cleared',()=>{
  const s=LP.presets.demo(); s.giroBankId='demo-d';
  const h=C.holdingsJSON(s); assert.equal(h.giroBankId,'demo-d'); assert.ok(h.banks.some(b=>b.id==='demo-d'&&b.name==='Bank D'),'its bank travels with the file');
  const other=copy(s); delete other.giroBankId;
  assert.equal(C.importHoldings(other,h).giroBankId,'demo-d','restored');
  const none=C.holdingsJSON(other); assert.equal(none.giroBankId,null); assert.equal(none.banks.some(b=>b.id==='demo-d'),false,'no bank without a reason');
  assert.equal('giroBankId' in C.importHoldings(s,none),false,'null clears it');
  const old=copy(none); delete old.giroBankId; assert.equal('giroBankId' in C.importHoldings(s,old),false,'a file without the field: not assigned');
  const bad=copy(h); bad.banks=bad.banks.filter(b=>b.id!=='demo-d'); assert.throws(()=>C.importHoldings(other,bad),e=>e.code==='holdGiroBank');
  const t=copy(s); t.giroBankId='nowhere'; assert.throws(()=>C.syncBanks(t),e=>e.code==='giroBankUnknown');
  const cat=C.bankCatalogue(s); cat.banks=cat.banks.filter(b=>b.id!=='demo-d'); cat.products=cat.products.filter(p=>p.bankId!=='demo-d');
  assert.throws(()=>C.importBankCatalogue(s,cat,'replace'),e=>e.code==='orphanGiroBank');
});
// ---------- the plan's rule (core.checkPlan): what the fields read by both methods may contain ----------
// The demo with every field of 1.7 filled in, as the tester's file had it (start 2027-01-01, Festgeld 1 matures 2027-04-15).
const filled = () => {
  const s = LP.presets.demo(); C.syncBanks(s);
  const id = n => s.banks.find(b => b.name === n).id, bank = n => s.banks.find(b => b.name === n);
  Object.assign(s, { giroBankId: id('Hausbank'), nextCreditDate: '2027-03-31', payoutFrequency: 'QUARTERLY', withdrawalDays: 7, weekly: { on: true, nextDate: '2027-01-07' } });
  Object.assign(bank('Bank A'), { referenceBankId: id('Hausbank'), incomingDays: 2, outgoingDays: 1, dayConvention: 'CALENDAR' });
  Object.assign(bank('Bank B'), { groupId: 'Gruppe X', groupCap: 50000 }); Object.assign(bank('Bank C'), { groupId: 'Gruppe X', groupCap: 50000 });
  s.products[0].procDays = 3; s.products[1].conv = 'quarterly';
  Object.assign(s.existing[0], { startDate: '2026-04-15', conv: 'compound', maturityValue: 12300, procDays: 2 });
  s.stash = { offers: [{ ...copy(s.products[2]), id: 'park-p' }], deposits: [{ ...copy(s.existing[1]), id: 'park-e' }] };
  return s;
};
// The property: a plan that gets in can be prepared and adapted, and FIFORev's engine accepts the adapted input.
const calculable = (s, label) => {
  assert.doesNotThrow(() => C.prepare(copy(s)), label + ': prepare');
  assert.doesNotThrow(() => LP.fifoRevAdapter.adapt(copy(s), { deferEngineValidation: true }), label + ': adapt');
  assert.doesNotThrow(() => LP.fifoRevAdapter.adapt(copy(s)), label + ': FIFORev engine input');
};
const refused = (fn, code, label) => assert.throws(fn, e => { assert.equal(e.code, code, label + ': ' + e.message); return true; }, label);
// complete plan and saved inputs: A.normalize runs syncBanks and then checkPlan
const asLoaded = s => { s = copy(s); C.syncBanks(s); return C.checkPlan(s); };
// every bad value of the tester's list and of the rule, with the code that names it
const PLAN_CASES = [
  ['opening after maturity', s => { s.existing[0].startDate = '2028-01-01'; }, 'holdOpeningMat'],
  ['opening on maturity', s => { s.existing[0].startDate = '2027-04-15'; }, 'holdOpeningMat'],
  ['opening after the start date', s => { s.existing[0].startDate = '2027-02-01'; }, 'holdOpeningStart'],
  ['opening after the balance date', s => { s.balanceAsOfDate = '2026-03-01'; }, 'holdOpeningBalance'],
  ['opening without a day', s => { s.existing[0].startDate = '2026-04'; }, 'holdOpeningDate'],
  ['opening on 30 February', s => { s.existing[0].startDate = '2026-02-30'; }, 'holdOpeningDate'],
  ['opening that is a number', s => { s.existing[0].startDate = 20260415; }, 'holdOpeningDate'],
  ['product processing days 1.5', s => { s.products[0].procDays = 1.5; }, 'prodProcDays'],
  ['product processing days -2', s => { s.products[0].procDays = -2; }, 'prodProcDays'],
  ['product processing days 366', s => { s.products[0].procDays = 366; }, 'prodProcDays'],
  ['product processing days as text', s => { s.products[0].procDays = '3'; }, 'prodProcDays'],
  ['product processingDays 400 (read by the adapter)', s => { s.products[0].processingDays = 400; }, 'prodProcDays'],
  ['switched-off product processing days 400', s => { s.products[0].on = false; s.products[0].procDays = 400; }, 'prodProcDays'],
  ['parked offer processing days 400', s => { s.stash.offers[0].procDays = 400; }, 'prodProcDays'],
  ['product convention monthly', s => { s.products[0].conv = 'monthly'; }, 'prodConv'],
  ['holding processing days 400', s => { s.existing[0].procDays = 400; }, 'holdProcDays'],
  ['holding processing days 2.5', s => { s.existing[1].procDays = 2.5; }, 'holdProcDays'],
  ['holding processingDays -1 (read by the adapter)', s => { s.existing[1].processingDays = -1; }, 'holdProcDays'],
  ['parked holding processing days 1.5', s => { s.stash.deposits[0].procDays = 1.5; }, 'holdProcDays'],
  ['holding convention monthly', s => { s.existing[0].conv = 'monthly'; }, 'holdConv'],
  ['holding payout monthly (read by the adapter)', s => { s.existing[1].payout = 'monthly'; }, 'holdConv'],
  ['final payout -1', s => { s.existing[0].maturityValue = -1; }, 'holdPayout'],
  ['final payout empty text', s => { s.existing[0].maturityValue = ''; }, 'holdPayout'],
  ['final payout as text', s => { s.existing[0].maturityValue = '12300'; }, 'holdPayout'],
  ['parked holding opening after maturity', s => { s.stash.deposits[0].startDate = '2028-01-01'; }, 'holdOpeningMat'],
  ['parked holding opening after the start date', s => { s.stash.deposits[0].startDate = '2027-02-01'; }, 'holdOpeningStart'],
  ['notice days 1000', s => { s.withdrawalDays = 1000; }, 'noticeDays'],
  ['notice days 3.5', s => { s.withdrawalDays = 3.5; }, 'noticeDays'],
  ['notice days -1', s => { s.withdrawalDays = -1; }, 'noticeDays'],
  ['next credit on 30 February', s => { s.nextCreditDate = '2027-02-30'; }, 'creditDate'],
  ['next credit as words', s => { s.nextCreditDate = 'soon'; }, 'creditDate'],
  ['credit frequency WEEKLY', s => { s.payoutFrequency = 'WEEKLY'; }, 'creditFreq'],
  ['weekly access date as words', s => { s.weekly.nextDate = 'Thursday'; }, 'weeklyDate'],
  ['balance date month 13', s => { s.balanceAsOfDate = '2026-13-01'; }, 'balanceDate'],
  ['balance date after the start date', s => { s.balanceAsOfDate = '2027-01-02'; }, 'balanceRange'],
  ['balance date more than ten years before the start', s => { s.balanceAsOfDate = '2016-12-01'; s.existing[0].startDate = '2016-11-01'; }, 'balanceRange'],
];
test('the plan rule: the filled demo, every example and plans of 1.6 pass it untouched and can be calculated by both methods', () => {
  const f = filled(), before = copy(f); C.checkPlan(f); assert.deepEqual(plain(f), before, 'checkPlan changes nothing');
  calculable(asLoaded(f), 'filled demo');
  for (const id of LP.presetIds) { const s = LP.presets[id](); C.syncBanks(s); const b = copy(s); C.checkPlan(s); assert.deepEqual(plain(s), b, id); calculable(s, id); }
  if (old) for (const id of [...new Set(['g', ...old.presetIds])]) { const s = old.presets[id](), b = copy(s); asLoaded(s); assert.deepEqual(plain(s), b, '1.6 ' + id + ' untouched'); }
  // what 1.6's editors wrote: whole processing days from 0 up (Math.round, at least 0), no field for the values of 1.7
  const s16 = { v: 1, startDate: '2026-11-30', products: [{ id: 'p', bank: 'A', term: 12, rate: 3, min: 0, max: 0, conv: 'compound', on: true, procDays: 0 }, { id: 'q', bank: 'A', term: 6, rate: 3, procDays: 365 }],
    existing: [{ id: 'e', bank: 'A', label: 'x', type: 'festgeld', amount: 1000, rate: 2, maturity: '2027-03-15', procDays: 3 }, { id: 'f', bank: 'B', amount: 0, rate: 0, maturity: '' }], weekly: { on: false, nextDate: '' } };
  assert.doesNotThrow(() => asLoaded(s16), '1.6 plan');
});
test('the plan rule: every bad value of a complete plan or of saved inputs is refused with the code that names its field, and nothing is changed', () => {
  for (const [label, mut, code] of PLAN_CASES) {
    const s = filled(); mut(s); const before = copy(s);
    refused(() => asLoaded(s), code, label); refused(() => C.checkPlan(s), code, label + ' (direct)');
    assert.deepEqual(plain(s), before, label + ': unchanged');
  }
});
test('the plan rule: whatever it accepts in these fields, prepare(), the FIFORev adapter and FIFORev\'s engine accept as well', () => {
  const days = [undefined, null, '', 0, 1, 2.5, -1, 365, 366, 1000, '3', 'x', true];
  const dates = [undefined, null, '', '2026-04-15', '2026-4-5', '2026-04', '2026-02-30', '2027-01-01', '2027-02-01', '2028-01-01', '2016-01-01', 'x', 5];
  const convs = [undefined, null, '', 'simple', 'annual', 'compound', 'quarterly', 'monthly', 'AT_END', 'compound_quarterly'];
  const FIELDS = [
    ['products[0].procDays', (s, v) => { s.products[0].procDays = v; }, days], ['products[0].processingDays', (s, v) => { s.products[0].processingDays = v; }, days],
    ['products[0].conv', (s, v) => { s.products[0].conv = v; }, convs],
    ['existing[0].procDays', (s, v) => { s.existing[0].procDays = v; }, days], ['existing[1].processingDays', (s, v) => { s.existing[1].processingDays = v; }, days],
    ['existing[0].conv', (s, v) => { s.existing[0].conv = v; }, convs], ['existing[1].payout', (s, v) => { s.existing[1].payout = v; }, convs],
    ['existing[0].startDate', (s, v) => { s.existing[0].startDate = v; }, dates], ['existing[1].startDate', (s, v) => { s.existing[1].startDate = v; }, dates],
    ['existing[0].startDate without a final payout', (s, v) => { delete s.existing[0].maturityValue; s.existing[0].startDate = v; }, dates],
    ['existing[0].maturityValue', (s, v) => { s.existing[0].maturityValue = v; }, [undefined, null, '', 0, 12300, 1.5, -1, '12300', 'x']],
    ['withdrawalDays', (s, v) => { s.withdrawalDays = v; }, days], ['nextCreditDate', (s, v) => { s.nextCreditDate = v; }, dates],
    ['payoutFrequency', (s, v) => { s.payoutFrequency = v; }, [undefined, null, '', 'MONTHLY', 'QUARTERLY', 'ANNUAL', 'WEEKLY', 'monthly', 3]],
    ['balanceAsOfDate', (s, v) => { s.balanceAsOfDate = v; }, dates], ['weekly.nextDate', (s, v) => { s.weekly.nextDate = v; }, dates],
  ];
  let accepted = 0, refusedN = 0;
  for (const [name, set, values] of FIELDS) for (const v of values) {
    const s = filled(); set(s, v); const label = name + ' = ' + JSON.stringify(v);
    let ok = true; try { asLoaded(s); } catch (e) { ok = false; refusedN++; assert.equal(typeof e.code, 'string', label + ': refused with a code'); }
    if (ok) { accepted++; calculable(asLoaded(s), label); }
  }
  assert.ok(accepted > 60 && refusedN > 60, accepted + ' accepted, ' + refusedN + ' refused');
});
test('holdings file: each bad value is refused with the code that names its field; the plan is unchanged; what is accepted can be calculated', () => {
  const s = filled(), h = C.holdingsJSON(s), before = copy(s);
  const CASES = [
    ['holding processing days 400', x => { x.existing[0].procDays = 400; }, 'holdProcDays'],
    ['holding processing days 2.5', x => { x.existing[0].procDays = 2.5; }, 'holdProcDays'],
    ['opening after maturity', x => { x.existing[0].startDate = '2027-05-01'; }, 'holdOpeningMat'],
    ['opening after the start date', x => { x.existing[0].startDate = '2027-02-01'; }, 'holdOpeningStart'],
    ['opening without a day', x => { x.existing[0].startDate = '2026-03'; }, 'holdOpeningDate'],
    ['final payout -1', x => { x.existing[0].maturityValue = -1; }, 'holdPayout'],
    ['holding convention monthly', x => { x.existing[0].conv = 'monthly'; }, 'holdConv'],
    ['parked holding processing days 1.5', x => { x.parkedDeposits = [{ ...copy(x.existing[1]), id: 'pk', procDays: 1.5 }]; }, 'holdProcDays'],
    ['parked holding opening after the start date', x => { x.parkedDeposits = [{ ...copy(x.existing[1]), id: 'pk', startDate: '2027-03-01' }]; }, 'holdOpeningStart'],
    ['notice days 3.5', x => { x.withdrawalDays = 3.5; }, 'noticeDays'],
    ['notice days 1000', x => { x.withdrawalDays = 1000; }, 'noticeDays'],
    ['credit frequency WEEKLY', x => { x.payoutFrequency = 'WEEKLY'; }, 'creditFreq'],
    ['next credit on 30 February', x => { x.nextCreditDate = '2027-02-30'; }, 'creditDate'],
    ['current-account bank missing', x => { x.giroBankId = 'nope'; }, 'holdGiroBank'],
    ['label that is not text', x => { x.existing[0].label = { x: 1 }; }, 'holdInvalid'],
  ];
  for (const [label, mut, code] of CASES) { const bad = copy(h); mut(bad); refused(() => C.importHoldings(s, bad), code, label); assert.deepEqual(plain(s), before, label + ': plan unchanged'); }
  // the holdings file of 1.6 (no credit fields, no opening dates) is still read; the own export comes back unchanged
  const h16 = copy(h); for (const k of ['giroBankId', 'nextCreditDate', 'payoutFrequency', 'withdrawalDays']) delete h16[k]; h16.existing.forEach(x => { delete x.startDate; delete x.maturityValue; delete x.conv; });
  for (const [label, file] of [['own export', h], ['1.6 holdings file', h16]]) { calculable(C.importHoldings(s, file), label); assert.deepEqual(plain(s), before, label + ': input not changed'); }
  assert.deepEqual(plain(C.importHoldings(s, h).existing), plain(s.existing));
});
test('bank file: each bad processing day or convention is refused by name, in both modes, parked offers included; what is accepted can be calculated', () => {
  const s = filled(), cat = C.bankCatalogue(s), before = copy(s);
  const CASES = [
    ['processing days -2', x => { x.products[0].procDays = -2; }, 'prodProcDays'],
    ['processing days 1.5', x => { x.products[0].procDays = 1.5; }, 'prodProcDays'],
    ['processing days 400', x => { x.products[0].procDays = 400; }, 'prodProcDays'],
    ['processingDays 400 (read by the adapter)', x => { x.products[0].processingDays = 400; }, 'prodProcDays'],
    ['convention monthly', x => { x.products[0].conv = 'monthly'; }, 'prodConv'],
    ['parked offer processing days 400', x => { x.parkedProducts[0].procDays = 400; }, 'prodProcDays'],
    ['term of half a month', x => { x.products[0].term = 0.5; }, 'catTerms'],
    ['transfer days 1.5', x => { x.banks[0].incomingDays = 1.5; }, 'bankDays'],
  ];
  for (const mode of ['merge', 'replace']) {
    for (const [label, mut, code] of CASES) { const bad = copy(cat); mut(bad); refused(() => C.importBankCatalogue(s, bad, mode), code, mode + ' ' + label); assert.deepEqual(plain(s), before, mode + ' ' + label + ': plan unchanged'); }
    calculable(C.importBankCatalogue(s, cat, mode), mode + ' own export');
  }
  // a 1.5 rates file goes through the same import: a row keeps the processing days of the product it names
  const r = C.legacyRatesCatalogue(s, { tgRate: 1, tgBank: '', products: s.products.map(p => ({ id: p.id, bank: p.bank, term: p.term, rate: p.rate, min: p.min, max: p.max, conv: p.conv, on: p.on })) });
  calculable(C.importBankCatalogue(s, r, 'merge'), '1.5 rates file');
});
test('demo naive benchmark is not a cap-compliant strategy',()=>{
  const p=C.prepare(LP.presets.demo()), n=S.naive(p);
  const placements=n.tranches.filter(x=>x.kind==='new').map(x=>({t:x.start,k:x.k,amount:x.amount}));
  const errors=S.verify(p,{T:n.Tstar,integer:true,placements}).errors;
  assert.ok(errors.some(e=>e.code==='bankcap' && e.bank==='Bank B' && e.amount===41000));
});
test('export/import roundtrip preserves prepared model and both comparison baselines',()=>{
  const s=LP.presets.demo(), cat=C.bankCatalogue(s), h=C.holdingsJSON(s);
  const empty=copy(s); empty.banks=[];empty.products=[];empty.existing=[];empty.giro=0;empty.tg=0;delete empty.tgBankId;empty.tgBank='';empty.stash={};
  const restored=C.importHoldings(C.importBankCatalogue(empty,cat,'replace'),h);
  assert.deepEqual(plain(C.prepare(restored)),plain(C.prepare(s)));
  for(const fn of ['allTagesgeld','naive']) assert.deepEqual(plain(S[fn](C.prepare(restored))),plain(S[fn](C.prepare(s))));
});
// Issue 17: with a safety lead of 0 months an order spends only what is on the current account on its order date.
// Made-up data: the plan starts late in January, so its first month is February and the first order is given on
// 28 January. Holding h1 arrives on 26 January, before that order; h2 on 17 February, after it.
/* ----- a safety lead of 0 months (issue 17): the deposits the optimiser chooses for a month are paid from the liquidity
   at the end of the month before, above its buffer; in month 0 from the opening balance plus the payouts that reach the
   current account by the first order date (model.js, the order rows; sim.js, orderGap). Pins are not checked. ----- */
const Z = load(root, ['src/solver/simplex.js', 'src/solver/backends.js', 'src/solver/engine.js', 'src/solver/optimize.js']);
const zState = (o) => Object.assign({ startDate: '2027-01-04', horizon: 24, giro: 0, tg: 3000, tgRate: 1, need: 1000, needIdx: 0, needStart: '2027-02-01', buffer: 2000, lead: 0, denom: 100,
  banks: [{ id: 'a', name: 'Bank A' }], products: [{ id: 'p1', bankId: 'a', term: 1, rate: 2.5, min: 100 }, { id: 'p3', bankId: 'a', term: 3, rate: 3, min: 100 }, { id: 'p12', bankId: 'a', term: 12, rate: 3.5, min: 100 }],
  existing: [], pins: [], streams: [], oneoffs: [] }, o);
const first = (pl, t = 0) => pl.filter(p => p.t === t).reduce((a, p) => a + p.amount, 0);
// the whole search as the page runs it, with the embedded solver
async function zSolve(s) {
  s = plain(s); Z.core.syncBanks(s);
  const P = Z.core.prepare(s), base = Z.sim.run(P, Z.sim.withPins(P, []));
  const res = await Z.solve.optimize(P, { integer: true, loHint: base.Tstar, timeScale: 0.06, unlimited: false }, new Z.solve.Engine(null), () => {});
  return { P, res, ver: Z.sim.verify(P, res), tg: base }; // tg: no deposit of the optimiser's (LP.sim.allTagesgeld, with the pins)
}
const failed = (res) => res.notes.some(x => x === 'lp_stage2_failed' || /^grid_/.test(x));
async function atest(name, fn) { await fn(); n++; console.log('ok  ' + name); }
test('lead 0: the first month spends at most the opening balance and the payouts there by the first order date, above the buffer', () => {
  const X = load(root, ['src/solver/simplex.js', 'src/solver/backends.js']);
  const s = { startDate: '2027-01-25', horizon: 12, giro: 0, tg: 3000, tgRate: 1, need: 500, needIdx: 0, needStart: '2027-04-01', buffer: 2500, lead: 0, denom: 100,
    banks: [{ id: 'a', name: 'Bank A' }], products: [{ id: 'p3', bankId: 'a', term: 3, rate: 3, min: 100 }, { id: 'p12', bankId: 'a', term: 12, rate: 3.5, min: 100 }],
    existing: [{ id: 'h1', bankId: 'a', amount: 10000, rate: 2, maturity: '2027-01-26' }, { id: 'h2', bankId: 'a', amount: 8000, rate: 2, maturity: '2027-02-17' }], pins: [], streams: [], oneoffs: [] };
  X.core.syncBanks(s);
  const P = X.core.prepare(s), T = P.H - 1, order = X.core.placementDates(P, 0).order;
  assert.equal(X.core.iso(order.y, order.m, order.d), '2027-01-28');
  assert.deepEqual(plain(P.existing.map(x => [x.t, x.early])), [[0, true], [0, false]], 'both holdings pay out in month 0; only h1 is there by the first order date');
  const cash = P.s0 + P.existing[0].final - P.buffer; // month 0 may spend 10.500 € and a little interest
  const m = X.model.buildModel(P, T, { obj: 'wealth', integer: true, allowBeyond: true, nativeSemi: true });
  assert.ok(m.rows.some(r => r.name[0] === 'o'), 'order rows at lead 0');
  const r = new X.solve.EmbeddedBackend().milp(m, { timeLimit: 0.5, relGap: 1e-3, absGap: 0.5 }), plan = X.model.placementsOf(m, r.x, true);
  assert.ok(first(plan) > 0 && first(plan) <= cash + 1e-6, 'first month ' + first(plan) + ' within ' + cash);
  const v0 = X.sim.verify(P, { T, integer: true, placements: plan });
  assert.ok(v0.ok, 'the plan passes the verification');
  for (let t = 1; t <= T; t++) assert.ok(first(plan, t) <= v0.sim.s[t - 1] - P.floor[t - 1] + 0.005, 'month ' + t + ' is paid from the month before');
  // without the order rows the same model spends h2, which arrives only on 17 February, in month 0
  const free = X.model.buildModel(P, T, { obj: 'wealth', integer: false, allowBeyond: true });
  free.rows = free.rows.filter(q => q.name[0] !== 'o');
  const lp = new X.solve.EmbeddedBackend().lp(free);
  assert.equal(lp.status, 'optimal');
  assert.ok(first(X.model.placementsOf(free, lp.x, false)) > cash + 1, 'without the rows month 0 spends more than ' + cash);
  // and the verification names a plan that does
  const over = plan.concat([{ t: 0, k: 1, amount: Math.round((cash - first(plan)) / 100) * 100 + 100 }]);
  const v = X.sim.verify(P, { T, integer: true, placements: over }).errors.find(e => e.code === 'order');
  assert.ok(v && v.month === 0 && Math.abs(v.gap - (first(over) - cash)) < 0.01, 'verify reports month 0');
  // with a safety lead of 1 month the model has no order rows, row for row as before
  const s1 = plain(s); s1.lead = 1;
  assert.ok(!X.model.buildModel(X.core.prepare(s1), T, { obj: 'wealth', integer: true, allowBeyond: true, nativeSemi: true }).rows.some(q => q.name[0] === 'o'));
});
await atest('lead 0: a payout on the last business day of a month with a tight buffer still gives a plan with deposits', async () => {
  // 30.000 € reach the account on Wed 31.03.2027, after March's penultimate business day; February ends exactly on its buffer.
  // A failed wealth stage shows as the note lp_stage2_failed (HiGHS) or as a retry on a coarser grid (the embedded solver).
  const { P, res, ver, tg } = await zSolve(zState({ horizon: 36, existing: [{ id: 'h', bankId: 'a', amount: 30000, rate: 2, maturity: '2027-03-31' }] }));
  assert.ok(!failed(res), 'no failed stage: ' + res.notes);
  assert.ok(res.placements.length > 0, 'the plan has deposits');
  assert.ok(ver.ok, JSON.stringify(ver.errors));
  assert.ok(ver.sim.Tstar >= tg.Tstar && tg.Tstar < P.H - 1, 'T* ' + ver.sim.Tstar + ' at least the ' + tg.Tstar + ' without deposits');
});
await atest('lead 0: an opening balance below the buffer and a payout later in month 0: nothing placed in month 0, the plan stands', async () => {
  const { P, res, ver } = await zSolve(zState({ tg: 1500, existing: [{ id: 'h', bankId: 'a', amount: 20000, rate: 2, maturity: '2027-02-15' }] }));
  assert.equal(P.existing[0].t, 0); assert.equal(P.existing[0].early, false);
  assert.equal(first(res.placements, 0), 0, 'no deposit in month 0');
  assert.ok(res.placements.length > 0 && !failed(res) && ver.ok, JSON.stringify({ notes: res.notes, errors: ver.errors }));
});
await atest('lead 0: a pin paid from a payout of its own month is accepted as before, and in month 0 it leaves the optimiser nothing to add', async () => {
  // 20.000 € pinned for February (month 0), paid from 30.000 € that arrive on 10 February: the month end holds, so the plan
  // stands; the pin uses up the 5.000 € on the account, so the optimiser adds no deposit of its own in month 0
  const { P, res, ver } = await zSolve(zState({ tg: 5000, needStart: '2027-04-01', existing: [{ id: 'h', bankId: 'a', amount: 30000, rate: 2, maturity: '2027-02-10' }],
    pins: [{ id: 'pin1', productId: 'p12', month: '2027-02-01', amount: 20000 }] }));
  const pinsOnly = Z.sim.run(P, Z.sim.withPins(P, []));
  assert.ok(pinsOnly.Tstar >= 0 && pinsOnly.orderGap.every(g => g === 0), 'the pin alone is judged at the month end only');
  assert.ok(ver.ok && res.T >= pinsOnly.Tstar && ver.sim.Tstar >= pinsOnly.Tstar, JSON.stringify({ T: res.T, errors: ver.errors }));
  assert.equal(P.pins[0].t, 0); assert.equal(first(res.placements, 0), 0, 'no deposit of the optimiser\'s in month 0');
  assert.ok(res.placements.length > 0, 'deposits in later months');
  const v = Z.sim.verify(P, { T: res.T, integer: true, placements: res.placements.concat([{ t: 0, k: 0, amount: 100 }]) }).errors.find(e => e.code === 'order');
  assert.ok(v && v.month === 0 && Math.abs(v.gap - 100) < 0.01, 'verify reports 100 € added in month 0');
  // the same pin a month later (month 1): the payout arrives after month 1's order date, so the pin is short there, and a
  // deposit of the optimiser's in month 0 would leave it shorter still; the order rule keeps month 0 free of deposits
  const later = await zSolve(zState({ tg: 5000, needStart: '2027-04-01', existing: [{ id: 'h', bankId: 'a', amount: 30000, rate: 2, maturity: '2027-03-10' }],
    pins: [{ id: 'pin1', productId: 'p12', month: '2027-03-01', amount: 20000 }] }));
  assert.ok(later.ver.ok && later.P.pins[0].t === 1 && later.ver.sim.ordPinGap[1] > 0 && first(later.res.placements, 0) === 0 && later.res.placements.length > 0,
    JSON.stringify({ m0: first(later.res.placements, 0), short: later.ver.sim.ordPinGap[1], errors: later.ver.errors }));
});
await atest('lead 0, 24 random plans (payouts around month ends, late salaries, pins): verified, never below the plan without deposits, no failed stage', async () => {
  let seed = 17; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296, pick = (a) => a[Math.floor(rnd() * a.length)];
  const day = (y, m, d) => { y += Math.floor((m - 1) / 12); m = (m - 1) % 12 + 1; d = Math.min(d, new Date(Date.UTC(y, m, 0)).getUTCDate()); return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); };
  for (let i = 0; i < 24; i++) {
    const start = day(2027, 1 + Math.floor(rnd() * 3), pick([1, 4, 15, 26, 29])), sm = +start.slice(5, 7);
    const existing = [], nh = 1 + Math.floor(rnd() * 3);
    for (let h = 0; h < nh; h++) existing.push({ id: 'h' + h, bankId: 'a', amount: 1000 * (5 + Math.floor(rnd() * 25)), rate: 2, maturity: day(2027, sm + Math.floor(rnd() * 6), pick([1, 2, 3, 27, 28, 29, 30, 31])) });
    // tight: the opening balance is the buffer plus up to three months' need, so a month often ends near its buffer
    const buffer = 500 * (1 + Math.floor(rnd() * 6)), need = 100 * (5 + Math.floor(rnd() * 15));
    const s = zState({ startDate: start, horizon: 18, tg: buffer + 100 * Math.floor(rnd() * 3 * need / 100), buffer, need, needStart: day(2027, sm + Math.floor(rnd() * 3), 1), existing });
    if (rnd() < 0.4) s.streams.push({ id: 'sal', name: 'Salary', kind: 'income', amount: 100 * (5 + Math.floor(rnd() * 20)), freq: 'm', start: day(2027, sm, pick([28, 29, 30, 31])), end: '', idx: 0 });
    if (rnd() < 0.25) s.pins.push({ id: 'pin', productId: pick(['p3', 'p12']), month: day(2027, sm + 1 + Math.floor(rnd() * 2), 1), amount: 1000 * (2 + Math.floor(rnd() * 8)) });
    const { res, ver, tg } = await zSolve(s), tag = 'plan ' + i + ' ' + JSON.stringify({ start, existing: existing.map(x => x.maturity + ' ' + x.amount), pins: s.pins.length, notes: res.notes, errors: ver.errors });
    assert.ok(ver.ok, tag);
    assert.ok(ver.sim.Tstar >= tg.Tstar, tag + ' T* ' + ver.sim.Tstar + ' < ' + tg.Tstar);
    assert.ok(!failed(res), tag);
  }
});
console.log(n+' checks passed.');
