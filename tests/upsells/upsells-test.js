// Upsells page (js/upsells.js) and the Hero Club home-size picker (js/app.js), against a faked database.
// Run from the repo root: BASE=http://127.0.0.1:8804/ node tests/upsells/upsells-test.js [case,...]
const { chromium } = require('playwright');
const path = require('path');
const { signedInPage, VP } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const wait = (p, ms) => p.waitForTimeout(ms);
const WIDE = { width: 1440, height: 1000 };
const STAFF = [
  { user_id: 'u1', display_name: 'Tim Cook', role: 'admin', active: true, email: 'tim@hero-hub.test' },
  { user_id: 'u2', display_name: 'Dylan Harris', role: 'field', active: true, email: 'dylan@hero-hub.test' },
  { user_id: 'u3', display_name: 'Ryan Sheridan', role: 'field', active: true, email: 'ryan@hero-hub.test' }
];
const NAMES = { u1: 'Tim Cook', u2: 'Dylan Harris', u3: 'Ryan Sheridan' };
// A date on day d of the month n months from now (n <= 0).
function md(n, d) { const t = new Date(); const x = new Date(t.getFullYear(), t.getMonth() + n, d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
const mkey = (n) => md(n, 1).slice(0, 7);
const mkeyNow = () => mkey(0);
let seq = 0;
function up(n, uid, service, amount, status, extra) {
  seq++;
  const date = md(n, 1);
  return { id: 'up-' + String(seq).padStart(3, '0'), created_by: uid, created_by_name: NAMES[uid], created_at: date + 'T15:00:00Z',
    data: Object.assign({ staff_id: uid, employee: NAMES[uid], service, amount, customer: 'Customer ' + seq, address: seq + ' Oak St, Durham', date, rate: 0.1, status }, extra || {}) };
}
// This month (manager view): approved $580 (Screen detailing 2 x = $300, House washing $280); 2 waiting; 1 declined.
// Months -1..-5 approved: $700, $400, $0, $1,000, $80. Month -6 ($9,999) is outside the 6-month window.
function fixtures() {
  seq = 0;
  return [
    up(0, 'u2', 'Screen detailing', 175, 'approved'),
    up(0, 'u3', 'Gutter cleaning', 240, 'submitted', { notes: 'Back of house' }),
    up(0, 'u2', 'Screen detailing', 125, 'approved'),
    up(0, 'u3', 'House washing', 280, 'approved'),
    up(0, 'u2', 'Interior windows', 90, 'declined', { managerNote: 'Already on the invoice' }),
    up(0, 'u2', 'Solar panels', 60, 'submitted'),
    up(-1, 'u2', 'Roof washing', 500, 'approved'),
    up(-1, 'u3', 'Skylights', 200, 'approved'),
    up(-1, 'u3', 'Pressure washing', 150, 'submitted'),
    up(-2, 'u3', 'Gutter cleaning', 400, 'approved'),
    up(-4, 'u2', 'Roof washing', 1000, 'approved'),
    up(-5, 'u2', 'Sill detailing', 80, 'approved'),
    up(-6, 'u2', 'Roof washing', 9999, 'approved')
  ];
}

async function setup(browser, { role = 'admin', uid = 'u1', viewport = VP.phone, theme = null, rows = null, view = null, goals = null } = {}) {
  const init = view ? new Function("try{localStorage.setItem('hq-up-view','" + view + "')}catch(e){}") : null;
  const s = await signedInPage(browser, { role, viewport, theme, init, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
  await s.page.evaluate(({ rows, role, uid, name, goals }) => {
    // The database only returns a tech's own rows (row-level security); managers get everyone's.
    window.__upRows = rows.filter(r => role !== 'field' || r.created_by === uid || r.data.staff_id === uid);
    window.__upCalls = [];
    const orig = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t !== 'hub_upsells') return orig(t);
      const call = { ops: [] }; window.__upCalls.push(call);
      const q = {};
      ['select', 'order', 'limit', 'eq'].forEach(k => { q[k] = (...a) => { call.ops.push([k].concat(a)); return q; }; });
      q.update = (v) => { call.write = 'update'; call.values = JSON.parse(JSON.stringify(v)); return q; };
      q.insert = (v) => { call.write = 'insert'; call.values = JSON.parse(JSON.stringify(v)); return q; };
      q.delete = () => { call.write = 'delete'; return q; };
      const run = () => {
        const id = (call.ops.find(o => o[0] === 'eq' && o[1] === 'id') || [])[2];
        if (call.write === 'update') { window.__upRows.filter(r => r.id === id).forEach(r => { r.data = call.values.data; }); return { data: null, error: null }; }
        if (call.write === 'delete') { window.__upRows = window.__upRows.filter(r => r.id !== id); return { data: null, error: null }; }
        if (call.write === 'insert') { window.__upRows.unshift({ id: call.values.id, data: call.values.data, created_by: uid, created_by_name: name, created_at: new Date().toISOString() }); return { data: null, error: null }; }
        let out = window.__upRows.slice();
        const st = call.ops.find(o => o[0] === 'eq' && o[1] === 'data->>status');
        if (st) out = out.filter(r => r.data.status === st[2]);
        out.sort((a, b) => a.created_at < b.created_at ? 1 : -1);
        return { data: JSON.parse(JSON.stringify(out)), error: null };
      };
      q.then = (res, rej) => Promise.resolve(run()).then(res, rej);
      return q;
    };
    // Team goal (hub_upsell_goal / _save): goals carry forward; sold counts the whole team's approved rows.
    window.__allUp = rows; window.__goals = goals || {}; window.__goalCalls = [];
    const origRpc = HubDB.client.rpc;
    const goalFor = (m) => {
      const ks = Object.keys(window.__goals).filter(k => k <= m).sort();
      const k = ks[ks.length - 1];
      const sold = window.__allUp.filter(r => r.data.status === 'approved' && String(r.data.date).slice(0, 7) === m).reduce((t, r) => t + Number(r.data.amount), 0);
      return { month: m, goal: k ? window.__goals[k] : null, set_in: k || null, sold, count: 0 };
    };
    HubDB.client.rpc = async (fn, args) => {
      if (fn === 'hub_upsell_goal') { window.__goalCalls.push([fn, args]); return { data: goalFor(args.p_month), error: null }; }
      if (fn === 'hub_upsell_goal_save') {
        window.__goalCalls.push([fn, args]);
        if (role === 'field') return { data: null, error: { message: 'Only managers can set the upsell goal.' } };
        if (args.p_amount == null) delete window.__goals[args.p_month]; else window.__goals[args.p_month] = args.p_amount;
        return { data: goalFor(args.p_month), error: null };
      }
      // The products RPCs: every new upsell and every status change goes through them now.
      window.__rpcCalls = window.__rpcCalls || [];
      if (fn === 'hub_upsell_log') {
        window.__rpcCalls.push([fn, args]);
        const d = Object.assign({}, args.p_data, { status: role === 'field' ? 'submitted' : 'approved', rate: 0.10 });
        const id = 'ms-t' + window.__rpcCalls.length;
        window.__allUp.push({ id, data: d, created_by: uid, created_by_name: name, created_at: new Date().toISOString() });
        return { data: id, error: null };
      }
      if (fn === 'hub_upsell_status') {
        window.__rpcCalls.push([fn, args]);
        const r = window.__allUp.find(x => x.id === args.p_id);
        if (r) { r.data.status = args.p_status; if (args.p_status === 'submitted') { delete r.data.decidedBy; delete r.data.decidedByName; } else { r.data.decidedBy = uid; r.data.decidedByName = name; } }
        return { data: null, error: null };
      }
      if (fn === 'hub_upsell_delete') { window.__rpcCalls.push([fn, args]); window.__allUp = window.__allUp.filter(x => x.id !== args.p_id); return { data: null, error: null }; }
      return origRpc(fn, args);
    };
    hh50PersistUser({ uid, username: name, email: uid + '@hero-hub.test', role });
  }, { rows: rows || fixtures(), role, uid, name: NAMES[uid], goals });
  await s.page.evaluate(() => goTo('upsells'));
  // Phones open on the page hero and the mockup's cards (.pgm, checked in manager_selling); the laptop cards sit behind
  // the "All upsells" row (css/pgx-money.css). The cases below drive the laptop cards, so show them here.
  if ((viewport.width || 0) < 1024) await s.page.addStyleTag({ content: '#up-body > .up-month { display: flex !important; } #up-body > .up-grid { display: grid !important; } #up-body .up-sum { display: grid !important; } #up-body > .pgm { display: none !important; }' });
  await wait(s.page, 1700);
  return s;
}
const txt = (p, sel) => p.$eval(sel, e => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
// Full-page shots resize the page, which restarts entrance animations; freeze them first (after they have run).
async function shot(p, name) { await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' }); await p.screenshot({ path: path.join(SHOTS, name), fullPage: true }); }
const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function typeRows(p) {
  return p.$$eval('#up-viz .up-tr', rs => rs.map(r => ({ name: r.querySelector('.up-tn').firstChild.textContent, n: r.querySelector('.up-tn span').textContent.replace(/[^\d]/g, ''), amt: r.querySelector('b').textContent, w: r.querySelector('.up-track i').style.getPropertyValue('--w') })));
}
async function monthBars(p) {
  return p.$$eval('#up-viz .up-mc', bs => bs.map(b => ({ k: b.getAttribute('data-up-goto'), v: b.querySelector('b').textContent, h: b.querySelector('i').style.getPropertyValue('--h'), now: b.classList.contains('is-now') })));
}
// Nothing overlaps or gets cut off inside the cards.
async function layoutOk(p) {
  return p.evaluate(() => {
    const bad = [];
    document.querySelectorAll('#up-body .up-card').forEach(c => {
      const r = c.getBoundingClientRect();
      c.querySelectorAll('button, b, .up-pill, .up-tn, strong').forEach(e => { const q = e.getBoundingClientRect(); if (q.width && (q.right > r.right + 1 || q.left < r.left - 1)) bad.push(e.className || e.tagName); });
    });
    document.querySelectorAll('#up-body .up-seg button, .up-pill, .up-acts button').forEach(b => { if (b.scrollWidth > b.clientWidth + 1) bad.push('squeezed ' + b.textContent); });
    return bad;
  });
}

// Phones have no summary card: the page hero is the one place for commission, sold, the goal and the counts (8.76.2).
const isPhone = (p) => p.viewportSize().width < 1024;
const goalSel = (p) => isPhone(p) ? '#up-hgoal' : '#up-goal';
const goalTxt = (p) => txt(p, goalSel(p));
const sumTxt = async (p) => isPhone(p) ? (await txt(p, '#up-hn')) + ' ' + (await txt(p, '#upsells .pgh')) : txt(p, '.up-sum');
const CASES = {
  // Managers: goal carried from last month, split by tech; edit it in a sheet; By month shows a dash per goal month.
  async goal_manager(browser) {
    for (const [vp, theme] of [[VP.phone, 'light'], [WIDE, 'dark']]) {
      const tag = vp.width + '-' + theme;
      const s = await setup(browser, { viewport: vp, theme, goals: { [mkey(-1)]: 1000 } });
      const p = s.page;
      let g = await goalTxt(p);
      if (vp === VP.phone) {
        check(/\$580 sold/.test(g) && /Goal \$1,000/.test(g) && /\$420 to go/.test(g), tag + ' hero goal text: ' + g);
        check(!(await p.$('#up-goal')) && !(await p.$('.up-sum')), tag + ' summary card drawn under the hero');
        await shot(p, 'goal-manager-phone.png');
        await p.click('#up-hgoal[data-up-goal-edit]'); await wait(p, 400);
      } else {
        check(/\$580 of \$1,000/.test(g) && /58%/.test(g) && /\$420 to go/.test(g), tag + ' goal text: ' + g);
        check(/Dylan/.test(g) && /Ryan/.test(g), tag + ' legend: ' + g);
        check(await p.$$eval('#up-goal .up-goal-bar > i', is => is.length) === 2, tag + ' two tech segments');
        await p.click('#up-goal [data-up-goal-edit]'); await wait(p, 400);
      }
      check(/Edit team goal/.test(await txt(p, '.m3-sheet')), tag + ' sheet title');
      check(/comes from/.test(await txt(p, '.m3-sheet')), tag + ' sheet says where the goal comes from');
      check(!(await p.$('.m3-sheet .m3-btn:text("Clear goal")')), tag + ' clear offered for an inherited goal');
      await p.fill('#up-goal-amt', 'abc');
      await p.click('.m3-sheet .m3-btn:text("Save goal")'); await wait(p, 300);
      check(await p.$('.m3-sheet .m3-field.is-bad'), tag + ' bad amount not flagged');
      check(!(await p.evaluate(() => window.__goalCalls.some(c => c[0] === 'hub_upsell_goal_save'))), tag + ' saved a bad amount');
      await p.fill('#up-goal-amt', '$500'); await p.click('.m3-sheet .m3-btn:text("Save goal")'); await wait(p, 900);
      const save = await p.evaluate(() => window.__goalCalls.filter(c => c[0] === 'hub_upsell_goal_save'));
      check(save.length === 1 && save[0][1].p_month === mkeyNow() && save[0][1].p_amount === 500, tag + ' save call ' + JSON.stringify(save));
      g = await goalTxt(p);
      check(/Goal hit/.test(g) && /\$80 over/.test(g) && (vp === VP.phone || await p.$('#up-goal .up-goal-mark')), tag + ' hit state: ' + g);
      await p.click('#up-body [data-up-view="month"]'); await wait(p, 1200);
      const ticks = await p.$$eval('#up-viz .up-gtick:not(.is-key)', t => t.length);
      check(ticks === 2, tag + ' goal dashes ' + ticks);
      check(/goal hit in 1 month of these 6/.test(await txt(p, '#up-viz')), tag + ' goal note: ' + await txt(p, '#up-viz .up-gnote'));
      check((await layoutOk(p)).length === 0 && await noHScroll(p), tag + ' layout ' + (await layoutOk(p)).join(','));
      await shot(p, 'goal-manager-' + tag + '.png');
      check(!s.errors.length, tag + ' errors ' + s.errors.join('|')); await s.close();
    }
  },

  // No goal: managers get "Set a goal"; techs see nothing. With a goal, a tech sees the team total and their part, no Edit.
  async goal_none_and_tech(browser) {
    let s = await setup(browser, { viewport: WIDE });
    check(/No team goal/.test(await goalTxt(s.page)) && await s.page.$('#up-goal [data-up-goal-edit]'), 'manager without goal');
    await s.page.click('#up-goal [data-up-goal-edit]'); await wait(s.page, 400);
    check(/Set a team goal/.test(await txt(s.page, '.m3-sheet')), 'set sheet title');
    await s.page.fill('#up-goal-amt', '3,000'); await s.page.click('.m3-sheet .m3-btn:text("Save goal")'); await wait(s.page, 900);
    check(/\$580 of \$3,000/.test(await goalTxt(s.page)), 'after set: ' + await goalTxt(s.page));
    await s.page.click('#up-goal [data-up-goal-edit]'); await wait(s.page, 400);
    await s.page.click('.m3-sheet .m3-btn:text("Clear goal")'); await wait(s.page, 900);
    check(/No team goal/.test(await goalTxt(s.page)), 'clear did not clear');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();

    s = await setup(browser, { role: 'field', uid: 'u3', viewport: VP.phone });
    check(/No goal set/.test(await goalTxt(s.page)) && !(await s.page.$('[data-up-goal-edit]')), 'tech sees no goal and no way to set one: ' + await goalTxt(s.page));
    await s.close();
    s = await setup(browser, { role: 'field', uid: 'u2', viewport: VP.phone, theme: 'dark', goals: { [mkey(0)]: 1000 } });
    const g = await goalTxt(s.page);
    check(/\$580 sold/.test(g) && /Goal \$1,000/.test(g) && /\$420 to go/.test(g), 'tech goal: ' + g);
    check(!(await s.page.$('[data-up-goal-edit]')), 'tech can edit the goal');
    await shot(s.page, 'goal-tech-phone-dark.png');
    await s.page.click('#up-body [data-up-view="month"]'); await wait(s.page, 900);
    check(!(await s.page.$('#up-viz .up-gtick')), 'tech sees team goal dashes on their own bars');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },

  // One log button: the floating one on phones (header button hidden); the header one on desktop.
  async one_log_button(browser) {
    for (const [vp, want] of [[VP.phone, 'fab'], [WIDE, 'top']]) {
      const s = await setup(browser, { viewport: vp });
      const r = await s.page.evaluate(() => {
        const vis = (e) => !!e && !e.hidden && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
        return { top: vis(document.querySelector('.up-log-top')), fab: vis(document.querySelector('.m3-fab')) };
      });
      check(want === 'fab' ? (r.fab && !r.top) : (r.top && !r.fab), vp.width + ' log buttons ' + JSON.stringify(r));
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },

  // By type / By month switching with numbers computed from the approved rows, for a manager.
  async manager_selling(browser) {
    for (const [vp, theme] of [[VP.phone, 'light'], [WIDE, 'light'], [VP.phone, 'dark'], [WIDE, 'dark']]) {
      const tag = vp.width + ' ' + theme;
      const s = await setup(browser, { viewport: vp, theme });
      const p = s.page;
      check(await p.evaluate(t => document.documentElement.getAttribute('data-theme') === t, theme), tag + ' theme');
      const sum = await sumTxt(p);
      check(/Commission owed/.test(sum) && /\$58(\.00)?(?!\d)/.test(sum) && /\$580 sold/.test(sum) && /3 approved/.test(sum) && /3 waiting/.test(sum), tag + ' summary ' + sum);
      // Said once: on phones the hero holds it and no summary card is drawn; on laptops there is no hero.
      const heroShown = await p.$eval('#upsells .pgh', e => !!e.getClientRects().length).catch(() => false);
      check(vp.width < 1024 ? heroShown && !(await p.$('.up-sum')) : !heroShown && !!(await p.$('.up-sum')), tag + ' summary should show once');
      if (vp.width < 1024) {
        const hero = await txt(p, '#upsells .pgh');
        check(/Commission owed/.test(hero) && await txt(p, '#up-hn') === '$58' && /\$580 sold/.test(hero) && /Set a goal|Goal \$/.test(hero), tag + ' hero ' + hero);
        // The phone cards (Home style): what's waiting on the manager, its total as the headline, with Approve on each
        // row; then who sold what this month, the approved total as the headline.
        const pm = await p.$$eval('#up-body .pgm .pc', cs => cs.map(c => c.textContent.replace(/\s+/g, ' ').trim()));
        const ph = await p.$$eval('#up-body .pgm .pc .pc-h', hs => hs.map(h => h.textContent.replace(/\s+/g, ' ').trim()));
        check(/^Waiting on you/.test(pm[0]) && ph[0] === '$450 waiting' && /3 upsells to approve/.test(pm[0]) && (pm[0].match(/Approve/g) || []).length === 3
          && /^Sold by tech, this month/.test(pm[1]) && ph[1] === '$580 approved' && /Dylan H\.\$300/.test(pm[1]) && /Ryan S\.\$280/.test(pm[1]), tag + ' phone cards ' + JSON.stringify(pm));
      }
      check(!(await p.$('[data-up-view="day"], .up-days')), tag + ' a by-day view is on the page');
      const t = await typeRows(p);
      check(JSON.stringify(t.map(r => [r.name, r.n, r.amt])) === JSON.stringify([['Screen detailing', '2', '$300'], ['House washing', '1', '$280']]), tag + ' by type ' + JSON.stringify(t));
      check(t[0].w === '1.0000' && Math.abs(parseFloat(t[1].w) - 280 / 300) < 0.001, tag + ' bar widths ' + JSON.stringify(t));
      check(/Screen detailing is 52% of/.test(await txt(p, '#up-viz .up-vnote')), tag + ' top seller note');
      if (theme === 'light') await shot(p, 'manager-type-' + vp.width + '.png');
      await p.click('[data-up-view="month"]'); await wait(p, 900);
      check(await p.$eval('[data-up-view="month"]', b => b.getAttribute('aria-selected') === 'true'), tag + ' tab state');
      const m = await monthBars(p);
      check(m.length === 6 && m[5].k === mkey(0) && m[0].k === mkey(-5) && m[5].now, tag + ' month keys ' + JSON.stringify(m));
      check(JSON.stringify(m.map(x => x.v)) === JSON.stringify(['$80', '$1.0k', '$0', '$400', '$700', '$580']), tag + ' month values ' + JSON.stringify(m));
      check(m[1].h === '100.00%' && m[2].h === '0.00%' && m[5].h === '58.00%', tag + ' bar heights ' + JSON.stringify(m));
      check(!(await p.$('#up-viz .up-goal, #up-viz .gl')), tag + ' goal line without a goal setting');
      check(/Best month/.test(await txt(p, '#up-viz .up-vnote')) && /\$1,000/.test(await txt(p, '#up-viz .up-vnote')), tag + ' best month note');
      await shot(p, 'manager-month-' + vp.width + '-' + theme + '.png');
      check(await noHScroll(p), tag + ' sideways scroll');
      const bad = await layoutOk(p); check(!bad.length, tag + ' layout ' + bad.join(','));
      // the choice sticks across a re-render, and going back to By type works
      await p.click('[data-up-filter="approved"]'); await wait(p, 300);
      check(await p.$('#up-viz .up-months'), tag + ' view lost on re-render');
      await p.click('[data-up-view="type"]'); await wait(p, 500);
      check((await typeRows(p)).length === 2, tag + ' back to by type');
      check(!s.errors.length, tag + ' errors ' + s.errors.join('|')); await s.close();
    }
  },
  // A month with nothing logged: one empty card (no What's selling / Payroll / list), the summary and goal strip stay,
  // waiting rows from other months are still pointed out; clicking a month bar jumps there.
  async empty_month(browser) {
    const lm = (k) => new Date(k + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long' });
    for (const vp of [VP.phone, WIDE]) {
      const s = await setup(browser, { viewport: vp, view: 'month' });
      const p = s.page;
      await p.click('#up-viz .up-mc[data-up-goto="' + mkey(-3) + '"]'); await wait(p, 600);
      check(await p.$eval('.up-month strong', e => e.textContent) === new Date(mkey(-3) + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), 'month jump');
      check(!(await p.$('.up-sell')) && !(await p.$('.up-pay')) && !(await p.$('.up-all')), 'empty month still shows the three cards');
      check(await p.$$eval('#up-body .hq-empty', l => l.length) === 1, 'more than one empty state');
      const none = await txt(p, '.up-none');
      check(new RegExp('No upsells in ' + lm(mkey(-3)) + '(?! yet)').test(none) && /When a tech logs an upsell it shows up here for you to approve\./.test(none), 'empty card ' + none);
      // One Log button on screen: in the card on desktop, the floating button on phones.
      const logBtns = await p.evaluate(() => [...document.querySelectorAll('.up-none .hq-empty-btn, .m3-fab')].filter(e => !e.hidden && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').length);
      check(logBtns === 1, 'expected one Log button, saw ' + logBtns);
      check(/\$0(\.00)?(?!\d)/.test(await sumTxt(p)), 'summary not zero');
      check(/Set a goal/.test(await sumTxt(p)), 'goal strip missing for managers');
      // waiting rows from other months are pointed out, and the link goes there
      check(/3 more upsells waiting from other months/.test(await txt(p, '.up-none .up-elsewhere')), 'elsewhere note ' + await txt(p, '.up-elsewhere'));
      if (vp === WIDE) {
        const [a, c] = await p.$$eval('.up-sum, .up-none', l => l.map(e => e.getBoundingClientRect()).map(r => ({ top: Math.round(r.top), h: Math.round(r.height) })));
        check(a.top === c.top && a.h === c.h, 'desktop: empty card not beside the summary ' + JSON.stringify([a, c]));
      }
      check(await noHScroll(p), 'sideways scroll');
      await shot(p, 'empty-month-' + vp.width + '.png');
      await p.click('.up-none [data-up-wait]'); await wait(p, 400);
      check(await p.$('.up-all .up-list') && await p.$('.up-sell #up-viz .up-months'), 'months with data look as before (month view kept)');
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
    // Nobody has logged anything: no banner; techs get their own line. This month reads "yet".
    for (const [role, uid, vp, theme] of [['admin', 'u1', WIDE, 'light'], ['field', 'u2', VP.phone, 'dark']]) {
      const s = await setup(browser, { role, uid, viewport: vp, theme, rows: [] });
      const p = s.page;
      const none = await txt(p, '.up-none');
      check(new RegExp('No upsells in ' + lm(mkeyNow()) + ' yet').test(none), role + ' title ' + none);
      check(role === 'field' ? /Log one after a job and your manager approves it\./.test(none) : /for you to approve/.test(none), role + ' line ' + none);
      check(!(await p.$('.up-elsewhere')) && !(await p.$('.up-sell')) && !(await p.$('.up-all')), role + ' extra cards');
      check(await p.$$eval('#up-body .hq-empty', l => l.length) === 1, role + ' more than one empty state');
      await p.click(vp === VP.phone ? '.m3-fab' : '.up-none .hq-empty-btn'); if (await p.$('.hq-sd-i.is-page')) { await wait(p, 250); await p.click('.hq-sd-i.is-page'); } await wait(p, 400);
      check(await p.$('.up-dialog-card'), role + ' log dialog did not open');
      check(await noHScroll(p), role + ' sideways scroll');
      check(!s.errors.length, role + ' errors ' + s.errors.join('|')); await s.close();
    }
  },
  // A tech sees only their own numbers, no payroll and no approve buttons.
  async field_role(browser) {
    for (const [vp, theme] of [[VP.phone, 'light'], [WIDE, 'dark']]) {
      const s = await setup(browser, { role: 'field', uid: 'u2', viewport: vp, theme });
      const p = s.page;
      const sum = await sumTxt(p);
      check(/You’ve earned/.test(sum) && /\$30(\.00)?(?!\d)/.test(sum) && /\$300 sold/.test(sum) && /2 approved/.test(sum) && /1 waiting/.test(sum), 'tech summary ' + sum);
      check(!(await p.$('.up-pay')) && !(await p.$('[data-up-set]')), 'tech sees payroll or decisions');
      const t = await typeRows(p);
      check(t.length === 1 && t[0].name === 'Screen detailing' && t[0].amt === '$300', 'tech by type ' + JSON.stringify(t));
      check(/Your upsells/.test(await txt(p, '.up-all')) && /Waiting for a manager/.test(await txt(p, '.up-all')), 'tech list');
      check(await p.$$eval('.up-all .up-item', l => l.length) === 4, 'tech list count');
      check(await p.$$eval('.up-del', l => l.length) === 1, 'tech can delete only the waiting one');
      await shot(p, 'tech-type-' + vp.width + '-' + theme + '.png');
      await p.click('[data-up-view="month"]'); await wait(p, 900);
      const m = await monthBars(p);
      check(JSON.stringify(m.map(x => x.v)) === JSON.stringify(['$80', '$1.0k', '$0', '$0', '$500', '$300']), 'tech months ' + JSON.stringify(m));
      await shot(p, 'tech-month-' + vp.width + '-' + theme + '.png');
      check(await noHScroll(p), 'sideways scroll');
      const bad = await layoutOk(p); check(!bad.length, 'layout ' + bad.join(','));
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  // Approve and decline from the list, and the numbers follow.
  async manager_decide(browser) {
    const s = await setup(browser, { viewport: VP.phone });
    const p = s.page;
    const first = await p.$eval('.up-all .up-item', li => li.className);
    check(/is-submitted/.test(first), 'waiting not first: ' + first);
    await p.click('.up-all [data-up-set="approved"]'); await wait(p, 900);
    const upd = await p.evaluate(() => (window.__rpcCalls || []).filter(c => c[0] === 'hub_upsell_status').map(c => c[1]));
    check(upd.length === 1 && upd[0].p_status === 'approved', 'approve write ' + JSON.stringify(upd));
    const sum = await sumTxt(p);
    check(/2 waiting/.test(sum) && /4 approved/.test(sum), 'after approve ' + sum);
    await p.click('.up-all [data-up-set="declined"]'); await wait(p, 900);
    const upd2 = await p.evaluate(() => (window.__rpcCalls || []).filter(c => c[0] === 'hub_upsell_status').map(c => c[1]));
    check(upd2.length === 2 && upd2[1].p_status === 'declined', 'decline write');
    check(/1 waiting/.test(await sumTxt(p)), 'after decline');
    await p.click('[data-up-filter="approved"]'); await wait(p, 300);
    check(await p.$$eval('.up-all .up-item', l => l.every(x => x.classList.contains('is-approved'))), 'approved filter');
    await p.click('.up-all .up-undo'); await wait(p, 900);
    check(/2 waiting/.test(await sumTxt(p)), 'undo approval');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  // A tech logs one; it lands in the list as waiting.
  async log_upsell(browser) {
    const s = await setup(browser, { role: 'field', uid: 'u2', viewport: VP.phone });
    const p = s.page;
    await p.evaluate(() => hqUpsellLog()); await wait(p, 300);
    await p.selectOption('#up-svc', 'Skylights'); await p.fill('#up-amt', '150'); await p.fill('#up-cust', 'Greg Patel'); await p.fill('#up-addr', '9 Elm Ct');
    await p.click('#up-dialog [data-save]'); await wait(p, 600);
    const ins = await p.evaluate(() => (window.__rpcCalls || []).filter(c => c[0] === 'hub_upsell_log').map(c => c[1].p_data));
    check(ins.length === 1 && ins[0].service === 'Skylights' && ins[0].amount === 150, 'log ' + JSON.stringify(ins));
    check(/2 waiting/.test(await sumTxt(p)), 'waiting count after log');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  // Hero Club: the home-size picker shows the three house drawings; the picked one is a filled blue tile.
  async heroclub_sizes(browser) {
    for (const [vp, theme] of [[VP.phone, 'light'], [WIDE, 'light'], [VP.phone, 'dark'], [WIDE, 'dark']]) {
      const tag = vp.width + ' ' + theme;
      // The previous Hero Club page (?heroclub=old); tests/heroclub/rheroclub-test.js tests the React one.
      const s = await signedInPage(browser, { viewport: vp, theme, init: () => { try { localStorage.setItem('hq-heroclub', 'old'); } catch (e) {} }, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
      const p = s.page;
      await p.evaluate(() => { goTo('heroclub'); }); await wait(p, 700);
      // Phones: the sales tool opens from the last row, under the mockup's Home size and Visits a year cards.
      if (vp.width < 1024) {
        // The blue card shows all three plans; the picked tier's tile is pressed.
        const ph = await p.evaluate(() => ({ price: document.querySelector('#hc-hero [data-hc-htier][aria-pressed="true"] .hc-htv').textContent, on:[...document.querySelectorAll('#hc-pgm [aria-checked="true"], #hc-pgm [aria-pressed="true"]')].map(b => b.textContent) }));
        check(ph.price === '$54' && JSON.stringify(ph.on) === JSON.stringify(['SmallUnder 2,500 sq ftfrom $54', '2 visits']), tag + ' phone default ' + JSON.stringify(ph));
        await p.click('#hc-pgm [data-hc-psize="medium"]'); await p.click('#hc-pgm [data-hc-ptier="gold"]'); await wait(p, 900);
        check(await p.$eval('#hc-hero [data-hc-htier="gold"][aria-pressed="true"] .hc-htv', e => e.textContent) === '$170' && /Gold saves 22% vs\. booking each visit/.test(await p.$eval('#hc-hs', e => e.textContent)), tag + ' phone medium gold');
        // tapping a plan tile in the blue card picks that tier in Visits a year too
        await p.click('#hc-hero [data-hc-htier="silver"]'); await wait(p, 900);
        check(await p.$eval('#hc-pgm [data-hc-ptier="silver"]', e => e.getAttribute('aria-pressed')) === 'true' && /Silver saves 13%/.test(await p.$eval('#hc-hs', e => e.textContent)), tag + ' phone tile picks tier');
        await p.click('#hc-pgm [data-hc-pmore]'); await wait(p, 300);
      }
      const info = await p.$$eval('#step1 .size-card', cs => cs.map(c => ({ svg: !!c.querySelector('.hc-szi svg'), paths: Array.from(c.querySelectorAll('.hc-szi svg path')).reduce((t, x) => t + (x.getAttribute('d').match(/[MLHVZz]/g) || []).length, 0), b: c.querySelectorAll('.hc-szi svg .b').length, gr: c.querySelectorAll('.hc-szi svg .gr').length, role: c.getAttribute('role'), price: (c.querySelector('.hc-sz-from') || {}).textContent || '' })));
      check(info.length === 3 && info.every(i => i.svg && i.b === 1 && i.gr === 1 && i.role === 'radio'), tag + ' icons ' + JSON.stringify(info));
      check(info[0].paths < info[1].paths && info[1].paths < info[2].paths, tag + ' houses grow with size ' + JSON.stringify(info));
      check(info[0].price === 'From $54/mo' && info[1].price === 'From $71/mo' && info[2].price === 'Custom price', tag + ' prices ' + JSON.stringify(info));
      const op = await p.$eval('#step1 .size-card .hc-szi svg .b', e => getComputedStyle(e).opacity);
      check(Math.abs(parseFloat(op) - 0.32) < 0.01, tag + ' .b opacity ' + op);
      await p.click('#step1 .size-card:nth-child(2)'); await wait(p, 500);
      const sel = await p.$$eval('#step1 .size-card', cs => cs.map(c => { const t = c.querySelector('.hc-szi'); const st = getComputedStyle(t); return { on: c.classList.contains('selected'), aria: c.getAttribute('aria-checked'), bg: st.backgroundColor, fg: st.color }; }));
      check(sel[1].on && sel[1].aria === 'true' && sel[0].aria === 'false', tag + ' selected state ' + JSON.stringify(sel));
      check(sel[1].fg === 'rgb(255, 255, 255)' && sel[1].bg !== sel[0].bg, tag + ' selected tile not filled ' + JSON.stringify(sel));
      await p.evaluate(() => window.scrollTo(0, 0)); await p.$eval('#step1', e => e.scrollIntoView()); await wait(p, 300);
      await p.screenshot({ path: path.join(SHOTS, 'heroclub-' + vp.width + '-' + theme + '.png') });
      // keyboard: Enter on a focused card picks it
      await p.focus('#step1 .size-card:nth-child(1)'); await p.keyboard.press('Enter'); await wait(p, 300);
      check(await p.$eval('#step1 .size-card:nth-child(1)', c => c.classList.contains('selected') && c.getAttribute('aria-checked') === 'true'), tag + ' keyboard pick');
      check(await noHScroll(p), tag + ' sideways scroll');
      check(!s.errors.length, tag + ' errors ' + s.errors.join('|')); await s.close();
    }
  }
};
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
module.exports = { setup, CASES };
