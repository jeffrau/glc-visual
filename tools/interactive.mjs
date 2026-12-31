// Local end-to-end tests of Studio's model editor, undo, files and history.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from './serve.mjs';

const {url,server}=await serve();
const errors=[];
async function exercise(browser,name) {
  const page=await browser.newPage({viewport:{width:1370,height:868}});
  page.on('pageerror',e=>{console.error(e);errors.push(e.message);});
  page.on('response',r=>{if(!r.ok()&&r.status()!==304) errors.push(r.url());});
  page.setDefaultTimeout(12000);
  const workers=[];
  page.on('worker',worker=>{if(worker.url().endsWith('/workers/glc-worker.js')) workers.push(worker);});
  const click=s=>page.locator(s).first().click();
  const action=id=>click('[data-act="'+id+'"]');
  const get=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('glc-visual.studio.1')));
  const load=file=>page.locator('#file').setInputFiles(file);
  const enter=async(key,value)=>{
    const input=page.locator('[data-set="'+key+'"]').first();
    await input.fill(value);await input.press('Enter');
  };
  // The camera axes in the lower left rotate with the model and stay fixed during a pan.
  const axes=()=>page.locator('#annotations').evaluate(async overlay=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const corner=document.createElement('canvas');
    corner.width=corner.height=100;
    const size=100*devicePixelRatio;
    corner.getContext('2d').drawImage(overlay,0,overlay.height-size,size,size,0,0,100,100);
    return corner.toDataURL();
  }).then(data=>createHash('sha256').update(data).digest('hex'));
  const drag=async()=>{
    const bounds=await page.locator('#lattice').boundingBox();
    const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+80,y-65,{steps:6});await page.mouse.up();
  };
  const download=async selector=>{
    const [saved]=await Promise.all([page.waitForEvent('download'),click(selector)]);
    return {name:saved.suggestedFilename(),buffer:await readFile(await saved.path()),mimeType:'application/octet-stream'};
  };
  try {
    // The toolbar can paint before the manifest and schemas arrive.
    const manifest=Promise.withResolvers();
    await page.route('**/wasm/manifest.json',route=>manifest.resolve(route),{times:1});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const request=await manifest.promise;
    assert.equal(await page.locator('header button:disabled').count(),5);
    await request.continue();
    await click('#examples');
    await page.locator('[data-calculation=kitaev-neutrons]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('header button:disabled').count(),0);
    assert.equal(await page.locator('dialog[open]').count(),0);
    await page.locator('#lattice').click({button:'right'});
    const menu=page.locator('#context');
    await menu.waitFor();
    await menu.getByRole('menuitem',{name:'Fit view'}).click();
    await menu.waitFor({state:'hidden'});
    const initial=await axes();
    await click('[data-axis="2"]');
    const faceOn=await axes();
    assert.notEqual(faceOn,initial,'a layer should start tilted');
    await drag();
    const tilted=await axes();
    assert.notEqual(tilted,faceOn,'a layer must rotate without modifier keys');
    await page.keyboard.down('Shift');await drag();await page.keyboard.up('Shift');
    assert.equal(await axes(),tilted,'Shift-drag must preserve the camera angle');
    await enter('sites.0.field.2','2');
    assert.equal(await axes(),tilted,'adding a field must preserve the camera angle');
    await action('resetField');
    assert.equal(await axes(),tilted,'removing a field must preserve the camera angle');
    await action('tab:sites');await enter('spin','5/2');
    assert.equal((await get()).model.spin,2.5);
    assert.equal((await get()).model.cell.dimension,2);
    await action('scope:one');await enter('spin','1/2');
    assert.equal((await get()).model.sites[0].spin,.5);
    await action('physics:classical');
    await page.selectOption('[data-set=classicalSpace]','classical_planar');
    assert.equal((await get()).model.classicalSpace,'classical_planar');
    await action('undo');await action('undo');
    assert.ok(!(await get()).model.classical);
    await action('scope:all');
    await action('reference:ising');await action('reverseSite:0');
    assert.equal(await axes(),tilted,'showing spins must preserve the camera angle');
    assert.equal((await get()).model.sites[0].order[2],-1);
    await action('reference:high_temperature');
    assert.equal(await axes(),tilted,'hiding spins must preserve the camera angle');
    await action('tab:exchanges');await action('addGroup');await action('commitGroup');
    assert.equal((await get()).model.groups[1].links.length,6);
    await action('addParameter');await action('attach:0');await enter('parameters.0.value','1/3');
    await action('group:0');await action('attach:0');
    assert.ok((await get()).model.groups.every(g=>g.J[0][0]===4/3));
    await action('tab:lattice');await action('supercell');
    assert.equal(await page.locator('[data-set="draft.repeat.0"]').inputValue(),'1');
    await enter('draft.repeat.0','2');await action('applySupercell');
    assert.equal((await get()).model.sites.length,4);
    await action('undo');assert.equal((await get()).model.sites.length,2);
    await click('#save');const file=await download('#project');
    await click('#new');assert.equal((await get()).model.sites.length,0);
    await load(file);await page.waitForFunction(()=>document.querySelector('#title').textContent.includes('Honeycomb'));
    assert.equal((await get()).model.groups.length,2);
    await click('#examples');await click('#models-tab');await click('[data-example=yb]');
    await page.locator('#group-trigger').waitFor();
    await action('pick_group');
    assert.equal(await page.locator('#group-list button').count(),230);
    await page.keyboard.press('Escape');
    const spatial=await axes();
    await drag();
    assert.notEqual(await axes(),spatial);
    await action('constraint:free');assert.ok(!(await get()).model.symmetry);
    await action('constraint:sym');assert.equal((await get()).model.symmetry.number,227);
    const swim={version:3,plan:{kind:'path'},model:(await get()).model};
    await click('#new');await load({name:'spin.json',buffer:Buffer.from(JSON.stringify(swim)),mimeType:'application/json'});
    await page.locator('#group-trigger').waitFor();
    assert.equal((await get()).plan.kind,'high_temperature');
    await load('examples/square.json');await page.waitForFunction(()=>document.querySelector('#title').textContent.includes('Square'));
    await action('calculate');await click('#calc-run');
    await page.locator('[data-result=series]').waitFor({timeout:45000});
    await page.locator('[data-result=fits] button').first().waitFor();
    assert.equal(workers.length,1,'the first analysis should reuse the calculation worker');
    await click('[data-result=export]');
    const archive=await download('[data-result=downloads] button:has-text(".glcproj")');
    await click('[data-result=export]');
    const python=await download('[data-result=downloads] button:has-text("Calculation in Python")');
    assert.match(python.buffer.toString(),/calc\.run\(threads=1\)/);
    assert.match(python.buffer.toString(),/Square Heisenberg/);
    await click('nav a[href="#model"]');await click('#new');
    await load(archive);await page.locator('[data-result=series]').waitFor();
    assert.equal((await get()).model.sites.length,0,'history must preserve a distinct draft');
    await click('[data-result=edit]');await page.locator('#calc-reuse').waitFor();
    await page.reload();await click('#calc-reuse');await page.locator('[data-result=series]').waitFor();
    await click('[data-result=history]');await page.locator('.open-run').first().waitFor();
    assert.equal(await page.locator('.open-run').count(),2);
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:375,height:780});
    await click('nav a[href="#model"]');await action('tab:sites');
    await page.locator('[data-set=spin]').waitFor();
    await action('calculate');await page.locator('#calc-run').waitFor();
    assert.ok(await page.evaluate(()=>{
      const bottom=document.querySelector('#layers-button').getBoundingClientRect().bottom;
      return bottom<=document.querySelector('aside').getBoundingClientRect().top&&document.body.scrollWidth<=innerWidth;
    }));
    assert.deepEqual(errors,[]);
  } catch(e) {
    console.error(name,(await page.locator('body').innerText()).slice(-650));
    throw e;
  } finally {await page.close();}
}
try {
  for(const [name,engine] of Object.entries({chromium,firefox,webkit})) {
    if(process.argv.length>2&&!process.argv.slice(2).includes(name)) continue;
    const browser=await engine.launch(name==='chromium'?{args:['--enable-unsafe-swiftshader']}:{});
    try {await exercise(browser,name);console.log(name,'Studio model and history passed');}
    finally {await browser.close();}
  }
} finally {server.close();}
