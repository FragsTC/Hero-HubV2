// Demo mode (?demo): the operations area (Time Off, Truck Inspections, Tools & Equipment, Forms, My Day) in a real browser.
// Run: node tests/demo/ops-test.js [case,...]   (PORT defaults to 8844)
const { chromium } = require('playwright');
const lib = require('./lib.js');
const { startServer, supabaseHits } = lib;
const fs = require('fs'), path = require('path');
// KNOWN demo-client bug (Task 1): getSession resolves before the deferred scripts have run, so the asset log's first load
// fails ("authUser is not defined") and the Tools & Equipment page shows "Couldn't load the asset log". Until demo-client
// waits for the window load event, FIX_SESSION=1 serves a copy that does, to check the rest of this area.
async function openDemo(browser, o) {
  if (!process.env.FIX_SESSION) return lib.openDemo(browser, o);
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 1440, height: 900 } });
  const src = fs.readFileSync(path.join(lib.APP, 'js/demo/demo-client.js'), 'utf8').replace('getSession: function(){ return ok({ session: session }); }',
    "getSession: function(){ return new Promise(function(r){ var go = function(){ setTimeout(function(){ r({ data: { session: session }, error: null }); }, 0); }; if(document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true }); }); }");
  await ctx.route(/demo-client\.js/, r => r.fulfill({ contentType: 'text/javascript', body: src }));
  const d = await lib.openDemo(browser, Object.assign({}, o, { context: ctx }));
  const close = d.close; d.close = async () => { await close(); await ctx.close(); };
  return d;
}
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8844);
const BAD_TEXT = /Couldn.t|Not signed in|Try again/;

// page id, selector of the page's main list or grid
const PAGES = [
  ['timeoff', '#mgr-req-list .req-item', () => window.hqTimeoffPane('review')],
  ['truckinspect', '#truckinspect .fl-row'],
  ['assets', '#asset-inventory-list .sa-row'],
  ['forms', '#forms-root .fm-row'],
  ['myday', '#fo-myday-root .tk-id']
];

async function waitCount(page, sel, ms = 6000) {
  const end = Date.now() + ms;
  let n = 0;
  while (Date.now() < end) {
    n = await page.$$eval(sel, els => els.length).catch(() => 0);
    if (n) return n;
    await page.waitForTimeout(250);
  }
  return n;
}

