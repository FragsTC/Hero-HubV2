// hub-passkey: sign in to Hero HQ with Face ID / Touch ID (passkeys, WebAuthn).
//
// POST { action, ... } from one of Hero HQ's sites. The site's host is the passkey's "relying party", so a passkey
// made on one Hero HQ address only works on that address.
//   register-options  (signed in)  -> { challengeId, options }        options for navigator.credentials.create()
//   register-verify   (signed in)  { challengeId, response, deviceName } -> { id, credentialId }
//   signin-options    (anyone)     { credentialIds? } -> { challengeId, options }   options for navigator.credentials.get()
//   signin-verify     (anyone)     { challengeId, response } -> { token_hash }
//     A one-time sign-in code for the passkey's owner, which Hero HQ trades for a session
//     (supabase.auth.verifyOtp({ token_hash, type: "magiclink" })). Nothing is emailed; it works once and expires.
//     Only active staff get one, the same rule as a password sign-in.
// Listing and removing passkeys happens in the app through hub_passkeys' own rules.
//
// SUPABASE_URL and SUPABASE_SECRET_KEYS are provided by Supabase.
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "npm:@simplewebauthn/server@13.1.1";
import { isoBase64URL } from "npm:@simplewebauthn/server@13.1.1/helpers";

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
  // Local tests only. A passkey is tied to its site, so one made here can never sign in on the real addresses.
  "http://localhost:8791",
];
const MAX_OPEN_CHALLENGES = 500;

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

  const rpID = new URL(origin).hostname;
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json(400, { error: "Send JSON." }); }
  const action = String(body.action ?? "");

  async function signedInUser() {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return null;
    const { data } = await admin.auth.getUser(jwt);
    return data?.user ?? null;
  }
  async function activeStaff(userId: string) {
    const { data } = await admin.from("hub_staff").select("active").eq("user_id", userId).maybeSingle();
    return !!data?.active;
  }
  async function newChallenge(kind: string, challenge: string, userId: string | null) {
    await admin.from("hub_passkey_challenges").delete().lt("expires_at", new Date().toISOString());
    const { count } = await admin.from("hub_passkey_challenges").select("id", { count: "exact", head: true });
    if ((count ?? 0) > MAX_OPEN_CHALLENGES) return null;
    const { data } = await admin.from("hub_passkey_challenges")
      .insert({ kind, challenge, rp_id: rpID, user_id: userId }).select("id").single();
    return data?.id ?? null;
  }
  // A challenge works once: it is deleted as it's read.
  async function takeChallenge(id: unknown, kind: string) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { data } = await admin.from("hub_passkey_challenges").delete().eq("id", id).eq("kind", kind)
      .eq("rp_id", rpID).gt("expires_at", new Date().toISOString()).select("challenge, user_id").maybeSingle();
    return data;
  }

  try {
    if (action === "register-options") {
      const user = await signedInUser();
      if (!user?.email) return json(401, { error: "Sign in to Hero HQ first." });
      if (!(await activeStaff(user.id))) return json(403, { error: "Your Hero HQ account isn't turned on." });
      const { data: mine } = await admin.from("hub_passkeys").select("credential_id, transports")
        .eq("user_id", user.id).eq("rp_id", rpID);
      const options = await generateRegistrationOptions({
        rpName: "Hero HQ",
        rpID,
        userName: user.email,
        userDisplayName: user.email,
        userID: new TextEncoder().encode(user.id),
        attestationType: "none",
        excludeCredentials: (mine ?? []).map((c) => ({ id: c.credential_id, transports: c.transports })),
        authenticatorSelection: { residentKey: "required", userVerification: "required", authenticatorAttachment: "platform" },
      });
      const challengeId = await newChallenge("register", options.challenge, user.id);
      if (!challengeId) return json(429, { error: "Too many tries right now. Wait a minute and try again." });
      return json(200, { challengeId, options });
    }

    if (action === "register-verify") {
      const user = await signedInUser();
      if (!user) return json(401, { error: "Sign in to Hero HQ first." });
      const ch = await takeChallenge(body.challengeId, "register");
      if (!ch || ch.user_id !== user.id) return json(400, { error: "That took too long. Try again." });
      // deno-lint-ignore no-explicit-any
      const response = body.response as any;
      const v = await verifyRegistrationResponse({
        response, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      });
      if (!v.verified || !v.registrationInfo) return json(400, { error: "Your phone didn't confirm it was you." });
      const cred = v.registrationInfo.credential;
      const deviceName = String(body.deviceName ?? "Device").replace(/[^\p{L}\p{N} '’.-]/gu, "").slice(0, 40) || "Device";
      const { data, error } = await admin.from("hub_passkeys").insert({
        user_id: user.id, credential_id: cred.id, public_key: isoBase64URL.fromBuffer(cred.publicKey),
        counter: cred.counter, transports: cred.transports ?? response?.response?.transports ?? [], rp_id: rpID, device_name: deviceName,
      }).select("id, credential_id").single();
      if (error) return json(409, { error: "This device already signs in with Face ID." });
      return json(200, { id: data.id, credentialId: data.credential_id });
    }

    if (action === "signin-options") {
      const ids = Array.isArray(body.credentialIds) ? body.credentialIds.filter((x) => typeof x === "string").slice(0, 5) as string[] : [];
      const options = await generateAuthenticationOptions({
        rpID, userVerification: "required", allowCredentials: ids.map((id) => ({ id })),
      });
      const challengeId = await newChallenge("signin", options.challenge, null);
      if (!challengeId) return json(429, { error: "Too many tries right now. Wait a minute and try again." });
      return json(200, { challengeId, options });
    }

    if (action === "signin-verify") {
      const ch = await takeChallenge(body.challengeId, "signin");
      if (!ch) return json(400, { error: "That took too long. Try again." });
      // deno-lint-ignore no-explicit-any
      const response = body.response as any;
      const { data: key } = await admin.from("hub_passkeys")
        .select("id, user_id, credential_id, public_key, counter, transports")
        .eq("credential_id", String(response?.id ?? "")).eq("rp_id", rpID).maybeSingle();
      if (!key) return json(404, { error: "This Face ID sign-in was removed. Sign in with your password, then turn Face ID on again.", removed: true });
      const v = await verifyAuthenticationResponse({
        response, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: key.credential_id, publicKey: isoBase64URL.toBuffer(key.public_key), counter: Number(key.counter), transports: key.transports },
      });
      if (!v.verified) return json(401, { error: "Your phone didn't confirm it was you." });
      await admin.from("hub_passkeys").update({ counter: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }).eq("id", key.id);
      if (!(await activeStaff(key.user_id))) {
        return json(403, { error: "An admin hasn't turned on your account yet. Ask them to switch it on in the Admin Panel." });
      }
      const { data: u } = await admin.auth.admin.getUserById(key.user_id);
      const email = u?.user?.email;
      if (!email) return json(404, { error: "Couldn't find your account." });
      const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const code = data?.properties?.hashed_token;
      if (error || !code) return json(500, { error: "Couldn't sign you in. Try your password." });
      return json(200, { token_hash: code });
    }

    return json(400, { error: "Unknown action." });
  } catch (e) {
    console.error("hub-passkey", action, e);
    return json(400, { error: "Your phone's answer couldn't be checked. Try again." });
  }
});
