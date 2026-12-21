// The page's figures of a given plan without a browser: LP.core, LP.sim and LP.moves of a built page, run in Node.
// Only for plans given with their placements (no optimiser run). The ledger itself never uses this module: it gives
// the "app" side the ledger is compared with, as the page would (LP.sim.verify and LP.sim.run on the same inputs).
//
//   import { loadApp, judgePlan } from './offline.mjs'
//   const LP = loadApp('dist/index.html'); const app = judgePlan(LP, state, placements);
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const clone = (x) => JSON.parse(JSON.stringify(x));

export function loadApp(dist) {
  const html = readFileSync(dist, 'utf8'), ctx = vm.createContext({});
  const block = (id) => { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</' + 'script>')); if (!m) throw Error(`no <script id="${id}"> in ${dist}`); return m[1]; };
  vm.runInContext(block('src-core'), ctx, { filename: 'src-core.js' });
  vm.runInContext(block('src-presets'), ctx, { filename: 'src-presets.js' });
  // sim.js and moves.js are the first two files of src-app and touch no DOM; the rest of the block does
  const app = block('src-app'), a = app.indexOf('/* ===== sim.js'), b = app.indexOf('/* ===== moves.js'), c = app.indexOf('/* ===== ', b + 10);
  if (a < 0 || b < a || c < b) throw Error('sim.js / moves.js not found in src-app of ' + dist);
  vm.runInContext(app.slice(a, c), ctx, { filename: 'sim+moves.js' });
  return ctx.LP;
}

const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };

/* The figures the page gives for `placements` (chosen deposits; pinned ones come from the state) under `state`, in the
   shape measure.mjs records for an optimised plan. T is the simulator's T* of the plan, as the page's check does. */
export function judgePlan(LP, state, placements) {
  const C = LP.core, S = LP.sim, st = clone(state);
  C.syncBanks(st); C.checkPlan(st);
  const P = C.prepare(st), pl = (placements || []).filter((p) => !p.pinned).map((p) => ({ t: p.t, k: p.k, amount: p.amount }));
  const t0 = Date.now(), res = { placements: pl, T: S.run(P, S.withPins(P, pl)).Tstar, integer: true, solver: 'given' };
  const ver = S.verify(P, res), sim = ver.sim;
  let audit = null; try { audit = LP.moves.audit(P, sim, LP.moves.derive(P, sim, LP.moves.routes(st))).map((x) => ({ code: x.code, t: x.t, amount: x.amount, late: x.late, order: x.order })); } catch (e) { audit = { error: String(e.message) }; }
  return { state: st, solver: 'given', demoted: [], ms: Date.now() - t0, T: res.T, Tstar: sim.Tstar, wealth: null, placements: pl, digest: fnv(JSON.stringify(pl)),
    verified: ver.ok, verifyErrors: ver.errors.map((e) => ({ code: e.code, rule: e.rule, month: e.month, gap: e.gap })), verifyWarnings: (ver.warnings || []).map((w) => ({ code: w.code, month: w.month, missing: w.missing })),
    stages: null, notes: null, pins: P.pins, interestToT: sim.interestToT, s: Array.from(sim.s), intTG: Array.from(sim.intTG), intFG: Array.from(sim.intFG), ok: sim.ok.slice(), tax: Array.from(sim.tax),
    orderGap: Array.from(sim.orderGap || []), tranches: sim.tranches.map((x) => ({ kind: x.kind, start: x.start, k: x.k, amount: x.amount, due: x.due, pinned: !!x.pinned })), audit, P };
}
