// The React Calendar page (HeroHub_v104/src/cal), on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/cal/cal-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8876);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json' };
function check(c, m) { if (!c) throw new Error(m); }
function serve(port, root) {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (!/\.[^/]*$/.test(p)) p = '/index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => s.listen(port, '127.0.0.1', () => r(s)));
}
// Opens the Calendar page with one known event on the page's own "today" (the next working day at weekends).
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', hasTouch: !!opts.touch, isMobile: !!opts.touch, reducedMotion: opts.reduce ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/new Calendar page did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.cal && window.hqCal && window.hqCal.data().loaded, null, { timeout: 15000 }).catch(() => {});
  const day = await page.evaluate(async () => {
    const M = window.hqCalModel; let k = M.key(new Date()); const w = M.parse(k).getDay(); k = w === 6 ? M.addDays(k, 2) : w === 0 ? M.addDays(k, 1) : k;
    await window.HubDB.put('hub_calendar_events', 'cal-test-1', { id: 'cal-test-1', type: 'meeting', title: 'Test planning', date: k, start: '10:00', end: '11:30', place: 'Shop', note: 'Bring the route sheet.' });
    await window.hqCal.reload(); window.goTo('calendar'); return k;
  });
  await page.waitForSelector('#calendar [data-rh-ev="ev-cal-test-1"]', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
  return { ctx, page, errors, day, close: () => ctx.close() };
}
const shot = (page, name) => { fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true }); return page.screenshot({ path: path.join(__dirname, 'shots', name + '.png') }); };
const SHEET = '.ce-layer .rc-sheet';
const count = (page, sel) => page.evaluate(s => document.querySelectorAll(s).length, sel);
const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent : ''; }, sel);

