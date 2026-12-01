// Writinglab — wl-portrait (28/11/2026, demande de Jonathan) : la photo du chercheur interviewé, pour les encarts « interview ».
//
// Idée : chaque article gratuit (et chaque mail) montre une de nos interviews — visage du chercheur, nom, fonction, une citation,
// bouton vers l'enquête PREMIUM où elle se trouve — pour que les lecteurs voient ce travail et ce qu'ils ratent sans abonnement.
//
// Qui fait quoi
//  - La journaliste (ou le rédacteur en chef) ouvre la fiche du contact, clique « Chercher la photo » : la fonction propose des images
//    trouvées sur le web (page de l'institution, du labo, profil professionnel). Elle peut aussi coller l'adresse d'une image ou
//    choisir un fichier. C'EST ELLE QUI VALIDE que c'est bien la bonne personne : rien n'est publié sans ce clic.
//  - Le recadrage (carré, centré sur le visage proposé par Claude puis ajustable) et l'habillage Posthumain (fond noir, vert, viseur)
//    sont faits dans la page ; la fonction ne reçoit que l'image finale (JPEG 400 × 400) et la range dans le bucket public « portraits ».
//  - Elle choisit la citation courte de l'encart : MOT POUR MOT dans ce qui a été publié ou répondu (vérifié ici, portrait.ts), et la
//    fonction courte affichée sous le nom.
//  - Pièces : la première photo validée d'une fiche rapporte 1 pièce à la personne qui l'a validée (wl-db, action piece_photo).
//  - Accord du contact : le mail de relecture des citations (wl-citations) le prévient que son nom, sa fonction et une photo publique
//    pourront accompagner ses citations ; s'il s'y oppose, même après publication, « Retirer la photo » supprime l'image et l'encart.
//
// Encarts publics (lecture sans jeton) : GET, ou POST { action: "encarts" } → les interviews affichables, c'est-à-dire photo validée +
// citation courte + fiche « inséré » + article Ghost PUBLIÉ et RÉSERVÉ AUX ABONNÉS (visibilité paid ou tiers). Jamais un article gratuit :
// l'encart doit donner envie de s'abonner, pas offrir l'interview. Rien d'autre que ce qui s'affiche ne sort (aucune adresse e-mail).
//
// Appels de l'équipe : POST { token (jeton du membre Ghost), action, ... } ; lecture pour toute l'équipe, écriture pour la rédactrice de
// la fiche ou un rédacteur en chef (comme wl-citations).
//   bilan (rédacteur en chef : mesures des encarts) · lire { fiche_id } · chercher { fiche_id } · accroches { fiche_id } (coupes proposées, terminées par […]) · image { url | data } · enregistrer { fiche_id, image, source_url, source_page,
//   citation_courte, fonction, question, rayon, rayon2 } · texte { fiche_id, citation_courte, fonction, question, rayon, rayon2 } · retirer { fiche_id, motif }
// Rayons (29/11/2026) : chaque interview a un rayon principal (et au besoin un secondaire) parmi les cinq de portrait.ts ; un article
// montre d'abord les interviews de ses rayons (déduits de ses tags), puis les autres. L'IA propose (proposerRayons), la journaliste corrige.
// Mesure et choix (01/12/2026) : le site envoie { action: "stat", t: "vu" | "clic", id } (lecteurs non abonnés) ; le relevé stats_maj
// (pg_cron, secret) lit dans Ghost les clics et ouvertures des briefs et les abonnements dont la source est brief-interview-<fiche> ou
// site-interview-<fiche>. Chaque interview de la liste publique porte « b », les paramètres du tirage de Thompson (portrait.ts) : à rang
// de rayon égal, celles qui font s'abonner sortent le plus souvent (site et brief). Tables wl_encart_stats, wl_encart_conversions ;
// bilan lisible : vue wl_encart_bilan.
// Déploiement : index.ts, portrait.ts, equipe.ts (copie identique à celle des autres fonctions). Tests hors ligne : portrait_test.ts.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { parEmail, type Membre } from "./equipe.ts";
import { adresseSure, cadreVisage, type Candidat, candidatsDepuisPage, CIT_MAX, coupeValable, estMotPourMot, extraits, FONCTION_MAX, chemin, citationFondue, fonctionDefaut, norm, pagesDepuisReponse, phrases, propre, QUESTION_MAX, remplirEncart, questionsDeFiche, questionValable, RAYONS, rayonValable, rayonsDeTags, rayonsDepuisTexte, rayonsTags, scoreRayon, vignette, cumuler, forces, moyenne, tirage, refInterview, ficheDeRef } from "./portrait.ts";

