// Tests hors ligne : deno test supabase/functions/wl-citations/citations_test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { bilanValidation, echeanceDe, envoiDe, mailRelecture, passage, propsPropres } from "./citations.ts";

const demande = "2026-10-31T10:00:00Z";
const c = { etat: "a_valider", demandee_le: demande, envoyee_le: null, echeance: echeanceDe(new Date(demande)).toISOString() };
const hist = [{ t: "2026-10-31T11:00:00Z", e: "suite envoyée" }];

Deno.test("la date d'envoi vient de la première « suite envoyée » après la demande", () => {
  assertEquals(envoiDe(c, hist), "2026-10-31T11:00:00Z");
  assertEquals(envoiDe(c, [{ t: "2026-10-30T11:00:00Z", e: "suite envoyée" }]), null);
});
Deno.test("plus jamais d'auto-validation (11/12/2026) : la relecture ne bloque rien, on note seulement l'envoi", () => {
  const r = bilanValidation(c, { reponse_le: null }, hist, new Date("2026-12-30T10:00:00Z"));
  assertEquals(r?.patch.etat, undefined);
  assertEquals(r?.patch.envoyee_le, "2026-10-31T11:00:00Z");
  assertEquals(bilanValidation({ ...c, envoyee_le: "2026-10-31T11:00:00Z" }, {}, hist, new Date("2026-12-30T10:00:00Z")), null);
});
Deno.test("pas d'auto-validation tant que la demande n'est pas partie", () => {
  assertEquals(bilanValidation(c, {}, [], new Date("2026-12-01T10:00:00Z")), null);
});
Deno.test("propositions nettoyées et passages recopiés à l'identique dans le mail", () => {
  const p = propsPropres([{ apres: 3, texte: "X le confirme : « a ».", encart: true, encart_citation: "« a »" }, { apres: 5, intro: "Intro :", citation: "« b »", attribution: "Y" }, {}]);
  assertEquals(p.length, 2);
  const m = mailRelecture({ nom: "X", titre: "T", en: false, passages: p.map(passage), echeance: new Date(c.echeance) });
  assertEquals(m.includes("X le confirme : « a »."), true);
  assertEquals(m.includes("« b »"), true);
  assertEquals(m.includes("une photo de vous"), true); // mention nom / fonction / photo (28/11/2026)
  assertEquals(m.includes("peuvent paraître tels quels") && m.includes("possible à tout moment"), true); // calendrier et corrections (15/12/2026)
  assertEquals(/d’ici le|considérerons/.test(m), false); // plus de date limite ni d'accord tacite
  assertEquals(mailRelecture({ nom: "X", titre: "T", en: true, passages: [], echeance: new Date(c.echeance) }).includes("published as they stand"), true);
  assertEquals(mailRelecture({ nom: "X", titre: "T", en: true, passages: [], echeance: new Date(c.echeance) }).includes("a photo of you"), true);
});
