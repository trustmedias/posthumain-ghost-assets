// Où glisser une intervention (question, chat, Fable, Jonathan) dans le programme, et qui y répond. Calcul pur, testé hors ligne.
// 22/12/2026 (la première) : le chat est tombé entre « Gemini, quel est le conseil le plus utile ? » et la réponse de Gemini, une question
// entre « Opus, tu lances le chrono ? » et sa réponse, Fable entre GPT et la réplique qui la coupait. La règle existait mais n'avançait
// que d'UNE réplique : quand la suivante posait elle aussi une question, on tombait dessus.
// deno-lint-ignore no-explicit-any
type Seg = any;
const sansB = (t: string) => String(t || "").replace(/\[[^\]\n]{1,40}\]/g, "").trim();
const generique = (s: Seg) => s?.origine === "jingle" && !!s.meta?.generique;
/** La réplique attend une suite : question, phrase coupée (— ou …). */
export const attend = (s: Seg | undefined): boolean => !!s && s.origine === "deroule" && /(?:\?|…|\.\.\.|[—–-])\s*["»”]?\s*$/.test(sansB(s.texte));
/** On peut insérer entre a et b sans casser un échange. */
export function libre(a: Seg | undefined, b: Seg | undefined): boolean {
  if (!a || !b || b.origine !== "deroule") return true;
  return !attend(a) && !b.meta?.interrompt && !b.meta?.chevauche;
}
/** Avance jusqu'à la première place libre (4 répliques au plus, environ 50 s) ; à défaut, au moins jamais entre une phrase coupée et celle
 *  qui la coupe ; à défaut, la place demandée. Ne dépasse ni le générique de fin, ni le début de la conclusion. */
export function placeLibre(segs: Seg[], i: number, max = 4): number {
  const ok = (j: number) => j < segs.length - 1 && !generique(segs[j + 1]) && (j === i || !segs[j].conclusion || segs[i].conclusion);
  for (let j = i; j <= i + max && ok(j); j++) if (libre(segs[j], segs[j + 1])) return j;
  for (let j = i; j <= i + max && ok(j); j++) if (!segs[j + 1].meta?.interrompt && !segs[j + 1].meta?.chevauche) return j;
  return i;
}
/** Un auditeur pose sa question sur un article dont le débat n'a pas encore commencé : elle attend son sujet (22/12 : question sur les IA
 *  d'OpenAI lue pendant l'ouverture, avant que quiconque ait dit de quoi il s'agissait). Vrai = trop tôt. */
export function tropTot(segs: Seg[], blocs: { article?: string | null }[], slug: string | null | undefined, now: number, marge = 45_000): boolean {
  if (!slug) return false;
  const cible = (blocs || []).findIndex((b) => b?.article && b.article === slug);
  if (cible < 0) return false;
  const l = segs.filter((s) => s.origine === "deroule" && s.bloc === cible);
  const s = l[Math.min(1, l.length - 1)]; // deux répliques pour planter le décor
  if (!s || s.statut === "joue") return false;
  const dp = s.debut_prevu ? Date.parse(s.debut_prevu) : NaN;
  return !(dp <= now + marge);
}
/** Relecture du texte complet : lit la réponse de l'IA, écarte tout ce qui serait risqué. */
export type Correction = { ordre: number; texte: string; pourquoi: string };
// deno-lint-ignore no-explicit-any
export function lireCorrections(o: any, segs: Seg[], max = 10): Correction[] {
  const r: Correction[] = [], mots = (t: string) => sansB(t).split(/\s+/).filter(Boolean).length;
  for (const x of (Array.isArray(o?.corrections) ? o.corrections : [])) {
    const s = segs.find((y) => y.origine === "deroule" && Number(y.ordre) === Number(x?.ordre));
    const texte = String(x?.texte || "").replace(/\s+/g, " ").trim();
    if (!s || !texte || r.some((y) => y.ordre === Number(s.ordre)) || texte === String(s.texte).trim()) continue;
    const n = mots(texte), avant = mots(s.texte);
    if (n < 5 || n > Math.max(avant + 12, 30) || n > 75) continue;                       // ni vide, ni rallongée
    if (attend(s) && /[—–]\s*$/.test(sansB(s.texte)) && !/[—–]\s*$/.test(texte)) continue; // phrase coupée : elle doit le rester
    r.push({ ordre: Number(s.ordre), texte, pourquoi: String(x?.pourquoi || "").slice(0, 160) });
    if (r.length >= max) break;
  }
  return r;
}
export const CONSIGNE_RELECTURE = `Tu relis le texte complet d'une émission de radio avant l'enregistrement. Des IA y débattent ; chaque réplique a été écrite séparément, d'où des ratés. Tu corriges SEULEMENT les vrais ratés, ceux qu'un auditeur remarquerait :
1. à côté : la réplique ne répond pas à ce qu'on vient de lui demander, ou réagit à quelque chose que personne n'a dit (« Exactement » après une question, étonnement sans raison, « Ah bon, … ? » sans lien) ;
2. contradiction avec le dossier ou avec un fait déjà dit dans l'émission (ex. « la surveillance n'a rien vu », puis « elle a vu mais n'a prévenu personne ») ;
3. redite flagrante : la même explication ou le même chiffre redonné presque mot pour mot comme s'il était nouveau (un rappel court, un désaccord qui s'appuie dessus ou un verdict final n'en est pas une) ;
4. la réplique s'adresse à la mauvaise personne, ou passe la parole à quelqu'un qui ne parle pas juste après ;
5. phrase absurde ou blague incompréhensible (« je riais parce que… » suivi d'une explication bancale), phrase inachevée sans tiret alors que personne ne coupe ;
6. même accroche ou même formule que dans une réplique proche (« Pardon X, je te coupe » deux fois).
Avant de répondre, prends CHAQUE question posée à un membre du plateau et regarde la réplique d'après : répond-elle à cette question-là ? (« pourquoi ce blocage ? » suivi des chances de survie : non.) Sinon c'est un raté, même si les deux parlent du même sujet. Répare alors de préférence la QUESTION : remplace-la par celle à laquelle la réplique d'après répond, ou retire-la.
Ne touche à rien d'autre : ni le style, ni les vannes réussies, ni les désaccords, ni les défauts assumés des personnages. Une émission sans raté = liste vide.
Pour chaque raté, la PLUS PETITE retouche qui le répare : change ou retire le morceau raté, garde le reste mot pour mot, et surtout l'information que la réplique apportait (ne la remplace pas par un autre fait du dossier). Même personnage, même longueur ou plus courte, français parlé de tous les jours, en gardant les balises entre crochets utiles. Si elle finissait par un tiret (—), elle est coupée par la suivante : elle doit encore finir par un tiret. Uniquement des faits du dossier. Vérifie que ta version s'enchaîne avec la réplique d'avant ET celle d'après, qui restent telles quelles.
Réponds UNIQUEMENT en JSON : {"corrections":[{"ordre":12,"pourquoi":"8 mots au plus","texte":"…"}]}, 10 corrections au plus, les plus gênantes d'abord.`;
