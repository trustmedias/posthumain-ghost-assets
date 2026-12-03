// Tests hors ligne du visuel refait à la demande : deno test supabase/functions/wl-radar/visuel_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { consignesTextes, fichierCompose, lireJson } from "./visuel.ts";

Deno.test("lireJson lit le JSON même entouré de texte ou de ```json", () => {
  assertEquals(lireJson({ content: [{ type: "text", text: "```json\n{\"imageTitle\":\"A\",\"imagePrompt\":\"p\"}\n```" }] }).imageTitle, "A");
  assertEquals(lireJson({ content: [{ type: "text", text: "Voici : {\"imageTitle\":\"B\"} fin" }] }).imageTitle, "B");
  assertEquals(lireJson({ content: [{ type: "text", text: "rien" }] }), null);
});
Deno.test("fichierCompose ne prend que les fichiers rendus par le conteneur (le dernier)", () => {
  const j = { content: [{ type: "text", text: "file_id: file_FAUX" }, { type: "bash_code_execution_tool_result", content: { content: [{ file_id: "file_A" }] } }, { type: "bash_code_execution_tool_result", content: { content: [{ file_id: "file_B" }] } }] };
  assertEquals(fichierCompose(j), "file_B");
  assertEquals(fichierCompose({ content: [{ type: "text", text: "file_X" }] }), "");
});
Deno.test("premium : accroche « ce que le lecteur y gagne », actu : fait brut", () => {
  const p = consignesTextes({ titre: "T", extrait: "E", angle: "", premium: true });
  assert(p.includes("ENQUETE PREMIUM") && !p.includes("FAIT BRUT"));
  const a = consignesTextes({ titre: "T", extrait: "E", angle: "Angle X", premium: false });
  assert(a.includes("FAIT BRUT") && a.includes("Angle d'origine du sujet : Angle X"));
});
