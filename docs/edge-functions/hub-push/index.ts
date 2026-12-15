// hub-push: sends Hero Hub notifications to staff phones with Web Push.
//
// POST {"id": <hub_notifications.id>}  (called by the database through pg_net, see
//   migrations/20261130040000_hub_notifications.sql). Needs the x-hub-push-secret header; the database checks it.
//   Loads the notification and the recipient's devices, sends the push, removes devices that are gone (404/410)
//   and records the result in hub_notifications.push_state.
// GET  -> {"publicKey": "...", "configured": true}  for a signed-in staff member, so the app can subscribe without
//   the key being written into its code.
//
// Secrets (Supabase dashboard > Edge Functions > Secrets), never in code:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  from `npx web-push generate-vapid-keys`
//   VAPID_SUBJECT (optional)             mailto:you@example.com or https://your-site; defaults to the Hero HQ site
// SUPABASE_URL, SUPABASE_SECRET_KEYS and SUPABASE_PUBLISHABLE_KEYS are provided by Supabase.
// Deployed with verify_jwt off (the platform check only understands the legacy keys): POST is checked by its secret in
// the database, GET by the caller's own session through hub_is_staff.
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
// Supabase API keys: the new ones (sb_secret_/sb_publishable_) from SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS
// (key "default"); the legacy service_role/anon keys only as a fallback until they are turned off. They are sent on
// the apikey header only (they are not JWTs). Logs say which kind is in use, never the value.
function newKey(name: string): string {
  try {
    const k = JSON.parse(Deno.env.get(name) ?? "{}")?.default;
    return typeof k === "string" ? k : "";
  } catch { return ""; }
}
const SECRET_NEW = newKey("SUPABASE_SECRET_KEYS");
const SERVICE_KEY = SECRET_NEW || (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const PUBLISHABLE_NEW = newKey("SUPABASE_PUBLISHABLE_KEYS");
const PUBLISHABLE_KEY = PUBLISHABLE_NEW || (Deno.env.get("SUPABASE_ANON_KEY") ?? "");
console.log(`keys: ${SECRET_NEW ? "new secret" : "legacy service_role"}, ${PUBLISHABLE_NEW ? "new publishable" : "legacy anon"}`);
const VAPID_PUBLIC = (Deno.env.get("VAPID_PUBLIC_KEY") ?? "").trim();
const VAPID_PRIVATE = (Deno.env.get("VAPID_PRIVATE_KEY") ?? "").trim();
// The contact Apple and Google require with every push: mailto:<email> or https://<site>. It travels openly with each
// push, so it is not a secret. When the VAPID_SUBJECT secret is missing or not in that shape, use the Hero HQ site.
const HUB_SITE = "https://hero-hub-window-hero-rdu1.vercel.app";
const SUBJECT_OK = /^(mailto:[^@\s]+@[^@\s]+\.[A-Za-z]{2,}|https:\/\/[^\s]+)$/;
const RAW_SUBJECT = (Deno.env.get("VAPID_SUBJECT") ?? "").trim();
const VAPID_SUBJECT = SUBJECT_OK.test(RAW_SUBJECT) ? RAW_SUBJECT : HUB_SITE;

// Why pushes can't be sent, or "" when they can.
let notReady = "";
{
  const missing = [["VAPID_PUBLIC_KEY", VAPID_PUBLIC], ["VAPID_PRIVATE_KEY", VAPID_PRIVATE], ["VAPID_SUBJECT", VAPID_SUBJECT]]
    .filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) notReady = "not configured: missing " + missing.join(", ");
  else {
    try { webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE); }
    catch (e) { notReady = "not configured: " + (e instanceof Error ? e.message : String(e)); }
  }
}

