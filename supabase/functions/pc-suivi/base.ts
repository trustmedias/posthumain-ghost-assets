// Posthumain — Le Plateau, suivi des conversions : briques reprises À L'IDENTIQUE de _shared/pc.ts (outils, Ghost, jeton membre,
// rédacteur en chef, testeurs, limite de rythme). Fonction à part pour rester petite : elle ne touche ni au direct ni à la régie.
// Toute correction de ces briques dans pc.ts se reporte ici.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

export const env = (k: string) => (Deno.env.get(k) || "").trim();
export const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
export const SITE = "https://posthumain.com";
export const ORIGINES = ["https://posthumain.com", "https://www.posthumain.com"];

export const json = (v: unknown, s = 200, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(v), { status: s, headers: { ...h, "Content-Type": "application/json", "Cache-Control": "no-store" } });
export function cors(origin: string): Record<string, string> {
  const h: Record<string, string> = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
  if (ORIGINES.includes(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
const enc = new TextEncoder();
export const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
export async function sha(s: string) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(s))); }

// ---------------------------------------------------------------------------- Ghost (Admin API, jeton membre)
function b64url(input: ArrayBuffer | string) {
  const bytes = typeof input === "string" ? enc.encode(input) : new Uint8Array(input);
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
async function ghostJwt() {
  const [id, sec] = env("GHOST_ADMIN_API_KEY").split(":");
  if (!id || !sec) throw new Error("ghost_not_configured");
  const iat = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "HS256", kid: id, typ: "JWT" }));
  const body = b64url(JSON.stringify({ iat, exp: iat + 300, aud: "/admin/" }));
  const k = await crypto.subtle.importKey("raw", new Uint8Array(sec.match(/.{2}/g)!.map((h) => parseInt(h, 16))), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${head}.${body}.${b64url(await crypto.subtle.sign("HMAC", k, enc.encode(`${head}.${body}`)))}`;
}
// deno-lint-ignore no-explicit-any
export async function ghost(path: string, init: RequestInit = {}): Promise<any> {
  const url = env("GHOST_ADMIN_API_URL").replace(/\/+$/g, "");
  if (!url) throw new Error("ghost_not_configured");
  const r = await fetch(`${url}/ghost/api/admin${path}`, { ...init, signal: AbortSignal.timeout(20000), headers: { Authorization: `Ghost ${await ghostJwt()}`, "Accept-Version": "v5.0", ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  const t = await r.text(); let d: unknown = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error(`ghost ${r.status}: ${String(t).slice(0, 200)}`);
  return d;
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
// deno-lint-ignore no-explicit-any
let jwks: { at: number; keys: any[] } | null = null;
// Jeton d'identité du membre Ghost (signé par Ghost, vérifié avec les clés publiques du site) → adresse e-mail, ou null
export async function emailDuJeton(token: string): Promise<string | null> {
  const parts = String(token || "").replace(/^Bearer\s+/i, "").trim().split(".");
  if (parts.length !== 3 || parts.join(".").length > 4096) return null;
  // deno-lint-ignore no-explicit-any
  let header: any, payload: any;
  try { header = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); payload = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch { return null; }
  const hashes: Record<string, string> = { RS256: "SHA-256", RS384: "SHA-384", RS512: "SHA-512" };
  if (!hashes[header.alg]) return null;
  try {
    if (!jwks || Date.now() - jwks.at > 3600e3) { const r = await fetch(SITE + "/members/.well-known/jwks.json", { signal: AbortSignal.timeout(8000) }); if (!r.ok) return null; jwks = { at: Date.now(), keys: (await r.json()).keys || [] }; }
    const jwk = jwks.keys.find((k) => !header.kid || k.kid === header.kid); if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: header.alg, ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: hashes[header.alg] }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), enc.encode(parts[0] + "." + parts[1]));
    if (!ok || !payload.exp || payload.exp * 1000 < Date.now()) return null;
    if (payload.iss && !/^https:\/\/(www\.)?(posthumain\.com|the-last-journal\.ghost\.io)\//.test(String(payload.iss))) return null;
    const e = String(payload.sub || "").trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 320 ? e : null;
  } catch { return null; }
}
export async function estChef(email: string | null): Promise<boolean> {
  if (!email) return false;
  try {
    const { data } = await db.from("wl_equipe").select("email,role,actif").eq("email", email.toLowerCase()).limit(1);
    if (data && data[0]) return data[0].role === "chef" && data[0].actif !== false;
    const { count } = await db.from("wl_equipe").select("email", { count: "exact", head: true });
    return !count && email.toLowerCase() === "jonathan.paiano@outlook.com"; // table vide : jamais enfermé dehors
  } catch { return email.toLowerCase() === "jonathan.paiano@outlook.com"; }
}
// comptes testeurs de l'émission (réglage « testeurs » de la configuration, Studio → Paramètres)
export async function estTesteur(email: string | null): Promise<boolean> {
  if (!email) return false;
  const { data } = await db.from("pc_reglages").select("valeur").eq("cle", "config").limit(1);
  const l = ((data?.[0]?.valeur?.testeurs || []) as unknown[]).map((x) => String(x).trim().toLowerCase());
  return l.includes(email.toLowerCase());
}
export async function limite(cle: string, action: string, max: number, minutes: number): Promise<boolean> {
  const depuis = new Date(Date.now() - minutes * 60_000).toISOString();
  const { count } = await db.from("pc_limites").select("cle", { count: "exact", head: true }).eq("cle", cle).eq("action", action).gte("at", depuis);
  if ((count || 0) >= max) return true;
  await db.from("pc_limites").insert({ cle, action });
  return false;
}
