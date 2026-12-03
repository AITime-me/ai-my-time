import assert from 'node:assert/strict';
const { chromium, devices } = await import(process.env.PROFIT_PLAYWRIGHT || 'playwright');

const url = process.env.PROFIT_URL || 'https://aimytime.ru/profit';
const browser = await chromium.launch({ executablePath: process.env.PROFIT_CHROMIUM || undefined });
const facts = { newN:30, newR:111000, repN:60, repR:234000, otherR:10000, revenueTotal:355000, expenseTotal:175000, rent:50000 };
const checks = [];

async function fill(page, id, value) {
  const input = page.locator('#'+id);
  await input.evaluate(el => { for (let parent=el.parentElement; parent; parent=parent.parentElement) if(parent.tagName==='DETAILS')parent.open=true; });
  await input.fill(String(value));
}
const tab = (page, name) => page.locator(`[data-tab="${name}"]`).click();
async function revenue(page, expected) {
  const amount = new Intl.NumberFormat('ru-RU').format(expected).replace(/\s/g, '');
  await page.waitForFunction(value =>
    document.querySelector('#scenarioKPIs').innerText.replace(/\s/g, '').includes(value+'₽'), amount);
  assert.equal(await page.evaluate(() => calc(sc).revenue), expected);
}

try {
  for (const device of ['Desktop Chrome', 'Pixel 7', 'iPhone 13']) {
    const context = await browser.newContext({...devices[device], defaultBrowserType:'chromium'});
    const page = await context.newPage();
    if(process.env.PROFIT_LOCAL_HTML){
      await page.route(url, r => r.fulfill({path:process.env.PROFIT_LOCAL_HTML,contentType:'text/html'}));
    }
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept('Контроль 33 / 66'));
    const response = await page.goto(url);
    assert.ok(response.ok());
    await page.locator('main:not([inert]) #a-newN').waitFor({state:'attached'});
    await fill(page,'baseMonth','2026-11');
    for (const [key,value] of Object.entries(facts)) await fill(page,'a-'+key,value);
    await tab(page,'scenario');
    await revenue(page,355000);
    const snapshot = await page.evaluate(() => ({...sc}));
    await fill(page,'num-newN',33);
    assert.equal(await page.locator('#range-newN').inputValue(),'33');
    await revenue(page,366100);
    const repeat = page.locator('#range-repN');
    await repeat.evaluate(el => { el.closest('details').open=true; });
    await repeat.focus();
    for (let step=0; step<6; step++) await repeat.press('ArrowRight');
    assert.equal(await page.locator('#num-repN').inputValue(),'66');
    await revenue(page,389500);
    const final = await page.evaluate(() => ({...sc}));
    assert.deepEqual(final,{...snapshot,newN:33,repN:66});
    await page.locator('#saveScenario').click();
    await page.locator('#saveIndicator').getByText('Сохранено в этом браузере').waitFor();
    await page.reload();
    await page.locator('main:not([inert]) #a-newN').waitFor({state:'attached'});
    await tab(page,'scenario');
    await page.locator('[data-loadsc]').click();
    await revenue(page,389500);
    await page.locator('#scenarioToPlan').click();
    await page.locator('#lockPlan').click();
    assert.equal(await page.locator('#planTable tbody tr:visible').count(),12);
    assert.equal(await page.evaluate(() => planRows(planDraft)[11].revenue),389500);
    await tab(page,'base');
    await fill(page,'baseMonth','2026-12');
    await fill(page,'a-revenueTotal',360000);
    await fill(page,'a-expenseTotal',175000);
    await tab(page,'plan');
    await page.locator('#planArchive [data-openplan]').click();
    await page.locator('#planCompareMonth').selectOption('2026-12');
    const comparison = await page.evaluate(() => {
      const row = planRows(planDraft)[0];
      const factors = attribution(row.pf,row.actualFact);
      return {plan:row.plan,actual:row.actual,sum:factors.rows.reduce((total,factor)=>total+factor.v,0)};
    });
    assert.deepEqual(comparison,{plan:182875,actual:185000,sum:2125});
    await page.locator('#planFactors').getByText('Суммарное отклонение').waitFor();
    assert.match(await page.locator('#planFactors').innerText(),/2\s125/);
    await tab(page,'factor');
    await fill(page,'monthA','2026-11');
    await fill(page,'monthB','2026-12');
    await page.locator('#factorMethod').getByText(/Шепли/).waitFor();
    assert.match(await page.locator('#factorKPIs').innerText(),/5\s000/);
    await tab(page,'base');
    for (const [key,value] of Object.entries({
      newN:33,newR:122100,repN:66,repR:257400,otherR:10000,
      revenueTotal:389500,expenseTotal:177000,rent:52000,
    })) await fill(page,'a-'+key,value);
    await page.locator('#saveIndicator').getByText('Сохранено в этом браузере').waitFor();
    await page.reload();
    await page.locator('main:not([inert]) #a-newN').waitFor({state:'attached'});
    await tab(page,'plan');
    await page.locator('#planArchive [data-openplan]').click();
    await page.locator('#planCompareMonth').selectOption('2026-12');
    for (const [label,amount] of [
      ['Количество первичных продаж',/10\s175/],
      ['Количество повторных продаж',/21\s450/],
      ['Аренда',/2\s000/],
    ]) {
      const row=page.locator('#planFactors .brow').filter({hasText:label});
      assert.match(await row.innerText(),amount);
    }
    assert.match(await page.locator('#planFactors .lineitem').innerText(),/29\s625/);
    assert.equal(await page.locator('#planFactors .status.error').count(),0);
    await tab(page,'base');
    await fill(page,'baseMonth','2026-11');
    await fill(page,'a-totalLeads',100);
    await fill(page,'a-soldLeads',30);
    await tab(page,'scenario');
    await fill(page,'num-overall',33);
    assert.equal(await page.locator('#range-overall').inputValue(),'33');
    assert.equal(await page.evaluate(() => sc.overall),.33);
    await revenue(page,366100);
    await tab(page,'base');
    for (const key of ['totalLeads','soldLeads','newR','repR']) await fill(page,'a-'+key,'');
    await tab(page,'scenario');
    await revenue(page,355000);
    assert.match(await page.locator('#scenarioWarn').innerText(),/постоянными/);
    await fill(page,'baselineNewCheck',4000);
    await fill(page,'baselineRepCheck',4000);
    await page.locator('#applyBaselineChecks').click();
    await page.locator('#baselineChecksStatus').getByText(/не согласуются/).waitFor();
    await revenue(page,355000);
    await fill(page,'baselineNewCheck',3700);
    await fill(page,'baselineRepCheck',3900);
    await page.locator('#applyBaselineChecks').click();
    await revenue(page,355000);
    await fill(page,'num-newCheck',3800);
    await revenue(page,358000);
    await fill(page,'num-newCheck',3700);
    await fill(page,'num-newN',33);
    await fill(page,'num-repN',66);
    await revenue(page,389500);
    await page.locator('#scenarioToPlan').click();
    assert.equal(await page.evaluate(() => calc(planDraft.start).revenue),355000);
    assert.equal(await page.evaluate(() => planRows(planDraft)[11].revenue),389500);
    await tab(page,'goal');
    assert.match(await page.locator('#goalWarn').innerText(),/условная/);
    await tab(page,'scenario');
    if (device !== 'Desktop Chrome') {
      const slider = page.locator('#range-repN');
      await page.evaluate(() => document.activeElement?.blur());
      await slider.evaluate(el => { el.closest('details').open=true; el.scrollIntoView({block:'center'}); });
      const box = await slider.boundingBox();
      const cdp = await context.newCDPSession(page);
      const y = box.y+box.height/2;
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width*.75,y}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:box.x+box.width*.85,y}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      assert.notEqual(await slider.inputValue(),'66');
      assert.equal(await slider.inputValue(),await page.locator('#num-repN').inputValue());
      assert.equal(await page.evaluate(() => document.activeElement?.type==='number'),false);
    }
    assert.deepEqual(errors,[]);
    checks.push({device,control:389500,totalOnly:389500});
    await context.close();
  }
  console.log(JSON.stringify(checks));
} finally {
  await browser.close();
}
