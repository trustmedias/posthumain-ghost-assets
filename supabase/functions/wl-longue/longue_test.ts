// deno test supabase/functions/wl-longue/longue_test.ts
import { bilanRevision, estDate, estJob, limiteDe, renduPropre } from "./longue.ts";
const eq = (a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error("attendu " + y + "\nobtenu  " + x); };

Deno.test("heure limite : 12:30 à Zurich, hiver et été", () => {
  eq(limiteDe("2027-01-01"), "2027-01-01T11:30:00.000Z");
  eq(limiteDe("2027-07-02"), "2027-07-02T10:30:00.000Z");
  eq(limiteDe("2027-03-28"), "2027-03-28T10:30:00.000Z"); // jour du changement d'heure
});
Deno.test("dates et jobs", () => {
  eq([estDate("2027-01-01"), estDate("2027-1-1"), estDate("2027-13-01"), estDate(null)], [true, false, false, false]);
  eq([estJob("20261229-0640-comment-une-voiture"), estJob("../x"), estJob("")], [true, false, false]);
});
Deno.test("rendu : seulement ce que l'usine relit, et seulement s'il est complet", () => {
  const r = { job: "j", status: "ok", assetApiUrl: "s", size: 1, duration: 60, run: "r", callback: "secret", qa: { items: [] },
    long: { assetApiUrl: "v", size: 2, duration: 340, wide: { assetApiUrl: "w", size: 3 }, thumb: { assetApiUrl: "t" }, chapters: [{ t: 0, title: "a" }] } };
  const p = renduPropre(r)!;
  eq("callback" in p, false); eq((p.long as any).wide.assetApiUrl, "w"); eq((p.long as any).chapters.length, 1);
  eq(renduPropre({ ...r, long: { assetApiUrl: "v" } }), null);
  eq(renduPropre({ ...r, status: "error" }), null);
  eq(renduPropre(null), null);
});
Deno.test("où en est la rédaction", () => {
  eq(bilanRevision([]), { ok: false, texte: "pas revue par la rédaction" });
  eq(bilanRevision([{ statut: "en_cours", membre: "v", n: 2 }]).texte, "vue par la rédaction, mais 2 remarques jamais envoyées");
  eq(bilanRevision([{ statut: "en_traitement", membre: "v", n: 2 }]).ok, false);
  eq(bilanRevision([{ statut: "traitee", membre: "v", n: 4 }, { statut: "en_cours", membre: "j", n: 0 }]), { ok: true, texte: "revue par la rédaction (4 remarques, toutes traitées)" });
});
