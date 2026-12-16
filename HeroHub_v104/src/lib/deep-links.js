// Every address that opens Hero HQ at a particular place. The legacy screens still handle all of them; the React
// router must recognise them and keep its hands off. (HOME_AUDIT.md, section 5.)
//
//   #asset=TAG            QR stickers on tools (js/fieldops.js)
//   #points               the shop TV's QR code (js/page-points.js)
//   #type=recovery        Supabase password reset link (js/auth.js); other Supabase sign-in answers come the same way
//   #boards?item=ID       a board item (js/boards.js, js/lazy.js)
//   #<screen>[:<id>]      a tapped notification, e.g. #timeoff or #truckinspect:maint (js/notify.js)
//   ?demo                 demo mode (js/hub-db.js, js/demo/demo-boot.js): a query string, never a hash
//   /tv#CODE              the shop TV page, a different page altogether (tv.html)
//
// React routes always start with "#/", which none of the above do.
const NOTIFY_SCREENS = 'timeoff|teamchat|announcements|truckinspect|assets|pwlog|profiles|heroclub|home|reports|leaderboard|points|uniforms|boards|digest|checks|touchups|bids|products|upsells';
const RULES = [
  ['asset', /(?:^#|[#&])asset=([^&]+)/],
  ['auth', /(?:^#|[#&])(?:type=recovery|access_token=|refresh_token=|error=|error_code=|error_description=)/],
  ['board-item', /^#boards\?item=([\w-]{1,40})$/],
  ['screen', new RegExp('^#(' + NOTIFY_SCREENS + ')(?::([\\w-]{1,40})|\\?item=([\\w-]{1,40}))?$')]
];

// { kind: 'none' | 'react' | 'legacy' | 'unknown', name?, value? }
export function classifyHash(hash) {
  const h = String(hash || '');
  if (h === '' || h === '#') return { kind: 'none' };
  if (h.indexOf('#/') === 0) return { kind: 'react', path: h.slice(1) };
  for (const [name, re] of RULES) {
    const m = re.exec(h);
    if (m) return { kind: 'legacy', name, value: m[1] || '' };
  }
  return { kind: 'unknown' };
}
export function isDemo(search) { return /[?&]demo(?:[=&]|$)/.test(String(search == null ? window.location.search : search)); }
// Takes a React route off the address without adding a history entry and without a reload, leaving ?demo and the path.
export function clearHash() {
  try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); }
  catch (e) { /* file:// or a locked-down browser: leave it */ }
}
