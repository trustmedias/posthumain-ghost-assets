// Un article de la veille dépassé par un article plus récent (22/12/2026, la première du Plateau : l'émission s'est ouverte sur « SpaceX veut
// attraper sa fusée » alors que l'article du jour disait que c'était fait ; refaite à la main 20 minutes avant l'antenne).
// L'IA dit seulement QUI est dépassé par QUI ; tout le reste (dates, chaînes, questions des abonnés) est du calcul, testé hors ligne.
export type Paru = { id: string; titre: string; extrait: string; publie: string };

export const CONSIGNE_DEPASSES = `Tu prépares une émission qui débat des articles d'un média. On te donne une liste d'articles numérotés, du plus ancien au plus récent, avec leur heure de publication.
Repère chaque article DÉPASSÉ : un article plus récent de la liste traite du MÊME événement ou de la MÊME affaire et en donne la suite (le résultat d'une tentative annoncée, une confirmation, un démenti, une décision, un nouveau bilan). Débattre de l'ancien ferait croire que l'on ignore la suite.
Ne sont PAS dépassés : deux articles sur le même domaine, la même entreprise ou la même technologie, mais sur des événements différents ; un article de fond, un guide ou une enquête que la suite ne contredit pas. Dans le doute : pas dépassé.
Réponds UNIQUEMENT en JSON : {"depasses":[{"ancien":1,"recent":3,"pourquoi":"12 mots au plus"}]} ; liste vide si aucun.`;

const temps = (x: { publie: string }) => Date.parse(x.publie) || 0;
/** Articles sans doublon, du plus ancien au plus récent. */
export function ranger(l: Paru[]): Paru[] {
  const vus = new Set<string>();
  return l.filter((x) => x && x.id && !vus.has(x.id) && (vus.add(x.id), true)).sort((a, b) => temps(a) - temps(b));
}
/** Réponse de l'IA → { ancien: recent } ; une paire impossible (numéro inconnu, même article, « récent » plus vieux) est ignorée. */
// deno-lint-ignore no-explicit-any
export function lireDepasses(o: any, l: Paru[]): Record<string, string> {
  const r: Record<string, string> = {};
  for (const x of (Array.isArray(o?.depasses) ? o.depasses : [])) {
    const a = l[Number(x?.ancien) - 1], b = l[Number(x?.recent) - 1];
    if (!a || !b || a.id === b.id || temps(b) <= temps(a)) continue;
    if (!r[a.id] || temps(b) > temps(l.find((y) => y.id === r[a.id])!)) r[a.id] = b.id;
  }
  return r;
}
/** La version la plus récente d'un article (A dépassé par B, lui-même dépassé par C → C). */
export function suivre(id: string, alias: Record<string, string>): string {
  const vus = new Set<string>();
  let x = String(id || "");
  while (alias[x] && !vus.has(x)) { vus.add(x); x = alias[x]; }
  return x;
}
/** Remplace, à la même place, chaque article dépassé par sa version la plus récente ; jamais deux fois le même. */
export function remplacer<T extends { id: string }>(choisis: T[], tous: T[], alias: Record<string, string>): { posts: T[]; remplaces: { ancien: T; recent: T }[] } {
  const posts: T[] = [], remplaces: { ancien: T; recent: T }[] = [];
  for (const p of choisis) {
    const id = suivre(p.id, alias), n = id === p.id ? p : tous.find((x) => x.id === id);
    if (n && n.id !== p.id) remplaces.push({ ancien: p, recent: n });
    const garde = n || p;
    if (!posts.some((x) => x.id === garde.id)) posts.push(garde);
  }
  return { posts, remplaces };
}
