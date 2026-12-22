// The truck garage on the Trucks page (HeroHub_v104/src/trucks/Garage.jsx) on the built app in demo mode.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/garage/garage-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8898);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webp: 'image/webp' };
function check(c, m) { if (!c) throw new Error(m); }
function serve(port, root) {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (!/\.[^/]*$/.test(p)) p = '/index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => s.listen(port, '127.0.0.1', () => r(s)));
}
const ROOT = '#hq-trucks-root';
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1600, height: 1400 }, serviceWorkers: 'block', reducedMotion: opts.still ? 'reduce' : 'no-preference', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/new Trucks page did not load|new Trucks page hit an error|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.goTo('truckinspect'));
  await page.waitForFunction(() => document.querySelector('#hq-trucks-root [data-tg-bay], #hq-trucks-root [data-rk-truck], #hq-trucks-root .rk-empty'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1800);     // the tool list and the Team Directory load alongside
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name, sel) => (sel ? page.locator(sel) : page).screenshot({ path: path.join(__dirname, 'shots', name + '.png') });
const pick = async (p, t) => { await p.locator(ROOT + ' [data-tg-door="' + t + '"]').click(); await p.waitForTimeout(600); };
const bay = p => p.locator(ROOT + ' [data-tg-bay]').getAttribute('data-tg-bay');

