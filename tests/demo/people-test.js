// Demo mode people seed (guest demo Task 4): leaderboard, points, Hero Club, profiles, announcements, calendar, pressure washer
// hours and the weekly summary. Run: node tests/demo/people-test.js [case,...]   (PORT defaults to 8841)
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('./lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8841);
const BAD = /Couldn.t|Not signed in|Try again/;

// Page id, the main list or grid selector, and an optional step before reading it.
const PAGES = [
  ['leaderboard', '.lb-lr', null, '.hq-cheers li'], // the ranked rows (hub_points) and the Recent Wins list (hub_leaderboard)
  ['points', '.pp-grid > *'],
  // The Hero Club recognition feed (#hh-rec-list) sits in the Hero Club tab set; its posts are read after the tab opens.
  ['heroclub', '.sb-hc-banner', p => p.evaluate(() => window.sbHcTab && window.sbHcTab('rec')), '@#hh-rec-list .sb-hc-post'],
  ['profiles', '.emp-row'],
  ['announcements', '#ann-feed .ann-card'],
  ['calendar', '#calendar .hq-ev, #calendar .hcw-ad'],
  ['pwlog', '#pw-entries tbody tr'],
  ['digest', '#digest-root .dg-tn']
];

const CASES = {};
for (const persona of ['', 'tech']) {
  for (const [id, sel, step, also] of PAGES) {
    if (persona === 'tech' && id === 'digest') continue; // managers only (js/auth.js role pages)
    CASES['page_' + id + (persona ? '_' + persona : '')] = async (browser, base) => {
      const d = await openDemo(browser, { base, path: '/?demo' + (persona ? '=' + persona : ''), wait: 1500 });
      await d.page.evaluate(i => window.goTo(i), id);
      await d.page.waitForTimeout(1500);
      if (step) { await step(d.page); await d.page.waitForTimeout(600); }
      const st = await d.page.evaluate(([i, s]) => ({
        n: document.querySelectorAll('#' + i + ' ' + s[0]).length,
        also: s[1] ? document.querySelectorAll(s[1][0] === '@' ? s[1].slice(1) : '#' + i + ' ' + s[1]).length : 1,
        text: document.getElementById(i).innerText
      }), [id, [sel, also]]);
      await d.close();
      check(!d.errors.length, id + ': errors ' + d.errors.join(' | '));
      check(!supabaseHits(d.requests).length, id + ': contacted Supabase');
      check(st.n > 0, id + ': nothing in ' + sel);
      check(st.also > 0, id + ': nothing in ' + also);
      check(!BAD.test(st.text), id + ': error text on the page: ' + (BAD.exec(st.text) || [])[0]);
    };
  }
}

// Data level: tables filled, shapes the readers use, dated relative to today.
CASES.store_shape = async (browser, base) => {
  const d = await openDemo(browser, { base });
  const s = await d.page.evaluate(() => {
    const st = HQDemo.store, n = t => (st[t] || []).length, now = Date.now();
    const tables = ['hub_leaderboard', 'hub_recognition', 'hub_cheers', 'hub_pw_logs', 'hub_profile_private', 'hub_announcements', 'hub_announcement_receipts', 'hub_calendar_events', 'hub_content'];
    const names = new Set(st.hub_staff.map(x => x.display_name));
    const ids = new Set(st.hub_staff.map(x => x.user_id));
    const lb = st.hub_leaderboard;
    const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - (mon.getDay() + 6) % 7);
    return {
      n: Object.fromEntries(tables.map(t => [t, n(t)])),
      lbThisWeek: lb.some(r => Date.parse(r.created_at) >= mon.getTime()),
      lbBad: lb.filter(r => !ids.has(r.data.staff_id) || !r.data.category || r.data.value !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(r.data.date)).length,
      future: [].concat(lb, st.hub_pw_logs, st.hub_recognition).filter(r => Date.parse(r.created_at) > now + 1000).length,
      oldest: Math.min(...st.hub_pw_logs.map(r => Date.parse(r.created_at))),
      start: st.hub_pw_logs.filter(r => r.data.type === 'Start').length, end: st.hub_pw_logs.filter(r => r.data.type === 'End').length,
      tom: st.hub_recognition.filter(r => r.data.kind === 'tech_of_month').length,
      toNames: st.hub_recognition.every(r => names.has(r.data.to)),
      cheerTargets: st.hub_cheers.every(c => lb.some(w => 'win:' + w.id === c.data.target)),
      priv: st.hub_profile_private.every(p => st.hub_profiles.some(x => x.id === p.id) && p.data.emergencyName),
      annPrio: [...new Set(st.hub_announcements.map(a => a.data.priority))].sort().join(),
      annPinned: st.hub_announcements.some(a => a.data.pinned), annAck: st.hub_announcements.some(a => a.data.requireAck),
      annExpired: st.hub_announcements.some(a => a.data.expiresTs && a.data.expiresTs < now),
      rcpt: st.hub_announcement_receipts.every(r => r.announcement_id && r.user_id && r.user_name && r.read_at),
      calTypes: [...new Set(st.hub_calendar_events.map(e => e.data.type))].sort().join(),
      calToday: st.hub_calendar_events.some(e => e.data.date === HQDemo.ctx.day(0)),
      fleet: (st.hub_content.find(c => c.id === 'truck.fleet') || { data: {} }).data.trucks
    };
  });
  await d.close();
  for (const [t, c] of Object.entries(s.n)) check(c > 0, t + ' is empty');
  check(s.lbThisWeek, 'no leaderboard win this week');
  check(s.lbBad === 0, s.lbBad + ' wins with a wrong shape');
  check(s.future === 0, s.future + ' rows dated in the future');
  check(Date.now() - s.oldest > 20 * 86400e3, 'pressure washer logs do not reach back weeks');
  check(s.start > 100 && s.end > 100, 'too few pw logs: ' + s.start + '/' + s.end);
  check(s.tom >= 1 && s.toNames, 'tech of the month / shout out names');
  check(s.cheerTargets, 'a cheer points at a win that does not exist');
  check(s.priv, 'private profile rows do not match profiles');
  check(/important/.test(s.annPrio) && /urgent/.test(s.annPrio) && /normal/.test(s.annPrio), 'announcement priorities: ' + s.annPrio);
  check(s.annPinned && s.annAck && s.annExpired, 'announcements lack pinned/ack/expired');
  check(s.rcpt, 'receipt shape');
  check(/holiday/.test(s.calTypes) && /weather/.test(s.calTypes) && /meeting/.test(s.calTypes) && /training/.test(s.calTypes), 'calendar types: ' + s.calTypes);
  check(s.calToday, 'nothing on the calendar today');
  check(Array.isArray(s.fleet) && s.fleet.length >= 5, 'truck.fleet missing');
};

