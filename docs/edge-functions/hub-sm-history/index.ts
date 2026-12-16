// hub-sm-history: fills public.hub_sm_history with older ServiceMinder jobs for the widget board
// (Due for a repeat, new vs repeat customers). Read-only toward ServiceMinder. Leaves hub_sm_jobs alone.
//
// POST, header x-sm-sync: <scheduler secret> (the same secret hub-sm-sync uses; checked by hub_sm_history_ok).
//   {"kind":"pull","from":"YYYY-MM-DD","through":"YYYY-MM-DD"}  pages appointments/query for that window (max 200 days)
//   {"kind":"probe", "paths"?: [...], "params"?: {...}}  tries a short list of read endpoints for invoices, proposals and leads with Take 1 and returns
//                     only whether each answered, its ResultCode, its top-level key names and list lengths. No values.
//   "account": "durham" (default) or "cary" picks the ServiceMinder key. Cary rows go to hub_sm_cary_jobs.
//   {"kind":"sync","account":"cary","from","through"}  the 20-minute Cary job (same as pull).
// Pacing: one request at a time, 1 second apart, Take 500, stop on the first error.
// Durham history (hub_sm_history): name, town, service, total, date, status, agents. Never phones or street addresses.
// Cary (hub_sm_cary_jobs, v6): also street, zip, phone, duration and line items, because Hero HQ's Jobs page shows
// Cary jobs to the techs who work them. Phones are kept only for jobs in the last 90 days (as on hub_sm_jobs).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { mapAppointment } from "./sm-map.js";

