// Tests hors ligne : deno test supabase/functions/wl-portrait/portrait_test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { adresseSure, cadreVisage, candidatsDepuisPage, coupeValable, estMotPourMot, extraits, citationFondue, fonctionDefaut, pagesDepuisReponse, phrases, propre, remplirEncart, QUESTION_MAX, questionsDeFiche, questionValable, sansGuillemets, RAYONS, rayonsDeTags, rayonsDepuisTexte, scoreRayon, vignette, cumuler, forces, moyenne, tirage, refInterview, ficheDeRef } from "./portrait.ts";

const publie = "Interrogé par Posthumain, X invite à la prudence : « les chiffres d'Alice & Bob et Google ne sont pas immédiatement comparables ». Selon lui : « la méthode “moderne” utilise environ 1 400 qubits. »";

Deno.test("la citation de l'encart doit être mot pour mot dans le texte publié", () => {
  assertEquals(estMotPourMot("« la méthode “moderne” utilise environ 1 400 qubits. »", [publie]), true);
  assertEquals(estMotPourMot("la méthode \"moderne\" utilise environ 1 400 qubits", [publie]), true); // espaces et guillemets unifiés
  assertEquals(estMotPourMot("la méthode moderne utilise à peu près 1 400 qubits", [publie]), false); // réécrite : refusée
  assertEquals(estMotPourMot("qubits", [publie]), false); // trop courte
});
Deno.test("passages entre guillemets proposés à la journaliste", () => {
  const e = extraits(publie);
  assertEquals(e.length, 2);
  assertEquals(e[1], "la méthode “moderne” utilise environ 1 400 qubits."); // typographie d'origine gardée
  assertEquals(propre("«\u00a0C’est “simple”.\u00a0»"), "C’est “simple”.");
  assertEquals(sansGuillemets("« a »"), "a");
});
Deno.test("fonction courte par défaut", () => {
  assertEquals(fonctionDefaut("Chargé de recherche (cryptanalyse quantique), équipe CAPSULE", "Centre Inria de l'Université de Rennes (Univ Rennes, Inria)"), "Chargé de recherche, Centre Inria de l'Université de Rennes");
});
Deno.test("adresses internes refusées", () => {
  for (const u of ["http://localhost/a.jpg", "http://127.0.0.1/a.jpg", "https://10.0.0.5/x", "file:///etc/passwd", "https://abc.supabase.co/x", "https://intranet/x", "javascript:alert(1)"]) assertEquals(adresseSure(u), null);
  assertEquals(!!adresseSure("https://www.inria.fr/photo.jpg"), true);
});
Deno.test("images candidates d'une page : au nom de la personne et image d'aperçu, sans les logos", () => {
  const html = '<meta property="og:image" content="/media/andre-s.jpg"><img src="/img/logo.png" alt="Inria"><img alt="Portrait de André Schrottenloher" data-src="https://cdn.ex.org/p/1234.webp"><img src="/team/marie-durand.jpg" alt="Marie Durand">';
  const c = candidatsDepuisPage(html, "https://www.ex.org/equipe/", "André Schrottenloher");
  assertEquals(c.map((x) => x.img), ["https://cdn.ex.org/p/1234.webp", "https://www.ex.org/media/andre-s.jpg"]);
});
Deno.test("réponses de Claude lues sans confiance aveugle", () => {
  assertEquals(pagesDepuisReponse('Voici : {"pages":["https://a.org/x","http://localhost/y",{"url":"https://b.org/z"}],"images":[]}').pages, ["https://a.org/x", "https://b.org/z"]);
  assertEquals(pagesDepuisReponse("rien").pages, []);
  assertEquals(cadreVisage('{"x":0.3,"y":0.1,"w":0.4,"h":0.5}'), { x: 0.3, y: 0.1, w: 0.4, h: 0.5 });
  assertEquals(cadreVisage('{"x":null}'), null);
  assertEquals(Math.round(cadreVisage('{"x":0.9,"y":0.1,"w":0.4,"h":0.5}')!.w * 100), 10); // borné à l'image
});
Deno.test("une citation peut être coupée avec […], les morceaux restent mot pour mot et dans l'ordre", () => {
  const src = "Les données au repos ne sont en général pas menacées. C'est la cryptographie à clé publique, utilisée pour le partage de secrets, qui est concernée.";
  assertEquals(estMotPourMot("Les données au repos ne sont en général pas menacées. C'est la cryptographie […]", [src]), true);
  assertEquals(estMotPourMot("Les données au repos [...] qui est concernée.", [src]), true); // trois points simples acceptés
  assertEquals(estMotPourMot("qui est concernée. […] Les données au repos ne sont", [src]), false); // ordre inversé : refusé
  assertEquals(estMotPourMot("Les données au repos sont menacées […]", [src]), false); // mots changés : refusé
  assertEquals(estMotPourMot("Les données […] pas […] concernée.", [src]), false); // morceaux trop courts : on ne recolle pas des mots épars
  assertEquals(propre("« Les données au repos [ ... ] »"), "Les données au repos […]");
});
Deno.test("coupe proposée par l'IA : gardée seulement si elle retire vraiment quelque chose et reste fidèle", () => {
  const passage = "Les données au repos ne sont en général pas menacées. C'est la cryptographie à clé publique, utilisée pour le partage de secrets, qui est concernée.";
  assertEquals(coupeValable("Les données au repos ne sont en général pas menacées. C'est […]", passage, 300), "Les données au repos ne sont en général pas menacées. C'est […]");
  assertEquals(coupeValable(passage + " […]", passage, 300), null); // rien retiré
  assertEquals(coupeValable("Les données au repos ne sont pas du tout menacées, mais […]", passage, 300), null); // réécrite
  assertEquals(coupeValable("Les données au repos ne sont en général pas menacées.", passage, 300), null); // pas de […]
});

