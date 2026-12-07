// Shop TV board (tv.html#<code>). A standalone page: no app scripts, no Supabase client, only fetch.
// It asks the tv-board edge function for the board every 15 seconds and plays what changed, one moment at a time.
// The look and motion are the approved mockup's (docs/mockups/tv-board-mockup.src.html, v14): its sample data and
// bump() are replaced by polling, and its demo buttons and notes are gone. Everything from the data is escaped (esc).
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
 crown:'<svg viewBox="0 0 44 32"><path d="M3 9l10 8L22 3l9 14 10-8-4 20H7z" fill="currentColor"/></svg>'
};

// The ways to score. Labels are window.hqPointKinds' (js/preload.js), copied because the TV loads no app scripts.
// KIND is keyed by the tv-board event kinds; the rest is the mockup's KIND map.
const KIND = {
  up: { l: 'Upsell approved', ic: 'sell', c: '', t: 'upsell approved' },
  star5: { l: 'New five-star review', ic: 'star', c: 'r', t: 'new five-star review' },
  compliment: { l: 'Customer compliment', ic: 'chat', c: '', t: 'customer compliment' },
  photo: { l: 'Photo or video used', ic: 'cam', c: '', t: 'photo used on social' },
  asked: { l: 'Asked for by name', ic: 'usr', c: 'r', t: 'asked for by name' }
};
const CHIPS = [[3, 'approved upsell, plus 1 per hundred dollars of work'], [5, 'five-star review'], [5, 'asked for by name'],
  [5, 'no touch-ups all week'], [3, 'photo or video used online'], [2, 'customer compliment']];
