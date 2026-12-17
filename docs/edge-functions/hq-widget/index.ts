// hq-widget v10: summary for the Hero HQ iPhone widgets (Claude app widgets).
// v10 (Tim 2026-12-17): holiday = Hero Club Holiday Rush gift orders (until 2027-01-05) for the Holiday Rush widget.
// Customers as first name + last initial only (Tim picked this 2026-12-17), city, plan, invoice amount, give-on date and
// which of the steps (Verified, Invoice sent, Paid, Certificate sent) are ticked on the board item's checklist. No address.
// Test orders ("TEST" in caps, "please ignore", "connection check" in the title) are left out.
// v9 (Tim 2026-12-15): jobs from the Cary ServiceMinder account (hub_sm_cary_jobs) count too, same crews, trucks and
// goal (the $27K/week goal is Durham and Cary combined). Cary agent ids are the same ids as Durham's. Cary jobs booked
// on an agent named "(Q/L)" are left out, as in sm-widgets. Cary estimate visits use the same QUOTES agent (25668).
// GET, public on purpose (Tim approved 2026-12-15): a Claude widget cannot hold a login.
// Counts, times, towns, truck numbers, and month revenue vs goal (dollars approved by Tim 2026-12-15).
// Never customer names, addresses or phones. Staff appear by first name only (Tim approved 2026-12-15, leaderboard and upsells). verify_jwt off; reads server side. Cached 5 minutes. Task rows show customers as first name + last initial only (Tim picked this 2026-12-15).
import { createClient } from "jsr:@supabase/supabase-js@2";

function newKey(name: string): string {
  try { const k = JSON.parse(Deno.env.get(name) ?? "{}")?.default; return typeof k === "string" ? k : ""; } catch { return ""; }
}
const KEY = newKey("SUPABASE_SECRET_KEYS") || (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const TZ = "America/New_York";
const H = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json", "Cache-Control": "public, max-age=300" };
const etDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const etHour = (d: Date) => Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(d));
// ServiceMinder status (checked 2026-12-15): 0 unscheduled, 1 scheduled, 2 on site, 3 completed, 4 cancelled.
const ONSITE = 2, DONE = 3, CANCELLED = 4;
const QUOTES_AGENT = 25668; // the QUOTES calendar in ServiceMinder = estimate visits
const LEADS_FROM = "2026-12-15"; // first_seen is only real from this day (first full sync was 12-14)
const CARY_SEEN_FROM = "2026-12-16T05:00:00Z"; // Cary first_seen starts with migration 20261215230000 (Dec 15), so earlier is not a booking day
const DURHAM = { lat: 35.994, lng: -78.8986 };
const UPSELL_PER_TECH = 500; // Tim 2026-12-15: monthly upsell goal is $500 per tech

