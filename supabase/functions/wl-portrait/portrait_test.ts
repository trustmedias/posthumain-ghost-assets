// Tests hors ligne : deno test supabase/functions/wl-portrait/portrait_test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { adresseSure, cadreVisage, candidatsDepuisPage, estMotPourMot, extraits, fonctionDefaut, pagesDepuisReponse, propre, sansGuillemets } from "./portrait.ts";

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
