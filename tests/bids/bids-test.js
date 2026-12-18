// Bids UI (js/bids.js), against a faked database. Run: BASE=http://127.0.0.1:8791/ node tests/bids/bids-test.js [case,...]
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
  { user_id: 'u2', display_name: 'Dylan Harris', role: 'field', active: true, email: 'dylan@hero-hub.test' }
];
function day(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
const ago = (n) => new Date(Date.now() - n * 864e5).toISOString();
const ID = (n) => 'b0000000-0000-0000-0000-00000000000' + n;
function rowsFx() {
  const base = { solicitation_no: '', services: [], area: '', due_date: null, site_visit: null, site_visit_note: '', url: '', summary: '', source: 'NC eVP', status: 'new', owner: null, owner_name: '', notes: '', amount: null, found_by: 'scan', scan_note: '', created_by: null, created_by_name: 'Bid scan' };
  return [
    { ...base, id: ID(1), title: 'Exterior window cleaning, county office buildings', agency: 'Wake County', solicitation_no: 'RFP 26-104', services: ['windows'], area: 'Wake County', due_date: day(2), site_visit: day(1), site_visit_note: 'Mandatory, 10 AM at the Justice Center', url: 'https://example.gov/bids/26-104', summary: 'Twice-a-year exterior window cleaning for nine county buildings, three-year term.', created_at: ago(1), status_at: ago(1), updated_at: ago(1) },
    { ...base, id: ID(2), title: 'Parking deck pressure washing', agency: 'City of Durham', solicitation_no: 'IFB 2027-11', services: ['pressure'], area: 'Durham', due_date: day(6), url: 'https://example.gov/bids/2027-11', summary: 'Annual pressure washing of four city parking decks.', status: 'reviewing', owner: 'u1', owner_name: 'Tim Cook', scan_note: 'Due date moved out a week (addendum 1).', created_at: ago(4), status_at: ago(2), updated_at: ago(1) },
    { ...base, id: ID(3), title: 'Custodial and window services, three schools', agency: 'Durham Public Schools', services: ['janitorial', 'windows'], area: 'Durham County', due_date: day(20), url: 'https://example.gov/bids/dps', created_at: ago(2), status_at: ago(2), updated_at: ago(2) },
    { ...base, id: ID(4), title: 'Gutter cleaning, housing communities', agency: 'Raleigh Housing Authority', services: ['gutters'], area: 'Raleigh', due_date: day(-3), url: 'https://example.gov/bids/rha', status: 'submitted', owner: 'u9', owner_name: 'Daniel James', amount: 18400, created_at: ago(20), status_at: ago(4), updated_at: ago(4) },
    { ...base, id: ID(5), title: 'Terminal glass cleaning', agency: 'RDU Airport Authority', services: ['windows'], area: 'Morrisville', due_date: day(-30), status: 'won', amount: 96000, created_at: ago(60), status_at: ago(10), updated_at: ago(10) },
    { ...base, id: ID(6), title: 'Sidewalk pressure washing, downtown', agency: 'Town of Cary', services: ['pressure'], area: 'Cary', due_date: day(-12), status: 'passed', created_at: ago(30), status_at: ago(15), updated_at: ago(15) },
    { ...base, id: ID(7), title: 'Janitorial services, federal building', agency: 'GSA', services: ['janitorial'], area: 'Raleigh', due_date: day(-1), created_at: ago(9), status_at: ago(9), updated_at: ago(9) }
  ];
}
async function setup(browser, { role = 'admin', viewport = VP.desktop, theme = null, rows = null, fail = null } = {}) {
  // This file tests the previous page (js/bids.js); tests/bids/rbids-test.js tests the React one.
  const s = await signedInPage(browser, { role, viewport, theme, init: () => { try { localStorage.setItem('hq-bids', 'old'); } catch (e) {} }, fixtures: { staff: STAFF, tables: {}, rpc: {} } });
  await s.page.evaluate(({ rows, role, fail }) => {
    window.__bqRows = rows; window.__bqCalls = []; window.__bqReadFail = fail;
    const orig = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (t !== 'hub_bids') return orig(t);
      const q = {}; ['select', 'order', 'limit', 'eq'].forEach(k => { q[k] = () => q; });
      q.then = (r) => r(window.__bqReadFail ? { data: null, error: { message: window.__bqReadFail } } : { data: JSON.parse(JSON.stringify(window.__bqRows)), error: null });
      return q;
    };
    HubDB.client.rpc = async (fn, args) => {
      window.__bqCalls.push({ fn, args: JSON.parse(JSON.stringify(args || {})) });
      if (window.__bqFail) { const m = window.__bqFail; window.__bqFail = null; return { data: null, error: { message: m } }; }
      if (fn === 'hub_bid_save') {
        let r = window.__bqRows.filter(x => x.id === args.p_id)[0];
        if (!r) { r = { id: 'b0000000-0000-0000-0000-0000000000aa', found_by: 'manual', source: 'Added by Tim Cook', services: [], status: 'new', created_at: new Date().toISOString(), status_at: new Date().toISOString(), owner: null, owner_name: '', notes: '', scan_note: '', amount: null }; window.__bqRows.unshift(r); }
        Object.assign(r, args.p); if ('owner' in args.p) { r.owner = args.p.owner || null; r.owner_name = args.p.owner === 'u9' ? 'Daniel James' : args.p.owner === 'u1' ? 'Tim Cook' : ''; }
        if ('amount' in args.p) r.amount = args.p.amount === '' ? null : Number(args.p.amount);
        ['due_date', 'site_visit'].forEach(k => { if (r[k] === '') r[k] = null; });
        return { data: r.id, error: null };
      }
      if (fn === 'hub_bid_delete') { window.__bqRows = window.__bqRows.filter(x => x.id !== args.p_id); return { data: null, error: null }; }
      return { data: null, error: null };
    };
    hh50PersistUser({ uid: 'u1', username: 'Tim Cook', email: 'u1@hero-hub.test', role });
  }, { rows: rows || rowsFx(), role, fail });
  // The page already tried to load before the fake database was in place: start it over as a fresh sign-in.
  await s.page.evaluate(() => { goTo('bids'); window.dispatchEvent(new Event('hh:signed-in')); });
  await wait(s.page, 500);
  return s;
}
const calls = (p) => p.evaluate(() => window.__bqCalls);
const text = (p, sel) => p.evaluate((s) => ((document.querySelector(s) || {}).innerText || '').replace(/\s+/g, ' ').trim(), sel);
const titles = (p) => p.evaluate(() => [...document.querySelectorAll('#bids-root .bq-list .bq-row:not(.bq-th) .bq-tx b')].map(b => b.innerText.trim()));

