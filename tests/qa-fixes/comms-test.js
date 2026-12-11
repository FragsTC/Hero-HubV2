// QA fixes, comms group (chat, notifications, weather fetch, weather-day notification) in demo mode.
// Run: PORT=8941 node tests/qa-fixes/comms-test.js [case,...]
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8941);
const PHONE = { width: 390, height: 844 }, DUOF = { width: 453, height: 667 }, IPAD = { width: 820, height: 1180 }, DESK = { width: 1440, height: 900 };
const wait = (p, ms) => p.waitForTimeout(ms);

// Weather services answered locally, so no test leaves the machine. mode: 'ok' | 'busy' (every source 429s).
async function stubWeather(page, mode, hits) {
  const ok = { current: { time: new Date().toISOString(), temperature_2m: 52, relative_humidity_2m: 80, weather_code: 3, cloud_cover: 90, wind_speed_10m: 8 },
    hourly: { time: [], temperature_2m: [], weather_code: [], precipitation_probability: [], wind_gusts_10m: [] }, daily: { time: [], temperature_2m_max: [], temperature_2m_min: [], weather_code: [], wind_speed_10m_max: [], wind_gusts_10m_max: [] } };
  await page.route(/api\.open-meteo\.com|api\.weather\.gov|api\.bigdatacloud\.net/, (r) => {
    const u = r.request().url(); hits.push(u);
    if (mode === 'ok' && /open-meteo/.test(u)) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(ok) });
    return r.fulfill({ status: 429, body: 'Too Many Requests' });
  });
}
async function demo(browser, base, o = {}) {
  const page = await browser.newPage({ viewport: o.viewport || DESK });
  const hits = [];
  await stubWeather(page, o.weather || 'ok', hits);
  const d = await openDemo(browser, { base, path: o.path || '/?demo', context: { newPage: async () => page }, wait: o.wait || 2000 });
  d.hits = hits;
  return d;
}
async function clean(d, what) {
  check(!d.errors.length, what + ': errors ' + d.errors.join(' | '));
  check(!supabaseHits(d.requests).length, what + ': supabase contacted');
}
const incoming = (page, channel, text) => page.evaluate(([c, t]) => {
  const s = HQDemo.store.hub_staff.find(x => x.user_id !== HQDemo.me.user_id);
  const row = { id: 'qa-' + Math.random().toString(36).slice(2), channel: c, sender: s.display_name, sender_id: s.user_id, text: t, attachments: [], created_at: new Date().toISOString() };
  HQDemo.store.hub_messages.push(row); HQDemo.emit('hub_messages', 'INSERT', row);
}, [channel, text]);
const chatState = (page) => page.evaluate(() => {
  const row = document.querySelector('.m-chat-row[data-ch="general"]');
  return { reading: document.getElementById('teamchat').classList.contains('m-chat-reading'), cur: window.tcCurrentChannel,
    pill: row && row.querySelector('.m-chat-pill') ? row.querySelector('.m-chat-pill').textContent : null, visible: window.tcConvKey ? true : false };
});

