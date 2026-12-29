// Team Chat (HeroHub_v104/src/chat), on the built app in demo mode. Nothing reaches a server; every name is made up.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/chat/react-chat-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist'), PORT = +(process.env.PORT || 8883);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const check = (c, m) => { if (!c) throw new Error(m); };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (!/\.[^/]*$/.test(p)) p = '/index.html';
  const f = path.join(DIST, p); if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const SIZES = { desk: [1440, 900], phone: [390, 844], duo: [453, 667, 84], duoOpen: [1000, 703, 84] };
async function open(browser, size = 'desk', o = {}) {
  const [width, height, inset] = SIZES[size], touch = size !== 'desk';
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block', timezoneId: 'America/New_York', reducedMotion: o.motion ? 'no-preference' : 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/chat did not|did not load|did not start|Minified React error/i.test(m.text())) errors.push(m.text()); });
  if (inset) await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: inset, bottom: 0, left: 0 } });
  await page.goto('http://127.0.0.1:' + PORT + '/?demo' + (o.query || ''));
  await page.waitForFunction(() => window.hqShell && window.hqChatEngine && window.HubDB && window.HubDB.client, null, { timeout: 15000 });
  await page.waitForTimeout(900); await page.evaluate(() => goTo('teamchat'));
  if (!o.query) await page.waitForSelector('#hq-chat-root .cht-room');
  await page.waitForTimeout(400);
  return { page, errors, async done() { check(!errors.length, errors.join(' | ')); await ctx.close(); } };
}
const n = (p, s) => p.locator(s).count(), txt = (p, s) => p.locator(s).first().innerText();
const last = p => p.locator('.cht-m').last();
const send = async (p, t) => { await p.fill('#tc-input', t); await p.click('.cht-send'); await p.waitForFunction(t => { const m = [...document.querySelectorAll('.cht-m:not(.is-pending)')].pop(); return m && m.textContent.includes(t); }, t); };
const go = async (p, name) => { await p.locator('.cht-room, .cht-row').filter({ hasText: name }).first().click(); await p.waitForFunction(t => document.getElementById('cht-name').textContent === t, name); };
const more = async (p, row) => { await row.hover(); await row.locator('[data-act="more"]').click(); await p.waitForSelector('.cht-menu'); };
const PNG = { name: 'site.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };

const CASES = {
  async list(b) {
    const { page: p, done } = await open(b);
    check((await p.locator('.cht-room strong').allInnerTexts()).join() === 'General,Jobs,Scheduling,Sales,Touch up,Supplies', 'six channels: ' + await p.locator('.cht-room strong').allInnerTexts());
    for (const h of ['Projects', 'Groups', 'Direct messages']) check(await n(p, `.cht-sec-h :text("${h}")`), h + ' section');
    check(await p.evaluate(() => [...document.querySelectorAll('.cht img')].every(i => i.complete && i.naturalWidth)), 'every picture loads');
    check(await p.evaluate(() => [...document.querySelectorAll('#hq-chat-root .rh-ic')].every(i => i.querySelector('svg *'))), 'every icon draws');
    await p.fill('.cht-top input', 'maple'); check(await n(p, '.cht-row') === 1 && !await n(p, '.cht-room'), 'search narrows the list');
    await p.fill('.cht-top input', 'zzzz'); check(/No chats or people match/.test(await txt(p, '.cht-list')), 'nothing found'); await done();
  },
  async talk(b) {
    const { page: p, done } = await open(b, 'desk', { motion: true }); await go(p, 'Jobs');
    await send(p, 'Truck 2 is loaded'); check(await last(p).evaluate(e => e.classList.contains('is-mine')), 'mine on the right'); check(await p.inputValue('#tc-input') === '', 'box empties');
    await more(p, last(p)); await p.click('.cht-menu >> text=Edit message'); check(await p.inputValue('#tc-input') === 'Truck 2 is loaded', 'edit fills the box');
    await p.fill('#tc-input', 'Truck 3 is loaded'); await p.keyboard.press('Enter'); await p.waitForFunction(() => /Truck 3[^]*Edited/.test([...document.querySelectorAll('.cht-m')].pop().textContent));
    const other = p.locator('.cht-m:not(.is-mine)').last(), id = await other.getAttribute('data-msgid');
    await other.hover(); await other.locator('[data-act="reply"]').click(); check(/Replying to/.test(await txt(p, '.cht-rep')), 'reply bar'); await send(p, 'On it'); check(await last(p).locator('.cht-qt').count() === 1, 'reply shows the quote');
    const row = p.locator(`[data-msgid="${id}"]`), had = await row.locator('.cht-rx button').count(); await more(p, row); await p.locator('.cht-quick button').nth(4).click(); await p.waitForFunction(([i, h]) => document.querySelectorAll(`[data-msgid="${i}"] .cht-rx button`).length !== h, [id, had]);
    await more(p, row); await p.click('.cht-menu >> text=Pin message'); await row.locator('.cht-pinned').waitFor(); await p.click('[aria-label="Pinned messages"]'); check(await n(p, '.cht-pins button') >= 1, 'pins list'); await p.keyboard.press('Escape');
    await more(p, last(p)); await p.click('.cht-menu >> text=Delete message'); await p.waitForTimeout(400);
    const ok = p.locator('[role="alertdialog"] button, [role="dialog"] button').filter({ hasText: /^Delete/ }); if (await ok.count()) await ok.last().click();
    await p.waitForFunction(() => /Message deleted/.test([...document.querySelectorAll('.cht-m')].pop().textContent)); await done();
  },
  async typing(b) {
    const { page: p, done } = await open(b); await go(p, 'General');
    await p.locator('#tc-input').pressSequentially('hey @ca'); await p.click('.cht-names button >> text=Casey'); check(/@Casey /.test(await p.inputValue('#tc-input')), 'mention fills in');
    await go(p, 'Jobs'); check(await p.inputValue('#tc-input') === '', 'drafts stay with their chat'); await go(p, 'General'); check(/@Casey/.test(await p.inputValue('#tc-input')), 'the draft comes back');
    await p.click('.cht-box [aria-label="Emoji"]'); await p.locator('.cht-emoji button').first().click(); check((await p.inputValue('#tc-input')).length > 12, 'emoji goes in');
    await p.fill('#tc-input', 'Front of the house'); await p.setInputFiles('.cht-box input[type=file]', PNG); await p.waitForSelector('.cht-tray img'); await p.click('.cht-send');
    await p.waitForFunction(() => document.getElementById('tc-input').value === 'Front of the house' && document.querySelector('.cht-tray img')); // the demo refuses uploads, so a failed send gives everything back
    await p.evaluate(u => { const s = window.HubDB.client.storage, f = s.from; s.from = b => Object.assign({}, f(b), { upload: x => Promise.resolve({ data: { path: x }, error: null }), createSignedUrl: () => Promise.resolve({ data: { signedUrl: u }, error: null }), createSignedUrls: l => Promise.resolve({ data: l.map(path => ({ path, signedUrl: u })), error: null }) }); }, 'data:image/png;base64,' + PNG.buffer.toString('base64'));
    await p.click('.cht-send'); await p.waitForFunction(() => document.querySelectorAll('.cht-m:not(.is-pending) .cht-shot').length > 0);
    await p.locator('button.cht-shot').last().click(); await p.waitForSelector('.cht-view'); await p.keyboard.press('Escape'); await p.waitForSelector('.cht-view', { state: 'detached' }); await done();
  },
  async find(b) {
    const { page: p, done } = await open(b); await go(p, 'Jobs'); await p.click('.cht-ban [aria-label="Search in this conversation"]'); await p.fill('#cht-find-q', 'the');
    check(/^\d+ of \d+$/.test(await txt(p, '.cht-findbar > span')) && await n(p, '.is-hit-cur') === 1, 'match count'); await p.keyboard.press('Escape'); check(!await n(p, '.cht-findbar'), 'closes'); await done();
  },
  async make(b) {
    const { page: p, done } = await open(b), sec = t => p.locator('.cht-sec').filter({ hasText: t }).locator('.cht-new');
    await sec('Direct messages').click(); await p.locator('.cht-people button').first().click(); await p.waitForSelector('.cht-ban.is-dm'); await send(p, 'Morning');
    await sec('Groups').first().click(); await p.fill('#cht-gname', 'Cary crew'); await p.locator('.cht-people button').nth(0).click(); await p.locator('.cht-people button').nth(1).click(); await p.click('text=Create group');
    await p.waitForFunction(() => document.getElementById('cht-name').textContent === 'Cary crew'); await p.click('.cht-ban [aria-label="Details"]'); check(await n(p, '.cht-people li') === 3, 'three in the group'); await p.click('text=Rename group'); await p.fill('#cht-rname', 'Cary team'); await p.getByRole('button', { name: 'Save', exact: true }).click();
    await p.waitForFunction(() => document.getElementById('cht-name').textContent === 'Cary team'); await p.waitForTimeout(400);
    await sec('Projects').click(); await p.fill('#cht-pname', 'Lake Tower'); await p.fill('#cht-ploc', '1 Lake Rd, Cary'); await p.click('text=Create channel'); await p.waitForSelector('text=Project team'); await p.locator('.cht-people button').first().click(); await p.click('text=Save team');
    await p.waitForFunction(() => document.getElementById('cht-name').textContent === 'Lake Tower'); await p.waitForTimeout(400); await p.click('.cht-ban [aria-label="Details"]'); await p.click('text=Archive (job finished)'); await p.getByRole('button', { name: 'Archive', exact: true }).click();
    await p.waitForFunction(() => document.getElementById('tc-input').disabled); await done();
  },
  async phone(b) {
    for (const s of ['phone', 'duo', 'duoOpen']) {
      const { page: p, done } = await open(b, s); const two = s === 'duoOpen';
      check(await p.locator('.cht-pane').isVisible() === two, s + ': the list comes first'); await go(p, 'Jobs'); check(await p.locator('.cht-pane').isVisible() && await p.locator('.cht-side').isVisible() === two, s + ': then the chat');
      const box = await p.locator('.cht-box').boundingBox(), w = SIZES[s]; check(box.y + box.height <= w[1] && box.x + box.width <= w[0] - (w[2] || 0), s + ': the message box is on screen and clear of the dock ' + JSON.stringify(box));
      const small = await p.evaluate(() => [...document.querySelectorAll('.cht button')].filter(e => e.offsetParent && !e.closest('.cht-rx, .cht-tl')).map(e => [e.className, e.offsetWidth, e.offsetHeight]).filter(x => x[1] < 44 || x[2] < 44)); check(!small.length, s + ': small buttons ' + JSON.stringify(small));
      check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s + ': no sideways scroll');
      await last(p).dispatchEvent('contextmenu'); await p.waitForSelector('.cht-menu'); await p.keyboard.press('Escape'); await send(p, 'From my phone');
      if (!two) { await p.click('.cht-back'); check(await p.locator('.cht-side').isVisible(), s + ': back to the list'); } await done();
    }
  },
  async press(b) {
    const { page: p, done } = await open(b, 'phone'); await go(p, 'Jobs'); const r = await last(p).locator('.cht-bb').boundingBox(), c = await p.context().newCDPSession(p);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + 20, y: r.y + 15 }] }); await p.waitForTimeout(700); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(300); check(await n(p, '.cht-menu') === 1, 'holding a message opens its menu, and it stays'); await done();
  },
  async old(b) { const { page: p, done } = await open(b, 'desk', { query: '&chat=old' }); check(!await n(p, '#hq-chat-root') && await p.locator('.m-chat-body').first().isVisible(), '?chat=old shows the old page'); await done(); }
};
(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r)); const browser = await chromium.launch(); let bad = 0;
  const todo = process.argv[2] ? process.argv[2].split(',') : Object.keys(CASES); // three at a time
  await Promise.all([0, 1, 2].map(async () => { for (let c; (c = todo.shift());) try { await CASES[c](browser); console.log('PASS', c); } catch (e) { bad++; console.log('FAIL', c, String(e.message).slice(0, 500)); } }));
  await browser.close(); server.close(); process.exit(bad ? 1 : 0);
})();
