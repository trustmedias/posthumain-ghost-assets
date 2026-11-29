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
// lecteur tombe sur une citation sans savoir à quoi elle répond. La question n'est jamais inventée : en français, c'est l'une de celles
// envoyées au contact, telle quelle ; pour un contact interrogé dans une autre langue, sa traduction française, relue par la journaliste.
export const QUESTION_MAX = 240;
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
export function questionValable(q: string, questions: string[], francais: boolean): { ok: boolean; question?: string; why?: string } {
  const c = propreQuestion(q);
  if (!c) return { ok: true, question: "" };
  if (c.length > QUESTION_MAX) return { ok: false, why: "question trop longue pour un encart (" + c.length + " caractères, " + QUESTION_MAX + " au plus) : laissez l’encart sans question" };
  if (!/\?$/.test(c)) return { ok: false, why: "la question doit finir par un point d’interrogation" };
  if (questions.some((x) => norm(x) === norm(c))) return { ok: true, question: c };
  if (!francais && questions.length) return { ok: true, question: c }; // traduction française d'une question envoyée en anglais
  return { ok: false, why: "la question doit être l’une de celles envoyées à ce contact, telle quelle : choisissez-la dans la liste" };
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
