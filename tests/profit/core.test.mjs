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
for (const [start, end] of [['planCoverage', 'validateWorkspace'], ['canonical', 'planGroups'], ['makeDraft', 'renderPlanFields']]) {
  vm.runInContext(source.slice(source.indexOf('function '+start+'('), source.indexOf('function '+end+'(')), core);
}
vm.runInContext("const scenarioTemplate=fact(blank()).x; const goodMonth=s=>/^\\d{4}-\\d{2}$/.test(s);", core);
vm.runInContext(source.slice(source.indexOf('function validateScenario('),source.indexOf('function planCoverage(')),core);
const { fact, calc, setVariableExpense, reconcileChecks, attribution, planRows, makeDraft, validateDraft } = vm.runInContext('({ fact, calc, setVariableExpense, reconcileChecks, attribution, planRows, makeDraft, validateDraft })', core);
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

test('plan-to-actual retains concrete volume and rent factors after a saved-plan round trip', () => {
  const planBase={...data,materials:null,varPay:null,taxes:null,rent:50000};
  const actual={...planBase,newN:33,newR:122100,repN:66,repR:257400,revenueTotal:389500,rent:52000,expenseTotal:177000};
  core.inputs={'2026-11':planBase,'2026-12':actual};
  vm.runInContext('periods=inputs',core);
  const draft=makeDraft('2026-11');
  const persisted=validateDraft(JSON.parse(JSON.stringify(draft)));
  // Edit the base month after locking the plan: the locked plan retains its evidence.
  core.inputs['2026-11']={revenueTotal:355000,expenseTotal:175000};
  const row=planRows(persisted)[0];
  const comparison=attribution(row.pf,row.actualFact);
  assert.deepEqual(Array.from(comparison.rows,({label,v})=>[label,v]),[
    ['Количество первичных продаж',11100],
    ['Количество повторных продаж',23400],
    ['Аренда',-2000],
  ]);
  close(comparison.rows.reduce((sum,r)=>sum+r.v,0),row.actual-row.plan);
  assert.equal(row.pf.otherKnown,true);
  assert.equal(row.pf.countsKnown,true);

  const {coverage,...legacy}=persisted;
  const before=planRows(validateDraft(legacy));
  assert.deepEqual(Array.from(planRows(persisted),r=>[r.plan,r.revenue,r.expenses]),
    Array.from(before,r=>[r.plan,r.revenue,r.expenses]));
  assert.deepEqual(Array.from(attribution(before[0].pf,before[0].actualFact).rows,r=>r.label),
    ['Общая выручка','Общие расходы']);
});

test('plan-to-actual uses measured paid leads but does not invent absent organic coverage', () => {
  const baseFunnel={...data,totalLeads:100,handled:80,booked:40,soldLeads:30,paid:30,other:70};
  const actual={...baseFunnel,totalLeads:110,handled:88,booked:44,soldLeads:33,paid:40,other:70,orgLeads:0,
    newN:33,newR:122100,revenueTotal:366100,expenseTotal:175000};
  core.inputs={'2026-11':baseFunnel,'2026-12':actual};
  vm.runInContext('periods=inputs',core);
  const row=planRows(makeDraft('2026-11'))[0];
  assert.equal(row.pf.sourceKeys,'paid,other');
  const q=attribution(row.pf,row.actualFact);
  close(q.rows.find(r=>r.label==='Платные заявки').v,11100*(1-.25*(1+355000/366100)/2));
  assert.ok(!q.rows.some(r=>r.label==='Органические заявки'));
  close(q.rows.reduce((sum,r)=>sum+r.v,0),row.actual-row.plan);
});

test('plan coverage keeps missing revenue and costs unclassified', () => {
  core.inputs={'2026-11':{...blank(),revenueTotal:355000,expenseTotal:175000}};
  vm.runInContext('periods=inputs',core);
  const row=planRows(makeDraft('2026-11'))[0];
  assert.equal(row.pf.countsKnown,false);
  assert.equal(row.pf.splitKnown,false);
  assert.equal(row.pf.otherKnown,false);
  assert.equal(row.pf.sourceKeys,'');
  assert.equal(row.pf.costKeys.length,0);
});

