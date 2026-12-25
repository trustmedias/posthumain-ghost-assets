// Writinglab — versions longues à relire : règles pures (testées hors ligne). Voir index.ts.
// deno-lint-ignore-file no-explicit-any
export const HEURE_LIMITE = "12:30"; // le jour de la sortie : l'atelier des révisions passe à 12:47, l'usine reprend la vidéo à 15:40

export const estDate = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + "T12:00:00Z"));
export const estJob = (j: unknown): j is string => typeof j === "string" && /^[a-z0-9][a-z0-9-]{2,80}$/.test(j);

// 12:30 à Zurich ce jour-là, en ISO (heure d'été comprise).
export function limiteDe(sortie: string, heure = HEURE_LIMITE): string {
  const brut = new Date(`${sortie}T${heure}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(brut).map((x) => [x.type, x.value]));
  const [h, m] = heure.split(":").map(Number);
  const ecart = (Number(p.hour) * 60 + Number(p.minute)) - (h * 60 + m); // minutes d'avance de Zurich
  return new Date(brut.getTime() - ecart * 60_000).toISOString();
}

// Réponse du rendu gardée pour le jour J : seulement ce que l'usine relit (jamais une adresse de rappel).
export function renduPropre(r: any): Record<string, unknown> | null {
  if (!r || typeof r !== "object" || r.status !== "ok") return null;
  const L = r.long && typeof r.long === "object" ? r.long : null;
  if (!L || !L.assetApiUrl || !L.wide?.assetApiUrl) return null;
  return { job: r.job, status: "ok", assetApiUrl: r.assetApiUrl, size: r.size, duration: r.duration, run: r.run, qa: r.qa ?? null,
    long: { assetApiUrl: L.assetApiUrl, size: L.size, duration: L.duration, wide: L.wide, ...(L.thumb ? { thumb: L.thumb } : {}), chapters: Array.isArray(L.chapters) ? L.chapters : [] } };
}

// Où en est la relecture humaine, en une phrase pour le message de validation de Jonathan (ok : rien à craindre).
export function bilanRevision(revs: { statut: string; membre: string; n: number }[]): { ok: boolean; texte: string } {
  const env = revs.filter((r) => r.statut !== "en_cours");
  if (!env.length) {
    const b = revs.reduce((a, r) => a + (r.n || 0), 0);
    return { ok: false, texte: b ? `vue par la rédaction, mais ${b} remarque${b > 1 ? "s" : ""} jamais envoyée${b > 1 ? "s" : ""}` : "pas revue par la rédaction" };
  }
  const reste = env.filter((r) => r.statut !== "traitee").length;
  if (reste) return { ok: false, texte: "révision envoyée par la rédaction, mais pas encore entièrement corrigée" };
  const n = env.reduce((a, r) => a + (r.n || 0), 0);
  return { ok: true, texte: `revue par la rédaction (${n} remarque${n > 1 ? "s" : ""}, toutes traitées)` };
}