function newKey(name: string): string {
  try { const k = JSON.parse(Deno.env.get(name) ?? "{}")?.default; return typeof k === "string" ? k : ""; } catch { return ""; }
}
const KEY = newKey("SUPABASE_SECRET_KEYS") || (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const KEYS: Record<string, string> = {
  durham: (Deno.env.get("SERVICEMINDER_API_KEY") ?? "").trim(),
  cary: (Deno.env.get("SERVICEMINDER_API_KEY_CARY") ?? "").trim(),
};
let SM_KEY = KEYS.durham; // set per request by "account" (durham default)
const SM_BASE = "https://serviceminder.com/api";
const TAKE = 500, MAX_PAGES = 30, GAP_MS = 1000;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const short = (s: unknown) => { let t = String(s ?? "").replace(/\s+/g, " ").trim(); for (const k of Object.values(KEYS)) if (k) t = t.split(k).join("***"); return t.slice(0, 160); };
const keysOf = (o: unknown) => o && typeof o === "object" && !Array.isArray(o) ? Object.keys(o as object).filter((k) => k !== "ApiKey").sort() : [];

let lastCall = 0;
async function sm(path: string, params: Record<string, unknown>) {
  const wait = lastCall + GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const res = await fetch(`${SM_BASE}/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ApiKey: SM_KEY, ...params }),
  });
  const http = res.status;
  let data: Record<string, unknown> | null = null;
  try { data = await res.json(); } catch { /* not json */ }
  return { http, data };
}

const isDay = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

async function pull(from: string, through: string, account: string) {
  const cary = account === "cary";
  if (!isDay(from) || !isDay(through) || from > through) return json(400, { error: "bad window" });
  if ((Date.parse(through) - Date.parse(from)) / 86400000 > 200) return json(400, { error: "window over 200 days" });
  let skip = 0, pages = 0, seen = 0, stored = 0, done = false;
  const all: Record<string, unknown>[] = [];
  while (pages < MAX_PAGES) {
    const { http, data } = await sm("appointments/query", { FromDate: from, ThroughDate: through, IncludeContact: true, Skip: skip, Take: TAKE });
    pages++;
    if (http !== 200 || !data) return json(200, { ok: false, error: `ServiceMinder HTTP ${http}`, pages, seen, stored });
    if (Number(data.ResultCode) !== 0) return json(200, { ok: false, error: short(data.Message) || `ResultCode ${data.ResultCode}`, pages, seen, stored });
    const list = Array.isArray(data.Appointments) ? data.Appointments as Record<string, unknown>[] : [];
    const rows = list.map(mapAppointment).filter(Boolean).map((m) => ({
      id: m.id, contact_id: m.contact_id, start_local: m.start_local, status: m.status, service: m.service, total: m.total,
      agents: m.agents, name: m.cust?.name ?? null, city: m.cust?.city ?? null,
      // Cary only (v6): what the Hero HQ Jobs page shows a tech. hub_sm_cary_apply keeps phones for recent jobs only.
      ...(cary ? { street: m.cust?.street ?? null, zip: m.cust?.zip ?? null, phone: m.cust?.phone ?? null,
                   duration_min: m.duration_min, lines: m.lines } : {}),
    }));
    seen += list.length;
    if (cary) all.push(...rows);
    else if (rows.length) {
      const r = await db.rpc("hub_sm_history_apply", { p_jobs: rows });
      if (r.error) return json(200, { ok: false, error: "store failed", pages, seen, stored });
      stored += Number(r.data ?? 0);
    }
    if (list.length < TAKE) { done = true; break; }
    skip += TAKE;
  }
  if (cary) {
    // Cary: one write for the whole window; only a complete window may delete jobs ServiceMinder no longer returns.
    const r = await db.rpc("hub_sm_cary_apply", done ? { p_jobs: all, p_from: from, p_through: through } : { p_jobs: all });
    if (r.error) return json(200, { ok: false, error: "store failed", pages, seen, stored });
    stored = Number(r.data ?? 0);
  }
  console.log(`hub-sm-history ${account} pull ${from}..${through}: pages ${pages}, seen ${seen}, stored ${stored}`);
  return json(200, { ok: true, from, through, pages, seen, stored });
}

// Read endpoints worth a try. Only the answer's shape comes back.
const PROBES = ["invoices/query", "invoice/query", "proposals/query", "proposal/query", "leads/query", "lead/query", "payments/query", "tasks/query"];
async function probe(paths: unknown, extra: unknown) {
  const today = new Date().toISOString().slice(0, 10), from = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const list = Array.isArray(paths) ? paths.filter((x) => typeof x === "string" && /^[a-z]+\/(query|search|list)$/i.test(x)).slice(0, 10) : PROBES;
  const more = extra && typeof extra === "object" && !Array.isArray(extra) ? extra as Record<string, unknown> : {};
  delete more.ApiKey;
  const out = [];
  for (const p of list) {
    try {
      const { http, data } = await sm(p, { FromDate: from, ThroughDate: today, Skip: 0, Take: 1, ...more });
      const lists = data ? Object.fromEntries(Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).length])) : {};
      const itemKeys = data ? Object.fromEntries(Object.entries(data).filter(([, v]) => Array.isArray(v) && (v as unknown[]).length).map(([k, v]) => [k, keysOf((v as unknown[])[0])])) : {};
      out.push({ endpoint: p, http, resultCode: data?.ResultCode ?? null, message: data ? short(data.Message) : null, keys: keysOf(data), lists, itemKeys });
    } catch (_e) { out.push({ endpoint: p, error: "unreachable" }); }
  }
  return json(200, { ok: true, probes: out });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const secret = (req.headers.get("x-sm-sync") ?? "").trim();
  const ok = secret ? await db.rpc("hub_sm_history_ok", { p_secret: secret }) : { data: false };
  if (ok.data !== true) return json(401, { error: "denied" });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty */ }
  const account = body.account === "cary" ? "cary" : "durham";
  SM_KEY = KEYS[account];
  if (!SM_KEY) return json(200, { ok: false, error: `ServiceMinder key not configured (${account})` });
  if (body.kind === "probe") return await probe(body.paths, body.params);
  if (body.kind === "pull" || (body.kind === "sync" && account === "cary")) return await pull(String(body.from ?? ""), String(body.through ?? ""), account);
  return json(400, { error: "unknown kind" });
});
