// Face ID sign-in, end to end against the real Supabase project with Chrome's virtual authenticator.
// The sign-in screen is the React one (src/login); add ?login=old to BASE for the previous one's ids.
// Needs a throwaway, active test login: PK_EMAIL=...@hero-hub.test PK_PASS=... and the app served at http://localhost:8791/
// (passkeys only work on localhost or https). Leaves no passkeys behind.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8791/';
const EMAIL = process.env.PK_EMAIL, PASS = process.env.PK_PASS, SHOTS = process.env.SHOTS || '';
if(!EMAIL || !/@hero-hub\.test$/.test(EMAIL) || !PASS){ console.error('Set PK_EMAIL (a @hero-hub.test login) and PK_PASS.'); process.exit(2); }
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if(!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const shot = async n => { if(SHOTS) await p.screenshot({ path: SHOTS + '/pk-' + n + '.png' }); };
  const signedIn = () => p.waitForFunction(() => document.body.classList.contains('hub-authenticated'), null, { timeout: 20000 });
  const openSettings = async () => { await p.evaluate(() => goTo('settings')); await p.waitForSelector('[data-pk-toggle]:not([disabled])', { timeout: 15000 }); await p.evaluate(() => document.getElementById('st-signin').scrollIntoView()); await p.waitForTimeout(300); };
  try{
    await p.goto(BASE); await p.waitForSelector('#hq-login-email');
    ok(!(await p.$('#hq-pk-btn')), 'no Face ID button before it is set up');
    await p.fill('#hq-login-email', EMAIL); await p.fill('#hq-login-pass', PASS); await p.click('#hq-login-btn');
    await signedIn();
    await p.waitForSelector('.m3-sheet #pk-enrol-scan', { timeout: 8000 });
    ok(/Face ID next time/.test(await p.textContent('.m3-sheet h2')), 'offers Face ID after a password sign-in');
    await shot('1-offer');
    await p.click('.m3-sheet .m3-btn.is-filled');
    await p.waitForFunction(() => { try{ return !!JSON.parse(localStorage.getItem('hh-passkey')).id; }catch(e){ return false; } }, null, { timeout: 15000 });
    await p.waitForSelector('.m3-sheet .pk-scan.is-ok'); await shot('2-on');
    ok(true, 'turned on Face ID (passkey saved)');
    await p.waitForTimeout(1600);
    await openSettings(); await shot('3-settings');
    ok(await p.$eval('[data-pk-toggle]', e => e.classList.contains('is-on')), 'Settings switch is on');
    ok(/This device/.test(await p.textContent('.pk-devs')), 'device list marks this device');

    await p.evaluate(() => authSignOut()); await p.waitForSelector('#hq-pk-btn', { timeout: 15000 }); await p.waitForTimeout(500);
    ok(await p.isVisible('#hq-pk-btn') && !(await p.isVisible('#hq-login-pass')), 'sign-in screen leads with Face ID');
    await shot('4-signin');
    await p.click('#hq-pk-btn'); await signedIn();
    ok(true, 'signed in with Face ID');
    ok(await p.evaluate(async () => (await HubDB.me()).email) === EMAIL, 'signed in as the right person');

    // Removed on the server (another device, or an admin): the next try says so and falls back to the password.
    await p.evaluate(async () => { const l = JSON.parse(localStorage.getItem('hh-passkey')); await HubDB.client.from('hub_passkeys').delete().eq('credential_id', l.id); });
    await p.evaluate(() => authSignOut()); await p.waitForSelector('#hq-pk-btn', { timeout: 15000 }); await p.waitForTimeout(500);
    await p.click('#hq-pk-btn'); await p.waitForSelector('#hq-pk-msg.is-err', { timeout: 15000 });
    ok(/removed/.test(await p.textContent('#hq-pk-msg')), 'a removed passkey says so'); await shot('5-removed');
    await p.waitForSelector('#hq-login-pass', { timeout: 6000 });
    ok(await p.isVisible('#hq-login-pass'), 'falls back to the password form');

    // Turn on from Settings, then off again.
    await p.fill('#hq-login-email', EMAIL); await p.fill('#hq-login-pass', PASS); await p.click('#hq-login-btn'); await signedIn();
    await p.waitForSelector('.m3-sheet', { timeout: 8000 }); await p.click('.m3-sheet .m3-btn.is-text'); await p.waitForTimeout(400);
    await openSettings(); await p.click('[data-pk-toggle]'); await p.waitForSelector('.m3-sheet #pk-enrol-scan');
    await p.click('.m3-sheet .m3-btn.is-filled'); await p.waitForSelector('[data-pk-toggle].is-on', { timeout: 15000 });
    ok(true, 'turned on from Settings');
    await p.click('[data-pk-toggle]'); await p.waitForSelector('.m3-sheet .m3-btn.is-danger'); await shot('6-off');
    await p.click('.m3-sheet .m3-btn.is-danger'); await p.waitForSelector('[data-pk-toggle]:not(.is-on)', { timeout: 10000 });
    ok(!(await p.evaluate(() => localStorage.getItem('hh-passkey'))), 'turned off from Settings');
    ok(await p.evaluate(async () => (await HubDB.client.from('hub_passkeys').select('id')).data.length) === 0, 'no passkeys left');
  }catch(e){ ok(false, 'threw: ' + e.message); await shot('x-fail'); }
  ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
  await b.close(); process.exit(fails ? 1 : 0);
})();
