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
      page.setDefaultTimeout(8000);
      const errors = [], requests = [];
      page.on('request', r => requests.push(r.url()));
      page.on('pageerror', e => { console.error(e); errors.push(e); });
      page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
      const shot = async key => {
        if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW + name + key + '.png' });
      };
      const download = async selector => {
        const waiting = page.waitForEvent('download');
        await page.click(selector);
        return readFile(await (await waiting).path());
      };
      await page.goto(url);
      await shot('-home');
      assert.ok(!requests.some(r => /pyodide|\.whl|mathjax|three\.js/i.test(r)));
      const sample = await readFile('examples/results/square.json', 'utf8');
      const elapsed = await page.evaluate(text => new Promise(resolve => {
        const files = new DataTransfer();
        files.items.add(new File([text], 'square.json'));
        const start = performance.now();
        const observer = new MutationObserver(() => {
          if (document.querySelector('#coefficients tr')) {
            observer.disconnect();
            requestAnimationFrame(() => resolve(performance.now() - start));
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: files, cancelable: true }));
      }), sample);
      console.log(name, 'drop to first table frame', Math.round(elapsed), 'ms');
      assert.ok(elapsed < 300);
      await page.waitForSelector('.chart svg');
      assert.equal(await page.locator('#coefficients tr').count(), 10);
      assert.equal(await page.locator('#title').textContent(), 'Heat Capacity');
      await page.waitForFunction(() => document.querySelector('.chart svg') && !document.querySelector('.chart text'));
      await shot('-series');
      await page.click('#figure');
      await page.fill('#note', 'Square $S=1/2$');
      await page.press('#note','Tab');
      await shot('-figure');
      const svg = (await download('#save-SVG')).toString();
      assert.doesNotMatch(svg, /<(text|use)\b/);
      assert.match(svg, /Square/);
      const pdf = await download('#save-PDF');
      assert.match(pdf.toString('latin1'), /%PDF-/);
      const png = await download('#save-PNG');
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
      const tiff = await download('#save-TIFF');
      assert.ok(tiff.length > 10000);
      if (process.env.PREVIEW) {
        const { writeFile } = await import('node:fs/promises');
        for (const [ext, data] of Object.entries({pdf,svg,png,tiff})) {
          await writeFile(process.env.PREVIEW + name + '-export.' + ext, data);
        }
      }
      await page.click('#compare summary');
      await page.setInputFiles('#points', { name: 'comparison.csv', mimeType: 'text/csv',
        buffer: Buffer.from('x,y,dy\n0.1,0.004,0.002\n0.4,0.08,0.01') });
      await page.waitForSelector('.chart g[clip-path] circle');
      assert.equal(await page.locator('.chart g[clip-path] circle').count(), 2);
      await page.selectOption('#variable', 'T');
      await page.waitForSelector('.chart circle', { state: 'hidden' });
      await page.selectOption('#variable', 'beta');
      await page.waitForSelector('.chart circle');
      await page.click('#series');
      await page.click('#evaluate');
      await page.waitForSelector('.marker:visible');
      await page.press('.marker', 'ArrowRight');
      assert.equal(await page.inputValue('#point'), '0.51');
      const box = await page.locator('.marker').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + 12);
      await page.mouse.down();
      await page.mouse.move(box.x + 100, box.y + 15);
      await page.mouse.up();
      assert.ok(Number(await page.inputValue('#point')) > .6);
      await page.press('.chart', '+');
      assert.ok(Number(await page.inputValue('#from')) > 0);
      await page.press('.chart', 'Home');
      assert.equal(await page.inputValue('#from'), '0');
      await page.click('#evaluate');
      assert.equal(await page.inputValue('#note'), 'Square $S=1/2$');
      const address = page.url();
      await page.click('#cell');
      await page.waitForURL('**/*_per_cell');
      await page.goBack();
      assert.equal(page.url(), address);
      await page.reload();
      await page.waitForSelector('#tree a[aria-current=true]');
      assert.equal(page.url(), address);
      assert.equal(await page.inputValue('#note'), 'Square $S=1/2$');
      await page.click('#table');
      await page.waitForSelector('#coefficients tr');
      assert.match((await download('#csv')).toString(), /2,0.375,/);
      await page.click('#diagnostics');
      await page.waitForSelector('#metadata');
      assert.match(await page.locator('#metadata').innerText(), /cluster_count/);
      await page.click('#series');
      await page.getByText('Project', { exact: true }).click();
      await page.fill('#rename', 'Round trip');
      await page.press('#rename', 'Tab');
      await page.click('#undo');
      assert.notEqual(await page.inputValue('#rename'), 'Round trip');
      await page.click('#redo');
      await page.setInputFiles('#files', ['examples/results/dimer.json', 'examples/results/dimer.json.sites.json']);
      await page.waitForSelector('#map:visible');
      assert.equal((await download('#map')).toString(), await readFile('examples/results/dimer.json.sites.json', 'utf8'));
      const buffer = await download('#save');
      await page.click('#home');
      await page.waitForSelector('#recents');
      await page.setInputFiles('#files', { name: 'copy.glcproj', mimeType: 'application/gzip', buffer });
      await page.waitForSelector('.chart svg');
      assert.equal(await page.locator('#project').textContent(), 'Round trip');
      assert.equal(await page.locator('#result option').count(), 2);
      assert.equal((await download('#download')).toString(), sample);
      assert.equal(await page.inputValue('#note'), 'Square $S=1/2$');
      assert.ok(!requests.some(r => /pyodide|\.whl|three\.js/i.test(r)));
      await page.setViewportSize({ width: 375, height: 780 });
      await page.waitForSelector('[data-sheet=peek]');
      await page.click('#series');
      await page.waitForSelector('[data-sheet=half]');
      await shot('-phone');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.click('#home');
      await page.click('a[href="#/example/planar"]');
      await page.waitForSelector('.chart svg');
      assert.equal(await page.locator('#coefficients tr').count(), 7);
      assert.equal(errors.length, 0);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
