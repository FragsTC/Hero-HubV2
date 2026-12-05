// Forms (js/forms.js) tests. Run from the repo root:  node tests/forms/forms-test.js <case>   (or "all")
// Needs the app served at BASE (default http://127.0.0.1:8791/). SHOTS=<dir> also saves screenshots (case "shots").
// The data layer is faked on top of tests/boards' signedInPage: hub_form_templates / hub_form_submissions rows live in
// window.__fm.tables; HubDB.insert / put / get / upload and client.from(<form table>) read and write them and log every
// call in window.__fm.calls. With the phone offline (context.setOffline) writes throw TypeError('Failed to fetch').
const path = require('path');
const { chromium } = require('playwright');
const { signedInPage, VP } = require('../boards/ui-test.js');
const SHOTS = process.env.SHOTS || '';

function check(cond, msg) { if (!cond) throw new Error(msg); }
const noErrors = (s) => check(!s.errors.length, 'page errors: ' + s.errors.join(' | '));
async function noHScroll(page) { return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); }

const SIG = 'data:image/png;base64,' + 'iVBORw0KGgo'.padEnd(400, 'A');
function signed(id, o = {}) {
  const fields = Object.assign({ customerName: 'Jane Doe', address: '12 Oak Street', phone: '555-0100', email: '', date: '2026-12-01', notes: 'Back slider seal already fogged' }, o.fields || {});
  return { id, created_at: o.at || '2026-12-01T15:00:00Z', created_by: o.by || 'u1', created_by_name: o.byName || 'Tim Cook',
    data: Object.assign({ id, templateId: 'damage-waiver', templateTitle: 'Damage waiver', templateVersion: 1, intro: 'Please read this.', clause: 'First paragraph.\n\nSecond paragraph.',
      fields, shownFields: { phone: true, email: true, notes: true, photos: true }, photos: o.photos || [], agreeText: 'I have read and agree to this form.', printedName: fields.customerName, signature: SIG, agreed: true,
      signedAt: o.at || '2026-12-01T15:00:00Z', collectedBy: o.byName || 'Tim Cook', collectedById: o.by || 'u1', device: 'phone', status: 'signed' }, o.data || {}) };
}
const FIXTURE_SUBS = [
  signed('fs-a', { fields: { customerName: 'Jane Doe', address: '12 Oak Street' }, at: '2026-12-01T15:00:00Z', photos: [{ path: 'u1/fs-a/1.jpg', label: 'Back bedroom, cracked lower pane', takenAt: '2026-12-01T14:50:00Z' }, { path: 'u1/fs-a/2.jpg', label: 'Torn screen, kitchen', takenAt: '2026-12-01T14:52:00Z' }] }),
  signed('fs-b', { fields: { customerName: 'Marcus Lee', address: '400 W. Pine Ave, Apt 2' }, at: '2026-11-20T18:00:00Z', by: 'u9', byName: 'Field Fred' }),
  signed('fs-c', { fields: { customerName: 'Priya Shah', address: '88 Harbor Road' }, at: '2026-11-02T13:00:00Z', data: { status: 'void', voidReason: 'Wrong address', voidedBy: 'Tim Cook', voidedAt: '2026-11-02T16:00:00Z' } })
];