const CASES = {
  // A manager on desktop: the React page has the card, five day columns, the side panel and the two add buttons.
  async week(browser, base) {
    const d = await open(browser, base + '?demo');
    check(await count(d.page, '#calendar .cp') === 1 && await count(d.page, '#calendar .hcw-head') === 0, 'the React page drew and the legacy drawing did not');
    check(await count(d.page, '#calendar .rh-sv-col') === 5, 'five day columns in week view');
    check(await count(d.page, '#calendar .cp-side section') === 4, 'side panel: mini month, today, who is out, calendars');
    check(/Weather call/.test(await text(d.page, '#calendar .cp-acts')) && /Event/.test(await text(d.page, '#calendar .cp-acts')), 'a manager gets Weather call and Event');
    check(await count(d.page, '#calendar .rh-sv-head.is-now') === 1, 'today is marked');
    await shot(d.page, 'week');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Tapping an event opens its details beside it; a manager can change times, colour and note there, and Edit opens the full form.
  async details(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#calendar [data-rh-ev="ev-cal-test-1"]');
    await d.page.waitForSelector('#calendar .rh-sv-pop', { timeout: 4000 });
    const pop = await text(d.page, '#calendar .rh-sv-pop');
    check(/Test planning/.test(pop) && /10 . 11:30 AM/.test(pop) && /1 h 30 min/.test(pop) && /Shop/.test(pop) && /Bring the route sheet/.test(pop), 'the pop-out shows the event: ' + pop.slice(0, 160));
    check(await count(d.page, '#calendar .rh-sv-pop .cp-times select') === 2 && await count(d.page, '#calendar .rh-sv-pop .cp-sw button') === 8, 'quick edit: two time pickers and eight colours');
    // A new end time saves through hqCal and the block and the open pop-out both follow.
    await d.page.selectOption('#calendar .cp-times label:nth-child(2) select', '720');
    await d.page.waitForFunction(() => (window.hqCal.event('cal-test-1') || {}).end === '12:00', null, { timeout: 4000 });
    await d.page.waitForTimeout(300);
    check(/2 h/.test(await text(d.page, '#calendar .rh-sv-pop .rh-sv-stats')), 'the open pop-out shows the new length');
    await d.page.click('#calendar .cp-sw button[aria-label^="Coral"]');
    await d.page.waitForFunction(() => (window.hqCal.event('cal-test-1') || {}).color === 'coral', null, { timeout: 4000 });
    await shot(d.page, 'details');
    await d.page.locator('#calendar .rh-sv-pop footer button', { hasText: 'Edit' }).click();
    await d.page.waitForSelector(SHEET + ' #ce-title', { timeout: 4000 });
    check(await d.page.inputValue('#ce-title') === 'Test planning' && /Edit event/.test(await text(d.page, SHEET + ' h2')), 'Edit opens the React sheet with the event in it');
    check(await count(d.page, '#hq-event-dlg:not([hidden])') === 0, 'not the legacy dialog');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Delete asks first, then the event leaves the grid.
  async remove(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.click('#calendar [data-rh-ev="ev-cal-test-1"]');
    await d.page.locator('#calendar .rh-sv-pop footer button', { hasText: 'Delete' }).click();
    const ok = d.page.locator('.hq-confirm button, .sa-dialog:not([hidden]) button, [role="alertdialog"] button, [role="dialog"] button').filter({ hasText: /^(Delete|OK|Yes)/ }).last();
    await ok.click({ timeout: 4000 });
    await d.page.waitForFunction(() => !document.querySelector('#calendar [data-rh-ev="ev-cal-test-1"]'), null, { timeout: 4000 });
    check(!(await d.page.evaluate(() => window.hqCal.event('cal-test-1'))), 'the event is gone from the data too');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // A tap on an empty time leaves an add tile; the tile opens the event form on that day and time.
  async add_from_grid(browser, base) {
    const d = await open(browser, base + '?demo');
    const col = d.page.locator('#calendar .rh-sv-col').nth(2);
    const box = await col.boundingBox();
    await col.click({ position: { x: box.width / 2, y: box.height - 20 } });
    await d.page.waitForSelector('#calendar .rh-sv-slot', { timeout: 3000 });
    await d.page.click('#calendar .rh-sv-slot');
    await d.page.waitForSelector(SHEET + ' #ce-title', { timeout: 4000 });
    const want = await d.page.evaluate(() => window.hqCalModel.weekDays(window.hqCalModel.monday(window.hqCal.sel))[2]);
    check(await d.page.inputValue('#ce-date') === want, 'the sheet opens on the tapped day: ' + await d.page.inputValue('#ce-date') + ' vs ' + want);
    check(/^\d{2}:\d{2}$/.test(await d.page.inputValue('#ce-start')), 'and at the tapped time');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Month shows the whole month; a day in it opens that day; the arrows then step days and skip the weekend.
  async month_and_day(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('#calendar .rh-sv-bar button', { hasText: /^Month$/ }).click();
    await d.page.waitForSelector('#calendar .cp-month', { timeout: 4000 });
    const cells = await count(d.page, '#calendar .cp-month button');
    check(cells >= 20 && cells % 5 === 0, 'whole weeks of working days: ' + cells);
    check(await count(d.page, '#calendar .cp-month button.is-today') <= 1, 'at most one today');
    await shot(d.page, 'month');
    await d.page.locator('#calendar .cp-month button:not(.is-out)').nth(6).click();
    await d.page.waitForFunction(() => document.querySelectorAll('#calendar .rh-sv-col').length === 1, null, { timeout: 4000 });
    const seen = [];
    for (let i = 0; i < 6; i++) { seen.push(await text(d.page, '#calendar .rh-sv-label')); await d.page.click('#calendar .rh-sv-nav button[aria-label="Day after"]'); await d.page.waitForTimeout(450); }
    check(!seen.some(s => /^(Saturday|Sunday)/.test(s)) && new Set(seen).size === 6, 'six different working days: ' + seen.join(' / '));
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Unticking Company events hides them and leaves time off.
  async calendars(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('#calendar .cp-check input').first().uncheck();
    await d.page.waitForFunction(() => !document.querySelector('#calendar [data-rh-ev="ev-cal-test-1"]'), null, { timeout: 4000 });
    check(await count(d.page, '#calendar [data-rh-ev^="ev-"]') === 0, 'no company events left on the grid');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // A tech reads the calendar: no add buttons, no add tile, no quick edit, no Delete.
  async tech_reads(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    check(await count(d.page, '#calendar .cp') === 1, 'the page drew for a tech');
    check(await count(d.page, '#calendar .cp-acts') === 0 && await count(d.page, '#calendar .rh-sv-col.can-add') === 0, 'no add controls');
    await d.page.click('#calendar [data-rh-ev="ev-cal-test-1"]');
    await d.page.waitForSelector('#calendar .rh-sv-pop', { timeout: 4000 });
    check(await count(d.page, '#calendar .rh-sv-pop .cp-edit') === 0 && await count(d.page, '#calendar .rh-sv-pop footer button') === 0, 'details are read only');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // A phone gets one day with a day switch for the week; no side panel.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, touch: true });
    check(await count(d.page, '#calendar .rh-sv-col') === 1 && await count(d.page, '#calendar .cp-side') === 0, 'one day, no side panel');
    check(await count(d.page, '#calendar .rh-sv [role="radiogroup"] [role="radio"], #calendar .rh-sv [role="tablist"] [role="tab"]') >= 5, 'a five-day switch');
    check(await d.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll');
    await shot(d.page, 'phone');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Event button: fill the React sheet, save, and the event is stored with its times, colour and people and drawn.
  async event_add(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('#calendar .cp-acts button', { hasText: 'Event' }).click();
    await d.page.waitForSelector(SHEET + ' #ce-title', { timeout: 4000 });
    await d.page.waitForFunction(() => document.activeElement && document.activeElement.id === 'ce-title', null, { timeout: 2000 }).catch(() => {});
    check(await d.page.evaluate(() => document.activeElement && document.activeElement.id) === 'ce-title', 'focus starts in the title');
    check(await d.page.inputValue('#ce-date') === d.day && await d.page.inputValue('#ce-start') === '09:00' && await d.page.inputValue('#ce-end') === '10:00', 'prefilled day, 9 to 10');
    await d.page.fill('#ce-title', 'Ladder safety');
    await d.page.fill('#ce-start', '13:00');
    check(await d.page.inputValue('#ce-end') === '14:00', 'end follows the start until it is changed');
    await d.page.fill('#ce-end', '14:30');
    await d.page.click(SHEET + ' .cp-sw button[aria-label^="Coral"]');
    await d.page.fill('#ce-note', 'Bring harnesses.');
    await shot(d.page, 'event-sheet');
    await d.page.click(SHEET + ' [data-ce-save]');
    await d.page.waitForFunction(() => !document.querySelector('.ce-layer'), null, { timeout: 4000 });
    const ev = await d.page.evaluate(() => (window.hqCal.data().events || []).find(e => e.title === 'Ladder safety'));
    check(ev && ev.start === '13:00' && ev.end === '14:30' && ev.color === 'coral' && ev.note === 'Bring harnesses.' && ev.allDay === false && Array.isArray(ev.people) && !ev.people.length, 'stored: ' + JSON.stringify(ev));
    await d.page.waitForSelector('#calendar [data-rh-ev="ev-' + ev.id + '"]', { timeout: 4000 });
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // The sheet keeps the legacy rules: no title, a weekend, an end before the start all stop the save with a message.
  async event_rules(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => window.addCompanyEvent({ date: '2026-12-19', start: '09:00' }));
    await d.page.waitForSelector(SHEET + ' #ce-title', { timeout: 4000 });
    await d.page.click(SHEET + ' [data-ce-save]');
    check(/Add what the event is/.test(await text(d.page, SHEET + ' .rc-err')), 'needs a title');
    await d.page.fill('#ce-title', 'Weekend thing');
    await d.page.click(SHEET + ' [data-ce-save]');
    check(/weekend/i.test(await text(d.page, SHEET + ' .rc-err')) && await d.page.getAttribute('#ce-date', 'aria-invalid') === 'true', 'refuses a weekend and marks the date');
    await d.page.fill('#ce-date', d.day);
    await d.page.fill('#ce-end', '08:00');
    await d.page.click(SHEET + ' [data-ce-save]');
    check(/End time has to be after the start/.test(await text(d.page, SHEET + ' .rc-err')), 'end after start');
    // All day hides the times; Holiday turns All day on and locks it.
    await d.page.click(SHEET + ' .ce-switch');
    await d.page.waitForFunction(() => !document.getElementById('ce-start'), null, { timeout: 3000 });
    await d.page.selectOption('#ce-type', 'holiday');
    check(await d.page.isChecked('.ce-switch input') && await d.page.isDisabled('.ce-switch input'), 'holiday is all day');
    await d.page.click(SHEET + ' [data-ce-save]');
    await d.page.waitForFunction(() => !document.querySelector('.ce-layer'), null, { timeout: 4000 });
    const ev = await d.page.evaluate(() => (window.hqCal.data().events || []).find(e => e.title === 'Weekend thing'));
    check(ev && ev.allDay === true && ev.type === 'holiday' && ev.start === undefined && ev.end === undefined, 'stored all day with no times: ' + JSON.stringify(ev));
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Edit in the sheet saves over the same event; Delete there asks first and removes it. Escape closes without saving.
  async event_edit_delete(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.evaluate(() => window.addCompanyEvent({ id: 'cal-test-1' }));
    await d.page.waitForSelector(SHEET + ' #ce-title', { timeout: 4000 });
    await d.page.fill('#ce-title', 'Not saved');
    await d.page.keyboard.press('Escape');
    await d.page.waitForFunction(() => !document.querySelector('.ce-layer'), null, { timeout: 4000 });
    check((await d.page.evaluate(() => window.hqCal.event('cal-test-1').title)) === 'Test planning', 'Escape did not save');
    await d.page.evaluate(() => window.addCompanyEvent({ id: 'cal-test-1' }));
    await d.page.waitForSelector(SHEET + ' #ce-title', { timeout: 4000 });
    check(await d.page.inputValue('#ce-start') === '10:00' && await d.page.inputValue('#ce-end') === '11:30' && /Bring the route sheet/.test(await d.page.inputValue('#ce-note')), 'the form holds the stored event');
    await d.page.fill('#ce-title', 'Route planning');
    await d.page.click(SHEET + ' [data-ce-save]');
    await d.page.waitForFunction(() => (window.hqCal.event('cal-test-1') || {}).title === 'Route planning', null, { timeout: 4000 });
    const ev = await d.page.evaluate(() => window.hqCal.event('cal-test-1'));
    check(ev.place === 'Shop' && ev.start === '10:00' && ev.end === '11:30', 'keys the form does not show are kept: ' + JSON.stringify(ev));
    await d.page.evaluate(() => window.addCompanyEvent({ id: 'cal-test-1' }));
    await d.page.waitForSelector(SHEET + ' .ce-del', { timeout: 4000 });
    await d.page.click(SHEET + ' .ce-del');
    await d.page.locator('.hq-dlg .hq-dlg-ok').click({ timeout: 4000 });
    await d.page.waitForFunction(() => !window.hqCal.event('cal-test-1'), null, { timeout: 4000 });
    await d.page.waitForFunction(() => !document.querySelector('.ce-layer') && !document.querySelector('#calendar [data-rh-ev="ev-cal-test-1"]'), null, { timeout: 4000 });
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Weather call: the React sheet, a delayed start with a reason and a note, stored as a weather event and drawn.
  async weather(browser, base) {
    const d = await open(browser, base + '?demo');
    await d.page.locator('#calendar .cp-acts button', { hasText: 'Weather call' }).click();
    await d.page.waitForSelector(SHEET + ' #wx-date', { timeout: 4000 });
    check(await count(d.page, '#hq-wx-dlg:not([hidden])') === 0, 'not the legacy dialog');
    check(await count(d.page, SHEET + ' .ce-chips [role="radio"]') === 6 && await count(d.page, SHEET + ' .ce-chips [aria-checked="true"]') === 1, 'six reasons, one picked');
    await d.page.fill('#wx-date', d.day);
    await d.page.locator(SHEET + ' [data-rh-toggle="wx-scope"] button', { hasText: 'Delayed start' }).click();
    await d.page.waitForSelector('#wx-start', { timeout: 3000 });
    await d.page.fill('#wx-start', '10:30');
    await d.page.click(SHEET + ' .ce-chip[data-r="cold"]');
    await d.page.fill('#wx-note', 'Icy until mid-morning');
    await shot(d.page, 'weather-sheet');
    await d.page.click(SHEET + ' [data-wx-save]');
    await d.page.waitForFunction(() => !document.querySelector('.ce-layer'), null, { timeout: 5000 });
    await d.page.waitForFunction(k => (window.hqCal.data().events || []).some(e => e.type === 'weather' && e.date === k), d.day, { timeout: 5000 }).catch(() => {});
    const wx = await d.page.evaluate(k => (window.hqCal.data().events || []).find(e => e.type === 'weather' && e.date === k), d.day);
    check(wx && wx.scope === 'delay' && wx.startTime === '10:30' && wx.reason === 'cold' && wx.note === 'Icy until mid-morning' && /Delayed start \(10:30 AM\)/.test(wx.title), 'stored: ' + JSON.stringify(wx));
    check(await count(d.page, '.hq-notice') >= 1, 'a done line shows');
    // A second call on the same day is refused in the sheet. (The done line can sit over the footer; clear it first.)
    await d.page.evaluate(() => document.querySelectorAll('.hq-notice').forEach(n => n.remove()));
    await d.page.evaluate(() => window.callWeatherDay());
    await d.page.waitForSelector(SHEET + ' #wx-date', { timeout: 4000 });
    await d.page.fill('#wx-date', d.day);
    await d.page.click(SHEET + ' [data-wx-save]');
    check(/already has a weather call/.test(await text(d.page, SHEET + ' .rc-err')), 'one call a day');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // A phone gets the sheets from the bottom; the floating Event button opens the React sheet too.
  async phone_sheet(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, touch: true });
    await d.page.evaluate(() => window.addCompanyEvent({ date: undefined }));
    await d.page.waitForSelector('.ce-layer.is-phone .rc-sheet #ce-title', { timeout: 4000 });
    await d.page.waitForTimeout(500);
    const box = await d.page.locator('.ce-layer .rc-sheet').boundingBox();
    check(box && Math.abs(box.y + box.height - 844) < 2 && box.width === 390, 'a bottom sheet: ' + JSON.stringify(box));
    await shot(d.page, 'event-sheet-phone');
    check(await d.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // Reduced motion: the sheet still opens and saves (motion jumps instead of sliding).
  async reduced_motion(browser, base) {
    const d = await open(browser, base + '?demo', { reduce: true });
    await d.page.evaluate(() => window.callWeatherDay());
    await d.page.waitForSelector(SHEET + ' #wx-date', { timeout: 4000 });
    await d.page.waitForTimeout(120);
    const t = await d.page.evaluate(() => getComputedStyle(document.querySelector('.ce-layer .rc-sheet')).transform);
    check(t === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(t), 'no slide left over: ' + t);
    await d.page.click(SHEET + ' .rh-btn.is-ghost');
    await d.page.waitForFunction(() => !document.querySelector('.ce-layer'), null, { timeout: 4000 });
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // A tech cannot call a weather day.
  async tech_weather(browser, base) {
    const d = await open(browser, base + '?demo=tech');
    await d.page.evaluate(() => window.callWeatherDay());
    await d.page.waitForTimeout(400);
    check(await count(d.page, '.ce-layer') === 0, 'no sheet for a tech');
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  },
  // ?cal=old gives the page back to the legacy drawing, and ?cal=new returns it.
  async old_switch(browser, base) {
    const d = await open(browser, base + '?demo&cal=old');
    await d.page.waitForSelector('#calendar .hcw-head', { timeout: 6000 });
    check(await count(d.page, '#calendar .cp') === 0, 'React stayed out');
    // The old page keeps the old dialogs.
    await d.page.evaluate(() => window.addCompanyEvent());
    await d.page.waitForSelector('#hq-event-dlg:not([hidden]) #hq-ev-title', { timeout: 4000 });
    check(await count(d.page, '.ce-layer') === 0 && !(await d.page.evaluate(() => !!window.addCompanyEventLegacy)), 'legacy form, no React sheet');
    await d.page.goto(base + '?demo&cal=new'); await d.page.waitForFunction(() => window.hqShell && window.hqShell.cal, null, { timeout: 15000 });
    await d.page.evaluate(() => window.goTo('calendar'));
    await d.page.waitForSelector('#calendar .cp', { timeout: 8000 });
    check(!d.errors.length, d.errors.join(' | ')); await d.close();
  }
};

(async () => {
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of Object.keys(CASES)) {
    if (want.length && !want.includes(name)) continue;
    try { await CASES[name](browser, base); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