test('refining factual expenses shifts amounts out of the residual without increasing the total', () => {
  const basis={...data,expenseTotal:250000,materials:null,varPay:6745,taxes:null,rent:50000};
  const f=fact(basis);
  const revised=fact({...basis,varPay:177500,fixedPay:5000,materials:10000,taxes:5000});
  assert.equal(revised.x.wageRate,.5);
  close(revised.x.costRest,2500);
  close(calc(f.x).expenses,250000);
  close(calc(revised.x).expenses,250000);
  close(revised.profit,f.profit);
  assert.equal(f.costKeys.includes('fixedPay'),false);
  assert.equal(revised.costKeys.includes('fixedPay'),true);
  const conflict=fact({...basis,varPay:300000});
  assert.equal(conflict.useExpenseDetail,false);
  close(calc(conflict.x).expenses,250000);
});

test('rubles and percentage replace the same variable cost; growth uses the stored rates', () => {
  const f=fact({...data,materials:10000,varPay:177500,taxes:5000,rent:50000,fixedPay:5000,expenseTotal:250000});
  const forecast={...f.x};
  for(const [key,result,amount] of [['matRate','materials',14200],['wageRate','wages',35500],['taxRate','tax',7100]]){
    assert.ok(setVariableExpense(forecast,key,amount,true,data.revenueTotal));
    close(calc(forecast)[result],amount);
  }
  assert.ok(setVariableExpense(forecast,'wageRate',50,false,data.revenueTotal));
  close(calc(forecast).wages,177500);
  close(forecast.costRest,2500);
  const up=calc({...forecast,newN:33,repN:66});
  close(up.revenue,389500);
  close(up.wages,194750);
  close(up.materials,15580);
  close(up.tax,7790);
  const zero={...forecast};
  assert.ok(setVariableExpense(zero,'wageRate',5000,true,0));
  assert.equal(zero.wageRate,0);
  close(calc(zero).wages,5000);
  assert.ok(setVariableExpense(zero,'wageRate',10,false,0));
  assert.equal(zero.wageZero,0);
  close(calc(zero).wages,35500);
});

test('an inconsistent expense split preserves entered amounts and the authoritative total', () => {
  const f=fact({...blank(),revenueTotal:400000,expenseTotal:330000.67,rent:50000,varPay:283875.67});
  assert.equal(f.expenseConflict,3875);
  assert.equal(f.useExpenseDetail,false);
  assert.equal(f.costMixKnown,false);
  close(f.x.costRest,-3875);
  close(calc(f.x).wages,283875.67);
  close(calc(f.x).expenses,330000.67);
  close(calc(f.x).profit,69999.33);
  const mereFloat=fact({...blank(),expenseTotal:.3,rent:.1,varPay:.2});
  assert.equal(mereFloat.expenseConflict,0);
  close(calc(mereFloat.x).expenses,.3);
});

test('conflicting source counts keep totals and do not create source contributions', () => {
  const a = {...data, totalLeads:100, handled:80, soldLeads:20, paid:40, other:40, orgLeads:20};
  const b = {...a, paid:90};
  const f = fact(b);
  assert.equal(f.sourceConflict,50);
  assert.equal(f.sourceKeys,'');
  assert.equal(f.x.totalLeadsOnly,true);
  assert.equal(calc(f.x).leads,100);
  assert.equal(b.paid,90);
  const result = attribution(fact(a),f);
  assert.ok(result.rows.every(row=>Math.abs(row.v)<.01));
  assert.ok(result.rows.every(row=>!row.keys?.includes('paid')&&!row.keys?.includes('org')));
});

test('revenue discrepancy preserves entered amounts, totals and factual profit', () => {
  const entered = {...data,newR:130000};
  const f = fact(entered);
  assert.equal(f.revenueConflict,19000);
  assert.equal(f.detailedRevenue,374000);
  assert.equal(f.revenue,355000);
  assert.equal(f.profit,180000);
  assert.equal(entered.newR,130000);
  assert.equal(f.splitKnown,false);
  assert.equal(attribution(fact(data),f).rows.reduce((s,row)=>s+row.v,0),0);
});

