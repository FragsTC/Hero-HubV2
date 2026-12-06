// Checks the deployed tv-board edge function. Run: TV_CODE=<code> node tests/tv/tv-board-check.js [case,...]
// TV_URL defaults to the live function. The code is only read from the environment and is never printed.
const TV_URL = process.env.TV_URL || 'https://nppnaqupnfxxfbnihcoy.supabase.co/functions/v1/tv-board';
const TV_CODE = process.env.TV_CODE || '';
function check(c, m) { if (!c) throw new Error(m); }
const BAD_KEY = /^(amount|customer|address|phone|note|notes)$/i;
const MONEY = /\$\s?\d/;

async function get(code) {
  const url = code == null ? TV_URL : TV_URL + '?code=' + encodeURIComponent(code);
  const res = await fetch(url, { headers: { accept: 'application/json' } });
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
  async ok_shape() {
    const b = await okPayload();
    check(b && typeof b === 'object', 'body is not an object');
    check(b.week && Array.isArray(b.week.people), 'week.people is not an array');
    check(b.month && Array.isArray(b.month.people), 'month.people is not an array');
    for (const p of [...b.week.people, ...b.month.people]) {
      check(!('photo_path' in p), 'photo_path was not replaced');
      check('photo' in p && (p.photo === null || /^https:\/\//.test(p.photo)), 'photo is not null or an https URL');
    }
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
