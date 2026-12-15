// sm-widgets v7: public, read-only numbers for the ServiceMinder iPhone widgets (Tim approved "numbers only", 2026-12-15).
// GET, no auth (verify_jwt off). Returns dollars and counts ONLY: no customer names, towns, phones or addresses.
// Reads Hero HQ's copy of ServiceMinder jobs (hub_sm_jobs, synced every 20 min, + hub_sm_history), Cary's jobs
// (hub_sm_cary_jobs, synced every 20 min) and hub_sm_agents.
import { createClient } from "jsr:@supabase/supabase-js@2";

function newKey(name: string): string {
  try { const k = JSON.parse(Deno.env.get(name) ?? "{}")?.default; return typeof k === "string" ? k : ""; } catch { return ""; }
}
const KEY = newKey("SUPABASE_SECRET_KEYS") || (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", KEY, { auth: { persistSession: false, autoRefreshToken: false } });
// revenue each truck should book per weekday (Tim, 2026-12-15)
const TRUCK_TARGETS = [1200, 1200, 1200, 1200, 750];
// office closed: no target on these days (New Year, July 4, Thanksgiving, Christmas Eve, Christmas; Tim 2026-12-15)
const closed = (d: string) => { const md = d.slice(5), y = +d.slice(0, 4), m = +d.slice(5, 7), day = +d.slice(8, 10);
  if (md === "01-01" || md === "07-04" || md === "12-24" || md === "12-25") return true;
  if (m === 11) { const firstDow = new Date(Date.UTC(y, 10, 1)).getUTCDay(), thanks = 1 + ((4 - firstDow + 7) % 7) + 21; return day === thanks; }
  return false; };
// who is out (approved time off) lowers that day's target: field techs $1,200 each, Ryan $750 (Tim 2026-12-15)
const RYAN = "7eab5f67-d798-4191-b612-c5fe19d15f0a", RYAN_TARGET = 750, TECH_TARGET = 1200;
const TZ = "America/New_York";
const H = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json", "Cache-Control": "public, max-age=300" };
const DONE = 3, ONSITE = 2, CANCELLED = 4, QUOTES_AGENT = 25668;
const etDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const addDays = (day: string, n: number) => { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = (day: string) => new Date(day + "T12:00:00Z").getUTCDay();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: H });
type Row = { id: number; contact_id: number | null; status: number | null; start_at: string; agent_ids: number[] | null; total: number | null };
const COLS = "id,contact_id,status,start_at,agent_ids,total";

