// hub-geocode: geocodes On-Time first-job addresses once each with the US Census geocoder (free, no key) and stores
// the result in hub_ontime_geocodes (docs/migrations/20261215120000_ontime_step2.sql).
//
// POST {}  works the queue: up to LIMIT addresses that hub_ontime_geo_srv_todo lists (never asked yet, or an error
//          up to 3 tries 15 minutes apart), one Census call at a time, GAP_MS apart, each with a TIMEOUT_MS limit; the
//          results go back through hub_ontime_geo_srv_save (ok with lat/lng, not_found, or error). A lat/lng a manager
//          typed by hand ('manual') is never overwritten.
//   Auth, one of:
//     x-ontime-geo: <shared secret>  the database scheduler (hub_private.ontime_tick through pg_net). The database
//                                    checks it against setting ontime_geo_auth.
//     Authorization: Bearer <user>   a signed-in manager or admin (after a manual or CSV save), verified here with
//                                    auth.getUser; the database checks the role.
//   Responses: 401 {"error":"denied"} | 200 {"ok":true,"done":n,"found":n,"not_found":n,"errors":n}
//              | 200 {"ok":false,"error":"<short message>"}
//
// Addresses go to the Census geocoder only; nothing else leaves. Addresses are never logged (counts only).
// Secrets: none of its own. SUPABASE_URL, SUPABASE_SECRET_KEYS, SUPABASE_PUBLISHABLE_KEYS are provided by Supabase.
// Optional env GEOCODE_DEFAULT_STATE (default "NC"): added to an address that has no ZIP and no state.
// Deployed with verify_jwt off: this function does its own check (the scheduler sends no JWT).
//
// Deploy (after applying docs/migrations/20261215120000_ontime_step2.sql):
//   1. supabase functions deploy hub-geocode --no-verify-jwt   (deploy index.ts and census.js together)
//   2. Point the hourly tick at it (once):
//        insert into hub_private.settings (key, value)
//        values ('ontime_geo_url', 'https://<project-ref>.supabase.co/functions/v1/hub-geocode')
//        on conflict (key) do update set value = excluded.value;
//   The migration already schedules pg_cron job 'hub-ontime-tick' ('1 * * * *') and creates the shared secret
//   (setting ontime_geo_auth). No other secrets. Until the URL is set the tick just queues addresses.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { censusUrl, parseCensus } from "./census.js";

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
const DEFAULT_STATE = (Deno.env.get("GEOCODE_DEFAULT_STATE") ?? "NC").trim();
const LIMIT = 25;
const GAP_MS = 300;
const TIMEOUT_MS = 15000;

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const denied = () => json(401, { error: "denied" });

async function userFrom(token: string): Promise<string | null> {
  if (!token || token === PUBLISHABLE_KEY || token.startsWith("sb_") || !token.startsWith("eyJ")) return null;
  try {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return data.user.id;
  } catch { return null; }
}

type Todo = { norm: string; address: string };
type Result = { norm: string; status: string; lat?: number; lng?: number; matched?: string; error?: string };

async function geocode(address: string): Promise<Omit<Result, "norm">> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(censusUrl(address, DEFAULT_STATE), { headers: { Accept: "application/json" }, signal: ctl.signal });
    if (!res.ok) { await res.body?.cancel(); return { status: "error", error: `Census HTTP ${res.status}` }; }
    let body: unknown;
    try { body = await res.json(); } catch { return { status: "error", error: "Census reply is not JSON" }; }
    return parseCensus(body);
  } catch (_e) {
    return { status: "error", error: ctl.signal.aborted ? "Census timed out" : "Census unreachable" };
  } finally { clearTimeout(timer); }
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const secret = (req.headers.get("x-ontime-geo") ?? "").trim();
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!secret && !token) return denied();
  const user = secret ? null : await userFrom(token);
  if (!secret && !user) return denied();
  const auth = await db.rpc("hub_ontime_geo_srv_auth", { p_secret: secret || null, p_user: user });
  if (auth.error || auth.data !== true) return denied();

  const todo = await db.rpc("hub_ontime_geo_srv_todo", { p_limit: LIMIT });
  if (todo.error) { console.warn("hub-geocode: todo failed"); return json(200, { ok: false, error: "todo failed" }); }
  const list = (Array.isArray(todo.data) ? todo.data : []) as Todo[];
  const out: Result[] = [];
  for (let i = 0; i < list.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, GAP_MS));
    out.push({ norm: list[i].norm, ...(await geocode(list[i].address)) });
  }
  if (out.length) {
    const saved = await db.rpc("hub_ontime_geo_srv_save", { p_rows: out });
    if (saved.error) { console.warn("hub-geocode: save failed"); return json(200, { ok: false, error: "save failed" }); }
  }
  const count = (s: string) => out.filter((r) => r.status === s).length;
  const summary = { ok: true, done: out.length, found: count("ok"), not_found: count("not_found"), errors: count("error") };
  console.log(`hub-geocode ${secret ? "scheduler" : "manager"}: ${JSON.stringify(summary)}`);
  return json(200, summary);
}

Deno.serve(async (req) => {
  const work = handle(req).catch((e) => {
    console.error("hub-geocode failed:", e instanceof Error ? e.message.slice(0, 200) : "error");
    return json(500, { ok: false, error: "internal error" });
  });
  try { (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(work); } catch { /* not available */ }
  return await work;
});
