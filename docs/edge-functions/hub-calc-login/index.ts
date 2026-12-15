// hub-calc-login: lets Hero HQ open the pricing calculator already signed in.
//
// POST (from Hero HQ, with the signed-in person's own session) -> {"token_hash": "..."}
//   A one-time sign-in code for that same person, which the calculator trades for its own session
//   (supabase.auth.verifyOtp({ token_hash, type: "magiclink" })). Nothing is emailed. The code works once and expires.
//   Only active admins and managers get one: the calculator's quotes are theirs only (see hub_staff_and_roles).
//   Hero HQ's own session is never shared, so neither app's sign-in can end the other's.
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
  const user = who?.user;
  if (!user?.email) return json(401, { error: "Sign in to Hero HQ first." });

  const { data: staff } = await admin.from("hub_staff").select("role, active").eq("user_id", user.id).maybeSingle();
  if (!staff?.active || !["admin", "manager"].includes(staff.role)) {
    return json(403, { error: "Only admins and managers can use the pricing calculator." });
  }

  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: user.email });
  const code = data?.properties?.hashed_token;
  if (error || !code) return json(500, { error: "Couldn't make a sign-in code." });
  return json(200, { token_hash: code });
});
