import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { calculations } from '../src/studio/examples.js';
import { serve } from './serve.mjs';

const full = process.argv.includes('--gallery-orders');
const browsers = process.argv.slice(2).filter(arg => arg !== '--gallery-orders');
const { server, url } = await serve();
try {
  for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
    if (browsers.length && !browsers.includes(name)) continue;
    const browser = await engine.launch(name === 'chromium' ? { channel: 'chromium' } : {});
    try {
      const page = await browser.newPage();
      const requests = [];
      page.on('request', r => requests.push(r.url()));
      page.on('pageerror', e => console.error(e.message));
      page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
      await page.goto(url + "benchmark.html", { waitUntil: 'domcontentloaded' });
      assert.ok(!requests.some(r => /glc\.wasm|pyodide|\.whl|mathjax|three\.js/i.test(r)));
      await page.locator('#run').click();
      await page.waitForSelector('body[data-state="done"],body[data-state="error"]', { timeout: 120000 });
      const report = await page.locator('#report').textContent();
      assert.equal(await page.locator('body').getAttribute('data-state'), 'done', report);
      const data = JSON.parse(report);
      assert.equal(requests.filter(r=>r.endsWith('/wasm/glc.wasm')).length,1);
      assert.ok(requests.every(r=>r.startsWith(url)&&!/pyodide|\.whl|\.py$/i.test(r)));
      assert.equal(data.checked.length, 3);
      assert.match(data.limit, /max_clusters/);
      assert.equal(data.times[9].length, 3);
      assert.ok(data.progressEvents > 0);
      console.log(JSON.stringify({ engine: name, version: browser.version(), ...data }));
      if (process.env.PREVIEW) await page.screenshot({ path: process.env.PREVIEW + name + '.png', fullPage: true });
      await page.setViewportSize({ width: 375, height: 780 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('#run').click();
      await page.locator('#cancel').click();
      assert.equal(await page.locator('body').getAttribute('data-state'), 'idle');

      await page.goto(url + 'benchmark.html#yb-neutrons');
      const picker = page.locator('#example');
      const order = page.locator('#example-order');
      const measure = page.locator('#measure');
      const rows = page.locator('#example-times tr');
      assert.equal(await picker.inputValue(), 'yb-neutrons');
      assert.equal(await picker.locator('option').count(), calculations.length);
      await measure.click();
      await page.click('#stop');
      await measure.waitFor();
      assert.equal(await rows.first().locator('td').last().textContent(), 'Cancelled');
      await page.setViewportSize({ width: 320, height: 720 });
      for (const example of calculations) {
        await picker.selectOption(example.id);
        assert.equal(await order.inputValue(), String(example.order));
        if (!full) await order.fill('2');
        const before = requests.filter(r=>r.endsWith('/wasm/glc.wasm')).length;
        await measure.click();
        await measure.waitFor({ timeout: full ? 180000 : 30000 });
        assert.equal(await rows.count(), 2, example.id + ' ' + await page.textContent('#example-status'));
        const [n, start, first, median] = await rows.first().locator('td').allTextContents();
        const samples = (await rows.last().textContent()).split(' · ').slice(1);
        assert.equal(n, full ? String(example.order) : '2');
        assert.ok(parseFloat(start) > 0);
        assert.match(first, /^<?\d+\.\d{3}$/);
        assert.equal(samples.length, 3);
        if (full) console.log(JSON.stringify({engine:name, id:example.id, order:example.order,
          seconds:{startup:start, first, repeats:samples, median}}));
        const value = s => s.startsWith('<') ? 0 : Number(s);
        assert.equal(median, samples.sort((a,b)=>value(a)-value(b))[1]);
        assert.equal(requests.filter(r=>r.endsWith('/wasm/glc.wasm')).length, before + 1);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      }
      assert.equal(await page.evaluate(()=>localStorage.getItem('glc-visual.studio.1')), null);
      console.log(name, 'example timings passed');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
