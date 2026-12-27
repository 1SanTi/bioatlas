// Run against a local static server with Playwright and Microsoft Edge installed.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.argv[2] || 'http://127.0.0.1:8175/';

(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const p = await browser.newPage({ viewport: {width: 1366, height: 840} });
    const errors = [];
    p.on('pageerror', err => errors.push(err.message));
    p.setDefaultTimeout(65000);
    let block = true;
    await p.route('**/animal-cell.glb*', r => block ? r.abort() : r.continue());
    await p.goto(base + 'world.html?theme=3#models', {waitUntil: 'domcontentloaded'});
    await p.waitForSelector('.model-asset-state:enabled:visible');
    assert.equal(await p.getAttribute('#modelCanvas', 'data-asset'), 'procedural');
    block = false;
    await p.click('.model-asset-state');
    await p.waitForSelector('#modelCanvas[data-asset=glb]');
    assert.match(await p.innerText('#modelNowSub'), /精细版/);
    assert.match(await p.innerText('#modelLabels'), /粗面内质网/);
    await p.click('#modelPick');
    await p.waitForFunction(() => document.querySelector('.mp-row img')?.naturalWidth > 0);
    assert.equal(await p.locator('.mp-row img').count(), 27);
    await p.click('.mp-row[data-i="1"]');
    await p.waitForSelector('#modelCanvas[data-model=plant-cell][data-asset=glb]');
    console.log('GLB retry, status, organelle labels, catalogue and plant cell passed');
    if (!process.argv[2]) {
      await p.setViewportSize({width:390,height:830});
      for (let i=0; i<27; i++) {
        await p.evaluate(n => BioModels3D.select(n), i);
        await p.waitForSelector('#modelCanvas[data-asset=glb]');
        assert.ok(await p.locator('#modelLabels .ml').count());
      }
      console.log('27 mobile models passed');
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})();
