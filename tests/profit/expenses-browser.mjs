import assert from 'node:assert/strict';
const {chromium,devices}=await import(process.env.PROFIT_PLAYWRIGHT||'playwright');
const browser=await chromium.launch({executablePath:process.env.PROFIT_CHROMIUM||undefined});
const url=process.env.PROFIT_URL||'https://aimytime.ru/profit';
const checks=[];

async function fill(page,id,value){
  const field=page.locator('#'+id);
  await field.evaluate(el=>{
    for(let parent=el.parentElement;parent;parent=parent.parentElement)
      if(parent.tagName==='DETAILS')parent.open=true;
  });
  await field.fill(String(value));
}
const tab=(page,name)=>page.locator(`[data-tab="${name}"]`).click();

try{
  for(const device of ['Desktop Chrome','Pixel 7','iPhone 13']){
    const page=await browser.newPage({...devices[device],defaultBrowserType:'chromium'});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',d=>d.accept());
    if(process.env.PROFIT_LOCAL_HTML)await page.route(url,r=>r.fulfill({path:process.env.PROFIT_LOCAL_HTML,contentType:'text/html'}));
    await page.goto(url);
    await page.locator('main:not([inert]) #a-varPay').waitFor({state:'attached'});
    await fill(page,'baseMonth','2026-11');
    for(const [key,value] of Object.entries({newN:30,newR:111000,repN:60,repR:234000,otherR:10000,
      revenueTotal:355000,expenseTotal:250000,rent:50000,varPay:6745}))await fill(page,'a-'+key,value);
    assert.equal(await page.locator('#a-varPay-percent').inputValue(),'1.9');
    await fill(page,'a-varPay-percent',50);
    assert.equal(await page.locator('#a-varPay').inputValue(),'177500');
    for(const [key,value] of Object.entries({materials:10000,taxes:5000,fixedPay:5000}))await fill(page,'a-'+key,value);
    assert.match(await page.locator('#baseKPIs').innerText(),/105\s000/);
    const basis=await page.evaluate(()=>{const f=fact(base);return {expenses:f.expenses,rest:f.x.costRest};});
    assert.deepEqual(basis,{expenses:250000,rest:2500});
    assert.match(await page.locator('#baseDetails .lineitem').filter({hasText:'Общий ФОТ'}).first().textContent(),/182\s500/);
    assert.match(await page.locator('#baseDetails .lineitem').filter({hasText:'Расходы на контент'}).textContent(),/—/);

    await tab(page,'scenario');
    assert.equal(await page.locator('#rub-wageRate').inputValue(),'177500');
    await fill(page,'rub-wageRate',35500);
    await page.waitForFunction(()=>document.querySelector('#num-wageRate').value==='10');
    assert.equal(await page.locator('#range-wageRate').inputValue(),'10');
    await fill(page,'num-wageRate',50);
    await page.waitForFunction(()=>document.querySelector('#rub-wageRate').value==='177500');
    await fill(page,'rub-matRate',14200);
    await page.waitForFunction(()=>document.querySelector('#num-matRate').value==='4');
    await fill(page,'num-taxRate',2);
    await page.waitForFunction(()=>document.querySelector('#rub-taxRate').value==='7100');
    await fill(page,'num-newN',33);
    await fill(page,'num-repN',66);
    await page.waitForFunction(()=>document.querySelector('#rub-wageRate').value==='194750');
    assert.equal(await page.locator('#rub-matRate').inputValue(),'15580');
    assert.equal(await page.locator('#rub-taxRate').inputValue(),'7790');
    assert.match(await page.locator('#scenarioDetails .lineitem').filter({hasText:'Общий ФОТ'}).first().textContent(),/199\s750/);

    await page.locator('#scenarioToPlan').click();
    assert.equal(await page.locator('#plan-rub-wageRate').inputValue(),'194750');
    await fill(page,'plan-rub-wageRate',155800);
    assert.equal(await page.locator('#plan-wageRate').inputValue(),'40');
    await fill(page,'plan-wageRate',50);
    assert.equal(await page.locator('#plan-rub-wageRate').inputValue(),'194750');
    await tab(page,'goal');
    await fill(page,'target',150000);
    await fill(page,'goalCheck',10);
    const goal=await page.evaluate(()=>goalCandidates.find(candidate=>candidate.name==='Средний чек'));
    assert.ok(goal);
    assert.ok(Math.abs(goal.q.wages-goal.q.revenue*.5)<1e-7);
    assert.match(await page.locator('#goalKPIs .lineitem').filter({hasText:'Общий ФОТ'}).first().textContent(),/182\s500/);
    assert.deepEqual(errors,[]);
    checks.push({device,baselineExpenses:250000,unallocated:2500,forecastWages:194750});
    await page.close();
  }
  console.log(JSON.stringify(checks));
}finally{await browser.close();}