test('organic conversion combines both routes and restored fields remain editable', () => {
 const x = {...fact({...data,totalLeads:100,handled:80,soldLeads:20}).x,totalLeadsOnly:false,
   orgMode:'traffic',orgReach:100,orgVisitRate:1,orgLeadCR:1,orgDirectRate:.5};
 const issues = vm.runInContext('forecastIssues',core);
 const check = vm.runInContext('validateScenario',core);
 assert.equal(issues(fact(data),check(x)).length,1);
 assert.equal(check(x).orgDirectRate,.5);
 assert.equal(issues(fact(data),{...x,orgDirectRate:0}).length,0);
 assert.equal(issues(fact(data),{...x,totalLeadsOnly:true}).length,0);
});

test('a new annual draft rejects invalid source scenarios and invalid intermediate months', () => {
  const month='2026-11';
  const entered={...data,totalLeads:100,handled:80,soldLeads:20,paid:40,other:40,orgLeads:20};
  core.testMonth=month;
  core.testPeriod=entered;
  vm.runInContext('periods[testMonth]=testPeriod;',core);
  const start={...fact(entered).x,orgMode:'traffic',orgVisitRate:.8,orgLeadCR:1,orgDirectRate:.2};
  const target={...start,orgVisitRate:1,orgLeadCR:.8};
  vm.runInContext(source.slice(source.indexOf('function draftIssues('),source.indexOf('function updatePlan(')),core);
  const validation=vm.runInContext('draftIssues',core);
  assert.equal(validation({baseMonth:month,start,target}).length,1);
  assert.equal(validation({baseMonth:month,start,target:{...target,orgDirectRate:0}}).length,0);
  core.testScenario={...target,orgDirectRate:.3};
  assert.equal(vm.runInContext('sc=testScenario; makeDraft(testMonth,true)',core),null);
});

const goalStart=source.indexOf('function goalTotals(');
vm.runInContext(source.slice(goalStart,source.indexOf('function goalValue(')),core);
const {solveGoal,goalTotals}=vm.runInContext('({solveGoal,goalTotals})',core);

test('goal separates new spending from required net profit and does not recommend losses',()=>{
 const raw={...blank(),newN:10,newR:100000,repN:0,repR:0,otherR:0,revenueTotal:100000,expenseTotal:50000};
 const f=fact(raw);
 assert.deepEqual({...goalTotals(f.profit,1000000,100000)},{gain:950000,effect:1050000});
 const solved=solveGoal(f,raw,1000000,100000);
 const direct=solved.results.find(r=>r.metrics[0].key==='newN');
 assert.ok(direct.reached);
 assert.equal(direct.y.newN,115);
 assert.equal(direct.q.profit,1000000);
 close(calc(direct.y).profit,direct.q.profit);
 assert.equal(direct.y.extra,100000);
 assert.equal(f.costMixKnown,false);
 const capped=solveGoal(f,raw,1000000,100000,{lead:10,check:10,repeat:0});
 assert.ok(capped.results.every(r=>!r.reached));
 assert.ok(capped.results.every(r=>r.q.profit<=f.profit));
});

test('goal reports capacity, negative contribution and cost-specific reductions',()=>{
 const raw={...blank(),newN:10,newR:1000,repN:0,repR:0,otherR:0,revenueTotal:1000,expenseTotal:1200,
  materials:1100,fixedOther:100,varPay:0,taxes:0,cap:10,hNew:1,hRep:1};
 const f=fact(raw),solved=solveGoal(f,raw,500,0);
 assert.equal(solved.results.find(r=>r.metrics[0].key==='newN').reached,false);
 assert.match(solved.results.find(r=>r.metrics[0].key==='newCheck').reason,/положительного вклада/);
 const cutting=solved.results.find(r=>r.metrics[0].key==='fixedOther');
 assert.equal(cutting.y.fixedOther,0);
 assert.equal(cutting.q.profit,-100);
 assert.equal(cutting.reached,false);
});

