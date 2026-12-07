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
    { ...mk('a0000000-0000-0000-0000-000000000007', 'u3', 'Ryan Sheridan', 'Hillcrest Apts', 900, 3, 5), status: 'received', received_at: ago(1), received_by_name: 'Tim Cook' }
  ];
}
const overview = (p) => p.evaluate(() => {
  const t = (s) => ((document.querySelector(s) || {}).innerText || '').replace(/\s+/g, ' ').trim();
  return {
    still: t('#ck-nr'), stillHead: t('#ck-stillout .ck-r'), legend: t('#ck-stillout .ck-agl'), stillText: t('#ck-stillout'),
    segs: [...document.querySelectorAll('#aging i')].map(i => [i.className, +i.style.flexGrow]),
    past: t('#ck-od'), pastHead: t('#ck-past .ck-r'), pastText: t('#ck-past'),
    chase: [...document.querySelectorAll('#ck-chase .ck-chr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()),
    dots: document.querySelectorAll('#ck-strip .ck-dotb').length, timeText: t('#ck-time'),
    hold: [...document.querySelectorAll('#ck-hold .ck-hd')].map(r => r.innerText.replace(/\s+/g, ' ').trim()), holdText: t('#ck-holding'),
    page: t('#checks-root'), hscroll: document.documentElement.scrollWidth > innerWidth + 1
  };
});

const CASES = {
  async manager_list(browser) {
    for (const vp of ['phone', 'ipad', 'desktop']) {
      const s = await setup(browser, { viewport: VP[vp] });
      const p = s.page;
      const info = await p.evaluate(() => ({
        vis: getComputedStyle(document.getElementById('checks')).display !== 'none',
        rows: document.querySelectorAll('#checks-root .ck-row:not(.ck-th)').length,
        late: document.querySelectorAll('#checks-root .ck-pill.is-late').length,
        sum: ((document.querySelector('#ck-stillout') || {}).innerText || '') + ' | ' + ((document.querySelector('#ck-past') || {}).innerText || ''),
        month: /received this month/i.test(document.getElementById('checks-root').innerText),
        setting: (document.querySelector('.ck-setting') || {}).innerText || '',
        fab: !!document.querySelector('.m3-fab:not([hidden])')
      }));
      check(info.vis && info.rows === 3 && info.late === 1, vp + ' list wrong ' + JSON.stringify(info));
      await wait(p, 800);
      const ov = await overview(p);
      check(ov.still === '$1,925' && /3 checks/.test(ov.stillHead) && ov.past === '$240' && /1 to chase/.test(ov.pastHead), 'summary ' + JSON.stringify(ov));
      check(!info.month && !/received this month/i.test(ov.page), 'received-this-month card is back');
      check(ov.chase.length === 1 && /Oak Ridge Church/.test(ov.chase[0]) && /1d/.test(ov.chase[0]), 'chase ' + ov.chase);
      check(ov.dots === 3 && ov.hold.length === 2 && /Dylan Harris/.test(ov.hold[1]) && /Ryan Sheridan/.test(ov.hold[0]), 'strip/hold ' + JSON.stringify(ov));
      check(!ov.hscroll, vp + ' scrolls sideways');
      check(/Daniel James/.test(info.setting), 'summary setting ' + info.setting);
      if (vp === 'phone') check(info.fab, 'no FAB on phone');
      check(await p.$eval('#checks-root .ck-row:not(.ck-th)', r => /Oak Ridge/.test(r.innerText)), 'overdue not first');
      await p.screenshot({ path: path.join(SHOTS, 'office-' + vp + '.png') });
      await p.click('[data-ck-filter="received"]'); await wait(p, 150);
      check(await p.$$eval('#checks-root .ck-row:not(.ck-th)', r => r.length) === 1, 'received filter');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async receive_undo(browser) {
    const s = await setup(browser, { viewport: VP.desktop });
    const p = s.page;
    await p.click('[data-ck-open="' + A + '"]'); await wait(p, 500);
    await p.screenshot({ path: path.join(SHOTS, 'detail-desktop.png') });
    await p.click('.m3-sheet [data-ck-remind="' + day(7) + '"]'); await wait(p, 300);
    let c = await calls(p);
    check(c.some(x => x.fn === 'hub_check_remind' && x.args.p_date === day(7)), 'remind call ' + JSON.stringify(c));
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 500);
    check(await p.$$eval('#checks-root .ck-row:not(.ck-th)', r => r.length) === 2, 'not removed from Not received');
    await p.click('.m3-snack-a'); await wait(p, 600);
    c = await calls(p);
    check(c.some(x => x.fn === 'hub_check_receive' && !x.args.p_undo) && c.some(x => x.fn === 'hub_check_receive' && x.args.p_undo), 'receive/undo ' + JSON.stringify(c));
    check(await p.$$eval('#checks-root .ck-row:not(.ck-th)', r => r.length) === 3, 'undo did not restore');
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
        check(/Lee residence/.test(await p.$eval('.m3-sheet-h', h => h.innerText)), 'row did not open the check');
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
    const info = await p.evaluate(() => ({ still: (document.querySelector('#ck-stillout') || {}).innerText || '', rows: document.querySelectorAll('#checks-root .ck-row').length, strip: !!document.querySelector('#ck-time'), hold: !!document.querySelector('#ck-holding') }));
    // A tech sees only their own checks: $485 + $240 out, no team timeline or holder list.
    check(/\$725/.test(info.still) && /2 checks/.test(info.still) && /Drop them at the office/.test(info.still) && info.rows === 3 && !info.strip && !info.hold, 'tech view ' + JSON.stringify(info));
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
    check(!(await p.$$eval('.m3-sheet-f .m3-btn', b => b.some(x => /Mark received/.test(x.innerText)))), 'tech can mark received');
    await p.click('.m3-sheet-f .m3-btn.is-danger'); await wait(p, 400);
    check(await p.$$eval('#checks-root .ck-row', r => r.length) === 2, 'not hidden on delete');
    await p.click('.m3-snack-a'); await wait(p, 300);
    check(await p.$$eval('#checks-root .ck-row', r => r.length) === 3, 'undo delete');
    check(!(await calls(p)).some(x => x.fn === 'hub_check_delete'), 'deleted despite Undo');
    await p.evaluate(() => goTo('home')); await wait(p, 500);
    const home = await p.$eval('#ck-home', h => h.innerText).catch(() => '');
    check(/Turn in 1 check/.test(home), 'home card: ' + home);
    await p.screenshot({ path: path.join(SHOTS, 'home-phone.png') });
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async notification_link(browser) {
    const s = await setup(browser, { viewport: VP.ipad });
    const p = s.page;
    await p.evaluate((id) => { goTo('home'); location.hash = ''; window.hqChecks.open(id); goTo('checks'); }, C); await wait(p, 800);
    const t = await p.$eval('.m3-sheet-h', h => h.innerText).catch(() => '');
    check(/Main St Offices/.test(t), 'deep link did not open: ' + t);
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async overview_cards(browser) {
    for (const [vp, theme] of [['phone', 'light'], ['phone', 'dark'], ['wide', 'light'], ['wide', 'dark']]) {
      const s = await setup(browser, { viewport: VPX[vp], theme, rows: lateFx() });
      const p = s.page; await wait(p, 1600);
      const ov = await overview(p);
      const tag = vp + ' ' + theme + ': ';
      // Still out: 6 checks, $1,860. On time: Brooks $300. Past reminder (0-3 days): Lee 330 + Nguyen 180 + Patel 480 = $990. Way overdue (>3): Carter 310 + Gomez 260 = $570.
      check(ov.still === '$1,860' && /6 checks/.test(ov.stillHead), tag + 'still out ' + JSON.stringify(ov));
      check(JSON.stringify(ov.segs) === JSON.stringify([['ag0', 300], ['ag1', 990], ['ag2', 570]]), tag + 'aging ' + JSON.stringify(ov.segs));
      // (On phones the Still out card gives way to the page hero, so its text is read unrendered: no spaces.)
      check(/On time ?\$300/.test(ov.legend) && /Past reminder ?\$990/.test(ov.legend) && /Way overdue ?\$570/.test(ov.legend), tag + 'legend ' + ov.legend);
      if (vp === 'phone') {
        const hero = await p.$eval('#checks .pgh', h => h.innerText.replace(/\s+/g, ' ')).catch(() => '');
        check(/\$1,860/.test(hero) && /6 checks/.test(hero) && /5 past the reminder/.test(hero), tag + 'hero ' + hero);
        // The phone cards: a dot per check (red past the reminder) with the reminder line, then who holds them.
        const pm = await p.evaluate(() => ({ dots: [...document.querySelectorAll('#ck-pstrip .pgm-dot')].map(d => d.className.replace('pgm-dot ', '')), rem: !!document.querySelector('#ck-pstrip .pgm-rem'),
          tip: document.querySelector('#ck-ptip').textContent, hold: [...document.querySelectorAll('#checks-root .pgm-hold')].map(h => h.querySelector('.pgm-nm').textContent + ' ' + h.querySelector('.pgm-amt').textContent) }));
        check(pm.dots.length === 6 && pm.dots.filter(d => d === 'is-bad').length === 5 && pm.rem && /Tap a dot to see the check/.test(pm.tip), tag + 'phone strip ' + JSON.stringify(pm));
        check(JSON.stringify(pm.hold) === JSON.stringify(['Dylan H. · 3 $870', 'Ryan S. · 2 $510', 'Daniel J. · 1 $480']), tag + 'phone holders ' + JSON.stringify(pm.hold));
      }
      // Past the reminder: 5 checks, $1,560; the 3 that waited longest, with days past the reminder.
      check(ov.past === '$1,560' && /5 to chase/.test(ov.pastHead), tag + 'past ' + ov.past + ' ' + ov.pastHead);
      check(ov.chase.length === 3 && /Gomez residence.*Dylan.*7d.*\$260/.test(ov.chase[0]) && /Carter residence.*4d.*\$310/.test(ov.chase[1]) && /Patel residence.*Daniel.*2d.*\$480/.test(ov.chase[2]), tag + 'chase ' + JSON.stringify(ov.chase));
      check(await p.$$eval('#ck-chase .ck-pill', e => e.map(x => x.className).join()) === 'ck-pill is-late,ck-pill is-late,ck-pill is-wait', tag + 'chase tones');
      check(/See all 5 overdue/.test(ov.pastText), tag + 'see all ' + ov.pastText);
      check(ov.dots === 6, tag + 'dots ' + ov.dots);
      check(ov.hold.length === 3 && /^DH Dylan Harris 2 overdue · 3 checks · \$870/.test(ov.hold[0]) && /Ryan Sheridan 2 overdue · 2 checks · \$510/.test(ov.hold[1]) && /Daniel James 1 overdue · 1 check · \$480/.test(ov.hold[2]), tag + 'hold ' + JSON.stringify(ov.hold));
      check(!ov.hscroll, tag + 'scrolls sideways');
      check(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === theme, tag + 'theme');
      // Dots must not overlap each other.
      const overlap = await p.$$eval('#ck-strip .ck-dotb', ds => { const r = ds.map(d => d.getBoundingClientRect()); for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const a = r[i], b = r[j]; const dx = (a.x + a.width / 2) - (b.x + b.width / 2), dy = (a.y + a.height / 2) - (b.y + b.height / 2); if (Math.hypot(dx, dy) < (a.width + b.width) / 2 - 2) return true; } return false; });
      check(!overlap, tag + 'dots overlap');
      await p.screenshot({ path: path.join(SHOTS, 'overview-' + vp + '-' + theme + '.png'), fullPage: true });
      if (vp === 'wide' && theme === 'light') {
        await p.click('#ck-chase .ck-chr'); await wait(p, 500);
        check(/Gomez residence/.test(await p.$eval('.m3-sheet-h', h => h.innerText)), 'chase row did not open the check');
        await p.keyboard.press('Escape'); await wait(p, 400);
        await p.click('#ck-past .ck-more'); await wait(p, 200);
        check(await p.$$eval('#checks-root .ck-row:not(.ck-th)', r => r.length) === 5, 'see all overdue filter');
      }
      check(!s.errors.length, tag + 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async overview_empty(browser) {
    const got = rowsFx(null).filter(r => r.id === D);
    for (const [vp, theme] of [['phone', 'light'], ['wide', 'dark']]) {
      const s = await setup(browser, { viewport: VPX[vp], theme, rows: got });
      const p = s.page; await wait(p, 1600);
      const ov = await overview(p);
      check(ov.still === '$0' && /0 checks/.test(ov.stillHead) && /Every check is in\./.test(ov.stillText) && !ov.legend && ov.segs.length === 0, 'nothing out ' + JSON.stringify(ov));
      check(ov.past === '$0' && /0 to chase/.test(ov.pastHead) && /Nothing past the reminder\. Nice\./.test(ov.pastText) && !ov.chase.length, 'nothing overdue ' + ov.pastText);
      check(/Nothing out right now/.test(ov.timeText) && ov.dots === 0 && /No one is holding a check/.test(ov.holdText), 'empty strip/hold');
      check(/Every check is in/.test(ov.page), 'empty list');
      check(!ov.hscroll, 'scrolls sideways');
      await p.screenshot({ path: path.join(SHOTS, 'empty-' + vp + '-' + theme + '.png'), fullPage: true });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
    // Some out, none past the reminder.
    const s = await setup(browser, { viewport: VP.phone, rows: rowsFx(null).filter(r => r.id !== B) });
    await wait(s.page, 900);
    const ov = await overview(s.page);
    check(ov.still === '$1,685' && ov.past === '$0' && /Nothing past the reminder/.test(ov.pastText) && JSON.stringify(ov.segs) === '[["ag0",1685]]', 'none overdue ' + JSON.stringify(ov));
    await s.page.click('[data-ck-filter="overdue"]'); await wait(s.page, 150);
    check(/Nothing overdue/.test(await s.page.$eval('#checks-root', e => e.innerText)), 'overdue empty state');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async receive_updates_cards(browser) {
    const s = await setup(browser, { viewport: VP.desktop, rows: lateFx() });
    const p = s.page; await wait(p, 900);
    await p.click('#ck-chase .ck-chr'); await wait(p, 500);
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 1400);
    const ov = await overview(p);
    check(ov.still === '$1,600' && ov.past === '$1,300' && /4 to chase/.test(ov.pastHead) && /Carter residence/.test(ov.chase[0]) && ov.dots === 5, 'after receive ' + JSON.stringify(ov));
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async widths(browser) {
    for (const w of [375, 768, 1024, 1280]) {
      const s = await setup(browser, { viewport: { width: w, height: 900 }, rows: lateFx() });
      await wait(s.page, 1200);
      const bad = await s.page.evaluate(() => {
        if (document.documentElement.scrollWidth > innerWidth + 1) return 'page scrolls sideways';
        const clipped = [...document.querySelectorAll('#checks-root .ck-ch h3, #checks-root .ck-pill, #checks-root .ck-agl span, #checks-root .ck-hdt > span')].filter(e => e.scrollWidth > e.clientWidth + 1);
        return clipped.length ? 'clipped: ' + clipped.map(e => e.innerText).join('|') : '';
      });
      check(!bad, w + ': ' + bad);
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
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
