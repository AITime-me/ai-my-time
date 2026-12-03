import assert from 'node:assert/strict';
const {chromium,devices}=await import(process.env.PROFIT_PLAYWRIGHT||'playwright');
const browser=await chromium.launch({executablePath:process.env.PROFIT_CHROMIUM||undefined});
const url=process.env.PROFIT_URL||'https://aimytime.ru/profit';
const labels=['Переменный ФОТ','Постоянный ФОТ','Материалы и себестоимость','Реклама','Аренда','Налоги','Остальные расходы'];

try{
  for(const device of ['Desktop Chrome','Pixel 7','iPhone 13']){
    const page=await browser.newPage({...devices[device],defaultBrowserType:'chromium'});
    page.setDefaultTimeout(10000);
    if(process.env.PROFIT_LOCAL_HTML)await page.route(url,r=>r.fulfill({path:process.env.PROFIT_LOCAL_HTML,contentType:'text/html'}));
    await page.goto(url);
    await page.locator('main:not([inert]) #a-expenseTotal').waitFor({state:'attached'});
    await page.locator('#a-newN').evaluate(el=>el.closest('details').open=true);
    for(const [key,value] of Object.entries({newN:5,repN:5,revenueTotal:100000,expenseTotal:60000,materials:'4000.12'}))
      await page.locator('#a-'+key).fill(String(value));
    const summary=page.locator('#baseFields [data-expense-conflict]');
    await summary.getByText(/Осталось распределить: 55\s999,88 ₽/).waitFor();
    for(const name of labels) assert.ok(await page.locator('#baseFields').getByText(name,{exact:true}).isVisible(),name);
    await page.locator('#a-otherE').fill('10000.50');
    await summary.getByText(/45\s999,38 ₽/).waitFor();
    await page.locator('#a-varPay').fill('50000');
    await summary.getByText(/Превышение: 4\s000,62 ₽/).waitFor();
    await page.getByRole('button',{name:'Исправить: Переменный ФОТ'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'a-varPay');
    page.once('dialog',d=>d.dismiss());
    await page.getByRole('button',{name:'Изменить общий итог'}).click();
    assert.equal(await page.locator('#a-expenseTotal').inputValue(),'60000');
    page.once('dialog',d=>d.accept());
    await page.getByRole('button',{name:'Убрать из разбивки: Переменный ФОТ'}).click();
    assert.equal(await page.locator('#a-varPay').inputValue(),'');
    assert.equal(await page.locator('#a-expenseTotal').inputValue(),'60000');
    await summary.getByText(/45\s999,38 ₽/).waitFor();
    await page.locator('#a-varPay').fill('50000');
    page.once('dialog',d=>d.accept());
    await page.getByRole('button',{name:'Изменить общий итог'}).click();
    assert.equal(await page.locator('#a-expenseTotal').inputValue(),'64000.62');
    await summary.getByText(/Осталось распределить: 0 ₽/).waitFor();
    await page.locator('[data-tab=scenario]').click();
    for(const name of labels) assert.ok(await page.locator('#scenarioFields').getByText(name,{exact:true}).count()>0,name);
    assert.equal(await page.locator('#rub-matRate').inputValue(),'4000.12');
    assert.equal(await page.locator('#num-matRate').inputValue(),'4');
    assert.equal(await page.locator('#rub-wageRate').inputValue(),'50000');
    assert.equal(await page.locator('#num-otherE').inputValue(),'10000.5');
    assert.equal(await page.evaluate(()=>sc.matRate),.0400012);
    assert.equal(await page.evaluate(()=>calc(sc).expenses.toFixed(2)),'64000.62');
    console.log(device+': visible labels and balance, targeted correction, explicit exclusion and total change, two-digit display');
    await page.close();
  }
}finally{await browser.close();}
