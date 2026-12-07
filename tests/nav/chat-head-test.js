// The open conversation on phones and the Duo: a blue header like the other pages, no white top bar above it.
// Run: BASE=http://127.0.0.1:8821/ node nav/chat-head-test.js
const { chromium } = require('playwright');
const path = require('path');
const { open } = require('../mobdash/mobdash-test.js');
let fails = 0; const check = (ok, m) => { console.log((ok ? 'ok   ' : 'FAIL ') + m); if (!ok) fails++; };
async function run(browser, name, vp, inset) {
  const s = await open(browser, 'manager', { viewport: vp }); const p = s.page || s;
  if (inset) { const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: inset, bottom: 0, left: 0 } }); await p.evaluate(() => window.dispatchEvent(new Event('resize'))); }
  await p.waitForTimeout(1200);
  await p.evaluate(() => goTo('teamchat')); await p.waitForTimeout(900);
  await p.click('#m-tc-list [data-ch]'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const h = document.querySelector('#teamchat .m-chat-pane-head'), tb = document.getElementById('m-topbar');
    const cs = getComputedStyle(h), b = h.getBoundingClientRect();
    return { reading: document.getElementById('teamchat').classList.contains('m-chat-reading'), bg: cs.backgroundColor, color: getComputedStyle(h.querySelector('strong')).color,
      top: Math.round(b.top), cut: [...h.querySelectorAll('.m-chat-head-text strong, #m-chat-ch-sub')].some(e => e.scrollWidth > e.clientWidth + 1), topbar: tb ? getComputedStyle(tb).display : 'none', name: h.querySelector('strong').textContent };
  });
  check(r.reading, name + ': chat opened (' + r.name + ')');
  check(r.bg === 'rgb(0, 116, 186)', name + ': header is Hero HQ blue (' + r.bg + ')');
  check(r.color === 'rgb(255, 255, 255)', name + ': title is white');
  check(r.topbar === 'none', name + ': white top bar hidden (' + r.topbar + ')');
  check(!r.cut, name + ': name and member line fit without being cut off');
  check(r.top < 30, name + ': header sits at the top (' + r.top + 'px)');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'chat-head-' + name + '.png') });
  await p.click('#teamchat .m-chat-back'); await p.waitForTimeout(600);
  check(await p.evaluate(() => !document.getElementById('teamchat').classList.contains('m-chat-reading') && !!document.querySelector('.pgx-chat-hero')), name + ': back returns to the chat list');
  await (s.close ? s.close() : p.context().close());
}
(async () => {
  const browser = await chromium.launch();
  await run(browser, 'phone', { width: 390, height: 844 });
  await run(browser, 'duo', { width: 453, height: 667 }, 84);
  await browser.close();
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
