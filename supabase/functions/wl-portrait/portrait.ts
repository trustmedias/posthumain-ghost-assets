// Writinglab — wl-portrait : règles pures (sans réseau ni base), testées hors ligne (portrait_test.ts).

// Texte comparable : espaces de toutes sortes ramenés à une espace, guillemets et apostrophes unifiés.
export function norm(t: string): string {
  return String(t || "").replace(/[\u00a0\u202f\u2009\u2007\s]+/g, " ").replace(/[“”„"]/g, '"').replace(/[’‘ʼ]/g, "'").replace(/…/g, "...").trim();
}
// Citation courte débarrassée de ses guillemets d'encadrement (l'encart les remet lui-même).
export function sansGuillemets(t: string): string {
  return norm(t).replace(/^[«"\s]+/, "").replace(/[»"\s]+$/, "").trim();
}
// Citation telle qu'elle sera affichée : typographie d'origine gardée (guillemets anglais, apostrophes), espaces ramenées à une seule,
// guillemets français d'encadrement retirés (l'encart les remet lui-même).
export function propre(t: string): string {
  return String(t || "").replace(/\[\s*(?:…|\.{3})\s*\]/g, "[…]").replace(/[\u00a0\u202f\u2009\u2007\s]+/g, " ").replace(/^[«\s]+/, "").replace(/[»\s]+$/, "").trim();
}
// Coupes (28/11/2026, Jonathan) : une citation peut être coupée, à condition de le signaler par […] — pour s'arrêter juste avant la
// réponse et donner envie de lire la suite. Les morceaux entre les coupes restent mot pour mot, dans l'ordre du texte d'origine.
export const COUPE = "[…]", SEGMENT_MIN = 12, COUPES_MAX = 3;
export function morceaux(citation: string): string[] {
  return propre(citation).split(COUPE).map((m) => sansGuillemets(m)).filter(Boolean);
}
// La citation de l'encart doit reprendre MOT POUR MOT ce qui a été publié ou répondu : jamais de phrase réécrite ou inventée.
// Elle peut être coupée avec […] : chaque morceau (au moins SEGMENT_MIN caractères) doit alors se retrouver tel quel dans UNE MÊME
// source, dans le même ordre. Le texte d'origine peut lui-même contenir des […] : ils sont traités de la même façon.
export function estMotPourMot(citation: string, sources: string[]): boolean {
  const ms = morceaux(citation);
  if (!ms.length || ms.length > COUPES_MAX + 1 || ms.join(" ").length < 20 || ms.some((m) => m.length < SEGMENT_MIN)) return false;
  return sources.some((src) => {
    const t = norm(src); let i = 0;
    for (const m of ms) { const k = t.indexOf(m, i); if (k < 0) return false; i = k + m.length; }
    return true;
  });
}
// Coupe proposée par l'IA pour un passage : acceptée seulement si elle est plus courte, finit par […] et reste mot pour mot.
export function coupeValable(coupe: string, passage: string, max: number): string | null {
  const c = propre(coupe);
  if (!c.endsWith(COUPE) || c.length > max || c.length < 40) return null;
  if (norm(c.replace(/\s*\[…\]$/, "")).length >= norm(passage).length - 15) return null; // rien n'a vraiment été retiré
  return estMotPourMot(c, [passage]) ? c : null;
}
// Passages entre « » d'un texte publié : les citations parmi lesquelles la journaliste choisit.
export function extraits(texte: string): string[] {
  const vus = new Set<string>(), out: string[] = [];
  for (const m of String(texte || "").matchAll(/«([^»]{25,900})»/g)) {
    const c = propre(m[1]);
    if (c.length >= 25 && !vus.has(c)) { vus.add(c); out.push(c); }
  }
  return out;
}
// Propos rapportés (29/11/2026) : un entretien par téléphone est souvent publié au style indirect (« Selon lui, … »), avec seulement
// quelques mots entre « ». L'encart peut alors reprendre une phrase PUBLIÉE de ces propos rapportés, mot pour mot, mais SANS guillemets :
// des guillemets la présenteraient comme ses mots exacts, ce qu'elle n'est pas. Phrases proposées : celles du texte publié.
export function phrases(texte: string): string[] {
  const vus = new Set<string>(), out: string[] = [];
  for (const bloc of String(texte || "").split(/\n+/)) {
    for (const ph of bloc.replace(/[\u00a0\u202f\u2009\u2007\s]+/g, " ").split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Ý«"“])/)) {
      const c = ph.trim();
      if (c.length >= 40 && c.length <= 420 && !vus.has(c)) { vus.add(c); out.push(c); }
    }
  }
  return out;
}
export const CIT_MAX = 300, FONCTION_MAX = 140;
// « Notre question » (28/11/2026, Jonathan) : l'encart montre la question posée au chercheur, puis le début de sa réponse. Sans elle, le
// lecteur tombe sur une citation sans savoir à quoi elle répond. 29/11/2026 : les questions envoyées sont souvent longues et techniques ;
// dans un encart qui donne envie de lire, on en montre une version COURTE et percutante, fidèle à ce qui a été demandé (même sujet, même
// sens, rien de plus), proposée par l'Assistant et relue par la journaliste. Sa RÉPONSE, elle, n'est jamais reformulée.
export const QUESTION_MAX = 120;
export function propreQuestion(t: string): string {
  return String(t || "").replace(/[\u00a0\u202f\u2009\u2007\s]+/g, " ").replace(/^\s*(?:\d+\s*[.)-]|[-•*])\s*/, "").trim();
}
// Questions de la fiche (colonne questions : liste JSON, ou une question par ligne).
export function questionsDeFiche(t: string): string[] {
  let l: unknown = null;
  try { l = JSON.parse(String(t || "")); } catch { l = null; }
  const brut = Array.isArray(l) ? l : String(t || "").split(/\n+/);
  const vus = new Set<string>(), out: string[] = [];
  for (const x of brut) { const q = propreQuestion(String(x || "")); if (q.length >= 10 && !vus.has(norm(q))) { vus.add(norm(q)); out.push(q); } }
  return out;
}
export function questionValable(q: string): { ok: boolean; question?: string; why?: string } {
  const c = propreQuestion(q);
  if (!c) return { ok: true, question: "" };
  if (c.length < 12) return { ok: false, why: "question trop courte" };
  if (c.length > QUESTION_MAX) return { ok: false, why: "question trop longue pour un encart (" + c.length + " caractères, " + QUESTION_MAX + " au plus) : raccourcissez-la" };
  if (!/\?$/.test(c)) return { ok: false, why: "la question doit finir par un point d’interrogation" };
  return { ok: true, question: c };
}
export function fonctionDefaut(role: string, institution: string): string {
  const r = norm(role).split(/[.;(]/)[0].trim(), i = norm(institution).split(/[;(]/)[0].trim();
  const t = [r, i].filter(Boolean).join(", ");
  return t.length <= FONCTION_MAX ? t : t.slice(0, FONCTION_MAX - 1).replace(/[\s,]+\S*$/, "") + "…";
}

// Adresse autorisée pour aller chercher une page ou une image : http(s) public uniquement (jamais une adresse interne).
export function adresseSure(u: string): URL | null {
  let x: URL;
  try { x = new URL(String(u || "")); } catch { return null; }
  if (x.protocol !== "https:" && x.protocol !== "http:") return null;
  const h = x.hostname.toLowerCase();
  if (!h.includes(".") || h === "localhost" || /\.(local|internal|lan|home|corp)$/.test(h)) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":") || h.startsWith("[")) return null; // aucune adresse IP en clair
  if (/(^|\.)supabase\.(co|in)$/.test(h)) return null;
  return x;
}

const sansAccent = (t: string) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Mots du nom utiles pour reconnaître une image de la personne dans une page (au moins 3 lettres).
export function motsDuNom(nom: string): string[] {
  return sansAccent(nom).split(/[^a-z]+/).filter((w) => w.length >= 3);
}
export type Candidat = { img: string; page: string; indice: string };
const attr = (tag: string, nom: string) => { const m = tag.match(new RegExp("\\b" + nom + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)')", "i")); return m ? (m[2] ?? m[3] ?? "").trim() : ""; };
const LOGO = /logo|icon|sprite|favicon|banner|placeholder|avatar-default|spacer|pixel|badge|flag|\.svg(\?|$)/i;
// Images d'une page qui peuvent être le portrait de la personne : image d'aperçu de la page (og:image) et <img> dont le texte
// alternatif ou l'adresse contient son nom. Les logos, pictos et SVG sont écartés.
export function candidatsDepuisPage(html: string, pageUrl: string, nom: string): Candidat[] {
  const mots = motsDuNom(nom), famille = mots[mots.length - 1] || "", out: Candidat[] = [], vus = new Set<string>();
  const ajouter = (src: string, indice: string) => {
    if (!src || src.startsWith("data:")) return;
    let abs: string; try { abs = new URL(src.replace(/&amp;/g, "&"), pageUrl).toString(); } catch { return; }
    if (!adresseSure(abs) || LOGO.test(abs) || vus.has(abs)) return;
    vus.add(abs); out.push({ img: abs, page: pageUrl, indice });
  };
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0], alt = sansAccent(attr(tag, "alt") + " " + attr(tag, "title"));
    const src = attr(tag, "src") || attr(tag, "data-src") || (attr(tag, "srcset") || attr(tag, "data-srcset")).split(",").pop()!.trim().split(/\s+/)[0];
    if (!src || !famille) continue;
    if (alt.includes(famille) || sansAccent(decodeURIComponentSur(src)).includes(famille)) ajouter(src, "image au nom de la personne");
  }
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0], p = (attr(tag, "property") || attr(tag, "name")).toLowerCase();
    if (p === "og:image" || p === "og:image:secure_url" || p === "twitter:image") ajouter(attr(tag, "content"), "image d'aperçu de la page");
  }
  return out.slice(0, 6);
}
function decodeURIComponentSur(s: string) { try { return decodeURIComponent(s); } catch { return s; } }

