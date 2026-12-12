// Tests hors ligne des scènes sur mesure : deno test supabase/functions/wl-motion/scenes_test.ts
import { appliquer, existants, lire, normaliserPlan, paragraphes } from "./motion.ts";
import { conformeLexical, conformeRendu, dossierDe, ecrireDessin, effetsDe, EXEMPLES, fichierScenes, lireDessin, normaliserScenes as normaliser, refusBalise, refusCss, scenesConfig, systemeScenes, valeurSure } from "./scenes.ts";

function assertEquals(a: unknown, b: unknown, m = "") { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m ? m + "\n" : "") + "attendu : " + y + "\n obtenu  : " + x); }
function assert(v: unknown, m = "condition fausse") { if (!v) throw new Error(m); }

const LONG = " Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.";
const p = (t: string) => ({ type: "paragraph", children: [{ type: "text", text: t }] });
// deno-lint-ignore no-explicit-any
const article = (): any => ({ root: { children: [
  p("Pendant des années, l'ascenseur social a fonctionné : diplôme, premier poste, promotion, 3 étages gravis l'un après l'autre." + LONG),
  p("Puis la machine a calé, et tout le monde est resté bloqué entre deux étages sans comprendre pourquoi." + LONG),
  { type: "extended-quote", children: [{ type: "text", text: "On nous avait promis un ascenseur, on a eu un escalier sans rampe." }] },
  { type: "heading", tag: "h2", children: [{ type: "text", text: "Le croisement" }] },
  p("En une nuit, une IA publie 50 articles quand un salarié en écrit un seul, et les deux courbes finissent par se croiser." + LONG),
  p("Au bout du tunnel, il reste une lueur, mais elle recule à mesure que l'on avance vers elle." + LONG),
  p("Ce qui s'ouvre ensuite ne ressemble à rien de connu, et personne ne sait encore le nommer." + LONG),
  { type: "paywall", version: 1 },
  p("La suite est réservée : le coût réel de la bascule atteint 42 000 euros par poste supprimé." + LONG),
  p("Conclusion : il faudra reconstruire l'ascenseur, pièce par pièce, et cette fois avec ceux qui le prennent." + LONG),
] } });
const POST = { uuid: "07dca08b-aafa-42d8-b8a0-c478fe24f5a8", visibilite: "paid" };
// l'article d'essai est court : les tests posent des figures dès le premier paragraphe (règle « trop haut » testée à part)
const normaliserScenes: typeof normaliser = (b, pa, o = {}) => normaliser(b, pa, { haut: 0, ...o });
const sc = (i: number, plus: Record<string, unknown> = {}) => ({ kind: EXEMPLES[i].kind, title: EXEMPLES[i].title, idee: EXEMPLES[i].idee, html: EXEMPLES[i].html, css: EXEMPLES[i].css, ...plus });

Deno.test("les trois scènes de référence passent le contrôle et sont réécrites à l'identique", () => {
  const { paras } = paragraphes(article());
  const r = normaliserScenes([sc(0, { p: 0 }), sc(1, { p: 3 }), sc(2, { p: 4 })], paras);
  assertEquals(r.refus, []);
  assertEquals(r.scenes.map((s) => [s.id, s.p, s.kind, s.h, s.balise]), [
    ["sm1", 0, "figure", 190, "[motion scene id=sm1 kind=figure]"], ["sm2", 3, "figure", 180, "[motion scene id=sm2 kind=figure]"], ["sm3", 4, "fond", 100, "[motion scene id=sm3 kind=fond span=2]"]]);
  assertEquals(r.scenes[0].html, EXEMPLES[0].html);
  assert(r.scenes[2].html.startsWith('<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">'), "le fond reçoit son cadrage");
  assert(systemeScenes().includes(EXEMPLES[0].css) && systemeScenes().length < 14000);
});

