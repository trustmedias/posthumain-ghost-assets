// deno test supabase/functions/wl-revision/revision_test.ts
const assertEquals = (a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error("attendu " + y + "\nobtenu  " + x); };
import { acces, apresRefus, aRevoir, bareme, embedSigne, genre, jobDe, definitive, mmss, refPayee, remarquePropre, typesPropres } from "./revision.ts";

const T = typesPropres('[{"id":"anatomie","emoji":"🖐️","nom":"Main"},{"id":"autre","emoji":"💬","nom":"Autre"},{"id":"sens","emoji":"🤔","nom":"Sens"}]');

Deno.test("types : propres, sans doublon, « autre » toujours en dernier", () => {
  assertEquals(T.map((t) => t.id), ["anatomie", "sens", "autre"]);
  assertEquals(typesPropres("[]").map((t) => t.id), ["autre"]);
  assertEquals(typesPropres('[{"id":"A B!","nom":"x"},{"id":"ab","nom":"double"}]').map((t) => t.id), ["ab", "autre"]);
  assertEquals(typesPropres("pas du json").length, 1);
});

Deno.test("barème et accès", () => {
  assertEquals(bareme('{"docu":12,"long":7}'), { docu: 12, long: 7 });
  assertEquals(bareme("{}"), { docu: 12, long: 7 });
  assertEquals(bareme({ docu: -3, long: "9" }), { docu: 12, long: 9 });
  assertEquals(acces('["valisoa","valisoa",""]'), ["valisoa"]);
  assertEquals(acces("{}"), []);
});

Deno.test("remarque : moment, type, texte", () => {
  assertEquals(remarquePropre({ t: 301.456, type: "anatomie", texte: "  main en trop  " }, T, 851), { t: 301.46, type: "anatomie", texte: "main en trop" });
  assertEquals(remarquePropre({ t: 900, type: "anatomie" }, T, 851), "ce moment dépasse la fin de la vidéo");
  assertEquals(remarquePropre({ t: 10, type: "inconnu" }, T, 851), "type de bug inconnu");
  assertEquals(remarquePropre({ t: 10, type: "autre", texte: " " }, T, 851), "décrivez le problème en quelques mots");
  assertEquals(remarquePropre({ type: "sens" }, T, 851), "moment de la vidéo manquant");
  assertEquals(typeof remarquePropre({ t: 10, type: "sens" }, T, null), "object");
});

Deno.test("genre, job, m:ss", () => {
  assertEquals(genre("docu-20261217-1952-x"), "docu");
  assertEquals(genre("long-20270108-x"), "long");
  assertEquals(jobDe("docu-20261217-1952-x"), "20261217-1952-x");
  assertEquals(mmss(301.7), "5:01");
  assertEquals(mmss(3725), "1:02:05");
});

Deno.test("lien Bunny signé : jeton = sha256(clé + guid + expiration)", async () => {
  const u = new URL(await embedSigne({ lib: "123", guid: "abc", cle: "k", maintenant: 1_000_000_000_000, ttl: 60 }));
  assertEquals(u.pathname, "/embed/123/abc");
  assertEquals(u.searchParams.get("expires"), "1000000060");
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("kabc1000000060"));
  assertEquals(u.searchParams.get("token"), Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join(""));
});

Deno.test("pièces déjà versées : la ref d'une clé, seulement pour son membre", () => {
  assertEquals(refPayee("revision:docu-20261217-1952-x:valisoa", "valisoa"), "docu-20261217-1952-x");
  assertEquals(refPayee("revision:docu-20261217-1952-x:valisoa", "autre"), "");
  assertEquals(refPayee("photo:123", "valisoa"), "");
});

Deno.test("clip refusé : la proposition de l'atelier reste, la décision s'ajoute", () => {
  assertEquals(apresRefus("Clip à refaire (≈ 40 crédits)."), "Clip à refaire (≈ 40 crédits). Clip non refait : décision du rédacteur en chef.");
  assertEquals(apresRefus(null), "Clip non refait : décision du rédacteur en chef.");
});

Deno.test("à revoir : un docu jusqu'à sa publication sur Posthumain TV, une version longue jusqu'à YouTube", () => {
  const V = [
    { ref: "docu-retenu", status: "ready", published_at: null, youtube_id: null },
    { ref: "docu-avant-premiere", status: "live", published_at: "2026-12-20T17:00:00Z", youtube_id: null },
    { ref: "docu-sur-youtube", status: "live", published_at: "2026-12-01T17:00:00Z", youtube_id: "abc" },
    { ref: "docu-en-ligne-reencode", status: "ready", published_at: "2026-12-20T17:00:00Z" }, // remplacé après sa publication
    { ref: "long-prete", status: "ready" },
    { ref: "long-en-ligne-sans-youtube", status: "live", published_at: "2026-12-20T17:00:00Z", youtube_id: null },
    { ref: "long-sur-youtube", status: "live", youtube_id: "xyz" },
    { ref: "long-avant-la-limite", status: "ready", close_le: "2027-01-01T11:30:00Z" },
    { ref: "long-trop-tard", status: "ready", close_le: "2026-12-31T09:00:00Z" },
  ];
  assertEquals(aRevoir(V, Date.parse("2026-12-31T12:00:00Z")).map((v) => v.ref), ["docu-retenu", "long-prete", "long-en-ligne-sans-youtube", "long-avant-la-limite"]);
  assertEquals([definitive(V[0]), definitive(V[1]), definitive(V[3]), definitive(null)], [false, true, true, false]);
});
