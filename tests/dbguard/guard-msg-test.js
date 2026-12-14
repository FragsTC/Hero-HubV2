// When a database guard refuses a save (raise exception, code P0001), the app shows that sentence as is in a snack:
// washer hours (js/app.js pwSaveError), checks (js/checks.js errText). Demo mode (?demo); the refusal is stubbed on
// the demo client, so nothing reaches Supabase.
// Run: PORT=8931 node tests/dbguard/guard-msg-test.js
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8931);
const sleep = (p, ms) => p.waitForTimeout(ms);
const snackText = p => p.evaluate(() => [...document.querySelectorAll('.m3-snack.is-error .m3-snack-t')].map(n => n.textContent).join(' | '));

const CASES = {
  async washer_hours_guard(browser, base) {
    const d = await openDemo(browser, { base, viewport: { width: 390, height: 844 } });
    const p = d.page;
    await p.evaluate(() => goTo('pwlog')); await sleep(p, 800);
    await p.evaluate(() => pwTab('start')); await sleep(p, 800);
    // The server refuses with a guard sentence: shown as is.
    await p.evaluate(() => {
      window.__put = HubDB.put;
      HubDB.put = function(){ var e = new Error('Engine Hours Must Be 0 To 99,999'); e.cause = { code: 'P0001', message: 'Engine Hours Must Be 0 To 99,999' }; return Promise.reject(e); };
      var sel = document.getElementById('pw-truck-start'); sel.value = sel.options[1].value;
      document.getElementById('pw-emp-start').value = document.getElementById('pw-emp-start').value || 'Demo Tech';
      document.getElementById('pw-start-hours').value = '99999';
    });
    await p.evaluate(() => pwSaveStart()); await sleep(p, 500);
    const s = await snackText(p);
    check(/Engine Hours Must Be 0 To 99,999/.test(s), 'guard message not in a snack: ' + JSON.stringify(s));
    check(!/Something went wrong/.test(await p.evaluate(() => document.body.innerText)), 'generic notice shown for a guard refusal');
    // Any other server error keeps the old notice.
    await p.evaluate(() => { HubDB.put = function(){ var e = new Error('boom'); e.cause = { code: 'XX000', message: 'boom' }; return Promise.reject(e); }; });
    await p.evaluate(() => pwSaveStart()); await sleep(p, 500);
    check(await p.evaluate(() => !!document.querySelector('.hq-notice')), 'old notice not shown for a non-guard error');
    await p.evaluate(() => { HubDB.put = window.__put; });
    await d.close();
    check(!supabaseHits(d.requests).length, 'supabase requests'); check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  },

  async check_guard(browser, base) {
    const d = await openDemo(browser, { base, viewport: { width: 1440, height: 900 } });
    const p = d.page;
    await p.evaluate(() => hqLogCheck()); await sleep(p, 900);
    await p.evaluate(() => {
      var rpc = HubDB.client.rpc;
      HubDB.client.rpc = function(fn, a){ if(fn === 'hub_check_create') return Promise.resolve({ data: null, error: { code: 'P0001', message: 'Check Date Can\'t Be More Than 180 Days Ahead' } }); return rpc.apply(this, arguments); };
      var set = function(id, v){ var el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set('ck-customer', 'ZZ Guard Customer'); set('ck-amount', '25.00'); set('ck-no', '9001');
    });
    await p.click('.hh-sheet button:has-text("Save check"), [role="dialog"] button:has-text("Save check")'); await sleep(p, 600);
    const s = await snackText(p);
    check(/Check Date Can't Be More Than 180 Days Ahead/.test(s), 'check guard message not in a snack: ' + JSON.stringify(s));
    await d.close();
    check(!supabaseHits(d.requests).length, 'supabase requests'); check(!d.errors.length, 'errors ' + d.errors.join(' | '));
  },
};

(async () => {
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    try { await fn(browser, srv.base); console.log('PASS', name); }
    catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
  }
  await browser.close(); srv.stop();
  process.exit(fail ? 1 : 0);
})();
