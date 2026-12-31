// Writinglab — wl-relecture : « Le Correcteur » (24/10/2026). Reprend dans le lab la relecture du lundi de Jonathan (tâche planifiée
// « Correction des articles Posthumain du lundi » avec le skill posthumain-revision:revise-article) : correction complète, puis audit
// de chaque source, puis audit de chaque graphique. Rien n'est écrit dans Ghost sans validation : le rédacteur en chef voit chaque
// correction (avant / après, raison, source) et pousse celles qu'il garde (une par une, tout l'article, ou plusieurs articles d'un coup).
//
// Chaîne :
//  - lancer { post_id } (rédacteur en chef) ou relecture automatique (réglage relecture_auto : jours, heure ; brouillons créés le jour
//    même, dans les 4 heures qui suivent l'heure réglée) → article Ghost lu en Lexical et découpé en blocs (blocs.ts) → une requête
//    Claude (claude-opus-5-5, effort élevé, web_search + web_fetch, graphiques joints en images) envoyée en TRAITEMENT PAR LOT
//    (Message Batches : moitié prix, aucune limite de durée pour la fonction).
//  - tic (pg_cron toutes les 2 minutes, secret relecture_cron_secret de wl_reglages) : lit les lots terminés, reprend un tour
//    interrompu (pause_turn), enregistre le résultat (statut « prete ») et prévient le rédacteur en chef (notification).
//  - Liens (08/12/2026, liens.ts) : au lancement, le lab ouvre lui-même chaque lien de source (Supabase, Europe, sans cache, sans IA) ;
//    les liens morts ou en panne sont signalés au Correcteur (qui propose un remplaçant) et dans l'écran de validation. Jamais bloquant.
//    Diagnostic gratuit (secret du tic) : action diag_liens { post_id }.
//  - valider { id, corrections, insertions, titre, extrait, meta_title, meta_description } : applique les corrections choisies au
//    Lexical ACTUEL du brouillon (un bloc modifié entre-temps n'est pas écrasé) et l'enregistre dans Ghost (statut inchangé : brouillon).
//    Aucun HTML n'est envoyé à Ghost : les encarts d'abonnement, cartes d'amorce, vidéo et graphiques repartent tels quels.
// Graphiques (24/10/2026, demande de Jonathan) : un graphique jugé « faute » est refait AUTOMATIQUEMENT (skill generate-charts de
// l'Usine, skill_01LUtaUvooE33Y3ptMEGKduQ, exécution de code, traitement par lot) ; une « imprécision » propose un bouton « Faire refaire ».
// L'image refaite est téléversée dans Ghost puis proposée en avant / après : elle ne remplace l'image d'origine (même carte, même
// place) qu'après validation. État dans la colonne graphes.
// Le texte du skill (SKILL.md + references/revision-guide.md, dépôt privé trustmedias/claude-posthumain-article-corrector) et les
// consignes du lundi sont dans wl_reglages (relecture_skill, relecture_guide, relecture_lundi, relecture_skill_version) : jamais dans
// ce dépôt public. Ils sont recopiés AUTOMATIQUEMENT à chaque fusion sur main du dépôt du skill (GitHub Action, action skill_maj).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { equipe, parEmail, parId, type Membre } from "./equipe.ts";
import { contexteKb } from "./kb.ts";
import { blocsPayants, extraitGuide, marquerCoupure, messageConversion, normaliserCoupure, OUTIL_CONVERSION, poserCoupure, raisonRefus, systemeConversion } from "./premium.ts";
import { appliquer, blocPourIA, type Bloc, court, dimensionsImage, extraireBlocs, lireReponseLegende, normaliserCorrections, OUTIL_LEGENDE, remplacerImage, remplacerLegende } from "./blocs.ts";
import { estProbleme, estTropLong, type Lien, nbPdfOuverts, NOTE_SANS_PDF, noteLiensPourIA, notePdfPourIA, REGLE_PDF, urlsSources, verdictsLiens, verifierLiens } from "./liens.ts";
import { bilan, changementsHumains, changementsIA, mapperVerdict, messageJuge, messageJugeDuel, nbChangementsJournaliste, type Ordre, OUTIL_VERDICT, type Revision, systemeJuge, textesDe } from "./comparaison.ts";

const env = (k: string) => (Deno.env.get(k) || "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const SITE = "https://posthumain.com";
const ORIGINES = ["https://posthumain.com", "https://www.posthumain.com"];
const MODELE = "claude-opus-5-5";
// 21/12/2026 (Jonathan : Opus 5.6 pour vérifier les faits, croiser les sources et retirer les tics d'IA ; « j'ai pas envie d'augmenter
// les coûts ») : le modèle de la RELECTURE se règle sans redéploiement (wl_reglages, clé « relecture_modele » ; absente ou inconnue =
// MODELE). Il est noté dans meta.modele au lancement : une relecture garde le même modèle jusqu'au bout, même si le réglage change
// entre deux tours (un bloc de réflexion d'Opus 5.6 n'est pas relu par un autre modèle). Même tarif pour les deux (4 $ / 20 $).
// Conversion en actu premium, juge des comparaisons, légendes et graphiques : inchangés (MODELE).
const MODELES_RELECTURE = ["claude-opus-5-5", "claude-opus-5-6"];
const modeleValide = (m: unknown) => (MODELES_RELECTURE.includes(String(m || "")) ? String(m) : "");
async function modeleRelecture() { try { return modeleValide(await reglage("relecture_modele")) || MODELE; } catch (_) { return MODELE; } }
// Plafond de recherches web d'une relecture (réglage « relecture_recherches », 1 à 15 ; absent = 15, la valeur d'origine). Essai du
// 21/12/2026 sur le même brouillon : Opus 5.5 a fait 4 recherches (1,50 €), Opus 5.6 les 15 permises (1,80 €) : il cherche plus, comme
// le dit sa documentation, et chaque recherche coûte son prix plus le texte des résultats. Noté dans meta.recherches comme le modèle.
const RECHERCHES_MAX = 15;
const recherchesValides = (n: unknown) => { const v = Math.round(Number(n)); return v >= 1 && v <= RECHERCHES_MAX ? v : 0; };
// 22/12/2026 (Jonathan : « ça dépend de la longueur » ; « un plafond à 7 pour les actus et 11 pour les premiums ») : une enquête premium
// (tag « premium ») a son propre plafond, « relecture_recherches_premium » ; absent, elle suit celui des autres articles. Sur 45
// relectures, Opus 5.5 faisait 5 recherches en moyenne, 10 au plus, et plus de 6 une fois sur quatre.
async function recherchesRelecture(premium = false) {
  try { return (premium ? recherchesValides(await reglage("relecture_recherches_premium")) : 0) || recherchesValides(await reglage("relecture_recherches")) || RECHERCHES_MAX; } catch (_) { return RECHERCHES_MAX; }
}
// deno-lint-ignore no-explicit-any
const estEnquetePremium = (p: any) => (p?.tags || []).some((t: any) => String(t?.slug) === "premium");
// Graphiques refaits : Opus 5.5. Un graphique refait relit 230 000 à 410 000 jetons (boucle skill + exécution de code) pour en écrire
// 2 000 à 3 000 : environ 1,40 €. Sonnet 5.5 essayé le 26/11/2026 (0,19 €, 93 000 jetons) et REFUSÉ par Jonathan le jour même : étiquette
// « 1,9 millions » (valeur et unité collées sans accord) et échelle moins bien calée que la version d'Opus. Ne pas rebasculer sans nouvel essai
// comparé à l'œil (action essai_graphique sur une relecture d'essai).
const MODELE_GRAPHIQUE = "claude-opus-5-5";   // jamais le modèle réglable de la relecture : voir ci-dessus
const TARIF_LOT = { in: 2, out: 10, cw: 2.5, cr: 0.1, web: 0.01 }; // USD par million : moitié du tarif d'Opus 5.5 (4 $ / 20 $, cache 5 $ / 0,20 $) en traitement par lot ; recherche web 10 $ / 1000. Corrigé le 25/11/2026 : c'était encore le tarif d'Opus 4.8, les coûts affichés étaient surestimés d'environ 20 %.
const ghostUrl = () => (env("GHOST_ADMIN_API_URL") || "https://the-last-journal.ghost.io").replace(/\/+$/g, "");
const txt = (v: unknown, max: number) => String(v ?? "").slice(0, max);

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
// 31/12/2026 (Jonathan : Vega « doit reprendre les fonctions du Writing Lab qu'il va commander ») : Vega, son assistant sur os.posthumain.com, transmet ses ordres au
// Correcteur au lieu de les recopier. Elle envoie la connexion Supabase de Jonathan (b.vega) et la base dit elle-même si c'est bien le
// rédacteur en chef (fonction vega_chief) : aucune clé de plus. Seuls les gestes ci-dessous passent par là, aucun réglage.
const GESTES_VEGA = ["porte", "valider", "refaire_graphique", "appliquer_graphique", "proposer_legende", "appliquer_legende"];
async function chefParVega(jeton: string, action: string): Promise<Membre | null> {
  if (!GESTES_VEGA.includes(action) || jeton.split(".").length !== 3) return null;
  const r = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/vega_chief", { method: "POST", signal: AbortSignal.timeout(6000), headers: { apikey: env("SUPABASE_ANON_KEY"), Authorization: "Bearer " + jeton, "Content-Type": "application/json" }, body: "{}" });
  if (!r.ok) return null;
  const id = await r.json();
  const m = typeof id === "string" && id ? await parId(db, id) : null;
  return m?.chef ? m : null;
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
const CHAMPS = "id,uuid,title,slug,status,visibility,updated_at,created_at,custom_excerpt,meta_title,meta_description,og_title,twitter_title,url,email_only,feature_image";
// deno-lint-ignore no-explicit-any
async function lirePost(id: string): Promise<any> {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Error("identifiant d’article invalide");
  const p = (await ghost(`posts/${id}/?formats=lexical&include=tags,authors&fields=${CHAMPS},lexical`)).posts?.[0];
  if (!p) throw new Error("article introuvable dans Ghost");
  return p;
}
const minuitZurich = () => {
  const now = new Date();
  const d = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const off = (new Date(now.toLocaleString("en-US", { timeZone: "Europe/Zurich" })).getTime() - new Date(now.toLocaleString("en-US", { timeZone: "UTC" })).getTime()) / 60000;
  return new Date(Date.parse(d + "T00:00:00Z") - off * 60000).toISOString();
};
const zurich = () => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value])); return { jour: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), min: Number(p.hour) * 60 + Number(p.minute) }; };

// ---------- Réglages, notifications ----------
async function reglage(cle: string) { const { data } = await db.from("wl_reglages").select("valeur").eq("cle", cle).limit(1); return String((data && data[0] && data[0].valeur) || ""); }
async function ecrireReglage(cle: string, valeur: string) { await db.from("wl_reglages").upsert({ cle, valeur, updated_at: new Date().toISOString() }, { onConflict: "cle" }); }
// journalistes (26/11/2026) : jours dont les relectures sont AUSSI validées par les journalistes (vide = rédacteur en chef seul, comme avant)
type Auto = { actif: boolean; jours: number[]; heure: string; journalistes: number[] };
async function lireAuto(): Promise<Auto> {
  let o: Partial<Auto> = {}; try { o = JSON.parse(await reglage("relecture_auto") || "{}"); } catch { o = {}; }
  const jours = (Array.isArray(o.jours) ? o.jours : [1]).map(Number).filter((x) => x >= 0 && x <= 6);
  const journalistes = (Array.isArray(o.journalistes) ? o.journalistes : []).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6);
  return { actif: o.actif !== false, jours: [...new Set(jours)].sort(), heure: /^\d{2}:\d{2}$/.test(String(o.heure)) ? String(o.heure) : "13:00", journalistes: [...new Set(journalistes)].sort() };
}
async function chefsIds(): Promise<string[]> {
  const { data } = await db.from("wl_equipe").select("id").eq("role", "chef").eq("actif", true);
  const l = (data || []).map((x: { id: string }) => String(x.id)); return l.length ? l : ["jonathan"];
}
// Validation par les journalistes (26/11/2026, Jonathan) : une relecture leur est ouverte quand elle a été lancée un des jours cochés
// (heure de Zurich) ; jamais une conversion en actu premium ni un essai. Mêmes écrans que le rédacteur en chef pour ces relectures-là :
// liste, détail, validation, graphiques. Tout le reste (lancer, écarter, réglages, coûts, comparaisons) reste au rédacteur en chef.
// 21/12/2026 : une enquête premium (tag Ghost « premium », noté dans meta.premium au lancement) leur est ouverte QUEL QUE SOIT le jour :
// celle de la semaine est rédigée et relue le lundi, jour réservé au chef pour les actus, et la journaliste ne la voyait donc jamais.
const jourZurichDe = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? -1 : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", weekday: "short" }).format(d)); };
// deno-lint-ignore no-explicit-any
const pourJournaliste = (row: any, jours: number[]) => !!row && row?.meta?.mode !== "actu_premium" && !row?.meta?.essai && jours.length > 0 && (row?.meta?.premium === true || jours.includes(jourZurichDe(String(row.created_at || ""))));
async function pushValideurs(id: number, title: string, message: string) {
  try {
    const to = await chefsIds();
    const jours = (await lireAuto()).journalistes;
    if (jours.length) {
      const { data } = await db.from("wl_relectures").select("created_at,meta").eq("id", id).limit(1);
      if (pourJournaliste(data && data[0], jours)) {
        const { data: eq } = await db.from("wl_equipe").select("id,role,actif,test").neq("role", "chef");
        for (const m of eq || []) if (m.actif !== false && !m.test && !to.includes(String(m.id))) to.push(String(m.id));
      }
    }
    await fetch(env("SUPABASE_URL") + "/functions/v1/wl-db", { method: "POST", signal: AbortSignal.timeout(15000), headers: { "Content-Type": "application/json", "x-tv-secret": env("TV_ADMIN_SECRET") },
      body: JSON.stringify({ action: "push", to, title, message, ancre: "relecture-" + id }) }); // ouvre directement cette relecture (25/12/2026)
  } catch (_) { /* notification facultative */ }
}
async function pushChefs(title: string, message: string) {
  try {
    await fetch(env("SUPABASE_URL") + "/functions/v1/wl-db", { method: "POST", signal: AbortSignal.timeout(15000), headers: { "Content-Type": "application/json", "x-tv-secret": env("TV_ADMIN_SECRET") },
      body: JSON.stringify({ action: "push", to: await chefsIds(), title, message, ancre: "correcteur" }) });
  } catch (_) { /* notification facultative */ }
}