const CASES = {
  async overview_and_list(browser) {
    for (const vp of ['phone', 'ipad', 'desktop']) {
      const s = await setup(browser, { viewport: VP[vp] }), p = s.page;
      const hidden = await p.evaluate(() => !document.querySelector('#bq-soon').offsetParent && !document.querySelector('#bq-fresh').offsetParent);
      check(hidden === (vp === 'phone'), vp + ' overview cards show from 720px up');
      const cs = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.bq-listcard')); return c.borderTopLeftRadius + ' ' + c.paddingLeft; });
      // The list is a Home card (css/pp-cards.css): 30px corners and 18px padding at every size.
      check(cs === '30px 18px', vp + ' card shape ' + cs);
      if (vp !== 'desktop') {
        const h = await text(p, '#bids-root .pgh');
        // phones list the stages as a legend; wide phones show the same counts as tiles
        const lg = await p.evaluate(() => { const q = (c) => document.querySelector('#bids-root .pgh ' + c); const tiles = !!q('.bq-tiles').offsetParent; return { tiles, legend: !!q('.bq-lg').offsetParent, t: (tiles ? [...q('.bq-tiles').children].map(d => d.querySelector('span').textContent + ' ' + d.querySelector('b').textContent).join(' | ') : q('.bq-lg').textContent) }; });
        check(/5\s*open bids/.test(h) && /New 2/.test(lg.t) && /Reviewing 1/.test(lg.t) && /Submitted 1/.test(lg.t) && /Deadline passed 1/.test(lg.t) && !/Bidding/.test(lg.t), vp + ' header stages ' + JSON.stringify(lg));
        check(lg.tiles === (vp === 'ipad') && lg.legend === (vp !== 'ipad'), vp + ' tiles on wide phones, legend on phones ' + JSON.stringify(lg));
        check(/2 due this week/.test(h), vp + ' header sub ' + h);
        check(await p.evaluate(() => document.querySelectorAll('#bids-root .bq-segs b').length === 4 && !document.querySelector('#bids-root .pgh [data-bq-open]')), vp + ' one bar segment per stage in use, no rows in the header');
      }
      check(await p.evaluate(() => document.querySelector('#bq-soon .bq-big').textContent) === '2', vp + ' due soon ' + await text(p, '#bq-soon'));
      check(await p.evaluate(() => document.querySelector('#bq-fresh .bq-big').textContent) === '2', vp + ' new: past-due new bid must not count ' + await text(p, '#bq-fresh'));
      check(await p.evaluate(() => document.querySelector('#bq-sent .bq-big').textContent === '1' && /1 bid won this year/.test(document.querySelector('#bq-sent').textContent) && /\$18,400/.test(document.querySelector('#bq-sent').textContent)), vp + ' sent ' + await text(p, '#bq-sent'));
      const t = await titles(p);
      check(t.length === 5 && /county office/.test(t[0]) && /Parking deck/.test(t[1]) && /three schools/.test(t[2]) && /Gutter cleaning/.test(t[3]) && /federal building/.test(t[4]), vp + ' open list order ' + JSON.stringify(t));
      check(/Due .* · 2 days/.test(await text(p, '[data-bq-open="' + ID(1) + '"].bq-row')), vp + ' due pill ' + await text(p, '[data-bq-open="' + ID(1) + '"].bq-row'));
      check(/Closed/.test(await text(p, '[data-bq-open="' + ID(7) + '"].bq-row')), vp + ' past due pill');
      check(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), vp + ' page scrolls sideways');
      check(!(await p.evaluate(() => [...document.querySelectorAll('#bids-root .bq-pill')].some(e => e.offsetParent && e.getBoundingClientRect().right > e.closest('.bq-card').getBoundingClientRect().right))), vp + ' a pill runs past its card');
      await p.screenshot({ path: path.join(SHOTS, 'list-' + vp + '.png'), fullPage: vp !== 'desktop' });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async filters(browser) {
    const s = await setup(browser), p = s.page;
    await p.click('[data-bq-filter="new"]'); check((await titles(p)).length === 3, 'new ' + JSON.stringify(await titles(p)));
    await p.click('[data-bq-filter="submitted"]'); check((await titles(p)).length === 1, 'submitted');
    await p.click('[data-bq-filter="closed"]'); let t = await titles(p); check(t.length === 2 && /Terminal glass/.test(t[0]), 'closed newest first ' + JSON.stringify(t));
    check(await p.$eval('[data-bq-filter="closed"]', b => b.getAttribute('aria-selected') === 'true' && b.getAttribute('role') === 'tab'), 'tab selected');
    await p.click('[data-bq-filter="open"]'); check((await titles(p)).length === 5, 'back to open');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async detail_and_save(browser) {
    const s = await setup(browser), p = s.page;
    await p.click('.bq-list [data-bq-open="' + ID(2) + '"]'); await wait(p, 500);
    const d = await text(p, '.bq-detail');
    check(/Parking deck pressure washing/.test(d) && /City of Durham/.test(d) && /Due date moved out a week/.test(d) && /IFB 2027-11/.test(d) && /By the scan on NC eVP/.test(d), 'detail ' + d);
    const a = await p.$eval('.bq-link', el => [el.href, el.target, el.rel]);
    check(a[0] === 'https://example.gov/bids/2027-11' && a[1] === '_blank' && /noopener/.test(a[2]), 'posting link ' + a);
    check(await p.$eval('#bq-owner', el => el.value === 'u1' && el.options.length === 3), 'owner list is managers only');
    await p.click('[data-bq-st="bidding"]'); await p.selectOption('#bq-owner', 'u9'); await p.fill('#bq-amount', '$12,500'); await p.fill('#bq-notes', 'Walked the decks Tuesday.');
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 700);
    const c = (await calls(p)).pop();
    check(c.fn === 'hub_bid_save' && c.args.p_id === ID(2) && c.args.p.status === 'bidding' && c.args.p.owner === 'u9' && c.args.p.amount === '12500' && c.args.p.notes === 'Walked the decks Tuesday.', 'save args ' + JSON.stringify(c));
    check(/Bidding/.test(await text(p, '.bq-list [data-bq-open="' + ID(2) + '"]')) && /Daniel/.test(await text(p, '.bq-list [data-bq-open="' + ID(2) + '"]')), 'row updated');
    // A refusal keeps the sheet open and says why.
    await p.click('.bq-list [data-bq-open="' + ID(3) + '"]'); await wait(p, 500);
    await p.evaluate(() => { window.__bqFail = 'Only managers can change bids'; });
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 600);
    check(await p.$('.bq-detail') && /Only managers can change bids/.test(await p.evaluate(() => document.body.innerText)), 'refusal shown, sheet stays');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async unsafe_link_not_rendered(browser) {
    const rows = rowsFx(); rows[0].url = 'javascript:alert(1)'; rows[0].title = '<img src=x onerror=window.__xss=1>';
    const s = await setup(browser, { rows }), p = s.page;
    await p.click('.bq-list [data-bq-open="' + ID(1) + '"]'); await wait(p, 500);
    check(!(await p.$('.bq-link')), 'unsafe link rendered');
    check(!(await p.evaluate(() => window.__xss)) && /<img src=x/.test(await text(p, '.bq-dh h3')), 'title not escaped');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async add_edit_delete(browser) {
    const s = await setup(browser), p = s.page;
    await p.click('[data-bq-new]'); await wait(p, 500);
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 300);
    check(await p.$('#bq-title') && !(await calls(p)).length, 'empty title must not save');
    await p.fill('#bq-title', 'Storefront windows, Southpoint'); await p.fill('#bq-agency', 'Brookfield Properties'); await p.fill('#bq-due', day(10));
    await p.check('.bq-svc input[value="windows"]'); await p.fill('#bq-url', 'not a link');
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 300);
    check(!(await calls(p)).length, 'bad link must not save');
    await p.fill('#bq-url', 'https://example.com/rfp');
    await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 700);
    let c = (await calls(p)).pop();
    check(c.fn === 'hub_bid_save' && c.args.p_id === null && c.args.p.title === 'Storefront windows, Southpoint' && c.args.p.status === 'reviewing' && c.args.p.services.join() === 'windows' && c.args.p.due_date === day(10), 'add args ' + JSON.stringify(c));
    check((await titles(p)).some(t => /Southpoint/.test(t)), 'added bid in list');
    await p.click('.bq-list [data-bq-open="' + ID(3) + '"]'); await wait(p, 500);
    await p.click('.m3-sheet-f .m3-btn.is-outlined'); await wait(p, 800);
    check(await p.$eval('#bq-title', el => /three schools/.test(el.value)), 'edit form prefilled');
    await p.fill('#bq-area', 'Durham'); await p.click('.m3-sheet-f .m3-btn.is-filled'); await wait(p, 700);
    c = (await calls(p)).pop(); check(c.args.p_id === ID(3) && c.args.p.area === 'Durham' && !('status' in c.args.p), 'edit args ' + JSON.stringify(c));
    await p.click('.bq-list [data-bq-open="' + ID(7) + '"]'); await wait(p, 500);
    await p.click('.m3-sheet-f .m3-btn.is-text'); await wait(p, 400);
    check(/Delete this bid/.test(await text(p, '.hq-dlg')), 'delete asks first');
    await p.click('.hq-dlg-ok'); await wait(p, 700);
    c = (await calls(p)).pop(); check(c.fn === 'hub_bid_delete' && c.args.p_id === ID(7), 'delete ' + JSON.stringify(c));
    check(!(await titles(p)).some(t => /federal building/.test(t)), 'deleted bid gone');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async empty_and_error(browser) {
    let s = await setup(browser, { rows: [] });
    // A zero is a sentence, not a number: no card shows a bare 0.
    check(await s.page.evaluate(() => !document.querySelector('#bids-root .bq-big') && document.querySelectorAll('#bids-root .bq-zero').length === 3), 'zero cards ' + await text(s.page, '#bids-root'));
    check(/No bids yet/.test(await text(s.page, '#bids-root')) && /every weekday morning/.test(await text(s.page, '#bids-root')), 'empty state');
    await s.page.screenshot({ path: path.join(SHOTS, 'empty-desktop.png') }); await s.close();
    s = await setup(browser, { rows: [], viewport: VP.phone });
    check(/No open bids/.test(await text(s.page, '#bids-root .pgh')), 'phone empty header ' + await text(s.page, '#bids-root .pgh'));
    await s.page.screenshot({ path: path.join(SHOTS, 'empty-phone.png') }); await s.close();
    s = await setup(browser, { fail: 'boom' });
    check(/Couldn’t load bids/.test(await text(s.page, '#bids-root')), 'error state');
    await s.page.evaluate(() => { window.__bqReadFail = null; }); await s.page.click('.bq-state [data-bq-retry]'); await wait(s.page, 600);
    check((await titles(s.page)).length === 5, 'retry loads');
    check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
  },
  async menu_by_role(browser) {
    let s = await setup(browser, { role: 'manager' });
    check(await s.page.evaluate(() => (window.authUser.tiles || []).indexOf('bids') >= 0), 'manager has Bids');
    await s.close();
    s = await signedInPage(browser, { role: 'field', fixtures: { staff: STAFF, tables: {}, rpc: {} } });
    check(await s.page.evaluate(() => (window.authUser.tiles || []).indexOf('bids') < 0), 'field tech must not have Bids');
    await s.close();
  },
  // iPhone Duo (DESIGN.md "Mockups"): folded, the page stops at the right status strip and the side dock stands in it;
  // unfolded, two cards across the top and two columns below on a 1.1 : 1 split, search and the bell in the screen corner.
  async duo(browser) {
    for (const [tag, vp] of [['duo-outer', { width: 453, height: 667 }], ['duo-inner', { width: 1000, height: 703 }]]) for (const theme of [null, 'dark']) {
      const s = await setup(browser, { viewport: vp, theme }), p = s.page;
      const cdp = await p.context().newCDPSession(p);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 54, bottom: 0, left: 0 } });
      await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await wait(p, 900);
      const r = await p.evaluate(() => {
        const box = (q) => { const e = document.querySelector(q), b = e && e.offsetParent ? e.getBoundingClientRect() : null; return b && { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), w: Math.round(b.width) }; };
        return { side: document.body.classList.contains('hq-side'), hs: document.documentElement.scrollWidth > innerWidth + 1, vw: innerWidth,
          hero: box('#bids-root .pgh'), soon: box('#bq-soon'), fresh: box('#bq-fresh'), list: box('.bq-listcard'), notch: box('#bids-root .pgh-notch'),
          tiny: [...document.querySelectorAll('#bids-root *')].some(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13) };
      });
      check(r.side && !r.hs && !r.tiny, tag + ' basics ' + JSON.stringify(r));
      check(r.list.r <= r.vw - 54 && r.hero.r <= r.vw - 54, tag + ' content must stop at the status strip ' + JSON.stringify(r));
      // The filters are four tabs on one line: no sideways scrolling, nothing cut off, 44px tall.
      const ch = await p.evaluate(() => { const c = document.querySelector('.bq-tabs'), card = c.closest('.bq-card').getBoundingClientRect(), k = [...c.children].map(b => b.getBoundingClientRect()); return { fit: c.scrollWidth <= c.clientWidth + 1, inside: k.every(b => b.left >= card.left && b.right <= card.right), oneRow: k.every(b => b.top === k[0].top), tall: k.every(b => b.height >= 44), n: k.length, clip: [...c.children].some(b => b.scrollWidth > b.clientWidth + 1) }; });
      check(ch.fit && ch.inside && ch.oneRow && ch.tall && ch.n === 4 && !ch.clip, tag + ' filter tabs ' + JSON.stringify(ch));
      if (tag === 'duo-outer') check(!r.soon && !r.fresh && r.list.w > 330 && !(await p.evaluate(() => document.querySelector('.bq-lnotch').offsetParent)), tag + ' is the phone layout ' + JSON.stringify(r));
      else {
        check(r.soon && r.hero.t === r.soon.t && r.soon.l > r.hero.r && Math.abs(r.hero.w / r.soon.w - 1.1) < .03, tag + ' top row ' + JSON.stringify(r));
        check(r.fresh && r.list.t === r.fresh.t && r.list.l === r.hero.l && r.fresh.l === r.soon.l && Math.abs(r.list.w / r.fresh.w - 1.1) < .03, tag + ' columns ' + JSON.stringify(r));
        check(Math.abs(r.notch.r - r.soon.r) <= 1 && r.notch.t === r.soon.t, tag + ' search and bell sit in the screen corner ' + JSON.stringify(r));
        const ln = await p.evaluate(() => { const n = document.querySelector('.bq-lnotch'), h = document.querySelector('#bids-root .pgh'), a = n.getBoundingClientRect(), b = h.getBoundingClientRect(), t = document.querySelector('#bids-root .pgh-title').getBoundingClientRect(); return { ok: !!n.offsetParent && Math.round(a.left) === Math.round(b.left) && Math.round(a.top) === Math.round(b.top), clear: t.left >= a.right, av: document.querySelector('.bq-av').textContent }; });
        check(ln.ok && ln.clear && ln.av === 'TC', tag + ' account button in the header corner ' + JSON.stringify(ln));
      }
      await p.screenshot({ path: path.join(SHOTS, tag + (theme ? '-dark' : '') + '.png') });
      await p.click('.bq-list [data-bq-open="' + ID(2) + '"]'); await wait(p, 600);
      check(await p.evaluate(() => { const a = document.querySelector('.bq-detail .hq-alert.is-warn'); return !!a && a.getBoundingClientRect().right <= innerWidth; }), tag + ' change note is the shared alert');
      await p.screenshot({ path: path.join(SHOTS, tag + '-detail' + (theme ? '-dark' : '') + '.png') });
      check(!s.errors.length, 'errors ' + s.errors.join('|')); await s.close();
    }
  },
  async shots(browser) {
    for (const [vp, theme] of [['phone', null], ['phone', 'dark'], ['desktop', 'dark']]) {
      const s = await setup(browser, { viewport: VP[vp], theme });
      await s.page.click('.bq-list [data-bq-open="' + ID(1) + '"]'); await wait(s.page, 600);
      await s.page.screenshot({ path: path.join(SHOTS, 'detail-' + vp + (theme ? '-dark' : '') + '.png') }); await s.close();
    }
    const s = await setup(browser, { viewport: VP.desktop });
    await s.page.click('.bq-list [data-bq-open="' + ID(2) + '"]'); await wait(s.page, 600);
    await s.page.screenshot({ path: path.join(SHOTS, 'detail-desktop.png') }); await s.close();
  }
};
module.exports = { CASES, setup };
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
