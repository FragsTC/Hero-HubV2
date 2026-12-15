// Time off: requests, PTO balances and the company calendar. Stored in Supabase (hub_time_off_requests,
// hub_time_off_balances, hub_calendar_events) and kept live: any change reloads every open PTO screen.

// ── CONFIG ──────────────────────────────────
const DB = window.HubDB;

// ── State ────────────────────────────────────
let allRequests     = [];
let ptoBalances     = {};
// Everyone on the staff list, filled in from the database once signed in. A request or balance is about a person by
// staff_id (their login's user_id); names are only for display and always come from the staff list, so renaming
// someone keeps their requests and balance. TEAM_MEMBERS (active names) is kept for older callers.
const TEAM_MEMBERS   = [];
const TEAM_STAFF     = []; // active staff: { id, name }
const ALL_STAFF      = []; // everyone, active or not, for names on older records
const DEFAULT_ANNUAL_PTO_HOURS = 40; // handbook: 5 days a year
let selectedDates   = new Set(); // multiple dates
const pendingCancels = new Map(); // request id -> { timer, commit }: cancels waiting out their Undo time
let calYear, calMonth, currentEmployee = "", currentStaffId = "", currentTab = "pending";
const today = new Date();
loadLocalPtoBalances();
calYear  = today.getFullYear();
calMonth = today.getMonth();

// ── Live data ────────────────────────────────
function afterRequestsChanged() {
  setSyncStatus(true);
  teamInvalidate();
  renderBothCalendars();
  renderMyRequests();
  if (typeof renderPtoBalances === "function") renderPtoBalances();
  if (document.getElementById("view-manager").classList.contains("active")) renderManagerView();
  paintReviewBadge();
  if (typeof window.employeeDashboardLoad === "function") window.employeeDashboardLoad();
  if (typeof window.hh54RenderManagerCommandCenter === "function") window.hh54RenderManagerCommandCenter();
  if (typeof window.hhUpdateTeamToday === "function") window.hhUpdateTeamToday();
  if (document.getElementById("admin") && document.getElementById("admin").classList.contains("active") && typeof window.adminDashboardLoad === "function") window.adminDashboardLoad();
}

async function loadRequests() {
  const res = await DB.client.from("hub_time_off_requests").select("id, status, data, created_at").order("created_at", { ascending: false });
  if (res.error) throw res.error;
  allRequests = (res.data || []).map(r => {
    const d = r.data || {};
    // Older requests have only a name: match it to the staff list when exactly one person has it.
    const sid = d.staff_id || staffIdByName(d.employee);
    // A sick day is its own state, "sick": out for the day, but never PTO (PTO counts only approved and pending).
    const status = d.type === "sick" ? (r.status === "approved" ? "sick" : "") : r.status;
    return { ...d, staff_id: sid || "", employee: staffName(sid, d.employee), id: r.id, status, submittedTs: Date.parse(r.created_at) };
  }).filter(r => r.status);
  // Staff can read only their own requests; everyone else's approved time off comes from hub_team_time_off
  // (names and dates only, sick shown as plain "off"), so the team counts and calendars still work.
  if (!isTimeOffManager()) {
    try {
      const t = new Date(), iso = d => d.toISOString().slice(0, 10);
      const from = iso(new Date(t.getTime() - 35 * 864e5)), to = iso(new Date(t.getTime() + 360 * 864e5));
      const tr = await DB.client.rpc("hub_team_time_off", { p_from: from, p_to: to });
      if (tr && !tr.error && Array.isArray(tr.data)) {
        const mine = new Set(allRequests.map(r => r.id));
        tr.data.forEach(x => {
          if (x.kind !== "off" || mine.has(x.ref) || (x.staff_id && x.staff_id === myStaffId())) return;
          const dates = (x.dates || []).map(String);
          allRequests.push({ id: "team-" + x.ref, teamOnly: true, staff_id: x.staff_id || "", employee: staffName(x.staff_id, x.name), status: "approved", dates, date: dates[0], hours: dates.length * 8, note: "" });
        });
      }
    } catch (e) { console.warn("Hero HQ: team time off unavailable", e); }
  }
  afterRequestsChanged();
}

async function loadBalances() {
  ptoBalances = await DB.getMap("hub_time_off_balances");
  afterBalancesChanged();
}

async function loadTeam() {
  try {
    const staff = await DB.staff();
    ALL_STAFF.splice(0, ALL_STAFF.length, ...staff.map(x => ({ id: x.user_id, name: x.display_name || (x.email || "").split("@")[0] || "Staff", active: !!x.active, role: String(x.role || "").toLowerCase() })));
    const active = ALL_STAFF.filter(x => x.active).sort((a,b) => a.name.localeCompare(b.name));
    TEAM_STAFF.splice(0, TEAM_STAFF.length, ...active);
    TEAM_MEMBERS.splice(0, TEAM_MEMBERS.length, ...active.map(x => x.name));
    if (typeof window.hhUpdateTeamToday === "function") window.hhUpdateTeamToday();
  } catch(e) { console.warn("Hero HQ: staff list unavailable", e); }
  renderEmployeePicker();
}

// Who the request is for. Field techs (and everyone but managers) only ever ask for themselves, so they see their own
// name, fixed; the database files it under them whatever is sent. Managers pick "On behalf of", starting with
// themselves.
function renderEmployeePicker() {
  const sel = document.getElementById("emp-select");
  if (!sel) return;
  const label = document.querySelector('label[for="emp-select"]');
  const me = myStaffId();
  const forRow = document.getElementById("to-for-row");
  if (forRow) forRow.hidden = !isTimeOffManager();
  // Reviewing requests is a manager's job; everyone else has only Request time off up top.
  document.querySelectorAll(".timeoff-manager-shortcut").forEach(b => { b.hidden = !isTimeOffManager(); });
  if (isTimeOffManager()) {
    if (label) label.textContent = "For";
    const keep = staffById(sel.value) ? sel.value : me;
    const list = TEAM_STAFF.some(x => x.id === me) || !me ? TEAM_STAFF : [{ id: me, name: staffName(me, window.authUser && authUser.username) }, ...TEAM_STAFF];
    sel.innerHTML = list.map(x => `<option value="${escapeHtml(x.id)}">${escapeHtml(x.name)}${x.id === me ? " (you)" : ""}</option>`).join("");
    sel.value = keep;
    sel.disabled = false;
  } else {
    if (label) label.textContent = "Your name";
    sel.innerHTML = me ? `<option value="${escapeHtml(me)}">${escapeHtml(staffName(me, window.authUser && authUser.username))}</option>` : '<option value="">Sign in to request time off</option>';
    sel.value = me;
    sel.disabled = true;
  }
  window.onEmployeeChange();
}

let timeOffLive = false;
async function startTimeOff() {
  if (timeOffLive || !window.authUser) return;
  timeOffLive = true;
  const safe = fn => () => fn().catch(e => { console.error(e); setSyncStatus(false); });
  await safe(loadTeam)();
  await Promise.all([safe(loadRequests)(), safe(loadBalances)(), safe(loadCompanyEventsFromDb)()]);
  let t1 = null, t2 = null;
  DB.subscribe("hub_time_off_requests", () => { clearTimeout(t1); t1 = setTimeout(safe(loadRequests), 250); });
  DB.subscribe("hub_time_off_balances", () => { clearTimeout(t2); t2 = setTimeout(safe(loadBalances), 250); });
  let t3 = null;
  DB.subscribe("hub_calendar_events", () => { clearTimeout(t3); t3 = setTimeout(safe(loadCompanyEventsFromDb), 250); });
}
window.hhStartTimeOff = startTimeOff;

function afterBalancesChanged() {
  renderPtoBalances();
  renderMyRequests();
  if (document.getElementById("view-manager").classList.contains("active")) renderManagerView();
  if (typeof window.hh54RenderManagerCommandCenter === "function") window.hh54RenderManagerCommandCenter();
}

function setSyncStatus(online) {
  const dot = document.getElementById("sync-dot");
  const lbl = document.getElementById("sync-label");
  dot.className = "sync-dot" + (online ? "" : " offline");
  lbl.textContent = online ? "Live — synced across all devices" : "Offline — check your connection";
}

