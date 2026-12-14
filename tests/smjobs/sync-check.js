// Checks the deployed hub-sm-sync Edge Function refuses callers it should refuse, and never echoes the key.
// Run: node tests/smjobs/sync-check.js
// Uses only public values: the project URL and the app's publishable key (both already in HeroHub_v104/js/config.js).
// Override with SM_FN_URL and SM_PUBLISHABLE_KEY. Needs no secret, and starts no run.
const BASE = process.env.SUPABASE_URL || 'https://nppnaqupnfxxfbnihcoy.supabase.co';
const URL_FN = process.env.SM_FN_URL || BASE + '/functions/v1/hub-sm-sync';
const PUB = process.env.SM_PUBLISHABLE_KEY || 'sb_publishable_peAHpAh9Hcb-6A6jwkc9zQ_tgk7gVAL';

let fails = 0;
const bodies = [];
function check(name, cond, detail) {
  if (cond) console.log('PASS ' + name);
  else { fails++; console.log('FAIL ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}

async function post(headers, body) {
  const res = await fetch(URL_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  bodies.push(text);
  let data = null;
  try { data = JSON.parse(text); } catch { data = null; }
  return { status: res.status, data };
}

(async () => {
  // no_auth_is_401: POST with no auth headers at all.
  {
    const res = await fetch(URL_FN, { method: 'POST', body: '{"kind":"incremental"}' });
    const text = await res.text();
    bodies.push(text);
    let data = null; try { data = JSON.parse(text); } catch { /* checked below */ }
    check('no_auth_is_401', res.status === 401 && data && data.error === 'denied', { status: res.status });
  }

  // wrong_secret_is_401: a made-up scheduler secret, for every kind.
  for (const kind of ['incremental', 'full', 'manual', 'probe']) {
    const r = await post({ 'x-sm-sync': 'zz-not-the-secret-' + kind }, { kind });
    check('wrong_secret_is_401 ' + kind, r.status === 401 && r.data && r.data.error === 'denied', { status: r.status });
  }

  // anon_key_is_401: Bearer with the publishable key only (no signed-in user).
  for (const kind of ['manual', 'probe']) {
    const r = await post({ apikey: PUB, Authorization: 'Bearer ' + PUB }, { kind });
    check('anon_key_is_401 ' + kind, r.status === 401 && r.data && r.data.error === 'denied', { status: r.status });
  }

  // A made-up bearer token is refused too.
  {
    const r = await post({ apikey: PUB, Authorization: 'Bearer zz.not.a.token' }, { kind: 'manual' });
    check('bad_token_is_401', r.status === 401 && r.data && r.data.error === 'denied', { status: r.status });
  }

  // response_has_no_key: no response body mentions ApiKey.
  check('response_has_no_key', bodies.length > 0 && bodies.every((t) => !t.includes('ApiKey')));

  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL sync-check crashed ' + (e && e.message)); process.exit(1); });
