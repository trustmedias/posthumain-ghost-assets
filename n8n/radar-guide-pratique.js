// RADAR PREMIUM — LA DEMANDE DE SUJETS (28/12/2026). Nœud « Radar premium — guide pratique » (nom d'origine gardé : « Convertisseur —
// compléments » le lit), entre « 🧪 Lab — matière du Radar premium » et « Claude — idées evergreen ».
// Jonathan, 28/12 : « ça trouve pas non plus des bons sujets, c'est quoi ces sujets de merde ». Cause : le générateur inventait sans
// rien lire, à partir de nos seuls anciens succès (travail, argent, enfants), avec 54 000 caractères d'interdits. Il tournait en rond.
// Ce nœud REMPLACE sa consigne : il cherche d'abord sur le web ce qui se passe vraiment, part de ce que nos abonnés demandent (page
// /vote), voit le résultat de TOUS nos premiums (échecs compris) et les actus gratuites déjà parues. La consigne de « Evergreen —
// prépare la demande » ne sert plus qu'en secours (matière illisible, relance). Ne bloque jamais : à la moindre erreur, elle repart telle quelle.
const inp = $("Evergreen — prépare la demande").first().json;
const M = ($json && $json.ok === true) ? $json : {};
const NL = String.fromCharCode(10);
let premiumsEcrits = [];
try {
  if (inp.premium === true) {
    const cfg = $("Config radar").first().json;
    const f = encodeURIComponent("AND({Type}='premium',OR({Status}='drafted',{Status}='approved',{Status}='published'))");
    const r = await this.helpers.httpRequest({ method: "GET", url: "https://api.airtable.com/v0/" + cfg.POSTHUMAIN_AIRTABLE_BASE + "/Radar?filterByFormula=" + f + "&pageSize=100&sort%5B0%5D%5Bfield%5D=CreatedAt&sort%5B0%5D%5Bdirection%5D=desc&fields%5B%5D=Title&fields%5B%5D=CreatedAt", headers: { Authorization: "Bearer " + cfg.POSTHUMAIN_AIRTABLE_TOKEN }, json: true, timeout: 10000 });
    premiumsEcrits = (r.records || []).map((x) => { const g = x.fields || {}; const t = String(g.Title || "").trim().slice(0, 200); return t ? t + (g.CreatedAt ? " (" + String(g.CreatedAt).slice(0, 10) + ")" : "") : ""; }).filter(Boolean);
  }
} catch (e) { premiumsEcrits = []; }
const L = (l, f) => (Array.isArray(l) && l.length) ? l.map((x) => "- " + f(x)).join(NL) : "(liste indisponible)";
const voeux = L(M.voeux, (x) => x.t + (x.d ? " — " + x.d : ""));
const votes = L([].concat((M.gagnants || []).map((x) => ({ t: x.t, v: x.votes, g: 1 })), (M.sujets || []).map((x) => ({ t: x.t, v: x.votes }))), (x) => x.t + " (" + x.v + " vote" + (x.v > 1 ? "s" : "") + (x.g ? ", sujet gagnant" : "") + ")");
const resultats = L(M.resultats, (x) => x.le + " : " + (x.partiel ? "mesure en cours" : x.payants + " payant" + (x.payants > 1 ? "s" : "")) + " — " + x.t);
const actus = L((M.actus || []).slice(0, 80), (x) => x.t);
const matiere = { voeux, votes, resultats, actus };
try {
  const body = inp.body;
  if (inp.premium !== true || !body || !(M.actus || []).length) return [{ json: Object.assign({}, inp, { premiumsEcrits, matiere }) }];
  const n = Number(inp.N_GEN) || 8;
  const der = (inp.recentPrem || []).slice(0, 3);
  const larges = ["", "autre", "entreprise-ia", "outil-ia", "modele-ia", "ia-societe", "ia-emploi", "ia-argent"];
  const codes = Array.from(new Set(der.map((p) => p.th).filter((t) => t && !larges.includes(t))));
  const quand = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Zurich", day: "numeric", month: "long", year: "numeric" });
  const system = [
    "Tu trouves les sujets d'enquête premium de Posthumain, média français indépendant sur l'IA, les technologies, les neurosciences, la génétique et les futurs, financé uniquement par ses abonnés (5 € par mois). Il paraît une seule enquête par semaine ; une journaliste a plusieurs jours pour interroger des chercheurs. Nous sommes le " + quand + ".",
    "CE QUI N'ALLAIT PAS JUSQU'ICI : les sujets étaient inventés à partir de nos anciens succès, sans rien lire. Résultat, toujours les mêmes : ma carrière, mon CV, mon employeur, mes enfants, mes achats, en forme de liste de conseils. Le rédacteur en chef n'en veut plus : ni substance, ni fascination, rien qu'on ne trouve gratuitement ailleurs. Lis les chiffres ci-dessous en entier, y compris les zéros : les premiers articles sur les métiers ont fait payer, leurs variantes presque plus.",
    "CE QUE NOS ABONNÉS PAYANTS DEMANDENT EUX-MÊMES (propositions écrites sur notre page de vote, telles quelles) :" + NL + voeux + NL + NL + "Leurs votes :" + NL + votes + NL + "Lis-les pour le genre de curiosité qu'elles révèlent, pas pour les recopier.",
    "RÉSULTAT DE TOUS NOS PREMIUMS RÉCENTS (abonnés payants gagnés dans les 14 jours) :" + NL + resultats,
    "COMMENT TU TRAVAILLES",
    "1. Tu cherches d'abord sur le web, en anglais et en français, 6 recherches au plus, chacune dans un domaine différent (par exemple : interfaces cerveau-machine, thérapies géniques et longévité, IA qui agissent seules, robots, quantique, espace, armes autonomes, biologie de synthèse, énergie). Tu cherches ce qui s'est réellement passé ces trois derniers mois : premiers résultats sur l'homme, essais autorisés, documents internes, démonstrations, procès, chiffres qui surprennent les spécialistes eux-mêmes.",
    "2. Pour chaque fait fort, tu cherches la question d'enquête derrière : celle que l'actu gratuite n'a pas posée, et dont la réponse change l'idée que le lecteur se fait de son corps, de son cerveau, de sa liberté, de son travail ou du monde dans dix ans.",
    "3. Tu ne gardes un sujet que s'il réussit ces quatre épreuves : un fait daté et vérifiable qui n'existait pas il y a six mois ; un lecteur curieux qui se dit « attends, quoi ? » en lisant le titre ; une vraie enquête à mener (des équipes en désaccord, des chercheurs à appeler, des documents à lire) ; une réponse que ni une IA ni un article gratuit ne donne.",
    "RÉPARTITION des " + n + " sujets, tous vraiment différents : 5 qui fascinent (nature « bascule » : une chose énorme est en train de changer ; ou « revelation » : ce qui se passe réellement derrière) ; 1 guide pratique à suivre étape par étape (nature « plan ») sur un outil ou un usage de l'IA apparu ces derniers mois, ouvert en France, avec un résultat concret à la fin ; 2 au choix, dont au plus un sur le travail, l'argent, la famille ou les achats du lecteur, et seulement si un fait nouveau le justifie. L'IA est au cœur d'au moins 5 sujets.",
    "INTERDITS : épargne, retraite, assurance, patrimoine ; projection vague sans fait précis (« ce que l'IA changera d'ici 2040 ») ; comparatif ou classement de produits ; un sujet déjà traité ci-dessous ; un sujet qui étire une de nos actus gratuites sans rien révéler de plus." + (der.length ? " Nos 3 derniers premiums : " + der.map((p) => "« " + p.t + " »").join(" ; ") + ". Change de domaine" + (codes.length ? " (codes de thème à ne pas utiliser : " + codes.join(", ") + ")" : "") + "." : ""),
    "TITRE : en français, 90 caractères au plus. C'est aussi l'objet du mail : les 40 premiers caractères doivent déjà intriguer. Un fait ou une question concrète, des mots de tous les jours, aucune exagération que l'enquête ne tiendrait pas, jamais la première personne. Nos tics à bannir : « ce qui marche, ce qui est du vent », « ceux qui tiennent et ceux qui plongent », « classés », « la carte complète », « et la parade », « comment ne pas se faire avoir ».",
    "NOS PREMIUMS DÉJÀ ÉCRITS (ne refais ni la même question, ni le même service) :" + NL + (premiumsEcrits.length ? premiumsEcrits.map((t) => "- " + t).join(NL) : "(liste indisponible)"),
    "NOS ACTUS GRATUITES RÉCENTES (le lecteur les a déjà eues ; un sujet proche n'est permis que si l'enquête pose une tout autre question) :" + NL + actus,
    "SUJETS DÉJÀ PROPOSÉS ET REFUSÉS :" + NL + ((inp.skippedTitles || []).slice(0, 80).map((t) => "- " + String(t || "").trim()).join(NL) || "(aucun)"),
    "RÉPONSE : une fois tes recherches finies, uniquement un tableau JSON compact de " + n + " objets, du plus fort au plus faible, sans aucun texte avant ni après, sans guillemets droits à l'intérieur des valeurs :" + NL + "[{\"nature\":\"carte|plan|bascule|revelation\",\"angle\":\"le titre\",\"theme\":\"thème court\",\"theme_code\":\"entreprise-ia | outil-ia | modele-ia | ia-societe | ia-emploi | ia-argent | puces-geopolitique | robotique | transport-autonome | quantique | energie | espace | genetique-sante | biohacking | autre\",\"ia_au_coeur\":true,\"cible\":\"le lecteur grand public que ça touche\",\"portee\":4,\"promesse\":\"ce qu'il saura ou pourra faire après lecture, et qu'il ignore aujourd'hui\",\"rationale\":\"FAIT : le fait récent, sa date, sa source et son adresse web. ENQUÊTE : ce qu'on va chercher et qui on appelle.\"}]" + NL + "portee = combien de lecteurs grand public seraient intrigués, de 1 à 5 ; ne propose rien sous 4."
  ].join(NL + NL);
  const body2 = Object.assign({}, body, { system, max_tokens: 20000, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 6 }], messages: [{ role: "user", content: "Fais tes recherches, puis donne les " + n + " sujets." }] });
  return [{ json: Object.assign({}, inp, { body: body2, consigneNeuve: true, premiumsEcrits, matiere }) }];
} catch (e) {}
return [{ json: Object.assign({}, inp, { premiumsEcrits, matiere }) }];
