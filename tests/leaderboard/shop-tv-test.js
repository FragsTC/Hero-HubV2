// Cheers (hearts), the managers' Shop TV settings and the shout-out-to-TV switch (js/shop-tv.js, js/shoutout.js,
// js/page-leaderboard.js, js/ui.js). The database is faked: every RPC is stubbed here, so nothing reaches Supabase
// (and the live hub_tv_new_code is never called).
// Run from the repo root: BASE=http://127.0.0.1:8803/ node tests/leaderboard/shop-tv-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const VP = {
  phone: { width: 390, height: 844 }, duo: { width: 453, height: 667 }, duoOpen: { width: 1000, height: 703 },
  ipad: { width: 820, height: 1180 }, desktop: { width: 1440, height: 1000 }
};
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: 'u2', display_name: 'Dylan Harris', role: 'field', active: true, email: 'dylan@hero-hub.test' },
  { user_id: 'u3', display_name: 'Ryan Sheridan', role: 'manager', active: true, email: 'ryan@hero-hub.test' },
  { user_id: 'u4', display_name: 'Daniel <b>James</b>', role: 'field', active: true, email: 'daniel@hero-hub.test' },
  { user_id: 'u9', display_name: 'Field Fred', role: 'field', active: true, email: 'fred@hero-hub.test' }
];
const CODE = 'TESTcode0123456789abcdEF';
// The TV link is built from the site Hero HQ is open on (a preview gives a preview link), not a fixed domain.
const LINK = new URL(process.env.BASE || 'http://127.0.0.1:8791/').origin + '/tv.html#' + CODE;

