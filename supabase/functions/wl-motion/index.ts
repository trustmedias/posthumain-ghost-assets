// Writinglab — wl-motion (11/12/2026) : le bouton « ✨ Transformer en article animé » des articles du lab.
// Demande de Jonathan : un bouton, sous n'importe quel article, réservé pour l'instant au rédacteur en chef, qui transforme un article
// normal en article animé au défilement (tag #motion, moteur motion/motion.js) ; et, dans le mail d'un article animé, un encart vert
// tout en haut qui conseille de l'ouvrir dans le navigateur.
//
// Rien ne passe par l'Usine ni par n8n : l'encart du mail est une carte « e-mail seulement » rangée dans l'article lui-même. Ghost
// l'envoie avec l'article au moment de la publication ; un article sans tag #motion n'en a pas.
//
// Corps JSON : { token, action, post_id? }. Rédacteur en chef vérifié ici (jeton du membre Ghost + table wl_equipe).
//  - liste : état des articles animés (table wl_motion).
//  - transformer { post_id } : répond tout de suite, puis en tâche de fond : l'IA lit l'article et propose où poser les effets
//    (effets de base et bibliothèque de scènes du moteur : figures, fonds, effets dans les mots), le plan est contrôlé (motion.ts :
//    aucun chiffre, mot ni date absent du texte, jamais un chiffre payant dans la partie gratuite), l'article
//    est relu dans Ghost juste avant l'écriture, puis seul le Lexical est envoyé (blocs existants intacts) avec le tag #motion.
//    Brouillon, article programmé ou publié. Un article publié change donc tout de suite sur le site.
//    Article à paywall : une carte verrouillée est posée avant le paywall (un chiffre de la partie payante annoncé SANS sa valeur).
//  - augmenter { post_id } (11/12/2026) : deuxième temps, à la demande. Garde les effets déjà posés (relus dans l'article) et fait
//    travailler l'IA davantage pour atteindre une mise en scène riche (référence : environ un effet pour 95 mots, cibleRiche).
//    Le premier jet reste léger exprès : il coûte peu et suffit à certains articles.
//  - retirer { post_id } : « Tout enlever ». Enlève tout ce que le Motion a posé (cartes reconnues une à une), le tag, et les
//    fichiers de l'article dans le bucket « motion » : l'article redevient un article normal.
//  - essai { post_id, deja? } (12/12/2026) : ce que le bouton proposerait, SANS rien écrire (ni Ghost ni wl_motion). Réponse directe,
//    le temps que l'IA réponde. deja : les effets d'un premier essai, pour voir ce qu'« Augmenter » ajouterait.
//  - Scènes sur mesure (12/12/2026, scenes.ts) : l'IA DESSINE 4 à 6 scènes propres à l'article (SVG + feuille de style, jamais de
//    programme). sm_proposer { post_id } : en tâche de fond, dessin puis test de sécurité et de fidélité ; rien n'est écrit dans Ghost,
//    la proposition attend dans wl_motion_essais. sm_lire { post_id } : la proposition, pour l'aperçu et le test de conformité que le
//    Writinglab fait tourner sur la vraie page, dans le navigateur du rédacteur en chef. sm_appliquer { post_id, essai_id, rapport } :
//    seulement si ce test a réussi ; les scènes sont recontrôlées, l'article d'avant doit se retrouver identique bloc pour bloc, puis
//    Ghost est relu : s'il n'a pas enregistré ou rendu exactement ce qui a été posé, l'article est remis comme avant.
//    sm_ecarter { post_id, essai_id } : abandonne la proposition.
// Une mise en scène faite à la main (configuration avec pack=, comme l'édito du 11/12/2026) n'est jamais remplacée ni retirée d'ici.
// Déploiement : index.ts, motion.ts, scenes.ts, equipe.ts (copie identique à celle des autres fonctions), verify_jwt désactivé.
// Tests hors ligne : deno test supabase/functions/wl-motion/motion_test.ts supabase/functions/wl-motion/scenes_test.ts
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { type Membre, parEmail } from "./equipe.ts";
import { annoter, appliquer, cibleRiche, type Effet, estMotion, existants, lire, message, MOTEUR_COMMIT, normaliserPlan, OUTIL, paragraphes, PLAFONDS_RICHES, retirer, systeme, TAG, TAG_SLUG, verrou } from "./motion.ts";
import { conformeLexical, conformeRendu, dossierDe, effetsDe, fichierScenes, normaliserScenes, OUTIL_SCENES, scenesConfig, systemeScenes } from "./scenes.ts";

