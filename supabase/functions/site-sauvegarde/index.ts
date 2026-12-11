// site-sauvegarde (11/12/2026) : sauvegarde du Code injection du site dans la table « site_sauvegardes », AVANT toute modification.
// La règle existait (CLAUDE.md) mais pas l'outil : le pied de page fait 46 Ko et ne pouvait être recopié qu'à la main. Ici, Supabase
// lit lui-même le réglage dans Ghost (clé de personnel) et le range tel quel, avec son empreinte SHA-256, que l'appelant compare à
// celle de ce que Ghost lui renvoie avant d'écrire quoi que ce soit.
// Corps JSON : { token, cle: "codeinjection_foot" | "codeinjection_head", motif }. Rédacteur en chef seulement (jeton du membre Ghost
// + table wl_equipe). Lecture seule côté Ghost : cette fonction n'écrit jamais dans Ghost.
// Déploiement : index.ts, equipe.ts (copie identique à celle des autres fonctions), verify_jwt désactivé.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { type Membre, parEmail } from "./equipe.ts";

const env = (k: string) => (Deno.env.get(k) || "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const SITE = "https://posthumain.com";
const ORIGINES = ["https://posthumain.com", "https://www.posthumain.com", "https://the-last-journal.ghost.io"];
const CLES = ["codeinjection_foot", "codeinjection_head"];
const ghostUrl = () => (env("GHOST_ADMIN_API_URL") || "https://the-last-journal.ghost.io").replace(/\/+$/g, "");

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": ORIGINES.includes(o) ? o : ORIGINES[0], "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Vary": "Origin" };
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const b64uEnc = (b: Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
// deno-lint-ignore no-explicit-any
let jwksCache: { at: number; keys: any[] } | null = null;
async function membre(token: string): Promise<Membre | null> {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  // deno-lint-ignore no-explicit-any
  let header: any, payload: any;
  try { header = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); payload = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch { return null; }
  const hashes: Record<string, string> = { RS256: "SHA-256", RS384: "SHA-384", RS512: "SHA-512" };
  if (!hashes[header.alg]) return null;
  if (!jwksCache || Date.now() - jwksCache.at > 3600e3) { const r = await fetch(SITE + "/members/.well-known/jwks.json"); if (!r.ok) return null; jwksCache = { at: Date.now(), keys: (await r.json()).keys || [] }; }
  // deno-lint-ignore no-explicit-any
  const jwk = jwksCache.keys.find((k: any) => !header.kid || k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: header.alg, ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: hashes[header.alg] }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok || !payload.exp || payload.exp * 1000 < Date.now()) return null;
  if (payload.iss && !/^https:\/\/(posthumain\.com|the-last-journal\.ghost\.io)\//.test(String(payload.iss))) return null;
  return await parEmail(db, String(payload.sub || ""));
}

// ---------- Ghost Admin, en lecture (les réglages demandent la clé de personnel : la clé d'intégration reçoit 403) ----------
async function ghostToken() {
  const [id, secret] = (env("GHOST_STAFF_API_KEY") || env("GHOST_ADMIN_API_KEY")).split(":");
  if (!id || !secret) throw new Error("clé Ghost absente des secrets Supabase");
  const now = Math.floor(Date.now() / 1000);
  const head = b64uEnc(JSON.stringify({ alg: "HS256", typ: "JWT", kid: id })), body = b64uEnc(JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" }));
  const k = await crypto.subtle.importKey("raw", Uint8Array.from(secret.match(/.{2}/g)!.map((h) => parseInt(h, 16))), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return head + "." + body + "." + b64uEnc(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(head + "." + body))));
}
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  const h = { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  const out = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: h });
  if (req.method !== "POST") return out({ ok: false, why: "method" }, 405);
  // deno-lint-ignore no-explicit-any
  let b: any; try { b = await req.json(); } catch { return out({ ok: false, why: "bad_json" }, 400); }
  const qui = await membre(String(b.token || "")).catch(() => null);
  if (!qui) return out({ ok: false, why: "accès réservé à l’équipe" }, 401);
  if (!qui.chef) return out({ ok: false, why: "réservé au rédacteur en chef" }, 403);
  const cle = String(b.cle || "codeinjection_foot");
  if (!CLES.includes(cle)) return out({ ok: false, why: "clé inconnue" }, 400);
  try {
    const r = await fetch(ghostUrl() + "/ghost/api/admin/settings/", { signal: AbortSignal.timeout(20000), headers: { Authorization: "Ghost " + (await ghostToken()), "Accept-Version": "v5.0" } });
    if (!r.ok) return out({ ok: false, why: "Ghost refuse la lecture des réglages (" + r.status + ")" }, 502);
    // deno-lint-ignore no-explicit-any
    const s = ((await r.json()).settings || []).find((x: any) => x.key === cle);
    const contenu = String((s && s.value) || "");
    if (!contenu) return out({ ok: false, why: "réglage vide ou introuvable" }, 502);
    const octets = new TextEncoder().encode(contenu), sha256 = hex(await crypto.subtle.digest("SHA-256", octets));
    const { error } = await db.from("site_sauvegardes").insert({ cle, sha256, octets: octets.length, motif: String(b.motif || "").slice(0, 300) || null, contenu });
    if (error) return out({ ok: false, why: "enregistrement impossible" }, 500);
    return out({ ok: true, cle, sha256, octets: octets.length, caracteres: contenu.length });
  } catch (e) {
    return out({ ok: false, why: String((e as Error)?.message || e).slice(0, 200) }, 500);
  }
});
