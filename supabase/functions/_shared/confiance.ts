// Writinglab — degré de confiance par journaliste (16/12/2026, idée de Jonathan).
// Certains parcours passent « à vérifier » : une personne malintentionnée pourrait créer une adresse au nom du chercheur et se répondre
// elle-même. Pour une journaliste en qui il a confiance, le rédacteur en chef coche, cas par cas, ce qui se valide tout seul.
// Réglage : wl_reglages « confiance_pieces » = { membre: [codes] }. Rien de coché (nouvelle personne) = tout passe par lui, comme avant.
// Écrit par wl-push (action « confiance », rédacteur en chef seulement), lu par wl-db au moment d'accorder les pièces.
// L'adresse de l'équipe (code « equipe ») n'est pas réglable : elle est toujours à vérifier.
// Tests hors ligne : deno test --allow-read supabase/functions/_shared/identite_test.ts
export const CODES = ["nom", "autre", "telephone", "webmail", "courte"];
export type Doute = { code: string; texte: string };

export function lireConfiance(valeur: unknown): Record<string, string[]> {
  let v: unknown = valeur; if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = null; } }
  const out: Record<string, string[]> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [m, l] of Object.entries(v)) if (Array.isArray(l)) out[m] = CODES.filter((c) => l.includes(c));
  return out;
}
export function trancher(doutes: Doute[], confiance: string[]) {
  const leve = (d: Doute) => CODES.includes(d.code) && confiance.includes(d.code);
  const restent = doutes.filter((d) => !leve(d)), leves = doutes.filter(leve);
  return { verifier: restent.length > 0, notes: restent.map((d) => d.texte).concat(leves.length ? ["validé d'office (confiance) : " + leves.map((d) => d.texte).join(", ")] : []) };
}
