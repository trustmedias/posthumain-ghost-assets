// Tests hors ligne de motion.ts : deno test supabase/functions/wl-motion/motion_test.ts
import { annoter, appliquer, famille, carteBalise, cibleRiche, encartMail, estMotion, existants, lire, nbMots, nombres, normaliserPlan, paragraphes, retirer, sansNombre, segmentMail, STYLE_TETE, verrou } from "./motion.ts";

function assertEquals(a: unknown, b: unknown) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error("attendu : " + y + "\n obtenu  : " + x); }
function assert(v: unknown, m = "condition fausse") { if (!v) throw new Error(m); }

const p = (t: string) => ({ type: "paragraph", children: [{ type: "text", text: t }] });
const h2 = (t: string) => ({ type: "extended-heading", tag: "h2", children: [{ type: "text", text: t }] });
const LONG = " Ce paragraphe est assez long pour être retenu comme cible par le contrôle du plan.";
// deno-lint-ignore no-explicit-any
const article = (paywall = true): any => ({ root: { children: [
  p("Sur Upwork, les métiers exposés ont perdu environ 5 % de revenus après la sortie de ChatGPT." + LONG),
  h2("La Bourse s'enfuit"),
  p("Écrire, monter une vidéo, composer, coder : tout cela se dévalue en même temps, partout dans le monde." + LONG),
  { type: "html", version: 1, html: '<div class="cta">Abonnez-vous</div>' },
  p("Court."),
  p("En novembre, la Bourse a effacé 1 000 milliards de dollars et Salesforce a perdu 9,5 % en une séance." + LONG),
  ...(paywall ? [{ type: "paywall", version: 1 }] : []),
  p("Selon le FMI, 6 emplois sur 10 sont exposés dans les économies avancées, et 53 % du trafic vient de programmes." + LONG),
  p("C'est un monde où l'intelligence ne manque plus, mais où elle n'appartient plus à ceux qui l'ont construite." + LONG),
  { type: "horizontalrule", version: 1 },
  p("Sources principales"),
  { type: "html", version: 1, html: '<ol><li id="source-1">upwork.com</li></ol>' },
] } });
const POST = { uuid: "07dca08b-aafa-42d8-b8a0-c478fe24f5a8", visibilite: "paid" };

Deno.test("nombres : espaces de milliers et virgules", () => {
  assertEquals(nombres("1 000 milliards, 9,5 % et 53 %"), ["1000", "9.5", "53"]);
  assertEquals(nombres("en 2 026 points puis 12 345 678"), ["2026", "12345678"]);
});

Deno.test("paragraphes : texte courant seulement, zones gratuit et payant, arrêt aux sources", () => {
  const { paras, fil, paywall } = paragraphes(article());
  assertEquals(paras.map((x) => [x.i, x.zone]), [[0, "gratuit"], [2, "gratuit"], [5, "gratuit"], [7, "payant"], [8, "payant"]]);
  assert(paywall && fil.includes("=== PAYWALL") && fil.includes("## La Bourse") && fil.includes("[4] C'est un monde"));
  assert(!fil.includes("Sources principales") && !fil.includes("upwork.com"));
});

Deno.test("plan : un chiffre absent du paragraphe est refusé, un chiffre présent est gardé", () => {
  const { paras } = paragraphes(article());
  const r = normaliserPlan([
    { p: 0, fx: "card", kind: "stat", value: "-5", unit: "%", tone: "alert", title: "Freelances « exposés »", label: 'de revenus après "ChatGPT"' },
    { p: 2, fx: "card", kind: "stat", value: "-27", unit: "%", label: "inventé" },
    { p: 2, fx: "card", kind: "stat", value: "-1000", unit: "Md$", label: "effacés en novembre" },
    { p: 2, fx: "card", kind: "stat", value: "9,5", unit: "%", label: "doublon de paragraphe" },
    { p: 3, fx: "card", kind: "dots", on: 6, of: 10, label: "emplois exposés" },
    { p: 9, fx: "focus" }, { p: 1, fx: "laser" },
  ], paras);
  assertEquals(r.effets.map((e) => e.balise), [
    '[motion card kind=stat value="-5" unit="%" tone=alert title="Freelances exposés" label="de revenus après ChatGPT"]',
    '[motion card kind=stat value="-1000" unit="Md$" label="effacés en novembre"]',
    '[motion card kind=dots on=6 of=10 label="emplois exposés"]',
  ]);
  assertEquals(r.refus.length, 4);
});

