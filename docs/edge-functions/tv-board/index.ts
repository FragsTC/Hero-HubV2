// tv-board: the shop TV's read-only leaderboard feed.
//
// GET with header x-tv-code: <tv code>  -> 200 with public.hub_tv_board(code), where each person's photo_path is replaced by
//   `photo`, a 1-hour signed 256x256 URL from the private hub-profile-photos bucket (null when there is none).
//   Wrong or missing code -> 401 {"error":"expired"}. Anything else -> 500 {"error":"unavailable"}.
// The code goes in the x-tv-code header so it never lands in request logs (a query string is logged). The old
// ?code=<tv code> form is still accepted for one release (8.76.0) so a TV set up before then keeps working.
// OPTIONS -> CORS preflight. Every other method -> 405.
//
// Deployed with verify_jwt = false: the TV has no login, the code is the credential. hub_tv_board is granted to
// service_role only and returns null unless sha256(code) matches hub_tv.token_hash. The code is never logged.
// SUPABASE_URL and SUPABASE_SECRET_KEYS are provided by Supabase; nothing secret lives in this file.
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
const BUCKET = "hub-profile-photos";
const PHOTO_TTL = 3600;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-tv-code",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

type Person = { photo_path?: string | null; photo?: string | null; [k: string]: unknown };
type Period = { people?: Person[] };
type Board = { week?: Period; month?: Period; [k: string]: unknown };

async function board(code: string): Promise<{ ok: boolean; status: number; data: Board | null }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/hub_tv_board`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SERVICE_KEY },
    body: JSON.stringify({ p_code: code }),
  });
  const text = await res.text();
  let data: Board | null = null;
  try { data = text ? JSON.parse(text) : null; } catch { return { ok: false, status: res.status, data: null }; }
  return { ok: res.ok, status: res.status, data };
}

// Signs each distinct photo path once. storage-js createSignedUrls has no transform option, so the 256 px
// thumbnails are signed one by one, in parallel. A path that can't be signed gets null (the TV shows initials).
async function signPhotos(paths: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  await Promise.all(paths.map(async (p) => {
    try {
      const { data, error } = await admin.storage.from(BUCKET)
        .createSignedUrl(p, PHOTO_TTL, { transform: { width: 256, height: 256 } });
      out.set(p, error || !data?.signedUrl ? null : data.signedUrl);
    } catch {
      out.set(p, null);
    }
  }));
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "Cache-Control": "no-store" } });
  if (req.method !== "GET") return json(405, { error: "method not allowed" });

  try {
    const code = (req.headers.get("x-tv-code") ?? new URL(req.url).searchParams.get("code") ?? "").trim();
    if (!code || code.length > 200) return json(401, { error: "expired" });
    if (!SUPABASE_URL || !SERVICE_KEY) {
      console.error("tv-board: not configured");
      return json(500, { error: "unavailable" });
    }

    const r = await board(code);
    if (!r.ok) {
      console.error(`tv-board: hub_tv_board failed (${r.status})`);
      return json(500, { error: "unavailable" });
    }
    const b = r.data;
    if (!b || typeof b !== "object") return json(401, { error: "expired" });

    const people = [...(b.week?.people ?? []), ...(b.month?.people ?? [])];
    const paths = [...new Set(people.map((p) => p.photo_path).filter((p): p is string => typeof p === "string" && p !== ""))];
    const signed = paths.length ? await signPhotos(paths) : new Map<string, string | null>();
    for (const p of people) {
      const path = p.photo_path;
      delete p.photo_path;
      p.photo = typeof path === "string" && path ? signed.get(path) ?? null : null;
    }
    return json(200, b);
  } catch (e) {
    console.error("tv-board: " + (e instanceof Error ? e.name : "error"));
    return json(500, { error: "unavailable" });
  }
});
