// GUIDE PRATIQUE PREMIUM (21/12/2026, Jonathan) : un premium dont Radar.Format = guide doit pouvoir etre SUIVI etape par etape
// jusqu'a un resultat concret. Ce noeud, pose juste avant l'appel de redaction, ajoute au brief les principes du guide (etapes
// verifiees sur l'aide officielle du moment, convention « Etape N : » que le site met en forme avec des pastilles :
// guides/procedures.js du depot posthumain-ghost-assets) et donne plus de pages a ouvrir. Tout autre article passe tel quel.
// Ne bloque jamais : a la moindre erreur, la requete repart inchangee.
const inp = $json;
try {
  const brief = $("Prepare brief redaction").first().json || {};
  const estGuide = String(brief.type || "").toLowerCase() === "premium" && String(brief.format || "").toLowerCase() === "guide";
  const body = inp.requestBody;
  if (estGuide && body && Array.isArray(body.system) && body.system[0] && typeof body.system[0].text === "string" && body.system[0].text.indexOf("GUIDE PRATIQUE (") === -1) {
    const regle = [
      "GUIDE PRATIQUE (le brief l'annonce sur sa ligne « Format : guide » ; cette règle s'ajoute à ton skill d'enquête) : ce lecteur ne paie pas pour comprendre, il paie pour FAIRE. À la fin de l'article, il a réellement mis en place ce que le titre promet, en suivant le texte dans l'ordre, sans chercher ailleurs ni deviner une étape. L'enquête garde sa place (pourquoi maintenant, ce qui marche et ce qui rate, cas documentés, ce que ça coûte), mais le cœur de ce qui est payant est la procédure, complète.",
      "ACTUALITÉ : un guide périmé ou approximatif est pire qu'aucun guide. Avant d'écrire une étape, ouvre avec web_fetch la page d'aide officielle ou la documentation de l'outil concerné et vérifie comment la chose se fait AUJOURD'HUI : où elle se trouve, comment elle s'appelle, quel abonnement elle demande, à quel prix, et si elle est réellement ouverte dans les pays de nos lecteurs (France d'abord, puis Belgique, Suisse, Canada). Un outil inaccessible à un lecteur français ne peut pas être le cœur du guide : il est signalé comme tel et une solution accessible est donnée à sa place. N'écris jamais un chemin de menu, un nom de bouton ou un prix de mémoire. Ce que tu n'as pas pu vérifier, dis-le simplement dans la phrase (« dans les réglages, rubrique Connecteurs ou un intitulé proche ») : les interfaces changent, une indication honnête vaut mieux qu'une précision fausse. Écris une fois, près de la première procédure, à quelle date les étapes ont été vérifiées.",
      "ÉTAPES : chaque étape est une action que le lecteur accomplit lui-même ; elle dit quoi faire, où, ce qu'il doit voir ou obtenir quand c'est réussi, et le vrai piège à éviter quand il y en a un. Toute consigne à donner à l'outil est écrite en entier, prête à copier, selon les règles des prompts de ton skill. Une étape qui ne fait rien faire de concret (« définissez vos objectifs ») n'est pas une étape.",
      "MISE EN FORME DES PROCÉDURES : le site reconnaît une procédure à ses intertitres et la met en forme tout seul (pastilles numérotées, étapes à cocher) ; dans le mail, elle reste un texte normal. Une seule convention, sans aucun HTML particulier : chaque étape s'ouvre par un <h3> qui commence par « Étape N : » suivi de l'action (<h3>Étape 1 : Activez l'agent dans votre compte</h3>), numérotées dans l'ordre à partir de 1, et son contenu suit en paragraphes normaux. Une courte suite de clics à l'intérieur d'une étape s'écrit en liste numérotée simple (<ol><li>…</li></ol>), dans le corps, jamais dans une carte html (réservée à la liste des sources). Si l'article contient plusieurs procédures, chacune repart de « Étape 1 : » sous son propre <h2>. « Étape N : » ne sert que pour une vraie procédure à suivre dans l'ordre, jamais pour des conseils, des idées ou les parties de l'enquête.",
      "PAYWALL DU GUIDE : avant le mur, le lecteur voit ce qu'il aura mis en place à la fin et pourquoi ça vaut le coup, pas la procédure ; elle est derrière le mur.",
      "BUDGET D'OUTILS DU GUIDE (remplace la limite de web_fetch donnée plus haut) : jusqu'à 16 pages web_fetch, d'abord l'aide officielle et la documentation des outils, puis les chiffres et propos que tu cites, plus 1 page réservée à la couverture."
    ].join(" ");
    body.system[0].text = body.system[0].text + "\n\n" + regle;
    for (const t of (body.tools || [])) { if (t && t.name === "web_fetch") { t.max_uses = 17; t.max_content_tokens = 8000; } }
    return [{ json: Object.assign({}, inp, { requestBody: body, guidePratique: true }) }];
  }
} catch (e) {}
return [{ json: inp }];