Deno.test("plan : mots barrés recopiés à l'identique, plafonds, fond seulement avec une image", () => {
  const { paras } = paragraphes(article());
  const r = normaliserPlan([
    { p: 1, fx: "strike", words: ["Écrire", "coder", "plaider", "composer"] },
    { p: 4, fx: "focus" }, { p: 3, fx: "focus" },
    { p: 3, fx: "backdrop" },
  ], paras, {});
  assertEquals(r.effets.map((e) => e.balise), ['[motion strike words="Écrire|coder|composer"]', "[motion focus]"]);
  const avecImage = normaliserPlan([{ p: 3, fx: "backdrop" }, { p: 1, fx: "backdrop" }], paras, { image: "https://storage.ghost.io/c/a/couverture.jpg" });
  assertEquals(avecImage.effets.map((e) => e.balise), ['[motion backdrop img="https://storage.ghost.io/c/a/couverture.jpg" veil=0.7 span=2]']);
  assertEquals(normaliserPlan([{ p: 3, fx: "card", kind: "bar", a: "53", b: "47", la: "programmes", lb: "humains" }], paras).effets.length, 1);
  assertEquals(normaliserPlan([{ p: 3, fx: "card", kind: "bar", a: "53", b: "40", la: "programmes", lb: "humains" }], paras).effets.length, 0);
});

Deno.test("appliquer : encart mail, configuration et chargeur en tête (avant le paywall), balises devant leur paragraphe", () => {
  const lex = article(), { paras } = paragraphes(lex);
  const { effets } = normaliserPlan([{ p: 0, fx: "card", kind: "stat", value: "-5", unit: "%", label: "de revenus" }, { p: 4, fx: "focus" }], paras);
  const r = appliquer(lex, effets, POST);
  assertEquals(r, { poses: 2, gratuits: 1, perdus: 0, config: "[motion-config titles=1 progress=1]" });
  const e = lex.root.children;
  assert(e[0].html.includes("data-ph-motion-mail") && e[0].visibility.web.nonMember === false && e[0].visibility.email.memberSegment === "status:free,status:-free", "encart mail en tête, e-mail seulement, tous les inscrits");
  assert(e[1].html.includes("motion-config titles=1 progress=1") && e[1].visibility.email.memberSegment === "", "configuration web seulement");
  assert(e[2].html.includes("/motion/motion.js") && e[2].html.includes(" defer"), "chargeur");
  assert(e[3].html.includes("data-motion='[motion card") && e[4].children[0].text.startsWith("Sur Upwork"), "carte devant son paragraphe");
  const pw = e.findIndex((n: { type: string }) => n.type === "paywall");
  assert(pw > 2 && e.findIndex((n: { html?: string }) => String(n.html || "").includes("[motion focus]")) > pw, "le focus est dans la partie payante");
  assert(e[e.length - 1].html.includes("source-1") && e[e.length - 2].children[0].text === "Sources principales", "les sources ne bougent pas");
});

Deno.test("appliquer deux fois ne double rien ; retirer rend l'article d'origine", () => {
  const origine = JSON.stringify(article()), lex = lire(origine);
  const { effets } = normaliserPlan([{ p: 1, fx: "strike", words: ["Écrire", "coder"] }, { p: 2, fx: "evaporate" }], paragraphes(lex).paras);
  appliquer(lex, effets, POST); const une = JSON.stringify(lex);
  appliquer(lex, effets, POST);
  assertEquals(JSON.stringify(lex), une);
  assertEquals(retirer(lex), 5);
  assertEquals(JSON.stringify(lex), origine);
});

