// The React Forms page (HeroHub_v104/src/forms) on the built app in demo mode, with the database faked.
// js/forms.js still loads the forms and does the saves (window.hqForms); these check the React side: the page, the
// customer view with its signature pad, Void, Manage Forms and the editor.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/forms/rforms-test.js [case,...]
const path = require('path'), fs = require('fs');
const { check, open, calm, run } = require('../rpages/harness.js');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, 'r-' + n + '.png') });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFklEQVR4nGNkYPjPwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64');
const ago = d => new Date(Date.now() - d * 864e5).toISOString();

const CLAUSE = 'First paragraph of the wording.\n\nSecond paragraph.';
function fx() {
  return {
    tpl: [
      { id: 'damage-waiver', title: 'Damage waiver', intro: 'Please read this first.', clause: CLAUSE, fields: { phone: true, email: true, notes: true, photos: true }, version: 1, archived: false },
      { id: 'form-2', title: 'Gutter guard sign-off', intro: 'Sign when the gutter guards are on.', clause: 'Guards are on.', fields: { phone: true, email: false, notes: false, photos: false }, version: 3, archived: false, updatedBy: 'Tim Cook' },
      { id: 'form-3', title: 'Old roof form', intro: '', clause: 'Old.', fields: {}, version: 1, archived: true }
    ],
    // What the signed list reads (the list columns only).
    subs: [
      { id: 's1', created_at: ago(0), created_by: 'u-dana', created_by_name: 'Dana Ortiz', templateTitle: 'Damage waiver', customerName: 'Ann Lee', address: '12 Main Street', signedAt: ago(0), status: 'signed', collectedBy: 'Dana Ortiz', collectedById: 'u-dana', photos: [{ path: 'u/s1/1.jpg' }] },
      { id: 's2', created_at: ago(1), created_by: 'ME', created_by_name: 'Me', templateTitle: 'Damage waiver', customerName: 'Bo Park', address: '4 Elm Rd', signedAt: ago(1), status: 'void', collectedBy: 'Me', collectedById: 'ME', photos: [] },
      { id: 's3', created_at: ago(40), created_by: 'u-sam', created_by_name: 'Sam Cole', templateTitle: 'Gutter guard sign-off', customerName: 'Cy Diaz', address: '9 Oak Ln', signedAt: ago(40), status: 'signed', collectedBy: 'Sam Cole', collectedById: 'u-sam', photos: null }
    ],
    full: {
      s1: { id: 's1', templateId: 'damage-waiver', templateTitle: 'Damage waiver', templateVersion: 1, intro: 'Please read this first.', clause: CLAUSE,
        fields: { customerName: 'Ann Lee', address: '12 Main Street', phone: '919-555-0100', email: '', date: ago(0).slice(0, 10), notes: 'Cracked seal on the back slider' },
        shownFields: { phone: true, email: true, notes: true, photos: true }, photos: [{ path: 'u/s1/1.jpg', label: 'Back slider' }], agreeText: 'I have read this and agree the items shown were damaged before work began.',
        printedName: 'Ann Lee', signature: PNG, agreed: true, signedAt: ago(0), collectedBy: 'Dana Ortiz', collectedById: 'u-dana', device: 'phone', status: 'signed' }
    }
  };
}
// js/forms.js reads through HubDB's own functions (getMap, get, insert, put, upload, fileUrl) and, for the list,
// HubDB.client.from: both are faked here, and every call is kept in window.__calls.
function fake(page, o) {
  return page.evaluate(({ fx, me }) => {
    const F = window.__ffx = fx, calls = window.__calls = window.__calls || [];
    const uid = window.authUser.uid;
    F.subs.forEach(r => { if (r.collectedById === 'ME') { r.collectedById = uid; r.created_by = uid; } });
    const H = window.HubDB, c = H.client;
    const copy = v => JSON.parse(JSON.stringify(v));
    H.getMap = async t => { calls.push({ kind: 'getMap', t }); if (t !== 'hub_form_templates') return {}; const out = {}; F.tpl.forEach(r => { out[r.id] = copy(r); }); return out; };
    H.get = async (t, id) => { calls.push({ kind: 'get', t, id }); return F.full[id] ? copy(F.full[id]) : null; };
    H.insert = async (t, id, rec) => { calls.push({ kind: 'insert', t, id, rec: copy(rec) }); return Object.assign({}, rec, { id }); };
    H.put = async (t, id, rec) => { calls.push({ kind: 'put', t, id, rec: copy(rec) }); const i = F.tpl.findIndex(x => x.id === id); const v = Object.assign({}, copy(rec), { id }); if (i >= 0) F.tpl[i] = v; else F.tpl.push(v); return v; };
    H.upload = async (b, p) => { calls.push({ kind: 'upload', b, p }); return p; };
    H.fileUrl = async () => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
    H.subscribe = () => () => {};
    c.from = t => {
      const call = { kind: 'from', table: t, ops: [] }; calls.push(call);
      const q = {};
      ['select', 'in', 'eq', 'neq', 'order', 'limit', 'range', 'is', 'gte', 'lte', 'gt', 'lt', 'not', 'or', 'ilike', 'like', 'contains', 'match', 'filter'].forEach(k => { q[k] = (...a) => { call.ops.push([k].concat(copy(a))); return q; }; });
      q.update = v => { call.write = 'update'; call.values = copy(v); return q; };
      ['insert', 'upsert', 'delete'].forEach(k => { q[k] = v => { call.write = k; return q; }; });
      q.maybeSingle = q.single = () => q;
      q.then = (res, rej) => {
        let data = [];
        if (t === 'hub_form_submissions') {
          if (call.write) data = null;
          else if (call.ops.some(x => x[0] === 'in')) data = call.ops.find(x => x[0] === 'in')[2].map(id => ({ id, sig: window.__sigPng }));
          else if (F.subsFail) return Promise.resolve({ data: null, error: { message: 'Database down' } }).then(res, rej);
          else data = copy(F.subs);
        }
        return Promise.resolve({ data, error: null }).then(res, rej);
      };
      return q;
    };
    window.__sigPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
    window.__toasts = [];
    const t0 = window.hhToast; window.hhToast = (m, k) => { window.__toasts.push(m); if (t0) t0(m, k); };
    window.print = () => { calls.push({ kind: 'print', on: document.body.classList.contains('fm-print') }); };
  }, { fx: Object.assign(fx(), o || {}) });
}
const ROOT = '#forms-root';
async function page(browser, base, o = {}) {
  const d = await open(browser, base + '?demo' + (o.q || ''), Object.assign({}, o, { fx: null, screen: null }));
  await fake(d.page, o.fx);
  await d.page.evaluate(() => window.goTo('forms'));
  await d.page.waitForSelector(ROOT + ' .fm-signed, ' + ROOT + ' .fm-cards:not([aria-busy])', { timeout: 8000 }).catch(() => {});
  await d.page.waitForTimeout(600);
  return d;
}
const calls = (p, kind) => p.evaluate(k => window.__calls.filter(c => c.kind === k), kind);
const txt = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
async function confirmOk(p) { await p.waitForSelector('[data-hq-confirm-ok]', { timeout: 3000 }); await p.click('[data-hq-confirm-ok]'); await p.waitForTimeout(500); }
async function sign(p) {
  const el = await p.$('#fm-canvas'); await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(150);
  const b = await el.boundingBox();
  await p.mouse.move(b.x + 30, b.y + b.height * 0.6); await p.mouse.down();
  for (let i = 1; i <= 20; i++) await p.mouse.move(b.x + 30 + i * 9, b.y + b.height * 0.6 + Math.sin(i / 2) * 18);
  await p.mouse.up(); await p.waitForTimeout(450);
}
async function startFill(p, id) {
  await p.click(ROOT + ' .fm-card[data-fm-tpl="' + id + '"]'); await p.waitForTimeout(500);
}