Deno.test("test de sécurité : tout ce qui pourrait s'exécuter ou charger une adresse est refusé", () => {
  const { paras } = paragraphes(article());
  const base = '<svg viewBox="0 0 320 180"><rect class="a" x="1" y="1" width="10" height="10" data-on="0.5"/>', fin = "</svg>", css = ".a{opacity:.3}.a.on{opacity:1}";
  const essai = (html: string, c = css) => normaliserScenes([{ p: 0, kind: "figure", idee: "x", html, css: c }], paras);
  assertEquals(essai(base + fin).scenes.length, 1);
  const refuses: [string, string?][] = [
    [base + "<script>alert(1)</script>" + fin], [base + '<image href="https://x.test/a.png"/>' + fin], [base + '<use href="#a"/>' + fin],
    [base + '<a href="https://x.test"><rect/></a>' + fin], [base + "<foreignObject><div>x</div></foreignObject>" + fin], [base + '<animate attributeName="x" to="9"/>' + fin],
    [base + "<style>.a{fill:red}</style>" + fin], [base + '<rect onload="alert(1)"/>' + fin], [base + '<rect onclick="x()"/>' + fin],
    [base + '<rect fill="url(https://x.test/a.svg#g)"/>' + fin], [base + '<rect style="background:url(//x.test/a)"/>' + fin], [base + '<rect style="width:expression(alert(1))"/>' + fin],
    [base + "<!-- commentaire -->" + fin], [base + "<rect x=1/>" + fin], [base + "<rect></g>" + fin], ["<div>" + base + fin + "</div>"], [base + fin + base + fin],
    [base + '<rect xlink:href="#a"/>' + fin], [base + '<text>&#x3C;script&#x3E;</text>' + fin.replace("</svg>", "<rect</svg>")],
    [base + fin, ".a{background:url(https://x.test/a.png)}"], [base + fin, "@import 'https://x.test/a.css';.a{opacity:1}"], [base + fin, ".a{opacity:1}@font-face{font-family:x}"],
    [base + fin, ".a{content:'\\75rl(x)'}"], [base + fin, ":host{position:fixed;inset:0}"], [base + fin, ".a{opacity:1!important}"], [base + fin, ".a{animation:x 1s infinite}"],
    [base + fin, ".a{position:fixed}"], [base + fin, ".a{opacity:1}/* x */"], [base + fin, ".a{width:attr(data-x)}"], [base + fin, ".a{opacity:1}}"], [base + fin, ".a{color:red}</style><script>"],
  ];
  for (const [h, c] of refuses) { const r = essai(h, c); assertEquals([r.scenes.length, r.refus.length], [0, 1], "aurait dû être refusé : " + h.slice(40, 110) + " | " + (c || "")); }
  // url(#identifiant) vers un élément du dessin reste permis ; l'entité inconnue et le texte sont réécrits échappés
  const ok = essai(base + '<defs><linearGradient id="g"><stop offset="0" stop-color="currentColor"/></linearGradient></defs><rect fill="url(#g)"/><text x="5" y="9">a &amp; b &lt;c&gt;</text>' + fin);
  assertEquals(ok.refus, []);
  assert(ok.scenes[0].html.includes('fill="url(#g)"') && ok.scenes[0].html.includes("a &amp; b &lt;c&gt;"));
  assert(valeurSure("translate(3px,4px) rotate(-12deg)") && !valeurSure("url(data:image/svg+xml,x)") && !valeurSure("image-set(x)"));
  assertEquals(refusCss(".a{animation:k 1s linear both paused;animation-delay:calc(var(--k) * -1s)}@keyframes k{from{opacity:0}to{opacity:1}}@media (max-width:700px){.a{opacity:.5}}"), "");
});

Deno.test("le lecteur réécrit le dessin lui-même : rien de ce qu'il n'a pas compris ne passe", () => {
  const lu = lireDessin(`<svg viewBox='0 0 320 120'  ><g class="x"><path d="M0 0L5 5"   /></g>\n  <text x="1" y="2">dix &quot;mille&quot;</text></svg>`);
  if (!("racine" in lu)) throw new Error("dessin illisible");
  assertEquals(ecrireDessin(lu.racine), '<svg viewBox="0 0 320 120"><g class="x"><path d="M0 0L5 5"/></g><text x="1" y="2">dix "mille"</text></svg>');
  assert("erreur" in lireDessin("<svg><![CDATA[x]]></svg>") && "erreur" in lireDessin("<!DOCTYPE svg><svg/>") && "erreur" in lireDessin("<svg><rect></svg>"));
});