// ── Helpers ──────────────────────────────────
function dateKey(y,m,d) {
  return `${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
}
function fmtDate(dk) {
  const [y,m,d] = dk.split("-").map(Number);
  return new Date(y,m-1,d).toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"});
}
function fmtDateYear(dk) {
  const [y,m,d] = dk.split("-").map(Number);
  return new Date(y,m-1,d).toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",year:"numeric"});
}
function fmtDateFull(dk) {
  const [y,m,d] = dk.split("-").map(Number);
  return new Date(y,m-1,d).toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});
}
function escapeHtml(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[ch]));
}
// Older balances were saved under a slug of the person's name; still read as a fallback.
function employeeKey(name) {
  return String(name||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "unknown";
}
function myStaffId() { return (window.authUser && authUser.uid) || ""; }
function isTimeOffManager() { return ["admin","manager"].includes(String((window.authUser && authUser.role) || "").toLowerCase()); }
function staffById(id) { return id ? (ALL_STAFF.find(x => x.id === id) || null) : null; }
// Who decides what (the database enforces the same rules: hub_private.time_off_rules, migration
// 20261213120000_timeoff_approval_rules). An admin is the approver: what an admin files is approved at once, and an
// admin decides anyone's request. A manager decides field techs' (and sales') requests, never their own or another
// manager's or admin's. Sick days are a manager's mark, not a request, so nobody approves them.
function myRole() { return String((window.authUser && authUser.role) || "").toLowerCase(); }
function isTimeOffAdmin() { return myRole() === "admin"; }
function staffRole(id) { const s = staffById(id); return s ? s.role || "" : ""; }
function canDecide(r) {
  if (!r || r.teamOnly || isSick(r)) return false;
  const me = myRole();
  if (me === "admin") return true;
  if (me !== "manager") return false;
  if (r.staff_id && r.staff_id === myStaffId()) return false;
  return !["admin", "manager"].includes(staffRole(r.staff_id));
}
// Pending requests this person can approve or decline (the Review counts and the "Waiting on you" list).
function waitingOnMe() { return allRequests.filter(r => r.status === "pending" && !pendingCancels.has(r.id) && canDecide(r)); }
// Why a pending request has no Approve / Decline here.
function adminDecidesText(r) { return r && r.staff_id && r.staff_id === myStaffId() ? "Waiting on an admin" : "An admin decides"; }
// Weekends are off: never picked, never counted (the database drops them too).
function isWeekendKey(dk) { const [y, m, d] = String(dk).split("-").map(Number); return new Date(y, m - 1, d).getDay() % 6 === 0; }
// The person's current name, or the name saved on the record if they aren't on the staff list.
function staffName(id, fallback) { const s = staffById(id); return (s && s.name) || fallback || ""; }
function staffIdByName(name) {
  const n = String(name || "").trim().toLowerCase();
  if (!n) return "";
  const hits = ALL_STAFF.filter(x => x.name.trim().toLowerCase() === n);
  return hits.length === 1 ? hits[0].id : "";
}
// A person's balance record: the one saved under their staff_id, or (older) under their name; the newest wins.
function balanceRecord(staffId, fallbackName) {
  const nameKey = employeeKey(staffName(staffId, fallbackName));
  const rows = Object.keys(ptoBalances).filter(k => {
    const b = ptoBalances[k] || {};
    if (staffId) return k === staffId || b.staff_id === staffId || (!b.staff_id && k === nameKey);
    return !b.staff_id && k === nameKey;
  }).map(k => ptoBalances[k]);
  rows.sort((a,b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  return rows[0] || {};
}
function requestDates(r) {
  return Array.isArray(r.dates) ? r.dates : (r.date ? [r.date] : []);
}
function requestHours(r) {
  const n = requestDates(r).length || 1;
  return Number(r.hours || (n * 8));
}
function getAnnualHours(staffId, fallbackName) {
  const rec = balanceRecord(staffId, fallbackName);
  return Number(rec.annualHours != null && rec.annualHours !== "" ? rec.annualHours : DEFAULT_ANNUAL_PTO_HOURS);
}
// A person's balance, by staff_id; fallbackName covers older requests whose name matches nobody on the staff list.
function getPtoBalance(staffId, fallbackName) {
  const emp = staffName(staffId, fallbackName);
  const annual = getAnnualHours(staffId, fallbackName);
  // A cancel waiting out its Undo time no longer counts.
  const employeeRequests = allRequests.filter(r => (staffId ? r.staff_id === staffId : (!r.staff_id && r.employee === fallbackName)) && !pendingCancels.has(r.id));
  const used = employeeRequests.filter(r => r.status === "approved" || (r.status === "sick" && r.usePto)).reduce((sum,r)=>sum+requestHours(r),0);
  const pending = employeeRequests.filter(r => r.status === "pending").reduce((sum,r)=>sum+requestHours(r),0);
  return { employee: emp, annual, used, pending, available: Math.max(0, annual - used - pending), remainingAfterApproved: Math.max(0, annual - used) };
}
function loadLocalPtoBalances() {
  try {
    const raw = localStorage.getItem("heroHubPtoBalances");
    if (!raw) return;
    const saved = JSON.parse(raw);
    Object.keys(saved || {}).forEach(key => {
      if (!ptoBalances[key]) ptoBalances[key] = saved[key];
    });
  } catch(e) { console.warn("Local PTO balance load skipped", e); }
}
function saveLocalPtoBalance(staffId, annualHours) {
  const key = staffId;
  const rec = { staff_id: staffId, employee: staffName(staffId), annualHours, localOnly: true, updatedAt: Date.now(), updatedAtLocal: new Date().toISOString() };
  ptoBalances[key] = { ...(ptoBalances[key] || {}), ...rec };
  try {
    const raw = localStorage.getItem("heroHubPtoBalances");
    const saved = raw ? JSON.parse(raw) : {};
    saved[key] = rec;
    localStorage.setItem("heroHubPtoBalances", JSON.stringify(saved));
  } catch(e) { console.warn("Local PTO balance save skipped", e); }
}
// Asking for "approved" means "out that day", which includes people out sick.
function withSick(statuses){ return statuses && statuses.includes("approved") && !statuses.includes("sick") ? statuses.concat("sick") : statuses; }
function isSick(r){ return r && r.status === "sick"; }
function requestMeta(r){ return isSick(r) ? (r.usePto ? `Out sick, ${requestHours(r)} hrs PTO` : "Out sick") : `${requestHours(r)} hrs`; }
function sickDaysThisYear(staffId){
  const y = String(new Date().getFullYear());
  return allRequests.filter(r => isSick(r) && r.staff_id === staffId).reduce((n, r) => n + requestDates(r).filter(dk => dk.slice(0, 4) === y).length, 0);
}
function requestsForDate(dk, statuses) {
  statuses = withSick(statuses);
  return allRequests.filter(r => requestDates(r).includes(dk) && (!statuses || statuses.includes(r.status)));
}

// ── Calendar ─────────────────────────────────
function getDayStatuses(y,m) {
  const map = {};
  allRequests.forEach(r => {
    const dates = requestDates(r);
    dates.forEach(dk => {
      const [ry,rm,rd] = dk.split("-").map(Number);
      if (ry===y && rm===m+1) {
        if (!map[rd]) map[rd] = [];
        map[rd].push(r.status);
      }
    });
  });
  const result = {};
  Object.keys(map).forEach(d => {
    const s = map[d];
    if (s.includes("approved"))     result[d] = "approved";
    else if (s.includes("sick"))    result[d] = "sick";
    else if (s.includes("pending")) result[d] = "pending";
    else                            result[d] = "denied";
  });
  return result;
}

function renderCalendar(gridId, labelId, selectable, managerView) {
  const el  = document.getElementById(gridId);
  const lbl = document.getElementById(labelId);
  const MONTHS = ["January","February","March","April","May","June",
                  "July","August","September","October","November","December"];
  lbl.textContent = `${MONTHS[calMonth]} ${calYear}`;
  el.innerHTML = "";
  ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].forEach(d => {
    const c = document.createElement("div"); c.className="cal-dow"; c.textContent=d; el.appendChild(c);
  });
  const firstDay    = new Date(calYear,calMonth,1).getDay();
  const daysInMonth = new Date(calYear,calMonth+1,0).getDate();
  const statuses    = getDayStatuses(calYear,calMonth);
  const todayStart  = new Date(today.getFullYear(),today.getMonth(),today.getDate());

  for (let i=0;i<firstDay;i++) {
    const e=document.createElement("div"); e.className="cal-day empty"; el.appendChild(e);
  }
  for (let d=1;d<=daysInMonth;d++) {
    const cell   = document.createElement("div"); cell.className="cal-day";
    const dk     = dateKey(calYear,calMonth,d);
    const isToday = (d===today.getDate()&&calMonth===today.getMonth()&&calYear===today.getFullYear());
    const isPast  = new Date(calYear,calMonth,d) < todayStart;
    const status  = statuses[d];

    if (isToday && !status) cell.classList.add("today");
    if (status==="approved") {
      cell.classList.add("approved");
      if (!managerView) { const ev=document.createElement("span"); ev.className="cal-event is-approved"; ev.textContent="Off"; cell.appendChild(ev); }
    } else if (status==="sick") {
      cell.classList.add("approved","sick");
      if (!managerView) { const ev=document.createElement("span"); ev.className="cal-event is-sick"; ev.textContent="Sick"; cell.appendChild(ev); }
    } else if (status==="pending") {
      cell.classList.add("pending");
      if (!managerView) { const ev=document.createElement("span"); ev.className="cal-event is-pending"; ev.textContent="Pending"; cell.appendChild(ev); }
    }

    if (managerView) {
      const dayReqs = requestsForDate(dk, ["approved","pending"]);
      if (dayReqs.length) {
        cell.classList.add("selectable");
        const count=document.createElement("small");
        count.className="cal-event"+(dayReqs.some(r=>r.status==="pending")?" is-pending":" is-approved");
        count.textContent=dayReqs.length+" off"; count.dataset.n=dayReqs.length;
        cell.appendChild(count);
      }
      cell.onclick = () => renderTeamDayDetail(dk);
    } else if (!managerView && (status==="approved" || status==="sick")) {
      cell.classList.add("blocked");
    } else if (!isPast && selectable && status!=="approved" && status!=="sick" && !isWeekendKey(dk)) {
      cell.classList.add("selectable");
      cell.onclick = () => toggleDate(dk);
    }

    // Company events and weather calls on the day (the dashboard's Company calendar shows the same).
    let dayEvs = [];
    try { dayEvs = eventsForDate(dk); } catch(e) {} // the event list may not be set up yet on the first draw
    if (dayEvs.length) {
      const wx = dayEvs.filter(e => e.type === "weather")[0], other = dayEvs.filter(e => e.type !== "weather");
      const tag = document.createElement("small");
      tag.className = "cal-event " + (wx ? "is-wx" : "is-company");
      tag.textContent = wx ? (wx.scope === "delay" ? "Late start" : "Weather") : (other[0].title || "Event");
      tag.title = dayEvs.map(e => e.title || "Event").join(", ");
      cell.appendChild(tag);
    }
    if (selectedDates.has(dk)) cell.classList.add("selected");
    if (dk === lastToggled) cell.classList.add("pop");
    if (new Date(calYear,calMonth,d).getDay() % 6 === 0) cell.classList.add("weekend");

    const num=document.createElement("span"); num.textContent=d;
    cell.insertBefore(num,cell.firstChild);
    el.appendChild(cell);
  }
}

function renderBothCalendars() {
  renderPicker();
  if (document.getElementById("cal-grid-mgr"))
    renderCalendar("cal-grid-mgr","cal-month-label-mgr",false,true);
  if (calSlide) {
    ["cal-grid","cal-grid-mgr"].forEach(id => { const g=document.getElementById(id); if(!g || !g.offsetParent) return; g.classList.remove("slide-l","slide-r"); void g.offsetWidth; g.classList.add(calSlide>0?"slide-l":"slide-r"); });
    calSlide = 0;
  }
}

let calSlide = 0, lastToggled = "";
window.changeMonth = function(dir) {
  calSlide = dir;
  calMonth += dir;
  if (calMonth>11){calMonth=0;calYear++;}
  if (calMonth<0) {calMonth=11;calYear--;}
  renderBothCalendars();
};

// ── Request picker (the month in the Request time off dialog) ──
// Days are for the person in "For": their pending, approved or sick days and company holidays show as tinted days
// with a status dot and can't be picked; past days and weekends can't either (a drag across a weekend picks only the
// weekdays, 8 hrs each). Tap a day to add or remove it, or drag across a run of days (horizontal drags on touch; a
// vertical swipe still scrolls the sheet).
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const HOURS_PER_DAY = 8;
function holidayOn(dk) { try { return eventsForDate(dk).find(e => String(e.type || "").toLowerCase() === "holiday") || null; } catch(e) { return null; } }
function myRequestsOn(dk) { return currentStaffId ? allRequests.filter(r => r.staff_id === currentStaffId && r.status !== "denied" && !pendingCancels.has(r.id) && requestDates(r).includes(dk)) : []; }
// "appr", "sick", "pend", "hol" or "" for the person in For.
function pickerDayState(dk) {
  const mine = myRequestsOn(dk);
  if (mine.some(r => r.status === "approved")) return "appr";
  if (mine.some(r => r.status === "sick")) return "sick";
  if (mine.some(r => r.status === "pending")) return "pend";
  return holidayOn(dk) ? "hol" : "";
}
function dayBlocked(dk) { return dk < todayKey() || isWeekendKey(dk) || !!pickerDayState(dk); }
const STATE_WORDS = { appr: "Approved time off", sick: "Out sick", pend: "Pending request", hol: "Company holiday" };
function renderPicker() {
  const el = document.getElementById("cal-grid"), lbl = document.getElementById("cal-month-label");
  if (!el) return;
  if (lbl) lbl.textContent = `${MONTH_NAMES[calMonth]} ${calYear}`;
  const first = new Date(calYear, calMonth, 1).getDay(), n = new Date(calYear, calMonth + 1, 0).getDate(), tk = todayKey();
  const keyOf = d => { if (d < 1 || d > n) return ""; const dk = dateKey(calYear, calMonth, d), st = pickerDayState(dk); return st === "hol" ? "" : (st || (selectedDates.has(dk) ? "sel" : "")); };
  let h = ["S","M","T","W","T","F","S"].map(x => `<div class="to-dow" aria-hidden="true">${x}</div>`).join("");
  for (let i = 0; i < first; i++) h += `<div class="to-d is-empty" aria-hidden="true"></div>`;
  for (let d = 1; d <= n; d++) {
    const dk = dateKey(calYear, calMonth, d), wd = (first + d - 1) % 7, st = pickerDayState(dk), sel = !st && selectedDates.has(dk) && !isWeekendKey(dk);
    const cls = ["to-d"], key = keyOf(d), past = dk < tk;
    const wk = wd % 6 === 0;
    if (wk) cls.push("is-wk");
    if (past) cls.push("is-past");
    if (dk === tk) cls.push("is-today");
    if (st) cls.push("is-st", "is-" + st);
    if (sel) cls.push("is-sel");
    if (key) {
      const prev = wd !== 0 && keyOf(d - 1) === key, next = wd !== 6 && keyOf(d + 1) === key;
      if (prev || next) { cls.push("is-run"); if (!prev) cls.push("is-run-s"); if (!next) cls.push("is-run-e"); }
    }
    let tip = "";
    if (st === "hol") tip = `${holidayOn(dk).title || "Holiday"} (company holiday)`;
    else if (st) { const r = myRequestsOn(dk)[0]; tip = STATE_WORDS[st] + (r && r.note ? `: ${r.note}` : ""); }
    if (wk && !st && !tip) tip = "Weekend (not a workday)";
    const aria = fmtDateFull(dk) + (st ? `, ${STATE_WORDS[st]}` : past ? ", past" : wk ? ", weekend" : "");
    h += `<button type="button" class="${cls.join(" ")}" data-dk="${dk}"${st || past || wk ? ' aria-disabled="true"' : ""} aria-pressed="${sel}" aria-label="${escapeHtml(aria)}"${tip ? ` title="${escapeHtml(tip)}"` : ""}><b>${d}</b></button>`;
  }
  el.innerHTML = h;
}

let dragMode = null;
function setPicked(dk, on) {
  if (!dk || dayBlocked(dk) || selectedDates.has(dk) === on) return;
  if (on) selectedDates.add(dk); else selectedDates.delete(dk);
  renderPicker(); renderChips(); checkSubmitEnabled();
}
function toggleDate(dk) { setPicked(dk, !selectedDates.has(dk)); }
function wirePicker() {
  const grid = document.getElementById("cal-grid");
  if (!grid || grid.dataset.wired) return;
  grid.dataset.wired = "1";
  const dayAt = (x, y) => { const t = document.elementFromPoint(x, y); const b = t && t.closest && t.closest(".to-d[data-dk]"); return b && grid.contains(b) ? b : null; };
  grid.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const b = e.target.closest(".to-d[data-dk]"); if (!b || b.getAttribute("aria-disabled")) return;
    // Touch captures the pointer on the first day; let go so the drag can reach the next ones.
    try { if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId); } catch(err) {}
    dragMode = selectedDates.has(b.dataset.dk) ? "off" : "on";
    setPicked(b.dataset.dk, dragMode === "on");
  });
  grid.addEventListener("pointermove", e => { if (!dragMode) return; const b = dayAt(e.clientX, e.clientY); if (b) setPicked(b.dataset.dk, dragMode === "on"); });
  const stop = () => { dragMode = null; };
  window.addEventListener("pointerup", stop); window.addEventListener("pointercancel", stop);
  // Keyboard (Enter / Space) arrives as a click with no pointer.
  grid.addEventListener("click", e => { if (e.detail !== 0) return; const b = e.target.closest(".to-d[data-dk]"); if (b) toggleDate(b.dataset.dk); });
}

function renderChips() {
  const container = document.getElementById("chips-container");
  const countEl   = document.getElementById("selected-count");
  if (!container) return;
  const sorted = [...selectedDates].sort();
  const ic = (n, z) => (window.hhIcon ? window.hhIcon(n, z) : "×");
  container.innerHTML = sorted.length ? sorted.map(dk => `<div class="to-picked-row"><span>${fmtDate(dk)}</span><em>${HOURS_PER_DAY} hrs</em><button type="button" data-rm="${dk}" aria-label="Remove ${escapeHtml(fmtDate(dk))}">${ic("x", 18)}</button></div>`).join("")
    : `<div class="to-picked-empty">Pick days on the calendar.</div>`;
  container.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { selectedDates.delete(b.dataset.rm); renderPicker(); renderChips(); checkSubmitEnabled(); });
  const n = sorted.length, hrs = n * HOURS_PER_DAY;
  if (countEl) countEl.innerHTML = n ? `<b>${n} day${n > 1 ? "s" : ""}</b>, ${hrs} hrs` : "No days picked";
  renderAlsoOff();
  const after = document.getElementById("to-after");
  if (after) {
    const left = currentStaffId ? getPtoBalance(currentStaffId).available - hrs : 0;
    after.hidden = !currentStaffId;
    after.innerHTML = `<span>Left after this request</span><b class="${left < 0 ? "is-over" : ""}">${left} hrs</b>`;
  }
}


// Handbook rules for PTO: request it 2 weeks ahead, and it's available after 90 days. They warn, they don't block:
// the request carries the flags and a manager can still approve it (the override).
function hireDateFor(staffId){
  const list = window.empProfileData || [];
  // A login without a profile shows up too (no hire date), so take the matching entry that has one.
  const p = list.find(x => x && (x.staffId === staffId || x.userId === staffId || x.id === "login-" + staffId) && /^\d{4}-\d{2}-\d{2}$/.test(x.hireDate || ""));
  return p ? p.hireDate : "";
}
function addDaysKey(k, n){ const d = new Date(k + "T12:00:00"); d.setDate(d.getDate() + n); return dateKey(d.getFullYear(), d.getMonth(), d.getDate()); }
function requestFlags(staffId, dates){
  const first = [...dates].sort()[0]; if (!first) return [];
  const flags = [];
  if (first < addDaysKey(todayKey(), 14)) flags.push("short_notice");
  const hire = hireDateFor(staffId);
  if (hire && first < addDaysKey(hire, 90)) flags.push("before_90_days");
  return flags;
}
const FLAG_TEXT = { short_notice: "Short notice", before_90_days: "Before 90 days" };
function renderRequestWarnings(){
  let box = document.getElementById("req-warnings");
  const chips = document.getElementById("chips-container");
  if (!box && chips) { box = document.createElement("div"); box.id = "req-warnings"; box.className = "req-warnings"; box.setAttribute("role", "status"); chips.insertAdjacentElement("afterend", box); }
  if (!box) return;
  const flags = currentStaffId ? requestFlags(currentStaffId, selectedDates) : [];
  const hire = hireDateFor(currentStaffId);
  const lines = [];
  const admin = isTimeOffAdmin();
  if (flags.includes("short_notice")) lines.push(admin ? "Less than 2 weeks’ notice. The handbook asks for 2 weeks." : "Less than 2 weeks’ notice. The handbook asks for 2 weeks. You can still send it, and a manager decides.");
  if (flags.includes("before_90_days")) lines.push(admin ? `PTO starts after 90 days (from ${fmtDate(addDaysKey(hire, 90))}).` : `PTO starts after 90 days (from ${fmtDate(addDaysKey(hire, 90))}). You can still send it, and a manager decides.`);
  const over = overBalanceHours();
  if (over > 0) lines.push(isTimeOffAdmin() ? `This is ${over} hrs more than ${currentStaffId === myStaffId() ? "you have" : `${currentEmployee} has`} left.`
    : `This is ${over} hrs more than ${currentStaffId === myStaffId() ? "you have" : `${currentEmployee} has`} left. You can still send it, and a manager decides whether to allow it.`);
  // Who decides, when it isn't the usual "a manager".
  if (selectedDates.size && admin) lines.push("You’re an admin, so this is approved as soon as you add it.");
  else if (selectedDates.size && myRole() === "manager" && ["admin", "manager"].includes(staffRole(currentStaffId))) lines.push(`An admin approves ${currentStaffId === myStaffId() ? "your" : `${currentEmployee}’s`} time off. Managers can’t approve their own.`);
  box.innerHTML = lines.map(l => `<p>${escapeHtml(l)}</p>`).join("");
  box.hidden = !lines.length;
}
// Hours the picked days go past the PTO left (0 when they fit). Managers may allow it, so it warns and asks; it never blocks.
function overBalanceHours() {
  if (!currentStaffId || !selectedDates.size) return 0;
  return Math.max(0, selectedDates.size * HOURS_PER_DAY - getPtoBalance(currentStaffId).available);
}
function checkSubmitEnabled() {
  renderRequestWarnings();
  const ok = currentStaffId && selectedDates.size > 0;
  document.getElementById("submit-btn").disabled = !ok;
  const n = selectedDates.size;
  const verb = isTimeOffAdmin() ? "Add Time Off" : "Submit request";
  document.getElementById("submit-label").textContent = verb;
  document.getElementById("submit-btn").setAttribute("aria-label", n ? `${verb} for ${n} day${n > 1 ? "s" : ""}` : verb);
}

window.submitRequest = async function() {
  if (!currentStaffId || selectedDates.size === 0) return;
  const note  = document.getElementById("req-note").value.trim();
  const dates = [...selectedDates].filter(dk => !isWeekendKey(dk)).sort();
  if (!dates.length) { showToast("Pick at least one weekday. Weekends are off."); return; }

  // Check for conflicts
  for (const dk of dates) {
    // Several people can be off on the same day; the manager sees the coverage risk when approving.
    if (allRequests.find(r => {
      const rdates = Array.isArray(r.dates) ? r.dates : (r.date ? [r.date] : []);
      return rdates.includes(dk) && r.staff_id===currentStaffId && r.status==="pending";
    })) { showToast(`You already have a pending request for ${fmtDate(dk)}`); return; }
  }

  const btn = document.getElementById("submit-btn");
  if (btn.disabled) return;
  btn.disabled = true;
  const over = overBalanceHours();
  if (over > 0) {
    const left = getPtoBalance(currentStaffId).available;
    const ok = isTimeOffAdmin()
      ? await hqConfirm(`This is ${over} hrs over the PTO left. Add it anyway?\n\n${dates.length * HOURS_PER_DAY} hrs, ${left} hrs left. It’s approved as soon as you add it.`, { ok: "Add anyway", danger: false })
      : await hqConfirm(`This request is ${over} hrs over the PTO left. Send it anyway?\n\n${dates.length * HOURS_PER_DAY} hrs asked, ${left} hrs left. A manager decides whether to allow it.`, { ok: "Send anyway", danger: false });
    if (!ok) { btn.disabled = false; return; }
  }
  const reqStaff = currentStaffId, reqName = currentEmployee || "them";
  try {
    const id = DB.newId();
    const res = await DB.client.from("hub_time_off_requests").insert({
      id, status: "pending",
      data: { staff_id: currentStaffId, employee: currentEmployee, dates, date: dates[0], hours: dates.length * 8, note, kind: requestKind(), flags: requestFlags(currentStaffId, dates) }
    });
    if (res.error) throw res.error;
    await loadRequests();
    sendEmailNotification(currentEmployee, dates, note);
    document.getElementById("req-note").value = "";
    setRequestKind("vacation");
    selectedDates.clear();
    renderBothCalendars();
    renderChips();
    checkSubmitEnabled();
    closeRequestDialog();
    const plural = dates.length > 1 ? `${dates.length} days` : "1 day";
    // The database decides the status (an admin's filing is approved at once); read it back rather than guess.
    const saved = allRequests.find(r => r.id === id);
    const status = saved ? saved.status : (isTimeOffAdmin() ? "approved" : "pending");
    const forOther = reqStaff && reqStaff !== myStaffId();
    const adminDecides = ["admin", "manager"].includes(staffRole(reqStaff));
    if (status === "approved") showToast(forOther ? `Time Off Approved for ${reqName}, ${plural}. They’ll get a notification.` : `Time Off Approved, ${plural}`);
    // A manager filing for someone else: no "you'll get a notification" (they decide it), unless only an admin can.
    else if (forOther) showToast(adminDecides ? `Request for ${reqName}, ${plural}, added. An admin decides it.`
      : `Request for ${reqName}, ${plural}, added. It’s waiting in Review with the other requests.`);
    else showToast(adminDecides ? `Request for ${plural} sent. An admin decides it, and you’ll get a notification.`
      : `Request for ${plural} sent. You’ll get a notification when a manager decides.`);
  } catch(e) {
    console.error(e); hhNotice('Couldn’t send your request: ' + (e && e.message || ''));
    btn.disabled = false;
  }
};

function sendEmailNotification(){
  // Managers get a notification from the database (hub_notifications + phone push); no email draft opens.
}

// "Your time off": one card, grouped Coming up / Earlier this year / Earlier, each row a date tile, the days, hours,
// reason and a status chip. Upcoming company holidays sit among them (no PTO needed). Your own pending requests can be
// cancelled (hub_time_off_cancel removes them).
const MON_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const WD_SHORT = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
function dkParts(dk) { const [y,m,d] = dk.split("-").map(Number); return { y, m: m - 1, d, wd: new Date(y, m - 1, d).getDay() }; }
function dateRuns(dates) {
  const runs = [];
  [...new Set(dates)].sort().forEach(dk => { const r = runs[runs.length - 1]; if (r && addDaysKey(r[r.length - 1], 1) === dk) r.push(dk); else runs.push([dk]); });
  return runs;
}
function runTitle(run) {
  const a = dkParts(run[0]), b = dkParts(run[run.length - 1]);
  if (run.length === 1) return `${MON_SHORT[a.m]} ${a.d}`;
  return a.m === b.m && a.y === b.y ? `${MON_SHORT[a.m]} ${a.d} – ${b.d}` : `${MON_SHORT[a.m]} ${a.d} – ${MON_SHORT[b.m]} ${b.d}`;
}
function daysText(dates) {
  const runs = dateRuns(dates);
  if (dates.length === 1) return WD_SHORT[dkParts(dates[0]).wd];
  if (runs.length === 1 && dates.length < 7) return `${WD_SHORT[dkParts(runs[0][0]).wd]} – ${WD_SHORT[dkParts(runs[0][runs[0].length - 1]).wd]}`;
  return `${dates.length} days`;
}
const CHIP = { pending: "Pending", approved: "Approved", denied: "Declined", sick: "Sick" };
// What the time off is for (the request sheet's Type choice). Older requests have none.
const KIND_WORDS = { vacation: "Vacation", personal: "Personal", appointment: "Appointment" };
function requestKind() { const c = document.querySelector('#to-kind input[name="to-kind"]:checked'); return c ? c.value : "vacation"; }
function setRequestKind(k) { const c = document.querySelector(`#to-kind input[value="${k}"]`); if (c) c.checked = true; }
function kindWord(r) { return r && KIND_WORDS[r.kind] || ""; }
// The chips above "Your time off": All / Pending / Approved / Declined.
let myFilter = "all";
// renderMyRequests lifts the chips out of the page before it rebuilds the card, so it hands the element in.
function wireMyFilter(box) {
  box = box || document.getElementById("to-filter"); if (!box || box.dataset.wired) return;
  box.dataset.wired = "1";
  box.addEventListener("click", e => {
    const b = e.target.closest("[data-to-filter]"); if (!b) return;
    myFilter = b.getAttribute("data-to-filter");
    box.querySelectorAll("[data-to-filter]").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    renderMyRequests();
  });
}
// Cancels wait a few seconds so "Undo" can take them back; the row is hidden meanwhile (pendingCancels, under State).
function timeOffRow({ first, title, meta, pmeta, chip, chipClass, note, past, company, cancelId }) {
  const p = dkParts(first);
  const dot = '<span class="to-dot" aria-hidden="true">·</span>';
  return `<div class="to-row${past ? " is-past" : ""}${company ? " is-co" : ""}">
    <div class="to-tile" aria-hidden="true"><small>${MON_SHORT[p.m]}</small><strong>${p.d}</strong></div>
    <div class="to-row-main">
      <div class="to-row-title">${escapeHtml(title)}</div>
      <div class="to-row-meta">${meta.filter(Boolean).map(escapeHtml).join(dot)}</div>
      ${pmeta ? `<div class="to-row-pmeta">${escapeHtml(pmeta)}</div>` : ""}
      ${note ? `<div class="to-row-note">${escapeHtml(note)}</div>` : ""}
    </div>
    <div class="to-row-end"><span class="to-chip is-${chipClass}">${chipClass !== "closed" ? "<i></i>" : ""}${escapeHtml(chip)}</span>${cancelId ? `<button type="button" class="to-cancel" data-to-cancel="${escapeHtml(cancelId)}">Cancel</button>` : ""}</div>
  </div>`;
}
// Hero-style cards (css/pp-cards.css, css/pp-cards-time.css): a small label, one big headline, a short line or a dot
// legend, then rows in soft panels.
const PC_EM = { pending: "is-y", approved: "is-g", denied: "", sick: "is-b", closed: "is-n" };
function toPcIc(n, z) { return window.hhIcon ? window.hhIcon(n, z || 20) : ""; }
function toLegend(items) { const on = items.filter(x => x[1] > 0); return on.length ? `<div class="pc-lg">${on.map(x => `<span><i class="pc-d ${x[0]}"></i>${x[1]} ${x[2]}</span>`).join("")}</div>` : ""; }
function toDateTile(dk) { const p = dkParts(dk); return `<span class="pc-ic to-pd" aria-hidden="true"><small>${MON_SHORT[p.m]}</small><b>${p.d}</b></span>`; }
// One row: the date tile, the days, then the status and hours in one line. Your own pending requests keep Cancel.
function toPcRow({ first, title, status, chip, bits, note, past, cancelId }) {
  return `<div class="pc-r to-pr${past ? " is-past" : ""}">${toDateTile(first)}<span class="pc-t"><b>${escapeHtml(title)}</b>` +
    `<span><em class="${PC_EM[status] != null ? PC_EM[status] : ""}">${escapeHtml(chip)}</em>${bits.filter(Boolean).map(b => ", " + escapeHtml(b)).join("")}</span>` +
    (note ? `<span class="to-pr-note">${escapeHtml(note)}</span>` : "") + `</span>` +
    (cancelId ? `<button type="button" class="to-pr-x" data-to-cancel="${escapeHtml(cancelId)}">Cancel</button>` : "") + `</div>`;
}
function renderMyRequests() {
  const el = document.getElementById("my-requests-list");
  if (!el) return;
  el.classList.add("to-pcw");
  const title = document.getElementById("to-list-title");
  const label = !currentStaffId || currentStaffId === myStaffId() ? "Your time off" : `${currentEmployee}’s time off`;
  if (title) title.textContent = label;
  // The All / Pending / Approved / Declined chips sit inside the card, under the headline.
  const chips = document.getElementById("to-filter");
  if (chips && chips.parentNode) chips.parentNode.removeChild(chips);
  const card = (head, sub, inner) => `<div class="pc pc-b"><div class="pc-top"><span class="pc-l">${escapeHtml(label)}</span><span class="to-pc-aside">8 hrs = 1 day</span></div>` +
    `<div class="pc-h">${head}</div>${sub || ""}<div class="to-pc-chips"></div>${inner || ""}</div>`;
  const put = html => { el.innerHTML = html; const slot = el.querySelector(".to-pc-chips"); if (chips && slot) slot.appendChild(chips); };
  if (!currentStaffId) { put(card("Sign in first", `<div class="pc-s">Sign in to see your requests</div>`)); return; }
  const tk = todayKey(), year = tk.slice(0, 4);
  wireMyFilter(chips);
  const want = r => myFilter === "all" || r.status === myFilter || (myFilter === "approved" && r.status === "sick");
  const mineAll = allRequests.filter(r => r.staff_id === currentStaffId && !r.teamOnly && requestDates(r).length && !pendingCancels.has(r.id));
  const items = mineAll.filter(want).map(r => {
    const dates = [...requestDates(r)].sort(), last = dates[dates.length - 1];
    return { first: dates[0], last, upcoming: last >= tk, html: toPcRow({
      first: dates[0], past: last < tk, title: dateRuns(dates).map(runTitle).join(", "), status: r.status,
      chip: CHIP[r.status] || r.status, bits: [isSick(r) ? requestMeta(r).replace(/^Out sick, /, "") : `${requestHours(r)} hrs`, daysText(dates)],
      cancelId: r.status === "pending" && !isSick(r) && last >= tk ? r.id : "",
      note: r.managerNote ? `Manager: ${r.managerNote}` : "" }) };
  });
  // Company holidays in the next 90 days (laptops; phones show them on the calendar instead, as the approved design does).
  const until = addDaysKey(tk, 90);
  if (myFilter === "all" && !(window.hqHero && hqHero.phone())) companyEvents.filter(e => String(e.type || "").toLowerCase() === "holiday" && e.date >= tk && e.date <= until).forEach(e => {
    items.push({ first: e.date, last: e.date, upcoming: true, html: toPcRow({ first: e.date, title: e.title || "Company holiday", status: "closed", chip: "Closed",
      bits: [WD_SHORT[dkParts(e.date).wd], "no PTO needed"] }) });
  });
  const groups = [
    ["Coming up", items.filter(x => x.upcoming).sort((a, b) => a.first.localeCompare(b.first))],
    ["Earlier this year", items.filter(x => !x.upcoming && x.last.slice(0, 4) === year).sort((a, b) => b.first.localeCompare(a.first))],
    ["Earlier", items.filter(x => !x.upcoming && x.last.slice(0, 4) !== year).sort((a, b) => b.first.localeCompare(a.first))]
  ].filter(g => g[1].length);
  if (!el.dataset.cancelWired) { el.dataset.cancelWired = "1"; el.addEventListener("click", e => { const b = e.target.closest("[data-to-cancel]"); if (b) cancelRequest(b.getAttribute("data-to-cancel"), b); }); }
  // Headline: the next time off you have coming up; the legend counts your requests by state.
  const n = s => mineAll.filter(r => s.includes(r.status)).length;
  const next = mineAll.filter(r => r.status !== "denied" && [...requestDates(r)].sort().pop() >= tk).sort((a, b) => [...requestDates(a)].sort()[0].localeCompare([...requestDates(b)].sort()[0]))[0];
  const head = !mineAll.length ? "No time off yet"
    : next ? `${escapeHtml(dateRuns([...requestDates(next)].sort()).map(runTitle).join(", "))} <small>${next.status === "pending" ? "next, pending" : "next off"}</small>`
    : "Nothing coming up";
  const sub = !mineAll.length ? `<div class="pc-s">Requests you send show up here.</div>`
    : toLegend([["is-g", n(["approved", "sick"]), "approved"], ["is-y", n(["pending"]), "pending"], ["is-r", n(["denied"]), "declined"]]);
  const rows = groups.length
    ? `<div class="pc-rows">${groups.map(([name, list]) => `<div class="to-pgrp">${name}</div>${list.map(x => x.html).join("")}`).join("")}</div>`
    : mineAll.length && myFilter !== "all" ? `<p class="to-pc-none">No ${(CHIP[myFilter] || myFilter).toLowerCase()} requests. Tap All to see everything.</p>` : "";
  put(card(head, sub, rows));
}

function cancelRequest(id) {
  const r = allRequests.find(x => x.id === id); if (!r || pendingCancels.has(id)) return;
  const what = dateRuns([...requestDates(r)].sort()).map(runTitle).join(", ");
  let undone = false;
  const commit = async () => {
    if (undone || !pendingCancels.has(id)) return;
    pendingCancels.delete(id);
    try {
      const res = await DB.client.rpc("hub_time_off_cancel", { p_id: id });
      if (res.error) throw res.error;
      if (!res.data) showToast("That request was already decided, so it can't be cancelled.");
    } catch (e) {
      console.warn("Hero HQ: cancel failed", e);
      window.hhSnack ? hhSnack("Couldn't cancel your request. Check your connection.", { kind: "error", action: "Retry", onAction: () => cancelRequest(id) }) : showToast("Couldn't cancel. Check your connection and try again.");
    }
    await loadRequests();
  };
  const timer = setTimeout(commit, 6500);
  pendingCancels.set(id, { timer, commit });
  afterCancelChange();
  if (window.hhSnack) hhSnack(`Cancelled ${what}`, { action: "Undo", ms: 6000, onAction: () => { undone = true; clearTimeout(timer); pendingCancels.delete(id); afterCancelChange(); } });
}
// The list, the balance (its pending hours) and the picker all leave a cancelled request out straight away.
function afterCancelChange() {
  renderMyRequests();
  renderPtoBalances();
  renderPicker(); renderChips(); checkSubmitEnabled();
}
// Leaving the page sends any cancel still waiting out its Undo time.
window.addEventListener("pagehide", () => { pendingCancels.forEach(p => { clearTimeout(p.timer); p.commit(); }); });

// ── Manager ──────────────────────────────────
function renderManagerView() {
  const pending  = allRequests.filter(r=>r.status==="pending");
  const approved = allRequests.filter(r=>r.status==="approved");
  document.getElementById("pending-badge").textContent = pending.length||"";
  document.getElementById("stat-row").innerHTML=`
    <div class="stat-card"><div class="stat-val">${pending.length}</div><div class="stat-label">Pending</div></div>
    <div class="stat-card"><div class="stat-val">${approved.length}</div><div class="stat-label">Approved</div></div>
    <div class="stat-card"><div class="stat-val">${allRequests.length}</div><div class="stat-label">Total</div></div>`;
  renderManagerList();
  renderCalendar("cal-grid-mgr","cal-month-label-mgr",false,true);
  paintToReview();
}

function renderManagerList() {
  const el = document.getElementById("mgr-req-list");
  let reqs = currentTab==="pending"
    ? allRequests.filter(r=>r.status==="pending")
    : allRequests;
  reqs = [...reqs].sort((a,b) => {
    const ad = Array.isArray(a.dates) ? a.dates[0] : a.date;
    const bd = Array.isArray(b.dates) ? b.dates[0] : b.date;
    return ad.localeCompare(bd);
  });
  if (!reqs.length) {
    el.innerHTML=`<div class="empty-state">${currentTab==="pending"?"No pending requests 🎉":"No requests found"}</div>`; return;
  }
  el.innerHTML="";
  reqs.forEach(r=>{
    const dates = requestDates(r);
    const item=document.createElement("div"); item.className="req-item is-"+r.status;
    const chips = dates.map(dk=>`<span class="req-date-chip">${fmtDate(dk)}</span>`).join("");
    const decides = r.status === "pending" && canDecide(r);
    const actions=r.status==="pending" && !decides
      ?`<div class="req-actions"><span class="hq-dot-badge is-warn">Pending</span><span class="req-wait">${adminDecidesText(r)}</span></div>`
      :r.status==="pending"
      ?`<div class="req-actions">
          <button class="btn-approve" onclick="approveReq('${r.id}')"><i class="ti ti-check"></i> Approve</button>
          <button class="btn-deny"    onclick="denyReq('${r.id}')"><i class="ti ti-x"></i> Deny</button>
          <button class="btn-ghost" style="padding:6px 10px;font-size:13px" onclick="timeoffDecisionNote('${r.id}')">Note</button>
        </div>`
      :isSick(r)
      ?`<div class="req-actions"><span class="hq-dot-badge is-info">Sick</span><button class="btn-ghost" style="padding:6px 10px;font-size:13px" onclick="sickTakeBack('${r.id}')">Take back</button></div>`
      :`<span class="hq-dot-badge ${DOT_BADGE[r.status] || ""}">${CHIP[r.status] || (r.status.charAt(0).toUpperCase()+r.status.slice(1))}</span>`;
    item.innerHTML=`
      <div class="req-item-left">
        <div class="req-name">${escapeHtml(r.employee)}${kindWord(r) ? ` <span class="req-kind">${kindWord(r)}</span>` : ""}${(r.flags || []).filter(f => FLAG_TEXT[f]).map(f => ` <span class="req-flag">${FLAG_TEXT[f]}</span>`).join("")}</div>
        <div class="req-dates">${chips}</div>
        ${r.note?`<div class="req-note">"${escapeHtml(r.note)}"</div>`:""}${r.managerNote?`<div class="req-note"><strong>Manager:</strong> ${escapeHtml(r.managerNote)}</div>`:""}
      </div>${actions}`;
    el.appendChild(item);
    // Phones: swipe right to approve, left to deny. The buttons stay for mouse, keyboard and anyone who prefers them.
    if (decides && window.hqSwipe) hqSwipe(item, {
      right: { label: "Approve", color: "var(--m-success)", run: () => window.approveReq(r.id) },
      left:  { label: "Deny", color: "var(--m-error)", run: () => window.denyReq(r.id) }
    });
  });
}
// Manager list statuses use the shared soft pill (.hq-dot-badge).
const DOT_BADGE = { pending: "is-warn", approved: "is-ok", denied: "is-bad", rejected: "is-bad", sick: "is-info" };

async function decide(id, status, note) {
  const req = allRequests.find(r => r.id === id);
  if (!req) return;
  const data = { ...req };
  ["id","status","submittedTs","createdBy","ts"].forEach(k => delete data[k]);
  Object.assign(data, { managerNote: note || "", decidedBy: (window.authUser && authUser.username) || "Manager", decidedAt: Date.now() });
  const res = await DB.client.from("hub_time_off_requests").update({ status, data }).eq("id", id);
  if (res.error) throw res.error;
}

window.approveReq = async function(id) {
  const req   = allRequests.find(r=>r.id===id);
  if (!req) return;
  const dates = Array.isArray(req.dates) ? req.dates : (req.date ? [req.date] : []);
  try {
    var note=(window.timeoffDecisionNotes&&window.timeoffDecisionNotes[id])||'';
    await decide(id, "approved", note);
    await loadRequests();
    decidedSnack(req, `Approved ${req.employee}'s request`);
  } catch(e) { console.error(e); hhNotice('Couldn’t approve the request: ' + (e && e.message || '')); }
};

window.denyReq = async function(id) {
  const req = allRequests.find(r=>r.id===id);
  try {
    var note=(window.timeoffDecisionNotes&&window.timeoffDecisionNotes[id])||'';
    await decide(id, "denied", note);
    await loadRequests();
    decidedSnack(req, req ? `Declined ${req.employee}'s request` : 'Request declined');
  } catch(e) { console.error(e); hhNotice('Couldn’t decline the request: ' + (e && e.message || '')); }
};

// After a decision: a snackbar with Undo, which puts the request back to pending as it was.
function decidedSnack(req, msg) {
  if (!req || !window.hhSnack) { showToast(msg); return; }
  const before = { ...req };
  hhSnack(msg, { action: "Undo", onAction: async () => {
    try {
      const data = { ...before };
      ["id","status","submittedTs","createdBy","ts"].forEach(k => delete data[k]);
      const res = await DB.client.from("hub_time_off_requests").update({ status: "pending", data }).eq("id", before.id);
      if (res.error) throw res.error;
      await loadRequests();
      showToast("Back to pending");
    } catch (e) { console.error(e); hhNotice("Couldn’t undo: " + (e && e.message || "")); }
  } });
}
window.switchTab = function(tab) {
  currentTab=tab;
  document.getElementById("tab-pending").setAttribute("aria-pressed", tab==="pending" ? "true" : "false");
  document.getElementById("tab-all").setAttribute("aria-pressed", tab==="all" ? "true" : "false");
  renderManagerList();
};

// ── Views ────────────────────────────────────
window.showManagerEntry = function() {
  // The button is a toggle: from the review view it goes back to your own time off.
  if(document.getElementById("view-manager").classList.contains("active")){ setView("view-employee"); return; }
  var role=(window.authUser&&window.authUser.role)||"";
  if(["admin","manager"].includes(String(role).toLowerCase())){setView("view-manager"); renderManagerView(); return;}
  setView("view-employee");
  showToast("Manager review is for admins and managers.");
};
window.showEmployee = function() { setView("view-employee"); };
// Its own menu item ("Review time off") and where a time off request notification lands: always opens the review.
window.hqOpenTimeoffReview = function() {
  if (typeof window.goTo === "function") window.goTo("timeoff");
  var role = String((window.authUser && window.authUser.role) || "").toLowerCase();
  if (role !== "admin" && role !== "manager") { setView("view-employee"); return; }
  setView("view-manager"); renderManagerView();
};
// The menu item shows how many requests are waiting.
function paintReviewBadge() {
  const n = waitingOnMe().length;
  // The menu paints the count (js/layout.js hhNavCount); it shows only for managers.
  if (typeof window.hhNavCount === "function") window.hhNavCount("timeoff-review", n);
  const tab = document.getElementById("to-tab-review"), tn = document.getElementById("to-tab-review-n");
  if (tab) tab.hidden = !isTimeOffManager();
  if (tn) { tn.hidden = !n; tn.textContent = n > 99 ? "99+" : String(n); }
}
function setView(id) {
  ["view-employee","view-manager"]
    .forEach(v=>document.getElementById(v).classList.remove("active"));
  document.getElementById(id).classList.add("active");
  const mgr = id === "view-manager";
  document.querySelectorAll(".timeoff-manager-shortcut").forEach(b => {
    const lbl = b.querySelector(".hq-act-label") || b;
    lbl.textContent = mgr ? "My time off" : "Review requests";
    if(b.hasAttribute("data-short")) b.setAttribute("data-short", mgr ? "Mine" : "Review");
  });
  const rq = document.getElementById("to-request-btn"); if (rq) rq.hidden = mgr;
  paintTabs(mgr ? "review" : (typeof teamPaneOn !== "undefined" && teamPaneOn === "team" ? "team" : "mine"));
  if (mgr) closeRequestDialog();
  if (typeof window.hhMarkNav === "function") window.hhMarkNav();
  try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch(e) {}
}

// ── Request dialog (a centred dialog on wide screens, a bottom sheet on phones; see css/page-timeoff.css) ──
let requestOpener = null;
function requestDialog() {
  const d = document.getElementById("to-req-dlg");
  if (d && d.parentNode !== document.body) document.body.appendChild(d);
  return d;
}
window.hqOpenTimeoffRequest = function() {
  const d = requestDialog(); if (!d) return;
  requestOpener = document.activeElement;
  if (!selectedDates.size) { calYear = today.getFullYear(); calMonth = today.getMonth(); }
  renderPicker(); renderChips(); checkSubmitEnabled();
  d.hidden = false; document.body.classList.add("sa-dialog-open");
  d.classList.remove("is-in"); void d.offsetWidth; d.classList.add("is-in");
  const card = d.querySelector(".to-dlg"); setTimeout(() => { try { card.focus({ preventScroll: true }); } catch(e) {} }, 30);
};
function closeRequestDialog() {
  const d = document.getElementById("to-req-dlg");
  if (!d || d.hidden) return;
  d.hidden = true;
  if (!document.querySelector(".sa-dialog:not([hidden]), .to-scrim:not([hidden])")) document.body.classList.remove("sa-dialog-open");
  if (requestOpener && requestOpener.focus && document.contains(requestOpener)) try { requestOpener.focus({ preventScroll: true }); } catch(e) {}
  requestOpener = null;
}
function wireRequestDialog() {
  const d = requestDialog(); if (!d || d.dataset.wired) return;
  d.dataset.wired = "1";
  d.querySelectorAll("[data-to-close]").forEach(b => b.onclick = closeRequestDialog);
  // Cancel drops the picked days and the reason; the X (or Esc, or a tap outside) keeps them for next time.
  const cancel = document.getElementById("to-cancel-btn");
  if (cancel) cancel.onclick = () => { selectedDates.clear(); const n = document.getElementById("req-note"); if (n) n.value = ""; renderPicker(); renderChips(); checkSubmitEnabled(); closeRequestDialog(); };
  d.addEventListener("click", e => { if (e.target === d) closeRequestDialog(); });
  d.addEventListener("keydown", e => {
    if (e.key === "Escape") { e.preventDefault(); closeRequestDialog(); return; }
    if (e.key !== "Tab") return;
    const f = [...d.querySelectorAll('button:not([disabled]):not([aria-disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])')].filter(x => x.offsetParent);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === d.querySelector(".to-dlg"))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  wirePicker();
}
// Icons in the static markup come from js/icons.js.
// The request Type radios read as option cards: an icon tile above each word.
const KIND_ICONS = { vacation: "sun", personal: "user", appointment: "calendar-event" };
function paintKindCards() {
  document.querySelectorAll('#to-kind .m3-radio').forEach(l => {
    const inp = l.querySelector("input"); if (!inp || l.querySelector(".to-kind-ic")) return;
    const ic = document.createElement("span"); ic.className = "to-kind-ic"; ic.setAttribute("aria-hidden", "true");
    ic.dataset.toIcon = KIND_ICONS[inp.value] || "calendar-event"; ic.dataset.toSize = "18";
    l.classList.add("to-opt"); (l.querySelector(".m3-radio-dot") || inp).after(ic);
  });
}
function paintTimeoffIcons() {
  paintKindCards();
  if (!window.hhIcon) return;
  document.querySelectorAll("[data-to-icon]").forEach(el => { if (!el.firstChild) el.innerHTML = window.hhIcon(el.dataset.toIcon, Number(el.dataset.toSize) || 20); });
}

// ── Toast ────────────────────────────────────
function showToast(msg) {
  if (window.hhSnack) { hhSnack(msg, { kind: /^(couldn|you already|manager review is)/i.test(String(msg)) ? "error" : "ok" }); return; }
  const t=document.getElementById("toast");
  t.textContent=msg; t.classList.add("show");
  setTimeout(()=>t.classList.remove("show"),3500);
}

// Init
paintTimeoffIcons();
wireRequestDialog();
renderBothCalendars();
renderChips();


// Expose lightweight stats for the Admin Dashboard without changing the time-off UI.
window.whTimeOffStats = function(){
  try{
    var pending = allRequests.filter(function(r){return r.status === 'pending';}).length;
    var approved = allRequests.filter(function(r){return r.status === 'approved';}).length;
    var denied = allRequests.filter(function(r){return r.status === 'denied';}).length;
    return {pending: pending, approved: approved, denied: denied, total: allRequests.length};
  }catch(e){return {pending:'—', approved:'—', denied:'—', total:'—'};}
};


window.timeoffDecisionNotes = window.timeoffDecisionNotes || {};
window.timeoffDecisionNote = function(id){
  const current=(window.timeoffDecisionNotes&&window.timeoffDecisionNotes[id])||'';
  const note=prompt('Manager note for this request:', current);
  if(note!==null){window.timeoffDecisionNotes[id]=note; showToast('Note saved for next approve/deny action');}
};
window.whTimeOffRequests = function(){ return allRequests.slice(); };

// Hero HQ 5.2 - PTO balances, decision comments, and team calendar
window.onEmployeeChange = function() {
  currentStaffId = document.getElementById("emp-select").value || "";
  currentEmployee = staffName(currentStaffId, window.authUser && currentStaffId === myStaffId() ? authUser.username : "");
  [...selectedDates].forEach(dk => { if (pickerDayState(dk)) selectedDates.delete(dk); });
  renderPicker();
  renderChips();
  renderPtoBalances();
  renderMyRequests();
  checkSubmitEnabled();
};

function renderPtoBalances() {
  const employeeCard = document.getElementById("pto-balance-card");
  if (employeeCard) {
    if (!currentStaffId) {
      employeeCard.style.display = "none";
    } else {
      const b = getPtoBalance(currentStaffId);
      employeeCard.style.display = "";
      employeeCard.classList.add("pc", "pc-b");
      const days = Math.floor(b.available / 8), sick = sickDaysThisYear(currentStaffId);
      const other = currentStaffId !== myStaffId();
      const seg = (n, c) => n > 0 ? `<i class="${c}" style="flex-grow:${n}"></i>` : "";
      const left = Math.max(0, b.annual - b.used - b.pending);
      employeeCard.setAttribute("aria-label", `${currentEmployee}’s PTO balance`);
      employeeCard.innerHTML = `
        <div class="to-bal-fig"><strong>${b.available}</strong><span>hrs left</span></div>
        <div class="to-bal-sub">${other ? `${escapeHtml(currentEmployee)}, ` : ""}About ${days} day${days === 1 ? "" : "s"} this year${sick ? `, ${sick} sick day${sick === 1 ? "" : "s"}` : ""}</div>
        <div class="to-bal-right">
          <div class="to-bar" role="img" aria-label="${b.used} used, ${b.pending} pending, ${b.available} left of ${b.annual} hours">${seg(b.used, "u")}${seg(b.pending, "p")}${seg(left, "a")}</div>
          <div class="to-legend">
            <span><i class="u"></i><b>${b.used}</b> used</span>
            <span><i class="p"></i><b>${b.pending}</b> pending</span>
            <span><i class="a"></i><b>${b.available}</b> left</span>
            <span class="to-of">of ${b.annual} hrs a year</span>
          </div>
        </div>`;
    }
  }
  const mgr = document.getElementById("manager-pto-balances");
  if (mgr) {
    const selected = TEAM_STAFF.some(x => x.id === window.selectedPtoBalanceStaffId) ? window.selectedPtoBalanceStaffId : ((TEAM_STAFF[0] || {}).id || "");
    window.selectedPtoBalanceStaffId = selected;
    const b = getPtoBalance(selected);
    const rec = balanceRecord(selected);
    mgr.innerHTML = `
      <div class="pto-balance-picker">
        <label for="pto-balance-employee-select">Employee PTO balance</label>
        <select id="pto-balance-employee-select" onchange="selectPtoBalanceEmployee(this.value)">
          ${TEAM_STAFF.map(x => `<option value="${escapeHtml(x.id)}" ${x.id === selected ? "selected" : ""}>${escapeHtml(x.name)}</option>`).join("")}
        </select>
      </div>
      <div class="pto-balance-row pto-balance-row-selected">
        <div class="pto-person-block">
          <strong>${escapeHtml(b.employee)}</strong>
          ${rec.localOnly ? `<small>Saved on this device</small>` : `<small>PTO balance</small>`}
        </div>
        <div class="pto-available-block">
          <strong>${b.available}</strong>
          <span>Available</span>
        </div>
        <div class="pto-metrics">
          <div><span>Annual</span><strong>${b.annual}</strong></div>
          <div><span>Used</span><strong>${b.used}</strong></div>
          <div><span>Pending</span><strong>${b.pending}</strong></div>
          <div><span>Sick days</span><strong>${sickDaysThisYear(selected)}</strong></div>
        </div>
        <button class="pto-edit-btn" onclick="setPtoBalance('${escapeHtml(selected)}')">Edit annual hours</button>
      </div>`;
  }
}

window.selectPtoBalanceEmployee = function(staffId) {
  window.selectedPtoBalanceStaffId = staffId;
  renderPtoBalances();
};

// Balances are saved per person (id = their staff_id), so a rename keeps them.
window.setPtoBalance = async function(staffId) {
  if (!staffById(staffId)) { showToast("Pick someone on the staff list"); return; }
  const emp = staffName(staffId);
  const current = getAnnualHours(staffId);
  const raw = prompt(`Annual PTO hours for ${emp}:`, String(current));
  if (raw === null) return;
  const annualHours = Number(raw);
  if (!Number.isFinite(annualHours) || annualHours < 0) { showToast("Enter a valid PTO hour amount"); return; }
  saveLocalPtoBalance(staffId, annualHours);
  renderPtoBalances();
  try {
    const saved = await DB.put("hub_time_off_balances", staffId, {
      staff_id: staffId,
      employee: emp,
      annualHours,
      updatedAt: Date.now(),
      updatedBy: (window.authUser && authUser.username) || "Manager"
    });
    ptoBalances[staffId] = { ...saved };
    renderPtoBalances();
    showToast(`Updated ${emp}'s PTO balance`);
  } catch(e) {
    console.warn("PTO balance not saved", e);
    hhNotice(`Couldn’t save ${emp}'s PTO balance: ${e && e.message || ''}`);
  }
};

function renderTeamDayDetail(dk) {
  const el = document.getElementById("team-day-detail");
  if (!el) return;
  const reqs = requestsForDate(dk, ["approved","pending"]).sort((a,b)=>String(a.employee).localeCompare(String(b.employee)));
  if (!reqs.length) {
    el.innerHTML = `<strong>${fmtDateFull(dk)}</strong><br><span>No approved or pending PTO.</span>`;
    return;
  }
  el.innerHTML = `<strong>${fmtDateFull(dk)}</strong>` + reqs.map(r => {
    const b = getPtoBalance(r.staff_id, r.employee);
    return `<div class="team-day-row">
      <span><b>${escapeHtml(r.employee)}</b><small>${escapeHtml(r.note || (isSick(r) ? "Out sick" : "PTO"))}</small></span>
      <span class="badge badge-${r.status}">${r.status}</span>
      <small>${isSick(r) && !r.usePto ? "Out sick, not PTO" : `${requestHours(r)} hrs${isSick(r) ? " PTO (sick)" : ""}, ${b.available} available`}</small>
    </div>`;
  }).join("");
}

function managerDecisionComment(req, action) {
  const saved = (window.timeoffDecisionNotes && window.timeoffDecisionNotes[req.id]) || req.managerNote || "";
  const label = action === "approved" ? "Approval" : "Denial";
  const flags = (req.flags || []).filter(f => FLAG_TEXT[f]).map(f => FLAG_TEXT[f].toLowerCase());
  const over = action === "approved" && flags.length ? `Approving overrides the handbook rule (${flags.join(", ")}).\n\n` : "";
  const note = prompt(`${over}${label} comment for ${req.employee}:`, saved);
  if (note === null) return null;
  window.timeoffDecisionNotes[req.id] = note.trim();
  return note.trim();
}

const originalApproveReq52 = window.approveReq;
window.approveReq = async function(id) {
  const req = allRequests.find(r=>r.id===id);
  if (!req) return;
  const note = managerDecisionComment(req, "approved");
  if (note === null) return;
  window.timeoffDecisionNotes[id] = note;
  return originalApproveReq52(id);
};

const originalDenyReq52 = window.denyReq;
window.denyReq = async function(id) {
  const req = allRequests.find(r=>r.id===id);
  if (!req) return;
  const note = managerDecisionComment(req, "denied");
  if (note === null) return;
  window.timeoffDecisionNotes[id] = note;
  return originalDenyReq52(id);
};

renderPtoBalances();

// Hero HQ 5.3 - Operations Dashboard, Coverage Alerts, and Company Calendar
const HH53_COMPANY_EVENT_KEY = "heroHubCompanyCalendarEvents";
const HH53_DEFAULT_EVENTS = [];
const HH53_REMOVED_SEEDED_EVENT_IDS = new Set(["new-years-day","independence-day","thanksgiving","christmas-day"]);
function removeSeededHolidayEvents(events){
  return (Array.isArray(events)?events:[]).filter(e=>!(e && (HH53_REMOVED_SEEDED_EVENT_IDS.has(e.id) || e.type === "holiday" && HH53_REMOVED_SEEDED_EVENT_IDS.has(String(e.id||"")))));
}
let companyEvents = loadCompanyEvents();

function loadCompanyEvents(){
  try{
    const configured = window.WH_CONFIG && Array.isArray(window.WH_CONFIG.companyCalendarEvents) ? window.WH_CONFIG.companyCalendarEvents : null;
    if(configured && configured.length) return removeSeededHolidayEvents(configured);
    const raw = localStorage.getItem(HH53_COMPANY_EVENT_KEY);
    if(raw){
      const parsed = JSON.parse(raw);
      if(Array.isArray(parsed)){
        const cleaned = removeSeededHolidayEvents(parsed);
        if(cleaned.length !== parsed.length){ localStorage.setItem(HH53_COMPANY_EVENT_KEY, JSON.stringify(cleaned)); }
        return cleaned;
      }
    }
  }catch(e){ console.warn("Company calendar load skipped", e); }
  return HH53_DEFAULT_EVENTS.slice();
}
function saveCompanyEvents(){
  try{ localStorage.setItem(HH53_COMPANY_EVENT_KEY, JSON.stringify(companyEvents)); }
  catch(e){ console.warn("Company calendar save skipped", e); }
}
// The company calendar is shared through the database; this device keeps a copy for quick start-up.
window.hhReloadCompanyEvents = () => loadCompanyEventsFromDb();
async function loadCompanyEventsFromDb(){
  const rows = await DB.list("hub_calendar_events");
  companyEvents = removeSeededHolidayEvents(rows.map(r => ({ id: r.id, title: r.title, date: r.date, type: r.type, note: r.note, scope: r.scope, startTime: r.startTime,
    start: r.start, end: r.end, allDay: r.allDay, color: r.color, people: r.people })));
  saveCompanyEvents();
  try { renderCompanyCalendarPanel(); renderOperationsDashboard(); renderBothCalendars(); renderMyRequests(); teamInvalidate(); } catch(e) {}
}
function todayKey(){ return dateKey(today.getFullYear(), today.getMonth(), today.getDate()); }
function datePlusKey(days){
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate()+days);
  return dateKey(d.getFullYear(), d.getMonth(), d.getDate());
}
function eventTypeLabel(type){
  const t=String(type||"event").toLowerCase();
  return t.charAt(0).toUpperCase()+t.slice(1);
}
function eventsForDate(dk){
  return companyEvents.filter(e=>e.date===dk);
}
function requestsBetween(startKey,endKey,statuses){
  statuses=withSick(statuses);
  return allRequests.filter(r=>requestDates(r).some(dk=>dk>=startKey && dk<=endKey) && (!statuses || statuses.includes(r.status)));
}
function coverageForDates(dates, ignoreId){
  const days = (dates||[]).map(dk=>{
    const reqs = requestsForDate(dk,["approved","pending"]).filter(r=>r.id!==ignoreId);
    const approved = reqs.filter(r=>r.status==="approved");
    const pending = reqs.filter(r=>r.status==="pending");
    const total = approved.length + pending.length;
    const eventCount = eventsForDate(dk).length;
    let risk = "low";
    if(total >= 3 || (total >= 2 && eventCount)) risk = "high";
    else if(total >= 2 || eventCount) risk = "medium";
    return {dk, approved, pending, eventCount, total, risk};
  });
  const score = days.some(d=>d.risk==="high") ? "high" : days.some(d=>d.risk==="medium") ? "medium" : "low";
  return {risk:score, days};
}
function coverageAlertHtml(req){
  const cov = coverageForDates(requestDates(req), req.id);
  if(cov.risk === "low") return `<div class="coverage-alert coverage-low"><strong>Coverage:</strong> Clear</div>`;
  const detail = cov.days.filter(d=>d.risk!=="low").map(d=>{
    const names = [...d.approved, ...d.pending].map(r=>`${r.employee} ${r.status}`).join(", ") || "company event";
    return `${fmtDate(d.dk)}: ${names}`;
  }).join(" • ");
  return `<div class="coverage-alert coverage-${cov.risk}"><strong>${cov.risk==="high"?"High":"Medium"} coverage risk:</strong> ${escapeHtml(detail)}</div>`;
}
function offCountOn(dk){ return requestsForDate(dk,["approved"]).length; }
function countRiskDays(rangeDays){
  let n=0;
  for(let i=0;i<=rangeDays;i++){
    const dk=datePlusKey(i);
    const cov=coverageForDates([dk]);
    if(cov.risk==="high") n++;
  }
  return n;
}
function renderOperationsDashboard(){
  const el=document.getElementById("manager-ops-dashboard");
  if(!el) return;
  const start=todayKey();
  const weekEnd=datePlusKey(7);
  const twoWeek=datePlusKey(14);
  const pending=allRequests.filter(r=>r.status==="pending").length;
  const offToday=offCountOn(start);
  const offThisWeek=requestsBetween(start,weekEnd,["approved"]).length;
  const upcomingPto=requestsBetween(start,twoWeek,["approved","pending"]).length;
  const riskDays=countRiskDays(14);
  const upcomingEvents=companyEvents.filter(e=>e.date>=start).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,3);
  el.innerHTML=`
    <div class="ops-metric-grid">
      <button class="ops-metric ${pending?"warn":""}" onclick="switchTab('pending')"><strong>${pending}</strong><span>Pending PTO</span></button>
      <div class="ops-metric"><strong>${offToday}</strong><span>Off today</span></div>
      <div class="ops-metric"><strong>${offThisWeek}</strong><span>Approved this week</span></div>
      <div class="ops-metric"><strong>${upcomingPto}</strong><span>PTO next 14 days</span></div>
      <div class="ops-metric ${riskDays?"risk":""}"><strong>${riskDays}</strong><span>Coverage risk days</span></div>
    </div>`;
}
function renderCompanyCalendarPanel(){
  const el=document.getElementById("company-calendar-panel");
  if(!el) return;
  const start=todayKey();
  const events=[...companyEvents].sort((a,b)=>a.date.localeCompare(b.date));
  const upcoming=events.filter(e=>e.date>=start).slice(0,8);
  el.innerHTML=`
    <div class="company-calendar-head">
      <div><strong>Company events</strong><span>Training, safety meetings, and internal events.</span></div>
      <button class="pto-edit-btn company-add-btn" onclick="addCompanyEvent()">Add event</button>
    </div>
    <div class="company-event-list">
      ${(upcoming.length?upcoming:events.slice(-5)).map(e=>`<div class="company-event-row">
        <div><strong>${escapeHtml(e.title)}</strong><span>${escapeHtml(fmtDateFull(e.date))}</span>${e.note?`<small>${escapeHtml(e.note)}</small>`:""}</div>
        <span class="company-event-type">${escapeHtml(eventTypeLabel(e.type))}</span>
      </div>`).join("") || `<div class="empty-state">No company events yet.</div>`}
    </div>`;
}
// Add event: one small form (title, date, type, note) instead of a row of browser pop-ups. It saves before it closes,
// so nothing typed is lost if the save fails.
const EVENT_TYPES = [["meeting","Meeting"],["training","Training"],["holiday","Holiday / closed"],["event","Company event"],["other","Other"]];
// Add or edit a company event. opts: { date, start } prefill a new one; { id } edits that event (with Delete).
// Saved keys: id, title, date, type, note, start, end, allDay, color, people ([] = everyone).
window.addCompanyEvent = function(opts){
  opts = opts || {};
  const opener = document.activeElement;
  const M = window.hqCalModel;
  // Edit the calendar's own copy (newest, every key kept) so Save can't undo a pop-out change or drop a key.
  const editing = opts.id ? ((window.hqCal && window.hqCal.event && window.hqCal.event(opts.id)) || companyEvents.find(e => e.id === opts.id)) : null;
  if(opts.id && !editing){ hhNotice("That event isn’t on the calendar anymore."); return; }
  let d = document.getElementById("hq-event-dlg");
  if(!d){
    d = document.createElement("div"); d.id = "hq-event-dlg"; d.className = "sa-dialog"; d.hidden = true;
    document.body.appendChild(d);
  }
  const ic = (n, z) => (window.hhIcon ? window.hhIcon(n, z || 22) : "");
  const names = (window.hqCal && window.hqCal.colorNames) || {};
  const swName = (k) => M.PAL[k][0] + (names[k] ? ": " + names[k] : "");
  d.innerHTML = `<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="hq-event-title">
    <div class="sa-dialog-head"><h5 id="hq-event-title">${editing ? "Edit event" : "Add a company event"}</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">${ic("x")}</button></div>
    <form class="sa-dialog-body hq-event-form" novalidate>
      <div class="field-row"><label class="field-label" for="hq-ev-title">What is it? <span class="sa-req">*</span></label>
        <input class="field-input" id="hq-ev-title" type="text" maxlength="80" placeholder="e.g. Safety meeting" autocomplete="off" required></div>
      <div class="row2">
        <div class="field-row"><label class="field-label" for="hq-ev-date">Date <span class="sa-req">*</span></label>
          <input class="field-input" id="hq-ev-date" type="date" required></div>
        <div class="field-row"><label class="field-label" for="hq-ev-type">Type</label>
          <select class="field-input" id="hq-ev-type">${EVENT_TYPES.map(([v,l])=>`<option value="${v}">${l}</option>`).join("")}</select></div>
      </div>
      <label class="hq-ev-switch"><span>All day</span><input type="checkbox" id="hq-ev-allday" role="switch"><i aria-hidden="true"></i></label>
      <div class="row2 hq-ev-times">
        <div class="field-row"><label class="field-label" for="hq-ev-start">Starts</label><input class="field-input" id="hq-ev-start" type="time" step="900"></div>
        <div class="field-row"><label class="field-label" for="hq-ev-end">Ends</label><input class="field-input" id="hq-ev-end" type="time" step="900"></div>
      </div>
      <div class="field-row"><span class="field-label" id="hq-ev-color-l">Color</span>
        <div class="hq-sws" role="group" aria-labelledby="hq-ev-color-l">${Object.keys(M.PAL).map(k => `<button type="button" class="hq-sw" data-sw="${k}" style="--sw:${M.PAL[k][1]};--swd:${M.PAL[k][2]}" aria-label="${escapeHtml(swName(k))}" title="${escapeHtml(swName(k))}" aria-pressed="false"></button>`).join("")}</div>
        <div class="hq-sw-name m-muted"></div></div>
      <div class="field-row"><span class="field-label" id="hq-ev-ppl-l">Who’s coming</span>
        <div class="hq-ev-people" role="group" aria-labelledby="hq-ev-ppl-l"><button type="button" class="hq-ev-chip" data-everyone aria-pressed="true">Everyone</button></div></div>
      <div class="field-row"><label class="field-label" for="hq-ev-note">Note <span class="m-muted">(optional)</span></label>
        <textarea class="field-input" id="hq-ev-note" rows="2" maxlength="200" placeholder="Where, what to bring…"></textarea></div>
      <p class="sa-help">Everyone sees it on the team calendar and the dashboard.</p>
      <div class="sb-dialog-actions hq-event-actions">${editing ? `<button type="button" class="btn-secondary hq-ev-del" data-del>Delete</button>` : ""}<button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>${editing ? "Save" : "Add event"}</button></div>
    </form></div>`;
  const $ = (sel) => d.querySelector(sel);
  const close = () => {
    d.hidden = true;
    if(!document.querySelector(".sa-dialog:not([hidden])")) document.body.classList.remove("sa-dialog-open");
    if(opener && opener.focus) try{ opener.focus(); }catch(e){}
  };
  const addHour = (t) => { const m = M.toMin(t); if(m == null) return ""; const e = Math.min(m + 60, 23 * 60 + 45); return String(Math.floor(e / 60)).padStart(2, "0") + ":" + String(e % 60).padStart(2, "0"); };
  // color: follows the type until the user picks one
  let color = editing && editing.color && M.PAL[editing.color] ? editing.color : null;
  const paint = () => {
    const k = color || M.TYPE_COLOR[$("#hq-ev-type").value] || "blue";
    d.querySelectorAll(".hq-sw").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.sw === k)));
    $(".hq-sw-name").textContent = swName(k);
    return k;
  };
  const allDayOn = () => $("#hq-ev-allday").checked;
  const syncAllDay = () => { $(".hq-ev-times").hidden = allDayOn(); };
  // people
  let people = editing && Array.isArray(editing.people) ? editing.people.slice() : [];
  const paintPeople = () => {
    d.querySelectorAll("[data-person]").forEach(b => b.setAttribute("aria-pressed", String(people.includes(b.dataset.person))));
    $("[data-everyone]").setAttribute("aria-pressed", String(!people.length));
  };
  const dir = (window.HubDB && HubDB.staffDirectory) ? HubDB.staffDirectory() : Promise.resolve([]);
  Promise.resolve(dir).then(list => {
    const wrap = $(".hq-ev-people"); if(!wrap) return;
    (list || []).filter(p => p && p.active !== false && p.user_id).sort((a, b) => String(a.display_name).localeCompare(String(b.display_name))).forEach(p => {
      const b = document.createElement("button"); b.type = "button"; b.className = "hq-ev-chip"; b.dataset.person = p.user_id;
      b.textContent = p.display_name || p.email || "Staff"; wrap.appendChild(b);
    });
    paintPeople();
  }).catch(() => {});
  d.onclick = (e) => {
    if(e.target === d){ close(); return; }
    const sw = e.target.closest(".hq-sw"); if(sw){ color = sw.dataset.sw; paint(); return; }
    if(e.target.closest("[data-everyone]")){ people = []; paintPeople(); return; }
    const pb = e.target.closest("[data-person]");
    if(pb){ const id = pb.dataset.person; people = people.includes(id) ? people.filter(x => x !== id) : people.concat(id); paintPeople(); return; }
  };
  // fill
  const t0 = editing ? M.evTimes(editing) : null;
  $("#hq-ev-title").value = editing ? editing.title || "" : "";
  $("#hq-ev-date").value = editing ? editing.date : (opts.date || todayKey());
  $("#hq-ev-type").value = editing ? (EVENT_TYPES.some(t => t[0] === editing.type) ? editing.type : "other") : "event";
  $("#hq-ev-note").value = editing ? editing.note || "" : "";
  $("#hq-ev-allday").checked = editing ? t0.allDay : $("#hq-ev-type").value === "holiday";
  $("#hq-ev-start").value = editing ? (t0.allDay ? "" : editing.start) : (opts.start || "09:00");
  $("#hq-ev-end").value = editing ? (t0.allDay ? "" : (editing.end || addHour(editing.start))) : addHour(opts.start || "09:00");
  $("#hq-ev-date").min = `${today.getFullYear() - 1}-01-01`; $("#hq-ev-date").max = `${today.getFullYear() + 2}-12-31`;
  paint(); syncAllDay();
  $("#hq-ev-type").onchange = () => { if($("#hq-ev-type").value === "holiday"){ $("#hq-ev-allday").checked = true; syncAllDay(); } paint(); };
  $("#hq-ev-allday").onchange = syncAllDay;
  let endTouched = !!editing;
  $("#hq-ev-end").oninput = () => { endTouched = true; };
  $("#hq-ev-start").oninput = () => { if(!endTouched) $("#hq-ev-end").value = addHour($("#hq-ev-start").value); };
  d.querySelectorAll("[data-x]").forEach(b => b.onclick = close);
  d.onkeydown = (e) => { if(e.key === "Escape") close(); };
  const refresh = () => {
    saveCompanyEvents();
    try{ renderCompanyCalendarPanel(); renderOperationsDashboard(); renderBothCalendars(); }catch(e){}
    if(window.hqCal && hqCal.reload) try{ hqCal.reload(); }catch(e){}
    loadCompanyEventsFromDb();
  };
  if(editing) $("[data-del]").onclick = async () => {
    if(!(await hqConfirm(`Delete “${editing.title || "this event"}”? It comes off everyone’s calendar.`))) return;
    try{ await DB.remove("hub_calendar_events", editing.id); }
    catch(err){ hhNotice(`Couldn’t delete it: ${err && err.message || ""}`); return; }
    companyEvents = companyEvents.filter(e => e.id !== editing.id);
    refresh(); close(); showToast(`Deleted ${editing.title || "the event"}`);
  };
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const title = $("#hq-ev-title").value.trim(), date = $("#hq-ev-date").value;
    if(!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)){ hhNotice(!title ? "Add what the event is." : "Pick the event’s date."); return; }
    // The calendar shows Mon to Fri only, so a weekend event would never be seen.
    if(isWeekendKey(date)){ hhNotice("That’s a weekend. The calendar shows Monday to Friday, so pick a weekday."); $("#hq-ev-date").focus(); return; }
    // A date in an earlier year (or years ahead) is almost always a typo in the year; a past day this year can be logged
    // after the fact, so it only asks.
    const yr = +date.slice(0, 4), thisYr = today.getFullYear();
    if(yr < thisYr || yr > thisYr + 2){ if(!(editing && editing.date === date)){ hhNotice(`That date is in ${yr}. Check the year, then try again.`); $("#hq-ev-date").focus(); return; } }
    const type = $("#hq-ev-type").value || "event";
    const allDay = allDayOn() || type === "holiday";
    const start = $("#hq-ev-start").value, end = $("#hq-ev-end").value || addHour(start);
    if(!allDay){
      if(M.toMin(start) == null){ hhNotice("Pick a start time, or turn on All day."); $("#hq-ev-start").focus(); return; }
      if(M.toMin(end) <= M.toMin(start)){ hhNotice("End time has to be after the start."); $("#hq-ev-end").focus(); return; }
    }
    if(!editing && date < todayKey() && !(await hqConfirm(`${fmtDateYear(date)} has already passed. Add the event anyway?`, { ok: "Add event", danger: false }))) return;
    const ev = Object.assign({}, editing || {}, { id: editing ? editing.id : `event-${Date.now()}`, title, date, type,
      note: $("#hq-ev-note").value.trim(), allDay, color: paint(), people: people.slice() });
    if(allDay){ delete ev.start; delete ev.end; } else { ev.start = start; ev.end = end; }
    if(!color) ev.color = null;
    const btn = $("[data-save]"), label = btn.textContent; btn.disabled = true; btn.textContent = editing ? "Saving…" : "Adding…";
    try{
      await DB.put("hub_calendar_events", ev.id, ev);
    }catch(err){
      btn.disabled = false; btn.textContent = label;
      hhNotice(`Couldn’t save the event: ${err && err.message || ""}`);
      return;
    }
    companyEvents = companyEvents.filter(x => x.id !== ev.id).concat(ev);
    refresh(); close();
    showToast(`${editing ? "Saved" : "Added"} ${title} on ${fmtDateYear(date)}`);
  };
  d.hidden = false; document.body.classList.add("sa-dialog-open");
  setTimeout(() => $("#hq-ev-title").focus(), 60);
};