async function openForms(browser, opts = {}) {
  const s = await signedInPage(browser, { role: opts.role || 'field', viewport: opts.viewport || VP.phone, theme: opts.theme || 'light' });
  await s.page.evaluate(({ subs, templates }) => {
    const fm = window.__fm = { tables: { hub_form_templates: {}, hub_form_submissions: {} }, calls: [] };
    (templates || []).forEach(t => { fm.tables.hub_form_templates[t.id] = { id: t.id, data: t, created_at: '2026-12-01T00:00:00Z' }; });
    // A real signature image for the fixtures (drawn here, so the detail screen shows one).
    const sc = document.createElement('canvas'); sc.width = 360; sc.height = 110; const sx = sc.getContext('2d');
    sx.strokeStyle = '#111c2d'; sx.lineWidth = 3; sx.lineCap = 'round'; sx.beginPath(); sx.moveTo(14, 70);
    for (let i = 0; i <= 60; i++) sx.lineTo(14 + i * 5.4, 62 - Math.sin(i / 4) * 30 + (i % 7));
    sx.stroke(); const sig = sc.toDataURL('image/png');
    (subs || []).forEach(r => { const c = JSON.parse(JSON.stringify(r)); c.data.signature = sig; fm.tables.hub_form_submissions[r.id] = c; });
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const net = () => { if (!navigator.onLine) throw new TypeError('Failed to fetch'); };
    const toRec = (row) => Object.assign({}, row.data, { id: row.id });
    const me = () => (window.authUser || {}).uid;
    const mgr = () => ['admin', 'manager'].indexOf((window.authUser || {}).role) >= 0;
    const origGetMap = HubDB.getMap;
    HubDB.getMap = async (t, o) => {
      if (!/^hub_form/.test(t)) return {};
      net();
      const out = {}; Object.values(fm.tables[t]).forEach(r => { out[r.id] = toRec(r); }); return clone(out);
    };
    HubDB.get = async (t, id) => { net(); const r = (fm.tables[t] || {})[id]; return r ? clone(toRec(r)) : null; };
    HubDB.insert = async (t, id, d) => {
      net(); fm.calls.push({ kind: 'insert', table: t, id });
      if (fm.tables[t][id]) throw Object.assign(new Error('duplicate key value violates unique constraint'), { cause: { code: '23505' } });
      fm.tables[t][id] = { id, data: clone(d), created_at: new Date().toISOString(), created_by: me() }; return d;
    };
    HubDB.put = async (t, id, d) => { net(); fm.calls.push({ kind: 'put', table: t, id }); (fm.tables[t] = fm.tables[t] || {})[id] = { id, data: clone(d), created_at: new Date().toISOString() }; return d; };
    HubDB.upload = async (b, p, f) => { net(); fm.calls.push({ kind: 'upload', bucket: b, path: p, size: f && f.size, type: f && f.type }); return p; };
    HubDB.fileUrl = async () => 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="160" height="120" fill="#c9d6e8"/><path d="M20 100 L70 40 L100 80 L120 60 L150 100Z" fill="#7f95b5"/></svg>');
    const prevFrom = HubDB.client.from;
    HubDB.client.from = (t) => {
      if (!/^hub_form/.test(t)) return prevFrom(t);
      const call = { kind: 'from', table: t, ops: [] }; fm.calls.push(call);
      const q = {};
      ['select', 'order', 'limit', 'eq'].forEach(k => { q[k] = (...a) => { call.ops.push([k].concat(clone(a))); return q; }; });
      q.update = (v) => { call.write = 'update'; call.values = clone(v); return q; };
      const run = () => {
        try { net(); } catch (e) { return Promise.reject(e); }
        const rows = Object.values(fm.tables[t]);
        if (call.write === 'update') {
          const eq = call.ops.find(o => o[0] === 'eq'); const row = fm.tables[t][eq[2]];
          if (!mgr()) return Promise.resolve({ data: null, error: { message: 'new row violates row-level security policy', code: '42501' } });
          row.data = call.values.data; return Promise.resolve({ data: null, error: null });
        }
        const vis = rows.filter(r => mgr() || r.created_by === me());
        return Promise.resolve({ data: vis.map(r => ({ id: r.id, created_at: r.created_at, created_by: r.created_by, created_by_name: r.created_by_name, templateTitle: r.data.templateTitle, customerName: r.data.fields.customerName, address: r.data.fields.address, signedAt: r.data.signedAt, status: r.data.status, collectedBy: r.data.collectedBy, collectedById: r.data.collectedById, photos: r.data.photos })), error: null });
      };
      q.then = (a, b) => run().then(a, b);
      return q;
    };
    try { localStorage.removeItem('hh-form-templates-v1'); } catch (e) {}
    goTo('forms');
  }, { subs: opts.subs || [], templates: opts.templates || [] });
  // On phones the first form's Fill in sits in the blue hero card and its card is hidden (approved redesign), so wait for it in the DOM.
  await s.page.waitForSelector('#forms-root .fm-card:not(.is-skel)', { timeout: 5000, state: 'attached' });
  await s.page.waitForTimeout(150);
  return s;
}
const fm = (page) => page.evaluate(() => ({ tables: window.__fm.tables, calls: window.__fm.calls.filter(c => c.kind !== 'from') }));

