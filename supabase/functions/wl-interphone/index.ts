// Writinglab — wl-interphone (11/12/2026, demande de Jonathan : « c'est hyper lent, ça charge à chaque message, tout saute, et on ne
// peut ni réagir ni répondre aux messages des autres »). La messagerie de l'Interphone, directement dans Supabase, sur le modèle de celle
// d'Unlinkit (citation, réactions et suppression sur la ligne du message).
//
// Avant : un message partait par le workflow n8n (une exécution du forfait), qui l'écrivait par wl-db en ATTENDANT les pushs Webpushr,
// puis la page relisait TOUT l'état du lab (Ghost compris) et reconstruisait le fil : plusieurs secondes et un fil qui sautait.
// Maintenant : la page écrit ici, reçoit aussitôt le message enregistré (les pushs partent en tâche de fond) et ne relit que les messages
// changés depuis sa dernière lecture (action « lire »). n8n (mode « ecrire ») ne reste qu'en secours si cette fonction ne répond pas.
//
// Actions (corps JSON, toujours avec { token } = jeton d'identité du membre Ghost, comme wl-etat) :
//   lire     { depuis? }                       messages créés ou modifiés après « depuis » (updated_at), 200 au plus
//   envoyer  { texte, article_id?, article_titre?, reponse_a?, fichier?: { nom, type, data(base64) }, categorie? }
//   reagir   { id, emoji }                     pose, change ou retire (même emoji, ou emoji vide) SA réaction
//   supprimer { id }                           ses propres messages seulement : texte et fichier effacés, la ligne garde supprime_le
// Accès : membre actif de wl_equipe (jeton Ghost vérifié avec les clés publiques du site). Secrets : SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY, TV_ADMIN_SECRET (pushs confiés à wl-db). Déploiement : index.ts, equipe.ts (copie de wl-db/equipe.ts),
// verify_jwt désactivé (la fonction vérifie elle-même le membre). Tests : deno test supabase/functions/wl-interphone/interphone_test.ts
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { equipe, type Membre } from "./equipe.ts";
import { EMOJIS, extrait, forme, nettoyerTexte } from "./interphone.ts";

const env = (k: string) => (Deno.env.get(k) || "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const SITE = "https://posthumain.com";
const ORIGINES = ["https://posthumain.com", "https://www.posthumain.com"];
const BUCKET = "writinglab";
const CATEGORIES = ["factures", "documents", "images", "contrats", "articles", "autres"];

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": ORIGINES.includes(o) ? o : ORIGINES[0], "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Vary": "Origin" };
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));

// ---------- qui appelle ? (copie du contrôle de wl-etat : mêmes refus) ----------
let jwksCache: { at: number; keys: any[] } | null = null;
async function membre(token: string): Promise<{ moi?: Membre; refus?: string }> {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return { refus: "non connecté" };
  let header: any, payload: any;
  try { header = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); payload = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch { return { refus: "jeton illisible" }; }
  const hashes: Record<string, string> = { RS256: "SHA-256", RS384: "SHA-384", RS512: "SHA-512" };
  if (!hashes[header.alg]) return { refus: "algorithme refusé" };
  if (!jwksCache || Date.now() - jwksCache.at > 3600e3) {
    const r = await fetch(SITE + "/members/.well-known/jwks.json", { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!r || !r.ok) return { refus: "clés du site injoignables" };
    jwksCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = jwksCache.keys.find((k: any) => !header.kid || k.kid === header.kid);
  if (!jwk) return { refus: "clé inconnue" };
  let ok = false;
  try {
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: header.alg, ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: hashes[header.alg] }, false, ["verify"]);
    ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch { return { refus: "vérification impossible" }; }
  if (!ok) return { refus: "signature fausse" };
  if (!payload.exp || payload.exp * 1000 < Date.now()) return { refus: "jeton expiré" };
  if (payload.iss && !/^https:\/\/(posthumain\.com|the-last-journal\.ghost\.io)\//.test(String(payload.iss))) return { refus: "émetteur inconnu" };
  const email = String(payload.sub || "").toLowerCase();
  const moi = (await equipe(db)).find((m) => m.email === email);
  if (!moi) return { refus: "accès réservé" };
  if (!moi.actif) return { refus: "accès désactivé : demandez au rédacteur en chef de réactiver votre compte" };
  return { moi };
}

// ---------- fichiers (même rangement que wl-db : writinglab/<catégorie>/<AAAA-MM>/…) ----------
function slug(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-90) || "fichier";
}
async function ranger(cat: string, f: any) {
  const bytes = Uint8Array.from(atob(String(f?.data || "")), (c) => c.charCodeAt(0));
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new Error("fichier vide ou trop lourd (10 Mo au plus)");
  const nom = String(f.nom || "fichier").slice(0, 200), type = String(f.type || "application/octet-stream").slice(0, 120);
  const path = `${cat}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID().slice(0, 8)}-${slug(nom)}`;
  const up = await db.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) throw up.error;
  return { fichier_path: path, fichier_nom: nom, fichier_type: type, fichier_taille: bytes.length, categorie: cat };
}
async function avecLiens(rows: any[]) {
  const paths = rows.map((r) => r.fichier_path).filter(Boolean);
  const m = new Map<string, string>();
  if (paths.length) { const { data } = await db.storage.from(BUCKET).createSignedUrls(paths, 3600); for (const d of data || []) if (d.path) m.set(d.path, d.signedUrl); }
  return rows.map((r) => forme(r, r.fichier_path ? m.get(r.fichier_path) || "" : ""));
}

