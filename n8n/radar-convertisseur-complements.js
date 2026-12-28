// RADAR PREMIUM — COMPLÉMENTS DU CONVERTISSEUR (21/12/2026). Nœud « Convertisseur — compléments », entre « Evergreen — vivier »
// et « Claude — Convertisseur ». Trois défauts vus sur le Radar du 20/12/2026 (comparatif des abonnements IA, « où vivre dans 5 ans ») :
// 1. le Convertisseur ne recevait pas les sujets déjà écartés par la rédaction : il en a reproposé deux ;
// 2. il notait ses propres idées (toutes à 7, le seuil) : sa note ne compte plus, un second lecteur les juge à l'aveugle
//    (nœuds « Contre-épreuve — … » juste après lui) ;
// 3. il recalait tout guide au critère « je demande à mon IA » : un guide pratique à jour se juge autrement.
// 28/12/2026 (Jonathan : « ChatGPT médecin », encore) : le juge ne recevait que 120 titres mélangés et nos 6 derniers premiums, et la
// règle « déjà traité » ne visait que SES idées, jamais les candidats. Il reçoit désormais tous nos premiums (lus par « Radar premium —
// guide pratique ») et note 2 au plus toute redite, candidat ou remplacement ; la contre-épreuve reprend la même consigne. Il propose
// aussi toujours 8 remplacements quand il en manque : le tri est plus dur, il faut plus de matière pour garder 3 sujets.
// 28/12/2026 (Jonathan : « ça trouve pas non plus des bons sujets ») : le juge exigeait une action pour le lecteur et recalait donc tout ce
// qui fascine, alors que c'est ce que nos abonnés demandent sur /vote. Il a désormais deux raisons de payer (complément 6), voit le fait
// derrière chaque candidat, et recale un premium qui étire une de nos actus gratuites (complément 7 : les jouets IA, déjà traités).
// Le texte est AJOUTÉ à la consigne construite par « Evergreen — vivier » (rien n'y est remplacé).
// Ne bloque jamais : à la moindre erreur, la demande repart inchangée.
const inp = $json;
try {
  const cb = inp.convBody;
  if (cb && typeof cb.system === "string" && cb.system.indexOf("COMPLÉMENTS DU 21/12/2026") === -1) {
    const NL = String.fromCharCode(10);
    let ecartes = [];
    try { ecartes = $("Evergreen — prépare la demande").first().json.skippedTitles || []; } catch (e) { ecartes = []; }
    // Toute la liste (45 jours, du plus récent au plus ancien) : le 20/12, les deux versions déjà écartées de « où vivre » étaient 145e et 185e.
    ecartes = ecartes.slice(0, 300).map((t) => String(t || "").trim()).filter(Boolean);
    const seuil = Number(inp.seuil) || 7;
    let ecrits = [];
    try { ecrits = $("Radar premium — guide pratique").first().json.premiumsEcrits || []; } catch (e) { ecrits = []; }
    let mat = {};
    try { mat = $("Radar premium — guide pratique").first().json.matiere || {}; } catch (e) { mat = {}; }
    const faits = (inp.pool || []).map((c, i) => { const m = String(c.snippet || "").match(/Portee declaree : [^/]*\/5\. ([\s\S]*)$/); return m && m[1].trim() ? (i + 1) + ". " + m[1].trim().slice(0, 600) : ""; }).filter(Boolean);
    const txt = [
      "COMPLÉMENTS DU 21/12/2026 (demande de Jonathan). Ils précisent ce qui précède et l'emportent en cas de différence.",
      "1. SUJETS DÉJÀ PROPOSÉS À LA RÉDACTION ET ÉCARTÉS : la rédaction a déjà vu les sujets ci-dessous ces dernières semaines et ne les a pas retenus. Ils sont interdits pour tes remplacements au même titre que les sujets déjà traités : ni repris, ni reformulés, ni tournés vers une autre cible ou un autre angle." + NL + (ecartes.length ? ecartes.map((t) => "- " + t).join(NL) : "(aucun)"),
      "2. TU NE NOTES PLUS TES PROPRES IDÉES : la note que tu donnes à tes remplacements ne compte pas. Chacun est jugé ensuite par un second lecteur qui ne sait pas d'où il vient, avec les mêmes critères que toi, et jeté sous " + seuil + ". Inutile de les défendre : ne propose que des sujets qui survivront à ce jugement, et laisse \"score\" à 0 dans \"remplacements\".",
      "3. GUIDES PRATIQUES : un candidat ou un remplacement qui s'annonce comme un guide à suivre, sur un outil ou un usage de l'IA apparu ou transformé ces derniers mois, ne tombe pas au critère 2 comme les autres. Une IA en donne une version approximative ; ce que le lecteur achète, c'est une procédure vérifiée ce mois-ci, étape par étape, avec ce qui est réellement ouvert en France et à quel prix. Juge-le sur trois points : l'outil ou l'usage est-il vraiment nouveau (pas un tutoriel qui aurait pu paraître l'an dernier) ; le résultat obtenu à la fin est-il concret et désirable pour un lecteur grand public ; peut-il le faire lui-même, depuis la France, sans compétence technique. Trois oui : 7 ou plus. Un guide vague, sur un outil ancien ou pour spécialistes : 5 au plus. Au plus un guide parmi tes remplacements.",
      "4. REDITES : un abonné ne paie pas deux fois pour le même article. Avant de noter, compare chaque sujet, candidat comme remplacement, à la liste complète de nos premiums ci-dessous. S'il pose la même question au même lecteur, ou lui rend le même service, qu'un premium déjà écrit, même avec d'autres mots, un autre exemple ou un autre outil, il est noté 2 au plus, si séduisant soit-il, et la raison nomme ce premium. Un grand thème commun ne suffit pas à faire une redite : la question et ce que le lecteur en retire doivent se recouvrir. Cette règle passe avant la règle 3 : un guide qui refait un guide est une redite." + NL + "Tous nos premiums déjà écrits, du plus récent au plus ancien :" + NL + (ecrits.length ? ecrits.map((t) => "- " + t).join(NL) : "(liste indisponible)"),
      "5. NOMBRE DE REMPLACEMENTS : dès qu'il manque un candidat au seuil, propose 8 remplacements (ce nombre remplace celui donné plus haut), vraiment différents les uns des autres : beaucoup seront écartés ensuite. Au moins 5 relèvent de la fascination (complément 6), et chacun s'appuie sur un fait précis que tu connais.",
      "6. DEUX RAISONS DE PAYER, PAS UNE : jusqu'ici tu ne reconnaissais que l'utile (une décision à prendre), et tu recalais tout ce qui fascine. Or nos abonnés payants écrivent eux-mêmes ce qu'ils veulent lire, et c'est surtout de la fascination :" + NL + (mat.voeux || "(liste indisponible)") + NL + "Leurs votes :" + NL + (mat.votes || "(liste indisponible)") + NL + "Pour un sujet « bascule » ou « revelation », le critère 4 (« j'y peux quelque chose ») ne s'applique donc pas. Juge-le sur trois points : un fait récent, précis et vérifiable le porte (pas une projection vague) ; il change l'idée que je me fais de mon corps, de mon cerveau, de ma liberté ou du monde ; il y a une enquête à lire que je ne trouverai pas gratuitement. Trois oui : 7 ou plus. Un sujet vague reste à 4 au plus. À l'inverse, l'utile s'use : regarde les zéros récents ci-dessous avant de donner 7 à un sujet de plus sur la carrière, l'employeur, les enfants ou les achats." + NL + (mat.resultats || "(liste indisponible)"),
      "7. ACTUS GRATUITES DÉJÀ PARUES CHEZ NOUS : si l'une d'elles donne déjà l'essentiel du sujet, l'enquête ne ferait que l'étirer : 3 au plus, et la raison nomme cette actu. Un même domaine avec une tout autre question reste permis." + NL + (mat.actus || "(liste indisponible)"),
      "8. LES FAITS DERRIÈRE LES CANDIDATS DU JOUR (trouvés par une recherche web ; vide si la demande ci-dessous porte sur d'autres sujets que ceux-là) :" + NL + (faits.length ? "Liste d'origine : " + (inp.pool || []).map((c, i) => (i + 1) + " = « " + c.title + " »").join(" ; ") + NL + faits.join(NL) : "(aucun)")
    ].join(NL + NL);
    return [{ json: Object.assign({}, inp, { convBody: Object.assign({}, cb, { system: cb.system + NL + NL + txt }), complements: true, ecartesTransmis: ecartes.length }) }];
  }
} catch (e) {}
return [{ json: inp }];
