// hub-sm-sync: copies ServiceMinder appointments into Hero HQ (read-only toward ServiceMinder).
//
// POST {"kind": "incremental" | "full" | "manual" | "probe"}
//   Auth, one of:
//     x-sm-sync: <shared secret>    the database scheduler (hub_private.sm_tick through pg_net). The database checks it.
//     Authorization: Bearer <user>  a signed-in user, verified here with auth.getUser. Their id goes to the database,
//                                   which allows a manual run only for an active admin on the pilot list.
//   Responses: 401 {"error":"denied"} | 200 {"skip":"running"} | 200 {"ok":true,"upserted":n,"removed":n}
//              | 200 {"ok":false,"error":"<short message>"} (a full run that would remove too many jobs removes none and
//                says so in error)
//   probe (owner or scheduler only): one appointments/query call with Take 5. Writes nothing and returns key names and
//   counts only, never values.
//
// ServiceMinder endpoints called: appointments/query (the jobs) and proposal/details (line descriptions, line notes,
// customer notes and internal notes for jobs that need them, at most NOTE_CALLS per run). Both only read.
// Nothing is ever written to ServiceMinder.
// Pacing: one request at a time, at least 1 second apart, Take 500, stop on the first error, no retries.
//
// Secrets (Supabase dashboard > Edge Functions > Secrets), never in code, logs, responses or tables:
//   SERVICEMINDER_API_KEY
// SUPABASE_URL, SUPABASE_SECRET_KEYS and SUPABASE_PUBLISHABLE_KEYS are provided by Supabase (see newKey below).
// Deployed with verify_jwt off: this function does its own check (the scheduler sends no JWT).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { mapAppointment } from "./sm-map.js";
import { runPages, SmError } from "./sm-run.js";
import { runNotes } from "./sm-notes.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
// Supabase API keys. The new keys (sb_secret_..., sb_publishable_...) come as JSON maps in SUPABASE_SECRET_KEYS and
// SUPABASE_PUBLISHABLE_KEYS; the key named "default" is used. The legacy service_role/anon keys are only a fallback
// while both kinds are on, so nothing breaks before the new ones are confirmed; once the legacy keys are turned off in
// Settings > API Keys, only the new ones remain. Logs say which kind is in use, never the value.
function newKey(name: string): string {
  try {
    const k = JSON.parse(Deno.env.get(name) ?? "{}")?.default;
    return typeof k === "string" ? k : "";
  } catch { return ""; }
}
const SECRET_NEW = newKey("SUPABASE_SECRET_KEYS");
const PUBLISHABLE_NEW = newKey("SUPABASE_PUBLISHABLE_KEYS");
const SERVICE_KEY = SECRET_NEW || (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const PUBLISHABLE_KEY = PUBLISHABLE_NEW || (Deno.env.get("SUPABASE_ANON_KEY") ?? "");
console.log(`keys: ${SECRET_NEW ? "new secret" : "legacy service_role"}, ${PUBLISHABLE_NEW ? "new publishable" : "legacy anon"}`);
const SM_KEY = (Deno.env.get("SERVICEMINDER_API_KEY") ?? "").trim();
const SM_BASE = "https://serviceminder.com/api";
const TAKE = 500;
const MAX_PAGES = 40; // 20,000 appointments; the real window holds a few hundred
const GAP_MS = 1000;
// proposal/details calls per run. A manual run answers a person who is waiting, so it does fewer.
const NOTE_CALLS = 40;
const NOTE_CALLS_MANUAL = 12;
const KINDS = new Set(["incremental", "full", "manual", "probe"]);
// ServiceMinder echoes request fields (ApiKey among them) back in its responses. Those are never read, stored or
// returned; the probe also leaves the field name out of its key lists.
const HIDDEN = new Set(["ApiKey"]);
const keysOf = (o: Record<string, unknown>) => Object.keys(o).filter((k) => !HIDDEN.has(k));

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const denied = () => json(401, { error: "denied" });

// A short, safe message: never the request body, and never the key even if a message were to echo it.
function short(s: unknown): string {
  let t = String(s ?? "").replace(/\s+/g, " ").trim();
  if (SM_KEY) t = t.split(SM_KEY).join("***");
  return t.slice(0, 200) || "unknown error";
}

// One ServiceMinder call, paced: waits until at least GAP_MS after the previous one started.
let lastCall = 0;
async function sm(controller: string, action: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!SM_KEY) throw new SmError("ServiceMinder key not configured");
  const wait = lastCall + GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  let res: Response;
  try {
    res = await fetch(`${SM_BASE}/${controller}/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ApiKey: SM_KEY, ...params }),
    });
  } catch (_e) {
    throw new SmError("ServiceMinder unreachable");
  }
  if (!res.ok) { await res.body?.cancel(); throw new SmError(`ServiceMinder HTTP ${res.status}`); }
  let data: Record<string, unknown>;
  try { data = await res.json(); } catch { throw new SmError("ServiceMinder sent a response that is not JSON"); }
  const code = Number(data?.ResultCode);
  if (code !== 0) {
    // result: ServiceMinder answered and said no (sm-notes.js treats that as "nothing there" for one proposal).
    const err = new SmError(short(data?.Message) !== "unknown error" ? short(data?.Message) : `ServiceMinder ResultCode ${data?.ResultCode}`);
    (err as SmError & { result?: boolean }).result = true;
    throw err;
  }
  return data;
}

// Today in America/New_York, plus or minus days, as YYYY-MM-DD.
function etDate(offsetDays: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date());
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}

// The signed-in user's id from a token, verified with Supabase Auth. Never taken from the request body.
async function userFrom(token: string): Promise<string | null> {
  if (!token || token === PUBLISHABLE_KEY || token.startsWith("sb_") || !token.startsWith("eyJ")) return null;
  try {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return data.user.id;
  } catch { return null; }
}

// Probe access. Scheduler: hub_sm_srv_begin checks the secret before the kind, so the unknown kind 'probe' raises
// "Unknown run kind." only for a correct secret, and inserts nothing. User: hub_sm_me, as that user, must say owner.
async function probeAllowed(secret: string, token: string, user: string | null): Promise<boolean> {
  if (secret) {
    const { data, error } = await db.rpc("hub_sm_srv_begin", { p_kind: "probe", p_secret: secret, p_user: null });
    if (error) return /Unknown run kind/.test(error.message ?? "");
    if (data && typeof data === "object" && "run_id" in data) {
      // Never expected; close it so nothing is left open.
      await db.rpc("hub_sm_srv_finish", { p_run: (data as { run_id: number }).run_id, p_ok: false, p_error: "probe", p_seen: [] });
    }
    return false;
  }
  if (!user) return false;
  const asUser = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await asUser.rpc("hub_sm_me");
  return !error && !!data && (data as { can?: boolean; owner?: boolean }).can === true && (data as { owner?: boolean }).owner === true;
}

async function probe() {
  if (!SM_KEY) return json(200, { ok: false, error: "ServiceMinder key not configured" });
  let data: Record<string, unknown>;
  try {
    data = await sm("appointments", "query", {
      FromDate: etDate(-90), ThroughDate: etDate(90), IncludeContact: true, Skip: 0, Take: 5,
    });
  } catch (e) {
    return json(200, { ok: false, error: e instanceof SmError ? e.message : "probe failed" });
  }
  const list = Array.isArray(data.Appointments) ? (data.Appointments as Record<string, unknown>[]) : [];
  const appointmentKeys = new Set<string>();
  const contactKeys = new Set<string>();
  const nested: Record<string, Set<string>> = {};
  const statusCounts: Record<string, number> = {};
  const agentKeys = new Set<string>();
  const partKeys = new Set<string>();
  let contactPresent = false;
  let mapped = 0, withAgents = 0, withCustName = 0;
  for (const a of list) {
    if (!a || typeof a !== "object") continue;
    keysOf(a).forEach((k) => appointmentKeys.add(k));
    const m = mapAppointment(a);
    if (m) {
      mapped++;
      if (m.agents.length) withAgents++;
      if (m.cust && m.cust.name) withCustName++;
    }
    for (const x of Array.isArray(a.AdditionalServiceAgents) ? a.AdditionalServiceAgents : []) {
      if (x && typeof x === "object") keysOf(x).forEach((k) => agentKeys.add(k));
      const sa = (x as Record<string, unknown>)?.ServiceAgent;
      if (sa && typeof sa === "object") keysOf(sa as Record<string, unknown>).forEach((k) => agentKeys.add("ServiceAgent." + k));
    }
    for (const x of Array.isArray(a.AddOnParts) ? a.AddOnParts : []) {
      if (x && typeof x === "object") keysOf(x).forEach((k) => partKeys.add(k));
    }
    const st = String(a.Status ?? "none");
    statusCounts[st] = (statusCounts[st] ?? 0) + 1;
    const c = a.Contact;
    if (c && typeof c === "object" && !Array.isArray(c)) {
      contactPresent = true;
      for (const k of keysOf(c as Record<string, unknown>)) {
        const v = (c as Record<string, unknown>)[k];
        contactKeys.add(k);
        const inner = Array.isArray(v) ? v[0] : v;
        if (inner && typeof inner === "object") {
          nested[k] ??= new Set();
          keysOf(inner as Record<string, unknown>).forEach((x) => nested[k].add(x));
        }
      }
    }
  }
  return json(200, {
    response_keys: keysOf(data).sort(),
    returned: list.length,
    appointment_keys: [...appointmentKeys].sort(),
    contact_present: contactPresent,
    contact_keys: [...contactKeys].sort(),
    contact_nested_keys: Object.fromEntries(Object.entries(nested).map(([k, s]) => [k, [...s].sort()])),
    status_counts: statusCounts,
    additional_agent_keys: [...agentKeys].sort(),
    part_keys: [...partKeys].sort(),
    mapped, with_agents: withAgents, with_cust_name: withCustName,
  });
}

type Begin = { run_id?: number; from_date?: string; through_date?: string; updated_from?: string | null; denied?: boolean; skip?: string };

async function run(kind: string, secret: string, user: string | null): Promise<Response> {
  const b = await db.rpc("hub_sm_srv_begin", { p_kind: kind, p_secret: secret || null, p_user: secret ? null : user });
  if (b.error) {
    console.warn("hub-sm-sync: begin failed");
    return json(200, { ok: false, error: "begin failed" });
  }
  const begin = (b.data ?? {}) as Begin;
  if (begin.denied) return denied();
  if (begin.skip === "running") return json(200, { skip: "running" });
  const runId = Number(begin.run_id);
  if (!Number.isSafeInteger(runId)) return json(200, { ok: false, error: "begin failed" });

  // The page loop lives in sm-run.js so it can be tested under Node with fake callers.
  const r = await runPages({
    kind, runId, begin, sm, take: TAKE, maxPages: MAX_PAGES,
    db: {
      apply: (run: number, jobs: unknown[]) => db.rpc("hub_sm_srv_apply", { p_run: run, p_jobs: jobs }),
      finish: (run: number, ok: boolean, err: string | null, seen: number[]) =>
        db.rpc("hub_sm_srv_finish", { p_run: run, p_ok: ok, p_error: err, p_seen: seen }),
    },
    notes: () => runNotes({
      runId, sm, maxCalls: kind === "manual" ? NOTE_CALLS_MANUAL : NOTE_CALLS,
      db: {
        todo: (run: number, limit: number) => db.rpc("hub_sm_srv_notes_todo", { p_run: run, p_limit: limit }),
        save: (run: number, notes: unknown[]) => db.rpc("hub_sm_srv_notes_apply", { p_run: run, p_notes: notes }),
      },
    }),
  });
  const error: string = r.error;
  const f = r.finish;
  if (f.error) {
    console.warn(`hub-sm-sync run ${runId}: finish failed`);
    return json(200, { ok: false, error: error || "finish failed" });
  }
  const done = (f.data ?? {}) as { upserted?: number; removed?: number; skipped?: boolean };
  console.log(`hub-sm-sync run ${runId} ${kind}: ${error ? "failed: " + error : "ok"}, pages ${r.pages}, seen ${r.seen}, ` +
    `upserted ${done.upserted ?? 0}, removed ${done.removed ?? 0}${done.skipped ? ", removal skipped" : ""}` +
    (r.notes ? `, notes ${r.notes.jobs} jobs in ${r.notes.calls} calls${r.notes.error ? " (" + r.notes.error + ")" : ""}` : ""));
  if (done.skipped) return json(200, { ok: false, error: "Removal skipped: too many jobs missing from ServiceMinder reply.", upserted: Number(done.upserted ?? 0), removed: 0 });
  if (error) return json(200, { ok: false, error });
  return json(200, { ok: true, upserted: Number(done.upserted ?? 0), removed: Number(done.removed ?? 0) });
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method not allowed" });

  const secret = (req.headers.get("x-sm-sync") ?? "").trim();
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!secret && !token) return denied();
  const user = secret ? null : await userFrom(token);
  if (!secret && !user) return denied();

  let kind = "";
  try { kind = String((await req.json())?.kind ?? ""); } catch { /* handled below */ }
  if (!KINDS.has(kind)) kind = secret ? "" : "manual";
  if (!kind) return json(400, { error: "unknown kind" });

  if (kind === "probe") {
    if (!(await probeAllowed(secret, token, user))) return denied();
    return await probe();
  }
  return await run(kind, secret, user);
}

Deno.serve(async (req) => {
  // Keep the worker alive until the run is recorded, even if the caller (pg_net) stops waiting.
  const work = handle(req).catch((e) => {
    console.error("hub-sm-sync failed:", e instanceof Error ? short(e.message) : "error");
    return json(500, { ok: false, error: "internal error" });
  });
  try { (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(work); } catch { /* not available */ }
  return await work;
});