Deno.test("appliquer : un paragraphe modifié entre-temps ne reçoit pas la balise d'un autre", () => {
  const lex = article(), { effets } = normaliserPlan([{ p: 0, fx: "evaporate" }, { p: 4, fx: "focus" }], paragraphes(lex).paras);
  lex.root.children[0].children[0].text = "Paragraphe réécrit par la journaliste pendant que l'IA travaillait.";
  assertEquals(appliquer(lex, effets, { ...POST, visibilite: "public" }), { poses: 1, gratuits: 0, perdus: 1, config: "[motion-config titles=1 progress=1]" });
  assert(lex.root.children[0].visibility.email.memberSegment === "status:free,status:-free", "article public : tous les inscrits");
});

Deno.test("cartes : reconnues, apostrophes protégées, encart sans police entre guillemets", () => {
  const c = carteBalise(`[motion card kind=stat value="8" label="clics avec l'IA"]`);
  assert(estMotion(c) && c.html.includes("l&#39;IA") && !/data-motion='[^']*'[^ ]/.test(c.html.replace(/ style=.*/, "")), "attribut bien fermé");
  const m = encartMail(POST.uuid);
  assert(m.includes('href="https://posthumain.com/p/' + POST.uuid + '/"') && m.includes("ARTICLE IMMERSIF") && m.includes("ouvrez-le dans votre navigateur&nbsp;→"));
  assert(!/font-family:[^;"]*['"]/.test(m.replace(/style="/g, "")), "pas de nom de police entre guillemets");
  assert(!/<(p|span)\b/.test(m), "ni p ni span : le gabarit de Ghost les force à 16 px sur téléphone");
  assert(/<td[^>]*>`?\s*<div style="[^"]*font-size:13px/.test(m) && /<a [^>]*><strong style="[^"]*font-size:13px/.test(m), "texte dans un div et lien dans un strong, à 13 px (td et a sont forcés à 16 px sur téléphone)");
  assertEquals([segmentMail("paid"), segmentMail("tiers"), segmentMail("public"), segmentMail("members")], ["status:free,status:-free", "status:free,status:-free", "status:free,status:-free", "status:free,status:-free"]);
  let erreur = ""; try { encartMail("x"); } catch (e) { erreur = String(e); } assert(erreur.includes("invalide"));
});

Deno.test("carte verrouillée : jamais la valeur, jamais un nombre, sous l'avant-dernier paragraphe gratuit", () => {
  const lex = article(), { paras } = paragraphes(lex);
  const plan = [
    { p: 2, fx: "card", kind: "stat", value: "-9,5", unit: "%", label: "en une séance" },
    { p: 3, fx: "card", kind: "stat", value: "53", unit: "%", title: "Trafic du web", label: "Part du trafic qui vient de programmes" },
  ];
  const { effets } = normaliserPlan(plan, paras);
  const v = verrou(effets, paras, 3)!;
  assertEquals([v.p, v.zone, v.fx, v.balise], [1, "gratuit", "lock", '[motion lock unit="%" title="Trafic du web" label="Part du trafic qui vient de programmes"]']);
  assert(!/\d/.test(v.balise), "aucun chiffre dans la balise");
  // l'avant-dernier paragraphe gratuit est pris : la carte se pose sous le dernier ; les deux sont pris : elle partage l'avant-dernier
  const e2 = normaliserPlan([{ p: 1, fx: "evaporate" }, plan[1]], paras).effets;
  assertEquals(verrou(e2, paras)!.p, 2);
  const e3 = normaliserPlan([{ p: 1, fx: "evaporate" }, plan[0], plan[1]], paras).effets, v3 = verrou(e3, paras)!;
  assertEquals(v3.p, 1);
  assertEquals(appliquer(lex, [...e3, v3], POST), { poses: 4, gratuits: 3, perdus: 0, config: "[motion-config titles=1 progress=1]" });
  const k = lex.root.children.findIndex((n: { html?: string }) => String(n.html || "").includes("[motion lock"));
  assert(k > 2 && k < lex.root.children.findIndex((n: { type: string }) => n.type === "paywall"), "la carte verrouillée est avant le paywall");
});

Deno.test("carte verrouillée : écartée si le titre ou la légende porte un nombre, ou sans paywall", () => {
  const { paras } = paragraphes(article());
  const avecChiffre = normaliserPlan([{ p: 3, fx: "card", kind: "stat", value: "53", unit: "%", label: "contre 47 % pour les humains" }], paras).effets;
  assertEquals(verrou(avecChiffre, paras, 3), null);
  const enLettres = normaliserPlan([{ p: 3, fx: "card", kind: "stat", value: "53", unit: "%", label: "Plus de la moitié du trafic" }], paras).effets;
  assertEquals(verrou(enLettres, paras, 3), null);
  assertEquals([sansNombre("Part des salariés stressés"), sansNombre("deux fois plus"), sansNombre("un quartier"), sansNombre("le double"), sansNombre("Centre de données")], [true, false, true, false, true]);
  const libre = paragraphes(article(false)).paras;
  assertEquals(verrou(normaliserPlan([{ p: 3, fx: "card", kind: "stat", value: "53", unit: "%", label: "Part du trafic" }], libre).effets, libre, 3), null);
  const gratuite = normaliserPlan([{ p: 0, fx: "card", kind: "stat", value: "5", unit: "%", label: "de revenus perdus" }], paras).effets;
  assertEquals(verrou(gratuite, paras, 0), null);
});

Deno.test("augmenter : les effets déjà posés sont relus dans l'article, gardés à leur place, et comptés", () => {
  const lex = article(), { paras, fil } = paragraphes(lex);
  const premier = normaliserPlan([{ p: 0, fx: "card", kind: "stat", value: "-5", unit: "%", title: "Freelances", label: "de revenus l'année suivante" }, { p: 4, fx: "focus" }], paras).effets;
  appliquer(lex, premier, POST);
  // relecture : la configuration, le chargeur et l'encart du mail ne sont pas des effets
  const propreLex = lire(JSON.stringify(lex)); retirer(propreLex);
  const paras2 = paragraphes(propreLex).paras, deja = existants(lex, paras2);
  assertEquals(deja.map((e) => [e.p, e.fx, e.zone]), [[0, "card", "gratuit"], [4, "focus", "payant"]]);
  assertEquals(deja[0].carte, { unit: "%", title: "Freelances", label: "de revenus l'année suivante" });
  assert(annoter(fil, deja).includes("[0] (déjà animé : card) Sur Upwork") && annoter(fil, deja).includes("[4] (déjà animé : focus)"));
  // l'IA propose : une seconde figure sur un paragraphe qui en porte une et un second focus sont refusés, le reste s'ajoute (fade
  // autorisé en riche seulement)
  const ajout = normaliserPlan([{ p: 0, fx: "card", kind: "stat", value: "5", unit: "%", label: "doublon" }, { p: 3, fx: "focus" }, { p: 1, fx: "strike", words: ["Écrire", "coder"] }, { p: 2, fx: "fade" }], paras2, { riche: true, deja });
  assertEquals(ajout.effets.map((e) => [e.p, e.fx]), [[1, "strike"], [2, "fade"]]);
  assertEquals(normaliserPlan([{ p: 2, fx: "fade" }], paras2).effets.length, 0);
  // écriture : tout est reposé une seule fois, anciens et nouveaux
  const r = appliquer(lex, [...deja, ...ajout.effets], POST);
  assertEquals([r.poses, r.perdus], [4, 0]);
  assertEquals(lex.root.children.filter((n: { html?: string }) => /data-motion='\[motion (card|focus|strike|fade)/.test(String(n.html || ""))).length, 4);
});

Deno.test("niveau riche : la cible suit la longueur (référence : 48 effets pour 4 500 mots)", () => {
  const para = (n: number) => ({ i: 0, texte: Array(n).fill("mot").join(" "), zone: "gratuit" as const, type: "p" as const, morceaux: [], gras: [], portee: "", large: "" });
  assertEquals(nbMots([para(50), para(45)]), 95);
  assertEquals(cibleRiche(Array(90).fill(para(50))), 47);   // 4 500 mots
  assertEquals(cibleRiche(Array(10).fill(para(50))), 14);   // article court : plancher
  assertEquals(cibleRiche(Array(200).fill(para(60))), 60);  // plafond
});

// ---------- Bibliothèque de scènes (12/12/2026) ----------
const gras = (avant: string, fort: string, apres: string) => ({ type: "paragraph", children: [{ type: "text", text: avant, format: 0 }, { type: "text", text: fort, format: 1 }, { type: "text", text: apres, format: 0 }] });
const cit = (t: string) => ({ type: "extended-quote", children: [{ type: "text", text: t }] });
// deno-lint-ignore no-explicit-any
const recit = (): any => ({ root: { children: [
  p("En 2016, la page démarre avec 1 abonné, moi, puis les lecteurs arrivent par milliers et le compteur ne s'arrête plus de tourner." + LONG),
  { type: "html", version: 1, html: "<table><tr><th>Année</th><th>Abonnés</th></tr><tr><td>2016</td><td>50&nbsp;000</td></tr><tr><td>2017</td><td>300 000</td></tr><tr><td>2020</td><td>1 100 000</td></tr></table>" },
  gras("Le blog, c'était moi. Le développement du site, c'était moi. La modération, la planification, la correction des articles… ", "J'étais tout seul", " aux manettes, avec des journées de 15 à 18 heures." + LONG),
  cit("À l'extérieur, on voyait le succès. À l'intérieur, je me transformais en zombie accro à la caféine."),
  h2("Résister ou lâcher ?"),
  p("Certains amis me conseillaient de vendre. Pendant des mois, j'ai hésité, puis le trafic s'effondrait d'un coup à chaque mise à jour." + LONG),
  p("En mars 2020, je tombe malade ; en 2023, l'IA générative déferle ; en avril 2025, je cède le média après neuf ans." + LONG),
  { type: "paywall", version: 1 },
  p("La suite est réservée : le site a été vendu 42 000 euros, une somme que personne n'avait devinée à l'époque." + LONG),
  p("Ensemble, on n'a pas fini de secouer la fourmilière, même si je bosserai encore en caleçon." + LONG),
] } });

Deno.test("paragraphes : citations visables, tableau montré à l'IA, passage et zone sans fuite du payant", () => {
  const { paras, fil } = paragraphes(recit());
  assertEquals(paras.map((x) => x.type).join(""), "ppqpppp");
  assert(fil.includes("[2] (citation) À l'extérieur") && fil.includes("(tableau ou encart, non modifiable) Année | Abonnés ; 2016 | 50 000 ; 2017 | 300 000"));
  assert(paras[0].portee.includes("1 100 000") && !paras[3].portee.includes("1 100 000"), "le passage s'arrête à l'intertitre");
  assert(paras[3].portee.startsWith("Résister ou lâcher"));
  assert(!paras[4].large.includes("42 000") && paras[5].large.includes("42 000") && paras[5].large.includes("1 100 000"), "la zone gratuite ne voit pas le payant");
  assertEquals(paras[1].gras, ["J'étais tout seul"]);
});

Deno.test("compteur et barres : valeurs du passage seulement, repères abandonnés s'ils ne collent pas", () => {
  const { paras } = paragraphes(recit());
  const r = normaliserPlan([
    { p: 0, fx: "compteur", values: ["1", "50 000", "300000", "1 100 000"], labels: ["2016", "2016", "2017", "2020"], title: "Abonnés" },
    { p: 1, fx: "compteur", values: ["1", "2 000 000"], title: "inventé" },
    { p: 1, fx: "barres", labels: ["2016", "2017", "2020"], values: ["50000", "300000", "1100000"], title: "Abonnés", tone: "alert" },
    { p: 3, fx: "barres", labels: ["a", "b"], values: ["50000", "300000"] },
  ], paras, { riche: true });
  assertEquals(r.effets.map((e) => e.balise), [
    '[motion compteur values="1|50000|300000|1100000" labels="2016|2016|2017|2020" title="Abonnés"]',
    '[motion barres labels="2016|2017|2020" values="50000|300000|1100000" tone=alert title="Abonnés"]',
  ]);
  assertEquals(r.refus.length, 2);
  // repères en nombre différent des paliers, ou portant un nombre absent : la figure reste, sans repères
  const s = normaliserPlan([{ p: 0, fx: "compteur", values: ["1", "1100000"], labels: ["2016", "2031"] }], paras);
  assertEquals(s.effets[0].balise, '[motion compteur values="1|1100000"]');
  // un chiffre de la partie payante ne peut pas nourrir une figure de la partie gratuite
  assertEquals(normaliserPlan([{ p: 4, fx: "compteur", values: ["2020", "42000"] }], paras).effets.length, 0);
  assertEquals(normaliserPlan([{ p: 5, fx: "compteur", values: ["0", "42000"] }, { p: 6, fx: "compteur", values: ["2016", "42000"] }], paras).refus.length, 2);
});

Deno.test("grille, puces, balance, frise : tout vient du texte", () => {
  const { paras } = paragraphes(recit());
  const r = normaliserPlan([
    { p: 1, fx: "grille", on: 18, of: 24, title: "Une journée", label: "jusqu'à {n} h de travail sur 24", tone: "alert" },
    { p: 3, fx: "balance", a: "Résister", b: "lâcher", win: "b", title: "Le dilemme" },
    { p: 4, fx: "frise", dates: ["2016", "mars 2020", "2023", "avril 2025"], events: ["Création", "Maladie", "Raz-de-marée IA", "Cession après neuf ans"], title: "Neuf ans" },
  ], paras);
  assertEquals(r.effets.map((e) => e.balise), [
    '[motion grille on=18 of=24 tone=alert title="Une journée" label="jusqu\'à {n} h de travail sur 24"]',
    '[motion balance a="Résister" b="lâcher" title="Le dilemme"]',
    '[motion frise dates="2016|mars 2020|2023|avril 2025" events="Création|Maladie|Raz-de-marée IA|Cession après neuf ans" title="Neuf ans"]',
  ]);
  const puces = normaliserPlan([{ p: 1, fx: "puces", items: ["Le blog", "Le développement du site", "La modération", "la planification", "le marketing"], mark: "· moi", label: "{n} postes, 1 personne", title: "Qui s'en occupe ?" }], paras);
  assertEquals(puces.effets[0].balise, '[motion puces items="Le blog|Le développement du site|La modération|la planification" mark="· moi" title="Qui s\'en occupe ?"]');
  const refus = normaliserPlan([
    { p: 1, fx: "grille", on: 19, of: 24, label: "{n} h" },                                   // 19 n'est pas dans le passage
    { p: 1, fx: "grille", on: 18, of: 30, label: "{n} h" },                                   // 30 ni naturel ni dans le passage
    { p: 3, fx: "balance", a: "Résister", b: "Démissionner" },                                // option absente du passage
    { p: 4, fx: "frise", dates: ["2016", "2019", "2023"], events: ["a", "b", "c"] },          // 2019 absent de la partie gratuite
    { p: 4, fx: "frise", dates: ["2016", "2023", "avril 2025"], events: ["Création", "IA", "Vendu 42 000 euros"] }, // chiffre payant
    { p: 1, fx: "puces", items: ["Le blog", "le marketing", "la vente"] },                    // moins de 3 éléments du paragraphe
  ], paras);
  assertEquals([refus.effets.length, refus.refus.length], [0, 6]);
});

Deno.test("effets dans les mots : formule d'un seul morceau ou gras, citations, dernier paragraphe, fonds espacés", () => {
  const { paras } = paragraphes(recit());
  const r = normaliserPlan([
    { p: 1, fx: "surligne", words: ["aux manettes, avec des journées"] },
    { p: 1, fx: "effondre", words: ["tout seul aux manettes"] },                 // à cheval sur le gras, mais le paragraphe a du gras : refusé (famille déjà prise)
    { p: 2, fx: "filets" }, { p: 3, fx: "filets" },
    { p: 3, fx: "effondre", words: ["le trafic s'effondrait d'un coup"] },
    { p: 4, fx: "cadre" }, { p: 6, fx: "cadre", words: ["en caleçon", "absent"] },
    { p: 0, fx: "etoiles" }, { p: 1, fx: "brume" }, { p: 3, fx: "courbe", dir: "down" }, { p: 6, fx: "filigrane", text: "fourmilière" }, { p: 5, fx: "filigrane", text: "licorne" },
  ], paras, { riche: true });
  assertEquals(r.effets.map((e) => e.balise), [
    "[motion etoiles span=2]",
    '[motion surligne words="aux manettes, avec des journées"]',
    "[motion filets]",
    '[motion effondre words="le trafic s\'effondrait d\'un coup"]', "[motion courbe span=2]",
    '[motion cadre words="en caleçon"]', '[motion filigrane text="FOURMILIÈRE"]',
  ]);
  assertEquals(r.refus.length, 5);
  // sans formule valable : le gras du paragraphe s'il y en a, sinon rien
  assertEquals(normaliserPlan([{ p: 1, fx: "surligne", words: ["phrase inventée"] }, { p: 0, fx: "surligne" }], paras).effets.map((e) => e.balise), ["[motion surligne]"]);
  assertEquals(famille("grille") + famille("brume") + famille("onde") + famille("lock"), "figurefondtexteverrou");
});

Deno.test("deux effets de familles différentes sur un paragraphe : posés dans l'ordre, relus tels quels", () => {
  const lex = recit(), { paras } = paragraphes(lex);
  const { effets, refus } = normaliserPlan([
    { p: 1, fx: "surligne" }, { p: 1, fx: "grille", on: 18, of: 24, label: "{n} h sur 24" }, { p: 1, fx: "net" },
    { p: 2, fx: "words" }, { p: 5, fx: "card", kind: "stat", value: "42 000", unit: "€", label: "prix de vente" },
  ], paras);
  assertEquals([effets.length, refus.length], [4, 1]);
  const r = appliquer(lex, effets, POST);
  assertEquals(r, { poses: 4, gratuits: 3, perdus: 0, config: "[motion-config titles=1 progress=1]" });
  const k = lex.root.children, i = k.findIndex((n: { html?: string }) => /motion surligne/.test(String(n.html || "")));
  assert(/motion grille/.test(k[i + 1].html) && k[i + 2].type === "paragraph", "les deux balises précèdent leur paragraphe, dans l'ordre du plan");
  assert(/motion words/.test(k[i + 3].html) && k[i + 4].type === "extended-quote", "la citation reçoit sa balise");
  const relu = existants(lex, paragraphes(lex).paras);
  assertEquals(relu.map((e) => [e.p, e.fx]), [[1, "surligne"], [1, "grille"], [2, "words"], [5, "card"]]);
  assert(annoter("[1] texte", relu).includes("(déjà animé : surligne + grille)"));
  // « Augmenter » : ce qui est déjà posé compte dans les familles et dans les plafonds
  const plus = normaliserPlan([{ p: 1, fx: "puces", items: ["Le blog", "La modération", "la planification"] }, { p: 0, fx: "compteur", values: ["1", "1100000"] }], paragraphes(lex).paras, { riche: true, deja: relu });
  assertEquals(plus.effets.map((e) => e.fx), ["compteur"]);
});

Deno.test("la configuration porte la règle qui rend au premier paragraphe sa marge (pas d'espace en plus sous l'en-tête)", () => {
  const lex = { root: { children: [{ type: "paragraph", children: [{ type: "text", text: "Premier paragraphe assez long pour être une cible, avec quelques mots de plus pour la règle." }] }, { type: "paragraph", children: [{ type: "text", text: "Deuxième paragraphe assez long pour être une cible, avec quelques mots de plus pour la règle." }] }] } };
  const { paras } = paragraphes(lex);
  appliquer(lex, [{ p: 1, texte: paras[1].texte, zone: "gratuit", fx: "surligne", balise: "[motion surligne]" }], { uuid: "11111111-2222-3333-4444-555555555555", visibilite: "public" });
  const k = (lex.root.children as { type: string; html?: string }[]);
  const config = k.find((n) => /motion-config /.test(String(n.html || "")))!;
  if (!String(config.html).startsWith(STYLE_TETE + '<div class="ph-motion" data-motion=')) throw new Error("règle absente de la configuration");
  if (k.filter((n) => String(n.html || "").includes("<style>")).length !== 1) throw new Error("la règle doit être posée une seule fois");
  if (!estMotion(config)) throw new Error("la configuration doit rester reconnue (retrait exact)");
});