Deno.test("« Notre question » : version courte pour l'encart, relue, toujours une vraie question", () => {
  const qs = questionsDeFiche(JSON.stringify(["Quelle hypothèse vous paraît la plus difficile ?", "Pour un particulier, quelles données mériteraient d'être protégées dès aujourd'hui face à cette menace ?", "  "]));
  assertEquals(qs.length, 2);
  assertEquals(questionsDeFiche("1. Première question assez longue ?\n2) Deuxième question assez longue ?"), ["Première question assez longue ?", "Deuxième question assez longue ?"]);
  assertEquals(questionValable("Comment les data centers atterrissent-ils sur votre facture ?").ok, true); // version courte, reformulée
  assertEquals(questionValable("Une affirmation sans point d'interrogation").ok, false);
  assertEquals(questionValable("Pourquoi ?").ok, false);
  assertEquals(questionValable("x".repeat(QUESTION_MAX) + " ?").ok, false); // trop longue pour un encart : à raccourcir
  assertEquals(questionValable(""), { ok: true, question: "" }); // sans question : permis
});

Deno.test("propos rapportés : phrases du texte publié, proposées quand il n'y a pas de citation entre « »", () => {
  const pub = "Joint par téléphone, X décrit un lien « très fort » entre l'arrêt du traitement et la SUDEP. Selon lui, dans presque tous les cas filmés, le décès a suivi une crise généralisée.\n\nCourt. X juge les risques « importants » : le corps médical ne recommande « jamais » une baisse aussi rapide.";
  assertEquals(extraits(pub).length, 0); // les mots entre « » sont trop courts pour un encart
  const ps = phrases(pub);
  assertEquals(ps.length, 3);
  assertEquals(ps[1], "Selon lui, dans presque tous les cas filmés, le décès a suivi une crise généralisée.");
});

Deno.test("fondu : les derniers mots s'assombrissent, le texte reste mot pour mot et échappé", () => {
  const h = citationFondue("Les données au repos ne sont en général pas <menacées> par ces machines. […]", true);
  assertEquals(h.startsWith("«&nbsp;Les données au repos"), true);
  assertEquals(h.includes("&lt;menacées&gt;"), true); // échappé
  assertEquals(h.includes("[…]&nbsp;»</span>"), true); // le guillemet fermant s'efface avec le dernier mot
  assertEquals((h.match(/<span /g) || []).length, 8); // 60 % de 14 mots, arrondi
  assertEquals(h.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">"), "« Les données au repos ne sont en général pas <menacées> par ces machines. […] »");
  assertEquals(citationFondue("Selon lui, le risque reste rare […]", false).startsWith("Selon lui,"), true); // propos rapportés : pas de guillemets
  assertEquals(citationFondue("", true), "");
});
Deno.test("rendu mail : gabarit rempli, rien d'échappé deux fois, bloc question retiré sans question", () => {
  const gab = "<!-- note --><table x><tr><td>{{BANDEAU}}|{{GENRE}}|<!--QUESTION-DEBUT-->Q:{{QUESTION}}<!--QUESTION-FIN-->|{{CITATION_HTML}}|{{URL}}|{{BOUTON}}</td></tr></table>";
  const e = { url: "https://posthumain.com/x/", titre: "T", photo: "p.jpg", nom: "N", citation: "un deux trois quatre", question: "Pourquoi « ça » ?", genre: "enquête" };
  const libre = remplirEncart(gab, e, false, "brief-interview");
  assertEquals(libre.startsWith("<table x>"), true);
  assertEquals(libre.includes("Ce que vous ratez"), true);
  assertEquals(libre.includes("ENQUÊTE PREMIUM"), true);
  assertEquals(libre.includes("https://posthumain.com/x/?ref=brief-interview"), true);
  assertEquals(libre.includes("<span style="), true);
  const sansQ = remplirEncart(gab, { ...e, question: "" }, true, "brief-interview-abonne");
  assertEquals(sansQ.includes("Q:"), false);
  assertEquals(sansQ.includes("Vous avez peut-être manqué"), true);
  assertEquals(sansQ.includes("Lire l’interview"), true);
});

