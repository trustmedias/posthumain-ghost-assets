// Writinglab — wl-relecture : vérification DIRECTE des liens de sources (08/12/2026, Jonathan).
// Pourquoi : le web_fetch d'Anthropic sert souvent une copie gardée en cache. Le 08/12/2026, la source LégisQuébec du premium « CV »
// était en panne (erreur 502 pour tout le site) ; le Correcteur l'a jugée « ok » d'après une copie ancienne, et c'est la journaliste
// qui a vu le lien mort. Ici, le lab frappe lui-même à la porte de chaque lien, depuis Supabase (Europe), sans cache et sans IA :
// il ne lit pas la page, il note seulement la réponse du serveur.
// Règles (choix de Jonathan) : SIGNALER, jamais bloquer. Aucune erreur de cette vérification ne fait échouer une relecture.
// Pas de fausse alerte : un site qui refuse les robots (401/403/429/451/999) est « protégé », jamais « mort » ; une page introuvable ou
// un site en panne ne compte que s'il échoue DEUX fois, à quelques secondes d'écart.

// 15/12/2026 (note de la journaliste) : un lien du BLS renvoyait vers l'accueil du site, qui refuse les robots (403) : il passait pour
// « protégé, normal » et l'audit disait « vérifiée ». L'adresse d'ARRIVÉE compte désormais : une source qui mène à une page d'accueil
// est signalée (« accueil »), quel que soit le code de réponse.

export type EtatLien = "ok" | "accueil" | "mort" | "panne" | "protege" | "a_verifier";
// pdf / poids (22/12/2026) : la source est un fichier PDF, et son poids en octets quand le serveur le dit (voir « PDF » plus bas)
export type Lien = { n: number; url: string; domaine: string; etat: EtatLien; code: number; detail: string; pdf?: boolean; poids?: number };
export type Sonde = { code: number; detail: string; final?: string; pdf?: boolean; poids?: number }; // final : adresse d'arrivée, redirections suivies

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
export const ETIQUETTES: Record<EtatLien, string> = {
  ok: "s'ouvre",
  accueil: "mène à une page d'accueil, pas à la source exacte",
  mort: "page introuvable",
  panne: "site en panne ou injoignable",
  protege: "protégé contre les robots (s'ouvre normalement pour un lecteur)",
  a_verifier: "réponse inhabituelle, à ouvrir à la main",
};

const decoder = (u: string) => u.replace(/&amp;/g, "&").replace(/&#38;/g, "&").trim();
export function domaine(u: string): string { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (_) { return ""; } }

// Liens de la carte des sources : un par <li id="source-N"> (le premier href http(s) du <li>).
export function urlsSources(html: string): { n: number; url: string }[] {
  const out: { n: number; url: string }[] = [];
  const re = /<li\b[^>]*\bid="source-(\d+)"[^>]*>([\s\S]*?)<\/li>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html || ""))) {
    const h = /href="(https?:\/\/[^"]+)"/i.exec(m[2]);
    if (h) out.push({ n: Number(m[1]), url: decoder(h[1]) });
  }
  return out;
}