const hh53OriginalRenderTeamDayDetail = renderTeamDayDetail;
renderTeamDayDetail = function(dk){
  const el=document.getElementById("team-day-detail");
  if(!el) return;
  const reqs=requestsForDate(dk,["approved","pending"]).sort((a,b)=>String(a.employee).localeCompare(String(b.employee)));
  const evs=eventsForDate(dk);
  if(!reqs.length && !evs.length){
    el.innerHTML=`<strong>${fmtDateFull(dk)}</strong><br><span>No approved PTO, pending PTO, or company events.</span>`;
    return;
  }
  el.innerHTML=`<strong>${fmtDateFull(dk)}</strong>`+
    evs.map(e=>`<div class="team-day-row company-event-detail"><span><b>${escapeHtml(e.title)}</b><small>${escapeHtml(e.note || eventTypeLabel(e.type))}</small></span><span class="company-event-type">${escapeHtml(eventTypeLabel(e.type))}</span></div>`).join("")+
    reqs.map(r=>{const b=getPtoBalance(r.staff_id, r.employee);return `<div class="team-day-row"><span><b>${escapeHtml(r.employee)}</b><small>${escapeHtml(r.note || (isSick(r) ? "Out sick" : "PTO"))}</small></span><span class="badge badge-${r.status}">${r.status}</span><small>${isSick(r) && !r.usePto ? "Not PTO" : `${requestHours(r)} hrs, ${b.available} available`}</small></div>`;}).join("");
};

