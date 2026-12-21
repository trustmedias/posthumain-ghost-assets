// RADAR PREMIUM — COMPLÉMENTS DU CONVERTISSEUR (21/12/2026). Nœud « Convertisseur — compléments », entre « Evergreen — vivier »
// et « Claude — Convertisseur ». Trois défauts vus sur le Radar du 20/12/2026 (comparatif des abonnements IA, « où vivre dans 5 ans ») :
// 1. le Convertisseur ne recevait pas les sujets déjà écartés par la rédaction : il en a reproposé deux ;
// 2. il notait ses propres idées (toutes à 7, le seuil) : sa note ne compte plus, un second lecteur les juge à l'aveugle
//    (nœuds « Contre-épreuve — … » juste après lui) ;
// 3. il recalait tout guide au critère « je demande à mon IA » : un guide pratique à jour se juge autrement.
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
    const txt = [
      "COMPLÉMENTS DU 21/12/2026 (demande de Jonathan). Ils précisent ce qui précède et l'emportent en cas de différence.",
      "1. SUJETS DÉJÀ PROPOSÉS À LA RÉDACTION ET ÉCARTÉS : la rédaction a déjà vu les sujets ci-dessous ces dernières semaines et ne les a pas retenus. Ils sont interdits pour tes remplacements au même titre que les sujets déjà traités : ni repris, ni reformulés, ni tournés vers une autre cible ou un autre angle." + NL + (ecartes.length ? ecartes.map((t) => "- " + t).join(NL) : "(aucun)"),
      "2. TU NE NOTES PLUS TES PROPRES IDÉES : la note que tu donnes à tes remplacements ne compte pas. Chacun est jugé ensuite par un second lecteur qui ne sait pas d'où il vient, avec les mêmes critères que toi, et jeté sous " + seuil + ". Inutile de les défendre : ne propose que des sujets qui survivront à ce jugement, et laisse \"score\" à 0 dans \"remplacements\".",
      "3. GUIDES PRATIQUES : un candidat ou un remplacement qui s'annonce comme un guide à suivre, sur un outil ou un usage de l'IA apparu ou transformé ces derniers mois, ne tombe pas au critère 2 comme les autres. Une IA en donne une version approximative ; ce que le lecteur achète, c'est une procédure vérifiée ce mois-ci, étape par étape, avec ce qui est réellement ouvert en France et à quel prix. Juge-le sur trois points : l'outil ou l'usage est-il vraiment nouveau (pas un tutoriel qui aurait pu paraître l'an dernier) ; le résultat obtenu à la fin est-il concret et désirable pour un lecteur grand public ; peut-il le faire lui-même, depuis la France, sans compétence technique. Trois oui : 7 ou plus. Un guide vague, sur un outil ancien ou pour spécialistes : 5 au plus. Au plus un guide parmi tes remplacements."
    ].join(NL + NL);
    return [{ json: Object.assign({}, inp, { convBody: Object.assign({}, cb, { system: cb.system + NL + NL + txt }), complements: true, ecartesTransmis: ecartes.length }) }];
  }
} catch (e) {}
return [{ json: inp }];