// Page d'accueil : racine du site, ou accueil d'une langue (/fr/, /en-us, /index.html).
export function estAccueil(u: string): boolean {
  try { const x = new URL(u); return /^\/?((index|home|default|accueil)(\.\w{2,5})?|[a-z]{2}([-_][a-z]{2})?)?\/?$/i.test(x.pathname) && !/^\?.*(id|p|q|doc|article|page)=/i.test(x.search) && !/^#!?\//.test(x.hash); } catch (_) { return false; }
}

// Code HTTP (0 = pas de réponse) → état.
export function classer(code: number): EtatLien {
  if (code === 0) return "panne";
  if (code >= 200 && code < 400) return "ok";
  if (code === 404 || code === 410) return "mort";
  if ([401, 403, 405, 406, 429, 451, 999].includes(code)) return "protege";
  if (code >= 500) return "panne";
  return "a_verifier";
}

async function sonder(url: string, ms: number): Promise<Sonde> {
  try {
    const r = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(ms),
      headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8", "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.7" } });
    try { await r.body?.cancel(); } catch (_) { /* rien à lire */ }
    return { code: r.status, detail: "erreur " + r.status, final: r.url || url, ...(r.status >= 200 && r.status < 300 ? pdfDe(r.headers.get("content-type"), r.headers.get("content-length"), r.url || url) : pdfDe(null, null, url)) };
  } catch (e) {
    const nom = (e as Error)?.name || "";
    return { code: 0, detail: nom === "TimeoutError" || nom === "AbortError" ? "aucune réponse en " + Math.round(ms / 1000) + " s" : "connexion impossible" };
  }
}

// ---------- PDF (22/12/2026) ----------
// Le 22/12/2026, la relecture de l'actu « robots et panneaux solaires » a échoué : « prompt is too long: 1005094 tokens > 1000000 ».
// Cause : le plafond de taille des pages (max_content_tokens) ne vaut que pour le texte. Un PDF ouvert par web_fetch entre ENTIER dans la
// requête, pages en images comprises (documentation d'Anthropic : un article scientifique de 500 Ko = environ 125 000 tokens) ; un
// rapport annuel la remplit à lui seul, et toute la relecture est perdue. Trois protections :
// 1. le lab dit au Correcteur quelles sources sont des PDF et leur poids (notePdfPourIA) ;
// 2. une règle du contrat du lab (REGLE_PDF) : petits PDF seulement, jamais un rapport entier ;
// 3. si l'erreur arrive quand même, la relecture repart UNE fois, sans aucun PDF (NOTE_SANS_PDF, estTropLong ; index.ts).
export const PDF_MAX_OCTETS = 2_000_000;   // 🎛️ au-delà, un PDF ne s'ouvre pas
export const PDF_MAX_PAR_RELECTURE = 2;    // 🎛️ PDF ouverts par relecture, au plus
export function pdfDe(type: string | null, longueur: string | null, url: string): { pdf?: boolean; poids?: number } {
  let chemin = ""; try { chemin = new URL(url).pathname; } catch (_) { chemin = ""; }
  if (!/application\/pdf/i.test(type || "") && !(/\.pdf$/i.test(chemin) && !/text\/html/i.test(type || ""))) return {};
  const n = Number(longueur);
  return { pdf: true, ...(Number.isFinite(n) && n > 0 ? { poids: n } : {}) };
}
const mo = (octets: number) => (octets < 100_000 ? "moins de 0,1" : String(Math.round(octets / 100_000) / 10).replace(".", ",")) + " Mo";
export const REGLE_PDF = "PDF : la limite de taille des pages ne s'applique PAS aux PDF. Un PDF ouvert avec web_fetch entre EN ENTIER dans ta mémoire de travail, pages en images comprises : un rapport annuel ou un rapport d'étude la remplit à lui seul, et toute la relecture est alors perdue (c'est arrivé le 22/12/2026). N'ouvre donc un PDF que s'il est court : communiqué, résumé de quelques pages, article scientifique. Jamais un rapport annuel, un document boursier (10-K, 20-F, document d'enregistrement), un rapport d'étude complet, un livre blanc, une thèse ou un manuel, et jamais un PDF de plus de " + mo(PDF_MAX_OCTETS) + ". " + PDF_MAX_PAR_RELECTURE + " PDF au plus par relecture. À la place d'un gros PDF, ouvre la page web qui donne le fait : la page officielle de présentation du document, son communiqué, ou l'article qui le cite. Si une source de l'article est elle-même un gros PDF : vérifie le fait sur cette page web ; le verdict « ok » est alors permis à condition de l'écrire dans la note (« PDF non ouvert, trop lourd : vérifié sur … »), et tu peux proposer de remplacer le lien par cette page si elle porte le chiffre. Si aucune page ne le confirme : verdict « inaccessible » et une ligne dans « a_verifier ».";
// Paragraphe ajouté au message du Correcteur, seulement si la carte des sources contient des PDF (sinon rien ne change).
export function notePdfPourIA(liens: Lien[] | null | undefined): string {
  const pdf = (liens || []).filter((l) => l.pdf);
  if (!pdf.length) return "";
  return [
    "=== SOURCES QUI SONT DES FICHIERS PDF (vu par le lab en frappant à chaque lien) ===",
    ...pdf.map((l) => "- Source " + l.n + " (" + (l.domaine || l.url) + ") : PDF" + (l.poids ? " de " + mo(l.poids) : ", poids inconnu") + " — " + (l.poids && l.poids > PDF_MAX_OCTETS ? "TROP LOURD : NE L'OUVRE PAS, vérifie le fait sur une page web" : l.poids ? "peut s'ouvrir s'il est court" : "ne l'ouvre que si c'est à l'évidence un document court") + " — " + l.url),
    "Rappel de la règle PDF du contrat : " + PDF_MAX_PAR_RELECTURE + " PDF au plus par relecture, ceux-ci compris.",
  ].join("\n");
}
// Deuxième essai après « prompt is too long » : plus aucun PDF.
export const estTropLong = (why: unknown) => /prompt is too long/i.test(String(why || ""));
export const NOTE_SANS_PDF = "=== DEUXIÈME ESSAI : AUCUN PDF ===\nUne première relecture de cet article vient d'échouer : un document trop lourd, ouvert avec web_fetch, a rempli toute la mémoire de travail. Cette fois, n'ouvre AUCUN fichier PDF, quelle que soit sa taille : aucune adresse qui finit par .pdf, aucun rapport, document boursier ou dossier à télécharger. Si une page s'annonce comme un PDF, ne l'ouvre pas. Vérifie chaque fait sur des pages web (page officielle de présentation du document, communiqué, article de presse qui le cite). Pour une source de l'article qui est un PDF : même règle que pour un gros PDF (vérification sur la page web, écrite dans la note ; sinon « inaccessible » et une ligne dans « a_verifier »).";
// Nombre de PDF ouverts pendant une relecture (adresses des appels web_fetch) : noté dans les statistiques, pour suivre la règle.
// deno-lint-ignore no-explicit-any
export const nbPdfOuverts = (contenu: any[]) => (contenu || []).filter((c) => c?.type === "server_tool_use" && c?.name === "web_fetch" && /\.pdf([?#]|$)/i.test(String(c?.input?.url || ""))).length;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Deux essais pour « mort » et « panne » ; le second essai l'emporte (une panne passagère ne compte pas).
export async function verifierUn(url: string, opts: { ms?: number; attente?: number; sonde?: (u: string, ms: number) => Promise<Sonde> } = {}): Promise<Sonde & { etat: EtatLien }> {
  const ms = opts.ms ?? 8000, sonde = opts.sonde ?? sonder;
  const a = await sonde(url, ms);
  const juger = (s: Sonde): EtatLien => estAccueil(s.final || url) ? "accueil" : classer(s.code);
  let etat = juger(a);
  if (etat === "accueil" && estAccueil(url)) return { ...a, etat, detail: "le lien est celui de la page d'accueil du site" };
  if (etat !== "mort" && etat !== "panne" && etat !== "accueil") return { ...a, etat };
  await pause(opts.attente ?? 3000);
  const b = await sonde(url, ms);
  etat = juger(b);
  if (etat === "accueil") return { ...b, etat, detail: "renvoie vers " + (b.final || "l'accueil du site") };
  return { ...b, detail: etat === "mort" || etat === "panne" ? b.detail + " (deux essais)" : b.detail, etat };
}

// Toutes les sources en parallèle, plafonné : au-delà de `plafond` ms, renvoie null (la relecture continue sans cette vérification).
export async function verifierLiens(sources: { n: number; url: string }[], opts: { plafond?: number; ms?: number; attente?: number; sonde?: (u: string, ms: number) => Promise<Sonde> } = {}): Promise<Lien[] | null> {
  const liste = sources.filter((s) => /^https?:\/\//i.test(s.url)).slice(0, 40);
  if (!liste.length) return [];
  const parUrl = new Map<string, Promise<Sonde & { etat: EtatLien }>>();
  for (const s of liste) if (!parUrl.has(s.url)) parUrl.set(s.url, verifierUn(s.url, opts).catch(() => ({ code: -1, detail: "vérification impossible", etat: "a_verifier" as EtatLien })));
  const tout = Promise.all(liste.map(async (s) => { const r = await parUrl.get(s.url)!; return { n: s.n, url: s.url, domaine: domaine(s.url), etat: r.etat, code: r.code, detail: r.detail, ...(r.pdf ? { pdf: true, ...(r.poids ? { poids: r.poids } : {}) } : {}) }; }));
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<null>((res) => { minuteur = setTimeout(() => res(null), opts.plafond ?? 30000); });
  try { return await Promise.race([tout, limite]); } finally { clearTimeout(minuteur); }
}

export const estProbleme = (l: { etat: EtatLien }) => l.etat === "mort" || l.etat === "panne" || l.etat === "accueil";

// Le lab a le dernier mot sur les liens : une source dont le lien FINAL (après corrections) pose problème n'est jamais affichée
// « vérifiée » ni « corrigée », quoi qu'en dise l'audit. finales = liens de la carte des sources telle qu'elle sera publiée.
export function verdictsLiens<T extends { n: number; verdict: string; note: string }>(audit: T[], problemes: { n: number; url: string; etat: EtatLien; detail: string }[], finales: { n: number; url: string }[]): T[] {
  return audit.map((x) => {
    const u = finales.find((s) => s.n === x.n)?.url, pb = u ? problemes.find((l) => l.url === u && estProbleme(l)) : undefined;
    return pb && x.verdict !== "retiree" ? { ...x, verdict: "a_remplacer", note: "Lien à corriger : " + ETIQUETTES[pb.etat] + " (" + pb.detail + "). " + x.note } : x;
  });
}

// Paragraphe ajouté au message du Correcteur, seulement s'il y a des liens morts ou en panne (sinon rien ne change).
export function noteLiensPourIA(liens: Lien[] | null | undefined): string {
  const pb = (liens || []).filter(estProbleme);
  if (!pb.length) return "";
  return [
    "=== VÉRIFICATION DIRECTE DES LIENS (faite par le lab juste avant ta relecture, depuis un serveur en Europe, sans copie en cache) ===",
    "Ton outil web_fetch peut te servir une copie ancienne d'une page : un site en panne aujourd'hui peut y paraître normal. Pour savoir si un lien s'ouvre pour un lecteur, c'est cette vérification qui fait foi, même si web_fetch te montre la page.",
    ...pb.map((l) => "- Source " + l.n + " (" + (l.domaine || l.url) + ") : " + ETIQUETTES[l.etat].toUpperCase() + " — " + l.detail + " — " + l.url),
    ...(pb.some((l) => l.etat === "accueil") ? ["Un lien qui mène à une page d'accueil ne prouve rien au lecteur, même si tu retrouves les chiffres ailleurs : cherche l'adresse exacte de la page (souvent la même avec ou sans « www. », ou sans ce qui suit le « ? ») et corrige le lien, verdict « corrigee »."] : []),
    "Pour chacun de ces liens : remplace-le dans la carte des sources par une page qui fonctionne et dit la même chose (le même document publié ailleurs, ou une autre source officielle ou de presse solide), avec le verdict « remplacee » dans sources_audit et la raison. Si tu ne trouves aucun remplaçant fiable, garde le lien et ajoute une ligne dans « a_verifier ».",
  ].join("\n");
}