// Tapping a Team Calendar day opens its details in a small pop-up beside the day (a sheet from the bottom on phones)
// instead of below the calendar, where it was easy to miss.
let hqDayPopCell = null;
document.addEventListener("pointerdown", e => { const c = e.target.closest && e.target.closest("#cal-grid-mgr .cal-day"); if (c) hqDayPopCell = c; }, true);
function hqCloseDayPop(){ const p = document.getElementById("hq-daypop"); if (p) p.hidden = true; document.removeEventListener("pointerdown", hqDayPopOutside, true); }
function hqDayPopOutside(e){ const p = document.getElementById("hq-daypop"); if (p && !p.hidden && !p.contains(e.target) && !(e.target.closest && e.target.closest("#cal-grid-mgr .cal-day"))) hqCloseDayPop(); }
const hh53DayDetail = renderTeamDayDetail;
renderTeamDayDetail = function(dk){
  hh53DayDetail(dk);
  const src = document.getElementById("team-day-detail"); if (!src) return;
  let p = document.getElementById("hq-daypop");
  if (!p) {
    p = document.createElement("div"); p.id = "hq-daypop"; p.className = "hq-daypop"; p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "false"); p.hidden = true;
    p.addEventListener("keydown", e => { if (e.key === "Escape") hqCloseDayPop(); });
    document.body.appendChild(p);
  }
  const mgr = ["admin","manager"].includes(String((window.authUser||{}).role||"").toLowerCase());
  p.innerHTML = `<button type="button" class="hq-daypop-x" aria-label="Close" onclick="hqCloseDayPop()">&times;</button><div class="hq-daypop-body">${src.innerHTML}</div>`
    + (mgr ? `<div class="hq-daypop-acts"><button type="button" class="btn-secondary" onclick="hqCloseDayPop();addCompanyEvent();setTimeout(()=>{const d=document.getElementById('hq-ev-date');if(d)d.value='${dk}';},80)">Add event on this day</button></div>` : "");
  p.setAttribute("aria-label", "Details for " + fmtDateFull(dk));
  p.hidden = false; p.classList.remove("is-in"); void p.offsetWidth; p.classList.add("is-in");
  const phone = window.innerWidth < 640;
  p.classList.toggle("is-sheet", phone);
  if (phone || !hqDayPopCell) { p.style.left = ""; p.style.top = ""; }
  else {
    const r = hqDayPopCell.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight, m = 10;
    let left = Math.min(Math.max(m, r.left + r.width / 2 - w / 2), window.innerWidth - w - m);
    let top = r.bottom + 8; if (top + h > window.innerHeight - m) top = Math.max(m, r.top - h - 8);
    p.style.left = left + "px"; p.style.top = top + "px";
  }
  setTimeout(() => document.addEventListener("pointerdown", hqDayPopOutside, true), 0);
  const x = p.querySelector(".hq-daypop-x"); if (x) x.focus({ preventScroll: true });
};
window.hqCloseDayPop = hqCloseDayPop;
window.addEventListener("scroll", () => { const p = document.getElementById("hq-daypop"); if (p && !p.hidden && !p.classList.contains("is-sheet")) hqCloseDayPop(); }, { passive: true });