const env = (k: string) => (Deno.env.get(k) || "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const SITE = "https://posthumain.com";
const ORIGINES = ["https://posthumain.com", "https://www.posthumain.com"];
const MODELE = "claude-opus-5-5";
const TARIF = { in: 4, out: 20 }; // USD par million (Opus 5.5)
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

// ---------- Ghost Admin ----------
async function ghostToken() {
  const [id, secret] = env("GHOST_ADMIN_API_KEY").split(":");
  if (!id || !secret) throw new Error("clé Admin Ghost absente des secrets Supabase (GHOST_ADMIN_API_KEY)");
  const now = Math.floor(Date.now() / 1000);
  const head = b64uEnc(JSON.stringify({ alg: "HS256", typ: "JWT", kid: id })), body = b64uEnc(JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" }));
  const k = await crypto.subtle.importKey("raw", Uint8Array.from(secret.match(/.{2}/g)!.map((h) => parseInt(h, 16))), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return head + "." + body + "." + b64uEnc(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(head + "." + body))));
}
// deno-lint-ignore no-explicit-any
async function ghost(path: string, method = "GET", body?: unknown): Promise<any> {
  const r = await fetch(ghostUrl() + "/ghost/api/admin/" + path, { method, signal: AbortSignal.timeout(20000), headers: { Authorization: "Ghost " + (await ghostToken()), "Accept-Version": "v5.0", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error("Ghost " + r.status + " " + String(j?.errors?.[0]?.message || j?.errors?.[0]?.context || "").slice(0, 200)), { statut: r.status });
  return j;
}
// deno-lint-ignore no-explicit-any
async function lirePost(id: string): Promise<any> {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Error("identifiant d’article invalide");
  const p = (await ghost(`posts/${id}/?formats=lexical&include=tags&fields=id,uuid,slug,title,status,visibility,updated_at,feature_image,email_only,lexical`)).posts?.[0];
  if (!p) throw new Error("article introuvable dans Ghost");
  if (!p.lexical) throw new Error("cet article n’a pas de contenu Lexical");
  return p;
}
// deno-lint-ignore no-explicit-any
const surMesure = (lex: any) => lex.root.children.some((n: any) => estMotion(n) && /motion-config[^\]]*\bpack=/.test(String(n.html || "")));
// deno-lint-ignore no-explicit-any
const sansTag = (tags: any[]) => (tags || []).filter((t) => t.slug !== TAG_SLUG).map((t) => ({ id: t.id }));
// deno-lint-ignore no-explicit-any
async function avecTag(tags: any[]) {
  if ((tags || []).some((t) => t.slug === TAG_SLUG)) return (tags || []).map((t) => ({ id: t.id }));
  let existant = ""; try { existant = String((await ghost(`tags/slug/${TAG_SLUG}/?fields=id`)).tags?.[0]?.id || ""); } catch (_) { existant = ""; }
  return [...(tags || []).map((t) => ({ id: t.id })), existant ? { id: existant } : { name: TAG }];
}

// ---------- IA ----------
// deno-lint-ignore no-explicit-any
async function proposer(titre: string, fil: string, aImage: boolean, riche?: { cible: number; deja: number }): Promise<{ effets: any[]; verrou: unknown; usage: any; modele: string }> {
  if (!env("ANTHROPIC_API_KEY")) throw new Error("clé Anthropic absente");
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(125000),
    headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELE, max_tokens: riche ? 16000 : 10000, thinking: { type: "adaptive" }, output_config: { effort: "medium" }, system: systeme(riche), tools: [OUTIL], tool_choice: { type: "auto" },
      messages: [{ role: "user", content: message(titre, fil, aImage) }] }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("Claude " + r.status + " " + String(j?.error?.message || "").slice(0, 160));
  // deno-lint-ignore no-explicit-any
  const outil = (j.content || []).find((c: any) => c.type === "tool_use" && c.name === OUTIL.name);
  if (!outil || !Array.isArray(outil.input?.effets)) throw new Error("l’IA n’a pas rendu de mise en scène");
  return { effets: outil.input.effets, verrou: outil.input.verrou, usage: j.usage || null, modele: String(j.model || MODELE) };
}
// deno-lint-ignore no-explicit-any
const maj = (post_id: string, v: Record<string, any>) => db.from("wl_motion").update({ ...v, updated_at: new Date().toISOString() }).eq("post_id", post_id);

// La transformation, en tâche de fond. Toute erreur est écrite dans wl_motion : l'article n'est modifié qu'à la toute dernière étape.
// riche = « Augmenter » : les effets déjà posés sont gardés, l'IA en ajoute. Un échec laisse alors l'article et son état tels quels.
async function travail(post_id: string, qui: string, riche: boolean) {
  try {
    const post = await lirePost(post_id);
    const lex = lire(post.lexical);
    if (surMesure(lex)) throw new Error("cet article a une mise en scène faite à la main : le bouton ne la remplace pas");
    const brutAvant = riche ? lire(post.lexical) : null;
    retirer(lex);
    const { paras, fil } = paragraphes(lex);
    if (paras.length < 5) throw new Error("article trop court pour une mise en scène (5 paragraphes au moins)");
    const deja: Effet[] = brutAvant ? existants(brutAvant, paras) : [];
    if (riche && !deja.length) throw new Error("aucun effet à augmenter : générez d’abord l’aperçu");
    const cible = cibleRiche(paras);
    if (riche && deja.length >= cible) throw new Error("cet article a déjà une mise en scène riche (" + deja.length + " effets)");
    const ia = await proposer(String(post.title || ""), riche ? annoter(fil, deja) : fil, !!post.feature_image, riche ? { cible, deja: deja.length } : undefined);
    let cout = 0;
    if (ia.usage) {
      const tin = Number(ia.usage.input_tokens || 0), tout = Number(ia.usage.output_tokens || 0);
      cout = Math.round(((tin * TARIF.in + tout * TARIF.out) / 1e6) * 0.92 * 1e5) / 1e5;
      try { await db.from("wl_couts").insert({ membre: qui, usage: "motion", modele: ia.modele, tokens_in: tin, tokens_out: tout, cout_eur: cout }); } catch (_) { /* comptage facultatif */ }
    }
    const plan = normaliserPlan(ia.effets, paras, { image: String(post.feature_image || ""), riche, deja });
    const effets: Effet[] = [...deja, ...plan.effets], refus = plan.refus;
    if (riche ? !plan.effets.length : effets.length < 2) throw new Error(riche ? "l’IA n’a rien trouvé à ajouter" : "pas assez de passages à mettre en scène dans cet article");
    // carte verrouillée avant le paywall : jamais la valeur, seulement ce que mesure un chiffre de la partie payante (motion.ts, verrou)
    const cadenas = verrou(effets, paras, ia.verrou);
    if (cadenas) effets.push(cadenas);
    // l'article est relu juste avant l'écriture : chaque effet retrouve son paragraphe par son texte
    const frais = await lirePost(post_id), lex2 = lire(frais.lexical);
    if (surMesure(lex2)) throw new Error("cet article a une mise en scène faite à la main : le bouton ne la remplace pas");
    const sans = lire(frais.lexical); retirer(sans);
    // « Augmenter » garde les scènes sur mesure déjà posées : leur fichier de dessins reste déclaré dans la configuration
    const r = appliquer(lex2, effets, { uuid: String(frais.uuid), visibilite: String(frais.visibility) }, riche ? scenesConfig(lire(frais.lexical)) : null);
    if (r.poses < 2) throw new Error("l’article a changé pendant la mise en scène : relancez");
    await ghost(`posts/${post_id}/`, "PUT", { posts: [{ lexical: JSON.stringify(lex2), tags: await avecTag(frais.tags), updated_at: frais.updated_at }] });
    const { data: avant } = await db.from("wl_motion").select("cout_eur").eq("post_id", post_id).limit(1);
    await maj(post_id, { statut: "actif", niveau: riche ? "riche" : "leger", nb: r.poses, nb_gratuit: r.gratuits, erreur: null, cout_eur: (riche ? Number(avant?.[0]?.cout_eur || 0) : 0) + cout, moteur: MOTEUR_COMMIT, lexical_avant: JSON.stringify(sans),
      plan: { effets: effets.map((e) => ({ p: e.p, fx: e.fx, zone: e.zone, balise: e.balise })), refus, perdus: r.perdus, ajoutes: riche ? plan.effets.length : undefined } });
  } catch (e) {
    const why = String((e as Error)?.message || e).slice(0, 300);
    await maj(post_id, riche ? { statut: "actif", niveau: "leger", erreur: "Augmenter : " + why } : { statut: "erreur", erreur: why });
  }
}
// ---------- Scènes sur mesure ----------
// deno-lint-ignore no-explicit-any
async function dessiner(titre: string, fil: string, demande: string): Promise<{ scenes: any[]; usage: any; modele: string }> {
  if (!env("ANTHROPIC_API_KEY")) throw new Error("clé Anthropic absente");
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(125000),
    headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELE, max_tokens: 12000, thinking: { type: "adaptive" }, output_config: { effort: "medium" }, system: systemeScenes(), tools: [OUTIL_SCENES], tool_choice: { type: "auto" },
      messages: [{ role: "user", content: "Titre : " + titre + "\n\nDEMANDE : " + demande + "\n\nArticle (une scène se pose sous un paragraphe numéroté entre crochets ; les blocs « non modifiable » sont là pour leurs données) :\n\n" + fil }] }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("Claude " + r.status + " " + String(j?.error?.message || "").slice(0, 160));
  // deno-lint-ignore no-explicit-any
  const outil = (j.content || []).find((c: any) => c.type === "tool_use" && c.name === OUTIL_SCENES.name);
  if (!outil || !Array.isArray(outil.input?.scenes)) throw new Error(j.stop_reason === "max_tokens" ? "les dessins étaient trop longs : relancez" : "l’IA n’a pas rendu de scènes");
  return { scenes: outil.input.scenes, usage: j.usage || null, modele: String(j.model || MODELE) };
}
// deno-lint-ignore no-explicit-any
const majEssai = (id: string, v: Record<string, any>) => db.from("wl_motion_essais").update({ ...v, updated_at: new Date().toISOString() }).eq("id", id);
// Le dessin des scènes, en tâche de fond. Rien n'est écrit dans Ghost : la proposition contrôlée attend dans wl_motion_essais.
async function travailScenes(essai: string, post_id: string, qui: string) {
  try {
    const post = await lirePost(post_id), brut = lire(post.lexical);
    if (surMesure(brut)) throw new Error("cet article a une mise en scène faite à la main : le bouton ne la remplace pas");
    const lex = lire(post.lexical); retirer(lex);
    const { paras, fil } = paragraphes(lex);
    if (paras.length < 5) throw new Error("article trop court pour des scènes sur mesure (5 paragraphes au moins)");
    // une nouvelle proposition remplace les scènes sur mesure déjà posées ; les autres effets restent et sont signalés à l'IA
    const deja = existants(brut, paras).filter((e) => e.fx !== "scene");
    // Un article long est dessiné par DEUX appels en parallèle, une moitié chacun (2 à 3 scènes) : un seul appel pour six dessins
    // prendrait plus de temps que la fonction n'en a. Chaque appel reçoit l'article entier, pour le contexte. Un appel qui échoue
    // n'empêche pas l'autre : ses scènes manquent seulement à la proposition.
    const filA = annoter(fil, deja), titre = String(post.title || ""), n = paras.length, mi = Math.floor(n / 2);
    const demandes = n < 14 ? ["dessine 3 à 4 scènes pour cet article, dont un fond au plus."]
      : [[2, mi], [mi + 1, n - 1]].map(([a, b]) => `dessine 2 à 3 scènes, dont un fond au plus, pour la partie de l'article qui va du paragraphe [${a}] au paragraphe [${b}]. Ne pose rien ailleurs : une autre demande couvre le reste de l'article, qui t'est donné ici pour le contexte.`);
    const rendus = await Promise.allSettled(demandes.map((d) => dessiner(titre, filA, d)));
    // deno-lint-ignore no-explicit-any
    const brutes: any[] = [], echecs: string[] = [];
    let cout = 0;
    for (const x of rendus) {
      if (x.status !== "fulfilled") { echecs.push(String((x.reason as Error)?.message || x.reason).slice(0, 160)); continue; }
      brutes.push(...x.value.scenes);
      if (x.value.usage) {
        const tin = Number(x.value.usage.input_tokens || 0), tout = Number(x.value.usage.output_tokens || 0), c = Math.round(((tin * TARIF.in + tout * TARIF.out) / 1e6) * 0.92 * 1e5) / 1e5;
        cout += c;
        try { await db.from("wl_couts").insert({ membre: qui, usage: "motion", modele: x.value.modele, tokens_in: tin, tokens_out: tout, cout_eur: c }); } catch (_) { /* comptage facultatif */ }
      }
    }
    if (!brutes.length) throw new Error(echecs[0] || "l’IA n’a pas rendu de scènes");
    const r = normaliserScenes(brutes, paras, { deja });
    if (!r.scenes.length) { await majEssai(essai, { cout_eur: cout }); throw new Error("aucune scène n’a passé le test de sécurité" + (r.refus[0] ? " (" + r.refus[0] + ")" : "")); }
    await majEssai(essai, { statut: "pret", nb: r.scenes.length, scenes: r.scenes, refus: [...r.refus, ...echecs.map((e) => "une moitié de l’article n’a pas pu être dessinée (" + e + ")")], proposees: brutes.length, cout_eur: cout, erreur: null });
  } catch (e) {
    await majEssai(essai, { statut: "erreur", erreur: String((e as Error)?.message || e).slice(0, 300) });
  }
}
// deno-lint-ignore no-explicit-any
const enFond = (p: Promise<unknown>) => { try { (globalThis as any).EdgeRuntime.waitUntil(p.catch(() => null)); } catch (_) { p.catch(() => null); } };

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
  try {
    if (b.action === "liste") {
      const { data, error } = await db.from("wl_motion").select("post_id,statut,niveau,nb,nb_gratuit,erreur,uuid,sur_mesure,updated_at").neq("statut", "retire").limit(500);
      if (error) return out({ ok: false, why: "lecture impossible" }, 500);
      const articles: Record<string, unknown> = {};
      for (const x of data || []) {
        const bloque = x.statut === "en_cours" && Date.now() - Date.parse(String(x.updated_at)) > 6 * 60000;
        articles[x.post_id] = { statut: bloque ? (x.niveau === "attente_riche" ? "actif" : "erreur") : x.statut, niveau: x.niveau === "riche" ? "riche" : "leger", nb: x.nb || 0, gratuits: x.nb_gratuit || 0, erreur: bloque ? "la mise en scène n’a pas abouti : relancez" : x.erreur || "", sur_mesure: !!x.sur_mesure,
          apercu: x.uuid ? SITE + "/p/" + x.uuid + "/" : "" };
      }
      // scènes sur mesure : la dernière proposition en cours, prête ou en échec de chaque article
      const { data: es } = await db.from("wl_motion_essais").select("id,post_id,statut,nb,erreur,updated_at").in("statut", ["en_cours", "pret", "erreur"]).order("created_at", { ascending: false }).limit(300);
      const vus = new Set<string>();
      for (const e of es || []) {
        if (vus.has(e.post_id)) continue; vus.add(e.post_id);
        // deno-lint-ignore no-explicit-any
        const a = articles[e.post_id] as any; if (!a) continue;
        const bloque = e.statut === "en_cours" && Date.now() - Date.parse(String(e.updated_at)) > 6 * 60000;
        a.sm = { id: e.id, statut: bloque ? "erreur" : e.statut, nb: e.nb || 0, erreur: bloque ? "le dessin des scènes n’a pas abouti : relancez" : e.erreur || "" };
      }
      return out({ ok: true, articles });
    }
    const post_id = String(b.post_id || "");
    if (b.action === "essai") {
      // Essai sans écriture (12/12/2026) : ce que le bouton proposerait pour cet article, sans toucher à Ghost ni à wl_motion. Sert à
      // juger la mise en scène sur un article réel, y compris un article animé à la main (ses balises sont ignorées, rien n'est écrit).
      // deja (facultatif) : les effets rendus par un premier essai, pour voir ce qu'« Augmenter » y ajouterait.
      const post = await lirePost(post_id), lex = lire(post.lexical);
      retirer(lex);
      const { paras, fil } = paragraphes(lex);
      if (paras.length < 5) return out({ ok: false, why: "article trop court pour une mise en scène (5 paragraphes au moins)" });
      // deno-lint-ignore no-explicit-any
      const deja: Effet[] = (Array.isArray(b.deja) ? b.deja : []).filter((e: any) => e && Number.isInteger(e.p) && paras[e.p] && String(e.fx || "") in PLAFONDS_RICHES && typeof e.balise === "string" && e.balise.length < 900)
        // deno-lint-ignore no-explicit-any
        .slice(0, 80).map((e: any) => ({ p: e.p, texte: paras[e.p].texte, zone: paras[e.p].zone, fx: String(e.fx), balise: String(e.balise) }));
      const riche = deja.length > 0, cible = cibleRiche(paras);
      const ia = await proposer(String(post.title || ""), riche ? annoter(fil, deja) : fil, !!post.feature_image, riche ? { cible, deja: deja.length } : undefined);
      let cout = 0;
      if (ia.usage) {
        const tin = Number(ia.usage.input_tokens || 0), tout = Number(ia.usage.output_tokens || 0);
        cout = Math.round(((tin * TARIF.in + tout * TARIF.out) / 1e6) * 0.92 * 1e5) / 1e5;
        try { await db.from("wl_couts").insert({ membre: qui.id, usage: "motion", modele: ia.modele, tokens_in: tin, tokens_out: tout, cout_eur: cout }); } catch (_) { /* comptage facultatif */ }
      }
      const plan = normaliserPlan(ia.effets, paras, { image: String(post.feature_image || ""), riche, deja });
      const cadenas = verrou([...deja, ...plan.effets], paras, ia.verrou);
      return out({ ok: true, essai: true, niveau: riche ? "riche" : "leger", paragraphes: paras.length, cible, cout_eur: cout, proposes: ia.effets.length,
        effets: plan.effets.map((e) => ({ p: e.p, fx: e.fx, zone: e.zone, balise: e.balise, debut: e.texte.slice(0, 48) })), refus: plan.refus,
        verrou: cadenas ? { p: cadenas.p, balise: cadenas.balise } : null });
    }
    if (b.action === "transformer") {
      const post = await lirePost(post_id);
      if (post.email_only || !["draft", "scheduled", "published"].includes(String(post.status))) return out({ ok: false, why: "cet article ne peut pas être animé (mail seul ou déjà envoyé)" });
      if (surMesure(lire(post.lexical))) return out({ ok: false, why: "cet article a une mise en scène faite à la main : le bouton ne la remplace pas" });
      const { data: d0 } = await db.from("wl_motion").select("statut,updated_at").eq("post_id", post_id).limit(1);
      if (d0 && d0[0] && d0[0].statut === "en_cours" && Date.now() - Date.parse(String(d0[0].updated_at)) < 6 * 60000) return out({ ok: true, deja: true, statut: "en_cours" });
      const { error } = await db.from("wl_motion").upsert({ post_id, statut: "en_cours", niveau: "leger", titre: String(post.title || "").slice(0, 300), uuid: String(post.uuid), erreur: null, par: qui.id, sur_mesure: false, updated_at: new Date().toISOString() }, { onConflict: "post_id" });
      if (error) return out({ ok: false, why: "enregistrement impossible" }, 500);
      enFond(travail(post_id, qui.id, false));
      return out({ ok: true, statut: "en_cours" });
    }
    if (b.action === "augmenter") {
      const post = await lirePost(post_id);
      if (surMesure(lire(post.lexical))) return out({ ok: false, why: "cet article a une mise en scène faite à la main : le bouton ne la remplace pas" });
      const { data: d0 } = await db.from("wl_motion").select("statut,niveau,updated_at").eq("post_id", post_id).limit(1);
      const x = d0 && d0[0];
      if (!x || !["actif", "en_cours"].includes(String(x.statut))) return out({ ok: false, why: "générez d’abord l’aperçu Motion de cet article" });
      if (x.statut === "en_cours" && Date.now() - Date.parse(String(x.updated_at)) < 6 * 60000) return out({ ok: true, deja: true, statut: "en_cours" });
      // niveau « attente_riche » pendant le travail : s'il n'aboutit pas, l'article reste animé comme avant (voir liste)
      const { error } = await db.from("wl_motion").update({ statut: "en_cours", niveau: "attente_riche", erreur: null, updated_at: new Date().toISOString() }).eq("post_id", post_id);
      if (error) return out({ ok: false, why: "enregistrement impossible" }, 500);
      enFond(travail(post_id, qui.id, true));
      return out({ ok: true, statut: "en_cours" });
    }
    if (b.action === "sm_proposer") {
      const post = await lirePost(post_id);
      if (surMesure(lire(post.lexical))) return out({ ok: false, why: "cet article a une mise en scène faite à la main : le bouton ne la remplace pas" });
      const { data: d0 } = await db.from("wl_motion").select("statut").eq("post_id", post_id).limit(1);
      if (!d0 || !d0[0] || d0[0].statut !== "actif") return out({ ok: false, why: "générez d’abord l’aperçu Motion de cet article" });
      const { data: e0 } = await db.from("wl_motion_essais").select("id,statut,updated_at").eq("post_id", post_id).eq("statut", "en_cours").order("created_at", { ascending: false }).limit(1);
      if (e0 && e0[0] && Date.now() - Date.parse(String(e0[0].updated_at)) < 6 * 60000) return out({ ok: true, deja: true, statut: "en_cours" });
      // une seule proposition vivante par article : les précédentes non appliquées sont écartées
      await db.from("wl_motion_essais").update({ statut: "ecarte", updated_at: new Date().toISOString() }).eq("post_id", post_id).in("statut", ["en_cours", "pret", "erreur"]);
      const { data: cree, error } = await db.from("wl_motion_essais").insert({ post_id, statut: "en_cours", par: qui.id }).select("id").limit(1);
      if (error || !cree || !cree[0]) return out({ ok: false, why: "enregistrement impossible" }, 500);
      enFond(travailScenes(String(cree[0].id), post_id, qui.id));
      return out({ ok: true, statut: "en_cours" });
    }
    if (b.action === "sm_lire") {
      const { data } = await db.from("wl_motion_essais").select("id,statut,scenes,refus,proposees,cout_eur").eq("post_id", post_id).eq("statut", "pret").order("created_at", { ascending: false }).limit(1);
      const es = data && data[0];
      if (!es) return out({ ok: false, why: "aucune proposition de scènes à montrer" });
      const post = await lirePost(post_id);
      // deno-lint-ignore no-explicit-any
      return out({ ok: true, id: es.id, moteur: MOTEUR_COMMIT, uuid: String(post.uuid), slug: String(post.slug), statut_post: String(post.status), refus: es.refus || [], proposees: es.proposees || 0, cout_eur: Number(es.cout_eur || 0),
        scenes: (es.scenes || []).map((s: any) => ({ id: s.id, kind: s.kind, w: s.w, h: s.h, o: s.o, title: s.title, idee: s.idee, html: s.html, css: s.css, balise: s.balise, zone: s.zone, texte: s.texte })) });
    }
    if (b.action === "sm_ecarter") {
      await db.from("wl_motion_essais").update({ statut: "ecarte", updated_at: new Date().toISOString() }).eq("post_id", post_id).eq("id", String(b.essai_id || "")).in("statut", ["pret", "erreur"]);
      return out({ ok: true });
    }
    if (b.action === "sm_appliquer") {
      const { data } = await db.from("wl_motion_essais").select("id,statut,scenes,cout_eur").eq("post_id", post_id).eq("id", String(b.essai_id || "")).limit(1);
      const es = data && data[0];
      if (!es || es.statut !== "pret") return out({ ok: false, why: "cette proposition n’est plus disponible : relancez les scènes sur mesure" });
      // 1. le test de conformité sur la page (navigateur du rédacteur en chef) doit avoir réussi, sur au moins deux largeurs
      const rapport = b.rapport;
      if (!rapport || rapport.ok !== true || !Array.isArray(rapport.vues) || rapport.vues.length < 2 || String(rapport.essai || "") !== String(es.id)) return out({ ok: false, why: "le test de conformité sur la page doit réussir avant d’appliquer" });
      const frais = await lirePost(post_id), brut = lire(frais.lexical);
      if (surMesure(brut)) return out({ ok: false, why: "cet article a une mise en scène faite à la main : le bouton ne la remplace pas" });
      const sans = lire(frais.lexical); retirer(sans);
      const { paras } = paragraphes(sans);
      // 2. test de sécurité et de fidélité, une seconde fois, contre l'article tel qu'il est maintenant
      const garde = existants(brut, paras).filter((e) => e.fx !== "scene");
      // deno-lint-ignore no-explicit-any
      const r = normaliserScenes((es.scenes || []).map((s: any) => ({ p: paras.findIndex((x) => x.texte === s.texte), kind: s.kind, title: s.title, idee: s.idee, o: s.o, html: s.html, css: s.css })), paras, { deja: garde });
      if (r.scenes.length !== (es.scenes || []).length) return out({ ok: false, why: "l’article a changé depuis la proposition : relancez les scènes sur mesure" });
      const effets: Effet[] = [...garde, ...effetsDe(r.scenes)];
      const cadenas = verrou(effets, paras);
      if (cadenas) effets.push(cadenas);
      // 3. les dessins sont rangés dans le bucket de l'article (fichier nommé par son empreinte : il ne changera jamais)
      const fichier = await fichierScenes(r.scenes), dossier = dossierDe(post_id);
      const up = await db.storage.from("motion").upload(dossier + "/" + fichier.nom, new Blob([fichier.contenu], { type: "application/json" }), { upsert: true, contentType: "application/json", cacheControl: "31536000" });
      if (up.error) return out({ ok: false, why: "enregistrement des dessins impossible" });
      // 4. pose dans une copie, puis conformité AVANT écriture : l'article d'avant doit se retrouver identique, bloc pour bloc
      const lex2 = lire(frais.lexical);
      const pose = appliquer(lex2, effets, { uuid: String(frais.uuid), visibilite: String(frais.visibility) }, { slug: dossier, fichier: fichier.nom });
      if (pose.perdus) return out({ ok: false, why: "l’article a changé depuis la proposition : relancez les scènes sur mesure" });
      const balises = effets.map((e) => e.balise);
      const avant = conformeLexical(sans, lex2, balises);
      if (avant.length) return out({ ok: false, why: "conformité avant écriture : " + avant[0], ecarts: avant });
      await ghost(`posts/${post_id}/`, "PUT", { posts: [{ lexical: JSON.stringify(lex2), tags: await avecTag(frais.tags), updated_at: frais.updated_at }] });
      // 5. conformité APRÈS écriture : ce que Ghost a enregistré, ce qu'il rend, et les tags. Au moindre écart, l'article est remis comme avant.
      const relu = (await ghost(`posts/${post_id}/?formats=lexical,html&include=tags`)).posts?.[0];
      // deno-lint-ignore no-explicit-any
      const slugs = ((relu && relu.tags) || []).map((t: any) => String(t.slug));
      let apres: string[] = [];
      try {
        apres = [...conformeLexical(sans, lire(String(relu.lexical)), balises), ...conformeRendu(String(relu.html || ""), balises, pose.config)];
        // deno-lint-ignore no-explicit-any
        if (!slugs.includes(TAG_SLUG) || (frais.tags || []).some((t: any) => !slugs.includes(String(t.slug)))) apres.push("les tags de l’article ne sont plus ceux attendus");
      } catch (e) { apres = ["relecture impossible : " + String((e as Error)?.message || e).slice(0, 120)]; }
      if (apres.length) {
        let remis = true;
        // deno-lint-ignore no-explicit-any
        try { await ghost(`posts/${post_id}/`, "PUT", { posts: [{ lexical: frais.lexical, tags: (frais.tags || []).map((t: any) => ({ id: t.id })), updated_at: relu.updated_at }] }); } catch (_) { remis = false; }
        await majEssai(String(es.id), { erreur: "Ghost : " + apres[0] });
        return out({ ok: false, annule: remis, ecarts: apres, why: "Ghost n’a pas rendu l’article comme prévu (" + apres[0] + "). " + (remis ? "L’article a été remis comme avant." : "⚠️ La remise en état a échoué : vérifiez l’article.") });
      }
      const { data: m0 } = await db.from("wl_motion").select("cout_eur,niveau").eq("post_id", post_id).limit(1);
      await maj(post_id, { statut: "actif", nb: pose.poses, nb_gratuit: pose.gratuits, erreur: null, cout_eur: Number(m0?.[0]?.cout_eur || 0) + Number(es.cout_eur || 0), moteur: MOTEUR_COMMIT, lexical_avant: JSON.stringify(sans),
        plan: { effets: effets.map((e) => ({ p: e.p, fx: e.fx, zone: e.zone, balise: e.balise })), scenes: fichier.nom, perdus: 0 } });
      await majEssai(String(es.id), { statut: "applique", rapport, erreur: null });
      return out({ ok: true, poses: pose.poses, scenes: r.scenes.length, fichier: fichier.nom });
    }
    if (b.action === "retirer") {
      const post = await lirePost(post_id), lex = lire(post.lexical);
      if (surMesure(lex)) return out({ ok: false, why: "cet article a une mise en scène faite à la main : elle ne se retire pas d’ici" });
      const n = retirer(lex);
      // deno-lint-ignore no-explicit-any
      const avaitTag = (post.tags || []).some((t: any) => t.slug === TAG_SLUG);
      if (n || avaitTag) await ghost(`posts/${post_id}/`, "PUT", { posts: [{ lexical: JSON.stringify(lex), tags: sansTag(post.tags), updated_at: post.updated_at }] });
      // les fichiers de l'article dans le bucket (aucun pour une mise en scène faite au bouton aujourd'hui ; nettoyage par principe)
      let fichiers = 0;
      // dossier de l'article (packs faits à la main) et dossier de ses dessins sur mesure (p-<identifiant>)
      for (const slug of [String(post.slug || ""), dossierDe(post_id)]) {
        if (!/^[a-z0-9-]{1,190}$/.test(slug)) continue;
        try {
          const { data: liste } = await db.storage.from("motion").list(slug, { limit: 200 });
          const chemins = (liste || []).filter((f) => f.name && f.id).map((f) => slug + "/" + f.name);
          if (chemins.length) { const { error } = await db.storage.from("motion").remove(chemins); if (!error) fichiers += chemins.length; }
        } catch (_) { /* le retrait de l'article a réussi : le nettoyage du bucket ne doit jamais le faire échouer */ }
      }
      await db.from("wl_motion_essais").update({ statut: "ecarte", updated_at: new Date().toISOString() }).eq("post_id", post_id).in("statut", ["en_cours", "pret", "erreur"]);
      await maj(post_id, { statut: "retire", niveau: "leger", erreur: null });
      return out({ ok: true, retirees: n, fichiers });
    }
    return out({ ok: false, why: "action inconnue" }, 400);
  } catch (e) {
    return out({ ok: false, why: String((e as Error)?.message || e).slice(0, 300) });
  }
});
