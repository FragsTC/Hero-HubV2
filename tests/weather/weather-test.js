// Weather card (js/weather-card.js, css/weather-card.css) against a canned Open-Meteo forecast (network stubbed).
// Run: BASE=http://127.0.0.1:8812/ node tests/weather/weather-test.js [case,...|all]
// Covers: the desktop dashboard widget (now, rain strip, 8 hours, 4 days, no Good to work / Drone rows), the phone
// At a glance card (hours swipe sideways), the NWS fallback when Open-Meteo is down, the could-not-load state, and
// screenshots at phone 390 (Light, Dark, Shop), Duo folded and unfolded, iPad and desktop 1440.
const path = require('path');
const { chromium } = require('playwright');
const { signedInPage } = require('../boards/ui-test.js');
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
function check(c, m) { if (!c) throw new Error(m); }
const VP = { phone: { width: 390, height: 844 }, duoF: { width: 453, height: 667 }, duoU: { width: 1000, height: 703 },
  ipad: { width: 820, height: 1180 }, ipadL: { width: 1180, height: 820 }, desk: { width: 1440, height: 1000 } };

// Local "YYYY-MM-DDTHH:00", as Open-Meteo sends with timezone=auto.
function iso(d) { const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':00'; }
function forecast() {
  const h0 = new Date(); h0.setMinutes(0, 0, 0);
  const H = { time: [], temperature_2m: [], weather_code: [], precipitation_probability: [], wind_gusts_10m: [] };
  // from 2 hours ago; the current hour is index 2: Now 52 overcast 10%, then rain from +4 (60%), peak 80% at +5
  const rows = [[50, 3, 0, 18], [51, 3, 5, 19], [52, 3, 10, 21], [53, 3, 15, 22], [54, 2, 20, 20], [55, 3, 35, 22], [54, 61, 60, 24], [52, 63, 80, 26], [51, 61, 70, 23], [49, 3, 45, 20]];
  for (let i = 0; i < 48; i++) {
    const r = rows[i] || [47, 3, 20, 15], t = new Date(h0.getTime() + (i - 2) * 3600000);
    H.time.push(iso(t)); H.temperature_2m.push(r[0]); H.weather_code.push(r[1]); H.precipitation_probability.push(r[2]); H.wind_gusts_10m.push(r[3]);
  }
  const D = { time: [], weather_code: [3, 2, 0, 3, 61], temperature_2m_max: [56, 51, 48, 54, 57], temperature_2m_min: [41, 36, 33, 40, 45], wind_speed_10m_max: [12, 8, 6, 9, 14], wind_gusts_10m_max: [24, 15, 12, 18, 28] };
  for (let i = 0; i < 5; i++) { const d = new Date(); d.setDate(d.getDate() + i); D.time.push(iso(d).slice(0, 10)); }
  return { latitude: 35.78, longitude: -78.64, current_units: { temperature_2m: '°F' },
    current: { time: iso(h0), temperature_2m: 52.4, relative_humidity_2m: 80, weather_code: 3, cloud_cover: 96, wind_speed_10m: 9.2 }, hourly: H, daily: D };
}
// A browser whose pages answer the weather services from fixtures. mode: 'ok' | 'nws' (Open-Meteo down) | 'down'.
function stubbed(browser, mode) {
  return { newPage: async (o) => {
    const page = await browser.newPage(o);
    await page.route(/api\.open-meteo\.com/, (r) => mode === 'ok' ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(forecast()) }) : r.fulfill({ status: 503, body: 'busy' }));
    await page.route(/api\.bigdatacloud\.net/, (r) => r.fulfill({ contentType: 'application/json', body: '{"city":"Raleigh","principalSubdivisionCode":"US-NC"}' }));
    await page.route(/api\.weather\.gov/, (r) => {
      if (mode !== 'nws') return r.fulfill({ status: 503, body: 'down' });
      if (/\/points\//.test(r.request().url())) return r.fulfill({ contentType: 'application/geo+json', body: JSON.stringify({ properties: { forecastHourly: 'https://api.weather.gov/gridpoints/RAH/1,1/forecast/hourly' } }) });
      const f = forecast(), periods = f.hourly.time.map((t, i) => { const s = new Date(t); return { startTime: s.toISOString(), endTime: new Date(s.getTime() + 3600000).toISOString(), isDaytime: true, temperature: f.hourly.temperature_2m[i],
        shortForecast: f.hourly.weather_code[i] >= 61 ? 'Rain' : 'Cloudy', windSpeed: '9 mph', probabilityOfPrecipitation: { value: f.hourly.precipitation_probability[i] } }; });
      return r.fulfill({ contentType: 'application/geo+json', body: JSON.stringify({ properties: { periods } }) });
    });
    await page.addInitScript(() => { try { localStorage.removeItem('wh-ops-weather-cache'); localStorage.setItem('wh-ops-weather-manual-coords', JSON.stringify({ lat: 35.78, lon: -78.64, label: 'Raleigh, NC' })); } catch (e) {} });
    return page;
  } };
}
async function open(browser, { role = 'field', viewport = VP.desk, theme = 'light', mode = 'ok', duo = false } = {}) {
  const s = await signedInPage(stubbed(browser, mode), { role, viewport, theme: theme === 'shop' ? 'dark' : theme, fixtures: { tables: {}, rpc: {} } });
  const page = s.page;
  if (duo) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 84, bottom: 0, left: 0 } }); }
  if (theme === 'shop') await page.evaluate(() => window.hhSetThemeMode && window.hhSetThemeMode('shop'));
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.evaluate(() => window.hh541LoadOperationsWeather(true));
  await page.waitForTimeout(900);
  return { s, page };
}
// No text cut off inside the card, no sideways page scroll.
async function layoutOk(page, sel) {
  return page.evaluate((sel) => {
    const card = document.querySelector(sel); if (!card) return 'no card ' + sel;
    const r = card.getBoundingClientRect(); if (r.width < 10) return 'card not shown';
    const bad = [];
    card.querySelectorAll('.hqw-h span, .hqw-days span, .hqw-sub, .hqw-cond span, .hqw-meta, .hqw-alert span, .hqw-hrs-head span, .hqw-temp, h3').forEach((e) => {
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis') bad.push((e.className || e.tagName) + ':' + e.textContent);
      const er = e.getBoundingClientRect(), strip = e.closest('.hqw-strip');
      if (!strip && er.width && (er.right > r.right + 1 || er.left < r.left - 1)) bad.push('outside card: ' + e.textContent);
    });
    if (document.scrollingElement.scrollWidth > document.documentElement.clientWidth + 1) bad.push('page scrolls sideways ' + document.scrollingElement.scrollWidth);
    return bad.join(' | ');
  }, sel);
}
const cardText = (p, sel) => p.$eval(sel, (e) => e.innerText);