const env = (k: string) => (Deno.env.get(k) || "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const ORIGINES = ["https://posthumain.com", "https://www.posthumain.com"];
const SITE = "https://posthumain.com";
const BUCKET = "portraits";
const MODELE_RECHERCHE = "claude-sonnet-5-5"; // trouver les pages où figure une photo officielle (recherche web)
const MODELE_VISAGE = "claude-haiku-5-5";     // situer le visage dans l'image choisie (cadre proposé, ajustable à la main)
const IMAGE_MAX = 6 * 1024 * 1024, FINALE_MAX = 400 * 1024;
const NAVIGATEUR = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": ORIGINES.includes(o) ? o : ORIGINES[0], "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Vary": "Origin" };
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
// deno-lint-ignore no-explicit-any
let jwksCache: { at: number; keys: any[] } | null = null;
// Identité : jeton du membre Ghost (signé, vérifié avec les clés publiques du site) + membre actif de l'équipe (comme wl-citations).
async function membre(token: string): Promise<Membre | null> {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  // deno-lint-ignore no-explicit-any
  let header: any, payload: any;
  try { header = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); payload = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch { return null; }
  const hashes: Record<string, string> = { RS256: "SHA-256", RS384: "SHA-384", RS512: "SHA-512" };
  if (!hashes[header.alg]) return null;
  if (!jwksCache || Date.now() - jwksCache.at > 3600e3) {
    const r = await fetch(SITE + "/members/.well-known/jwks.json"); if (!r.ok) return null;
    jwksCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  // deno-lint-ignore no-explicit-any
  const jwk = jwksCache.keys.find((k: any) => !header.kid || k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: header.alg, ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: hashes[header.alg] }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok || !payload.exp || payload.exp * 1000 < Date.now()) return null;
  if (payload.iss && !/^https:\/\/(posthumain\.com|the-last-journal\.ghost\.io)\//.test(String(payload.iss))) return null;
  return await parEmail(db, String(payload.sub || ""));
}
// deno-lint-ignore no-explicit-any
const pj = (v: any) => { if (v == null) return null; if (typeof v !== "string") return v; try { return JSON.parse(v); } catch { return null; } };
const b64 = (by: Uint8Array) => { let r = ""; for (let i = 0; i < by.length; i += 0x8000) r += String.fromCharCode(...by.subarray(i, i + 0x8000)); return btoa(r); };

// ---------- Claude ----------
// deno-lint-ignore no-explicit-any
async function claude(corps: any, qui: string, usage: string): Promise<any> {
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(90000),
    headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(corps) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error("Claude " + r.status + (j && j.error && j.error.message ? " : " + String(j.error.message).slice(0, 180) : ""));
  try { // comptage facultatif : jetons notés, coût laissé à 0 (pas de tarif fiable ici pour ces modèles)
    const u = j.usage || {};
    await db.from("wl_couts").insert({ membre: qui || null, usage, modele: String(j.model || corps.model), tokens_in: Number(u.input_tokens || 0), tokens_out: Number(u.output_tokens || 0), cout_eur: 0 });
  } catch (_) { /* jamais bloquant */ }
  // deno-lint-ignore no-explicit-any
  return { ...j, texte: (j.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n") };
}

// ---------- Rayon d'une interview (29/11/2026) : l'IA le propose d'après ce dont le chercheur parle, la journaliste le corrige ----------
const MODELE_RAYON = "claude-sonnet-5-5";
// deno-lint-ignore no-explicit-any
async function proposerRayons(f: any, extra: { question?: string; citation?: string }, qui: string): Promise<{ rayon: string; rayon2: string } | null> {
  const consigne = "Posthumain est un média sur l'IA, la tech, la santé, la science et la société. Une de nos interviews de chercheur sera mise en avant dans des encarts, " +
    "et seulement dans les articles du même rayon, pour que le lecteur y trouve un sujet proche de celui qu'il lit.\n\nLes rayons :\n" +
    RAYONS.map((r) => "- " + r.id + " : " + r.nom + " (" + r.aide + ")").join("\n") + "\n\n" +
    "Classe l'interview selon CE DONT LE CHERCHEUR PARLE VRAIMENT, ce que le lecteur apprendra en la lisant : le fond, pas le décor. " +
    "Une histoire qui se passe dans un domaine mais dont le vrai sujet est une technologie relève du rayon de cette technologie, et inversement. " +
    "Rayon principal obligatoire ; rayon secondaire seulement si l'interview apporte vraiment aussi quelque chose à ce second rayon, sinon \"\".\n\n" +
    "Chercheur : " + String(f.contact_nom || "") + (f.contact_role ? " (" + String(f.contact_role) + ")" : "") + "\nArticle : " + String(f.article_titre || "") + "\n" +
    (String(f.questions || "").trim() ? "Questions posées :\n" + String(f.questions).slice(0, 2500) + "\n" : "") +
    (String(f.reponse || "").trim() ? "Ses réponses :\n" + String(f.reponse).slice(0, 5000) + "\n" : "") +
    (extra.question ? "Question choisie pour l'encart : " + extra.question + "\n" : "") + (extra.citation ? "Début de sa réponse dans l'encart : " + extra.citation + "\n" : "") +
    "\nRéponds uniquement par un objet JSON : {\"rayon\": \"<id>\", \"rayon2\": \"<id ou vide>\"}";
  try {
    const j = await claude({ model: MODELE_RAYON, max_tokens: 3000, messages: [{ role: "user", content: consigne }] }, qui, "portrait_rayon"); // ce modèle réfléchit : marge dans max_tokens
    return rayonsDepuisTexte(String(j.texte || ""));
  } catch (_) { return null; } // jamais bloquant : sans rayon, l'interview passe après celles du rayon de l'article
}
// Interviews validées avant les rayons (ou dont la proposition a échoué) : classées en tâche de fond, au plus une fois par heure chacune.
const essaisRayon = new Map<string, number>();
async function classerManquants(ids: string[]) {
  const a_faire = ids.filter((id) => Date.now() - (essaisRayon.get(id) || 0) > 3600e3).slice(0, 6);
  if (!a_faire.length) return;
  a_faire.forEach((id) => essaisRayon.set(id, Date.now()));
  const { data: fs } = await db.from("wl_fiches").select("fiche_id,contact_nom,contact_role,article_titre,questions,reponse").in("fiche_id", a_faire);
  const { data: ps } = await db.from("wl_portraits").select("fiche_id,question,citation_courte,rayon").in("fiche_id", a_faire);
  await Promise.all((fs || []).map(async (f) => {
    const p = (ps || []).find((x) => x.fiche_id === f.fiche_id); if (!p || p.rayon) return;
    const r = await proposerRayons(f, { question: p.question || "", citation: p.citation_courte || "" }, "");
    if (r) { await db.from("wl_portraits").update({ rayon: r.rayon, rayon2: r.rayon2 || null, rayon_par: "ia" }).eq("fiche_id", f.fiche_id).is("rayon", null); encartsCache = null; }
  }));
}
// deno-lint-ignore no-explicit-any
const enFond = (p: Promise<unknown>) => { try { (globalThis as any).EdgeRuntime.waitUntil(p.catch(() => null)); } catch (_) { p.catch(() => null); } };

// ---------- Recherche de photos ----------
// deno-lint-ignore no-explicit-any
async function chercher(f: any, qui: string): Promise<{ candidats: Candidat[]; pages: string[] }> {
  const nom = String(f.contact_nom || "").trim();
  const consigne = "Tu aides une journaliste à trouver une photo de portrait d'une personne qu'elle vient d'interviewer, pour la présenter à côté de sa citation.\n" +
    "Personne : " + nom + "\nFonction : " + String(f.contact_role || "") + "\nInstitution : " + String(f.contact_institution || "") + "\n\n" +
    "Cherche sur le web les pages où figure une photo de CETTE personne (pas un homonyme) : d'abord sa page sur le site de son institution ou de son laboratoire, " +
    "sa page personnelle, une page d'orateur de conférence, un communiqué de son institution ; à défaut un profil professionnel public.\n" +
    "Réponds UNIQUEMENT par un objet JSON : {\"pages\":[\"https://…\"],\"images\":[\"https://…\"]} — « pages » : jusqu'à 6 adresses de pages, les plus officielles d'abord ; " +
    "« images » : adresses directes d'images du portrait si tu en as vu dans les résultats (sinon tableau vide). N'invente aucune adresse.";
  const j = await claude({ model: MODELE_RECHERCHE, max_tokens: 6000, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }], messages: [{ role: "user", content: consigne }] }, qui, "portrait_recherche");
  const { pages, images } = pagesDepuisReponse(j.texte);
  const candidats: Candidat[] = images.map((img) => ({ img, page: "", indice: "image trouvée par la recherche" }));
  const lus = await Promise.all(pages.map(async (p) => {
    try {
      const r = await fetch(p, { headers: { "User-Agent": NAVIGATEUR, "Accept": "text/html" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
      if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) return [] as Candidat[];
      return candidatsDepuisPage((await r.text()).slice(0, 1_500_000), r.url || p, nom);
    } catch { return [] as Candidat[]; }
  }));
  const tous = [...lus.flat(), ...candidats].filter((c, i, a) => a.findIndex((x) => x.img === c.img) === i).slice(0, 12);
  return { candidats: tous, pages };
}

// ---------- Image choisie : téléchargée ici (la page ne peut pas lire les pixels d'un autre site), visage situé par Claude ----------
async function telecharger(u: string): Promise<{ type: string; octets: Uint8Array }> {
  const x = adresseSure(u); if (!x) throw new Error("adresse d’image refusée");
  const r = await fetch(x.toString(), { headers: { "User-Agent": NAVIGATEUR, "Accept": "image/*" }, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("image inaccessible (" + r.status + ")");
  if (r.url && !adresseSure(r.url)) throw new Error("adresse d’image refusée");
  const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) throw new Error("ce lien n’est pas une image (" + (type || "type inconnu") + ")");
  const octets = new Uint8Array(await r.arrayBuffer());
  if (octets.length > IMAGE_MAX) throw new Error("image trop lourde (plus de 6 Mo)");
  if (octets.length < 2000) throw new Error("image trop petite pour un portrait");
  return { type, octets };
}
function depuisData(d: string): { type: string; octets: Uint8Array } {
  const m = String(d || "").match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error("image illisible");
  const octets = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (octets.length > IMAGE_MAX) throw new Error("image trop lourde (plus de 6 Mo)");
  return { type: m[1], octets };
}
async function situerVisage(type: string, octets: Uint8Array, qui: string) {
  if (!/^image\/(jpeg|png|webp|gif)$/.test(type) || octets.length > 3_500_000) return null;
  try {
    // Réponse imposée sous forme d'outil : un objet aux champs numériques, jamais une phrase à déchiffrer.
    const j = await claude({ model: MODELE_VISAGE, max_tokens: 300,
      tools: [{ name: "cadre_visage", description: "Indique où se trouve le visage de la personne principale dans l'image.", input_schema: { type: "object", required: ["visage"], properties: {
        visage: { type: "boolean", description: "true s'il y a un visage principal bien identifiable, false sinon (aucun visage, ou plusieurs personnes au même plan)" },
        x: { type: "number", description: "bord gauche du visage, en fraction (0 à 1) de la largeur de l'image" }, y: { type: "number", description: "haut du front, en fraction (0 à 1) de la hauteur de l'image" },
        w: { type: "number", description: "largeur du visage, d'une oreille à l'autre, en fraction de la largeur de l'image" }, h: { type: "number", description: "hauteur du visage, du haut du front au menton, en fraction de la hauteur de l'image" } } } }],
      tool_choice: { type: "tool", name: "cadre_visage" },
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: type, data: b64(octets) } }, { type: "text", text: "Situe le visage de la personne principale de cette image." }] }] }, qui, "portrait_visage");
    // deno-lint-ignore no-explicit-any
    const outil = (j.content || []).find((c: any) => c.type === "tool_use");
    if (!outil || !outil.input || outil.input.visage === false) return null;
    return cadreVisage(JSON.stringify({ x: outil.input.x, y: outil.input.y, w: outil.input.w, h: outil.input.h }));
  } catch { return null; }
}

