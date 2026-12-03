import assert from 'node:assert/strict';
const {chromium,devices}=await import(process.env.PROFIT_PLAYWRIGHT||'playwright');
const browser=await chromium.launch({executablePath:process.env.PROFIT_CHROMIUM||undefined});
const url=process.env.PROFIT_URL||'https://aimytime.ru/profit';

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
    const page=await browser.newPage({...devices[device],defaultBrowserType:'chromium',acceptDownloads:true});
    page.setDefaultTimeout(10000);
    page.on('dialog',dialog=>dialog.accept('Тест расходов'));
    if(process.env.PROFIT_LOCAL_HTML)await page.route(url,r=>r.fulfill({path:process.env.PROFIT_LOCAL_HTML,contentType:'text/html'}));
    await page.goto(url);
    await page.locator('main:not([inert]) #a-expenseTotal').waitFor({state:'attached'});
    const date=await page.locator('#baseMonth').inputValue();
    for(const [k,v] of Object.entries({revenueTotal:400000,expenseTotal:330000.67,newN:10,repN:10,rent:50000,varPay:7600.07}))await fill(page,'a-'+k,v);
    const baseline=await page.evaluate(()=>({...base}));
    await tab(page,'scenario');
    await fill(page,'num-wageRate',50);
    await fill(page,'rub-taxRate',6000.13);
    await fill(page,'num-repN',12);
    await page.locator('#saveScenario').click();
    await page.locator('#saveIndicator').getByText('Сохранено в этом браузере').waitFor();
    for(const name of ['goal','archive','factor','data','base','scenario'])await tab(page,name);
    await page.locator('[data-loadsc]').click();
    assert.deepEqual(await page.evaluate(()=>({...base})),baseline);
    await page.reload();
    await page.locator('main:not([inert]) #a-expenseTotal').waitFor({state:'attached'});
    assert.deepEqual(await page.evaluate(()=>({...base})),baseline);
    await fill(page,'a-varPay-percent',70.9689175);
    assert.equal(await page.locator('#a-varPay').inputValue(),'283875.67');
    assert.equal(await page.locator('#a-expenseTotal').inputValue(),'330000.67');
    await page.locator('#baseFields [data-expense-conflict]').getByText(/Превышение: 3\s875 ₽/).waitFor();
    assert.match(await page.locator('#baseKPIs').innerText(),/69\s999,33/);
    assert.match(await page.locator('#baseDetails .lineitem').filter({hasText:'Переменный ФОТ'}).textContent(),/283\s875,67/);
    await tab(page,'scenario');
    await page.locator('#scenarioWarn').getByText(/выше общего итога на 3\s875 ₽/).waitFor();
    assert.equal(await page.locator('#scenarioKPIs .kpi strong').first().textContent(),'—');
    assert.equal(await page.locator('#saveScenario').isDisabled(),true);
    await page.locator('[data-loadsc]').click();
    assert.equal(await page.locator('#scenarioKPIs .kpi strong').first().textContent(),'—');
    await page.locator('#resetScenario').click();
    await page.waitForFunction(()=>sc.costRest<0);

    await tab(page,'data');
    const dl=page.waitForEvent('download');
    await page.locator('#exportData').click();
    const download=await dl;
    const file=await download.path();
    await page.locator('#importFile').setInputFiles(file);
    await page.locator('#dataStatus').getByText('Резервная копия загружена.').waitFor();
    await tab(page,'base');
    assert.deepEqual(await page.evaluate(()=>({...base})),{...baseline,varPay:283875.67});
    await page.locator('#baseExpenseConflict').getByText(/выше общего итога на 3\s875 ₽/).waitFor();
    await tab(page,'goal');
    await page.locator('#goalWarn').getByText(/выше общего итога на 3\s875 ₽/).waitFor();
    await page.locator('#goalResults [data-actual-expenses]').click();
    await fill(page,'a-varPay',280000.67);
    await page.waitForFunction(()=>!document.querySelector('#baseExpenseConflict').textContent);
    assert.equal(await page.locator('#baseMonth').inputValue(),date);
    assert.equal(await page.locator('#a-expenseTotal').inputValue(),'330000.67');
    await tab(page,'scenario');
    assert.notEqual(await page.locator('#scenarioKPIs .kpi strong').first().textContent(),'—');
    console.log(device+': exact facts after sliders/tabs/restore/reload, immediate mismatch, safe forecast, export/import, explicit reconciliation');
    await page.close();
  }
}finally{await browser.close();}
