// QA fixes for the work pages (Checks, Upsells, Touch-Ups, Boards), in demo mode. Report:
// /tmp/qa-herohq-5KtQ/b-work/report.md. Run: node tests/qa-fixes/work-test.js [case,...]   (PORT defaults to 8924)
const { chromium } = require('playwright');
const { startServer, openDemo, supabaseHits } = require('../demo/lib.js');
function check(c, m) { if (!c) throw new Error(m); }
const PORT = +(process.env.PORT || 8924);
const wait = (p, ms) => p.waitForTimeout(ms);

// Every hhSnack message lands in window.__snacks.
async function spySnacks(p) {
  await p.evaluate(() => { window.__snacks = []; const o = window.hhSnack; window.hhSnack = function (m, opt) { window.__snacks.push({ m: String(m), kind: (opt && opt.kind) || '' }); return o && o.apply(this, arguments); }; });
}
const lastSnack = (p) => p.evaluate(() => (window.__snacks[window.__snacks.length - 1] || {}).m || '');
const sheetBtn = (p, re) => p.locator('button').filter({ hasText: re }).last();

const CASES = {
  // Checks: letters, 1e5, stray commas and amounts under a cent are refused; a far-future date is refused; a good
  // amount with thousands commas saves, and the write fires hq:checks-changed.
  async checks_amount_and_date(browser, base) {
    const d = await openDemo(browser, { base, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('checks')); await wait(p, 1500); await spySnacks(p);
    await p.evaluate(() => { window.__ckEv = 0; document.addEventListener('hq:checks-changed', () => { window.__ckEv++; }); });
    const n0 = await p.evaluate(() => HQDemo.store.hub_checks.length);
    await p.evaluate(() => window.hqLogCheck()); await wait(p, 500);
    await p.fill('#ck-customer', 'QA Amount'); await p.fill('#ck-no', '4411');
    const save = sheetBtn(p, /^Save check$/i);
    for (const bad of ['12abc', '1e5', '1,2,3', '0.001', '0', '$', '1,0000']) {
      await p.fill('#ck-amount', bad); await save.click(); await wait(p, 250);
      check(await p.evaluate(() => HQDemo.store.hub_checks.length) === n0, 'amount ' + bad + ' was saved');
      const m = await lastSnack(p);
      check(/dollars and cents|at least \$0\.01|Add the amount/.test(m), 'amount ' + bad + ': snack "' + m + '"');
    }
    await p.fill('#ck-amount', '1,250.50');
    await p.fill('#ck-date', '2031-01-01'); await save.click(); await wait(p, 250);
    check(await p.evaluate(() => HQDemo.store.hub_checks.length) === n0, 'a 2031 check date was saved');
    check(/days from today/.test(await lastSnack(p)), 'future date snack: ' + await lastSnack(p));
    const today = await p.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    await p.fill('#ck-date', today); await save.click(); await wait(p, 600);
    const rows = await p.evaluate(() => HQDemo.store.hub_checks.filter((r) => r.customer === 'QA Amount').map((r) => r.amount));
    check(rows.length === 1 && Number(rows[0]) === 1250.5, 'good amount saved as ' + JSON.stringify(rows));
    check(await p.evaluate(() => window.__ckEv) >= 1, 'no hq:checks-changed event after the save');
    // One word for checks past their reminder: Overdue.
    check(!/past the reminder/i.test(await p.evaluate(() => document.getElementById('checks-root').innerText)), 'still says "past the reminder"');
    check(!supabaseHits(d.requests).length, 'Supabase requests');
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
    await d.close();
  },

  // Upsells: the amount is checked like Checks (no letters, at least $0.01, under $1M), and the team goal card
  // moves right after a log or an approve.
  async upsells_amount_and_goal(browser, base) {
    const d = await openDemo(browser, { base, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('upsells')); await wait(p, 2000);
    const sold = () => p.evaluate(() => { const b = document.querySelector('#up-goal [data-up-count]'); return b ? +b.getAttribute('data-up-count') : NaN; });
    const s0 = await sold();
    check(isFinite(s0), 'no goal card');
    await p.evaluate(() => window.hqUpsellLog()); await wait(p, 600);
    await p.selectOption('#up-svc', { index: 2 });
    await p.fill('#up-cust', 'QA Upsell'); await p.fill('#up-addr', '1 Test St');
    const submit = () => p.evaluate(() => { document.querySelector('#up-dialog form').requestSubmit(); });
    const n0 = await p.evaluate(() => HQDemo.store.hub_upsells.length);
    for (const [bad, re] of [['1000000', /too big/], ['1000000000', /too big/], ['12abc', /dollars and cents/], ['1e5', /dollars and cents/], ['0.001', /dollars and cents/], ['0', /at least/]]) {
      await p.fill('#up-amt', bad); await submit(); await wait(p, 250);
      const err = await p.evaluate(() => { const e = document.getElementById('up-err'); return e && !e.hidden ? e.textContent : ''; });
      check(re.test(err), 'amount ' + bad + ': error "' + err + '"');
      check(await p.evaluate(() => HQDemo.store.hub_upsells.length) === n0, 'amount ' + bad + ' was saved');
    }
    await p.fill('#up-amt', '500'); await submit(); await wait(p, 1500);
    check(await p.evaluate(() => HQDemo.store.hub_upsells.length) === n0 + 1, 'good upsell not saved');
    const s1 = await sold();
    check(Math.abs(s1 - s0 - 500) < 0.01, 'goal sold after a manager log: ' + s0 + ' -> ' + s1);
    // Approve a waiting one in this month from the list.
    const id = await p.evaluate(() => { const b = document.querySelector('#up-body [data-up-set="approved"]'); return b ? b.getAttribute('data-id') : null; });
    if (id) {
      const amt = await p.evaluate((id) => Number(HQDemo.store.hub_upsells.find((r) => r.id === id).data.amount), id);
      await p.click('#up-body [data-up-set="approved"][data-id="' + id + '"]'); await wait(p, 1500);
      const s2 = await sold();
      check(Math.abs(s2 - s1 - amt) < 0.01, 'goal sold after approve: ' + s1 + ' -> ' + s2 + ' (+' + amt + ')');
    }
    check(!supabaseHits(d.requests).length, 'Supabase requests');
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
    await d.close();
  },

  // Touch-Ups on a 390 phone: the range buttons and crew chips fit (chips scroll inside their own row), and the page
  // doesn't scroll sideways.
  async touchups_phone_fit(browser, base) {
    const d = await openDemo(browser, { base, viewport: { width: 390, height: 844 }, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('touchups')); await wait(p, 1800);
    const r = await p.evaluate(() => {
      const seg = [...document.querySelectorAll('#touchups-root .tu-ptools > .tu-seg button')].map((b) => { const x = b.getBoundingClientRect(); return { l: x.left, r: x.right, cut: b.scrollWidth > b.clientWidth + 1 }; });
      const chips = document.querySelector('#touchups-root .tu-ptools .tu-chips'), cr = chips.getBoundingClientRect();
      return { body: document.body.scrollWidth, doc: document.documentElement.scrollWidth, seg, chipsR: cr.right, chipsScroll: getComputedStyle(chips).overflowX };
    });
    check(r.body <= 390 && r.doc <= 390, 'page overflows: ' + r.body + '/' + r.doc);
    check(r.seg.length && r.seg.every((s) => s.l >= 0 && s.r <= 390 && !s.cut), 'range buttons cut: ' + JSON.stringify(r.seg));
    check(r.chipsR <= 390 && /auto|scroll/.test(r.chipsScroll), 'crew chips row: ' + JSON.stringify(r));
    await d.close();
  },

  // Touch-Ups labor rate: a blank field is refused (it used to save 0 and hide the cost line).
  async touchups_rate_blank(browser, base) {
    const d = await openDemo(browser, { base, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('touchups')); await wait(p, 1800); await spySnacks(p);
    const before = await p.textContent('#touchups-root .tu-desk-head [data-tu-rate], #touchups-root [data-tu-rate]');
    await p.click('#touchups-root [data-tu-rate] >> visible=true'); await wait(p, 500);
    await p.fill('#tu-rate', ''); await sheetBtn(p, /^Save$/).click(); await wait(p, 400);
    check(/labor rate/i.test(await lastSnack(p)), 'blank rate snack: ' + await lastSnack(p));
    check(await p.isVisible('#tu-rate'), 'the sheet closed on a blank rate');
    check(!(await p.evaluate(() => window.__snacks.some((s) => /Labor rate saved/.test(s.m)))), 'a blank rate was saved');
    await d.close();
    check(/\$/.test(before), 'no rate before');
  },

  // Touch-Ups by Week: fix-marker labels never overlap one another, at 1440 and on a phone.
  async touchups_fix_labels(browser, base) {
    for (const vp of [{ width: 1440, height: 900 }, { width: 1000, height: 703 }, { width: 390, height: 844 }]) {
      const d = await openDemo(browser, { base, viewport: vp, wait: 1500 });
      const p = d.page;
      await p.evaluate(() => goTo('touchups')); await wait(p, 1800);
      const r = await p.evaluate(() => {
        const s = [...document.querySelectorAll('.tu-fix span')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect());
        let ov = 0; for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) { const a = s[i], b = s[j]; if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) ov++; }
        return { n: s.length, ov };
      });
      check(r.n >= 1, vp.width + ': no fix markers in the demo');
      check(r.ov === 0, vp.width + ': ' + r.ov + ' overlapping fix labels');
      // One spelling: Touch-Ups.
      check(!/Touch-ups/.test(await p.evaluate(() => document.getElementById('touchups-root').innerText)), vp.width + ': "Touch-ups" on the page');
      await d.close();
    }
  },

  // Boards: status and section names are Title Case in Table and Cards on every board; From Others.
  async boards_title_case(browser, base) {
    const d = await openDemo(browser, { base, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('boards')); await wait(p, 2000);
    const lower = () => p.evaluate(() => {
      const r = document.getElementById('boards-root');
      const t = [...r.querySelectorAll('.bd-label, .bd-bc-st, .bd-chip, .bd-gname, .bd-kcol-name, [data-bd-tab], .bd-ftab')].map((e) => e.textContent.trim());
      return t.filter((x) => /\b(started|on it|others|to do|up next)\b/.test(x));
    });
    for (const view of ['table', 'cards']) {
      await p.click('#boards-root [data-bd-view="' + view + '"]'); await wait(p, 700);
      check(!(await lower()).length, view + ': lower case names ' + JSON.stringify(await lower()));
      check(/Working on It|Not Started/.test(await p.evaluate(() => document.getElementById('boards-root').innerText)), view + ': no status shown');
    }
    // Casey's board, every row.
    const other = await p.evaluate(() => { const o = [...document.querySelectorAll('#bd-switch option')].find((x) => /Casey/.test(x.textContent)); return o ? o.value : null; });
    if (other) {
      await p.selectOption('#bd-switch', other); await wait(p, 1500);
      await p.click('#boards-root [data-bd-view="table"]'); await wait(p, 600);
      check(!(await lower()).length, 'Casey: lower case names ' + JSON.stringify(await lower()));
    }
    check(!supabaseHits(d.requests).length, 'Supabase requests');
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
    await d.close();
  },

  // Boards new item: the field stops at 200 like the error says; a pasted line break becomes a space.
  async boards_new_item_name(browser, base) {
    const d = await openDemo(browser, { base, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('boards')); await wait(p, 2000);
    await p.click('#boards-root [data-bd-view="table"]'); await wait(p, 500);
    await p.click('#boards-root [data-bd-add] >> nth=0'); await wait(p, 300);
    const inp = p.locator('#boards-root .bd-add-input').first();
    check(await inp.getAttribute('maxlength') === '200', 'add field maxlength ' + await inp.getAttribute('maxlength'));
    await inp.fill(''); await inp.focus();
    await p.evaluate(() => {
      const t = document.querySelector('#boards-root .bd-add-input'), dt = new DataTransfer(); dt.setData('text/plain', 'Line1\nLine2\r\n  Line3');
      t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    check(await inp.inputValue() === 'Line1 Line2 Line3', 'pasted value "' + await inp.inputValue() + '"');
    // A pasted name over the limit stays whole and Enter says how long it is.
    await inp.fill('');
    await p.evaluate(() => {
      const t = document.querySelector('#boards-root .bd-add-input'), dt = new DataTransfer(); dt.setData('text/plain', 'x'.repeat(240) + '\nend');
      t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await inp.press('Enter'); await wait(p, 400);
    check(/up to 200 characters/.test(await p.evaluate(() => document.getElementById('boards-root').innerText)), 'no 200-character error');
    check(!d.errors.length, 'errors ' + d.errors.join(' | '));
    await d.close();
  },

  // Boards table at 1440 (sidebar open): every column, Checklist and Updated included, shows without sideways scroll.
  async boards_table_1440(browser, base) {
    const d = await openDemo(browser, { base, wait: 1500 });
    const p = d.page;
    await p.evaluate(() => goTo('boards')); await wait(p, 2000);
    await p.click('#boards-root [data-bd-view="table"]'); await wait(p, 600);
    const r = await p.evaluate(() => [...document.querySelectorAll('#boards-root .bd-scroll')].map((s) => [s.clientWidth, s.scrollWidth]));
    check(r.length && r.every((x) => x[1] <= x[0] + 1), 'table scrolls sideways: ' + JSON.stringify(r));
    const heads = await p.evaluate(() => [...document.querySelectorAll('#boards-root .bd-table thead th')].map((t) => t.textContent.trim()));
    check(heads.includes('Checklist') && heads.includes('Updated'), 'heads ' + JSON.stringify(heads));
    check(await p.evaluate(() => document.documentElement.scrollWidth) <= 1440, 'page scrolls sideways');
    await d.close();
  }
};

if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const srv = await startServer(PORT), browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    try { await CASES[n](browser, srv.base); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + String(e.message).split('\n')[0]); failed++; }
  }
  await browser.close(); srv.stop();
  process.exit(failed ? 1 : 0);
})();
module.exports = { CASES };
