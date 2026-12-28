// RADAR PREMIUM — LE GUIDE PRATIQUE A SA PLACE (21/12/2026, Jonathan : « les guides, ça peut marcher ; comment créer un workflow,
// il n'y en a aucun »). Nœud « Radar premium — guide pratique », entre « Evergreen — jour premium ? » (sortie oui) et
// « Claude — idées evergreen ». Il ajoute à la demande d'idées un complément : UN des sujets proposés est un guide pratique sur un
// outil ou un usage récent de l'IA. La règle du 27/10/2026 (un premium est d'abord une enquête, 2 titres en forme de guide au plus)
// reste dans « Evergreen — prépare la demande » ; la relance éventuelle repart de ce nœud-là, sans ce complément.
// Ne bloque jamais : à la moindre erreur, la demande repart inchangée.
// 28/12/2026 (Jonathan : « ChatGPT médecin », encore, sept semaines après) : ce nœud lit aussi TOUS nos premiums déjà rédigés dans
// Airtable et les donne au générateur d'idées, à part (ils étaient noyés parmi 687 titres d'actus). Il les passe à la suite
// (`premiumsEcrits`) : « Convertisseur — compléments » les donne au juge, qui n'en voyait que 6. Lecture en échec : liste vide, rien ne bloque.
const inp = $json;
let premiumsEcrits = [];
try {
  if (inp.premium === true) {
    const cfg = $("Config radar").first().json;
    const f = encodeURIComponent("AND({Type}='premium',OR({Status}='drafted',{Status}='approved',{Status}='published'))");
    const r = await this.helpers.httpRequest({ method: "GET", url: "https://api.airtable.com/v0/" + cfg.POSTHUMAIN_AIRTABLE_BASE + "/Radar?filterByFormula=" + f + "&pageSize=100&sort%5B0%5D%5Bfield%5D=CreatedAt&sort%5B0%5D%5Bdirection%5D=desc&fields%5B%5D=Title&fields%5B%5D=CreatedAt", headers: { Authorization: "Bearer " + cfg.POSTHUMAIN_AIRTABLE_TOKEN }, json: true, timeout: 10000 });
    premiumsEcrits = (r.records || []).map((x) => { const g = x.fields || {}; const t = String(g.Title || "").trim().slice(0, 200); return t ? t + (g.CreatedAt ? " (" + String(g.CreatedAt).slice(0, 10) + ")" : "") : ""; }).filter(Boolean);
  }
} catch (e) { premiumsEcrits = []; }
try {
  const body = inp.body;
  if (inp.premium === true && body && typeof body.system === "string" && body.system.indexOf("LE GUIDE PRATIQUE A SA PLACE") === -1) {
    const n = Number(inp.N_GEN) || 8;
    const NL = String.fromCharCode(10);
    const regle = [
      "COMPLÉMENT DU 21/12/2026 (demande de Jonathan ; il précise les règles ci-dessus et l'emporte sur elles pour ce sujet-là) — LE GUIDE PRATIQUE A SA PLACE :",
      "exactement UN des " + n + " sujets est un guide pratique sur un outil ou un usage de l'IA apparu ou transformé ces derniers mois (agents personnels qui agissent seuls, tâches planifiées, connecteurs, automatisations sans code... prends ce qui est réellement nouveau aujourd'hui).",
      "Ce lecteur ne paie pas pour comprendre mais pour FAIRE : à la fin de l'article, il a mis lui-même quelque chose en place, étape par étape.",
      "Ce sujet passe le test « Claude le fait déjà ? » pour une raison précise : une IA donne une version approximative, pas une procédure vérifiée ce mois-ci, écran par écran, avec ce qui est réellement ouvert en France et à quel prix. Nos lecteurs ont déjà payé pour cela : notre guide complet pour devenir un « travailleur 2.0 » a fait plus d'abonnés payants que la plupart de nos enquêtes récentes.",
      "Conditions : nature \"plan\" ; l'angle s'annonce clairement comme un guide à suivre (« le guide complet pour... », « le montage complet pour... ») et nomme le résultat concret obtenu à la fin ; il compte parmi les 2 titres en forme de guide autorisés ; cible grand public (quelqu'un qui utilise déjà ChatGPT ou Claude tous les jours), outil accessible en France ; jamais un tutoriel qui aurait pu paraître l'an dernier (« bien prompter », « débuter avec ChatGPT ») ; jamais un guide déjà publié ou déjà écarté (listes ci-dessus).",
      "Un seul, jamais deux : Posthumain reste un média d'enquête, pas un site de tutoriels. Classe-le à sa vraie place parmi les " + n + ", sans le favoriser."
    ].join(" ");
    const deja = premiumsEcrits.length ? NL + NL + "NOS PREMIUMS DÉJÀ ÉCRITS (tous, du plus récent au plus ancien). Aucun de tes " + n + " sujets, guide compris, ne refait l'un d'eux : même question posée au même lecteur, ou même service rendu, quels que soient les mots, l'exemple ou l'outil choisi. Partager un grand thème (IA et santé, IA et travail...) reste permis si la question et ce que le lecteur en retire sont vraiment autres." + NL + premiumsEcrits.map((t) => "- " + t).join(NL) : "";
    const body2 = Object.assign({}, body, { system: body.system + NL + NL + regle + deja });
    return [{ json: Object.assign({}, inp, { body: body2, guidePratique: true, premiumsEcrits }) }];
  }
} catch (e) {}
return [{ json: Object.assign({}, inp, { premiumsEcrits }) }];