const CASES = {
  // Each page opens, lists something, and shows no failure text.
  async pages_open(browser, base) {
    for (const [id, sel, pane] of PAGES) {
      const d = await openDemo(browser, { base, path: '/?demo', wait: 1500 });
      await d.page.evaluate((id) => window.goTo(id), id);
      if (pane) { await d.page.waitForTimeout(800); await d.page.evaluate(pane); }
      const n = await waitCount(d.page, sel);
      await d.page.waitForTimeout(500);
      const text = await d.page.evaluate((id) => (document.getElementById(id) || {}).innerText || '', id);
      await d.close();
      check(!d.errors.length, id + ': errors ' + d.errors.join(' | '));
      check(n > 0, id + ': nothing listed for ' + sel);
      check(!BAD_TEXT.test(text), id + ': page shows a failure message: ' + (BAD_TEXT.exec(text) || [])[0]);
    }
  },
  // The sample data covers every chip the pages have.
  async data_covers_statuses(browser, base) {
    const d = await openDemo(browser, { base, wait: 800 });
    const s = await d.page.evaluate(() => {
      const st = HQDemo.store, by = (t, f) => (st[t] || []).reduce((m, r) => { const k = f(r); m[k] = (m[k] || 0) + 1; return m; }, {});
      return {
        insp: by('hub_truck_inspections', r => r.data.status),
        req: by('hub_time_off_requests', r => r.status + (r.data.type === 'sick' ? ':sick' : '')),
        eq: by('hub_equipment_requests', r => r.status + (r.reminded_at ? ':reminded' : '')),
        repairs: by('hub_truck_repairs', r => r.data.status),
        forms: (st.hub_form_templates || []).length, subs: by('hub_form_submissions', r => r.data.status),
        fleet: ((st.hub_content || []).find(r => r.id === 'truck.fleet') || { data: { trucks: [] } }).data.trucks.length,
        maint: (st.hub_truck_maintenance || []).length, balances: (st.hub_time_off_balances || []).length,
        events: by('hub_asset_events', r => r.data.type),
        lowSupplies: (() => { const last = {}; (st.hub_asset_events || []).filter(r => r.data.type === 'Consumable').sort((a, b) => a.data.ts - b.data.ts).forEach(r => { last[r.data.item] = r.data; }); return Object.values(last).filter(x => x.qty <= x.threshold).length; })()
      };
    });
    await d.close();
    check(s.insp['Complete'] >= 15 && s.insp['Needs Review'] >= 1 && s.insp['Out of Service'] >= 1 && s.insp['Resolved'] >= 1, 'inspection statuses ' + JSON.stringify(s.insp));
    check(s.req.pending >= 2 && s.req.approved >= 4 && s.req.denied >= 1 && s.req['approved:sick'] >= 1, 'request statuses ' + JSON.stringify(s.req));
    check(s.eq.waiting >= 2 && s.eq.seen >= 1 && s.eq['waiting:reminded'] >= 1, 'equipment request states ' + JSON.stringify(s.eq));
    check(s.repairs.fixed >= 1 && (s.repairs.assigned || s.repairs.ordered), 'repairs ' + JSON.stringify(s.repairs));
    check(s.forms >= 3 && s.subs.signed >= 6 && s.subs.void >= 1, 'forms ' + s.forms + ' ' + JSON.stringify(s.subs));
    check(s.fleet >= 6 && s.maint >= 20 && s.balances >= 10, 'fleet/maint/balances ' + [s.fleet, s.maint, s.balances]);
    check(s.events['New Asset'] >= 15 && s.events['Check Out'] >= 2 && s.events['Assign Truck'] >= 1 && s.events.Consumable >= 30, 'asset events ' + JSON.stringify(s.events));
    check(s.lowSupplies >= 2, 'low supplies ' + s.lowSupplies);
  },
  // The rpcs this area calls answer in the shape the callers read, and change the store.
  async rpcs_work(browser, base) {
    const d = await openDemo(browser, { base, wait: 800 });
    const r = await d.page.evaluate(async () => {
      const c = HubDB.client, st = HQDemo.store, out = {};
      const day = (n) => { const t = new Date(); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); };
      const team = await c.rpc('hub_team_time_off', { p_from: day(-40), p_to: day(60) });
      out.team = { err: !!team.error, n: (team.data || []).length, shape: team.data && team.data[0] && Object.keys(team.data[0]).sort().join(','), kinds: [...new Set((team.data || []).map(x => x.kind))].join(',') };
      const rq = st.hub_equipment_requests.find(x => x.status === 'waiting');
      const ack = await c.rpc('hub_equip_request_ack', { p_id: rq.id });
      out.ack = { err: !!ack.error, status: st.hub_equipment_requests.find(x => x.id === rq.id).status, seen: !!st.hub_equipment_requests.find(x => x.id === rq.id).seen_at };
      const n0 = st.hub_equipment_requests.length;
      const cr = await c.rpc('hub_equip_request_create', { p_assignees: [HQDemo.ctx.techs[1].user_id], p_items: [{ name: 'Ladder 24 ft', asset: 'TOOL-1' }], p_job: 'Demo job', p_date: day(3), p_note: 'n' });
      out.create = { err: !!cr.error, added: st.hub_equipment_requests.length - n0, who: st.hub_equipment_requests[st.hub_equipment_requests.length - 1].assignee_name };
      const pk = await c.rpc('hub_equip_request_pack', { p_id: rq.id, p_index: 0, p_packed: true });
      out.pack = { err: !!pk.error, packed: st.hub_equipment_requests.find(x => x.id === rq.id).items[0].packed };
      const cn = await c.rpc('hub_equip_request_cancel', { p_id: rq.id });
      out.cancel = { err: !!cn.error, status: st.hub_equipment_requests.find(x => x.id === rq.id).status };
      const un = await c.rpc('hub_equip_request_cancel', { p_id: rq.id, p_undo: true });
      out.undo = { err: !!un.error, status: st.hub_equipment_requests.find(x => x.id === rq.id).status };
      const pend = st.hub_time_off_requests.find(x => x.status === 'pending');
      const tc = await c.rpc('hub_time_off_cancel', { p_id: pend.id });
      out.tcancel = { err: !!tc.error, data: tc.data, gone: !st.hub_time_off_requests.some(x => x.id === pend.id) };
      const done = st.hub_time_off_requests.find(x => x.status === 'approved');
      const tc2 = await c.rpc('hub_time_off_cancel', { p_id: done.id });
      out.tcancelDecided = { err: !!tc2.error, data: tc2.data, kept: st.hub_time_off_requests.some(x => x.id === done.id) };
      return out;
    });
    await d.close();
    check(!r.team.err && r.team.n >= 5 && r.team.kinds.includes('off') && /dates/.test(r.team.shape) && /ref/.test(r.team.shape) && /staff_id/.test(r.team.shape) && /name/.test(r.team.shape), 'hub_team_time_off ' + JSON.stringify(r.team));
    check(!r.ack.err && r.ack.status === 'seen' && r.ack.seen, 'ack ' + JSON.stringify(r.ack));
    check(!r.create.err && r.create.added === 1 && r.create.who === 'Jake Miller', 'create ' + JSON.stringify(r.create));
    check(!r.pack.err && r.pack.packed === true, 'pack ' + JSON.stringify(r.pack));
    check(!r.cancel.err && r.cancel.status === 'cancelled' && r.undo.status === 'seen' || r.undo.status === 'waiting', 'cancel/undo ' + JSON.stringify([r.cancel, r.undo]));
    check(!r.tcancel.err && r.tcancel.data === true && r.tcancel.gone, 'time off cancel ' + JSON.stringify(r.tcancel));
    check(!r.tcancelDecided.err && r.tcancelDecided.data === false && r.tcancelDecided.kept, 'cancel of a decided request ' + JSON.stringify(r.tcancelDecided));
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  },
  // Equipment requests: the Requests tab lists waiting and overdue items, and Got it flips one to Seen.
  async equipment_flow(browser, base) {
    const d = await openDemo(browser, { base, path: '/?demo=tech', wait: 1500 });
    const p = d.page;
    await p.evaluate(() => window.goTo('assets'));
    await p.waitForTimeout(600);
    await p.evaluate(() => window.assetTab('requests'));
    const n = await waitCount(p, '#asset-requests .eq-row');
    check(n >= 1, 'no equipment requests for the tech');
    const before = await p.$$eval('#asset-requests .eq-pill.is-seen', e => e.length);
    check(await p.$$eval('#asset-requests .eq-pill.is-wait, #asset-requests .eq-pill.is-late', e => e.length) >= 1, 'tech has no waiting request');
    await p.click('#asset-requests .eq-row:has(.eq-pill.is-wait, .eq-pill.is-late)');
    await p.waitForTimeout(500);
    const got = await p.$$eval('button', bs => bs.filter(b => /^Got it$/i.test(b.textContent.trim()) && b.getClientRects().length).length);
    check(got >= 1, 'no Got it button');
    await p.evaluate(() => { [...document.querySelectorAll('button')].find(b => /^Got it$/i.test(b.textContent.trim()) && b.getClientRects().length).click(); });
    await p.waitForTimeout(800);
    const after = await p.$$eval('#asset-requests .eq-pill.is-seen', e => e.length);
    await d.close();
    check(after === before + 1, 'Got it did not move the request to Seen (' + before + ' -> ' + after + ')');
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  },
  // Nothing reaches the live project from these pages.
  async no_live_calls(browser, base) {
    const d = await openDemo(browser, { base, wait: 1200 });
    for (const [id] of PAGES) { await d.page.evaluate((id) => window.goTo(id), id); await d.page.waitForTimeout(700); }
    const blocked = await d.page.evaluate(() => HQDemo.blocked.slice());
    await d.close();
    check(!supabaseHits(d.requests).length, 'requests to supabase: ' + supabaseHits(d.requests).join(' '));
    check(!blocked.length, 'blocked calls: ' + blocked.join(' '));
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  }
};

(async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let failed = 0;
  try {
    for (const n of names) {
      try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
      catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
    }
  } finally { await browser.close(); srv.stop(); }
  process.exit(failed ? 1 : 0);
})();
