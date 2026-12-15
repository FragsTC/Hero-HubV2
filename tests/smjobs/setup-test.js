// ServiceMinder panel in Settings (Task 8). Run from the repo root:
//   BASE=http://127.0.0.1:8821/ node tests/smjobs/setup-test.js [case|all]
// Same harness as smjobs-test.js: RPC fixtures only, the sync function is a stub, every name is made up.
// "Now" is pinned to Friday 2027-03-12 12:00 PM Eastern.
const { chromium } = require('playwright');
const { signedInPage, VP } = require('../boards/ui-test.js');

const NOW = Date.UTC(2027, 2, 12, 17, 0, 0);
const pinNow = (ms) => `(() => { const real = Date.now.bind(Date); const off = ${ms} - real(); Date.now = () => real() + off; })();`;
const check = (c, m) => { if (!c) throw new Error(m); };
const rpcs = (page, name) => page.evaluate((n) => window.__bdCalls.filter(c => c.kind === 'rpc' && c.name === n), name);
const iso = (ms) => new Date(ms).toISOString();

const ME_OWNER = { can: true, owner: true, admin: true, view: 'all', linked: true, truck: '', last_ok: iso(NOW - 600000) };
const ME_ADMIN = Object.assign({}, ME_OWNER, { owner: false });
const ME_MGR = Object.assign({}, ME_OWNER, { owner: false, admin: false });
const RUN = (o) => Object.assign({ started_at: iso(NOW - 1200000), finished_at: iso(NOW - 1190000), kind: 'incremental', ok: true, upserted: 3, removed: 0, error: null }, o || {});
const AG = (id, name, kind, o) => Object.assign({ id, name, kind, user_id: null, truck: null, jobs_30d: 0 }, o || {});
const SETUP = (o) => Object.assign({
  runs: [RUN(), RUN({ started_at: iso(NOW - 2400000), kind: 'full', upserted: 412, removed: 1 })],
  running: false,
  agents: [
    AG(1, 'Zz Combo 1', 'truck', { truck: 'Zz Truck 1', jobs_30d: 40 }),
    AG(4, 'Zz Quotes', 'calendar', { jobs_30d: 5 }),
    AG(2, 'Zz Mystery', 'unknown', { jobs_30d: 30 }),
    AG(3, 'Zz Person A', 'person', { jobs_30d: 12 }),
    AG(5, 'Zz Old Agent', 'unknown', { jobs_30d: 0 })],
  homes: [{ user_id: 'u3', agent_id: 1 }],
  staff: [{ user_id: 'u1', name: 'Zz Boss' }, { user_id: 'u2', name: 'Zz Tech Two' }, { user_id: 'u3', name: 'Zz Tech Three' }, { user_id: 'u4', name: 'Zz Mgr Four' }],
  trucks: ['Zz Truck 1', 'Zz Truck 2'],
  access: { everyone: false, users: ['u1', 'u3'] },
  owner: 'u1'
}, o || {});
const job = (o) => Object.assign({
  id: 'zz-1', start: '2027-03-12T14:00:00Z', dur: 60, status: 1, service: 'Zz Window Wash', total: 100,
  lines: [], cust: { name: 'Zz Own Customer', street: '1 Zz Lane', city: 'Zzville', zip: '27000', phone: '' }, agents: [], look: []
}, o || {});

