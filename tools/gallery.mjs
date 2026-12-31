// Time a normal Run click through the first plot and read the worker's own
// timing separately. Inspect input afterwards so it cannot preheat the worker.
import {chromium,firefox,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {serve} from './serve.mjs';
import {calculations} from '../src/studio/examples.js';

const {url,server}=await serve();
const browsers={chromium,firefox,webkit};
const names=process.argv.slice(2);
try {
  for(const name of names.length?names:Object.keys(browsers)) {
    const browser=await browsers[name].launch();
    try {
      const page=await browser.newPage({viewport:{width:1270,height:880}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(45000);
      await page.goto(url);
      await page.waitForSelector('[data-act=calculate]');
      const results=page.locator('#results-space');
      const workers=[];
      page.on('worker',worker=>workers.push(worker.url()));
      await page.click('#examples');
      const cards=page.locator('[data-calculation]:visible');
      assert.equal(await cards.count(),14);
      await page.locator('#calculation-list img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
      for(const width of [1270,390,320]) {
        await page.setViewportSize({width,height:width===1270?880:720});
        const fits=await page.locator('#library').evaluate(dialog=>[dialog,...dialog.querySelectorAll('.library-tabs,#calculation-filter,#calculations,[data-calculation]')]
          .every(node=>node.scrollWidth<=node.clientWidth+1));
        assert.ok(fits,'Gallery should fit at '+width+'px');
      }
      for(const [kind,count] of [['ising',5],['high_field',5],['high_temperature',4]]) {
        await page.click('[data-filter='+kind+']');
        assert.equal(await cards.count(),count);
      }
      await page.click('#models-tab');
      assert.equal(await page.locator('[data-example]:visible').count(),16);
      await page.click('#lattices-tab');
      assert.equal(await page.locator('#templates [data-model]:visible').count(),12);
      assert.ok(!workers.some(url=>url.endsWith('/glc-worker.js')));
      await page.keyboard.press('Escape');
      await page.setViewportSize({width:1270,height:880});
      for(const {id,name:title,order,kind} of calculations) {
        await page.click('#examples');
        assert.equal(await cards.count(),14);
        await page.click('[data-calculation="'+id+'"]');
        const input=await page.evaluate(()=>JSON.parse(localStorage.getItem('glc-visual.studio.1')));
        assert.equal(input.model.name,title);
        assert.equal(input.plan.kind,kind);
        assert.equal(input.plan.order,order);
        await page.locator('[data-act=calculate]').first().click();
        await page.locator('#calc-run').evaluate(button=>button.addEventListener('click',
          ()=>performance.mark('run-start'),{capture:true,once:true}));
        await page.click('#calc-run');
        const series=results.locator('[data-result=series]');
        await series.waitFor();
        if(input.plan.excitation) {
          await results.locator('[data-result=energies] tbody tr').first().waitFor();
          assert.equal(await series.inputValue(),'@dispersion');
          if(input.plan.neutron||input.plan.dsf)
            assert.equal(await results.locator('[data-result=structure]').getAttribute('aria-pressed'),'true');
        } else {
          await results.locator('[data-result=coefficient-body] tr').first().waitFor();
          await results.locator('.chart svg').first().waitFor();
          assert.equal(await series.inputValue(),input.plan.initial_series??'heat_capacity_over_kB_per_site');
        }
        const elapsed=await page.evaluate(()=>performance.measure('through-plot','run-start').duration/1000);
        if(input.model.ion&&input.plan.neutron) {
          const ff=results.locator('[data-result=form-factor]');
          await ff.check();
          await ff.uncheck();
        }
        assert.deepEqual(errors,[]);
        const info=await results.locator('[data-result=info]').textContent();
        assert.equal(info.split(' · ')[0],'Order '+order);
        await results.locator('[data-result=details] summary').click();
        if (['kagome-correlations','square-thermal','transverse-ising'].includes(id)) {
          const method=results.locator('.r-facts span').filter({hasText:/^Algorithm /}).locator('b');
          assert.equal(await method.textContent(),'abstract_graphs',id);
        }
        const time=results.locator('.r-facts span').filter({hasText:/^Time /}).locator('b');
        assert.ok(parseFloat(await time.textContent())>0);
        console.log(name,id,order,'solver',await time.textContent(),'through plot',elapsed.toFixed(2)+' s',await series.inputValue());
        await page.click('nav a[href="#calculation"]');
        const editor=page.locator('#editor-space');
        for(const label of ['Measurements','Solver','Inspect input'])
          await editor.getByRole('button',{name:label,exact:true}).click();
        const native=JSON.parse(await page.locator('#calc-report details pre').textContent());
        assert.equal(native.expansion.order,order);
        assert.equal(native.expansion.kind,kind);
        assert.equal(input.plan.algorithms[kind],undefined);
        assert.equal(native.expansion.algorithm,input.plan.auxiliary_field?'sites':undefined);
        await page.click('nav a[href="#model"]');
        await page.waitForSelector('[data-act=calculate]');
      }
      console.log(name,'all calculations passed');
    } finally {await browser.close();}
  }
} finally {server.close();}
