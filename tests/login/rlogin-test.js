// The React sign-in screen (HeroHub_v104/src/login), on the built app. js/auth.js still does the signing in; here its
// HubDB calls are stubbed after load (signIn, me, sendPasswordReset, setPassword, signOut), and any request to
// Supabase is refused, so nothing leaves the machine. The real Supabase path is the same calls the old form made.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/login/rlogin-test.js [case,...]   SHOTS=1 saves screenshots.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8876);
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', map: 'application/json', webp: 'image/webp' };
const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
function check(c, m) { if (!c) throw new Error(m); }
const sleep = (p, ms) => p.waitForTimeout(ms);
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

const STAFF = { user_id: 'u-tim', email: 'tim@windowhero.com', display_name: 'Tim Cook', role: 'admin', active: true };

// Opens the app signed out. opts.storage: localStorage to set first. opts.motion: 'reduce' for reduced motion.
async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || DESK, serviceWorkers: 'block', reducedMotion: opts.motion || 'no-preference' });
  if (opts.storage) await ctx.addInitScript(s => { for (const k in s) localStorage.setItem(k, s[k]); }, opts.storage);
  await ctx.route(/supabase\.co/, r => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/sign-in screen did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.hqAuth && window.HubDB, null, { timeout: 15000 });
  await page.waitForFunction(() => document.getElementById('login').classList.contains('active'), null, { timeout: 10000 });
  await page.evaluate(staff => {
    window.__calls = [];
    const log = (n, a) => window.__calls.push([n].concat(a));
    window.__staff = Object.assign({}, staff);
    window.__fail = null;
    HubDB.signIn = async (email, pass) => { log('signIn', [email, pass]); if (window.__fail) throw window.__fail; return {}; };
    HubDB.me = async () => { log('me', []); return window.__staff; };
    HubDB.signOut = async () => { log('signOut', []); };
    HubDB.sendPasswordReset = async e => { log('reset', [e]); if (window.__fail) throw window.__fail; };
    HubDB.setPassword = async p => { log('setPassword', [p]); };
  }, STAFF);
  await sleep(page, 700);
  const done = async () => { await ctx.close(); check(!errors.length, errors.join(' | ')); };
  return { ctx, page, errors, done };
}
const calls = p => p.evaluate(() => window.__calls);
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: path.join(__dirname, 'shots', name + '.png') }) : null);
const R = '#hq-login-root ';
const signedIn = p => p.evaluate(() => ({
  authed: document.body.classList.contains('hub-authenticated'),
  login: getComputedStyle(document.getElementById('login')).display,
  user: window.authUser && window.authUser.username
}));
const errText = p => p.evaluate(() => (document.querySelector('#hq-login-error') || {}).textContent || '');