// Réponse de Claude (recherche des pages où trouver une photo) : premier objet JSON du texte, adresses nettoyées.
export function pagesDepuisReponse(texte: string): { pages: string[]; images: string[] } {
  const m = String(texte || "").match(/\{[\s\S]*\}/);
  // deno-lint-ignore no-explicit-any
  let j: any = null; try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; }
  const liste = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => typeof x === "string" ? x : String((x && (x as { url?: string }).url) || "")).filter((u) => !!adresseSure(u));
  return { pages: [...new Set(liste(j && j.pages))].slice(0, 6), images: [...new Set(liste(j && j.images))].slice(0, 6) };
}
// Cadre du visage rendu par Claude (fractions de la largeur et de la hauteur), borné ; null si absent ou incohérent.
export function cadreVisage(texte: string): { x: number; y: number; w: number; h: number } | null {
  const m = String(texte || "").match(/\{[^{}]*\}/);
  // deno-lint-ignore no-explicit-any
  let j: any = null; try { j = m ? JSON.parse(m[0]) : null; } catch { return null; }
  if (!j || [j.x, j.y, j.w, j.h].some((v) => typeof v !== "number" || !isFinite(v))) return null;
  const b = (v: number) => Math.min(1, Math.max(0, v));
  const x = b(j.x), y = b(j.y), w = Math.min(b(j.w), 1 - x), h = Math.min(b(j.h), 1 - y);
  return w > 0.03 && h > 0.03 ? { x, y, w, h } : null;
}

