// sm-board v1: data for the ServiceMinder widget board (artifact AvmXnBNyHz4x91fw7Dwct2).
// GET with header x-board-pin. The PIN is the BOARD_PIN secret (Supabase > Edge Functions > Secrets).
// Reads only Hero HQ's own copy of ServiceMinder jobs (hub_sm_jobs, synced every 20 min by hub-sm-sync) and
// hub_sm_agents. Calls nothing outside Supabase and writes nothing.
// Returns customer first names and towns for the board's lists; never phones or street addresses.
// verify_jwt off: the board is a static page with no Hero HQ login; the PIN is the check. Wrong PINs are slowed down.
import { createClient } from "jsr:@supabase/supabase-js@2";

function newKey(name: string): string {
  try { const k = JSON.parse(Deno.env.get(name) ?? "{}")?.default; return typeof k === "string" ? k : ""; } catch { return ""; }
}
const KEY = newKey("SUPABASE_SECRET_KEYS") || (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const PIN = (Deno.env.get("BOARD_PIN") ?? "").trim();
const DAY_TARGET = Number(Deno.env.get("BOARD_TRUCK_DAY_TARGET") ?? "1250") || 1250; // revenue one truck should book on a normal weekday
const TZ = "America/New_York";
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "x-board-pin", "Content-Type": "application/json", "Cache-Control": "private, no-store" };
const DONE = 3, ONSITE = 2, CANCELLED = 4, QUOTES_AGENT = 25668;
const etDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const etLocal = (d: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const addDays = (day: string, n: number) => { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = (day: string) => new Date(day + "T12:00:00Z").getUTCDay();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: H });
function same(a: string, b: string) { if (!a || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "GET") return json(405, { error: "method not allowed" });
  if (!PIN) return json(503, { error: "board not set up" });
  if (!same(req.headers.get("x-board-pin") ?? "", PIN)) { await new Promise((r) => setTimeout(r, 1200)); return json(401, { error: "wrong pin" }); }
  try {
    const now = new Date(), today = etDay(now), month = today.slice(0, 7);
    const pm = (() => { const d = new Date(month + "-15T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
    const dom = Number(today.slice(8, 10));
    const [jobsR, agentsR] = await Promise.all([
      db.from("hub_sm_jobs").select("id,contact_id,status,start_at,duration_min,agent_ids,cust_name,cust_city,service,total").eq("removed", false).gte("start_at", pm + "-01T00:00:00Z").lt("start_at", new Date(now.getTime() + 20 * 86400000).toISOString()),
      db.from("hub_sm_agents").select("id,name,kind,truck"),
    ]);
    // contacts' first job ever (from the whole synced history) for new vs repeat
    const firstR = await db.from("hub_sm_jobs").select("contact_id,start_at,status,agent_ids").eq("removed", false).neq("status", CANCELLED).order("start_at", { ascending: true }).limit(5000);
    if (jobsR.error || agentsR.error || firstR.error) throw new Error("read failed");
    const agents = new Map<number, { name: string; kind: string; truck: string | null }>();
    for (const a of agentsR.data ?? []) agents.set(Number(a.id), { name: a.name, kind: a.kind, truck: a.truck });
    const isEst = (ids: number[] | null) => (ids ?? []).map(Number).includes(QUOTES_AGENT);
    const crewOf = (ids: number[] | null) => { for (const id of ids ?? []) { const a = agents.get(Number(id)); if (a?.truck) return a.truck; } for (const id of ids ?? []) { const a = agents.get(Number(id)); if (a?.kind === "truck") return a.name; } return "Unassigned"; };
    const first = (n: string | null) => String(n ?? "").trim().split(/\s+/)[0] || "Customer";
    const work = (jobsR.data ?? []).filter((j) => j.status !== CANCELLED && !isEst(j.agent_ids)).map((j) => ({ ...j, d: etDay(new Date(j.start_at)) }));
    const appt = (j: typeof work[number]) => ({ AppointmentId: j.id, DateTime: etLocal(new Date(j.start_at)), ServiceAgentName: crewOf(j.agent_ids), ServiceName: String(j.service ?? "").replace(/^\*+/, "").trim(), Total: Number(j.total ?? 0), Duration: j.duration_min ?? 0, Status: j.status, Contact: { Name: first(j.cust_name), City: j.cust_city ?? "" } });
    const week: string[] = []; for (let i = 0; i < 7; i++) week.push(addDays(today, i));
    const sum = (xs: typeof work) => Math.round(xs.reduce((s, j) => s + Number(j.total ?? 0), 0));
    const doneIn = (m: string, uptoDay: number) => work.filter((j) => j.d.startsWith(m) && Number(j.d.slice(8, 10)) <= uptoDay && (j.status === DONE || j.status === ONSITE));

    // capacity: next 10 work days (Mon to Sat), booked job dollars vs trucks x daily revenue target (Saturday half)
    const trucks = [...agents.values()].filter((a) => a.truck).length || 1;
    const capacity: { date: string; booked: number; avail: number }[] = [];
    for (let i = 0, d = today; capacity.length < 10 && i < 20; i++, d = addDays(d, 1)) {
      if (dow(d) === 0) continue;
      const avail = trucks * DAY_TARGET * (dow(d) === 6 ? 0.5 : 1);
      const booked = Math.round(work.filter((j) => j.d === d).reduce((s, j) => s + (Number(j.total) || 0), 0));
      capacity.push({ date: d, booked: Math.min(booked, Math.round(avail * 1.5)), avail: Math.round(avail) });
    }

    // new vs repeat this month (a contact's first synced job in this month = new)
    const firstSeen = new Map<number, string>();
    for (const j of firstR.data ?? []) if (j.contact_id && !isEst(j.agent_ids) && !firstSeen.has(Number(j.contact_id))) firstSeen.set(Number(j.contact_id), etDay(new Date(j.start_at)));
    const historyFrom = (firstR.data ?? [])[0] ? etDay(new Date(firstR.data![0].start_at)) : today;
    const mJobs = work.filter((j) => j.d.startsWith(month) && j.contact_id);
    const isNew = (j: typeof work[number]) => (firstSeen.get(Number(j.contact_id)) ?? "").startsWith(month);
    const mix = { newJobs: mJobs.filter(isNew).length, repeatJobs: mJobs.filter((j) => !isNew(j)).length, newRev: sum(mJobs.filter(isNew)), repeatRev: sum(mJobs.filter((j) => !isNew(j))), historyFrom };

    return json(200, {
      v: 1, source: "hero-hq", today, at: now.toISOString(),
      appointmentsToday: work.filter((j) => j.d === today).map(appt),
      appointmentsWeek: work.filter((j) => week.includes(j.d)).map(appt),
      collected: { mtd: sum(doneIn(month, dom)), lastMonthByNow: sum(doneIn(pm, dom)), basis: "completed jobs" },
      capacity, basis: "dollars", dayTarget: DAY_TARGET, trucks,
      mix,
    });
  } catch (_e) {
    return json(500, { error: "unavailable" });
  }
});
