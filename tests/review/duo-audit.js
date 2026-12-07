// Layout sweep on the iPhone Duo unfolded (1000x703, 84px right inset for the side dock): every screen, Shop and Dark.
// Screenshots (viewport and full page) plus measured defects: overlapping text/controls, text cut by its box, things
// cut by a clipping parent, content under the dock, tap targets under 44px, sideways overflow.
// Run: BASE=http://127.0.0.1:8821/ node review/duo-audit.js [themes=shop,dark] [screens]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { open } = require('../mobdash/mobdash-test.js');
const OUT = process.env.OUT || path.join(__dirname, 'out');
const THEMES = (process.argv[2] || 'shop,dark').split(',');
const SCREENS = (process.argv[3] || 'home,touchup,uniforms,digest,forms,checks,bids,boards,pwlog,pricing,heroclub,assets,calc,teamchat,settings,profiles,admin,timeoff,calendar,upsells,reports,truckinspect,myday,leaderboard,points,announcements').split(',');
fs.mkdirSync(OUT, { recursive: true });
function measure() {
  const W = innerWidth, DOCK = W - 84, out = { overlap: [], cut: [], clipped: [], underDock: [], small: [], wide: null };
  const name = (e) => { let s = e.tagName.toLowerCase(); if (e.id) s += '#' + e.id; const c = [...e.classList].filter((x) => !/^(on|is-|active|hit)/.test(x)).slice(0, 2); if (c.length) s += '.' + c.join('.'); const t = (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30); return s + (t ? ' "' + t + '"' : ''); };
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity < 0.05) return null; return r; };
  const fixedish = (e) => { for (let a = e; a && a !== document.body; a = a.parentElement) { const p = getComputedStyle(a).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const root = document.querySelector('.screen.active') || document.body;
  const all = [...root.querySelectorAll('*')];
  // text leaves and controls
  const items = all.filter((e) => { if (e.closest('svg') && e.tagName !== 'svg') return false; const ctl = e.matches('button, a[href], input, select, textarea, [role=button], [tabindex="0"]'); const txt = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); return (ctl || txt) && vis(e); });
  const R = items.map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.bottom > -2000 && r.top < innerHeight * 6);
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const [a, ra] = R[i], [b, rb] = R[j]; if (a.contains(b) || b.contains(a)) continue;
    const ctlA = a.closest('button, a[href], label'), ctlB = b.closest('button, a[href], label'); if (ctlA && ctlA === ctlB) continue;
    const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (w > 3 && h > 3 && w * h > 30) out.overlap.push(name(a) + '  X  ' + name(b) + ` (${Math.round(w)}x${Math.round(h)} at ${Math.round(Math.max(ra.left, rb.left))},${Math.round(Math.max(ra.top, rb.top) + scrollY)})`);
  }
  for (const [e, r] of R) {
    const cs = getComputedStyle(e);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && /hidden|clip/.test(cs.overflowX + cs.overflowY) && cs.textOverflow !== 'ellipsis' && !(+cs.webkitLineClamp > 0) &&
      (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 3)) out.cut.push(name(e) + ` (${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight})`);
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const as = getComputedStyle(a); if (!/hidden|clip|auto|scroll/.test(as.overflowX + as.overflowY)) continue;
      if (/auto|scroll/.test(as.overflowX) && a.scrollWidth > a.clientWidth + 2) break;   // a sideways scroller: fine
      if (/auto|scroll/.test(as.overflowY) && a.scrollHeight > a.clientHeight + 2) break;
      const ar = a.getBoundingClientRect(), d = Math.max(ar.left - r.left, r.right - ar.right, ar.top - r.top, r.bottom - ar.bottom);
      if (d > 2 && d < Math.max(r.width, r.height) * 0.9) out.clipped.push(name(e) + ` cut ${Math.round(d)}px by ` + name(a));
      break;
    }
    if (!fixedish(e) && r.right > DOCK + 2 && r.left < DOCK && r.top < innerHeight * 6) out.underDock.push(name(e) + ` right ${Math.round(r.right)}`);
    if (e.matches('button, a[href], input:not([type=hidden]), select, [role=button]') && (r.width < 40 || r.height < 40) && !e.closest('p, li > a') && cs.display !== 'inline')
      out.small.push(name(e) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const sw = document.scrollingElement.scrollWidth; if (sw > document.documentElement.clientWidth + 1) out.wide = sw;
  for (const k of ['overlap', 'cut', 'clipped', 'underDock', 'small']) out[k] = [...new Set(out[k])].slice(0, 40);
  return out;
}
(async () => {
  const browser = await chromium.launch(); const report = {};
  for (const th of THEMES) {
    const { page, errors } = await open(browser, 'admin', { viewport: { width: 1000, height: 703 }, theme: 'dark' });
    const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 84, bottom: 0, left: 0 } });
    if (th === 'shop') await page.evaluate(() => window.hhSetThemeMode('shop'));
    await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(800);
    for (const sc of SCREENS) {
      try { await page.evaluate((s) => window.goTo(s), sc); } catch (e) { report[th + ':' + sc] = { error: e.message }; continue; }
      await page.waitForTimeout(1500); await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(OUT, `${th}-${sc}.png`) });
      await page.screenshot({ path: path.join(OUT, `${th}-${sc}-full.png`), fullPage: true });
      report[th + ':' + sc] = await page.evaluate(measure);
    }
    report[th + ':errors'] = errors;
    await page.close();
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  console.log('done', Object.keys(report).length);
  await browser.close();
})();