const RULES = [['sell', 'Approved upsell', '3 +', 'Log it in Hero HQ. When a manager approves it you get 3, plus 1 for every hundred dollars of work.'],
  ['usr', 'Asked for by name', '5', 'A customer asks for you when they book.'],
  ['star', 'Five-star review', '5', 'A customer names you in a five-star review.'],
  ['shld', 'No touch-ups all week', '5', 'None of your jobs needed a touch-up. Needs 3 or more days worked.'],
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
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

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
    ? { len, today, xl, trail, sub: 'Week of ' + monthDay(s), cs: 'this week', rcs: 'Top five, Monday to today', cdl: 'Resets<br>Monday in', tl: "Last week's best", pc: "last week's best pace", secs: Math.max(0, Math.floor((P.end - n) / 1000)) }
    : { len, today, xl, trail, sub: mon + ' race', cs: 'in ' + mon, rcs: 'Top five, ' + mon + ' 1 to today', cdl: 'Month<br>ends in', tl: (last ? last + ' best' : 'Last month'), pc: (last ? last + "'s best pace" : "last month's best pace"), secs: Math.max(0, Math.floor((P.end - n) / 1000)) };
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

const SLOT = [{ x: 441, s: 1 }, { x: 31, s: .88 }, { x: 851, s: .88 }], TOP = 158, MED = ['var(--gold)', 'var(--silver)', 'var(--bronze)'];
const HIDE_C = `translate(${SLOT[2].x + 120}px,${TOP + 80}px) scale(.7)`;
function els(p) {
  let e = EL[p.id];
  const key = p.n + '|' + photoUrl(p);
  if (!e) {
    const pod = $('pod'), rows = $('rows');
    pod.insertAdjacentHTML('beforeend', `<div class="pc" data-id="${esc(p.id)}" style="opacity:0"><span class="pc-rk"></span><span class="pc-mv"></span><div class="pc-av"><span class="crown">${I.crown}</span><span class="ring"></span>${av(p)}</div><div class="pc-nm">${esc(p.n)}</div><div class="pc-pts"><b class="odo"></b><span>pts</span></div><div class="pc-st"></div><div class="pc-ft"></div></div>`);
    rows.insertAdjacentHTML('beforeend', `<div class="lr" data-id="${esc(p.id)}" style="opacity:0"><span class="lr-rk"></span><span class="lr-mv"></span>${av(p)}<div class="lr-tx"><div class="lr-nm"><span class="nmt">${esc(p.n)}</span><span class="nbx"></span></div><div class="lr-sub"></div></div><div class="lr-pt"><b class="odo"></b><i class="bar"><i></i></i></div></div>`);
    e = EL[p.id] = { c: pod.lastElementChild, r: rows.lastElementChild, key };
    e.c._new = e.r._new = true;
  } else if (e.key !== key) {
    e.key = key;
    e.c.querySelector('.pc-av .av').outerHTML = av(p); e.c.querySelector('.pc-nm').textContent = p.n;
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
  if (k === 'w' && x.best > 0 && v > x.best) o.push(['gd', 'Best week', I.star]);
  if (ft && ft.id === p.id) o.push(['fb', 'First today', I.flag]);
  if (k === 'w' && x.streak >= 2) o.push(['st', x.streak + '-day streak', I.flame]);
  return o;
}
const pages = (n) => Math.max(1, Math.ceil((n - 3) / 5));
function labels() {
  const M = MI(mode);
  $('sub').textContent = M.sub; $('cdl').innerHTML = M.cdl;
  $('sg-m').textContent = MI('m').sub;
}
function render() {
  if (!srv || expired) return;
  labels();
  const k = mode, M = MI(k), s = sorted(k), lead = s.length ? pts(s[0], k) : 0, np = pages(s.length);
  if (pg >= np) pg = 0;
  const on = new Set(s.map((p) => p.id));
  Object.keys(EL).forEach((id) => {
    if (on.has(id)) return;
    const e = EL[id]; e.c.style.opacity = 0; e.c.style.zIndex = 1; place(e.c, HIDE_C); e.r.style.opacity = 0; e.r.style.pointerEvents = 'none'; place(e.r, 'translateY(420px)');
  });
  s.forEach((p, i) => {
    const { c, r } = els(p), v = pts(p, k), d = (PREV[k][p.id] != null ? PREV[k][p.id] : i) - i, mk = marks(p, k), rk = rankOf(p, k, s);
    const ahead = s.slice(0, i).reverse().find((q) => pts(q, k) > v);
    const chase = i === 0 ? '' : ahead ? `${pts(ahead, k) - v + 1} to pass ${esc(first(ahead.n))}` : '';
    const tie = rk.t ? s.filter((q) => q !== p && pts(q, k) === v).map((q) => first(q.n))[0] : '';
    if (i < 3) {
      const S = SLOT[i]; c.style.opacity = 1; c.style.zIndex = i === 0 ? 3 : 2; place(c, `translate(${S.x}px,${TOP}px) scale(${S.s})`); c.style.setProperty('--tf', c.style.transform);
      c.className = 'pc r' + (i + 1) + (c.classList.contains('hit') ? ' hit' : ''); c.style.setProperty('--md', MED[i]);
      c.querySelector('.pc-rk').innerHTML = rk.t ? `<small>T</small>${rk.r}` : rk.r; c.querySelector('.pc-mv').innerHTML = mvHtml(d);
      odo(c.querySelector('.odo'), v);
      c.querySelector('.pc-st').innerHTML = `<span>${I.sell}${pl(p[k].up, 'upsell')}</span><span>${I.star}${pl(p[k].s5, 'review')}</span>${p[k].usd ? `<span class="usd">$${p[k].usd.toLocaleString('en-US')} earned</span>` : ''}`;
      const tg = [i === 0 ? (s[1] ? `<span class="tag gd">Leads by ${v - pts(s[1], k)}</span>` : '') : tie ? `<span class="tag ch">Tied with ${esc(tie)}</span>` : chase ? `<span class="tag ch">${chase}</span>` : ''];
      if (mk[0]) tg.push(`<span class="tag ${mk[0][0]}">${mk[0][2]}${mk[0][1]}</span>`);
      c.querySelector('.pc-ft').innerHTML = tg.join('');
      r.style.opacity = 0; r.style.pointerEvents = 'none'; place(r, 'translateY(-40px)');
    } else {
      const page = Math.floor((i - 3) / 5), slot = (i - 3) % 5, vis = page === pg;
      c.style.opacity = 0; c.style.zIndex = 1; place(c, HIDE_C);
      r.style.opacity = vis ? 1 : 0; place(r, `translateY(${slot * 82 + (vis ? 0 : page < pg ? -24 : 24)}px)`);
      const rkEl = r.querySelector('.lr-rk'); rkEl.textContent = rk.t ? 'T-' + rk.r : rk.r; rkEl.classList.toggle('t', rk.t); r.querySelector('.lr-mv').innerHTML = mvHtml(d);
      odo(r.querySelector('.odo'), v); r.querySelector('.bar i').style.transform = `scaleX(${lead ? v / lead : 0})`;
      const sub = []; if (tie) sub.push(`<span class="s">Tied with ${esc(tie)}</span>`); else if (chase && i < 8) sub.push(`<span class="c">${chase}</span>`);
      r.querySelector('.nbx').innerHTML = mk.slice(0, 2).map((m) => `<span class="nb ${m[0]}" title="${esc(m[1])}">${m[2]}${m[0] === 'st' ? p.w.streak : ''}</span>`).join('');
      if (!sub.length) sub.push(`<span class="q">${pl(p[k].up, 'upsell')}, ${pl(p[k].s5, 'review')}</span>`);
      if (p[k].usd) sub.push(`<span class="usd">$${p[k].usd.toLocaleString('en-US')}</span>`);
      r.querySelector('.lr-sub').innerHTML = sub.join('');
    }
  });
  emptyNote($('pod'), s.length ? '' : 'The first approved upsell takes the lead.');
  emptyNote($('rows'), s.length > 3 ? '' : 'Ranks 4 and down show here.');
  const a = 4 + pg * 5, b = Math.min(Math.max(s.length, 8), a + 4); $('chs').textContent = `Ranks ${a} to ${b} ${M.cs}`;
  $('pgd').innerHTML = np > 1 ? Array.from({ length: np }, (_, j) => `<i class="${j === pg ? 'on' : ''}"></i>`).join('') : '';
  chart(false);
}
function emptyNote(box, t) {
  let e = box.querySelector(':scope > .empty');
  if (!t) { if (e) e.remove(); return; }
  if (!e) { e = document.createElement('div'); e.className = 'empty'; box.appendChild(e); }
  e.textContent = t;
}
// The chase pages through ranks 4 to 8, then 9 to 12, every 8 seconds; never while a moment is showing.
setInterval(() => { if (!srv || expired || quiet()) return; const np = pages(sorted(mode).length); if (np < 2) return; pg = (pg + 1) % np; render(); }, 8000);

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
  if (ld && hasPace) { const dv = pts(ld, k) - tr[M.today]; $('rcs').textContent = `${M.rcs}. ${first(ld.n)} is ${pl(Math.abs(dv), 'point')} ${dv >= 0 ? 'ahead of' : 'behind'} ${M.pc}`; }
  else $('rcs').textContent = M.rcs;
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
    return { t: 'Hot streak', s: 'Most days in a row with an approved upsell', h: `${slideAv(p)}<div><div class="nm">${esc(p.n)}</div><div class="big w"><b>${p[mode].streak}</b><span>days in a row</span></div></div>` }; },
  () => { // places gained since the start of today
    const k = mode, ti = todayIdx(k); if (ti < 1) return null;
    const s = sorted(k), y = list(k).sort((a, b) => (b[k].days[ti - 1] || 0) - (a[k].days[ti - 1] || 0) || a.n.localeCompare(b.n));
    const best = s.map((p) => ({ p, c: y.indexOf(p) - s.indexOf(p) })).sort((a, b) => b.c - a.c)[0]; if (!best || best.c < 1) return null;
    return { t: 'Biggest climber', s: 'Places gained today', h: `${slideAv(best.p)}<div><div class="nm">${esc(best.p.n)}</div><div class="big u"><b>+${best.c}</b><span>${best.c === 1 ? 'place' : 'places'}, now ${ord(s.indexOf(best.p) + 1)}</span></div></div>` };
  },
  () => { const r = races(1)[0]; if (!r) return null;
    return { t: 'Closest race', s: `For ${ord(r.j)} ${MI(mode).cs}`, h: `<div class="duo2">${av(r.b)}${av(r.a)}</div><div><div class="nm">${esc(first(r.b.n))} is ${r.gap === 0 ? 'level with' : pl(r.gap, 'point') + ' behind'} ${esc(first(r.a.n))}</div><div class="tx">One upsell would change it.</div></div>` }; },
  () => { const p = list('w').sort((a, b) => b.w.s5 - a.w.s5)[0]; if (!p || p.w.s5 < 1) return null;
    return { t: 'Most five-star reviews', s: 'This week, 5 points each', h: `${slideAv(p)}<div><div class="nm">${esc(p.n)}</div><div class="big g"><b>${p.w.s5}</b><span>five-star reviews</span></div></div>` }; },
  () => { const f = firstToday(); if (!f) return null; const p = PP[f.id];
    return { t: 'First on the board today', s: 'First approved upsell this morning', h: `${slideAv(p)}<div><div class="nm">${esc(p.n)}</div><div class="big b"><b>${esc(f.time)}</b><span>${f.ap}${f.job ? ', ' + esc(f.job) : ''}</span></div></div>` }; },
  // ---- from Hero HQ (hub_tv_board.hq): always has something, so the card keeps moving on a quiet day ----
  () => ({ t: 'How to earn points', s: 'Upsells also earn +1 for every $100', h: `<div class="earn">${CHIPS.map((c, i) => `<div><b>+${c[0]}</b><span>${esc(EARN[i] || c[1])}</span></div>`).join('')}</div>` }),
  () => { const a = hq().announcement; if (!a || !a.title) return null;
    return { t: 'Announcement', s: [a.author ? 'From ' + a.author : '', a.ts > 1e11 ? monthDay(+a.ts) : ''].filter(Boolean).join(', ') || 'Latest from Hero HQ',
      h: `<div class="ann"><span class="ai">${MEGA}</span><div><div class="nm">${esc(a.title)}</div>${a.body ? `<div class="tx">${esc(a.body)}</div>` : ''}</div></div>` }; },
  ...[0, 1, 2].map((i) => () => { const x = (hq().shouts || [])[i]; if (!x || !x.to) return null;
    const p = who({ staff_id: x.to_id || 'shout-' + x.to, name: x.to });
    return { t: 'Shout-out', s: x.from ? 'From ' + x.from : 'From the team', h: `${slideAv(p).replace('sav', 'sav sm')}<div class="sho"><div class="nm">${esc(x.to)}</div><div class="tx">\u201c${esc(x.reason)}\u201d</div></div>` }; }),
  () => { const u = (hq().upcoming || []).filter((e) => e && e.title && /^\d{4}-\d{2}-\d{2}$/.test(e.date)); if (!u.length) return null;
    return { t: 'Coming up', s: 'The next seven days', h: `<div class="up${u.length === 1 ? ' one' : ''}">${u.map((e) => `<div><b>${esc(dayLabel(e.date))}</b><span>${esc(e.title)}</span></div>`).join('')}</div>` }; }
];
const EARN = ['Approved upsell', 'Five-star review', 'Asked for by name', 'No touch-ups', 'Photo or video', 'Compliment'];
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
  si = (si + 1) % ok.length; const d = ok[si], box = $('slides'), old = box.querySelector('.sl.on');
  if (old) { old.classList.remove('on'); old.classList.add('out'); setTimeout(() => old.remove(), 650); }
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
  const x = MI(mode).secs; odo($('cd-d'), Math.floor(x / 86400), 2); odo($('cd-h'), Math.floor(x % 86400 / 3600), 2); odo($('cd-m'), Math.floor(x % 3600 / 60), 2); odo($('cd-s'), x % 60, 2);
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
    render(); chart(true); clock(); spot();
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
  burst(w, pb); show('win', 5200);
}
function shout(sh) {
  const p = who(sh);
  $('win').classList.remove('gold');
  $('wi').innerHTML = `${p ? `<div class="wav"><span class="ring"></span>${av(p)}</div>` : ''}<div class="k">Shout-out from the managers</div>${p ? `<div class="n">${esc(p.n)}</div>` : ''}<div class="j" style="max-width:1100px">${esc(sh.text)}</div><div class="mv2" style="margin-top:40px">${I.mega.replace('<svg ', '<svg style="color:#8FCBF2" ')}Sent from Hero HQ by a manager</div>`;
  burst($('win'), false); show('win', 6500);
}
function overtake(p, q, place) {
  document.querySelectorAll('.fly').forEach((e) => e.classList.add('gone'));
  const o = $('ovt'), gap = pts(p, mode) - pts(q, mode);
  const card = (x, c, r) => `<div class="pp ${c}">${av(x)}<span class="rk">${r}</span><div class="nm">${esc(x.n)}</div><div class="ps">${pts(x, mode)} pts</div></div>`;
  $('ovt-k').innerHTML = `<span class="kk">${I.pass}Overtake</span><div class="hh">${card(p, 'a', place)}<div class="mid"><i>${I.pass}</i></div>${card(q, 'b', place + 1)}</div><h3>${esc(first(p.n))} passes ${esc(first(q.n))}</h3><p>Now <b>${ord(place)}</b> ${MI(mode).cs}${gap > 0 ? `, ${pl(gap, 'point')} clear` : ''}</p>`;
  o.classList.remove('on', 'go'); void o.offsetWidth; o.classList.add('on');
  clearTimeout(o._g); o._g = setTimeout(() => o.classList.add('go'), 550);
  clearTimeout(o._t); o._t = setTimeout(() => o.classList.remove('on'), 5600);
}
function champion() {
  const c = srv.week.champion_last, p = who(c); if (!p) return false;
  $('ci').innerHTML = `<div class="wav"><span class="cr">${I.crown}</span><span class="ring"></span>${av(p)}</div><div class="k">Champion, week of ${monthDay(dayStart(dayNo(srv.week.start) - 7))}</div><div class="n">${esc(p.n)}</div><div class="j">Top of the board last week</div><div class="pl"><b>${+c.total || 0}</b><span>points</span></div><div class="mv2">A new week starts now. Everyone is back to 0.</div>`;
  burst($('champ'), true); show('champ', 7000); return true;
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
  const foot = s.length > 1 ? (pts(s[0], 'w') > pts(s[1], 'w') ? `Today: <b>${esc(first(s[0].n))}</b> leads by <b>${pl(pts(s[0], 'w') - pts(s[1], 'w'), 'point')}</b>. The week resets Monday.` : `Today: <b>${esc(first(s[0].n))}</b> and <b>${esc(first(s[1].n))}</b> are level at the top. The week resets Monday.`)
    : s.length ? `Today: <b>${esc(first(s[0].n))}</b> leads. The week resets Monday.` : 'Today: the first approved upsell takes the lead.';
  return `<div class="d">${esc(date)}</div><h2>Good work ${when}, crew</h2>
   <div class="cols"><div class="col"><small>Top seller</small>${top ? `<div class="who"><div class="wv"><span class="ring"></span>${av(top.p)}</div><div><b>${esc(top.p.n)}</b><div class="sub">${tu ? pl(tu, 'upsell') + ' approved, ' : ''}${pl(top.v, 'point')}</div></div></div>` : '<div class="sub" style="margin-top:20px">Nobody on the board</div>'}</div>
   <div class="col"><small>Upsells approved</small><div class="big">${n(L.ups)}</div><div class="sub">${pl(L.ups.reduce((a, e) => a + (+e.points || 0), 0), 'point')} for the crew</div></div>
   <div class="col"><small>New five-star reviews</small><div class="big">${n(L.rev)}</div><div class="sub">${pl(L.rev.length * 5, 'point')} for the crew</div></div></div>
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
    if (!nightOn) { nightOn = true; for (let i = Q.length - 1; i >= 0; i--) if (Q[i].t === 'ev' || Q[i].t === 'cheer') Q.splice(i, 1); show('night', 0); }
  } else if (nightOn) { nightOn = false; $('night').classList.remove('on'); }
}
function setFresh(on) {
  if (on) {
    $('fr').innerHTML = freshHtml();
    const c = srv.week.champion_last, p = who(c);
    $('frc').style.display = p ? '' : 'none';
    $('frc').innerHTML = p ? `${av(p)}<div><small>Last week's champion</small><b>${esc(p.n)}, ${pl(+c.total || 0, 'point')}</b></div>` : '';
    if (!freshOn) { freshOn = true; show('fresh', 0); }
  } else if (freshOn) { freshOn = false; $('fresh').classList.remove('on'); }
}
function cheers(p, n) {
  const k = mode, s = sorted(k), i = s.indexOf(p);
  tick.push({ n: p.n, ms: `got ${pl(n, 'cheer')} from the crew`, icon: I.heart }); ticker();
  if (i < 0) return;
  if (i >= 3) { const page = Math.floor((i - 3) / 5); if (page !== pg) { pg = page; render(); } }
  const el = i < 3 ? EL[p.id].c : EL[p.id].r, row = i >= 3;
  const b = document.createElement('div'); b.className = 'cbadge'; b.innerHTML = `${I.heart}${pl(n, 'cheer')} from the crew`; if (row) b.style.top = '-54px';
  el.appendChild(b); setTimeout(() => b.remove(), 3700);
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
  busy = true;
  const rows = s.slice(0, 5).map((p) => `<div class="hrow">${((r) => r.t ? `<span class="r t">T-${r.r}</span>` : `<span class="r">${r.r}</span>`)(rankOf(p, 'w', s))}${av(p)}<span class="n">${esc(p.n)}</span><span class="bar"><i style="width:${pts(s[0], 'w') ? pts(p, 'w') / pts(s[0], 'w') * 100 : 0}%"></i></span><span class="p">${pts(p, 'w')}</span></div>`).join('');
  const rc = races(3);
  const steps = [
    [L.label, `<div class="ri" style="width:auto">${recapHtml()}</div>`],
    ['This week', `<h2>This week's standings</h2><div class="sb">${MI('w').secs > 0 ? 'Resets Monday. ' : ''}Points this week come from:</div><div class="rules">${CHIPS.map((c) => `<span><b>${c[0]}</b> ${esc(c[1])}</span>`).join('')}</div><div style="margin-top:34px">${rows || '<div class="sb">Everyone starts at 0 this week. The first approved upsell takes the lead.</div>'}</div>`],
    ['Races to watch', `<h2>Races to watch today</h2><div class="sb">${rc.length ? 'One upsell changes each of these.' : 'Races start with the first approved upsells.'}</div><div class="races">${rc.map((r) => `<div class="race"><div class="duo2">${av(r.b)}${av(r.a)}</div><b>${esc(first(r.b.n))} vs ${esc(first(r.a.n))}</b><span>For ${ord(r.j)} place</span><div class="g">${r.gap === 0 ? 'Level' : r.gap}<small>${r.gap === 0 ? 'on points' : r.gap === 1 ? 'point apart' : 'points apart'}</small></div></div>`).join('')}</div>`]];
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
  fly(+e.points || 0, tgt, () => {
    render();
    const el = to < 3 ? EL[p.id].c : EL[p.id].r; el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 1800);
    evCount++;
    let wait = 900;
    if (!quiet()) {
      if (from >= 0 && to < from && !pb) { setTimeout(() => overtake(p, sb[to], to + 1), 500); wait = 1200; }
      else if (pb || evCount % 3 === 0 || (from >= 0 && from - to >= 2)) { setTimeout(() => winMoment(p, e, fromW, sorted('w').indexOf(p), pb), 700); wait = 1400; }
    }
    setTimeout(() => idle(done), wait);
  });
}
function idle(done) { if (busy || $('ovt').classList.contains('on')) setTimeout(() => idle(done), 300); else setTimeout(done, 600); }

