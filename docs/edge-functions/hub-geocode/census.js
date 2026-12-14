// census.js: the US Census geocoder call for hub-geocode, as pure functions (no Deno or Node APIs), so the Edge
// Function and the Node tests (tests/ontime/geocode-test.mjs) import the same file.
// Endpoint: https://geocoding.geo.census.gov/geocoder/locations/onelineaddress (free, no key),
// benchmark Public_AR_Current, format json. A match gives coordinates {x: longitude, y: latitude} and matchedAddress.

export const CENSUS_URL = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
export const BENCHMARK = 'Public_AR_Current';

// The one-line address sent. ServiceMinder addresses arrive as "street, city, zip"; when an address has neither a
// 5-digit ZIP nor a state, defaultState (the company's state, e.g. 'NC') is added so "Durham" isn't matched elsewhere.
export function oneLine(address, defaultState) {
  let a = String(address ?? '').replace(/\s+/g, ' ').trim();
  if (!a) return '';
  const hasZip = /\b\d{5}(?:-\d{4})?\b\s*$/.test(a) || /,\s*\d{5}(?:-\d{4})?\b/.test(a);
  const hasState = /,\s*[A-Za-z]{2}\b(\s+\d{5}(-\d{4})?)?\s*$/.test(a);
  if (!hasZip && !hasState && defaultState) a += ', ' + defaultState;
  return a;
}

export function censusUrl(address, defaultState) {
  const q = new URLSearchParams({ address: oneLine(address, defaultState), benchmark: BENCHMARK, format: 'json' });
  return CENSUS_URL + '?' + q.toString();
}

// A Census reply -> { status: 'ok', lat, lng, matched } | { status: 'not_found' } | { status: 'error', error }.
export function parseCensus(body) {
  const r = body && typeof body === 'object' ? body.result : null;
  if (!r || typeof r !== 'object') {
    const msg = body && Array.isArray(body.errors) && body.errors.length ? String(body.errors[0]) : 'Unexpected reply';
    return { status: 'error', error: msg.slice(0, 200) };
  }
  const list = Array.isArray(r.addressMatches) ? r.addressMatches : [];
  if (!list.length) return { status: 'not_found' };
  const c = list[0] && list[0].coordinates;
  const lat = Number(c && c.y), lng = Number(c && c.x);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { status: 'error', error: 'Match without coordinates' };
  }
  return { status: 'ok', lat: +lat.toFixed(6), lng: +lng.toFixed(6), matched: String(list[0].matchedAddress || '').slice(0, 300) };
}
