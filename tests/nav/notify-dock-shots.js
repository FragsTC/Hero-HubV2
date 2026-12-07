const { chromium } = require('playwright');
const { signedInPage } = require('../boards/ui-test.js');
(async () => { const browser = await chromium.launch();
  for (const [name, vp, ins] of [['duo-port', { width: 680, height: 1000 }, { top: 0, right: 84, bottom: 0, left: 0 }], ['duo-land', { width: 1000, height: 703 }, { top: 0, right: 62, bottom: 0, left: 0 }], ['duo-fold', { width: 453, height: 667 }, { top: 0, right: 84, bottom: 0, left: 0 }]]) {
    const s = await signedInPage(browser, { role: 'manager', viewport: vp }); const p = s.page;
    const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: ins });
    await p.evaluate(() => { window.dispatchEvent(new Event('resize')); window.goTo('home'); }); await p.waitForTimeout(900);
    const bells = await p.evaluate(() => [...document.querySelectorAll('[data-md="bell"], [data-m3="bell"], #m-bell-top, button[aria-label^="Notifications"]')].filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect(); return { sel: b.id || b.className, x: Math.round(r.left), y: Math.round(r.top) }; }));
    console.log(name, JSON.stringify(bells));
    await p.evaluate(() => { const it = []; for (let i = 0; i < 6; i++) it.push({ id: 900 + i, kind: 'board_comment', title: 'Comment on Truck ' + i, body: 'Ana: can you check the ladder rack?', url: '#boards', created_at: new Date().toISOString(), read_at: i ? new Date().toISOString() : null });
      window.__npItems = it; });
    await p.evaluate(async () => {
      const it = []; for (let i = 0; i < 8; i++) it.push({ id: 900 + i, kind: 'board_comment', title: 'Comment on Truck ' + (i + 1), body: 'Ana: can you check the ladder rack before tomorrow?', url: '#boards', ref: '', created_at: new Date(Date.now() - i * 3600e3).toISOString(), read_at: i > 1 ? new Date().toISOString() : null });
      const of = HubDB.client.from.bind(HubDB.client);
      HubDB.client.from = (t) => { if (t !== 'hub_notifications') return of(t); const q = {}; ['select','order','limit','eq','is','in','update'].forEach(k => q[k] = () => q); q.then = (r) => r({ data: JSON.parse(JSON.stringify(it)), error: null }); return q; };
      HubDB.session = async () => ({ user: { id: 'u-test' } });
      HubDB.client.channel = () => ({ on() { return this; }, subscribe() { return this; } });
      await window.hhNotify.start();
    });
    await p.waitForTimeout(300);
    console.log(name, 'dock dot shown', await p.evaluate(() => !document.querySelector('[data-dk-act="bell"] .hq-dk-dot').hidden));
    await p.click('[data-dk-act="bell"]');
    await p.evaluate(() => { const b = [...document.querySelectorAll('.hq-dk-a')].find(x => /notif|bell/i.test((x.getAttribute('aria-label')||'') + x.dataset.act + x.dataset.go + x.innerHTML.slice(0,0))); window.__bell = b && b.outerHTML.slice(0, 160); });
    console.log(await p.evaluate(() => window.__bell));
    await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const e = document.getElementById('hh-notify-panel'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; });
    console.log(name, 'panel', JSON.stringify(r));
    await p.screenshot({ path: 'nav/shots/np-' + name + '-after.png' });
    await s.close(); }
  await browser.close(); })();