const hh53OriginalRenderCalendar = renderCalendar;
renderCalendar = function(gridId,labelId,selectable,managerView){
  hh53OriginalRenderCalendar(gridId,labelId,selectable,managerView);
  if(!managerView) return;
  const grid=document.getElementById(gridId);
  if(!grid) return;
  const cells=[...grid.querySelectorAll(".cal-day:not(.empty)")];
  cells.forEach(cell=>{
    const daySpan=cell.querySelector("span");
    if(!daySpan) return;
    const day=Number(daySpan.textContent);
    const dk=dateKey(calYear,calMonth,day);
    const evs=eventsForDate(dk);
    if(evs.length){
      cell.classList.add("event");
      cell.classList.add("selectable");
      if(!cell.querySelector(".cal-event-dot")){
        const dot=document.createElement("div");
        dot.className="cal-event-dot";
        cell.appendChild(dot);
      }
      cell.onclick=()=>renderTeamDayDetail(dk);
    }
  });
};

const hh53OriginalRenderManagerList = renderManagerList;
renderManagerList = function(){
  hh53OriginalRenderManagerList();
  const el=document.getElementById("mgr-req-list");
  if(!el) return;
  const items=[...el.querySelectorAll(".req-item")];
  let reqs=currentTab==="pending" ? allRequests.filter(r=>r.status==="pending") : allRequests;
  reqs=[...reqs].sort((a,b)=>{const ad=Array.isArray(a.dates)?a.dates[0]:a.date;const bd=Array.isArray(b.dates)?b.dates[0]:b.date;return ad.localeCompare(bd);});
  items.forEach((item,idx)=>{
    const req=reqs[idx];
    if(!req || req.status!=="pending") return;
    const left=item.querySelector(".req-item-left");
    if(left && !left.querySelector(".coverage-alert")) left.insertAdjacentHTML("beforeend", coverageAlertHtml(req));
  });
};