const CASES = {
  // The React screen replaces the old one: the legacy form is in the page but hidden, one of each control shows.
  async renders(browser, base) {
    const d = await open(browser, base);
    const r = await d.page.evaluate(() => ({
      root: !!document.querySelector('#login > #hq-login-root .lg'),
      legacyShown: ['login-form-wrap', 'login-user', 'login-btn'].some(id => document.getElementById(id).offsetParent !== null),
      art: getComputedStyle(document.querySelector('#hq-login-root .lg-art')).display,
      cols: getComputedStyle(document.getElementById('login')).gridTemplateColumns.split(' ').length,
      emails: [...document.querySelectorAll('input[type=email]')].filter(e => e.offsetParent).length,
      title: document.querySelector('#hq-login-root .lg-h').textContent,
      oldClass: document.documentElement.classList.contains('hq-login-old'),
      mode: hqShell.login.mode(), mounted: hqShell.login.mounted()
    }));
    check(r.root && r.mounted && r.mode === 'new' && !r.oldClass, 'React screen not mounted ' + JSON.stringify(r));
    check(!r.legacyShown, 'legacy form showing');
    check(r.art !== 'none' && r.cols === 2, 'desktop brand panel missing ' + JSON.stringify(r));
    check(r.emails === 1 && r.title === 'Sign in', 'controls ' + JSON.stringify(r));
    await shot(d.page, 'desk-signin');
    await d.done();
  },

  // Same checks the old form made, before anything is sent.
  async validation(browser, base) {
    const d = await open(browser, base), p = d.page;
    await p.click(R + '#hq-login-btn'); await sleep(p, 300);
    check(/Enter your email and password/.test(await errText(p)), 'empty: ' + await errText(p));
    await p.fill(R + '#hq-login-email', 'tim'); await p.fill(R + '#hq-login-pass', 'x'); await p.press(R + '#hq-login-pass', 'Enter'); await sleep(p, 300);
    check(/work email/.test(await errText(p)), 'no @: ' + await errText(p));
    check(!(await calls(p)).length, 'sent before the checks passed');
    await d.done();
  },

  // Wrong password: the friendly message from auth.js, the form stays, the button comes back.
  async wrongPassword(browser, base) {
    const d = await open(browser, base), p = d.page;
    await p.evaluate(() => { window.__fail = { message: 'Invalid login credentials' }; });
    await p.fill(R + '#hq-login-email', 'tim@windowhero.com'); await p.fill(R + '#hq-login-pass', 'nope');
    await p.click(R + '#hq-login-btn'); await sleep(p, 600);
    check(/don’t match/.test(await errText(p)), 'message: ' + await errText(p));
    const b = await p.$eval(R + '#hq-login-btn', e => ({ t: e.textContent, dis: e.disabled }));
    check(b.t === 'Sign in' && !b.dis, 'button ' + JSON.stringify(b));
    check(!(await signedIn(p)).authed, 'signed in on a wrong password');
    await shot(p, 'desk-wrong');
    await d.done();
  },

  // A good password opens the hub through auth.js (authEnterHub): sign-in screen gone, authUser set.
  async signIn(browser, base) {
    const d = await open(browser, base), p = d.page;
    await p.fill(R + '#hq-login-email', '  tim@windowhero.com '); await p.fill(R + '#hq-login-pass', 'secret123');
    await p.click(R + '#hq-login-btn'); await sleep(p, 1200);
    const s = await signedIn(p), c = await calls(p);
    check(s.authed && s.login === 'none' && s.user === 'Tim Cook', 'not in ' + JSON.stringify(s));
    check(c[0][0] === 'signIn' && c[0][1] === 'tim@windowhero.com' && c[0][2] === 'secret123', 'calls ' + JSON.stringify(c));
    await d.done();
  },

  // An account that isn't turned on: auth.js signs out again and the note shows on the React form.
  async inactive(browser, base) {
    const d = await open(browser, base), p = d.page;
    await p.evaluate(() => { window.__staff.active = false; });
    await p.fill(R + '#hq-login-email', 'new@windowhero.com'); await p.fill(R + '#hq-login-pass', 'secret123');
    await p.click(R + '#hq-login-btn'); await sleep(p, 900);
    check(/hasn’t turned on your account/.test(await errText(p)), 'note: ' + await errText(p));
    check((await calls(p)).some(c => c[0] === 'signOut'), 'not signed out');
    check(!(await signedIn(p)).authed, 'got in');
    check(await p.inputValue(R + '#hq-login-pass') === '', 'password left in the box');
    await d.done();
  },

  // Forgot password: the typed email carries over, the reset goes through auth.js, Back returns.
  async forgot(browser, base) {
    const d = await open(browser, base), p = d.page;
    await p.fill(R + '#hq-login-email', 'tim@windowhero.com');
    await p.click(R + '.lg-links >> text=Forgot password?'); await sleep(p, 600);
    check(await p.inputValue(R + '#hq-forgot-email') === 'tim@windowhero.com', 'email not carried over');
    check(await p.evaluate(() => hqAuth.panel()) === 'login-forgot', 'auth.js panel not forgot');
    await p.fill(R + '#hq-forgot-email', 'bad'); await p.click(R + '#hq-forgot-btn'); await sleep(p, 400);
    check(/Enter the email you sign in with/.test(await p.textContent(R + '#hq-forgot-msg')), 'bad email message');
    await p.fill(R + '#hq-forgot-email', 'tim@windowhero.com'); await p.click(R + '#hq-forgot-btn'); await sleep(p, 600);
    check(/reset link is on its way/.test(await p.textContent(R + '#hq-forgot-msg')), 'sent message');
    check((await calls(p)).some(c => c[0] === 'reset' && c[1] === 'tim@windowhero.com'), 'reset not sent');
    await shot(p, 'desk-forgot');
    await p.click(R + '.lg-back'); await sleep(p, 600);
    check(await p.isVisible(R + '#hq-login-email'), 'Back did not return to sign in');
    await p.click(R + '.lg-links >> text=New here?'); await sleep(p, 600);
    check(/An admin adds you/.test(await p.textContent(R + '.lg-panel')), 'New here panel');
    await p.click(R + '.lg-back'); await sleep(p, 600);
    check(await p.isVisible(R + '#hq-login-btn'), 'Back from New here');
    await d.done();
  },

  // A reset link (PASSWORD_RECOVERY) puts auth.js on the set-password panel; the React screen follows it.
  async newPassword(browser, base) {
    const d = await open(browser, base), p = d.page;
    await p.evaluate(() => { hhShowLoginScreen(); showForceChange(); }); await sleep(p, 600);
    check(await p.isVisible(R + '#hq-new-pass'), 'set-password panel not showing');
    await p.fill(R + '#hq-new-pass', 'short'); await p.fill(R + '#hq-new-confirm', 'short'); await p.click(R + '#hq-new-btn'); await sleep(p, 400);
    check(/at least 8/.test(await p.textContent(R + '#hq-new-error')), 'length check');
    await p.fill(R + '#hq-new-pass', 'longenough1'); await p.fill(R + '#hq-new-confirm', 'longenough2'); await p.click(R + '#hq-new-btn'); await sleep(p, 400);
    check(/don’t match/.test(await p.textContent(R + '#hq-new-error')), 'match check');
    await p.click(R + '.lg-show >> nth=0');
    check(await p.getAttribute(R + '#hq-new-pass', 'type') === 'text', 'SHOW did not show');
    await p.fill(R + '#hq-new-confirm', 'longenough1'); await p.click(R + '#hq-new-btn'); await sleep(p, 1200);
    check((await calls(p)).some(c => c[0] === 'setPassword' && c[1] === 'longenough1'), 'password not saved');
    check((await signedIn(p)).authed, 'not in after setting a password');
    await d.done();
  },

  // ?login=old brings back the previous form for this device (and it still signs in through the same auth.js);
  // ?login=new turns the React screen back on.
  async oldSwitch(browser, base) {
    const d = await open(browser, base + '?login=old'), p = d.page;
    const r = await p.evaluate(() => ({ old: document.documentElement.classList.contains('hq-login-old'), react: !!document.getElementById('hq-login-root'),
      legacy: document.getElementById('login-user').offsetParent !== null, saved: localStorage.getItem('hq-login') }));
    check(r.old && !r.react && r.legacy && r.saved === 'old', 'old switch ' + JSON.stringify(r));
    await p.click('#login-btn'); await sleep(p, 300);
    check(/Enter your email and password/.test(await p.textContent('#login-error')), 'legacy validation');
    await p.fill('#login-user', 'tim@windowhero.com'); await p.fill('#login-pass', 'secret123'); await p.click('#login-btn'); await sleep(p, 1200);
    check((await signedIn(p)).authed, 'legacy form did not sign in');
    await p.goto(base + '?login=new'); await p.waitForFunction(() => window.hqShell && hqShell.ready, null, { timeout: 15000 }); await sleep(p, 800);
    const n = await p.evaluate(() => ({ react: !!document.querySelector('#hq-login-root .lg'), saved: localStorage.getItem('hq-login') }));
    check(n.react && n.saved === null, 'new switch ' + JSON.stringify(n));
    await d.done();
  },

  // This device has a passkey: the screen leads with it; "Use password instead" fills the email; a tap signs in.
  async passkey(browser, base) {
    const d = await open(browser, base, { storage: { 'hh-passkey': JSON.stringify({ id: 'cred1', uid: 'u-tim', name: 'Tim Cook', email: 'tim@windowhero.com' }) } }), p = d.page;
    check(await p.isVisible(R + '#hq-pk-btn'), 'no passkey button');
    check(/Welcome back, Tim/.test(await p.textContent(R + '.lg-hi')), 'greeting');
    check(!(await p.isVisible(R + '#hq-login-pass')), 'password form showing too');
    await shot(p, 'desk-passkey');
    await p.click(R + '#hq-pk-pw'); await sleep(p, 600);
    check(await p.inputValue(R + '#hq-login-email') === 'tim@windowhero.com', 'email not filled');
    check(await p.isVisible(R + '#hq-pk-back'), 'no way back to the passkey');
    await p.click(R + '#hq-pk-back'); await sleep(p, 600);
    // A passkey that was removed elsewhere: says so, forgets it, falls back to the password form.
    await p.evaluate(() => { hqPasskey.signIn = async () => { const e = new Error('This passkey was removed. Sign in with your password.'); e.removed = true; throw e; }; });
    await p.click(R + '#hq-pk-btn'); await sleep(p, 500);
    check(/removed/.test(await p.textContent(R + '#hq-pk-msg')), 'removed message');
    await sleep(p, 2600);
    check(await p.isVisible(R + '#hq-login-pass') && !(await p.isVisible(R + '#hq-pk-back')), 'did not fall back to password');
    check(await p.evaluate(() => localStorage.getItem('hh-passkey')) === null, 'passkey not forgotten');
    await d.done();
    // And a good tap goes in.
    const e = await open(browser, base, { storage: { 'hh-passkey': JSON.stringify({ id: 'cred1', uid: 'u-tim', name: 'Tim Cook', email: 'tim@windowhero.com' }) } });
    await e.page.evaluate(() => { hqPasskey.signIn = async () => {}; });
    await e.page.click(R + '#hq-pk-btn'); await sleep(e.page, 1400);
    check((await signedIn(e.page)).authed, 'passkey tap did not sign in');
    check((await calls(e.page)).some(c => c[0] === 'me'), 'staff record not loaded');
    await e.done();
  },

  // Phone: no brand panel, the form fits the width, nothing wider than the screen.
  async phone(browser, base) {
    const d = await open(browser, base, { viewport: PHONE }), p = d.page;
    const r = await p.evaluate(() => ({
      art: getComputedStyle(document.querySelector('#hq-login-root .lg-art')).display,
      wide: [...document.querySelectorAll('#hq-login-root *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).length,
      btn: document.getElementById('hq-login-btn').getBoundingClientRect().height
    }));
    check(r.art === 'none' && !r.wide && r.btn >= 44, 'phone ' + JSON.stringify(r));
    await shot(p, 'phone-signin');
    await p.emulateMedia({ colorScheme: 'dark' });
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await sleep(p, 300);
    await shot(p, 'phone-signin-dark');
    await d.done();
  },

  // Motion: the card settles with no transform left over; with reduced motion nothing moves at all; nothing loops.
  async motion(browser, base) {
    for (const mo of ['no-preference', 'reduce']) {
      const d = await open(browser, base, { motion: mo }), p = d.page;
      const t = await p.evaluate(() => getComputedStyle(document.querySelector('#hq-login-root .lg-card')).transform);
      check(t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)', mo + ' card transform ' + t);
      const anims = await p.evaluate(() => document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-login-root'))
        .map(a => ({ it: a.effect.getTiming().iterations, prop: (a.effect.getKeyframes()[0] || {}) })));
      check(!anims.some(a => a.it === Infinity), mo + ' a looping animation');
      // Switching panels: with reduced motion the new panel is in place at once.
      await p.click(R + '.lg-links >> text=Forgot password?'); await sleep(p, mo === 'reduce' ? 60 : 600);
      const x = await p.evaluate(() => getComputedStyle(document.querySelector('#hq-login-root .lg-panel')).transform);
      check(x === 'none' || x === 'matrix(1, 0, 0, 1, 0, 0)', mo + ' panel transform ' + x);
      const blur = await p.evaluate(() => [...document.querySelectorAll('#hq-login-root *')].some(e => /blur/.test(getComputedStyle(e).filter + getComputedStyle(e).backdropFilter)));
      check(!blur, 'blur used');
      await d.done();
    }
  }
};

(async () => {
  const want = (process.argv[2] || '').split(',').filter(Boolean);
  if (process.env.SHOTS) fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (want.length && !want.includes(name)) continue;
    try { await fn(browser, base); console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
  }
  await browser.close(); server.close();
  console.log(fail ? fail + ' failed' : 'all passed');
  process.exit(fail ? 1 : 0);
})();
