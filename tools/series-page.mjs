import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import { serve } from './serve.mjs';

const { url, server } = await serve();
try {
  for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) continue;
    const browser = await engine.launch(name === 'chromium' ? { channel: 'chromium' } : {});
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
      page.setDefaultTimeout(20000);
      const errors = [], requests = [];
      page.on('request', r => requests.push(r.url()));
      page.on('pageerror', e => { console.error(e); errors.push(e); });
      page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
      const shot = async key => {
        if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW + name + key + '.png' });
      };
      const result = key => page.locator('#results-space [data-result="'+key+'"]').first();
      const axis = key => page.locator('[data-result-axis="'+key+'"]').first().click();
      const fill = async (key, value) => {
        await result(key).fill(String(value));
        await result(key).press('Tab');
      };
      const download = async locator => {
        const waiting=page.waitForEvent('download');
        await locator.click();
        return readFile(await (await waiting).path());
      };
      const exportFile = async label => {
        await result('export').click();
        return download(result('downloads').getByRole('button',{name:label,exact:true}));
      };
      const ready=()=>page.waitForSelector('.chart[aria-busy=false] svg');
      const chart=page.locator('.chart').first();
      const metadata=async()=>JSON.parse(await chart.locator('metadata').textContent()).panels[0];
      await page.goto(url+'#results');
      await result('plan').waitFor();
      assert.ok(!requests.some(r => /glc\.wasm|pyodide|\.whl|mathjax/i.test(r)));
      const sample = await readFile('examples/results/square.json', 'utf8');
      const elapsed = await page.evaluate(text => new Promise(resolve => {
        const files = new DataTransfer();
        files.items.add(new File([text], 'square.json'));
        const start = performance.now();
        const observer = new MutationObserver(() => {
          if (document.querySelector('[data-result=coefficient-body] tr')) {
            observer.disconnect();
            requestAnimationFrame(() => resolve(performance.now() - start));
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: files, cancelable: true }));
      }), sample);
      console.log(name, 'drop to first table frame', Math.round(elapsed), 'ms');
      await ready();
      assert.equal(await result('coefficient-body').locator('tr').count(),10);
      assert.equal(await result('series').inputValue(),'heat_capacity_over_kB_per_site');
      assert.equal(await chart.locator('text').count(),0);
      assert.equal(await result('variable').inputValue(),'T');
      assert.equal(await result('x').inputValue(),'$T$');
      await shot('-series');
      await axis('beta');
      await result('figure').click();
      await fill('note','Square $S=1/2$');
      await ready();
      await shot('-figure');
      const svg = (await exportFile('SVG')).toString();
      assert.doesNotMatch(svg, /<(text|use)\b/);
      assert.match(svg, /Square/);
      const pdf = await exportFile('PDF');
      assert.match(pdf.toString('latin1'), /%PDF-/);
      const png = await exportFile('PNG');
      assert.equal(png.readUInt32BE(16), 1013);
      assert.match(pdf.toString('latin1'), /\/MediaBox \[0 0 243 187\.2\]/);
      assert.doesNotMatch(pdf.toString('latin1'), /\/BaseFont/);
      assert.ok(await page.locator('[data-label=note] path').count() >= 10);
      const raster = execFileSync('pdftoppm', ['-singlefile', '-png', '-r', '300', '-'], { input: pdf });
      const error = await page.evaluate(async files => {
        const [a,b] = await Promise.all(files.map(async file => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + file;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0);
          return ctx.getImageData(0, 0, image.width, image.height).data;
        }));
        if (a.length !== b.length) throw new Error('Page size mismatch');
        let sum = 0;
        for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
        return sum / (a.length * .75);
      }, [raster, png].map(data => data.toString('base64')));
      console.log(name, 'PDF vs SVG mean absolute channel difference', error.toFixed(3));
      assert.ok(error < 2);
      const tiff = await exportFile('TIFF');
      assert.ok(tiff.length > 10000);
      if (process.env.PREVIEW) {
        const { writeFile } = await import('node:fs/promises');
        for (const [ext, data] of Object.entries({pdf,svg,png,tiff})) {
          await writeFile(process.env.PREVIEW + name + '-export.' + ext, data);
        }
      }
      assert.match((await exportFile('Plot in Python')).toString(),/ax.plot/);
      await result('points').setInputFiles({ name: 'comparison.csv', mimeType: 'text/csv',
        buffer: Buffer.from('x,y,dy\n0.1,0.004,0.002\n0.4,0.08,0.01') });
      await page.waitForSelector('.chart g[clip-path] circle');
      assert.equal(await chart.locator('g[clip-path] circle').count(),2);
      await result('figure').click();
      await axis('T');
      await page.waitForSelector('.chart circle',{state:'hidden'});
      await axis('beta');
      await page.waitForSelector('.chart circle');
      await fill('point',.5);
      await page.press('.marker', 'ArrowRight');
      assert.equal(+(await result('point').inputValue()),.51);
      const box = await page.locator('.marker').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + 12);
      await page.mouse.down();
      await page.mouse.move(box.x + 150, box.y + 15);
      await page.mouse.up();
      assert.ok(+(await result('point').inputValue()) > .6);
      await chart.press('+');
      assert.ok(+(await result('from').inputValue()) > 0);
      await chart.press('Home');
      assert.equal(await result('from').inputValue(),'0');
      await fill('from',-1);
      assert.equal(await result('from').inputValue(),'0');
      await ready();
      const area = await chart.boundingBox();
      const move=(x,y)=>page.mouse.move(area.x+area.width*x,area.y+area.height*y);
      await move(.34,.24);
      await page.mouse.down();
      await move(.65,.61);
      const zoomBox=await page.locator('.zoom-box').boundingBox();
      assert.ok(zoomBox.height>40 && zoomBox.height<area.height*.75);
      await page.mouse.up();
      await ready();
      const zoomed=await metadata();
      assert.ok(zoomed.x.range[0]>0 && zoomed.y.range[0]>0);
      await move(.4,.4);
      await page.mouse.down({button:'middle'});
      await move(.78,.46);
      await page.mouse.up({button:'middle'});
      await ready();
      const panned=await metadata();
      assert.ok(panned.x.range[0]>=0 && panned.x.range[0]<zoomed.x.range[0]);
      await result('reset').click();
      await ready();
      if (name==='chromium') {
        const session=await page.context().newCDPSession(page);
        const dispatch=(type,positions)=>session.send('Input.dispatchTouchEvent',{type,
          touchPoints:positions.map((x,id)=>({id,x:area.x+area.width*x,y:area.y+area.height*.5}))});
        await dispatch('touchStart',[.35,.65]);
        await dispatch('touchMove',[.22,.78]);
        await dispatch('touchEnd',[]);
        await ready();
        const pinch=await metadata();
        assert.ok(pinch.x.range[0]>0 && pinch.x.range[1]<1);
        await dispatch('touchStart',[.3]);
        await dispatch('touchMove',[.42]);
        await dispatch('touchEnd',[]);
        await ready();
        const pan=await metadata();
        assert.ok(pan.x.range[0]>=0 && pan.x.range[0]<pinch.x.range[0]);
        await session.detach();
        await result('reset').click();
        await ready();
      }
      await result('cell').click();
      assert.ok((await result('series').inputValue()).endsWith('_per_cell'));
      await result('site').click();
      assert.equal(await result('note').inputValue(),'Square $S=1/2$');
      assert.match((await download(result('csv'))).toString(), /2,0.375,/);
      await result('details').locator('summary').click();
      await result('diagnostics').waitFor();
      assert.match(await result('diagnostics').textContent(),/cluster_count/);
      await result('details').locator('summary').click();
      await fill('point',.5);
      await page.waitForSelector('[data-fit="4/4"]',{timeout:35000});
      const table=JSON.parse(await download(result('fit-download')));
      assert.equal(table.approximants.length,20);
      assert.equal(table.eligible_fits,15);
      assert.equal(await page.locator('[data-status=rejected]').count(),5);
      await page.locator('[data-status=rejected]').first().click();
      assert.ok((await result('reason').textContent()).length>4);
      await page.click('[data-fit="4/4"]');
      await page.click('[data-fit="4/5"]');
      await page.waitForFunction(()=>document.querySelector('.chart metadata')?.textContent.includes('fit-4/5'));
      await shot('-pade');
      const start=Date.now();
      await page.press('.marker','ArrowRight');
      await page.waitForFunction(()=>document.querySelector('[data-result=fit-status]').textContent.includes('0.51'));
      console.log(name, 'marker to Padé table', Date.now()-start, 'ms');
      assert.match((await exportFile('SVG')).toString(),/fit-4\/4/);
      assert.match((await exportFile('PDF')).toString('latin1'),/%PDF-/);
      await result('method').selectOption('dlog');
      await page.waitForFunction(()=>document.querySelectorAll('[data-result=fits] button').length!==20);
      assert.ok(JSON.parse(await download(result('fit-download'))).dlog);
      await page.reload();
      await ready();
      assert.equal(await result('note').inputValue(),'Square $S=1/2$');
      assert.equal(await result('method').inputValue(),'dlog');
      const buffer=await exportFile('Project (.glcproj)');
      await page.setInputFiles('#file','examples/results/planar.json');
      await page.waitForFunction(()=>document.querySelectorAll('[data-result=coefficient-body] tr').length===7);
      await result('compare').click();
      await page.locator('.open-run').first().click();
      await page.waitForSelector('.r-view:nth-of-type(3) .chart svg');
      const header = await page.locator('.r-comparison').boundingBox();
      assert.ok((await page.locator('.r-view').first().boundingBox()).y>=header.y+header.height);
      assert.equal(await page.locator('.chart svg clipPath').count(),2);
      await axis('beta');
      await fill('point',.75);
      assert.equal(await page.locator('[data-result=point]').nth(1).inputValue(),'0.75');
      await shot('-compare');
      await page.getByRole('button',{name:'Done',exact:true}).click();
      await result('history').click();
      const history=page.getByRole('dialog',{name:'Calculation history'});
      await history.getByRole('searchbox').fill('square');
      await history.locator('.open-run').first().waitFor();
      assert.equal(await history.locator('.open-run').count(),1);
      await history.locator('summary').click();
      await history.getByRole('button',{name:'Remove'}).click();
      await history.getByRole('button',{name:'Undo'}).click();
      await history.locator('.open-run').click();
      await page.waitForFunction(()=>document.querySelectorAll('[data-result=coefficient-body] tr').length===10);
      await page.setInputFiles('#file',['examples/results/dimer.json','examples/results/dimer.json.sites.json']);
      await page.waitForSelector('[data-result=energies] tbody tr',{timeout:35000});
      await ready();
      assert.equal(await result('series').inputValue(),'@dispersion');
      assert.equal(await result('energies').locator('tbody tr').count(),3);
      assert.equal((await exportFile('Site map (.sites.json)')).toString(),await readFile('examples/results/dimer.json.sites.json','utf8'));
      const bands = (await download(result('band-csv'))).toString().trim().split('\n');
      assert.equal(bands.length,81*3+1);
      assert.equal(+bands[1].split(',')[6],JSON.parse(await readFile('examples/results/dimer.json')).bands[0].energies[0]);
      await fill('coupling',.85);
      await page.waitForFunction(()=>!document.querySelector('[data-result=band-csv]').disabled);
      assert.match((await download(result('band-csv'))).toString(),/0\.85,4,1,/);
      await result('seek').press('End');
      assert.equal(await result('seek').inputValue(),'80');
      await shot('-dispersion');
      await page.setInputFiles('#file',{name:'copy.glcproj',mimeType:'application/gzip',buffer});
      await page.waitForSelector('[data-result=coefficient-body] tr');
      assert.equal((await exportFile('GLC result (.json)')).toString(),sample);
      assert.equal(await result('note').inputValue(),'Square $S=1/2$');
      await result('series').selectOption('free_energy_per_site');
      assert.equal(await result('variable').inputValue(),'T');
      await axis('beta');
      assert.ok(+(await result('from').inputValue())>0);
      await page.setViewportSize({width:375,height:780});
      await ready();
      const stage=await page.locator('.r-main').boundingBox();
      const side=await page.locator('.r-bottom').boundingBox();
      assert.ok(side.y>=stage.y+stage.height-1);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await shot('-phone');
      assert.ok(!requests.some(r=>/^https?:/.test(r)&&!r.startsWith(url)));
      assert.equal(errors.length,0);
      console.log(name,'results, exports, Padé, history, comparison, spectra and mobile layout passed');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
