// RADAR PREMIUM — CONTRE-ÉPREUVE, 1/2 (21/12/2026). Nœud « Contre-épreuve — prépare », juste après « Claude — Convertisseur ».
// Le Convertisseur notait lui-même les sujets qu'il proposait en remplacement (toujours 7, le seuil). Ses remplacements sont
// désormais rejugés par un SECOND appel, avec la même consigne, présentés comme des sujets de la rédaction : ce lecteur-là ne
// sait pas d'où ils viennent. Ici : on lit la réponse du Convertisseur et on prépare cette demande (aucune s'il n'y a pas de
// remplacement). La suite : « Contre-épreuve nécessaire ? », « Claude — contre-épreuve », « Contre-épreuve — verdict ».
// Ne bloque jamais : réponse illisible ou consigne absente = pas de contre-épreuve, la réponse du Convertisseur repart telle quelle.
const NL = String.fromCharCode(10);
const lire = (resp) => {
  try {
    let txt = "";
    for (const b of ((resp && resp.content) || [])) if (b && b.type === "text" && typeof b.text === "string") txt += b.text;
    const a = txt.indexOf("{"), z = txt.lastIndexOf("}");
    if (a < 0 || z <= a) return null;
    return JSON.parse(txt.slice(a, z + 1));
  } catch (e) { return null; }
};
let V = {};
try { V = $("Evergreen — vivier").first().json || {}; } catch (e) { V = {}; }
let cb = null;
try { cb = $("Convertisseur — compléments").first().json.convBody || null; } catch (e) { cb = null; }
if (!cb) cb = V.convBody || null;
const seuil = Number(V.seuil) || 7;
const conv = lire($json);
const repl = ((conv && Array.isArray(conv.remplacements)) ? conv.remplacements : []).filter((o) => o && String(o.angle || "").trim());
let jury = false, juryBody = null;
if (repl.length && cb && typeof cb.system === "string") {
  const liste = repl.map((o, i) => (i + 1) + ". « " + String(o.angle).trim() + " » — nature : " + String(o.nature || "plan") + " — cible : " + String(o.cible || "(non précisée)") + " — promesse : " + String(o.promesse || "(non précisée)")).join(NL);
  const demande = "CANDIDATS DU JOUR (sujets premium proposés par la rédaction) :" + NL + liste + NL + NL + "Juge chacun, sans complaisance. Ne propose aucun remplacement aujourd'hui : \"remplacements\" reste une liste vide.";
  juryBody = Object.assign({}, cb, { messages: [{ role: "user", content: demande }] });
  jury = true;
}
return [{ json: { jury, juryBody, convBrut: $json, conv: conv || null, repl, seuil } }];
