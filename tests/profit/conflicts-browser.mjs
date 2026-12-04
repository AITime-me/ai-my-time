import assert from 'node:assert/strict';
const {chromium,devices}=await import(process.env.PROFIT_PLAYWRIGHT||'playwright');
const browser=await chromium.launch({executablePath:process.env.PROFIT_CHROMIUM||undefined});
const url=process.env.PROFIT_URL||'https://aimytime.ru/profit';
try{
 for(const profile of ['Desktop Chrome','Pixel 7','iPhone 13']) {
  const page=await browser.newPage({...devices[profile],defaultBrowserType:'chromium'});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>dialog.accept('Контрольный сценарий'));
  page.setDefaultTimeout(10000);
  if(process.env.PROFIT_LOCAL_HTML)await page.route('**/*',r=>r.request().url()===url?
    r.fulfill({path:process.env.PROFIT_LOCAL_HTML,contentType:'text/html'}):r.abort());
  await page.goto(url);
  await page.locator('#a-revenueTotal').waitFor();
  const tab=name=>page.locator('[data-tab="'+name+'"]').click();
  const fill=async(id,value)=>{
   const input=page.locator('#'+id);
   await input.evaluate(el=>{for(let item=el.parentElement;item;item=item.parentElement)if(item.tagName==='DETAILS')item.open=true;});
   await input.fill(String(value));
  };
  for(const [k,v] of Object.entries({revenueTotal:10000,expenseTotal:4000,newN:20,newR:10000,repN:0,repR:0,
   totalLeads:100,handled:80,soldLeads:20,paid:40,other:40,orgLeads:20,orgReach:100,orgVisits:40,orgVia:10,materials:1000}))
   await fill('a-'+k,v);
  const initial=await page.evaluate(()=>({...base}));
  assert.equal(await page.locator('#a-taxes').inputValue(),'');
  await fill('a-paid',90);
  await page.locator('#baseFields [data-input-conflict="source"]:visible').first().getByText(/на 50 заявок больше/).waitFor();
  const compare=await page.evaluate(initial=>attribution(fact(initial),fact(base)),initial);
  assert.ok(compare.rows.every(row=>Math.abs(row.v)<.01));
  assert.equal(await page.locator('#a-paid').inputValue(),'90');
  await tab('scenario');
  assert.equal(await page.locator('#num-paid').count(),0);
  await tab('base');await fill('a-paid',40);
  await fill('a-newR',11000);
  await page.locator('#baseFields [data-input-conflict="revenue"]:visible').first().getByText(/1\s000 ₽/).waitFor();
  assert.match(await page.locator('#baseKPIs').innerText(),/6\s000/);
  assert.equal(await page.locator('#a-newR').inputValue(),'11000');
  await tab('scenario');
  assert.ok(await page.locator('#saveScenario').isDisabled());
  assert.equal(await page.locator('#scenarioTree').innerHTML(),'');
  await tab('goal');assert.match(await page.locator('#goalWarn').innerText(),/Статьи выручки выше/);
  await tab('base');await fill('a-newR',10000);
  const month=await page.locator('#baseMonth').inputValue();
  await tab('scenario');
  await fill('num-orgVisitRate',100);await fill('num-orgLeadCR',100);await fill('num-orgDirectRate',50);
  await page.locator('#scenarioWarn').getByText(/выше 100%/).waitFor();
  assert.ok(await page.locator('#saveScenario').isDisabled());
  assert.ok(await page.locator('#scenarioToPlan').isDisabled());
  await page.locator('#saveIndicator').getByText('Сохранено в этом браузере').waitFor();
  await page.reload();await page.locator('#a-revenueTotal').waitFor();
  await tab('scenario');
  assert.match(await page.locator('#scenarioWarn').innerText(),/выше 100%/);
  assert.equal(await page.locator('#num-orgDirectRate').inputValue(),'50');
  await fill('num-orgDirectRate',0);
  await page.waitForFunction(()=>!document.getElementById('saveScenario').disabled);
  const rate=page.locator('#range-orgDirectRate');
  assert.equal(await rate.getAttribute('step'),'0.01');
  await rate.press('ArrowRight');
  await page.locator('#scenarioWarn').getByText(/выше 100%/).waitFor();
  assert.equal(await page.locator('#num-orgDirectRate').inputValue(),'0.01');
  await fill('num-orgLeadCR',50);
  await page.waitForFunction(()=>!document.getElementById('saveScenario').disabled);
  await page.locator('#saveScenario').click();
  await page.locator('#scenarioToPlan').click();
  await fill('plan-orgLeadCR',100);await fill('plan-orgDirectRate',50);
  await page.locator('#planNotes').getByText(/выше 100%/).waitFor();
  assert.ok(await page.locator('#lockPlan').isDisabled());
  assert.equal(await page.locator('#planChart').innerHTML(),'');
  await fill('plan-orgLeadCR',50);
  await fill('plan-orgDirectRate',0);
  assert.equal(await page.locator('#lockPlan').isDisabled(),false);
  await page.locator('#lockPlan').click();
  const locked=await page.evaluate(()=>JSON.stringify(plans));
  await tab('base');await fill('a-newR',11000);
  await tab('plan');assert.equal(await page.evaluate(()=>JSON.stringify(plans)),locked);
  assert.notEqual(await page.locator('#planChart').innerHTML(),'');
  await tab('base');await fill('a-newR',10000);
  await page.locator('#baseMonth').fill('2020-01');
  assert.equal(await page.locator('#a-revenueTotal').inputValue(),'');
  await page.locator('#baseMonth').fill(month);
  assert.equal(await page.locator('#a-revenueTotal').inputValue(),'10000');
  await tab('scenario');await page.locator('[data-loadsc]').click();
  assert.equal(await page.locator('#num-orgLeadCR').inputValue(),'50');
  assert.deepEqual(errors,[]);
  console.log(profile,'OK');
  await page.close();
 }
}finally{await browser.close();}
