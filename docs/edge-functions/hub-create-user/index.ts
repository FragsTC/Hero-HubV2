// hub-create-user: lets a Hero HQ admin add a login for a new person (Admin Panel > Add User).
//
// POST (from Hero HQ, with the admin's own session) {"email": "...", "password": "..."} -> {"user": {"id", "email"}}
//   Creates the login with the email already confirmed, so they can sign in straight away with the temporary password.
//   Public sign-up stays switched off for the project; this is the only way in, and only active admins may use it.
//   The new login gets its hub_staff row from the hub_add_new_login trigger (inactive field tech); Hero HQ then sets
//   their name, role and switches them on, as before.
// Only Hero HQ's sites may call it from a browser.
// Deployed with verify_jwt off (the platform check only understands the legacy keys); the caller's session is checked
// here with auth.getUser, and anyone without one gets 401.
//
// SUPABASE_URL and SUPABASE_SECRET_KEYS are provided by Supabase.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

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
console.log(`keys: ${SECRET_NEW ? "new secret" : "legacy service_role"}`);
const HERO_HQ = [
  "https://windowherohq.vercel.app",
  "https://hero-hub-window-hero-rdu1.vercel.app",
  "https://hero-hub-red.vercel.app",
  "https://hero-hub-git-claude-materialm-redesign-window-hero-rdu1.vercel.app",
];

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin") ?? "";
  const allowed = HERO_HQ.includes(origin);
  const cors: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
    ...(allowed ? { "Access-Control-Allow-Origin": origin } : {}),
  };
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers: cors });
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  if (!allowed) return json(403, { error: "Not allowed from this site." });

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: who } = await admin.auth.getUser(jwt);
  const caller = who?.user;
  if (!caller) return json(401, { error: "Sign in to Hero HQ first." });

  const { data: staff } = await admin.from("hub_staff").select("role, active").eq("user_id", caller.id).maybeSingle();
  if (!staff?.active || staff.role !== "admin") return json(403, { error: "Only admins can add users." });

  let body: { email?: unknown; password?: unknown } = {};
  try { body = await req.json(); } catch { return json(400, { error: "Send an email and a temporary password." }); }
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json(400, { error: "That email doesn't look right." });
  if (password.length < 8 || password.length > 72) return json(400, { error: "The temporary password needs at least 8 characters." });

  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    const m = String(error.message || "");
    if (/already|registered|exists/i.test(m)) return json(409, { error: "That email already has a login." });
    if (/password/i.test(m)) return json(400, { error: "That password isn't strong enough. Use 8 or more characters with a number." });
    return json(500, { error: "Couldn't add the login. Try again." });
  }
  return json(200, { user: { id: data.user?.id, email: data.user?.email } });
});