Deno.test("rayons : tags de l'article, score d'une interview, réponse de l'IA", () => {
  assertEquals(rayonsDeTags(["intelligence-artificielle", "tech", "medecine-et-bio", "premium"]), ["ia", "sante"]);
  assertEquals(rayonsDeTags(["biotechnologie"]), ["sante"]);
  assertEquals(rayonsDeTags(["hash-sendpush", "inconnu"]), []);
  const ryvlin = { rayon: "ia", rayon2: "sante" };
  assertEquals(scoreRayon(ryvlin, ["sante"]), 1);
  assertEquals(scoreRayon(ryvlin, ["ia", "societe"]), 2);
  assertEquals(scoreRayon({ rayon: "societe", rayon2: "" }, ["sante"]), 0);
  assertEquals(scoreRayon({}, ["ia"]), 0);
  assertEquals(rayonsDepuisTexte('Voici : {"rayon": "sante", "rayon2": "ia"}'), { rayon: "sante", rayon2: "ia" });
  assertEquals(rayonsDepuisTexte('{"rayon": "ia", "rayon2": "ia"}'), { rayon: "ia", rayon2: "" });
  assertEquals(rayonsDepuisTexte('{"rayon": "cuisine"}'), null);
  // chaque slug n'appartient qu'à un rayon
  const vus = new Set<string>(); for (const r of RAYONS) for (const t of r.tags) { assertEquals(vus.has(t), false); vus.add(t); }
});

Deno.test("vignette : photo du bucket servie en 144 px JPEG, autre adresse inchangée", () => {
  assertEquals(vignette("https://abc.supabase.co/storage/v1/object/public/portraits/x-1.jpg"),
    "https://abc.supabase.co/storage/v1/render/image/public/portraits/x-1.jpg?width=144&height=144&resize=cover&quality=80&format=origin");
  assertEquals(vignette("https://exemple.org/photo.jpg"), "https://exemple.org/photo.jpg");
  assertEquals(vignette(""), "");
});
Deno.test("bandit : les mesures anciennes comptent moins, les paramètres restent valables", () => {
  const auj = Date.parse("2026-12-31T12:00:00Z");
  const m = cumuler([{ jour: "2026-12-31", canal: "site", vus: 100, clics: 4 }, { jour: "2026-12-01", canal: "site", vus: 100, clics: 4 }, { jour: "2026-12-31", canal: "brief", vus: 3000, clics: 20 }], [{ le: "2026-12-31T10:00:00Z" }], auj);
  assertEquals(Math.round(m.vus), 150); // 100 + 100 × ½ (30 jours = une demi-vie) ; les ouvertures du brief ne comptent pas comme affichages
  assertEquals(Math.round(m.clics), 6);
  assertEquals(Math.round(m.clicsTous), 26); // mais ses clics comptent pour le taux d'abonnement par clic
  assertEquals(Math.round(m.abos), 1);
  const f = forces({ vus: 0, clics: 0, clicsTous: 0, abos: 3 }); // abonnements sans clic compté : jamais négatif
  assertEquals(f.every((x) => x > 0), true);
  assertEquals(f, [1, 80, 4, 30]);
  // L'interview qui a fait s'abonner par le brief passe devant une interview jamais mesurée.
  assertEquals(moyenne(forces({ vus: 0, clics: 0, clicsTous: 21, abos: 1 })) > moyenne(forces({})), true);
});
Deno.test("bandit : la meilleure interview sort le plus souvent, une nouvelle garde sa chance", () => {
  let s = 42; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return (s + 0.5) / 2147483648; };
  const bonne = forces({ vus: 3000, clics: 120, clicsTous: 120, abos: 3 }), faible = forces({ vus: 3000, clics: 15, clicsTous: 15, abos: 0 }), neuve = forces({});
  const g = { bonne: 0, faible: 0, neuve: 0 };
  for (let i = 0; i < 4000; i++) { const t = { bonne: tirage(bonne, rnd), faible: tirage(faible, rnd), neuve: tirage(neuve, rnd) }; const k = (Object.keys(t) as (keyof typeof t)[]).sort((a, b) => t[b] - t[a])[0]; g[k]++; }
  assertEquals(g.bonne > g.neuve && g.neuve > g.faible, true);
  assertEquals(g.neuve > 100, true); // exploration
  assertEquals(moyenne(bonne) > moyenne(faible), true);
});
Deno.test("source Ghost d'un abonnement → interview", () => {
  assertEquals(refInterview("brief", "fmvuu1igq3xvoj"), "brief-interview-fmvuu1igq3xvoj");
  assertEquals(ficheDeRef("brief-interview-fmvuu1igq3xvoj"), { canal: "brief", fiche: "fmvuu1igq3xvoj" });
  assertEquals(ficheDeRef("site-interview-fmvs4qjfku0dnk"), { canal: "site", fiche: "fmvs4qjfku0dnk" });
  assertEquals(ficheDeRef("brief-interview"), null);
  assertEquals(ficheDeRef("brief-interview-abonne"), null);
  assertEquals(ficheDeRef("posthumain newsletter"), null);
});
