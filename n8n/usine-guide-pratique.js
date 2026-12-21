// GUIDE PRATIQUE PREMIUM (21/12/2026, Jonathan). Les règles du guide (étapes « Étape N : », aide officielle, captures d'écran)
// vivent dans le skill d'enquête, section « Guide pratique — la procédure pas à pas » (dépôt claude-ghost-posthumain-investigator,
// seule source pour l'Usine et pour le plugin). Ce nœud ne fait plus que deux choses, pour un premium dont Radar.Format = guide :
// dire au rédacteur que cette section s'applique, et lui donner plus de pages à ouvrir. Tout autre article passe tel quel.
// Ne bloque jamais : à la moindre erreur, la requête repart inchangée.
const inp = $json;
try {
  const brief = $("Prepare brief redaction").first().json || {};
  const estGuide = String(brief.type || "").toLowerCase() === "premium" && String(brief.format || "").toLowerCase() === "guide";
  const body = inp.requestBody;
  if (estGuide && body && Array.isArray(body.system) && body.system[0] && typeof body.system[0].text === "string" && body.system[0].text.indexOf("GUIDE PRATIQUE (") === -1) {
    const NL = String.fromCharCode(10);
    const regle = [
      "GUIDE PRATIQUE (Format : guide) : cet article est un guide pratique. Applique en entier la section « Guide pratique — la procédure pas à pas » de ton skill (étapes en <h3> « Étape N : », chaque étape vérifiée sur l'aide officielle du moment, date de vérification écrite, procédure derrière le mur, captures d'écran officielles déclarées CAPTURE:[[PHOTO_n]]), en plus de « Enquête pratique ».",
      "BUDGET D'OUTILS DU GUIDE (remplace la limite de web_fetch donnée plus haut) : jusqu'à 16 pages web_fetch, d'abord l'aide officielle et la documentation des outils, puis les chiffres et propos que tu cites, plus 1 page réservée à la couverture."
    ].join(" ");
    body.system[0].text = body.system[0].text + NL + NL + regle;
    for (const t of (body.tools || [])) { if (t && t.name === "web_fetch") { t.max_uses = 17; t.max_content_tokens = 8000; } }
    return [{ json: Object.assign({}, inp, { requestBody: body, guidePratique: true }) }];
  }
} catch (e) {}
return [{ json: inp }];