Deno.test("fidélité et placement : nombres du passage seulement, cadre imposé, une scène qui s'anime", () => {
  const { paras } = paragraphes(article());
  const fig = (corps: string, plus: Record<string, unknown> = {}) => ({ p: 3, kind: "figure", idee: "x", html: '<svg viewBox="0 0 320 180"><rect class="a" data-on="0.5"/>' + corps + "</svg>", css: ".a{opacity:.3}", ...plus });
  const r = normaliserScenes([
    fig('<text data-count="50" data-unit="articles par nuit">0</text>'),               // 50 est dans le passage
    fig('<text data-count="60">0</text>', { p: 4 }),                                     // 60 n'y est pas
    fig("<text>en 2031</text>", { p: 5 }),                                               // 2031 non plus
    fig('<text data-count="42000">0</text>', { p: 5 }),                                  // chiffre payant dans la partie gratuite
    fig("", { p: 0, title: "Les 3 étages" }),                                            // titre fidèle
    { p: 1, kind: "figure", idee: "x", html: '<svg viewBox="0 0 300 180"><rect/></svg>', css: ".a{opacity:var(--k)}" },      // mauvais cadre
    { p: 1, kind: "figure", idee: "x", html: '<svg viewBox="0 0 320 180"><rect class="a"/></svg>', css: ".a{opacity:.5}" },  // immobile
    { p: 2, kind: "figure", idee: "x", html: '<svg viewBox="0 0 320 180"><rect class="a"/></svg>', css: ".a{opacity:var(--k)}" }, // citation
    { p: 1, kind: "fond", idee: "x", html: '<svg viewBox="0 0 100 100"><text>mot</text></svg>', css: "text{opacity:var(--k)}" },   // texte dans un fond
    fig("", { p: 3 }),                                                                   // paragraphe déjà pris
  ], paras);
  assertEquals(r.scenes.map((s) => [s.p, s.title]), [[0, "Les 3 étages"], [3, ""]]);
  assertEquals(r.refus.length, 8);
  // un paragraphe qui porte déjà une figure, ou un fond voisin : pas de place pour la scène
  const deja = normaliserPlan([{ p: 3, fx: "card", kind: "stat", value: "50", label: "articles en une nuit" }, { p: 4, fx: "brume" }], paras).effets;
  const s = normaliserScenes([fig(""), sc(2, { p: 5 }), sc(2, { p: 7 }), sc(0, { p: 0 })], paras, { deja });
  assertEquals([s.scenes.map((x) => x.p), s.refus.length], [[0, 7], 2]);
});

