// Run with node tools/calculation-page.mjs [chromium firefox webkit].
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,firefox,webkit} from 'playwright';
import {triangularResponse} from './node-runtime.mjs';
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
  const control=key=>results.locator('[data-result="'+key+'"]');
  const bound=async key=>Number(await control(key).getAttribute('data-full'));
  async function limits(key,value) {
    await control(key).fill(String(value));
    await control(key).press('Enter');
    await ready();
  }
  async function units(temp,energy) {
    await page.click('#units-button');
    await page.selectOption('[name=temp]',temp);
    await page.selectOption('[name=energy]',energy);
    await page.click('#apply-units');
    await ready();
  }
  await page.goto(url+'#calculation');
  await enter('Expansion order',1);
  assert.ok(await editor.locator('#calc-run').isDisabled());
  await enter('Expansion order',3);
  await click('Solver');
  assert.equal(await input('Maximum clusters').getAttribute('placeholder'),'Automatic');
  await enter('Maximum clusters',1);
  await click('Run');
  await editor.getByRole('button',{name:'Edit limit'}).waitFor();
  assert.match(await page.locator('#feedback').innerText(),/limit of 1 cluster.*Automatic/);
  await click('Edit limit');
  assert.ok(await input('Maximum clusters').evaluate(el=>el===document.activeElement));
  await input('Maximum clusters').fill('');
  await input('Maximum clusters').press('Enter');
  // A short calculation can finish before the browser dispatches Stop.
  await click('Expansion');
  await enter('Expansion order',11);
  await click('Run');
  await click('Stop');
  await page.locator('#calc-run').waitFor();
  assert.match(await page.locator('#feedback').innerText(),/stopped/);

  await enter('Expansion order',3);
  const automatic=await inspect();
  assert.ok(!Object.hasOwn(automatic.limits,'max_clusters'));
  assert.equal(automatic.limits.max_support_workspace_bytes,2**30);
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
  await select('Auxiliary field mode','site');
  await enter('Auxiliary field A','1/2');
  await enter('Auxiliary field B','1/2');
  await click('Measurements');
  await click('Add expectation');
  await click('Add Bond correlation');
  assert.equal(await input('Operator type').inputValue(),'bond');
  await click('Done');
  await click('Remove Expectation value B1');
  assert.ok(await editor.getByRole('button',{name:'Add unpolarized neutron scattering'}).isDisabled());
  await click('Add dispersion');
  assert.equal(await input('Intervals per segment').count(),0);
  const ising=await inspect();
  assert.deepEqual(ising.expansion.auxiliary_field,[.5,.5]);
  assert.equal(ising.expansion.momenta,undefined);
  await run();
  await results.locator('[data-result=energies] tbody').waitFor();
  const pathButton=results.getByRole('button',{name:'Edit path'});
  const pathInput=name=>results.getByLabel(name,{exact:true});
  const setPath=async(label,value)=>{
    await pathInput(label).fill(value);
    await pathInput(label).press('Enter');
  };
  await pathButton.click();
  await setPath('Intervals per segment','4');
  await setPath('Label 2','M');
  await pathInput('Reorder point 2').press('ArrowUp');
  assert.equal(await pathInput('Label 1').inputValue(),'M');
  await pathInput('Reorder point 1').dragTo(pathInput('Reorder point 2'));
  assert.equal(await pathInput('Label 2').inputValue(),'M');
  await results.getByRole('button',{name:'Apply path'}).click();
  await results.locator('[data-result=band-caption][data-count="5"]').waitFor();
  await page.waitForFunction(async()=>{
    const {recent}=await import('/src/core/database.js');
    return (await recent()).some(({project})=>
      Object.values(project.settings.paths||{}).some(p=>p.pathSteps===4));
  });
  await page.reload();
  await results.locator('[data-result=band-caption][data-count="5"]').waitFor();
  await edit();

  await select('Expansion','high_field');
  await select('Reference fields','custom');
  await click('Measurements');
  await click('Add dynamical structure factor');
  await click('Use mz');
  await click('Along x');
  assert.equal(await input('Direction x').count(),0);
  await click('Custom direction');
  assert.equal(await input('Direction x').inputValue(),'1');
  await enter('Direction y',2);
  await click('Along x');
  assert.equal(await input('Direction y').count(),0);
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
  assert.equal(await results.locator('[data-result=structure]').getAttribute('aria-pressed'),'true');
  assert.equal(await results.locator('option[value^=one_particle_weight]').count(),0);
  await results.locator('[data-result=lines]').click();
  await results.locator('[data-result=structure]').click();
  await page.setViewportSize({width:360,height:780});
  await pathButton.click();
  await setPath('Intervals per segment','8');
  await results.getByRole('button',{name:'Apply path'}).click();
  await results.locator('[data-result=band-caption][data-count="9"]').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await edit();
  await click('Measurements');
  assert.equal(await input('Intervals per segment').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  await page.setViewportSize({width:1250,height:830});
  await page.click('nav a[href="#model"]');
  await page.click('#examples');await page.click('#models-tab');
  await page.click('[data-example=kitaev]');
  await page.click('[data-act="tab:sites"]');
  await page.click('#ion-trigger');
  await page.fill('#ion-search','Ir4+');
  await page.press('#ion-search','Enter');
  assert.equal(await page.locator('#ion-trigger').getAttribute('value'),'ir4+');
  await page.click('[data-act=calculate]');
  await click('Measurements');
  await click('Add unpolarized neutron scattering');
  const neutron=await inspect();
  assert.deepEqual(neutron.dynamics.probes.map(p=>p.kind),['moment','moment','moment']);
  await run();
  await results.locator('[data-result=band-caption][data-count="97"]').waitFor();
  const scattering=results.getByRole('button',{name:'Unpolarized neutrons'});
  assert.equal(await scattering.getAttribute('aria-pressed'),'true');
  assert.equal(await results.locator('[data-result=energies] thead th').count(),3);
  assert.ok(await results.getByLabel('Spectral probe').isHidden());
  const correction=control('form-factor');
  assert.ok(!await correction.isChecked());
  const csv_weights=async()=>{
    const file=page.waitForEvent('download');
    await control('band-csv').click();
    const data=await readFile(await (await file).path(),'utf8');
    return data.trim().split('\n').map(line=>line.split(','));
  };
  const [bare,...first]=await csv_weights();
  assert.equal(bare.at(-1),'weight_unpolarized');
  await correction.check();
  const [corrected,...second]=await csv_weights();
  assert.equal(corrected.at(-1),'weight_unpolarized_ir4+');
  assert.deepEqual(first.map(r=>r.slice(0,-1)),second.map(r=>r.slice(0,-1)));
  assert.ok(first.some((r,i)=>Number(r.at(-1))>0&&Number(second[i].at(-1))<Number(r.at(-1))));
  await correction.uncheck();
  assert.deepEqual(await csv_weights(),[bare,...first]);

  // Reuse the same calculation with a different display ion.
  await page.click('nav a[href="#model"]');
  await page.click('[data-act="tab:sites"]');
  await page.click('#ion-trigger');
  await page.fill('#ion-search','Fe3+');
  await page.press('#ion-search','Enter');
  await page.click('[data-act=calculate]');
  await click('Open saved');
  await results.locator('[data-result=band-caption][data-count="97"]').waitFor();
  assert.equal(await control('ion').textContent(),'Fe³⁺ form factor');
  assert.ok(!await correction.isChecked());
  await correction.check();
  assert.equal((await csv_weights())[0].at(-1),'weight_unpolarized_fe3+');
  await page.setViewportSize({width:360,height:780});
  await pathButton.click();
  await setPath('Intervals per segment','2');
  await results.getByRole('button',{name:'Apply path'}).click();
  await results.locator('[data-result=band-caption][data-count="9"]').waitFor();
  assert.equal(await results.getByLabel('Spectral probe').inputValue(),'neutron');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await edit();
  await click('Measurements');
  await click('Remove unpolarized neutron scattering');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1250,height:830});
  await page.click('nav a[href="#model"]');
  await page.click('#examples');await page.click('#models-tab');
  await page.click('[data-example=kitaev]');
  await page.click('[data-act=calculate]');
  await click('Measurements');
  await click('Add dynamical structure factor');
  await click('Use mz');
  await click('Along x');
  await click('Done');
  await click('Add spectral probe');
  await click('Add Spin projection');
  await click('Along z');
  await click('Done');
  await run();
  await results.locator('[data-result=band-caption][data-count="97"]').waitFor();
  const chart=results.locator('.chart');
  const ready=()=>results.locator('.chart[aria-busy=false] svg').waitFor();
  await ready();
  assert.equal(await results.locator('[data-result=structure]').getAttribute('aria-pressed'),'true');
  assert.equal(await results.locator('[data-result=series] option').count(),2);
  assert.ok(await chart.locator('circle').count()>100);
  const channel=results.getByLabel('Spectral probe');
  assert.deepEqual(await channel.locator('option').allTextContents(),['mx','mz']);
  await channel.selectOption('1');
  await ready();
  await pathButton.click();
  await setPath('Intervals per segment','2');
  await results.getByRole('button',{name:'Apply path'}).click();
  await results.locator('[data-result=band-caption][data-count="9"]').waitFor();
  await ready();
  assert.equal(await channel.inputValue(),'1');
  await chart.locator('.marker').press('ArrowRight');
  assert.equal(await results.locator('[data-result=band-caption]').textContent(),'Point 6 of 9');
  assert.equal(await results.locator('[data-result=energies] thead th').count(),4);
  const highest=await bound('y-max');
  await units('K','eV');
  assert.equal(await channel.inputValue(),'1');
  assert.equal(await control('band-caption').textContent(),'Point 6 of 9');
  assert.ok(Math.abs(await bound('y-max')*1000-highest)<1e-9);
  await units('K','meV');
  await results.locator('[data-result=lines]').click();
  await ready();
  assert.equal(await results.locator('[data-result=energies] thead th').count(),2);

  await page.click('nav a[href="#model"]');
  await page.click('#examples');await page.click('#models-tab');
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
  await page.click('nav a[href="#model"]');
  await page.setInputFiles('#file',{name:'triangular.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(await triangularResponse()))});
  await page.locator('#title').filter({hasText:'Triangular Heisenberg antiferromagnet'}).waitFor();
  await page.click('[data-act=calculate]');
  await click('Solver');
  await enter('Support workspace',1);
  await click('Run');
  await click('Edit limit');
  assert.ok(await input('Support workspace').evaluate(el=>el===document.activeElement));
  await enter('Support workspace',3072);
  await enter('Local workspace',2048);
  const larger=await inspect();
  assert.equal(larger.expansion.algorithm,'clusters');
  assert.equal(larger.limits.max_support_workspace_bytes,3072*2**20);
  assert.equal(larger.limits.max_local_workspace_bytes,2048*2**20);
  await run();
  await results.locator('[data-result=details] > summary').click();
  const facts=await results.locator('.r-facts').innerText();
  assert.match(facts,/Clusters 130,?252/);
  assert.match(facts,/Cluster limit Automatic/);
  assert.match(facts,/Estimated peak inventory .* MiB/);

  await page.click('nav a[href="#model"]');
  await page.click('#examples');await page.click('#models-tab');
  await page.click('[data-example=kagome_dm]');
  await page.click('[data-act=calculate]');
  await run();
  await ready();
  const initial=await bound('from');
  assert.ok(initial>930 && initial<932);
  for (const key of ['from','y-max','point']) {
    const prior=await bound(key);
    await control(key).fill('999');
    await control(key).press('Escape');
    await ready();
    assert.equal(await bound(key),prior);
  }
  assert.equal(await control('x').inputValue(),'$T$ (K)');
  const samples=await control('values').textContent();
  await units('energy','meV');
  assert.ok(Math.abs(await bound('from')-initial*.08617333262145)<1e-9);
  assert.equal(await control('values').textContent(),samples);
  await limits('from','300/3');
  await limits('to',250);
  await limits('y-max','1/10');
  await limits('y-min',0);
  await units('energy','eV');
  assert.equal(await bound('from'),.1);
  assert.equal(await bound('to'),.25);
  await page.click('[data-result-axis=beta]');
  await ready();
  assert.equal(await bound('from'),4);
  assert.equal(await bound('to'),10);
  assert.equal(await bound('y-max'),.1);
  await control('fit-y').click();
  await ready();
  assert.ok(await control('fit-y').isHidden());
  await control('reset').click();
  await ready();
  assert.equal(await bound('from'),0);
  await control('series').selectOption('energy_per_site');
  await ready();
  const energy=await bound('y-min');
  await units('K','meV');
  assert.ok(Math.abs(await bound('y-min')-1000*energy)<1e-9);
  assert.deepEqual(errors,[]);
}

async function changed_solver(browser,url) {
  const page=await browser.newPage();
  try {
    // Give the page an obsolete digest. The subsequent worker startup
    // sees the real manifest and must stop before saving the run.
    const manifest=JSON.parse(await readFile('wasm/manifest.json','utf8'));
    await page.route('**/wasm/manifest.json',route=>route.fulfill({
      json:{...manifest,sha256:'0'.repeat(64)}
    }),{times:1});
    await page.goto(url+'#calculation');
    await page.click('#calc-run');
    await page.getByText(/GLC changed since this page opened/).waitFor();
    assert.equal(new URL(page.url()).hash,'#calculation');
    assert.ok(await page.isEnabled('#calc-run'));
  } finally {await page.close();}
}

const {server,url}=await serve();
try {
  for (const name of process.argv.length>2?process.argv.slice(2):['chromium']) {
    const browser=await ({chromium,firefox,webkit})[name].launch();
    try {
      await changed_solver(browser,url);
      await exercise(browser,url);
      console.log(name,browser.version(),'thermal, Ising, high-field and classical workflows passed');
    } finally {await browser.close();}
  }
} finally {server.close();}
