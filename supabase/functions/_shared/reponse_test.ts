// Tests hors ligne : deno test supabase/functions/_shared/reponse_test.ts   (personnes et textes inventés)
import { assertEquals } from "jsr:@std/assert@1";
import { analyser, CONSIGNE_MERCI, mailMerci, relectureDemandee, relecturePromise, trier } from "./reponse.ts";

const Q = ["Entre l’image populaire de la télépathie et ce que les interfaces décodent aujourd’hui, quel écart voyez-vous ?", "Quel est le principal obstacle à un usage quotidien par des patients ?", "Une communication directe de cerveau à cerveau est-elle une perspective réaliste ?"];
const MAIL = "Bonjour Professeur Exemple,\n\nNous préparons un article sur les implants.\n\n" + Q.map((q, i) => (i + 1) + ". " + q).join("\n") + "\n\nBien cordialement,";
const CITE = "Le 15 décembre 2026 à 10:00, Posthumain a écrit :\n" + MAIL.split("\n").map((l) => "> " + l).join("\n");
const L = "nous décodons des intentions motrices simples et certainement pas des pensées complexes chez nos patients.";
const f = (reponse: string, plus = {}) => ({ fiche_id: "f1", statut: "a répondu", langue: "fr", contact_nom: "Paul Exemple", contact_email: "paul@exemple.ch", questions: JSON.stringify(Q), mail_corps: MAIL, mail_sujet: "Interview", message_id: "<wl-1@posthumain.com>", historique: "[]", suites: [], reponse, ...plus });
const CAS: [string, string, string][] = [
  ["refus, notre mail recopié dessous", "Je vais décliner cette fois-ci.\n\n" + CITE, "pas_de_reponse"],
  ["accord de principe", "Avec plaisir, je vous réponds vendredi.\n\n" + CITE, "pas_de_reponse"],
  ["disponibilités numérotées", "Je peux :\n1. mardi à 14 h\n2. mercredi à 10 h\n3. jeudi à 9 h", "pas_de_reponse"],
  ["réponse automatique", "[réponse automatique]\nJe suis absent. 1. " + L + "\n2. " + L, "pas_de_reponse"],
  ["réponses glissées dans notre mail", CITE.split("\n").map((l) => /^> \d\./.test(l) ? l + "\nPour moi, " + L : l).join("\n"), "repondu"],
  ["questions recopiées en majuscules sans accents", Q.slice(0, 2).map((q) => q.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "") + "\n" + L).join("\n\n"), "repondu"],
  ["« Première question »", "Première question : " + L + "\n\nDeuxième question : " + L, "repondu"],
  ["numéros seuls", "1) " + L + "\n2) " + L + "\n3) " + L, "repondu"],
  ["réponse par téléphone", "📞 Réponse reçue par téléphone le 09.12.2026 17:32\n\nRésumé : …", "repondu"],
  ["texte suivi de plus de 200 mots", Array(14).fill(L).join(" "), "repondu"],
  ["une question sur trois", "1. " + L + "\nLe reste dépasse mon domaine.", "a_verifier"],
  ["refus puis vraie réponse", "Pas maintenant.\n\n— — —\n\n1. " + L + "\n2. " + L, "repondu"],
];
for (const [nom, t, attendu] of CAS) Deno.test("tri : " + nom, () => assertEquals(analyser(f(t)).etat, attendu));

Deno.test("remerciement : standard, promesse, demande", () => {
  const m = mailMerci(f("…"), "Voici mes réponses.")!;
  assertEquals([m.cas, m.a, m.sujet, m.corps.startsWith("Bonjour Professeur Exemple,\n\nMerci"), m.corps.includes("tels quels") && m.corps.includes("modifiable à tout moment")], ["standard", "paul@exemple.ch", "Re: Interview", true, true]);
  const p = mailMerci(f("…", { mail_corps: MAIL + "\nSi vous le souhaitez, nous vous ferons relire vos citations avant publication." }), "")!;
  assertEquals([p.cas, p.corps.includes("tels quels"), p.corps.includes("relire avant publication")], ["promise", false, true]);
  const d = mailMerci(f("…", { langue: "en" }), "I would appreciate the chance to review the quotes before publication.")!;
  assertEquals([d.cas, d.corps.includes("as they stand")], ["demandee", false]);
  assertEquals(mailMerci(f("…", { message_id: "" }), ""), null); // pas de fil : rien à préparer
  // une collègue a répondu à sa place (même institution) : on s'adresse à elle
  assertEquals(mailMerci(f("…", { reponse_preuve: JSON.stringify({ de: "anna@exemple.ch" }), copies: JSON.stringify([{ email: "anna@exemple.ch", nom: "Anna Test" }]) }), "")!.corps.split("\n")[0], "Bonjour Anna Test,");
  assertEquals([relecturePromise(f("")), relectureDemandee("J’aimerais que vous m’envoyiez le texte avant publication."), relectureDemandee("Merci, bonne publication !")], [false, true, false]);
  // la phrase des mails du 11 au 15/12 (« sans attendre de validation ») n'est pas une promesse
  assertEquals(relecturePromise(f("", { mail_corps: MAIL + "\nPour tenir nos délais, vos propos seront cités fidèlement sans attendre de validation." })), false);
});

// deno-lint-ignore no-explicit-any
function fauxDb(ligne: any) {
  // deno-lint-ignore no-explicit-any
  return { ligne, from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: [{ ...ligne }] }) }) }), update: (p: any) => ({ eq: async () => { Object.assign(ligne, p); return { error: null }; } }) }) } as any;
}
Deno.test("parcours : refus → un membre ne dit rien → vraie réponse → remerciement une seule fois", async () => {
  const db = fauxDb(f("Je décline.\n\n" + CITE));
  assertEquals((await trier(db, "f1")).merci, false); assertEquals([db.ligne.reponse_tri, db.ligne.suite_corps], ["pas_de_reponse", undefined]);
  db.ligne.reponse += "\n\n— — —\n\n1. " + L + "\n2. " + L;
  assertEquals((await trier(db, "f1")).merci, true); assertEquals([db.ligne.reponse_tri, db.ligne.suite_consigne], ["repondu", CONSIGNE_MERCI]);
  db.ligne.suite_corps = null; db.ligne.reponse += "\n\n— — —\n\nMerci à vous !";
  assertEquals((await trier(db, "f1")).merci, false); assertEquals(db.ligne.reponse_tri, "repondu");
});
Deno.test("un membre tranche : sa décision tient, un brouillon en cours n'est jamais écrasé", async () => {
  const db = fauxDb(f("1. " + L + "\n2. " + L));
  await trier(db, "f1", { etat: "pas_de_reponse", par: "valisoa" }); assertEquals([db.ligne.reponse_tri, db.ligne.reponse_tri_par, db.ligne.suite_corps], ["pas_de_reponse", "valisoa", undefined]);
  db.ligne.reponse += "\n\n— — —\n\nÀ bientôt."; await trier(db, "f1"); assertEquals(db.ligne.reponse_tri, "pas_de_reponse");
  db.ligne.suite_corps = "brouillon de la journaliste";
  const r = await trier(db, "f1", { etat: "repondu", par: "valisoa" }); assertEquals([r.merci, db.ligne.reponse_tri, db.ligne.suite_corps], [false, "repondu", "brouillon de la journaliste"]);
});
