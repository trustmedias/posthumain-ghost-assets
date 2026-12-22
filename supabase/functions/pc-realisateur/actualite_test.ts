import { lireDepasses, type Paru, ranger, remplacer, suivre } from "./actualite.ts";
const eq = (a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`\n  reçu    : ${x}\n  attendu : ${y}`); };
const A: Paru = { id: "a", titre: "SpaceX veut attraper sa fusée", extrait: "", publie: "2026-12-21T16:00:00Z" };
const B: Paru = { id: "b", titre: "Une IA écrit des poèmes", extrait: "", publie: "2026-12-21T12:00:00Z" };
const C: Paru = { id: "c", titre: "SpaceX a réussi", extrait: "", publie: "2026-12-22T09:00:00Z" };
const D: Paru = { id: "d", titre: "SpaceX rattrape aussi le vaisseau", extrait: "", publie: "2026-12-22T20:00:00Z" };
Deno.test("ranger : ordre de parution, sans doublon", () => eq(ranger([C, A, B, A]).map((x) => x.id), ["b", "a", "c"]));
Deno.test("la première du 22/12 : l'article du jour prend la place de celui de la veille", () => {
  const l = ranger([A, B, C]), al = lireDepasses({ depasses: [{ ancien: 2, recent: 3 }] }, l);
  eq(al, { a: "c" });
  const r = remplacer([A, B], l, al);
  eq(r.posts.map((x) => x.id), ["c", "b"]); eq(r.remplaces.map((x) => [x.ancien.id, x.recent.id]), [["a", "c"]]);
});
Deno.test("paires impossibles ignorées : à l'envers, inconnue, même article, réponse illisible", () => {
  const l = ranger([A, B, C]);
  eq(lireDepasses({ depasses: [{ ancien: 3, recent: 2 }, { ancien: 9, recent: 1 }, { ancien: 1, recent: 1 }] }, l), {});
  eq(lireDepasses(null, l), {}); eq(lireDepasses({ depasses: "non" }, l), {});
});
Deno.test("chaîne : dépassé deux fois → le plus récent ; boucle sans blocage", () => {
  eq(suivre("a", { a: "c", c: "d" }), "d"); eq(suivre("z", { a: "c" }), "z"); eq(["x", "y"].includes(suivre("x", { x: "y", y: "x" })), true);
  eq(lireDepasses({ depasses: [{ ancien: 1, recent: 2 }, { ancien: 1, recent: 3 }] }, ranger([A, C, D])), { a: "d" });
});
Deno.test("les deux versions déjà choisies : une seule reste", () => eq(remplacer([A, C, B], [A, B, C], { a: "c" }).posts.map((x) => x.id), ["c", "b"]));
Deno.test("version récente introuvable : on garde l'ancien", () => eq(remplacer([A], [A], { a: "zz" }).posts.map((x) => x.id), ["a"]));
