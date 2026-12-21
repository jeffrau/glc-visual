import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const {url,server}=await serve();
const browser=await chromium.launch({channel:'chromium'});
const errors=[];
async function session(mobile=false) {
  const page=await browser.newPage({isMobile:mobile,hasTouch:mobile,viewport:mobile?{width:390,height:820}:{width:1280,height:900}});
  page.on('pageerror',e=>{console.error(e);errors.push(e);});
  page.setDefaultTimeout(20000);
  return page;
}
async function shot(page,key) {
  if (process.env.PREVIEW) await page.screenshot({path:process.env.PREVIEW+key+'.png'});
}
const ready=async page=>{
  await page.waitForSelector('.chart[aria-busy="false"] > svg');
  return JSON.parse(await page.locator('.chart metadata').textContent()).panels[0];
};
const span=([a,b])=>b-a;
async function measurements(page) {
  await page.goto(url+'#/run');
  await page.waitForSelector('#solver:not(:empty)');
  await page.fill('#order','3');
  await page.click('[data-page=measures]');
  await shot(page,'measure');
  await page.selectOption('[aria-label="Site selection"]','staggered');
  await page.getByRole('button',{name:'Bond energy',exact:true}).click();
  await page.selectOption('[aria-label=Susceptibility]','selected');
  await page.check('[aria-label="Response mz E1"]');
  await shot(page,'cross');
  await page.click('#inspect');
  await page.waitForFunction(()=>document.querySelector('#run-status').textContent.includes('accepted'),null,{timeout:35000});
  const input=JSON.parse(await page.locator('#log').textContent()).request;
  assert.deepEqual(input.observables.map(p=>p.name),['mz','E1']);
  assert.equal(input.observables[1].bond_indices.length,3);
  await page.click('#go');
  await page.waitForSelector('#tree a[title=susceptibility_0_1_per_site]');
  assert.equal(await page.locator('#tree a[title=susceptibility_0_0_per_site]').count(),0);
  await page.click('#tree a[title=susceptibility_0_1_per_site]');
  await page.waitForFunction(()=>document.title.includes('mz × E1'));
  assert.equal(await page.locator('#title annotation').textContent(),'\\chi_{m_{z},E_{1}}');
  await ready(page);
  await shot(page,'mixed-result');
  await page.click('#restore-model');
  await page.waitForSelector('#model-controls:visible');
  await page.click('#new-run');
  await page.waitForSelector('#reuse:visible');
  await page.click('[data-page=measures]');
  assert.equal(await page.isChecked('[aria-label="Response mz E1"]'),true);
  assert.equal(await page.inputValue('[aria-label="Site 2 weight"]'),'-1');
  await page.getByRole('button',{name:'On-site matrix',exact:true}).click();
  await page.fill('[aria-label="Entry 1 2 imaginary"]','-1/2');
  await page.press('[aria-label="Entry 1 2 imaginary"]','Enter');
  await shot(page,'hermitian');
  await page.click('#inspect');
  await page.waitForFunction(()=>document.querySelector('#run-status').textContent.includes('accepted'),null,{timeout:35000});
  const matrices=JSON.parse(await page.locator('#log').textContent()).request.observables[2].matrices;
  assert.deepEqual(matrices[0][1][0],[0,.5]);
  await page.getByRole('button',{name:'Bond correlation',exact:true}).click();
  await page.selectOption('[aria-label="Correlation tensor"]','zz');
  assert.equal(await page.inputValue('[aria-label="A zz"]'),'1');
  assert.equal(await page.inputValue('[aria-label="A xx"]'),'0');
  await page.fill('[aria-label="A xy"]','1/2');
  await page.press('[aria-label="A xy"]','Enter');
  assert.equal(await page.inputValue('[aria-label="A yx"]'),'0');
  console.log('Weighted sources, selected susceptibilities, saved runs and Hermitian matrix passed');
}
async function plots(page) {
  await page.goto(url+'#/example/square');
  const panel=await ready(page);
  assert.equal(panel.x.variable,'T');
  assert.equal(panel.x.label,'$T$');
  assert.equal(new Set(panel.traces.map(t=>t.style.color)).size,4);
  await shot(page,'temperature');
  const svg=await page.locator('.chart > svg').boundingBox();
  async function drag(x,dx) {
    const y=svg.y+svg.height*.4;
    await page.mouse.move(svg.x+svg.width*x,y);
    await page.mouse.down({button:'middle'});
    await page.mouse.move(svg.x+svg.width*(x+dx),y+45,{steps:6});
    await page.mouse.up({button:'middle'});
    return await ready(page);
  }
  const moved=await drag(.57,-.2);
  assert.ok(moved.x.range[0]>1 && moved.y.range);
  assert.ok(Math.abs(span(moved.x.range)-3)<1e-9);
  await page.click('[data-axis=beta]');
  assert.deepEqual((await ready(page)).x.range,[0,1]);
  const pinned=await drag(.42,.23);
  assert.deepEqual(pinned.x.range,[0,1]);
  await page.fill('#from','-5');
  await page.press('#from','Tab');
  assert.equal(await page.inputValue('#from'),'0');
  await page.press('.chart','ArrowLeft');
  assert.equal((await ready(page)).x.range[0],0);
  await page.press('.chart','-');
  assert.equal((await ready(page)).x.range[0],0);
  await page.click('#tree a[title=free_energy_per_site]');
  await page.waitForFunction(()=>document.querySelector('#title').textContent==='Free Energy');
  const free=await ready(page);
  assert.equal(free.y.label,'$F$');
  assert.equal(free.x.variable,'T');
  await shot(page,'free');
  await page.click('#table');
  assert.match(await page.locator('#coefficients tr:first-child td:first-child annotation').textContent(),/^-1$/);
  await page.click('#plot');
  await page.click('[data-axis=beta]');
  assert.ok((await ready(page)).x.range[0]>0);
  await page.click('#analysis summary');
  await page.waitForSelector('#fits [data-fit="2/2"]',{timeout:35000});
  await page.click('#fits [data-fit="2/2"]');
  await page.waitForFunction(()=>document.querySelector('.chart metadata').textContent.includes('fit-2/2'));
  console.log('Temperature, free energy, Padé, middle drag and beta boundary passed');
}
async function touch(page) {
  await page.goto(url+'#/example/square');
  const start=await ready(page);
  const box=await page.locator('.chart > svg').boundingBox();
  const x=box.x+box.width*.54,y=box.y+box.height*.77;
  const session=await page.context().newCDPSession(page);
  const send=(type,offsets)=>session.send('Input.dispatchTouchEvent',{type,
    touchPoints:offsets.map((xx,id)=>({x:x+xx,y,id}))});
  await send('touchStart',[28]);
  await send('touchMove',[-20]);
  await send('touchEnd',[]);
  const moved=await ready(page);
  assert.ok(moved.x.range[0]>start.x.range[0]);
  await send('touchStart',[-22,22]);
  await send('touchMove',[-45,45]);
  await send('touchEnd',[]);
  const zoomed=await ready(page);
  assert.ok(span(zoomed.x.range)<span(moved.x.range)*.65);
  assert.ok(span(zoomed.y.range)<span(moved.y.range)*.65);
  assert.equal(await page.locator('.zoom-box').isVisible(),false);
  await shot(page,'touch');
  console.log('One-finger pan and two-finger pinch passed');
}
try {
  for (const test of [measurements,plots,touch]) {
    if (process.argv.length>2&&!process.argv.slice(2).includes(test.name)) continue;
    const page=await session(test===touch);
    try {await test(page);}
    catch(error) {
      await shot(page,'failed-'+test.name);
      console.error((await page.locator('body').innerText()).slice(-530));
      throw error;
    } finally {await page.close();}
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();server.close();}