const hh53OriginalRenderManagerView = renderManagerView;
renderManagerView = function(){
  hh53OriginalRenderManagerView();
  renderOperationsDashboard();
  renderCompanyCalendarPanel();
};

const hh53ApproveWithCoverage = window.approveReq;
window.approveReq = async function(id){
  const req=allRequests.find(r=>r.id===id);
  if(req){
    const cov=coverageForDates(requestDates(req), id);
    if(cov.risk!=="low"){
      // Say why: people already off, a company event, or both, on the days that carry the risk.
      const risky = cov.days.filter(d=>d.risk!=="low");
      const offN = risky.some(d=>d.total), evN = risky.some(d=>d.eventCount);
      const why = offN && evN ? "Some days already have people off and a company event." : evN ? "Some days have a company event on the calendar." : "Some days already have people off.";
      const lines = risky.map(d=>{
        const bits = [];
        if(d.total) bits.push(`${d.total} ${d.total === 1 ? "person" : "people"} off`);
        if(d.eventCount) bits.push(eventsForDate(d.dk).map(e=>e.title || eventTypeLabel(e.type)).join(", "));
        return `${fmtDate(d.dk)}: ${bits.join(", ")}`;
      }).slice(0, 4).join("\n");
      if(!await hqConfirm(`${cov.risk==="high"?"High":"Medium"} coverage risk for this approval.\n\n${why}\n${lines}\n\nApprove anyway?`, { ok: 'Approve anyway', danger: false })) return;
    }
  }
  return hh53ApproveWithCoverage(id);
};

window.whTimeOffStats = function(){
  try{
    const pending = allRequests.filter(r=>r.status === 'pending').length;
    const approved = allRequests.filter(r=>r.status === 'approved').length;
    const denied = allRequests.filter(r=>r.status === 'denied').length;
    const start=todayKey();
    return {pending, approved, denied, total: allRequests.length, offToday: offCountOn(start), riskDaysNext14: countRiskDays(14), companyEvents: companyEvents.length};
  }catch(e){return {pending:'—', approved:'—', denied:'—', total:'—'};}
};

renderOperationsDashboard();
renderCompanyCalendarPanel();

// Hero HQ 5.4 - Manager Home Command Center
window.TEAM_MEMBERS = TEAM_MEMBERS;
function hh54SetText(id, value){ const el=document.getElementById(id); if(el) el.textContent=value; }
function hh54RequestLabel(r){
  const first=(requestDates(r)[0]||'');
  return `${escapeHtml(r.employee||'Employee')}, ${escapeHtml(fmtDate(first))}${requestDates(r).length>1?` +${requestDates(r).length-1} day${requestDates(r).length===2?'':'s'}`:''}`;
}
function hh54Item(title, meta, pill){
  return `<div class="mcc-item"><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(meta||'')}</small></div>${pill?`<span class="mcc-pill">${escapeHtml(pill)}</span>`:''}</div>`;
}
// Who is working today: active staff minus anyone with approved time off today. The one count used by the welcome
// card, the Team today ring (ui.js) and Manager overview, so they always agree.
window.hhTeamToday = function(){
  const now=new Date();
  const dk=dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const off=new Set(requestsForDate(dk,['approved']).map(r=>r.staff_id||r.employee));
  const total=TEAM_STAFF.length;
  const working=TEAM_STAFF.filter(x=>!off.has(x.id)&&!off.has(x.name)).length;
  return { ready: total>0, total, working, off: total-working };
};
window.hh54RenderManagerCommandCenter = function(){
  const panel=document.getElementById('hh-manager-overview');
  if(!panel) return;
  const show=typeof window.hhApplyManagerOverview==='function' ? window.hhApplyManagerOverview() : !!(window.authUser && ['admin','manager'].includes(window.authUser.role));
  if(!show) return;
  const start=todayKey();
  const weekEnd=datePlusKey(7);
  const pending=waitingOnMe().length;
  const upcomingWeek=requestsBetween(start,weekEnd,['approved','pending']).length;
  const riskDays=countRiskDays(14);
  hh54SetText('ed-admin-pto', pending);
  if (typeof window.hhUpdateTeamToday === "function") window.hhUpdateTeamToday();
  hh54SetText('mcc-upcoming-pto', upcomingWeek);
  hh54SetText('mcc-jobs-at-risk', riskDays);

  const todayList=document.getElementById('mcc-today-list');
  if(todayList){
    const todayReqs=requestsForDate(start,['approved','pending']).sort((a,b)=>String(a.employee).localeCompare(String(b.employee)));
    const todayEvents=eventsForDate(start);
    const rows=[];
    todayEvents.forEach(e=>rows.push(hh54Item(e.title, e.note || eventTypeLabel(e.type), eventTypeLabel(e.type))));
    todayReqs.forEach(r=>rows.push(hh54Item(r.employee, isSick(r) ? requestMeta(r) : `${r.status.charAt(0).toUpperCase()+r.status.slice(1)}, ${requestHours(r)} hrs`, r.status)));
    todayList.innerHTML=rows.length?rows.join(''):'No PTO or company events today.';
  }

  const nextList=document.getElementById('mcc-next-list');
  if(nextList){
    const futureReqs=requestsBetween(start,datePlusKey(14),['approved','pending'])
      .sort((a,b)=>String(requestDates(a)[0]||'').localeCompare(String(requestDates(b)[0]||''))).slice(0,4);
    const futureEvents=companyEvents.filter(e=>e.date>=start).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,3);
    const rows=[];
    futureReqs.forEach(r=>rows.push(hh54Item(hh54RequestLabel(r), isSick(r) ? requestMeta(r) : `${requestHours(r)} hrs, ${r.status}`, r.status)));
    futureEvents.forEach(e=>rows.push(hh54Item(e.title, fmtDateFull(e.date), eventTypeLabel(e.type))));
    nextList.innerHTML=rows.length?rows.join(''):'No upcoming PTO or events.';
  }
};
window.hh54RenderManagerCommandCenter();

// Start once someone is signed in (auth.js calls hhAfterSignIn); also try now in case they already are.
setTimeout(startTimeOff, 0);


// ── Out sick ─────────────────────────────────
// Managers mark someone out sick: saved already approved (nothing to approve), labelled Sick everywhere, counted as
// out for the day, never taken from PTO. The person gets a notification (see migration hub_sick_days).
window.markOutSick = function(){
  if (!isTimeOffManager()) { hhNotice("Only managers can mark someone out sick."); return; }
  const opener = document.activeElement;
  let d = document.getElementById("hq-sick-dlg");
  if (!d) { d = document.createElement("div"); d.id = "hq-sick-dlg"; d.className = "sa-dialog"; d.hidden = true; document.body.appendChild(d); }
  const ic = (n, z) => (window.hhIcon ? window.hhIcon(n, z || 22) : "");
  const t = todayKey();
  d.innerHTML = `<div class="sa-dialog-card" role="dialog" aria-modal="true" aria-labelledby="hq-sick-title">
    <div class="sa-dialog-head"><h5 id="hq-sick-title">Mark out sick</h5><button type="button" class="m-icon-btn" data-x aria-label="Close">${ic("x")}</button></div>
    <form class="sa-dialog-body hq-event-form" novalidate>
      <div class="field-row"><label class="field-label" for="hq-sick-who">Who <span class="sa-req">*</span></label>
        <select class="field-input" id="hq-sick-who" required><option value="">Pick a person</option>${TEAM_STAFF.map(x => `<option value="${escapeHtml(x.id)}">${escapeHtml(x.name)}</option>`).join("")}</select></div>
      <div class="field-row"><span class="field-label" id="hq-sick-days-l">Days <span class="sa-req">*</span></span>
        <div class="hq-sick-cal" id="hq-sick-cal" aria-labelledby="hq-sick-days-l"></div>
        <input type="hidden" id="hq-sick-from" value="${isWeekendKey(t) ? "" : t}"><input type="hidden" id="hq-sick-to" value="${isWeekendKey(t) ? "" : t}">
        <p class="hq-sick-sum" id="hq-sick-sum" aria-live="polite"></p></div>
      <label class="hq-sick-pto"><input type="checkbox" id="hq-sick-pto"> <span>Use their PTO for this (8 hours a day)</span></label>
      <div class="field-row"><label class="field-label" for="hq-sick-note">Note <span class="m-muted">(optional)</span></label>
        <input class="field-input" id="hq-sick-note" type="text" maxlength="120" placeholder="e.g. Called in at 6:30"></div>
      <p class="sa-help">Shows as Sick on the calendar and in Team today, and they get a notification. It only comes out of their PTO if you tick the box.</p>
      <div class="sb-dialog-actions hq-event-actions"><button type="button" class="btn-secondary" data-x>Cancel</button><button type="submit" class="btn-primary" data-save>Mark out sick</button></div>
    </form></div>`;
  const $ = (q) => d.querySelector(q);
  const close = () => { d.hidden = true; if (!document.querySelector(".sa-dialog:not([hidden])")) document.body.classList.remove("sa-dialog-open"); if (opener && opener.focus) try { opener.focus(); } catch(e) {} };
  d.querySelectorAll("[data-x]").forEach(b => b.onclick = close);
  d.onclick = (e) => { if (e.target === d) close(); };
  d.onkeydown = (e) => { if (e.key === "Escape") close(); };
  // Days: a range on the app's month calendar with Saturdays and Sundays greyed out; only the weekdays in it count.
  const sickDays = () => { const from = $("#hq-sick-from").value, to = $("#hq-sick-to").value || from; return /^\d{4}-\d{2}-\d{2}$/.test(from) && to >= from ? weekdaysBetween(from, to) : []; };
  const paintSum = () => {
    const ds = sickDays(), n = ds.length, pto = $("#hq-sick-pto").checked;
    $("#hq-sick-sum").textContent = !n ? "Pick the first and last day. Weekends don’t count."
      : `${n} weekday${n === 1 ? "" : "s"}${n > 1 ? `, ${fmtDate(ds[0])} – ${fmtDate(ds[n - 1])}` : `, ${fmtDate(ds[0])}`}${pto ? `, ${n * HOURS_PER_DAY} hrs PTO` : ""}`;
  };
  if (window.hqDatePick) window.hqDatePick($("#hq-sick-cal"), { range: true, value: { from: $("#hq-sick-from").value, to: $("#hq-sick-to").value },
    disabled: isWeekendKey, onStart: k => { $("#hq-sick-from").value = k; $("#hq-sick-to").value = k; paintSum(); },
    onPick: r => { $("#hq-sick-from").value = r.from; $("#hq-sick-to").value = r.to; paintSum(); } });
  $("#hq-sick-pto").onchange = paintSum;
  paintSum();
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const sid = $("#hq-sick-who").value, from = $("#hq-sick-from").value, to = $("#hq-sick-to").value || from;
    if (!sid) { hhNotice("Pick who is out sick."); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || to < from) { hhNotice("Pick the days on the calendar: tap the first day, then the last."); return; }
    if (teamDaysBetween(from, to) > 42) { hhNotice("Mark up to 30 weekdays at a time."); return; }
    const dates = weekdaysBetween(from, to);
    if (!dates.length) { hhNotice("Pick at least one weekday. Weekends don’t count."); return; }
    if (dates.length > 30) { hhNotice("Mark up to 30 weekdays at a time."); return; }
    const name = staffName(sid);
    const btn = $("[data-save]"); btn.disabled = true; btn.textContent = "Saving…";
    try {
      const res = await DB.client.from("hub_time_off_requests").insert({ id: DB.newId(), status: "approved",
        data: { type: "sick", staff_id: sid, employee: name, dates, date: dates[0], usePto: $("#hq-sick-pto").checked, hours: $("#hq-sick-pto").checked ? dates.length * 8 : 0, note: $("#hq-sick-note").value.trim() } });
      if (res.error) throw res.error;
    } catch(err) {
      btn.disabled = false; btn.textContent = "Mark out sick";
      hhNotice(`Couldn’t mark ${name} out sick: ${err && err.message || ""}`);
      return;
    }
    close();
    await loadRequests();
    showToast(`${name} marked out sick ${dates.length > 1 ? `${fmtDate(dates[0])} – ${fmtDate(dates[dates.length - 1])}` : (dates[0] === t ? "today" : fmtDate(dates[0]))}`);
  };
  d.hidden = false; document.body.classList.add("sa-dialog-open");
  setTimeout(() => $("#hq-sick-who").focus(), 60);
};
// The weekdays from one date key to another, both included.
function weekdaysBetween(from, to) {
  const out = [];
  for (let k = from, i = 0; k <= to && i < 400; i++) { if (!isWeekendKey(k)) out.push(k); k = addDaysKey(k, 1); }
  return out;
}
// A mistake: take the sick mark back (the record stays, hidden, for the history).
window.sickTakeBack = async function(id){
  const r = allRequests.find(x => x.id === id); if (!r) return;
  try {
    const res = await DB.client.from("hub_time_off_requests").update({ status: "denied" }).eq("id", id);
    if (res.error) throw res.error;
    await loadRequests();
    showToast(`Took back ${r.employee}’s sick day`);
  } catch(err) { hhNotice(`Couldn’t take it back: ${err && err.message || ""}`); }
};