// The queue: events and cheers wait for the moment gate; huddles and shout-outs wait for any pop-up to finish.
function later() { clearTimeout(pumpT); pumpT = setTimeout(pump, 300); }
function pump() {
  if (running || !Q.length || expired) return;
  const it = Q[0], ok = it.t === 'ev' || it.t === 'cheer' ? !quiet() : cmdGate();
  if (!ok) return later();
  Q.shift(); running = true;
  const done = () => { running = false; if (!Q.length && srv) { load(); render(); } pump(); };
  try {
    if (it.t === 'ev') playEvent(it.e, done);
    else if (it.t === 'cheer') { if (PP[it.id]) cheers(PP[it.id], it.n); setTimeout(done, 2400); }
    else if (it.t === 'huddle') huddle(done);
    else if (it.t === 'shout') { shout(it.s); setTimeout(done, 6600); }
    else if (it.t === 'champ') { if (champion()) setTimeout(done, 7100); else done(); }
    else done();
  } catch (err) { flying = false; done(); }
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
  }
  if (!firstTime && !Q.length && !running) render();
  pump();
}
function expire() {
  expired = true; clearTimeout(pollT); clearTimeout(pumpT); Q.length = 0; hT.forEach(clearTimeout);
  document.documentElement.classList.add('expired');
  $('pod').innerHTML = ''; $('rows').innerHTML = ''; $('mq').innerHTML = ''; $('slides').innerHTML = ''; $('ch').innerHTML = '';
  Object.keys(EL).forEach((k) => delete EL[k]); Object.keys(PP).forEach((k) => delete PP[k]);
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
    take(b);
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
const b64u = (u8) => btoa(String.fromCharCode.apply(null, Array.from(u8))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha256hex(t) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, '0')).join(''); }
function pair() {
  expire();
  document.documentElement.classList.add('pairing');
  $('expired').classList.remove('on'); $('pair').classList.add('on');
  try { localStorage.removeItem(KEY); } catch (e) {}
  if (!prKey) { const r = new Uint8Array(32); crypto.getRandomValues(r); prKey = b64u(r); }
  newCode();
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
    prCode = j.code; showCode(prCode); prWait('Waiting for a manager');
    prEnds = Date.now() + Math.max(60, (j.expires_in || 600) - 20) * 1000;
    prT = setTimeout(newCode, prEnds - Date.now());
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
        store.set(KEY, prKey); clearTimeout(prT); clearInterval(prTick);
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
  // An old link (tv.html#<code>) still works; otherwise the key this TV was connected with; otherwise pair.
  try { code = decodeURIComponent(location.hash.slice(1)).trim(); } catch (e) { code = ''; }
  if (!code) code = store.get(KEY) || '';
  if (!code || code.length > 200) { pair(); return; }
  poll();
}
start();
})();
