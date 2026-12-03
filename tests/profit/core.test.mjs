import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(process.env.PROFIT_HTML || new URL('../../src/profit.html', import.meta.url), 'utf8');
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const core = vm.createContext({});
vm.runInContext(source.slice(0, source.indexOf('function kpis(')), core);
for (const [start, end] of [['attribution', 'drawWaterfall'], ['planRows', 'updatePlan']]) {
  vm.runInContext(source.slice(source.indexOf('function '+start+'('), source.indexOf('function '+end+'(')), core);
}
vm.runInContext(source.slice(source.indexOf('function shiftMonth('), source.indexOf('const hasInput=')), core);
const { fact, calc, reconcileChecks, attribution, planRows } = vm.runInContext('({ fact, calc, reconcileChecks, attribution, planRows })', core);
const blank = vm.runInContext('blank', core);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} ≠ ${expected}`);
const data = {
  ...blank(), newN: 30, newR: 111000, repN: 60, repR: 234000, otherR: 10000,
  revenueTotal: 355000, expenseTotal: 175000, materials: 35500, varPay: 35500, taxes: 17750, rent: 50000,
};

test('control: the fact, default scenario, and changes in counts reconcile', () => {
  const start = fact(data);
  const initial = calc(start.x);
  close(initial.revenue, 355000);
  close(initial.expenses, 175000);
  close(initial.profit, 180000);
  assert.equal(start.x.newCheck, 3700);
  assert.equal(start.x.repCheck, 3900);
  close(calc({...start.x, newN: 33}).revenue, 366100);
  const target = calc({...start.x, newN: 33, repN: 66});
  assert.deepEqual([target.newR, target.repR, target.revenue], [122100, 257400, 389500]);
  close(target.revenue - initial.revenue, 34500);
  close(target.materials, 38950);
  close(target.wages, 38950);
  close(target.tax, 19475);
  close(target.expenses, 183625);
  close(target.profit, 205875);
  close(target.margin, 205875/389500);
});

test('partial facts and inconsistent detail: totals win; absent numbers are not zero facts', () => {
  const empty = fact(blank());
  assert.equal(empty.financial, false);
  const only = fact({...blank(), revenueTotal: 355000});
  assert.equal(only.knownRevenue, true);
  assert.equal(only.knownExpenses, false);
  const conflicting = fact({...data, newR: 400000, materials: 200000});
  close(calc(conflicting.x).revenue, data.revenueTotal);
  close(calc(conflicting.x).expenses, data.expenseTotal);
  assert.equal(conflicting.useRevenueDetail, false);
  assert.equal(conflicting.useExpenseDetail, false);
});

test('detailed conversion and carrying sales: no double counting', () => {
  const start = fact({...data, totalLeads: 100, handled: 80, booked: 40, soldLeads: 25});
  assert.equal(start.x.mode, 'detail');
  assert.equal(start.x.handle, .8);
  assert.equal(start.x.book, .5);
  assert.equal(start.x.attend, .625);
  assert.equal(start.x.carry, 5);
  close(calc(start.x).newN, 30);
  close(calc({...start.x, handle: 1}).newN, 36.25);
  close(calc(start.x).revenue, data.revenueTotal);
});

test('factor reconciliation and 12-month plan, one-off expense only in month one', () => {
  const start = fact(data);
  const end = fact({...data, newN: 33, repN: 66, newR: 122100, repR: 257400, revenueTotal: 389500});
  const factors = attribution(start, end);
  close(factors.rows.reduce((sum, factor) => sum + factor.v, 0), end.profit - start.profit);
  const plan = planRows({
    baseMonth: '2026-11', start: start.x, target: {...start.x, newN:33, repN:66, oneOff:12000},
    retention: {on:false, startClients:0},
  });
  assert.equal(plan.length, 12);
  assert.deepEqual([plan[0].m, plan[11].m], ['2026-12', '2027-11']);
  close(plan[11].revenue, 389500);
  close(calc(plan[0].x).profit - plan[0].plan, 12000);
  close(calc(plan[1].x).profit - plan[1].plan, 0);
});

test('total-only revenue auto-calibrates a blended check; explicit checks reconcile without growth', () => {
  const start = fact({...data, newR:null, repR:null});
  close(start.x.newCheck, 345000/90);
  close(start.x.repCheck, 345000/90);
  close(calc(start.x).revenue,355000);
  close(calc({...start.x,newN:33,repN:66}).revenue,389500);
  const calibration = reconcileChecks(start,3700,3900);
  assert.ok(calibration);
  const baseline = {...start.x,...calibration};
  close(calc(baseline).revenue,355000);
  close(calc({...baseline,newN:33}).revenue,366100);
  close(calc({...baseline,repN:66}).revenue,378400);
  close(calc({...baseline,newCheck:3800}).revenue,358000);
  close(calc({...baseline,newN:33,repN:66}).revenue,389500);
  assert.equal(reconcileChecks(start,4000,4000),null);
  const lower = {...start.x,...reconcileChecks(start,3500,3800)};
  assert.equal(lower.revenueRest,12000);
  close(calc(lower).revenue,355000);
});

test('partial split keeps factual check, allocates only the remainder, and handles insufficient counts', () => {
  const start = fact({...data,repR:null});
  assert.equal(start.x.newCheck,3700);
  assert.equal(start.x.repCheck,3900);
  close(calc({...start.x,newN:33,repN:66}).revenue,389500);
  assert.equal(reconcileChecks(start,3699,3900),null);
  const missingCount = fact({...data,repR:null,repN:null});
  assert.equal(missingCount.x.newCheck,3700);
  assert.equal(missingCount.x.repCheckLocked,true);
  close(calc(missingCount.x).revenue,355000);
  const zero = fact({...data,newN:0,repN:0,newR:0,repR:0,revenueTotal:10000});
  assert.equal(zero.x.newCheck,0);
  assert.equal(zero.x.repCheck,0);
  close(calc(zero.x).revenue,10000);
});

test('factor comparison uses economic changes, not newly disclosed revenue or expenses', () => {
  const aggregate = fact({...blank(),revenueTotal:355000,expenseTotal:175000});
  const blended = fact({...data,newR:null,repR:null});
  const detailed = fact(data);
  assert.equal(attribution(aggregate,detailed).rows.length,0);
  assert.equal(attribution(blended,detailed).rows.length,0);
  const costsOnly = fact({...data,materials:null,varPay:null,taxes:null,rent:null});
  assert.equal(attribution(costsOnly,detailed).rows.length,0);
  const unclassified = {materials:null,varPay:null,taxes:null,rent:null};
  const q = attribution(fact({...data,newR:null,repR:null,...unclassified}),fact({...data,revenueTotal:389500,newR:122100,repR:257400,newN:33,repN:66,...unclassified}));
  assert.equal(q.rows.length,1);
  assert.equal(q.rows[0].label,'Общее количество покупок');
  close(q.rows[0].v,34500);
  const noBreakdownMore = fact({...blank(),revenueTotal:389500,expenseTotal:180000});
  const r = attribution(aggregate,noBreakdownMore);
  assert.deepEqual(Array.from(r.rows,({label,v})=>[label,v]),[['Общая выручка',34500],['Общие расходы',-5000]]);
});

test('new source, booking and repeat-base detail do not create economic factors', () => {
  const common={...data,totalLeads:100,handled:80,soldLeads:25};
  const sparse=fact(common);
  const details=fact({...common,paid:25,other:50,orgLeads:25,booked:40,eligible:50,returning:30,repFromBase:40});
  assert.equal(attribution(sparse,details).rows.length,0);
});

test('case matrix: unchanged scenario always matches compatible financial inputs', () => {
  for (const revenueTotal of [0, 1, 355000]) {
    for (const expenseTotal of [0, 3, 175000]) {
      for (const newN of [null, 0, 30]) {
        for (const repN of [null, 0, 60]) {
          const start = fact({...blank(), revenueTotal, expenseTotal, newN, repN});
          const scenario = calc(start.x);
          close(scenario.revenue, revenueTotal);
          close(scenario.expenses, expenseTotal);
          close(scenario.profit, revenueTotal-expenseTotal);
          assert.ok(Number.isFinite(scenario.margin));
        }
      }
    }
  }
});
