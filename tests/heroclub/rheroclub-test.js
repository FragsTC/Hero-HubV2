// The React Hero Club page (HeroHub_v104/src/heroclub) on the built app in demo mode. js/app.js still holds the plans,
// the picks and the custom quote's sums (window.hqHeroClub); js/hc-quotes.js the personal pages (window.hqHcQuotes).
// These check the React side, and that every price it shows is the price the previous page (?heroclub=old) shows.
// Run:  (cd HeroHub_v104 && npm run build) && node tests/heroclub/rheroclub-test.js [case,...]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = path.join(__dirname, '..', '..', 'HeroHub_v104', 'dist');
const PORT = +(process.env.PORT || 8882);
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
const PHONE = { width: 390, height: 844 };
const ROOT = '#hq-heroclub-root';
const TIERS = ['bronze', 'silver', 'gold'];
// Per-visit prices for a large home: gutters, exterior windows, interior windows, house wash.
const CUSTOM = [['gutters', '275'], ['ext', '420'], ['int', '315'], ['hw', '550']];

async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: opts.motion ? 'no-preference' : 'reduce', isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Hero Club page did not load|React shell did not start/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('browser dialog: ' + d.message()); d.dismiss(); });
  await page.goto(url);
  await page.waitForFunction(() => window.hqShell && window.hqShell.ready && window.authUser, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.goTo('heroclub'));
  await page.waitForFunction(() => window.hqHeroClub && (document.querySelector('#hq-heroclub-root [data-hc-page]') || document.querySelector('#planGrid .plan-card')), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
  return { ctx, page, errors, close: () => ctx.close() };
}
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, 'shots', 'r-' + name + '.png'), fullPage: false });
const calm = p => p.evaluate(() => {
  const all = [...document.querySelectorAll('#hq-heroclub-root *')];
  return {
    blur: all.some(e => /blur/.test(getComputedStyle(e).backdropFilter + getComputedStyle(e).filter)),
    looping: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#hq-heroclub-root') && a.effect.getComputedTiming().iterations === Infinity).length,
    pills: all.filter(e => e.tagName === 'BUTTON' && !e.closest('.rh-halo') && !e.closest('.hq-rhero') && e.offsetHeight && e.offsetHeight < 48 && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 14).map(e => e.className).slice(0, 3),
    bars: document.querySelectorAll('#hq-heroclub-root progress, #hq-heroclub-root [role="progressbar"]').length
  };
});
const tidy = t => String(t || '').replace(/\s+/g, ' ').trim();

