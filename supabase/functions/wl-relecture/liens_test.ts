// Tests hors ligne de liens.ts : deno test supabase/functions/wl-relecture/liens_test.ts
import { classer, estAccueil, noteLiensPourIA, urlsSources, verdictsLiens, verifierLiens, verifierUn } from "./liens.ts";

function assertEquals(a: unknown, b: unknown) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error("attendu : " + y + "\n obtenu  : " + x); }

Deno.test("classer : pas de fausse alerte sur les sites qui refusent les robots", () => {
  assertEquals(classer(200), "ok");
  assertEquals(classer(301), "ok");
  assertEquals(classer(404), "mort");
  assertEquals(classer(410), "mort");
  assertEquals(classer(502), "panne");
  assertEquals(classer(0), "panne");
  for (const c of [401, 403, 429, 451, 999]) assertEquals(classer(c), "protege");
  assertEquals(classer(400), "a_verifier");
});

Deno.test("urlsSources : un lien par <li id=source-N>, &amp; décodé", () => {
  const h = '<ol><li id="source-1"><strong>A</strong> (<a href="https://a.fr/x?y=1&amp;z=2">a.fr</a>)</li>' +
    '<li id="source-23">Loi (<a href="https://www.legisquebec.gouv.qc.ca/fr/document/lc/P-39.1">legisquebec.gouv.qc.ca</a>)</li><li>sans id</li></ol>';
  assertEquals(urlsSources(h), [{ n: 1, url: "https://a.fr/x?y=1&z=2" }, { n: 23, url: "https://www.legisquebec.gouv.qc.ca/fr/document/lc/P-39.1" }]);
});

Deno.test("verifierUn : une panne passagère ne compte pas, deux échecs oui", async () => {
  let k = 0;
  const passagere = await verifierUn("https://x.test/a", { attente: 1, sonde: () => Promise.resolve(k++ === 0 ? { code: 502, detail: "erreur 502" } : { code: 200, detail: "erreur 200" }) });
  assertEquals(passagere.etat, "ok");
  const morte = await verifierUn("https://x.test/a", { attente: 1, sonde: () => Promise.resolve({ code: 502, detail: "erreur 502" }) });
  assertEquals(morte.etat, "panne");
  assertEquals(morte.detail, "erreur 502 (deux essais)");
  let n = 0;
  await verifierUn("https://x.test/a", { attente: 1, sonde: () => { n++; return Promise.resolve({ code: 403, detail: "erreur 403" }); } });
  assertEquals(n, 1);   // protégé : un seul essai
});

Deno.test("verifierLiens : plafond respecté, jamais d'exception", async () => {
  const lent = await verifierLiens([{ n: 1, url: "https://x.test/a" }], { plafond: 20, sonde: () => new Promise((r) => setTimeout(() => r({ code: 200, detail: "" }), 200)) });
  assertEquals(lent, null);
  const casse = await verifierLiens([{ n: 1, url: "https://x.test/a" }], { sonde: () => Promise.reject(new Error("boum")) });
  assertEquals(casse![0].etat, "a_verifier");
  assertEquals(await verifierLiens([]), []);
});

Deno.test("noteLiensPourIA : rien quand tout s'ouvre", () => {
  assertEquals(noteLiensPourIA([{ n: 1, url: "https://a.fr", domaine: "a.fr", etat: "ok", code: 200, detail: "" }, { n: 2, url: "https://b.fr", domaine: "b.fr", etat: "protege", code: 403, detail: "" }]), "");
  const t = noteLiensPourIA([{ n: 23, url: "https://www.legisquebec.gouv.qc.ca/x", domaine: "legisquebec.gouv.qc.ca", etat: "panne", code: 502, detail: "erreur 502 (deux essais)" }]);
  assertEquals(t.includes("Source 23 (legisquebec.gouv.qc.ca)"), true);
});

const BLS = "https://bls.gov/ooh/transportation-and-material-moving/heavy-and-tractor-trailer-truck-drivers.htm?Summary=";
Deno.test("page d'accueil : le lien qui y mène est signalé, même si le site refuse les robots (note du 15/12/2026)", async () => {
  for (const u of ["https://www.bls.gov", "https://www.bls.gov/", "https://x.org/index.html", "https://x.org/fr/", "https://x.org/en-us"]) assertEquals([u, estAccueil(u)], [u, true]);
  for (const u of [BLS, "https://x.org/?p=123", "https://arxiv.org/abs/2305.03119", "https://x.org/actu", "https://x.org/news/", "https://x.org/#/article/4"]) assertEquals([u, estAccueil(u)], [u, false]);
  const r = await verifierUn(BLS, { attente: 1, sonde: () => Promise.resolve({ code: 403, detail: "erreur 403", final: "https://www.bls.gov/" }) });
  assertEquals([r.etat, r.detail], ["accueil", "renvoie vers https://www.bls.gov/"]);
  // redirection normale vers une autre adresse de la même page, ou site protégé sans redirection : rien ne change
  assertEquals((await verifierUn("https://a.fr/x", { attente: 1, sonde: () => Promise.resolve({ code: 200, detail: "", final: "https://www.a.fr/x-123" }) })).etat, "ok");
  assertEquals((await verifierUn("https://a.fr/x", { attente: 1, sonde: () => Promise.resolve({ code: 403, detail: "", final: "https://a.fr/x" }) })).etat, "protege");
  // renvoi passager vers l'accueil : le second essai l'emporte
  let k = 0; assertEquals((await verifierUn("https://a.fr/x", { attente: 1, sonde: () => Promise.resolve({ code: 200, detail: "", final: k++ ? "https://a.fr/x" : "https://a.fr/" }) })).etat, "ok");
});
Deno.test("verdict : « vérifiée » impossible tant que le lien final mène à l'accueil", () => {
  const pb = [{ n: 11, url: BLS, etat: "accueil" as const, detail: "renvoie vers https://www.bls.gov/" }], audit = [{ n: 10, verdict: "ok", note: "a" }, { n: 11, verdict: "ok", note: "Le lien est valide." }];
  assertEquals(verdictsLiens(audit, pb, [{ n: 10, url: "https://n.com/x" }, { n: 11, url: BLS }]).map((x) => x.verdict), ["ok", "a_remplacer"]);
  assertEquals(verdictsLiens([{ n: 11, verdict: "corrigee", note: "" }], pb, [{ n: 11, url: "https://www.bls.gov/ooh/x.htm" }])[0].verdict, "corrigee");   // le Correcteur a trouvé la bonne adresse
  const t = noteLiensPourIA([{ n: 11, url: BLS, domaine: "bls.gov", etat: "accueil", code: 403, detail: "renvoie vers https://www.bls.gov/" }]);
  assertEquals([t.includes("Source 11 (bls.gov)"), t.includes("page d'accueil")], [true, true]);
});
