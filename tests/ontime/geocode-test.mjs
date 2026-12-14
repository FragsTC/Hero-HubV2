// hub-geocode's Census helpers (docs/edge-functions/hub-geocode/census.js).
// Run: node tests/ontime/geocode-test.mjs          (offline checks)
//      LIVE=1 node tests/ontime/geocode-test.mjs   (also real Census calls for public buildings and a made-up address)
import { oneLine, censusUrl, parseCensus } from '../../docs/edge-functions/hub-geocode/census.js';
let fail = 0;
const check = (c, m) => { if (c) console.log('PASS ' + m); else { fail++; console.log('FAIL ' + m); } };

check(oneLine('201 W Main St, Durham', 'NC') === '201 W Main St, Durham, NC', 'adds the default state when there is no ZIP or state');
check(oneLine('201 W Main St, Durham, 27701', 'NC') === '201 W Main St, Durham, 27701', 'keeps an address with a ZIP');
check(oneLine('201 W Main St, Durham, NC 27701', 'NC') === '201 W Main St, Durham, NC 27701', 'keeps an address with state and ZIP');
check(oneLine('  201  W Main St,  Durham, nc ', 'NC') === '201 W Main St, Durham, nc', 'collapses spaces; a state already there is kept');
check(oneLine('', 'NC') === '', 'blank stays blank');
const u = new URL(censusUrl('201 W Main St, Durham', 'NC'));
check(u.host === 'geocoding.geo.census.gov' && u.searchParams.get('benchmark') === 'Public_AR_Current' && u.searchParams.get('format') === 'json'
  && u.pathname.endsWith('/onelineaddress'), 'URL: onelineaddress, Public_AR_Current, json');
const okReply = { result: { addressMatches: [{ coordinates: { x: -78.9019665, y: 35.9956904 }, matchedAddress: 'X' }] } };
const p = parseCensus(okReply);
check(p.status === 'ok' && p.lat === 35.99569 && p.lng === -78.901967 && p.matched === 'X', 'parses a match (y = lat, x = lng)');
check(parseCensus({ result: { addressMatches: [] } }).status === 'not_found', 'no match = not_found');
check(parseCensus({ errors: ['Address cannot be empty'] }).status === 'error', 'an error reply = error');
check(parseCensus({ result: { addressMatches: [{ coordinates: {} }] } }).status === 'error', 'a match without coordinates = error');

if (process.env.LIVE) {
  for (const [addr, want] of [['2206 Page Road, Durham, NC 27703', 'ok'], ['201 W Main St, Durham', 'ok'], ['99999 Nowhere Lane, Durham, NC', 'not_found']]) {
    const res = await fetch(censusUrl(addr, 'NC'));
    const r = parseCensus(await res.json());
    check(r.status === want, `live: "${addr}" -> ${r.status}${r.lat ? ` ${r.lat}, ${r.lng} (${r.matched})` : ''}`);
  }
}
process.exit(fail ? 1 : 0);
