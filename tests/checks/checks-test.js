// Checks UI (js/checks.js), against a faked database. Run: BASE=http://127.0.0.1:8791/ node tests/checks/checks-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage, VP } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: 'u9', display_name: 'Daniel James', role: 'admin', active: true, email: 'daniel@hero-hub.test' },
  { user_id: 'u2', display_name: 'Dylan Harris', role: 'field', active: true, email: 'dylan@hero-hub.test' },
  { user_id: 'u3', display_name: 'Ryan Sheridan', role: 'field', active: true, email: 'ryan@hero-hub.test' }
];
function day(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
const ago = (n) => new Date(Date.now() - n * 864e5).toISOString();
const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333', D = '44444444-4444-4444-4444-444444444444';
function rowsFx(me) {
  const base = { address: '', phone: '', photo: null, note: '', reminded_on: null, received_at: null, received_by: null, received_by_name: '' };
  return [
    { ...base, id: A, created_by: 'u2', created_by_name: 'Dylan Harris', customer: 'Linda Johnson', address: '412 Oak St · Johnson HOA', phone: '(919) 555-0142', amount: 485, check_no: '1042', check_date: day(0), status: 'out', remind_on: day(2), created_at: ago(0) },
    { ...base, id: B, created_by: 'u2', created_by_name: 'Dylan Harris', customer: 'Oak Ridge Church', amount: 240, check_no: '5519', check_date: day(-3), status: 'out', remind_on: day(-1), created_at: ago(3) },
    { ...base, id: C, created_by: 'u3', created_by_name: 'Ryan Sheridan', customer: 'Main St Offices', amount: 1200, check_no: '20331', check_date: day(0), status: 'out', remind_on: day(2), created_at: ago(0) },
    { ...base, id: D, created_by: 'u2', created_by_name: 'Dylan Harris', customer: 'Hillcrest Apts', amount: 1150, check_no: '880', check_date: day(-6), status: 'received', remind_on: day(-4), created_at: ago(6), received_at: ago(0), received_by: 'u1', received_by_name: 'Tim Cook' }
  ].filter(r => !me || r.created_by === me);
}
async function setup(browser, { role = 'admin', uid = 'u1', name = 'Tim Cook', viewport = VP.phone, theme = null, rows = null } = {}) {
  const s = await signedInPage(browser, { role, viewport, theme, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
  await s.page.evaluate(({ rows, role, uid, name }) => {
    window.__ckRows = rows; window.__ckCalls = [];
    const orig = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t === 'hub_check_settings') { const q = {}; ['select', 'eq'].forEach(k => { q[k] = () => q; }); q.maybeSingle = async () => ({ data: { summary_to: ['u9'] }, error: null }); return q; }
      if (t !== 'hub_checks') return orig(t);
      const q = {}; ['select', 'or', 'order', 'limit', 'eq'].forEach(k => { q[k] = () => q; });
      q.then = (r) => r({ data: JSON.parse(JSON.stringify(window.__ckRows)), error: null });
      return q;
    };
    HubDB.client.rpc = async (fn, args) => {
      window.__ckCalls.push({ fn, args: JSON.parse(JSON.stringify(args || {})) });
      if (window.__ckFail) { const m = window.__ckFail; window.__ckFail = null; return { data: null, error: { message: m } }; }
      const r = window.__ckRows.filter(x => x.id === (args || {}).p_id)[0];
      if (fn === 'hub_check_receive' && r) { r.status = args.p_undo ? 'out' : 'received'; r.received_at = args.p_undo ? null : new Date().toISOString(); return { data: null, error: null }; }
      if (fn === 'hub_check_remind' && r) { r.remind_on = args.p_date; return { data: null, error: null }; }
      if (fn === 'hub_check_delete') { window.__ckRows = window.__ckRows.filter(x => x.id !== args.p_id); return { data: null, error: null }; }
      if (fn === 'hub_check_create') { window.__ckRows.unshift({ id: 'eeeeeeee-0000-0000-0000-000000000001', created_by: 'u2', created_by_name: 'Dylan Harris', customer: args.p_customer, address: args.p_address, phone: args.p_phone, amount: args.p_amount, check_no: args.p_check_no, check_date: args.p_check_date, photo: null, note: args.p_note, status: 'out', remind_on: args.p_check_date, created_at: new Date().toISOString() }); return { data: 'x', error: null }; }
      return { data: null, error: null };
    };
    hh50PersistUser({ uid, username: name, email: uid + '@hero-hub.test', role });
  }, { rows: rows || rowsFx(role === 'field' ? uid : null), role, uid, name });
  await s.page.evaluate(() => { goTo('checks'); return window.hqChecks.reload(); });
  // Phones show the mockup's cards (.pgm, checked in overview_cards) and keep the laptop cards behind the "All checks"
  // row; these tests drive the laptop cards, so they are shown on phones too.
  if ((viewport.width || 0) < 1024) await s.page.addStyleTag({ content: '#checks-root > .ck-grid { display: grid !important; } #checks-root > .ck-setting { display: flex !important; } #checks-root > .pgm { display: none !important; }' });
  await wait(s.page, 500);
  return s;
}
const calls = (p) => p.evaluate(() => window.__ckCalls);
const VPX = { ...VP, wide: { width: 1440, height: 1000 } };
// Overdue fixture: out checks whose reminders passed 0, 1, 2, 4 and 7 days ago, one on time, one received.
function lateFx() {
  const base = { address: '', phone: '', photo: null, note: '', reminded_on: null, received_at: null, received_by: null, received_by_name: '', status: 'out', check_date: day(-8) };
  const mk = (id, who, name, customer, amount, over, out) => ({ ...base, id, created_by: who, created_by_name: name, customer, amount, check_no: String(100 + amount), remind_on: day(-over), created_at: ago(out) });
  return [
    mk('a0000000-0000-0000-0000-000000000001', 'u2', 'Dylan Harris', 'Carter residence', 310, 4, 6),
    mk('a0000000-0000-0000-0000-000000000002', 'u2', 'Dylan Harris', 'Gomez residence', 260, 7, 9),
    mk('a0000000-0000-0000-0000-000000000003', 'u3', 'Ryan Sheridan', 'Lee residence', 330, 1, 3),
    mk('a0000000-0000-0000-0000-000000000004', 'u3', 'Ryan Sheridan', 'Nguyen residence', 180, 0, 2),
    mk('a0000000-0000-0000-0000-000000000005', 'u9', 'Daniel James', 'Patel residence', 480, 2, 4),
    mk('a0000000-0000-0000-0000-000000000006', 'u2', 'Dylan Harris', 'Brooks residence', 300, -2, 0),
    { ...mk('a0000000-0000-0000-0000-000000000007', 'u3', 'Ryan Sheridan', 'Hillcrest Apts', 900, 3, 5), status: 'received', received_at: ago(0), received_by_name: 'Tim Cook' }
  ];
}
const overview = (p) => p.evaluate(() => {
  // Text with a space between pieces, read even where the page hides it (phones keep the laptop top hidden).
  const tx = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), a = []; let n; while ((n = w.nextNode())) a.push(n.textContent); return a.join(' ').replace(/\s+/g, ' ').trim(); };
  const t = (s) => { const e = document.querySelector(s); return e ? tx(e) : ''; };
  return {
    figs: [...document.querySelectorAll('#checks-root .ck-fig')].map(tx), top: t('#checks-root .ck-top'),
    hold: [...document.querySelectorAll('#checks-root .ck-holding .ck-hd')].map(tx), holdText: t('#checks-root .ck-holding'),
    holdBars: [...document.querySelectorAll('#checks-root .ck-hdbar i')].map(i => i.className),
    weeks: [...document.querySelectorAll('#checks-root .ck-wk')].map(w => [w.className.replace('ck-wk', '').trim(), w.textContent.trim(), w.getAttribute('data-tip')]), weeksText: t('#checks-root .ck-weeks'),
    rows: [...document.querySelectorAll('#checks-root .ck-row:not(.ck-th)')].map(tx), count: t('#checks-root .ck-count'),
    page: t('#checks-root'), hscroll: document.documentElement.scrollWidth > innerWidth + 1
  };
});
const listRows = (p) => p.$$eval('#checks-root .ck-row:not(.ck-th)', r => r.length);