async function all(table: string, filter: (q: any) => any, cols = COLS): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const r = await filter(db.from(table).select(cols)).order("id").range(from, from + 999);
    if (r.error) throw new Error("read failed");
    out.push(...(r.data ?? []));
    if ((r.data ?? []).length < 1000) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "GET") return json(405, { error: "method not allowed" });
  try {
    const now = new Date(), today = etDay(now), month = today.slice(0, 7), dom = Number(today.slice(8, 10));
    const pm = (() => { const d = new Date(month + "-15T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
    const [jobs, hist, caryRaw, agentsR, offR, staffR] = await Promise.all([
      all("hub_sm_jobs", (q) => q.eq("removed", false)),
      all("hub_sm_history", (q) => q),
      all("hub_sm_cary_jobs", (q) => q, COLS + ",agent_names"),
      db.from("hub_sm_agents").select("truck"),
      db.from("hub_time_off_requests").select("data").eq("status", "approved"),
      db.from("hub_staff").select("user_id,role"),
    ]);
    if (agentsR.error || offR.error || staffR.error) throw new Error("read failed");
    const roles = new Map((staffR.data ?? []).map((x: any) => [String(x.user_id), x.role]));
    const lose = new Map<string, number>();
    for (const r of offR.data ?? []) {
      const o: any = r.data ?? {}, ds: string[] = Array.isArray(o.dates) && o.dates.length ? o.dates : o.date ? [o.date] : [];
      const id = String(o.staff_id ?? ""), per = id === RYAN ? RYAN_TARGET : roles.get(id) === "field" ? TECH_TARGET : 0;
      const share = Math.min(1, (Number(o.hours) > 0 ? Number(o.hours) / ds.length : 8) / 8);
      for (const d of ds) lose.set(d, (lose.get(d) ?? 0) + per * share);
    }
    const ids = new Set(jobs.map((j) => j.id));
    const isEst = (a: number[] | null) => (a ?? []).map(Number).includes(QUOTES_AGENT);
    // Cary's ServiceMinder account (Tim 2026-12-15): same trucks and targets, more jobs. Its estimate calendar is found by
    // name ("QUOTES", "Q/L"); its contact ids get an offset so they never match a Durham contact.
    const cary = (caryRaw as (Row & { agent_names?: string[] })[])
      .filter((j) => !(j.agent_names ?? []).some((n) => /quote|\(q\/l\)/i.test(String(n))))
      .map((j) => ({ ...j, agent_ids: [], contact_id: j.contact_id ? j.contact_id + 1e12 : null }));
    const w = [...jobs, ...hist.filter((h) => !ids.has(h.id)), ...cary].filter((j) => j.status !== CANCELLED && !isEst(j.agent_ids)).map((j) => ({ ...j, d: etDay(new Date(j.start_at)), t: Number(j.total) || 0 }));
    const sum = (xs: typeof w) => Math.round(xs.reduce((s, j) => s + j.t, 0));

    // capacity: next 10 weekdays, booked job dollars vs the trucks' daily targets
    const trucks = (agentsR.data ?? []).filter((a) => a.truck).length || 1;
    const perDay = TRUCK_TARGETS.slice(0, trucks).reduce((s, x) => s + x, 0);
    const days: { date: string; booked: number; avail: number }[] = [];
    for (let i = 0, d = today; days.length < 10 && i < 20; i++, d = addDays(d, 1)) {
      if (dow(d) === 0 || dow(d) === 6 || closed(d)) continue;
      const avail = Math.max(0, Math.round(perDay - (lose.get(d) ?? 0)));
      if (avail > 0) days.push({ date: d, booked: sum(w.filter((j) => j.d === d)), avail });
    }

    // this week and next week, Monday to Friday, past days included (Tim 2026-12-15), and the calendar month
    const dayRow = (d: string) => ({ date: d, booked: sum(w.filter((j) => j.d === d)), avail: Math.max(0, Math.round(perDay - (lose.get(d) ?? 0))) });
    const monday = addDays(today, -((dow(today) + 6) % 7));
    const weekDays: { date: string; booked: number; avail: number }[] = [];
    for (let i = 0; i < 12; i++) { const d = addDays(monday, i); if (dow(d) === 0 || dow(d) === 6 || closed(d)) continue; const r = dayRow(d); if (r.avail > 0) weekDays.push(r); }
    const monthDays: { date: string; booked: number; avail: number }[] = [];
    for (let d = month + "-01"; d.startsWith(month); d = addDays(d, 1)) { if (dow(d) === 0 || dow(d) === 6 || closed(d)) continue; const r = dayRow(d); if (r.avail > 0) monthDays.push(r); }
    const monthTotal = { month, booked: monthDays.reduce((s, x) => s + x.booked, 0), avail: monthDays.reduce((s, x) => s + x.avail, 0), workDays: monthDays.length };

    // work done (completed or on-site job dollars) this month vs last month by the same day
    const doneIn = (m: string) => w.filter((j) => j.d.startsWith(m) && Number(j.d.slice(8, 10)) <= dom && (j.status === DONE || j.status === ONSITE));
    const daily: { date: string; amount: number }[] = [];
    for (let i = 1; i <= dom; i++) { const d = month + "-" + String(i).padStart(2, "0"); daily.push({ date: d, amount: sum(w.filter((j) => j.d === d && (j.status === DONE || j.status === ONSITE))) }); }

    // new vs repeat this month: a customer whose first job ever is this month is new
    const first = new Map<number, string>();
    for (const j of w) if (j.contact_id) { const f = first.get(j.contact_id); if (!f || j.d < f) first.set(j.contact_id, j.d); }
    const mJobs = w.filter((j) => j.d.startsWith(month) && j.contact_id);
    const isNew = (j: typeof w[number]) => (first.get(j.contact_id!) ?? "").startsWith(month);

    // due for a repeat: last completed job 6 to 18 months ago, nothing booked since
    const last = new Map<number, typeof w[number]>(), fut = new Set<number>();
    for (const j of w) if (j.contact_id) {
      if (j.status === DONE) { const l = last.get(j.contact_id); if (!l || j.start_at > l.start_at) last.set(j.contact_id, j); }
      if ([0, 1, 2].includes(j.status ?? -1) && j.d >= addDays(today, -1)) fut.add(j.contact_id);
    }
    const lo = now.getTime() - 548 * 864e5, hi = now.getTime() - 182 * 864e5;
    const due = [...last.entries()].filter(([c, j]) => !fut.has(c) && +new Date(j.start_at) >= lo && +new Date(j.start_at) < hi).map(([, j]) => j);
    const byMonth: Record<string, number> = {};
    for (const j of due) { const m = j.d.slice(0, 7); byMonth[m] = (byMonth[m] ?? 0) + 1; }

    return json(200, {
      v: 7, at: now.toISOString(), today,
      target: { perDay, trucks, perWeek: perDay * 5 },
      days, weekDays, monthTotal, monthDays,
      workDone: { month, mtd: sum(doneIn(month)), lastMonthByNow: sum(doneIn(pm)), daily },
      mix: { newJobs: mJobs.filter(isNew).length, repeatJobs: mJobs.filter((j) => !isNew(j)).length, newRev: sum(mJobs.filter(isNew)), repeatRev: sum(mJobs.filter((j) => !isNew(j))) },
      repeats: { count: due.length, value: sum(due), byMonth },
    });
  } catch (_e) {
    return json(500, { error: "unavailable" });
  }
});