test('goal charges advertising only on additional paid applications by opt-in',()=>{
 const raw={...data,totalLeads:100,handled:80,soldLeads:20,paid:40,other:40,orgLeads:20,ads:10000};
 const f=fact(raw);
 const candidate=paid=>solveGoal(f,raw,f.profit+40000,0,{paid}).results.find(r=>r.name==='Увеличить входящие заявки');
 assert.ok(candidate(false).reached&&candidate(true).reached);
 assert.equal(candidate(false).y.ads,10000);
 assert.equal(candidate(false).y.paid,40);
 const selected=candidate(true);
 close(selected.y.ads-10000,(selected.y.paid-40)*250);
 assert.equal(solveGoal(f,raw,f.profit+40000,0).results.filter(r=>r.name==='Конверсия в запись').length,0);
});

test('paid and organic reach retain offsetting contributions on a pooled average check',()=>{
 const base={...blank(),newN:20,repN:10,otherR:2000,revenueTotal:32000,expenseTotal:10000,
  totalLeads:100,handled:80,soldLeads:20,paid:40,other:40,orgLeads:20,reach:100,imp:200,clicks:80,
  orgReach:100,orgVisits:50,orgVia:10};
 const next={...base,reach:200,imp:400,orgReach:200};
 for(const full of [false,true]){
   const detail=full?{newR:20000,repR:10000}:{};
   const a=fact({...base,...detail}),b=fact({...next,...detail});
   const q=attribution(a,b);
   close(q.start,a.profit);
   close(q.end,b.profit);
   close(q.rows.reduce((sum,r)=>sum+r.v,0),0);
   assert.ok(q.rows.some(r=>r.keys.includes('reach')&&r.v>0));
   assert.ok(q.rows.some(r=>r.keys.includes('ctr')&&r.v<0));
   assert.ok(q.rows.some(r=>r.keys.includes('orgReach')&&r.v>0));
 }
});

test('a direct-sales goal remains a direct-sales annual plan starting from factual sales',()=>{
 const month='2026-12';
 const raw={...blank(),revenueTotal:100000,expenseTotal:50000,newN:10,newR:100000,repN:0,repR:0,otherR:0,
   totalLeads:100,handled:80,soldLeads:10,paid:40,other:40,orgLeads:20};
 const f=fact(raw);
 assert.equal(f.x.mode,'detail');
 const candidate=solveGoal(f,raw,1000000,100000).results.find(r=>r.metrics[0].key==='newN');
 assert.equal(candidate.y.mode,'volume');
 core.testMonth=month;core.testPeriod=raw;core.testScenario=candidate.y;
 const draft=vm.runInContext(`periods[testMonth]=testPeriod;sc=testScenario;
   globalThis.document={getElementById:()=>({value:testMonth})};makeDraft(testMonth,true)`,core);
 const resumed=validateDraft(JSON.parse(JSON.stringify(draft)));
 assert.equal(resumed.start.mode,'volume');
 assert.equal(resumed.target.mode,'volume');
 assert.equal(calc(resumed.start).newN,10);
 close(calc(resumed.start).profit,50000);
 const last=planRows(resumed).at(-1);
 assert.equal(last.news,115);
 assert.equal(last.revenue,candidate.q.revenue);
 assert.equal(last.expenses,candidate.q.expenses);
 assert.equal(last.plan,1000000);
});

test('undisclosed other revenue is not a change in check or other revenue',()=>{
 const raw={...blank(),revenueTotal:32000,expenseTotal:10000,newN:20,repN:10,
   totalLeads:100,handled:80,soldLeads:20,paid:40,other:40,orgLeads:20};
 const pairs=[
   [{...raw,otherR:2000},{...raw,otherR:null}],
   [{...raw,otherR:2000,newR:20000,repR:10000},{...raw,otherR:null,newR:22000,repR:10000}]
 ];
 for(const [before,after] of pairs){
   const q=attribution(fact(before),fact(after));
   assert.equal(q.rows.length,0);
   close(q.start,22000);
   close(q.end,22000);
 }
 const changed=attribution(fact({...raw,otherR:2000}),fact({...raw,otherR:null,revenueTotal:35000}));
 assert.equal(changed.rows.length,1);
 assert.equal(changed.rows[0].label,'Средний чек (расчётный)');
 close(changed.rows[0].v,3000);
});