// ---------- Rendu de l'encart ----------
const escH = (t: string) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
// Fondu vers le noir à la fin de sa réponse (29/11/2026, Jonathan) : ses derniers mots s'assombrissent peu à peu, discrètement, comme si
// la suite disparaissait sous le paywall. Une couleur pleine par mot, pas de dégradé CSS : rendu identique dans tous les clients mail.
export const FONDU_DE = 235, FONDU_A = 24; // gris #ebebeb du texte → #181818, presque le fond #0f0f0f de l'encart (29/11 : #484848 ne finissait pas assez sombre)
export function citationFondue(texte: string, guillemets: boolean): string {
  const mots = String(texte || "").trim().split(/\s+/).filter(Boolean);
  if (!mots.length) return "";
  // le fondu commence tôt (29/11 : « doit commencer avant ») : environ les 60 % derniers mots, entre 5 et 18 mots
  const k = Math.min(mots.length, Math.max(5, Math.min(18, Math.round(mots.length * 0.6))));
  const debut = mots.length - k;
  const gris = (i: number) => { const v = Math.round(FONDU_DE - (FONDU_DE - FONDU_A) * (i + 1) / k).toString(16).padStart(2, "0"); return "#" + v + v + v; };
  const fin = mots.slice(debut).map((m, i) => '<span style="color:' + gris(i) + ";-webkit-text-fill-color:" + gris(i) + ';">' + escH(m) + (guillemets && i === k - 1 ? "&nbsp;»" : "") + "</span>");
  return (guillemets ? "«&nbsp;" : "") + mots.slice(0, debut).map(escH).join(" ") + (debut ? " " : "") + fin.join(" ");
}
// Remplit le gabarit encarts/interview.html (version mail). paye : carte des abonnés. Les textes sont ceux du site (encarts/articles.js).
export type Encart = { url: string; titre?: string; photo: string; nom: string; fonction?: string; citation: string; question?: string; rapporte?: boolean; genre?: string };
export function remplirEncart(gabarit: string, e: Encart, paye: boolean, ref: string): string {
  const q = String(e.question || "").trim(), genre = e.genre === "article" ? "article premium" : "enquête";
  const champs: Record<string, string> = {
    BANDEAU: paye ? "Vous avez peut-être manqué cette interview" : "Ce que vous ratez sans l’abonnement premium",
    URL: e.url + (e.url.indexOf("?") >= 0 ? "&" : "?") + "ref=" + ref,
    GENRE: (genre === "enquête" ? "enquête premium" : genre).toUpperCase(), TITRE: e.titre || "", PHOTO: e.photo, NOM: e.nom, FONCTION: e.fonction || "",
    QUESTION: q, LIBELLE: q ? "> SA RÉPONSE" : "> EXTRAIT DE L’INTERVIEW",
    SUITE: paye ? (q ? "Sa réponse complète" : "L’interview complète") + " est dans l’" + genre + ", incluse dans votre abonnement."
      : "🔒 La suite " + (q ? "de sa réponse" : "de l’interview") + " est réservée aux abonnés premium.",
    BOUTON: q ? "Lire toute sa réponse →" : "Lire l’interview →", PIED: "Interview exclusive, réalisée pour Posthumain.",
  };
  let g = q ? gabarit : gabarit.replace(/<!--QUESTION-DEBUT-->[\s\S]*?<!--QUESTION-FIN-->/g, "");
  g = g.replace(/<!--[\s\S]*?-->/g, "").trim();
  return g.replace(/\{\{([A-Z_]+)\}\}/g, (_m, k: string) => k === "CITATION_HTML" ? citationFondue(e.citation, !e.rapporte) : escH(champs[k] ?? ""));
}
export function chemin(u: string): string {
  try { return new URL(u).pathname.replace(/\/+$/g, ""); } catch { return String(u || "").split("?")[0].replace(/\/+$/g, ""); }
}