// The previous page's plan cards and summary for one size and tier.
async function oldPlans(p, size, tier) {
  await p.evaluate(({ size, tier }) => { window.selectSize(size); window.selectPlan(tier); }, { size, tier }); await p.waitForTimeout(150);
  return p.evaluate(() => ({
    cards: Object.fromEntries(['bronze', 'silver', 'gold'].map(t => { const c = document.getElementById('card-' + t);
      return [t, { monthly: c.querySelector('.monthly-price').textContent.replace(/\s/g, ''), down: c.querySelector('.after-deposit').textContent.trim().replace(/^after /, '').replace(/ down payment$/, ''),
        rows: [...c.querySelectorAll('.price-row .val')].map(v => v.textContent.trim()), list: [...c.querySelectorAll('.services-list li')].map(li => li.textContent.trim()) }]; })),
    sum: { monthly: document.getElementById('summaryMonthly').textContent.replace(/\s/g, ''), visits: document.getElementById('summaryVisits').textContent.trim(), yearly: document.getElementById('summaryRetail').textContent.trim(),
      discount: document.getElementById('summarySavings').textContent.trim(), pitch: [...document.querySelectorAll('#pitchPoints li')].map(li => li.textContent.trim()) }
  }));
}
async function newPlans(p, size, tier) {
  await p.evaluate(size => window.hqHeroClub.setSize(size), size); await p.waitForTimeout(150);
  await p.click(ROOT + ' [data-hc-plan="' + tier + '"]'); await p.waitForTimeout(250);
  return p.evaluate(() => ({
    cards: Object.fromEntries(['bronze', 'silver', 'gold'].map(t => { const c = document.querySelector('#hq-heroclub-root [data-hc-plan="' + t + '"]');
      return [t, { monthly: c.querySelector('[data-hc-monthly]').textContent.trim(), down: c.querySelector('.rhc-price small:last-child').textContent.trim().replace(/^after /, '').replace(/ down payment$/, ''),
        rows: [...c.querySelectorAll('.rhc-rows b')].map(v => v.textContent.trim()), list: [...c.querySelectorAll('.rhc-incl > span')].map(li => li.textContent.trim()) }]; })),
    sum: { monthly: document.querySelector('#hq-heroclub-root [data-hc-sum="monthly"]').textContent.trim(), visits: document.querySelector('#hq-heroclub-root [data-hc-sum="visits"]').textContent.trim(),
      yearly: document.querySelector('#hq-heroclub-root [data-hc-sum="yearly"]').textContent.trim(), discount: document.querySelector('#hq-heroclub-root [data-hc-sum="discount"]').textContent.trim(),
      pitch: [...document.querySelectorAll('#hq-heroclub-root [data-hc-pitch] li')].map(li => li.textContent.trim()) },
    picked: [...document.querySelectorAll('#hq-heroclub-root [data-hc-plan][aria-checked="true"]')].map(b => b.getAttribute('data-hc-plan'))
  }));
}
const sameCard = (o, n) => o.monthly === n.monthly && o.down === n.down && JSON.stringify(o.rows) === JSON.stringify(n.rows) && JSON.stringify(o.list) === JSON.stringify(n.list);