const CASES = {
  // A computer opens on the garage: one door per truck, the bay of the truck that most needs a look, nothing looping.
  async desktop(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const s = await p.evaluate(() => ({ fleet: window.HQField.trucks([]).map(t => t.name), doors: [...document.querySelectorAll('[data-tg-door]')].map(e => e.getAttribute('data-tg-door')),
      on: [...document.querySelectorAll('[data-tg-door][aria-pressed="true"]')].map(e => e.getAttribute('data-tg-door')), table: document.querySelectorAll('#hq-trucks-root [data-rk-truck]').length,
      wide: document.documentElement.scrollWidth > window.innerWidth,
      loop: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-trucks-root') && a.effect.getComputedTiming().iterations === Infinity).length,
      blur: [...document.querySelectorAll('#hq-trucks-root [data-tg] *')].some(e => /blur/.test(getComputedStyle(e).backdropFilter)) }));
    check(s.doors.join() === s.fleet.join() && s.doors.length > 0, 'doors do not match the fleet: ' + JSON.stringify(s));
    check(s.on.length === 1 && s.on[0] === await bay(p), 'one door picked, and it is the bay showing: ' + JSON.stringify(s.on));
    check(s.table === s.fleet.length && !s.wide && !s.loop && !s.blur, 'board under it / sideways scroll / loop / blur: ' + JSON.stringify(s));
    // It opens on the truck that is out of service, with the tag on its mirror and the cone.
    const out = await p.evaluate(() => { const b = document.querySelector('[data-tg-bay]'); return { name: b.getAttribute('data-tg-bay'), cls: b.className, tag: /Do not/.test(b.querySelector('[data-tg-art]').textContent), st: window.HQField.state(b.getAttribute('data-tg-bay'), [], window.truckRows || []).shop }; });
    check(out.st && out.tag && /is-out/.test(out.cls), 'did not open on the out-of-service truck with its tag: ' + JSON.stringify(out));
    await shot(p, 'garage-out', ROOT + ' [data-tg]');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // Every part of a bay is the truck's real record: gear from Equipment, crew from the Team Directory, the last check.
  async real_data(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const names = await p.evaluate(() => window.HQField.trucks([]).map(t => t.name));
    for (const t of names) {
      await pick(p, t);
      const s = await p.evaluate(t => {
        const up = v => String(v || '').trim().toUpperCase(), inv = window.assetBuildInventory();
        const gear = Object.values(inv).filter(i => i.status === 'On Truck' && up(i.truck) === up(t) && i.tag !== 'CONSUMABLE' && i.category !== 'Truck / Vehicle').map(i => i.tag).sort();
        const crew = (window.empProfileData || []).filter(x => x && x.name && up(x.truck) === up(t)).map(x => x.name);
        const st = window.HQField.state(t, [], window.truckRows || []), cur = window.HQMaint.current(t, window.truckRows || []);
        const q = s => document.querySelector('#hq-trucks-root [data-tg-bay] ' + s);
        return { t, gear, shown: [...document.querySelectorAll('[data-tg-gear]')].map(e => e.getAttribute('data-tg-gear')).sort(), crew: crew.length, keys: document.querySelectorAll('[data-tg-key]').length,
          kind: window.HQField.detail(t).kind === 'van' ? 'van' : 'pickup', art: q('[data-tg-art]').getAttribute('data-tg-art'),
          last: st.last ? st.last.id : '', board: q('[data-tg-board]').tagName, stamp: (q('.tg-stamp') || { textContent: '' }).textContent, status: st.last ? st.last.status : '',
          odo: q('.tg-digits').getAttribute('aria-label'), miles: cur ? Math.round(cur.miles).toLocaleString('en-US') + ' miles' : 'No mileage reading yet',
          plate: q('.tg-plate-no').textContent, real: window.HQField.detail(t).plate || '' };
      }, t);
      check(s.shown.join() === s.gear.slice(0, 4).join() || (s.gear.length > 4 && s.shown.length === 4), t + ': gear on the wall is not the gear on the truck: ' + JSON.stringify(s));
      check(s.keys === Math.min(2, s.crew), t + ': keys do not match the crew: ' + JSON.stringify(s));
      check(s.art === s.kind, t + ': wrong drawing for a ' + s.kind);
      check((s.board === 'BUTTON') === !!s.last, t + ': clipboard opens only when there is an inspection');
      const want = { 'Out of Service': 'Failed', 'Needs Review': 'Review', Resolved: 'Fixed' }[s.status] || (s.last ? 'Passed' : '');
      check(s.stamp === want, t + ': stamp says ' + s.stamp + ', the record says ' + (s.status || 'none'));
      check(s.odo === s.miles, t + ': odometer ' + s.odo + ', want ' + s.miles);
      check(!s.real || s.plate === s.real, t + ': plate ' + s.plate + ', want ' + s.real);
    }
    // The clipboard opens that inspection; the main button does the next thing.
    const withCheck = names[0]; await pick(p, withCheck);
    await p.locator(ROOT + ' [data-tg-board]').click(); await p.waitForTimeout(700);
    check(await p.locator('.rk-layer').count() > 0, 'the clipboard did not open the inspection');
    await shot(p, 'garage-view');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // The joint check: whatever hangs is held. A hook's stem is drawn first (behind the thing) and its lip last (in front
  // of it); the key ring's lower arc is drawn after the tag, so it passes through the hole; nothing is drawn after the lip.
  async joints(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    const names = await p.evaluate(() => window.HQField.trucks([]).map(t => t.name));
    const seen = {};
    for (const t of names) {
      await pick(p, t);
      const r = await p.evaluate(() => {
        const bad = [], kinds = [];
        const lip = el => el && el.tagName === 'path' && /a[\d.]+ [\d.]+ 0 0 0 \d/.test(el.getAttribute('d') || '') && /#DDE3E8/i.test(el.getAttribute('stroke') || '');
        document.querySelectorAll('[data-tg-gear] svg').forEach(svg => {
          const k = svg.getAttribute('data-tg-kind'), kids = [...svg.children]; kinds.push(k);
          const g = kids.length === 1 && kids[0].tagName === 'g' ? [...kids[0].children] : kids;
          if (k === 'pole') { if (!/q0 7/.test(g[g.length - 1].getAttribute('d') || '')) bad.push('pole: clip arms are not in front'); return; }
          if (!lip(g[g.length - 1])) bad.push(k + ': the hook lip is not drawn last');
          if (g[0].tagName !== 'circle') bad.push(k + ': the peg is not drawn first');
          // the label sits below the drawing, never on it
          const a = svg.getBoundingClientRect(), b = svg.parentElement.querySelector('.tg-label').getBoundingClientRect();
          if (b.top < a.bottom - 1) bad.push(k + ': label overlaps the tool');
        });
        document.querySelectorAll('[data-tg-key] svg').forEach(svg => {
          const kids = [...svg.children], last = kids[kids.length - 1], grp = kids.find(e => e.tagName === 'g');
          if (!lip(last)) bad.push('keys: the hook lip is not drawn last');
          const inner = [...grp.children], ring = inner.findIndex(e => e.tagName === 'circle'), tagAt = inner.findIndex(e => e.tagName === 'g' && /rotate\(38/.test(e.getAttribute('transform') || '')), arc = inner.map((e, i) => (e.tagName === 'path' && /A12 12/.test(e.getAttribute('d') || '') ? i : -1)).filter(i => i >= 0);
          if (!(ring === 0 && tagAt > ring && arc.length === 2 && arc[0] > tagAt)) bad.push('keys: the ring does not pass through the tag');
        });
        // hooks meet the rack: the key rack's hooks start at its underside
        const rack = document.querySelector('.tg-rack'), key = document.querySelector('.tg-key svg');
        if (rack && key && Math.abs(key.getBoundingClientRect().top - (rack.getBoundingClientRect().top + 8)) > 1.5) bad.push('keys: hooks do not start at the rack');
        // tires on the floor: the truck drawing ends inside the floor band
        const art = document.querySelector('[data-tg-art]').getBoundingClientRect(), stage = document.querySelector('.tg-stage').getBoundingClientRect();
        if (art.bottom > stage.bottom + 1 || art.bottom < stage.bottom - 40) bad.push('truck: not standing on the floor (' + Math.round(stage.bottom - art.bottom) + 'px off)');
        return { bad, kinds };
      });
      r.kinds.forEach(k => { seen[k] = 1; });
      check(!r.bad.length, t + ': ' + r.bad.join('; '));
    }
    check(Object.keys(seen).length >= 2, 'the demo fleet should show at least two kinds of gear: ' + Object.keys(seen));
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // A truck we know nothing about shows empty hooks and blanks, never a made-up figure.
  async empty(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await p.evaluate(async () => { const f = window.HQField; await f.saveFleet(f.trucks([]).concat([{ name: 'Truck 77', model: '', plate: '', kind: 'pickup', active: true }])); });
    await p.waitForTimeout(600); await pick(p, 'Truck 77');
    const s = await p.evaluate(() => { const q = s => document.querySelector('#hq-trucks-root [data-tg-bay] ' + s), all = s => document.querySelectorAll('#hq-trucks-root [data-tg-bay] ' + s).length;
      return { gear: all('[data-tg-gear]'), bare: all('.tg-gear.is-bare'), note: !!q('.tg-tape'), keys: all('[data-tg-key]'), bareKeys: all('.tg-key.is-bare'), board: q('[data-tg-board]').tagName, paper: q('.tg-paper-s').textContent,
        ticks: all('.tg-tick, .tg-cross'), stamp: all('.tg-stamp'), odo: q('.tg-digits').getAttribute('aria-label'), digits: q('.tg-digits').textContent, hours: q('.tg-big').textContent, plate: q('.tg-plate').getAttribute('aria-label'),
        facts: q('.tg-facts').textContent, oil: q('.tg-oil').textContent, act: (q('[data-tg-act]') || { textContent: '' }).textContent }; });
    check(s.gear === 0 && s.bare === 2 && s.note && s.keys === 0 && s.bareKeys === 2, 'empty hooks: ' + JSON.stringify(s));
    check(s.board === 'DIV' && /No inspection yet/.test(s.paper) && s.ticks === 0 && s.stamp === 0, 'blank clipboard: ' + JSON.stringify(s));
    check(s.odo === 'No mileage reading yet' && s.digits === '' && /No reading yet/.test(s.hours) && s.plate === 'No plate on file' && /Not set up/.test(s.oil), 'blank shelf: ' + JSON.stringify(s));
    check(/Registration not set up/.test(s.facts) && /Open repairs None/.test(s.facts) && s.act === 'Inspect now', 'facts / action: ' + JSON.stringify(s));
    await shot(p, 'garage-empty', ROOT + ' [data-tg]');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // Garage or Board, kept on this device; the picked truck stays picked; a narrower window stacks the bay.
  async views(browser, base) {
    const d = await open(browser, base + '?demo'), p = d.page;
    await pick(p, 'Truck 3');
    await p.locator(ROOT + ' [data-rh-toggle="rk-v"] [data-rh-opt="board"]').click(); await p.waitForTimeout(500);
    check(await p.locator(ROOT + ' [data-rk-truck]').count() > 0 && !(await p.locator(ROOT + ' [data-tg]').count()), 'Board did not hide the garage');
    check(await p.evaluate(() => localStorage.getItem('hq-trucks-view')) === 'board', 'the choice was not kept');
    await p.locator(ROOT + ' [data-rh-toggle="rk-v"] [data-rh-opt="garage"]').click(); await p.waitForTimeout(500);
    check(await bay(p) === 'Truck 3', 'the picked truck was lost: ' + await bay(p));
    // The board sits under the garage and follows the door; on a wide window so do the details beside it.
    await p.setViewportSize({ width: 1800, height: 1400 }); await p.waitForTimeout(600);
    await pick(p, 'Truck 2');
    const y = await p.evaluate(() => ({ on: [...document.querySelectorAll('[data-rk-truck].is-on')].map(e => e.getAttribute('data-rk-truck')).join(), det: (document.querySelector('.tb-side [data-tb-details]') || { getAttribute: () => '' }).getAttribute('data-tb-details') }));
    check(y.on === 'Truck 2' && y.det === 'Truck 2', 'door and board disagree: ' + JSON.stringify(y));
    await p.locator('[data-tb-open="Truck 3"]').click(); await p.waitForTimeout(500);
    check(await bay(p) === 'Truck 3', 'the row did not open its door');
    await p.setViewportSize({ width: 1180, height: 1400 }); await p.waitForTimeout(600);
    const s = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), t = r('.tg-truck'), w = r('.tg-wall'); return { stacked: w.top >= t.bottom - 1, wide: document.documentElement.scrollWidth > window.innerWidth, bay: document.querySelector('[data-tg-bay]').getAttribute('data-tg-bay') }; });
    check(s.stacked && !s.wide && s.bay === 'Truck 3', 'narrow window: ' + JSON.stringify(s));
    await shot(p, 'garage-narrow', ROOT + ' [data-tg]');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // Phones keep the board: no garage, no switch.
  async phone(browser, base) {
    const d = await open(browser, base + '?demo', { viewport: { width: 390, height: 844 }, mobile: true }), p = d.page;
    check(await p.locator(ROOT + ' [data-rk-truck]').count() > 0, 'no fleet list on a phone');
    check(!(await p.locator(ROOT + ' [data-tg]').count()) && !(await p.locator(ROOT + ' [data-rh-toggle="rk-v"]').count()), 'garage or its switch showed on a phone');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  },
  // A field tech sees the garage too, opening on their own truck, with no manager-only button.
  async tech(browser, base) {
    const d = await open(browser, base + '?demo=tech'), p = d.page;
    const s = await p.evaluate(() => ({ role: (window.authUser || {}).role, mine: (window.hhMyTruck() || {}), bay: (document.querySelector('[data-tg-bay]') || { getAttribute: () => '' }).getAttribute('data-tg-bay'), acts: [...document.querySelectorAll('.tg-acts .tg-btn')].map(e => e.textContent) }));
    check(s.role === 'field', 'not signed in as a tech: ' + s.role);
    if (s.mine.assigned) check(s.bay === s.mine.truck, 'a tech does not open on their truck: ' + JSON.stringify(s));
    check(s.acts.indexOf('Review repair') < 0, 'a tech got Review repair');
    await d.close(); check(!d.errors.length, d.errors.join(' | '));
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of Object.keys(CASES)) {
    if (want.length && !want.includes(name)) continue;
    try { await CASES[name](browser, base); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 3).join(' | ')); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
