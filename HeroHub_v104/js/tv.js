// Shop TV board (tv.html#<code>). A standalone page: no app scripts, no Supabase client, only fetch.
// It asks the tv-board edge function for the board every 15 seconds and plays what changed, one moment at a time.
// The look and motion are the approved mockup's (docs/mockups/tv-board-mockup.src.html, v14): its sample data and
// bump() are replaced by polling, and its demo buttons and notes are gone. Everything from the data is escaped (esc).
// Demo mode (8.76.66) brings the mockup's sample people and bump() back, made up in this page only: see "demo mode".
// Never on the TV: dollar amounts, customer names, addresses or phone numbers (the payload carries none of them).
(function () {
'use strict';
const $ = (id) => document.getElementById(id);
const ENDPOINT = 'https://nppnaqupnfxxfbnihcoy.supabase.co/functions/v1/tv-board';
const APP = 'https://hero-hub-window-hero-rdu1.vercel.app/';
const POLL = 15000;
const FRESH_CYCLE = 180000, FRESH_ON = 45000;   // Monday before the first point: fresh screen 45 s of every 3 min            // ask for the board this often
const RPC = 'https://nppnaqupnfxxfbnihcoy.supabase.co/rest/v1/rpc/hub_tv_pair_start';
const PUBKEY = 'sb_publishable_peAHpAh9Hcb-6A6jwkc9zQ_tgk7gVAL';   // the app's public key (js/config.js), not a secret
const KEY = 'hqTvKey';         // this TV's own key (localStorage); it never leaves the TV except as the x-tv-code header
const STALE = 45000;           // show Reconnecting when the last good answer is older than this
const HUDDLE_STEP = 20000;     // each of the huddle's three screens
const CMD_FRESH = 10 * 60e3;   // a huddle or shout-out older than this (say, after a restart) is not played
const PHOTO_TTL = 45 * 60e3;   // signed photo URLs last an hour; take a new one after this
const MAX_PLAY = 6;            // after a long gap, play only the newest few events; the rest just update

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const words = (n) => String(n || '').trim().split(/\s+/).filter(Boolean);
const letters = (n) => words(n).map((w) => w.replace(/[^\p{L}]+/gu, '')).filter(Boolean);   // for initials: letters only
const ini = (n) => { const w = letters(n); return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
const first = (n) => words(n)[0] || '';
const pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const ord = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const cap = (s) => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
// Title Case for a label that comes from the data (a shop record's name): small words stay lower in the middle.
const tcl = (s) => String(s || '').split(' ').map((w, i, a) => i && i < a.length - 1 && /^(a|an|the|and|or|of|to|in|on|at|by|for|per|with)$/i.test(w) ? w.toLowerCase() : w.replace(/(^|[-\/])([a-z])/g, (m, p, c) => p + c.toUpperCase())).join(' ');
const andList = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const I = {
 up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
 dn:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
 eq:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M7 12h10"/></svg>',
 sell:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7" opacity=".55"/></svg>',
 star:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/><path d="M12 7.5l1.4 2.9 3.2.5-2.3 2.2.5 3.2L12 14.8" opacity=".5"/></svg>',
 flame:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.4 2.1 1.6 3.3 2.6 3.6C11 7.2 12.6 4.6 14.9 3c-.3 3.1 3.6 5.6 3.6 10.6 0 4.4-2.8 7.4-6.5 7.4z"/><path d="M12 21c-1.7 0-2.8-1.2-2.8-2.9 0-1.9 1.6-2.7 2.3-4.3.9 1 3.3 2.2 3.3 4.4 0 1.6-1.2 2.8-2.8 2.8z" opacity=".5"/></svg>',
 flag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5" opacity=".55"/></svg>',
 pass:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7"/><path d="M9 7h8v8"/></svg>',
 heart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"/></svg>',
 mega:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h3l7 4V6L7 10z"/><path d="M17.5 9a4 4 0 0 1 0 6" opacity=".55"/></svg>',
 wifi:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 15.5a5 5 0 0 1 7 0" opacity=".55"/><circle cx="12" cy="18.5" r="1" fill="currentColor"/></svg>',
 cam:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4"/></svg>',
 usr:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/></svg>',
 chat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h14v10H10l-4 4v-4H5z"/><path d="M9 9.5h6M9 12h4"/></svg>',
 shld:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M8.8 12l2.2 2.2 4.2-4.4"/></svg>',
 crown:'<svg viewBox="0 0 44 32"><path d="M3 9l10 8L22 3l9 14 10-8-4 20H7z" fill="currentColor"/></svg>',
 chk:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h6M7 14h4M15.5 13l1.5 1.5 3-3"/></svg>'
};

// The ways to score. Labels are window.hqPointKinds' (js/preload.js), copied because the TV loads no app scripts.
// KIND is keyed by the tv-board event kinds; the rest is the mockup's KIND map.
const KIND = {
  up: { l: 'Upsell Approved', ic: 'sell', c: '', t: 'upsell approved' },
  star5: { l: 'New Five-Star Review', ic: 'star', c: 'r', t: 'new five-star review' },
  compliment: { l: 'Customer Compliment', ic: 'chat', c: '', t: 'customer compliment' },
  photo: { l: 'Photo or Video Used', ic: 'cam', c: '', t: 'photo used on social' },
  asked: { l: 'Asked for by Name', ic: 'usr', c: 'r', t: 'asked for by name' }
};
const CHIPS = [[3, 'approved upsell, plus 1 per hundred dollars of work'], [5, 'five-star review'], [5, 'asked for by name'],
  [5, 'no touch-ups all week'], [3, 'photo or video used online'], [2, 'customer compliment']];
const RULES = [['sell', 'Approved Upsell', '3 +', 'Log it in Hero HQ. When a manager approves it you get 3, plus 1 for every hundred dollars of work.'],
  ['usr', 'Asked for by Name', '5', 'A customer asks for you when they book.'],
  ['star', 'Five-Star Review', '5', 'A customer names you in a five-star review.'],
  ['shld', 'No Touch-Ups All Week', '5', 'None of your jobs needed a touch-up. Needs 3 or more days worked.'],
  ['cam', 'Photo or video used', '3', 'Your before-and-after shots get posted on our socials.'],
  ['chat', 'Customer compliment', '2', 'A customer calls or writes in to thank you.']];

// ---------- the shop's clock (America/New_York) ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ETF = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
function et(ms) {
  const o = {}; ETF.formatToParts(new Date(ms)).forEach((x) => { o[x.type] = x.value; });
  const y = +o.year, m = +o.month, d = +o.day;
  return { y, m, d, h: +o.hour % 24, mi: +o.minute, s: +o.second, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay(), dn: Math.round(Date.UTC(y, m - 1, d) / 864e5) };
}
const dayNo = (ms) => et(ms).dn;                    // ET calendar day number
function dayStart(dn) {                             // ms of 00:00 ET on day number dn
  const g = dn * 864e5, off = (t) => { const p = et(t); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000; };
  return g - off(g + 12 * 3600e3);
}
const isoDay = (ms) => { const p = et(ms); return p.y + '-' + String(p.m).padStart(2, '0') + '-' + String(p.d).padStart(2, '0'); };
const clock12 = (ms) => { const p = et(ms); return { t: ((p.h + 11) % 12 + 1) + ':' + String(p.mi).padStart(2, '0'), ap: p.h < 12 ? 'AM' : 'PM' }; };
const monthDay = (ms) => { const p = et(ms); return MONTHS[p.m - 1] + ' ' + p.d; };
// While the demo runs, what the board has seen (tvCmd, tvBadge, tvRec ...) lives in memory, never in localStorage,
// so a demo leaves nothing behind. The TV's key and the demo flag always use the real storage.
const DEMO_FLAG = 'tvDemo';
let demoOn = false; const mem = {};
const real = (k) => !demoOn || k === KEY || k === DEMO_FLAG;
const store = { get(k) { if (!real(k)) return k in mem ? mem[k] : null; try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { if (!real(k)) { mem[k] = String(v); return; } try { localStorage.setItem(k, v); } catch (e) {} } };

// ---------- state ----------
let code = '';
let srv = null, recvAt = 0;           // the latest tv-board answer, and when it came (local clock)
let mode = 'w', srvMode = null, pg = 0;
const PP = {};                        // people shown, by staff_id: { id, n, h, w: {...}|null, m: {...}|null }
const EL = {};                        // their podium card and chase row
const PREV = { w: {}, m: {} };        // rank before the last change, for the up/down arrows
const PH = {};                        // photo URL per person: { url, at, bad }
const seen = new Set();               // events already on the board
let cheersSeen = null, cmdSeen = store.get('tvCmd') || '';
const Q = []; let running = false, flying = false, pumpT = 0, pollT = 0;
let busy = false, nightOn = false, freshOn = false, guideOn = false, expired = false;
let lastGood = 0, lastFail = 0, goodAt = 0, offline = false; const started = Date.now();
let evCount = 0, rseed = 11;
// When the last big moment (an overtake or win card, a shout-out, a huddle, any featured moment) began. The demo keeps
// them about DEMO_GAP apart; the real board plays them as they come.
let bigAt = 0;
const markBig = () => { bigAt = Date.now(); };
const bigReady = () => !demoOn || Date.now() - bigAt >= DEMO_GAP;
const rnd = () => (rseed = rseed * 16807 % 2147483647) / 2147483647;
const now = () => (srv ? srv.now + (Date.now() - recvAt) : Date.now());
const per = (k) => srv[k === 'w' ? 'week' : 'month'];
const hue = (id) => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
const pts = (p, k) => (p && p[k] ? p[k].total : 0);
const list = (k) => Object.values(PP).filter((p) => p[k]);
const sorted = (k) => list(k).sort((a, b) => pts(b, k) - pts(a, k) || a.n.localeCompare(b.n) || (a.id < b.id ? -1 : 1));
const rankOf = (p, k, s) => { const v = pts(p, k); return { r: s.findIndex((q) => pts(q, k) === v) + 1, t: s.filter((q) => pts(q, k) === v).length > 1 }; };
const todayIdx = (k) => Math.max(0, dayNo(now()) - dayNo(per(k).start));
// An event's identity: its ref ('upsell:<id>' / 'win:<id>', since 8.76.0), so a re-scored event (new points) is not
// celebrated twice. Older payloads without a ref fall back to time, person, kind and points.
const evKey = (e) => (e.ref ? String(e.ref) : e.ts + '|' + e.staff_id + '|' + e.kind + '|' + e.points);
function allEvents() {
  const m = new Map();
  [...(srv.week.events || []), ...(srv.month.events || [])].forEach((e) => { if (e && e.staff_id && KIND[e.kind]) m.set(evKey(e), e); });
  return [...m.values()].sort((a, b) => a.ts - b.ts);
}

// Period labels, from the answer's start and end.
function MI(k) {
  const P = per(k), s = P.start, len = dayNo(P.end - 1) - dayNo(s) + 1, mon = MONTHS[et(s).m - 1], n = now();
  const today = Math.min(len - 1, Math.max(0, dayNo(n) - dayNo(s)));
  const last = k === 'w' ? null : (P.label_last || '');
  const xl = {};
  if (k === 'w') ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((l, i) => { xl[i] = l; });
  else { xl[0] = mon.slice(0, 3) + ' 1'; [4, 9, 14, 19, 24].forEach((i) => { if (i < len - 2) xl[i] = String(i + 1); }); xl[len - 1] = String(len); }
  let trail = Array.isArray(P.pace) ? P.pace.map(Number) : [];
  trail = Array.from({ length: len }, (_, i) => (i < trail.length ? trail[i] : trail.length ? trail[trail.length - 1] : 0) || 0);
  return k === 'w'
    ? { len, today, xl, trail, sub: 'Week of ' + monthDay(s), cs: 'this week', rcs: 'Top five, Monday to today', cdl: 'Week Ends In', tl: "Last Week's Best", pc: "last week's best pace", secs: Math.max(0, Math.floor((P.end - n) / 1000)) }
    : { len, today, xl, trail, sub: mon + ' Race', cs: 'in ' + mon, rcs: 'Top five, ' + mon + ' 1 to today', cdl: mon + ' Race Ends In', tl: (last ? last + ' Best' : 'Last Month'), pc: (last ? last + "'s best pace" : "last month's best pace"), secs: Math.max(0, Math.floor((P.end - n) / 1000)) };
}

// ---------- people ----------
function photoUrl(p) { const c = PH[p.id]; return c && c.url && c.url !== c.bad ? c.url : ''; }
// Someone the payload points at ({staff_id, name}, or a bare staff_id from an older payload): their card from the
// people lists when they have one (photo, colour), with the payload's name; otherwise a card from the name alone,
// for people with no points this period. Null when there is neither.
function who(x) {
  const o = x && typeof x === 'object', id = String((o ? x.staff_id : x) || ''), nm = o && x.name ? String(x.name) : '';
  if (!id) return null;
  const p = PP[id];
  if (p) return nm && nm !== p.n ? { ...p, n: nm } : p;
  return nm ? { id, n: nm, h: hue(id), w: null, m: null } : null;
}
function load() {
  ['w', 'm'].forEach((k) => {
    const got = new Set();
    (per(k).people || []).forEach((x) => {
      const id = String(x.staff_id || ''); if (!id) return;
      let p = PP[id]; if (!p) p = PP[id] = { id, n: '', h: hue(id), w: null, m: null };
      p.n = String(x.name || 'Unknown');
      const c = PH[id], url = typeof x.photo === 'string' && /^https:\/\//.test(x.photo) ? x.photo : '';
      if (!url) PH[id] = null;
      else if (!c || !c.url || Date.now() - c.at > PHOTO_TTL) PH[id] = { url, at: Date.now(), bad: c ? c.bad : null };
      p[k] = { total: +x.total || 0, up: +x.upsells || 0, s5: +x.reviews || 0, usd: Math.max(0, Math.round(+x.earned || 0)), days: Array.isArray(x.days) ? x.days.map((v) => +v || 0) : [],
        streak: +x.streak || 0, best: +x.best_week || 0, cheers: +x.cheers_today || 0 };
      got.add(id);
    });
    Object.values(PP).forEach((p) => { if (!got.has(p.id)) p[k] = null; });
  });
}
// Names, photos, streaks and bests follow every answer at once; totals land event by event (playEvent).
function meta() {
  ['w', 'm'].forEach((k) => (per(k).people || []).forEach((x) => {
    const p = PP[String(x.staff_id || '')]; if (!p) return;
    p.n = String(x.name || p.n);
    if (p[k]) { p[k].streak = +x.streak || 0; p[k].best = +x.best_week || 0; p[k].cheers = +x.cheers_today || 0; }
  }));
}
const av = (p, cls, st) => { const ph = photoUrl(p); return `<span class="av ${cls || ''}${ph ? ' hp' : ''}" data-pid="${esc(p.id)}" style="--h:${p.h};${st || ''}">${esc(ini(p.n))}${ph ? `<img src="${esc(ph)}" alt="" decoding="async" referrerpolicy="no-referrer">` : ''}</span>`; };
// A photo that fails to load (an expired link, or image transforms switched off) falls back to the initials.
document.addEventListener('error', (e) => {
  const im = e.target; if (!im || im.tagName !== 'IMG') return;
  const a = im.closest('.av'); if (!a) return;
  const c = PH[a.dataset.pid]; if (c) c.bad = im.getAttribute('src');
  im.remove(); a.classList.remove('hp');
}, true);

// New digit columns start at 0 and roll to the value. Their start is flushed once for the whole render (one style
// pass), not with a forced layout per number, which froze a slow TV for a moment on every mode switch.
let odoQ = null, odoWait = 0;
// After a tab switch the numbers wait for the board to finish fading in (odoWait), so on a 4K TV they roll on a quiet
// screen instead of competing with the redraw of the whole board.
// A mode switch rolls every number up from 0 again: the columns it has are snapped to 0 (el._zero) and reused,
// rather than rebuilt, so a slow TV does not have to build and style hundreds of new digit spans mid-fade.
function odoSet(el) { const cols = el.querySelectorAll('.os'); [...el._s].forEach((d, i) => { if (cols[i]) { cols[i].style.transitionProperty = ''; cols[i].style.transform = `translateY(${-d}em)`; } }); }
function odo(el, val, pad) {
  let s = String(val); if (pad) s = s.padStart(pad, '0');
  el.dataset.v = val; el._s = s;
  const zero = el._zero; el._zero = false;
  if (el.dataset.len != s.length) {
    el.innerHTML = [...s].map((_, i) => `<span class="oc"><span class="os" style="transition-delay:${i * 70}ms">${'0123456789'.split('').map((d) => `<span>${d}</span>`).join('')}</span></span>`).join(''); el.dataset.len = s.length;
  } else if (zero) {
    el.querySelectorAll('.os').forEach((c) => { c.style.transitionProperty = 'none'; c.style.transform = 'translateY(0)'; });
  } else {
    if (odoQ && odoQ.has(el)) return;
    odoSet(el); return;
  }
  if (!odoQ) { odoQ = new Set(); Promise.resolve().then(() => { const q = odoQ; odoQ = null; const f = el.querySelector('.os'); if (f) void getComputedStyle(f).opacity; const w = odoWait - performance.now(); if (w > 0) setTimeout(() => q.forEach(odoSet), w); else q.forEach(odoSet); }); }
  odoQ.add(el);
}

// Long names: a name that does not fit its box is set a little smaller, down to a floor, then cut with an ellipsis.
// Only boxes whose text changed are measured, all in one frame (reset, read, then write), so a render never forces
// a layout per row. A podium tag line that still does not fit drops its last tags (data-drop).
const fitQ = new Set(); let fitRaf = 0;
// fitTx, not fit: fit() further down scales the stage, and the later declaration would win.
function fitTx(el, min) { if (!el) return; el.dataset.fit = min; fitQ.add(el); if (!fitRaf) fitRaf = requestAnimationFrame(fitRun); }
function fitRun() {
  fitRaf = 0; const a = [...fitQ]; fitQ.clear();
  // .fm measures at full width (a chase stats line's parts normally shrink to an ellipsis, which would hide the overflow).
  a.forEach((e) => { if (!e.dataset.drop) e.style.fontSize = ''; e.classList.add('fm'); });
  // The width to fit is the content box's right edge: scrollWidth leaves the right padding out.
  const m = a.map((e) => { const cs = getComputedStyle(e); return [e, e.scrollWidth, e.clientWidth - (parseFloat(cs.paddingRight) || 0), e.dataset.drop ? 0 : parseFloat(cs.fontSize)]; });
  a.forEach((e) => e.classList.remove('fm'));
  m.forEach(([e, sw, cw, f]) => {
    if (!cw || sw <= cw + 1) return;
    if (e.dataset.drop) { while (e.children.length > 1 && e.scrollWidth > e.clientWidth + 1) e.lastElementChild.remove(); }
    else {
      // Padding and fixed parts (an avatar, a date) do not shrink with the font, so one ratio undershoots: refine a
      // couple of times. Only runs when the text changed, so the extra layout reads are rare.
      // Width is linear in the font size (w = a + b * f): the first step is the plain ratio, the next solves for it.
      let pf = f, pw = sw, fs = f, w = sw;
      for (let k = 0; k < 3 && w > cw + 1 && fs > +e.dataset.fit; k++) {
        const t = k && pw !== w ? fs + (cw - 1 - w) * (pf - fs) / (pw - w) : fs * cw / w;
        pf = fs; pw = w; fs = Math.max(+e.dataset.fit, Math.floor(t * 2) / 2); e.style.fontSize = fs + 'px';
        e.classList.add('fm'); w = e.scrollWidth; e.classList.remove('fm');
      }
    }
  });
}
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => document.querySelectorAll('#st [data-fit]').forEach((e) => fitTx(e, +e.dataset.fit)));
const SLOT = [{ x: 441, s: 1 }, { x: 31, s: .88 }, { x: 851, s: .88 }], TOP = 158, MED = ['var(--gold)', 'var(--silver)', 'var(--bronze)'];
const HIDE_C = `translate(${SLOT[2].x + 120}px,${TOP + 80}px) scale(.7)`;
function els(p) {
  let e = EL[p.id];
  const key = p.n + '|' + photoUrl(p);
  if (!e) {
    const pod = $('pod'), rows = $('rows');
    pod.insertAdjacentHTML('beforeend', `<div class="pc" data-id="${esc(p.id)}" style="opacity:0"><span class="pc-rk"></span><span class="pc-mv"></span><div class="pc-av"><span class="crown">${I.crown}</span><span class="ring"></span>${av(p)}</div><div class="pc-nm">${esc(p.n)}</div><div class="pc-pts"><b class="odo"></b><span>pts</span></div><div class="pc-st"></div><div class="pc-ft"></div><div class="pc-bd"></div></div>`);
    rows.insertAdjacentHTML('beforeend', `<div class="lr" data-id="${esc(p.id)}" style="opacity:0"><span class="lr-rk"></span><span class="lr-mv"></span>${av(p)}<div class="lr-tx"><div class="lr-nm"><span class="nmt">${esc(p.n)}</span><span class="nbx"></span></div><div class="lr-sub"></div></div><div class="lr-pt"><b class="odo"></b><i class="bar"><i></i></i></div></div>`);
    e = EL[p.id] = { c: pod.lastElementChild, r: rows.lastElementChild, key };
    e.c._new = e.r._new = true;
    fitTx(e.c.querySelector('.pc-nm'), 22);
  } else if (e.key !== key) {
    e.key = key;
    e.c.querySelector('.pc-av .av').outerHTML = av(p); e.c.querySelector('.pc-nm').textContent = p.n; fitTx(e.c.querySelector('.pc-nm'), 22);
    e.r.querySelector('.av').outerHTML = av(p); e.r.querySelector('.nmt').textContent = p.n;
  }
  return e;
}
// New cards start where they belong (no sweep across the screen) and fade in.
function place(el, tf) {
  if (el._new) { el.style.transition = 'none'; el.style.transform = tf; void el.offsetWidth; el.style.transition = ''; el._new = false; }
  // A podium card that moves or resizes holds its raster (will-change) until its numbers have stopped rolling: at 4K
  // the re-raster at the new size otherwise lands mid-roll and the digits stutter. Dropping it afterwards sharpens
  // the card once, on a still screen.
  if (el.classList.contains('pc') && el._tf !== tf) {
    el._tf = tf;
    el.style.willChange = 'transform'; clearTimeout(el._wc);
    el._wc = setTimeout(() => { el.style.willChange = ''; }, Math.max(0, odoWait - performance.now()) + 1900);
  }
  el.style.transform = tf;
}
const mvHtml = (d) => `<span class="mv ${d > 0 ? 'up' : d < 0 ? 'dn' : 'eq'}">${d > 0 ? I.up + d : d < 0 ? I.dn + (-d) : I.eq}</span>`;

// The first approved upsell today (from the latest events).
function firstToday() {
  const t0 = dayStart(dayNo(now()));
  const e = allEvents().find((x) => x.kind === 'up' && x.ts >= t0);
  if (!e || !PP[e.staff_id]) return null;
  const c = clock12(e.ts);
  return { id: e.staff_id, time: c.t, ap: c.ap, job: e.service ? String(e.service).toLowerCase() : '' };
}
function marks(p, k) {
  const v = pts(p, k), o = [], ft = firstToday(), x = p[k] || {};
  if (k === 'w' && v >= 100) o.push(['gd', '100 club', I.crown.replace('<svg ', '<svg style="width:20px;height:15px" ')]);
  if (k === 'w' && x.best > 0 && v > x.best) o.push(['gd', 'Best Week', I.star]);
  if (ft && ft.id === p.id) o.push(['fb', 'First Today', I.flag]);
  if (k === 'w' && x.streak >= 2) o.push(['st', x.streak + '-day streak', I.flame]);
  return o;
}
const pages = (n) => Math.max(1, Math.ceil((n - 3) / 5));
function labels() {
  const M = MI(mode);
  $('cdl').textContent = M.cdl;
  $('sg-m').textContent = MI('m').sub;
}
function render() {
  if (!srv || expired) return;
  labels(); litNow.clear();
  const k = mode, M = MI(k), s = sorted(k), lead = s.length ? pts(s[0], k) : 0, np = pages(s.length);
  if (pg >= np) pg = 0;
  const on = new Set(s.map((p) => p.id));
  Object.keys(EL).forEach((id) => {
    if (on.has(id)) return;
    const e = EL[id]; e.c.style.opacity = 0; e.c.style.zIndex = 1; place(e.c, HIDE_C); e.r.style.opacity = 0; e.r.style.pointerEvents = 'none'; place(e.r, 'translateY(420px)');
  });
  s.forEach((p, i) => {
    const { c, r } = els(p), v = pts(p, k), d = (PREV[k][p.id] != null ? PREV[k][p.id] : i) - i, mk = marks(p, k), rk = rankOf(p, k, s);
    const tie = rk.t ? s.filter((q) => q !== p && pts(q, k) === v).map((q) => first(q.n))[0] : '';
    if (i < 3) {
      const S = SLOT[i], tf = `translate(${S.x}px,${TOP}px) scale(${S.s})`, lit = strk(p) >= 5 && !igniting.has(p.id); c.style.opacity = 1; c.style.zIndex = i === 0 ? 3 : 2; place(c, tf); c.style.setProperty('--tf', c.style.transform);
      c.className = 'pc r' + (i + 1) + (c.classList.contains('hit') ? ' hit' : '') + (lit ? ' lit' : ''); c.style.setProperty('--md', MED[i]);
      if (lit) { fireOn(p.id, tf, i); litNow.add(p.id); }
      c.querySelector('.pc-rk').innerHTML = rk.t ? `<small>T</small>${rk.r}` : rk.r; c.querySelector('.pc-mv').innerHTML = mvHtml(d);
      odo(c.querySelector('.odo'), v);
      c.querySelector('.pc-st').innerHTML = `<span>${I.sell}${pl(p[k].up, 'upsell')}</span><span>${I.star}${pl(p[k].s5, 'review')}</span>${p[k].usd ? `<span class="usd">$${p[k].usd.toLocaleString('en-US')} earned</span>` : ''}`;
      // Tags: a tie, then the marks (a lit card's streak first). No "Leads by" or "N to pass" (the owner's call).
      const tg = tie ? [`<span class="tag ch">Tied with ${esc(tie)}</span>`] : [];
      (lit ? [...mk.filter((m) => m[0] === 'st'), ...mk.filter((m) => m[0] !== 'st')] : mk).slice(0, tie ? 1 : 2).forEach((m) => tg.push(`<span class="tag ${m[0]}">${m[2]}${m[1]}</span>`));
      const ft = c.querySelector('.pc-ft'); ft.dataset.drop = 1; if (setHtml(ft, tg.join(''))) fitTx(ft, 0);
      setHtml(c.querySelector('.pc-bd'), badgesOf(p.id).slice(0, 5).map((b) => bdOne(b, bdPop === p.id + '|' + b ? 'bdp' : '')).join(''));
      r.style.opacity = 0; r.style.pointerEvents = 'none'; place(r, 'translateY(-40px)');
    } else {
      const page = Math.floor((i - 3) / 5), slot = (i - 3) % 5, vis = page === pg;
      c.style.opacity = 0; c.style.zIndex = 1; place(c, HIDE_C);
      r.style.opacity = vis ? 1 : 0; place(r, `translateY(${slot * 82 + (vis ? 0 : page < pg ? -24 : 24)}px)`);
      const rkEl = r.querySelector('.lr-rk'); rkEl.textContent = rk.t ? 'T-' + rk.r : rk.r; rkEl.classList.toggle('t', rk.t); r.querySelector('.lr-mv').innerHTML = mvHtml(d);
      odo(r.querySelector('.odo'), v); r.querySelector('.bar i').style.transform = `scaleX(${lead ? v / lead : 0})`;
      const sub = []; if (tie) sub.push(`<span class="s">Tied with ${esc(tie)}</span>`);
      const bds = badgesOf(p.id);
      const nbOk = !setHtml(r.querySelector('.nbx'), mk.slice(0, bds.length ? 1 : 2).map((m) => `<span class="nb ${m[0]}" title="${esc(m[1])}">${m[2]}${m[0] === 'st' ? p.w.streak : ''}</span>`).join('')
        + (bds.length ? `<span class="lbd">${bds.slice(0, 3).map((b) => bdOne(b, bdPop === p.id + '|' + b ? 'bdp' : '')).join('')}</span>` : ''));
      if (!nbOk || r._fn !== p.n) { r._fn = p.n; fitTx(r.querySelector('.nmt'), 18); }
      if (!sub.length) sub.push(`<span class="q">${pl(p[k].up, 'upsell')}, ${pl(p[k].s5, 'review')}</span>`);
      if (p[k].usd) sub.push(`<span class="usd">$${p[k].usd.toLocaleString('en-US')}</span>`);
      const sb = r.querySelector('.lr-sub'); if (setHtml(sb, sub.join(''))) fitTx(sb, 15);
    }
  });
  emptyNote($('pod'), s.length ? '' : 'The first approved upsell takes the lead.');
  emptyNote($('rows'), s.length > 3 ? '' : 'Ranks 4 and down show here.');
  const a = 4 + pg * 5, b = Math.min(Math.max(s.length, 8), a + 4); $('chs').textContent = `Ranks ${a} to ${b} ${M.cs}`;
  $('pgd').innerHTML = np > 1 ? Array.from({ length: np }, (_, j) => `<i class="${j === pg ? 'on' : ''}"></i>`).join('') : '';
  Object.keys(FIRE).forEach((id) => { if (!litNow.has(id)) fireOff(id); });
  lower();
}
function emptyNote(box, t) {
  let e = box.querySelector(':scope > .empty');
  if (!t) { if (e) e.remove(); return; }
  if (!e) { e = document.createElement('div'); e.className = 'empty'; box.appendChild(e); }
  e.textContent = t;
}
// The chase pages through ranks 4 to 8, then 9 to 12, every 8 seconds; never while a moment is showing, and never
// mid-moment on a row (cheers, points landing), which would page the row being celebrated off the screen.
setInterval(() => { if (!srv || expired || quiet() || running || flying) return; const np = pages(sorted(mode).length); if (np < 2) return; pg = (pg + 1) % np; render(); }, 8000);

const LC = ['#E3B65B', '#3BA3E6', '#4FE3C4', '#8FC6EC', '#8293A8'];
function chart(anim) {
  const k = mode, M = MI(k), s = sorted(k).slice(0, 5), H = 226, x0 = 52, x1 = 960, y0 = 12, y1 = 186;
  const cum = (p) => { const d = p[k].days.slice(0, M.today + 1); while (d.length < M.today + 1) d.push(d.length ? d[d.length - 1] : 0); return d; };
  const tr = M.trail, hasPace = tr[M.len - 1] > 0;
  const max = Math.max(20, Math.ceil(Math.max(hasPace ? tr[M.len - 1] : 0, ...s.map((p) => pts(p, k)), 1) * 1.08 / 20) * 20);
  const X = (d) => x0 + (x1 - x0) * d / (M.len - 1), Y = (v) => y1 - (y1 - y0) * v / max;
  let g = ''; for (let j = 0; j <= 2; j++) { const v = max * j / 2, y = Y(v); g += `<line class="gl" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/><text class="ax" x="${x0 - 12}" y="${y + 6}" text-anchor="end">${Math.round(v)}</text>`; }
  Object.entries(M.xl).forEach(([d, l]) => { g += `<text class="ax" x="${X(+d)}" y="${H - 6}" text-anchor="middle">${l}</text>`; });
  const tx = X(M.today);
  g += `<rect x="${tx}" y="${y0}" width="${x1 - tx}" height="${y1 - y0}" fill="rgba(255,255,255,.015)"/><line x1="${tx}" x2="${tx}" y1="${y0 - 8}" y2="${y1}" stroke="rgba(255,255,255,.25)" stroke-dasharray="3 5"/>`;
  // last period's best, as a pace line
  if (hasPace) {
    g += `<path class="ln" d="M${tr.map((v, d) => `${X(d)},${Y(v)}`).join(' L')}" stroke="#E3B65B" stroke-opacity=".5" stroke-width="2.5" stroke-dasharray="2 8"/>`;
    g += `<circle cx="${x1}" cy="${Y(tr[M.len - 1])}" r="5" fill="none" stroke="#E3B65B" stroke-opacity=".7" stroke-width="2"/><text class="ax" x="${x1 + 12}" y="${Y(tr[M.len - 1]) + 6}" style="fill:#C9A862">${esc(M.tl)} ${tr[M.len - 1]}</text>`;
  }
  if (s.length) {
    const lc = cum(s[0]);
    g += `<defs><linearGradient id="ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E3B65B" stop-opacity=".22"/><stop offset="1" stop-color="#E3B65B" stop-opacity="0"/></linearGradient></defs>`;
    g += `<path d="M${X(0)},${y1} ${lc.map((v, d) => `L${X(d)},${Y(v)}`).join(' ')} L${tx},${y1}Z" fill="url(#ar)"/>`;
  }
  const labs = [];
  s.slice().reverse().forEach((p) => {
    const i = s.indexOf(p), c = cum(p), col = LC[i], dd = 'M' + c.map((v, d) => `${X(d)},${Y(v)}`).join(' L') + (c.length === 1 ? ` L${X(0) + .01},${Y(c[0])}` : '');
    if (i === 0) g += `<path class="ln" d="${dd}" stroke="${col}" stroke-opacity=".18" stroke-width="12"/>`;
    g += `<path class="ln${anim ? ' draw' : ''}" d="${dd}" stroke="${col}" stroke-width="${i === 0 ? 4.5 : 3}" ${anim ? 'style="--L:1400;stroke-dasharray:1400"' : ''}/>`;
    g += `<circle cx="${tx}" cy="${Y(c[M.today])}" r="${i === 0 ? 8 : 6}" fill="${col}" stroke="#0B121D" stroke-width="3"/>`;
    labs.push({ y: Y(c[M.today]), t: first(p.n) + ' ' + pts(p, k), col });
  });
  labs.sort((a, b) => a.y - b.y); for (let j = 1; j < labs.length; j++) if (labs[j].y - labs[j - 1].y < 26) labs[j].y = labs[j - 1].y + 26;
  const shift = labs.length && labs[labs.length - 1].y > y1 + 4 ? labs[labs.length - 1].y - (y1 + 4) : 0;
  labs.forEach((l) => { g += `<text class="lbl" x="${tx + 18}" y="${l.y - shift + 6}" fill="${l.col}">${esc(l.t)}</text>`; });
  $('ch').innerHTML = g;
  const ld = s[0];
  if (ld && hasPace) { const dv = pts(ld, k) - tr[M.today]; $('rcsub').textContent = `${M.rcs}. ${first(ld.n)} is ${pl(Math.abs(dv), 'point')} ${dv >= 0 ? 'ahead of' : 'behind'} ${M.pc}`; }
  else $('rcsub').textContent = M.rcs;
}

// ---------- spotlight: rotates every 9 seconds through the slides that have something to say ----------
function races(n) { const s = sorted(mode), o = []; for (let i = 1; i < Math.min(s.length, 8); i++) o.push({ j: i, a: s[i - 1], b: s[i], gap: pts(s[i - 1], mode) - pts(s[i], mode) }); return o.sort((x, y) => x.gap - y.gap || x.j - y.j).slice(0, n); }
const slideAv = (p) => `<div class="sav"><span class="ring"></span>${av(p)}</div>`;
const SL = [
  () => { // Tech of the Month: only when the board carries last month's winner (month.champion_last)
    const c = srv.month.champion_last, p = who(c); if (!p) return null;
    return { gold: 1, t: 'Tech of the Month', s: srv.month.label_last || 'Last month', h: `${slideAv(p)}<div><div class="nm">${esc(p.n)}</div><div class="big g"><b>${+c.total || 0}</b><span>points</span></div></div>` };
  },
  () => { const p = list(mode).filter((x) => x[mode].streak >= 2).sort((a, b) => b[mode].streak - a[mode].streak)[0]; if (!p) return null;
    return { t: 'Hot Streak', s: 'Most days in a row with an approved upsell', h: `${slideAv(p)}<div><div class="nm">${esc(p.n)}</div><div class="big w"><b>${p[mode].streak}</b><span>days in a row</span></div></div>` }; },
  () => { // places gained since the start of today
    const k = mode, ti = todayIdx(k); if (ti < 1) return null;
    const s = sorted(k), y = list(k).sort((a, b) => (b[k].days[ti - 1] || 0) - (a[k].days[ti - 1] || 0) || a.n.localeCompare(b.n));
    const best = s.map((p) => ({ p, c: y.indexOf(p) - s.indexOf(p) })).sort((a, b) => b.c - a.c)[0]; if (!best || best.c < 1) return null;
    return { t: 'Biggest Climber', s: 'Places gained today', h: `${slideAv(best.p)}<div><div class="nm">${esc(best.p.n)}</div><div class="big u"><b>+${best.c}</b><span>${best.c === 1 ? 'place' : 'places'}, now ${ord(s.indexOf(best.p) + 1)}</span></div></div>` };
  },
  () => { const r = races(1)[0]; if (!r) return null;
    return { t: 'Closest Race', s: `For ${ord(r.j)} ${MI(mode).cs}`, h: `<div class="duo2">${av(r.b)}${av(r.a)}</div><div><div class="nm">${esc(first(r.b.n))} is ${r.gap === 0 ? 'level with' : pl(r.gap, 'point') + ' behind'} ${esc(first(r.a.n))}</div><div class="tx">One upsell would change it.</div></div>` }; },
  () => { const p = list('w').sort((a, b) => b.w.s5 - a.w.s5)[0]; if (!p || p.w.s5 < 1) return null;
    return { t: 'Most Five-Star Reviews', s: 'This week, 5 points each', h: `${slideAv(p)}<div><div class="nm">${esc(p.n)}</div><div class="big g"><b>${p.w.s5}</b><span>five-star reviews</span></div></div>` }; },
  () => { const f = firstToday(); if (!f) return null; const p = PP[f.id];
    return { t: 'First on the Board Today', s: 'First approved upsell this morning', h: `${slideAv(p)}<div><div class="nm">${esc(p.n)}</div><div class="big b"><b>${esc(f.time)}</b><span>${f.ap}${f.job ? ', ' + esc(f.job) : ''}</span></div></div>` }; },
  // ---- from Hero HQ (hub_tv_board.hq): always has something, so the card keeps moving on a quiet day ----
  () => ({ t: 'How to Earn Points', s: 'Upsells also earn +1 for every $100', h: `<div class="earn">${CHIPS.map((c, i) => `<div><b>+${c[0]}</b><span>${esc(EARN[i] || c[1])}</span></div>`).join('')}</div>` }),
  () => { const a = hq().announcement; if (!a || !a.title) return null;
    return { t: 'Announcement', s: [a.author ? 'From ' + a.author : '', a.ts > 1e11 ? monthDay(+a.ts) : ''].filter(Boolean).join(', ') || 'Latest from Hero HQ',
      h: `<div class="ann"><span class="ai">${MEGA}</span><div><div class="nm">${esc(a.title)}</div>${a.body ? `<div class="tx">${esc(a.body)}</div>` : ''}</div></div>` }; },
  ...[0, 1, 2].map((i) => () => { const x = (hq().shouts || [])[i]; if (!x || !x.to) return null;
    const p = who({ staff_id: x.to_id || 'shout-' + x.to, name: x.to });
    return { t: 'Shout-Out', s: x.from ? 'From ' + x.from : 'From the team', h: `${slideAv(p).replace('sav', 'sav sm')}<div class="sho"><div class="nm">${esc(x.to)}</div><div class="tx">\u201c${esc(x.reason)}\u201d</div></div>` }; }),
  () => { const u = (hq().upcoming || []).filter((e) => e && e.title && /^\d{4}-\d{2}-\d{2}$/.test(e.date)); if (!u.length) return null;
    return { t: 'Coming Up', s: 'The next seven days', h: `<div class="up${u.length === 1 ? ' one' : ''}">${u.map((e) => `<div><b>${esc(dayLabel(e.date))}</b><span>${esc(e.title)}</span></div>`).join('')}</div>` }; }
];
const EARN = ['Approved Upsell', 'Five-Star Review', 'Asked for by Name', 'No Touch-Ups', 'Photo or Video', 'Compliment'];
const MEGA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 10.5v3a1 1 0 0 0 1 1H7l6 4.5V5L7 9.5H4.5a1 1 0 0 0-1 1Z"/><path d="M16.5 9a4 4 0 0 1 0 6"/><path d="M19 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
const hq = () => (srv && srv.hq && typeof srv.hq === 'object' ? srv.hq : {});
function dayLabel(iso) {   // "Today", "Tomorrow", else "Wed, Dec 9" (calendar dates are ET days)
  const [y, m, d] = iso.split('-').map(Number), dn = Math.round(Date.UTC(y, m - 1, d) / 864e5), t = dayNo(srv.now);
  if (dn === t) return 'Today'; if (dn === t + 1) return 'Tomorrow';
  return DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()].slice(0, 3) + ', ' + MONTHS[m - 1].slice(0, 3) + ' ' + d;
}
let si = -1;
function spot() {
  if (!srv || expired) return;
  const ok = SL.map((f) => { try { return f(); } catch (e) { return null; } }).filter(Boolean);
  if (!ok.length) ok.push({ t: 'Spotlight', s: 'Fills in as the day goes', h: '<div><div class="nm">The first approved upsell takes the spotlight</div><div class="tx">Streaks, close races and five-star reviews show here.</div></div>' });
  // Every slide not already leaving goes, including one added a moment ago that has not got its "on" yet (two calls
  // within two frames, as a mode switch next to the 9-second tick on a slow 4K TV, used to leave two slides stacked).
  si = (si + 1) % ok.length; const d = ok[si], box = $('slides');
  box.querySelectorAll('.sl:not(.out)').forEach((old) => { old.classList.remove('on'); old.classList.add('out'); setTimeout(() => old.remove(), 650); });
  $('spl').classList.toggle('gold', !!d.gold); $('slt').firstChild.textContent = d.t; $('sls').textContent = d.s;
  const el = document.createElement('div'); el.className = 'sl'; el.innerHTML = d.h; box.appendChild(el); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  $('dots').innerHTML = ok.length > 1 ? ok.map((_, j) => `<i class="${j === si ? 'on' : ''}"></i>`).join('') : '';
}

// ---------- ticker ----------
const tick = [];
const tItem = (t) => t.ms ? `<span class="ti"><span class="ic m">${t.icon}</span><b>${esc(t.n)}</b><span>${esc(t.ms)}</span></span>`
  : ((K) => `<span class="ti"><span class="ic ${K.c}">${I[K.ic]}</span><b>${esc(t.n)}</b><span>${t.kind === 'up' && t.job ? esc(t.job) + ' approved' : esc(K.t)}</span><em>+${+t.plus || 0}</em></span>`)(KIND[t.kind] || KIND.up);
function ticker() {
  const l = tick.slice(-8).reverse();
  const it = l.length ? l.map(tItem).join('') : `<span class="ti"><span class="ic">${I.sell}</span><span>The first approved upsell of the week shows here</span></span>`;
  $('mq').innerHTML = it + it; $('mq').style.setProperty('--dur', (Math.max(l.length, 2) * 8) + 's');
}
function seedTicker() {
  tick.length = 0;
  allEvents().slice(-8).forEach((e) => { const p = PP[e.staff_id]; if (p) tick.push({ n: p.n, kind: e.kind, job: e.service, plus: e.points }); });
  const f = firstToday(); if (f) tick.push({ n: PP[f.id].n, ms: 'is first on the board today', icon: I.flag });
  const st = list('w').sort((a, b) => b.w.streak - a.w.streak)[0]; if (st && st.w.streak >= 3) tick.push({ n: st.n, ms: `hits a ${st.w.streak}-day streak`, icon: I.flame });
  ticker();
}

// ---------- countdown and the 1-second clock ----------
function clock() {
  if (!srv || expired) return;
  cdTick(MI(mode).secs);
  if (nightOn) { const tm = $('nb').querySelector('.tm'), c = clock12(now()); if (tm) tm.innerHTML = `${c.t}<small>${c.ap}</small>`; }
}
setInterval(() => { clock(); conn(); }, 1000);

function setMode(k, instant) {
  if (!srv || (k === mode && !instant)) return;
  const go = () => {
    mode = k; pg = 0;
    ['w', 'm'].forEach((x) => { const el = $('sg-' + x); el.classList.toggle('on', x === k); el.setAttribute('aria-selected', x === k); }); $('seg').classList.toggle('m', k === 'm');
    document.querySelectorAll('.pc .odo,.lr .odo').forEach((e) => { e._zero = true; });
    if (!instant) odoWait = performance.now() + 500;
    Object.keys(CD).forEach((u) => { delete CD[u]; });
    render(); if (low === 'race') chart(true); clock(); spot();
  };
  // The new board is built while faded out; the fade back in starts on a later frame, after that work is painted,
  // so a slow TV does not drop the first frames of it.
  if (instant) go(); else { $('main').classList.add('fade'); setTimeout(() => { go(); requestAnimationFrame(() => requestAnimationFrame(() => $('main').classList.remove('fade'))); }, 450); }
}

// ---------- moments ----------
// The moment gate: points wait while any pop-up or full screen is up; pop-ups never overlap.
const quiet = () => busy || nightOn || freshOn || guideOn || $('ovt').classList.contains('on') || !!document.querySelector('#st .ov.on');
const cmdGate = () => !busy && !flying && !guideOn && !$('ovt').classList.contains('on');
function show(id, ms) {
  document.querySelectorAll('.fly').forEach((e) => e.classList.add('gone'));
  const o = $(id); o.classList.remove('on'); void o.offsetWidth; o.classList.add('on');
  if (ms) { busy = true; clearTimeout(o._t); o._t = setTimeout(() => { o.classList.remove('on'); busy = false; }, ms); }
}
function burst(o, gold) {
  const b = o.querySelector('.burst'); b.innerHTML = ''; const cols = gold ? ['#E3B65B', '#F1D08E', '#fff'] : ['#3BA3E6', '#4FE3C4', '#fff', '#E3B65B'];
  for (let i = 0; i < 54; i++) { const e = document.createElement('i'); e.className = 'sp'; e.style.cssText = `--a:${Math.round(rnd() * 360)}deg;--r:${420 + Math.round(rnd() * 520)}px;--d:${(rnd() * .5).toFixed(2)}s;--c:${cols[i % cols.length]};width:${60 + Math.round(rnd() * 90)}px`; b.appendChild(e); }
}
const JOB = { star5: 'A customer gave a five-star review', compliment: 'A customer called the office to say thanks', photo: 'Before-and-after shots picked for our socials' };
function winMoment(p, e, from, to, pb) {
  const w = $('win'); w.classList.toggle('gold', !!pb);
  const k = pb ? 'New personal best' : (KIND[e.kind] || KIND.up).l;
  const j = pb ? `${pts(p, 'w')} points this week, past ${first(p.n)}'s best of ${p.w.best}`
    : e.kind === 'up' ? (e.service ? cap(e.service) : 'Approved in Hero HQ') : e.kind === 'asked' ? 'A customer asked for ' + first(p.n) + ' by name' : JOB[e.kind] || '';
  const mv = to >= 0 && from >= 0 && to < from ? `${I.up}Moves up to ${ord(to + 1)}` : to >= 0 ? `Holds ${ord(to + 1)} place` : '';
  $('wi').innerHTML = `<div class="wav"><span class="ring"></span>${av(p)}</div><div class="k">${k}</div><div class="n">${esc(p.n)}</div><div class="j">${esc(j)}</div><div class="pl"><b>+${+e.points || 0}</b><span>points</span></div>${mv ? `<div class="mv2">${mv}</div>` : ''}`;
  burst(w, pb); markBig(); show('win', 5200);
}
function shout(sh) {
  const p = who(sh);
  $('win').classList.remove('gold');
  $('wi').innerHTML = `${p ? `<div class="wav"><span class="ring"></span>${av(p)}</div>` : ''}<div class="k">Shout-Out from the Managers</div>${p ? `<div class="n">${esc(p.n)}</div>` : ''}<div class="j" style="max-width:1100px">${esc(sh.text)}</div><div class="mv2" style="margin-top:40px">${I.mega.replace('<svg ', '<svg style="color:#8FCBF2" ')}Sent from Hero HQ by a manager</div>`;
  burst($('win'), false); markBig(); show('win', 6500);
}
function overtake(p, q, place) {
  document.querySelectorAll('.fly').forEach((e) => e.classList.add('gone'));
  const o = $('ovt'), gap = pts(p, mode) - pts(q, mode);
  const card = (x, c, r) => `<div class="pp ${c}">${av(x)}<span class="rk">${r}</span><div class="nm">${esc(x.n)}</div><div class="ps">${pts(x, mode)} pts</div></div>`;
  $('ovt-k').innerHTML = `<span class="kk">${I.pass}Overtake</span><div class="hh">${card(p, 'a', place)}<div class="mid"><i>${I.pass}</i></div>${card(q, 'b', place + 1)}</div><h3>${esc(first(p.n))} passes ${esc(first(q.n))}</h3><p>Now <b>${ord(place)}</b> ${MI(mode).cs}${gap > 0 ? `, ${pl(gap, 'point')} clear` : ''}</p>`;
  o.querySelectorAll('.pp .nm').forEach((e) => fitTx(e, 18));
  o.classList.remove('on', 'go'); void o.offsetWidth; o.classList.add('on'); markBig();
  clearTimeout(o._g); o._g = setTimeout(() => o.classList.add('go'), 550);
  clearTimeout(o._t); o._t = setTimeout(() => o.classList.remove('on'), 5600);
}
// The last work day (yesterday, or Saturday on a Monday): its points per person, and counts from the latest events.
function lastDay() {
  const today = dayNo(now()); let dn = today - 1; if (new Date(dn * 864e5).getUTCDay() === 0) dn--;
  const t0 = dayStart(dn), t1 = dayStart(dn + 1);
  const src = ['m', 'w'].find((k) => dn >= dayNo(per(k).start) && dn < today);
  const dayPts = (p) => { if (!src || !p[src]) return 0; const i = dn - dayNo(per(src).start), d = p[src].days; return (d[i] || 0) - (i > 0 ? d[i - 1] || 0 : 0); };
  const all = allEvents(), ev = all.filter((e) => e.ts >= t0 && e.ts < t1), cut = all.length >= 20 && all[0].ts >= t0;
  const ups = ev.filter((e) => e.kind === 'up'), rev = ev.filter((e) => e.kind === 'star5');
  const ppl = Object.values(PP).map((p) => ({ p, v: dayPts(p) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const label = dn === today - 1 ? 'Yesterday' : DAYS[new Date(dn * 864e5).getUTCDay()];
  return { dn, t0, label, ups, rev, cut, top: ppl[0] || null };
}
function recapHtml() {
  const L = lastDay(), s = sorted('w'), top = L.top, when = L.label === 'Yesterday' ? 'yesterday' : 'on ' + L.label;
  const n = (a) => a.length + (L.cut ? '+' : '');
  const date = (L.label === 'Yesterday' ? 'Yesterday, ' + DAYS[new Date(L.dn * 864e5).getUTCDay()] + ' ' : L.label + ', ') + monthDay(L.t0);
  const tu = top ? L.ups.filter((e) => e.staff_id === top.p.id).length : 0;
  const foot = s.length > 1 ? (pts(s[0], 'w') > pts(s[1], 'w') ? `Today: <b>${esc(first(s[0].n))}</b> is on top. The week resets Monday.` : `Today: <b>${esc(first(s[0].n))}</b> and <b>${esc(first(s[1].n))}</b> are level at the top. The week resets Monday.`)
    : s.length ? `Today: <b>${esc(first(s[0].n))}</b> leads. The week resets Monday.` : 'Today: the first approved upsell takes the lead.';
  return `<div class="d">${esc(date)}</div><h2>Good work ${when}, crew</h2>
   <div class="cols"><div class="col"><small>Top Seller</small>${top ? `<div class="who"><div class="wv"><span class="ring"></span>${av(top.p)}</div><div><b>${esc(top.p.n)}</b><div class="sub">${tu ? pl(tu, 'upsell') + ' approved, ' : ''}${pl(top.v, 'point')}</div></div></div>` : '<div class="sub" style="margin-top:20px">Nobody on the board</div>'}</div>
   <div class="col"><small>Upsells Approved</small><div class="big">${n(L.ups)}</div><div class="sub">${pl(L.ups.reduce((a, e) => a + (+e.points || 0), 0), 'point')} for the crew</div></div>
   <div class="col"><small>New Five-Star Reviews</small><div class="big">${n(L.rev)}</div><div class="sub">${pl(L.rev.length * 5, 'point')} for the crew</div></div></div>
   <div class="foot">${foot}</div>`;
}
function nightHtml() {
  const n = now(), c = clock12(n), p = et(n), s = sorted('w'), k = 'w', ti = todayIdx(k), t0 = dayStart(dayNo(n));
  const weekend = p.wd === 0 || (p.wd === 6 && p.h >= 18), early = p.h < 7 && !weekend;
  const h = weekend ? 'See you Monday, crew' : early ? 'See you at 7, crew' : 'See you tomorrow, crew';
  const ev = allEvents().filter((e) => e.ts >= t0), up = ev.filter((e) => e.kind === 'up').length, rv = ev.filter((e) => e.kind === 'star5').length;
  const earned = list(k).reduce((a, q) => a + ((q[k].days[ti] || 0) - (ti > 0 ? q[k].days[ti - 1] || 0 : 0)), 0);
  const wake = weekend ? 'The board wakes up Monday at 7 AM.' : 'The board wakes up at 7 AM.';
  return `<div class="tm">${c.t}<small>${c.ap}</small></div><h3>${h}</h3><div class="sm"><div><b>${up}</b>${up === 1 ? 'upsell' : 'upsells'} approved today</div><div><b>${rv}</b>five-star ${rv === 1 ? 'review' : 'reviews'}</div><div><b>${Math.max(0, earned)}</b>points earned</div></div><div class="wk">${s[0] ? `<b>${esc(s[0].n)}</b> leads the week with ${pl(pts(s[0], 'w'), 'point')}. ` : ''}${wake}</div>`;
}
function freshHtml() {
  const n = now(), p = et(n), ppl = sorted('m').slice(0, 10), clean = (srv.week.clean_last || []).map(who).filter(Boolean);
  const bonusMonth = MONTHS[et(srv.week.start - 12 * 3600e3).m - 1];
  return `<div class="d">${DAYS[p.wd]}, ${MONTHS[p.m - 1]} ${p.d}</div><h2>New week. The board is open.</h2><div class="s">Everyone starts at 0. The first approved upsell takes the lead.</div>`
    + (ppl.length ? `<div class="row">${ppl.map((q) => `<div>${av(q)}<b>0</b></div>`).join('')}</div>` : '')
    + (clean.length ? `<div class="nt"><span class="ic">${I.shld}</span><span>No touch-ups last week, 5 points each, added to ${bonusMonth}:</span><span class="who">${clean.slice(0, 6).map((q) => av(q)).join('')}</span><b>${esc(andList(clean.map((q) => first(q.n))))}</b></div>` : '');
}
function setNight(on) {
  if (on) {
    $('nb').innerHTML = nightHtml();
    if (!nightOn) { nightOn = true; for (let i = Q.length - 1; i >= 0; i--) if (BOARD.has(Q[i].t)) release(Q.splice(i, 1)[0]); show('night', 0); }
  } else if (nightOn) { nightOn = false; $('night').classList.remove('on'); }
}
function setFresh(on) {
  if (on) {
    $('fr').innerHTML = freshHtml();
    const c = srv.week.champion_last, p = who(c);
    $('frc').style.display = p ? '' : 'none';
    $('frc').innerHTML = p ? `${av(p)}<div><small>Last Week's Champion</small><b>${esc(p.n)}, ${pl(+c.total || 0, 'point')}</b></div>` : '';
    if (!freshOn) { freshOn = true; show('fresh', 0); }
  } else if (freshOn) { freshOn = false; $('fresh').classList.remove('on'); }
}
function cheers(p, n) {
  const k = mode, s = sorted(k), i = s.indexOf(p);
  tick.push({ n: p.n, ms: `got ${pl(n, 'cheer')} from the crew`, icon: I.heart }); ticker();
  if (i < 0) return;
  if (i >= 3) { const page = Math.floor((i - 3) / 5); if (page !== pg) { pg = page; render(); } }
  const el = i < 3 ? EL[p.id].c : EL[p.id].r, row = i >= 3;
  // On a chase row the badge takes the stats line's place under the name for a moment (it used to float 54px up,
  // over the row above), so it covers neither the next row nor this row's points.
  const b = document.createElement('div'); b.className = 'cbadge' + (row ? ' rw' : ''); b.innerHTML = `${I.heart}${pl(n, 'cheer')}${row ? '' : ' from the crew'}`;
  (row ? el.querySelector('.lr-tx') : el).appendChild(b); if (row) el.classList.add('chg');
  setTimeout(() => { b.remove(); if (row && !el.querySelector('.cbadge')) el.classList.remove('chg'); }, 3700);
  for (let j = 0; j < Math.min(n + 4, 14); j++) {
    const h = document.createElement('span'); h.className = 'chr'; h.innerHTML = I.heart;
    h.style.cssText = `left:${60 + rnd() * (row ? 300 : 250)}px;top:${row ? 14 : 330}px;--dx:${Math.round(rnd() * 80 - 40)}px;animation-delay:${(j * .18).toFixed(2)}s`;
    el.appendChild(h); setTimeout(() => h.remove(), 4400);
  }
}
// Morning huddle: yesterday, this week's standings with how points work, then races to watch.
let hT = [];
function huddle(done) {
  hT.forEach(clearTimeout); hT = []; const D = HUDDLE_STEP, o = $('huddle'), s = sorted('w'), L = lastDay();
  busy = true; markBig();
  const rows = s.slice(0, 5).map((p) => `<div class="hrow">${((r) => r.t ? `<span class="r t">T-${r.r}</span>` : `<span class="r">${r.r}</span>`)(rankOf(p, 'w', s))}${av(p)}<span class="n">${esc(p.n)}</span><span class="bar"><i style="width:${pts(s[0], 'w') ? pts(p, 'w') / pts(s[0], 'w') * 100 : 0}%"></i></span><span class="p">${pts(p, 'w')}</span></div>`).join('');
  const rc = races(3);
  const steps = [
    [L.label, `<div class="ri" style="width:auto">${recapHtml()}</div>`],
    ['This Week', `<h2>This Week's Standings</h2><div class="sb">${MI('w').secs > 0 ? 'Resets Monday. ' : ''}Points this week come from:</div><div class="rules">${CHIPS.map((c) => `<span><b>${c[0]}</b> ${esc(c[1])}</span>`).join('')}</div><div style="margin-top:34px">${rows || '<div class="sb">Everyone starts at 0 this week. The first approved upsell takes the lead.</div>'}</div>`],
    ['Races to Watch', `<h2>Races to Watch Today</h2><div class="sb">${rc.length ? 'One upsell changes each of these.' : 'Races start with the first approved upsells.'}</div><div class="races">${rc.map((r) => `<div class="race"><div class="duo2">${av(r.b)}${av(r.a)}</div><b>${esc(first(r.b.n))} vs ${esc(first(r.a.n))}</b><span>For ${ord(r.j)} place</span><div class="g">${r.gap === 0 ? 'Level' : r.gap}<small>${r.gap === 0 ? 'on points' : r.gap === 1 ? 'point apart' : 'points apart'}</small></div></div>`).join('')}</div>`]];
  o.querySelector('.segs').innerHTML = steps.map(() => '<i></i>').join('');
  o.querySelector('#hsl').innerHTML = steps.map((st) => `<div class="hs">${st[1]}</div>`).join('');
  o.style.setProperty('--hd', D / 1000 + 's'); show('huddle', 0); busy = true;
  const go = (i) => {
    const sg = o.querySelectorAll('.segs i'), hs = o.querySelectorAll('.hs');
    sg.forEach((x, j) => { x.className = j < i ? 'done' : j === i ? 'on' : ''; }); hs.forEach((x, j) => x.classList.toggle('on', j === i));
    o.querySelector('.st').textContent = `${i + 1} of ${steps.length}: ${steps[i][0]}`;
    if (i === 0) { const ri = hs[0].querySelector('.ri'); ri.parentElement.classList.add('on'); }
    if (i + 1 < steps.length) hT.push(setTimeout(() => go(i + 1), D));
    else hT.push(setTimeout(() => { o.classList.remove('on'); busy = false; if (done) done(); }, D));
  };
  go(0);
}

// Points fly from the ticker into the card (the mockup's arc). The landing is timed with setTimeout so a slow
// TV box never leaves the board waiting on an animation event.
function fly(plus, target, cb) {
  const st = $('st'), sr = st.getBoundingClientRect(), k = sr.width / 1920, tr = target.getBoundingClientRect();
  const x0 = 300, y0 = 1040, x1 = (tr.left - sr.left + tr.width / 2) / k, y1 = (tr.top - sr.top + Math.min(tr.height / 2, 120)) / k, cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - 260;
  const e = document.createElement('div'); e.className = 'fly'; e.textContent = '+' + plus; st.appendChild(e);
  const kf = []; for (let i = 0; i <= 10; i++) { const t = i / 10, x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1, y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1; kf.push({ transform: `translate(${x}px,${y}px) scale(${(.7 + .5 * Math.sin(t * Math.PI)).toFixed(2)})`, opacity: t < .08 ? t * 12 : t > .92 ? (1 - t) * 10 : 1 }); }
  if (e.animate) e.animate(kf, { duration: 1150, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' });
  flying = true;
  setTimeout(() => { e.remove(); flying = false; cb(); }, 1150);
}

// One new event: update that person, fly the points in, then an overtake card or a big moment when it earns one.
function playEvent(e, done) {
  const p = PP[e.staff_id]; if (!p) return done();
  ['w', 'm'].forEach((k) => sorted(k).forEach((q, i) => { PREV[k][q.id] = i; }));
  const sb = sorted(mode), from = sb.indexOf(p), fromW = sorted('w').indexOf(p), beforeW = pts(p, 'w');
  ['w', 'm'].forEach((k) => {
    const P = per(k); if (e.ts < P.start || e.ts >= P.end) return;
    let x = p[k];
    if (!x) { const o = p.w || p.m || {}; x = p[k] = { total: 0, up: 0, s5: 0, days: [], streak: o.streak || 0, best: o.best || 0, cheers: o.cheers || 0 }; }
    x.total += +e.points || 0; if (e.kind === 'up') x.up++; if (e.kind === 'star5') x.s5++;
    const ti = todayIdx(k), di = Math.min(ti, Math.max(0, dayNo(e.ts) - dayNo(P.start)));
    while (x.days.length <= ti) x.days.push(x.days.length ? x.days[x.days.length - 1] : 0);
    for (let d = di; d < x.days.length; d++) x.days[d] += +e.points || 0;
  });
  const sa = sorted(mode), to = sa.indexOf(p), best = p.w ? p.w.best : 0, afterW = pts(p, 'w');
  const pb = best > 0 && beforeW <= best && afterW > best, club = beforeW < 100 && afterW >= 100;
  tick.push({ n: p.n, kind: e.kind, job: e.service, plus: e.points }); if (club) tick.push({ n: p.n, ms: 'joins the 100 club this week', icon: I.crown }); ticker();
  if (to < 0) return done();                                   // the event isn't in the period on screen
  const at = from < 0 ? to : from;
  if (from < 0) render();                                      // new on the board: put their card in place first
  if (at >= 3) { const page = Math.floor((at - 3) / 5); if (page !== pg) { pg = page; render(); } }
  const tgt = at < 3 ? els(p).c : els(p).r;
  (e.kind === 'star5' && G() ? reviewFly : fly)(+e.points || 0, tgt, () => {
    render();
    const el = to < 3 ? EL[p.id].c : EL[p.id].r; el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 1800);
    evCount++;
    let wait = 900;
    // A demo filler event (e.big unset while the last big moment is recent) moves the board without a card.
    if (!quiet() && (bigReady() || e.big)) {
      if (from >= 0 && to < from && !pb) { setTimeout(() => overtake(p, sb[to], to + 1), 500); wait = 1200; }
      else if (pb || (e.kind !== 'star5' && (e.big || evCount % 3 === 0 || (from >= 0 && from - to >= 2)))) { setTimeout(() => winMoment(p, e, fromW, sorted('w').indexOf(p), pb), 700); wait = 1400; }
    }
    setTimeout(() => idle(done), wait);
  });
}
function idle(done) { if (busy || $('ovt').classList.contains('on')) setTimeout(() => idle(done), 300); else setTimeout(done, 600); }

// The queue: events and cheers wait for the moment gate; huddles and shout-outs wait for any pop-up to finish.
function later() { clearTimeout(pumpT); pumpT = setTimeout(pump, 300); }
function pump() {
  if (running || !Q.length || expired) return;
  const it = Q[0], ok = (BOARD.has(it.t) ? !quiet() : cmdGate()) && (it.t === 'ev' || it.t === 'cheer' || bigReady());
  if (!ok) return later();
  Q.shift(); running = true;
  const done = () => { running = false; if (!Q.length && srv) { load(); render(); } pump(); };
  try {
    if (it.t === 'ev') playEvent(it.e, done);
    else if (it.t === 'cheer') { if (PP[it.id]) cheers(PP[it.id], it.n); setTimeout(done, 2400); }
    else if (it.t === 'huddle') huddle(done);
    else if (it.t === 'shout') { shout(it.s); setTimeout(done, 6600); }
    else if (it.t === 'champ') { if (who(srv.week.champion_last)) runM(mCrown, it, done); else done(); }
    else if (MOM[it.t]) runM(MOM[it.t], it, done);
    else done();
  } catch (err) { flying = false; done(); }
}

// ---------- shop goal, hall of fame, badges, flames, countdown and the moments that go with them ----------
// From the approved mockup (tv-moments). Data per the build contract: goal, records, badges, champions, checks_today.
const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const lite = () => RM || document.documentElement.classList.contains('lite');
const G = () => window.gsap || null;
const D = (s) => (lite() ? 0 : s);                 // a flourish: none in low-power mode
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const play = (tl) => new Promise((r) => { tl.eventCallback('onComplete', r); if (!tl.duration()) r(); });
const fmtN = (n) => Math.round(+n || 0).toLocaleString('en-US');
const HD = '#hd .mark, #hd .vr, #hd .ttl, #hd .seg';
const setHtml = (el, h) => { if (el && el._h !== h) { el._h = h; el.innerHTML = h; return true; } return false; };
// A box's place on the 1920 x 1080 stage, whatever the screen's scale.
function srect(el) { const sr = $('st').getBoundingClientRect(), k = sr.width / 1920 || 1, r = el.getBoundingClientRect(); return { x: (r.left - sr.left) / k, y: (r.top - sr.top) / k, w: r.width / k, h: r.height / k }; }
const SV = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  up: SV('<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>'),
  star: SV('<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>'),
  flame: SV('<path d="M12 3c.8 3.2 4.8 5.2 4.8 10.2a4.8 4.8 0 0 1-9.6 0c0-2.2 1-3.7 2.1-4.8.3 1.5 1 2.5 2.1 2.9-.3-3 .1-5.7.6-8.3z"/>'),
  flag: SV('<path d="M6 21V4M6 4h11l-2.2 4L17 12H6"/>'),
  usd: SV('<path d="M12 3v18M16.3 7.6C15.8 6 14.2 5 12 5c-2.6 0-4.3 1.3-4.3 3.1 0 4.3 8.6 2.4 8.6 6.8 0 1.9-1.7 3.3-4.3 3.3-2.4 0-4.1-1-4.6-2.7"/>'),
  cup: SV('<path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v2M11 3v2"/>'),
  box: SV('<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1.5-3.5-5.5-3.5-5.5-1.2S10 7 12 7c2 0 5.5-.9 5.5-1.2S13.5 3.5 12 7"/>'),
  pizza: SV('<path d="M3.5 7.5C9 3 15 3 20.5 7.5L12 21z"/><circle cx="10" cy="10" r="1.2"/><circle cx="14" cy="13" r="1.2"/><circle cx="12" cy="16.5" r=".9"/>'),
  gift: SV('<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8S10.6 4.2 8.4 4.4C6.5 4.6 7 8 12 8zm0 0s1.4-3.8 3.6-3.6C17.5 4.6 17 8 12 8z"/>'),
  trophy: SV('<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5.5a2.5 2.5 0 0 0 2.6 3.9M16 6h2.5a2.5 2.5 0 0 1-2.6 3.9M12 13v3.5M8.5 20h7M10 16.5h4V20h-4z"/>')
};
const STAR = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2-4.6-4.4 6.3-.9z"/></svg>';
const CROWN = '<svg class="cwn" viewBox="0 0 46 36"><path fill="currentColor" d="M3 30 0 8l12 9L23 0l11 17 12-9-3 22z"/><rect fill="currentColor" x="3" y="31" width="40" height="5" rx="2"/></svg>';
// Badge keys from the contract, in the order they show on a card.
const BD = { first: { ic: 'flag', c: '#3BA3E6', t: 'First on the Board', d: 'First approved upsell of the week' },
  stars: { ic: 'star', c: '#E3B65B', t: 'Five Stars', d: '5 five-star reviews in a week' },
  streak: { ic: 'flame', c: '#F5A35C', t: 'On a Roll', d: '10-day upsell streak' },
  grand: { ic: 'usd', c: '#5EE6A8', t: 'Grand Month', d: '$1,000 earned in a month' },
  ace: { ic: 'up', c: '#4FE3C4', t: 'Upsell Ace', d: '10 approved upsells in a month' } };
// Tints of a badge colour, as custom properties (no color-mix, which an older TV browser may not have).
function tint(hex) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255], a = (x) => `rgba(${c.join(',')},${x})`;
  const mix = (t, f) => 'rgb(' + c.map((v) => Math.round(v + (t - v) * f)).join(',') + ')';
  return { '--bc': hex, '--bcs': a(.18), '--bcr': a(.7), '--bcg': a(.3), '--bcl': mix(255, .4), '--bcd': mix(0, .5) };
}
const tintCss = (hex) => Object.entries(tint(hex)).map(([k, v]) => k + ':' + v).join(';');
const bdOne = (k, cls) => `<i class="bd ${cls || ''}" style="${tintCss(BD[k].c)}" title="${esc(BD[k].t)}">${IC[BD[k].ic]}</i>`;
const bdHold = new Set();   // badges whose moment hasn't played yet: they land on the card when it does
let bdPop = '';             // person|badge to pop in on the next render
function badgesOf(id) {
  const has = new Set(); (srv && Array.isArray(srv.badges) ? srv.badges : []).forEach((b) => { if (b && String(b.staff_id) === id && BD[b.key] && !bdHold.has(String(b.ref))) has.add(b.key); });
  return Object.keys(BD).filter((k) => has.has(k));
}

// Flames behind a card's top edge at a 5-day streak. They rise when the streak lights and then keep flickering, gently,
// for as long as the card stays lit (the approved mockup's per-tongue flicker, css/tv.css .fire .tg).
// Each tongue is its own small layer moved by CSS keyframes on transform only, so the GPU just moves the 12 pictures
// it already has: the blur and gradients are painted once, never per frame. ?lite slows and calms it; reduced motion stops it.
// The flames stand on the card's top edge (their base is the card's top line): the card is see-through glass, so a base
// drawn inside the card used to show through it as a flat bright band across the rank, crown and avatar.
const FIRE = {}, litNow = new Set(), igniting = new Set();
const strk = (p) => (p.w && p.w.streak) || (p.m && p.m.streak) || 0;
// The header sits just above the podium (48px over the leader's card), so a tongue under the title, the week/month
// switch, Live or the countdown is kept short enough that even its tallest flicker (scale 1.16, a little skew) stays
// below that text. The cap is worked out per podium place from where the header text really is, and mirrored, so the
// fire stays symmetrical: on the leader's card the outer tongues are lower and the middle ones keep their full height.
let hdBoxes = null;
function fireCaps(si, T) {
  if (!hdBoxes) hdBoxes = ['#hd .mark', '#hd .ttl b', '#seg', '#live', '#hd .cd'].map((s) => document.querySelector(s)).filter(Boolean).map(srect).filter((r) => r.w > 0);
  const S = SLOT[si] || SLOT[0], s = S.s, X = (xl) => S.x + 205 + (xl - 205) * s;
  const cap = T.map((t) => {
    let m = t.h; const sw = .07 * t.h + 6, x0 = X(t.l - sw), x1 = X(t.l + t.bw + sw);
    hdBoxes.forEach((r) => { if (x1 > r.x && x0 < r.x + r.w) m = Math.min(m, (2 - 480 + (TOP + 480 - (r.y + r.h) - 8) / s) / 1.16); });
    return Math.max(24, m);
  });
  const n = cap.length, out = cap.map((c, k) => Math.min(c, cap[n - 1 - k]));
  for (let pass = 0; pass < 3; pass++) for (let k = 0; k < n; k++) out[k] = Math.min(out[k], (k ? out[k - 1] : 1e9) + 26, (k < n - 1 ? out[k + 1] : 1e9) + 26);
  return out;
}
function fireFor(id, si) {
  let el = FIRE[id];
  if (!el) {
    el = document.createElement('div'); el.className = 'fire';
    el.innerHTML = '<div class="fin"><svg class="fgl" viewBox="0 0 450 120" aria-hidden="true"><ellipse cx="225" cy="60" rx="180" ry="60" fill="url(#fg)"/></svg></div>';
    // each tongue's own shape and timing, picked once per person (only its height cap depends on the podium place)
    el._t = Array.from({ length: 12 }, (_, k) => { const x = 78 + k * 26.5 + (rnd() - .5) * 6, h = 48 + 62 * Math.sin(Math.PI * (k + .5) / 12) + rnd() * 14, w = 34 + rnd() * 14, bw = Math.ceil(w + 8);
      return { x, h, w, bw, l: x - bw / 2 - 20, d: (.75 + rnd() * .65).toFixed(2), dl: (-rnd() * 1.4).toFixed(2), kf: 'f' + (k % 3) }; });
    $('pod').insertBefore(el, $('pod').firstChild);
    FIRE[id] = el;
  }
  si = si == null ? 0 : si;
  if (el._si === si) return el;
  el._si = si;
  const caps = fireCaps(si, el._t), fin = el.firstChild;
  fin.querySelectorAll('.tg').forEach((t) => t.remove());
  let tg = '';
  el._t.forEach((t, k) => {
    const w = t.w, h = Math.min(t.h, caps[k]), wd = h < t.h ? w * (.8 + .2 * h / t.h) : w;
    // a tongue in its own box (x from the 450-wide strip, base at the box bottom); the inner core sits inside the outer
    const bw = t.bw, bh = Math.ceil(h + 6), cx = bw / 2, b = bh;
    const pth = (w, h) => `M${(cx - w / 2).toFixed(1)},${b} C${(cx - w / 2).toFixed(1)},${(b - h * .45).toFixed(1)} ${(cx - w * .12).toFixed(1)},${(b - h * .7).toFixed(1)} ${cx.toFixed(1)},${(b - h).toFixed(1)} C${(cx + w * .16).toFixed(1)},${(b - h * .66).toFixed(1)} ${(cx + w / 2).toFixed(1)},${(b - h * .42).toFixed(1)} ${(cx + w / 2).toFixed(1)},${b} Z`;
    tg += `<span class="tg ${t.kf}" style="left:${t.l.toFixed(1)}px;width:${bw}px;height:${bh}px;animation-duration:${t.d}s;animation-delay:${t.dl}s"><svg viewBox="0 0 ${bw} ${bh}" width="${bw}" height="${bh}" aria-hidden="true"><path class="bl" fill="url(#fo)" d="${pth(wd, h)}"/><path fill="url(#fi)" d="${pth(wd * .55, h * .62)}"/></svg></span>`;
  });
  fin.insertAdjacentHTML('beforeend', tg);
  return el;
}
function fireOn(id, tf, si) {
  const f = fireFor(id, si);
  // Lighting up (again): start at the card, never slide in from where it last burned.
  if (!f._tf || !f.classList.contains('on')) { f._tf = tf; f.style.transition = 'none'; f.style.transform = tf; void f.offsetWidth; f.style.transition = ''; }
  if (f._tf !== tf) { f._tf = tf; f.style.transform = tf; }
  f.classList.add('on');
}
function fireOff(id) { const f = FIRE[id]; if (f) f.classList.remove('on'); }

// ---------- the lower-left panel: shop goal and hall of fame take turns; the old points race when neither has data ----------
let low = '', gTot = null, gPend = false, gKey = '';
const goalOK = () => !!(srv && srv.goal && typeof srv.goal === 'object' && +srv.goal.target > 0 && Array.isArray(srv.goal.rewards) && srv.goal.rewards.length);
const hallOK = () => !!(srv && ((Array.isArray(srv.champions) && srv.champions.length) || (Array.isArray(srv.records) && srv.records.length)));
function lowList() { const a = []; if (goalOK()) a.push('goal'); if (hallOK()) a.push('hall'); return a.length ? a : ['race']; }
function setLow(n) {
  if (n === low) return;
  low = n; ['goal', 'hall', 'race'].forEach((x) => $(x).classList.toggle('on', x === n));
  if (n === 'race') chart(false);
  if (n === 'goal') drawGoal();
  if (n === 'hall') { drawHall(); const g = G(); if (g && !lite()) g.from('#hall .ct, #hall .rc', { y: 16, opacity: 0, duration: .45, stagger: .05, ease: 'power3.out', delay: .2, clearProps: 'transform,opacity' }); }
}
function lower() {
  const a = lowList(); if (!a.includes(low)) setLow(a[0]);
  if (goalOK()) drawGoal(); if (hallOK()) drawHall(); if (low === 'race') chart(false);
}
// Every 12 seconds, never while a moment is showing.
setInterval(() => { if (!srv || expired || quiet() || running) return; const a = lowList(); if (a.length > 1) setLow(a[(a.indexOf(low) + 1) % a.length]); }, 12000);

function goalRewards() { return srv.goal.rewards.filter((r) => r && +r.at > 0).map((r) => ({ at: +r.at, name: String(r.name || ''), icon: IC[r.icon] ? r.icon : 'gift' })).sort((a, b) => a.at - b.at); }
const gx = (v) => Math.min(1, Math.max(0, v / Math.max(1, +srv.goal.target))) * 1120;
const lc1 = (t) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
// Everything but the rolling number and the bar: labels, pins (lit up to `tot`), the stats row.
function goalStatic(tot) {
  const g = srv.goal, T = Math.max(1, +g.target), rw = goalRewards(), prize = rw.length ? rw[rw.length - 1].name : '', pk = g.period === 'm' ? 'm' : 'w';
  const mon = MONTHS[et(per('m').start).m - 1];
  $('gsub').textContent = `Hit ${fmtN(T)} as a crew ${pk === 'w' ? 'this week' : 'in ' + mon}${prize ? ': ' + lc1(prize) + ' on us' : ''}`;
  $('gof').textContent = `/ ${fmtN(T)} pts`;
  const left = Math.max(0, +g.days_left || 0), togo = T - tot;
  $('gleft').textContent = togo > 0 ? `${fmtN(togo)} to go${left ? ' · ' + pl(left, 'day') + ' left' : ''}` : `Goal hit. ${prize ? cap(prize) + ' is on us' : 'Nice work, crew'}`;
  setHtml($('gms'), rw.map((r, i) => { const x = gx(r.at), on = tot >= r.at, end = i === rw.length - 1;
    return `<div class="ms${on ? ' on' : ''}${end ? ' end' : x < 110 ? ' st' : ''}" data-v="${r.at}" style="left:${(30 + x - (end ? 12 : 0)).toFixed(1)}px"><i class="pin">${IC[r.icon]}</i><p class="lb">${esc(r.name)}<small>${on ? 'Unlocked' : fmtN(r.at) + ' pts'}</small></p></div>`; }).join(''));
  const M = MI(pk), el = Math.max(1, todayIdx(pk) + 1), pace = Math.round(tot / el * M.len), b = g.best && +g.best.total > 0 ? g.best : null;
  setHtml($('gst'), `<span><b>+${fmtN(Math.max(0, +g.today || 0))}</b>pts today</span><span class="${pace >= T ? 'ok' : ''}"><b>${fmtN(pace)}</b>on pace for this ${pk === 'w' ? 'week' : 'month'}</span>`
    + (b ? `<span><b>${fmtN(b.total)}</b>best crew ${pk === 'w' ? 'week' : 'month'}, ${esc(b.label || '')}</span>` : ''));
}
function goalNum(v) { $('gnum').textContent = fmtN(v); $('gfill').style.transform = `translateX(${(gx(v) / 11.2 - 100).toFixed(2)}%)`; }
function drawGoal() { if (!goalOK()) return; const t = gTot == null ? Math.max(0, +srv.goal.total || 0) : gTot; goalStatic(t); goalNum(t); }
// The total moved without crossing a prize: roll the number, run the bar's light along once.
function goalRoll(to) {
  const g = G(), from = gTot; gTot = to;
  if (!goalOK()) return;
  if (!g || lite() || low !== 'goal' || from == null || to <= from) { drawGoal(); return; }
  goalStatic(to); const o = { v: from };
  g.to(o, { v: to, duration: 1, ease: 'power2.out', onUpdate: () => goalNum(o.v) });
  g.fromTo('#gshine', { x: 0 }, { x: gx(to) + 200, duration: 1.1, ease: 'power2.out' });
}

function drawHall() {
  if (!hallOK()) return;
  const lw = (() => { const p = et(dayStart(dayNo(srv.week.start) - 7) + 12 * 3600e3); return MONTHS[p.m - 1].slice(0, 3) + ' ' + p.d; })();
  const ctNew = setHtml($('cts'), (srv.champions || []).slice(0, 5).map((c, k) => { const p = who(c); if (!p) return '';
    const w = words(p.n), nm = w.length > 1 ? w[0] + ' ' + w[w.length - 1][0] + '.' : p.n;
    return `<div class="ct${k === 0 ? ' last' : ''}"><span class="cw">${k === 0 && c.label === lw ? 'Last Week' : 'Week of ' + esc(c.label || '')}</span>${av(p)}<b class="cn">${esc(nm)}</b><span class="cpt">${fmtN(c.total)}<small> pts</small></span><i class="glw"></i></div>`; }).join(''));
  if (ctNew) $('cts').querySelectorAll('.cn').forEach((e) => fitTx(e, 14));
  setHtml($('rcs'), (srv.records || []).slice(0, 4).map((r) => r && r.t ? `<div class="rc" data-k="${esc(r.k)}"><i class="hi"></i><div><small>${esc(tcl(r.t))}</small><b>${esc(r.name || '')}</b></div><em>${fmtN(r.v)}${r.unit ? `<small>${esc(r.unit)}</small>` : ''}</em></div>` : '').join(''));
}

// ---------- countdown: split-flap tiles ----------
const CD = {};
let tiles = null;
// The four halves are built once per tile and kept: each change only swaps their numbers and resets the two flaps.
// (Rebuilding them after every flip made the TV re-raster the tile, which showed as a dim flash once a second.)
function cdSet(t, txt, anim) {
  const w = t.querySelector('.w'), old = w.dataset.v || txt, g = G();
  w.dataset.v = txt;
  if (!w.__h) {
    w.innerHTML = '<span class="hf tp"><b></b></span><span class="hf bt"><b></b></span><span class="hf tp fl"><b></b></span><span class="hf bt fl"><b></b></span>';
    const hs = w.querySelectorAll('.hf');
    w.__h = { tp: hs[0].firstChild, bt: hs[1].firstChild, ft: hs[2], fb: hs[3] };
  }
  const h = w.__h;
  if (h.tl) { h.tl.kill(); h.tl = null; }
  if (!anim || !g) {
    h.tp.textContent = h.bt.textContent = h.ft.firstChild.textContent = h.fb.firstChild.textContent = txt;
    if (g) g.set([h.ft, h.fb], { rotationX: 0 }); else { h.ft.style.transform = h.fb.style.transform = ''; }
    return;
  }
  // Under the flaps: the new top, the old bottom. The top flap shows the old number and falls; the bottom flap brings the new one.
  h.tp.textContent = txt; h.bt.textContent = old; h.ft.firstChild.textContent = old; h.fb.firstChild.textContent = txt;
  h.tl = g.timeline({ onComplete: () => { h.bt.textContent = w.dataset.v; h.tl = null; } })
    .fromTo(h.ft, { rotationX: 0 }, { rotationX: -90, duration: .22, ease: 'power2.in' })
    .fromTo(h.fb, { rotationX: 90 }, { rotationX: 0, duration: .26, ease: 'power2.out' });
}
function cdTick(x) {
  if (!tiles) tiles = [...document.querySelectorAll('.cd .tile')];
  const v = { d: Math.min(99, Math.floor(x / 86400)), h: Math.floor(x % 86400 / 3600), m: Math.floor(x % 3600 / 60), s: x % 60 }, flip = !lite() && !document.hidden;
  tiles.forEach((t) => { const u = t.dataset.u, txt = String(v[u]).padStart(2, '0'); if (CD[u] === txt) return; cdSet(t, txt, flip && CD[u] != null); CD[u] = txt; t.classList.toggle('urgent', v.d === 0 && v.h < 6); });
}

// ---------- moment helpers ----------
const BOARD = new Set(['ev', 'cheer', 'rec', 'badge', 'goal', 'check', 'ignite', 'spot']);   // wait for a quiet board
// A queued moment that will never play (the board went to sleep, or GSAP is missing) gives back what it held.
function release(it) {
  if (!it) return;
  if (it.t === 'badge') bdHold.delete(it.ref);
  if (it.t === 'ignite') igniting.delete(it.id);
  if (it.t === 'goal') { gPend = false; gTot = Math.max(gTot || 0, it.to); }
}
// Runs one moment: the board counts as busy while it plays, and a stuck one gives up after 30 seconds.
function runM(fn, it, done) {
  const g = G();
  if (!g) { release(it); done(); return; }
  busy = true; markBig(); let fin = false;
  const end = () => {
    if (fin) return; fin = true; clearTimeout(t);
    release(it); document.documentElement.classList.remove('rec');
    g.set(['#ovbg', '#dim', '#hl'], { opacity: 0 }); g.set(HD, { opacity: 1 }); g.set('.mov', { autoAlpha: 0 });
    busy = false; render(); done();
  };
  const t = setTimeout(end, 30000);
  Promise.resolve().then(() => fn(it)).catch(() => {}).then(end);
}
function ovIn(o) {
  const g = G(), L = lite();
  return g.timeline().to('#ovbg', { opacity: 1, duration: L ? .25 : .45 })
    .fromTo(o, { autoAlpha: 0, scale: L ? 1 : .92, x: 0, y: 0 }, { autoAlpha: 1, scale: 1, duration: L ? .25 : .55, ease: L ? 'none' : 'back.out(1.4)' }, '<.1');
}
const ovOut = (o) => G().timeline().to(o, { autoAlpha: 0, scale: lite() ? 1 : .96, duration: .4, ease: 'power1.in' }).to('#ovbg', { opacity: 0, duration: .5 }, '<.1');
let cheap = false;   // set by a shatter that drops frames: no more extras in it
function confetti(x, y, n) {
  const g = G(); if (!g || lite() || cheap) return;
  const cols = ['#E3B65B', '#F1D08E', '#ffffff', '#3BA3E6', '#5EE6A8'], fx = $('fx');
  for (let k = 0; k < Math.round(n * .7); k++) {
    const d = document.createElement('i'); d.className = 'cf'; d.style.background = cols[k % cols.length]; fx.appendChild(d);
    const a = Math.random() * Math.PI * 2, v = 160 + Math.random() * 420, dx = Math.cos(a) * v, dy = Math.sin(a) * v * .6 - 240;
    g.set(d, { x, y, rotation: Math.random() * 360 });
    g.timeline({ onComplete: () => d.remove() }).to(d, { x: x + dx, y: y + dy, rotation: '+=300', duration: .7, ease: 'power2.out' })
      .to(d, { x: x + dx * 1.25, y: y + dy + 440, rotation: '+=520', opacity: 0, duration: 1.7, ease: 'power1.in' });
  }
}
// "+5 pts" lifts off a card and fades.
function chip(x, y, html) {
  const g = G(), c = document.createElement('div'); c.className = 'chip'; c.innerHTML = html; $('fx').appendChild(c);
  const w = c.offsetWidth;
  g.set(c, { x: x - w / 2, y: y - 40, opacity: 0 });
  g.timeline({ onComplete: () => c.remove() }).to(c, { y: y - 110, opacity: 1, duration: .5, ease: 'back.out(1.4)' }).to(c, { y: y - 170, opacity: 0, duration: .6, delay: .9, ease: 'power1.in' });
}
// Where someone is on the board: their podium card, or their chase row (turning the chase to their page).
function tgtOf(id) {
  const p = PP[id]; if (!p || !EL[id]) return null;
  const i = sorted(mode).indexOf(p); if (i < 0) return null;
  if (i >= 3) { const page = Math.floor((i - 3) / 5); if (page !== pg) { pg = page; render(); } }
  const r = srect(i < 3 ? EL[id].c : EL[id].r);
  return { x: r.x + r.w / 2, y: r.y + Math.min(r.h / 2, 120), card: i < 3 };
}
const splitHl = (t) => [...t].map((ch) => `<span>${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');

// ---------- five-star review: the stars take the stage, then fly into the card. No review text or customer names. ----------
function reviewFly(plus, target, cb) {
  const p = PP[target.dataset.id]; if (!p) { fly(plus, target, cb); return; }
  const g = G(), o = $('rv'), L = lite();
  busy = true; flying = true; markBig();
  o.innerHTML = `<div class="rvk">Five-star review</div><div class="stars">${STAR.repeat(5)}</div><div class="rvw">${av(p)}<div><div class="rvn">${esc(p.n)}</div><div class="rvs">A customer named ${esc(first(p.n))} in a five-star review</div></div></div>`;
  g.set(o, { x: 0, y: 0, scale: L ? 1 : .94, autoAlpha: 0 });
  const tl = g.timeline().to('#ovbg', { opacity: 1, duration: L ? .25 : .5 })
    .to(o, { autoAlpha: 1, scale: 1, duration: L ? .25 : .6, ease: L ? 'none' : 'back.out(1.4)' }, '<.1')
    .from('#rv .stars svg', { scale: 0, rotation: -40, opacity: 0, duration: D(.5), stagger: D(.12), ease: 'back.out(2.2)' }, '<.3')
    .from('#rv .rvw', { y: 24, opacity: 0, duration: D(.45), ease: 'power3.out' }, '>-0.1');
  let fin = false;
  const end = () => { if (fin) return; fin = true; g.set(o, { autoAlpha: 0 }); g.set('#ovbg', { opacity: 0 }); busy = false; flying = false; cb(); };
  const safe = setTimeout(end, 12000);
  play(tl).then(() => wait(2.6)).then(() => {
    const r = srect(target), tx = r.x + r.w / 2, ty = r.y + Math.min(r.h / 2, 120), cx = 960, cy = 230 + o.offsetHeight / 2;
    return play(L ? g.timeline().to(o, { autoAlpha: 0, duration: .3 }).to('#ovbg', { opacity: 0, duration: .3 }, '<')
      : g.timeline().to(o, { x: tx - cx, y: ty - cy, scale: .06, autoAlpha: 0, duration: .8, ease: 'power3.in' }).to('#ovbg', { opacity: 0, duration: .5 }, '<.3'))
      .then(() => chip(tx, ty, `+${plus} pts<em>Five-star review</em>`));
  }).catch(() => {}).then(() => { clearTimeout(safe); end(); });
}

// ---------- badge earned: the medal, then it flies into the card ----------
async function mBadge(it) {
  const b = BD[it.key], p = who({ staff_id: it.id }) || null; if (!b || !p) return;
  const g = G(), o = $('bgo'); Object.entries(tint(b.c)).forEach(([k, v]) => o.style.setProperty(k, v));
  o.innerHTML = `<p class="rk">New Badge</p><div class="med">${IC[b.ic]}</div><h3>${esc(b.t)}</h3><p class="sub">${esc(p.n)} · ${esc(b.d)}</p>`;
  const tl = ovIn(o).from('#bgo .med', { scale: 0, rotation: -120, duration: D(.8), ease: 'back.out(1.8)' }, '<.15')
    .call(() => confetti(960, 400, 40), null, '<.35')
    .from('#bgo h3, #bgo .sub', { y: 20, opacity: 0, duration: D(.45), stagger: D(.1), ease: 'power3.out' }, '<.1');
  await play(tl); await wait(1.8);
  const t = tgtOf(it.id);
  if (t && !lite()) { o.classList.add('fly'); await play(g.timeline().to(o, { x: t.x - 960, y: t.y - 500, scale: .07, duration: .8, ease: 'power3.in' }).to('#ovbg', { opacity: 0, duration: .5 }, '<.3').set(o, { autoAlpha: 0 })); o.classList.remove('fly'); }
  else await play(ovOut(o));
  bdHold.delete(it.ref); bdPop = it.id + '|' + it.key; render(); bdPop = '';
  tick.push({ n: p.n, ms: `earns the ${b.t.toLowerCase()} badge`, icon: IC[b.ic] }); ticker();
  await wait(1);
}

// ---------- the crew passes a prize on the shop goal (pins pop), and hits the goal ("Pizza lunch is on us") ----------
async function mGoal(it) {
  if (!goalOK()) return;
  const g = G(), L = lite();
  if (low !== 'goal') { setLow('goal'); await wait(.9); }
  const from = gTot == null ? it.from : Math.min(gTot, it.to); gTot = it.to;
  goalStatic(from); goalNum(from);
  const o = { v: from };
  g.to(o, { v: it.to, duration: L ? .01 : 1.1, ease: 'power2.out', onUpdate: () => goalNum(o.v) });
  if (!L) g.fromTo('#gshine', { x: 0 }, { x: gx(it.to) + 200, duration: 1.1, ease: 'power2.out' });
  await wait(L ? .3 : .9);
  goalStatic(it.to);
  it.crossed.forEach((r) => {
    const m = $('gms').querySelector(`.ms[data-v="${r.at}"]`);
    if (m) g.fromTo(m.querySelector('.pin'), { scale: L ? 1 : .4 }, { scale: 1, duration: D(.7), ease: 'back.out(3)' });
    confetti(56 + 30 + gx(r.at), 666 + 165, 50);
    tick.push({ n: 'The Crew', ms: `unlocks ${r.name}`, icon: IC[r.icon] });
  });
  ticker();
  await wait(2.2);
  if (!it.hit) return;
  const rw = goalRewards(), last = rw[rw.length - 1], ob = $('bgo'), pk = srv.goal.period === 'm' ? 'm' : 'w';
  Object.entries(tint('#E3B65B')).forEach(([k, v]) => ob.style.setProperty(k, v));
  ob.innerHTML = `<p class="rk">Shop Goal Hit</p><div class="med">${IC[last.icon]}</div><h3>${esc(cap(last.name))} is on us</h3><p class="sub">The crew made ${fmtN(srv.goal.target)} points ${pk === 'w' ? 'this week' : 'in ' + MONTHS[et(per('m').start).m - 1]}. Nice work, everyone.</p>`;
  const tl = ovIn(ob).from('#bgo .med', { scale: 0, rotation: -120, duration: D(.8), ease: 'back.out(1.8)' }, '<.15')
    .call(() => { confetti(700, 420, 70); confetti(1220, 420, 70); }, null, '<.35')
    .from('#bgo h3, #bgo .sub', { y: 20, opacity: 0, duration: D(.45), stagger: D(.1), ease: 'power3.out' }, '<.1');
  await play(tl); await wait(3); await play(ovOut(ob));
}

// ---------- checks handed in today: a gold strip over the QR corner. Names only, never amounts. ----------
async function mCheck(it) {
  const g = G(), ck = $('ck'), n = (srv.checks_today || []).length, news = it.list.slice(-2);
  ck.style.left = $('qr').offsetLeft + 'px';
  ck.innerHTML = `<span class="ckl">Checks<br>handed in</span>${news.map((c) => { const p = who(c) || { id: String(c.staff_id), n: String(c.name || ''), h: hue(c.staff_id) };
    return `<span class="ckc done">${av(p)}${esc(first(p.n))} <em>handed in</em></span>`; }).join('')}<span class="ckt">${n}<small>today</small></span>`;
  it.list.forEach((c) => { const p = who(c); if (p) tick.push({ n: p.n, ms: 'handed in a check', icon: I.chk }); }); ticker();
  await play(g.timeline().fromTo(ck, { autoAlpha: 0, y: lite() ? 0 : 80 }, { autoAlpha: 1, y: 0, duration: lite() ? .25 : .5, ease: 'power3.out' })
    .from('#ck .ckc', { scale: .8, opacity: 0, duration: D(.4), stagger: D(.1), ease: 'back.out(2)' }, '<.25'));
  await wait(5.5);
  await play(g.timeline().to(ck, { autoAlpha: 0, y: lite() ? 0 : 80, duration: .4, ease: 'power2.in' }));
}

// ---------- a streak reaches 5 days: the headline, and the flames rise behind the card ----------
function embers(id, n) {
  const g = G(); if (lite() || !EL[id]) return;
  const r = srect(EL[id].c), fx = $('fx');
  for (let k = 0; k < n; k++) setTimeout(() => {
    const d = document.createElement('div'); d.className = 'emb'; fx.appendChild(d);
    const x = r.x + r.w / 2 + (Math.random() - .5) * r.w * .75, y = r.y - 30 - Math.random() * 40;
    g.set(d, { x, y, scale: .6 + Math.random() * .8 });
    g.to(d, { x: x + (Math.random() - .5) * 160, y: y - 160 - Math.random() * 120, opacity: 0, duration: 1.2 + Math.random() * 1.1, ease: 'power1.out', onComplete: () => d.remove() });
  }, k * 25);
}
async function mIgnite(it) {
  const p = PP[it.id], n = Math.max(5, +it.n || 5); igniting.delete(it.id);
  if (!p) return;
  tick.push({ n: p.n, ms: `hits a ${n}-day streak`, icon: I.flame }); ticker();
  const i = sorted(mode).indexOf(p);
  if (i < 0 || i > 2) { render(); return; }
  const g = G(), L = lite(), f = fireFor(p.id, i), fin = f.querySelector('.fin'), hl = $('hl');
  g.set(fin, { scaleY: 0, opacity: 0 }); render();
  hl.style.color = '#FFB45E'; hl.innerHTML = splitHl(`${first(p.n)} hits a ${n}-day streak`);
  // The headline runs across the top of the podium, where the flames stand: it shows first (other lit cards' flames
  // dimmed under it), then clears, and only then do this card's flames rise, so the words never sit on fire.
  const others = [...document.querySelectorAll('#pod .fire.on')].filter((e) => e !== f);
  const tl = g.timeline().to('#dim', { opacity: .7, duration: .4 }).to(HD, { opacity: 0, duration: .3 }, '<').to(others, { opacity: .08, duration: .3 }, '<').set(hl, { opacity: 1 }, '<')
    .from('#hl span', { y: 34, opacity: 0, duration: L ? .3 : .6, stagger: D(.035), ease: L ? 'none' : 'back.out(1.4)' }, '<.1')
    .to(hl, { opacity: 0, duration: .4 }, '+=1.4').to(others, { opacity: 1, duration: .4 }, '<')
    .to(fin, { scaleY: 1, opacity: 1, duration: L ? .3 : .9, ease: L ? 'none' : 'back.out(1.6)' }, '<.1')
    .call(() => embers(p.id, 36), null, '<.2')
    .to('#dim', { opacity: 0, duration: .6 }, '+=1.4').to(HD, { opacity: 1, duration: .4 }, '<.3');
  await play(tl); hl.style.color = ''; g.set(fin, { clearProps: 'transform,opacity' }); if (others.length) g.set(others, { clearProps: 'opacity' });
}

// ---------- spotlight: every person gets airtime, one every few minutes ----------
const SPOT_EVERY = 5 * 60e3;
let spotI = -1;
async function mSpot(it) {
  const p = PP[it.id]; if (!p || !p.w) return;
  const g = G(), o = $('sp'), s = sorted('w'), x = p.w, bds = badgesOf(p.id);
  o.innerHTML = `<div class="sp-av">${av(p)}</div><div class="sp-r"><div class="sp-k">Spotlight</div><div class="sp-n">${esc(p.n)}</div>
    <div class="sp-s">#${s.indexOf(p) + 1} this week · ${fmtN(x.total)} pts</div>
    <div class="sp-g"><div><b data-v="${x.up}">0</b><small>${x.up === 1 ? 'upsell' : 'upsells'}</small></div><div><b data-v="${x.s5}">0</b><small>5-star ${x.s5 === 1 ? 'review' : 'reviews'}</small></div><div><b class="usd" data-v="${x.usd}" data-usd="1">$0</b><small>earned</small></div><div><b data-v="${x.streak}">0</b><small>day streak</small></div></div>
    ${x.best > 0 ? `<div class="sp-best">${x.total > x.best ? `Best week yet, past ${fmtN(x.best)} pts` : `Best week ever: ${fmtN(x.best)} pts`}</div>` : ''}
    <div class="sp-b">${bds.map((k) => `<span>${bdOne(k)}${esc(BD[k].t)}</span>`).join('') || '<span class="none">No Badges Yet</span>'}</div></div>`;
  fitTx(o.querySelector('.sp-n'), 52);
  const tl = ovIn(o).from('#sp .sp-av', { scale: .6, opacity: 0, duration: D(.6), ease: 'back.out(1.6)' }, '<.15')
    .from('#sp .sp-k, #sp .sp-n, #sp .sp-s', { y: 24, opacity: 0, duration: D(.45), stagger: D(.08), ease: 'power3.out' }, '<.1')
    .from('#sp .sp-g > div', { y: 20, opacity: 0, duration: D(.4), stagger: D(.07), ease: 'power3.out' }, '<.2')
    .from('#sp .sp-best, #sp .sp-b span', { opacity: 0, duration: D(.4), stagger: D(.06) }, '>-.1');
  o.querySelectorAll('.sp-g b').forEach((el) => { const v = { n: 0 }, to = +el.dataset.v || 0, usd = el.dataset.usd, f = () => { el.textContent = (usd ? '$' : '') + fmtN(v.n); };
    if (lite()) { v.n = to; f(); } else tl.to(v, { n: to, duration: 1.1, ease: 'power2.out', onUpdate: f }, 1); });
  await play(tl); await wait(3.6); await play(ovOut(o));
}
setInterval(() => {
  if (!srv || expired || !srv.open || nightOn || Q.length || running || quiet()) return;
  const s = sorted('w').filter((p) => pts(p, 'w') > 0); if (!s.length) return;
  spotI = (spotI + 1) % s.length; Q.push({ t: 'spot', id: s[spotI].id }); pump();
}, SPOT_EVERY);

// ---------- Monday: last week's champion is crowned, then joins the hall of fame ----------
async function mCrown() {
  const c = srv.week.champion_last, p = who(c); if (!p) return;
  const g = G(), o = $('cw'), L = lite();
  o.innerHTML = `<div class="cw-k">Champion, week of ${esc(monthDay(dayStart(dayNo(srv.week.start) - 7) + 12 * 3600e3))}</div>${CROWN}<div class="cw-av">${av(p)}</div><div class="cw-n">${esc(p.n)}</div><div class="cw-s">${pl(+c.total || 0, 'point')} last week. ${dayNo(now()) === dayNo(srv.week.start) ? 'A new week starts now, everyone is back to 0.' : 'Now in the hall of fame.'}</div>`;
  const tl = ovIn(o).from('#cw .cw-k', { y: -20, opacity: 0, duration: D(.5), ease: 'power3.out' }, '<.1')
    .from('#cw .cw-av', { scale: 0, duration: D(.7), ease: 'back.out(1.6)' }, '<.1')
    .from('#cw .cwn', { y: -200, opacity: 0, rotation: -18, duration: D(.9), ease: 'back.out(1.4)' }, '>-.2')
    .call(() => confetti(960, 470, 110), null, '>-.4')
    .from('#cw .cw-n, #cw .cw-s', { y: 20, opacity: 0, duration: D(.5), stagger: D(.12), ease: 'power3.out' }, '<');
  await play(tl); await wait(3);
  const tile = hallOK() && (setLow('hall'), $('cts').querySelector('.ct'));
  if (!tile || L) { await play(ovOut(o)); return; }
  await wait(.7);
  const r = srect(tile), glw = tile.querySelector('.glw');
  o.classList.add('fly');
  await play(g.timeline().to('#cw .cw-k, #cw .cw-n, #cw .cw-s, #cw .cwn', { opacity: 0, duration: .3 })
    .to(o, { x: r.x + r.w / 2 - 960, y: r.y + 74 - 500, scale: .24, duration: .9, ease: 'power3.inOut' }, '<.1')
    .to('#ovbg', { opacity: 0, duration: .6 }, '<.3').set(o, { autoAlpha: 0 })
    .fromTo(glw, { opacity: 0 }, { opacity: 1, duration: .4, yoyo: true, repeat: 1 }, '<'));
  g.set('#cw .cw-k, #cw .cw-n, #cw .cw-s, #cw .cwn', { clearProps: 'opacity' }); o.classList.remove('fly');
  await wait(1.2);
}

// ---------- shop record broken: the record card takes the stage, the challenger counts up, it cracks and shatters ----------
function cracks(x, y) {
  let d = '';
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * Math.PI * 2 + (Math.random() - .5) * .5; let cx = x, cy = y; d += `M${x} ${y}`;
    const n = 5 + Math.floor(Math.random() * 3);
    for (let j = 0; j < n; j++) { const r = 34 + Math.random() * 44, b = a + (Math.random() - .5) * .7; cx += Math.cos(b) * r; cy += Math.sin(b) * r; d += `L${cx.toFixed(1)} ${cy.toFixed(1)}`; }
  }
  return d;
}
async function mRecord(it) {
  const r = it.r, pv = r.prev && +r.prev.v > 0 ? r.prev : null, p = who(r); if (!p) return;
  const g = G(), L = lite(), TVQ = !L, o = $('rco'), mo = r.k === 'mpts', nv = +r.v || 0, IX = 290, IY = 300;
  const when = (x) => (mo ? 'in ' : 'week of ') + (x.label || '');
  const ph = pv ? who(pv) || { id: 'prev', n: String(pv.name || ''), h: 0 } : null;
  tick.push({ n: p.n, ms: 'sets a new shop record', icon: IC.trophy }); ticker();
  cheap = false;
  const pace = paceWatch();   // how this screen is keeping up, measured on the build-up before the break
  o.innerHTML = `<i class="rays"></i>
    <div class="win"><p class="rk">New Shop Record</p><h3 class="ttl">${esc(tcl(r.t))}</h3>
      <div class="hero"><div class="hav">${av(p)}</div><b class="num">${fmtN(nv)}</b></div>
      <p class="who">${esc(p.n)}<small>${pv ? `Beat ${esc(first(ph.n))}'s ${fmtN(pv.v)} from ${esc(when(pv))}` : 'The first to set it'}</small></p></div>
    ${pv ? `<div class="rglow"></div><div class="rcard"><p class="rl">Shop Record</p><p class="rt">${esc(tcl(r.t))}</p><b class="rnum">${fmtN(pv.v)}</b>
      <div class="rh">${av(ph)}<b>${esc(ph.n)}</b><span>· set ${esc(when(pv))}</span></div>
      <svg viewBox="0 0 560 620" aria-hidden="true"><path pathLength="1" d="${cracks(IX, IY)}"/><path pathLength="1" d="${cracks(IX + 20, IY - 10)}" style="stroke-width:2;opacity:.7"/></svg></div>
    <div class="rchip"><div>${av(p)}<p>${esc(p.n)}</p><small>${mo ? 'this month' : 'this week'}</small><b>0</b></div></div>` : ''}
    <i class="lb t"></i><i class="lb b"></i><i class="flash"></i>`;
  const q = (s) => o.querySelector(s);
  fitTx(q('.rcard .rh'), 18); // a long name and the date share the line: the line shrinks, the name ellipsis is the last resort
  g.set(o, { autoAlpha: 0, scale: 1, x: 0, y: 0 });
  const tl = g.timeline().to('#ovbg', { opacity: 1, duration: .35 })
    .to(o, { autoAlpha: 1, duration: .3, ease: 'power1.out' }, '<')
    .call(() => document.documentElement.classList.add('rec'))
    .from('#rco .lb.t', { y: -120, duration: .55, ease: 'power3.out' }, '<').from('#rco .lb.b', { y: 120, duration: .55, ease: 'power3.out' }, '<');
  if (pv) {
    const card = q('.rcard'), glow = q('.rglow'), chipEl = q('.rchip div'), cn = q('.rchip b'), cs = q('.rchip small'), cr = o.querySelectorAll('.rcard svg path'), top = +pv.v;
    tl.from(card, { scale: .4, y: 120, opacity: 0, duration: .8, ease: 'back.out(1.5)' }, '<.1')
      .from('#rco .rcard .rnum', { scale: .6, opacity: 0, duration: .6, ease: 'back.out(2)' }, '<.3')
      .from('#rco .rchip div', { y: 60, opacity: 0, duration: .5, ease: 'power3.out' }, '>.2');
    // the challenger counts up to the record; the card feels each step (a long count runs as one roll)
    if (top <= 10) for (let v = 1; v <= top; v++) {
      const d = Math.max(.2, .42 - v * .05);
      tl.call(() => { cn.textContent = fmtN(v); }, null, '>+.12')
        .fromTo(cn, { scale: 1.35 }, { scale: 1, duration: d, ease: 'power2.out' }, '<')
        .fromTo(card, { y: 0 }, { y: v === top ? 0 : 3, duration: .06, yoyo: true, repeat: 1, ease: 'none' }, '<');
    } else {
      const c = { v: 0 };
      tl.to(c, { v: top, duration: 2.4, ease: 'power1.in', onUpdate: () => { cn.textContent = fmtN(c.v); } }, '>+.12')
        .fromTo(card, { y: 0 }, { y: 3, duration: .06, yoyo: true, repeat: 9, repeatDelay: .18, ease: 'none' }, '<.6');
    }
    // tied: hold your breath
    // The glass is cut while the tie holds (a few pieces a frame), so the break itself costs almost nothing.
    let glass = null;
    tl.call(() => { chipEl.classList.add('tie'); cs.textContent = 'tied the record'; const ms = pace(); if (ms > 40) slowTv(); if (!RM) glass = shatter(o, card, IX, IY, TVQ && !cheap && !lite()); }, null, '>+.1')
      .fromTo(chipEl, { scale: 1.08 }, { scale: 1, duration: .4, ease: 'back.out(3)' }, '<')
      .to(glow, { opacity: 1, duration: .5 }, '<')
      .to([card, glow], { scale: 1.03, duration: .9, ease: 'sine.inOut' }, '<');
    // one more: it cracks
    tl.call(() => { cn.textContent = fmtN(nv); cs.textContent = 'breaking it'; }, null, '>+.2')
      .fromTo(cn, { scale: 1.5 }, { scale: 1, duration: .35, ease: 'back.out(3)' }, '<')
      .to(cr[0], { strokeDashoffset: 0, duration: .25, ease: 'power3.out' }, '<.05')
      .to(card, { x: 8, duration: .04, repeat: 7, yoyo: true, ease: 'none' }, '<')
      .to(cr[1], { strokeDashoffset: 0, duration: .2, ease: 'power3.out' }, '>+.25')
      .to(card, { x: -10, rotation: -1, duration: .04, repeat: 5, yoyo: true, ease: 'none' }, '<');
    // the break
    tl.addLabel('smash', '>+.15')
      .call(() => {
        // A screen already dropping frames (over 40 ms a frame) gets the light glass; reduced motion just cuts to the result.
        if (glass) { glass(); g.set([card, glow], { autoAlpha: 0 }); }
        else if (RM) g.set([card, glow], { autoAlpha: 0 });
        else { g.to(card, { y: 260, rotation: 6, autoAlpha: 0, duration: .6, ease: 'power2.in' }); g.to(glow, { autoAlpha: 0, duration: .3 }); }
      }, null, 'smash')
      .to('#rco .rchip', { y: 40, opacity: 0, duration: .3, ease: 'power2.in' }, 'smash')
      .to('#rco .flash', { opacity: 1, duration: .06 }, 'smash').to('#rco .flash', { opacity: 0, duration: .8, ease: 'power2.out' })
      .to(o, { keyframes: { x: [0, -14, 12, -9, 6, -3, 0], y: [0, 8, -6, 4, -2, 0, 0] }, duration: .45, ease: 'none' }, 'smash');
  } else tl.addLabel('smash', '>+.2');
  tl.to('#rco .win', { opacity: 1, duration: .4 }, 'smash+=.28')
    .from('#rco .hero', { scale: .7, duration: .8, ease: 'back.out(2)' }, '<')
    .from('#rco .hero .num', { scale: 1.5, duration: .8, ease: 'back.out(2.2)' }, '<')
    .from('#rco .win .rk, #rco .win .ttl, #rco .who', { y: 24, opacity: 0, duration: .5, stagger: .08, ease: 'power3.out' }, '<.15')
    .call(() => { confetti(960, 480, 40); }, null, 'smash+=.75')   // one burst: the glass is still falling
    .to('#rco .rays', { opacity: 1, duration: .6 }, 'smash+=.4')
    .call(() => { if (!L && !cheap) g.to('#rco .rays', { rotation: 40, duration: 6, ease: 'none' }); }, null, '<');
  await play(tl); await wait(3);
  document.documentElement.classList.remove('rec');
  await play(g.timeline().to(o, { autoAlpha: 0, duration: .45, ease: 'power1.in' }).to('#ovbg', { opacity: 0, duration: .5 }, '<.1'));
  o.innerHTML = '';
  if (!hallOK()) return;
  setLow('hall'); drawHall();
  const hi = $('rcs').querySelector(`.rc[data-k="${CSS.escape ? CSS.escape(String(r.k)) : r.k}"] .hi`);
  if (hi) g.fromTo(hi, { opacity: 1 }, { opacity: 0, duration: 2.4, ease: 'power1.in', delay: .5 });
  await wait(2.8);
}
// The card breaks like glass: radial pieces from the impact, small near it, big further out. Built for a weak TV box at
// 4K: each piece is a small box holding one SVG triangle (the card's navy glass with a bright edge), painted once and
// then only moved (transform and opacity on its own small layer). No copies of the card face, no clip-paths, no 3D, no
// filters: the old version cut ~100 full copies of the card and stalled a TV stick for seconds. ?lite gets fewer pieces
// and no glass dust. A screen that still drops frames during the break skips the extras (spin, dust, confetti).
// Median frame time (ms) from now until the returned function is called; 0 if too few frames were seen.
function paceWatch() {
  const d = []; let last = 0, on = true, n = 0;
  const f = (t) => { if (!on || ++n > 900) return; if (last) d.push(t - last); last = t; if (d.length > 40) d.shift(); requestAnimationFrame(f); };
  requestAnimationFrame(f);
  return () => { on = false; if (d.length < 5) return 0; const s = d.slice().sort((a, b) => a - b); return s[s.length >> 1]; };
}
// Builds the pieces hidden and paused (a few dozen small elements, well under a frame of work) and returns go():
// go() shows the pieces and plays them.
function shatter(o, card, ix, iy, full) {
  const g = G(), W = 560, H = 620, X = 680, Y = 190, N = full ? 8 : 6, RAD = full ? [0, 80, 220, 700] : [0, 130, 700];
  const off = Math.random() * Math.PI * 2, rays = [...Array(N)].map((_, k) => off + (k + (Math.random() - .5) * .55) / N * Math.PI * 2);
  const P = (ri, k) => { if (!ri) return [ix, iy]; const a = rays[k % N] + (Math.random() - .5) * .12, r = RAD[ri] * (.85 + Math.random() * .3); return [ix + Math.cos(a) * r, iy + Math.sin(a) * r]; };
  const grid = RAD.map((_, ri) => [...Array(N)].map((_, k) => P(ri, k)));
  const tris = [], shown = [], main = [], extras = [];
  for (let k = 0; k < N; k++) tris.push([grid[0][0], grid[1][k], grid[1][(k + 1) % N]]);
  for (let ri = 1; ri < RAD.length - 1; ri++) for (let k = 0; k < N; k++) {
    const a = grid[ri][k], b = grid[ri][(k + 1) % N], c = grid[ri + 1][(k + 1) % N], d = grid[ri + 1][k];
    if (Math.random() < .5) tris.push([a, b, c], [a, c, d]); else tris.push([a, b, d], [b, c, d]);
  }
  const ref = o.querySelector('.lb'), fx = $('fx'), cl = (v, m) => Math.max(0, Math.min(m, v));
  tris.forEach((tri0) => {
    const tri = tri0.map(([x, y]) => [cl(x, W), cl(y, H)]);   // inside the card
    const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
    const mx = Math.min(...tri.map((t) => t[0])), my = Math.min(...tri.map((t) => t[1]));
    const w = Math.ceil(Math.max(...tri.map((t) => t[0])) - mx), h = Math.ceil(Math.max(...tri.map((t) => t[1])) - my);
    if (w < 6 || h < 6) return;
    const poly = tri.map(([x, y]) => `${(x - mx).toFixed(1)},${(y - my).toFixed(1)}`).join(' ');
    const s = document.createElement('div'); s.className = 'shard';
    s.style.cssText = `visibility:hidden;left:${(X + mx).toFixed(1)}px;top:${(Y + my).toFixed(1)}px;width:${w}px;height:${h}px`;
    // the glass: the card's navy (lighter towards the top, as the card is), a sheen and a bright cut edge
    const shade = Math.round(14 + 16 * (1 - cy / H));
    s.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polygon points="${poly}" fill="hsl(215 46% ${shade}%)" stroke="#F1D08E" stroke-opacity=".55" stroke-width="2"/><polygon points="${poly}" fill="url(#rgg)" stroke="#fff" stroke-opacity=".8" stroke-width="1.2"/></svg>`;
    o.insertBefore(s, ref); shown.push(s);
    const dx = cx - ix, dy = cy - iy, dist = Math.hypot(dx, dy) || 1, ux = dx / dist, uy = dy / dist;
    const push = 14 + Math.random() * 18, v = 160 + Math.random() * 260 + Math.max(0, 300 - dist) * .8;
    g.set(s, { transformOrigin: `${cx - mx}px ${cy - my}px` });
    main.push(g.timeline({ paused: true, onComplete: () => s.remove() })
      .to(s, { x: ux * push, y: uy * push, rotation: (Math.random() - .5) * 8, duration: .14, ease: 'power2.out' })     // it breaks in place
      .to(s, { x: ux * (push + v), y: uy * v * .7 - 60, rotation: (Math.random() - .5) * 260, duration: .7, ease: 'power2.out' }, .26 + dist / 2600)   // and falls apart
      .to(s, { y: '+=820', opacity: 0, rotation: '+=' + ((Math.random() - .5) * 200), duration: 1.3, ease: 'power2.in' }, '-=.35'));
    // the tumble: a flat flip (scaleX), no 3D
    if (full && !cheap) extras.push(g.timeline({ paused: true }).to(s, { scaleX: -1, duration: .3 + Math.random() * .35, repeat: 3, yoyo: true, ease: 'sine.inOut' }, .3));
  });
  // glass dust: a dozen grains, full version only
  for (let k = 0; full && !cheap && k < 12; k++) {
    const d = document.createElement('i'), sz = 6 + Math.random() * 10;
    d.className = 'gdust'; d.style.cssText = `visibility:hidden;left:${X + ix}px;top:${Y + iy}px;width:${sz}px;height:${sz}px`; fx.appendChild(d); shown.push(d);
    const a = Math.random() * Math.PI * 2, v = 200 + Math.random() * 600;
    extras.push(g.timeline({ paused: true, onComplete: () => d.remove() })
      .to(d, { x: Math.cos(a) * v, y: Math.sin(a) * v * .75 - 80, rotation: Math.random() * 720, duration: .6, ease: 'power3.out' }, .22)
      .to(d, { y: '+=500', opacity: 0, duration: .9, ease: 'power2.in' }, '-=.1'));
  }
  const live = () => ref && ref.parentNode === o;   // the moment was not cleared meanwhile
  const drop = () => { shown.forEach((e) => { if (e.parentNode === fx) e.remove(); }); };
  return () => {
    if (!live()) { drop(); return; }
    shown.forEach((e) => { e.style.visibility = ''; });
    main.forEach((t) => t.play()); extras.forEach((t) => t.play());
    // Frame watch: after the first few frames, two frames over 50 ms drop the extras, and the board goes low-power.
    let last = 0, n = 0, slow = 0;
    const watch = (t) => {
      if (last && ++n > 3 && t - last > 50) slow++;
      last = t;
      if (slow >= 2) { slowTv(); extras.forEach((x) => x.kill()); drop(); return; }
      if (n < 160 && o.querySelector('.shard')) requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  };
}
// A screen that cannot keep up with a big moment: lighter extras for the rest of it, and low-power mode from now on.
function slowTv() { cheap = true; document.documentElement.classList.add('lite'); }

// ---------- what changed in the data since the last answer: records, badges, checks, the shop goal, streaks ----------
// Seen-state lives in localStorage; the first answer after a load only records what is there (no moments).
const jget = (k, d) => { try { const v = JSON.parse(store.get(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
const jset = (k, v) => store.set(k, JSON.stringify(v));
let stPrev = null;
function dataMoments(b, firstTime, open) {
  const out = [], live = !firstTime && open;
  // a streak reaches 5 days
  const st = {}; (b.week.people || []).forEach((x) => { const id = String(x.staff_id || ''); if (id) st[id] = +x.streak || 0; });
  if (live && stPrev) Object.keys(st).forEach((id) => { if (st[id] >= 5 && (stPrev[id] || 0) < 5 && out.filter((x) => x.t === 'ignite').length < 2) { igniting.add(id); out.push({ t: 'ignite', id, n: st[id] }); } });
  stPrev = st;
  // shop records: a new holder or value, set this period. The holder raising their own record again plays once.
  const R = jget('tvRec', {}), nr = {};
  (Array.isArray(b.records) ? b.records : []).forEach((r) => {
    if (!r || !r.k || !r.staff_id) return;
    const k = String(r.k), cur = { s: String(r.staff_id), v: +r.v || 0, tp: !!r.this_period }, last = R[k];
    if (live && cur.tp && (!last || last.s !== cur.s || last.v !== cur.v) && !(last && last.tp && last.s === cur.s) && !out.some((x) => x.t === 'rec')) out.push({ t: 'rec', r });
    nr[k] = cur;
  });
  if (Array.isArray(b.records)) jset('tvRec', nr);
  // badges earned (at most three moments at once; the rest just show)
  const SB = new Set(jget('tvBadge', []));
  (Array.isArray(b.badges) ? b.badges : []).forEach((x) => {
    if (!x || !x.ref || !x.staff_id || !BD[x.key]) return; const ref = String(x.ref);
    if (SB.has(ref)) return; SB.add(ref);
    if (live && out.filter((y) => y.t === 'badge').length < 3) { bdHold.add(ref); out.push({ t: 'badge', id: String(x.staff_id), key: x.key, ref }); }
  });
  jset('tvBadge', [...SB].slice(-300));
  // the shop goal: prizes passed since the last answer (each celebrated once per period)
  const g = b.goal && typeof b.goal === 'object' && +b.goal.target > 0 && Array.isArray(b.goal.rewards) ? b.goal : null;
  if (g) {
    const key = (g.period === 'm' ? 'm' : 'w') + '|' + (g.period === 'm' ? b.month : b.week).start, tot = Math.max(0, +g.total || 0);
    const rw = g.rewards.filter((r) => r && +r.at > 0).map((r) => ({ at: +r.at, name: String(r.name || ''), icon: IC[r.icon] ? r.icon : 'gift' })).sort((x, y) => x.at - y.at);
    const sv = jget('tvGoal', {}), had = sv.k === key ? +sv.at || 0 : 0, crossed = rw.filter((r) => r.at > had && r.at <= tot);
    const at = Math.max(had, 0, ...rw.filter((r) => r.at <= tot).map((r) => r.at));
    if (live && sv.k === key && gKey === key && crossed.length && gTot != null && !gPend) { gPend = true; out.push({ t: 'goal', from: gTot, to: tot, crossed, hit: crossed.some((r) => r.at >= +g.target) }); }
    else if (!gPend) { if (gKey === key && !firstTime) goalRoll(tot); else gTot = tot; }
    gKey = key; jset('tvGoal', { k: key, at });
  }
  // checks handed in today
  const SC = new Set(jget('tvChk', [])), nc = [];
  (Array.isArray(b.checks_today) ? b.checks_today : []).forEach((x) => { if (!x || !x.ref || !x.staff_id) return; const ref = String(x.ref); if (!SC.has(ref)) { SC.add(ref); if (live) nc.push(x); } });
  jset('tvChk', [...SC].slice(-300));
  if (nc.length) out.push({ t: 'check', list: nc });
  return out;
}
const MOM = { rec: mRecord, badge: mBadge, goal: mGoal, check: mCheck, ignite: mIgnite, spot: mSpot };

// ---------- demo mode ----------
// Settings > Shop TV > Demo Mode (hub_tv.data.demo, sent as settings.demo), or tv.html?demo in one browser only.
// Fake people (the approved mockup's sample crew) and every feature on a loop: points arriving with overtakes and big
// moments, cheers, shout-outs, the huddle, badges, records, the shop goal, checks, streaks catching fire, the champion,
// week and month. It is all made up here, as tv-board answers fed to take(): nothing is written to the database, the
// seen-state stays in memory (store), and tv.html?demo makes no network calls at all, so it shows nothing real even
// with no code. Turning the setting on or off reloads the page (after a real answer has been drawn), so no demo
// timer or number carries over and no real number flashes before the demo: the demo flag in localStorage starts the
// demo straight away after that reload.
const DEMO_URL = /[?&]demo(?:[=&]|$)/.test(location.search);
// tv.html?demo=<beat> (big, badge, shout, check, spot, ignite, champ, huddle) starts the demo loop at that beat, to
// check one moment without waiting for it to come round.
const DEMO_START = (/[?&]demo=([a-z]+)/.exec(location.search) || [])[1] || '';
// Pacing: a calm board, not a highlight reel. A beat comes at most every DEMO_STEP, and only once the board has been
// quiet (no moment up, nothing queued, no points flying) for DEMO_REST. Big moments (an overtake or win card, a
// shout-out, the huddle, every featured moment) start at least DEMO_GAP apart, about one every 30 seconds; in between,
// points still come in and move the board, without a card. The week and month views swap on a clock: the month race
// shows for the last 90 seconds of every 5 minutes. The real board swaps only when the office does.
const DEMO_STEP = 8000;           // at least this long from one beat to the next
const DEMO_REST = 5000;           // and the board at rest this long after any moment
const DEMO_GAP = 26000;           // from the start of one big moment to the start of the next
const DEMO_MODE_EVERY = 300e3, DEMO_MODE_WEEK = 210e3;   // week for 3.5 minutes, then the month race for 1.5
const DEMO_CYCLE = 20 * 60e3;     // then a fresh crew (a reload), so the numbers never run away
// name, week [upsells, reviews, dollars, streak, best week], month [upsells, reviews, dollars], extra points week, month
const DEMO_RAW = [
  ['Maria Lopez', [8, 3, 3360, 5, 70], [27, 8, 11200], 4, 16],
  ['Jake Miller', [7, 2, 2940, 3, 74], [24, 6, 10100], 2, 9],
  ['Dana Reed', [5, 4, 2300, 0, 60], [29, 10, 12400], 0, 14],
  ['Chris Hall', [6, 1, 2650, 2, 66], [19, 4, 8300], 5, 11],
  ['Tyler Brooks', [4, 2, 1700, 4, 40], [15, 5, 6200], 3, 10],
  ['Sam Ortiz', [3, 2, 1500, 0, 50], [16, 3, 6900], 2, 7],
  ['Andre Wells', [3, 1, 1350, 1, 30], [11, 4, 4600], 0, 5],
  ['Kayla Ford', [2, 1, 1000, 0, 45], [9, 2, 3800], 2, 6],
  ['Luis Garcia', [2, 1, 1000, 0, 38], [10, 2, 3900], 2, 6],
  ['Priya Shah', [2, 0, 800, 0, 30], [8, 3, 3300], 0, 4],
  ['Marcus Bell', [1, 1, 500, 0, 25], [7, 1, 2600], 3, 6],
  ['Erin Cole', [1, 0, 400, 0, 20], [5, 1, 1900], 0, 2]];
const DEMO_SERV = ['gutter cleaning', 'screen repair', 'pressure washing', 'solar panel cleaning', 'track detailing', 'hard water treatment'];
const DEMO_SHOUT = ['Stayed late to finish a big screen job so the customer could have guests over.',
  'Spotted a cracked gutter and walked the customer through the fix. Five stars.',
  'Covered two extra jobs on Saturday so the rest of the crew could finish early.',
  'Left the truck spotless for the morning crew. Thank you!'];
const DEMO_FEATURES = ['cheer', 'badge', 'shout', 'check', 'spot', 'ignite', 'champ', 'cheer', 'badge', 'check', 'shout',
  'huddle', 'cheer', 'spot', 'badge', 'ignite', 'check', 'cheer'];
// The big beats in order: every other one is a point-scoring moment that earns a card ('big': an overtake or a win).
// A cheer is small, so it comes with the next big beat.
const DEMO_BEATS = DEMO_FEATURES.reduce((a, f, i) => a.concat(i % 2 === 0 ? ['big', f] : [f]), []);
const KPTS = { star5: 5, compliment: 2, photo: 3, asked: 5 };
let DW = null, demoT = 0, demoAt = 0, demoQuiet = 0;
const dPts = (x) => x.up * 3 + Math.floor(x.dol / 100) + x.s5 * 5 + x.x;
const shortDay = (ms) => { const p = et(ms + 12 * 3600e3); return MONTHS[p.m - 1].slice(0, 3) + ' ' + p.d; };
function demoPeriods() {
  const n = Date.now(), p = et(n), t = dayNo(n), wd = t - (p.wd + 6) % 7, md = Math.round(Date.UTC(p.y, p.m - 1, 1) / 864e5), me = Math.round(Date.UTC(p.y, p.m, 1) / 864e5);
  return { n, t, w: { s: dayStart(wd), e: dayStart(wd + 7), dn: wd, len: 7 }, m: { s: dayStart(md), e: dayStart(me), dn: md, len: me - md } };
}
// The crew as the mockup had it, with running totals by day (spread over the days so far) for the points race.
function demoWorld() {
  const P = demoPeriods(), W = { n: 0, beat: Math.max(0, DEMO_BEATS.indexOf(DEMO_START)), mode: 'w', cmd: null, shout: null, events: [], badges: [], checks: [], born: Date.now() };
  W.people = DEMO_RAW.map((r, i) => {
    let id = 'demo-' + (i + 1) + '-' + r[0].split(' ')[0].toLowerCase();
    while (hue(id) >= 245 && hue(id) <= 335) id += 'x';   // avatar colours: no violet or purple (DESIGN.md)
    const q = { id, n: r[0], streak: r[1][3], best: r[1][4], cheers: 0,
      w: { up: r[1][0], s5: r[1][1], dol: r[1][2], x: r[3] }, m: { up: r[2][0], s5: r[2][1], dol: r[2][2], x: r[4] } };
    ['w', 'm'].forEach((k) => {
      const x = q[k], T = P.t - P[k].dn, tot = dPts(x), ws = []; for (let d = 0; d <= T; d++) ws.push(.4 + rnd());
      const sum = ws.reduce((a, b) => a + b, 0); let acc = 0;
      x.days = ws.map((v) => { acc += v; return Math.round(tot * acc / sum); }); x.days[T] = tot; x.total = tot;
    });
    return q;
  });
  const ppl = W.people, by = (f) => ppl.slice().sort((a, b) => f(b) - f(a))[0];
  // A few earlier today, for the ticker and "first today" (already in the totals).
  for (let i = 6; i >= 1; i--) {
    const q = ppl[[3, 0, 2, 1, 4, 5][i - 1]], ts = P.n - i * 11 * 60e3, kind = i === 4 ? 'star5' : 'up';
    if (ts >= dayStart(P.t)) W.events.push({ ts, kind, points: kind === 'up' ? 3 + 4 + i : 5, service: kind === 'up' ? DEMO_SERV[i % DEMO_SERV.length] : null, staff_id: q.id, ref: 'demo:seed' + i });
  }
  // Shop records to beat, a little above the best this week, so they fall during the demo.
  const lw = (k) => shortDay(P.w.s - k * 7 * 864e5), lm = MONTHS[(et(P.m.s).m + 9) % 12];
  W.rec = { pts: { q: ppl[9], v: by((q) => q.w.total).w.total + 6, label: lw(9) }, rev: { q: ppl[2], v: by((q) => q.w.s5).w.s5 + 1, label: lw(5) },
    up: { q: ppl[1], v: by((q) => q.w.up).w.up + 1, label: lw(3) }, mpts: { q: ppl[0], v: by((q) => q.m.total).m.total + 18, label: lm } };
  W.champs = [[1, 88], [0, 81], [2, 77], [3, 70], [1, 74]].map(([i, v], k) => ({ staff_id: ppl[i].id, name: ppl[i].n, total: v, label: lw(k + 1) }));
  W.badges = [{ staff_id: ppl[3].id, key: 'first', ref: 'demo-b:first' }, { staff_id: ppl[2].id, key: 'ace', ref: 'demo-b:ace' }, { staff_id: ppl[0].id, key: 'grand', ref: 'demo-b:grand' }];
  const crew = ppl.reduce((a, q) => a + q.w.total, 0), r10 = (v) => Math.round(v / 10) * 10;
  W.goal = { target: Math.ceil((crew + 200) / 50) * 50, rewards: [[r10(crew * .6), 'Coffee run', 'cup'], [r10(crew + 90), 'Team breakfast', 'box']], pre: crew - 30 };
  W.goal.rewards = W.goal.rewards.map(([at, name, icon]) => ({ at, name, icon })).concat([{ at: W.goal.target, name: 'Pizza lunch', icon: 'pizza' }]);
  const iso = (d) => isoDay(P.n + d * 864e5);
  W.hq = { announcement: { title: 'Ladder safety refresher on Friday', body: 'Ten minutes at the shop before the first job. Coffee and donuts on us.', author: 'The office', ts: P.n - 3 * 3600e3 },
    shouts: [{ to: ppl[2].n, to_id: ppl[2].id, from: ppl[0].n, reason: 'Helped me finish a two-story screen job before the rain came in.', ts: String(P.n - 864e5) },
      { to: ppl[4].n, to_id: ppl[4].id, from: ppl[1].n, reason: 'Always the first one loading the trucks in the morning.', ts: String(P.n - 2 * 864e5) }],
    upcoming: [{ date: iso(1), title: 'Truck inspections' }, { date: iso(3), title: 'Crew cookout at the shop' }] };
  return W;
}
function demoBoard() {
  const W = DW, P = demoPeriods(), ppl = W.people;
  const people = (k) => ppl.map((q) => {
    const x = q[k], len = P.t - P[k].dn + 1, d = x.days.slice(0, len); while (d.length < len) d.push(d.length ? d[d.length - 1] : 0);
    return { staff_id: q.id, name: q.n, photo: null, total: x.total, upsells: x.up, reviews: x.s5, earned: Math.round(x.dol * .12), days: d, streak: q.streak, best_week: q.best, cheers_today: q.cheers };
  });
  const evs = (k) => W.events.filter((e) => e.ts >= P[k].s && e.ts < P[k].e).slice(-20).reverse();
  const crew = ppl.reduce((a, q) => a + q.w.total, 0);
  const best = (f) => ppl.slice().sort((a, b) => f(b) - f(a))[0];
  const T = { pts: ['Most Points in a Week', (q) => q.w.total, 'pts'], rev: ['Most 5-Star Reviews in a Week', (q) => q.w.s5, ''], up: ['Most Upsells in a Week', (q) => q.w.up, ''], mpts: ['Most Points in a Month', (q) => q.m.total, 'pts'] };
  const records = Object.keys(T).map((k) => {
    const [t, f, unit] = T[k], h = W.rec[k], c = best(f);
    return f(c) > h.v ? { k, t, v: f(c), unit, staff_id: c.id, name: c.n, label: k === 'mpts' ? MONTHS[et(P.m.s).m - 1] : shortDay(P.w.s), this_period: true, prev: { v: h.v, staff_id: h.q.id, name: h.q.n, label: h.label } }
      : { k, t, v: h.v, unit, staff_id: h.q.id, name: h.q.n, label: h.label, this_period: false, prev: null };
  });
  const pace = { w: [14, 29, 42, 55, 67, 80, 90], m: Array.from({ length: P.m.len }, (_, d) => Math.round(290 * Math.pow((d + 1) / P.m.len, 1.05))) };
  return { now: P.n, mode: W.mode, open: true, settings: { demo: true }, command: W.cmd, shout: W.shout, hq: W.hq,
    week: { start: P.w.s, end: P.w.e, people: people('w'), events: evs('w'), pace: pace.w, champion_last: { staff_id: W.champs[0].staff_id, name: W.champs[0].name, total: W.champs[0].total }, clean_last: [ppl[3].id, ppl[2].id, ppl[0].id] },
    month: { start: P.m.s, end: P.m.e, people: people('m'), events: evs('m'), pace: pace.m, champion_last: { staff_id: ppl[2].id, name: ppl[2].n, total: 268 }, label_last: MONTHS[(et(P.m.s).m + 10) % 12] },
    goal: { period: 'w', target: W.goal.target, rewards: W.goal.rewards, total: crew, today: Math.max(0, crew - W.goal.pre), days_left: 7 - (P.t - P.w.dn), best: { total: 520, label: shortDay(P.w.s - 3 * 7 * 864e5) } },
    records, badges: W.badges.slice(), champions: W.champs, checks_today: W.checks.slice() };
}
// One point-scoring moment, the mockup's bump(): usually someone from 2nd to 8th, now and then sized to pass the one above.
// big: this one earns a card. It's an upsell, sized to pass the one above when the gap is small (an overtake), else
// a big win. A filler (not big) never passes anyone, so the board moves without a card between big moments.
function demoEvent(big) {
  const W = DW, k = W.mode, s = W.people.slice().sort((a, b) => b[k].total - a[k].total), n = Math.min(8, s.length);
  const gapAt = (j) => s[j - 1][k].total - s[j][k].total;
  // (a five-star review lands with its own card, so the filler never brings one; the big beats and features do)
  // A big five-star review is its own card (it never passes anyone, so no overtake card follows it).
  const all = []; for (let j = 1; j < n; j++) all.push(j);
  const roll = rnd(), r5 = all.filter((j) => gapAt(j) > KPTS.star5);
  const kind = big ? (roll < .25 && r5.length ? 'star5' : 'up') : roll < .1 ? 'compliment' : roll < .18 ? 'photo' : roll < .23 ? 'asked' : 'up';
  const least = kind === 'up' ? 6 : KPTS[kind] || 0;   // the fewest points it brings (an upsell: 3 plus at least $300)
  let pool = kind === 'star5' ? r5 : big ? all.filter((j) => gapAt(j) < 14).sort((a, b) => gapAt(a) - gapAt(b)).slice(0, 3) : all.filter((j) => gapAt(j) > least);
  if (!pool.length) { if (!big) return; pool = all; }
  const i = pool[Math.floor(rnd() * pool.length)], q = s[i], gap = gapAt(i);
  let dol = 0, pts = KPTS[kind] || 0;
  if (kind === 'up') {
    dol = 300 + Math.floor(rnd() * 7) * 100;
    if (big && gap < 14) dol = Math.max(300, (gap - 1) * 100);                     // one upsell to pass
    else if (!big) dol = Math.min(dol, Math.max(300, (gap - 4) * 100));            // stays behind
    pts = 3 + Math.floor(dol / 100);
  }
  ['w', 'm'].forEach((p) => { const x = q[p]; x.total += pts; x.days[x.days.length - 1] += pts; if (kind === 'up') { x.up++; x.dol += dol; } else if (kind === 'star5') x.s5++; else x.x += pts; });
  if (kind === 'up' && !q.streak) q.streak = 1;
  W.events.push({ ts: Date.now() - 1000, kind, points: pts, service: kind === 'up' ? DEMO_SERV[Math.floor(rnd() * DEMO_SERV.length)] : null, staff_id: q.id, ref: 'demo:' + (++W.n), big: !!big });
  if (W.events.length > 40) W.events.shift();
}
function demoBeat(b) {
  const W = DW, ppl = W.people, any = (n) => ppl[Math.floor(rnd() * Math.min(n || ppl.length, ppl.length))], top = (k) => ppl.slice().sort((a, x) => x[k].total - a[k].total);
  if (b === 'ev' || b === 'big') demoEvent(b === 'big');
  else if (b === 'cheer') any(10).cheers += 1 + Math.floor(rnd() * 3);
  else if (b === 'badge') {
    const has = new Set(W.badges.map((x) => x.staff_id + '|' + x.key)), opts = [];
    top(W.mode).slice(0, 8).forEach((q) => Object.keys(BD).forEach((key) => { if (!has.has(q.id + '|' + key)) opts.push([q, key]); }));
    const o = opts[Math.floor(rnd() * opts.length)]; if (o) W.badges.push({ staff_id: o[0].id, key: o[1], ref: 'demo-b:' + (++W.n) });
  } else if (b === 'check') { const q = any(); W.checks.push({ staff_id: q.id, name: q.n, ts: Date.now(), ref: 'demo-check:' + (++W.n) }); }
  else if (b === 'shout' || b === 'huddle') {
    W.cmd = { kind: b, id: 'demo-cmd:' + (++W.n), at: Date.now() };
    if (b === 'shout') { const q = any(8); W.shout = { staff_id: q.id, name: q.n, text: DEMO_SHOUT[W.n % DEMO_SHOUT.length], from: 'The office' }; }
  } else if (b === 'ignite') {   // a streak on the podium reaches 5 (one already lit cools off, to light again later)
    const t3 = top('w').slice(0, 3), q = t3.filter((x) => x.streak < 5).sort((a, x) => x.streak - a.streak)[0];
    if (q) q.streak = 5; else t3[2].streak = 2;
  } else if (b === 'mode') W.mode = W.mode === 'w' ? 'm' : 'w';
  else if (b === 'champ') { if (!Q.some((x) => x.t === 'champ')) Q.push({ t: 'champ' }); }
  else if (b === 'spot') { const s = sorted('w'); if (s.length && !Q.some((x) => x.t === 'spot')) Q.push({ t: 'spot', id: s[Math.floor(rnd() * Math.min(5, s.length))].id }); }
  // The shop goal: once it is hit and celebrated, the crew gets a new one above it.
  const crew = ppl.reduce((a, q) => a + q.w.total, 0), g = W.goal;
  if (crew >= g.target) { if (!g.hitAt) g.hitAt = Date.now(); else if (Date.now() - g.hitAt > 60e3) {
    const t = Math.ceil((crew + 220) / 50) * 50; g.hitAt = 0;   // two prizes, far enough apart for their labels
    g.rewards = [{ at: Math.round((crew + 100) / 10) * 10, name: 'Shop shirts', icon: 'gift' }, { at: t, name: 'Crew cookout', icon: 'trophy' }]; g.target = t;
  } }
}
function demoStep() {
  clearTimeout(demoT);
  if (!demoOn || expired) return;
  if (Date.now() - DW.born > DEMO_CYCLE && !running && !busy) { location.reload(); return; }
  // Like bump(), wait for a quiet board (nothing queued, no moment up, no points flying), then let it rest a while.
  const t = Date.now(), up = Q.length || running || busy || flying || $('ovt').classList.contains('on');
  if (up) demoQuiet = 0; else if (!demoQuiet) demoQuiet = t;
  const wait = up ? 1000 : Math.max(demoAt + DEMO_STEP - t, demoQuiet + DEMO_REST - t);
  if (wait > 0) { demoT = setTimeout(demoStep, Math.min(wait, 1000)); return; }
  demoAt = t; demoQuiet = 0;
  const want = (t - DW.born) % DEMO_MODE_EVERY >= DEMO_MODE_WEEK ? 'm' : 'w';
  if (want !== DW.mode) DW.mode = want;                                   // the week and month swap, on the clock
  else if (bigReady()) {
    let b = DEMO_BEATS[DW.beat++ % DEMO_BEATS.length];
    if (b === 'cheer') { demoBeat(b); b = DEMO_BEATS[DW.beat++ % DEMO_BEATS.length]; }   // a cheer is small: the big one comes with it
    demoBeat(b);
  }
  else demoBeat('ev');                                                    // points between big moments, no card
  take(demoBoard());
  demoT = setTimeout(demoStep, 1000);
}
function demoStart() {
  if (demoOn) return;
  demoOn = true; cmdSeen = '';
  document.documentElement.classList.add('demo');
  DW = demoWorld();
  const P = demoPeriods(); mem.tvHuddle = isoDay(P.n); mem.tvChamp = isoDay(P.w.s);   // these come round in the loop instead
  lastGood = Date.now();
  take(demoBoard());
  demoAt = 0; demoQuiet = Date.now() - DEMO_REST + 2500;   // the first points arrive about 2.5 s in
  demoT = setTimeout(demoStep, 2500);
}

// ---------- polling ----------
function take(b) {
  const firstTime = !srv;
  srv = b; recvAt = Date.now(); goodAt = b.now;
  const evs = allEvents();
  const add = [];
  if (firstTime) {
    load();
    const ti = { w: todayIdx('w'), m: todayIdx('m') };
    ['w', 'm'].forEach((k) => { if (ti[k] > 0) list(k).sort((a, b2) => (b2[k].days[ti[k] - 1] || 0) - (a[k].days[ti[k] - 1] || 0) || a.n.localeCompare(b2.n)).forEach((p, i) => { PREV[k][p.id] = i; }); });
    evs.forEach((e) => seen.add(evKey(e)));
    mode = srvMode = b.mode === 'm' ? 'm' : 'w';
    seedTicker(); setMode(mode, true); setInterval(spot, 9000); qr();
  } else {
    evs.forEach((e) => { const k = evKey(e); if (!seen.has(k)) { add.push(e); seen.add(k); } });
    if (seen.size > 600) [...seen].slice(0, seen.size - 400).forEach((k) => seen.delete(k));
    const sm = b.mode === 'm' ? 'm' : 'w'; if (sm !== srvMode) { srvMode = sm; setMode(sm); }
  }
  // cheers: a rise in today's count for someone
  const ch = [], cur = {};
  [...(b.week.people || []), ...(b.month.people || [])].forEach((x) => { const id = String(x.staff_id || ''); if (id) cur[id] = Math.max(cur[id] || 0, +x.cheers_today || 0); });
  if (!firstTime) Object.keys(cur).forEach((id) => { if (cur[id] > (cheersSeen[id] || 0)) ch.push({ id, n: cur[id] }); });
  cheersSeen = cur;
  const dm = dataMoments(b, firstTime, !!b.open);
  // a new command from Hero HQ (Start huddle, or a shout-out), played once per id
  const c = b.command;
  if (c && c.id && String(c.id) !== cmdSeen) {
    cmdSeen = String(c.id); store.set('tvCmd', cmdSeen);
    if (!(b.now - (+c.at || 0) > CMD_FRESH)) {
      if (c.kind === 'huddle' && !Q.some((x) => x.t === 'huddle')) Q.push({ t: 'huddle' });
      if (c.kind === 'shout' && b.shout && b.shout.text) Q.push({ t: 'shout', s: { staff_id: String(b.shout.staff_id || ''), name: b.shout.name ? String(b.shout.name) : '', text: String(b.shout.text) } });
    }
  }
  // which screen: after hours, the fresh week (Monday, nothing logged yet), or the board
  const p = et(b.now), open = !!b.open, play = open && !firstTime ? add.slice(-MAX_PLAY) : [];
  // Nothing to play: show the new numbers now. Otherwise they land event by event and settle when the queue is done.
  if (!firstTime && !Q.length && !running && !play.length) load(); else if (!firstTime) meta();
  setNight(!open);
  // Once a night, while the board sleeps, reload to clear memory: the first after-hours poll from 2 AM ET, once per
  // date. Only when the date could be stored, so a TV without storage never reloads in a loop.
  if (!open && p.h >= 2 && p.h < 7 && store.get('tvReload') !== isoDay(b.now)) {
    store.set('tvReload', isoDay(b.now));
    if (store.get('tvReload') === isoDay(b.now)) { location.reload(); return; }
  }
  // The board always shows: the fresh-week screen that used to take turns with it on a quiet Monday is retired.
  setFresh(false);
  if (open) {
    if (p.wd === 1 && b.week.champion_last && store.get('tvChamp') !== isoDay(b.week.start)) { store.set('tvChamp', isoDay(b.week.start)); Q.unshift({ t: 'champ' }); }
    if (store.get('tvHuddle') !== isoDay(b.now)) { store.set('tvHuddle', isoDay(b.now)); if (!Q.some((x) => x.t === 'huddle')) Q.push({ t: 'huddle' }); }
  }
  if (open) {
    play.forEach((e) => Q.push({ t: 'ev', e }));
    ch.forEach((x) => Q.push({ t: 'cheer', id: x.id, n: x.n }));
    dm.forEach((x) => Q.push(x));
  } else dm.forEach(release);
  if (!firstTime && !Q.length && !running) render();
  pump();
}
function expire() {
  expired = true; clearTimeout(pollT); clearTimeout(pumpT); clearTimeout(demoT); Q.length = 0; hT.forEach(clearTimeout);
  demoOn = false; document.documentElement.classList.add('expired'); document.documentElement.classList.remove('rec', 'demo');
  $('pod').innerHTML = ''; $('rows').innerHTML = ''; $('mq').innerHTML = ''; $('slides').innerHTML = ''; $('ch').innerHTML = '';
  Object.keys(EL).forEach((k) => delete EL[k]); Object.keys(PP).forEach((k) => delete PP[k]); Object.keys(FIRE).forEach((k) => delete FIRE[k]);
  document.querySelectorAll('#st .ov.on').forEach((o) => o.classList.remove('on'));
  nightOn = freshOn = guideOn = busy = false;
  $('expired').classList.add('on');
}
// Reconnecting: after a good answer, if nothing good has come for more than 45 seconds.
function conn() {
  if (expired) return;
  const t = Date.now(), bad = lastFail > lastGood && t - (lastGood || started) > STALE;
  if (bad === offline) return;
  offline = bad;
  const l = $('live'); l.classList.toggle('off', bad); l.lastChild.textContent = bad ? 'Reconnecting' : 'Live';
  $('main').classList.toggle('stale', bad); $('stale').classList.toggle('on', bad);
  if (bad) { const c = clock12(goodAt); $('stt').textContent = lastGood ? `Showing results from ${c.t} ${c.ap}. Reconnecting to Hero HQ.` : 'Connecting to Hero HQ.'; }
}
async function poll() {
  clearTimeout(pollT);
  if (expired) return;
  try {
    const ac = window.AbortController ? new AbortController() : null, to = ac ? setTimeout(() => ac.abort(), 12000) : 0;
    // The code goes in a header, never in the URL, where request logs would keep it. It stays in location.hash.
    const r = await fetch(ENDPOINT, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'x-tv-code': code }, signal: ac ? ac.signal : undefined });
    clearTimeout(to);
    if (r.status === 401) { pair(); return; }
    if (!r.ok) throw new Error('tv-board ' + r.status);
    const b = await r.json();
    if (!b || typeof b !== 'object' || !b.week || !b.month || !b.now) throw new Error('tv-board shape');
    lastGood = Date.now();
    // Demo Mode switched in Settings: start it on the first answer; after that, reload into the other mode (a clean
    // page, with the flag telling it to start the demo at once). While the demo runs the real board is not drawn.
    const want = !!(b.settings && b.settings.demo === true);
    if (want !== demoOn) {
      store.set(DEMO_FLAG, want ? '1' : '');
      if (srv) { location.reload(); return; }
      if (want) demoStart();
    }
    if (!demoOn) take(b);
  } catch (e) {
    lastFail = Date.now();
  }
  conn();
  if (!expired) pollT = setTimeout(poll, POLL);
}


// ---------- pairing (tv.html, or tv.html#old-link that stopped working) ----------
// The TV makes its own random key and keeps it. It asks hub_tv_pair_start for a short code tied to sha256(key)
// and shows it; when a manager types the code in Hero HQ, that hash becomes the TV's credential, tv-board answers
// the key, and the page reloads into the board.
let prKey = '', prCode = '', prT = 0, prPollT = 0, prEnds = 0, prTick = 0;
// The code on screen, kept on this TV until it runs out, so a reload (a power cut, someone pressing F5) shows the same
// code again instead of asking hub_tv_pair_start for a new one, which adds a pairing row each time.
const PAIR = 'hqTvPair';
function pairPending() {
  try { const j = JSON.parse(store.get(PAIR) || 'null'); return j && typeof j.key === 'string' && j.key.length >= 20 && /^[A-Z2-9]{6}$/.test(j.code || '') && +j.ends > 0 ? j : null; } catch (e) { return null; }
}
function pairKeep(v) { try { if (v) store.set(PAIR, JSON.stringify(v)); else localStorage.removeItem(PAIR); } catch (e) {} }
const b64u = (u8) => btoa(String.fromCharCode.apply(null, Array.from(u8))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha256hex(t) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, '0')).join(''); }
function pair() {
  expire();
  document.documentElement.classList.add('pairing');
  $('expired').classList.remove('on'); $('pair').classList.add('on');
  try { localStorage.removeItem(KEY); localStorage.removeItem(DEMO_FLAG); } catch (e) {}
  const pend = pairPending();
  if (!prKey && pend) prKey = pend.key;   // the same key keeps a code it already has, or asks for the next one
  if (!prKey) { const r = new Uint8Array(32); crypto.getRandomValues(r); prKey = b64u(r); }
  if (pend && pend.key === prKey && pend.ends - Date.now() > 60e3) { useCode(pend.code, pend.ends); return; }
  newCode();
}
// Shows a code until `ends`, then asks for the next one; meanwhile checks whether a manager has typed it.
function useCode(c, ends) {
  clearTimeout(prT);
  prCode = c; showCode(prCode); prWait('Waiting for a manager');
  prEnds = ends;
  prT = setTimeout(newCode, Math.max(0, prEnds - Date.now()));
  clearInterval(prTick); prTick = setInterval(prClock, 1000); prClock();
  clearTimeout(prPollT); prPollT = setTimeout(prPoll, 3000);
}
function showCode(c) {
  $('pr-code').innerHTML = c ? c.split('').map((x, i) => (i === 3 ? '<span class="gap"></span>' : '') + `<span>${esc(x)}</span>`).join('') : '';
  $('pr-code').setAttribute('aria-label', c ? 'TV code ' + c.split('').join(' ') : '');
}
function prWait(t, bad) { const w = $('pr-wait'); w.classList.toggle('bad', !!bad); w.lastChild.textContent = t; }
async function newCode() {
  clearTimeout(prT);
  try {
    const r = await fetch(RPC, { method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', apikey: PUBKEY, Authorization: 'Bearer ' + PUBKEY }, body: JSON.stringify({ p_key_hash: await sha256hex(prKey) }) });
    if (!r.ok) throw new Error('pair ' + r.status);
    const j = await r.json();
    if (!j || !/^[A-Z2-9]{6}$/.test(j.code || '')) throw new Error('pair shape');
    const ends = Date.now() + Math.max(60, (j.expires_in || 600) - 20) * 1000;
    pairKeep({ key: prKey, code: j.code, ends });
    useCode(j.code, ends);
    return;
  } catch (e) {
    prCode = ''; showCode(''); prWait('Couldn’t get a code. Trying again.', true); prEnds = 0;
    prT = setTimeout(newCode, 15000);
  }
  clearInterval(prTick); prTick = setInterval(prClock, 1000); prClock();
  clearTimeout(prPollT); prPollT = setTimeout(prPoll, 3000);
}
function prClock() {
  const left = Math.max(0, prEnds - Date.now()), s = Math.ceil(left / 1000);
  $('pr-new').textContent = prEnds ? `New code in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
  $('pr-bar').style.transform = `scaleX(${prEnds ? Math.min(1, left / 580000) : 0})`;
}
async function prPoll() {
  clearTimeout(prPollT);
  if (prCode) {
    try {
      const r = await fetch(ENDPOINT, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'x-tv-code': prKey } });
      if (r.ok) {
        store.set(KEY, prKey); pairKeep(null); clearTimeout(prT); clearInterval(prTick);
        $('pair').classList.add('done');
        setTimeout(() => { location.replace(location.pathname + location.search); }, 2200);
        return;
      }
    } catch (e) {}
  }
  prPollT = setTimeout(prPoll, 3000);
}

// ---------- QR codes, the points guide, keys ----------
function qr() {
  [['qrc', '#leaderboard'], ['qrc2', '#points']].forEach(([id, h]) => {
    const box = $(id);
    try { const q = qrcode(0, 'M'); q.addData(APP + h); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 2, margin: 0, scalable: true }); } catch (e) { box.innerHTML = ''; }
  });
}
let guideT = 0;
function guide() {
  guideOn = !guideOn; clearTimeout(guideT);
  if (!guideOn) { $('guide').classList.remove('on'); later(); return; }
  const c = clock12(now()); $('gtm').textContent = c.t;
  $('gs').innerHTML = `<div class="gh"><i>HQ</i>Hero HQ</div><h4>How to earn points</h4><div class="gsub">The weekly board resets Monday. The monthly race adds up every point from the 1st.</div>
  <div class="gl">${RULES.map((r) => `<div class="gi"><span class="ic">${I[r[0]]}</span><span><b>${r[1]}</b><small>${r[3]}</small></span><em>${r[2]}</em></div>`).join('')}</div>
  <div class="gx"><b>Example:</b> an approved gutter cleaning earns 3, plus 1 for each full hundred dollars of work. If the customer then names you in a five-star review, that's <b>5 more</b>.</div>
  <div class="gk"><div>If an approved upsell is later rejected, its points come off.</div><div>A shared job's points go to whoever logged it.</div><div>Prices never show on the TV.</div></div>
  <div class="gb">See my stats</div>`;
  show('guide', 0);
  guideT = setTimeout(() => { if (guideOn) guide(); }, 20000);
}

function fit() {
  const st = $('st'), w = window.innerWidth, h = window.innerHeight, k = Math.min(w / 1920, h / 1080);
  st.style.transform = `translate(${(w - 1920 * k) / 2}px,${(h - 1080 * k) / 2}px) scale(${k})`;
}
// Low-power mode: if across 10 seconds the median frame takes over 25 ms, or more than one frame in 12 stalls
// (over 50 ms, a visible stutter), drop the heavier motion for good. tv.html?lite (or ?full) forces it either way.
let fr = [], frLast = 0, frT0 = 0;
function frames(t) {
  if (document.hidden) { fr = []; frLast = 0; frT0 = 0; }
  else { if (frLast) fr.push(t - frLast); frLast = t; if (!frT0) frT0 = t; }
  if (frT0 && t - frT0 >= 10000) {
    const a = fr.slice().sort((x, y) => x - y), med = a[a.length >> 1] || 0, stalls = a.filter((x) => x > 50 && x < 1000).length;
    if (a.length >= 20 && (med > 25 || stalls * 12 > a.length)) { document.documentElement.classList.add('lite'); return; }
    fr = []; frT0 = t;
  }
  requestAnimationFrame(frames);
}

function start() {
  fit(); window.addEventListener('resize', fit);
  window.addEventListener('hashchange', () => { if (location.hash.length > 1) location.reload(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') setMode('w'); else if (e.key === 'ArrowRight') setMode('m');
    else if ((e.key === 'Enter' || e.key === ' ') && /^sg-/.test((document.activeElement || {}).id || '')) setMode(document.activeElement.id.slice(3));
  });
  $('sg-w').onclick = () => setMode('w'); $('sg-m').onclick = () => setMode('m');
  $('qr2').onclick = (e) => { e.stopPropagation(); if (!guideOn && srv) guide(); };
  $('guide').onclick = () => { if (guideOn) guide(); };
  if (/[?&]lite\b/.test(location.search)) document.documentElement.classList.add('lite');
  else if (!/[?&]full\b/.test(location.search)) requestAnimationFrame(frames);
  // tv.html?demo (with or without a code): the demo in this browser only. No polling, no pairing, no network at all.
  if (DEMO_URL) { demoStart(); return; }
  // An old link (tv.html#<code>) still works; otherwise the key this TV was connected with; otherwise pair.
  try { code = decodeURIComponent(location.hash.slice(1)).trim(); } catch (e) { code = ''; }
  if (!code) code = store.get(KEY) || '';
  if (!code || code.length > 200) { pair(); return; }
  if (store.get(DEMO_FLAG) === '1') demoStart();   // Demo Mode was on when this page last loaded: no real board first
  poll();
}
start();
})();