const CASES = {
  async manager_list(browser) {
    for (const vp of ['phone', 'ipad', 'desktop']) {
      const s = await setup(browser, { viewport: VP[vp] });
      const p = s.page;
      const info = await p.evaluate(() => ({
        vis: getComputedStyle(document.getElementById('checks')).display !== 'none',
        rows: document.querySelectorAll('#checks-root .ck-row:not(.ck-th)').length,
        late: document.querySelectorAll('#checks-root .ck-row .ck-pill.is-late').length,
        setting: (document.querySelector('.ck-setting') || {}).textContent || '',
        summaryBtn: (document.querySelector('#checks-root .ck-top [data-ck-summary]') || {}).title || '',
        fab: !!document.querySelector('.m3-fab:not([hidden])')
      }));
      // All (this week): the three out and the one received today.
      check(info.vis && info.rows === 4 && info.late === 1, vp + ' list wrong ' + JSON.stringify(info));
      await wait(p, 800);
      const ov = await overview(p);
      check(ov.figs.some(f => /^\$1,925 Still out · 3 checks$/.test(f)) && ov.figs.some(f => /^\$240 Past the reminder · 1 check$/.test(f)) && /^\$1,150 Received this week · 1 check$/.test(ov.figs[0]), vp + ' figures ' + JSON.stringify(ov.figs));
      check(ov.hold.length === 2 && /Ryan S\. 1 check \$1,200/.test(ov.hold[0]) && /Dylan H\. 2 checks · 1 overdue \$725/.test(ov.hold[1]), vp + ' holders ' + JSON.stringify(ov.hold));
      check(ov.weeks.length === 8 && ov.weeks[7][0] === 'is-now' && /Now/.test(ov.weeks[7][1]) && /\$1,150 · 1 check/.test(ov.weeks[7][2]), vp + ' weeks ' + JSON.stringify(ov.weeks));
      check(!ov.hscroll, vp + ' scrolls sideways');
      check(/Daniel James/.test(info.setting) && /Daniel James/.test(info.summaryBtn), 'summary setting ' + info.setting + ' / ' + info.summaryBtn);
      if (vp === 'phone') check(info.fab, 'no FAB on phone');
      await p.screenshot({ path: path.join(SHOTS, 'office-' + vp + '.png') });
      await p.click('[data-ck-filter="out"]'); await wait(p, 150);
      check(await listRows(p) === 3, 'still out filter');
      check(await p.$eval('#checks-root .ck-row:not(.ck-th)', r => /Oak Ridge/.test(r.textContent)), 'overdue not first');
      await p.click('[data-ck-filter="received"]'); await wait(p, 150);
      check(await listRows(p) === 1, 'received filter');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async receive_undo(browser) {
    const s = await setup(browser, { viewport: VP.desktop });
    const p = s.page;
    await p.click('[data-ck-filter="out"]'); await wait(p, 150);
    await p.click('[data-ck-open="' + A + '"]'); await wait(p, 500);
    await p.screenshot({ path: path.join(SHOTS, 'detail-desktop.png') });
    await p.click('.m3-sheet [data-ck-remind="' + day(7) + '"]'); await wait(p, 300);
    let c = await calls(p);
    check(c.some(x => x.fn === 'hub_check_remind' && x.args.p_date === day(7)), 'remind call ' + JSON.stringify(c));
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 500);
    check(await listRows(p) === 2, 'not removed from Still out');
    await p.click('.m3-snack-a'); await wait(p, 600);
    c = await calls(p);
    check(c.some(x => x.fn === 'hub_check_receive' && !x.args.p_undo) && c.some(x => x.fn === 'hub_check_receive' && x.args.p_undo), 'receive/undo ' + JSON.stringify(c));
    check(await listRows(p) === 3, 'undo did not restore');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  // Phones: the Home-style "Checks to collect" card (js/checks.js collectHtml): the total still with techs as the
  // headline, a row per check, and the check circle marks one received with Undo in the snackbar.
  async phone_collect(browser) {
    for (const theme of ['light', 'dark']) {
      const s = await setup(browser, { viewport: VP.phone, theme, rows: lateFx() });
      const p = s.page;
      await p.evaluate(() => document.querySelectorAll('style').forEach(st => { if (/#checks-root > \.pgm \{ display: none/.test(st.textContent)) st.remove(); }));
      await wait(p, 300);
      const card = await p.evaluate(() => { const c = document.querySelector('#checks-root .pgm .ckp-list'); return c && { h: c.querySelector('.pc-h').textContent, sub: c.querySelector('.pc-s').textContent, rows: [...c.querySelectorAll('.ckp-r')].map(r => r.innerText.replace(/\s+/g, ' ').trim()), btns: c.querySelectorAll('[data-ck-receive]').length, w: c.querySelector('[data-ck-receive]').getBoundingClientRect().height }; });
      check(card && card.h === '$1,860' && /6 checks still with techs/.test(card.sub), theme + ' collect head ' + JSON.stringify(card));
      check(card.rows.length === 6 && card.btns === 6 && /^DH Gomez residence Dylan, 9 days \$260$/.test(card.rows[0]) && /Brooks residence Dylan, today \$300/.test(card.rows[5]), theme + ' collect rows ' + JSON.stringify(card.rows));
      check(card.w >= 44, theme + ' check circle under 44px: ' + card.w);
      if (theme === 'light') {
        await p.click('#checks-root .ckp-list [data-ck-popen="a0000000-0000-0000-0000-000000000003"]'); await wait(p, 500);
        check(/Lee residence/i.test(await p.$eval('.m3-sheet-h', h => h.innerText)), 'row did not open the check');
        await p.keyboard.press('Escape'); await wait(p, 400);
        await p.click('#checks-root [data-ck-receive="a0000000-0000-0000-0000-000000000003"]'); await wait(p, 600);
        let c = await calls(p);
        check(c.some(x => x.fn === 'hub_check_receive' && x.args.p_id === 'a0000000-0000-0000-0000-000000000003' && !x.args.p_undo), 'receive call ' + JSON.stringify(c));
        check(await p.$eval('#checks-root .ckp-list .pc-h', h => h.textContent) === '$1,530' && !(await p.$('#checks-root [data-ck-receive="a0000000-0000-0000-0000-000000000003"]')), 'received check still listed');
        await p.click('.m3-snack-a'); await wait(p, 700);
        c = await calls(p);
        check(c.some(x => x.fn === 'hub_check_receive' && x.args.p_undo), 'undo call ' + JSON.stringify(c));
        check(await p.$eval('#checks-root .ckp-list .pc-h', h => h.textContent) === '$1,860', 'undo did not restore the card');
      }
      await p.screenshot({ path: path.join(SHOTS, 'collect-phone-' + theme + '.png'), fullPage: true });
      check(!s.errors.length, theme + ' errors ' + s.errors.join('|')); await s.close();
    }
  },
  async tech_log(browser) {
    const s = await setup(browser, { role: 'field', uid: 'u2', name: 'Dylan Harris', viewport: VP.phone });
    const p = s.page;
    await wait(p, 800);
    const ov = await overview(p);
    // A tech sees only their own checks: $485 + $240 out, no holder list.
    check(ov.figs.some(f => /^\$725 With you · 2 checks$/.test(f)) && ov.rows.length === 3 && !(await p.$('#checks-root .ck-holding')), 'tech view ' + JSON.stringify(ov));
    await p.screenshot({ path: path.join(SHOTS, 'tech-phone.png') });
    await p.evaluate(() => window.hqLogCheck()); await wait(p, 500);
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 300);
    check(!(await calls(p)).some(x => x.fn === 'hub_check_create'), 'saved an empty check');
    await p.fill('#ck-customer', 'Greg Patel'); await p.fill('#ck-address', '9 Elm Ct'); await p.fill('#ck-amount', '$1,300.5'); await p.fill('#ck-no', '311');
    await p.screenshot({ path: path.join(SHOTS, 'log-phone.png') });
    await p.evaluate(() => { window.__ckFail = 'DUPLICATE: Check #311 from Greg Patel is already logged'; });
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 400);
    check(await p.$('.m3-sheet #ck-customer'), 'sheet closed on duplicate');
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 600);
    const c = (await calls(p)).filter(x => x.fn === 'hub_check_create');
    check(c.length === 2 && c[0].args.p_force === false && c[1].args.p_force === true && c[1].args.p_amount === 1300.5, 'create calls ' + JSON.stringify(c));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async tech_delete_and_home(browser) {
    const s = await setup(browser, { role: 'field', uid: 'u2', name: 'Dylan Harris', viewport: VP.phone });
    const p = s.page;
    await p.click('[data-ck-open="' + A + '"]'); await wait(p, 500);
    check(!(await p.$('.m3-sheet [data-ck-remind]')), 'tech sees reminder controls');
    check(!(await p.$$eval('.m3-sheet-f .m3-btn', b => b.some(x => /Mark received/i.test(x.innerText)))), 'tech can mark received');
    await p.click('.m3-sheet-f .m3-btn.is-danger'); await wait(p, 400);
    check(await listRows(p) === 2, 'not hidden on delete');
    await p.click('.m3-snack-a'); await wait(p, 300);
    check(await listRows(p) === 3, 'undo delete');
    check(!(await calls(p)).some(x => x.fn === 'hub_check_delete'), 'deleted despite Undo');
    await p.evaluate(() => goTo('home')); await wait(p, 500);
    const home = await p.$eval('#ck-home', h => h.innerText).catch(() => '');
    check(/Turn in 1 check/i.test(home), 'home card: ' + home);
    await p.screenshot({ path: path.join(SHOTS, 'home-phone.png') });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async notification_link(browser) {
    const s = await setup(browser, { viewport: VP.ipad });
    const p = s.page;
    await p.evaluate((id) => { goTo('home'); location.hash = ''; window.hqChecks.open(id); goTo('checks'); }, C); await wait(p, 800);
    const t = await p.$eval('.m3-sheet-h', h => h.innerText).catch(() => '');
    check(/Main St Offices/i.test(t), 'deep link did not open: ' + t);
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  // The laptop page: thin figures, the period switch, the list, Received by Week and Who's Holding Checks.
  async overview_cards(browser) {
    for (const [vp, theme] of [['phone', 'light'], ['wide', 'light'], ['wide', 'dark']]) {
      const s = await setup(browser, { viewport: VPX[vp], theme, rows: lateFx() });
      const p = s.page; await wait(p, 1200);
      const ov = await overview(p);
      const tag = vp + ' ' + theme + ': ';
      // Received this week: Hillcrest $900. Still out: 6 checks, $1,860. Past the reminder: 5, $1,560.
      check(/^\$900 Received this week · 1 check$/.test(ov.figs[0]) && ov.figs.includes('$1,860 Still out · 6 checks') && ov.figs.includes('$1,560 Past the reminder · 5 checks'), tag + 'figures ' + JSON.stringify(ov.figs));
      check(ov.hold.length === 3 && /^DH Dylan H\. 3 checks · 2 overdue \$870$/.test(ov.hold[0]) && /Ryan S\. 2 checks · 2 overdue \$510/.test(ov.hold[1]) && /Daniel J\. 1 check · 1 overdue \$480/.test(ov.hold[2]) && /\$1,860 out/.test(ov.holdText), tag + 'hold ' + JSON.stringify(ov.hold));
      check(ov.holdBars.every(c => c === 'is-late'), tag + 'holder bars ' + ov.holdBars);
      check(ov.rows.length === 7 && /^DH Brooks residence Dylan H\. · #400/.test(ov.rows[0]) && /Remind/.test(ov.rows[0]), tag + 'rows ' + JSON.stringify(ov.rows));
      check(ov.rows.some(r => /Gomez residence.*\$260\.00 7 days overdue/.test(r)) && ov.rows.some(r => /Nguyen residence.*\$180\.00 Overdue$/.test(r)) && ov.rows.some(r => /Hillcrest Apts.*Received$/.test(r)), tag + 'chips ' + JSON.stringify(ov.rows));
      check(!ov.hscroll, tag + 'scrolls sideways');
      check(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === theme, tag + 'theme');
      if (vp === 'phone') {
        const hero = await p.$eval('#checks .pgh', h => h.innerText.replace(/\s+/g, ' ')).catch(() => '');
        check(/\$1,860/.test(hero) && /6 checks/.test(hero) && /5 past the reminder/.test(hero), tag + 'hero ' + hero);
        await p.evaluate(() => document.querySelectorAll('style').forEach(st => { if (/#checks-root > \.pgm \{ display: none/.test(st.textContent)) st.remove(); }));
        await wait(p, 300);
        // The phone cards: a dot per check (red past the reminder) with the reminder line, then who holds them.
        const pm = await p.evaluate(() => ({ dots: [...document.querySelectorAll('#ck-pstrip .pgm-dot')].map(d => d.className.replace('pgm-dot ', '')), rem: !!document.querySelector('#ck-pstrip .pgm-rem'),
          tip: document.querySelector('#ck-ptip').textContent, hold: [...document.querySelectorAll('#checks-root .pgm-hold')].map(h => h.querySelector('.pgm-nm').textContent + ' ' + h.querySelector('.pgm-amt').textContent) }));
        check(pm.dots.length === 6 && pm.dots.filter(d => d === 'is-bad').length === 5 && pm.rem && /Tap a dot to see the check/.test(pm.tip), tag + 'phone strip ' + JSON.stringify(pm));
        check(JSON.stringify(pm.hold) === JSON.stringify(['Dylan H. · 3 $870', 'Ryan S. · 2 $510', 'Daniel J. · 1 $480']), tag + 'phone holders ' + JSON.stringify(pm.hold));
      }
      await p.screenshot({ path: path.join(SHOTS, 'overview-' + vp + '-' + theme + '.png'), fullPage: true });
      if (vp === 'wide' && theme === 'light') {
        // Period: this month, then the last 90 days, lead the figures; the list follows.
        await p.click('.ck-top [data-ck-period="month"]'); await wait(p, 200);
        let o = await overview(p);
        check(/^\$900 Received in [A-Z][a-z]+ · 1 check$/.test(o.figs[0]) && /^\$900 Received this week · 1 check$/.test(o.figs[1]), 'month figures ' + JSON.stringify(o.figs));
        check(await p.$eval('.ck-top [data-ck-period="month"]', b => b.getAttribute('aria-pressed')) === 'true', 'period not pressed');
        await p.click('.ck-top [data-ck-period="90"]'); await wait(p, 200);
        o = await overview(p);
        check(/^\$900 Received in the last 90 days · 1 check$/.test(o.figs[0]), '90 day figures ' + JSON.stringify(o.figs));
        await p.click('[data-ck-filter="overdue"]'); await wait(p, 200);
        o = await overview(p);
        check(o.rows.length === 5 && /Gomez residence/.test(o.rows[0]) && /Showing 5 of 7/.test(o.count), 'overdue filter ' + JSON.stringify(o));
        await p.click('#checks-root .ck-row:not(.ck-th)'); await wait(p, 500);
        check(/Gomez residence/i.test(await p.$eval('.m3-sheet-h', h => h.innerText)), 'row did not open the check');
        await p.keyboard.press('Escape'); await wait(p, 400);
        await p.click('.ck-top [data-ck-summary]'); await wait(p, 600);
        check(/Monday check summary/i.test(await p.$eval('.m3-sheet-h', h => h.innerText).catch(() => '')), 'Monday Summary did not open');
        await p.keyboard.press('Escape'); await wait(p, 400);
        await p.click('.ck-top [data-ck-new]'); await wait(p, 500);
        check(await p.$('.m3-sheet #ck-customer'), 'Log a Check did not open the form');
      }
      check(!s.errors.length, tag + 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async overview_empty(browser) {
    const got = rowsFx(null).filter(r => r.id === D);
    for (const [vp, theme] of [['phone', 'light'], ['wide', 'dark']]) {
      const s = await setup(browser, { viewport: VPX[vp], theme, rows: got });
      const p = s.page; await wait(p, 1200);
      const ov = await overview(p);
      // Only figures above zero: what came in. Nothing out, nothing overdue.
      check(ov.figs.length === 2 && /^\$1,150 Received this week · 1 check$/.test(ov.figs[0]) && !/Still out|Past the reminder/.test(ov.top), 'nothing out ' + JSON.stringify(ov.figs));
      check(/No one is holding a check/.test(ov.holdText) && ov.hold.length === 0, 'empty hold');
      await p.click('[data-ck-filter="out"]'); await wait(p, 150);
      check(/Every check is in/.test(await p.$eval('#checks-root .ck-listcard', e => e.textContent)), 'empty list');
      check(!ov.hscroll, 'scrolls sideways');
      await p.screenshot({ path: path.join(SHOTS, 'empty-' + vp + '-' + theme + '.png'), fullPage: true });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
    // No checks at all: one sentence instead of zeros.
    let s = await setup(browser, { viewport: VPX.wide, rows: [] });
    let ov = await overview(s.page);
    check(!ov.figs.length && /No checks yet/.test(ov.top) && ov.weeks.length === 8 && /Weekly average \$0/.test(ov.weeksText), 'no checks ' + JSON.stringify(ov));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    // Some out, none past the reminder.
    s = await setup(browser, { viewport: VP.phone, rows: rowsFx(null).filter(r => r.id !== B) });
    await wait(s.page, 900);
    ov = await overview(s.page);
    check(ov.figs.includes('$1,685 Still out · 2 checks') && !ov.figs.some(f => /Past the reminder/.test(f)), 'none overdue ' + JSON.stringify(ov.figs));
    await s.page.click('[data-ck-filter="overdue"]'); await wait(s.page, 150);
    check(/Nothing overdue/.test(await s.page.$eval('#checks-root', e => e.textContent)), 'overdue empty state');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async receive_updates_cards(browser) {
    const s = await setup(browser, { viewport: VP.desktop, rows: lateFx() });
    const p = s.page; await wait(p, 900);
    await p.click('[data-ck-filter="overdue"]'); await wait(p, 150);
    await p.click('#checks-root .ck-row:not(.ck-th)'); await wait(p, 500);
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 1400);
    const ov = await overview(p);
    check(/^\$1,160 Received this week · 2 checks$/.test(ov.figs[0]) && ov.figs.includes('$1,600 Still out · 5 checks') && ov.figs.includes('$1,300 Past the reminder · 4 checks') && /Carter residence/.test(ov.rows[0]) && ov.rows.length === 4, 'after receive ' + JSON.stringify(ov));
    check(/^DH Dylan H\. 2 checks · 1 overdue \$610$/.test(ov.hold[0]), 'holders after receive ' + JSON.stringify(ov.hold));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async widths(browser) {
    for (const w of [375, 768, 1024, 1280, 1440]) for (const role of ['admin', 'field']) {
      const s = await setup(browser, { viewport: { width: w, height: 900 }, rows: role === 'admin' ? lateFx() : lateFx().filter(r => r.created_by === 'u2'), role, uid: role === 'admin' ? 'u1' : 'u2', name: role === 'admin' ? 'Tim Cook' : 'Dylan Harris' });
      await wait(s.page, 1200);
      const bad = await s.page.evaluate(() => {
        if (document.documentElement.scrollWidth > innerWidth + 1) return 'page scrolls sideways';
        const clipped = [...document.querySelectorAll('#checks-root .ck-ch h2, #checks-root .ck-pill, #checks-root .ck-fig b, #checks-root .ck-fig small, #checks-root .ck-btn, #checks-root .ck-per button, #checks-root .ck-row .ck-amt, #checks-root .ck-hda')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1);
        const root = document.getElementById('checks-root').getBoundingClientRect();
        const out = [...document.querySelectorAll('#checks-root .ck-card, #checks-root .ck-btn, #checks-root .ck-fig')].filter(e => e.offsetParent && e.getBoundingClientRect().right > root.right + 1);
        return clipped.length ? 'clipped: ' + clipped.map(e => e.textContent).join('|') : out.length ? 'past the page edge: ' + out.map(e => e.className).join('|') : '';
      });
      check(!bad, w + ' ' + role + ': ' + bad);
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  // iPhone Duo (1000 x 703 inner screen, 453 x 667 cover screen, the status strip on the right): the hero shows what came
  // in this week, the side card what is still out; on the inner screen the list and Received by Week sit two across.
  async duo(browser) {
    for (const [w, h, inset, theme] of [[1000, 703, 84, 'light'], [1000, 703, 84, 'dark'], [453, 667, 40, 'light']]) {
      const s = await setup(browser, { viewport: { width: w, height: h }, theme, rows: lateFx() });
      const p = s.page;
      await p.evaluate(() => document.querySelectorAll('style').forEach(st => { if (/#checks-root > \.pgm \{ display: none/.test(st.textContent)) st.remove(); }));
      const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: inset, bottom: 0, left: 0 } });
      await p.evaluate(() => dispatchEvent(new Event('resize'))); await wait(p, 1200);
      const tag = w + ' ' + theme + ': ';
      const d = await p.evaluate((inset) => {
        const vis = (s) => { const e = document.querySelector(s); return !!(e && e.offsetParent && e.getBoundingClientRect().height > 0); };
        const dock = innerWidth - inset;
        const under = [...document.querySelectorAll('#checks-root .ck-card, #checks-root .pgh, #checks-root .pgh-aside, #checks-root .pc')].filter(e => e.offsetParent && e.getBoundingClientRect().right > dock + 2).map(e => e.className);
        const L = document.querySelector('#checks-root .ck-listcard').getBoundingClientRect(), W = document.querySelector('#checks-root .ck-weeks').getBoundingClientRect();
        return { side: document.body.classList.contains('hq-side'), hero: (document.querySelector('#checks-root .pgh') || {}).innerText || '', aside: (document.querySelector('#checks-root .pgh-aside') || {}).innerText || '',
          top: vis('#checks-root .ck-top'), list: vis('#checks-root .ck-listcard'), weeks: vis('#checks-root .ck-weeks'), pgm: vis('#checks-root .pgm .ckp-list'), hold: vis('#checks-root .ck-holding'),
          twoUp: Math.abs(L.top - W.top) < 2 && W.left > L.right, under, hscroll: document.documentElement.scrollWidth > innerWidth + 1 };
      }, inset);
      check(d.side, tag + 'not in Duo mode');
      check(/Received this week/.test(d.hero) && /\$900/.test(d.hero) && !/Still out/i.test(d.hero.split('\n').slice(0, 3).join(' ')), tag + 'hero ' + JSON.stringify(d.hero));
      check(/Still Out/.test(d.aside) && /\$1,860/.test(d.aside) && /5 past the reminder/.test(d.aside) && /Dylan H\./.test(d.aside), tag + 'side card ' + JSON.stringify(d.aside));
      if (w === 1000) check(!d.top && d.list && d.weeks && d.twoUp && !d.pgm && !d.hold, tag + 'inner layout ' + JSON.stringify(d));
      else check(d.pgm && !d.top, tag + 'cover layout ' + JSON.stringify(d));
      check(!d.under.length && !d.hscroll, tag + 'under the dock ' + JSON.stringify(d.under));
      await p.screenshot({ path: path.join(SHOTS, 'duo-' + w + '-' + theme + '.png') });
      check(!s.errors.length, tag + 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async dark_shots(browser) {
    const s = await setup(browser, { viewport: VP.phone, theme: 'dark' });
    await s.page.screenshot({ path: path.join(SHOTS, 'office-phone-dark.png') });
    await s.page.click('[data-ck-open="' + B + '"]'); await wait(s.page, 500);
    await s.page.screenshot({ path: path.join(SHOTS, 'detail-phone-dark.png') }); await s.close();
  }
};
module.exports = { CASES, setup, lateFx, overview, VPX };
if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); failed++; }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
