// RADAR PREMIUM — CONTRE-ÉPREUVE, 2/2 (21/12/2026). Nœud « Contre-épreuve — verdict », juste avant « Evergreen — injecte sujets de
// fond ». Il rend à ce nœud une réponse de la même forme que celle du Convertisseur, où la note de chaque remplacement est celle du
// second lecteur (à l'aveugle), jamais celle que le Convertisseur s'était donnée. « Evergreen — injecte sujets de fond » garde donc
// sa règle : sous le seuil, le sujet est jeté. Contre-épreuve indisponible : les remplacements restent sous le seuil (non jugés),
// et le nœud suivant applique alors sa règle « le moins mauvais est proposé mais ne part jamais tout seul » avec son alerte.
// Pas de remplacement, ou réponse du Convertisseur illisible : sa réponse repart telle quelle.
let prep = {};
try { prep = $("Contre-épreuve — prépare").first().json || {}; } catch (e) { prep = {}; }
const brut = prep.convBrut || $json;
if (!prep.jury || !prep.conv) return [{ json: brut }];
const lire = (resp) => {
  try {
    let txt = "";
    for (const b of ((resp && resp.content) || [])) if (b && b.type === "text" && typeof b.text === "string") txt += b.text;
    const a = txt.indexOf("{"), z = txt.lastIndexOf("}");
    if (a < 0 || z <= a) return null;
    return JSON.parse(txt.slice(a, z + 1));
  } catch (e) { return null; }
};
const seuil = Number(prep.seuil) || 7;
const repl = Array.isArray(prep.repl) ? prep.repl : [];
const j = lire($json);
const notes = new Map();
if (j && Array.isArray(j.verdicts)) for (const v of j.verdicts) { const n = Number(v && v.n); if (n >= 1 && n <= repl.length && !notes.has(n - 1)) notes.set(n - 1, v); }
const juges = repl.map((o, i) => {
  const v = notes.get(i), auto = (o.score != null ? o.score : null);
  if (v) return Object.assign({}, o, { score: Math.max(0, Math.min(10, Math.round(Number(v.score) || 0))), rationale: "Contre-épreuve à l'aveugle : " + String(v.raison || "sans motif").trim(), auto_note: auto, juge: true });
  return Object.assign({}, o, { score: Math.max(0, seuil - 1), rationale: "non jugé : contre-épreuve indisponible", auto_note: auto, juge: false });
});
const texte = JSON.stringify({ verdicts: Array.isArray(prep.conv.verdicts) ? prep.conv.verdicts : [], remplacements: juges });
return [{ json: { content: [{ type: "text", text: texte }], contreEpreuve: { faite: notes.size > 0, seuil, sujets: juges.map((o) => ({ t: String(o.angle || ""), note: o.score, juge: o.juge, auto: o.auto_note })) } } }];
