// Hero Club "Send as a personal page" card, in demo mode (no database).
// Serve HeroHub_v104 on :8766 (python3 -m http.server 8766), then: node tests/heroclub/quote-card.js
const { chromium } = require('playwright');
const assert = require('assert');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8766/?demo'); await p.waitForTimeout(4000);
  await p.evaluate(() => goTo('heroclub')); await p.waitForTimeout(500);
  assert.ok(await p.evaluate(() => document.getElementById('hcq').hidden), 'card hidden before a size is picked');
  await p.evaluate(() => selectSize('large'));
  for (const [id, v] of [['cc-gutters', '275'], ['cc-ext', '420'], ['cc-int', '315'], ['cc-hw', '550']]) await p.fill('#' + id, v);
  const text = await p.textContent('#hcq-prices');
  for (const want of ['$114/mo', '$152 down', '$1,520 a year', '$190/mo', '$250 down', '$2,530 a year', '$338/mo', '$454 down', '$4,510 a year']) assert.ok(text.includes(want), 'missing ' + want);
  await p.evaluate(() => setCalcPlan('silver'));
  assert.strictEqual(await p.textContent('#cr-deposit'), '$250', 'calculator down payment takes the rounding');
  await p.evaluate(() => selectSize('small'));
  assert.ok((await p.textContent('#hcq-prices')).includes('$61/mo'), 'small homes use the standard prices');
  await p.click('#hcq-make');
  assert.match(await p.textContent('#hcq-msg'), /name/, 'asks for the name first');
  assert.deepStrictEqual(errs, []);
  console.log('ok   hero club quote card');
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