// ---------- Le Correcteur (prompt, outil de rendu) ----------
const OUTIL = {
  name: "rendre_relecture",
  description: "Rendu final de la relecture (un seul appel, à la toute fin, après la correction, l'audit des sources et l'audit des graphiques).",
  input_schema: { type: "object", required: ["resume", "corrections"], properties: {
    resume: { type: "string", description: "Bilan en 2 ou 3 phrases pour le rédacteur en chef (sur téléphone) : l'état de l'article et l'essentiel de ce qui change." },
    type_article: { type: "string", enum: ["actu", "premium"] },
    titre: { type: "object", properties: { nouveau: { type: "string", description: "Titre retenu (même angle que l'original ; vide si l'original est déjà le meilleur)." }, autres: { type: "array", items: { type: "string" }, description: "Deux autres propositions de titre." }, raison: { type: "string" } } },
    extrait: { type: "object", properties: { nouveau: { type: "string" }, raison: { type: "string" } }, description: "Sous-titre (custom_excerpt) ; vide si inchangé." },
    meta_title: { type: "object", properties: { nouveau: { type: "string" }, raison: { type: "string" } } },
    meta_description: { type: "object", properties: { nouveau: { type: "string", description: "155 caractères au plus." }, raison: { type: "string" } } },
    corrections: { type: "array", description: "Un élément par bloc modifié (toutes les corrections du bloc fusionnées), dans l'ordre de l'article.", items: { type: "object", required: ["bloc", "resume", "categories"], properties: {
      bloc: { type: "integer" }, md: { type: "string", description: "Texte COMPLET du bloc après correction (paragraphe, intertitre, citation)." },
      items: { type: "array", items: { type: "string" }, description: "Pour une liste : toutes les puces après correction." },
      html: { type: "string", description: "Pour la carte des sources uniquement : l'<ol> complète corrigée." },
      categories: { type: "array", items: { type: "string", enum: ["redaction", "anti_ia", "fact_check", "vulgarisation", "putaclic", "sommaire", "premium", "sources", "hors_france", "vitrine"] } },
      resume: { type: "string", description: "Ce qui change et pourquoi, en une phrase." }, details: { type: "array", items: { type: "string" }, description: "Chaque changement du bloc s'il y en a plusieurs (« avant » → « après » : raison)." },
      sources: { type: "array", items: { type: "string" }, description: "URL qui justifient une correction factuelle." } } } },
    insertions: { type: "array", items: { type: "object", required: ["apres", "blocs", "resume"], properties: { apres: { type: "integer", description: "Numéro du bloc après lequel insérer." },
      blocs: { type: "array", items: { type: "object", properties: { t: { type: "string", enum: ["p", "h2", "h3", "ul", "ol"] }, md: { type: "string" }, items: { type: "array", items: { type: "string" } } } } },
      categories: { type: "array", items: { type: "string" } }, resume: { type: "string" }, details: { type: "array", items: { type: "string" } } } } },
    sources_audit: { type: "array", description: "Une ligne par source de la liste (et par source ajoutée).", items: { type: "object", properties: { n: { type: "integer" }, url: { type: "string" },
      verdict: { type: "string", enum: ["ok", "corrigee", "remplacee", "ajoutee", "retiree", "inaccessible"] }, note: { type: "string", description: "La page soutient-elle la phrase, ce qu'elle dit de plus ou de contraire, titre et date exacts, ce qui a été fait." } } } },
    graphiques: { type: "array", items: { type: "object", properties: { bloc: { type: "integer" }, verdict: { type: "string", enum: ["juste", "imprecision", "faute", "non_verifie"], description: "« juste » dès que le graphique peut rester tel quel : chiffres exacts et légende fidèle. Des chiffres plus récents publiés depuis ne le rendent pas imprécis si sa période est affichée : signale-les dans la note." }, note: { type: "string", description: "Ce qui a été vérifié. Même conclusion que le verdict et a_corriger : le graphique reste, ou il change." }, a_refaire: { type: "boolean", description: "Vrai seulement pour une vraie faute (chiffre ou unité faux, source qui ne dit pas ce chiffre, graphique aberrant ou trompeur, contradiction avec le texte)." },
      a_corriger: { type: "string", description: "Pour tout graphique qui n'est pas « juste » : UNE phrase courte et directe qui dit seulement ce qu'il faut corriger (dans le graphique et/ou sa légende), sans rappeler ce qui va bien. Vide si le graphique est juste." },
      legende_corrigee: { type: "string", description: "Si la légende actuelle est fausse, imprécise, incomplète ou contredit le graphique ou sa source : la légende complète corrigée, prête à remplacer l'actuelle telle quelle (même style, avec la source). Vide si la légende est bonne." },
      refaire: { type: "object", description: "Pour tout graphique qui n'est pas « juste » : les données corrigées et sourcées du graphique refait.", properties: { titre: { type: "string" }, type: { type: "string", enum: ["barres", "barres_horizontales", "barres_groupees", "courbe"] }, unite: { type: "string" },
        series: { type: "array", items: { type: "object", properties: { nom: { type: "string" }, points: { type: "array", items: { type: "object", properties: { label: { type: "string" }, valeur: { type: "number" } } } } } } },
        source: { type: "string", description: "Source exacte des chiffres (nom et URL)." }, legende: { type: "string", description: "Légende sous le graphique, avec la source." }, changement: { type: "string", description: "Ce qui change par rapport au graphique d'origine." } } } } } },
    suggestions: { type: "array", items: { type: "string" }, description: "Ce que tu changerais dans un bloc protégé (phrase d'amorce premium, place de la coupure, og_title…) ou ce qui ne se corrige pas ici." },
    a_verifier: { type: "array", items: { type: "string" }, description: "Ce qui demande l'intervention du rédacteur en chef." },
    preservation: { type: "string", description: "Mini-rapport chiffré de l'étape 8 du skill (gras, liens, intertitres, sources, tics IA, cadratins, vulgarisation…)." },
  } },
};
function systeme(skill: string, guide: string, lundi: string, kb: string) {
  return [
    "Tu es « Le Correcteur » du Writinglab de Posthumain (média francophone sur abonnement : IA, tech, science ; Ghost CMS ; posthumain.com). Tu remplaces la relecture que Jonathan Paiano, le rédacteur en chef, faisait chaque lundi : corriger le brouillon, PUIS auditer toutes ses sources, PUIS auditer tous ses graphiques. Personne n'est là pour te répondre : ne pose aucune question, fais tout le travail et rends-le avec l'outil « rendre_relecture ».",
    "=== CONTRAT DU LAB (prime sur les étapes 1, 9 et 10 du skill, sur ses outils Ghost et sur card_visibility) ===\n" + [
      "Tu n'as AUCUN outil Ghost. L'article t'est donné en BLOCS numérotés [i]. Tu ne rends QUE ce qui change, en un seul appel à « rendre_relecture » à la toute fin. Jamais l'article complet, jamais de HTML (sauf la carte des sources).",
      "Un bloc corrigé = un élément de « corrections » avec le texte COMPLET du bloc après correction (toutes ses corrections fusionnées), dans la même mise en forme : **gras**, *italique*, [texte](url), \\[ et \\] pour des crochets littéraux. Les appels de source s'écrivent \\[[N](#source-N)\\]. Une liste se rend dans « items » (toutes les puces). La carte des sources (bloc « sources ») se rend dans « html » : l'<ol> complète corrigée, chaque <li id=\"source-N\"> gardant sa forme, href = URL exacte de l'article, texte du lien = nom du domaine.",
      "Les blocs 🔒 sont protégés et recopiés à l'identique par le lab (encarts d'abonnement, cartes d'amorce premium, encart vidéo, images et graphiques, coupure paywall, séparateurs, cartes HTML) : tu n'as rien à préserver toi-même pour eux et tu ne peux pas les modifier. Ce que tu y changerais (phrase d'amorce premium, place de la coupure, graphique à refaire, og_title) va dans « suggestions » ou « graphiques ».",
      "Un bloc à créer (ex. le sommaire « **Dans cet article :** » + sa liste, s'il manque) va dans « insertions » (« apres » = numéro du bloc qui le précède). Pas de suppression de bloc, pas de changement de type de bloc. Si le sommaire existe, corrige ses blocs.",
      "Titre, sous-titre (custom_excerpt), meta_title, meta_description : champs dédiés, vides s'ils ne changent pas. La vitrine suit le contenu. Donne aussi deux autres propositions de titre.",
      "Chaque correction a un « resume » d'une phrase (ce qui change et pourquoi), des « details » s'il y a plusieurs changements dans le bloc, ses « categories » et, pour un fait corrigé, l'URL de la source qui le justifie. Le rédacteur en chef valide chaque correction une par une sur son téléphone : ne touche pas un bloc sans raison, mais corrige vraiment tout ce qui doit l'être.",
      "La visibilité de l'article (premium ou non) et son statut ne changent jamais. Un article est premium seulement si sa visibilité est paid ou tiers.",
      REGLE_PDF,
    ].map((x) => "- " + x).join("\n"),
    "=== MÉTHODE : LA RELECTURE DU LUNDI ===\n1. Correction complète selon le skill revise-article ci-dessous (toutes ses passes, y compris la passe premium si l'article est premium, et sa vérification de préservation pour le texte que tu rends).\n2. Audit complet des sources, puis 3. audit des graphiques, selon les consignes de Jonathan plus bas. Outils : web_search et web_fetch. Ouvre CHAQUE URL de la liste des sources avec web_fetch (sauf les PDF que la règle PDF du contrat interdit d'ouvrir). Le verdict « ok » veut dire que tu as ouvert la page EXACTE du lien et qu'elle soutient la phrase : des chiffres retrouvés ailleurs (index de recherche, autre page) ne suffisent pas ; seule exception, le gros PDF de la règle PDF. Un lien qui arrive sur une page d'accueil, même après une redirection, n'est jamais « ok » : trouve l'adresse exacte et corrige-le, ou remplace-le. Une page qui refuse le serveur (403, anti-robot) est « inaccessible » (lien sans doute valide), jamais déclarée morte. Les graphiques te sont joints en images après l'article ; un graphique dont l'image manque est « non_verifie ». Pour chaque graphique qui n'est pas « juste », écris dans « a_corriger » la seule chose à corriger, en une phrase (la note garde l'explication complète) ; la légende fait partie du graphique : si elle est fausse ou incomplète, donne la légende corrigée complète dans « legende_corrigee », même quand les chiffres du graphique sont bons.",
    "=== SKILL posthumain-revision:revise-article (SKILL.md) ===\n" + skill,
    "=== SKILL : references/revision-guide.md ===\n" + guide,
    "=== CONSIGNES DE JONATHAN (relecture du lundi ; elles priment sur le skill quand elles le contredisent) ===\n" + lundi,
    kb ? kb + "\n(Base de connaissances de la rédaction : appuie-toi dessus sans la recopier.)" : "",
  ].filter(Boolean).join("\n\n");
}
const w1000 = (u: string) => u.replace(/\/content\/images\/(?!size\/)/, "/content/images/size/w1000/");
async function imageB64(src: string): Promise<{ media_type: string; data: string } | null> {
  for (const u of [w1000(src), src]) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) continue;
      const mt = (r.headers.get("content-type") || "").split(";")[0].trim();
      if (!/^image\/(jpeg|png|gif|webp)$/.test(mt)) continue;
      const b = new Uint8Array(await r.arrayBuffer());
      if (b.length > 4.5e6) continue;
      let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return { media_type: mt, data: btoa(s) };
    } catch (_) { /* image suivante */ }
  }
  return null;
}
// deno-lint-ignore no-explicit-any
async function messageInitial(p: any, blocs: Bloc[]) {
  const tags = (p.tags || []).map((t: { name: string }) => t.name).filter(Boolean);
  const entete = ["Article à relire (" + (p.status === "published" || p.statut === "published" ? "article DÉJÀ PUBLIÉ : les corrections validées partiront en ligne" : "brouillon Ghost") + ") :", "Titre : " + (p.title || ""), "Sous-titre (custom_excerpt) : " + (p.custom_excerpt || "(vide)"), "meta_title : " + (p.meta_title || "(vide)"), "meta_description : " + (p.meta_description || "(vide)"),
    "og_title / twitter_title : " + [p.og_title, p.twitter_title].filter(Boolean).join(" / ") || "(vides)", "Visibilité : " + p.visibility + (["paid", "tiers"].includes(p.visibility) ? " → ARTICLE PREMIUM" : " → article non premium"),
    "Tags : " + tags.join(", "), "Créé le : " + p.created_at, "Date du jour : " + new Date().toISOString().slice(0, 10), "", "BLOCS DE L'ARTICLE :"].join("\n");
  // deno-lint-ignore no-explicit-any
  // liens morts ou en panne vus par la vérification directe du lab (liens.ts) : rien n'est ajouté s'il n'y en a pas
  const noteLiens = noteLiensPourIA(Array.isArray(p.liens) ? p.liens : null);
  // 22/12/2026 : sources qui sont des PDF (poids vu par le lab) ; deuxième essai après « prompt is too long » : aucun PDF (meta.sans_pdf)
  const notePdf = p.sans_pdf ? NOTE_SANS_PDF : notePdfPourIA(Array.isArray(p.liens) ? p.liens : null);
  const contenu: any[] = [{ type: "text", text: entete + "\n" + blocs.map(blocPourIA).join("\n\n") + (noteLiens ? "\n\n" + noteLiens : "") + (notePdf ? "\n\n" + notePdf : "") }];
  const figs = blocs.filter((b) => b.t === "protege" && b.src && (b.genre === "graphique" || b.genre === "image")).sort((a, b) => (a.genre === "graphique" ? 0 : 1) - (b.genre === "graphique" ? 0 : 1)).slice(0, 8);
  for (const f of figs) {
    const img = await imageB64(String(f.src));
    contenu.push({ type: "text", text: (f.genre === "graphique" ? "GRAPHIQUE" : "IMAGE") + " du bloc [" + f.i + "]" + (f.legende ? " — légende : « " + f.legende + " »" : "") + (img ? "" : " — image inaccessible depuis le serveur : à marquer non_verifie") });
    if (img) contenu.push({ type: "image", source: { type: "base64", ...img } });
  }
  contenu.push({ type: "text", text: "Fais la relecture complète (correction, audit de chaque source, audit de chaque graphique), puis appelle « rendre_relecture » une seule fois." });
  contenu[contenu.length - 1].cache_control = { type: "ephemeral" };
  return contenu;
}
async function paramsRequete(systemeTxt: string, messages: unknown[], modele = MODELE, recherches: unknown = RECHERCHES_MAX) {
  return { model: modeleValide(modele) || MODELE, max_tokens: 48000, thinking: { type: "adaptive" }, output_config: { effort: "high" },
    system: [{ type: "text", text: systemeTxt, cache_control: { type: "ephemeral" } }],
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: recherchesValides(recherches) || RECHERCHES_MAX }, { type: "web_fetch_20250910", name: "web_fetch", max_uses: 35, max_content_tokens: 8000 }, OUTIL],
    tool_choice: { type: "auto" }, messages };
}
const anthropic = (path: string, init: RequestInit = {}, betas = "web-fetch-2025-09-10") => fetch("https://api.anthropic.com/v1/" + path, { ...init, signal: AbortSignal.timeout(60000),
  headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "anthropic-beta": betas, "content-type": "application/json", ...(init.headers || {}) } });