async function open(browser, { me = ME_OWNER, setup = SETUP(), role = 'admin', viewport = VP.desktop, rpc = {}, invoke = null, jobs = [job()] } = {}) {
  const fixtures = { tables: {}, rpc: Object.assign({ hub_sm_me: { data: me }, hub_sm_setup: { data: setup }, hub_sm_jobs: { data: jobs },
    hub_sm_agent_set: { data: null }, hub_sm_home_set: { data: null }, hub_sm_access_set: { data: null } }, rpc) };
  const s = await signedInPage(browser, { role, viewport, fixtures, init: pinNow(NOW) });
  await s.page.evaluate((inv) => {
    window.__inv = [];
    const reply = inv || { data: { ok: true, upserted: 2, removed: 0 }, error: null };
    Object.defineProperty(HubDB.client, 'functions', { configurable: true, value: { invoke: async (n, o) => { window.__inv.push({ n, o: JSON.parse(JSON.stringify(o || {})) }); if (reply.delay) await new Promise(r => setTimeout(r, reply.delay)); return { data: reply.data === undefined ? null : reply.data, error: reply.error || null }; } } });
  }, invoke);
  await s.page.waitForTimeout(700);
  return s;
}
async function goSettings(s) { await s.page.evaluate(() => goTo('settings')); await s.page.waitForTimeout(700); }
const panel = (page) => page.$('#st-sm');
const ptext = (page) => page.$eval('#st-sm', e => e.innerText);
const snack = (page) => page.$$eval('.m3-snack-t', els => els.map(e => e.textContent).join(' | '));
const settle = (page, ms) => page.waitForTimeout(ms || 250);
const lastArgs = async (page, n) => { const c = await rpcs(page, n); return c.length ? c[c.length - 1].args : null; };
const order = (page) => page.$$eval('#st-sm [data-sm-agent]', els => els.map(e => e.getAttribute('data-sm-agent')));
const val = (page, sel) => page.$eval(sel, e => e.value);
function noErr(s) { check(!s.errors.length, 'page errors: ' + s.errors.join(' | ')); }

