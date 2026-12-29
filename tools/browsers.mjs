import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { serve } from './serve.mjs';

const { server, url } = await serve();
try {
  for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) continue;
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
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