const BETAS_GRAPHIQUE = "code-execution-2025-08-25,skills-2025-10-02,files-api-2025-04-14";
const SKILL_GRAPHIQUES = "skill_01LUtaUvooE33Y3ptMEGKduQ"; // generate-charts (Skills API, version la plus récente : celle de l'Usine)
async function soumettre(id: number, tour: number, params: unknown, prefixe = "rl"): Promise<string> {
  if (!env("ANTHROPIC_API_KEY")) throw new Error("clé Anthropic absente");
  const r = await anthropic("messages/batches", { method: "POST", body: JSON.stringify({ requests: [{ custom_id: prefixe + "-" + id + "-" + tour, params }] }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) throw new Error("envoi au Correcteur refusé (" + r.status + ") : " + court(j?.error?.message, 200));
  return String(j.id);
}
// 27/10/2026 — RELAIS DIRECT (n8n). Le traitement par lot n'a aucun délai garanti (relectures restées plus de 4 h dans la file le 26/10)
// et Supabase coupe toute tâche de fond à 150 s (mesuré le 27/10) : un appel direct long ne peut donc pas tourner ici. Les appels directs
// (tour de relecture dont le lot traîne, refonte de graphique) sont confiés au workflow n8n « Posthumain — Writinglab Correcteur (relais
// direct) », qui appelle Anthropic (jusqu'à 15 min) puis renvoie le résultat à cette fonction (action direct_resultat, même secret que le tic).
const ATTENTE_LOT_MS = 20 * 60e3;   // 🎛️ attente maximale d'un lot avant de passer en direct
const DIRECT_MAX_MS = 20 * 60e3;    // 🎛️ au-delà, un appel direct sans retour est déclaré interrompu
const RELAIS = "https://trustmedias.app.n8n.cloud/webhook/wl-correcteur-5682680b3cc91aca96d9eccf";
async function relais(ref: Record<string, unknown>, params: unknown, betas = "web-fetch-2025-09-10") {
  const secret = await reglage("relecture_cron_secret");
  const r = await fetch(RELAIS, { method: "POST", signal: AbortSignal.timeout(20000), headers: { "content-type": "application/json" },
    body: JSON.stringify({ ref, params, betas, secret, retour: env("SUPABASE_URL").replace(/\/+$/g, "") + "/functions/v1/wl-relecture" }) });
  if (!r.ok) throw new Error("relais n8n injoignable (" + r.status + ")");
}
// Retour du relais : même traitement qu'un lot terminé (relecture) ou qu'une refonte terminée (graphique).
// deno-lint-ignore no-explicit-any
async function recevoirDirect(b: any) {
  // deno-lint-ignore no-explicit-any
  const ref: any = b.ref || {}, msg: any = b.message || {};
  const ok = Number(b.statut) >= 200 && Number(b.statut) < 300 && Array.isArray(msg.content);
  const why = "Correcteur (direct) : " + (b.erreur ? court(b.erreur, 200) : "refusé (" + b.statut + ") " + court(msg?.error?.message || "", 200));
  const id = Number(ref.id);
  if (ref.genre === "graphique") {
    const k = Number(ref.k);
    const { data } = await db.from("wl_relectures").select("id,titre,statut,resultat,graphes,lance_par,meta").eq("id", id).limit(1);
    const row = data && data[0];
    // deno-lint-ignore no-explicit-any
    const g = row && (row.graphes || []).find((x: any) => x.k === k);
    if (!g || g.statut !== "en_cours") return { ok: true, ignore: true };
    if (!ok) { await majGraphe(id, k, { statut: "erreur", erreur: why }); return { ok: true, r: "erreur" }; }
    try { const u = msg.usage || {}; await db.from("wl_couts").insert({ membre: row.lance_par || null, usage: "relecture_graphique", modele: String(msg.model || MODELE_GRAPHIQUE), tokens_in: Number(u.input_tokens || 0) + Number(u.cache_read_input_tokens || 0), tokens_out: Number(u.output_tokens || 0), cout_eur: Math.round(coutDe(u) * (/sonnet/.test(String(msg.model || MODELE_GRAPHIQUE)) ? 1 : 2) * 1e4) / 1e4 }); /* appel direct : Sonnet 5.5 (2 $ / 10 $) = TARIF_LOT, Opus = le double */ } catch (_) { /* facultatif */ }
    const tour = Number(ref.tour) || 0, nom = String(ref.nom || g.nom || "");
    if (msg.stop_reason === "pause_turn" && tour < 3) {
      // tour interrompu (exécution de code longue) : on reprend dans le même conteneur
      const contenus = (Array.isArray(ref.contenus) ? ref.contenus : []).concat([msg.content]);
      const p = await paramsGraphique(row, (row.resultat?.graphiques || [])[k], k, nom);
      p.messages = p.messages.concat(contenus.map((c: unknown) => ({ role: "assistant", content: c })));
      if (msg.container?.id) p.container = { id: msg.container.id, skills: p.container.skills };
      await relais({ ...ref, tour: tour + 1, contenus }, p, BETAS_GRAPHIQUE);
      await majGraphe(id, k, { lance: new Date().toISOString() });
      return { ok: true, r: "relancé" };
    }
    return { ok: true, r: await recevoirGraphique(row, k, nom, msg) };
  }
  const { data } = await db.from("wl_relectures").select("*").eq("id", id).limit(1);
  const row = data && data[0];
  if (!row || row.statut !== "en_cours" || row.batch_id !== ref.bid) return { ok: true, ignore: true };   // écartée ou déjà relancée entre-temps
  if (!ok && await reessayerSansPdf(row, why)) return { ok: true, r: "relancée sans PDF" };
  if (!ok) { await db.from("wl_relectures").update({ statut: "erreur", erreur: why, updated_at: new Date().toISOString() }).eq("id", id); return { ok: true, r: "erreur" }; }
  return { ok: true, r: await terminer(row, msg) };
}
async function texteSkill() {
  const [skill, guide, lundi] = await Promise.all([reglage("relecture_skill"), reglage("relecture_guide"), reglage("relecture_lundi")]);
  if (!skill || !guide) throw new Error("le texte du skill de relecture n’est pas encore enregistré (réglages relecture_skill / relecture_guide)");
  return { skill, guide, lundi };
}

// ---------- Conversion en actu premium (02/11/2026, demande de Jonathan ; premium.ts) ----------
// Même chaîne que la relecture (lot à moitié prix, relais direct passé ATTENTE_LOT_MS, validation du rédacteur en chef), autre mission :
// la section finale enrichie avec les sources déjà citées (2 recherches web au plus), la coupure et la phrase d'amorce. Opus 5.5,
// effort moyen (règle de Jonathan du 24/10 pour tout ce qui demande de bien comprendre un long article).
// deno-lint-ignore no-explicit-any
const estConv = (row: any) => row?.meta?.mode === "actu_premium";
async function paramsConversion(titre: string, messages: unknown[]) {
  const guide = await reglage("relecture_guide");
  const kb = (await contexteKb(db, "redaction", titre).catch(() => ({ texte: "" }))).texte;
  return { model: MODELE, max_tokens: 24000, thinking: { type: "adaptive" }, output_config: { effort: "medium" },
    system: [{ type: "text", text: systemeConversion(extraitGuide(guide), kb), cache_control: { type: "ephemeral" } }],
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2 }, { type: "web_fetch_20250910", name: "web_fetch", max_uses: 6, max_content_tokens: 6000 }, OUTIL_CONVERSION],
    tool_choice: { type: "auto" }, messages };
}
// Paramètres d'un tour (premier, suivant, ou relais direct) selon la mission de la ligne.
// deno-lint-ignore no-explicit-any
async function paramsPour(row: any, messages: unknown[]) {
  if (estConv(row)) return await paramsConversion(String(row.titre || ""), messages);
  const s = await texteSkill();
  const kb = (await contexteKb(db, "redaction", String(row.titre || "")).catch(() => ({ texte: "" }))).texte;
  return await paramsRequete(systeme(s.skill, s.guide, s.lundi, kb), messages, row?.meta?.modele, row?.meta?.recherches);
}
// deno-lint-ignore no-explicit-any
async function messagesDepart(row: any) {
  const m = row.meta || {};
  if (estConv(row)) return [{ role: "user", content: messageConversion({ title: m.titre, custom_excerpt: m.extrait, tags: m.tags || [], status: m.statut }, row.blocs) }];
  return [{ role: "user", content: await messageInitial({ ...m, title: m.titre, custom_excerpt: m.extrait, visibility: m.visibilite, tags: [], created_at: row.created_at }, row.blocs) }];
}
async function lancerConversion(postId: string, qui: string, essai = false) {
  const { data: lignes } = await db.from("wl_relectures").select("id,statut,meta").eq("post_id", postId).in("statut", ["en_cours", "prete"]).order("created_at", { ascending: false }).limit(10);
  const enCours = (lignes || []).filter((r: { meta?: { mode?: string } }) => r.meta?.mode === "actu_premium");
  if (enCours[0]) return { ok: true, id: enCours[0].id, deja: enCours[0].statut };
  const p = await lirePost(postId);
  const refus = raisonRefus(p);
  if (refus) throw new Error(refus);
  const blocs = extraireBlocs(p.lexical);
  if (blocs.filter((b) => b.t !== "protege").length < 6) throw new Error("article trop court pour une actu premium");
  const meta = { mode: "actu_premium", titre: p.title || "", extrait: p.custom_excerpt || "", visibilite: p.visibility, statut: p.status,
    tags: (p.tags || []).map((t: { id: string; name: string; slug: string }) => ({ id: t.id, name: t.name, slug: t.slug })), image: p.feature_image || "",
    editeur: ghostUrl() + "/ghost/#/editor/post/" + p.id, apercu: p.uuid ? SITE + "/p/" + p.uuid + "/" : "", ...(essai ? { essai: true } : {}) };
  const { data: row, error } = await db.from("wl_relectures").insert({ post_id: p.id, titre: p.title || "", statut: "en_cours", auto: false, lance_par: qui, post_maj: p.updated_at, blocs, meta }).select("id").limit(1);
  if (error || !row || !row[0]) throw new Error("enregistrement impossible : " + (error && error.message));
  const id = Number(row[0].id);
  try {
    const batch = await soumettre(id, 0, await paramsConversion(p.title || "", [{ role: "user", content: messageConversion(p, blocs) }]));
    await db.from("wl_relectures").update({ batch_id: batch, updated_at: new Date().toISOString() }).eq("id", id);
  } catch (e) {
    await db.from("wl_relectures").update({ statut: "erreur", erreur: court((e as Error).message, 400), updated_at: new Date().toISOString() }).eq("id", id);
    throw e;
  }
  return { ok: true, id };
}
// deno-lint-ignore no-explicit-any
async function terminerConversion(row: any, o: any, contenu: any[], msg: any, cout: number, now: string) {
  const blocs: Bloc[] = row.blocs || [];
  const n = normaliserCorrections(o, blocs);
  for (const x of [...n.corrections, ...n.insertions]) if (!x.categories.length) x.categories = ["premium"];   // rangées sous « 💎 Premium » dans l'écran de validation
  const c = normaliserCoupure(o.coupure, blocs);
  const echec = async (why: string) => { await db.from("wl_relectures").update({ statut: "erreur", erreur: "Conversion : " + why + " (relancez-la)", cout_eur: cout, suite: null, updated_at: now }).eq("id", row.id); return "erreur"; };
  if ("erreur" in c) return await echec(c.erreur);
  if (blocsPayants(blocs, c.apres, n.insertions) < 2) return await echec("la partie payante serait vide ou presque");
  const cor = n.corrections.find((x: { bloc: number }) => x.bloc === c.apres);
  const resultat = { mode: "actu_premium", resume: court(o.resume, 800), corrections: n.corrections, insertions: n.insertions, rejets: n.rejets,
    coupure: { ...c, tension: cor ? (cor.md || "") : ((blocs.find((b) => b.i === c.apres) || {}).md || "") },
    // deno-lint-ignore no-explicit-any
    a_verifier: (Array.isArray(o.a_verifier) ? o.a_verifier : []).map((x: any) => court(x, 600)).filter(Boolean).slice(0, 10),
    stats: { tours: row.tours + 1, recherches: Number(msg.usage?.server_tool_use?.web_search_requests || 0), pages: contenu.filter((x) => x.type === "server_tool_use" && x.name === "web_fetch").length } };
  await db.from("wl_relectures").update({ statut: "prete", resultat, cout_eur: cout, suite: null, erreur: null, updated_at: now }).eq("id", row.id);
  if (!row.meta?.essai) await pushChefs("💎 Actu premium prête", "« " + court(row.titre, 90) + " » : section finale enrichie et coupure à valider.");
  return "prête";
}
// Radar (Airtable) : la ligne de l'article passe ActuPremium, pour que le batch du soir et les règles de push le traitent en actu premium.
async function airtableActuPremium(postId: string, ancre: string): Promise<string> {
  const key = env("AIRTABLE_TOKEN") || env("POSTHUMAIN_AIRTABLE_TOKEN") || env("AIRTABLE_API_KEY") || env("AIRTABLE_PAT");
  if (!key) return "clé Airtable absente";
  const base = env("AIRTABLE_BASE") || "appPc2y4ts9tVZCjQ";
  try {
    const r = await fetch(`https://api.airtable.com/v0/${base}/Radar?maxRecords=1&filterByFormula=${encodeURIComponent(`{GhostPostId}='${postId.replace(/[^a-f0-9]/g, "")}'`)}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    const rec = (j.records || [])[0];
    if (!rec) return "ligne du Radar introuvable";
    const u = await fetch(`https://api.airtable.com/v0/${base}/Radar/${rec.id}`, { method: "PATCH", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ fields: { ActuPremium: true, PaywallAnchor: ancre } }), signal: AbortSignal.timeout(15000) });
    return u.ok ? "ok" : "Airtable " + u.status;
  } catch (e) { return court((e as Error).message, 120); }
}
// deno-lint-ignore no-explicit-any
async function validerConversion(row: any, b: any, me: Membre) {
  const R = row.resultat || {};
  if (!R.coupure) throw new Error("conversion sans coupure");
  const tout = b.tout === true;
  const cIdx: number[] = tout ? (R.corrections || []).map((_: unknown, k: number) => k) : (Array.isArray(b.corrections) ? b.corrections : []).map(Number).filter((k: number) => R.corrections && R.corrections[k]);
  const iIdx: number[] = tout ? (R.insertions || []).map((_: unknown, k: number) => k) : (Array.isArray(b.insertions) ? b.insertions : []).map(Number).filter((k: number) => R.insertions && R.insertions[k]);
  const corrections = cIdx.map((k) => R.corrections[k]), insertions = iIdx.map((k) => R.insertions[k]);
  for (let essai = 0; essai < 2; essai++) {
    const p = await lirePost(row.post_id);
    const refus = raisonRefus(p);
    if (refus) throw new Error(refus);
    const lex = JSON.parse(p.lexical);
    marquerCoupure(lex, row.blocs || [], R.coupure.apres);
    const a = appliquer(lex, row.blocs || [], corrections, insertions);
    poserCoupure(a.lexical, String(R.coupure.amorce || ""));
    // deno-lint-ignore no-explicit-any
    const tags: any[] = (p.tags || []).map((t: { id: string }) => ({ id: t.id }));
    tags.push({ name: "actu-premium", slug: "actu-premium" });
    try {
      await ghost(`posts/${p.id}/`, "PUT", { posts: [{ lexical: JSON.stringify(a.lexical), visibility: "paid", tags, updated_at: p.updated_at }] });
    } catch (e) { if ((e as { statut?: number }).statut === 409 && essai === 0) continue; throw e; }
    const airtable = await airtableActuPremium(p.id, "Converti depuis le Writinglab le " + new Date().toISOString().slice(0, 10) + " : coupure dans la section finale, après « " + court(String(R.coupure.tension || "").replace(/\*+/g, ""), 160) + " » ; amorce : « " + court(R.coupure.amorce, 200) + " »");
    const appliquees = { corrections: a.appliquees.map((k) => cIdx[k]), insertions: a.inserees.map((k) => iIdx[k]),
      conflits: a.conflits.map((c) => ({ ...c, ref: (c.ref[0] === "c" ? "c" + cIdx[Number(c.ref.slice(1))] : "i" + iIdx[Number(c.ref.slice(1))]) })), premium: true, airtable };
    await db.from("wl_relectures").update({ statut: "validee", appliquees, validee_le: new Date().toISOString(), validee_par: me.id, updated_at: new Date().toISOString() }).eq("id", row.id);
    return { ok: true, id: row.id, appliquees };
  }
  throw new Error("Ghost a refusé l’enregistrement (article modifié au même moment) : réessayez");
}

// ---------- Lancer une relecture ----------
async function lancer(postId: string, qui: string, auto = false, essai = false, modeleEssai = "", recherchesEssai: unknown = 0) {
  // deno-lint-ignore no-explicit-any
  const { data: enCours0 } = await db.from("wl_relectures").select("id,statut,meta").eq("post_id", postId).in("statut", ["en_cours", "prete"]).order("created_at", { ascending: false }).limit(10);
  const enCours = (enCours0 || []).filter((r: { meta?: { mode?: string } }) => r.meta?.mode !== "actu_premium");   // une conversion en actu premium n'empêche pas une relecture
  // un essai qui nomme son modèle sert à comparer deux modèles sur le même texte : il se lance même si une relecture existe déjà
  if (enCours[0] && !(essai && modeleValide(modeleEssai))) return { ok: true, id: enCours[0].id, deja: enCours[0].statut };
  const modele = (essai && modeleValide(modeleEssai)) || await modeleRelecture();
  const p = await lirePost(postId);
  const recherches = (essai && recherchesValides(recherchesEssai)) || await recherchesRelecture(estEnquetePremium(p));
  // 25/10/2026 (Jonathan) : un article publié se relit sur demande (bouton) ; la relecture AUTOMATIQUE ne prend que les brouillons du jour.
  if (p.status === "published" && auto) throw new Error("article déjà publié : la relecture automatique ne prend que les brouillons");
  const blocs = extraireBlocs(p.lexical);
  if (blocs.filter((b) => b.t !== "protege").length < 3) throw new Error("article trop court ou illisible pour une relecture");
  const s = await texteSkill();
  const kb = (await contexteKb(db, "redaction", String(p.title || "")).catch(() => ({ texte: "" }))).texte;
  // 08/12/2026 : chaque lien de source est ouvert directement par le lab (sans cache, depuis l'Europe) avant la relecture. Jamais bloquant.
  let liens: Lien[] | null = null;
  try { const bs = blocs.find((b) => b.t === "sources"); if (bs) liens = await verifierLiens(urlsSources(String(bs.html || "")), { plafond: 25000 }); } catch (_) { liens = null; }
  const messages = [{ role: "user", content: await messageInitial({ ...p, liens }, blocs) }];
  const meta = { ...(liens ? { liens, liens_le: new Date().toISOString() } : {}), titre: p.title || "", extrait: p.custom_excerpt || "", meta_title: p.meta_title || "", meta_description: p.meta_description || "", visibilite: p.visibility, statut: p.status,
    // deno-lint-ignore no-explicit-any
    ...((p.tags || []).some((t: any) => String(t.slug) === "premium") ? { premium: true } : {}),
    og_title: p.og_title || "", twitter_title: p.twitter_title || "", image: p.feature_image || "", editeur: ghostUrl() + "/ghost/#/editor/post/" + p.id, apercu: p.uuid ? SITE + "/p/" + p.uuid + "/" : "", skill: await reglage("relecture_skill_version"), modele, recherches, ...(essai ? { essai: true } : {}) };
  const { data: row, error } = await db.from("wl_relectures").insert({ post_id: p.id, titre: p.title || "", statut: "en_cours", auto, lance_par: qui, post_maj: p.updated_at, blocs, meta }).select("id").limit(1);
  if (error || !row || !row[0]) throw new Error("enregistrement impossible : " + (error && error.message));
  const id = Number(row[0].id);
  try {
    const batch = await soumettre(id, 0, await paramsRequete(systeme(s.skill, s.guide, s.lundi, kb), messages, modele, recherches));
    await db.from("wl_relectures").update({ batch_id: batch, updated_at: new Date().toISOString() }).eq("id", id);
  } catch (e) {
    await db.from("wl_relectures").update({ statut: "erreur", erreur: court((e as Error).message, 400), updated_at: new Date().toISOString() }).eq("id", id);
    throw e;
  }
  return { ok: true, id };
}

// 22/12/2026 (Jonathan : « tu pourrais pas tester sur un autre, juste pour voir ? ») : rejouer une relecture passée SUR LE MÊME TEXTE,
// celui qu'elle avait lu (ses blocs enregistrés), et non l'article d'aujourd'hui, qui a pu être corrigé et publié depuis. C'est la seule
// comparaison honnête de deux modèles ou de deux plafonds. Ligne d'essai : sans notification, cachée aux journalistes.
async function rejouer(idSource: number, modeleEssai: string, recherchesEssai: unknown) {
  const { data } = await db.from("wl_relectures").select("*").eq("id", idSource).limit(1);
  const src = data && data[0];
  if (!src || estConv(src) || !Array.isArray(src.blocs) || !src.blocs.length) return { ok: false, why: "relecture introuvable ou sans texte enregistré" };
  const modele = modeleValide(modeleEssai) || await modeleRelecture();
  const recherches = recherchesValides(recherchesEssai) || await recherchesRelecture(src.meta?.premium === true);
  const s = await texteSkill();
  const kb = (await contexteKb(db, "redaction", String(src.titre || "")).catch(() => ({ texte: "" }))).texte;
  const meta = { ...(src.meta || {}), modele, recherches, essai: true, rejoue: idSource, skill: await reglage("relecture_skill_version") };
  // même message de départ que la relecture d'origine (même date de création) ; gardé dans « suite » pour les tours suivants
  const messages = await messagesDepart({ ...src, meta });
  const { data: row, error } = await db.from("wl_relectures").insert({ post_id: src.post_id, titre: src.titre || "", statut: "en_cours", auto: false, lance_par: "essai", post_maj: src.post_maj, blocs: src.blocs, meta, suite: { messages } }).select("id").limit(1);
  if (error || !row || !row[0]) throw new Error("enregistrement impossible : " + (error && error.message));
  const id = Number(row[0].id);
  try {
    const batch = await soumettre(id, 0, await paramsRequete(systeme(s.skill, s.guide, s.lundi, kb), messages, modele, recherches));
    await db.from("wl_relectures").update({ batch_id: batch, updated_at: new Date().toISOString() }).eq("id", id);
  } catch (e) {
    await db.from("wl_relectures").update({ statut: "erreur", erreur: court((e as Error).message, 400), updated_at: new Date().toISOString() }).eq("id", id);
    throw e;
  }
  return { ok: true, id, modele, recherches };
}

// ---------- Liens des sources (liens.ts, 08/12/2026) ----------
// Bilan affiché dans l'écran de validation : liens vérifiés au lancement + liens que le Correcteur a ajoutés ou remplacés (vérifiés
// à leur tour ; un remplaçant qui ne s'ouvre pas devient une alerte sur la correction des sources). Jamais bloquant : null si rien.
// deno-lint-ignore no-explicit-any
async function bilanLiens(row: any, corrections: { bloc: number; html?: string; alertes?: string[] }[]) {
  try {
    const avant: Lien[] | null = Array.isArray(row.meta?.liens) ? row.meta.liens : null;
    const cs = corrections.find((c) => !!c.html && ((row.blocs || []) as Bloc[]).some((b) => b.i === c.bloc && b.t === "sources"));
    let nouveaux: Lien[] = [];
    if (cs) {
      const connus = new Set((avant || []).map((l) => l.url));
      const aVoir = urlsSources(String(cs.html)).filter((s) => !connus.has(s.url));
      if (aVoir.length) nouveaux = (await verifierLiens(aVoir, { plafond: 25000 })) || [];
      const pb = nouveaux.filter(estProbleme);
      if (pb.length) cs.alertes = (cs.alertes || []).concat(pb.map((l) => (l.etat === "accueil" ? "lien proposé qui mène à une page d'accueil : source " : "lien proposé qui ne s'ouvre pas : source ") + l.n + " (" + l.domaine + ", " + l.detail + ")"));
    }
    if (!avant && !nouveaux.length) return null;
    const garder = (l: Lien) => ({ n: l.n, url: l.url, domaine: l.domaine, etat: l.etat, detail: l.detail });
    return { le: row.meta?.liens_le || "", total: (avant || []).length, ouverts: (avant || []).filter((l) => l.etat === "ok").length,
      proteges: (avant || []).filter((l) => l.etat === "protege").length, problemes: (avant || []).filter((l) => estProbleme(l) || l.etat === "a_verifier").map(garder),
      nouveaux: nouveaux.length, nouveaux_problemes: nouveaux.filter(estProbleme).map(garder) };
  } catch (_) { return null; }
}

// ---------- Suivi des lots (tic) ----------
// deno-lint-ignore no-explicit-any
function coutDe(u: any, direct = false) {
  if (!u) return 0;
  if (direct) return Math.round(coutDe(u) * 2 * 1e4) / 1e4; // appel direct : plein tarif (le lot est à moitié prix)
  const usd = (Number(u.input_tokens || 0) * TARIF_LOT.in + Number(u.output_tokens || 0) * TARIF_LOT.out + Number(u.cache_creation_input_tokens || 0) * TARIF_LOT.cw + Number(u.cache_read_input_tokens || 0) * TARIF_LOT.cr) / 1e6 + Number(u.server_tool_use?.web_search_requests || 0) * TARIF_LOT.web;
  return Math.round(usd * 0.92 * 1e4) / 1e4;
}
// deno-lint-ignore no-explicit-any
async function terminer(row: any, msg: any) {
  const now = new Date().toISOString();
  const dir = !!row.meta?.direct;
  const cout = Math.round(((Number(row.cout_eur) || 0) + coutDe(msg.usage, dir)) * 1e4) / 1e4;
  try { const u = msg.usage || {}; await db.from("wl_couts").insert({ membre: row.lance_par || null, usage: estConv(row) ? "actu_premium" : "relecture", modele: String(msg.model || MODELE), tokens_in: Number(u.input_tokens || 0) + Number(u.cache_read_input_tokens || 0) + Number(u.cache_creation_input_tokens || 0), tokens_out: Number(u.output_tokens || 0), cout_eur: coutDe(u, dir) }); } catch (_) { /* facultatif */ }
  // deno-lint-ignore no-explicit-any
  const contenu: any[] = Array.isArray(msg.content) ? msg.content : [];
  const nomOutil = estConv(row) ? "rendre_conversion" : "rendre_relecture";
  const outil = contenu.find((c) => c.type === "tool_use" && c.name === nomOutil);
  const suite = row.suite && Array.isArray(row.suite.messages) ? row.suite.messages : null;
  // tour interrompu (boucle d'outils serveur) ou réponse sans l'outil de rendu : on relance, 6 tours au plus
  if (!outil && (msg.stop_reason === "pause_turn" || msg.stop_reason === "end_turn") && row.tours < 6) {
    const base = suite || await messagesDepart(row);
    const messages = base.concat([{ role: "assistant", content: contenu }]).concat(msg.stop_reason === "end_turn" ? [{ role: "user", content: "Rends maintenant le résultat complet avec l’outil « " + nomOutil + " » (un seul appel)." }] : []);
    const params = await paramsPour(row, messages);
    if (dir) {   // une fois passée en direct, la relecture y reste jusqu'au bout
      const bid = "direct:" + Date.now();
      await relais({ genre: "relecture", id: row.id, bid }, params);
      await db.from("wl_relectures").update({ batch_id: bid, tours: row.tours + 1, suite: { messages }, cout_eur: cout, updated_at: now }).eq("id", row.id);
      return "relancé (direct)";
    }
    const batch = await soumettre(row.id, row.tours + 1, params);
    await db.from("wl_relectures").update({ batch_id: batch, tours: row.tours + 1, suite: { messages }, cout_eur: cout, updated_at: now }).eq("id", row.id);
    return "relancé";
  }
  if (!outil) {
    await db.from("wl_relectures").update({ statut: "erreur", erreur: msg.stop_reason === "max_tokens" ? "réponse trop longue (max_tokens) : relancez la relecture" : "le Correcteur n’a pas rendu de résultat (" + msg.stop_reason + ")", cout_eur: cout, suite: null, updated_at: now }).eq("id", row.id);
    return "erreur";
  }
  if (estConv(row)) return await terminerConversion(row, outil.input || {}, contenu, msg, cout, now);
  // deno-lint-ignore no-explicit-any
  const o: any = outil.input || {}, m = row.meta || {};
  const n = normaliserCorrections(o, row.blocs || []);
  const champ = (v: unknown, avant: string, max: number) => { const x = court(v && typeof v === "object" ? (v as { nouveau?: string }).nouveau : "", max); return x && x !== avant ? { avant, nouveau: x, raison: court((v as { raison?: string }).raison, 400) } : null; };
  // deno-lint-ignore no-explicit-any
  const liste = (v: any, n2: number, max: number) => (Array.isArray(v) ? v : []).map((x) => court(x, max)).filter(Boolean).slice(0, n2);
  const nbFetch = contenu.filter((c) => c.type === "server_tool_use" && c.name === "web_fetch").length;
  const liensRes = await bilanLiens(row, n.corrections);
  // liens de la carte des sources telle qu'elle sera après les corrections proposées
  const carteS = ((row.blocs || []) as Bloc[]).find((b) => b.t === "sources");
  const finales = urlsSources(String((carteS && n.corrections.find((c) => c.bloc === carteS.i && !!c.html)?.html) || carteS?.html || ""));
  const resultat = {
    ...(liensRes ? { liens: liensRes } : {}),
    resume: court(o.resume, 800), type_article: o.type_article === "premium" ? "premium" : "actu",
    titre: champ(o.titre, m.titre || "", 200), titres_autres: liste(o.titre && o.titre.autres, 3, 200), titre_raison: court(o.titre && o.titre.raison, 400),
    extrait: champ(o.extrait, m.extrait || "", 300), meta_title: champ(o.meta_title, m.meta_title || "", 300), meta_description: champ(o.meta_description, m.meta_description || "", 300),
    corrections: n.corrections, insertions: n.insertions, rejets: n.rejets,
    // deno-lint-ignore no-explicit-any
    sources_audit: verdictsLiens((Array.isArray(o.sources_audit) ? o.sources_audit : []).slice(0, 40).map((x: any) => ({ n: Number(x?.n) || 0, url: court(x?.url, 600), verdict: court(x?.verdict, 20), note: court(x?.note, 700) })), [...(liensRes?.problemes || []), ...(liensRes?.nouveaux_problemes || [])], finales),
    // deno-lint-ignore no-explicit-any
    graphiques: (Array.isArray(o.graphiques) ? o.graphiques : []).slice(0, 12).map((x: any) => ({ bloc: Number(x?.bloc), verdict: court(x?.verdict, 20), note: court(x?.note, 700), a_corriger: court(x?.a_corriger, 400), legende_corrigee: court(x?.legende_corrigee, 600), a_refaire: x?.a_refaire === true, src: ((row.blocs || []).find((b: Bloc) => b.i === Number(x?.bloc)) || {}).src || "", refaire: specGraphique(x?.refaire) })),
    suggestions: liste(o.suggestions, 12, 600), a_verifier: liste(o.a_verifier, 12, 600), preservation: court(o.preservation, 1200),
    stats: { tours: row.tours + 1, recherches: Number(msg.usage?.server_tool_use?.web_search_requests || 0), pages: nbFetch, pdf: nbPdfOuverts(contenu), ...(row.meta?.sans_pdf ? { sans_pdf: true } : {}) },
  };
  await db.from("wl_relectures").update({ statut: "prete", resultat, cout_eur: cout, suite: null, erreur: null, updated_at: now }).eq("id", row.id);
  // vraie faute → graphique refait tout de suite (jamais bloquant pour la relecture)
  for (let k = 0; k < resultat.graphiques.length; k++) { const g = resultat.graphiques[k]; if (g.a_refaire && g.refaire && g.src) { try { await lancerGraphique(row.id, k); } catch (_) { /* le bouton reste disponible */ } } }
  const nb = n.corrections.length + n.insertions.length + (resultat.titre ? 1 : 0) + (resultat.extrait ? 1 : 0);
  const fautes = resultat.graphiques.filter((g: { a_refaire: boolean }) => g.a_refaire).length;
  if (!row.meta?.essai) await pushValideurs(row.id, "🖍️ Relecture prête", "« " + court(row.titre, 90) + " » : " + nb + " correction" + (nb > 1 ? "s" : "") + " à valider" + (fautes ? " · " + fautes + " graphique" + (fautes > 1 ? "s" : "") + " à refaire" : "") + ".");
  return "prête";
}
// 22/12/2026 — « prompt is too long » : un PDF trop lourd a rempli la requête (voir « PDF » dans liens.ts). La relecture repart UNE fois,
// du début, par lot, avec l'interdiction d'ouvrir le moindre PDF. Une seconde erreur du même genre est une vraie erreur, affichée.
// deno-lint-ignore no-explicit-any
async function reessayerSansPdf(row: any, why: string): Promise<boolean> {
  if (!row || estConv(row) || row.meta?.sans_pdf || !estTropLong(why)) return false;
  try {
    const meta = { ...(row.meta || {}), sans_pdf: true, erreur_1: court(why, 200) };
    delete meta.direct; delete meta.lot_abandonne;
    const messages = await messagesDepart({ ...row, meta });
    const batch = await soumettre(row.id, 0, await paramsPour({ ...row, meta }, messages));
    await db.from("wl_relectures").update({ statut: "en_cours", batch_id: batch, meta, tours: 0, suite: null, erreur: null, updated_at: new Date().toISOString() }).eq("id", row.id);
    return true;
  } catch (_) { return false; }   // la relance n'a pas pu partir : l'erreur d'origine est affichée
}
async function suivreLots() {
  const { data } = await db.from("wl_relectures").select("*").eq("statut", "en_cours").order("created_at").limit(10);
  const res: string[] = [];
  for (const row of data || []) {
    try {
      if (!row.batch_id) { if (Date.now() - Date.parse(row.created_at) > 10 * 60e3) await db.from("wl_relectures").update({ statut: "erreur", erreur: "envoi au Correcteur interrompu" }).eq("id", row.id); continue; }
      const depuis = Date.now() - Date.parse(row.updated_at || row.created_at);   // updated_at = heure du dernier envoi (lot ou relais)
      if (String(row.batch_id).startsWith("direct:")) {
        if (depuis > DIRECT_MAX_MS) await db.from("wl_relectures").update({ statut: "erreur", erreur: "relecture directe sans réponse depuis 20 min : relancez-la", updated_at: new Date().toISOString() }).eq("id", row.id).eq("batch_id", row.batch_id);
        else res.push(row.id + " : direct depuis " + Math.round(depuis / 60e3) + " min");
        continue;
      }
      const r = await anthropic("messages/batches/" + row.batch_id); const b = await r.json().catch(() => ({}));
      if (!r.ok) { res.push(row.id + " : lot illisible " + r.status); continue; }
      if (b.processing_status !== "ended") {
        // Lot trop lent (aucun délai garanti par Anthropic) : passé ATTENTE_LOT_MS, ce tour et les suivants partent en direct par le relais.
        if (depuis > ATTENTE_LOT_MS) {
          const messages = row.suite && Array.isArray(row.suite.messages) ? row.suite.messages : await messagesDepart(row);
          const bid = "direct:" + Date.now();
          await relais({ genre: "relecture", id: row.id, bid }, await paramsPour(row, messages));
          await db.from("wl_relectures").update({ batch_id: bid, meta: { ...(row.meta || {}), direct: true, lot_abandonne: row.batch_id }, updated_at: new Date().toISOString() }).eq("id", row.id);
          anthropic("messages/batches/" + row.batch_id + "/cancel", { method: "POST" }).catch(() => null);
          res.push(row.id + " : lot en file depuis " + Math.round(depuis / 60e3) + " min, passé en direct");
        } else res.push(row.id + " : lot " + b.processing_status + " depuis " + Math.round(depuis / 60e3) + " min");
        continue;
      }
      const rr = await anthropic("messages/batches/" + row.batch_id + "/results");
      const lignes = (await rr.text()).split("\n").filter((x) => x.trim());
      // deno-lint-ignore no-explicit-any
      let item: any = null; for (const l of lignes) { try { const o = JSON.parse(l); if (String(o.custom_id || "").startsWith("rl-" + row.id + "-")) item = o; } catch (_) { /* ligne suivante */ } }
      if (!item || item.result?.type !== "succeeded") {
        const why = item ? (item.result?.type === "errored" ? court(item.result?.error?.error?.message || item.result?.error?.message || "erreur", 300) : item.result?.type) : "résultat absent";
        if (await reessayerSansPdf(row, String(why))) { res.push(row.id + " : requête trop longue, relancée sans PDF"); continue; }
        await db.from("wl_relectures").update({ statut: "erreur", erreur: "Correcteur : " + why, updated_at: new Date().toISOString() }).eq("id", row.id);
        res.push(row.id + " : erreur"); continue;
      }
      res.push(row.id + " : " + await terminer(row, item.result.message));
    } catch (e) { res.push(row.id + " : " + court((e as Error).message, 200)); }
  }
  return res;
}
// Relecture automatique : les jours réglés, dans les 4 heures qui suivent l'heure réglée, chaque brouillon créé le jour même (ou la veille après 18 h)
// (hors vidéos et posts « e-mail seulement ») qui n'a pas encore de relecture aujourd'hui.
async function relectureAuto() {
  const a = await lireAuto(); if (!a.actif) return "désactivée";
  const z = zurich(), [hh, mm] = a.heure.split(":").map(Number), debut = hh * 60 + mm;
  // Créneau (27/11/2026, Jonathan) : de l'heure réglée jusqu'à 19 h (au moins 4 h), pour prendre l'article du matin ET celui de l'après-midi
  // dès qu'ils sortent de l'Usine, sans attendre une heure fixe. Un brouillon n'est pris que 20 minutes après sa création : l'Usine a fini
  // d'y poser ses images et ses graphiques.
  if (!a.jours.includes(z.jour) || z.min < debut || z.min > Math.max(debut + 240, 19 * 60)) return "hors créneau";
  // 11/12/2026 (Jonathan) : le premium de la semaine est rédigé le lundi à 20 h ; il est relu le lendemain avec les articles du jour.
  // La fenêtre part donc de la veille à 18 h (heure de Zurich), et non plus de minuit.
  const minuit = new Date(Date.parse(minuitZurich()) - 6 * 3600e3).toISOString();
  const r = await ghost(`posts/?filter=${encodeURIComponent(`status:draft+created_at:>'${minuit.slice(0, 19).replace("T", " ")}'`)}&limit=20&fields=id,title,email_only,created_at&include=tags`);
  // deno-lint-ignore no-explicit-any
  const tous = (r.posts || []).filter((p: any) => !p.email_only && !(p.tags || []).some((t: any) => ["videos", "hash-version-longue"].includes(String(t.slug))));
  if (!tous.length) return "aucun brouillon du jour (ni de la veille au soir)";
  // deno-lint-ignore no-explicit-any
  const recents = tous.filter((p: any) => !(Date.now() - new Date(String(p.created_at || 0)).getTime() < 20 * 60000));
  if (!recents.length) return "brouillon trop récent (moins de 20 min)";
  // Seulement les articles de l'Usine (27/11/2026, Jonathan) : ni une annonce ni un édito écrits à la main. Seul signal fiable, posé par l'Usine
  // au moment où elle crée le brouillon : son rapport (usine_rapports) ou son événement « brouillon » (usine_evenements). Les autres articles
  // se relisent à la demande, avec le bouton « Relire ».
  const idsR = recents.map((p: { id: string }) => String(p.id));
  const [rp, ev] = await Promise.all([
    db.from("usine_rapports").select("post_id").in("post_id", idsR),
    db.from("usine_evenements").select("donnees").eq("genre", "brouillon").gte("at", new Date(Date.now() - 36 * 3600e3).toISOString()).limit(200),
  ]);
  // deno-lint-ignore no-explicit-any
  const usine = new Set<string>([...(rp.data || []).map((x: any) => String(x.post_id)), ...(ev.data || []).map((x: any) => String(x.donnees?.post_id || ""))]);
  // deno-lint-ignore no-explicit-any
  const posts = recents.filter((p: any) => usine.has(String(p.id)));
  if (!posts.length) return "aucun brouillon de l’Usine à relire";
  const { data: deja0 } = await db.from("wl_relectures").select("post_id,meta").gte("created_at", minuit).in("post_id", posts.map((p: { id: string }) => p.id));
  const deja = (deja0 || []).filter((r: { meta?: { mode?: string } }) => r.meta?.mode !== "actu_premium");
  const faits = new Set((deja || []).map((x: { post_id: string }) => x.post_id));
  const lances: string[] = [];
  for (const p of posts) { if (faits.has(p.id)) continue; try { await lancer(p.id, "auto", true); lances.push(court(p.title, 60)); } catch (e) { lances.push(court(p.title, 40) + " : " + court((e as Error).message, 120)); } }
  return lances.length ? "lancées : " + lances.join(" ; ") : "déjà relus";
}

// ---------- Graphiques refaits ----------
// deno-lint-ignore no-explicit-any
function specGraphique(r: any) {
  if (!r || typeof r !== "object") return null;
  // deno-lint-ignore no-explicit-any
  const series = (Array.isArray(r.series) ? r.series : []).slice(0, 6).map((s: any) => ({ nom: court(s?.nom, 80), points: (Array.isArray(s?.points) ? s.points : []).slice(0, 24).map((p: any) => ({ label: court(p?.label, 60), valeur: Number(p?.valeur) })).filter((p: { label: string; valeur: number }) => p.label && Number.isFinite(p.valeur)) })).filter((s: { points: unknown[] }) => s.points.length);
  const nb = series.reduce((a: number, s: { points: unknown[] }) => a + s.points.length, 0);
  if (nb < 2) return null; // un graphique est une relation : au moins deux valeurs
  return { titre: court(r.titre, 160), type: ["barres", "barres_horizontales", "barres_groupees", "courbe"].includes(String(r.type)) ? String(r.type) : "barres", unite: court(r.unite, 40), series, source: court(r.source, 400), legende: court(r.legende, 500), changement: court(r.changement, 400) };
}
const slugDe = (t: string) => String(t || "graphique").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "graphique";
// deno-lint-ignore no-explicit-any
async function majGraphe(id: number, k: number, patch: Record<string, unknown>): Promise<any[]> {
  const { data } = await db.from("wl_relectures").select("graphes").eq("id", id).limit(1);
  // deno-lint-ignore no-explicit-any
  const l: any[] = Array.isArray(data?.[0]?.graphes) ? data![0].graphes : [];
  const i = l.findIndex((g) => g.k === k);
  const g = { ...(i >= 0 ? l[i] : { k }), ...patch, maj: new Date().toISOString() };
  if (i >= 0) l[i] = g; else l.push(g);
  await db.from("wl_relectures").update({ graphes: l, updated_at: new Date().toISOString() }).eq("id", id);
  return l;
}
async function lancerGraphique(id: number, k: number) {
  const { data } = await db.from("wl_relectures").select("id,titre,statut,resultat,graphes").eq("id", id).limit(1);
  const row = data && data[0]; if (!row) throw new Error("relecture introuvable");
  const g = (row.resultat?.graphiques || [])[k];
  if (!g || !g.src) throw new Error("graphique introuvable");
  if (!g.refaire) throw new Error("le Correcteur n’a pas fourni de données corrigées pour ce graphique : relancez la relecture");
  const deja = (row.graphes || []).find((x: { k: number; statut: string }) => x.k === k);
  if (deja && ["en_cours", "pret"].includes(deja.statut)) return { ok: true, deja: deja.statut };
  const nom = "chart-" + slugDe(row.titre) + "-" + (k + 1) + "-corrige.jpg";
  const params = await paramsGraphique(row, g, k, nom);
  // Appel DIRECT (24/10/2026) : en traitement par lot, un graphique a attendu 6 heures. Depuis le 27/10 il passe par le relais n8n
  // (une tâche de fond Supabase est coupée à 150 s) ; le tic la déclare en erreur si elle n'a pas abouti au bout de 20 minutes.
  await majGraphe(id, k, { statut: "en_cours", batch_id: null, nom, src_avant: g.src, legende: g.refaire.legende || "", alt: g.refaire.titre || "", erreur: null, lance: new Date().toISOString() });
  try { await relais({ genre: "graphique", id, k, nom, tour: 0 }, params, BETAS_GRAPHIQUE); }
  catch (e) { await majGraphe(id, k, { statut: "erreur", erreur: court((e as Error).message, 200) }); }
  return { ok: true };
}
// Requête de refonte d'un graphique (reconstruite à l'identique pour chaque tour repris par le relais).
// deno-lint-ignore no-explicit-any
async function paramsGraphique(row: any, g: any, k: number, nom: string): Promise<any> {
  const img = await imageB64(g.src);
  // deno-lint-ignore no-explicit-any
  const contenu: any[] = [{ type: "text", text: [
    "Refais un graphique d'article Posthumain (« " + court(row.titre, 160) + " ») avec le skill generate-charts : lis son SKILL.md et ses références, et applique sa charte (palette Posthumain, accents français corrects, lisible sur téléphone, largeur normale).",
    "Données à tracer, déjà vérifiées et sourcées par le Correcteur : n'en change aucune valeur, n'en ajoute aucune.\n" + JSON.stringify(g.refaire, null, 1),
    "Problème du graphique d'origine : " + (g.note || "(non précisé)") + (g.refaire.changement ? "\nCe qui doit changer : " + g.refaire.changement : ""),
    img ? "Le graphique d'origine est joint : garde son propos et son style, corrige seulement ce qui est faux." : "",
    "Rends UN SEUL fichier image JPEG nommé " + nom + " (rien d'autre), puis réponds en une phrase.",
  ].filter(Boolean).join("\n\n") }];
  if (img) contenu.push({ type: "image", source: { type: "base64", ...img } });
  const params = { model: MODELE_GRAPHIQUE, max_tokens: 16000, thinking: { type: "adaptive" }, output_config: { effort: "medium" }, container: { skills: [{ type: "custom", skill_id: SKILL_GRAPHIQUES, version: "latest" }] },
    tools: [{ type: "code_execution_20250825", name: "code_execution" }], messages: [{ role: "user", content: contenu }] };
  return params;
}
// deno-lint-ignore no-explicit-any
async function recevoirGraphique(row: any, k: number, nom: string, msg: any) {
  const ids = fichiers(msg?.content);
  if (!ids.length) { await majGraphe(row.id, k, { statut: "erreur", erreur: "aucune image produite (" + (msg?.stop_reason || "?") + ")" }); return "erreur"; }
  const fid = ids[ids.length - 1];
  const fr = await anthropic("files/" + fid + "/content", {}, BETAS_GRAPHIQUE);
  if (!fr.ok) { await majGraphe(row.id, k, { statut: "erreur", erreur: "image illisible (" + fr.status + ")" }); return "erreur"; }
  const bytes = new Uint8Array(await fr.arrayBuffer());
  const dim = dimensionsImage(bytes);
  if (!dim) { await majGraphe(row.id, k, { statut: "erreur", erreur: "le fichier produit n’est pas une image JPEG ou PNG" }); return "erreur"; }
  const png = bytes[0] === 0x89;
  const src = await ghostTeleverser(bytes, png ? String(nom).replace(/\.jpg$/, ".png") : nom, png ? "image/png" : "image/jpeg");
  await majGraphe(row.id, k, { statut: "pret", src, largeur: dim.largeur, hauteur: dim.hauteur, erreur: null });
  anthropic("files/" + fid, { method: "DELETE" }, BETAS_GRAPHIQUE).catch(() => null);
  const { data } = await db.from("wl_relectures").select("meta").eq("id", row.id).limit(1);
  if (!data?.[0]?.meta?.essai) await pushValideurs(row.id, "🎨 Graphique refait", "« " + court(row.titre, 90) + " » : le graphique corrigé est prêt à valider.");
  return "prêt";
}
// deno-lint-ignore no-explicit-any
function fichiers(o: any, out: string[] = []): string[] { if (!o || typeof o !== "object") return out; if (typeof o.file_id === "string") out.push(o.file_id); for (const v of Array.isArray(o) ? o : Object.values(o)) fichiers(v, out); return out; }
async function ghostTeleverser(bytes: Uint8Array, nom: string, mime: string): Promise<string> {
  const fd = new FormData(); fd.append("file", new Blob([bytes], { type: mime }), nom); fd.append("purpose", "image"); fd.append("ref", nom);
  const r = await fetch(ghostUrl() + "/ghost/api/admin/images/upload/", { method: "POST", signal: AbortSignal.timeout(30000), headers: { Authorization: "Ghost " + (await ghostToken()), "Accept-Version": "v5.0" }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.images?.[0]?.url) throw new Error("téléversement Ghost refusé (" + r.status + ")");
  return String(j.images[0].url);
}
// Refontes en cours : appel direct (pas de batch_id) déclaré en erreur après 15 minutes ; anciens lots encore suivis jusqu'à leur fin.
async function suivreGraphiques() {
  const { data, error } = await db.from("wl_relectures").select("id,titre,graphes,lance_par,meta").neq("graphes", "[]").order("updated_at", { ascending: false }).limit(30);
  const res: string[] = error ? ["graphiques illisibles : " + court(error.message, 160)] : [];
  for (const row of data || []) for (const g of (row.graphes || []).filter((x: { statut: string }) => x.statut === "en_cours")) {
    try {
      if (!g.batch_id) {
        if (Date.now() - Date.parse(g.lance || g.maj) > DIRECT_MAX_MS) { await majGraphe(row.id, g.k, { statut: "erreur", erreur: "refonte interrompue : relancez-la" }); res.push("g" + row.id + "." + g.k + " : interrompue"); }
        continue;
      }
      const r = await anthropic("messages/batches/" + g.batch_id, {}, BETAS_GRAPHIQUE); const b = await r.json().catch(() => ({}));
      if (!r.ok) { res.push("g" + row.id + "." + g.k + " : lot illisible " + r.status); continue; }
      if (b.processing_status !== "ended") { res.push("g" + row.id + "." + g.k + " : lot " + b.processing_status); if (Date.now() - Date.parse(g.lance || g.maj) > 26 * 3600e3) await majGraphe(row.id, g.k, { statut: "erreur", erreur: "refonte expirée" }); continue; }
      const t = await (await anthropic("messages/batches/" + g.batch_id + "/results", {}, BETAS_GRAPHIQUE)).text();
      // deno-lint-ignore no-explicit-any
      let item: any = null; for (const l of t.split("\n").filter((x) => x.trim())) { try { const o = JSON.parse(l); if (o.custom_id === "gr-" + row.id + "-" + g.k) item = o; } catch (_) { /* ligne suivante */ } }
      if (!item || item.result?.type !== "succeeded") { await majGraphe(row.id, g.k, { statut: "erreur", erreur: "refonte : " + court(item?.result?.error?.error?.message || item?.result?.type || "résultat absent", 200) }); continue; }
      res.push("g" + row.id + "." + g.k + " : " + await recevoirGraphique(row, g.k, g.nom, item.result.message));
    } catch (e) { res.push("g" + row.id + "." + g.k + " : " + court((e as Error).message, 160)); }
  }
  return res;
}
// Applique dans le Lexical les graphiques refaits choisis (statut « pret ») ; renvoie les k appliqués.
// deno-lint-ignore no-explicit-any
function graphiquesDans(lex: any, graphes: any[], ks: number[]): number[] {
  const faits: number[] = [];
  for (const g of graphes || []) if (g.statut === "pret" && ks.includes(g.k) && remplacerImage(lex, g.src_avant, { src: g.src, largeur: g.largeur, hauteur: g.hauteur, legende: g.legende, alt: g.alt })) faits.push(g.k);
  return faits;
}

// Le lab affiche « légende actuelle » d'après legende_appliquee : un graphique refait posé apporte la sienne (25/12/2026).
// deno-lint-ignore no-explicit-any
function legendesPosees(resultat: any, graphes: any[], ks: number[], qui: string) {
  const R = resultat || {};
  for (const g of graphes || []) if (ks.includes(g.k) && g.legende && R.graphiques?.[g.k]) R.graphiques[g.k] = { ...R.graphiques[g.k], legende_appliquee: { texte: g.legende, le: new Date().toISOString(), par: qui } };
  return R;
}

// ---------- Légende d'un graphique (04/12/2026) ----------
// Image actuelle du graphique k dans l'article : le graphique refait s'il a déjà été posé, sinon celui d'origine.
// deno-lint-ignore no-explicit-any
function srcActuel(row: any, k: number): string {
  const g = (row.resultat?.graphiques || [])[k] || {}, j = (row.graphes || []).find((x: { k: number }) => x.k === k);
  return j && j.statut === "applique" && j.src ? String(j.src) : String(g.src || "");
}
async function proposerLegende(id: number, k: number, qui: string) {
  const { data } = await db.from("wl_relectures").select("id,post_id,titre,resultat,graphes").eq("id", id).limit(1);
  const row = data && data[0]; if (!row) return { ok: false, why: "relecture introuvable" };
  const g = (row.resultat?.graphiques || [])[k]; if (!g) return { ok: false, why: "graphique introuvable" };
  // Un graphique refait arrive avec SA légende (25/12/2026) : corriger celle de l'ancienne image n'aurait pas de sens.
  const refait = (row.graphes || []).find((x: { k: number }) => x.k === k)?.statut;
  if (refait === "pret") return { ok: false, why: "rien à faire ici : le graphique refait a déjà sa propre légende, elle sera posée avec lui quand vous validerez" };
  if (refait === "en_cours") return { ok: false, why: "le graphique est en cours de refonte : il arrivera avec sa propre légende" };
  // La légende lue DANS l'article (et non celle du jour de la relecture) : c'est elle qu'on remplace.
  const src = srcActuel(row, k), bloc = extraireBlocs((await lirePost(row.post_id)).lexical).find((x: Bloc) => x.src === src);
  if (!bloc) return { ok: false, why: "le graphique n’est plus dans l’article (remplacé ou supprimé)" };
  const actuelle = String(bloc.legende || "");
  const contenu: unknown[] = [];
  if (/^https:\/\//.test(src)) contenu.push({ type: "image", source: { type: "url", url: src } });
  contenu.push({ type: "text", text: [
    "Article Posthumain : « " + court(row.titre, 200) + " ».",
    "Légende actuelle du graphique : « " + (actuelle || "(aucune)") + " »",
    "Audit du Correcteur : " + (g.note || "(aucun)"),
    g.a_corriger ? "Ce qu'il faut corriger : " + g.a_corriger : "",
    g.refaire?.source ? "Source exacte des chiffres : " + g.refaire.source : "",
    g.legende_corrigee ? "Légende proposée par l'audit : « " + g.legende_corrigee + " »" : "",
    "Le graphique joint reste tel qu'il est : la légende doit décrire ce qu'il montre (mêmes chiffres, même période, même source). Si l'audit demande de changer les données du graphique lui-même, cela ne concerne pas la légende.",
    "Si la légende actuelle doit être corrigée : écris-la en français, même style et même longueur à peu près, avec la source, en ne changeant que ce que l'audit signale. Si elle décrit déjà bien le graphique joint : dis qu'il n'y a rien à changer. Rends ta réponse avec l'outil rendre_legende.",
  ].filter(Boolean).join("\n") });
  const r = await anthropic("messages", { method: "POST", body: JSON.stringify({ model: MODELE, max_tokens: 2000, thinking: { type: "adaptive" }, output_config: { effort: "medium" }, tools: [OUTIL_LEGENDE], tool_choice: { type: "auto" }, messages: [{ role: "user", content: contenu }] }) });
  // deno-lint-ignore no-explicit-any
  const msg: any = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, why: "le Correcteur n’a pas pu écrire la légende (" + r.status + ")" };
  try { const u = msg.usage || {}; await db.from("wl_couts").insert({ membre: qui || null, usage: "relecture_legende", modele: String(msg.model || MODELE), tokens_in: Number(u.input_tokens || 0) + Number(u.cache_read_input_tokens || 0) + Number(u.cache_creation_input_tokens || 0), tokens_out: Number(u.output_tokens || 0), cout_eur: Math.round(((Number(u.input_tokens || 0) * 4 + Number(u.output_tokens || 0) * 20) / 1e6) * 0.92 * 1e5) / 1e5 }); } catch (_) { /* coût non noté */ }
  return lireReponseLegende(msg.content, actuelle);
}
async function appliquerLegende(id: number, k: number, legende: string, qui: string) {
  const texte = court(legende, 600);
  if (!texte) return { ok: false, why: "légende vide" };
  const { data } = await db.from("wl_relectures").select("id,post_id,resultat,graphes").eq("id", id).limit(1);
  const row = data && data[0]; if (!row) return { ok: false, why: "relecture introuvable" };
  if (!(row.resultat?.graphiques || [])[k]) return { ok: false, why: "graphique introuvable" };
  const src = srcActuel(row, k);
  for (let essai = 0; essai < 2; essai++) {
    const p = await lirePost(row.post_id);
    const lex = JSON.parse(p.lexical);
    if (!remplacerLegende(lex, src, texte)) return { ok: false, why: "le graphique n’est plus dans l’article (remplacé ou supprimé)" };
    try { await ghost(`posts/${p.id}/`, "PUT", { posts: [{ lexical: JSON.stringify(lex), updated_at: p.updated_at }] }); }
    catch (e) { if ((e as { statut?: number }).statut === 409 && essai === 0) continue; throw e; }
    const R = row.resultat; R.graphiques[k] = { ...R.graphiques[k], legende_appliquee: { texte, le: new Date().toISOString(), par: qui } };
    await db.from("wl_relectures").update({ resultat: R }).eq("id", row.id);
    return { ok: true, legende: texte };
  }
  return { ok: false, why: "Ghost a refusé l’enregistrement : réessayez" };
}

// ---------- Valider : appliquer dans Ghost ----------
// deno-lint-ignore no-explicit-any
async function valider(b: any, me: Membre) {
  const { data } = await db.from("wl_relectures").select("*").eq("id", Number(b.id)).limit(1);
  const row = data && data[0];
  if (!row) throw new Error("relecture introuvable");
  if (row.statut !== "prete") throw new Error(row.statut === "validee" ? "déjà validée" : "cette relecture n’est pas prête (" + row.statut + ")");
  if (estConv(row)) return await validerConversion(row, b, me);
  const R = row.resultat || {};
  const tout = b.tout === true;
  const cIdx: number[] = tout ? (R.corrections || []).map((_: unknown, k: number) => k) : (Array.isArray(b.corrections) ? b.corrections : []).map(Number).filter((k: number) => R.corrections && R.corrections[k]);
  const iIdx: number[] = tout ? (R.insertions || []).map((_: unknown, k: number) => k) : (Array.isArray(b.insertions) ? b.insertions : []).map(Number).filter((k: number) => R.insertions && R.insertions[k]);
  const corrections = cIdx.map((k) => R.corrections[k]), insertions = iIdx.map((k) => R.insertions[k]);
  for (let essai = 0; essai < 2; essai++) {
    const p = await lirePost(row.post_id);
    // article publié : les corrections validées partent en ligne (statut inchangé)
    // deno-lint-ignore no-explicit-any
    const maj: any = { updated_at: p.updated_at };
    let res = { appliquees: [] as number[], inserees: [] as number[], conflits: [] as { ref: string; raison: string }[] };
    const gKs: number[] = tout ? (row.graphes || []).filter((g: { statut: string }) => g.statut === "pret").map((g: { k: number }) => g.k) : (Array.isArray(b.graphiques) ? b.graphiques : []).map(Number);
    let lex = null, gFaits: number[] = [];
    if (corrections.length || insertions.length) { const a = appliquer(p.lexical, row.blocs || [], corrections, insertions); lex = a.lexical; res = a; }
    if (gKs.length) { lex = lex || JSON.parse(p.lexical); gFaits = graphiquesDans(lex, row.graphes || [], gKs); }
    if (lex) maj.lexical = JSON.stringify(lex);
    const titre = typeof b.titre === "string" ? court(b.titre, 255) : (tout && R.titre ? R.titre.nouveau : "");
    if (titre && titre !== p.title) maj.title = titre;
    if ((tout || b.extrait) && R.extrait) maj.custom_excerpt = court(R.extrait.nouveau, 300);
    if ((tout || b.meta_title) && R.meta_title) maj.meta_title = court(R.meta_title.nouveau, 300);
    if ((tout || b.meta_description) && R.meta_description) maj.meta_description = court(R.meta_description.nouveau, 500);
    if (Object.keys(maj).length === 1) throw new Error("aucune correction choisie");
    try {
      await ghost(`posts/${p.id}/`, "PUT", { posts: [maj] });
    } catch (e) { if ((e as { statut?: number }).statut === 409 && essai === 0) continue; throw e; }
    const appliquees = { corrections: res.appliquees.map((k) => cIdx[k]), insertions: res.inserees.map((k) => iIdx[k]), conflits: res.conflits.map((c) => ({ ...c, ref: (c.ref[0] === "c" ? "c" + cIdx[Number(c.ref.slice(1))] : "i" + iIdx[Number(c.ref.slice(1))]) })),
      titre: maj.title || null, extrait: !!maj.custom_excerpt, meta_title: !!maj.meta_title, meta_description: !!maj.meta_description, graphiques: gFaits };
    if (gFaits.length) await db.from("wl_relectures").update({ resultat: legendesPosees(row.resultat, row.graphes, gFaits, me.id), graphes: (row.graphes || []).map((g: { k: number }) => (gFaits.includes(g.k) ? { ...g, statut: "applique" } : g)) }).eq("id", row.id);
    await db.from("wl_relectures").update({ statut: "validee", appliquees, validee_le: new Date().toISOString(), validee_par: me.id, updated_at: new Date().toISOString() }).eq("id", row.id);
    return { ok: true, id: row.id, appliquees };
  }
  throw new Error("Ghost a refusé l’enregistrement (article modifié au même moment) : réessayez");
}

// ---------- ⚖️ IA contre la journaliste (25/11/2026, demande de Jonathan du 25/10 ; comparaison.ts) ----------
// Mesurer si le Correcteur relit aussi bien que la journaliste les articles sortis de l'Usine. Chaîne À PART des relectures (table
// wl_comparaisons) : une comparaison n'apparaît jamais dans « Prêtes à valider », ne refait aucun graphique et n'écrit RIEN dans Ghost.
//  - comparer { post_id } (bouton du rédacteur en chef, ou tirage du lundi) : version d'origine de l'Usine = première version de
//    l'historique Ghost (raison « initial_revision ») ; le travail de la journaliste = ce qu'elle a changé jusqu'à sa dernière version.
//  - statut « relecture » : le Correcteur relit la version d'origine À L'AVEUGLE (même requête qu'une relecture normale, par lot).
//  - statut « jugement » : un juge (Opus 5.5, effort élevé, vérifications web) reçoit les deux relectures sous les noms A et B, en
//    alternance d'une comparaison à l'autre, sans savoir laquelle vient de l'IA. Verdict + notes + constats → statut « prete », notification au rédacteur en chef.
//  - suivi par le tic, après les relectures ; lots seulement (pas de relais direct : rien ne presse), abandon au bout de 26 h.
type CmpAuto = { actif: boolean; nombre: number };
async function lireCmpAuto(): Promise<CmpAuto> {
  let o: Partial<CmpAuto> = {}; try { o = JSON.parse(await reglage("comparaison_auto") || "{}"); } catch { o = {}; }
  return { actif: o.actif === true, nombre: Math.min(5, Math.max(1, Math.round(Number(o.nombre)) || 2)) };
}
const normNom = (s: unknown) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
async function nomMembre(id: string | null) { const m = (await equipe(db)).find((x) => x.id === id); return m ? m.nom : ""; }
// Article + historique des versions, de la plus ancienne à la plus récente ; qui(r) = la journaliste de l'équipe qui a enregistré r.
async function lireRevisions(postId: string) {
  if (!/^[a-f0-9]{24}$/.test(postId)) throw new Error("identifiant d’article invalide");
  const p = (await ghost(`posts/${postId}/?formats=lexical&include=tags,authors,post_revisions,post_revisions.author&fields=${CHAMPS},lexical,published_at`)).posts?.[0];
  if (!p) throw new Error("article introuvable dans Ghost");
  const journalistes = (await equipe(db)).filter((m) => !m.chef);
  // deno-lint-ignore no-explicit-any
  const ts = (r: any) => Number(r?.created_at_ts) || Date.parse(String(r?.created_at || "")) || 0;
  // deno-lint-ignore no-explicit-any
  const revs: any[] = (Array.isArray(p.post_revisions) ? p.post_revisions : []).slice().sort((a: any, b: any) => ts(a) - ts(b));
  // deno-lint-ignore no-explicit-any
  const qui = (r: any): Membre | null => { const n = normNom(r?.author?.name), e = String(r?.author?.email || "").toLowerCase(); return journalistes.find((m) => (!!n && normNom(m.nom) === n) || (!!e && m.email === e)) || null; };
  return { p, revs, qui };
}
// Tout ce qu'il faut pour comparer, ou une erreur claire si l'article ne s'y prête pas (aucun appel à Claude ici).
async function preparerComparaison(postId: string) {
  const { p, revs, qui } = await lireRevisions(postId);
  if (p.status !== "published") throw new Error("la comparaison porte sur un article publié (le travail de la journaliste doit être terminé)");
  if (!revs.length || revs[0].reason !== "initial_revision") throw new Error("version d’origine introuvable : Ghost n’a gardé que les " + revs.length + " dernières versions de cet article");
  if (qui(revs[0])) throw new Error("cet article a été écrit par la journaliste elle-même : il n’y a pas de version de l’Usine à comparer");
  const compte: Record<string, number> = {};
  for (const r of revs.slice(1)) { const m = qui(r); if (m) compte[m.id] = (compte[m.id] || 0) + 1; }
  const journaliste = Object.keys(compte).sort((a, b) => compte[b] - compte[a])[0];
  if (!journaliste) throw new Error("aucune version enregistrée par une journaliste dans l’historique de cet article");
  let blocs: Bloc[] = [];
  try { blocs = extraireBlocs(revs[0].lexical); } catch (_) { blocs = []; }
  if (blocs.filter((b) => b.t !== "protege").length < 6) throw new Error("version d’origine trop courte ou illisible pour une comparaison");
  const R: Revision[] = [];
  for (let k = 0; k < revs.length; k++) {
    const r = revs[k]; let textes: string[] = [];
    try { textes = textesDe(extraireBlocs(r.lexical)); } catch (_) { textes = []; }
    if (!textes.length && k > 0) continue;   // version illisible : ignorée (elle fausserait l'attribution des passages)
    R.push({ date: String(r.created_at || ""), auteur: String(r.author?.name || ""), journaliste: qui(r)?.id === journaliste, titre: String(r.title || ""), extrait: String(r.custom_excerpt || ""), textes });
  }
  const humain = changementsHumains(R);
  if (!humain || !nbChangementsJournaliste(humain)) throw new Error("la journaliste n’a modifié aucun passage du texte de cet article");
  return { p, origine: revs[0], blocs, humain, journaliste };
}
// deno-lint-ignore no-explicit-any
async function diagRevisions(postId: string): Promise<any> {
  const { p, revs, qui } = await lireRevisions(postId);
  // deno-lint-ignore no-explicit-any
  const versions = revs.map((r: any) => ({ date: r.created_at, raison: r.reason, statut: r.post_status, auteur: court(r.author?.name, 60), journaliste: qui(r)?.id || null, taille: String(r.lexical || "").length }));
  try {
    const c = await preparerComparaison(postId);
    const par = (k: string) => c.humain.changements.filter((x) => x.par === k).length;
    return { ok: true, titre: p.title, statut: p.status, versions, comparable: true, journaliste: c.journaliste, blocs_origine: c.blocs.length,
      changements: { journaliste: par("journaliste"), mixte: par("mixte"), autre: par("autre"), titre: c.humain.titre?.par || null, extrait: c.humain.extrait?.par || null }, exemple: c.humain.changements.filter((x) => x.par !== "autre").slice(0, 3).map((x) => ({ avant: court(x.avant, 200), apres: court(x.apres, 200), par: x.par })) };
  } catch (e) { return { ok: true, titre: p.title, statut: p.status, versions, comparable: false, raison: court((e as Error).message, 300) }; }
}
// Requête de chaque phase (reconstruite à l'identique pour un tour repris).
// deno-lint-ignore no-explicit-any
async function messagesCmp(row: any, phase: string): Promise<any[]> {
  const m = row.meta || {};
  if (phase === "jugement") return [{ role: "user", content: messageJuge({ titre: String(m.titre || ""), extrait: String(m.extrait || ""), blocs: row.blocs || [], humain: row.humain, ia: row.ia || {}, ordre: row.ordre as Ordre }) }];
  // la version d'origine est présentée au Correcteur comme un brouillon ordinaire : il ne sait pas qu'il est comparé
  return [{ role: "user", content: await messageInitial({ title: m.titre, custom_excerpt: m.extrait, meta_title: "", meta_description: "", og_title: "", twitter_title: "", visibility: m.visibilite, status: "draft",
    tags: (Array.isArray(m.tags) ? m.tags : []).map((name: string) => ({ name })), created_at: m.cree }, row.blocs || []) }];
}
// deno-lint-ignore no-explicit-any
async function paramsCmp(row: any, phase: string, messages: unknown[]) {
  if (phase === "jugement") return { model: MODELE, max_tokens: 20000, thinking: { type: "adaptive" }, output_config: { effort: "high" },
    system: [{ type: "text", text: systemeJuge(), cache_control: { type: "ephemeral" } }],
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 6 }, { type: "web_fetch_20250910", name: "web_fetch", max_uses: 10, max_content_tokens: 6000 }, OUTIL_VERDICT],
    tool_choice: { type: "auto" }, messages };
  const s = await texteSkill();
  const kb = (await contexteKb(db, "redaction", String(row.meta?.titre || "")).catch(() => ({ texte: "" }))).texte;
  return await paramsRequete(systeme(s.skill, s.guide, s.lundi, kb), messages, row?.meta?.modele, row?.meta?.recherches);
}
async function comparer(postId: string, qui: string, auto = false) {
  const { data: deja } = await db.from("wl_comparaisons").select("id,statut").eq("post_id", postId).in("statut", ["relecture", "jugement", "prete"]).order("created_at", { ascending: false }).limit(1);
  if (deja && deja[0]) return { ok: true, id: deja[0].id, deja: deja[0].statut };
  const c = await preparerComparaison(postId);
  await texteSkill();   // échoue ici, avant toute écriture, si le skill de relecture n'est pas enregistré
  const p = c.p, o = c.origine;
  const meta = { titre: String(o.title || ""), extrait: String(o.custom_excerpt || ""), visibilite: p.visibility, cree: p.created_at, tags: (p.tags || []).map((t: { name: string }) => t.name).filter(Boolean),
    titre_final: p.title || "", image: p.feature_image || "", url: p.url || "", editeur: ghostUrl() + "/ghost/#/editor/post/" + p.id, skill: await reglage("relecture_skill_version"), modele: await modeleRelecture(), recherches: await recherchesRelecture(estEnquetePremium(p)) };
  const ligne = { post_id: p.id, titre: p.title || "", statut: "relecture", auto, lance_par: qui, journaliste: c.journaliste, blocs: c.blocs, meta, humain: c.humain };
  const { data: row, error } = await db.from("wl_comparaisons").insert(ligne).select("id").limit(1);
  if (error || !row || !row[0]) throw new Error("enregistrement impossible : " + (error && error.message));
  const id = Number(row[0].id);
  try {
    const batch = await soumettre(id, 0, await paramsCmp(ligne, "relecture", await messagesCmp(ligne, "relecture")), "cmp");
    await db.from("wl_comparaisons").update({ batch_id: batch, updated_at: new Date().toISOString() }).eq("id", id);
  } catch (e) {
    await db.from("wl_comparaisons").update({ statut: "erreur", erreur: court((e as Error).message, 400), updated_at: new Date().toISOString() }).eq("id", id);
    throw e;
  }
  return { ok: true, id };
}
// 22/12/2026 (Jonathan : « faut que je sois vraiment convaincu que c'est beaucoup mieux ») : compter les corrections ne dit pas si
// elles sont justes. Deux relectures du MÊME texte (deux modèles, deux réglages) passent devant le juge des comparaisons, à l'aveugle
// (A / B) et avec ses vérifications web. La ligne vit dans wl_comparaisons en « jugement » (le tic la suit comme une autre), sous un
// post_id « duel:… » pour ne jamais passer pour une comparaison avec la journaliste : dans le verdict, « ia » = la relecture
// « nouveau », « journaliste » = la relecture « ancien ». À écarter une fois lue (elle fausserait le bilan IA / journaliste).
async function duel(idAncien: number, idNouveau: number, place = "") {
  const { data } = await db.from("wl_relectures").select("id,post_id,titre,blocs,meta,resultat").in("id", [idAncien, idNouveau]);
  // deno-lint-ignore no-explicit-any
  const A: any = (data || []).find((r: any) => Number(r.id) === idAncien), B: any = (data || []).find((r: any) => Number(r.id) === idNouveau);
  if (!A || !B || !A.resultat || !B.resultat) return { ok: false, why: "relectures introuvables ou sans résultat" };
  if (JSON.stringify(textesDe(A.blocs || [])) !== JSON.stringify(textesDe(B.blocs || []))) return { ok: false, why: "les deux relectures n’ont pas lu le même texte" };
  // deno-lint-ignore no-explicit-any
  const nouv = (v: any) => (typeof v === "string" ? v : String(v?.nouveau || ""));
  // deno-lint-ignore no-explicit-any
  const ia = (r: any) => ({ titre: nouv(r.resultat.titre), extrait: nouv(r.resultat.extrait), corrections: r.resultat.corrections || [], insertions: r.resultat.insertions || [] });
  const m = A.meta || {}, titre = String(m.titre || A.titre || ""), extrait = String(m.extrait || "");
  // place « A » ou « B » : où mettre la relecture « nouveau », pour équilibrer une série de duels (sinon, selon son numéro)
  const ordre: Ordre = place === "A" ? "ia_A" : place === "B" ? "ia_B" : idNouveau % 2 === 0 ? "ia_B" : "ia_A";
  const a = ia(A), b = ia(B);
  const messages = [{ role: "user", content: messageJugeDuel({ titre, extrait, blocs: A.blocs || [], a: ordre === "ia_A" ? b : a, b: ordre === "ia_A" ? a : b }) }];
  const ligne = { post_id: "duel:" + A.post_id, titre: A.titre || "", statut: "jugement", auto: false, lance_par: "essai", journaliste: "duel", ordre, blocs: A.blocs, ia: b,
    meta: { titre, extrait, duel: { ancien: idAncien, nouveau: idNouveau, modele_ancien: m.modele || MODELE, modele_nouveau: B.meta?.modele || MODELE } },
    humain: { changements: [], titre: null, extrait: null, versions: 0, versions_journaliste: 0, origine_le: "", fin_le: "" }, suite: { messages } };
  const { data: row, error } = await db.from("wl_comparaisons").insert(ligne).select("id").limit(1);
  if (error || !row || !row[0]) throw new Error("enregistrement impossible : " + (error && error.message));
  const id = Number(row[0].id);
  try {
    const batch = await soumettre(id, 0, await paramsCmp(ligne, "jugement", messages), "cmpj");
    await db.from("wl_comparaisons").update({ batch_id: batch, updated_at: new Date().toISOString() }).eq("id", id);
  } catch (e) {
    await db.from("wl_comparaisons").update({ statut: "erreur", erreur: court((e as Error).message, 400), updated_at: new Date().toISOString() }).eq("id", id);
    throw e;
  }
  return { ok: true, id, ordre };
}
// Un lot est revenu : tour repris, ou passage de la relecture au jugement, ou verdict.
// deno-lint-ignore no-explicit-any
async function avancerComparaison(row: any, msg: any): Promise<string> {
  const now = new Date().toISOString(), phase = String(row.statut);
  const cout = Math.round(((Number(row.cout_eur) || 0) + coutDe(msg.usage)) * 1e4) / 1e4;
  try { const u = msg.usage || {}; await db.from("wl_couts").insert({ membre: row.lance_par || null, usage: "comparaison", modele: String(msg.model || MODELE), tokens_in: Number(u.input_tokens || 0) + Number(u.cache_read_input_tokens || 0) + Number(u.cache_creation_input_tokens || 0), tokens_out: Number(u.output_tokens || 0), cout_eur: coutDe(u) }); } catch (_) { /* facultatif */ }
  // deno-lint-ignore no-explicit-any
  const contenu: any[] = Array.isArray(msg.content) ? msg.content : [];
  const nomOutil = phase === "jugement" ? "rendre_verdict" : "rendre_relecture";
  const outil = contenu.find((c) => c.type === "tool_use" && c.name === nomOutil);
  const echec = async (why: string) => { await db.from("wl_comparaisons").update({ statut: "erreur", erreur: why, cout_eur: cout, suite: null, updated_at: now }).eq("id", row.id); return "erreur"; };
  if (!outil && (msg.stop_reason === "pause_turn" || msg.stop_reason === "end_turn") && Number(row.tours) < 6) {
    const base = row.suite && Array.isArray(row.suite.messages) ? row.suite.messages : await messagesCmp(row, phase);
    const messages = base.concat([{ role: "assistant", content: contenu }]).concat(msg.stop_reason === "end_turn" ? [{ role: "user", content: "Rends maintenant le résultat complet avec l’outil « " + nomOutil + " » (un seul appel)." }] : []);
    const batch = await soumettre(row.id, Number(row.tours) + 1, await paramsCmp(row, phase, messages), "cmp");
    await db.from("wl_comparaisons").update({ batch_id: batch, tours: Number(row.tours) + 1, suite: { messages }, cout_eur: cout, updated_at: now }).eq("id", row.id);
    return "relancé";
  }
  if (!outil) return await echec(msg.stop_reason === "max_tokens" ? "réponse trop longue (max_tokens) : relancez la comparaison" : (phase === "jugement" ? "le juge" : "le Correcteur") + " n’a pas rendu de résultat (" + msg.stop_reason + ")");
  // deno-lint-ignore no-explicit-any
  const o: any = outil.input || {}, m = row.meta || {};
  if (phase !== "jugement") {
    const n = normaliserCorrections(o, row.blocs || []);
    const nouveau = (v: unknown, avant: string, max: number) => { const x = court(v && typeof v === "object" ? (v as { nouveau?: string }).nouveau : "", max); return x && x !== avant ? x : ""; };
    const ia = { resume: court(o.resume, 800), titre: nouveau(o.titre, String(m.titre || ""), 200), extrait: nouveau(o.extrait, String(m.extrait || ""), 300), corrections: n.corrections, insertions: n.insertions,
      stats: { tours: Number(row.tours) + 1, recherches: Number(msg.usage?.server_tool_use?.web_search_requests || 0), pages: contenu.filter((c) => c.type === "server_tool_use" && c.name === "web_fetch").length } };
    // A / B en alternance d'une comparaison à l'autre (26/11/2026) : au tirage au sort, l'IA a été « A » cinq fois de suite sur les cinq
    // premiers essais. L'alternance garantit que le bilan ne dépend pas d'une préférence du juge pour l'une des deux places.
    const ordre: Ordre = Number(row.id) % 2 === 0 ? "ia_B" : "ia_A";
    const suivante = { ...row, ia, ordre };
    const batch = await soumettre(row.id, 0, await paramsCmp(suivante, "jugement", await messagesCmp(suivante, "jugement")), "cmpj");
    await db.from("wl_comparaisons").update({ statut: "jugement", ia, ordre, batch_id: batch, tours: 0, suite: null, cout_eur: cout, updated_at: now }).eq("id", row.id);
    return "relue, au juge";
  }
  const nom = await nomMembre(row.journaliste);
  const verdict = mapperVerdict(o, row.ordre as Ordre, nom);
  await db.from("wl_comparaisons").update({ statut: "prete", verdict, cout_eur: cout, suite: null, erreur: null, updated_at: now }).eq("id", row.id);
  if (row.lance_par !== "essai") await pushChefs("⚖️ Comparaison prête", "« " + court(row.titre, 80) + " » : " + (verdict.gagnant === "ia" ? "avantage au Correcteur (IA)" : verdict.gagnant === "journaliste" ? "avantage à " + (nom || "la journaliste") : "égalité") + ".");
  return "prête (" + verdict.gagnant + ")";
}
async function suivreComparaisons(): Promise<string[]> {
  const { data, error } = await db.from("wl_comparaisons").select("*").in("statut", ["relecture", "jugement"]).order("created_at").limit(6);
  const res: string[] = error ? ["comparaisons illisibles : " + court(error.message, 160)] : [];
  for (const row of data || []) {
    const nom = "c" + row.id;
    try {
      const depuis = Date.now() - Date.parse(row.updated_at || row.created_at);
      if (!row.batch_id) { if (depuis > 10 * 60e3) await db.from("wl_comparaisons").update({ statut: "erreur", erreur: "envoi interrompu : relancez la comparaison", updated_at: new Date().toISOString() }).eq("id", row.id); continue; }
      const r = await anthropic("messages/batches/" + row.batch_id); const b = await r.json().catch(() => ({}));
      if (!r.ok) { res.push(nom + " : lot illisible " + r.status); continue; }
      if (b.processing_status !== "ended") {
        if (depuis > 26 * 3600e3) { await db.from("wl_comparaisons").update({ statut: "erreur", erreur: "lot sans réponse depuis plus d’un jour : relancez la comparaison", updated_at: new Date().toISOString() }).eq("id", row.id); res.push(nom + " : expirée"); }
        else res.push(nom + " : " + row.statut + ", lot " + b.processing_status + " depuis " + Math.round(depuis / 60e3) + " min");
        continue;
      }
      const lignes = (await (await anthropic("messages/batches/" + row.batch_id + "/results")).text()).split("\n").filter((x) => x.trim());
      // deno-lint-ignore no-explicit-any
      let item: any = null; for (const l of lignes) { try { const o = JSON.parse(l); if (/^cmpj?-/.test(String(o.custom_id || ""))) item = o; } catch (_) { /* ligne suivante */ } }
      if (!item || item.result?.type !== "succeeded") {
        const why = item ? (item.result?.type === "errored" ? court(item.result?.error?.error?.message || item.result?.error?.message || "erreur", 300) : String(item.result?.type)) : "résultat absent";
        await db.from("wl_comparaisons").update({ statut: "erreur", erreur: (row.statut === "jugement" ? "Juge : " : "Correcteur : ") + why, updated_at: new Date().toISOString() }).eq("id", row.id);
        res.push(nom + " : erreur"); continue;
      }
      res.push(nom + " : " + await avancerComparaison(row, item.result.message));
    } catch (e) { res.push(nom + " : " + court((e as Error).message, 200)); }
  }
  return res;
}
// Contrôle périodique : le lundi matin (6 h – 12 h, Zurich), « nombre » articles publiés depuis 7 jours, relus par une journaliste et
// jamais comparés, tirés au hasard. La semaine est marquée AVANT le tirage : un incident ne relance jamais de comparaisons payantes.
async function comparaisonAuto(): Promise<string> {
  const a = await lireCmpAuto(); if (!a.actif) return "désactivée";
  const z = zurich(); if (z.jour !== 1 || z.min < 360 || z.min > 720) return "hors créneau";
  const semaine = minuitZurich();
  if (await reglage("comparaison_auto_semaine") === semaine) return "déjà faite cette semaine";
  await ecrireReglage("comparaison_auto_semaine", semaine);
  const depuis = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19).replace("T", " ");
  const r = await ghost(`posts/?filter=${encodeURIComponent(`status:published+published_at:>'${depuis}'+tag:-videos`)}&limit=40&fields=id,title,email_only`);
  // deno-lint-ignore no-explicit-any
  let posts: any[] = (r.posts || []).filter((p: any) => !p.email_only);
  if (!posts.length) return "aucun article publié cette semaine";
  const { data: vus } = await db.from("wl_comparaisons").select("post_id").in("post_id", posts.map((p) => p.id));
  const faits = new Set((vus || []).map((x: { post_id: string }) => x.post_id));
  posts = posts.filter((p) => !faits.has(p.id)).map((p) => ({ p, k: Math.random() })).sort((x, y) => x.k - y.k).map((x) => x.p);
  const lancees: string[] = []; let essais = 0;
  for (const p of posts) {
    if (lancees.length >= a.nombre || essais >= 12) break;
    essais++;
    try { const c = await comparer(p.id, "auto", true); if (c.ok && !("deja" in c)) lancees.push(court(p.title, 60)); } catch (_) { /* pas un article de l'Usine relu par une journaliste : au suivant */ }
  }
  return lancees.length ? "lancées : " + lancees.join(" ; ") : "aucun article relu par une journaliste cette semaine";
}
async function listeComparaisons() {
  const { data } = await db.from("wl_comparaisons").select("id,post_id,titre,statut,auto,journaliste,meta,verdict,erreur,cout_eur,created_at,updated_at").neq("statut", "ecartee").order("created_at", { ascending: false }).limit(60);
  const L = data || [];
  const noms: Record<string, string> = {}; for (const m of await equipe(db)) noms[m.id] = m.nom;
  // deno-lint-ignore no-explicit-any
  const lignes = L.map((r: any) => ({ id: r.id, post_id: r.post_id, titre: r.titre, statut: r.statut, auto: r.auto, journaliste: r.journaliste, journaliste_nom: noms[r.journaliste] || "", erreur: r.erreur, cree: r.created_at, maj: r.updated_at, cout_eur: r.cout_eur,
    image: r.meta?.image || "", url: r.meta?.url || "", gagnant: r.verdict?.gagnant || null, notes: r.verdict?.notes || null, resume: r.verdict?.resume || "" }));
  // deno-lint-ignore no-explicit-any
  return { ok: true, comparaisons: lignes, bilan: bilan(L.filter((r: any) => r.statut === "prete").map((r: any) => ({ verdict: r.verdict, cree: r.created_at }))), auto: await lireCmpAuto() };
}

