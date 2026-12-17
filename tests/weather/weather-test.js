// Weather data for Home (js/weather-card.js) against a canned Open-Meteo forecast (network stubbed).
// Run: BASE=http://127.0.0.1:8812/ node tests/weather/weather-test.js [case,...|all]
// Covers what the loader hands to Home: the model (now, rain alert, 8 hours, 4 days), the hq:weather event, the
// National Weather Service fallback when Open-Meteo is down, and the could-not-load state. The card itself is the
// React Work weather card; how it looks is covered by tests/home/home-test.js.
const { chromium } = require('playwright');
const { signedInPage } = require('../boards/ui-test.js');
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
// What Home reads: the latest forecast as a plain model.
const read = (page) => page.evaluate(() => { const c = window.hqWeatherCard.current(); return { has: !!c.p, offline: !!c.offline, sub: window.hqWeatherCard.sub(c.p, c.offline), m: c.p ? window.hqWeatherCard.model(c.p) : null }; });

const CASES = {
  async model(b) {
    const { page } = await open(b, { role: 'manager', viewport: VP.desk });
    const r = await read(page);
    check(r.has && !r.offline, 'no forecast: ' + JSON.stringify(r).slice(0, 200));
    check(r.m.place === 'Raleigh' && Math.round(r.m.temp) === 52 && r.m.hi === 56 && r.m.lo === 41, 'now: ' + JSON.stringify([r.m.place, r.m.temp, r.m.hi, r.m.lo]));
    check(r.m.hours.length === 8 && r.m.hours[0].lab === 'Now' && r.m.days.length === 4, 'hours / days: ' + r.m.hours.length + ' / ' + r.m.days.length);
    check(/^Rain likely from /.test(r.m.alert) && r.m.peak && r.m.peak.pop === 80, 'alert: ' + r.m.alert + ' peak ' + JSON.stringify(r.m.peak));
    check(/^Raleigh, Updated /.test(r.sub), 'sub: ' + r.sub);
    await page.close();
  },
  async event(b) {
    const { page } = await open(b, { role: 'field', viewport: VP.phone });
    const n = await page.evaluate(async () => { let n = 0; document.addEventListener('hq:weather', () => n++); await window.hh541LoadOperationsWeather(true); await new Promise(r => setTimeout(r, 600)); return n; });
    check(n >= 1, 'no hq:weather after a reload of the forecast');
    check(!(await page.$('#ops-weather-card')) && !(await page.$('.hqw')), 'the old weather card is still in the page');
    await page.close();
  },
  async nws(b) {
    const { page } = await open(b, { role: 'manager', viewport: VP.desk, mode: 'nws' });
    const r = await read(page);
    check(r.has && r.m && /Rain likely from/.test(r.m.alert || '') && r.m.hours.length === 8 && isFinite(r.m.temp), 'NWS fallback should give a forecast: ' + JSON.stringify(r).slice(0, 300));
    await page.close();
  },
  async down(b) {
    const { page } = await open(b, { role: 'manager', viewport: VP.desk, mode: 'down' });
    const r = await read(page);
    check(!r.has && r.offline && /unavailable|offline/i.test(r.sub), 'could-not-load state: ' + JSON.stringify(r).slice(0, 200));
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