// ---------- Encarts publics ----------
const enc = new TextEncoder();
const b64e = (x: ArrayBuffer | string) => { const by = typeof x === "string" ? enc.encode(x) : new Uint8Array(x); let r = ""; for (const c of by) r += String.fromCharCode(c); return btoa(r).replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_"); };
async function ghostJwt(cle = "GHOST_ADMIN_API_KEY") {
  const [id, sec] = env(cle).split(":");
  if (!id || !sec) throw new Error("clé Ghost absente");
  const iat = Math.floor(Date.now() / 1000), head = b64e(JSON.stringify({ alg: "HS256", kid: id, typ: "JWT" })), body = b64e(JSON.stringify({ iat, exp: iat + 300, aud: "/admin/" }));
  const k = await crypto.subtle.importKey("raw", new Uint8Array(sec.match(/.{2}/g)!.map((x) => parseInt(x, 16))), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return head + "." + body + "." + b64e(await crypto.subtle.sign("HMAC", k, enc.encode(head + "." + body)));
}
// deno-lint-ignore no-explicit-any
async function articlesGhost(ids: string[]): Promise<Map<string, any>> {
  // deno-lint-ignore no-explicit-any
  const m = new Map<string, any>();
  const propres = [...new Set(ids.filter((x) => /^[0-9a-f]{24}$/.test(x)))];
  if (!propres.length) return m;
  const base = (env("GHOST_ADMIN_API_URL") || "https://the-last-journal.ghost.io").replace(/\/+$/g, "");
  const u = base + "/ghost/api/admin/posts/?fields=id,title,url,visibility,status,published_at&include=tags&limit=100&filter=" + encodeURIComponent("id:[" + propres.join(",") + "]");
  const r = await fetch(u, { headers: { Authorization: "Ghost " + await ghostJwt(), "Accept-Version": "v5.0" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("Ghost " + r.status);
  for (const p of (await r.json()).posts || []) m.set(String(p.id), p);
  return m;
}
// deno-lint-ignore no-explicit-any
const estPremiumPublie = (p: any) => !!p && p.status === "published" && (p.visibility === "paid" || p.visibility === "tiers") && /^https:\/\/(www\.)?posthumain\.com\//.test(String(p.url || ""));
// deno-lint-ignore no-explicit-any
let encartsCache: { at: number; liste: any[] } | null = null;
async function encarts(frais = false) {
  if (!frais && encartsCache && Date.now() - encartsCache.at < 5 * 60e3) return encartsCache.liste;
  const { data: ps } = await db.from("wl_portraits").select("fiche_id,photo_url,citation_courte,fonction,question,rapporte,validee_le,rayon,rayon2").eq("statut", "validee").not("photo_url", "is", null).not("citation_courte", "is", null);
  const portraits = (ps || []).filter((p) => String(p.citation_courte || "").trim() && String(p.photo_url || "").trim());
  // deno-lint-ignore no-explicit-any
  let liste: any[] = [];
  if (portraits.length) {
    const { data: fs } = await db.from("wl_fiches").select("fiche_id,contact_nom,article_id,statut,reponse_le").in("fiche_id", portraits.map((p) => p.fiche_id)).eq("statut", "inséré");
    const fiches = new Map((fs || []).map((f) => [f.fiche_id, f]));
    const articles = await articlesGhost((fs || []).map((f) => String(f.article_id || "")));
    for (const p of portraits) {
      const f = fiches.get(p.fiche_id); if (!f) continue;
      const a = articles.get(String(f.article_id || "")); if (!estPremiumPublie(a)) continue;
      // deno-lint-ignore no-explicit-any
      const actu = (a.tags || []).some((t: any) => t && t.slug === "actu-premium");
      liste.push({ id: p.fiche_id, nom: String(f.contact_nom || "").trim(), fonction: String(p.fonction || "").trim(), citation: String(p.citation_courte).trim(), photo: vignette(p.photo_url), // vignette 144 px (~5 Ko) : encarts du site et des mails
        question: String(p.question || "").trim(), rapporte: !!p.rapporte, citation_html: citationFondue(String(p.citation_courte).trim(), !p.rapporte), url: a.url, titre: String(a.title || "").trim(), genre: actu ? "article" : "enquête", le: p.validee_le, rayon: p.rayon || "", rayon2: p.rayon2 || "" });
    }
    // Mesures de chaque interview (01/12/2026) : « b » = paramètres du tirage de Thompson (portrait.ts), le site tire lui-même.
    const ids = liste.map((e) => String(e.id)), depuis = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10);
    const [{ data: st }, { data: cv }] = await Promise.all([
      db.from("wl_encart_stats").select("jour,fiche_id,canal,vus,clics").in("fiche_id", ids).gte("jour", depuis),
      db.from("wl_encart_conversions").select("fiche_id,le").in("fiche_id", ids),
    ]);
    for (const e of liste) e.b = forces(cumuler((st || []).filter((l) => l.fiche_id === e.id), (cv || []).filter((c) => c.fiche_id === e.id)));
    // Liste publique : les plus prometteuses (espérance d'abonnements par affichage) et toutes les récentes (moins de 14 jours, à essayer).
    const recent = Date.now() - 14 * 864e5;
    liste.sort((x, y) => moyenne(y.b) - moyenne(x.b));
    liste = liste.filter((e, i) => i < 24 || Date.parse(String(e.le || "")) > recent).slice(0, 36);
    liste.sort((x, y) => String(y.le || "").localeCompare(String(x.le || "")));
    const sansRayon = liste.filter((e) => !e.rayon).map((e) => String(e.id));
    if (sansRayon.length) enFond(classerManquants(sansRayon));
  }
  encartsCache = { at: Date.now(), liste };
  return liste;
}

// Gabarit de l'encart, lu dans le dépôt au même commit que ce code (le déploiement importe index.ts depuis GitHub).
let gabaritCache = "";
async function gabarit(): Promise<string> {
  if (gabaritCache) return gabaritCache;
  const r = await fetch(new URL("../../../encarts/interview.html", import.meta.url), { signal: AbortSignal.timeout(10000) });
  const t = r.ok ? await r.text() : "";
  if (t.includes("{{CITATION_HTML}}")) gabaritCache = t;
  return t;
}
// Encart prêt pour un mail (brief du soir, 29/11/2026) : l'interview du jour, en dehors des articles déjà présents dans le mail.
async function encartMail(exclure: string[], ref: string) {
  const sauf = new Set(exclure.map(chemin).filter(Boolean));
  const liste = (await encarts()).filter((e) => !sauf.has(chemin(e.url)));
  if (!liste.length) return null;
  // Rayons du mail = ceux des articles qu'il présente (leurs tags dans Ghost) : l'interview choisie en priorité dans ces rayons.
  let rayons: string[] = [];
  try { rayons = await rayonsDesPages([...sauf]); } catch (_) { rayons = []; }
  const meilleur = Math.max(...liste.map((e) => scoreRayon(e, rayons)));
  const tete = liste.filter((e) => scoreRayon(e, rayons) === meilleur);
  // Parmi les mieux placées par le rayon, tirage de Thompson (portrait.ts) : les interviews qui font s'abonner sortent le plus souvent.
  let e = tete[0], t = -1;
  for (const x of tete) { const v = tirage(x.b || forces({})); if (v > t) { t = v; e = x; } }
  const g = await gabarit();
  if (!g.includes("{{CITATION_HTML}}")) return null;
  // Carte des non-abonnés : la source Ghost porte l'interview (brief-interview-<fiche>) pour compter ses abonnements.
  const refLibre = ref === "brief-interview" ? refInterview("brief", e.id) : ref;
  return { libre: remplirEncart(g, e, false, refLibre), paye: remplirEncart(g, e, true, ref + "-abonne"), nom: e.nom, titre: e.titre, question: e.question, interviews: liste.length, rayons, rayon: e.rayon || "" };
}
// ---------- Relevé des mesures (01/12/2026) ----------
// Brief : chaque brief envoyé (tag #daily-brief) compte ses clics par lien dans Ghost ; ceux de la carte des non-abonnés portent
// ?ref=brief-interview-<fiche>. « Vus » = ouvertures des briefs du jour qui contenaient l'interview (mesure approchée, mais la même pour
// toutes les interviews : la comparaison reste juste). Valeurs REMPLACÉES à chaque relevé (Ghost donne des totaux).
// Abonnements : événements d'abonnement créé dont la source Ghost est brief-interview-<fiche> ou site-interview-<fiche>.
// Les clics des liens de mails ne sont lus qu'avec un jeton de personnel (GHOST_STAFF_API_KEY, comme wl-mails) : la clé d'intégration reçoit 403.
async function ghostGet(chemin: string, cle = "GHOST_ADMIN_API_KEY") {
  const base = (env("GHOST_ADMIN_API_URL") || "https://the-last-journal.ghost.io").replace(/\/+$/g, "");
  const r = await fetch(base + "/ghost/api/admin/" + chemin, { headers: { Authorization: "Ghost " + await ghostJwt(cle), "Accept-Version": "v6.0" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("Ghost " + r.status + " " + chemin.split("?")[0]);
  return await r.json();
}
const jourZurich = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
async function releverStats(jours: number) {
  const depuis = new Date(Date.now() - jours * 864e5).toISOString().replace("T", " ").slice(0, 19);
  const valables = new Set((await db.from("wl_portraits").select("fiche_id")).data?.map((p) => p.fiche_id) || []);
  // Briefs
  // deno-lint-ignore no-explicit-any
  const ps: any[] = (await ghostGet("posts/?limit=50&fields=id,published_at&include=email&filter=" + encodeURIComponent("tag:hash-daily-brief+status:sent+published_at:>'" + depuis + "'"))).posts || [];
  const parJour = new Map<string, { vus: number; clics: number }>();
  for (const p of ps) {
    const ouverts = (p.email && +p.email.opened_count) || 0, jour = jourZurich(p.published_at), ici = new Map<string, number>();
    // deno-lint-ignore no-explicit-any
    for (const l of (await ghostGet("links/?limit=all&filter=" + encodeURIComponent("post_id:'" + p.id + "'"), "GHOST_STAFF_API_KEY")).links || [] as any[]) {
      let ref = ""; try { ref = new URL(l.link.to).searchParams.get("ref") || ""; } catch (_) { continue; }
      const r = ficheDeRef(ref);
      if (r && r.canal === "brief" && valables.has(r.fiche)) ici.set(r.fiche, (ici.get(r.fiche) || 0) + ((l.count && +l.count.clicks) || 0));
    }
    for (const [fiche, clics] of ici) { const k = jour + "|" + fiche, v = parJour.get(k) || { vus: 0, clics: 0 }; v.vus += ouverts; v.clics += clics; parJour.set(k, v); }
  }
  const lignes = [...parJour].map(([k, v]) => ({ jour: k.split("|")[0], fiche_id: k.split("|")[1], canal: "brief", vus: v.vus, clics: v.clics, maj: new Date().toISOString() }));
  if (lignes.length) { const { error } = await db.from("wl_encart_stats").upsert(lignes, { onConflict: "jour,fiche_id,canal" }); if (error) throw new Error(error.message); }
  // Abonnements
  // deno-lint-ignore no-explicit-any
  const abos: any[] = [];
  let page = 1;
  for (; page <= 10; page++) {
    const j = await ghostGet("members/events/?limit=100&page=" + page + "&filter=" + encodeURIComponent("type:subscription_event+data.created_at:>'" + depuis + "'"));
    // deno-lint-ignore no-explicit-any
    for (const ev of (j.events || []) as any[]) {
      const d = ev.data || {}, r = ficheDeRef(d.attribution && d.attribution.referrer_source);
      if (d.type !== "created" || !r || !valables.has(r.fiche) || !d.subscription_id) continue;
      abos.push({ subscription_id: String(d.subscription_id), fiche_id: r.fiche, canal: r.canal, member_id: d.member_id || null, le: d.created_at, mrr: +d.mrr_delta || null, source: d.attribution.referrer_source, article_url: d.attribution.url || null });
    }
    if (!j.meta || !j.meta.pagination || !j.meta.pagination.next) break;
  }
  if (abos.length) { const { error } = await db.from("wl_encart_conversions").upsert(abos, { onConflict: "subscription_id", ignoreDuplicates: true }); if (error) throw new Error(error.message); }
  if (lignes.length || abos.length) encartsCache = null;
  return { briefs: ps.length, lignes: lignes.length, abonnements: abos.length };
}
// Bilan pour le Writinglab : totaux bruts (sans pondération par l'âge) par interview affichable, et « chances d'être choisie » = part
// des tirages de Thompson qu'elle gagne face à toutes les autres, tous rayons confondus (indicateur de ce que le système préfère).
async function bilan() {
  const liste = await encarts(true), ids = liste.map((e) => String(e.id));
  if (!ids.length) return { interviews: [], abonnements: [], totaux: { vus: 0, clics: 0, clics_brief: 0, abos: 0 }, maj: null };
  const [{ data: st }, { data: cv }] = await Promise.all([
    db.from("wl_encart_stats").select("jour,fiche_id,canal,vus,clics,maj").in("fiche_id", ids),
    db.from("wl_encart_conversions").select("fiche_id,canal,le,mrr").in("fiche_id", ids).order("le", { ascending: false }),
  ]);
  const gains = new Map<string, number>(), N = 4000;
  for (let i = 0; i < N; i++) { let g = "", t = -1; for (const e of liste) { const v = tirage(e.b); if (v > t) { t = v; g = e.id; } } gains.set(g, (gains.get(g) || 0) + 1); }
  const semaine = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const somme = (id: string, canal: string, k: "vus" | "clics", depuis = "") => (st || []).filter((l) => l.fiche_id === id && l.canal === canal && (!depuis || l.jour >= depuis)).reduce((a, l) => a + (+l[k] || 0), 0);
  const interviews = liste.map((e) => {
    const abos = (cv || []).filter((c) => c.fiche_id === e.id);
    return { id: e.id, nom: e.nom, photo: e.photo, titre: e.titre, url: e.url, rayon: e.rayon || "", le: e.le,
      vus: somme(e.id, "site", "vus"), clics: somme(e.id, "site", "clics"), vus_7j: somme(e.id, "site", "vus", semaine),
      vus_brief: somme(e.id, "brief", "vus"), clics_brief: somme(e.id, "brief", "clics"), abos: abos.length, mrr: abos.reduce((a, c) => a + (+c.mrr || 0), 0),
      chance: Math.round(1000 * (gains.get(e.id) || 0) / N) / 10 };
  }).sort((x, y) => y.chance - x.chance);
  const noms = new Map(liste.map((e) => [e.id, e.nom]));
  const totaux = interviews.reduce((a, i) => ({ vus: a.vus + i.vus, clics: a.clics + i.clics, clics_brief: a.clics_brief + i.clics_brief, abos: a.abos + i.abos }), { vus: 0, clics: 0, clics_brief: 0, abos: 0 });
  const maj = (st || []).reduce((m, l) => (String(l.maj) > m ? String(l.maj) : m), "");
  return { interviews, totaux, maj: maj || null, abonnements: (cv || []).slice(0, 15).map((c) => ({ nom: noms.get(c.fiche_id) || "", canal: c.canal, le: c.le, mrr: c.mrr })) };
}
// Rayons de pages du site (chemins « /slug ») d'après les tags de leurs articles dans Ghost.
async function rayonsDesPages(chemins: string[]): Promise<string[]> {
  const slugs = [...new Set(chemins.map((c) => String(c || "").split("/").filter(Boolean).pop() || "").filter((x) => /^[a-z0-9-]{1,190}$/.test(x)))].slice(0, 30);
  if (!slugs.length) return [];
  const base = (env("GHOST_ADMIN_API_URL") || "https://the-last-journal.ghost.io").replace(/\/+$/g, "");
  const u = base + "/ghost/api/admin/posts/?fields=id,slug&include=tags&limit=50&filter=" + encodeURIComponent("slug:[" + slugs.join(",") + "]");
  const r = await fetch(u, { headers: { Authorization: "Ghost " + await ghostJwt(), "Accept-Version": "v5.0" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) return [];
  // deno-lint-ignore no-explicit-any
  return rayonsDeTags(((await r.json()).posts || []).flatMap((p: any) => (p.tags || []).map((t: any) => String(t.slug || ""))));
}

// deno-lint-ignore no-explicit-any
async function historique(f: any, texte: string, par: string) {
  const h = pj(f.historique) || []; h.push({ t: new Date().toISOString(), e: texte, par });
  await db.from("wl_fiches").update({ historique: JSON.stringify(h.slice(-60)) }).eq("fiche_id", f.fiche_id);
}
// Textes de l'encart : citation mot pour mot (publié, répondu ou passages proposés), fonction courte.
// deno-lint-ignore no-explicit-any
async function textesValides(f: any, citation: string, fonction: string, question = ""): Promise<{ ok: boolean; why?: string; citation?: string; fonction?: string; question?: string; rapporte?: boolean }> {
  const c = propre(citation), fo = propre(fonction);
  const q = questionValable(question);
  if (!q.ok) return { ok: false, why: q.why };
  if (c.length > CIT_MAX) return { ok: false, why: "citation trop longue pour un encart (" + c.length + " caractères, " + CIT_MAX + " au plus)" };
  if (fo.length > FONCTION_MAX) return { ok: false, why: "fonction trop longue (" + FONCTION_MAX + " caractères au plus)" };
  const { data: c0 } = await db.from("wl_citations").select("props").eq("fiche_id", f.fiche_id).limit(1);
  // deno-lint-ignore no-explicit-any
  const props = ((c0 && c0[0] && c0[0].props) || []).map((x: any) => [x.texte, x.intro, x.citation, x.encart_citation].filter(Boolean).join(" "));
  const publie = [String(f.citation || ""), ...props];
  // Entre guillemets seulement ses mots exacts : un passage publié entre « », ou sa réponse écrite. Une phrase publiée au style
  // indirect (« Selon lui, … ») reste possible, mot pour mot, mais l'encart l'affiche sans guillemets (propos rapportés).
  if (!c) return { ok: true, citation: c, fonction: fo, question: q.question || "", rapporte: false };
  if (estMotPourMot(c, [...extraits(publie.join("\n")), String(f.reponse || "")])) return { ok: true, citation: c, fonction: fo, question: q.question || "", rapporte: false };
  if (estMotPourMot(c, publie)) return { ok: true, citation: c, fonction: fo, question: q.question || "", rapporte: true };
  return { ok: false, why: "la citation doit reprendre mot pour mot un passage publié ou de sa réponse : choisissez-la dans la liste, puis coupez-la sans changer les mots. Pour retirer un bout, mettez […] à sa place (chaque morceau gardé fait au moins 12 caractères)" };
}

Deno.serve(async (req) => {
  const h = { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  const out = (v: unknown, s = 200, cache = "") => new Response(JSON.stringify(v), { status: s, headers: cache ? { ...h, "Cache-Control": cache } : h });
  try {
    if (req.method === "GET") {
      const q = new URL(req.url).searchParams;
      if (q.get("rendu") === "mail") {
        const ref = String(q.get("ref") || "brief-interview").replace(/[^a-z0-9-]/gi, "").slice(0, 40) || "brief-interview";
        return out({ ok: true, encart: await encartMail(String(q.get("exclure") || "").split("|").slice(0, 30), ref) });
      }
      return out({ ok: true, encarts: await encarts(), rayons: rayonsTags() }, 200, "public, max-age=300");
    }
    if (req.method !== "POST") return out({ ok: false, why: "method" }, 405);
    // deno-lint-ignore no-explicit-any
    let b: any; try { b = await req.json(); } catch { return out({ ok: false, why: "bad_json" }, 400); }
    if (b.action === "encarts" && !b.token) return out({ ok: true, encarts: await encarts(), rayons: rayonsTags() });
    // Signal du site (01/12/2026), envoyé en arrière-plan par encarts/articles.js, lecteurs non abonnés seulement :
    // { action: "stat", t: "vu" (encart vu à moitié pendant 1 s) | "clic", id: fiche }. Seulement une interview de la liste publique.
    if (b.action === "stat") {
      const id = String(b.id || ""), t = String(b.t || "");
      if (!/^(vu|clic)$/.test(t) || !(await encarts()).some((e) => e.id === id)) return out({ ok: false, why: "stat" }, 400);
      const { error } = await db.rpc("wl_encart_compter", { p_fiche: id, p_canal: "site", p_vus: t === "vu" ? 1 : 0, p_clics: t === "clic" ? 1 : 0 });
      return out({ ok: !error });
    }
    // Relevé (pg_cron « writinglab-encarts-releve », secret wl_reglages encarts_cron_secret) : clics et ouvertures des briefs, abonnements.
    if (b.action === "stats_maj") {
      const { data: sc } = await db.from("wl_reglages").select("valeur").eq("cle", "encarts_cron_secret").limit(1);
      const attendu = String((sc && sc[0] && sc[0].valeur) || "");
      if (!attendu || String(b.secret || "") !== attendu) return out({ ok: false, why: "secret" }, 401);
      return out({ ok: true, ...(await releverStats(Math.min(Math.max(+b.jours || 5, 1), 60))) });
    }

    const me = await membre(String(b.token || "")).catch(() => null);
    if (!me) return out({ ok: false, why: "accès réservé à l’équipe" }, 401);
    if (b.action === "encarts") return out({ ok: true, encarts: await encarts(true) });
    // Bilan des encarts (01/12/2026, bureau du rédacteur en chef) : affichages, clics, abonnements et chances d'être choisie.
    if (b.action === "bilan") {
      if (!me.chef) return out({ ok: false, why: "réservé au rédacteur en chef" }, 403);
      return out({ ok: true, ...(await bilan()) });
    }

    // image : indépendante d'une fiche (aperçu avant validation)
    if (b.action === "image") {
      const src = b.data ? depuisData(String(b.data)) : await telecharger(String(b.url || ""));
      const visage = await situerVisage(src.type, src.octets, me.id);
      return out({ ok: true, data: b.data ? null : "data:" + src.type + ";base64," + b64(src.octets), type: src.type, octets: src.octets.length, visage });
    }

    const { data: f0 } = await db.from("wl_fiches").select("fiche_id,article_id,article_titre,redacteur,statut,contact_nom,contact_role,contact_institution,langue,questions,reponse,citation,historique").eq("fiche_id", String(b.fiche_id || "")).limit(1);
    const f = f0 && f0[0];
    if (!f) return out({ ok: false, why: "fiche introuvable" }, 404);
    const peut = me.chef || f.redacteur === me.id;
    // Rayons choisis par la journaliste ; à défaut, proposés par l'IA (jamais bloquant : sans rayon, classés plus tard en tâche de fond).
    // deno-lint-ignore no-explicit-any
    const rayonsChoisis = async (b: any, t: any, avant: any) => {
      const r = rayonValable(b.rayon), r2 = rayonValable(b.rayon2);
      if (!r && avant && avant.rayon) return {}; // rien de choisi : on garde le rayon déjà enregistré
      if (r) return { rayon: r, rayon2: r2 && r2 !== r ? r2 : null, rayon_par: b.rayon_ia === r && (b.rayon2_ia || "") === (r2 || "") ? "ia" : me.id };
      const p = await proposerRayons(f, { question: t.question || "", citation: t.citation || "" }, me.id);
      return p ? { rayon: p.rayon, rayon2: p.rayon2 || null, rayon_par: "ia" } : {};
    };
    const lire = async () => { const { data } = await db.from("wl_portraits").select("*").eq("fiche_id", f.fiche_id).limit(1); return (data && data[0]) || null; };

    if (b.action === "lire") {
      const { data: c0 } = await db.from("wl_citations").select("props").eq("fiche_id", f.fiche_id).limit(1);
      // deno-lint-ignore no-explicit-any
      const props = ((c0 && c0[0] && c0[0].props) || []).map((x: any) => String(x.texte || [x.intro, x.citation].filter(Boolean).join(" "))).join("\n");
      const liste = extraits(String(f.citation || "") + "\n" + props);
      const rapportes = liste.length ? [] : phrases(String(f.citation || "") + "\n" + props).slice(0, 12);
      let article = null;
      try { const a = (await articlesGhost([String(f.article_id || "")])).get(String(f.article_id || "")); if (a) article = { publie: a.status === "published", premium: a.visibility === "paid" || a.visibility === "tiers", url: a.url || "", titre: a.title || "" }; } catch (_) { /* info facultative */ }
      return out({ ok: true, portrait: await lire(), peut, extraits: liste, rapportes, fonction_defaut: fonctionDefaut(String(f.contact_role || ""), String(f.contact_institution || "")), insere: f.statut === "inséré", article, cit_max: CIT_MAX, fonction_max: FONCTION_MAX,
        questions: questionsDeFiche(String(f.questions || "")), francais: String(f.langue || "fr") === "fr", question_max: QUESTION_MAX, rayons: RAYONS.map((r) => ({ id: r.id, nom: r.nom })) });
    }
    if (!peut) return out({ ok: false, why: "seule la rédactrice de cette fiche (ou le rédacteur en chef) peut gérer sa photo" }, 403);

    // ✂️ Coupes proposées (28/11/2026, Jonathan) : pour chaque passage, une version arrêtée juste avant l'information attendue, terminée
    // par […], pour donner envie de lire la suite. Claude propose ; seules les coupes fidèles mot pour mot sont gardées (portrait.ts).
    if (b.action === "accroches") {
      const { data: c0 } = await db.from("wl_citations").select("props").eq("fiche_id", f.fiche_id).limit(1);
      // deno-lint-ignore no-explicit-any
      const props = ((c0 && c0[0] && c0[0].props) || []).map((x: any) => String(x.texte || [x.intro, x.citation].filter(Boolean).join(" "))).join("\n");
      const directes = extraits(String(f.citation || "") + "\n" + props);
      const rapporte = !directes.length; // entretien publié au style indirect : on coupe les phrases publiées, affichées sans guillemets
      const liste = (rapporte ? phrases(String(f.citation || "") + "\n" + props) : directes).slice(0, rapporte ? 12 : 8);
      if (!liste.length) return out({ ok: true, coupes: [], rayons: await proposerRayons(f, {}, me.id) });
      const questions = questionsDeFiche(String(f.questions || "")), francais = String(f.langue || "fr") === "fr";
      const consigne = "Tu prépares l'accroche d'un encart publicitaire qui met en avant l'interview d'un chercheur, pour donner envie de s'abonner et de lire l'enquête où elle se trouve.\n" +
        "L'encart montre une question que Posthumain lui a posée, puis le début de sa réponse, coupé au moment où le lecteur a le plus envie de lire la suite.\n" +
        "Chercheur : " + String(f.contact_nom || "") + "\nEnquête : " + String(f.article_titre || "") + "\n\n" +
        (rapporte ? "Cet entretien a été publié au style indirect (propos rapportés). Voici les phrases publiées, numérotées ; certaines ne rapportent pas ses propos (présentation, contexte) : ignore-les.\n" : "Voici des passages de ce qu'il a dit, numérotés :\n") +
        liste.map((t, i) => (i + 1) + ". " + t).join("\n") + "\n\n" +
        (questions.length ? "Questions que Posthumain lui a envoyées, numérotées :\n" + questions.map((t, i) => "Q" + (i + 1) + ". " + t).join("\n") + "\n\n" +
          "Pour CHAQUE passage, indique dans « q » le numéro de la question à laquelle il répond (0 si aucune ne correspond clairement : ne devine pas).\n\n" +
          "Pour CHAQUE question, écris aussi (outil, liste « questions ») sa version d'encart, EN FRANÇAIS : celle que le lecteur lira en gros au-dessus de la réponse." +
          (francais ? "" : " Les questions ont été envoyées en anglais.") + " Une question qui donne envie de connaître la réponse :\n" +
          "- courte : 90 caractères au plus, idéalement moins de 70 ; une seule question, terminée par « ? » ;\n" +
          "- concrète et tournée vers le lecteur (sa facture, ses données, sa santé, son travail) quand le sujet s'y prête, sans jargon ni sigle obscur ;\n" +
          "- FIDÈLE à ce qui a été demandé : même sujet, même sens ; n'ajoute aucune affirmation, aucun chiffre ni aucun présupposé absent de la question posée, et n'annonce pas la réponse.\n\n" : "") +
        "Pour chaque passage, propose UNE version coupée, AU BORD DE LA RÉVÉLATION : laisse le chercheur entrer dans sa réponse (poser le cadre, écarter une fausse piste, donner un premier élément) puis arrête-toi juste avant l'élément le plus fort ou le plus surprenant — le chiffre clé, le mot qui tranche, la conclusion, le conseil décisif. Le lecteur doit sentir que la réponse arrive et vouloir savoir laquelle. " +
        "Deux échecs à éviter : couper trop tôt (une phrase d'introduction vide, qui n'annonce rien : le lecteur ne voit pas ce qu'il rate) et couper trop tard (l'essentiel est déjà livré : plus besoin de s'abonner). Le meilleur endroit est souvent au milieu d'une phrase qui annonce sa chute, juste avant cette chute. Termine par « […] ».\n" +
        "Règles strictes :\n- les mots sont repris exactement, dans l'ordre, sans rien ajouter ni reformuler (même ponctuation, mêmes guillemets) ;\n" +
        "- tu peux commencer au début d'une phrase située plus loin dans le passage ;\n" +
        "- la coupe tombe à un endroit naturel (après une virgule, deux-points, un verbe, « que », « car »…) et la partie gardée se lit seule ;\n" +
        "- ne fais jamais dire au chercheur autre chose que ce qu'il dit : ne coupe pas une négation ou une nuance dont l'absence changerait le sens ;\n" +
        "- entre 60 et 220 caractères ;\n- si un passage ne se prête pas à une coupe, renvoie-le quand même avec « q », sans « texte ».";
      const rayonsP = proposerRayons(f, {}, me.id); // en parallèle des coupes : le rayon proposé pré-coche le choix de la journaliste
      const j = await claude({ model: MODELE_RECHERCHE, max_tokens: 8000, // ce modèle réfléchit avant de répondre : la réflexion compte dans max_tokens
        tools: [{ name: "coupes", description: "Renvoie, pour chaque passage, la question à laquelle il répond et sa version coupée, et pour chaque question sa version d'encart.", input_schema: { type: "object", required: ["coupes"], properties: {
          coupes: { type: "array", items: { type: "object", required: ["n"], properties: { n: { type: "integer", description: "numéro du passage" }, texte: { type: "string", description: "le passage coupé, terminé par […] (absent si le passage ne se prête pas à une coupe)" },
            q: { type: "integer", description: "numéro de la question à laquelle le passage répond, 0 si aucune" } } } },
          questions: { type: "array", items: { type: "object", required: ["q", "encart"], properties: { q: { type: "integer", description: "numéro de la question" }, encart: { type: "string", description: "version d'encart en français : courte, percutante, fidèle, terminée par ?" } } } } } } }],
        messages: [{ role: "user", content: consigne + "\nRéponds uniquement en appelant l'outil « coupes »." }] }, me.id, "portrait_coupes"); // outil proposé, pas imposé : ce modèle refuse un outil imposé
      // deno-lint-ignore no-explicit-any
      const outil = (j.content || []).find((c: any) => c.type === "tool_use");
      // deno-lint-ignore no-explicit-any
      let propositions: any[] = (outil && outil.input && outil.input.coupes) || [];
      if (!propositions.length) { try { const m = String(j.texte || "").match(/\{[\s\S]*\}/); propositions = (m && JSON.parse(m[0]).coupes) || []; } catch (_) { propositions = []; } }
      const coupes: { n: number; texte: string; question: string }[] = [];
      const ecartees: string[] = [];
      const questionsPassages: string[] = liste.map(() => ""); // question (validée) à laquelle répond chaque passage complet
      // Version d'encart de chaque question (courte, en français) ; à défaut la question envoyée, que la journaliste raccourcira.
      // Les passages qui répondent à la même question se rangent ensemble sous cette version.
      // deno-lint-ignore no-explicit-any
      const proposees: any[] = (outil && outil.input && Array.isArray(outil.input.questions)) ? outil.input.questions : [];
      const traductions: string[] = questions.map((qo, k) => {
        const p = proposees.find((x) => Number(x && x.q) === k + 1), v = p ? questionValable(String(p.encart || "")) : { ok: false };
        return v.ok && v.question ? String(v.question) : qo;
      });
      // deno-lint-ignore no-explicit-any
      for (const c of propositions as any[]) {
        const n = Number(c && c.n) - 1; if (!(n >= 0 && n < liste.length)) continue;
        const k = Number(c && c.q) - 1, question = k >= 0 && k < questions.length ? traductions[k] : "";
        if (question && !questionsPassages[n]) questionsPassages[n] = question;
        if (!c || !c.texte) continue;
        const t = coupeValable(String(c.texte || ""), liste[n], CIT_MAX);
        if (t && !coupes.some((x) => x.texte === t)) coupes.push({ n, texte: t, question });
        else if (!t) ecartees.push(String(c.texte || "").slice(0, 240));
      }
      // proposees / ecartees : pour comprendre, côté équipe, pourquoi une coupe n'est pas montrée (infidèle, trop longue, sans […]).
      // deno-lint-ignore no-explicit-any
      const forme = { arret: j.stop_reason, blocs: (j.content || []).map((c: any) => c.type).join(","), texte: String(j.texte || "").slice(0, 300), entree: outil ? JSON.stringify(outil.input).slice(0, 300) : "" };
      return out({ ok: true, rayons: await rayonsP, rapporte, questions_fr: traductions, questions_envoyees: questions, coupes, passages: liste.map((texte, n) => ({ texte, question: questionsPassages[n] })), proposees: propositions.length, ecartees: ecartees.slice(0, 5), ...(propositions.length ? {} : { forme }) });
    }
    if (b.action === "chercher") {
      if (!String(f.contact_nom || "").trim()) return out({ ok: false, why: "la fiche n’a pas de nom de contact" });
      const r = await chercher(f, me.id);
      return out({ ok: true, ...r });
    }
    if (b.action === "enregistrer") {
      const m = String(b.image || "").match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return out({ ok: false, why: "image finale illisible" });
      const octets = Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
      if (octets.length > FINALE_MAX || octets.length < 3000) return out({ ok: false, why: "image finale hors gabarit" });
      const t = await textesValides(f, String(b.citation_courte || ""), String(b.fonction || ""), String(b.question || ""));
      if (!t.ok) return out({ ok: false, why: t.why });
      const avant = await lire();
      const ry = await rayonsChoisis(b, t, avant);
      const chemin = f.fiche_id.replace(/[^a-zA-Z0-9_-]/g, "") + "-" + Date.now().toString(36) + ".jpg";
      const up = await db.storage.from(BUCKET).upload(chemin, octets, { contentType: "image/jpeg", cacheControl: "3600", upsert: false });
      if (up.error) throw new Error("rangement de l’image : " + up.error.message);
      const url = db.storage.from(BUCKET).getPublicUrl(chemin).data.publicUrl;
      const src = adresseSure(String(b.source_url || "")), page = adresseSure(String(b.source_page || ""));
      const now = new Date().toISOString();
      const { data, error } = await db.from("wl_portraits").upsert({ fiche_id: f.fiche_id, statut: "validee", photo_url: url, photo_chemin: chemin, source_url: src ? src.toString().slice(0, 1000) : (b.source_url === "fichier" ? "fichier" : null),
        source_page: page ? page.toString().slice(0, 1000) : null, citation_courte: t.citation || null, fonction: t.fonction || null, question: t.question || null, rapporte: !!t.rapporte, ...ry, validee_par: me.id, validee_le: now, retiree_par: null, retiree_le: null, retrait_motif: null, updated_at: now }, { onConflict: "fiche_id" }).select("*");
      if (error) throw error;
      if (avant && avant.photo_chemin && avant.photo_chemin !== chemin) await db.storage.from(BUCKET).remove([avant.photo_chemin]).catch(() => null);
      await historique(f, "photo validée pour l’encart interview" + (src ? " (source : " + src.hostname + ")" : ""), me.id);
      encartsCache = null;
      // 🪙 Pièce de la photo (une fois par fiche, calculée par wl-db comme toutes les pièces) : jamais bloquante.
      let pieces = 0;
      try {
        const r = await fetch(env("SUPABASE_URL") + "/functions/v1/wl-db", { method: "POST", signal: AbortSignal.timeout(12000), headers: { "Content-Type": "application/json", "x-tv-secret": env("TV_ADMIN_SECRET") },
          body: JSON.stringify({ action: "piece_photo", fiche_id: f.fiche_id, membre: me.id }) });
        const j = await r.json().catch(() => null);
        pieces = Number((Array.isArray(j) ? j[0] : j)?.pieces || 0);
      } catch (_) { /* la photo est enregistrée même si la pièce n'a pas pu être comptée */ }
      return out({ ok: true, portrait: data && data[0], peut, pieces });
    }
    if (b.action === "texte") {
      const p = await lire(); if (!p || p.statut !== "validee") return out({ ok: false, why: "pas de photo validée pour cette fiche" });
      const t = await textesValides(f, String(b.citation_courte || ""), String(b.fonction || ""), String(b.question || ""));
      if (!t.ok) return out({ ok: false, why: t.why });
      const ry = await rayonsChoisis(b, t, p);
      const { data, error } = await db.from("wl_portraits").update({ citation_courte: t.citation || null, fonction: t.fonction || null, question: t.question || null, rapporte: !!t.rapporte, ...ry, updated_at: new Date().toISOString() }).eq("fiche_id", f.fiche_id).select("*");
      if (error) throw error;
      encartsCache = null;
      return out({ ok: true, portrait: data && data[0], peut });
    }
    if (b.action === "retirer") {
      const p = await lire(); if (!p) return out({ ok: false, why: "pas de photo pour cette fiche" });
      if (p.photo_chemin) await db.storage.from(BUCKET).remove([p.photo_chemin]).catch(() => null);
      const now = new Date().toISOString(), motif = norm(String(b.motif || "")).slice(0, 300);
      const { data, error } = await db.from("wl_portraits").update({ statut: "retiree", photo_url: null, photo_chemin: null, retiree_par: me.id, retiree_le: now, retrait_motif: motif || null, updated_at: now }).eq("fiche_id", f.fiche_id).select("*");
      if (error) throw error;
      await historique(f, "photo retirée de l’encart interview" + (motif ? " (" + motif + ")" : ""), me.id);
      encartsCache = null;
      return out({ ok: true, portrait: data && data[0], peut });
    }
    return out({ ok: false, why: "action inconnue" }, 400);
  } catch (e) {
    return out({ ok: false, why: String((e as Error).message || e).slice(0, 300) }, 200);
  }
});