async function pngFile(page) {
  return page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d');
    x.fillStyle = '#9fb3c8'; x.fillRect(0, 0, 640, 480); x.strokeStyle = '#333'; x.lineWidth = 6; x.beginPath(); x.moveTo(100, 100); x.lineTo(300, 350); x.lineTo(500, 120); x.stroke();
    return c.toDataURL('image/png').split(',')[1];
  });
}
async function fill(page, { photo = false } = {}) {
  await page.click('#forms-root .gx-fill:visible, #forms-root .fm-card:visible >> nth=0');
  await page.waitForSelector('#fm-f-customerName');
  await page.fill('#fm-f-customerName', 'Alex Morgan');
  await page.fill('#fm-f-address', '27 Birch Lane, Springfield');
  await page.fill('#fm-f-phone', '555-0142');
  await page.fill('#fm-f-notes', 'Two screens on the porch are already torn.');
  if (photo) {
    const b64 = await pngFile(page);
    await page.setInputFiles('#fm-ph-in', { name: 'porch.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
    await page.waitForSelector('.fm-ph-label');
    await page.fill('.fm-ph-label', 'Porch, torn screen left of door');
  }
}
async function drawSignature(page) {
  const box = await page.locator('#fm-canvas').boundingBox();
  const x = box.x, y = box.y + box.height * 0.55, w = box.width;
  await page.mouse.move(x + w * 0.12, y);
  await page.mouse.down();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    await page.mouse.move(x + w * (0.12 + 0.6 * t), y - Math.sin(t * Math.PI * 3) * box.height * 0.22, { steps: 2 });
  }
  await page.mouse.up();
  await page.mouse.move(x + w * 0.5, y - 30); await page.mouse.down(); await page.mouse.move(x + w * 0.8, y + 6, { steps: 8 }); await page.mouse.up();
}
const signDisabled = (page) => page.$eval('#fm-k-sign', b => b.disabled);

const CASES = {
  // fill -> hand to customer -> draw with the mouse -> sign -> saved record holds the snapshot and the signature.
  async flow(browser) {
    const s = await openForms(browser, { viewport: VP.desktop });
    const { page } = s;
    check(await page.$eval('.fm-card strong', e => e.textContent) === 'Damage waiver', 'default waiver card shown');
    await fill(page, { photo: true });
    // Required fields: empty name blocks the hand-over.
    await page.fill('#fm-f-customerName', '');
    await page.click('#fm-hand');
    check(!(await page.$('#fm-kiosk')), 'no customer view without a name');
    check(await page.$eval('#fm-e-customerName', e => !e.hidden), 'name error shown');
    await page.fill('#fm-f-customerName', 'Alex Morgan');
    await page.click('#fm-hand');
    await page.waitForSelector('#fm-kiosk');
    check(await page.evaluate(() => getComputedStyle(document.getElementById('m-topbar')).visibility === 'hidden'), 'app chrome hidden');
    const k = await page.$eval('#fm-kiosk', e => e.innerText);
    check(k.includes('Alex Morgan') && k.includes('27 Birch Lane') && k.includes('Already damaged before we started') && k.includes('Porch, torn screen left of door'), 'customer view shows details + labelled photos');
    check(k.includes('agree the items shown were damaged before work began'), 'photo agree wording');
    check(k.includes('Window Hero is not responsible for damage that comes from a condition'), 'clause shown');
    check(!k.includes('attorney'), 'attorney note not on customer screen');
    await page.check('#fm-k-agree');
    await page.fill('#fm-k-name', 'Alex Morgan');
    check(await signDisabled(page), 'sign disabled before signature');
    await drawSignature(page);
    check(!(await signDisabled(page)), 'sign enabled after signature');
    await page.click('#fm-k-sign');
    await page.waitForSelector('.fm-k-done');
    check((await page.$eval('.fm-k-done h1', e => e.textContent)).includes('hand the phone back'), 'done screen');
    const st = await fm(page);
    const rows = Object.values(st.tables.hub_form_submissions);
    check(rows.length === 1, 'one submission saved');
    const d = rows[0].data;
    check(d.templateId === 'damage-waiver' && d.templateVersion === 1 && /reasonable care/.test(d.clause) && d.intro, 'clause/template snapshot');
    check(d.fields.customerName === 'Alex Morgan' && d.fields.address === '27 Birch Lane, Springfield' && d.fields.phone === '555-0142' && /^\d{4}-\d{2}-\d{2}$/.test(d.fields.date), 'field values');
    check(/^data:image\/png;base64,/.test(d.signature) && d.signature.length < 60000 && d.signature.length > 500, 'signature data URL ' + d.signature.length);
    check(d.printedName === 'Alex Morgan' && d.agreed === true && d.status === 'signed' && d.collectedById === 'u1' && d.signedAt, 'signer fields');
    check(d.photos.length === 1 && d.photos[0].label === 'Porch, torn screen left of door' && /^u1\//.test(d.photos[0].path) && d.photos[0].takenAt, 'photo snapshot ' + JSON.stringify(d.photos));
    check(/damaged before work began/.test(d.agreeText), 'agree text snapshot');
    check(st.calls.some(c => c.kind === 'upload' && c.bucket === 'hub-form-files'), 'photo uploaded to hub-form-files');
    check(st.calls.some(c => c.kind === 'insert'), 'saved with insert, not put');
    await page.click('#fm-k-cont');
    await page.waitForSelector('#fm-doc');
    check(!(await page.$('#fm-kiosk')), 'customer view closed');
    const doc = await page.$eval('#fm-doc', e => e.innerText);
    check(doc.includes('Alex Morgan') && doc.includes('Collected by') && doc.includes('Form version 1'), 'detail shows saved form');
    noErrors(s); await s.close();
  },
  // Sign stays disabled without a signature, and with only a dot.
  async needsSignature(browser) {
    const s = await openForms(browser, { viewport: VP.phone });
    const { page } = s;
    await fill(page);
    await page.click('#fm-hand');
    await page.waitForSelector('#fm-kiosk');
    check(await signDisabled(page), 'disabled at start');
    await page.check('#fm-k-agree'); await page.fill('#fm-k-name', 'Alex Morgan');
    check(await signDisabled(page), 'disabled with box + name only');
    const box = await page.locator('#fm-canvas').boundingBox();
    await page.mouse.click(box.x + 60, box.y + 60);
    check(await signDisabled(page), 'a tap is not a signature');
    await drawSignature(page);
    check(!(await signDisabled(page)), 'enabled after signing');
    await page.click('#fm-k-clear');
    check(await signDisabled(page), 'disabled after Clear');
    await drawSignature(page);
    await page.uncheck('#fm-k-agree');
    check(await signDisabled(page), 'disabled without the box');
    // Back asks first.
    await page.click('#fm-k-back');
    await page.waitForSelector('.fm-dlg');
    await page.click('.fm-dlg [data-ok]');
    check(!(await page.$('#fm-kiosk')), 'back closes the customer view');
    check(await page.$eval('#fm-f-customerName', e => e.value) === 'Alex Morgan', 'tech form kept');
    check(Object.keys((await fm(page)).tables.hub_form_submissions).length === 0, 'nothing saved');
    check(await noHScroll(page), 'no horizontal scroll');
    noErrors(s); await s.close();
  },
  // No signal: the signed form waits on the phone and sends itself later.
  async offline(browser) {
    const s = await openForms(browser, { viewport: VP.phone });
    const { page } = s;
    await fill(page);
    await page.click('#fm-hand');
    await page.waitForSelector('#fm-kiosk');
    await page.check('#fm-k-agree'); await page.fill('#fm-k-name', 'Alex Morgan');
    await drawSignature(page);
    await page.context().setOffline(true);
    await page.click('#fm-k-sign');
    await page.waitForSelector('.fm-k-done');
    const q = await page.evaluate(() => HQOutbox.items().map(i => ({ kind: i.kind, table: i.table })));
    check(q.length === 1 && q[0].kind === 'insert' && q[0].table === 'hub_form_submissions', 'queued ' + JSON.stringify(q));
    await page.click('#fm-k-cont');
    await page.waitForSelector('#fm-doc');
    check(/Waiting to send|Saved on this phone/.test(await page.$eval('#forms-root', e => e.innerText)), 'detail marked waiting');
    await page.click('#m-outbox-btn');
    check((await page.$eval('#m-outbox-pop', e => e.innerText)).includes('Signed form') && (await page.$eval('#m-outbox-pop', e => e.innerText)).includes('Alex'), 'outbox label');
    await page.keyboard.press('Escape');
    await page.context().setOffline(false);
    await page.evaluate(() => HQOutbox.flush());
    await page.waitForTimeout(300);
    check(Object.keys((await fm(page)).tables.hub_form_submissions).length === 1 && (await page.evaluate(() => HQOutbox.count())) === 0, 'sent when back online');
    // Sending the same form twice (answer lost) counts as sent.
    noErrors(s); await s.close();
  },
  // Managers: all signed forms, search by address (partial, any case, abbreviations), date filter, photo count; void.
  async manager(browser) {
    const s = await openForms(browser, { role: 'manager', viewport: VP.desktop, subs: FIXTURE_SUBS });
    const { page } = s;
    await page.waitForSelector('.fm-row');
    check((await page.$$('.fm-row')).length === 3, 'manager sees all 3');
    check((await page.$eval('.fm-list', e => e.innerText)).includes('2 photos'), 'photo count on row');
    await page.fill('#fm-q', 'oak st');
    check((await page.$$('.fm-row')).length === 1 && (await page.$eval('.fm-row', e => e.innerText)).includes('Jane Doe'), 'address search with abbreviation');
    await page.fill('#fm-q', 'PINE AVE');
    check((await page.$$('.fm-row')).length === 1 && (await page.$eval('.fm-row', e => e.innerText)).includes('Marcus'), 'case-insensitive partial');
    await page.fill('#fm-q', '');
    await page.fill('#fm-from', '2026-11-15');
    await page.dispatchEvent('#fm-from', 'change');
    check((await page.$$('.fm-row')).length === 2, 'date filter');
    await page.click('.fm-tools .fx-btn');
    await page.click('.fm-row >> text=Jane Doe');
    await page.waitForSelector('#fm-doc');
    check((await page.$$('#fm-doc .fm-tile img')).length === 2, 'photos shown');
    check((await page.$eval('#fm-doc', e => e.innerText)).includes('Back bedroom, cracked lower pane'), 'photo labels');
    await page.click('text=Void');
    await page.waitForSelector('.fm-dlg');
    await page.click('.fm-dlg [data-ok]');
    check(await page.$eval('#fm-dlg-e', e => !e.hidden), 'reason required');
    await page.fill('#fm-dlg-r', 'Customer cancelled');
    await page.click('.fm-dlg [data-ok]');
    await page.waitForSelector('.fm-doc.is-void');
    const st = await fm(page);
    const a = st.tables.hub_form_submissions['fs-a'].data;
    check(a.status === 'void' && a.voidReason === 'Customer cancelled' && /^data:image\/png/.test(a.signature) && a.signature.length > 500 && a.fields.customerName === 'Jane Doe', 'void keeps the form');
    check(!(await page.$('text=Void form')) && (await page.$$('.fm-actions .fx-btn')).length === 1, 'void button gone');
    noErrors(s); await s.close();
  },
  // A tech sees only their own signed forms and no manager tools.
  async staffScope(browser) {
    const s = await openForms(browser, { role: 'field', viewport: VP.phone, subs: FIXTURE_SUBS });
    const { page } = s;
    await page.waitForSelector('.fm-row');
    check((await page.$$('.fm-row')).length === 2, 'only own forms (u1)');
    check(!(await page.$('#fm-q')) && !(await page.$('text=Manage forms')), 'no manager tools');
    await page.click('.fm-row');
    await page.waitForSelector('#fm-doc');
    check(!(await page.$('text=Void')) && !(await page.$('text=Print / save as PDF')), 'no void/print for staff');
    noErrors(s); await s.close();
  },
  // Manage: edit makes a new version; archive hides it from techs.
  async manage(browser) {
    const s = await openForms(browser, { role: 'admin', viewport: VP.desktop });
    const { page } = s;
    await page.click('text=Manage forms');
    await page.waitForSelector('.fm-tpl');
    check((await page.$eval('#forms-root', e => e.innerText)).includes('have your attorney review before relying on it'), 'attorney note');
    await page.click('.fm-tpl .fx-btn >> text=Edit');
    await page.fill('#fm-t-clause', 'New first paragraph.\n\nNew second paragraph.');
    await page.uncheck('[data-opt="email"]');
    await page.click('#fm-t-save');
    await page.waitForSelector('.fm-tpl');
    let t = (await fm(page)).tables.hub_form_templates['damage-waiver'].data;
    check(t.clause.startsWith('New first') && t.fields.email === false && t.version === 1, 'built-in saved as version 1 ' + t.version);
    await page.click('.fm-tpl .fx-btn >> text=Edit');
    await page.fill('#fm-t-title', 'Damage waiver (2027)');
    await page.click('#fm-t-save');
    await page.waitForTimeout(200);
    t = (await fm(page)).tables.hub_form_templates['damage-waiver'].data;
    check(t.version === 2 && t.previous.length === 1 && t.previous[0].version === 1, 'edit bumps version and keeps the old one');
    await page.click('text=New form');
    await page.fill('#fm-t-title', 'Roof access consent');
    await page.fill('#fm-t-clause', 'You allow us onto the roof.');
    await page.click('#fm-t-save');
    await page.waitForTimeout(200);
    const all = Object.values((await fm(page)).tables.hub_form_templates).map(r => r.data);
    check(all.some(x => x.title === 'Roof access consent' && x.version === 1), 'new template');
    await page.click('.fm-tpl:has-text("Roof access") >> text=Archive');
    await page.click('.fm-dlg [data-ok]');
    await page.waitForTimeout(200);
    check(Object.values((await fm(page)).tables.hub_form_templates).some(r => r.data.title === 'Roof access consent' && r.data.archived), 'archived');
    await page.click('.fm-back');
    check((await page.$$('.fm-card')).length === 1, 'archived form hidden from the list');
    noErrors(s); await s.close();
  },
  async shots(browser) {
    if (!SHOTS) return;
    const shot = (page, n) => page.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: false });
    for (const [vpName, vp, theme] of [['desktop', VP.desktop, 'light'], ['desktop', VP.desktop, 'dark'], ['phone', VP.phone, 'light'], ['phone', VP.phone, 'dark']]) {
      const tag = vpName + '-' + theme;
      const s = await openForms(browser, { role: 'manager', viewport: vp, theme, subs: FIXTURE_SUBS });
      const { page } = s;
      await page.waitForSelector('.fm-row');
      await shot(page, 'forms-home-' + tag);
      await fill(page, { photo: true });
      await page.evaluate(() => document.querySelector('#fm-photos').scrollIntoView({ block: 'center' }));
      await shot(page, 'forms-fill-' + tag);
      await page.click('#fm-hand');
      if (!(await page.waitForSelector('#fm-kiosk', { timeout: 4000 }).then(() => true, () => false))) throw new Error('no customer view ' + tag + ' ' + JSON.stringify(await page.evaluate(() => ({ view: hqForms.state.view, d: hqForms.state.draft && hqForms.state.draft.fields, errs: [...document.querySelectorAll('.fm-err:not([hidden])')].map(e => e.id + e.textContent) }))) + s.errors.join('|'));
      await shot(page, 'forms-customer-top-' + tag);
      await page.check('#fm-k-agree'); await page.fill('#fm-k-name', 'Alex Morgan');
      await page.evaluate(() => document.getElementById('fm-pad').scrollIntoView({ block: 'center' }));
      await drawSignature(page);
      await shot(page, 'forms-customer-sign-' + tag);
      await page.click('.fm-tile'); await page.waitForSelector('.fm-zoom');
      await shot(page, 'forms-customer-photo-' + tag);
      await page.click('.fm-zoom-x');
      await page.click('#fm-k-sign'); await page.waitForSelector('.fm-k-done');
      await shot(page, 'forms-customer-done-' + tag);
      await page.click('#fm-k-cont'); await page.waitForSelector('#fm-doc');
      await page.waitForTimeout(150);
      await shot(page, 'forms-detail-' + tag);
      await page.evaluate(() => hqForms.open('fs-a')); await page.waitForSelector('#fm-doc .fm-tile img');
      await page.evaluate(() => document.querySelector('#fm-doc-photos').scrollIntoView({ block: 'center' }));
      await shot(page, 'forms-detail-photos-' + tag);
      await page.evaluate(() => hqForms.open('fs-c')); await page.waitForSelector('.fm-doc.is-void');
      await shot(page, 'forms-detail-void-' + tag);
      await page.evaluate(() => hqForms.manage()); await page.waitForSelector('.fm-tpl');
      await shot(page, 'forms-manage-' + tag);
      await page.evaluate(() => hqForms.edit('damage-waiver')); await page.waitForSelector('#fm-t-clause');
      await shot(page, 'forms-edit-' + tag);
      check(await noHScroll(page), 'no h-scroll ' + tag);
      if (vpName === 'desktop' && theme === 'light') {
        await page.evaluate(() => document.body.classList.add('fm-print'));
        await page.emulateMedia({ media: 'print' });
        await page.evaluate(() => hqForms.open('fs-a')); await page.waitForSelector('#fm-doc .fm-tile img'); await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SHOTS, 'forms-print-preview.png'), fullPage: true });
        await page.emulateMedia({ media: 'screen' });
        await page.evaluate(() => document.body.classList.remove('fm-print'));
      }
      noErrors(s); await s.close();
    }
    const f = await openForms(browser, { role: 'field', viewport: VP.phone, subs: FIXTURE_SUBS });
    await f.page.waitForSelector('.fm-row');
    await f.page.screenshot({ path: path.join(SHOTS, 'forms-home-tech-phone-light.png') });
    noErrors(f); await f.close();
  }
};

module.exports = { openForms, fill, FIX: FIXTURE_SUBS };
if (require.main === module) (async () => {
  const want = process.argv[2] || 'all';
  const names = want === 'all' ? Object.keys(CASES) : want.split(',');
  const browser = await chromium.launch();
  let failed = 0;
  for (const n of names) {
    if (!CASES[n]) { console.log('FAIL ' + n + ': unknown case'); failed++; continue; }
    try { await CASES[n](browser); console.log('PASS ' + n); }
    catch (e) { console.log('FAIL ' + n + ': ' + e.message.split('\n')[0]); failed++; }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
