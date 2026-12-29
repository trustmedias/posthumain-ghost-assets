// Le Plateau — petites fonctions pures autour d'une réplique (17/12/2026, audit avant la première), testées hors ligne :
// deno test supabase/functions/pc-realisateur/replique_test.ts
// deno-lint-ignore no-explicit-any
type Em = any;

// le texte d'un auditeur est cité entre « » dans les consignes des IA : ses propres « » deviennent des guillemets anglais, pour qu'il ne
// puisse pas « fermer » la citation et écrire la suite de la consigne à notre place
export const sansChevrons = (t: unknown) => String(t ?? "").replace(/[«‹]\s*/g, "“").replace(/\s*[»›]/g, "”");

// 17/12/2026 (émission n° 12 : GPT a écrit « Surprised] Oui… », lu tel quel par la voix) : seules les balises autorisées passent, en
// minuscules ; une balise inconnue ou bancale (crochet manquant) est retirée, et il ne reste aucun crochet isolé.
export function balisesPropres(t: string, balises: string[]): string {
  const ok = new Set(balises.map((b) => b.replace(/[\[\]]/g, "").toLowerCase().trim()));
  // une balise reconnue devient un jeton à l'abri (\u0001nom\u0002), une inconnue disparaît ; à la fin, les jetons redeviennent [nom]
  const jeton = (x: string) => { const k = x.toLowerCase().replace(/\s+/g, " ").trim(); return ok.has(k) ? "\u0001" + k + "\u0002 " : " "; };
  let s = String(t || "").replace(/[\u0001\u0002]/g, "").replace(/\[([^\[\]\n]{1,40})\]/g, (_m, x) => jeton(x));
  // crochet fermant sans ouvrant (« Surprised] Oui ») ou ouvrant sans fermant (« [sighs Franchement ») : un ou deux mots latins collés au crochet
  s = s.replace(/(^|\s)([A-Za-z]{3,14}(?: [A-Za-z]{3,14})?)\](?=\s|$)/g, (_m, av, x) => av + jeton(x));
  s = s.replace(/\[([A-Za-z]{3,14}(?: throat)?)(?=\s|$)/g, (_m, x) => jeton(x));
  s = s.replace(/[\[\]]/g, " ").replace(/\u0001/g, "[").replace(/\u0002/g, "]");
  return s.replace(/\s{2,}/g, " ").replace(/\s+([,.])/g, "$1").trim();
}
// balises d'émotion rares (17/12/2026, émission n° 13 : une réplique sur deux en portait, 12 rires et 5 raclements de gorge en 15 min) :
// une seule par réplique ([interrupting] en plus si la régie l'a demandé), jamais de raclement de gorge, et aucune si l'une des deux
// répliques précédentes en avait déjà une
export function moinsDeBalises(t: string, precedentes: string[] = []): string {
  // 17/12/2026, Jonathan : rires et raclements de gorge permis, mais pas en boucle. Au plus une balise par réplique, et jamais la même
  // que dans les répliques récentes (variété, pas interdiction).
  const re = /\[(?!interrupting\])[a-z ]{3,20}\]\s*/gi;
  const cle = (m: string) => m.replace(/[\[\]\s]/g, "").toLowerCase();
  const recentes = new Set(precedentes.flatMap((x) => (String(x || "").match(re) || []).map(cle)));
  let vu = false;
  const s = String(t || "").replace(re, (m) => {
    if (vu || recentes.has(cle(m))) return "";
    vu = true; return m;
  });
  return s.replace(/\s{2,}/g, " ").trim();
}
// réplique coupée par la limite de mots (Fable : « … des preuves publiées. Voilà, ») : on s'arrête à la dernière phrase complète
export function finPropre(t: string): string {
  const s = String(t || "").trim();
  if (!s || /[.!?…—–»”"]$/.test(s)) return s;
  const m = s.match(/^[\s\S]*[.!?…](?=\s)/);
  return m && m[0].length >= s.length * 0.5 ? m[0].trim() : s;
}
// qui parle juste après (émission n° 12 : « GPT, à toi ! » et c'est Gemini qui répond ; après Fable, Opus pose une question à une IA et une
// autre enchaîne sur autre chose)
export function apresToi(nomDe: (id: string) => string, s: { voix: string; origine?: string; meta?: Em | null }, suivant?: Em | null): string {
  if (!suivant || suivant.voix === "auditeur" || s.meta?.cloture) return "";
  if (suivant.voix === s.voix) return "\nC'est encore toi qui parles juste après : ne passe la parole à personne et ne pose de question à aucun autre membre du plateau à la fin de cette réplique.";
  const nom = nomDe(suivant.voix);
  if (!nom) return "";
  if (suivant.meta?.interrompt) return ""; // elle va te couper : la consigne d'interruption suffit
  const dejaEcrite = s.origine && s.origine !== "deroule" && suivant.origine === "deroule" && !!String(suivant.texte || "").trim();
  // 18/12/2026 (essai n° 14) : une question d'auditeur sur le sujet précédent, puis Gemini enchaîne avec sa réplique déjà prête sur le sujet en
  // cours (« même pas un record ») : tout le monde a cru qu'elle parlait encore du robot. Qui rend la parole RAMÈNE le sujet en quelques mots.
  const suite = String(suivant.texte || "").replace(/\[[a-z ]{3,20}\]\s*/gi, "").replace(/\s+/g, " ").trim().slice(0, 260);
  // 29/12/2026 (émission n° 17) : « DeepSeek, pourquoi ce blocage ? » et DeepSeek parle des chances de survie. Chaque IA inventait sa question
  // de relance sans savoir ce que la régie avait prévu pour la suivante (trois fois ce soir-là). Elle connaît maintenant ce plan.
  const plan = suivant.origine === "deroule" ? String(suivant.consigne || "").replace(/\s+/g, " ").trim().slice(0, 260) : "";
  return dejaEcrite
    ? `\nJuste après toi, ${nom} reprend le fil du débat avec une réplique déjà prête : « ${suite} ». Ne pose aucune nouvelle question et ne lance aucun nouveau sujet (personne n'y répondrait). Termine en rendant la parole à ${nom}, et à personne d'autre, en RAMENANT LE SUJET de cette réplique en quelques mots, pour que l'auditeur comprenne qu'on y revient (« ${nom}, on revient à … », « revenons à …, ${nom} ? ») ; ne dis rien de ce qu'elle va dire.`
    : `\nJuste après toi, c'est ${nom} qui parle. Tu n'es pas obligé de passer la parole ; mais si tu poses une question à quelqu'un ou si tu donnes la parole à la fin de ta réplique, c'est à ${nom}, jamais à un autre.${plan ? `\nLa régie a prévu ceci pour ${nom} : « ${plan} ». Si tu lui poses une question, ce doit être celle à laquelle cette réplique-là répond vraiment ; sinon, finis sans question, sur ton idée. Garde ce plan pour toi : ne donne ni ses chiffres ni sa réponse, et ne dis pas ce que ${nom} va dire.` : ""}`;
}
