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
const { fact, calc, attribution, planRows } = vm.runInContext('({ fact, calc, attribution, planRows })', core);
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

test('known defect: entering checks on a total-only base adds baseline sales twice', () => {
  const start = fact({...blank(), revenueTotal:355000, expenseTotal:175000, newN:30, repN:60, otherR:10000});
  assert.equal(start.x.revenueRest, 345000);
  close(calc(start.x).revenue, 355000);
  const scenario = {...start.x, newCheck:3700, repCheck:3900};
  close(calc(scenario).revenue, 700000);
  close(calc({...scenario, newN:33, repN:66}).revenue, 734500);
  close(calc({...scenario, newN:33, repN:66}).revenue - calc(scenario).revenue, 34500);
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
