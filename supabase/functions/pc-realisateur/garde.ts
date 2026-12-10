// Le Plateau — garde « jamais deux voix en même temps » (10/12/2026, Jonathan : « je n'ai pas envie de lancer officiellement et que
// ça bugue chez tout le monde »). Le planning est construit pour que les répliques se suivent ; ce contrôle ne suppose PAS qu'il a
// raison : il relit les heures finales et signale toute paire de voix qui se recouvrent plus qu'une coupure de parole voulue
// (150–400 ms de chevauchement, 550–950 ms d'interruption). Au test n° 11 (08/12/2026), il aurait vu 6 recouvrements, jusqu'à 24,5 s ;
// aux tests n° 9 et 10, aucun (pire cas voulu : 786 ms). Fonction pure, testée hors ligne : deno test garde_test.ts.
export type Passage = { id: number; debut: number; finParole: number };
export type Recouvrement = { avant: number; apres: number; ms: number };
export const TOLERANCE_MS = 1500;

// Recouvrements au-delà de la tolérance : chaque réplique est comparée à la voix qui finit le plus tard avant elle (pas seulement à
// la précédente : une longue réplique peut en recouvrir plusieurs).
export function recouvrements(plan: Passage[], tolerance = TOLERANCE_MS): Recouvrement[] {
  const l = [...plan].filter((p) => Number.isFinite(p.debut) && Number.isFinite(p.finParole)).sort((a, b) => a.debut - b.debut || a.id - b.id);
  const out: Recouvrement[] = [];
  let fin = -Infinity, qui = 0;
  for (const p of l) {
    if (fin - p.debut > tolerance) out.push({ avant: qui, apres: p.id, ms: Math.round(fin - p.debut) });
    if (p.finParole > fin) { fin = p.finParole; qui = p.id; }
  }
  return out;
}

// Heures corrigées : toute réplique « déplaçable » qui recouvre trop une voix d'avant est repoussée juste après elle (pause comprise) ;
// les suivantes suivent si besoin. Renvoie seulement les répliques dont l'heure change.
export function corriger(plan: (Passage & { deplacable: boolean })[], pause = 350, tolerance = TOLERANCE_MS): Map<number, number> {
  const l = [...plan].filter((p) => Number.isFinite(p.debut) && Number.isFinite(p.finParole)).sort((a, b) => a.debut - b.debut || a.id - b.id);
  const out = new Map<number, number>();
  let fin = -Infinity;
  for (const p of l) {
    let debut = p.debut;
    if (fin - debut > tolerance && p.deplacable) { debut = fin + pause; out.set(p.id, debut); }
    fin = Math.max(fin, debut + (p.finParole - p.debut));
  }
  return out;
}
