// Run with node tools/calculation-page.mjs [chromium firefox webkit].
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from './serve.mjs';

async function exercise(browser,url) {
  const errors=[];
  const page=await browser.newPage({viewport:{width:1250,height:830}});
  page.setDefaultTimeout(30000);
  page.on('pageerror',e=>{console.error(e);errors.push(e.message);});
  const editor=page.locator('#editor-space'),results=page.locator('#results-space');
  const click=name=>editor.getByRole('button',{name,exact:true}).click();
  const input=name=>editor.getByLabel(name,{exact:true});
  const select=(label,value)=>input(label).selectOption(value);
  async function enter(label,value) {
    const el=input(label);
    await el.fill(String(value));
    await el.press('Enter');
  }
  async function inspect() {
    await click('Solver');
    await click('Inspect input');
    await page.locator('#calc-report').waitFor();
    return JSON.parse(await page.locator('#calc-report details pre').textContent());
  }
  async function run() {
    await click('Run');
    await results.locator('[data-result=series]').waitFor();
  }
  async function edit() {
    await results.getByRole('button',{name:'Edit calculation'}).click();
    await editor.getByRole('button',{name:'Open saved'}).waitFor();
  }
  await page.goto(url+'#calculation');
  await enter('Expansion order',1);
  assert.ok(await editor.locator('#calc-run').isDisabled());
  await enter('Expansion order',3);
  await click('Run');
  await click('Stop');
  await page.locator('#calc-run').waitFor();
  assert.match(await page.locator('#feedback').innerText(),/stopped/);

  await click('Measurements');
  await select('Site selection','alt');
  await click('Add operator');
  await click('Add Bond energy');
  await select('Susceptibility','selected');
  await input('Response mz E1').check();
  const thermal=await inspect();
  assert.deepEqual(thermal.observables.map(o=>o.name),['mz','E1']);
  assert.deepEqual(thermal.observables[0].weights,[1,-1]);
  assert.equal(thermal.observables[1].bond_indices.length,3);
  await run();
  const series=await results.locator('[data-result=series] option').evaluateAll(options=>options.map(o=>o.value));
  assert.ok(series.includes('susceptibility_0_1_per_site')&&!series.includes('susceptibility_0_0_per_site'));
  await edit();
  await click('Measurements');
  assert.ok(await input('Response mz E1').isChecked());
  await click('Add operator');
  await click('Add On-site matrix');
  await enter('Entry 1 2 imaginary','-1/2');
  const onsite=await inspect();
  assert.deepEqual(onsite.observables[2].matrices[0][1][0],[0,.5]);
  await click('Measurements');
  await click('Remove operator');
  await click('Remove operator');
  await select('Susceptibility','all');
  await click('Add operator');
  await click('Add Bond correlation');
  await select('Correlation tensor','zz');
  await enter('A xy','1/2');
  assert.equal(await input('A yx').inputValue(),'0');
  assert.equal(await input('A zz').inputValue(),'1');
  await click('Remove operator');

  await click('Expansion');
  await select('Expansion','ising');
  await select('Auxiliary shift','site');
  await enter('Shift A','1/2');
  await enter('Shift B','1/2');
  await click('Measurements');
  await input('One-particle excitations').check();
  await enter('Intervals per segment',4);
  await enter('Label 2','M');
  await input('Reorder point 2').press('ArrowUp');
  assert.equal(await input('Label 1').inputValue(),'M');
  await input('Reorder point 1').dragTo(input('Reorder point 2'));
  assert.equal(await input('Label 2').inputValue(),'M');
  const ising=await inspect();
  assert.deepEqual(ising.expansion.auxiliary_field,[.5,.5]);
  assert.equal(ising.expansion.momenta.length,5);
  await run();
  await results.locator('[data-result=energies] tbody').waitFor();
  assert.equal(await results.locator('[data-result=seek]').getAttribute('max'),'4');
  await edit();

  await select('Expansion','high_field');
  await select('Reference fields','custom');
  await click('Measurements');
  await input('Dynamical structure factor').check();
  await click('Along x');
  const high=await inspect();
  assert.deepEqual(high.expansion.reference_fields,[[0,0,1],[0,0,-1]]);
  assert.deepEqual(high.dynamics.probes[0].direction,[1,0,0]);
  assert.equal(high.dynamics.probes[0].name,'mx');
  const download=page.waitForEvent('download');
  await click('Save Python');
  const script=await readFile(await (await download).path(),'utf8');
  assert.match(script,/high_field/);
  assert.match(script,/calc\.run\(threads=1\)/);
  await run();
  await results.locator('[data-result=energies] tbody').waitFor();
  assert.equal(await results.locator('[data-result=energies] thead th').count(),3);
  await edit();
  await page.setViewportSize({width:360,height:780});
  await click('Measurements');
  assert.equal(await input('Label 2').inputValue(),'M');
  assert.equal(await input('Intervals per segment').inputValue(),'4');
  await enter('Intervals per segment',8);
  await page.reload();
  await click('Measurements');
  assert.equal(await input('Intervals per segment').inputValue(),'8');
  assert.equal(await page.locator('#calc-reuse').isVisible(),false);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  await page.setViewportSize({width:1250,height:830});
  await page.click('nav a[href="#model"]');
  await page.click('#examples');
  await page.click('[data-example=planar]');
  await page.click('[data-act=calculate]');
  await enter('Expansion order',4);
  const checkClassical=async(kernel,algorithm)=>{
    const request=await inspect();
    assert.equal(request.expansion.algorithm,undefined);
    assert.ok((await page.locator('#calc-report > pre').textContent()).includes('kernel '+kernel+' '));
    await run();
    await results.locator('[data-result=details] > summary').click();
    const facts=results.locator('.r-facts');
    await facts.waitFor();
    assert.ok((await facts.innerText()).includes('Algorithm '+algorithm));
  };
  await checkClassical('renormalized_vector','renormalized');
  await edit();
  await click('Measurements');
  await input('Equal-time covariances').check();
  await checkClassical('xy_currents','clusters');
  assert.deepEqual(errors,[]);
}

const {server,url}=await serve();
try {
  for (const name of process.argv.length>2?process.argv.slice(2):['chromium']) {
    const browser=await ({chromium,firefox,webkit})[name].launch();
    try {
      await exercise(browser,url);
      console.log(name,browser.version(),'thermal, Ising, high-field and classical workflows passed');
    } finally {await browser.close();}
  }
} finally {server.close();}