// The push service's own reason for a refusal (Apple sends {"reason":"BadJwtToken"}), so push_state says why.
// On a refusal of the sender's signature, also say whether VAPID_SUBJECT has the shape Apple accepts; never its value.
function pushReason(e: unknown): string {
  const body = String((e as { body?: unknown }).body ?? "");
  let reason = "";
  try { reason = String(JSON.parse(body).reason ?? ""); } catch { reason = body.replace(/\s+/g, " ").trim(); }
  reason = reason.replace(/[^\w .:-]/g, "").slice(0, 60);
  let hint = "";
  if (/jwt|vapid|auth/i.test(reason)) {
    const subj = VAPID_SUBJECT.toLowerCase();
    hint = !/^(mailto:[^@\s]+@[^@\s]+\.[a-z]{2,}|https:\/\/[^\s]+)$/.test(subj) ? "; subject is not mailto:<email> or https://<site>"
      : /example\.(com|org|net)|localhost/.test(subj) ? "; subject is a placeholder address" : "; subject shape ok, check the key pair";
  }
  return reason ? ` (${reason}${hint})` : "";
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// bearer: a user's session JWT, or "" to act as the key alone (the new keys go on the apikey header only).
async function rpc(fn: string, args: unknown, auth: { key: string; bearer: string }) {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: auth.key };
  if (auth.bearer) headers.Authorization = `Bearer ${auth.bearer}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers,
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}
const service = { key: SERVICE_KEY, bearer: "" };

type Job = {
  id: number; kind: string; title: string; body: string; url: string; ref: string; unread: number;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[];
};

async function handlePush(req: Request) {
  const secret = req.headers.get("x-hub-push-secret") ?? "";
  if (!secret) return json(401, { error: "missing secret" });
  let id = 0;
  try { id = Number((await req.json()).id); } catch { /* handled below */ }
  if (!Number.isSafeInteger(id) || id <= 0) return json(400, { error: "id required" });

  const job = await rpc("hub_push_job", { p_id: id, p_secret: secret }, service);
  if (!job.ok) {
    const denied = job.status === 401 || job.status === 403 || JSON.stringify(job.data).includes("bad secret");
    console.warn(`hub-push ${id}: job lookup failed (${job.status})`);
    return json(denied ? 401 : 502, { error: denied ? "bad secret" : "lookup failed" });
  }
  const n = job.data as Job | null;
  if (!n) return json(404, { error: "no such notification" });

  if (notReady) {
    console.warn(`hub-push ${id}: ${notReady}`);
    await rpc("hub_push_done", { p_id: id, p_secret: secret, p_state: notReady, p_gone: [] }, service);
    return json(503, { error: notReady });
  }

  // Declarative Web Push (Safari, iOS 18.4+): "web_push": 8030 lets iOS show the alert and set the number on the app icon
  // (app_badge) by itself, even if the service worker doesn't run. "mutable" still lets our service worker handle it
  // where it runs. The plain fields alongside are what our service worker and other browsers read.
  const url = n.url || "#";
  const tag = `${n.kind}:${n.ref || n.id}`;
  const unread = Math.max(0, Number(n.unread) || 0);
  const payload = JSON.stringify({
    web_push: 8030,
    mutable: true,
    notification: {
      title: n.title || "Hero HQ", body: n.body || "", tag, lang: "en-US", dir: "ltr", silent: false,
      navigate: `${HUB_SITE}/${url.charAt(0) === "#" ? url : "#"}`,
      app_badge: String(unread),
    },
    id: n.id, title: n.title, body: n.body, url, tag, unread,
  });
  const gone: string[] = [];
  let sent = 0;
  const errors: string[] = [];
  await Promise.all(n.subscriptions.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        TTL: 60 * 60 * 24, urgency: "high",
      });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode ?? 0;
      if (code === 404 || code === 410) gone.push(s.endpoint);
      else errors.push(code ? `HTTP ${code}` + pushReason(e) : (e instanceof Error ? e.message : String(e)).slice(0, 80));
    }
  }));
  const state = n.subscriptions.length === 0 ? "no devices"
    : `sent ${sent}/${n.subscriptions.length}` + (gone.length ? `, removed ${gone.length}` : "") +
      (errors.length ? `, failed: ${errors.join("; ")}` : "");
  const done = await rpc("hub_push_done", { p_id: id, p_secret: secret, p_state: state, p_gone: gone }, service);
  if (!done.ok) console.warn(`hub-push ${id}: could not record result (${done.status})`);
  console.log(`hub-push ${id}: ${state}`);
  return json(200, { id, state, sent, removed: gone.length });
}

// The public key, for signed-in staff only.
async function handleKey(req: Request) {
  const auth = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!auth || auth.startsWith("sb_") || !auth.startsWith("eyJ")) return json(401, { error: "sign in first" });
  const staff = await rpc("hub_is_staff", {}, { key: PUBLISHABLE_KEY, bearer: auth });
  if (!staff.ok || staff.data !== true) return json(403, { error: "staff only" });
  return json(200, { publicKey: notReady ? null : VAPID_PUBLIC, configured: !notReady });
}

Deno.serve(async (req) => {
  try {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method === "GET") return await handleKey(req);
    if (req.method === "POST") return await handlePush(req);
    return json(405, { error: "method not allowed" });
  } catch (e) {
    console.error("hub-push failed:", e instanceof Error ? e.message : e);
    return json(500, { error: "internal error" });
  }
});