// ---------- Liste pour la page ----------
// deno-lint-ignore no-explicit-any
function resumeLigne(r: any) {
  const R = r.resultat || {};
  return { id: r.id, post_id: r.post_id, titre: r.titre, mode: r.meta?.mode || "relecture", statut: r.statut, auto: r.auto, erreur: r.erreur, cree: r.created_at, maj: r.updated_at, validee_le: r.validee_le, cout_eur: r.cout_eur,
    image: r.meta?.image || "", editeur: r.meta?.editeur || "", apercu: r.meta?.apercu || "", visibilite: r.meta?.visibilite || "",
    nb: (R.corrections || []).length + (R.insertions || []).length + (R.titre ? 1 : 0) + (R.extrait ? 1 : 0) + (R.meta_title ? 1 : 0) + (R.meta_description ? 1 : 0),
    graphiques_a_refaire: (R.graphiques || []).filter((g: { a_refaire: boolean }) => g.a_refaire).length, resume: R.resume || "", appliquees: r.appliquees || null,
    graphes: (r.graphes || []).map((g: { k: number; statut: string; erreur?: string }) => ({ k: g.k, statut: g.statut, erreur: g.erreur || null })) };
}

Deno.serve(async (req) => {
  const h = { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  const out = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: h });
  if (req.method !== "POST") return out({ ok: false, why: "method" }, 405);
  // deno-lint-ignore no-explicit-any
  let b: any; try { b = await req.json(); } catch { return out({ ok: false, why: "bad_json" }, 400); }
  try {
    // pg_cron : suivi des lots + relecture automatique ; diagnostics (secret du réglage relecture_cron_secret)
    if (["tic", "diag_blocs", "diag_outils", "essai", "essai_conversion", "direct_resultat", "essai_comparaison", "diag_revisions", "essai_graphique", "diag_liens", "essai_rejouer", "essai_duel"].includes(b.action)) {
      const s = await reglage("relecture_cron_secret");
      if (!s || String(b.secret || "") !== s) return out({ ok: false, why: "unauthorized" }, 401);
      if (b.action === "direct_resultat") return out(await recevoirDirect(b));
      if (b.action === "tic") { const lots = (await suivreLots()).concat(await suivreGraphiques()); let auto = ""; try { auto = await relectureAuto(); } catch (e) { auto = "erreur : " + court((e as Error).message, 200); }
        // ⚖️ comparaisons : toujours APRÈS les relectures, et jamais bloquant pour elles
        let comparaisons: string[] = []; try { comparaisons = await suivreComparaisons(); comparaisons.push("auto : " + await comparaisonAuto()); } catch (e) { comparaisons.push("erreur : " + court((e as Error).message, 200)); }
        return out({ ok: true, lots, auto, comparaisons }); }
      // essai de bout en bout sur un article (même publié) : lecture seule, sans notification ; « valider » refuse un article publié
      if (b.action === "essai") return out(await lancer(String(b.post_id || ""), "essai", false, true, String(b.modele || ""), b.recherches));
      if (b.action === "essai_rejouer") return out(await rejouer(Number(b.id), String(b.modele || ""), b.recherches));
      if (b.action === "essai_duel") return out(await duel(Number(b.ancien), Number(b.nouveau), String(b.place || "")));
      if (b.action === "essai_conversion") return out(await lancerConversion(String(b.post_id || ""), "essai", true));
      // ⚖️ comparaison : diagnostic gratuit de l'historique d'un article (aucun appel à Claude), puis essai de bout en bout
      if (b.action === "diag_revisions") return out(await diagRevisions(String(b.post_id || "")));
      // 🔗 liens des sources d'un article, vérifiés comme au lancement d'une relecture (aucun appel à Claude, rien n'est écrit)
      if (b.action === "diag_liens" && Array.isArray(b.urls)) return out({ ok: true, liens: await verifierLiens(b.urls.slice(0, 20).map((u: unknown, k: number) => ({ n: k + 1, url: String(u) })), { plafond: 25000 }) });
      if (b.action === "diag_liens") { const p = await lirePost(String(b.post_id || "")); const bs = extraireBlocs(p.lexical).find((x) => x.t === "sources");
        return out({ ok: true, titre: p.title, liens: bs ? await verifierLiens(urlsSources(String(bs.html || "")), { plafond: 25000 }) : [] }); }
      if (b.action === "essai_comparaison") return out(await comparer(String(b.post_id || ""), "essai"));
      if (b.action === "essai_graphique") {
        const { data } = await db.from("wl_relectures").select("id,meta,graphes").eq("id", Number(b.id)).limit(1);
        if (!data?.[0]?.meta?.essai) return out({ ok: false, why: "réservé aux relectures d’essai" });
        const k = Number(b.k), g = (data[0].graphes || []).find((x: { k: number }) => x.k === k);
        if (g && g.statut !== "en_cours") await majGraphe(Number(b.id), k, { statut: "essai", src_precedent: g.src || null });
        return out(await lancerGraphique(Number(b.id), k));
      }
      if (b.action === "diag_blocs") { const p = await lirePost(String(b.post_id || "")); const bl = extraireBlocs(p.lexical); return out({ ok: true, titre: p.title, visibilite: p.visibility, n: bl.length, types: bl.map((x) => x.t + (x.genre ? ":" + x.genre : "")), texte: bl.map(blocPourIA).join("\n").slice(0, 20000), noeuds: JSON.parse(p.lexical).root.children.map((n: { type: string }) => n.type) }); }
      // vérifie que le modèle et les outils serveur sont acceptés (petite requête, Haiku)
      const r = await anthropic("messages", { method: "POST", body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 50, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 1 }, { type: "web_fetch_20250910", name: "web_fetch", max_uses: 1, max_content_tokens: 1000 }, OUTIL], messages: [{ role: "user", content: "Réponds seulement OK, sans outil." }] }) });
      const j = await r.json().catch(() => ({}));
      const r2 = await anthropic("messages/count_tokens", { method: "POST", body: JSON.stringify({ model: MODELE, thinking: { type: "adaptive" }, messages: [{ role: "user", content: "x" }] }) });
      return out({ ok: r.ok, statut: r.status, reponse: court(JSON.stringify(j).slice(0, 400), 400), opus: r2.status, opus_reponse: court(await r2.text(), 300) });
    }
    // GitHub Action du dépôt du skill (claude-posthumain-article-corrector) : à chaque fusion sur main, recopie SKILL.md et
    // references/revision-guide.md ici (secret relecture_skill_secret de wl_reglages = secret GitHub WRITINGLAB_SKILL_SECRET).
    // GitHub reste la seule source du skill : on ne modifie jamais ces réglages à la main.
    if (b.action === "skill_maj") {
      const s = await reglage("relecture_skill_secret");
      if (!s || String(b.secret || "") !== s) return out({ ok: false, why: "unauthorized" }, 401);
      const skill = String(b.skill || ""), guide = String(b.guide || "");
      if (skill.length < 2000 || guide.length < 2000 || !/^---\s*\nname:\s*revise-article/m.test(skill)) return out({ ok: false, why: "skill incomplet : rien n’a été remplacé" }, 400);
      await ecrireReglage("relecture_skill", skill.slice(0, 200000));
      await ecrireReglage("relecture_guide", guide.slice(0, 400000));
      await ecrireReglage("relecture_skill_version", court(b.version || "", 200));
      return out({ ok: true, skill: skill.length, guide: guide.length, version: court(b.version || "", 200) });
    }
    const me = await (b.vega ? chefParVega(String(b.vega), String(b.action)) : membre(String(b.token || ""))).catch(() => null);
    if (!me) return out({ ok: false, why: "accès réservé à l’équipe" }, 401);
    if (b.action === "porte") return out({ ok: true });   // Vega demande si ses ordres sont acceptés
    let joursJ: number[] = [];
    if (!me.chef) {
      if (!["liste", "detail", "valider", "refaire_graphique", "appliquer_graphique", "proposer_legende", "appliquer_legende"].includes(String(b.action))) return out({ ok: false, why: "réservé au rédacteur en chef" }, 403);
      joursJ = (await lireAuto()).journalistes;
      if (!joursJ.length) return b.action === "liste" ? out({ ok: true, ferme: true, relectures: [] }) : out({ ok: false, why: "réservé au rédacteur en chef" }, 403);
      if (b.action !== "liste") {
        const { data: dr } = await db.from("wl_relectures").select("created_at,meta").eq("id", Number(b.id)).limit(1);
        if (!pourJournaliste(dr && dr[0], joursJ)) return out({ ok: false, why: "cette relecture est réservée au rédacteur en chef" }, 403);
        b.tout = false;   // une journaliste valide ce qu'elle a coché à l'écran, jamais « tout » d'un coup
      }
    }
    if (b.action === "liste") {
      const { data } = await db.from("wl_relectures").select("id,post_id,titre,statut,auto,erreur,created_at,updated_at,validee_le,cout_eur,meta,resultat,appliquees,graphes").order("created_at", { ascending: false }).limit(40);
      // deno-lint-ignore no-explicit-any
      if (!me.chef) return out({ ok: true, journaliste: true, jours: joursJ, relectures: (data || []).filter((r: any) => pourJournaliste(r, joursJ) && r.statut !== "ecartee" && r.statut !== "erreur").map(resumeLigne).map((x: any) => ({ ...x, cout_eur: null })) });
      return out({ ok: true, relectures: (data || []).map(resumeLigne), auto: await lireAuto(), skill: await reglage("relecture_skill_version") });
    }
    if (b.action === "detail") {
      const { data } = await db.from("wl_relectures").select("id,post_id,titre,statut,auto,erreur,created_at,validee_le,cout_eur,meta,blocs,resultat,appliquees,graphes").eq("id", Number(b.id)).limit(1);
      if (!data || !data[0]) return out({ ok: false, why: "relecture introuvable" }, 404);
      return out({ ok: true, relecture: me.chef ? data[0] : { ...data[0], cout_eur: null } });
    }
    if (b.action === "lancer") return out(await lancer(String(b.post_id || ""), me.id));
    if (b.action === "convertir") return out(await lancerConversion(String(b.post_id || ""), me.id));
    if (b.action === "valider") return out(await valider(b, me));
    if (b.action === "refaire_graphique") return out(await lancerGraphique(Number(b.id), Number(b.k)));
    // graphique refait poussé seul (la relecture a déjà été validée, ou l'on ne veut que lui)
    if (b.action === "appliquer_graphique") {
      const { data } = await db.from("wl_relectures").select("id,post_id,resultat,graphes").eq("id", Number(b.id)).limit(1);
      const row = data && data[0]; if (!row) return out({ ok: false, why: "relecture introuvable" }, 404);
      const k = Number(b.k), g = (row.graphes || []).find((x: { k: number }) => x.k === k);
      if (!g || g.statut !== "pret") return out({ ok: false, why: "ce graphique refait n’est pas prêt" });
      for (let essai = 0; essai < 2; essai++) {
        const p = await lirePost(row.post_id);
        const lex = JSON.parse(p.lexical);
        if (!graphiquesDans(lex, row.graphes, [k]).length) return out({ ok: false, why: "le graphique d’origine n’est plus dans l’article (déjà remplacé ou supprimé)" });
        try { await ghost(`posts/${p.id}/`, "PUT", { posts: [{ lexical: JSON.stringify(lex), updated_at: p.updated_at }] }); }
        catch (e) { if ((e as { statut?: number }).statut === 409 && essai === 0) continue; throw e; }
        await db.from("wl_relectures").update({ resultat: legendesPosees(row.resultat, row.graphes, [k], me.id), graphes: row.graphes.map((x: { k: number }) => (x.k === k ? { ...x, statut: "applique" } : x)) }).eq("id", row.id);
        return out({ ok: true });
      }
      return out({ ok: false, why: "Ghost a refusé l’enregistrement : réessayez" });
    }
    // ✏️ Légende d'un graphique (04/12/2026, demande de Jonathan : l'audit disait parfois « le graphique est bon, c'est la légende qui est
    // fausse » sans aucun moyen de la corriger depuis le lab). proposer_legende : réécrit la légende selon l'audit (rien n'est écrit) ;
    // appliquer_legende : remplace la légende de CE graphique dans Ghost (Lexical, rien d'autre ne bouge) et garde la trace dans la relecture.
    if (b.action === "proposer_legende") return out(await proposerLegende(Number(b.id), Number(b.k), me.id));
    if (b.action === "appliquer_legende") return out(await appliquerLegende(Number(b.id), Number(b.k), String(b.legende || ""), me.id));
    if (b.action === "ecarter") {
      const { error } = await db.from("wl_relectures").update({ statut: "ecartee", updated_at: new Date().toISOString() }).eq("id", Number(b.id)).in("statut", ["prete", "erreur", "en_cours"]);
      if (error) return out({ ok: false, why: error.message });
      return out({ ok: true });
    }
    // ⚖️ IA contre la journaliste (25/11/2026)
    if (b.action === "comparaisons") return out(await listeComparaisons());
    if (b.action === "comparaison") {
      const { data } = await db.from("wl_comparaisons").select("id,post_id,titre,statut,auto,journaliste,meta,humain,ia,verdict,erreur,cout_eur,created_at,updated_at,blocs").eq("id", Number(b.id)).limit(1);
      if (!data || !data[0]) return out({ ok: false, why: "comparaison introuvable" }, 404);
      const { blocs, ia, ...reste } = data[0];
      return out({ ok: true, comparaison: { ...reste, journaliste_nom: await nomMembre(reste.journaliste), ia: ia ? { resume: ia.resume, titre: ia.titre, extrait: ia.extrait, stats: ia.stats, changements: changementsIA(ia, blocs || []) } : null } });
    }
    if (b.action === "comparer") return out(await comparer(String(b.post_id || ""), me.id));
    if (b.action === "comparaison_ecarter") {
      const { error } = await db.from("wl_comparaisons").update({ statut: "ecartee", updated_at: new Date().toISOString() }).eq("id", Number(b.id)).in("statut", ["prete", "erreur", "relecture", "jugement"]);
      return out(error ? { ok: false, why: error.message } : { ok: true });
    }
    if (b.action === "comparaison_reglage") {
      const v: CmpAuto = { actif: b.actif === true, nombre: Math.min(5, Math.max(1, Math.round(Number(b.nombre)) || 2)) };
      await ecrireReglage("comparaison_auto", JSON.stringify(v));
      return out({ ok: true, auto: v });
    }
    if (b.action === "reglage") {
      const jours = (Array.isArray(b.jours) ? b.jours : []).map(Number).filter((x: number) => Number.isInteger(x) && x >= 0 && x <= 6);
      const heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.heure)) ? String(b.heure) : "13:00";
      const jj = Array.isArray(b.journalistes) ? b.journalistes.map(Number).filter((x: number) => Number.isInteger(x) && x >= 0 && x <= 6) : (await lireAuto()).journalistes;
      const v: Auto = { actif: b.actif === true, jours: [...new Set(jours)].sort() as number[], heure, journalistes: [...new Set(jj)].sort() as number[] };
      await ecrireReglage("relecture_auto", JSON.stringify(v));
      return out({ ok: true, auto: v });
    }
    return out({ ok: false, why: "action inconnue" }, 400);
  } catch (e) {
    return out({ ok: false, why: court((e as Error)?.message || e, 300) });
  }
});
