// deno test supabase/functions/pc-regie/conversions_test.ts
import { agregerSuivi, classerAbonnements, compterInscriptions, refEmission, surPage } from "./conversions.ts";
const eq = (a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`attendu ${y}\nobtenu  ${x}`); };

Deno.test("page et liens de l'émission", () => {
  eq([surPage("https://posthumain.com/podcast/"), surPage("https://posthumain.com/podcast"), surPage("https://posthumain.com/podcast/?ref=x"), surPage("https://posthumain.com/podcasts-ia/"), surPage(null)], [true, true, true, false, false]);
  eq([refEmission("Telegram"), refEmission("mail-recap"), refEmission("push-podcast"), refEmission("facebook"), refEmission(undefined)], [true, true, true, false, false]);
});

Deno.test("classement des abonnements", () => {
  const le = "2026-12-20T20:00:00.000Z";
  const evts = [
    { type: "created", subscription_id: "a", created_at: le, mrr_delta: 500, member: { email: "A@x.ch" }, attribution: { url: "https://posthumain.com/podcast/", referrer_source: "Facebook" } },
    { type: "created", subscription_id: "b", created_at: le, member: { email: "b@x.ch" }, attribution: { url: "https://posthumain.com/article/", referrer_source: "mail-recap" } },
    { type: "created", subscription_id: "c", created_at: le, member: { email: "c@x.ch" }, attribution: { url: "https://posthumain.com/article/" } },
    { type: "created", subscription_id: "d", created_at: le, member: { email: "d@x.ch" }, attribution: { url: "https://posthumain.com/article/" } },
    { type: "created", subscription_id: "e", created_at: le, member: { email: "e@x.ch" }, attribution: {} },
    { type: "created", subscription_id: "f", created_at: le, member: { email: "f@x.ch" }, attribution: {} },
    { type: "canceled", subscription_id: "g", created_at: le, member: { email: "a@x.ch" }, attribution: { url: "https://posthumain.com/podcast/" } },
    { type: "created", subscription_id: "a", created_at: le, member: { email: "a@x.ch" }, attribution: { url: "https://posthumain.com/podcast/" } }, // doublon
  ];
  const ecoutes = [
    { cle: "c@x.ch", secondes: 400, updated_at: "2026-12-18T20:00:00Z" },
    { cle: "d@x.ch", secondes: 30, updated_at: "2026-12-18T20:00:00Z" },   // moins d'une minute
    { cle: "f@x.ch", secondes: 900, updated_at: "2026-10-01T20:00:00Z" },  // trop ancien
  ];
  const suivis = [
    { cle: "a@x.ch", type: "clic", bouton: "conclusion", source: "telegram", created_at: "2026-12-20T19:58:00Z" },
    { cle: "e@x.ch", type: "clic", bouton: "premium", source: "direct", created_at: "2026-12-21T19:58:00Z" }, // APRÈS l'abonnement : ne compte pas
  ];
  const r = classerAbonnements(evts, ecoutes, suivis);
  eq(r.map((x) => [x.email, x.categorie, x.bouton, x.source, x.minutes, x.mrr]), [
    ["a@x.ch", "page", "conclusion", "Facebook", 0, 500],
    ["b@x.ch", "lien", null, "mail-recap", 0, 0],
    ["c@x.ch", "ecoute", null, "direct", 6.7, 0],
  ]);
});

Deno.test("inscriptions et agrégats du suivi", () => {
  eq(compterInscriptions([{ member_id: "1", attribution: { url: "https://posthumain.com/podcast/" } }, { member_id: "2", attribution: { referrer_source: "telegram-bot" } }, { member_id: "3", attribution: { url: "https://posthumain.com/" } }]), 2);
  const a = agregerSuivi([
    { type: "arrivee", vid: "v1", source: "telegram" }, { type: "arrivee", vid: "v1", source: "telegram" }, { type: "arrivee", vid: "v2", source: "direct" }, { type: "arrivee", vid: "v3", source: "telegram" },
    { type: "clic", bouton: "compte", cible: "compte" }, { type: "clic", bouton: "premium", cible: "abonnement" }, { type: "clic", bouton: "premium", cible: "abonnement" },
  ]);
  eq(a, { visiteurs: 3, par_source: [{ source: "telegram", n: 2 }, { source: "direct", n: 1 }], clics: { abonnement: 2, compte: 1 }, par_bouton: [{ bouton: "premium", abonnement: 2, compte: 0 }, { bouton: "compte", abonnement: 0, compte: 1 }] });
});
