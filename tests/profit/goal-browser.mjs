import assert from 'node:assert/strict';
const {chromium,devices}=await import(process.env.PROFIT_PLAYWRIGHT||'playwright');
const browser=await chromium.launch({executablePath:process.env.PROFIT_CHROMIUM||undefined});
const url=process.env.PROFIT_URL||'https://aimytime.ru/profit';
const moneyText=s=>s.replace(/\s/g,'').replace('₽','');

try{
 for(const profile of ['Desktop Chrome','Pixel 7','iPhone 13']){
   const page=await browser.newPage({...devices[profile],defaultBrowserType:'chromium'});
   page.setDefaultTimeout(10000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   if(process.env.PROFIT_LOCAL_HTML)await page.route('**/*',r=>r.request().url()===url?
     r.fulfill({path:process.env.PROFIT_LOCAL_HTML,contentType:'text/html'}):r.abort());
   await page.goto(url);
   const tab=name=>page.locator('[data-tab="'+name+'"]').click();
   const fill=async(id,value)=>{
     const el=page.locator('#'+id);
     await el.evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
     await el.fill(String(value));
   };
   await page.locator('#a-revenueTotal').waitFor();
   for(const [key,value] of Object.entries({revenueTotal:100000,expenseTotal:50000,newN:10,newR:100000,repN:0,repR:0,otherR:0,
    totalLeads:100,handled:80,soldLeads:10,paid:40,other:40,orgLeads:20,reach:100,imp:200,clicks:80,orgReach:100,orgVisits:40,orgVia:10,ads:10000,hNew:1,hRep:1})){
     await fill('a-'+key,value);
   }
   const factual=await page.evaluate(()=>JSON.stringify(base));
   await tab('goal');
   await fill('target',1000000);
   await fill('targetCost',100000);
   const summary=page.locator('#goalKPIs .kpi strong');
   assert.deepEqual((await summary.allTextContents()).map(moneyText),['50000','1000000','950000','100000','1050000']);
   const card=page.locator('.goal-card').filter({has:page.getByRole('heading',{name:'Увеличить первичные продажи',exact:true})});
   const currency=label=>card.locator('.lineitem').filter({hasText:label}).innerText().then(s=>moneyText(s.replace(label,'')));
   assert.equal(await currency('Прогноз прибыли'),'1000000');
   assert.equal(await currency('Прогноз выручки'),'1150000');
   assert.equal(await currency('Прогноз расходов'),'150000');
   assert.match(await card.innerText(),/10 → 115/);
   assert.equal(await page.getByRole('heading',{name:'Конверсия в запись',exact:true}).count(),0);
   await fill('goalLead',1100);
   const header=page.locator('#goalPeriod');
   const month=await header.textContent();
   if(profile==='Desktop Chrome'&&process.env.GOAL_SCREENSHOT){
     await page.locator('#tab-goal .current-section').scrollIntoViewIfNeeded();
     await page.screenshot({path:process.env.GOAL_SCREENSHOT});
   }
   await card.getByRole('button',{name:'Открыть в моделировании'}).click();
   for(const [label,value] of [['Выручка','1150000'],['Расходы','150000'],['Условная прибыль / мес.','1000000']]){
     const kpi=page.locator('#scenarioKPIs .kpi').filter({has:page.getByText(label,{exact:true})}).locator('strong');
     assert.equal(moneyText(await kpi.textContent()),value);
   }
   assert.equal(await page.locator('#scenarioPeriod').textContent(),month);
   assert.equal(await page.locator('#num-newN').inputValue(),'115');
   assert.equal(await page.locator('#num-extra').inputValue(),'100000');
   assert.ok(await page.locator('.goal-changed').count()>=2);
   assert.match(await page.locator('#scenarioFields').innerText(),/Ограничения.*1\s100%/);
   assert.doesNotMatch(await page.locator('#scenarioFields').innerText(),/Нет согласованных данных воронки/);
   const delta=page.locator('#scenarioKPIs .kpi').filter({has:page.getByText('Условный прирост',{exact:true})});
   assert.match(await delta.innerText(),/950\s*000/);
   await page.locator('#scenarioToPlan').click();
   await page.locator('#tab-plan').waitFor();
   const monthly=await page.evaluate(()=>{
     const last=planRows(planDraft).at(-1);
     return {mode:planDraft.target.mode,sales:last.news,profit:last.plan,revenue:last.revenue,expenses:last.expenses};
   });
   assert.deepEqual(monthly,{mode:'volume',sales:115,profit:1000000,revenue:1150000,expenses:150000});
   assert.match(await page.locator('#planKPIs').innerText(),/Прибыль последнего месяца\s*1\s*000\s*000/);
   await tab('scenario');

   await page.locator('#saveIndicator').getByText('Сохранено в этом браузере').waitFor();
   await page.reload();
   await page.locator('#a-revenueTotal').waitFor();
   assert.equal(await page.evaluate(()=>JSON.stringify(base)),factual);
   await tab('scenario');
   await page.locator('#backToGoal').click();
   assert.equal(await page.locator('#target').inputValue(),'1000000');
   assert.equal(await page.locator('#goalLead').inputValue(),'1100');
   assert.equal(await page.evaluate(()=>JSON.stringify(base)),factual);
   await page.evaluate(()=>{
     const one='2026-09',two='2026-10';
     periods[one]={...base,newR:null,repR:null};
     periods[two]={...periods[one],reach:200,imp:400,orgReach:200,revenueTotal:90000};
     $('monthA').value=one;$('monthB').value=two;
   });
   await tab('factor');
   const factors=page.locator('#factorRows');
   assert.match(await factors.innerText(),/Средний чек/);
   assert.match(await factors.innerText(),/10\s*000 ₽ → 9\s*000 ₽/);
   assert.match(await factors.innerText(),/Охват и частота платной рекламы/);
   assert.match(await factors.innerText(),/Органический охват/);
   const traffic=page.locator('#periodMetrics');
   assert.match(await traffic.innerText(),/Платный охват · в модели/);
   assert.match(await traffic.innerText(),/Стоимость платной заявки · для сравнения/);
   await page.evaluate(()=>{
     const one='2026-09',two='2026-10';
     const common={...blank(),revenueTotal:32000,expenseTotal:10000,newN:20,repN:10};
     periods[one]={...common,otherR:2000};
     periods[two]={...common};
     refreshCompare();
   });
   assert.match(await page.locator('#factorChart').innerText(),/Изменений факторов нет/);
   assert.doesNotMatch(await factors.innerText(),/Средний чек|Остальная выручка/);

   assert.deepEqual(errors,[]);
   console.log(profile,'goal → scenario → reload → goal OK');
   await page.close();
 }
}finally{await browser.close();}
