// GUIDES — CAPTURES D'ÉCRAN OFFICIELLES, 3/3 (21/12/2026). Nœud « Captures — insertion », entre « Construit le post Ghost » et
// « Photos — insertion ». Remplace, à sa place dans l'étape, le marqueur de chaque capture validée par sa figure. Il ne retire
// rien : les marqueurs restants sont retirés juste après par « Photos — insertion », comme toujours. Ne bloque jamais.
let caps = [];
try { caps = $("Captures — figures").first().json.captures || []; } catch (e) { caps = []; }
return $input.all().map((it) => {
  const j = it.json;
  try {
    const post = j && j.requestBody && Array.isArray(j.requestBody.posts) ? j.requestBody.posts[0] : null;
    if (post && typeof post.html === "string" && caps.length) {
      let h = post.html; const poses = [];
      for (const c of caps) {
        const tag = String((c && c.placeholder) || "");
        if (!tag || !c.figureHtml) continue;
        const k = h.toUpperCase().indexOf(tag.toUpperCase());
        if (k === -1) continue;
        h = h.slice(0, k) + c.figureHtml + h.slice(k + tag.length); poses.push(tag);
      }
      post.html = h; j.capturesPlaced = poses;
    }
  } catch (e) { j.capturesInsertError = String((e && e.message) || e).slice(0, 160); }
  return { json: j };
});
