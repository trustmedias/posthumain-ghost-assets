import { attend, libre, lireCorrections, placeLibre, tropTot } from "./placement.ts";
const eq = (a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`\n  reçu    : ${x}\n  attendu : ${y}`); };
// deno-lint-ignore no-explicit-any
const d = (ordre: number, texte: string, meta: any = {}, plus: any = {}) => ({ ordre, bloc: 1, voix: "gpt", origine: "deroule", texte, meta, ...plus });
Deno.test("attend : question, phrase coupée, points de suspension ; balise et guillemets ignorés", () => {
  for (const t of ["Tu y crois ?", "Tu y crois ?", "Si ça marche —", "deviennent moins…", "« Sérieux ? »", "Non ? [laughs]"]) eq(attend(d(1, t)), true);
  for (const t of ["C'est tout.", "Bravo !", "Un porte-avion."]) eq(attend(d(1, t)), false);
});
Deno.test("22/12, 20:11:56 : deux questions de suite → après la réponse à la seconde", () => {
  const l = [d(43, "GPT, c'est ça qui t'inquiète, au fond ?"), d(44, "DeepSeek, ça te parle, ce genre de blindage absent ?"), d(45, "Ça me parle, oui."), d(46, "Justement.")];
  eq(placeLibre(l, 0), 2);
});
Deno.test("22/12, 20:17:29 : phrase coupée, puis question → après la réponse, sauf si elle pose encore une question", () => {
  const l = [d(61, "Un agent n'a pas besoin d'une clé —"), d(62, "Gemini, quel conseil ?", { interrompt: true }), d(63, "Voilà le conseil."), d(64, "Oui.")];
  eq(placeLibre(l, 0), 2);
});
Deno.test("22/12, 20:07:30 : jamais entre GPT et la réplique qui la coupe", () => {
  const l = [d(28, "deviennent moins…"), d(29, "[interrupting] Trente par jour, GPT.", { interrompt: true }), d(30, "Tu le vois, Opus ?"), d(31, "Je l'espère."), d(32, "Suite.")];
  eq(placeLibre(l, 0), 1);
});
Deno.test("que des questions : au moins pas devant une interruption ; jamais plus de 4 plus loin", () => {
  const l = Array.from({ length: 12 }, (_, k) => d(k, "Et toi ?", k === 1 ? { interrompt: true } : {}));
  eq(placeLibre(l, 0), 1);
});
Deno.test("ne dépasse pas la conclusion ni le générique de fin", () => {
  const l = [d(1, "Alors ?"), d(2, "Verdict ?", {}, { conclusion: true }), d(3, "Voilà.", {}, { conclusion: true }), d(4, "Bon.", {}, { conclusion: true })];
  eq(placeLibre(l, 0), 0);
  eq(placeLibre([d(1, "Alors ?"), { ordre: 2, origine: "jingle", meta: { generique: "fin" } }], 0), 0);
  eq(libre(d(1, "Fin."), undefined), true);
});
Deno.test("question d'un auditeur : attend que son sujet ait commencé", () => {
  const t = Date.parse("2026-12-22T19:00:20Z"), h = (s: number) => new Date(t + s * 1000).toISOString();
  const blocs = [{ article: null }, { article: "spacex" }, { article: "openai" }];
  const l = [d(1, "a", {}, { bloc: 0, debut_prevu: h(0), statut: "joue" }), d(2, "b", {}, { bloc: 1, debut_prevu: h(30) }), d(3, "c", {}, { bloc: 1, debut_prevu: h(44) }), d(4, "d", {}, { bloc: 2, debut_prevu: h(500) }), d(5, "e", {}, { bloc: 2, debut_prevu: null })];
  eq(tropTot(l, blocs, "openai", t), true); eq(tropTot(l, blocs, "spacex", t), false);
  eq(tropTot(l, blocs, null, t), false); eq(tropTot(l, blocs, "ailleurs", t), false);
  eq(tropTot(l.map((x) => ({ ...x, statut: "joue" })), blocs, "openai", t), false);
});
Deno.test("corrections : inconnues, trop longues, identiques ou qui perdent le tiret sont écartées", () => {
  const l = [d(1, "Un deux trois quatre cinq six."), d(2, "Une phrase qui va être coupée net —"), d(3, "Une réplique tout à fait normale ici.")];
  eq(lireCorrections({ corrections: [{ ordre: 9, texte: "a b c d e f" }, { ordre: 1, texte: "Un deux trois quatre cinq six." }, { ordre: 2, texte: "Une phrase entière et finie maintenant." }, { ordre: 3, texte: "mot ".repeat(60) }, { ordre: "3", texte: "Une bien meilleure réplique maintenant.", pourquoi: "à côté" }] }, l),
    [{ ordre: 3, texte: "Une bien meilleure réplique maintenant.", pourquoi: "à côté" }]);
  eq(lireCorrections(null, l), []);
});
