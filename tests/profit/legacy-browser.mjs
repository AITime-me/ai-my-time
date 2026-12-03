import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {chromium}=await import(process.env.PROFIT_PLAYWRIGHT||'playwright');
const url=process.env.PROFIT_URL||'https://aimytime.ru/profit';
const before=readFileSync(process.env.PROFIT_LEGACY_HTML,'utf8');
const browser=await chromium.launch({executablePath:process.env.PROFIT_CHROMIUM||undefined});
try {
  const page=await browser.newPage();
  const oldHandler=r=>r.fulfill({body:before,contentType:'text/html'});
  await page.route(url,oldHandler);
  page.on('dialog',d=>d.accept('Исторический сценарий'));
  await page.goto(url);
  await page.locator('main:not([inert]) #a-newN').waitFor({state:'attached'});
  for(const [k,v] of Object.entries({revenueTotal:355000,expenseTotal:175000,newN:30,repN:60,otherR:10000})){
    const field=page.locator('#a-'+k);
    await field.evaluate(el=>el.closest('details').open=true);
    await field.fill(String(v));
  }
  await page.locator('[data-tab=scenario]').click();
  for(const [k,v] of Object.entries({newCheck:3700,repCheck:3900,newN:33,repN:66})){
    const field=page.locator('#num-'+k);
    await field.evaluate(el=>el.closest('details').open=true);
    await field.fill(String(v));
  }
  await page.locator('#saveScenario').click();
  await page.locator('#scenarioToPlan').click();
  await page.locator('#lockPlan').click();
  await page.locator('#saveIndicator').getByText('Сохранено в этом браузере').waitFor();
  const oldPlan=await page.evaluate(()=>planRows(planDraft).map(({plan,revenue,expenses})=>[plan,revenue,expenses]));
  assert.equal(oldPlan[11][1],734500);
  await page.unroute(url,oldHandler);
  if(process.env.PROFIT_LOCAL_HTML)await page.route(url,r=>r.fulfill({path:process.env.PROFIT_LOCAL_HTML,contentType:'text/html'}));
  await page.reload();
  await page.locator('main:not([inert]) #a-newN').waitFor({state:'attached'});
  await page.locator('[data-tab=plan]').click();
  assert.deepEqual(await page.evaluate(()=>planRows(planDraft).map(({plan,revenue,expenses})=>[plan,revenue,expenses])),oldPlan);
  assert.match(await page.locator('#planNotes').innerText(),/старой версией/);
  await page.locator('[data-tab=scenario]').click();
  await page.locator('[data-loadsc]').click();
  assert.match(await page.locator('#scenarioWarn').innerText(),/старой версией/);
  assert.equal(await page.evaluate(()=>calc(sc).revenue),734500);
  assert.equal(await page.locator('#scenarioToPlan').isDisabled(),true);
  await page.locator('#resetScenario').click();
  await page.waitForFunction(()=>sc?.modelVersion===1&&calc(sc).revenue===355000);
  console.log('PASS: real IndexedDB upgrade, old scenario isolated and 12 locked plan rows preserved');
}finally{await browser.close()}