// ── Team: who's off ──────────────────────────
// "Mine / Team" at the top of the page. Team shows approved time off for everyone (names and dates only; a sick day
// is just "off") and company holidays, plus pending requests for managers, as a month on wide screens and a
// "Coming up" list on phones. The Request time off dialog uses the same data for its "Also off" line.
// Data comes from hub_team_time_off (migration 20261204010000), which never returns reasons, notes, denied requests
// or the sick flag. Until that function exists it falls back to the requests already loaded, filtered the same way.
// (var, not let: renderChips runs during start-up, before this part of the file has run.)
var teamRows = null, teamSpans = [], teamLoads = {}, teamGen = 0, teamPaneOn = "mine", teamMonthY = null, teamMonthM = null;
function teamDaysBetween(a, b) { return Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5); }
function teamCovered(from, to) { return !!teamRows && teamSpans.some(s => s[0] <= from && s[1] >= to); }
function teamInvalidate() {
  teamRows = null; teamSpans = []; teamLoads = {}; teamGen++;
  const pane = document.getElementById("to-team-pane");
  if (pane && !pane.hidden) renderTeamPane();
  const dlg = document.getElementById("to-req-dlg");
  if (dlg && !dlg.hidden) renderAlsoOff();
}
// The same rules as the database function, from the requests this page already has.
function teamLocalRows(from, to) {
  const mgr = isTimeOffManager(), out = [];
  allRequests.forEach(r => {
    const ok = r.status === "approved" || r.status === "sick" || (mgr && r.status === "pending");
    if (!ok) return;
    const dates = requestDates(r).filter(dk => dk >= from && dk <= to);
    if (dates.length) out.push({ ref: r.id, staff_id: r.staff_id || null, name: r.employee || "Someone", kind: "off", status: r.status === "pending" ? "pending" : "approved", dates });
  });
  (typeof companyEvents !== "undefined" ? companyEvents : []).forEach(e => {
    if (String(e.type || "").toLowerCase() === "holiday" && e.date >= from && e.date <= to) out.push({ ref: e.id, staff_id: null, name: e.title || "Company holiday", kind: "holiday", status: "approved", dates: [e.date] });
  });
  return out;
}
async function teamFetch(from, to) {
  let rows = null; const gen = teamGen;
  if (teamDaysBetween(from, to) <= 400) {
    try {
      const res = await DB.client.rpc("hub_team_time_off", { p_from: from, p_to: to });
      if (res && !res.error && Array.isArray(res.data)) rows = res.data;
      else if (res && res.error) console.warn("Hero HQ: team time off (using loaded requests instead)", res.error.message || res.error);
    } catch (e) { console.warn("Hero HQ: team time off (using loaded requests instead)", e); }
  }
  if (gen !== teamGen) return; // the data changed while this was loading; a fresh load is on its way
  if (!rows) rows = teamLocalRows(from, to);
  if (!teamRows) teamRows = new Map();
  rows.forEach(r => {
    const key = (r.kind || "off") + ":" + r.ref;
    const cur = teamRows.get(key) || { ref: r.ref, staff_id: r.staff_id || null, name: r.name || "Someone", kind: r.kind || "off", status: r.status === "pending" ? "pending" : "approved", dates: new Set() };
    (r.dates || []).forEach(d => cur.dates.add(String(d).slice(0, 10)));
    teamRows.set(key, cur);
  });
  teamSpans.push([from, to]);
}
function ensureTeam(from, to) {
  if (teamCovered(from, to)) return Promise.resolve();
  // Load a generous window around what was asked for, so paging months and picking days rarely waits.
  const a = addDaysKey(from, -45) < from ? addDaysKey(from, -45) : from, b = teamDaysBetween(a, to) < 300 ? addDaysKey(a, 300) : to;
  const k = a + "|" + b;
  if (!teamLoads[k]) teamLoads[k] = teamFetch(a, b).finally(() => { delete teamLoads[k]; });
  return teamLoads[k];
}
// First names, with a last initial when two people share one.
function teamShortNames() {
  const full = new Set();
  if (teamRows) teamRows.forEach(r => { if (r.kind === "off") full.add(r.name); });
  const firsts = {};
  full.forEach(n => { const f = n.trim().split(/\s+/)[0]; (firsts[f] = firsts[f] || new Set()).add(n); });
  const out = {};
  full.forEach(n => { const p = n.trim().split(/\s+/); out[n] = firsts[p[0]].size > 1 && p[1] ? `${p[0]} ${p[1][0]}.` : p[0]; });
  return out;
}
function compactRun(run) {
  const a = dkParts(run[0]), b = dkParts(run[run.length - 1]);
  if (run.length === 1) return `${MON_SHORT[a.m]} ${a.d}`;
  return a.m === b.m ? `${MON_SHORT[a.m]} ${a.d}–${b.d}` : `${MON_SHORT[a.m]} ${a.d}–${MON_SHORT[b.m]} ${b.d}`;
}
// Who is off on a day: [{ name, status }] (one entry per person), and the holiday, if any.
function teamOn(dk) {
  const people = new Map(); let holiday = null;
  if (teamRows) teamRows.forEach(r => {
    if (!r.dates.has(dk)) return;
    if (r.kind === "holiday") { holiday = holiday || r.name; return; }
    const key = r.staff_id || r.name, cur = people.get(key);
    if (!cur || (cur.status === "pending" && r.status !== "pending")) people.set(key, { name: r.name, status: r.status });
  });
  return { people: [...people.values()].sort((a, b) => (a.status === "pending") - (b.status === "pending") || a.name.localeCompare(b.name)), holiday };
}

window.hqTimeoffPane = function(which) {
  if (which === "review") { if (isTimeOffManager()) { setView("view-manager"); renderManagerView(); } paintTabs("review"); return; }
  if (document.getElementById("view-manager").classList.contains("active")) setView("view-employee");
  teamPaneOn = which === "team" ? "team" : "mine";
  paintTabs(teamPaneOn);
  const team = teamPaneOn === "team";
  const mine = document.getElementById("to-mine-pane"), tp = document.getElementById("to-team-pane");
  if (mine) mine.hidden = team;
  if (tp) tp.hidden = !team;
  if (team) renderTeamPane();
};
// The tab bar: My requests / Team / Review (managers, with the waiting count).
function paintTabs(on) {
  ["mine", "team", "review"].forEach(k => { const b = document.getElementById("to-tab-" + k); if (!b) return; const sel = k === on; b.setAttribute("aria-selected", sel ? "true" : "false"); b.tabIndex = sel ? 0 : -1; });
}
(function wireTeamTabs() {
  const box = document.querySelector("#timeoff .to-tabs"); if (!box) return;
  box.addEventListener("keydown", e => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const tabs = [...box.querySelectorAll('[role="tab"]')].filter(b => !b.hidden);
    const i = tabs.findIndex(b => b.getAttribute("aria-selected") === "true");
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    const k = next.id.replace("to-tab-", "");
    window.hqTimeoffPane(k);
    next.focus();
  });
})();
// The phone's main button (and the tablet rail's): Request time off, while your own time off is showing.
(function regFab() {
  const reg = () => window.hhFab && window.hhFab("timeoff", { label: "Request Time Off", icon: "plus", run: () => window.hqOpenTimeoffRequest(), show: () => document.getElementById("view-employee").classList.contains("active") && teamPaneOn !== "team" });
  if (window.hhFab) reg(); else document.addEventListener("DOMContentLoaded", reg);
})();
window.hqTeamMonth = function(dir) {
  if (teamMonthY == null) { teamMonthY = today.getFullYear(); teamMonthM = today.getMonth(); }
  if (dir === 0) { teamMonthY = today.getFullYear(); teamMonthM = today.getMonth(); }
  else { teamMonthM += dir; if (teamMonthM > 11) { teamMonthM = 0; teamMonthY++; } if (teamMonthM < 0) { teamMonthM = 11; teamMonthY--; } }
  renderTeamPane();
};

function renderTeamPane() {
  const el = document.getElementById("to-team-pane"); if (!el || el.hidden) return;
  if (teamMonthY == null) { teamMonthY = today.getFullYear(); teamMonthM = today.getMonth(); }
  const y = teamMonthY, m = teamMonthM, tk = todayKey();
  const first = dateKey(y, m, 1), last = dateKey(y, m, new Date(y, m + 1, 0).getDate());
  const listTo = addDaysKey(tk, 60);
  const lo = first < tk ? first : tk, hi = last > listTo ? last : listTo;
  if (!teamCovered(lo, hi)) {
    if (!el.firstChild) el.innerHTML = `<div class="to-team-wait">Loading who’s off…</div>`;
    ensureTeam(lo, hi).then(() => { if (teamCovered(lo, hi)) renderTeamPane(); }).catch(e => { console.warn(e); el.innerHTML = `<div class="to-empty"><strong>Couldn’t load the team calendar</strong><span>Check your connection and try again.</span></div>`; });
    return;
  }
  const mgr = isTimeOffManager(), names = teamShortNames(), ic = (n, z) => (window.hhIcon ? window.hhIcon(n, z) : "");
  const isNow = y === today.getFullYear() && m === today.getMonth();
  // Month (wide screens)
  const startWd = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
  let cells = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d => `<div class="to-tc-dow" aria-hidden="true">${d}</div>`).join("");
  for (let i = 0; i < startWd; i++) cells += `<div class="to-tc is-empty" aria-hidden="true"></div>`;
  for (let d = 1; d <= n; d++) {
    const dk = dateKey(y, m, d), wd = (startWd + d - 1) % 7, on = teamOn(dk);
    const cls = ["to-tc"]; if (wd % 6 === 0) cls.push("is-wk"); if (dk === tk) cls.push("is-today"); if (dk < tk) cls.push("is-past"); if (on.holiday) cls.push("is-hol");
    const shown = on.people.slice(0, 3), more = on.people.length - shown.length;
    const label = fmtDateFull(dk) + (on.holiday ? `, ${on.holiday}` : "") + (on.people.length ? `: ${on.people.map(p => p.name + (p.status === "pending" ? " (pending)" : "")).join(", ")} off` : ", nobody off");
    cells += `<div class="${cls.join(" ")}" role="gridcell" aria-label="${escapeHtml(label)}"${on.people.length > 3 ? ` title="${escapeHtml(on.people.map(p => p.name).join(", "))}"` : ""}><b>${d}</b>${on.holiday ? `<em>${escapeHtml(on.holiday)}</em>` : ""}${shown.map(p => `<span class="to-tp${p.status === "pending" ? " is-pend" : ""}">${escapeHtml(names[p.name] || p.name)}</span>`).join("")}${more > 0 ? `<span class="to-tp-more">+${more} more</span>` : ""}</div>`;
  }
  for (let i = (startWd + n) % 7; i && i < 7; i++) cells += `<div class="to-tc is-empty" aria-hidden="true"></div>`;
  // Coming up (phones): the next 60 days, one row per person and run of days.
  const items = [];
  if (teamRows) teamRows.forEach(r => {
    const ds = [...r.dates].filter(dk => dk >= tk && dk <= listTo).sort(); if (!ds.length) return;
    dateRuns(ds).forEach(run => items.push({ first: run[0], html: r.kind === "holiday"
      ? timeOffRow({ first: run[0], company: true, title: r.name, meta: [WD_SHORT[dkParts(run[0]).wd], "Company holiday"], chip: "Closed", chipClass: "closed" })
      : timeOffRow({ first: run[0], title: r.name, meta: [compactRun(run), daysText(run)], chip: r.status === "pending" ? "Pending" : "Off", chipClass: r.status === "pending" ? "pending" : "approved" }) }));
  });
  items.sort((a, b) => a.first.localeCompare(b.first));
  const wkEnd = addDaysKey(tk, 6 - today.getDay()), nextEnd = addDaysKey(wkEnd, 7);
  const groups = [["This week", items.filter(x => x.first <= wkEnd)], ["Next week", items.filter(x => x.first > wkEnd && x.first <= nextEnd)], ["Later", items.filter(x => x.first > nextEnd)]].filter(g => g[1].length);
  el.innerHTML = toWeekCard() + toSoonCard(listTo) + `
    <div class="to-team-top">
      <div class="to-team-nav">
        <h2 id="to-team-title">${MONTH_NAMES[m]} ${y}</h2>
        <button type="button" class="to-nav" onclick="hqTeamMonth(-1)" aria-label="Previous month">${ic("chevron-left", 18)}</button>
        <button type="button" class="to-nav" onclick="hqTeamMonth(1)" aria-label="Next month">${ic("chevron-right", 18)}</button>
        ${isNow ? "" : `<button type="button" class="to-today" onclick="hqTeamMonth(0)">Today</button>`}
      </div>
      <div class="to-cal-key to-team-key" aria-hidden="true"><span><i class="is-appr"></i>Off</span>${mgr ? `<span><i class="is-pend"></i>Pending</span>` : ""}<span><i class="is-hol"></i>Holiday</span></div>
    </div>
    <div class="card to-team-cal" role="grid" aria-labelledby="to-team-title">${cells}</div>
    <div class="to-team-list">
      <div class="to-sec-h"><h2>Coming up</h2><small>Next 60 days</small></div>
      <section class="card to-list">${groups.length ? groups.map(([g, list]) => `<div class="to-grp">${g}</div>${list.map(x => x.html).join("")}`).join("") : `<div class="to-empty"><strong>Nobody’s off soon</strong><span>Approved time off and company holidays show up here.</span></div>`}</section>
    </div>
    <p class="to-foot-note">Shows approved time off and company holidays${mgr ? ", and pending requests (only managers see those)" : ""}. Reasons stay private.</p>`;
}

// "Also off: Ryan (Dec 22), Daniel (Dec 21–23)" under the picked days in the Request time off dialog.
function renderAlsoOff() {
  const el = document.getElementById("to-also"); if (!el) return;
  const dates = [...selectedDates].sort();
  if (!dates.length) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  const from = dates[0], to = dates[dates.length - 1];
  if (!teamCovered(from, to)) {
    el.className = "to-also is-wait";
    el.textContent = "Checking who else is off…";
    ensureTeam(from, to).then(() => { if (teamCovered(from, to)) renderAlsoOff(); else el.hidden = true; }).catch(() => { el.hidden = true; });
    return;
  }
  const sel = new Set(dates), people = new Map();
  teamRows.forEach(r => {
    if (r.kind !== "off" || (currentStaffId && r.staff_id === currentStaffId)) return;
    const hit = [...r.dates].filter(d => sel.has(d)); if (!hit.length) return;
    const key = r.staff_id || r.name, cur = people.get(key) || { name: r.name, dates: new Set(), pending: true };
    hit.forEach(d => cur.dates.add(d));
    if (r.status !== "pending") cur.pending = false;
    people.set(key, cur);
  });
  const names = teamShortNames(), ic = window.hhIcon ? window.hhIcon("users", 16) : "";
  const list = [...people.values()].sort((a, b) => [...a.dates].sort()[0].localeCompare([...b.dates].sort()[0]) || a.name.localeCompare(b.name));
  el.className = "to-also" + (list.length ? " has-people" : "");
  el.innerHTML = `<span class="to-also-ic" aria-hidden="true">${ic}</span><span>` + (list.length
    ? `<b>Also off:</b> ` + list.map(p => `${escapeHtml(names[p.name] || p.name)} (${dateRuns([...p.dates]).map(compactRun).join(", ")}${p.pending ? ", pending" : ""})`).join(", ")
    : `Nobody else is off ${dates.length > 1 ? "those days" : "that day"}.`) + `</span>`;
}

