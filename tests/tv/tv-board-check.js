// Checks the deployed tv-board edge function. Run: TV_CODE=<code> node tests/tv/tv-board-check.js [case,...]
// TV_URL defaults to the live function. The code is only read from the environment and is never printed.
const TV_URL = process.env.TV_URL || 'https://nppnaqupnfxxfbnihcoy.supabase.co/functions/v1/tv-board';
const TV_CODE = process.env.TV_CODE || '';
function check(c, m) { if (!c) throw new Error(m); }
const BAD_KEY = /^(amount|customer|address|phone|note|notes)$/i;
const MONEY = /\$\s?\d/;

// The TV sends its code in the x-tv-code header (never in the URL, where request logs keep it). { query: true } uses the
// old ?code= form, still accepted for one release so a TV set up before 8.76.0 keeps working.
async function get(code, o = {}) {
  const headers = { accept: 'application/json' };
  if (code != null && !o.query) headers['x-tv-code'] = code;
  const url = code != null && o.query ? TV_URL + '?code=' + encodeURIComponent(code) : TV_URL;
  const res = await fetch(url, { headers });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, headers: res.headers, body };
}

// Walks every object and array; returns a list of problems (paths only, never values that could hold the code).
function leaks(node, path = '$', out = []) {
  if (Array.isArray(node)) node.forEach((v, i) => leaks(v, path + '[' + i + ']', out));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (BAD_KEY.test(k)) out.push('key ' + path + '.' + k);
      leaks(v, path + '.' + k, out);
    }
  } else if (typeof node === 'string' && MONEY.test(node)) out.push('money string at ' + path);
  return out;
}

let okBody = null;
async function okPayload() {
  if (okBody) return okBody;
  check(TV_CODE, 'TV_CODE is not set');
  const r = await get(TV_CODE);
  check(r.status === 200, 'expected 200 for the real code, got ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
  check((r.headers.get('access-control-allow-origin') || '') === '*', 'missing Access-Control-Allow-Origin: *');
  check(/no-store/.test(r.headers.get('cache-control') || ''), 'missing Cache-Control: no-store');
  okBody = r.body;
  return okBody;
}

const CASES = {
  async wrong_code_401() {
    for (const code of ['nope', null]) {
      const r = await get(code);
      check(r.status === 401, (code == null ? 'missing' : 'wrong') + ' code: expected 401, got ' + r.status);
      check(JSON.stringify(r.body) === JSON.stringify({ error: 'expired' }), 'expected {"error":"expired"}, got ' + JSON.stringify(r.body).slice(0, 200));
    }
  },
  async wrong_code_401_query() {
    const r = await get('nope', { query: true });
    check(r.status === 401, 'wrong ?code=: expected 401, got ' + r.status);
  },
  async preflight_allows_header() {
    const res = await fetch(TV_URL, { method: 'OPTIONS', headers: { origin: 'https://example.test', 'access-control-request-method': 'GET', 'access-control-request-headers': 'x-tv-code' } });
    check(res.status === 204 || res.status === 200, 'preflight status ' + res.status);
    check(/(^|,\s*)x-tv-code(\s*,|$)/i.test(res.headers.get('access-control-allow-headers') || ''), 'x-tv-code not in Access-Control-Allow-Headers');
  },
  async query_fallback() {
    check(TV_CODE, 'TV_CODE is not set');
    const r = await get(TV_CODE, { query: true });
    check(r.status === 200 && r.body && r.body.week, 'old ?code= link: expected 200, got ' + r.status);
  },
  async ok_shape() {
    const b = await okPayload();
    check(b && typeof b === 'object', 'body is not an object');
    check(b.week && Array.isArray(b.week.people), 'week.people is not an array');
    check(b.month && Array.isArray(b.month.people), 'month.people is not an array');
    for (const p of [...b.week.people, ...b.month.people]) {
      check(!('photo_path' in p), 'photo_path was not replaced');
      check('photo' in p && (p.photo === null || /^https:\/\//.test(p.photo)), 'photo is not null or an https URL');
    }
    // 8.76.0 payload: names on the people the board points at, and a ref on each event.
    const wc = b.week.champion_last;
    check(wc === null || (typeof wc.name === 'string' && wc.staff_id), 'week.champion_last has no name');
    check('champion_last' in b.month, 'month.champion_last missing');
    check(Array.isArray(b.week.clean_last) && b.week.clean_last.every((c) => c && typeof c === 'object' && typeof c.name === 'string'), 'clean_last entries are not {staff_id, name}');
    for (const e of [...(b.week.events || []), ...(b.month.events || [])]) check(/^(upsell|win):/.test(e.ref || ''), 'event without a ref');
  },
  async no_money_keys() {
    const b = await okPayload();
    const found = leaks(b);
    check(found.length === 0, 'payload leaks: ' + found.slice(0, 10).join('; '));
  }
};

(async () => {
  const only = (process.argv[2] || '').split(',').filter(Boolean);
  let fail = 0;
  for (const [name, fn] of Object.entries(CASES)) {
    if (only.length && !only.includes(name)) continue;
    try { await fn(); console.log('PASS ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); }
  }
  console.log(fail ? fail + ' failed' : 'all passed');
  process.exit(fail ? 1 : 0);
})();