const CASES = {
  // Fail 1: a new message in the current channel (General) while only the list is on screen counts as unread.
  async chat_unread_list_only(browser, base) {
    for (const vp of [PHONE, DUOF, IPAD]) {
      const d = await demo(browser, base, { viewport: vp });
      await d.page.evaluate(() => window.goTo('teamchat')); await wait(d.page, 1500);
      const s0 = await chatState(d.page);
      check(!s0.reading && s0.cur === 'general', vp.width + ': not on the list with General current ' + JSON.stringify(s0));
      await incoming(d.page, 'general', 'QA list-only message'); await wait(d.page, 1200);
      const s1 = await chatState(d.page);
      check(s1.pill === '1', vp.width + ': General shows no unread pill: ' + JSON.stringify(s1));
      // Opening General reads it.
      await d.page.click('.m-chat-row[data-ch="general"]'); await wait(d.page, 800);
      await d.page.click('.m-chat-back'); await wait(d.page, 800);
      const s2 = await chatState(d.page);
      check(!s2.pill, vp.width + ': General still unread after opening it ' + JSON.stringify(s2));
      // While reading General, an arriving message is read at once.
      await d.page.click('.m-chat-row[data-ch="general"]'); await wait(d.page, 800);
      await incoming(d.page, 'general', 'QA while reading'); await wait(d.page, 1200);
      await d.page.click('.m-chat-back'); await wait(d.page, 800);
      const s3 = await chatState(d.page);
      check(!s3.pill, vp.width + ': message read while the conversation was open still counts ' + JSON.stringify(s3));
      await clean(d, 'chat_unread_list_only ' + vp.width); await d.close();
    }
  },

  // Fail 2: removing your own reaction works (and the store drops the row).
  async reaction_remove(browser, base) {
    const d = await demo(browser, base);
    const p = d.page;
    await p.evaluate(() => window.goTo('teamchat')); await wait(p, 1200);
    await p.evaluate(() => window._tcSetCh('jobs')); await wait(p, 800);
    await p.fill('#tc-input', 'QA react target'); await p.press('#tc-input', 'Enter'); await wait(p, 800);
    const id = await p.evaluate(() => { const m = (window.tcMessages.jobs || []).slice(-1)[0]; return m && m.id; });
    const count = () => p.evaluate((mid) => HQDemo.store.hub_message_reactions.filter(r => r.message_id === mid && r.user_id === HQDemo.me.user_id).length, id);
    const chip = () => p.evaluate((mid) => ((window.tcMessages.jobs.find(m => m.id === mid) || {}).reactions || {})['👍'] || [], id);
    await p.evaluate((mid) => window._tcReact(mid, '👍'), id);
    const fn = await p.evaluate(() => typeof window._tcReact);
    check(fn === 'function', '_tcReact missing: ' + fn);
    await wait(p, 1200);
    check(await count() === 1, 'reaction not stored: ' + await count());
    check((await chip()).length === 1, 'chip not shown');
    await p.evaluate((mid) => window._tcReact(mid, '👍'), id); await wait(p, 1500);
    check(await count() === 0, 'reaction row not removed: ' + await count());
    check((await chip()).length === 0, 'chip came back after the refetch');
    await clean(d, 'reaction_remove'); await d.close();
  },

  // Fail 3 and 4: chat and board notifications open their conversation / item, from any page, on phone and desktop.
  async notification_routes(browser, base) {
    for (const vp of [PHONE, DESK]) {
      const d = await demo(browser, base, { viewport: vp });
      const p = d.page;
      const rows = await p.evaluate(() => HQDemo.store.hub_notifications.filter(n => n.user_id === HQDemo.me.user_id).map(n => ({ kind: n.kind, url: n.url, title: (HQDemo.store.hub_board_items.find(i => n.url === '#boards?item=' + i.id) || {}).title })));
      for (const kind of ['mention', 'dm', 'group', 'project']) {
        const n = rows.find(r => r.kind === kind);
        check(n && /^#teamchat:[\w-]{1,40}$/.test(n.url), kind + ' url: ' + JSON.stringify(n));
        await p.evaluate(() => window.goTo('home')); await wait(p, 600);
        await p.evaluate((u) => window.hhNotify.go(u), n.url); await wait(p, 1200);
        const st = await p.evaluate(() => ({ active: (document.querySelector('.screen.active') || {}).id, cur: window.tcCurrentChannel, reading: document.getElementById('teamchat').classList.contains('m-chat-reading'),
          paneShown: !!document.querySelector('#teamchat .m-chat-pane') && document.querySelector('#teamchat .m-chat-pane').getClientRects().length > 0 }));
        check(st.active === 'teamchat' && st.cur === n.url.split(':')[1] && st.paneShown, vp.width + ' ' + kind + ': ' + JSON.stringify(st));
      }
      // Board item, tapped from Chat, Upsells and Home.
      const b = rows.find(r => r.kind === 'board_item');
      check(b && /^#boards\?item=/.test(b.url), 'board_item url: ' + JSON.stringify(b));
      for (const from of ['teamchat', 'upsells', 'home']) {
        await p.evaluate((f) => window.goTo(f), from); await wait(p, 900);
        await p.evaluate((u) => window.hhNotify.go(u), b.url); await wait(p, 2500);
        const st = await p.evaluate(() => { const h = document.getElementById('bd-panel-h'); return { active: (document.querySelector('.screen.active') || {}).id, panel: document.body.classList.contains('bd-panel-open'), title: h ? (h.value || h.textContent) : '' }; });
        st.panel = st.panel && st.title === b.title;
        await p.evaluate(() => { const x = document.getElementById('bd-panel-back'); if (x) x.click(); document.body.classList.remove('bd-panel-open'); });
        check(st.active === 'boards' && st.panel, vp.width + ' board item from ' + from + ': ' + JSON.stringify(st).slice(0, 300));
      }
      await clean(d, 'notification_routes ' + vp.width); await d.close();
    }
  },

  // A tech never gets a board notification (the database sends those only to managers); a board link they do follow
  // says why it can't open instead of doing nothing.
  async tech_board_link(browser, base) {
    const d = await demo(browser, base, { path: '/?demo=tech', viewport: PHONE });
    const p = d.page;
    const kinds = await p.evaluate(() => HQDemo.store.hub_notifications.filter(n => n.user_id === HQDemo.me.user_id).map(n => n.kind + ' ' + n.url));
    check(!kinds.some(k => /^board/.test(k)), 'tech has a board notification: ' + kinds.join(', '));
    check(kinds.filter(k => /#teamchat:/.test(k)).length === 4, 'tech chat notifications: ' + kinds.join(', '));
    await p.evaluate(() => window.goTo('teamchat')); await wait(p, 900);
    await p.evaluate(() => window.hhNotify.go('#boards?item=abc')); await wait(p, 700);
    const st = await p.evaluate(() => ({ active: (document.querySelector('.screen.active') || {}).id, snack: document.body.innerText.indexOf('isn’t available for your role') >= 0 }));
    check(st.active === 'teamchat' && st.snack, 'tech board link: ' + JSON.stringify(st));
    await clean(d, 'tech_board_link'); await d.close();
  },

  // Weather: one request per source per load, even when every source answers 429; a success is shared too.
  async weather_one_fetch(browser, base) {
    for (const mode of ['busy', 'ok']) {
      const d = await demo(browser, base, { weather: mode, wait: 9000 });
      const om = d.hits.filter(u => /api\.open-meteo\.com/.test(u)).length, nws = d.hits.filter(u => /api\.weather\.gov/.test(u)).length;
      check(om <= 1, mode + ': open-meteo requests ' + om);
      check(nws <= 1, mode + ': weather.gov requests ' + nws);
      if (mode === 'busy') {
        // More callers after the failure: still nothing new (the sources rest for 2 minutes).
        await d.page.evaluate(async () => { await Promise.all([window.hh541LoadOperationsWeather(false), window.hh541LoadOperationsWeather(false), window.hh541LoadOperationsWeather(true)]); });
        await wait(d.page, 500);
        const om2 = d.hits.filter(u => /api\.open-meteo\.com/.test(u)).length;
        check(om2 === om, 'busy: asked again during the back-off ' + om2);
        const fs = await d.page.evaluate(() => window.hhWeatherFetchState());
        check(fs.fail.om && fs.fail.om.until - Date.now() > 60e3, 'no back-off recorded: ' + JSON.stringify(fs.fail));
      } else {
        check(om === 1, 'ok: expected one open-meteo request, got ' + om);
      }
      await clean(d, 'weather_one_fetch ' + mode); await d.close();
    }
  },

  // The TV pairing screen (tv.html with no key) reuses the code it already holds after a reload instead of asking
  // hub_tv_pair_start for a new one. Every request off this machine is answered here or blocked: nothing reaches
  // the live database.
  async tv_pair_reuse(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const starts = [], other = [];
    await ctx.route(/.*/, (r) => {
      const u = r.request().url();
      if (/^http:\/\/127\.0\.0\.1/.test(u)) return r.continue();
      if (/\/rest\/v1\/rpc\/hub_tv_pair_start$/.test(u)) { starts.push(u); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'AB' + (starts.length + 2) + 'CDE'.slice(0, 3), expires_in: 600 }) }); }
      if (/\/functions\/v1\/tv-board/.test(u)) return r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"not paired"}' });
      other.push(u); return r.abort();
    });
    const page = await ctx.newPage();
    await page.goto(base + 'tv.html'); await wait(page, 1500);
    const c1 = await page.evaluate(() => document.getElementById('pr-code').textContent);
    await page.reload(); await wait(page, 1500);
    const c2 = await page.evaluate(() => document.getElementById('pr-code').textContent);
    await page.reload(); await wait(page, 1500);
    const c3 = await page.evaluate(() => document.getElementById('pr-code').textContent);
    // A stored code with under a minute left is replaced.
    await page.evaluate(() => { const j = JSON.parse(localStorage.getItem('hqTvPair')); j.ends = Date.now() + 30e3; localStorage.setItem('hqTvPair', JSON.stringify(j)); });
    await page.reload(); await wait(page, 1500);
    const c4 = await page.evaluate(() => document.getElementById('pr-code').textContent);
    await ctx.close();
    check(starts.length === 2, 'hub_tv_pair_start called ' + starts.length + ' times (want 2: first load, then the nearly expired code)');
    check(c1 && c1 === c2 && c2 === c3 && c4 && c4 !== c1, 'codes ' + [c1, c2, c3, c4].join(' / '));
    check(!other.length, 'other hosts: ' + other.join(', '));
  },

  // Slow (about 5.5 minutes), so only by name: the TV demo keeps big moments about 30 s apart (overtake and win cards
  // count) and swaps to the month race on its 5-minute clock. Nothing leaves this machine (demo mode makes no requests).
  async tv_demo_pacing(browser, base) {
    const secs = +(process.env.TV_SECS || 330);
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const ext = [], errs = [];
    page.on('request', (r) => { if (!/^http:\/\/127\.0\.0\.1/.test(r.url())) ext.push(r.url()); });
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(base + 'tv.html?demo&full');
    const t0 = Date.now(), starts = [], modes = []; let prev = {};
    while (Date.now() - t0 < secs * 1000) {
      const st = await page.evaluate(() => {
        const vis = (id) => { const e = document.getElementById(id), cs = e && getComputedStyle(e); return !!cs && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && cs.display !== 'none'; };
        const o = { mode: document.getElementById('sg-m').classList.contains('on') ? 'm' : 'w' };
        ['win', 'huddle', 'ovt'].forEach((id) => { o[id] = document.getElementById(id).classList.contains('on'); });
        ['bgo', 'cw', 'sp', 'rv', 'rco', 'ck', 'hl'].forEach((id) => { o[id] = vis(id); });
        return o;
      });
      const at = (Date.now() - t0) / 1000;
      if (prev.mode && st.mode !== prev.mode) modes.push([Math.round(at), st.mode]);
      if (Object.keys(st).some((k) => k !== 'mode' && st[k] && !prev[k]) && (!starts.length || at - starts[starts.length - 1] > 3)) starts.push(at);
      prev = st; await wait(page, 250);
    }
    await page.close();
    const gaps = starts.slice(1).map((x, i) => x - starts[i]), sorted = gaps.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1];
    check(!errs.length && !ext.length, 'errors ' + errs.join(' | ') + ' requests ' + ext.join(', '));
    check(gaps.length >= 6 && sorted[0] >= 20 && med >= 25 && med <= 40, 'moment gaps (s) ' + gaps.map(Math.round).join(', '));
    check(modes.length && modes[0][1] === 'm' && Math.abs(modes[0][0] - 210) < 25, 'week/month swap ' + JSON.stringify(modes));
  },

  // A weather call writes the team's notifications in the demo too (everyone active but the caller).
  async weather_day_notifies(browser, base) {
    const d = await demo(browser, base);
    const r = await d.page.evaluate(async () => {
      const before = HQDemo.store.hub_notifications.length;
      await HubDB.put('hub_calendar_events', 'weather-qa', { type: 'weather', date: '2026-12-14', reason: 'rain', reasonLabel: 'Rain', scope: 'delay', startTime: '10:30', note: 'Wet until mid morning', title: 'x' });
      const rows = HQDemo.store.hub_notifications.slice(before);
      const staff = HQDemo.store.hub_staff.filter(s => s.active !== false && s.user_id !== HQDemo.me.user_id).length;
      const mine = (await HubDB.client.from('hub_notifications').select('id, kind')).data.filter(n => n.kind === 'weather_day').length;
      return { n: rows.length, staff, kinds: [...new Set(rows.map(x => x.kind))], title: rows[0] && rows[0].title, body: rows[0] && rows[0].body, toMe: rows.some(x => x.user_id === HQDemo.me.user_id), mine };
    });
    check(r.n === r.staff && r.n > 0, 'weather notifications: ' + JSON.stringify(r));
    check(r.kinds.join() === 'weather_day' && r.title === 'Delayed start: work starts at 10:30 AM' && /Rain · Wet until mid morning$/.test(r.body), JSON.stringify(r));
    check(!r.toMe && r.mine === 0, 'the caller got their own weather notification: ' + JSON.stringify(r));
    await clean(d, 'weather_day_notifies'); await d.close();
  }
};

(async () => {
  const want = process.argv.slice(2).filter(Boolean);
  const names = want.length ? want : Object.keys(CASES).filter((n) => n !== 'tv_demo_pacing');
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
    catch (e) { failed++; console.log('FAIL ' + n + ': ' + e.message); }
  }
  await browser.close(); srv.stop();
  process.exit(failed ? 1 : 0);
})();