// ---------- Rayons (29/11/2026, Jonathan) : une interview ne s'affiche que là où elle a du sens ----------
// Cinq grands rayons, assez larges pour que plusieurs sujets partagent les mêmes interviews. Un article prend les rayons de ses tags
// (slugs Ghost des 30 tags de l'Usine, plus les principaux tags anciens du site) ; une interview a un rayon principal et, au besoin, un
// rayon secondaire, proposés par l'IA d'après ce dont le chercheur parle (le fond, pas le décor) et corrigés par la journaliste.
// Choix : d'abord une interview du rayon principal de l'article, puis par son rayon secondaire, puis les autres (jamais rien : 29/11, choix b).
export const RAYONS: { id: string; nom: string; aide: string; tags: string[] }[] = [
  { id: "ia", nom: "IA & numérique", aide: "intelligence artificielle, logiciels, robots, ordinateurs quantiques, réseaux sociaux, technologies numériques",
    tags: ["intelligence-artificielle", "informatique", "tech", "robotique", "quantique", "physique-quantique", "productivite", "reseaux-sociaux", "vehicules-autonomes", "realite-virtuelle"] },
  { id: "sante", nom: "Santé & vivant", aide: "médecine, biologie, biotechnologies, génétique, longévité, cerveau, santé et bien-être",
    tags: ["sante-bien-etre", "sante", "medecine-et-bio", "biotechnologie", "genetique", "edition-genetique", "longevite", "neurosciences", "cerveau"] },
  { id: "societe", nom: "Travail, argent & société", aide: "emploi, métiers, éducation, entreprises, économie, finance, budget des ménages, comportements",
    tags: ["travail", "emploi", "education-6807885b3084bf001a7315ce", "business", "economie", "finance", "crypto", "societe-et-comportement"] },
  { id: "securite", nom: "Sécurité & pouvoir", aide: "cybersécurité, chiffrement, surveillance, vie privée, États, armées",
    tags: ["cybersecurite", "surveillance", "gouvernement", "defense"] },
  { id: "planete", nom: "Planète & sciences", aide: "énergie, climat, environnement, espace, physique, sciences fondamentales",
    tags: ["science", "physique", "espace", "espace-et-astrophysique", "energie", "energie-renouvelable", "planete-environnement", "changement-climatique", "rechauffement-climatique", "animaux", "nature-68016d50eb9572001b06c1fd", "archeologie-paleontologie"] },
];
export const RAYON_IDS = RAYONS.map((r) => r.id);
export function rayonValable(x: unknown): string { const v = String(x || "").trim(); return RAYON_IDS.includes(v) ? v : ""; }
// slug de tag Ghost → rayon (envoyé tel quel au site avec la liste publique : une seule source pour la page et pour les mails)
export function rayonsTags(): Record<string, string> {
  const m: Record<string, string> = {};
  for (const r of RAYONS) for (const t of r.tags) m[t] = r.id;
  return m;
}
export function rayonsDeTags(slugs: string[]): string[] {
  const m = rayonsTags(), out: string[] = [];
  for (const s of slugs || []) { const r = m[String(s || "").trim()]; if (r && !out.includes(r)) out.push(r); }
  return out;
}
// 2 : son rayon principal est un rayon de l'article ; 1 : par son rayon secondaire ; 0 : sans rapport (montrée seulement à défaut).
export function scoreRayon(e: { rayon?: string | null; rayon2?: string | null }, rayons: string[]): number {
  if (e.rayon && rayons.includes(e.rayon)) return 2;
  if (e.rayon2 && rayons.includes(e.rayon2)) return 1;
  return 0;
}
// Réponse de l'IA (JSON { "rayon": …, "rayon2": … }, éventuellement entouré de texte) → rayons valables, le secondaire distinct.
export function rayonsDepuisTexte(t: string): { rayon: string; rayon2: string } | null {
  const m = String(t || "").match(/\{[\s\S]*?\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]), r = rayonValable(j.rayon), r2 = rayonValable(j.rayon2);
    return r ? { rayon: r, rayon2: r2 && r2 !== r ? r2 : "" } : null;
  } catch { return null; }
}

// ---------- Vignette des encarts (30/11/2026, Jonathan : photos trop lourdes dans les mails) ----------
// La photo validée est gardée en 400 × 400 (~45 Ko) ; l'encart l'affiche en 72 × 72. On sert une vignette 144 × 144 (deux fois la taille
// affichée, nette sur les écrans haute densité), JPEG qualité 80 (~5 Ko), par la transformation d'images de Supabase Storage.
// format=origin : toujours du JPEG, jamais du WebP (Outlook classique ne l'affiche pas). Une adresse qui n'est pas du bucket reste telle quelle.
export const VIGNETTE = 144;
export function vignette(url: string): string {
  const u = String(url || "");
  const m = u.match(/^(https:\/\/[^/]+)\/storage\/v1\/object\/public\/([^?#]+)$/);
  return m ? m[1] + "/storage/v1/render/image/public/" + m[2] + "?width=" + VIGNETTE + "&height=" + VIGNETTE + "&resize=cover&quality=80&format=origin" : u;
}