// Pushs : confiés à wl-db (même liste d'abonnés, même expiration), en tâche de fond : l'envoi n'attend jamais Webpushr.
function pousser(auteur: Membre, texte: string, fichier: string) {
  const secret = env("TV_ADMIN_SECRET"); if (!secret) return;
  const p = equipe(db).then((l) => {
    const to = l.filter((m) => m.actif && m.id !== auteur.id).map((m) => m.id);
    if (!to.length) return;
    return fetch(env("SUPABASE_URL") + "/functions/v1/wl-db", { method: "POST", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/json", "x-tv-secret": secret },
      body: JSON.stringify({ action: "push", to, title: "📞 " + auteur.nom, message: texte || (fichier ? "📎 " + fichier : "nouveau message"), ancre: "interphone" }) }).then(() => {});
  }).catch(() => {});
  try { (globalThis as any).EdgeRuntime?.waitUntil(p); } catch (_) { /* sans waitUntil, le push part quand même tant que la fonction vit */ }
}

async function lire(depuis: string) {
  let q = db.from("wl_messages").select("*").order("updated_at", { ascending: true }).limit(200);
  if (depuis && !isNaN(Date.parse(depuis))) q = q.gt("updated_at", new Date(Date.parse(depuis)).toISOString());
  else q = q.gte("updated_at", new Date(Date.now() - 864e5).toISOString());
  const { data, error } = await q; if (error) throw new Error(error.message);
  const rows = data || [];
  return { ok: true, messages: await avecLiens(rows), curseur: rows.length ? rows[rows.length - 1].updated_at : (depuis || null) };
}

async function envoyer(moi: Membre, b: any) {
  const texte = nettoyerTexte(b.texte);
  const f = b.fichier && typeof b.fichier === "object" && b.fichier.data ? b.fichier : null;
  if (!texte && !f) throw new Error("message vide");
  const row: Record<string, unknown> = { auteur: moi.id, nom: moi.nom, texte, article_id: String(b.article_id || "").slice(0, 60) || null, article_titre: String(b.article_titre || "").slice(0, 300) || null };
  // Réponse à un message : seul l'identifiant vient de la page ; l'auteur et l'extrait sont recopiés ici depuis le message cité.
  // Message cité introuvable ou retiré : le message part sans citation, il n'est jamais refusé pour cela.
  const cite = Number(b.reponse_a) || 0;
  if (cite > 0) {
    const { data: c } = await db.from("wl_messages").select("id,nom,texte,fichier_nom,supprime_le").eq("id", cite).limit(1);
    if (c && c[0] && !c[0].supprime_le) Object.assign(row, { reply_to_id: c[0].id, reply_nom: String(c[0].nom || "").slice(0, 80), reply_extrait: extrait(c[0].texte, c[0].fichier_nom) });
  }
  if (f) Object.assign(row, await ranger(CATEGORIES.includes(String(b.categorie)) ? String(b.categorie) : "autres", f));
  const { data, error } = await db.from("wl_messages").insert(row).select(); if (error) throw new Error(error.message);
  pousser(moi, texte, String(row.fichier_nom || ""));
  return { ok: true, message: (await avecLiens(data || []))[0] };
}

async function reagir(moi: Membre, b: any) {
  const id = Number(b.id) || 0, emoji = String(b.emoji || "");
  if (!id) throw new Error("message manquant");
  if (emoji && !EMOJIS.includes(emoji)) throw new Error("réaction inconnue");
  const { data, error } = await db.rpc("wl_message_reagir", { p_id: id, p_membre: moi.id, p_emoji: emoji || null });
  if (error) throw new Error(/introuvable/.test(error.message) ? "ce message n’existe plus" : error.message);
  return { ok: true, id, reactions: data || {} };
}

async function supprimer(moi: Membre, b: any) {
  const id = Number(b.id) || 0;
  const { data: c } = await db.from("wl_messages").select("id,auteur,fichier_path,supprime_le").eq("id", id).limit(1);
  if (!c || !c[0]) throw new Error("ce message n’existe plus");
  if (c[0].auteur !== moi.id) throw new Error("vous ne pouvez retirer que vos propres messages");
  if (c[0].supprime_le) return { ok: true, id };
  if (c[0].fichier_path) await db.storage.from(BUCKET).remove([c[0].fichier_path]).catch(() => {});
  const { error } = await db.from("wl_messages").update({ texte: "", fichier_path: null, fichier_nom: null, fichier_type: null, fichier_taille: null, reactions: {}, reply_extrait: null, supprime_le: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  // Un contenu retiré ne survit pas dans une citation.
  await db.from("wl_messages").update({ reply_extrait: null, reply_nom: null }).eq("reply_to_id", id);
  return { ok: true, id };
}

Deno.serve(async (req) => {
  const h = { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" };
  const out = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: h });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return out({ ok: false, why: "méthode" }, 405);
  let b: any; try { b = await req.json(); } catch { return out({ ok: false, why: "requête illisible" }, 400); }
  const qui = await membre(String(b?.token || "")).catch(() => ({ refus: "contrôle impossible" } as any));
  if (!qui.moi) return out({ ok: false, refus: true, why: qui.refus || "accès réservé" }, 403);
  try {
    if (b.action === "lire") return out(await lire(String(b.depuis || "")));
    if (b.action === "envoyer") return out(await envoyer(qui.moi, b));
    if (b.action === "reagir") return out(await reagir(qui.moi, b));
    if (b.action === "supprimer") return out(await supprimer(qui.moi, b));
    return out({ ok: false, why: "action inconnue" }, 400);
  } catch (e) {
    return out({ ok: false, why: String((e as Error)?.message || e).slice(0, 200) }, 400);
  }
});