const CASES = {
  async panel_hidden(browser) {
    const cases = [['not on the list', { can: false }, 'admin'], ['manager on the list', ME_MGR, 'manager'], ['field tech on the list', Object.assign({}, ME_MGR, { view: 'mine' }), 'field']];
    for (const [label, me, role] of cases) {
      const s = await open(browser, { me, role });
      await goSettings(s);
      check(!(await panel(s.page)), label + ': panel shown');
      check(!/ServiceMinder/.test(await s.page.$eval('#hq-settings', e => e.innerText)), label + ': ServiceMinder text in Settings');
      check((await rpcs(s.page, 'hub_sm_setup')).length === 0, label + ': hub_sm_setup was called');
      await s.close();
    }
  },
  async panel_shown_for_admin(browser) {
    const s = await open(browser, { me: ME_ADMIN });
    await goSettings(s);
    check(await panel(s.page), 'no panel for an admin on the list');
    check((await s.page.$eval('#st-sm-t', e => e.textContent)) === 'ServiceMinder', 'title');
    check((await rpcs(s.page, 'hub_sm_setup')).length >= 1, 'hub_sm_setup not called');
    check(!(await s.page.$('#st-sm [data-sm-access-save]')), 'pilot list shown to a non-owner');
    check(!(await s.page.$('#st-sm [data-sm-as]')), 'View Jobs As shown to a non-owner');
    noErr(s); await s.close();
  },
  async sync_status(browser) {
    let s = await open(browser); await goSettings(s);
    let t = await ptext(s.page);
    check(/Healthy/.test(t), 'no Healthy: ' + t);
    check(t.includes('11:40 AM'), 'newest run time (Eastern) missing: ' + t);
    check(!/Last sync failed/.test(t), 'failed text on a good run');
    await s.close();
    s = await open(browser, { setup: SETUP({ runs: [RUN({ ok: false, error: 'Zz upstream said no', upserted: 0 }), RUN({ started_at: iso(NOW - 3600000) })] }) });
    await goSettings(s);
    t = await ptext(s.page);
    check(t.includes('Last sync failed'), 'no failed text: ' + t);
    check(t.includes('Zz upstream said no'), 'no error text: ' + t);
    check(!/Healthy/.test(t), 'Healthy shown after a failed run: ' + t);
    check(/smj-chip bad[^>]*>Failed</.test(await s.page.$eval('#st-sm', e => e.innerHTML)), 'failed chip missing');
    await s.close();
    s = await open(browser, { setup: SETUP({ runs: [RUN({ ok: null, error: null, upserted: 0 })] }) }); await goSettings(s);
    t = await ptext(s.page);
    const html = await s.page.$eval('#st-sm', e => e.innerHTML);
    check(/smj-chip warn[^>]*>Did not finish</.test(html) && !/>Failed</.test(html) && t.includes('Last sync did not finish'), 'unfinished run chip: ' + t);
    await s.close();
    s = await open(browser, { setup: SETUP({ runs: [] }) }); await goSettings(s);
    check(/No syncs yet/.test(await ptext(s.page)), 'empty runs: ' + await ptext(s.page));
    await s.close();
  },
  async sync_now(browser) {
    let s = await open(browser, { setup: SETUP({ running: true }) }); await goSettings(s);
    check(await s.page.$eval('#st-sm [data-sm-sync]', b => b.disabled), 'button enabled while running');
    await s.page.click('#st-sm [data-sm-sync]', { force: true }).catch(() => {});
    check((await s.page.evaluate(() => window.__inv)).length === 0, 'invoked while running');
    await s.close();
    s = await open(browser, { invoke: { data: { ok: true, upserted: 2, removed: 0 }, delay: 300 } }); await goSettings(s);
    check(!(await s.page.$eval('#st-sm [data-sm-sync]', b => b.disabled)), 'button disabled when idle');
    const before = (await rpcs(s.page, 'hub_sm_setup')).length;
    await s.page.click('#st-sm [data-sm-sync]'); await settle(s.page, 80);
    check(await s.page.$eval('#st-sm [data-sm-sync]', b => b.disabled), 'button not disabled during the call');
    await s.page.click('#st-sm [data-sm-sync]', { force: true }).catch(() => {});
    await settle(s.page, 700);
    const inv = await s.page.evaluate(() => window.__inv);
    check(inv.length === 1, 'invoked ' + inv.length + ' times');
    check(inv[0].n === 'hub-sm-sync' && JSON.stringify(inv[0].o.body) === '{"kind":"manual"}', 'call: ' + JSON.stringify(inv[0]));
    check((await rpcs(s.page, 'hub_sm_setup')).length === before + 1, 'setup not reloaded');
    await s.close();
    s = await open(browser, { invoke: { data: { skip: 'running' } } }); await goSettings(s);
    await s.page.click('#st-sm [data-sm-sync]'); await settle(s.page, 400);
    check((await snack(s.page)).includes('A sync is already running.'), 'skip text: ' + await snack(s.page));
    await s.close();
    s = await open(browser, { invoke: { data: { ok: false, error: 'Zz key rejected' } } }); await goSettings(s);
    await s.page.click('#st-sm [data-sm-sync]'); await settle(s.page, 400);
    check((await snack(s.page)).includes('Sync failed: Zz key rejected'), 'fail text: ' + await snack(s.page));
    check(!(await s.page.$eval('#st-sm [data-sm-sync]', b => b.disabled)), 'button stuck disabled after failure');
    await s.close();
    s = await open(browser, { invoke: { error: { message: 'Zz network down' } } }); await goSettings(s);
    await s.page.click('#st-sm [data-sm-sync]'); await settle(s.page, 400);
    check((await snack(s.page)).includes('Sync failed: Zz network down'), 'transport error text: ' + await snack(s.page));
    await s.close();
  },
  async agents_sorted_and_counted(browser) {
    let s = await open(browser); await goSettings(s);
    const o = await order(s.page);
    check(o[0] === '2' && o[1] === '3', 'unlinked with recent jobs not first: ' + o);
    check(o.indexOf('5') > 1, 'unlinked agent with no recent jobs jumped the queue: ' + o);
    check((await ptext(s.page)).includes('2 Agents Need Linking'), '2 headline: ' + await ptext(s.page));
    await s.close();
    const one = SETUP({ agents: SETUP().agents.map(a => a.id === 2 ? Object.assign({}, a, { kind: 'calendar' }) : a) });
    s = await open(browser, { setup: one }); await goSettings(s);
    check((await ptext(s.page)).includes('1 Agent Needs Linking'), '1 headline: ' + await ptext(s.page)); await s.close();
    const none = SETUP({ agents: [AG(1, 'Zz Combo 1', 'truck', { truck: 'Zz Truck 1', jobs_30d: 4 }), AG(2, 'Zz Quotes', 'calendar'), AG(3, 'Zz Person A', 'person', { user_id: 'u2', jobs_30d: 2 })] });
    s = await open(browser, { setup: none }); await goSettings(s);
    check((await ptext(s.page)).includes('Every agent is linked'), 'zero headline: ' + await ptext(s.page)); await s.close();
  },
  async agent_set(browser) {
    const s = await open(browser); await goSettings(s);
    await s.page.selectOption('#st-sm [data-sm-kind="2"]', 'truck'); await settle(s.page);
    let a = await lastArgs(s.page, 'hub_sm_agent_set');
    check(a && a.p_id === 2 && a.p_kind === 'truck' && a.p_user === null && a.p_truck === null, 'kind call ' + JSON.stringify(a));
    check(!(await s.page.$eval('#st-sm [data-sm-link="2"]', e => e.disabled)), 'link picker disabled for a truck');
    await s.page.selectOption('#st-sm [data-sm-link="2"]', 'Zz Truck 2'); await settle(s.page);
    a = await lastArgs(s.page, 'hub_sm_agent_set');
    check(a.p_id === 2 && a.p_kind === 'truck' && a.p_truck === 'Zz Truck 2' && a.p_user === null, 'truck call ' + JSON.stringify(a));
    check((await val(s.page, '#st-sm [data-sm-link="2"]')) === 'Zz Truck 2', 'picker lost its value');
    // a person
    await s.page.selectOption('#st-sm [data-sm-kind="3"]', 'person'); await settle(s.page);
    await s.page.selectOption('#st-sm [data-sm-link="3"]', 'u2'); await settle(s.page);
    a = await lastArgs(s.page, 'hub_sm_agent_set');
    check(a.p_id === 3 && a.p_kind === 'person' && a.p_user === 'u2' && a.p_truck === null, 'person call ' + JSON.stringify(a));
    // calendar: link picker disabled, both links null
    await s.page.selectOption('#st-sm [data-sm-kind="3"]', 'calendar'); await settle(s.page);
    a = await lastArgs(s.page, 'hub_sm_agent_set');
    check(a.p_id === 3 && a.p_kind === 'calendar' && a.p_user === null && a.p_truck === null, 'calendar call ' + JSON.stringify(a));
    check(await s.page.$eval('#st-sm [data-sm-link="3"]', e => e.disabled), 'link picker enabled for a calendar');
    check((await ptext(s.page)).includes('Every agent is linked'), 'headline did not follow the saves: ' + await ptext(s.page));
    noErr(s); await s.close();
  },
  async home_truck(browser) {
    const s = await open(browser); await goSettings(s);
    check((await val(s.page, '#st-sm [data-sm-home="u3"]')) === '1', 'current home truck not selected');
    check((await val(s.page, '#st-sm [data-sm-home="u2"]')) === '', 'no-home value');
    await s.page.selectOption('#st-sm [data-sm-home="u2"]', '1'); await settle(s.page);
    let a = await lastArgs(s.page, 'hub_sm_home_set');
    check(a && a.p_user === 'u2' && a.p_agent === 1, 'home call ' + JSON.stringify(a));
    await s.page.selectOption('#st-sm [data-sm-home="u3"]', ''); await settle(s.page);
    a = await lastArgs(s.page, 'hub_sm_home_set');
    check(a && a.p_user === 'u3' && a.p_agent === null, 'clear call ' + JSON.stringify(a));
    const opts = await s.page.$$eval('#st-sm [data-sm-home="u2"] option', os => os.map(o => o.textContent));
    check(opts[0] === 'No home truck', 'first option ' + opts);
    check(opts.length === 2, 'only truck agents should be offered: ' + opts);
    await s.close();
  },
  async access_owner_only(browser) {
    let s = await open(browser, { me: ME_ADMIN }); await goSettings(s);
    check(!(await s.page.$('#st-sm [data-sm-everyone]')) && !(await ptext(s.page)).includes('Who Can See ServiceMinder'), 'pilot block shown to a non-owner');
    await s.close();
    s = await open(browser); await goSettings(s);
    check((await ptext(s.page)).includes('Who Can See ServiceMinder'), 'no pilot block for the owner');
    check(await s.page.$eval('#st-sm [data-sm-user="u1"]', e => e.checked && e.disabled), 'owner row should be checked and locked');
    check(await s.page.$eval('#st-sm [data-sm-user="u3"]', e => e.checked), 'listed person unchecked');
    check(await s.page.$eval('#st-sm [data-sm-access-save]', e => e.disabled), 'Save enabled with nothing changed');
    await s.page.check('#st-sm [data-sm-user="u2"]');
    await s.page.uncheck('#st-sm [data-sm-user="u3"]');
    await s.page.click('#st-sm [data-sm-everyone]');
    await s.page.click('#st-sm [data-sm-access-save]'); await settle(s.page);
    const a = await lastArgs(s.page, 'hub_sm_access_set');
    check(a && a.p_everyone === true && JSON.stringify(a.p_users.slice().sort()) === JSON.stringify(['u1', 'u2']), 'access call ' + JSON.stringify(a));
    check(await s.page.$eval('#st-sm [data-sm-access-save]', e => e.disabled), 'Save still enabled after saving');
    check(/Everyone/.test(await ptext(s.page)), 'no Everyone switch label');
    noErr(s); await s.close();
  },
  async preview_as(browser) {
    // a non-owner admin has no preview (the database refuses it too)
    let s = await open(browser, { me: ME_ADMIN }); await goSettings(s);
    check(!(await s.page.$('#st-sm [data-sm-as]')), 'preview offered to a non-owner'); await s.close();
    // owner on the manager view: preview opens the tech layout
    s = await open(browser, { me: Object.assign({}, ME_OWNER, { truck: 'Zz Owner Truck' }) }); await goSettings(s);
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { data: [{ id: 'zz-p', start: '2027-03-12T15:00:00Z', dur: 60, status: 1, service: 'Zz Preview Job', total: 50, lines: [], cust: { name: 'Zz Preview Customer', street: '', city: '', zip: '', phone: '' }, agents: [], look: [] }] }; });
    await s.page.evaluate(() => { const h = (o) => '<div id="zz-hero">' + o.sub + '</div>'; h.phone = () => ''; window.hqHero = h; });   // the harness has no page header; stand one in to read its sub line
    await s.page.selectOption('#st-sm [data-sm-as]', 'u2'); await s.page.waitForTimeout(700);
    check(await s.page.evaluate(() => document.getElementById('smjobs').classList.contains('active')), 'Jobs page did not open');
    const a = await lastArgs(s.page, 'hub_sm_jobs');
    check(a && a.p_as === 'u2' && a.p_from === '2027-03-12' && a.p_to === '2027-03-26', 'jobs call ' + JSON.stringify(a));
    check(await s.page.$('#smjobs-root [data-sj-day]'), 'not the tech layout');
    check(!(await s.page.$('#smjobs-root .is-mgr')), 'manager layout in preview');
    let t = await s.page.$eval('#smjobs-root', e => e.innerText);
    check(t.includes('Viewing as Zz Tech Two'), 'banner: ' + t);
    check(t.includes('Next 15 days') && !t.includes('Zz Owner Truck'), 'preview header names the owner truck: ' + t);
    check(t.includes('Zz Preview Customer'), 'previewed jobs missing: ' + t);
    check(await s.page.$('#smjobs-root [data-sj="stop"]'), 'no Stop button');
    // Stop returns to the owner's own view
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { data: [] }; });
    await s.page.click('#smjobs-root [data-sj="stop"]'); await s.page.waitForTimeout(600);
    t = await s.page.$eval('#smjobs-root', e => e.innerText);
    check(!/Viewing as/.test(t) && !/Zz Preview/.test(t), 'still previewing: ' + t);
    check(await s.page.$('#smjobs-root .is-mgr'), 'owner not back on the manager view');
    const b = await lastArgs(s.page, 'hub_sm_jobs');
    check(b && b.p_as === null, 'own view still asks as someone: ' + JSON.stringify(b));
    noErr(s); await s.close();
  },
  async preview_never_cached(browser) {
    const own = job({ id: 'zz-own', cust: { name: 'Zz Own Customer', street: '', city: '', zip: '', phone: '' } });
    const s = await open(browser, { me: Object.assign({}, ME_OWNER, { view: 'mine' }), jobs: [own] });
    await s.page.evaluate(() => goTo('smjobs')); await s.page.waitForTimeout(600);
    const keys = () => s.page.evaluate(() => Object.keys(localStorage).filter(k => k.indexOf('hh-smjobs:') === 0).sort());
    const mine = await s.page.evaluate(() => localStorage.getItem('hh-smjobs:u1'));
    check(mine && /Zz Own Customer/.test(mine), 'own jobs not cached to begin with: ' + mine);
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { data: [{ id: 'zz-p', start: '2027-03-12T15:00:00Z', dur: 60, status: 1, service: 'Zz Preview Job', total: 50, lines: [], cust: { name: 'Zz Preview Customer', street: '', city: '', zip: '', phone: '' }, agents: [], look: [] }] }; });
    await s.page.evaluate(() => goTo('settings')); await s.page.waitForTimeout(600);
    await s.page.selectOption('#st-sm [data-sm-as]', 'u2'); await s.page.waitForTimeout(700);
    check(/Zz Preview Customer/.test(await s.page.$eval('#smjobs-root', e => e.innerText)), 'preview jobs not shown');
    check((await keys()).join() === 'hh-smjobs:u1', 'keys after preview: ' + await keys());
    check((await s.page.evaluate(() => localStorage.getItem('hh-smjobs:u1'))) === mine, 'owner cache changed by the preview');
    // a failed preview must not fall back to the owner's cached copy
    await s.page.evaluate(() => { window.__bdFx.rpc.hub_sm_jobs = { error: { message: 'boom' } }; });
    await s.page.click('#smjobs-root [data-sj="stop"]'); await s.page.waitForTimeout(100);
    await s.page.evaluate(() => goTo('settings')); await s.page.waitForTimeout(400);
    await s.page.selectOption('#st-sm [data-sm-as]', 'u3'); await s.page.waitForTimeout(700);
    const t = await s.page.$eval('#smjobs-root', e => e.innerText);
    check(!/Zz Own Customer|last copy saved/.test(t), 'preview fell back to the owner cache: ' + t);
    check((await keys()).join() === 'hh-smjobs:u1' && (await s.page.evaluate(() => localStorage.getItem('hh-smjobs:u1'))) === mine, 'cache changed after failed preview');
    await s.close();
  },
  async rpc_error_shown(browser) {
    const err = (m) => ({ error: { message: m } });
    let s = await open(browser, { rpc: { hub_sm_agent_set: err('Zz agent refused') } }); await goSettings(s);
    await s.page.selectOption('#st-sm [data-sm-kind="2"]', 'truck'); await settle(s.page, 400);
    check((await snack(s.page)).includes('Zz agent refused'), 'agent kind snack: ' + await snack(s.page));
    check((await val(s.page, '#st-sm [data-sm-kind="2"]')) === 'unknown', 'kind picker kept the failed value: ' + await val(s.page, '#st-sm [data-sm-kind="2"]'));
    await s.page.selectOption('#st-sm [data-sm-link="1"]', 'Zz Truck 2'); await settle(s.page, 400);
    check((await val(s.page, '#st-sm [data-sm-link="1"]')) === 'Zz Truck 1', 'link picker kept the failed value');
    await s.close();
    s = await open(browser, { rpc: { hub_sm_home_set: err('Zz home refused') } }); await goSettings(s);
    await s.page.selectOption('#st-sm [data-sm-home="u3"]', ''); await settle(s.page, 400);
    check((await snack(s.page)).includes('Zz home refused'), 'home snack: ' + await snack(s.page));
    check((await val(s.page, '#st-sm [data-sm-home="u3"]')) === '1', 'home picker kept the failed value');
    await s.close();
    s = await open(browser, { rpc: { hub_sm_access_set: err('Zz access refused') } }); await goSettings(s);
    await s.page.check('#st-sm [data-sm-user="u2"]'); await s.page.click('#st-sm [data-sm-everyone]');
    await s.page.click('#st-sm [data-sm-access-save]'); await settle(s.page, 400);
    check((await snack(s.page)).includes('Zz access refused'), 'access snack: ' + await snack(s.page));
    check(!(await s.page.$eval('#st-sm [data-sm-user="u2"]', e => e.checked)), 'checkbox kept the failed value');
    check((await s.page.$eval('#st-sm [data-sm-everyone]', e => e.getAttribute('aria-checked'))) === 'false', 'switch kept the failed value');
    await s.close();
  },
  async setup_load_error(browser) {
    const s = await open(browser, { rpc: { hub_sm_setup: { error: { message: 'Zz nope' } } } }); await goSettings(s);
    const t = await ptext(s.page);
    check(/Couldn’t load the ServiceMinder setup/.test(t) && /Try again/.test(t), 'error state: ' + t);
    check(!(await s.page.$('#st-sm [data-sm-sync]')), 'controls shown without data');
    await s.close();
  },
  async phone_layout(browser) {
    const s = await open(browser, { viewport: VP.phone }); await goSettings(s);
    check(await panel(s.page), 'no panel on a phone');
    await s.page.click('[data-st-more]'); await s.page.waitForTimeout(300);
    const sw = await s.page.evaluate(() => document.documentElement.scrollWidth);
    check(sw <= 392, 'horizontal overflow ' + sw);
    const small = await s.page.$$eval('#st-sm select, #st-sm button', els => els.filter(e => e.offsetParent && e.getBoundingClientRect().height < 43).map(e => e.outerHTML.slice(0, 60)));
    check(!small.length, 'taps under 44px: ' + small.join(' | '));
    noErr(s); await s.close();
  },
  async shot(browser) {
    if(!process.env.SHOT_DIR){ console.log('  (shot skipped: SHOT_DIR is not set)'); return; }
    const s = await open(browser, { viewport: { width: 1280, height: 900 } }); await goSettings(s);
    await s.page.evaluate(() => document.getElementById('st-sm').scrollIntoView());
    await s.page.waitForTimeout(300);
    const el = await s.page.$('#st-sm');
    await el.screenshot({ path: require('path').join(process.env.SHOT_DIR, 'task8-panel.png') });
    await s.close();
  }
};

(async () => {
  const which = process.argv[2] || 'all';
  const names = which === 'all' ? Object.keys(CASES) : [which];
  const browser = await chromium.launch();
  let bad = 0;
  for (const n of names) {
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message); }
  }
  await browser.close();
  console.log(bad ? bad + ' of ' + names.length + ' FAILED' : 'all ' + names.length + ' passed');
  process.exit(bad ? 1 : 0);
})();
