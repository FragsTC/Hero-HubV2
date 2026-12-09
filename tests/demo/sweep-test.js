// Demo mode (?demo) whole-app sweep (guest demo Task 10). Run: node tests/demo/sweep-test.js [case,...]  (PORT defaults to 8850)
//   sweep            every page each persona can open, at phone, Duo and desktop sizes: no live calls, no page errors,
//                    the banner on every page, no error text, no "Not available in the demo" snack without a user action
//   reload_resets    an announcement added through the page is gone after a reload
//   demo_rules       chat sender filled on insert; the tech persona reads only their own time off and forms
//   normal_unchanged without ?demo there is no HQDemo and createClient is the vendor's
// Screenshots go to tests/demo/shots/sweep-<persona>-<width>-<page>.png.
const { chromium } = require('playwright');
const path = require('path');
const { startServer, ERR_RE } = require('./lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8850);
const SHOTS = path.join(__dirname, 'shots');
const LIVE = /supabase\.co|drone-quote-calculator/i;
const BAD_TEXT = /Couldn.t|Not signed in|Try again/;
const NA = 'Not available in the demo';

// Watches the page for the demo snack from the first script on (a MutationObserver over the whole document).
const WATCH_NA = `(() => {
  window.__naSeen = [];
  const look = recs => { for (const r of recs) for (const n of r.addedNodes) if (/Not available in the demo/.test(n.textContent || '')) window.__naSeen.push(Date.now()); };
  const start = () => new MutationObserver(look).observe(document.documentElement, { subtree: true, childList: true });
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
})();`;

// Opens the demo in its own context so every request from every page and frame is recorded.
async function openCtx(browser, base, query, viewport) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const requests = [], errors = [], na = [];
  ctx.on('request', r => requests.push(r.url()));
  await ctx.addInitScript(WATCH_NA);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    const t = m.text();
    if (ERR_RE.test(t)) errors.push('console: ' + t);
    if (/is not available in the demo/.test(t)) na.push(t);
  });
  page.on('dialog', d => d.accept());
  await page.goto(base.replace(/\/$/, '') + '/' + query);
  await page.waitForTimeout(2500);
  return { ctx, page, requests, errors, na };
}

const RUNS = [
  ['manager', '?demo', { width: 1440, height: 900 }],
  ['manager', '?demo', { width: 390, height: 844 }],
  ['tech', '?demo=tech', { width: 390, height: 844 }],
  ['tech', '?demo=tech', { width: 453, height: 667 }]
];

