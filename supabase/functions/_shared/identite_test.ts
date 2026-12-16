// Tests hors ligne : deno test --allow-read supabase/functions/_shared/identite_test.ts   (personnes inventées)
import { assertEquals } from "jsr:@std/assert@1";
import { memePersonne } from "./identite.ts";
import { CODES, lireConfiance, trancher } from "./confiance.ts";

const OUI: [string, string, string][] = [
  ["Paul Korbmann", "korbmann@uni-a.edu", "korbmann.unia@gmail.com"], ["Paul Korbmann", "korbmann@uni.edu", "paul_korbmann@outlook.com"],
  ["Paul Korbmann", "p.korbmann@uni.edu", "pkorbmann78@gmail.com"], ["Paul Korbmann", "info@uni.edu", "paulkorbman@gmail.com"],
  ["Dr. Zoé Lemaître-Roux", "zlr@hopital.fr", "zoe.lemaitre@free.fr"], ["KORBMANN Paul", "contact@uni.edu", "korbmann-paul@gmail.com"],
  ["Jan van der Berghe", "jvdb@uni.nl", "jan.vanderberghe@gmail.com"], ["Anke Müllers", "x1@uni.de", "anke.muellers@gmx.de"],
  ["Mina Cho", "mcho@uni.kr", "minacho@gmail.com"], ["Erika Brynhild", "eb@uni.edu", "erikab@gmail.com"],
  ["Tom Halloran", "thalo7@uni.edu", "thalo7@gmail.com"], ["Claire Martin", "cmartin@uni.fr", "claire.martin12@gmail.com"],
];
const NON: [string, string, string][] = [
  ["Paul Korbmann", "korbmann@uni.edu", "paul@gmail.com"], ["Paul Korbmann", "korbmann@uni.edu", "sophie.durand@gmail.com"],
  ["Paul Korbmann", "korbmann@uni.edu", "j.korbmann@gmail.com"], ["Paul Korbmann", "korbmann@uni.edu", "marie.korbmann@gmail.com"],
  ["Claire Martin", "cmartin@uni.fr", "martin.dupont@gmail.com"], ["Mina Cho", "mcho@uni.kr", "echo.studio@gmail.com"],
  ["Paul Korbmann", "info@uni.edu", "info@autre.com"], ["Paul Korbmann", "korbmann@uni.edu", "contact@gmail.com"],
  ["Paul Korbmann", "korbmann@uni.edu", "xk7729@gmail.com"], ["", "korbmann@uni.edu", ""], ["Paul Korbmann", "paul@uni.edu", "paul@gmail.com"],
];
Deno.test("même personne depuis une autre adresse", () => { for (const [n, e, d] of OUI) assertEquals([n, d, !!memePersonne(n, e, d)], [n, d, true]); });
Deno.test("au moindre doute : non", () => { for (const [n, e, d] of NON) assertEquals([n, d, memePersonne(n, e, d)], [n, d, ""]); });
Deno.test("confiance : rien par défaut, cas par cas, jamais l'adresse de l'équipe", () => {
  const nom = { code: "nom", texte: "autre adresse" }, eq = { code: "equipe", texte: "adresse de l'équipe" }, court = { code: "courte", texte: "réponse très courte" };
  assertEquals(trancher([], []).verifier, false);
  assertEquals(trancher([nom], []).verifier, true);
  assertEquals(trancher([nom], ["nom"]), { verifier: false, notes: ["validé d'office (confiance) : autre adresse"] });
  assertEquals(trancher([nom, court], ["nom"]).verifier, true);
  assertEquals(trancher([eq], [...CODES, "equipe"]).verifier, true);
  assertEquals(lireConfiance('{"a":["nom","equipe","x"],"b":"nom"}'), { a: ["nom"] });
  assertEquals([lireConfiance(null), lireConfiance("cassé"), lireConfiance("[]")], [{}, {}, {}]);
});
Deno.test("les cases de la page = les codes du serveur", () => {
  const bloc = Deno.readTextFileSync(new URL("../../../writinglab/app.js", import.meta.url)).split("var CONFIANCE = [")[1].split("\n  ];")[0];
  assertEquals([...bloc.matchAll(/^\s*\['(\w+)'/gm)].map((x) => x[1]), CODES);
});