const CASES = {
  // Small and medium homes, every plan: card prices, rows, what's included, the summary and the talking points match.
  async price_match_plans(browser, base) {
    const o = await open(browser, base + '?demo&heroclub=old'), n = await open(browser, base + '?demo');
    const bad = [];
    for (const size of ['small', 'medium']) for (const tier of TIERS) {
      const a = await oldPlans(o.page, size, tier), b = await newPlans(n.page, size, tier);
      for (const t of TIERS) if (!sameCard(a.cards[t], b.cards[t])) bad.push(size + ' ' + t + ' card: old ' + JSON.stringify(a.cards[t]) + ' new ' + JSON.stringify(b.cards[t]));
      for (const k of ['monthly', 'visits', 'yearly', 'discount']) if (a.sum[k] !== b.sum[k]) bad.push(size + ' ' + tier + ' summary ' + k + ': ' + a.sum[k] + ' vs ' + b.sum[k]);
      if (JSON.stringify(a.sum.pitch) !== JSON.stringify(b.sum.pitch)) bad.push(size + ' ' + tier + ' talking points differ');
      if (JSON.stringify(b.picked) !== JSON.stringify([tier])) bad.push(size + ' ' + tier + ' picked ' + b.picked);
    }
    const c = await calm(n.page);
    await shot(n.page, 'plans-desktop');
    await o.close(); await n.close();
    check(!bad.length, bad.slice(0, 4).join('\n'));
    check(!c.blur && !c.looping && !c.pills.length && !c.bars, 'calm rules: ' + JSON.stringify(c));
    check(!o.errors.length && !n.errors.length, o.errors.concat(n.errors).join(' | '));
  },
  // A large home: the same per-visit prices typed into each page give the same custom quote for every plan, and the
  // same personal page prices.
  async price_match_custom(browser, base) {
    const o = await open(browser, base + '?demo&heroclub=old'), op = o.page;
    await op.evaluate(() => window.selectSize('large'));
    for (const [k, v] of CUSTOM) await op.fill('#cc-' + k, v);
    const want = {};
    for (const t of TIERS) { await op.evaluate(t => window.setCalcPlan(t), t); await op.waitForTimeout(100);
      want[t] = await op.evaluate(() => ['annual', 'cost', 'deposit', 'monthly'].map(k => document.getElementById('cr-' + k).textContent.trim())); }
    const wantPP = tidy(await op.textContent('#hcq-prices'));
    await o.close();
    const n = await open(browser, base + '?demo'), p = n.page;
    await p.click(ROOT + ' [data-hc-size="large"]'); await p.waitForTimeout(300);
    for (const [k, v] of CUSTOM) await p.fill('#rhc-cc-' + k, v);
    const got = {};
    for (const t of TIERS) { await p.locator(ROOT + ' [data-rh-toggle="rhc-ctier"]').getByRole('tab', { name: new RegExp('^' + t, 'i') }).click(); await p.waitForTimeout(250);
      got[t] = await p.evaluate(() => ['annual', 'cost', 'deposit', 'monthly'].map(k => document.querySelector('#hq-heroclub-root [data-hc-cr="' + k + '"]').textContent.trim())); }
    const pp = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#hq-heroclub-root [data-hc-pp]')].map(e => [e.getAttribute('data-hc-pp'), e.innerText.replace(/\s+/g, ' ')])));
    const kept = await p.evaluate(() => ['gutters', 'ext', 'int', 'hw'].map(k => document.getElementById('cc-' + k).value));
    await shot(p, 'custom-desktop');
    await n.close();
    for (const t of TIERS) check(JSON.stringify(got[t]) === JSON.stringify(want[t]), t + ' custom quote old ' + want[t] + ' new ' + got[t]);
    check(want.silver[2] === '$250', 'silver down payment ' + want.silver[2]);
    for (const w of ['$114/mo', '$152 down', '$1,520 a year', '$190/mo', '$250 down', '$2,530 a year', '$338/mo', '$454 down', '$4,510 a year']) check(wantPP.includes(w), 'old personal prices missing ' + w);
    const ppTxt = Object.values(pp).join(' | ');
    for (const w of ['$114/mo', '$152 down', '$1,520 a year', '$190/mo', '$250 down', '$2,530 a year', '$338/mo', '$454 down', '$4,510 a year']) check(ppTxt.includes(w), 'React personal prices missing ' + w + ': ' + ppTxt);
    check(JSON.stringify(kept) === JSON.stringify(CUSTOM.map(c => c[1])), 'per-visit prices not kept for the personal page: ' + kept);
    check(!o.errors.length && !n.errors.length, o.errors.concat(n.errors).join(' | '));
  },
  // The React page is showing; the previous page is hidden; Start over goes back to small, Bronze.
  async page_and_start_over(browser, base) {
    const n = await open(browser, base + '?demo'), p = n.page;
    const s = await p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rheroclub'), legacyShown: !!(document.getElementById('hc-inner') && document.getElementById('hc-inner').offsetParent),
      size: document.querySelector('#hq-heroclub-root [data-hc-size][aria-checked="true"]').getAttribute('data-hc-size'), plan: window.hqHeroClub.state().plan }));
    await p.click(ROOT + ' [data-hc-size="medium"]'); await p.click(ROOT + ' [data-hc-plan="gold"]'); await p.waitForTimeout(200);
    await p.locator(ROOT).getByRole('button', { name: /Start over/ }).click(); await p.waitForTimeout(400);
    const after = await p.evaluate(() => ({ size: window.hqHeroClub.state().size, plan: window.hqHeroClub.state().plan }));
    await n.close();
    check(s.on && !s.legacyShown, 'legacy page showing: ' + JSON.stringify(s));
    check(s.size === 'small' && s.plan === 'bronze', 'not small, Bronze to start: ' + JSON.stringify(s));
    check(after.size === 'small' && after.plan === 'bronze', 'start over: ' + JSON.stringify(after));
    check(!n.errors.length, n.errors.join(' | '));
  },
  // Personal page: no name, the legacy message shows in the card and nothing is made.
  async personal_needs_name(browser, base) {
    const n = await open(browser, base + '?demo'), p = n.page;
    await p.evaluate(() => { window.__hcq = 0; const o = window.hqHcQuotes.create; window.hqHcQuotes.create = f => { window.__hcq++; return o(f); }; });
    await p.locator(ROOT + ' [data-hc-personal]').getByRole('button', { name: 'Create link' }).click(); await p.waitForTimeout(300);
    const err = await p.evaluate(() => (document.querySelector('#hq-heroclub-root [data-hc-personal] .sp-err, #hq-heroclub-root [data-hc-personal] [role="alert"]') || {}).textContent || '');
    const made = await p.$(ROOT + ' [data-hc-made]');
    await n.close();
    check(/customer.s name/i.test(err), 'message: ' + err);
    check(!made, 'a link was shown without a name');
    check(!n.errors.length, n.errors.join(' | '));
  },
  // Phones: the blue header's three plan tiles show the same monthly prices as the previous page's; a tile picks it.
  async phone(browser, base) {
    const o = await open(browser, base + '?demo&heroclub=old', { viewport: PHONE, mobile: true });
    await o.page.evaluate(() => window.selectSize('medium')); await o.page.waitForTimeout(200);
    const want = await o.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#hc-hero [data-hc-htier]')].map(b => [b.getAttribute('data-hc-htier'), b.querySelector('.hc-htv').textContent])));
    await o.close();
    const n = await open(browser, base + '?demo', { viewport: PHONE, mobile: true }), p = n.page;
    await p.click(ROOT + ' [data-hc-size="medium"]'); await p.waitForTimeout(300);
    const got = await p.evaluate(() => Object.fromEntries(['bronze', 'silver', 'gold'].map(t => { const b = document.querySelector('#hq-heroclub-root .hq-rhero [data-ph="' + t + '"]'); return [t, b ? (b.querySelector('.rhc-htv, b + b, strong') || b).textContent : null]; })));
    await p.click(ROOT + ' .hq-rhero [data-ph="silver"]'); await p.waitForTimeout(300);
    const plan = await p.evaluate(() => window.hqHeroClub.state().plan);
    const c = await calm(p);
    await shot(p, 'phone');
    await n.close();
    for (const t of TIERS) check(got[t] && got[t].includes(want[t]), t + ' tile ' + got[t] + ' vs ' + want[t]);
    check(plan === 'silver', 'tile did not pick: ' + plan);
    check(!c.blur && !c.looping && !c.pills.length, 'calm rules: ' + JSON.stringify(c));
    check(!n.errors.length, n.errors.join(' | '));
  },
  // ?heroclub=old brings back the previous page on this device; ?heroclub=new turns React back on.
  async fallback_switch(browser, base) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const look = async url => { await p.goto(url); await p.waitForFunction(() => window.hqShell && window.hqShell.ready, null, { timeout: 15000 }); await p.waitForTimeout(800);
      await p.evaluate(() => window.goTo('heroclub')); await p.waitForTimeout(1200);
      return p.evaluate(() => ({ on: document.documentElement.classList.contains('hq-rheroclub'), react: !!document.querySelector('#hq-heroclub-root [data-hc-page]'),
        legacy: !!(document.getElementById('hc-inner') && document.getElementById('hc-inner').offsetParent), stored: localStorage.getItem('hq-heroclub') })); };
    const a = await look(base + '?demo&heroclub=old'), c = await look(base + '?demo&heroclub=new');
    await ctx.close();
    check(!a.on && !a.react && a.legacy && a.stored === 'old', 'old: ' + JSON.stringify(a));
    check(c.on && c.react && !c.legacy && c.stored === null, 'new: ' + JSON.stringify(c));
  }
};

(async () => {
  check(fs.existsSync(path.join(DIST, 'index.html')), 'build first: cd HeroHub_v104 && npm run build');
  fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  const server = await serve(PORT, DIST), base = 'http://127.0.0.1:' + PORT + '/';
  const browser = await chromium.launch();
  const pick = (process.argv[2] || '').split(',').filter(Boolean);
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (pick.length && !pick.includes(name)) continue;
    try { await fn(browser, base); console.log('ok   ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  await browser.close(); server.close();
  process.exit(fail ? 1 : 0);
})();