function addDays(day: string, n: number) { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function dow(day: string) { return new Date(day + "T12:00:00Z").getUTCDay(); }
const r0 = (n: number) => Math.round(n);

async function rain(todayJobs: { start_at: string }[]) {
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${DURHAM.lat}&longitude=${DURHAM.lng}&hourly=precipitation_probability&current=temperature_2m&temperature_unit=fahrenheit&timezone=${encodeURIComponent(TZ)}&forecast_days=1`;
    const res = await fetch(u, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const w = await res.json();
    const probs: number[] = (w.hourly?.precipitation_probability ?? []).map((p: number | null) => p ?? 0);
    const hours = probs.slice(6, 20).map((p, i) => ({ h: i + 6, p }));
    const firstWet = hours.find((x) => x.p >= 50);
    const max = Math.max(0, ...hours.map((x) => x.p));
    const after = firstWet ? todayJobs.filter((j) => etHour(new Date(j.start_at)) >= firstWet.h).length : 0;
    const jobsByHour = hours.map((x) => todayJobs.filter((j) => etHour(new Date(j.start_at)) === x.h).length);
    return { tempF: w.current?.temperature_2m != null ? r0(w.current.temperature_2m) : null, max, startHour: firstWet?.h ?? null, jobsAfter: after, hours: hours.map((x, i) => ({ h: x.h, p: x.p, jobs: jobsByHour[i] })) };
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "method not allowed" }), { status: 405, headers: H });
  try {
    const now = new Date();
    const today = etDay(now);
    const month = today.slice(0, 7);
    const tomorrow = addDays(today, 1);
    const monday = addDays(today, -((dow(today) + 6) % 7));
    const week = [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
    const monthStart = month + "-01";
    const prevMonthStart = (() => { const d = new Date(monthStart + "T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7) + "-01"; })();
    const from = new Date(Date.parse(prevMonthStart + "T00:00:00Z") - 86400000).toISOString();
    const to = new Date(Math.max(Date.parse(addDays(monday, 7) + "T12:00:00Z"), Date.parse(addDays(monthStart, 32) + "T12:00:00Z"), now.getTime() + 60 * 3600000)).toISOString();
    const startOfWeek = new Date(Date.parse(monday + "T00:00:00Z") - 86400000).toISOString();

    const [jobsR, caryR, daysR, setR, agentsR, goalR, quotesR, propsR, boardR, bidsR, upsR, staffR, lbR] = await Promise.all([
      db.from("hub_sm_jobs").select("status,start_at,agent_ids,cust_city,service,total,first_seen").eq("removed", false).gte("start_at", from).lt("start_at", to),
      db.from("hub_sm_cary_jobs").select("id,status,start_at,agent_ids,agent_names,cust_city,service,total,first_seen").gte("start_at", from).lt("start_at", to),
      db.from("hub_ontime_days").select("result,review_result,checkin_at,minutes_late").eq("day", today).eq("is_test", false),
      db.from("hub_ontime_settings").select("shadow_mode").limit(1),
      db.from("hub_sm_agents").select("id,kind,truck"),
      db.from("app_settings").select("value").eq("key", "widget_goals").maybeSingle(),
      db.from("quotes").select("created_at").is("deleted_at", null).gte("created_at", monthStart + "T05:00:00Z"),
      db.from("proposals").select("published_at,first_viewed_at,revoked_at,expires_at").not("published_at", "is", null).gte("published_at", addDays(today, -60) + "T05:00:00Z"),
      db.from("hub_boards").select("id").ilike("name", "Tim%").eq("archived", false).limit(1),
      db.from("hub_bids").select("status,due_date"),
      db.from("hub_upsells").select("data").gte("data->>date", monthStart),
      db.from("hub_staff").select("user_id,display_name").eq("role", "field").eq("active", true),
      db.from("hub_leaderboard").select("data").gte("data->>date", monthStart),
    ]);
    if (jobsR.error || daysR.error) throw new Error("read failed");
    // Cary: a read error leaves Cary out rather than failing every widget.
    const caryRows = (caryR.error ? [] : caryR.data ?? [])
      .filter((j) => !(j.agent_names ?? []).some((n: string) => /\(Q\/L\)/i.test(String(n))))
      .map(({ id: _id, agent_names: _n, ...j }) => ({ ...j, first_seen: j.first_seen && j.first_seen >= CARY_SEEN_FROM ? j.first_seen : null }));

    const agents = new Map<number, { kind: string; truck: string | null }>();
    for (const a of agentsR.data ?? []) agents.set(Number(a.id), { kind: a.kind, truck: a.truck });
    const all = [...(jobsR.data ?? []), ...caryRows].filter((j) => j.status !== CANCELLED).map((j) => ({ ...j, d: etDay(new Date(j.start_at)) }));
    const work = all.filter((j) => !(j.agent_ids ?? []).map(Number).includes(QUOTES_AGENT)); // estimate visits are not revenue jobs
    const todayJobs = work.filter((j) => j.d === today).sort((a, b) => a.start_at.localeCompare(b.start_at));
    const crewKey = (j: typeof work[number]) => (j.agent_ids ?? []).slice().sort().join(",");
    const crews = new Set(todayJobs.map(crewKey).filter(Boolean));
    const done = todayJobs.filter((j) => j.status === DONE).length;
    const onSite = todayJobs.filter((j) => j.status === ONSITE).length;
    const truckOf = (ids: number[] | null) => { for (const id of ids ?? []) { const t = agents.get(Number(id))?.truck; if (t) return t.replace(/^Truck\s*/i, ""); } return null; };
    const techsOf = (ids: number[] | null) => (ids ?? []).filter((id) => agents.get(Number(id))?.kind === "person").length;
    const upcoming = todayJobs.filter((j) => j.status !== DONE && j.status !== ONSITE && new Date(j.start_at).getTime() >= now.getTime() - 15 * 60000);
    const slim = (j: typeof work[number]) => ({ at: new Date(j.start_at).getTime(), town: j.cust_city || null, service: j.service ? String(j.service).replace(/^\*+/, "").trim() : null, truck: truckOf(j.agent_ids), techs: techsOf(j.agent_ids) });

    // check-ins
    const c = { onTime: 0, late: 0, missing: 0, review: 0 };
    let last: { at: number; minutesLate: number | null } | null = null;
    for (const d of daysR.data ?? []) {
      const r = d.review_result ?? d.result;
      if (r === "on_time") c.onTime++; else if (r === "late") c.late++; else if (r === "no_checkin") c.missing++; else c.review++;
      if (d.checkin_at) { const t = Date.parse(d.checkin_at); if (!last || t > last.at) last = { at: t, minutesLate: d.minutes_late ?? null }; }
    }

    // month revenue vs goal
    const mJobs = work.filter((j) => j.d.startsWith(month));
    const sum = (xs: typeof work) => r0(xs.reduce((s, j) => s + Number(j.total ?? 0), 0));
    const doneJobs = mJobs.filter((j) => j.status === DONE || j.status === ONSITE);
    const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const daily: number[] = [];
    for (let i = 1; i <= Number(today.slice(8, 10)); i++) { const d = `${month}-${String(i).padStart(2, "0")}`; daily.push(sum(doneJobs.filter((j) => j.d === d))); }
    const goals = (goalR.data?.value ?? {}) as Record<string, number>;
    const goal = typeof goals[month] === "number" ? goals[month] : null;

    // estimates (leads)
    const est = all.filter((j) => (j.agent_ids ?? []).map(Number).includes(QUOTES_AGENT));
    const bookedOn = (d: string) => d < LEADS_FROM ? null : est.filter((j) => j.first_seen && etDay(new Date(j.first_seen)) === d).length;
    const last5: { day: string; n: number | null }[] = [];
    for (let i = 0, d = today; last5.length < 5 && i < 10; i++, d = addDays(d, -1)) if (dow(d) !== 0 && dow(d) !== 6) last5.unshift({ day: d, n: bookedOn(d) });

    // tasks (Tim's board)
    let tasks = null;
    const boardId = boardR.data?.[0]?.id;
    if (boardId) {
      const [colsR, itemsR] = await Promise.all([
        db.from("hub_board_columns").select("id,builtin,settings").eq("board_id", boardId).in("builtin", ["due", "status", "priority"]),
        db.from("hub_board_items").select("title,vals,done_at").eq("board_id", boardId).or(`done_at.is.null,done_at.gte.${startOfWeek}`),
      ]);
      const dueCol = colsR.data?.find((x) => x.builtin === "due")?.id;
      const stCol = colsR.data?.find((x) => x.builtin === "status");
      const prCol = colsR.data?.find((x) => x.builtin === "priority");
      const labels = (stCol?.settings?.labels ?? []) as { id: string; name: string; done: boolean }[];
      const prLabels = (prCol?.settings?.labels ?? []) as { id: string; name: string }[];
      const stuckIds = new Set(labels.filter((l) => /stuck/i.test(l.name)).map((l) => l.id));
      const waitIds = new Set(labels.filter((l) => /waiting/i.test(l.name)).map((l) => l.id));
      const doneIds = new Set(labels.filter((l) => l.done).map((l) => l.id));
      const hotIds = new Set(prLabels.filter((l) => /urgent|high/i.test(l.name)).map((l) => l.id));
      const weekEnd = addDays(today, 6);
      // Task rows (Tim picked "First name + last initial", 2026-12-15): n = customer as "Kim T." from a "Name: task" title,
      // t = the task with any other full name shortened the same way and parentheses dropped, cut to ~30 chars at a word.
      const KEEP = new Set("Hero Club Google Ads Drafts Christmas Thanksgiving Bronze Silver Gold Platinum Holiday Window ServiceMinder Hub Monday Tuesday Wednesday Thursday Friday Saturday Sunday Mon Tue Wed Thu Fri Sat Sun January February March April May June July August September October November December Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec Durham Raleigh Cary Chapel Hill Apex Fuquay-Varina Morrisville Wake Forest Hillsborough Mebane Garner Holly Springs Clayton Knightdale County NC".split(" "));
      const isCap = (w: string) => { const b = w.replace(/[^A-Za-z'-]/g, ""); return !!b && /^[A-Z]/.test(b) && !(b.length > 1 && b === b.toUpperCase()) && !KEEP.has(b); };
      const initials = (ws: string[]) => { const a = ws[0].replace(/[^A-Za-z'-]/g, ""), z = ws[ws.length - 1].replace(/[^A-Za-z'-]/g, ""); return ws.length > 1 && z ? `${a} ${z[0]}.` : a; };
      const nameRuns = (x: string) => { const ws = x.split(" "), out: string[] = []; for (let i = 0; i < ws.length;) { if (isCap(ws[i])) { let j = i; while (j + 1 < ws.length && (isCap(ws[j + 1]) || /^[A-Z]\.?$/.test(ws[j + 1]))) j++; if (j > i) { const tail = ws[j].match(/[^A-Za-z'-]+$/)?.[0] ?? ""; out.push(initials(ws.slice(i, j + 1)) + tail); i = j + 1; continue; } } out.push(ws[i]); i++; } return out.join(" "); };
      const capLen = (x: string, n: number) => { if (x.length <= n) return x; const cut = x.slice(0, n + 1); const sp = cut.lastIndexOf(" "); x = sp > 8 ? cut.slice(0, sp) : cut.slice(0, n);
        return x.replace(/[,;:.\-\s]+$/, "").replace(/\s+(and|or|for|to|the|a|an|of|with|from|on|in|her|his|their|him|them|whether|if)$/i, "").replace(/\s+(and|or|for|to|the|a|an|of|with|from|on|in)$/i, ""); };
      const splitTask = (raw: string) => {
        const x = String(raw || "").replace(/\s+/g, " ").trim().replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+:/g, ":").replace(/\s+/g, " ").trim();
        const m = x.match(/^(.{1,40}?[^\d]):\s+(.*)$/);
        let n = "", rest = x;
        if (m) { const ws = m[1].trim().split(" "); if (ws.length <= 3 && ws.every((w) => /^[A-Z][A-Za-z'.-]*$/.test(w) && !KEEP.has(w))) { n = initials(ws); rest = m[2]; } }
        let t = capLen(nameRuns(rest).replace(/[,;:.\-\s]+$/, ""), 30);
        t = t ? t[0].toUpperCase() + t.slice(1) : "Task";
        return { n, t };
      };
      const list: { n: string; t: string; w: string; d: number; r: number }[] = [];
      const t = { dueToday: 0, late: 0, stuck: 0, waiting: 0, urgent: 0, open: 0, noDate: 0, dueWeek: 0, oldestLateDays: 0, doneToday: 0, doneWeek: 0 };
      for (const it of itemsR.data ?? []) {
        const v = (it.vals ?? {}) as Record<string, string>;
        if (it.done_at) { const dd = etDay(new Date(it.done_at)); if (dd >= monday) t.doneWeek++; if (dd === today) t.doneToday++; continue; }
        if (stCol && doneIds.has(v[stCol.id])) continue;
        t.open++;
        const due = dueCol ? v[dueCol] : null;
        if (!due) t.noDate++;
        else if (due === today) t.dueToday++;
        else if (due < today) { t.late++; t.oldestLateDays = Math.max(t.oldestLateDays, Math.round((Date.parse(today) - Date.parse(String(due).slice(0, 10))) / 86400000)); }
        if (due && due >= today && due <= weekEnd) t.dueWeek++;
        { const dd = due ? Math.round((Date.parse(String(due).slice(0, 10)) - Date.parse(today)) / 86400000) : 0;
          const w = !due ? "" : due < today ? "late" : due === today ? "today" : due <= weekEnd ? "week" : "later";
          const hot = prCol && hotIds.has(v[prCol.id]) ? 1 : 0;
          const r = w === "late" ? 0 : w === "today" ? 1 : w === "week" ? 2 : w === "later" ? 3 : 4;
          list.push({ ...splitTask((it as { title?: string }).title ?? ""), w: w === "later" ? "week" : w, d: Math.abs(dd), r: r * 1000 - (w === "late" ? Math.abs(dd) : -Math.abs(dd)) - hot * 0.5 }); }
        if (stCol && stuckIds.has(v[stCol.id])) t.stuck++;
        if (stCol && waitIds.has(v[stCol.id])) t.waiting++;
        if (prCol && hotIds.has(v[prCol.id])) t.urgent++;
      }
      list.sort((a, b) => a.r - b.r);
      tasks = { ...t, list: list.slice(0, 40).map(({ n, t: tt, w, d }) => ({ n, t: tt, w, d })) };
    }

    // estimate calendar (Leads v2): full history, unlike first_seen
    const estWeek = week.map((d) => ({ day: d, n: est.filter((j) => j.d === d).length }));
    const estNext = est.filter((j) => new Date(j.start_at).getTime() >= now.getTime() - 15 * 60000).sort((a, b) => a.start_at.localeCompare(b.start_at))[0];

    // week v2: per day jobs, done, dollars scheduled
    const weekDays = week.map((d) => { const js = work.filter((j) => j.d === d); return { day: d, jobs: js.length, done: js.filter((j) => j.status === DONE).length, dollars: sum(js) }; });
    const jobsLeftWeek = work.filter((j) => j.d >= today && j.d <= week[4] && j.status !== DONE && j.status !== ONSITE).length;

    // trucks now
    const byTruck = new Map<string, typeof todayJobs>();
    for (const j of todayJobs) { const tk = truckOf(j.agent_ids) ?? "?"; if (!byTruck.has(tk)) byTruck.set(tk, []); byTruck.get(tk)!.push(j); }
    const trucks = [...byTruck.entries()].filter(([k]) => k !== "?").sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([truck, js]) => {
      const left = js.filter((j) => j.status !== DONE && j.status !== ONSITE);
      return { truck, jobs: js.length, done: js.filter((j) => j.status === DONE).length, onSite: js.some((j) => j.status === ONSITE), left: left.length, nextAt: left[0] ? new Date(left[0].start_at).getTime() : null, nextTown: left[0]?.cust_city || null };
    });

    // residential vs commercial (this month, booked and done)
    const isCom = (j: typeof work[number]) => /commercial/i.test(String(j.service ?? ""));
    const mix = { com: sum(mJobs.filter(isCom)), res: sum(mJobs.filter((j) => !isCom(j))), comDone: sum(doneJobs.filter(isCom)), resDone: sum(doneJobs.filter((j) => !isCom(j))), comJobs: mJobs.filter(isCom).length, resJobs: mJobs.filter((j) => !isCom(j)).length };

    // average ticket: completed paid jobs, this month vs last
    const prevMonth = prevMonthStart.slice(0, 7);
    const paid = (m: string) => work.filter((j) => j.d.startsWith(m) && j.status === DONE && Number(j.total ?? 0) > 0);
    const avg = (xs: typeof work) => xs.length ? r0(xs.reduce((a, j) => a + Number(j.total), 0) / xs.length) : null;
    const ticket = { month: avg(paid(month)), jobs: paid(month).length, last: avg(paid(prevMonth)), lastJobs: paid(prevMonth).length, res: avg(paid(month).filter((j) => !isCom(j))), com: avg(paid(month).filter(isCom)) };

    // commercial bids: government bids board + proposals sent in the last 60 days
    const CLOSED = /won|lost|declin|no.?bid|closed|pass|archiv|award/i;
    const openBids = (bidsR.data ?? []).filter((b) => !CLOSED.test(String(b.status ?? "")));
    const dues = openBids.map((b) => b.due_date).filter((d) => d && d >= today).sort();
    const liveProps = (propsR.data ?? []).filter((p) => !p.revoked_at && (!p.expires_at || Date.parse(p.expires_at) > now.getTime()));
    const unseen = liveProps.filter((p) => !p.first_viewed_at).map((p) => Date.parse(p.published_at));
    const bids = { open: openBids.length, nextDueDays: dues[0] ? Math.round((Date.parse(dues[0]) - Date.parse(today)) / 86400000) : null,
      proposals: liveProps.length, viewed: liveProps.length - unseen.length, notViewed: unseen.length,
      oldestNotViewedDays: unseen.length ? Math.floor((now.getTime() - Math.min(...unseen)) / 86400000) : null };

    // upsells this month (approved, test entries left out) vs goal
    const ups = (upsR.data ?? []).map((u) => u.data as Record<string, unknown>).filter((u) => String(u.date ?? "").startsWith(month) && !/^test$/i.test(String(u.customer ?? "").trim()));
    const upOk = ups.filter((u) => u.status === "approved");
    const first = (n: unknown) => { const f = String(n ?? "").trim().split(/\s+/)[0] ?? ""; return f ? f[0].toUpperCase() + f.slice(1).toLowerCase() : "?"; };
    const techs = (staffR.data ?? []).map((x) => ({ id: String(x.user_id), name: first(x.display_name) }));
    const perTech = techs.map((tk) => { const mine = upOk.filter((u) => String(u.staff_id ?? "") === tk.id); return { name: tk.name, count: mine.length, amount: r0(mine.reduce((a, u) => a + Number(u.amount ?? 0), 0)) }; }).sort((a, b) => b.amount - a.amount);
    const upsells = { count: upOk.length, amount: r0(upOk.reduce((a, u) => a + Number(u.amount ?? 0), 0)), pending: ups.filter((u) => !u.status || u.status === "pending").length,
      perTechGoal: UPSELL_PER_TECH, goal: UPSELL_PER_TECH * techs.length, techs: perTech, daysInMonth, dayOfMonth: Number(today.slice(8, 10)) };

    // crew leaderboard this month: points by first name, with the mix of what earned them
    const lb = new Map<string, { name: string; points: number; star5: number; compliment: number; upsells: number; asked: number }>();
    for (const tk of techs) lb.set(tk.id, { name: tk.name, points: 0, star5: 0, compliment: 0, upsells: 0, asked: 0 });
    for (const row of lbR.data ?? []) {
      const e = row.data as Record<string, unknown>;
      if (!String(e.date ?? "").startsWith(month)) continue;
      const id = String(e.staff_id ?? e.employee ?? "");
      if (!lb.has(id)) lb.set(id, { name: first(e.employee), points: 0, star5: 0, compliment: 0, upsells: 0, asked: 0 });
      const x = lb.get(id)!, v = Number(e.value ?? 1) || 0, cat = String(e.category ?? "");
      x.points += v;
      if (cat === "star5" || cat === "compliment" || cat === "upsells" || cat === "asked") x[cat] += v;
    }
    const leaderboard = [...lb.values()].filter((x) => x.name !== "?").sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));

    // Hero Club Holiday Rush (until 2027-01-05): gift orders the Hero Club site sends to Tim's board.
    let holiday = null;
    if (today <= "2027-01-05") {
      const hr = await db.from("hub_board_items").select("id,title,vals,checklist,created_at").eq("created_by_name", "Hero Club site")
        .gte("created_at", "2026-12-01T00:00:00Z").order("created_at", { ascending: false }).limit(100);
      const STEPS = ["Verified", "Invoice sent", "Paid", "Certificate sent"], IDS = ["hr-verified", "hr-invoice", "hr-paid", "hr-cert"];
      const short = (n: string) => { const ws = String(n || "").replace(/[^A-Za-z' .-]/g, " ").trim().split(/\s+/).filter(Boolean); if (!ws.length) return ""; const z = ws[ws.length - 1]; return ws.length > 1 ? `${ws[0]} ${z[0].toUpperCase()}.` : ws[0]; };
      const pick = (t: string, re: RegExp) => (re.exec(t)?.[1] ?? "").trim();
      const orders = (hr.data ?? []).filter((it) => /^(gift|holiday plan):/i.test(String(it.title ?? "")) && !/\bTEST\b|please ignore|connection check/.test(String(it.title ?? ""))).map((it) => {
        const strs = Object.values((it.vals ?? {}) as Record<string, unknown>).filter((v): v is string => typeof v === "string");
        const notes = strs.find((v) => /\nNext:|GIFT ORDER|HOLIDAY OFFER/i.test(v)) ?? "";
        const contact = strs.find((v) => v !== notes && /@|\d{3}/.test(v) && v.indexOf(",") > 0) ?? "";
        const title = String(it.title ?? ""), gift = /^gift:/i.test(title) || /^GIFT ORDER/i.test(notes);
        const buyer = contact.split(",")[0].trim() || pick(title, /\(from ([^)]+)\)/i);
        const to = gift ? (pick(notes, /For:\s*([^\n(]+)/i) || pick(title, /for (.+?) \(/i)) : (buyer || pick(title, /for (.+?) \(/i));
        const home = pick(notes, /(?:Their home|Home):\s*([^\n]+)/i);
        const plan = (pick(notes, /Plan:\s*(Bronze|Silver|Gold)/i) || pick(title, /(Bronze|Silver|Gold)/i) || "Plan");
        const steps = gift ? STEPS : STEPS.slice(0, 3);
        const list = Array.isArray(it.checklist) ? it.checklist as { id?: string; t?: string; done?: boolean }[] : [];
        return { id: it.id, gift, plan: plan[0].toUpperCase() + plan.slice(1).toLowerCase(), to: short(to) || "Hero Club order", from: gift ? short(buyer) || null : null,
          city: (home.split(",")[1] ?? "").trim() || null, amt: Number(pick(notes, /invoice for \$([\d,]+(?:\.\d+)?)/i).replace(/,/g, "")) || 0,
          giveOn: gift ? pick(notes, /Deliver on:\s*(\d{4}-\d{2}-\d{2})/i) || null : null, at: Date.parse(it.created_at),
          steps, done: steps.map((n, i) => list.some((s) => s && s.done === true && (s.id === IDS[i] || s.t === n))) };
      });
      holiday = { ends: "2027-01-05", count: orders.length, open: orders.filter((o) => !o.done.every(Boolean)).length, total: Math.round(orders.reduce((a, o) => a + o.amt, 0) * 100) / 100, orders };
    }

    const [wx] = await Promise.all([rain(todayJobs)]);
    const body = {
      v: 10,
      cary: !caryR.error,
      day: today,
      at: now.toISOString(),
      jobs: { total: todayJobs.length, done, onSite, toGo: todayJobs.length - done - onSite, crews: crews.size },
      next: upcoming[0] ? slim(upcoming[0]) : null,
      upNext: upcoming.slice(0, 8).map(slim),
      tomorrow: work.filter((j) => j.d === tomorrow).length, // number, kept for the v1 Today widget
      tomorrowInfo: (() => { const t = work.filter((j) => j.d === tomorrow).sort((a, b) => a.start_at.localeCompare(b.start_at)); return { jobs: t.length, crews: new Set(t.map(crewKey).filter(Boolean)).size, first: t[0] ? new Date(t[0].start_at).getTime() : null }; })(),
      week: weekDays,
      jobsLeftWeek,
      trucks,
      mix,
      ticket,
      bids,
      upsells,
      leaderboard,
      checkins: { ...c, total: (daysR.data ?? []).length, shadow: setR.data?.[0]?.shadow_mode ?? null, last },
      revenue: { month, goal, done: sum(doneJobs), scheduled: sum(mJobs.filter((j) => j.status !== DONE && j.status !== ONSITE)), booked: sum(mJobs), daysInMonth, daily },
      quotes: (() => { const pm = (propsR.data ?? []).filter((p) => etDay(new Date(p.published_at)) >= monthStart); return { built: quotesR.data?.length ?? 0, sent: pm.length, viewed: pm.filter((p) => p.first_viewed_at).length }; })(),
      estimates: { bookedToday: bookedOn(today), onCalendarToday: est.filter((j) => j.d === today).length, last5, week: estWeek, weekTotal: estWeek.reduce((a, x) => a + x.n, 0), left: est.filter((j) => j.d >= today && j.d <= week[4] && new Date(j.start_at).getTime() >= now.getTime() - 15 * 60000).length, next: estNext ? { at: new Date(estNext.start_at).getTime(), town: estNext.cust_city || null } : null },
      tasks,
      weather: wx,
      holiday,
    };
    return new Response(JSON.stringify(body), { headers: H });
  } catch (_e) {
    return new Response(JSON.stringify({ error: "unavailable" }), { status: 500, headers: { ...H, "Cache-Control": "no-store" } });
  }
});