const CASES = {
  async sweep(browser, base) {
    const problems = [];
    for (const [persona, query, vp] of RUNS) {
      const tag = persona + '-' + vp.width;
      const d = await openCtx(browser, base, query, vp);
      const p = d.page;
      const role = await p.evaluate(() => (window.authUser && authUser.role) || (HQDemo.me && HQDemo.me.role));
      const ids = await p.evaluate(r => (ROLE_TILES[r] || []).slice(), role);
      check(ids.length > 5, tag + ': no tiles for role ' + role);
      // The plain load must not have shown the snack.
      const naLoad = d.na.length + (await p.evaluate(() => window.__naSeen.length));
      if (naLoad) problems.push(tag + ' load: "' + NA + '" shown without a user action: ' + d.na.join(' | '));
      for (const id of ids) {
        const naBefore = d.na.length, seenBefore = await p.evaluate(() => window.__naSeen.length), errBefore = d.errors.length;
        await p.evaluate(i => goTo(i === 'dashboard' ? 'home' : i), id); // the Dashboard tile is the home screen
        await p.waitForTimeout(1200);
        await p.screenshot({ path: path.join(SHOTS, 'sweep-' + tag + '-' + id + '.png') });
        const st = await p.evaluate(() => {
          const b = document.getElementById('hq-demo-banner');
          const r = b && b.getBoundingClientRect();
          const banner = !!b && r.width > 0 && r.height > 0 && getComputedStyle(b).display !== 'none' && getComputedStyle(b).visibility !== 'hidden';
          const scr = document.querySelector('.screen.active');
          return { banner, screen: scr ? scr.id : null, text: scr ? scr.innerText : '', seen: window.__naSeen.length };
        });
        const where = tag + ' ' + id;
        if (!st.screen) problems.push(where + ': no page open');
        else if (st.text.replace(/\s+/g, '').length < 80) problems.push(where + ': page is nearly empty (' + st.text.trim().slice(0, 60) + ')');
        if (!st.banner) problems.push(where + ': banner not visible');
        const bad = BAD_TEXT.exec(st.text);
        if (bad) { const i = st.text.indexOf(bad[0]); problems.push(where + ': error text "' + st.text.slice(Math.max(0, i - 40), i + 60).replace(/\s+/g, ' ') + '"'); }
        if (d.na.length > naBefore || st.seen > seenBefore) problems.push(where + ': "' + NA + '" on a plain page load: ' + d.na.slice(naBefore).join(' | '));
        if (d.errors.length > errBefore) problems.push(where + ': ' + d.errors.slice(errBefore).join(' | '));
      }
      const blocked = await p.evaluate(() => HQDemo.blocked.slice());
      const live = d.requests.filter(u => LIVE.test(u));
      if (live.length) problems.push(tag + ': live requests ' + live.slice(0, 5).join(' '));
      if (blocked.some(u => LIVE.test(u))) problems.push(tag + ': HQDemo.blocked has ' + blocked.filter(u => LIVE.test(u)).slice(0, 5).join(' '));
      console.log('  ' + tag + ': ' + ids.length + ' pages, ' + d.requests.length + ' requests, blocked ' + blocked.length + (blocked.length ? ' (' + blocked.slice(0, 3).join(' ') + ')' : ''));
      await d.ctx.close();
    }
    check(!problems.length, problems.length + ' problems:\n    ' + problems.join('\n    '));
  },

  // Anything added in the demo lives in memory only: a reload brings back the sample company.
  async reload_resets(browser, base) {
    const d = await openCtx(browser, base, '?demo', { width: 1440, height: 900 });
    const p = d.page;
    const title = 'Sweep Test Notice ' + Date.now(); // Title Case: headings may be shown capitalised
    await p.evaluate(() => goTo('announcements'));
    await p.waitForTimeout(1000);
    // The New Announcement form (managers): the top bar button (or the phone FAB) opens it; fill it and press Post.
    await p.evaluate(() => { const b = [...document.querySelectorAll('#ann-new-btn, [data-topbar-action], .hh-fab')].find(x => x.offsetParent && /new announcement|post/i.test(x.textContent)); if (b) b.click(); else annOpenComposer(); });
    await p.waitForTimeout(600);
    check(await p.locator('#ann-post-form').isVisible(), 'composer did not open');
    await p.fill('#ann-title', title);
    await p.fill('#ann-body', 'Posted by the sweep test.');
    await p.click('#ann-post-form [onclick="annPost()"]');
    await p.waitForTimeout(1200);
    check(await p.evaluate(t => document.getElementById('announcements').innerText.toLowerCase().includes(t.toLowerCase()), title), 'new announcement not shown after posting');
    await p.reload();
    await p.waitForTimeout(2500);
    await p.evaluate(() => goTo('announcements'));
    await p.waitForTimeout(1200);
    check(!(await p.evaluate(t => document.getElementById('announcements').innerText.toLowerCase().includes(t.toLowerCase()), title)), 'announcement still there after reload');
    check(await p.evaluate(() => document.querySelectorAll('#announcements .ann-card, #announcements [data-ann-id], #announcements article').length > 0 || document.getElementById('announcements').innerText.length > 200), 'sample announcements missing after reload');
    check(!d.requests.some(u => LIVE.test(u)), 'live request during reload_resets');
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
    await d.ctx.close();
  },

  // Fixes from the earlier tasks: a sent chat message keeps its sender (the live trigger fills it), and the tech persona
  // reads only their own time off requests and signed forms, as the live row rules allow.
  async demo_rules(browser, base) {
    const m = await openCtx(browser, base, '?demo', { width: 1440, height: 900 });
    const r = await m.page.evaluate(async () => {
      const id = HubDB.newId ? HubDB.newId() : 'sweep-' + Date.now();
      const ins = await HubDB.client.from('hub_messages').insert({ id, text: 'sweep sender check', attachments: [], channel: 'general' });
      const back = await HubDB.client.from('hub_messages').select('*').eq('id', id).maybeSingle();
      const all = (await HubDB.client.from('hub_time_off_requests').select('id')).data.length;
      const forms = (await HubDB.client.from('hub_form_submissions').select('id')).data.length;
      return { err: ins.error, sender: back.data && back.data.sender, sid: back.data && back.data.sender_id, me: HQDemo.me, all, forms, storeTo: HQDemo.store.hub_time_off_requests.length, storeForms: HQDemo.store.hub_form_submissions.length };
    });
    await m.ctx.close();
    check(!r.err && r.sender === r.me.display_name && r.sid === r.me.user_id, 'chat sender not filled ' + JSON.stringify(r));
    check(r.all === r.storeTo && r.forms === r.storeForms, 'manager should read every row ' + JSON.stringify(r));
    const t = await openCtx(browser, base, '?demo=tech', { width: 390, height: 844 });
    const q = await t.page.evaluate(async () => {
      const uid = HQDemo.me.user_id;
      const to = (await HubDB.client.from('hub_time_off_requests').select('id, created_by, data')).data;
      const fs = (await HubDB.client.from('hub_form_submissions').select('id, created_by, data')).data;
      const upd = await HubDB.client.from('hub_time_off_requests').update({ status: 'denied' }).neq('created_by', uid).select();
      return { uid, to: to.length, toOthers: to.filter(r => r.created_by !== uid && (r.data || {}).staff_id !== uid).length,
        fs: fs.length, fsOthers: fs.filter(r => r.created_by !== uid && (r.data || {}).collectedById !== uid).length,
        storeTo: HQDemo.store.hub_time_off_requests.length, changed: (upd.data || []).filter(r => (r.data || {}).staff_id !== uid).length };
    });
    await t.ctx.close();
    check(q.to >= 1 && q.toOthers === 0 && q.to < q.storeTo, 'tech time off rows ' + JSON.stringify(q));
    check(q.fsOthers === 0, 'tech sees other people\'s forms ' + JSON.stringify(q));
    check(q.changed === 0, 'tech changed someone else\'s request ' + JSON.stringify(q));
  },

  // Without ?demo nothing changes: no HQDemo, and createClient is the vendor bundle's.
  async normal_unchanged(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await ctx.route(LIVE, r => r.abort()); // never reach the live project from a test
    const page = await ctx.newPage();
    await page.goto(base);
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({
      demo: typeof window.HQDemo,
      cc: !!(window.supabase && window.supabase.createClient),
      marker: !!(window.supabase && window.supabase.createClient && window.supabase.createClient.__demo),
      fake: !!(window.supabase && window.supabase.createClient && /HQDemo|ensureStore/.test(String(window.supabase.createClient))),
      banner: !!document.getElementById('hq-demo-banner'),
      demoCss: !!document.querySelector('link[href*="demo.css"]')
    }));
    await ctx.close();
    check(st.demo === 'undefined', 'HQDemo is defined without ?demo');
    check(st.cc && !st.marker && !st.fake, 'createClient is not the vendor function ' + JSON.stringify(st));
    check(!st.banner && !st.demoCss, 'demo banner or stylesheet without ?demo');
  }
};

(async () => {
  const only = process.argv[2] ? process.argv[2].split(',') : Object.keys(CASES);
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let fail = 0;
  for (const n of only) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); }
  }
  await browser.close(); srv.stop();
  process.exit(fail ? 1 : 0);
})();
