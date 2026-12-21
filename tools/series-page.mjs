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
      await shot('-series');
      const address = page.url();
      await page.click('#cell');
      await page.waitForURL('**/*_per_cell');
      await page.goBack();
      assert.equal(page.url(), address);
      await page.reload();
      await page.waitForSelector('#tree a[aria-current=true]');
      assert.equal(page.url(), address);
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
      assert.ok(!requests.some(r => /pyodide|\.whl|mathjax|three\.js/i.test(r)));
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