// Signed in as uid/name/role. Ledger rows (one approved upsell mirror for Dylan, a win for Field Fred, a win for Daniel
// whose name needs escaping), cheers kept in the page and toggled by the stubbed hub_cheer_toggle.
async function setup(browser, { role = 'field', uid = 'u9', name = 'Field Fred', viewport = VP.desktop, theme = null, status = { mode: 'w', has_code: false }, cheers = [] } = {}) {
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: STAFF, tables: {}, rpc: {
    hub_tv_status: { data: status }, hub_tv_new_code: { data: CODE }, hub_tv_set_mode: { data: null }, hub_tv_command: { data: null }, hub_points: { data: [] }
  } } });
  await s.page.evaluate(({ uid, name, role, cheers }) => {
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    const ledger = [
      { id: 'upsell-up-1', staff_id: 'u2', employee: 'Dylan Harris', category: 'upsells', value: 1, date: day, ts: now - 120000, source: 'upsell', upsell_id: 'up-1', createdBy: 'Ryan Sheridan' },
      { id: 'w-2', staff_id: 'u9', employee: 'Field Fred', category: 'star5', value: 1, date: day, ts: now - 240000, note: 'Paid $400', createdBy: 'Ryan Sheridan' },
      { id: 'w-3', staff_id: 'u4', employee: 'Daniel <b>James</b>', category: 'asked', value: 1, date: day, ts: now - 360000, createdBy: 'Ryan Sheridan' }
    ];
    window.__cheers = cheers.slice();
    window.__puts = [];
    const tables = () => ({ hub_leaderboard: ledger, hub_cheers: window.__cheers.map((c, i) => Object.assign({ id: 'c' + i }, c)) });
    HubDB.getMap = async (t) => { const m = {}; (tables()[t] || []).forEach(r => { m[r.id] = JSON.parse(JSON.stringify(r)); }); return m; };
    HubDB.list = async (t) => Object.values(await HubDB.getMap(t));
    HubDB.put = async (t, id, d) => { window.__puts.push({ t, id, d }); return d; };
    const rpc = HubDB.client.rpc;
    HubDB.client.rpc = async (fn, args) => {
      if (fn !== 'hub_cheer_toggle') return rpc(fn, args);
      window.__bdCalls.push({ kind: 'rpc', name: fn, args: JSON.parse(JSON.stringify(args)) });
      const me = window.authUser.uid, k = window.__cheers.findIndex(c => c.staff_id === me && c.target === args.p_target);
      if (k >= 0) { window.__cheers.splice(k, 1); return { data: false, error: null }; }
      window.__cheers.push({ staff_id: me, target: args.p_target, ts: Date.now() });
      return { data: true, error: null };
    };
    hh50PersistUser({ uid, username: name, email: uid + '@hero-hub.test', role });
  }, { uid, name, role, cheers });
  return s;
}
const rpcs = (p, name) => p.evaluate((n) => window.__bdCalls.filter(c => c.kind === 'rpc' && c.name === n).map(c => c.args), name);
const heart = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map(b => ({ t: b.getAttribute('data-hq-cheer'), n: b.getAttribute('data-n'), on: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label') })), sel);
async function openLb(s) { await s.page.evaluate(() => goTo('leaderboard')); await s.page.waitForSelector('#leaderboard [data-hq-cheer]', { timeout: 8000 }).catch(() => {}); await wait(s.page, 600); }
async function openSettings(s) { await s.page.evaluate(() => goTo('settings')); await wait(s.page, 1200); }
// The app scrolls inside its own container, so grow the viewport to the page's height for a full shot.
async function shot(p, file, full = true) {
  const vp = p.viewportSize();
  if (full) {
    const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, ...[...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.scrollHeight + e.getBoundingClientRect().top)));
    await p.setViewportSize({ width: vp.width, height: Math.min(6000, Math.max(vp.height, Math.ceil(h) + 40)) }); await wait(p, 300);
  }
  await p.screenshot({ path: path.join(SHOTS, file) });
  if (full) await p.setViewportSize(vp);
}
const noErr = (s, w) => check(!s.errors.length, (w || '') + ' errors ' + s.errors.join(' | '));

const CASES = {
  async cheer_toggle(browser) {
    for (const vp of ['desktop', 'phone']) {
      const s = await setup(browser, { viewport: VP[vp] });
      const p = s.page;
      await openLb(s);
      const sel = '#leaderboard [data-hq-cheer]:not([hidden])';
      let h = (await heart(p, sel)).filter(x => x.t);
      const vis = await p.evaluate((sel) => [...document.querySelectorAll(sel)].filter(b => b.getClientRects().length).map(b => b.getAttribute('data-hq-cheer')), sel);
      check(vis.indexOf('upsell:up-1') >= 0, vp + ': no visible heart on the upsell ' + JSON.stringify(vis));
      check(!h.some(x => x.t === 'win:w-2'), vp + ': heart on my own entry ' + JSON.stringify(h));
      check(h.some(x => x.t === 'win:w-3'), vp + ': no heart on Daniel\'s win');
      const up = () => p.evaluate(() => { const b = [...document.querySelectorAll('#leaderboard [data-hq-cheer="upsell:up-1"]')].find(x => x.getClientRects().length); return { n: b.getAttribute('data-n'), on: b.getAttribute('aria-pressed') }; });
      check((await up()).n === '0' && (await up()).on === 'false', vp + ': start ' + JSON.stringify(await up()));
      const tap = () => p.evaluate(() => [...document.querySelectorAll('#leaderboard [data-hq-cheer="upsell:up-1"]')].find(x => x.getClientRects().length).click());
      await tap(); await wait(p, 500);
      check((await up()).n === '1' && (await up()).on === 'true', vp + ': after one tap ' + JSON.stringify(await up()));
      await tap(); await wait(p, 500);
      check((await up()).n === '0' && (await up()).on === 'false', vp + ': after two taps ' + JSON.stringify(await up()));
      const calls = await rpcs(p, 'hub_cheer_toggle');
      check(calls.length === 2 && calls.every(c => c.p_target === 'upsell:up-1'), vp + ': rpc ' + JSON.stringify(calls));
      // Names are escaped; the ledger note (which has a price) is never shown.
      const txt = await p.evaluate(() => { const c = document.querySelector('#leaderboard .hq-cheers'); return c ? { html: c.innerHTML, text: c.innerText } : null; });
      check(txt && !/<b>James<\/b>/.test(txt.html) && /Daniel <b>James<\/b>/.test(txt.text), vp + ': escaping ' + (txt && txt.text));
      check(!/\$/.test(txt.text), vp + ': money in the card');
      check(typeof (await p.evaluate(() => typeof window.hqCheer)) === 'string' && await p.evaluate(() => typeof window.hqCheer === 'function'), 'hqCheer missing');
      if (vp === 'phone') check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone: horizontal scroll');
      noErr(s, vp); await s.close();
    }
  },
  async cheer_counts_and_names(browser) {
    // Two crew members already cheered Dylan's upsell, one of them me.
    const s = await setup(browser, { cheers: [{ staff_id: 'u3', target: 'upsell:up-1', ts: 1 }, { staff_id: 'u9', target: 'upsell:up-1', ts: 2 }] });
    const p = s.page;
    await openLb(s);
    const h = (await heart(p, '#leaderboard [data-hq-cheer="upsell:up-1"]'))[0];
    check(h && h.n === '2' && h.on === 'true', 'counts ' + JSON.stringify(h));
    const who = await p.evaluate(() => { const b = document.querySelector('#leaderboard [data-hq-cheer="upsell:up-1"]'); return (b.getAttribute('title') || '') + ' | ' + (b.closest('li') || b).innerText; });
    check(/Ryan Sheridan/.test(who) && /You/.test(who), 'who cheered ' + who);
    const r = await p.evaluate(() => window.hqCheer('upsell:up-1'));
    check(r === false, 'hqCheer result ' + r);
    noErr(s); await s.close();
  },
  // Someone else cheers while the Leaderboard is open: the realtime change on hub_cheers updates the heart's count
  // without a redraw or a tap (hub_cheers is in the realtime publication and in hub-db.js LIVE_TABLES).
  async cheers_live(browser) {
    const s = await setup(browser);
    const p = s.page;
    await openLb(s);
    check(await p.evaluate(() => HubDB.isLive ? HubDB.isLive('hub_cheers') : null) !== false, 'hub_cheers not in LIVE_TABLES');
    const subs = await p.evaluate(() => (window.__bdSubs.hub_cheers || []).length);
    check(subs > 0, 'nobody follows hub_cheers');
    const n0 = (await heart(p, '#leaderboard [data-hq-cheer="upsell:up-1"]'))[0];
    check(n0 && n0.n === '0', 'start ' + JSON.stringify(n0));
    await p.evaluate(() => { window.__cheers.push({ staff_id: 'u3', target: 'upsell:up-1', ts: Date.now() }); (window.__bdSubs.hub_cheers || []).forEach(f => f({ table: 'hub_cheers' })); });
    let h = null;
    for (let i = 0; i < 20; i++) { await wait(p, 150); h = (await heart(p, '#leaderboard [data-hq-cheer="upsell:up-1"]'))[0]; if (h.n === '1') break; }
    check(h.n === '1' && h.on === 'false', 'live count ' + JSON.stringify(h));
    const who = await p.evaluate(() => document.querySelector('#leaderboard [data-hq-cheer-who="upsell:up-1"]').textContent);
    check(/Ryan Sheridan cheered/.test(who), 'live who ' + who);
    check(!(await rpcs(p, 'hub_cheer_toggle')).length, 'no tap was made');
    noErr(s); await s.close();
  },
  // Initials are letters only: a name with markup or punctuation never puts "<" or "(" in an avatar.
  async initials_letters_only(browser) {
    const s = await setup(browser);
    const p = s.page;
    await openLb(s);
    const av = await p.evaluate(() => [...document.querySelectorAll('#leaderboard .hq-cheers-av')].map(e => e.textContent));
    check(av.length >= 2, 'avatars ' + JSON.stringify(av));
    check(av.every(t => /^[A-Z]{1,2}$/.test(t) || t === '?'), 'initials ' + JSON.stringify(av));
    check(av.includes('DB') || av.includes('DJ'), 'Daniel\'s initials ' + JSON.stringify(av));
    noErr(s); await s.close();
  },
  // Rotating an iPad or opening a Duo crosses the 1023 px breakpoint while a manager is typing a shout-out: the
  // half-typed text, the chosen teammate and the counter stay; only the section header changes.
  async shout_survives_resize(browser) {
    const s = await setup(browser, { role: 'admin', uid: 'u1', name: 'Tim Cook', viewport: VP.desktop });
    const p = s.page;
    await openSettings(s);
    await p.waitForSelector('#stv-shout-text', { timeout: 5000 });
    await p.selectOption('#stv-shout-to', 'u2');
    await p.fill('#stv-shout-text', 'Half typed shout');
    const state = () => p.evaluate(() => ({ text: (document.querySelector('#stv-shout-text') || {}).value, to: (document.querySelector('#stv-shout-to') || {}).value,
      n: (document.querySelector('#stv-shout-n') || {}).textContent, sub: !!document.querySelector('#st-shoptv .st-sec-h div p') }));
    const before = await state();
    check(before.sub, 'desktop header subtitle missing ' + JSON.stringify(before));
    for (const vp of [VP.ipad, VP.desktop, VP.phone]) {
      await p.setViewportSize(vp); await wait(p, 700);
      const st = await state();
      check(st.text === 'Half typed shout' && st.to === 'u2' && st.n === '16/120', vp.width + ': lost the draft ' + JSON.stringify(st));
    }
    noErr(s); await s.close();
  },
  async feed_heart(browser) {
    const s = await setup(browser, { viewport: VP.desktop });
    const p = s.page;
    // Home's Activity card; a realtime change on hub_leaderboard redraws it with the ledger rows above.
    await p.evaluate(() => { goTo('home'); (window.__bdSubs.hub_leaderboard || []).forEach(f => f({})); });
    await p.waitForSelector('#m-feed-box [data-hq-cheer]', { timeout: 10000 }).catch(() => {});
    const h = await heart(p, '#m-feed-box [data-hq-cheer]');
    check(h.some(x => x.t === 'upsell:up-1') && h.some(x => x.t === 'win:w-3'), 'feed hearts ' + JSON.stringify(h));
    check(!h.some(x => x.t === 'win:w-2'), 'feed heart on my own win');
    // (The Activity card is a Home widget people can turn off, and it starts off, so tap it from script.)
    await p.evaluate(() => document.querySelector('#m-feed-box [data-hq-cheer="win:w-3"]').click()); await wait(p, 400);
    const after = (await heart(p, '#m-feed-box [data-hq-cheer="win:w-3"]'))[0];
    check(after.n === '1' && after.on === 'true', 'feed tap ' + JSON.stringify(after));
    check((await rpcs(p, 'hub_cheer_toggle')).map(c => c.p_target).join() === 'win:w-3', 'feed rpc');
    noErr(s); await s.close();
  },
  async tv_settings_manager_only(browser) {
    // A field tech: no Shop TV section, and the status RPC is never asked.
    for (const vp of ['desktop', 'phone']) {
      const s = await setup(browser, { viewport: VP[vp] });
      await openSettings(s);
      check(await s.page.evaluate(() => !!document.querySelector('#settings.active')), vp + ': settings not open');
      check(!(await s.page.$('#st-shoptv')), vp + ': field user sees Shop TV');
      check(!(await rpcs(s.page, 'hub_tv_status')).length, vp + ': field user asked hub_tv_status');
      noErr(s, vp); await s.close();
    }
    for (const vp of ['desktop', 'phone']) {
      const s = await setup(browser, { role: 'manager', uid: 'u3', name: 'Ryan Sheridan', viewport: VP[vp] });
      const p = s.page;
      await openSettings(s);
      const sec = await p.$('#st-shoptv');
      check(sec && await sec.isVisible(), vp + ': manager has no Shop TV section');
      const txt = await sec.innerText();
      check(/Shop TV/.test(txt), vp + ': title ' + txt);
      check(/No TV link yet\. Make one to set up the shop TV\./.test(txt), vp + ': empty state ' + txt);
      check((await rpcs(p, 'hub_tv_status')).length >= 1, vp + ': status not read');
      // Week | Month
      const seg = await p.$$eval('#st-shoptv [data-stv-mode]', bs => bs.map(b => [b.textContent.trim(), b.getAttribute('aria-checked')]));
      check(JSON.stringify(seg) === JSON.stringify([['Week', 'true'], ['Month', 'false']]), vp + ': mode switch ' + JSON.stringify(seg));
      await p.click('#st-shoptv [data-stv-mode="m"]'); await wait(p, 400);
      check(JSON.stringify(await rpcs(p, 'hub_tv_set_mode')) === JSON.stringify([{ p_mode: 'm' }]), vp + ': set mode ' + JSON.stringify(await rpcs(p, 'hub_tv_set_mode')));
      check((await p.$eval('#st-shoptv [data-stv-mode="m"]', b => b.getAttribute('aria-checked'))) === 'true', vp + ': month not picked');
      // Start huddle
      await p.click('#st-shoptv [data-stv-huddle]'); await wait(p, 400);
      const hud = await rpcs(p, 'hub_tv_command');
      check(hud.length === 1 && hud[0].p_kind === 'huddle' && !hud[0].p_staff_id && !hud[0].p_text, vp + ': huddle ' + JSON.stringify(hud));
      // Send a shout-out: a person and up to 120 characters, with the no-prices hint.
      const f = await p.evaluate(() => { const t = document.querySelector('#stv-shout-text'); return { max: t && t.maxLength, hint: (document.querySelector('#st-shoptv').innerText.match(/No prices or customer names — this shows on the TV\./) || [])[0], people: [...document.querySelectorAll('#stv-shout-to option')].map(o => [o.value, o.textContent]) }; });
      check(f.max === 120 && f.hint, vp + ': shout field ' + JSON.stringify(f));
      check(f.people.some(x => x[0] === 'u2' && x[1] === 'Dylan Harris') && f.people.some(x => x[1] === 'Daniel <b>James</b>'), vp + ': people ' + JSON.stringify(f.people));
      await p.click('#st-shoptv [data-stv-shout]'); await wait(p, 300);
      check((await rpcs(p, 'hub_tv_command')).length === 1, vp + ': sent an empty shout');
      await p.selectOption('#stv-shout-to', 'u2');
      await p.fill('#stv-shout-text', 'Led the crew on a three-story job and left it spotless');
      await p.click('#st-shoptv [data-stv-shout]'); await wait(p, 400);
      const sh = (await rpcs(p, 'hub_tv_command'))[1];
      check(sh && sh.p_kind === 'shout' && sh.p_staff_id === 'u2' && sh.p_text === 'Led the crew on a three-story job and left it spotless', vp + ': shout ' + JSON.stringify(sh));
      // Make a new code: asks first; Cancel makes nothing.
      await p.click('#st-shoptv [data-stv-code]'); await wait(p, 300);
      const dlg = await p.evaluate(() => { const d = document.querySelector('.hq-dlg'); return d ? d.innerText : ''; });
      check(/The TV will stop showing the board until you open the new link on it\./.test(dlg), vp + ': confirm ' + dlg);
      await p.click('.hq-dlg .hq-dlg-no'); await wait(p, 300);
      check(!(await rpcs(p, 'hub_tv_new_code')).length, vp + ': made a code after Cancel');
      await p.click('#st-shoptv [data-stv-code]'); await wait(p, 300);
      await p.click('.hq-dlg .hq-dlg-ok'); await wait(p, 900);
      check((await rpcs(p, 'hub_tv_new_code')).length === 1, vp + ': no code made');
      const got = await p.evaluate(() => { const c = document.querySelector('#st-shoptv .stv-link'); return c ? { text: c.innerText, qr: !!c.querySelector('.stv-qr svg, .stv-qr img, .stv-qr canvas'), copy: [...c.querySelectorAll('[data-copy]')].map(b => [b.textContent.trim(), b.getAttribute('data-copy')]) } : null; });
      check(got && got.text.indexOf(LINK) >= 0, vp + ': link ' + JSON.stringify(got));
      check(got.qr, vp + ': no QR');
      check(got.copy.length === 1 && got.copy[0][0] === 'Copy' && got.copy[0][1] === LINK, vp + ': copy ' + JSON.stringify(got.copy));
      // Shown once: not kept anywhere on the client.
      const kept = await p.evaluate((code) => { let s = ''; try { for (let i = 0; i < localStorage.length; i++) s += localStorage.key(i) + localStorage.getItem(localStorage.key(i)); for (let i = 0; i < sessionStorage.length; i++) s += sessionStorage.key(i) + sessionStorage.getItem(sessionStorage.key(i)); } catch (e) {} return s.indexOf(code) >= 0 || document.cookie.indexOf(code) >= 0; }, CODE);
      check(!kept, vp + ': code stored on the client');
      if (vp === 'phone') check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone: horizontal scroll');
      // Leaving Settings forgets it.
      await p.evaluate(() => goTo('leaderboard')); await wait(p, 400); await openSettings(s);
      check(!(await p.evaluate((code) => document.body.innerHTML.indexOf(code) >= 0, CODE)), vp + ': code still on the page after leaving');
      noErr(s, vp); await s.close();
    }
  },
  async tv_has_code(browser) {
    const s = await setup(browser, { role: 'admin', uid: 'u1', name: 'Tim Cook', status: { mode: 'm', has_code: true } });
    const p = s.page;
    await openSettings(s);
    const txt = await p.$eval('#st-shoptv', e => e.innerText);
    check(!/No TV link yet/.test(txt) && /TV link is set/.test(txt), 'has code text ' + txt);
    check((await p.$eval('#st-shoptv [data-stv-mode="m"]', b => b.getAttribute('aria-checked'))) === 'true', 'month from status');
    noErr(s); await s.close();
  },
  async shoutout_to_tv(browser) {
    // Field: no switch.
    {
      const s = await setup(browser, {});
      await s.page.evaluate(() => window.hhShoutOpen()); await wait(s.page, 500);
      check(await s.page.$('#hq-shout:not([hidden])'), 'field: sheet not open');
      check(!(await s.page.$('#hq-shout-tv')), 'field: has the TV switch');
      noErr(s, 'field'); await s.close();
    }
    for (const on of [false, true]) {
      const s = await setup(browser, { role: 'manager', uid: 'u3', name: 'Ryan Sheridan' });
      const p = s.page;
      await p.evaluate(() => window.hhShoutOpen()); await wait(p, 500);
      const sw = await p.$('#hq-shout-tv');
      check(sw, 'manager: no TV switch');
      const lab = await p.evaluate(() => { const d = document.querySelector('#hq-shout'); return d.innerText; });
      check(/Show on the shop TV/.test(lab), 'switch label ' + lab);
      check((await sw.getAttribute('role')) === 'switch' && (await sw.getAttribute('aria-checked')) === 'false', 'switch starts off');
      if (on) {
        await sw.click(); await wait(p, 200);
        check((await sw.getAttribute('aria-checked')) === 'true', 'switch did not turn on');
        const t = await p.evaluate(() => ({ max: document.querySelector('#hq-shout-why').maxLength, hint: /No prices or customer names — this shows on the TV\./.test(document.querySelector('#hq-shout').innerText) }));
        check(t.max === 120 && t.hint, 'TV limits ' + JSON.stringify(t));
      }
      await p.selectOption('#hq-shout-to', 'u2');
      await p.fill('#hq-shout-why', 'Stayed late to finish the job');
      await p.click('.hq-shout-send'); await wait(p, 600);
      const puts = await p.evaluate(() => window.__puts.filter(x => x.t === 'hub_recognition'));
      check(puts.length === 1 && puts[0].d.to_id === 'u2', 'saved ' + JSON.stringify(puts));
      const cmd = await rpcs(p, 'hub_tv_command');
      if (on) check(cmd.length === 1 && cmd[0].p_kind === 'shout' && cmd[0].p_staff_id === 'u2' && cmd[0].p_text === 'Stayed late to finish the job', 'tv shout ' + JSON.stringify(cmd));
      else check(!cmd.length, 'sent to TV with the switch off ' + JSON.stringify(cmd));
      noErr(s, 'manager ' + on); await s.close();
    }
  },
  async shots(browser) {
    const list = [['phone-390', VP.phone], ['duo-453x667', VP.duo], ['duo-1000x703', VP.duoOpen], ['ipad-820', VP.ipad], ['desktop-1440', VP.desktop], ['phone-390-dark', VP.phone, 'dark'], ['desktop-1440-dark', VP.desktop, 'dark']];
    for (const [name, vp, theme] of list) {
      const s = await setup(browser, { role: 'manager', uid: 'u3', name: 'Ryan Sheridan', viewport: vp, theme, cheers: [{ staff_id: 'u1', target: 'upsell:up-1', ts: 1 }] });
      const p = s.page;
      await openSettings(s);
      check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': settings horizontal scroll');
      await shot(p, 'task6-settings-' + name + '.png');
      await p.click('#st-shoptv [data-stv-code]'); await wait(p, 300); await p.click('.hq-dlg .hq-dlg-ok'); await wait(p, 900);
      await p.evaluate(() => { const e = document.querySelector('#st-shoptv .stv-link'); if (e) e.scrollIntoView({ block: 'center' }); });
      await wait(p, 300);
      await shot(p, 'task6-code-' + name + '.png', false);
      await p.evaluate(() => document.querySelectorAll('.m3-snack').forEach(n => n.remove()));
      await openLb(s);
      await p.evaluate(() => { const e = [...document.querySelectorAll('#leaderboard .hq-cheers')].find(x => x.getClientRects().length); if (e) e.scrollIntoView({ block: 'center' }); });
      await wait(p, 300);
      check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': leaderboard horizontal scroll');
      await shot(p, 'task6-lb-' + name + '.png', false);
      await p.evaluate(() => window.hhShoutOpen()); await wait(p, 500);
      await p.click('#hq-shout-tv'); await wait(p, 200);
      await shot(p, 'task6-shout-' + name + '.png', false);
      noErr(s, name); await s.close();
    }
  }
};

(async () => {
  const want = (process.argv[2] || 'all').split(',');
  const browser = await chromium.launch();
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (want[0] !== 'all' && want.indexOf(name) < 0) continue;
    try { await fn(browser); console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