Deno.test("conformité Ghost : l'article est retrouvé identique, chaque balise à sa place, et relue telle que posée", async () => {
  const lex = article(), sans = article(), { paras } = paragraphes(lex);
  const scenes = normaliserScenes([sc(0, { p: 0 }), sc(2, { p: 4 })], paras).scenes;
  const plan = normaliserPlan([{ p: 3, fx: "card", kind: "stat", value: "50", label: "articles en une nuit" }, { p: 1, fx: "net" }], paras).effets;
  const fichier = await fichierScenes(scenes);
  assert(/^sm-[a-f0-9]{16}\.json$/.test(fichier.nom) && JSON.parse(fichier.contenu).scenes.sm2.kind === "fond");
  assertEquals((await fichierScenes(scenes)).nom, fichier.nom, "même contenu, même nom");
  const effets = [...plan, ...effetsDe(scenes)], post_id = "6b1b02e5323368000101d21e";
  const r = appliquer(lex, effets, POST, { slug: dossierDe(post_id), fichier: fichier.nom });
  assertEquals(r.config, `[motion-config titles=1 progress=1 slug=p-${post_id} scenes="${fichier.nom}"]`);
  assertEquals(conformeLexical(sans, lex, effets.map((e) => e.balise)), []);
  assertEquals(scenesConfig(lex), { slug: "p-" + post_id, fichier: fichier.nom });
  // relues dans l'article (« Augmenter » les garde) et comptées dans leur famille
  const relus = existants(lex, paragraphes(lex).paras);
  assertEquals(relus.map((e) => [e.p, e.fx]), [[0, "scene"], [1, "net"], [3, "card"], [4, "scene"]]);
  assertEquals(normaliserPlan([{ p: 0, fx: "card", kind: "stat", value: "3", label: "étages" }, { p: 5, fx: "brume" }, { p: 0, fx: "surligne", words: ["diplôme, premier poste, promotion"] }], paragraphes(lex).paras, { riche: true, deja: relus }).effets.map((e) => e.fx), ["surligne"]);
  // ce que Ghost rend : mêmes balises, même configuration, un chargeur
  // deno-lint-ignore no-explicit-any
  const rendu = lex.root.children.map((n: any) => n.type === "html" ? n.html : "<p>texte</p>").join("\n");
  assertEquals(conformeRendu(rendu, effets.map((e) => e.balise), r.config), []);
  assertEquals(conformeRendu(rendu.replace("kind=fond span=2", "kind=fond"), effets.map((e) => e.balise), r.config).length, 1);
  assertEquals(conformeRendu(rendu.replace(/<script[^>]*><\/script>/, ""), effets.map((e) => e.balise), r.config).length, 1);
  // écarts détectés : un bloc de l'article modifié, une balise en trop, une carte qui partirait dans les mails, un chargeur trafiqué
  // deno-lint-ignore no-explicit-any
  const copie = (): any => JSON.parse(JSON.stringify(lex));
  let c = copie(); c.root.children.find((n: { type: string }) => n.type === "paragraph").children[0].text += " ";
  assert(conformeLexical(sans, c, effets.map((e) => e.balise)).some((x) => x.includes("n’est plus identique")));
  c = copie(); c.root.children.splice(5, 0, c.root.children[3]);
  assert(conformeLexical(sans, c, effets.map((e) => e.balise)).length > 0);
  c = copie(); c.root.children[3].visibility.email.memberSegment = "status:free";
  assert(conformeLexical(sans, c, effets.map((e) => e.balise)).some((x) => x.includes("mails")));
  c = copie(); c.root.children[2].html = c.root.children[2].html.replace("cdn.jsdelivr.net", "evil.test");
  assert(conformeLexical(sans, c, effets.map((e) => e.balise)).length > 0);
  c = copie(); c.root.children.push(c.root.children.splice(1, 2)[0]);
  assert(conformeLexical(sans, c, effets.map((e) => e.balise)).length > 0, "configuration après le paywall");
  assertEquals([refusBalise("[motion scene id=sm1 kind=figure]"), refusBalise('[motion card kind=stat value="-5" unit="%" tone=alert title="Emploi" label="en un an"]'), refusBalise(r.config)], ["", "", ""]);
  assert(refusBalise("[motion pirate x=1]") && refusBalise('[motion card label="a]b"]') && refusBalise("[motion card\nkind=stat]") && refusBalise("motion card"));
  assertEquals(lire(JSON.stringify(lex)).root.children.length, lex.root.children.length);
});

Deno.test("pas de figure sous les deux premiers paragraphes (le moteur ne l'y construirait pas), un fond y reste permis", () => {
  const { paras } = paragraphes(article());
  const r = normaliser([sc(0, { p: 0 }), sc(1, { p: 1 }), sc(2, { p: 1 }), sc(1, { p: 3 })], paras);
  assertEquals([r.scenes.map((s) => [s.p, s.kind]), r.refus.length], [[[1, "fond"], [3, "figure"]], 2]);
});

Deno.test("les scènes sont numérotées dans l'ordre de l'article, et un second contrôle redonne les mêmes", () => {
  const { paras } = paragraphes(article());
  const r = normaliserScenes([sc(1, { p: 5 }), sc(2, { p: 1 }), sc(0, { p: 3 })], paras);
  assertEquals(r.scenes.map((s) => [s.id, s.p, s.balise]), [["sm1", 1, "[motion scene id=sm1 kind=fond span=2]"], ["sm2", 3, "[motion scene id=sm2 kind=figure]"], ["sm3", 5, "[motion scene id=sm3 kind=figure]"]]);
  const r2 = normaliserScenes(r.scenes.map((s) => ({ p: s.p, kind: s.kind, title: s.title, idee: s.idee, o: s.o, html: s.html, css: s.css })), paras);
  assertEquals(r2.scenes, r.scenes);
});
