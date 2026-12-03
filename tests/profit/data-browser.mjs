import assert from 'node:assert/strict';
const {chromium,devices}=await import(process.env.PROFIT_PLAYWRIGHT||'playwright');
const browser=await chromium.launch({executablePath:process.env.PROFIT_CHROMIUM||undefined});
const url=process.env.PROFIT_URL||'https://aimytime.ru/profit';

try{
  for(const device of ['Desktop Chrome','Pixel 7','iPhone 13']){
    const context=await browser.newContext({...devices[device],defaultBrowserType:'chromium',acceptDownloads:true});
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    if(process.env.PROFIT_LOCAL_HTML)await page.route(url,r=>r.fulfill({path:process.env.PROFIT_LOCAL_HTML,contentType:'text/html'}));
    await page.goto(url);
    await page.locator('main:not([inert]) #a-revenueTotal').waitFor({state:'attached'});
    const nav=page.getByRole('navigation',{name:'Разделы калькулятора'});
    const manage=nav.getByRole('button',{name:'Управление данными'});
    assert.ok(await manage.isVisible());
    assert.equal(await manage.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),true);
    assert.equal(await manage.evaluate(el=>el.closest('details')===null),true);
    assert.equal(await manage.evaluate(el=>getComputedStyle(el).fontSize===getComputedStyle(el.previousElementSibling).fontSize),true);
    const month=await page.locator('#baseMonth').inputValue();
    await page.locator('#a-revenueTotal').fill('100000');
    await page.locator('#a-expenseTotal').fill('50000');
    if(device==='Desktop Chrome'){
      await nav.getByRole('button',{name:'Мои месяцы'}).focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'dataPanel');
      await page.keyboard.press('Enter');
    }else await manage.tap();
    assert.equal(await manage.getAttribute('aria-current'),'true');
    const panel=page.getByRole('region',{name:'Управление данными'});
    assert.equal(await page.evaluate(()=>document.activeElement.id),'dataHeading');
    const actions=panel.getByRole('button');
    assert.deepEqual(await actions.allTextContents(),[
      'Скачать резервную копию','Загрузить резервную копию','Удалить все данные',
    ]);
    assert.equal(await actions.evaluateAll(nodes=>nodes.every(node=>{
      const box=node.getBoundingClientRect();
      return box.height>=44&&box.width>0&&box.right<=document.documentElement.clientWidth+1;
    })),true);

    const dl=page.waitForEvent('download');
    await panel.getByRole('button',{name:'Скачать резервную копию'}).click();
    const backup=await dl;
    const savedPath=await backup.path();
    assert.match(backup.suggestedFilename(),/\.json$/);
    assert.ok(savedPath);
    const clear=panel.getByRole('button',{name:'Удалить все данные'});
    page.once('dialog',dialog=>dialog.dismiss());
    await clear.click();
    assert.equal(await page.evaluate(key=>periods[key].revenueTotal,month),100000);
    page.once('dialog',dialog=>dialog.accept());
    await clear.click();
    await panel.getByRole('status').getByText('Личная история удалена.').waitFor();
    await page.locator('#saveIndicator').getByText('Сохранено в этом браузере').waitFor();
    await page.reload();
    await page.locator('main:not([inert]) #a-revenueTotal').waitFor({state:'attached'});
    assert.equal(await page.locator('#a-revenueTotal').inputValue(),'');
    await manage.click();
    page.once('dialog',dialog=>dialog.accept());
    const chooser=page.waitForEvent('filechooser');
    await panel.getByRole('button',{name:'Загрузить резервную копию'}).click();
    await (await chooser).setFiles(savedPath);
    await panel.getByRole('status').getByText('Резервная копия загружена.').waitFor();
    assert.equal(await page.evaluate(key=>periods[key].revenueTotal,month),100000);
    assert.equal(await manage.getAttribute('aria-current'),'true');
    console.log(device+': navigation, keyboard/touch, download, cancel, confirmed delete, restore');
    await context.close();
  }
}finally{await browser.close();}