// ── Phone hero (under 1024 px; css/pgx-time.css) ──
// The blue card at the top: hours left, a bar of used / pending / left that grows when it changes, and the
// My requests / Team / Review toggle (the tab bar and the balance card step aside on phones).
let toHeroPrev = null;
function toHeroTab() {
  const mv = document.getElementById("view-manager");
  return mv && mv.classList.contains("active") ? "review" : (teamPaneOn === "team" ? "team" : "mine");
}
function paintToHero() {
  const app = document.getElementById("timeoff-app"); if (!app || !window.hqHero) return;
  let box = document.getElementById("to-hero");
  if (!box) {
    box = document.createElement("div"); box.id = "to-hero"; app.insertBefore(box, app.firstChild);
    box.addEventListener("click", e => { if (e.target.closest("[data-to-areview]")) { window.hqTimeoffPane("review"); return; } const b = e.target.closest("[data-to-seg]"); if (b && b.getAttribute("aria-selected") !== "true") window.hqTimeoffPane(b.getAttribute("data-to-seg")); });
  }
  const mine = !!currentStaffId && allRequests.some(r => r.staff_id === currentStaffId);
  app.classList.toggle("to-no-reqs", !mine);
  if (!window.hqHero.phone()) { box.innerHTML = ""; toHeroPrev = null; return; }
  const b = currentStaffId ? getPtoBalance(currentStaffId) : { annual: DEFAULT_ANNUAL_PTO_HOURS, used: 0, pending: 0, available: 0 };
  const left = Math.max(0, b.annual - b.used - b.pending), tot = Math.max(1, b.annual, b.used + b.pending + left);
  const w = { u: b.used / tot * 100, p: b.pending / tot * 100, a: left / tot * 100 };
  const days = Math.floor(b.available / 8), other = currentStaffId && currentStaffId !== myStaffId();
  const tabs = [["mine", "My requests"], ["team", "Team"]];
  if (isTimeOffManager()) tabs.push(["review", "Review"]);
  const on = toHeroTab(), idx = Math.max(0, tabs.findIndex(t => t[0] === on));
  const waiting = waitingOnMe().length;
  const prev = toHeroPrev || { w: { u: 0, p: 0, a: 0 }, avail: 0, idx, n: tabs.length };
  const bar = k => `<i class="to-hb-${k}" style="width:${prev.w[k]}%" data-w="${w[k]}"></i>`;
  const thumb = n => `transform:translateX(${n * 100}%)`;
  box.innerHTML = window.hqHero({ icon: "calendar-days", title: "Time Off", cls: "to-hero",
    sub: (other ? currentEmployee + ", " : "") + (currentStaffId ? `${days} day${days === 1 ? "" : "s"} left this year` : "Sign in to see your balance"),
    body: `<div class="pgh-big"><span class="to-hb-n">${prev.avail}</span><u>hrs left</u></div>
      <div class="to-hb" role="img" aria-label="${b.used} used, ${b.pending} pending, ${left} left of ${b.annual} hours">${bar("u")}${bar("p")}${bar("a")}</div>
      <div class="to-hb-lg"><span class="u">${b.used} used</span><span class="p">${b.pending} pending</span><span class="a">${left} left of ${b.annual}</span></div>
      <div class="to-hseg" role="tablist" aria-label="Time off" style="--n:${tabs.length}"><i class="to-hseg-th" style="${thumb(prev.n === tabs.length ? prev.idx : idx)}"></i>${tabs.map((t, i) =>
        `<button type="button" role="tab" data-to-seg="${t[0]}" aria-selected="${i === idx}">${t[1]}${t[0] === "review" && waiting ? `<em>${waiting > 99 ? "99+" : waiting}</em>` : ""}</button>`).join("")}</div>`,
    aside: toOffAside(waiting) });
  const num = box.querySelector(".to-hb-n");
  if (prev.avail !== b.available) window.hqHero.count(num, b.available, n => String(Math.round(n)), prev.avail); else num.textContent = b.available;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    box.querySelectorAll(".to-hb i").forEach(i => { i.style.width = i.getAttribute("data-w") + "%"; });
    const th = box.querySelector(".to-hseg-th"); if (th) th.style.transform = `translateX(${idx * 100}%)`;
  }));
  toHeroPrev = { w, avail: b.available, idx, n: tabs.length };
}
// Duo (css/page-hero.css): "Who's off this week" beside the hero on the inner screen, under it on the cover screen.
// It reads the same list as the Team card (toWeekPeople), so the two always agree.
let toAsideLoad = null;
function toOffAside(waiting) {
  const days = toWeekDays(), a = dkParts(days[0]), b = dkParts(days[4]);
  const range = a.m === b.m ? `${MON_SHORT[a.m]} ${a.d} – ${b.d}` : `${MON_SHORT[a.m]} ${a.d} – ${MON_SHORT[b.m]} ${b.d}`;
  if (!teamCovered(days[0], days[4]) && !toAsideLoad) toAsideLoad = ensureTeam(days[0], days[4]).then(() => { if (teamCovered(days[0], days[4])) paintToHero(); }).catch(() => {}).finally(() => { toAsideLoad = null; });
  const { list, hols } = toWeekPeople(days), pend = list.filter(p => p.pending).length;
  const rows = list.slice(0, 3).map(p => `<div class="pc-r"><span class="pc-ic to-pav" aria-hidden="true">${escapeHtml(toInitials(p.name))}</span><span class="pc-t"><b>${escapeHtml(p.name)}</b><span>${p.pending ? `<em class="is-y">Pending</em>, ` : ""}${escapeHtml(toWhen(p.days))}</span></span></div>`).join("");
  const more = list.length > 3 ? `<div class="pc-s to-a-more">and ${list.length - 3} more</div>` : "";
  const btn = isTimeOffManager() && waiting ? `<button type="button" class="pgh-abtn" data-to-areview>${window.hhIcon ? hhIcon("check-circle", 18) : ""}Review ${waiting} request${waiting === 1 ? "" : "s"}</button>` : "";
  const head = `<div class="pc-h">${list.length ? `${list.length} <small>${list.length === 1 ? "person" : "people"} off</small>` : "Everyone’s in"}</div>` +
    (list.length ? toLegend([["is-g", list.length - pend, "approved"], ["is-y", pend, "pending"]]) : `<div class="pc-s">${hols.length ? `${escapeHtml(hols[0].name)} is a company holiday.` : "Nobody has time off Monday to Friday."}</div>`);
  return { title: "Who’s off this week", meta: range, label: "Who’s off this week", cls: "to-split",
    html: `<div class="to-aside-pc">${head}${rows ? `<div class="pc-rows">${rows}</div>${more}` : ""}</div>` + btn };
}
(function wireToHero() {
  const orig = renderPtoBalances, origTabs = paintTabs;
  renderPtoBalances = function() { const r = orig.apply(this, arguments); paintToHero(); return r; };
  paintTabs = function() { const r = origTabs.apply(this, arguments); paintToHero(); return r; };
  if (window.matchMedia) { const mq = window.matchMedia("(max-width: 1023px)"); const f = () => { paintToHero(); try { renderMyRequests(); } catch (e) {} }; mq.addEventListener ? mq.addEventListener("change", f) : mq.addListener(f); }
})();

// Phones: Team opens on "Who's off this week" (Mon to Fri; from Friday on, the week ahead), as in the approved design.
function toInitials(n) { const p = String(n || "").trim().split(/\s+/); return ((p[0] || "")[0] || "").toUpperCase() + ((p[1] || "")[0] || "").toUpperCase(); }
function toWeekDays() {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate()), wd = d.getDay();
  d.setDate(d.getDate() + (wd >= 5 || wd === 0 ? (wd === 0 ? 1 : 8 - wd) : 1 - wd));
  return [0, 1, 2, 3, 4].map(i => { const x = new Date(d); x.setDate(d.getDate() + i); return dateKey(x.getFullYear(), x.getMonth(), x.getDate()); });
}
// Who is off Monday to Friday: the team calendar's rows and the requests loaded here, one entry per person.
// A person counts as pending only when none of their days this week is approved.
function toWeekPeople(days) {
  const people = new Map(), hols = new Map();
  const add = (name, dk, pending) => {
    const k = String(name || "Someone").trim().toLowerCase(), cur = people.get(k) || { name: String(name || "Someone").trim(), days: new Set(), pending: true };
    cur.days.add(dk); if (!pending) cur.pending = false; people.set(k, cur);
  };
  if (teamCovered(days[0], days[4])) days.forEach(dk => { const on = teamOn(dk); if (on.holiday && !hols.has(dk)) hols.set(dk, on.holiday); on.people.forEach(p => add(p.name, dk, p.status === "pending")); });
  teamLocalRows(days[0], days[4]).forEach(r => r.dates.forEach(dk => { if (r.kind === "holiday") { if (!hols.has(dk)) hols.set(dk, r.name); } else add(r.name, dk, r.status === "pending"); }));
  const list = [...people.values()].map(p => ({ ...p, days: [...p.days].sort() })).sort((x, y) => x.days[0].localeCompare(y.days[0]) || x.name.localeCompare(y.name));
  return { list, hols: [...hols.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([dk, name]) => ({ dk, name })) };
}
function toWhen(ds) { return dateRuns(ds).map(r => r.length === 1 ? WD_SHORT[dkParts(r[0]).wd] : `${WD_SHORT[dkParts(r[0]).wd]} – ${WD_SHORT[dkParts(r[r.length - 1]).wd]}`).join(", "); }
// Phones and the Duo: "Coming up" after this week (the next 60 days), so the Team tab is never blank under the header.
function toSoonCard(listTo) {
  const after = toWeekDays()[4], rows = [];
  if (teamRows) teamRows.forEach(r => {
    const ds = [...r.dates].filter(dk => dk > after && dk <= listTo).sort(); if (!ds.length) return;
    dateRuns(ds).forEach(run => rows.push({ first: run[0], hol: r.kind === "holiday", name: r.name, pending: r.status === "pending", run }));
  });
  rows.sort((a, b) => a.first.localeCompare(b.first) || a.name.localeCompare(b.name));
  const pend = rows.filter(x => !x.hol && x.pending).length, hols = rows.filter(x => x.hol).length, people = new Set(rows.filter(x => !x.hol).map(x => x.name)).size;
  const shown = rows.slice(0, 6), more = rows.length - shown.length;
  const html = shown.map((x, i) => `<div class="pc-r" style="--i:${i}">${toDateTile(x.first)}<span class="pc-t"><b>${escapeHtml(x.name)}</b><span>${x.hol ? "Company holiday" : `${x.pending ? `<em class="is-y">Pending</em>, ` : ""}${escapeHtml(compactRun(x.run))}, ${escapeHtml(daysText(x.run))}`}</span></span></div>`).join("");
  return `<section class="pc pc-b to-soon-card" aria-label="Coming up"><div class="pc-top"><span class="pc-l">Coming up</span><span class="to-pc-aside">Next 60 days</span></div>` +
    `<div class="pc-h">${people ? `${people} <small>${people === 1 ? "person" : "people"} off</small>` : "Nobody’s off soon"}</div>` +
    (rows.length ? toLegend([["is-g", rows.length - pend - hols, "approved"], ["is-y", pend, "pending"], ["", hols, hols === 1 ? "holiday" : "holidays"]]) : `<div class="pc-s">Approved time off and company holidays show up here.</div>`) +
    (html ? `<div class="pc-rows">${html}</div>` : "") + (more > 0 ? `<div class="pc-s to-a-more">and ${more} more</div>` : "") + `</section>`;
}
function toWeekCard() {
  const days = toWeekDays();
  const a = dkParts(days[0]), b = dkParts(days[4]);
  const range = a.m === b.m ? `${MON_SHORT[a.m]} ${a.d} – ${b.d}` : `${MON_SHORT[a.m]} ${a.d} – ${MON_SHORT[b.m]} ${b.d}`;
  // One row per person (the days they're off this week), and a row for a company holiday.
  const { list, hols } = toWeekPeople(days);
  const pend = list.filter(p => p.pending).length;
  const rows = list.map((p, i) => `<div class="pc-r" style="--i:${i}"><span class="pc-ic to-pav" aria-hidden="true">${escapeHtml(toInitials(p.name))}</span><span class="pc-t"><b>${escapeHtml(p.name)}</b><span>${p.pending ? `<em class="is-y">Pending</em>, ` : ""}${escapeHtml(toWhen(p.days))}</span></span></div>`)
    .concat(hols.map(h => `<div class="pc-r"><span class="pc-ic" aria-hidden="true">${toPcIc("star")}</span><span class="pc-t"><b>${escapeHtml(h.name)}</b><span>${WD_SHORT[dkParts(h.dk).wd]}, company holiday</span></span></div>`)).join("");
  return `<section class="pc pc-g to-wk-card" aria-label="Who’s off this week"><div class="pc-top"><span class="pc-l">Who’s off this week</span><span class="to-pc-aside">${range}</span></div>` +
    `<div class="pc-h">${list.length ? `${list.length} <small>${list.length === 1 ? "person" : "people"} off</small>` : "Everyone’s in"}</div>` +
    (list.length ? toLegend([["is-g", list.length - pend, "approved"], ["is-y", pend, "pending"]]) : `<div class="pc-s">${hols.length ? "No time off Monday to Friday." : "Nobody has time off Monday to Friday."}</div>`) +
    (rows ? `<div class="pc-rows">${rows}</div>` : "") + `</section>`;
}
// Phones: Review opens on "Waiting on you": each pending request with Decline and Approve. The full review page
// (all requests, notes, sick days, team calendar, balances, weather days) is one tap away under it.
function paintToReview() {
  const mv = document.getElementById("view-manager"); if (!mv) return;
  let box = document.getElementById("to-rv");
  if (!box) {
    box = document.createElement("div"); box.id = "to-rv"; mv.insertBefore(box, mv.firstChild);
    box.addEventListener("click", e => {
      const b = e.target.closest("[data-to-rv]"); if (!b) return;
      const id = b.getAttribute("data-to-rv-id"), act = b.getAttribute("data-to-rv");
      if (act === "more") { mv.classList.toggle("to-more"); b.setAttribute("aria-expanded", mv.classList.contains("to-more") ? "true" : "false"); return; }
      const card = b.closest(".to-rv-req"); b.disabled = true;
      if (card && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) card.classList.add("is-out");
      setTimeout(() => { (act === "approve" ? window.approveReq : window.denyReq)(id); }, card ? 300 : 0);
    });
  }
  const byDate = (a, b) => (requestDates(a)[0] || "").localeCompare(requestDates(b)[0] || "");
  const pend = waitingOnMe().sort(byDate);
  // Pending requests only an admin can decide (a manager's own, another manager's): listed, with no buttons.
  const others = allRequests.filter(r => r.status === "pending" && !r.teamOnly && !isSick(r) && !canDecide(r)).sort(byDate);
  const more = mv.classList.contains("to-more");
  box.innerHTML = `<section class="pc pc-y to-p-card" aria-label="Waiting on you"><div class="pc-top"><span class="pc-l">Waiting on you</span></div>` +
    `<div class="pc-h">${pend.length ? `${pend.length} <small>request${pend.length === 1 ? "" : "s"}</small>` : "All caught up"}</div>` +
    (pend.length ? `<div class="pc-rows">` + pend.map(r => {
      const ds = [...requestDates(r)].sort(), runs = dateRuns(ds).map(runTitle).join(", ");
      return `<div class="pc-r to-rv-req"><div class="to-rv-who"><span class="pc-ic to-pav" aria-hidden="true">${escapeHtml(toInitials(r.employee))}</span><span class="pc-t"><b>${escapeHtml(r.employee)}</b><span>${escapeHtml(runs)}, ${requestHours(r)} hrs</span></span></div>` +
        (r.note ? `<p class="to-rv-note">${escapeHtml(r.note)}</p>` : "") +
        `<div class="to-rv-acts"><button type="button" data-to-rv="deny" data-to-rv-id="${escapeHtml(r.id)}">Decline</button><button type="button" class="yes" data-to-rv="approve" data-to-rv-id="${escapeHtml(r.id)}">Approve</button></div></div>`;
    }).join("") + `</div>` : `<div class="pc-s">Nothing waiting on you.</div>`) +
    (others.length ? `<div class="pc-rows to-rv-admin">` + others.map(r => {
      const runs = dateRuns([...requestDates(r)].sort()).map(runTitle).join(", ");
      return `<div class="pc-r to-rv-req is-admin"><div class="to-rv-who"><span class="pc-ic to-pav" aria-hidden="true">${escapeHtml(toInitials(r.employee))}</span><span class="pc-t"><b>${escapeHtml(r.employee)}</b><span>${escapeHtml(runs)}, ${requestHours(r)} hrs</span><em class="to-rv-wait">${adminDecidesText(r)}</em></span></div></div>`;
    }).join("") + `</div>` : "") + `</section>` +
    `<button type="button" class="to-rv-more" data-to-rv="more" aria-expanded="${more}">All requests, sick days and balances${window.hhIcon ? hhIcon("chevron-down", 18) : ""}</button>`;
}

// ── Who may decide ───────────────────────────
// Outermost on Approve / Decline (after the note prompt and coverage wrappers above): a request this person can't
// decide (their own, or a manager's when they're a manager) never gets as far as a prompt. The database refuses it too.
["approveReq", "denyReq"].forEach(k => {
  const inner = window[k];
  window[k] = function(id) {
    const r = allRequests.find(x => x.id === id);
    if (r && !canDecide(r)) {
      const msg = r.staff_id && r.staff_id === myStaffId() ? "You can’t approve or decline your own time off. An admin decides it." : "Only an admin can approve or decline a manager’s time off.";
      if (window.hhSnack) hhSnack(msg, { kind: "error" }); else hhNotice(msg);
      return;
    }
    return inner.apply(this, arguments);
  };
});