const CASES = {
  // A manager's home: the live forms as cards, the signed list with its headline and legend, search that ignores
  // "Street" vs "St.", and the date fields.
  async home(browser, base) {
    const d = await page(browser, base), p = d.page;
    const s = await p.evaluate(() => {
      const r = document.getElementById('forms-root');
      return {
        on: document.documentElement.classList.contains('hq-rforms'), react: r.classList.contains('rfm'),
        cards: [...r.querySelectorAll('.fm-card')].map(c => c.querySelector('strong').innerText).join('|'),
        rows: [...r.querySelectorAll('.fm-row')].map(b => b.querySelector('b').innerText).join('|'),
        h: (r.querySelector('.fm-signed .pc-h') || {}).innerText, lg: (r.querySelector('.fm-signed .pc-lg') || {}).innerText,
        manage: !!r.querySelector('.fm-head .fx-btn'), focus: document.activeElement && document.activeElement.id
      };
    });
    const c = await calm(p, ROOT);
    await shot(p, 'desktop');
    await p.fill('#fm-q', '12 main st.'); await p.waitForTimeout(300);
    const q1 = await p.evaluate(() => [...document.querySelectorAll('#forms-root .fm-row b')].map(b => b.innerText).join('|'));
    const focus = await p.evaluate(() => document.activeElement && document.activeElement.id);
    await p.click(ROOT + ' .fm-tools button:has-text("Clear")'); await p.waitForTimeout(300);
    await p.fill('#fm-from', new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10)); await p.waitForTimeout(300);
    const q2 = await p.evaluate(() => ({ rows: [...document.querySelectorAll('#forms-root .fm-row b')].map(b => b.innerText).join('|'), h: document.querySelector('#forms-root .fm-signed .pc-h').innerText }));
    await d.close();
    check(s.on && s.react, 'not the React page: ' + JSON.stringify(s));
    check(s.cards === 'Damage waiver|Gutter guard sign-off' && s.rows === 'Ann Lee|Bo Park|Cy Diaz' && s.manage, 'home: ' + JSON.stringify(s));
    check(/^3\s*forms$/.test(s.h) && /2 signed/.test(s.lg) && /1 void/.test(s.lg), 'headline: ' + JSON.stringify(s));
    check(q1 === 'Ann Lee' && focus === 'fm-q', 'search: ' + q1 + ' / ' + focus);
    check(q2.rows === 'Ann Lee|Bo Park' && /filtered/.test(q2.h), 'dates: ' + JSON.stringify(q2));
    check(!c.blur.length && !c.looping.length && !c.css.length, 'calm: ' + JSON.stringify(c));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Fill in, with checks; a photo with a label; the customer view; tick, name and signature; Sign saves the photo and
  // the record; Continue opens the signed form.
  async fill_and_sign(browser, base) {
    const d = await page(browser, base), p = d.page;
    await startFill(p, 'damage-waiver');
    const s0 = await p.evaluate(() => ({ h: document.querySelector('#forms-root .fm-head h2').innerText, focus: document.activeElement && document.activeElement.id, date: document.getElementById('fm-f-date').value }));
    await p.click('#fm-hand'); await p.waitForTimeout(300);
    const e1 = await p.evaluate(() => [...document.querySelectorAll('#forms-root .fm-err')].map(e => e.id + ':' + e.innerText).join('|'));
    const f1 = await p.evaluate(() => document.activeElement && document.activeElement.id);
    await p.fill('#fm-f-customerName', 'Dee Ross'); await p.fill('#fm-f-address', '77 Pine Ave'); await p.fill('#fm-f-email', 'dee@'); await p.fill('#fm-f-notes', 'Torn screen, kitchen');
    await p.click('#fm-hand'); await p.waitForTimeout(300);
    const e2 = await p.evaluate(() => [...document.querySelectorAll('#forms-root .fm-err')].map(e => e.id + ':' + e.innerText).join('|'));
    await p.fill('#fm-f-email', 'dee@example.com');
    await p.setInputFiles('#fm-ph-in', { name: 'a.png', mimeType: 'image/png', buffer: PHOTO }); await p.waitForTimeout(800);
    await p.fill('#fm-photos [data-lbl="0"]', 'Kitchen screen');
    await shot(p, 'fill');
    const ph = await p.evaluate(() => ({ n: document.querySelectorAll('#fm-photos .fm-phe').length, add: (document.querySelector('#fm-photos .fm-ph-add') || {}).innerText }));
    await p.click('#fm-hand'); await p.waitForTimeout(600);
    const k = await p.evaluate(() => ({ on: !!document.getElementById('fm-kiosk') && document.body.classList.contains('fm-kiosk-on'),
      title: document.getElementById('fm-k-title').innerText, focus: document.activeElement && document.activeElement.id,
      dl: document.querySelector('.fm-k-dl').innerText.replace(/\s+/g, ' '), tiles: document.querySelectorAll('#fm-k-photos .fm-tile').length,
      sign: document.getElementById('fm-k-sign').disabled, why: document.getElementById('fm-k-why').innerText,
      agree: document.querySelector('.fm-k-agree span').innerText, paras: document.querySelectorAll('.fm-k-clause p').length }));
    await shot(p, 'kiosk');
    await p.check('#fm-k-agree'); await p.fill('#fm-k-name', 'Dee Ross');
    const why2 = await txt(p, '#fm-k-why');
    await sign(p);
    const k2 = await p.evaluate(() => ({ sign: document.getElementById('fm-k-sign').disabled, why: document.getElementById('fm-k-why').innerText, signed: document.querySelector('.fm-k-sig').classList.contains('is-signed'), hint: !!document.getElementById('fm-pad-hint') }));
    await p.click('#fm-k-sign'); await p.waitForTimeout(900);
    const ins = await calls(p, 'insert'), ups = await calls(p, 'upload');
    const done = await p.evaluate(() => ({ h: document.getElementById('fm-k-title').innerText, back: !!document.getElementById('fm-k-back'), p: document.querySelector('.fm-k-done p').innerText }));
    await p.click('#fm-k-cont'); await p.waitForTimeout(800);
    const det = await p.evaluate(() => ({ kiosk: !!document.getElementById('fm-kiosk'), cls: document.body.classList.contains('fm-kiosk-on'), view: window.hqForms.state.view,
      h: document.querySelector('#forms-root .fm-head h2').innerText, doc: !!document.querySelector('#forms-root > #fm-doc'), toasts: window.__toasts.join('|'),
      tile: (document.querySelector('#fm-doc .fm-tile-l') || {}).innerText }));
    await d.close();
    check(s0.h === 'Damage waiver' && s0.focus === 'fm-f-customerName' && /^\d{4}-\d\d-\d\d$/.test(s0.date), 'fill: ' + JSON.stringify(s0));
    check(/fm-e-customerName:Enter the customer’s name/.test(e1) && /fm-e-address:Enter the service address/.test(e1) && f1 === 'fm-f-customerName', 'empty: ' + e1 + ' / ' + f1);
    check(e2 === 'fm-e-email:Check the email address.', 'email: ' + e2);
    check(ph.n === 1 && /Add Another Photo/.test(ph.add), 'photo: ' + JSON.stringify(ph));
    check(k.on && k.title === 'Damage waiver' && k.focus === 'fm-k-title' && /Dee Ross/.test(k.dl) && /77 Pine Ave/.test(k.dl) && k.tiles === 1 && k.paras === 2, 'kiosk: ' + JSON.stringify(k));
    check(k.sign && k.why === 'To continue, tick the box, print your name and sign.' && /damaged before work began/.test(k.agree), 'kiosk start: ' + JSON.stringify(k));
    check(why2 === 'To continue, sign.' && !k2.sign && k2.why === 'Tap Sign to finish.' && k2.signed && !k2.hint, 'signed: ' + why2 + ' ' + JSON.stringify(k2));
    check(ups.length === 1 && /\/1\.jpg$/.test(ups[0].p), 'upload: ' + JSON.stringify(ups));
    const r = ins[0] && ins[0].rec;
    check(ins.length === 1 && ins[0].t === 'hub_form_submissions' && r.fields.customerName === 'Dee Ross' && r.fields.email === 'dee@example.com' && r.printedName === 'Dee Ross' && /^data:image\/png/.test(r.signature) && r.photos.length === 1 && r.photos[0].label === 'Kitchen screen' && r.status === 'signed', 'insert: ' + JSON.stringify(ins).slice(0, 400));
    check(/^Signed — hand the phone back$/.test(done.h) && !done.back && /Thank you, Dee\./.test(done.p), 'done: ' + JSON.stringify(done));
    check(!det.kiosk && !det.cls && det.view === 'detail' && /^Dee Ross/.test(det.h) && det.doc && /Signed form saved/.test(det.toasts) && det.tile === 'Kitchen screen', 'detail: ' + JSON.stringify(det));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Back on the customer view asks first; yes closes it and the form keeps what was typed.
  async kiosk_back(browser, base) {
    const d = await page(browser, base), p = d.page;
    await startFill(p, 'form-2');
    const fields = await p.evaluate(() => [...document.querySelectorAll('#forms-root .fm-form [data-k]')].map(i => i.dataset.k).join(','));
    await p.fill('#fm-f-customerName', 'Eve Ng'); await p.fill('#fm-f-address', '5 Bay St');
    await p.click('#fm-hand'); await p.waitForTimeout(500);
    const agree = await txt(p, '.fm-k-agree span');
    await p.keyboard.press('Control+k'); await p.waitForTimeout(200);
    const search = await p.evaluate(() => !!document.querySelector('.hq-search.open, .cmdk.open, [data-search-open="true"]'));
    await p.click('#fm-k-back'); await p.waitForTimeout(300);
    const dlg = await txt(p, '.hqc-box');
    await confirmOk(p);
    const s = await p.evaluate(() => ({ kiosk: !!document.getElementById('fm-kiosk'), name: document.getElementById('fm-f-customerName').value, view: window.hqForms.state.view }));
    await d.close();
    check(fields === 'customerName,address,phone,date', 'form-2 fields: ' + fields);
    check(agree === 'I have read and agree to this form.', 'agree: ' + agree);
    check(!search, 'search opened over the customer view');
    check(/Back to the form\?/.test(dlg) && /signature will be cleared/.test(dlg), 'confirm: ' + dlg);
    check(!s.kiosk && s.name === 'Eve Ng' && s.view === 'fill', 'after back: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A signed form: details, photo with its label (opens large), signature; Print; Void needs a reason, then saves.
  async detail_and_void(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.click(ROOT + ' .fm-row[data-fm-row="s1"]'); await p.waitForTimeout(800);
    const s = await p.evaluate(() => ({ h: document.querySelector('#forms-root .fm-head h2').innerText, help: document.querySelector('#forms-root .fm-head .fx-help').innerText,
      dl: document.querySelector('#fm-doc .fm-dl').innerText.replace(/\s+/g, ' '), notes: document.querySelector('#fm-doc .fm-doc-notes').innerText,
      tile: document.querySelector('#fm-doc .fm-tile-l').innerText, img: !!document.querySelector('#fm-doc .fm-tile img'), sig: !!document.querySelector('#fm-doc .fm-doc-sigbox img'),
      acts: [...document.querySelectorAll('#forms-root .fm-actions .fx-btn')].map(b => b.innerText).join('|'), direct: !!document.querySelector('#forms-root > #fm-doc') }));
    await shot(p, 'detail');
    await p.click('#fm-doc .fm-tile'); await p.waitForTimeout(300);
    const z = await p.evaluate(() => ({ on: !!document.querySelector('.fm-zoom'), cap: (document.querySelector('.fm-zoom figcaption') || {}).innerText, focus: document.activeElement && document.activeElement.className }));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    const z2 = await p.evaluate(() => !!document.querySelector('.fm-zoom'));
    await p.click(ROOT + ' .fm-actions button:has-text("Print")'); await p.waitForTimeout(200);
    const pr = await calls(p, 'print');
    await p.click(ROOT + ' .fm-actions button:has-text("Void")'); await p.waitForTimeout(500);
    const v0 = await p.evaluate(() => ({ title: document.querySelector('.rfm-layer h2').innerText, focus: document.activeElement && document.activeElement.id }));
    await p.click('.rfm-layer button:has-text("Void Form")'); await p.waitForTimeout(250);
    const e1 = await txt(p, '.rfm-layer .rc-err');
    await p.fill('#fm-void-r', 'Wrong address'); await p.click('.rfm-layer button:has-text("Void Form")'); await p.waitForTimeout(800);
    const up = await p.evaluate(() => window.__calls.filter(c => c.kind === 'from' && c.write === 'update'));
    const after = await p.evaluate(() => ({ sheet: !!document.querySelector('.rfm-layer .rc-sheet'), pill: document.querySelector('#forms-root .fm-head .fx-pill').innerText, banner: (document.querySelector('#forms-root .fx-banner.bad') || {}).innerText, mark: !!document.querySelector('#fm-doc .fm-doc-void'), void: !!document.querySelector('#forms-root .fm-actions button:nth-child(2)') }));
    await d.close();
    check(/^Ann Lee/.test(s.h) && /Damage waiver, signed/.test(s.help) && /919-555-0100/.test(s.dl) && /Email —/.test(s.dl) && /Cracked seal/.test(s.notes), 'detail: ' + JSON.stringify(s));
    check(s.tile === 'Back slider' && s.img && s.sig && s.acts === 'Print / Save as PDF|Void' && s.direct, 'doc: ' + JSON.stringify(s));
    check(z.on && z.cap === 'Back slider' && /fm-zoom-x/.test(z.focus) && !z2, 'zoom: ' + JSON.stringify([z, z2]));
    check(pr.length === 1 && pr[0].on, 'print: ' + JSON.stringify(pr));
    check(v0.title === 'Void this form?' && v0.focus === 'fm-void-r' && e1 === 'Enter a reason.', 'void sheet: ' + JSON.stringify(v0) + ' ' + e1);
    check(up.length === 1 && up[0].values.data.status === 'void' && up[0].values.data.voidReason === 'Wrong address' && JSON.stringify(up[0].ops).includes('s1'), 'update: ' + JSON.stringify(up).slice(0, 300));
    check(!after.sheet && after.pill === 'Void' && /Wrong address/.test(after.banner) && after.mark && !after.void, 'after: ' + JSON.stringify(after));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Manage Forms: edit makes the next version (old wording kept), a new form needs a title and wording, Archive asks
  // first, Restore doesn't.
  async manage(browser, base) {
    const d = await page(browser, base), p = d.page;
    await p.click(ROOT + ' .fm-head button:has-text("Manage Forms")'); await p.waitForTimeout(500);
    const s = await p.evaluate(() => ({ h: document.querySelector('#forms-root .fm-head h2').innerText, live: [...document.querySelectorAll('#forms-root .fm-signed')].map(x => x.querySelectorAll('.fm-tpl').length).join(','),
      sub: document.querySelector('#forms-root .fm-tpl[data-fm-tpl="form-2"] .fm-tpl-t span').innerText }));
    await p.click(ROOT + ' .fm-tpl[data-fm-tpl="form-2"] button:has-text("Edit")'); await p.waitForTimeout(400);
    const e0 = await p.evaluate(() => ({ h: document.querySelector('#forms-root .fm-head h2').innerText, title: document.getElementById('fm-t-title').value, opts: [...document.querySelectorAll('#forms-root [data-opt]')].map(c => c.dataset.opt + (c.checked ? '+' : '-')).join(','), save: document.getElementById('fm-t-save').innerText }));
    await p.fill('#fm-t-title', 'Gutter guard sign-off (new)'); await p.check('#forms-root [data-opt="email"]');
    await p.click('#fm-t-save'); await p.waitForTimeout(700);
    const puts1 = await calls(p, 'put');
    const view1 = await p.evaluate(() => window.hqForms.state.view);
    await p.click(ROOT + ' .fm-head button:has-text("New Form")'); await p.waitForTimeout(400);
    await p.click('#fm-t-save'); await p.waitForTimeout(250);
    const e1 = await p.evaluate(() => [...document.querySelectorAll('#forms-root .fm-err')].map(e => e.innerText).join('|'));
    await p.click(ROOT + ' .fm-foot button:has-text("Cancel")'); await p.waitForTimeout(400);
    await p.click(ROOT + ' .fm-tpl[data-fm-tpl="damage-waiver"] button:has-text("Archive")'); await p.waitForTimeout(300);
    const dlg = await txt(p, '.hqc-box');
    await confirmOk(p);
    await p.click(ROOT + ' .fm-tpl[data-fm-tpl="form-3"] button:has-text("Restore")'); await p.waitForTimeout(500);
    const puts = await calls(p, 'put');
    const end = await p.evaluate(() => [...document.querySelectorAll('#forms-root .fm-signed')].map(x => [...x.querySelectorAll('.fm-tpl')].map(t => t.dataset.fmTpl).join('+')).join(','));
    await d.close();
    check(s.h === 'Manage Forms' && s.live === '2,1' && /Version 3, edited by Tim Cook/.test(s.sub), 'manage: ' + JSON.stringify(s));
    check(e0.h === 'Edit Gutter guard sign-off' && e0.title === 'Gutter guard sign-off' && e0.opts === 'phone+,email-,notes-,photos-' && e0.save === 'Save Version 4', 'edit: ' + JSON.stringify(e0));
    const r = puts1[0] && puts1[0].rec;
    check(puts1.length === 1 && puts1[0].id === 'form-2' && r.version === 4 && r.title === 'Gutter guard sign-off (new)' && r.fields.email === true && r.previous.length === 1 && r.previous[0].version === 3 && view1 === 'manage', 'save: ' + JSON.stringify(puts1).slice(0, 300));
    check(e1 === 'Enter a title.|Enter the wording.', 'new form checks: ' + e1);
    check(/Archive Damage waiver\?/.test(dlg), 'archive confirm: ' + dlg);
    check(puts.length === 3 && puts[1].id === 'damage-waiver' && puts[1].rec.archived === true && puts[2].id === 'form-3' && puts[2].rec.archived === false, 'archive/restore: ' + JSON.stringify(puts.map(x => [x.id, x.rec.archived])));
    check(/form-3/.test(end.split(',')[0]) && end.split(',')[1] === 'damage-waiver', 'lists: ' + end);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // A tech sees only the forms they collected, and no Manage Forms or search.
  async tech(browser, base) {
    const d = await page(browser, base, { role: 'field' }), p = d.page;
    await p.evaluate(() => window.hqForms.home()); await p.waitForTimeout(700);
    const s = await p.evaluate(() => ({ rows: [...document.querySelectorAll('#forms-root .fm-row b')].map(b => b.innerText).join('|'), manage: !!document.querySelector('#forms-root .fm-head .fx-btn'), tools: !!document.querySelector('#forms-root .fm-tools'), label: document.querySelector('#forms-root .fm-signed .pc-l').innerText }));
    await d.close();
    check(s.rows === 'Bo Park' && !s.manage && !s.tools && s.label === 'Forms you collected', 'tech: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones: the blue header carries the first form with Fill In and this week's count; date chips; signatures on rows.
  async phone(browser, base) {
    const d = await page(browser, base, { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page;
    await p.waitForTimeout(600);
    const s = await p.evaluate(() => ({ hero: !!document.querySelector('#forms-root .pgh.fmh'), tpl: (document.querySelector('#forms-root .gx-ftpl b') || {}).innerText,
      big: (document.querySelector('#forms-root .fmh-big') || {}).innerText, chips: [...document.querySelectorAll('#forms-root .gx-fm-chips button')].map(b => b.innerText + (b.classList.contains('on') ? '*' : '')).join(','),
      sigs: document.querySelectorAll('#forms-root .gx-sig i').length }));
    await shot(p, 'phone');
    await p.click(ROOT + ' .gx-fm-chips button:has-text("This Week")'); await p.waitForTimeout(300);
    const wk = await p.evaluate(() => document.querySelectorAll('#forms-root .fm-row').length);
    await p.click(ROOT + ' .gx-fill'); await p.waitForTimeout(500);
    const v = await p.evaluate(() => window.hqForms.state.view + ':' + (window.hqForms.state.tpl || {}).id);
    await d.close();
    check(s.hero && s.tpl === 'Damage waiver' && /^1\s*signed this week/.test(s.big), 'hero: ' + JSON.stringify(s));
    check(s.chips === 'This Week,This Month,All*' && s.sigs === 3, 'chips/sigs: ' + JSON.stringify(s));
    check(wk === 2 && v === 'fill:damage-waiver', 'week/fill: ' + wk + ' ' + v);
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The signed list can't load: the banner says so; the forms still show from the copy on this phone.
  async errors(browser, base) {
    const d = await page(browser, base, { fx: { subsFail: true } }), p = d.page;
    const s = await p.evaluate(() => ({ banner: (document.querySelector('#forms-root .fm-signed .fx-banner') || {}).innerText, cards: document.querySelectorAll('#forms-root .fm-card').length }));
    await d.close();
    check(/Couldn’t load signed forms/.test(s.banner || '') && s.cards === 2, 'errors: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // The menu's form links (js/layout.js) call hqForms.start(id) before js/forms.js has loaded: it opens straight to filling in.
  async menu_start(browser, base) {
    const d = await open(browser, base + '?demo', {}), p = d.page;
    await fake(p);
    const before = await p.evaluate(() => !!(window.hqForms && window.hqForms.fn));
    await p.evaluate(() => window.hqForms.start('form-2')); await p.waitForTimeout(1500);
    const s = await p.evaluate(() => ({ view: window.hqForms.state.view, h: (document.querySelector('#forms-root .fm-head h2') || {}).innerText, active: document.getElementById('forms').classList.contains('active') }));
    await d.close();
    check(!before && s.view === 'fill' && s.h === 'Gutter guard sign-off' && s.active, 'menu start: ' + JSON.stringify([before, s]));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // ?forms=old: the previous page draws and the React one stays off on this device.
  async old_switch(browser, base) {
    const d = await page(browser, base, { q: '&forms=old' }), p = d.page;
    const s = await p.evaluate(() => ({ cls: document.documentElement.classList.contains('hq-rforms'), react: document.getElementById('forms-root').classList.contains('rfm'), legacy: document.querySelectorAll('#forms-root .fm-card[onclick]').length }));
    await d.close();
    check(!s.cls && !s.react && s.legacy === 2, 'old page: ' + JSON.stringify(s));
    check(!d.errors.length, d.errors.join(' | '));
  },
  // With motion on: the fill view and the customer view arrive, nothing blurs or loops.
  async motion(browser, base) {
    const d = await page(browser, base, { motion: true }), p = d.page;
    await startFill(p, 'form-2'); await p.waitForTimeout(600);
    const c1 = await calm(p, ROOT);
    await p.fill('#fm-f-customerName', 'Eve Ng'); await p.fill('#fm-f-address', '5 Bay St');
    await p.click('#fm-hand'); await p.waitForTimeout(80);
    const mid = await p.evaluate(() => getComputedStyle(document.getElementById('fm-kiosk')).opacity);
    await p.waitForTimeout(700);
    const c2 = await calm(p, '#fm-kiosk');
    const end = await p.evaluate(() => getComputedStyle(document.getElementById('fm-kiosk')).opacity);
    await d.close();
    check(end === '1' && Number(mid) < 1, 'kiosk did not arrive with motion: ' + mid + ' -> ' + end);
    check(!c1.blur.length && !c1.looping.length && !c1.css.length && !c2.blur.length && !c2.looping.length, 'calm: ' + JSON.stringify([c1, c2]));
    check(!d.errors.length, d.errors.join(' | '));
  }
};
run(CASES, 8883);
