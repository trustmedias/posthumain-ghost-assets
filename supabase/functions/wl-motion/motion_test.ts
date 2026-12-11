// Tests hors ligne de motion.ts : deno test supabase/functions/wl-motion/motion_test.ts
import { annoter, appliquer, carteBalise, cibleRiche, encartMail, estMotion, existants, lire, nbMots, nombres, normaliserPlan, paragraphes, retirer, sansNombre, segmentMail, verrou } from "./motion.ts";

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
  assertEquals(r, { poses: 2, gratuits: 1, perdus: 0 });
  const e = lex.root.children;
  assert(e[0].html.includes("data-ph-motion-mail") && e[0].visibility.web.nonMember === false && e[0].visibility.email.memberSegment === "status:-free", "encart mail en tête, e-mail seulement, abonnés payants");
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
  assertEquals(appliquer(lex, effets, { ...POST, visibilite: "public" }), { poses: 1, gratuits: 0, perdus: 1 });
  assert(lex.root.children[0].visibility.email.memberSegment === "status:free,status:-free", "article public : tous les inscrits");
});

Deno.test("cartes : reconnues, apostrophes protégées, encart sans police entre guillemets", () => {
  const c = carteBalise(`[motion card kind=stat value="8" label="clics avec l'IA"]`);
  assert(estMotion(c) && c.html.includes("l&#39;IA") && !/data-motion='[^']*'[^ ]/.test(c.html.replace(/ style=.*/, "")), "attribut bien fermé");
  const m = encartMail(POST.uuid);
  assert(m.includes('href="https://posthumain.com/p/' + POST.uuid + '/"') && m.includes("ouvrir cet article dans le navigateur&nbsp;→"));
  assert(!/font-family:[^;"]*['"]/.test(m.replace(/style="/g, "")), "pas de nom de police entre guillemets");
  assert(!/<(div|p|span)\b/.test(m), "table seulement");
  assertEquals([segmentMail("paid"), segmentMail("tiers"), segmentMail("public"), segmentMail("members")], ["status:-free", "status:-free", "status:free,status:-free", "status:free,status:-free"]);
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
  assertEquals(appliquer(lex, [...e3, v3], POST), { poses: 4, gratuits: 3, perdus: 0 });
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
  // l'IA propose : un paragraphe déjà pris et un second focus sont refusés, le reste s'ajoute (fade autorisé en riche seulement)
  const ajout = normaliserPlan([{ p: 0, fx: "evaporate" }, { p: 3, fx: "focus" }, { p: 1, fx: "strike", words: ["Écrire", "coder"] }, { p: 2, fx: "fade" }], paras2, { riche: true, deja });
  assertEquals(ajout.effets.map((e) => [e.p, e.fx]), [[1, "strike"], [2, "fade"]]);
  assertEquals(normaliserPlan([{ p: 2, fx: "fade" }], paras2).effets.length, 0);
  // écriture : tout est reposé une seule fois, anciens et nouveaux
  const r = appliquer(lex, [...deja, ...ajout.effets], POST);
  assertEquals([r.poses, r.perdus], [4, 0]);
  assertEquals(lex.root.children.filter((n: { html?: string }) => /data-motion='\[motion (card|focus|strike|fade)/.test(String(n.html || ""))).length, 4);
});

Deno.test("niveau riche : la cible suit la longueur (référence : 48 effets pour 4 500 mots)", () => {
  const para = (n: number) => ({ i: 0, texte: Array(n).fill("mot").join(" "), zone: "gratuit" as const });
  assertEquals(nbMots([para(50), para(45)]), 95);
  assertEquals(cibleRiche(Array(90).fill(para(50))), 47);   // 4 500 mots
  assertEquals(cibleRiche(Array(10).fill(para(50))), 14);   // article court : plancher
  assertEquals(cibleRiche(Array(200).fill(para(60))), 60);  // plafond
});
