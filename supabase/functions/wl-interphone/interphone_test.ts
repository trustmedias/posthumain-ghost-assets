// deno-lint-ignore-file no-explicit-any
// deno test --allow-read supabase/functions/wl-interphone/interphone_test.ts
const assertEquals = (a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error("attendu " + y + "\nobtenu  " + x); };
import { EMOJIS, extrait, forme, nettoyerTexte } from "./interphone.ts";

Deno.test("extrait d'une citation : 140 caractères, une ligne, fichier cité par son nom", () => {
  assertEquals(extrait("  Bonjour\n\nla   rédaction "), "Bonjour la rédaction");
  const long = extrait("mot ".repeat(80));
  if (long.length > 140 || !long.endsWith("…")) throw new Error("extrait trop long : " + long.length);
  assertEquals(extrait("", "facture.pdf"), "📎 facture.pdf");
  assertEquals(extrait(null), "");
});

Deno.test("texte nettoyé : retours à la ligne gardés, caractères de contrôle retirés, 4000 au plus", () => {
  assertEquals(nettoyerTexte(" a\r\nb\u0007 "), "a\nb");
  assertEquals(nettoyerTexte("x".repeat(5000)).length, 4000);
});

Deno.test("forme : même message que l'état, plus citation, réactions filtrées et suppression", () => {
  const m = forme({ id: 7, auteur: "valisoa", nom: "Valisoa", texte: "ok", created_at: "c", updated_at: "u", reply_to_id: 3, reply_nom: "Jonathan", reply_extrait: "salut",
    reactions: { jonathan: "👍", valisoa: "💩" }, fichier_path: "documents/x.pdf", fichier_nom: "x.pdf", fichier_taille: "12" }, "https://signe");
  assertEquals(m.cite, { id: 3, nom: "Jonathan", extrait: "salut" });
  assertEquals(m.reactions, { jonathan: "👍" });
  assertEquals(m.fichier, { nom: "x.pdf", type: "", taille: 12, categorie: "autres", url: "https://signe" });
  assertEquals([m.le, m.maj, m.supprime], ["c", "u", false]);
  assertEquals(forme({ id: 8, supprime_le: "t" }).supprime, true);
});

Deno.test("les réactions sont les mêmes dans la page, la fonction et la base", async () => {
  const app = await Deno.readTextFile(new URL("../../../writinglab/app.js", import.meta.url));
  const m = app.match(/IP_EMOJIS = \[([^\]]+)\]/); if (!m) throw new Error("IP_EMOJIS introuvable dans app.js");
  assertEquals(JSON.parse("[" + m[1].replace(/'/g, '"') + "]"), EMOJIS);
  const sql = await Deno.readTextFile(new URL("../../migrations/20261211170000_wl_interphone_reponses_reactions.sql", import.meta.url));
  const q = sql.match(/not in \(([^)]+)\)/); if (!q) throw new Error("liste SQL introuvable");
  assertEquals(JSON.parse("[" + q[1].replace(/'/g, '"') + "]"), EMOJIS);
});