const CASES = {
  async desktop(b) {
    for (const theme of ['light', 'dark', 'shop']) {
      const { s, page } = await open(b, { role: 'manager', viewport: VP.desk, theme });
      await page.evaluate(() => { const c = document.getElementById('ops-weather-card'); c.scrollIntoView({ block: 'center' }); });
      await page.waitForTimeout(300);
      const t = await cardText(page, '#ops-weather-card');
      check(/Raleigh/.test(t) && /Updated/.test(t), 'place and age: ' + t);
      check(/52°/.test(t) && /Overcast/.test(t) && /High 56°/.test(t) && /Low 41°/.test(t), 'now row: ' + t);
      check(/Wind 9 mph · gusts 21/.test(t), 'wind line: ' + t);
      check(/Rain likely from/.test(t), 'rain strip: ' + t);
      check(/Peak 80%/.test(t), 'peak: ' + t);
      check(!/Good to work|Drone|Risk score/i.test(t), 'hidden rows showing: ' + t);
      const n = await page.$$eval('#ops-weather-card .hqw-h', (x) => [x.length, x[0].innerText.split('\n')[0], x.filter(e => e.querySelector('.p.is-hi')).length]);
      check(n[0] === 8 && n[1] === 'Now' && n[2] === 3, '8 hours from Now, 3 at 50%+: ' + n);
      check(await page.$$eval('#ops-weather-card .hqw-days li', (x) => x.length) === 4, '4 days');
      check(await page.$$eval('#ops-weather-card .hqw-h svg', (x) => x.length) === 8, 'hour icons');
      const lay = await layoutOk(page, '#ops-weather-card'); check(!lay, theme + ' layout: ' + lay);
      const sz = await page.$eval('#ops-weather-card', (e) => { const w = e.closest('.hq-w'); return [w && w.className, Math.round(e.getBoundingClientRect().width)]; });
      console.log('  desktop', theme, 'tile', sz.join(' '));
      await page.locator('#ops-weather-card').screenshot({ path: path.join(SHOTS, 'desktop-1440-card-' + theme + '.png') });
      if (theme === 'light') {
        check(await page.$('#ops-weather-card .hq-wx-call'), 'manager Weather call button');
        await page.screenshot({ path: path.join(SHOTS, 'desktop-1440-light.png') });
        // Medium (field default) as well: a narrower tile
      }
      check(!s.errors.length, 'errors: ' + s.errors.join('\n'));
      await page.close();
    }
    const { page } = await open(b, { role: 'field', viewport: VP.desk });
    await page.evaluate(() => document.getElementById('ops-weather-card').scrollIntoView({ block: 'center' }));
    const lay = await layoutOk(page, '#ops-weather-card'); check(!lay, 'field tile layout: ' + lay);
    console.log('  desktop field tile', await page.$eval('#ops-weather-card', (e) => (e.closest('.hq-w') || {}).className + ' ' + Math.round(e.getBoundingClientRect().width)));
    await page.locator('#ops-weather-card').screenshot({ path: path.join(SHOTS, 'desktop-1440-card-field.png') });
    // a half-width (Medium beside another card) and a third-width tile: the hours go two rows of four
    for (const span of [3, 2]) {
      await page.evaluate((n) => { const w = document.querySelector('.hq-w[data-w="weather"]'); w.style.gridColumn = 'span ' + n; }, span);
      await page.waitForTimeout(250);
      const cols = await page.$eval('#ops-weather-card .hqw-strip', (e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
      check(cols === 4, 'narrow tile should show two rows of four, got ' + cols);
      const l2 = await layoutOk(page, '#ops-weather-card'); check(!l2, 'span ' + span + ' layout: ' + l2);
      await page.locator('#ops-weather-card').screenshot({ path: path.join(SHOTS, 'desktop-1440-card-span' + span + '.png') });
    }
    await page.close();
  },
  async phone(b) {
    for (const theme of ['light', 'dark', 'shop']) {
      const { s, page } = await open(b, { role: 'field', viewport: VP.phone, theme });
      await page.evaluate(() => window.hqMobDash && window.hqMobDash.refresh(true)); await page.waitForTimeout(900);
      const sel = '#mdash .hqw';
      check(await page.$(sel), 'phone card missing');
      const t = await cardText(page, sel);
      check(/52°/.test(t) && /Rain likely from/.test(t) && /Wind 9 mph/.test(t), 'phone card text: ' + t);
      const sc = await page.$eval(sel + ' .hqw-strip', (e) => [e.scrollWidth, e.clientWidth, getComputedStyle(e).overflowX]);
      check(sc[0] > sc[1] && sc[2] === 'auto', 'hours should scroll sideways: ' + sc);
      const lay = await layoutOk(page, sel); check(!lay, theme + ' phone layout: ' + lay);
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'start' }), sel); await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SHOTS, 'phone-390-' + theme + '.png') });
      check(!s.errors.length, 'errors: ' + s.errors.join('\n'));
      await page.close();
    }
  },
  async sizes(b) {
    for (const [name, vp, duo] of [['duo-folded', VP.duoF, false], ['duo-unfolded', VP.duoU, true], ['ipad', VP.ipad, false], ['ipad-landscape', VP.ipadL, false]]) {
      const { page } = await open(b, { role: 'field', viewport: vp, duo });
      await page.evaluate(() => window.hqMobDash && window.hqMobDash.refresh(true)); await page.waitForTimeout(900);
      const sel = vp.width >= 1024 ? '#ops-weather-card' : '#mdash .hqw';
      const lay = await layoutOk(page, sel); check(!lay, name + ' layout: ' + lay);
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), sel); await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SHOTS, name + '.png') });
      await page.close();
    }
  },
  async nws(b) {
    const { page } = await open(b, { role: 'manager', viewport: VP.desk, mode: 'nws' });
    const t = await cardText(page, '#ops-weather-card');
    check(/Rain likely from/.test(t) && /Now/.test(t) && /\d+°/.test(t), 'NWS fallback should draw the card: ' + t);
    await page.close();
  },
  async down(b) {
    const { page } = await open(b, { role: 'manager', viewport: VP.desk, mode: 'down' });
    const t = await cardText(page, '#ops-weather-card');
    check(/Couldn.t load the weather/.test(t) && /Try Again/i.test(t), 'could-not-load state: ' + t);
    await page.close();
  }
};

(async () => {
  const want = (process.argv[2] || 'all').split(',');
  const browser = await chromium.launch();
  let fail = 0;
  for (const [n, f] of Object.entries(CASES)) {
    if (want[0] !== 'all' && want.indexOf(n) < 0) continue;
    try { await f(browser); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '-', e.message.slice(0, 900)); }
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
