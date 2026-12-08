// Writinglab — wl-relecture : vérification DIRECTE des liens de sources (08/12/2026, Jonathan).
// Pourquoi : le web_fetch d'Anthropic sert souvent une copie gardée en cache. Le 08/12/2026, la source LégisQuébec du premium « CV »
// était en panne (erreur 502 pour tout le site) ; le Correcteur l'a jugée « ok » d'après une copie ancienne, et c'est la journaliste
// qui a vu le lien mort. Ici, le lab frappe lui-même à la porte de chaque lien, depuis Supabase (Europe), sans cache et sans IA :
// il ne lit pas la page, il note seulement la réponse du serveur.
// Règles (choix de Jonathan) : SIGNALER, jamais bloquer. Aucune erreur de cette vérification ne fait échouer une relecture.
// Pas de fausse alerte : un site qui refuse les robots (401/403/429/451/999) est « protégé », jamais « mort » ; une page introuvable ou
// un site en panne ne compte que s'il échoue DEUX fois, à quelques secondes d'écart.

export type EtatLien = "ok" | "mort" | "panne" | "protege" | "a_verifier";
export type Lien = { n: number; url: string; domaine: string; etat: EtatLien; code: number; detail: string };
export type Sonde = { code: number; detail: string };

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
export const ETIQUETTES: Record<EtatLien, string> = {
  ok: "s'ouvre",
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
    return { code: r.status, detail: "erreur " + r.status };
  } catch (e) {
    const nom = (e as Error)?.name || "";
    return { code: 0, detail: nom === "TimeoutError" || nom === "AbortError" ? "aucune réponse en " + Math.round(ms / 1000) + " s" : "connexion impossible" };
  }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Deux essais pour « mort » et « panne » ; le second essai l'emporte (une panne passagère ne compte pas).
export async function verifierUn(url: string, opts: { ms?: number; attente?: number; sonde?: (u: string, ms: number) => Promise<Sonde> } = {}): Promise<Sonde & { etat: EtatLien }> {
  const ms = opts.ms ?? 8000, sonde = opts.sonde ?? sonder;
  const a = await sonde(url, ms);
  let etat = classer(a.code);
  if (etat !== "mort" && etat !== "panne") return { ...a, etat };
  await pause(opts.attente ?? 3000);
  const b = await sonde(url, ms);
  etat = classer(b.code);
  return { code: b.code, detail: etat === "mort" || etat === "panne" ? b.detail + " (deux essais)" : b.detail, etat };
}

// Toutes les sources en parallèle, plafonné : au-delà de `plafond` ms, renvoie null (la relecture continue sans cette vérification).
export async function verifierLiens(sources: { n: number; url: string }[], opts: { plafond?: number; ms?: number; attente?: number; sonde?: (u: string, ms: number) => Promise<Sonde> } = {}): Promise<Lien[] | null> {
  const liste = sources.filter((s) => /^https?:\/\//i.test(s.url)).slice(0, 40);
  if (!liste.length) return [];
  const parUrl = new Map<string, Promise<Sonde & { etat: EtatLien }>>();
  for (const s of liste) if (!parUrl.has(s.url)) parUrl.set(s.url, verifierUn(s.url, opts).catch(() => ({ code: -1, detail: "vérification impossible", etat: "a_verifier" as EtatLien })));
  const tout = Promise.all(liste.map(async (s) => { const r = await parUrl.get(s.url)!; return { n: s.n, url: s.url, domaine: domaine(s.url), etat: r.etat, code: r.code, detail: r.detail }; }));
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<null>((res) => { minuteur = setTimeout(() => res(null), opts.plafond ?? 30000); });
  try { return await Promise.race([tout, limite]); } finally { clearTimeout(minuteur); }
}

export const estProbleme = (l: { etat: EtatLien }) => l.etat === "mort" || l.etat === "panne";

// Paragraphe ajouté au message du Correcteur, seulement s'il y a des liens morts ou en panne (sinon rien ne change).
export function noteLiensPourIA(liens: Lien[] | null | undefined): string {
  const pb = (liens || []).filter(estProbleme);
  if (!pb.length) return "";
  return [
    "=== VÉRIFICATION DIRECTE DES LIENS (faite par le lab juste avant ta relecture, depuis un serveur en Europe, sans copie en cache) ===",
    "Ton outil web_fetch peut te servir une copie ancienne d'une page : un site en panne aujourd'hui peut y paraître normal. Pour savoir si un lien s'ouvre pour un lecteur, c'est cette vérification qui fait foi, même si web_fetch te montre la page.",
    ...pb.map((l) => "- Source " + l.n + " (" + (l.domaine || l.url) + ") : " + ETIQUETTES[l.etat].toUpperCase() + " — " + l.detail + " — " + l.url),
    "Pour chacun de ces liens : remplace-le dans la carte des sources par une page qui fonctionne et dit la même chose (le même document publié ailleurs, ou une autre source officielle ou de presse solide), avec le verdict « remplacee » dans sources_audit et la raison. Si tu ne trouves aucun remplaçant fiable, garde le lien et ajoute une ligne dans « a_verifier ».",
  ].join("\n");
}