// Rpcs: the weekly summary and washer service answer in the shapes digest.js reads; saving changes what is read back.
CASES.rpcs = async (browser, base) => {
  const d = await openDemo(browser, { base });
  const r = await d.page.evaluate(async () => {
    const c = HubDB.client;
    const dg = (await c.rpc('hub_weekly_digest', { p_week_start: window.hqPointRange ? new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10) : '' })).data;
    const st1 = (await c.rpc('hub_pw_service_status', {})).data;
    const due = st1.find(x => x.interval && x.since >= x.interval * 0.85);
    const saved = (await c.rpc('hub_pw_service_save', { p_truck: due.truck, p_log_service: true })).data;
    const after = saved.find(x => x.truck === due.truck);
    const win = HQDemo.store.hub_leaderboard[0].id, tgt = 'win:' + win;
    const on = (await c.rpc('hub_cheer_toggle', { p_target: tgt })).data;
    const off = (await c.rpc('hub_cheer_toggle', { p_target: tgt })).data;
    return { dg: { keys: Object.keys(dg).sort(), trucks: dg.inspections.trucks.length, needed: dg.inspections.needed }, n: st1.length, before: due.since, after: after.since, svcOn: after.has_service, on, off };
  });
  await d.close();
  check(['inspections', 'next_end', 'next_start', 'repairs', 'time_off', 'tools', 'upsells', 'washers'].every(k => r.dg.keys.includes(k)), 'digest keys ' + r.dg.keys);
  check(r.dg.trucks >= 5 && r.dg.needed > 0, 'digest has no trucks');
  check(r.n >= 5, 'washer status rows ' + r.n);
  check(r.before >= 42 && r.after < 1 && r.svcOn, 'log service did not reset the hours: ' + r.before + ' -> ' + r.after);
  check(r.on === true && r.off === false, 'cheer toggle ' + r.on + '/' + r.off);
};

if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
  }
  await browser.close();
  srv.stop();
  process.exit(failed ? 1 : 0);
})();
module.exports = { CASES };
