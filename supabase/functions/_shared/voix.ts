// Ce que la voix LIT, quand ça diffère de ce qui est ÉCRIT (23/12/2026, Jonathan : « il dit chat comme l'animal », « des IA sans la liaison »).
// Les sous-titres, le replay et la mémoire gardent le vrai texte : seule la demande à ElevenLabs passe par ici.
const ANIMAL = /\b(chatte|chaton|chien|chiens|félin|félins|animal|animaux|vétérinaire|croquettes?|miaul\w*|ronron\w*|souris|Schr[öo]dinger)\b/i;
export function pourLaVoix(t: string): string {
  let s = String(t || "").replace(/[’ʼ]/g, "'").replace(/[\u00a0\u202f\u2009]/g, " ");
  // le chat des auditeurs se dit « tchat » ; pas celui qui miaule
  if (!ANIMAL.test(s)) s = s.replace(/\bchat\b/g, "tchat").replace(/\bChat\b(?!\s*GPT)/g, "Tchat");
  return s;
}
